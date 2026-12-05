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
  watchAgentTelemetrySub,
} from "./shared/contracts.js";
import { dashboardSettings } from "./shared/settings.js";
import {
  buildGlobalInsights,
  buildUsageReceipt,
  disposeGlobalAnalytics,
  initGlobalAnalytics,
  invalidateGlobalAnalyticsCache,
  markTodaySummaryStale,
} from "./server/global-analytics.js";
import {
  disposeLiveTracker,
  evictAgentLiveState,
  getLastObservedOutputTokens,
  recordObservedOutputTokens,
  recordTurnEnd,
  recordTurnStart,
  syncAgentLiveProvider,
} from "./server/live-tracker.js";
import { copyReceiptPngToClipboard, saveReceiptPng } from "./server/receipt-export.js";
import {
  compactAgentSession,
  disposeTelemetryService,
  ensureServerAgentWatcher,
  evictAgentTelemetryState,
  getAgentContextInspector,
  getAgentContextItemPreview,
  getAgentTelemetry,
  getCachedAgentOutputTokens,
  hasCompleteAgentSnapshot,
  invalidateAllCaches,
  mergeAgentSnapshotPatch,
  pushTelemetryToSubscribers,
  seedAgentSnapshot,
  subscribeAgentTelemetry,
} from "./server/telemetry-service.js";

export default function contribute(server: PluginServerContext) {
  initGlobalAnalytics();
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
    markTodaySummaryStale();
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

  server.handle(getAgentTelemetryRpc, async ({ agentId, forceRefresh, allowQuotaFetch }, { paseo }) => {
    return getAgentTelemetry(agentId, paseo, {
      forceRefresh: forceRefresh === true,
      allowTimelineBackfill: true,
      allowQuotaFetch: allowQuotaFetch === true,
      allowRecentDiscovery: false,
    });
  });

  server.handle(watchAgentTelemetrySub, ({ agentId }, context) => {
    subscribeAgentTelemetry(agentId, context);
  });

  server.handle(refreshTelemetryRpc, async ({ agentId, allowQuotaFetch }, { paseo }) => {
    invalidateAllCaches();
    invalidateGlobalAnalyticsCache();
    if (agentId) {
      const telemetry = await getAgentTelemetry(agentId, paseo, {
        forceRefresh: true,
        allowTimelineBackfill: true,
        allowQuotaFetch: allowQuotaFetch === true,
        allowRecentDiscovery: false,
      });
      pushTelemetryToSubscribers(agentId, telemetry);
      return { ok: true, updatedAt: telemetry.updatedAt, telemetry };
    }
    return { ok: true, updatedAt: new Date().toISOString() };
  });

  server.handle(compactAgentRpc, async ({ agentId }, { paseo }) => {
    return compactAgentSession(agentId, paseo, { manual: true });
  });

  server.handle(getGlobalInsightsRpc, async (input) => {
    return buildGlobalInsights({
      provider: input.provider,
      range: input.range,
      query: input.query,
      sortBy: input.sortBy,
      date: input.date,
      forceRefresh: input.forceRefresh,
    });
  });

  server.handle(getUsageReceiptRpc, async (input) => {
    return buildUsageReceipt({
      period: input.period,
      offset: input.offset,
      provider: input.provider,
      forceRefresh: input.forceRefresh,
    });
  });

  server.handle(saveReceiptPngRpc, async (input) => {
    return saveReceiptPng(input.filename, input.dataUrl);
  });

  server.handle(copyReceiptPngRpc, async (input) => {
    return copyReceiptPngToClipboard(input.dataUrl);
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
    await disposeGlobalAnalytics();
  };
}
