import type {
  AgentTaskItem,
  AgentTimelineItem,
  TodoTimelineItem,
  ToolCallTimelineItem,
} from "./paseo-types";
import type {
  ProgressMilestoneData,
  ProgressSource,
  ProgressStep,
  StepStatus,
} from "../shared/contracts";
import type { CopyDict } from "./i18n";
import { truncateText } from "./i18n";

export type ActivityCategory =
  | "read"
  | "edit"
  | "shell"
  | "search"
  | "sub_agent"
  | "plan"
  | "other";

export type ActivityKind =
  | "read"
  | "edit"
  | "write"
  | "shell"
  | "search"
  | "fetch"
  | "sub_agent"
  | "plan"
  | "plain_text"
  | "worktree_setup"
  | "unknown";

export interface ParsedProgressUpdate {
  kind: "replace" | "task_create" | "task_update" | "task_delete";
  source: ProgressSource;
  toolName: string;
  callId?: string;
  steps?: ProgressStep[];
  note?: string;
  taskId?: string;
  title?: string;
  activeLabel?: string;
  status?: StepStatus;
}

export interface StepSummaryStats {
  total: number;
  done: number;
  inProgress: number;
  failed: number;
  skipped: number;
  pending: number;
  percent: number;
  currentIndex: number; // 1-based display index
  currentStep: ProgressStep | null;
  lastCompletedStep: ProgressStep | null;
  failedStep: ProgressStep | null;
  allDone: boolean;
  allSkipped: boolean;
}

export interface ActivityDescriptor {
  callId: string;
  toolName: string;
  kind: ActivityKind;
  category: ActivityCategory;
  shortTarget: string;
  status: "running" | "completed" | "failed" | "canceled";
}

export interface SynthesizedStage {
  id: string;
  title: string;
  subtitle?: string;
  status: StepStatus;
  startedAtMs?: number;
  completedAtMs?: number;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function asNonEmptyString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function asIdString(value: unknown): string | undefined {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  return undefined;
}

const MAX_TASK_ID_TEXT_SCAN = 1024;
const MAX_TASK_ID_JSON_LEN = 16_384;
const MAX_TOOL_INPUT_JSON_LEN = 131_072;
const MAX_READONLY_COMMAND_LEN = 512;

function extractTaskIdFromText(text: string): string | undefined {
  const head = text.slice(0, MAX_TASK_ID_TEXT_SCAN).trim();
  if (!head) return undefined;
  if (head.startsWith("{") && text.length <= MAX_TASK_ID_JSON_LEN) {
    try {
      const parsed = asRecord(JSON.parse(text));
      if (parsed) {
        const fromJson = extractTaskIdFromOutputRecord(parsed);
        if (fromJson) return fromJson;
      }
    } catch {
      // Fall through to plain-text pattern matching.
    }
  }
  const taskMatch =
    head.match(/\b(?:task[\s_-]*id|id)\s*(?:[:=]\s*#?|#\s*)([a-z0-9_-]+)\b/i) ??
    head.match(/\btask\s*(?:[:=]\s*#?|#\s*)([a-z0-9_-]+)\b/i) ??
    head.match(/\btask[\s_-]*id\s+([a-z0-9_-]+)\b/i) ??
    head.match(/\bid\s+([a-z0-9_-]*\d[a-z0-9_-]*)\b/i) ??
    head.match(/\btask\s+(\d+)\b/i) ??
    head.match(/^#([a-z0-9_-]+)\b/i);
  return taskMatch?.[1];
}

function extractTaskIdFromOutputRecord(rec: Record<string, unknown>): string | undefined {
  const direct = asIdString(rec.taskId) ?? asIdString(rec.id);
  if (direct) return direct;
  const nestedTask = asRecord(rec.task);
  if (nestedTask) {
    const nested = asIdString(nestedTask.taskId) ?? asIdString(nestedTask.id);
    if (nested) return nested;
  }
  const textCandidate =
    asNonEmptyString(rec.text) ??
    asNonEmptyString(rec.message) ??
    asNonEmptyString(rec.content);
  if (textCandidate) {
    return extractTaskIdFromText(textCandidate);
  }
  return undefined;
}

function extractTaskIdFromOutput(output: unknown): string | undefined {
  if (typeof output === "string") {
    return extractTaskIdFromText(output);
  }
  if (Array.isArray(output)) {
    for (const part of output) {
      if (typeof part === "string") {
        const id = extractTaskIdFromText(part);
        if (id) return id;
      } else {
        const rec = asRecord(part);
        if (rec) {
          const id = extractTaskIdFromOutputRecord(rec);
          if (id) return id;
        }
      }
    }
    return undefined;
  }
  const rec = asRecord(output);
  return rec ? extractTaskIdFromOutputRecord(rec) : undefined;
}

export function normalizeToolName(rawName: string): string {
  const lower = rawName.trim().toLowerCase();
  const colonIdx = lower.lastIndexOf(":");
  const slashIdx = lower.lastIndexOf("/");
  const dotIdx = lower.lastIndexOf(".");
  const dunderIdx = lower.lastIndexOf("__");
  const singleCut = Math.max(colonIdx, slashIdx, dotIdx);
  const afterSingle = singleCut >= 0 ? singleCut + 1 : 0;
  const afterDunder = dunderIdx >= 0 ? dunderIdx + 2 : 0;
  const start = Math.max(afterSingle, afterDunder);
  return start > 0 ? lower.slice(start) : lower;
}

export function normalizeStepStatus(raw: unknown, completedFlag?: boolean): StepStatus {
  if (typeof raw === "string") {
    const value = raw
      .trim()
      .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
      .toLowerCase()
      .replace(/[\s-]+/g, "_");
    if (value === "done" || value === "completed" || value === "complete" || value === "finished") {
      return "done";
    }
    if (
      value === "in_progress" ||
      value === "running" ||
      value === "active" ||
      value === "working"
    ) {
      return "in_progress";
    }
    if (value === "failed" || value === "error" || value === "errored" || value === "blocked") {
      return "failed";
    }
    if (value === "skipped" || value === "canceled" || value === "cancelled" || value === "deleted") {
      return "skipped";
    }
    if (value === "pending" || value === "todo" || value === "not_started" || value === "open") {
      return "pending";
    }
  }
  return completedFlag ? "done" : "pending";
}

function isDeletedStatus(raw: unknown): boolean {
  if (typeof raw !== "string") return false;
  const value = raw
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  return value === "deleted" || value === "removed";
}

function parseAntigravitySteps(input: Record<string, unknown>): ProgressStep[] | null {
  const rawSteps = input.steps;
  if (!Array.isArray(rawSteps)) return null;
  if (rawSteps.length === 0) return [];
  const steps: ProgressStep[] = [];
  for (let i = 0; i < rawSteps.length; i += 1) {
    const entry = asRecord(rawSteps[i]);
    if (!entry) continue;
    const title =
      asNonEmptyString(entry.title) ??
      asNonEmptyString(entry.step) ??
      asNonEmptyString(entry.content) ??
      asNonEmptyString(entry.text);
    if (!title) continue;
    const id = asIdString(entry.id) ?? `step-${i + 1}`;
    const activeLabel = asNonEmptyString(entry.activeForm);
    steps.push({
      id,
      title,
      ...(activeLabel ? { activeLabel } : {}),
      status: normalizeStepStatus(entry.status, entry.completed === true),
    });
  }
  return steps.length > 0 ? steps : null;
}

function parseClaudeTodos(input: Record<string, unknown>): ProgressStep[] | null {
  const rawTodos = input.todos ?? input.items ?? input.tasks;
  if (!Array.isArray(rawTodos)) return null;
  const steps: ProgressStep[] = [];
  for (let i = 0; i < rawTodos.length; i += 1) {
    const entry = asRecord(rawTodos[i]);
    if (!entry) continue;
    const title =
      asNonEmptyString(entry.content) ??
      asNonEmptyString(entry.subject) ??
      asNonEmptyString(entry.title) ??
      asNonEmptyString(entry.text);
    if (!title) continue;
    const id = asIdString(entry.id) ?? `todo-${i + 1}`;
    const activeLabel = asNonEmptyString(entry.activeForm);
    steps.push({
      id,
      title,
      ...(activeLabel ? { activeLabel } : {}),
      status: normalizeStepStatus(entry.status, entry.completed === true),
    });
  }
  return steps.length > 0 ? steps : null;
}

function parseCodexPlan(input: Record<string, unknown>): {
  steps: ProgressStep[];
  note?: string;
} | null {
  const rawPlan = input.plan ?? input.steps;
  if (!Array.isArray(rawPlan)) return null;
  const steps: ProgressStep[] = [];
  for (let i = 0; i < rawPlan.length; i += 1) {
    const entry = asRecord(rawPlan[i]);
    if (!entry) continue;
    const title =
      asNonEmptyString(entry.step) ??
      asNonEmptyString(entry.title) ??
      asNonEmptyString(entry.content) ??
      asNonEmptyString(entry.text);
    if (!title) continue;
    const id = asIdString(entry.id) ?? `plan-${i + 1}`;
    const activeLabel = asNonEmptyString(entry.activeForm);
    steps.push({
      id,
      title,
      ...(activeLabel ? { activeLabel } : {}),
      status: normalizeStepStatus(entry.status, entry.completed === true),
    });
  }
  if (steps.length === 0) return null;
  return {
    steps,
    note: asNonEmptyString(input.explanation),
  };
}

function parseJsonObjectString(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  if (!trimmed.startsWith("{") || trimmed.length > MAX_TOOL_INPUT_JSON_LEN) {
    return null;
  }
  try {
    return asRecord(JSON.parse(trimmed));
  } catch {
    return null;
  }
}

function parsePlanTextToRecord(text: string): Record<string, unknown> | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const fromJson = parseJsonObjectString(trimmed);
  if (fromJson) return fromJson;

  const lines = trimmed.split(/\r?\n/);
  const structuredSteps: Array<{ step: string; title: string; content: string; status: StepStatus }> =
    [];
  const plainSteps: Array<{ step: string; title: string; content: string; status: StepStatus }> = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    const checkboxMatch = line.match(/^(?:[-*+]|\d+[.)])\s+\[([ xX!~>/*-])\]\s+(.+)$/);
    if (checkboxMatch) {
      const mark = checkboxMatch[1];
      const title = checkboxMatch[2].trim();
      if (title) {
        const status: StepStatus =
          mark === "x" || mark === "X"
            ? "done"
            : mark === ">" || mark === "/" || mark === "*"
              ? "in_progress"
              : mark === "!"
                ? "failed"
                : mark === "-" || mark === "~"
                  ? "skipped"
                  : "pending";
        structuredSteps.push({ step: title, title, content: title, status });
      }
      continue;
    }

    const statusTagMatch = line.match(
      /^(?:[-*+]|\d+[.)])?\s*\[(completed|done|in[_\s-]?progress|inProgress|running|active|pending|todo|not[_\s-]?started|notStarted|failed|error|blocked|skipped|canceled|cancelled)\]\s*:?\s+(.+)$/i,
    );
    if (statusTagMatch) {
      const status = normalizeStepStatus(statusTagMatch[1]);
      const title = statusTagMatch[2].trim();
      if (title) {
        structuredSteps.push({ step: title, title, content: title, status });
      }
      continue;
    }

    const glyphMatch = line.match(/^(?:[-*+]\s*)?([✓✔☑✗✘×●◉○☐])\s+(.+)$/);
    if (glyphMatch) {
      const glyph = glyphMatch[1];
      const title = glyphMatch[2].trim();
      if (title) {
        const status: StepStatus =
          glyph === "✓" || glyph === "✔" || glyph === "☑"
            ? "done"
            : glyph === "✗" || glyph === "✘" || glyph === "×"
              ? "failed"
              : glyph === "●" || glyph === "◉"
                ? "in_progress"
                : "pending";
        structuredSteps.push({ step: title, title, content: title, status });
      }
      continue;
    }

    const plainMatch = line.match(/^(?:[-*+]|\d+[.)])\s+(.+)$/);
    if (plainMatch) {
      const title = plainMatch[1].trim();
      if (title) {
        plainSteps.push({ step: title, title, content: title, status: "pending" });
      }
    }
  }

  const chosen = structuredSteps.length > 0 ? structuredSteps : plainSteps;
  if (chosen.length === 0) return null;
  return {
    plan: chosen,
    steps: chosen,
    todos: chosen,
  };
}

function getToolRawInput(item: ToolCallTimelineItem): Record<string, unknown> | null {
  if (item.detail.type === "unknown") {
    const rec = asRecord(item.detail.input);
    if (rec) return rec;
    if (typeof item.detail.input === "string") {
      const parsed = parseJsonObjectString(item.detail.input);
      if (parsed) return parsed;
    }
  }
  if (item.metadata) {
    const metaInput = asRecord(item.metadata.input);
    if (metaInput) return metaInput;
    if (typeof item.metadata.input === "string") {
      const parsed = parseJsonObjectString(item.metadata.input);
      if (parsed) return parsed;
    }
  }
  if (item.detail.type === "plan" && typeof item.detail.text === "string") {
    return parsePlanTextToRecord(item.detail.text);
  }
  return null;
}

export function isExternalMcpToolCall(item: Pick<ToolCallTimelineItem, "name" | "mcp">): boolean {
  if (item.mcp) return true;
  return /^mcp__/i.test(item.name.trim());
}

export function isProgressToolName(rawName: string): boolean {
  const norm = normalizeToolName(rawName);
  return (
    norm === "update_steps" ||
    norm === "todowrite" ||
    norm === "todo_write" ||
    norm === "todo" ||
    norm === "write_todos" ||
    norm === "manage_todo_list" ||
    norm === "todo_list" ||
    norm === "update_todo" ||
    norm === "update_todos" ||
    norm === "update_plan" ||
    norm === "create_plan" ||
    norm === "set_plan" ||
    norm === "write_plan" ||
    norm === "taskcreate" ||
    norm === "task_create" ||
    norm === "taskupdate" ||
    norm === "task_update"
  );
}

export function isProgressToolCall(
  item: Pick<ToolCallTimelineItem, "name" | "mcp"> & { detail?: ToolCallTimelineItem["detail"] },
): boolean {
  if (isExternalMcpToolCall(item)) return false;
  // Never hijack Paseo's native <PlanCard> (e.g. ExitPlanMode / plan_approval); only transform explicit progress tools.
  return isProgressToolName(item.name);
}

export function parseToolCallProgress(item: ToolCallTimelineItem): ParsedProgressUpdate | null {
  if (isExternalMcpToolCall(item)) return null;

  const norm = normalizeToolName(item.name);
  if (!isProgressToolName(item.name)) return null;
  const input = getToolRawInput(item);
  if (!input) return null;

  if (norm === "update_steps") {
    const steps = parseAntigravitySteps(input);
    if (steps === null) return null;
    return {
      kind: "replace",
      source: "antigravity_steps",
      toolName: item.name,
      steps,
    };
  }

  if (
    norm === "todowrite" ||
    norm === "todo_write" ||
    norm === "todo" ||
    norm === "write_todos" ||
    norm === "manage_todo_list" ||
    norm === "todo_list" ||
    norm === "update_todo" ||
    norm === "update_todos"
  ) {
    const steps =
      parseClaudeTodos(input) ?? parseAntigravitySteps(input) ?? parseCodexPlan(input)?.steps ?? null;
    if (!steps) return null;
    const source: ProgressSource =
      norm === "todowrite" || norm === "todo_write" ? "claude_todo" : "paseo_todo";
    return {
      kind: "replace",
      source,
      toolName: item.name,
      steps,
    };
  }

  if (
    norm === "update_plan" ||
    norm === "create_plan" ||
    norm === "set_plan" ||
    norm === "write_plan"
  ) {
    const parsed = parseCodexPlan(input);
    if (parsed) {
      return {
        kind: "replace",
        source: "codex_plan",
        toolName: item.name,
        steps: parsed.steps,
        note: parsed.note,
      };
    }
    const fallbackSteps = parseAntigravitySteps(input) ?? parseClaudeTodos(input);
    if (!fallbackSteps) return null;
    return {
      kind: "replace",
      source: "codex_plan",
      toolName: item.name,
      steps: fallbackSteps,
    };
  }

  if (norm === "taskcreate" || norm === "task_create") {
    const title =
      asNonEmptyString(input.subject) ??
      asNonEmptyString(input.title) ??
      asNonEmptyString(input.description);
    if (!title) return null;
    const rawOutput =
      item.detail.type === "unknown"
        ? item.detail.output
        : item.metadata?.output;
    const taskId =
      extractTaskIdFromOutput(rawOutput) ??
      asIdString(input.taskId) ??
      asIdString(input.id) ??
      item.callId;
    const status =
      input.status !== undefined ? normalizeStepStatus(input.status, false) : undefined;
    return {
      kind: "task_create",
      source: "claude_todo",
      toolName: item.name,
      callId: item.callId,
      taskId,
      title,
      activeLabel: asNonEmptyString(input.activeForm),
      ...(status !== undefined ? { status } : {}),
    };
  }

  if (norm === "taskupdate" || norm === "task_update") {
    const taskId = asIdString(input.taskId) ?? asIdString(input.id);
    if (!taskId) return null;
    const title = asNonEmptyString(input.subject) ?? asNonEmptyString(input.title);
    if (isDeletedStatus(input.status)) {
      return {
        kind: "task_delete",
        source: "claude_todo",
        toolName: item.name,
        taskId,
        title,
      };
    }
    const activeLabel = asNonEmptyString(input.activeForm);
    const status =
      input.status !== undefined ? normalizeStepStatus(input.status, false) : undefined;
    return {
      kind: "task_update",
      source: "claude_todo",
      toolName: item.name,
      taskId,
      title,
      activeLabel,
      status,
    };
  }

  return null;
}

const ANTIGRAVITY_FAILED_SUFFIX = " (failed)";
const ANTIGRAVITY_SKIPPED_SUFFIX = " (skipped)";

function isAntigravityTodoId(rawId: unknown): boolean {
  if (typeof rawId !== "string") return false;
  const trimmed = rawId.trim();
  if (trimmed.length < 6 || trimmed.length > 512) return false;
  if (!trimmed.startsWith('["') || !trimmed.endsWith("]")) return false;
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    return (
      Array.isArray(parsed) &&
      parsed.length === 2 &&
      typeof parsed[0] === "string" &&
      typeof parsed[1] === "number" &&
      Number.isInteger(parsed[1]) &&
      parsed[1] >= 0
    );
  } catch {
    return false;
  }
}

export function parseTodoTimelineItem(items: readonly AgentTaskItem[]): ParsedProgressUpdate | null {
  if (items.length === 0) {
    return {
      kind: "replace",
      source: "paseo_todo",
      toolName: "todo",
      steps: [],
    };
  }
  let detectedAntigravity = false;
  const steps: ProgressStep[] = [];
  for (let i = 0; i < items.length; i += 1) {
    const entry = items[i];
    const rawTitle = asNonEmptyString(entry.text);
    if (!rawTitle) continue;
    if (isAntigravityTodoId(entry.id)) {
      detectedAntigravity = true;
    }
    const id = asIdString(entry.id) ?? `todo-${i + 1}`;
    const activeLabel = asNonEmptyString(entry.activeForm);
    let title = rawTitle;
    let status = normalizeStepStatus(entry.status, entry.completed);
    // Restore Antigravity's encoded failed/skipped suffixes from antigravity-provider/server/tool-calls.ts.
    if (
      rawTitle.endsWith(ANTIGRAVITY_FAILED_SUFFIX) &&
      (entry.status === "pending" || (!entry.status && !entry.completed))
    ) {
      const stripped = rawTitle.slice(0, -ANTIGRAVITY_FAILED_SUFFIX.length).trimEnd();
      if (stripped.length > 0) {
        title = stripped;
      }
      status = "failed";
      detectedAntigravity = true;
    } else if (
      rawTitle.endsWith(ANTIGRAVITY_SKIPPED_SUFFIX) &&
      (entry.status === "completed" || entry.completed === true)
    ) {
      const stripped = rawTitle.slice(0, -ANTIGRAVITY_SKIPPED_SUFFIX.length).trimEnd();
      if (stripped.length > 0) {
        title = stripped;
      }
      status = "skipped";
      detectedAntigravity = true;
    }
    steps.push({
      id,
      title,
      ...(activeLabel ? { activeLabel } : {}),
      status,
    });
  }
  return {
    kind: "replace",
    source: detectedAntigravity ? "antigravity_steps" : "paseo_todo",
    toolName: "todo",
    steps,
  };
}

export function stableTodoCallId(steps: readonly ProgressStep[]): string {
  let hash = 2166136261;
  for (const step of steps) {
    const chunk = `${step.id}|${step.title}|${step.status}\n`;
    for (let i = 0; i < chunk.length; i += 1) {
      hash ^= chunk.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
  }
  return `todo-${steps.length}-${(hash >>> 0).toString(36)}`;
}

const todoObjectSeqMap = new WeakMap<object, number>();
let nextTodoObjectSeq = 1;

function getTodoObjectSeq(item: object): number {
  let seq = todoObjectSeqMap.get(item);
  if (seq === undefined) {
    seq = nextTodoObjectSeq++;
    todoObjectSeqMap.set(item, seq);
  }
  return seq;
}

export function buildMilestoneDataFromTodoItem(
  item: TodoTimelineItem,
  phase: "streaming" | "complete",
): ProgressMilestoneData | null {
  const parsed = parseTodoTimelineItem(item.items);
  if (!parsed || !parsed.steps || parsed.steps.length === 0) return null;
  const objSeq = getTodoObjectSeq(item);
  return {
    callId: `${stableTodoCallId(parsed.steps)}-${objSeq.toString(36)}`,
    toolName: "todo",
    source: parsed.source,
    phase,
    status: phase === "streaming" ? "running" : "completed",
    steps: parsed.steps,
  };
}

export function buildMilestoneDataFromToolCall(
  item: ToolCallTimelineItem,
  phase: "streaming" | "complete",
): ProgressMilestoneData | null {
  if (isExternalMcpToolCall(item)) return null;
  const parsed = parseToolCallProgress(item);
  if (!parsed) return null;

  if (parsed.kind === "replace" && parsed.steps && parsed.steps.length > 0) {
    return {
      callId: item.callId,
      toolName: item.name,
      source: parsed.source,
      phase,
      status: item.status,
      steps: parsed.steps,
      ...(parsed.note ? { note: parsed.note } : {}),
    };
  }

  if (parsed.kind === "task_create" && parsed.title) {
    const taskId = parsed.taskId ?? item.callId;
    return {
      callId: item.callId,
      toolName: item.name,
      source: parsed.source,
      phase,
      status: item.status,
      steps: [
        {
          id: taskId,
          title: parsed.title,
          ...(parsed.activeLabel ? { activeLabel: parsed.activeLabel } : {}),
          status: parsed.status ?? "pending",
        },
      ],
      deltaAction: {
        kind: "create",
        taskId,
        title: parsed.title,
        status: parsed.status ?? "pending",
      },
    };
  }

  if (parsed.kind === "task_update") {
    const displayTitle = parsed.title ?? `#${parsed.taskId ?? ""}`;
    return {
      callId: item.callId,
      toolName: item.name,
      source: parsed.source,
      phase,
      status: item.status,
      steps: [],
      deltaAction: {
        kind: "update",
        ...(parsed.taskId ? { taskId: parsed.taskId } : {}),
        title: displayTitle,
        ...(parsed.status ? { status: parsed.status } : {}),
      },
    };
  }

  if (parsed.kind === "task_delete") {
    const displayTitle = parsed.title ?? `#${parsed.taskId ?? ""}`;
    return {
      callId: item.callId,
      toolName: item.name,
      source: parsed.source,
      phase,
      status: item.status,
      steps: [],
      deltaAction: {
        kind: "delete",
        ...(parsed.taskId ? { taskId: parsed.taskId } : {}),
        title: displayTitle,
      },
    };
  }

  return null;
}

export function computeStepStats(
  steps: readonly { status: StepStatus; title: string; id: string }[],
): StepSummaryStats {
  let done = 0;
  let inProgress = 0;
  let failed = 0;
  let skipped = 0;
  let pending = 0;
  let currentStep: ProgressStep | null = null;
  let currentIndex = 0;
  let lastCompletedStep: ProgressStep | null = null;
  let failedStep: ProgressStep | null = null;

  for (let i = 0; i < steps.length; i += 1) {
    const step = steps[i];
    switch (step.status) {
      case "done":
        done += 1;
        lastCompletedStep = step;
        break;
      case "in_progress":
        inProgress += 1;
        if (!currentStep) {
          currentStep = step;
          currentIndex = i + 1;
        }
        break;
      case "failed":
        failed += 1;
        if (!failedStep) failedStep = step;
        break;
      case "skipped":
        skipped += 1;
        break;
      case "pending":
        pending += 1;
        break;
    }
  }

  const total = steps.length;
  const effectiveDone = done + skipped;
  const allSkipped = total > 0 && skipped === total;
  const percent = total > 0 && !allSkipped ? Math.round((effectiveDone / total) * 100) : 0;
  const allDone = total > 0 && done > 0 && effectiveDone === total && failed === 0;

  if (!currentStep) {
    if (allDone || allSkipped) {
      currentIndex = total;
    } else if (failedStep) {
      currentIndex = steps.indexOf(failedStep) + 1;
    } else {
      const nextPending = steps.findIndex((s) => s.status === "pending");
      currentIndex = nextPending >= 0 ? nextPending + 1 : Math.min(total, done);
    }
  }

  return {
    total,
    done,
    inProgress,
    failed,
    skipped,
    pending,
    percent,
    currentIndex,
    currentStep,
    lastCompletedStep,
    failedStep,
    allDone,
    allSkipped,
  };
}

export function buildMilestoneHeadline(
  data: ProgressMilestoneData,
  copy: CopyDict,
  precomputedStats?: StepSummaryStats,
): string {
  if (data.deltaAction) {
    const label = truncateText(data.deltaAction.title, 44);
    if (data.deltaAction.kind === "create") {
      return copy.milestoneTaskCreated(label);
    }
    if (data.deltaAction.kind === "delete") {
      return copy.milestoneTaskDeleted(label);
    }
    return copy.milestoneTaskUpdated(label);
  }

  const stats = precomputedStats ?? computeStepStats(data.steps);
  if (stats.total === 0) {
    return copy.milestoneUpdated(0, 0);
  }
  if (stats.failedStep) {
    return copy.milestoneFailed(truncateText(stats.failedStep.title, 44));
  }
  if (stats.allSkipped) {
    return copy.milestoneAllSkipped(stats.total);
  }
  if (stats.allDone) {
    return copy.milestoneAllDone(stats.done, stats.total);
  }
  if (stats.lastCompletedStep && stats.currentStep) {
    return copy.milestoneTransition(
      truncateText(stats.lastCompletedStep.title, 26),
      truncateText(stats.currentStep.title, 28),
    );
  }
  if (stats.currentStep) {
    return copy.milestoneStarted(truncateText(stats.currentStep.title, 44));
  }
  return copy.milestoneUpdated(stats.done, stats.total);
}

function basename(filePath: string): string {
  const normalized = filePath.replace(/\\/g, "/");
  const idx = normalized.lastIndexOf("/");
  return idx >= 0 ? normalized.slice(idx + 1) : normalized;
}

export function shortVerbForCategory(category: ActivityCategory, copy: CopyDict): string {
  switch (category) {
    case "read":
      return copy.verbRead;
    case "edit":
      return copy.verbEdit;
    case "shell":
      return copy.verbShell;
    case "search":
      return copy.verbSearch;
    case "sub_agent":
      return copy.verbSubAgent;
    case "plan":
      return copy.verbPlan;
    case "other":
      return copy.verbTool;
  }
}

/**
 * Dynamically formats an activity label in the active locale (never stale after language switch).
 */
export function formatActivityLabel(
  act: Pick<ActivityDescriptor, "kind" | "shortTarget" | "toolName">,
  copy: CopyDict,
): string {
  switch (act.kind) {
    case "read":
      return copy.toolRead(act.shortTarget);
    case "edit":
      return copy.toolEdit(act.shortTarget);
    case "write":
      return copy.toolWrite(act.shortTarget);
    case "shell":
      return copy.toolShell(act.shortTarget);
    case "search":
      return copy.toolSearch(act.shortTarget);
    case "fetch":
      return copy.toolFetch(act.shortTarget);
    case "sub_agent":
      return copy.toolSubAgent(act.shortTarget);
    case "plan":
      return copy.toolPlan;
    case "plain_text":
    case "worktree_setup":
      return act.shortTarget;
    case "unknown":
      return copy.toolGeneric(act.shortTarget);
  }
}

function isReadOnlySearchCommand(command: string): boolean {
  if (!command || command.length > MAX_READONLY_COMMAND_LEN) return false;
  const trimmed = command.trim();
  if (!trimmed) return false;
  // Never classify multiline scripts, pipes, redirects, command substitution, chaining,
  // find/fd delete/exec flags, or mutating commands as read-only search.
  if (
    /[\r\n]|[><|;`]|\$\(|&&/.test(trimmed) ||
    /(?:^|\s)(?:-delete|--delete|-exec(?:dir)?|--exec(?:-batch)?|-ok(?:dir)?)\b/i.test(trimmed) ||
    /^fd\b.*\s-[xX]\b/i.test(trimmed) ||
    /\b(rm|mv|cp|mkdir|touch|tee|xargs|sh|bash|zsh|sed\s+-i|perl\s+-i|npm|pnpm|yarn|bun|paseo|git\s+(commit|checkout|switch|reset|clean|push|pull|merge|rebase|add))\b/i.test(
      trimmed,
    )
  ) {
    return false;
  }
  if (/^git\s+branch\b/i.test(trimmed)) {
    const rest = trimmed.replace(/^git\s+branch\b/i, "").trim();
    if (!rest) return true;
    // Reject mutating git branch flags (-d/-D/-m/-M/-f/-c/-C/-u/-t and long equivalents)
    // and bare branch creation (`git branch <new-name>`).
    if (
      /(?:^|\s)(?:-(?!-)[a-zA-Z]*[dDmMfCcut]|--(?:delete|move|copy|force|set-upstream-to|unset-upstream|edit-description|track|no-track))\b/.test(
        rest,
      )
    ) {
      return false;
    }
    return /^-/.test(rest);
  }
  return /^(rg|ripgrep|grep|egrep|fgrep|ag|ack|find|fd|ls|ll|tree|cat|head|tail|wc|stat|file|which|pwd|git\s+(status|log|diff|show|rev-parse))\b/i.test(
    trimmed,
  );
}

function formatUnknownToolName(item: Pick<ToolCallTimelineItem, "name" | "mcp">): string {
  const server = asNonEmptyString(item.mcp?.server);
  const tool = asNonEmptyString(item.mcp?.tool);
  if (server && tool) {
    return truncateText(`${server}.${tool}`, 32);
  }
  const raw = item.name.trim();
  const dunderMatch = raw.match(/^mcp__([^_].*?)__(.+)$/i);
  if (dunderMatch) {
    return truncateText(`${dunderMatch[1]}.${dunderMatch[2]}`, 32);
  }
  const singleMatch = raw.match(/^mcp_([a-z0-9-]+)_(.+)$/i);
  if (singleMatch) {
    return truncateText(`${singleMatch[1]}.${singleMatch[2]}`, 32);
  }
  return normalizeToolName(item.name);
}

export function describeToolCall(item: ToolCallTimelineItem): ActivityDescriptor | null {
  if (isProgressToolCall(item)) {
    return null;
  }

  const detail = item.detail;
  switch (detail.type) {
    case "read": {
      const target = basename(detail.filePath);
      return {
        callId: item.callId,
        toolName: item.name,
        kind: "read",
        category: "read",
        shortTarget: target,
        status: item.status,
      };
    }
    case "edit": {
      const target = basename(detail.filePath);
      return {
        callId: item.callId,
        toolName: item.name,
        kind: "edit",
        category: "edit",
        shortTarget: target,
        status: item.status,
      };
    }
    case "write": {
      const target = basename(detail.filePath);
      return {
        callId: item.callId,
        toolName: item.name,
        kind: "write",
        category: "edit",
        shortTarget: target,
        status: item.status,
      };
    }
    case "shell": {
      const shortCmd = truncateText(detail.command, 32);
      const isSearchCmd = isReadOnlySearchCommand(detail.command);
      return {
        callId: item.callId,
        toolName: item.name,
        kind: isSearchCmd ? "search" : "shell",
        category: isSearchCmd ? "search" : "shell",
        shortTarget: shortCmd,
        status: item.status,
      };
    }
    case "search": {
      const rawQuery = detail.query?.trim() || detail.webResults?.[0]?.title?.trim() || "";
      const q = rawQuery ? truncateText(rawQuery, 28) : "";
      return {
        callId: item.callId,
        toolName: item.name,
        kind: "search",
        category: "search",
        shortTarget: q,
        status: item.status,
      };
    }
    case "fetch": {
      const url = truncateText(detail.url, 30);
      return {
        callId: item.callId,
        toolName: item.name,
        kind: "fetch",
        category: "search",
        shortTarget: url,
        status: item.status,
      };
    }
    case "sub_agent": {
      const desc = truncateText(detail.description ?? detail.subAgentType ?? "agent", 26);
      return {
        callId: item.callId,
        toolName: item.name,
        kind: "sub_agent",
        category: "sub_agent",
        shortTarget: desc,
        status: item.status,
      };
    }
    case "plan": {
      return {
        callId: item.callId,
        toolName: item.name,
        kind: "plan",
        category: "plan",
        shortTarget: "plan",
        status: item.status,
      };
    }
    case "plain_text": {
      const text = truncateText(detail.label ?? item.name, 30);
      return {
        callId: item.callId,
        toolName: item.name,
        kind: "plain_text",
        category: "other",
        shortTarget: text,
        status: item.status,
      };
    }
    case "worktree_setup": {
      const branch = truncateText(detail.branchName, 26);
      return {
        callId: item.callId,
        toolName: item.name,
        kind: "worktree_setup",
        category: "shell",
        shortTarget: branch,
        status: item.status,
      };
    }
    case "unknown": {
      const cleanName = formatUnknownToolName(item);
      return {
        callId: item.callId,
        toolName: item.name,
        kind: "unknown",
        category: "other",
        shortTarget: cleanName,
        status: item.status,
      };
    }
  }
}

function stageTitleForCategory(
  category: ActivityCategory,
  count: number,
  copy: CopyDict,
): string {
  switch (category) {
    case "read":
      return copy.stageRead(count);
    case "edit":
      return copy.stageEdit(count);
    case "shell":
      return copy.stageShell(count);
    case "search":
      return copy.stageSearch(count);
    case "sub_agent":
      return copy.stageSubAgent(count);
    case "plan":
      return copy.stagePlan;
    case "other":
      return copy.stageOther(count);
  }
}

/**
 * Synthesizes clean chronological 01/02/03/04 stages from raw tool calls when an agent
 * has not explicitly called update_steps / TodoWrite / update_plan.
 */
export function synthesizeStagesFromActivities(
  activities: readonly {
    kind: ActivityKind;
    toolName: string;
    category: ActivityCategory;
    shortTarget: string;
    status: "running" | "completed" | "failed" | "canceled";
    startedAtMs: number;
    endedAtMs?: number;
  }[],
  options: {
    isRunning: boolean;
    currentPhase: "idle" | "thinking" | "tool" | "responding";
    turnStartedAtMs: number | null;
    turnEndedAtMs?: number | null;
    hadThinking?: boolean;
    hadResponse?: boolean;
    thinkingStartedAtMs?: number | null;
    responseStartedAtMs?: number | null;
    phaseStartedAtMs?: number | null;
    turnFailed?: boolean;
    turnCanceled?: boolean;
    copy: CopyDict;
  },
): SynthesizedStage[] {
  const {
    isRunning,
    currentPhase,
    turnStartedAtMs,
    turnEndedAtMs = null,
    hadThinking = false,
    hadResponse = false,
    thinkingStartedAtMs = null,
    responseStartedAtMs = null,
    phaseStartedAtMs = null,
    turnFailed = false,
    turnCanceled = false,
    copy,
  } = options;

  type StageBucket = "inspect" | "edit" | "shell" | "sub_agent" | "plan" | "other";

  function bucketForCategory(category: ActivityCategory): StageBucket {
    if (category === "read" || category === "search") return "inspect";
    return category;
  }

  interface Group {
    bucket: StageBucket;
    hasRead: boolean;
    hasSearch: boolean;
    targets: string[];
    count: number;
    hasRunning: boolean;
    allCanceled: boolean;
    lastStatus: "running" | "completed" | "failed" | "canceled";
    startedAtMs: number;
    endedAtMs?: number;
    lastLabel: string;
  }

  const groups: Group[] = [];
  for (const act of activities) {
    const label = formatActivityLabel(act, copy);
    const bucket = bucketForCategory(act.category);
    const last = groups[groups.length - 1];
    if (last && last.bucket === bucket) {
      last.count += 1;
      if (act.category === "read") last.hasRead = true;
      if (act.category === "search") last.hasSearch = true;
      if (act.shortTarget && !last.targets.includes(act.shortTarget)) {
        last.targets.push(act.shortTarget);
      }
      if (act.status === "running") last.hasRunning = true;
      if (act.status !== "canceled") last.allCanceled = false;
      last.lastStatus = act.status;
      last.lastLabel = label;
      if (act.endedAtMs !== undefined) {
        last.endedAtMs = Math.max(last.endedAtMs ?? act.endedAtMs, act.endedAtMs);
      } else {
        last.endedAtMs = undefined;
      }
    } else {
      groups.push({
        bucket,
        hasRead: act.category === "read",
        hasSearch: act.category === "search",
        targets: act.shortTarget ? [act.shortTarget] : [],
        count: 1,
        hasRunning: act.status === "running",
        allCanceled: act.status === "canceled",
        lastStatus: act.status,
        startedAtMs: act.startedAtMs,
        endedAtMs: act.endedAtMs,
        lastLabel: label,
      });
    }
  }

  const stages: SynthesizedStage[] = groups.map((g, idx) => {
    const isLastGroup = idx === groups.length - 1;
    // Intermediate tool failures that the agent recovered from (e.g. grep 0 matches, probing
    // non-existent paths, sandboxed retries) are NOT task failures. Only mark the terminal
    // stage failed when the turn itself actually ended in error, and mark canceled terminal
    // stages pending only when the turn was canceled or the final group ended canceled.
    const endedCanceled = g.allCanceled || g.lastStatus === "canceled";
    const status: StepStatus =
      isRunning && g.hasRunning
        ? "in_progress"
        : !isRunning && turnFailed && isLastGroup
          ? "failed"
          : !isRunning && isLastGroup && (turnCanceled || endedCanceled)
            ? "pending"
            : "done";

    const uniqueTargets = g.targets.slice(0, 3);
    const subtitle =
      status === "in_progress"
        ? truncateText(g.lastLabel, 38)
        : uniqueTargets.length > 0
          ? truncateText(
              uniqueTargets.join(copy.listSeparator) +
                (g.targets.length > 3 ? copy.listMoreSuffix : ""),
              38,
            )
          : undefined;

    const title =
      g.bucket === "inspect"
        ? g.hasRead && g.hasSearch
          ? copy.stageInspect(g.count)
          : g.hasRead
            ? copy.stageRead(g.count)
            : copy.stageSearch(g.count)
        : stageTitleForCategory(g.bucket, g.count, copy);

    return {
      id: `auto-stage-${idx + 1}`,
      title,
      ...(subtitle ? { subtitle } : {}),
      status,
      startedAtMs: g.startedAtMs,
      completedAtMs: status === "in_progress" ? undefined : g.endedAtMs,
    };
  });

  if (isRunning) {
    const hasActiveStage = stages.some((s) => s.status === "in_progress");
    if (!hasActiveStage) {
      const lastEnded =
        stages.length > 0
          ? stages[stages.length - 1].completedAtMs ?? turnStartedAtMs ?? undefined
          : turnStartedAtMs ?? undefined;
      const trailingStart =
        stages.length > 0
          ? Math.max(lastEnded ?? 0, phaseStartedAtMs ?? 0) || undefined
          : undefined;
      if (currentPhase === "responding") {
        if (stages.length === 0 && hadThinking) {
          stages.push({
            id: "auto-stage-thinking",
            title: copy.stageThinking,
            status: "done",
            startedAtMs: thinkingStartedAtMs ?? turnStartedAtMs ?? undefined,
            completedAtMs: responseStartedAtMs ?? undefined,
          });
        }
        stages.push({
          id: "auto-stage-responding",
          title: copy.stageResponding,
          status: "in_progress",
          startedAtMs: trailingStart ?? responseStartedAtMs ?? lastEnded,
        });
      } else {
        stages.push({
          id: "auto-stage-thinking",
          title: copy.stageThinking,
          status: "in_progress",
          startedAtMs: trailingStart ?? thinkingStartedAtMs ?? lastEnded,
        });
      }
    }
  } else if (stages.length === 0 && (hadThinking || hadResponse)) {
    // Completed reasoning/reply turn with zero tool calls (e.g. "工作了 11s"): keep concise stages.
    const finalStatus: StepStatus = turnFailed
      ? "failed"
      : turnCanceled
        ? "pending"
        : "done";
    if (hadThinking) {
      const start = thinkingStartedAtMs ?? turnStartedAtMs ?? undefined;
      const end = hadResponse
        ? responseStartedAtMs ?? turnEndedAtMs ?? undefined
        : turnEndedAtMs ?? undefined;
      stages.push({
        id: "auto-stage-thinking",
        title: copy.stageThinking,
        status: hadResponse ? "done" : finalStatus,
        startedAtMs: start,
        completedAtMs: end,
      });
    }
    if (hadResponse) {
      const start = responseStartedAtMs ?? thinkingStartedAtMs ?? turnStartedAtMs ?? undefined;
      stages.push({
        id: "auto-stage-responding",
        title: copy.stageResponding,
        status: finalStatus,
        startedAtMs: start,
        completedAtMs: turnEndedAtMs ?? undefined,
      });
    }
  }

  return stages;
}

export function extractProgressFromTimelineItem(
  item: AgentTimelineItem,
): ParsedProgressUpdate | null {
  if (item.type === "todo") {
    return parseTodoTimelineItem(item.items);
  }
  if (item.type === "tool_call") {
    return parseToolCallProgress(item);
  }
  return null;
}

export function formatStepsAsMarkdown(steps: readonly ProgressStep[]): string {
  return steps
    .map((step) => {
      switch (step.status) {
        case "done":
          return `- [x] ${step.title}`;
        case "in_progress":
          return `- [ ] ${step.title} *(in progress)*`;
        case "failed":
          return `- [!] ${step.title} *(failed)*`;
        case "skipped":
          return `- [-] ~~${step.title}~~`;
        case "pending":
          return `- [ ] ${step.title}`;
      }
    })
    .join("\n");
}
