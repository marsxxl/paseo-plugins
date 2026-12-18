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
import { Platform, Text, View } from "react-native";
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
    const pendingRef = useRef<TasksBoardSettings | null>(null);
    const inFlightRef = useRef(false);
    const retriesRef = useRef(0);
    const mountedRef = useRef(true);
    const [tick, setTick] = useState(0);

    const readyRev = settings.status === "ready" ? settings.revision : null;
    const readyVals = settings.status === "ready" ? settings.values : null;

    useEffect(() => {
      mountedRef.current = true;
      return () => {
        mountedRef.current = false;
      };
    }, []);

    useEffect(() => {
      if (
        settings.status === "ready" &&
        !pendingRef.current &&
        !inFlightRef.current &&
        !settings.saving
      ) {
        store.updateSettingsLocal(settings.values, settings.revision);
      }
    }, [settings.status, settings.saving, readyRev, readyVals, tick]);

    useEffect(() => {
      if (
        settings.status !== "ready" ||
        settings.saving ||
        inFlightRef.current ||
        !pendingRef.current
      ) {
        return;
      }
      const next = pendingRef.current;
      pendingRef.current = null;
      inFlightRef.current = true;
      const rev = settings.revision;
      void settings
        .save(next, rev)
        .then(async (ok) => {
          if (ok) {
            retriesRef.current = 0;
            return;
          }
          if (retriesRef.current < 2) {
            retriesRef.current += 1;
            pendingRef.current = pendingRef.current ?? next;
          } else {
            retriesRef.current = 0;
          }
          await settings.reload();
        })
        .finally(() => {
          inFlightRef.current = false;
          if (mountedRef.current && pendingRef.current) {
            setTick((n) => n + 1);
          }
        });
    }, [settings.status, settings.saving, readyRev, tick]);

    const busy = Boolean(pendingRef.current || inFlightRef.current || settings.saving);
    const values: TasksBoardSettings =
      settings.status === "ready" && !busy ? settings.values : snap.settings;
    const strings = store.getStrings();
    const isWeb = Platform.OS === "web";

    const handleReset = () => {
      if (inFlightRef.current || (settings.status === "ready" && settings.saving)) return;
      pendingRef.current = null;
      inFlightRef.current = true;
      void settings
        .reset()
        .then((ok) => {
          if (ok) {
            store.updateSettingsLocal(DEFAULT_TASKS_SETTINGS, null);
            toast.show(strings.toastSettingsSaved, { variant: "success" });
          }
        })
        .finally(() => {
          inFlightRef.current = false;
          if (mountedRef.current) {
            setTick((n) => n + 1);
          }
        });
    };

    if (settings.status === "loading") {
      return (
        <View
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
        <View style={{ flex: 1, padding: 24, backgroundColor: theme.colors.surface0, gap: 12 }}>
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

    const patch = (partial: Partial<TasksBoardSettings>) => {
      const base = pendingRef.current ?? values;
      const next: TasksBoardSettings = { ...base, ...partial };
      store.updateSettingsLocal(next);
      pendingRef.current = next;
      setTick((n) => n + 1);
    };

    return (
      <ScrollView
        style={{ flex: 1, backgroundColor: theme.colors.surface0 }}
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
    );
  };
}
