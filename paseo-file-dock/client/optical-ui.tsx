import type { PluginTheme } from "@getpaseo/plugin";
import { Platform, type ViewStyle } from "react-native";

function parseLum(color: string | undefined): number | null {
  if (!color) return null;
  const s = color.trim().toLowerCase();
  let r: number | null = null;
  let g: number | null = null;
  let b: number | null = null;
  if (s.startsWith("#")) {
    const h = s.slice(1);
    if (h.length === 3 || h.length === 4) {
      r = parseInt(h[0]! + h[0]!, 16);
      g = parseInt(h[1]! + h[1]!, 16);
      b = parseInt(h[2]! + h[2]!, 16);
    } else if (h.length >= 6) {
      r = parseInt(h.slice(0, 2), 16);
      g = parseInt(h.slice(2, 4), 16);
      b = parseInt(h.slice(4, 6), 16);
    }
  } else {
    const m = s.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/);
    if (m) {
      r = Number(m[1]);
      g = Number(m[2]);
      b = Number(m[3]);
    }
  }
  if (r === null || g === null || b === null || Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) {
    return null;
  }
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

export function isDarkHostTheme(theme: PluginTheme): boolean {
  const s0 = parseLum(theme.colors.surface0);
  if (s0 !== null) return s0 < 0.48;
  const s1 = parseLum(theme.colors.surface1);
  if (s1 !== null) return s1 < 0.48;
  const fg = parseLum(theme.colors.foreground);
  return fg !== null ? fg > 0.52 : false;
}

export function webStyle(css: Record<string, string | number | undefined>): ViewStyle {
  if (Platform.OS !== "web") return {};
  return css as unknown as ViewStyle;
}

export function getOpticalCardStyle(
  theme: PluginTheme,
  opts?: { radius?: number; active?: boolean },
): ViewStyle {
  const dark = isDarkHostTheme(theme);
  const radius = opts?.radius ?? 11;
  const active = Boolean(opts?.active);
  if (Platform.OS !== "web") {
    return {
      borderRadius: radius,
      backgroundColor: active ? theme.colors.surface2 : theme.colors.surface1,
      borderWidth: active ? 1.5 : 1,
      borderColor: active ? theme.colors.accent : theme.colors.border,
    };
  }
  const topSpec = dark ? "rgba(255, 255, 255, 0.08)" : "rgba(255, 255, 255, 0.90)";
  const hairline = dark ? "rgba(218, 230, 255, 0.095)" : "rgba(15, 23, 42, 0.09)";
  const boxShadow = active
    ? dark
      ? `0 4px 16px -4px rgba(96, 165, 250, 0.24), 0 0 0 1.25px rgba(96, 165, 250, 0.62), 0 0 0 3.5px rgba(96, 165, 250, 0.14), inset 0 1px 0 ${topSpec}`
      : `0 4px 14px -4px rgba(37, 99, 235, 0.16), 0 0 0 1.25px rgba(37, 99, 235, 0.52), 0 0 0 3.5px rgba(37, 99, 235, 0.10), inset 0 1px 0 ${topSpec}`
    : dark
      ? `0 1px 3px rgba(0, 0, 0, 0.25), 0 5px 14px -6px rgba(0, 0, 0, 0.35), 0 0 0 0.75px ${hairline}, inset 0 1px 0 ${topSpec}`
      : `0 1px 2px rgba(15, 23, 42, 0.03), 0 5px 14px -6px rgba(15, 23, 42, 0.055), 0 0 0 0.75px ${hairline}, inset 0 1px 0 ${topSpec}`;

  return {
    borderRadius: radius,
    backgroundColor: active
      ? dark
        ? "rgba(96, 165, 250, 0.09)"
        : "rgba(37, 99, 235, 0.045)"
      : theme.colors.surface1,
    borderWidth: 0,
    ...webStyle({
      boxShadow,
      transition: "box-shadow 170ms ease, background-color 150ms ease",
      cursor: "pointer",
    }),
  };
}

export function getOpticalPillShadow(theme: PluginTheme): ViewStyle {
  const dark = isDarkHostTheme(theme);
  return webStyle({
    boxShadow: dark
      ? "0 2px 6px rgba(0, 0, 0, 0.34), 0 0 0 0.5px rgba(255, 255, 255, 0.09), inset 0 1px 0 rgba(255, 255, 255, 0.11)"
      : "0 1px 2.5px rgba(15, 23, 42, 0.085), 0 0 0 0.5px rgba(15, 23, 42, 0.07), inset 0 1px 0 rgba(255, 255, 255, 0.92)",
  });
}

export function getCheckerboardStageStyle(theme: PluginTheme): ViewStyle {
  if (Platform.OS !== "web") return {};
  const dark = isDarkHostTheme(theme);
  const cell = dark ? "rgba(255, 255, 255, 0.035)" : "rgba(15, 23, 42, 0.04)";
  return webStyle({
    backgroundImage: `linear-gradient(45deg, ${cell} 25%, transparent 25%), linear-gradient(-45deg, ${cell} 25%, transparent 25%), linear-gradient(45deg, transparent 75%, ${cell} 75%), linear-gradient(-45deg, transparent 75%, ${cell} 75%)`,
    backgroundSize: "18px 18px",
    backgroundPosition: "0 0, 0 9px, 9px -9px, -9px 0",
  });
}
