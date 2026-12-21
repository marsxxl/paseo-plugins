import { settingsRpc } from "@getpaseo/plugin";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  useRpc,
  useSettings,
  type PluginSurfaceProps,
  type SettingsState,
} from "@getpaseo/plugin/client";
import {
  Icon,
  SettingsAction,
  SettingsCard,
  SettingsInput,
  SettingsRow,
  SettingsSection,
  SettingsSwitch,
  TextInput,
  type SettingsInputHandle,
} from "@getpaseo/plugin/client/ui";
import { Platform, Pressable, Text, View } from "react-native";
import {
  listTitleModelsRpc,
  titleStyleSettings,
  type TitleStyleSettings,
} from "../shared/contracts";
import {
  BUILTIN_PRESETS,
  TITLE_DETAILS,
  resolvePresetPrompt,
  type StylePresetId,
  type TitleDetailId,
} from "../shared/title-presets";
import type { DockStrings } from "./i18n";
import { getOpticalCardStyle } from "./optical-ui";

type ReadyOrLoadingSettings = Extract<
  SettingsState<typeof titleStyleSettings.schema>,
  { status: "ready" | "loading" }
>;

const AUTOSAVE_DELAY_MS = 500;
const TITLE_STYLE_SETTINGS_RPC = settingsRpc(titleStyleSettings.id);

function isDraftDirty(draft: TitleStyleSettings, saved: TitleStyleSettings): boolean {
  return (
    draft.enabled !== saved.enabled ||
    draft.preset !== saved.preset ||
    draft.detail !== saved.detail ||
    draft.customInstructions.trim() !== saved.customInstructions.trim() ||
    draft.model.trim() !== saved.model.trim()
  );
}

function serializeDraft(draft: TitleStyleSettings): string {
  return JSON.stringify({
    enabled: draft.enabled,
    preset: draft.preset,
    detail: draft.detail,
    customInstructions: draft.customInstructions.trim(),
    model: draft.model.trim(),
  });
}

function DetailSegment({
  active,
  label,
  range,
  disabled,
  theme,
  onSelect,
}: {
  active: boolean;
  label: string;
  range: string;
  disabled: boolean;
  theme: PluginSurfaceProps["theme"];
  onSelect: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: active, disabled }}
      accessibilityLabel={`${label} ${range}`}
      disabled={disabled}
      onPress={onSelect}
      style={[
        getOpticalCardStyle(theme, { radius: 10, active }),
        {
          flex: 1,
          minWidth: 92,
          paddingVertical: 8.5,
          paddingHorizontal: 10,
          alignItems: "center",
          gap: 2,
          opacity: disabled ? 0.6 : 1,
        },
      ]}
    >
      <Text
        style={{
          color: active ? theme.colors.accent : theme.colors.foreground,
          fontSize: 13,
          fontWeight: active ? "600" : "500",
        }}
      >
        {label}
      </Text>
      <Text
        style={{
          color: theme.colors.foregroundMuted,
          fontSize: 11,
        }}
      >
        {range}
      </Text>
    </Pressable>
  );
}

function PresetCard({
  active,
  title,
  summary,
  examples,
  activeBadge,
  compact,
  disabled,
  theme,
  onSelect,
}: {
  active: boolean;
  title: string;
  summary: string;
  examples?: readonly string[];
  activeBadge: string;
  compact: boolean;
  disabled: boolean;
  theme: PluginSurfaceProps["theme"];
  onSelect: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: active, disabled }}
      accessibilityLabel={title}
      disabled={disabled}
      onPress={onSelect}
      style={[
        getOpticalCardStyle(theme, { radius: 11.5, active }),
        {
          padding: compact ? 10.5 : 13,
          gap: 6,
          opacity: disabled ? 0.6 : 1,
        },
      ]}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        <Text
          style={{
            color: theme.colors.foreground,
            fontSize: 14,
            fontWeight: active ? "600" : "500",
            flexShrink: 1,
          }}
        >
          {title}
        </Text>
        {active ? (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
              backgroundColor: theme.colors.accent,
              paddingHorizontal: 8,
              paddingVertical: 2,
              borderRadius: 999,
            }}
          >
            <Icon name="Check" size={12} color={theme.colors.accentForeground} />
            <Text
              style={{
                color: theme.colors.accentForeground,
                fontSize: 11,
                fontWeight: "600",
              }}
            >
              {activeBadge}
            </Text>
          </View>
        ) : null}
      </View>

      <Text
        style={{
          color: theme.colors.foregroundMuted,
          fontSize: 12,
          lineHeight: 17,
        }}
      >
        {summary}
      </Text>

      {examples && examples.length > 0 ? (
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            gap: 6,
            marginTop: 2,
          }}
        >
          {examples.map((example) => (
            <View
              key={example}
              style={{
                backgroundColor: theme.colors.surface0,
                borderWidth: 1,
                borderColor: theme.colors.border,
                borderRadius: 6,
                paddingHorizontal: 8,
                paddingVertical: 3,
              }}
            >
              <Text
                style={{
                  color: theme.colors.foreground,
                  fontSize: 12,
                }}
              >
                {example}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </Pressable>
  );
}

function TitleStyleEditor({
  settings,
  theme,
  layout,
  strings,
  isZh,
}: {
  settings: ReadyOrLoadingSettings;
  theme: PluginSurfaceProps["theme"];
  layout: PluginSurfaceProps["layout"];
  strings: DockStrings;
  isZh: boolean;
}) {
  const [draft, setDraft] = useState<TitleStyleSettings>(() =>
    settings.status === "ready" ? settings.values : titleStyleSettings.schema.parse({}),
  );
  const draftRef = useRef<TitleStyleSettings>(draft);
  draftRef.current = draft;

  const readSettingsRpc = useRpc(TITLE_STYLE_SETTINGS_RPC.read);
  const writeSettingsRpc = useRpc(TITLE_STYLE_SETTINGS_RPC.write);
  const resetSettingsRpc = useRpc(TITLE_STYLE_SETTINGS_RPC.reset);
  const listTitleModels = useRpc(listTitleModelsRpc);
  const [modelGroups, setModelGroups] = useState<
    ReadonlyArray<{
      readonly provider: string;
      readonly providerLabel: string;
      readonly groupLabel: string;
      readonly models: ReadonlyArray<{
        readonly id: string;
        readonly label: string;
        readonly value: string;
      }>;
    }>
  >([]);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const rpcRef = useRef({ readSettingsRpc, writeSettingsRpc, resetSettingsRpc });
  rpcRef.current = { readSettingsRpc, writeSettingsRpc, resetSettingsRpc };
  const autosaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingSaveRef = useRef<TitleStyleSettings | null>(null);
  const pendingResetRef = useRef(false);
  const inFlightRef = useRef(false);
  const localDirtyRef = useRef(false);
  const lastRevisionRef = useRef<string | null>(null);
  const lastFailedDraftKeyRef = useRef<string | null>(null);
  const mountedRef = useRef(true);
  const modelInputRef = useRef<SettingsInputHandle | null>(null);
  const [saveQueueTick, setSaveQueueTick] = useState(0);
  const [resetCounter, setResetCounter] = useState(0);

  const flushWriteViaRpc = async (valuesToSave: TitleStyleSettings): Promise<void> => {
    try {
      const normalized = {
        ...valuesToSave,
        customInstructions: valuesToSave.customInstructions.trim(),
        model: valuesToSave.model.trim(),
      };
      const { readSettingsRpc: readRpc, writeSettingsRpc: writeRpc } = rpcRef.current;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const current = await readRpc({});
        if (current.status !== "ready") return;
        const res = await writeRpc({ revision: current.revision, values: normalized });
        if (res.status !== "conflict") return;
      }
    } catch (err) {
      console.warn("[file-dock:title] failed flushing pending title-style settings on unmount:", err);
    }
  };

  const flushResetViaRpc = async (): Promise<void> => {
    try {
      const { readSettingsRpc: readRpc, resetSettingsRpc: resetRpc } = rpcRef.current;
      const current = await readRpc({});
      if (current.status !== "ready" && current.status !== "invalid") return;
      await resetRpc({ revision: current.revision });
    } catch (err) {
      console.warn("[file-dock:title] failed flushing pending title-style reset on unmount:", err);
    }
  };

  const flushPendingAfterUnmount = () => {
    if (pendingResetRef.current) {
      pendingResetRef.current = false;
      pendingSaveRef.current = null;
      void flushResetViaRpc();
      return;
    }
    if (pendingSaveRef.current) {
      const queued = pendingSaveRef.current;
      pendingSaveRef.current = null;
      void flushWriteViaRpc(queued);
    }
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (autosaveTimerRef.current !== null) {
        clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
      const latest = settingsRef.current;
      if (pendingResetRef.current) {
        if (inFlightRef.current) return;
        pendingResetRef.current = false;
        pendingSaveRef.current = null;
        if (!latest.saving) {
          void latest
            .reset()
            .then((ok) => (ok ? undefined : flushResetViaRpc()))
            .catch((err) => {
              console.warn("[file-dock:title] title-style reset on unmount failed:", err);
            });
        } else {
          void flushResetViaRpc();
        }
        return;
      }

      let pending = pendingSaveRef.current;
      if (
        !pending &&
        localDirtyRef.current &&
        latest.status === "ready" &&
        isDraftDirty(draftRef.current, latest.values) &&
        serializeDraft(draftRef.current) !== lastFailedDraftKeyRef.current
      ) {
        pending = draftRef.current;
      }
      if (!pending) return;

      if (inFlightRef.current) {
        // Keep payload queued so the in-flight save's finally handler flushes with the new revision.
        pendingSaveRef.current = pending;
        return;
      }

      pendingSaveRef.current = null;
      if (latest.status === "ready" && !latest.saving) {
        void latest
          .save(pending, latest.revision)
          .then((ok) => (ok ? undefined : flushWriteViaRpc(pending)))
          .catch((err) => {
            console.warn("[file-dock:title] title-style save on unmount failed:", err);
          });
      } else {
        void flushWriteViaRpc(pending);
      }
    };
  }, []);

  const settingsRevision = settings.status === "ready" ? settings.revision : null;
  const settingsValues = settings.status === "ready" ? settings.values : null;

  // Sync external revision updates into draft without clobbering active unsaved typing.
  useEffect(() => {
    if (!settingsValues || settingsRevision === null) return;
    if (settingsRevision === lastRevisionRef.current) return;
    lastRevisionRef.current = settingsRevision;
    if (!pendingSaveRef.current && !pendingResetRef.current && !inFlightRef.current && !localDirtyRef.current) {
      draftRef.current = settingsValues;
      setDraft(settingsValues);
      if (modelInputRef.current && modelInputRef.current.getText() !== settingsValues.model) {
        modelInputRef.current.replaceText(settingsValues.model);
      }
    }
  }, [settingsRevision, settingsValues]);

  const enqueueImmediate = useCallback(
    (updater: (current: TitleStyleSettings) => TitleStyleSettings) => {
      pendingResetRef.current = false;
      const next = updater(draftRef.current);
      draftRef.current = next;
      setDraft(next);
      localDirtyRef.current = true;
      lastFailedDraftKeyRef.current = null;
      pendingSaveRef.current = next;
      setSaveQueueTick((n) => n + 1);
    },
    [],
  );

  const handleToggleEnabled = useCallback(
    (enabled: boolean) => {
      enqueueImmediate((current) => ({ ...current, enabled }));
    },
    [enqueueImmediate],
  );

  const handleSelectDetail = useCallback(
    (detail: TitleDetailId) => {
      enqueueImmediate((current) => ({ ...current, detail }));
    },
    [enqueueImmediate],
  );

  const handleSelectPreset = useCallback(
    (preset: StylePresetId) => {
      enqueueImmediate((current) => {
        const nextCustom =
          preset === "custom"
            ? current.customInstructions.trim() ||
              resolvePresetPrompt(current.preset, current.detail, current.customInstructions)
            : current.customInstructions;
        return {
          ...current,
          preset,
          customInstructions: nextCustom,
        };
      });
    },
    [enqueueImmediate],
  );

  const handleChangePromptText = useCallback((text: string) => {
    pendingResetRef.current = false;
    const next: TitleStyleSettings = {
      ...draftRef.current,
      preset: "custom",
      customInstructions: text,
    };
    draftRef.current = next;
    setDraft(next);
    localDirtyRef.current = true;
    lastFailedDraftKeyRef.current = null;
  }, []);

  const handleChangeModel = useCallback((model: string) => {
    pendingResetRef.current = false;
    const next: TitleStyleSettings = {
      ...draftRef.current,
      model,
    };
    draftRef.current = next;
    setDraft(next);
    localDirtyRef.current = true;
    lastFailedDraftKeyRef.current = null;
  }, []);

  useEffect(() => {
    let alive = true;
    void listTitleModels({})
      .then((res) => {
        if (alive && Array.isArray(res.groups)) {
          setModelGroups(res.groups);
        }
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [listTitleModels]);

  const handleSelectQuickModel = useCallback(
    (modelValue: string) => {
      enqueueImmediate((current) => ({ ...current, model: modelValue }));
      modelInputRef.current?.replaceText(modelValue);
    },
    [enqueueImmediate],
  );

  const textDirty = settings.status === "ready" && isDraftDirty(draft, settings.values);

  // Debounced autosave for text edits (never permanently locked out by an earlier saveError).
  useEffect(() => {
    if (
      settings.status !== "ready" ||
      !textDirty ||
      settings.saving ||
      inFlightRef.current ||
      pendingSaveRef.current ||
      pendingResetRef.current
    ) {
      return;
    }
    const draftKey = serializeDraft(draft);
    if (lastFailedDraftKeyRef.current === draftKey) {
      return;
    }
    const timer = setTimeout(() => {
      autosaveTimerRef.current = null;
      if (!mountedRef.current || pendingResetRef.current) return;
      pendingSaveRef.current = draftRef.current;
      setSaveQueueTick((n) => n + 1);
    }, AUTOSAVE_DELAY_MS);
    autosaveTimerRef.current = timer;
    return () => {
      clearTimeout(timer);
      if (autosaveTimerRef.current === timer) {
        autosaveTimerRef.current = null;
      }
    };
  }, [draft, settings.status, settings.saving, settingsRevision, textDirty]);

  // Single serialized flush queue: always waits for fresh settings.revision and !settings.saving.
  useEffect(() => {
    if (settings.status !== "ready" || settings.saving || inFlightRef.current) {
      return;
    }
    if (pendingResetRef.current) {
      pendingResetRef.current = false;
      pendingSaveRef.current = null;
      localDirtyRef.current = false;
      lastFailedDraftKeyRef.current = null;
      inFlightRef.current = true;
      void settings
        .reset()
        .then((ok) => {
          if (ok && mountedRef.current) {
            const defaults = titleStyleSettings.schema.parse({});
            draftRef.current = defaults;
            setDraft(defaults);
            modelInputRef.current?.replaceText(defaults.model);
            setResetCounter((c) => c + 1);
          }
        })
        .finally(() => {
          inFlightRef.current = false;
          if (!mountedRef.current) {
            flushPendingAfterUnmount();
          } else if (pendingSaveRef.current || pendingResetRef.current) {
            setSaveQueueTick((n) => n + 1);
          }
        });
      return;
    }
    if (!pendingSaveRef.current) {
      return;
    }
    const next = pendingSaveRef.current;
    pendingSaveRef.current = null;
    inFlightRef.current = true;
    const attemptedKey = serializeDraft(next);
    const revision = settings.revision;
    void settings
      .save(next, revision)
      .then(async (ok) => {
        if (!ok) {
          lastFailedDraftKeyRef.current = attemptedKey;
          if (mountedRef.current) {
            await settings.reload();
          }
        } else if (serializeDraft(draftRef.current) === attemptedKey) {
          localDirtyRef.current = false;
          lastFailedDraftKeyRef.current = null;
        }
      })
      .finally(() => {
        inFlightRef.current = false;
        if (!mountedRef.current) {
          flushPendingAfterUnmount();
        } else if (pendingSaveRef.current || pendingResetRef.current) {
          setSaveQueueTick((n) => n + 1);
        }
      });
  }, [settings.status, settings.saving, settingsRevision, saveQueueTick]);

  const loading = settings.status === "loading";
  const displayedPrompt = resolvePresetPrompt(draft.preset, draft.detail, draft.customInstructions);
  const webTsIgnoreProps: Record<string, unknown> =
    Platform.OS === "web" ? { dataSet: { tsIgnore: "1" } } : {};

  return (
    <View {...webTsIgnoreProps} style={{ gap: layout.compact ? 16 : 18 }}>
      <SettingsSection title={strings.tsGeneralSection}>
        <SettingsCard>
          <SettingsSwitch
            label={strings.tsEnabledLabel}
            hint={strings.tsEnabledHint}
            value={loading ? true : draft.enabled}
            onValueChange={handleToggleEnabled}
            disabled={loading}
          />
          <SettingsRow label={strings.tsDetailLabel} hint={strings.tsDetailHint}>
            <View
              testID="theme-studio-preserve"
              style={{
                flexDirection: "row",
                flexWrap: layout.compact ? "wrap" : "nowrap",
                gap: 8,
                marginTop: 4,
              }}
            >
              {TITLE_DETAILS.map((item) => (
                <DetailSegment
                  key={item.id}
                  active={!loading && draft.detail === item.id}
                  label={isZh ? item.labelZh : item.labelEn}
                  range={isZh ? item.rangeZh : item.rangeEn}
                  disabled={loading}
                  theme={theme}
                  onSelect={() => handleSelectDetail(item.id)}
                />
              ))}
            </View>
          </SettingsRow>
        </SettingsCard>
      </SettingsSection>

      <SettingsSection title={strings.tsPresetSection}>
        <SettingsCard>
          <SettingsRow label={strings.tsPresetSection} hint={strings.tsPresetHint}>
            <View testID="theme-studio-preserve" style={{ gap: 8, marginTop: 4 }}>
              {BUILTIN_PRESETS.map((preset) => (
                <PresetCard
                  key={preset.id}
                  active={!loading && draft.preset === preset.id}
                  title={isZh ? preset.nameZh : preset.nameEn}
                  summary={isZh ? preset.summaryZh : preset.summaryEn}
                  examples={preset.examplesByDetail[draft.detail]}
                  activeBadge={strings.tsActiveBadge}
                  compact={layout.compact}
                  disabled={loading}
                  theme={theme}
                  onSelect={() => handleSelectPreset(preset.id)}
                />
              ))}
              <PresetCard
                active={!loading && draft.preset === "custom"}
                title={strings.tsCustomName}
                summary={strings.tsCustomSummary}
                activeBadge={strings.tsActiveBadge}
                compact={layout.compact}
                disabled={loading}
                theme={theme}
                onSelect={() => handleSelectPreset("custom")}
              />
            </View>
          </SettingsRow>
        </SettingsCard>
      </SettingsSection>

      <SettingsSection title={strings.tsPromptSection}>
        <SettingsCard>
          <SettingsRow
            label={strings.tsPromptLabel}
            hint={draft.preset === "custom" ? strings.tsPromptCustomHint : strings.tsPromptPresetHint}
          >
            <TextInput
              multiline
              value={
                loading
                  ? ""
                  : draft.preset === "custom"
                    ? draft.customInstructions
                    : displayedPrompt
              }
              placeholder={loading ? strings.tsLoading : undefined}
              placeholderTextColor={theme.colors.foregroundMuted}
              accessibilityLabel={strings.tsPromptLabel}
              onChangeText={handleChangePromptText}
              editable={!loading}
              style={{
                color: theme.colors.foreground,
                backgroundColor: theme.colors.surface1,
                borderColor: theme.colors.border,
                borderWidth: 1,
                borderRadius: 8,
                padding: 10,
                minHeight: 110,
                fontSize: 13,
                lineHeight: 19,
                textAlignVertical: "top",
              }}
            />
          </SettingsRow>
          <SettingsInput
            key={resetCounter}
            ref={modelInputRef}
            label={strings.tsModelLabel}
            hint={strings.tsModelHint}
            placeholder={loading ? strings.tsLoading : strings.tsModelPlaceholder}
            initialValue={loading ? undefined : draft.model}
            onChangeText={handleChangeModel}
            disabled={loading}
          />
          {modelGroups.length > 0 ? (
            <SettingsRow label={strings.tsQuickModelsLabel} hint={strings.tsQuickModelsHint}>
              <View style={{ gap: 8, marginTop: 4 }}>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                  <Pressable
                    disabled={loading}
                    onPress={() => handleSelectQuickModel("")}
                    style={{
                      paddingHorizontal: 9,
                      paddingVertical: 4,
                      borderRadius: 999,
                      borderWidth: 1,
                      borderColor:
                        draft.model.trim() === "" ? theme.colors.accent : theme.colors.border,
                      backgroundColor:
                        draft.model.trim() === "" ? theme.colors.surface2 : theme.colors.surface1,
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 11.5,
                        fontWeight: draft.model.trim() === "" ? "600" : "500",
                        color:
                          draft.model.trim() === ""
                            ? theme.colors.accent
                            : theme.colors.foreground,
                      }}
                    >
                      {strings.tsQuickModelsAuto}
                    </Text>
                  </Pressable>
                </View>
                {modelGroups.map((group) => (
                  <View key={`${group.provider}:${group.groupLabel}`} style={{ gap: 4 }}>
                    <Text
                      style={{
                        fontSize: 11,
                        fontWeight: "600",
                        color: theme.colors.foregroundMuted,
                      }}
                    >
                      {group.groupLabel}
                    </Text>
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                      {group.models.slice(0, 12).map((item) => {
                        const selected = draft.model.trim() === item.value;
                        return (
                          <Pressable
                            key={item.value}
                            disabled={loading}
                            onPress={() => handleSelectQuickModel(item.value)}
                            style={{
                              paddingHorizontal: 9,
                              paddingVertical: 4,
                              borderRadius: 999,
                              borderWidth: 1,
                              borderColor: selected ? theme.colors.accent : theme.colors.border,
                              backgroundColor: selected
                                ? theme.colors.surface2
                                : theme.colors.surface1,
                            }}
                          >
                            <Text
                              style={{
                                fontSize: 11.5,
                                fontWeight: selected ? "600" : "400",
                                color: selected ? theme.colors.accent : theme.colors.foreground,
                              }}
                            >
                              {item.label}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                ))}
              </View>
            </SettingsRow>
          ) : null}
          <SettingsRow label={strings.tsRetitleTipLabel} hint={strings.tsRetitleTipHint} />
          {settings.saveError ? (
            <SettingsRow label={strings.tabTitleStyle} error={strings.tsSaveFailed} />
          ) : null}
          <SettingsAction
            label={strings.tsResetLabel}
            hint={strings.tsResetHint}
            actionLabel={strings.tsResetAction}
            disabled={loading}
            onPress={() => {
              pendingSaveRef.current = null;
              localDirtyRef.current = false;
              lastFailedDraftKeyRef.current = null;
              pendingResetRef.current = true;
              setSaveQueueTick((n) => n + 1);
            }}
          />
        </SettingsCard>
      </SettingsSection>
    </View>
  );
}

export function TitleStyleTab({
  theme,
  layout,
  strings,
  isZh,
}: {
  theme: PluginSurfaceProps["theme"];
  layout: PluginSurfaceProps["layout"];
  strings: DockStrings;
  isZh: boolean;
}) {
  const settings = useSettings(titleStyleSettings);

  if (settings.status === "ready" || settings.status === "loading") {
    return (
      <TitleStyleEditor
        key={settings.status}
        settings={settings}
        theme={theme}
        layout={layout}
        strings={strings}
        isZh={isZh}
      />
    );
  }

  const webTsIgnoreProps: Record<string, unknown> =
    Platform.OS === "web" ? { dataSet: { tsIgnore: "1" } } : {};

  return (
    <View {...webTsIgnoreProps}>
      <SettingsSection title={strings.tsPromptSection}>
        <SettingsCard>
          <SettingsAction
            label={strings.tabTitleStyle}
            actionLabel={strings.tsRetry}
            error={strings.tsLoadFailed}
            onPress={() => {
              void settings.reload();
            }}
          />
        </SettingsCard>
      </SettingsSection>
    </View>
  );
}
