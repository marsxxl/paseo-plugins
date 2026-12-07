import {
  type PluginClientContext,
  useComposer,
  useSettings,
} from "@getpaseo/plugin/client";
import { useEffect, useId, useLayoutEffect, useRef } from "react";
import { Platform, View, type ViewProps } from "react-native";
import { getStrings, resolveLocale } from "./client/i18n";
import { CindyModelPillController } from "./client/model-pill-controller";
import { CindyRuntimeStore } from "./client/runtime-store";
import { createCindySettingsScreen } from "./client/settings-screen";
import {
  createCindySidebarView,
  disposeCindySidebarClocks,
} from "./client/sidebar-view";
import { useQueuedSettingsPatch } from "./client/use-queued-settings";
import {
  attachCindyAgentComposerScope,
  disposeAllCindyWebResources,
  installCindyWebStyles,
} from "./client/web";
import { cindyUiSettings } from "./shared/settings";

const SIDEBAR_VIEW_ID = "cindy-sidebar";
const SETTINGS_ID = "cindy-ui";

const AGENT_COMPOSER_MARKER = (
  Platform.OS === "web" ? { dataSet: { cindyAgentComposer: "1", tsIgnore: "1" } } : {}
) as Pick<ViewProps, never>;

const HIDDEN_MARKER_STYLE = {
  position: "absolute" as const,
  width: 0,
  height: 0,
  overflow: "hidden" as const,
};

/**
 * Headless React bridge mounted once per composer to:
 * 1) Synchronize Paseo's device-scoped `useSettings(cindyUiSettings)` with `CindyRuntimeStore`.
 * 2) On Desktop/Web active agent composers (`composer.context === "agent"`), mark the enclosing
 *    `message-input-root` so scoped CSS cleanly hides duplicate native model & thinking buttons
 *    without ever touching New Workspace or Draft composers.
 */
function createSettingsSyncBridge(store: CindyRuntimeStore) {
  return function CindySettingsSyncBridge() {
    const composer = useComposer();
    const settingsState = useSettings(cindyUiSettings);
    const patchSettings = useQueuedSettingsPatch(settingsState, undefined, (pending, source) => {
      store.handoffSettingsPatches(pending, source);
    });
    const markerRef = useRef<View | null>(null);
    const rawId = useId();
    const markerId = `cindy-agent-marker-${rawId.replace(/[^a-zA-Z0-9_-]/g, "_")}`;
    const isActiveAgentComposer = composer.context === "agent";

    useEffect(() => {
      if (settingsState.status === "ready") {
        store.ingestSettingsSnapshot(settingsState.values);
      }
    }, [settingsState]);

    useEffect(() => {
      return store.registerSettingsPatcher(patchSettings);
    }, [patchSettings]);

    useEffect(() => {
      if (isActiveAgentComposer) {
        store.refreshAgentsIfStale();
      }
    }, [isActiveAgentComposer, composer.agent.provider, composer.agent.model]);

    const useIsoLayoutEffect = Platform.OS === "web" ? useLayoutEffect : useEffect;
    useIsoLayoutEffect(() => {
      if (Platform.OS !== "web" || !isActiveAgentComposer) return;
      return attachCindyAgentComposerScope(markerRef.current, markerId);
    }, [isActiveAgentComposer, markerId]);

    if (Platform.OS === "web" && isActiveAgentComposer) {
      return (
        <View
          ref={markerRef}
          nativeID={markerId}
          pointerEvents="none"
          style={HIDDEN_MARKER_STYLE}
          {...AGENT_COMPOSER_MARKER}
        />
      );
    }

    return null;
  };
}

export default function contribute(client: PluginClientContext) {
  const initialLocale = resolveLocale("auto", client.i18n.locale);
  const strings = getStrings(initialLocale);

  // 1. Install lightweight pure-CSS styles (scoped native button hide + breathing pause on hidden window).
  installCindyWebStyles();

  // 2. Initialize client event-driven store (zero polling, zero quota probes; minimal server subprocess handles explicit permanent delete RPCs).
  const store = new CindyRuntimeStore(client);
  store.start();

  const openSettings = () => client.openSettings(SETTINGS_ID);

  // 3. Register headless settings sync bridge.
  const SettingsSyncBridge = createSettingsSyncBridge(store);
  const removeSettingsBridge = client.addComposerItem({
    id: "cindy-settings-bridge",
    Component: SettingsSyncBridge,
  });

  // 4. Register Cindy Minimal Sidebar view (user selects under Settings > Sidebar).
  const CindySidebarView = createCindySidebarView({
    store,
    hostLocale: client.i18n.locale,
    openSettings,
  });
  const removeSidebarView = client.addSidebarView({
    id: SIDEBAR_VIEW_ID,
    title: strings.sidebarTitle,
    description: strings.sidebarDescription,
    Component: CindySidebarView,
  });

  // 5. Start event-driven Cindy Unified Model & Effort pill controller for active agents.
  const pillController = new CindyModelPillController({
    client,
    store,
    openSettings,
  });
  pillController.start();

  // 6. Register Settings screen under Settings > Plugins > Cindy UI.
  const CindySettingsScreen = createCindySettingsScreen({
    store,
    hostLocale: client.i18n.locale,
  });
  const removeSettingsScreen = client.addSettingsScreen({
    id: SETTINGS_ID,
    title: strings.pluginTitle,
    icon: "Sparkles",
    Component: CindySettingsScreen,
  });

  // 7. Register Command Center entries (open settings + instant restore/hide native model buttons).
  const removeOpenSettingsCmd = client.addCommandCenterItem({
    id: "cindy-open-settings",
    title: strings.cmdOpenSettings,
    icon: "Sparkles",
    keywords: ["cindy", "sidebar", "model", "effort", "slider", "侧边栏", "模型"],
    context: "global",
    onSelect({ openSettings: open }) {
      open(SETTINGS_ID);
    },
  });

  const removeToggleNativeCmd = client.addCommandCenterItem({
    id: "cindy-toggle-native-model-buttons",
    title: strings.cmdToggleNativeButtons,
    icon: "Eye",
    keywords: ["cindy", "native", "model", "restore", "hide", "原生", "恢复", "模型按钮"],
    context: "global",
    onSelect() {
      store.toggleHideNativeModelControls();
    },
  });

  // 8. Register `/cindy` slash command (`/cindy restore`, `/cindy hide`, or `/cindy` for settings).
  const removeSlash = client.addSlashCommand({
    name: "cindy",
    description: strings.slashDescription,
    argumentHint: strings.slashArgHint,
    context: "workspace",
    onSubmit({ args, openSettings: open }) {
      const cmd = args.trim().toLowerCase();
      if (cmd === "restore" || cmd === "show" || cmd === "恢复") {
        store.patchSettings({ hideNativeModelControls: false });
        return;
      }
      if (cmd === "hide" || cmd === "隐藏") {
        store.patchSettings({ hideNativeModelControls: true });
        return;
      }
      open(SETTINGS_ID);
    },
  });

  return () => {
    pillController.dispose();
    store.dispose();
    disposeCindySidebarClocks();
    disposeAllCindyWebResources();
    removeSlash();
    removeToggleNativeCmd();
    removeOpenSettingsCmd();
    removeSettingsScreen();
    removeSidebarView();
    removeSettingsBridge();
  };
}
