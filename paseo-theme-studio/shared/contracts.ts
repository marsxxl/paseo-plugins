import {
  defineSettings,
  type PluginThemeColors,
  type PluginThemeContribution,
} from "@getpaseo/plugin";
import { z } from "zod";
import { HEX_COLOR_RE, isValidHex, normalizeHexInput } from "./color-math";
import { CURATED_PRESETS, type ThemePalette } from "./presets";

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
  /** Patch remaining untranslated English chrome labels in zh-CN desktop/web UI (off by default on Paseo 0.19+ native zh-CN). */
  zhUiPatch: z.boolean().default(false),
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
  favoriteThemeIds: z
    .array(z.string())
    .max(16)
    .default([
      "preset-ivory",
      "preset-ivory-ink",
      "preset-codex-dark",
      "preset-claude-dark",
      "preset-porcelain-sky",
      "preset-porcelain-obsidian",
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
  version: 4,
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
  porcelainMaterial: string;
  strongLightInk: string;
  subpixel: string;
  boldSidebar: string;
  crispChat: string;
  markdown: string;
  customCss: string;
}

const PORCELAIN_SKY_CATALOG_ID = themeCatalogId("preset-porcelain-sky");
const PORCELAIN_OBSIDIAN_CATALOG_ID = themeCatalogId("preset-porcelain-obsidian");

/** Build feature-scoped desktop/web polish stylesheets so toggling one switch never rewrites unrelated CSS. */
export function buildStudioPolishCssSlices(
  polish: PolishOptions,
  activeThemeHasSidebar: boolean,
  activePluginThemeId: string | null = null,
): StudioPolishCssSlices {
  const explorerBg =
    polish.syncExplorerSidebarBg && activeThemeHasSidebar
      ? '[data-testid="workspace-explorer-sidebar"] [data-testid="workspace-tabs-row"] { background-color: var(--colors-surface-sidebar) !important; }'
      : "";

  let porcelainMaterial = "";
  if (polish.uiSurfaceSkin && activePluginThemeId === PORCELAIN_SKY_CATALOG_ID) {
    porcelainMaterial = `:root.pluginLight {
  --colors-status-success: #077a57 !important;
  --colors-status-warning: #946200 !important;
  --colors-status-danger: #c0392b !important;
  --ts-pop-shadow-light: 0 10px 26px rgba(24, 58, 108, 0.11), 0 1px 3px rgba(24, 58, 108, 0.05), inset 0 1px 0 rgba(255, 255, 255, 0.92);
  --ts-pop-shadow-sm-light: 0 6px 18px rgba(24, 58, 108, 0.09), inset 0 1px 0 rgba(255, 255, 255, 0.9);
}
:root.pluginLight[data-ts-window="floating"] [data-ts-win="panel"] {
  box-shadow: 0 1px 3px rgba(24, 58, 108, 0.06), inset 0 1px 0 rgba(255, 255, 255, 0.92);
}
:root.pluginLight [data-ts-part="composer"] {
  background-color: #ffffff !important;
  border-color: #d5e1f2 !important;
  box-shadow: 0 3px 12px rgba(24, 58, 108, 0.055), inset 0 1px 0 rgba(255, 255, 255, 0.96);
}
:root.pluginLight [data-ts-part="composer"]:focus-within {
  border-color: #9dc1fb !important;
}
:root.pluginLight [data-testid="composer-fullscreen"] [data-ts-part="composer"] {
  background-color: transparent !important;
  border-color: transparent !important;
  box-shadow: none !important;
}
:root.pluginLight [data-testid="user-message"] {
  background-image: linear-gradient(148deg, #f3f8ff 0%, #e6f0fe 100%);
  border-color: #cfe0f9 !important;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.88);
}
:root.pluginLight ::selection {
  background-color: rgba(28, 105, 219, 0.18);
  color: #111824;
}`;
  } else if (polish.uiSurfaceSkin && activePluginThemeId === PORCELAIN_OBSIDIAN_CATALOG_ID) {
    porcelainMaterial = `:root.pluginDark {
  --colors-status-success: #20c997 !important;
  --colors-status-warning: #e5ad3c !important;
  --colors-status-danger: #e4716a !important;
  --ts-pop-shadow: 0 12px 30px rgba(4, 8, 15, 0.48), inset 0 1px 0 rgba(205, 222, 248, 0.1);
  --ts-pop-shadow-sm: 0 6px 18px rgba(4, 8, 15, 0.36), inset 0 1px 0 rgba(205, 222, 248, 0.09);
}
:root.pluginDark[data-ts-window="floating"] [data-ts-win="panel"] {
  box-shadow: 0 2px 6px rgba(4, 8, 15, 0.34), inset 0 1px 0 rgba(205, 222, 248, 0.08);
}
:root.pluginDark [data-ts-part="composer"] {
  background-color: #18202f !important;
  border-color: #2b3a52 !important;
  box-shadow: 0 4px 14px rgba(4, 8, 15, 0.28), inset 0 1px 0 rgba(205, 222, 248, 0.09);
}
:root.pluginDark [data-ts-part="composer"]:focus-within {
  border-color: rgba(104, 164, 255, 0.46) !important;
}
:root.pluginDark [data-testid="composer-fullscreen"] [data-ts-part="composer"] {
  background-color: transparent !important;
  border-color: transparent !important;
  box-shadow: none !important;
}
:root.pluginDark [data-testid="user-message"] {
  background-image: linear-gradient(150deg, #21324e 0%, #19263c 100%);
  border-color: rgba(140, 186, 255, 0.24) !important;
  box-shadow: inset 0 1px 0 rgba(205, 222, 248, 0.11);
}
:root.pluginDark ::selection {
  background-color: rgba(104, 164, 255, 0.26);
  color: #f4f7fc;
}`;
  }

  const strongLightInk = polish.strongLightInk
    ? `:root.light,
:root.pluginLight {
  --colors-foreground: #000000 !important;
  --colors-popover-foreground: #000000 !important;
  --colors-primary: #000000 !important;
  --colors-foreground-muted: #18181b !important;
  --colors-muted-foreground: #18181b !important;
  --colors-foreground-extra-muted: #3f3f46 !important;
  --colors-foreground-sidebar-hover: #000000 !important;
  --colors-foreground-sidebar-selected: #000000 !important;
}
@media (prefers-color-scheme: light) {
  :root:not(.dark):not(.darkZinc):not(.darkMidnight):not(.darkClaude):not(.darkGhostty):not(.darkPureBlack):not(.pluginDark) {
    --colors-foreground: #000000 !important;
    --colors-popover-foreground: #000000 !important;
    --colors-primary: #000000 !important;
    --colors-foreground-muted: #18181b !important;
    --colors-muted-foreground: #18181b !important;
    --colors-foreground-extra-muted: #3f3f46 !important;
    --colors-foreground-sidebar-hover: #000000 !important;
    --colors-foreground-sidebar-selected: #000000 !important;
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
[data-testid="sidebar-scroll-body"] [dir],
[data-testid="sidebar-pinned-section"] [dir],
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
[data-ts-win="header"] [dir],
[data-testid="settings-detail-pane"] [data-ts-set="card"] [dir],
[data-testid="settings-detail-pane"]:not([data-ts-has-preserve]) [dir],
[data-testid="message-input-root"] [dir],
[data-testid="composer-track-scroll"] [dir],
[data-ts-part="composer-pill"] [dir],
[role="tooltip"] [dir],
[data-ts-surface] [dir],
[data-menu-surface="true"] [dir],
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
[data-testid="workspace-selection-toast"] [dir],
[data-testid="schedules-list"] [dir],
[data-testid="schedules-table"] [dir],
[data-testid="schedules-status-filter"] [dir],
[data-testid="sessions-empty"] [dir],
[data-testid="schedules-empty"] [dir],
[data-ts-panel-kind="static"] [dir],
[data-testid="open-project-submit"] [dir],
[data-testid="open-project-import-session"] [dir],
[data-testid="open-project-setup-providers"] [dir],
[data-testid="open-project-pair-device"] [dir],
[data-testid^="community-links-"] [dir],
[data-ts-part="route-gate"] [dir],
[data-testid="workspace-loading"] [dir],
[data-ts-win="panel"] :is(input, textarea) {
  font-weight: 500 !important;
}
[data-ts-win="left"] [dir]:not([data-ts-ignore]):not([data-ts-ignore] *),
[data-testid="sidebar-nav-scroll"] [dir],
[data-testid="sidebar-scroll-body"] [dir],
[data-testid="sidebar-pinned-section"] [dir],
[data-testid="sidebar-status-list-scroll"] [dir],
[data-testid="sidebar-project-workspace-list-scroll"] [dir],
[data-testid="sidebar-footer"] [dir],
[data-testid="settings-sidebar"] [dir],
[data-testid="workspace-explorer-sidebar"] [dir],
[data-ts-win="header"] [dir],
[role="tooltip"] [dir],
[data-ts-surface] [dir],
[data-menu-surface="true"] [dir] {
  opacity: 1 !important;
}
[data-testid^="sidebar-project-row-"] [dir],
[data-testid="sidebar-pinned-section-header"] [dir],
[data-testid^="sidebar-status-group-"]:not([data-testid^="sidebar-status-group-rows-"]):not([data-testid^="sidebar-status-group-show-more-"]) [dir],
[data-ts-win="ws-label"],
[data-ts-win="ws-label"] [dir],
[data-ts-set="section-title"],
[data-ts-part="dialog-head"] [dir],
[data-ts-part="primary"] [dir],
[data-ts-part="gate-primary"] [dir],
[data-ts-part="route-gate-title"],
[data-testid="open-project-submit"] > div > [dir]:first-child,
[data-testid="open-project-import-session"] > div > [dir]:first-child,
[data-testid="open-project-setup-providers"] > div > [dir]:first-child,
[data-testid="open-project-pair-device"] > div > [dir]:first-child,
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

  let markdown = "";
  if (polish.markdownVariant !== "paseo") {
    const MD =
      ':is([data-testid="assistant-message"], [data-testid="timeline-plan-card"], [data-testid="workspace-file-pane"]) .enrm-text';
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
}`
      : `${MD} table {
  width: 100%;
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
}`;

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
[data-testid="user-message"] {
  border: 1px solid color-mix(in srgb, var(--colors-border) ${isCalm ? "48%" : "62%"}, transparent);
  border-radius: ${isTerminal ? "8px" : "14px"};
}`;
  }

  const customCss = polish.customCssEnabled ? polish.customCss.trim() : "";

  return {
    explorerBg,
    porcelainMaterial,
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
): ThemeLike | undefined {
  const q = query.trim().toLowerCase();
  if (!q) return undefined;
  const all: Array<{ item: ThemeLike; keys: string[] }> = [
    ...customThemes.map((t) => ({
      item: t,
      keys: [t.id.toLowerCase(), t.name.toLowerCase()],
    })),
    ...CURATED_PRESETS.map((p) => ({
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
