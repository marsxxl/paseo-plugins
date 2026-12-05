import type { PluginTheme } from "@getpaseo/plugin";
import type { PluginAgentPanelProps } from "@getpaseo/plugin/client";
import { useRpc } from "@getpaseo/plugin/client";
import { Icon, ScrollView, useToast } from "@getpaseo/plugin/client/ui";
import { useMemo, useState } from "react";
import { Text, View } from "react-native";
import { compactAgentRpc, isAntigravityProvider } from "../shared/contracts.js";
import type { ContextViewMode, DashboardLanguage, TrendMode } from "../shared/settings.js";
import { SegmentedBar, SegmentedControl, TrendSparkline } from "./charts.js";
import {
  ACCENT,
  cacheHitTone,
  contextHealthTone,
  detectCompactionIndices,
  getInstrumentWellColors,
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
} from "./format.js";
import { CATEGORY_COLORS, getStrings } from "./i18n.js";
import { SPEED_ICON } from "./icons.js";
import { normalizeScaleCapacity, OpticalVial } from "./optical-vial.js";
import { useAgentTelemetry, useDashboardPreferences } from "./use-telemetry.js";

export function SessionDashboardContent({
  agentId,
  theme,
  compact,
  showHeader = true,
  onOpenGlobal,
}: {
  agentId: string;
  theme: PluginTheme;
  compact: boolean;
  showHeader?: boolean;
  onOpenGlobal?: () => void;
}) {
  const { data, loading, refresh } = useAgentTelemetry(agentId);
  const { values: prefs, update } = useDashboardPreferences();
  const compactRpc = useRpc(compactAgentRpc);
  const toast = useToast();
  const [refreshing, setRefreshing] = useState(false);
  const [compacting, setCompacting] = useState(false);

  const t = getStrings(prefs.language);
  const ty = getTypeScale(prefs.fontDensity);
  const ctx = data?.context;
  const tok = data?.tokens;
  const sp = data?.speed;
  const quota = data?.quota;
  const heroSpeed = sp?.liveTokPerSec ?? sp?.lastTurnTokPerSec ?? sp?.avgTokPerSec ?? null;
  const categories = ctx?.categories ?? [];
  const trend = ctx?.trend ?? [];
  const usedPct = ctx?.usedPct ?? 0;
  const usedTokens = ctx?.usedTokens ?? 0;
  const maxTokens = ctx?.maxTokens ?? 200_000;
  const remainingTokens = Math.max(0, maxTokens - usedTokens);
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

  const viewOptions: Array<{ value: ContextViewMode; label: string }> = [
    { value: "list", label: t.viewList },
    { value: "bar", label: t.viewBar },
  ];
  const trendOptions: Array<{ value: TrendMode; label: string }> = [
    { value: "total", label: t.trendTotal },
    { value: "delta", label: t.trendDelta },
  ];
  const langOptions: Array<{ value: DashboardLanguage; label: string }> = [
    { value: "en", label: "EN" },
    { value: "zh-CN", label: "简" },
    { value: "zh-TW", label: "繁" },
  ];

  const trendValues = useMemo(
    () =>
      trend.map((pt) =>
        prefs.trendMode === "delta" ? Math.max(0, pt.deltaTokens) : pt.totalTokens,
      ),
    [trend, prefs.trendMode],
  );

  const categorySegments = useMemo(
    () =>
      categories.map((cat) => ({
        key: cat.key,
        value: cat.tokens,
        color: CATEGORY_COLORS[cat.key],
      })),
    [categories],
  );

  const handleRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Refresh failed");
    } finally {
      setRefreshing(false);
    }
  };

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

  const quotaReset = formatCountdown(quota?.fiveHourResetsAt ?? null);
  const isAntigravity = isAntigravityProvider(data?.provider);

  return (
    <View style={{ gap: 15 }}>
      {/* Optional Standalone Panel Top Bar (shown only inside Agent Panel, hidden in GlobalDashboard Tab 1) */}
      {showHeader ? (
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 10,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Icon icon={SPEED_ICON} size={15} color={ACCENT.blue} />
            <Text style={{ fontSize: ty.pageTitle, fontWeight: "700", color: theme.colors.foreground }}>
              {t.sidebarTitle}
            </Text>
          </View>

          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            {onOpenGlobal ? (
              <TactileButton
                onPress={onOpenGlobal}
                style={{
                  paddingHorizontal: 10,
                  paddingVertical: 5,
                  borderRadius: 7.5,
                  backgroundColor: ACCENT.blueSoft,
                }}
              >
                <Text style={{ fontSize: 12, fontWeight: "600", color: ACCENT.blue }}>
                  {t.viewDashboard}
                </Text>
              </TactileButton>
            ) : null}
            <SegmentedControl
              options={langOptions}
              value={prefs.language}
              onChange={(next) => void update({ language: next })}
              theme={theme}
              compact
            />
            <TactileButton
              onPress={() => void handleRefresh()}
              disabled={refreshing}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 5,
                paddingHorizontal: 10,
                paddingVertical: 5,
                borderRadius: 8,
                backgroundColor: theme.colors.surface1,
                borderWidth: 1,
                borderColor: theme.colors.border,
              }}
            >
              <Icon name="RefreshCw" size={12.5} color={theme.colors.foregroundMuted} />
              <Text style={{ fontSize: 12, fontWeight: "500", color: theme.colors.foreground }}>
                {t.refresh}
              </Text>
            </TactileButton>
          </View>
        </View>
      ) : null}

      {/* 1. V3 Frameless Editorial Session Hero (Identical grammar to Global Insights Tab!) */}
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
          {/* Eyebrow: Provider dot + model + data source */}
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

          {/* Giant Token-First Hero + Emerald Savings + Context Status Pill */}
          <View style={{ flexDirection: "row", alignItems: "baseline", flexWrap: "wrap", gap: 10 }}>
            <View style={{ flexDirection: "row", alignItems: "baseline", gap: 5 }}>
              <Text
                style={[
                  {
                    fontSize: compact ? 30 : 38,
                    fontWeight: "700",
                    letterSpacing: -1.3,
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
          </View>

          {/* Clean Inline Sub-Metrics */}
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

        {/* Quick /compact CTA right-aligned with Hero */}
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

      {/* 2. Unified 4-Column Hairline Overview Strip (Matches Global Insights 5-Col Card!) */}
      <View
        style={{
          borderRadius: 13,
          backgroundColor: theme.colors.surface1,
          borderWidth: 1,
          borderColor: theme.colors.border,
          flexDirection: compact ? "column" : "row",
          paddingVertical: compact ? 8 : 13,
        }}
      >
        {/* Col 1: Speed */}
        <View
          style={{
            flex: 1,
            paddingHorizontal: 16,
            paddingVertical: compact ? 7 : 0,
            borderRightWidth: compact ? 0 : 1,
            borderBottomWidth: compact ? 1 : 0,
            borderColor: theme.colors.border,
            gap: 4,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <Text style={{ fontSize: ty.sub, color: theme.colors.foregroundMuted }}>{t.speedTitle}</Text>
            <Text style={{ fontSize: ty.micro + 0.5, color: theme.colors.foregroundMuted }}>tok/s</Text>
          </View>
          <Text
            style={[
              {
                fontSize: ty.kpi + 1.5,
                fontWeight: "700",
                letterSpacing: -0.4,
                color: sp?.isStreaming ? ACCENT.emerald : theme.colors.foreground,
              },
              TABULAR_NUMS,
            ]}
          >
            {loading && !data ? "--" : formatSpeed(heroSpeed)}
          </Text>
          <Text numberOfLines={1} style={[{ fontSize: ty.sub, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
            {sp?.p50TtftMs !== null && sp?.p50TtftMs !== undefined
              ? `${t.colTtftP50} ${formatDurationMs(sp.p50TtftMs)} · ${t.peakDecode} ${formatSpeed(sp.peakTokPerSec)}`
              : sp?.peakTokPerSec
                ? `${t.sessionDecode} ${formatSpeed(sp.avgTokPerSec)} · ${t.peakDecode} ${formatSpeed(sp.peakTokPerSec)}`
                : t.turnsSteps(ctx?.turns ?? 0, ctx?.steps ?? 0)}
          </Text>
        </View>

        {/* Col 2: Cache Hit Rate + Sleek Bar */}
        <View
          style={{
            flex: 1,
            paddingHorizontal: 16,
            paddingVertical: compact ? 7 : 0,
            borderRightWidth: compact ? 0 : 1,
            borderBottomWidth: compact ? 1 : 0,
            borderColor: theme.colors.border,
            gap: 5,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <Text style={{ fontSize: ty.sub, color: theme.colors.foregroundMuted }}>{t.cacheHitRate}</Text>
            {hitQualityLabel ? (
              <Text style={{ fontSize: ty.micro + 0.5, fontWeight: "600", color: hitTone.fg }}>
                {hitQualityLabel}
              </Text>
            ) : null}
          </View>
          <Text
            style={[
              { fontSize: ty.kpi + 1.5, fontWeight: "700", letterSpacing: -0.4, color: hitTone.fg },
              TABULAR_NUMS,
            ]}
          >
            {formatPct(hitRate)}
          </Text>
          <View
            style={{
              height: 3.5,
              borderRadius: 2,
              backgroundColor: theme.colors.surface2,
              overflow: "hidden",
              marginTop: 2,
            }}
          >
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

        {/* Col 3: Quota (Claude / Codex active; Antigravity disabled) */}
        <View
          style={{
            flex: 1,
            paddingHorizontal: 16,
            paddingVertical: compact ? 7 : 0,
            borderRightWidth: compact ? 0 : 1,
            borderBottomWidth: compact ? 1 : 0,
            borderColor: theme.colors.border,
            gap: 4,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <Text style={{ fontSize: ty.sub, color: theme.colors.foregroundMuted }}>{t.quotaTitle}</Text>
            <Text style={{ fontSize: ty.micro + 0.5, color: theme.colors.foregroundMuted }}>5h</Text>
          </View>
          <Text
            style={[
              {
                fontSize: ty.kpi + 1.5,
                fontWeight: "700",
                letterSpacing: -0.4,
                color: quota?.available ? theme.colors.foreground : theme.colors.foregroundMuted,
              },
              TABULAR_NUMS,
            ]}
          >
            {quota?.available ? formatPct(quota.fiveHourRemainingPct, 0) : "--"}
          </Text>
          <Text numberOfLines={1} style={[{ fontSize: ty.sub, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
            {quota?.available
              ? `${quota.weeklyRemainingPct !== null ? `${prefs.language === "en" ? "wk" : "周"} ${Math.round(quota.weeklyRemainingPct)}%` : ""}${quotaReset ? ` · ${quotaReset}` : ""}`
              : isAntigravity
                ? t.quotaDisabledAgy
                : quota?.providerLabel ?? "--"}
          </Text>
        </View>

        {/* Col 4: Context Occupancy */}
        <View
          style={{
            flex: 1,
            paddingHorizontal: 16,
            paddingVertical: compact ? 7 : 0,
            gap: 4,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <Text style={{ fontSize: ty.sub, color: theme.colors.foregroundMuted }}>{t.contextOccupancy}</Text>
            <Text style={[{ fontSize: ty.micro + 0.5, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
              {t.vialLimitLabel(displayCap)}
            </Text>
          </View>
          <Text
            style={[
              {
                fontSize: ty.kpi + 1.5,
                fontWeight: "700",
                letterSpacing: -0.4,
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

      {/* 3. Theme-Native Optical Shallow-Water Vial Context Audit Card */}
      <View
        style={{
          borderRadius: 14,
          backgroundColor: theme.colors.surface1,
          borderWidth: 1,
          borderColor:
            vialTone === "crit"
              ? ACCENT.redBorder
              : vialTone === "warn"
                ? ACCENT.amberBorder
                : vialTone === "compacted"
                  ? ACCENT.emeraldBorder
                  : theme.colors.border,
          overflow: "hidden",
        }}
      >
        {/* Card Header */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 8,
            paddingHorizontal: 16,
            paddingVertical: 12,
            borderBottomWidth: 1,
            borderBottomColor: theme.colors.border,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
            <Icon name="Gauge" size={14.5} color={vialPalette.accent} />
            <Text style={{ fontSize: 13.5, fontWeight: "600", color: theme.colors.foreground }}>
              {t.contextWindowTitle} · {displayCap} {t.vialTitleSuffix}
            </Text>
          </View>
          <Text style={{ fontSize: ty.sub, color: theme.colors.foregroundMuted }}>
            {ctx?.precisionMode === "host_log" ? t.precisionHost : t.precisionEstimated}
          </Text>
        </View>

        {/* Split Body: Left Warm-Stone / Smoked-Dark Optical Well + Right 8-Category & Trend */}
        <View style={{ flexDirection: compact ? "column" : "row" }}>
          {/* Left Optical Vial Well (Theme-Native: Warm Stone in Light, Smoked Obsidian in Dark) */}
          <View
            style={{
              width: compact ? "100%" : 220,
              padding: 16,
              backgroundColor: well.wellBg,
              borderRightWidth: compact ? 0 : 1,
              borderBottomWidth: compact ? 1 : 0,
              borderColor: well.wellBorder,
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              overflow: "hidden",
            }}
          >
            <View
              style={{
                width: "100%",
                flexDirection: "row",
                alignItems: "baseline",
                justifyContent: "space-between",
              }}
            >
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
                paddingTop: 10,
                gap: 5,
              }}
            >
              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <Text style={{ fontSize: 11.5, color: well.labelMuted }}>{t.vialUsedCap}</Text>
                <Text style={[{ fontSize: 11.5, fontWeight: "600", color: theme.colors.foreground }, TABULAR_NUMS]}>
                  {formatCompactTokens(usedTokens)} toks
                </Text>
              </View>
              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <Text style={{ fontSize: 11.5, color: well.labelMuted }}>{t.vialFreeCap}</Text>
                <Text
                  style={[
                    {
                      fontSize: 11.5,
                      fontWeight: "600",
                      color: usedPct >= 75 ? health.fg : ACCENT.emerald,
                    },
                    TABULAR_NUMS,
                  ]}
                >
                  {formatCompactTokens(remainingTokens)}
                </Text>
              </View>
              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <Text style={{ fontSize: 11.5, color: well.labelMuted }}>{t.vialCompactHistory}</Text>
                <Text style={[{ fontSize: 11.5, fontWeight: "600", color: theme.colors.foreground }, TABULAR_NUMS]}>
                  {compactionIndices.length}
                </Text>
              </View>
            </View>
          </View>

          {/* Right Stage: Restrained Blue-Slate Capacity Bar + 8-Category Breakdown + Trend */}
          <View style={{ flex: 1, padding: 16, gap: 13 }}>
            <SegmentedBar
              height={7}
              total={maxTokens}
              thresholdPct={80}
              trackColor={theme.colors.surface2}
              segments={categorySegments}
            />

            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}>
                <Text style={{ fontSize: 13, fontWeight: "600", color: theme.colors.foreground }}>
                  {t.contextComposition}
                </Text>
                <Text style={{ fontSize: 11.5, color: theme.colors.foregroundMuted }}>
                  {ctx?.precisionMode === "host_log" ? t.precisionHost : t.precisionEstimated}
                </Text>
              </View>
              <SegmentedControl
                options={viewOptions}
                value={prefs.contextViewMode}
                onChange={(next) => void update({ contextViewMode: next })}
                theme={theme}
                compact
              />
            </View>

            {categories.length === 0 ? (
              <Text style={{ fontSize: 12.5, color: theme.colors.foregroundMuted }}>{t.noDataYet}</Text>
            ) : prefs.contextViewMode === "bar" ? (
              <View style={{ gap: 10 }}>
                <SegmentedBar
                  height={11}
                  trackColor={theme.colors.surface2}
                  segments={categorySegments}
                />
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
                  {categories.map((cat) => (
                    <View key={cat.key} style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                      <View
                        style={{
                          width: 7,
                          height: 7,
                          borderRadius: 3.5,
                          backgroundColor: CATEGORY_COLORS[cat.key],
                        }}
                      />
                      <Text style={[{ fontSize: 12, color: theme.colors.foreground }, TABULAR_NUMS]}>
                        {t.categories[cat.key]} {cat.pct < 1 ? "<1%" : `${Math.round(cat.pct)}%`}
                      </Text>
                    </View>
                  ))}
                </View>
              </View>
            ) : (
              <View
                style={{
                  flexDirection: "row",
                  flexWrap: "wrap",
                  justifyContent: "space-between",
                  rowGap: 9.5,
                }}
              >
                {categories.map((cat) => {
                  const fillPct = Math.max(2, Math.min(100, Math.round(cat.pct)));
                  return (
                    <View key={cat.key} style={{ width: compact ? "100%" : "47.5%", gap: 3.5 }}>
                      <View
                        style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}
                      >
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 6.5, flex: 1 }}>
                          <View
                            style={{
                              width: 6.5,
                              height: 6.5,
                              borderRadius: 3.25,
                              backgroundColor: CATEGORY_COLORS[cat.key],
                            }}
                          />
                          <Text numberOfLines={1} style={{ fontSize: 12, color: theme.colors.foreground }}>
                            {t.categories[cat.key]}
                          </Text>
                        </View>
                        <View style={{ flexDirection: "row", alignItems: "baseline", gap: 7 }}>
                          <Text style={[{ fontSize: 11.5, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
                            {formatCompactTokens(cat.tokens)}
                          </Text>
                          <Text
                            numberOfLines={1}
                            style={[
                              {
                                fontSize: 12,
                                fontWeight: "600",
                                color: theme.colors.foreground,
                                minWidth: 42,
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
                            backgroundColor: CATEGORY_COLORS[cat.key],
                          }}
                        />
                      </View>
                    </View>
                  );
                })}
              </View>
            )}

            {/* Rules & Skills Highlight */}
            {ctx && ctx.rulesAndSkillsTokens > 0 ? (
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  paddingHorizontal: 12,
                  paddingVertical: 7.5,
                  borderRadius: 8.5,
                  backgroundColor: theme.colors.surface0,
                  borderWidth: 1,
                  borderColor: theme.colors.border,
                }}
              >
                <Text style={{ fontSize: 12, fontWeight: "500", color: theme.colors.foreground }}>
                  {t.rulesAndSkills}
                </Text>
                <Text style={[{ fontSize: 12, fontWeight: "600", color: ACCENT.blue }, TABULAR_NUMS]}>
                  {formatCompactTokens(ctx.rulesAndSkillsTokens)} toks
                </Text>
              </View>
            ) : null}

            <View style={{ height: 1, backgroundColor: theme.colors.border }} />

            {/* Responsive Auto-Fit Context Trend with /compact Dashed Markers */}
            <View style={{ gap: 7 }}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}>
                <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
                  <Text style={{ fontSize: 12.5, fontWeight: "600", color: theme.colors.foreground }}>
                    {t.contextTrend}
                  </Text>
                  <Text style={[{ fontSize: 11.5, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
                    {t.requestsCount(ctx?.requests ?? 0)}
                    {compactionIndices.length > 0 ? ` · ${t.trendCompactHint}` : ""}
                  </Text>
                </View>
                <SegmentedControl
                  options={trendOptions}
                  value={prefs.trendMode}
                  onChange={(next) => void update({ trendMode: next })}
                  theme={theme}
                  compact
                />
              </View>
              <TrendSparkline
                values={trendValues}
                pointsData={trend}
                mode={prefs.trendMode}
                height={62}
                lineColor={vialPalette.accent}
                compactionIndices={compactionIndices}
                showCompactBadges
                theme={theme}
              />
            </View>

            <View style={{ height: 1, backgroundColor: theme.colors.border }} />

            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <Text style={{ fontSize: 12, color: theme.colors.foregroundMuted }}>{t.contextAndTools}</Text>
              <Text style={[{ fontSize: 12.5, fontWeight: "600", color: theme.colors.foreground }, TABULAR_NUMS]}>
                {formatCompactTokens(ctx?.toolsAndContextTokens ?? 0)} toks
              </Text>
            </View>
          </View>
        </View>
      </View>
    </View>
  );
}

export function createSessionDashboardPanel(onOpenGlobal: (agentId: string) => void) {
  return function SessionDashboardPanel({ theme, layout, params }: PluginAgentPanelProps) {
    return (
      <ScrollView
        style={{ flex: 1, backgroundColor: theme.colors.surface0 }}
        contentContainerStyle={{
          padding: layout.compact ? 14 : 20,
          maxWidth: 880,
          width: "100%",
          alignSelf: "center",
        }}
      >
        <SessionDashboardContent
          agentId={params.agentId}
          theme={theme}
          compact={layout.compact}
          showHeader
          onOpenGlobal={() => onOpenGlobal(params.agentId)}
        />
      </ScrollView>
    );
  };
}
