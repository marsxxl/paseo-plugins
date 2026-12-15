import type { PluginTheme } from "@getpaseo/plugin";
import { Icon, TextInput } from "@getpaseo/plugin/client/ui";
import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import {
  contrastRatio,
  derivePaletteFromSeeds,
  gradeContrast,
  isValidHex,
  normalizeHexInput,
  withAlpha,
} from "../shared/color-math";
import { MAX_THEME_NAME_LENGTH, type CustomTheme } from "../shared/contracts";
import {
  CORE_COLOR_TOKENS,
  OPTIONAL_COLOR_TOKENS,
  QUICK_ACCENT_SWATCHES,
  type ColorToken,
  type ThemeAppearance,
} from "../shared/presets";
import type { StudioStrings } from "./i18n";
import { MiniWorkbenchPreview } from "./mini-preview";
import { getOpticalButtonShadow, getOpticalCardStyle, webStyle } from "./optical-ui";
import {
  canControlHostAppearance,
  closeNativeColorPicker,
  openNativeColorPicker,
} from "./web";

interface EditorTabProps {
  hostTheme: PluginTheme;
  strings: StudioStrings;
  compact: boolean;
  embeddedInSettings: boolean;
  saving: boolean;
  customThemes: readonly CustomTheme[];
  selectedId: string | null;
  onSelectId(id: string): void;
  onCreateFromStarter(kind: "ivory" | "dark"): void;
  onSaveDraft(draft: CustomTheme, andApply: boolean): Promise<boolean | void>;
  onDuplicateTheme(source: CustomTheme): void;
  onDeleteTheme(id: string): void;
  onExportTheme(draft: CustomTheme): void;
}

const CONTRAST_TOKENS = new Set<ColorToken>([
  "foreground",
  "mutedForeground",
  "ring",
  "accent",
  "foregroundExtraMuted",
]);

function TokenEditorRow({
  hostTheme,
  strings,
  token,
  optional,
  value,
  backgroundHex,
  onCommit,
}: {
  hostTheme: PluginTheme;
  strings: StudioStrings;
  token: ColorToken;
  optional: boolean;
  value: string;
  backgroundHex: string;
  onCommit(next: string): void;
}) {
  const c = hostTheme.colors;
  const [text, setText] = useState(value);
  const [invalid, setInvalid] = useState(false);

  useEffect(() => {
    setText(value);
    setInvalid(false);
  }, [value]);

  const info = strings.tokenLabels[token];
  const hasHex = isValidHex(value);
  const showContrast = CONTRAST_TOKENS.has(token) && hasHex && isValidHex(backgroundHex);
  const ratio = showContrast ? contrastRatio(value, backgroundHex) : null;
  const grade = ratio !== null ? gradeContrast(ratio) : null;
  const gradeColor =
    grade === "AAA" || grade === "AA"
      ? c.statusSuccess
      : grade === "AA-Large"
        ? c.statusWarning
        : c.statusDanger;

  const handleChangeText = (raw: string) => {
    setText(raw);
    const trimmed = raw.trim();
    if (!trimmed) {
      if (optional) {
        setInvalid(false);
        onCommit("");
      } else {
        setInvalid(true);
      }
      return;
    }
    const normalized = normalizeHexInput(trimmed);
    if (isValidHex(normalized)) {
      setInvalid(false);
      onCommit(normalized);
    } else {
      setInvalid(true);
    }
  };

  const handlePickSwatch = () => {
    openNativeColorPicker(hasHex ? value : backgroundHex, (picked) => {
      setText(picked);
      setInvalid(false);
      onCommit(picked);
    });
  };

  return (
    <View
      style={[
        getOpticalCardStyle(hostTheme, {
          radius: 10,
          borderColor: invalid ? c.statusDanger : undefined,
        }),
        {
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          paddingHorizontal: 11,
          paddingVertical: 9,
        },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${info.title} ${strings.editorPickerHint}`}
        disabled={!canControlHostAppearance}
        onPress={handlePickSwatch}
        style={[
          {
            width: 30,
            height: 30,
            borderRadius: 8,
            backgroundColor: hasHex ? value : c.surface2,
            borderWidth: 1,
            borderColor: c.border,
            alignItems: "center",
            justifyContent: "center",
          },
          webStyle({
            boxShadow: "inset 0 1px 0 rgba(255,255,255,0.42)",
            cursor: canControlHostAppearance ? "pointer" : "default",
          }),
        ]}
      >
        {!hasHex ? <Text style={{ fontSize: 10, color: c.foregroundMuted }}>—</Text> : null}
      </Pressable>

      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Text
            style={{
              fontFamily: "monospace",
              fontSize: 12,
              fontWeight: "600",
              color: c.foreground,
            }}
            numberOfLines={1}
          >
            {info.title}
          </Text>
          {ratio !== null && grade ? (
            <View
              style={{
                paddingHorizontal: 5,
                paddingVertical: 1,
                borderRadius: 999,
                backgroundColor: withAlpha(
                  token === "ring" || token === "foregroundExtraMuted"
                    ? c.foregroundMuted
                    : gradeColor,
                  0.16,
                ),
              }}
            >
              <Text
                style={{
                  fontSize: 9.5,
                  fontWeight: "600",
                  color:
                    token === "ring" || token === "foregroundExtraMuted"
                      ? c.foregroundMuted
                      : gradeColor,
                  fontVariant: ["tabular-nums"],
                }}
              >
                {ratio.toFixed(1)} {grade}
              </Text>
            </View>
          ) : null}
        </View>
        <Text style={{ fontSize: 11, color: c.foregroundMuted }} numberOfLines={1}>
          {info.role}
        </Text>
      </View>

      <TextInput
        accessibilityLabel={info.title}
        value={text}
        onChangeText={handleChangeText}
        placeholder={optional ? strings.editorOptionalEmpty : "#rrggbb"}
        placeholderTextColor={c.foregroundMuted}
        autoCapitalize="none"
        autoCorrect={false}
        style={{
          width: 96,
          height: 32,
          borderRadius: 7,
          borderWidth: 1,
          borderColor: invalid ? c.statusDanger : c.border,
          backgroundColor: c.surface0,
          color: c.foreground,
          fontFamily: "monospace",
          fontSize: 12,
          paddingHorizontal: 8,
        }}
      />

      {optional && hasHex ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={strings.editorClearOptional}
          onPress={() => {
            setText("");
            setInvalid(false);
            onCommit("");
          }}
          style={{
            width: 26,
            height: 26,
            borderRadius: 6,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: c.surface2,
          }}
        >
          <Icon name="X" size={12} color={c.foregroundMuted} />
        </Pressable>
      ) : null}
    </View>
  );
}

export function EditorTab({
  hostTheme,
  strings,
  compact,
  embeddedInSettings,
  saving,
  customThemes,
  selectedId,
  onSelectId,
  onCreateFromStarter,
  onSaveDraft,
  onDuplicateTheme,
  onDeleteTheme,
  onExportTheme,
}: EditorTabProps) {
  const c = hostTheme.colors;
  const activeSaved = customThemes.find((t) => t.id === selectedId) ?? customThemes[0] ?? null;

  const [draft, setDraft] = useState<CustomTheme | null>(activeSaved);
  const [showAdvanced, setShowAdvanced] = useState(true);
  const [pendingSwitch, setPendingSwitch] = useState<
    { kind: "select"; id: string } | { kind: "create" } | null
  >(null);

  useEffect(() => {
    setDraft(activeSaved);
    setPendingSwitch(null);
  }, [activeSaved?.id, activeSaved?.updatedAt]);

  useEffect(() => {
    return () => {
      closeNativeColorPicker();
    };
  }, [activeSaved?.id]);

  if (!activeSaved || !draft) {
    return (
      <View
        style={{
          padding: 28,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: c.border,
          backgroundColor: c.surface1,
          alignItems: "center",
          gap: 12,
        }}
      >
        <Icon name="Palette" size={28} color={c.accent} />
        <Text style={{ fontSize: 15, fontWeight: "700", color: c.foreground }}>
          {strings.editorEmptyTitle}
        </Text>
        <Text
          style={{
            fontSize: 12.5,
            lineHeight: 19,
            color: c.foregroundMuted,
            textAlign: "center",
            maxWidth: 440,
          }}
        >
          {strings.editorEmptyBody}
        </Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, paddingTop: 6 }}>
          <Pressable
            accessibilityRole="button"
            onPress={() => onCreateFromStarter("ivory")}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              paddingHorizontal: 14,
              paddingVertical: 9,
              borderRadius: 8,
              backgroundColor: c.accent,
            }}
          >
            <Icon name="Sun" size={14} color={c.accentForeground} />
            <Text style={{ fontSize: 12.5, fontWeight: "600", color: c.accentForeground }}>
              {strings.editorCreateFromIvory}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => onCreateFromStarter("dark")}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              paddingHorizontal: 14,
              paddingVertical: 9,
              borderRadius: 8,
              backgroundColor: c.surface2,
              borderWidth: 1,
              borderColor: c.border,
            }}
          >
            <Icon name="Moon" size={14} color={c.foreground} />
            <Text style={{ fontSize: 12.5, fontWeight: "600", color: c.foreground }}>
              {strings.editorCreateFromDark}
            </Text>
          </Pressable>
        </View>
      </View>
    );
  }

  const isDirty = JSON.stringify(draft) !== JSON.stringify(activeSaved);
  const trimmedName = draft.name.trim();
  const nameTooLong = trimmedName.length > MAX_THEME_NAME_LENGTH;
  const canSave = trimmedName.length > 0 && !nameTooLong && !saving;
  const twoColumns = !compact && !embeddedInSettings;

  const requestSelectTheme = (nextId: string) => {
    if (nextId === activeSaved.id) return;
    if (isDirty) {
      setPendingSwitch({ kind: "select", id: nextId });
      return;
    }
    onSelectId(nextId);
  };

  const requestCreateTheme = () => {
    if (isDirty) {
      setPendingSwitch({ kind: "create" });
      return;
    }
    onCreateFromStarter("ivory");
  };

  const confirmDiscardAndSwitch = () => {
    if (!pendingSwitch) return;
    const target = pendingSwitch;
    setPendingSwitch(null);
    if (target.kind === "select") {
      onSelectId(target.id);
    } else {
      onCreateFromStarter("ivory");
    }
  };

  const confirmSaveAndSwitch = async () => {
    if (!pendingSwitch || !canSave) return;
    const target = pendingSwitch;
    const saved = await onSaveDraft(draft, false);
    if (saved === false) return;
    setPendingSwitch(null);
    if (target.kind === "select") {
      onSelectId(target.id);
    } else {
      onCreateFromStarter("ivory");
    }
  };

  const setColor = (token: ColorToken, hex: string) => {
    setDraft((prev) =>
      prev ? { ...prev, colors: { ...prev.colors, [token]: hex } } : prev,
    );
  };

  const setAppearance = (appearance: ThemeAppearance) => {
    setDraft((prev) => (prev ? { ...prev, appearance } : prev));
  };

  const runAutoDerive = () => {
    setDraft((prev) => {
      if (!prev) return prev;
      const derived = derivePaletteFromSeeds(
        prev.colors.background,
        prev.colors.foreground,
        prev.colors.accent,
        prev.appearance,
      );
      return {
        ...prev,
        colors: {
          ...prev.colors,
          ...derived,
        },
      };
    });
  };

  const editorColumn = (
    <View style={{ flex: twoColumns ? 1.15 : undefined, gap: 14 }}>
      {/* Custom theme selector strip */}
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
        {customThemes.map((item) => {
          const selected = item.id === activeSaved.id;
          return (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => requestSelectTheme(item.id)}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                paddingHorizontal: 10,
                paddingVertical: 6,
                borderRadius: 8,
                backgroundColor: selected ? withAlpha(c.accent, 0.16) : c.surface1,
                borderWidth: 1,
                borderColor: selected ? c.accent : c.border,
              }}
            >
              <View
                style={{
                  width: 10,
                  height: 10,
                  borderRadius: 5,
                  backgroundColor: item.colors.background,
                  borderWidth: 1.5,
                  borderColor: item.colors.accent,
                }}
              />
              <Text
                style={{
                  fontSize: 12,
                  fontWeight: selected ? "600" : "400",
                  color: selected ? c.foreground : c.foregroundMuted,
                }}
              >
                {item.name}
              </Text>
              {selected && isDirty ? (
                <View
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: 3,
                    backgroundColor: c.statusWarning,
                  }}
                />
              ) : null}
            </Pressable>
          );
        })}
        <Pressable
          accessibilityRole="button"
          onPress={requestCreateTheme}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 4,
            paddingHorizontal: 9,
            paddingVertical: 6,
            borderRadius: 8,
            backgroundColor: c.surface2,
            borderWidth: 1,
            borderColor: c.border,
          }}
        >
          <Icon name="Plus" size={12} color={c.foreground} />
          <Text style={{ fontSize: 12, color: c.foreground }}>{strings.actionNewTheme}</Text>
        </Pressable>
      </View>

      {/* Lightweight unsaved-changes guard before discarding dirty draft edits */}
      {isDirty && pendingSwitch ? (
        <View
          style={{
            flexDirection: compact ? "column" : "row",
            alignItems: compact ? "stretch" : "center",
            justifyContent: "space-between",
            gap: 10,
            paddingHorizontal: 12,
            paddingVertical: 10,
            borderRadius: 10,
            backgroundColor: withAlpha(c.statusWarning, 0.12),
            borderWidth: 1,
            borderColor: withAlpha(c.statusWarning, 0.4),
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 7, flex: 1 }}>
            <Icon name="AlertTriangle" size={14} color={c.statusWarning} />
            <Text style={{ fontSize: 12, color: c.foreground, flex: 1 }}>
              {strings.editorUnsavedSwitchPrompt(activeSaved.name)}
            </Text>
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
            <Pressable
              accessibilityRole="button"
              disabled={!canSave}
              onPress={() => void confirmSaveAndSwitch()}
              style={{
                paddingHorizontal: 10,
                paddingVertical: 5,
                borderRadius: 7,
                backgroundColor: c.accent,
                opacity: !canSave ? 0.5 : 1,
              }}
            >
              <Text style={{ fontSize: 11.5, fontWeight: "600", color: c.accentForeground }}>
                {strings.actionSaveAndSwitch}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={confirmDiscardAndSwitch}
              style={{
                paddingHorizontal: 10,
                paddingVertical: 5,
                borderRadius: 7,
                backgroundColor: withAlpha(c.statusDanger, 0.14),
                borderWidth: 1,
                borderColor: withAlpha(c.statusDanger, 0.35),
              }}
            >
              <Text style={{ fontSize: 11.5, fontWeight: "600", color: c.statusDanger }}>
                {strings.actionDiscardChanges}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => setPendingSwitch(null)}
              style={{
                paddingHorizontal: 9,
                paddingVertical: 5,
                borderRadius: 7,
                backgroundColor: c.surface2,
                borderWidth: 1,
                borderColor: c.border,
              }}
            >
              <Text style={{ fontSize: 11.5, color: c.foregroundMuted }}>
                {strings.actionCancel}
              </Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {/* Action Bar */}
      <View
        style={[
          getOpticalCardStyle(hostTheme, { radius: 11 }),
          {
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 8,
            padding: 12,
          },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          disabled={!canSave || !isDirty}
          onPress={() => void onSaveDraft(draft, false)}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 5,
            paddingHorizontal: 12,
            paddingVertical: 7,
            borderRadius: 7,
            backgroundColor: c.surface2,
            borderWidth: 1,
            borderColor: c.border,
            opacity: !canSave || !isDirty ? 0.5 : 1,
          }}
        >
          <Icon name="Check" size={13} color={c.foreground} />
          <Text style={{ fontSize: 12, fontWeight: "600", color: c.foreground }}>
            {saving ? strings.actionSaving : strings.actionSave}
          </Text>
        </Pressable>

        {canControlHostAppearance ? (
          <Pressable
            accessibilityRole="button"
            disabled={!canSave}
            onPress={() => void onSaveDraft(draft, true)}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 5,
              paddingHorizontal: 12,
              paddingVertical: 7,
              borderRadius: 7,
              backgroundColor: c.accent,
              opacity: !canSave ? 0.5 : 1,
            }}
          >
            <Icon name="Paintbrush" size={13} color={c.accentForeground} />
            <Text style={{ fontSize: 12, fontWeight: "600", color: c.accentForeground }}>
              {strings.actionSaveAndApply}
            </Text>
          </Pressable>
        ) : null}

        {isDirty ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setDraft(activeSaved);
              setPendingSwitch(null);
            }}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
              paddingHorizontal: 10,
              paddingVertical: 7,
              borderRadius: 7,
              backgroundColor: c.surface2,
              borderWidth: 1,
              borderColor: c.border,
            }}
          >
            <Icon name="RotateCcw" size={12} color={c.foregroundMuted} />
            <Text style={{ fontSize: 12, color: c.foregroundMuted }}>{strings.actionReset}</Text>
          </Pressable>
        ) : null}

        <View style={{ flex: 1 }} />

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={strings.actionDuplicate}
          onPress={() => onDuplicateTheme(draft)}
          style={{
            paddingHorizontal: 9,
            paddingVertical: 7,
            borderRadius: 7,
            backgroundColor: c.surface2,
            borderWidth: 1,
            borderColor: c.border,
          }}
        >
          <Icon name="Copy" size={13} color={c.foregroundMuted} />
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={strings.actionCopyJson}
          onPress={() => onExportTheme(draft)}
          style={{
            paddingHorizontal: 9,
            paddingVertical: 7,
            borderRadius: 7,
            backgroundColor: c.surface2,
            borderWidth: 1,
            borderColor: c.border,
          }}
        >
          <Icon name="Download" size={13} color={c.foregroundMuted} />
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={strings.actionDelete}
          onPress={() => onDeleteTheme(activeSaved.id)}
          style={{
            paddingHorizontal: 9,
            paddingVertical: 7,
            borderRadius: 7,
            backgroundColor: withAlpha(c.statusDanger, 0.12),
            borderWidth: 1,
            borderColor: withAlpha(c.statusDanger, 0.3),
          }}
        >
          <Icon name="Trash2" size={13} color={c.statusDanger} />
        </Pressable>
      </View>

      {/* Name & Appearance Row */}
      <View
        style={[
          getOpticalCardStyle(hostTheme, { radius: 11 }),
          {
            padding: 12,
            flexDirection: compact ? "column" : "row",
            gap: 12,
          },
        ]}
      >
        <View style={{ flex: 1, gap: 5 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Text style={{ fontSize: 12, fontWeight: "600", color: c.foreground }}>
              {strings.editorThemeName}
            </Text>
            {isDirty ? (
              <Text style={{ fontSize: 10.5, color: c.statusWarning }}>
                • {strings.editorUnsavedBadge}
              </Text>
            ) : null}
          </View>
          <TextInput
            accessibilityLabel={strings.editorThemeName}
            value={draft.name}
            maxLength={MAX_THEME_NAME_LENGTH}
            onChangeText={(name) =>
              setDraft((prev) => (prev ? { ...prev, name: name.slice(0, MAX_THEME_NAME_LENGTH) } : prev))
            }
            placeholder={strings.editorThemeNamePlaceholder}
            placeholderTextColor={c.foregroundMuted}
            style={{
              height: 34,
              borderRadius: 7,
              borderWidth: 1,
              borderColor: nameTooLong ? c.statusDanger : c.border,
              backgroundColor: c.surface0,
              color: c.foreground,
              fontSize: 13,
              paddingHorizontal: 10,
            }}
          />
          {nameTooLong ? (
            <Text style={{ fontSize: 11, color: c.statusDanger }}>
              {strings.editorNameTooLong(MAX_THEME_NAME_LENGTH)}
            </Text>
          ) : null}
        </View>

        <View style={{ gap: 5 }}>
          <Text style={{ fontSize: 12, fontWeight: "600", color: c.foreground }}>
            {strings.editorAppearance}
          </Text>
          <View
            style={{
              flexDirection: "row",
              height: 34,
              borderRadius: 7,
              borderWidth: 1,
              borderColor: c.border,
              backgroundColor: c.surface0,
              padding: 2,
              gap: 2,
            }}
          >
            {(
              [
                ["light", "Sun", strings.badgeLight],
                ["dark", "Moon", strings.badgeDark],
              ] as const
            ).map(([mode, icon, label]) => {
              const selected = draft.appearance === mode;
              return (
                <Pressable
                  key={mode}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => setAppearance(mode)}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 5,
                    paddingHorizontal: 12,
                    borderRadius: 5,
                    backgroundColor: selected ? c.surface2 : "transparent",
                  }}
                >
                  <Icon
                    name={icon}
                    size={12}
                    color={selected ? c.foreground : c.foregroundMuted}
                  />
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: selected ? "600" : "400",
                      color: selected ? c.foreground : c.foregroundMuted,
                    }}
                  >
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>

      {/* Quick Accent Swatches + 3-Seed Smart Derive */}
      <View
        style={[
          getOpticalCardStyle(hostTheme, { radius: 11 }),
          {
            padding: 12,
            gap: 10,
          },
        ]}
      >
        <View style={{ gap: 6 }}>
          <Text style={{ fontSize: 12, fontWeight: "600", color: c.foreground }}>
            {strings.editorQuickAccents}
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {QUICK_ACCENT_SWATCHES.map((swatch) => {
              const selected = draft.colors.accent.toLowerCase() === swatch.toLowerCase();
              return (
                <Pressable
                  key={swatch}
                  accessibilityRole="button"
                  accessibilityLabel={`accent ${swatch}`}
                  onPress={() => setColor("accent", swatch)}
                  style={[
                    {
                      width: 23,
                      height: 23,
                      borderRadius: 12,
                      backgroundColor: swatch,
                      borderWidth: selected ? 0 : 1,
                      borderColor: withAlpha("#000000", 0.16),
                    },
                    webStyle({
                      cursor: "pointer",
                      boxShadow: selected
                        ? `0 0 0 2px ${c.surface1}, 0 0 0 4px ${swatch}`
                        : "inset 0 1px 2px rgba(255,255,255,0.34)",
                      transition: "transform 140ms ease, box-shadow 140ms ease",
                    }),
                  ]}
                />
              );
            })}
          </View>
        </View>

        <View style={{ height: 1, backgroundColor: c.border }} />

        <View
          style={{
            flexDirection: compact ? "column" : "row",
            alignItems: compact ? "flex-start" : "center",
            gap: 10,
          }}
        >
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ fontSize: 12, fontWeight: "600", color: c.foreground }}>
              {strings.actionAutoDerive}
            </Text>
            <Text style={{ fontSize: 11, color: c.foregroundMuted }}>
              {strings.actionAutoDeriveHint}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={runAutoDerive}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 5,
              paddingHorizontal: 11,
              paddingVertical: 7,
              borderRadius: 7,
              backgroundColor: withAlpha(c.accent, 0.14),
              borderWidth: 1,
              borderColor: withAlpha(c.accent, 0.35),
            }}
          >
            <Icon name="Sparkles" size={13} color={c.accent} />
            <Text style={{ fontSize: 12, fontWeight: "600", color: c.accent }}>
              Auto
            </Text>
          </Pressable>
        </View>
      </View>

      {/* Core 8 Tokens */}
      <View style={{ gap: 8 }}>
        <View style={{ gap: 2 }}>
          <Text style={{ fontSize: 13.5, fontWeight: "700", color: c.foreground }}>
            {strings.editorCoreColors}
          </Text>
          <Text style={{ fontSize: 11.5, color: c.foregroundMuted }}>
            {strings.editorCoreColorsHint}
          </Text>
        </View>
        <View style={{ gap: 7 }}>
          {CORE_COLOR_TOKENS.map((token) => (
            <TokenEditorRow
              key={`${draft.id}-${token}`}
              hostTheme={hostTheme}
              strings={strings}
              token={token}
              optional={false}
              value={draft.colors[token]}
              backgroundHex={draft.colors.background}
              onCommit={(hex) => setColor(token, hex)}
            />
          ))}
        </View>
      </View>

      {/* Collapsible Advanced 6 Tokens */}
      <View style={{ gap: 8 }}>
        <Pressable
          accessibilityRole="button"
          onPress={() => setShowAdvanced((v) => !v)}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            paddingVertical: 4,
          }}
        >
          <Icon
            name={showAdvanced ? "ChevronDown" : "ChevronRight"}
            size={15}
            color={c.foregroundMuted}
          />
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 13.5, fontWeight: "700", color: c.foreground }}>
              {strings.editorAdvancedColors}
            </Text>
            <Text style={{ fontSize: 11.5, color: c.foregroundMuted }}>
              {strings.editorAdvancedColorsHint}
            </Text>
          </View>
        </Pressable>

        {showAdvanced ? (
          <View style={{ gap: 7 }}>
            {OPTIONAL_COLOR_TOKENS.map((token) => (
              <TokenEditorRow
                key={`${draft.id}-${token}`}
                hostTheme={hostTheme}
                strings={strings}
                token={token}
                optional
                value={draft.colors[token]}
                backgroundHex={draft.colors.background}
                onCommit={(hex) => setColor(token, hex)}
              />
            ))}
          </View>
        ) : null}
      </View>
    </View>
  );

  const previewColumn = (
    <View
      style={[
        { flex: twoColumns ? 0.95 : undefined },
        twoColumns
          ? webStyle({
              position: "sticky",
              top: 16,
              alignSelf: "flex-start",
            })
          : undefined,
      ]}
    >
      <MiniWorkbenchPreview
        hostTheme={hostTheme}
        draft={draft}
        strings={strings}
        compact={compact}
      />
    </View>
  );

  if (twoColumns) {
    return (
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 20 }}>
        {editorColumn}
        {previewColumn}
      </View>
    );
  }

  return (
    <View style={{ gap: 20 }}>
      {previewColumn}
      {editorColumn}
    </View>
  );
}
