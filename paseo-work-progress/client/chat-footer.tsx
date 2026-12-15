import type { PluginChatFooterItemProps } from "@getpaseo/plugin/client";
import { Icon } from "@getpaseo/plugin/client/ui";
import { type ComponentType, useCallback, useMemo, useState, useSyncExternalStore } from "react";
import { Pressable, Text, View } from "react-native";
import { getCopy } from "./i18n";
import { computeStepStats } from "./progress-parser";
import type { WorkProgressStore } from "./progress-store";
import { SpinnerRing } from "./spinner";
import { getProgressPalette } from "./theme-utils";

const NOOP_UNSUBSCRIBE = () => {};

/**
 * Lightweight Paseo v0.21+ `addChatFooterItem` live progress card at the bottom of
 * scrolling interactive chats (opt-in via Settings > showChatFooter).
 * Returns `null` immediately when disabled, idle, or when no steps exist.
 */
export function createWorkProgressChatFooter(
  store: WorkProgressStore,
): ComponentType<PluginChatFooterItemProps> {
  return function WorkProgressChatFooter({ agentId, theme }: PluginChatFooterItemProps) {
    const [expanded, setExpanded] = useState(false);

    const subscribeSettings = useCallback(
      (onChange: () => void) => store.subscribeSettings(onChange),
      [],
    );
    const getSettings = useCallback(() => store.getSettings(), []);
    const settings = useSyncExternalStore(subscribeSettings, getSettings);

    const subscribeAgent = useCallback(
      (onChange: () => void) =>
        settings.showChatFooter && agentId
          ? store.subscribeAgent(agentId, onChange)
          : NOOP_UNSUBSCRIBE,
      [settings.showChatFooter, agentId],
    );
    const getSnapshot = useCallback(
      () => (settings.showChatFooter && agentId ? store.getAgentSnapshot(agentId) : null),
      [settings.showChatFooter, agentId],
    );
    const snapshot = useSyncExternalStore(subscribeAgent, getSnapshot);

    const locale = store.getLocale();
    const copy = useMemo(() => getCopy(locale), [locale, settings.language]);
    const palette = useMemo(() => getProgressPalette(theme), [theme]);

    if (!settings.showChatFooter || !snapshot || !snapshot.isRunning) {
      return null;
    }

    const steps = snapshot.steps;
    if (steps.length === 0) {
      return null;
    }

    const stats = computeStepStats(steps);
    const activeStep =
      steps.find((s) => s.status === "in_progress") ??
      steps.find((s) => s.status === "pending") ??
      steps[steps.length - 1];
    const ratioPct = stats.total > 0 ? Math.round((stats.done / stats.total) * 100) : 0;

    return (
      <View
        style={{
          marginTop: 8,
          borderRadius: 10,
          borderWidth: 1,
          borderColor: theme.colors.border,
          backgroundColor: theme.colors.surface1,
          overflow: "hidden",
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={copy.pluginTitle}
          onPress={() => setExpanded((prev) => !prev)}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            paddingHorizontal: 11,
            paddingVertical: 8,
          }}
        >
          <SpinnerRing size={13} color={palette.accent} trackColor={theme.colors.border} />
          <Text
            numberOfLines={1}
            style={{
              flex: 1,
              fontSize: theme.fontSize?.sm ?? 12.5,
              fontWeight: "600",
              color: theme.colors.foreground,
            }}
          >
            {activeStep?.title || copy.pluginTitle}
          </Text>
          <Text
            style={{
              fontSize: 11.5,
              fontWeight: "600",
              color: theme.colors.foregroundMuted,
            }}
          >
            {stats.done}/{stats.total} · {ratioPct}%
          </Text>
          <Icon
            name={expanded ? "ChevronUp" : "ChevronDown"}
            size={13}
            color={theme.colors.foregroundMuted}
          />
        </Pressable>

        {/* Thin progress bar */}
        <View
          style={{
            height: 2,
            backgroundColor: theme.colors.surface2,
            width: "100%",
          }}
        >
          <View
            style={{
              height: 2,
              width: `${Math.max(4, Math.min(100, ratioPct))}%`,
              backgroundColor: palette.accent,
            }}
          />
        </View>

        {expanded ? (
          <View
            style={{
              paddingHorizontal: 11,
              paddingVertical: 8,
              gap: 5,
              borderTopWidth: 1,
              borderTopColor: theme.colors.border,
            }}
          >
            {steps.map((step, idx) => {
              const isDone = step.status === "done";
              const isFailed = step.status === "failed";
              const isRunningStep = step.status === "in_progress";
              const iconName = isDone
                ? "CheckCircle2"
                : isFailed
                  ? "AlertCircle"
                  : isRunningStep
                    ? "Loader"
                    : "Circle";
              const iconColor = isDone
                ? theme.colors.statusSuccess
                : isFailed
                  ? theme.colors.statusDanger
                  : isRunningStep
                    ? palette.accent
                    : theme.colors.foregroundMuted;
              return (
                <View
                  key={`${step.id}-${idx}`}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 7,
                  }}
                >
                  <Icon name={iconName} size={12} color={iconColor} />
                  <Text
                    numberOfLines={1}
                    style={{
                      flex: 1,
                      fontSize: 12,
                      color: isDone
                        ? theme.colors.foregroundMuted
                        : theme.colors.foreground,
                      fontWeight: isRunningStep ? "600" : "400",
                    }}
                  >
                    {step.title}
                  </Text>
                </View>
              );
            })}
          </View>
        ) : null}
      </View>
    );
  };
}
