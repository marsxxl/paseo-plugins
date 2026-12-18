import { defineRpc, defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

export const TASKS_PLUGIN_ID = "paseo-tasks-board";
export const TASKS_SCREEN_ID = "board";
export const TASKS_SETTINGS_ID = "preferences";
export const TASKS_NAV_SCOPE = "tasks.board";
export const TASKS_NAV_ACTIONS = {
  prevLane: "tasks.previous-lane",
  nextCard: "tasks.next-card",
  prevCard: "tasks.previous-card",
  nextLane: "tasks.next-lane",
} as const;

export const TaskLaneSchema = z.enum(["waiting", "running", "review", "done", "archived"]);
export type TaskLane = z.output<typeof TaskLaneSchema>;

export const ALL_LANES: readonly TaskLane[] = ["waiting", "running", "review", "done", "archived"];

export const CardDensitySchema = z.enum(["compact", "standard", "full"]);
export type CardDensity = z.output<typeof CardDensitySchema>;

export const LaneWidthSchema = z.enum(["compact", "default", "wide"]);
export type LaneWidth = z.output<typeof LaneWidthSchema>;

export const DoneWindowSchema = z.enum(["24h", "7d", "all"]);
export type DoneWindow = z.output<typeof DoneWindowSchema>;

export const SidebarPlacementSchema = z.enum(["sidebar_header", "sidebar_footer", "hidden"]);
export type SidebarPlacement = z.output<typeof SidebarPlacementSchema>;

export const SidebarCountsModeSchema = z.enum(["all", "input_only", "none"]);
export type SidebarCountsMode = z.output<typeof SidebarCountsModeSchema>;

export const SidebarStyleSchema = z.enum(["classic", "overview"]);
export type SidebarStyle = z.output<typeof SidebarStyleSchema>;

export const SortBySchema = z.enum(["activity", "created", "title"]);
export type SortBy = z.output<typeof SortBySchema>;

export const LanguagePrefSchema = z.enum(["auto", "zh-CN", "en"]);
export type LanguagePref = z.output<typeof LanguagePrefSchema>;

export const TasksBoardSettingsSchema = z.object({
  density: CardDensitySchema.default("standard"),
  laneWidth: LaneWidthSchema.default("default"),
  doneWindow: DoneWindowSchema.default("7d"),
  sortBy: SortBySchema.default("activity"),
  showArchived: z.boolean().default(true),
  showSubtasks: z.boolean().default(true),
  showDetailsPanel: z.boolean().default(true),
  detailsWidth: z.number().int().min(260).max(640).default(340),
  sidebarPlacement: SidebarPlacementSchema.default("sidebar_header"),
  sidebarStyle: SidebarStyleSchema.default("classic"),
  sidebarCounts: SidebarCountsModeSchema.default("all"),
  shortcut: z.string().trim().max(40).default("Mod+Shift+Y"),
  quickApproveEnabled: z.boolean().default(true),
  globalQuickApprove: z.boolean().default(false),
  showProject: z.boolean().default(true),
  showModel: z.boolean().default(true),
  showBranch: z.boolean().default(true),
  showLabels: z.boolean().default(true),
  showContextUsage: z.boolean().default(true),
  collapsedLanes: z.array(TaskLaneSchema).default([]),
  language: LanguagePrefSchema.default("auto"),
});

export type TasksBoardSettings = z.output<typeof TasksBoardSettingsSchema>;
export const DEFAULT_TASKS_SETTINGS: TasksBoardSettings = TasksBoardSettingsSchema.parse({});

export const tasksBoardSettings = defineSettings({
  id: TASKS_SETTINGS_ID,
  scope: "host",
  version: 1,
  schema: TasksBoardSettingsSchema,
});

const FORBIDDEN_RECORD_KEYS = new Set(["__proto__", "constructor", "prototype"]);

export function isSafeRecordKey(key: string): boolean {
  return key.length > 0 && !FORBIDDEN_RECORD_KEYS.has(key);
}

export const SafeAgentIdSchema = z
  .string()
  .min(1)
  .max(256)
  .refine((id) => isSafeRecordKey(id), "Invalid agent ID");

export const ReadMarkEntrySchema = z.object({
  kind: z.enum(["read", "unread"]),
  activityAt: z.string(),
  updatedAt: z.number(),
});
export type ReadMarkEntry = z.output<typeof ReadMarkEntrySchema>;

export const ReadMarksMapSchema = z
  .record(z.string(), ReadMarkEntrySchema)
  .refine((map) => Object.keys(map).every((key) => isSafeRecordKey(key)), "Invalid mark key");
export type ReadMarksMap = z.output<typeof ReadMarksMapSchema>;

export const tasksStopAgentRpc = defineRpc({
  name: "tasks.stop-agent",
  input: z.object({
    agentId: SafeAgentIdSchema,
  }),
  output: z.object({
    ok: z.boolean(),
    error: z.string().nullable(),
  }),
});

export const tasksUnarchiveAgentRpc = defineRpc({
  name: "tasks.unarchive-agent",
  input: z.object({
    agentId: SafeAgentIdSchema,
  }),
  output: z.object({
    ok: z.boolean(),
    error: z.string().nullable(),
  }),
});

export const tasksListMarksRpc = defineRpc({
  name: "tasks.list-marks",
  input: z.object({}),
  output: z.object({
    marks: ReadMarksMapSchema,
  }),
});

export const tasksSetMarkRpc = defineRpc({
  name: "tasks.set-mark",
  input: z.object({
    agentId: SafeAgentIdSchema,
    kind: z.enum(["read", "unread", "clear"]),
    activityAt: z.string().default(""),
  }),
  output: z.object({
    ok: z.boolean(),
    marks: ReadMarksMapSchema,
    error: z.string().nullable().default(null),
  }),
});

export const AgentDetailToolSchema = z.object({
  name: z.string(),
  status: z.string(),
  summary: z.string().optional(),
});

export const AgentDetailOutputSchema = z.object({
  ok: z.boolean(),
  firstPrompt: z.string().nullable(),
  lastPrompt: z.string().nullable(),
  lastReply: z.string().nullable(),
  turnCount: z.number().int().nonnegative(),
  recentTools: z.array(AgentDetailToolSchema),
  error: z.string().nullable(),
});
export type AgentDetailOutput = z.output<typeof AgentDetailOutputSchema>;

export const tasksAgentDetailRpc = defineRpc({
  name: "tasks.agent-detail",
  input: z.object({
    agentId: SafeAgentIdSchema,
    activityKey: z.string().default(""),
  }),
  output: AgentDetailOutputSchema,
});

export function laneWidthPx(width: LaneWidth): number {
  switch (width) {
    case "compact":
      return 276;
    case "wide":
      return 364;
    case "default":
    default:
      return 314;
  }
}

export function doneWindowMs(window: DoneWindow): number | null {
  switch (window) {
    case "24h":
      return 24 * 60 * 60 * 1000;
    case "7d":
      return 7 * 24 * 60 * 60 * 1000;
    case "all":
    default:
      return null;
  }
}

export function formatRelativeTime(iso: string | null | undefined, isZh: boolean, now = Date.now()): string {
  if (!iso) return "";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "";
  const diffSec = Math.max(0, Math.floor((now - ms) / 1000));
  if (diffSec < 45) return isZh ? "刚刚" : "now";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return isZh ? `${mins}分钟` : `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return isZh ? `${hours}小时` : `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 30) return isZh ? `${days}天` : `${days}d`;
  const months = Math.floor(days / 30);
  return isZh ? `${months}月` : `${months}mo`;
}

export function formatElapsedDuration(startedAtIso: string | null | undefined, now = Date.now()): string {
  if (!startedAtIso) return "0:00";
  const ms = Date.parse(startedAtIso);
  if (!Number.isFinite(ms)) return "0:00";
  const totalSec = Math.max(0, Math.floor((now - ms) / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

const ANTIGRAVITY_PROVIDER_RE = /antigravity|\bagy\b|(?:^|[_/-])agy(?:$|[_/-])/i;

export function isAntigravityProvider(
  provider: string | null | undefined,
  label?: string | null,
): boolean {
  if (typeof provider === "string" && ANTIGRAVITY_PROVIDER_RE.test(provider)) {
    return true;
  }
  if (typeof label === "string" && ANTIGRAVITY_PROVIDER_RE.test(label)) {
    return true;
  }
  return false;
}

export function formatTokensCompact(tokens: number): string {
  if (!Number.isFinite(tokens) || tokens <= 0) return "0";
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(1)}M`;
  if (tokens >= 1_000) return `${(tokens / 1_000).toFixed(tokens >= 10_000 ? 0 : 1)}K`;
  return String(Math.round(tokens));
}

export function formatFullTimestamp(iso: string | null | undefined): string {
  if (!iso) return "";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "";
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function taskCompositeKey(hostId: string | null | undefined, agentId: string): string {
  return hostId ? `${hostId}:${agentId}` : agentId;
}
