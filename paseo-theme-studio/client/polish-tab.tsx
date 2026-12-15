import type { PluginTheme } from "@getpaseo/plugin";
import {
  Icon,
  SettingsCard,
  SettingsSection,
  SettingsSelect,
  SettingsSwitch,
  TextInput,
} from "@getpaseo/plugin/client/ui";
import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import {
  MAX_CUSTOM_CSS_LENGTH,
  type LanguagePref,
  type MarkdownVariant,
  type PolishOptions,
  type SidebarPlacement,
  type ThemeStudioSettings,
  type WindowStyle,
} from "../shared/contracts";
import type { StudioStrings } from "./i18n";
import { getOpticalCardStyle, webStyle } from "./optical-ui";
import { withAlpha } from "../shared/color-math";
import {
  canControlHostAppearance,
  DEFAULT_HOST_APPEARANCE,
  readHostAppearance,
  updateHostAppearance,
} from "./web";

interface PolishTabProps {
  hostTheme: PluginTheme;
  strings: StudioStrings;
  compact: boolean;
  settings: ThemeStudioSettings;
  onPatchSettings(updater: (prev: ThemeStudioSettings) => ThemeStudioSettings): Promise<void>;
  onBeforeReload?(): Promise<void>;
}

const UI_FONT_PRESETS = [
  { label: "System", value: "" },
  { label: "Inter", value: "Inter, -apple-system, BlinkMacSystemFont, sans-serif" },
  { label: "SF Pro / PingFang", value: "-apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif" },
];

const MONO_FONT_PRESETS = [
  { label: "System", value: "" },
  { label: "JetBrains Mono", value: "'JetBrains Mono', ui-monospace, monospace" },
  { label: "SF Mono", value: "'SF Mono', Menlo, monospace" },
  { label: "Maple Mono", value: "'Maple Mono NF CN', 'Maple Mono', ui-monospace, monospace" },
];

const SYNTAX_OPTIONS = [
  { label: "One (Default)", value: "one" },
  { label: "GitHub", value: "github" },
  { label: "Catppuccin", value: "catppuccin" },
  { label: "Dracula", value: "dracula" },
  { label: "Tokyo Night", value: "tokyo-night" },
  { label: "Nord", value: "nord" },
  { label: "Gruvbox", value: "gruvbox" },
  { label: "Solarized", value: "solarized" },
];

function SizeStepper({
  hostTheme,
  label,
  value,
  min,
  max,
  onChange,
}: {
  hostTheme: PluginTheme;
  label: string;
  value: number;
  min: number;
  max: number;
  onChange(v: number): void;
}) {
  const c = hostTheme.colors;
  return (
    <View style={{ gap: 5, width: 122 }}>
      <Text style={{ fontSize: 12, color: c.foregroundMuted }}>{label}</Text>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          height: 34,
          borderRadius: 7,
          borderWidth: 1,
          borderColor: c.border,
          backgroundColor: c.surface0,
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Decrease ${label}`}
          onPress={() => onChange(Math.max(min, value - 1))}
          style={{ width: 32, height: 32, alignItems: "center", justifyContent: "center" }}
        >
          <Text style={{ fontSize: 15, color: c.foregroundMuted }}>−</Text>
        </Pressable>
        <Text
          style={{
            flex: 1,
            textAlign: "center",
            fontSize: 12.5,
            fontWeight: "600",
            color: c.foreground,
            fontVariant: ["tabular-nums"],
          }}
        >
          {value}px
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Increase ${label}`}
          onPress={() => onChange(Math.min(max, value + 1))}
          style={{ width: 32, height: 32, alignItems: "center", justifyContent: "center" }}
        >
          <Text style={{ fontSize: 15, color: c.foregroundMuted }}>+</Text>
        </Pressable>
      </View>
    </View>
  );
}

export function PolishTab({
  hostTheme,
  strings,
  compact,
  settings,
  onPatchSettings,
  onBeforeReload,
}: PolishTabProps) {
  const c = hostTheme.colors;
  const hostAppearance = useMemo(
    () => readHostAppearance(),
    [c.surface0, c.surface1, c.foreground, c.accent],
  );
  const prevHostAppearanceRef = useRef(hostAppearance);

  const [uiFont, setUiFont] = useState(hostAppearance.uiFontFamily);
  const [monoFont, setMonoFont] = useState(hostAppearance.monoFontFamily);
  const [uiSize, setUiSize] = useState(hostAppearance.uiBaseFontSize);
  const [contentSize, setContentSize] = useState(hostAppearance.contentFontSize);
  const [codeSize, setCodeSize] = useState(hostAppearance.codeFontSize);
  const [syntaxTheme, setSyntaxTheme] = useState(hostAppearance.syntaxTheme);
  const [cssDraft, setCssDraft] = useState(settings.polish.customCss);

  useEffect(() => {
    const prev = prevHostAppearanceRef.current;
    if (
      prev.uiFontFamily !== hostAppearance.uiFontFamily ||
      prev.monoFontFamily !== hostAppearance.monoFontFamily ||
      prev.uiBaseFontSize !== hostAppearance.uiBaseFontSize ||
      prev.contentFontSize !== hostAppearance.contentFontSize ||
      prev.codeFontSize !== hostAppearance.codeFontSize ||
      prev.syntaxTheme !== hostAppearance.syntaxTheme
    ) {
      prevHostAppearanceRef.current = hostAppearance;
      setUiFont(hostAppearance.uiFontFamily);
      setMonoFont(hostAppearance.monoFontFamily);
      setUiSize(hostAppearance.uiBaseFontSize);
      setContentSize(hostAppearance.contentFontSize);
      setCodeSize(hostAppearance.codeFontSize);
      setSyntaxTheme(hostAppearance.syntaxTheme);
    }
  }, [hostAppearance]);

  useEffect(() => {
    setCssDraft(settings.polish.customCss);
  }, [settings.polish.customCss]);

  const updatePolish = (patch: Partial<PolishOptions>) => {
    void onPatchSettings((prev) => ({
      ...prev,
      polish: {
        ...prev.polish,
        ...patch,
      },
    }));
  };

  const applyTypography = () => {
    const nextPatch = {
      uiFontFamily: uiFont.trim(),
      monoFontFamily: monoFont.trim(),
      uiBaseFontSize: uiSize,
      contentFontSize: contentSize,
      codeFontSize: codeSize,
      syntaxTheme,
    };
    void Promise.resolve(onBeforeReload?.()).then(() => {
      updateHostAppearance(nextPatch, { reload: true });
    });
  };

  const resetTypography = () => {
    setUiFont("");
    setMonoFont("");
    setUiSize(DEFAULT_HOST_APPEARANCE.uiBaseFontSize);
    setContentSize(DEFAULT_HOST_APPEARANCE.contentFontSize);
    setCodeSize(DEFAULT_HOST_APPEARANCE.codeFontSize);
    setSyntaxTheme(DEFAULT_HOST_APPEARANCE.syntaxTheme);
    void Promise.resolve(onBeforeReload?.()).then(() => {
      updateHostAppearance(
        {
          uiFontFamily: "",
          monoFontFamily: "",
          uiBaseFontSize: DEFAULT_HOST_APPEARANCE.uiBaseFontSize,
          contentFontSize: DEFAULT_HOST_APPEARANCE.contentFontSize,
          codeFontSize: DEFAULT_HOST_APPEARANCE.codeFontSize,
          syntaxTheme: DEFAULT_HOST_APPEARANCE.syntaxTheme,
        },
        { reload: true },
      );
    });
  };

  const cssDirty = cssDraft !== settings.polish.customCss;
  const cssTooLong = cssDraft.length > MAX_CUSTOM_CSS_LENGTH;

  return (
    <View style={{ gap: 20 }}>
      {/* V5 Visual Window Style Schematic Selector */}
      <View testID="theme-studio-preserve" style={{ gap: 10 }}>
        <View style={{ gap: 2 }}>
          <Text style={{ fontSize: 14, fontWeight: "700", color: c.foreground }}>
            {strings.polishWindowStyleLabel}
          </Text>
          <Text style={{ fontSize: 12, color: c.foregroundMuted }}>
            {strings.polishWindowStyleHint}
          </Text>
        </View>
        <View style={{ flexDirection: compact ? "column" : "row", gap: 10 }}>
          {(
            [
              ["floating", strings.polishWindowFloating],
              ["flat", strings.polishWindowFlat],
              ["paseo", strings.polishWindowPaseo],
            ] as const
          ).map(([id, label]) => {
            const active = settings.polish.windowStyle === id;
            return (
              <Pressable
                key={id}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                disabled={!canControlHostAppearance}
                onPress={() => updatePolish({ windowStyle: id })}
                style={[
                  getOpticalCardStyle(hostTheme, { radius: 12, active }),
                  {
                    flex: 1,
                    padding: 11,
                    gap: 8,
                    opacity: canControlHostAppearance ? 1 : 0.55,
                  },
                  webStyle({ cursor: canControlHostAppearance ? "pointer" : "default" }),
                ]}
              >
                <View
                  style={{
                    height: 54,
                    borderRadius: 8,
                    backgroundColor: c.surface0,
                    borderWidth: 1,
                    borderColor: c.border,
                    padding: id === "floating" ? 6 : 0,
                    flexDirection: "row",
                    gap: id === "floating" ? 5 : 0,
                    overflow: "hidden",
                  }}
                >
                  <View
                    style={{
                      width: "28%",
                      backgroundColor: c.surface2,
                      borderRadius: id === "floating" ? 4.5 : 0,
                      borderRightWidth: id === "flat" ? 1 : 0,
                      borderRightColor: c.border,
                    }}
                  />
                  <View
                    style={[
                      {
                        flex: 1,
                        backgroundColor: c.surface1,
                        borderRadius: id === "floating" ? 5.5 : 0,
                        borderWidth: id === "floating" ? 1 : 0,
                        borderColor: active ? withAlpha(c.accent, 0.45) : c.border,
                      },
                      id === "floating"
                        ? webStyle({ boxShadow: "0 2px 6px rgba(15,23,42,0.08)" })
                        : undefined,
                    ]}
                  />
                </View>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                  <Text style={{ fontSize: 12.5, fontWeight: active ? "600" : "500", color: c.foreground }} numberOfLines={1}>
                    {label}
                  </Text>
                  {active ? (
                    <Icon name="Check" size={13} color={c.accent} />
                  ) : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* 1. UI Chrome & Surface Skin */}
      <SettingsSection title={strings.polishChromeTitle} info={strings.polishChromeHint}>
        <SettingsCard>
          <SettingsSwitch
            label={strings.polishSurfaceSkinLabel}
            hint={strings.polishSurfaceSkinHint}
            value={settings.polish.uiSurfaceSkin}
            disabled={!canControlHostAppearance}
            onValueChange={(uiSurfaceSkin) => updatePolish({ uiSurfaceSkin })}
          />
          <SettingsSwitch
            label={strings.polishEnhancedPickersLabel}
            hint={strings.polishEnhancedPickersHint}
            value={settings.polish.enhancedPickers}
            disabled={!canControlHostAppearance}
            onValueChange={(enhancedPickers) => updatePolish({ enhancedPickers })}
          />
          <SettingsSwitch
            label={strings.polishHideChevronsLabel}
            hint={strings.polishHideChevronsHint}
            value={settings.polish.hideChipChevrons}
            disabled={!canControlHostAppearance || !settings.polish.uiSurfaceSkin}
            onValueChange={(hideChipChevrons) => updatePolish({ hideChipChevrons })}
          />
          <SettingsSwitch
            label={strings.polishQuietHeaderLabel}
            hint={strings.polishQuietHeaderHint}
            value={settings.polish.quietHeaderButtons}
            disabled={!canControlHostAppearance}
            onValueChange={(quietHeaderButtons) => updatePolish({ quietHeaderButtons })}
          />
          <SettingsSwitch
            label={strings.polishHideHeaderGitLabel}
            hint={strings.polishHideHeaderGitHint}
            value={settings.polish.hideHeaderGitButton}
            disabled={!canControlHostAppearance}
            onValueChange={(hideHeaderGitButton) => updatePolish({ hideHeaderGitButton })}
          />
          <SettingsSwitch
            label={strings.polishMinimalFooterLabel}
            hint={strings.polishMinimalFooterHint}
            value={settings.polish.minimalSidebarFooter}
            disabled={!canControlHostAppearance}
            onValueChange={(minimalSidebarFooter) => updatePolish({ minimalSidebarFooter })}
          />
          <SettingsSwitch
            label={strings.polishHideSchedulesLabel}
            hint={strings.polishHideSchedulesHint}
            value={settings.polish.hideSchedulesNav}
            disabled={!canControlHostAppearance}
            onValueChange={(hideSchedulesNav) => updatePolish({ hideSchedulesNav })}
          />
          <SettingsSwitch
            label={strings.polishCenterFontLabel}
            hint={strings.polishCenterFontHint}
            value={settings.polish.centerControlFont}
            disabled={!canControlHostAppearance}
            onValueChange={(centerControlFont) => updatePolish({ centerControlFont })}
          />
          <SettingsSwitch
            label={strings.polishPointerFocusRingLabel}
            hint={strings.polishPointerFocusRingHint}
            value={settings.polish.pointerFocusRing}
            disabled={!canControlHostAppearance}
            onValueChange={(pointerFocusRing) => updatePolish({ pointerFocusRing })}
          />
          <SettingsSwitch
            label={strings.polishZhUiPatchLabel}
            hint={strings.polishZhUiPatchHint}
            value={settings.polish.zhUiPatch}
            disabled={!canControlHostAppearance}
            onValueChange={(zhUiPatch) => updatePolish({ zhUiPatch })}
          />
        </SettingsCard>
      </SettingsSection>

      {/* 2. Reading Contrast & CSS Polish */}
      <SettingsSection title={strings.polishEnhancementsTitle} info={strings.polishEnhancementsHint}>
        <SettingsCard>
          <SettingsSelect<MarkdownVariant>
            label={strings.polishMarkdownVariantLabel}
            hint={strings.polishMarkdownVariantHint}
            value={settings.polish.markdownVariant}
            disabled={!canControlHostAppearance}
            options={[
              { label: strings.polishMarkdownCalm, value: "calm" },
              { label: strings.polishMarkdownDocument, value: "document" },
              { label: strings.polishMarkdownCompact, value: "compact" },
              { label: strings.polishMarkdownTerminal, value: "terminal" },
              { label: strings.polishMarkdownPaseo, value: "paseo" },
            ]}
            onValueChange={(markdownVariant) => updatePolish({ markdownVariant })}
          />
          <SettingsSwitch
            label={strings.polishSyncExplorerLabel}
            hint={strings.polishSyncExplorerHint}
            value={settings.polish.syncExplorerSidebarBg}
            disabled={!canControlHostAppearance}
            onValueChange={(syncExplorerSidebarBg) => updatePolish({ syncExplorerSidebarBg })}
          />
          <SettingsSwitch
            label={strings.polishSubpixelLabel}
            hint={strings.polishSubpixelHint}
            value={settings.polish.subpixelAntialiased}
            disabled={!canControlHostAppearance}
            onValueChange={(subpixelAntialiased) => updatePolish({ subpixelAntialiased })}
          />
          <SettingsSwitch
            label={strings.polishBoldSidebarLabel}
            hint={strings.polishBoldSidebarHint}
            value={settings.polish.boldSidebarText}
            disabled={!canControlHostAppearance}
            onValueChange={(boldSidebarText) => updatePolish({ boldSidebarText })}
          />
          <SettingsSwitch
            label={strings.polishStrongLightInkLabel}
            hint={strings.polishStrongLightInkHint}
            value={settings.polish.strongLightInk}
            disabled={!canControlHostAppearance}
            onValueChange={(strongLightInk) => updatePolish({ strongLightInk })}
          />
          <SettingsSwitch
            label={strings.polishCrispChatLabel}
            hint={strings.polishCrispChatHint}
            value={settings.polish.crispChatText}
            disabled={!canControlHostAppearance}
            onValueChange={(crispChatText) => updatePolish({ crispChatText })}
          />
        </SettingsCard>
      </SettingsSection>

      {/* 3. Paseo Native Typography */}
      {canControlHostAppearance ? (
        <View testID="theme-studio-preserve" style={{ gap: 10 }}>
          <View style={{ gap: 2 }}>
            <Text style={{ fontSize: 14, fontWeight: "700", color: c.foreground }}>
              {strings.polishTypographyTitle}
            </Text>
            <Text style={{ fontSize: 12, color: c.foregroundMuted }}>
              {strings.polishTypographyHint}
            </Text>
          </View>

          <View
            style={[
              getOpticalCardStyle(hostTheme, { radius: 12 }),
              {
                padding: 14,
                gap: 14,
              },
            ]}
          >
            {/* UI Font */}
            <View style={{ flexDirection: compact ? "column" : "row", gap: 12 }}>
              <View style={{ flex: 1, gap: 6 }}>
                <Text style={{ fontSize: 12, color: c.foregroundMuted }}>{strings.polishUiFont}</Text>
                <TextInput
                  accessibilityLabel={strings.polishUiFont}
                  value={uiFont}
                  onChangeText={setUiFont}
                  placeholder={strings.polishSystemDefault}
                  placeholderTextColor={c.foregroundMuted}
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={{
                    height: 34,
                    borderRadius: 7,
                    borderWidth: 1,
                    borderColor: c.border,
                    backgroundColor: c.surface0,
                    color: c.foreground,
                    fontSize: 12.5,
                    paddingHorizontal: 10,
                  }}
                />
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                  {UI_FONT_PRESETS.map((p) => (
                    <Pressable
                      key={p.label}
                      accessibilityRole="button"
                      onPress={() => setUiFont(p.value)}
                      style={{
                        paddingHorizontal: 8,
                        paddingVertical: 3,
                        borderRadius: 6,
                        backgroundColor: c.surface2,
                        borderWidth: 1,
                        borderColor: uiFont === p.value ? c.accent : c.border,
                      }}
                    >
                      <Text style={{ fontSize: 11, color: c.foreground }}>{p.label}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
                <SizeStepper
                  hostTheme={hostTheme}
                  label={strings.polishUiSize}
                  value={uiSize}
                  min={12}
                  max={18}
                  onChange={setUiSize}
                />
                <SizeStepper
                  hostTheme={hostTheme}
                  label={strings.polishContentSize}
                  value={contentSize}
                  min={11}
                  max={24}
                  onChange={setContentSize}
                />
              </View>
            </View>

            <View style={{ height: 1, backgroundColor: c.border }} />

            {/* Mono Font */}
            <View style={{ flexDirection: compact ? "column" : "row", gap: 12 }}>
              <View style={{ flex: 1, gap: 6 }}>
                <Text style={{ fontSize: 12, color: c.foregroundMuted }}>
                  {strings.polishMonoFont}
                </Text>
                <TextInput
                  accessibilityLabel={strings.polishMonoFont}
                  value={monoFont}
                  onChangeText={setMonoFont}
                  placeholder={strings.polishSystemDefault}
                  placeholderTextColor={c.foregroundMuted}
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={{
                    height: 34,
                    borderRadius: 7,
                    borderWidth: 1,
                    borderColor: c.border,
                    backgroundColor: c.surface0,
                    color: c.foreground,
                    fontFamily: "monospace",
                    fontSize: 12,
                    paddingHorizontal: 10,
                  }}
                />
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                  {MONO_FONT_PRESETS.map((p) => (
                    <Pressable
                      key={p.label}
                      accessibilityRole="button"
                      onPress={() => setMonoFont(p.value)}
                      style={{
                        paddingHorizontal: 8,
                        paddingVertical: 3,
                        borderRadius: 6,
                        backgroundColor: c.surface2,
                        borderWidth: 1,
                        borderColor: monoFont === p.value ? c.accent : c.border,
                      }}
                    >
                      <Text style={{ fontSize: 11, color: c.foreground }}>{p.label}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
              <SizeStepper
                hostTheme={hostTheme}
                label={strings.polishCodeSize}
                value={codeSize}
                min={10}
                max={22}
                onChange={setCodeSize}
              />
            </View>

            <View style={{ height: 1, backgroundColor: c.border }} />

            {/* Syntax Theme Quick Chips */}
            <View style={{ gap: 6 }}>
              <Text style={{ fontSize: 12, color: c.foregroundMuted }}>
                {strings.polishSyntaxTheme}
              </Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                {SYNTAX_OPTIONS.map((opt) => {
                  const selected = syntaxTheme === opt.value;
                  return (
                    <Pressable
                      key={opt.value}
                      accessibilityRole="button"
                      onPress={() => setSyntaxTheme(opt.value)}
                      style={{
                        paddingHorizontal: 9,
                        paddingVertical: 5,
                        borderRadius: 7,
                        backgroundColor: selected ? c.accent : c.surface2,
                        borderWidth: selected ? 0 : 1,
                        borderColor: c.border,
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 11.5,
                          fontWeight: selected ? "600" : "400",
                          color: selected ? c.accentForeground : c.foreground,
                        }}
                      >
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={{ flexDirection: "row", gap: 8, paddingTop: 4 }}>
              <Pressable
                accessibilityRole="button"
                onPress={applyTypography}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  paddingHorizontal: 13,
                  paddingVertical: 8,
                  borderRadius: 8,
                  backgroundColor: c.accent,
                }}
              >
                <Icon name="Check" size={13} color={c.accentForeground} />
                <Text style={{ fontSize: 12.5, fontWeight: "600", color: c.accentForeground }}>
                  {strings.polishApplyTypography}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={resetTypography}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 5,
                  paddingHorizontal: 11,
                  paddingVertical: 8,
                  borderRadius: 8,
                  backgroundColor: c.surface2,
                  borderWidth: 1,
                  borderColor: c.border,
                }}
              >
                <Icon name="RotateCcw" size={13} color={c.foregroundMuted} />
                <Text style={{ fontSize: 12.5, color: c.foregroundMuted }}>
                  {strings.polishResetTypography}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      ) : null}

      {/* 4. Custom Global CSS */}
      <SettingsSection title={strings.polishCustomCssTitle}>
        <SettingsCard>
          <SettingsSwitch
            label={strings.polishCustomCssEnable}
            hint={strings.polishCustomCssEnableHint}
            value={settings.polish.customCssEnabled}
            disabled={!canControlHostAppearance}
            onValueChange={(customCssEnabled) => updatePolish({ customCssEnabled })}
          />
          <View style={{ paddingHorizontal: 14, paddingBottom: 14, gap: 10 }}>
            <TextInput
              accessibilityLabel={strings.polishCustomCssTitle}
              value={cssDraft}
              maxLength={MAX_CUSTOM_CSS_LENGTH}
              onChangeText={setCssDraft}
              placeholder={strings.polishCustomCssPlaceholder}
              placeholderTextColor={c.foregroundMuted}
              multiline
              textAlignVertical="top"
              autoCapitalize="none"
              autoCorrect={false}
              style={{
                minHeight: 130,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: cssTooLong ? c.statusDanger : c.border,
                backgroundColor: c.surface0,
                color: c.foreground,
                fontFamily: "monospace",
                fontSize: 12,
                padding: 10,
              }}
            />
            <View
              testID="theme-studio-preserve"
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "flex-end",
                gap: 10,
              }}
            >
              {cssTooLong ? (
                <Text style={{ fontSize: 11.5, color: c.statusDanger, flex: 1 }}>
                  {strings.polishCssTooLong(MAX_CUSTOM_CSS_LENGTH)} ({cssDraft.length}/
                  {MAX_CUSTOM_CSS_LENGTH})
                </Text>
              ) : null}
              <Pressable
                accessibilityRole="button"
                disabled={!canControlHostAppearance || !cssDirty || cssTooLong}
                onPress={() => updatePolish({ customCss: cssDraft.slice(0, MAX_CUSTOM_CSS_LENGTH) })}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 5,
                  paddingHorizontal: 12,
                  paddingVertical: 7,
                  borderRadius: 7,
                  backgroundColor:
                    canControlHostAppearance && cssDirty && !cssTooLong ? c.accent : c.surface2,
                  opacity: canControlHostAppearance && cssDirty && !cssTooLong ? 1 : 0.55,
                }}
              >
                <Icon
                  name="Check"
                  size={13}
                  color={
                    canControlHostAppearance && cssDirty && !cssTooLong
                      ? c.accentForeground
                      : c.foregroundMuted
                  }
                />
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: "600",
                    color:
                      canControlHostAppearance && cssDirty && !cssTooLong
                        ? c.accentForeground
                        : c.foregroundMuted,
                  }}
                >
                  {strings.polishSaveCss}
                </Text>
              </Pressable>
            </View>
          </View>
        </SettingsCard>
      </SettingsSection>

      {/* 5. Plugin Preferences */}
      <SettingsSection title={strings.polishPluginPrefsTitle}>
        <SettingsCard>
          <SettingsSelect<SidebarPlacement>
            label={strings.polishSidebarPlacement}
            value={settings.sidebarPlacement}
            options={[
              { label: strings.polishPlacementFooter, value: "sidebar_footer" },
              { label: strings.polishPlacementHeader, value: "sidebar_header" },
              { label: strings.polishPlacementHidden, value: "hidden" },
            ]}
            onValueChange={(sidebarPlacement) =>
              void onPatchSettings((prev) => ({ ...prev, sidebarPlacement }))
            }
          />
          <SettingsSelect<LanguagePref>
            label={strings.polishLanguage}
            value={settings.language}
            options={[
              { label: strings.polishLangAuto, value: "auto" },
              { label: strings.polishLangZh, value: "zh-CN" },
              { label: strings.polishLangEn, value: "en" },
            ]}
            onValueChange={(language) =>
              void onPatchSettings((prev) => ({ ...prev, language }))
            }
          />
        </SettingsCard>
      </SettingsSection>
    </View>
  );
}
