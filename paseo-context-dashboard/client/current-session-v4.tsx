import type { PluginTheme } from "@getpaseo/plugin";
import { useRpc } from "@getpaseo/plugin/client";
import { copyText, Icon, useToast } from "@getpaseo/plugin/client/ui";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import {
  compactAgentRpc,
  getContextItemPreviewRpc,
  isAntigravityProvider,
  type CategoryKey,
  type ContextCompactionDetail,
  type ContextInspectorItem,
} from "../shared/contracts.js";
import { SegmentedBar, SegmentedControl } from "./charts.js";
import {
  SquarifiedTreemap,
  StackedContextChart,
  type StackedChartLegendLabels,
} from "./context-charts.js";
import {
  ACCENT,
  cacheHitTone,
  contextHealthTone,
  detectCompactionIndices,
  getInstrumentWellColors,
  getOpticalCardStyle,
  getOpticalWellStyle,
  getTypeScale,
  isRecentlyCompacted,
  ProviderDotLabel,
  resolveVialTone,
  TABULAR_NUMS,
  TactileButton,
  TintedPill,
  VIAL_PALETTES,
} from "./design.js";
import {
  formatCompactTokens,
  formatCountdown,
  formatDurationMs,
  formatMoney,
  formatPct,
  formatSpeed,
  resolveQuotaPrimaryDisplay,
} from "./format.js";
import { CATEGORY_COLORS, getStrings } from "./i18n.js";
import { normalizeScaleCapacity, OpticalVial } from "./optical-vial.js";
import {
  useAgentTelemetry,
  useContextInspector,
  useDashboardPreferences,
} from "./use-telemetry.js";

type CompositionMode = "list" | "bar" | "delta";
type BrowserViewMode = "list" | "treemap";
type DeltaBaseMode = "step" | "turn";
type BrowserFilterMode = "all" | "new" | "large";
type BrowserSortMode = "tokens" | "time";
type ActivityTab = "files" | "tools" | "commands" | "events";

function shortToolBadge(toolName: string): string {
  const n = toolName.toLowerCase();
  if (n === "read_file" || n === "view_file" || n === "read") return "read";
  if (n === "edit_file" || n === "edit" || n === "replace_file_content" || n === "multi_replace_file_content" || n === "apply_patch") return "edit";
  if (n === "write_file" || n === "write_to_file" || n === "write") return "write";
  if (n === "run_command" || n === "exec_command" || n === "bash" || n === "shell" || n === "terminal") return "cmd";
  if (n === "search_web" || n === "web_search" || n === "web_fetch") return "web";
  if (n === "grep_search" || n === "grep" || n === "search_files") return "grep";
  if (n === "find_by_name" || n === "glob") return "glob";
  if (n === "list_dir") return "ls";
  if (n === "invoke_subagent" || n === "send_message") return "agent";
  if (n.startsWith("mcp_")) return "mcp";
  return toolName.length > 10 ? toolName.slice(0, 10) : toolName;
}

interface PreviewState {
  title: string;
  meta: string;
  loading: boolean;
  excerpt: string;
  truncated: boolean;
  totalBytes: number;
  byteOffset: number;
  error: string | null;
}

const EMPTY_COMPACTIONS: readonly ContextCompactionDetail[] = [];

export function CurrentSessionV4({
  agentId,
  theme,
  compact,
}: {
  agentId: string;
  theme: PluginTheme;
  compact: boolean;
}) {
  const { data, loading, refresh } = useAgentTelemetry(agentId, { allowInitialQuotaFetch: true });
  const {
    data: inspector,
    loading: inspectorLoading,
    fetching: inspectorFetching,
    refresh: refreshInspector,
  } = useContextInspector(agentId, data?.status, data?.updatedAt);
  const { values: prefs } = useDashboardPreferences();
  const compactRpc = useRpc(compactAgentRpc);
  const previewRpc = useRpc(getContextItemPreviewRpc);
  const toast = useToast();

  const [compacting, setCompacting] = useState(false);
  const [compMode, setCompMode] = useState<CompositionMode>("list");
  const [browserView, setBrowserView] = useState<BrowserViewMode>("list");
  const [deltaBase, setDeltaBase] = useState<DeltaBaseMode>("step");
  const [filterMode, setFilterMode] = useState<BrowserFilterMode>("all");
  const [sortMode, setSortMode] = useState<BrowserSortMode>("tokens");
  const [openCategory, setOpenCategory] = useState<CategoryKey | null>("tool_io");
  const [expandedGroups, setExpandedGroups] = useState<Partial<Record<CategoryKey, boolean>>>({});
  const [timelineGran, setTimelineGran] = useState<"request" | "turn">("request");
  const [timelineMode, setTimelineMode] = useState<"stacked" | "delta">("stacked");
  const [activityTab, setActivityTab] = useState<ActivityTab>("files");
  const [selectedCompaction, setSelectedCompaction] = useState<ContextCompactionDetail | null>(null);
  const [previewItemId, setPreviewItemId] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const previewReqSeqRef = useRef(0);
  const previewOpenRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      previewOpenRef.current = false;
      previewReqSeqRef.current += 1;
    };
  }, []);

  useEffect(() => {
    previewReqSeqRef.current += 1;
    previewOpenRef.current = false;
    setPreviewItemId(null);
    setPreview(null);
  }, [agentId]);

  const t = getStrings(prefs.language);
  const ty = getTypeScale(prefs.fontDensity);
  const isEn = prefs.language === "en";
  const isTw = prefs.language === "zh-TW";
  const cacheWord = isEn ? "Hit" : isTw ? "快取" : "缓存";
  const legendLabels = useMemo<StackedChartLegendLabels>(
    () =>
      isEn
        ? { tool: "Tool", assistant: "Asst", user: "User", overhead: "Fixed" }
        : isTw
          ? { tool: "工具", assistant: "助手", user: "用戶", overhead: "固定開銷" }
          : { tool: "工具", assistant: "助手", user: "用户", overhead: "固定开销" },
    [isEn, isTw],
  );
  const compactLegendLabels = useMemo<StackedChartLegendLabels>(
    () =>
      isEn
        ? { tool: "Tool", assistant: "Asst", user: "User", overhead: "Fixed" }
        : isTw
          ? { tool: "工具", assistant: "助手", user: "用戶", overhead: "固定" }
          : { tool: "工具", assistant: "助手", user: "用户", overhead: "固定" },
    [isEn, isTw],
  );
  const formatRestLabel = useCallback(
    (count: number) =>
      isEn ? `+${count} more` : isTw ? `其餘 ${count} 項` : `其余 ${count} 项`,
    [isEn, isTw],
  );

  const ctx = data?.context;
  const tok = data?.tokens;
  const sp = data?.speed;
  const quota = data?.quota;
  const heroSpeed = sp?.liveTokPerSec ?? sp?.lastTurnTokPerSec ?? sp?.avgTokPerSec ?? null;
  const categories = ctx?.categories ?? [];
  const trend = inspector?.trend && inspector.trend.length > 0 ? inspector.trend : (ctx?.trend ?? []);
  const usedPct = ctx?.usedPct ?? 0;
  const usedTokens = ctx?.usedTokens ?? 0;
  const maxTokens = ctx?.maxTokens ?? 200_000;
  const remainingTokens = Math.max(0, maxTokens - usedTokens);
  const warnTargetTokens = Math.max(0, Math.round(maxTokens * 0.8) - usedTokens);
  const displayCap = formatCompactTokens(normalizeScaleCapacity(maxTokens));

  const health = contextHealthTone(usedPct);
  const hitRate = tok?.cacheHitRatePct ?? null;
  const hitTone = cacheHitTone(hitRate);
  const compactionIndices = useMemo(() => detectCompactionIndices(trend), [trend]);
  const recentlyCompacted = useMemo(() => isRecentlyCompacted(trend, usedPct), [trend, usedPct]);
  const vialTone = resolveVialTone(usedPct, recentlyCompacted);
  const vialPalette = VIAL_PALETTES[vialTone];
  const well = getInstrumentWellColors(theme, vialTone);

  const totalTokens = tok?.totalTokens ?? 0;
  const costUsd = tok?.estimatedCostUsd ?? null;
  const effPer1M =
    totalTokens > 0 && costUsd !== null && costUsd > 0
      ? costUsd / (totalTokens / 1_000_000)
      : null;

  const hitQualityLabel =
    hitRate === null
      ? ""
      : hitRate >= 80
        ? t.cacheHitOptimal
        : hitRate >= 50
          ? t.cacheHitGood
          : t.cacheHitLow;

  const quotaDisplay = resolveQuotaPrimaryDisplay(quota, prefs.language);
  const quotaReset = formatCountdown(quotaDisplay.primaryResetsAt);
  const isAntigravity = isAntigravityProvider(data?.provider);
  const runway = ctx?.estimatedTurnsRemaining ?? null;
  const compCount = inspector?.compactions.length ?? ctx?.compactionCount ?? compactionIndices.length;
  const lastDropPct =
    inspector?.compactions && inspector.compactions.length > 0
      ? inspector.compactions[inspector.compactions.length - 1]!.dropPct
      : (ctx?.lastCompactionDropPct ?? null);

  const groups = inspector?.groups ?? [];
  const categorySegments = useMemo(
    () =>
      categories.map((cat) => ({
        key: cat.key,
        value: cat.tokens,
        color: CATEGORY_COLORS[cat.key],
      })),
    [categories],
  );
  const groupSegments = useMemo(
    () =>
      groups.map((g) => ({
        key: g.key,
        value: g.tokens,
        color: CATEGORY_COLORS[g.key],
      })),
    [groups],
  );
  const compactionsList = inspector?.compactions ?? EMPTY_COMPACTIONS;
  const groupByKey = useMemo(() => {
    const map = new Map<CategoryKey, (typeof groups)[number]>();
    for (const g of groups) map.set(g.key, g);
    return map;
  }, [groups]);

  const totalNewCount = useMemo(() => {
    let n = 0;
    for (const g of groups) {
      n += deltaBase === "step" ? g.deltaStepItems : g.deltaTurnItems;
    }
    return n;
  }, [groups, deltaBase]);

  const totalLargeCount = useMemo(() => {
    let n = 0;
    for (const g of groups) {
      for (const it of g.items) {
        if (it.tokens >= 10_000) n += 1;
      }
    }
    return n;
  }, [groups]);

  const filteredGroups = useMemo(() => {
    return groups
      .map((g) => {
        let items = g.items;
        if (filterMode === "new") {
          items = items.filter((it) => (deltaBase === "step" ? it.isNewInLastStep : it.isNewInLastTurn));
        } else if (filterMode === "large") {
          items = items.filter((it) => it.tokens >= 10_000);
        }
        if (sortMode === "time") {
          items = [...items].sort((a, b) => b.step - a.step || b.tokens - a.tokens);
        }
        return { ...g, filteredItems: items };
      })
      .filter((g) => filterMode === "all" || g.filteredItems.length > 0);
  }, [groups, filterMode, deltaBase, sortMode]);

  const handleCompact = async () => {
    if (compacting || !data?.canCompact) return;
    setCompacting(true);
    try {
      const res = await compactRpc({ agentId });
      if (res.ok) toast.show(t.compactSent, { variant: "success" });
      else toast.error(res.error ?? "Compact failed");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Compact failed");
    } finally {
      setCompacting(false);
    }
  };

  const closePreview = useCallback(() => {
    previewReqSeqRef.current += 1;
    previewOpenRef.current = false;
    setPreviewItemId(null);
    setPreview(null);
  }, []);

  const openBytePreview = useCallback(
    async (input: {
      id: string;
      title: string;
      meta: string;
      byteOffset: number | null;
      byteLength: number | null;
      filePath?: string | null;
    }) => {
      if (previewOpenRef.current && previewItemId === input.id) {
        closePreview();
        return;
      }
      if (input.byteOffset === null || input.byteLength === null) {
        toast.show(isEn ? "Baseline estimate has no raw log block" : "该项为基线估算，无对应原始日志正文", {
          variant: "info",
        });
        return;
      }
      const reqSeq = ++previewReqSeqRef.current;
      previewOpenRef.current = true;
      setPreviewItemId(input.id);
      setPreview({
        title: input.title,
        meta: input.meta,
        loading: true,
        excerpt: "",
        truncated: false,
        totalBytes: input.byteLength,
        byteOffset: input.byteOffset,
        error: null,
      });
      try {
        const res = await previewRpc({
          agentId,
          byteOffset: input.byteOffset,
          byteLength: input.byteLength,
          filePath: input.filePath ?? null,
        });
        if (!mountedRef.current || !previewOpenRef.current || previewReqSeqRef.current !== reqSeq) {
          return;
        }
        setPreview({
          title: input.title,
          meta: input.meta,
          loading: false,
          excerpt: res.excerpt,
          truncated: res.truncated,
          totalBytes: res.totalBytes,
          byteOffset: input.byteOffset,
          error: res.ok ? null : (res.error ?? "读取失败"),
        });
      } catch (err) {
        if (!mountedRef.current || !previewOpenRef.current || previewReqSeqRef.current !== reqSeq) {
          return;
        }
        setPreview({
          title: input.title,
          meta: input.meta,
          loading: false,
          excerpt: "",
          truncated: false,
          totalBytes: input.byteLength,
          byteOffset: input.byteOffset,
          error: err instanceof Error ? err.message : "读取失败",
        });
      }
    },
    [agentId, closePreview, isEn, previewItemId, previewRpc, toast],
  );

  const openItemPreview = useCallback(
    (item: ContextInspectorItem) => {
      const title =
        item.toolName && item.label && item.label !== item.toolName
          ? `${item.toolName} · ${item.label}`
          : item.label || item.toolName || (isEn ? "Context item" : "上下文条目");
      const meta = `${item.step > 0 ? `#${item.step} · ` : ""}${formatCompactTokens(item.tokens)} toks · ${Math.round((item.charLength / 1024) * 10) / 10} KB`;
      void openBytePreview({
        id: item.id,
        title,
        meta,
        byteOffset: item.byteOffset,
        byteLength: item.byteLength,
        filePath: item.filePath,
      });
    },
    [isEn, openBytePreview],
  );

  const handlePickCategory = useCallback((cat: CategoryKey) => {
    setOpenCategory(cat);
    setBrowserView("list");
  }, []);

  const topDiag = inspector?.diagnostics[0] ?? null;

  return (
    <View style={{ gap: 14 }}>
      {/* 1. Frameless Editorial Session Hero */}
      <View
        style={{
          flexDirection: compact ? "column" : "row",
          alignItems: compact ? "flex-start" : "flex-end",
          justifyContent: "space-between",
          paddingHorizontal: 4,
          paddingTop: 2,
          gap: 12,
        }}
      >
        <View style={{ gap: 6, flexShrink: 1 }}>
          <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 7 }}>
            {data?.provider ? (
              <ProviderDotLabel
                provider={data.provider}
                suffix={data.modelLabel}
                theme={theme}
                fontSize={ty.sub + 0.5}
              />
            ) : null}
            <Text style={{ fontSize: ty.sub, color: theme.colors.border }}>·</Text>
            <Text style={{ fontSize: ty.sub, color: theme.colors.foregroundMuted }}>
              {data?.dataSource === "native_log" ? t.dataSourceNative : t.dataSourceFallback}
            </Text>
          </View>

          <View style={{ flexDirection: "row", alignItems: "baseline", flexWrap: "wrap", gap: 9 }}>
            <View style={{ flexDirection: "row", alignItems: "baseline", gap: 5 }}>
              <Text
                style={[
                  {
                    fontSize: compact ? 30 : 36,
                    fontWeight: "700",
                    letterSpacing: -1.2,
                    color: theme.colors.foreground,
                  },
                  TABULAR_NUMS,
                ]}
              >
                {loading && !data ? "--" : formatCompactTokens(totalTokens)}
              </Text>
              <Text style={{ fontSize: compact ? 13 : 14, fontWeight: "500", color: theme.colors.foregroundMuted }}>
                toks
              </Text>
            </View>

            {tok?.cacheSavingsUsd && tok.cacheSavingsUsd > 0 ? (
              <TintedPill
                label={`${t.cacheSaved} ~${formatMoney(tok.cacheSavingsUsd, prefs.currency)}`}
                color={ACCENT.emerald}
                backgroundColor={ACCENT.emeraldSoft}
                fontSize={ty.sub}
                dot
              />
            ) : null}

            <TintedPill
              label={
                vialTone === "compacted"
                  ? `${t.contextPillShort(Math.round(usedPct))} · ${t.vialStatusCompacted}`
                  : t.contextPillShort(Math.round(usedPct))
              }
              color={vialTone === "compacted" ? ACCENT.emerald : health.fg}
              backgroundColor={vialTone === "compacted" ? ACCENT.emeraldSoft : health.bg}
              fontSize={ty.sub}
            />

            {runway !== null ? (
              <TintedPill
                label={isEn ? `~${runway} turns left` : isTw ? `預計續航 ~${runway} 輪` : `预计续航 ~${runway} 轮`}
                color={runway <= 3 ? ACCENT.amber : ACCENT.teal}
                backgroundColor={runway <= 3 ? ACCENT.amberSoft : ACCENT.tealSoft}
                fontSize={ty.sub}
              />
            ) : null}
          </View>

          <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 9 }}>
            <Text style={[{ fontSize: ty.body, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
              {t.kpiEstimatedCost}{" "}
              <Text style={{ fontWeight: "600", color: theme.colors.foreground }}>
                {formatMoney(costUsd, prefs.currency)}
              </Text>
            </Text>
            <Text style={{ color: theme.colors.border }}>·</Text>
            <Text style={[{ fontSize: ty.body, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
              {t.turnsSteps(ctx?.turns ?? 0, ctx?.steps ?? 0)}
            </Text>
            {effPer1M !== null ? (
              <>
                <Text style={{ color: theme.colors.border }}>·</Text>
                <Text style={[{ fontSize: ty.body, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
                  {t.heroEffectivePer1M}{" "}
                  <Text style={{ fontWeight: "600", color: theme.colors.foreground }}>
                    {formatMoney(effPer1M, prefs.currency)}
                  </Text>
                  {" / 1M"}
                </Text>
              </>
            ) : null}
          </View>
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
          <TactileButton
            onPress={() => {
              void refresh();
              void refreshInspector();
            }}
            disabled={inspectorFetching}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 5,
              paddingHorizontal: 10,
              paddingVertical: 6,
              borderRadius: 8.5,
              backgroundColor: theme.colors.surface1,
              borderWidth: 1,
              borderColor: theme.colors.border,
            }}
          >
            <Icon name="RefreshCw" size={12} color={theme.colors.foregroundMuted} />
            <Text style={{ fontSize: 12, fontWeight: "500", color: theme.colors.foreground }}>
              {t.refresh}
            </Text>
          </TactileButton>
          {data?.canCompact ? (
            <TactileButton
              onPress={() => void handleCompact()}
              disabled={compacting}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 5,
                paddingHorizontal: 11,
                paddingVertical: 6,
                borderRadius: 8.5,
                backgroundColor: usedPct >= 80 ? health.fg : ACCENT.blueSoft,
                borderWidth: usedPct >= 80 ? 0 : 1,
                borderColor: usedPct >= 75 ? health.border : ACCENT.blueBorder,
              }}
            >
              <Icon
                name="Minimize2"
                size={12}
                color={usedPct >= 80 ? "#FFFFFF" : usedPct >= 75 ? health.fg : ACCENT.blue}
              />
              <Text
                style={{
                  fontSize: 12,
                  fontWeight: "600",
                  color: usedPct >= 80 ? "#FFFFFF" : usedPct >= 75 ? health.fg : ACCENT.blue,
                }}
              >
                {compacting ? t.compacting : t.oneClickCompact}
              </Text>
            </TactileButton>
          ) : null}
        </View>
      </View>

      {/* 2. 4-Column Hairline Overview Strip */}
      <View
        style={[
          getOpticalCardStyle(theme, { radius: 14 }),
          {
            flexDirection: compact ? "column" : "row",
            paddingVertical: compact ? 8 : 12,
          },
        ]}
      >
        <View
          style={{
            flex: 1,
            paddingHorizontal: 15,
            paddingVertical: compact ? 6 : 0,
            borderRightWidth: compact ? 0 : 1,
            borderBottomWidth: compact ? 1 : 0,
            borderColor: theme.colors.border,
            gap: 3.5,
          }}
        >
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <Text style={{ fontSize: ty.sub, color: theme.colors.foregroundMuted }}>{t.speedTitle}</Text>
            <Text style={{ fontSize: ty.micro + 0.5, color: theme.colors.foregroundMuted }}>tok/s</Text>
          </View>
          <Text
            style={[
              {
                fontSize: ty.kpi + 1,
                fontWeight: "700",
                color: sp?.isStreaming ? ACCENT.emerald : theme.colors.foreground,
              },
              TABULAR_NUMS,
            ]}
          >
            {loading && !data ? "--" : formatSpeed(heroSpeed)}
          </Text>
          <Text numberOfLines={1} style={[{ fontSize: ty.sub, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
            {sp?.p50TtftMs != null
              ? `${t.colTtftP50} ${formatDurationMs(sp.p50TtftMs)} · ${t.peakDecode} ${formatSpeed(sp.peakTokPerSec)}`
              : sp?.peakTokPerSec
                ? `${t.sessionDecode} ${formatSpeed(sp.avgTokPerSec)} · ${t.peakDecode} ${formatSpeed(sp.peakTokPerSec)}`
                : t.turnsSteps(ctx?.turns ?? 0, ctx?.steps ?? 0)}
          </Text>
        </View>

        <View
          style={{
            flex: 1,
            paddingHorizontal: 15,
            paddingVertical: compact ? 6 : 0,
            borderRightWidth: compact ? 0 : 1,
            borderBottomWidth: compact ? 1 : 0,
            borderColor: theme.colors.border,
            gap: 4.5,
          }}
        >
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <Text style={{ fontSize: ty.sub, color: theme.colors.foregroundMuted }}>{t.cacheHitRate}</Text>
            {hitQualityLabel ? (
              <Text style={{ fontSize: ty.micro + 0.5, fontWeight: "600", color: hitTone.fg }}>
                {hitQualityLabel}
              </Text>
            ) : null}
          </View>
          <Text style={[{ fontSize: ty.kpi + 1, fontWeight: "700", color: hitTone.fg }, TABULAR_NUMS]}>
            {formatPct(hitRate)}
          </Text>
          <View style={{ height: 3.5, borderRadius: 2, backgroundColor: theme.colors.surface2, overflow: "hidden" }}>
            <View
              style={{
                width: `${Math.max(0, Math.min(100, hitRate ?? 0))}%`,
                height: "100%",
                borderRadius: 2,
                backgroundColor: hitTone.fg,
              }}
            />
          </View>
        </View>

        <View
          style={{
            flex: 1,
            paddingHorizontal: 15,
            paddingVertical: compact ? 6 : 0,
            borderRightWidth: compact ? 0 : 1,
            borderBottomWidth: compact ? 1 : 0,
            borderColor: theme.colors.border,
            gap: 3.5,
          }}
        >
          <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 6 }}>
            <Text style={{ fontSize: ty.sub, color: theme.colors.foregroundMuted }}>{t.quotaTitle}</Text>
            {quotaDisplay.headerTag ? (
              <Text numberOfLines={1} style={{ fontSize: ty.micro + 0.5, color: theme.colors.foregroundMuted }}>
                {quotaDisplay.headerTag}
              </Text>
            ) : null}
          </View>
          <Text
            style={[
              {
                fontSize: ty.kpi + 1,
                fontWeight: "700",
                color: quota?.available ? theme.colors.foreground : theme.colors.foregroundMuted,
              },
              TABULAR_NUMS,
            ]}
          >
            {quota?.available
              ? quotaDisplay.primaryPct !== null
                ? formatPct(quotaDisplay.primaryPct, 0)
                : (quotaDisplay.balanceSummary ?? "--")
              : "--"}
          </Text>
          <Text numberOfLines={1} style={[{ fontSize: ty.sub, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
            {quota?.available
              ? (() => {
                  const subParts: string[] = [];
                  if (quotaDisplay.primaryPct !== null && quotaDisplay.secondaryPct !== null) {
                    const secLbl = quotaDisplay.secondaryWindowLabel ?? (isEn ? "wk" : "周");
                    subParts.push(`${secLbl} ${Math.round(quotaDisplay.secondaryPct)}%`);
                  } else if (quotaDisplay.primaryPct === null && quotaDisplay.balanceSubtitle) {
                    subParts.push(quotaDisplay.balanceSubtitle);
                  } else if (quota.planLabel) {
                    subParts.push(quota.planLabel);
                  }
                  if (quotaReset) {
                    subParts.push(quotaReset);
                  }
                  return subParts.length > 0 ? subParts.join(" · ") : (quota.providerLabel || "--");
                })()
              : isAntigravity
                ? t.quotaAgyPendingHost
                : quota?.providerLabel ?? "--"}
          </Text>
        </View>

        <View
          style={{
            flex: 1,
            paddingHorizontal: 15,
            paddingVertical: compact ? 6 : 0,
            gap: 3.5,
          }}
        >
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <Text style={{ fontSize: ty.sub, color: theme.colors.foregroundMuted }}>{t.contextOccupancy}</Text>
            <Text style={[{ fontSize: ty.micro + 0.5, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
              {t.vialLimitLabel(displayCap)}
            </Text>
          </View>
          <Text
            style={[
              {
                fontSize: ty.kpi + 1,
                fontWeight: "700",
                color: vialTone === "compacted" ? ACCENT.emerald : health.fg,
              },
              TABULAR_NUMS,
            ]}
          >
            {`${usedPct.toFixed(1)}%`}
          </Text>
          <Text numberOfLines={1} style={[{ fontSize: ty.sub, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
            {formatCompactTokens(usedTokens)} {t.used} · {t.contextRemaining(formatCompactTokens(remainingTokens))}
          </Text>
        </View>
      </View>

      {/* 3. ROW A: Main Optical Shallow-Water Vial Audit Card + Semantic Breakdown + Smart Diagnostic */}
      <View
        style={[
          getOpticalCardStyle(theme, {
            radius: 14,
            borderColor:
              vialTone === "crit"
                ? ACCENT.redBorder
                : vialTone === "warn"
                  ? ACCENT.amberBorder
                  : vialTone === "compacted"
                    ? ACCENT.emeraldBorder
                    : undefined,
          }),
          { overflow: "hidden" },
        ]}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 8,
            paddingHorizontal: 16,
            paddingVertical: 11,
            borderBottomWidth: 1,
            borderBottomColor: theme.colors.border,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
            <Icon name="Gauge" size={14.5} color={vialPalette.accent} />
            <Text style={{ fontSize: 13.5, fontWeight: "600", color: theme.colors.foreground }}>
              {t.contextWindowTitle} · {displayCap} {t.vialTitleSuffix}
            </Text>
            <TintedPill
              label={isEn ? "Semantic X-Ray" : isTw ? "語義拆解" : "语义拆解"}
              color={ACCENT.teal}
              backgroundColor={ACCENT.tealSoft}
              fontSize={10}
            />
          </View>
          <Text style={{ fontSize: ty.sub, color: theme.colors.foregroundMuted }}>
            {isEn
              ? "Tap any category to expand in browser below"
              : isTw
                ? "點擊任意類目聯動展開下方瀏覽器"
                : "点击任意类目联动展开下方浏览器"}
          </Text>
        </View>

        <View style={{ flexDirection: compact ? "column" : "row" }}>
          {/* Left Recessed Optical Vial Well + Runway & Headroom KV */}
          <View
            style={[
              {
                width: compact ? "100%" : 220,
                padding: 15,
                backgroundColor: well.wellBg,
                borderRightWidth: compact ? 0 : 1,
                borderBottomWidth: compact ? 1 : 0,
                borderColor: well.wellBorder,
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10,
              },
              getOpticalWellStyle(theme),
            ]}
          >
            <View style={{ width: "100%", flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" }}>
              <Text style={[{ fontSize: 11.5, fontWeight: "500", color: well.labelMuted }, TABULAR_NUMS]}>
                {t.vialLimitLabel(displayCap)}
              </Text>
              <Text style={[{ fontSize: 13.5, fontWeight: "700", color: well.pctAccent }, TABULAR_NUMS]}>
                {`${usedPct.toFixed(1)}%`}
              </Text>
            </View>

            <OpticalVial
              usedPct={usedPct}
              maxTokens={maxTokens}
              theme={theme}
              size={compact ? "md" : "lg"}
              animate={prefs.vialAnimation}
              recentlyCompacted={recentlyCompacted}
              showTicks
            />

            <View
              style={{
                width: "100%",
                borderTopWidth: 1,
                borderTopColor: well.divider,
                paddingTop: 9,
                gap: 4.5,
              }}
            >
              <KvLine label={t.vialUsedCap} value={`${formatCompactTokens(usedTokens)} toks`} mutedColor={well.labelMuted} valueColor={theme.colors.foreground} />
              <KvLine
                label={t.vialFreeCap}
                value={formatCompactTokens(remainingTokens)}
                mutedColor={well.labelMuted}
                valueColor={usedPct >= 75 ? health.fg : ACCENT.emerald}
              />
              <KvLine
                label={isEn ? "Est. runway" : isTw ? "預計續航" : "预计续航"}
                value={runway !== null ? (isEn ? `~${runway} turns` : `~${runway} 轮`) : "--"}
                mutedColor={well.labelMuted}
                valueColor={runway !== null && runway <= 3 ? ACCENT.amber : ACCENT.blue}
              />
              <KvLine
                label={isEn ? "To 80% line" : isTw ? "距 80% 預警" : "距 80% 预警"}
                value={warnTargetTokens > 0 ? formatCompactTokens(warnTargetTokens) : (isEn ? "Reached" : "已触发")}
                mutedColor={well.labelMuted}
                valueColor={warnTargetTokens === 0 ? ACCENT.amber : theme.colors.foreground}
              />
              <KvLine
                label={t.vialCompactHistory}
                value={
                  compCount > 0 && lastDropPct !== null
                    ? `${compCount} (${isEn ? "" : "最近 "}-${lastDropPct}%)`
                    : String(compCount)
                }
                mutedColor={well.labelMuted}
                valueColor={theme.colors.foreground}
              />
            </View>
          </View>

          {/* Right: Stacked Bar + Interactive 8-Category Breakdown + Smart Diagnostic */}
          <View style={{ flex: 1, padding: 15, gap: 11 }}>
            <SegmentedBar
              height={8}
              total={maxTokens}
              thresholdPct={80}
              trackColor={theme.colors.surface2}
              segments={categorySegments}
            />

            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
              <View style={{ flexDirection: "row", alignItems: "baseline", gap: 7, flexShrink: 1 }}>
                <Text style={{ fontSize: 12.5, fontWeight: "600", color: theme.colors.foreground }}>
                  {isEn ? "Semantic breakdown" : isTw ? "語義構成拆解" : "语义构成拆解"}
                </Text>
                <Text numberOfLines={1} style={{ fontSize: 11, color: theme.colors.foregroundMuted }}>
                  {ctx?.precisionMode === "host_log" ? t.precisionHost : t.precisionEstimated}
                </Text>
              </View>
              <SegmentedControl<CompositionMode>
                options={[
                  { value: "list", label: t.viewList },
                  { value: "bar", label: t.viewBar },
                  { value: "delta", label: isEn ? "Delta" : "增量" },
                ]}
                value={compMode}
                onChange={setCompMode}
                theme={theme}
                compact
              />
            </View>

            {categories.length === 0 ? (
              <Text style={{ fontSize: 12.5, color: theme.colors.foregroundMuted }}>{t.noDataYet}</Text>
            ) : compMode === "bar" ? (
              <View style={{ gap: 9 }}>
                <SegmentedBar
                  height={11}
                  trackColor={theme.colors.surface2}
                  segments={categorySegments}
                />
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
                  {categories.map((cat) => (
                    <Pressable
                      key={cat.key}
                      accessibilityRole="button"
                      onPress={() => {
                        setOpenCategory(cat.key);
                        setBrowserView("list");
                      }}
                      style={{ flexDirection: "row", alignItems: "center", gap: 5 }}
                    >
                      <View
                        style={{
                          width: 7,
                          height: 7,
                          borderRadius: 3.5,
                          backgroundColor: CATEGORY_COLORS[cat.key],
                        }}
                      />
                      <Text style={[{ fontSize: 11.5, color: theme.colors.foreground }, TABULAR_NUMS]}>
                        {t.categories[cat.key]} {formatCompactTokens(cat.tokens)} (
                        {cat.pct < 1 ? "<1%" : `${Math.round(cat.pct)}%`})
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            ) : (
              <View
                style={{
                  flexDirection: "row",
                  flexWrap: "wrap",
                  justifyContent: "space-between",
                  rowGap: 8,
                }}
              >
                {categories.map((cat) => {
                  const fillPct = Math.max(2, Math.min(100, Math.round(cat.pct)));
                  const isFocused = openCategory === cat.key;
                  const gInfo = groupByKey.get(cat.key);
                  const stepDelta = gInfo?.deltaStepTokens ?? 0;
                  const color = CATEGORY_COLORS[cat.key];
                  return (
                    <Pressable
                      key={cat.key}
                      accessibilityRole="button"
                      onPress={() => {
                        setOpenCategory(cat.key);
                        setBrowserView("list");
                      }}
                      style={({ pressed }) => ({
                        width: compact ? "100%" : "48.2%",
                        paddingHorizontal: 7,
                        paddingVertical: 5,
                        borderRadius: 8,
                        backgroundColor: isFocused ? `${color}12` : "transparent",
                        borderWidth: 1,
                        borderColor: isFocused ? `${color}38` : "transparent",
                        gap: 3.5,
                        opacity: pressed ? 0.8 : 1,
                      })}
                    >
                      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flex: 1, minWidth: 0 }}>
                          <View style={{ width: 6.5, height: 6.5, borderRadius: 3.25, backgroundColor: color }} />
                          <Text numberOfLines={1} style={{ fontSize: 12, fontWeight: isFocused ? "600" : "500", color: theme.colors.foreground }}>
                            {t.categories[cat.key]}
                          </Text>
                          {(compMode === "delta" || isFocused) && stepDelta > 0 ? (
                            <View
                              style={{
                                paddingHorizontal: 4.5,
                                paddingVertical: 0.5,
                                borderRadius: 4,
                                backgroundColor: ACCENT.emeraldSoft,
                              }}
                            >
                              <Text style={[{ fontSize: 9.5, fontWeight: "700", color: ACCENT.emerald }, TABULAR_NUMS]}>
                                +{formatCompactTokens(stepDelta)}
                              </Text>
                            </View>
                          ) : null}
                        </View>
                        <View style={{ flexDirection: "row", alignItems: "baseline", gap: 6 }}>
                          <Text style={[{ fontSize: 11, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
                            {formatCompactTokens(cat.tokens)}
                          </Text>
                          <Text
                            style={[
                              {
                                fontSize: 12,
                                fontWeight: "700",
                                color: isFocused ? color : theme.colors.foreground,
                                minWidth: 40,
                                textAlign: "right",
                              },
                              TABULAR_NUMS,
                            ]}
                          >
                            {cat.pct < 1 ? "<1%" : `${cat.pct.toFixed(1).replace(/\.0$/, "")}%`}
                          </Text>
                        </View>
                      </View>
                      <View
                        style={{
                          height: 3.5,
                          borderRadius: 2,
                          backgroundColor: theme.colors.surface2,
                          overflow: "hidden",
                        }}
                      >
                        <View
                          style={{
                            width: `${fillPct}%`,
                            height: "100%",
                            borderRadius: 2,
                            backgroundColor: color,
                          }}
                        />
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            )}

            {/* Local Smart Diagnostic Callout */}
            {topDiag ? (
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: 10,
                  paddingHorizontal: 11,
                  paddingVertical: 8,
                  borderRadius: 9,
                  backgroundColor:
                    topDiag.severity === "crit"
                      ? ACCENT.redSoft
                      : topDiag.severity === "warn"
                        ? ACCENT.amberSoft
                        : ACCENT.blueSoft,
                  borderWidth: 1,
                  borderColor:
                    topDiag.severity === "crit"
                      ? ACCENT.redBorder
                      : topDiag.severity === "warn"
                        ? ACCENT.amberBorder
                        : ACCENT.blueBorder,
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 7, flex: 1, minWidth: 0 }}>
                  <Icon
                    name={topDiag.severity === "info" ? "Sparkles" : "AlertTriangle"}
                    size={13}
                    color={
                      topDiag.severity === "crit"
                        ? ACCENT.red
                        : topDiag.severity === "warn"
                          ? ACCENT.amber
                          : ACCENT.blue
                    }
                  />
                  <Text
                    style={{
                      fontSize: 11.5,
                      color: theme.colors.foreground,
                      flex: 1,
                      lineHeight: 16,
                    }}
                  >
                    <Text style={{ fontWeight: "700" }}>{topDiag.title}：</Text>
                    {topDiag.detail}
                  </Text>
                </View>
                {topDiag.targetCategory ? (
                  <TactileButton
                    onPress={() => {
                      setOpenCategory(topDiag.targetCategory);
                      setBrowserView("list");
                      if (topDiag.id.startsWith("dup-")) {
                        setActivityTab("files");
                      }
                    }}
                    style={{
                      paddingHorizontal: 8.5,
                      paddingVertical: 4,
                      borderRadius: 6,
                      backgroundColor: theme.colors.surface0,
                      borderWidth: 1,
                      borderColor: theme.colors.border,
                    }}
                  >
                    <Text style={{ fontSize: 10.5, fontWeight: "600", color: theme.colors.foreground }}>
                      {isEn ? "Inspect ↓" : "查看明细 ↓"}
                    </Text>
                  </TactileButton>
                ) : null}
              </View>
            ) : null}
          </View>
        </View>
      </View>

      {/* 4. ROW B: Two-Column Context X-Ray Workspace */}
      <View style={{ flexDirection: compact ? "column" : "row", gap: 14, alignItems: "stretch" }}>
        {/* LEFT COLUMN: Interactive Context Browser (Accordion / Treemap + On-Demand 2KB Preview) */}
        <View
          style={[
            getOpticalCardStyle(theme, { radius: 14 }),
            {
              flex: compact ? undefined : 1.18,
              overflow: "hidden",
            },
          ]}
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: 8,
              paddingHorizontal: 14,
              paddingVertical: 10,
              borderBottomWidth: 1,
              borderBottomColor: theme.colors.border,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "baseline", gap: 7, flexWrap: "wrap" }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 5.5 }}>
                <Icon name="Layers" size={13.5} color={ACCENT.teal} />
                <Text style={{ fontSize: 13, fontWeight: "600", color: theme.colors.foreground }}>
                  {isEn ? "Context browser" : isTw ? "上下文瀏覽器" : "上下文浏览器"}
                </Text>
              </View>
              {inspector ? (
                <Text style={[{ fontSize: 10.5, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
                  {isEn
                    ? `${groups.reduce((a, g) => a + g.itemCount, 0)} items · ${formatCompactTokens(inspector.actualTokens)} live`
                    : `${groups.reduce((a, g) => a + g.itemCount, 0)} 项 · 实测 ${formatCompactTokens(inspector.actualTokens)}`}
                </Text>
              ) : null}
            </View>

            <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
              <SegmentedControl<BrowserViewMode>
                options={[
                  { value: "list", label: isEn ? "Groups" : isTw ? "分組列表" : "分组列表" },
                  { value: "treemap", label: isEn ? "Treemap" : isTw ? "矩形樹圖" : "矩形树图" },
                ]}
                value={browserView}
                onChange={setBrowserView}
                theme={theme}
                compact
              />
              {browserView === "list" ? (
                <SegmentedControl<DeltaBaseMode>
                  options={[
                    { value: "step", label: isEn ? "vs Step" : "比前步" },
                    { value: "turn", label: isEn ? "vs Turn" : isTw ? "比前輪" : "比前轮" },
                  ]}
                  value={deltaBase}
                  onChange={setDeltaBase}
                  theme={theme}
                  compact
                />
              ) : null}
            </View>
          </View>

          <View style={{ padding: 12, gap: 9 }}>
            {/* Filter & Sort Toolbar */}
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                {(
                  [
                    { key: "all", label: isEn ? "All" : "全部" },
                    { key: "new", label: `${isEn ? "New" : "仅看新增"} (${totalNewCount})` },
                    { key: "large", label: `${isEn ? ">10K" : "大块 >10K"} (${totalLargeCount})` },
                  ] as const
                ).map((fp) => {
                  const on = filterMode === fp.key;
                  return (
                    <Pressable
                      key={fp.key}
                      accessibilityRole="button"
                      onPress={() => setFilterMode(fp.key)}
                      style={{
                        paddingHorizontal: 8,
                        paddingVertical: 3,
                        borderRadius: 6,
                        borderWidth: 1,
                        borderColor: on ? ACCENT.blueBorder : theme.colors.border,
                        backgroundColor: on ? ACCENT.blueSoft : theme.colors.surface0,
                      }}
                    >
                      <Text
                        style={[
                          {
                            fontSize: 10.5,
                            fontWeight: on ? "600" : "500",
                            color: on ? ACCENT.blue : theme.colors.foregroundMuted,
                          },
                          TABULAR_NUMS,
                        ]}
                      >
                        {fp.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {browserView === "list" ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setSortMode((s) => (s === "tokens" ? "time" : "tokens"))}
                  style={{ flexDirection: "row", alignItems: "center", gap: 4 }}
                >
                  <Text style={{ fontSize: 10.5, color: theme.colors.foregroundMuted }}>
                    {isEn ? "Sort:" : "排序："}
                    <Text style={{ fontWeight: "600", color: theme.colors.foreground }}>
                      {sortMode === "tokens"
                        ? isEn
                          ? "Tokens ↓"
                          : "Token 降序 ↓"
                        : isEn
                          ? "Latest ↓"
                          : "时间最新 ↓"}
                    </Text>
                  </Text>
                </Pressable>
              ) : null}
            </View>

            {/* Mini Proportional Strip */}
            {groups.length > 0 ? (
              <SegmentedBar
                height={5.5}
                trackColor={theme.colors.surface2}
                segments={groupSegments}
              />
            ) : null}

            {/* Body: Loading / Treemap / Accordion Groups */}
            {inspectorLoading && !inspector ? (
              <View style={{ paddingVertical: 26, alignItems: "center", gap: 6 }}>
                <Icon name="Loader" size={16} color={theme.colors.foregroundMuted} />
                <Text style={{ fontSize: 11.5, color: theme.colors.foregroundMuted }}>
                  {isEn ? "Indexing active context items…" : "正在按需索引上下文明细…"}
                </Text>
              </View>
            ) : groups.length === 0 ? (
              <Text style={{ fontSize: 12, color: theme.colors.foregroundMuted, paddingVertical: 14 }}>
                {t.noDataYet}
              </Text>
            ) : browserView === "treemap" ? (
              <View style={{ gap: 6 }}>
                <SquarifiedTreemap
                  groups={groups}
                  categoryLabels={t.categories}
                  actualTokens={inspector?.actualTokens ?? usedTokens}
                  selectedItemId={previewItemId}
                  onPickItem={openItemPreview}
                  onPickCategory={handlePickCategory}
                  formatRestLabel={formatRestLabel}
                  theme={theme}
                />
                <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                  <Text style={{ fontSize: 10.5, color: theme.colors.foregroundMuted }}>
                    {isEn
                      ? "Tap any block to preview 2KB excerpt · tap header to view list"
                      : "点击方块预览前 2KB 原文 · 点击分组标题切换至列表"}
                  </Text>
                  <Text style={[{ fontSize: 10.5, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
                    Top 24
                  </Text>
                </View>
              </View>
            ) : (
              <View style={{ gap: 7 }}>
                {filteredGroups.map((g) => {
                  const isOpen = openCategory === g.key || filterMode !== "all";
                  const color = CATEGORY_COLORS[g.key];
                  const dItems = deltaBase === "step" ? g.deltaStepItems : g.deltaTurnItems;
                  const dTok = deltaBase === "step" ? g.deltaStepTokens : g.deltaTurnTokens;
                  const showAll = Boolean(expandedGroups[g.key]);
                  const visibleItems = showAll ? g.filteredItems : g.filteredItems.slice(0, 8);
                  const hiddenCount = Math.max(0, g.filteredItems.length - visibleItems.length);

                  return (
                    <View
                      key={g.key}
                      style={{
                        borderRadius: 9,
                        backgroundColor: theme.colors.surface0,
                        borderWidth: 1,
                        borderColor: isOpen ? `${color}55` : theme.colors.border,
                        overflow: "hidden",
                      }}
                    >
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => setOpenCategory((cur) => (cur === g.key ? null : g.key))}
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 8,
                          paddingHorizontal: 10,
                          paddingVertical: 8,
                          backgroundColor: isOpen ? `${color}10` : theme.colors.surface0,
                          borderBottomWidth: isOpen ? 1 : 0,
                          borderBottomColor: `${color}28`,
                        }}
                      >
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 6.5, flex: 1, minWidth: 0 }}>
                          <Icon
                            name={isOpen ? "ChevronDown" : "ChevronRight"}
                            size={12}
                            color={theme.colors.foregroundMuted}
                          />
                          <View style={{ width: 6.5, height: 6.5, borderRadius: 3.25, backgroundColor: color }} />
                          <Text numberOfLines={1} style={{ fontSize: 12, fontWeight: "600", color: theme.colors.foreground }}>
                            {t.categories[g.key]}
                          </Text>
                          <View
                            style={{
                              paddingHorizontal: 5.5,
                              paddingVertical: 1,
                              borderRadius: 99,
                              backgroundColor: theme.colors.surface2,
                            }}
                          >
                            <Text style={[{ fontSize: 10, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
                              {g.itemCount} {isEn ? "items" : "项"}
                            </Text>
                          </View>
                          {dItems > 0 ? (
                            <View
                              style={{
                                paddingHorizontal: 4.5,
                                paddingVertical: 1,
                                borderRadius: 4,
                                backgroundColor: ACCENT.emeraldSoft,
                              }}
                            >
                              <Text style={[{ fontSize: 9.5, fontWeight: "700", color: ACCENT.emerald }, TABULAR_NUMS]}>
                                +{dItems}
                              </Text>
                            </View>
                          ) : null}
                        </View>

                        <View style={{ flexDirection: "row", alignItems: "baseline", gap: 7 }}>
                          {dTok > 0 ? (
                            <Text style={[{ fontSize: 10.5, fontWeight: "600", color: ACCENT.emerald }, TABULAR_NUMS]}>
                              +{formatCompactTokens(dTok)}
                            </Text>
                          ) : null}
                          <Text style={[{ fontSize: 11.5, fontWeight: "700", color: theme.colors.foreground }, TABULAR_NUMS]}>
                            ≈{formatCompactTokens(g.tokens)}
                          </Text>
                          <Text
                            style={[
                              { fontSize: 11, color: theme.colors.foregroundMuted, minWidth: 34, textAlign: "right" },
                              TABULAR_NUMS,
                            ]}
                          >
                            {g.pct < 1 ? "<1%" : `${g.pct.toFixed(1).replace(/\.0$/, "")}%`}
                          </Text>
                        </View>
                      </Pressable>

                      {isOpen ? (
                        <View>
                          {visibleItems.length === 0 ? (
                            <Text style={{ fontSize: 11, color: theme.colors.foregroundMuted, padding: 10 }}>
                              {isEn ? "No matching items in this category" : "该分类下暂无符合筛选条件的条目"}
                            </Text>
                          ) : (
                            visibleItems.map((it) => {
                              const isNew = deltaBase === "step" ? it.isNewInLastStep : it.isNewInLastTurn;
                              const isActivePrev = previewItemId === it.id;
                              const canPrev = it.byteOffset !== null && it.byteLength !== null;
                              return (
                                <View
                                  key={it.id}
                                  style={{
                                    flexDirection: "row",
                                    alignItems: "center",
                                    justifyContent: "space-between",
                                    gap: 8,
                                    paddingLeft: 24,
                                    paddingRight: 10,
                                    paddingVertical: 6.5,
                                    borderBottomWidth: 1,
                                    borderBottomColor: theme.colors.surface2,
                                    backgroundColor: isActivePrev
                                      ? ACCENT.blueSoft
                                      : isNew
                                        ? "rgba(14, 159, 110, 0.045)"
                                        : "transparent",
                                  }}
                                >
                                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flex: 1, minWidth: 0 }}>
                                    {it.toolName ? (
                                      <View
                                        style={{
                                          minWidth: 42,
                                          paddingHorizontal: 5,
                                          paddingVertical: 1.5,
                                          borderRadius: 4,
                                          backgroundColor: `${color}18`,
                                          alignItems: "center",
                                        }}
                                      >
                                        <Text numberOfLines={1} style={{ fontSize: 9.5, fontWeight: "700", color }}>
                                          {shortToolBadge(it.toolName)}
                                        </Text>
                                      </View>
                                    ) : null}
                                    <Text
                                      numberOfLines={1}
                                      style={{ fontSize: 11.5, fontWeight: "500", color: theme.colors.foreground, flexShrink: 1 }}
                                    >
                                      {it.label && it.label !== it.toolName
                                        ? it.label
                                        : it.toolName ?? (isEn ? "Context item" : "上下文条目")}
                                    </Text>
                                    {it.detail ? (
                                      <Text numberOfLines={1} style={{ fontSize: 10, color: theme.colors.foregroundMuted }}>
                                        {it.detail}
                                      </Text>
                                    ) : null}
                                    {isNew ? (
                                      <View
                                        style={{
                                          paddingHorizontal: 4,
                                          paddingVertical: 0.5,
                                          borderRadius: 3.5,
                                          backgroundColor: ACCENT.emeraldSoft,
                                        }}
                                      >
                                        <Text style={{ fontSize: 9, fontWeight: "700", color: ACCENT.emerald }}>
                                          {isEn ? "NEW" : "新增"}
                                        </Text>
                                      </View>
                                    ) : null}
                                  </View>

                                  <View style={{ flexDirection: "row", alignItems: "center", gap: 7, flexShrink: 0 }}>
                                    <Text style={[{ fontSize: 11.5, fontWeight: "700", color: theme.colors.foreground }, TABULAR_NUMS]}>
                                      {formatCompactTokens(it.tokens)}
                                    </Text>
                                    {it.pct >= 0.5 ? (
                                      <Text style={[{ fontSize: 10, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
                                        {it.pct.toFixed(1)}%
                                      </Text>
                                    ) : null}
                                    {canPrev ? (
                                      <TactileButton
                                        onPress={() => openItemPreview(it)}
                                        style={{
                                          paddingHorizontal: 6.5,
                                          paddingVertical: 2,
                                          borderRadius: 5,
                                          backgroundColor: isActivePrev ? ACCENT.blue : ACCENT.blueSoft,
                                        }}
                                      >
                                        <Text
                                          style={{
                                            fontSize: 10,
                                            fontWeight: "600",
                                            color: isActivePrev ? "#FFFFFF" : ACCENT.blue,
                                          }}
                                        >
                                          {isActivePrev ? (isEn ? "Hide" : "收起") : isEn ? "View" : "预览"}
                                        </Text>
                                      </TactileButton>
                                    ) : null}
                                  </View>
                                </View>
                              );
                            })
                          )}

                          {hiddenCount > 0 ? (
                            <Pressable
                              accessibilityRole="button"
                              onPress={() =>
                                setExpandedGroups((prev) => ({ ...prev, [g.key]: true }))
                              }
                              style={{
                                paddingVertical: 6.5,
                                alignItems: "center",
                                backgroundColor: theme.colors.surface1,
                              }}
                            >
                              <Text style={{ fontSize: 10.5, fontWeight: "500", color: theme.colors.foregroundMuted }}>
                                {g.itemCount > g.items.length
                                  ? isEn
                                    ? `Show ${hiddenCount} more (top ${g.items.length} of ${g.itemCount}) ▾`
                                    : `展开其余 ${hiddenCount} 项（展示 Top ${g.items.length} / 共 ${g.itemCount} 项）▾`
                                  : isEn
                                    ? `Show ${hiddenCount} more items ▾`
                                    : `展开其余 ${hiddenCount} 项 ▾`}
                              </Text>
                            </Pressable>
                          ) : showAll && g.filteredItems.length > 8 ? (
                            <Pressable
                              accessibilityRole="button"
                              onPress={() =>
                                setExpandedGroups((prev) => ({ ...prev, [g.key]: false }))
                              }
                              style={{
                                paddingVertical: 6,
                                alignItems: "center",
                                backgroundColor: theme.colors.surface1,
                              }}
                            >
                              <Text style={{ fontSize: 10.5, fontWeight: "500", color: theme.colors.foregroundMuted }}>
                                {isEn ? "Collapse list ▴" : "收起列表 ▴"}
                              </Text>
                            </Pressable>
                          ) : null}
                        </View>
                      ) : null}
                    </View>
                  );
                })}
              </View>
            )}

            {/* On-Demand 2KB Byte-Offset Preview Drawer */}
            {preview ? (
              <View
                style={{
                  marginTop: 2,
                  borderRadius: 10,
                  backgroundColor: theme.colors.surface0,
                  borderWidth: 1,
                  borderColor: ACCENT.blueBorder,
                  overflow: "hidden",
                }}
              >
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    paddingHorizontal: 11,
                    paddingVertical: 7.5,
                    backgroundColor: ACCENT.blueSoft,
                    borderBottomWidth: 1,
                    borderBottomColor: ACCENT.blueBorder,
                  }}
                >
                  <Text numberOfLines={1} style={{ fontSize: 11.5, fontWeight: "600", color: theme.colors.foreground, flex: 1 }}>
                    {preview.title}
                  </Text>
                  <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
                    {preview.excerpt ? (
                      <TactileButton
                        onPress={() => {
                          void copyText(preview.excerpt)
                            .then(() => toast.show(isEn ? "Copied excerpt" : "已复制 2KB 预览片段", { variant: "success" }))
                            .catch(() => {});
                        }}
                        style={{
                          paddingHorizontal: 7,
                          paddingVertical: 2.5,
                          borderRadius: 5,
                          backgroundColor: theme.colors.surface0,
                        }}
                      >
                        <Text style={{ fontSize: 10, fontWeight: "600", color: ACCENT.blue }}>
                          {isEn ? "Copy" : "复制"}
                        </Text>
                      </TactileButton>
                    ) : null}
                    <TactileButton
                      onPress={closePreview}
                      style={{
                        paddingHorizontal: 6.5,
                        paddingVertical: 2.5,
                        borderRadius: 5,
                        backgroundColor: theme.colors.surface0,
                      }}
                    >
                      <Text style={{ fontSize: 10, fontWeight: "600", color: theme.colors.foregroundMuted }}>
                        {isEn ? "Close" : "收起 ✕"}
                      </Text>
                    </TactileButton>
                  </View>
                </View>

                <View style={{ padding: 10, gap: 7 }}>
                  <View style={{ flexDirection: "row", justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}>
                    <Text style={[{ fontSize: 10.5, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
                      {preview.meta}
                    </Text>
                    <Text style={[{ fontSize: 10, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
                      offset {preview.byteOffset.toLocaleString("en-US")} ·{" "}
                      {isEn ? "Read <=2KB on demand" : "定点按需读取 ≤2KB"}
                    </Text>
                  </View>
                  {preview.loading ? (
                    <Text style={{ fontSize: 11, color: theme.colors.foregroundMuted }}>
                      {isEn ? "Reading 2KB slice…" : "正在定点读取前 2KB…"}
                    </Text>
                  ) : preview.error ? (
                    <Text style={{ fontSize: 11, color: ACCENT.red }}>{preview.error}</Text>
                  ) : (
                    <View
                      style={{
                        borderRadius: 7.5,
                        backgroundColor: theme.colors.surface1,
                        borderWidth: 1,
                        borderColor: theme.colors.border,
                        padding: 9,
                      }}
                    >
                      <Text
                        selectable
                        style={{
                          fontSize: 10.5,
                          lineHeight: 15.5,
                          color: theme.colors.foreground,
                        }}
                      >
                        {preview.excerpt}
                        {preview.truncated
                          ? isEn
                            ? "\n\n[Truncated at 2 KB to keep Paseo fast with zero resident text memory]"
                            : "\n\n[已截断：为保证 Paseo 流畅度，默认仅预览前 2 KB，关闭即释放]"
                          : ""}
                      </Text>
                    </View>
                  )}
                </View>
              </View>
            ) : null}
          </View>
        </View>

        {/* RIGHT COLUMN: Stacked Evolution + Compaction Diff Card + 4-Tab Activity Profile */}
        <View style={{ flex: compact ? undefined : 1, gap: 14 }}>
          {/* Card 1: Stacked Context Evolution */}
          <View
            style={[
              getOpticalCardStyle(theme, { radius: 14 }),
              { overflow: "hidden" },
            ]}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: 6,
                paddingHorizontal: 14,
                paddingVertical: 10,
                borderBottomWidth: 1,
                borderBottomColor: theme.colors.border,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "baseline", gap: 7 }}>
                <Text style={{ fontSize: 13, fontWeight: "600", color: theme.colors.foreground }}>
                  {isEn ? "Context evolution" : isTw ? "上下文堆疊演化" : "上下文堆叠演化"}
                </Text>
                <Text style={[{ fontSize: 10.5, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
                  {t.requestsCount(ctx?.requests ?? trend.length)}
                </Text>
              </View>
              <View style={{ flexDirection: "row", gap: 5 }}>
                <SegmentedControl<"request" | "turn">
                  options={[
                    { value: "request", label: isEn ? "Req" : "请求" },
                    { value: "turn", label: isEn ? "Turn" : isTw ? "輪次" : "轮次" },
                  ]}
                  value={timelineGran}
                  onChange={setTimelineGran}
                  theme={theme}
                  compact
                />
                <SegmentedControl<"stacked" | "delta">
                  options={[
                    { value: "stacked", label: isEn ? "Stack" : isTw ? "堆疊" : "堆叠" },
                    { value: "delta", label: isEn ? "Delta" : "增量" },
                  ]}
                  value={timelineMode}
                  onChange={setTimelineMode}
                  theme={theme}
                  compact
                />
              </View>
            </View>

            <View style={{ padding: 13, gap: 9 }}>
              <StackedContextChart
                trend={trend}
                compactions={compactionsList}
                granularity={timelineGran}
                mode={timelineMode}
                height={102}
                cacheLabel={cacheWord}
                legendLabels={legendLabels}
                selectedCompactionStep={selectedCompaction?.step ?? null}
                onSelectCompaction={setSelectedCompaction}
                theme={theme}
              />

              {/* Enhancement #2: Interactive Compaction Before vs After Slimming Comparison Card */}
              {selectedCompaction ? (
                <View
                  style={{
                    borderRadius: 9.5,
                    backgroundColor: theme.colors.surface0,
                    borderWidth: 1,
                    borderColor: ACCENT.amberBorder,
                    padding: 10,
                    gap: 6,
                  }}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                    <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
                      <Icon name="Scissors" size={12} color={ACCENT.amber} />
                      <Text style={{ fontSize: 11.5, fontWeight: "700", color: theme.colors.foreground }}>
                        {isEn
                          ? `Compaction #${selectedCompaction.step} Slimming`
                          : isTw
                            ? `壓縮對比 (#${selectedCompaction.step})`
                            : `压缩对比 (#${selectedCompaction.step})`}
                      </Text>
                      <TintedPill
                        label={`-${formatCompactTokens(selectedCompaction.savedTokens)} (-${selectedCompaction.dropPct}%)`}
                        color={ACCENT.emerald}
                        backgroundColor={ACCENT.emeraldSoft}
                        fontSize={9.5}
                      />
                    </View>
                    <Pressable accessibilityRole="button" onPress={() => setSelectedCompaction(null)}>
                      <Icon name="X" size={12.5} color={theme.colors.foregroundMuted} />
                    </Pressable>
                  </View>

                  <CompactionCompareRow
                    label={isEn ? "Before" : isTw ? "壓縮前" : "压缩前"}
                    total={selectedCompaction.beforeTokens}
                    split={selectedCompaction.before}
                    legendLabels={compactLegendLabels}
                    theme={theme}
                  />
                  <CompactionCompareRow
                    label={isEn ? "After" : isTw ? "壓縮後" : "压缩后"}
                    total={selectedCompaction.afterTokens}
                    split={selectedCompaction.after}
                    accentColor={ACCENT.emerald}
                    legendLabels={compactLegendLabels}
                    theme={theme}
                  />
                </View>
              ) : inspector && inspector.compactions.length > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setSelectedCompaction(inspector.compactions[inspector.compactions.length - 1]!)}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    paddingHorizontal: 9,
                    paddingVertical: 6,
                    borderRadius: 7.5,
                    backgroundColor: ACCENT.amberSoft,
                    borderWidth: 1,
                    borderColor: ACCENT.amberBorder,
                  }}
                >
                  <Text style={[{ fontSize: 10.5, fontWeight: "600", color: ACCENT.amber }, TABULAR_NUMS]}>
                    {isEn
                      ? `${inspector.compactions.length} compaction(s) recorded — tap to inspect slimming diff`
                      : isTw
                        ? `已記錄 ${inspector.compactions.length} 次壓縮（最近 -${lastDropPct ?? 0}%），點擊查看壓縮前後對比 →`
                        : `已记录 ${inspector.compactions.length} 次压缩（最近 -${lastDropPct ?? 0}%），点击查看压缩前后对比 →`}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </View>

          {/* Card 2: 4-Tab Context Activity Profile (Files / Tools / Commands / Events) */}
          <View
            style={[
              getOpticalCardStyle(theme, { radius: 14 }),
              {
                flex: 1,
                overflow: "hidden",
              },
            ]}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: 6,
                paddingHorizontal: 14,
                paddingVertical: 10,
                borderBottomWidth: 1,
                borderBottomColor: theme.colors.border,
              }}
            >
              <Text style={{ fontSize: 13, fontWeight: "600", color: theme.colors.foreground }}>
                {isEn ? "Activity profile" : isTw ? "上下文活動剖面" : "上下文活动剖面"}
              </Text>
              <SegmentedControl<ActivityTab>
                options={[
                  { value: "files", label: `${isEn ? "Files" : "文件"} (${inspector?.files.length ?? 0})` },
                  { value: "tools", label: `${isEn ? "Tools" : "工具"} (${inspector?.tools.length ?? 0})` },
                  { value: "commands", label: `${isEn ? "Cmds" : "命令"} (${inspector?.commands.length ?? 0})` },
                  { value: "events", label: `${isEn ? "Events" : "事件"} (${inspector?.events.length ?? 0})` },
                ]}
                value={activityTab}
                onChange={setActivityTab}
                theme={theme}
                compact
              />
            </View>

            <View style={{ padding: 12, gap: 6.5 }}>
              {activityTab === "files" ? (
                (inspector?.files.length ?? 0) === 0 ? (
                  <Text style={{ fontSize: 11.5, color: theme.colors.foregroundMuted, paddingVertical: 12 }}>
                    {isEn
                      ? "No file read/write activity recorded yet"
                      : isTw
                        ? "本會話暫未記錄到檔案讀寫/搜尋活動"
                        : "本会话暂未记录到文件读写/搜索活动"}
                  </Text>
                ) : (
                  inspector!.files.slice(0, 8).map((f) => {
                    const primaryOp = f.writes > 0 ? "W" : f.reads > 0 ? "R" : "S";
                    const opLabel =
                      primaryOp === "W"
                        ? isEn
                          ? "W"
                          : "改"
                        : primaryOp === "R"
                          ? isEn
                            ? "R"
                            : isTw
                              ? "讀"
                              : "读"
                          : isEn
                            ? "S"
                            : "搜";
                    const opCol = primaryOp === "W" ? ACCENT.emerald : primaryOp === "R" ? ACCENT.blue : ACCENT.purple;
                    const opBg = primaryOp === "W" ? ACCENT.emeraldSoft : primaryOp === "R" ? ACCENT.blueSoft : ACCENT.purpleSoft;
                    return (
                      <View
                        key={f.path}
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 8,
                          paddingHorizontal: 9,
                          paddingVertical: 6.5,
                          borderRadius: 8,
                          backgroundColor: theme.colors.surface0,
                          borderWidth: 1,
                          borderColor: theme.colors.border,
                        }}
                      >
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 7, flex: 1, minWidth: 0 }}>
                          <View
                            style={{
                              width: 20,
                              height: 18,
                              borderRadius: 4,
                              backgroundColor: opBg,
                              alignItems: "center",
                              justifyContent: "center",
                            }}
                          >
                            <Text style={{ fontSize: 9.5, fontWeight: "700", color: opCol }}>{opLabel}</Text>
                          </View>
                          <Text numberOfLines={1} style={{ fontSize: 11.5, fontWeight: "500", color: theme.colors.foreground, flexShrink: 1 }}>
                            {f.shortName}
                          </Text>
                          {f.duplicateRead ? (
                            <View
                              style={{
                                paddingHorizontal: 5,
                                paddingVertical: 1,
                                borderRadius: 4,
                                backgroundColor: ACCENT.amberSoft,
                              }}
                            >
                              <Text style={[{ fontSize: 9.5, fontWeight: "700", color: ACCENT.amber }, TABULAR_NUMS]}>
                                {isEn ? `re-read ×${f.reads}` : `重复读 ×${f.reads}`}
                              </Text>
                            </View>
                          ) : null}
                        </View>

                        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 0 }}>
                          {f.addedLines > 0 || f.removedLines > 0 ? (
                            <Text style={[{ fontSize: 10.5 }, TABULAR_NUMS]}>
                              <Text style={{ color: ACCENT.emerald }}>+{f.addedLines}</Text>
                              {" "}
                              <Text style={{ color: ACCENT.red }}>-{f.removedLines}</Text>
                            </Text>
                          ) : f.readLines > 0 ? (
                            <Text style={[{ fontSize: 10.5, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
                              {f.readLines} {isEn ? "L" : "行"}
                            </Text>
                          ) : null}
                          <Text
                            style={[
                              {
                                fontSize: 11.5,
                                fontWeight: "700",
                                color: f.duplicateRead ? ACCENT.teal : theme.colors.foreground,
                              },
                              TABULAR_NUMS,
                            ]}
                          >
                            {formatCompactTokens(f.tokens)}
                          </Text>
                        </View>
                      </View>
                    );
                  })
                )
              ) : activityTab === "tools" ? (
                (inspector?.tools.length ?? 0) === 0 ? (
                  <Text style={{ fontSize: 11.5, color: theme.colors.foregroundMuted, paddingVertical: 12 }}>
                    {isEn ? "No tool invocations recorded yet" : "暂未记录工具调用"}
                  </Text>
                ) : (
                  inspector!.tools.slice(0, 8).map((tool) => (
                    <View
                      key={tool.name}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                        paddingHorizontal: 9,
                        paddingVertical: 6.5,
                        borderRadius: 8,
                        backgroundColor: theme.colors.surface0,
                        borderWidth: 1,
                        borderColor: theme.colors.border,
                      }}
                    >
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 7, flex: 1, minWidth: 0 }}>
                        <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: ACCENT.teal }} />
                        <Text numberOfLines={1} style={{ fontSize: 11.5, fontWeight: "600", color: theme.colors.foreground }}>
                          {tool.name}
                        </Text>
                        <Text style={[{ fontSize: 10.5, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
                          ×{tool.calls}
                        </Text>
                        {tool.errors > 0 ? (
                          <TintedPill
                            label={`${tool.errors} ${isEn ? "err" : "失败"}`}
                            color={ACCENT.red}
                            backgroundColor={ACCENT.redSoft}
                            fontSize={9.5}
                          />
                        ) : null}
                      </View>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 9 }}>
                        {tool.totalMs > 0 ? (
                          <Text style={[{ fontSize: 10.5, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
                            {formatDurationMs(tool.totalMs)}
                          </Text>
                        ) : null}
                        <Text style={[{ fontSize: 11.5, fontWeight: "700", color: theme.colors.foreground }, TABULAR_NUMS]}>
                          {formatCompactTokens(tool.tokens)}
                        </Text>
                      </View>
                    </View>
                  ))
                )
              ) : activityTab === "commands" ? (
                (inspector?.commands.length ?? 0) === 0 ? (
                  <Text style={{ fontSize: 11.5, color: theme.colors.foregroundMuted, paddingVertical: 12 }}>
                    {isEn ? "No shell commands recorded yet" : "本会话暂未记录终端命令执行"}
                  </Text>
                ) : (
                  inspector!.commands.slice(0, 8).map((cmd) => (
                    <View
                      key={cmd.id}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                        paddingHorizontal: 9,
                        paddingVertical: 6.5,
                        borderRadius: 8,
                        backgroundColor: theme.colors.surface0,
                        borderWidth: 1,
                        borderColor: cmd.failed ? ACCENT.redBorder : theme.colors.border,
                      }}
                    >
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flex: 1, minWidth: 0 }}>
                        <View
                          style={{
                            paddingHorizontal: 5,
                            paddingVertical: 1.5,
                            borderRadius: 4,
                            backgroundColor: cmd.failed ? ACCENT.redSoft : ACCENT.amberSoft,
                          }}
                        >
                          <Text style={{ fontSize: 9.5, fontWeight: "700", color: cmd.failed ? ACCENT.red : ACCENT.amber }}>
                            {cmd.program}
                          </Text>
                        </View>
                        <Text numberOfLines={1} style={{ fontSize: 11, color: theme.colors.foreground, flex: 1 }}>
                          {cmd.command}
                        </Text>
                      </View>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 7, flexShrink: 0 }}>
                        <Text style={[{ fontSize: 11.5, fontWeight: "700", color: theme.colors.foreground }, TABULAR_NUMS]}>
                          {formatCompactTokens(cmd.tokens)}
                        </Text>
                        {cmd.byteOffset !== null && cmd.byteLength !== null ? (
                          <TactileButton
                            onPress={() =>
                              void openBytePreview({
                                id: cmd.id,
                                title: `${cmd.program} · ${cmd.command}`,
                                meta: `#${cmd.step} · ${formatCompactTokens(cmd.tokens)} toks`,
                                byteOffset: cmd.byteOffset,
                                byteLength: cmd.byteLength,
                              })
                            }
                            style={{
                              paddingHorizontal: 6,
                              paddingVertical: 2,
                              borderRadius: 5,
                              backgroundColor: ACCENT.blueSoft,
                            }}
                          >
                            <Text style={{ fontSize: 9.5, fontWeight: "600", color: ACCENT.blue }}>
                              {isEn ? "View" : "预览"}
                            </Text>
                          </TactileButton>
                        ) : null}
                      </View>
                    </View>
                  ))
                )
              ) : (inspector?.events.length ?? 0) === 0 ? (
                <Text style={{ fontSize: 11.5, color: theme.colors.foregroundMuted, paddingVertical: 12 }}>
                  {isEn ? "No context milestone events yet" : "暂未触发压缩、大块注入或缓存回落事件"}
                </Text>
              ) : (
                inspector!.events.slice(0, 8).map((ev) => {
                  const evColor =
                    ev.kind === "compaction"
                      ? ACCENT.amber
                      : ev.kind === "cache_drop"
                        ? ACCENT.red
                        : ev.kind === "config_load"
                          ? ACCENT.blue
                          : ACCENT.teal;
                  const evComp =
                    ev.compactionIndex !== null
                      ? (inspector!.compactions[ev.compactionIndex] ?? null)
                      : null;
                  return (
                    <Pressable
                      key={ev.id}
                      accessibilityRole={evComp ? "button" : undefined}
                      onPress={() => {
                        if (evComp) setSelectedCompaction(evComp);
                      }}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                        paddingHorizontal: 9,
                        paddingVertical: 6.5,
                        borderRadius: 8,
                        backgroundColor: theme.colors.surface0,
                        borderWidth: 1,
                        borderColor: evComp ? ACCENT.amberBorder : theme.colors.border,
                      }}
                    >
                      <View style={{ flex: 1, minWidth: 0, gap: 1.5 }}>
                        <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
                          <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: evColor }} />
                          <Text numberOfLines={1} style={{ fontSize: 11.5, fontWeight: "600", color: theme.colors.foreground }}>
                            {ev.label}
                          </Text>
                        </View>
                        <Text numberOfLines={1} style={{ fontSize: 10.5, color: theme.colors.foregroundMuted }}>
                          {ev.detail}
                        </Text>
                      </View>
                      <Text style={[{ fontSize: 10.5, fontWeight: "600", color: evColor }, TABULAR_NUMS]}>
                        {evComp ? (isEn ? "Compare →" : "看对比 →") : `#${ev.step}`}
                      </Text>
                    </Pressable>
                  );
                })
              )}

              {/* Bottom Quick Summary Strip */}
              {inspector ? (
                <View
                  style={{
                    marginTop: 4,
                    paddingTop: 8,
                    borderTopWidth: 1,
                    borderTopColor: theme.colors.border,
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    flexWrap: "wrap",
                    gap: 6,
                  }}
                >
                  <Text numberOfLines={1} style={[{ fontSize: 10.5, color: theme.colors.foregroundMuted, flexShrink: 1 }, TABULAR_NUMS]}>
                    {inspector.tools.length > 0
                      ? `${isEn ? "Top tools: " : "高频工具："}${inspector.tools
                          .slice(0, 3)
                          .map((tl) => `${tl.name} ×${tl.calls}`)
                          .join(" · ")}`
                      : `${t.contextAndTools}: ${formatCompactTokens(ctx?.toolsAndContextTokens ?? 0)}`}
                  </Text>
                  <Text style={[{ fontSize: 10.5, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
                    {isEn ? `Compacts ${compCount}` : `压缩 ${compCount}`} ·{" "}
                    {isEn ? `Events ${inspector.events.length}` : `事件 ${inspector.events.length}`}
                  </Text>
                </View>
              ) : null}
            </View>
          </View>
        </View>
      </View>
    </View>
  );
}

function KvLine({
  label,
  value,
  mutedColor,
  valueColor,
}: {
  label: string;
  value: string;
  mutedColor: string;
  valueColor: string;
}) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
      <Text style={{ fontSize: 11, color: mutedColor }}>{label}</Text>
      <Text style={[{ fontSize: 11, fontWeight: "600", color: valueColor }, TABULAR_NUMS]}>
        {value}
      </Text>
    </View>
  );
}

function CompactionCompareRow({
  label,
  total,
  split,
  accentColor,
  legendLabels,
  theme,
}: {
  label: string;
  total: number;
  split: { tool: number; assistant: number; user: number; overhead: number };
  accentColor?: string;
  legendLabels: StackedChartLegendLabels;
  theme: PluginTheme;
}) {
  const segments = useMemo(
    () => [
      { key: "tool", value: split.tool, color: ACCENT.teal },
      { key: "asst", value: split.assistant, color: ACCENT.blue },
      { key: "user", value: split.user, color: ACCENT.emerald },
      { key: "over", value: split.overhead, color: ACCENT.indigo },
    ],
    [split.tool, split.assistant, split.user, split.overhead],
  );
  return (
    <View style={{ gap: 3 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}>
        <Text style={{ fontSize: 10.5, fontWeight: "600", color: accentColor ?? theme.colors.foregroundMuted }}>
          {label} · {formatCompactTokens(total)}
        </Text>
        <Text style={[{ fontSize: 10, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
          {legendLabels.tool} {formatCompactTokens(split.tool)} · {legendLabels.assistant}{" "}
          {formatCompactTokens(split.assistant)} · {legendLabels.user}{" "}
          {formatCompactTokens(split.user)} · {legendLabels.overhead}{" "}
          {formatCompactTokens(split.overhead)}
        </Text>
      </View>
      <SegmentedBar
        height={4.5}
        trackColor={theme.colors.surface2}
        segments={segments}
      />
    </View>
  );
}
