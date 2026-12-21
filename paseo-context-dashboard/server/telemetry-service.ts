import type {
  PluginHandlerContext,
  PluginSubscriptionContext,
} from "@getpaseo/plugin/server";

type PaseoApi = PluginHandlerContext["paseo"];
import {
  isAntigravityProvider,
  normalizeFallbackUsageTokens,
  type ContextInspectorData,
  type SessionTelemetry,
} from "../shared/contracts.js";
import {
  evictAntigravityAgentCache,
  invalidateAntigravityPathCaches,
  readAntigravitySession,
} from "./adapters/antigravity.js";
import {
  evictClaudeAgentCache,
  invalidateClaudePathCaches,
  readClaudeSession,
} from "./adapters/claude.js";
import {
  evictCodexAgentCache,
  invalidateCodexPathCaches,
  readCodexSession,
} from "./adapters/codex.js";
import {
  computeCacheHitPct,
  computeRunwayEstimate,
  normalizeCategories,
  parseIsoMs,
  setBoundedCache,
  type AgentMatchHint,
  type ParsedSessionLog,
} from "./adapters/common.js";
import {
  backfillTtftFromTimeline,
  getLiveSpeedSnapshot,
  hasBackfilledTimelineFor,
  isTurnActive,
  observeAgentStream,
  onLiveStateChange,
  onStreamTelemetryHint,
  recordObservedOutputTokens,
  syncAgentLiveProvider,
} from "./live-tracker.js";
import { estimateCacheSavingsUsd, estimateCostUsd, formatModelLabel, resolveModelSpec } from "./model-catalog.js";

type ContextInspectorModule = typeof import("./context-inspector.js");
type GlobalAnalyticsModule = typeof import("./global-analytics.js");

let contextInspectorMod: ContextInspectorModule | null = null;
let contextInspectorPromise: Promise<ContextInspectorModule> | null = null;
let contextInspectorEpoch = 0;

function loadContextInspector(): Promise<ContextInspectorModule> {
  if (contextInspectorMod) return Promise.resolve(contextInspectorMod);
  if (!contextInspectorPromise) {
    const epoch = contextInspectorEpoch;
    const pending = import("./context-inspector.js").then(
      (mod) => {
        if (epoch === contextInspectorEpoch) {
          contextInspectorMod = mod;
        }
        return mod;
      },
      (err) => {
        if (contextInspectorPromise === pending) {
          contextInspectorPromise = null;
        }
        throw err;
      },
    );
    contextInspectorPromise = pending;
  }
  return contextInspectorPromise;
}

let globalAnalyticsMod: GlobalAnalyticsModule | null = null;
let globalAnalyticsPromise: Promise<GlobalAnalyticsModule> | null = null;
let globalAnalyticsEpoch = 0;

export function getLoadedGlobalAnalytics(): GlobalAnalyticsModule | null {
  return globalAnalyticsMod;
}

export function loadGlobalAnalytics(): Promise<GlobalAnalyticsModule> {
  if (globalAnalyticsMod) return Promise.resolve(globalAnalyticsMod);
  if (!globalAnalyticsPromise) {
    const epoch = globalAnalyticsEpoch;
    const pending = import("./global-analytics.js").then(
      (mod) => {
        if (epoch === globalAnalyticsEpoch) {
          mod.initGlobalAnalytics();
          globalAnalyticsMod = mod;
        }
        return mod;
      },
      (err) => {
        if (globalAnalyticsPromise === pending) {
          globalAnalyticsPromise = null;
        }
        throw err;
      },
    );
    globalAnalyticsPromise = pending;
  }
  return globalAnalyticsPromise;
}

export async function disposeLoadedGlobalAnalytics(): Promise<void> {
  const disposeEpoch = ++globalAnalyticsEpoch;
  const loaded = globalAnalyticsMod;
  const pending = globalAnalyticsPromise;
  globalAnalyticsMod = null;
  globalAnalyticsPromise = null;
  const mod = loaded ?? (pending ? await pending.catch(() => null) : null);
  if (mod && disposeEpoch === globalAnalyticsEpoch) {
    await mod.disposeGlobalAnalytics();
  }
}

const MAX_AGENT_CACHE_ENTRIES = 256;
const MAX_MODEL_CACHE_ENTRIES = 128;
const MAX_PROVIDER_MODEL_CONTEXT_ENTRIES = 256;
const PROVIDER_MODELS_CACHE_TTL_MS = 5 * 60_000;
const PROVIDER_MODELS_ERROR_BACKOFF_MS = 30_000;
const PROVIDER_MODELS_TIMEOUT_MS = 1_000;
const LIVE_PUSH_THROTTLE_MS = 600;
const SNAPSHOT_DISK_READ_COOLDOWN_MS = 3_000;

/**
 * Remember last positive contextWindowMaxTokens reported by live providers per agent and per (provider:model)
 * so idle/restarted sessions never abruptly jump to a smaller fallback denominator.
 */
const observedAgentMaxTokens = new Map<string, number>();
const observedModelMaxTokens = new Map<string, number>();

/**
 * Authoritative model `contextWindowMaxTokens` read from local daemon `paseo.providers.snapshot()`
 * metadata (read-only local metadata cache; NEVER invokes `listUsage()`).
 */
const providerModelContextWindows = new Map<string, number>();
let providerModelsFetchedAt = 0;
let providerModelsLastErrorAt = 0;
let providerModelsInFlight: Promise<void> | null = null;
let providerModelsEpoch = 0;

function resetProviderModelContextCache(): void {
  providerModelsEpoch += 1;
  providerModelContextWindows.clear();
  providerModelsFetchedAt = 0;
  providerModelsLastErrorAt = 0;
  providerModelsInFlight = null;
}

async function lookupProviderModelContextWindow(
  paseo: PaseoApi,
  provider: string,
  modelId: string | null,
): Promise<number | null> {
  if (!modelId) return null;
  const provKey = provider.toLowerCase().trim();
  const idKey = modelId.toLowerCase().trim();
  if (!provKey || !idKey) return null;
  const cacheKey = `${provKey}:${idKey}`;

  const now = Date.now();
  const isFresh =
    providerModelsFetchedAt > 0 && now - providerModelsFetchedAt < PROVIDER_MODELS_CACHE_TTL_MS;
  if (isFresh) {
    return providerModelContextWindows.get(cacheKey) ?? null;
  }

  const inErrorBackoff =
    providerModelsLastErrorAt > 0 && now - providerModelsLastErrorAt < PROVIDER_MODELS_ERROR_BACKOFF_MS;
  if (!inErrorBackoff && typeof paseo.providers?.snapshot === "function") {
    if (!providerModelsInFlight) {
      const epoch = providerModelsEpoch;
      const job = (async () => {
        let timeoutId: ReturnType<typeof setTimeout> | null = null;
        try {
          const timeoutPromise = new Promise<null>((resolve) => {
            timeoutId = setTimeout(() => resolve(null), PROVIDER_MODELS_TIMEOUT_MS);
            timeoutId.unref?.();
          });
          const res = (await Promise.race([
            paseo.providers.snapshot().catch(() => null),
            timeoutPromise,
          ])) as {
            entries?: Array<{
              provider?: string;
              models?: Array<{
                id?: string;
                aliases?: string[];
                contextWindowMaxTokens?: number;
              }>;
            }>;
            compactSnapshot?: {
              entries?: Array<{
                provider?: string;
                models?: Array<{
                  id?: string;
                  aliases?: string[];
                  contextWindowMaxTokens?: number;
                }>;
              }>;
            };
          } | null;

          if (epoch !== providerModelsEpoch) return;
          if (!res) {
            providerModelsLastErrorAt = Date.now();
            return;
          }

          const entries = Array.isArray(res.entries)
            ? res.entries
            : Array.isArray(res.compactSnapshot?.entries)
              ? res.compactSnapshot.entries
              : [];
          const nextEntries: Array<[string, number]> = [];
          for (const entry of entries) {
            const pId = typeof entry?.provider === "string" ? entry.provider.toLowerCase().trim() : "";
            if (!pId || !Array.isArray(entry.models)) continue;
            for (const m of entry.models) {
              const ctxMax = positiveInt(m?.contextWindowMaxTokens);
              if (ctxMax === null) continue;
              if (typeof m.id === "string" && m.id.trim()) {
                nextEntries.push([`${pId}:${m.id.toLowerCase().trim()}`, ctxMax]);
              }
              if (Array.isArray(m.aliases)) {
                for (const alias of m.aliases) {
                  if (typeof alias === "string" && alias.trim()) {
                    nextEntries.push([`${pId}:${alias.toLowerCase().trim()}`, ctxMax]);
                  }
                }
              }
            }
          }
          providerModelContextWindows.clear();
          for (const [k, v] of nextEntries) {
            setBoundedCache(providerModelContextWindows, k, v, MAX_PROVIDER_MODEL_CONTEXT_ENTRIES);
          }
          providerModelsFetchedAt = Date.now();
          providerModelsLastErrorAt = 0;
        } catch {
          if (epoch === providerModelsEpoch) {
            providerModelsLastErrorAt = Date.now();
          }
        } finally {
          if (timeoutId !== null) clearTimeout(timeoutId);
        }
      })();
      providerModelsInFlight = job;
      try {
        await job;
      } finally {
        if (providerModelsInFlight === job) {
          providerModelsInFlight = null;
        }
      }
    } else {
      await providerModelsInFlight;
    }
  }

  return providerModelContextWindows.get(cacheKey) ?? null;
}

interface CachedTelemetryEntry {
  telemetry: SessionTelemetry;
  hasLogSpeed: boolean;
  basePeakTokPerSec: number | null;
  baseLastTurnTokPerSec: number | null;
  baseAvgTokPerSec: number | null;
  baseE2eTokPerSec: number | null;
  baseTtftMs: number | null;
  baseP50TtftMs: number | null;
  baseLastDurationMs: number | null;
  baseTotalWallMs: number;
  baseTotalDecodeMs: number;
  baseTotalWaitMs: number;
  baseTotalToolMs: number;
  baseSampledOutputTokens: number;
  baseSampleCount: number;
  baseHistory: number[];
}

const latestTelemetryCache = new Map<string, CachedTelemetryEntry>();

// ---------------------------------------------------------------------------
// Shared server-side agent snapshot cache (eliminates per-poll fetch_agent_request)
// ---------------------------------------------------------------------------

const agentSnapshots = new Map<string, Record<string, unknown>>();
const agentSnapshotListeners = new Map<string, Set<() => void>>();

let watcherStarted = false;
let watcherTimeoutCancel: (() => void) | null = null;
let initialAgentListPromise: Promise<void> | null = null;

interface ActiveSubscriberEntry {
  agentId: string;
  trigger: (delayMs?: number, force?: boolean) => void;
  pushDirect: (data: SessionTelemetry) => void;
  resetStream: () => void;
  dispose: () => void;
}
const activeSubscribers = new Map<string, Set<ActiveSubscriberEntry>>();

function resolveThinkingOptionId(raw: Record<string, unknown>): string | null {
  if (typeof raw.effectiveThinkingOptionId === "string" && raw.effectiveThinkingOptionId.trim()) {
    return raw.effectiveThinkingOptionId;
  }
  if (typeof raw.thinkingOptionId === "string" && raw.thinkingOptionId.trim()) {
    return raw.thinkingOptionId;
  }
  return null;
}

function extractSnapshotChangeKey(raw: Record<string, unknown>): string {
  const lu = raw.lastUsage as Record<string, unknown> | null | undefined;
  const persistence = raw.persistence as Record<string, unknown> | null | undefined;
  const runtimeInfo = raw.runtimeInfo as Record<string, unknown> | null | undefined;
  const { sessionId, nativeHandle } = extractPersistenceIds(raw);
  return JSON.stringify([
    raw.provider ?? null,
    raw.status ?? null,
    raw.updatedAt ?? null,
    raw.model ?? null,
    resolveThinkingOptionId(raw),
    raw.title ?? null,
    sessionId,
    nativeHandle,
    persistence?.sessionId ?? null,
    persistence?.nativeHandle ?? null,
    runtimeInfo?.sessionId ?? null,
    lu?.inputTokens ?? null,
    lu?.cachedInputTokens ?? null,
    lu?.outputTokens ?? null,
    lu?.contextWindowUsedTokens ?? null,
    lu?.contextWindowMaxTokens ?? null,
    lu?.totalCostUsd ?? null,
  ]);
}

/**
 * Key scoped to `status`, provider/model/session identity, and `lastUsage` changes so
 * mid-chat provider switches immediately refresh telemetry while non-usage metadata churn
 * (e.g. `updatedAt` or `title` ticks) never triggers unnecessary JSONL disk re-parses.
 */
function extractUsageOrStatusKey(raw: Record<string, unknown> | null | undefined): string {
  if (!raw) return "";
  const lu = raw.lastUsage as Record<string, unknown> | null | undefined;
  const persistence = raw.persistence as Record<string, unknown> | null | undefined;
  const runtimeInfo = raw.runtimeInfo as Record<string, unknown> | null | undefined;
  const { sessionId, nativeHandle } = extractPersistenceIds(raw);
  return JSON.stringify([
    raw.provider ?? null,
    raw.model ?? null,
    resolveThinkingOptionId(raw),
    sessionId,
    nativeHandle,
    persistence?.sessionId ?? null,
    persistence?.nativeHandle ?? null,
    runtimeInfo?.sessionId ?? null,
    raw.status ?? null,
    lu?.inputTokens ?? null,
    lu?.cachedInputTokens ?? null,
    lu?.outputTokens ?? null,
    lu?.contextWindowUsedTokens ?? null,
    lu?.contextWindowMaxTokens ?? null,
    lu?.totalCostUsd ?? null,
  ]);
}

function notifyAgentSnapshotListeners(agentId: string): void {
  const set = agentSnapshotListeners.get(agentId);
  if (!set) return;
  for (const fn of set) {
    try {
      fn();
    } catch {
      // ignore
    }
  }
}

export function onAgentSnapshotChange(agentId: string, listener: () => void): () => void {
  let set = agentSnapshotListeners.get(agentId);
  if (!set) {
    set = new Set();
    agentSnapshotListeners.set(agentId, set);
  }
  set.add(listener);
  return () => {
    set?.delete(listener);
    if (set && set.size === 0) {
      agentSnapshotListeners.delete(agentId);
    }
  };
}

const MAX_AGENT_SNAPSHOT_ENTRIES = 400;

function isAgentSnapshotComplete(snap: Record<string, unknown> | null | undefined): boolean {
  if (!snap) return false;
  const hasCwd = typeof snap.cwd === "string" && snap.cwd.length > 0;
  const hasPersistence = snap.persistence != null && typeof snap.persistence === "object";
  return hasCwd || hasPersistence;
}

export function hasCompleteAgentSnapshot(agentId: string): boolean {
  return isAgentSnapshotComplete(agentSnapshots.get(agentId));
}

async function resolveAgentSnapshot(
  agentId: string,
  paseo: PaseoApi,
  forceRefresh: boolean,
  refreshMissingIdentity = false,
): Promise<Record<string, unknown> | null> {
  let snapshot: Record<string, unknown> | null = !forceRefresh
    ? (agentSnapshots.get(agentId) ?? null)
    : null;
  if (isAgentSnapshotComplete(snapshot)) {
    if (!refreshMissingIdentity) {
      return snapshot;
    }
    const ids = extractPersistenceIds(snapshot!);
    if (ids.sessionId || ids.nativeHandle) {
      return snapshot;
    }
  }

  const handle = paseo.agents.ref(agentId);
  const cur = !forceRefresh
    ? (handle.current() as unknown as Record<string, unknown> | null)
    : null;
  if (cur && isAgentSnapshotComplete(cur)) {
    const curIds = extractPersistenceIds(cur);
    if (!refreshMissingIdentity || curIds.sessionId || curIds.nativeHandle) {
      setBoundedCache(agentSnapshots, agentId, cur, MAX_AGENT_SNAPSHOT_ENTRIES);
      return cur;
    }
  }

  try {
    const refreshed = await handle.refresh();
    if (refreshed?.agent) {
      const full = refreshed.agent as unknown as Record<string, unknown>;
      setBoundedCache(agentSnapshots, agentId, full, MAX_AGENT_SNAPSHOT_ENTRIES);
      return full;
    }
    if (cur) {
      setBoundedCache(agentSnapshots, agentId, cur, MAX_AGENT_SNAPSHOT_ENTRIES);
      return cur;
    }
  } catch {
    if (cur) {
      setBoundedCache(agentSnapshots, agentId, cur, MAX_AGENT_SNAPSHOT_ENTRIES);
      return cur;
    }
  }
  return snapshot ?? agentSnapshots.get(agentId) ?? null;
}

export function seedAgentSnapshot(agentId: string, rawAgent: Record<string, unknown>): void {
  const prev = agentSnapshots.get(agentId);
  if (typeof rawAgent.provider === "string" && rawAgent.provider) {
    syncAgentLiveProvider(agentId, rawAgent.provider);
  }
  const changed = !prev || extractSnapshotChangeKey(prev) !== extractSnapshotChangeKey(rawAgent);
  setBoundedCache(agentSnapshots, agentId, rawAgent, MAX_AGENT_SNAPSHOT_ENTRIES);
  if (changed) {
    notifyAgentSnapshotListeners(agentId);
  }
}

const CLEARABLE_SNAPSHOT_FIELDS = [
  "persistence",
  "runtimeInfo",
  "lastUsage",
  "model",
  "effectiveThinkingOptionId",
  "thinkingOptionId",
  "title",
] as const;

export interface MergeSnapshotOptions {
  /** Ignore incoming snapshot when server already holds an equal or newer `updatedAt`. */
  rejectIfNotNewer?: boolean;
  /** Ignore incoming snapshot when server already holds a strictly newer `updatedAt`. */
  rejectIfOlder?: boolean;
  /** Treat omitted/undefined clearable optional fields as `null` rather than retaining stale nested values. */
  replaceClearedFields?: boolean;
}

export function mergeAgentSnapshotPatch(
  agentId: string,
  patch: Record<string, unknown>,
  options?: MergeSnapshotOptions,
): boolean {
  const prev = agentSnapshots.get(agentId);
  if (prev && (options?.rejectIfNotNewer || options?.rejectIfOlder)) {
    const prevMs = parseIsoMs(prev.updatedAt);
    if (prevMs !== null) {
      const nextMs = parseIsoMs(patch.updatedAt);
      if (options.rejectIfNotNewer && (nextMs === null || nextMs <= prevMs)) {
        return false;
      }
      if (options.rejectIfOlder && nextMs !== null && nextMs < prevMs) {
        return false;
      }
    }
  }
  const merged: Record<string, unknown> = prev ? { ...prev, ...patch } : { ...patch };
  if (options?.replaceClearedFields) {
    for (const field of CLEARABLE_SNAPSHOT_FIELDS) {
      if (!(field in patch) || patch[field] === undefined) {
        merged[field] = null;
      }
    }
  }
  seedAgentSnapshot(agentId, merged);
  return true;
}

export function getCachedAgentOutputTokens(agentId: string): number | null {
  const snap = agentSnapshots.get(agentId);
  const lu = snap?.lastUsage as { outputTokens?: unknown } | null | undefined;
  return typeof lu?.outputTokens === "number" && Number.isFinite(lu.outputTokens) && lu.outputTokens >= 0
    ? lu.outputTokens
    : null;
}

export function removeAgentSnapshot(agentId: string): void {
  agentSnapshots.delete(agentId);
}

/**
 * One-shot agent snapshot bootstrap using `paseo.agents.list()` (WITHOUT `{ subscribe: {} }`).
 *
 * Keeping a long-lived server-side `list({ subscribe: {} })` handle causes Paseo 0.19.x daemon
 * shutdown to stall for the full 2,000 ms `SOFT_SHUTDOWN_TIMEOUT_MS` because `daemon.stop()`
 * calls `wsServer.prepareForShutdown()` (freezing ingress) before `pluginRuntime.stopAllPlugins()`,
 * leaving `paseo.dispose()` waiting on `subscription.release()`. Live agent updates are pushed
 * instead via lifecycle hooks (`agent.turn.before`/`after`/`close`/`archive`) and coalesced
 * `telemetry.sync-snapshot` hints from the client-side `agents.subscribe()` listener.
 */
export function ensureServerAgentWatcher(paseo: PaseoApi): Promise<void> {
  if (watcherStarted && initialAgentListPromise) {
    return initialAgentListPromise;
  }
  watcherStarted = true;

  initialAgentListPromise = (async () => {
    let timedOut = false;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    const cancelTimeout = () => {
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
        timeoutId = null;
      }
      if (watcherTimeoutCancel === cancelTimeout) {
        watcherTimeoutCancel = null;
      }
    };
    watcherTimeoutCancel?.();
    watcherTimeoutCancel = cancelTimeout;
    try {
      const listPromise = paseo.agents.list({
        scope: "active",
        includeBackground: false,
        sort: [{ key: "updated_at", direction: "desc" }],
        page: { limit: 100 },
      });
      const attached = listPromise.then(
        (result) => {
          if (!watcherStarted || timedOut) {
            return null;
          }
          const entries = result.entries as unknown as Array<{
            agent?: Record<string, unknown> & { id?: string };
            id?: string;
          }>;
          for (const entry of entries) {
            const a = (entry.agent ?? entry) as Record<string, unknown> & {
              id?: string;
              archivedAt?: string | null;
            };
            if (a && typeof a.id === "string" && a.id && !a.archivedAt) {
              setBoundedCache(agentSnapshots, a.id, a, MAX_AGENT_SNAPSHOT_ENTRIES);
            }
          }
          return result;
        },
        () => null,
      );

      const timeoutPromise = new Promise<null>((resolve) => {
        timeoutId = setTimeout(() => {
          timedOut = true;
          resolve(null);
        }, 2_000);
        timeoutId.unref?.();
      });

      await Promise.race([attached, timeoutPromise]);
      if (timedOut) {
        // Allow future calls to retry initial snapshot seeding instead of staying empty.
        watcherStarted = false;
        initialAgentListPromise = null;
      }
    } catch {
      watcherStarted = false;
      initialAgentListPromise = null;
    } finally {
      cancelTimeout();
    }
  })();

  return initialAgentListPromise;
}

/**
 * Push an already-computed SessionTelemetry snapshot directly to active subscribers of `agentId`
 * without triggering duplicate disk JSONL re-reads.
 */
export function pushTelemetryToSubscribers(agentId: string, data: SessionTelemetry): void {
  const set = activeSubscribers.get(agentId);
  if (!set) return;
  for (const entry of set) {
    entry.pushDirect(data);
  }
}

/**
 * Schedules a lightweight full telemetry re-read for active UI subscribers of `agentId`
 * (e.g. right after `agent.turn.after` so final flushed transcript entries appear promptly).
 */
export function triggerSubscribersRefresh(agentId: string, delayMs = 250): void {
  const set = activeSubscribers.get(agentId);
  if (!set) return;
  for (const entry of set) {
    entry.trigger(delayMs, false);
  }
}

/**
 * Recomputes live speed and status on the cached telemetry snapshot in memory (zero disk I/O).
 */
export function buildLiveOnlyTelemetry(agentId: string): SessionTelemetry | null {
  const cached = latestTelemetryCache.get(agentId);
  if (!cached) return null;

  const snap = agentSnapshots.get(agentId);
  if (typeof snap?.provider === "string" && snap.provider && snap.provider !== cached.telemetry.provider) {
    return null;
  }
  const live = getLiveSpeedSnapshot(agentId);
  const snapStatus =
    typeof snap?.status === "string"
      ? snap.status
      : isTurnActive(agentId)
        ? "running"
        : cached.telemetry.status;

  const hasLogSpeed = cached.hasLogSpeed;
  const isActivelyStreaming = live.isStreaming && live.liveTokPerSec !== null;
  const mergedHistory = hasLogSpeed ? cached.baseHistory : live.speedHistory;
  const peakCandidates = [
    cached.basePeakTokPerSec,
    hasLogSpeed ? null : live.peakTokPerSec,
    isActivelyStreaming ? live.liveTokPerSec : null,
  ].filter((v): v is number => typeof v === "number" && v > 0);
  const peakTokPerSec = peakCandidates.length > 0 ? Math.max(...peakCandidates) : null;
  const lastTurnSpeed = hasLogSpeed
    ? cached.baseLastTurnTokPerSec
    : (live.lastTurnTokPerSec ?? cached.baseLastTurnTokPerSec);
  const avgDecodeSpeed = cached.baseAvgTokPerSec ?? live.avgTokPerSec ?? lastTurnSpeed;
  const e2eSpeed = cached.baseE2eTokPerSec ?? live.e2eTokPerSec ?? avgDecodeSpeed;
  const ttftMs = live.ttftMs ?? cached.baseTtftMs;
  const p50TtftMs = live.p50TtftMs ?? cached.baseP50TtftMs ?? ttftMs;

  const next: SessionTelemetry = {
    ...cached.telemetry,
    status: snapStatus,
    speed: {
      liveTokPerSec: isActivelyStreaming ? live.liveTokPerSec : null,
      lastTurnTokPerSec: lastTurnSpeed,
      avgTokPerSec: avgDecodeSpeed,
      e2eTokPerSec: e2eSpeed,
      peakTokPerSec,
      ttftMs,
      p50TtftMs,
      lastDurationMs: hasLogSpeed
        ? (cached.baseLastDurationMs ?? live.lastDurationMs)
        : (live.lastDurationMs ?? cached.baseLastDurationMs),
      totalWallMs: hasLogSpeed ? cached.baseTotalWallMs : live.totalWallMs,
      totalDecodeMs: hasLogSpeed ? cached.baseTotalDecodeMs : live.totalDecodeMs,
      totalWaitMs: hasLogSpeed ? cached.baseTotalWaitMs : Math.max(0, live.totalWallMs - live.totalDecodeMs),
      totalToolMs: cached.baseTotalToolMs,
      sampledOutputTokens: hasLogSpeed ? cached.baseSampledOutputTokens : live.sampledOutputTokens,
      sampleCount: hasLogSpeed ? cached.baseSampleCount : live.sampleCount,
      history: mergedHistory,
      isStreaming: isActivelyStreaming,
      estimated: isActivelyStreaming,
    },
    updatedAt: new Date().toISOString(),
  };

  cached.telemetry = next;
  return next;
}

export function disposeTelemetryService(): void {
  watcherStarted = false;
  initialAgentListPromise = null;
  watcherTimeoutCancel?.();
  watcherTimeoutCancel = null;

  // Actively abort and clean up all active subscribers (timers, listeners, stream observers)
  for (const set of [...activeSubscribers.values()]) {
    for (const entry of [...set]) {
      entry.dispose();
    }
  }
  activeSubscribers.clear();
  agentSnapshots.clear();
  agentSnapshotListeners.clear();
  latestTelemetryCache.clear();
  observedAgentMaxTokens.clear();
  observedModelMaxTokens.clear();
  resetProviderModelContextCache();
  invalidateAllCaches();
  contextInspectorEpoch += 1;
  const pendingInspector = contextInspectorMod ? null : contextInspectorPromise;
  contextInspectorMod = null;
  contextInspectorPromise = null;
  if (pendingInspector) {
    void pendingInspector.then((mod) => mod.clearInspectorCache()).catch(() => {});
  }
}

function positiveInt(val: unknown): number | null {
  return typeof val === "number" && Number.isFinite(val) && val > 0 ? Math.round(val) : null;
}

function unwrapSessionIdValue(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("plugin:")) {
    try {
      const parsed = JSON.parse(trimmed.slice("plugin:".length)) as {
        sessionId?: unknown;
        conversationId?: unknown;
        data?: { sessionId?: unknown; conversationId?: unknown };
      };
      const inner =
        parsed?.data?.sessionId ??
        parsed?.data?.conversationId ??
        parsed?.sessionId ??
        parsed?.conversationId;
      if (typeof inner === "string" && inner.trim().length > 0) {
        return inner.trim();
      }
    } catch {
      // ignore malformed plugin persistence envelope
    }
  }
  return trimmed;
}

export function invalidateAllCaches(): void {
  invalidateAntigravityPathCaches();
  invalidateClaudePathCaches();
  invalidateCodexPathCaches();
  resetProviderModelContextCache();
  contextInspectorMod?.clearInspectorCache();
}

export function invalidateAgentCaches(agentId: string): void {
  latestTelemetryCache.delete(agentId);
  evictAntigravityAgentCache(agentId, { invalidateParsedFile: true });
  evictClaudeAgentCache(agentId, { invalidateParsedFile: true });
  evictCodexAgentCache(agentId, { invalidateParsedFile: true });
  contextInspectorMod?.evictInspectorCache(agentId);
}

export function evictAgentTelemetryState(
  agentId: string,
  options?: { preserveSubscribers?: boolean },
): void {
  const keyPrefix = `${agentId}:`;
  for (const key of [...observedAgentMaxTokens.keys()]) {
    if (key === agentId || key.startsWith(keyPrefix)) {
      observedAgentMaxTokens.delete(key);
    }
  }
  latestTelemetryCache.delete(agentId);
  agentSnapshots.delete(agentId);
  if (options?.preserveSubscribers) {
    // Agent runtime went idle/closed while UI tab/subscription is still open:
    // detach stream handles cleanly so subscribers automatically reattach when the user resumes chatting.
    const subs = activeSubscribers.get(agentId);
    if (subs) {
      for (const sub of subs) {
        sub.resetStream();
      }
    }
  } else {
    agentSnapshotListeners.delete(agentId);
  }
  evictAntigravityAgentCache(agentId);
  evictClaudeAgentCache(agentId);
  evictCodexAgentCache(agentId);
  contextInspectorMod?.evictInspectorCache(agentId);
}

function extractPersistenceIds(agent: Record<string, unknown>): {
  sessionId: string | null;
  nativeHandle: string | null;
} {
  const persistence = agent.persistence as Record<string, unknown> | null | undefined;
  const runtimeInfo = agent.runtimeInfo as Record<string, unknown> | null | undefined;
  const meta = persistence?.metadata as Record<string, unknown> | null | undefined;
  const pluginPersist = meta?.pluginProviderPersistence as Record<string, unknown> | null | undefined;
  const pluginPersistData = pluginPersist?.data as Record<string, unknown> | null | undefined;
  const directData = persistence?.data as Record<string, unknown> | null | undefined;

  const sessionId =
    unwrapSessionIdValue(pluginPersistData?.sessionId) ??
    unwrapSessionIdValue(pluginPersistData?.conversationId) ??
    unwrapSessionIdValue(persistence?.sessionId) ??
    unwrapSessionIdValue(directData?.conversationId) ??
    unwrapSessionIdValue(directData?.sessionId) ??
    unwrapSessionIdValue(runtimeInfo?.sessionId) ??
    null;
  const nativeHandle = unwrapSessionIdValue(persistence?.nativeHandle);
  return { sessionId, nativeHandle };
}

export interface GetAgentTelemetryOptions {
  forceRefresh?: boolean;
  /**
   * Whether `timeline.refetch()` may be invoked to backfill historical TTFT.
   * Must be `false` for passive background subscriptions on idle agents so we NEVER
   * wake evicted idle agent runtimes from persistence in Paseo Daemon.
   */
  allowTimelineBackfill?: boolean;
  /**
   * Whether `getTodayAndMonthSummary` may trigger a full 3-provider directory discovery scan.
   * Must remain `false` for routine `getAgentTelemetry` / popover calls; full discovery runs
   * only when opening Global Insights or refreshing Global Dashboard.
   */
  allowRecentDiscovery?: boolean;
  /**
   * Whether to dynamically load `global-analytics.js` and read disk index for daily/monthly
   * token & cost totals. Only needed when the user opens the Token/Unified popover; passive
   * composer pill subscriptions keep this `false` so `global-analytics.js` stays unloaded at boot.
   */
  includeTotalsSummary?: boolean;
  /**
   * When true, refreshes the daemon agent snapshot if the cached snapshot is missing
   * persistence session IDs (`sessionId` / `nativeHandle`). Only set for actively running
   * or initializing sessions so evicted idle agents are never woken.
   */
  refreshMissingIdentity?: boolean;
}

export async function getAgentTelemetry(
  agentId: string,
  paseo: PaseoApi,
  options: boolean | GetAgentTelemetryOptions = false,
): Promise<SessionTelemetry> {
  const opts: GetAgentTelemetryOptions =
    typeof options === "boolean"
      ? {
          forceRefresh: options,
          allowTimelineBackfill: true,
          allowRecentDiscovery: false,
        }
      : options;
  const forceRefresh = opts.forceRefresh === true;

  // Skip the blocking `paseo.agents.list()` bootstrap round-trip when the client or hook
  // already supplied a complete snapshot for this agent (saves up to 2,000 ms on cold boot).
  if (forceRefresh || !isAgentSnapshotComplete(agentSnapshots.get(agentId))) {
    await ensureServerAgentWatcher(paseo);
  }

  const snapshot = await resolveAgentSnapshot(
    agentId,
    paseo,
    forceRefresh,
    opts.refreshMissingIdentity === true,
  );

  const rawAgent = snapshot ?? {};
  const provider = typeof rawAgent.provider === "string" ? rawAgent.provider : "unknown";
  const cwd = typeof rawAgent.cwd === "string" ? rawAgent.cwd : "";
  const status = typeof rawAgent.status === "string" ? rawAgent.status : "idle";
  const agentModel = typeof rawAgent.model === "string" ? rawAgent.model : null;
  const thinkingOptionId = resolveThinkingOptionId(rawAgent);
  const createdAt =
    typeof rawAgent.createdAt === "string" ? rawAgent.createdAt : new Date().toISOString();
  const updatedAt =
    typeof rawAgent.updatedAt === "string" ? rawAgent.updatedAt : new Date().toISOString();
  const title = typeof rawAgent.title === "string" ? rawAgent.title : null;
  const { sessionId, nativeHandle } = extractPersistenceIds(rawAgent);

  const hint: AgentMatchHint = {
    agentId,
    provider,
    cwd,
    title,
    createdAt,
    updatedAt,
    sessionId,
    nativeHandle,
  };

  let parsed: ParsedSessionLog | null = null;
  if (isAntigravityProvider(provider)) {
    parsed = await readAntigravitySession(hint).catch(() => null);
  } else if (provider === "claude") {
    parsed = await readClaudeSession(hint).catch(() => null);
  } else if (provider === "codex") {
    parsed = await readCodexSession(hint).catch(() => null);
  }

  const effectiveModelId = parsed?.modelId ?? agentModel;
  const modelLabel = formatModelLabel(provider, effectiveModelId, thinkingOptionId);
  const modelSpec = resolveModelSpec(provider, effectiveModelId);

  // Paseo runtime lastUsage fallback
  const lastUsage = (rawAgent.lastUsage ?? null) as {
    inputTokens?: number;
    cachedInputTokens?: number;
    outputTokens?: number;
    totalCostUsd?: number;
    contextWindowMaxTokens?: number;
    contextWindowUsedTokens?: number;
  } | null;
  syncAgentLiveProvider(agentId, provider);
  recordObservedOutputTokens(agentId, lastUsage?.outputTokens, provider);

  // Only backfill TTFT from Paseo timeline when explicitly requested (e.g. user opens popover)
  // OR once for an actively running agent (already resident in Daemon memory).
  // Antigravity Safety Guard: never wake evicted/idle Antigravity runtimes via timeline.refetch().
  const isIdleAntigravity = isAntigravityProvider(provider) && status !== "running";
  const shouldBackfillTimeline =
    !isIdleAntigravity &&
    ((opts.allowTimelineBackfill === true &&
      (parsed?.ttftMs == null || status === "running" || forceRefresh)) ||
      (status === "running" && !hasBackfilledTimelineFor(agentId, updatedAt)));

  const emptySummary = {
    dateKey: "",
    computedAtMs: 0,
    todayCostUsd: 0,
    todayTokens: 0,
    monthTokens: 0,
  };
  const summaryPromise = opts.includeTotalsSummary === true
    ? loadGlobalAnalytics()
        .then((mod) =>
          mod.getTodayAndMonthSummary({
            forceRefresh: opts.allowRecentDiscovery === true && forceRefresh,
            forceActiveFileRefresh: forceRefresh,
            isActiveTurn: status === "running" || isTurnActive(agentId),
            activeFile: parsed ? { provider, path: parsed.logPath } : null,
            allowRecentDiscovery: opts.allowRecentDiscovery === true,
          }),
        )
        .catch(() => emptySummary)
    : Promise.resolve(getLoadedGlobalAnalytics()?.getCachedTodayAndMonthSummary() ?? emptySummary);

  const liveReportedMax =
    positiveInt(parsed?.reportedContextWindow) ?? positiveInt(lastUsage?.contextWindowMaxTokens);
  const modelKey = `${provider}:${(effectiveModelId ?? "").toLowerCase()}`;
  const agentModelKey = `${agentId}:${modelKey}`;

  const [summary, providerCatalogMax] = await Promise.all([
    summaryPromise,
    liveReportedMax === null && effectiveModelId
      ? lookupProviderModelContextWindow(paseo, provider, effectiveModelId)
      : Promise.resolve<number | null>(null),
    shouldBackfillTimeline
      ? backfillTtftFromTimeline(agentId, paseo, { force: forceRefresh, updatedAt })
      : Promise.resolve(),
  ]);
  const totals = { todayTokens: summary.todayTokens, monthTokens: summary.monthTokens };
  const todayCost = { dateKey: summary.dateKey, totalCostUsd: summary.todayCostUsd };
  const live = getLiveSpeedSnapshot(agentId);

  if (liveReportedMax !== null) {
    setBoundedCache(observedAgentMaxTokens, agentModelKey, liveReportedMax, MAX_AGENT_CACHE_ENTRIES);
    if (effectiveModelId) {
      setBoundedCache(observedModelMaxTokens, modelKey, liveReportedMax, MAX_MODEL_CACHE_ENTRIES);
    }
  }

  const maxTokens =
    liveReportedMax ??
    observedAgentMaxTokens.get(agentModelKey) ??
    providerCatalogMax ??
    (effectiveModelId ? observedModelMaxTokens.get(modelKey) : undefined) ??
    modelSpec.contextWindow;

  const canCompact =
    provider === "claude" || provider === "codex" || isAntigravityProvider(provider);

  if (parsed) {
    const useRuntimeTokenFallback = parsed.totalTokens === 0 && parsed.requests === 0 && lastUsage != null;
    const runtimeFallback = useRuntimeTokenFallback
      ? normalizeFallbackUsageTokens(provider, lastUsage)
      : null;
    const effectiveTotalTokens =
      runtimeFallback && runtimeFallback.totalTokens > 0
        ? runtimeFallback.totalTokens
        : parsed.totalTokens;
    const effectiveCacheReadTokens =
      runtimeFallback && runtimeFallback.totalTokens > 0
        ? runtimeFallback.cachedInputTokens
        : parsed.cacheReadTokens;
    const effectiveUncachedInputTokens =
      runtimeFallback && runtimeFallback.totalTokens > 0
        ? runtimeFallback.uncachedInputTokens
        : parsed.uncachedInputTokens;
    const effectiveOutputTokens =
      runtimeFallback && runtimeFallback.totalTokens > 0
        ? runtimeFallback.outputTokens
        : parsed.outputTokens;
    const effectiveCacheHitRatePct =
      runtimeFallback && runtimeFallback.totalTokens > 0
        ? computeCacheHitPct(runtimeFallback.cachedInputTokens, runtimeFallback.uncachedInputTokens)
        : parsed.cacheHitRatePct;
    const usedTokens =
      parsed.latestContextTokens > 0
        ? parsed.latestContextTokens
        : (runtimeFallback?.usedTokens ?? lastUsage?.contextWindowUsedTokens ?? 0);
    const usedPct = maxTokens > 0 ? Math.min(100, Math.round((usedTokens / maxTokens) * 1000) / 10) : 0;
    const logEstimatedCost = estimateCostUsd(provider, effectiveModelId, {
      uncachedInputTokens: effectiveUncachedInputTokens,
      cacheReadTokens: effectiveCacheReadTokens,
      cacheWriteTokens: parsed.cacheWriteTokens,
      outputTokens: effectiveOutputTokens,
    });
    const reportedCost =
      typeof lastUsage?.totalCostUsd === "number" &&
      Number.isFinite(lastUsage.totalCostUsd) &&
      lastUsage.totalCostUsd > 0
        ? lastUsage.totalCostUsd
        : null;
    const estimatedCost =
      reportedCost !== null && (logEstimatedCost <= 0 || reportedCost >= logEstimatedCost)
        ? reportedCost
        : logEstimatedCost;

    const hasLogSpeed = parsed.sampleCount > 0;
    const isActivelyStreaming = live.isStreaming && live.liveTokPerSec !== null;
    const mergedHistory = hasLogSpeed ? parsed.speedHistory : live.speedHistory;
    const peakCandidates = [
      parsed.peakTokPerSec,
      hasLogSpeed ? null : live.peakTokPerSec,
      isActivelyStreaming ? live.liveTokPerSec : null,
    ].filter((v): v is number => typeof v === "number" && v > 0);
    const peakTokPerSec = peakCandidates.length > 0 ? Math.max(...peakCandidates) : null;
    const lastTurnSpeed = hasLogSpeed
      ? parsed.lastTurnTokPerSec
      : (live.lastTurnTokPerSec ?? parsed.lastTurnTokPerSec);
    const avgDecodeSpeed = parsed.avgTokPerSec ?? live.avgTokPerSec ?? lastTurnSpeed;
    const e2eSpeed = parsed.e2eTokPerSec ?? live.e2eTokPerSec ?? avgDecodeSpeed;
    const ttftMs = live.ttftMs ?? parsed.ttftMs;
    const p50TtftMs = live.p50TtftMs ?? parsed.p50TtftMs ?? ttftMs;

    const runway = computeRunwayEstimate(parsed.trend, usedTokens, maxTokens);

    const telemetry: SessionTelemetry = {
      agentId,
      provider,
      modelId: effectiveModelId,
      modelLabel,
      thinkingOptionId,
      status,
      dataSource: "native_log",
      matchedLogPath: parsed.logPath,
      speed: {
        liveTokPerSec: isActivelyStreaming ? live.liveTokPerSec : null,
        lastTurnTokPerSec: lastTurnSpeed,
        avgTokPerSec: avgDecodeSpeed,
        e2eTokPerSec: e2eSpeed,
        peakTokPerSec,
        ttftMs,
        p50TtftMs,
        lastDurationMs: hasLogSpeed
          ? (parsed.lastDurationMs ?? live.lastDurationMs)
          : (live.lastDurationMs ?? parsed.lastDurationMs),
        totalWallMs: hasLogSpeed ? parsed.totalWallMs : live.totalWallMs,
        totalDecodeMs: hasLogSpeed ? parsed.totalDecodeMs : live.totalDecodeMs,
        totalWaitMs: hasLogSpeed ? parsed.totalWaitMs : Math.max(0, live.totalWallMs - live.totalDecodeMs),
        totalToolMs: parsed.totalToolMs,
        sampledOutputTokens: hasLogSpeed ? parsed.sampledOutputTokens : live.sampledOutputTokens,
        sampleCount: hasLogSpeed ? parsed.sampleCount : live.sampleCount,
        history: mergedHistory,
        isStreaming: isActivelyStreaming,
        estimated: isActivelyStreaming,
      },
      tokens: {
        totalTokens: effectiveTotalTokens,
        cacheReadTokens: effectiveCacheReadTokens,
        uncachedInputTokens: effectiveUncachedInputTokens,
        cacheWriteTokens: parsed.cacheWriteTokens,
        outputTokens: effectiveOutputTokens,
        thinkingTokens: parsed.thinkingTokens,
        cacheHitRatePct: effectiveCacheHitRatePct,
        todayTotalTokens: totals.todayTokens,
        monthTotalTokens: totals.monthTokens,
        todayEstimatedCostUsd: todayCost.totalCostUsd,
        estimatedCostUsd: estimatedCost,
        cacheSavingsUsd: estimateCacheSavingsUsd(provider, effectiveModelId, effectiveCacheReadTokens),
      },
      context: {
        usedTokens,
        maxTokens,
        usedPct,
        turns: parsed.turns,
        steps: parsed.steps,
        requests: parsed.requests,
        toolsAndContextTokens: parsed.toolsAndContextTokens,
        rulesAndSkillsTokens: parsed.rulesAndSkillsTokens,
        precisionMode: parsed.precisionMode,
        categories: parsed.categories,
        trend: parsed.trend,
        estimatedTurnsRemaining: runway.estimatedTurnsRemaining,
        avgGrowthPerTurn: runway.avgGrowthPerTurn,
        lastStepDeltaTokens: runway.lastStepDeltaTokens,
        compactionCount: Math.max(parsed.compactionCount, runway.compactionCount),
        lastCompactionDropPct: parsed.lastCompactionDropPct ?? runway.lastCompactionDropPct,
        topHogs: parsed.topHogs,
      },
      canCompact,
      updatedAt: new Date().toISOString(),
    };

    setBoundedCache(
      latestTelemetryCache,
      agentId,
      {
        telemetry,
        hasLogSpeed,
        basePeakTokPerSec: parsed.peakTokPerSec,
        baseLastTurnTokPerSec: parsed.lastTurnTokPerSec,
        baseAvgTokPerSec: parsed.avgTokPerSec,
        baseE2eTokPerSec: parsed.e2eTokPerSec,
        baseTtftMs: parsed.ttftMs,
        baseP50TtftMs: parsed.p50TtftMs,
        baseLastDurationMs: parsed.lastDurationMs,
        baseTotalWallMs: parsed.totalWallMs,
        baseTotalDecodeMs: parsed.totalDecodeMs,
        baseTotalWaitMs: parsed.totalWaitMs,
        baseTotalToolMs: parsed.totalToolMs,
        baseSampledOutputTokens: parsed.sampledOutputTokens,
        baseSampleCount: parsed.sampleCount,
        baseHistory: parsed.speedHistory,
      },
      MAX_AGENT_CACHE_ENTRIES,
    );
    return telemetry;
  }

  // Fallback when native log is not yet created (e.g., brand-new session or other provider)
  const normalizedFallback = normalizeFallbackUsageTokens(provider, lastUsage);
  const cachedTok = normalizedFallback.cachedInputTokens;
  const outTok = normalizedFallback.outputTokens;
  const uncachedIn = normalizedFallback.uncachedInputTokens;
  const totalTok = normalizedFallback.totalTokens;
  const usedTokens = normalizedFallback.usedTokens;
  const usedPct = maxTokens > 0 ? Math.min(100, Math.round((usedTokens / maxTokens) * 1000) / 10) : 0;
  const fallbackReportedCost =
    typeof lastUsage?.totalCostUsd === "number" &&
    Number.isFinite(lastUsage.totalCostUsd) &&
    lastUsage.totalCostUsd > 0
      ? lastUsage.totalCostUsd
      : null;
  const fallbackEstimatedCost =
    fallbackReportedCost ??
    (totalTok > 0
      ? estimateCostUsd(provider, effectiveModelId, {
          uncachedInputTokens: uncachedIn,
          cacheReadTokens: cachedTok,
          cacheWriteTokens: 0,
          outputTokens: outTok,
        })
      : null);

  const fallbackCategories =
    usedTokens > 0
      ? normalizeCategories(
          {
            messages: Math.round(usedTokens * 0.55),
            builtin_tools: Math.round(usedTokens * 0.18),
            system_prompt: Math.round(usedTokens * 0.15),
            subagents: 0,
            skills: Math.round(usedTokens * 0.06),
            rules: Math.round(usedTokens * 0.04),
            mcp: 0,
            plugins: Math.round(usedTokens * 0.02),
          },
          {},
          usedTokens,
        )
      : [];

  const isFallbackStreaming = live.isStreaming && live.liveTokPerSec !== null;

  const fallbackTelemetry: SessionTelemetry = {
    agentId,
    provider,
    modelId: effectiveModelId,
    modelLabel,
    thinkingOptionId,
    status,
    dataSource: totalTok > 0 || usedTokens > 0 ? "paseo_fallback" : "empty",
    matchedLogPath: null,
    speed: {
      liveTokPerSec: isFallbackStreaming ? live.liveTokPerSec : null,
      lastTurnTokPerSec: live.lastTurnTokPerSec,
      avgTokPerSec: live.avgTokPerSec ?? live.lastTurnTokPerSec,
      e2eTokPerSec: live.e2eTokPerSec ?? live.lastTurnTokPerSec,
      peakTokPerSec:
        live.peakTokPerSec ?? (isFallbackStreaming ? live.liveTokPerSec : null) ?? live.lastTurnTokPerSec,
      ttftMs: live.ttftMs,
      p50TtftMs: live.p50TtftMs ?? live.ttftMs,
      lastDurationMs: live.lastDurationMs,
      totalWallMs: live.totalWallMs,
      totalDecodeMs: live.totalDecodeMs,
      totalWaitMs: Math.max(0, live.totalWallMs - live.totalDecodeMs),
      totalToolMs: live.totalToolMs,
      sampledOutputTokens: live.sampledOutputTokens,
      sampleCount: live.sampleCount,
      history: live.speedHistory,
      isStreaming: isFallbackStreaming,
      estimated: isFallbackStreaming,
    },
    tokens: {
      totalTokens: totalTok,
      cacheReadTokens: cachedTok,
      uncachedInputTokens: uncachedIn,
      cacheWriteTokens: 0,
      outputTokens: outTok,
      thinkingTokens: 0,
      cacheHitRatePct: computeCacheHitPct(cachedTok, uncachedIn),
      todayTotalTokens: totals.todayTokens,
      monthTotalTokens: totals.monthTokens,
      todayEstimatedCostUsd: todayCost.totalCostUsd,
      estimatedCostUsd: fallbackEstimatedCost,
      cacheSavingsUsd: estimateCacheSavingsUsd(provider, effectiveModelId, cachedTok),
    },
    context: {
      usedTokens,
      maxTokens,
      usedPct,
      turns: totalTok > 0 ? 1 : 0,
      steps: totalTok > 0 ? 1 : 0,
      requests: totalTok > 0 ? 1 : 0,
      toolsAndContextTokens: Math.round(usedTokens * 0.45),
      rulesAndSkillsTokens: Math.round(usedTokens * 0.1),
      precisionMode: "fallback",
      categories: fallbackCategories,
      trend:
        usedTokens > 0
          ? [
              {
                step: 1,
                totalTokens: usedTokens,
                deltaTokens: usedTokens,
                cacheHitPct: null,
                timestamp: null,
                toolTokens: 0,
                assistantTokens: Math.round(usedTokens * 0.55),
                userTokens: 0,
                overheadTokens: Math.round(usedTokens * 0.45),
                turnIndex: 1,
                isCompaction: false,
              },
            ]
          : [],
      estimatedTurnsRemaining: null,
      avgGrowthPerTurn: null,
      lastStepDeltaTokens: usedTokens,
      compactionCount: 0,
      lastCompactionDropPct: null,
      topHogs: [],
    },
    canCompact,
    updatedAt: new Date().toISOString(),
  };

  setBoundedCache(
    latestTelemetryCache,
    agentId,
    {
      telemetry: fallbackTelemetry,
      hasLogSpeed: false,
      basePeakTokPerSec: null,
      baseLastTurnTokPerSec: null,
      baseAvgTokPerSec: null,
      baseE2eTokPerSec: null,
      baseTtftMs: null,
      baseP50TtftMs: null,
      baseLastDurationMs: null,
      baseTotalWallMs: 0,
      baseTotalDecodeMs: 0,
      baseTotalWaitMs: 0,
      baseTotalToolMs: 0,
      baseSampledOutputTokens: 0,
      baseSampleCount: 0,
      baseHistory: [],
    },
    MAX_AGENT_CACHE_ENTRIES,
  );
  return fallbackTelemetry;
}

export async function getAgentContextInspector(
  agentId: string,
  paseo: PaseoApi,
  forceRefresh = false,
): Promise<ContextInspectorData> {
  await ensureServerAgentWatcher(paseo);
  const snapshot = await resolveAgentSnapshot(agentId, paseo, forceRefresh);
  const rawAgent = snapshot ?? {};
  const provider = typeof rawAgent.provider === "string" ? rawAgent.provider : "unknown";
  const cwd = typeof rawAgent.cwd === "string" ? rawAgent.cwd : "";
  const agentModel = typeof rawAgent.model === "string" ? rawAgent.model : null;
  const createdAt =
    typeof rawAgent.createdAt === "string" ? rawAgent.createdAt : new Date().toISOString();
  const updatedAt =
    typeof rawAgent.updatedAt === "string" ? rawAgent.updatedAt : new Date().toISOString();
  const title = typeof rawAgent.title === "string" ? rawAgent.title : null;
  const { sessionId, nativeHandle } = extractPersistenceIds(rawAgent);

  const rawCachedTel = latestTelemetryCache.get(agentId)?.telemetry;
  const cachedTelMatches =
    rawCachedTel != null &&
    rawCachedTel.provider === provider &&
    (!agentModel ||
      !rawCachedTel.modelId ||
      rawCachedTel.modelId.toLowerCase() === agentModel.toLowerCase());
  const cachedTel = cachedTelMatches ? rawCachedTel : undefined;
  const effectiveModelId = cachedTel?.modelId ?? agentModel;
  const modelSpec = resolveModelSpec(provider, effectiveModelId);
  const modelKey = `${provider}:${(effectiveModelId ?? "").toLowerCase()}`;
  const agentModelKey = `${agentId}:${modelKey}`;
  const lastUsage = (rawAgent.lastUsage ?? null) as {
    contextWindowMaxTokens?: number;
    contextWindowUsedTokens?: number;
  } | null;
  const directMax =
    cachedTel?.context.maxTokens ??
    positiveInt(lastUsage?.contextWindowMaxTokens) ??
    observedAgentMaxTokens.get(agentModelKey);
  const providerCatalogMax =
    directMax === undefined && effectiveModelId
      ? await lookupProviderModelContextWindow(paseo, provider, effectiveModelId)
      : null;
  const maxTokens =
    directMax ??
    providerCatalogMax ??
    (effectiveModelId ? observedModelMaxTokens.get(modelKey) : undefined) ??
    modelSpec.contextWindow;
  const fallbackUsedTokens =
    cachedTel?.context.usedTokens ?? positiveInt(lastUsage?.contextWindowUsedTokens) ?? 0;

  const { buildContextInspectorForAgent } = await loadContextInspector();
  return buildContextInspectorForAgent({
    agentId,
    provider,
    hint: {
      agentId,
      provider,
      cwd,
      title,
      createdAt,
      updatedAt,
      sessionId,
      nativeHandle,
    },
    maxTokens,
    fallbackUsedTokens,
    forceRefresh,
  });
}

export async function getAgentContextItemPreview(input: {
  agentId: string;
  byteOffset: number;
  byteLength: number;
  filePath?: string | null;
}) {
  const { readContextItemPreview } = await loadContextInspector();
  return readContextItemPreview(input);
}

export async function compactAgentSession(
  agentId: string,
  paseo: PaseoApi,
  options: { manual: true },
): Promise<{ ok: boolean; error?: string }> {
  // Antigravity Safety Guard (Rule #1): `/compact` is strictly restricted to explicit
  // foreground user clicks (`manual: true` via compactAgentRpc) and never targets background agents.
  if (options?.manual !== true) {
    return {
      ok: false,
      error: "Automated /compact dispatch is disabled; explicit user click is required",
    };
  }

  const handle = paseo.agents.ref(agentId);
  // Fail-closed: always refresh live snapshot from daemon before permitting /compact
  // so stale cached status cannot steer `/compact` into an actively running turn.
  const refreshed = await handle.refresh().catch(() => null);
  if (!refreshed?.agent) {
    return {
      ok: false,
      error: "Agent snapshot unavailable; refusing /compact (fail-closed)",
    };
  }
  const snap = refreshed.agent as unknown as Record<string, unknown>;
  seedAgentSnapshot(agentId, snap);
  const snapProvider = typeof snap.provider === "string" ? snap.provider.trim().toLowerCase() : "";
  const isAllowedProvider =
    snapProvider === "claude" || snapProvider === "codex" || isAntigravityProvider(snapProvider);
  if (!isAllowedProvider) {
    return {
      ok: false,
      error: `Provider "${snapProvider || "unknown"}" does not support /compact`,
    };
  }
  if (snap.parentAgentId != null && snap.parentAgentId !== "") {
    return {
      ok: false,
      error: "Cannot dispatch /compact to a child subagent",
    };
  }
  if (snap.background === true) {
    return {
      ok: false,
      error: "Manual /compact cannot target background agents",
    };
  }
  if (snap.archivedAt) {
    return {
      ok: false,
      error: "Cannot compact an archived agent",
    };
  }
  if (snap.status === "running" || snap.status === "initializing" || snap.status === "closed") {
    return {
      ok: false,
      error:
        snap.status === "running"
          ? "Cannot compact while agent is actively running"
          : `Cannot compact while agent is ${snap.status}`,
    };
  }

  try {
    await handle.send("/compact");
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to send /compact",
    };
  }
}

/**
 * Stable signature of meaningful SessionTelemetry fields (excluding wall-clock `updatedAt`
 * timestamps) so unchanged idle agents never push redundant IPC frames over WebSocket.
 */
function telemetryPayloadSignature(data: SessionTelemetry): string {
  return JSON.stringify({
    ...data,
    updatedAt: "",
  });
}

export function subscribeAgentTelemetry(
  agentId: string,
  context: PluginSubscriptionContext<SessionTelemetry>,
): () => void {
  if (context.signal.aborted) return () => {};

  if (!isAgentSnapshotComplete(agentSnapshots.get(agentId))) {
    void ensureServerAgentWatcher(context.paseo);
  }

  let closed = false;
  let fullTimer: ReturnType<typeof setTimeout> | null = null;
  let nextFullFireAt: number | null = null;
  let liveTimer: ReturnType<typeof setTimeout> | null = null;
  let nextLiveFireAt: number | null = null;
  let pendingPush = false;
  let pendingFullReschedule = false;
  let pendingForce = false;
  let pendingLiveOnly = false;
  let lastStatus = "idle";
  const initialSnap = agentSnapshots.get(agentId);
  let lastProvider: string | null =
    typeof initialSnap?.provider === "string" && initialSnap.provider ? initialSnap.provider : null;
  let lastPushedSig: string | null = null;
  let lastFullReadAtMs = 0;
  let lastMissingIdentityRefreshAtMs = 0;
  let zeroTelemetryRetries = 0;
  let hasNonZeroTelemetry = false;
  let lastUsageStatusKey = extractUsageOrStatusKey(initialSnap);
  let stopStream: (() => void) | null = null;

  const isStatusActive = (status: string): boolean =>
    status === "running" || status === "initializing";

  const syncStreamAttachment = (status: string) => {
    if (closed) return;
    const shouldObserve = isStatusActive(status) || isTurnActive(agentId);
    if (shouldObserve && !stopStream) {
      stopStream = observeAgentStream(agentId, context.paseo);
    } else if (!shouldObserve && stopStream) {
      const fn = stopStream;
      stopStream = null;
      fn();
    }
  };

  const scheduleFull = (delayMs: number, force = false) => {
    if (closed) return;
    if (force) pendingForce = true;
    const safeDelay = Math.max(0, delayMs);
    const targetAt = Date.now() + safeDelay;
    if (fullTimer !== null && nextFullFireAt !== null && nextFullFireAt <= targetAt) {
      return;
    }
    if (fullTimer !== null) clearTimeout(fullTimer);
    nextFullFireAt = targetAt;
    fullTimer = setTimeout(() => {
      fullTimer = null;
      nextFullFireAt = null;
      const runForce = pendingForce;
      pendingForce = false;
      void emitFull(runForce);
    }, safeDelay);
    fullTimer.unref?.();
  };

  const scheduleLive = (delayMs: number) => {
    if (closed) return;
    const safeDelay = Math.max(0, delayMs);
    const targetAt = Date.now() + safeDelay;
    if (liveTimer !== null && nextLiveFireAt !== null && nextLiveFireAt <= targetAt) {
      return;
    }
    if (liveTimer !== null) clearTimeout(liveTimer);
    nextLiveFireAt = targetAt;
    liveTimer = setTimeout(() => {
      liveTimer = null;
      nextLiveFireAt = null;
      void emitLiveOnly();
    }, safeDelay);
    liveTimer.unref?.();
  };

  const pushPayload = async (data: SessionTelemetry, force: boolean) => {
    lastStatus = data.status;
    syncStreamAttachment(data.status);
    if (closed) return;
    const sig = telemetryPayloadSignature(data);
    if (force || sig !== lastPushedSig) {
      lastPushedSig = sig;
      await context.push(data);
    }
  };

  const scheduleFollowUp = (lastData: SessionTelemetry | null) => {
    if (closed) return;
    const activeNow = isStatusActive(lastStatus) || isTurnActive(agentId);
    if (pendingFullReschedule) {
      pendingFullReschedule = false;
      const elapsed = Date.now() - lastFullReadAtMs;
      const waitMs = pendingForce ? 150 : Math.max(150, SNAPSHOT_DISK_READ_COOLDOWN_MS - elapsed);
      scheduleFull(waitMs, pendingForce);
    } else if (
      fullTimer === null &&
      activeNow &&
      lastData &&
      lastData.tokens.totalTokens === 0 &&
      lastData.context.usedTokens === 0 &&
      zeroTelemetryRetries < 8
    ) {
      // Brand-new session still at 0 tokens while initializing/running: perform bounded
      // checks until first transcript/usage lands so pills never stall on initial 0/0%.
      zeroTelemetryRetries += 1;
      scheduleFull(3_500, false);
    }
    if (pendingLiveOnly) {
      pendingLiveOnly = false;
      scheduleLive(LIVE_PUSH_THROTTLE_MS);
    } else if (lastData?.speed.isStreaming === true) {
      // Fast 1 Hz live-only tick ONLY while actively receiving streamed tokens
      scheduleLive(1_000);
    } else if (activeNow) {
      // Waiting on tools/API: back off to 4s instead of 1 Hz JSON.stringify churn
      scheduleLive(4_000);
    }
  };

  const emitLiveOnly = async () => {
    if (closed) return;
    if (pendingPush) {
      pendingLiveOnly = true;
      return;
    }
    const liveData = buildLiveOnlyTelemetry(agentId);
    if (!liveData) {
      // Cache cold: perform one initial full read
      await emitFull(false);
      return;
    }
    pendingPush = true;
    try {
      await pushPayload(liveData, false);
    } catch {
      // ignore transient push error
    } finally {
      pendingPush = false;
      scheduleFollowUp(liveData);
    }
  };

  const emitFull = async (force: boolean) => {
    if (closed) return;
    if (pendingPush) {
      pendingFullReschedule = true;
      if (force) pendingForce = true;
      return;
    }
    pendingPush = true;
    pendingFullReschedule = false;
    let lastData: SessionTelemetry | null = null;
    try {
      const nowMs = Date.now();
      lastFullReadAtMs = nowMs;
      const cachedSnap = agentSnapshots.get(agentId);
      const cachedSnapStatus =
        typeof cachedSnap?.status === "string" ? cachedSnap.status : lastStatus;
      const activeForRefresh = isStatusActive(cachedSnapStatus) || isTurnActive(agentId);
      const cachedIds = cachedSnap ? extractPersistenceIds(cachedSnap) : { sessionId: null, nativeHandle: null };
      const shouldRefreshMissingIdentity =
        activeForRefresh &&
        !cachedIds.sessionId &&
        !cachedIds.nativeHandle &&
        nowMs - lastMissingIdentityRefreshAtMs >= 3_500;
      if (shouldRefreshMissingIdentity) {
        lastMissingIdentityRefreshAtMs = nowMs;
      }

      const data = await getAgentTelemetry(agentId, context.paseo, {
        forceRefresh: force,
        allowTimelineBackfill: false,
        refreshMissingIdentity: shouldRefreshMissingIdentity,
      });
      lastData = data;
      if (data.tokens.totalTokens > 0 || data.context.usedTokens > 0) {
        zeroTelemetryRetries = 0;
        hasNonZeroTelemetry = true;
      } else {
        hasNonZeroTelemetry = false;
      }
      lastUsageStatusKey = extractUsageOrStatusKey(agentSnapshots.get(agentId));
      await pushPayload(data, force);
    } catch {
      // ignore transient error
    } finally {
      pendingPush = false;
      scheduleFollowUp(lastData);
    }
  };

  const triggerFullEvent = (delayMs = 150, force = false) => {
    if (closed) return;
    if (pendingPush) {
      pendingFullReschedule = true;
      if (force) pendingForce = true;
      return;
    }
    scheduleFull(delayMs, force);
  };

  const pushDirect = (data: SessionTelemetry) => {
    if (closed) return;
    lastFullReadAtMs = Date.now();
    lastUsageStatusKey = extractUsageOrStatusKey(agentSnapshots.get(agentId));
    void (async () => {
      try {
        await pushPayload(data, true);
      } catch {
        // ignore transient push error
      }
    })();
  };

  const unsubSnapshot = onAgentSnapshotChange(agentId, () => {
    if (closed) return;
    const snap = agentSnapshots.get(agentId);
    const snapStatus = typeof snap?.status === "string" ? snap.status : lastStatus;
    syncStreamAttachment(snapStatus);

    const nextProvider =
      typeof snap?.provider === "string" && snap.provider ? snap.provider : null;
    const providerChanged =
      lastProvider !== null && nextProvider !== null && nextProvider !== lastProvider;
    if (nextProvider !== null) {
      lastProvider = nextProvider;
    }

    const nextKey = extractUsageOrStatusKey(snap);
    if (nextKey === lastUsageStatusKey) {
      return;
    }
    lastUsageStatusKey = nextKey;
    zeroTelemetryRetries = 0;
    const elapsed = Date.now() - lastFullReadAtMs;
    const delayMs =
      providerChanged || !hasNonZeroTelemetry
        ? 200
        : Math.max(150, SNAPSHOT_DISK_READ_COOLDOWN_MS - elapsed);
    triggerFullEvent(delayMs, false);
  });

  const unsubLive = onLiveStateChange(agentId, () => {
    if (closed) return;
    syncStreamAttachment(isTurnActive(agentId) ? "running" : lastStatus);
    scheduleLive(LIVE_PUSH_THROTTLE_MS);
  });

  const unsubStreamHint = onStreamTelemetryHint(agentId, (hint) => {
    if (closed) return;
    zeroTelemetryRetries = 0;
    if (hint.kind === "thread_started") {
      const prev = agentSnapshots.get(agentId);
      const prevIds = prev ? extractPersistenceIds(prev) : { sessionId: null, nativeHandle: null };
      if (prevIds.sessionId !== hint.sessionId) {
        const prevPersist =
          prev?.persistence && typeof prev.persistence === "object"
            ? (prev.persistence as Record<string, unknown>)
            : {};
        mergeAgentSnapshotPatch(agentId, {
          id: agentId,
          ...(hint.provider ? { provider: hint.provider } : {}),
          persistence: {
            ...prevPersist,
            ...(hint.provider ? { provider: hint.provider } : {}),
            sessionId: hint.sessionId,
          },
        });
      }
      return;
    }
    if (hint.kind === "usage") {
      const prev = agentSnapshots.get(agentId);
      const prevUsage =
        prev?.lastUsage && typeof prev.lastUsage === "object"
          ? (prev.lastUsage as Record<string, unknown>)
          : {};
      mergeAgentSnapshotPatch(agentId, {
        id: agentId,
        ...(hint.provider ? { provider: hint.provider } : {}),
        lastUsage: {
          ...prevUsage,
          ...hint.usage,
        },
      });
      return;
    }
    // Step/tool/compaction/turn completion milestone: re-read transcript respecting 3s cooldown
    const elapsed = Date.now() - lastFullReadAtMs;
    const delayMs = !hasNonZeroTelemetry
      ? 250
      : Math.max(350, SNAPSHOT_DISK_READ_COOLDOWN_MS - elapsed);
    triggerFullEvent(delayMs, false);
  });

  const cleanup = () => {
    if (closed) return;
    closed = true;
    context.signal.removeEventListener("abort", cleanup);
    if (fullTimer !== null) {
      clearTimeout(fullTimer);
      fullTimer = null;
    }
    if (liveTimer !== null) {
      clearTimeout(liveTimer);
      liveTimer = null;
    }
    nextFullFireAt = null;
    nextLiveFireAt = null;
    unsubSnapshot();
    unsubLive();
    unsubStreamHint();
    if (stopStream) {
      const fn = stopStream;
      stopStream = null;
      fn();
    }
    const curSet = activeSubscribers.get(agentId);
    if (curSet) {
      curSet.delete(subEntry);
      if (curSet.size === 0) activeSubscribers.delete(agentId);
    }
  };

  const subEntry: ActiveSubscriberEntry = {
    agentId,
    trigger: triggerFullEvent,
    pushDirect,
    resetStream: () => {
      if (stopStream) {
        const fn = stopStream;
        stopStream = null;
        fn();
      }
      lastStatus = "idle";
    },
    dispose: cleanup,
  };
  let subSet = activeSubscribers.get(agentId);
  if (!subSet) {
    subSet = new Set();
    activeSubscribers.set(agentId, subSet);
  }
  subSet.add(subEntry);

  context.signal.addEventListener("abort", cleanup, { once: true });

  void emitFull(false);
  return cleanup;
}
