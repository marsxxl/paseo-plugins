import type { PluginTheme } from "@getpaseo/plugin";
import {
  useAgent,
  useAgents,
  type AgentRef,
  type PluginScreenProps,
} from "@getpaseo/plugin/client";
import { Icon, ScrollView, TextInput } from "@getpaseo/plugin/client/ui";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing, Platform, Pressable, Text, View } from "react-native";
import type {
  DailyBucket,
  ModelUsageRow,
  ProviderFilter,
  ReceiptPeriod,
  SessionSortKey,
  SessionSummaryRow,
  TimeRange,
  TrackedProvider,
} from "../shared/contracts.js";
import type { DashboardLanguage, DisplayCurrency } from "../shared/settings.js";
import { CurrentSessionV4 } from "./current-session-v4.js";
import {
  ActivityHeatmap,
  DailyBarChart,
  MiniWeekdayBars,
  SegmentedBar,
  SegmentedControl,
  WeekdayDistributionChart,
  type HeatmapMetricMode,
  type TrendMetricMode,
} from "./charts.js";
import {
  ACCENT,
  cacheHitTone,
  getOpticalCardStyle,
  getStickyToolbarStyle,
  getTypeScale,
  isDarkTheme,
  OdometerText,
  providerAccent,
  ProviderPill,
  TABULAR_NUMS,
  TactileButton,
  TintedPill,
  VendorBadge,
  webStyle,
  type TypeScale,
} from "./design.js";
import {
  formatActiveDuration,
  formatCompactTokens,
  formatDurationMs,
  formatExactTokens,
  formatMoney,
  formatPct,
  formatShortTimestamp,
  formatSpeed,
} from "./format.js";
import { getStrings, PROVIDER_COLORS, type Strings } from "./i18n.js";
import { ReceiptShareStudio } from "./receipt-share-view.js";
import { useDashboardPreferences, useGlobalInsights } from "./use-telemetry.js";
import { subscribeWebDrawerKeys } from "./web.js";

type DashboardTab = "current" | "global" | "activity" | "models";
type ModelSortKey = "speed" | "tokens" | "price";

function parseInitialTab(params: Record<string, string>): DashboardTab {
  if (
    params.tab === "current" ||
    params.tab === "global" ||
    params.tab === "activity" ||
    params.tab === "models"
  ) {
    return params.tab;
  }
  return params.agentId ? "current" : "global";
}

function formatDateLabel(dateKey: string, weekdayFull: Strings["weekdayFullMonSun"]): string {
  const parts = dateKey.split("-").map(Number);
  if (parts.length !== 3) return dateKey;
  const d = new Date(parts[0]!, (parts[1]! || 1) - 1, parts[2]! || 1);
  const mon0 = (d.getDay() + 6) % 7;
  return `${dateKey} ${weekdayFull[mon0] ?? ""}`;
}

function rangeShortName(range: TimeRange, t: Strings): string {
  if (range === "today") return t.rangeToday;
  if (range === "7d") return t.range7d;
  if (range === "30d") return t.range30d;
  return t.rangeAll;
}

function rangePrefixLabel(range: TimeRange, t: Strings): string {
  if (range === "today") return t.rangePrefixToday;
  if (range === "7d") return t.rangePrefix7d;
  if (range === "30d") return t.rangePrefix30d;
  return t.rangePrefixAll;
}

const AgentSelectorChip = memo(function AgentSelectorChip({
  agentRef,
  active,
  onSelect,
  theme,
  ty,
}: {
  agentRef: AgentRef;
  active: boolean;
  onSelect: (id: string) => void;
  theme: PluginTheme;
  ty: TypeScale;
}) {
  const agent = useAgent(agentRef, (a) => ({
    id: a.id,
    provider: a.provider,
    title: a.title,
  }));
  if (!agent) return null;
  const accent = providerAccent(agent.provider);
  const label = agent.title?.trim() || `${accent.label} · ${agent.id.slice(0, 6)}`;

  return (
    <TactileButton
      onPress={() => onSelect(agent.id)}
      style={[
        getOpticalCardStyle(theme, {
          radius: 9.5,
          borderColor: active ? accent.border : undefined,
        }),
        {
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          paddingHorizontal: 10,
          paddingVertical: 5,
          maxWidth: 240,
        },
        active ? { backgroundColor: accent.soft } : null,
      ]}
    >
      <VendorBadge provider={agent.provider} theme={theme} size="xs" />
      <Text
        numberOfLines={1}
        style={{
          fontSize: ty.body,
          fontWeight: active ? "600" : "400",
          color: theme.colors.foreground,
        }}
      >
        {label}
      </Text>
    </TactileButton>
  );
});

const CurrentSessionTab = memo(function CurrentSessionTab({
  selectedAgentId,
  onSelectAgent,
  theme,
  compact,
  t,
  ty,
}: {
  selectedAgentId: string | null;
  onSelectAgent: (id: string) => void;
  theme: PluginTheme;
  compact: boolean;
  t: Strings;
  ty: TypeScale;
}) {
  const activeAgentRefs = useAgents({
    where: (a) => !a.background && a.status !== "closed",
    orderBy: ["lastActivityAt", "desc"],
  });
  const effectiveAgentId = selectedAgentId ?? activeAgentRefs[0]?.id ?? null;

  return (
    <View style={{ gap: 12 }}>
      {activeAgentRefs.length > 0 ? (
        <View style={{ gap: 6 }}>
          <Text style={{ fontSize: ty.sub, fontWeight: "600", color: theme.colors.foregroundMuted }}>
            {t.selectActiveAgent}
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {activeAgentRefs.slice(0, 8).map((ref) => (
              <AgentSelectorChip
                key={ref.key}
                agentRef={ref}
                active={ref.id === effectiveAgentId}
                onSelect={onSelectAgent}
                theme={theme}
                ty={ty}
              />
            ))}
          </View>
        </View>
      ) : null}

      {effectiveAgentId ? (
        <CurrentSessionV4
          key={effectiveAgentId}
          agentId={effectiveAgentId}
          theme={theme}
          compact={compact}
        />
      ) : (
        <View
          style={{
            padding: 30,
            borderRadius: 14,
            backgroundColor: theme.colors.surface1,
            borderWidth: 1,
            borderColor: theme.colors.border,
            alignItems: "center",
            gap: 10,
          }}
        >
          <Icon name="Activity" size={22} color={theme.colors.foregroundMuted} />
          <Text style={{ fontSize: ty.body, color: theme.colors.foregroundMuted, textAlign: "center" }}>
            {t.noActiveAgent}
          </Text>
        </View>
      )}
    </View>
  );
});

const ChartLegendBar = memo(function ChartLegendBar({
  mode,
  metric,
  providerFilter,
  onToggleProvider,
  t,
  theme,
}: {
  mode: "provider" | "cache";
  metric: TrendMetricMode;
  providerFilter: ProviderFilter;
  onToggleProvider: (p: ProviderFilter) => void;
  t: Strings;
  theme: PluginTheme;
}) {
  if (mode === "cache" && metric === "tokens") {
    return (
      <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
        {[
          { lbl: t.cacheRead, col: ACCENT.blue },
          { lbl: t.uncachedInput, col: ACCENT.slateMid },
          { lbl: t.output, col: ACCENT.emerald },
        ].map((item) => (
          <View
            key={item.lbl}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 5,
              paddingHorizontal: 8,
              paddingVertical: 3.5,
              borderRadius: 7.5,
              backgroundColor: theme.colors.surface0,
              borderWidth: 1,
              borderColor: theme.colors.border,
            }}
          >
            <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: item.col }} />
            <Text style={{ fontSize: 10.5, fontWeight: "500", color: theme.colors.foregroundMuted }}>
              {item.lbl}
            </Text>
          </View>
        ))}
      </View>
    );
  }

  const providers: TrackedProvider[] = ["antigravity", "claude", "codex"];
  return (
    <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
      {providers.map((p) => {
        const active = providerFilter === p;
        const dim = providerFilter !== "all" && !active;
        const accent = providerAccent(p);
        return (
          <Pressable
            key={p}
            accessibilityRole="button"
            onPress={() => onToggleProvider(active ? "all" : p)}
            style={({ pressed }) => [
              {
                flexDirection: "row",
                alignItems: "center",
                gap: 5,
                paddingHorizontal: 8.5,
                paddingVertical: 3.5,
                borderRadius: 7.5,
                backgroundColor: active ? ACCENT.blueSoft : theme.colors.surface0,
                borderWidth: 1,
                borderColor: active ? ACCENT.blueBorder : theme.colors.border,
                opacity: pressed ? 0.75 : dim ? 0.38 : 1,
              },
              webStyle({ cursor: "pointer", transition: "opacity 140ms ease, border-color 140ms ease" }),
            ]}
          >
            <VendorBadge provider={p} theme={theme} size="xs" />
            <Text
              style={{
                fontSize: 10.5,
                fontWeight: active ? "600" : "500",
                color: active ? ACCENT.blue : theme.colors.foregroundMuted,
              }}
            >
              {accent.label}
            </Text>
          </Pressable>
        );
      })}
      {providerFilter !== "all" ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => onToggleProvider("all")}
          style={({ pressed }) => [
            {
              paddingHorizontal: 7,
              paddingVertical: 3.5,
              borderRadius: 7,
              opacity: pressed ? 0.7 : 1,
            },
            webStyle({ cursor: "pointer" }),
          ]}
        >
          <Text style={{ fontSize: 10.5, fontWeight: "600", color: theme.colors.foregroundMuted }}>
            {t.providerAll}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
});

const SessionDetailDrawer = memo(function SessionDetailDrawer({
  sessions,
  activeSessionId,
  onSelectId,
  currency,
  language,
  theme,
  compact,
  t,
}: {
  sessions: readonly SessionSummaryRow[];
  activeSessionId: string | null;
  onSelectId: (id: string | null) => void;
  currency: DisplayCurrency;
  language: DashboardLanguage;
  theme: PluginTheme;
  compact: boolean;
  t: Strings;
}) {
  const dark = isDarkTheme(theme);
  const isEn = language === "en";
  const isTw = language === "zh-TW";
  const slideAnim = useRef(new Animated.Value(28)).current;
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const wasOpenRef = useRef(false);

  const idx = useMemo(
    () => (activeSessionId ? sessions.findIndex((s) => s.id === activeSessionId) : -1),
    [sessions, activeSessionId],
  );
  const session = idx >= 0 ? sessions[idx] ?? null : null;
  const isOpen = session !== null;

  // Slide-in ONCE when opening from closed state; shell stays completely stationary when stepping ← / →
  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      slideAnim.setValue(28);
      fadeAnim.setValue(0);
      Animated.parallel([
        Animated.timing(slideAnim, {
          toValue: 0,
          duration: 210,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: Platform.OS !== "web",
        }),
        Animated.timing(fadeAnim, {
          toValue: 1,
          duration: 180,
          easing: Easing.out(Easing.quad),
          useNativeDriver: Platform.OS !== "web",
        }),
      ]).start();
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, slideAnim, fadeAnim]);

  // Keyboard shortcuts on web: Esc closes, ArrowLeft/ArrowRight steps prev/next
  useEffect(() => {
    if (!isOpen) return;
    return subscribeWebDrawerKeys({
      onEscape: () => onSelectId(null),
      onPrev: () => {
        if (idx > 0) {
          const prev = sessions[idx - 1];
          if (prev) onSelectId(prev.id);
        }
      },
      onNext: () => {
        if (idx >= 0 && idx < sessions.length - 1) {
          const next = sessions[idx + 1];
          if (next) onSelectId(next.id);
        }
      },
    });
  }, [isOpen, idx, sessions, onSelectId]);

  if (!session) return null;

  const tone = providerAccent(session.provider);
  const hitTone = cacheHitTone(session.cacheHitRatePct);
  const cacheRead = Math.min(session.totalTokens, Math.max(0, session.cacheReadTokens));
  const otherTok = Math.max(0, session.totalTokens - cacheRead);
  const cachePctOfTotal = session.totalTokens > 0 ? (cacheRead / session.totalTokens) * 100 : 0;
  const otherPctOfTotal = session.totalTokens > 0 ? (otherTok / session.totalTokens) * 100 : 0;

  return (
    <Animated.View
      style={{
        position: "absolute",
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        zIndex: 40,
        flexDirection: "row",
        justifyContent: "flex-end",
        padding: compact ? 8 : 12,
        opacity: fadeAnim,
      }}
    >
      {/* Scrim Backdrop Veil (no backdrop-filter to avoid GPU blur overhead) */}
      <Pressable
        accessibilityRole="button"
        onPress={() => onSelectId(null)}
        style={{
          position: "absolute",
          top: 0,
          right: 0,
          bottom: 0,
          left: 0,
          backgroundColor: dark ? "rgba(0, 0, 0, 0.56)" : "rgba(15, 18, 24, 0.30)",
        }}
      />

      {/* Floating 404px Elevated Right Drawer Panel */}
      <Animated.View
        style={[
          getOpticalCardStyle(theme, { radius: 18 }),
          {
            width: compact ? "100%" : 404,
            maxWidth: "100%",
            height: "100%",
            overflow: "hidden",
            zIndex: 2,
            transform: [{ translateX: slideAnim }],
          },
          webStyle({
            boxShadow: dark
              ? "0 28px 70px -12px rgba(0,0,0,0.74), 0 0 0 0.75px rgba(218,230,255,0.16), inset 0 1px 0 rgba(255,255,255,0.10)"
              : "0 24px 60px -14px rgba(20,18,16,0.26), 0 0 0 0.75px rgba(23,22,21,0.15), inset 0 1px 0 rgba(255,255,255,0.85)",
          }),
        ]}
      >
        {/* Header */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingHorizontal: 16,
            paddingVertical: 12,
            backgroundColor: theme.colors.surface0,
            borderBottomWidth: 1,
            borderBottomColor: theme.colors.border,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <VendorBadge provider={session.provider} theme={theme} size="md" />
            <Text style={{ fontSize: 13, fontWeight: "700", color: theme.colors.foreground }}>
              {isEn ? "Session Details" : isTw ? "會話詳情" : "会话详情"}
            </Text>
            <TintedPill
              label={tone.label}
              color={tone.solid}
              backgroundColor={tone.soft}
              fontSize={10}
            />
          </View>
          <TactileButton
            onPress={() => onSelectId(null)}
            style={{
              width: 26,
              height: 26,
              borderRadius: 7,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon name="X" size={15} color={theme.colors.foregroundMuted} />
          </TactileButton>
        </View>

        {/* Scrollable Body */}
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ padding: 16, gap: 14 }}
        >
          <View style={{ gap: 4 }}>
            <Text
              style={{
                fontSize: 15.5,
                fontWeight: "700",
                lineHeight: 21,
                letterSpacing: -0.25,
                color: theme.colors.foreground,
              }}
            >
              {session.title}
            </Text>
            <Text style={[{ fontSize: 11.5, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
              {session.modelLabel} · {formatShortTimestamp(session.updatedAt)} ·{" "}
              {formatActiveDuration(session.activeDurationMs)}
            </Text>
          </View>

          {/* 3 KPI Tiles */}
          <View style={{ flexDirection: "row", gap: 8 }}>
            {[
              { label: t.kpiTotalTokens, val: formatCompactTokens(session.totalTokens) },
              { label: t.kpiEstimatedCost, val: formatMoney(session.estimatedCostUsd, currency) },
              {
                label: t.colDecodeSpeed,
                val: session.avgTokPerSec ? `${formatSpeed(session.avgTokPerSec)}/s` : "--",
              },
            ].map((k) => (
              <View
                key={k.label}
                style={{
                  flex: 1,
                  paddingHorizontal: 10,
                  paddingVertical: 9,
                  borderRadius: 10,
                  backgroundColor: theme.colors.surface0,
                  borderWidth: 1,
                  borderColor: theme.colors.border,
                  gap: 2,
                }}
              >
                <Text numberOfLines={1} style={{ fontSize: 10, color: theme.colors.foregroundMuted }}>
                  {k.label}
                </Text>
                <Text
                  numberOfLines={1}
                  style={[{ fontSize: 15.5, fontWeight: "700", color: theme.colors.foreground }, TABULAR_NUMS]}
                >
                  {k.val}
                </Text>
              </View>
            ))}
          </View>

          {/* Real Token Breakdown */}
          <View style={{ gap: 8 }}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <Text style={{ fontSize: 12, fontWeight: "600", color: theme.colors.foreground }}>
                {t.tokenCompTitle}
              </Text>
              <TintedPill
                label={`${t.cacheHitRate} ${formatPct(session.cacheHitRatePct)}`}
                color={hitTone.fg}
                backgroundColor={hitTone.bg}
                fontSize={10}
              />
            </View>
            <SegmentedBar
              height={8}
              trackColor={theme.colors.surface2}
              segments={[
                { key: "cache", value: cacheRead, color: ACCENT.blue },
                { key: "other", value: otherTok, color: ACCENT.slateMid },
              ]}
            />
            <View style={{ gap: 2 }}>
              {[
                { lbl: t.cacheRead, val: cacheRead, pct: cachePctOfTotal, col: ACCENT.blue },
                {
                  lbl: t.chartLegendOther,
                  val: otherTok,
                  pct: otherPctOfTotal,
                  col: ACCENT.slateMid,
                },
              ].map((row, rIdx) => (
                <View
                  key={row.lbl}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    paddingVertical: 7,
                    borderTopWidth: rIdx === 0 ? 0 : 1,
                    borderTopColor: theme.colors.border,
                    gap: 8,
                  }}
                >
                  <View style={{ width: 6.5, height: 6.5, borderRadius: 3.25, backgroundColor: row.col }} />
                  <Text style={{ fontSize: 12, color: theme.colors.foreground, flex: 1 }}>{row.lbl}</Text>
                  <Text style={[{ fontSize: 12, fontWeight: "700", color: theme.colors.foreground }, TABULAR_NUMS]}>
                    {formatCompactTokens(row.val)}
                  </Text>
                  <Text
                    style={[
                      { fontSize: 11, color: theme.colors.foregroundMuted, minWidth: 44, textAlign: "right" },
                      TABULAR_NUMS,
                    ]}
                  >
                    {row.pct.toFixed(1)}%
                  </Text>
                </View>
              ))}
            </View>
          </View>

          {/* Session Metadata Card */}
          <View
            style={{
              paddingHorizontal: 12,
              paddingVertical: 6,
              borderRadius: 11,
              backgroundColor: theme.colors.surface0,
              borderWidth: 1,
              borderColor: theme.colors.border,
            }}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                paddingVertical: 6.5,
                gap: 8,
              }}
            >
              <Text style={{ fontSize: 11.5, color: theme.colors.foregroundMuted }}>
                {isEn ? "Turns / Requests / Tools" : "轮次 / 请求 / 工具调用"}
              </Text>
              <Text style={[{ fontSize: 11.5, fontWeight: "600", color: theme.colors.foreground }, TABULAR_NUMS]}>
                {session.turns} {t.turnsSuffix} · {t.requestsCount(session.requests)} · {t.colTools}{" "}
                {formatExactTokens(session.toolCalls)}
              </Text>
            </View>

            {session.cacheSavingsUsd > 0 ? (
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  paddingVertical: 6.5,
                  borderTopWidth: 1,
                  borderTopColor: theme.colors.border,
                  gap: 8,
                }}
              >
                <Text style={{ fontSize: 11.5, color: theme.colors.foregroundMuted }}>{t.cacheSaved}</Text>
                <Text style={[{ fontSize: 11.5, fontWeight: "700", color: ACCENT.emerald }, TABULAR_NUMS]}>
                  ~{formatMoney(session.cacheSavingsUsd, currency)}
                </Text>
              </View>
            ) : null}

            {session.activeDates.length > 0 ? (
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  paddingVertical: 6.5,
                  borderTopWidth: 1,
                  borderTopColor: theme.colors.border,
                  gap: 8,
                }}
              >
                <Text style={{ fontSize: 11.5, color: theme.colors.foregroundMuted }}>
                  {isEn ? "Active dates" : "活跃日期"}
                </Text>
                <Text
                  numberOfLines={1}
                  style={[{ fontSize: 11, color: theme.colors.foreground, flexShrink: 1 }, TABULAR_NUMS]}
                >
                  {session.activeDates.slice(-3).join(", ")}
                </Text>
              </View>
            ) : null}

            {session.cwd ? (
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  paddingVertical: 6.5,
                  borderTopWidth: 1,
                  borderTopColor: theme.colors.border,
                  gap: 10,
                }}
              >
                <Text style={{ fontSize: 11.5, color: theme.colors.foregroundMuted }}>
                  {isEn ? "Workspace" : "工作目录"}
                </Text>
                <Text
                  selectable
                  numberOfLines={1}
                  style={{ fontSize: 11, color: theme.colors.foreground, flex: 1, textAlign: "right" }}
                >
                  {session.cwd}
                </Text>
              </View>
            ) : null}
          </View>
        </ScrollView>

        {/* Footer Stepper */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingHorizontal: 14,
            paddingVertical: 10,
            backgroundColor: theme.colors.surface0,
            borderTopWidth: 1,
            borderTopColor: theme.colors.border,
          }}
        >
          <TactileButton
            disabled={idx <= 0}
            onPress={() => {
              const prev = sessions[idx - 1];
              if (prev) onSelectId(prev.id);
            }}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
              paddingHorizontal: 9,
              paddingVertical: 4.5,
              borderRadius: 7.5,
              backgroundColor: theme.colors.surface1,
              borderWidth: 1,
              borderColor: theme.colors.border,
            }}
          >
            <Icon name="ChevronLeft" size={12.5} color={theme.colors.foreground} />
            <Text style={{ fontSize: 11, fontWeight: "600", color: theme.colors.foreground }}>
              {isEn ? "Prev" : "上一条"}
            </Text>
          </TactileButton>

          <Text style={[{ fontSize: 11, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
            {idx + 1} / {sessions.length}
            {Platform.OS === "web" && !compact ? " · ← →" : ""}
          </Text>

          <TactileButton
            disabled={idx < 0 || idx >= sessions.length - 1}
            onPress={() => {
              const next = sessions[idx + 1];
              if (next) onSelectId(next.id);
            }}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
              paddingHorizontal: 9,
              paddingVertical: 4.5,
              borderRadius: 7.5,
              backgroundColor: theme.colors.surface1,
              borderWidth: 1,
              borderColor: theme.colors.border,
            }}
          >
            <Text style={{ fontSize: 11, fontWeight: "600", color: theme.colors.foreground }}>
              {isEn ? "Next" : "下一条"}
            </Text>
            <Icon name="ChevronRight" size={12.5} color={theme.colors.foreground} />
          </TactileButton>
        </View>
      </Animated.View>
    </Animated.View>
  );
});

const SessionListCard = memo(function SessionListCard({
  sessions,
  totalSessions,
  searchQuery,
  onSearchChange,
  sortBy,
  onSortChange,
  dateFilter,
  onClearDateFilter,
  selectedSessionId,
  onOpenSession,
  currency,
  compact,
  t,
  ty,
  theme,
}: {
  sessions: readonly SessionSummaryRow[];
  totalSessions: number;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  sortBy: SessionSortKey;
  onSortChange: (s: SessionSortKey) => void;
  dateFilter: string | null;
  onClearDateFilter: () => void;
  selectedSessionId: string | null;
  onOpenSession: (id: string, visibleList: readonly SessionSummaryRow[]) => void;
  currency: DisplayCurrency;
  compact: boolean;
  t: Strings;
  ty: TypeScale;
  theme: PluginTheme;
}) {
  const visibleSessions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = sessions.filter((s) => {
      if (dateFilter && !s.activeDates.includes(dateFilter)) return false;
      if (!q) return true;
      return `${s.title} ${s.modelLabel} ${s.provider} ${s.cwd ?? ""}`.toLowerCase().includes(q);
    });

    filtered.sort((a, b) => {
      if (sortBy === "tokens") return b.totalTokens - a.totalTokens;
      if (sortBy === "cost") return b.estimatedCostUsd - a.estimatedCostUsd;
      return b.updatedAt.localeCompare(a.updatedAt);
    });
    return filtered.slice(0, 50);
  }, [sessions, searchQuery, sortBy, dateFilter]);

  const maxTokens = useMemo(
    () => visibleSessions.reduce((acc, s) => Math.max(acc, s.totalTokens), 1),
    [visibleSessions],
  );

  const sortOptions: Array<{ value: SessionSortKey; label: string }> = [
    { value: "updated", label: t.sortUpdated },
    { value: "tokens", label: t.sortTokens },
    { value: "cost", label: t.sortCost },
  ];

  return (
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
          gap: 8,
          paddingHorizontal: 16,
          paddingVertical: 12,
          borderBottomWidth: 1,
          borderBottomColor: theme.colors.border,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <Text style={{ fontSize: ty.section + 1, fontWeight: "600", color: theme.colors.foreground }}>
            {t.sessionHistoryTitle}
          </Text>
          <Text style={[{ fontSize: ty.sub, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
            {visibleSessions.length} / {totalSessions}
          </Text>
          {dateFilter ? (
            <Pressable
              accessibilityRole="button"
              onPress={onClearDateFilter}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 4,
                paddingHorizontal: 8,
                paddingVertical: 3,
                borderRadius: 999,
                backgroundColor: ACCENT.blueSoft,
              }}
            >
              <Text style={[{ fontSize: ty.micro + 0.5, fontWeight: "600", color: ACCENT.blue }, TABULAR_NUMS]}>
                {dateFilter}
              </Text>
              <Icon name="X" size={11} color={ACCENT.blue} />
            </Pressable>
          ) : null}
        </View>

        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 8,
            flex: 1,
            justifyContent: "flex-end",
          }}
        >
          <View
            style={{
              flex: 1,
              minWidth: 180,
              maxWidth: 300,
              flexDirection: "row",
              alignItems: "center",
              gap: 7,
              paddingHorizontal: 10,
              paddingVertical: 5,
              borderRadius: 9,
              backgroundColor: theme.colors.surface0,
              borderWidth: 1,
              borderColor: theme.colors.border,
            }}
          >
            <Icon name="Search" size={13} color={theme.colors.foregroundMuted} />
            <TextInput
              value={searchQuery}
              onChangeText={onSearchChange}
              placeholder={t.searchPlaceholder}
              placeholderTextColor={theme.colors.foregroundMuted}
              style={{
                flex: 1,
                fontSize: ty.body,
                color: theme.colors.foreground,
                paddingVertical: 0,
              }}
            />
            {searchQuery ? (
              <Pressable accessibilityRole="button" onPress={() => onSearchChange("")}>
                <Icon name="X" size={12} color={theme.colors.foregroundMuted} />
              </Pressable>
            ) : null}
          </View>

          <SegmentedControl
            options={sortOptions}
            value={sortBy}
            onChange={onSortChange}
            theme={theme}
            compact
          />
        </View>
      </View>

      {visibleSessions.length === 0 ? (
        <Text style={{ fontSize: ty.body, color: theme.colors.foregroundMuted, padding: 16 }}>
          {t.noMatchingSessions}
        </Text>
      ) : (
        <View>
          {visibleSessions.map((s, idx) => {
            const sTone = providerAccent(s.provider);
            const sHitTone = cacheHitTone(s.cacheHitRatePct);
            const relPct = Math.max(4, Math.round((s.totalTokens / maxTokens) * 100));
            const cacheShare = s.totalTokens > 0 ? Math.min(1, s.cacheReadTokens / s.totalTokens) : 0;
            const isSelected = selectedSessionId === s.id;
            return (
              <Pressable
                key={s.id}
                accessibilityRole="button"
                onPress={() => onOpenSession(s.id, visibleSessions)}
                style={({ pressed }) => [
                  {
                    flexDirection: "row",
                    alignItems: "center",
                    gap: compact ? 10 : 12,
                    paddingHorizontal: compact ? 12 : 16,
                    paddingVertical: 10.5,
                    borderTopWidth: idx === 0 ? 0 : 1,
                    borderTopColor: theme.colors.border,
                    backgroundColor: isSelected
                      ? ACCENT.blueSoft
                      : pressed
                        ? theme.colors.surface0
                        : "transparent",
                  },
                  webStyle({ cursor: "pointer", transition: "background-color 130ms ease" }),
                ]}
              >
                <VendorBadge provider={s.provider} theme={theme} size={compact ? "md" : "lg"} />

                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <Text
                    numberOfLines={1}
                    style={{
                      fontSize: ty.body + 0.5,
                      fontWeight: "600",
                      color: theme.colors.foreground,
                    }}
                  >
                    {s.title}
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={[{ fontSize: ty.sub, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}
                  >
                    {s.modelLabel} · {s.turns} {t.turnsSuffix} · {t.colTools} {formatExactTokens(s.toolCalls)}
                    {compact ? ` · ${formatShortTimestamp(s.updatedAt)}` : ""}
                  </Text>
                </View>

                {/* Desktop Honest Real-Data Telemetry Meter (volume + cache share) & Duration/Speed */}
                {!compact ? (
                  <>
                    <View style={{ width: 88, gap: 3 }}>
                      <View
                        style={{
                          height: 5,
                          borderRadius: 2.5,
                          backgroundColor: theme.colors.surface2,
                          overflow: "hidden",
                          flexDirection: "row",
                        }}
                      >
                        <View
                          style={{
                            width: `${relPct}%`,
                            height: "100%",
                            flexDirection: "row",
                            borderRadius: 2.5,
                            overflow: "hidden",
                          }}
                        >
                          <View style={{ flex: Math.max(0.01, cacheShare), backgroundColor: ACCENT.blue }} />
                          <View
                            style={{
                              flex: Math.max(0.01, 1 - cacheShare),
                              backgroundColor: sTone.solid,
                              opacity: 0.78,
                            }}
                          />
                        </View>
                      </View>
                      <Text
                        numberOfLines={1}
                        style={[{ fontSize: 9.5, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}
                      >
                        {formatShortTimestamp(s.updatedAt)}
                      </Text>
                    </View>

                    <View style={{ width: 78, alignItems: "flex-end", gap: 1 }}>
                      <Text style={[{ fontSize: ty.sub, color: theme.colors.foreground }, TABULAR_NUMS]}>
                        {formatActiveDuration(s.activeDurationMs)}
                      </Text>
                      <Text style={[{ fontSize: 9.5, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
                        {s.avgTokPerSec ? `${formatSpeed(s.avgTokPerSec)} tok/s` : t.requestsCount(s.requests)}
                      </Text>
                    </View>
                  </>
                ) : null}

                <View style={{ flexDirection: "row", alignItems: "center", gap: compact ? 8 : 11, flexShrink: 0 }}>
                  <Text
                    style={[
                      {
                        fontSize: ty.body + 0.5,
                        fontWeight: "700",
                        color: theme.colors.foreground,
                        minWidth: compact ? 52 : 60,
                        textAlign: "right",
                      },
                      TABULAR_NUMS,
                    ]}
                  >
                    {formatCompactTokens(s.totalTokens)}
                  </Text>
                  {!compact ? (
                    <>
                      <Text
                        style={[
                          { fontSize: ty.sub, fontWeight: "600", color: sHitTone.fg, minWidth: 44, textAlign: "right" },
                          TABULAR_NUMS,
                        ]}
                      >
                        {formatPct(s.cacheHitRatePct)}
                      </Text>
                      <Text
                        style={[
                          { fontSize: ty.sub, color: theme.colors.foregroundMuted, minWidth: 64, textAlign: "right" },
                          TABULAR_NUMS,
                        ]}
                      >
                        {formatMoney(s.estimatedCostUsd, currency)}
                      </Text>
                    </>
                  ) : null}
                  <Icon name="ChevronRight" size={14} color={theme.colors.foregroundMuted} />
                </View>
              </Pressable>
            );
          })}
        </View>
      )}
    </View>
  );
});

export function GlobalDashboardScreen({ theme, layout, params }: PluginScreenProps) {
  const { values: prefs, update } = useDashboardPreferences();
  const t = getStrings(prefs.language);
  const ty = getTypeScale(prefs.fontDensity);

  const [tab, setTab] = useState<DashboardTab>(() => parseInitialTab(params));
  const [shareOpen, setShareOpen] = useState<boolean>(() => params.tab === "share");
  const [range, setRange] = useState<TimeRange>("30d");
  const [providerFilter, setProviderFilter] = useState<ProviderFilter>("all");
  const [heroMetric, setHeroMetric] = useState<"cost" | "tokens">("tokens");
  const [distView, setDistView] = useState<"provider" | "model">("provider");
  const [trendMetric, setTrendMetric] = useState<TrendMetricMode>("tokens");
  const [barMode, setBarMode] = useState<"provider" | "cache">("provider");
  const [heatmapMetric, setHeatmapMetric] = useState<HeatmapMetricMode>("tokens");
  const [selectedBarDate, setSelectedBarDate] = useState<string | null>(null);
  const [selectedHeatmapDate, setSelectedHeatmapDate] = useState<string | null>(null);
  const [hoveredProviderKey, setHoveredProviderKey] = useState<string | null>(null);
  const [sessionDateFilter, setSessionDateFilter] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<SessionSortKey>("updated");
  const [serverHasTruncatedSessions, setServerHasTruncatedSessions] = useState(false);
  const [modelSort, setModelSort] = useState<ModelSortKey>("speed");
  const [refreshing, setRefreshing] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);
  const scrolledRef = useRef(false);
  const [drawerSessionId, setDrawerSessionId] = useState<string | null>(null);
  const [drawerList, setDrawerList] = useState<readonly SessionSummaryRow[]>([]);

  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(params.agentId ?? null);

  const handleOpenSessionDrawer = useCallback(
    (id: string, visibleList: readonly SessionSummaryRow[]) => {
      setDrawerList(visibleList);
      setDrawerSessionId(id);
    },
    [],
  );

  // Close drawer cleanly when switching tabs, range, provider filter, or opening share studio
  useEffect(() => {
    setDrawerSessionId(null);
  }, [tab, shareOpen, providerFilter, range]);

  useEffect(() => {
    if (params.tab === "share") {
      setShareOpen(true);
    } else if (
      params.tab === "current" ||
      params.tab === "global" ||
      params.tab === "activity" ||
      params.tab === "models"
    ) {
      setShareOpen(false);
      setTab(params.tab);
    }
    if (params.agentId) {
      setSelectedAgentId(params.agentId);
    }
  }, [params.tab, params.agentId]);

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setDebouncedSearchQuery("");
      return;
    }
    const timer = setTimeout(() => setDebouncedSearchQuery(trimmed), 220);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => {
    setServerHasTruncatedSessions(false);
  }, [providerFilter, range]);

  const needsGlobalInsights = !shareOpen && tab !== "current";

  // Keep client-side filtering instant when <= 400 sessions fit in the initial slice;
  // delegate query/sort/date filtering to the server only when the range exceeds 400 sessions.
  const useServerSessionFilter =
    serverHasTruncatedSessions &&
    (sessionDateFilter !== null || debouncedSearchQuery.length > 0 || sortBy !== "updated");
  const { data, loading, fetching, refresh } = useGlobalInsights({
    provider: providerFilter,
    range,
    query: useServerSessionFilter ? debouncedSearchQuery : "",
    sortBy: useServerSessionFilter ? sortBy : "updated",
    date: useServerSessionFilter ? sessionDateFilter : null,
    enabled: needsGlobalInsights,
  });

  useEffect(() => {
    if (
      data &&
      data.filter === providerFilter &&
      data.range === range &&
      data.summary.totalSessions > 400
    ) {
      setServerHasTruncatedSessions(true);
    }
  }, [data, providerFilter, range]);

  const handleClearDateFilter = useCallback(() => setSessionDateFilter(null), []);

  const handleRefresh = async () => {
    if (!needsGlobalInsights || refreshing) return;
    setRefreshing(true);
    try {
      await refresh();
    } catch {
      // ignore transient refresh error
    } finally {
      setRefreshing(false);
    }
  };

  const tabOptions: Array<{ value: DashboardTab; label: string }> = [
    { value: "current", label: t.tabCurrentSession },
    { value: "global", label: t.tabGlobalInsights },
    { value: "activity", label: t.tabActivity },
    { value: "models", label: t.tabModels },
  ];

  const rangeOptions: Array<{ value: TimeRange; label: string }> = [
    { value: "today", label: t.rangeToday },
    { value: "7d", label: t.range7d },
    { value: "30d", label: t.range30d },
    { value: "all", label: t.rangeAll },
  ];

  const langOptions: Array<{ value: DashboardLanguage; label: string }> = [
    { value: "en", label: "EN" },
    { value: "zh-CN", label: "简" },
    { value: "zh-TW", label: "繁" },
  ];

  const currencyOptions: Array<{ value: DisplayCurrency; label: string }> = [
    { value: "CNY", label: "¥" },
    { value: "USD", label: "$" },
  ];

  const trendMetricOptions: Array<{ value: TrendMetricMode; label: string }> = [
    { value: "tokens", label: t.metricTokens },
    { value: "cost", label: t.metricCost },
    { value: "requests", label: t.metricRequests },
  ];

  const barModeOptions: Array<{ value: "provider" | "cache"; label: string }> = [
    { value: "provider", label: t.chartSplitProvider },
    { value: "cache", label: t.chartSplitCache },
  ];

  const distViewOptions: Array<{ value: "provider" | "model"; label: string }> = [
    { value: "provider", label: t.byProvider },
    { value: "model", label: t.byModel },
  ];

  const heatmapModeOptions: Array<{ value: HeatmapMetricMode; label: string }> = [
    { value: "tokens", label: t.heatmapModeTokens },
    { value: "sessions", label: t.heatmapModeSessions },
    { value: "cost", label: t.heatmapModeCost },
  ];

  const modelSortOptions: Array<{ value: ModelSortKey; label: string }> = [
    { value: "speed", label: t.sortBySpeed },
    { value: "tokens", label: t.sortByUsage },
    { value: "price", label: t.sortByPrice },
  ];

  const allProvidersTokenTotal = useMemo(
    () => (data ? data.providerTotals.reduce((acc, p) => acc + p.totalTokens, 0) : 0),
    [data],
  );

  // Pick 7d or 14d chart buckets cleanly for Global Overview
  const overviewTrendBuckets = useMemo(() => {
    if (!data) return [];
    if (range === "today" || range === "7d") return data.last7Days;
    return data.last14Days;
  }, [data, range]);

  const selectedDayBucket = useMemo<DailyBucket | null>(() => {
    if (!data) return null;
    const pool = tab === "activity" ? data.last30Days : overviewTrendBuckets;
    if (selectedBarDate) {
      const found = pool.find((b) => b.date === selectedBarDate);
      if (found) return found;
    }
    // Default to peak or latest non-zero day
    let best: DailyBucket | null = null;
    for (let i = pool.length - 1; i >= 0; i -= 1) {
      const b = pool[i];
      if (b && b.totalTokens > 0) {
        best = b;
        break;
      }
    }
    return best ?? pool[pool.length - 1] ?? null;
  }, [data, selectedBarDate, tab, overviewTrendBuckets]);

  // Heatmap always defaults to today / latest active day so the integrated footer stays balanced
  const activeHeatmapCell = useMemo(() => {
    if (!data || data.heatmap.length === 0) return null;
    if (selectedHeatmapDate) {
      const found = data.heatmap.find((c) => c.date === selectedHeatmapDate);
      if (found) return found;
    }
    for (let i = data.heatmap.length - 1; i >= 0; i -= 1) {
      const c = data.heatmap[i];
      if (c && !c.inFuture && (c.tokens > 0 || c.sessions > 0)) return c;
    }
    for (let i = data.heatmap.length - 1; i >= 0; i -= 1) {
      const c = data.heatmap[i];
      if (c && !c.inFuture) return c;
    }
    return data.heatmap[data.heatmap.length - 1] ?? null;
  }, [data, selectedHeatmapDate]);

  // Sorted models for Tab 4 Speed & Efficiency Leaderboard
  const sortedModels = useMemo<ModelUsageRow[]>(() => {
    if (!data) return [];
    const list = [...data.modelBreakdown];
    list.sort((a, b) => {
      if (modelSort === "speed") {
        const sa = a.avgTokPerSec ?? -1;
        const sb = b.avgTokPerSec ?? -1;
        if (sb !== sa) return sb - sa;
        return b.totalTokens - a.totalTokens;
      }
      if (modelSort === "price") {
        const pa = a.effectiveCostPer1M ?? Number.POSITIVE_INFINITY;
        const pb = b.effectiveCostPer1M ?? Number.POSITIVE_INFINITY;
        if (pa !== pb) return pa - pb;
        return b.totalTokens - a.totalTokens;
      }
      return b.totalTokens - a.totalTokens;
    });
    return list;
  }, [data, modelSort]);

  const maxModelSpeed = useMemo(
    () => sortedModels.reduce((acc, m) => Math.max(acc, m.avgTokPerSec ?? 0), 1),
    [sortedModels],
  );

  const topWeekday = useMemo(() => {
    if (!data || data.weekdayDistribution.length === 0) return null;
    return data.weekdayDistribution.reduce((best, cur) =>
      cur.totalTokens > best.totalTokens ? cur : best,
    );
  }, [data]);

  const weeklyRollups = useMemo(() => {
    if (!data) return [];
    const days = data.last30Days;
    const weeks: Array<{
      index: number;
      range: string;
      sessions: number;
      tokens: number;
      cost: number;
      antigravityTokens: number;
      claudeTokens: number;
      codexTokens: number;
      segments: Array<{ key: string; value: number; color: string }>;
    }> = [];
    for (let w = 0; w < 4; w += 1) {
      const end = days.length - w * 7;
      const start = Math.max(0, end - 7);
      const slice = days.slice(start, end);
      if (slice.length === 0) continue;
      let sessions = 0;
      let tokens = 0;
      let cost = 0;
      let agy = 0;
      let claude = 0;
      let codex = 0;
      for (const d of slice) {
        sessions += d.sessions;
        tokens += d.totalTokens;
        cost += d.estimatedCostUsd;
        agy += d.antigravityTokens;
        claude += d.claudeTokens;
        codex += d.codexTokens;
      }
      weeks.push({
        index: w,
        range: `${slice[0]?.label ?? ""} ~ ${slice[slice.length - 1]?.label ?? ""}`,
        sessions,
        tokens,
        cost: Math.round(cost * 100) / 100,
        antigravityTokens: agy,
        claudeTokens: claude,
        codexTokens: codex,
        segments: [
          { key: "agy", value: agy, color: PROVIDER_COLORS.antigravity },
          { key: "claude", value: claude, color: PROVIDER_COLORS.claude },
          { key: "codex", value: codex, color: PROVIDER_COLORS.codex },
        ],
      });
    }
    return weeks;
  }, [data]);

  const providerBarSegments = useMemo(
    () =>
      data
        ? data.providerTotals.map((pt) => ({
            key: pt.provider,
            value: pt.totalTokens,
            color: PROVIDER_COLORS[pt.provider],
          }))
        : [],
    [data],
  );

  const modelBarSegments = useMemo(
    () =>
      sortedModels.slice(0, 8).map((m) => ({
        key: `${m.provider}-${m.modelId}`,
        value: m.totalTokens,
        color: PROVIDER_COLORS[m.provider],
      })),
    [sortedModels],
  );

  const tokenCompData = useMemo(() => {
    const sum = data?.summary;
    if (!sum) return null;
    const visibleOutput = Math.max(0, sum.totalOutputTokens - sum.totalThinkingTokens);
    const items = [
      { key: "cacheRead", label: t.cacheRead, value: sum.totalCacheReadTokens, color: ACCENT.blue },
      { key: "uncached", label: t.uncachedInput, value: sum.totalUncachedInputTokens, color: ACCENT.slateMid },
      { key: "output", label: t.output, value: visibleOutput, color: ACCENT.emerald },
      { key: "cacheWrite", label: t.cacheWrite, value: sum.totalCacheWriteTokens, color: ACCENT.slateLight },
      { key: "thinking", label: t.thinkingShort, value: sum.totalThinkingTokens, color: ACCENT.sky },
    ];
    const segments = items.map((c) => ({ key: c.key, value: c.value, color: c.color }));
    const compSum = items.reduce((acc, c) => acc + c.value, 0);
    return { items, segments, compSum };
  }, [data?.summary, t]);

  const activeDailyRows = useMemo(() => {
    if (!data) return [];
    return [...data.last30Days]
      .reverse()
      .filter((d) => d.totalTokens > 0 || d.sessions > 0)
      .map((d) => ({
        day: d,
        segments: [
          { key: "agy", value: d.antigravityTokens, color: PROVIDER_COLORS.antigravity },
          { key: "claude", value: d.claudeTokens, color: PROVIDER_COLORS.claude },
          { key: "codex", value: d.codexTokens, color: PROVIDER_COLORS.codex },
        ],
      }));
  }, [data]);

  const summary = data?.summary;
  const hitTone = cacheHitTone(summary?.avgCacheHitRatePct ?? null);
  const compact = layout.compact;

  const activeDeltaPct =
    heroMetric === "cost" ? (summary?.costDeltaPct ?? null) : (summary?.tokensDeltaPct ?? null);

  const rangeDateDesc = data
    ? data.rangeStartDate && data.rangeStartDate !== data.rangeEndDate
      ? `${rangePrefixLabel(range, t)} · ${data.rangeStartDate} — ${data.rangeEndDate}`
      : `${rangePrefixLabel(range, t)} · ${data.rangeEndDate}`
    : rangePrefixLabel(range, t);

  const heatmapWeeksCount = compact ? 20 : 48;

  const rangeToReceiptPeriod = (r: TimeRange): ReceiptPeriod => {
    if (r === "today") return "day";
    if (r === "7d") return "week";
    if (r === "30d") return "month";
    return "all";
  };

  if (shareOpen) {
    return (
      <ScrollView
        style={{ flex: 1, backgroundColor: theme.colors.surface0 }}
        contentContainerStyle={{
          padding: compact ? 14 : 22,
          paddingTop: compact ? 12 : 16,
          gap: 15,
          maxWidth: 1120,
          width: "100%",
          alignSelf: "center",
        }}
      >
        <ReceiptShareStudio
          theme={theme}
          compact={compact}
          providerFilter={providerFilter}
          initialPeriod={rangeToReceiptPeriod(range)}
          onClose={() => setShareOpen(false)}
        />
      </ScrollView>
    );
  }

  return (
    <View style={{ flex: 1, position: "relative", backgroundColor: theme.colors.surface0 }}>
      {/* Pinned Single-Row Slim Toolbar with Progressive Frosted Scroll Veil */}
      <View
        style={[
          {
            backgroundColor: theme.colors.surface0,
            paddingHorizontal: compact ? 14 : 22,
            paddingTop: compact ? 10 : 13,
            paddingBottom: 9,
            zIndex: 10,
          },
          getStickyToolbarStyle(theme, isScrolled),
        ]}
      >
        <View
          style={{
            maxWidth: 1120 - (compact ? 28 : 44),
            width: "100%",
            alignSelf: "center",
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 10,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
            <SegmentedControl
              options={tabOptions}
              value={tab}
              onChange={setTab}
              theme={theme}
              compact={compact}
            />
            {tab !== "current" && providerFilter !== "all" ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => setProviderFilter("all")}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 5,
                  paddingHorizontal: 9,
                  paddingVertical: 4.5,
                  borderRadius: 999,
                  backgroundColor: providerAccent(providerFilter).soft,
                  borderWidth: 1,
                  borderColor: providerAccent(providerFilter).border,
                }}
              >
                <VendorBadge provider={providerFilter} theme={theme} size="xs" />
                <Text
                  style={{
                    fontSize: ty.micro + 0.5,
                    fontWeight: "600",
                    color: providerAccent(providerFilter).solid,
                  }}
                >
                  {t.providerFilteredChip(providerAccent(providerFilter).label)}
                </Text>
                <Icon name="X" size={11} color={providerAccent(providerFilter).solid} />
              </Pressable>
            ) : null}
          </View>

          <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 7 }}>
            {tab !== "current" ? (
              <SegmentedControl
                options={rangeOptions}
                value={range}
                onChange={(next) => {
                  setRange(next);
                  setSelectedBarDate(null);
                }}
                theme={theme}
                compact
              />
            ) : null}
            <SegmentedControl
              options={currencyOptions}
              value={prefs.currency}
              onChange={(next) => void update({ currency: next })}
              theme={theme}
              compact
            />
            <SegmentedControl
              options={langOptions}
              value={prefs.language}
              onChange={(next) => void update({ language: next })}
              theme={theme}
              compact
            />
            <TactileButton
              onPress={() => setShareOpen(true)}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 5,
                paddingHorizontal: 10,
                paddingVertical: 5,
                borderRadius: 8,
                backgroundColor: ACCENT.blueSoft,
                borderWidth: 1,
                borderColor: ACCENT.blueBorder,
              }}
            >
              <Icon name="Receipt" size={12.5} color={ACCENT.blue} />
              <Text style={{ fontSize: ty.sub, fontWeight: "600", color: ACCENT.blue }}>
                {t.shareReceipt}
              </Text>
            </TactileButton>
            {tab !== "current" ? (
              <TactileButton
                onPress={() => void handleRefresh()}
                disabled={refreshing}
                style={[
                  getOpticalCardStyle(theme, { radius: 8 }),
                  {
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 5,
                    paddingHorizontal: 10,
                    paddingVertical: 5,
                    opacity: refreshing || fetching ? 0.65 : 1,
                  },
                ]}
              >
                <Icon name="RefreshCw" size={12} color={theme.colors.foregroundMuted} />
                <Text style={{ fontSize: ty.sub, fontWeight: "500", color: theme.colors.foreground }}>
                  {t.refresh}
                </Text>
              </TactileButton>
            ) : null}
          </View>
        </View>
      </View>

      <ScrollView
        style={{ flex: 1, backgroundColor: theme.colors.surface0 }}
        scrollEventThrottle={32}
        onScroll={(e) => {
          const next = e.nativeEvent.contentOffset.y > 6;
          if (next !== scrolledRef.current) {
            scrolledRef.current = next;
            setIsScrolled(next);
          }
        }}
        contentContainerStyle={{
          paddingHorizontal: compact ? 14 : 22,
          paddingTop: 6,
          paddingBottom: compact ? 20 : 28,
          gap: 15,
          maxWidth: 1120,
          width: "100%",
          alignSelf: "center",
        }}
      >

      {/* TAB 1: CURRENT SESSION (isolated subcomponent so useAgents only subscribes while active) */}
      {tab === "current" ? (
        <CurrentSessionTab
          selectedAgentId={selectedAgentId}
          onSelectAgent={setSelectedAgentId}
          theme={theme}
          compact={compact}
          t={t}
          ty={ty}
        />
      ) : null}

      {/* Initial loading placeholder (only on cold first visit without SWR cache) */}
      {tab !== "current" && loading && !data ? (
        <View
          style={{
            padding: 32,
            borderRadius: 14,
            backgroundColor: theme.colors.surface1,
            borderWidth: 1,
            borderColor: theme.colors.border,
            alignItems: "center",
            gap: 8,
          }}
        >
          <Icon name="Loader" size={18} color={theme.colors.foregroundMuted} />
          <Text style={{ fontSize: ty.body, color: theme.colors.foregroundMuted }}>{t.loadingInsights}</Text>
        </View>
      ) : null}

      {/* =================================================================== */}
      {/* TAB 2: GLOBAL INSIGHTS (V2 EDITORIAL LAYOUT)                        */}
      {/* =================================================================== */}
      {tab === "global" && data && summary ? (
        <View style={{ gap: 15 }}>
          {/* 1. Editorial Hero Strip (Frameless on surface0 canvas) */}
          <View
            style={{
              flexDirection: compact ? "column" : "row",
              alignItems: compact ? "flex-start" : "flex-end",
              justifyContent: "space-between",
              paddingHorizontal: 4,
              paddingTop: 2,
              paddingBottom: 2,
              gap: 16,
            }}
          >
            <View style={{ gap: 6, flexShrink: 1 }}>
              <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                <Text style={[{ fontSize: ty.sub, fontWeight: "500", color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
                  {rangeDateDesc}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setHeroMetric((m) => (m === "cost" ? "tokens" : "cost"))}
                  style={({ pressed }) => ({
                    paddingHorizontal: 8,
                    paddingVertical: 2.5,
                    borderRadius: 999,
                    backgroundColor: theme.colors.surface2,
                    opacity: pressed ? 0.72 : 1,
                  })}
                >
                  <Text style={{ fontSize: ty.micro + 0.5, fontWeight: "600", color: theme.colors.foregroundMuted }}>
                    {heroMetric === "cost" ? t.heroModeCost : t.heroModeTokens}
                  </Text>
                </Pressable>
              </View>

              <View style={{ flexDirection: "row", alignItems: "baseline", flexWrap: "wrap", gap: 10 }}>
                <View style={{ flexDirection: "row", alignItems: "baseline", gap: 5 }}>
                  <OdometerText
                    value={
                      heroMetric === "cost"
                        ? formatMoney(summary.estimatedCostUsd, prefs.currency)
                        : formatCompactTokens(summary.totalTokens)
                    }
                    style={{
                      fontSize: compact ? 32 : 42,
                      fontWeight: "700",
                      letterSpacing: -1.4,
                      color: theme.colors.foreground,
                    }}
                  />
                  {heroMetric === "tokens" ? (
                    <Text style={{ fontSize: compact ? 13 : 15, fontWeight: "500", color: theme.colors.foregroundMuted }}>
                      toks
                    </Text>
                  ) : null}
                </View>

                {summary.cacheSavingsUsd > 0 ? (
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 5,
                      paddingHorizontal: 9,
                      paddingVertical: 3.5,
                      borderRadius: 999,
                      backgroundColor: ACCENT.emeraldSoft,
                    }}
                  >
                    <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: ACCENT.emerald }} />
                    <Text style={[{ fontSize: ty.sub, fontWeight: "600", color: ACCENT.emerald }, TABULAR_NUMS]}>
                      {t.cacheSaved} ~{formatMoney(summary.cacheSavingsUsd, prefs.currency)}
                    </Text>
                  </View>
                ) : null}

                {activeDeltaPct !== null ? (
                  <View
                    style={{
                      paddingHorizontal: 8.5,
                      paddingVertical: 3.5,
                      borderRadius: 999,
                      backgroundColor: activeDeltaPct >= 0 ? ACCENT.blueSoft : ACCENT.emeraldSoft,
                    }}
                  >
                    <Text
                      style={[
                        {
                          fontSize: ty.micro + 1,
                          fontWeight: "600",
                          color: activeDeltaPct >= 0 ? ACCENT.blue : ACCENT.emerald,
                        },
                        TABULAR_NUMS,
                      ]}
                    >
                      {activeDeltaPct >= 0 ? `↑ ${activeDeltaPct}%` : `↓ ${Math.abs(activeDeltaPct)}%`}{" "}
                      {t.heroComparePrev(rangeShortName(range, t))}
                    </Text>
                  </View>
                ) : null}
              </View>

              <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
                <Text style={[{ fontSize: ty.body, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
                  {heroMetric === "cost" ? "Token " : `${t.kpiEstimatedCost} `}
                  <Text style={{ fontWeight: "600", color: theme.colors.foreground }}>
                    {heroMetric === "cost"
                      ? formatCompactTokens(summary.totalTokens)
                      : formatMoney(summary.estimatedCostUsd, prefs.currency)}
                  </Text>
                </Text>
                <Text style={{ color: theme.colors.border }}>·</Text>
                <Text style={[{ fontSize: ty.body, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
                  {t.sessionsSuffix}{" "}
                  <Text style={{ fontWeight: "600", color: theme.colors.foreground }}>
                    {formatExactTokens(summary.totalSessions)}
                  </Text>{" "}
                  ({formatExactTokens(summary.totalTurns)} {t.turnsSuffix})
                </Text>
                {summary.avgCostPerActiveDay !== null ? (
                  <>
                    <Text style={{ color: theme.colors.border }}>·</Text>
                    <Text style={[{ fontSize: ty.body, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
                      {t.heroPerActiveDay}{" "}
                      <Text style={{ fontWeight: "600", color: theme.colors.foreground }}>
                        {formatMoney(summary.avgCostPerActiveDay, prefs.currency)}
                      </Text>
                    </Text>
                  </>
                ) : null}
                {summary.effectiveCostPer1M !== null ? (
                  <>
                    <Text style={{ color: theme.colors.border }}>·</Text>
                    <Text style={[{ fontSize: ty.body, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
                      {t.heroEffectivePer1M}{" "}
                      <Text style={{ fontWeight: "600", color: theme.colors.foreground }}>
                        {formatMoney(summary.effectiveCostPer1M, prefs.currency)}
                      </Text>
                      {" / 1M"}
                    </Text>
                  </>
                ) : null}
              </View>
            </View>

            {/* Frameless 7-day mini weekday sparkbar */}
            {!compact ? (
              <MiniWeekdayBars
                buckets={data.last7Days}
                caption={t.miniWeekCaption}
                weekdayChars={t.weekdayShortSunSat}
                theme={theme}
              />
            ) : null}
          </View>

          {/* 2. Unified 5-Column Hairline Overview Card */}
          <View
            style={[
              getOpticalCardStyle(theme, { radius: 14 }),
              {
                flexDirection: compact ? "column" : "row",
                paddingVertical: compact ? 10 : 15,
              },
            ]}
          >
            {/* Col 1: Complement Hero (Est. Cost when Hero is Tokens; Total Tokens when Hero is Cost) */}
            <View
              style={{
                flex: 1,
                paddingHorizontal: 16,
                paddingVertical: compact ? 8 : 0,
                borderRightWidth: compact ? 0 : 1,
                borderBottomWidth: compact ? 1 : 0,
                borderColor: theme.colors.border,
                gap: 4,
              }}
            >
              <Text style={{ fontSize: ty.sub, color: theme.colors.foregroundMuted }}>
                {heroMetric === "tokens" ? t.kpiEstimatedCost : t.kpiTotalTokens}
              </Text>
              <OdometerText
                value={
                  heroMetric === "tokens"
                    ? formatMoney(summary.estimatedCostUsd, prefs.currency)
                    : formatCompactTokens(summary.totalTokens)
                }
                style={{ fontSize: ty.kpi + 1, fontWeight: "700", color: theme.colors.foreground }}
              />
              <Text numberOfLines={1} style={[{ fontSize: ty.sub, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
                {t.kpiCacheReadSub(formatCompactTokens(summary.totalCacheReadTokens))}
              </Text>
            </View>

            {/* Col 2: Cache Hit Rate + Sleek Green Bar */}
            <View
              style={{
                flex: 1,
                paddingHorizontal: 16,
                paddingVertical: compact ? 8 : 0,
                borderRightWidth: compact ? 0 : 1,
                borderBottomWidth: compact ? 1 : 0,
                borderColor: theme.colors.border,
                gap: 5,
              }}
            >
              <Text style={{ fontSize: ty.sub, color: theme.colors.foregroundMuted }}>{t.kpiCacheHit}</Text>
              <OdometerText
                value={formatPct(summary.avgCacheHitRatePct)}
                style={{ fontSize: ty.kpi + 1, fontWeight: "700", color: hitTone.fg }}
              />
              <View
                style={{
                  height: 4,
                  borderRadius: 2,
                  backgroundColor: theme.colors.surface2,
                  overflow: "hidden",
                  marginTop: 2,
                }}
              >
                <View
                  style={{
                    width: `${Math.max(0, Math.min(100, summary.avgCacheHitRatePct ?? 0))}%`,
                    height: "100%",
                    borderRadius: 2,
                    backgroundColor: hitTone.fg,
                  }}
                />
              </View>
            </View>

            {/* Col 3: Avg Decode Speed */}
            <View
              style={{
                flex: 1,
                paddingHorizontal: 16,
                paddingVertical: compact ? 8 : 0,
                borderRightWidth: compact ? 0 : 1,
                borderBottomWidth: compact ? 1 : 0,
                borderColor: theme.colors.border,
                gap: 4,
              }}
            >
              <Text style={{ fontSize: ty.sub, color: theme.colors.foregroundMuted }}>{t.overviewAvgDecode}</Text>
              <View style={{ flexDirection: "row", alignItems: "baseline", gap: 4 }}>
                <OdometerText
                  value={formatSpeed(summary.avgDecodeTokPerSec)}
                  style={{ fontSize: ty.kpi + 1, fontWeight: "700", color: theme.colors.foreground }}
                />
                {summary.avgDecodeTokPerSec !== null ? (
                  <Text style={{ fontSize: ty.sub, color: theme.colors.foregroundMuted }}>tok/s</Text>
                ) : null}
              </View>
              <Text numberOfLines={1} style={[{ fontSize: ty.sub, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
                {summary.avgTtftMs !== null
                  ? `${t.colTtftP50} ${formatDurationMs(summary.avgTtftMs)} · ${t.peakDecode} ${formatSpeed(summary.peakDecodeTokPerSec)}`
                  : summary.peakDecodeTokPerSec !== null
                    ? `${t.peakDecode} ${formatSpeed(summary.peakDecodeTokPerSec)} tok/s`
                    : "--"}
              </Text>
            </View>

            {/* Col 4: Streak */}
            <View
              style={{
                flex: 1,
                paddingHorizontal: 16,
                paddingVertical: compact ? 8 : 0,
                borderRightWidth: compact ? 0 : 1,
                borderBottomWidth: compact ? 1 : 0,
                borderColor: theme.colors.border,
                gap: 4,
              }}
            >
              <Text style={{ fontSize: ty.sub, color: theme.colors.foregroundMuted }}>{t.overviewStreak}</Text>
              <View style={{ flexDirection: "row", alignItems: "baseline", gap: 4 }}>
                <OdometerText
                  value={String(summary.streakDays)}
                  style={{ fontSize: ty.kpi + 1, fontWeight: "700", color: theme.colors.foreground }}
                />
                <Text style={{ fontSize: ty.sub, color: theme.colors.foregroundMuted }}>{t.dayUnit}</Text>
              </View>
              <Text numberOfLines={1} style={[{ fontSize: ty.sub, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
                {t.overviewLongestStreak(range === "all" ? summary.activeDays : summary.rangeActiveDays, summary.longestStreakDays)}
              </Text>
            </View>

            {/* Col 5: Calls & Active Duration */}
            <View
              style={{
                flex: 1,
                paddingHorizontal: 16,
                paddingVertical: compact ? 8 : 0,
                gap: 4,
              }}
            >
              <Text style={{ fontSize: ty.sub, color: theme.colors.foregroundMuted }}>{t.overviewCallsDuration}</Text>
              <View style={{ flexDirection: "row", alignItems: "baseline", gap: 4 }}>
                <Text style={[{ fontSize: ty.kpi + 1, fontWeight: "700", color: theme.colors.foreground }, TABULAR_NUMS]}>
                  {formatExactTokens(summary.totalToolCalls)}
                </Text>
                <Text style={{ fontSize: ty.sub, color: theme.colors.foregroundMuted }}>{t.overviewToolUnit}</Text>
              </View>
              <Text numberOfLines={1} style={[{ fontSize: ty.sub, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
                {t.kpiModelCalls(summary.totalModelCalls)} · {formatActiveDuration(summary.totalActiveDurationMs)}
              </Text>
            </View>
          </View>

          {/* 3. Provider -> Model Nested Distribution Card */}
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
                gap: 8,
                paddingHorizontal: 16,
                paddingTop: 14,
                paddingBottom: 10,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
                <Text style={{ fontSize: ty.section + 1, fontWeight: "600", color: theme.colors.foreground }}>
                  {t.providerModelTitle}
                </Text>
                <Text style={{ fontSize: ty.sub, color: theme.colors.foregroundMuted }}>
                  {t.providerModelSub}
                </Text>
              </View>
              <SegmentedControl
                options={distViewOptions}
                value={distView}
                onChange={setDistView}
                theme={theme}
                compact
              />
            </View>

            {/* Full-width tri-color overview bar */}
            <View style={{ paddingHorizontal: 16, paddingBottom: 11 }}>
              <SegmentedBar
                height={6}
                trackColor={theme.colors.surface2}
                segments={providerBarSegments}
                activeKey={hoveredProviderKey}
                onHoverKey={setHoveredProviderKey}
              />
            </View>

            {distView === "provider" ? (
              <View style={{ paddingHorizontal: 16, paddingBottom: 10 }}>
                {data.providerTotals.map((pt) => {
                  const selected = providerFilter === pt.provider;
                  const barHighlighted = hoveredProviderKey === pt.provider;
                  const tone = providerAccent(pt.provider);
                  const sharePct =
                    allProvidersTokenTotal > 0
                      ? Math.round((pt.totalTokens / allProvidersTokenTotal) * 100)
                      : 0;
                  const pHit = cacheHitTone(pt.cacheHitRatePct);
                  return (
                    <Pressable
                      key={pt.provider}
                      accessibilityRole="button"
                      onPress={() => setProviderFilter(selected ? "all" : pt.provider)}
                      onPointerEnter={() => setHoveredProviderKey(pt.provider)}
                      onPointerLeave={() =>
                        setHoveredProviderKey((cur) => (cur === pt.provider ? null : cur))
                      }
                      style={({ pressed }) => ({
                        paddingVertical: 10,
                        paddingHorizontal: selected || barHighlighted ? 10 : 0,
                        marginHorizontal: selected || barHighlighted ? -10 : 0,
                        borderRadius: selected || barHighlighted ? 10 : 0,
                        backgroundColor: selected
                          ? tone.soft
                          : barHighlighted
                            ? theme.colors.surface2
                            : "transparent",
                        borderTopWidth: 1,
                        borderTopColor: theme.colors.border,
                        gap: 6,
                        opacity: pressed ? 0.82 : 1,
                      })}
                    >
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 12,
                        }}
                      >
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, width: compact ? 124 : 156 }}>
                          <VendorBadge provider={pt.provider} theme={theme} size="md" />
                          <Text numberOfLines={1} style={{ fontSize: ty.body + 0.5, fontWeight: "600", color: theme.colors.foreground }}>
                            {pt.label}
                          </Text>
                          <Text style={[{ fontSize: ty.sub, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
                            {sharePct}%
                          </Text>
                        </View>

                        {!compact ? (
                          <View style={{ flex: 1 }}>
                            <SegmentedBar
                              height={5}
                              total={100}
                              trackColor={theme.colors.surface2}
                              segments={[{ key: pt.provider, value: sharePct, color: tone.solid }]}
                            />
                          </View>
                        ) : (
                          <View style={{ flex: 1 }} />
                        )}

                        <View style={{ flexDirection: "row", alignItems: "baseline", gap: 12 }}>
                          <Text
                            style={[
                              { fontSize: ty.body, fontWeight: "700", color: theme.colors.foreground, minWidth: 52, textAlign: "right" },
                              TABULAR_NUMS,
                            ]}
                          >
                            {formatCompactTokens(pt.totalTokens)}
                          </Text>
                          <Text
                            style={[
                              { fontSize: ty.sub, color: theme.colors.foregroundMuted, minWidth: 72, textAlign: "right" },
                              TABULAR_NUMS,
                            ]}
                          >
                            {formatMoney(pt.estimatedCostUsd, prefs.currency)}
                          </Text>
                          <Text
                            style={[
                              { fontSize: ty.sub, fontWeight: "600", color: pHit.fg, minWidth: 44, textAlign: "right" },
                              TABULAR_NUMS,
                            ]}
                          >
                            {formatPct(pt.cacheHitRatePct)}
                          </Text>
                        </View>
                      </View>

                      {/* Indented Top Models inside this provider */}
                      {pt.topModels.length > 0 ? (
                        <View style={{ paddingLeft: 32, gap: 4 }}>
                          {pt.topModels.slice(0, 2).map((tm) => (
                            <View
                              key={`${pt.provider}-${tm.modelId}`}
                              style={{
                                flexDirection: "row",
                                alignItems: "center",
                                justifyContent: "space-between",
                                gap: 8,
                              }}
                            >
                              <Text
                                numberOfLines={1}
                                style={{ fontSize: ty.sub, color: theme.colors.foregroundMuted, flex: 1 }}
                              >
                                ✦ {tm.modelLabel}
                              </Text>
                              <View style={{ flexDirection: "row", alignItems: "baseline", gap: 12 }}>
                                {!compact && tm.avgTokPerSec !== null ? (
                                  <Text
                                    style={[
                                      { fontSize: ty.sub, color: theme.colors.foregroundMuted, minWidth: 74, textAlign: "right" },
                                      TABULAR_NUMS,
                                    ]}
                                  >
                                    {formatSpeed(tm.avgTokPerSec)} tok/s
                                  </Text>
                                ) : null}
                                <Text
                                  style={[
                                    { fontSize: ty.sub, color: theme.colors.foregroundMuted, minWidth: 52, textAlign: "right" },
                                    TABULAR_NUMS,
                                  ]}
                                >
                                  {formatCompactTokens(tm.totalTokens)}
                                </Text>
                                <Text
                                  style={[
                                    { fontSize: ty.sub, color: theme.colors.foregroundMuted, minWidth: 72, textAlign: "right" },
                                    TABULAR_NUMS,
                                  ]}
                                >
                                  {formatMoney(tm.estimatedCostUsd, prefs.currency)}
                                </Text>
                                <Text
                                  style={[
                                    { fontSize: ty.sub, color: theme.colors.foregroundMuted, minWidth: 44, textAlign: "right" },
                                    TABULAR_NUMS,
                                  ]}
                                >
                                  {formatPct(tm.cacheHitRatePct)}
                                </Text>
                              </View>
                            </View>
                          ))}
                        </View>
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>
            ) : (
              <View style={{ paddingHorizontal: 16, paddingBottom: 10 }}>
                {data.modelBreakdown.slice(0, 6).map((m) => {
                  const tone = providerAccent(m.provider);
                  const mHit = cacheHitTone(m.cacheHitRatePct);
                  return (
                    <View
                      key={`${m.provider}-${m.modelId}`}
                      style={{
                        paddingVertical: 9,
                        borderTopWidth: 1,
                        borderTopColor: theme.colors.border,
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 12,
                      }}
                    >
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1, minWidth: 130 }}>
                        <VendorBadge provider={m.provider} theme={theme} size="md" />
                        <Text numberOfLines={1} style={{ fontSize: ty.body, fontWeight: "600", color: theme.colors.foreground, flexShrink: 1 }}>
                          {m.modelLabel}
                        </Text>
                        <Text style={[{ fontSize: ty.sub, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
                          {m.sharePct.toFixed(0)}%
                        </Text>
                      </View>
                      {!compact ? (
                        <View style={{ width: 140 }}>
                          <SegmentedBar
                            height={5}
                            total={100}
                            trackColor={theme.colors.surface2}
                            segments={[{ key: m.modelId, value: m.sharePct, color: tone.solid }]}
                          />
                        </View>
                      ) : null}
                      <View style={{ flexDirection: "row", alignItems: "baseline", gap: 12 }}>
                        {!compact && m.avgTokPerSec !== null ? (
                          <Text style={[{ fontSize: ty.sub, color: theme.colors.foregroundMuted, minWidth: 70, textAlign: "right" }, TABULAR_NUMS]}>
                            {formatSpeed(m.avgTokPerSec)} tok/s
                          </Text>
                        ) : null}
                        <Text style={[{ fontSize: ty.body, fontWeight: "700", color: theme.colors.foreground, minWidth: 52, textAlign: "right" }, TABULAR_NUMS]}>
                          {formatCompactTokens(m.totalTokens)}
                        </Text>
                        <Text style={[{ fontSize: ty.sub, color: theme.colors.foregroundMuted, minWidth: 72, textAlign: "right" }, TABULAR_NUMS]}>
                          {formatMoney(m.estimatedCostUsd, prefs.currency)}
                        </Text>
                        <Text style={[{ fontSize: ty.sub, fontWeight: "600", color: mHit.fg, minWidth: 44, textAlign: "right" }, TABULAR_NUMS]}>
                          {formatPct(m.cacheHitRatePct)}
                        </Text>
                      </View>
                    </View>
                  );
                })}
              </View>
            )}
          </View>

          {/* 4. Trend Chart (Left 64%) + Synchronized Breakdown (Right 36%) */}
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
                gap: 8,
                paddingHorizontal: 16,
                paddingVertical: 12,
                borderBottomWidth: 1,
                borderBottomColor: theme.colors.border,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <Text style={{ fontSize: ty.section + 1, fontWeight: "600", color: theme.colors.foreground }}>
                  {t.trendTitle}
                </Text>
                <SegmentedControl
                  options={trendMetricOptions}
                  value={trendMetric}
                  onChange={setTrendMetric}
                  theme={theme}
                  compact
                />
              </View>
              {trendMetric === "tokens" ? (
                <SegmentedControl
                  options={barModeOptions}
                  value={barMode}
                  onChange={setBarMode}
                  theme={theme}
                  compact
                />
              ) : null}
            </View>

            <View style={{ flexDirection: compact ? "column" : "row" }}>
              {/* Left 64%: Clean Stacked Bar Chart */}
              <View
                style={{
                  flex: 1.72,
                  padding: 16,
                  borderRightWidth: compact ? 0 : 1,
                  borderBottomWidth: compact ? 1 : 0,
                  borderColor: theme.colors.border,
                  gap: 10,
                }}
              >
                <DailyBarChart
                  buckets={overviewTrendBuckets}
                  mode={trendMetric === "tokens" ? barMode : "provider"}
                  metric={trendMetric}
                  currency={prefs.currency}
                  height={168}
                  theme={theme}
                  selectedDate={selectedDayBucket?.date ?? null}
                  onSelectDate={setSelectedBarDate}
                  weekdayLabels={t.weekdayFullMonSun}
                  cacheLegendLabels={{
                    cacheRead: t.cacheRead,
                    uncached: t.uncachedInput,
                    output: t.output,
                  }}
                  requestsUnit={t.colRequests}
                />
                <ChartLegendBar
                  mode={trendMetric === "tokens" ? barMode : "provider"}
                  metric={trendMetric}
                  providerFilter={providerFilter}
                  onToggleProvider={setProviderFilter}
                  t={t}
                  theme={theme}
                />
              </View>

              {/* Right 36%: Synchronized Breakdown + Selected Day Summary */}
              <View
                style={{
                  flex: 1,
                  padding: 14,
                  justifyContent: "space-between",
                  gap: 12,
                }}
              >
                <View style={{ gap: 10 }}>
                  {data.providerTotals
                    .filter((pt) => providerFilter === "all" || pt.provider === providerFilter)
                    .map((pt) => {
                      const tone = providerAccent(pt.provider);
                      const sharePct =
                        allProvidersTokenTotal > 0
                          ? Math.round((pt.totalTokens / allProvidersTokenTotal) * 100)
                          : 0;
                      const primaryVal =
                        trendMetric === "cost"
                          ? formatMoney(pt.estimatedCostUsd, prefs.currency)
                          : trendMetric === "requests"
                            ? formatExactTokens(pt.requests)
                            : formatCompactTokens(pt.totalTokens);
                      return (
                        <View key={pt.provider} style={{ gap: 2 }}>
                          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                            <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
                              <VendorBadge provider={pt.provider} theme={theme} size="xs" />
                              <Text style={{ fontSize: ty.body, fontWeight: "600", color: theme.colors.foreground }}>
                                {pt.label}
                              </Text>
                            </View>
                            <Text style={[{ fontSize: ty.body, fontWeight: "700", color: theme.colors.foreground }, TABULAR_NUMS]}>
                              {primaryVal}
                            </Text>
                          </View>
                          <Text
                            numberOfLines={1}
                            style={[{ fontSize: ty.micro + 0.5, color: theme.colors.foregroundMuted, paddingLeft: 21 }, TABULAR_NUMS]}
                          >
                            {t.requestsCount(pt.requests)} · {formatMoney(pt.estimatedCostUsd, prefs.currency)}
                            {pt.avgTokPerSec ? ` · ${formatSpeed(pt.avgTokPerSec)} tok/s` : ""} ·{" "}
                            {formatPct(pt.cacheHitRatePct)} · {sharePct}%
                          </Text>
                        </View>
                      );
                    })}
                </View>

                {selectedDayBucket ? (
                  <View
                    style={{
                      paddingHorizontal: 11,
                      paddingVertical: 9,
                      borderRadius: 9,
                      backgroundColor: theme.colors.surface0,
                      borderWidth: 1,
                      borderColor: theme.colors.border,
                      gap: 3,
                    }}
                  >
                    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                      <Text style={[{ fontSize: ty.sub, fontWeight: "700", color: theme.colors.foreground }, TABULAR_NUMS]}>
                        {t.selectedPrefix} · {formatDateLabel(selectedDayBucket.date, t.weekdayFullMonSun)}
                      </Text>
                      <Text style={[{ fontSize: ty.sub, fontWeight: "700", color: ACCENT.blue }, TABULAR_NUMS]}>
                        {trendMetric === "cost"
                          ? formatMoney(selectedDayBucket.estimatedCostUsd, prefs.currency)
                          : trendMetric === "requests"
                            ? formatExactTokens(selectedDayBucket.requests)
                            : formatCompactTokens(selectedDayBucket.totalTokens)}
                      </Text>
                    </View>
                    <Text style={[{ fontSize: ty.micro + 0.5, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
                      {selectedDayBucket.sessions} {t.sessionsSuffix} · {t.kpiEstimatedCost}{" "}
                      {formatMoney(selectedDayBucket.estimatedCostUsd, prefs.currency)} · {t.cacheHitRate}{" "}
                      {formatPct(selectedDayBucket.cacheHitRatePct)}
                    </Text>
                  </View>
                ) : null}
              </View>
            </View>
          </View>

          {/* 5. Full-Width 48-Week Restrained-Blue Square Activity Heatmap */}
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
                gap: 8,
                paddingHorizontal: 16,
                paddingTop: 14,
                paddingBottom: 10,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
                <Text style={{ fontSize: ty.section + 1, fontWeight: "600", color: theme.colors.foreground }}>
                  {t.heatmapTitle}
                </Text>
                <Text style={[{ fontSize: ty.sub, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
                  {t.heatmapSubtitle(
                    heatmapWeeksCount,
                    summary.activeDays,
                    heatmapMetric === "sessions"
                      ? `${summary.peakDailySessions} ${t.sessionsSuffix}`
                      : heatmapMetric === "cost"
                        ? formatMoney(summary.peakDailyCost, prefs.currency)
                        : formatCompactTokens(summary.peakDailyTokens),
                  )}
                </Text>
              </View>
              <SegmentedControl
                options={heatmapModeOptions}
                value={heatmapMetric}
                onChange={setHeatmapMetric}
                theme={theme}
                compact
              />
            </View>

            <View style={{ paddingHorizontal: 16, paddingBottom: 12 }}>
              <ActivityHeatmap
                cells={data.heatmap}
                metric={heatmapMetric}
                theme={theme}
                weekdays={t.weekdays}
                monthShort={t.monthShort}
                selectedDate={activeHeatmapCell?.date ?? null}
                onSelectDate={setSelectedHeatmapDate}
                lessLabel={t.heatmapLess}
                moreLabel={t.heatmapMore}
                hintLabel={t.heatmapHint}
                compact={compact}
              />
            </View>

            {/* Integrated hairline footer inside heatmap card */}
            {activeHeatmapCell ? (
              <View
                style={{
                  borderTopWidth: 1,
                  borderTopColor: theme.colors.border,
                  paddingHorizontal: 16,
                  paddingVertical: 10,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: 8,
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "baseline", flexWrap: "wrap", gap: 12 }}>
                  <Text style={[{ fontSize: ty.body, fontWeight: "600", color: theme.colors.foreground }, TABULAR_NUMS]}>
                    {formatDateLabel(activeHeatmapCell.date, t.weekdayFullMonSun)}
                  </Text>
                  <Text style={[{ fontSize: ty.section + 1, fontWeight: "700", color: theme.colors.foreground }, TABULAR_NUMS]}>
                    {formatCompactTokens(activeHeatmapCell.tokens)} toks
                  </Text>
                  <Text style={[{ fontSize: ty.sub, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
                    {formatMoney(activeHeatmapCell.cost, prefs.currency)} · {activeHeatmapCell.sessions}{" "}
                    {t.sessionsSuffix}
                    {activeHeatmapCell.cacheHitRatePct !== null
                      ? ` · ${t.cacheHitRate} ${formatPct(activeHeatmapCell.cacheHitRatePct)}`
                      : ""}
                  </Text>
                </View>

                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    const targetDate = activeHeatmapCell.date;
                    if (sessionDateFilter === targetDate) {
                      setSessionDateFilter(null);
                      return;
                    }
                    setSessionDateFilter(targetDate);
                    if (
                      range !== "all" &&
                      ((data.rangeStartDate && targetDate < data.rangeStartDate) ||
                        targetDate > data.rangeEndDate)
                    ) {
                      setRange("all");
                    }
                  }}
                >
                  <Text style={{ fontSize: ty.sub, fontWeight: "600", color: ACCENT.blue }}>
                    {sessionDateFilter === activeHeatmapCell.date ? t.clearDayFilter : t.filterByDayAction}
                  </Text>
                </Pressable>
              </View>
            ) : null}
          </View>

          {/* 6. Full-Width 5-Category Token Composition Card */}
          <View
            style={[
              getOpticalCardStyle(theme, { radius: 14 }),
              {
                padding: 16,
                gap: 10,
              },
            ]}
          >
            <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
              <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
                <Text style={{ fontSize: ty.section + 1, fontWeight: "600", color: theme.colors.foreground }}>
                  {t.tokenCompTitle}
                </Text>
                <Text style={{ fontSize: ty.sub, color: theme.colors.foregroundMuted }}>
                  {t.tokenCompSub}
                </Text>
              </View>
              <Text style={[{ fontSize: ty.sub, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
                {formatExactTokens(summary.totalTokens)} toks
              </Text>
            </View>

            {tokenCompData ? (
              <>
                <SegmentedBar
                  height={10}
                  trackColor={theme.colors.surface2}
                  segments={tokenCompData.segments}
                />
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 16 }}>
                  {tokenCompData.items.map((c) => {
                    const pct = tokenCompData.compSum > 0 ? (c.value / tokenCompData.compSum) * 100 : 0;
                    return (
                      <View key={c.key} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c.color }} />
                        <Text style={[{ fontSize: ty.sub, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
                          {c.label}{" "}
                          <Text style={{ fontWeight: "700", color: theme.colors.foreground }}>
                            {formatCompactTokens(c.value)}
                          </Text>{" "}
                          {pct > 0 && pct < 0.1 ? "<0.1%" : `${pct.toFixed(1)}%`}
                        </Text>
                      </View>
                    );
                  })}
                </View>
              </>
            ) : null}
          </View>

          {/* 7. Memoized Session History Card */}
          <SessionListCard
            sessions={data.sessions}
            totalSessions={summary.totalSessions}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            sortBy={sortBy}
            onSortChange={setSortBy}
            dateFilter={sessionDateFilter}
            onClearDateFilter={handleClearDateFilter}
            selectedSessionId={drawerSessionId}
            onOpenSession={handleOpenSessionDrawer}
            currency={prefs.currency}
            compact={compact}
            t={t}
            ty={ty}
            theme={theme}
          />
        </View>
      ) : null}

      {/* =================================================================== */}
      {/* TAB 3: DAILY TRENDS & USAGE HABITS                                  */}
      {/* =================================================================== */}
      {tab === "activity" && data && summary ? (
        <View style={{ gap: 15 }}>
          {/* 30-Day Trend Chart */}
          <View
            style={[
              getOpticalCardStyle(theme, { radius: 14 }),
              {
                padding: 16,
                gap: 12,
              },
            ]}
          >
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <Text style={{ fontSize: ty.section + 1, fontWeight: "600", color: theme.colors.foreground }}>
                  {t.chart30DayTitle}
                </Text>
                <SegmentedControl
                  options={trendMetricOptions}
                  value={trendMetric}
                  onChange={setTrendMetric}
                  theme={theme}
                  compact
                />
              </View>
              {trendMetric === "tokens" ? (
                <SegmentedControl
                  options={barModeOptions}
                  value={barMode}
                  onChange={setBarMode}
                  theme={theme}
                  compact
                />
              ) : null}
            </View>

            <DailyBarChart
              buckets={data.last30Days}
              mode={trendMetric === "tokens" ? barMode : "provider"}
              metric={trendMetric}
              currency={prefs.currency}
              height={176}
              theme={theme}
              selectedDate={selectedDayBucket?.date ?? null}
              onSelectDate={setSelectedBarDate}
              weekdayLabels={t.weekdayFullMonSun}
              cacheLegendLabels={{
                cacheRead: t.cacheRead,
                uncached: t.uncachedInput,
                output: t.output,
              }}
              requestsUnit={t.colRequests}
            />
            <ChartLegendBar
              mode={trendMetric === "tokens" ? barMode : "provider"}
              metric={trendMetric}
              providerFilter={providerFilter}
              onToggleProvider={setProviderFilter}
              t={t}
              theme={theme}
            />

            {selectedDayBucket ? (
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: 6,
                  paddingHorizontal: 11,
                  paddingVertical: 8,
                  borderRadius: 9,
                  backgroundColor: theme.colors.surface0,
                  borderWidth: 1,
                  borderColor: theme.colors.border,
                }}
              >
                <Text style={[{ fontSize: ty.body, fontWeight: "700", color: theme.colors.foreground }, TABULAR_NUMS]}>
                  {formatDateLabel(selectedDayBucket.date, t.weekdayFullMonSun)}
                </Text>
                <Text style={[{ fontSize: ty.sub, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
                  {selectedDayBucket.sessions} {t.sessionsSuffix} · {formatCompactTokens(selectedDayBucket.totalTokens)} toks ·{" "}
                  {t.cacheHitRate} {formatPct(selectedDayBucket.cacheHitRatePct)} ·{" "}
                  {formatMoney(selectedDayBucket.estimatedCostUsd, prefs.currency)}
                </Text>
              </View>
            ) : null}
          </View>

          {/* Usage Habits & Weekday Rhythm Card */}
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
                paddingHorizontal: 16,
                paddingVertical: 13,
                borderBottomWidth: 1,
                borderBottomColor: theme.colors.border,
              }}
            >
              <Text style={{ fontSize: ty.section + 1, fontWeight: "600", color: theme.colors.foreground }}>
                {t.habitsTitle}
              </Text>
              <Text style={{ fontSize: ty.sub, color: theme.colors.foregroundMuted }}>
                {rangePrefixLabel(range, t)}
              </Text>
            </View>

            <View
              style={{
                flexDirection: compact ? "column" : "row",
                borderBottomWidth: 1,
                borderBottomColor: theme.colors.border,
                paddingVertical: compact ? 8 : 14,
              }}
            >
              <View
                style={{
                  flex: 1,
                  paddingHorizontal: 16,
                  paddingVertical: compact ? 6 : 0,
                  borderRightWidth: compact ? 0 : 1,
                  borderBottomWidth: compact ? 1 : 0,
                  borderColor: theme.colors.border,
                  gap: 4,
                }}
              >
                <Text style={{ fontSize: ty.sub, color: theme.colors.foregroundMuted }}>{t.habitsMostProductive}</Text>
                <Text style={{ fontSize: ty.kpi, fontWeight: "700", color: theme.colors.foreground }}>
                  {topWeekday && topWeekday.totalTokens > 0
                    ? t.weekdayFullMonSun[topWeekday.dayIndex]
                    : "--"}
                </Text>
                <Text style={[{ fontSize: ty.sub, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
                  {topWeekday && topWeekday.totalTokens > 0
                    ? `${formatCompactTokens(topWeekday.totalTokens)} toks · ${t.habitsShareOfTotal(topWeekday.sharePct)}`
                    : "--"}
                </Text>
              </View>

              <View
                style={{
                  flex: 1,
                  paddingHorizontal: 16,
                  paddingVertical: compact ? 6 : 0,
                  borderRightWidth: compact ? 0 : 1,
                  borderBottomWidth: compact ? 1 : 0,
                  borderColor: theme.colors.border,
                  gap: 4,
                }}
              >
                <Text style={{ fontSize: ty.sub, color: theme.colors.foregroundMuted }}>{t.habitsPeakDay}</Text>
                <Text style={[{ fontSize: ty.kpi, fontWeight: "700", color: theme.colors.foreground }, TABULAR_NUMS]}>
                  {summary.peakDayTokens > 0 ? `${formatCompactTokens(summary.peakDayTokens)} toks` : "--"}
                </Text>
                <Text style={[{ fontSize: ty.sub, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
                  {summary.peakDayDate
                    ? `${summary.peakDayDate} · ${formatMoney(summary.peakDayCost, prefs.currency)} · ${summary.peakDaySessions} ${t.sessionsSuffix}`
                    : "--"}
                </Text>
              </View>

              <View
                style={{
                  flex: 1,
                  paddingHorizontal: 16,
                  paddingVertical: compact ? 6 : 0,
                  gap: 4,
                }}
              >
                <Text style={{ fontSize: ty.sub, color: theme.colors.foregroundMuted }}>{t.habitsSavingsRate}</Text>
                <Text style={[{ fontSize: ty.kpi, fontWeight: "700", color: ACCENT.emerald }, TABULAR_NUMS]}>
                  {formatPct(summary.cacheSavingsRatePct)}
                </Text>
                <Text style={[{ fontSize: ty.sub, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
                  {t.cacheSaved} ~{formatMoney(summary.cacheSavingsUsd, prefs.currency)} ({formatMoney(summary.estimatedCostUsd, prefs.currency)})
                </Text>
              </View>
            </View>

            <View style={{ padding: 16, gap: 10 }}>
              <Text style={{ fontSize: ty.sub, fontWeight: "500", color: theme.colors.foregroundMuted }}>
                {t.habitsByWeekday}
              </Text>
              <WeekdayDistributionChart
                buckets={data.weekdayDistribution}
                dayLabels={t.weekdayMonSun}
                currency={prefs.currency}
                theme={theme}
              />
            </View>
          </View>

          {/* Weekly 4-Week Rollup */}
          <View
            style={[
              getOpticalCardStyle(theme, { radius: 14 }),
              {
                padding: 16,
                gap: 10,
              },
            ]}
          >
            <Text style={{ fontSize: ty.section + 1, fontWeight: "600", color: theme.colors.foreground }}>
              {t.weeklySummaryTitle}
            </Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
              {weeklyRollups.map((wk) => (
                <View
                  key={wk.index}
                  style={{
                    flex: 1,
                    minWidth: compact ? "46%" : 190,
                    padding: 12,
                    borderRadius: 11,
                    backgroundColor: theme.colors.surface0,
                    borderWidth: 1,
                    borderColor: theme.colors.border,
                    gap: 5,
                  }}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                    <Text style={{ fontSize: ty.body, fontWeight: "700", color: theme.colors.foreground }}>
                      {t.weekLabel(wk.index)}
                    </Text>
                    <Text style={[{ fontSize: ty.micro + 0.5, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
                      {wk.range}
                    </Text>
                  </View>
                  <Text style={[{ fontSize: ty.kpi, fontWeight: "700", color: theme.colors.foreground }, TABULAR_NUMS]}>
                    {formatCompactTokens(wk.tokens)}
                  </Text>
                  <Text style={[{ fontSize: ty.sub, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
                    {wk.sessions} {t.sessionsSuffix} · {formatMoney(wk.cost, prefs.currency)}
                  </Text>
                  <SegmentedBar
                    height={4.5}
                    trackColor={theme.colors.surface2}
                    segments={wk.segments}
                  />
                </View>
              ))}
            </View>
          </View>

          {/* Crisp Right-Aligned Multi-Column Daily Detail Table */}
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
                paddingHorizontal: 16,
                paddingVertical: 13,
                borderBottomWidth: 1,
                borderBottomColor: theme.colors.border,
              }}
            >
              <Text style={{ fontSize: ty.section + 1, fontWeight: "600", color: theme.colors.foreground }}>
                {t.dailyTableTitle}
              </Text>
              <Text style={{ fontSize: ty.sub, color: theme.colors.foregroundMuted }}>
                {t.chart30DayTitle}
              </Text>
            </View>

            {/* Table Header */}
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                paddingHorizontal: 16,
                paddingVertical: 8,
                backgroundColor: theme.colors.surface0,
                borderBottomWidth: 1,
                borderBottomColor: theme.colors.border,
                gap: 8,
              }}
            >
              <Text style={{ width: 90, fontSize: ty.micro + 0.5, fontWeight: "600", color: theme.colors.foregroundMuted }}>
                {t.colDate}
              </Text>
              {!compact ? (
                <Text style={{ width: 76, fontSize: ty.micro + 0.5, fontWeight: "600", color: theme.colors.foregroundMuted }}>
                  {t.colProviderSplit}
                </Text>
              ) : null}
              <Text style={{ flex: 1, fontSize: ty.micro + 0.5, fontWeight: "600", color: theme.colors.foregroundMuted, textAlign: "right" }}>
                {t.colTotal}
              </Text>
              {!compact ? (
                <>
                  <Text style={{ flex: 1, fontSize: ty.micro + 0.5, fontWeight: "600", color: theme.colors.foregroundMuted, textAlign: "right" }}>
                    {t.colCacheRead}
                  </Text>
                  <Text style={{ flex: 1, fontSize: ty.micro + 0.5, fontWeight: "600", color: theme.colors.foregroundMuted, textAlign: "right" }}>
                    {t.colUncached}
                  </Text>
                  <Text style={{ flex: 0.8, fontSize: ty.micro + 0.5, fontWeight: "600", color: theme.colors.foregroundMuted, textAlign: "right" }}>
                    {t.colOutput}
                  </Text>
                </>
              ) : null}
              <Text style={{ width: 52, fontSize: ty.micro + 0.5, fontWeight: "600", color: theme.colors.foregroundMuted, textAlign: "right" }}>
                {t.colCacheHit}
              </Text>
              <Text style={{ width: 78, fontSize: ty.micro + 0.5, fontWeight: "600", color: theme.colors.foregroundMuted, textAlign: "right" }}>
                {t.colCost}
              </Text>
              <Text style={{ width: 42, fontSize: ty.micro + 0.5, fontWeight: "600", color: theme.colors.foregroundMuted, textAlign: "right" }}>
                {t.colSessions}
              </Text>
            </View>

            {activeDailyRows.map(({ day: d, segments }, idx) => {
                const dHitTone = cacheHitTone(d.cacheHitRatePct);
                return (
                  <View
                    key={d.date}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      paddingHorizontal: 16,
                      paddingVertical: 10,
                      borderTopWidth: idx === 0 ? 0 : 1,
                      borderTopColor: theme.colors.border,
                      gap: 8,
                    }}
                  >
                    <Text style={[{ width: 90, fontSize: ty.body, fontWeight: "600", color: theme.colors.foreground }, TABULAR_NUMS]}>
                      {d.date}
                    </Text>
                    {!compact ? (
                      <View style={{ width: 76 }}>
                        <SegmentedBar
                          height={4.5}
                          trackColor={theme.colors.surface2}
                          segments={segments}
                        />
                      </View>
                    ) : null}
                    <Text style={[{ flex: 1, fontSize: ty.body, fontWeight: "700", color: theme.colors.foreground, textAlign: "right" }, TABULAR_NUMS]}>
                      {formatCompactTokens(d.totalTokens)}
                    </Text>
                    {!compact ? (
                      <>
                        <Text style={[{ flex: 1, fontSize: ty.sub, color: theme.colors.foregroundMuted, textAlign: "right" }, TABULAR_NUMS]}>
                          {formatCompactTokens(d.cacheReadTokens)}
                        </Text>
                        <Text style={[{ flex: 1, fontSize: ty.sub, color: theme.colors.foregroundMuted, textAlign: "right" }, TABULAR_NUMS]}>
                          {formatCompactTokens(d.uncachedInputTokens + d.cacheWriteTokens)}
                        </Text>
                        <Text style={[{ flex: 0.8, fontSize: ty.sub, color: theme.colors.foregroundMuted, textAlign: "right" }, TABULAR_NUMS]}>
                          {formatCompactTokens(d.outputTokens)}
                        </Text>
                      </>
                    ) : null}
                    <Text style={[{ width: 52, fontSize: ty.sub, fontWeight: "600", color: dHitTone.fg, textAlign: "right" }, TABULAR_NUMS]}>
                      {formatPct(d.cacheHitRatePct)}
                    </Text>
                    <Text style={[{ width: 78, fontSize: ty.sub, color: theme.colors.foreground, textAlign: "right" }, TABULAR_NUMS]}>
                      {formatMoney(d.estimatedCostUsd, prefs.currency)}
                    </Text>
                    <Text style={[{ width: 42, fontSize: ty.sub, color: theme.colors.foregroundMuted, textAlign: "right" }, TABULAR_NUMS]}>
                      {d.sessions}
                    </Text>
                  </View>
                );
              })}
          </View>
        </View>
      ) : null}

      {/* =================================================================== */}
      {/* TAB 4: MODELS & SPEED LEADERBOARD                                   */}
      {/* =================================================================== */}
      {tab === "models" && data ? (
        <View style={{ gap: 15 }}>
          {/* Model Speed & Efficiency Leaderboard Card */}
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
                gap: 8,
                paddingHorizontal: 16,
                paddingVertical: 14,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
                <Text style={{ fontSize: ty.section + 1, fontWeight: "600", color: theme.colors.foreground }}>
                  {t.speedBoardTitle}
                </Text>
                <Text style={{ fontSize: ty.sub, color: theme.colors.foregroundMuted }}>
                  {t.speedBoardSub}
                </Text>
              </View>
              <SegmentedControl
                options={modelSortOptions}
                value={modelSort}
                onChange={setModelSort}
                theme={theme}
                compact
              />
            </View>

            {sortedModels.length > 0 ? (
              <View style={{ paddingHorizontal: 16, paddingBottom: 12 }}>
                <SegmentedBar
                  height={7}
                  trackColor={theme.colors.surface2}
                  segments={modelBarSegments}
                />
              </View>
            ) : null}

            {sortedModels.length === 0 ? (
              <Text style={{ fontSize: ty.body, color: theme.colors.foregroundMuted, padding: 16 }}>
                {t.noMatchingSessions}
              </Text>
            ) : (
              <>
                {/* Table Header */}
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    paddingHorizontal: 16,
                    paddingVertical: 8,
                    backgroundColor: theme.colors.surface0,
                    borderTopWidth: 1,
                    borderBottomWidth: 1,
                    borderColor: theme.colors.border,
                    gap: 10,
                  }}
                >
                  <Text style={{ flex: 1.5, fontSize: ty.micro + 0.5, fontWeight: "600", color: theme.colors.foregroundMuted }}>
                    {t.colModel}
                  </Text>
                  <Text style={{ width: 82, fontSize: ty.micro + 0.5, fontWeight: "600", color: theme.colors.foregroundMuted }}>
                    {t.colProvider}
                  </Text>
                  <Text style={{ flex: 1.3, fontSize: ty.micro + 0.5, fontWeight: "600", color: theme.colors.foregroundMuted, textAlign: "right" }}>
                    {t.colDecodeSpeed}
                  </Text>
                  {!compact ? (
                    <>
                      <Text style={{ width: 58, fontSize: ty.micro + 0.5, fontWeight: "600", color: theme.colors.foregroundMuted, textAlign: "right" }}>
                        {t.colCacheHit}
                      </Text>
                      <Text style={{ width: 58, fontSize: ty.micro + 0.5, fontWeight: "600", color: theme.colors.foregroundMuted, textAlign: "right" }}>
                        {t.colRequests}
                      </Text>
                      <Text style={{ width: 74, fontSize: ty.micro + 0.5, fontWeight: "600", color: theme.colors.foregroundMuted, textAlign: "right" }}>
                        {t.colPer1M}
                      </Text>
                    </>
                  ) : null}
                  <Text style={{ width: 68, fontSize: ty.micro + 0.5, fontWeight: "600", color: theme.colors.foregroundMuted, textAlign: "right" }}>
                    {t.colTotal}
                  </Text>
                </View>

                {sortedModels.map((m, idx) => {
                  const provColor = PROVIDER_COLORS[m.provider];
                  const mHitTone = cacheHitTone(m.cacheHitRatePct);
                  const speedRatio =
                    m.avgTokPerSec && maxModelSpeed > 0
                      ? Math.max(6, Math.min(100, Math.round((m.avgTokPerSec / maxModelSpeed) * 100)))
                      : 0;
                  return (
                    <View
                      key={`${m.provider}-${m.modelId}`}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        paddingHorizontal: 16,
                        paddingVertical: 11,
                        borderTopWidth: idx === 0 ? 0 : 1,
                        borderTopColor: theme.colors.border,
                        gap: 10,
                      }}
                    >
                      <View style={{ flex: 1.5, gap: 2 }}>
                        <Text numberOfLines={1} style={{ fontSize: ty.body + 0.5, fontWeight: "600", color: theme.colors.foreground }}>
                          {m.modelLabel}
                        </Text>
                        <Text numberOfLines={1} style={[{ fontSize: ty.micro + 0.5, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
                          {m.sessions} {t.sessionsSuffix} · {formatMoney(m.estimatedCostUsd, prefs.currency)} · {m.sharePct.toFixed(1)}%
                        </Text>
                      </View>

                      <View style={{ width: 82 }}>
                        <ProviderPill provider={m.provider} theme={theme} fontSize={ty.micro} />
                      </View>

                      <View
                        style={{
                          flex: 1.3,
                          flexDirection: "row",
                          alignItems: "center",
                          justifyContent: "flex-end",
                          gap: 8,
                        }}
                      >
                        {!compact && speedRatio > 0 ? (
                          <View
                            style={{
                              width: 78,
                              height: 5,
                              borderRadius: 2.5,
                              backgroundColor: theme.colors.surface2,
                              overflow: "hidden",
                            }}
                          >
                            <View
                              style={{
                                width: `${speedRatio}%`,
                                height: "100%",
                                borderRadius: 2.5,
                                backgroundColor: provColor,
                              }}
                            />
                          </View>
                        ) : null}
                        <Text
                          style={[
                            {
                              fontSize: ty.body,
                              fontWeight: "700",
                              color: m.avgTokPerSec ? theme.colors.foreground : theme.colors.foregroundMuted,
                              minWidth: 74,
                              textAlign: "right",
                            },
                            TABULAR_NUMS,
                          ]}
                        >
                          {m.avgTokPerSec ? `${formatSpeed(m.avgTokPerSec)} tok/s` : "--"}
                        </Text>
                      </View>

                      {!compact ? (
                        <>
                          <Text
                            style={[
                              { width: 58, fontSize: ty.sub, fontWeight: "600", color: mHitTone.fg, textAlign: "right" },
                              TABULAR_NUMS,
                            ]}
                          >
                            {formatPct(m.cacheHitRatePct)}
                          </Text>
                          <Text
                            style={[
                              { width: 58, fontSize: ty.sub, color: theme.colors.foregroundMuted, textAlign: "right" },
                              TABULAR_NUMS,
                            ]}
                          >
                            {formatExactTokens(m.requests)}
                          </Text>
                          <Text
                            style={[
                              { width: 74, fontSize: ty.sub, color: theme.colors.foregroundMuted, textAlign: "right" },
                              TABULAR_NUMS,
                            ]}
                          >
                            {formatMoney(m.effectiveCostPer1M, prefs.currency)}
                          </Text>
                        </>
                      ) : null}

                      <Text
                        style={[
                          { width: 68, fontSize: ty.body, fontWeight: "700", color: theme.colors.foreground, textAlign: "right" },
                          TABULAR_NUMS,
                        ]}
                      >
                        {formatCompactTokens(m.totalTokens)}
                      </Text>
                    </View>
                  );
                })}
              </>
            )}
          </View>
        </View>
      ) : null}
      </ScrollView>

      {/* V5 Floating 404px Right Slide-Over Session Detail Drawer */}
      <SessionDetailDrawer
        sessions={drawerList}
        activeSessionId={drawerSessionId}
        onSelectId={setDrawerSessionId}
        currency={prefs.currency}
        language={prefs.language}
        theme={theme}
        compact={compact}
        t={t}
      />
    </View>
  );
}
