import type { PluginComposerPillPopoverProps } from "@getpaseo/plugin/client";
import { useRpc } from "@getpaseo/plugin/client";
import { Icon, ScrollView } from "@getpaseo/plugin/client/ui";
import { useMemo, useState } from "react";
import { Text, View } from "react-native";
import { compactAgentRpc, type ContextTrendPoint, type SessionTelemetry } from "../shared/contracts.js";
import type { ContextViewMode, DashboardSettings } from "../shared/settings.js";
import { SegmentedBar, SegmentedControl } from "./charts.js";
import { StackedContextChart } from "./context-charts.js";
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
  useCenterToast,
  VIAL_PALETTES,
} from "./design.js";
import { formatCompactTokens, formatPct } from "./format.js";
import { CATEGORY_COLORS, getStrings } from "./i18n.js";
import { normalizeScaleCapacity, OpticalVial } from "./optical-vial.js";
import type { GlobalDashboardOpener } from "./speed-popover.js";
import { useAgentTelemetry, useDashboardPreferences } from "./use-telemetry.js";

export function ContextPopoverBody(props: {
  agentId: string;
  workspaceId: string;
  theme: PluginComposerPillPopoverProps["theme"];
  compact: boolean;
  close: () => void;
  openSettings: () => void;
  openGlobalDashboard: GlobalDashboardOpener;
  embedded?: boolean;
}) {
  const { data, loading, refresh } = useAgentTelemetry(props.agentId);
  const { values: prefs, update } = useDashboardPreferences();
  return (
    <ContextPopoverView
      {...props}
      data={data}
      loading={loading}
      refresh={refresh}
      prefs={prefs}
      update={update}
    />
  );
}

export function ContextPopoverView({
  agentId,
  workspaceId,
  theme,
  compact,
  close,
  openSettings,
  openGlobalDashboard,
  embedded = false,
  data,
  loading,
  refresh,
  prefs,
  update,
}: {
  agentId: string;
  workspaceId: string;
  theme: PluginComposerPillPopoverProps["theme"];
  compact: boolean;
  close: () => void;
  openSettings: () => void;
  openGlobalDashboard: GlobalDashboardOpener;
  embedded?: boolean;
  data: SessionTelemetry | null;
  loading: boolean;
  refresh: () => Promise<void>;
  prefs: DashboardSettings;
  update: (patch: Partial<DashboardSettings>) => Promise<void>;
}) {
  const compactRpc = useRpc(compactAgentRpc);
  const toast = useCenterToast(theme);
  const [compacting, setCompacting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [hoveredTrendPt, setHoveredTrendPt] = useState<ContextTrendPoint | null>(null);

  const t = getStrings(prefs.language);
  const ty = getTypeScale(prefs.fontDensity);
  const isEn = prefs.language === "en";
  const isTw = prefs.language === "zh-TW";

  const ctx = data?.context;
  const usedPct = ctx?.usedPct ?? 0;
  const usedTokens = ctx?.usedTokens ?? 0;
  const maxTokens = ctx?.maxTokens ?? 200_000;
  const remainingTokens = Math.max(0, maxTokens - usedTokens);
  const categories = ctx?.categories ?? [];
  const trend = ctx?.trend ?? [];
  const runway = ctx?.estimatedTurnsRemaining ?? null;
  const lastStepDelta = ctx?.lastStepDeltaTokens ?? 0;
  const health = contextHealthTone(usedPct);
  const hitTone = cacheHitTone(data?.tokens.cacheHitRatePct ?? null);
  const highUsage = usedPct >= 75;
  const criticalUsage = usedPct >= 80;

  const compactionIndices = useMemo(() => detectCompactionIndices(trend), [trend]);
  const recentlyCompacted = useMemo(() => isRecentlyCompacted(trend, usedPct), [trend, usedPct]);
  const vialTone = resolveVialTone(usedPct, recentlyCompacted);
  const vialPalette = VIAL_PALETTES[vialTone];
  const well = getInstrumentWellColors(theme, vialTone);
  const displayCap = formatCompactTokens(normalizeScaleCapacity(maxTokens));
  const safePopoverWidth = Math.min(358, ty.popoverWidth + 12);

  const lastTrendPt = hoveredTrendPt ?? (trend.length > 0 ? trend[trend.length - 1] : null);
  const cacheWord = isEn ? "Hit" : isTw ? "快取" : "缓存";
  const categorySegments = useMemo(
    () =>
      categories.map((cat) => ({
        key: cat.key,
        value: cat.tokens,
        color: CATEGORY_COLORS[cat.key],
      })),
    [categories],
  );
  const recentTrend = useMemo(() => trend.slice(-20), [trend]);

  const viewOptions: Array<{ value: ContextViewMode; label: string }> = [
    { value: "list", label: t.viewList },
    { value: "bar", label: t.viewBar },
  ];

  const handleCompact = async () => {
    if (compacting || !data?.canCompact) return;
    setCompacting(true);
    try {
      const res = await compactRpc({ agentId });
      if (res.ok) {
        toast.show(t.compactSent, { variant: "success" });
        close();
      } else {
        toast.error(res.error ?? "Compact failed");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Compact failed");
    } finally {
      setCompacting(false);
    }
  };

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

  const bodyGap = Math.max(7, ty.gap - 1);
  const pad = Math.max(10, ty.pad - 1);

  const headerRow = (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 5.5, flexShrink: 0 }}>
        <Icon name="Gauge" size={13.5} color={vialPalette.accent} />
        <Text style={{ fontSize: ty.section, fontWeight: "600", color: theme.colors.foreground }}>
          {t.contextWindowTitle}
        </Text>
      </View>
      {data?.provider ? (
        <ProviderDotLabel
          provider={data.provider}
          suffix={data.modelLabel}
          theme={theme}
          fontSize={ty.sub}
        />
      ) : null}
    </View>
  );

  const bodySections = (
    <>

      {/* V5 Hero Box: Left Recessed Optical Vial Well + Right Telemetry & Runway */}
      <View
        style={[
          getOpticalCardStyle(theme, {
            radius: 12,
            borderColor:
              vialTone === "crit"
                ? ACCENT.redBorder
                : vialTone === "warn"
                  ? ACCENT.amberBorder
                  : vialTone === "compacted"
                    ? ACCENT.emeraldBorder
                    : undefined,
          }),
          {
            flexDirection: "row",
            overflow: "hidden",
          },
        ]}
      >
        <View
          style={[
            {
              width: compact ? 98 : 104,
              backgroundColor: well.wellBg,
              borderRightWidth: 1,
              borderRightColor: well.wellBorder,
              paddingHorizontal: 6,
              paddingVertical: 7,
              alignItems: "center",
              justifyContent: "space-between",
              gap: 3,
              overflow: "hidden",
            },
            getOpticalWellStyle(theme),
          ]}
        >
          <View
            style={{
              width: "100%",
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              paddingHorizontal: 2,
            }}
          >
            <Text style={[{ fontSize: 9.5, fontWeight: "600", color: well.labelMuted }, TABULAR_NUMS]}>
              {displayCap}
            </Text>
            <Text style={[{ fontSize: 9.5, fontWeight: "700", color: well.pctAccent }, TABULAR_NUMS]}>
              {loading && !data ? "--" : `${usedPct.toFixed(1)}%`}
            </Text>
          </View>

          <OpticalVial
            usedPct={usedPct}
            maxTokens={maxTokens}
            theme={theme}
            size={compact ? "sm" : "md"}
            animate={prefs.vialAnimation}
            recentlyCompacted={recentlyCompacted}
            showTicks
          />
        </View>

        <View
          style={{
            flex: 1,
            minWidth: 0,
            paddingHorizontal: 10,
            paddingVertical: 8,
            justifyContent: "space-between",
            gap: 4.5,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 4 }}>
            <View style={{ flexDirection: "row", alignItems: "baseline", gap: 3.5 }}>
              <Text
                style={[
                  {
                    fontSize: ty.hero + 2,
                    fontWeight: "700",
                    letterSpacing: -0.7,
                    color:
                      vialTone === "compacted"
                        ? vialPalette.accent
                        : highUsage
                          ? health.fg
                          : theme.colors.foreground,
                  },
                  TABULAR_NUMS,
                ]}
              >
                {loading && !data ? "--" : `${Math.round(usedPct)}%`}
              </Text>
              <Text style={{ fontSize: ty.sub, fontWeight: "500", color: theme.colors.foregroundMuted }}>
                {t.used}
              </Text>
            </View>
            <TintedPill
              label={`${cacheWord} ${formatPct(data?.tokens.cacheHitRatePct ?? null)}`}
              color={hitTone.fg}
              backgroundColor={hitTone.bg}
              fontSize={9.5}
            />
          </View>

          <View style={{ gap: 2 }}>
            <Text
              numberOfLines={1}
              style={[{ fontSize: ty.body, fontWeight: "600", color: theme.colors.foreground }, TABULAR_NUMS]}
            >
              {formatCompactTokens(usedTokens)} / {displayCap} toks
            </Text>
            <Text
              numberOfLines={1}
              style={[
                { fontSize: ty.micro + 0.3, color: highUsage ? health.fg : theme.colors.foregroundMuted },
                TABULAR_NUMS,
              ]}
            >
              {isEn ? `${formatCompactTokens(remainingTokens)} left` : `剩余 ${formatCompactTokens(remainingTokens)}`}
              {runway !== null
                ? ` · ${isEn ? `~${runway} turns left` : isTw ? `預計續航 ~${runway} 輪` : `预计续航 ~${runway} 轮`}`
                : ""}
            </Text>
          </View>

          <SegmentedBar
            height={5.5}
            total={maxTokens}
            thresholdPct={80}
            trackColor={theme.colors.surface2}
            segments={categorySegments}
          />

          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 4 }}>
            <Text
              numberOfLines={1}
              style={[{ fontSize: ty.micro + 0.3, color: theme.colors.foregroundMuted, flexShrink: 1 }, TABULAR_NUMS]}
            >
              {t.turnsSteps(ctx?.turns ?? 0, ctx?.steps ?? 0)}
              {compactionIndices.length > 0 ? ` · ${t.compactedCount(compactionIndices.length)}` : ""}
            </Text>
            {!criticalUsage && data?.canCompact ? (
              <TactileButton
                onPress={() => void handleCompact()}
                disabled={compacting}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 3,
                  paddingHorizontal: 6.5,
                  paddingVertical: 2.5,
                  borderRadius: 6,
                  backgroundColor: highUsage ? health.bg : theme.colors.surface2,
                  borderWidth: highUsage ? 1 : 0,
                  borderColor: health.border,
                }}
              >
                <Icon name="Minimize2" size={10} color={highUsage ? health.fg : theme.colors.foreground} />
                <Text
                  style={{
                    fontSize: ty.micro + 0.3,
                    fontWeight: highUsage ? "600" : "500",
                    color: highUsage ? health.fg : theme.colors.foreground,
                  }}
                >
                  {compacting ? t.compacting : t.compact}
                </Text>
              </TactileButton>
            ) : null}
          </View>
        </View>
      </View>

      {/* High-Usage Alert Banner (>=80%) */}
      {criticalUsage && data?.canCompact ? (
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
            paddingHorizontal: 10,
            paddingVertical: 6.5,
            borderRadius: 9,
            backgroundColor: health.bg,
            borderWidth: 1,
            borderColor: health.border,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 5, flex: 1, minWidth: 0 }}>
            <Icon name="AlertTriangle" size={12.5} color={health.fg} />
            <Text
              numberOfLines={1}
              style={[{ fontSize: ty.sub, fontWeight: "600", color: health.fg, flex: 1 }, TABULAR_NUMS]}
            >
              {t.highContextBanner(Math.round(usedPct), formatCompactTokens(remainingTokens))}
            </Text>
          </View>
          <TactileButton
            onPress={() => void handleCompact()}
            disabled={compacting}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 3.5,
              paddingHorizontal: 8.5,
              paddingVertical: 4,
              borderRadius: 6.5,
              backgroundColor: health.fg,
            }}
          >
            <Icon name="Minimize2" size={10.5} color="#FFFFFF" />
            <Text style={{ fontSize: ty.sub, fontWeight: "700", color: "#FFFFFF" }}>
              {compacting ? t.compacting : t.oneClickCompact}
            </Text>
          </TactileButton>
        </View>
      ) : null}

      {/* V5 Semantic Composition Card (Breaks Open the 90% Messages Black Box!) */}
      <View
        style={[
          getOpticalCardStyle(theme, { radius: 11 }),
          {
            paddingHorizontal: ty.cardPad,
            paddingVertical: Math.max(7, ty.cardPad - 1.5),
            gap: 5.5,
          },
        ]}
      >
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
          <View style={{ flexDirection: "row", alignItems: "baseline", gap: 5, flexShrink: 1, minWidth: 0 }}>
            <Text style={{ fontSize: ty.body, fontWeight: "600", color: theme.colors.foreground }}>
              {isEn ? "Semantic breakdown" : isTw ? "語義構成" : "语义构成"}
            </Text>
            {lastStepDelta !== 0 ? (
              <Text
                numberOfLines={1}
                style={[
                  {
                    fontSize: ty.micro + 0.3,
                    fontWeight: "600",
                    color: lastStepDelta < 0 ? ACCENT.emerald : ACCENT.teal,
                  },
                  TABULAR_NUMS,
                ]}
              >
                {isEn ? "step" : "本步"} {lastStepDelta > 0 ? "+" : ""}
                {formatCompactTokens(lastStepDelta)}
              </Text>
            ) : null}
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
          <Text style={{ fontSize: ty.sub, color: theme.colors.foregroundMuted, paddingVertical: 4 }}>
            {t.noDataYet}
          </Text>
        ) : prefs.contextViewMode === "list" ? (
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              justifyContent: "space-between",
              rowGap: 4,
            }}
          >
            {categories.slice(0, 6).map((cat) => (
              <View
                key={cat.key}
                style={{
                  width: "47.5%",
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 4,
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 5, flex: 1, minWidth: 0 }}>
                  <View
                    style={{
                      width: 5.5,
                      height: 5.5,
                      borderRadius: 3,
                      backgroundColor: CATEGORY_COLORS[cat.key],
                    }}
                  />
                  <Text
                    numberOfLines={1}
                    style={{ fontSize: ty.sub + 0.1, color: theme.colors.foregroundMuted, flexShrink: 1 }}
                  >
                    {t.categories[cat.key]}
                  </Text>
                </View>
                <Text
                  numberOfLines={1}
                  style={[
                    {
                      fontSize: ty.sub + 0.1,
                      fontWeight: "600",
                      color: cat.key === "tool_io" ? ACCENT.teal : theme.colors.foreground,
                    },
                    TABULAR_NUMS,
                  ]}
                >
                  {cat.pct < 1 ? "<1%" : `${cat.pct.toFixed(1).replace(/\.0$/, "")}%`}
                </Text>
              </View>
            ))}
          </View>
        ) : (
          <View style={{ gap: 4.5 }}>
            {categories.slice(0, 6).map((cat) => {
              const fillPct = Math.max(3, Math.min(100, Math.round(cat.pct)));
              return (
                <View key={cat.key} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 5, width: 84 }}>
                    <View
                      style={{
                        width: 5.5,
                        height: 5.5,
                        borderRadius: 3,
                        backgroundColor: CATEGORY_COLORS[cat.key],
                      }}
                    />
                    <Text numberOfLines={1} style={{ fontSize: ty.sub, color: theme.colors.foregroundMuted, flexShrink: 1 }}>
                      {t.categories[cat.key]}
                    </Text>
                  </View>
                  <View
                    style={{
                      flex: 1,
                      height: 4.5,
                      borderRadius: 2.25,
                      backgroundColor: theme.colors.surface2,
                      overflow: "hidden",
                    }}
                  >
                    <View
                      style={{
                        width: `${fillPct}%`,
                        height: "100%",
                        borderRadius: 2.25,
                        backgroundColor: CATEGORY_COLORS[cat.key],
                      }}
                    />
                  </View>
                  <Text
                    numberOfLines={1}
                    style={[
                      { width: 38, fontSize: ty.sub, fontWeight: "600", color: theme.colors.foreground, textAlign: "right" },
                      TABULAR_NUMS,
                    ]}
                  >
                    {cat.pct < 1 ? "<1%" : `${cat.pct.toFixed(1).replace(/\.0$/, "")}%`}
                  </Text>
                </View>
              );
            })}
          </View>
        )}
      </View>

      {/* Stacked Mini Trend (Unambiguous Cache Hit Label!) */}
      <View style={{ gap: 3.5 }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
          <View style={{ flexDirection: "row", alignItems: "baseline", gap: 5, flexShrink: 1 }}>
            <Text style={{ fontSize: ty.body, fontWeight: "600", color: theme.colors.foreground }}>
              {isEn ? "Stacked trend" : isTw ? "堆疊趨勢" : "堆叠趋势"}
            </Text>
            <Text style={[{ fontSize: ty.micro + 0.3, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
              {t.requestsCount(ctx?.requests ?? 0)}
            </Text>
          </View>
          {lastTrendPt ? (
            <Text style={[{ fontSize: ty.micro + 0.5, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
              #{lastTrendPt.step} · {formatCompactTokens(lastTrendPt.totalTokens)}
              {lastTrendPt.cacheHitPct !== null
                ? ` · ${cacheWord} ${formatPct(lastTrendPt.cacheHitPct, 0)}`
                : ""}
            </Text>
          ) : null}
        </View>
        <StackedContextChart
          trend={recentTrend}
          height={28}
          compact
          cacheLabel={cacheWord}
          onHoverPoint={setHoveredTrendPt}
          theme={theme}
        />
      </View>
    </>
  );

  const footerRow = (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 6,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
        <TactileButton
          onPress={() => {
            close();
            openSettings();
          }}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 3.5,
            paddingHorizontal: 7.5,
            paddingVertical: 4,
            borderRadius: 6.5,
            backgroundColor: theme.colors.surface2,
          }}
        >
          <Icon name="Settings" size={11} color={theme.colors.foregroundMuted} />
          <Text style={{ fontSize: ty.sub, fontWeight: "500", color: theme.colors.foreground }}>
            {t.settingsLabel}
          </Text>
        </TactileButton>
        <TactileButton
          onPress={() => void handleRefresh()}
          disabled={refreshing}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 3.5,
            paddingHorizontal: 7.5,
            paddingVertical: 4,
            borderRadius: 6.5,
            backgroundColor: theme.colors.surface2,
          }}
        >
          <Icon name="RefreshCw" size={11} color={theme.colors.foreground} />
          <Text style={{ fontSize: ty.sub, fontWeight: "500", color: theme.colors.foreground }}>
            {t.refresh}
          </Text>
        </TactileButton>
      </View>

      <TactileButton
        onPress={() => {
          close();
          openGlobalDashboard(workspaceId, agentId, "current");
        }}
        style={{
          paddingHorizontal: 8.5,
          paddingVertical: 4.5,
          borderRadius: 6.5,
          backgroundColor: ACCENT.blueSoft,
        }}
      >
        <Text style={{ fontSize: ty.sub, fontWeight: "600", color: ACCENT.blue }}>
          {isEn ? "Context browser →" : isTw ? "開啟上下文瀏覽器 →" : "打开上下文浏览器 →"}
        </Text>
      </TactileButton>
    </View>
  );

  if (embedded) {
    return (
      <View style={{ gap: bodyGap }}>
        {bodySections}
        <View style={{ paddingTop: 7, borderTopWidth: 1, borderTopColor: theme.colors.border }}>
          {footerRow}
        </View>
      </View>
    );
  }

  return (
    <View
      style={{
        width: compact ? "100%" : safePopoverWidth,
        maxWidth: "100%",
        ...(compact
          ? { flex: 1, minHeight: 0 }
          : { maxHeight: 438, overflow: "hidden" as const }),
        backgroundColor: theme.colors.surface0,
      }}
    >
      <View
        style={{
          flexShrink: 0,
          paddingHorizontal: pad,
          paddingTop: pad,
          paddingBottom: Math.max(6, bodyGap - 0.5),
        }}
      >
        {headerRow}
      </View>
      <ScrollView
        style={{ flexShrink: 1, minHeight: 0 }}
        contentContainerStyle={{
          paddingHorizontal: pad,
          paddingBottom: Math.max(8, bodyGap),
          gap: bodyGap,
        }}
      >
        {bodySections}
      </ScrollView>
      <View
        style={{
          flexShrink: 0,
          paddingHorizontal: pad,
          paddingTop: 7.5,
          paddingBottom: pad,
          borderTopWidth: 1,
          borderTopColor: theme.colors.border,
          backgroundColor: theme.colors.surface0,
        }}
      >
        {footerRow}
      </View>
    </View>
  );
}

export function createContextPopover(
  openSettings: () => void,
  openGlobalDashboard: GlobalDashboardOpener,
) {
  return function ContextPopover(props: PluginComposerPillPopoverProps) {
    return (
      <ContextPopoverBody
        agentId={props.agentId}
        workspaceId={props.workspaceId}
        theme={props.theme}
        compact={props.layout.compact}
        close={props.close}
        openSettings={openSettings}
        openGlobalDashboard={openGlobalDashboard}
      />
    );
  };
}
