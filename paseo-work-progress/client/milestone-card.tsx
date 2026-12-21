import type { PluginTimelineItemProps } from "@getpaseo/plugin/client";
import { Icon } from "@getpaseo/plugin/client/ui";
import { memo, useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Pressable, Text, View } from "react-native";
import type { ProgressMilestoneData, StepStatus } from "../shared/contracts";
import { getCopy } from "./i18n";
import {
  makeCompletedRingSvg,
  makeFailedRingSvg,
  makeProgressRingSvg,
} from "./icons";
import { buildMilestoneHeadline, computeStepStats, stableTodoCallId } from "./progress-parser";
import type { WorkProgressStore } from "./progress-store";
import {
  getOpticalCardStyle,
  getProgressPalette,
  type ProgressPalette,
  SegmentedStepBar,
  TABULAR_NUMS,
  withAlpha,
} from "./theme-utils";

const EMPTY_STEP_STATS = computeStepStats([]);
const EMPTY_STATUSES: readonly StepStatus[] = [];

export function createMilestoneRenderer(store: WorkProgressStore) {
  const ProgressMilestoneCard = memo(function ProgressMilestoneCard({
    agentId,
    item,
    timestamp,
    theme,
    host,
    layout,
  }: PluginTimelineItemProps<ProgressMilestoneData>) {
    const [expanded, setExpanded] = useState(false);

    useEffect(() => {
      if (host?.id) {
        store.setHostId(host.id);
      }
    }, [host?.id]);

    useEffect(() => {
      if (agentId) {
        store.seedFromMilestone(agentId, item.data, timestamp);
      }
    }, [agentId, item.data, timestamp]);

    const todoSignature = useMemo(
      () =>
        item.data.toolName === "todo" && item.data.steps.length > 0
          ? stableTodoCallId(item.data.steps)
          : null,
      [item.data.toolName, item.data.steps],
    );

    useEffect(() => {
      if (!todoSignature) return;
      return store.registerMountedTodoSignature(todoSignature);
    }, [todoSignature]);

    const subscribeSettings = useCallback(
      (onChange: () => void) => store.subscribeSettings(onChange),
      [],
    );
    const getSettings = useCallback(() => store.getSettings(), []);
    const settings = useSyncExternalStore(subscribeSettings, getSettings);

    const locale = store.getLocale();
    const copy = useMemo(() => getCopy(locale), [locale, settings.language]);
    const palette = useMemo(() => getProgressPalette(theme), [theme]);

    const data = item.data;

    const isHiddenMode =
      settings.timelineMode === "hidden" || settings.timelineMode === "original";

    const stats = useMemo(
      () => (isHiddenMode ? EMPTY_STEP_STATS : computeStepStats(data.steps)),
      [isHiddenMode, data.steps],
    );
    const headline = useMemo(
      () => (isHiddenMode ? "" : buildMilestoneHeadline(data, copy, stats)),
      [isHiddenMode, data, copy, stats],
    );
    const stepStatuses = useMemo(
      () => (isHiddenMode ? EMPTY_STATUSES : data.steps.map((s) => s.status)),
      [isHiddenMode, data.steps],
    );

    if (isHiddenMode) {
      return null;
    }

    const canExpand = data.steps.length > 0;

    const delta = data.deltaAction;
    const isToolFailed = data.status === "failed";
    const isSkippedTone =
      !isToolFailed &&
      ((Boolean(delta) &&
        stats.total === 0 &&
        (delta?.status === "skipped" || delta?.kind === "delete")) ||
        stats.allSkipped);
    const tone =
      delta && stats.total === 0
        ? isToolFailed || delta.status === "failed"
          ? {
              color: palette.danger,
              stripColor: palette.danger,
              icon: makeFailedRingSvg(palette.danger),
              countText: "!",
            }
          : delta.kind === "delete"
            ? {
                color: withAlpha(theme.colors.foregroundMuted, 0.72),
                stripColor: null,
                icon: makeProgressRingSvg(0, withAlpha(theme.colors.foregroundMuted, 0.5)),
                countText: "−",
              }
            : delta.status === "done"
              ? {
                  color: palette.success,
                  stripColor: null,
                  icon: makeCompletedRingSvg(palette.success),
                  countText: "✓",
                }
              : delta.status === "in_progress"
                ? {
                    color: palette.accent,
                    stripColor: palette.accent,
                    icon: makeProgressRingSvg(50, palette.accent),
                    countText: "●",
                  }
                : delta.status === "skipped"
                  ? {
                      color: withAlpha(theme.colors.foregroundMuted, 0.72),
                      stripColor: null,
                      icon: makeProgressRingSvg(0, withAlpha(theme.colors.foregroundMuted, 0.5)),
                      countText: "−",
                    }
                  : {
                      color: theme.colors.foregroundMuted,
                      stripColor: null,
                      icon: makeProgressRingSvg(0, theme.colors.foregroundMuted),
                      countText: delta.kind === "create" ? "+" : "•",
                    }
        : stats.failed > 0 || isToolFailed
          ? {
              color: palette.danger,
              stripColor: palette.danger,
              icon: makeFailedRingSvg(palette.danger),
              countText: stats.total > 0 ? `${stats.done}/${stats.total}` : "!",
            }
          : stats.allDone
            ? {
                color: palette.success,
                stripColor: null,
                icon: makeCompletedRingSvg(palette.success),
                countText: `${stats.done}/${stats.total}`,
              }
            : stats.allSkipped
              ? {
                  color: withAlpha(theme.colors.foregroundMuted, 0.72),
                  stripColor: null,
                  icon: makeProgressRingSvg(0, withAlpha(theme.colors.foregroundMuted, 0.5)),
                  countText: "−",
                }
              : stats.inProgress > 0
                ? {
                    color: palette.accent,
                    stripColor: palette.accent,
                    icon: makeProgressRingSvg(Math.max(12, stats.percent), palette.accent),
                    countText: `${stats.currentIndex}/${stats.total}`,
                  }
                : {
                    color: theme.colors.foregroundMuted,
                    stripColor: null,
                    icon: makeProgressRingSvg(stats.percent, theme.colors.foregroundMuted),
                    countText:
                      delta?.kind === "create"
                        ? "+"
                        : stats.total > 0
                          ? `${stats.done}/${stats.total}`
                          : "•",
                  };

    if (settings.timelineMode === "compact") {
      return (
        <View style={{ paddingVertical: 2 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={headline}
            disabled={!canExpand}
            onPress={() => canExpand && setExpanded((v) => !v)}
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              paddingVertical: 3,
              opacity: pressed && canExpand ? 0.72 : 1,
            })}
          >
            <Icon icon={tone.icon} size={14} color={tone.color} />
            <Text
              style={[
                {
                  fontSize: 11.5,
                  fontWeight: "600",
                  color: tone.color,
                },
                TABULAR_NUMS,
              ]}
            >
              {tone.countText}
            </Text>
            <Text
              numberOfLines={1}
              style={{
                flex: 1,
                fontSize: 12,
                color: isSkippedTone
                  ? withAlpha(theme.colors.foregroundMuted, 0.78)
                  : theme.colors.foregroundMuted,
                textDecorationLine: isSkippedTone ? "line-through" : "none",
              }}
            >
              {headline}
            </Text>
            {canExpand ? (
              <Icon
                name={expanded ? "ChevronUp" : "ChevronDown"}
                size={13}
                color={theme.colors.foregroundMuted}
              />
            ) : null}
          </Pressable>
          {expanded && canExpand ? (
            <View
              style={[
                getOpticalCardStyle(theme, { radius: 10 }),
                {
                  marginTop: 6,
                  overflow: "hidden",
                },
              ]}
            >
              <InlineStepper steps={data.steps} theme={theme} palette={palette} />
            </View>
          ) : null}
        </View>
      );
    }

    return (
      <View
        style={[
          getOpticalCardStyle(theme, { radius: 11 }),
          {
            position: "relative",
            marginVertical: 3.5,
            overflow: "hidden",
          },
        ]}
      >
        {tone.stripColor ? (
          <View
            style={{
              position: "absolute",
              left: 4,
              top: 7,
              bottom: 7,
              width: 2.5,
              borderRadius: 99,
              backgroundColor: tone.stripColor,
            }}
          />
        ) : null}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={headline}
          disabled={!canExpand}
          onPress={() => canExpand && setExpanded((v) => !v)}
          style={({ pressed }) => ({
            paddingHorizontal: layout.compact ? 10 : 12,
            paddingVertical: 8,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            opacity: pressed && canExpand ? 0.78 : 1,
          })}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1, minWidth: 0 }}>
            <Icon icon={tone.icon} size={14.5} color={tone.color} />
            <Text
              style={[
                {
                  fontSize: 11.5,
                  fontWeight: "700",
                  color: tone.color,
                },
                TABULAR_NUMS,
              ]}
            >
              {tone.countText}
            </Text>
            <Text
              numberOfLines={expanded ? undefined : 1}
              style={{
                flex: 1,
                fontSize: 12,
                lineHeight: 17,
                fontWeight: stats.inProgress > 0 ? "500" : "400",
                color: isSkippedTone
                  ? theme.colors.foregroundMuted
                  : theme.colors.foreground,
                textDecorationLine: isSkippedTone ? "line-through" : "none",
              }}
            >
              {headline}
            </Text>
          </View>

          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 0 }}>
            {!layout.compact && stepStatuses.length > 1 && stepStatuses.length <= 12 ? (
              <View style={{ width: Math.min(72, stepStatuses.length * 10) }}>
                <SegmentedStepBar statuses={stepStatuses} palette={palette} height={4.5} gap={1.5} />
              </View>
            ) : null}
            {canExpand ? (
              <Icon
                name={expanded ? "ChevronUp" : "ChevronDown"}
                size={13.5}
                color={theme.colors.foregroundMuted}
              />
            ) : null}
          </View>
        </Pressable>

        {expanded && canExpand ? (
          <View
            style={{
              borderTopWidth: 1,
              borderTopColor: theme.colors.border,
            }}
          >
            <InlineStepper steps={data.steps} theme={theme} palette={palette} />
          </View>
        ) : null}
      </View>
    );
  });

  // Paseo's addTimelineRenderer checks `typeof Component === "function"`,
  // so expose a thin function component wrapping the memoized card.
  return function ProgressMilestoneRenderer(
    props: PluginTimelineItemProps<ProgressMilestoneData>,
  ) {
    return <ProgressMilestoneCard {...props} />;
  };
}

function InlineStepper({
  steps,
  theme,
  palette,
}: {
  steps: ProgressMilestoneData["steps"];
  theme: PluginTimelineItemProps["theme"];
  palette: ProgressPalette;
}) {
  return (
    <View>
      {steps.map((step, idx) => {
        const isDone = step.status === "done";
        const isCurrent = step.status === "in_progress";
        const isFailed = step.status === "failed";
        const isSkipped = step.status === "skipped";
        const indexStr = String(idx + 1).padStart(2, "0");

        return (
          <View
            key={`${step.id}-${idx}`}
            style={{
              flexDirection: "row",
              alignItems: "flex-start",
              gap: 7.5,
              paddingHorizontal: 11,
              paddingVertical: 6.5,
              borderTopWidth: idx === 0 ? 0 : 1,
              borderTopColor: theme.colors.border,
              backgroundColor: isCurrent
                ? palette.accentCardBg
                : isFailed
                  ? palette.dangerSoft
                  : "transparent",
            }}
          >
            <View
              style={{
                width: 14,
                height: 17,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {isDone ? (
                <View
                  style={{
                    width: 13.5,
                    height: 13.5,
                    borderRadius: 7,
                    backgroundColor: palette.successSoft,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Icon name="Check" size={8} color={palette.success} />
                </View>
              ) : isCurrent ? (
                <View
                  style={{
                    width: 7.5,
                    height: 7.5,
                    borderRadius: 4,
                    backgroundColor: palette.accent,
                  }}
                />
              ) : isFailed ? (
                <Icon name="AlertCircle" size={13} color={palette.danger} />
              ) : isSkipped ? (
                <View
                  style={{
                    width: 11,
                    height: 11,
                    borderRadius: 5.5,
                    backgroundColor: withAlpha(theme.colors.foregroundMuted, 0.14),
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <View
                    style={{
                      width: 5.5,
                      height: 1.5,
                      borderRadius: 1,
                      backgroundColor: withAlpha(theme.colors.foregroundMuted, 0.65),
                    }}
                  />
                </View>
              ) : (
                <View
                  style={{
                    width: 11,
                    height: 11,
                    borderRadius: 5.5,
                    borderWidth: 1.4,
                    borderColor: withAlpha(theme.colors.foregroundMuted, 0.38),
                  }}
                />
              )}
            </View>

            <Text
              style={[
                {
                  fontSize: 10.5,
                  lineHeight: 17,
                  fontWeight: "600",
                  color: isCurrent
                    ? palette.accent
                    : isFailed
                      ? palette.danger
                      : withAlpha(theme.colors.foregroundMuted, 0.72),
                },
                TABULAR_NUMS,
              ]}
            >
              {indexStr}
            </Text>

            <Text
              style={{
                flex: 1,
                minWidth: 0,
                flexShrink: 1,
                fontSize: 12,
                lineHeight: 17,
                fontWeight: isCurrent || isFailed ? "600" : "400",
                color:
                  isCurrent || isFailed
                    ? theme.colors.foreground
                    : isDone
                      ? withAlpha(theme.colors.foreground, 0.84)
                      : theme.colors.foregroundMuted,
                textDecorationLine: isSkipped ? "line-through" : "none",
              }}
            >
              {step.title}
            </Text>
          </View>
        );
      })}
    </View>
  );
}
