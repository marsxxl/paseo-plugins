import type { PluginTheme } from "@getpaseo/plugin";
import { Icon, ProviderIcon } from "@getpaseo/plugin/client/ui";
import type { ReactNode } from "react";
import {
  Platform,
  Pressable,
  type StyleProp,
  Text,
  type TextStyle,
  View,
  type ViewStyle,
} from "react-native";
import type { StepStatus } from "../shared/contracts";
import { makeVendorSvg, type KnownVendor } from "./icons";
import { isWebDocumentDark } from "./web";

/**
 * V5 Optical Precision visual tokens — unified verbatim with paseo-context-dashboard V5
 * for both Paseo Light (warm stone / porcelain) and Dark (neutral charcoal / obsidian) themes.
 */
export const ACCENT = {
  blue: "#2563EB",
  blueSoft: "rgba(37, 99, 235, 0.085)",
  blueSoftStrong: "rgba(37, 99, 235, 0.13)",
  blueBorder: "rgba(37, 99, 235, 0.25)",
  blueTrack: "rgba(37, 99, 235, 0.20)",
  claude: "#DC6B42",
  claudeSoft: "rgba(220, 107, 66, 0.115)",
  claudeBorder: "rgba(220, 107, 66, 0.28)",
  emerald: "#0E9F6E",
  emeraldSoft: "rgba(14, 159, 110, 0.105)",
  emeraldBorder: "rgba(14, 159, 110, 0.26)",
  amber: "#D97706",
  amberSoft: "rgba(217, 119, 6, 0.115)",
  amberBorder: "rgba(217, 119, 6, 0.28)",
  red: "#DC2626",
  redSoft: "rgba(220, 38, 38, 0.105)",
  redBorder: "rgba(220, 38, 38, 0.28)",
  slate: "#475569",
  slateMid: "#64748B",
  slateLight: "#94A3B8",
} as const;

export function webStyle(css: Record<string, string | number | undefined>): ViewStyle {
  if (Platform.OS !== "web") return {};
  return css as unknown as ViewStyle;
}

/**
 * V5 0.75px Optical Hairline Card Surface with subtle ambient elevation + top specular inner rim.
 */
export function getOpticalCardStyle(
  theme: PluginTheme,
  opts?: { radius?: number; borderColor?: string; elevated?: boolean },
): ViewStyle {
  const dark = isDarkTheme(theme);
  const radius = opts?.radius ?? 11;
  const customBorder = opts?.borderColor;
  if (Platform.OS !== "web") {
    return {
      borderRadius: radius,
      backgroundColor: theme.colors.surface1,
      borderWidth: 1,
      borderColor: customBorder ?? theme.colors.border,
    };
  }
  const hairline = customBorder ?? (dark ? "rgba(218, 230, 255, 0.095)" : "rgba(15, 23, 42, 0.09)");
  const topSpec = dark ? "rgba(255, 255, 255, 0.075)" : "rgba(255, 255, 255, 0.90)";
  const ambient = dark
    ? "0 1px 3px rgba(0, 0, 0, 0.26), 0 6px 16px -6px rgba(0, 0, 0, 0.36)"
    : "0 1px 2px rgba(15, 23, 42, 0.032), 0 5px 14px -6px rgba(15, 23, 42, 0.06)";
  return {
    borderRadius: radius,
    backgroundColor: theme.colors.surface1,
    borderWidth: 0,
    ...webStyle({
      boxShadow: `${ambient}, 0 0 0 0.75px ${hairline}, inset 0 1px 0 ${topSpec}`,
      transition: "box-shadow 180ms ease, border-color 180ms ease",
    }),
  };
}

export const TABULAR_NUMS: TextStyle = {
  fontVariant: ["tabular-nums"],
};

function parseColorRgb(color: string): [number, number, number] | null {
  const clean = color.trim();
  if (clean.startsWith("#")) {
    const hex = clean.slice(1);
    if (hex.length === 3) {
      const r = Number.parseInt(hex[0] + hex[0], 16);
      const g = Number.parseInt(hex[1] + hex[1], 16);
      const b = Number.parseInt(hex[2] + hex[2], 16);
      if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null;
      return [r, g, b];
    }
    if (hex.length === 6 || hex.length === 8) {
      const r = Number.parseInt(hex.slice(0, 2), 16);
      const g = Number.parseInt(hex.slice(2, 4), 16);
      const b = Number.parseInt(hex.slice(4, 6), 16);
      if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null;
      return [r, g, b];
    }
    return null;
  }
  const match = clean.match(/^rgba?\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)/i);
  if (match) {
    return [Number(match[1]), Number(match[2]), Number(match[3])];
  }
  return null;
}

export function withAlpha(color: string, alpha: number): string {
  const rgb = parseColorRgb(color);
  if (rgb) {
    return `rgba(${Math.round(rgb[0])}, ${Math.round(rgb[1])}, ${Math.round(rgb[2])}, ${alpha})`;
  }
  return color;
}

export function isDarkTheme(theme: PluginTheme): boolean {
  const rgb = parseColorRgb(theme.colors.surface0);
  if (rgb) {
    const luminance = (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255;
    return luminance < 0.45;
  }
  if ("mode" in theme && typeof (theme as { mode?: unknown }).mode === "string") {
    return (theme as { mode: string }).mode.toLowerCase() === "dark";
  }
  return isWebDocumentDark();
}

export interface ProgressPalette {
  dark: boolean;
  accent: string;
  accentSoft: string;
  accentCardBg: string;
  accentBorder: string;
  accentSubText: string;
  accentRing: string;
  success: string;
  successSoft: string;
  successBorder: string;
  warning: string;
  warningSoft: string;
  warningBorder: string;
  danger: string;
  dangerSoft: string;
  dangerBorder: string;
  trackBg: string;
  divider: string;
  subtleSurface: string;
  cardSurface: string;
  neutralChip: string;
}

export function getProgressPalette(theme: PluginTheme): ProgressPalette {
  const dark = isDarkTheme(theme);
  if (dark) {
    return {
      dark: true,
      accent: "#3B82F6",
      accentSoft: "rgba(59, 130, 246, 0.15)",
      accentCardBg: "rgba(59, 130, 246, 0.095)",
      accentBorder: "rgba(59, 130, 246, 0.32)",
      accentSubText: "#93C5FD",
      accentRing: "rgba(59, 130, 246, 0.24)",
      success: "#10B981",
      successSoft: "rgba(16, 185, 129, 0.14)",
      successBorder: "rgba(16, 185, 129, 0.30)",
      warning: "#F59E0B",
      warningSoft: "rgba(245, 158, 11, 0.14)",
      warningBorder: "rgba(245, 158, 11, 0.30)",
      danger: "#EF4444",
      dangerSoft: "rgba(239, 68, 68, 0.14)",
      dangerBorder: "rgba(239, 68, 68, 0.32)",
      trackBg: theme.colors.surface2,
      divider: theme.colors.border,
      subtleSurface: theme.colors.surface1,
      cardSurface: theme.colors.surface1,
      neutralChip: theme.colors.surface2,
    };
  }

  return {
    dark: false,
    accent: ACCENT.blue,
    accentSoft: ACCENT.blueSoft,
    accentCardBg: "rgba(37, 99, 235, 0.055)",
    accentBorder: ACCENT.blueBorder,
    accentSubText: "#1D4ED8",
    accentRing: ACCENT.blueTrack,
    success: ACCENT.emerald,
    successSoft: ACCENT.emeraldSoft,
    successBorder: ACCENT.emeraldBorder,
    warning: ACCENT.amber,
    warningSoft: ACCENT.amberSoft,
    warningBorder: ACCENT.amberBorder,
    danger: ACCENT.red,
    dangerSoft: ACCENT.redSoft,
    dangerBorder: ACCENT.redBorder,
    trackBg: theme.colors.surface2,
    divider: theme.colors.border,
    subtleSurface: theme.colors.surface1,
    cardSurface: theme.colors.surface1,
    neutralChip: theme.colors.surface2,
  };
}

export function getProviderAccent(provider: string): {
  solid: string;
  soft: string;
  border: string;
  label: string;
} {
  const p = provider.trim().toLowerCase();
  if (p === "antigravity") {
    return {
      solid: ACCENT.blue,
      soft: ACCENT.blueSoft,
      border: ACCENT.blueBorder,
      label: "Antigravity",
    };
  }
  if (p === "claude" || p.includes("anthropic")) {
    return {
      solid: ACCENT.claude,
      soft: ACCENT.claudeSoft,
      border: ACCENT.claudeBorder,
      label: "Claude",
    };
  }
  if (p === "codex") {
    return {
      solid: ACCENT.emerald,
      soft: ACCENT.emeraldSoft,
      border: ACCENT.emeraldBorder,
      label: "Codex",
    };
  }
  if (p) {
    return {
      solid: ACCENT.slate,
      soft: "rgba(100, 116, 139, 0.12)",
      border: "rgba(100, 116, 139, 0.25)",
      label: provider.charAt(0).toUpperCase() + provider.slice(1),
    };
  }
  return {
    solid: ACCENT.slateMid,
    soft: "rgba(100, 116, 139, 0.12)",
    border: "rgba(100, 116, 139, 0.25)",
    label: "Agent",
  };
}

export function TactileButton({
  onPress,
  disabled = false,
  style,
  children,
  accessibilityLabel,
}: {
  onPress: () => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
  accessibilityLabel?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        webStyle({
          cursor: disabled ? "not-allowed" : "pointer",
          transition: "transform 120ms cubic-bezier(0.22, 1, 0.36, 1), opacity 130ms ease, box-shadow 140ms ease",
        }),
        style,
        {
          opacity: disabled ? 0.5 : pressed ? 0.84 : 1,
          transform: [
            { translateY: pressed && !disabled ? 1 : 0 },
            { scale: pressed && !disabled ? 0.978 : 1 },
          ],
        },
      ]}
    >
      {children}
    </Pressable>
  );
}

/**
 * Compact V3 borderless tinted status pill matching paseo-context-dashboard TintedPill.
 */
export function TintedStatusBadge({
  label,
  color,
  backgroundColor,
  borderColor,
  dot = false,
  fontSize = 10,
}: {
  label: string;
  color: string;
  backgroundColor: string;
  borderColor?: string;
  dot?: boolean;
  fontSize?: number;
}) {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 4.5,
        paddingHorizontal: 7,
        paddingVertical: 2.2,
        borderRadius: 99,
        backgroundColor,
        borderWidth: borderColor ? 1 : 0,
        borderColor,
      }}
    >
      {dot ? (
        <View style={{ width: 5, height: 5, borderRadius: 2.5, backgroundColor: color }} />
      ) : null}
      <Text style={[{ fontSize, fontWeight: "600", color }, TABULAR_NUMS]}>{label}</Text>
    </View>
  );
}

function normalizeKnownVendor(provider: string): KnownVendor | null {
  const p = provider.trim().toLowerCase();
  if (p === "antigravity" || p.includes("antigravity") || p === "agy") return "antigravity";
  if (p === "claude" || p.includes("anthropic")) return "claude";
  if (p === "codex" || p.includes("openai")) return "codex";
  return null;
}

/**
 * V5 Geometric Vendor Micro-Badge — unified verbatim with paseo-context-dashboard V5.
 */
export function VendorBadge({
  provider,
  theme,
  size = "sm",
}: {
  provider: string;
  theme: PluginTheme;
  size?: "xs" | "sm";
}) {
  const known = normalizeKnownVendor(provider);
  const dark = isDarkTheme(theme);
  const tone = getProviderAccent(provider);
  const dims = size === "xs" ? { box: 16, icon: 10.5, radius: 4.5 } : { box: 18, icon: 11.5, radius: 5.5 };

  if (!known) {
    const trimmed = provider.trim();
    if (trimmed && typeof ProviderIcon === "function") {
      return (
        <View
          style={{
            width: dims.box,
            height: dims.box,
            borderRadius: dims.radius,
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          <ProviderIcon provider={trimmed} size={dims.icon} color={tone.solid} />
        </View>
      );
    }
    return (
      <View
        style={{
          width: 6,
          height: 6,
          borderRadius: 3,
          backgroundColor: tone.solid,
          flexShrink: 0,
        }}
      />
    );
  }

  const fillHex =
    known === "antigravity"
      ? dark ? "#60A5FA" : ACCENT.blue
      : known === "claude"
        ? dark ? "#EE875B" : ACCENT.claude
        : dark ? "#34D399" : ACCENT.emerald;

  return (
    <View
      style={[
        {
          width: dims.box,
          height: dims.box,
          borderRadius: dims.radius,
          backgroundColor: tone.soft,
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
        },
        Platform.OS === "web"
          ? webStyle({
              boxShadow: `inset 0 0 0 0.75px ${tone.border}, inset 0 1px 0 ${dark ? "rgba(255,255,255,0.08)" : "rgba(255,255,255,0.65)"}`,
            })
          : { borderWidth: 0.75, borderColor: tone.border },
      ]}
    >
      <Icon icon={makeVendorSvg(known, fillHex)} size={dims.icon} color={fillHex} />
    </View>
  );
}

/**
 * V5 provider indicator with crisp zero-<defs> geometric VendorBadge + muted text.
 */
export function ProviderDotLabel({
  provider,
  suffix,
  theme,
  fontSize = 10.5,
}: {
  provider: string;
  suffix?: string | null;
  theme: PluginTheme;
  fontSize?: number;
}) {
  const tone = getProviderAccent(provider);
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 5.5,
        flexShrink: 1,
        minWidth: 0,
      }}
    >
      <VendorBadge provider={provider} theme={theme} size="xs" />
      <Text
        numberOfLines={1}
        style={{
          fontSize,
          fontWeight: "600",
          color: theme.colors.foregroundMuted,
          flexShrink: 1,
        }}
      >
        {suffix ? `${tone.label} · ${suffix}` : tone.label}
      </Text>
    </View>
  );
}

/**
 * Compact hairline-divided KPI cell for the V3 3-column instrument telemetry card.
 */
export function HairlineMetricCell({
  dotColor,
  label,
  value,
  sub,
  valueColor,
  rightBorder = false,
  theme,
}: {
  dotColor: string;
  label: string;
  value: string;
  sub: string;
  valueColor?: string;
  rightBorder?: boolean;
  theme: PluginTheme;
}) {
  return (
    <View
      style={{
        flex: 1,
        minWidth: 0,
        paddingHorizontal: 9.5,
        paddingVertical: 8.5,
        borderRightWidth: rightBorder ? 1 : 0,
        borderRightColor: theme.colors.border,
        gap: 2,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
        <View
          style={{
            width: 5.5,
            height: 5.5,
            borderRadius: 3,
            backgroundColor: dotColor,
            flexShrink: 0,
          }}
        />
        <Text
          numberOfLines={1}
          style={{
            fontSize: 10,
            color: theme.colors.foregroundMuted,
            flex: 1,
          }}
        >
          {label}
        </Text>
      </View>
      <Text
        numberOfLines={1}
        style={[
          {
            fontSize: 13,
            fontWeight: "700",
            color: valueColor ?? theme.colors.foreground,
          },
          TABULAR_NUMS,
        ]}
      >
        {value}
      </Text>
      <Text
        numberOfLines={1}
        style={[
          {
            fontSize: 10,
            color: theme.colors.foregroundMuted,
          },
          TABULAR_NUMS,
        ]}
      >
        {sub}
      </Text>
    </View>
  );
}

/**
 * V5 Precision Recessed Segmented Step Bar — micro-well track with rounded specular segments
 * and subtle luminous active indicator.
 */
export function SegmentedStepBar({
  statuses,
  palette,
  height = 5.5,
  gap = 2.5,
}: {
  statuses: readonly StepStatus[];
  palette: ProgressPalette;
  height?: number;
  gap?: number;
}) {
  if (statuses.length === 0) return null;
  const pad = height >= 5 ? 2 : 1.5;
  const outerHeight = height + pad * 2;
  const outerRadius = Math.ceil(outerHeight / 2);
  const segRadius = Math.max(2, Math.round(height / 2));

  return (
    <View
      style={[
        {
          height: outerHeight,
          borderRadius: outerRadius,
          backgroundColor: palette.trackBg,
          padding: pad,
          flexDirection: "row",
          alignItems: "center",
          overflow: "hidden",
          gap,
        },
        webStyle({
          boxShadow: palette.dark
            ? "inset 0 1px 2px rgba(0, 0, 0, 0.34)"
            : "inset 0 1px 2px rgba(15, 23, 42, 0.075)",
        }),
      ]}
    >
      {statuses.map((status, idx) => {
        if (status === "in_progress") {
          return (
            <View
              key={idx}
              style={{
                flex: 1,
                height: "100%",
                borderRadius: segRadius,
                backgroundColor: palette.accentSoft,
                overflow: "hidden",
              }}
            >
              <View
                style={[
                  {
                    width: "58%",
                    height: "100%",
                    borderRadius: segRadius,
                    backgroundColor: palette.accent,
                  },
                  webStyle({
                    boxShadow: `0 0 8px ${palette.accentBorder}, inset 0 1px 0 rgba(255, 255, 255, 0.40)`,
                  }),
                ]}
              />
            </View>
          );
        }
        const fillColor =
          status === "done"
            ? palette.success
            : status === "failed"
              ? palette.danger
              : status === "skipped"
                ? withAlpha(palette.success, 0.35)
                : withAlpha(palette.divider, palette.dark ? 0.55 : 0.72);
        const isLit = status === "done" || status === "failed";
        return (
          <View
            key={idx}
            style={[
              {
                flex: 1,
                height: "100%",
                borderRadius: segRadius,
                backgroundColor: fillColor,
              },
              isLit
                ? webStyle({
                    boxShadow: "inset 0 1px 0 rgba(255, 255, 255, 0.34)",
                  })
                : undefined,
            ]}
          />
        );
      })}
    </View>
  );
}
