import type { PluginSidebarItemProps } from "@getpaseo/plugin/client";
import { SidebarRow } from "@getpaseo/plugin/client/ui";
import { Text, View } from "react-native";
import { TASKS_SCREEN_ID } from "../shared/contracts";
import { useTasksSidebarSnapshot, type TasksBoardStore } from "./tasks-store";

export function createTasksSidebarItem(store: TasksBoardStore) {
  return function TasksSidebarItem({ theme, currentScreen, openScreen }: PluginSidebarItemProps) {
    const snap = useTasksSidebarSnapshot(store);
    const strings = store.getStrings();
    const c = theme.colors;
    const mode = snap.sidebarCounts;
    const { waiting, running, review } = snap.counts;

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
        active={currentScreen?.screenId === TASKS_SCREEN_ID}
        trailing={trailing}
        onPress={() => openScreen({ screenId: TASKS_SCREEN_ID })}
      />
    );
  };
}
