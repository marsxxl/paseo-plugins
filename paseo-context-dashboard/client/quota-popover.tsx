import type { PluginComposerPillPopoverProps } from "@getpaseo/plugin/client";
import { Icon, ScrollView } from "@getpaseo/plugin/client/ui";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import {
  isAntigravityProvider,
  type QuotaBalanceItem,
  type QuotaTone,
  type QuotaWindowItem,
  type SessionTelemetry,
} from "../shared/contracts.js";
import type { DashboardSettings } from "../shared/settings.js";
import { SegmentedBar } from "./charts.js";
import {
  ACCENT,
  getOpticalCardStyle,
  getTypeScale,
  ProviderDotLabel,
  TABULAR_NUMS,
  TactileButton,
  TintedPill,
  VendorBadge,
  webStyle,
} from "./design.js";
import {
  formatAbsoluteResetTime,
  formatCompactTokens,
  formatCountdown,
  formatPct,
  formatShortTimestamp,
} from "./format.js";
import { getStrings, type Strings } from "./i18n.js";
import type { GlobalDashboardOpener } from "./speed-popover.js";
import { useAgentTelemetry, useDashboardPreferences } from "./use-telemetry.js";

function effectiveQuotaLevel(
  tone: QuotaTone,
  remPct: number | null,
): "danger" | "warning" | "ok" {
  if (tone === "danger" || (remPct !== null && remPct <= 15)) return "danger";
  if (tone === "warning" || (remPct !== null && remPct <= 30)) return "warning";
  return "ok";
}

function heroBarColor(tone: QuotaTone, remPct: number | null, colIdx: number): string {
  const level = effectiveQuotaLevel(tone, remPct);
  if (level === "danger") return ACCENT.red;
  if (level === "warning") return ACCENT.amber;
  return colIdx === 0 ? ACCENT.blue : ACCENT.skyStrong;
}

function secondaryBarColor(tone: QuotaTone, remPct: number | null): string {
  const level = effectiveQuotaLevel(tone, remPct);
  if (level === "danger") return ACCENT.red;
  if (level === "warning") return ACCENT.amber;
  return ACCENT.slateMid;
}

function valueTextColor(
  tone: QuotaTone,
  remPct: number | null,
  defaultColor: string,
): string {
  const level = effectiveQuotaLevel(tone, remPct);
  if (level === "danger") return ACCENT.red;
  if (level === "warning") return ACCENT.amber;
  return defaultColor;
}

function balanceBarColor(tone: QuotaTone, idx: number): string {
  if (tone === "danger") return ACCENT.red;
  if (tone === "warning") return ACCENT.amber;
  if (tone === "ok") return ACCENT.blue;
  return idx === 0 ? ACCENT.blue : ACCENT.slateMid;
}

function formatBalanceAmount(val: number | null, unit: QuotaBalanceItem["unit"]): string {
  if (val === null || !Number.isFinite(val)) return "--";
  if (unit === "usd") {
    const abs = Math.abs(val);
    if (abs > 0 && abs < 0.01) return `$${val.toFixed(4)}`;
    return `$${val.toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
  if (unit === "tokens") return formatCompactTokens(val);
  if (unit === "credits") {
    return `${Math.abs(val) >= 1_000 ? formatCompactTokens(val) : Math.round(val * 100) / 100} cr`;
  }
  return `${Math.abs(val) >= 1_000 ? formatCompactTokens(val) : Math.round(val)} req`;
}

function normalizeGroupName(raw: string): string {
  const trimmed = raw.trim();
  if (/^claude\s+and\s+gpt$/i.test(trimmed)) return "Claude & GPT";
  return trimmed;
}

interface ParsedQuotaWindow {
  window: QuotaWindowItem;
  group: string | null;
  heroLabel: string;
  compactLabel: string;
  disabled: boolean;
  rem: number | null;
  used: number | null;
}

function parseQuotaWindow(w: QuotaWindowItem, t: Strings): ParsedQuotaWindow {
  const rawLabel = (w.label || w.id || "").trim();
  const parts = rawLabel.split(/\s*·\s*/).filter(Boolean);
  let group: string | null = null;
  let disabled = false;
  let periodParts: string[] = [];

  if (parts.length >= 2) {
    group = normalizeGroupName(parts[0]!);
    for (const part of parts.slice(1)) {
      if (/^disabled$/i.test(part)) {
        disabled = true;
      } else {
        periodParts.push(part);
      }
    }
  } else {
    periodParts = parts;
  }

  const rawPeriod = periodParts.join(" · ") || rawLabel;
  const check = `${rawPeriod} ${w.id} ${w.shortLabel}`.toLowerCase();
  const rem = w.remainingPct ?? (w.usedPct !== null ? Math.max(0, 100 - w.usedPct) : null);
  const used = w.usedPct ?? (rem !== null ? Math.max(0, 100 - rem) : null);
  if (rem === null && used === null) {
    disabled = true;
  }

  let heroLabel = rawPeriod;
  let compactLabel = rawPeriod;
  if (
    /^5\s*-?\s*h(?:our)?s?$/i.test(rawPeriod) ||
    check.includes("five_hour") ||
    check.includes("5-hour") ||
    check.includes("5 hour") ||
    /\b5h\b/.test(rawPeriod.toLowerCase())
  ) {
    heroLabel = t.quotaWindow5h;
    compactLabel = "5h";
  } else if (
    /^weekly$/i.test(rawPeriod) ||
    /^7\s*d(?:ays?)?$/i.test(rawPeriod) ||
    /^每周$|^每週$/i.test(rawPeriod) ||
    check.includes("seven_day") ||
    /\bweekly\b/.test(rawPeriod.toLowerCase())
  ) {
    heroLabel = t.quotaWindowWeekly;
    compactLabel = t.quotaWindowWeekly;
  }

  return {
    window: w,
    group,
    heroLabel,
    compactLabel,
    disabled,
    rem,
    used,
  };
}

interface QuotaWindowLayout {
  heroGroup: string | null;
  heroItems: ParsedQuotaWindow[];
  secondaryGroups: Array<{ group: string | null; items: ParsedQuotaWindow[] }>;
}

function buildQuotaWindowLayout(
  windows: readonly QuotaWindowItem[],
  t: Strings,
): QuotaWindowLayout {
  const parsed = windows.map((w) => parseQuotaWindow(w, t));
  if (parsed.length === 0) {
    return { heroGroup: null, heroItems: [], secondaryGroups: [] };
  }

  const firstGroup = parsed[0]!.group;
  let heroItems: ParsedQuotaWindow[];
  let rest: ParsedQuotaWindow[];

  if (firstGroup) {
    const sameGroup = parsed.filter((p) => p.group === firstGroup);
    heroItems = sameGroup.slice(0, 2);
    const heroSet = new Set(heroItems);
    rest = parsed.filter((p) => !heroSet.has(p));
  } else {
    heroItems = parsed.slice(0, Math.min(2, parsed.length));
    rest = parsed.slice(heroItems.length);
  }

  const secondaryGroups: Array<{ group: string | null; items: ParsedQuotaWindow[] }> = [];
  for (const item of rest) {
    const last = secondaryGroups[secondaryGroups.length - 1];
    if (last && last.group === item.group) {
      last.items.push(item);
    } else {
      secondaryGroups.push({ group: item.group, items: [item] });
    }
  }

  return {
    heroGroup: firstGroup,
    heroItems,
    secondaryGroups,
  };
}

function QuotaMeter20({
  pct,
  color,
  trackColor,
}: {
  pct: number;
  color: string;
  trackColor: string;
}) {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(pct) ? pct : 0));
  return (
    <View style={{ height: 11, flexDirection: "row", gap: 2, width: "100%", marginVertical: 2 }}>
      {Array.from({ length: 20 }, (_, j) => {
        const segFill = Math.max(0, Math.min(100, ((clamped - j * 5) / 5) * 100));
        return (
          <View
            key={j}
            style={{
              flex: 1,
              height: "100%",
              borderRadius: 2,
              backgroundColor: trackColor,
              overflow: "hidden",
            }}
          >
            {segFill > 0 ? (
              <View
                style={[
                  {
                    width: `${segFill}%`,
                    height: "100%",
                    backgroundColor: color,
                  },
                  webStyle({
                    boxShadow: "inset 0 1px 0 rgba(255,255,255,0.34)",
                  }),
                ]}
              />
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

export function QuotaPopoverBody(props: {
  agentId: string;
  workspaceId: string;
  theme: PluginComposerPillPopoverProps["theme"];
  compact: boolean;
  close: () => void;
  openGlobalDashboard: GlobalDashboardOpener;
  embedded?: boolean;
}) {
  // Explicitly opened Quota popover: sync Paseo's host usage cache (read-only for manual sources like Antigravity)
  const { data, refresh } = useAgentTelemetry(props.agentId, { allowInitialQuotaFetch: true });
  const { values: prefs } = useDashboardPreferences();
  return <QuotaPopoverView {...props} data={data} refresh={refresh} prefs={prefs} />;
}

export function QuotaPopoverView({
  agentId,
  workspaceId,
  theme,
  compact,
  close,
  openGlobalDashboard,
  embedded = false,
  data,
  refresh,
  prefs,
}: {
  agentId: string;
  workspaceId: string;
  theme: PluginComposerPillPopoverProps["theme"];
  compact: boolean;
  close: () => void;
  openGlobalDashboard: GlobalDashboardOpener;
  embedded?: boolean;
  data: SessionTelemetry | null;
  refresh: (options?: { forceHostUsageRefresh?: boolean }) => Promise<void>;
  prefs: DashboardSettings;
}) {
  const [refreshing, setRefreshing] = useState(false);
  const [showAbsReset, setShowAbsReset] = useState(false);

  const t = getStrings(prefs.language);
  const ty = getTypeScale(prefs.fontDensity);
  const isEn = prefs.language === "en";
  const quota = data?.quota;

  const handleRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await refresh({ forceHostUsageRefresh: true });
    } catch {
      // ignore transient refresh error
    } finally {
      setRefreshing(false);
    }
  };

  const bodyGap = Math.max(7.5, ty.gap - 0.5);
  const pad = ty.pad + 1;

  const headerRow = (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 5.5 }}>
        <Icon name="Clock" size={13.5} color={ACCENT.blue} />
        <Text style={{ fontSize: ty.section, fontWeight: "600", color: theme.colors.foreground }}>
          {t.quotaTitle}
        </Text>
      </View>
      {data?.provider ? (
        <ProviderDotLabel
          provider={data.provider}
          suffix={quota?.planLabel}
          theme={theme}
          fontSize={ty.sub}
        />
      ) : null}
    </View>
  );

  const isAntigravity = isAntigravityProvider(data?.provider);
  const windows = quota?.windows ?? [];
  const balances = quota?.balances ?? [];
  const details = quota?.details ?? [];
  const hasQuotaData = Boolean(quota?.available && (windows.length > 0 || balances.length > 0));
  const observedTimeRaw = quota?.observedAt ? formatShortTimestamp(quota.observedAt) : "--";
  const observedLabel = observedTimeRaw !== "--" ? t.quotaObservedAt(observedTimeRaw) : null;

  const winLayout = buildQuotaWindowLayout(windows, t);
  const heroHasDanger = winLayout.heroItems.some(
    (item) => effectiveQuotaLevel(item.window.tone, item.rem) === "danger",
  );
  const heroHasWarning =
    !heroHasDanger &&
    winLayout.heroItems.some(
      (item) => effectiveQuotaLevel(item.window.tone, item.rem) === "warning",
    );
  const heroBorderColor = heroHasDanger
    ? ACCENT.redBorder
    : heroHasWarning
      ? ACCENT.amberBorder
      : undefined;
  const showHeroEyebrow = Boolean(winLayout.heroGroup || observedLabel);

  const bodySections = (
    <>
      {!hasQuotaData ? (
        <View
          style={{
            paddingHorizontal: 12,
            paddingVertical: 11,
            borderRadius: 11,
            backgroundColor: theme.colors.surface1,
            borderWidth: 1,
            borderColor: theme.colors.border,
          }}
        >
          <Text style={{ fontSize: ty.body, color: theme.colors.foregroundMuted, lineHeight: 18 }}>
            {isAntigravity ? t.quotaAgyHostCacheEmpty : t.quotaUnavailable}
          </Text>
        </View>
      ) : (
        <>
          {/* Hero Precision Instrument Card: Active Pool / Primary Windows */}
          {winLayout.heroItems.length > 0 ? (
            <View
              style={[
                getOpticalCardStyle(theme, {
                  radius: 12,
                  borderColor: heroBorderColor,
                }),
                { overflow: "hidden" },
              ]}
            >
              {showHeroEyebrow ? (
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    paddingHorizontal: 11,
                    paddingVertical: 6.5,
                    borderBottomWidth: 1,
                    borderBottomColor: theme.colors.border,
                  }}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 5.5, flexShrink: 1 }}>
                    {winLayout.heroGroup ? (
                      <>
                        {data?.provider ? (
                          <VendorBadge provider={data.provider} theme={theme} size="xs" />
                        ) : (
                          <View
                            style={{
                              width: 5.5,
                              height: 5.5,
                              borderRadius: 3,
                              backgroundColor: heroHasDanger
                                ? ACCENT.red
                                : heroHasWarning
                                  ? ACCENT.amber
                                  : ACCENT.blue,
                            }}
                          />
                        )}
                        <Text
                          numberOfLines={1}
                          style={{
                            fontSize: ty.sub,
                            fontWeight: "600",
                            color: theme.colors.foreground,
                          }}
                        >
                          {winLayout.heroGroup}
                        </Text>
                        <TintedPill
                          label={t.quotaActivePoolBadge}
                          color={ACCENT.blue}
                          backgroundColor={ACCENT.blueSoft}
                          fontSize={9}
                        />
                      </>
                    ) : (
                      <Text
                        numberOfLines={1}
                        style={{
                          fontSize: ty.sub,
                          fontWeight: "600",
                          color: theme.colors.foregroundMuted,
                        }}
                      >
                        {quota?.planLabel ?? quota?.providerLabel ?? t.quotaTitle}
                      </Text>
                    )}
                  </View>
                  {observedLabel ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => setShowAbsReset((cur) => !cur)}
                      style={({ pressed }) => [
                        {
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 3,
                          paddingHorizontal: 5.5,
                          paddingVertical: 1.5,
                          borderRadius: 5,
                          backgroundColor: showAbsReset ? ACCENT.blueSoft : "transparent",
                          opacity: pressed ? 0.72 : 1,
                        },
                        webStyle({ cursor: "pointer" }),
                      ]}
                    >
                      <Icon
                        name="RotateCcw"
                        size={9}
                        color={showAbsReset ? ACCENT.blue : theme.colors.foregroundMuted}
                      />
                      <Text
                        numberOfLines={1}
                        style={[
                          {
                            fontSize: ty.micro,
                            fontWeight: showAbsReset ? "600" : "400",
                            color: showAbsReset ? ACCENT.blue : theme.colors.foregroundMuted,
                          },
                          TABULAR_NUMS,
                        ]}
                      >
                        {observedLabel} · {showAbsReset ? (isEn ? "Clock" : "时刻") : isEn ? "Left" : "倒计时"}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              ) : null}

              <View
                style={{
                  flexDirection: winLayout.heroItems.length >= 2 ? "row" : "column",
                }}
              >
                {winLayout.heroItems.map((item, idx) => {
                  const w = item.window;
                  const countdown = showAbsReset
                    ? formatAbsoluteResetTime(w.resetsAt, prefs.language) ?? formatCountdown(w.resetsAt)
                    : formatCountdown(w.resetsAt);
                  const runsOutCountdown = formatCountdown(w.runsOutAt ?? null);
                  const hasShortfall =
                    typeof w.shortfallPct === "number" &&
                    Number.isFinite(w.shortfallPct) &&
                    w.shortfallPct > 0;
                  const barColor = heroBarColor(w.tone, item.rem, idx);
                  const numColor = valueTextColor(w.tone, item.rem, theme.colors.foreground);
                  const level = effectiveQuotaLevel(w.tone, item.rem);
                  const isTwoCol = winLayout.heroItems.length >= 2;

                  return (
                    <View
                      key={w.id}
                      style={{
                        flex: isTwoCol ? 1 : undefined,
                        paddingHorizontal: 11,
                        paddingVertical: 9.5,
                        borderLeftWidth: isTwoCol && idx > 0 ? 1 : 0,
                        borderLeftColor: theme.colors.border,
                        gap: 5,
                      }}
                    >
                      {/* Row 1: Window period label + clickable countdown <-> clock time chip */}
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 4,
                        }}
                      >
                        <Text
                          numberOfLines={1}
                          style={{
                            fontSize: ty.sub,
                            fontWeight: "600",
                            color: theme.colors.foregroundMuted,
                            flexShrink: 1,
                          }}
                        >
                          {item.heroLabel}
                        </Text>
                        {countdown ? (
                          <Pressable
                            accessibilityRole="button"
                            onPress={() => setShowAbsReset((cur) => !cur)}
                            style={({ pressed }) => [
                              {
                                flexDirection: "row",
                                alignItems: "center",
                                gap: 2.5,
                                flexShrink: 0,
                                paddingHorizontal: 4.5,
                                paddingVertical: 1,
                                borderRadius: 4.5,
                                backgroundColor: showAbsReset ? ACCENT.blueSoft : "transparent",
                                opacity: pressed ? 0.72 : 1,
                              },
                              webStyle({ cursor: "pointer" }),
                            ]}
                          >
                            <Icon
                              name="RotateCcw"
                              size={9.5}
                              color={showAbsReset ? ACCENT.blue : theme.colors.foregroundMuted}
                            />
                            <Text
                              numberOfLines={1}
                              style={[
                                {
                                  fontSize: ty.micro,
                                  fontWeight: showAbsReset ? "600" : "400",
                                  color: showAbsReset ? ACCENT.blue : theme.colors.foregroundMuted,
                                },
                                TABULAR_NUMS,
                              ]}
                            >
                              {countdown}
                            </Text>
                          </Pressable>
                        ) : null}
                      </View>

                      {/* Row 2: Hero Remaining % */}
                      <View style={{ flexDirection: "row", alignItems: "baseline", gap: 3 }}>
                        <Text
                          style={[
                            {
                              fontSize: isTwoCol ? ty.hero + 1 : ty.hero + 4,
                              fontWeight: "700",
                              letterSpacing: -0.7,
                              color: item.disabled ? theme.colors.foregroundMuted : numColor,
                            },
                            TABULAR_NUMS,
                          ]}
                        >
                          {item.disabled ? "--" : formatPct(item.rem, 0)}
                        </Text>
                        {!item.disabled ? (
                          <Text
                            style={{
                              fontSize: ty.micro,
                              fontWeight: "500",
                              color: theme.colors.foregroundMuted,
                            }}
                          >
                            {t.remaining}
                          </Text>
                        ) : null}
                      </View>

                      {/* Row 3: V5 20-Segment Calibrated Precision Meter */}
                      <QuotaMeter20
                        pct={item.disabled ? 0 : (item.rem ?? 0)}
                        color={barColor}
                        trackColor={theme.colors.surface2}
                      />

                      {/* Row 4: Quiet footnote (runs-out warning or used %) — zero duplicate remaining % */}
                      {runsOutCountdown ? (
                        <Text
                          numberOfLines={1}
                          style={[
                            {
                              fontSize: ty.micro,
                              fontWeight: "500",
                              color: level === "danger" ? ACCENT.red : ACCENT.amber,
                            },
                            TABULAR_NUMS,
                          ]}
                        >
                          {t.quotaRunsOutIn(runsOutCountdown)}
                          {hasShortfall ? ` · ${t.quotaShortfall(formatPct(w.shortfallPct ?? null, 0))}` : ""}
                        </Text>
                      ) : item.disabled ? (
                        <Text
                          numberOfLines={1}
                          style={{ fontSize: ty.micro, color: theme.colors.foregroundMuted }}
                        >
                          {t.quotaWindowDisabled}
                        </Text>
                      ) : (
                        <Text
                          numberOfLines={1}
                          style={[
                            { fontSize: ty.micro, color: theme.colors.foregroundMuted },
                            TABULAR_NUMS,
                          ]}
                        >
                          {t.usedLabel} {formatPct(item.used, 0)}
                          {hasShortfall ? ` · ${t.quotaShortfall(formatPct(w.shortfallPct ?? null, 0))}` : ""}
                        </Text>
                      )}
                    </View>
                  );
                })}
              </View>
            </View>
          ) : null}

          {/* Secondary Compact Meter Card: Other Model Pools / Scoped Windows */}
          {winLayout.secondaryGroups.length > 0 ? (
            <View
              style={[
                getOpticalCardStyle(theme, { radius: 11 }),
                { overflow: "hidden" },
              ]}
            >
              {winLayout.secondaryGroups.map((grp, gIdx) => (
                <View key={grp.group ?? `extra-${gIdx}`}>
                  {grp.group ? (
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                        paddingHorizontal: 11,
                        paddingVertical: 5.5,
                        backgroundColor: theme.colors.surface2,
                        borderTopWidth: gIdx === 0 ? 0 : 1,
                        borderTopColor: theme.colors.border,
                      }}
                    >
                      <Text
                        numberOfLines={1}
                        style={{
                          fontSize: ty.micro + 0.5,
                          fontWeight: "600",
                          color: theme.colors.foregroundMuted,
                        }}
                      >
                        {grp.group}
                      </Text>
                      <Text style={{ fontSize: 9.5, color: theme.colors.foregroundMuted }}>
                        {t.quotaOtherPoolsLabel}
                      </Text>
                    </View>
                  ) : null}

                  {grp.items.map((item, iIdx) => {
                    const w = item.window;
                    const countdown = showAbsReset
                      ? formatAbsoluteResetTime(w.resetsAt, prefs.language) ?? formatCountdown(w.resetsAt)
                      : formatCountdown(w.resetsAt);
                    const runsOutCountdown = formatCountdown(w.runsOutAt ?? null);
                    const barColor = secondaryBarColor(w.tone, item.rem);
                    const valColor = valueTextColor(
                      w.tone,
                      item.rem,
                      item.disabled ? theme.colors.foregroundMuted : theme.colors.foreground,
                    );
                    const needBorderTop = Boolean(grp.group) || gIdx > 0 || iIdx > 0;
                    const hasMetaRow = Boolean(countdown || runsOutCountdown || item.disabled);

                    return (
                      <View
                        key={w.id}
                        style={{
                          paddingHorizontal: 11,
                          paddingVertical: 7,
                          borderTopWidth: needBorderTop ? 1 : 0,
                          borderTopColor: theme.colors.border,
                          gap: 3.5,
                        }}
                      >
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 9 }}>
                          <Text
                            numberOfLines={1}
                            style={{
                              width: 64,
                              fontSize: ty.sub,
                              fontWeight: "500",
                              color: theme.colors.foregroundMuted,
                            }}
                          >
                            {item.compactLabel}
                          </Text>
                          <View style={{ flex: 1 }}>
                            <SegmentedBar
                              height={4}
                              total={100}
                              trackColor={theme.colors.surface2}
                              segments={[{ key: w.id, value: item.rem ?? 0, color: barColor }]}
                            />
                          </View>
                          <Text
                            style={[
                              {
                                minWidth: 38,
                                textAlign: "right",
                                fontSize: ty.body + 0.5,
                                fontWeight: "700",
                                color: valColor,
                              },
                              TABULAR_NUMS,
                            ]}
                          >
                            {item.disabled ? "--" : formatPct(item.rem, 0)}
                          </Text>
                        </View>

                        {hasMetaRow ? (
                          <View
                            style={{
                              flexDirection: "row",
                              alignItems: "center",
                              justifyContent: "space-between",
                              paddingLeft: 73,
                              gap: 8,
                            }}
                          >
                            <Text
                              numberOfLines={1}
                              style={[
                                {
                                  fontSize: 9.5,
                                  color: runsOutCountdown
                                    ? effectiveQuotaLevel(w.tone, item.rem) === "danger"
                                      ? ACCENT.red
                                      : ACCENT.amber
                                    : theme.colors.foregroundMuted,
                                },
                                TABULAR_NUMS,
                              ]}
                            >
                              {runsOutCountdown
                                ? t.quotaRunsOutIn(runsOutCountdown)
                                : item.disabled
                                  ? t.quotaWindowDisabled
                                  : ""}
                            </Text>
                            {countdown ? (
                              <Text
                                numberOfLines={1}
                                style={[
                                  { fontSize: 9.5, color: showAbsReset ? ACCENT.blue : theme.colors.foregroundMuted },
                                  TABULAR_NUMS,
                                ]}
                              >
                                {showAbsReset ? countdown : t.resetsIn(countdown)}
                              </Text>
                            ) : null}
                          </View>
                        ) : null}
                      </View>
                    );
                  })}
                </View>
              ))}
            </View>
          ) : null}

          {/* Balances Card (Credits / USD / Tokens) */}
          {balances.length > 0 ? (
            <View
              style={[
                getOpticalCardStyle(theme, { radius: 11 }),
                { overflow: "hidden" },
              ]}
            >
              {windows.length > 0 ? (
                <View
                  style={{
                    paddingHorizontal: 11,
                    paddingVertical: 5,
                    backgroundColor: theme.colors.surface2,
                    borderBottomWidth: 1,
                    borderBottomColor: theme.colors.border,
                  }}
                >
                  <Text style={{ fontSize: ty.micro, fontWeight: "600", color: theme.colors.foregroundMuted }}>
                    {t.quotaBalancesTitle}
                  </Text>
                </View>
              ) : null}
              {balances.map((b, idx) => {
                const primaryVal = b.remaining ?? b.used;
                const countdown = formatCountdown(b.resetsAt);
                const hasLimit = b.limit !== null && Number.isFinite(b.limit) && b.limit > 0;
                const barRem =
                  hasLimit && b.limit !== null
                    ? b.remaining !== null
                      ? Math.max(0, Math.min(b.limit, b.remaining))
                      : b.used !== null
                        ? Math.max(0, b.limit - b.used)
                        : 0
                    : 0;
                const barColor = balanceBarColor(b.tone, idx);
                const numColor =
                  b.tone === "danger"
                    ? ACCENT.red
                    : b.tone === "warning"
                      ? ACCENT.amber
                      : theme.colors.foreground;
                return (
                  <View
                    key={b.id}
                    style={{
                      paddingHorizontal: 11,
                      paddingVertical: 7.5,
                      borderTopWidth: idx === 0 ? 0 : 1,
                      borderTopColor: theme.colors.border,
                      gap: 4.5,
                    }}
                  >
                    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 1 }}>
                        <Text style={{ fontSize: ty.sub, fontWeight: "600", color: theme.colors.foregroundMuted }}>
                          {b.label}
                        </Text>
                        {countdown ? (
                          <Text style={[{ fontSize: 9.5, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
                            {t.resetsIn(countdown)}
                          </Text>
                        ) : null}
                      </View>
                      <Text style={[{ fontSize: ty.body + 1, fontWeight: "700", color: numColor }, TABULAR_NUMS]}>
                        {formatBalanceAmount(primaryVal, b.unit)}
                      </Text>
                    </View>

                    {hasLimit && b.limit !== null ? (
                      <SegmentedBar
                        height={4}
                        total={b.limit}
                        trackColor={theme.colors.surface2}
                        segments={[{ key: b.id, value: barRem, color: barColor }]}
                      />
                    ) : null}

                    {b.used !== null || b.limit !== null ? (
                      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                        <Text style={[{ fontSize: 9.5, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
                          {b.used !== null ? `${t.usedLabel} ${formatBalanceAmount(b.used, b.unit)}` : ""}
                        </Text>
                        <Text style={[{ fontSize: 9.5, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
                          {b.limit !== null
                            ? `${t.quotaLimitLabel} ${formatBalanceAmount(b.limit, b.unit)}`
                            : ""}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                );
              })}
            </View>
          ) : null}

          {/* Account / Extra Details Card */}
          {details.length > 0 ? (
            <View
              style={[
                getOpticalCardStyle(theme, { radius: 11 }),
                { overflow: "hidden" },
              ]}
            >
              {details.map((d, idx) => {
                const valColor =
                  d.tone === "danger"
                    ? ACCENT.red
                    : d.tone === "warning"
                      ? ACCENT.amber
                      : d.tone === "ok"
                        ? ACCENT.emerald
                        : theme.colors.foreground;
                return (
                  <View
                    key={d.id}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                      paddingHorizontal: 11,
                      paddingVertical: 6.5,
                      borderTopWidth: idx === 0 ? 0 : 1,
                      borderTopColor: theme.colors.border,
                    }}
                  >
                    <Text style={{ fontSize: ty.micro + 0.5, color: theme.colors.foregroundMuted }}>
                      {d.label}
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={[
                        { fontSize: ty.micro + 0.5, fontWeight: "600", color: valColor, flexShrink: 1 },
                        TABULAR_NUMS,
                      ]}
                    >
                      {d.value}
                    </Text>
                  </View>
                );
              })}
            </View>
          ) : null}
        </>
      )}

      {quota?.stale && hasQuotaData ? (
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 5,
            paddingHorizontal: 8.5,
            paddingVertical: 5.5,
            borderRadius: 8,
            backgroundColor: ACCENT.amberSoft,
            borderWidth: 1,
            borderColor: ACCENT.amberBorder,
          }}
        >
          <Icon name="Clock" size={11.5} color={ACCENT.amber} />
          <Text
            style={{
              fontSize: ty.micro + 0.5,
              color: ACCENT.amber,
              flex: 1,
              lineHeight: 15,
            }}
          >
            {(() => {
              const retryDur = quota.retryAt ? formatCountdown(quota.retryAt) : null;
              return retryDur ? t.quotaStaleRetryIn(retryDur) : t.quotaStaleCached;
            })()}
          </Text>
        </View>
      ) : null}

      <Text style={{ fontSize: ty.micro, color: theme.colors.foregroundMuted, lineHeight: 14.5 }}>
        {isAntigravity ? t.quotaAgyScopeNote : t.quotaScopeNote}
      </Text>
    </>
  );

  const footerRow = (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
      <Text numberOfLines={1} style={{ fontSize: ty.micro + 0.5, color: theme.colors.foregroundMuted, flex: 1 }}>
        {data?.modelLabel ?? "--"}
      </Text>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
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
            {refreshing ? t.refreshing : t.refresh}
          </Text>
        </TactileButton>
        <TactileButton
          onPress={() => {
            close();
            openGlobalDashboard(workspaceId, agentId, "global");
          }}
          style={{
            paddingHorizontal: 8,
            paddingVertical: 4,
            borderRadius: 6.5,
            backgroundColor: ACCENT.blueSoft,
          }}
        >
          <Text style={{ fontSize: ty.sub, fontWeight: "600", color: ACCENT.blue }}>
            {t.viewDashboard}
          </Text>
        </TactileButton>
      </View>
    </View>
  );

  if (embedded) {
    return (
      <View style={{ backgroundColor: theme.colors.surface0, gap: bodyGap }}>
        {bodySections}
        <View style={{ height: 1, backgroundColor: theme.colors.border }} />
        {footerRow}
      </View>
    );
  }

  return (
    <View
      style={{
        width: compact ? "100%" : Math.min(358, ty.speedPopoverWidth + 14),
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
          paddingBottom: Math.max(7, bodyGap - 1),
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
          paddingTop: 8,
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

export function createQuotaPopover(openGlobalDashboard: GlobalDashboardOpener) {
  return function QuotaPopover(props: PluginComposerPillPopoverProps) {
    return (
      <QuotaPopoverBody
        agentId={props.agentId}
        workspaceId={props.workspaceId}
        theme={props.theme}
        compact={props.layout.compact}
        close={props.close}
        openGlobalDashboard={openGlobalDashboard}
      />
    );
  };
}
