import type { PluginClientContext } from "@getpaseo/plugin/client";
import {
  DEFAULT_WORK_PROGRESS_SETTINGS,
  type ProgressMilestoneData,
  type ProgressSource,
  type ProgressStep,
  type StepStatus,
  type WorkProgressSettingsValues,
} from "../shared/contracts";
import { getCopy, type ResolvedLocale, resolveLocale } from "./i18n";
import type {
  AgentTimelineItem,
  OwnedAgentListSubscription,
  PaseoAgent,
  PaseoAgentListResult,
  PaseoAgentTimelineEntry,
  PaseoAgentTimelineEvent,
  PaseoAgentTimelineSubscription,
  PaseoAgentUpdate,
  ToolCallTimelineItem,
} from "./paseo-types";
import {
  type ActivityCategory,
  type ActivityKind,
  computeStepStats,
  describeToolCall,
  extractProgressFromTimelineItem,
  isProgressToolCall,
  normalizeToolName,
  type ParsedProgressUpdate,
  type StepSummaryStats,
  type SynthesizedStage,
  synthesizeStagesFromActivities,
} from "./progress-parser";
import {
  type CachedAgentProgressEntry,
  isWebDocumentHidden,
  readCachedAgentProgressMap,
  readCachedWorkProgressSettings,
  subscribeWebVisibilityChange,
  writeCachedAgentProgressMap,
  writeCachedWorkProgressSettings,
} from "./web";

export interface TrackedStep extends ProgressStep {
  callId?: string;
  startedAtMs?: number;
  completedAtMs?: number;
}

export interface TrackedActivity {
  callId: string;
  toolName: string;
  kind: ActivityKind;
  category: ActivityCategory;
  shortTarget: string;
  status: "running" | "completed" | "failed" | "canceled";
  startedAtMs: number;
  endedAtMs?: number;
}

export type TurnOutcome = "completed" | "failed" | "canceled" | null;

export interface AgentProgressSnapshot {
  agentId: string;
  workspaceId: string | null;
  provider: string;
  agentStatus: PaseoAgent["status"];
  isRunning: boolean;
  waitingCount: number;
  heartbeatCount: number;
  isWaitingBackground: boolean;
  lastTurnOutcome: TurnOutcome;
  source: ProgressSource | null;
  steps: readonly TrackedStep[];
  planNote: string | null;
  turnStartedAtMs: number | null;
  turnEndedAtMs: number | null;
  stepsStartedAtMs: number | null;
  stepsEndedAtMs: number | null;
  hadThinking: boolean;
  hadResponse: boolean;
  thinkingStartedAtMs: number | null;
  responseStartedAtMs: number | null;
  phaseStartedAtMs: number | null;
  currentPhase: "idle" | "thinking" | "tool" | "responding";
  currentAction: TrackedActivity | null;
  recentActions: readonly TrackedActivity[];
  synthesizedStages: readonly SynthesizedStage[];
  stepStats: StepSummaryStats;
  effectiveStats: StepSummaryStats;
  locale: ResolvedLocale;
  lastUpdatedAtMs: number;
  revision: number;
}

interface CachedStageDeps {
  steps: readonly TrackedStep[];
  recentActions: readonly TrackedActivity[];
  currentPhase: "idle" | "thinking" | "tool" | "responding";
  agentStatus: PaseoAgent["status"];
  lastTurnOutcome: TurnOutcome;
  hadThinking: boolean;
  hadResponse: boolean;
  turnStartedAtMs: number | null;
  turnEndedAtMs: number | null;
  thinkingStartedAtMs: number | null;
  responseStartedAtMs: number | null;
  phaseStartedAtMs: number | null;
  locale: ResolvedLocale;
}

interface InternalAgentState {
  agentId: string;
  workspaceId: string | null;
  provider: string;
  agentStatus: PaseoAgent["status"];
  waitingCount: number;
  heartbeatCount: number;
  awaitingNextTurn: boolean;
  lastTurnOutcome: TurnOutcome;
  source: ProgressSource | null;
  steps: TrackedStep[];
  planNote: string | null;
  turnId: string | null;
  turnStartedAtMs: number | null;
  turnEndedAtMs: number | null;
  stepsStartedAtMs: number | null;
  stepsEndedAtMs: number | null;
  lastStepCompletedAtMs: number | null;
  hadThinking: boolean;
  hadResponse: boolean;
  hadToolCall: boolean;
  thinkingStartedAtMs: number | null;
  responseStartedAtMs: number | null;
  phaseStartedAtMs: number | null;
  currentPhase: "idle" | "thinking" | "tool" | "responding";
  recentActions: TrackedActivity[];
  lastUpdatedAtMs: number;
  cachedAgentUpdatedAtMs: number | null;
  lastTouchedAtMs: number;
  revision: number;
  lifecycleSeq: number;
  liveEventSeq: number;
  hydrated: boolean;
  hydrating: boolean;
  pendingRehydrate: boolean;
  seededFromCache: boolean;
  seededMilestoneTsMs: number | null;
  seededMilestoneScore: number;
  seededHasReplace: boolean;
  frozenActionCallIds: Set<string>;
  timelineSub: PaseoAgentTimelineSubscription | null;
  idleReleaseTimer: ReturnType<typeof setTimeout> | null;
  finalizeFallbackTimer: ReturnType<typeof setTimeout> | null;
  resubscribeTimer: ReturnType<typeof setTimeout> | null;
  resubscribeAttempts: number;
  cachedStageDeps: CachedStageDeps | null;
  cachedSynthesizedStages: readonly SynthesizedStage[];
  cachedStepsRef: readonly TrackedStep[] | null;
  cachedStepStats: StepSummaryStats;
  cachedEffectiveStats: StepSummaryStats;
  snapshot: AgentProgressSnapshot;
}

const MAX_RECENT_ACTIONS = 80;
const MAX_TRACKED_STATES = 250;
const MAX_ARCHIVED_AGENT_IDS = 500;
const MAX_PENDING_MILESTONE_SEEDS = 30;
const MAX_CACHED_PROGRESS_ENTRIES = 30;
const PROGRESS_CACHE_PERSIST_DELAY_MS = 1_000;
const FOREGROUND_HYDRATE_DEBOUNCE_MS = 120;
const HYDRATE_CONCURRENCY = 3;
const EARLIER_PLAN_BACKFILL_LIMIT = 50;
const IDLE_UNSUBSCRIBE_MS = 45_000;
const FINALIZE_FALLBACK_MS = 650;
const RESUBSCRIBE_BASE_MS = 1000;
const RESUBSCRIBE_MAX_MS = 15_000;
const MAX_RESUBSCRIBE_ATTEMPTS = 5;
const STREAMING_TIMESTAMP_THROTTLE_MS = 500;
const STALE_IDLE_STATE_TTL_MS = 30 * 60_000;
const DUPLICATE_TURN_START_WINDOW_MS = 15_000;

const SYNTHETIC_STEP_ID_REGEX = /^(?:step|todo|plan)-\d+$/;
const EMPTY_STAGES: readonly SynthesizedStage[] = [];
const EMPTY_STEP_STATS: StepSummaryStats = computeStepStats([]);

function isExplicitStepId(id: string): boolean {
  return id.length > 0 && !SYNTHETIC_STEP_ID_REGEX.test(id);
}

function parseIsoMs(iso: string | null | undefined, fallback: number): number {
  if (!iso) return fallback;
  const parsed = Date.parse(iso);
  return Number.isNaN(parsed) ? fallback : parsed;
}

function isAgentActiveStatus(status: PaseoAgent["status"]): boolean {
  return status === "running" || status === "initializing";
}

function asNonNegativeInt(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : null;
}

function extractHeartbeatCount(agent: PaseoAgent): number {
  const bg = agent.backgroundWork as { heartbeatCount?: unknown } | undefined;
  return asNonNegativeInt(bg?.heartbeatCount) ?? 0;
}

function extractWaitingCount(agent: PaseoAgent): number {
  const waitingRecord = agent as { waitingOn?: unknown; localWaitingOn?: unknown };
  const rawWaitingOn = asNonNegativeInt(waitingRecord.waitingOn);
  const rawLocalWaitingOn = asNonNegativeInt(waitingRecord.localWaitingOn);
  if (rawWaitingOn !== null || rawLocalWaitingOn !== null) {
    return Math.max(rawWaitingOn ?? 0, rawLocalWaitingOn ?? 0);
  }
  const bg = agent.backgroundWork as
    | { count?: unknown; runningCount?: unknown; heartbeatCount?: unknown }
    | undefined;
  const runningCount = asNonNegativeInt(bg?.runningCount);
  if (runningCount !== null) {
    return runningCount;
  }
  const totalCount = asNonNegativeInt(bg?.count);
  if (totalCount !== null) {
    const heartbeatCount = asNonNegativeInt(bg?.heartbeatCount) ?? 0;
    return Math.max(0, totalCount - heartbeatCount);
  }
  return 0;
}

const TURN_TRIGGER_TOOL_NAMES = new Set([
  "provider_switch",
  "heartbeat",
  "agent_message",
  "agent_finished",
  "agent_errored",
  "agent_needs_permission",
  "agent_closed",
]);

function isTurnBoundaryTimelineItem(item: AgentTimelineItem): boolean {
  if (item.type === "user_message" || item.type === "provider_switch") {
    return true;
  }
  if (item.type === "tool_call") {
    if ((item as { agentMessage?: unknown }).agentMessage) {
      return true;
    }
    if (!item.mcp) {
      const rawLower = item.name.trim().toLowerCase();
      if (
        TURN_TRIGGER_TOOL_NAMES.has(rawLower) ||
        TURN_TRIGGER_TOOL_NAMES.has(normalizeToolName(item.name))
      ) {
        return true;
      }
    }
  }
  return false;
}

function resolveProgressSourceForProvider(
  source: ProgressSource,
  provider: string | null | undefined,
): ProgressSource {
  if (source === "paseo_todo" && isAntigravityProvider(provider)) {
    return "antigravity_steps";
  }
  return source;
}

function resolveEffectiveAgentStatus(agent: PaseoAgent): PaseoAgent["status"] {
  if (agent.status === "idle" && agent.nextTurnPending === true) {
    return "running";
  }
  return agent.status;
}

const ANTIGRAVITY_PROVIDER_RE = /antigravity|\bagy\b|(?:^|[_/-])agy(?:$|[_/-])/i;

function isAntigravityProvider(provider: string | null | undefined): boolean {
  return typeof provider === "string" && ANTIGRAVITY_PROVIDER_RE.test(provider);
}

function tryResolveHostId(client: PluginClientContext): string | null {
  try {
    const serverId = client.paseo.agents.ref("_host_probe_").address?.serverId;
    if (typeof serverId === "string" && serverId.trim()) {
      return serverId.trim();
    }
  } catch {
    // Host server info may not be available yet; fallback to component host.id or default key.
  }
  return null;
}

function areStepsTerminal(stats: StepSummaryStats): boolean {
  return stats.total > 0 && stats.inProgress === 0 && stats.pending === 0;
}

function sameTrackedStep(a: TrackedStep, b: TrackedStep): boolean {
  return (
    a.id === b.id &&
    a.callId === b.callId &&
    a.title === b.title &&
    a.activeLabel === b.activeLabel &&
    a.status === b.status &&
    a.startedAtMs === b.startedAtMs &&
    a.completedAtMs === b.completedAtMs
  );
}

function sameTrackedSteps(a: readonly TrackedStep[], b: readonly TrackedStep[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (!sameTrackedStep(a[i], b[i])) return false;
  }
  return true;
}

/**
 * Unified turn elapsed duration across Pill and Popover:
 * prefers turnStartedAtMs -> turnEndedAtMs, falling back to stepsStartedAtMs so
 * elapsed time never jumps backward when a turn finishes.
 */
export function getTurnElapsedMs(snap: AgentProgressSnapshot, nowMs: number): number {
  if (snap.turnStartedAtMs !== null) {
    const end = snap.isRunning ? nowMs : snap.turnEndedAtMs ?? snap.lastUpdatedAtMs;
    return Math.max(0, end - snap.turnStartedAtMs);
  }
  if (snap.stepsStartedAtMs !== null) {
    const end = snap.isRunning
      ? nowMs
      : snap.stepsEndedAtMs ?? snap.turnEndedAtMs ?? snap.lastUpdatedAtMs;
    return Math.max(0, end - snap.stepsStartedAtMs);
  }
  return 0;
}

function minNonNull(a: number | null, b: number | null): number | null {
  if (a === null) return b;
  if (b === null) return a;
  return Math.min(a, b);
}

function mergeHydratedAndLiveActions(
  hydrated: readonly TrackedActivity[],
  live: readonly TrackedActivity[],
): TrackedActivity[] {
  if (live.length === 0) return [...hydrated];
  if (hydrated.length === 0) return [...live];
  const liveById = new Map<string, TrackedActivity>();
  for (const act of live) {
    liveById.set(act.callId, act);
  }
  const merged: TrackedActivity[] = [];
  const seen = new Set<string>();
  for (const act of hydrated) {
    const newer = liveById.get(act.callId);
    if (newer) {
      merged.push({
        ...newer,
        startedAtMs: Math.min(act.startedAtMs, newer.startedAtMs),
      });
    } else {
      merged.push(act);
    }
    seen.add(act.callId);
  }
  for (const act of live) {
    if (!seen.has(act.callId)) {
      merged.push(act);
      seen.add(act.callId);
    }
  }
  return merged.length > MAX_RECENT_ACTIONS
    ? merged.slice(-MAX_RECENT_ACTIONS)
    : merged;
}

export class WorkProgressStore {
  private readonly client: PluginClientContext;
  private readonly states = new Map<string, InternalAgentState>();
  private readonly workspaceAgents = new Map<string, Set<string>>();
  private readonly pendingFetches = new Set<string>();
  private readonly archivedAgentIds = new Set<string>();
  private readonly cachedProgressMap: Map<string, CachedAgentProgressEntry>;
  private readonly pendingMilestoneSeeds = new Map<
    string,
    { data: ProgressMilestoneData; timestampMs: number; score: number }
  >();
  private persistCacheTimer: ReturnType<typeof setTimeout> | null = null;
  private persistCacheDirty = false;
  private readonly foregroundHydrateTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly activeForegroundAgentIds = new Set<string>();
  private readonly lastStatusRefreshAt = new Map<string, number>();
  private readonly hydrateQueue: Array<{
    state: InternalAgentState;
    attempt: number;
    explicitOpen: boolean;
  }> = [];
  private readonly hydrateQueued = new Set<string>();
  private readonly agentListeners = new Map<string, Set<() => void>>();
  private readonly agentChangeListeners = new Set<(agentId: string) => void>();
  private readonly runningTickListeners = new Set<
    (runningAgentIds: readonly string[], nowMs: number) => void
  >();
  private readonly workspaceListeners = new Map<string, Set<() => void>>();
  private readonly settingsListeners = new Set<() => void>();
  private readonly mountedTodoSigCounts = new Map<string, number>();

  private settings: WorkProgressSettingsValues;
  private lastCachedSettingsJson: string | null;
  private hostId: string | null;
  private hasLiveUpdate = false;
  private hasInitialAgentList = false;
  private agentListSub: OwnedAgentListSubscription | null = null;
  private agentListObserverUnsub: (() => void) | null = null;
  private agentUpdateUnsub: (() => void) | null = null;
  private visibilityUnsub: (() => void) | null = null;
  private documentHidden = false;
  private tickTimer: ReturnType<typeof setInterval> | null = null;
  private activeHydrates = 0;
  private started = false;
  private disposed = false;

  constructor(client: PluginClientContext) {
    this.client = client;
    const cached = readCachedWorkProgressSettings();
    this.settings = cached ?? DEFAULT_WORK_PROGRESS_SETTINGS;
    this.lastCachedSettingsJson = cached ? JSON.stringify(cached) : null;
    this.hostId = tryResolveHostId(client);
    this.cachedProgressMap = readCachedAgentProgressMap(this.hostId);
  }

  setHostId(hostId: string | null | undefined): void {
    if (this.disposed) return;
    const normalized = typeof hostId === "string" ? hostId.trim() : "";
    if (!normalized || this.hostId === normalized) return;
    if (this.hostId !== null) return;
    this.hostId = normalized;

    const hostCache = readCachedAgentProgressMap(normalized);
    const preserved = new Map<string, CachedAgentProgressEntry>();
    for (const [id, entry] of this.cachedProgressMap.entries()) {
      if (this.states.has(id)) {
        preserved.set(id, entry);
      }
    }
    this.cachedProgressMap.clear();
    for (const [id, entry] of hostCache.entries()) {
      this.cachedProgressMap.set(id, entry);
    }
    for (const [id, entry] of preserved.entries()) {
      const existing = this.cachedProgressMap.get(id);
      if (!existing || entry.savedAtMs >= existing.savedAtMs) {
        this.cachedProgressMap.set(id, entry);
      }
    }
    for (const [id, state] of this.states.entries()) {
      if (state.hydrated || isAgentActiveStatus(state.agentStatus) || state.steps.length > 0) {
        continue;
      }
      const cached = this.cachedProgressMap.get(id);
      if (cached && cached.steps.length > 0) {
        state.source = cached.source;
        state.steps = cached.steps.map((s) => ({ ...s }));
        state.planNote = cached.planNote;
        state.turnStartedAtMs = cached.turnStartedAtMs;
        state.turnEndedAtMs = cached.turnEndedAtMs;
        state.stepsStartedAtMs = cached.stepsStartedAtMs;
        state.stepsEndedAtMs = cached.stepsEndedAtMs;
        state.lastTurnOutcome =
          state.agentStatus === "error" ? "failed" : cached.lastTurnOutcome;
        state.cachedAgentUpdatedAtMs = cached.cachedAgentUpdatedAtMs ?? null;
        state.seededFromCache = true;
        this.rebuildSnapshot(state);
        this.emitAgent(state);
      }
    }
  }

  getSettings(): WorkProgressSettingsValues {
    return this.settings;
  }

  getAppLocale(): string {
    return this.client.i18n.locale;
  }

  getLocale() {
    return resolveLocale(this.settings.language, this.client.i18n.locale);
  }

  hydrateFromSettings(next: WorkProgressSettingsValues): void {
    if (this.disposed || this.hasLiveUpdate) return;
    this.applySettings(next);
  }

  updateSettings(next: WorkProgressSettingsValues): void {
    if (this.disposed) return;
    this.hasLiveUpdate = true;
    this.applySettings(next);
  }

  private applySettings(next: WorkProgressSettingsValues): void {
    const prev = this.settings;
    if (
      prev.timelineMode === next.timelineMode &&
      prev.showWhenIdle === next.showWhenIdle &&
      prev.showWithoutSteps === next.showWithoutSteps &&
      prev.showSidebarBadge === next.showSidebarBadge &&
      prev.showChatFooter === next.showChatFooter &&
      prev.hideNativeTaskPill === next.hideNativeTaskPill &&
      prev.injectGuidance === next.injectGuidance &&
      prev.forceChineseSteps === next.forceChineseSteps &&
      prev.language === next.language
    ) {
      return;
    }

    const prevLocale = this.getLocale();
    this.settings = next;
    const serialized = JSON.stringify(next);
    if (serialized !== this.lastCachedSettingsJson) {
      this.lastCachedSettingsJson = serialized;
      writeCachedWorkProgressSettings(next);
    }
    const nextLocale = this.getLocale();
    const localeChanged = prevLocale !== nextLocale;
    const pillVisibilityChanged =
      prev.showWhenIdle !== next.showWhenIdle ||
      prev.showWithoutSteps !== next.showWithoutSteps;

    for (const listener of this.settingsListeners) {
      listener();
    }

    if (!localeChanged && !pillVisibilityChanged) {
      return;
    }

    const dirtyWorkspaces = new Set<string>();
    for (const state of this.states.values()) {
      if (localeChanged) {
        this.rebuildSnapshot(state);
        const listeners = this.agentListeners.get(state.agentId);
        if (listeners) {
          for (const listener of listeners) {
            listener();
          }
        }
        if (state.workspaceId) {
          dirtyWorkspaces.add(state.workspaceId);
        }
      }
      for (const listener of this.agentChangeListeners) {
        listener(state.agentId);
      }
    }

    for (const workspaceId of dirtyWorkspaces) {
      this.emitWorkspace(workspaceId);
    }
  }

  subscribeSettings(listener: () => void): () => void {
    this.settingsListeners.add(listener);
    return () => {
      this.settingsListeners.delete(listener);
    };
  }

  registerMountedTodoSignature(signature: string): () => void {
    if (!signature) return () => {};
    this.mountedTodoSigCounts.set(signature, (this.mountedTodoSigCounts.get(signature) ?? 0) + 1);
    let released = false;
    return () => {
      if (released) return;
      released = true;
      const prev = this.mountedTodoSigCounts.get(signature) ?? 0;
      if (prev <= 1) {
        this.mountedTodoSigCounts.delete(signature);
      } else {
        this.mountedTodoSigCounts.set(signature, prev - 1);
      }
    };
  }

  hasMountedTodoSignature(signature: string): boolean {
    return (this.mountedTodoSigCounts.get(signature) ?? 0) > 0;
  }

  subscribeAgentChanges(listener: (agentId: string) => void): () => void {
    this.agentChangeListeners.add(listener);
    return () => {
      this.agentChangeListeners.delete(listener);
    };
  }

  subscribeRunningTick(
    listener: (runningAgentIds: readonly string[], nowMs: number) => void,
  ): () => void {
    this.runningTickListeners.add(listener);
    this.syncTicker();
    return () => {
      this.runningTickListeners.delete(listener);
      this.syncTicker();
    };
  }

  subscribeAgent(agentId: string, listener: () => void): () => void {
    let set = this.agentListeners.get(agentId);
    if (!set) {
      set = new Set();
      this.agentListeners.set(agentId, set);
    }
    set.add(listener);
    return () => {
      set?.delete(listener);
      if (set && set.size === 0) {
        this.agentListeners.delete(agentId);
      }
    };
  }

  subscribeWorkspace(workspaceId: string, listener: () => void): () => void {
    let set = this.workspaceListeners.get(workspaceId);
    if (!set) {
      set = new Set();
      this.workspaceListeners.set(workspaceId, set);
    }
    set.add(listener);
    return () => {
      set?.delete(listener);
      if (set && set.size === 0) {
        this.workspaceListeners.delete(workspaceId);
      }
    };
  }

  getAgentSnapshot(agentId: string): AgentProgressSnapshot | null {
    return this.states.get(agentId)?.snapshot ?? null;
  }

  getAllAgentSnapshots(): AgentProgressSnapshot[] {
    const result: AgentProgressSnapshot[] = [];
    for (const state of this.states.values()) {
      result.push(state.snapshot);
    }
    return result;
  }

  getWorkspaceAgentCount(workspaceId: string): number {
    return this.workspaceAgents.get(workspaceId)?.size ?? 0;
  }

  getWorkspaceBestSnapshot(workspaceId: string): AgentProgressSnapshot | null {
    const agentIds = this.workspaceAgents.get(workspaceId);
    if (!agentIds || agentIds.size === 0) return null;

    let bestRunning: AgentProgressSnapshot | null = null;
    let bestWaiting: AgentProgressSnapshot | null = null;
    let bestRecentWithWork: AgentProgressSnapshot | null = null;

    for (const agentId of agentIds) {
      const state = this.states.get(agentId);
      if (!state) continue;
      const snap = state.snapshot;
      if (snap.isRunning) {
        if (!bestRunning || snap.lastUpdatedAtMs > bestRunning.lastUpdatedAtMs) {
          bestRunning = snap;
        }
      } else if (snap.isWaitingBackground) {
        if (!bestWaiting || snap.lastUpdatedAtMs > bestWaiting.lastUpdatedAtMs) {
          bestWaiting = snap;
        }
      } else if (snap.steps.length > 0 || snap.recentActions.length > 0) {
        if (
          !bestRecentWithWork ||
          snap.lastUpdatedAtMs > bestRecentWithWork.lastUpdatedAtMs
        ) {
          bestRecentWithWork = snap;
        }
      }
    }

    return bestRunning ?? bestWaiting ?? bestRecentWithWork;
  }

  async start(): Promise<void> {
    if (this.started || this.disposed) return;
    this.started = true;

    this.documentHidden = isWebDocumentHidden();
    this.visibilityUnsub = subscribeWebVisibilityChange((hidden) => {
      this.documentHidden = hidden;
      this.syncTicker();
      if (!hidden && !this.disposed) {
        this.emitRunningTickNow();
      }
    });

    this.agentUpdateUnsub = this.client.paseo.agents.subscribe((update) => {
      this.handleAgentUpdate(update);
    });

    try {
      const result = await this.client.paseo.agents.list({
        scope: "active",
        includeBackground: false,
        sort: [{ key: "updated_at", direction: "desc" }],
        page: { limit: 100 },
        subscribe: {},
      });
      if (this.disposed) {
        void Promise.resolve(result.subscription?.release()).catch(() => {});
        return;
      }
      this.setHostId(tryResolveHostId(this.client));
      this.agentListSub = result.subscription ?? null;
      if (this.agentListSub) {
        let syncedFromSub = false;
        this.agentListObserverUnsub = this.agentListSub.subscribe({
          snapshot: (snap) => {
            syncedFromSub = true;
            this.hasInitialAgentList = true;
            this.syncAgentList(snap);
          },
          update: () => {},
        });
        if (!syncedFromSub) {
          this.hasInitialAgentList = true;
          this.syncAgentList(result);
        }
      } else {
        this.hasInitialAgentList = true;
        this.syncAgentList(result);
      }
    } catch {
      // Keep running even if initial list fails; agent updates and lazy ensureTracked will recover.
    }
  }

  ensureTracked(
    agentId: string,
    options?: { explicitOpen?: boolean; hydrateIdle?: boolean },
  ): void {
    if (this.disposed) return;
    const explicitOpen = options?.explicitOpen === true;
    const hydrateIdle = options?.hydrateIdle === true;
    const existing = this.states.get(agentId);
    if (existing) {
      existing.lastTouchedAtMs = Date.now();
      const isActive = isAgentActiveStatus(existing.agentStatus);
      if (
        !existing.hydrated &&
        !existing.hydrating &&
        (explicitOpen || hydrateIdle || isActive)
      ) {
        this.requestHydrate(existing, { forceRehydrate: false, explicitOpen });
      }
      if (isActive) {
        this.ensureSubscribed(existing);
        // Self-heal if an active->idle transition was missed while disconnected or paused,
        // with a 25s per-agent cooldown so long silent runs never hammer `ref.refresh()`.
        const nowMs = Date.now();
        const lastRefreshMs = this.lastStatusRefreshAt.get(agentId) ?? 0;
        if (
          nowMs - existing.lastUpdatedAtMs > 25_000 &&
          nowMs - lastRefreshMs > 25_000 &&
          !this.pendingFetches.has(agentId)
        ) {
          void this.refreshAgentStatus(agentId);
        }
      }
      return;
    }

    if (this.pendingFetches.has(agentId) || this.archivedAgentIds.has(agentId)) return;
    void this.fetchAndTrackAgent(agentId, explicitOpen, hydrateIdle);
  }

  /**
   * Explicitly hydrate an agent's timeline on user demand (e.g. opening its progress popover).
   */
  hydrateOnDemand(agentId: string): void {
    this.ensureTracked(agentId, { explicitOpen: true });
  }

  /**
   * Hydrate the single agent tab currently opened/focused by the user in the foreground
   * (debounced so rapid sidebar switching only reads the session the user stops on).
   * Respects the Antigravity Safety Guard: idle Antigravity sessions are NOT automatically
   * refetched here (they rely on localStorage cache + `seedFromMilestone` until explicit open).
   */
  scheduleForegroundHydrate(
    agentId: string,
    _priority: "focused" | "mounted" = "mounted",
  ): void {
    if (this.disposed || !agentId || this.archivedAgentIds.has(agentId)) return;

    // Track up to 16 active foreground panes independently so split-pane tabs never cancel
    // or evict each other's hydration timers.
    if (this.activeForegroundAgentIds.has(agentId)) {
      this.activeForegroundAgentIds.delete(agentId);
    } else if (this.activeForegroundAgentIds.size >= 16) {
      const oldest = this.activeForegroundAgentIds.values().next().value;
      if (oldest !== undefined) this.activeForegroundAgentIds.delete(oldest);
    }
    this.activeForegroundAgentIds.add(agentId);

    const existing = this.states.get(agentId);
    if (existing) {
      if (existing.hydrated || existing.hydrating) return;
      if (isAgentActiveStatus(existing.agentStatus)) {
        this.ensureTracked(agentId);
        return;
      }
      if (isAntigravityProvider(existing.provider)) {
        return;
      }
      // If restored from localStorage with exact timings for the same updatedAt, skip refetch.
      const cachedEndMs = Math.max(existing.turnEndedAtMs ?? 0, existing.stepsEndedAtMs ?? 0);
      const cachedFreshMs = Math.max(existing.cachedAgentUpdatedAtMs ?? 0, cachedEndMs);
      if (
        existing.seededFromCache &&
        existing.steps.length > 0 &&
        (existing.turnStartedAtMs !== null || existing.stepsStartedAtMs !== null) &&
        cachedFreshMs > 0 &&
        existing.lastUpdatedAtMs <= cachedFreshMs + 5_000
      ) {
        return;
      }
    }

    if (this.foregroundHydrateTimers.has(agentId)) {
      return;
    }
    if (this.foregroundHydrateTimers.size >= 16) {
      const oldestEntry = this.foregroundHydrateTimers.entries().next().value;
      if (oldestEntry) {
        clearTimeout(oldestEntry[1]);
        this.foregroundHydrateTimers.delete(oldestEntry[0]);
      }
    }

    // If initial `agents.list()` has not populated yet, wait slightly longer so provider metadata
    // arrives first and idle Antigravity sessions skip unnecessary `ref.refresh()` calls.
    const delayMs =
      !existing && !this.hasInitialAgentList
        ? Math.max(FOREGROUND_HYDRATE_DEBOUNCE_MS, 320)
        : FOREGROUND_HYDRATE_DEBOUNCE_MS;

    const timer = setTimeout(() => {
      this.foregroundHydrateTimers.delete(agentId);
      if (this.disposed || this.archivedAgentIds.has(agentId)) return;
      const latest = this.states.get(agentId);
      if (
        latest &&
        !isAgentActiveStatus(latest.agentStatus) &&
        isAntigravityProvider(latest.provider)
      ) {
        return;
      }
      this.ensureTracked(agentId, { hydrateIdle: true });
    }, delayMs);
    this.foregroundHydrateTimers.set(agentId, timer);
  }

  untrackForegroundAgent(agentId: string): void {
    if (!agentId) return;
    this.activeForegroundAgentIds.delete(agentId);
    const pendingTimer = this.foregroundHydrateTimers.get(agentId);
    if (pendingTimer !== undefined) {
      clearTimeout(pendingTimer);
      this.foregroundHydrateTimers.delete(agentId);
    }
  }

  /**
   * Purely local fallback recovery for idle/historical sessions after reload or restart:
   * consumes the milestone data already rendered by Paseo in the active timeline without
   * triggering any background `timeline.refetch()` call (fully honoring Antigravity Safety Guard).
   */
  seedFromMilestone(
    agentId: string,
    data: ProgressMilestoneData,
    timestamp?: Date | number | string | null,
  ): void {
    if (this.disposed || !agentId) return;
    const rawTs =
      timestamp instanceof Date
        ? timestamp.getTime()
        : typeof timestamp === "number"
          ? timestamp
          : typeof timestamp === "string"
            ? Date.parse(timestamp)
            : NaN;
    const timestampMs = Number.isFinite(rawTs) && rawTs > 0 ? rawTs : 0;

    const existing = this.states.get(agentId);
    if (!existing) {
      if (!data.deltaAction && data.steps.length > 0) {
        const stats = computeStepStats(data.steps);
        const score = (stats.done + stats.skipped + stats.failed) * 100 + stats.total;
        const prev = this.pendingMilestoneSeeds.get(agentId);
        if (
          !prev ||
          timestampMs > prev.timestampMs ||
          (timestampMs === prev.timestampMs && score >= prev.score)
        ) {
          if (this.pendingMilestoneSeeds.has(agentId)) {
            this.pendingMilestoneSeeds.delete(agentId);
          } else if (this.pendingMilestoneSeeds.size >= MAX_PENDING_MILESTONE_SEEDS) {
            const oldest = this.pendingMilestoneSeeds.keys().next().value;
            if (oldest !== undefined) this.pendingMilestoneSeeds.delete(oldest);
          }
          this.pendingMilestoneSeeds.set(agentId, { data, timestampMs, score });
        }
      }
      this.ensureTracked(agentId);
      return;
    }

    if (this.applyMilestoneSeedToState(existing, data, timestampMs)) {
      this.rebuildSnapshot(existing);
      this.emitAgent(existing);
      this.recordCachedProgress(existing);
    }
    this.ensureTracked(agentId);
  }

  private applyMilestoneSeedToState(
    state: InternalAgentState,
    data: ProgressMilestoneData,
    timestampMs: number,
  ): boolean {
    if (state.hydrated || isAgentActiveStatus(state.agentStatus)) return false;

    if (!data.deltaAction && data.steps.length > 0) {
      // Preserve a richer persisted snapshot (with exact per-step timings) unless this
      // rendered milestone comes from a strictly newer turn/timestamp.
      if (state.seededFromCache && state.steps.length > 0 && state.seededMilestoneTsMs === null) {
        const cachedEndMs = state.stepsEndedAtMs ?? state.turnEndedAtMs ?? 0;
        if (cachedEndMs > 0 && (timestampMs === 0 || timestampMs <= cachedEndMs)) {
          return false;
        }
      }

      const stats = computeStepStats(data.steps);
      const score = (stats.done + stats.skipped + stats.failed) * 100 + stats.total;
      const prevTs = state.seededMilestoneTsMs ?? -1;
      if (
        state.seededHasReplace &&
        (timestampMs < prevTs || (timestampMs === prevTs && score < state.seededMilestoneScore))
      ) {
        return false;
      }

      const nextSteps: TrackedStep[] = data.steps.map((step) => ({
        id: step.id,
        callId: data.callId,
        title: step.title,
        ...(step.activeLabel ? { activeLabel: step.activeLabel } : {}),
        status:
          state.agentStatus === "error" && step.status === "in_progress" ? "failed" : step.status,
      }));
      const resolvedSource = resolveProgressSourceForProvider(data.source, state.provider);
      const unchanged =
        state.source === resolvedSource &&
        state.planNote === (data.note ?? null) &&
        sameTrackedSteps(state.steps, nextSteps);
      state.seededMilestoneTsMs = timestampMs;
      state.seededMilestoneScore = score;
      state.seededHasReplace = true;
      if (unchanged) return false;

      state.seededFromCache = false;
      state.cachedAgentUpdatedAtMs = null;
      state.source = resolvedSource;
      state.steps = nextSteps;
      state.planNote = data.note ?? null;
      state.turnStartedAtMs = null;
      state.turnEndedAtMs = null;
      state.stepsStartedAtMs = null;
      state.stepsEndedAtMs = timestampMs > 0 ? timestampMs : null;
      if (state.agentStatus === "error") {
        state.lastTurnOutcome = "failed";
      } else if (stats.allDone || stats.allSkipped) {
        state.lastTurnOutcome = "completed";
      }
      if (timestampMs > state.lastUpdatedAtMs) {
        state.lastUpdatedAtMs = timestampMs;
      }
      return true;
    }

    if (data.deltaAction && !state.seededHasReplace && !state.seededFromCache) {
      if (data.deltaAction.kind === "create" && data.steps.length > 0) {
        const incoming = data.steps[0];
        const existingIdx = state.steps.findIndex(
          (s) => s.id === incoming.id || (s.callId !== undefined && s.callId === data.callId),
        );
        if (existingIdx >= 0) {
          const prev = state.steps[existingIdx];
          const nextStep: TrackedStep = {
            ...prev,
            id: incoming.id,
            callId: data.callId,
            title: incoming.title,
            ...(incoming.activeLabel ? { activeLabel: incoming.activeLabel } : {}),
            status: incoming.status,
          };
          if (sameTrackedStep(prev, nextStep)) return false;
          const nextSteps = [...state.steps];
          nextSteps[existingIdx] = nextStep;
          state.steps = nextSteps;
        } else {
          state.source = data.source;
          state.steps = [
            ...state.steps,
            {
              id: incoming.id,
              callId: data.callId,
              title: incoming.title,
              ...(incoming.activeLabel ? { activeLabel: incoming.activeLabel } : {}),
              status: incoming.status,
            },
          ];
        }
        if (timestampMs > state.lastUpdatedAtMs) {
          state.lastUpdatedAtMs = timestampMs;
        }
        return true;
      }
      if (data.deltaAction.kind === "update") {
        const targetId = data.deltaAction.taskId;
        const rawTitle = data.deltaAction.title;
        const isPlaceholderTitle = Boolean(targetId && rawTitle === `#${targetId}`);
        const renamedTitle = !isPlaceholderTitle && rawTitle ? rawTitle : undefined;
        const nextStatus = data.deltaAction.status;
        if (!renamedTitle && !nextStatus) return false;

        let updated = false;
        const matchById = Boolean(targetId && state.steps.some((s) => s.id === targetId));
        const nextSteps = state.steps.map((s) => {
          const matched = matchById
            ? s.id === targetId
            : s.title === rawTitle || `#${s.id}` === rawTitle;
          if (!matched) return s;
          const resolvedTitle = matchById && renamedTitle ? renamedTitle : s.title;
          const resolvedStatus = nextStatus ?? s.status;
          if (s.title !== resolvedTitle || s.status !== resolvedStatus) {
            updated = true;
            return { ...s, title: resolvedTitle, status: resolvedStatus };
          }
          return s;
        });
        if (updated) {
          state.steps = nextSteps;
          if (timestampMs > state.lastUpdatedAtMs) {
            state.lastUpdatedAtMs = timestampMs;
          }
          return true;
        }
      }
      if (data.deltaAction.kind === "delete") {
        const targetId = data.deltaAction.taskId;
        const rawTitle = data.deltaAction.title;
        const matchById = Boolean(targetId && state.steps.some((s) => s.id === targetId));
        const nextSteps = state.steps.filter((s) =>
          matchById ? s.id !== targetId : s.title !== rawTitle && `#${s.id}` !== rawTitle,
        );
        if (nextSteps.length !== state.steps.length) {
          state.steps = nextSteps;
          if (timestampMs > state.lastUpdatedAtMs) {
            state.lastUpdatedAtMs = timestampMs;
          }
          return true;
        }
      }
    }

    return false;
  }

  private recordCachedProgress(
    state: InternalAgentState,
    options?: { preserveOnPureFollowUp?: boolean },
  ): void {
    if (this.disposed || isAgentActiveStatus(state.agentStatus)) return;
    if (state.steps.length === 0 || !state.source) {
      if (
        options?.preserveOnPureFollowUp &&
        !state.hadToolCall &&
        state.recentActions.length === 0 &&
        state.lastTurnOutcome !== "failed"
      ) {
        const prev = this.cachedProgressMap.get(state.agentId);
        if (prev && prev.steps.length > 0) {
          const bumpedUpdatedAtMs = Math.max(
            prev.cachedAgentUpdatedAtMs ?? 0,
            state.lastUpdatedAtMs,
            state.turnEndedAtMs ?? 0,
          );
          const refreshed: CachedAgentProgressEntry = {
            ...prev,
            cachedAgentUpdatedAtMs:
              bumpedUpdatedAtMs > 0 ? bumpedUpdatedAtMs : prev.cachedAgentUpdatedAtMs,
            savedAtMs: Date.now(),
          };
          this.cachedProgressMap.delete(state.agentId);
          this.cachedProgressMap.set(state.agentId, refreshed);
          this.schedulePersistCachedProgress();
          return;
        }
      }
      if (this.cachedProgressMap.delete(state.agentId)) {
        this.schedulePersistCachedProgress();
      }
      return;
    }
    const hasConfirmedTiming =
      state.hydrated ||
      state.cachedAgentUpdatedAtMs !== null ||
      state.turnStartedAtMs !== null ||
      state.stepsStartedAtMs !== null;
    const confirmedUpdatedAtMs = hasConfirmedTiming
      ? Math.max(
          state.cachedAgentUpdatedAtMs ?? 0,
          state.lastUpdatedAtMs,
          state.turnEndedAtMs ?? 0,
          state.stepsEndedAtMs ?? 0,
        )
      : 0;
    const cachedAgentUpdatedAtMs = confirmedUpdatedAtMs > 0 ? confirmedUpdatedAtMs : null;
    if (cachedAgentUpdatedAtMs !== null) {
      state.cachedAgentUpdatedAtMs = cachedAgentUpdatedAtMs;
    }
    const entry: CachedAgentProgressEntry = {
      source: state.source,
      steps: state.steps.slice(0, 24).map((s) => ({
        id: s.id,
        title: s.title,
        ...(s.activeLabel ? { activeLabel: s.activeLabel } : {}),
        status: s.status,
        ...(s.startedAtMs !== undefined ? { startedAtMs: s.startedAtMs } : {}),
        ...(s.completedAtMs !== undefined ? { completedAtMs: s.completedAtMs } : {}),
      })),
      planNote: state.planNote,
      turnStartedAtMs: state.turnStartedAtMs,
      turnEndedAtMs: state.turnEndedAtMs,
      stepsStartedAtMs: state.stepsStartedAtMs,
      stepsEndedAtMs: state.stepsEndedAtMs,
      lastTurnOutcome: state.lastTurnOutcome,
      ...(cachedAgentUpdatedAtMs !== null ? { cachedAgentUpdatedAtMs } : {}),
      savedAtMs: Date.now(),
    };
    if (this.cachedProgressMap.has(state.agentId)) {
      this.cachedProgressMap.delete(state.agentId);
    }
    while (this.cachedProgressMap.size >= MAX_CACHED_PROGRESS_ENTRIES) {
      let oldestKey: string | undefined;
      let oldestSavedAt = Number.POSITIVE_INFINITY;
      for (const [key, cached] of this.cachedProgressMap.entries()) {
        if (cached.savedAtMs < oldestSavedAt) {
          oldestSavedAt = cached.savedAtMs;
          oldestKey = key;
        }
      }
      if (oldestKey === undefined) break;
      this.cachedProgressMap.delete(oldestKey);
    }
    this.cachedProgressMap.set(state.agentId, entry);
    this.schedulePersistCachedProgress();
  }

  private schedulePersistCachedProgress(): void {
    if (this.disposed) return;
    this.persistCacheDirty = true;
    if (this.persistCacheTimer !== null) return;
    this.persistCacheTimer = setTimeout(() => {
      this.persistCacheTimer = null;
      this.flushCachedProgress();
    }, PROGRESS_CACHE_PERSIST_DELAY_MS);
  }

  private flushCachedProgress(): void {
    if (!this.persistCacheDirty) return;
    this.persistCacheDirty = false;
    if (!this.hostId) {
      const detected = tryResolveHostId(this.client);
      if (detected) {
        this.hostId = detected;
      }
    }
    writeCachedAgentProgressMap(this.cachedProgressMap, this.hostId);
  }

  private async refreshAgentStatus(agentId: string): Promise<void> {
    if (this.disposed || this.pendingFetches.has(agentId)) return;
    if (this.lastStatusRefreshAt.size >= MAX_TRACKED_STATES) {
      const oldest = this.lastStatusRefreshAt.keys().next().value;
      if (oldest !== undefined) this.lastStatusRefreshAt.delete(oldest);
    }
    this.lastStatusRefreshAt.set(agentId, Date.now());
    this.pendingFetches.add(agentId);
    try {
      const refreshed = await this.client.paseo.agents.ref(agentId).refresh();
      if (this.disposed || !refreshed?.agent) return;
      const existing = this.states.get(agentId);
      if (!existing) return;
      if (
        existing.agentStatus !== resolveEffectiveAgentStatus(refreshed.agent) ||
        existing.waitingCount !== extractWaitingCount(refreshed.agent) ||
        existing.heartbeatCount !== extractHeartbeatCount(refreshed.agent)
      ) {
        this.handleAgentUpdate({ kind: "upsert", agent: refreshed.agent });
      }
    } catch {
      // Ignore transient daemon refresh failures.
    } finally {
      this.pendingFetches.delete(agentId);
    }
  }

  dispose(): void {
    for (const timer of this.foregroundHydrateTimers.values()) {
      clearTimeout(timer);
    }
    this.foregroundHydrateTimers.clear();
    this.activeForegroundAgentIds.clear();
    this.lastStatusRefreshAt.clear();
    if (this.persistCacheTimer !== null) {
      clearTimeout(this.persistCacheTimer);
      this.persistCacheTimer = null;
    }
    this.flushCachedProgress();
    this.disposed = true;
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
    this.visibilityUnsub?.();
    this.visibilityUnsub = null;
    this.agentUpdateUnsub?.();
    this.agentUpdateUnsub = null;
    this.agentListObserverUnsub?.();
    this.agentListObserverUnsub = null;
    void Promise.resolve(this.agentListSub?.release()).catch(() => {});
    this.agentListSub = null;
    for (const state of this.states.values()) {
      this.detachTimeline(state);
    }
    this.states.clear();
    this.workspaceAgents.clear();
    this.archivedAgentIds.clear();
    this.pendingMilestoneSeeds.clear();
    this.cachedProgressMap.clear();
    this.hydrateQueue.length = 0;
    this.hydrateQueued.clear();
    this.pendingFetches.clear();
    this.agentListeners.clear();
    this.agentChangeListeners.clear();
    this.runningTickListeners.clear();
    this.workspaceListeners.clear();
    this.settingsListeners.clear();
    this.mountedTodoSigCounts.clear();
  }

  private handleActiveToIdleTransition(
    state: InternalAgentState,
    status: PaseoAgent["status"],
  ): void {
    const now = Date.now();
    if (status === "error") {
      this.cancelFinalizeFallback(state);
      this.finalizeRunningState(state, now, "failed");
    } else if (!state.timelineSub) {
      // Without an active timeline stream we won't receive turn_completed/turn_canceled.
      this.finalizeRunningState(state, now, "completed");
    } else {
      // Freeze running actions immediately, and give turn_completed/turn_canceled a brief window
      // so canceled turns are never mistakenly auto-promoted to "done".
      this.freezeRunningActivities(state, now);
      this.scheduleFinalizeFallback(state);
    }
    this.rebuildSnapshot(state);
    this.emitAgent(state);
    this.scheduleIdleRelease(state);
  }

  private syncAgentList(result: PaseoAgentListResult): void {
    if (this.disposed) return;
    const now = Date.now();
    const toHydrate: InternalAgentState[] = [];
    const seenIds = new Set<string>();

    for (const entry of result.entries) {
      const agent = entry.agent;
      if (agent.background || agent.archivedAt) {
        this.markArchivedAgent(agent.id);
        continue;
      }
      this.archivedAgentIds.delete(agent.id);
      seenIds.add(agent.id);
      const prevStatus = this.states.get(agent.id)?.agentStatus;
      const state = this.upsertAgentFromSnapshot(agent);
      state.lastTouchedAtMs = now;
      const effectiveStatus = resolveEffectiveAgentStatus(agent);
      if (isAgentActiveStatus(effectiveStatus)) {
        this.ensureSubscribed(state);
        if (!state.hydrated) {
          toHydrate.push(state);
        }
      } else if (prevStatus && isAgentActiveStatus(prevStatus)) {
        this.handleActiveToIdleTransition(state, effectiveStatus);
      }
    }

    if (!result.pageInfo.hasMore) {
      for (const [agentId, state] of [...this.states.entries()]) {
        if (!seenIds.has(agentId) && !this.activeForegroundAgentIds.has(agentId)) {
          this.removeState(agentId, state);
          this.emitAgentById(agentId, state.workspaceId);
        }
      }
    } else {
      // When the daemon paginates active agents, evict unseen idle states once their TTL expires.
      for (const [agentId, state] of [...this.states.entries()]) {
        if (
          !seenIds.has(agentId) &&
          !isAgentActiveStatus(state.agentStatus) &&
          !this.agentListeners.has(agentId) &&
          now - state.lastTouchedAtMs > STALE_IDLE_STATE_TTL_MS
        ) {
          this.removeState(agentId, state);
          this.emitAgentById(agentId, state.workspaceId);
        }
      }
    }

    this.pruneIdleStatesIfNeeded();
    this.syncTicker();
    this.hydrateBatch(toHydrate);
  }

  private indexWorkspaceAgent(workspaceId: string | null, agentId: string): void {
    if (!workspaceId) return;
    let set = this.workspaceAgents.get(workspaceId);
    if (!set) {
      set = new Set();
      this.workspaceAgents.set(workspaceId, set);
    }
    set.add(agentId);
  }

  private unindexWorkspaceAgent(workspaceId: string | null, agentId: string): void {
    if (!workspaceId) return;
    const set = this.workspaceAgents.get(workspaceId);
    if (!set) return;
    set.delete(agentId);
    if (set.size === 0) {
      this.workspaceAgents.delete(workspaceId);
    }
  }

  private removeState(agentId: string, state: InternalAgentState): void {
    this.detachTimeline(state);
    this.states.delete(agentId);
    this.pendingMilestoneSeeds.delete(agentId);
    this.unindexWorkspaceAgent(state.workspaceId, agentId);
  }

  private pruneIdleStatesIfNeeded(): boolean {
    if (this.states.size <= MAX_TRACKED_STATES) return false;
    const candidates: InternalAgentState[] = [];
    for (const state of this.states.values()) {
      if (
        !isAgentActiveStatus(state.agentStatus) &&
        !this.agentListeners.has(state.agentId)
      ) {
        candidates.push(state);
      }
    }
    candidates.sort((a, b) => a.lastUpdatedAtMs - b.lastUpdatedAtMs);
    let pruned = false;
    for (const state of candidates) {
      if (this.states.size <= MAX_TRACKED_STATES) break;
      this.removeState(state.agentId, state);
      this.emitAgentById(state.agentId, state.workspaceId);
      pruned = true;
    }
    return pruned;
  }

  private hydrateBatch(states: readonly InternalAgentState[]): void {
    for (const state of states) {
      this.requestHydrate(state, { forceRehydrate: false });
    }
  }

  private clearForegroundHydrateForAgent(agentId: string): void {
    this.activeForegroundAgentIds.delete(agentId);
    this.lastStatusRefreshAt.delete(agentId);
    const timer = this.foregroundHydrateTimers.get(agentId);
    if (timer !== undefined) {
      clearTimeout(timer);
      this.foregroundHydrateTimers.delete(agentId);
    }
  }

  private markArchivedAgent(agentId: string): void {
    this.clearForegroundHydrateForAgent(agentId);
    if (this.cachedProgressMap.delete(agentId)) {
      this.schedulePersistCachedProgress();
    }
    this.pendingMilestoneSeeds.delete(agentId);
    if (this.archivedAgentIds.has(agentId)) {
      this.archivedAgentIds.delete(agentId);
    } else if (this.archivedAgentIds.size >= MAX_ARCHIVED_AGENT_IDS) {
      const oldest = this.archivedAgentIds.values().next().value;
      if (oldest !== undefined) this.archivedAgentIds.delete(oldest);
    }
    this.archivedAgentIds.add(agentId);
  }

  private async fetchAndTrackAgent(
    agentId: string,
    explicitOpen = false,
    hydrateIdle = false,
  ): Promise<void> {
    if (
      this.disposed ||
      this.pendingFetches.has(agentId) ||
      this.states.has(agentId) ||
      this.archivedAgentIds.has(agentId)
    ) {
      return;
    }
    this.pendingFetches.add(agentId);
    try {
      const ref = this.client.paseo.agents.ref(agentId);
      const refreshed = await ref.refresh();
      if (this.disposed || !refreshed?.agent) return;
      const agent = refreshed.agent;
      if (agent.background || agent.archivedAt) {
        this.markArchivedAgent(agentId);
        return;
      }
      this.archivedAgentIds.delete(agentId);
      const state = this.upsertAgentFromSnapshot(agent);
      this.pruneIdleStatesIfNeeded();
      if (isAgentActiveStatus(resolveEffectiveAgentStatus(agent))) {
        this.ensureSubscribed(state);
        this.requestHydrate(state, { forceRehydrate: false, explicitOpen });
      } else if (explicitOpen || hydrateIdle) {
        this.requestHydrate(state, { forceRehydrate: false, explicitOpen });
      }
    } catch {
      // Ignore unreachable or deleted agents.
    } finally {
      this.pendingFetches.delete(agentId);
    }
  }

  private handleAgentUpdate(update: PaseoAgentUpdate): void {
    if (this.disposed) return;
    if (update.kind === "remove") {
      this.clearForegroundHydrateForAgent(update.agentId);
      if (this.cachedProgressMap.delete(update.agentId)) {
        this.schedulePersistCachedProgress();
      }
      const existing = this.states.get(update.agentId);
      if (!existing) return;
      const wsId = existing.workspaceId;
      this.removeState(update.agentId, existing);
      this.emitAgentById(update.agentId, wsId);
      this.syncTicker();
      return;
    }

    const agent = update.agent;
    if (agent.background || agent.archivedAt) {
      this.markArchivedAgent(agent.id);
      const existing = this.states.get(agent.id);
      if (existing) {
        const wsId = existing.workspaceId;
        this.removeState(agent.id, existing);
        this.emitAgentById(agent.id, wsId);
        this.syncTicker();
      }
      return;
    }

    this.archivedAgentIds.delete(agent.id);
    const prevState = this.states.get(agent.id);
    const prevStatus = prevState?.agentStatus;
    const hadSub = Boolean(prevState?.timelineSub);
    const state = this.upsertAgentFromSnapshot(agent);
    this.pruneIdleStatesIfNeeded();
    const effectiveStatus = resolveEffectiveAgentStatus(agent);
    const nowRunning = isAgentActiveStatus(effectiveStatus);

    if (nowRunning) {
      this.cancelIdleRelease(state);
      this.cancelFinalizeFallback(state);
      this.ensureSubscribed(state);
      // If we weren't subscribed when the turn started, re-hydrate once subscribed so zero early events are missed.
      if (!hadSub || !state.hydrated) {
        this.hydrateOnceSubscribed(state);
      }
    } else if (prevStatus && isAgentActiveStatus(prevStatus)) {
      this.handleActiveToIdleTransition(state, effectiveStatus);
    }

    this.syncTicker();
  }

  private upsertAgentFromSnapshot(agent: PaseoAgent): InternalAgentState {
    const now = Date.now();
    const existing = this.states.get(agent.id);
    const prevWorkspaceId = existing?.workspaceId ?? null;
    const effectiveStatus = resolveEffectiveAgentStatus(agent);
    const effectiveActive = isAgentActiveStatus(effectiveStatus);

    if (!existing) {
      const turnStartedAtMs = agent.activeTurn?.startedAt
        ? parseIsoMs(agent.activeTurn.startedAt, now)
        : null;
      const created: InternalAgentState = {
        agentId: agent.id,
        workspaceId: agent.workspaceId ?? null,
        provider: agent.provider,
        agentStatus: effectiveStatus,
        waitingCount: extractWaitingCount(agent),
        heartbeatCount: extractHeartbeatCount(agent),
        awaitingNextTurn: agent.status === "idle" && agent.nextTurnPending === true,
        lastTurnOutcome: effectiveStatus === "error" ? "failed" : null,
        source: null,
        steps: [],
        planNote: null,
        turnId: agent.activeTurn?.turnId ?? null,
        turnStartedAtMs,
        turnEndedAtMs: null,
        stepsStartedAtMs: null,
        stepsEndedAtMs: null,
        lastStepCompletedAtMs: null,
        hadThinking: false,
        hadResponse: false,
        hadToolCall: false,
        thinkingStartedAtMs: null,
        responseStartedAtMs: null,
        phaseStartedAtMs: effectiveActive ? (turnStartedAtMs ?? now) : null,
        currentPhase: effectiveActive ? "thinking" : "idle",
        recentActions: [],
        lastUpdatedAtMs: parseIsoMs(agent.updatedAt, now),
        cachedAgentUpdatedAtMs: null,
        lastTouchedAtMs: now,
        revision: 0,
        lifecycleSeq: 0,
        liveEventSeq: 0,
        hydrated: false,
        hydrating: false,
        pendingRehydrate: false,
        seededFromCache: false,
        seededMilestoneTsMs: null,
        seededMilestoneScore: 0,
        seededHasReplace: false,
        frozenActionCallIds: new Set<string>(),
        timelineSub: null,
        idleReleaseTimer: null,
        finalizeFallbackTimer: null,
        resubscribeTimer: null,
        resubscribeAttempts: 0,
        cachedStageDeps: null,
        cachedSynthesizedStages: EMPTY_STAGES,
        cachedStepsRef: null,
        cachedStepStats: EMPTY_STEP_STATS,
        cachedEffectiveStats: EMPTY_STEP_STATS,
        snapshot: null as unknown as AgentProgressSnapshot,
      };
      if (!effectiveActive) {
        const cached = this.cachedProgressMap.get(agent.id);
        if (cached && cached.steps.length > 0) {
          created.source = resolveProgressSourceForProvider(cached.source, created.provider);
          created.steps = cached.steps.map((s) => ({ ...s }));
          created.planNote = cached.planNote;
          created.turnStartedAtMs = cached.turnStartedAtMs;
          created.turnEndedAtMs = cached.turnEndedAtMs;
          created.stepsStartedAtMs = cached.stepsStartedAtMs;
          created.stepsEndedAtMs = cached.stepsEndedAtMs;
          created.lastTurnOutcome =
            effectiveStatus === "error" ? "failed" : cached.lastTurnOutcome;
          created.cachedAgentUpdatedAtMs = cached.cachedAgentUpdatedAtMs ?? null;
          created.seededFromCache = true;
        }
        const pendingSeed = this.pendingMilestoneSeeds.get(agent.id);
        if (pendingSeed) {
          this.pendingMilestoneSeeds.delete(agent.id);
          if (this.applyMilestoneSeedToState(created, pendingSeed.data, pendingSeed.timestampMs)) {
            this.recordCachedProgress(created);
          }
        }
      } else {
        this.pendingMilestoneSeeds.delete(agent.id);
      }
      this.rebuildSnapshot(created);
      this.states.set(agent.id, created);
      this.indexWorkspaceAgent(created.workspaceId, created.agentId);
      this.emitAgent(created);
      return created;
    }

    const state = existing;
    state.lastTouchedAtMs = now;
    let changed = false;

    const nextWorkspaceId = agent.workspaceId ?? state.workspaceId;
    if (state.workspaceId !== nextWorkspaceId) {
      this.unindexWorkspaceAgent(state.workspaceId, state.agentId);
      state.workspaceId = nextWorkspaceId;
      this.indexWorkspaceAgent(state.workspaceId, state.agentId);
      changed = true;
    }
    if (state.provider !== agent.provider) {
      state.provider = agent.provider;
      if (state.source) {
        state.source = resolveProgressSourceForProvider(state.source, state.provider);
      }
      changed = true;
    }
    if (state.agentStatus !== effectiveStatus) {
      state.agentStatus = effectiveStatus;
      state.lifecycleSeq += 1;
      changed = true;
    }
    if (!effectiveActive && state.awaitingNextTurn) {
      state.awaitingNextTurn = false;
    } else if (agent.status === "idle" && agent.nextTurnPending === true) {
      state.awaitingNextTurn = true;
    }
    const nextWaitingCount = extractWaitingCount(agent);
    if (state.waitingCount !== nextWaitingCount) {
      state.waitingCount = nextWaitingCount;
      changed = true;
    }
    const nextHeartbeatCount = extractHeartbeatCount(agent);
    if (state.heartbeatCount !== nextHeartbeatCount) {
      state.heartbeatCount = nextHeartbeatCount;
      changed = true;
    }

    if (agent.activeTurn) {
      const incomingTurnId = agent.activeTurn.turnId;
      const incomingStartedAt = agent.activeTurn.startedAt
        ? parseIsoMs(agent.activeTurn.startedAt, now)
        : now;
      const adoptsSameRunningTurn =
        !state.awaitingNextTurn &&
        isAgentActiveStatus(state.agentStatus) &&
        state.turnId === null &&
        state.turnStartedAtMs !== null &&
        Math.abs(incomingStartedAt - state.turnStartedAtMs) <= DUPLICATE_TURN_START_WINDOW_MS;
      if (adoptsSameRunningTurn) {
        state.turnId = incomingTurnId;
        if (agent.activeTurn.startedAt && state.turnStartedAtMs !== null) {
          state.turnStartedAtMs = Math.min(state.turnStartedAtMs, incomingStartedAt);
        }
        changed = true;
      } else if (state.turnId !== incomingTurnId) {
        state.lifecycleSeq += 1;
        this.beginFreshTurnState(state, incomingTurnId, incomingStartedAt);
        changed = true;
      } else if (agent.activeTurn.startedAt && !state.turnStartedAtMs) {
        state.turnStartedAtMs = incomingStartedAt;
        changed = true;
      }
      if (state.turnEndedAtMs !== null) {
        state.turnEndedAtMs = null;
        changed = true;
      }
    } else if (!effectiveActive && state.currentPhase !== "idle") {
      state.currentPhase = "idle";
      if (!state.turnEndedAtMs && state.turnStartedAtMs) {
        state.turnEndedAtMs = now;
      }
      changed = true;
    }

    if (!changed) {
      return state;
    }

    this.rebuildSnapshot(state);
    this.emitAgent(state);
    if (prevWorkspaceId && prevWorkspaceId !== state.workspaceId) {
      this.emitWorkspace(prevWorkspaceId);
    }
    return state;
  }

  private ensureSubscribed(state: InternalAgentState): void {
    if (this.disposed || state.timelineSub) return;
    this.cancelIdleRelease(state);
    this.cancelResubscribe(state);
    const sub = this.client.paseo.agents.ref(state.agentId).timeline.subscribe((event) => {
      this.handleTimelineEvent(state.agentId, event);
    });
    state.timelineSub = sub;
  }

  private hydrateOnceSubscribed(state: InternalAgentState): void {
    const sub = state.timelineSub;
    if (sub && "ready" in sub && sub.ready) {
      void sub.ready
        .then(() => {
          if (
            !this.disposed &&
            this.states.get(state.agentId) === state &&
            state.timelineSub === sub
          ) {
            state.resubscribeAttempts = 0;
            this.requestHydrate(state);
          }
        })
        .catch(() => {
          if (
            !this.disposed &&
            this.states.get(state.agentId) === state &&
            state.timelineSub === sub
          ) {
            this.requestHydrate(state);
          }
        });
    } else {
      this.requestHydrate(state);
    }
  }

  private scheduleIdleRelease(state: InternalAgentState): void {
    this.cancelIdleRelease(state);
    state.idleReleaseTimer = setTimeout(() => {
      state.idleReleaseTimer = null;
      if (!isAgentActiveStatus(state.agentStatus)) {
        this.detachTimeline(state);
      }
    }, IDLE_UNSUBSCRIBE_MS);
  }

  private cancelIdleRelease(state: InternalAgentState): void {
    if (state.idleReleaseTimer) {
      clearTimeout(state.idleReleaseTimer);
      state.idleReleaseTimer = null;
    }
  }

  private cancelResubscribe(state: InternalAgentState): void {
    if (state.resubscribeTimer) {
      clearTimeout(state.resubscribeTimer);
      state.resubscribeTimer = null;
    }
  }

  private scheduleResubscribe(state: InternalAgentState): void {
    if (
      this.disposed ||
      state.resubscribeTimer ||
      state.resubscribeAttempts >= MAX_RESUBSCRIBE_ATTEMPTS
    ) {
      return;
    }
    const delayMs = Math.min(
      RESUBSCRIBE_MAX_MS,
      RESUBSCRIBE_BASE_MS * 2 ** Math.min(state.resubscribeAttempts, 4),
    );
    state.resubscribeAttempts += 1;
    state.resubscribeTimer = setTimeout(() => {
      state.resubscribeTimer = null;
      if (
        this.disposed ||
        this.states.get(state.agentId) !== state ||
        !isAgentActiveStatus(state.agentStatus)
      ) {
        return;
      }
      this.ensureSubscribed(state);
      this.hydrateOnceSubscribed(state);
    }, delayMs);
  }

  private detachTimeline(state: InternalAgentState): void {
    this.cancelIdleRelease(state);
    this.cancelFinalizeFallback(state);
    this.cancelResubscribe(state);
    if (state.timelineSub) {
      try {
        state.timelineSub();
      } catch {
        // Ignore double unsubscribe.
      }
      state.timelineSub = null;
    }
  }

  private cancelFinalizeFallback(state: InternalAgentState): void {
    if (state.finalizeFallbackTimer) {
      clearTimeout(state.finalizeFallbackTimer);
      state.finalizeFallbackTimer = null;
    }
  }

  private scheduleFinalizeFallback(state: InternalAgentState): void {
    this.cancelFinalizeFallback(state);
    state.finalizeFallbackTimer = setTimeout(() => {
      state.finalizeFallbackTimer = null;
      if (
        this.disposed ||
        this.states.get(state.agentId) !== state ||
        isAgentActiveStatus(state.agentStatus)
      ) {
        return;
      }
      if (state.lastTurnOutcome !== null) return;
      const now = Date.now();
      this.finalizeRunningState(state, state.turnEndedAtMs ?? now, "completed");
      this.rebuildSnapshot(state);
      this.emitAgent(state);
    }, FINALIZE_FALLBACK_MS);
  }

  private freezeRunningActivities(state: InternalAgentState, endedAtMs: number): void {
    state.turnEndedAtMs = endedAtMs;
    state.currentPhase = "idle";
    state.frozenActionCallIds.clear();
    let changed = false;
    const nextActions = state.recentActions.map((action) => {
      if (action.status === "running") {
        state.frozenActionCallIds.add(action.callId);
        changed = true;
        return { ...action, endedAtMs };
      }
      return action;
    });
    if (changed) {
      state.recentActions = nextActions;
    }
    state.lastUpdatedAtMs = Math.max(state.lastUpdatedAtMs, endedAtMs);
  }

  private requestHydrate(
    state: InternalAgentState,
    options?: { forceRehydrate?: boolean; explicitOpen?: boolean },
  ): void {
    if (this.disposed || this.states.get(state.agentId) !== state) return;
    const explicitOpen = options?.explicitOpen === true;
    // Antigravity Safety Guard (Rule #1): never trigger background timeline.refetch()
    // for idle Antigravity agents unless the user explicitly clicked open that agent's popover.
    if (
      !explicitOpen &&
      !isAgentActiveStatus(state.agentStatus) &&
      isAntigravityProvider(state.provider)
    ) {
      return;
    }
    const forceRehydrate = options?.forceRehydrate ?? true;
    if (state.hydrating) {
      if (forceRehydrate) {
        state.pendingRehydrate = true;
      }
      return;
    }
    this.enqueueHydrate(state, 0, explicitOpen);
  }

  private enqueueHydrate(
    state: InternalAgentState,
    attempt: number,
    explicitOpen = false,
  ): void {
    if (this.disposed || this.states.get(state.agentId) !== state) return;
    if (this.hydrateQueued.has(state.agentId)) {
      if (explicitOpen) {
        const queued = this.hydrateQueue.find((j) => j.state.agentId === state.agentId);
        if (queued) queued.explicitOpen = true;
      }
      return;
    }
    this.hydrateQueued.add(state.agentId);
    this.hydrateQueue.push({ state, attempt, explicitOpen });
    this.drainHydrateQueue();
  }

  private drainHydrateQueue(): void {
    while (
      !this.disposed &&
      this.activeHydrates < HYDRATE_CONCURRENCY &&
      this.hydrateQueue.length > 0
    ) {
      const job = this.hydrateQueue.shift();
      if (!job) break;
      this.hydrateQueued.delete(job.state.agentId);
      if (this.states.get(job.state.agentId) !== job.state || job.state.hydrating) {
        continue;
      }
      this.activeHydrates += 1;
      void this.hydrateAgentTimeline(job.state, job.attempt, job.explicitOpen).finally(() => {
        this.activeHydrates = Math.max(0, this.activeHydrates - 1);
        this.drainHydrateQueue();
      });
    }
  }

  private async hydrateAgentTimeline(
    state: InternalAgentState,
    attempt = 0,
    explicitOpen = false,
  ): Promise<void> {
    if (this.disposed || this.states.get(state.agentId) !== state) return;
    if (
      !explicitOpen &&
      !isAgentActiveStatus(state.agentStatus) &&
      isAntigravityProvider(state.provider)
    ) {
      return;
    }
    if (state.hydrating) {
      state.pendingRehydrate = true;
      return;
    }
    state.hydrating = true;
    state.pendingRehydrate = false;
    const startLifecycleSeq = state.lifecycleSeq;
    const startLiveEventSeq = state.liveEventSeq;
    const startTurnId = state.turnId;
    let shouldRetryStale = false;
    try {
      const payload = await this.client.paseo.agents
        .ref(state.agentId)
        .timeline.refetch({
          direction: "tail",
          limit: 1,
          wholeTurns: true,
        });
      if (this.disposed || this.states.get(state.agentId) !== state) return;

      const lifecycleChanged = state.lifecycleSeq !== startLifecycleSeq;
      const liveEventsAdvanced = state.liveEventSeq !== startLiveEventSeq;
      const payloadAgentActive = Boolean(
        payload.agent && isAgentActiveStatus(resolveEffectiveAgentStatus(payload.agent)),
      );
      const stalePayload =
        lifecycleChanged &&
        (state.turnId !== startTurnId ||
          (!isAgentActiveStatus(state.agentStatus) && payloadAgentActive) ||
          (isAgentActiveStatus(state.agentStatus) && Boolean(payload.agent) && !payloadAgentActive));

      if (stalePayload) {
        if (attempt < 1) {
          shouldRetryStale = true;
        }
        return;
      }

      if (payload.agent) {
        const prevWorkspaceId = state.workspaceId;
        const nextWorkspaceId = payload.agent.workspaceId ?? state.workspaceId;
        if (nextWorkspaceId !== prevWorkspaceId) {
          this.unindexWorkspaceAgent(prevWorkspaceId, state.agentId);
          state.workspaceId = nextWorkspaceId;
          this.indexWorkspaceAgent(nextWorkspaceId, state.agentId);
        }
        state.provider = payload.agent.provider;
        state.waitingCount = extractWaitingCount(payload.agent);
        state.heartbeatCount = extractHeartbeatCount(payload.agent);
        if (payload.agent.updatedAt) {
          const agentUpdatedMs = parseIsoMs(payload.agent.updatedAt, 0);
          if (agentUpdatedMs > state.lastUpdatedAtMs) {
            state.lastUpdatedAtMs = agentUpdatedMs;
          }
        }

        const payloadEffectiveStatus = resolveEffectiveAgentStatus(payload.agent);
        const isTerminalSameTurn =
          !isAgentActiveStatus(state.agentStatus) &&
          state.lastTurnOutcome !== null &&
          isAgentActiveStatus(payloadEffectiveStatus) &&
          (!payload.agent.activeTurn?.turnId ||
            payload.agent.activeTurn.turnId === state.turnId);

        if (!isTerminalSameTurn) {
          const prevStatus = state.agentStatus;
          state.agentStatus = payloadEffectiveStatus;
          if (payload.agent.activeTurn?.startedAt) {
            state.turnId = payload.agent.activeTurn.turnId;
            state.turnStartedAtMs = parseIsoMs(payload.agent.activeTurn.startedAt, Date.now());
            state.turnEndedAtMs = null;
          }
          if (isAgentActiveStatus(state.agentStatus)) {
            this.cancelIdleRelease(state);
            this.cancelFinalizeFallback(state);
            this.ensureSubscribed(state);
          } else if (isAgentActiveStatus(prevStatus)) {
            this.scheduleIdleRelease(state);
          }
        }
        if (prevWorkspaceId && prevWorkspaceId !== state.workspaceId) {
          this.emitWorkspace(prevWorkspaceId);
        }
      }

      const savedPriorSeed =
        !isAgentActiveStatus(state.agentStatus) && state.steps.length > 0
          ? {
              source: state.source,
              steps: state.steps,
              planNote: state.planNote,
              turnStartedAtMs: state.turnStartedAtMs,
              turnEndedAtMs: state.turnEndedAtMs,
              stepsStartedAtMs: state.stepsStartedAtMs,
              stepsEndedAtMs: state.stepsEndedAtMs,
              lastTurnOutcome: state.lastTurnOutcome,
            }
          : null;

      if (isAgentActiveStatus(state.agentStatus) && liveEventsAdvanced) {
        // Live timeline events arrived while refetch() was in flight for the active turn.
        // Replay persisted history for any earlier pre-subscribe items, then merge live state on top
        // so live steps, actions, and phase timestamps are never wiped by an older refetch snapshot.
        const savedLive = {
          steps: state.steps,
          source: state.source,
          planNote: state.planNote,
          stepsStartedAtMs: state.stepsStartedAtMs,
          stepsEndedAtMs: state.stepsEndedAtMs,
          lastStepCompletedAtMs: state.lastStepCompletedAtMs,
          recentActions: state.recentActions,
          hadThinking: state.hadThinking,
          hadResponse: state.hadResponse,
          hadToolCall: state.hadToolCall,
          thinkingStartedAtMs: state.thinkingStartedAtMs,
          responseStartedAtMs: state.responseStartedAtMs,
          phaseStartedAtMs: state.phaseStartedAtMs,
          currentPhase: state.currentPhase,
          turnStartedAtMs: state.turnStartedAtMs,
          lastUpdatedAtMs: state.lastUpdatedAtMs,
        };
        this.replayEntries(state, payload.entries);
        if (savedLive.steps.length > 0) {
          state.steps = savedLive.steps;
          state.source = savedLive.source;
          state.planNote = savedLive.planNote;
          state.stepsStartedAtMs = savedLive.stepsStartedAtMs;
          state.stepsEndedAtMs = savedLive.stepsEndedAtMs;
          state.lastStepCompletedAtMs = savedLive.lastStepCompletedAtMs;
        }
        state.recentActions = mergeHydratedAndLiveActions(
          state.recentActions,
          savedLive.recentActions,
        );
        state.hadThinking = state.hadThinking || savedLive.hadThinking;
        state.hadResponse = state.hadResponse || savedLive.hadResponse;
        state.hadToolCall = state.hadToolCall || savedLive.hadToolCall;
        state.thinkingStartedAtMs = minNonNull(
          state.thinkingStartedAtMs,
          savedLive.thinkingStartedAtMs,
        );
        state.responseStartedAtMs = minNonNull(
          state.responseStartedAtMs,
          savedLive.responseStartedAtMs,
        );
        state.turnStartedAtMs = minNonNull(state.turnStartedAtMs, savedLive.turnStartedAtMs);
        if (savedLive.currentPhase !== "idle") {
          state.currentPhase = savedLive.currentPhase;
          state.phaseStartedAtMs = savedLive.phaseStartedAtMs ?? state.phaseStartedAtMs;
        }
        state.lastUpdatedAtMs = Math.max(state.lastUpdatedAtMs, savedLive.lastUpdatedAtMs);
      } else {
        this.replayEntries(state, payload.entries);
      }
      // If the latest finished turn had no explicit steps and no tool calls (including
      // conversational follow-ups from reasoning models that still emit a thought block)
      // and older turns exist, do one bounded tail backfill so an earlier explicit checklist
      // stays visible.
      let sawFullHistory = !payload.hasOlder && payload.entries.length > 0;
      let backfillSawLaterToolCall = false;
      if (
        !isAgentActiveStatus(state.agentStatus) &&
        (explicitOpen || !isAntigravityProvider(state.provider)) &&
        state.steps.length === 0 &&
        !state.hadToolCall &&
        state.recentActions.length === 0 &&
        payload.hasOlder
      ) {
        const backfill = await this.client.paseo.agents
          .ref(state.agentId)
          .timeline.refetch({
            direction: "tail",
            limit: EARLIER_PLAN_BACKFILL_LIMIT,
            wholeTurns: false,
          });
        if (
          !this.disposed &&
          this.states.get(state.agentId) === state &&
          state.lifecycleSeq === startLifecycleSeq &&
          state.liveEventSeq === startLiveEventSeq &&
          backfill.entries.length > 0
        ) {
          if (!backfill.hasOlder) {
            sawFullHistory = true;
          }
          if (savedPriorSeed) {
            const seedEndMs = Math.max(
              savedPriorSeed.stepsEndedAtMs ?? 0,
              savedPriorSeed.turnEndedAtMs ?? 0,
            );
            if (seedEndMs > 0) {
              for (const entry of backfill.entries) {
                if (
                  entry.item.type === "tool_call" &&
                  !isProgressToolCall(entry.item) &&
                  parseIsoMs(entry.timestamp, 0) > seedEndMs + 1_000
                ) {
                  backfillSawLaterToolCall = true;
                  break;
                }
              }
            }
          }
          this.replayEntries(state, backfill.entries);
        }
      }
      if (
        savedPriorSeed &&
        !isAgentActiveStatus(state.agentStatus) &&
        state.steps.length === 0 &&
        !state.hadToolCall &&
        state.recentActions.length === 0 &&
        !backfillSawLaterToolCall &&
        !sawFullHistory
      ) {
        const latestFailed =
          state.agentStatus === "error" || state.lastTurnOutcome === "failed";
        state.source = savedPriorSeed.source;
        state.steps = savedPriorSeed.steps;
        state.planNote = savedPriorSeed.planNote;
        state.turnStartedAtMs = savedPriorSeed.turnStartedAtMs;
        state.turnEndedAtMs = savedPriorSeed.turnEndedAtMs;
        state.stepsStartedAtMs = savedPriorSeed.stepsStartedAtMs;
        state.stepsEndedAtMs = savedPriorSeed.stepsEndedAtMs;
        state.lastTurnOutcome = latestFailed ? "failed" : savedPriorSeed.lastTurnOutcome;
      }
      state.hydrated = true;
      state.seededFromCache = false;
      state.seededMilestoneTsMs = null;
      state.seededMilestoneScore = 0;
      state.seededHasReplace = false;
      state.lastTouchedAtMs = Date.now();
      if (!isAgentActiveStatus(state.agentStatus) && state.steps.length > 0) {
        state.cachedAgentUpdatedAtMs = Math.max(
          state.cachedAgentUpdatedAtMs ?? 0,
          state.lastUpdatedAtMs,
        );
      }
      this.rebuildSnapshot(state);
      this.emitAgent(state);
      this.syncTicker();
      this.recordCachedProgress(state);
    } catch {
      // Keep best-effort state if timeline fetch fails.
    } finally {
      state.hydrating = false;
      if (!this.disposed && this.states.get(state.agentId) === state) {
        if (state.pendingRehydrate) {
          state.pendingRehydrate = false;
          this.enqueueHydrate(state, 0, explicitOpen);
        } else if (shouldRetryStale) {
          this.enqueueHydrate(state, attempt + 1, explicitOpen);
        }
      }
    }
  }

  private replayEntries(
    state: InternalAgentState,
    entries: readonly {
      item: AgentTimelineItem;
      turnId?: string;
      timestamp: string;
    }[],
  ): void {
    if (entries.length === 0) return;

    const isActive = isAgentActiveStatus(state.agentStatus);
    const activeTurnId = isActive ? state.turnId : null;

    let turnStartIndex = 0;
    let latestSlice: readonly {
      item: AgentTimelineItem;
      turnId?: string;
      timestamp: string;
    }[];

    if (activeTurnId) {
      const matchingStart = entries.findIndex((entry) => entry.turnId === activeTurnId);
      if (matchingStart >= 0) {
        turnStartIndex = matchingStart;
        latestSlice = entries
          .slice(matchingStart)
          .filter((entry) => !entry.turnId || entry.turnId === activeTurnId);
      } else {
        const hasAnyTurnId = entries.some((entry) => Boolean(entry.turnId));
        if (hasAnyTurnId) {
          // Turn started live before any of its entries reached persisted timeline history.
          return;
        }
        for (let i = entries.length - 1; i >= 0; i -= 1) {
          if (isTurnBoundaryTimelineItem(entries[i].item)) {
            turnStartIndex = i;
            break;
          }
        }
        latestSlice = entries.slice(turnStartIndex);
        const sliceLastTs = parseIsoMs(latestSlice[latestSlice.length - 1]?.timestamp, 0);
        if (state.turnStartedAtMs && sliceLastTs > 0 && sliceLastTs < state.turnStartedAtMs - 2000) {
          return;
        }
      }
    } else {
      for (let i = entries.length - 1; i >= 0; i -= 1) {
        if (isTurnBoundaryTimelineItem(entries[i].item)) {
          turnStartIndex = i;
          break;
        }
      }
      if (turnStartIndex === 0 && !isTurnBoundaryTimelineItem(entries[0].item)) {
        const lastTurnId = entries[entries.length - 1]?.turnId;
        if (lastTurnId) {
          const firstForTurn = entries.findIndex((entry) => entry.turnId === lastTurnId);
          if (firstForTurn >= 0) {
            turnStartIndex = firstForTurn;
          }
        }
      }
      latestSlice = entries.slice(turnStartIndex);
    }

    if (latestSlice.length === 0) return;

    const firstTs = parseIsoMs(latestSlice[0]?.timestamp, Date.now());
    const lastTs = parseIsoMs(latestSlice[latestSlice.length - 1]?.timestamp, firstTs);

    state.steps = [];
    state.source = null;
    state.planNote = null;
    state.stepsStartedAtMs = null;
    state.stepsEndedAtMs = null;
    state.lastStepCompletedAtMs = null;
    state.hadThinking = false;
    state.hadResponse = false;
    state.hadToolCall = false;
    state.thinkingStartedAtMs = null;
    state.responseStartedAtMs = null;
    state.phaseStartedAtMs = null;
    state.recentActions = [];
    state.frozenActionCallIds.clear();
    state.currentPhase = isActive ? "thinking" : "idle";

    if (!state.turnStartedAtMs || !isActive) {
      state.turnStartedAtMs = firstTs;
    }
    state.turnEndedAtMs = isActive ? null : lastTs;

    let endedWithError = false;
    let endedWithCanceled = false;
    for (const entry of latestSlice) {
      const ts = parseIsoMs(entry.timestamp, Date.now());
      if (entry.item.type === "error") {
        endedWithError = true;
        endedWithCanceled = false;
      } else if (entry.item.type === "tool_call" && entry.item.status === "canceled") {
        endedWithCanceled = true;
      } else if (
        entry.item.type === "assistant_message" ||
        entry.item.type === "reasoning"
      ) {
        endedWithError = false;
        endedWithCanceled = false;
      }
      this.applyTimelineItem(state, entry.item, ts, entry.turnId, true);
    }

    // If the latest finished turn had no explicit steps and no tool calls (e.g. a pure
    // conversational follow-up reply, even when a reasoning model emits a thinking block),
    // preserve the most recent turn's explicit checklist finalized with that owner turn's
    // own timestamps and outcome. If no earlier checklist exists, fall through to auto stages.
    let preservedEarlierSteps = false;
    let preservedOwnerRange: {
      startedAtMs: number | null;
      endedAtMs: number;
      outcome: TurnOutcome;
    } | null = null;
    if (
      state.steps.length === 0 &&
      !state.hadToolCall &&
      state.recentActions.length === 0 &&
      !isActive &&
      turnStartIndex > 0
    ) {
      let lastStepIdx = -1;
      for (let i = turnStartIndex - 1; i >= 0; i -= 1) {
        if (extractProgressFromTimelineItem(entries[i].item)) {
          lastStepIdx = i;
          break;
        }
      }
      if (lastStepIdx >= 0) {
        let ownerTurnStart = 0;
        for (let i = lastStepIdx; i >= 0; i -= 1) {
          if (isTurnBoundaryTimelineItem(entries[i].item)) {
            ownerTurnStart = i;
            break;
          }
        }
        let ownerTurnEnd = turnStartIndex - 1;
        for (let i = lastStepIdx + 1; i < turnStartIndex; i += 1) {
          if (isTurnBoundaryTimelineItem(entries[i].item)) {
            ownerTurnEnd = i - 1;
            break;
          }
        }

        let ownerEndedWithError = false;
        let ownerEndedWithCanceled = false;
        for (let i = ownerTurnStart; i <= ownerTurnEnd; i += 1) {
          const entry = entries[i];
          const ts = parseIsoMs(entry.timestamp, Date.now());
          if (entry.item.type === "error") {
            ownerEndedWithError = true;
            ownerEndedWithCanceled = false;
          } else if (entry.item.type === "tool_call" && entry.item.status === "canceled") {
            ownerEndedWithCanceled = true;
          } else if (
            entry.item.type === "assistant_message" ||
            entry.item.type === "reasoning"
          ) {
            ownerEndedWithError = false;
            ownerEndedWithCanceled = false;
          }
          if (i <= lastStepIdx) {
            const progress = extractProgressFromTimelineItem(entry.item);
            if (progress) {
              this.applyProgressUpdate(state, progress, ts);
            }
          }
        }

        if (state.steps.length > 0) {
          preservedEarlierSteps = true;
          const hasFullOwnerStart = Boolean(
            entries[ownerTurnStart] && isTurnBoundaryTimelineItem(entries[ownerTurnStart].item),
          );
          const ownerStartTs = hasFullOwnerStart
            ? parseIsoMs(entries[ownerTurnStart]?.timestamp, state.stepsStartedAtMs ?? Date.now())
            : null;
          const ownerEndTs = parseIsoMs(
            entries[ownerTurnEnd]?.timestamp ?? entries[lastStepIdx]?.timestamp,
            state.stepsStartedAtMs ?? Date.now(),
          );
          const ownerOutcome: TurnOutcome = ownerEndedWithError
            ? "failed"
            : ownerEndedWithCanceled
              ? "canceled"
              : "completed";
          this.reconcileStepsOnTurnEnd(state, ownerEndTs, ownerOutcome);
          if (state.stepsEndedAtMs === null) {
            state.stepsEndedAtMs = ownerEndTs;
          }
          preservedOwnerRange = {
            startedAtMs: ownerStartTs,
            endedAtMs: ownerEndTs,
            outcome: ownerOutcome,
          };
        }
      }
    }

    if (!isActive) {
      const latestTurnFailed = state.agentStatus === "error" || endedWithError;
      const outcome: TurnOutcome = latestTurnFailed
        ? "failed"
        : preservedOwnerRange
          ? preservedOwnerRange.outcome
          : endedWithCanceled
            ? "canceled"
            : "completed";
      this.finalizeRunningState(state, preservedOwnerRange?.endedAtMs ?? lastTs, outcome, {
        reconcileSteps: !preservedEarlierSteps,
        recordCache: false,
      });
      if (preservedOwnerRange) {
        state.turnStartedAtMs = preservedOwnerRange.startedAtMs;
        state.turnEndedAtMs = preservedOwnerRange.endedAtMs;
      }
      state.lastUpdatedAtMs = Math.max(state.lastUpdatedAtMs, lastTs);
      state.cachedAgentUpdatedAtMs = Math.max(
        state.cachedAgentUpdatedAtMs ?? 0,
        state.lastUpdatedAtMs,
        lastTs,
      );
    }
  }

  private handleTimelineEvent(agentId: string, wrapper: PaseoAgentTimelineEvent): void {
    if (this.disposed) return;
    const state = this.states.get(agentId);
    if (!state) return;

    const ev = wrapper.event;
    const now = Date.now();

    if (ev.type === "error") {
      this.detachTimeline(state);
      if (isAgentActiveStatus(state.agentStatus)) {
        this.scheduleResubscribe(state);
      }
      return;
    }

    state.resubscribeAttempts = 0;

    if (ev.type === "replacement" || ev.type === "subscription_restored") {
      this.requestHydrate(state);
      return;
    }

    if (ev.type === "rewind") {
      this.cancelFinalizeFallback(state);
      state.lifecycleSeq += 1;
      state.hydrated = false;
      state.awaitingNextTurn = false;
      state.steps = [];
      state.source = null;
      state.planNote = null;
      state.turnId = null;
      state.turnStartedAtMs = null;
      state.turnEndedAtMs = null;
      state.stepsStartedAtMs = null;
      state.stepsEndedAtMs = null;
      state.lastStepCompletedAtMs = null;
      state.lastTurnOutcome = null;
      state.hadThinking = false;
      state.hadResponse = false;
      state.hadToolCall = false;
      state.thinkingStartedAtMs = null;
      state.responseStartedAtMs = null;
      state.phaseStartedAtMs = isAgentActiveStatus(state.agentStatus) ? now : null;
      state.currentPhase = isAgentActiveStatus(state.agentStatus) ? "thinking" : "idle";
      state.recentActions = [];
      state.frozenActionCallIds.clear();
      state.seededFromCache = false;
      state.cachedAgentUpdatedAtMs = null;
      state.seededMilestoneTsMs = null;
      state.seededMilestoneScore = 0;
      state.seededHasReplace = false;
      state.lastUpdatedAtMs = now;
      state.lastTouchedAtMs = now;
      this.pendingMilestoneSeeds.delete(state.agentId);
      if (this.cachedProgressMap.delete(state.agentId)) {
        this.schedulePersistCachedProgress();
      }
      this.rebuildSnapshot(state);
      this.emitAgent(state);
      this.syncTicker();
      // Respects the idle Antigravity guard inside requestHydrate().
      this.requestHydrate(state);
      return;
    }

    const eventTs =
      "timestamp" in wrapper && typeof wrapper.timestamp === "string"
        ? parseIsoMs(wrapper.timestamp, now)
        : now;

    let changed = true;
    switch (ev.type) {
      case "turn_started": {
        this.cancelFinalizeFallback(state);
        const incomingTurnId = ev.turnId ?? null;
        const isDuplicateSameTurn =
          !state.awaitingNextTurn &&
          isAgentActiveStatus(state.agentStatus) &&
          state.turnStartedAtMs !== null &&
          ((incomingTurnId !== null && state.turnId === incomingTurnId) ||
            ((incomingTurnId === null || state.turnId === null) &&
              Math.abs(eventTs - state.turnStartedAtMs) <= DUPLICATE_TURN_START_WINDOW_MS));
        state.awaitingNextTurn = false;
        state.agentStatus = "running";
        if (isDuplicateSameTurn) {
          if (!state.turnId && incomingTurnId) {
            state.turnId = incomingTurnId;
          }
          state.turnStartedAtMs = Math.min(state.turnStartedAtMs ?? eventTs, eventTs);
          state.turnEndedAtMs = null;
        } else {
          state.lifecycleSeq += 1;
          this.beginFreshTurnState(state, incomingTurnId, eventTs);
        }
        break;
      }
      case "turn_completed": {
        this.cancelFinalizeFallback(state);
        state.lifecycleSeq += 1;
        if (ev.nextTurnPending === true) {
          state.awaitingNextTurn = true;
          state.agentStatus = "running";
          this.finalizeRunningState(state, eventTs, "completed");
          state.currentPhase = "thinking";
          state.phaseStartedAtMs = eventTs;
          state.turnEndedAtMs = null;
          this.cancelIdleRelease(state);
        } else {
          state.awaitingNextTurn = false;
          state.agentStatus = "idle";
          this.finalizeRunningState(state, eventTs, "completed");
          this.scheduleIdleRelease(state);
        }
        break;
      }
      case "turn_failed": {
        this.cancelFinalizeFallback(state);
        state.awaitingNextTurn = false;
        state.agentStatus = "error";
        state.lifecycleSeq += 1;
        this.finalizeRunningState(state, eventTs, "failed");
        this.scheduleIdleRelease(state);
        break;
      }
      case "turn_canceled": {
        this.cancelFinalizeFallback(state);
        state.lifecycleSeq += 1;
        if (ev.nextTurnPending === true) {
          state.awaitingNextTurn = true;
          state.agentStatus = "running";
          this.finalizeRunningState(state, eventTs, "canceled");
          state.currentPhase = "thinking";
          state.phaseStartedAtMs = eventTs;
          state.turnEndedAtMs = null;
          this.cancelIdleRelease(state);
        } else {
          state.awaitingNextTurn = false;
          state.agentStatus = "idle";
          this.finalizeRunningState(state, eventTs, "canceled");
          this.scheduleIdleRelease(state);
        }
        break;
      }
      case "timeline": {
        changed = this.applyTimelineItem(state, ev.item, eventTs, ev.turnId, false);
        if (changed) {
          state.liveEventSeq += 1;
        }
        break;
      }
      default:
        return;
    }

    if (!changed) return;

    state.lastTouchedAtMs = now;
    this.rebuildSnapshot(state);
    this.emitAgent(state);
    this.syncTicker();
  }

  private beginFreshTurnState(
    state: InternalAgentState,
    turnId: string | null,
    startedAtMs: number,
  ): void {
    state.awaitingNextTurn = false;
    state.steps = [];
    state.source = null;
    state.planNote = null;
    state.stepsStartedAtMs = null;
    state.stepsEndedAtMs = null;
    state.lastStepCompletedAtMs = null;
    state.lastTurnOutcome = null;
    state.turnId = turnId;
    state.turnStartedAtMs = startedAtMs;
    state.turnEndedAtMs = null;
    state.hadThinking = false;
    state.hadResponse = false;
    state.hadToolCall = false;
    state.thinkingStartedAtMs = null;
    state.responseStartedAtMs = null;
    state.phaseStartedAtMs = startedAtMs;
    state.recentActions = [];
    state.frozenActionCallIds.clear();
    state.seededFromCache = false;
    state.cachedAgentUpdatedAtMs = null;
    state.seededMilestoneTsMs = null;
    state.seededMilestoneScore = 0;
    state.seededHasReplace = false;
    state.currentPhase = "thinking";
    state.lastUpdatedAtMs = startedAtMs;
  }

  private reconcileStepsOnTurnEnd(
    state: InternalAgentState,
    endedAtMs: number,
    outcome: TurnOutcome,
  ): void {
    if (state.steps.length === 0) return;
    const stats = computeStepStats(state.steps);
    if (outcome === "completed" && stats.inProgress > 0 && stats.pending === 0 && stats.failed === 0) {
      state.steps = state.steps.map((step) =>
        step.status === "in_progress"
          ? {
              ...step,
              status: "done",
              startedAtMs: step.startedAtMs ?? state.lastStepCompletedAtMs ?? endedAtMs,
              completedAtMs: endedAtMs,
            }
          : step,
      );
      state.stepsEndedAtMs = endedAtMs;
    } else if (outcome === "failed" && stats.inProgress > 0) {
      state.steps = state.steps.map((step) =>
        step.status === "in_progress"
          ? {
              ...step,
              status: "failed",
              startedAtMs: step.startedAtMs ?? state.lastStepCompletedAtMs ?? endedAtMs,
              completedAtMs: endedAtMs,
            }
          : step,
      );
      state.stepsEndedAtMs = endedAtMs;
    }
  }

  private finalizeRunningState(
    state: InternalAgentState,
    endedAtMs: number,
    outcome: TurnOutcome,
    options?: { reconcileSteps?: boolean; recordCache?: boolean },
  ): void {
    state.turnEndedAtMs = endedAtMs;
    state.currentPhase = "idle";
    state.lastTurnOutcome = outcome;

    const terminalActionStatus: TrackedActivity["status"] =
      outcome === "failed"
        ? "failed"
        : outcome === "canceled"
          ? "canceled"
          : "completed";

    let actionsChanged = false;
    const nextActions = state.recentActions.map((action) => {
      if (action.status === "running" || state.frozenActionCallIds.has(action.callId)) {
        actionsChanged = true;
        return {
          ...action,
          status: terminalActionStatus,
          endedAtMs: action.endedAtMs ?? endedAtMs,
        };
      }
      return action;
    });
    if (actionsChanged) {
      state.recentActions = nextActions;
    }
    state.frozenActionCallIds.clear();

    if (options?.reconcileSteps !== false) {
      this.reconcileStepsOnTurnEnd(state, endedAtMs, outcome);
    }
    state.lastUpdatedAtMs = Math.max(state.lastUpdatedAtMs, endedAtMs);
    if (options?.recordCache !== false) {
      this.recordCachedProgress(state, { preserveOnPureFollowUp: true });
    }
  }

  private applyTimelineItem(
    state: InternalAgentState,
    item: AgentTimelineItem,
    timestampMs: number,
    turnId?: string,
    isReplay = false,
  ): boolean {
    let changed = false;
    if (turnId && !state.turnId) {
      state.turnId = turnId;
      changed = true;
    }
    if (!state.turnStartedAtMs) {
      state.turnStartedAtMs = timestampMs;
      changed = true;
    }

    if (isTurnBoundaryTimelineItem(item)) {
      if (
        !isReplay &&
        isAgentActiveStatus(state.agentStatus) &&
        turnId &&
        turnId !== state.turnId
      ) {
        state.lifecycleSeq += 1;
        this.beginFreshTurnState(state, turnId, timestampMs);
        return true;
      }
      if (item.type !== "tool_call") {
        if (changed || isReplay) {
          state.lastUpdatedAtMs = Math.max(state.lastUpdatedAtMs, timestampMs);
        }
        return changed;
      }
    }

    if (item.type === "reasoning") {
      if (!state.hadThinking) {
        state.hadThinking = true;
        changed = true;
      }
      if (state.thinkingStartedAtMs === null) {
        state.thinkingStartedAtMs = timestampMs;
        changed = true;
      }
      if (isAgentActiveStatus(state.agentStatus)) {
        const hasRunningTool = state.recentActions.some((a) => a.status === "running");
        if (!hasRunningTool) {
          if (state.currentPhase !== "thinking" || state.phaseStartedAtMs === null) {
            state.phaseStartedAtMs = timestampMs;
            state.currentPhase = "thinking";
            changed = true;
          }
        }
      }
      if (changed || isReplay || timestampMs - state.lastUpdatedAtMs >= STREAMING_TIMESTAMP_THROTTLE_MS) {
        state.lastUpdatedAtMs = Math.max(state.lastUpdatedAtMs, timestampMs);
      }
      return changed;
    }

    if (item.type === "assistant_message") {
      if (!state.hadResponse) {
        state.hadResponse = true;
        changed = true;
      }
      if (state.responseStartedAtMs === null) {
        state.responseStartedAtMs = timestampMs;
        changed = true;
      }
      if (isAgentActiveStatus(state.agentStatus)) {
        const hasRunningTool = state.recentActions.some((a) => a.status === "running");
        if (!hasRunningTool) {
          if (state.currentPhase !== "responding" || state.phaseStartedAtMs === null) {
            state.phaseStartedAtMs = timestampMs;
            state.currentPhase = "responding";
            changed = true;
          }
        }
      }
      if (changed || isReplay || timestampMs - state.lastUpdatedAtMs >= STREAMING_TIMESTAMP_THROTTLE_MS) {
        state.lastUpdatedAtMs = Math.max(state.lastUpdatedAtMs, timestampMs);
      }
      return changed;
    }

    const progress = extractProgressFromTimelineItem(item);
    if (progress) {
      const progressChanged = this.applyProgressUpdate(state, progress, timestampMs);
      if (
        progressChanged ||
        changed ||
        isReplay ||
        timestampMs - state.lastUpdatedAtMs >= STREAMING_TIMESTAMP_THROTTLE_MS
      ) {
        state.lastUpdatedAtMs = Math.max(state.lastUpdatedAtMs, timestampMs);
      }
      return progressChanged || changed;
    }

    if (item.type === "tool_call") {
      if (!isProgressToolCall(item)) {
        state.hadToolCall = true;
      }
      const toolChanged = this.applyToolActivity(state, item, timestampMs);
      if (toolChanged || changed || isReplay || timestampMs - state.lastUpdatedAtMs >= STREAMING_TIMESTAMP_THROTTLE_MS) {
        state.lastUpdatedAtMs = Math.max(state.lastUpdatedAtMs, timestampMs);
      }
      return toolChanged || changed;
    }

    if (changed || isReplay) {
      state.lastUpdatedAtMs = Math.max(state.lastUpdatedAtMs, timestampMs);
    }
    return changed;
  }

  private applyProgressUpdate(
    state: InternalAgentState,
    update: ParsedProgressUpdate,
    timestampMs: number,
  ): boolean {
    const prevSteps = state.steps;
    const prevSource = state.source;
    const prevPlanNote = state.planNote;
    const prevStepsStartedAtMs = state.stepsStartedAtMs;
    const prevStepsEndedAtMs = state.stepsEndedAtMs;

    if (update.kind === "replace" && update.steps && update.steps.length === 0) {
      const hadState =
        prevSteps.length > 0 ||
        prevSource !== null ||
        prevPlanNote !== null ||
        prevStepsStartedAtMs !== null ||
        prevStepsEndedAtMs !== null;
      state.steps = [];
      state.source = null;
      state.planNote = null;
      state.stepsStartedAtMs = null;
      state.stepsEndedAtMs = null;
      state.lastStepCompletedAtMs = null;
      return hadState;
    }

    state.source = resolveProgressSourceForProvider(update.source, state.provider);
    if (update.note !== undefined) {
      state.planNote = update.note;
    }

    const finalizeDiff = (nextSteps: TrackedStep[], nextEndedAtMs: number | null): boolean => {
      const stepsUnchanged = sameTrackedSteps(prevSteps, nextSteps);
      state.steps = stepsUnchanged ? prevSteps : nextSteps;
      state.stepsEndedAtMs = nextEndedAtMs;
      return !(
        stepsUnchanged &&
        prevSource === state.source &&
        prevPlanNote === state.planNote &&
        prevStepsStartedAtMs === state.stepsStartedAtMs &&
        prevStepsEndedAtMs === state.stepsEndedAtMs
      );
    };

    if (update.kind === "replace" && update.steps) {
      const prevByTitle = new Map<string, TrackedStep>();
      const prevById = new Map<string, TrackedStep>();
      for (const prev of state.steps) {
        prevByTitle.set(prev.title, prev);
        prevById.set(prev.id, prev);
      }

      const hasOverlap =
        state.steps.length > 0 &&
        update.steps.some(
          (s) => prevByTitle.has(s.title) || (isExplicitStepId(s.id) && prevById.has(s.id)),
        );
      if (!hasOverlap || !state.stepsStartedAtMs) {
        state.stepsStartedAtMs = timestampMs;
        state.stepsEndedAtMs = null;
        state.lastStepCompletedAtMs = timestampMs;
      }

      const fallbackStartMs = state.lastStepCompletedAtMs ?? state.stepsStartedAtMs ?? timestampMs;
      let anyNewlyCompleted = false;

      const nextSteps: TrackedStep[] = update.steps.map((incoming) => {
        const prev = hasOverlap
          ? (isExplicitStepId(incoming.id) ? prevById.get(incoming.id) : undefined) ??
            prevByTitle.get(incoming.title)
          : undefined;
        let startedAtMs = prev?.startedAtMs;
        let completedAtMs = prev?.completedAtMs;

        if (incoming.status === "in_progress") {
          if (!startedAtMs) {
            startedAtMs = timestampMs;
          }
          completedAtMs = undefined;
        } else if (
          incoming.status === "done" ||
          incoming.status === "failed" ||
          incoming.status === "skipped"
        ) {
          if (!startedAtMs) {
            startedAtMs = fallbackStartMs;
          }
          if (!completedAtMs || prev?.status !== incoming.status) {
            completedAtMs = timestampMs;
            anyNewlyCompleted = true;
          }
        } else {
          completedAtMs = undefined;
        }

        return {
          ...incoming,
          ...(startedAtMs !== undefined ? { startedAtMs } : {}),
          ...(completedAtMs !== undefined ? { completedAtMs } : {}),
        };
      });

      if (anyNewlyCompleted) {
        state.lastStepCompletedAtMs = timestampMs;
      }

      const stats = computeStepStats(nextSteps);
      const nextEndedAtMs =
        stats.allDone || stats.failed > 0
          ? anyNewlyCompleted
            ? timestampMs
            : (prevStepsEndedAtMs ?? timestampMs)
          : null;
      return finalizeDiff(nextSteps, nextEndedAtMs);
    }

    if (update.kind === "task_create" && update.title) {
      if (!state.stepsStartedAtMs) {
        state.stepsStartedAtMs = timestampMs;
        state.lastStepCompletedAtMs = timestampMs;
      }
      const id = update.taskId ?? `task-${state.steps.length + 1}`;
      const status: StepStatus = update.status ?? "pending";
      const existingIdx = state.steps.findIndex(
        (s) =>
          s.id === id ||
          (update.callId !== undefined &&
            (s.id === update.callId || s.callId === update.callId)),
      );
      let nextSteps: TrackedStep[];
      let statusChangedToTerminal = false;
      if (existingIdx >= 0) {
        const prev = state.steps[existingIdx];
        const nextStatus: StepStatus = update.status ?? prev.status;
        let startedAtMs = prev.startedAtMs;
        let completedAtMs = prev.completedAtMs;
        if (nextStatus === "in_progress") {
          if (!startedAtMs) startedAtMs = timestampMs;
          completedAtMs = undefined;
        } else if (nextStatus === "pending") {
          completedAtMs = undefined;
        } else if (
          (nextStatus === "done" || nextStatus === "failed" || nextStatus === "skipped") &&
          (!completedAtMs || prev.status !== nextStatus)
        ) {
          if (!startedAtMs) startedAtMs = state.lastStepCompletedAtMs ?? timestampMs;
          completedAtMs = timestampMs;
          state.lastStepCompletedAtMs = timestampMs;
          statusChangedToTerminal = true;
        }
        const nextActiveLabel = update.activeLabel ?? prev.activeLabel;
        const nextCallId = update.callId ?? prev.callId;
        const nextStep: TrackedStep = {
          id,
          ...(nextCallId !== undefined ? { callId: nextCallId } : {}),
          title: update.title,
          ...(nextActiveLabel !== undefined ? { activeLabel: nextActiveLabel } : {}),
          status: nextStatus,
          ...(startedAtMs !== undefined ? { startedAtMs } : {}),
          ...(completedAtMs !== undefined ? { completedAtMs } : {}),
        };
        nextSteps = [...state.steps];
        nextSteps[existingIdx] = nextStep;
      } else {
        const isTerminal = status === "done" || status === "failed" || status === "skipped";
        if (isTerminal) statusChangedToTerminal = true;
        const nextStep: TrackedStep = {
          id,
          ...(update.callId !== undefined ? { callId: update.callId } : {}),
          title: update.title,
          ...(update.activeLabel ? { activeLabel: update.activeLabel } : {}),
          status,
          ...(status === "in_progress" ? { startedAtMs: timestampMs } : {}),
          ...(isTerminal
            ? {
                startedAtMs: state.lastStepCompletedAtMs ?? timestampMs,
                completedAtMs: timestampMs,
              }
            : {}),
        };
        nextSteps = [...state.steps, nextStep];
      }
      const stats = computeStepStats(nextSteps);
      const nextEndedAtMs =
        stats.allDone || stats.failed > 0
          ? statusChangedToTerminal
            ? timestampMs
            : (prevStepsEndedAtMs ?? timestampMs)
          : null;
      return finalizeDiff(nextSteps, nextEndedAtMs);
    }

    if (update.kind === "task_delete" && update.taskId) {
      const nextSteps = state.steps.filter((s) => s.id !== update.taskId);
      if (nextSteps.length === state.steps.length) {
        return prevSource !== state.source || prevPlanNote !== state.planNote;
      }
      const stats = computeStepStats(nextSteps);
      const nextEndedAtMs =
        nextSteps.length === 0
          ? null
          : stats.allDone || stats.failed > 0
            ? (prevStepsEndedAtMs ?? timestampMs)
            : null;
      return finalizeDiff(nextSteps, nextEndedAtMs);
    }

    if (update.kind === "task_update" && update.taskId) {
      const idx = state.steps.findIndex((s) => s.id === update.taskId);
      if (idx < 0) {
        if (!update.title) {
          return prevSource !== state.source || prevPlanNote !== state.planNote;
        }
        const status: StepStatus = update.status ?? "pending";
        if (!state.stepsStartedAtMs) {
          state.stepsStartedAtMs = timestampMs;
          state.lastStepCompletedAtMs = timestampMs;
        }
        const isTerminal = status === "done" || status === "failed" || status === "skipped";
        const nextSteps: TrackedStep[] = [
          ...state.steps,
          {
            id: update.taskId,
            title: update.title,
            ...(update.activeLabel ? { activeLabel: update.activeLabel } : {}),
            status,
            ...(status === "in_progress" ? { startedAtMs: timestampMs } : {}),
            ...(isTerminal
              ? { startedAtMs: state.lastStepCompletedAtMs ?? timestampMs, completedAtMs: timestampMs }
              : {}),
          },
        ];
        const stats = computeStepStats(nextSteps);
        const nextEndedAtMs =
          stats.allDone || stats.failed > 0
            ? isTerminal
              ? timestampMs
              : (prevStepsEndedAtMs ?? timestampMs)
            : null;
        return finalizeDiff(nextSteps, nextEndedAtMs);
      }
      const prev = state.steps[idx];
      const nextStatus = update.status ?? prev.status;
      let startedAtMs = prev.startedAtMs;
      let completedAtMs = prev.completedAtMs;
      let statusChangedToTerminal = false;

      if (nextStatus === "in_progress") {
        if (!startedAtMs) {
          startedAtMs = timestampMs;
        }
        completedAtMs = undefined;
      } else if (nextStatus === "pending") {
        completedAtMs = undefined;
      } else if (
        (nextStatus === "done" || nextStatus === "failed" || nextStatus === "skipped") &&
        (!completedAtMs || prev.status !== nextStatus)
      ) {
        if (!startedAtMs) startedAtMs = state.lastStepCompletedAtMs ?? timestampMs;
        completedAtMs = timestampMs;
        state.lastStepCompletedAtMs = timestampMs;
        statusChangedToTerminal = true;
      }

      const {
        startedAtMs: _prevStarted,
        completedAtMs: _prevCompleted,
        activeLabel: _prevActiveLabel,
        ...restPrev
      } = prev;
      const nextActiveLabel = update.activeLabel ?? _prevActiveLabel;
      const updated: TrackedStep = {
        ...restPrev,
        title: update.title ?? prev.title,
        ...(nextActiveLabel !== undefined ? { activeLabel: nextActiveLabel } : {}),
        status: nextStatus,
        ...(startedAtMs !== undefined ? { startedAtMs } : {}),
        ...(completedAtMs !== undefined ? { completedAtMs } : {}),
      };
      const copy = [...state.steps];
      copy[idx] = updated;

      const stats = computeStepStats(copy);
      const nextEndedAtMs =
        stats.allDone || stats.failed > 0
          ? statusChangedToTerminal
            ? timestampMs
            : (prevStepsEndedAtMs ?? timestampMs)
          : null;
      return finalizeDiff(copy, nextEndedAtMs);
    }

    return prevSource !== state.source || prevPlanNote !== state.planNote;
  }

  private applyToolActivity(
    state: InternalAgentState,
    item: ToolCallTimelineItem,
    timestampMs: number,
  ): boolean {
    if (isProgressToolCall(item)) return false;
    const descriptor = describeToolCall(item);
    if (!descriptor) return false;

    if (item.status !== "running") {
      state.frozenActionCallIds.delete(item.callId);
    }

    let changed = false;
    const existingIdx = state.recentActions.findIndex((a) => a.callId === item.callId);
    if (existingIdx >= 0) {
      const prev = state.recentActions[existingIdx];
      const endedAtMs =
        item.status === "running" ? undefined : prev.endedAtMs ?? timestampMs;
      const sameAction =
        prev.toolName === descriptor.toolName &&
        prev.kind === descriptor.kind &&
        prev.category === descriptor.category &&
        prev.shortTarget === descriptor.shortTarget &&
        prev.status === descriptor.status &&
        prev.endedAtMs === endedAtMs;
      if (!sameAction) {
        const nextActions = [...state.recentActions];
        nextActions[existingIdx] = {
          ...descriptor,
          startedAtMs: prev.startedAtMs,
          ...(endedAtMs !== undefined ? { endedAtMs } : {}),
        };
        state.recentActions = nextActions;
        changed = true;
      }
    } else {
      const endedAtMs = item.status === "running" ? undefined : timestampMs;
      state.recentActions = [
        ...state.recentActions.slice(-(MAX_RECENT_ACTIONS - 1)),
        {
          ...descriptor,
          startedAtMs: timestampMs,
          ...(endedAtMs !== undefined ? { endedAtMs } : {}),
        },
      ];
      changed = true;
    }

    if (item.status === "running") {
      if (state.currentPhase !== "tool" || state.phaseStartedAtMs === null) {
        state.currentPhase = "tool";
        state.phaseStartedAtMs = timestampMs;
        changed = true;
      }
    } else if (isAgentActiveStatus(state.agentStatus)) {
      const stillRunning = state.recentActions.some((a) => a.status === "running");
      if (stillRunning) {
        if (state.currentPhase !== "tool") {
          state.currentPhase = "tool";
          changed = true;
        }
      } else if (state.currentPhase !== "thinking") {
        state.currentPhase = "thinking";
        state.phaseStartedAtMs = Math.max(state.phaseStartedAtMs ?? 0, timestampMs);
        changed = true;
      }
    }

    return changed;
  }

  private rebuildSnapshot(state: InternalAgentState): void {
    state.revision += 1;
    const isRunning = isAgentActiveStatus(state.agentStatus);
    const currentPhase = isRunning ? state.currentPhase : "idle";
    const locale = this.getLocale();
    let currentAction: TrackedActivity | null = null;
    for (let i = state.recentActions.length - 1; i >= 0; i -= 1) {
      if (state.recentActions[i].status === "running") {
        currentAction = state.recentActions[i];
        break;
      }
    }
    if (!currentAction && state.recentActions.length > 0 && isRunning) {
      currentAction = state.recentActions[state.recentActions.length - 1];
    }

    const effectiveSource: ProgressSource | null =
      state.source ??
      (state.recentActions.length > 0 || state.hadThinking || state.hadResponse || isRunning
        ? "live_activity"
        : null);

    const prevDeps = state.cachedStageDeps;
    const stageDepsChanged =
      !prevDeps ||
      prevDeps.steps !== state.steps ||
      prevDeps.recentActions !== state.recentActions ||
      prevDeps.currentPhase !== currentPhase ||
      prevDeps.agentStatus !== state.agentStatus ||
      prevDeps.lastTurnOutcome !== state.lastTurnOutcome ||
      prevDeps.hadThinking !== state.hadThinking ||
      prevDeps.hadResponse !== state.hadResponse ||
      prevDeps.turnStartedAtMs !== state.turnStartedAtMs ||
      prevDeps.turnEndedAtMs !== state.turnEndedAtMs ||
      prevDeps.thinkingStartedAtMs !== state.thinkingStartedAtMs ||
      prevDeps.responseStartedAtMs !== state.responseStartedAtMs ||
      prevDeps.phaseStartedAtMs !== state.phaseStartedAtMs ||
      prevDeps.locale !== locale;

    if (stageDepsChanged) {
      const stepStats =
        state.steps === state.cachedStepsRef
          ? state.cachedStepStats
          : state.steps.length > 0
            ? computeStepStats(state.steps)
            : EMPTY_STEP_STATS;
      const synthesizedStages: readonly SynthesizedStage[] =
        state.steps.length === 0 &&
        (state.recentActions.length > 0 || state.hadThinking || state.hadResponse || isRunning)
          ? synthesizeStagesFromActivities(state.recentActions, {
              isRunning,
              currentPhase,
              turnStartedAtMs: state.turnStartedAtMs,
              turnEndedAtMs: state.turnEndedAtMs,
              hadThinking: state.hadThinking,
              hadResponse: state.hadResponse,
              thinkingStartedAtMs: state.thinkingStartedAtMs,
              responseStartedAtMs: state.responseStartedAtMs,
              phaseStartedAtMs: state.phaseStartedAtMs,
              turnFailed: state.lastTurnOutcome === "failed" || state.agentStatus === "error",
              turnCanceled: state.lastTurnOutcome === "canceled",
              copy: getCopy(locale),
            })
          : EMPTY_STAGES;
      const effectiveStats =
        state.steps.length > 0
          ? stepStats
          : synthesizedStages.length > 0
            ? computeStepStats(synthesizedStages)
            : EMPTY_STEP_STATS;

      state.cachedStageDeps = {
        steps: state.steps,
        recentActions: state.recentActions,
        currentPhase,
        agentStatus: state.agentStatus,
        lastTurnOutcome: state.lastTurnOutcome,
        hadThinking: state.hadThinking,
        hadResponse: state.hadResponse,
        turnStartedAtMs: state.turnStartedAtMs,
        turnEndedAtMs: state.turnEndedAtMs,
        thinkingStartedAtMs: state.thinkingStartedAtMs,
        responseStartedAtMs: state.responseStartedAtMs,
        phaseStartedAtMs: state.phaseStartedAtMs,
        locale,
      };
      state.cachedSynthesizedStages = synthesizedStages;
      state.cachedStepsRef = state.steps;
      state.cachedStepStats = stepStats;
      state.cachedEffectiveStats = effectiveStats;
    }

    const waitingCount = state.waitingCount;
    const isWaitingBackground = !isRunning && waitingCount > 0;

    state.snapshot = {
      agentId: state.agentId,
      workspaceId: state.workspaceId,
      provider: state.provider,
      agentStatus: state.agentStatus,
      isRunning,
      waitingCount,
      heartbeatCount: state.heartbeatCount,
      isWaitingBackground,
      lastTurnOutcome: state.lastTurnOutcome,
      source: effectiveSource,
      steps: state.steps,
      planNote: state.planNote,
      turnStartedAtMs: state.turnStartedAtMs,
      turnEndedAtMs: state.turnEndedAtMs,
      stepsStartedAtMs: state.stepsStartedAtMs,
      stepsEndedAtMs: state.stepsEndedAtMs,
      hadThinking: state.hadThinking,
      hadResponse: state.hadResponse,
      thinkingStartedAtMs: state.thinkingStartedAtMs,
      responseStartedAtMs: state.responseStartedAtMs,
      phaseStartedAtMs: state.phaseStartedAtMs,
      currentPhase,
      currentAction,
      recentActions: state.recentActions,
      synthesizedStages: state.cachedSynthesizedStages,
      stepStats: state.cachedStepStats,
      effectiveStats: state.cachedEffectiveStats,
      locale,
      lastUpdatedAtMs: state.lastUpdatedAtMs,
      revision: state.revision,
    };
  }

  private emitRunningTickNow(): void {
    if (this.disposed || this.runningTickListeners.size === 0) return;
    const now = Date.now();
    const runningIds: string[] = [];
    for (const state of this.states.values()) {
      if (isAgentActiveStatus(state.agentStatus)) {
        runningIds.push(state.agentId);
      }
    }
    if (runningIds.length > 0) {
      for (const listener of this.runningTickListeners) {
        listener(runningIds, now);
      }
    } else {
      this.syncTicker();
    }
  }

  private syncTicker(): void {
    let anyRunning = false;
    if (this.runningTickListeners.size > 0 && !this.disposed && !this.documentHidden) {
      for (const state of this.states.values()) {
        if (isAgentActiveStatus(state.agentStatus)) {
          anyRunning = true;
          break;
        }
      }
    }

    if (anyRunning && !this.tickTimer && !this.disposed) {
      this.tickTimer = setInterval(() => {
        if (this.disposed) return;
        if (this.documentHidden || this.runningTickListeners.size === 0) {
          this.syncTicker();
          return;
        }
        this.emitRunningTickNow();
      }, 1000);
    } else if (!anyRunning && this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
  }

  private emitAgentById(agentId: string, workspaceId: string | null): void {
    const listeners = this.agentListeners.get(agentId);
    if (listeners) {
      for (const listener of listeners) {
        listener();
      }
    }
    for (const listener of this.agentChangeListeners) {
      listener(agentId);
    }
    this.emitWorkspace(workspaceId);
  }

  private emitAgent(state: InternalAgentState): void {
    this.emitAgentById(state.agentId, state.workspaceId);
  }

  private emitWorkspace(workspaceId: string | null): void {
    if (!workspaceId) return;
    const listeners = this.workspaceListeners.get(workspaceId);
    if (!listeners) return;
    for (const listener of listeners) {
      listener();
    }
  }
}
