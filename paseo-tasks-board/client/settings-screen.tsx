import { useSettings, type PluginSurfaceProps } from "@getpaseo/plugin/client";
import {
  Loading,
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
import { useEffect, useMemo, useRef, useState } from "react";
import { Platform, Text, View, type ViewProps } from "react-native";
import {
  DEFAULT_TASKS_SETTINGS,
  tasksBoardSettings,
  type CardDensity,
  type DoneWindow,
  type LanguagePref,
  type LaneWidth,
  type SidebarCountsMode,
  type SidebarPlacement,
  type SidebarStyle,
  type TasksBoardSettings,
} from "../shared/contracts";
import { useTasksBoardSnapshot, type TasksBoardStore } from "./tasks-store";
import { showBoardCenterToast } from "./web";

const WEB_TS_IGNORE = (
  Platform.OS === "web" ? { dataSet: { tsIgnore: "1", pfdIgnore: "1" } } : {}
) as Pick<ViewProps, never>;

function ShortcutBadgeWithFallback({
  action,
  fallbackText,
  mutedColor,
}: {
  action: string;
  fallbackText: string;
  mutedColor: string;
}) {
  const [hasBadge, setHasBadge] = useState(true);
  return (
    <View style={{ flexDirection: "row", alignItems: "center" }}>
      <View
        onLayout={(ev) => {
          const visible = ev.nativeEvent.layout.width > 0;
          setHasBadge((prev) => (prev === visible ? prev : visible));
        }}
      >
        <Shortcut action={action} />
      </View>
      {!hasBadge ? (
        <Text style={{ fontSize: 12, color: mutedColor }}>{fallbackText}</Text>
      ) : null}
    </View>
  );
}

export function createTasksSettingsScreen(store: TasksBoardStore) {
  return function TasksSettingsScreen({ theme, layout }: PluginSurfaceProps) {
    const settings = useSettings(tasksBoardSettings);
    const snap = useTasksBoardSnapshot(store);
    const nativeToast = useToast();
    const themeRef = useRef(theme);
    themeRef.current = theme;
    const toast = useMemo<ToastApi>(
      () => ({
        show(message, options) {
          if (
            showBoardCenterToast(message, {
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
          if (showBoardCenterToast(message, { variant: "error", theme: themeRef.current })) {
            return;
          }
          nativeToast.error(message);
        },
      }),
      [nativeToast],
    );
    const resetInFlightRef = useRef(false);
    const mountedRef = useRef(true);
    const reloadFnRef = useRef(settings.reload);
    reloadFnRef.current = settings.reload;
    const [mountReloaded, setMountReloaded] = useState(false);
    const lastSyncedRevRef = useRef<string | null>(null);

    const readyRev = settings.status === "ready" ? settings.revision : null;
    const readyVals = settings.status === "ready" ? settings.values : null;

    useEffect(() => {
      mountedRef.current = true;
      let active = true;
      void reloadFnRef
        .current()
        .catch(() => undefined)
        .finally(() => {
          if (active) setMountReloaded(true);
        });
      return () => {
        active = false;
        mountedRef.current = false;
      };
    }, []);

    useEffect(() => {
      if (
        !mountReloaded ||
        settings.status !== "ready" ||
        settings.saving ||
        resetInFlightRef.current ||
        store.hasPendingSettingsSave()
      ) {
        return;
      }
      if (!readyRev || readyRev === lastSyncedRevRef.current) return;
      if (store.getSettingsRevision() === readyRev) {
        lastSyncedRevRef.current = readyRev;
        return;
      }
      lastSyncedRevRef.current = readyRev;
      store.updateSettingsLocal(settings.values, readyRev);
    }, [mountReloaded, settings.status, settings.saving, readyRev, readyVals]);

    const values: TasksBoardSettings = snap.settings;
    const strings = store.getStrings();
    const isWeb = Platform.OS === "web";

    const handleReset = () => {
      if (resetInFlightRef.current || (settings.status === "ready" && settings.saving)) return;
      resetInFlightRef.current = true;
      store.clearDirtySettingsForReset();
      void settings
        .reset()
        .then(async (ok) => {
          if (ok) {
            lastSyncedRevRef.current = null;
            store.updateSettingsLocal(DEFAULT_TASKS_SETTINGS, null);
            toast.show(strings.toastSettingsSaved, { variant: "success" });
            await settings.reload();
          }
        })
        .finally(() => {
          resetInFlightRef.current = false;
        });
    };

    if (settings.status === "loading") {
      return (
        <View
          {...WEB_TS_IGNORE}
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: theme.colors.surface0,
          }}
        >
          <Loading />
        </View>
      );
    }

    if (settings.status === "error" || settings.status === "invalid") {
      return (
        <View
          {...WEB_TS_IGNORE}
          style={{ flex: 1, padding: 24, backgroundColor: theme.colors.surface0, gap: 12 }}
        >
          <Text style={{ color: theme.colors.statusDanger, fontSize: 13 }}>{settings.error}</Text>
          <SettingsAction
            label={strings.setResetLabel}
            hint={strings.setResetHint}
            actionLabel={strings.setResetBtn}
            onPress={handleReset}
          />
        </View>
      );
    }

    // Route all edits through TasksBoardStore's single conflict-safe serialized writer so board
    // toolbar edits and settings screen edits never race across two independent save queues.
    const patch = (partial: Partial<TasksBoardSettings>) => {
      store.patchSettings(partial);
    };

    return (
      <View {...WEB_TS_IGNORE} style={{ flex: 1, backgroundColor: theme.colors.surface0 }}>
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{
            padding: layout.compact ? 14 : 24,
            gap: 18,
            maxWidth: 740,
          }}
        >
        <SettingsSection title={strings.setDisplaySection} info={strings.setDisplayHint}>
          <SettingsCard>
            <SettingsSelect<CardDensity>
              label={strings.setDensityLabel}
              hint={strings.setDensityHint}
              value={values.density}
              options={[
                { value: "compact", label: strings.densityCompact },
                { value: "standard", label: strings.densityStandard },
                { value: "full", label: strings.densityFull },
              ]}
              onValueChange={(density) => patch({ density })}
            />
            <SettingsSelect<LaneWidth>
              label={strings.setLaneWidthLabel}
              hint={strings.setLaneWidthHint}
              value={values.laneWidth}
              options={[
                { value: "compact", label: strings.widthCompact },
                { value: "default", label: strings.widthDefault },
                { value: "wide", label: strings.widthWide },
              ]}
              onValueChange={(laneWidth) => patch({ laneWidth })}
            />
            <SettingsSelect<DoneWindow>
              label={strings.setDoneWindowLabel}
              hint={strings.setDoneWindowHint}
              value={values.doneWindow}
              options={[
                { value: "24h", label: strings.window24h },
                { value: "7d", label: strings.window7d },
                { value: "all", label: strings.windowAll },
              ]}
              onValueChange={(doneWindow) => patch({ doneWindow })}
            />
            <SettingsSwitch
              label={strings.setShowArchivedLabel}
              hint={strings.setShowArchivedHint}
              value={values.showArchived}
              onValueChange={(showArchived) => patch({ showArchived })}
            />
            <SettingsSwitch
              label={strings.setShowSubtasksLabel}
              hint={strings.setShowSubtasksHint}
              value={values.showSubtasks}
              onValueChange={(showSubtasks) => patch({ showSubtasks })}
            />
          </SettingsCard>
        </SettingsSection>

        <SettingsSection title={strings.setCardFieldsSection}>
          <SettingsCard>
            <SettingsSwitch
              label={strings.setShowProjectLabel}
              value={values.showProject}
              onValueChange={(showProject) => patch({ showProject })}
            />
            <SettingsSwitch
              label={strings.setShowModelLabel}
              value={values.showModel}
              onValueChange={(showModel) => patch({ showModel })}
            />
            <SettingsSwitch
              label={strings.setShowBranchLabel}
              value={values.showBranch}
              onValueChange={(showBranch) => patch({ showBranch })}
            />
            <SettingsSwitch
              label={strings.setShowLabelsLabel}
              value={values.showLabels}
              onValueChange={(showLabels) => patch({ showLabels })}
            />
            <SettingsSwitch
              label={strings.setShowContextLabel}
              value={values.showContextUsage}
              onValueChange={(showContextUsage) => patch({ showContextUsage })}
            />
          </SettingsCard>
        </SettingsSection>

        <SettingsSection title={strings.setNavSection}>
          <SettingsCard>
            <SettingsSelect<SidebarPlacement>
              label={strings.setSidebarPlacementLabel}
              value={values.sidebarPlacement}
              options={[
                { value: "sidebar_header", label: strings.setPlacementHeader },
                { value: "sidebar_footer", label: strings.setPlacementFooter },
                { value: "hidden", label: strings.setPlacementHidden },
              ]}
              onValueChange={(sidebarPlacement) => patch({ sidebarPlacement })}
            />
            <SettingsSelect<SidebarStyle>
              label={strings.setSidebarStyleLabel}
              hint={strings.setSidebarStyleHint}
              value={values.sidebarPlacement === "sidebar_footer" ? "classic" : values.sidebarStyle}
              disabled={values.sidebarPlacement !== "sidebar_header"}
              options={[
                { value: "classic", label: strings.setStyleClassic },
                { value: "overview", label: strings.setStyleOverview },
              ]}
              onValueChange={(sidebarStyle) => patch({ sidebarStyle })}
            />
            <SettingsSelect<SidebarCountsMode>
              label={strings.setSidebarCountsLabel}
              value={values.sidebarCounts}
              disabled={
                values.sidebarPlacement === "hidden" ||
                (values.sidebarPlacement === "sidebar_header" && values.sidebarStyle === "overview")
              }
              options={[
                { value: "all", label: strings.setCountsAll },
                { value: "input_only", label: strings.setCountsInputOnly },
                { value: "none", label: strings.setCountsNone },
              ]}
              onValueChange={(sidebarCounts) => patch({ sidebarCounts })}
            />
            <SettingsRow label={strings.setShortcutLabel} hint={strings.setShortcutHint}>
              <ShortcutBadgeWithFallback
                action="open-tasks-board"
                fallbackText={strings.setShortcutUnbound}
                mutedColor={theme.colors.foregroundMuted}
              />
            </SettingsRow>
            {isWeb ? (
              <>
                <SettingsSwitch
                  label={strings.setQuickApproveLabel}
                  hint={strings.setQuickApproveHint}
                  value={values.quickApproveEnabled}
                  onValueChange={(quickApproveEnabled) => patch({ quickApproveEnabled })}
                />
                <SettingsSwitch
                  label={strings.setGlobalQuickApproveLabel}
                  hint={strings.setGlobalQuickApproveHint}
                  value={values.globalQuickApprove}
                  onValueChange={(globalQuickApprove) => patch({ globalQuickApprove })}
                />
              </>
            ) : null}
            <SettingsSelect<LanguagePref>
              label={strings.setLanguageLabel}
              value={values.language}
              options={[
                { value: "auto", label: strings.setLangAuto },
                { value: "zh-CN", label: strings.setLangZh },
                { value: "en", label: strings.setLangEn },
              ]}
              onValueChange={(language) => patch({ language })}
            />
            <SettingsAction
              label={strings.setResetLabel}
              hint={strings.setResetHint}
              actionLabel={strings.setResetBtn}
              onPress={handleReset}
            />
          </SettingsCard>
        </SettingsSection>
        </ScrollView>
      </View>
    );
  };
}
