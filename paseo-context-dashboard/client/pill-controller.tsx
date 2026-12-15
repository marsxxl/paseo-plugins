import { settingsRpc } from "@getpaseo/plugin";
import type {
  PluginButtonRegistration,
  PluginClientContext,
  PluginComposerPillItemProps,
  PluginSubscriptionHandle,
  PluginSvgIcon,
} from "@getpaseo/plugin/client";
import { ComposerPill } from "@getpaseo/plugin/client/ui";
import { useCallback, useEffect, useSyncExternalStore } from "react";
import type { ContextTrendPoint, SessionTelemetry } from "../shared/contracts.js";
import {
  normalizeFallbackUsageTokens,
  syncAgentSnapshotRpc,
  watchAgentTelemetrySub,
} from "../shared/contracts.js";
import {
  DashboardSettingsSchema,
  type ContextIconStyle,
  type DashboardSettings,
} from "../shared/settings.js";
import { createContextPopover } from "./context-popover.js";
import { isRecentlyCompacted, resolveVialTone, type VialTone } from "./design.js";
import {
  formatCompactTokens,
  formatPct,
  formatSpeed,
  resolveQuotaPrimaryDisplay,
} from "./format.js";
import { getStrings } from "./i18n.js";
import { makeMiniVialSvg, makeRingSvg, SPEED_ICON, TOKEN_DB_ICON } from "./icons.js";
import { createQuotaPopover } from "./quota-popover.js";
import { createSpeedPopover, type GlobalDashboardOpener } from "./speed-popover.js";
import { createTokenPopover } from "./token-popover.js";
import { createUnifiedPopover } from "./unified-popover.js";
import {
  buildClientAgentSnapshotPayload,
  clearAgentTelemetry,
  getCachedAgentTelemetry,
  getInitialDashboardPrefs,
  notifyPreferenceChanges,
  publishAgentTelemetry,
  setAgentControllerWatched,
  subscribeAnyAgentTelemetry,
  subscribePreferenceChanges,
  type RawClientAgentSnapshot,
} from "./use-telemetry.js";
import {
  type CachedPillSummary,
  readCachedPillSummaries,
  writeCachedDashboardPrefs,
  writeCachedPillSummaries,
} from "./web.js";

const NOOP_UNSUBSCRIBE = () => {};
const MAX_CACHED_SUMMARIES = 60;
const MAX_COLD_SNAPSHOTS = 60;
const MAX_RECONNECT_ATTEMPTS = 4;
const RELEASE_GRACE_MS = 150;
const SNAPSHOT_SYNC_DEBOUNCE_MS = 120;
const PILL_CACHE_FLUSH_MS = 800;

interface AgentPillSnapshot {
  telemetry: SessionTelemetry | null;
  cachedSummary: CachedPillSummary | null;
  provider: string;
  status: string;
}

const EMPTY_PILL_SNAPSHOT: AgentPillSnapshot = {
  telemetry: null,
  cachedSummary: null,
  provider: "",
  status: "idle",
};

interface RetainedAgentEntry {
  agentId: string;
  workspaceId: string;
  refCount: number;
  provider: string;
  status: string;
  rawSnapshot: Record<string, unknown> | null;
  rawSnapshotSig: string | null;
  sub: PluginSubscriptionHandle | null;
  latest: SessionTelemetry | null;
  cachedSummary: CachedPillSummary | null;
  snapshot: AgentPillSnapshot;
  releaseGraceTimer: ReturnType<typeof setTimeout> | null;
  reconnectTimer: ReturnType<typeof setTimeout> | null;
  reconnectAttempts: number;
  snapshotSyncTimer: ReturnType<typeof setTimeout> | null;
  snapshotSyncLastSig: string | null;
  snapshotSyncPendingSig: string | null;
  stoppedForInactive: boolean;
}

export function formatTokenPillLabel(data: SessionTelemetry | null, prefs: DashboardSettings): string {
  if (!data || (data.tokens.totalTokens === 0 && data.dataSource === "empty")) {
    return "--";
  }
  const totalStr = formatCompactTokens(data.tokens.totalTokens);
  const hitStr = data.tokens.cacheHitRatePct !== null ? formatPct(data.tokens.cacheHitRatePct) : null;
  if (prefs.cacheDisplayMode === "total_only") return totalStr;
  if (prefs.cacheDisplayMode === "hit_only") return hitStr ?? totalStr;
  return hitStr ? `${totalStr} · ${hitStr}` : totalStr;
}

export function formatQuotaPillLabel(data: SessionTelemetry | null, prefs: DashboardSettings): string {
  const q = data?.quota;
  if (!q?.available) return "--";
  const qd = resolveQuotaPrimaryDisplay(q, prefs.language);
  const parts: string[] = [];
  if (qd.primaryPct !== null) {
    parts.push(
      qd.primaryWindowLabel
        ? `${qd.primaryWindowLabel} ${Math.round(qd.primaryPct)}%`
        : `${Math.round(qd.primaryPct)}%`,
    );
  }
  if (qd.secondaryPct !== null) {
    parts.push(
      qd.secondaryWindowLabel
        ? `${qd.secondaryWindowLabel} ${Math.round(qd.secondaryPct)}%`
        : `${Math.round(qd.secondaryPct)}%`,
    );
  }
  if (parts.length === 0 && qd.balanceSummary) {
    parts.push(qd.balanceSummary);
  }
  return parts.length > 0 ? parts.join(" · ") : "--";
}

function formatUnifiedPillLabel(data: SessionTelemetry | null, prefs?: DashboardSettings): string {
  if (!data) return "--";
  const parts: string[] = [`${Math.round(data.context.usedPct)}%`];
  if (data.tokens.totalTokens > 0) {
    parts.push(formatCompactTokens(data.tokens.totalTokens));
  }
  if (data.quota.available) {
    const qd = resolveQuotaPrimaryDisplay(data.quota, prefs?.language ?? "zh-CN");
    if (qd.primaryPct !== null) {
      parts.push(
        qd.primaryWindowLabel
          ? `${qd.primaryWindowLabel} ${Math.round(qd.primaryPct)}%`
          : `${Math.round(qd.primaryPct)}%`,
      );
    } else if (qd.balanceSummary) {
      parts.push(qd.balanceSummary);
    }
  }
  const speedVal = data.speed.liveTokPerSec ?? data.speed.lastTurnTokPerSec ?? data.speed.avgTokPerSec;
  if (speedVal !== null) {
    parts.push(`${Math.round(speedVal)}/s`);
  }
  return parts.join(" · ");
}

function ringColorForTone(tone: VialTone): string {
  if (tone === "crit") return "#DC2626";
  if (tone === "warn") return "#D97706";
  if (tone === "compacted") return "#0E9F6E";
  if (tone === "mid") return "#2563EB";
  return "#0EA5E9";
}

export function makeContextIcon(
  usedPct: number,
  trend: readonly ContextTrendPoint[],
  iconStyle: ContextIconStyle,
): PluginSvgIcon {
  const recentlyCompacted = isRecentlyCompacted(trend, usedPct);
  const tone = resolveVialTone(usedPct, recentlyCompacted);
  if (iconStyle === "ring") {
    return makeRingSvg(usedPct, ringColorForTone(tone));
  }
  return makeMiniVialSvg(usedPct, tone);
}

export function ringColorForRemainingPct(remPct: number | null): string {
  if (remPct === null) return "#6B7280";
  if (remPct <= 15) return "#DC2626";
  if (remPct <= 30) return "#D97706";
  return "#2563EB";
}

function sanitizeButtonIdPart(raw: string): string {
  const lower = raw.toLowerCase();
  if (/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(lower)) {
    return lower;
  }
  let hash = 2166136261;
  for (let i = 0; i < raw.length; i += 1) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const slug = lower.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "id";
  return `${slug}-${(hash >>> 0).toString(36)}`;
}

function formatTokenSummaryLabel(
  totalTokens: number,
  cacheHitRatePct: number | null,
  prefs: DashboardSettings,
): string {
  if (totalTokens <= 0) return "--";
  const totalStr = formatCompactTokens(totalTokens);
  const hitStr = cacheHitRatePct !== null ? formatPct(cacheHitRatePct) : null;
  if (prefs.cacheDisplayMode === "total_only") return totalStr;
  if (prefs.cacheDisplayMode === "hit_only") return hitStr ?? totalStr;
  return hitStr ? `${totalStr} · ${hitStr}` : totalStr;
}

function formatQuotaSummaryLabel(
  summary: CachedPillSummary,
  prefs: DashboardSettings,
): string {
  if (!summary.quotaAvailable) return "--";
  const parts: string[] = [];
  if (summary.quotaFiveRem !== null) {
    const primaryLabel =
      summary.primaryWindowLabel === undefined ? "5h" : (summary.primaryWindowLabel ?? "");
    parts.push(
      primaryLabel
        ? `${primaryLabel} ${Math.round(summary.quotaFiveRem)}%`
        : `${Math.round(summary.quotaFiveRem)}%`,
    );
  }
  if (summary.quotaWeekRem !== null) {
    const wkLabel = prefs.language === "en" ? "wk" : "周";
    parts.push(`${wkLabel} ${Math.round(summary.quotaWeekRem)}%`);
  }
  if (parts.length === 0 && summary.balanceSummary) {
    parts.push(summary.balanceSummary);
  }
  return parts.length > 0 ? parts.join(" · ") : "--";
}

function formatUnifiedSummaryLabel(summary: CachedPillSummary): string {
  const parts: string[] = [`${Math.round(summary.ctxUsedPct)}%`];
  if (summary.totalTokens > 0) {
    parts.push(formatCompactTokens(summary.totalTokens));
  }
  if (summary.quotaAvailable) {
    if (summary.quotaFiveRem !== null) {
      const primaryLabel =
        summary.primaryWindowLabel === undefined ? "5h" : (summary.primaryWindowLabel ?? "");
      parts.push(
        primaryLabel
          ? `${primaryLabel} ${Math.round(summary.quotaFiveRem)}%`
          : `${Math.round(summary.quotaFiveRem)}%`,
      );
    } else if (summary.balanceSummary) {
      parts.push(summary.balanceSummary);
    }
  }
  if (summary.speedVal !== null) {
    parts.push(`${Math.round(summary.speedVal)}/s`);
  }
  return parts.join(" · ");
}

function makeContextIconFromFlag(
  usedPct: number,
  recentlyCompacted: boolean,
  iconStyle: ContextIconStyle,
): PluginSvgIcon {
  const tone = resolveVialTone(usedPct, recentlyCompacted);
  if (iconStyle === "ring") {
    return makeRingSvg(usedPct, ringColorForTone(tone));
  }
  return makeMiniVialSvg(usedPct, tone);
}

function buildSummaryFromTelemetry(data: SessionTelemetry): CachedPillSummary | null {
  if (data.dataSource === "empty" && data.tokens.totalTokens === 0 && data.context.usedTokens === 0) {
    return null;
  }
  const speedVal = data.speed.liveTokPerSec ?? data.speed.lastTurnTokPerSec ?? data.speed.avgTokPerSec;
  const allowQuota = Boolean(data.quota.available);
  const qd = allowQuota ? resolveQuotaPrimaryDisplay(data.quota, "en") : null;
  return {
    speedVal: typeof speedVal === "number" && Number.isFinite(speedVal) ? speedVal : null,
    speedEstimated: Boolean(data.speed.estimated),
    totalTokens: data.tokens.totalTokens,
    cacheHitRatePct: data.tokens.cacheHitRatePct,
    ctxUsedPct: data.context.usedPct,
    ctxCompacted: isRecentlyCompacted(data.context.trend, data.context.usedPct),
    quotaAvailable: allowQuota,
    quotaFiveRem: allowQuota ? (qd?.primaryPct ?? null) : null,
    quotaWeekRem: allowQuota ? (qd?.secondaryPct ?? null) : null,
    primaryWindowLabel: allowQuota ? (qd?.primaryWindowLabel ?? null) : null,
    balanceSummary: allowQuota ? (qd?.balanceSummary ?? null) : null,
    savedAtMs: Date.now(),
  };
}

function buildFallbackSummaryFromLastUsage(
  lastUsage: Record<string, unknown> | null | undefined,
  provider?: string | null,
): CachedPillSummary | null {
  if (!lastUsage || typeof lastUsage !== "object") return null;
  const normalized = normalizeFallbackUsageTokens(provider, {
    inputTokens: typeof lastUsage.inputTokens === "number" ? lastUsage.inputTokens : null,
    cachedInputTokens:
      typeof lastUsage.cachedInputTokens === "number" ? lastUsage.cachedInputTokens : null,
    outputTokens: typeof lastUsage.outputTokens === "number" ? lastUsage.outputTokens : null,
    contextWindowUsedTokens:
      typeof lastUsage.contextWindowUsedTokens === "number"
        ? lastUsage.contextWindowUsedTokens
        : null,
  });
  const maxRaw =
    typeof lastUsage.contextWindowMaxTokens === "number" && Number.isFinite(lastUsage.contextWindowMaxTokens)
      ? lastUsage.contextWindowMaxTokens
      : 0;
  const { cachedInputTokens: cachedTok, uncachedInputTokens: uncachedIn, totalTokens, usedTokens: usedRaw } =
    normalized;
  if (totalTokens <= 0 && usedRaw <= 0) return null;
  const ctxUsedPct = maxRaw > 0 ? Math.min(100, Math.round((usedRaw / maxRaw) * 1000) / 10) : 0;
  const cacheDenom = cachedTok + uncachedIn;
  const cacheHitRatePct =
    cacheDenom > 0 && cachedTok > 0 ? Math.round((cachedTok / cacheDenom) * 1000) / 10 : null;
  return {
    speedVal: null,
    speedEstimated: false,
    totalTokens,
    cacheHitRatePct,
    ctxUsedPct,
    ctxCompacted: false,
    quotaAvailable: false,
    quotaFiveRem: null,
    quotaWeekRem: null,
    savedAtMs: Date.now(),
  };
}

function setBoundedMap<K, V>(map: Map<K, V>, key: K, value: V, maxSize: number): void {
  if (map.has(key)) {
    map.delete(key);
  }
  map.set(key, value);
  while (map.size > maxSize) {
    const oldest = map.keys().next().value;
    if (oldest === undefined) break;
    map.delete(oldest);
  }
}

/**
 * Ref-counted per-agent telemetry coordinator shared across all mounted composer pill items
 * (`speed`, `token`, `quota`, `context`, `unified`). Multiple pills visible on the same agent
 * share a single `watchAgentTelemetrySub` subscription and a single `syncAgentSnapshotRpc` stream.
 */
class TelemetryPillCoordinator {
  private readonly client: PluginClientContext;
  private readonly openGlobalDashboard: GlobalDashboardOpener;

  private disposed = false;
  private currentPrefs: DashboardSettings = getInitialDashboardPrefs();
  private readonly prefListeners = new Set<() => void>();

  private readonly cachedPillSummaries = readCachedPillSummaries();
  private pillCacheTimer: ReturnType<typeof setTimeout> | null = null;
  private pillCacheDirty = false;

  private readonly entries = new Map<string, RetainedAgentEntry>();
  private readonly coldSnapshots = new Map<string, AgentPillSnapshot>();
  private readonly agentListeners = new Map<string, Set<() => void>>();

  private readonly workspaceHeaderButtons = new Map<string, { reg: PluginButtonRegistration; title: string }>();
  private readonly activeWorkspaceIds = new Set<string>();
  private workspaceListCleanup: (() => void) | null = null;
  private workspaceUpdateUnsub: (() => void) | null = null;
  private workspaceHeaderPlacementGen = 0;

  private readonly unsubPrefs: () => void;
  private readonly unsubTelemetrySync: () => void;
  private readonly unsubAgentUpdates: () => void;

  constructor(client: PluginClientContext, openGlobalDashboard: GlobalDashboardOpener) {
    this.client = client;
    this.openGlobalDashboard = openGlobalDashboard;

    // Reflect on-demand popover/panel telemetry fetches back onto mounted pills & cache.
    this.unsubTelemetrySync = subscribeAnyAgentTelemetry((agentId, data) => {
      if (this.disposed) return;
      this.rememberPillSummary(agentId, data);
      const entry = this.entries.get(agentId);
      if (entry) {
        if (entry.latest === data) return;
        entry.latest = data;
        if (data.provider) entry.provider = data.provider;
        if (data.status) entry.status = data.status;
        entry.cachedSummary = this.cachedPillSummaries.get(agentId) ?? entry.cachedSummary;
        this.rebuildEntrySnapshot(entry);
        this.emitAgent(agentId);
      } else if (this.coldSnapshots.has(agentId) || this.agentListeners.has(agentId)) {
        const provider = data.provider ?? "";
        const summary = this.cachedPillSummaries.get(agentId) ?? null;
        setBoundedMap(
          this.coldSnapshots,
          agentId,
          {
            telemetry: data,
            cachedSummary: summary,
            provider,
            status: data.status ?? "idle",
          },
          MAX_COLD_SNAPSHOTS,
        );
        this.emitAgent(agentId);
      }
    });

    this.unsubPrefs = subscribePreferenceChanges((next) => {
      if (this.disposed) return;
      this.currentPrefs = next;
      writeCachedDashboardPrefs(next);
      this.emitPrefs();
      this.syncWorkspaceHeaderPlacement();
    });

    this.unsubAgentUpdates = this.client.paseo.agents.subscribe((update) => {
      if (this.disposed) return;
      const raw = update as unknown as {
        kind?: string;
        agent?: RawClientAgentSnapshot;
        agentId?: string;
      };
      const agent = raw.agent;
      if (agent?.id) {
        if (agent.archivedAt || agent.background || !agent.workspaceId || agent.status === "closed") {
          if (agent.archivedAt && this.cachedPillSummaries.delete(agent.id)) {
            this.schedulePillSummaryCacheFlush();
          }
          this.coldSnapshots.delete(agent.id);
          clearAgentTelemetry(agent.id);
          const entry = this.entries.get(agent.id);
          if (entry) {
            const hadSynced = Boolean(entry.sub || entry.snapshotSyncLastSig);
            entry.stoppedForInactive = true;
            if (typeof agent.status === "string" && agent.status) {
              entry.status = agent.status;
            }
            this.stopEntrySubscription(entry);
            entry.latest = null;
            entry.cachedSummary = null;
            this.rebuildEntrySnapshot(entry);
            this.emitAgent(agent.id);
            if (hadSynced) {
              void this.client
                .rpc(syncAgentSnapshotRpc, { agentId: agent.id, removed: true })
                .catch(() => {});
            }
          }
          return;
        }

        const entry = this.entries.get(agent.id);
        if (entry) {
          this.handleRetainedAgentUpdate(entry, agent);
          return;
        }

        // Update cached cold snapshot if any listener is watching provider/status changes
        if (this.coldSnapshots.has(agent.id) || this.agentListeners.has(agent.id)) {
          const prev = this.coldSnapshots.get(agent.id);
          const nextProvider =
            typeof agent.provider === "string" && agent.provider
              ? agent.provider
              : (prev?.provider ?? "");
          const nextStatus =
            typeof agent.status === "string" && agent.status
              ? agent.status
              : (prev?.status ?? "idle");
          const nextTelemetry = prev?.telemetry ?? getCachedAgentTelemetry(agent.id);
          const persisted = this.cachedPillSummaries.get(agent.id) ?? null;
          const nextSummary =
            persisted ??
            prev?.cachedSummary ??
            buildFallbackSummaryFromLastUsage(agent.lastUsage, nextProvider);
          if (
            !prev ||
            prev.provider !== nextProvider ||
            prev.status !== nextStatus ||
            prev.telemetry !== nextTelemetry ||
            prev.cachedSummary !== nextSummary
          ) {
            setBoundedMap(
              this.coldSnapshots,
              agent.id,
              {
                telemetry: nextTelemetry,
                cachedSummary: nextSummary,
                provider: nextProvider,
                status: nextStatus,
              },
              MAX_COLD_SNAPSHOTS,
            );
            this.emitAgent(agent.id);
          }
        }
      } else if (raw.kind === "remove" && raw.agentId) {
        const id = raw.agentId;
        if (this.cachedPillSummaries.delete(id)) {
          this.schedulePillSummaryCacheFlush();
        }
        this.coldSnapshots.delete(id);
        clearAgentTelemetry(id);
        const entry = this.entries.get(id);
        if (entry) {
          const hadSynced = Boolean(entry.sub || entry.snapshotSyncLastSig);
          entry.stoppedForInactive = true;
          this.stopEntrySubscription(entry);
          entry.latest = null;
          entry.cachedSummary = null;
          this.rebuildEntrySnapshot(entry);
          this.emitAgent(id);
          if (hadSynced) {
            void this.client.rpc(syncAgentSnapshotRpc, { agentId: id, removed: true }).catch(() => {});
          }
        }
      }
    });

    // Sync persisted preferences asynchronously on startup (localStorage cache renders frame 0).
    void this.client
      .rpc(settingsRpc("preferences").read, {})
      .then((res) => {
        if (this.disposed || res.status !== "ready") return;
        const parsed = DashboardSettingsSchema.safeParse(res.values);
        if (parsed.success) {
          this.currentPrefs = parsed.data;
          writeCachedDashboardPrefs(parsed.data);
          notifyPreferenceChanges(parsed.data);
          this.emitPrefs();
          this.syncWorkspaceHeaderPlacement();
        }
      })
      .catch(() => {
        // Keep cached/default preferences.
      });

    this.syncWorkspaceHeaderPlacement();
  }

  readonly subscribePrefs = (listener: () => void): (() => void) => {
    this.prefListeners.add(listener);
    return () => {
      this.prefListeners.delete(listener);
    };
  };

  readonly getPrefs = (): DashboardSettings => {
    return this.currentPrefs;
  };

  subscribeAgent(agentId: string, listener: () => void): () => void {
    let set = this.agentListeners.get(agentId);
    if (!set) {
      set = new Set();
      this.agentListeners.set(agentId, set);
    }
    set.add(listener);
    return () => {
      const cur = this.agentListeners.get(agentId);
      if (!cur) return;
      cur.delete(listener);
      if (cur.size === 0) {
        this.agentListeners.delete(agentId);
      }
    };
  }

  getSnapshot(agentId: string): AgentPillSnapshot {
    if (!agentId) return EMPTY_PILL_SNAPSHOT;
    const entry = this.entries.get(agentId);
    if (entry) return entry.snapshot;

    const cold = this.coldSnapshots.get(agentId);
    if (cold) return cold;

    const built = this.buildInitialSnapshot(agentId);
    setBoundedMap(this.coldSnapshots, agentId, built, MAX_COLD_SNAPSHOTS);
    return built;
  }

  retain(agentId: string, workspaceId: string): () => void {
    if (this.disposed || !agentId) return NOOP_UNSUBSCRIBE;

    let entry = this.entries.get(agentId);
    if (entry) {
      entry.refCount += 1;
      if (workspaceId) entry.workspaceId = workspaceId;
      if (entry.releaseGraceTimer !== null) {
        clearTimeout(entry.releaseGraceTimer);
        entry.releaseGraceTimer = null;
      }
      if (!entry.sub && !entry.reconnectTimer) {
        this.startEntrySubscription(entry);
      }
    } else {
      const cold = this.coldSnapshots.get(agentId) ?? this.buildInitialSnapshot(agentId);
      this.coldSnapshots.delete(agentId);

      const liveCurrent = this.readLiveAgent(agentId);
      const builtPayload = liveCurrent ? buildClientAgentSnapshotPayload(liveCurrent) : null;
      const provider =
        (typeof liveCurrent?.provider === "string" && liveCurrent.provider) || cold.provider;
      const status =
        (typeof liveCurrent?.status === "string" && liveCurrent.status) || cold.status;
      const latest = cold.telemetry;
      const cachedSummary = cold.cachedSummary;

      const snapshot: AgentPillSnapshot =
        latest === cold.telemetry &&
        cachedSummary === cold.cachedSummary &&
        provider === cold.provider &&
        status === cold.status
          ? cold
          : { telemetry: latest, cachedSummary, provider, status };

      entry = {
        agentId,
        workspaceId,
        refCount: 1,
        provider,
        status,
        rawSnapshot: builtPayload?.patch ?? null,
        rawSnapshotSig: builtPayload?.sig ?? null,
        sub: null,
        latest,
        cachedSummary,
        snapshot,
        releaseGraceTimer: null,
        reconnectTimer: null,
        reconnectAttempts: 0,
        snapshotSyncTimer: null,
        snapshotSyncLastSig: null,
        snapshotSyncPendingSig: null,
        stoppedForInactive: false,
      };
      this.entries.set(agentId, entry);
      if (snapshot !== cold) {
        this.emitAgent(agentId);
      }
      this.startEntrySubscription(entry);
    }

    let released = false;
    return () => {
      if (released) return;
      released = true;
      const cur = this.entries.get(agentId);
      if (!cur) return;
      cur.refCount = Math.max(0, cur.refCount - 1);
      if (cur.refCount === 0 && cur.releaseGraceTimer === null && !this.disposed) {
        cur.releaseGraceTimer = setTimeout(() => {
          cur.releaseGraceTimer = null;
          if (this.disposed) return;
          if (cur.refCount > 0 || this.entries.get(agentId) !== cur) return;
          this.stopEntrySubscription(cur);
          setBoundedMap(this.coldSnapshots, agentId, cur.snapshot, MAX_COLD_SNAPSHOTS);
          this.entries.delete(agentId);
        }, RELEASE_GRACE_MS);
      }
    };
  }

  dispose(): void {
    if (this.pillCacheTimer !== null) {
      clearTimeout(this.pillCacheTimer);
      this.pillCacheTimer = null;
    }
    this.flushPillSummaryCache();
    this.disposed = true;

    this.unsubTelemetrySync();
    this.unsubPrefs();
    this.unsubAgentUpdates();
    this.teardownWorkspaceHeaderButtons();

    for (const entry of this.entries.values()) {
      if (entry.releaseGraceTimer !== null) {
        clearTimeout(entry.releaseGraceTimer);
        entry.releaseGraceTimer = null;
      }
      this.stopEntrySubscription(entry);
    }
    this.entries.clear();
    this.coldSnapshots.clear();
    this.agentListeners.clear();
    this.prefListeners.clear();
    this.cachedPillSummaries.clear();
  }

  private readLiveAgent(agentId: string): RawClientAgentSnapshot | null {
    try {
      const live = this.client.paseo.agents
        .ref(agentId)
        .current() as unknown as RawClientAgentSnapshot | null;
      if (live && live.id === agentId && !live.archivedAt) {
        return live;
      }
    } catch {
      // ignore
    }
    return null;
  }

  private buildInitialSnapshot(agentId: string): AgentPillSnapshot {
    const live = this.readLiveAgent(agentId);
    const cachedTelemetry = getCachedAgentTelemetry(agentId);
    const provider =
      (typeof live?.provider === "string" && live.provider) || cachedTelemetry?.provider || "";
    const status =
      (typeof live?.status === "string" && live.status) || cachedTelemetry?.status || "idle";
    const persisted = this.cachedPillSummaries.get(agentId) ?? null;
    const summary = persisted ?? buildFallbackSummaryFromLastUsage(live?.lastUsage, provider);
    return {
      telemetry: cachedTelemetry,
      cachedSummary: summary,
      provider,
      status,
    };
  }

  private rebuildEntrySnapshot(entry: RetainedAgentEntry): void {
    const prev = entry.snapshot;
    if (
      prev.telemetry === entry.latest &&
      prev.cachedSummary === entry.cachedSummary &&
      prev.provider === entry.provider &&
      prev.status === entry.status
    ) {
      return;
    }
    entry.snapshot = {
      telemetry: entry.latest,
      cachedSummary: entry.cachedSummary,
      provider: entry.provider,
      status: entry.status,
    };
  }

  private emitPrefs(): void {
    for (const fn of this.prefListeners) {
      try {
        fn();
      } catch {
        // ignore
      }
    }
  }

  private emitAgent(agentId: string): void {
    const set = this.agentListeners.get(agentId);
    if (!set) return;
    for (const fn of set) {
      try {
        fn();
      } catch {
        // ignore
      }
    }
  }

  private flushPillSummaryCache(): void {
    if (!this.pillCacheDirty) return;
    this.pillCacheDirty = false;
    writeCachedPillSummaries(this.cachedPillSummaries);
  }

  private schedulePillSummaryCacheFlush(): void {
    if (this.disposed) return;
    this.pillCacheDirty = true;
    if (this.pillCacheTimer !== null) return;
    this.pillCacheTimer = setTimeout(() => {
      this.pillCacheTimer = null;
      this.flushPillSummaryCache();
    }, PILL_CACHE_FLUSH_MS);
  }

  private rememberPillSummary(agentId: string, data: SessionTelemetry): void {
    const summary = buildSummaryFromTelemetry(data);
    if (!summary) return;
    const entry = this.entries.get(agentId);
    if (entry) {
      entry.cachedSummary = summary;
    }
    const prev = this.cachedPillSummaries.get(agentId);
    if (
      prev &&
      prev.speedVal === summary.speedVal &&
      prev.speedEstimated === summary.speedEstimated &&
      prev.totalTokens === summary.totalTokens &&
      prev.cacheHitRatePct === summary.cacheHitRatePct &&
      prev.ctxUsedPct === summary.ctxUsedPct &&
      prev.ctxCompacted === summary.ctxCompacted &&
      prev.quotaAvailable === summary.quotaAvailable &&
      prev.quotaFiveRem === summary.quotaFiveRem &&
      prev.quotaWeekRem === summary.quotaWeekRem &&
      (prev.primaryWindowLabel ?? null) === (summary.primaryWindowLabel ?? null) &&
      (prev.balanceSummary ?? null) === (summary.balanceSummary ?? null)
    ) {
      return;
    }
    if (this.cachedPillSummaries.has(agentId)) {
      this.cachedPillSummaries.delete(agentId);
    }
    while (this.cachedPillSummaries.size >= MAX_CACHED_SUMMARIES) {
      let oldestKey: string | undefined;
      let oldestSavedAt = Number.POSITIVE_INFINITY;
      for (const [key, item] of this.cachedPillSummaries.entries()) {
        if (item.savedAtMs < oldestSavedAt) {
          oldestSavedAt = item.savedAtMs;
          oldestKey = key;
        }
      }
      if (oldestKey === undefined) break;
      this.cachedPillSummaries.delete(oldestKey);
    }
    this.cachedPillSummaries.set(agentId, summary);
    this.schedulePillSummaryCacheFlush();
  }

  private clearEntryTimers(entry: RetainedAgentEntry): void {
    if (entry.reconnectTimer !== null) {
      clearTimeout(entry.reconnectTimer);
      entry.reconnectTimer = null;
    }
    if (entry.snapshotSyncTimer !== null) {
      clearTimeout(entry.snapshotSyncTimer);
      entry.snapshotSyncTimer = null;
    }
    entry.snapshotSyncLastSig = null;
    entry.snapshotSyncPendingSig = null;
  }

  private stopEntrySubscription(entry: RetainedAgentEntry): void {
    this.clearEntryTimers(entry);
    entry.reconnectAttempts = 0;
    setAgentControllerWatched(entry.agentId, false);
    if (entry.sub) {
      const fn = entry.sub;
      entry.sub = null;
      try {
        fn();
      } catch {
        // ignore
      }
    }
  }

  private scheduleReconnect(entry: RetainedAgentEntry): void {
    if (
      this.disposed ||
      entry.refCount <= 0 ||
      this.entries.get(entry.agentId) !== entry ||
      entry.reconnectTimer !== null
    ) {
      return;
    }
    const attempt = entry.reconnectAttempts + 1;
    if (attempt > MAX_RECONNECT_ATTEMPTS) return;
    entry.reconnectAttempts = attempt;
    const delayMs = Math.min(30_000, 1_500 * 2 ** (attempt - 1));
    entry.reconnectTimer = setTimeout(() => {
      entry.reconnectTimer = null;
      if (!this.disposed && entry.refCount > 0 && this.entries.get(entry.agentId) === entry) {
        this.startEntrySubscription(entry);
      }
    }, delayMs);
  }

  private startEntrySubscription(entry: RetainedAgentEntry): void {
    if (this.disposed || entry.refCount <= 0 || entry.sub) return;
    if (entry.reconnectTimer !== null) {
      clearTimeout(entry.reconnectTimer);
      entry.reconnectTimer = null;
    }

    const agentId = entry.agentId;
    const liveCurrent = this.readLiveAgent(agentId);
    if (
      liveCurrent &&
      (liveCurrent.archivedAt ||
        liveCurrent.background ||
        !liveCurrent.workspaceId ||
        liveCurrent.status === "closed")
    ) {
      entry.stoppedForInactive = true;
      if (typeof liveCurrent.status === "string" && liveCurrent.status) {
        entry.status = liveCurrent.status;
      }
      return;
    }

    entry.stoppedForInactive = false;
    setAgentControllerWatched(agentId, true);

    if (liveCurrent) {
      const liveBuilt = buildClientAgentSnapshotPayload(liveCurrent);
      if (liveBuilt) {
        const curUpdatedMs =
          typeof entry.rawSnapshot?.updatedAt === "string"
            ? Date.parse(entry.rawSnapshot.updatedAt)
            : 0;
        const liveUpdatedMs =
          typeof liveCurrent.updatedAt === "string" ? Date.parse(liveCurrent.updatedAt) : 0;
        if (
          !entry.rawSnapshot ||
          (Number.isFinite(liveUpdatedMs) &&
            (!Number.isFinite(curUpdatedMs) || liveUpdatedMs >= curUpdatedMs))
        ) {
          entry.rawSnapshot = liveBuilt.patch;
          entry.rawSnapshotSig = liveBuilt.sig;
        }
      }
    }

    const sentSnapshotSig = entry.rawSnapshotSig;
    const handle = this.client.subscribe(
      watchAgentTelemetrySub,
      entry.rawSnapshot ? { agentId, initialSnapshot: entry.rawSnapshot } : { agentId },
      (event) => {
        if (this.disposed || this.entries.get(agentId) !== entry) return;
        entry.reconnectAttempts = 0;
        entry.latest = event;
        if (event.provider) entry.provider = event.provider;
        if (event.status) entry.status = event.status;
        this.rememberPillSummary(agentId, event);
        this.rebuildEntrySnapshot(entry);
        publishAgentTelemetry(agentId, event);
        this.emitAgent(agentId);
      },
      {
        onClosed: () => {
          if (entry.sub === handle) {
            entry.sub = null;
          }
          setAgentControllerWatched(agentId, false);
          this.scheduleReconnect(entry);
        },
      },
    );
    entry.sub = handle;
    void handle.ready.then(
      () => {
        if (
          !this.disposed &&
          entry.sub === handle &&
          sentSnapshotSig &&
          entry.snapshotSyncLastSig === null
        ) {
          entry.snapshotSyncLastSig = sentSnapshotSig;
        }
      },
      () => {
        if (entry.sub === handle) {
          entry.sub = null;
        }
        setAgentControllerWatched(agentId, false);
        this.scheduleReconnect(entry);
      },
    );
  }

  private handleRetainedAgentUpdate(entry: RetainedAgentEntry, agent: RawClientAgentSnapshot): void {
    if (agent.archivedAt || agent.background || !agent.workspaceId || agent.status === "closed") {
      return;
    }

    const prevStatus = entry.status;
    let changed = false;
    if (typeof agent.workspaceId === "string" && agent.workspaceId) {
      entry.workspaceId = agent.workspaceId;
    }
    if (typeof agent.provider === "string" && agent.provider && agent.provider !== entry.provider) {
      entry.provider = agent.provider;
      changed = true;
    }
    if (typeof agent.status === "string" && agent.status && agent.status !== entry.status) {
      entry.status = agent.status;
      changed = true;
    }
    if (!entry.latest && !entry.cachedSummary) {
      const persisted = this.cachedPillSummaries.get(entry.agentId) ?? null;
      const fallback = persisted ?? buildFallbackSummaryFromLastUsage(agent.lastUsage, entry.provider);
      if (fallback) {
        entry.cachedSummary = fallback;
        changed = true;
      }
    }

    const built = buildClientAgentSnapshotPayload(agent);
    if (built) {
      entry.rawSnapshot = built.patch;
      entry.rawSnapshotSig = built.sig;
    }

    // Recover retained tabs whose agent runtime previously slept/closed (`status === "closed"`)
    // and just woke back into an active state (`"running"` / `"idle"` / `"initializing"`).
    const shouldRestartSub =
      !this.disposed &&
      entry.refCount > 0 &&
      !entry.sub &&
      (entry.stoppedForInactive ||
        prevStatus === "closed" ||
        (!entry.reconnectTimer && (entry.reconnectAttempts === 0 || entry.status === "running")));

    if (shouldRestartSub) {
      entry.reconnectAttempts = 0;
      entry.stoppedForInactive = false;
      this.startEntrySubscription(entry);
    } else if (built) {
      this.scheduleSnapshotSync(entry, built.patch, built.sig);
    }

    if (changed) {
      this.rebuildEntrySnapshot(entry);
      this.emitAgent(entry.agentId);
    }
  }

  private scheduleSnapshotSync(
    entry: RetainedAgentEntry,
    patch: Record<string, unknown>,
    sig: string,
  ): void {
    if (this.disposed || !entry.sub) return;
    if (entry.snapshotSyncLastSig === sig && entry.snapshotSyncTimer === null) return;
    if (entry.snapshotSyncPendingSig === sig) return;

    if (entry.snapshotSyncTimer !== null) {
      clearTimeout(entry.snapshotSyncTimer);
    }
    entry.snapshotSyncPendingSig = sig;
    entry.snapshotSyncTimer = setTimeout(() => {
      entry.snapshotSyncTimer = null;
      if (this.disposed || this.entries.get(entry.agentId) !== entry || !entry.sub) {
        if (entry.snapshotSyncPendingSig === sig) {
          entry.snapshotSyncPendingSig = null;
        }
        return;
      }
      void this.client
        .rpc(syncAgentSnapshotRpc, { agentId: entry.agentId, snapshot: patch })
        .then((res) => {
          if (this.disposed) return;
          if (
            res?.ok !== false &&
            (entry.snapshotSyncPendingSig === null || entry.snapshotSyncPendingSig === sig)
          ) {
            entry.snapshotSyncLastSig = sig;
          }
        })
        .catch(() => {
          // Leave snapshotSyncLastSig uncommitted so subsequent updates retry cleanly.
        })
        .finally(() => {
          if (entry.snapshotSyncPendingSig === sig) {
            entry.snapshotSyncPendingSig = null;
          }
        });
    }, SNAPSHOT_SYNC_DEBOUNCE_MS);
  }

  // -------------------------------------------------------------------------
  // Optional Workspace Header Button (only active when entryPlacement === "workspace_header")
  // -------------------------------------------------------------------------

  private teardownWorkspaceHeaderButtons(): void {
    this.workspaceHeaderPlacementGen += 1;
    if (this.workspaceUpdateUnsub) {
      try {
        this.workspaceUpdateUnsub();
      } catch {
        // ignore
      }
      this.workspaceUpdateUnsub = null;
    }
    if (this.workspaceListCleanup) {
      try {
        this.workspaceListCleanup();
      } catch {
        // ignore
      }
      this.workspaceListCleanup = null;
    }
    this.activeWorkspaceIds.clear();
    for (const entry of this.workspaceHeaderButtons.values()) {
      try {
        entry.reg.remove();
      } catch {
        // ignore
      }
    }
    this.workspaceHeaderButtons.clear();
  }

  private reconcileWorkspaceHeaderButtons(): void {
    if (this.disposed || this.currentPrefs.entryPlacement !== "workspace_header") {
      this.teardownWorkspaceHeaderButtons();
      return;
    }

    for (const [wsId, entry] of [...this.workspaceHeaderButtons.entries()]) {
      if (!this.activeWorkspaceIds.has(wsId)) {
        entry.reg.remove();
        this.workspaceHeaderButtons.delete(wsId);
      }
    }

    const title = this.currentPrefs.language === "en" ? "Usage Dashboard" : "用量看板";
    for (const wsId of this.activeWorkspaceIds) {
      const existing = this.workspaceHeaderButtons.get(wsId);
      if (!existing) {
        const reg = this.client.addHeaderButton({
          id: `ctx-dash-header-${sanitizeButtonIdPart(wsId)}`,
          workspaceId: wsId,
          button: {
            title,
            icon: SPEED_ICON,
            visible: true,
            behavior: {
              kind: "action",
              onPress: () => this.openGlobalDashboard(wsId, "", "global"),
            },
          },
        });
        this.workspaceHeaderButtons.set(wsId, { reg, title });
      } else if (existing.title !== title) {
        existing.title = title;
        existing.reg.update({ title });
      }
    }
  }

  private syncWorkspaceHeaderPlacement(): void {
    if (this.disposed || this.currentPrefs.entryPlacement !== "workspace_header") {
      this.teardownWorkspaceHeaderButtons();
      return;
    }

    this.reconcileWorkspaceHeaderButtons();
    if (this.workspaceUpdateUnsub) return;

    this.workspaceUpdateUnsub = this.client.paseo.workspaces.subscribe((update) => {
      if (this.disposed || this.currentPrefs.entryPlacement !== "workspace_header") return;
      const raw = update as unknown as {
        kind?: string;
        id?: string;
        workspace?: { id?: string; archivingAt?: string | null; archivedAt?: string | null };
        workspaceId?: string;
      };
      if (raw.kind === "remove") {
        const removedId = raw.id ?? raw.workspaceId ?? raw.workspace?.id;
        if (removedId) {
          this.activeWorkspaceIds.delete(removedId);
          this.reconcileWorkspaceHeaderButtons();
        }
      } else if (raw.workspace?.id) {
        if (raw.workspace.archivingAt || raw.workspace.archivedAt) {
          this.activeWorkspaceIds.delete(raw.workspace.id);
        } else {
          this.activeWorkspaceIds.add(raw.workspace.id);
        }
        this.reconcileWorkspaceHeaderButtons();
      }
    });

    const placementGen = ++this.workspaceHeaderPlacementGen;
    void this.client.paseo.workspaces
      .list({
        includeBackground: false,
        page: { limit: 100 },
        subscribe: {},
      })
      .then((result) => {
        if (
          this.disposed ||
          this.currentPrefs.entryPlacement !== "workspace_header" ||
          placementGen !== this.workspaceHeaderPlacementGen
        ) {
          void result.subscription?.release().catch(() => {});
          return;
        }
        const applyEntries = (
          entries: ReadonlyArray<{ id?: string; archivingAt?: string | null; archivedAt?: string | null }>,
        ) => {
          if (
            this.disposed ||
            this.currentPrefs.entryPlacement !== "workspace_header" ||
            placementGen !== this.workspaceHeaderPlacementGen
          ) {
            return;
          }
          this.activeWorkspaceIds.clear();
          for (const ws of entries) {
            if (ws.id && !ws.archivingAt && !ws.archivedAt) {
              this.activeWorkspaceIds.add(ws.id);
            }
          }
          this.reconcileWorkspaceHeaderButtons();
        };

        if (result.subscription) {
          const sub = result.subscription;
          let synced = false;
          let unsubObserver: (() => void) | null = null;
          if (typeof sub.subscribe === "function") {
            unsubObserver = sub.subscribe({
              snapshot: (snap) => {
                synced = true;
                applyEntries(snap.entries);
              },
              update: () => {},
            });
          }
          if (!synced) {
            applyEntries(result.entries);
          }
          this.workspaceListCleanup = () => {
            try {
              unsubObserver?.();
            } catch {
              // ignore
            }
            void sub.release().catch(() => {});
          };
        } else {
          applyEntries(result.entries);
        }
      })
      .catch(() => {
        // ignore initial workspace list failure
      });
  }
}

function useSharedPillData(
  coordinator: TelemetryPillCoordinator,
  agentId: string,
  workspaceId: string,
  enabled: boolean,
): AgentPillSnapshot {
  const subscribeAgent = useCallback(
    (onChange: () => void) =>
      enabled && agentId ? coordinator.subscribeAgent(agentId, onChange) : NOOP_UNSUBSCRIBE,
    [coordinator, enabled, agentId],
  );
  const getAgentSnapshot = useCallback(
    () => (enabled && agentId ? coordinator.getSnapshot(agentId) : EMPTY_PILL_SNAPSHOT),
    [coordinator, enabled, agentId],
  );
  const state = useSyncExternalStore(subscribeAgent, getAgentSnapshot);

  useEffect(() => {
    if (!enabled || !agentId) return;
    return coordinator.retain(agentId, workspaceId);
  }, [coordinator, enabled, agentId, workspaceId]);

  return state;
}

export function startPillController(
  client: PluginClientContext,
  openGlobalDashboard: GlobalDashboardOpener,
  openSettings: () => void,
): () => void {
  const coordinator = new TelemetryPillCoordinator(client, openGlobalDashboard);

  // Stable popover component identities created ONCE outside render so Paseo never remounts open popovers.
  const SpeedPopover = createSpeedPopover(openGlobalDashboard);
  const TokenPopover = createTokenPopover(openGlobalDashboard);
  const QuotaPopover = createQuotaPopover(openGlobalDashboard);
  const ContextPopover = createContextPopover(openSettings, openGlobalDashboard);
  const UnifiedPopover = createUnifiedPopover(openSettings, openGlobalDashboard);

  function SpeedPillItem({ agentId, workspaceId, openPopover }: PluginComposerPillItemProps) {
    const prefs = useSyncExternalStore(coordinator.subscribePrefs, coordinator.getPrefs);
    const enabled = prefs.pillLayout === "separate" && prefs.showSpeedPill;
    const state = useSharedPillData(coordinator, agentId, workspaceId, enabled);

    const handlePress = useCallback(() => {
      openPopover(SpeedPopover);
    }, [openPopover]);

    if (!enabled) return null;

    const d = state.telemetry;
    const c = d ? null : state.cachedSummary;
    const speedVal = d
      ? (d.speed.liveTokPerSec ?? d.speed.lastTurnTokPerSec ?? d.speed.avgTokPerSec)
      : (c?.speedVal ?? null);
    const speedEst = d ? d.speed.estimated : Boolean(c?.speedEstimated);
    const label = speedVal !== null ? `${formatSpeed(speedVal)}/s${speedEst ? "≈" : ""}` : "--";
    const t = getStrings(prefs.language);

    return (
      <ComposerPill
        icon={SPEED_ICON}
        label={label}
        title={t.speedTitle}
        onPress={handlePress}
      />
    );
  }

  function TokenPillItem({ agentId, workspaceId, openPopover }: PluginComposerPillItemProps) {
    const prefs = useSyncExternalStore(coordinator.subscribePrefs, coordinator.getPrefs);
    const enabled = prefs.pillLayout === "separate" && prefs.showTokenPill;
    const state = useSharedPillData(coordinator, agentId, workspaceId, enabled);

    const handlePress = useCallback(() => {
      openPopover(TokenPopover);
    }, [openPopover]);

    if (!enabled) return null;

    const d = state.telemetry;
    const c = d ? null : state.cachedSummary;
    const label = d
      ? formatTokenPillLabel(d, prefs)
      : c
        ? formatTokenSummaryLabel(c.totalTokens, c.cacheHitRatePct, prefs)
        : "--";
    const t = getStrings(prefs.language);

    return (
      <ComposerPill
        icon={TOKEN_DB_ICON}
        label={label}
        title={t.tokenCacheTitle}
        onPress={handlePress}
      />
    );
  }

  function QuotaPillItem({ agentId, workspaceId, openPopover }: PluginComposerPillItemProps) {
    const prefs = useSyncExternalStore(coordinator.subscribePrefs, coordinator.getPrefs);
    const enabled = prefs.pillLayout === "separate" && prefs.showQuotaPill;
    const state = useSharedPillData(coordinator, agentId, workspaceId, enabled);

    const handlePress = useCallback(() => {
      openPopover(QuotaPopover);
    }, [openPopover]);

    if (!enabled) return null;

    const d = state.telemetry;
    const c = d ? null : state.cachedSummary;
    const effectiveProvider = (d?.provider ?? state.provider ?? "").toLowerCase().trim();
    const isKnownProvider = effectiveProvider.length > 0 && effectiveProvider !== "unknown";
    const hasQuota = Boolean(d ? d.quota.available : c?.quotaAvailable);
    if (!hasQuota && !isKnownProvider) return null;

    const t = getStrings(prefs.language);
    if (!hasQuota) {
      return (
        <ComposerPill
          icon={makeRingSvg(0, ringColorForRemainingPct(null))}
          label={t.pillTabQuota}
          title={t.quotaTitle}
          onPress={handlePress}
        />
      );
    }

    const b0 = d?.quota.balances?.[0] ?? null;
    const derivedBalanceRemPct =
      d && d.quota.fiveHourRemainingPct === null && b0 && b0.limit !== null && b0.limit > 0
        ? b0.remaining !== null
          ? Math.max(0, Math.min(100, (b0.remaining / b0.limit) * 100))
          : b0.used !== null
            ? Math.max(0, Math.min(100, (1 - b0.used / b0.limit) * 100))
            : null
        : null;
    const quotaRem = d
      ? (d.quota.fiveHourRemainingPct ?? d.quota.weeklyRemainingPct ?? derivedBalanceRemPct)
      : (c?.quotaFiveRem ?? c?.quotaWeekRem ?? null);
    const label = d
      ? formatQuotaPillLabel(d, prefs)
      : c
        ? formatQuotaSummaryLabel(c, prefs)
        : "--";
    const icon = makeRingSvg(quotaRem ?? 0, ringColorForRemainingPct(quotaRem));

    return (
      <ComposerPill
        icon={icon}
        label={label}
        title={t.quotaTitle}
        onPress={handlePress}
      />
    );
  }

  function ContextPillItem({ agentId, workspaceId, openPopover }: PluginComposerPillItemProps) {
    const prefs = useSyncExternalStore(coordinator.subscribePrefs, coordinator.getPrefs);
    const enabled = prefs.pillLayout === "separate" && prefs.showContextPill;
    const state = useSharedPillData(coordinator, agentId, workspaceId, enabled);

    const handlePress = useCallback(() => {
      openPopover(ContextPopover);
    }, [openPopover]);

    if (!enabled) return null;

    const d = state.telemetry;
    const c = d ? null : state.cachedSummary;
    const ctxPct = d ? d.context.usedPct : (c?.ctxUsedPct ?? 0);
    const label = !d && !c ? "--" : `${Math.round(ctxPct)}%`;
    const icon = d
      ? makeContextIcon(d.context.usedPct, d.context.trend, prefs.contextIconStyle)
      : makeContextIconFromFlag(ctxPct, Boolean(c?.ctxCompacted), prefs.contextIconStyle);
    const t = getStrings(prefs.language);

    return (
      <ComposerPill
        icon={icon}
        label={label}
        title={t.contextWindowTitle}
        onPress={handlePress}
      />
    );
  }

  function UnifiedPillItem({ agentId, workspaceId, openPopover }: PluginComposerPillItemProps) {
    const prefs = useSyncExternalStore(coordinator.subscribePrefs, coordinator.getPrefs);
    const enabled = prefs.pillLayout === "merged";
    const state = useSharedPillData(coordinator, agentId, workspaceId, enabled);

    const handlePress = useCallback(() => {
      openPopover(UnifiedPopover);
    }, [openPopover]);

    if (!enabled) return null;

    const d = state.telemetry;
    const c = d ? null : state.cachedSummary;
    const label = d
      ? formatUnifiedPillLabel(d, prefs)
      : c
        ? formatUnifiedSummaryLabel(c)
        : "--";
    const ctxPct = d ? d.context.usedPct : (c?.ctxUsedPct ?? 0);
    const icon = d
      ? makeContextIcon(d.context.usedPct, d.context.trend, prefs.contextIconStyle)
      : makeContextIconFromFlag(ctxPct, Boolean(c?.ctxCompacted), prefs.contextIconStyle);
    const title = prefs.language === "en" ? "Usage & Context" : "用量与上下文";

    return (
      <ComposerPill
        icon={icon}
        label={label}
        title={title}
        onPress={handlePress}
      />
    );
  }

  const initialPrefs = coordinator.getPrefs();
  const initialStrings = getStrings(initialPrefs.language);

  // Register 5 declarative composer pill items in exact display order: speed, token, quota, context, unified.
  const removeSpeed = client.addComposerPillItem({
    id: "speed",
    title: initialStrings.speedTitle,
    Component: SpeedPillItem,
  });
  const removeToken = client.addComposerPillItem({
    id: "token",
    title: initialStrings.tokenCacheTitle,
    Component: TokenPillItem,
  });
  const removeQuota = client.addComposerPillItem({
    id: "quota",
    title: initialStrings.quotaTitle,
    Component: QuotaPillItem,
  });
  const removeContext = client.addComposerPillItem({
    id: "context",
    title: initialStrings.contextWindowTitle,
    Component: ContextPillItem,
  });
  const removeUnified = client.addComposerPillItem({
    id: "unified",
    title: initialPrefs.language === "en" ? "Usage & Context" : "用量与上下文",
    Component: UnifiedPillItem,
  });

  return () => {
    removeUnified();
    removeContext();
    removeQuota();
    removeToken();
    removeSpeed();
    coordinator.dispose();
  };
}
