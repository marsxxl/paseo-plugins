import type { PluginServerContext } from "@getpaseo/plugin/server";
import {
  compactAgentRpc,
  copyReceiptPngRpc,
  getAgentTelemetryRpc,
  getContextInspectorRpc,
  getContextItemPreviewRpc,
  getGlobalInsightsRpc,
  getUsageReceiptRpc,
  refreshTelemetryRpc,
  saveReceiptPngRpc,
  syncAgentSnapshotRpc,
  watchAgentTelemetrySub,
} from "./shared/contracts.js";
import { dashboardSettings } from "./shared/settings.js";
import {
  disposeLiveTracker,
  evictAgentLiveState,
  getLastObservedOutputTokens,
  recordObservedOutputTokens,
  recordTurnEnd,
  recordTurnStart,
  syncAgentLiveProvider,
} from "./server/live-tracker.js";
import {
  compactAgentSession,
  disposeLoadedGlobalAnalytics,
  disposeTelemetryService,
  ensureServerAgentWatcher,
  evictAgentTelemetryState,
  getAgentContextInspector,
  getAgentContextItemPreview,
  getAgentTelemetry,
  getCachedAgentOutputTokens,
  getLoadedGlobalAnalytics,
  hasCompleteAgentSnapshot,
  invalidateAgentCaches,
  invalidateAllCaches,
  loadGlobalAnalytics,
  mergeAgentSnapshotPatch,
  pushTelemetryToSubscribers,
  removeAgentSnapshot,
  seedAgentSnapshot,
  subscribeAgentTelemetry,
} from "./server/telemetry-service.js";

type ReceiptExportModule = typeof import("./server/receipt-export.js");

export default function contribute(server: PluginServerContext) {
  let receiptExportMod: ReceiptExportModule | null = null;
  let receiptExportPromise: Promise<ReceiptExportModule> | null = null;
  let receiptExportEpoch = 0;

  const loadReceiptExport = (): Promise<ReceiptExportModule> => {
    if (receiptExportMod) return Promise.resolve(receiptExportMod);
    if (!receiptExportPromise) {
      const epoch = receiptExportEpoch;
      const pending = import("./server/receipt-export.js").then(
        (mod) => {
          if (epoch === receiptExportEpoch) {
            receiptExportMod = mod;
          }
          return mod;
        },
        (err) => {
          if (receiptExportPromise === pending) {
            receiptExportPromise = null;
          }
          throw err;
        },
      );
      receiptExportPromise = pending;
    }
    return receiptExportPromise;
  };

  server.registerSettings(dashboardSettings);

  const unsubTurnBefore = server.addHook("agent.turn.before", async ({ agent }, { paseo }) => {
    if (agent.background) return;
    const startedAtMs = Date.now();
    void ensureServerAgentWatcher(paseo);
    const providerChanged = syncAgentLiveProvider(agent.id, agent.provider);
    const hadCompleteSnapshot = hasCompleteAgentSnapshot(agent.id);
    mergeAgentSnapshotPatch(agent.id, {
      id: agent.id,
      provider: agent.provider,
      title: agent.title,
      status: "running",
    });

    let curOut = providerChanged
      ? null
      : (getLastObservedOutputTokens(agent.id) ?? getCachedAgentOutputTokens(agent.id));
    if (curOut !== null) {
      recordObservedOutputTokens(agent.id, curOut, agent.provider);
    }
    if (curOut === null || !hadCompleteSnapshot) {
      try {
        const refreshed = await paseo.agents.ref(agent.id).refresh();
        if (refreshed?.agent) {
          seedAgentSnapshot(agent.id, refreshed.agent as unknown as Record<string, unknown>);
        }
        const outTok = refreshed?.agent?.lastUsage?.outputTokens ?? null;
        if (typeof outTok === "number" && Number.isFinite(outTok) && outTok >= 0) {
          curOut = outTok;
          recordObservedOutputTokens(agent.id, outTok, refreshed?.agent?.provider ?? agent.provider);
        }
      } catch {
        // ignore transient refresh failure
      }
    }
    recordTurnStart(agent.id, curOut, startedAtMs);
  });

  const unsubTurnAfter = server.addHook("agent.turn.after", async ({ agent }, { paseo }) => {
    if (agent.background) return;
    const endedAtMs = Date.now();
    getLoadedGlobalAnalytics()?.markTodaySummaryStale();
    try {
      const refreshed = await paseo.agents.ref(agent.id).refresh();
      if (refreshed?.agent) {
        seedAgentSnapshot(agent.id, refreshed.agent as unknown as Record<string, unknown>);
      }
      syncAgentLiveProvider(agent.id, refreshed?.agent?.provider ?? agent.provider);
      const outTok = refreshed?.agent?.lastUsage?.outputTokens ?? null;
      recordTurnEnd(agent.id, outTok, endedAtMs);
    } catch {
      syncAgentLiveProvider(agent.id, agent.provider);
      recordTurnEnd(agent.id, null, endedAtMs);
    }
  });

  const unsubArchive = server.addHook("agent.archive.after", async ({ agent }) => {
    evictAgentLiveState(agent.id, { preserveSubscribers: false });
    evictAgentTelemetryState(agent.id, { preserveSubscribers: false });
  });

  const unsubClose = server.addHook("agent.close.after", async ({ agent }) => {
    // agent.close.after fires when an idle runtime sleeps; preserve active UI subscriber listeners
    // so telemetry resumes seamlessly when the user sends a follow-up turn.
    evictAgentLiveState(agent.id, { preserveSubscribers: true });
    evictAgentTelemetryState(agent.id, { preserveSubscribers: true });
  });

  server.handle(
    getAgentTelemetryRpc,
    async ({ agentId, forceRefresh, allowQuotaFetch, includeTotalsSummary }, { paseo }) => {
      return getAgentTelemetry(agentId, paseo, {
        forceRefresh: forceRefresh === true,
        allowTimelineBackfill: true,
        allowQuotaFetch: allowQuotaFetch === true,
        allowRecentDiscovery: false,
        includeTotalsSummary: includeTotalsSummary === true,
      });
    },
  );

  server.handle(syncAgentSnapshotRpc, async ({ agentId, snapshot, removed }) => {
    if (removed || !snapshot) {
      removeAgentSnapshot(agentId);
      return { ok: true };
    }
    if (typeof snapshot.archivedAt === "string" && snapshot.archivedAt) {
      removeAgentSnapshot(agentId);
      return { ok: true };
    }
    mergeAgentSnapshotPatch(
      agentId,
      { ...snapshot, id: agentId },
      { rejectIfOlder: true, replaceClearedFields: true },
    );
    return { ok: true };
  });

  server.handle(watchAgentTelemetrySub, ({ agentId, initialSnapshot }, context) => {
    if (
      initialSnapshot &&
      !(typeof initialSnapshot.archivedAt === "string" && initialSnapshot.archivedAt)
    ) {
      mergeAgentSnapshotPatch(
        agentId,
        { ...initialSnapshot, id: agentId },
        { rejectIfNotNewer: true, replaceClearedFields: true },
      );
    }
    return subscribeAgentTelemetry(agentId, context);
  });

  server.handle(refreshTelemetryRpc, async ({ agentId, allowQuotaFetch, forceHostUsageRefresh }, { paseo }) => {
    if (agentId) {
      const wantForceHostUsage = forceHostUsageRefresh === true;
      const wantQuota = allowQuotaFetch === true || wantForceHostUsage;
      // Preserve other providers' cached host usage entries when doing a targeted provider force-refresh.
      invalidateAgentCaches(agentId, { invalidateQuota: wantQuota && !wantForceHostUsage });
      const loadedAnalytics = getLoadedGlobalAnalytics();
      const telemetry = await getAgentTelemetry(agentId, paseo, {
        forceRefresh: true,
        allowTimelineBackfill: true,
        allowQuotaFetch: wantQuota,
        forceHostUsageRefresh: wantForceHostUsage,
        allowRecentDiscovery: false,
        includeTotalsSummary: loadedAnalytics !== null,
      });
      pushTelemetryToSubscribers(agentId, telemetry);
      return { ok: true, updatedAt: telemetry.updatedAt, telemetry };
    }
    invalidateAllCaches();
    getLoadedGlobalAnalytics()?.invalidateGlobalAnalyticsCache();
    return { ok: true, updatedAt: new Date().toISOString() };
  });

  server.handle(compactAgentRpc, async ({ agentId }, { paseo }) => {
    return compactAgentSession(agentId, paseo, { manual: true });
  });

  server.handle(getGlobalInsightsRpc, async (input) => {
    const mod = await loadGlobalAnalytics();
    return mod.buildGlobalInsights({
      provider: input.provider,
      range: input.range,
      query: input.query,
      sortBy: input.sortBy,
      date: input.date,
      forceRefresh: input.forceRefresh,
    });
  });

  server.handle(getUsageReceiptRpc, async (input) => {
    const mod = await loadGlobalAnalytics();
    return mod.buildUsageReceipt({
      period: input.period,
      offset: input.offset,
      provider: input.provider,
      forceRefresh: input.forceRefresh,
    });
  });

  server.handle(saveReceiptPngRpc, async (input) => {
    const mod = await loadReceiptExport();
    return mod.saveReceiptPng(input.filename, input.dataUrl);
  });

  server.handle(copyReceiptPngRpc, async (input) => {
    const mod = await loadReceiptExport();
    return mod.copyReceiptPngToClipboard(input.dataUrl);
  });

  server.handle(getContextInspectorRpc, async ({ agentId, forceRefresh }, { paseo }) => {
    return getAgentContextInspector(agentId, paseo, forceRefresh === true);
  });

  server.handle(getContextItemPreviewRpc, async (input) => {
    return getAgentContextItemPreview(input);
  });

  return async () => {
    unsubTurnBefore();
    unsubTurnAfter();
    unsubArchive();
    unsubClose();
    invalidateAllCaches();
    disposeTelemetryService();
    disposeLiveTracker();
    receiptExportEpoch += 1;
    receiptExportMod = null;
    receiptExportPromise = null;
    await disposeLoadedGlobalAnalytics();
  };
}
