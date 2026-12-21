import type { PluginSidebarItemProps } from "@getpaseo/plugin/client";
import { Icon, SidebarRow } from "@getpaseo/plugin/client/ui";
import { Fragment } from "react";
import { Platform, Pressable, Text, View, type ViewProps } from "react-native";
import { TASKS_SCREEN_ID, type TaskLane } from "../shared/contracts";
import { isDarkSurface, mixColor, webStyle, withAlphaColor } from "./optical-ui";
import { useTasksSidebarSnapshot, type TasksBoardStore } from "./tasks-store";

type WebExtraProps = Record<string, unknown>;

function webProps(props: WebExtraProps): Partial<ViewProps> {
  if (Platform.OS !== "web") return {};
  return props as Partial<ViewProps>;
}

export function createTasksSidebarItem(store: TasksBoardStore) {
  return function TasksSidebarItem({
    theme,
    layout,
    currentScreen,
    openScreen,
  }: PluginSidebarItemProps) {
    const snap = useTasksSidebarSnapshot(store);
    const strings = store.getStrings();
    const c = theme.colors;
    const mode = snap.sidebarCounts;
    const { waiting, running, review, done, archived } = snap.counts;
    const active = currentScreen?.screenId === TASKS_SCREEN_ID;

    if (snap.sidebarStyle === "overview" && snap.sidebarPlacement !== "sidebar_footer") {
      const isDark = isDarkSurface(c.surface0);
      const total =
        waiting +
        running +
        review +
        done +
        (snap.showArchived && snap.archivedLoaded ? archived : 0);
      const compact = layout.compact;
      const openLane = (lane?: TaskLane) =>
        openScreen({
          screenId: TASKS_SCREEN_ID,
          ...(lane ? { params: { lane } } : {}),
        });

      const activeCells: Array<{
        lane: TaskLane;
        count: number;
        displayCount: string;
        color: string;
        hollowDot?: boolean;
      }> = [
        {
          lane: "waiting",
          count: waiting,
          displayCount: String(waiting),
          color: c.statusWarning,
          hollowDot: true,
        },
        {
          lane: "running",
          count: running,
          displayCount: String(running),
          color: c.accent,
        },
        {
          lane: "review",
          count: review,
          displayCount: String(review),
          color: c.statusSuccess,
        },
      ];

      const historyCells: Array<{
        lane: TaskLane;
        count: number;
        displayCount: string;
        icon: string;
        tintWhenNonZero?: string;
      }> = [
        {
          lane: "done",
          count: done,
          displayCount: String(done),
          icon: "CheckCircle2",
          tintWhenNonZero: c.statusSuccess,
        },
        ...(snap.showArchived
          ? [
              {
                lane: "archived" as const,
                count: archived,
                displayCount: snap.archivedLoaded ? String(archived) : "—",
                icon: "Archive",
              },
            ]
          : []),
      ];

      const cardSurfaceStyle =
        Platform.OS === "web"
          ? {
              borderWidth: 0,
              ...webStyle({
                boxShadow: active
                  ? `0 2px 10px -4px ${withAlphaColor(c.accent, isDark ? 0.34 : 0.2)}, 0 0 0 1.25px ${withAlphaColor(c.accent, isDark ? 0.62 : 0.48)}, inset 0 1px 0 ${isDark ? "rgba(255, 255, 255, 0.07)" : "rgba(255, 255, 255, 0.95)"}`
                  : isDark
                    ? "0 1px 3px rgba(0, 0, 0, 0.24), 0 0 0 0.75px rgba(218, 230, 255, 0.095), inset 0 1px 0 rgba(255, 255, 255, 0.06)"
                    : "0 1px 2px rgba(15, 23, 42, 0.04), 0 0 0 0.75px rgba(15, 23, 42, 0.085), inset 0 1px 0 rgba(255, 255, 255, 0.92)",
              }),
            }
          : {
              borderWidth: active ? 1.25 : 1,
              borderColor: active ? c.accent : c.border,
            };

      const dividerColor = isDark ? "rgba(255, 255, 255, 0.065)" : "rgba(15, 23, 42, 0.065)";
      const pressedIdleBg = isDark ? "rgba(255, 255, 255, 0.08)" : "rgba(15, 23, 42, 0.06)";
      const subtasksHidden = !snap.showSubtasks;
      const subtasksLabel = subtasksHidden
        ? strings.sidebarOverviewShowSubtasks
        : strings.sidebarOverviewHideSubtasks;
      const subtasksTooltip = subtasksHidden
        ? strings.sidebarOverviewShowSubtasksHint
        : strings.sidebarOverviewHideSubtasksHint;

      return (
        <View
          {...webProps({
            dataSet: {
              tsIgnore: "1",
              pfdIgnore: "1",
              ptbSbCard: isDark ? "dark" : "light",
            },
          })}
          style={[
            {
              marginHorizontal: compact ? 2 : 8,
              marginVertical: 4,
              paddingHorizontal: compact ? 8 : 10,
              paddingTop: 9,
              paddingBottom: 6,
              borderRadius: 12,
              backgroundColor: c.surface1,
              gap: 6,
            },
            cardSurfaceStyle,
          ]}
        >
          {/* Top header: total tasks + clean subtasks text switch */}
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 6,
              paddingHorizontal: 2,
            }}
          >
            <Pressable
              {...webProps({ dataSet: { ptbSbBtn: "idle" } })}
              accessibilityRole="button"
              accessibilityLabel={strings.sidebarOverviewTotal(total)}
              onPress={() => openLane()}
              style={({ pressed }) => ({
                flexDirection: "row",
                alignItems: "baseline",
                gap: 3.5,
                minWidth: 0,
                flexShrink: 1,
                paddingHorizontal: 4,
                paddingVertical: 2,
                marginLeft: -4,
                borderRadius: 6,
                backgroundColor: pressed ? pressedIdleBg : "transparent",
              })}
            >
              <Text
                numberOfLines={1}
                style={{
                  fontSize: 14,
                  lineHeight: 18,
                  fontWeight: "700",
                  color: active ? c.accent : c.foreground,
                  fontVariant: ["tabular-nums"],
                  letterSpacing: -0.2,
                }}
              >
                {total}
              </Text>
              <Text
                numberOfLines={1}
                style={{
                  fontSize: 12,
                  lineHeight: 16,
                  fontWeight: "500",
                  color: active
                    ? withAlphaColor(c.accent, 0.88)
                    : mixColor(c.foreground, c.foregroundMuted, 0.45),
                  flexShrink: 1,
                }}
              >
                {strings.sidebarOverviewUnit(total)}
              </Text>
            </Pressable>

            <Pressable
              {...webProps({
                dataSet: { ptbSbBtn: subtasksHidden ? "active" : "idle" },
              })}
              accessibilityRole="switch"
              accessibilityState={{ checked: snap.showSubtasks }}
              accessibilityLabel={subtasksTooltip}
              accessibilityHint={subtasksTooltip}
              onPress={() => store.patchSettings({ showSubtasks: !snap.showSubtasks })}
              style={({ pressed }) => [
                {
                  paddingHorizontal: subtasksHidden ? 6 : 5,
                  paddingVertical: 2.5,
                  marginRight: -3,
                  borderRadius: 6,
                  flexShrink: 0,
                  opacity: subtasksHidden || pressed ? 1 : 0.74,
                  backgroundColor: pressed
                    ? pressedIdleBg
                    : subtasksHidden
                      ? withAlphaColor(c.accent, isDark ? 0.15 : 0.09)
                      : "transparent",
                },
                subtasksHidden
                  ? Platform.OS === "web"
                    ? webStyle({
                        boxShadow: `inset 0 0 0 0.75px ${withAlphaColor(c.accent, isDark ? 0.28 : 0.2)}`,
                      })
                    : {
                        borderWidth: 1,
                        borderColor: withAlphaColor(c.accent, 0.24),
                      }
                  : null,
              ]}
            >
              <Text
                numberOfLines={1}
                style={{
                  fontSize: 11,
                  lineHeight: 14,
                  fontWeight: subtasksHidden ? "600" : "500",
                  color: subtasksHidden
                    ? isDark
                      ? mixColor(c.accent, c.foreground, 0.25)
                      : c.accent
                    : c.foregroundMuted,
                }}
              >
                {subtasksLabel}
              </Text>
            </Pressable>
          </View>

          {/* Primary 3-column metrics: transparent when 0, soft tinted surface when active */}
          <View style={{ flexDirection: "row", gap: 4 }}>
            {activeCells.map((cell) => {
              const hasItems = cell.count > 0;
              const activeBg = withAlphaColor(cell.color, isDark ? 0.13 : 0.078);
              const activePressedBg = withAlphaColor(cell.color, isDark ? 0.22 : 0.14);
              const activeHairline = withAlphaColor(cell.color, isDark ? 0.28 : 0.18);
              const labelColor = hasItems
                ? mixColor(cell.color, c.foreground, isDark ? 0.52 : 0.36)
                : c.foregroundMuted;
              const numberColor = hasItems
                ? isDark
                  ? c.foreground
                  : mixColor(cell.color, c.foreground, 0.42)
                : c.foregroundMuted;

              return (
                <Pressable
                  key={cell.lane}
                  {...webProps({
                    dataSet: { ptbSbCell: hasItems ? "active" : "idle" },
                  })}
                  accessibilityRole="button"
                  accessibilityLabel={`${strings.lanes[cell.lane]} ${cell.displayCount}`}
                  onPress={() => openLane(cell.lane)}
                  style={({ pressed }) => [
                    {
                      flex: 1,
                      minWidth: 0,
                      paddingVertical: 6,
                      paddingHorizontal: 4,
                      borderRadius: 9,
                      alignItems: "center",
                      gap: 3,
                      backgroundColor: pressed
                        ? hasItems
                          ? activePressedBg
                          : pressedIdleBg
                        : hasItems
                          ? activeBg
                          : "transparent",
                    },
                    hasItems
                      ? Platform.OS === "web"
                        ? webStyle({
                            boxShadow: `inset 0 0 0 0.75px ${activeHairline}`,
                          })
                        : {
                            borderWidth: 1,
                            borderColor: activeHairline,
                          }
                      : null,
                  ]}
                >
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 4,
                      maxWidth: "100%",
                    }}
                  >
                    {cell.hollowDot ? (
                      <View
                        style={{
                          width: 6,
                          height: 6,
                          borderRadius: 999,
                          borderWidth: 1.5,
                          borderColor: cell.color,
                          opacity: hasItems ? 1 : 0.55,
                          flexShrink: 0,
                        }}
                      />
                    ) : (
                      <View
                        style={[
                          {
                            width: 5.5,
                            height: 5.5,
                            borderRadius: 999,
                            backgroundColor: cell.color,
                            opacity: hasItems ? 1 : 0.48,
                            flexShrink: 0,
                          },
                          hasItems && Platform.OS === "web"
                            ? webStyle({
                                boxShadow: `0 0 0 2px ${withAlphaColor(cell.color, isDark ? 0.2 : 0.14)}`,
                              })
                            : null,
                        ]}
                      />
                    )}
                    <Text
                      numberOfLines={1}
                      style={{
                        fontSize: 11,
                        lineHeight: 14,
                        fontWeight: hasItems ? "600" : "500",
                        color: labelColor,
                        opacity: hasItems ? 1 : 0.82,
                        flexShrink: 1,
                      }}
                    >
                      {strings.lanes[cell.lane]}
                    </Text>
                  </View>
                  <Text
                    numberOfLines={1}
                    style={{
                      fontSize: 17,
                      lineHeight: 21,
                      fontWeight: hasItems ? "700" : "500",
                      color: numberColor,
                      opacity: hasItems ? 1 : 0.38,
                      fontVariant: ["tabular-nums"],
                      letterSpacing: -0.3,
                    }}
                  >
                    {cell.displayCount}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* Subtle horizontal hairline divider */}
          <View
            style={{
              height: 1,
              marginHorizontal: 2,
              backgroundColor: dividerColor,
            }}
          />

          {/* Lightweight footer strip for Done / Archived */}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            {historyCells.map((cell, idx) => {
              const hasItems = cell.count > 0;
              const iconColor =
                hasItems && cell.tintWhenNonZero
                  ? withAlphaColor(cell.tintWhenNonZero, isDark ? 0.85 : 0.8)
                  : c.foregroundMuted;

              return (
                <Fragment key={cell.lane}>
                  {idx > 0 ? (
                    <View
                      style={{
                        width: 1,
                        height: 11,
                        backgroundColor: dividerColor,
                        flexShrink: 0,
                      }}
                    />
                  ) : null}
                  <Pressable
                    {...webProps({ dataSet: { ptbSbCell: "idle" } })}
                    accessibilityRole="button"
                    accessibilityLabel={`${strings.lanes[cell.lane]} ${cell.displayCount}`}
                    onPress={() => openLane(cell.lane)}
                    style={({ pressed }) => ({
                      flex: 1,
                      minWidth: 0,
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 4.5,
                      paddingVertical: 4,
                      paddingHorizontal: 6,
                      borderRadius: 7,
                      backgroundColor: pressed ? pressedIdleBg : "transparent",
                    })}
                  >
                    <View style={{ opacity: hasItems ? 0.92 : 0.48 }}>
                      <Icon name={cell.icon} size={11.5} color={iconColor} />
                    </View>
                    <Text
                      numberOfLines={1}
                      style={{
                        fontSize: 11,
                        lineHeight: 14,
                        fontWeight: "500",
                        color: c.foregroundMuted,
                        opacity: 0.88,
                        flexShrink: 1,
                      }}
                    >
                      {strings.lanes[cell.lane]}
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={{
                        fontSize: 11.5,
                        lineHeight: 14,
                        fontWeight: "600",
                        color: hasItems ? c.foreground : c.foregroundMuted,
                        opacity: hasItems ? 0.92 : 0.42,
                        fontVariant: ["tabular-nums"],
                      }}
                    >
                      {cell.displayCount}
                    </Text>
                  </Pressable>
                </Fragment>
              );
            })}
          </View>
        </View>
      );
    }

    const badges: Array<{ key: string; count: number; color: string }> = [];
    if (mode === "all") {
      if (waiting > 0) badges.push({ key: "w", count: waiting, color: c.statusWarning });
      if (running > 0) badges.push({ key: "r", count: running, color: c.accent });
      if (review > 0) badges.push({ key: "v", count: review, color: c.statusSuccess });
    } else if (mode === "input_only") {
      if (waiting > 0) badges.push({ key: "w", count: waiting, color: c.statusWarning });
    }

    const trailing =
      badges.length > 0 ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          {badges.map((b) => (
            <View
              key={b.key}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 3,
                paddingHorizontal: 5,
                paddingVertical: 1,
                borderRadius: 999,
                backgroundColor: c.surface2,
              }}
            >
              <View
                style={{
                  width: 5,
                  height: 5,
                  borderRadius: 999,
                  backgroundColor: b.color,
                }}
              />
              <Text
                style={{
                  fontSize: 10.5,
                  fontWeight: "600",
                  color: c.foreground,
                  fontVariant: ["tabular-nums"],
                }}
              >
                {b.count}
              </Text>
            </View>
          ))}
        </View>
      ) : undefined;

    return (
      <SidebarRow
        icon="Kanban"
        label={strings.sidebarTitle}
        active={active}
        trailing={trailing}
        onPress={() => openScreen({ screenId: TASKS_SCREEN_ID })}
      />
    );
  };
}
