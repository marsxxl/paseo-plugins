import type { PluginTheme } from "@getpaseo/plugin";
import { Icon, ProviderIcon, useToast, type ToastApi } from "@getpaseo/plugin/client/ui";
import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Platform, Pressable, Text, View, type StyleProp, type TextStyle, type ViewProps, type ViewStyle } from "react-native";
import {
  isAntigravityProvider,
  isCompactionDrop,
  type ContextTrendPoint,
  type TrackedProvider,
} from "../shared/contracts.js";
import type { FontDensity } from "../shared/settings.js";
import { makeVendorSvg } from "./icons.js";
import { ensureDashboardMotionStyles, isWebDocumentDark, showCenterWebToast } from "./web.js";

export function useCenterToast(theme?: PluginTheme | null): ToastApi {
  const nativeToast = useToast();
  const themeRef = useRef<PluginTheme | null>(theme ?? null);
  themeRef.current = theme ?? null;
  return useMemo<ToastApi>(
    () => ({
      show(message, options) {
        if (
          showCenterWebToast(message, {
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
        if (showCenterWebToast(message, { variant: "error", theme: themeRef.current })) {
          return;
        }
        nativeToast.error(message);
      },
    }),
    [nativeToast],
  );
}

/**
 * V3 Paper Precision Instrument visual tokens calibrated for both Paseo Light (warm stone)
 * and Dark (neutral charcoal) themes — restrained monochrome skeleton + functional accents only.
 */
export const ACCENT = {
  blue: "#2563EB",
  blueSoft: "rgba(37, 99, 235, 0.085)",
  blueBorder: "rgba(37, 99, 235, 0.25)",
  emerald: "#0E9F6E",
  emeraldSoft: "rgba(14, 159, 110, 0.105)",
  emeraldBorder: "rgba(14, 159, 110, 0.26)",
  amber: "#D97706",
  amberSoft: "rgba(217, 119, 6, 0.115)",
  amberBorder: "rgba(217, 119, 6, 0.28)",
  claude: "#DC6B42",
  claudeSoft: "rgba(220, 107, 66, 0.105)",
  claudeBorder: "rgba(220, 107, 66, 0.28)",
  red: "#DC2626",
  redSoft: "rgba(220, 38, 38, 0.105)",
  redBorder: "rgba(220, 38, 38, 0.28)",
  slate: "#475569",
  slateMid: "#64748B",
  slateLight: "#94A3B8",
  sky: "#60A5FA",
  skyStrong: "#0284C7",
  skySoft: "rgba(2, 132, 199, 0.095)",
  skyBorder: "rgba(2, 132, 199, 0.25)",
  teal: "#0D9488",
  tealSoft: "rgba(13, 148, 136, 0.11)",
  tealBorder: "rgba(13, 148, 136, 0.28)",
  indigo: "#4F46E5",
  orange: "#EA580C",
  purple: "#7C3AED",
  purpleSoft: "rgba(124, 58, 237, 0.11)",
  violet: "#64748B",
  violetSoft: "rgba(100, 116, 139, 0.12)",
  cyan: "#60A5FA",
  cyanSoft: "rgba(96, 165, 250, 0.12)",
} as const;

export const TABULAR_NUMS: TextStyle = {
  fontVariant: ["tabular-nums"],
};

export interface TypeScale {
  hero: number;
  heroUnit: number;
  kpi: number;
  pageTitle: number;
  section: number;
  body: number;
  sub: number;
  micro: number;
  pad: number;
  gap: number;
  cardPad: number;
  popoverWidth: number;
  speedPopoverWidth: number;
}

const TYPE_SCALES: Record<FontDensity, TypeScale> = {
  compact: {
    hero: 22,
    heroUnit: 11,
    kpi: 19,
    pageTitle: 15,
    section: 12,
    body: 11.5,
    sub: 10.5,
    micro: 9.5,
    pad: 12,
    gap: 8.5,
    cardPad: 9,
    popoverWidth: 344,
    speedPopoverWidth: 332,
  },
  standard: {
    hero: 24,
    heroUnit: 11.5,
    kpi: 20.5,
    pageTitle: 16.5,
    section: 12.5,
    body: 12,
    sub: 11,
    micro: 10,
    pad: 13,
    gap: 9.5,
    cardPad: 10,
    popoverWidth: 354,
    speedPopoverWidth: 344,
  },
  comfortable: {
    hero: 26,
    heroUnit: 12.5,
    kpi: 22,
    pageTitle: 17.5,
    section: 13.5,
    body: 13,
    sub: 11.5,
    micro: 10.5,
    pad: 14,
    gap: 10.5,
    cardPad: 11,
    popoverWidth: 362,
    speedPopoverWidth: 354,
  },
};

export function getTypeScale(density: FontDensity): TypeScale {
  return TYPE_SCALES[density] ?? TYPE_SCALES.compact;
}

export function normalizeTrackedProvider(provider: string | null | undefined): TrackedProvider | null {
  if (!provider) return null;
  if (isAntigravityProvider(provider)) return "antigravity";
  const p = provider.toLowerCase().trim();
  if (p === "claude" || p.includes("anthropic")) return "claude";
  if (p === "codex" || p.includes("openai")) return "codex";
  return null;
}

export function providerAccent(provider: string): { solid: string; soft: string; border: string; label: string } {
  if (isAntigravityProvider(provider)) {
    return { solid: ACCENT.blue, soft: ACCENT.blueSoft, border: ACCENT.blueBorder, label: "Antigravity" };
  }
  const p = provider.toLowerCase().trim();
  if (p === "claude") {
    return { solid: ACCENT.claude, soft: ACCENT.claudeSoft, border: ACCENT.claudeBorder, label: "Claude" };
  }
  if (p === "codex") {
    return { solid: ACCENT.emerald, soft: ACCENT.emeraldSoft, border: ACCENT.emeraldBorder, label: "Codex" };
  }
  if (p === "muse") {
    return {
      solid: ACCENT.purple,
      soft: ACCENT.purpleSoft,
      border: "rgba(124, 58, 237, 0.28)",
      label: "Muse",
    };
  }
  if (p === "hoplite") {
    return { solid: ACCENT.amber, soft: ACCENT.amberSoft, border: ACCENT.amberBorder, label: "Hoplite" };
  }
  if (p === "hermes") {
    return { solid: ACCENT.teal, soft: ACCENT.tealSoft, border: ACCENT.tealBorder, label: "Hermes" };
  }
  if (p === "fx") {
    return {
      solid: ACCENT.indigo,
      soft: "rgba(79, 70, 229, 0.105)",
      border: "rgba(79, 70, 229, 0.26)",
      label: "FX",
    };
  }
  if (p === "goose") {
    return {
      solid: ACCENT.orange,
      soft: "rgba(234, 88, 12, 0.105)",
      border: "rgba(234, 88, 12, 0.26)",
      label: "Goose",
    };
  }
  if (p === "opencode") {
    return { solid: ACCENT.skyStrong, soft: ACCENT.skySoft, border: ACCENT.skyBorder, label: "OpenCode" };
  }
  if (p === "cursor") {
    return { solid: ACCENT.slate, soft: ACCENT.violetSoft, border: "rgba(100, 116, 139, 0.28)", label: "Cursor" };
  }
  if (p === "copilot") {
    return { solid: ACCENT.skyStrong, soft: ACCENT.skySoft, border: ACCENT.skyBorder, label: "Copilot" };
  }
  return { solid: ACCENT.slate, soft: ACCENT.violetSoft, border: "rgba(100, 116, 139, 0.25)", label: provider };
}

export function cacheHitTone(pct: number | null): { fg: string; bg: string } {
  if (pct === null) return { fg: ACCENT.blue, bg: ACCENT.blueSoft };
  if (pct >= 80) return { fg: ACCENT.emerald, bg: ACCENT.emeraldSoft };
  if (pct >= 50) return { fg: ACCENT.blue, bg: ACCENT.blueSoft };
  return { fg: ACCENT.amber, bg: ACCENT.amberSoft };
}

export function contextHealthTone(usedPct: number): { fg: string; bg: string; border: string } {
  if (usedPct >= 85) return { fg: ACCENT.red, bg: ACCENT.redSoft, border: ACCENT.redBorder };
  if (usedPct >= 75) return { fg: ACCENT.amber, bg: ACCENT.amberSoft, border: ACCENT.amberBorder };
  if (usedPct >= 50) return { fg: ACCENT.blue, bg: ACCENT.blueSoft, border: ACCENT.blueBorder };
  return { fg: ACCENT.skyStrong, bg: ACCENT.skySoft, border: ACCENT.skyBorder };
}

/**
 * 5-state optical vial scale aligned with the instrument ruler ticks (50% / 75%):
 * - low       (0–49%):  Ice sky-cyan — plenty of headroom
 * - mid       (50–74%): Steady cobalt — deep active session (aligns with 50% mid tick)
 * - warn      (75–84%): Warm amber — prepare to compact (aligns with 75% upper tick)
 * - crit      (>=85%):  Crimson glow — critical ceiling, compact now
 * - compacted (event):  Emerald relief — freshly compacted (<55% within 3 requests of drop)
 */
export type VialTone = "low" | "mid" | "warn" | "crit" | "compacted";

export interface VialPalette {
  top: string;
  mid: string;
  deep: string;
  wave: string;
  meniscus: string;
  bubble: string;
  aura: string;
  accent: string;
  borderLight: string;
  borderDark: string;
}

export const VIAL_PALETTES: Record<VialTone, VialPalette> = {
  low: {
    top: "#38BDF8",
    mid: "#0EA5E9",
    deep: "#0369A1",
    wave: "#38BDF8",
    meniscus: "#BAE6FD",
    bubble: "#E0F2FE",
    aura: "#38BDF8",
    accent: "#0284C7",
    borderLight: "#B3BFC4",
    borderDark: "rgba(226,232,240,0.38)",
  },
  mid: {
    top: "#60A5FA",
    mid: "#2563EB",
    deep: "#1E3A8A",
    wave: "#60A5FA",
    meniscus: "#BFDBFE",
    bubble: "#DBEAFE",
    aura: "#3B82F6",
    accent: "#2563EB",
    borderLight: "#B7B3A6",
    borderDark: "rgba(226,232,240,0.40)",
  },
  warn: {
    top: "#FBBF24",
    mid: "#D97706",
    deep: "#92400E",
    wave: "#FBBF24",
    meniscus: "#FEF3C7",
    bubble: "#FEF3C7",
    aura: "#F59E0B",
    accent: "#D97706",
    borderLight: "#CBB07E",
    borderDark: "rgba(251,191,36,0.58)",
  },
  crit: {
    top: "#FB7185",
    mid: "#DC2626",
    deep: "#991B1B",
    wave: "#FB7185",
    meniscus: "#FECDD3",
    bubble: "#FFE4E6",
    aura: "#EF4444",
    accent: "#DC2626",
    borderLight: "#D69499",
    borderDark: "rgba(248,113,113,0.66)",
  },
  compacted: {
    top: "#34D399",
    mid: "#0E9F6E",
    deep: "#065F46",
    wave: "#34D399",
    meniscus: "#A7F3D0",
    bubble: "#D1FAE5",
    aura: "#10B981",
    accent: "#0E9F6E",
    borderLight: "#8DC8AF",
    borderDark: "rgba(52,211,153,0.60)",
  },
};

/**
 * Detect /compact or auto-compaction drops in the per-request context trend.
 */
export function detectCompactionIndices(trend: readonly ContextTrendPoint[]): number[] {
  const indices: number[] = [];
  for (let i = 1; i < trend.length; i += 1) {
    const prev = trend[i - 1];
    const cur = trend[i];
    if (!prev || !cur) continue;
    if (cur.isCompaction === true || isCompactionDrop(prev.totalTokens, cur.totalTokens)) {
      indices.push(i);
    }
  }
  return indices;
}

export function isRecentlyCompacted(
  trend: readonly ContextTrendPoint[],
  usedPct: number,
): boolean {
  if (usedPct >= 55 || trend.length < 2) return false;
  const indices = detectCompactionIndices(trend);
  if (indices.length === 0) return false;
  const lastIdx = indices[indices.length - 1]!;
  return trend.length - 1 - lastIdx <= 3;
}

export function resolveVialTone(usedPct: number, recentlyCompacted: boolean): VialTone {
  if (usedPct >= 85) return "crit";
  if (usedPct >= 75) return "warn";
  if (recentlyCompacted && usedPct < 55) return "compacted";
  if (usedPct >= 50) return "mid";
  return "low";
}

function parseColorLuminance(color: string | undefined): number | null {
  if (!color) return null;
  const s = color.trim().toLowerCase();
  let r: number | null = null;
  let g: number | null = null;
  let b: number | null = null;

  if (s.startsWith("#")) {
    const hex = s.slice(1);
    if (hex.length === 3 || hex.length === 4) {
      r = parseInt(hex[0]! + hex[0]!, 16);
      g = parseInt(hex[1]! + hex[1]!, 16);
      b = parseInt(hex[2]! + hex[2]!, 16);
    } else if (hex.length >= 6) {
      r = parseInt(hex.slice(0, 2), 16);
      g = parseInt(hex.slice(2, 4), 16);
      b = parseInt(hex.slice(4, 6), 16);
    }
  } else {
    const rgb = s.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/);
    if (rgb) {
      r = Number(rgb[1]);
      g = Number(rgb[2]);
      b = Number(rgb[3]);
    } else {
      const hsl = s.match(/hsla?\(\s*[\d.]+[a-z]*[,\s]+[\d.]+%[,\s]+([\d.]+)%/);
      if (hsl) {
        const l = Number(hsl[1]);
        return Number.isFinite(l) ? l / 100 : null;
      }
    }
  }
  if (r === null || g === null || b === null || !Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) {
    return null;
  }
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

/**
 * Robustly detect ANY dark theme (OLED black, charcoal, warm dark, Nord, Dracula, hsl/rgb/hex)
 * by checking surface0/surface1 luminance and falling back to foreground brightness.
 */
export function isDarkTheme(theme: PluginTheme): boolean {
  const s0 = parseColorLuminance(theme.colors.surface0);
  if (s0 !== null) return s0 < 0.48;
  const s1 = parseColorLuminance(theme.colors.surface1);
  if (s1 !== null) return s1 < 0.48;
  const fg = parseColorLuminance(theme.colors.foreground);
  if (fg !== null) return fg > 0.52;
  const mode = (theme as { mode?: unknown }).mode;
  if (mode === "dark") return true;
  if (mode === "light") return false;
  const webDark = isWebDocumentDark();
  if (webDark !== null) return webDark;
  return false;
}

/**
 * Theme-native recessed optical instrument well colors:
 * - Light theme: warm recessed stone (#EDEAE2) that blends harmoniously with Paseo warm paper.
 * - Dark themes (all variants): adapts natively to theme.colors.surface0 so the frosted-glass vial
 *   chamber & luminous liquid stand out crisply across OLED black, charcoal, slate, warm dark, etc.
 */
export function getInstrumentWellColors(theme: PluginTheme, tone: VialTone) {
  const dark = isDarkTheme(theme);
  const palette = VIAL_PALETTES[tone];
  if (dark) {
    return {
      isDark: true,
      wellBg: theme.colors.surface0,
      wellBorder:
        tone === "crit"
          ? "rgba(248,113,113,0.46)"
          : tone === "warn"
            ? "rgba(251,191,36,0.40)"
            : tone === "compacted"
              ? "rgba(52,211,153,0.40)"
              : theme.colors.border,
      labelMuted: "#A5AAB8",
      pctAccent: palette.top,
      divider: "rgba(255,255,255,0.12)",
      tickLine: "rgba(255,255,255,0.36)",
      tickMinor: "rgba(255,255,255,0.18)",
      tickText: "#B8BDC9",
      innerEtch: "rgba(255,255,255,0.22)",
    };
  }
  return {
    isDark: false,
    wellBg: "#EDEAE2",
    wellBorder: "#E1DDD3",
    labelMuted: "#76736A",
    pctAccent: palette.accent,
    divider: "#DDD9CE",
    tickLine: "#B9B5A8",
    tickMinor: "#D1CDC2",
    tickText: "#7A776E",
    innerEtch: "rgba(118,115,106,0.24)",
  };
}

/**
 * Attach web-only CSS properties (boxShadow, backdropFilter, transition, cursor) safely
 * while keeping iOS/Android native ViewStyle 100% clean.
 */
export function webStyle(css: Record<string, string | number | undefined>): ViewStyle {
  if (Platform.OS !== "web") return {};
  return css as unknown as ViewStyle;
}

/**
 * V5 0.75px Optical Hairline Card Surface:
 * Combines subtle layered ambient elevation, 0.75px optical outline, and top specular inner highlight
 * on web/Electron, falling back cleanly to 1px border on native mobile.
 */
export function getOpticalCardStyle(
  theme: PluginTheme,
  opts?: { radius?: number; borderColor?: string; elevated?: boolean },
): ViewStyle {
  const dark = isDarkTheme(theme);
  const radius = opts?.radius ?? 14;
  const customBorder = opts?.borderColor;
  if (Platform.OS !== "web") {
    return {
      borderRadius: radius,
      backgroundColor: theme.colors.surface1,
      borderWidth: 1,
      borderColor: customBorder ?? theme.colors.border,
    };
  }
  const hairline = customBorder ?? (dark ? "rgba(218, 230, 255, 0.095)" : "rgba(23, 22, 21, 0.09)");
  const topSpec = dark ? "rgba(255, 255, 255, 0.075)" : "rgba(255, 255, 255, 0.92)";
  const ambient = dark
    ? "0 1px 3px rgba(0, 0, 0, 0.26), 0 6px 16px -6px rgba(0, 0, 0, 0.36)"
    : "0 1px 2px rgba(23, 22, 21, 0.032), 0 5px 14px -6px rgba(23, 22, 21, 0.06)";
  const bg =
    opts?.elevated === false
      ? theme.colors.surface1
      : dark
        ? theme.colors.surface1
        : "#FFFFFF";
  return {
    borderRadius: radius,
    backgroundColor: bg,
    borderWidth: 0,
    ...webStyle({
      boxShadow: `${ambient}, 0 0 0 0.75px ${hairline}, inset 0 1px 0 ${topSpec}`,
      transition: "box-shadow 180ms ease, border-color 180ms ease",
    }),
  };
}

/**
 * Subtle machined recessed inner shadow for OpticalVial instrument wells on web.
 */
export function getOpticalWellStyle(theme: PluginTheme): ViewStyle {
  const dark = isDarkTheme(theme);
  return webStyle({
    boxShadow: dark
      ? "inset 0 2px 6px rgba(0, 0, 0, 0.34)"
      : "inset 0 1.5px 4px rgba(23, 22, 21, 0.065)",
  });
}

/**
 * Crisp elevated pill micro-shadow (for SegmentedControl active thumb & tactile chips).
 */
export function getOpticalPillShadow(theme: PluginTheme): ViewStyle {
  const dark = isDarkTheme(theme);
  return webStyle({
    boxShadow: dark
      ? "0 2px 6px rgba(0, 0, 0, 0.34), 0 0 0 0.5px rgba(255, 255, 255, 0.08), inset 0 1px 0 rgba(255, 255, 255, 0.11)"
      : "0 1px 2.5px rgba(23, 22, 21, 0.085), 0 0 0 0.5px rgba(23, 22, 21, 0.07), inset 0 1px 0 rgba(255, 255, 255, 0.92)",
  });
}

/**
 * Crisp opaque sticky toolbar veil when scrolled > 6px (zero backdrop-filter GPU cost).
 */
export function getStickyToolbarStyle(theme: PluginTheme, scrolled: boolean): ViewStyle {
  if (Platform.OS !== "web" || !scrolled) return {};
  const dark = isDarkTheme(theme);
  return webStyle({
    backgroundColor: theme.colors.surface0,
    boxShadow: dark
      ? "0 8px 20px -12px rgba(0, 0, 0, 0.62), inset 0 -1px 0 rgba(218, 230, 255, 0.085)"
      : "0 8px 18px -12px rgba(23, 22, 21, 0.16), inset 0 -1px 0 rgba(23, 22, 21, 0.085)",
  });
}

const WEB_TACTILE_PROPS = (
  Platform.OS === "web" ? { dataSet: { ctxTactile: "1" } } : {}
) as Record<string, unknown>;

/**
 * Zero-idle-power Odometer numeral readout (inspired by dinggao.design KPI odometer).
 * Only digits that actually change since the previous render run a single 210ms CSS
 * compositor vertical roll; initial mount and idle states render static text at 0% CPU.
 */
export const OdometerText = memo(function OdometerText({
  value,
  style,
}: {
  value: string;
  style?: StyleProp<TextStyle>;
}) {
  const isWeb = Platform.OS === "web";
  const lastCommittedRef = useRef<string>(value);
  const [anim, setAnim] = useState<{
    prev: string | null;
    dir: "up" | "down";
    slot: "a" | "b";
    animating: boolean;
  }>({ prev: null, dir: "up", slot: "a", animating: false });

  useEffect(() => {
    if (isWeb) ensureDashboardMotionStyles();
  }, [isWeb]);

  useEffect(() => {
    const prevValue = lastCommittedRef.current;
    if (!isWeb || prevValue === value) {
      lastCommittedRef.current = value;
      return;
    }
    lastCommittedRef.current = value;
    const prevNum = Number(prevValue.replace(/[^0-9.-]/g, ""));
    const nextNum = Number(value.replace(/[^0-9.-]/g, ""));
    const nextDir: "up" | "down" =
      Number.isFinite(prevNum) && Number.isFinite(nextNum) && prevNum !== nextNum
        ? nextNum >= prevNum
          ? "up"
          : "down"
        : "up";
    setAnim((cur) => ({
      prev: prevValue,
      dir: nextDir,
      slot: cur.slot === "a" ? "b" : "a",
      animating: true,
    }));
    const timer = setTimeout(() => {
      setAnim((cur) => (cur.animating ? { ...cur, animating: false } : cur));
    }, 240);
    return () => clearTimeout(timer);
  }, [isWeb, value]);

  if (!isWeb) {
    return <Text style={[style, TABULAR_NUMS]}>{value}</Text>;
  }

  const chars = [...value];
  const prevChars = anim.prev !== null ? [...anim.prev] : null;
  const offsetDelta = prevChars ? chars.length - prevChars.length : 0;
  const animToken = `${anim.dir}-${anim.slot}`;

  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "baseline",
        overflow: "hidden",
      }}
    >
      {chars.map((ch, idx) => {
        const isDigit = ch >= "0" && ch <= "9";
        const prevIdx = idx - offsetDelta;
        const prevCh = prevChars && prevIdx >= 0 && prevIdx < prevChars.length ? prevChars[prevIdx] : null;
        const shouldFlip = anim.animating && isDigit && prevCh !== ch;
        const flipProps = (
          shouldFlip ? { dataSet: { ctxOdo: animToken } } : {}
        ) as Partial<ViewProps>;
        return (
          <View
            key={`${idx}-${isDigit ? "d" : ch}`}
            {...flipProps}
            style={{ overflow: "hidden" }}
          >
            <Text style={[style, TABULAR_NUMS]}>{ch}</Text>
          </View>
        );
      })}
    </View>
  );
});

/**
 * Tactile cross-platform button with crisp mechanical press travel and shadow convergence.
 */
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
      {...WEB_TACTILE_PROPS}
      style={({ pressed }) => [
        webStyle({
          cursor: disabled ? "not-allowed" : "pointer",
          transition: "transform 120ms cubic-bezier(0.22, 1, 0.36, 1), opacity 130ms ease, box-shadow 140ms ease",
        }),
        style,
        {
          opacity: disabled ? 0.48 : pressed ? 0.84 : 1,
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
 * V5 Luma-grade Geometric Vendor Micro-Badge:
 * Crisp zero-<defs> vector logo inside a subtle specular-highlighted micro-tile.
 */
export function VendorBadge({
  provider,
  theme,
  size = "sm",
}: {
  provider: TrackedProvider | string;
  theme: PluginTheme;
  size?: "xs" | "sm" | "md" | "lg";
}) {
  const tracked = normalizeTrackedProvider(provider);
  const dark = isDarkTheme(theme);
  const tone = providerAccent(provider);

  const dims =
    size === "lg"
      ? { box: 32, icon: 17, radius: 10 }
      : size === "md"
        ? { box: 24, icon: 14, radius: 7.5 }
        : size === "sm"
          ? { box: 19, icon: 11.5, radius: 6 }
          : { box: 14, icon: 12.5, radius: 4 };

  if (!tracked) {
    const trimmed = typeof provider === "string" ? provider.trim() : "";
    if (trimmed && trimmed.toLowerCase() !== "unknown" && typeof ProviderIcon === "function") {
      if (size === "xs") {
        return (
          <View
            style={{
              width: dims.box,
              height: dims.box,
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
          style={[
            {
              width: dims.box,
              height: dims.box,
              borderRadius: dims.radius,
              backgroundColor: tone.soft,
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
              borderWidth: Platform.OS === "web" ? 0 : 1,
              borderColor: tone.border,
            },
            webStyle({
              boxShadow: dark
                ? `inset 0 1px 0 rgba(255,255,255,0.11), inset 0 0 0 0.75px ${tone.border}`
                : `inset 0 1px 0 rgba(255,255,255,0.68), inset 0 0 0 0.75px ${tone.border}`,
            }),
          ]}
        >
          <ProviderIcon provider={trimmed} size={dims.icon} color={tone.solid} />
        </View>
      );
    }
    const dotSize = size === "lg" ? 9 : size === "md" ? 7.5 : 6;
    return (
      <View
        style={{
          width: dotSize,
          height: dotSize,
          borderRadius: dotSize / 2,
          backgroundColor: tone.solid,
          flexShrink: 0,
        }}
      />
    );
  }

  const fillHex =
    tracked === "antigravity"
      ? dark
        ? "#60A5FA"
        : "#2563EB"
      : tracked === "claude"
        ? dark
          ? "#EE875B"
          : "#DC6B42"
        : dark
          ? "#34D399"
          : "#0E9F6E";

  const svgIcon = makeVendorSvg(tracked, fillHex);

  if (size === "xs") {
    return (
      <View
        style={{
          width: dims.box,
          height: dims.box,
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
        }}
      >
        <Icon icon={svgIcon} size={dims.icon} color={fillHex} />
      </View>
    );
  }

  const tileBg =
    tracked === "antigravity"
      ? dark
        ? "rgba(96, 165, 250, 0.14)"
        : "rgba(37, 99, 235, 0.085)"
      : tracked === "claude"
        ? dark
          ? "rgba(238, 135, 91, 0.15)"
          : "rgba(220, 107, 66, 0.10)"
        : dark
          ? "rgba(52, 211, 153, 0.14)"
          : "rgba(14, 159, 110, 0.095)";

  const tileBorder =
    tracked === "antigravity"
      ? dark
        ? "rgba(96, 165, 250, 0.30)"
        : "rgba(37, 99, 235, 0.22)"
      : tracked === "claude"
        ? dark
          ? "rgba(238, 135, 91, 0.32)"
          : "rgba(220, 107, 66, 0.25)"
        : dark
          ? "rgba(52, 211, 153, 0.30)"
          : "rgba(14, 159, 110, 0.24)";

  return (
    <View
      style={[
        {
          width: dims.box,
          height: dims.box,
          borderRadius: dims.radius,
          backgroundColor: tileBg,
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
          borderWidth: Platform.OS === "web" ? 0 : 1,
          borderColor: tileBorder,
        },
        webStyle({
          boxShadow: dark
            ? `inset 0 1px 0 rgba(255,255,255,0.11), inset 0 0 0 0.75px ${tileBorder}`
            : `inset 0 1px 0 rgba(255,255,255,0.68), inset 0 0 0 0.75px ${tileBorder}`,
        }),
      ]}
    >
      <Icon icon={svgIcon} size={dims.icon} color={fillHex} />
    </View>
  );
}

/**
 * Compact tinted status pill with optional leading indicator dot.
 */
export function TintedPill({
  label,
  color,
  backgroundColor,
  borderColor,
  dot = false,
  fontSize = 10.5,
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

/**
 * V5 Quiet Provider Indicator: geometric vendor vector glyph + crisp typography
 * for popover headers and frameless hero eyebrows.
 */
export function ProviderDotLabel({
  provider,
  suffix,
  theme,
  fontSize = 10.5,
}: {
  provider: TrackedProvider | string;
  suffix?: string | null;
  theme: PluginTheme;
  fontSize?: number;
}) {
  const tone = providerAccent(provider);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 5, flexShrink: 1, minWidth: 0 }}>
      <VendorBadge provider={provider} theme={theme} size="xs" />
      <Text
        numberOfLines={1}
        style={{ fontSize, fontWeight: "500", color: theme.colors.foregroundMuted, flexShrink: 1 }}
      >
        {suffix ? `${tone.label} · ${suffix}` : tone.label}
      </Text>
    </View>
  );
}

export function ProviderPill({
  provider,
  theme,
  fontSize = 10.5,
}: {
  provider: TrackedProvider | string;
  theme: PluginTheme;
  fontSize?: number;
}) {
  const tone = providerAccent(provider);
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 5.5,
      }}
    >
      <VendorBadge provider={provider} theme={theme} size="sm" />
      <Text style={{ fontSize, fontWeight: "600", color: theme.colors.foreground }}>
        {tone.label}
      </Text>
    </View>
  );
}
