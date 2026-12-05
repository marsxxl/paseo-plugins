import { usePaseo, useRpc, useSettings } from "@getpaseo/plugin/client";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  getAgentTelemetryRpc,
  getContextInspectorRpc,
  getGlobalInsightsRpc,
  isAntigravityProvider,
  refreshTelemetryRpc,
  type ContextInspectorData,
  type GlobalInsights,
  type ProviderFilter,
  type SessionSortKey,
  type SessionTelemetry,
  type TimeRange,
} from "../shared/contracts.js";
import {
  DEFAULT_DASHBOARD_SETTINGS,
  DashboardSettingsSchema,
  dashboardSettings,
  type DashboardSettings,
} from "../shared/settings.js";
import { clearIconSvgCaches } from "./icons.js";

// ---------------------------------------------------------------------------
// Shared client-side preference pub-sub & serialized multi-instance save queue
// ---------------------------------------------------------------------------

type SettingsHookState = ReturnType<typeof useSettings<typeof DashboardSettingsSchema>>;
type ReadySettingsState = Extract<SettingsHookState, { status: "ready" }>;

interface PrefDriver {
  getState: () => SettingsHookState;
}

const MAX_PREF_SAVE_RETRIES = 3;
const prefListeners = new Set<(prefs: DashboardSettings) => void>();
const prefUiListeners = new Set<() => void>();
const activePrefDrivers = new Set<PrefDriver>();
let lastNotifiedPrefsKey = JSON.stringify(DEFAULT_DASHBOARD_SETTINGS);
let sharedPendingPatch: Partial<DashboardSettings> | null = null;
let sharedOptimisticValues: DashboardSettings | null = null;
let sharedOptimisticBaseRev: string | null = null;
let sharedFlushInFlight: Promise<void> | null = null;
let sharedRevisionWaiters: Array<() => void> = [];

function notifyPrefUiListeners(): void {
  for (const fn of prefUiListeners) {
    try {
      fn();
    } catch {
      // ignore
    }
  }
}

function setSharedOptimisticValues(
  next: DashboardSettings | null,
  baseRev: string | null = null,
): void {
  sharedOptimisticValues = next;
  sharedOptimisticBaseRev = next ? baseRev : null;
  notifyPrefUiListeners();
}

function wakeSharedRevisionWaiters(): void {
  if (sharedRevisionWaiters.length === 0) return;
  const waiters = sharedRevisionWaiters.splice(0);
  for (const wake of waiters) {
    try {
      wake();
    } catch {
      // ignore
    }
  }
}

function findReadyPrefDriver(
  preferred?: PrefDriver,
  avoidRevision?: string,
): ReadySettingsState | null {
  let fallback: ReadySettingsState | null = null;
  if (preferred) {
    const s = preferred.getState();
    if (s.status === "ready") {
      if (!avoidRevision || s.revision !== avoidRevision) return s;
      fallback = s;
    }
  }
  for (const driver of activePrefDrivers) {
    const s = driver.getState();
    if (s.status === "ready") {
      if (!avoidRevision || s.revision !== avoidRevision) return s;
      if (!fallback) fallback = s;
    }
  }
  return fallback;
}

function waitForNextSharedRevision(prevRevision: string): Promise<void> {
  const alreadyUpdated = findReadyPrefDriver(undefined, prevRevision);
  if (alreadyUpdated && alreadyUpdated.revision !== prevRevision) {
    return Promise.resolve();
  }
  return new Promise<void>((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(finish, 250);
    sharedRevisionWaiters.push(finish);
  });
}

function hasSharedPendingPatch(): boolean {
  return sharedPendingPatch !== null;
}

function takeSharedPendingPatch(): Partial<DashboardSettings> | null {
  const queued = sharedPendingPatch;
  sharedPendingPatch = null;
  return queued;
}

function flushSharedPreferences(preferredDriver?: PrefDriver): Promise<void> {
  if (sharedFlushInFlight) {
    return sharedFlushInFlight;
  }

  const run = (async () => {
    let lastSavedRev: string | null = null;
    while (hasSharedPendingPatch()) {
      const initialBatch = takeSharedPendingPatch();
      if (!initialBatch) break;

      let mergedBatch: Partial<DashboardSettings> = { ...initialBatch };
      let saved = false;
      let lastTriedRev: string | undefined;

      for (let attempt = 0; attempt <= MAX_PREF_SAVE_RETRIES; attempt += 1) {
        const extra = takeSharedPendingPatch();
        if (extra) {
          mergedBatch = { ...mergedBatch, ...extra };
        }

        const cur = findReadyPrefDriver(preferredDriver, lastTriedRev);
        if (!cur) break;

        const prevRev = cur.revision;
        lastTriedRev = prevRev;
        const next: DashboardSettings = { ...cur.values, ...mergedBatch };
        setSharedOptimisticValues(next, prevRev);
        notifyPreferenceChanges(next);

        let ok = false;
        try {
          ok = await cur.save(next, prevRev);
        } catch {
          ok = false;
        }

        if (ok) {
          saved = true;
          lastSavedRev = prevRev;
          if (hasSharedPendingPatch()) {
            await waitForNextSharedRevision(prevRev);
          }
          break;
        }

        // Revision conflict across instances or daemon: reload and retry with bounded attempts
        if (attempt < MAX_PREF_SAVE_RETRIES) {
          try {
            await cur.reload();
          } catch {
            // ignore transient reload error
          }
          await waitForNextSharedRevision(prevRev);
        }
      }

      if (!saved) {
        sharedPendingPatch = null;
        setSharedOptimisticValues(null);
        const latest = findReadyPrefDriver(preferredDriver);
        if (latest) {
          notifyPreferenceChanges(latest.values);
        }
        return;
      }
    }

    // Hold optimistic values briefly until the persisted revision arrives so UI never flickers
    if (lastSavedRev !== null && sharedOptimisticValues !== null) {
      await waitForNextSharedRevision(lastSavedRev);
    }
    if (!hasSharedPendingPatch()) {
      setSharedOptimisticValues(null);
    }
  })();

  sharedFlushInFlight = run;
  return run.finally(() => {
    if (sharedFlushInFlight === run) {
      sharedFlushInFlight = null;
    }
    if (hasSharedPendingPatch() && activePrefDrivers.size > 0) {
      void flushSharedPreferences(preferredDriver);
    }
  });
}

export function subscribePreferenceChanges(listener: (prefs: DashboardSettings) => void): () => void {
  prefListeners.add(listener);
  return () => {
    prefListeners.delete(listener);
  };
}

export function notifyPreferenceChanges(prefs: DashboardSettings): void {
  const key = JSON.stringify(prefs);
  if (key === lastNotifiedPrefsKey) return;
  lastNotifiedPrefsKey = key;
  for (const fn of prefListeners) {
    try {
      fn(prefs);
    } catch {
      // ignore
    }
  }
}

export function useDashboardPreferences() {
  const state = useSettings(dashboardSettings);
  const [, setOptimisticTick] = useState(0);
  const baseValues: DashboardSettings =
    state.status === "ready" ? state.values : DEFAULT_DASHBOARD_SETTINGS;
  const values: DashboardSettings = sharedOptimisticValues ?? baseValues;
  const readyRevision = state.status === "ready" ? state.revision : "";

  const valuesRef = useRef(baseValues);
  valuesRef.current = baseValues;

  const stateRef = useRef(state);
  stateRef.current = state;

  const driverRef = useRef<PrefDriver | null>(null);
  if (!driverRef.current) {
    driverRef.current = { getState: () => stateRef.current };
  }

  // Register this mounted consumer as an active settings driver and subscribe to optimistic UI updates
  useEffect(() => {
    const driver = driverRef.current!;
    activePrefDrivers.add(driver);
    const onUiUpdate = () => setOptimisticTick((n) => n + 1);
    prefUiListeners.add(onUiUpdate);
    return () => {
      activePrefDrivers.delete(driver);
      prefUiListeners.delete(onUiUpdate);
    };
  }, []);

  // Notify pill controller and wake queued multi-instance writers when persisted revision advances
  useEffect(() => {
    if (readyRevision) {
      if (
        sharedOptimisticValues !== null &&
        sharedOptimisticBaseRev !== null &&
        readyRevision !== sharedOptimisticBaseRev &&
        sharedPendingPatch === null &&
        sharedFlushInFlight === null
      ) {
        setSharedOptimisticValues(null);
      }
      if (sharedPendingPatch === null && sharedFlushInFlight === null) {
        notifyPreferenceChanges(valuesRef.current);
      }
      wakeSharedRevisionWaiters();
    }
  }, [readyRevision]);

  const update = useCallback(async (patch: Partial<DashboardSettings>) => {
    sharedPendingPatch = sharedPendingPatch
      ? { ...sharedPendingPatch, ...patch }
      : { ...patch };

    // Immediately reflect merged optimistic values across all mounted consumers
    const driver = driverRef.current ?? undefined;
    const ready = findReadyPrefDriver(driver);
    const base = sharedOptimisticValues ?? ready?.values ?? valuesRef.current;
    const optimistic: DashboardSettings = { ...base, ...sharedPendingPatch };
    setSharedOptimisticValues(optimistic, ready?.revision ?? sharedOptimisticBaseRev);
    notifyPreferenceChanges(optimistic);

    return flushSharedPreferences(driver);
  }, []);

  return { values, update, state };
}

// ---------------------------------------------------------------------------
// Shared client-side telemetry cache fed by pill-controller's single stream
// ---------------------------------------------------------------------------

const MAX_CLIENT_CACHE = 120;
const telemetryStore = new Map<string, SessionTelemetry>();
const telemetryListeners = new Map<string, Set<(data: SessionTelemetry) => void>>();
const anyTelemetryListeners = new Set<(agentId: string, data: SessionTelemetry) => void>();
const controllerWatchedAgents = new Set<string>();
const inFlightAgentTelemetry = new Map<string, Promise<SessionTelemetry>>();
const lastOnDemandFetchAt = new Map<string, number>();
const ON_DEMAND_FETCH_COOLDOWN_MS = 15_000;

function setClientBoundedCache<K, V>(map: Map<K, V>, key: K, value: V, maxEntries: number): void {
  if (map.has(key)) {
    map.delete(key);
  }
  map.set(key, value);
  while (map.size > maxEntries) {
    const oldest = map.keys().next().value;
    if (oldest === undefined) break;
    map.delete(oldest);
  }
}

export function setAgentControllerWatched(agentId: string, watched: boolean): void {
  if (watched) controllerWatchedAgents.add(agentId);
  else controllerWatchedAgents.delete(agentId);
}

export function subscribeAnyAgentTelemetry(
  listener: (agentId: string, data: SessionTelemetry) => void,
): () => void {
  anyTelemetryListeners.add(listener);
  return () => {
    anyTelemetryListeners.delete(listener);
  };
}

export function publishAgentTelemetry(agentId: string, data: SessionTelemetry): void {
  setClientBoundedCache(telemetryStore, agentId, data, MAX_CLIENT_CACHE);
  const listeners = telemetryListeners.get(agentId);
  if (listeners) {
    for (const fn of listeners) {
      try {
        fn(data);
      } catch {
        // ignore
      }
    }
  }
  for (const fn of anyTelemetryListeners) {
    try {
      fn(agentId, data);
    } catch {
      // ignore
    }
  }
}

export function clearAgentTelemetry(agentId: string): void {
  telemetryStore.delete(agentId);
  lastOnDemandFetchAt.delete(agentId);
  inspectorClientCache.delete(agentId);
}

export function resetClientTelemetryState(): void {
  prefListeners.clear();
  prefUiListeners.clear();
  activePrefDrivers.clear();
  sharedPendingPatch = null;
  sharedOptimisticValues = null;
  sharedOptimisticBaseRev = null;
  sharedFlushInFlight = null;
  wakeSharedRevisionWaiters();
  lastNotifiedPrefsKey = JSON.stringify(DEFAULT_DASHBOARD_SETTINGS);
  telemetryStore.clear();
  telemetryListeners.clear();
  anyTelemetryListeners.clear();
  controllerWatchedAgents.clear();
  inFlightAgentTelemetry.clear();
  lastOnDemandFetchAt.clear();
  globalInsightsCache.clear();
  inspectorClientCache.clear();
  clearIconSvgCaches();
}

export function getCachedAgentTelemetry(agentId: string): SessionTelemetry | null {
  return telemetryStore.get(agentId) ?? null;
}

function subscribeCachedAgentTelemetry(
  agentId: string,
  listener: (data: SessionTelemetry) => void,
): () => void {
  let set = telemetryListeners.get(agentId);
  if (!set) {
    set = new Set();
    telemetryListeners.set(agentId, set);
  }
  set.add(listener);
  return () => {
    const cur = telemetryListeners.get(agentId);
    if (!cur) return;
    cur.delete(listener);
    if (cur.size === 0) telemetryListeners.delete(agentId);
  };
}

export interface UseAgentTelemetryOptions {
  /**
   * Explicit user intent to fetch provider quota on mount/open (e.g., manually opening
   * Quota popover for a non-Antigravity agent). Never enabled on passive mounts or timers,
   * and always ignored for Antigravity providers.
   */
  allowInitialQuotaFetch?: boolean;
  /**
   * Load today/month aggregated token & cost totals on mount (used by Token/Unified popovers).
   * Kept false on passive pills so server `global-analytics.js` stays unloaded until opened.
   */
  includeTotalsSummary?: boolean;
}

export function useAgentTelemetry(agentId: string, options?: UseAgentTelemetryOptions) {
  const allowInitialQuotaFetch = options?.allowInitialQuotaFetch === true;
  const includeTotalsSummary = options?.includeTotalsSummary === true;
  const [data, setData] = useState<SessionTelemetry | null>(() => getCachedAgentTelemetry(agentId));
  const [loading, setLoading] = useState<boolean>(() => getCachedAgentTelemetry(agentId) === null);
  const paseo = usePaseo();
  const getTelemetry = useRpc(getAgentTelemetryRpc);
  const refreshRpc = useRpc(refreshTelemetryRpc);
  const activeAgentIdRef = useRef(agentId);
  activeAgentIdRef.current = agentId;
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const cached = getCachedAgentTelemetry(agentId);
    setData(cached);
    setLoading(cached === null);

    let cancelled = false;
    let latestStatus = cached?.status ?? "idle";
    let initialResolved = cached !== null;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    let agentUpdateDebounceTimer: ReturnType<typeof setTimeout> | null = null;

    const unsub = subscribeCachedAgentTelemetry(agentId, (next) => {
      latestStatus = next.status;
      initialResolved = true;
      setData(next);
      setLoading(false);
    });

    const fetchCoalesced = (
      force = false,
      allowQuotaFetch = false,
      wantTotals = includeTotalsSummary,
    ): Promise<SessionTelemetry> => {
      const curCached = getCachedAgentTelemetry(agentId);
      // Antigravity Safety Guard (Rule #1): never request quota fetch for Antigravity
      const safeAllowQuota =
        allowQuotaFetch === true && !(curCached && isAntigravityProvider(curCached.provider));
      if (!force && !safeAllowQuota && !wantTotals) {
        const existing = inFlightAgentTelemetry.get(agentId);
        if (existing) return existing;
      }
      const p = getTelemetry({
        agentId,
        ...(force ? { forceRefresh: true } : {}),
        allowQuotaFetch: safeAllowQuota,
        ...(wantTotals ? { includeTotalsSummary: true } : {}),
      })
        .then((res) => {
          setClientBoundedCache(lastOnDemandFetchAt, agentId, Date.now(), MAX_CLIENT_CACHE);
          publishAgentTelemetry(agentId, res);
          return res;
        })
        .finally(() => {
          if (inFlightAgentTelemetry.get(agentId) === p) {
            inFlightAgentTelemetry.delete(agentId);
          }
        });
      inFlightAgentTelemetry.set(agentId, p);
      return p;
    };

    const stopRunningPoll = () => {
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
    };

    const startRunningPoll = () => {
      if (cancelled || pollTimer || controllerWatchedAgents.has(agentId)) return;
      pollTimer = setInterval(() => {
        if (!initialResolved) return;
        if (controllerWatchedAgents.has(agentId) || latestStatus !== "running") {
          stopRunningPoll();
          return;
        }
        // Background timer NEVER requests provider quota fetch
        void fetchCoalesced(false, false)
          .then((res) => {
            latestStatus = res.status;
            if (!cancelled) {
              setData(res);
              setLoading(false);
            }
            if (res.status !== "running") {
              stopRunningPoll();
            }
          })
          .catch(() => {
            // ignore transient error
          });
      }, 4_000);
    };

    const cachedUpdatedAtMs = cached ? Date.parse(cached.updatedAt) : 0;
    const isStale = !cached || !Number.isFinite(cachedUpdatedAtMs) || Date.now() - cachedUpdatedAtMs > 20_000;
    const lastMountFetch = lastOnDemandFetchAt.get(agentId) ?? 0;
    const isControllerWatched = controllerWatchedAgents.has(agentId);
    const wantExplicitQuotaFetch =
      allowInitialQuotaFetch && !(cached && isAntigravityProvider(cached.provider));
    const wantInitialTotalsFetch =
      includeTotalsSummary &&
      (cached === null ||
        (cached.tokens.todayTotalTokens === 0 && cached.tokens.monthTotalTokens === 0));
    const canOnDemandFetch =
      cached === null ||
      wantExplicitQuotaFetch ||
      wantInitialTotalsFetch ||
      (!isControllerWatched && isStale && Date.now() - lastMountFetch >= ON_DEMAND_FETCH_COOLDOWN_MS);

    if (canOnDemandFetch) {
      fetchCoalesced(false, wantExplicitQuotaFetch, includeTotalsSummary)
        .then((res) => {
          latestStatus = res.status;
          initialResolved = true;
          if (!cancelled) {
            setData(res);
            setLoading(false);
            if (!controllerWatchedAgents.has(agentId) && res.status === "running") {
              startRunningPoll();
            }
          }
        })
        .catch(() => {
          initialResolved = true;
          if (!cancelled) setLoading(false);
        });
    } else if (!isControllerWatched && latestStatus === "running") {
      startRunningPoll();
    }

    // Event-driven wakeup for unwatched idle agents (e.g. composer pills disabled or older idle agent):
    // listen to Paseo agent updates so when the agent later starts running or finishes a turn,
    // this view refreshes automatically with `allowQuotaFetch: false`.
    let lastObservedUsageSig = "";
    const initialLiveAgent = paseo.agents.ref(agentId).current() as unknown as {
      provider?: string | null;
      model?: string | null;
      thinkingOptionId?: string | null;
    } | null;
    let lastObservedProvider: string | null =
      typeof initialLiveAgent?.provider === "string"
        ? initialLiveAgent.provider
        : (cached?.provider ?? null);
    let lastObservedModel: string | null =
      typeof initialLiveAgent?.model === "string" ? initialLiveAgent.model : null;
    let lastObservedThinking: string | null =
      typeof initialLiveAgent?.thinkingOptionId === "string"
        ? initialLiveAgent.thinkingOptionId
        : null;
    let hasObservedModel = initialLiveAgent !== null && "model" in initialLiveAgent;
    let hasObservedThinking =
      initialLiveAgent !== null && "thinkingOptionId" in initialLiveAgent;
    const scheduleAutoRefresh = () => {
      if (cancelled || controllerWatchedAgents.has(agentId)) return;
      if (agentUpdateDebounceTimer) clearTimeout(agentUpdateDebounceTimer);
      agentUpdateDebounceTimer = setTimeout(() => {
        agentUpdateDebounceTimer = null;
        if (cancelled || controllerWatchedAgents.has(agentId)) return;
        void fetchCoalesced(false, false)
          .then((res) => {
            latestStatus = res.status;
            initialResolved = true;
            if (!cancelled) {
              setData(res);
              setLoading(false);
            }
            if (res.status === "running") startRunningPoll();
            else stopRunningPoll();
          })
          .catch(() => {
            // ignore transient error
          });
      }, 250);
    };

    const unsubAgentUpdates = paseo.agents.subscribe((update) => {
      if (cancelled || controllerWatchedAgents.has(agentId)) return;
      const raw = update as unknown as {
        agent?: {
          id?: string;
          status?: string | null;
          provider?: string | null;
          model?: string | null;
          thinkingOptionId?: string | null;
          lastUsage?: {
            inputTokens?: number | null;
            cachedInputTokens?: number | null;
            outputTokens?: number | null;
            contextWindowUsedTokens?: number | null;
          } | null;
        };
      };
      const agent = raw.agent;
      if (!agent || agent.id !== agentId) return;

      const nextStatus = typeof agent.status === "string" ? agent.status : latestStatus;
      const nextProvider = typeof agent.provider === "string" ? agent.provider : null;
      const providerChanged =
        nextProvider !== null &&
        lastObservedProvider !== null &&
        nextProvider !== lastObservedProvider;
      if (nextProvider !== null) {
        lastObservedProvider = nextProvider;
      }

      let modelChanged = false;
      if ("model" in agent) {
        const nextModel = typeof agent.model === "string" ? agent.model : null;
        if (hasObservedModel && nextModel !== lastObservedModel) {
          modelChanged = true;
        }
        lastObservedModel = nextModel;
        hasObservedModel = true;
      }

      let thinkingChanged = false;
      if ("thinkingOptionId" in agent) {
        const nextThinking =
          typeof agent.thinkingOptionId === "string" ? agent.thinkingOptionId : null;
        if (hasObservedThinking && nextThinking !== lastObservedThinking) {
          thinkingChanged = true;
        }
        lastObservedThinking = nextThinking;
        hasObservedThinking = true;
      }

      const lu = agent.lastUsage;
      const usageSig = lu
        ? `${lu.inputTokens ?? ""}:${lu.cachedInputTokens ?? ""}:${lu.outputTokens ?? ""}:${lu.contextWindowUsedTokens ?? ""}`
        : "";
      const statusChanged = nextStatus !== latestStatus;
      const usageChanged = usageSig.length > 0 && usageSig !== lastObservedUsageSig;
      const identityChanged = providerChanged || modelChanged || thinkingChanged;
      if (usageSig.length > 0) {
        lastObservedUsageSig = usageSig;
      }

      if (nextStatus === "running") {
        latestStatus = "running";
        startRunningPoll();
        if (statusChanged || usageChanged || identityChanged) {
          scheduleAutoRefresh();
        }
      } else {
        const wasRunning = latestStatus === "running";
        latestStatus = nextStatus;
        stopRunningPoll();
        if (wasRunning || statusChanged || usageChanged || identityChanged) {
          scheduleAutoRefresh();
        }
      }
    });

    return () => {
      cancelled = true;
      unsub();
      unsubAgentUpdates();
      stopRunningPoll();
      if (agentUpdateDebounceTimer) {
        clearTimeout(agentUpdateDebounceTimer);
        agentUpdateDebounceTimer = null;
      }
    };
  }, [agentId, allowInitialQuotaFetch, includeTotalsSummary, getTelemetry, paseo]);

  const refresh = useCallback(async () => {
    const targetId = agentId;
    const cached = getCachedAgentTelemetry(targetId);
    // Antigravity Safety Guard (Rule #1): explicit Refresh permits quota fetch only for non-Antigravity agents
    const allowQuota = !(cached && isAntigravityProvider(cached.provider));
    const refreshed = await refreshRpc({ agentId: targetId, allowQuotaFetch: allowQuota });
    const next =
      refreshed.telemetry ??
      (await getTelemetry({ agentId: targetId, forceRefresh: true, allowQuotaFetch: allowQuota }));
    setClientBoundedCache(lastOnDemandFetchAt, targetId, Date.now(), MAX_CLIENT_CACHE);
    publishAgentTelemetry(targetId, next);
    if (mountedRef.current && activeAgentIdRef.current === targetId) {
      setData(next);
      setLoading(false);
    }
  }, [agentId, getTelemetry, refreshRpc]);

  const refreshQuota = useCallback(async () => {
    const targetId = agentId;
    const cached = getCachedAgentTelemetry(targetId);
    if (cached && isAntigravityProvider(cached.provider)) return;
    const next = await getTelemetry({
      agentId: targetId,
      forceRefresh: false,
      allowQuotaFetch: true,
    });
    setClientBoundedCache(lastOnDemandFetchAt, targetId, Date.now(), MAX_CLIENT_CACHE);
    publishAgentTelemetry(targetId, next);
    if (mountedRef.current && activeAgentIdRef.current === targetId) {
      setData(next);
      setLoading(false);
    }
  }, [agentId, getTelemetry]);

  const refreshTotals = useCallback(async () => {
    const targetId = agentId;
    const next = await getTelemetry({
      agentId: targetId,
      forceRefresh: false,
      allowQuotaFetch: false,
      includeTotalsSummary: true,
    });
    setClientBoundedCache(lastOnDemandFetchAt, targetId, Date.now(), MAX_CLIENT_CACHE);
    publishAgentTelemetry(targetId, next);
    if (mountedRef.current && activeAgentIdRef.current === targetId) {
      setData(next);
      setLoading(false);
    }
  }, [agentId, getTelemetry]);

  return { data, loading, refresh, refreshQuota, refreshTotals };
}

// ---------------------------------------------------------------------------
// Module-level SWR cache for Global Insights (0ms reopen & filter switching)
// ---------------------------------------------------------------------------

const GLOBAL_SWR_TTL_MS = 20_000;
const MAX_GLOBAL_CACHE_ENTRIES = 24;
const globalInsightsCache = new Map<string, { at: number; data: GlobalInsights }>();

function setGlobalCache(key: string, data: GlobalInsights): void {
  setClientBoundedCache(globalInsightsCache, key, { at: Date.now(), data }, MAX_GLOBAL_CACHE_ENTRIES);
}

function globalCacheKey(
  provider: ProviderFilter,
  range: TimeRange,
  sortBy: SessionSortKey,
  query: string,
  date: string | null,
): string {
  return `${provider}::${range}::${sortBy}::${query}::${date ?? ""}`;
}

export function useGlobalInsights({
  provider,
  range,
  query = "",
  sortBy = "updated",
  date = null,
  enabled = true,
}: {
  provider: ProviderFilter;
  range: TimeRange;
  query?: string;
  sortBy?: SessionSortKey;
  date?: string | null;
  enabled?: boolean;
}) {
  const normQuery = query.trim();
  const normDate = date?.trim() || null;
  const key = globalCacheKey(provider, range, sortBy, normQuery, normDate);
  const initialCached = globalInsightsCache.get(key)?.data ?? null;

  const [data, setData] = useState<GlobalInsights | null>(() => initialCached);
  const [loading, setLoading] = useState<boolean>(() => enabled && initialCached === null);
  const [fetching, setFetching] = useState(false);
  const getInsights = useRpc(getGlobalInsightsRpc);
  const refreshRpc = useRpc(refreshTelemetryRpc);
  const activeKeyRef = useRef(key);
  activeKeyRef.current = key;
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!enabled) {
      setFetching(false);
      return;
    }

    let cancelled = false;
    const cached = globalInsightsCache.get(key);
    const now = Date.now();

    if (cached) {
      setData(cached.data);
      setLoading(false);
      // Fresh cache hit: 0ms render and skip redundant RPC
      if (now - cached.at < GLOBAL_SWR_TTL_MS) {
        setFetching(false);
        return;
      }
    } else {
      setLoading(true);
    }

    setFetching(true);
    getInsights({
      provider,
      range,
      sortBy,
      ...(normQuery ? { query: normQuery } : {}),
      ...(normDate ? { date: normDate } : {}),
    })
      .then((res) => {
        setGlobalCache(key, res);
        if (!cancelled) {
          setData(res);
          setLoading(false);
          setFetching(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLoading(false);
          setFetching(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [enabled, key, provider, range, sortBy, normQuery, normDate, getInsights]);

  const refresh = useCallback(async () => {
    const targetKey = key;
    setFetching(true);
    globalInsightsCache.clear();
    try {
      await refreshRpc({});
      const next = await getInsights({
        provider,
        range,
        sortBy,
        ...(normQuery ? { query: normQuery } : {}),
        ...(normDate ? { date: normDate } : {}),
        forceRefresh: true,
      });
      setGlobalCache(targetKey, next);
      if (mountedRef.current && activeKeyRef.current === targetKey) {
        setData(next);
        setLoading(false);
      }
    } finally {
      if (mountedRef.current && activeKeyRef.current === targetKey) {
        setFetching(false);
      }
    }
  }, [key, provider, range, sortBy, normQuery, normDate, getInsights, refreshRpc]);

  return { data, loading, fetching, refresh };
}

// ---------------------------------------------------------------------------
// On-demand Context Inspector hook (mounted ONLY on Global Dashboard Current Tab)
// ---------------------------------------------------------------------------

const INSPECTOR_CLIENT_CACHE_MAX = 4;
const INSPECTOR_COOLDOWN_MS = 5_000;
const inspectorClientCache = new Map<string, { at: number; data: ContextInspectorData }>();

function setInspectorClientCache(agentId: string, data: ContextInspectorData): void {
  if (inspectorClientCache.has(agentId)) inspectorClientCache.delete(agentId);
  inspectorClientCache.set(agentId, { at: Date.now(), data });
  while (inspectorClientCache.size > INSPECTOR_CLIENT_CACHE_MAX) {
    const oldest = inspectorClientCache.keys().next().value;
    if (oldest === undefined) break;
    inspectorClientCache.delete(oldest);
  }
}

export function useContextInspector(
  agentId: string,
  agentStatus: string | undefined,
  telemetryUpdatedAt: string | undefined,
) {
  const getInspector = useRpc(getContextInspectorRpc);
  const [data, setData] = useState<ContextInspectorData | null>(
    () => inspectorClientCache.get(agentId)?.data ?? null,
  );
  const [loading, setLoading] = useState<boolean>(() => !inspectorClientCache.has(agentId));
  const [fetching, setFetching] = useState(false);
  const lastFetchedAtRef = useRef<number>(inspectorClientCache.get(agentId)?.at ?? 0);
  const activeAgentRef = useRef(agentId);
  activeAgentRef.current = agentId;
  const mountedRef = useRef(true);
  const reqSeqRef = useRef(0);
  const inFlightForAgentRef = useRef<string | null>(null);
  const trailingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (trailingTimerRef.current) {
        clearTimeout(trailingTimerRef.current);
        trailingTimerRef.current = null;
      }
    };
  }, []);

  const fetchNow = useCallback(
    async (forceRefresh = false) => {
      const targetId = agentId;
      if (!targetId) return;
      if (!forceRefresh && inFlightForAgentRef.current === targetId) return;
      inFlightForAgentRef.current = targetId;
      const seq = ++reqSeqRef.current;
      // Record attempt timestamp immediately so same-frame secondary effects never double-fire.
      lastFetchedAtRef.current = Date.now();
      if (mountedRef.current) setFetching(true);
      try {
        const res = await getInspector({ agentId: targetId, forceRefresh });
        setInspectorClientCache(targetId, res);
        if (mountedRef.current && activeAgentRef.current === targetId && reqSeqRef.current === seq) {
          lastFetchedAtRef.current = Date.now();
          setData(res);
          setLoading(false);
        }
      } catch {
        if (mountedRef.current && activeAgentRef.current === targetId && reqSeqRef.current === seq) {
          setLoading(false);
        }
      } finally {
        if (inFlightForAgentRef.current === targetId && reqSeqRef.current === seq) {
          inFlightForAgentRef.current = null;
        }
        if (mountedRef.current && activeAgentRef.current === targetId && reqSeqRef.current === seq) {
          setFetching(false);
        }
      }
    },
    [agentId, getInspector],
  );

  // Initial load on agent switch (immediate SWR hit if cached)
  useEffect(() => {
    if (trailingTimerRef.current) {
      clearTimeout(trailingTimerRef.current);
      trailingTimerRef.current = null;
    }
    const cached = inspectorClientCache.get(agentId);
    if (cached) {
      setData(cached.data);
      setLoading(false);
      lastFetchedAtRef.current = cached.at;
      if (Date.now() - cached.at < INSPECTOR_COOLDOWN_MS) return;
    } else {
      setData(null);
      setLoading(true);
      lastFetchedAtRef.current = 0;
    }
    void fetchNow(false);
  }, [agentId, fetchNow]);

  // Freeze background inspector refreshes while streaming; refresh gently once turn settles
  // (scheduling a trailing timer if a short turn finished within the cooldown window).
  useEffect(() => {
    if (!agentId || !telemetryUpdatedAt) return;
    if (agentStatus === "running") return;
    if (inFlightForAgentRef.current === agentId) return;
    const elapsed = Date.now() - lastFetchedAtRef.current;
    if (elapsed < INSPECTOR_COOLDOWN_MS) {
      if (!trailingTimerRef.current) {
        trailingTimerRef.current = setTimeout(() => {
          trailingTimerRef.current = null;
          if (mountedRef.current && activeAgentRef.current === agentId) {
            void fetchNow(false);
          }
        }, INSPECTOR_COOLDOWN_MS - elapsed + 50);
      }
      return;
    }
    void fetchNow(false);
  }, [agentId, agentStatus, telemetryUpdatedAt, fetchNow]);

  const refresh = useCallback(() => fetchNow(true), [fetchNow]);

  return { data, loading, fetching, refresh };
}
