import type { PluginTheme } from "@getpaseo/plugin";
import { memo, useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import type {
  CategoryKey,
  ContextCompactionDetail,
  ContextInspectorGroup,
  ContextInspectorItem,
  ContextTrendPoint,
} from "../shared/contracts.js";
import { ACCENT, isDarkTheme, TABULAR_NUMS, webStyle } from "./design.js";
import { formatCompactTokens, formatPct } from "./format.js";
import { CATEGORY_COLORS } from "./i18n.js";

// ---------------------------------------------------------------------------
// 1. Stacked 4-Color Context Evolution Chart (Request / Turn + Stacked / Delta)
// ---------------------------------------------------------------------------

export interface StackedChartLegendLabels {
  tool: string;
  assistant: string;
  user: string;
  overhead: string;
}

const DEFAULT_LEGEND_LABELS: StackedChartLegendLabels = {
  tool: "Tool",
  assistant: "Asst",
  user: "User",
  overhead: "Fixed",
};

export const StackedContextChart = memo(function StackedContextChart({
  trend,
  compactions = [],
  granularity = "request",
  mode = "stacked",
  height = 112,
  compact = false,
  cacheLabel = "Cache",
  legendLabels = DEFAULT_LEGEND_LABELS,
  selectedCompactionStep,
  onSelectCompaction,
  onHoverPoint,
  theme,
}: {
  trend: readonly ContextTrendPoint[];
  compactions?: readonly ContextCompactionDetail[];
  granularity?: "request" | "turn";
  mode?: "stacked" | "delta";
  height?: number;
  compact?: boolean;
  cacheLabel?: string;
  legendLabels?: StackedChartLegendLabels;
  selectedCompactionStep?: number | null;
  onSelectCompaction?: (comp: ContextCompactionDetail | null) => void;
  onHoverPoint?: (pt: ContextTrendPoint | null) => void;
  theme: PluginTheme;
}) {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const dark = isDarkTheme(theme);

  const compactionByStep = useMemo(() => {
    const map = new Map<number, ContextCompactionDetail>();
    for (const c of compactions) map.set(c.step, c);
    return map;
  }, [compactions]);

  const series = useMemo(() => {
    if (trend.length === 0) return [];
    if (granularity === "request") {
      return trend.map((pt) => ({
        ...pt,
        compactionStep: pt.isCompaction || compactionByStep.has(pt.step) ? pt.step : null,
      }));
    }
    // Aggregate by turnIndex (keep latest snapshot per turn; preserve compaction step from ANY request in that turn)
    const byTurn = new Map<number, ContextTrendPoint & { compactionStep: number | null }>();
    for (const pt of trend) {
      const k = pt.turnIndex > 0 ? pt.turnIndex : pt.step;
      const ptCompStep = pt.isCompaction || compactionByStep.has(pt.step) ? pt.step : null;
      const prev = byTurn.get(k);
      if (!prev) {
        byTurn.set(k, { ...pt, compactionStep: ptCompStep });
      } else {
        byTurn.set(k, {
          ...pt,
          deltaTokens: prev.deltaTokens + pt.deltaTokens,
          isCompaction: prev.isCompaction || pt.isCompaction,
          compactionStep: ptCompStep ?? prev.compactionStep,
        });
      }
    }
    return [...byTurn.values()].sort((a, b) => a.turnIndex - b.turnIndex);
  }, [trend, granularity, compactionByStep]);

  const maxVal = useMemo(() => {
    if (series.length === 0) return 1;
    let m = 1;
    for (const pt of series) {
      const v = mode === "delta" ? Math.abs(pt.deltaTokens) : pt.totalTokens;
      if (v > m) m = v;
    }
    return m;
  }, [series, mode]);

  if (series.length === 0) {
    return (
      <View
        style={{
          height: compact ? 32 : height,
          justifyContent: "center",
          alignItems: "center",
        }}
      >
        <View style={{ width: "100%", height: 1, backgroundColor: theme.colors.border }} />
      </View>
    );
  }

  const isScrubbing = hoveredIdx !== null && hoveredIdx >= 0 && hoveredIdx < series.length;
  const activeIdx = isScrubbing
    ? hoveredIdx
    : selectedIdx !== null && selectedIdx < series.length
      ? selectedIdx
      : series.length - 1;
  const activePt = series[activeIdx];

  const colTool = dark ? "#2DD4BF" : "#14B8A6";
  const colAsst = dark ? "#60A5FA" : "#3B82F6";
  const colUser = dark ? "#34D399" : "#10B981";
  const colOver = dark ? "#818CF8" : "#6366F1";

  const hasAnyCompaction =
    !compact && series.some((pt) => pt.isCompaction || pt.compactionStep !== null);
  const padTop = compact ? 2 : hasAnyCompaction ? 18 : 4;
  const plotHeight = Math.max(12, height - padTop - 3);

  return (
    <View style={{ gap: compact ? 4 : 7 }}>
      <View
        onPointerLeave={() => {
          setHoveredIdx(null);
          onHoverPoint?.(null);
        }}
        style={[
          {
            height,
            flexDirection: "row",
            alignItems: "flex-end",
            gap: compact ? 2.5 : series.length > 26 ? 2.5 : 4,
            paddingTop: padTop,
            paddingBottom: 2,
            borderBottomWidth: 1,
            borderBottomColor: theme.colors.border,
            position: "relative",
          },
          webStyle({ cursor: "crosshair" }),
        ]}
      >
        {!compact ? (
          <>
            <View
              pointerEvents="none"
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                top: Math.round(padTop + plotHeight * 0.33),
                height: 1,
                backgroundColor: theme.colors.border,
                opacity: 0.35,
              }}
            />
            <View
              pointerEvents="none"
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                top: Math.round(padTop + plotHeight * 0.67),
                height: 1,
                backgroundColor: theme.colors.border,
                opacity: 0.35,
              }}
            />
          </>
        ) : null}

        {series.map((pt, idx) => {
          const val = mode === "delta" ? Math.abs(pt.deltaTokens) : pt.totalTokens;
          const barPx = Math.max(compact ? 3 : 5, Math.min(plotHeight, Math.round((val / maxVal) * plotHeight)));
          const isSelected = idx === activeIdx;
          const isNegDelta = mode === "delta" && pt.deltaTokens < 0;
          const compStep = pt.compactionStep;
          const compDetail = compStep !== null ? compactionByStep.get(compStep) : undefined;
          const hasCompMarker = !compact && (pt.isCompaction || Boolean(compDetail));
          const isCompSelected =
            selectedCompactionStep !== null &&
            selectedCompactionStep !== undefined &&
            compStep !== null &&
            selectedCompactionStep === compStep;

          const hasSplit =
            pt.toolTokens + pt.assistantTokens + pt.userTokens + pt.overheadTokens > 0;
          const toolV = hasSplit ? pt.toolTokens : Math.round(pt.totalTokens * 0.6);
          const asstV = hasSplit ? pt.assistantTokens : Math.round(pt.totalTokens * 0.22);
          const userV = hasSplit ? pt.userTokens : Math.round(pt.totalTokens * 0.08);
          const overV = hasSplit ? pt.overheadTokens : Math.max(1, pt.totalTokens - toolV - asstV - userV);

          return (
            <Pressable
              key={`${granularity}-${pt.step}-${idx}`}
              accessibilityRole="button"
              onPointerEnter={() => {
                setHoveredIdx(idx);
                onHoverPoint?.(pt);
              }}
              onPress={() => {
                setSelectedIdx(idx);
                onHoverPoint?.(pt);
                if (compDetail && onSelectCompaction) {
                  onSelectCompaction(isCompSelected ? null : compDetail);
                }
              }}
              style={[
                {
                  flex: 1,
                  height: "100%",
                  justifyContent: "flex-end",
                  alignItems: "center",
                  position: "relative",
                  transform: [{ scaleX: isScrubbing && isSelected ? 1.14 : 1 }],
                },
                webStyle({ transition: "transform 120ms ease, opacity 120ms ease" }),
              ]}
            >
              {hasCompMarker ? (
                <View
                  style={{
                    position: "absolute",
                    top: -16,
                    bottom: 0,
                    alignItems: "center",
                    zIndex: 5,
                  }}
                >
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      if (compDetail && onSelectCompaction) {
                        onSelectCompaction(isCompSelected ? null : compDetail);
                      }
                    }}
                    style={{
                      paddingHorizontal: 5,
                      paddingVertical: 1,
                      borderRadius: 99,
                      backgroundColor: isCompSelected ? ACCENT.amber : ACCENT.amberSoft,
                      borderWidth: 1,
                      borderColor: ACCENT.amberBorder,
                    }}
                  >
                    <Text
                      numberOfLines={1}
                      style={[
                        {
                          fontSize: 8.5,
                          fontWeight: "700",
                          color: isCompSelected ? "#FFFFFF" : ACCENT.amber,
                        },
                        TABULAR_NUMS,
                      ]}
                    >
                      {compDetail ? `-${compDetail.dropPct}%` : "/compact"}
                    </Text>
                  </Pressable>
                  <View
                    style={{
                      width: 1.5,
                      flex: 1,
                      backgroundColor: ACCENT.amber,
                      opacity: 0.72,
                    }}
                  />
                </View>
              ) : null}

              <View
                style={{
                  width: "100%",
                  height: barPx,
                  borderTopLeftRadius: compact ? 1.5 : 2.5,
                  borderTopRightRadius: compact ? 1.5 : 2.5,
                  overflow: "hidden",
                  flexDirection: "column-reverse",
                  borderWidth: isSelected && !compact ? 1.2 : 0,
                  borderColor: theme.colors.foreground,
                  opacity: isScrubbing ? (isSelected ? 1 : 0.46) : isSelected ? 1 : 0.84,
                }}
              >
                {mode === "delta" ? (
                  <View
                    style={{
                      flex: 1,
                      backgroundColor: isNegDelta ? ACCENT.emerald : colTool,
                    }}
                  />
                ) : (
                  <>
                    {overV > 0 ? <View style={{ flex: overV, backgroundColor: colOver }} /> : null}
                    {userV > 0 ? <View style={{ flex: userV, backgroundColor: colUser }} /> : null}
                    {asstV > 0 ? <View style={{ flex: asstV, backgroundColor: colAsst }} /> : null}
                    {toolV > 0 ? <View style={{ flex: toolV, backgroundColor: colTool }} /> : null}
                  </>
                )}
              </View>
            </Pressable>
          );
        })}
      </View>

      {!compact && activePt ? (
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 6,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 9 }}>
            {[
              { lbl: legendLabels.tool, col: colTool },
              { lbl: legendLabels.assistant, col: colAsst },
              { lbl: legendLabels.user, col: colUser },
              { lbl: legendLabels.overhead, col: colOver },
            ].map((lg) => (
              <View key={lg.lbl} style={{ flexDirection: "row", alignItems: "center", gap: 3.5 }}>
                <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: lg.col }} />
                <Text style={{ fontSize: 10, color: theme.colors.foregroundMuted }}>{lg.lbl}</Text>
              </View>
            ))}
          </View>
          <Text
            numberOfLines={1}
            style={[{ fontSize: 10.5, fontWeight: "600", color: theme.colors.foreground }, TABULAR_NUMS]}
          >
            #{activePt.step} · {formatCompactTokens(activePt.totalTokens)} (
            {activePt.deltaTokens >= 0 ? "+" : ""}
            {formatCompactTokens(activePt.deltaTokens)})
            {activePt.cacheHitPct !== null
              ? ` · ${cacheLabel} ${formatPct(activePt.cacheHitPct, 0)}`
              : ""}
          </Text>
        </View>
      ) : null}
    </View>
  );
});

// ---------------------------------------------------------------------------
// 3. Pure Native Squarified Treemap (Top 24 blocks, <1ms layout, 100% RN Views)
// ---------------------------------------------------------------------------

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface SizedNode<T> {
  item: T;
  value: number;
}

interface PlacedNode<T> {
  item: T;
  rect: Rect;
}

function worstAspectRatio(row: readonly number[], side: number): number {
  if (row.length === 0 || side <= 0) return Number.POSITIVE_INFINITY;
  let sum = 0;
  let max = 0;
  let min = Number.POSITIVE_INFINITY;
  for (const v of row) {
    sum += v;
    if (v > max) max = v;
    if (v < min) min = v;
  }
  if (sum <= 0 || min <= 0) return Number.POSITIVE_INFINITY;
  const s2 = side * side;
  const sum2 = sum * sum;
  return Math.max((s2 * max) / sum2, sum2 / (s2 * min));
}

function squarify<T>(nodes: readonly SizedNode<T>[], bounds: Rect): PlacedNode<T>[] {
  const valid = nodes.filter((n) => n.value > 0).sort((a, b) => b.value - a.value);
  if (valid.length === 0 || bounds.w <= 0 || bounds.h <= 0) return [];
  const totalVal = valid.reduce((acc, n) => acc + n.value, 0);
  const totalArea = bounds.w * bounds.h;
  if (totalVal <= 0 || totalArea <= 0) return [];

  const scaled = valid.map((n) => ({ item: n.item, area: (n.value / totalVal) * totalArea }));
  const placed: PlacedNode<T>[] = [];
  let rx = bounds.x;
  let ry = bounds.y;
  let rw = bounds.w;
  let rh = bounds.h;

  let idx = 0;
  while (idx < scaled.length && rw > 1 && rh > 1) {
    const horizontal = rw >= rh;
    const shortSide = horizontal ? rh : rw;
    const row: Array<{ item: T; area: number }> = [scaled[idx]!];
    const areas: number[] = [scaled[idx]!.area];
    idx += 1;

    while (idx < scaled.length) {
      const next = scaled[idx]!;
      const curWorst = worstAspectRatio(areas, shortSide);
      const nextWorst = worstAspectRatio([...areas, next.area], shortSide);
      if (nextWorst <= curWorst) {
        row.push(next);
        areas.push(next.area);
        idx += 1;
      } else {
        break;
      }
    }

    const rowArea = areas.reduce((a, b) => a + b, 0);
    const stripSize = shortSide > 0 ? rowArea / shortSide : 0;
    let cursor = horizontal ? ry : rx;
    for (const cell of row) {
      const cellLen = stripSize > 0 ? cell.area / stripSize : 0;
      const rect: Rect = horizontal
        ? { x: rx, y: cursor, w: stripSize, h: cellLen }
        : { x: cursor, y: ry, w: cellLen, h: stripSize };
      placed.push({ item: cell.item, rect });
      cursor += cellLen;
    }

    if (horizontal) {
      rx += stripSize;
      rw = Math.max(0, rw - stripSize);
    } else {
      ry += stripSize;
      rh = Math.max(0, rh - stripSize);
    }
  }

  return placed;
}

interface TreemapTile {
  key: string;
  category: CategoryKey;
  label: string;
  tokens: number;
  pct: number;
  item: ContextInspectorItem | null;
}

export const SquarifiedTreemap = memo(function SquarifiedTreemap({
  groups,
  categoryLabels,
  actualTokens,
  selectedItemId,
  onPickItem,
  onPickCategory,
  formatRestLabel,
  height = 228,
  theme,
}: {
  groups: readonly ContextInspectorGroup[];
  categoryLabels: Record<CategoryKey, string>;
  actualTokens: number;
  selectedItemId: string | null;
  onPickItem: (item: ContextInspectorItem) => void;
  onPickCategory: (cat: CategoryKey) => void;
  formatRestLabel?: (count: number) => string;
  height?: number;
  theme: PluginTheme;
}) {
  const [measuredW, setMeasuredW] = useState(520);
  const dark = isDarkTheme(theme);

  const catLayouts = useMemo(() => {
    const catNodes = groups
      .filter((g) => g.tokens > 0)
      .slice(0, 8)
      .map((g) => ({ item: g, value: g.tokens }));
    const placedCats = squarify(catNodes, { x: 0, y: 0, w: Math.max(220, measuredW), h: height });

    let tileBudget = 24;
    return placedCats.map((pc) => {
      const g = pc.item;
      const pad = 2;
      const cw = Math.max(0, pc.rect.w - 3);
      const ch = Math.max(0, pc.rect.h - 3);
      const showHead = cw >= 74 && ch >= 46;
      const headH = showHead ? 18 : 0;
      const innerW = Math.max(0, cw - pad * 2);
      const innerH = Math.max(0, ch - headH - pad * 2);

      const tiles: TreemapTile[] = [];
      if (g.items.length > 0 && tileBudget > 0 && innerW >= 24 && innerH >= 20) {
        const takeCount = Math.min(g.items.length, Math.min(6, tileBudget));
        tileBudget -= takeCount;
        const topItems = g.items.slice(0, takeCount);
        for (const it of topItems) {
          tiles.push({
            key: it.id,
            category: g.key,
            label: it.toolName ? `${it.toolName} · ${it.label}` : it.label,
            tokens: it.tokens,
            pct: actualTokens > 0 ? Math.round((it.tokens / actualTokens) * 1000) / 10 : it.pct,
            item: it,
          });
        }
        const usedByTop = topItems.reduce((acc, it) => acc + it.tokens, 0);
        const restCount = g.itemCount - topItems.length;
        const restTok = Math.max(0, g.tokens - usedByTop);
        if (restCount > 0 && restTok > 0) {
          tiles.push({
            key: `${g.key}-rest`,
            category: g.key,
            label: formatRestLabel ? formatRestLabel(restCount) : `+${restCount} more`,
            tokens: restTok,
            pct: actualTokens > 0 ? Math.round((restTok / actualTokens) * 1000) / 10 : 0,
            item: null,
          });
        }
      }

      const placedTiles =
        tiles.length > 0 && innerW >= 20 && innerH >= 18
          ? squarify(
              tiles.map((t) => ({ item: t, value: Math.max(1, t.tokens) })),
              { x: pad, y: headH + pad, w: innerW, h: innerH },
            )
          : [];

      return {
        group: g,
        x: pc.rect.x + 1.5,
        y: pc.rect.y + 1.5,
        w: cw,
        h: ch,
        showHead,
        tiles: placedTiles,
      };
    });
  }, [groups, measuredW, height, actualTokens, formatRestLabel]);

  return (
    <View
      onLayout={(e) => {
        const w = Math.round(e.nativeEvent.layout.width);
        if (w > 120 && Math.abs(w - measuredW) >= 4) setMeasuredW(w);
      }}
      style={{
        width: "100%",
        height,
        borderRadius: 10,
        backgroundColor: theme.colors.surface2,
        position: "relative",
        overflow: "hidden",
      }}
    >
      {catLayouts.map((cl) => {
        const baseColor = CATEGORY_COLORS[cl.group.key] ?? ACCENT.blue;
        return (
          <View
            key={cl.group.key}
            style={{
              position: "absolute",
              left: cl.x,
              top: cl.y,
              width: cl.w,
              height: cl.h,
              borderRadius: 7,
              backgroundColor: dark ? `${baseColor}22` : `${baseColor}18`,
              borderWidth: 1,
              borderColor: dark ? `${baseColor}55` : `${baseColor}44`,
              overflow: "hidden",
            }}
          >
            {cl.showHead ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => onPickCategory(cl.group.key)}
                style={{
                  height: 18,
                  paddingHorizontal: 5,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <Text
                  numberOfLines={1}
                  style={{ fontSize: 9.5, fontWeight: "700", color: baseColor, flexShrink: 1 }}
                >
                  {categoryLabels[cl.group.key]}
                </Text>
                <Text
                  numberOfLines={1}
                  style={[{ fontSize: 9.5, fontWeight: "700", color: baseColor }, TABULAR_NUMS]}
                >
                  {formatCompactTokens(cl.group.tokens)}
                </Text>
              </Pressable>
            ) : null}

            {cl.tiles.map((pt) => {
              const tw = Math.max(0, pt.rect.w - 2.5);
              const th = Math.max(0, pt.rect.h - 2.5);
              if (tw < 8 || th < 8) return null;
              const isSelected = Boolean(pt.item.item && pt.item.item.id === selectedItemId);
              const canShowLabel = tw >= 52 && th >= 24;
              const canShowNum = tw >= 44 && th >= 38;
              return (
                <Pressable
                  key={pt.item.key}
                  accessibilityRole="button"
                  onPress={() => {
                    if (pt.item.item) onPickItem(pt.item.item);
                    else onPickCategory(cl.group.key);
                  }}
                  style={({ pressed }) => [
                    {
                      position: "absolute",
                      left: pt.rect.x + 1.25,
                      top: pt.rect.y + 1.25,
                      width: tw,
                      height: th,
                      borderRadius: 5,
                      paddingHorizontal: 5,
                      paddingVertical: 4,
                      justifyContent: "space-between",
                      backgroundColor: dark
                        ? isSelected
                          ? `${baseColor}55`
                          : `${baseColor}30`
                        : isSelected
                          ? `${baseColor}42`
                          : `${baseColor}24`,
                      borderWidth: isSelected ? 1.5 : 0,
                      borderColor: baseColor,
                      opacity: pressed ? 0.78 : 1,
                      overflow: "hidden",
                    },
                    webStyle({
                      cursor: "pointer",
                      boxShadow: dark
                        ? "inset 0 1px 0 rgba(255,255,255,0.12)"
                        : "inset 0 1px 0 rgba(255,255,255,0.52)",
                      transition: "opacity 130ms ease, filter 130ms ease",
                    }),
                  ]}
                >
                  {canShowLabel ? (
                    <Text
                      numberOfLines={th >= 56 ? 2 : 1}
                      style={{
                        fontSize: 9.5,
                        fontWeight: "600",
                        color: theme.colors.foreground,
                        lineHeight: 12.5,
                      }}
                    >
                      {pt.item.label}
                    </Text>
                  ) : null}
                  {canShowNum ? (
                    <Text
                      numberOfLines={1}
                      style={[
                        {
                          fontSize: 10,
                          fontWeight: "700",
                          color: baseColor,
                        },
                        TABULAR_NUMS,
                      ]}
                    >
                      {formatCompactTokens(pt.item.tokens)}
                      {tw >= 88 && pt.item.pct >= 1 ? ` · ${pt.item.pct.toFixed(1)}%` : ""}
                    </Text>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        );
      })}
    </View>
  );
});
