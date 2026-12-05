import type { PluginTheme } from "@getpaseo/plugin";
import { Icon } from "@getpaseo/plugin/client/ui";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import {
  contrastRatio,
  gradeContrast,
  isValidHex,
  mixHex,
  pickOnAccent,
  withAlpha,
} from "../shared/color-math";
import type { ThemeLike } from "../shared/contracts";
import { CURATED_PRESETS } from "../shared/presets";
import type { StudioStrings } from "./i18n";

interface MiniWorkbenchPreviewProps {
  hostTheme: PluginTheme;
  draft: ThemeLike;
  strings: StudioStrings;
  compact: boolean;
}

function resolveOptional(val: string, fallback: string): string {
  return isValidHex(val) ? val : fallback;
}

function ContrastChip({
  label,
  ratio,
  hostTheme,
}: {
  label: string;
  ratio: number;
  hostTheme: PluginTheme;
}) {
  const grade = gradeContrast(ratio);
  const tone =
    grade === "AAA" || grade === "AA"
      ? hostTheme.colors.statusSuccess
      : grade === "AA-Large"
        ? hostTheme.colors.statusWarning
        : hostTheme.colors.statusDanger;

  return (
    <View
      style={{
        flex: 1,
        minWidth: 105,
        borderRadius: 8,
        paddingHorizontal: 10,
        paddingVertical: 7,
        backgroundColor: hostTheme.colors.surface1,
        borderWidth: 1,
        borderColor: hostTheme.colors.border,
        gap: 3,
      }}
    >
      <Text style={{ fontSize: 11, color: hostTheme.colors.foregroundMuted }} numberOfLines={1}>
        {label}
      </Text>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Text
          style={{
            fontSize: 13,
            fontWeight: "600",
            color: hostTheme.colors.foreground,
            fontVariant: ["tabular-nums"],
          }}
        >
          {ratio.toFixed(1)}:1
        </Text>
        <View
          style={{
            paddingHorizontal: 6,
            paddingVertical: 1,
            borderRadius: 999,
            backgroundColor: withAlpha(tone, 0.16),
          }}
        >
          <Text style={{ fontSize: 10, fontWeight: "600", color: tone }}>{grade}</Text>
        </View>
      </View>
    </View>
  );
}

export function MiniWorkbenchPreview({
  hostTheme,
  draft,
  strings,
  compact,
}: MiniWorkbenchPreviewProps) {
  const [viewport, setViewport] = useState<"desktop" | "phone">("desktop");
  const effectivePhone = compact || viewport === "phone";

  const c = draft.colors;
  const isLight = draft.appearance === "light";
  const sidebarBg = resolveOptional(
    c.sidebar,
    isLight ? mixHex(c.background, c.foreground, 0.04) : mixHex(c.background, "#000000", 0.16),
  );
  const sidebarHover = resolveOptional(
    c.sidebarHover,
    isLight ? mixHex(sidebarBg, c.foreground, 0.05) : mixHex(sidebarBg, "#ffffff", 0.06),
  );
  const sidebarSelected = resolveOptional(
    c.sidebarSelected,
    isLight ? mixHex(sidebarBg, c.foreground, 0.1) : mixHex(sidebarBg, "#ffffff", 0.11),
  );
  const surface3 = resolveOptional(
    c.surface3,
    isLight ? mixHex(c.control, c.foreground, 0.04) : mixHex(c.control, "#ffffff", 0.05),
  );
  const extraMuted = resolveOptional(c.foregroundExtraMuted, c.ring);
  const onAccent = pickOnAccent(c.accent, c.background, c.foreground);

  const bodyRatio = contrastRatio(c.foreground, c.background);
  const mutedRatio = contrastRatio(c.mutedForeground, c.background);
  const accentRatio = contrastRatio(c.accent, c.background);

  return (
    <View style={{ gap: 12 }}>
      {/* Header strip */}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Text style={{ fontSize: 13, fontWeight: "600", color: hostTheme.colors.foreground }}>
          {strings.previewTitle}
        </Text>
        <View
          style={{
            paddingHorizontal: 6,
            paddingVertical: 2,
            borderRadius: 999,
            backgroundColor: withAlpha(hostTheme.colors.statusSuccess, 0.16),
          }}
        >
          <Text
            style={{
              fontSize: 10,
              fontWeight: "700",
              color: hostTheme.colors.statusSuccess,
              letterSpacing: 0.4,
            }}
          >
            {strings.previewLiveBadge}
          </Text>
        </View>
        <View style={{ flex: 1 }} />
        {!compact ? (
          <View
            style={{
              flexDirection: "row",
              borderRadius: 8,
              borderWidth: 1,
              borderColor: hostTheme.colors.border,
              backgroundColor: hostTheme.colors.surface1,
              padding: 2,
              gap: 2,
            }}
          >
            {(
              [
                ["desktop", "Monitor", strings.previewDesktop],
                ["phone", "Smartphone", strings.previewPhone],
              ] as const
            ).map(([mode, icon, label]) => {
              const active = viewport === mode;
              return (
                <Pressable
                  key={mode}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  onPress={() => setViewport(mode)}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 4,
                    paddingHorizontal: 8,
                    paddingVertical: 4,
                    borderRadius: 6,
                    backgroundColor: active ? hostTheme.colors.surface2 : "transparent",
                  }}
                >
                  <Icon
                    name={icon}
                    size={12}
                    color={active ? hostTheme.colors.foreground : hostTheme.colors.foregroundMuted}
                  />
                  <Text
                    style={{
                      fontSize: 11,
                      fontWeight: active ? "600" : "400",
                      color: active ? hostTheme.colors.foreground : hostTheme.colors.foregroundMuted,
                    }}
                  >
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}
      </View>

      {/* Authentic Mini Paseo App Window */}
      <View
        style={{
          alignSelf: effectivePhone && !compact ? "center" : "stretch",
          width: effectivePhone && !compact ? 320 : "100%",
          borderRadius: 12,
          overflow: "hidden",
          borderWidth: 1,
          borderColor: c.border,
          backgroundColor: c.background,
          flexDirection: "row",
          minHeight: 380,
        }}
      >
        {/* Left Sidebar (Desktop only) */}
        {!effectivePhone ? (
          <View
            style={{
              width: 152,
              backgroundColor: sidebarBg,
              borderRightWidth: 1,
              borderRightColor: c.border,
              padding: 10,
              gap: 8,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingBottom: 4 }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: "#ef4444" }} />
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: "#f59e0b" }} />
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: "#10b981" }} />
            </View>

            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                paddingHorizontal: 8,
                paddingVertical: 6,
                borderRadius: 6,
                backgroundColor: sidebarHover,
              }}
            >
              <Icon name="Plus" size={11} color={c.mutedForeground} />
              <Text style={{ fontSize: 11, color: c.foreground }} numberOfLines={1}>
                New workspace
              </Text>
            </View>

            <View style={{ height: 1, backgroundColor: c.border, marginVertical: 2 }} />

            <Text
              style={{
                fontSize: 10,
                fontWeight: "600",
                color: extraMuted,
                paddingHorizontal: 6,
                letterSpacing: 0.4,
              }}
            >
              PASEO / AI
            </Text>

            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                paddingHorizontal: 8,
                paddingVertical: 7,
                borderRadius: 6,
                backgroundColor: sidebarSelected,
              }}
            >
              <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: c.accent }} />
              <Text
                style={{ fontSize: 11, fontWeight: "600", color: c.foreground, flex: 1 }}
                numberOfLines={1}
              >
                {draft.name}
              </Text>
            </View>

            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                paddingHorizontal: 8,
                paddingVertical: 6,
                borderRadius: 6,
              }}
            >
              <View
                style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: extraMuted }}
              />
              <Text style={{ fontSize: 11, color: c.mutedForeground, flex: 1 }} numberOfLines={1}>
                API Refactor
              </Text>
            </View>

            <View style={{ flex: 1 }} />

            <View
              style={{
                borderTopWidth: 1,
                borderTopColor: c.border,
                paddingTop: 8,
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                paddingHorizontal: 4,
              }}
            >
              <Icon name="Palette" size={11} color={c.accent} />
              <Text style={{ fontSize: 11, color: c.mutedForeground }} numberOfLines={1}>
                Theme Studio
              </Text>
            </View>
          </View>
        ) : null}

        {/* Main Workspace Canvas */}
        <View style={{ flex: 1, backgroundColor: c.background }}>
          {/* Header + Tab strip */}
          <View
            style={{
              backgroundColor: c.raised,
              borderBottomWidth: 1,
              borderBottomColor: c.border,
              paddingHorizontal: 12,
              paddingVertical: 9,
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
            }}
          >
            <Text
              style={{ fontSize: 12, fontWeight: "600", color: c.foreground, flex: 1 }}
              numberOfLines={1}
            >
              {draft.name}
            </Text>
            <View
              style={{
                paddingHorizontal: 7,
                paddingVertical: 2,
                borderRadius: 6,
                backgroundColor: c.control,
                borderWidth: 1,
                borderColor: c.border,
              }}
            >
              <Text style={{ fontSize: 10, color: c.mutedForeground }}>main</Text>
            </View>
            <View
              style={{
                paddingHorizontal: 7,
                paddingVertical: 2,
                borderRadius: 6,
                backgroundColor: withAlpha(c.accent, 0.16),
              }}
            >
              <Text style={{ fontSize: 10, fontWeight: "600", color: c.accent }}>
                {draft.appearance === "light" ? strings.badgeLight : strings.badgeDark}
              </Text>
            </View>
          </View>

          {/* Chat body */}
          <View style={{ flex: 1, padding: 12, gap: 10 }}>
            {/* User prompt bubble */}
            <View style={{ alignItems: "flex-end" }}>
              <View
                style={{
                  maxWidth: "85%",
                  backgroundColor: c.control,
                  borderWidth: 1,
                  borderColor: c.border,
                  borderRadius: 12,
                  paddingHorizontal: 11,
                  paddingVertical: 8,
                }}
              >
                <Text style={{ fontSize: 12, lineHeight: 17, color: c.foreground }}>
                  Build a clean Paseo theme system with live preview.
                </Text>
              </View>
            </View>

            {/* Tool call row */}
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 7,
                backgroundColor: c.raised,
                borderWidth: 1,
                borderColor: c.border,
                borderRadius: 8,
                paddingHorizontal: 9,
                paddingVertical: 6,
              }}
            >
              <Icon name="Check" size={12} color={c.accent} />
              <Text
                style={{ fontSize: 11, fontWeight: "500", color: c.foreground, flex: 1 }}
                numberOfLines={1}
              >
                {`Registered ${CURATED_PRESETS.length} curated presets`}
              </Text>
              <Text style={{ fontSize: 10, color: extraMuted }}>0.4s</Text>
            </View>

            {/* Assistant reply */}
            <View style={{ gap: 6 }}>
              <Text style={{ fontSize: 13, fontWeight: "700", color: c.foreground }}>
                Theme Architecture
              </Text>
              <Text style={{ fontSize: 12, lineHeight: 18, color: c.foreground }}>
                Tokens map directly to{" "}
                <Text
                  style={{
                    fontFamily: "monospace",
                    fontSize: 11,
                    backgroundColor: surface3,
                    color: c.accent,
                  }}
                >
                  {" addTheme() "}
                </Text>{" "}
                with zero timeline conflicts.
              </Text>

              {/* Mini code card */}
              <View
                style={{
                  backgroundColor: c.raised,
                  borderWidth: 1,
                  borderColor: c.border,
                  borderRadius: 8,
                  paddingHorizontal: 10,
                  paddingVertical: 8,
                  gap: 2,
                }}
              >
                <Text style={{ fontFamily: "monospace", fontSize: 10.5, color: c.mutedForeground }}>
                  {"// shared/presets.ts"}
                </Text>
                <Text style={{ fontFamily: "monospace", fontSize: 11, color: c.foreground }}>
                  <Text style={{ color: c.accent }}>export const</Text> accent = "{c.accent}";
                </Text>
              </View>

              <Text style={{ fontSize: 11, color: c.mutedForeground }}>
                Secondary metadata · WCAG {bodyRatio.toFixed(1)}:1
              </Text>
            </View>

            <View style={{ flex: 1 }} />

            {/* Composer box */}
            <View
              style={{
                backgroundColor: c.control,
                borderWidth: 1,
                borderColor: c.border,
                borderRadius: 10,
                paddingHorizontal: 10,
                paddingVertical: 8,
                gap: 8,
              }}
            >
              <Text style={{ fontSize: 11.5, color: c.ring }}>
                Message agent or type /theme…
              </Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <View
                  style={{
                    paddingHorizontal: 7,
                    paddingVertical: 3,
                    borderRadius: 6,
                    backgroundColor: surface3,
                  }}
                >
                  <Text style={{ fontSize: 10, color: c.mutedForeground }}>Gemini / Claude</Text>
                </View>
                <View style={{ flex: 1 }} />
                <View
                  style={{
                    paddingHorizontal: 10,
                    paddingVertical: 4,
                    borderRadius: 6,
                    backgroundColor: c.accent,
                  }}
                >
                  <Text style={{ fontSize: 10.5, fontWeight: "600", color: onAccent }}>Send</Text>
                </View>
              </View>
            </View>
          </View>
        </View>
      </View>

      {/* WCAG Contrast Summary */}
      <View style={{ gap: 6 }}>
        <Text style={{ fontSize: 11.5, fontWeight: "600", color: hostTheme.colors.foregroundMuted }}>
          {strings.previewContrastTitle}
        </Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          <ContrastChip label={strings.contrastBody} ratio={bodyRatio} hostTheme={hostTheme} />
          <ContrastChip label={strings.contrastMuted} ratio={mutedRatio} hostTheme={hostTheme} />
          <ContrastChip label={strings.contrastAccent} ratio={accentRatio} hostTheme={hostTheme} />
        </View>
      </View>
    </View>
  );
}
