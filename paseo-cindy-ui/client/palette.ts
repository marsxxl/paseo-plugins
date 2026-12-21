import type { PluginTheme } from "@getpaseo/plugin";
import type { CindyStrings } from "./i18n";

/**
 * Cindy absolute reasoning-effort tier colors (theme-invariant by design:
 * purple #8B5CF6 is reserved strictly for true top tiers like max/ultra;
 * a model whose ceiling is `high` stops at blue #3B82F6).
 */
export const EFFORT_TIER_COLORS = {
  off: "#8B8B86",
  minimal: "#2AAE5B",
  low: "#2AAE5B",
  medium: "#14B8A6",
  high: "#3B82F6",
  xhigh: "#4F46E5",
  max: "#8B5CF6",
  ultra: "#8B5CF6",
} as const;

export type EffortTierKey = keyof typeof EFFORT_TIER_COLORS;

/** Registered Cindy functional colors (light/dark invariant where applicable). */
export const CINDY_COLORS = {
  thinkingOrange: "#EA6B17",
  statusDone: "#2AAE5B",
  statusAwaiting: "#19D2C1",
  statusWaiting: "#3E74D1",
  statusWaitingDark: "#74A8FF",
  statusError: "#D91F37",
  favoriteStarLight: "#D99A06",
  favoriteStarDark: "#E8B425",
  fastAccent: "#3B9EFF",
  engineClaude: "#DC6B42",
  engineClaudeDark: "#EE875B",
  engineCodex: "#5B8DEF",
  engineCodexDark: "#7DA6FF",
  engineOpenCode: "#211E1E",
  engineOpenCodeDark: "#E6E3E0",
  enginePi: "#8B5CF6",
  enginePiDark: "#A78BFA",
  engineGemini: "#4285F4",
  engineGeminiDark: "#60A5FA",
  engineAntigravity: "#4285F4",
  engineAntigravityDark: "#60A5FA",
  engineFx: "#F97316",
  engineFxDark: "#FB923C",
  engineGoose: "#0EA5E9",
  engineGooseDark: "#38BDF8",
  engineHermes: "#10B981",
  engineHermesDark: "#34D399",
  engineHoplite: "#D97706",
  engineHopliteDark: "#FBBF24",
  engineMuse: "#EC4899",
  engineMuseDark: "#F472B6",
  quotaWarn: "#F3A115",
  quotaCrit: "#EF4444",
} as const;

export function parseColorToRgb(color: string): [number, number, number] | null {
  const trimmed = color.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) {
    return [
      Number.parseInt(trimmed.slice(1, 3), 16),
      Number.parseInt(trimmed.slice(3, 5), 16),
      Number.parseInt(trimmed.slice(5, 7), 16),
    ];
  }
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    return [
      Number.parseInt(trimmed[1] + trimmed[1], 16),
      Number.parseInt(trimmed[2] + trimmed[2], 16),
      Number.parseInt(trimmed[3] + trimmed[3], 16),
    ];
  }
  const rgbMatch = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(trimmed);
  if (rgbMatch) {
    return [Number(rgbMatch[1]), Number(rgbMatch[2]), Number(rgbMatch[3])];
  }
  return null;
}

export function isDarkTheme(theme: PluginTheme): boolean {
  const rgb = parseColorToRgb(theme.colors.surface0);
  if (!rgb) return true;
  const luminance = (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255;
  return luminance < 0.5;
}

export function withAlpha(color: string, alpha: number): string {
  const rgb = parseColorToRgb(color);
  const clamped = Math.max(0, Math.min(1, alpha));
  if (!rgb) return color;
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${clamped.toFixed(3)})`;
}

export function hexLerp(a: string, b: string, t: number): string {
  const pa = parseColorToRgb(a);
  const pb = parseColorToRgb(b);
  if (!pa || !pb) return a;
  const k = Math.max(0, Math.min(1, t));
  return `#${pa
    .map((v, i) => Math.round(v + (pb[i] - v) * k).toString(16).padStart(2, "0"))
    .join("")}`.toUpperCase();
}

export interface EffortStopInput {
  readonly id?: string | null;
  readonly label?: string | null;
}

function classifyEffortToken(raw: string | null | undefined): EffortTierKey | null {
  if (!raw) return null;
  // Strip parenthetical annotations such as "(max 32k)" so "High (max 32k)" stays "high"
  // rather than being misclassified as "max" purple.
  const stripped = raw.replace(/\([^)]*\)|（[^）]*）/g, " ").trim().toLowerCase();
  if (!stripped) return null;
  const compact = stripped.replace(/[\s_-]+/g, "");
  const words = stripped.split(/[\s_/-]+/).filter(Boolean);

  if (
    compact === "none" ||
    compact === "off" ||
    compact === "disabled" ||
    compact === "0" ||
    compact === "关闭" ||
    compact === "无" ||
    words.includes("off") ||
    words.includes("none") ||
    words.includes("disabled")
  ) {
    return "off";
  }
  if (
    compact === "xhigh" ||
    compact === "extrahigh" ||
    compact === "veryhigh" ||
    words.includes("xhigh") ||
    compact.includes("extrahigh") ||
    compact.includes("veryhigh") ||
    stripped.includes("极高") ||
    stripped.includes("超高")
  ) {
    return "xhigh";
  }
  if (
    compact === "ultra" ||
    compact === "max" ||
    compact === "maximum" ||
    words.includes("ultra") ||
    words.includes("max") ||
    words.includes("maximum") ||
    stripped.includes("最高") ||
    stripped.includes("极限")
  ) {
    return "max";
  }
  if (
    compact === "high" ||
    words.includes("high") ||
    compact === "高" ||
    words.includes("depth") ||
    words.includes("deep")
  ) {
    return "high";
  }
  if (
    compact === "minimal" ||
    compact === "min" ||
    compact === "lite" ||
    words.includes("minimal") ||
    words.includes("min") ||
    words.includes("lite") ||
    stripped.includes("极低")
  ) {
    return "minimal";
  }
  if (
    compact === "low" ||
    words.includes("low") ||
    compact === "低" ||
    words.includes("fast") ||
    words.includes("quick")
  ) {
    return "low";
  }
  if (
    compact === "medium" ||
    compact === "med" ||
    compact === "balanced" ||
    words.includes("medium") ||
    words.includes("med") ||
    words.includes("balanced") ||
    compact === "中"
  ) {
    return "medium";
  }
  return null;
}

/**
 * Normalize an arbitrary Paseo thinking option id/label into Cindy's absolute tier key.
 * Inspects `id` first and falls back to `label` so e.g. `("off", "Off")` -> `"off"`
 * and `("high", "High (max 32k)")` -> `"high"`.
 */
export function classifyEffortTier(
  idOrLabel: string | null | undefined,
  label?: string | null | undefined,
): EffortTierKey {
  const fromId = classifyEffortToken(idOrLabel);
  if (fromId !== null) return fromId;
  const fromLabel = classifyEffortToken(label);
  if (fromLabel !== null) return fromLabel;
  return "medium";
}

export function effortTierColor(
  idOrLabel: string | null | undefined,
  label?: string | null | undefined,
): string {
  return EFFORT_TIER_COLORS[classifyEffortTier(idOrLabel, label)];
}

function stopTierColor(stop: string | EffortStopInput | undefined): string {
  if (!stop) return EFFORT_TIER_COLORS.medium;
  if (typeof stop === "string") return effortTierColor(stop);
  return effortTierColor(stop.id, stop.label);
}

export function effortTierColorAt(
  stops: readonly (string | EffortStopInput)[],
  position: number,
): string {
  if (stops.length === 0) return EFFORT_TIER_COLORS.medium;
  const clamped = Math.max(0, Math.min(stops.length - 1, position));
  const i = Math.floor(clamped);
  const j = Math.min(stops.length - 1, i + 1);
  return hexLerp(stopTierColor(stops[i]), stopTierColor(stops[j]), clamped - i);
}

export function formatShortEffortLabel(
  idOrLabel: string | null | undefined,
  strings: CindyStrings,
  label?: string | null | undefined,
): string {
  if (!idOrLabel && !label) return "";
  const norm = (idOrLabel ?? label ?? "").toLowerCase().trim();
  if (norm === "default") return strings.defaultEffortSuffix;
  const tier = classifyEffortTier(idOrLabel, label);
  switch (tier) {
    case "off":
      return strings.effortOff;
    case "minimal":
      return strings.effortMinimal;
    case "low":
      return strings.effortLow;
    case "medium":
      return strings.effortMedium;
    case "high":
      return strings.effortHigh;
    case "xhigh":
      return strings.effortXHigh;
    case "max":
    case "ultra":
      return strings.effortMax;
  }
}

export interface CindySurfaceTokens {
  dark: boolean;
  sidebarBg: string;
  panelBg: string;
  cardBg: string;
  hoverBg: string;
  selectedBg: string;
  selectedAccentBg: string;
  selectedAccentBorder: string;
  chipBg: string;
  border: string;
  borderStrong: string;
  textEmphasis: string;
  textPrimary: string;
  textSecondary: string;
  textTertiary: string;
  ctaBg: string;
  ctaFg: string;
  sliderTrack: string;
  favoriteStar: string;
}

/**
 * Derive Cindy's translucent ink-ladder tokens strictly from Paseo's active `theme.colors`,
 * so Light / Dark and custom themes stay harmonious without hardcoded broken contrast.
 */
export function deriveCindySurfaceTokens(theme: PluginTheme): CindySurfaceTokens {
  const dark = isDarkTheme(theme);
  const fg = theme.colors.foreground;
  return {
    dark,
    sidebarBg: "transparent",
    panelBg: theme.colors.surface1,
    cardBg: theme.colors.surface2,
    hoverBg: withAlpha(fg, dark ? 0.065 : 0.05),
    selectedBg: withAlpha(fg, dark ? 0.11 : 0.08),
    selectedAccentBg: withAlpha(theme.colors.accent, dark ? 0.14 : 0.088),
    selectedAccentBorder: withAlpha(theme.colors.accent, dark ? 0.34 : 0.26),
    chipBg: withAlpha(fg, dark ? 0.075 : 0.055),
    border: theme.colors.border,
    borderStrong: withAlpha(fg, dark ? 0.16 : 0.13),
    textEmphasis: fg,
    textPrimary: withAlpha(fg, dark ? 0.92 : 0.92),
    textSecondary: theme.colors.foregroundMuted,
    textTertiary: withAlpha(fg, dark ? 0.44 : 0.46),
    ctaBg: dark ? "#EEEEEE" : "#3C3F43",
    ctaFg: dark ? "#151515" : "#FCFCFC",
    sliderTrack: withAlpha(fg, dark ? 0.24 : 0.22),
    favoriteStar: dark ? CINDY_COLORS.favoriteStarDark : CINDY_COLORS.favoriteStarLight,
  };
}

export function compactModelDisplayName(
  modelId: string | null | undefined,
  modelLabel?: string | null,
): string {
  const raw = (modelLabel || modelId || "").trim();
  if (!raw) return "";
  // Strip noisy date stamps (e.g. -20251022) and vendor prefixes (e.g. anthropic/)
  const withoutVendor = raw.includes("/") ? raw.slice(raw.lastIndexOf("/") + 1) : raw;
  const cleaned = withoutVendor.replace(/-\d{8}$/, "").replace(/@\d{8}$/, "");
  return cleaned;
}

export function getEngineBrandColor(
  provider: string | null | undefined,
  dark = false,
  fallback: string = CINDY_COLORS.thinkingOrange,
): string {
  const p = (provider ?? "").toLowerCase();
  if (p.includes("claude") || p.includes("anthropic")) {
    return dark ? CINDY_COLORS.engineClaudeDark : CINDY_COLORS.engineClaude;
  }
  if (p.includes("codex") || p.includes("openai")) {
    return dark ? CINDY_COLORS.engineCodexDark : CINDY_COLORS.engineCodex;
  }
  if (p.includes("opencode") || p === "open-code" || p === "open_code") {
    return dark ? CINDY_COLORS.engineOpenCodeDark : CINDY_COLORS.engineOpenCode;
  }
  if (p === "pi" || p.startsWith("pi-") || p.endsWith("-pi")) {
    return dark ? CINDY_COLORS.enginePiDark : CINDY_COLORS.enginePi;
  }
  if (p.includes("antigravity") || p === "agy") {
    return dark ? CINDY_COLORS.engineAntigravityDark : CINDY_COLORS.engineAntigravity;
  }
  if (p.includes("gemini") || p.includes("google")) {
    return dark ? CINDY_COLORS.engineGeminiDark : CINDY_COLORS.engineGemini;
  }
  if (p === "fx" || p.startsWith("fx-") || p.startsWith("fx_") || p.endsWith("-fx") || p.endsWith("_fx")) {
    return dark ? CINDY_COLORS.engineFxDark : CINDY_COLORS.engineFx;
  }
  if (p.includes("goose")) {
    return dark ? CINDY_COLORS.engineGooseDark : CINDY_COLORS.engineGoose;
  }
  if (p.includes("hermes")) {
    return dark ? CINDY_COLORS.engineHermesDark : CINDY_COLORS.engineHermes;
  }
  if (p.includes("hoplite")) {
    return dark ? CINDY_COLORS.engineHopliteDark : CINDY_COLORS.engineHoplite;
  }
  if (p.includes("muse")) {
    return dark ? CINDY_COLORS.engineMuseDark : CINDY_COLORS.engineMuse;
  }
  return fallback;
}

function srgbToLinear(c: number): number {
  const v = Math.max(0, Math.min(255, c)) / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}

/**
 * Pure-math OKLCH chroma (Björn Ottosson sRGB → OKLab) for perceptually balancing
 * vibrant provider brand fills without external color libraries.
 */
export function oklchChroma(color: string): number {
  const rgb = parseColorToRgb(color);
  if (!rgb) return 0;
  const r = srgbToLinear(rgb[0]);
  const g = srgbToLinear(rgb[1]);
  const b = srgbToLinear(rgb[2]);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const okB = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return Math.hypot(a, okB);
}

const REFERENCE_BRAND_CHROMA = 0.131;

export interface BalancedBrandPillColors {
  readonly bg: string;
  readonly border: string;
  readonly text: string;
}

/**
 * Computes a perceptually balanced provider pill palette scaled inversely by OKLCH chroma
 * against Claude's reference chroma, keeping high-chroma accents calm and readable in
 * both light and dark themes.
 */
export function getBalancedBrandPillColors(
  provider: string | null | undefined,
  theme: PluginTheme,
): BalancedBrandPillColors {
  const dark = isDarkTheme(theme);
  const brand = getEngineBrandColor(provider, dark, theme.colors.accent);
  const chroma = oklchChroma(brand);
  const scale = chroma > 0.02 ? Math.min(1.15, Math.max(0.55, REFERENCE_BRAND_CHROMA / chroma)) : 0.8;
  const bgAlpha = Math.max(0.07, Math.min(0.22, (dark ? 0.16 : 0.11) * scale));
  const borderAlpha = Math.max(0.14, Math.min(0.4, (dark ? 0.3 : 0.24) * scale));
  const text = chroma < 0.025
    ? theme.colors.foreground
    : hexLerp(brand, theme.colors.foreground, dark ? 0.24 : 0.34);
  return {
    bg: withAlpha(brand, bgAlpha),
    border: withAlpha(brand, borderAlpha),
    text,
  };
}

export function formatElapsedMmSs(elapsedMs: number): string {
  const totalSec = Math.max(0, Math.floor(elapsedMs / 1000));
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function formatCompactRelativeTime(timestampMs: number, nowMs: number, strings: CindyStrings): string {
  if (!Number.isFinite(timestampMs) || timestampMs <= 0) return "";
  const diffMs = Math.max(0, nowMs - timestampMs);
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return strings.justNow;
  if (mins < 60) return strings.minsAgo(mins);
  const hours = Math.floor(mins / 60);
  if (hours < 24) return strings.hoursAgo(hours);
  const days = Math.floor(hours / 24);
  if (days === 1) return strings.yesterday;
  return strings.daysAgo(days);
}
