import {
  type PluginClientContext,
  type PluginSidebarItemProps,
  useSettings,
} from "@getpaseo/plugin/client";
import { SidebarRow, useToast, type ToastApi } from "@getpaseo/plugin/client/ui";
import { useEffect } from "react";
import {
  matchThemeByQuery,
  themeCatalogId,
  themeStudioSettings,
  type SidebarPlacement,
} from "./shared/contracts";
import { CURATED_PRESETS } from "./shared/presets";
import { getStrings, resolveLocale } from "./client/i18n";
import {
  createFullStudioScreen,
  createSettingsStudioScreen,
} from "./client/studio-screen";
import { ThemeStudioStore, useStudioStoreSettings } from "./client/theme-store";
import {
  applyPluginAppTheme,
  canControlHostAppearance,
  disposeWebResources,
  installThemeChromeEngine,
  showStudioCenterWebToast,
  type ChromeEngineConfig,
} from "./client/web";

const STUDIO_SCREEN_ID = "studio";

const activeToasts: ToastApi[] = [];

function createToastAndSettingsBridge(store: ThemeStudioStore) {
  return function ToastAndSettingsBridge() {
    const hostToast = useToast();
    const settingsState = useSettings(themeStudioSettings);

    useEffect(() => {
      activeToasts.push(hostToast);
      return () => {
        const idx = activeToasts.indexOf(hostToast);
        if (idx !== -1) activeToasts.splice(idx, 1);
      };
    }, [hostToast]);

    useEffect(() => {
      if (settingsState.status !== "ready") return;
      if (store.migrateDeviceSettingsIfNeeded(settingsState)) return;
      store.hydrateFromStartup(settingsState.values);
    }, [settingsState]);

    return null;
  };
}

function getToast(): ToastApi | undefined {
  return activeToasts.at(-1);
}

function showHostToast(
  message: string,
  options?: { variant?: "default" | "info" | "success" | "warning" | "error"; durationMs?: number },
): void {
  if (
    showStudioCenterWebToast(message, {
      variant: options?.variant ?? "info",
      durationMs: options?.durationMs,
    })
  ) {
    return;
  }
  getToast()?.show(message, options);
}

export default function contribute(client: PluginClientContext) {
  const store = new ThemeStudioStore(client);
  store.start();

  const buildChromeConfig = (): ChromeEngineConfig => {
    const s = store.getSettings();
    return {
      uiSurfaceSkin: s.polish.uiSurfaceSkin,
      enhancedPickers: s.polish.enhancedPickers,
      hideChipChevrons: s.polish.hideChipChevrons,
      quietHeaderButtons: s.polish.quietHeaderButtons,
      hideHeaderGitButton: s.polish.hideHeaderGitButton,
      minimalSidebarFooter: s.polish.minimalSidebarFooter,
      hideSchedulesNav: s.polish.hideSchedulesNav,
      windowStyle: s.polish.windowStyle,
      centerControlFont: s.polish.centerControlFont,
      pointerFocusRing: s.polish.pointerFocusRing,
      zhUiPatch: s.polish.zhUiPatch,
      tableAutoBalance: s.polish.markdownVariant !== "paseo",
      locale: resolveLocale(s.language, client.i18n.locale),
    };
  };

  let disposed = false;
  let thinkingProvidersStarted = false;
  let unsubscribeProviders: (() => void) | null = null;
  let chrome: ReturnType<typeof installThemeChromeEngine> | null = null;

  // Lazy-loaded thinking-level metadata: fetched/subscribed ONLY when the composer Thinking popover opens.
  const syncProviders = () => {
    void client.paseo.providers
      .snapshot()
      .then(({ entries }) => {
        if (disposed || !chrome) return;
        chrome.setProviders(
          entries
            .filter((e) => e.enabled !== false)
            .map((e) => ({
              models: (e.models ?? []).map((m) => ({
                label: m.label,
                thinking: (m.thinkingOptions ?? []).map((opt) => ({
                  label: opt.label,
                  description: opt.description,
                  isDefault: opt.id === m.defaultThinkingOptionId,
                })),
              })),
            })),
        );
      })
      .catch(() => {
        // Keep previous provider list if snapshot is transiently unavailable.
      });
  };

  const ensureThinkingProviders = () => {
    if (disposed || thinkingProvidersStarted) return;
    thinkingProvidersStarted = true;
    syncProviders();
    unsubscribeProviders = client.paseo.providers.subscribe(() => {
      syncProviders();
    });
  };

  // Non-invasive desktop/web UI chrome skin (popovers, thinking/mode/project pickers, floating/flat window frame).
  chrome = installThemeChromeEngine(buildChromeConfig(), {
    onThemeChange: () => store.syncPolishCss(),
    onNeedThinkingProviders: ensureThinkingProviders,
  });

  const FullStudioScreen = createFullStudioScreen(client, store);
  const SettingsStudioScreen = createSettingsStudioScreen(client, store);

  function StudioSidebarItem({ currentScreen, openScreen }: PluginSidebarItemProps) {
    const settings = useStudioStoreSettings(store);
    const strings = getStrings(resolveLocale(settings.language, client.i18n.locale));
    return (
      <SidebarRow
        icon="Palette"
        label={strings.pluginTitle}
        active={currentScreen?.screenId === STUDIO_SCREEN_ID}
        onPress={() => openScreen({ screenId: STUDIO_SCREEN_ID })}
      />
    );
  }

  const ToastBridge = createToastAndSettingsBridge(store);

  const removeToastBridge = client.addComposerItem({
    id: "theme-studio-toast-bridge",
    Component: ToastBridge,
  });

  const removeScreen = client.addScreen({
    id: STUDIO_SCREEN_ID,
    title: () =>
      getStrings(resolveLocale(store.getSettings().language, client.i18n.locale)).pluginTitle,
    Component: FullStudioScreen,
  });

  const removeSettingsScreen = client.addSettingsScreen({
    id: STUDIO_SCREEN_ID,
    title: getStrings(resolveLocale(store.getSettings().language, client.i18n.locale)).pluginTitle,
    icon: "Palette",
    Component: SettingsStudioScreen,
  });

  // Dynamic Sidebar placement
  let currentPlacement: SidebarPlacement | null = null;
  let removeSidebarEntry: (() => void) | null = null;

  const syncSidebarPlacement = () => {
    const next = store.getSettings().sidebarPlacement;
    if (next === currentPlacement) return;
    removeSidebarEntry?.();
    removeSidebarEntry = null;
    currentPlacement = next;
    const title = getStrings(resolveLocale(store.getSettings().language, client.i18n.locale))
      .pluginTitle;

    if (next === "sidebar_footer") {
      removeSidebarEntry = client.addSidebarFooterItem({
        id: "theme-studio-entry",
        title,
        Component: StudioSidebarItem,
      });
    } else if (next === "sidebar_header") {
      removeSidebarEntry = client.addSidebarHeaderItem({
        id: "theme-studio-entry",
        title,
        Component: StudioSidebarItem,
      });
    }
  };

  // Dynamic Command Center items (Studio entry + Favorite/Custom quick theme switchers)
  let commandRemovers: Array<() => void> = [];
  let lastCommandSig = "";

  const syncCommands = () => {
    const settings = store.getSettings();
    const locale = resolveLocale(settings.language, client.i18n.locale);
    const strings = getStrings(locale);

    const hiddenPresetSet = new Set(settings.hiddenPresetIds);
    const pinnedIds = new Set<string>([
      ...settings.favoriteThemeIds,
      ...settings.customThemes.map((t) => t.id),
    ]);
    const quickThemes = [
      ...settings.customThemes,
      ...CURATED_PRESETS.filter((p) => !hiddenPresetSet.has(p.id) && pinnedIds.has(p.id)),
    ];

    const sig = `${locale}|${quickThemes.map((t) => `${t.id}:${t.name}`).join(",")}`;
    if (sig === lastCommandSig) return;
    lastCommandSig = sig;

    for (const remove of commandRemovers) void remove();
    commandRemovers = [
      client.addCommandCenterItem({
        id: "open-theme-studio",
        title: strings.cmdOpenStudio,
        icon: "Palette",
        keywords: [
          "theme",
          "color",
          "ivory",
          "porcelain",
          "sky",
          "obsidian",
          "te",
          "paper",
          "field",
          "liquid",
          "mist",
          "prism",
          "matcha",
          "forest",
          "swiss",
          "nothing",
          "mono",
          "rose",
          "pine",
          "dark",
          "light",
          "css",
          "主题",
          "配色",
          "外观",
          "白瓷",
          "曜石",
          "仪器",
          "液态",
          "抹茶",
          "幽林",
          "黑红",
          "暮樱",
        ],
        context: "global",
        onSelect({ openScreen }) {
          openScreen({ screenId: STUDIO_SCREEN_ID });
        },
      }),
      ...quickThemes.map((item) => {
        const presetMatch = CURATED_PRESETS.find((p) => p.id === item.id);
        const displayName =
          presetMatch && locale === "zh" ? presetMatch.nameZh : item.name;
        return client.addCommandCenterItem({
          id: `switch-${item.id}`,
          title: `${strings.cmdSwitchPrefix}: ${displayName}`,
          icon: item.appearance === "light" ? "Sun" : "Moon",
          keywords: ["theme", "switch", item.id, item.name, displayName, "主题", "切换"],
          context: "global",
          onSelect({ openScreen }) {
            if (canControlHostAppearance) {
              applyPluginAppTheme(themeCatalogId(item.id));
            } else {
              showHostToast(strings.toastMobileThemeNote(item.name), {
                variant: "info",
                durationMs: 2600,
              });
              openScreen({ screenId: STUDIO_SCREEN_ID });
            }
          },
        });
      }),
    ];
  };

  syncSidebarPlacement();
  syncCommands();

  const unsubStore = store.subscribe(() => {
    chrome?.updateConfig(buildChromeConfig());
    syncSidebarPlacement();
    syncCommands();
  });

  // `/theme` slash command: open Studio or quick-switch by keyword
  const removeSlash = client.addSlashCommand({
    name: "theme",
    description: getStrings(resolveLocale(store.getSettings().language, client.i18n.locale))
      .slashDescription,
    argumentHint: getStrings(resolveLocale(store.getSettings().language, client.i18n.locale))
      .slashArgHint,
    context: "agent",
    onSubmit({ args, openScreen }) {
      const settings = store.getSettings();
      const strings = getStrings(resolveLocale(settings.language, client.i18n.locale));
      const trimmed = args.trim();
      if (!trimmed) {
        openScreen({ screenId: STUDIO_SCREEN_ID });
        return;
      }
      const matched = matchThemeByQuery(trimmed, settings.customThemes, settings.hiddenPresetIds);
      if (!matched) {
        showHostToast(strings.toastSlashNotFound(trimmed), {
          variant: "info",
          durationMs: 2400,
        });
        openScreen({ screenId: STUDIO_SCREEN_ID });
        return;
      }
      if (canControlHostAppearance) {
        applyPluginAppTheme(themeCatalogId(matched.id));
      } else {
        showHostToast(strings.toastMobileThemeNote(matched.name), {
          variant: "info",
          durationMs: 2600,
        });
        openScreen({ screenId: STUDIO_SCREEN_ID });
      }
    },
  });

  return () => {
    disposed = true;
    const safeCleanup = (fn: () => void) => {
      try {
        fn();
      } catch {
        // Isolate cleanup failures so remaining resources still tear down cleanly.
      }
    };
    safeCleanup(unsubStore);
    safeCleanup(() => unsubscribeProviders?.());
    unsubscribeProviders = null;
    safeCleanup(() => chrome?.dispose());
    safeCleanup(removeSlash);
    for (const remove of commandRemovers) safeCleanup(() => void remove());
    commandRemovers = [];
    safeCleanup(() => removeSidebarEntry?.());
    removeSidebarEntry = null;
    safeCleanup(removeSettingsScreen);
    safeCleanup(removeScreen);
    safeCleanup(removeToastBridge);
    activeToasts.length = 0;
    safeCleanup(() => store.dispose());
    safeCleanup(disposeWebResources);
  };
}
