import {
  defineSettings,
  type PluginThemeColors,
  type PluginThemeContribution,
} from "@getpaseo/plugin";
import { z } from "zod";
import {
  HEX_COLOR_RE,
  isValidHex,
  mixHex,
  normalizeHexInput,
  pickOnAccent,
  withAlpha,
} from "./color-math";
import { CURATED_PRESETS, type ThemePalette } from "./presets";
import { MAX_BALANCED_TABLE_COLS, TS_TABLE_LAYOUT_ATTR } from "./table-balance";

export const PLUGIN_ID = "paseo-theme-studio";
export const MAX_CUSTOM_THEMES = 32;
export const MAX_THEME_NAME_LENGTH = 48;
export const MAX_CUSTOM_CSS_LENGTH = 16000;

export function themeCatalogId(themeId: string): string {
  return `${PLUGIN_ID}/theme/${themeId}`;
}

const hexStrict = z
  .string()
  .transform((v) => normalizeHexInput(v))
  .refine((v) => HEX_COLOR_RE.test(v), "Invalid hex color (#rrggbb)");

const hexOptional = z
  .string()
  .transform((v) => (v.trim() ? normalizeHexInput(v) : ""))
  .refine((v) => v === "" || HEX_COLOR_RE.test(v), "Invalid hex color (#rrggbb)");

export const ThemePaletteSchema = z.object({
  background: hexStrict,
  foreground: hexStrict,
  raised: hexStrict,
  control: hexStrict,
  border: hexStrict,
  accent: hexStrict,
  mutedForeground: hexStrict,
  ring: hexStrict,
  sidebar: hexOptional.default(""),
  sidebarHover: hexOptional.default(""),
  sidebarSelected: hexOptional.default(""),
  surface3: hexOptional.default(""),
  surface4: hexOptional.default(""),
  foregroundExtraMuted: hexOptional.default(""),
});

export const CustomThemeSchema = z.object({
  id: z
    .string()
    .min(2)
    .max(48)
    .regex(/^[a-z0-9-]+$/),
  name: z.string().trim().min(1).max(MAX_THEME_NAME_LENGTH),
  appearance: z.enum(["light", "dark"]),
  colors: ThemePaletteSchema,
  updatedAt: z.string().default(""),
});

export type CustomTheme = z.output<typeof CustomThemeSchema>;

export const SidebarPlacementSchema = z.enum(["sidebar_footer", "sidebar_header", "hidden"]);
export type SidebarPlacement = z.output<typeof SidebarPlacementSchema>;

export const LanguagePrefSchema = z.enum(["auto", "zh-CN", "en"]);
export type LanguagePref = z.output<typeof LanguagePrefSchema>;

export const WindowStyleSchema = z.enum(["floating", "flat", "paseo"]);
export type WindowStyle = z.output<typeof WindowStyleSchema>;

export const MarkdownVariantSchema = z.enum(["calm", "document", "compact", "terminal", "paseo"]);
export type MarkdownVariant = z.output<typeof MarkdownVariantSchema>;

export const PolishOptionsSchema = z.object({
  /** Elevated popovers, menus, composer, Command Center, slash list, permission cards & modals skin. */
  uiSurfaceSkin: z.boolean().default(true),
  /** Clean thinking/mode pickers & monochrome New Workspace project picker (preserves native model picker). */
  enhancedPickers: z.boolean().default(true),
  /** Hide redundant trailing chevrons on composer model/thinking/mode chips. */
  hideChipChevrons: z.boolean().default(true),
  /** Strip resting borders and heavy fills from workspace header buttons (reveal soft hover fill). */
  quietHeaderButtons: z.boolean().default(true),
  /** Hide Paseo's native Commit / Git split action button in the top-right workspace header. */
  hideHeaderGitButton: z.boolean().default(false),
  /** Keep only Add Project and Settings in the sidebar footer (hide Usage / Hosts / Help icons). */
  minimalSidebarFooter: z.boolean().default(true),
  /** Hide Paseo's built-in Schedules entry in the left sidebar navigation. */
  hideSchedulesNav: z.boolean().default(true),
  /** Window chrome framing: floating inset card, flat flush chrome, or native Paseo. */
  windowStyle: WindowStyleSchema.default("floating"),
  /** Auto-center low-sitting UI fonts (e.g. Berkeley Mono) inside buttons, tabs & menus. */
  centerControlFont: z.boolean().default(true),
  /** Suppress focus outline after mouse click while preserving Tab/keyboard focus rings. */
  pointerFocusRing: z.boolean().default(true),
  /** Patch remaining untranslated English & mixed zh+en chrome labels in zh-CN desktop/web UI. */
  zhUiPatch: z.boolean().default(true),
  /** Native Paseo Markdown typography preset (pure CSS on .enrm-text, zero timeline transformer). */
  markdownVariant: MarkdownVariantSchema.default("calm"),
  /** Align Explorer tab bar background with `--colors-surface-sidebar` when a sidebar color is active. */
  syncExplorerSidebarBg: z.boolean().default(true),
  /** Disable macOS thin font antialiasing (`-webkit-font-smoothing: subpixel-antialiased`). */
  subpixelAntialiased: z.boolean().default(false),
  /** Increase sidebar text weight (500 / project 600) and remove 0.76 muted fade. */
  boldSidebarText: z.boolean().default(false),
  /** Force pure black ink (#000000 / #18181b) in light themes for maximum readability. */
  strongLightInk: z.boolean().default(false),
  /** Medium weight chat prose (500) and strong headings (700) on both Paseo native and Better Paseo blocks. */
  crispChatText: z.boolean().default(false),
  /** Enable appending customCss into the document head on Desktop/Web. */
  customCssEnabled: z.boolean().default(false),
  customCss: z.string().max(MAX_CUSTOM_CSS_LENGTH).default(""),
});

export type PolishOptions = z.output<typeof PolishOptionsSchema>;

export const ThemeStudioSettingsSchema = z.object({
  customThemes: z.array(CustomThemeSchema).max(MAX_CUSTOM_THEMES).default([]),
  hiddenPresetIds: z.array(z.string()).max(64).default([]),
  favoriteThemeIds: z
    .array(z.string())
    .max(16)
    .default([
      "preset-ivory",
      "preset-codex-dark",
      "preset-claude-dark",
      "preset-porcelain-sky",
      "preset-porcelain-obsidian",
      "preset-te-paper",
      "preset-liquid-mist",
      "preset-matcha-paper",
      "preset-nothing-mono",
      "preset-rose-pine",
    ]),
  sidebarPlacement: SidebarPlacementSchema.default("sidebar_footer"),
  language: LanguagePrefSchema.default("auto"),
  polish: PolishOptionsSchema.prefault({}),
});

export type ThemeStudioSettings = z.output<typeof ThemeStudioSettingsSchema>;

export const DEFAULT_STUDIO_SETTINGS: ThemeStudioSettings = ThemeStudioSettingsSchema.parse({});

export const themeStudioSettings = defineSettings({
  id: "preferences",
  scope: "device",
  version: 5,
  schema: ThemeStudioSettingsSchema,
  migrate(values, fromVersion) {
    if (values && typeof values === "object" && !Array.isArray(values)) {
      const record = values as Record<string, unknown>;
      const rawPolish =
        record.polish && typeof record.polish === "object" && !Array.isArray(record.polish)
          ? { ...(record.polish as Record<string, unknown>) }
          : {};
      if (fromVersion < 2) {
        rawPolish.markdownVariant =
          rawPolish.markdownVariant === undefined || rawPolish.markdownVariant === "document"
            ? "calm"
            : rawPolish.markdownVariant;
        rawPolish.crispChatText = false;
        rawPolish.quietHeaderButtons = true;
      }
      if (fromVersion < 3) {
        rawPolish.minimalSidebarFooter = true;
      }
      if (fromVersion < 4) {
        rawPolish.hideSchedulesNav = true;
      }
      if (fromVersion < 5) {
        rawPolish.zhUiPatch = true;
      }
      return {
        ...record,
        polish: rawPolish,
      };
    }
    return values;
  },
});

export interface ThemeLike {
  readonly id: string;
  readonly name: string;
  readonly appearance: "light" | "dark";
  readonly colors: ThemePalette;
}

export function toPluginThemeContribution(theme: ThemeLike): PluginThemeContribution {
  const c = theme.colors;
  const colors: PluginThemeColors = {
    background: c.background,
    foreground: c.foreground,
    raised: c.raised,
    control: c.control,
    border: c.border,
    accent: c.accent,
    mutedForeground: c.mutedForeground,
    ring: c.ring,
    ...(isValidHex(c.sidebar) ? { sidebar: c.sidebar } : {}),
    ...(isValidHex(c.sidebarHover) ? { sidebarHover: c.sidebarHover } : {}),
    ...(isValidHex(c.sidebarSelected) ? { sidebarSelected: c.sidebarSelected } : {}),
    ...(isValidHex(c.surface3) ? { surface3: c.surface3 } : {}),
    ...(isValidHex(c.surface4) ? { surface4: c.surface4 } : {}),
    ...(isValidHex(c.foregroundExtraMuted)
      ? { foregroundExtraMuted: c.foregroundExtraMuted }
      : {}),
  };

  return {
    id: theme.id,
    name: theme.name,
    appearance: theme.appearance,
    colors,
  };
}

export function makeCustomThemeId(name: string, existingIds: ReadonlySet<string>): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 20);
  const base = `custom-${slug || "theme"}`;
  if (!existingIds.has(base)) return base;
  for (let i = 2; i < 1000; i += 1) {
    const candidate = `${base}-${i}`;
    if (!existingIds.has(candidate)) return candidate;
  }
  return `custom-${Date.now().toString(36)}`;
}

export interface StudioPolishCssSlices {
  explorerBg: string;
  themeMaterial: string;
  strongLightInk: string;
  subpixel: string;
  boldSidebar: string;
  crispChat: string;
  markdown: string;
  customCss: string;
}

interface ThemeMaterialSpec {
  readonly rootClass: "pluginLight" | "pluginDark";
  readonly statusSuccess: string;
  readonly statusWarning: string;
  readonly statusDanger: string;
  readonly popShadow: string;
  readonly popShadowSm: string;
  readonly panelShadow: string;
  readonly composerBg: string;
  readonly composerBorder: string;
  readonly composerFocusBorder: string;
  readonly composerShadow: string;
  readonly composerRadius?: string;
  readonly bubbleBg: string;
  readonly bubbleBorder: string;
  readonly bubbleShadow: string;
  readonly bubbleRadius?: string;
  readonly selectionBg: string;
  readonly selectionFg: string;
}

// In Paseo 0.19+, `[data-testid="user-message"]` is the full-width row container that
// wraps both the right-aligned bubble and the hover-only trailing-row (timestamp/copy).
// Target only the inner bubble element so borders/gradients tightly hug the message.
const USER_MESSAGE_BUBBLE_SEL =
  '[data-testid="user-message"] > div > div:not([data-testid="user-message-trailing-row"]):not([role="button"])';

/**
 * Lightweight, zero-backdrop-filter per-theme material tokens (shadows, hairline specular bevels,
 * subtle bubble gradients, harmonized status & selection colors) keyed by catalog theme ID.
 */
export const THEME_MATERIAL_MAP: Readonly<Record<string, ThemeMaterialSpec>> = {
  [themeCatalogId("preset-ivory")]: {
    rootClass: "pluginLight",
    statusSuccess: "#187a52",
    statusWarning: "#a16207",
    statusDanger: "#b8382c",
    popShadow:
      "0 10px 26px rgba(24, 22, 18, 0.11), 0 1px 3px rgba(24, 22, 18, 0.05), inset 0 1px 0 rgba(255, 255, 255, 0.88)",
    popShadowSm: "0 6px 18px rgba(24, 22, 18, 0.09), inset 0 1px 0 rgba(255, 255, 255, 0.86)",
    panelShadow: "0 1px 3px rgba(24, 22, 18, 0.06), inset 0 1px 0 rgba(255, 255, 255, 0.88)",
    composerBg: "#ffffff",
    composerBorder: "#dddcd5",
    composerFocusBorder: "#b8b6ad",
    composerShadow:
      "0 3px 12px rgba(24, 22, 18, 0.05), inset 0 1px 0 rgba(255, 255, 255, 0.94)",
    bubbleBg: "linear-gradient(150deg, #f3f2ed 0%, #eae9e2 100%)",
    bubbleBorder: "#deddd6",
    bubbleShadow: "inset 0 1px 0 rgba(255, 255, 255, 0.85)",
    selectionBg: "rgba(31, 31, 30, 0.14)",
    selectionFg: "#171717",
  },
  [themeCatalogId("preset-codex-light")]: {
    rootClass: "pluginLight",
    statusSuccess: "#137a4e",
    statusWarning: "#a16207",
    statusDanger: "#c0352b",
    popShadow:
      "0 10px 26px rgba(13, 13, 13, 0.11), 0 1px 3px rgba(13, 13, 13, 0.05), inset 0 1px 0 rgba(255, 255, 255, 0.92)",
    popShadowSm: "0 6px 18px rgba(13, 13, 13, 0.09), inset 0 1px 0 rgba(255, 255, 255, 0.9)",
    panelShadow: "0 1px 3px rgba(13, 13, 13, 0.06), inset 0 1px 0 rgba(255, 255, 255, 0.92)",
    composerBg: "#ffffff",
    composerBorder: "#e4e4e7",
    composerFocusBorder: "#7ab0fb",
    composerShadow:
      "0 3px 12px rgba(13, 13, 13, 0.045), inset 0 1px 0 rgba(255, 255, 255, 0.96)",
    bubbleBg: "linear-gradient(150deg, #f4f7fd 0%, #eaf1fc 100%)",
    bubbleBorder: "#d7e4fa",
    bubbleShadow: "inset 0 1px 0 rgba(255, 255, 255, 0.9)",
    selectionBg: "rgba(2, 133, 255, 0.16)",
    selectionFg: "#0d0d0d",
  },
  [themeCatalogId("preset-claude-light")]: {
    rootClass: "pluginLight",
    statusSuccess: "#2d7a4f",
    statusWarning: "#b45f12",
    statusDanger: "#b83b2f",
    popShadow:
      "0 10px 26px rgba(42, 34, 24, 0.12), 0 1px 3px rgba(42, 34, 24, 0.055), inset 0 1px 0 rgba(255, 253, 249, 0.9)",
    popShadowSm: "0 6px 18px rgba(42, 34, 24, 0.09), inset 0 1px 0 rgba(255, 253, 249, 0.88)",
    panelShadow: "0 1px 3px rgba(42, 34, 24, 0.06), inset 0 1px 0 rgba(255, 253, 249, 0.9)",
    composerBg: "#ffffff",
    composerBorder: "#e5e2d9",
    composerFocusBorder: "#de9578",
    composerShadow:
      "0 3px 12px rgba(42, 34, 24, 0.055), inset 0 1px 0 rgba(255, 253, 249, 0.94)",
    bubbleBg: "linear-gradient(150deg, #f7f3eb 0%, #efe9dc 100%)",
    bubbleBorder: "#e3dbcc",
    bubbleShadow: "inset 0 1px 0 rgba(255, 253, 249, 0.86)",
    selectionBg: "rgba(201, 100, 66, 0.18)",
    selectionFg: "#141413",
  },
  [themeCatalogId("preset-ivory-ink")]: {
    rootClass: "pluginLight",
    statusSuccess: "#187a52",
    statusWarning: "#a16207",
    statusDanger: "#b8382c",
    popShadow:
      "0 10px 26px rgba(20, 18, 15, 0.12), 0 1px 3px rgba(20, 18, 15, 0.055), inset 0 1px 0 rgba(255, 255, 255, 0.9)",
    popShadowSm: "0 6px 18px rgba(20, 18, 15, 0.09), inset 0 1px 0 rgba(255, 255, 255, 0.88)",
    panelShadow: "0 1px 3px rgba(20, 18, 15, 0.06), inset 0 1px 0 rgba(255, 255, 255, 0.9)",
    composerBg: "#ffffff",
    composerBorder: "#d8d6ce",
    composerFocusBorder: "#9e9c94",
    composerShadow:
      "0 3px 12px rgba(20, 18, 15, 0.055), inset 0 1px 0 rgba(255, 255, 255, 0.94)",
    bubbleBg: "linear-gradient(150deg, #f1f0ea 0%, #e7e5dd 100%)",
    bubbleBorder: "#dad8cf",
    bubbleShadow: "inset 0 1px 0 rgba(255, 255, 255, 0.86)",
    selectionBg: "rgba(17, 17, 17, 0.14)",
    selectionFg: "#111111",
  },
  [themeCatalogId("preset-codex-dark")]: {
    rootClass: "pluginDark",
    statusSuccess: "#30b878",
    statusWarning: "#e6a83a",
    statusDanger: "#e86f68",
    popShadow: "0 12px 30px rgba(0, 0, 0, 0.52), inset 0 1px 0 rgba(255, 255, 255, 0.08)",
    popShadowSm: "0 6px 18px rgba(0, 0, 0, 0.4), inset 0 1px 0 rgba(255, 255, 255, 0.07)",
    panelShadow: "0 2px 6px rgba(0, 0, 0, 0.36), inset 0 1px 0 rgba(255, 255, 255, 0.06)",
    composerBg: "#212121",
    composerBorder: "#343434",
    composerFocusBorder: "rgba(51, 156, 255, 0.46)",
    composerShadow: "0 4px 14px rgba(0, 0, 0, 0.3), inset 0 1px 0 rgba(255, 255, 255, 0.07)",
    bubbleBg: "linear-gradient(150deg, #272b33 0%, #1f2228 100%)",
    bubbleBorder: "rgba(255, 255, 255, 0.12)",
    bubbleShadow: "inset 0 1px 0 rgba(255, 255, 255, 0.08)",
    selectionBg: "rgba(51, 156, 255, 0.24)",
    selectionFg: "#f5f5f5",
  },
  [themeCatalogId("preset-claude-dark")]: {
    rootClass: "pluginDark",
    statusSuccess: "#6eb67e",
    statusWarning: "#e2a954",
    statusDanger: "#e0766c",
    popShadow: "0 12px 30px rgba(10, 9, 7, 0.54), inset 0 1px 0 rgba(250, 245, 236, 0.08)",
    popShadowSm: "0 6px 18px rgba(10, 9, 7, 0.42), inset 0 1px 0 rgba(250, 245, 236, 0.07)",
    panelShadow: "0 2px 6px rgba(10, 9, 7, 0.36), inset 0 1px 0 rgba(250, 245, 236, 0.06)",
    composerBg: "#302f2b",
    composerBorder: "#44423c",
    composerFocusBorder: "rgba(217, 119, 87, 0.5)",
    composerShadow: "0 4px 14px rgba(10, 9, 7, 0.3), inset 0 1px 0 rgba(250, 245, 236, 0.07)",
    bubbleBg: "linear-gradient(150deg, #39352f 0%, #2f2c27 100%)",
    bubbleBorder: "rgba(217, 119, 87, 0.22)",
    bubbleShadow: "inset 0 1px 0 rgba(250, 245, 236, 0.08)",
    selectionBg: "rgba(217, 119, 87, 0.26)",
    selectionFg: "#f6f2ea",
  },
  [themeCatalogId("preset-porcelain-sky")]: {
    rootClass: "pluginLight",
    statusSuccess: "#077a57",
    statusWarning: "#946200",
    statusDanger: "#c0392b",
    popShadow:
      "0 10px 26px rgba(24, 58, 108, 0.11), 0 1px 3px rgba(24, 58, 108, 0.05), inset 0 1px 0 rgba(255, 255, 255, 0.92)",
    popShadowSm: "0 6px 18px rgba(24, 58, 108, 0.09), inset 0 1px 0 rgba(255, 255, 255, 0.9)",
    panelShadow: "0 1px 3px rgba(24, 58, 108, 0.06), inset 0 1px 0 rgba(255, 255, 255, 0.92)",
    composerBg: "#ffffff",
    composerBorder: "#d5e1f2",
    composerFocusBorder: "#9dc1fb",
    composerShadow:
      "0 3px 12px rgba(24, 58, 108, 0.055), inset 0 1px 0 rgba(255, 255, 255, 0.96)",
    bubbleBg: "linear-gradient(148deg, #f3f8ff 0%, #e6f0fe 100%)",
    bubbleBorder: "#cfe0f9",
    bubbleShadow: "inset 0 1px 0 rgba(255, 255, 255, 0.88)",
    selectionBg: "rgba(28, 105, 219, 0.18)",
    selectionFg: "#111824",
  },
  [themeCatalogId("preset-porcelain-obsidian")]: {
    rootClass: "pluginDark",
    statusSuccess: "#20c997",
    statusWarning: "#e5ad3c",
    statusDanger: "#e4716a",
    popShadow: "0 12px 30px rgba(4, 8, 15, 0.48), inset 0 1px 0 rgba(205, 222, 248, 0.1)",
    popShadowSm: "0 6px 18px rgba(4, 8, 15, 0.36), inset 0 1px 0 rgba(205, 222, 248, 0.09)",
    panelShadow: "0 2px 6px rgba(4, 8, 15, 0.34), inset 0 1px 0 rgba(205, 222, 248, 0.08)",
    composerBg: "#18202f",
    composerBorder: "#2b3a52",
    composerFocusBorder: "rgba(104, 164, 255, 0.46)",
    composerShadow: "0 4px 14px rgba(4, 8, 15, 0.28), inset 0 1px 0 rgba(205, 222, 248, 0.09)",
    bubbleBg: "linear-gradient(150deg, #21324e 0%, #19263c 100%)",
    bubbleBorder: "rgba(140, 186, 255, 0.24)",
    bubbleShadow: "inset 0 1px 0 rgba(205, 222, 248, 0.11)",
    selectionBg: "rgba(104, 164, 255, 0.26)",
    selectionFg: "#f4f7fc",
  },
  [themeCatalogId("preset-te-paper")]: {
    rootClass: "pluginLight",
    statusSuccess: "#0a8754",
    statusWarning: "#b45309",
    statusDanger: "#c92a2a",
    popShadow:
      "0 8px 20px rgba(20, 21, 23, 0.1), 0 1px 2px rgba(20, 21, 23, 0.08), inset 0 1px 0 rgba(255, 255, 255, 0.9)",
    popShadowSm: "0 4px 14px rgba(20, 21, 23, 0.09), inset 0 1px 0 rgba(255, 255, 255, 0.88)",
    panelShadow: "0 1px 2px rgba(20, 21, 23, 0.07), inset 0 1px 0 rgba(255, 255, 255, 0.88)",
    composerBg: "#f9f9f6",
    composerBorder: "#c9c9c0",
    composerFocusBorder: "#c63b00",
    composerShadow: "0 2px 6px rgba(20, 21, 23, 0.05), inset 0 1px 0 rgba(255, 255, 255, 0.94)",
    composerRadius: "10px",
    bubbleBg: "linear-gradient(180deg, #ecece6 0%, #e4e4dd 100%)",
    bubbleBorder: "#c9c9c0",
    bubbleShadow: "inset 0 1px 0 rgba(255, 255, 255, 0.78)",
    bubbleRadius: "10px",
    selectionBg: "rgba(198, 59, 0, 0.18)",
    selectionFg: "#141517",
  },
  [themeCatalogId("preset-te-field")]: {
    rootClass: "pluginDark",
    statusSuccess: "#22c55e",
    statusWarning: "#f59e0b",
    statusDanger: "#ef4444",
    popShadow: "0 12px 28px rgba(0, 0, 0, 0.52), inset 0 1px 0 rgba(255, 255, 255, 0.07)",
    popShadowSm: "0 6px 16px rgba(0, 0, 0, 0.42), inset 0 1px 0 rgba(255, 255, 255, 0.06)",
    panelShadow: "0 2px 6px rgba(0, 0, 0, 0.36), inset 0 1px 0 rgba(255, 255, 255, 0.06)",
    composerBg: "#1c1d20",
    composerBorder: "#34373d",
    composerFocusBorder: "rgba(255, 90, 31, 0.56)",
    composerShadow: "0 3px 10px rgba(0, 0, 0, 0.3), inset 0 1px 0 rgba(255, 255, 255, 0.06)",
    composerRadius: "10px",
    bubbleBg: "linear-gradient(180deg, #27292e 0%, #202226 100%)",
    bubbleBorder: "#3a3e45",
    bubbleShadow: "inset 0 1px 0 rgba(255, 255, 255, 0.07)",
    bubbleRadius: "10px",
    selectionBg: "rgba(255, 90, 31, 0.28)",
    selectionFg: "#f5f5f2",
  },
  [themeCatalogId("preset-liquid-mist")]: {
    rootClass: "pluginLight",
    statusSuccess: "#0a8458",
    statusWarning: "#9a6300",
    statusDanger: "#c9342d",
    popShadow:
      "0 12px 30px rgba(20, 56, 98, 0.11), 0 1px 3px rgba(20, 56, 98, 0.05), inset 0 1px 0 rgba(255, 255, 255, 0.98), inset 0 -1px 0 rgba(160, 192, 228, 0.24)",
    popShadowSm:
      "0 7px 20px rgba(20, 56, 98, 0.09), inset 0 1px 0 rgba(255, 255, 255, 0.96), inset 0 -1px 0 rgba(160, 192, 228, 0.2)",
    panelShadow:
      "0 2px 6px rgba(20, 56, 98, 0.06), inset 0 1px 0 rgba(255, 255, 255, 0.98), inset 0 -1px 0 rgba(160, 192, 228, 0.18)",
    composerBg: "#fafdff",
    composerBorder: "#c4d7ec",
    composerFocusBorder: "#66afff",
    composerShadow:
      "0 4px 16px rgba(20, 56, 98, 0.065), inset 0 1px 0 rgba(255, 255, 255, 0.98), inset 0 -1px 0 rgba(160, 192, 228, 0.22)",
    bubbleBg: "linear-gradient(142deg, #f8fcff 0%, #e4f1fe 100%)",
    bubbleBorder: "#c2dcf8",
    bubbleShadow:
      "0 1px 3px rgba(20, 56, 98, 0.05), inset 0 1px 0 rgba(255, 255, 255, 0.95)",
    selectionBg: "rgba(0, 102, 214, 0.17)",
    selectionFg: "#0f1722",
  },
  [themeCatalogId("preset-liquid-prism")]: {
    rootClass: "pluginDark",
    statusSuccess: "#2dd4bf",
    statusWarning: "#f0b443",
    statusDanger: "#f06e6e",
    popShadow:
      "0 14px 34px rgba(2, 7, 14, 0.54), inset 0 1px 0 rgba(215, 238, 255, 0.15), inset 0 -1px 0 rgba(90, 165, 220, 0.08)",
    popShadowSm:
      "0 8px 22px rgba(2, 7, 14, 0.42), inset 0 1px 0 rgba(215, 238, 255, 0.13)",
    panelShadow:
      "0 2px 8px rgba(2, 7, 14, 0.4), inset 0 1px 0 rgba(215, 238, 255, 0.12)",
    composerBg: "#141d28",
    composerBorder: "#2b4056",
    composerFocusBorder: "rgba(77, 195, 255, 0.5)",
    composerShadow:
      "0 5px 18px rgba(2, 7, 14, 0.34), inset 0 1px 0 rgba(215, 238, 255, 0.14)",
    bubbleBg: "linear-gradient(145deg, #1b2d40 0%, #132130 100%)",
    bubbleBorder: "rgba(120, 205, 255, 0.26)",
    bubbleShadow: "inset 0 1px 0 rgba(215, 238, 255, 0.15)",
    selectionBg: "rgba(77, 195, 255, 0.24)",
    selectionFg: "#f2f8ff",
  },
  [themeCatalogId("preset-matcha-paper")]: {
    rootClass: "pluginLight",
    statusSuccess: "#1e7a52",
    statusWarning: "#9a6b15",
    statusDanger: "#b83c34",
    popShadow:
      "0 10px 24px rgba(23, 48, 33, 0.1), 0 1px 3px rgba(23, 48, 33, 0.05), inset 0 1px 0 rgba(255, 255, 255, 0.88)",
    popShadowSm: "0 6px 16px rgba(23, 48, 33, 0.08), inset 0 1px 0 rgba(255, 255, 255, 0.86)",
    panelShadow: "0 1px 3px rgba(23, 48, 33, 0.055), inset 0 1px 0 rgba(255, 255, 255, 0.86)",
    composerBg: "#fafcf8",
    composerBorder: "#cbd7c6",
    composerFocusBorder: "#6fa68a",
    composerShadow: "0 3px 10px rgba(23, 48, 33, 0.05), inset 0 1px 0 rgba(255, 255, 255, 0.92)",
    bubbleBg: "linear-gradient(150deg, #eff6eb 0%, #e1eee0 100%)",
    bubbleBorder: "#c5dac2",
    bubbleShadow: "inset 0 1px 0 rgba(255, 255, 255, 0.82)",
    selectionBg: "rgba(37, 107, 77, 0.18)",
    selectionFg: "#142019",
  },
  [themeCatalogId("preset-deep-forest")]: {
    rootClass: "pluginDark",
    statusSuccess: "#4db887",
    statusWarning: "#d8a648",
    statusDanger: "#df6e68",
    popShadow: "0 12px 28px rgba(4, 12, 9, 0.5), inset 0 1px 0 rgba(185, 235, 210, 0.09)",
    popShadowSm: "0 6px 18px rgba(4, 12, 9, 0.38), inset 0 1px 0 rgba(185, 235, 210, 0.08)",
    panelShadow: "0 2px 6px rgba(4, 12, 9, 0.34), inset 0 1px 0 rgba(185, 235, 210, 0.07)",
    composerBg: "#18231f",
    composerBorder: "#2e433a",
    composerFocusBorder: "rgba(77, 184, 135, 0.48)",
    composerShadow: "0 4px 14px rgba(4, 12, 9, 0.28), inset 0 1px 0 rgba(185, 235, 210, 0.08)",
    bubbleBg: "linear-gradient(150deg, #1f332b 0%, #172721 100%)",
    bubbleBorder: "rgba(122, 206, 166, 0.22)",
    bubbleShadow: "inset 0 1px 0 rgba(185, 235, 210, 0.1)",
    selectionBg: "rgba(77, 184, 135, 0.26)",
    selectionFg: "#eef7f2",
  },
  [themeCatalogId("preset-swiss-grid")]: {
    rootClass: "pluginLight",
    statusSuccess: "#127a4b",
    statusWarning: "#a16207",
    statusDanger: "#d71921",
    popShadow: "0 8px 22px rgba(0, 0, 0, 0.1), 0 1px 2px rgba(0, 0, 0, 0.08)",
    popShadowSm: "0 5px 14px rgba(0, 0, 0, 0.08)",
    panelShadow: "0 1px 2px rgba(0, 0, 0, 0.06)",
    composerBg: "#ffffff",
    composerBorder: "#c8c8cc",
    composerFocusBorder: "#d71921",
    composerShadow: "0 2px 6px rgba(0, 0, 0, 0.04)",
    composerRadius: "10px",
    bubbleBg: "linear-gradient(180deg, #f1f1f2 0%, #e9e9ec 100%)",
    bubbleBorder: "#d0d0d5",
    bubbleShadow: "inset 0 1px 0 rgba(255, 255, 255, 0.85)",
    bubbleRadius: "10px",
    selectionBg: "rgba(215, 25, 33, 0.14)",
    selectionFg: "#0b0b0c",
  },
  [themeCatalogId("preset-nothing-mono")]: {
    rootClass: "pluginDark",
    statusSuccess: "#34d399",
    statusWarning: "#fbbf24",
    statusDanger: "#ef333b",
    popShadow: "0 14px 32px rgba(0, 0, 0, 0.58), inset 0 1px 0 rgba(255, 255, 255, 0.07)",
    popShadowSm: "0 8px 20px rgba(0, 0, 0, 0.46), inset 0 1px 0 rgba(255, 255, 255, 0.06)",
    panelShadow: "0 2px 8px rgba(0, 0, 0, 0.42), inset 0 1px 0 rgba(255, 255, 255, 0.06)",
    composerBg: "#151518",
    composerBorder: "#2e2e35",
    composerFocusBorder: "rgba(239, 51, 59, 0.56)",
    composerShadow: "0 4px 12px rgba(0, 0, 0, 0.34), inset 0 1px 0 rgba(255, 255, 255, 0.06)",
    composerRadius: "10px",
    bubbleBg: "linear-gradient(180deg, #212126 0%, #1a1a1f 100%)",
    bubbleBorder: "#34343c",
    bubbleShadow: "inset 0 1px 0 rgba(255, 255, 255, 0.07)",
    bubbleRadius: "10px",
    selectionBg: "rgba(239, 51, 59, 0.26)",
    selectionFg: "#ffffff",
  },
  [themeCatalogId("preset-rose-dawn")]: {
    rootClass: "pluginLight",
    statusSuccess: "#286983",
    statusWarning: "#b8741e",
    statusDanger: "#a64f67",
    popShadow:
      "0 10px 26px rgba(87, 65, 92, 0.11), 0 1px 3px rgba(87, 65, 92, 0.05), inset 0 1px 0 rgba(255, 252, 248, 0.92)",
    popShadowSm: "0 6px 18px rgba(87, 65, 92, 0.09), inset 0 1px 0 rgba(255, 252, 248, 0.9)",
    panelShadow: "0 1px 3px rgba(87, 65, 92, 0.06), inset 0 1px 0 rgba(255, 252, 248, 0.9)",
    composerBg: "#fffaf3",
    composerBorder: "#e1d5d1",
    composerFocusBorder: "#c47c90",
    composerShadow:
      "0 3px 12px rgba(87, 65, 92, 0.055), inset 0 1px 0 rgba(255, 255, 255, 0.94)",
    bubbleBg: "linear-gradient(150deg, #f8edf0 0%, #f1e2e6 100%)",
    bubbleBorder: "#e3cad1",
    bubbleShadow: "inset 0 1px 0 rgba(255, 252, 250, 0.88)",
    selectionBg: "rgba(166, 79, 103, 0.18)",
    selectionFg: "#2f2b46",
  },
  [themeCatalogId("preset-rose-pine")]: {
    rootClass: "pluginDark",
    statusSuccess: "#9ccfd8",
    statusWarning: "#f6c177",
    statusDanger: "#eb6f92",
    popShadow: "0 12px 30px rgba(10, 8, 18, 0.54), inset 0 1px 0 rgba(235, 188, 186, 0.11)",
    popShadowSm: "0 6px 18px rgba(10, 8, 18, 0.4), inset 0 1px 0 rgba(235, 188, 186, 0.09)",
    panelShadow: "0 2px 6px rgba(10, 8, 18, 0.36), inset 0 1px 0 rgba(235, 188, 186, 0.09)",
    composerBg: "#1f1d2e",
    composerBorder: "#3a3556",
    composerFocusBorder: "rgba(235, 188, 186, 0.46)",
    composerShadow: "0 4px 14px rgba(10, 8, 18, 0.32), inset 0 1px 0 rgba(235, 188, 186, 0.1)",
    bubbleBg: "linear-gradient(150deg, #2b243e 0%, #231d34 100%)",
    bubbleBorder: "rgba(235, 188, 186, 0.24)",
    bubbleShadow: "inset 0 1px 0 rgba(235, 188, 186, 0.12)",
    selectionBg: "rgba(235, 188, 186, 0.24)",
    selectionFg: "#f2f0fa",
  },
};

function deriveThemeMaterialSpec(theme: ThemeLike): ThemeMaterialSpec {
  const c = theme.colors;
  const isLight = theme.appearance === "light";
  const accent = isValidHex(c.accent) ? c.accent : c.foreground;
  if (isLight) {
    const bubbleTop = mixHex(c.raised, accent, 0.06);
    const bubbleBottom = mixHex(c.control, accent, 0.1);
    return {
      rootClass: "pluginLight",
      statusSuccess: "#187a52",
      statusWarning: "#a16207",
      statusDanger: "#c0392b",
      popShadow: `0 10px 26px ${withAlpha(c.foreground, 0.11)}, 0 1px 3px ${withAlpha(c.foreground, 0.05)}, inset 0 1px 0 rgba(255, 255, 255, 0.9)`,
      popShadowSm: `0 6px 18px ${withAlpha(c.foreground, 0.09)}, inset 0 1px 0 rgba(255, 255, 255, 0.88)`,
      panelShadow: `0 1px 3px ${withAlpha(c.foreground, 0.06)}, inset 0 1px 0 rgba(255, 255, 255, 0.9)`,
      composerBg: c.raised,
      composerBorder: c.border,
      composerFocusBorder: mixHex(c.border, accent, 0.48),
      composerShadow: `0 3px 12px ${withAlpha(c.foreground, 0.055)}, inset 0 1px 0 rgba(255, 255, 255, 0.94)`,
      bubbleBg: `linear-gradient(150deg, ${bubbleTop} 0%, ${bubbleBottom} 100%)`,
      bubbleBorder: mixHex(c.border, accent, 0.22),
      bubbleShadow: "inset 0 1px 0 rgba(255, 255, 255, 0.86)",
      selectionBg: withAlpha(accent, 0.18),
      selectionFg: c.foreground,
    };
  }
  const bubbleTop = mixHex(c.control, accent, 0.1);
  const bubbleBottom = mixHex(c.raised, accent, 0.06);
  return {
    rootClass: "pluginDark",
    statusSuccess: "#35c264",
    statusWarning: "#e5ad3c",
    statusDanger: "#e4716a",
    popShadow: `0 12px 30px rgba(0, 0, 0, 0.5), inset 0 1px 0 ${withAlpha(c.foreground, 0.09)}`,
    popShadowSm: `0 6px 18px rgba(0, 0, 0, 0.38), inset 0 1px 0 ${withAlpha(c.foreground, 0.08)}`,
    panelShadow: `0 2px 6px rgba(0, 0, 0, 0.34), inset 0 1px 0 ${withAlpha(c.foreground, 0.07)}`,
    composerBg: c.raised,
    composerBorder: c.border,
    composerFocusBorder: withAlpha(accent, 0.48),
    composerShadow: `0 4px 14px rgba(0, 0, 0, 0.28), inset 0 1px 0 ${withAlpha(c.foreground, 0.08)}`,
    bubbleBg: `linear-gradient(150deg, ${bubbleTop} 0%, ${bubbleBottom} 100%)`,
    bubbleBorder: withAlpha(accent, 0.24),
    bubbleShadow: `inset 0 1px 0 ${withAlpha(c.foreground, 0.1)}`,
    selectionBg: withAlpha(accent, 0.25),
    selectionFg: c.foreground,
  };
}

function buildThemeMaterialCss(
  spec: ThemeMaterialSpec,
  activeTheme: ThemeLike | null,
  includeSurfaceMaterial: boolean,
): string {
  const root = `:root.${spec.rootClass}`;
  const isLight = spec.rootClass === "pluginLight";
  const shadowVar = isLight ? "--ts-pop-shadow-light" : "--ts-pop-shadow";
  const shadowSmVar = isLight ? "--ts-pop-shadow-sm-light" : "--ts-pop-shadow-sm";
  const composerRadiusLine = spec.composerRadius
    ? `\n  border-radius: ${spec.composerRadius} !important;`
    : "";
  const bubbleRadiusLine = spec.bubbleRadius
    ? `\n  border-radius: ${spec.bubbleRadius} !important;`
    : "";

  const tintAlpha = isLight ? 0.12 : 0.16;
  const palette = activeTheme?.colors;
  const accentHex = palette && isValidHex(palette.accent) ? palette.accent : "";
  const borderAccent =
    palette && isValidHex(palette.border) && isValidHex(palette.foreground)
      ? mixHex(palette.border, palette.foreground, isLight ? 0.13 : 0.16)
      : "";
  const borderFocus =
    palette && isValidHex(palette.border)
      ? mixHex(
          palette.border,
          accentHex || (isValidHex(palette.ring) ? palette.ring : palette.foreground),
          isLight ? 0.44 : 0.5,
        )
      : "";
  const accentFg =
    palette && accentHex && isValidHex(palette.background) && isValidHex(palette.foreground)
      ? pickOnAccent(accentHex, palette.background, palette.foreground)
      : "";
  const destructiveFg =
    palette && isValidHex(palette.background) && isValidHex(palette.foreground)
      ? pickOnAccent(spec.statusDanger, palette.background, palette.foreground)
      : "#ffffff";
  const runningDot = accentHex || (isLight ? "#268ae0" : "#5caaf6");

  // Always complete Paseo 0.21.1's semantic color ladder on active plugin themes
  // (hosts flatten borderAccent=border, hardcode destructive/status tints/dots, and set accentForeground=background).
  const semanticLines = [
    `  --colors-status-success: ${spec.statusSuccess} !important;`,
    `  --colors-status-warning: ${spec.statusWarning} !important;`,
    `  --colors-status-danger: ${spec.statusDanger} !important;`,
    `  --colors-status-success-tint: ${withAlpha(spec.statusSuccess, tintAlpha)} !important;`,
    `  --colors-status-warning-tint: ${withAlpha(spec.statusWarning, tintAlpha)} !important;`,
    `  --colors-status-danger-tint: ${withAlpha(spec.statusDanger, tintAlpha)} !important;`,
    `  --colors-status-dot-success: ${spec.statusSuccess} !important;`,
    `  --colors-status-dot-warning: ${spec.statusWarning} !important;`,
    `  --colors-status-dot-danger: ${spec.statusDanger} !important;`,
    `  --colors-status-dot-running: ${runningDot} !important;`,
    `  --colors-destructive: ${spec.statusDanger} !important;`,
    `  --colors-destructive-foreground: ${destructiveFg} !important;`,
    `  --colors-diff-addition: ${spec.statusSuccess} !important;`,
    `  --colors-diff-deletion: ${spec.statusDanger} !important;`,
    ...(borderAccent ? [`  --colors-border-accent: ${borderAccent} !important;`] : []),
    ...(borderFocus ? [`  --colors-border-focus: ${borderFocus} !important;`] : []),
    ...(accentFg ? [`  --colors-accent-foreground: ${accentFg} !important;`] : []),
    ...(includeSurfaceMaterial
      ? [`  ${shadowVar}: ${spec.popShadow};`, `  ${shadowSmVar}: ${spec.popShadowSm};`]
      : []),
  ];

  const baseBlock = `${root} {\n${semanticLines.join("\n")}\n}\n${root} ::selection {\n  background-color: ${spec.selectionBg};\n  color: ${spec.selectionFg};\n}`;

  if (!includeSurfaceMaterial) {
    return baseBlock;
  }

  return `${baseBlock}
${root}[data-ts-window="floating"] [data-ts-win="panel"] {
  box-shadow: ${spec.panelShadow};
}
${root} [data-ts-part="composer"] {
  background-color: ${spec.composerBg} !important;
  border-color: ${spec.composerBorder} !important;
  box-shadow: ${spec.composerShadow};${composerRadiusLine}
}
${root} [data-ts-part="composer"]:focus-within {
  border-color: ${spec.composerFocusBorder} !important;
}
${root} [data-testid="composer-fullscreen"] [data-ts-part="composer"] {
  background-color: transparent !important;
  border-color: transparent !important;
  box-shadow: none !important;
}
${root} ${USER_MESSAGE_BUBBLE_SEL} {
  background-image: ${spec.bubbleBg};
  border: 1px solid ${spec.bubbleBorder} !important;
  box-shadow: ${spec.bubbleShadow};${bubbleRadiusLine}
}`;
}

/** Build feature-scoped desktop/web polish stylesheets so toggling one switch never rewrites unrelated CSS. */
export function buildStudioPolishCssSlices(
  polish: PolishOptions,
  activeThemeHasSidebar: boolean,
  activePluginThemeId: string | null = null,
  activeTheme: ThemeLike | null = null,
): StudioPolishCssSlices {
  const explorerBg =
    polish.syncExplorerSidebarBg && activeThemeHasSidebar
      ? '[data-testid="workspace-explorer-sidebar"] [data-testid="workspace-tabs-row"] { background-color: var(--colors-surface-sidebar) !important; }'
      : "";

  const materialSpec = activePluginThemeId
    ? (THEME_MATERIAL_MAP[activePluginThemeId] ??
      (activeTheme ? deriveThemeMaterialSpec(activeTheme) : undefined))
    : undefined;
  const themeMaterial = materialSpec
    ? buildThemeMaterialCss(materialSpec, activeTheme, polish.uiSurfaceSkin)
    : "";

  const lightPalette =
    activeTheme && activeTheme.appearance === "light" ? activeTheme.colors : null;
  const strongPluginFg =
    lightPalette && isValidHex(lightPalette.foreground)
      ? mixHex(lightPalette.foreground, "#000000", 0.78)
      : "#000000";
  const strongPluginMuted =
    lightPalette && isValidHex(lightPalette.mutedForeground)
      ? mixHex(lightPalette.mutedForeground, "#000000", 0.56)
      : "#18181b";
  const strongPluginExtraMuted =
    lightPalette && isValidHex(lightPalette.foregroundExtraMuted)
      ? mixHex(lightPalette.foregroundExtraMuted, "#000000", 0.44)
      : lightPalette && isValidHex(lightPalette.mutedForeground)
        ? mixHex(lightPalette.mutedForeground, "#000000", 0.34)
        : "#3f3f46";

  const strongLightInk = polish.strongLightInk
    ? `:root.light {
  --colors-foreground: #000000 !important;
  --colors-popover-foreground: #000000 !important;
  --colors-primary: #000000 !important;
  --colors-foreground-muted: #18181b !important;
  --colors-muted-foreground: #18181b !important;
  --colors-foreground-extra-muted: #3f3f46 !important;
  --colors-foreground-sidebar-hover: #000000 !important;
  --colors-foreground-sidebar-selected: #000000 !important;
}
:root.pluginLight {
  --colors-foreground: ${strongPluginFg} !important;
  --colors-popover-foreground: ${strongPluginFg} !important;
  --colors-primary: ${strongPluginFg} !important;
  --colors-foreground-muted: ${strongPluginMuted} !important;
  --colors-muted-foreground: ${strongPluginMuted} !important;
  --colors-foreground-extra-muted: ${strongPluginExtraMuted} !important;
  --colors-foreground-sidebar-hover: ${strongPluginFg} !important;
  --colors-foreground-sidebar-selected: ${strongPluginFg} !important;
}
:root:is(.light, .pluginLight) [data-cindy-sidebar="1"] :is([data-cindy-ink="folder"], [data-cindy-ink="primary"]) {
  color: var(--colors-foreground) !important;
}
:root:is(.light, .pluginLight) [data-cindy-sidebar="1"] [data-cindy-ink="muted"] {
  color: var(--colors-foreground-muted) !important;
}
@media (prefers-color-scheme: light) {
  :root:not(.dark):not(.darkZinc):not(.darkMidnight):not(.darkClaude):not(.darkGhostty):not(.darkNikus):not(.darkPureBlack):not(.pluginDark) {
    --colors-foreground: #000000 !important;
    --colors-popover-foreground: #000000 !important;
    --colors-primary: #000000 !important;
    --colors-foreground-muted: #18181b !important;
    --colors-muted-foreground: #18181b !important;
    --colors-foreground-extra-muted: #3f3f46 !important;
    --colors-foreground-sidebar-hover: #000000 !important;
    --colors-foreground-sidebar-selected: #000000 !important;
  }
  :root:not(.dark):not(.darkZinc):not(.darkMidnight):not(.darkClaude):not(.darkGhostty):not(.darkNikus):not(.darkPureBlack):not(.pluginDark) [data-cindy-sidebar="1"] :is([data-cindy-ink="folder"], [data-cindy-ink="primary"]) {
    color: var(--colors-foreground) !important;
  }
  :root:not(.dark):not(.darkZinc):not(.darkMidnight):not(.darkClaude):not(.darkGhostty):not(.darkNikus):not(.darkPureBlack):not(.pluginDark) [data-cindy-sidebar="1"] [data-cindy-ink="muted"] {
    color: var(--colors-foreground-muted) !important;
  }
}`
    : "";

  const subpixel = polish.subpixelAntialiased
    ? `html, body {
  -webkit-font-smoothing: subpixel-antialiased !important;
}`
    : "";

  const boldSidebar = polish.boldSidebarText
    ? `[data-ts-win="left"] [dir]:not([data-ts-ignore]):not([data-ts-ignore] *),
[data-testid="sidebar-nav-scroll"] [dir],
[data-testid="sidebar-pinned-section"] [dir],
[data-cindy-sidebar="1"] [data-cindy-ink="folder"],
[data-cindy-sidebar="1"] [data-cindy-ink="primary"],
[data-cindy-sidebar="1"] [data-cindy-ink="muted"],
[data-testid="sidebar-status-list-scroll"] [dir],
[data-testid="sidebar-project-workspace-list-scroll"] [dir],
[data-testid="sidebar-footer"] [dir],
[data-testid="settings-sidebar"] [dir],
[data-testid="workspace-explorer-sidebar"] [dir],
[data-testid="workspace-file-pane"] [dir],
[data-testid="files-pane-header"] [dir],
[data-testid="file-explorer-tree-scroll"] [dir],
[data-testid="changes-header"] [dir],
[data-testid="changes-repository-header"] [dir],
[data-testid="changes-file-tree"] [dir],
[data-testid="workspace-tabs-row"] [dir],
[data-testid="workspace-header-title"],
[data-testid="workspace-header-subtitle"],
[data-testid="composer-dock-header"] [dir],
[data-testid="new-workspace-header"] [dir],
[data-testid="new-workspace-header"] ~ div [dir]:not([data-ts-ignore]):not([data-ts-ignore] *),
[data-testid="new-workspace-project-picker-trigger"] [dir],
[data-testid="workspace-create-isolation-trigger"] [dir],
[data-testid="new-workspace-worktree-picker-trigger"] [dir],
[data-testid="new-workspace-ref-picker-trigger"] [dir],
[data-testid="new-workspace-launch-trigger"] [dir],
[data-testid="new-workspace-import-session"] [dir],
[data-testid="host-picker-trigger"] [dir],
[data-testid="sidebar-usage"] [dir],
[data-testid="usage-modal"] [dir],
[data-testid="background-work-panel"] [dir],
[data-testid="agent-heartbeats-panel"] [dir],
[data-testid="subagents-track-header-panel"] [dir],
[data-testid="agent-task-list-header-panel"] [dir],
[data-testid="sidebar-empty-add-project"] [dir],
[data-testid="sidebar-empty-import-session"] [dir],
[data-testid="sidebar-filter-empty-state"] [dir],
[data-testid="sidebar-project-empty-state"] [dir],
[data-cindy-sidebar="1"] [data-cindy-ink="primary"],
[data-cindy-sidebar="1"] [data-cindy-ink="muted"],
[data-ts-win="header"] [dir],
[data-testid="settings-detail-pane"] [data-ts-set="card"] [dir],
[data-testid="settings-detail-pane"]:not([data-ts-has-preserve]) [dir],
[data-testid="message-input-root"] [dir],
[data-testid="composer-track-scroll"] [dir],
[data-ts-part="composer-pill"] [dir],
[role="tooltip"] [dir],
[data-ts-surface] [dir],
[data-menu-surface="true"]:not([data-testid^="plugin-composer-pill-"]):not([data-ts-part="plugin-popover"]):not(:has([data-cindy-model-popover="1"], [data-ts-ignore], [data-pfd-ignore], [data-ptb-root])) [dir],
#pfd-context-menu,
#pfd-selection-toolbar,
#pfd-translate-popover,
#pfd-table-toolbar,
#ptb-context-menu,
[data-ts-part="dialog"]:not([data-ts-has-preserve]) [dir],
[data-testid="workspace-hover-card"] [dir],
[data-testid="command-center-panel"] [dir],
[data-testid="context-window-details"] [dir],
[data-testid="turn-metrics-details"] [dir],
[data-testid="chat-outline-preview"] [dir],
[data-testid="app-toast-message"],
[data-testid="app-toast-message"] [dir],
[data-testid="workspace-archived-toast"] [dir],
[data-testid="workspace-archived-name"],
[data-testid="workspace-archived-time"],
[data-testid="workspace-archived-branch"] [dir],
[data-testid="workspace-selection-toast"] [dir],
[data-testid="schedules-list"] [dir],
[data-testid="schedules-table"] [dir],
[data-testid="schedules-status-filter"] [dir],
[data-testid="schedules-empty"] [dir],
[data-ts-panel-kind="static"] [dir],
[data-testid^="community-links-"] [dir],
[data-ts-part="route-gate"] [dir],
[data-testid="workspace-loading"] [dir],
[data-ts-win="panel"] :is(input, textarea) {
  font-weight: 500 !important;
}
[data-ts-win="left"] [dir]:not([data-ts-ignore]):not([data-ts-ignore] *),
[data-testid="sidebar-nav-scroll"] [dir],
[data-testid="sidebar-pinned-section"] [dir],
[data-cindy-sidebar="1"] [data-cindy-ink="folder"],
[data-cindy-sidebar="1"] [data-cindy-ink="primary"],
[data-cindy-sidebar="1"] [data-cindy-ink="muted"],
[data-testid="sidebar-status-list-scroll"] [dir],
[data-testid="sidebar-project-workspace-list-scroll"] [dir],
[data-testid="sidebar-footer"] [dir],
[data-testid="settings-sidebar"] [dir],
[data-testid="workspace-explorer-sidebar"] [dir],
[data-ts-win="header"] [dir],
[role="tooltip"] [dir],
[data-ts-surface] [dir],
[data-menu-surface="true"]:not([data-testid^="plugin-composer-pill-"]):not([data-ts-part="plugin-popover"]):not(:has([data-cindy-model-popover="1"], [data-ts-ignore], [data-pfd-ignore], [data-ptb-root])) [dir] {
  opacity: 1 !important;
}
[data-testid^="sidebar-project-row-"] [dir],
[data-testid="sidebar-pinned-section-header"] [dir],
[data-testid="workspace-archived-name"],
[data-cindy-sidebar="1"] [data-cindy-ink="folder"],
[data-testid^="sidebar-status-group-"]:not([data-testid^="sidebar-status-group-rows-"]):not([data-testid^="sidebar-status-group-show-more-"]) [dir],
[data-ts-win="ws-label"],
[data-ts-win="ws-label"] [dir],
[data-ts-set="section-title"],
[data-ts-part="dialog-head"] [dir],
[data-ts-part="primary"] [dir],
[data-ts-part="gate-primary"] [dir],
[data-ts-part="route-gate-title"],
[data-ts-set="primary"] [dir] {
  font-weight: 600 !important;
}
[data-ts-set="page-title"] {
  font-weight: 700 !important;
}`
    : "";

  const crispChat = polish.crispChatText
    ? `.enrm-text,
[data-bcblock],
[data-testid="user-message"] [dir]:not([data-testid="user-message-timestamp"]) {
  color: var(--colors-foreground) !important;
  font-weight: 500 !important;
}
[data-testid="assistant-message"] [dir],
[data-testid="tool-call-group"] [dir],
[data-testid="tool-call-badge"] [dir],
[data-testid="turn-summary"] [dir],
[data-testid="turn-footer"] [dir],
[data-testid="turn-working-indicator"] [dir],
[data-testid="timeline-plan-card"] [dir],
[data-ts-part="permission"] [dir],
[data-testid="question-form-card"] [dir] {
  font-weight: 500 !important;
}
.enrm-text strong,
.enrm-text h1,
.enrm-text h2,
.enrm-text h3,
.enrm-text h4,
[data-bcblock] strong,
[data-bcblock] h1,
[data-bcblock] h2,
[data-bcblock] h3 {
  font-weight: 700 !important;
}`
    : "";

  const MD =
    ':is([data-testid="assistant-message"], [data-testid="timeline-plan-card"], [data-testid="workspace-file-pane"]) .enrm-text';
  const TABLE_MD =
    ':is([data-testid="assistant-message"], [data-testid="timeline-plan-card"], [data-testid="permission-plan-card"], [data-testid="workspace-file-pane"]) .enrm-text';
  const balancedColRules = Array.from({ length: MAX_BALANCED_TABLE_COLS }, (_, idx) => {
    const col = idx + 1;
    return `${TABLE_MD} table[${TS_TABLE_LAYOUT_ATTR}] > thead > tr:first-child > :is(th, td):nth-child(${col}),
${TABLE_MD} table[${TS_TABLE_LAYOUT_ATTR}] > tbody:first-child > tr:first-child > :is(th, td):nth-child(${col}),
${TABLE_MD} table[${TS_TABLE_LAYOUT_ATTR}] > tr:first-child > :is(th, td):nth-child(${col}) { width: var(--ts-c${col}) !important; }`;
  }).join("\n");
  // Prevent inherited `overflow-wrap: anywhere` / `word-break: break-word` from collapsing
  // min-content of short words (e.g. "Paseo" -> "Pas/eo") in narrow auto-layout table columns,
  // and enforce content-weighted fixed column widths when balanced by client/web.ts.
  const tableWrapGuard = `${TABLE_MD} table :is(th, td),
${TABLE_MD} table :is(th, td) :is(a, strong, b, em, i, code, span, p):not([data-pfd-chip]):not([data-pfd-chip] *):not(.katex):not(.katex *) {
  word-break: normal !important;
  overflow-wrap: break-word !important;
}
${TABLE_MD} table :is(th, td) .katex,
${TABLE_MD} table :is(th, td) .katex * {
  word-break: normal !important;
  overflow-wrap: normal !important;
}
${TABLE_MD} table :is(th, td) .katex-display {
  max-width: 100%;
  overflow-x: auto;
  overflow-y: hidden;
  padding: 2px 0;
}
${TABLE_MD} table[${TS_TABLE_LAYOUT_ATTR}="balanced"] {
  table-layout: fixed !important;
  width: 100% !important;
}
${TABLE_MD} table[${TS_TABLE_LAYOUT_ATTR}="scroll"] {
  table-layout: fixed !important;
  width: var(--ts-table-w, max-content) !important;
  min-width: 100% !important;
}
${TABLE_MD} table[${TS_TABLE_LAYOUT_ATTR}] :is(th, td) {
  box-sizing: border-box !important;
  vertical-align: top !important;
  min-width: 0 !important;
  max-width: none !important;
}
${TABLE_MD} table[${TS_TABLE_LAYOUT_ATTR}] thead th {
  line-height: 1.45;
}
${TABLE_MD} table[${TS_TABLE_LAYOUT_ATTR}] :is(th, td) code:not(pre code):not([data-pfd-chip]):not([data-pfd-chip] *) {
  -webkit-box-decoration-break: clone;
  box-decoration-break: clone;
}
${balancedColRules}`;

  let markdown = tableWrapGuard;
  if (polish.markdownVariant !== "paseo") {
    const isCalm = polish.markdownVariant === "calm";
    const isCompact = polish.markdownVariant === "compact";
    const isTerminal = polish.markdownVariant === "terminal";
    const lineHeight = isCalm ? "1.74" : isCompact ? "1.54" : isTerminal ? "1.58" : "1.68";
    const pGap = isCalm ? "0.86em" : isCompact ? "0.55em" : isTerminal ? "0.65em" : "0.78em";
    const h1Size = isCalm ? "1.32em" : isCompact ? "1.26em" : isTerminal ? "1.22em" : "1.38em";
    const h2Size = isCalm ? "1.17em" : isCompact ? "1.14em" : isTerminal ? "1.12em" : "1.22em";
    const h3Size = isCalm ? "1.06em" : isCompact ? "1.05em" : isTerminal ? "1.04em" : "1.09em";
    const cellPad = isCalm ? "9px 13px" : isCompact ? "5px 9px" : isTerminal ? "6px 10px" : "7px 11px";
    const radius = isTerminal ? "6px" : "10px";
    const headingWeight = isCalm ? "600" : "700";
    const headingFont = isTerminal
      ? "font-family: var(--ts-mono, ui-monospace, SFMono-Regular, Menlo, monospace) !important; letter-spacing: -0.015em;"
      : isCalm
        ? "letter-spacing: -0.014em;"
        : "letter-spacing: -0.012em;";

    const calmProseRules = isCalm
      ? `${MD} {
  font-weight: 400;
  letter-spacing: 0.005em;
}
${MD} strong,
${MD} b {
  font-weight: 600;
  color: var(--colors-foreground);
}
${MD} ul ul,
${MD} ol ul {
  list-style-type: disc;
  margin-top: 0.28em;
  margin-bottom: 0.34em;
  padding-left: 1.24em;
}
${MD} ul ul li::marker,
${MD} ol ul li::marker {
  color: color-mix(in srgb, var(--colors-foreground-muted) 62%, transparent);
  font-size: 0.82em;
}`
      : "";

    const inlineCodeRule = isCalm
      ? `${MD} code:not(pre code):not([data-pfd-chip]):not([data-pfd-chip] *) {
  padding: 1.5px 5.5px;
  border-radius: 5px;
  background-color: color-mix(in srgb, var(--colors-foreground) 6%, transparent);
  border: 0;
  font-size: 0.875em;
  font-weight: 400;
}`
      : `${MD} code:not(pre code):not([data-pfd-chip]):not([data-pfd-chip] *) {
  padding: 1.5px 5px;
  border-radius: ${isTerminal ? "4px" : "5px"};
  background-color: color-mix(in srgb, var(--colors-surface2) 72%, transparent);
  border: 1px solid color-mix(in srgb, var(--colors-border) 55%, transparent);
  font-size: 0.88em;
}`;

    const tableRules = isCalm
      ? `${MD} table {
  width: 100%;
  table-layout: auto;
  border-collapse: separate;
  border-spacing: 0;
  margin: 0.9em 0;
  border: 1px solid color-mix(in srgb, var(--colors-border) 62%, transparent);
  border-radius: ${radius};
  overflow: hidden;
  font-size: 0.92em;
  font-variant-numeric: tabular-nums;
}
${MD} thead th {
  background-color: color-mix(in srgb, var(--colors-surface1) 82%, transparent);
  color: var(--colors-foreground-muted);
  font-weight: 500;
  font-size: 0.88em;
  text-align: left;
  padding: 8px 13px;
  border-bottom: 1px solid color-mix(in srgb, var(--colors-border) 64%, transparent);
}
${MD} tbody td {
  padding: ${cellPad};
  border-bottom: 1px solid color-mix(in srgb, var(--colors-border) 38%, transparent);
  vertical-align: top;
}
${MD} tbody tr:last-child td {
  border-bottom: 0;
}
${MD} tbody tr:hover td {
  background-color: color-mix(in srgb, var(--colors-surface1) 52%, transparent);
}
${tableWrapGuard}`
      : `${MD} table {
  width: 100%;
  table-layout: auto;
  border-collapse: separate;
  border-spacing: 0;
  margin: ${isCompact ? "0.65em 0" : "0.85em 0"};
  border: 1px solid color-mix(in srgb, var(--colors-border) 82%, transparent);
  border-radius: ${radius};
  overflow: hidden;
  font-size: ${isCompact ? "0.91em" : "0.93em"};
  font-variant-numeric: tabular-nums;
}
${MD} thead th {
  background-color: color-mix(in srgb, var(--colors-surface2) 76%, var(--colors-surface1));
  color: var(--colors-foreground);
  font-weight: 600;
  text-align: left;
  padding: ${cellPad};
  border-bottom: 1px solid color-mix(in srgb, var(--colors-border) 88%, transparent);
  ${isTerminal ? "font-family: var(--ts-mono, ui-monospace, SFMono-Regular, Menlo, monospace); font-size: 0.88em; letter-spacing: 0.02em;" : ""}
}
${MD} tbody td {
  padding: ${cellPad};
  border-bottom: 1px solid color-mix(in srgb, var(--colors-border) 46%, transparent);
  vertical-align: top;
}
${MD} tbody tr:hover td {
  background-color: color-mix(in srgb, var(--colors-surface1) 66%, transparent);
}
${MD} th + th,
${MD} td + td {
  border-left: 1px solid color-mix(in srgb, var(--colors-border) 42%, transparent);
}
${tableWrapGuard}`;

    markdown = `${MD} {
  line-height: ${lineHeight};
}
${calmProseRules}
${MD} p {
  margin-top: 0;
  margin-bottom: ${pGap};
  line-height: ${lineHeight};
}
${MD} h1,
${MD} h2,
${MD} h3,
${MD} h4 {
  color: var(--colors-foreground);
  font-weight: ${headingWeight};
  line-height: 1.35;
  ${headingFont}
}
${MD} h1 {
  font-size: ${h1Size};
  margin-top: ${isCompact ? "1.0em" : isCalm ? "1.35em" : "1.25em"};
  margin-bottom: ${isCompact ? "0.45em" : "0.55em"};
  padding-bottom: ${isCalm ? "0.24em" : "0.28em"};
  border-bottom: 1px solid color-mix(in srgb, var(--colors-border) ${isCalm ? "52%" : "72%"}, transparent);
}
${MD} h2 {
  font-size: ${h2Size};
  margin-top: ${isCompact ? "0.95em" : isCalm ? "1.28em" : "1.18em"};
  margin-bottom: ${isCompact ? "0.38em" : "0.48em"};
  ${isCalm ? "" : "padding-bottom: 0.22em;\n  border-bottom: 1px solid color-mix(in srgb, var(--colors-border) 48%, transparent);"}
}
${MD} h3 {
  font-size: ${h3Size};
  margin-top: ${isCompact ? "0.82em" : isCalm ? "1.08em" : "1.0em"};
  margin-bottom: ${isCompact ? "0.3em" : "0.38em"};
}
${MD} h4 {
  font-size: 1em;
  margin-top: 0.75em;
  margin-bottom: 0.28em;
}
${MD} ul,
${MD} ol {
  margin-top: 0.25em;
  margin-bottom: ${pGap};
  padding-left: ${isCompact ? "1.35em" : isCalm ? "1.38em" : "1.5em"};
}
${MD} li {
  margin-bottom: ${isCompact ? "0.2em" : isCalm ? "0.4em" : "0.3em"};
  line-height: ${lineHeight};
}
${MD} li::marker {
  color: ${isCalm ? "color-mix(in srgb, var(--colors-foreground-muted) 80%, transparent)" : "var(--colors-foreground-muted)"};
}
${MD} blockquote,
${MD} .enrm-admonition {
  margin: ${isCompact ? "0.55em 0" : isCalm ? "0.85em 0" : "0.75em 0"};
  padding: ${isCompact ? "6px 11px" : isCalm ? "8px 14px" : "8px 13px"};
  border-left: ${isCalm ? "2.5px" : "3px"} solid ${isTerminal ? "var(--colors-accent)" : isCalm ? "color-mix(in srgb, var(--colors-accent) 52%, var(--colors-border))" : "color-mix(in srgb, var(--colors-accent) 68%, var(--colors-border))"};
  border-radius: 0 ${radius} ${radius} 0;
  background-color: color-mix(in srgb, var(--colors-surface1) ${isCalm ? "48%" : "68%"}, transparent);
  color: var(--colors-foreground);
}
${MD} hr {
  border: 0;
  border-top: 1px solid color-mix(in srgb, var(--colors-border) ${isCalm ? "54%" : "68%"}, transparent);
  margin: ${isCompact ? "0.9em 0" : "1.15em 0"};
}
${inlineCodeRule}
${MD} pre,
${MD} [data-paseo-markdown-tag="pre"] {
  border-radius: ${radius};
  border: 1px solid color-mix(in srgb, var(--colors-border) ${isCalm ? "58%" : "72%"}, transparent);
  overflow-x: auto;
}
${tableRules}
${MD} a {
  text-underline-offset: 3px;
  text-decoration-thickness: 1px;
}
${USER_MESSAGE_BUBBLE_SEL} {
  border: 1px solid color-mix(in srgb, var(--colors-border) ${isCalm ? "48%" : "62%"}, transparent);${isTerminal ? "\n  border-radius: 8px;" : ""}
}`;
  }

  const customCss = polish.customCssEnabled ? polish.customCss.trim() : "";

  return {
    explorerBg,
    themeMaterial,
    strongLightInk,
    subpixel,
    boldSidebar,
    crispChat,
    markdown,
    customCss,
  };
}

/** Build the combined optional desktop/web reading-contrast & custom CSS stylesheet. */
export function buildStudioPolishCss(
  polish: PolishOptions,
  activeThemeHasSidebar: boolean,
  activePluginThemeId: string | null = null,
): string {
  const slices = buildStudioPolishCssSlices(polish, activeThemeHasSidebar, activePluginThemeId);
  return Object.values(slices)
    .filter(Boolean)
    .join("\n\n");
}

const ImportSingleThemeSchema = z.object({
  name: z.string().trim().min(1).max(MAX_THEME_NAME_LENGTH),
  appearance: z.enum(["light", "dark"]),
  colors: ThemePaletteSchema,
  id: z.string().optional(),
});

const ImportPackSchema = z.object({
  format: z.literal("paseo-theme-studio").optional(),
  themes: z.array(ImportSingleThemeSchema).min(1).max(MAX_CUSTOM_THEMES),
});

export interface ImportedThemeCandidate {
  name: string;
  appearance: "light" | "dark";
  colors: ThemePalette;
}

/** Parse either a single theme JSON object or a `{ themes: [...] }` theme pack JSON. */
export function parseImportedThemesJson(raw: string):
  | { ok: true; themes: ImportedThemeCandidate[] }
  | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.trim());
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Invalid JSON",
    };
  }

  const pack = ImportPackSchema.safeParse(parsed);
  if (pack.success) {
    return {
      ok: true,
      themes: pack.data.themes.map((t) => ({
        name: t.name,
        appearance: t.appearance,
        colors: t.colors,
      })),
    };
  }

  const single = ImportSingleThemeSchema.safeParse(parsed);
  if (single.success) {
    return {
      ok: true,
      themes: [
        {
          name: single.data.name,
          appearance: single.data.appearance,
          colors: single.data.colors,
        },
      ],
    };
  }

  return {
    ok: false,
    error: "JSON must contain { name, appearance, colors } or { themes: [...] } with valid #rrggbb hex colors.",
  };
}

export function serializeThemeExport(themes: readonly ThemeLike[]): string {
  const payload =
    themes.length === 1
      ? {
          format: "paseo-theme-studio",
          version: 1,
          name: themes[0]!.name,
          appearance: themes[0]!.appearance,
          colors: themes[0]!.colors,
        }
      : {
          format: "paseo-theme-studio",
          version: 1,
          themes: themes.map((t) => ({
            name: t.name,
            appearance: t.appearance,
            colors: t.colors,
          })),
        };
  return JSON.stringify(payload, null, 2);
}

/** Find any curated or custom theme matching a query string (used by `/theme <query>`). */
export function matchThemeByQuery(
  query: string,
  customThemes: readonly CustomTheme[],
  hiddenPresetIds: readonly string[] = [],
): ThemeLike | undefined {
  const q = query.trim().toLowerCase();
  if (!q) return undefined;
  const hiddenSet = new Set(hiddenPresetIds);
  const all: Array<{ item: ThemeLike; keys: string[] }> = [
    ...customThemes.map((t) => ({
      item: t,
      keys: [t.id.toLowerCase(), t.name.toLowerCase()],
    })),
    ...CURATED_PRESETS.filter((p) => !hiddenSet.has(p.id)).map((p) => ({
      item: p,
      keys: [
        p.id.toLowerCase(),
        p.id.replace(/^preset-/, "").toLowerCase(),
        p.name.toLowerCase(),
        p.nameZh.toLowerCase(),
      ],
    })),
  ];

  const exact = all.find((entry) => entry.keys.some((k) => k === q));
  if (exact) return exact.item;
  const partial = all.find((entry) => entry.keys.some((k) => k.includes(q)));
  return partial?.item;
}
