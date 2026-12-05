export const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function isValidHex(value: string): boolean {
  return HEX_COLOR_RE.test(value.trim());
}

export function normalizeHexInput(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  const prefixed = trimmed.startsWith("#") ? trimmed : `#${trimmed}`;
  if (/^#[0-9a-fA-F]{3}$/.test(prefixed)) {
    const r = prefixed[1]!;
    const g = prefixed[2]!;
    const b = prefixed[3]!;
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return prefixed.toLowerCase();
}

export function hexToRgb(hex: string): [number, number, number] {
  const clean = normalizeHexInput(hex);
  if (!HEX_COLOR_RE.test(clean)) return [128, 128, 128];
  return [
    Number.parseInt(clean.slice(1, 3), 16),
    Number.parseInt(clean.slice(3, 5), 16),
    Number.parseInt(clean.slice(5, 7), 16),
  ];
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  const part = (n: number) => clamp(n).toString(16).padStart(2, "0");
  return `#${part(r)}${part(g)}${part(b)}`;
}

/** Mix `a` toward `b` by weight `t` in [0, 1]. `t = 0` returns `a`, `t = 1` returns `b`. */
export function mixHex(a: string, b: string, t: number): string {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  const w = Math.max(0, Math.min(1, t));
  return rgbToHex(
    r1 + (r2 - r1) * w,
    g1 + (g2 - g1) * w,
    b1 + (b2 - b1) * w,
  );
}

/** Add alpha to a #rrggbb hex color as rgba(...). */
export function withAlpha(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha))})`;
}

/** Relative luminance per WCAG 2.1. */
export function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((channel) => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

/** WCAG 2.1 contrast ratio between two #rrggbb colors (range 1.0 - 21.0). */
export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const hi = Math.max(la, lb);
  const lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
}

export type ContrastGrade = "AAA" | "AA" | "AA-Large" | "Low";

export function gradeContrast(ratio: number): ContrastGrade {
  if (ratio >= 7) return "AAA";
  if (ratio >= 4.5) return "AA";
  if (ratio >= 3) return "AA-Large";
  return "Low";
}

/** Choose the highest-contrast foreground color on top of an accent fill. */
export function pickOnAccent(accent: string, fallbackBg: string, foreground: string): string {
  const candidates = [foreground, "#ffffff", "#111111", fallbackBg];
  let best = candidates[0]!;
  let bestRatio = contrastRatio(best, accent);
  for (let i = 1; i < candidates.length; i += 1) {
    const cand = candidates[i]!;
    const r = contrastRatio(cand, accent);
    if (r > bestRatio) {
      best = cand;
      bestRatio = r;
    }
  }
  return best;
}

export interface DerivedPalette {
  background: string;
  foreground: string;
  raised: string;
  control: string;
  border: string;
  accent: string;
  mutedForeground: string;
  ring: string;
  sidebar: string;
  sidebarHover: string;
  sidebarSelected: string;
  surface3: string;
  surface4: string;
  foregroundExtraMuted: string;
}

/**
 * Derive a cohesive 14-token Paseo theme palette from 3 seed colors
 * (`background`, `foreground`, `accent`) and `appearance`.
 */
export function derivePaletteFromSeeds(
  background: string,
  foreground: string,
  accent: string,
  appearance: "light" | "dark",
): DerivedPalette {
  const bg = normalizeHexInput(background);
  const fg = normalizeHexInput(foreground);
  const ac = normalizeHexInput(accent);

  if (appearance === "light") {
    const raised = mixHex(bg, "#ffffff", 0.58);
    const control = mixHex(bg, fg, 0.055);
    const border = mixHex(bg, fg, 0.13);
    const mutedForeground = mixHex(fg, bg, 0.34);
    const ring = mixHex(fg, bg, 0.5);
    const sidebar = mixHex(bg, fg, 0.042);
    const sidebarHover = mixHex(sidebar, fg, 0.05);
    const sidebarSelected = mixHex(sidebar, fg, 0.095);
    const surface3 = mixHex(bg, fg, 0.09);
    const surface4 = mixHex(bg, fg, 0.13);
    const foregroundExtraMuted = mixHex(fg, bg, 0.56);

    return {
      background: bg,
      foreground: fg,
      raised,
      control,
      border,
      accent: ac,
      mutedForeground,
      ring,
      sidebar,
      sidebarHover,
      sidebarSelected,
      surface3,
      surface4,
      foregroundExtraMuted,
    };
  }

  const raised = mixHex(bg, "#ffffff", 0.048);
  const control = mixHex(bg, "#ffffff", 0.088);
  const border = mixHex(bg, fg, 0.16);
  const mutedForeground = mixHex(fg, bg, 0.3);
  const ring = mixHex(fg, bg, 0.46);
  const sidebar = mixHex(bg, "#000000", 0.18);
  const sidebarHover = mixHex(sidebar, "#ffffff", 0.06);
  const sidebarSelected = mixHex(sidebar, "#ffffff", 0.11);
  const surface3 = mixHex(bg, "#ffffff", 0.13);
  const surface4 = mixHex(bg, "#ffffff", 0.18);
  const foregroundExtraMuted = mixHex(fg, bg, 0.54);

  return {
    background: bg,
    foreground: fg,
    raised,
    control,
    border,
    accent: ac,
    mutedForeground,
    ring,
    sidebar,
    sidebarHover,
    sidebarSelected,
    surface3,
    surface4,
    foregroundExtraMuted,
  };
}
