import { type PluginSurfaceProps, useSettings } from "@getpaseo/plugin/client";
import {
  Loading,
  ScrollView,
  SettingsAction,
  SettingsCard,
  SettingsSection,
  SettingsSelect,
  SettingsSwitch,
} from "@getpaseo/plugin/client/ui";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import {
  type LanguageMode,
  type TimelineDisplayMode,
  workProgressSettings,
  type WorkProgressSettingsValues,
} from "../shared/contracts";
import { getCopy, resolveLocale } from "./i18n";
import type { WorkProgressStore } from "./progress-store";

export function createSettingsScreen(store: WorkProgressStore) {
  return function WorkProgressSettingsScreen({ theme, layout }: PluginSurfaceProps) {
    const state = useSettings(workProgressSettings);
    const lastSyncedRevisionRef = useRef<string | null>(null);
    const pendingRef = useRef<WorkProgressSettingsValues | null>(null);
    const savingRef = useRef(false);
    const retriesRef = useRef(0);
    const mountedRef = useRef(true);
    const [queueTick, setQueueTick] = useState(0);

    const readyRev = state.status === "ready" ? state.revision : null;
    const readyVals = state.status === "ready" ? state.values : null;

    useEffect(() => {
      mountedRef.current = true;
      return () => {
        mountedRef.current = false;
      };
    }, []);

    const subscribeSettings = useCallback(
      (onChange: () => void) => store.subscribeSettings(onChange),
      [],
    );
    const getStoreSettings = useCallback(() => store.getSettings(), []);
    const storeSettings = useSyncExternalStore(subscribeSettings, getStoreSettings);

    useEffect(() => {
      if (state.status !== "ready" || state.saving || savingRef.current || pendingRef.current) {
        return;
      }
      if (lastSyncedRevisionRef.current !== state.revision || state.saveError) {
        lastSyncedRevisionRef.current = state.revision;
        store.updateSettings(state.values);
      }
    }, [state.status, state.saving, readyRev, readyVals, queueTick]);

    useEffect(() => {
      if (
        state.status !== "ready" ||
        state.saving ||
        savingRef.current ||
        !pendingRef.current
      ) {
        return;
      }
      const next = pendingRef.current;
      pendingRef.current = null;
      savingRef.current = true;
      const rev = state.revision;
      void state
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
          if (mountedRef.current) {
            await state.reload();
          }
        })
        .finally(() => {
          savingRef.current = false;
          if (mountedRef.current && pendingRef.current) {
            setQueueTick((n) => n + 1);
          }
        });
    }, [state.status, state.saving, readyRev, queueTick]);

    const busy = Boolean(pendingRef.current || savingRef.current || (state.status === "ready" && state.saving));
    const effectiveLanguage: LanguageMode =
      state.status === "ready" && !busy ? state.values.language : storeSettings.language;
    const locale = resolveLocale(effectiveLanguage, store.getAppLocale());
    const copy = useMemo(() => getCopy(locale), [locale]);

    if (state.status === "loading") {
      return <Loading />;
    }

    if (state.status === "error" || state.status === "invalid") {
      return (
        <ScrollView
          style={{ flex: 1, backgroundColor: theme.colors.surface0 }}
          contentContainerStyle={{
            padding: layout.compact ? 16 : 24,
            gap: 16,
          }}
        >
          <Text style={{ color: theme.colors.statusDanger, fontSize: 13 }}>
            {state.error}
          </Text>
          <SettingsCard>
            {state.status === "invalid" ? (
              <SettingsAction
                label={copy.settingsResetLabel}
                hint={copy.settingsResetHint}
                actionLabel={copy.settingsResetAction}
                disabled={state.saving}
                onPress={() => {
                  pendingRef.current = null;
                  void state.reset();
                }}
              />
            ) : (
              <SettingsAction
                label={copy.settingsReloadLabel}
                hint={copy.settingsReloadHint}
                actionLabel={copy.settingsReloadAction}
                disabled={state.saving}
                onPress={() => {
                  pendingRef.current = null;
                  void state.reload();
                }}
              />
            )}
          </SettingsCard>
        </ScrollView>
      );
    }

    const { saveError } = state;
    const values: WorkProgressSettingsValues = busy ? storeSettings : state.values;

    const patch = (next: Partial<WorkProgressSettingsValues>) => {
      const base = pendingRef.current ?? values;
      const merged: WorkProgressSettingsValues = { ...base, ...next };
      store.updateSettings(merged);
      pendingRef.current = merged;
      setQueueTick((n) => n + 1);
    };

    return (
      <ScrollView
        style={{ flex: 1, backgroundColor: theme.colors.surface0 }}
        contentContainerStyle={{
          padding: layout.compact ? 16 : 24,
          gap: 16,
        }}
      >
        {saveError ? (
          <View
            style={{
              paddingHorizontal: 12,
              paddingVertical: 8,
              borderRadius: 8,
              borderWidth: 1,
              borderColor: theme.colors.statusDanger,
            }}
          >
            <Text style={{ color: theme.colors.statusDanger, fontSize: 12 }}>
              {saveError}
            </Text>
          </View>
        ) : null}
        <SettingsSection title={copy.settingsSectionDisplay}>
          <SettingsCard>
            <SettingsSelect<TimelineDisplayMode>
              label={copy.settingsTimelineModeLabel}
              hint={copy.settingsTimelineModeHint}
              value={values.timelineMode}
              options={[
                { value: "milestone", label: copy.settingsModeMilestone },
                { value: "compact", label: copy.settingsModeCompact },
                { value: "hidden", label: copy.settingsModeHidden },
                { value: "original", label: copy.settingsModeOriginal },
              ]}
              onValueChange={(timelineMode) => patch({ timelineMode })}
            />

            <SettingsSwitch
              label={copy.settingsShowWhenIdleLabel}
              hint={copy.settingsShowWhenIdleHint}
              value={values.showWhenIdle}
              onValueChange={(showWhenIdle) => patch({ showWhenIdle })}
            />

            <SettingsSwitch
              label={copy.settingsShowWithoutStepsLabel}
              hint={copy.settingsShowWithoutStepsHint}
              value={values.showWithoutSteps}
              onValueChange={(showWithoutSteps) => patch({ showWithoutSteps })}
            />

            <SettingsSwitch
              label={copy.settingsShowSidebarBadgeLabel}
              hint={copy.settingsShowSidebarBadgeHint}
              value={values.showSidebarBadge}
              onValueChange={(showSidebarBadge) => patch({ showSidebarBadge })}
            />

            <SettingsSelect<LanguageMode>
              label={copy.settingsLanguageLabel}
              hint={copy.settingsLanguageHint}
              value={values.language}
              options={[
                { value: "auto", label: copy.settingsLanguageAuto },
                { value: "zh", label: copy.settingsLanguageZh },
                { value: "en", label: copy.settingsLanguageEn },
              ]}
              onValueChange={(language) => patch({ language })}
            />
          </SettingsCard>
        </SettingsSection>

        <SettingsSection title={copy.settingsSectionChinese}>
          <SettingsCard>
            <SettingsSwitch
              label={copy.settingsInjectGuidanceLabel}
              hint={copy.settingsInjectGuidanceHint}
              value={values.injectGuidance}
              onValueChange={(injectGuidance) => patch({ injectGuidance })}
            />

            <SettingsSwitch
              label={copy.settingsForceChineseLabel}
              hint={copy.settingsForceChineseHint}
              value={values.forceChineseSteps}
              disabled={!values.injectGuidance}
              onValueChange={(forceChineseSteps) => patch({ forceChineseSteps })}
            />
          </SettingsCard>
        </SettingsSection>
      </ScrollView>
    );
  };
}
