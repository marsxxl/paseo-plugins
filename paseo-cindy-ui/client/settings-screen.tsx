import {
  type PluginSidebarViewController,
  type PluginSurfaceProps,
  useRpc,
  useSettings,
} from "@getpaseo/plugin/client";
import {
  ScrollView,
  SettingsAction,
  SettingsCard,
  SettingsRow,
  SettingsSection,
  SettingsSelect,
  SettingsSwitch,
  Shortcut,
  useToast,
  type ToastApi,
} from "@getpaseo/plugin/client/ui";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Platform, StyleSheet, Text, View, type ViewProps } from "react-native";
import { purgeDeletedWorkspacesRpc } from "../shared/contracts";
import {
  type CindyUiSettings,
  DEFAULT_CINDY_UI_SETTINGS,
  type LanguagePref,
  type SidebarGrouping,
  cindyUiSettings,
} from "../shared/settings";
import { getStrings, resolveLocale } from "./i18n";
import { deriveCindySurfaceTokens } from "./palette";
import type { CindyRuntimeStore } from "./runtime-store";
import { useQueuedSettingsPatch } from "./use-queued-settings";
import { showCindyCenterWebToast } from "./web";

const WEB_TS_IGNORE = (
  Platform.OS === "web" ? { dataSet: { tsIgnore: "1", pfdIgnore: "1" } } : {}
) as Pick<ViewProps, never>;

export function createCindySettingsScreen(options: {
  store: CindyRuntimeStore;
  hostLocale: string;
  sidebarView?: PluginSidebarViewController;
  sidebarViewId: string;
  toggleSidebarActionId: string;
}) {
  const { store, hostLocale, sidebarView, sidebarViewId, toggleSidebarActionId } = options;

  return function CindySettingsScreen({ host, theme, layout }: PluginSurfaceProps) {
    const settingsState = useSettings(cindyUiSettings);
    const nativeToast = useToast();
    const themeRef = useRef(theme);
    themeRef.current = theme;
    const toast = useMemo<ToastApi>(
      () => ({
        show(message, options) {
          if (
            showCindyCenterWebToast(message, {
              variant: options?.variant ?? "info",
              durationMs: options?.durationMs,
              theme: themeRef.current,
            })
          ) {
            return;
          }
          nativeToast.show(message, options);
        },
        error(message) {
          if (showCindyCenterWebToast(message, { variant: "error", theme: themeRef.current })) {
            return;
          }
          nativeToast.error(message);
        },
      }),
      [nativeToast],
    );
    const [sidebarBusy, setSidebarBusy] = useState(false);
    const [purgeBusy, setPurgeBusy] = useState(false);
    const purgeDeletedWorkspaces = useRpc(purgeDeletedWorkspacesRpc);
    const purgeableDeletedCount = useSyncExternalStore(
      store.subscribeDeletedWorkspaces,
      store.getPurgeableDeletedCount,
      store.getPurgeableDeletedCount,
    );

    useEffect(() => {
      void store.refreshDeletedWorkspaces();
    }, [store]);

    const subscribeSidebarView = useCallback(
      (onStoreChange: () => void) => {
        if (!sidebarView) return () => {};
        const cleanup = sidebarView.subscribe(onStoreChange);
        return () => {
          void cleanup();
        };
      },
      [sidebarView],
    );

    const getSidebarActive = useCallback(
      () => (sidebarView ? sidebarView.isActive(sidebarViewId) : false),
      [sidebarView, sidebarViewId],
    );

    const isSidebarActive = useSyncExternalStore(
      subscribeSidebarView,
      getSidebarActive,
      getSidebarActive,
    );
    const patchSettings = useQueuedSettingsPatch(
      settingsState,
      (err) => toast.error(err),
      (pending, source) => store.handoffSettingsPatches(pending, source),
    );

    const values: CindyUiSettings =
      settingsState.status === "ready" ? settingsState.values : store.getSettings();

    useEffect(() => {
      if (settingsState.status === "ready") {
        store.ingestSettingsSnapshot(settingsState.values);
      }
    }, [settingsState]);

    useEffect(() => {
      return store.registerSettingsPatcher(patchSettings);
    }, [patchSettings]);

    const locale = resolveLocale(values.language, hostLocale);
    const strings = getStrings(locale);
    const tokens = useMemo(() => deriveCindySurfaceTokens(theme), [theme]);

    const applyPatch = (patch: Partial<CindyUiSettings>) => {
      store.ingestSettingsSnapshot({ ...store.getSettings(), ...patch });
      patchSettings(patch);
    };

    const handleToggleNative = (nextHidden: boolean) => {
      applyPatch({ hideNativeModelControls: nextHidden });
      toast.show(nextHidden ? strings.toastNativeHidden : strings.toastNativeRestored, {
        variant: "info",
      });
    };

    const handleToggleSidebar = useCallback(
      async (nextEnabled: boolean) => {
        if (!sidebarView || sidebarBusy) return;
        if (nextEnabled === sidebarView.isActive(sidebarViewId)) return;
        setSidebarBusy(true);
        try {
          await sidebarView.toggle(sidebarViewId);
        } catch (err) {
          const msg = err instanceof Error ? err.message : "";
          toast.error(msg || strings.toastSidebarToggleFailed);
        } finally {
          setSidebarBusy(false);
        }
      },
      [sidebarView, sidebarViewId, sidebarBusy, toast, strings.toastSidebarToggleFailed],
    );

    const handleReset = async () => {
      const ok = await patchSettings.reset();
      if (ok) {
        store.ingestSettingsSnapshot(DEFAULT_CINDY_UI_SETTINGS);
        toast.show(strings.settingsResetDone, { variant: "success" });
      }
    };

    const handlePurgeDeleted = useCallback(async () => {
      if (purgeBusy || purgeableDeletedCount === 0) return;
      setPurgeBusy(true);
      try {
        const res = await purgeDeletedWorkspaces({ hostId: host.id });
        if (!res.ok) {
          if (res.errorCode === "running_agents") {
            toast.show(strings.toastPurgeRunningBlocked, { variant: "warning" });
          } else {
            toast.error(strings.toastPurgeFailed(res.error ?? ""));
          }
          return;
        }
        if (res.purgedWorkspaceCount === 0) {
          await store.refreshDeletedWorkspaces();
          toast.show(strings.toastPurgeNothing, { variant: "info" });
          return;
        }
        store.clearPurgedWorkspaces();
        toast.show(strings.toastPurgeSuccess(res.purgedWorkspaceCount), {
          variant: "success",
          durationMs: 3200,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : "";
        toast.error(strings.toastPurgeFailed(msg));
      } finally {
        setPurgeBusy(false);
      }
    }, [host.id, purgeBusy, purgeableDeletedCount, purgeDeletedWorkspaces, store, strings, toast]);

    return (
      <View style={[styles.screen, { backgroundColor: theme.colors.surface0 }]} {...WEB_TS_IGNORE}>
        <ScrollView
          style={styles.screen}
          contentContainerStyle={[
            styles.content,
            layout.compact ? styles.contentCompact : null,
          ]}
        >
        <View style={styles.header}>
          <Text style={[styles.title, { color: tokens.textEmphasis }]}>
            {strings.settingsPageTitle}
          </Text>
          <Text style={[styles.subtitle, { color: tokens.textSecondary }]}>
            {strings.settingsPageSubtitle}
          </Text>
        </View>

        {/* Section 1: Model Display & Picker */}
        <SettingsSection title={strings.settingsSectionModel}>
          <SettingsCard>
            <SettingsSwitch
              label={strings.settingsEnableModelPicker}
              hint={strings.settingsEnableModelPickerHint}
              value={values.enableModelPicker}
              onValueChange={(v) => applyPatch({ enableModelPicker: v })}
            />

            {Platform.OS === "web" ? (
              <>
                <SettingsSwitch
                  label={strings.settingsHideNative}
                  hint={strings.settingsHideNativeHint}
                  value={values.hideNativeModelControls}
                  disabled={!values.enableModelPicker}
                  onValueChange={handleToggleNative}
                />
                <SettingsAction
                  label={strings.settingsRestoreNativeAction}
                  hint={
                    values.hideNativeModelControls
                      ? strings.toastNativeHidden
                      : strings.toastNativeRestored
                  }
                  actionLabel={
                    values.hideNativeModelControls
                      ? strings.settingsRestoreNativeActionLabel
                      : strings.settingsHideNativeActionLabel
                  }
                  disabled={!values.enableModelPicker}
                  onPress={() => handleToggleNative(!values.hideNativeModelControls)}
                />
              </>
            ) : null}

            <SettingsSwitch
              label={strings.settingsShowSideFlyout}
              hint={strings.settingsShowSideFlyoutHint}
              value={values.showSideFlyoutByDefault}
              disabled={!values.enableModelPicker}
              onValueChange={(v) => applyPatch({ showSideFlyoutByDefault: v })}
            />

            <SettingsSwitch
              label={strings.settingsShowEffortInPill}
              hint={strings.settingsShowEffortInPillHint}
              value={values.showEffortInPill}
              disabled={!values.enableModelPicker}
              onValueChange={(v) => applyPatch({ showEffortInPill: v })}
            />
          </SettingsCard>
        </SettingsSection>

        {/* Section 2: Cindy Minimal Sidebar */}
        <SettingsSection
          title={strings.settingsSectionSidebar}
          trailing={
            sidebarView && Platform.OS !== "web" && typeof Shortcut === "function" ? (
              <Shortcut action={toggleSidebarActionId} />
            ) : undefined
          }
        >
          {!sidebarView ? (
            <View
              style={[
                styles.tipBanner,
                { backgroundColor: tokens.chipBg, borderColor: tokens.border },
              ]}
            >
              <Text style={[styles.tipText, { color: tokens.textSecondary }]}>
                {strings.settingsSidebarHowToEnable}
              </Text>
            </View>
          ) : null}
          <SettingsCard>
            {sidebarView ? (
              <>
                <SettingsSwitch
                  label={strings.settingsEnableSidebar}
                  hint={strings.settingsEnableSidebarHint}
                  value={isSidebarActive}
                  disabled={sidebarBusy}
                  onValueChange={(v) => void handleToggleSidebar(v)}
                />
                {Platform.OS === "web" && typeof Shortcut === "function" ? (
                  <SettingsRow
                    label={strings.settingsSidebarShortcut}
                    hint={strings.settingsSidebarShortcutHint}
                  >
                    <Shortcut action={toggleSidebarActionId} />
                  </SettingsRow>
                ) : null}
              </>
            ) : null}

            <SettingsSelect<SidebarGrouping>
              label={strings.settingsSidebarGrouping}
              hint={strings.settingsSidebarGroupingHint}
              value={values.sidebarGrouping}
              options={[
                { label: strings.groupingStatus, value: "status" },
                { label: strings.groupingProject, value: "project" },
              ]}
              onValueChange={(v) => applyPatch({ sidebarGrouping: v })}
            />

            <SettingsSwitch
              label={strings.settingsSidebarSubtitle}
              hint={strings.settingsSidebarSubtitleHint}
              value={values.sidebarShowModelSubtitle}
              onValueChange={(v) => applyPatch({ sidebarShowModelSubtitle: v })}
            />

            <SettingsSwitch
              label={strings.settingsSidebarTimestamps}
              hint={strings.settingsSidebarTimestampsHint}
              value={values.sidebarShowTimestamps}
              onValueChange={(v) => applyPatch({ sidebarShowTimestamps: v })}
            />

            <SettingsSwitch
              label={strings.settingsSidebarBreathing}
              hint={strings.settingsSidebarBreathingHint}
              value={values.sidebarBreathingRunning}
              onValueChange={(v) => applyPatch({ sidebarBreathingRunning: v })}
            />

            <SettingsSwitch
              label={strings.settingsSidebarRemoteSignal}
              hint={strings.settingsSidebarRemoteSignalHint}
              value={values.sidebarShowRemoteSignal}
              onValueChange={(v) => applyPatch({ sidebarShowRemoteSignal: v })}
            />

            <SettingsSwitch
              label={strings.settingsSidebarProjectIcon}
              hint={strings.settingsSidebarProjectIconHint}
              value={values.sidebarShowProjectIcon}
              onValueChange={(v) => applyPatch({ sidebarShowProjectIcon: v })}
            />

            <SettingsSwitch
              label={strings.settingsSidebarBranch}
              hint={strings.settingsSidebarBranchHint}
              value={values.sidebarShowBranch}
              onValueChange={(v) => applyPatch({ sidebarShowBranch: v })}
            />

            <SettingsSwitch
              label={strings.settingsSidebarCompact}
              hint={strings.settingsSidebarCompactHint}
              value={values.sidebarCompact}
              onValueChange={(v) => applyPatch({ sidebarCompact: v })}
            />
          </SettingsCard>
        </SettingsSection>

        {/* Section 3: General & Reset */}
        <SettingsSection title={strings.settingsSectionGeneral}>
          <SettingsCard>
            <SettingsSelect<LanguagePref>
              label={strings.settingsLanguage}
              value={values.language}
              options={[
                { label: strings.settingsLanguageAuto, value: "auto" },
                { label: "简体中文", value: "zh-CN" },
                { label: "English", value: "en" },
              ]}
              onValueChange={(v) => applyPatch({ language: v })}
            />

            <SettingsAction
              label={strings.settingsPurgeDeletedLabel}
              hint={
                purgeableDeletedCount > 0
                  ? strings.settingsPurgeDeletedHint(purgeableDeletedCount)
                  : strings.settingsPurgeDeletedEmptyHint
              }
              actionLabel={
                purgeBusy
                  ? strings.settingsPurgeDeletedBusyLabel
                  : purgeableDeletedCount > 0
                    ? strings.settingsPurgeDeletedActionLabel(purgeableDeletedCount)
                    : strings.settingsPurgeDeletedEmptyActionLabel
              }
              disabled={purgeBusy || purgeableDeletedCount === 0}
              onPress={() => void handlePurgeDeleted()}
            />

            <SettingsAction
              label={strings.settingsResetAll}
              hint={strings.settingsResetAllHint}
              actionLabel={strings.settingsResetActionLabel}
              onPress={() => void handleReset()}
            />
          </SettingsCard>
        </SettingsSection>
        </ScrollView>
      </View>
    );
  };
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  content: {
    padding: 24,
    gap: 18,
    maxWidth: 720,
    width: "100%",
    alignSelf: "center",
  },
  contentCompact: {
    padding: 16,
  },
  header: {
    gap: 4,
  },
  title: {
    fontSize: 20,
    fontWeight: "500",
  },
  subtitle: {
    fontSize: 13,
    lineHeight: 19,
  },
  tipBanner: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 8,
  },
  tipText: {
    fontSize: 12,
    lineHeight: 17,
  },
});
