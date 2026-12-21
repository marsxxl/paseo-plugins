import type { PluginClientContext } from "@getpaseo/plugin/client";
import type {
  BookmarkItem,
  CompactToolCategory,
  CompactToolData,
  ToolCompactionMode,
} from "../shared/contracts";
import { truncateText } from "./i18n";

type PaseoTimelinePayload = Awaited<
  ReturnType<ReturnType<PluginClientContext["paseo"]["agents"]["ref"]>["timeline"]["refetch"]>
>;
export type AgentTimelineItem = PaseoTimelinePayload["entries"][number]["item"];
export type ToolCallTimelineItem = Extract<AgentTimelineItem, { type: "tool_call" }>;

export type CompactOutlineTimelineItem =
  | {
      readonly type: "user_message";
      readonly text: string;
      readonly messageId?: string;
      readonly clientMessageId?: string;
      readonly sourceCallId?: string;
      readonly attachmentSummary?: string;
    }
  | {
      readonly type: "assistant_message";
      readonly text: string;
      readonly messageId?: string;
    }
  | {
      readonly type: "tool_call";
      readonly callId: string;
      readonly status?: string;
    }
  | {
      readonly type: "error";
      readonly message?: string;
    };

export interface TimelineEntryLike {
  readonly item: CompactOutlineTimelineItem;
  readonly timestamp: string;
  readonly seqStart: number;
  readonly seqEnd?: number;
  readonly turnId?: string;
}

export interface RawTimelineEntryInput {
  readonly item: AgentTimelineItem;
  readonly timestamp: string;
  readonly seqStart: number;
  readonly seqEnd?: number;
  readonly turnId?: string;
}

export interface ConversationTurn {
  readonly turnIndex: number;
  readonly seqStart: number;
  readonly anchorKey: string;
  readonly turnId?: string;
  readonly userMessageId?: string;
  readonly clientMessageId?: string;
  readonly promptText: string;
  readonly promptTitle: string;
  readonly promptPreview: string;
  readonly assistantSnippet: string;
  readonly assistantFullText: string;
  readonly toolCallCount: number;
  readonly hasError: boolean;
  readonly isRunning: boolean;
  readonly timestamp: string;
}

/**
 * Normalize a tool name to its lowercase leaf identifier (strips `ns:tool`, `mcp/tool`, `pkg.tool`, `mcp__ns__tool`).
 */
export function normalizeToolName(rawName: string): string {
  const lower = rawName.trim().toLowerCase();
  const colonIdx = lower.lastIndexOf(":");
  const slashIdx = lower.lastIndexOf("/");
  const dotIdx = lower.lastIndexOf(".");
  const dunderIdx = lower.lastIndexOf("__");
  const cut = Math.max(colonIdx, slashIdx, dotIdx, dunderIdx >= 0 ? dunderIdx + 1 : -1);
  return cut >= 0 ? lower.slice(cut + 1) : lower;
}

type ToolNameKey = string;

// Tools owned by paseo-work-progress & paseo-agy-question-popup — NEVER touch or compact!
const PROTECTED_TOOL_NAMES = new Set<ToolNameKey>([
  "update_steps",
  "todo",
  "todowrite",
  "todo_write",
  "write_todos",
  "manage_todo_list",
  "todo_list",
  "update_todo",
  "update_todos",
  "todoread",
  "todo_read",
  "taskcreate",
  "task_create",
  "taskupdate",
  "task_update",
  "tasklist",
  "task_list",
  "taskget",
  "task_get",
  "update_plan",
  "create_plan",
  "set_plan",
  "write_plan",
  "ask_question",
  "askuserquestion",
  "ask_user_question",
]);

export function isProtectedToolName(
  rawName: string,
  mcp?: ToolCallTimelineItem["mcp"],
): boolean {
  // Paseo 0.20.3+: external MCP tools must not be confused with native progress/question tools.
  if (mcp) {
    return false;
  }
  const norm = normalizeToolName(rawName);
  if (PROTECTED_TOOL_NAMES.has(norm)) {
    return true;
  }
  const lower = rawName.trim().toLowerCase();
  for (const name of PROTECTED_TOOL_NAMES) {
    if (lower === name || lower.endsWith(`__${name}`) || lower.endsWith(`_${name}`)) {
      return true;
    }
  }
  return false;
}

const READ_SEARCH_TOOL_NAMES = new Set<ToolNameKey>([
  "read_file",
  "read",
  "view_file",
  "view_file_outline",
  "view_code_item",
  "grep",
  "grep_search",
  "ripgrep",
  "rg",
  "glob",
  "find_by_name",
  "ls",
  "list_dir",
  "list_directory",
  "list_files",
  "search_files",
  "codebase_search",
  "web_search",
  "search_web",
  "web_fetch",
  "fetch_url",
  "read_url_content",
  "list_resources",
  "read_resource",
]);

export function isReadOrSearchTool(item: ToolCallTimelineItem): boolean {
  // Paseo 0.20.3+: do not treat external MCP calls as local read/search tools by leaf name.
  if (item.mcp) {
    return false;
  }
  if (
    item.detail.type === "read" ||
    item.detail.type === "search" ||
    item.detail.type === "fetch"
  ) {
    return true;
  }
  return READ_SEARCH_TOOL_NAMES.has(normalizeToolName(item.name));
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function basename(filePath: string): string {
  const normalized = filePath.replace(/\\/g, "/").replace(/\/+$/, "");
  const idx = normalized.lastIndexOf("/");
  return idx >= 0 ? normalized.slice(idx + 1) : normalized;
}

function shallowTruncateValue(value: unknown, maxChars: number, depth = 0): unknown {
  if (value == null) return value;
  const t = typeof value;
  if (t === "string") {
    const str = value as string;
    return str.length > maxChars ? `${str.slice(0, maxChars)}…` : str;
  }
  if (t !== "object") {
    return value;
  }
  if (depth >= 3) {
    return Array.isArray(value) ? `[Array(${value.length})]` : "[Object]";
  }
  if (Array.isArray(value)) {
    const MAX_ITEMS = 12;
    const limit = Math.min(value.length, MAX_ITEMS);
    const itemBudget = Math.max(120, Math.floor(maxChars / Math.max(1, limit)));
    const out: unknown[] = [];
    for (let i = 0; i < limit; i += 1) {
      out.push(shallowTruncateValue(value[i], itemBudget, depth + 1));
    }
    if (value.length > MAX_ITEMS) {
      out.push(`… (+${value.length - MAX_ITEMS} items)`);
    }
    return out;
  }
  const rec = value as Record<string, unknown>;
  const keys = Object.keys(rec);
  const MAX_KEYS = 20;
  const limit = Math.min(keys.length, MAX_KEYS);
  const valBudget = Math.max(120, Math.floor(maxChars / Math.max(1, Math.min(limit, 8))));
  const out: Record<string, unknown> = {};
  for (let i = 0; i < limit; i += 1) {
    const key = keys[i];
    out[key] = shallowTruncateValue(rec[key], valBudget, depth + 1);
  }
  if (keys.length > MAX_KEYS) {
    out["…"] = `+${keys.length - MAX_KEYS} keys`;
  }
  return out;
}

function formatPreviewValue(value: unknown, maxChars: number): string | undefined {
  if (value == null) return undefined;
  let text: string;
  if (typeof value === "string") {
    const trimmedStart = value.trimStart();
    if (!trimmedStart) return undefined;
    if (trimmedStart.length <= maxChars) {
      const trimmed = trimmedStart.trimEnd();
      return trimmed || undefined;
    }
    return `${trimmedStart.slice(0, maxChars - 1).trimEnd()}…`;
  } else {
    try {
      const truncated = shallowTruncateValue(value, maxChars);
      text = JSON.stringify(truncated, null, 2);
    } catch {
      text = String(value);
    }
  }
  if (!text) return undefined;
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars - 1)}…`;
}

function extractUnknownTarget(input: unknown, fallbackName: string): {
  shortTarget: string;
  fullTarget: string;
} {
  const rec = asRecord(input);
  if (rec) {
    const pathVal =
      rec.file_path ??
      rec.filePath ??
      rec.path ??
      rec.Path ??
      rec.AbsolutePath ??
      rec.SearchPath ??
      rec.DirectoryPath ??
      rec.directory;
    if (typeof pathVal === "string" && pathVal.trim()) {
      const full = pathVal.trim();
      return { shortTarget: basename(full), fullTarget: full };
    }
    const queryVal =
      rec.pattern ??
      rec.Pattern ??
      rec.query ??
      rec.Query ??
      rec.CommandLine ??
      rec.command ??
      rec.url ??
      rec.Url;
    if (typeof queryVal === "string" && queryVal.trim()) {
      const full = queryVal.trim();
      return { shortTarget: truncateText(full, 48), fullTarget: full };
    }
  }
  return { shortTarget: fallbackName, fullTarget: fallbackName };
}

function inferCategoryFromName(normName: string): {
  category: CompactToolCategory;
  badge: string;
} {
  if (normName.includes("read") || normName.includes("view_file") || normName.includes("view_code")) {
    return { category: "read", badge: "READ" };
  }
  if (normName.includes("grep")) {
    return { category: "search", badge: "GREP" };
  }
  if (normName.includes("glob") || normName.includes("find")) {
    return { category: "search", badge: "GLOB" };
  }
  if (normName === "ls" || normName.includes("list_dir") || normName.includes("list_files")) {
    return { category: "search", badge: "LS" };
  }
  if (normName.includes("search")) {
    return { category: "search", badge: "SEARCH" };
  }
  if (normName.includes("fetch") || normName.includes("url")) {
    return { category: "fetch", badge: "FETCH" };
  }
  if (normName.includes("bash") || normName.includes("command") || normName.includes("shell")) {
    return { category: "shell", badge: "SHELL" };
  }
  if (normName.includes("edit") || normName.includes("replace")) {
    return { category: "edit", badge: "EDIT" };
  }
  if (normName.includes("write")) {
    return { category: "write", badge: "WRITE" };
  }
  return {
    category: "other",
    badge: normName.slice(0, 10).toUpperCase() || "TOOL",
  };
}

const DELIVERED_TURN_TRIGGER_TOOL_NAMES = new Set<ToolNameKey>([
  "heartbeat",
  "agent_message",
  "agent_finished",
  "agent_errored",
  "agent_needs_permission",
  "agent_closed",
  "provider_switch",
]);

/**
 * Protects incoming inter-agent messages and Paseo timeline-turn trigger tool calls
 * (`heartbeat`, `agent_message`, `agent_finished`, etc.) from being hidden or compacted.
 */
export function isDeliveredTurnTriggerToolCall(item: ToolCallTimelineItem): boolean {
  if ((item as { agentMessage?: unknown }).agentMessage) {
    return true;
  }
  if (item.mcp) {
    return false;
  }
  const rawLower = item.name.trim().toLowerCase();
  if (DELIVERED_TURN_TRIGGER_TOOL_NAMES.has(rawLower)) {
    return true;
  }
  return DELIVERED_TURN_TRIGGER_TOOL_NAMES.has(normalizeToolName(item.name));
}

/**
 * Returns true when a completed tool call should be completely hidden from the timeline
 * (returning `{ items: [] }`), while strictly protecting progress/plan/question/failed/live tools.
 */
export function shouldHideToolCall(
  item: ToolCallTimelineItem,
  phase: "streaming" | "complete",
  mode: ToolCompactionMode,
): boolean {
  if (mode !== "hide_read_search" && mode !== "hide_all_completed") return false;
  if (phase !== "complete" || item.status !== "completed") return false;
  if (isDeliveredTurnTriggerToolCall(item)) {
    return false;
  }
  if (
    isProtectedToolName(item.name, item.mcp) ||
    item.detail.type === "plan" ||
    item.detail.type === "sub_agent" ||
    item.detail.type === "worktree_setup"
  ) {
    return false;
  }
  if (
    item.metadata &&
    (item.metadata.awaitingApproval === true ||
      item.metadata.pendingPermission === true ||
      item.metadata.requiresApproval === true)
  ) {
    return false;
  }
  if (mode === "hide_read_search") {
    return isReadOrSearchTool(item);
  }
  return true;
}

/**
 * Builds compact timeline renderer payload for a completed tool call, or returns null
 * to leave the built-in Paseo tool card untouched.
 */
export function buildCompactToolData(
  item: ToolCallTimelineItem,
  phase: "streaming" | "complete",
  mode: ToolCompactionMode,
): CompactToolData | null {
  if (mode !== "read_search" && mode !== "all_completed") return null;

  // Never compact active/streaming, failed, canceled, or approval-waiting tools (fast O(1) bailout).
  if (phase !== "complete" || item.status !== "completed") {
    return null;
  }

  // Never compact incoming inter-agent messages or delivered turn-trigger tools (e.g. heartbeat).
  if (isDeliveredTurnTriggerToolCall(item)) {
    return null;
  }

  // CRITICAL ZERO-CONFLICT GUARD: never touch progress/plan/question/sub_agent/worktree_setup tools.
  if (
    isProtectedToolName(item.name, item.mcp) ||
    item.detail.type === "plan" ||
    item.detail.type === "sub_agent" ||
    item.detail.type === "worktree_setup"
  ) {
    return null;
  }
  if (
    item.metadata &&
    (item.metadata.awaitingApproval === true ||
      item.metadata.pendingPermission === true ||
      item.metadata.requiresApproval === true)
  ) {
    return null;
  }

  if (mode === "read_search" && !isReadOrSearchTool(item)) {
    return null;
  }

  const detail = item.detail;
  const MAX_DETAIL_CHARS = 3600;

  // Paseo 0.20.3+: render structured MCP calls cleanly as `MCP` + `server/tool`,
  // extracting input/output previews across all ToolCallDetail variants.
  if (item.mcp) {
    const serverName = item.mcp.server.trim();
    const toolName = item.mcp.tool.trim() || normalizeToolName(item.name);
    const fullTarget = serverName ? `${serverName}/${toolName}` : toolName;
    let rawInput: unknown;
    let rawOutput: unknown;
    switch (detail.type) {
      case "read":
        rawInput =
          detail.offset !== undefined && detail.limit !== undefined
            ? `${detail.filePath} (L${detail.offset}-${detail.offset + detail.limit})`
            : detail.filePath;
        rawOutput = detail.content;
        break;
      case "search": {
        rawInput = detail.query;
        const contentStr = detail.content?.trim();
        const filesStr =
          detail.filePaths && detail.filePaths.length > 0 ? detail.filePaths.join("\n") : undefined;
        const webStr =
          detail.webResults && detail.webResults.length > 0
            ? detail.webResults.map((r) => `${r.title} (${r.url})`).join("\n")
            : undefined;
        rawOutput =
          contentStr && webStr
            ? `${contentStr}\n\n${webStr}`
            : (contentStr || filesStr || webStr);
        break;
      }
      case "shell":
        rawInput = detail.cwd ? `${detail.command}\ncwd: ${detail.cwd}` : detail.command;
        rawOutput = detail.output;
        break;
      case "write":
        rawInput = detail.filePath;
        rawOutput = detail.content;
        break;
      case "edit":
        rawInput = detail.filePath;
        rawOutput = detail.unifiedDiff ?? detail.newString;
        break;
      case "fetch":
        rawInput = detail.prompt ?? detail.url;
        rawOutput = detail.result;
        break;
      case "plain_text":
        rawInput = detail.label;
        rawOutput = detail.text;
        break;
      case "unknown":
        rawInput = detail.input;
        rawOutput = detail.output;
        break;
    }
    return {
      callId: item.callId,
      toolName: item.name,
      badge: "MCP",
      category: "other",
      target: truncateText(fullTarget, 56),
      fullTarget,
      ...(rawInput !== undefined ? { inputPreview: formatPreviewValue(rawInput, 1400) } : {}),
      ...(rawOutput !== undefined
        ? { outputPreview: formatPreviewValue(rawOutput, MAX_DETAIL_CHARS) }
        : {}),
      status: item.status,
    };
  }

  switch (detail.type) {
    case "read": {
      const rangeMetric =
        detail.offset !== undefined && detail.limit !== undefined
          ? `L${detail.offset}-${detail.offset + detail.limit}`
          : detail.offset !== undefined
            ? `L${detail.offset}+`
            : undefined;
      return {
        callId: item.callId,
        toolName: item.name,
        badge: "READ",
        category: "read",
        target: basename(detail.filePath),
        fullTarget: detail.filePath,
        ...(rangeMetric ? { metric: rangeMetric } : {}),
        ...(detail.content ? { outputPreview: formatPreviewValue(detail.content, MAX_DETAIL_CHARS) } : {}),
        status: item.status,
      };
    }
    case "search": {
      const badge =
        detail.toolName === "glob"
          ? "GLOB"
          : detail.toolName === "grep"
            ? "GREP"
            : detail.toolName === "web_search"
              ? "WEB"
              : "SEARCH";
      let metric: string | undefined;
      if (typeof detail.numMatches === "number") {
        metric = `${detail.numMatches} hits`;
      } else if (typeof detail.numFiles === "number") {
        metric = `${detail.numFiles} files`;
      } else if (detail.filePaths && detail.filePaths.length > 0) {
        metric = `${detail.filePaths.length} files`;
      } else if (detail.webResults && detail.webResults.length > 0) {
        metric = `${detail.webResults.length} results`;
      }
      const contentStr = detail.content?.trim();
      const filesStr =
        detail.filePaths && detail.filePaths.length > 0 ? detail.filePaths.join("\n") : undefined;
      const webStr =
        detail.webResults && detail.webResults.length > 0
          ? detail.webResults.map((r) => `${r.title} (${r.url})`).join("\n")
          : undefined;
      const outputText =
        contentStr && webStr
          ? `${contentStr}\n\n${webStr}`
          : (contentStr || filesStr || webStr);
      return {
        callId: item.callId,
        toolName: item.name,
        badge,
        category: "search",
        target: truncateText(detail.query, 56),
        fullTarget: detail.query,
        ...(metric ? { metric } : {}),
        ...(outputText ? { outputPreview: formatPreviewValue(outputText, MAX_DETAIL_CHARS) } : {}),
        status: item.status,
      };
    }
    case "fetch": {
      const metric = detail.code ? `HTTP ${detail.code}` : undefined;
      return {
        callId: item.callId,
        toolName: item.name,
        badge: "FETCH",
        category: "fetch",
        target: truncateText(detail.url, 56),
        fullTarget: detail.url,
        ...(metric ? { metric } : {}),
        ...(detail.prompt ? { inputPreview: formatPreviewValue(detail.prompt, 800) } : {}),
        ...(detail.result ? { outputPreview: formatPreviewValue(detail.result, MAX_DETAIL_CHARS) } : {}),
        status: item.status,
      };
    }
    case "shell": {
      const metric =
        typeof detail.exitCode === "number" ? `exit ${detail.exitCode}` : undefined;
      return {
        callId: item.callId,
        toolName: item.name,
        badge: "SHELL",
        category: "shell",
        target: truncateText(detail.command, 56),
        fullTarget: detail.command,
        ...(metric ? { metric } : {}),
        ...(detail.cwd ? { inputPreview: `cwd: ${detail.cwd}` } : {}),
        ...(detail.output ? { outputPreview: formatPreviewValue(detail.output, MAX_DETAIL_CHARS) } : {}),
        status: item.status,
      };
    }
    case "edit": {
      const diffPreview = detail.unifiedDiff ?? detail.newString;
      return {
        callId: item.callId,
        toolName: item.name,
        badge: "EDIT",
        category: "edit",
        target: basename(detail.filePath),
        fullTarget: detail.filePath,
        ...(diffPreview ? { outputPreview: formatPreviewValue(diffPreview, MAX_DETAIL_CHARS) } : {}),
        status: item.status,
      };
    }
    case "write": {
      return {
        callId: item.callId,
        toolName: item.name,
        badge: "WRITE",
        category: "write",
        target: basename(detail.filePath),
        fullTarget: detail.filePath,
        ...(detail.content ? { outputPreview: formatPreviewValue(detail.content, MAX_DETAIL_CHARS) } : {}),
        status: item.status,
      };
    }
    case "plain_text": {
      const label = detail.label ?? item.name;
      return {
        callId: item.callId,
        toolName: item.name,
        badge: "TOOL",
        category: "other",
        target: truncateText(label, 52),
        fullTarget: label,
        ...(detail.text ? { outputPreview: formatPreviewValue(detail.text, MAX_DETAIL_CHARS) } : {}),
        status: item.status,
      };
    }
    case "unknown": {
      const normName = normalizeToolName(item.name);
      const inferred = inferCategoryFromName(normName);
      const targetInfo = extractUnknownTarget(detail.input, normName);
      return {
        callId: item.callId,
        toolName: item.name,
        badge: inferred.badge,
        category: inferred.category,
        target: targetInfo.shortTarget,
        fullTarget: targetInfo.fullTarget,
        ...(detail.input !== undefined
          ? { inputPreview: formatPreviewValue(detail.input, 1400) }
          : {}),
        ...(detail.output !== undefined
          ? { outputPreview: formatPreviewValue(detail.output, MAX_DETAIL_CHARS) }
          : {}),
        status: item.status,
      };
    }
    default:
      return null;
  }
}

const MAX_STREAM_ASSISTANT_CHARS = 2400;
const MAX_OUTLINE_USER_CHARS = 4000;
const MAX_OUTLINE_ERROR_CHARS = 300;

/**
 * Strips bulky tool inputs/outputs/diffs, thinking/reasoning bodies, attachments, and
 * oversized message payloads down to the minimal fields consumed by `parseTimelineTurns`.
 */
function summarizeUserAttachments(item: AgentTimelineItem): string | undefined {
  const rec = asRecord(item);
  if (!rec) return undefined;
  const attachments = Array.isArray(rec.attachments) ? rec.attachments : [];
  const images = Array.isArray(rec.images) ? rec.images : [];
  const total = attachments.length + images.length;
  if (total === 0) return undefined;

  const labels: string[] = [];
  const collectLabel = (entry: unknown) => {
    if (labels.length >= 2) return;
    const obj = asRecord(entry);
    if (!obj) return;
    const candidate =
      obj.title ?? obj.name ?? obj.filename ?? obj.fileName ?? obj.identifier ?? obj.label;
    if (typeof candidate === "string") {
      const cleaned = candidate.replace(/\s+/g, " ").trim();
      if (cleaned) {
        labels.push(truncateText(cleaned, 28));
      }
    }
  };
  for (const att of attachments) collectLabel(att);
  for (const img of images) collectLabel(img);

  if (labels.length > 0) {
    const extra = total > labels.length ? ` +${total - labels.length}` : "";
    return `📎 ${labels.join(", ")}${extra}`;
  }
  if (images.length > 0 && attachments.length === 0) {
    return images.length === 1 ? "📎 [Image]" : `📎 [${images.length} images]`;
  }
  return total === 1 ? "📎 [Attachment]" : `📎 [${total} attachments]`;
}

export function compactOutlineItem(item: AgentTimelineItem): CompactOutlineTimelineItem | null {
  if (item.type === "user_message") {
    const rawText = item.text ?? "";
    const text =
      rawText.length > MAX_OUTLINE_USER_CHARS
        ? rawText.slice(0, MAX_OUTLINE_USER_CHARS)
        : rawText;
    const attachmentSummary = summarizeUserAttachments(item);
    return {
      type: "user_message",
      text,
      ...(item.messageId ? { messageId: item.messageId } : {}),
      ...(item.clientMessageId ? { clientMessageId: item.clientMessageId } : {}),
      ...(attachmentSummary ? { attachmentSummary } : {}),
    };
  }
  if (item.type === "assistant_message") {
    const rawText = item.text ?? "";
    const text =
      rawText.length > MAX_STREAM_ASSISTANT_CHARS
        ? rawText.slice(0, MAX_STREAM_ASSISTANT_CHARS)
        : rawText;
    return {
      type: "assistant_message",
      text,
      ...(item.messageId ? { messageId: item.messageId } : {}),
    };
  }
  if (item.type === "tool_call") {
    // Paseo projects incoming `agentMessage` (`event === "message"`) tool calls into
    // `[data-testid="user-message"]` bubbles; mirror that projection here so Outline TOC
    // turn indexing stays 1:1 synchronized with the DOM.
    const incomingAgentMsg = item.agentMessage;
    if (incomingAgentMsg && incomingAgentMsg.event === "message") {
      const rawText = incomingAgentMsg.text ?? "";
      const text =
        rawText.length > MAX_OUTLINE_USER_CHARS
          ? rawText.slice(0, MAX_OUTLINE_USER_CHARS)
          : rawText;
      const senderTitle = incomingAgentMsg.sender?.title?.trim();
      const attachmentSummary = !text.trim()
        ? senderTitle || incomingAgentMsg.sender?.id || "Agent"
        : undefined;
      return {
        type: "user_message",
        text,
        sourceCallId: item.callId,
        ...(attachmentSummary ? { attachmentSummary } : {}),
      };
    }
    return {
      type: "tool_call",
      callId: item.callId,
      ...(item.status ? { status: item.status } : {}),
    };
  }
  if (item.type === "error") {
    const rawMsg = item.message ?? "";
    const message =
      rawMsg.length > MAX_OUTLINE_ERROR_CHARS
        ? rawMsg.slice(0, MAX_OUTLINE_ERROR_CHARS)
        : rawMsg;
    return {
      type: "error",
      ...(message ? { message } : {}),
    };
  }
  if (item.type === "notification" && item.level === "error") {
    const rawMsg = item.message ?? "";
    const message =
      rawMsg.length > MAX_OUTLINE_ERROR_CHARS
        ? rawMsg.slice(0, MAX_OUTLINE_ERROR_CHARS)
        : rawMsg;
    return {
      type: "error",
      ...(message ? { message } : {}),
    };
  }
  return null;
}

export function compactTimelineEntries(
  entries: readonly RawTimelineEntryInput[],
): TimelineEntryLike[] {
  const out: TimelineEntryLike[] = [];
  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i];
    const compactItem = compactOutlineItem(entry.item);
    if (!compactItem) continue;
    out.push({
      item: compactItem,
      timestamp: entry.timestamp,
      seqStart: entry.seqStart,
      ...(entry.seqEnd !== undefined ? { seqEnd: entry.seqEnd } : {}),
      ...(entry.turnId ? { turnId: entry.turnId } : {}),
    });
  }
  return out;
}

export function normalizeAnchorText(text: string): string {
  return text.replace(/\s+/g, " ").trim().toLowerCase();
}

function fnv1a32Hex(input: string, seed: number): string {
  let hash = seed >>> 0;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

export function computePromptFingerprint(text: string): string {
  const norm = normalizeAnchorText(text);
  if (!norm) return "empty";
  const h1 = fnv1a32Hex(norm, 0x811c9dc5);
  const h2 = fnv1a32Hex(`${norm.length}:${norm}`, 0x9e3779b9);
  return `${h1}${h2}_${norm.length}`;
}

export function buildTurnAnchorKey(input: {
  userMessageId?: string;
  turnId?: string;
  timestamp?: string;
  promptText: string;
  seqStart?: number;
}): string {
  if (input.userMessageId) {
    return `msg:${input.userMessageId}`;
  }
  if (input.turnId) {
    return `turn:${input.turnId}`;
  }
  const fp = computePromptFingerprint(input.promptText);
  if (input.timestamp) {
    return `ts:${input.timestamp}:${fp}`;
  }
  if (typeof input.seqStart === "number" && input.seqStart >= 0) {
    return `seq:${input.seqStart}:${fp}`;
  }
  return `fp:${fp}`;
}

function textsRoughlyMatch(a: string, b: string): boolean {
  const na = normalizeAnchorText(a);
  const nb = normalizeAnchorText(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  const minLen = Math.min(na.length, nb.length);
  return minLen >= 24 && (na.startsWith(nb) || nb.startsWith(na));
}

function replyRoughlyMatches(bmReply: string, turn: ConversationTurn): boolean {
  const normBm = normalizeAnchorText(bmReply);
  if (normBm.length < 12) return false;
  const normFull = normalizeAnchorText(turn.assistantFullText || turn.assistantSnippet);
  if (!normFull) return false;
  const probe = normBm.replace(/…$/, "").slice(0, 72);
  return probe.length >= 12 && normFull.includes(probe);
}

/**
 * Matches saved bookmarks to currently loaded turns using stable anchors first
 * (anchorKey / userMessageId / turnId / seqStart / timestamp + prompt) and falling back
 * to content-verified matching for legacy bookmarks without anchor metadata.
 * Returns a map keyed by `turn.anchorKey`.
 */
export function matchBookmarksToTurns(
  bookmarks: readonly BookmarkItem[],
  turns: readonly ConversationTurn[],
): Map<string, BookmarkItem> {
  const matched = new Map<string, BookmarkItem>();
  if (bookmarks.length === 0 || turns.length === 0) {
    return matched;
  }

  const turnByAnchorKey = new Map<string, ConversationTurn>();
  const turnByMessageId = new Map<string, ConversationTurn>();
  const turnByTurnId = new Map<string, ConversationTurn>();
  let minLoadedSeq = Number.POSITIVE_INFINITY;

  for (const turn of turns) {
    turnByAnchorKey.set(turn.anchorKey, turn);
    if (turn.userMessageId && !turnByMessageId.has(turn.userMessageId)) {
      turnByMessageId.set(turn.userMessageId, turn);
    }
    if (turn.turnId && !turnByTurnId.has(turn.turnId)) {
      turnByTurnId.set(turn.turnId, turn);
    }
    if (turn.seqStart < minLoadedSeq) {
      minLoadedSeq = turn.seqStart;
    }
  }

  const remaining: BookmarkItem[] = [];

  // Pass 1: Strong exact identity anchors (anchorKey, userMessageId, turnId)
  for (const bm of bookmarks) {
    let hit: ConversationTurn | undefined;
    if (bm.anchorKey) {
      hit = turnByAnchorKey.get(bm.anchorKey);
    }
    if (!hit && bm.userMessageId) {
      hit = turnByMessageId.get(bm.userMessageId);
    }
    if (!hit && bm.turnId) {
      hit = turnByTurnId.get(bm.turnId);
    }
    if (hit && !matched.has(hit.anchorKey)) {
      matched.set(hit.anchorKey, bm);
    } else if (!hit) {
      remaining.push(bm);
    }
  }

  // Pass 2: Stable sequence or timestamp + prompt fingerprint anchors
  const afterPass2: BookmarkItem[] = [];
  for (const bm of remaining) {
    let hit: ConversationTurn | undefined;
    if (bm.turnSeqStart !== undefined) {
      hit = turns.find(
        (t) =>
          !matched.has(t.anchorKey) &&
          t.seqStart === bm.turnSeqStart &&
          (!bm.promptText.trim() || textsRoughlyMatch(bm.promptText, t.promptText)),
      );
    }
    if (!hit && bm.turnTimestamp) {
      hit = turns.find(
        (t) =>
          !matched.has(t.anchorKey) &&
          t.timestamp === bm.turnTimestamp &&
          (!bm.promptText.trim() || textsRoughlyMatch(bm.promptText, t.promptText)),
      );
    }
    if (hit) {
      matched.set(hit.anchorKey, bm);
    } else {
      afterPass2.push(bm);
    }
  }

  // Pass 3: Legacy compatibility (content + replySnippet + turnIndex tie-breaker)
  // Never falsely bind a bookmark whose explicit strong ID/seq belongs to unloaded history.
  for (const bm of afterPass2) {
    if (
      bm.userMessageId ||
      bm.turnId ||
      bm.anchorKey?.startsWith("msg:") ||
      bm.anchorKey?.startsWith("turn:")
    ) {
      continue;
    }
    if (bm.turnSeqStart !== undefined && bm.turnSeqStart < minLoadedSeq) {
      continue;
    }

    const normBmPrompt = normalizeAnchorText(bm.promptText);
    if (!normBmPrompt) {
      if (bm.turnIndex > 0) {
        const blankTurn = turns.find(
          (t) =>
            !matched.has(t.anchorKey) &&
            t.turnIndex === bm.turnIndex &&
            normalizeAnchorText(t.promptText).length === 0,
        );
        if (blankTurn) matched.set(blankTurn.anchorKey, bm);
      }
      continue;
    }

    let bestTurn: ConversationTurn | null = null;
    let bestScore = -1;
    let bestDist = Number.POSITIVE_INFINITY;

    for (const turn of turns) {
      if (matched.has(turn.anchorKey)) continue;
      if (!textsRoughlyMatch(bm.promptText, turn.promptText)) continue;

      let score = 0;
      if (normalizeAnchorText(turn.promptText) === normBmPrompt) {
        score += 100;
      } else {
        score += 60;
      }
      if (bm.replySnippet && replyRoughlyMatches(bm.replySnippet, turn)) {
        score += 50;
      }
      if (bm.turnIndex > 0 && turn.turnIndex === bm.turnIndex) {
        score += 10;
      }
      const dist = bm.turnIndex > 0 ? Math.abs(turn.turnIndex - bm.turnIndex) : 0;
      if (score > bestScore || (score === bestScore && dist < bestDist)) {
        bestScore = score;
        bestDist = dist;
        bestTurn = turn;
      }
    }

    if (bestTurn) {
      matched.set(bestTurn.anchorKey, bm);
    }
  }

  return matched;
}

function mergeAssistantStreamText(prevText: string, incomingText: string): string {
  if (!prevText) return incomingText;
  if (!incomingText || incomingText === prevText) return prevText;
  if (incomingText.startsWith(prevText)) return incomingText;
  // Ignore stale shorter cumulative snapshots while keeping short incremental deltas intact.
  if (incomingText.length >= 24 && prevText.startsWith(incomingText)) {
    return prevText;
  }

  // Detect cumulative snapshots that slightly rewrote/normalized earlier characters
  // (e.g. CRLF -> LF, trimmed whitespace, or markdown reformatting) by checking common prefix.
  if (prevText.length >= 16 && incomingText.length >= Math.floor(prevText.length * 0.6)) {
    const maxCheck = Math.min(prevText.length, incomingText.length);
    let commonLen = 0;
    while (commonLen < maxCheck && prevText.charCodeAt(commonLen) === incomingText.charCodeAt(commonLen)) {
      commonLen += 1;
    }
    if (commonLen >= Math.min(24, Math.floor(prevText.length * 0.6))) {
      return incomingText;
    }
    const normPrev = prevText.replace(/\s+/g, " ").trim();
    const normIncoming = incomingText.replace(/\s+/g, " ").trim();
    if (normPrev.length >= 16) {
      if (normIncoming.startsWith(normPrev)) {
        return incomingText;
      }
      const normMax = Math.min(normPrev.length, normIncoming.length);
      let normCommon = 0;
      while (normCommon < normMax && normPrev.charCodeAt(normCommon) === normIncoming.charCodeAt(normCommon)) {
        normCommon += 1;
      }
      if (normCommon >= Math.max(20, Math.floor(normPrev.length * 0.7))) {
        return incomingText;
      }
    }
  }

  // Detect suffix-prefix overlap between trailing part of prevText and start of incomingText.
  if (prevText.length >= 12 && incomingText.length >= 12) {
    const maxOverlap = Math.min(prevText.length, incomingText.length, 256);
    for (let overlap = maxOverlap; overlap >= 12; overlap -= 1) {
      if (prevText.endsWith(incomingText.slice(0, overlap))) {
        return prevText + incomingText.slice(overlap);
      }
    }
  }

  return prevText + incomingText;
}

/**
 * Incrementally folds a single live timeline stream item into the loaded entry array
 * without triggering full timeline refetches. Returns the original array reference when
 * the event has no visible effect on the outline so React skips unnecessary re-renders.
 */
export function applyTimelineStreamItem(
  prev: readonly TimelineEntryLike[],
  incoming: {
    readonly item: AgentTimelineItem;
    readonly timestamp: string;
    readonly seq?: number;
    readonly turnId?: string;
  },
): TimelineEntryLike[] {
  const { timestamp, turnId } = incoming;
  const item = compactOutlineItem(incoming.item);
  if (!item) {
    return prev as TimelineEntryLike[];
  }

  const lastEntry = prev.length > 0 ? prev[prev.length - 1] : undefined;
  const maxExistingSeq = lastEntry
    ? Math.max(lastEntry.seqEnd ?? lastEntry.seqStart, lastEntry.seqStart)
    : 0;
  const seq = typeof incoming.seq === "number" ? incoming.seq : maxExistingSeq + 1;

  // Dedupe exact sequence numbers already present in the tail
  if (typeof incoming.seq === "number" && prev.length > 0) {
    for (let i = prev.length - 1; i >= 0; i -= 1) {
      const e = prev[i];
      const eEnd = e.seqEnd ?? e.seqStart;
      if (eEnd < incoming.seq) break;
      if (e.seqStart <= incoming.seq && incoming.seq <= eEnd) {
        if (item.type === "tool_call" && e.item.type === "tool_call" && e.item.callId === item.callId) {
          if (e.item.status === item.status) {
            return prev as TimelineEntryLike[];
          }
          const updated = prev.slice();
          updated[i] = { ...e, item };
          return updated;
        }
        return prev as TimelineEntryLike[];
      }
    }
  }

  const insertSorted = (entry: TimelineEntryLike): TimelineEntryLike[] => {
    if (prev.length === 0 || entry.seqStart >= prev[prev.length - 1].seqStart) {
      return [...prev, entry];
    }
    const next = prev.slice();
    let insertAt = next.length;
    while (insertAt > 0 && next[insertAt - 1].seqStart > entry.seqStart) {
      insertAt -= 1;
    }
    next.splice(insertAt, 0, entry);
    return next;
  };

  if (item.type === "user_message") {
    const incomingMsgId = item.messageId ?? item.clientMessageId;
    const incomingCallId = item.sourceCallId;
    if (incomingMsgId || incomingCallId) {
      const scanStart = Math.max(0, prev.length - 12);
      for (let i = prev.length - 1; i >= scanStart; i -= 1) {
        const existingItem = prev[i].item;
        if (existingItem.type === "user_message") {
          const existingMsgId = existingItem.messageId ?? existingItem.clientMessageId;
          if (incomingMsgId && existingMsgId && existingMsgId === incomingMsgId) {
            return prev as TimelineEntryLike[];
          }
          if (incomingCallId && existingItem.sourceCallId === incomingCallId) {
            if (existingItem.text === item.text) {
              return prev as TimelineEntryLike[];
            }
            const next = prev.slice();
            next[i] = {
              ...prev[i],
              item,
              seqEnd: Math.max(prev[i].seqEnd ?? prev[i].seqStart, seq),
            };
            return next;
          }
        }
      }
    }
    return insertSorted({
      item,
      timestamp,
      seqStart: seq,
      seqEnd: seq,
      ...(turnId ? { turnId } : {}),
    });
  }

  if (item.type === "tool_call") {
    const scanStart = Math.max(0, prev.length - 80);
    for (let i = prev.length - 1; i >= scanStart; i -= 1) {
      const existing = prev[i];
      if (existing.item.type === "tool_call" && existing.item.callId === item.callId) {
        // Outline only surfaces distinct toolCallCount and failed status.
        if (existing.item.status === item.status) {
          return prev as TimelineEntryLike[];
        }
        const next = prev.slice();
        next[i] = {
          ...existing,
          item,
          seqEnd: Math.max(existing.seqEnd ?? existing.seqStart, seq),
        };
        return next;
      }
    }
    return insertSorted({
      item,
      timestamp,
      seqStart: seq,
      seqEnd: seq,
      ...(turnId ? { turnId } : {}),
    });
  }

  if (item.type === "assistant_message") {
    const incomingText = item.text ?? "";
    if (!incomingText) {
      return prev as TimelineEntryLike[];
    }
    if (lastEntry && lastEntry.item.type === "assistant_message") {
      const sameMessage =
        (item.messageId && lastEntry.item.messageId === item.messageId) ||
        (!item.messageId &&
          !lastEntry.item.messageId &&
          (!turnId || !lastEntry.turnId || turnId === lastEntry.turnId));
      if (sameMessage) {
        const prevText = lastEntry.item.text ?? "";
        if (incomingText === prevText) {
          return prev as TimelineEntryLike[];
        }
        // Once the prefix exceeds what the outline snippet/excerpt displays, skip extra streaming renders.
        if (prevText.length >= MAX_STREAM_ASSISTANT_CHARS) {
          return prev as TimelineEntryLike[];
        }
        const combined = mergeAssistantStreamText(prevText, incomingText);
        const clipped =
          combined.length > MAX_STREAM_ASSISTANT_CHARS
            ? combined.slice(0, MAX_STREAM_ASSISTANT_CHARS)
            : combined;
        if (clipped === prevText) {
          return prev as TimelineEntryLike[];
        }
        const next = prev.slice();
        next[next.length - 1] = {
          ...lastEntry,
          item: {
            ...lastEntry.item,
            text: clipped,
          },
          seqEnd: Math.max(lastEntry.seqEnd ?? lastEntry.seqStart, seq),
        };
        return next;
      }
    }

    if (!incomingText.trim()) {
      return prev as TimelineEntryLike[];
    }
    const clipped =
      incomingText.length > MAX_STREAM_ASSISTANT_CHARS
        ? incomingText.slice(0, MAX_STREAM_ASSISTANT_CHARS)
        : incomingText;
    return insertSorted({
      item: {
        ...item,
        text: clipped,
      },
      timestamp,
      seqStart: seq,
      seqEnd: seq,
      ...(turnId ? { turnId } : {}),
    });
  }

  // item.type === "error"
  if (
    lastEntry &&
    lastEntry.item.type === "error" &&
    lastEntry.item.message === item.message &&
    (!turnId || !lastEntry.turnId || turnId === lastEntry.turnId)
  ) {
    return prev as TimelineEntryLike[];
  }
  return insertSorted({
    item,
    timestamp,
    seqStart: seq,
    seqEnd: seq,
    ...(turnId ? { turnId } : {}),
  });
}

function extractCleanPromptTitle(promptText: string): string {
  const lines = promptText
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.replace(/^[\s>#*-]+/, "").trim())
    .filter((line) => line.length > 0);
  const first = lines[0] ?? promptText.trim();
  return truncateText(first, 64);
}

function turnsAreEqual(a: ConversationTurn, b: ConversationTurn): boolean {
  return (
    a.turnIndex === b.turnIndex &&
    a.seqStart === b.seqStart &&
    a.anchorKey === b.anchorKey &&
    a.turnId === b.turnId &&
    a.userMessageId === b.userMessageId &&
    a.clientMessageId === b.clientMessageId &&
    a.promptText === b.promptText &&
    a.promptTitle === b.promptTitle &&
    a.promptPreview === b.promptPreview &&
    a.assistantSnippet === b.assistantSnippet &&
    a.assistantFullText === b.assistantFullText &&
    a.toolCallCount === b.toolCallCount &&
    a.hasError === b.hasError &&
    a.isRunning === b.isRunning &&
    a.timestamp === b.timestamp
  );
}

/**
 * Parses Paseo timeline entries into ordered conversation turns (#1, #2, ...).
 * When `prevTurns` is provided, unchanged turns preserve their previous object identity
 * so memoized outline rows avoid re-rendering during streaming.
 */
export function parseTimelineTurns(
  entries: readonly TimelineEntryLike[],
  agentIsRunning: boolean,
  prevTurns?: readonly ConversationTurn[],
): ConversationTurn[] {
  const prevByAnchorKey = new Map<string, ConversationTurn>();
  if (prevTurns) {
    for (let i = 0; i < prevTurns.length; i += 1) {
      prevByAnchorKey.set(prevTurns[i].anchorKey, prevTurns[i]);
    }
  }

  const turns: ConversationTurn[] = [];
  const usedAnchorKeys = new Set<string>();
  let current: {
    turnIndex: number;
    seqStart: number;
    turnId?: string;
    userMessageId?: string;
    clientMessageId?: string;
    promptText: string;
    attachmentSummary?: string;
    assistantParts: string[];
    toolCallIds: Set<ToolNameKey>;
    hasError: boolean;
    timestamp: string;
  } | null = null;

  const flush = (isLast: boolean) => {
    if (!current) return;
    const assistantFullText = current.assistantParts.join("\n\n").trim();
    const promptTrimmed = current.promptText.trim();
    const baseAnchorKey = buildTurnAnchorKey({
      userMessageId: current.userMessageId,
      turnId: current.turnId,
      timestamp: current.timestamp,
      promptText: promptTrimmed,
      seqStart: current.seqStart,
    });
    const anchorKey = usedAnchorKeys.has(baseAnchorKey)
      ? `${baseAnchorKey}:seq:${current.seqStart}`
      : baseAnchorKey;
    usedAnchorKeys.add(anchorKey);

    const candidate: ConversationTurn = {
      turnIndex: current.turnIndex,
      seqStart: current.seqStart,
      anchorKey,
      ...(current.turnId ? { turnId: current.turnId } : {}),
      ...(current.userMessageId ? { userMessageId: current.userMessageId } : {}),
      ...(current.clientMessageId ? { clientMessageId: current.clientMessageId } : {}),
      promptText: promptTrimmed,
      promptTitle: extractCleanPromptTitle(promptTrimmed) || current.attachmentSummary || "",
      promptPreview: truncateText(promptTrimmed, 120) || current.attachmentSummary || "",
      assistantSnippet: truncateText(assistantFullText, 130),
      assistantFullText: assistantFullText.slice(0, 2000),
      toolCallCount: current.toolCallIds.size,
      hasError: current.hasError,
      isRunning: isLast && agentIsRunning,
      timestamp: current.timestamp,
    };

    const existing = prevByAnchorKey.get(anchorKey);
    turns.push(existing && turnsAreEqual(existing, candidate) ? existing : candidate);
  };

  for (const entry of entries) {
    const item = entry.item;
    if (item.type === "user_message") {
      flush(false);
      current = {
        turnIndex: turns.length + 1,
        seqStart: entry.seqStart,
        turnId: entry.turnId,
        userMessageId: item.messageId ?? item.clientMessageId,
        ...(item.clientMessageId ? { clientMessageId: item.clientMessageId } : {}),
        promptText: item.text ?? "",
        ...(item.attachmentSummary ? { attachmentSummary: item.attachmentSummary } : {}),
        assistantParts: [],
        toolCallIds: new Set<ToolNameKey>(),
        hasError: false,
        timestamp: entry.timestamp,
      };
      continue;
    }

    if (!current) {
      const hasLeadingSignal =
        (item.type === "assistant_message" && (item.text ?? "").trim().length > 0) ||
        item.type === "tool_call" ||
        item.type === "error";
      if (!hasLeadingSignal) {
        continue;
      }
      // Leading entries before the first user_message (e.g. sliced at MAX_PANEL_ENTRIES)
      // are preserved in a synthetic leading turn instead of being silently dropped.
      current = {
        turnIndex: turns.length + 1,
        seqStart: entry.seqStart,
        turnId: entry.turnId,
        promptText: "",
        attachmentSummary: "…",
        assistantParts: [],
        toolCallIds: new Set<ToolNameKey>(),
        hasError: false,
        timestamp: entry.timestamp,
      };
    }

    if (item.type === "assistant_message") {
      const text = (item.text ?? "").trim();
      if (text) {
        current.assistantParts.push(text);
      }
    } else if (item.type === "tool_call") {
      current.toolCallIds.add(item.callId);
      if (item.status === "failed") {
        current.hasError = true;
      }
    } else if (item.type === "error") {
      current.hasError = true;
    }
  }

  flush(true);
  return turns;
}
