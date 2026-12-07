import { settingsRpc } from "@getpaseo/plugin";
import { useRpc, useSettings, type PluginSurfaceProps } from "@getpaseo/plugin/client";
import {
  Icon,
  Loading,
  ScrollView,
  SettingsAction,
  SettingsCard,
  SettingsSection,
  SettingsSelect,
  SettingsSwitch,
  useToast,
} from "@getpaseo/plugin/client/ui";
import { useEffect, useRef, useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import {
  DEFAULT_FILE_DOCK_SETTINGS,
  fileDockSettings,
  type ClickAction,
  type DropMode,
  type FileChipStyle,
  type FileDockSettingsValues,
  type InlineCopyScope,
  type LanguagePref,
  type PanelLocationPref,
  type PathInsertFormat,
  type QuoteMode,
} from "../shared/contracts";
import { useDockSnapshot, type DockSettingsTab, type FileDockStore } from "./dock-store";
import { TitleStyleTab } from "./title-style-tab";

const FILE_DOCK_SETTINGS_RPC = settingsRpc(fileDockSettings.id);

export function createSettingsScreen(store: FileDockStore) {
  return function FileDockSettingsScreen({ theme, layout }: PluginSurfaceProps) {
    const settings = useSettings(fileDockSettings);
    const readSettingsRpc = useRpc(FILE_DOCK_SETTINGS_RPC.read);
    const writeSettingsRpc = useRpc(FILE_DOCK_SETTINGS_RPC.write);
    const resetSettingsRpc = useRpc(FILE_DOCK_SETTINGS_RPC.reset);
    const snapshot = useDockSnapshot(store);
    const toast = useToast();
    const settingsRef = useRef(settings);
    settingsRef.current = settings;
    const rpcRef = useRef({ readSettingsRpc, writeSettingsRpc, resetSettingsRpc });
    rpcRef.current = { readSettingsRpc, writeSettingsRpc, resetSettingsRpc };
    const pendingRef = useRef<FileDockSettingsValues | null>(null);
    const pendingResetRef = useRef(false);
    const inFlightRef = useRef(false);
    const mountedRef = useRef(true);
    const lastSaveErrorRef = useRef<string | null>(null);
    const [queueTick, setQueueTick] = useState(0);

    const readyRevision = settings.status === "ready" ? settings.revision : null;
    const readyValues = settings.status === "ready" ? settings.values : null;

    const flushWriteViaRpc = async (valuesToSave: FileDockSettingsValues): Promise<void> => {
      try {
        const { readSettingsRpc: readRpc, writeSettingsRpc: writeRpc } = rpcRef.current;
        for (let attempt = 0; attempt < 2; attempt += 1) {
          const current = await readRpc({});
          if (current.status !== "ready") return;
          const res = await writeRpc({ revision: current.revision, values: valuesToSave });
          if (res.status !== "conflict") return;
        }
      } catch (err) {
        console.warn("[file-dock] failed flushing pending settings on unmount:", err);
      }
    };

    const flushResetViaRpc = async (): Promise<void> => {
      try {
        const { readSettingsRpc: readRpc, resetSettingsRpc: resetRpc } = rpcRef.current;
        const current = await readRpc({});
        if (current.status !== "ready" && current.status !== "invalid") return;
        await resetRpc({ revision: current.revision });
      } catch (err) {
        console.warn("[file-dock] failed flushing pending settings reset on unmount:", err);
      }
    };

    const flushPendingAfterUnmount = () => {
      if (pendingResetRef.current) {
        pendingResetRef.current = false;
        pendingRef.current = null;
        void flushResetViaRpc();
        return;
      }
      if (pendingRef.current) {
        const queued = pendingRef.current;
        pendingRef.current = null;
        void flushWriteViaRpc(queued);
      }
    };

    useEffect(() => {
      mountedRef.current = true;
      return () => {
        mountedRef.current = false;
        if (inFlightRef.current) {
          // Wait for the active save/reset promise's finally handler to flush with a fresh revision.
          return;
        }
        const latest = settingsRef.current;
        if (pendingResetRef.current) {
          pendingResetRef.current = false;
          pendingRef.current = null;
          if (!latest.saving) {
            void latest
              .reset()
              .then((ok) => (ok ? undefined : flushResetViaRpc()))
              .catch((err) => {
                console.warn("[file-dock] settings reset on unmount failed:", err);
              });
          } else {
            void flushResetViaRpc();
          }
          return;
        }
        if (pendingRef.current) {
          const queued = pendingRef.current;
          pendingRef.current = null;
          if (latest.status === "ready" && !latest.saving) {
            void latest
              .save(queued, latest.revision)
              .then((ok) => (ok ? undefined : flushWriteViaRpc(queued)))
              .catch((err) => {
                console.warn("[file-dock] settings save on unmount failed:", err);
              });
          } else {
            void flushWriteViaRpc(queued);
          }
        }
      };
    }, []);

    useEffect(() => {
      if (
        settings.status === "ready" &&
        !pendingRef.current &&
        !pendingResetRef.current &&
        !inFlightRef.current &&
        !settings.saving
      ) {
        store.updateSettings(settings.values);
      }
    }, [settings.status, settings.saving, readyRevision, readyValues, queueTick]);

    useEffect(() => {
      if (settings.saveError && settings.saveError !== lastSaveErrorRef.current) {
        lastSaveErrorRef.current = settings.saveError;
        toast.error(settings.saveError);
      } else if (!settings.saveError) {
        lastSaveErrorRef.current = null;
      }
    }, [settings.saveError, toast]);

    // Flush queued saves and resets one at a time, always waiting for in-flight writes and fresh revisions.
    useEffect(() => {
      if (settings.saving || inFlightRef.current) {
        return;
      }
      if (pendingResetRef.current) {
        pendingResetRef.current = false;
        pendingRef.current = null;
        inFlightRef.current = true;
        void settings
          .reset()
          .then((ok) => {
            if (ok && mountedRef.current) {
              store.updateSettings(DEFAULT_FILE_DOCK_SETTINGS);
              toast.show(store.getStrings().settingsSavedToast, { variant: "success" });
            }
          })
          .finally(() => {
            inFlightRef.current = false;
            if (!mountedRef.current) {
              flushPendingAfterUnmount();
            } else if (pendingRef.current || pendingResetRef.current) {
              setQueueTick((n) => n + 1);
            }
          });
        return;
      }
      if (settings.status !== "ready" || !pendingRef.current) {
        return;
      }
      const next = pendingRef.current;
      pendingRef.current = null;
      inFlightRef.current = true;
      const revision = settings.revision;
      let failed = false;
      void settings
        .save(next, revision)
        .then(async (ok) => {
          if (!ok) {
            failed = true;
            if (mountedRef.current) {
              pendingRef.current = null;
              await settings.reload();
            }
          }
        })
        .finally(() => {
          inFlightRef.current = false;
          if (!mountedRef.current) {
            flushPendingAfterUnmount();
          } else if (pendingRef.current || pendingResetRef.current || failed) {
            setQueueTick((n) => n + 1);
          }
        });
    }, [settings.status, settings.saving, readyRevision, queueTick, toast]);

    const requestReset = () => {
      pendingRef.current = null;
      pendingResetRef.current = true;
      setQueueTick((n) => n + 1);
    };

    const hasPendingOrSaving = Boolean(
      pendingRef.current || pendingResetRef.current || inFlightRef.current || settings.saving,
    );
    const values: FileDockSettingsValues =
      settings.status === "ready" && !hasPendingOrSaving ? settings.values : snapshot.settings;
    const strings = store.getStrings();
    const isZh = store.getLocale() === "zh";
    const activeTab = snapshot.settingsTab;
    const isWeb = Platform.OS === "web";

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
        <View
          style={{
            flex: 1,
            padding: 24,
            backgroundColor: theme.colors.surface0,
            gap: 10,
          }}
        >
          <Text style={{ color: theme.colors.statusDanger, fontSize: 13 }}>
            {settings.error}
          </Text>
          <SettingsAction
            label={strings.settingsResetLabel}
            hint={strings.settingsResetHint}
            actionLabel={strings.settingsResetAction}
            onPress={requestReset}
          />
        </View>
      );
    }

    const patchSettings = (patch: Partial<FileDockSettingsValues>) => {
      pendingResetRef.current = false;
      const base = pendingRef.current ?? values;
      const next: FileDockSettingsValues = { ...base, ...patch };
      store.updateSettings(next);
      pendingRef.current = next;
      setQueueTick((n) => n + 1);
    };

    const tabs: readonly { id: DockSettingsTab; label: string; icon: string }[] = [
      { id: "file-dock", label: strings.tabFileDock, icon: "PanelRight" },
      { id: "inline-copy", label: strings.tabInlineCopy, icon: "ClipboardCopy" },
      { id: "title-style", label: strings.tabTitleStyle, icon: "Languages" },
    ];

    return (
      <ScrollView
        style={{ flex: 1, backgroundColor: theme.colors.surface0 }}
        contentContainerStyle={{
          padding: layout.compact ? 14 : 24,
          gap: 18,
          maxWidth: 760,
        }}
      >
        <View
          accessibilityRole="tablist"
          style={{
            flexDirection: "row",
            backgroundColor: theme.colors.surface2,
            borderRadius: 10,
            padding: 3,
            gap: 3,
          }}
        >
          {tabs.map((tab) => {
            const selected = activeTab === tab.id;
            return (
              <Pressable
                key={tab.id}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                onPress={() => store.setSettingsTab(tab.id)}
                style={{
                  flex: 1,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                  paddingVertical: 7,
                  paddingHorizontal: 10,
                  borderRadius: 8,
                  backgroundColor: selected ? theme.colors.surface0 : "transparent",
                }}
              >
                <Icon
                  name={tab.icon}
                  size={14}
                  color={selected ? theme.colors.foreground : theme.colors.foregroundMuted}
                />
                <Text
                  numberOfLines={1}
                  style={{
                    fontSize: 13,
                    fontWeight: selected ? "600" : "500",
                    color: selected ? theme.colors.foreground : theme.colors.foregroundMuted,
                  }}
                >
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {activeTab === "file-dock" ? (
          <>
            <SettingsSection title={strings.settingsSectionInteraction}>
              <SettingsCard>
                <SettingsSwitch
                  label={strings.settingsSelectionToolbarLabel}
                  hint={strings.settingsSelectionToolbarHint}
                  value={values.selectionQuoteToolbar}
                  onValueChange={(selectionQuoteToolbar) => patchSettings({ selectionQuoteToolbar })}
                />
                <SettingsSwitch
                  label={strings.settingsSelectionTranslateLabel}
                  hint={strings.settingsSelectionTranslateHint}
                  value={values.selectionTranslateEnabled}
                  disabled={!isWeb || !values.selectionQuoteToolbar}
                  onValueChange={(selectionTranslateEnabled) =>
                    patchSettings({ selectionTranslateEnabled })
                  }
                />
                <SettingsSwitch
                  label={strings.settingsTableEnhancementsLabel}
                  hint={strings.settingsTableEnhancementsHint}
                  value={values.tableEnhancementsEnabled}
                  disabled={!isWeb}
                  onValueChange={(tableEnhancementsEnabled) =>
                    patchSettings({ tableEnhancementsEnabled })
                  }
                />
                <SettingsSwitch
                  label={strings.settingsImageLightboxLabel}
                  hint={strings.settingsImageLightboxHint}
                  value={values.imageLightboxEnabled}
                  disabled={!isWeb}
                  onValueChange={(imageLightboxEnabled) =>
                    patchSettings({ imageLightboxEnabled })
                  }
                />
                <SettingsSelect<QuoteMode>
                  label={strings.settingsQuoteModeLabel}
                  hint={strings.settingsQuoteModeHint}
                  value={values.quoteMode}
                  options={[
                    { value: "smart", label: strings.settingsQuoteModeSmart },
                    { value: "attachment", label: strings.settingsQuoteModeAttachment },
                    { value: "inline", label: strings.settingsQuoteModeInline },
                  ]}
                  onValueChange={(quoteMode) => patchSettings({ quoteMode })}
                />
                <SettingsSelect<DropMode>
                  label={strings.settingsDropModeLabel}
                  hint={strings.settingsDropModeHint}
                  value={values.dropMode}
                  options={[
                    { value: "attachment", label: strings.settingsDropModeAttachment },
                    { value: "path", label: strings.settingsDropModePath },
                  ]}
                  onValueChange={(dropMode) => patchSettings({ dropMode })}
                />
                <SettingsSelect<PathInsertFormat>
                  label={strings.settingsPathFormatLabel}
                  hint={strings.settingsPathFormatHint}
                  value={values.pathInsertFormat}
                  disabled={values.dropMode !== "path"}
                  options={[
                    { value: "plain", label: strings.settingsPathFormatPlain },
                    { value: "backticks", label: strings.settingsPathFormatBackticks },
                    { value: "at", label: strings.settingsPathFormatAt },
                  ]}
                  onValueChange={(pathInsertFormat) => patchSettings({ pathInsertFormat })}
                />
                <SettingsSelect<ClickAction>
                  label={strings.settingsClickActionLabel}
                  hint={strings.settingsClickActionHint}
                  value={values.clickAction}
                  options={[
                    { value: "preview", label: strings.settingsClickPreview },
                    { value: "reveal", label: strings.settingsClickReveal },
                    { value: "external", label: strings.settingsClickExternal },
                  ]}
                  onValueChange={(clickAction) => patchSettings({ clickAction })}
                />
                <SettingsSelect<PanelLocationPref>
                  label={strings.settingsPanelLocationLabel}
                  hint={strings.settingsPanelLocationHint}
                  value={values.panelLocation}
                  options={[
                    { value: "explorer", label: strings.settingsPanelExplorer },
                    { value: "workspace", label: strings.settingsPanelWorkspace },
                  ]}
                  onValueChange={(panelLocation) => patchSettings({ panelLocation })}
                />
              </SettingsCard>
            </SettingsSection>

            <SettingsSection title={strings.settingsSectionAppearance}>
              <SettingsCard>
                <SettingsSwitch
                  label={strings.settingsBeautifyLabel}
                  hint={strings.settingsBeautifyHint}
                  value={values.beautifyFileChips}
                  onValueChange={(beautifyFileChips) => patchSettings({ beautifyFileChips })}
                />
                <SettingsSelect<FileChipStyle>
                  label={strings.settingsChipStyleLabel}
                  hint={strings.settingsChipStyleHint}
                  value={values.fileChipStyle}
                  disabled={!values.beautifyFileChips}
                  options={[
                    { value: "quiet", label: strings.settingsChipStyleQuiet },
                    { value: "pill", label: strings.settingsChipStylePill },
                  ]}
                  onValueChange={(fileChipStyle) => patchSettings({ fileChipStyle })}
                />
                <SettingsSwitch
                  label={strings.settingsInlinePathsLabel}
                  hint={strings.settingsInlinePathsHint}
                  value={values.detectInlineCodePaths}
                  onValueChange={(detectInlineCodePaths) =>
                    patchSettings({ detectInlineCodePaths })
                  }
                />
                <SettingsSwitch
                  label={strings.settingsExternalDropLabel}
                  hint={strings.settingsExternalDropHint}
                  value={values.externalFinderDrop}
                  onValueChange={(externalFinderDrop) => patchSettings({ externalFinderDrop })}
                />
              </SettingsCard>
            </SettingsSection>

            <SettingsSection title={strings.settingsSectionGeneral}>
              <SettingsCard>
                <SettingsSwitch
                  label={strings.settingsHideExplorerFilesLabel}
                  hint={strings.settingsHideExplorerFilesHint}
                  value={values.hideExplorerFilesTab}
                  onValueChange={(hideExplorerFilesTab) =>
                    patchSettings({ hideExplorerFilesTab })
                  }
                />
                <SettingsSwitch
                  label={strings.settingsHideExplorerChangesLabel}
                  hint={strings.settingsHideExplorerChangesHint}
                  value={values.hideExplorerChangesTab}
                  onValueChange={(hideExplorerChangesTab) =>
                    patchSettings({ hideExplorerChangesTab })
                  }
                />
                <SettingsSwitch
                  label={strings.settingsHeaderBtnLabel}
                  hint={strings.settingsHeaderBtnHint}
                  value={values.showHeaderButton}
                  onValueChange={(showHeaderButton) => patchSettings({ showHeaderButton })}
                />
                <SettingsSelect<LanguagePref>
                  label={strings.settingsLanguageLabel}
                  hint={strings.settingsLanguageHint}
                  value={values.language}
                  options={[
                    { value: "auto", label: strings.settingsLangAuto },
                    { value: "zh-CN", label: strings.settingsLangZh },
                    { value: "en", label: strings.settingsLangEn },
                  ]}
                  onValueChange={(language) => patchSettings({ language })}
                />
                <SettingsAction
                  label={strings.settingsResetLabel}
                  hint={strings.settingsResetHint}
                  actionLabel={strings.settingsResetAction}
                  onPress={requestReset}
                />
              </SettingsCard>
            </SettingsSection>
          </>
        ) : null}

        {activeTab === "inline-copy" ? (
          <>
            <SettingsSection title={strings.iccSectionTitle} info={strings.iccSectionInfo}>
              <SettingsCard>
                <SettingsSwitch
                  label={strings.iccEnabledLabel}
                  hint={strings.iccEnabledHint}
                  value={values.inlineCopyEnabled}
                  disabled={!isWeb}
                  onValueChange={(inlineCopyEnabled) => patchSettings({ inlineCopyEnabled })}
                />
                <SettingsSelect<InlineCopyScope>
                  label={strings.iccScopeLabel}
                  hint={strings.iccScopeHint}
                  value={values.inlineCopyScope}
                  options={[
                    { value: "all", label: strings.iccScopeAll },
                    { value: "recognized-only", label: strings.iccScopeRecognized },
                  ]}
                  disabled={!isWeb || !values.inlineCopyEnabled}
                  onValueChange={(inlineCopyScope) => patchSettings({ inlineCopyScope })}
                />
                <SettingsSwitch
                  label={strings.iccPreservePathsLabel}
                  hint={strings.iccPreservePathsHint}
                  value={values.inlineCopyPreserveLocalPaths}
                  disabled={!isWeb || !values.inlineCopyEnabled}
                  onValueChange={(inlineCopyPreserveLocalPaths) =>
                    patchSettings({ inlineCopyPreserveLocalPaths })
                  }
                />
                <SettingsSwitch
                  label={strings.iccToastLabel}
                  hint={strings.iccToastHint}
                  value={values.inlineCopyShowToast}
                  disabled={!isWeb || !values.inlineCopyEnabled}
                  onValueChange={(inlineCopyShowToast) => patchSettings({ inlineCopyShowToast })}
                />
              </SettingsCard>
            </SettingsSection>
            {!isWeb ? (
              <Text style={{ color: theme.colors.foregroundMuted, fontSize: 13 }}>
                {strings.iccDesktopOnlyNote}
              </Text>
            ) : null}
          </>
        ) : null}

        {activeTab === "title-style" ? (
          <TitleStyleTab theme={theme} layout={layout} strings={strings} isZh={isZh} />
        ) : null}
      </ScrollView>
    );
  };
}
