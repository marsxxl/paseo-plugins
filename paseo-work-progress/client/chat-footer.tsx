import type { PluginAgentSnapshot } from "@getpaseo/plugin";
import { useAgent, type PluginChatFooterItemProps } from "@getpaseo/plugin/client";
import { Icon, ScrollView } from "@getpaseo/plugin/client/ui";
import {
  type ComponentType,
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { Pressable, Text, View } from "react-native";
import { getCopy } from "./i18n";
import { computeStepStats } from "./progress-parser";
import type { WorkProgressStore } from "./progress-store";
import { useHydrateWorkProgressSettings } from "./settings-screen";
import { SpinnerRing } from "./spinner";
import { getProgressPalette, withAlpha } from "./theme-utils";
import { isWebDocumentHidden, subscribeWebVisibilityChange } from "./web";

const NOOP_UNSUBSCRIBE = () => {};
/**
 * Short sustained-running delay before revealing the chat footer card so rapid
 * step handoffs or agent switches never flash a transient banner.
 */
const FOOTER_SHOW_DELAY_MS = 200;

function selectAgentNeedsInput(agent: PluginAgentSnapshot): boolean {
  return agent.attentionReason === "permission";
}

/**
 * Lightweight Paseo v0.21+ `addChatFooterItem` live progress card at the bottom of
 * scrolling interactive chats (opt-in via Settings > showChatFooter).
 * Returns `null` immediately when disabled, idle, waiting for user input, or when no steps exist.
 */
export function createWorkProgressChatFooter(
  store: WorkProgressStore,
): ComponentType<PluginChatFooterItemProps> {
  return function WorkProgressChatFooter({ agentId, theme }: PluginChatFooterItemProps) {
    useHydrateWorkProgressSettings(store);

    const [expanded, setExpanded] = useState(false);
    const [docHidden, setDocHidden] = useState(() => isWebDocumentHidden());
    const [delaySatisfied, setDelaySatisfied] = useState(false);

    useEffect(() => subscribeWebVisibilityChange(setDocHidden), []);

    useEffect(() => {
      setExpanded(false);
      setDelaySatisfied(false);
    }, [agentId]);

    const subscribeSettings = useCallback(
      (onChange: () => void) => store.subscribeSettings(onChange),
      [],
    );
    const getSettings = useCallback(() => store.getSettings(), []);
    const settings = useSyncExternalStore(subscribeSettings, getSettings);
    const needsInput = Boolean(useAgent(agentId, selectAgentNeedsInput));

    const active = settings.showChatFooter && !docHidden && !needsInput && Boolean(agentId);

    const subscribeAgent = useCallback(
      (onChange: () => void) =>
        active && agentId ? store.subscribeAgent(agentId, onChange) : NOOP_UNSUBSCRIBE,
      [active, agentId],
    );
    const getSnapshot = useCallback(
      () => (active && agentId ? store.getAgentSnapshot(agentId) : null),
      [active, agentId],
    );
    const snapshot = useSyncExternalStore(subscribeAgent, getSnapshot);

    const locale = store.getLocale();
    const copy = useMemo(() => getCopy(locale), [locale, settings.language]);
    const palette = useMemo(() => getProgressPalette(theme), [theme]);

    const shouldShow = active && Boolean(snapshot?.isRunning) && (snapshot?.steps.length ?? 0) > 0;

    useEffect(() => {
      if (!shouldShow) {
        setDelaySatisfied(false);
        return;
      }
      const timer = setTimeout(() => {
        setDelaySatisfied(true);
      }, FOOTER_SHOW_DELAY_MS);
      return () => {
        clearTimeout(timer);
      };
    }, [shouldShow, agentId]);

    if (!shouldShow || !delaySatisfied || !snapshot) {
      return null;
    }

    const steps = snapshot.steps;

    const stats = computeStepStats(steps);
    const activeStep =
      steps.find((s) => s.status === "in_progress") ??
      steps.find((s) => s.status === "pending") ??
      steps[steps.length - 1];
    const ratioPct = stats.percent;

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
          <ScrollView
            style={{
              maxHeight: 200,
              borderTopWidth: 1,
              borderTopColor: theme.colors.border,
            }}
            contentContainerStyle={{
              paddingHorizontal: 11,
              paddingVertical: 8,
              gap: 5,
            }}
          >
            {steps.map((step, idx) => {
              const isDone = step.status === "done";
              const isFailed = step.status === "failed";
              const isSkipped = step.status === "skipped";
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
                  {isSkipped ? (
                    <View
                      style={{
                        width: 12,
                        height: 12,
                        borderRadius: 6,
                        backgroundColor: withAlpha(theme.colors.foregroundMuted, 0.16),
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <View
                        style={{
                          width: 6,
                          height: 1.5,
                          borderRadius: 1,
                          backgroundColor: withAlpha(theme.colors.foregroundMuted, 0.72),
                        }}
                      />
                    </View>
                  ) : (
                    <Icon name={iconName} size={12} color={iconColor} />
                  )}
                  <Text
                    numberOfLines={1}
                    style={{
                      flex: 1,
                      minWidth: 0,
                      fontSize: 12,
                      color:
                        isDone || isSkipped
                          ? theme.colors.foregroundMuted
                          : theme.colors.foreground,
                      fontWeight: isRunningStep ? "600" : "400",
                      textDecorationLine: isSkipped ? "line-through" : "none",
                    }}
                  >
                    {step.title}
                  </Text>
                </View>
              );
            })}
          </ScrollView>
        ) : null}
      </View>
    );
  };
}
