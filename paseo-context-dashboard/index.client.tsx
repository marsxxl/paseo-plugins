import type { PluginClientContext, PluginSidebarItemProps } from "@getpaseo/plugin/client";
import { SidebarRow } from "@getpaseo/plugin/client/ui";
import type { EntryPlacement } from "./shared/settings.js";
import { createSessionDashboardPanel } from "./client/agent-panel.js";
import { GlobalDashboardScreen } from "./client/global-dashboard-screen.js";
import { getStrings } from "./client/i18n.js";
import { startPillController } from "./client/pill-controller.js";
import { DashboardSettingsScreen } from "./client/settings-screen.js";
import {
  getInitialDashboardPrefs,
  resetClientTelemetryState,
  subscribePreferenceChanges,
  useDashboardPreferences,
} from "./client/use-telemetry.js";

const SESSION_PANEL_ID = "session-dashboard";
const GLOBAL_SCREEN_ID = "global-dashboard";

function DashboardSidebarItem({ currentScreen, openScreen }: PluginSidebarItemProps) {
  const { values } = useDashboardPreferences();
  const t = getStrings(values.language);
  return (
    <SidebarRow
      icon="Activity"
      label={t.sidebarTitle}
      active={currentScreen?.screenId === GLOBAL_SCREEN_ID}
      onPress={() => {
        openScreen({
          screenId: GLOBAL_SCREEN_ID,
          params: { tab: "global" },
        });
      }}
    />
  );
}

export default function contribute(client: PluginClientContext) {
  const openGlobalForAgent = (
    _workspaceId: string,
    agentId: string,
    tab: "current" | "global" | "activity" | "models" | "share" = "global",
  ) => {
    client.openScreen({
      screenId: GLOBAL_SCREEN_ID,
      params: agentId ? { agentId, tab } : { tab },
    });
  };

  const SessionDashboardPanel = createSessionDashboardPanel((agentId) => {
    client.openScreen({
      screenId: GLOBAL_SCREEN_ID,
      params: { agentId, tab: "global" },
    });
  });

  const removeScreen = client.addScreen({
    id: GLOBAL_SCREEN_ID,
    title: "用量看板",
    Component: GlobalDashboardScreen,
  });

  let activeSidebarMode: "sidebar_header" | "sidebar_footer" | "none" = "none";
  let removeSidebarEntry: (() => void) | null = null;

  const applySidebarPlacement = (placement: EntryPlacement) => {
    const nextMode: "sidebar_header" | "sidebar_footer" | "none" =
      placement === "sidebar_header"
        ? "sidebar_header"
        : placement === "sidebar_footer"
          ? "sidebar_footer"
          : "none";
    if (nextMode === activeSidebarMode) return;
    removeSidebarEntry?.();
    removeSidebarEntry = null;
    activeSidebarMode = nextMode;

    if (nextMode === "sidebar_header") {
      removeSidebarEntry = client.addSidebarHeaderItem({
        id: "context-dashboard-entry",
        title: "用量看板",
        Component: DashboardSidebarItem,
      });
    } else if (nextMode === "sidebar_footer") {
      removeSidebarEntry = client.addSidebarFooterItem({
        id: "context-dashboard-entry",
        title: "用量看板",
        Component: DashboardSidebarItem,
      });
    }
  };

  const initialPlacement = getInitialDashboardPrefs().entryPlacement;
  applySidebarPlacement(initialPlacement);
  const unsubPlacement = subscribePreferenceChanges((prefs) => {
    applySidebarPlacement(prefs.entryPlacement);
  });

  const removePanel = client.addAgentPanel({
    id: SESSION_PANEL_ID,
    title: "用量看板",
    icon: "Gauge",
    Component: SessionDashboardPanel,
  });

  const removeSettings = client.addSettingsScreen({
    id: "preferences",
    title: "用量看板",
    icon: "Gauge",
    Component: DashboardSettingsScreen,
  });

  const removeGlobalCommand = client.addCommandCenterItem({
    id: "open-global-dashboard",
    title: "打开全局 Token 与活跃度洞察 (用量看板)",
    icon: "Activity",
    context: "global",
    keywords: ["context", "token", "cache", "heatmap", "insights", "dashboard", "用量", "统计"],
    onSelect({ openScreen }) {
      openScreen({
        screenId: GLOBAL_SCREEN_ID,
        params: { tab: "global" },
      });
    },
  });

  const removeShareCommand = client.addCommandCenterItem({
    id: "open-usage-receipt-share",
    title: "生成并分享 AI 用量账单小票 (PNG / 剪贴板)",
    icon: "Receipt",
    context: "global",
    keywords: ["share", "receipt", "card", "png", "export", "分享", "账单", "小票", "用量卡"],
    onSelect({ openScreen }) {
      openScreen({
        screenId: GLOBAL_SCREEN_ID,
        params: { tab: "share" },
      });
    },
  });

  const removeAgentCommand = client.addCommandCenterItem({
    id: "open-session-dashboard",
    title: "打开当前会话上下文与 Token 仪表盘",
    icon: "Gauge",
    context: "agent",
    keywords: ["context", "token", "cache", "speed", "quota", "dashboard", "上下文"],
    onSelect({ agent, workspaceLayout }) {
      workspaceLayout.open({ panelId: SESSION_PANEL_ID, params: { agentId: agent.id } });
    },
  });

  const removeSlash = client.addSlashCommand({
    name: "ctx",
    description: "打开当前会话的上下文与 Token 仪表盘",
    argumentHint: "",
    context: "agent",
    onSubmit({ agent, workspaceLayout }) {
      workspaceLayout.open({ panelId: SESSION_PANEL_ID, params: { agentId: agent.id } });
    },
  });

  const openSettings = () => {
    client.openSettings("preferences");
  };

  // Yield off synchronous contribute() on a 0 ms macrotask so initial composer pills register
  // right alongside pure-client plugins instead of visibly popping in late.
  let disposed = false;
  let stopPills: (() => void) | null = null;
  const startTimer = setTimeout(() => {
    if (disposed) return;
    stopPills = startPillController(client, openGlobalForAgent, openSettings);
  }, 0);

  return () => {
    disposed = true;
    clearTimeout(startTimer);
    stopPills?.();
    stopPills = null;
    unsubPlacement();
    removeSidebarEntry?.();
    removeSlash();
    removeAgentCommand();
    removeShareCommand();
    removeGlobalCommand();
    removeSettings();
    removePanel();
    removeScreen();
    resetClientTelemetryState();
  };
}
