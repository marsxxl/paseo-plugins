import type { PluginTheme } from "@getpaseo/plugin";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Animated, Platform, Pressable, Text, View, type ViewProps } from "react-native";
import { ensureDashboardMotionStyles } from "./web.js";

const CTX_SEG_THUMB_PROPS = (
  Platform.OS === "web" ? { dataSet: { ctxSegThumb: "1" } } : {}
) as Partial<ViewProps>;
import type {
  ContextTrendPoint,
  DailyBucket,
  HeatmapCell,
  WeekdayBucket,
} from "../shared/contracts.js";
import type { DisplayCurrency } from "../shared/settings.js";
import {
  ACCENT,
  getOpticalPillShadow,
  isDarkTheme,
  TABULAR_NUMS,
  webStyle,
} from "./design.js";
import {
  formatCompactTokens,
  formatExactTokens,
  formatMoney,
  formatMoneyAxisTick,
  formatPct,
} from "./format.js";
import { PROVIDER_COLORS } from "./i18n.js";

export interface BarSegment {
  key: string;
  value: number;
  color: string;
}

export const SegmentedBar = memo(function SegmentedBar({
  segments,
  total,
  height = 6,
  trackColor,
  thresholdPct,
  activeKey,
  onHoverKey,
}: {
  segments: readonly BarSegment[];
  total?: number;
  height?: number;
  trackColor: string;
  thresholdPct?: number;
  activeKey?: string | null;
  onHoverKey?: (key: string | null) => void;
}) {
  const isWeb = Platform.OS === "web";
  const [localHoverKey, setLocalHoverKey] = useState<string | null>(null);

  useEffect(() => {
    if (isWeb) ensureDashboardMotionStyles();
  }, [isWeb]);

  const { activeSegments, remainder } = useMemo(() => {
    const active = segments.filter((s) => s.value > 0);
    const segSum = active.reduce((acc, s) => acc + s.value, 0);
    const rem = total && total > segSum ? total - segSum : 0;
    return { activeSegments: active, remainder: rem };
  }, [segments, total]);

  const radius = Math.round(height / 2);
  const focusedKey = activeKey ?? localHoverKey;
  const interactive = isWeb && activeSegments.length > 1;

  return (
    <View style={{ position: "relative", height }}>
      <View
        style={{
          height,
          borderRadius: radius,
          backgroundColor: trackColor,
          flexDirection: "row",
          overflow: interactive ? "visible" : "hidden",
          gap: 1.5,
        }}
      >
        {activeSegments.map((seg, idx) => {
          const isFirst = idx === 0;
          const isLast = idx === activeSegments.length - 1 && remainder <= 0;
          const isFocused = interactive && focusedKey === seg.key;
          const isDim = interactive && focusedKey !== null && focusedKey !== seg.key;
          const webSegProps = interactive
            ? ({
                dataSet: {
                  ctxBarSeg: "1",
                  ...(isFocused ? { ctxBarActive: "1" } : {}),
                  ...(isDim ? { ctxBarDim: "1" } : {}),
                },
                onMouseEnter: () => {
                  setLocalHoverKey(seg.key);
                  onHoverKey?.(seg.key);
                },
                onMouseLeave: () => {
                  setLocalHoverKey((cur) => (cur === seg.key ? null : cur));
                  onHoverKey?.(null);
                },
              } as Record<string, unknown>)
            : {};

          return (
            <View
              key={seg.key}
              {...webSegProps}
              style={[
                {
                  flex: seg.value,
                  backgroundColor: seg.color,
                  height: "100%",
                  borderTopLeftRadius: isFirst ? radius : 1.5,
                  borderBottomLeftRadius: isFirst ? radius : 1.5,
                  borderTopRightRadius: isLast ? radius : 1.5,
                  borderBottomRightRadius: isLast ? radius : 1.5,
                },
                interactive ? webStyle({ cursor: "pointer" }) : null,
              ]}
            />
          );
        })}
        {remainder > 0 ? (
          <View style={{ flex: remainder, backgroundColor: "transparent" }} />
        ) : null}
      </View>
      {typeof thresholdPct === "number" && thresholdPct > 0 && thresholdPct < 100 ? (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            left: `${thresholdPct}%`,
            top: -1,
            bottom: -1,
            width: 1.5,
            backgroundColor: ACCENT.amber,
            opacity: 0.7,
            borderRadius: 1,
          }}
        />
      ) : null}
    </View>
  );
});

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  theme,
  compact = false,
}: {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (next: T) => void;
  theme: PluginTheme;
  compact?: boolean;
}) {
  const dark = isDarkTheme(theme);
  const isWeb = Platform.OS === "web";
  const layoutsRef = useRef<Record<string, { x: number; width: number }>>({});
  const hasInitRef = useRef(false);
  const prevValueRef = useRef<T>(value);
  const animRef = useRef<Animated.CompositeAnimation | null>(null);
  const thumbX = useRef(new Animated.Value(0)).current;
  const thumbW = useRef(new Animated.Value(0)).current;
  const [thumbReady, setThumbReady] = useState(false);
  const [webThumbRect, setWebThumbRect] = useState<{ x: number; width: number } | null>(null);
  const [webAnimate, setWebAnimate] = useState(false);
  const [pulseSlot, setPulseSlot] = useState<"" | "a" | "b">("");

  useEffect(() => {
    if (isWeb) ensureDashboardMotionStyles();
  }, [isWeb]);

  const syncThumb = useCallback(
    (targetVal: T, immediate: boolean, valueChanged = false) => {
      const rect = layoutsRef.current[targetVal];
      if (!rect || rect.width <= 0) return;

      if (isWeb) {
        const shouldAnimate = !immediate && hasInitRef.current;
        hasInitRef.current = true;
        setWebAnimate(shouldAnimate);
        setWebThumbRect((prev) =>
          prev && Math.abs(prev.x - rect.x) <= 0.5 && Math.abs(prev.width - rect.width) <= 0.5
            ? prev
            : { x: rect.x, width: rect.width },
        );
        setThumbReady(true);
        if (shouldAnimate && valueChanged) {
          setPulseSlot((prev) => (prev === "a" ? "b" : "a"));
        }
        return;
      }

      animRef.current?.stop();
      if (immediate || !hasInitRef.current) {
        thumbX.setValue(rect.x);
        thumbW.setValue(rect.width);
        hasInitRef.current = true;
        setThumbReady(true);
        return;
      }
      const nextAnim = Animated.parallel([
        Animated.spring(thumbX, {
          toValue: rect.x,
          tension: 290,
          friction: 27,
          useNativeDriver: false,
        }),
        Animated.spring(thumbW, {
          toValue: rect.width,
          tension: 290,
          friction: 27,
          useNativeDriver: false,
        }),
      ]);
      animRef.current = nextAnim;
      nextAnim.start(() => {
        if (animRef.current === nextAnim) animRef.current = null;
      });
    },
    [isWeb, thumbX, thumbW],
  );

  useEffect(() => {
    const changed = prevValueRef.current !== value;
    prevValueRef.current = value;
    syncThumb(value, false, changed);
  }, [value, syncThumb]);

  useEffect(() => {
    return () => {
      animRef.current?.stop();
    };
  }, []);

  const thumbBg = dark ? theme.colors.surface1 : "#FFFFFF";
  const pillShadow = useMemo(() => getOpticalPillShadow(theme), [theme]);
  const pulseProps = (
    isWeb && pulseSlot ? { dataSet: { ctxSegPulse: pulseSlot } } : {}
  ) as Partial<ViewProps>;

  return (
    <View
      style={[
        {
          flexDirection: "row",
          alignItems: "center",
          backgroundColor: theme.colors.surface2,
          borderRadius: 9.5,
          padding: 2.5,
          gap: 2,
          position: "relative",
        },
        webStyle({
          boxShadow: dark
            ? "inset 0 1px 2px rgba(0,0,0,0.28)"
            : "inset 0 1px 2px rgba(23,22,21,0.055)",
        }),
      ]}
    >
      {thumbReady ? (
        isWeb && webThumbRect ? (
          <View
            pointerEvents="none"
            {...CTX_SEG_THUMB_PROPS}
            style={[
              {
                position: "absolute",
                top: 2.5,
                bottom: 2.5,
                left: 0,
                width: webThumbRect.width,
              },
              webStyle({
                transform: `translate3d(${webThumbRect.x}px, 0, 0)`,
                transition: webAnimate
                  ? "transform 240ms cubic-bezier(0.22, 1.12, 0.36, 1), width 240ms cubic-bezier(0.22, 1.12, 0.36, 1)"
                  : "none",
              }),
            ]}
          >
            <View
              {...pulseProps}
              style={[
                {
                  position: "absolute",
                  top: 0,
                  right: 0,
                  bottom: 0,
                  left: 0,
                  borderRadius: 7,
                  backgroundColor: thumbBg,
                },
                pillShadow,
              ]}
            />
          </View>
        ) : (
          <Animated.View
            pointerEvents="none"
            style={[
              {
                position: "absolute",
                top: 2.5,
                bottom: 2.5,
                left: 0,
                borderRadius: 7,
                backgroundColor: thumbBg,
                width: thumbW,
                transform: [{ translateX: thumbX }],
              },
              pillShadow,
            ]}
          />
        )
      ) : null}

      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <Pressable
            key={opt.value}
            accessibilityRole="button"
            onPress={() => onChange(opt.value)}
            onLayout={(e) => {
              const { x, width } = e.nativeEvent.layout;
              const prev = layoutsRef.current[opt.value];
              if (!prev || Math.abs(prev.x - x) > 0.5 || Math.abs(prev.width - width) > 0.5) {
                layoutsRef.current[opt.value] = { x, width };
                if (opt.value === value) {
                  syncThumb(value, !hasInitRef.current);
                }
              }
            }}
            style={({ pressed }) => [
              {
                paddingHorizontal: compact ? 8.5 : 11,
                paddingVertical: compact ? 3.5 : 5,
                borderRadius: 7,
                backgroundColor: !thumbReady && active ? thumbBg : "transparent",
                opacity: pressed && !active ? 0.72 : 1,
                zIndex: 1,
              },
              webStyle({ cursor: "pointer" }),
            ]}
          >
            <Text
              numberOfLines={1}
              style={{
                fontSize: compact ? 11 : 12,
                fontWeight: active ? "600" : "500",
                color: active ? theme.colors.foreground : theme.colors.foregroundMuted,
              }}
            >
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * Interactive cross-platform trend chart with soft area bars, smooth line segments,
 * min/max scale labels, and tap-to-inspect per-request readout.
 */
export const TrendSparkline = memo(function TrendSparkline({
  values,
  pointsData,
  mode = "total",
  width,
  height = 52,
  lineColor = ACCENT.blue,
  hideFooter = false,
  compactionIndices,
  showCompactBadges = false,
  cacheLabel = "缓存",
  theme,
}: {
  values: readonly number[];
  pointsData?: readonly ContextTrendPoint[];
  mode?: "total" | "delta";
  /** Pass fixed pixel width (e.g. 118 in SpeedPopover) or omit for responsive full-width auto-fit. */
  width?: number;
  height?: number;
  lineColor?: string;
  hideFooter?: boolean;
  compactionIndices?: readonly number[];
  showCompactBadges?: boolean;
  cacheLabel?: string;
  theme: PluginTheme;
}) {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [measuredWidth, setMeasuredWidth] = useState<number>(width ?? 276);
  const chartW = width ?? Math.max(120, measuredWidth);

  const { points, maxVal, minVal } = useMemo(() => {
    if (values.length === 0) return { points: [], maxVal: 0, minVal: 0 };
    const padX = 6;
    const padY = 8;
    const innerW = Math.max(10, chartW - padX * 2);
    const innerH = Math.max(10, height - padY * 2);
    const min = Math.min(...values, 0);
    const max = Math.max(...values, 1);
    const span = Math.max(1, max - min);

    if (values.length === 1) {
      const y = padY + innerH - ((values[0] - min) / span) * innerH;
      return {
        points: [
          { x: padX, y, val: values[0] ?? 0, idx: 0 },
          { x: padX + innerW, y, val: values[0] ?? 0, idx: 0 },
        ],
        maxVal: values[0] ?? 0,
        minVal: min,
      };
    }

    return {
      points: values.map((v, i) => ({
        x: padX + (i / (values.length - 1)) * innerW,
        y: padY + innerH - ((v - min) / span) * innerH,
        val: v,
        idx: i,
      })),
      maxVal: max,
      minVal: min,
    };
  }, [values, chartW, height]);

  const activeIdx =
    selectedIdx !== null && selectedIdx < values.length ? selectedIdx : values.length - 1;
  const activeMeta = pointsData && activeIdx >= 0 ? pointsData[activeIdx] : null;

  if (points.length < 2) {
    return (
      <View
        onLayout={
          width === undefined
            ? (e) => {
                const nextW = Math.round(e.nativeEvent.layout.width);
                if (nextW > 0 && Math.abs(nextW - measuredWidth) >= 2) setMeasuredWidth(nextW);
              }
            : undefined
        }
        style={{ width: width ?? "100%", height, justifyContent: "center", alignItems: "center" }}
      >
        <View style={{ width: "100%", height: 1, backgroundColor: theme.colors.border }} />
      </View>
    );
  }

  const barStepW = Math.max(3, Math.floor((chartW - 12) / Math.max(1, values.length)) - 2);

  return (
    <View
      onLayout={
        width === undefined
          ? (e) => {
              const nextW = Math.round(e.nativeEvent.layout.width);
              if (nextW > 0 && Math.abs(nextW - measuredWidth) >= 2) setMeasuredWidth(nextW);
            }
          : undefined
      }
      style={{ width: width ?? "100%", gap: 5 }}
    >
      <View
        style={{
          width: chartW,
          height,
          position: "relative",
          overflow: "hidden",
          borderRadius: 6,
        }}
      >
        <View
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: 8,
            height: 1,
            backgroundColor: theme.colors.border,
            opacity: 0.35,
          }}
        />
        <View
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 6,
            height: 1,
            backgroundColor: theme.colors.border,
            opacity: 0.55,
          }}
        />

        {values.length > 1
          ? points.map((p, idx) => {
              const colH = Math.max(2, height - 6 - p.y);
              const isSelected = idx === selectedIdx;
              return (
                <Pressable
                  key={`col-${idx}`}
                  accessibilityRole="button"
                  onPress={() => setSelectedIdx((cur) => (cur === idx ? null : idx))}
                  style={{
                    position: "absolute",
                    left: Math.max(0, p.x - barStepW / 2),
                    top: 0,
                    width: Math.max(8, barStepW + 2),
                    height,
                    justifyContent: "flex-end",
                    alignItems: "center",
                    paddingBottom: 6,
                  }}
                >
                  <View
                    style={{
                      width: Math.min(10, barStepW),
                      height: colH,
                      borderTopLeftRadius: 2,
                      borderTopRightRadius: 2,
                      backgroundColor: lineColor,
                      opacity: isSelected ? 0.34 : 0.11,
                    }}
                  />
                </Pressable>
              );
            })
          : null}

        {points.slice(0, -1).map((p1, idx) => {
          const p2 = points[idx + 1];
          if (!p2) return null;
          const dx = p2.x - p1.x;
          const dy = p2.y - p1.y;
          const len = Math.hypot(dx, dy);
          const angle = Math.atan2(dy, dx);
          const cx = (p1.x + p2.x) / 2;
          const cy = (p1.y + p2.y) / 2;
          return (
            <View
              key={`seg-${idx}`}
              pointerEvents="none"
              style={{
                position: "absolute",
                left: cx - len / 2,
                top: cy - 1,
                width: len,
                height: 2,
                borderRadius: 1,
                backgroundColor: lineColor,
                transform: [{ rotate: `${angle}rad` }],
              }}
            />
          );
        })}

        {compactionIndices && compactionIndices.length > 0
          ? compactionIndices.map((ci, cOrder) => {
              const pt = points[ci];
              if (!pt) return null;
              const dashCount = Math.max(4, Math.floor((height - 10) / 5));
              const badgeLeft = Math.max(2, Math.min(chartW - 54, pt.x - 26));
              return (
                <View
                  key={`cmp-${ci}`}
                  pointerEvents="none"
                  style={{ position: "absolute", left: 0, top: 0, width: chartW, height }}
                >
                  <View
                    style={{
                      position: "absolute",
                      left: pt.x - 0.75,
                      top: 4,
                      bottom: 6,
                      width: 1.5,
                      justifyContent: "space-between",
                      alignItems: "center",
                    }}
                  >
                    {Array.from({ length: dashCount }).map((_, di) => (
                      <View
                        key={di}
                        style={{
                          width: 1.5,
                          height: 2.5,
                          borderRadius: 1,
                          backgroundColor: ACCENT.amber,
                          opacity: 0.88,
                        }}
                      />
                    ))}
                  </View>
                  {showCompactBadges && cOrder === compactionIndices.length - 1 ? (
                    <View
                      style={{
                        position: "absolute",
                        left: badgeLeft,
                        top: 2,
                        paddingHorizontal: 5,
                        paddingVertical: 1,
                        borderRadius: 99,
                        backgroundColor: ACCENT.amberSoft,
                        borderWidth: 1,
                        borderColor: ACCENT.amberBorder,
                      }}
                    >
                      <Text style={{ fontSize: 8.5, fontWeight: "700", color: ACCENT.amber }}>
                        /compact
                      </Text>
                    </View>
                  ) : null}
                </View>
              );
            })
          : null}

        {(() => {
          const pt = points[Math.min(activeIdx, points.length - 1)];
          if (!pt) return null;
          return (
            <View
              pointerEvents="none"
              style={{
                position: "absolute",
                left: pt.x - 4,
                top: pt.y - 4,
                width: 8,
                height: 8,
                borderRadius: 4,
                backgroundColor: lineColor,
                borderWidth: 1.5,
                borderColor: theme.colors.surface0,
              }}
            />
          );
        })()}
      </View>

      {!hideFooter ? (
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
          <Text style={[{ fontSize: 10, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
            {minVal > 0 ? formatCompactTokens(minVal) : "0"} → {formatCompactTokens(maxVal)}
          </Text>
          {activeMeta ? (
            <Text style={[{ fontSize: 10.5, fontWeight: "500", color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
              #{activeMeta.step} ·{" "}
              {mode === "delta"
                ? `${activeMeta.deltaTokens >= 0 ? "+" : ""}${formatCompactTokens(activeMeta.deltaTokens)}`
                : formatCompactTokens(activeMeta.totalTokens)}
              {activeMeta.cacheHitPct !== null ? ` · ${cacheLabel} ${formatPct(activeMeta.cacheHitPct, 0)}` : ""}
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
});

/**
 * Frameless 7-day mini weekday sparkbar for the Hero strip right side.
 */
export const MiniWeekdayBars = memo(function MiniWeekdayBars({
  buckets,
  caption,
  weekdayChars,
  theme,
}: {
  buckets: readonly DailyBucket[];
  caption: string;
  weekdayChars: readonly [string, string, string, string, string, string, string]; // Sun..Sat
  theme: PluginTheme;
}) {
  const maxVal = useMemo(() => {
    const m = buckets.reduce((acc, b) => Math.max(acc, b.totalTokens), 0);
    return m > 0 ? m : 1;
  }, [buckets]);

  return (
    <View style={{ alignItems: "flex-end", gap: 6 }}>
      <Text style={{ fontSize: 10.5, color: theme.colors.foregroundMuted }}>{caption}</Text>
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8, height: 56 }}>
        {buckets.map((b, idx) => {
          const isToday = idx === buckets.length - 1;
          const ratio = b.totalTokens / maxVal;
          const barH = b.totalTokens > 0 ? Math.max(5, Math.round(ratio * 42)) : 3;
          const isPeak = b.totalTokens > 0 && b.totalTokens >= maxVal * 0.98 && !isToday;
          const parts = b.date.split("-").map(Number);
          const dow =
            parts.length === 3
              ? new Date(parts[0]!, (parts[1]! || 1) - 1, parts[2]! || 1).getDay()
              : idx % 7;
          const char = weekdayChars[dow] ?? "";
          return (
            <View key={b.date} style={{ alignItems: "center", gap: 4 }}>
              <View
                style={{
                  width: 11,
                  height: barH,
                  borderRadius: 3,
                  backgroundColor: isToday
                    ? theme.colors.foreground
                    : isPeak
                      ? theme.colors.foregroundMuted
                      : theme.colors.border,
                  opacity: b.totalTokens > 0 ? (isToday ? 1 : isPeak ? 0.55 : 0.8) : 0.35,
                }}
              />
              <Text
                style={{
                  fontSize: 10,
                  fontWeight: isToday ? "700" : "500",
                  color: isToday ? theme.colors.foreground : theme.colors.foregroundMuted,
                }}
              >
                {char}
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
});

export type TrendMetricMode = "tokens" | "cost" | "requests";

function bucketMetricTotal(b: DailyBucket, metric: TrendMetricMode): number {
  if (metric === "cost") return b.estimatedCostUsd;
  if (metric === "requests") return b.requests;
  return b.totalTokens;
}

function formatYAxisTick(
  val: number,
  metric: TrendMetricMode,
  currency: DisplayCurrency,
): string {
  if (val <= 0) return "0";
  if (metric === "cost") {
    return formatMoneyAxisTick(val, currency);
  }
  if (metric === "requests") {
    return val >= 1000 ? formatCompactTokens(val) : formatExactTokens(val);
  }
  return formatCompactTokens(val);
}

/**
 * V5 Luma-Grade 0ms Scrubbing Lens Stacked Bar Chart:
 * - Clean left Y-axis with 4 ticks (max / 66% / 33% / 0)
 * - Subtle horizontal guide lines strictly inside plot area
 * - Top-cap-only stacked bar rounding + crisp 3-way semantic cache stack (blue / slate / emerald)
 * - 0ms web pointer scrubbing: 22px frosted optical lens band, bottom glowing anchor dot,
 *   column focus magnification, and smart side-avoiding frosted glass tooltip card.
 */
export const DailyBarChart = memo(function DailyBarChart({
  buckets,
  mode,
  metric = "tokens",
  currency = "CNY",
  height = 166,
  theme,
  selectedDate,
  onSelectDate,
  weekdayLabels,
  cacheLegendLabels,
  requestsUnit = "次请求",
}: {
  buckets: readonly DailyBucket[];
  mode: "cache" | "provider";
  metric?: TrendMetricMode;
  currency?: DisplayCurrency;
  height?: number;
  theme: PluginTheme;
  selectedDate: string | null;
  onSelectDate: (date: string) => void;
  weekdayLabels?: readonly [string, string, string, string, string, string, string];
  cacheLegendLabels?: { cacheRead: string; uncached: string; output: string };
  requestsUnit?: string;
}) {
  const dark = isDarkTheme(theme);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [plotWidth, setPlotWidth] = useState<number>(480);

  const maxVal = useMemo(() => {
    const m = buckets.reduce((acc, b) => Math.max(acc, bucketMetricTotal(b, metric)), 0);
    return m > 0 ? m : 1;
  }, [buckets, metric]);

  const isDense = buckets.length > 16;
  const labelStride = isDense ? 5 : buckets.length > 9 ? 2 : 1;
  const plotTopPad = 14;
  const plotHeight = height - plotTopPad;
  const barMaxH = Math.max(24, plotHeight - 12);

  const yTicks = [maxVal, maxVal * (2 / 3), maxVal * (1 / 3), 0];
  const isScrubbing = hoveredIdx !== null && hoveredIdx >= 0 && hoveredIdx < buckets.length;
  const hoveredBucket = isScrubbing ? buckets[hoveredIdx] ?? null : null;

  const hoverCenterPx = isScrubbing
    ? ((hoveredIdx + 0.5) / Math.max(1, buckets.length)) * plotWidth
    : 0;
  const tipW = 168;
  const tipLeft = isScrubbing
    ? hoverCenterPx > plotWidth * 0.52
      ? Math.max(4, hoverCenterPx - tipW - 16)
      : Math.min(Math.max(4, plotWidth - tipW - 4), hoverCenterPx + 16)
    : 0;

  const hoverWeekday = useMemo(() => {
    if (!hoveredBucket || !weekdayLabels) return "";
    const parts = hoveredBucket.date.split("-").map(Number);
    if (parts.length !== 3) return "";
    const d = new Date(parts[0]!, (parts[1]! || 1) - 1, parts[2]! || 1);
    return weekdayLabels[(d.getDay() + 6) % 7] ?? "";
  }, [hoveredBucket, weekdayLabels]);

  const cacheLabels = cacheLegendLabels ?? {
    cacheRead: "缓存读取",
    uncached: "未缓存输入",
    output: "输出",
  };

  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: "row", height }}>
        {/* Clean Left Y-axis */}
        <View
          style={{
            width: 44,
            paddingTop: plotTopPad - 5,
            paddingBottom: 2,
            justifyContent: "space-between",
            alignItems: "flex-end",
            paddingRight: 7,
          }}
        >
          {yTicks.map((tv, idx) => (
            <Text
              key={idx}
              numberOfLines={1}
              style={[{ fontSize: 9.5, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}
            >
              {formatYAxisTick(tv, metric, currency)}
            </Text>
          ))}
        </View>

        {/* Plot Area with 0ms Frosted Scrubbing Lens */}
        <View
          onLayout={(e) => {
            const w = Math.round(e.nativeEvent.layout.width);
            if (w > 60 && Math.abs(w - plotWidth) >= 2) setPlotWidth(w);
          }}
          onPointerLeave={() => setHoveredIdx(null)}
          style={[{ flex: 1, position: "relative" }, webStyle({ cursor: "crosshair" })]}
        >
          {/* Horizontal guide lines */}
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top: plotTopPad,
              bottom: 0,
              justifyContent: "space-between",
            }}
          >
            {[0, 1, 2, 3].map((i) => (
              <View
                key={i}
                style={{
                  height: 1,
                  backgroundColor: theme.colors.border,
                  opacity: i === 3 ? 0.75 : 0.35,
                }}
              />
            ))}
          </View>

          {/* 22px Frosted Optical Lens Band + Hairline + Glowing Anchor Dot */}
          {isScrubbing ? (
            <View
              pointerEvents="none"
              style={{
                position: "absolute",
                top: plotTopPad - 4,
                bottom: -2,
                left: Math.max(0, Math.min(plotWidth - 22, hoverCenterPx - 11)),
                width: 22,
                alignItems: "center",
                zIndex: 2,
              }}
            >
              <View
                style={[
                  {
                    position: "absolute",
                    top: 0,
                    bottom: 2,
                    left: 0,
                    right: 0,
                    borderRadius: 7,
                    backgroundColor: dark
                      ? "rgba(96, 165, 250, 0.11)"
                      : "rgba(37, 99, 235, 0.08)",
                    borderWidth: Platform.OS === "web" ? 0 : 1,
                    borderColor: dark
                      ? "rgba(96, 165, 250, 0.28)"
                      : "rgba(37, 99, 235, 0.20)",
                  },
                  webStyle({
                    boxShadow: dark
                      ? "inset 0 1px 0 rgba(255,255,255,0.18), 0 0 0 0.75px rgba(96,165,250,0.26)"
                      : "inset 0 1px 0 rgba(255,255,255,0.58), 0 0 0 0.75px rgba(37,99,235,0.18)",
                  }),
                ]}
              />
              <View
                style={{
                  width: 1.5,
                  flex: 1,
                  backgroundColor: dark ? "rgba(96, 165, 250, 0.55)" : "rgba(37, 99, 235, 0.42)",
                }}
              />
              <View
                style={[
                  {
                    width: 9,
                    height: 9,
                    borderRadius: 4.5,
                    backgroundColor: dark ? theme.colors.surface1 : "#FFFFFF",
                    borderWidth: 2.2,
                    borderColor: ACCENT.blue,
                    marginBottom: -2,
                  },
                  webStyle({
                    boxShadow: "0 2px 6px rgba(17, 36, 69, 0.28)",
                  }),
                ]}
              />
            </View>
          ) : null}

          {/* Bars */}
          <View
            style={{
              flex: 1,
              flexDirection: "row",
              alignItems: "flex-end",
              gap: isDense ? 3 : 5.5,
              paddingTop: plotTopPad,
              paddingBottom: 1,
              paddingHorizontal: 2,
              zIndex: 3,
            }}
          >
            {buckets.map((b, idx) => {
              const val = bucketMetricTotal(b, metric);
              const totalBarHeight =
                val > 0 ? Math.max(4, Math.round((val / maxVal) * barMaxH)) : 0;
              const isSelected = selectedDate === b.date;
              const isFocused = hoveredIdx === idx;

              const stacks: Array<{ key: string; h: number; color: string }> = [];
              if (totalBarHeight > 0) {
                if (mode === "cache" && metric === "tokens") {
                  const cr = b.cacheReadTokens;
                  const uc = b.uncachedInputTokens + b.cacheWriteTokens;
                  const ot = b.outputTokens;
                  const denom = Math.max(1, cr + uc + ot);
                  const otH = ot > 0 ? Math.max(1, Math.round((totalBarHeight * ot) / denom)) : 0;
                  const ucH = uc > 0 ? Math.max(1, Math.round((totalBarHeight * uc) / denom)) : 0;
                  const crH = Math.max(0, totalBarHeight - otH - ucH);
                  if (otH > 0) stacks.push({ key: "out", h: otH, color: ACCENT.emerald });
                  if (ucH > 0) stacks.push({ key: "uncached", h: ucH, color: ACCENT.slateMid });
                  if (crH > 0) stacks.push({ key: "cache", h: crH, color: ACCENT.blue });
                } else {
                  const agy =
                    metric === "cost"
                      ? b.antigravityCostUsd
                      : metric === "requests"
                        ? b.antigravityRequests
                        : b.antigravityTokens;
                  const cl =
                    metric === "cost"
                      ? b.claudeCostUsd
                      : metric === "requests"
                        ? b.claudeRequests
                        : b.claudeTokens;
                  const cx =
                    metric === "cost"
                      ? b.codexCostUsd
                      : metric === "requests"
                        ? b.codexRequests
                        : b.codexTokens;
                  const denom = Math.max(0.0001, agy + cl + cx);
                  const cxH = cx > 0 ? Math.max(1, Math.round((totalBarHeight * cx) / denom)) : 0;
                  const clH = cl > 0 ? Math.max(1, Math.round((totalBarHeight * cl) / denom)) : 0;
                  const agyH = Math.max(0, totalBarHeight - cxH - clH);
                  if (cxH > 0) stacks.push({ key: "codex", h: cxH, color: PROVIDER_COLORS.codex });
                  if (clH > 0) stacks.push({ key: "claude", h: clH, color: PROVIDER_COLORS.claude });
                  if (agyH > 0) stacks.push({ key: "agy", h: agyH, color: PROVIDER_COLORS.antigravity });
                }
              }

              return (
                <Pressable
                  key={b.date}
                  accessibilityRole="button"
                  onPress={() => onSelectDate(b.date)}
                  onPointerEnter={() => setHoveredIdx(idx)}
                  style={({ pressed }) => [
                    {
                      flex: 1,
                      height: "100%",
                      justifyContent: "flex-end",
                      alignItems: "center",
                      opacity: pressed
                        ? 0.72
                        : isScrubbing
                          ? isFocused
                            ? 1
                            : 0.46
                          : selectedDate && !isSelected
                            ? 0.84
                            : 1,
                      transform: [{ scaleX: isFocused ? 1.12 : 1 }],
                    },
                    webStyle({
                      transition: "opacity 140ms ease, transform 120ms ease",
                    }),
                  ]}
                >
                  {isSelected && !isScrubbing ? (
                    <View
                      style={{
                        width: 5,
                        height: 5,
                        borderRadius: 2.5,
                        backgroundColor: ACCENT.blue,
                        marginBottom: 4,
                      }}
                    />
                  ) : null}
                  <View
                    style={{
                      width: isDense ? "82%" : "72%",
                      maxWidth: 24,
                      borderTopLeftRadius: 4,
                      borderTopRightRadius: 4,
                      borderBottomLeftRadius: 1.5,
                      borderBottomRightRadius: 1.5,
                      overflow: "hidden",
                      minHeight: val > 0 ? 4 : 2,
                      backgroundColor: val > 0 ? "transparent" : theme.colors.surface2,
                      borderWidth: isSelected && val > 0 ? 1.25 : 0,
                      borderColor: isSelected ? ACCENT.blue : "transparent",
                      gap: 0.75,
                    }}
                  >
                    {stacks.map((st) => (
                      <View
                        key={st.key}
                        style={{
                          width: "100%",
                          height: st.h,
                          backgroundColor: st.color,
                        }}
                      />
                    ))}
                  </View>
                </Pressable>
              );
            })}
          </View>

          {/* Floating Scrubbing Tooltip Card */}
          {hoveredBucket ? (
            <View
              pointerEvents="none"
              style={[
                {
                  position: "absolute",
                  top: 2,
                  left: tipLeft,
                  width: tipW,
                  paddingHorizontal: 10.5,
                  paddingVertical: 8,
                  borderRadius: 11,
                  backgroundColor: dark
                    ? "rgba(28, 31, 40, 0.97)"
                    : "rgba(255, 255, 255, 0.97)",
                  borderWidth: Platform.OS === "web" ? 0 : 1,
                  borderColor: theme.colors.border,
                  gap: 3,
                  zIndex: 10,
                },
                webStyle({
                  boxShadow: dark
                    ? "0 14px 30px rgba(0,0,0,0.56), 0 0 0 0.75px rgba(218,230,255,0.16), inset 0 1px 0 rgba(255,255,255,0.12)"
                    : "0 12px 26px -6px rgba(20,18,16,0.22), 0 0 0 0.75px rgba(23,22,21,0.15), inset 0 1px 0 rgba(255,255,255,0.72)",
                }),
              ]}
            >
              <Text style={[{ fontSize: 10, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
                {hoveredBucket.date}
                {hoverWeekday ? ` · ${hoverWeekday}` : ""}
              </Text>
              <Text
                style={[
                  {
                    fontSize: 13.5,
                    fontWeight: "700",
                    letterSpacing: -0.3,
                    color: theme.colors.foreground,
                    marginBottom: 2,
                  },
                  TABULAR_NUMS,
                ]}
              >
                {metric === "cost"
                  ? formatMoney(hoveredBucket.estimatedCostUsd, currency)
                  : metric === "requests"
                    ? `${formatExactTokens(hoveredBucket.requests)} ${requestsUnit}`
                    : `${formatCompactTokens(hoveredBucket.totalTokens)} toks`}
              </Text>
              {mode === "cache" && metric === "tokens" ? (
                <>
                  {[
                    { lbl: cacheLabels.cacheRead, val: hoveredBucket.cacheReadTokens, col: ACCENT.blue },
                    {
                      lbl: cacheLabels.uncached,
                      val: hoveredBucket.uncachedInputTokens + hoveredBucket.cacheWriteTokens,
                      col: ACCENT.slateMid,
                    },
                    { lbl: cacheLabels.output, val: hoveredBucket.outputTokens, col: ACCENT.emerald },
                  ].map((r) => (
                    <View
                      key={r.lbl}
                      style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }}
                    >
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                        <View style={{ width: 5.5, height: 5.5, borderRadius: 3, backgroundColor: r.col }} />
                        <Text style={{ fontSize: 10.5, color: theme.colors.foregroundMuted }}>{r.lbl}</Text>
                      </View>
                      <Text style={[{ fontSize: 10.5, fontWeight: "600", color: theme.colors.foreground }, TABULAR_NUMS]}>
                        {formatCompactTokens(r.val)}
                      </Text>
                    </View>
                  ))}
                </>
              ) : (
                <>
                  {[
                    {
                      lbl: "Antigravity",
                      col: PROVIDER_COLORS.antigravity,
                      v:
                        metric === "cost"
                          ? hoveredBucket.antigravityCostUsd
                          : metric === "requests"
                            ? hoveredBucket.antigravityRequests
                            : hoveredBucket.antigravityTokens,
                    },
                    {
                      lbl: "Claude",
                      col: PROVIDER_COLORS.claude,
                      v:
                        metric === "cost"
                          ? hoveredBucket.claudeCostUsd
                          : metric === "requests"
                            ? hoveredBucket.claudeRequests
                            : hoveredBucket.claudeTokens,
                    },
                    {
                      lbl: "Codex",
                      col: PROVIDER_COLORS.codex,
                      v:
                        metric === "cost"
                          ? hoveredBucket.codexCostUsd
                          : metric === "requests"
                            ? hoveredBucket.codexRequests
                            : hoveredBucket.codexTokens,
                    },
                  ]
                    .filter((r) => r.v > 0)
                    .map((r) => (
                      <View
                        key={r.lbl}
                        style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }}
                      >
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                          <View style={{ width: 5.5, height: 5.5, borderRadius: 3, backgroundColor: r.col }} />
                          <Text style={{ fontSize: 10.5, color: theme.colors.foregroundMuted }}>{r.lbl}</Text>
                        </View>
                        <Text style={[{ fontSize: 10.5, fontWeight: "600", color: theme.colors.foreground }, TABULAR_NUMS]}>
                          {metric === "cost"
                            ? formatMoney(r.v, currency)
                            : metric === "requests"
                              ? formatExactTokens(r.v)
                              : formatCompactTokens(r.v)}
                        </Text>
                      </View>
                    ))}
                </>
              )}
            </View>
          ) : null}
        </View>
      </View>

      {/* X-axis labels aligned with plot area */}
      <View style={{ flexDirection: "row", paddingLeft: 44, gap: isDense ? 3 : 5.5, paddingHorizontal: 2 }}>
        {buckets.map((b, idx) => {
          const isSelected = selectedDate === b.date || hoveredIdx === idx;
          const show =
            isSelected ||
            idx === 0 ||
            idx === buckets.length - 1 ||
            idx % labelStride === 0;
          return (
            <View key={b.date} style={{ flex: 1, alignItems: "center" }}>
              <Text
                numberOfLines={1}
                style={[
                  {
                    fontSize: 9.5,
                    fontWeight: isSelected ? "700" : "400",
                    color: isSelected ? theme.colors.foreground : theme.colors.foregroundMuted,
                  },
                  TABULAR_NUMS,
                ]}
              >
                {show ? b.label : ""}
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
});

/**
 * 7-column Mon–Sun weekday productivity distribution chart.
 */
export const WeekdayDistributionChart = memo(function WeekdayDistributionChart({
  buckets,
  dayLabels,
  metric = "tokens",
  currency = "CNY",
  theme,
}: {
  buckets: readonly WeekdayBucket[];
  dayLabels: readonly [string, string, string, string, string, string, string]; // Mon..Sun
  metric?: "tokens" | "cost";
  currency?: DisplayCurrency;
  theme: PluginTheme;
}) {
  const maxVal = useMemo(() => {
    const m = buckets.reduce(
      (acc, b) => Math.max(acc, metric === "cost" ? b.estimatedCostUsd : b.totalTokens),
      0,
    );
    return m > 0 ? m : 1;
  }, [buckets, metric]);

  const barMaxH = 104;

  return (
    <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 12, height: 146, paddingHorizontal: 8 }}>
      {buckets.map((b) => {
        const val = metric === "cost" ? b.estimatedCostUsd : b.totalTokens;
        const isPeak = val > 0 && val >= maxVal * 0.99;
        const h = val > 0 ? Math.max(6, Math.round((val / maxVal) * barMaxH)) : 4;
        const valStr =
          val <= 0
            ? "0"
            : metric === "cost"
              ? formatMoney(val, currency)
              : formatCompactTokens(val);
        return (
          <View
            key={b.dayIndex}
            style={{
              flex: 1,
              height: "100%",
              justifyContent: "flex-end",
              alignItems: "center",
              gap: 6,
            }}
          >
            <Text
              numberOfLines={1}
              style={[
                {
                  fontSize: 10.5,
                  fontWeight: isPeak ? "700" : "500",
                  color: isPeak ? theme.colors.foreground : theme.colors.foregroundMuted,
                },
                TABULAR_NUMS,
              ]}
            >
              {valStr}
            </Text>
            <View
              style={{
                width: "52%",
                maxWidth: 36,
                minWidth: 16,
                height: h,
                borderTopLeftRadius: 6,
                borderTopRightRadius: 6,
                borderBottomLeftRadius: 3,
                borderBottomRightRadius: 3,
                backgroundColor:
                  val <= 0
                    ? theme.colors.surface2
                    : isPeak
                      ? "#2563EB"
                      : "rgba(59, 130, 246, 0.28)",
              }}
            />
            <Text
              numberOfLines={1}
              style={{
                fontSize: 11,
                fontWeight: isPeak ? "700" : "500",
                color: isPeak ? theme.colors.foreground : theme.colors.foregroundMuted,
              }}
            >
              {dayLabels[b.dayIndex] ?? ""}
            </Text>
          </View>
        );
      })}
    </View>
  );
});

// Theme-calibrated & metric-aware heatmap palettes (luminous in Dark, crisp paper-ink in Light)
function getHeatmapScale(metric: HeatmapMetricMode, dark: boolean): readonly (string | null)[] {
  const rgb =
    metric === "cost"
      ? dark
        ? "251, 191, 36"
        : "217, 119, 6"
      : metric === "sessions"
        ? dark
          ? "52, 211, 153"
          : "14, 159, 110"
        : dark
          ? "96, 165, 250"
          : "37, 99, 235";
  return [
    null,
    `rgba(${rgb}, 0.22)`,
    `rgba(${rgb}, 0.46)`,
    `rgba(${rgb}, 0.72)`,
    `rgba(${rgb}, 0.96)`,
  ];
}

export type HeatmapMetricMode = "tokens" | "sessions" | "cost";

const HeatmapDayCell = memo(function HeatmapDayCell({
  date,
  fill,
  inFuture,
  isSelected,
  isToday,
  cellHeight,
  selectedBorderColor,
  onSelectDate,
}: {
  date: string;
  fill: string;
  inFuture: boolean;
  isSelected: boolean;
  isToday: boolean;
  cellHeight: number;
  selectedBorderColor: string;
  onSelectDate: (date: string) => void;
}) {
  const [hovered, setHovered] = useState(false);
  const handlePress = useCallback(() => {
    onSelectDate(date);
  }, [onSelectDate, date]);

  const baseStyle = useMemo(
    () => ({
      width: "100%" as const,
      height: cellHeight,
      borderRadius: 3,
      backgroundColor: fill,
      borderWidth: isSelected ? 1.5 : hovered ? 1.25 : isToday ? 1 : 0,
      borderColor: isSelected
        ? ACCENT.blue
        : hovered
          ? selectedBorderColor
          : isToday
            ? ACCENT.blue
            : "transparent",
    }),
    [cellHeight, fill, isSelected, hovered, isToday, selectedBorderColor],
  );

  const resolveStyle = useCallback(
    ({ pressed }: { pressed: boolean }) => [
      baseStyle,
      webStyle({ cursor: inFuture ? "default" : "pointer" }),
      { opacity: inFuture ? 0.25 : pressed ? 0.72 : 1 },
    ],
    [baseStyle, inFuture],
  );

  const cellWebProps =
    Platform.OS === "web" && !inFuture
      ? ({ dataSet: { ctxHmCell: "1" } } as Partial<ViewProps>)
      : {};

  return (
    <Pressable
      accessibilityRole="button"
      disabled={inFuture}
      onPress={handlePress}
      onPointerEnter={() => {
        if (!inFuture) setHovered(true);
      }}
      onPointerLeave={() => setHovered(false)}
      style={resolveStyle}
      {...cellWebProps}
    />
  );
});

/**
 * Full-width 48-week (20-week on compact mobile) Monday-aligned activity heatmap
 * with crisp 1:1 square cells and restrained blue scale.
 */
export const ActivityHeatmap = memo(function ActivityHeatmap({
  cells,
  metric,
  theme,
  weekdays,
  monthShort,
  selectedDate,
  onSelectDate,
  lessLabel,
  moreLabel,
  hintLabel,
  compact = false,
}: {
  cells: readonly HeatmapCell[];
  metric: HeatmapMetricMode;
  theme: PluginTheme;
  weekdays: readonly [string, string, string, string]; // Mon, Wed, Fri, Sun
  monthShort: (m: number) => string;
  selectedDate: string | null;
  onSelectDate: (date: string) => void;
  lessLabel: string;
  moreLabel: string;
  hintLabel: string;
  compact?: boolean;
}) {
  const weeks = useMemo(() => {
    const allCols: HeatmapCell[][] = [];
    for (let i = 0; i < cells.length; i += 7) {
      allCols.push(cells.slice(i, i + 7));
    }
    return compact ? allCols.slice(-20) : allCols;
  }, [cells, compact]);

  const monthMarkers = useMemo(() => {
    const markers: Array<{ colIdx: number; label: string }> = [];
    let lastMonth = -1;
    let lastShownCol = -4;
    weeks.forEach((col, colIdx) => {
      const first = col[0];
      if (!first) return;
      if ((colIdx === 0 || first.month !== lastMonth) && colIdx - lastShownCol >= 3) {
        lastMonth = first.month;
        lastShownCol = colIdx;
        markers.push({ colIdx, label: monthShort(first.month) });
      } else if (first.month !== lastMonth) {
        lastMonth = first.month;
      }
    });
    return markers;
  }, [weeks, monthShort]);

  const todayDate = useMemo(() => {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }, []);

  const dark = isDarkTheme(theme);
  const heatScale = useMemo(() => getHeatmapScale(metric, dark), [metric, dark]);
  const gap = compact ? 3 : 3.5;
  const cellHeight = compact ? 13 : 14;
  const totalWeeks = Math.max(1, weeks.length);

  return (
    <View style={{ gap: 7 }}>
      {/* Non-wrapping month labels positioned along columns */}
      <View style={{ flexDirection: "row", alignItems: "center", height: 14 }}>
        <View style={{ width: 22 }} />
        <View style={{ flex: 1, position: "relative", height: 14 }}>
          {monthMarkers.map((m) => (
            <Text
              key={`${m.colIdx}-${m.label}`}
              numberOfLines={1}
              style={{
                position: "absolute",
                left: `${(m.colIdx / totalWeeks) * 100}%`,
                top: 0,
                fontSize: 9.5,
                color: theme.colors.foregroundMuted,
              }}
            >
              {m.label}
            </Text>
          ))}
        </View>
      </View>

      {/* Main square-cell grid */}
      <View style={{ flexDirection: "row", gap }}>
        <View style={{ width: 18, gap }}>
          {[0, 1, 2, 3, 4, 5, 6].map((row) => (
            <View
              key={row}
              style={{ height: cellHeight, justifyContent: "center", alignItems: "flex-start" }}
            >
              <Text style={{ fontSize: 9.5, color: theme.colors.foregroundMuted }}>
                {row === 0
                  ? weekdays[0]
                  : row === 2
                    ? weekdays[1]
                    : row === 4
                      ? weekdays[2]
                      : row === 6
                        ? weekdays[3]
                        : ""}
              </Text>
            </View>
          ))}
        </View>

        <View style={{ flexDirection: "row", gap, flex: 1 }}>
          {weeks.map((col, colIdx) => (
            <View key={colIdx} style={{ flex: 1, gap }}>
              {col.map((cell) => {
                const level =
                  metric === "sessions"
                    ? cell.sessionLevel
                    : metric === "cost"
                      ? cell.costLevel
                      : cell.tokenLevel;
                const fill =
                  heatScale[Math.max(0, Math.min(4, level))] ?? theme.colors.surface2;
                return (
                  <HeatmapDayCell
                    key={cell.date}
                    date={cell.date}
                    fill={fill}
                    inFuture={cell.inFuture}
                    isSelected={selectedDate === cell.date}
                    isToday={cell.date === todayDate}
                    cellHeight={cellHeight}
                    selectedBorderColor={theme.colors.foreground}
                    onSelectDate={onSelectDate}
                  />
                );
              })}
            </View>
          ))}
        </View>
      </View>

      {/* Bottom hint + legend */}
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <Text numberOfLines={1} style={{ fontSize: 10.5, color: theme.colors.foregroundMuted, flexShrink: 1 }}>
          {hintLabel}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 3.5 }}>
          <Text style={{ fontSize: 10, color: theme.colors.foregroundMuted }}>{lessLabel}</Text>
          {[0, 1, 2, 3, 4].map((lvl) => (
            <View
              key={lvl}
              style={{
                width: 10,
                height: 10,
                borderRadius: 2.5,
                backgroundColor: heatScale[lvl] ?? theme.colors.surface2,
              }}
            />
          ))}
          <Text style={{ fontSize: 10, color: theme.colors.foregroundMuted }}>{moreLabel}</Text>
        </View>
      </View>
    </View>
  );
});
