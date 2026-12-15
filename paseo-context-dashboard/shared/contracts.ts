import { defineRpc, defineSubscription } from "@getpaseo/plugin";
import { z } from "zod";

export const ANTIGRAVITY_PROVIDER_RE = /antigravity|\bagy\b|(?:^|[_/-])agy(?:$|[_/-])/i;

export function isAntigravityProvider(providerId: string | null | undefined): boolean {
  const low = (providerId ?? "").trim();
  return low.length > 0 && ANTIGRAVITY_PROVIDER_RE.test(low);
}

export const COMPACTION_MIN_PREV_TOKENS = 30_000;
export const COMPACTION_DROP_RATIO = 0.72;
export const COMPACTION_MIN_SAVED_TOKENS = 15_000;

export function isCompactionDrop(prevTokens: number, curTokens: number): boolean {
  return (
    prevTokens >= COMPACTION_MIN_PREV_TOKENS &&
    curTokens < prevTokens * COMPACTION_DROP_RATIO &&
    prevTokens - curTokens >= COMPACTION_MIN_SAVED_TOKENS
  );
}

/**
 * Normalizes Paseo runtime `lastUsage` token counts across provider semantics.
 * Anthropic/Claude typically reports `inputTokens` excluding `cachedInputTokens`, whereas
 * OpenAI/Codex/Gemini typically report `inputTokens` including `cachedInputTokens`.
 */
export function normalizeFallbackUsageTokens(
  provider: string | null | undefined,
  usage: {
    inputTokens?: number | null;
    cachedInputTokens?: number | null;
    outputTokens?: number | null;
    contextWindowUsedTokens?: number | null;
  } | null | undefined,
): {
  uncachedInputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  totalTokens: number;
  usedTokens: number;
} {
  const inTok =
    typeof usage?.inputTokens === "number" && Number.isFinite(usage.inputTokens) && usage.inputTokens > 0
      ? usage.inputTokens
      : 0;
  const cachedTok =
    typeof usage?.cachedInputTokens === "number" &&
    Number.isFinite(usage.cachedInputTokens) &&
    usage.cachedInputTokens > 0
      ? usage.cachedInputTokens
      : 0;
  const outTok =
    typeof usage?.outputTokens === "number" && Number.isFinite(usage.outputTokens) && usage.outputTokens > 0
      ? usage.outputTokens
      : 0;
  const usedFromRuntime =
    typeof usage?.contextWindowUsedTokens === "number" &&
    Number.isFinite(usage.contextWindowUsedTokens) &&
    usage.contextWindowUsedTokens > 0
      ? usage.contextWindowUsedTokens
      : 0;

  const low = (provider ?? "").toLowerCase();
  const isAnthropicStyle = low.includes("claude") || low.includes("anthropic");
  let inputIncludesCached: boolean;
  if (cachedTok <= 0) {
    inputIncludesCached = false;
  } else if (inTok < cachedTok) {
    // If inputTokens < cachedInputTokens, inputTokens cannot already include cachedInputTokens.
    inputIncludesCached = false;
  } else if (isAnthropicStyle) {
    // Anthropic reports non-cached input_tokens unless the runtime normalized inputTokens to total prompt tokens.
    inputIncludesCached =
      usedFromRuntime > 0 &&
      inTok + cachedTok > usedFromRuntime * 1.15 &&
      inTok <= usedFromRuntime * 1.05;
  } else {
    inputIncludesCached = true;
  }

  const uncachedInputTokens = inputIncludesCached ? Math.max(0, inTok - cachedTok) : inTok;
  const totalTokens = cachedTok + uncachedInputTokens + outTok;
  const usedTokens = usedFromRuntime > 0 ? usedFromRuntime : totalTokens;
  return {
    uncachedInputTokens,
    cachedInputTokens: cachedTok,
    outputTokens: outTok,
    totalTokens,
    usedTokens,
  };
}

export const CategoryKeySchema = z.enum([
  "tool_io",
  "assistant",
  "user",
  "messages",
  "builtin_tools",
  "system_prompt",
  "subagents",
  "skills",
  "rules",
  "mcp",
  "plugins",
]);
export type CategoryKey = z.infer<typeof CategoryKeySchema>;

export const ContextCategorySchema = z.object({
  key: CategoryKeySchema,
  tokens: z.number(),
  pct: z.number(),
  exact: z.boolean(),
});
export type ContextCategory = z.infer<typeof ContextCategorySchema>;

export const ContextTrendPointSchema = z.object({
  step: z.number(),
  totalTokens: z.number(),
  deltaTokens: z.number(),
  cacheHitPct: z.number().nullable(),
  timestamp: z.string().nullable(),
  toolTokens: z.number().default(0),
  assistantTokens: z.number().default(0),
  userTokens: z.number().default(0),
  overheadTokens: z.number().default(0),
  turnIndex: z.number().default(1),
  isCompaction: z.boolean().default(false),
});
export type ContextTrendPoint = z.infer<typeof ContextTrendPointSchema>;

export const ContextHogSummarySchema = z.object({
  id: z.string(),
  category: CategoryKeySchema,
  toolName: z.string().nullable(),
  label: z.string(),
  tokens: z.number(),
  pct: z.number(),
  step: z.number(),
});
export type ContextHogSummary = z.infer<typeof ContextHogSummarySchema>;

export const QuotaToneSchema = z.enum(["default", "ok", "warning", "danger"]);
export type QuotaTone = z.infer<typeof QuotaToneSchema>;

export const QuotaWindowItemSchema = z.object({
  id: z.string(),
  label: z.string(),
  shortLabel: z.string(),
  summary: z.boolean().optional(),
  usedPct: z.number().nullable(),
  remainingPct: z.number().nullable(),
  resetsAt: z.string().nullable(),
  runsOutAt: z.string().nullable().optional(),
  shortfallPct: z.number().nullable().optional(),
  tone: QuotaToneSchema,
});
export type QuotaWindowItem = z.infer<typeof QuotaWindowItemSchema>;

export const QuotaBalanceUnitSchema = z.enum(["tokens", "usd", "credits", "requests"]);
export type QuotaBalanceUnit = z.infer<typeof QuotaBalanceUnitSchema>;

export const QuotaBalanceItemSchema = z.object({
  id: z.string(),
  label: z.string(),
  shortLabel: z.string().optional(),
  used: z.number().nullable(),
  remaining: z.number().nullable(),
  limit: z.number().nullable(),
  unit: QuotaBalanceUnitSchema,
  resetsAt: z.string().nullable(),
  tone: QuotaToneSchema,
});
export type QuotaBalanceItem = z.infer<typeof QuotaBalanceItemSchema>;

export const QuotaDetailItemSchema = z.object({
  id: z.string(),
  label: z.string(),
  value: z.string(),
  tone: QuotaToneSchema,
});
export type QuotaDetailItem = z.infer<typeof QuotaDetailItemSchema>;

export const QuotaSnapshotSchema = z.object({
  available: z.boolean(),
  providerId: z.string(),
  providerLabel: z.string(),
  planLabel: z.string().nullable(),
  fiveHourRemainingPct: z.number().nullable(),
  fiveHourUsedPct: z.number().nullable(),
  fiveHourResetsAt: z.string().nullable(),
  weeklyRemainingPct: z.number().nullable(),
  weeklyUsedPct: z.number().nullable(),
  weeklyResetsAt: z.string().nullable(),
  windows: z.array(QuotaWindowItemSchema),
  balances: z.array(QuotaBalanceItemSchema).optional(),
  details: z.array(QuotaDetailItemSchema).optional(),
  observedAt: z.string().nullable(),
  stale: z.boolean().optional(),
  staleReason: z.string().nullable().optional(),
  retryAt: z.string().nullable().optional(),
});
export type QuotaSnapshot = z.infer<typeof QuotaSnapshotSchema>;

export const SessionTelemetrySchema = z.object({
  agentId: z.string(),
  provider: z.string(),
  modelId: z.string().nullable(),
  modelLabel: z.string(),
  thinkingOptionId: z.string().nullable(),
  status: z.string(),
  dataSource: z.enum(["native_log", "paseo_fallback", "empty"]),
  matchedLogPath: z.string().nullable(),
  speed: z.object({
    liveTokPerSec: z.number().nullable(),
    lastTurnTokPerSec: z.number().nullable(),
    avgTokPerSec: z.number().nullable(),
    e2eTokPerSec: z.number().nullable(),
    peakTokPerSec: z.number().nullable(),
    ttftMs: z.number().nullable(),
    p50TtftMs: z.number().nullable(),
    lastDurationMs: z.number().nullable(),
    totalWallMs: z.number(),
    totalDecodeMs: z.number(),
    totalWaitMs: z.number().default(0),
    totalToolMs: z.number().default(0),
    sampledOutputTokens: z.number(),
    sampleCount: z.number(),
    history: z.array(z.number()),
    isStreaming: z.boolean(),
    estimated: z.boolean(),
  }),
  tokens: z.object({
    totalTokens: z.number(),
    cacheReadTokens: z.number(),
    uncachedInputTokens: z.number(),
    cacheWriteTokens: z.number(),
    outputTokens: z.number(),
    thinkingTokens: z.number(),
    cacheHitRatePct: z.number().nullable(),
    todayTotalTokens: z.number(),
    monthTotalTokens: z.number(),
    todayEstimatedCostUsd: z.number(),
    estimatedCostUsd: z.number().nullable(),
    cacheSavingsUsd: z.number().nullable(),
  }),
  context: z.object({
    usedTokens: z.number(),
    maxTokens: z.number(),
    usedPct: z.number(),
    turns: z.number(),
    steps: z.number(),
    requests: z.number(),
    toolsAndContextTokens: z.number(),
    rulesAndSkillsTokens: z.number(),
    precisionMode: z.enum(["host_log", "estimated", "fallback"]),
    categories: z.array(ContextCategorySchema),
    trend: z.array(ContextTrendPointSchema),
    estimatedTurnsRemaining: z.number().nullable().default(null),
    avgGrowthPerTurn: z.number().nullable().default(null),
    lastStepDeltaTokens: z.number().default(0),
    compactionCount: z.number().default(0),
    lastCompactionDropPct: z.number().nullable().default(null),
    topHogs: z.array(ContextHogSummarySchema).default([]),
  }),
  quota: QuotaSnapshotSchema,
  canCompact: z.boolean(),
  updatedAt: z.string(),
});
export type SessionTelemetry = z.infer<typeof SessionTelemetrySchema>;

export const TrackedProviderSchema = z.enum(["antigravity", "claude", "codex"]);
export type TrackedProvider = z.infer<typeof TrackedProviderSchema>;

export const ProviderFilterSchema = z.enum(["all", "antigravity", "claude", "codex"]);
export type ProviderFilter = z.infer<typeof ProviderFilterSchema>;

export const TimeRangeSchema = z.enum(["today", "7d", "30d", "all"]);
export type TimeRange = z.infer<typeof TimeRangeSchema>;

export const SessionSortKeySchema = z.enum(["updated", "tokens", "cost"]);
export type SessionSortKey = z.infer<typeof SessionSortKeySchema>;

export const ProviderTopModelSchema = z.object({
  modelId: z.string(),
  modelLabel: z.string(),
  requests: z.number(),
  totalTokens: z.number(),
  estimatedCostUsd: z.number(),
  cacheHitRatePct: z.number().nullable(),
  avgTokPerSec: z.number().nullable(),
});
export type ProviderTopModel = z.infer<typeof ProviderTopModelSchema>;

export const ProviderTotalsSchema = z.object({
  provider: TrackedProviderSchema,
  label: z.string(),
  sessions: z.number(),
  turns: z.number(),
  requests: z.number(),
  totalTokens: z.number(),
  cacheReadTokens: z.number(),
  cacheHitRatePct: z.number().nullable(),
  estimatedCostUsd: z.number(),
  toolCalls: z.number(),
  avgTokPerSec: z.number().nullable(),
  topModels: z.array(ProviderTopModelSchema),
});
export type ProviderTotals = z.infer<typeof ProviderTotalsSchema>;

export const DailyBucketSchema = z.object({
  date: z.string(),
  label: z.string(),
  sessions: z.number(),
  turns: z.number(),
  requests: z.number(),
  totalTokens: z.number(),
  cacheReadTokens: z.number(),
  uncachedInputTokens: z.number(),
  cacheWriteTokens: z.number(),
  outputTokens: z.number(),
  thinkingTokens: z.number(),
  uncachedAndOutputTokens: z.number(),
  cacheHitRatePct: z.number().nullable(),
  estimatedCostUsd: z.number(),
  antigravityTokens: z.number(),
  claudeTokens: z.number(),
  codexTokens: z.number(),
  antigravityCostUsd: z.number(),
  claudeCostUsd: z.number(),
  codexCostUsd: z.number(),
  antigravityRequests: z.number(),
  claudeRequests: z.number(),
  codexRequests: z.number(),
});
export type DailyBucket = z.infer<typeof DailyBucketSchema>;

export const HeatmapCellSchema = z.object({
  date: z.string(),
  month: z.number(),
  dayOfWeek: z.number(),
  inFuture: z.boolean(),
  sessions: z.number(),
  tokens: z.number(),
  cost: z.number(),
  cacheHitRatePct: z.number().nullable(),
  sessionLevel: z.number(),
  tokenLevel: z.number(),
  costLevel: z.number(),
});
export type HeatmapCell = z.infer<typeof HeatmapCellSchema>;

export const WeekdayBucketSchema = z.object({
  dayIndex: z.number(), // 0 = Mon .. 6 = Sun
  totalTokens: z.number(),
  estimatedCostUsd: z.number(),
  sessions: z.number(),
  sharePct: z.number(),
});
export type WeekdayBucket = z.infer<typeof WeekdayBucketSchema>;

export const ModelUsageRowSchema = z.object({
  provider: TrackedProviderSchema,
  modelId: z.string(),
  modelLabel: z.string(),
  sessions: z.number(),
  requests: z.number(),
  totalTokens: z.number(),
  cacheReadTokens: z.number(),
  uncachedInputTokens: z.number(),
  cacheWriteTokens: z.number(),
  outputTokens: z.number(),
  thinkingTokens: z.number(),
  cacheHitRatePct: z.number().nullable(),
  estimatedCostUsd: z.number(),
  effectiveCostPer1M: z.number().nullable(),
  avgTokPerSec: z.number().nullable(),
  peakTokPerSec: z.number().nullable(),
  avgTtftMs: z.number().nullable(),
  speedSampleCount: z.number(),
  sharePct: z.number(),
});
export type ModelUsageRow = z.infer<typeof ModelUsageRowSchema>;

export const SessionSummaryRowSchema = z.object({
  id: z.string(),
  provider: TrackedProviderSchema,
  title: z.string(),
  cwd: z.string().nullable(),
  modelId: z.string().nullable(),
  modelLabel: z.string(),
  turns: z.number(),
  requests: z.number(),
  toolCalls: z.number(),
  totalTokens: z.number(),
  cacheReadTokens: z.number(),
  cacheHitRatePct: z.number().nullable(),
  estimatedCostUsd: z.number(),
  cacheSavingsUsd: z.number(),
  activeDurationMs: z.number(),
  avgTokPerSec: z.number().nullable(),
  activeDates: z.array(z.string()),
  updatedAt: z.string(),
});
export type SessionSummaryRow = z.infer<typeof SessionSummaryRowSchema>;

export const GlobalInsightsSchema = z.object({
  filter: ProviderFilterSchema,
  range: TimeRangeSchema,
  rangeStartDate: z.string().nullable(),
  rangeEndDate: z.string(),
  summary: z.object({
    totalSessions: z.number(),
    recentActiveSessions: z.number(),
    totalTurns: z.number(),
    totalTokens: z.number(),
    totalCacheReadTokens: z.number(),
    totalUncachedInputTokens: z.number(),
    totalCacheWriteTokens: z.number(),
    totalOutputTokens: z.number(),
    totalThinkingTokens: z.number(),
    avgCacheHitRatePct: z.number().nullable(),
    estimatedCostUsd: z.number(),
    cacheSavingsUsd: z.number(),
    cacheSavingsRatePct: z.number().nullable(),
    effectiveCostPer1M: z.number().nullable(),
    avgCostPerActiveDay: z.number().nullable(),
    previousPeriodCostUsd: z.number().nullable(),
    costDeltaPct: z.number().nullable(),
    previousPeriodTokens: z.number().nullable(),
    tokensDeltaPct: z.number().nullable(),
    pricedSessions: z.number(),
    totalToolCalls: z.number(),
    totalModelCalls: z.number(),
    totalActiveDurationMs: z.number(),
    avgDecodeTokPerSec: z.number().nullable(),
    peakDecodeTokPerSec: z.number().nullable(),
    avgTtftMs: z.number().nullable(),
    last7DaysTotalTokens: z.number(),
    rangeActiveDays: z.number(),
    activeDays: z.number(),
    streakDays: z.number(),
    longestStreakDays: z.number(),
    peakDailySessions: z.number(),
    peakDailyTokens: z.number(),
    peakDailyCost: z.number(),
    peakDayDate: z.string().nullable(),
    peakDayTokens: z.number(),
    peakDayCost: z.number(),
    peakDaySessions: z.number(),
  }),
  providerTotals: z.array(ProviderTotalsSchema),
  last7Days: z.array(DailyBucketSchema),
  last14Days: z.array(DailyBucketSchema),
  last30Days: z.array(DailyBucketSchema),
  heatmap: z.array(HeatmapCellSchema),
  weekdayDistribution: z.array(WeekdayBucketSchema),
  modelBreakdown: z.array(ModelUsageRowSchema),
  sessions: z.array(SessionSummaryRowSchema),
  updatedAt: z.string(),
});
export type GlobalInsights = z.infer<typeof GlobalInsightsSchema>;

export const getAgentTelemetryRpc = defineRpc({
  name: "telemetry.get-agent",
  input: z.object({
    agentId: z.string(),
    forceRefresh: z.boolean().optional(),
    allowQuotaFetch: z.boolean().optional(),
    includeTotalsSummary: z.boolean().optional(),
  }),
  output: SessionTelemetrySchema,
});

export const syncAgentSnapshotRpc = defineRpc({
  name: "telemetry.sync-snapshot",
  input: z.object({
    agentId: z.string(),
    snapshot: z.record(z.string(), z.unknown()).optional(),
    removed: z.boolean().optional(),
  }),
  output: z.object({
    ok: z.boolean(),
  }),
});

export const watchAgentTelemetrySub = defineSubscription({
  name: "telemetry.watch-agent",
  input: z.object({
    agentId: z.string(),
    initialSnapshot: z.record(z.string(), z.unknown()).optional(),
  }),
  event: SessionTelemetrySchema,
});

export const refreshTelemetryRpc = defineRpc({
  name: "telemetry.refresh",
  input: z.object({
    agentId: z.string().optional(),
    allowQuotaFetch: z.boolean().optional(),
    forceHostUsageRefresh: z.boolean().optional(),
  }),
  output: z.object({
    ok: z.boolean(),
    updatedAt: z.string(),
    telemetry: SessionTelemetrySchema.optional(),
  }),
});

export const compactAgentRpc = defineRpc({
  name: "telemetry.compact-agent",
  input: z.object({
    agentId: z.string(),
  }),
  output: z.object({
    ok: z.boolean(),
    error: z.string().optional(),
  }),
});

export const getGlobalInsightsRpc = defineRpc({
  name: "telemetry.get-global-insights",
  input: z.object({
    provider: ProviderFilterSchema.optional(),
    range: TimeRangeSchema.optional(),
    query: z.string().optional(),
    sortBy: SessionSortKeySchema.optional(),
    date: z.string().optional(),
    forceRefresh: z.boolean().optional(),
  }),
  output: GlobalInsightsSchema,
});

export const ReceiptPeriodSchema = z.enum(["day", "week", "month", "all"]);
export type ReceiptPeriod = z.infer<typeof ReceiptPeriodSchema>;

export const ReceiptModelItemSchema = z.object({
  modelId: z.string(),
  modelLabel: z.string(),
  requests: z.number(),
  totalTokens: z.number(),
  estimatedCostUsd: z.number(),
});
export type ReceiptModelItem = z.infer<typeof ReceiptModelItemSchema>;

export const ReceiptProviderGroupSchema = z.object({
  provider: TrackedProviderSchema,
  label: z.string(),
  requests: z.number(),
  totalTokens: z.number(),
  estimatedCostUsd: z.number(),
  models: z.array(ReceiptModelItemSchema),
  otherModelsCount: z.number(),
});
export type ReceiptProviderGroup = z.infer<typeof ReceiptProviderGroupSchema>;

export const UsageReceiptDataSchema = z.object({
  period: ReceiptPeriodSchema,
  offset: z.number(),
  startDate: z.string().nullable(),
  endDate: z.string(),
  generatedAt: z.string(),
  receiptNo: z.string(),
  totalCostUsd: z.number(),
  cacheSavingsUsd: z.number(),
  totalTokens: z.number(),
  inputTokens: z.number(),
  cacheReadTokens: z.number(),
  outputTokens: z.number(),
  thinkingTokens: z.number(),
  cacheHitRatePct: z.number().nullable(),
  requests: z.number(),
  sessions: z.number(),
  turns: z.number(),
  streakDays: z.number(),
  activeDays: z.number(),
  periodTotalDays: z.number(),
  avgDailyCostUsd: z.number().nullable(),
  avgDailyTokens: z.number().nullable(),
  vsDailyAvgCostPct: z.number().nullable(),
  vsDailyAvgTokensPct: z.number().nullable(),
  providers: z.array(ReceiptProviderGroupSchema),
});
export type UsageReceiptData = z.infer<typeof UsageReceiptDataSchema>;

export const getUsageReceiptRpc = defineRpc({
  name: "telemetry.get-usage-receipt",
  input: z.object({
    period: ReceiptPeriodSchema.default("week"),
    offset: z.number().int().max(0).default(0),
    provider: ProviderFilterSchema.optional(),
    forceRefresh: z.boolean().optional(),
  }),
  output: UsageReceiptDataSchema,
});

export const saveReceiptPngRpc = defineRpc({
  name: "telemetry.save-receipt-png",
  input: z.object({
    filename: z.string().min(1).max(160),
    dataUrl: z.string().min(32),
  }),
  output: z.object({
    ok: z.boolean(),
    path: z.string().optional(),
    error: z.string().optional(),
  }),
});

export const copyReceiptPngRpc = defineRpc({
  name: "telemetry.copy-receipt-png",
  input: z.object({
    dataUrl: z.string().min(32),
  }),
  output: z.object({
    ok: z.boolean(),
    error: z.string().optional(),
  }),
});

// ---------------------------------------------------------------------------
// V4 Cold-Path On-Demand Context Inspector & 2KB Byte-Offset Preview
// ---------------------------------------------------------------------------

export const ContextSplitSnapshotSchema = z.object({
  tool: z.number(),
  assistant: z.number(),
  user: z.number(),
  overhead: z.number(),
});
export type ContextSplitSnapshot = z.infer<typeof ContextSplitSnapshotSchema>;

export const ContextCompactionDetailSchema = z.object({
  step: z.number(),
  turn: z.number(),
  timestamp: z.string().nullable(),
  beforeTokens: z.number(),
  afterTokens: z.number(),
  savedTokens: z.number(),
  dropPct: z.number(),
  before: ContextSplitSnapshotSchema,
  after: ContextSplitSnapshotSchema,
});
export type ContextCompactionDetail = z.infer<typeof ContextCompactionDetailSchema>;

export const ContextInspectorItemKindSchema = z.enum([
  "tool",
  "assistant",
  "user",
  "rule",
  "skill",
  "mcp",
  "system",
  "plugin",
  "subagent",
]);
export type ContextInspectorItemKind = z.infer<typeof ContextInspectorItemKindSchema>;

export const ContextInspectorItemSchema = z.object({
  id: z.string(),
  category: CategoryKeySchema,
  kind: ContextInspectorItemKindSchema,
  toolName: z.string().nullable(),
  label: z.string(),
  detail: z.string().nullable(),
  step: z.number(),
  turn: z.number(),
  tokens: z.number(),
  pct: z.number(),
  isNewInLastStep: z.boolean(),
  isNewInLastTurn: z.boolean(),
  byteOffset: z.number().nullable(),
  byteLength: z.number().nullable(),
  charLength: z.number(),
  filePath: z.string().nullable(),
});
export type ContextInspectorItem = z.infer<typeof ContextInspectorItemSchema>;

export const ContextInspectorGroupSchema = z.object({
  key: CategoryKeySchema,
  itemCount: z.number(),
  tokens: z.number(),
  pct: z.number(),
  deltaStepItems: z.number(),
  deltaStepTokens: z.number(),
  deltaTurnItems: z.number(),
  deltaTurnTokens: z.number(),
  items: z.array(ContextInspectorItemSchema),
});
export type ContextInspectorGroup = z.infer<typeof ContextInspectorGroupSchema>;

export const ContextDiagnosticSchema = z.object({
  id: z.string(),
  severity: z.enum(["info", "warn", "crit"]),
  title: z.string(),
  detail: z.string(),
  targetCategory: CategoryKeySchema.nullable(),
  targetItemId: z.string().nullable(),
});
export type ContextDiagnostic = z.infer<typeof ContextDiagnosticSchema>;

export const ContextFileActivitySchema = z.object({
  path: z.string(),
  shortName: z.string(),
  reads: z.number(),
  writes: z.number(),
  searches: z.number(),
  addedLines: z.number(),
  removedLines: z.number(),
  readLines: z.number(),
  tokens: z.number(),
  duplicateRead: z.boolean(),
});
export type ContextFileActivity = z.infer<typeof ContextFileActivitySchema>;

export const ContextToolStatSchema = z.object({
  name: z.string(),
  calls: z.number(),
  errors: z.number(),
  tokens: z.number(),
  totalMs: z.number(),
});
export type ContextToolStat = z.infer<typeof ContextToolStatSchema>;

export const ContextCommandActivitySchema = z.object({
  id: z.string(),
  command: z.string(),
  program: z.string(),
  step: z.number(),
  durationMs: z.number().nullable(),
  tokens: z.number(),
  failed: z.boolean(),
  byteOffset: z.number().nullable(),
  byteLength: z.number().nullable(),
});
export type ContextCommandActivity = z.infer<typeof ContextCommandActivitySchema>;

export const ContextEventSchema = z.object({
  id: z.string(),
  kind: z.enum(["compaction", "large_inject", "config_load", "cache_drop"]),
  step: z.number(),
  turn: z.number(),
  timestamp: z.string().nullable(),
  label: z.string(),
  detail: z.string(),
  tokensDelta: z.number().nullable(),
  compactionIndex: z.number().nullable(),
});
export type ContextEvent = z.infer<typeof ContextEventSchema>;

export const ContextInspectorDataSchema = z.object({
  agentId: z.string(),
  provider: z.string(),
  logPath: z.string().nullable(),
  actualTokens: z.number(),
  estimatedSumTokens: z.number(),
  maxTokens: z.number(),
  usedPct: z.number(),
  lastStepNumber: z.number(),
  lastTurnNumber: z.number(),
  groups: z.array(ContextInspectorGroupSchema),
  diagnostics: z.array(ContextDiagnosticSchema),
  files: z.array(ContextFileActivitySchema),
  tools: z.array(ContextToolStatSchema),
  commands: z.array(ContextCommandActivitySchema),
  events: z.array(ContextEventSchema),
  compactions: z.array(ContextCompactionDetailSchema),
  trend: z.array(ContextTrendPointSchema),
  updatedAt: z.string(),
});
export type ContextInspectorData = z.infer<typeof ContextInspectorDataSchema>;

export const getContextInspectorRpc = defineRpc({
  name: "telemetry.get-context-inspector",
  input: z.object({
    agentId: z.string(),
    forceRefresh: z.boolean().optional(),
  }),
  output: ContextInspectorDataSchema,
});

export const getContextItemPreviewRpc = defineRpc({
  name: "telemetry.get-context-item-preview",
  input: z.object({
    agentId: z.string(),
    byteOffset: z.number().int().min(0),
    byteLength: z.number().int().min(1),
    filePath: z.string().nullable().optional(),
  }),
  output: z.object({
    ok: z.boolean(),
    excerpt: z.string(),
    truncated: z.boolean(),
    totalBytes: z.number(),
    error: z.string().optional(),
  }),
});
