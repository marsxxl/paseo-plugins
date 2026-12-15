import type { PluginComposerPillPopoverProps } from "@getpaseo/plugin/client";
import { Icon, ScrollView } from "@getpaseo/plugin/client/ui";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import type { SessionTelemetry } from "../shared/contracts.js";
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
  webStyle,
} from "./design.js";
import { formatCompactTokens, formatDurationMs, formatSpeed } from "./format.js";
import { getStrings } from "./i18n.js";
import { SPEED_ICON } from "./icons.js";
import { useAgentTelemetry, useDashboardPreferences } from "./use-telemetry.js";

export type GlobalDashboardOpener = (
  workspaceId: string,
  agentId: string,
  tab?: "current" | "global" | "activity" | "models" | "share",
) => void;

export function SpeedPopoverBody(props: {
  agentId: string;
  workspaceId: string;
  theme: PluginComposerPillPopoverProps["theme"];
  compact: boolean;
  close: () => void;
  openGlobalDashboard: GlobalDashboardOpener;
  embedded?: boolean;
}) {
  const { data } = useAgentTelemetry(props.agentId);
  const { values: prefs } = useDashboardPreferences();
  return <SpeedPopoverView {...props} data={data} prefs={prefs} />;
}

export function SpeedPopoverView({
  agentId,
  workspaceId,
  theme,
  compact,
  close,
  openGlobalDashboard,
  embedded = false,
  data,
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
  prefs: DashboardSettings;
}) {
  const t = getStrings(prefs.language);
  const ty = getTypeScale(prefs.fontDensity);
  const isEn = prefs.language === "en";
  const isTw = prefs.language === "zh-TW";
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const sp = data?.speed;
  const ctx = data?.context;
  const tok = data?.tokens;
  const hero = sp?.liveTokPerSec ?? sp?.lastTurnTokPerSec ?? sp?.avgTokPerSec ?? null;
  const history = sp?.history ?? [];
  const recentHistory = history.slice(-18);
  const isScrubbing = hoveredIdx !== null && hoveredIdx >= 0 && hoveredIdx < recentHistory.length;
  const displaySpeed = isScrubbing ? (recentHistory[hoveredIdx] ?? hero) : hero;

  const histMin = history.length >= 2 ? Math.min(...history) : null;
  const histMax = history.length >= 2 ? Math.max(...history) : null;
  const histPeak = history.length > 0 ? Math.max(...history, 1) : 1;

  const avgSpeed = sp?.avgTokPerSec ?? null;
  const deltaVsAvgPct =
    displaySpeed !== null && avgSpeed !== null && avgSpeed > 0
      ? Math.round(((displaySpeed - avgSpeed) / avgSpeed) * 100)
      : null;

  const decodeMs = Math.max(0, sp?.totalDecodeMs ?? 0);
  const waitMs = Math.max(0, sp?.totalWaitMs ?? Math.max(0, (sp?.totalWallMs ?? 0) - decodeMs));
  const toolMs = Math.max(0, sp?.totalToolMs ?? 0);
  const activeTotalMs = decodeMs + waitMs + toolMs;

  const primaryAccent = sp?.isStreaming ? ACCENT.emerald : ACCENT.blue;

  const ttftDisplay =
    sp?.p50TtftMs !== null &&
    sp?.p50TtftMs !== undefined &&
    sp?.ttftMs !== null &&
    sp?.ttftMs !== undefined
      ? `${formatDurationMs(sp.p50TtftMs)} / ${formatDurationMs(sp.ttftMs)}`
      : sp?.ttftMs !== null && sp?.ttftMs !== undefined
        ? formatDurationMs(sp.ttftMs)
        : "--";

  const sampledOutText =
    sp && sp.sampledOutputTokens > 0
      ? `${formatCompactTokens(sp.sampledOutputTokens)} / ${formatCompactTokens(tok?.outputTokens ?? sp.sampledOutputTokens)}`
      : formatCompactTokens(tok?.outputTokens ?? 0);

  const bodyGap = Math.max(7.5, ty.gap - 0.5);

  const headerRow = (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 5.5 }}>
        <Icon icon={SPEED_ICON} size={13.5} color={primaryAccent} />
        <Text style={{ fontSize: ty.section, fontWeight: "600", color: theme.colors.foreground }}>
          {sp?.isStreaming ? t.liveStreaming : t.latestDecode}
        </Text>
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 1 }}>
        {sp?.isStreaming ? (
          <TintedPill
            label="LIVE"
            color={ACCENT.emerald}
            backgroundColor={ACCENT.emeraldSoft}
            fontSize={ty.micro}
            dot
          />
        ) : data?.status === "running" ? (
          <TintedPill
            label={t.runningBusy}
            color={ACCENT.amber}
            backgroundColor={ACCENT.amberSoft}
            fontSize={ty.micro}
            dot
          />
        ) : null}
        {data?.provider ? (
          <ProviderDotLabel
            provider={data.provider}
            suffix={data.modelLabel}
            theme={theme}
            fontSize={ty.sub}
          />
        ) : null}
      </View>
    </View>
  );

  const bodySections = (
    <>

      {/* Clean Full-Width Speed Hero + Interactive 0ms Scrub History Bars */}
      <View
        style={[
          getOpticalCardStyle(theme, {
            radius: 12,
            borderColor: sp?.isStreaming ? ACCENT.emeraldBorder : undefined,
          }),
          {
            paddingHorizontal: 11,
            paddingVertical: 9.5,
            gap: 6,
          },
        ]}
      >
        <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 10 }}>
          <View style={{ flexShrink: 1, gap: 3 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              <View style={{ flexDirection: "row", alignItems: "baseline", gap: 3.5 }}>
                <Text
                  style={[
                    {
                      fontSize: ty.hero + 4,
                      fontWeight: "700",
                      letterSpacing: -0.8,
                      color: sp?.isStreaming && !isScrubbing ? ACCENT.emerald : theme.colors.foreground,
                    },
                    TABULAR_NUMS,
                  ]}
                >
                  {formatSpeed(displaySpeed)}
                </Text>
                <Text style={{ fontSize: ty.sub, fontWeight: "500", color: theme.colors.foregroundMuted }}>
                  tok/s{sp?.estimated ? "≈" : ""}
                </Text>
              </View>
              {deltaVsAvgPct !== null && (isScrubbing || Math.abs(deltaVsAvgPct) >= 5) ? (
                <TintedPill
                  label={`${isEn ? "vs avg" : isTw ? "較均值" : "较均值"} ${deltaVsAvgPct >= 0 ? "+" : ""}${deltaVsAvgPct}%`}
                  color={deltaVsAvgPct >= 0 ? ACCENT.emerald : ACCENT.amber}
                  backgroundColor={deltaVsAvgPct >= 0 ? ACCENT.emeraldSoft : ACCENT.amberSoft}
                  fontSize={9.5}
                />
              ) : null}
            </View>
            <Text numberOfLines={1} style={[{ fontSize: ty.micro + 0.5, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
              {isScrubbing
                ? `${isEn ? "Sample" : isTw ? "採樣" : "采样"} #${hoveredIdx + 1}${histMin !== null && histMax !== null ? ` · ${formatSpeed(histMin)}–${formatSpeed(histMax)}` : ""}`
                : histMin !== null && histMax !== null
                  ? `${isEn ? "Range" : isTw ? "波動區間" : "波动区间"} ${formatSpeed(histMin)} – ${formatSpeed(histMax)} tok/s`
                  : data?.modelLabel ?? "--"}
            </Text>
          </View>

          {/* Interactive Inline Speed History Bars with 0ms Hover/Press Scrub */}
          {recentHistory.length >= 2 ? (
            <View style={{ width: 116, gap: 2.5 }}>
              <View
                onPointerLeave={() => setHoveredIdx(null)}
                style={[
                  {
                    height: 28,
                    flexDirection: "row",
                    alignItems: "flex-end",
                    gap: 2,
                    position: "relative",
                  },
                  webStyle({ cursor: "crosshair" }),
                ]}
              >
                {avgSpeed !== null && avgSpeed > 0 ? (
                  <View
                    pointerEvents="none"
                    style={{
                      position: "absolute",
                      left: 0,
                      right: 0,
                      bottom: Math.max(2, Math.min(25, Math.round((avgSpeed / histPeak) * 26))),
                      height: 1,
                      backgroundColor: theme.colors.foregroundMuted,
                      opacity: 0.42,
                    }}
                  />
                ) : null}
                {recentHistory.map((val, idx, arr) => {
                  const isLast = idx === arr.length - 1;
                  const isHov = hoveredIdx === idx;
                  const hPct = Math.max(16, Math.round((val / histPeak) * 100));
                  return (
                    <Pressable
                      key={idx}
                      onPointerEnter={() => setHoveredIdx(idx)}
                      onPress={() => setHoveredIdx((cur) => (cur === idx ? null : idx))}
                      style={{
                        flex: 1,
                        height: "100%",
                        justifyContent: "flex-end",
                      }}
                    >
                      <View
                        style={[
                          {
                            width: "100%",
                            height: `${hPct}%`,
                            borderTopLeftRadius: 2,
                            borderTopRightRadius: 2,
                            backgroundColor: primaryAccent,
                            opacity: isScrubbing ? (isHov ? 1 : 0.28) : isLast ? 0.92 : 0.36,
                            transform: [{ scaleY: isHov ? 1.07 : 1 }],
                          },
                          webStyle({ transition: "opacity 110ms ease, transform 110ms ease" }),
                        ]}
                      />
                    </Pressable>
                  );
                })}
              </View>
              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <Text style={[{ fontSize: 9, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
                  {avgSpeed !== null
                    ? `${isEn ? "Avg" : "均"} ${formatSpeed(avgSpeed)}/s`
                    : `${history.length}x`}
                </Text>
                <Text style={[{ fontSize: 9, fontWeight: "600", color: primaryAccent }, TABULAR_NUMS]}>
                  {isScrubbing
                    ? `#${hoveredIdx + 1}`
                    : sp?.isStreaming
                      ? isEn
                        ? "Live"
                        : "流式"
                      : isEn
                        ? "Latest"
                        : "最新"}
                </Text>
              </View>
            </View>
          ) : null}
        </View>
      </View>

      {/* Unified 2x2 Hairline Card */}
      <View
        style={[
          getOpticalCardStyle(theme, { radius: 11 }),
          { overflow: "hidden" },
        ]}
      >
        <View style={{ flexDirection: "row", borderBottomWidth: 1, borderBottomColor: theme.colors.border }}>
          <HairlineCell
            label={t.sessionDecode}
            value={formatSpeed(sp?.avgTokPerSec ?? null)}
            unit="tok/s"
            subSize={ty.sub}
            valSize={ty.body + 2}
            microSize={ty.micro}
            pad={ty.cardPad}
            rightBorder
            theme={theme}
          />
          <HairlineCell
            label={t.e2eSpeed}
            value={formatSpeed(sp?.e2eTokPerSec ?? null)}
            unit="tok/s"
            subSize={ty.sub}
            valSize={ty.body + 2}
            microSize={ty.micro}
            pad={ty.cardPad}
            theme={theme}
          />
        </View>
        <View style={{ flexDirection: "row" }}>
          <HairlineCell
            label={t.ttftP50Latest}
            value={ttftDisplay}
            subSize={ty.sub}
            valSize={ty.body + 1}
            microSize={ty.micro}
            pad={ty.cardPad}
            rightBorder
            theme={theme}
          />
          <HairlineCell
            label={t.peakDecode}
            value={formatSpeed(sp?.peakTokPerSec ?? null)}
            unit="tok/s"
            accentColor={ACCENT.blue}
            subSize={ty.sub}
            valSize={ty.body + 2}
            microSize={ty.micro}
            pad={ty.cardPad}
            theme={theme}
          />
        </View>
      </View>

      {/* Timing Breakdown Visual Strip */}
      {activeTotalMs > 0 ? (
        <View
          style={[
            getOpticalCardStyle(theme, { radius: 10.5 }),
            {
              paddingHorizontal: 10,
              paddingVertical: 7.5,
              gap: 5,
            },
          ]}
        >
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <Text style={{ fontSize: ty.sub, fontWeight: "600", color: theme.colors.foreground }}>
              {isEn ? "Time allocation" : isTw ? "耗時去向分佈" : "耗时去向分布"}
            </Text>
            <Text style={[{ fontSize: ty.micro + 0.5, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
              {formatDurationMs(decodeMs)} / {formatDurationMs(activeTotalMs)}
            </Text>
          </View>
          <SegmentedBar
            height={5}
            trackColor={theme.colors.surface2}
            segments={[
              { key: "decode", value: decodeMs, color: primaryAccent },
              { key: "wait", value: waitMs, color: ACCENT.amber },
              { key: "tool", value: toolMs, color: ACCENT.teal },
            ]}
          />
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
            {[
              { lbl: `${isEn ? "Decode" : isTw ? "解碼" : "解码"} ${formatDurationMs(decodeMs)}`, col: primaryAccent },
              { lbl: `${isEn ? "Wait" : isTw ? "等待/首字" : "等待/首字"} ${formatDurationMs(waitMs)}`, col: ACCENT.amber },
              { lbl: `${isEn ? "Tools" : "工具"} ${formatDurationMs(toolMs)}`, col: ACCENT.teal },
            ].map((item) => (
              <View key={item.lbl} style={{ flexDirection: "row", alignItems: "center", gap: 3.5 }}>
                <View style={{ width: 5.5, height: 5.5, borderRadius: 3, backgroundColor: item.col }} />
                <Text numberOfLines={1} style={[{ fontSize: 9.5, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
                  {item.lbl}
                </Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}

      {/* Compact Sampled Output Row */}
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
        <Text style={{ fontSize: ty.sub, color: theme.colors.foregroundMuted }}>{t.sampledOutputLabel}</Text>
        <Text style={[{ fontSize: ty.sub, fontWeight: "600", color: theme.colors.foreground }, TABULAR_NUMS]}>
          {sampledOutText}
          {tok && tok.thinkingTokens > 0
            ? ` (${t.thinkingShort} ${formatCompactTokens(tok.thinkingTokens)})`
            : ""}
        </Text>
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
      <Text style={[{ fontSize: ty.micro + 0.5, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
        {t.turnsSteps(ctx?.turns ?? 0, ctx?.steps ?? 0)} · {t.samplesCount(sp?.sampleCount ?? 0)}
      </Text>
      <TactileButton
        onPress={() => {
          close();
          openGlobalDashboard(workspaceId, agentId, "models");
        }}
        style={{
          paddingHorizontal: 8.5,
          paddingVertical: 4.5,
          borderRadius: 6.5,
          backgroundColor: ACCENT.blueSoft,
        }}
      >
        <Text style={{ fontSize: ty.sub, fontWeight: "600", color: ACCENT.blue }}>
          {t.viewSpeedBoard}
        </Text>
      </TactileButton>
    </View>
  );

  if (embedded) {
    return (
      <View style={{ backgroundColor: theme.colors.surface0, gap: bodyGap }}>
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
        width: compact ? "100%" : Math.min(358, ty.popoverWidth + 12),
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
          paddingHorizontal: ty.pad,
          paddingTop: ty.pad,
          paddingBottom: Math.max(6, bodyGap - 0.5),
        }}
      >
        {headerRow}
      </View>
      <ScrollView
        style={{ flexShrink: 1, minHeight: 0 }}
        contentContainerStyle={{
          paddingHorizontal: ty.pad,
          paddingBottom: Math.max(8, bodyGap),
          gap: bodyGap,
        }}
      >
        {bodySections}
      </ScrollView>
      <View
        style={{
          flexShrink: 0,
          paddingHorizontal: ty.pad,
          paddingTop: 7.5,
          paddingBottom: ty.pad,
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

function HairlineCell({
  label,
  value,
  unit,
  accentColor,
  subSize,
  valSize,
  microSize,
  pad,
  rightBorder = false,
  theme,
}: {
  label: string;
  value: string;
  unit?: string;
  accentColor?: string;
  subSize: number;
  valSize: number;
  microSize: number;
  pad: number;
  rightBorder?: boolean;
  theme: PluginComposerPillPopoverProps["theme"];
}) {
  return (
    <View
      style={{
        flex: 1,
        paddingHorizontal: pad + 1,
        paddingVertical: pad - 1.5,
        borderRightWidth: rightBorder ? 1 : 0,
        borderRightColor: theme.colors.border,
        gap: 2,
      }}
    >
      <Text numberOfLines={1} style={{ fontSize: subSize - 0.3, color: theme.colors.foregroundMuted }}>
        {label}
      </Text>
      <View style={{ flexDirection: "row", alignItems: "baseline", gap: 3 }}>
        <Text
          numberOfLines={1}
          style={[
            {
              fontSize: valSize,
              fontWeight: "700",
              color: accentColor ?? theme.colors.foreground,
            },
            TABULAR_NUMS,
          ]}
        >
          {value}
        </Text>
        {unit && value !== "--" ? (
          <Text style={{ fontSize: microSize, color: theme.colors.foregroundMuted }}>{unit}</Text>
        ) : null}
      </View>
    </View>
  );
}

export function createSpeedPopover(openGlobalDashboard: GlobalDashboardOpener) {
  return function SpeedPopover(props: PluginComposerPillPopoverProps) {
    return (
      <SpeedPopoverBody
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
