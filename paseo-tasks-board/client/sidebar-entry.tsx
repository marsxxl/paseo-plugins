import type { PluginSidebarItemProps } from "@getpaseo/plugin/client";
import { Icon, SidebarRow } from "@getpaseo/plugin/client/ui";
import { Pressable, Text, View } from "react-native";
import { TASKS_SCREEN_ID, type TaskLane } from "../shared/contracts";
import { useTasksSidebarSnapshot, type TasksBoardStore } from "./tasks-store";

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
        icon: string;
      }> = [
        { lane: "waiting", count: waiting, displayCount: String(waiting), color: c.statusWarning, icon: "CircleAlert" },
        { lane: "running", count: running, displayCount: String(running), color: c.accent, icon: "Play" },
        { lane: "review", count: review, displayCount: String(review), color: c.statusSuccess, icon: "Eye" },
      ];

      const historyCells: Array<{
        lane: TaskLane;
        count: number;
        displayCount: string;
        color: string;
        icon: string;
      }> = [
        {
          lane: "done",
          count: done,
          displayCount: String(done),
          color: c.foregroundMuted,
          icon: "CheckCircle2",
        },
        ...(snap.showArchived
          ? [
              {
                lane: "archived" as const,
                count: archived,
                displayCount: snap.archivedLoaded ? String(archived) : "—",
                color: c.foregroundMuted,
                icon: "Archive",
              },
            ]
          : []),
      ];

      return (
        <View
          style={{
            marginHorizontal: compact ? 2 : 8,
            marginVertical: 4,
            padding: 10,
            borderRadius: 11,
            borderWidth: 1,
            borderColor: active ? c.accent : c.border,
            backgroundColor: c.surface1,
            gap: 8,
          }}
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 6,
            }}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={strings.sidebarOverviewTotal(total)}
              onPress={() => openLane()}
              style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 6, minWidth: 0 }}
            >
              <Icon name="Kanban" size={13} color={active ? c.accent : c.foregroundMuted} />
              <Text
                numberOfLines={1}
                style={{
                  fontSize: theme.fontSize?.base ?? 13,
                  fontWeight: "600",
                  color: c.foreground,
                  fontVariant: ["tabular-nums"],
                }}
              >
                {strings.sidebarOverviewTotal(total)}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="switch"
              accessibilityState={{ checked: snap.showSubtasks }}
              accessibilityLabel={strings.sidebarOverviewSubtasksToggle}
              onPress={() => store.patchSettings({ showSubtasks: !snap.showSubtasks })}
              style={{
                width: 24,
                height: 24,
                borderRadius: 12,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: snap.showSubtasks ? c.surface2 : "transparent",
                borderWidth: 1,
                borderColor: snap.showSubtasks ? c.border : "transparent",
              }}
            >
              <Icon
                name={snap.showSubtasks ? "Network" : "List"}
                size={12}
                color={snap.showSubtasks ? c.foreground : c.foregroundMuted}
              />
            </Pressable>
          </View>

          <View style={{ flexDirection: "row", gap: 4 }}>
            {activeCells.map((cell) => (
              <Pressable
                key={cell.lane}
                accessibilityRole="button"
                accessibilityLabel={`${strings.lanes[cell.lane]} ${cell.displayCount}`}
                onPress={() => openLane(cell.lane)}
                style={({ pressed }) => ({
                  flex: 1,
                  minWidth: 0,
                  paddingVertical: 5,
                  paddingHorizontal: 4,
                  borderRadius: 7,
                  alignItems: "center",
                  gap: 2,
                  backgroundColor: pressed ? c.surface2 : c.surface0,
                  borderWidth: 1,
                  borderColor: cell.count > 0 ? c.border : "transparent",
                })}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 3, maxWidth: "100%" }}>
                  <View
                    style={{
                      width: 5,
                      height: 5,
                      borderRadius: 999,
                      backgroundColor: cell.color,
                    }}
                  />
                  <Text
                    numberOfLines={1}
                    style={{
                      fontSize: 10.5,
                      color: c.foregroundMuted,
                      flexShrink: 1,
                    }}
                  >
                    {strings.lanes[cell.lane]}
                  </Text>
                </View>
                <Text
                  numberOfLines={1}
                  style={{
                    fontSize: 15,
                    fontWeight: "600",
                    color: cell.count > 0 ? c.foreground : c.foregroundMuted,
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  {cell.displayCount}
                </Text>
              </Pressable>
            ))}
          </View>

          <View style={{ flexDirection: "row", gap: 6 }}>
            {historyCells.map((cell) => (
              <Pressable
                key={cell.lane}
                accessibilityRole="button"
                accessibilityLabel={`${strings.lanes[cell.lane]} ${cell.displayCount}`}
                onPress={() => openLane(cell.lane)}
                style={({ pressed }) => ({
                  flex: 1,
                  minWidth: 0,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 5,
                  paddingVertical: 4,
                  paddingHorizontal: 6,
                  borderRadius: 7,
                  backgroundColor: pressed ? c.surface2 : c.surface0,
                })}
              >
                <Icon name={cell.icon} size={11} color={cell.color} />
                <Text
                  numberOfLines={1}
                  style={{ fontSize: 11, color: c.foregroundMuted, flexShrink: 1 }}
                >
                  {strings.lanes[cell.lane]}
                </Text>
                <Text
                  numberOfLines={1}
                  style={{
                    fontSize: 11.5,
                    fontWeight: "600",
                    color: c.foreground,
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  {cell.displayCount}
                </Text>
              </Pressable>
            ))}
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
