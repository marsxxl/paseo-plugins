import { settingsRpc } from "@getpaseo/plugin";
import type { PluginClientContext } from "@getpaseo/plugin/client";
import { useSyncExternalStore } from "react";
import {
  DEFAULT_TASKS_SETTINGS,
  doneWindowMs,
  isAntigravityProvider,
  tasksAgentDetailRpc,
  tasksBoardSettings,
  TasksBoardSettingsSchema,
  tasksListMarksRpc,
  tasksSetMarkRpc,
  tasksStopAgentRpc,
  tasksUnarchiveAgentRpc,
  type AgentDetailOutput,
  type LanguagePref,
  type ReadMarksMap,
  type SidebarCountsMode,
  type SidebarPlacement,
  type SidebarStyle,
  type SortBy,
  type TaskLane,
  type TasksBoardSettings,
} from "../shared/contracts";
import { getBoardStrings, resolveLocale, type BoardStrings, type ResolvedLocale } from "./i18n";
import {
  isQuickApprovablePermission,
  resolvePermissionChoices,
  type AgentPermissionRequest,
  type AgentPermissionResponse,
  type PermissionQuickChoice,
} from "./permission-actions";
import { isBoardRootVisible } from "./web";

type ClientPaseoApi = PluginClientContext["paseo"];
type PaseoAgentListResult = Awaited<ReturnType<ClientPaseoApi["agents"]["list"]>>;
type PaseoAgentEntry = PaseoAgentListResult["entries"][number];
type PaseoAgent = PaseoAgentEntry["agent"];
type PaseoAgentPageInfo = PaseoAgentListResult["pageInfo"];
type AgentListSubscription = NonNullable<PaseoAgentListResult["subscription"]>;
type PaseoWorkspaceListResult = Awaited<ReturnType<ClientPaseoApi["workspaces"]["list"]>>;
type PaseoWorkspace = PaseoWorkspaceListResult["entries"][number];
type PaseoWorkspacePageInfo = PaseoWorkspaceListResult["pageInfo"];
type WorkspaceListSubscription = NonNullable<PaseoWorkspaceListResult["subscription"]>;
type PaseoProjectListResult = Awaited<ReturnType<ClientPaseoApi["projects"]["list"]>>;
type PaseoProject = PaseoProjectListResult["projects"][number];

interface ProviderEntryLike {
  readonly provider: string;
  readonly label?: string;
  readonly models?: ReadonlyArray<{ readonly id: string; readonly label: string }>;
}

export interface BoardTaskItem {
  readonly id: string;
  readonly title: string;
  readonly lane: TaskLane;
  readonly status: PaseoAgent["status"];
  readonly provider: string;
  readonly providerLabel: string;
  readonly model: string | null;
  readonly modelLabel: string | null;
  readonly thinking: string | null;
  readonly mode: string | null;
  readonly workspaceId: string | null;
  readonly workspaceTitle: string;
  readonly projectId: string | null;
  readonly projectName: string;
  readonly branch: string | null;
  readonly cwd: string;
  readonly folderName: string;
  readonly labels: readonly string[];
  readonly parentAgentId: string | null;
  readonly parentServerId: string | null;
  readonly childIds: readonly string[];
  readonly pendingPermissions: readonly AgentPermissionRequest[];
  readonly activeTurnStartedAt: string | null;
  readonly lastActivityAt: string;
  readonly activityMs: number;
  readonly createdAt: string;
  readonly createdMs: number;
  readonly updatedAt: string;
  readonly archivedAt: string | null;
  readonly lastError: string | null;
  readonly contextUsedTokens: number | null;
  readonly contextMaxTokens: number | null;
  readonly contextPercent: number | null;
  readonly backgroundWorkCount: number;
  readonly heartbeatCount: number;
  readonly waitingCount: number;
  readonly localWaitingCount: number;
  readonly isWaitingBackground: boolean;
  readonly isPinned: boolean;
  readonly isArchiving: boolean;
  readonly requiresAttention: boolean;
  readonly attentionReason: string | null;
  readonly isUnreadOverride: boolean;
}

export interface LaneCounts {
  readonly waiting: number;
  readonly running: number;
  readonly review: number;
  readonly done: number;
  readonly archived: number;
}

export interface TasksSidebarSnapshot {
  readonly counts: LaneCounts;
  readonly archivedLoaded: boolean;
  readonly sidebarCounts: SidebarCountsMode;
  readonly sidebarPlacement: SidebarPlacement;
  readonly sidebarStyle: SidebarStyle;
  readonly showArchived: boolean;
  readonly showSubtasks: boolean;
  readonly language: LanguagePref;
}

export interface TasksBoardFilters {
  readonly query: string;
  readonly provider: string;
  readonly projectId: string;
  readonly label: string;
}

export interface RelatedTaskMeta {
  readonly title: string;
  readonly lane: TaskLane;
  readonly hasError?: boolean;
}

export interface TasksBoardSnapshot {
  readonly settings: TasksBoardSettings;
  readonly tasks: readonly BoardTaskItem[];
  readonly relatedTaskMeta: ReadonlyMap<string, RelatedTaskMeta>;
  readonly counts: LaneCounts;
  readonly filters: TasksBoardFilters;
  readonly selectedTaskId: string | null;
  readonly detailState: {
    readonly loading: boolean;
    readonly data: AgentDetailOutput | null;
    readonly error: string | null;
  };
  readonly providers: readonly { id: string; label: string }[];
  readonly projects: readonly { id: string; name: string }[];
  readonly allLabels: readonly string[];
  readonly loading: boolean;
  readonly busyAgentIds: ReadonlySet<string>;
}

interface CachedTaskEntry {
  readonly agent: PaseoAgent;
  readonly ws: PaseoWorkspace | undefined;
  readonly projName: string;
  readonly providerLabel: string;
  readonly modelLabel: string | null;
  readonly markKind: string;
  readonly markActivityAt: string;
  readonly childIdsKey: string;
  readonly item: BoardTaskItem;
}

interface CachedDetailEntry {
  readonly activityKey: string;
  readonly data: AgentDetailOutput;
}

const DEFAULT_FILTERS: TasksBoardFilters = {
  query: "",
  provider: "",
  projectId: "",
  label: "",
};

export const NO_PROJECT_FILTER_ID = "__no_project__";

const EMPTY_STRING_ARRAY: readonly string[] = [];
const EMPTY_RELATED_META: ReadonlyMap<string, RelatedTaskMeta> = new Map();
const PAGE_LIMIT = 200;
const MAX_PAGES = 20;
const ARCHIVED_PAGE_LIMIT = 100;
const MAX_ARCHIVED_PAGES = 5;
const MAX_ARCHIVED_AGENTS = 500;
const MAX_DETAIL_CACHE = 100;
const MAX_RUNNING_FETCH_TRACK = 200;
const MAX_REMOVE_REFRESH_CONCURRENCY = 4;
const MAX_REMOVE_REFRESH_QUEUE = 64;
const REMOVE_REFRESH_DEBOUNCE_MS = 150;
const GENERATED_WORKSPACE_FOLDER_RE = /^wks_[0-9a-f]{8,}$/i;
const MANAGED_STANDALONE_PATH_RE = /(?:^|[\\/])\.paseo[\\/]workspaces[\\/]wks_[0-9a-f]+(?:[\\/]|$)/i;

function isGeneratedWorkspaceFolder(name: string | null | undefined, dir?: string | null): boolean {
  if (name && GENERATED_WORKSPACE_FOLDER_RE.test(name.trim())) return true;
  if (dir && MANAGED_STANDALONE_PATH_RE.test(dir)) return true;
  return false;
}

const PARENT_LABEL_KEYS = ["paseo.parent-agent-id", "parentAgentId", "parent_agent_id"] as const;
const PARENT_SERVER_LABEL_KEYS = [
  "paseo.parent-server-id",
  "parentServerId",
  "parent_server_id",
] as const;

function extractParentAgentId(agent: PaseoAgent): string | null {
  const labels = agent.labels as Record<string, string> | undefined;
  if (labels) {
    for (const key of PARENT_LABEL_KEYS) {
      const val = labels[key];
      if (typeof val === "string" && val.trim()) return val.trim();
    }
  }
  const direct = (agent as { parentAgentId?: unknown }).parentAgentId;
  return typeof direct === "string" && direct.trim() ? direct.trim() : null;
}

function extractParentServerId(agent: PaseoAgent): string | null {
  const labels = agent.labels as Record<string, string> | undefined;
  if (labels) {
    for (const key of PARENT_SERVER_LABEL_KEYS) {
      const val = labels[key];
      if (typeof val === "string" && val.trim()) return val.trim();
    }
  }
  return null;
}

function extractFolderName(cwd: string): string {
  const clean = cwd.replace(/[\\/]+$/, "");
  const parts = clean.split(/[\\/]/);
  return parts[parts.length - 1] || cwd;
}

const prefsRpc = settingsRpc(tasksBoardSettings.id);

function agentActivityTime(agent: PaseoAgent): string {
  return agent.updatedAt || agent.lastUserMessageAt || agent.createdAt || "";
}

function parseIsoMs(iso: string | null | undefined): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

function extractLastErrorMessage(lastError: unknown): string | null {
  if (!lastError) return null;
  if (typeof lastError === "string") return lastError;
  if (typeof lastError === "object" && "message" in lastError) {
    const msg = (lastError as { message?: unknown }).message;
    if (typeof msg === "string") return msg;
  }
  return null;
}

function asNonNegativeInt(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : null;
}

function isHiddenSystemAgent(agent: PaseoAgent): boolean {
  return Boolean(agent.background || (agent as { internal?: unknown }).internal === true);
}

function extractHeartbeatCount(agent: PaseoAgent, ws?: PaseoWorkspace): number {
  const bgWork = agent.backgroundWork as { heartbeatCount?: unknown } | undefined;
  const agentHb = asNonNegativeInt(bgWork?.heartbeatCount);
  if (agentHb !== null && agentHb > 0) return agentHb;
  const wsHb = asNonNegativeInt((ws as { heartbeatCount?: unknown } | undefined)?.heartbeatCount);
  return wsHb ?? agentHb ?? 0;
}

function extractRunningBackgroundWorkCount(agent: PaseoAgent): number {
  const bgWork = agent.backgroundWork as
    | { count?: unknown; runningCount?: unknown; heartbeatCount?: unknown }
    | undefined;
  const runningCount = asNonNegativeInt(bgWork?.runningCount);
  if (runningCount !== null) {
    return runningCount;
  }
  const totalCount = asNonNegativeInt(bgWork?.count);
  if (totalCount !== null) {
    const heartbeatCount = asNonNegativeInt(bgWork?.heartbeatCount) ?? 0;
    return Math.max(0, totalCount - heartbeatCount);
  }
  return 0;
}

function extractWaitingCount(agent: PaseoAgent): number {
  // Canonical Paseo 0.21+ formula: trust waitingOn directly (including 0) when provided.
  const rawWaitingOn = asNonNegativeInt((agent as { waitingOn?: unknown }).waitingOn);
  if (rawWaitingOn !== null) {
    return rawWaitingOn;
  }
  return extractRunningBackgroundWorkCount(agent);
}

function extractLocalWaitingCount(agent: PaseoAgent): number {
  const rawLocal = asNonNegativeInt((agent as { localWaitingOn?: unknown }).localWaitingOn);
  if (rawLocal !== null) {
    return rawLocal;
  }
  return extractWaitingCount(agent);
}

function classifyLane(
  agent: PaseoAgent,
  marks: ReadMarksMap,
): {
  lane: TaskLane;
  isUnreadOverride: boolean;
} {
  if (agent.archivedAt) {
    return { lane: "archived", isUnreadOverride: false };
  }
  const hasPending = (agent.pendingPermissions?.length ?? 0) > 0;
  if (hasPending || agent.attentionReason === "permission") {
    return { lane: "waiting", isUnreadOverride: false };
  }
  if (
    agent.status === "running" ||
    agent.status === "initializing" ||
    Boolean(agent.activeTurn) ||
    extractWaitingCount(agent) > 0
  ) {
    return { lane: "running", isUnreadOverride: false };
  }

  const mark = marks[agent.id];
  const activity = agentActivityTime(agent);
  if (mark && mark.activityAt === activity) {
    if (mark.kind === "read") {
      return { lane: "done", isUnreadOverride: false };
    }
    if (mark.kind === "unread") {
      return { lane: "review", isUnreadOverride: true };
    }
  }

  if (agent.requiresAttention || agent.status === "error") {
    return { lane: "review", isUnreadOverride: false };
  }
  return { lane: "done", isUnreadOverride: false };
}

function countsEqual(a: LaneCounts, b: LaneCounts): boolean {
  return (
    a.waiting === b.waiting &&
    a.running === b.running &&
    a.review === b.review &&
    a.done === b.done &&
    a.archived === b.archived
  );
}

export class TasksBoardStore {
  private static readonly EMIT_THROTTLE_MS = 120;
  private static readonly STARTUP_SUBSCRIPTION_DEFER_MS = 120;
  private static readonly RUNNING_DETAIL_THROTTLE_MS = 3_000;
  private static readonly MAX_SETTINGS_CONFLICT_RETRIES = 3;
  private static readonly INITIAL_LOAD_RETRY_DELAYS_MS = [1_500, 3_000, 6_000] as const;

  private readonly client: PluginClientContext;
  private readonly listeners = new Set<() => void>();
  private readonly sidebarListeners = new Set<() => void>();
  private readonly agents = new Map<string, PaseoAgent>();
  private readonly workspaces = new Map<string, PaseoWorkspace>();
  private readonly projects = new Map<string, PaseoProject>();
  private readonly providerLabels = new Map<string, string>();
  private readonly modelLabels = new Map<string, string>();
  // Single-slot per agentId with true LRU order.
  private readonly detailCache = new Map<string, CachedDetailEntry>();
  private readonly detailInFlight = new Map<string, Promise<void>>();
  private readonly lastRunningDetailFetchAt = new Map<string, number>();
  private readonly taskItemCache = new Map<string, CachedTaskEntry>();
  private readonly busyAgentIds = new Set<string>();
  private readonly archivingAgentIds = new Set<string>();
  private readonly pendingMarkSeqByAgent = new Map<string, number>();
  private readonly pendingRemovedAgentIds = new Set<string>();
  private readonly removedRefreshActiveIds = new Set<string>();
  private removedRefreshInFlight = 0;
  private removedRefreshDebounceTimer: ReturnType<typeof setTimeout> | null = null;

  private marks: ReadMarksMap = {};
  private markReqSeq = 0;
  private settings: TasksBoardSettings = DEFAULT_TASKS_SETTINGS;
  private settingsRevision: string | null = null;
  private settingsSaving = false;
  private dirtySettingsPatch: Partial<TasksBoardSettings> = {};
  private hasDirtySettings = false;
  private filters: TasksBoardFilters = DEFAULT_FILTERS;
  private selectedTaskId: string | null = null;
  private detailLoading = false;
  private detailError: { agentId: string; error: string } | null = null;
  private detailReqSeq = 0;
  private initialLoading = true;
  private boardShortcutActive = false;
  private boardActive = false;
  private boardVisible = false;
  private settingsHydrated = false;
  private liveSubscriptionsActive = false;
  private liveSubGen = 0;
  private liveSubStartTimer: ReturnType<typeof setTimeout> | null = null;
  private initialLoadRetryTimer: ReturnType<typeof setTimeout> | null = null;
  private initialLoadRetryAttempt = 0;
  private boardSnapshotDirty = true;
  private detailsVisible = true;
  private archivedLoaded = false;
  private archivedLoading: Promise<void> | null = null;
  private lastEmitAt = 0;
  private emitTimer: ReturnType<typeof setTimeout> | null = null;
  private detailThrottleTimer: ReturnType<typeof setTimeout> | null = null;
  private detailDebounceTimer: ReturnType<typeof setTimeout> | null = null;
  private wsSnapshotSeq = 0;
  private agentSnapshotSeq = 0;
  private disposed = false;

  private agentListSub: AgentListSubscription | null = null;
  private agentListObserverUnsub: (() => void) | null = null;
  private agentUpdateUnsub: (() => void) | null = null;
  private workspaceListSub: WorkspaceListSubscription | null = null;
  private workspaceListObserverUnsub: (() => void) | null = null;
  private workspaceUpdateUnsub: (() => void) | null = null;
  private projectSubUnsub: (() => void) | null = null;
  private providerSubUnsub: (() => void) | null = null;

  private snapshot: TasksBoardSnapshot;
  private sidebarSnapshot: TasksSidebarSnapshot;

  constructor(client: PluginClientContext) {
    this.client = client;
    const initialCounts: LaneCounts = { waiting: 0, running: 0, review: 0, done: 0, archived: 0 };
    this.sidebarSnapshot = {
      counts: initialCounts,
      archivedLoaded: false,
      sidebarCounts: this.settings.sidebarCounts,
      sidebarPlacement: this.settings.sidebarPlacement,
      sidebarStyle: this.settings.sidebarStyle,
      showArchived: this.settings.showArchived,
      showSubtasks: this.settings.showSubtasks,
      language: this.settings.language,
    };
    this.snapshot = {
      settings: this.settings,
      tasks: [],
      relatedTaskMeta: EMPTY_RELATED_META,
      counts: initialCounts,
      filters: this.filters,
      selectedTaskId: null,
      detailState: { loading: false, data: null, error: null },
      providers: [],
      projects: [],
      allLabels: [],
      loading: this.initialLoading,
      busyAgentIds: new Set(),
    };
  }

  getSnapshot = (): TasksBoardSnapshot => this.snapshot;

  getSidebarSnapshot = (): TasksSidebarSnapshot => this.sidebarSnapshot;

  getSettings(): TasksBoardSettings {
    return this.settings;
  }

  getLocale(): ResolvedLocale {
    return resolveLocale(this.settings.language, this.client.i18n.locale);
  }

  getStrings(): BoardStrings {
    return getBoardStrings(this.getLocale());
  }

  isAgentBusy(agentId: string): boolean {
    return this.busyAgentIds.has(agentId);
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  subscribeSidebar = (listener: () => void): (() => void) => {
    this.sidebarListeners.add(listener);
    return () => {
      this.sidebarListeners.delete(listener);
    };
  };

  private isBoardVisuallyActive(): boolean {
    return this.boardActive && isBoardRootVisible();
  }

  private notifyBoardListeners(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  private notifySidebarIfChanged(counts: LaneCounts): void {
    const prev = this.sidebarSnapshot;
    const sameCounts = countsEqual(prev.counts, counts);
    const sameMeta =
      prev.sidebarCounts === this.settings.sidebarCounts &&
      prev.archivedLoaded === this.archivedLoaded &&
      prev.sidebarPlacement === this.settings.sidebarPlacement &&
      prev.sidebarStyle === this.settings.sidebarStyle &&
      prev.showArchived === this.settings.showArchived &&
      prev.showSubtasks === this.settings.showSubtasks &&
      prev.language === this.settings.language;
    if (sameCounts && sameMeta) return;
    this.sidebarSnapshot = {
      counts: sameCounts ? prev.counts : counts,
      archivedLoaded: this.archivedLoaded,
      sidebarCounts: this.settings.sidebarCounts,
      sidebarPlacement: this.settings.sidebarPlacement,
      sidebarStyle: this.settings.sidebarStyle,
      showArchived: this.settings.showArchived,
      showSubtasks: this.settings.showSubtasks,
      language: this.settings.language,
    };
    for (const listener of this.sidebarListeners) {
      listener();
    }
  }

  private computeLightweightCounts(): LaneCounts {
    const counts = { waiting: 0, running: 0, review: 0, done: 0, archived: 0 };
    const cutoffMs = doneWindowMs(this.settings.doneWindow);
    const now = cutoffMs !== null ? Date.now() : 0;

    for (const agent of this.agents.values()) {
      if (isHiddenSystemAgent(agent)) continue;
      if (!this.settings.showSubtasks && extractParentAgentId(agent)) continue;
      const { lane } = classifyLane(agent, this.marks);
      if (lane === "done" && cutoffMs !== null) {
        const ts = parseIsoMs(agentActivityTime(agent));
        if (ts > 0 && now - ts > cutoffMs) {
          continue;
        }
      }
      counts[lane] += 1;
    }
    return counts;
  }

  private flushEmit(forceFullBuild = false): void {
    if (this.emitTimer) {
      clearTimeout(this.emitTimer);
      this.emitTimer = null;
    }
    if (this.disposed) return;
    this.lastEmitAt = Date.now();

    if (!forceFullBuild && !this.isBoardVisuallyActive()) {
      const nextCounts = this.computeLightweightCounts();
      this.notifySidebarIfChanged(nextCounts);
      this.boardSnapshotDirty = true;

      // Still keep lightweight settings/loading state fresh for SettingsScreen when mounted without board.
      if (
        this.snapshot.settings !== this.settings ||
        this.snapshot.loading !== this.initialLoading
      ) {
        this.snapshot = {
          ...this.snapshot,
          settings: this.settings,
          counts: countsEqual(this.snapshot.counts, nextCounts)
            ? this.snapshot.counts
            : nextCounts,
          loading: this.initialLoading,
        };
        this.notifyBoardListeners();
      }
      return;
    }

    this.boardSnapshotDirty = false;
    this.snapshot = this.buildSnapshot();
    this.notifySidebarIfChanged(this.snapshot.counts);
    this.notifyBoardListeners();
  }

  private emit(immediate = false, forceFullBuild = false): void {
    if (this.disposed) return;
    if (immediate) {
      this.flushEmit(forceFullBuild);
      return;
    }
    const elapsed = Date.now() - this.lastEmitAt;
    if (elapsed >= TasksBoardStore.EMIT_THROTTLE_MS && !this.emitTimer) {
      this.flushEmit(forceFullBuild);
      return;
    }
    if (!this.emitTimer) {
      const delay = Math.max(0, TasksBoardStore.EMIT_THROTTLE_MS - elapsed);
      this.emitTimer = setTimeout(() => {
        this.emitTimer = null;
        this.flushEmit(forceFullBuild);
      }, delay);
    }
  }

  private buildOrReuseTaskItem(
    agent: PaseoAgent,
    childIds: readonly string[],
    options?: { skipCacheWrite?: boolean },
  ): { item: BoardTaskItem; projId: string | null; projName: string } {
    const ws = agent.workspaceId ? this.workspaces.get(agent.workspaceId) : undefined;
    const projId = ws?.projectId?.trim() || null;
    const proj = projId ? this.projects.get(projId) : undefined;
    const wsDir = ws?.workspaceDirectory ?? agent.cwd;
    const rawFolder = extractFolderName(wsDir);
    const explicitProjName =
      proj?.projectCustomName ||
      proj?.projectDisplayName ||
      ws?.projectCustomName ||
      ws?.projectDisplayName ||
      "";
    const isProjectlessWorkspace =
      !projId &&
      !explicitProjName &&
      (Boolean(ws) || isGeneratedWorkspaceFolder(rawFolder, wsDir));
    const projName = explicitProjName
      ? explicitProjName
      : isProjectlessWorkspace
        ? this.getStrings().noProject
        : rawFolder;

    const providerLabel = this.providerLabels.get(agent.provider) ?? agent.provider;
    const modelId = agent.model ?? agent.runtimeInfo?.model ?? null;
    const modelKey = modelId ? `${agent.provider}/${modelId}` : null;
    const modelLabel = (modelKey ? this.modelLabels.get(modelKey) : null) ?? modelId;

    const mark = this.marks[agent.id];
    const markKind = mark?.kind ?? "";
    const markActivityAt = mark?.activityAt ?? "";
    const childIdsKey = childIds.length > 0 ? childIds.join("\0") : "";

    const cached = this.taskItemCache.get(agent.id);
    if (
      cached &&
      cached.agent === agent &&
      cached.ws === ws &&
      cached.projName === projName &&
      cached.providerLabel === providerLabel &&
      cached.modelLabel === modelLabel &&
      cached.markKind === markKind &&
      cached.markActivityAt === markActivityAt &&
      cached.childIdsKey === childIdsKey
    ) {
      return { item: cached.item, projId, projName };
    }

    const parentAgentId = extractParentAgentId(agent);
    const parentServerId = extractParentServerId(agent);
    const rawWsTitle = (ws?.title ?? ws?.name ?? "").trim();
    const wsTitle = isGeneratedWorkspaceFolder(rawWsTitle) ? "" : rawWsTitle;
    const agentFolder = extractFolderName(agent.cwd);
    const safeAgentFolder = isGeneratedWorkspaceFolder(agentFolder, agent.cwd) ? "" : agentFolder;
    const rawTitle = (agent.title ?? "").trim() || wsTitle || safeAgentFolder || projName || agent.id;
    const { lane, isUnreadOverride } = classifyLane(agent, this.marks);
    const activityAt = agentActivityTime(agent);
    const activityMs = parseIsoMs(activityAt);
    const createdAt = agent.createdAt || "";
    const createdMs = parseIsoMs(createdAt);

    const wsLabels =
      Array.isArray(ws?.labels) && ws.labels.length > 0 ? ws.labels : EMPTY_STRING_ARRAY;
    const branch = ws?.gitRuntime?.currentBranch || ws?.branch || null;

    const usage = agent.lastUsage;
    const maxCtx =
      typeof usage?.contextWindowMaxTokens === "number" &&
      Number.isFinite(usage.contextWindowMaxTokens)
        ? usage.contextWindowMaxTokens
        : null;
    const usedCtx =
      typeof usage?.contextWindowUsedTokens === "number" &&
      Number.isFinite(usage.contextWindowUsedTokens)
        ? usage.contextWindowUsedTokens
        : typeof usage?.inputTokens === "number" && Number.isFinite(usage.inputTokens)
          ? usage.inputTokens +
            (typeof usage.outputTokens === "number" && Number.isFinite(usage.outputTokens)
              ? usage.outputTokens
              : 0)
          : null;
    const pct =
      maxCtx && usedCtx !== null && maxCtx > 0
        ? Math.min(100, Math.round((usedCtx / maxCtx) * 100))
        : null;

    const backgroundWorkCount = extractRunningBackgroundWorkCount(agent);
    const heartbeatCount = extractHeartbeatCount(agent, ws);
    const waitingCount = extractWaitingCount(agent);
    const localWaitingCount = extractLocalWaitingCount(agent);
    const isActivelyRunning =
      agent.status === "running" || agent.status === "initializing" || Boolean(agent.activeTurn);
    const isWaitingBackground = !agent.archivedAt && waitingCount > 0 && !isActivelyRunning;
    const effectiveThinking = (agent as { effectiveThinkingOptionId?: string | null })
      .effectiveThinkingOptionId;
    const isArchiving = Boolean((ws as { archivingAt?: unknown } | undefined)?.archivingAt);
    const stableChildIds =
      childIds.length === 0
        ? EMPTY_STRING_ARRAY
        : cached && cached.childIdsKey === childIdsKey
          ? cached.item.childIds
          : childIds;

    const item: BoardTaskItem = {
      id: agent.id,
      title: rawTitle,
      lane,
      status: agent.status,
      provider: agent.provider,
      providerLabel,
      model: modelId,
      modelLabel,
      thinking: effectiveThinking ?? agent.thinkingOptionId ?? agent.runtimeInfo?.thinkingOptionId ?? null,
      mode: agent.currentModeId ?? agent.runtimeInfo?.modeId ?? null,
      workspaceId: agent.workspaceId ?? null,
      workspaceTitle: wsTitle || safeAgentFolder,
      projectId: projId,
      projectName: projName,
      branch,
      cwd: agent.cwd,
      folderName: agentFolder,
      labels: wsLabels,
      parentAgentId,
      parentServerId,
      childIds: stableChildIds,
      pendingPermissions: agent.pendingPermissions ?? [],
      activeTurnStartedAt:
        agent.activeTurn?.startedAt ?? (isActivelyRunning ? agent.updatedAt : null),
      lastActivityAt: activityAt,
      activityMs,
      createdAt,
      createdMs,
      updatedAt: agent.updatedAt || "",
      archivedAt: agent.archivedAt ?? null,
      lastError: extractLastErrorMessage(agent.lastError),
      contextUsedTokens: usedCtx,
      contextMaxTokens: maxCtx,
      contextPercent: pct,
      backgroundWorkCount,
      heartbeatCount,
      waitingCount,
      localWaitingCount,
      isWaitingBackground,
      isPinned: Boolean(ws?.pinnedAt),
      isArchiving,
      requiresAttention: Boolean(agent.requiresAttention),
      attentionReason: agent.attentionReason ?? null,
      isUnreadOverride,
    };

    if (!options?.skipCacheWrite) {
      this.taskItemCache.set(agent.id, {
        agent,
        ws,
        projName,
        providerLabel,
        modelLabel,
        markKind,
        markActivityAt,
        childIdsKey,
        item,
      });
    }

    return { item, projId, projName };
  }

  private buildSnapshot(): TasksBoardSnapshot {
    const childMap = new Map<string, string[]>();
    for (const agent of this.agents.values()) {
      if (isHiddenSystemAgent(agent)) continue;
      const parentId = extractParentAgentId(agent);
      if (parentId) {
        const list = childMap.get(parentId) ?? [];
        list.push(agent.id);
        childMap.set(parentId, list);
      }
    }

    const items: BoardTaskItem[] = [];
    const counts = { waiting: 0, running: 0, review: 0, done: 0, archived: 0 };
    const labelSet = new Set<string>();
    const usedProviderIds = new Set<string>();
    const projectMap = new Map<string, string>();

    for (const p of this.projects.values()) {
      projectMap.set(p.projectId, p.projectCustomName || p.projectDisplayName);
    }

    const cutoffMs = doneWindowMs(this.settings.doneWindow);
    const now = cutoffMs !== null ? Date.now() : 0;
    let hasProjectlessTask = false;

    for (const agent of this.agents.values()) {
      if (isHiddenSystemAgent(agent)) continue;
      const parentAgentId = extractParentAgentId(agent);
      if (!this.settings.showSubtasks && parentAgentId) continue;

      const childIds = childMap.get(agent.id) ?? EMPTY_STRING_ARRAY;
      const { item, projId, projName } = this.buildOrReuseTaskItem(agent, childIds);
      if (projId && projName) projectMap.set(projId, projName);
      else if (projId === null) hasProjectlessTask = true;

      if (item.lane === "done" && cutoffMs !== null) {
        if (item.activityMs > 0 && now - item.activityMs > cutoffMs) {
          continue;
        }
      }

      counts[item.lane] += 1;
      usedProviderIds.add(item.provider);
      for (const lbl of item.labels) labelSet.add(lbl);
      items.push(item);
    }

    // Prune stale taskItemCache entries for deleted agents.
    if (this.taskItemCache.size > this.agents.size + 32) {
      for (const id of this.taskItemCache.keys()) {
        if (!this.agents.has(id)) {
          this.taskItemCache.delete(id);
        }
      }
    }

    const q = this.filters.query.trim().toLowerCase();
    const filtered = items.filter((t) => {
      if (this.filters.provider && t.provider !== this.filters.provider) return false;
      if (this.filters.projectId === NO_PROJECT_FILTER_ID) {
        if (t.projectId !== null) return false;
      } else if (this.filters.projectId && t.projectId !== this.filters.projectId) {
        return false;
      }
      if (this.filters.label && !t.labels.includes(this.filters.label)) return false;
      if (q) {
        const hay = [
          t.title,
          t.workspaceTitle,
          t.projectName,
          t.providerLabel,
          t.modelLabel ?? "",
          t.branch ?? "",
          t.folderName,
          t.id,
          ...t.labels,
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sortBy: SortBy = this.settings.sortBy;
    filtered.sort((a, b) => {
      if (sortBy === "title") {
        return a.title.localeCompare(b.title);
      }
      if (sortBy === "created") {
        return b.createdMs - a.createdMs;
      }
      return b.activityMs - a.activityMs;
    });

    const selectedItem = this.selectedTaskId
      ? items.find((t) => t.id === this.selectedTaskId) ?? null
      : null;
    const cachedDetail = selectedItem ? this.detailCache.get(selectedItem.id) ?? null : null;
    const detailData = cachedDetail ? cachedDetail.data : null;
    const detailError =
      selectedItem && !detailData && this.detailError?.agentId === selectedItem.id
        ? this.detailError.error
        : null;

    // Populate relatedTaskMeta for all visible parents/children so both TaskCards (expandable
    // subtask rows) and Details Inspector can display child titles, lanes, and failure states.
    const neededRelatedIds = new Set<string>();
    for (const item of filtered) {
      if (item.parentAgentId) neededRelatedIds.add(item.parentAgentId);
      for (const cid of item.childIds) neededRelatedIds.add(cid);
    }
    if (selectedItem) {
      if (selectedItem.parentAgentId) neededRelatedIds.add(selectedItem.parentAgentId);
      for (const cid of selectedItem.childIds) neededRelatedIds.add(cid);
    }

    let relatedTaskMeta: ReadonlyMap<string, RelatedTaskMeta> = EMPTY_RELATED_META;
    if (neededRelatedIds.size > 0) {
      const map = new Map<string, RelatedTaskMeta>();
      for (const id of neededRelatedIds) {
        const cachedEntry = this.taskItemCache.get(id);
        if (cachedEntry && this.agents.get(id) === cachedEntry.agent) {
          map.set(id, {
            title: cachedEntry.item.title,
            lane: cachedEntry.item.lane,
            hasError: Boolean(cachedEntry.item.lastError || cachedEntry.item.status === "error"),
          });
          continue;
        }
        const rawAgent = this.agents.get(id);
        if (!rawAgent) continue;
        const ws = rawAgent.workspaceId ? this.workspaces.get(rawAgent.workspaceId) : undefined;
        const wsTitle = (ws?.title ?? ws?.name ?? "").trim();
        const title =
          (rawAgent.title ?? "").trim() || wsTitle || extractFolderName(rawAgent.cwd) || rawAgent.id;
        const { lane } = classifyLane(rawAgent, this.marks);
        map.set(id, {
          title,
          lane,
          hasError: Boolean(rawAgent.lastError || rawAgent.status === "error"),
        });
      }
      if (map.size > 0) {
        relatedTaskMeta = map;
      }
    }

    const providers = [...usedProviderIds]
      .sort()
      .map((id) => ({ id, label: this.providerLabels.get(id) ?? id }));
    const projects = [...projectMap.entries()]
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
    if (hasProjectlessTask || this.filters.projectId === NO_PROJECT_FILTER_ID) {
      projects.push({ id: NO_PROJECT_FILTER_ID, name: this.getStrings().noProject });
    }

    return {
      settings: this.settings,
      tasks: filtered,
      relatedTaskMeta,
      counts,
      filters: this.filters,
      selectedTaskId: selectedItem ? selectedItem.id : null,
      detailState: {
        loading: this.detailLoading && !detailData,
        data: detailData,
        error: detailError,
      },
      providers,
      projects,
      allLabels: [...labelSet].sort(),
      loading: this.initialLoading,
      busyAgentIds: new Set(this.busyAgentIds),
    };
  }

  private applyProviderEntries(
    entries?: readonly ProviderEntryLike[] | null,
    compactEntries?: readonly ProviderEntryLike[] | null,
  ): void {
    const list = entries && entries.length > 0 ? entries : compactEntries ?? [];
    if (list.length === 0) return;
    for (const e of list) {
      this.providerLabels.set(e.provider, e.label ?? e.provider);
      for (const m of e.models ?? []) {
        this.modelLabels.set(`${e.provider}/${m.id}`, m.label);
      }
    }
    this.emit();
  }

  private ensureProviderSubscription(): void {
    if (this.providerSubUnsub || this.disposed) return;
    this.providerSubUnsub = this.client.paseo.providers.subscribe((update) => {
      if (this.disposed) return;
      this.applyProviderEntries(update.entries, update.compactSnapshot?.entries);
    });
  }

  private ensureProjectSubscription(): void {
    if (this.projectSubUnsub || this.disposed) return;
    this.projectSubUnsub = this.client.paseo.projects.subscribe((update) => {
      if (this.disposed) return;
      if (update.kind === "upsert" && update.project) {
        this.projects.set(update.project.projectId, update.project);
        this.emit();
      } else if (update.kind === "remove") {
        this.projects.delete(update.projectId);
        this.emit();
      }
    });
  }

  private ensureWorkspaceUpdateSubscription(): void {
    if (this.workspaceUpdateUnsub || this.disposed) return;
    // Incremental workspace_update events are always routed through workspaces.subscribe()
    // (list({ subscribe: {} }) only delivers full snapshots on connect/reconnect).
    this.workspaceUpdateUnsub = this.client.paseo.workspaces.subscribe((update) => {
      if (this.disposed) return;
      if (update.kind === "remove") {
        this.workspaces.delete(update.id);
        this.emit();
      } else if (update.kind === "upsert" && update.workspace) {
        this.workspaces.set(update.workspace.id, update.workspace);
        this.emit();
      }
    });
  }

  private ensureAgentUpdateSubscription(): void {
    if (this.agentUpdateUnsub || this.disposed) return;
    // Incremental agent_update events (status running->idle, permissions, title) are always
    // routed through agents.subscribe(); list({ subscribe: {} }) only pushes snapshots on connect/reconnect.
    this.agentUpdateUnsub = this.client.paseo.agents.subscribe((update) => {
      if (this.disposed) return;
      if (update.kind === "remove") {
        const existing = this.agents.get(update.agentId);
        // Never delete a locally archived (or currently archiving) agent when the active list emits remove.
        if (existing?.archivedAt || this.archivingAgentIds.has(update.agentId)) {
          return;
        }
        // If archived lane is enabled and loaded, defer deletion until refresh confirms whether
        // this was an external archive (preserving inspector selection & avoiding card flicker)
        // or a permanent delete.
        if (this.settings.showArchived && this.archivedLoaded && existing) {
          this.enqueueRemovedAgentRefresh(update.agentId);
          return;
        }
        this.deleteAgentState(update.agentId);
        this.emit();
      } else if (update.kind === "upsert" && update.agent) {
        this.pendingRemovedAgentIds.delete(update.agent.id);
        const prev = this.agents.get(update.agent.id);
        const prevAct = prev ? agentActivityTime(prev) : null;
        this.agents.set(update.agent.id, update.agent);
        this.emit();
        if (
          this.selectedTaskId === update.agent.id &&
          this.isBoardVisuallyActive() &&
          this.detailsVisible &&
          agentActivityTime(update.agent) !== prevAct
        ) {
          this.scheduleAgentDetailLoad(update.agent.id);
        }
      }
    });
  }

  private enqueueRemovedAgentRefresh(agentId: string): void {
    if (this.disposed || this.removedRefreshActiveIds.has(agentId)) return;
    if (this.pendingRemovedAgentIds.has(agentId)) {
      this.pendingRemovedAgentIds.delete(agentId);
    } else if (this.pendingRemovedAgentIds.size >= MAX_REMOVE_REFRESH_QUEUE) {
      const oldest = this.pendingRemovedAgentIds.values().next().value;
      if (oldest !== undefined) this.pendingRemovedAgentIds.delete(oldest);
    }
    this.pendingRemovedAgentIds.add(agentId);
    if (!this.removedRefreshDebounceTimer) {
      this.removedRefreshDebounceTimer = setTimeout(() => {
        this.removedRefreshDebounceTimer = null;
        this.drainRemovedRefreshQueue();
      }, REMOVE_REFRESH_DEBOUNCE_MS);
    }
  }

  private drainRemovedRefreshQueue(): void {
    if (this.disposed || !this.liveSubscriptionsActive) return;
    const capturedGen = this.liveSubGen;
    while (
      this.removedRefreshInFlight < MAX_REMOVE_REFRESH_CONCURRENCY &&
      this.pendingRemovedAgentIds.size > 0
    ) {
      const nextId = this.pendingRemovedAgentIds.values().next().value;
      if (nextId === undefined) break;
      this.pendingRemovedAgentIds.delete(nextId);
      if (this.removedRefreshActiveIds.has(nextId)) continue;
      this.removedRefreshActiveIds.add(nextId);
      this.removedRefreshInFlight += 1;
      void this.client.paseo.agents
        .ref(nextId)
        .refresh()
        .then((refreshed) => {
          if (this.isLiveSubGenStale(capturedGen)) return;
          if (refreshed?.agent?.archivedAt) {
            this.agents.set(refreshed.agent.id, refreshed.agent);
            this.emit();
          } else if (this.agents.has(nextId)) {
            this.deleteAgentState(nextId);
            this.emit();
          }
        })
        .catch(() => {
          if (this.isLiveSubGenStale(capturedGen)) return;
          if (this.agents.has(nextId)) {
            this.deleteAgentState(nextId);
            this.emit();
          }
        })
        .finally(() => {
          this.removedRefreshActiveIds.delete(nextId);
          this.removedRefreshInFlight = Math.max(0, this.removedRefreshInFlight - 1);
          if (
            !this.disposed &&
            this.liveSubscriptionsActive &&
            this.pendingRemovedAgentIds.size > 0
          ) {
            this.drainRemovedRefreshQueue();
          }
        });
    }
  }

  private deleteAgentState(agentId: string): void {
    this.agents.delete(agentId);
    this.lastRunningDetailFetchAt.delete(agentId);
    this.detailCache.delete(agentId);
    if (this.detailError?.agentId === agentId) {
      this.detailError = null;
    }
    this.taskItemCache.delete(agentId);
  }

  private mergeServerMarks(serverMarks: ReadMarksMap, seqBefore: number): void {
    if (this.markReqSeq === seqBefore && this.pendingMarkSeqByAgent.size === 0) {
      this.marks = serverMarks;
      return;
    }
    const merged: ReadMarksMap = { ...serverMarks };
    for (const agentId of this.pendingMarkSeqByAgent.keys()) {
      const local = this.marks[agentId];
      if (local) {
        merged[agentId] = local;
      } else {
        delete merged[agentId];
      }
    }
    this.marks = merged;
  }

  private needsLiveSubscriptions(): boolean {
    const boardVisible = this.boardActive && this.boardVisible;
    const { globalQuickApprove, sidebarPlacement, sidebarCounts, sidebarStyle } = this.settings;
    return (
      boardVisible ||
      globalQuickApprove ||
      (sidebarPlacement !== "hidden" &&
        (sidebarStyle === "overview" || sidebarCounts !== "none"))
    );
  }

  private isLiveSubGenStale(subGen: number): boolean {
    return this.disposed || !this.liveSubscriptionsActive || subGen !== this.liveSubGen;
  }

  private syncLiveSubscriptions(immediate: boolean): void {
    if (this.disposed) return;
    const needed = this.needsLiveSubscriptions();
    if (!needed) {
      this.stopLiveSubscriptions();
      return;
    }
    // Wait for saved settings before starting background subscriptions unless the board itself is visible.
    if (!this.settingsHydrated && !(this.boardActive && this.boardVisible)) {
      return;
    }
    if (this.liveSubscriptionsActive) return;

    if (immediate) {
      if (this.liveSubStartTimer) {
        clearTimeout(this.liveSubStartTimer);
        this.liveSubStartTimer = null;
      }
      void this.startLiveSubscriptions();
      return;
    }

    if (!this.liveSubStartTimer) {
      this.liveSubStartTimer = setTimeout(() => {
        this.liveSubStartTimer = null;
        if (!this.disposed && this.needsLiveSubscriptions()) {
          void this.startLiveSubscriptions();
        }
      }, TasksBoardStore.STARTUP_SUBSCRIPTION_DEFER_MS);
    }
  }

  private clearInitialLoadRetry(): void {
    if (this.initialLoadRetryTimer) {
      clearTimeout(this.initialLoadRetryTimer);
      this.initialLoadRetryTimer = null;
    }
    this.initialLoadRetryAttempt = 0;
  }

  private scheduleInitialLoadRetry(subGen: number, retryWs: boolean, retryAg: boolean): void {
    if (this.isLiveSubGenStale(subGen) || this.initialLoadRetryTimer) return;
    const delay = TasksBoardStore.INITIAL_LOAD_RETRY_DELAYS_MS[this.initialLoadRetryAttempt];
    if (delay === undefined) return;
    this.initialLoadRetryAttempt += 1;
    this.initialLoadRetryTimer = setTimeout(() => {
      this.initialLoadRetryTimer = null;
      if (this.isLiveSubGenStale(subGen)) return;
      void (async () => {
        const [wsOk, agOk] = await Promise.all([
          retryWs ? this.loadWorkspaces(subGen) : Promise.resolve(true),
          retryAg ? this.loadAgents(subGen) : Promise.resolve(true),
        ]);
        if (this.isLiveSubGenStale(subGen)) return;
        this.emit(true);
        if (!wsOk || !agOk) {
          this.scheduleInitialLoadRetry(subGen, !wsOk, !agOk);
        } else {
          this.initialLoadRetryAttempt = 0;
        }
      })();
    }, delay);
  }

  private stopLiveSubscriptions(): void {
    if (this.liveSubStartTimer) {
      clearTimeout(this.liveSubStartTimer);
      this.liveSubStartTimer = null;
    }
    this.clearInitialLoadRetry();
    const hadActive =
      this.liveSubscriptionsActive ||
      Boolean(
        this.providerSubUnsub ||
          this.projectSubUnsub ||
          this.agentListObserverUnsub ||
          this.agentListSub ||
          this.agentUpdateUnsub ||
          this.workspaceListObserverUnsub ||
          this.workspaceListSub ||
          this.workspaceUpdateUnsub,
      );
    this.liveSubscriptionsActive = false;
    this.liveSubGen += 1;
    this.wsSnapshotSeq += 1;
    this.agentSnapshotSeq += 1;
    if (this.removedRefreshDebounceTimer) {
      clearTimeout(this.removedRefreshDebounceTimer);
      this.removedRefreshDebounceTimer = null;
    }
    this.pendingRemovedAgentIds.clear();
    this.providerSubUnsub?.();
    this.providerSubUnsub = null;
    this.projectSubUnsub?.();
    this.projectSubUnsub = null;
    this.agentListObserverUnsub?.();
    this.agentListObserverUnsub = null;
    if (this.agentListSub) {
      void this.agentListSub.release();
      this.agentListSub = null;
    }
    this.agentUpdateUnsub?.();
    this.agentUpdateUnsub = null;
    this.workspaceListObserverUnsub?.();
    this.workspaceListObserverUnsub = null;
    if (this.workspaceListSub) {
      void this.workspaceListSub.release();
      this.workspaceListSub = null;
    }
    this.workspaceUpdateUnsub?.();
    this.workspaceUpdateUnsub = null;
    this.archivedLoaded = false;
    this.archivedLoading = null;
    if (hadActive && !this.disposed) {
      this.initialLoading = true;
    }
  }

  private async startLiveSubscriptions(): Promise<void> {
    if (this.disposed || this.liveSubscriptionsActive) return;
    this.liveSubscriptionsActive = true;
    const subGen = ++this.liveSubGen;

    // 1. Hydrate read/unread marks
    const marksSeqBefore = this.markReqSeq;
    void this.client
      .rpc(tasksListMarksRpc, {})
      .then((res) => {
        if (!this.isLiveSubGenStale(subGen)) {
          this.mergeServerMarks(res.marks, marksSeqBefore);
          this.emit();
        }
      })
      .catch(() => undefined);

    // 2. Sync provider & model display names (consume update.entries directly on updates)
    void this.client.paseo.providers
      .snapshot()
      .then((res) => {
        if (this.isLiveSubGenStale(subGen)) return;
        this.applyProviderEntries(res.entries, res.compactSnapshot?.entries);
      })
      .catch(() => undefined);
    this.ensureProviderSubscription();

    // 3. Projects (initial list + live project.update subscription)
    void this.client.paseo.projects
      .list()
      .then((res) => {
        if (this.isLiveSubGenStale(subGen)) return;
        for (const p of res.projects) this.projects.set(p.projectId, p);
        this.emit();
      })
      .catch(() => undefined);
    this.ensureProjectSubscription();

    // 4 & 5. Workspaces and active agents (concurrent live subscriptions with pagination;
    // archived agents load lazily only when Tasks Board is visible with showArchived enabled).
    const [wsOk, agOk] = await Promise.all([this.loadWorkspaces(subGen), this.loadAgents(subGen)]);
    if (this.isLiveSubGenStale(subGen)) return;

    this.initialLoading = false;
    this.emit(true);
    if (!wsOk || !agOk) {
      this.scheduleInitialLoadRetry(subGen, !wsOk, !agOk);
    } else {
      this.initialLoadRetryAttempt = 0;
    }
    if (this.settings.showArchived && !this.archivedLoaded && this.isBoardVisuallyActive()) {
      void this.ensureArchivedLoaded(subGen);
    }
  }

  async start(): Promise<void> {
    // Read saved settings first (single lightweight RPC) so we can gate/defer the 6 live streams.
    try {
      const res = await this.client.rpc(prefsRpc.read, {});
      if (this.disposed) return;
      if (res.status === "ready") {
        this.settingsRevision = res.revision;
        const parsed = TasksBoardSettingsSchema.safeParse(res.values);
        if (parsed.success) {
          this.settings = this.hasDirtySettings
            ? { ...parsed.data, ...this.dirtySettingsPatch }
            : parsed.data;
          this.emit();
        }
      }
    } catch {
      // Fall back to default settings if initial read fails.
    }
    if (this.disposed) return;

    this.settingsHydrated = true;
    const boardNowVisible = this.boardActive && this.boardVisible;
    this.syncLiveSubscriptions(boardNowVisible);
    if (
      this.liveSubscriptionsActive &&
      this.settings.showArchived &&
      !this.archivedLoaded &&
      this.isBoardVisuallyActive()
    ) {
      void this.ensureArchivedLoaded();
    }
  }

  private applyWorkspaceSnapshotEntries(entries: readonly PaseoWorkspace[]): void {
    const activeIds = new Set<string>();
    for (const ws of entries) {
      activeIds.add(ws.id);
      this.workspaces.set(ws.id, ws);
    }
    for (const id of [...this.workspaces.keys()]) {
      if (!activeIds.has(id)) {
        this.workspaces.delete(id);
      }
    }
  }

  private async fetchRemainingWorkspacePages(
    initialEntries: readonly PaseoWorkspace[],
    initialPageInfo: PaseoWorkspacePageInfo | undefined,
    subGen?: number,
  ): Promise<PaseoWorkspace[]> {
    const all = [...initialEntries];
    let pageInfo = initialPageInfo;
    const seenCursors = new Set<string>();
    let pages = 1;

    while (
      !this.disposed &&
      (subGen === undefined || !this.isLiveSubGenStale(subGen)) &&
      pageInfo?.hasMore &&
      pageInfo.nextCursor &&
      pages < MAX_PAGES &&
      !seenCursors.has(pageInfo.nextCursor)
    ) {
      const cursor = pageInfo.nextCursor;
      seenCursors.add(cursor);
      const res = await this.client.paseo.workspaces.list({
        page: { limit: PAGE_LIMIT, cursor },
      });
      all.push(...res.entries);
      pageInfo = res.pageInfo;
      pages += 1;
    }

    return all;
  }

  private async loadWorkspaces(subGen: number): Promise<boolean> {
    if (this.isLiveSubGenStale(subGen)) return true;
    let ok = true;
    if (!this.workspaceListSub) {
      let createdSub: WorkspaceListSubscription | null = null;
      try {
        const res = await this.client.paseo.workspaces.list({
          page: { limit: PAGE_LIMIT },
          subscribe: {},
        });
        if (this.isLiveSubGenStale(subGen)) {
          void res.subscription?.release();
          return true;
        }
        createdSub = res.subscription ?? null;
        this.workspaceListSub = createdSub;
        const seq = ++this.wsSnapshotSeq;
        if (createdSub && !this.workspaceListObserverUnsub) {
          this.workspaceListObserverUnsub = createdSub.subscribe({
            snapshot: (next) => {
              if (this.isLiveSubGenStale(subGen)) return;
              const snapSeq = ++this.wsSnapshotSeq;
              if (!next.pageInfo?.hasMore || !next.pageInfo.nextCursor) {
                this.applyWorkspaceSnapshotEntries(next.entries);
                this.emit();
                return;
              }
              void this.fetchRemainingWorkspacePages(next.entries, next.pageInfo, subGen)
                .then((full) => {
                  if (this.isLiveSubGenStale(subGen) || snapSeq !== this.wsSnapshotSeq) return;
                  this.applyWorkspaceSnapshotEntries(full);
                  this.emit();
                })
                .catch(() => {
                  if (this.isLiveSubGenStale(subGen) || snapSeq !== this.wsSnapshotSeq) return;
                  this.applyWorkspaceSnapshotEntries(next.entries);
                  this.emit();
                });
            },
            update: () => undefined,
          });
        }
        const allEntries = await this.fetchRemainingWorkspacePages(res.entries, res.pageInfo, subGen);
        if (this.isLiveSubGenStale(subGen)) return true;
        if (seq === this.wsSnapshotSeq) {
          this.applyWorkspaceSnapshotEntries(allEntries);
        }
      } catch {
        if (createdSub && this.workspaceListSub === createdSub) {
          this.workspaceListObserverUnsub?.();
          this.workspaceListObserverUnsub = null;
          this.workspaceListSub = null;
          void createdSub.release();
        }
        try {
          if (this.isLiveSubGenStale(subGen)) return true;
          const res = await this.client.paseo.workspaces.list({
            page: { limit: PAGE_LIMIT },
          });
          if (!this.isLiveSubGenStale(subGen)) {
            const allEntries = await this.fetchRemainingWorkspacePages(
              res.entries,
              res.pageInfo,
              subGen,
            );
            if (!this.isLiveSubGenStale(subGen)) {
              this.applyWorkspaceSnapshotEntries(allEntries);
            }
          }
        } catch {
          ok = false;
        }
      }
    }

    if (!this.isLiveSubGenStale(subGen)) {
      this.ensureWorkspaceUpdateSubscription();
    }
    return ok;
  }

  private applyActiveAgentEntries(entries: readonly PaseoAgentEntry[]): void {
    const prevSelectedActivity = this.selectedTaskId
      ? (() => {
          const prev = this.agents.get(this.selectedTaskId);
          return prev ? agentActivityTime(prev) : null;
        })()
      : null;

    const liveIds = new Set<string>();
    for (const entry of entries) {
      liveIds.add(entry.agent.id);
      this.agents.set(entry.agent.id, entry.agent);
    }
    for (const [id, existing] of [...this.agents.entries()]) {
      if (!existing.archivedAt && !this.archivingAgentIds.has(id) && !liveIds.has(id)) {
        this.deleteAgentState(id);
      }
    }

    if (this.selectedTaskId && this.isBoardVisuallyActive() && this.detailsVisible) {
      const nextSelected = this.agents.get(this.selectedTaskId);
      const nextActivity = nextSelected ? agentActivityTime(nextSelected) : null;
      if (nextSelected && nextActivity !== prevSelectedActivity) {
        this.scheduleAgentDetailLoad(this.selectedTaskId);
      }
    }
  }

  private async fetchRemainingAgentPages(
    initialEntries: readonly PaseoAgentEntry[],
    initialPageInfo: PaseoAgentPageInfo | undefined,
    listOptions: {
      filter?: { includeArchived?: boolean; archivedOnly?: boolean };
      sort?: Array<{ key: "archived_at"; direction: "desc" }>;
      pageLimit?: number;
      maxPages?: number;
      maxEntries?: number;
    },
    subGen?: number,
  ): Promise<PaseoAgentEntry[]> {
    const pageLimit = listOptions.pageLimit ?? PAGE_LIMIT;
    const maxPages = listOptions.maxPages ?? MAX_PAGES;
    const maxEntries = listOptions.maxEntries;
    const all = maxEntries !== undefined ? initialEntries.slice(0, maxEntries) : [...initialEntries];
    let pageInfo = initialPageInfo;
    const seenCursors = new Set<string>();
    let pages = 1;

    while (
      !this.disposed &&
      (subGen === undefined || !this.isLiveSubGenStale(subGen)) &&
      pageInfo?.hasMore &&
      pageInfo.nextCursor &&
      pages < maxPages &&
      (maxEntries === undefined || all.length < maxEntries) &&
      !seenCursors.has(pageInfo.nextCursor)
    ) {
      const cursor = pageInfo.nextCursor;
      seenCursors.add(cursor);
      const res = await this.client.paseo.agents.list({
        ...(listOptions.filter ? { filter: listOptions.filter } : {}),
        ...(listOptions.sort ? { sort: listOptions.sort } : {}),
        page: { limit: pageLimit, cursor },
      });
      all.push(...res.entries);
      pageInfo = res.pageInfo;
      pages += 1;
    }

    return maxEntries !== undefined && all.length > maxEntries ? all.slice(0, maxEntries) : all;
  }

  private async loadAgents(subGen: number): Promise<boolean> {
    if (this.isLiveSubGenStale(subGen)) return true;
    let ok = true;
    if (!this.agentListSub) {
      let createdSub: AgentListSubscription | null = null;
      try {
        const res = await this.client.paseo.agents.list({
          page: { limit: PAGE_LIMIT },
          subscribe: {},
        });
        if (this.isLiveSubGenStale(subGen)) {
          void res.subscription?.release();
          return true;
        }
        createdSub = res.subscription ?? null;
        this.agentListSub = createdSub;
        const seq = ++this.agentSnapshotSeq;
        if (createdSub && !this.agentListObserverUnsub) {
          this.agentListObserverUnsub = createdSub.subscribe({
            snapshot: (next) => {
              if (this.isLiveSubGenStale(subGen)) return;
              const snapSeq = ++this.agentSnapshotSeq;
              if (!next.pageInfo?.hasMore || !next.pageInfo.nextCursor) {
                this.applyActiveAgentEntries(next.entries);
                this.emit();
                return;
              }
              void this.fetchRemainingAgentPages(next.entries, next.pageInfo, {}, subGen)
                .then((full) => {
                  if (this.isLiveSubGenStale(subGen) || snapSeq !== this.agentSnapshotSeq) return;
                  this.applyActiveAgentEntries(full);
                  this.emit();
                })
                .catch(() => {
                  if (this.isLiveSubGenStale(subGen) || snapSeq !== this.agentSnapshotSeq) return;
                  this.applyActiveAgentEntries(next.entries);
                  this.emit();
                });
            },
            update: () => undefined,
          });
        }
        const allEntries = await this.fetchRemainingAgentPages(
          res.entries,
          res.pageInfo,
          {},
          subGen,
        );
        if (this.isLiveSubGenStale(subGen)) return true;
        if (seq === this.agentSnapshotSeq) {
          this.applyActiveAgentEntries(allEntries);
        }
      } catch {
        if (createdSub && this.agentListSub === createdSub) {
          this.agentListObserverUnsub?.();
          this.agentListObserverUnsub = null;
          this.agentListSub = null;
          void createdSub.release();
        }
        try {
          if (this.isLiveSubGenStale(subGen)) return true;
          const res = await this.client.paseo.agents.list({
            page: { limit: PAGE_LIMIT },
          });
          if (!this.isLiveSubGenStale(subGen)) {
            const allEntries = await this.fetchRemainingAgentPages(
              res.entries,
              res.pageInfo,
              {},
              subGen,
            );
            if (!this.isLiveSubGenStale(subGen)) {
              this.applyActiveAgentEntries(allEntries);
            }
          }
        } catch {
          ok = false;
        }
      }
    }

    if (!this.isLiveSubGenStale(subGen)) {
      this.ensureAgentUpdateSubscription();
    }
    return ok;
  }

  ensureArchivedLoaded(expectedSubGen?: number): Promise<void> {
    const subGen = expectedSubGen ?? this.liveSubGen;
    if (this.isLiveSubGenStale(subGen) || this.archivedLoaded) return Promise.resolve();
    if (this.archivedLoading) return this.archivedLoading;
    const task = (async () => {
      const ok = await this.refreshArchivedAgents(subGen);
      if (!this.isLiveSubGenStale(subGen) && ok) {
        this.archivedLoaded = true;
        this.emit();
      }
    })().finally(() => {
      if (this.archivedLoading === task) {
        this.archivedLoading = null;
      }
    });
    this.archivedLoading = task;
    return task;
  }

  private async refreshArchivedAgents(subGen: number): Promise<boolean> {
    if (this.isLiveSubGenStale(subGen)) return false;
    let allEntries: PaseoAgentEntry[];
    try {
      const opts = {
        filter: { archivedOnly: true },
        sort: [{ key: "archived_at" as const, direction: "desc" as const }],
        pageLimit: ARCHIVED_PAGE_LIMIT,
        maxPages: MAX_ARCHIVED_PAGES,
        maxEntries: MAX_ARCHIVED_AGENTS,
      };
      const firstPage = await this.client.paseo.agents.list({
        filter: opts.filter,
        sort: opts.sort,
        page: { limit: ARCHIVED_PAGE_LIMIT },
      });
      if (this.isLiveSubGenStale(subGen)) return false;
      allEntries = await this.fetchRemainingAgentPages(
        firstPage.entries,
        firstPage.pageInfo,
        opts,
        subGen,
      );
    } catch {
      // Fallback for older Paseo hosts that predate archivedOnly / archived_at sort.
      if (this.isLiveSubGenStale(subGen)) return false;
      try {
        const fallbackOpts = {
          filter: { includeArchived: true },
          pageLimit: ARCHIVED_PAGE_LIMIT,
          maxPages: MAX_ARCHIVED_PAGES,
          maxEntries: MAX_ARCHIVED_AGENTS,
        };
        const firstPage = await this.client.paseo.agents.list({
          filter: fallbackOpts.filter,
          page: { limit: ARCHIVED_PAGE_LIMIT },
        });
        if (this.isLiveSubGenStale(subGen)) return false;
        allEntries = await this.fetchRemainingAgentPages(
          firstPage.entries,
          firstPage.pageInfo,
          fallbackOpts,
          subGen,
        );
      } catch {
        return false;
      }
    }
    if (this.isLiveSubGenStale(subGen)) return false;

    const seenArchived = new Set<string>();
    for (const entry of allEntries) {
      if (entry.agent.archivedAt) {
        if (seenArchived.size >= MAX_ARCHIVED_AGENTS) continue;
        seenArchived.add(entry.agent.id);
        this.agents.set(entry.agent.id, entry.agent);
      } else if (this.agents.get(entry.agent.id)?.archivedAt) {
        // Previously archived agent has been unarchived elsewhere; refresh it in-place.
        this.agents.set(entry.agent.id, entry.agent);
      }
    }
    for (const [id, existing] of [...this.agents.entries()]) {
      if (existing.archivedAt && !this.archivingAgentIds.has(id) && !seenArchived.has(id)) {
        this.deleteAgentState(id);
      }
    }
    return true;
  }

  async refreshAll(): Promise<void> {
    if (this.disposed) return;
    if (!this.liveSubscriptionsActive) {
      if (!this.needsLiveSubscriptions()) return;
      if (this.liveSubStartTimer) {
        clearTimeout(this.liveSubStartTimer);
        this.liveSubStartTimer = null;
      }
      await this.startLiveSubscriptions();
      return;
    }
    const subGen = this.liveSubGen;
    try {
      // Recover any subscriptions that failed or were missing on initial connect.
      this.ensureProviderSubscription();
      this.ensureProjectSubscription();
      this.ensureWorkspaceUpdateSubscription();
      this.ensureAgentUpdateSubscription();

      const marksSeqBefore = this.markReqSeq;
      const wsPromise = !this.workspaceListSub
        ? this.loadWorkspaces(subGen).then(() => null)
        : this.client.paseo.workspaces
            .list({ page: { limit: PAGE_LIMIT } })
            .then((res) => this.fetchRemainingWorkspacePages(res.entries, res.pageInfo, subGen))
            .catch(() => null);

      const agPromise = !this.agentListSub
        ? this.loadAgents(subGen).then(() => null)
        : this.client.paseo.agents
            .list({ page: { limit: PAGE_LIMIT } })
            .then((res) => this.fetchRemainingAgentPages(res.entries, res.pageInfo, {}, subGen))
            .catch(() => null);

      const [wsEntries, agEntries, projRes, marksRes] = await Promise.all([
        wsPromise,
        agPromise,
        this.client.paseo.projects.list().catch(() => null),
        this.client.rpc(tasksListMarksRpc, {}).catch(() => null),
      ]);
      if (this.isLiveSubGenStale(subGen)) return;

      if (wsEntries) {
        this.applyWorkspaceSnapshotEntries(wsEntries);
      }
      if (agEntries) {
        this.applyActiveAgentEntries(agEntries);
      }
      if (projRes) {
        this.projects.clear();
        for (const p of projRes.projects) this.projects.set(p.projectId, p);
      }
      if (marksRes) {
        this.mergeServerMarks(marksRes.marks, marksSeqBefore);
      }
      if (this.settings.showArchived) {
        const ok = await this.refreshArchivedAgents(subGen);
        if (!this.isLiveSubGenStale(subGen) && ok) this.archivedLoaded = true;
      }
      if (!this.isLiveSubGenStale(subGen)) {
        if ((wsEntries !== null || this.workspaceListSub) && (agEntries !== null || this.agentListSub)) {
          this.clearInitialLoadRetry();
        }
        this.emit(true);
      }
    } catch {
      // Keep existing data on transient error
    }
  }

  setBoardActive(active: boolean, detailsVisible?: boolean, initialVisible?: boolean): void {
    this.boardActive = active;
    this.boardVisible = active ? (initialVisible ?? isBoardRootVisible()) : false;
    if (detailsVisible !== undefined) {
      this.detailsVisible = detailsVisible;
    }
    if (!active) {
      if (this.detailThrottleTimer) {
        clearTimeout(this.detailThrottleTimer);
        this.detailThrottleTimer = null;
      }
      if (this.detailDebounceTimer) {
        clearTimeout(this.detailDebounceTimer);
        this.detailDebounceTimer = null;
      }
      this.syncLiveSubscriptions(false);
      return;
    }
    this.syncLiveSubscriptions(this.boardVisible);
    if (!this.boardVisible) {
      return;
    }
    if (this.boardSnapshotDirty) {
      this.flushEmit(true);
    }
    if (this.settings.showArchived && !this.archivedLoaded) {
      void this.ensureArchivedLoaded();
    }
    if (this.selectedTaskId && this.detailsVisible) {
      void this.loadAgentDetail(this.selectedTaskId);
    }
  }

  setBoardVisible(visible: boolean): void {
    if (this.disposed || !this.boardActive) return;
    if (this.boardVisible === visible) return;
    this.boardVisible = visible;
    this.syncLiveSubscriptions(visible);
  }

  notifyBoardVisible(): void {
    if (this.disposed || !this.boardActive) return;
    this.boardVisible = true;
    this.syncLiveSubscriptions(true);
    if (this.boardSnapshotDirty) {
      this.flushEmit(true);
    }
    if (this.settings.showArchived && !this.archivedLoaded) {
      void this.ensureArchivedLoaded();
    }
    if (this.selectedTaskId && this.detailsVisible) {
      void this.loadAgentDetail(this.selectedTaskId);
    }
  }

  setDetailsVisible(visible: boolean): void {
    this.detailsVisible = visible;
    if (!visible) {
      if (this.detailThrottleTimer) {
        clearTimeout(this.detailThrottleTimer);
        this.detailThrottleTimer = null;
      }
      if (this.detailDebounceTimer) {
        clearTimeout(this.detailDebounceTimer);
        this.detailDebounceTimer = null;
      }
      return;
    }
    if (this.boardActive && this.boardVisible && this.selectedTaskId) {
      void this.loadAgentDetail(this.selectedTaskId);
    }
  }

  hasPendingSettingsSave(): boolean {
    return this.settingsSaving || this.hasDirtySettings;
  }

  getSettingsRevision(): string | null {
    return this.settingsRevision;
  }

  clearDirtySettingsForReset(): void {
    this.dirtySettingsPatch = {};
    this.hasDirtySettings = false;
    this.settingsRevision = null;
  }

  updateSettingsLocal(next: TasksBoardSettings, revision?: string | null): void {
    // Guard against stale useSettings snapshots overwriting an in-flight or newer store patch.
    if (revision !== null && (this.settingsSaving || this.hasDirtySettings)) {
      return;
    }
    this.settings = next;
    if (revision === null) {
      this.settingsRevision = null;
    } else if (typeof revision === "string" && revision) {
      this.settingsRevision = revision;
      this.settingsHydrated = true;
    }
    this.emit(true);
    this.syncLiveSubscriptions(this.boardActive && this.boardVisible);
    if (
      this.liveSubscriptionsActive &&
      next.showArchived &&
      !this.archivedLoaded &&
      this.isBoardVisuallyActive()
    ) {
      void this.ensureArchivedLoaded();
    }
  }

  patchSettings(patch: Partial<TasksBoardSettings>): void {
    this.dirtySettingsPatch = { ...this.dirtySettingsPatch, ...patch };
    this.hasDirtySettings = true;
    const next: TasksBoardSettings = { ...this.settings, ...patch };
    this.settings = next;
    this.emit(true);
    this.syncLiveSubscriptions(this.boardActive && this.boardVisible);
    if (
      this.liveSubscriptionsActive &&
      next.showArchived &&
      !this.archivedLoaded &&
      this.isBoardVisuallyActive()
    ) {
      void this.ensureArchivedLoaded();
    }
    void this.flushSettingsSave();
  }

  private async flushSettingsSave(): Promise<void> {
    if (this.settingsSaving || !this.hasDirtySettings || this.disposed) return;
    this.settingsSaving = true;
    let conflictRetries = 0;
    let inFlightPatch: Partial<TasksBoardSettings> | null = null;
    const requeueFailedPatch = (patch: Partial<TasksBoardSettings> | null) => {
      if (!patch || Object.keys(patch).length === 0) return;
      this.dirtySettingsPatch = { ...patch, ...this.dirtySettingsPatch };
      this.hasDirtySettings = true;
    };
    try {
      while (this.hasDirtySettings && !this.disposed) {
        const patchToSave: Partial<TasksBoardSettings> = { ...this.dirtySettingsPatch };
        this.dirtySettingsPatch = {};
        this.hasDirtySettings = false;
        inFlightPatch = patchToSave;

        let baseValues: TasksBoardSettings = this.settings;
        if (!this.settingsRevision) {
          const readRes = await this.client.rpc(prefsRpc.read, {});
          if (this.disposed) break;
          if (readRes.status === "ready") {
            this.settingsRevision = readRes.revision;
            const parsed = TasksBoardSettingsSchema.safeParse(readRes.values);
            if (parsed.success) {
              baseValues = parsed.data;
            }
          } else {
            requeueFailedPatch(inFlightPatch);
            inFlightPatch = null;
            break;
          }
        }
        if (!this.settingsRevision) {
          requeueFailedPatch(inFlightPatch);
          inFlightPatch = null;
          break;
        }

        const toSave: TasksBoardSettings = { ...baseValues, ...patchToSave };
        const writeRes = await this.client.rpc(prefsRpc.write, {
          revision: this.settingsRevision,
          values: toSave,
        });
        if (this.disposed) break;

        if (writeRes.status === "saved") {
          inFlightPatch = null;
          this.settingsRevision = writeRes.revision;
          conflictRetries = 0;
          const parsedSaved = TasksBoardSettingsSchema.safeParse(writeRes.values);
          if (parsedSaved.success) {
            this.settings = this.hasDirtySettings
              ? { ...parsedSaved.data, ...this.dirtySettingsPatch }
              : parsedSaved.data;
            this.emit(true);
            this.syncLiveSubscriptions(this.boardActive && this.boardVisible);
          }
        } else if (writeRes.status === "conflict") {
          conflictRetries += 1;
          const fresh = await this.client.rpc(prefsRpc.read, {});
          if (this.disposed) break;
          if (fresh.status === "ready") {
            this.settingsRevision = fresh.revision;
            const parsedFresh = TasksBoardSettingsSchema.safeParse(fresh.values);
            const freshValues = parsedFresh.success ? parsedFresh.data : this.settings;
            if (conflictRetries <= TasksBoardStore.MAX_SETTINGS_CONFLICT_RETRIES) {
              // Merge ONLY dirtyPatch onto latest fresh.values so concurrent edits on other keys are preserved.
              const mergedDirty: Partial<TasksBoardSettings> = {
                ...patchToSave,
                ...this.dirtySettingsPatch,
              };
              inFlightPatch = null;
              this.dirtySettingsPatch = mergedDirty;
              this.hasDirtySettings = true;
              this.settings = { ...freshValues, ...mergedDirty };
              this.emit(true);
              this.syncLiveSubscriptions(this.boardActive && this.boardVisible);
            } else {
              inFlightPatch = null;
              this.settings = this.hasDirtySettings
                ? { ...freshValues, ...this.dirtySettingsPatch }
                : freshValues;
              this.emit(true);
              this.syncLiveSubscriptions(this.boardActive && this.boardVisible);
              break;
            }
          } else {
            requeueFailedPatch(inFlightPatch);
            inFlightPatch = null;
            break;
          }
        } else {
          requeueFailedPatch(inFlightPatch);
          inFlightPatch = null;
          break;
        }
      }
    } catch {
      // Preserve dirty patch so next change or retry persists cleanly.
      requeueFailedPatch(inFlightPatch);
    } finally {
      this.settingsSaving = false;
    }
  }

  toggleLaneCollapsed(lane: TaskLane): void {
    const prev = this.settings.collapsedLanes;
    const next = prev.includes(lane) ? prev.filter((l) => l !== lane) : [...prev, lane];
    this.patchSettings({ collapsedLanes: next });
  }

  setFilters(patch: Partial<TasksBoardFilters>): void {
    this.filters = { ...this.filters, ...patch };
    this.emit(true);
  }

  clearFilters(): void {
    this.filters = DEFAULT_FILTERS;
    this.emit(true);
  }

  selectTask(agentId: string | null, options?: { debounceDetailMs?: number }): void {
    if (this.selectedTaskId === agentId) return;
    this.selectedTaskId = agentId;
    this.detailReqSeq += 1;
    this.detailLoading = false;
    if (this.detailError && this.detailError.agentId !== agentId) {
      this.detailError = null;
    }
    if (this.detailThrottleTimer) {
      clearTimeout(this.detailThrottleTimer);
      this.detailThrottleTimer = null;
    }
    if (this.detailDebounceTimer) {
      clearTimeout(this.detailDebounceTimer);
      this.detailDebounceTimer = null;
    }
    this.emit(true);
    if (!agentId || !this.boardActive || !this.detailsVisible) return;

    const debounceMs = options?.debounceDetailMs ?? 0;
    if (debounceMs > 0) {
      // If we already have an exact cache hit, refresh LRU immediately with no debounce.
      const agent = this.agents.get(agentId);
      const activityKey = agent ? agentActivityTime(agent) : "";
      const cached = this.detailCache.get(agentId);
      if (cached && cached.activityKey === activityKey) {
        this.detailCache.delete(agentId);
        this.detailCache.set(agentId, cached);
        return;
      }
      this.detailDebounceTimer = setTimeout(() => {
        this.detailDebounceTimer = null;
        if (
          !this.disposed &&
          this.boardActive &&
          this.detailsVisible &&
          this.selectedTaskId === agentId
        ) {
          void this.loadAgentDetail(agentId);
        }
      }, debounceMs);
      return;
    }

    void this.loadAgentDetail(agentId);
  }

  private recordRunningDetailFetchAt(agentId: string, ts: number): void {
    if (this.lastRunningDetailFetchAt.has(agentId)) {
      this.lastRunningDetailFetchAt.delete(agentId);
    } else if (this.lastRunningDetailFetchAt.size >= MAX_RUNNING_FETCH_TRACK) {
      const oldest = this.lastRunningDetailFetchAt.keys().next().value;
      if (oldest !== undefined) this.lastRunningDetailFetchAt.delete(oldest);
    }
    this.lastRunningDetailFetchAt.set(agentId, ts);
  }

  private setClientDetailCache(agentId: string, activityKey: string, data: AgentDetailOutput): void {
    if (!data.ok) return;
    if (this.detailCache.has(agentId)) {
      this.detailCache.delete(agentId);
    } else if (this.detailCache.size >= MAX_DETAIL_CACHE) {
      const oldest = this.detailCache.keys().next().value;
      if (oldest !== undefined) this.detailCache.delete(oldest);
    }
    this.detailCache.set(agentId, { activityKey, data });
  }

  private scheduleAgentDetailLoad(agentId: string): void {
    if (this.disposed || !this.boardActive || !this.detailsVisible) return;
    const agent = this.agents.get(agentId);
    const isRunning = Boolean(
      agent && (agent.status === "running" || agent.status === "initializing" || agent.activeTurn),
    );
    if (!isRunning) {
      void this.loadAgentDetail(agentId);
      return;
    }
    const lastFetch = this.lastRunningDetailFetchAt.get(agentId) ?? 0;
    const elapsed = Date.now() - lastFetch;
    if (elapsed >= TasksBoardStore.RUNNING_DETAIL_THROTTLE_MS) {
      void this.loadAgentDetail(agentId);
      return;
    }
    if (!this.detailThrottleTimer) {
      const waitMs = Math.max(200, TasksBoardStore.RUNNING_DETAIL_THROTTLE_MS - elapsed);
      this.detailThrottleTimer = setTimeout(() => {
        this.detailThrottleTimer = null;
        if (
          !this.disposed &&
          this.boardActive &&
          this.detailsVisible &&
          this.selectedTaskId === agentId
        ) {
          void this.loadAgentDetail(agentId);
        }
      }, waitMs);
    }
  }

  async loadAgentDetail(agentId: string): Promise<void> {
    if (this.disposed || !this.boardActive || !this.detailsVisible) return;
    const agent = this.agents.get(agentId);
    const activityKey = agent ? agentActivityTime(agent) : "";
    const cached = this.detailCache.get(agentId);
    if (cached && cached.activityKey === activityKey) {
      // Refresh true LRU order on hit.
      this.detailCache.delete(agentId);
      this.detailCache.set(agentId, cached);
      if (this.detailError?.agentId === agentId) {
        this.detailError = null;
      }
      this.detailLoading = false;
      this.emit();
      return;
    }

    const cacheKey = `${agentId}::${activityKey}`;
    const existingInFlight = this.detailInFlight.get(cacheKey);
    if (existingInFlight) {
      // Handle switch-back race: if user switched away and back to agentId while still in flight,
      // refresh loading state and emit once the shared flight resolves.
      const req = ++this.detailReqSeq;
      this.detailLoading = true;
      this.emit();
      try {
        await existingInFlight;
      } finally {
        if (!this.disposed && req === this.detailReqSeq) {
          this.detailLoading = false;
          if (this.selectedTaskId === agentId) {
            this.emit(true);
          }
        }
      }
      return;
    }

    const req = ++this.detailReqSeq;
    this.detailLoading = true;
    if (this.detailError?.agentId === agentId) {
      this.detailError = null;
    }
    this.recordRunningDetailFetchAt(agentId, Date.now());
    this.emit();
    const task = (async () => {
      try {
        const res = await this.client.rpc(tasksAgentDetailRpc, { agentId, activityKey });
        if (this.disposed) return;
        if (res.ok) {
          if (this.detailError?.agentId === agentId) {
            this.detailError = null;
          }
          this.setClientDetailCache(agentId, activityKey, res);
        } else if (this.selectedTaskId === agentId) {
          this.detailError = {
            agentId,
            error: res.error || "Failed to load conversation summary",
          };
        }
      } catch (err) {
        // Never cache failed RPC responses; surface error to Details Inspector.
        if (!this.disposed && this.selectedTaskId === agentId) {
          this.detailError = {
            agentId,
            error: err instanceof Error ? err.message : String(err),
          };
        }
      } finally {
        this.detailInFlight.delete(cacheKey);
        if (!this.disposed && req === this.detailReqSeq) {
          this.detailLoading = false;
          this.emit();
        }
      }
    })();
    this.detailInFlight.set(cacheKey, task);
    await task;
  }

  private setBusy(agentId: string, busy: boolean): void {
    if (this.disposed) return;
    if (busy) this.busyAgentIds.add(agentId);
    else this.busyAgentIds.delete(agentId);
    this.emit(true);
  }

  async stopAgent(agentId: string): Promise<{ ok: boolean; error: string | null }> {
    this.setBusy(agentId, true);
    try {
      const res = await this.client.rpc(tasksStopAgentRpc, { agentId });
      if (res.ok) {
        void this.client.paseo.agents
          .ref(agentId)
          .refresh()
          .then((refreshed) => {
            if (refreshed?.agent && !this.disposed) {
              this.agents.set(refreshed.agent.id, refreshed.agent);
              this.emit();
            }
          })
          .catch(() => undefined);
      }
      return res;
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    } finally {
      this.setBusy(agentId, false);
    }
  }

  async stopBackgroundWork(
    agentId: string,
  ): Promise<{ ok: boolean; stopped: number; error: string | null }> {
    this.setBusy(agentId, true);
    try {
      const handle = this.client.paseo.agents.ref(agentId);
      const items = await handle.backgroundWork.list();
      const stoppable = items.filter(
        (item) =>
          item.canStop === true &&
          Boolean(item.stopToken) &&
          item.kind.toLowerCase() !== "heartbeat",
      );
      if (stoppable.length === 0) {
        return {
          ok: false,
          stopped: 0,
          error:
            items.length === 0
              ? "No stoppable background work found"
              : "No stoppable background work items",
        };
      }
      let stopped = 0;
      let lastError: string | null = null;
      for (const item of stoppable) {
        try {
          await handle.backgroundWork.stop(item);
          stopped += 1;
        } catch (err) {
          lastError = err instanceof Error ? err.message : String(err);
        }
      }
      void handle
        .refresh()
        .then((refreshed) => {
          if (refreshed?.agent && !this.disposed) {
            this.agents.set(refreshed.agent.id, refreshed.agent);
            this.emit();
          }
        })
        .catch(() => undefined);
      if (stopped === 0) {
        return { ok: false, stopped: 0, error: lastError ?? "Failed to stop background work" };
      }
      return { ok: true, stopped, error: lastError };
    } catch (err) {
      return { ok: false, stopped: 0, error: err instanceof Error ? err.message : String(err) };
    } finally {
      this.setBusy(agentId, false);
    }
  }

  async archiveAgent(agentId: string): Promise<{ ok: boolean; error: string | null }> {
    this.setBusy(agentId, true);
    const prevAgent = this.agents.get(agentId);
    this.archivingAgentIds.add(agentId);
    try {
      const res = await this.client.paseo.agents.ref(agentId).archive();
      const base = this.agents.get(agentId) ?? prevAgent;
      if (base && !this.disposed) {
        this.agents.set(agentId, { ...base, archivedAt: res.archivedAt });
        this.emit(true);
      }
      return { ok: true, error: null };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    } finally {
      this.archivingAgentIds.delete(agentId);
      this.setBusy(agentId, false);
    }
  }

  async unarchiveAgent(
    agentId: string,
  ): Promise<{ ok: boolean; workspaceArchived?: boolean; error: string | null }> {
    this.setBusy(agentId, true);
    try {
      const prevAgent = this.agents.get(agentId);
      const handle = this.client.paseo.agents.ref(agentId);
      let unarchivedOk = false;
      let resError: string | null = null;

      // Forward-compatible: prefer native SDK handle.unarchive() when available in newer Paseo SDK.
      const maybeUnarchive = (handle as { unarchive?: () => Promise<unknown> }).unarchive;
      if (typeof maybeUnarchive === "function") {
        try {
          await maybeUnarchive.call(handle);
          const verified = await handle.refresh().catch(() => null);
          if (verified?.agent && (verified.agent.archivedAt ?? null) === null) {
            unarchivedOk = true;
            if (!this.disposed) {
              this.agents.set(verified.agent.id, verified.agent);
              this.emit(true);
            }
          }
        } catch {
          // Fall back to server RPC unarchive/reload below.
        }
      }

      if (!unarchivedOk) {
        const res = await this.client.rpc(tasksUnarchiveAgentRpc, { agentId });
        unarchivedOk = res.ok;
        resError = res.error;
        if (res.ok) {
          const refreshed = await handle.refresh().catch(() => null);
          if (refreshed?.agent && !this.disposed) {
            this.agents.set(refreshed.agent.id, refreshed.agent);
            this.emit(true);
          }
        }
      }

      if (!unarchivedOk) {
        return { ok: false, error: resError };
      }

      let workspaceArchived = false;
      const latestAgent = this.agents.get(agentId) ?? prevAgent;
      const wsId = latestAgent?.workspaceId ?? null;
      if (wsId && !this.workspaces.has(wsId)) {
        try {
          const wsSnap = await this.client.paseo.workspaces.ref(wsId).refresh();
          const wsRec = wsSnap as { archivedAt?: unknown; archivingAt?: unknown } | null;
          if (!wsSnap || Boolean(wsRec?.archivedAt) || Boolean(wsRec?.archivingAt)) {
            workspaceArchived = true;
          }
        } catch {
          workspaceArchived = true;
        }
      }

      return { ok: true, workspaceArchived, error: null };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    } finally {
      this.setBusy(agentId, false);
    }
  }

  async setReadMark(
    agentId: string,
    kind: "read" | "unread",
  ): Promise<{ ok: boolean; error: string | null }> {
    const agent = this.agents.get(agentId);
    const activityAt = agent ? agentActivityTime(agent) : "";
    const prevEntry = this.marks[agentId];
    const seq = ++this.markReqSeq;
    this.pendingMarkSeqByAgent.set(agentId, seq);

    this.marks = {
      ...this.marks,
      [agentId]: { kind, activityAt, updatedAt: Date.now() },
    };
    this.emit(true);

    const rollbackIfLatest = () => {
      if (this.pendingMarkSeqByAgent.get(agentId) !== seq) return;
      this.pendingMarkSeqByAgent.delete(agentId);
      const nextMarks: ReadMarksMap = { ...this.marks };
      if (prevEntry) {
        nextMarks[agentId] = prevEntry;
      } else {
        delete nextMarks[agentId];
      }
      this.marks = nextMarks;
      this.emit(true);
    };

    try {
      const res = await this.client.rpc(tasksSetMarkRpc, { agentId, kind, activityAt });
      if (this.disposed) {
        return { ok: false, error: "Store disposed" };
      }
      if (!res.ok) {
        rollbackIfLatest();
        return { ok: false, error: res.error ?? "Failed to persist mark" };
      }
      if (this.pendingMarkSeqByAgent.get(agentId) === seq) {
        this.pendingMarkSeqByAgent.delete(agentId);
      }
      if (seq === this.markReqSeq && this.pendingMarkSeqByAgent.size === 0) {
        this.marks = res.marks;
      } else {
        // Preserve any newer in-flight marks on other agents (or newer clicks on this agent).
        const merged: ReadMarksMap = { ...res.marks };
        for (const pendingId of this.pendingMarkSeqByAgent.keys()) {
          const local = this.marks[pendingId];
          if (local) merged[pendingId] = local;
          else delete merged[pendingId];
        }
        this.marks = merged;
      }
      this.emit(true);
    if (kind === "read") {
      // Also acknowledge failed child subagents currently in "review" when marking their parent read.
      for (const candidate of this.agents.values()) {
        if (extractParentAgentId(candidate) !== agentId) continue;
        const { lane } = classifyLane(candidate, this.marks);
        if (lane === "review" && (candidate.lastError || candidate.status === "error")) {
          void this.setReadMark(candidate.id, "read");
        }
      }
    }
    return { ok: true, error: null };
    } catch (err) {
      if (!this.disposed) {
        rollbackIfLatest();
      }
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  }

  setBoardShortcutActive(active: boolean): void {
    this.boardShortcutActive = active;
  }

  isBoardShortcutActive(): boolean {
    return this.boardShortcutActive;
  }

  getQuickApproveTarget(
    preferredTaskId?: string | null,
    options?: { unfiltered?: boolean },
  ): { task: BoardTaskItem; permission: AgentPermissionRequest } | null {
    if (options?.unfiltered) {
      if (preferredTaskId) {
        const preferred = this.agents.get(preferredTaskId);
        if (preferred && !isHiddenSystemAgent(preferred) && !preferred.archivedAt) {
          const provLabel = this.providerLabels.get(preferred.provider) ?? preferred.provider;
          if (!isAntigravityProvider(preferred.provider, provLabel)) {
            const perm = (preferred.pendingPermissions ?? []).find((p) =>
              isQuickApprovablePermission(p),
            );
            if (perm) {
              const { item } = this.buildOrReuseTaskItem(preferred, EMPTY_STRING_ARRAY, {
                skipCacheWrite: true,
              });
              return { task: item, permission: perm };
            }
          }
        }
      }

      const candidates: Array<{
        agent: PaseoAgent;
        permission: AgentPermissionRequest;
        activityMs: number;
      }> = [];
      for (const agent of this.agents.values()) {
        if (isHiddenSystemAgent(agent) || agent.archivedAt) continue;
        const provLabel = this.providerLabels.get(agent.provider) ?? agent.provider;
        if (isAntigravityProvider(agent.provider, provLabel)) continue;
        const perm = (agent.pendingPermissions ?? []).find((p) => isQuickApprovablePermission(p));
        if (!perm) continue;
        candidates.push({
          agent,
          permission: perm,
          activityMs: parseIsoMs(agentActivityTime(agent)),
        });
      }
      if (candidates.length === 0) return null;
      candidates.sort((a, b) => b.activityMs - a.activityMs);
      const top = candidates[0];
      const { item } = this.buildOrReuseTaskItem(top.agent, EMPTY_STRING_ARRAY, {
        skipCacheWrite: true,
      });
      return { task: item, permission: top.permission };
    }

    const candidateId = preferredTaskId ?? this.selectedTaskId;
    if (candidateId) {
      const selected = this.snapshot.tasks.find((t) => t.id === candidateId);
      if (selected && !isAntigravityProvider(selected.provider, selected.providerLabel)) {
        const perm = selected.pendingPermissions.find((p) => isQuickApprovablePermission(p));
        if (perm) {
          return { task: selected, permission: perm };
        }
      }
    }
    for (const task of this.snapshot.tasks) {
      if (task.lane !== "waiting") continue;
      if (isAntigravityProvider(task.provider, task.providerLabel)) continue;
      const perm = task.pendingPermissions.find((p) => isQuickApprovablePermission(p));
      if (perm) {
        return { task, permission: perm };
      }
    }
    return null;
  }

  private async respondPermission(
    agentId: string,
    requestId: string,
    response: AgentPermissionResponse,
  ): Promise<{ ok: boolean; error: string | null }> {
    if (this.busyAgentIds.has(agentId)) {
      return { ok: false, error: "Permission response already in progress" };
    }
    this.setBusy(agentId, true);
    try {
      await this.client.paseo.agents.ref(agentId).respondToPermission({
        requestId,
        response,
      });
      const refreshed = await this.client.paseo.agents
        .ref(agentId)
        .refresh()
        .catch(() => null);
      if (refreshed?.agent && !this.disposed) {
        this.agents.set(refreshed.agent.id, refreshed.agent);
        this.emit(true);
      }
      return { ok: true, error: null };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    } finally {
      this.setBusy(agentId, false);
    }
  }

  async respondPermissionChoice(
    agentId: string,
    permission: AgentPermissionRequest,
    choice: PermissionQuickChoice,
  ): Promise<{ ok: boolean; error: string | null }> {
    const agent = this.agents.get(agentId);
    const permProvider = (permission as { provider?: string | null }).provider ?? null;
    const resolvedAgentProvider =
      typeof agent?.provider === "string" && agent.provider.trim() ? agent.provider.trim() : null;
    const resolvedPermProvider =
      typeof permProvider === "string" && permProvider.trim() ? permProvider.trim() : null;
    const providerKey = resolvedAgentProvider ?? resolvedPermProvider;
    const providerLabel = providerKey ? this.providerLabels.get(providerKey) : undefined;
    // Antigravity safety guard (strictly fail-closed when provider metadata is missing or matches Antigravity).
    if (choice === "session") {
      if (
        !providerKey ||
        isAntigravityProvider(resolvedAgentProvider, providerLabel) ||
        isAntigravityProvider(resolvedPermProvider, providerLabel)
      ) {
        return {
          ok: false,
          error: !providerKey
            ? "Session approval blocked: unable to verify agent provider"
            : "Session auto-approval is disabled for Antigravity",
        };
      }
    }
    const strings = this.getStrings();
    const resolved = resolvePermissionChoices(permission, {
      allowOnce: strings.actionAllowOnce,
      allowSession: strings.actionAllowSession,
      deny: strings.actionDeny,
    });
    if (!resolved) {
      return { ok: false, error: "Permission requires interactive answer" };
    }
    const chosen = resolved[choice];
    if (!chosen) {
      return { ok: false, error: "This permission prompt does not support session-wide approval" };
    }
    return await this.respondPermission(agentId, permission.id, chosen.response);
  }

  async quickApprovePermission(
    choice: PermissionQuickChoice,
    preferredTaskId?: string | null,
    options?: { unfiltered?: boolean },
  ): Promise<{
    handled: boolean;
    ok: boolean;
    taskTitle: string;
    choice: PermissionQuickChoice;
    error: string | null;
  }> {
    const target = this.getQuickApproveTarget(preferredTaskId, options);
    if (!target || this.busyAgentIds.has(target.task.id)) {
      return {
        handled: false,
        ok: false,
        taskTitle: "",
        choice,
        error: null,
      };
    }
    if (choice === "session") {
      const strings = this.getStrings();
      const resolved = resolvePermissionChoices(target.permission, {
        allowOnce: strings.actionAllowOnce,
        allowSession: strings.actionAllowSession,
        deny: strings.actionDeny,
      });
      if (!resolved?.session) {
        return {
          handled: false,
          ok: false,
          taskTitle: target.task.title,
          choice,
          error: null,
        };
      }
    }
    const res = await this.respondPermissionChoice(target.task.id, target.permission, choice);
    return {
      handled: true,
      ok: res.ok,
      taskTitle: target.task.title,
      choice,
      error: res.error,
    };
  }

  dispose(): void {
    this.disposed = true;
    if (this.emitTimer) {
      clearTimeout(this.emitTimer);
      this.emitTimer = null;
    }
    if (this.detailThrottleTimer) {
      clearTimeout(this.detailThrottleTimer);
      this.detailThrottleTimer = null;
    }
    if (this.detailDebounceTimer) {
      clearTimeout(this.detailDebounceTimer);
      this.detailDebounceTimer = null;
    }
    this.stopLiveSubscriptions();
    this.agents.clear();
    this.workspaces.clear();
    this.projects.clear();
    this.providerLabels.clear();
    this.modelLabels.clear();
    this.detailCache.clear();
    this.detailError = null;
    this.detailInFlight.clear();
    this.lastRunningDetailFetchAt.clear();
    this.taskItemCache.clear();
    this.busyAgentIds.clear();
    this.archivingAgentIds.clear();
    this.pendingMarkSeqByAgent.clear();
    this.pendingRemovedAgentIds.clear();
    this.removedRefreshActiveIds.clear();
    this.listeners.clear();
    this.sidebarListeners.clear();
  }
}

export function useTasksBoardSnapshot(store: TasksBoardStore): TasksBoardSnapshot {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}

export function useTasksSidebarSnapshot(store: TasksBoardStore): TasksSidebarSnapshot {
  return useSyncExternalStore(
    store.subscribeSidebar,
    store.getSidebarSnapshot,
    store.getSidebarSnapshot,
  );
}
