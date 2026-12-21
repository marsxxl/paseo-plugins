import { type PluginSurfaceProps, useSettings } from "@getpaseo/plugin/client";
import {
  Loading,
  ScrollView,
  SettingsCard,
  SettingsSection,
  SettingsSelect,
  SettingsSwitch,
  useToast,
} from "@getpaseo/plugin/client/ui";
import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { Platform, Text, View, type ViewProps } from "react-native";
import {
  chatNavigatorSettings,
  type ChatNavigatorSettingsValues,
  type LanguageMode,
  type ToolCompactionMode,
} from "../shared/contracts";
import { getCopy, resolveLocale } from "./i18n";
import type { ChatNavigatorStore } from "./store";

type MaxResultsOption = "30" | "50" | "100" | "200";
type RevisionValue = string | null;

const WEB_TS_IGNORE_PROPS: Partial<ViewProps> =
  Platform.OS === "web"
    ? ({ dataSet: { tsIgnore: "1" } } as unknown as Partial<ViewProps>)
    : {};

function toMaxResultsOption(value: number): MaxResultsOption {
  if (value <= 30) return "30";
  if (value <= 50) return "50";
  if (value <= 100) return "100";
  return "200";
}

export function createSettingsScreen(store: ChatNavigatorStore) {
  return function ChatNavigatorSettingsScreen({ theme, layout }: PluginSurfaceProps) {
    const state = useSettings(chatNavigatorSettings);
    const toast = useToast();
    const lastObservedRevisionRef = useRef<RevisionValue>(null);

    useEffect(() => {
      store.registerTheme(theme);
    }, [theme]);

    useEffect(() => store.registerToast(toast), [toast]);

    const subscribeSettings = useCallback(
      (onChange: () => void) => store.subscribeSettings(onChange),
      [],
    );
    const getStoreSettings = useCallback(() => store.getSettings(), []);
    const values = useSyncExternalStore(subscribeSettings, getStoreSettings);

    const subscribeSaveState = useCallback(
      (onChange: () => void) => store.subscribeSettingsSaveState(onChange),
      [],
    );
    const getSaveState = useCallback(() => store.getSettingsSaveState(), []);
    const saveState = useSyncExternalStore(subscribeSaveState, getSaveState);

    // Observe external/initial host settings without ever racing against store writes.
    useEffect(() => {
      if (state.status !== "ready") return;
      if (lastObservedRevisionRef.current !== state.revision) {
        lastObservedRevisionRef.current = state.revision;
        store.syncObservedSettings(state.values, state.revision);
      }
    }, [state]);

    const locale = resolveLocale(values.language, store.getAppLocale());
    const copy = useMemo(() => getCopy(locale), [locale]);

    const patch = useCallback((next: Partial<ChatNavigatorSettingsValues>) => {
      void store.patchSettings(next);
    }, []);

    if (state.status === "loading" && store.getSettingsRevision() === null) {
      return <Loading />;
    }

    if (state.status === "error" || state.status === "invalid") {
      return (
        <View
          {...WEB_TS_IGNORE_PROPS}
          style={{
            flex: 1,
            padding: layout.compact ? 16 : 24,
            backgroundColor: theme.colors.surface0,
          }}
        >
          <Text style={{ color: theme.colors.statusDanger, fontSize: 13 }}>
            {state.error}
          </Text>
        </View>
      );
    }

    const effectiveSaveError = saveState.saveError ?? state.saveError;

    return (
      <View {...WEB_TS_IGNORE_PROPS} style={{ flex: 1, backgroundColor: theme.colors.surface0 }}>
        <ScrollView
          style={{ flex: 1, backgroundColor: theme.colors.surface0 }}
          contentContainerStyle={{
            padding: layout.compact ? 16 : 24,
            gap: 16,
          }}
        >
        {effectiveSaveError ? (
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
              {effectiveSaveError}
            </Text>
          </View>
        ) : null}

        <SettingsSection title={copy.settingsSectionNavigation}>
          <SettingsCard>
            <SettingsSwitch
              label={copy.settingsStickyLabel}
              hint={copy.settingsStickyHint}
              value={values.stickyPromptEnabled}
              onValueChange={(stickyPromptEnabled) => patch({ stickyPromptEnabled })}
            />

            <SettingsSwitch
              label={copy.settingsShowHeaderButtonLabel}
              hint={copy.settingsShowHeaderButtonHint}
              value={values.showHeaderButton}
              onValueChange={(showHeaderButton) => patch({ showHeaderButton })}
            />

            <SettingsSelect<ToolCompactionMode>
              label={copy.settingsCompactionLabel}
              hint={copy.settingsCompactionHint}
              value={values.toolCompactionMode}
              options={[
                { value: "off", label: copy.settingsCompactionOff },
                { value: "hide_read_search", label: copy.settingsCompactionHideReadSearch },
                { value: "hide_all_completed", label: copy.settingsCompactionHideAll },
                { value: "read_search", label: copy.settingsCompactionReadSearch },
                { value: "all_completed", label: copy.settingsCompactionAll },
              ]}
              onValueChange={(toolCompactionMode) => patch({ toolCompactionMode })}
            />

            <SettingsSwitch
              label={copy.settingsHideThinkingLabel}
              hint={copy.settingsHideThinkingHint}
              value={values.hideCompletedThinking}
              onValueChange={(hideCompletedThinking) => patch({ hideCompletedThinking })}
            />

            <SettingsSelect<LanguageMode>
              label={copy.settingsLanguageLabel}
              hint={copy.settingsLanguageHint}
              value={values.language}
              options={[
                { value: "auto", label: copy.settingsLanguageAuto },
                { value: "zh-CN", label: copy.settingsLanguageZh },
                { value: "en", label: copy.settingsLanguageEn },
              ]}
              onValueChange={(language) => patch({ language })}
            />
          </SettingsCard>
        </SettingsSection>

        <SettingsSection title={copy.settingsSectionSearch}>
          <SettingsCard>
            <SettingsSwitch
              label={copy.settingsSourcePaseoLabel}
              hint={copy.settingsSourcePaseoHint}
              value={values.searchSourcePaseo}
              onValueChange={(searchSourcePaseo) => patch({ searchSourcePaseo })}
            />

            <SettingsSwitch
              label={copy.settingsSourceClaudeLabel}
              hint={copy.settingsSourceClaudeHint}
              value={values.searchSourceClaude}
              onValueChange={(searchSourceClaude) => patch({ searchSourceClaude })}
            />

            <SettingsSwitch
              label={copy.settingsSourceCodexLabel}
              hint={copy.settingsSourceCodexHint}
              value={values.searchSourceCodex}
              onValueChange={(searchSourceCodex) => patch({ searchSourceCodex })}
            />

            <SettingsSwitch
              label={copy.settingsSourceAgyLabel}
              hint={copy.settingsSourceAgyHint}
              value={values.searchSourceAntigravity}
              onValueChange={(searchSourceAntigravity) => patch({ searchSourceAntigravity })}
            />

            <SettingsSelect<MaxResultsOption>
              label={copy.settingsMaxResultsLabel}
              hint={copy.settingsMaxResultsHint}
              value={toMaxResultsOption(values.maxSearchResults)}
              options={[
                { value: "30", label: "30" },
                { value: "50", label: "50" },
                { value: "100", label: "100" },
                { value: "200", label: "200" },
              ]}
              onValueChange={(val) => patch({ maxSearchResults: Number(val) })}
            />
          </SettingsCard>
        </SettingsSection>
        </ScrollView>
      </View>
    );
  };
}
