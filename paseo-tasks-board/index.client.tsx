import type { PluginClientContext } from "@getpaseo/plugin/client";
import {
  isAntigravityProvider,
  TASKS_SCREEN_ID,
  TASKS_SETTINGS_ID,
  type SidebarPlacement,
} from "./shared/contracts";
import { createTasksSettingsScreen } from "./client/settings-screen";
import { createTasksSidebarItem } from "./client/sidebar-entry";
import { createTasksBoardScreen, disposeBoardTickTimers } from "./client/tasks-board-screen";
import { resolvePermissionChoices } from "./client/permission-actions";
import { TasksBoardStore } from "./client/tasks-store";
import {
  ensureBoardStyles,
  isBoardRootVisible,
  registerGlobalQuickApprove,
  showWebQuickToast,
} from "./client/web";

export default function contribute(client: PluginClientContext) {
  const store = new TasksBoardStore(client);
  void store.start();

  const cleanupStyles = ensureBoardStyles();
  const BoardScreen = createTasksBoardScreen(client, store);
  const SettingsScreen = createTasksSettingsScreen(store);
  const SidebarItem = createTasksSidebarItem(store);

  const removeScreen = client.addScreen({
    id: TASKS_SCREEN_ID,
    title: () => store.getStrings().pluginTitle,
    Component: BoardScreen,
  });

  const removeSettingsScreen = client.addSettingsScreen({
    id: TASKS_SETTINGS_ID,
    title: store.getStrings().pluginTitle,
    icon: "Kanban",
    Component: SettingsScreen,
  });

  const removeOpenBoardAction = client.addAction({
    id: "open-tasks-board",
    title: store.getStrings().cmdOpenBoard,
    icon: "Kanban",
    context: "global",
    run({ openScreen }) {
      openScreen({ screenId: TASKS_SCREEN_ID });
    },
  });

  const removeOpenBoardKeybinding = client.addKeybinding({
    action: "open-tasks-board",
    combo: "Mod+Shift+Y",
  });

  const removeCommand = client.addCommandCenterItem({
    id: "open-tasks-board",
    action: "open-tasks-board",
    keywords: ["tasks", "board", "kanban", "agents", "任务", "看板", "面板"],
  });

  let currentPlacement: SidebarPlacement | null = null;
  let removeSidebarEntry: (() => void) | null = null;

  const syncSidebarPlacement = () => {
    const next = store.getSettings().sidebarPlacement;
    if (next === currentPlacement) return;
    removeSidebarEntry?.();
    removeSidebarEntry = null;
    currentPlacement = next;
    const title = store.getStrings().sidebarTitle;
    if (next === "sidebar_header") {
      removeSidebarEntry = client.addSidebarHeaderItem({
        id: "tasks-board-entry",
        title,
        Component: SidebarItem,
      });
    } else if (next === "sidebar_footer") {
      removeSidebarEntry = client.addSidebarFooterItem({
        id: "tasks-board-entry",
        title,
        Component: SidebarItem,
      });
    }
  };

  syncSidebarPlacement();
  const unsubStore = store.subscribeSidebar(() => {
    syncSidebarPlacement();
  });

  const removeGlobalQuickApprove = registerGlobalQuickApprove(
    () => store.getSettings().globalQuickApprove,
    (choice) => {
      const settings = store.getSettings();
      // Use real DOM visibility on web so hidden-mounted Tasks Board screen never blocks global 1/2/3.
      const boardCurrentlyVisible = store.isBoardShortcutActive() && isBoardRootVisible();
      if (!settings.globalQuickApprove || boardCurrentlyVisible) {
        return false;
      }
      const target = store.getQuickApproveTarget(null, { unfiltered: true });
      if (
        !target ||
        isAntigravityProvider(target.task.provider, target.task.providerLabel) ||
        store.isAgentBusy(target.task.id)
      ) {
        return false;
      }
      if (choice === "session") {
        const strings = store.getStrings();
        const resolved = resolvePermissionChoices(target.permission, {
          allowOnce: strings.actionAllowOnce,
          allowSession: strings.actionAllowSession,
          deny: strings.actionDeny,
        });
        if (!resolved?.session) {
          return false;
        }
      }
      void store.quickApprovePermission(choice, target.task.id, { unfiltered: true }).then((res) => {
        if (!res.handled) return;
        const strings = store.getStrings();
        if (res.ok) {
          const msg =
            choice === "once"
              ? strings.toastPermissionOnce(res.taskTitle)
              : choice === "session"
                ? strings.toastPermissionSession(res.taskTitle)
                : strings.toastPermissionDenied(res.taskTitle);
          showWebQuickToast(msg, choice === "deny" ? "info" : "success");
        } else {
          showWebQuickToast(strings.toastActionFailed(res.error ?? "Unknown error"), "error");
        }
      });
      return true;
    },
  );

  return () => {
    removeGlobalQuickApprove();
    unsubStore();
    removeSidebarEntry?.();
    removeCommand();
    removeOpenBoardKeybinding();
    removeOpenBoardAction();
    removeSettingsScreen();
    removeScreen();
    cleanupStyles();
    disposeBoardTickTimers();
    store.dispose();
  };
}
