import type { PluginTheme } from "@getpaseo/plugin";
import { Platform } from "react-native";
import {
  isValidHex,
  mixHex,
  normalizeHexInput,
  pickOnAccent,
  relativeLuminance,
  rgbToHex,
} from "../shared/color-math";
import {
  PLUGIN_ID,
  ThemeStudioSettingsSchema,
  type StudioPolishCssSlices,
  type ThemeStudioSettings,
  type WindowStyle,
} from "../shared/contracts";
import {
  CHROME_ROOT_FLAGS_CSS,
  MODEL_PICKER_CSS,
  QUIET_HEADER_CSS,
  SLASH_GLIDE_MS,
  SURFACE_SELECTOR,
  TS_CINDY_SIDEBAR_ATTR,
  TS_EXPANDED_ATTR,
  TS_FOOTER_EXTRA_ATTR,
  TS_HEADER_GIT_WRAP_ATTR,
  TS_PICKER_ATTR,
  TS_PROJECT_BADGE_ATTR,
  TS_SCHEDULES_WRAP_ATTR,
  TS_SURFACE_ATTR,
  TS_WIN_ATTR,
  UI_SURFACE_CSS,
  WINDOW_CHROME_CSS,
} from "./chrome-css";
import {
  translatePlaceholder,
  translateUiString,
  type ZhL10nScope,
} from "../shared/zh-l10n-dict";
import {
  computeBalancedTableLayout,
  MAX_BALANCED_TABLE_COLS,
  MAX_SAMPLED_TABLE_ROWS,
  TS_TABLE_LAYOUT_ATTR,
} from "../shared/table-balance";
import { guardCssRuleList, type CssRuleLike } from "./css-guard";
import type { ResolvedLocale } from "./i18n";

// Keep minimal DOM declarations strictly inside client/web.ts so tsconfig stays DOM-free.
interface WebStyleDecl {
  position: string;
  left: string;
  top: string;
  width: string;
  height: string;
  opacity: string;
  pointerEvents: string;
  getPropertyValue(name: string): string;
  setProperty(name: string, value: string, priority?: string): void;
  removeProperty(name: string): string;
}

interface WebRect {
  top: number;
  left: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

interface WebCanvas2DContext {
  font: string;
  measureText(text: string): {
    fontBoundingBoxAscent?: number;
    fontBoundingBoxDescent?: number;
    actualBoundingBoxAscent?: number;
  };
}

interface WebNode {
  nodeType: number;
  nodeValue: string | null;
  isConnected?: boolean;
  parentElement: WebElement | null;
  childNodes?: ArrayLike<WebNode>;
}

interface WebElement {
  id: string;
  tagName: string;
  nodeType: number;
  textContent: string | null;
  value: string;
  type: string;
  innerHTML: string;
  isConnected?: boolean;
  isContentEditable?: boolean;
  scrollTop: number;
  scrollWidth: number;
  clientWidth: number;
  clientHeight: number;
  colSpan?: number;
  rowSpan?: number;
  parentElement: WebElement | null;
  firstElementChild: WebElement | null;
  lastElementChild: WebElement | null;
  previousElementSibling: WebElement | null;
  nextElementSibling: WebElement | null;
  firstChild: { nodeValue: string | null } | null;
  childNodes?: ArrayLike<WebNode>;
  children: ArrayLike<WebElement>;
  style: WebStyleDecl;
  classList?: { contains(token: string): boolean };
  sheet?: { cssRules?: ArrayLike<CssRuleLike> } | null;
  contains?(other: unknown): boolean;
  querySelector(selector: string): WebElement | null;
  querySelectorAll(selector: string): ArrayLike<WebElement>;
  matches(selector: string): boolean;
  closest(selector: string): WebElement | null;
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
  hasAttribute(name: string): boolean;
  getBoundingClientRect(): WebRect;
  appendChild(child: WebElement): WebElement;
  getContext?(
    kind: "2d",
    options?: { willReadFrequently?: boolean },
  ): WebCanvas2DContext | null;
  remove(): void;
  click(): void;
  addEventListener(type: string, listener: (event: WebEvent) => void, capture?: boolean): void;
  removeEventListener(type: string, listener: (event: WebEvent) => void, capture?: boolean): void;
}

interface WebEvent {
  target: unknown;
  clientX?: number;
  clientY?: number;
}

interface WebComputedStyle {
  position: string;
  pointerEvents: string;
  overflow: string;
  display: string;
  visibility?: string;
  opacity?: string;
  flexDirection?: string;
  backgroundColor: string;
  borderColor: string;
  borderTopWidth: string;
  borderBottomWidth: string;
  borderRadius: string;
  fontFamily: string;
  fontSize: string;
  fontWeight: string;
  color: string;
  getPropertyValue(name: string): string;
}

interface WebMutationRecord {
  type?: string;
  addedNodes: ArrayLike<unknown>;
  removedNodes: ArrayLike<unknown>;
  target: unknown;
  attributeName?: string | null;
}

interface WebMutationObserver {
  observe(
    target: unknown,
    options: {
      childList?: boolean;
      subtree?: boolean;
      characterData?: boolean;
      attributes?: boolean;
      attributeFilter?: string[];
    },
  ): void;
  disconnect(): void;
}

interface WebResizeObserver {
  observe(target: WebElement): void;
  disconnect(): void;
}

interface WebFontFaceSet {
  ready?: Promise<unknown>;
  check?(font: string, text?: string): boolean;
}

interface WebDocument {
  documentElement: WebElement;
  head: WebElement;
  body: WebElement;
  hidden?: boolean;
  fonts?: WebFontFaceSet;
  createElement(tag: string): WebElement;
  getElementById(id: string): WebElement | null;
  querySelector(selector: string): WebElement | null;
  querySelectorAll(selector: string): ArrayLike<WebElement>;
  elementsFromPoint(x: number, y: number): WebElement[];
  addEventListener(type: string, listener: (event: WebEvent) => void, capture?: boolean): void;
  removeEventListener(type: string, listener: (event: WebEvent) => void, capture?: boolean): void;
}

interface WebStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

interface WebLocation {
  reload(): void;
}

interface WebMediaQuery {
  matches: boolean;
  addEventListener(type: "change", cb: () => void): void;
  removeEventListener(type: "change", cb: () => void): void;
}

declare const document: WebDocument | undefined;
declare const localStorage: WebStorage | undefined;
declare const location: WebLocation | undefined;
declare const MutationObserver:
  | (new (cb: (records: WebMutationRecord[]) => void) => WebMutationObserver)
  | undefined;
declare const ResizeObserver:
  | (new (cb: () => void) => WebResizeObserver)
  | undefined;
declare function getComputedStyle(el: WebElement): WebComputedStyle;
declare function matchMedia(query: string): WebMediaQuery;
declare function requestAnimationFrame(cb: () => void): number;
declare function cancelAnimationFrame(id: number): void;
declare const queueMicrotask: ((cb: () => void) => void) | undefined;

const APP_SETTINGS_KEY = "@paseo:app-settings";
const STUDIO_CACHE_KEY = "paseo-theme-studio/settings-cache/v4";
const STUDIO_DEVICE_MIGRATED_KEY = "paseo-theme-studio/migrated-device-v1";
const TS_VARS_CACHE_KEY = "paseo-theme-studio/ts-vars-cache/v1";
const TS_VARS_CACHE_MAX_ENTRIES = 4;
const TS_VARS_CACHE_MAX_BYTES = 2048;
const FONT_METRICS_CACHE_KEY = "paseo-theme-studio/font-center-cache/v1";
const FONT_METRICS_CACHE_MAX_ENTRIES = 6;
const FONT_METRICS_CACHE_MAX_BYTES = 2048;
const DARK_ROOT_CLASS_RE =
  /\b(dark|darkZinc|darkMidnight|darkClaude|darkGhostty|darkNikus|darkPureBlack|pluginDark)\b/;
const BUILTIN_DARK_THEME_IDS = new Set([
  "dark",
  "zinc",
  "midnight",
  "claude",
  "ghostty",
  "nikus",
  "pureBlack",
]);
const CUSTOM_THEME_CATALOG_PREFIX = `${PLUGIN_ID}/theme/`;
const HIDDEN_DOC_ATTR = "data-ts-doc-hidden";
const STARTUP_MICROTASK_WINDOW_MS = 2500;
const LEGACY_POLISH_STYLE_ID = "paseo-theme-studio-css";
const LEGACY_PORCELAIN_STYLE_ID = "paseo-theme-studio-porcelain";
const LEGACY_CHROME_STYLE_ID = "paseo-theme-studio-chrome";
const CHROME_SURFACE_STYLE_ID = "paseo-theme-studio-surface";
const CHROME_PICKER_STYLE_ID = "paseo-theme-studio-picker";
const CHROME_WINDOW_STYLE_ID = "paseo-theme-studio-window";
const CHROME_QUIET_HEADER_STYLE_ID = "paseo-theme-studio-quiet-header";
const CHROME_FLAGS_STYLE_ID = "paseo-theme-studio-flags";
const FONT_CENTER_STYLE_ID = "paseo-theme-studio-font-center";
const STUDIO_MOTION_STYLE_ID = "paseo-theme-studio-motion";

const STUDIO_MOTION_CSS = `
@keyframes ts-seg-stretch-a {
  0% { transform: scale3d(1, 1, 1); }
  38% { transform: scale3d(1.075, 0.955, 1); }
  100% { transform: scale3d(1, 1, 1); }
}
@keyframes ts-seg-stretch-b {
  0% { transform: scale3d(1, 1, 1); }
  38% { transform: scale3d(1.075, 0.955, 1); }
  100% { transform: scale3d(1, 1, 1); }
}
[data-ts-seg-pulse="a"], [data-tssegpulse="a"] {
  animation: ts-seg-stretch-a 210ms cubic-bezier(0.22, 1, 0.36, 1) both;
}
[data-ts-seg-pulse="b"], [data-tssegpulse="b"] {
  animation: ts-seg-stretch-b 210ms cubic-bezier(0.22, 1, 0.36, 1) both;
}
[data-ts-tactile="1"]:active:not([aria-disabled="true"]),
[data-tstactile="1"]:active:not([aria-disabled="true"]) {
  transform: translate3d(0, 1px, 0) scale(0.978) !important;
  box-shadow: 0 0 0 0.5px rgba(15, 23, 42, 0.10), inset 0 1px 1px rgba(0, 0, 0, 0.08) !important;
}
@media (prefers-reduced-motion: reduce) {
  [data-ts-seg-thumb="1"], [data-tssegthumb="1"] {
    transition: none !important;
  }
  [data-ts-seg-pulse], [data-tssegpulse] {
    animation: none !important;
  }
}
`;

export function ensureStudioMotionStyles(): void {
  if (!isWebReady() || !document) return;
  if (document.getElementById(STUDIO_MOTION_STYLE_ID)) return;
  upsertStyleElement(STUDIO_MOTION_STYLE_ID, STUDIO_MOTION_CSS, false);
}
const POLISH_SLICE_SPECS: ReadonlyArray<{
  key: keyof StudioPolishCssSlices;
  id: string;
  guardPositionals: boolean;
}> = [
  { key: "explorerBg", id: "paseo-theme-studio-explorer-bg", guardPositionals: false },
  { key: "themeMaterial", id: "paseo-theme-studio-theme-material", guardPositionals: false },
  { key: "strongLightInk", id: "paseo-theme-studio-light-ink", guardPositionals: false },
  { key: "subpixel", id: "paseo-theme-studio-subpixel", guardPositionals: false },
  { key: "boldSidebar", id: "paseo-theme-studio-bold-sidebar", guardPositionals: true },
  { key: "crispChat", id: "paseo-theme-studio-crisp-chat", guardPositionals: false },
  { key: "markdown", id: "paseo-theme-studio-markdown", guardPositionals: false },
  { key: "customCss", id: "paseo-theme-studio-custom-css", guardPositionals: true },
];

export const canControlHostAppearance = Platform.OS === "web";

export interface HostAppearanceSnapshot {
  theme: string;
  pluginThemeId: string | null;
  uiFontFamily: string;
  monoFontFamily: string;
  uiBaseFontSize: number;
  contentFontSize: number;
  codeFontSize: number;
  syntaxTheme: string;
}

export const DEFAULT_HOST_APPEARANCE: HostAppearanceSnapshot = {
  theme: "auto",
  pluginThemeId: null,
  uiFontFamily: "",
  monoFontFamily: "",
  uiBaseFontSize: 14,
  contentFontSize: 15,
  codeFontSize: 12,
  syntaxTheme: "one",
};

const VALID_SYNTAX_THEME_IDS = new Set([
  "one",
  "github",
  "catppuccin",
  "dracula",
  "tokyo-night",
  "nord",
  "gruvbox",
  "solarized",
]);

function normalizeSyntaxTheme(v: unknown): string {
  const raw = readStr(v, DEFAULT_HOST_APPEARANCE.syntaxTheme).toLowerCase();
  if (!raw) return DEFAULT_HOST_APPEARANCE.syntaxTheme;
  if (VALID_SYNTAX_THEME_IDS.has(raw)) return raw;
  if (raw.startsWith("github")) return "github";
  if (raw.startsWith("catppuccin")) return "catppuccin";
  if (raw.startsWith("dracula")) return "dracula";
  if (raw.startsWith("tokyo-night") || raw.startsWith("tokyonight")) return "tokyo-night";
  if (raw.startsWith("nord")) return "nord";
  if (raw.startsWith("gruvbox")) return "gruvbox";
  if (raw.startsWith("solarized")) return "solarized";
  if (raw.startsWith("one")) return "one";
  return DEFAULT_HOST_APPEARANCE.syntaxTheme;
}

function isWebReady(): boolean {
  return Platform.OS === "web" && typeof document !== "undefined";
}

function readNum(v: unknown, fallback: number): number {
  return typeof v === "number" && Number.isFinite(v) && v >= 8 && v <= 32 ? v : fallback;
}

function readStr(v: unknown, fallback = ""): string {
  return typeof v === "string" ? v.trim() : fallback;
}

let cachedAppearanceRaw: string | null | undefined;
let cachedAppearanceSnapshot: HostAppearanceSnapshot | null = null;

export function readHostAppearance(): HostAppearanceSnapshot {
  if (Platform.OS !== "web" || typeof localStorage === "undefined") {
    return { ...DEFAULT_HOST_APPEARANCE };
  }
  try {
    const raw = localStorage.getItem(APP_SETTINGS_KEY);
    if (cachedAppearanceSnapshot && raw === cachedAppearanceRaw) {
      return cachedAppearanceSnapshot;
    }
    if (!raw) {
      cachedAppearanceRaw = raw;
      cachedAppearanceSnapshot = { ...DEFAULT_HOST_APPEARANCE };
      return cachedAppearanceSnapshot;
    }
    const parsed = JSON.parse(raw) as Record<string, unknown> | null;
    if (!parsed || typeof parsed !== "object") {
      cachedAppearanceRaw = raw;
      cachedAppearanceSnapshot = { ...DEFAULT_HOST_APPEARANCE };
      return cachedAppearanceSnapshot;
    }

    const theme = readStr(parsed.theme, "auto") || "auto";
    const pluginThemeId =
      theme === "plugin" && typeof parsed.pluginThemeId === "string" && parsed.pluginThemeId.trim()
        ? parsed.pluginThemeId.trim()
        : null;

    cachedAppearanceSnapshot = {
      theme,
      pluginThemeId,
      uiFontFamily: readStr(parsed.uiFontFamily, ""),
      monoFontFamily: readStr(parsed.monoFontFamily, ""),
      uiBaseFontSize: readNum(parsed.uiBaseFontSize, DEFAULT_HOST_APPEARANCE.uiBaseFontSize),
      contentFontSize: readNum(parsed.contentFontSize, DEFAULT_HOST_APPEARANCE.contentFontSize),
      codeFontSize: readNum(parsed.codeFontSize, DEFAULT_HOST_APPEARANCE.codeFontSize),
      syntaxTheme: normalizeSyntaxTheme(parsed.syntaxTheme),
    };
    cachedAppearanceRaw = raw;
    return cachedAppearanceSnapshot;
  } catch {
    cachedAppearanceRaw = undefined;
    cachedAppearanceSnapshot = null;
    return { ...DEFAULT_HOST_APPEARANCE };
  }
}

export function updateHostAppearance(
  patch: Record<string, unknown>,
  options?: { reload?: boolean },
): boolean {
  if (Platform.OS !== "web" || typeof localStorage === "undefined") {
    return false;
  }
  let current: Record<string, unknown> = {};
  try {
    const raw = localStorage.getItem(APP_SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, unknown> | null;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        current = parsed;
      } else {
        // Refuse to overwrite host settings if stored shape is unexpected.
        return false;
      }
    }
  } catch {
    // Refuse to wipe Paseo's existing local app settings on corrupt/unreadable JSON.
    return false;
  }

  const next: Record<string, unknown> = { ...current, ...patch };
  for (const [key, value] of Object.entries(next)) {
    if (value === undefined) {
      delete next[key];
    }
  }

  try {
    localStorage.setItem(APP_SETTINGS_KEY, JSON.stringify(next));
    cachedAppearanceRaw = undefined;
    cachedAppearanceSnapshot = null;
  } catch {
    return false;
  }

  if (options?.reload !== false) {
    location?.reload();
  }
  return true;
}

export function applyPluginAppTheme(
  catalogId: string,
  extra?: Record<string, unknown>,
): boolean {
  return updateHostAppearance(
    {
      ...extra,
      theme: "plugin",
      pluginThemeId: catalogId,
    },
    { reload: true },
  );
}

export function applyBuiltinAppTheme(
  builtinThemeId: string,
  extra?: Record<string, unknown>,
): boolean {
  return updateHostAppearance(
    {
      ...extra,
      theme: builtinThemeId,
      pluginThemeId: undefined,
    },
    { reload: true },
  );
}

export function readCachedStudioSettings(): ThemeStudioSettings | null {
  if (Platform.OS !== "web" || typeof localStorage === "undefined") {
    return null;
  }
  try {
    const raw = localStorage.getItem(STUDIO_CACHE_KEY);
    if (!raw) return null;
    const parsed = ThemeStudioSettingsSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

let cachedCustomThemeVersionsRaw: string | null | undefined;
let cachedCustomThemeVersions = new Map<string, string>();

function readCachedCustomThemeUpdatedAt(catalogId: string): string | null {
  if (Platform.OS !== "web" || typeof localStorage === "undefined") return null;
  if (!catalogId.startsWith(CUSTOM_THEME_CATALOG_PREFIX)) return null;
  const themeId = catalogId.slice(CUSTOM_THEME_CATALOG_PREFIX.length);
  if (!themeId || themeId.startsWith("preset-")) return null;
  try {
    const raw = localStorage.getItem(STUDIO_CACHE_KEY);
    if (raw !== cachedCustomThemeVersionsRaw) {
      const next = new Map<string, string>();
      if (raw) {
        const parsed = JSON.parse(raw) as { customThemes?: unknown } | null;
        if (parsed && Array.isArray(parsed.customThemes)) {
          for (const item of parsed.customThemes) {
            if (!item || typeof item !== "object") continue;
            const rec = item as { id?: unknown; updatedAt?: unknown };
            if (typeof rec.id === "string" && typeof rec.updatedAt === "string" && rec.updatedAt) {
              next.set(rec.id, rec.updatedAt);
            }
          }
        }
      }
      cachedCustomThemeVersions = next;
      cachedCustomThemeVersionsRaw = raw;
    }
    return cachedCustomThemeVersions.get(themeId) ?? null;
  } catch {
    cachedCustomThemeVersions = new Map<string, string>();
    cachedCustomThemeVersionsRaw = undefined;
    return null;
  }
}

export function writeCachedStudioSettings(settings: ThemeStudioSettings): void {
  if (Platform.OS !== "web" || typeof localStorage === "undefined") {
    return;
  }
  try {
    const raw = JSON.stringify(settings);
    localStorage.setItem(STUDIO_CACHE_KEY, raw);
    const next = new Map<string, string>();
    for (const item of settings.customThemes) {
      if (item.id && item.updatedAt) {
        next.set(item.id, item.updatedAt);
      }
    }
    cachedCustomThemeVersions = next;
    cachedCustomThemeVersionsRaw = raw;
  } catch {
    // Ignore storage quota errors.
  }
}

export function hasMigratedStudioCacheToDevice(): boolean {
  if (Platform.OS !== "web" || typeof localStorage === "undefined") {
    return true;
  }
  try {
    return localStorage.getItem(STUDIO_DEVICE_MIGRATED_KEY) === "1";
  } catch {
    return false;
  }
}

export function markMigratedStudioCacheToDevice(): void {
  if (Platform.OS !== "web" || typeof localStorage === "undefined") {
    return;
  }
  try {
    localStorage.setItem(STUDIO_DEVICE_MIGRATED_KEY, "1");
  } catch {
    // Ignore storage quota errors.
  }
}

const pendingCssGuardFrames = new Map<string, number>();

function cancelCssGuardFrame(id: string): void {
  const prev = pendingCssGuardFrames.get(id);
  if (prev !== undefined) {
    pendingCssGuardFrames.delete(id);
    if (typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(prev);
    }
  }
}

function cancelAllCssGuardFrames(): void {
  for (const id of Array.from(pendingCssGuardFrames.keys())) {
    cancelCssGuardFrame(id);
  }
}

function scheduleCssRuleGuard(
  id: string,
  styleEl: WebElement,
  scheduleFrameFn?: (cb: () => void) => number | null,
): void {
  cancelCssGuardFrame(id);
  const run = () => {
    pendingCssGuardFrames.delete(id);
    if (styleEl.isConnected === false || !styleEl.sheet?.cssRules) return;
    try {
      guardCssRuleList(styleEl.sheet.cssRules);
    } catch {
      // Ignore CSSOM guard errors on exotic rules.
    }
  };
  if (scheduleFrameFn) {
    const fid = scheduleFrameFn(run);
    if (fid !== null) {
      pendingCssGuardFrames.set(id, fid);
      return;
    }
  }
  if (typeof requestAnimationFrame === "function") {
    const fid = requestAnimationFrame(run);
    pendingCssGuardFrames.set(id, fid);
  } else {
    run();
  }
}

function upsertStyleElement(
  id: string,
  css: string,
  guardPositionals = false,
  scheduleFrameFn?: (cb: () => void) => number | null,
): void {
  if (!isWebReady() || !document) return;
  const trimmed = css.trim();
  const existing = document.getElementById(id);
  if (!trimmed) {
    cancelCssGuardFrame(id);
    existing?.remove();
    return;
  }
  if (existing) {
    if (existing.textContent !== trimmed) {
      existing.textContent = trimmed;
      if (guardPositionals) {
        scheduleCssRuleGuard(id, existing, scheduleFrameFn);
      }
    }
    return;
  }
  const styleEl = document.createElement("style");
  styleEl.id = id;
  styleEl.textContent = trimmed;
  document.head.appendChild(styleEl);
  if (guardPositionals) {
    scheduleCssRuleGuard(id, styleEl, scheduleFrameFn);
  }
}

interface CachedThemeVarsEntry {
  fg: string;
  muted: string;
  accent: string;
  accentFg: string;
  raised: string;
  control: string;
  sunken: string;
  border?: string;
  ok?: string;
  warn?: string;
}

const SAFE_CSS_VAL_RE = /^[^;{}\r\n]{1,120}$/;
let lastSavedVarsCacheJson: string | null = null;

function isSafeCssVal(value: unknown): value is string {
  return typeof value === "string" && SAFE_CSS_VAL_RE.test(value);
}

function parseCachedThemeVarsMap(): Record<string, CachedThemeVarsEntry> {
  if (Platform.OS !== "web" || typeof localStorage === "undefined") return {};
  try {
    const raw = localStorage.getItem(TS_VARS_CACHE_KEY);
    if (!raw || raw.length > TS_VARS_CACHE_MAX_BYTES * 2) return {};
    lastSavedVarsCacheJson = raw;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Record<string, CachedThemeVarsEntry> = {};
    for (const [key, val] of Object.entries(parsed as Record<string, unknown>)) {
      if (!val || typeof val !== "object" || Array.isArray(val)) continue;
      const rec = val as Record<string, unknown>;
      if (
        !isSafeCssVal(rec.fg) ||
        !isSafeCssVal(rec.muted) ||
        !isSafeCssVal(rec.accent) ||
        !isSafeCssVal(rec.accentFg) ||
        !isSafeCssVal(rec.raised) ||
        !isSafeCssVal(rec.control) ||
        !isSafeCssVal(rec.sunken)
      ) {
        continue;
      }
      const entry: CachedThemeVarsEntry = {
        fg: rec.fg,
        muted: rec.muted,
        accent: rec.accent,
        accentFg: rec.accentFg,
        raised: rec.raised,
        control: rec.control,
        sunken: rec.sunken,
      };
      if (isSafeCssVal(rec.border)) entry.border = rec.border;
      if (isSafeCssVal(rec.ok)) entry.ok = rec.ok;
      if (isSafeCssVal(rec.warn)) entry.warn = rec.warn;
      out[key] = entry;
    }
    return out;
  } catch {
    return {};
  }
}

function resolveThemeVarsBaseKey(host: HostAppearanceSnapshot): string {
  if (!host.pluginThemeId) return host.theme;
  const updatedAt = readCachedCustomThemeUpdatedAt(host.pluginThemeId);
  return updatedAt ? `${host.pluginThemeId}@${updatedAt}` : host.pluginThemeId;
}

export function invalidateCachedThemeVars(catalogId?: string): void {
  if (Platform.OS !== "web" || typeof localStorage === "undefined") return;
  try {
    if (!catalogId) {
      if (typeof localStorage.removeItem === "function") {
        localStorage.removeItem(TS_VARS_CACHE_KEY);
      } else {
        localStorage.setItem(TS_VARS_CACHE_KEY, "{}");
      }
      lastSavedVarsCacheJson = null;
      return;
    }
    const map = parseCachedThemeVarsMap();
    let changed = false;
    const versionedPrefix = `${catalogId}@`;
    const exactPrefix = `${catalogId}|`;
    for (const key of Object.keys(map)) {
      if (key.startsWith(exactPrefix) || key.startsWith(versionedPrefix)) {
        delete map[key];
        changed = true;
      }
    }
    if (!changed) return;
    const json = JSON.stringify(map);
    localStorage.setItem(TS_VARS_CACHE_KEY, json);
    lastSavedVarsCacheJson = json;
  } catch {
    // Ignore storage quota errors.
  }
}

function readCachedThemeVarsEntry(
  host: HostAppearanceSnapshot,
  isDarkGuess: boolean,
): CachedThemeVarsEntry | null {
  const map = parseCachedThemeVarsMap();
  const baseKey = resolveThemeVarsBaseKey(host);
  const primary = `${baseKey}|${isDarkGuess ? "d" : "l"}`;
  if (map[primary]) return map[primary]!;
  // Plugin themes have intrinsic light/dark polarity; before React applies .pluginLight/.pluginDark
  // on frame 0, documentElement may temporarily reflect OS fallback polarity.
  if (host.pluginThemeId) {
    const alt = `${baseKey}|${isDarkGuess ? "l" : "d"}`;
    if (map[alt]) return map[alt]!;
  }
  return null;
}

function writeCachedThemeVarsEntry(
  host: HostAppearanceSnapshot,
  isDarkSurface: boolean,
  entry: CachedThemeVarsEntry,
): void {
  if (Platform.OS !== "web" || typeof localStorage === "undefined") return;
  try {
    const map = parseCachedThemeVarsMap();
    const baseKey = resolveThemeVarsBaseKey(host);
    const key = `${baseKey}|${isDarkSurface ? "d" : "l"}`;
    if (host.pluginThemeId) {
      const exactPrefix = `${host.pluginThemeId}|`;
      const versionedPrefix = `${host.pluginThemeId}@`;
      for (const existingKey of Object.keys(map)) {
        if (existingKey.startsWith(exactPrefix) || existingKey.startsWith(versionedPrefix)) {
          delete map[existingKey];
        }
      }
    }
    delete map[key];
    map[key] = entry;
    const keys = Object.keys(map);
    while (keys.length > TS_VARS_CACHE_MAX_ENTRIES) {
      const oldest = keys.shift();
      if (oldest) delete map[oldest];
    }
    let json = JSON.stringify(map);
    while (json.length > TS_VARS_CACHE_MAX_BYTES && keys.length > 1) {
      const oldest = keys.shift();
      if (oldest) delete map[oldest];
      json = JSON.stringify(map);
    }
    if (json.length > TS_VARS_CACHE_MAX_BYTES || json === lastSavedVarsCacheJson) return;
    localStorage.setItem(TS_VARS_CACHE_KEY, json);
    lastSavedVarsCacheJson = json;
  } catch {
    // Ignore storage quota errors.
  }
}

let appliedPolishSlices: Partial<Record<keyof StudioPolishCssSlices, string>> = {};

export function applyStudioPolishStyles(slices: StudioPolishCssSlices): void {
  if (!isWebReady() || !document) return;
  document.getElementById(LEGACY_POLISH_STYLE_ID)?.remove();
  document.getElementById(LEGACY_PORCELAIN_STYLE_ID)?.remove();
  for (const spec of POLISH_SLICE_SPECS) {
    const next = slices[spec.key].trim();
    const prev = appliedPolishSlices[spec.key];
    if (prev === next) {
      const exists = Boolean(document.getElementById(spec.id));
      if ((next.length > 0) === exists) continue;
    }
    upsertStyleElement(spec.id, next, spec.guardPositionals);
    appliedPolishSlices[spec.key] = next;
  }
}

export function removeStudioCss(): void {
  appliedPolishSlices = {};
  cancelAllCssGuardFrames();
  if (!isWebReady() || !document) return;
  document.getElementById(LEGACY_POLISH_STYLE_ID)?.remove();
  document.getElementById(LEGACY_PORCELAIN_STYLE_ID)?.remove();
  for (const spec of POLISH_SLICE_SPECS) {
    document.getElementById(spec.id)?.remove();
  }
}

// ---------------------------------------------------------------------------
// Low-Baseline UI Font Vertical Centering (e.g. Berkeley Mono in controls)
// ---------------------------------------------------------------------------

const CENTERED_FONT_FAMILY = "ts-centered-ui";
const CONTROL_FONT_SELECTORS =
  'button, [role="button"], [role="tab"], [role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"], [role="option"], [role="switch"], [role="checkbox"], [role="radio"], [role="combobox"], [role="tooltip"], [data-menu-item="true"], [data-ts-part="composer-pill"], [data-ts-part="queued"]';
const CAP_CENTER_TARGET = -0.026;
const CAP_CENTER_SLACK = 0.02;
const FONT_WEIGHTS: ReadonlyArray<readonly [number, string]> = [
  [300, "Light"],
  [400, "Regular"],
  [500, "Medium"],
  [600, "SemiBold"],
  [700, "Bold"],
];

function computeCenteredFontMetrics(m: {
  ascent: number;
  descent: number;
  capHeight: number;
}): { ascent: number; descent: number } | undefined {
  const offset = m.capHeight / 2 - (m.ascent - m.descent) / 2;
  if (!(m.capHeight > 0) || offset >= CAP_CENTER_TARGET - CAP_CENTER_SLACK) {
    return undefined;
  }
  const ascent = (m.ascent + m.descent + m.capHeight - 2 * CAP_CENTER_TARGET) / 2;
  return { ascent, descent: m.ascent + m.descent - ascent };
}

function escapeCssString(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

interface CachedFontFix {
  a: number;
  d: number;
}

function readCachedFontMetrics(font: string): { hit: true; fix: { ascent: number; descent: number } | undefined } | { hit: false } {
  if (Platform.OS !== "web" || typeof localStorage === "undefined") return { hit: false };
  try {
    const raw = localStorage.getItem(FONT_METRICS_CACHE_KEY);
    if (!raw || raw.length > FONT_METRICS_CACHE_MAX_BYTES) return { hit: false };
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return { hit: false };
    const rec = parsed as Record<string, unknown>;
    if (!Object.prototype.hasOwnProperty.call(rec, font)) return { hit: false };
    const val = rec[font];
    if (val === null) return { hit: true, fix: undefined };
    if (val && typeof val === "object" && !Array.isArray(val)) {
      const a = (val as CachedFontFix).a;
      const d = (val as CachedFontFix).d;
      if (typeof a === "number" && Number.isFinite(a) && a > 0 && typeof d === "number" && Number.isFinite(d) && d >= 0) {
        return { hit: true, fix: { ascent: a, descent: d } };
      }
    }
    return { hit: false };
  } catch {
    return { hit: false };
  }
}

function writeCachedFontMetrics(
  font: string,
  fix: { ascent: number; descent: number } | undefined,
): void {
  if (Platform.OS !== "web" || typeof localStorage === "undefined") return;
  try {
    const raw = localStorage.getItem(FONT_METRICS_CACHE_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : null;
    const map: Record<string, CachedFontFix | null> =
      parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? { ...(parsed as Record<string, CachedFontFix | null>) }
        : {};
    delete map[font];
    map[font] = fix
      ? { a: Math.round(fix.ascent * 10000) / 10000, d: Math.round(fix.descent * 10000) / 10000 }
      : null;
    const keys = Object.keys(map);
    while (keys.length > FONT_METRICS_CACHE_MAX_ENTRIES) {
      const oldest = keys.shift();
      if (oldest) delete map[oldest];
    }
    let json = JSON.stringify(map);
    while (json.length > FONT_METRICS_CACHE_MAX_BYTES && keys.length > 1) {
      const oldest = keys.shift();
      if (oldest) delete map[oldest];
      json = JSON.stringify(map);
    }
    if (json.length > FONT_METRICS_CACHE_MAX_BYTES) return;
    localStorage.setItem(FONT_METRICS_CACHE_KEY, json);
  } catch {
    // Ignore storage quota errors.
  }
}

function isPrimaryUiFontLoaded(doc: WebDocument, escapedPrimary: string): boolean {
  const check = doc.fonts?.check;
  if (typeof check !== "function") return true;
  try {
    return check.call(doc.fonts, `100px "${escapedPrimary}"`, "H");
  } catch {
    return true;
  }
}

function buildCenteredControlFontCss(options?: { bypassCache?: boolean }): {
  css: string;
  font: string;
  needsFontReadyRecheck: boolean;
} {
  if (!isWebReady() || !document) {
    return { css: "", font: "", needsFontReadyRecheck: false };
  }
  const font = readHostAppearance().uiFontFamily;
  if (!font || /[;{}\r\n]/.test(font)) {
    return { css: "", font: "", needsFontReadyRecheck: false };
  }
  const primaryName = font.split(",")[0]?.trim().replace(/^["']|["']$/g, "") ?? "";
  if (!primaryName) {
    return { css: "", font, needsFontReadyRecheck: false };
  }

  const escapedPrimary = escapeCssString(primaryName);
  const escapedPs = escapeCssString(primaryName.replace(/\s+/g, ""));
  const fontReady = isPrimaryUiFontLoaded(document, escapedPrimary);
  const needsFontReadyRecheck = !fontReady && Boolean(document.fonts?.ready);

  let fix: { ascent: number; descent: number } | undefined;
  const cached = !options?.bypassCache && fontReady ? readCachedFontMetrics(font) : { hit: false as const };
  if (cached.hit) {
    fix = cached.fix;
  } else {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext?.("2d", { willReadFrequently: false });
    if (!ctx) {
      return { css: "", font, needsFontReadyRecheck };
    }

    ctx.font = `100px "${escapedPrimary}"`;
    const measured = ctx.measureText("H");
    const ascent = (measured.fontBoundingBoxAscent ?? 0) / 100;
    const descent = (measured.fontBoundingBoxDescent ?? 0) / 100;
    const capHeight = (measured.actualBoundingBoxAscent ?? 0) / 100;
    if (!(ascent > 0 && descent >= 0 && capHeight > 0)) {
      return { css: "", font, needsFontReadyRecheck };
    }

    fix = computeCenteredFontMetrics({ ascent, descent, capHeight });
    // Avoid permanently pinning fallback glyph metrics while a webfont is still loading.
    if (fontReady) {
      writeCachedFontMetrics(font, fix);
    }
  }
  if (!fix) {
    return { css: "", font, needsFontReadyRecheck };
  }

  const faces = FONT_WEIGHTS.map(([weight, style]) => {
    const regularFallback =
      weight === 400
        ? [`local("${escapedPrimary}")`]
        : [
            `local("${escapedPs}-Regular")`,
            `local("${escapedPrimary} Regular")`,
            `local("${escapedPrimary}")`,
          ];
    const src = [
      `local("${escapedPrimary} ${style}")`,
      `local("${escapedPs}-${style}")`,
      ...regularFallback,
    ].join(", ");
    return `@font-face { font-family: "${CENTERED_FONT_FAMILY}"; src: ${src}; font-weight: ${weight}; ascent-override: ${(fix.ascent * 100).toFixed(1)}%; descent-override: ${(fix.descent * 100).toFixed(1)}%; }`;
  });

  return {
    css: `${faces.join("\n")}\n:is(${CONTROL_FONT_SELECTORS}) { --paseo-ui-font: "${CENTERED_FONT_FAMILY}", ${font}; }`,
    font,
    needsFontReadyRecheck,
  };
}

let activePickerCleanup: (() => void) | null = null;

/** Close any active native color picker input and detach its listeners/timer. */
export function closeNativeColorPicker(): void {
  activePickerCleanup?.();
  activePickerCleanup = null;
}

/**
 * Open the native OS/browser color picker on Desktop/Web when tapping a swatch.
 * Returns false on iOS/Android where the user edits hex directly.
 */
export function openNativeColorPicker(
  initialHex: string,
  onPick: (hex: string) => void,
): boolean {
  if (!isWebReady() || !document?.body) return false;
  closeNativeColorPicker();

  const input = document.createElement("input");
  input.type = "color";
  input.value = /^#[0-9a-f]{6}$/i.test(initialHex) ? initialHex.toLowerCase() : "#6699cc";
  input.style.position = "fixed";
  input.style.left = "-9999px";
  input.style.top = "-9999px";
  input.style.width = "1px";
  input.style.height = "1px";
  input.style.opacity = "0";
  input.style.pointerEvents = "none";

  let cleaned = false;
  let timeoutId: ReturnType<typeof setTimeout> | null = null;

  const armTimer = () => {
    if (timeoutId !== null) clearTimeout(timeoutId);
    timeoutId = setTimeout(cleanup, 120_000);
  };

  let pickRafId: number | null = null;
  let pendingHex: string | null = null;

  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    if (timeoutId !== null) {
      clearTimeout(timeoutId);
      timeoutId = null;
    }
    if (pickRafId !== null && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(pickRafId);
      pickRafId = null;
    }
    pendingHex = null;
    input.removeEventListener("input", onInput);
    input.removeEventListener("change", onChange);
    input.removeEventListener("cancel", onCancel);
    input.remove();
    if (activePickerCleanup === cleanup) {
      activePickerCleanup = null;
    }
  };

  const onInput = () => {
    armTimer();
    if (!/^#[0-9a-f]{6}$/i.test(input.value)) return;
    pendingHex = input.value.toLowerCase();
    if (typeof requestAnimationFrame !== "function") {
      const hex = pendingHex;
      pendingHex = null;
      onPick(hex);
      return;
    }
    if (pickRafId !== null) return;
    pickRafId = requestAnimationFrame(() => {
      pickRafId = null;
      if (cleaned || !pendingHex) return;
      const hex = pendingHex;
      pendingHex = null;
      onPick(hex);
    });
  };

  const onChange = () => {
    if (pickRafId !== null && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(pickRafId);
      pickRafId = null;
    }
    pendingHex = null;
    if (/^#[0-9a-f]{6}$/i.test(input.value)) {
      onPick(input.value.toLowerCase());
    }
    cleanup();
  };

  const onCancel = () => {
    cleanup();
  };

  input.addEventListener("input", onInput);
  input.addEventListener("change", onChange);
  input.addEventListener("cancel", onCancel);
  document.body.appendChild(input);
  activePickerCleanup = cleanup;

  armTimer();
  input.click();
  return true;
}

// ---------------------------------------------------------------------------
// Non-invasive UI Chrome, Elevated Surfaces, Split Model Picker,
// Font Centering, Pointer Focus Ring & Window Frame
// ---------------------------------------------------------------------------

export interface ChromeProviderModels {
  models: Array<{
    label: string;
    thinking: Array<{ label: string; description?: string; isDefault: boolean }>;
  }>;
}

export interface ChromeEngineConfig {
  uiSurfaceSkin: boolean;
  enhancedPickers: boolean;
  hideChipChevrons: boolean;
  quietHeaderButtons: boolean;
  hideHeaderGitButton: boolean;
  minimalSidebarFooter: boolean;
  hideSchedulesNav: boolean;
  windowStyle: WindowStyle;
  centerControlFont: boolean;
  pointerFocusRing: boolean;
  zhUiPatch: boolean;
  tableAutoBalance?: boolean;
  locale: ResolvedLocale;
}

const MONO_FALLBACK = "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
const CLEAR_BG = "rgba(0, 0, 0, 0)";
const POP_SEL = '[data-testid="combobox-desktop-container"]';
const PROJECT_TRIGGER_SEL = '[data-testid="new-workspace-project-picker-trigger"]';
const PROJECT_SEARCH_PLACEHOLDER_RE = /search\s+projects|搜索项目|搜索\s*project/i;
const SHORTCUT_KEYCAP_CHAR_RE = /[⌘⌥⇧⌃⏎⌫⎋]/;
const PICKER_ROW_SEL = '[data-combobox-option-index] > button';
const CHIPS_SEL =
  '[data-testid="combined-model-selector"], [data-testid="agent-thinking-selector"], [data-testid="mode-control"]';
const PILL_EXCLUDE_ANCESTOR_SEL =
  '[data-ts-part="composer"], [data-ts-part="queued"], [data-testid="composer-autocomplete-popover"], [data-ts-part="permission"], [data-testid="question-form-card"], [data-testid="permission-plan-card"], [data-ts-surface], [data-ts-part="plugin-popover"], [role="dialog"], [role="menu"], [role="listbox"], [data-history-row-id], [data-testid="subagents-track-header-panel"], [data-testid="agent-task-list-header-panel"], [data-testid="background-work-panel"], [data-testid="agent-heartbeats-panel"], [data-testid="parent-agent-callout"], [data-testid="agent-timeline-sync-error"]';
const PILL_BUILTIN_SEL =
  '[data-testid="subagents-track-header"], [data-testid="agent-task-list-header"], [data-testid="background-work"], [data-testid="agent-heartbeats"], [data-testid="composer-diff-stat-pill"], [data-testid="composer-parent-agent-pill"], [data-testid="scroll-to-bottom-button"], [data-testid="parent-agent-callout-open"], [data-testid*="attachment"], [data-ts-part="primary"], [data-ts-part="secondary"], [data-ts-part="chip"]';
const PILL_CHEVRON_SEL =
  'path[d="m18 15-6-6-6 6"], path[d="m6 9 6 6 6-6"], polyline[points="18 15 12 9 6 15"], polyline[points="6 9 12 15 18 9"]';
const EXTERNAL_PLUGIN_EXCLUDE_SEL = [
  "[data-ts-ignore]",
  "[data-pfd-ignore]",
  "[data-pfd-frame]",
  "[data-ptb-root]",
  "#pfd-context-menu",
  "#pfd-table-toolbar",
  "#pfd-drop-badge",
  "#pfd-copy-toast",
  "#ptb-context-menu",
  "#ptb-quick-toast",
  "#pcn-sticky-prompt-bar",
  "#paseo-cindy-ui-context-menu",
  '[data-cindy-model-popover="1"]',
  '[data-cindy-breathing="1"]',
  '[data-psi-turn-actions="1"]',
].join(", ");
const OBSERVER_IGNORE_SEL = [
  "[data-ts-ignore]",
  '[data-testid="theme-studio-preserve"]',
  "[data-pfd-ignore]",
  '[id^="pfd-"]',
  "#pcn-sticky-prompt-bar",
  "#ptb-context-menu",
  "#ptb-quick-toast",
  "[data-pwp-spin]",
  "#paseo-cindy-ui-context-menu",
  '[data-cindy-model-popover="1"]',
  '[data-cindy-breathing="1"]',
  '[data-psi-turn-actions="1"]',
  '[data-testid="terminal-surface"]',
  '[data-testid="sidebar-workspace-timestamp"]',
  '[data-testid="status-waiting-ring"]',
  '[data-testid="workspace-status-indicator-waiting"]',
].join(", ");
const OBSERVER_TARGET_IGNORE_SEL = `${OBSERVER_IGNORE_SEL}, [data-testid="turn-working-indicator"]`;
const FAST_ATTR_IGNORE_SEL = `${OBSERVER_TARGET_IGNORE_SEL}, [data-testid="composer-track-scroll"], svg`;
const TRACK_OVERLAY_SEL =
  '[data-menu-surface="true"], [role="menu"], [role="dialog"], [data-popover="true"], [data-testid*="popover"], [data-testid="background-work-panel"], [data-testid="subagents-track-header-panel"], [data-testid="agent-task-list-header-panel"], [data-testid="agent-heartbeats-panel"]';
const SIDEBAR_TIMER_TEXT_RE =
  /^\s*(?:\d{1,2}:\d{2}(?::\d{2})?|\d+(?:\.\d+)?\s*(?:ms|s|m|h|d|w|%|k|M|tok\/s|t\/s)?)\s*$/i;
const HAS_ASCII_WORD_RE = /[A-Za-z]{2}/;
const PURE_TRANSFORM_STYLE_RE =
  /^\s*(?:(?:transform|-webkit-transform|will-change|transform-origin|top|height|opacity)\s*:[^;]+;?\s*)+$/i;
// Omit "class" on document.body so Chromium never allocates MutationRecords for RNW/Unistyles hover/focus/active class churn.
const DOM_OBSERVER_ATTR_FILTER = [
  "style",
  "hidden",
  "aria-hidden",
  "aria-expanded",
  "aria-current",
  "aria-selected",
  "aria-label",
  "placeholder",
  "data-state",
];
const NATIVE_FALLBACK_HEADER_PANEL_SEL = [
  '[data-testid="schedules-list"]',
  '[data-testid="schedules-table"]',
  '[data-testid="schedules-empty"]',
].join(", ");
const PLUGIN_POPOVER_INNER_SEL =
  '[data-cindy-model-popover="1"], [data-ts-ignore], [data-pfd-ignore], [data-ptb-root]';
const PLUGIN_POPOVER_CANDIDATE_SEL =
  '[data-testid*="popover"], [data-popover="true"], [data-menu-surface="true"][data-testid^="plugin-composer-pill-"]';

function isPluginPopoverShell(el: WebElement): boolean {
  return (
    el.matches('[data-testid^="plugin-composer-pill-"]') ||
    el.getAttribute("data-ts-part") === "plugin-popover" ||
    el.hasAttribute("data-cindy-popover-shell") ||
    el.hasAttribute("data-ts-plugin-surface") ||
    Boolean(el.querySelector(PLUGIN_POPOVER_INNER_SEL))
  );
}

const COMMON_OVERLAY_EXCLUDE_SEL =
  `[data-ts-part="composer"], [data-ts-part="queued"], [data-testid="composer-autocomplete-popover"], [data-ts-part="permission"], [data-testid="question-form-card"], [data-testid="permission-plan-card"], [data-testid="settings-detail-pane"], nav[data-testid="settings-sidebar"], [role="dialog"], [role="tooltip"], [data-ts-picker], [data-ts-part="host-menu"], [data-ts-setting-menu], [data-testid="combobox-desktop-container"], [data-testid="command-center-panel"], [data-testid="workspace-hover-card"], [data-testid="chat-outline-preview"], [data-testid="context-window-details"], [data-testid="turn-metrics-details"], [data-testid="subagents-track-header-panel"], [data-testid="agent-task-list-header-panel"], [data-testid="background-work-panel"], [data-testid="agent-heartbeats-panel"], [data-history-row-id], ${EXTERNAL_PLUGIN_EXCLUDE_SEL}`;
const PLUGIN_POPOVER_EXCLUDE_SEL = `${COMMON_OVERLAY_EXCLUDE_SEL}, [role="menu"], [role="listbox"], [data-ts-surface], [data-ts-part="menu"]`;
const SETTINGS_PORTAL_EXCLUDE_SEL = `${COMMON_OVERLAY_EXCLUDE_SEL}, [data-ts-part="plugin-popover"]`;
const TEXT_INPUT_SEL =
  'textarea, input:not([type]), input[type="text"], input[type="search"], input[type="url"], input[type="email"], input[type="password"], input[type="number"]';
const STREAM_PROSE_SEL = ".enrm-text, [data-bcblock]";
const MARKDOWN_TABLE_SCOPE_SEL =
  ':is([data-testid="assistant-message"], [data-testid="timeline-plan-card"], [data-testid="permission-plan-card"], [data-testid="workspace-file-pane"], [data-testid="provider-subagent-panel"]) .enrm-text';
const MARKDOWN_TABLE_SEL = `${MARKDOWN_TABLE_SCOPE_SEL} table`;
const TABLE_DEBOUNCE_MS = 180;
const TABLE_SETTLE_MS = 650;
const MAX_PENDING_TABLES = 64;
const MAX_SCAN_TABLES_PER_PASS = 48;
const FAST_STREAM_CHAR_SKIP_SEL =
  '.enrm-text, [data-testid="assistant-message"], [data-testid="user-message"], [data-testid="terminal-surface"], [data-testid="composer-track-scroll"], [data-testid="turn-working-indicator"]';
const TIMELINE_INTERACTIVE_SEL =
  '[data-testid="permission-request-question"], [data-testid="permission-request-accept"], [data-testid="permission-request-deny"], [data-testid^="permission-request-action-"], [data-testid="question-form-card"], [data-testid="question-form-primary-action"], [data-testid="question-form-dismiss"], [data-testid="permission-plan-card"], [data-testid="agent-timeline-sync-retry"], [data-ts-part="permission"], [role="menuitem"], [role="menu"]';
const ROOT_TS_VARS = [
  "--ts-fg",
  "--ts-muted",
  "--ts-accent",
  "--ts-accent-fg",
  "--ts-raised",
  "--ts-control",
  "--ts-sunken",
  "--ts-rule",
  "--ts-ok",
  "--ts-warn",
  "--ts-mono",
  "--ts-code",
  "--ts-content",
] as const;
const SURFACE_TS_ATTRS = [
  "data-ts-part",
  TS_SURFACE_ATTR,
  TS_EXPANDED_ATTR,
  "data-ts-has-preserve",
  "data-ts-set",
  "data-ts-set-input",
  "data-ts-set-divider",
  "data-ts-set-nav",
  "data-ts-set-nav-active",
  "data-ts-setting-menu",
  "data-ts-plugin-surface",
  "data-ts-host-item",
  "data-ts-host-sub",
  "data-ts-host-meta",
  "data-ts-host-divider",
  "data-ts-menu-sep",
  "data-ts-menu-val",
  "data-ts-menu-desc",
  "data-ts-pill-chev",
  "data-ts-live",
  "data-ts-glide",
  "data-ts-thinking-label",
] as const;
const PICKER_TS_ATTRS = [
  TS_PICKER_ATTR,
  TS_PROJECT_BADGE_ATTR,
  "data-ts-project-row",
  "data-ts-picked",
  "data-ts-described",
] as const;
const WINDOW_TS_ATTRS = [
  TS_WIN_ATTR,
  "data-ts-win-bg",
  "data-ts-win-surface",
  "data-ts-empty",
  "data-ts-depth",
  "data-ts-fs",
  "data-ts-panel-kind",
] as const;
const SIDEBAR_UTILITY_TS_ATTRS = [
  TS_SCHEDULES_WRAP_ATTR,
  TS_FOOTER_EXTRA_ATTR,
] as const;
const IGNORED_STYLE_IDS = new Set([
  LEGACY_POLISH_STYLE_ID,
  LEGACY_CHROME_STYLE_ID,
  CHROME_SURFACE_STYLE_ID,
  CHROME_PICKER_STYLE_ID,
  CHROME_WINDOW_STYLE_ID,
  CHROME_QUIET_HEADER_STYLE_ID,
  CHROME_FLAGS_STYLE_ID,
  FONT_CENTER_STYLE_ID,
  STUDIO_MOTION_STYLE_ID,
  ...POLISH_SLICE_SPECS.map((s) => s.id),
  "pts-center-toast-styles",
  "pcd-center-toast-styles",
  "pcu-center-toast-styles",
  "ptb-quick-toast-styles",
  "pwp-center-toast-styles",
  "psi-center-toast-styles",
  "pfd-file-dock-styles",
  "pfd-motion-styles",
  "pcn-chat-navigator-styles",
  "pcn-motion-styles",
  "ptb-board-styles",
  "ptb-motion-styles",
  "pwp-spinner-styles",
  "pwp-motion-styles",
  "pwp-hide-native-task-styles",
  "paseo-cindy-ui-web-style",
  "paseo-cindy-ui-deleted-ws-style",
  "psi-turn-actions-styles",
  "psi-motion-styles",
  "paseo-ctx-motion-styles",
]);
const DISCLOSURE_SEL =
  '[data-testid="tool-call-group"], [data-testid="tool-call-badge"], [data-testid="turn-summary"]';
const SIDEBAR_FOOTER_HIDDEN_SEL =
  '[data-testid="sidebar-usage-icon"], [data-testid="sidebar-hosts-trigger"], [data-testid="sidebar-help"]';
const SIDEBAR_FOOTER_ARCHIVED_SEL = '[data-testid="sidebar-archived"]';
const SIDEBAR_FOOTER_OVERFLOW_SEL = '[data-testid="sidebar-footer-overflow"]';
const SIDEBAR_FOOTER_KEPT_SEL =
  '[data-testid="sidebar-add-project"], [data-testid="sidebar-settings"]';
const SETTINGS_PANE_SEL = '[data-testid="settings-detail-pane"]';
const SETTINGS_SIDEBAR_SEL = 'nav[data-testid="settings-sidebar"]';
const DIALOG_SEL = '[role="dialog"]';
const PRESERVE_SEL =
  '[data-testid="theme-studio-preserve"], [data-ts-ignore], [data-ptb-root], [data-cindy-sidebar="1"], [data-testid="plugin-sidebar-view"]';
const MCP_COPY_BLOCK_TESTIDS = new Set([
  "mcp-server-token-value",
  "mcp-server-code-value",
  "mcp-server-connect-snippet",
]);
const DECK_SEL = '[data-testid^="workspace-deck-entry-"]';
const EXPLORER_SEL = '[data-testid="workspace-explorer-sidebar"]';
const REPO_SEL = '[data-testid="changes-repository-header"]';
const SLASH_SEL = '[data-testid="composer-autocomplete-popover"]';
const BG_PANEL_SEL = '[data-testid="background-work-panel"]';
const OUTLINE_PREVIEW_SEL = '[data-testid="chat-outline-preview"], [data-testid="chat-outline-list"]';
const INDENTED_SEL =
  '[data-testid^="diff-tree-file-"][data-testid$="-toggle"][style*="padding-left"], [data-testid^="diff-folder-"][data-testid$="-toggle"] > div[style*="padding-left"]';
const FILE_STATUS_MAP: Record<string, string> = { New: "A", Modified: "M", Deleted: "D" };
const POINTER_FOCUS_ATTR = "data-ts-pointer-focus";
const ZH_PICKER_ATTR = "data-ts-zh-picker";
const TITLED_ATTR = "data-ts-titled";
const ZH_TEXT_PRUNE_MIN = 200;
const ZH_PLACEHOLDER_PRUNE_MIN = 80;
const ZH_DISCONNECTED_PRUNE_INTERVAL_MS = 10_000;
const ZH_CHROME_SCOPE_SEL = [
  `[${TS_WIN_ATTR}="left"]`,
  '[data-testid^="sidebar-"]',
  '[data-testid="settings-sidebar"]',
  '[data-testid="settings-detail-pane"]',
  '[data-menu-surface="true"]',
  '[role="menu"]',
  '[role="listbox"]',
  '[role="tooltip"]',
  '[role="dialog"]',
  '[data-testid="combobox-desktop-container"]',
  '[data-testid="command-center-panel"]',
  '[data-testid="workspace-hover-card"]',
  '[data-testid="context-window-details"]',
  '[data-testid="turn-metrics-details"]',
  `[${TS_WIN_ATTR}="header"]`,
  '[data-testid="workspace-tabs-row"]',
  '[data-testid^="changes-"]',
  '[data-testid^="files-"]',
  '[data-testid="schedules-list"]',
  '[data-testid="schedules-table"]',
  '[data-testid="schedules-status-filter"]',
  '[data-testid="schedules-empty"]',
  '[data-ts-panel-kind="static"]',
  '[data-testid^="community-links-"]',
  '[data-ts-part="route-gate"]',
  '[data-testid="workspace-loading"]',
  '[data-testid="new-workspace-header"]',
  '[data-testid="new-workspace-header"] ~ div',
  '[data-testid="usage-modal"]',
  '[data-testid="sidebar-usage"]',
  '[data-testid="message-input-root"]',
  '[data-testid="turn-working-indicator"]',
  '[data-testid="turn-summary"]',
  '[data-testid="background-work"]',
  '[data-testid="background-work-panel"]',
  '[data-testid="agent-heartbeats"]',
  '[data-testid="agent-heartbeats-panel"]',
  '[data-testid="subagents-track-header"]',
  '[data-testid="subagents-track-header-panel"]',
  '[data-testid="app-toast-message"]',
  '[data-testid="workspace-archived-toast"]',
  '[data-testid="workspace-selection-toast"]',
].join(", ");
const ZH_SETTINGS_SCOPE_SEL =
  '[data-testid="settings-detail-pane"], [role="dialog"], [data-testid="app-toast-message"]';
const ZH_TIMELINE_BADGE_SEL =
  '[data-testid="turn-summary"], [data-testid="turn-working-indicator"]';
const ZH_SKIP_SEL = [
  ".enrm-text",
  "[data-bcblock]",
  '[data-testid="tool-call-group"]',
  '[data-testid="tool-call-badge"]',
  '[data-testid="question-form-card"]',
  '[data-testid="permission-plan-card"]',
  '[data-testid="timeline-plan-card"]',
  '[data-ts-part="permission"]',
  '[data-testid="permission-request-question"]',
  '[data-testid="composer-autocomplete-popover"]',
  '[data-testid="command-center-panel"] button:not([data-testid^="command-center-tab-"])',
  '[data-testid="command-center-panel"] [role="button"]:not([data-testid^="command-center-tab-"])',
  '[data-testid="command-center-panel"] [role="option"]',
  '[data-testid="command-center-panel"] [role="listitem"]',
  '[data-testid="command-center-panel"] [data-combobox-option-index]',
  `[${TS_PICKER_ATTR}="projects"]`,
  `[${ZH_PICKER_ATTR}="projects"]`,
  '[data-testid="new-workspace-project-picker-trigger"]',
  '[data-testid="new-workspace-ref-picker-trigger"]',
  '[data-testid="host-picker-trigger"]',
  '[data-testid="new-workspace-ref-picker-tabs"] ~ *',
  `[${ZH_PICKER_ATTR}="refs"] [data-combobox-option-index]`,
  `[${ZH_PICKER_ATTR}="refs"] [role="option"]`,
  `[${ZH_PICKER_ATTR}="refs"] [role="listbox"]`,
  `[${ZH_PICKER_ATTR}="refs"] > div:nth-child(2)`,
  '[data-testid*="attachment"]',
  'button[data-testid^="workspace-tab-"]',
  '[data-testid="workspace-tabs-row"] [data-testid^="workspace-tab-"]',
  '[data-ts-part="bg-title"]',
  '[data-ts-part="bg-cmd"]',
  '[data-ts-part="bg-error"]',
  '[data-testid="subagents-track-header-panel"] [role="menuitem"]',
  "code",
  "pre",
  "svg",
  "style",
  "script",
  '[contenteditable="true"]',
  '[data-testid="user-message"]',
  '[data-testid="assistant-message"]',
  '[data-testid="terminal-surface"]',
  '[data-testid^="sidebar-workspace-title-"]',
  '[data-testid="sidebar-workspace-timestamp"]',
  '[data-testid^="sidebar-project-row-"]',
  '[data-testid="workspace-header-title"]',
  '[data-testid="workspace-header-subtitle"]',
  '[data-testid="changes-repository-header"]',
  '[data-ts-win="ws-title"]',
  '[data-testid="file-explorer-tree-scroll"]',
  '[data-testid="changes-file-tree"]',
  '[data-testid^="diff-tree-file-"]',
  '[data-testid^="diff-folder-"]',
  `[${TS_PICKER_ATTR}="models-native"]`,
  '[data-testid="model-picker"]',
  '[data-testid^="model-row-"]',
  '[data-testid^="model-profile-row-"]',
  '[data-testid="combined-model-selector"]',
  '[data-testid="theme-studio-preserve"]',
  "[data-ts-ignore]",
  '[data-ts-ignore="1"]',
  "[data-pfd-chip]",
  "[data-pfd-ignore]",
  "[data-pfd-frame]",
  '[data-testid="pfd-preview-body"]',
  '[data-ts-part="composer-pill"]',
  '[data-testid="composer-track-scroll"] [data-testid^="plugin-composer-pill-"]',
  '[data-ts-part="plugin-popover"]',
  "[data-ptb-root]",
  "#ptb-context-menu",
  "#ptb-quick-toast",
  "#pcn-sticky-prompt-bar",
  "#paseo-cindy-ui-context-menu",
  '[data-cindy-sidebar="1"]',
  '[data-testid="plugin-sidebar-view"]',
  '[data-testid="provider-subagent-panel"]',
  '[data-cindy-model-popover="1"]',
  '[data-cindy-breathing="1"]',
  '[data-psi-turn-actions="1"]',
].join(", ");

const ZH_SKIP_TAGS = new Set(["CODE", "PRE", "SVG", "STYLE", "SCRIPT"]);
const ZH_SKIP_IDS = new Set([
  "ptb-context-menu",
  "ptb-quick-toast",
  "pcn-sticky-prompt-bar",
  "paseo-cindy-ui-context-menu",
]);
const ZH_SKIP_PARTS = new Set([
  "permission",
  "bg-title",
  "bg-cmd",
  "bg-error",
  "plugin-popover",
  "composer-pill",
]);
const ZH_SKIP_TESTIDS = new Set([
  "tool-call-group",
  "tool-call-badge",
  "question-form-card",
  "permission-plan-card",
  "timeline-plan-card",
  "permission-request-question",
  "composer-autocomplete-popover",
  "new-workspace-project-picker-trigger",
  "new-workspace-ref-picker-trigger",
  "host-picker-trigger",
  "user-message",
  "assistant-message",
  "terminal-surface",
  "sidebar-workspace-timestamp",
  "workspace-header-title",
  "workspace-header-subtitle",
  "changes-repository-header",
  "file-explorer-tree-scroll",
  "changes-file-tree",
  "model-picker",
  "combined-model-selector",
  "theme-studio-preserve",
  "plugin-sidebar-view",
  "provider-subagent-panel",
  "pfd-preview-body",
]);
const ZH_SKIP_TESTID_PREFIXES = [
  "sidebar-workspace-title-",
  "sidebar-project-row-",
  "diff-tree-file-",
  "diff-folder-",
  "model-row-",
  "model-profile-row-",
] as const;
const SETTINGS_SKIP_SUBTREE_TAGS = new Set([
  "SVG",
  "STYLE",
  "SCRIPT",
  "IFRAME",
  "CANVAS",
  "VIDEO",
  "AUDIO",
  "NOSCRIPT",
]);
const SETTINGS_SKIP_SELF_TAGS = new Set([
  "IMG",
  "BR",
  "HR",
  "PATH",
  "CIRCLE",
  "RECT",
  "LINE",
  "POLYLINE",
  "POLYGON",
  "ELLIPSE",
  "G",
  "DEFS",
  "CLIPPATH",
  "USE",
  "STOP",
  "OPTION",
  "SOURCE",
  "TRACK",
]);
const TEXT_INPUT_TYPES = new Set(["", "text", "search", "url", "email", "password", "number"]);

function isTextInputEl(el: WebElement): boolean {
  const tag = el.tagName?.toUpperCase() ?? "";
  if (tag === "TEXTAREA") return true;
  if (tag !== "INPUT") return false;
  return TEXT_INPUT_TYPES.has((el.getAttribute("type") ?? "").toLowerCase());
}

interface ZhWalkContext {
  readonly inCommandCenter: boolean;
  readonly inRefsPicker: boolean;
  readonly inSubagentsPanel: boolean;
  readonly inWorkspaceTabsRow: boolean;
}

function shouldSkipZhElementFast(el: WebElement, ctx: ZhWalkContext): boolean {
  const tag = el.tagName?.toUpperCase() ?? "";
  if (ZH_SKIP_TAGS.has(tag)) return true;

  if (el.id && ZH_SKIP_IDS.has(el.id)) return true;

  if (
    el.hasAttribute("data-bcblock") ||
    el.hasAttribute("data-ts-ignore") ||
    el.hasAttribute("data-pfd-chip") ||
    el.hasAttribute("data-pfd-ignore") ||
    el.hasAttribute("data-pfd-frame") ||
    el.hasAttribute("data-ptb-root")
  ) {
    return true;
  }

  if (el.classList ? el.classList.contains("enrm-text") : /(?:^|\s)enrm-text(?:\s|$)/.test(el.getAttribute("class") ?? "")) {
    return true;
  }

  if (el.getAttribute("contenteditable") === "true") return true;

  const picker = el.getAttribute(TS_PICKER_ATTR);
  if (picker === "projects" || picker === "models-native") return true;
  if (el.getAttribute(ZH_PICKER_ATTR) === "projects") return true;

  const part = el.getAttribute("data-ts-part");
  if (part && ZH_SKIP_PARTS.has(part)) return true;
  if (el.getAttribute(TS_WIN_ATTR) === "ws-title") return true;

  if (
    el.getAttribute("data-cindy-sidebar") === "1" ||
    el.getAttribute("data-cindy-model-popover") === "1" ||
    el.getAttribute("data-cindy-breathing") === "1" ||
    el.getAttribute("data-psi-turn-actions") === "1" ||
    el.previousElementSibling?.getAttribute("data-testid") === "plugin-settings-tabs"
  ) {
    return true;
  }

  const tid = el.getAttribute("data-testid");
  if (tid) {
    if (ZH_SKIP_TESTIDS.has(tid)) return true;
    if (tid.includes("attachment")) return true;
    if (tid.startsWith("workspace-tab-") && (tag === "BUTTON" || ctx.inWorkspaceTabsRow)) {
      return true;
    }
    for (let i = 0; i < ZH_SKIP_TESTID_PREFIXES.length; i += 1) {
      if (tid.startsWith(ZH_SKIP_TESTID_PREFIXES[i]!)) return true;
    }
  }

  const role = el.getAttribute("role");
  if (ctx.inCommandCenter) {
    if ((tag === "BUTTON" || role === "button") && (!tid || !tid.startsWith("command-center-tab-"))) {
      return true;
    }
    if (role === "option" || role === "listitem" || el.hasAttribute("data-combobox-option-index")) {
      return true;
    }
  }

  if (ctx.inRefsPicker) {
    if (el.hasAttribute("data-combobox-option-index") || role === "option" || role === "listbox") {
      return true;
    }
    if (
      tag === "DIV" &&
      el.parentElement?.getAttribute(ZH_PICKER_ATTR) === "refs" &&
      el.previousElementSibling !== null &&
      el.previousElementSibling.previousElementSibling === null
    ) {
      return true;
    }
  }

  if (ctx.inSubagentsPanel && role === "menuitem") {
    return true;
  }

  return false;
}

function parseAlphaToken(raw: string | undefined): number {
  if (!raw) return 1;
  const trimmed = raw.trim();
  if (trimmed.endsWith("%")) {
    const pct = Number.parseFloat(trimmed.slice(0, -1));
    return Number.isFinite(pct) ? Math.max(0, Math.min(1, pct / 100)) : 1;
  }
  const num = Number(trimmed);
  return Number.isFinite(num) ? Math.max(0, Math.min(1, num)) : 1;
}

function parseRgbChannels(raw: string): { r: number; g: number; b: number; a: number } | null {
  const s = raw.trim();
  const commaMatch =
    /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+%?))?\s*\)$/i.exec(s);
  if (commaMatch) {
    return {
      r: Number(commaMatch[1]),
      g: Number(commaMatch[2]),
      b: Number(commaMatch[3]),
      a: parseAlphaToken(commaMatch[4]),
    };
  }
  const spaceMatch =
    /^rgba?\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+%?))?\s*\)$/i.exec(s);
  if (spaceMatch) {
    return {
      r: Number(spaceMatch[1]),
      g: Number(spaceMatch[2]),
      b: Number(spaceMatch[3]),
      a: parseAlphaToken(spaceMatch[4]),
    };
  }
  const norm = normalizeHexInput(s);
  if (isValidHex(norm)) {
    const clean = norm.slice(1);
    return {
      r: Number.parseInt(clean.slice(0, 2), 16),
      g: Number.parseInt(clean.slice(2, 4), 16),
      b: Number.parseInt(clean.slice(4, 6), 16),
      a: 1,
    };
  }
  return null;
}

function parseCssColorToHex(raw: string): string | null {
  const rgb = parseRgbChannels(raw);
  return rgb ? rgbToHex(rgb.r, rgb.g, rgb.b) : null;
}

function isRedDangerRgb(rgb: { r: number; g: number; b: number; a: number } | null): boolean {
  return Boolean(rgb && rgb.a > 0.15 && rgb.r > 155 && rgb.r - rgb.g > 45 && rgb.r - rgb.b > 45);
}

function isChromaticFill(rgb: { r: number; g: number; b: number; a: number } | null): boolean {
  if (!rgb || rgb.a < 0.5) return false;
  const spread = Math.max(rgb.r, rgb.g, rgb.b) - Math.min(rgb.r, rgb.g, rgb.b);
  return spread > 34;
}

function isLightInkRgb(rgb: { r: number; g: number; b: number; a: number } | null): boolean {
  return Boolean(rgb && rgb.a >= 0.5 && rgb.r >= 200 && rgb.g >= 200 && rgb.b >= 200);
}

/**
 * Locate Paseo's native colored square single-character project monogram badge inside
 * either `[data-testid="new-workspace-project-picker-trigger"]` or a project dropdown option row.
 * Structurally guards against shortcut keycaps (`⌘O`), host dots, and leading SVG action icons.
 */
function findProjectMonogramBadge(container: WebElement): WebElement | null {
  const containerText = container.textContent?.trim() ?? "";
  if (containerText.length < 2) return null;

  const nodes = container.querySelectorAll("div, span");
  for (let i = 0; i < nodes.length; i += 1) {
    const el = nodes[i];
    if (!el || el.isConnected === false) continue;
    if (el.querySelector("svg, img, input, button")) continue;

    const txt = el.textContent?.trim() ?? "";
    const chars = Array.from(txt);
    if (chars.length < 1 || chars.length > 2) continue;
    if (SHORTCUT_KEYCAP_CHAR_RE.test(txt)) continue;
    if (containerText.length <= txt.length || !containerText.startsWith(txt)) continue;

    const cs = getComputedStyle(el);
    const bg = parseRgbChannels(cs.backgroundColor);
    if (!bg || bg.a < 0.16) continue;

    const rect = el.getBoundingClientRect();
    const w = rect.width || Number.parseFloat(cs.getPropertyValue("width")) || 0;
    const h = rect.height || Number.parseFloat(cs.getPropertyValue("height")) || 0;
    if (w < 12 || w > 30 || h < 12 || h > 30 || Math.abs(w - h) > 5) continue;

    const spread = Math.max(bg.r, bg.g, bg.b) - Math.min(bg.r, bg.g, bg.b);
    if (spread > 34) return el;
    if (bg.a >= 0.55) {
      const textLeaf = el.firstElementChild ?? el;
      const fg = parseRgbChannels(getComputedStyle(textLeaf).color);
      if (isLightInkRgb(fg)) return el;
    }
  }
  return null;
}

/** Promote a dropdown row's monogram badge to its sole icon-slot wrapper so hiding leaves zero flex gap. */
function promoteSoleBadgeSlot(badge: WebElement, row: WebElement): WebElement {
  const badgeText = badge.textContent?.trim() ?? "";
  let slot = badge;
  while (
    slot.parentElement &&
    slot.parentElement !== row &&
    slot.parentElement.children.length === 1 &&
    (slot.parentElement.textContent?.trim() ?? "") === badgeText
  ) {
    slot = slot.parentElement;
  }
  return slot;
}

function withinRoots(roots: WebElement[], selector: string): WebElement[] {
  const out: WebElement[] = [];
  for (const root of roots) {
    if (root.matches(selector)) out.push(root);
    const list = root.querySelectorAll(selector);
    for (let i = 0; i < list.length; i += 1) {
      const el = list[i];
      if (el) out.push(el);
    }
  }
  return out;
}

function distinctRoots(roots: Iterable<WebElement>): WebElement[] {
  const all = new Set(roots);
  const result: WebElement[] = [];
  for (const root of all) {
    if (root.isConnected === false) continue;
    let nested = false;
    for (let parent = root.parentElement; parent; parent = parent.parentElement) {
      if (all.has(parent)) {
        nested = true;
        break;
      }
    }
    if (!nested) result.push(root);
  }
  return result;
}

function setAttrIfDiff(el: WebElement, name: string, value: string): void {
  if (el.getAttribute(name) !== value) el.setAttribute(name, value);
}

function toggleBoolAttr(el: WebElement | null | undefined, name: string, on: boolean): void {
  if (!el) return;
  if (on) {
    if (!el.hasAttribute(name)) el.setAttribute(name, "");
  } else if (el.hasAttribute(name)) {
    el.removeAttribute(name);
  }
}

function ancestorAt(el: WebElement, levels: number): WebElement | null {
  let cur: WebElement | null = el;
  for (let i = 0; i < levels && cur; i += 1) cur = cur.parentElement;
  return cur;
}

function clipAncestorAt(el: WebElement, levels: number): WebElement | null {
  const target = ancestorAt(el, levels);
  if (!target) return null;
  if (target.getAttribute(TS_WIN_ATTR) === "left-clip") return target;
  return getComputedStyle(target).overflow === "hidden" ? target : null;
}

function findLeafLabel(button: WebElement | null | undefined): WebElement | undefined {
  if (!button) return undefined;
  const all = button.querySelectorAll("*");
  for (let i = 0; i < all.length; i += 1) {
    const el = all[i];
    if (el && !el.firstElementChild && el.textContent?.trim()) {
      return el;
    }
  }
  return undefined;
}

function isActionButtonEl(el: WebElement): boolean {
  return el.tagName === "BUTTON" || el.getAttribute("role") === "button";
}

function hasStopSquareGlyph(btn: WebElement): boolean {
  const svg = btn.querySelector("svg");
  if (svg) {
    return (
      svg.querySelectorAll("rect").length === 1 &&
      svg.querySelectorAll("path, line, polyline, polygon, circle").length === 0
    );
  }
  // Some Paseo builds draw the stop glyph as an empty rounded square <View> inside the button.
  return Boolean(btn.querySelector("div:empty"));
}

function isLocaleStopButton(btn: WebElement): boolean {
  if (
    btn.matches(
      '[data-testid="context-window-meter"], [data-testid="message-input-attach-button"], button[aria-label^="Context window"]',
    )
  ) {
    return false;
  }
  const aria = btn.getAttribute("aria-label") ?? "";
  if (/dictation|听写|语音|voice|mute|静音/i.test(aria)) return false;
  if (/(?:^|\b)(?:stop|cancel(?:ing)?)\b|停止|中止|中断|取消/i.test(aria)) return true;
  if (btn.getAttribute("data-ts-part") === "stop-agent") {
    return hasStopSquareGlyph(btn) || Boolean(btn.querySelector('[role="progressbar"]'));
  }
  const bg = parseRgbChannels(getComputedStyle(btn).backgroundColor);
  if (isRedDangerRgb(bg)) return true;
  const discEl = btn.children.length === 1 ? btn.firstElementChild : null;
  const discBg = discEl ? parseRgbChannels(getComputedStyle(discEl).backgroundColor) : null;
  if (isRedDangerRgb(discBg)) return true;
  return Boolean(((bg && bg.a > 0.2) || (discBg && discBg.a > 0.2)) && hasStopSquareGlyph(btn));
}

const COMPOSER_INTERACTIVE_SEL =
  'button, [role="button"], input, textarea, select, a[href], [tabindex]';
const COMPOSER_FOCUS_HINT_RE = /(?:⌘|cmd|ctrl)\s*\+?\s*l|to focus|聚焦/i;

function isComposerFocusHintEl(el: WebElement): boolean {
  if (el.matches(COMPOSER_INTERACTIVE_SEL) || el.querySelector(COMPOSER_INTERACTIVE_SEL)) {
    return false;
  }
  const text = (el.textContent ?? "").trim();
  if (!text || text.length > 36) return false;
  return COMPOSER_FOCUS_HINT_RE.test(text);
}

const NATIVE_TOAST_FORBIDDEN_DESC_SEL =
  '[data-testid="agent-chat-scroll"], [data-testid^="workspace-deck-entry-"], [data-testid^="sidebar-"], [role="dialog"]';

function findNativeToastContainer(
  msgEl: WebElement,
  kind: "band" | "overlay",
): WebElement | null {
  const expectedPart = kind === "band" ? "toast-host" : "toast-overlay";
  let cur = msgEl.parentElement?.parentElement ?? null;
  for (let depth = 0; cur && depth < 6; depth += 1, cur = cur.parentElement) {
    if (cur.tagName === "BODY" || cur.tagName === "HTML") break;
    if (cur.getAttribute("data-ts-part") === expectedPart) return cur;
    if (cur.querySelector(NATIVE_TOAST_FORBIDDEN_DESC_SEL)) break;
    const cs = getComputedStyle(cur);
    if (cs.position !== "fixed" && cs.position !== "absolute") continue;
    const rect = cur.getBoundingClientRect();
    if (rect.height <= 0) continue;
    if (kind === "band") {
      if (rect.height <= 240 && rect.top >= 0 && rect.top <= 180) {
        return cur;
      }
    } else if (
      rect.height > 240 &&
      cs.pointerEvents === "none" &&
      (cs.display === "flex" || cs.display === "inline-flex") &&
      cs.flexDirection !== "row"
    ) {
      return cur;
    }
  }
  return null;
}

const SURFACE_PARTS: Array<[string, (el: WebElement) => WebElement | null | undefined, string]> = [
  // Queued message card (English + Chinese aria-labels)
  [
    ':is(button[aria-label="Edit queued message"], button[aria-label*="编辑排队"], button[aria-label*="修改排队"])',
    (el) => el.parentElement?.parentElement,
    "queued",
  ],
  // Composer box: textarea's nearest ancestor whose last child holds toolbar buttons
  [
    '[data-testid="message-input-root"] textarea',
    (el) => {
      for (
        let child = el, box = el.parentElement;
        box && box.getAttribute("data-testid") !== "message-input-root";
        child = box, box = box.parentElement
      ) {
        if (box.lastElementChild !== child && box.lastElementChild?.querySelector("button")) {
          return box;
        }
      }
      return null;
    },
    "composer",
  ],
  // Row holding textarea + inline "⌘L to focus" / "⌘L 聚焦" hint
  [
    '[data-testid="message-input-root"] textarea',
    (el) => el.parentElement?.parentElement,
    "input-row",
  ],
  [
    '[data-ts-part="input-row"] > div + div',
    (el) => (isComposerFocusHintEl(el) ? el : null),
    "input-extra",
  ],
  [CHIPS_SEL, (el) => el, "chip"],
  // Permission card container & diff body well
  [
    '[data-testid="permission-request-question"]',
    (el) =>
      el.parentElement?.parentElement?.getAttribute("data-testid") === "permission-plan-card"
        ? null
        : el.parentElement,
    "permission",
  ],
  ['[data-ts-part="permission"] > div:nth-child(2)', (el) => el, "permission-body"],
  ['[data-testid="permission-plan-card"] > button:first-child', (el) => el, "plan-head"],
  ['[data-testid="app-toast-message"]', (el) => el.parentElement, "toast-shell"],
  [
    '[data-testid="app-toast-message"]',
    (el) => findNativeToastContainer(el, "band"),
    "toast-host",
  ],
  [
    '[data-testid="app-toast-message"]',
    (el) => findNativeToastContainer(el, "overlay"),
    "toast-overlay",
  ],
  [OUTLINE_PREVIEW_SEL, (el) => el, "outline-preview"],
  // Known direct primary & secondary controls
  [
    ':is([data-testid="permission-request-accept"], [data-testid="question-form-primary-action"], [data-testid="add-project-flow-submit"])',
    (el) => el,
    "primary",
  ],
  [
    ':is([data-testid="permission-request-deny"], [data-testid="question-form-dismiss"], [data-testid="agent-timeline-sync-retry"], [data-testid="add-project-flow-browse"])',
    (el) => el,
    "secondary",
  ],
  // Click-away backdrop before combobox popovers
  [
    POP_SEL,
    (el) => {
      const box = el.previousElementSibling;
      return box && !box.hasAttribute("data-ts-part") && !box.hasAttribute("data-testid") ? box : null;
    },
    "backdrop",
  ],
  // Menu surfaces (including DropdownMenu/MenuSurface, workspace ⋮ menu & background tasks panel).
  // Exclude Paseo 0.21+ PluginPopoverSurface shells so plugin popovers never inherit menu/surface chrome.
  ['[data-menu-surface="true"]', (el) => (isPluginPopoverShell(el) ? null : el), "menu"],
  [
    '[role="menuitem"]',
    (el) => {
      const container = el.closest(
        '[data-menu-surface="true"], [role="menu"], [data-testid="workspace-hover-card"], [data-testid="subagents-track-header-panel"], [data-testid="agent-task-list-header-panel"], [data-testid="background-work-panel"], [data-testid="agent-heartbeats-panel"]',
      );
      return container && !isPluginPopoverShell(container) ? container : null;
    },
    "menu",
  ],
  [BG_PANEL_SEL, (el) => el, "menu"],
  // Universal Paseo dialogs + Add Project & Usage modal internal sections/controls
  [DIALOG_SEL, (el) => el, "dialog"],
  [
    '[data-testid="add-project-flow-title"], [data-testid="usage-modal-title"]',
    (el) => el.closest('[role="dialog"]'),
    "dialog",
  ],
  [
    '[data-testid="add-project-flow-title"], [data-testid="usage-modal-title"]',
    (el) => el.parentElement?.parentElement?.parentElement,
    "dialog-head",
  ],
  ['[data-testid="add-project-flow-submit"]', (el) => el.parentElement, "dialog-foot"],
  [
    '[data-testid="add-project-flow-input"], [data-testid="add-project-flow-name-field"] input',
    (el) => el.parentElement?.parentElement,
    "field",
  ],
  ['[data-testid="add-project-flow-results"]', (el) => el.parentElement, "pick-list"],
  [
    '[data-testid^="add-project-flow-folder-"] > div:nth-child(2), [data-testid^="add-project-flow-repository-"] > div:nth-child(2)',
    (el) => el,
    "pick-text",
  ],
  [
    '[data-testid^="add-project-flow-folder-"] > div:nth-child(2) > div:nth-child(2)',
    (el) => el,
    "pick-path",
  ],
  ['[data-testid="usage-modal-body"] [data-testid^="usage-report-"]', (el) => el.parentElement, "usage-card"],
  [
    '[data-ts-part="usage-card"] [data-testid="usage-card-drag-handle"]',
    (el) =>
      Array.from(el.parentElement?.children ?? []).find(
        (c) => c !== el && Boolean(c.textContent?.trim()),
      ),
    "usage-name",
  ],
  [
    '[data-ts-part="usage-name"]',
    (el) => (el.nextElementSibling?.textContent?.trim() ? el.nextElementSibling : null),
    "usage-plan",
  ],
  [
    '[data-ts-part="usage-card"] [data-testid^="usage-pin-"][role="checkbox"]',
    (el) => el.parentElement,
    "usage-limits",
  ],
  ['[data-ts-part="usage-limits"] > div', (el) => el, "limit-body"],
  [
    '[data-ts-part="limit-body"] > div',
    (el) =>
      el.children.length === 1 && !el.firstElementChild?.firstElementChild && !el.textContent
        ? el
        : null,
    "limit-bar",
  ],
];

const WINDOW_PARTS: Array<[string, (el: WebElement) => WebElement | null | undefined, string]> = [
  ['[data-testid="sidebar-footer"]', (el) => el.parentElement, "left"],
  ['[data-testid="sidebar-footer"]', (el) => el.parentElement?.parentElement, "left-wrap"],
  ['[data-testid="sidebar-footer"]', (el) => clipAncestorAt(el, 3), "left-clip"],
  ['[data-testid="sidebar-footer"]', (el) => clipAncestorAt(el, 4), "left-clip"],
  ['[data-testid="sidebar-footer"]', (el) => (clipAncestorAt(el, 3) ? ancestorAt(el, 5) : null), "left-col"],
  ['[data-testid="sidebar-nav-scroll"]', (el) => el, "nav"],
  [
    '[data-testid="sidebar-display-preferences-menu"]',
    (el) => el.parentElement?.parentElement?.parentElement?.firstElementChild,
    "ws-label",
  ],
  [
    '[data-testid^="workspace-status-indicator-"]',
    (el) => el.nextElementSibling?.firstElementChild?.firstElementChild,
    "ws-title",
  ],
  [
    '[data-testid="workspace-explorer-toggle"]',
    (el) => {
      for (let a = el.parentElement, depth = 0; a && depth < 3; a = a.parentElement, depth += 1) {
        const cs = getComputedStyle(a);
        if (cs.position === "absolute" && cs.pointerEvents === "none") return a;
      }
      return null;
    },
    "titlebar",
  ],
];

export interface ThemeChromeController {
  updateConfig(config: ChromeEngineConfig): void;
  setProviders(providers: ChromeProviderModels[]): void;
  dispose(): void;
}

const NOOP_CHROME_CONTROLLER: ThemeChromeController = {
  updateConfig() {},
  setProviders() {},
  dispose() {},
};

const CHROME_OWNER_KEY = Symbol.for("paseo.theme-studio.chrome-engine");

interface AnimatePatchState {
  active: boolean;
  uiSurfaceSkin: boolean;
}

type AnimatableProto = {
  animate?: (this: unknown, keyframes: unknown, options?: unknown) => unknown;
};

function createPatchedAnimate(
  ElementCtor: new (...args: unknown[]) => object,
  origAnimate: (this: unknown, keyframes: unknown, options?: unknown) => unknown,
  state: AnimatePatchState,
): (this: unknown, keyframes: unknown, options?: unknown) => unknown {
  return function patchedAnimate(this: unknown, keyframes: unknown, options?: unknown) {
    if (
      state.active &&
      state.uiSurfaceSkin &&
      typeof options === "number" &&
      (keyframes as { transform?: unknown[] } | null)?.transform?.[0] === "scale(0.97)" &&
      typeof this === "object" &&
      this !== null &&
      this instanceof ElementCtor
    ) {
      let matched = false;
      try {
        matched = (this as unknown as WebElement).matches(SURFACE_SELECTOR);
      } catch {
        matched = false;
      }
      if (matched) {
        return origAnimate.call(this, keyframes, Math.min(options, 40));
      }
    }
    return origAnimate.call(this, keyframes, options);
  };
}

function isSameChromeConfig(a: ChromeEngineConfig, b: ChromeEngineConfig): boolean {
  return (
    a.uiSurfaceSkin === b.uiSurfaceSkin &&
    a.enhancedPickers === b.enhancedPickers &&
    a.hideChipChevrons === b.hideChipChevrons &&
    a.quietHeaderButtons === b.quietHeaderButtons &&
    a.hideHeaderGitButton === b.hideHeaderGitButton &&
    a.minimalSidebarFooter === b.minimalSidebarFooter &&
    a.hideSchedulesNav === b.hideSchedulesNav &&
    a.windowStyle === b.windowStyle &&
    a.centerControlFont === b.centerControlFont &&
    a.pointerFocusRing === b.pointerFocusRing &&
    a.zhUiPatch === b.zhUiPatch &&
    Boolean(a.tableAutoBalance) === Boolean(b.tableAutoBalance) &&
    a.locale === b.locale
  );
}

export interface ThemeChromeOptions {
  onThemeChange?: () => void;
  onNeedThinkingProviders?: () => void;
}

export function installThemeChromeEngine(
  initialConfig: ChromeEngineConfig,
  options?: ThemeChromeOptions,
): ThemeChromeController {
  if (!isWebReady() || !document?.body) return NOOP_CHROME_CONTROLLER;

  const doc = document;

  // Dispose any stale hot-reloaded instance cleanly first.
  const prevDispose = Reflect.get(doc, CHROME_OWNER_KEY);
  if (typeof prevDispose === "function") {
    try {
      (prevDispose as () => void)();
    } catch {
      // ignore
    }
  }

  let config: ChromeEngineConfig = { ...initialConfig };
  let providerModels: ChromeProviderModels[] = [];
  let thinkingProvidersRequested = false;
  let disposed = false;
  const startedAt = Date.now();
  let preseededPluginThemeId: string | null = null;
  let initPassFrameId: number | null = null;
  let initVarsFallbackTimer: ReturnType<typeof setTimeout> | null = null;
  let themeSyncMicrotaskQueued = false;

  const ensureThinkingProviders = () => {
    if (thinkingProvidersRequested || disposed) return;
    thinkingProvidersRequested = true;
    options?.onNeedThinkingProviders?.();
  };

  const enqueueMicrotask = (cb: () => void) => {
    if (typeof queueMicrotask === "function") {
      queueMicrotask(cb);
    } else {
      void Promise.resolve().then(cb);
    }
  };

  let checkedSettings = new WeakSet<WebElement>();
  let walkedPanels = new WeakSet<WebElement>();
  let taggedVisibleDecks = new WeakSet<WebElement>();
  let liveWorkspaceDecks = new WeakSet<WebElement>();
  let balancedTableDecks = new WeakSet<WebElement>();
  let dirtyTableDecks = new WeakSet<WebElement>();
  const tableSigCache = new WeakMap<WebElement, string>();
  let checkedNonPillButtons = new WeakSet<WebElement>();
  const slashObservers = new Map<
    WebElement,
    { observer: WebResizeObserver; timer?: ReturnType<typeof setTimeout>; frame?: number | null }
  >();

  let clickedThinking: { chip: WebElement; at: number } | undefined;
  let openedChip: WebElement | undefined;
  let clickedModeAt = 0;
  let clickedProjectAt = 0;
  let clickedPillAt = 0;
  let lastWindowStyle: WindowStyle | null = null;
  let lastThemeColorSig = "";
  let lastUiFontFamily = readHostAppearance().uiFontFamily;
  let pendingFontReadyKey: string | null = null;

  const applyCenteredControlFont = (bypassCache = false) => {
    const result = buildCenteredControlFontCss({ bypassCache });
    upsertStyleElement(FONT_CENTER_STYLE_ID, result.css, false);
    if (
      !bypassCache &&
      result.needsFontReadyRecheck &&
      result.font &&
      pendingFontReadyKey !== result.font &&
      doc.fonts?.ready
    ) {
      const targetFont = result.font;
      pendingFontReadyKey = targetFont;
      void doc.fonts.ready
        .then(() => {
          if (pendingFontReadyKey === targetFont) {
            pendingFontReadyKey = null;
          }
          if (disposed || !config.centerControlFont) return;
          if (readHostAppearance().uiFontFamily !== targetFont) return;
          const rechecked = buildCenteredControlFontCss({ bypassCache: true });
          upsertStyleElement(FONT_CENTER_STYLE_ID, rechecked.css, false);
        })
        .catch(() => {
          if (pendingFontReadyKey === targetFont) {
            pendingFontReadyKey = null;
          }
        });
    }
  };
  let flushFrameId: number | null = null;
  let themeSyncFrameId: number | null = null;
  let initZhTimer: ReturnType<typeof setTimeout> | null = null;
  let initZhRetryTimer: ReturnType<typeof setTimeout> | null = null;
  let zhFlushTimer: ReturnType<typeof setTimeout> | null = null;
  let tableFlushTimer: ReturnType<typeof setTimeout> | null = null;
  let tableSettleTimer: ReturnType<typeof setTimeout> | null = null;
  let domObserver: WebMutationObserver | null = null;
  let domObserverAttached = false;
  const pendingRoots = new Set<WebElement>();
  const pendingZhRoots = new Set<WebElement>();
  const pendingTables = new Set<WebElement>();
  const settleTables = new Set<WebElement>();
  const pendingComposerTargets = new Set<WebElement>();
  const pendingPillTargets = new Set<WebElement>();
  const pendingDepthTargets = new Set<WebElement>();
  const pendingOverlayCandidates = new Set<WebElement>();
  const confirmedOverlayRoots = new Set<WebElement>();
  const pendingDisclosureTargets = new Set<WebElement>();
  const pendingDisclosureRoots = new Set<WebElement>();
  const trackedTimers = new Set<ReturnType<typeof setTimeout>>();
  const trackedFrames = new Set<number>();
  const ZH_DEBOUNCE_MS = 60;
  const INIT_ZH_DEFER_MS = 180;
  const INIT_ZH_RETRY_MS = 600;

  const scheduleTimeout = (cb: () => void, ms: number): ReturnType<typeof setTimeout> => {
    const id = setTimeout(() => {
      trackedTimers.delete(id);
      if (!disposed) cb();
    }, ms);
    trackedTimers.add(id);
    return id;
  };

  const cancelTrackedTimeout = (id: ReturnType<typeof setTimeout> | null | undefined) => {
    if (id == null) return;
    clearTimeout(id);
    trackedTimers.delete(id);
  };

  const scheduleFrame = (cb: () => void): number | null => {
    if (disposed || typeof requestAnimationFrame !== "function") return null;
    const id = requestAnimationFrame(() => {
      trackedFrames.delete(id);
      if (!disposed) cb();
    });
    trackedFrames.add(id);
    return id;
  };

  const cancelTrackedFrame = (id: number | null | undefined) => {
    if (id == null) return;
    if (typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(id);
    }
    trackedFrames.delete(id);
  };

  const isHiddenDeck = (deck: WebElement): boolean => {
    if (deck.hasAttribute("hidden") || deck.getAttribute("aria-hidden") === "true") return true;
    const rawStyle = deck.getAttribute("style");
    return Boolean(rawStyle && /display\s*:\s*none/i.test(rawStyle));
  };

  const isFloatingOverlayOrPortalRoot = (root: WebElement): boolean => {
    if (root === doc.body || confirmedOverlayRoots.has(root)) return true;
    const tid = root.getAttribute("data-testid") ?? "";
    if (tid === "wide-shell") return false;
    if (
      tid.includes("popover") ||
      tid === "combobox-desktop-container" ||
      tid === "command-center-panel" ||
      root.getAttribute("data-menu-surface") === "true" ||
      root.getAttribute("data-popover") === "true" ||
      root.getAttribute("role") === "dialog" ||
      root.getAttribute("role") === "menu" ||
      root.getAttribute("role") === "listbox" ||
      root.hasAttribute("data-ts-setting-menu")
    ) {
      return true;
    }
    const parent = root.parentElement;
    if (parent === doc.body || parent?.id === "root" || parent?.id === "overlay-root") {
      return true;
    }
    // Anything mounted outside wide-shell / settings is a portaled overlay/modal root.
    return !root.closest(
      `[data-testid="wide-shell"], ${SETTINGS_PANE_SEL}, ${SETTINGS_SIDEBAR_SEL}`,
    );
  };

  const markVisibleDecksTagged = (roots: WebElement[]) => {
    for (const root of roots) {
      if (root === doc.body) {
        const decks = doc.querySelectorAll(DECK_SEL);
        for (let i = 0; i < decks.length; i += 1) {
          const deck = decks[i];
          if (deck && !isHiddenDeck(deck) && deck.clientHeight > 0) {
            taggedVisibleDecks.add(deck);
          }
        }
        return;
      }
      if (root.matches(DECK_SEL)) {
        if (!isHiddenDeck(root) && root.clientHeight > 0) {
          taggedVisibleDecks.add(root);
        }
      } else if (root.firstElementChild && !root.closest(DECK_SEL) && !isFloatingOverlayOrPortalRoot(root)) {
        const decks = root.querySelectorAll(DECK_SEL);
        for (let i = 0; i < decks.length; i += 1) {
          const deck = decks[i];
          if (deck && !isHiddenDeck(deck) && deck.clientHeight > 0) {
            taggedVisibleDecks.add(deck);
          }
        }
      }
    }
  };

  const isSidebarLeafTick = (el: WebElement): boolean => {
    const tid = el.getAttribute("data-testid");
    if (tid) {
      return (
        tid === "sidebar-workspace-timestamp" ||
        tid === "status-waiting-ring" ||
        tid === "workspace-status-indicator-waiting"
      );
    }
    const tag = el.tagName?.toUpperCase();
    if (tag === "BUTTON") return false;
    const role = el.getAttribute("role");
    if (role === "button" || role === "menu" || role === "menuitem" || role === "dialog") {
      return false;
    }
    if (tag === "SVG") return true;
    const childCount = el.children.length;
    if (childCount === 0) return true;
    if (childCount === 1) {
      const only = el.firstElementChild;
      if (
        only &&
        only.children.length === 0 &&
        !only.hasAttribute("data-testid") &&
        only.tagName?.toUpperCase() !== "BUTTON" &&
        !only.hasAttribute("role")
      ) {
        return true;
      }
    }
    return false;
  };

  const isRelevantStyleMutationTarget = (
    el: WebElement,
    inPillWindow: boolean,
    checkSettingsContext: () => boolean,
  ): boolean => {
    const tid = el.getAttribute("data-testid");
    if (tid) {
      if (
        tid === "composer-track-scroll" ||
        tid === "turn-working-indicator" ||
        tid === "terminal-surface" ||
        tid === "sidebar-workspace-timestamp" ||
        tid === "status-waiting-ring" ||
        tid === "workspace-status-indicator-waiting"
      ) {
        return false;
      }
      if (
        tid.includes("popover") ||
        tid.includes("modal") ||
        tid === "combobox-desktop-container" ||
        tid === "command-center-panel" ||
        tid === "context-window-details" ||
        tid === "turn-metrics-details" ||
        tid === "background-work-panel" ||
        tid === "subagents-track-header-panel" ||
        tid === "agent-task-list-header-panel" ||
        tid === "agent-heartbeats-panel"
      ) {
        return true;
      }
    }
    if (
      el.getAttribute("data-menu-surface") === "true" ||
      el.getAttribute("data-popover") === "true" ||
      el.hasAttribute("data-state") ||
      el.hasAttribute("data-ts-setting-menu")
    ) {
      return true;
    }
    const role = el.getAttribute("role");
    if (role === "dialog" || role === "menu" || role === "listbox") {
      return true;
    }
    const tsPart = el.getAttribute("data-ts-part");
    if (
      tsPart === "stop-agent" ||
      tsPart === "menu" ||
      tsPart === "dialog" ||
      tsPart === "plugin-popover" ||
      tsPart === "host-menu" ||
      tsPart === "route-gate"
    ) {
      return true;
    }
    const rawStyle = el.getAttribute("style");
    if (!rawStyle || PURE_TRANSFORM_STYLE_RE.test(rawStyle)) {
      return false;
    }
    if (inPillWindow) {
      const parent = el.parentElement;
      if (parent === doc.body || parent?.id === "root" || parent?.id === "overlay-root") {
        return true;
      }
      return rawStyle.includes("display") || rawStyle.includes("position");
    }
    const parent = el.parentElement;
    if (
      (parent === doc.body ||
        parent?.id === "root" ||
        parent?.id === "overlay-root" ||
        rawStyle.includes("display")) &&
      checkSettingsContext()
    ) {
      return true;
    }
    return false;
  };

  const defaultBadgeText = (): string => (config.locale === "zh" ? "默认" : "Default");

  const applyThemeVarsToRoot = (host: HostAppearanceSnapshot, entry: CachedThemeVarsEntry) => {
    const rootStyle = doc.documentElement.style;
    const rule = entry.border
      ? `color-mix(in srgb, ${entry.border} 68%, transparent)`
      : "color-mix(in srgb, var(--colors-border) 68%, transparent)";
    rootStyle.setProperty("--ts-fg", entry.fg);
    rootStyle.setProperty("--ts-muted", entry.muted);
    rootStyle.setProperty("--ts-accent", entry.accent);
    rootStyle.setProperty("--ts-accent-fg", entry.accentFg);
    rootStyle.setProperty("--ts-raised", entry.raised);
    rootStyle.setProperty("--ts-control", entry.control);
    rootStyle.setProperty("--ts-sunken", entry.sunken);
    rootStyle.setProperty("--ts-rule", rule);
    if (entry.ok) rootStyle.setProperty("--ts-ok", entry.ok);
    else rootStyle.removeProperty("--ts-ok");
    if (entry.warn) rootStyle.setProperty("--ts-warn", entry.warn);
    else rootStyle.removeProperty("--ts-warn");
    rootStyle.setProperty(
      "--ts-mono",
      host.monoFontFamily ? `${host.monoFontFamily}, ${MONO_FALLBACK}` : MONO_FALLBACK,
    );
    rootStyle.setProperty("--ts-code", `${host.codeFontSize}px`);
    rootStyle.setProperty("--ts-content", `${host.contentFontSize}px`);
  };

  const preseedCachedThemeVars = (): boolean => {
    const host = readHostAppearance();
    const rootClass = doc.documentElement.getAttribute("class") ?? "";
    const isDarkGuess = DARK_ROOT_CLASS_RE.test(rootClass)
      ? true
      : /\b(light|pluginLight)\b/.test(rootClass)
        ? false
        : BUILTIN_DARK_THEME_IDS.has(host.theme) ||
          (host.theme === "auto" &&
            typeof matchMedia === "function" &&
            matchMedia("(prefers-color-scheme: dark)").matches);
    const cached = readCachedThemeVarsEntry(host, isDarkGuess);
    if (!cached) return false;
    applyThemeVarsToRoot(host, cached);
    if (host.pluginThemeId && !/\b(pluginDark|pluginLight)\b/.test(rootClass)) {
      preseededPluginThemeId = host.pluginThemeId;
    }
    return true;
  };

  // 1. Follow Paseo's live :root --colors-* variables and publish --ts-* computed tokens.
  const syncThemeVars = (notify = false) => {
    if (disposed) return;
    const host = readHostAppearance();
    const rootClass = doc.documentElement.getAttribute("class") ?? "";
    const hasPluginClass = /\b(pluginDark|pluginLight)\b/.test(rootClass);
    // Keep pre-seeded plugin theme vars intact until React commits addTheme() (or safety timeout).
    if (
      preseededPluginThemeId &&
      preseededPluginThemeId === host.pluginThemeId &&
      !hasPluginClass &&
      Date.now() - startedAt < 500
    ) {
      return;
    }
    const cs = getComputedStyle(doc.documentElement);
    const readVar = (name: string) => cs.getPropertyValue(name).trim();

    const surface0 = readVar("--colors-surface0");
    const surface1 = readVar("--colors-surface1");
    const surface2 = readVar("--colors-surface2");
    const border = readVar("--colors-border");
    const fg = readVar("--colors-foreground");
    const muted = readVar("--colors-foreground-muted");
    const accent = readVar("--colors-accent");
    const accentFgRaw = readVar("--colors-accent-foreground");
    const ok = readVar("--colors-status-success");
    const warn = readVar("--colors-status-warning");

    const sig = [
      surface0,
      surface1,
      surface2,
      border,
      fg,
      muted,
      accent,
      accentFgRaw,
      ok,
      warn,
      host.theme,
      host.pluginThemeId ?? "",
      host.uiFontFamily,
      host.monoFontFamily,
      host.uiBaseFontSize,
      host.codeFontSize,
      host.contentFontSize,
    ].join("|");
    if (!fg || sig === lastThemeColorSig) return;
    lastThemeColorSig = sig;
    preseededPluginThemeId = null;

    const s0Hex = parseCssColorToHex(surface0);
    const fgHex = parseCssColorToHex(fg);
    const accentHex = parseCssColorToHex(accent);
    const accentFgHex = parseCssColorToHex(accentFgRaw);

    const isDarkSurface = s0Hex ? relativeLuminance(s0Hex) < 0.35 : false;
    const sunken =
      s0Hex && fgHex
        ? isDarkSurface
          ? mixHex(s0Hex, "#000000", 0.14)
          : mixHex(s0Hex, fgHex, 0.04)
        : surface0;
    const computedAccentFg =
      accentHex && fgHex
        ? pickOnAccent(accentHex, accentFgHex ?? s0Hex ?? "#ffffff", fgHex)
        : accentFgRaw || fg;

    const entry: CachedThemeVarsEntry = {
      fg,
      muted: muted || fg,
      accent: accent || fg,
      accentFg: computedAccentFg,
      raised: surface1 || surface0,
      control: surface2 || surface1 || surface0,
      sunken,
      ...(border ? { border } : {}),
      ...(ok ? { ok } : {}),
      ...(warn ? { warn } : {}),
    };
    applyThemeVarsToRoot(host, entry);
    if (!host.pluginThemeId || hasPluginClass || Date.now() - startedAt >= STARTUP_MICROTASK_WINDOW_MS) {
      writeCachedThemeVarsEntry(host, isDarkSurface, entry);
    }

    if (notify) {
      if (config.centerControlFont && host.uiFontFamily !== lastUiFontFamily) {
        lastUiFontFamily = host.uiFontFamily;
        applyCenteredControlFont();
      } else {
        lastUiFontFamily = host.uiFontFamily;
      }
      options?.onThemeChange?.();
    }
  };

  // 2. Shorten Paseo's 150ms menu entrance animation to snappy 40ms while skin is active.
  const animatePatchState: AnimatePatchState = {
    active: true,
    uiSurfaceSkin: config.uiSurfaceSkin,
  };
  const ElementCtor = (
    globalThis as unknown as {
      Element?: (new (...args: unknown[]) => object) & { prototype?: AnimatableProto };
    }
  ).Element;
  const elemProto = ElementCtor?.prototype;
  const origAnimate = elemProto?.animate;
  let patchedAnimateFn: ((this: unknown, keyframes: unknown, options?: unknown) => unknown) | null =
    null;
  if (typeof ElementCtor === "function" && elemProto && typeof origAnimate === "function") {
    patchedAnimateFn = createPatchedAnimate(ElementCtor, origAnimate, animatePatchState);
    elemProto.animate = patchedAnimateFn;
  }

  // 3. Helper functions for Thinking / Mode / Project Pickers.
  const normLevel = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "")
      .replace(/^extra/, "x");

  const chipText = (scope: WebElement, testId: string) =>
    scope.querySelector(`[data-testid="${testId}"]`)?.textContent?.trim() ?? "";

  const findModel = (label: string, thinkingCount?: number) => {
    const named = providerModels.flatMap((p) => p.models).filter((m) => m.label === label);
    return (
      named.find((m) => thinkingCount === undefined || m.thinking.length === thinkingCount) ??
      named[0]
    );
  };

  const markPickedRows = (pop: WebElement) => {
    const isProjects = pop.getAttribute(TS_PICKER_ATTR) === "projects";
    const rows = pop.querySelectorAll(PICKER_ROW_SEL);
    for (let i = 0; i < rows.length; i += 1) {
      const row = rows[i];
      if (!row) continue;
      const picked = isProjects
        ? row.getAttribute("aria-selected") === "true" ||
          (row.hasAttribute("data-ts-project-row") &&
            (row.children.length > 2 || Boolean(row.querySelector("svg"))))
        : row.children.length > 2;
      toggleBoolAttr(row, "data-ts-picked", picked);
    }
  };

  const decorateThinkingPopover = (pop: WebElement, chip: WebElement) => {
    ensureThinkingProviders();
    const composer = chip.closest('[data-testid="message-input-root"]') ?? doc.documentElement;
    const labels = Array.from(pop.querySelectorAll("button > div:nth-child(2)"));
    const model = findModel(chipText(composer, "combined-model-selector"), labels.length);
    if (!model) return;

    setAttrIfDiff(pop, TS_PICKER_ATTR, "thinking");
    for (const btn of Array.from(pop.querySelectorAll("button"))) {
      if (btn.children.length > 2) setAttrIfDiff(btn, "data-ts-part", "checked");
    }
    if (model.thinking.some((t) => Boolean(t.description))) {
      setAttrIfDiff(pop, "data-ts-described", "");
    }

    const inOrder = labels.length === model.thinking.length;
    labels.forEach((el, idx) => {
      const opt = inOrder
        ? model.thinking[idx]
        : model.thinking.find(
            (t) => normLevel(t.label) === normLevel(el.firstElementChild?.textContent ?? ""),
          );
      if (!opt || el.querySelector("[data-ts-default], [data-ts-desc]")) return;
      if (opt.isDefault) {
        const badge = doc.createElement("span");
        badge.setAttribute("data-ts-default", "");
        badge.setAttribute("data-ts-ignore", "");
        badge.textContent = defaultBadgeText();
        el.appendChild(badge);
      }
      if (opt.description) {
        const desc = doc.createElement("span");
        desc.setAttribute("data-ts-desc", "");
        desc.setAttribute("data-ts-ignore", "");
        desc.textContent = opt.description;
        el.appendChild(desc);
      }
    });
  };

  const decorateProjectTriggers = (roots: WebElement[]) => {
    if (!config.enhancedPickers) return;
    const triggers = new Set<WebElement>();
    for (const root of roots) {
      const inside = root.closest(PROJECT_TRIGGER_SEL);
      if (inside) triggers.add(inside);
      else for (const trig of withinRoots([root], PROJECT_TRIGGER_SEL)) triggers.add(trig);
    }
    for (const trigger of triggers) {
      if (trigger.isConnected === false || trigger.closest(EXTERNAL_PLUGIN_EXCLUDE_SEL)) continue;
      const existing = trigger.querySelector(`[${TS_PROJECT_BADGE_ATTR}="trigger"]`);
      if (existing && existing.isConnected !== false) {
        const txt = existing.textContent?.trim() ?? "";
        const chars = Array.from(txt);
        if (chars.length >= 1 && chars.length <= 2 && !existing.querySelector("svg, img")) {
          continue;
        }
        existing.removeAttribute(TS_PROJECT_BADGE_ATTR);
      }
      const badge = findProjectMonogramBadge(trigger);
      if (badge) {
        setAttrIfDiff(badge, TS_PROJECT_BADGE_ATTR, "trigger");
      }
    }
  };

  const getProjectPopoverRows = (pop: WebElement): WebElement[] => {
    const optionRows = Array.from(
      pop.querySelectorAll('[data-combobox-option-index] > button, [role="option"]'),
    );
    if (optionRows.length > 0) return optionRows;
    return Array.from(pop.querySelectorAll('button, [role="button"]'));
  };

  const isProjectPickerPopover = (pop: WebElement): boolean => {
    if (pop.getAttribute(TS_PICKER_ATTR) === "projects") return true;
    const existingKind = pop.getAttribute(TS_PICKER_ATTR);
    if (existingKind && existingKind !== "projects") return false;
    if (pop.getAttribute("data-ts-part") === "host-menu") return false;
    if (pop.querySelector('[data-testid="new-workspace-ref-picker-tabs"]')) return false;

    const searchInput = pop.querySelector("input");
    const placeholder = searchInput?.getAttribute("placeholder") ?? "";
    if (placeholder && PROJECT_SEARCH_PLACEHOLDER_RE.test(placeholder)) return true;

    const hasProjectTrigger = Boolean(doc.querySelector(PROJECT_TRIGGER_SEL));
    if (!hasProjectTrigger) return false;
    if (Date.now() - clickedProjectAt < 2500) return true;

    const rows = getProjectPopoverRows(pop);
    for (let i = 0; i < rows.length; i += 1) {
      const row = rows[i];
      if (row && findProjectMonogramBadge(row)) return true;
    }
    return false;
  };

  const decorateProjectPopover = (pop: WebElement) => {
    const rows = getProjectPopoverRows(pop);
    for (let i = 0; i < rows.length; i += 1) {
      const row = rows[i];
      if (!row || row.isConnected === false) continue;
      const existing = row.querySelector(`[${TS_PROJECT_BADGE_ATTR}="row"]`);
      if (existing && existing.isConnected !== false) {
        setAttrIfDiff(row, "data-ts-project-row", "");
        continue;
      }
      const badge = findProjectMonogramBadge(row);
      if (!badge) continue;
      const slot = promoteSoleBadgeSlot(badge, row);
      setAttrIfDiff(slot, TS_PROJECT_BADGE_ATTR, "row");
      setAttrIfDiff(row, "data-ts-project-row", "");
    }
  };

  const decoratePopovers = (roots: WebElement[]) => {
    if (!config.enhancedPickers) return;
    const pops = new Set<WebElement>();
    for (const root of roots) {
      const inside = root.closest(POP_SEL);
      if (inside) pops.add(inside);
      else for (const pop of withinRoots([root], POP_SEL)) pops.add(pop);
    }
    for (const pop of pops) {
      if (pop.querySelector('[data-testid="model-picker"]')) {
        // Paseo v0.18.2+ ships a native two-pane DesktopModelPicker inside combobox-desktop-container.
        // Mark it explicitly so generic MENU_PICKER CSS does not interfere.
        setAttrIfDiff(pop, TS_PICKER_ATTR, "models-native");
        continue;
      }
      if (pop.getAttribute(TS_PICKER_ATTR) === "projects") {
        decorateProjectPopover(pop);
      } else if (clickedThinking && Date.now() - clickedThinking.at < 2000) {
        decorateThinkingPopover(pop, clickedThinking.chip);
      } else if (Date.now() - clickedModeAt < 2000 && !pop.hasAttribute(TS_PICKER_ATTR)) {
        setAttrIfDiff(pop, TS_PICKER_ATTR, "mode");
      } else if (isProjectPickerPopover(pop)) {
        setAttrIfDiff(pop, TS_PICKER_ATTR, "projects");
        decorateProjectPopover(pop);
      }
      if (pop.hasAttribute(TS_PICKER_ATTR)) {
        markPickedRows(pop);
      }
    }
  };

  // 4. Tag UI Surfaces, Permission Action Rows, Locale-Safe Composer Controls,
  //    Slash Height Glide, Background Work Grid & Settings Pane.
  const tagSlashList = (card: WebElement) => {
    for (const child of Array.from(card.children)) {
      if (child === card.lastElementChild) {
        setAttrIfDiff(child, "data-ts-part", "slash-list");
      } else if (child.getAttribute("data-ts-part") === "slash-list") {
        child.removeAttribute("data-ts-part");
      }
    }
  };

  const clearSlashObservers = () => {
    for (const [card, entry] of slashObservers.entries()) {
      entry.observer.disconnect();
      cancelTrackedFrame(entry.frame);
      cancelTrackedTimeout(entry.timer);
      card.removeAttribute("data-ts-glide");
      card.style.removeProperty("height");
    }
    slashObservers.clear();
  };

  const watchSlashCard = (card: WebElement) => {
    if (!config.uiSurfaceSkin || slashObservers.has(card) || typeof ResizeObserver !== "function") return;
    tagSlashList(card);
    let shownHeight = card.getBoundingClientRect().height;
    const teardownCard = () => {
      entry.observer.disconnect();
      cancelTrackedFrame(entry.frame);
      entry.frame = null;
      cancelTrackedTimeout(entry.timer);
      entry.timer = undefined;
      card.removeAttribute("data-ts-glide");
      card.style.removeProperty("height");
      slashObservers.delete(card);
    };
    const processResize = () => {
      entry.frame = null;
      if (disposed || !config.uiSurfaceSkin || card.isConnected === false) {
        teardownCard();
        return;
      }
      tagSlashList(card);
      // If a new resize arrives mid-glide (e.g. rapid `/` filtering or v0.21.6 #13482 Explorer toggle),
      // immediately release the locked height so the popover never clips or jumps after 160ms.
      if (card.hasAttribute("data-ts-glide")) {
        const currentVisualHeight = card.getBoundingClientRect().height;
        cancelTrackedTimeout(entry.timer);
        entry.timer = undefined;
        card.removeAttribute("data-ts-glide");
        card.style.removeProperty("height");
        const naturalHeight = card.getBoundingClientRect().height;
        shownHeight = naturalHeight;
        if (Math.abs(naturalHeight - currentVisualHeight) < 1) return;
        const reduced =
          typeof matchMedia === "function" &&
          matchMedia("(prefers-reduced-motion: reduce)").matches;
        if (reduced) return;
        card.style.setProperty("height", `${currentVisualHeight}px`, "important");
        card.getBoundingClientRect();
        card.setAttribute("data-ts-glide", "");
        card.style.setProperty("height", `${naturalHeight}px`, "important");
        entry.timer = scheduleTimeout(() => {
          entry.timer = undefined;
          card.removeAttribute("data-ts-glide");
          card.style.removeProperty("height");
        }, SLASH_GLIDE_MS + 20);
        return;
      }
      const from = shownHeight;
      shownHeight = card.getBoundingClientRect().height;
      const reduced =
        typeof matchMedia === "function" &&
        matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (Math.abs(shownHeight - from) < 1 || reduced) return;
      card.style.setProperty("height", `${from}px`, "important");
      card.getBoundingClientRect();
      card.setAttribute("data-ts-glide", "");
      card.style.setProperty("height", `${shownHeight}px`, "important");
      cancelTrackedTimeout(entry.timer);
      entry.timer = scheduleTimeout(() => {
        entry.timer = undefined;
        card.removeAttribute("data-ts-glide");
        card.style.removeProperty("height");
      }, SLASH_GLIDE_MS + 20);
    };
    const entry: {
      observer: WebResizeObserver;
      timer?: ReturnType<typeof setTimeout>;
      frame?: number | null;
    } = {
      observer: new ResizeObserver(() => {
        if (disposed || !config.uiSurfaceSkin || card.isConnected === false) {
          teardownCard();
          return;
        }
        // Defer layout reads/height writes out of ResizeObserver delivery to prevent
        // "ResizeObserver loop completed with undelivered notifications".
        if (entry.frame != null) return;
        const scheduled = scheduleFrame(processResize);
        if (scheduled !== null) {
          entry.frame = scheduled;
        } else {
          processResize();
        }
      }),
    };
    slashObservers.set(card, entry);
    entry.observer.observe(card);
  };

  /**
   * Classify every action button in a permission card (including `permission-request-action-*`
   * and any untagged sibling beside `permission-request-deny`) in one read-then-write pass so
   * primary Allow buttons get accent styling and every sibling shares the exact same 28px height.
   */
  const tagPermissionActions = (roots: WebElement[]) => {
    const actionRows = new Set<WebElement>();
    for (const btn of withinRoots(
      roots,
      '[data-testid="permission-request-deny"], [data-testid^="permission-request-action-"]',
    )) {
      if (btn.parentElement) actionRows.add(btn.parentElement);
    }
    for (const perm of withinRoots(roots, '[data-ts-part="permission"]')) {
      const last = perm.lastElementChild;
      if (!last) continue;
      if (Array.from(last.children).some(isActionButtonEl)) {
        actionRows.add(last);
      } else {
        const nestedBtn = last.querySelector('button, [role="button"]');
        if (nestedBtn?.parentElement) actionRows.add(nestedBtn.parentElement);
      }
    }

    for (const row of actionRows) {
      const buttons = Array.from(row.children).filter(isActionButtonEl);
      if (buttons.length === 0) continue;

      const denyBtn =
        buttons.find((b) => b.getAttribute("data-testid") === "permission-request-deny") ?? null;
      const denyLabel = findLeafLabel(denyBtn);
      const denyColor = denyLabel ? getComputedStyle(denyLabel).color : "";

      const decisions = new Map<WebElement, "primary" | "secondary">();
      let hasPrimary = false;

      for (const btn of buttons) {
        const existing = btn.getAttribute("data-ts-part");
        if (existing === "primary") {
          hasPrimary = true;
          continue;
        }
        if (existing === "secondary") continue;

        const tid = btn.getAttribute("data-testid") ?? "";
        if (tid === "permission-request-accept") {
          decisions.set(btn, "primary");
          hasPrimary = true;
          continue;
        }
        if (tid === "permission-request-deny") {
          decisions.set(btn, "secondary");
          continue;
        }

        const ownLabel = findLeafLabel(btn);
        const ownColor = ownLabel ? getComputedStyle(ownLabel).color : "";
        const distinctFromDeny =
          Boolean(denyBtn) && Boolean(ownColor) && Boolean(denyColor) && ownColor !== denyColor;

        if (distinctFromDeny) {
          decisions.set(btn, "primary");
          hasPrimary = true;
        } else {
          decisions.set(btn, "secondary");
        }
      }

      // Fallback: if Paseo rendered Allow and Deny with identical styles (e.g. light theme / single Allow),
      // promote the first positive action button beside Deny so Allow is cleanly highlighted.
      if (!hasPrimary && denyBtn) {
        const nonDeny = buttons.filter(
          (b) => b !== denyBtn && b.getAttribute("data-testid") !== "permission-request-deny",
        );
        const candidate =
          nonDeny.length === 1
            ? nonDeny[0]
            : nonDeny.find((b) => {
                const hint = `${b.getAttribute("data-testid") ?? ""} ${b.textContent ?? ""}`;
                return /allow|accept|approve|confirm|yes|允许|同意|继续|通过/i.test(hint);
              });
        if (candidate && !candidate.hasAttribute("data-ts-part")) {
          decisions.set(candidate, "primary");
        }
      }

      for (const [btn, part] of decisions) {
        setAttrIfDiff(btn, "data-ts-part", part);
      }
    }
  };

  /** Tag locale-independent composer icon buttons & Stop button inside the composer toolbar. */
  const extractThinkingLabel = (chip: WebElement): string => {
    const raw = (chip.getAttribute("aria-label") ?? chip.getAttribute("title") ?? "").trim();
    if (!raw) return "";
    const paren = /[(（]([^)）]+)[)）]\s*$/.exec(raw);
    if (paren?.[1]) return paren[1].trim();
    const colon = /[:：]\s*([^·•(|]+?)(?:\s*[⇧⌘⌃⌥].*)?$/.exec(raw);
    if (colon?.[1]) return colon[1].trim();
    return "";
  };

  const syncThinkingChipLabels = (composer: WebElement) => {
    const chips = composer.querySelectorAll('[data-testid="agent-thinking-selector"]');
    const translateLabel = config.zhUiPatch && config.locale === "zh";
    for (let i = 0; i < chips.length; i += 1) {
      const chip = chips[i];
      if (!chip) continue;
      if (chip.textContent?.trim()) {
        if (chip.hasAttribute("data-ts-thinking-label")) {
          chip.removeAttribute("data-ts-thinking-label");
        }
        continue;
      }
      const rawLabel = extractThinkingLabel(chip);
      const label = rawLabel && translateLabel ? (translateUiString(rawLabel) ?? rawLabel) : rawLabel;
      if (label) {
        setAttrIfDiff(chip, "data-ts-thinking-label", label);
      } else if (chip.hasAttribute("data-ts-thinking-label")) {
        chip.removeAttribute("data-ts-thinking-label");
      }
    }
  };

  const tagComposerControls = (roots: WebElement[]) => {
    const composers = new Set<WebElement>();
    for (const root of roots) {
      const inside = root.closest('[data-ts-part="composer"]');
      if (inside) composers.add(inside);
      else for (const c of withinRoots([root], '[data-ts-part="composer"]')) composers.add(c);
    }
    for (const composer of composers) {
      syncThinkingChipLabels(composer);
      const toolbar = composer.lastElementChild;
      if (!toolbar) continue;
      const buttons = toolbar.querySelectorAll('button, [role="button"]');
      for (let i = 0; i < buttons.length; i += 1) {
        const btn = buttons[i];
        if (!btn || btn.getAttribute("data-ts-part") === "chip") continue;
        if (btn.textContent?.trim()) {
          if (btn.getAttribute("data-ts-part") === "composer-icon") {
            btn.removeAttribute("data-ts-part");
          }
          continue;
        }
        if (isLocaleStopButton(btn)) {
          setAttrIfDiff(btn, "data-ts-part", "stop-agent");
          continue;
        }
        if (btn.getAttribute("data-ts-part") === "stop-agent") {
          btn.removeAttribute("data-ts-part");
        }
        if (!btn.querySelector("svg")) continue;
        if (
          !btn.matches('[data-testid="context-window-meter"], button[aria-label^="Context window"]')
        ) {
          setAttrIfDiff(btn, "data-ts-part", "composer-icon");
        }
      }
    }
  };

  /** Compact 2-line grid & live breathing indicator for the Background Work panel. */
  const tagBackgroundWorkPanel = (panel: WebElement) => {
    const titles = panel.querySelectorAll("div > [dir]:first-child");
    for (let i = 0; i < titles.length; i += 1) {
      const title = titles[i];
      const text = title?.parentElement;
      if (!text || text.closest('button, [role="button"]')) continue;
      const kids = Array.from(text.children);
      if (kids.length < 2) continue;
      const facts = kids.filter((k) => k.textContent?.includes(" · ")).pop();
      setAttrIfDiff(text, "data-ts-part", "bg-text");
      if (text.parentElement) {
        setAttrIfDiff(text.parentElement, "data-ts-part", "bg-row");
        toggleBoolAttr(text.parentElement, "data-ts-live", Boolean(facts?.querySelector("span")));
      }
      if (text.parentElement?.parentElement) {
        setAttrIfDiff(text.parentElement.parentElement, "data-ts-part", "bg-item");
      }
      const factsAt = facts ? kids.indexOf(facts) : -1;
      kids.forEach((kid, at) => {
        const part =
          at === 0
            ? "bg-title"
            : kid === facts
              ? "bg-facts"
              : factsAt === -1
                ? "bg-cmd"
                : at < factsAt
                  ? "bg-cmd"
                  : "bg-error";
        setAttrIfDiff(kid, "data-ts-part", part);
        if (part === "bg-cmd" || part === "bg-title") {
          if (!kid.hasAttribute("title") || kid.hasAttribute(TITLED_ATTR)) {
            setAttrIfDiff(kid, TITLED_ATTR, "");
            setAttrIfDiff(kid, "title", kid.textContent ?? "");
          }
        }
      });
    }
  };

  /** Tag Host Switcher popovers (from sidebar footer or Settings sidebar) regardless of locale/testid drift. */
  const tagHostMenus = (roots: WebElement[]) => {
    const menus = new Set<WebElement>();
    const surfaceMatch =
      '[data-testid="combobox-desktop-container"], [data-menu-surface="true"], [role="menu"], [data-ts-part="menu"], [data-ts-setting-menu]';

    for (const el of withinRoots(
      roots,
      '[data-testid^="sidebar-host-row-"], [data-testid="sidebar-host-add"]',
    )) {
      const container = el.closest(surfaceMatch);
      if (container) menus.add(container);
    }

    // Fallback detection in case Paseo 0.18 omits sidebar-host-* testIDs on a host popover.
    for (const surf of withinRoots(roots, surfaceMatch)) {
      if (
        surf.hasAttribute(TS_PICKER_ATTR) ||
        surf.matches('[data-testid="command-center-panel"], [data-testid="workspace-hover-card"]') ||
        surf.closest(EXTERNAL_PLUGIN_EXCLUDE_SEL) ||
        isPluginPopoverShell(surf)
      ) {
        continue;
      }
      const btns = surf.querySelectorAll('button, [role="button"], [role="menuitem"]');
      for (let i = 0; i < btns.length; i += 1) {
        const txt = btns[i]?.textContent?.trim() ?? "";
        if (/^(?:\+\s*)?(?:Add host|添加主机)$/i.test(txt)) {
          menus.add(surf);
          break;
        }
      }
    }

    for (const menu of menus) {
      const writes: Array<() => void> = [];
      const hostItemEls = new Set<WebElement>();

      writes.push(() => {
        menu.removeAttribute("data-ts-setting-menu");
        setAttrIfDiff(menu, "data-ts-part", "host-menu");
        setAttrIfDiff(menu, TS_SURFACE_ATTR, "");
      });

      const items = menu.querySelectorAll(
        '[data-testid^="sidebar-host-row-"], [data-testid="sidebar-host-add"], button, [role="button"], [role="menuitem"]',
      );
      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        if (!item) continue;
        // Skip inner nested buttons only if ancestor is already a host item
        let nestedInHostItem = Boolean(item.parentElement?.closest("[data-ts-host-item]"));
        if (!nestedInHostItem) {
          for (let anc = item.parentElement; anc && anc !== menu; anc = anc.parentElement) {
            if (hostItemEls.has(anc)) {
              nestedInHostItem = true;
              break;
            }
          }
        }
        if (nestedInHostItem) continue;
        hostItemEls.add(item);
        const txt = item.textContent?.trim() ?? "";
        const isAdd =
          item.matches('[data-testid="sidebar-host-add"]') ||
          /^(?:\+\s*)?(?:Add host|添加主机)$/i.test(txt);
        writes.push(() => setAttrIfDiff(item, "data-ts-host-item", isAdd ? "add" : "row"));

        if (!isAdd) {
          const texts = Array.from(item.querySelectorAll("[dir]"));
          texts.forEach((node, idx) => {
            if (idx === 0) return;
            const t = node.textContent?.trim() ?? "";
            if (!t) return;
            // Right-aligned port/latency/status vs secondary local/remote subtitle
            if (/\d/.test(t) && t.length <= 16) {
              writes.push(() => setAttrIfDiff(node, "data-ts-host-meta", ""));
            } else {
              writes.push(() => setAttrIfDiff(node, "data-ts-host-sub", ""));
            }
          });
        }
      }

      // Read phase: measure dividers BEFORE flushing any DOM attribute writes (zero Layout Thrashing).
      for (const el of Array.from(menu.querySelectorAll("div"))) {
        if (
          el.hasAttribute("data-ts-host-item") ||
          hostItemEls.has(el) ||
          el.closest("[data-ts-host-item]")
        ) {
          continue;
        }
        let insideHostItem = false;
        for (let anc = el.parentElement; anc && anc !== menu; anc = anc.parentElement) {
          if (hostItemEls.has(anc)) {
            insideHostItem = true;
            break;
          }
        }
        if (insideHostItem) continue;
        const cs = getComputedStyle(el);
        const hasLine =
          Number.parseFloat(cs.borderTopWidth) > 0 ||
          Number.parseFloat(cs.borderBottomWidth) > 0 ||
          (!el.firstElementChild && !el.textContent?.trim() && el.getBoundingClientRect().height <= 2);
        if (hasLine) {
          writes.push(() => setAttrIfDiff(el, "data-ts-host-divider", ""));
        }
      }

      for (const write of writes) write();
    }
  };

  /** Refine Paseo DropdownMenu / MenuSurface separators, submenu values & item descriptions. */
  const tagMenuSurfaces = (roots: WebElement[]) => {
    const menus = new Set<WebElement>();
    for (const root of roots) {
      const inside = root.closest('[data-menu-surface="true"]');
      if (inside) menus.add(inside);
      else for (const m of withinRoots([root], '[data-menu-surface="true"]')) menus.add(m);
    }
    const writes: Array<() => void> = [];
    for (const menu of menus) {
      if (isPluginPopoverShell(menu)) {
        writes.push(() => {
          if (menu.hasAttribute(TS_SURFACE_ATTR)) menu.removeAttribute(TS_SURFACE_ATTR);
          if (menu.getAttribute("data-ts-part") === "menu") menu.removeAttribute("data-ts-part");
        });
        continue;
      }
      if (menu.getAttribute("data-ts-part") === "host-menu") continue;
      if (menu.closest(EXTERNAL_PLUGIN_EXCLUDE_SEL)) continue;

      const items = menu.querySelectorAll('[data-menu-item="true"]');
      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        if (!item) continue;
        const kids = Array.from(item.children);
        const last = kids.at(-1);
        if (last && last.querySelector("svg")) {
          const valNodes = last.querySelectorAll("[dir]");
          for (let j = 0; j < valNodes.length; j += 1) {
            const v = valNodes[j];
            if (v && v.textContent?.trim()) {
              writes.push(() => setAttrIfDiff(v, "data-ts-menu-val", ""));
            }
          }
        }
        // Optional description text sits as the 2nd child [dir] inside itemContent (no SVG inside).
        for (const kid of kids) {
          if (kid === last && kid.querySelector("svg")) continue;
          if (kid.querySelector("svg")) continue;
          if (kid.children.length >= 2) {
            const desc = kid.children[1];
            if (desc && desc.hasAttribute("dir") && desc.textContent?.trim()) {
              writes.push(() => setAttrIfDiff(desc, "data-ts-menu-desc", ""));
            }
          }
        }
      }

      // Read phase: soften full-bleed MenuSeparator 1px dividers before flushing writes.
      const divs = menu.querySelectorAll("div");
      for (let i = 0; i < divs.length; i += 1) {
        const el = divs[i];
        if (!el || el.firstElementChild || el.textContent?.trim()) continue;
        if (el.closest('[data-menu-item="true"]')) continue;
        const rect = el.getBoundingClientRect();
        if (rect.height > 0 && rect.height <= 2 && rect.width >= 40) {
          writes.push(() => setAttrIfDiff(el, "data-ts-menu-sep", ""));
        }
      }
    }
    for (const write of writes) write();
  };

  /** Refine Settings left navigation sidebar (`nav[data-testid="settings-sidebar"]`). */
  const tagSettingsSidebar = (roots: WebElement[]) => {
    const sidebars = new Set<WebElement>();
    for (const root of roots) {
      const inside = root.closest(SETTINGS_SIDEBAR_SEL);
      if (inside) sidebars.add(inside);
      else for (const nav of withinRoots([root], SETTINGS_SIDEBAR_SEL)) sidebars.add(nav);
    }
    if (sidebars.size === 0) return;

    // Strict batch read-then-write pass so sidebar navigation tagging never interleaves
    // `getComputedStyle()` with `setAttribute()` inside a loop.
    const writes: Array<() => void> = [];
    for (const nav of sidebars) {
      const headerEls = new Set<WebElement>();
      const isInsideHeader = (el: WebElement): boolean => {
        if (el.closest('[data-ts-set-nav="header"]')) return true;
        for (let anc: WebElement | null = el; anc && anc !== nav; anc = anc.parentElement) {
          if (headerEls.has(anc)) return true;
        }
        return false;
      };

      // Paseo 0.21+ wraps the back button inside TitlebarDragSurface > SidebarHeaderRow > PressRow,
      // where `settings-back-to-workspace` is an `absoluteFill` PressHighlight overlay. Never stamp
      // `data-ts-set-nav="item"` onto it (which would override `position: absolute` to `relative` and
      // collapse the clickable overlay to 0px while its text sibling has `pointer-events: none`).
      const backBtn = nav.querySelector('[data-testid="settings-back-to-workspace"]');
      if (backBtn) {
        if (backBtn.hasAttribute("data-ts-set-nav") || backBtn.hasAttribute("data-ts-set-nav-active")) {
          writes.push(() => {
            if (backBtn.hasAttribute("data-ts-set-nav")) backBtn.removeAttribute("data-ts-set-nav");
            if (backBtn.hasAttribute("data-ts-set-nav-active")) {
              backBtn.removeAttribute("data-ts-set-nav-active");
            }
          });
        }
        let headerEl: WebElement | null = backBtn.parentElement;
        while (headerEl && headerEl !== nav) {
          if (
            headerEl.getAttribute("data-ts-set-nav") === "header" ||
            Number.parseFloat(getComputedStyle(headerEl).borderBottomWidth) > 0
          ) {
            const targetHeader = headerEl;
            headerEls.add(targetHeader);
            writes.push(() => setAttrIfDiff(targetHeader, "data-ts-set-nav", "header"));
            break;
          }
          headerEl = headerEl.parentElement;
        }
      } else {
        // Legacy fallback when no `settings-back-to-workspace` testID is present
        const firstChild = nav.firstElementChild;
        if (firstChild) {
          if (
            firstChild.getAttribute("data-ts-set-nav") === "header" ||
            Number.parseFloat(getComputedStyle(firstChild).borderBottomWidth) > 0
          ) {
            headerEls.add(firstChild);
            writes.push(() => setAttrIfDiff(firstChild, "data-ts-set-nav", "header"));
          } else if (firstChild.firstElementChild) {
            const nested = firstChild.firstElementChild;
            if (
              nested.getAttribute("data-ts-set-nav") === "header" ||
              Number.parseFloat(getComputedStyle(nested).borderBottomWidth) > 0
            ) {
              headerEls.add(nested);
              writes.push(() => setAttrIfDiff(nested, "data-ts-set-nav", "header"));
            }
          }
        }
      }

      // Scope navigation buttons & section labels to the scroll body when present so the top
      // TitlebarDragSurface / back-to-workspace header row is never mutated.
      const navBody = nav.querySelector('[data-testid="settings-sidebar-scroll-body"]') ?? nav;

      // Navigation buttons & host dropdown trigger (read phase)
      const btns = navBody.querySelectorAll('button, [role="button"]');
      for (let i = 0; i < btns.length; i += 1) {
        const btn = btns[i];
        if (!btn) continue;
        if (btn.getAttribute("data-testid") === "settings-back-to-workspace" || isInsideHeader(btn)) {
          continue;
        }
        const existingNavKind = btn.getAttribute("data-ts-set-nav");
        // Skip getComputedStyle for buttons already confirmed as flow-layout nav items.
        if (existingNavKind !== "item" && existingNavKind !== "host-trigger") {
          // Never override `StyleSheet.absoluteFill` PressHighlight overlays (PressRow) with flow layout.
          if (getComputedStyle(btn).position === "absolute") continue;
        }
        const hasChevron =
          existingNavKind === "host-trigger" ||
          Boolean(btn.querySelector('svg path[d="m6 9 6 6 6-6"]'));
        if (hasChevron) {
          writes.push(() => setAttrIfDiff(btn, "data-ts-set-nav", "host-trigger"));
          continue;
        }
        const isActive =
          btn.getAttribute("aria-current") === "page" ||
          btn.getAttribute("aria-selected") === "true" ||
          btn.getAttribute("data-active") === "true";
        writes.push(() => {
          setAttrIfDiff(btn, "data-ts-set-nav", "item");
          toggleBoolAttr(btn, "data-ts-set-nav-active", isActive);
        });
      }

      // Section labels ("此设备", "主机", "This device", "Host", etc.)
      for (const el of Array.from(navBody.querySelectorAll("[dir]"))) {
        if (el.closest('button, [role="button"]') || isInsideHeader(el)) continue;
        const txt = el.textContent?.trim() ?? "";
        if (txt.length > 0 && txt.length <= 28) {
          writes.push(() => setAttrIfDiff(el, "data-ts-set-nav", "section"));
        }
      }
    }

    for (const write of writes) write();
  };

  /** Classify a button inside Settings or Dialogs without clobbering accent, danger, or color swatches. */
  const classifySettingsButton = (
    el: WebElement,
    cs: WebComputedStyle,
    rect: WebRect,
    accentRgb: { r: number; g: number; b: number; a: number } | null,
  ): "primary" | "danger" | "icon-btn" | "control" | null => {
    if (
      el.hasAttribute("data-ts-part") ||
      el.matches(
        '[role="switch"], [role="checkbox"], [role="radio"], [role="tab"], [role="menuitem"], [role="option"]',
      ) ||
      el.closest('[role="tablist"]')
    ) {
      return null;
    }
    if (rect.height < 22 || rect.height > 46) return null;

    const text = el.textContent?.trim() ?? "";
    const hasSvg = Boolean(el.querySelector("svg"));
    if (!text) {
      return hasSvg && rect.width <= 44 ? "icon-btn" : null;
    }

    const bg = parseRgbChannels(cs.backgroundColor);
    const fg = parseRgbChannels(cs.color);
    const radius = Number.parseFloat(cs.borderRadius);
    const hasBorder = Number.parseFloat(cs.borderTopWidth) > 0;

    if (isRedDangerRgb(bg) || isRedDangerRgb(fg)) {
      return "danger";
    }
    if (bg && bg.a > 0.5) {
      if (accentRgb) {
        const dist = Math.hypot(bg.r - accentRgb.r, bg.g - accentRgb.g, bg.b - accentRgb.b);
        if (dist < 42) return "primary";
      }
      if (isChromaticFill(bg)) return "primary";
    }
    if ((hasBorder || (bg && bg.a > 0.08)) && radius >= 4) {
      return "control";
    }
    return null;
  };

  const tagSettingsPane = (roots: WebElement[]) => {
    const scopes = new Set<WebElement>();
    for (const root of roots) {
      if (root.closest(`${SETTINGS_PANE_SEL}, ${DIALOG_SEL}`)) {
        scopes.add(root);
      } else if (root === doc.body || root.firstElementChild) {
        for (const pane of withinRoots([root], `${SETTINGS_PANE_SEL}, ${DIALOG_SEL}`)) {
          scopes.add(pane);
        }
      }
    }

    const pendingTags: Array<[WebElement, string, string]> = [];
    const inputFieldBoxes = new Map<WebElement, "field" | "area">();
    const inputElTargets: WebElement[] = [];
    const dividerCandidates: Array<[WebElement, WebElement]> = [];
    const sectionHeadingTargets: WebElement[] = [];
    const preserveUpdates: Array<[WebElement, boolean]> = [];
    const portalMenusToTag: WebElement[] = [];

    if (scopes.size > 0) {
      for (const root of roots) {
        if (!root.hasAttribute("data-ts-set") && !root.hasAttribute("data-ts-set-input")) {
          checkedSettings.delete(root);
        }
      }
      const accentRgb = parseRgbChannels(
        getComputedStyle(doc.documentElement).getPropertyValue("--colors-accent"),
      );

      const cardsToScan = new Set<WebElement>();
      const pendingCardSet = new Set<WebElement>();
      const visitedScopes = new Set<WebElement>();
      const inspectedDividerDivs = new Set<WebElement>();

      const inspectTextInput = (el: WebElement) => {
        if (checkedSettings.has(el) || el.closest(PRESERVE_SEL)) return;
        const inputCs = getComputedStyle(el);
        if (inputCs.display === "none") return;
        if (el.getBoundingClientRect().height === 0) return;
        checkedSettings.add(el);
        let box: WebElement | null = el;
        let matchedBox: WebElement | null = null;
        for (
          let depth = 0;
          depth <= 3 && box && !box.matches(`${SETTINGS_PANE_SEL}, ${DIALOG_SEL}`);
          depth += 1, box = box.parentElement
        ) {
          const bcs = box === el ? inputCs : getComputedStyle(box);
          if (Number.parseFloat(bcs.borderTopWidth) > 0 || bcs.backgroundColor !== CLEAR_BG) {
            matchedBox = box;
            break;
          }
        }
        if (
          matchedBox &&
          !matchedBox.matches(`${SETTINGS_PANE_SEL}, ${DIALOG_SEL}`) &&
          !matchedBox.hasAttribute("data-ts-part") &&
          !matchedBox.closest(PRESERVE_SEL)
        ) {
          inputFieldBoxes.set(
            matchedBox,
            el.tagName?.toUpperCase() === "TEXTAREA" ? "area" : "field",
          );
        }
        inputElTargets.push(el);
      };

      // Single-pass top-down walk inside Settings pane: prunes preserve & SVG subtrees at O(1)
      // and evaluates inputs, buttons, page titles, cards, and card dividers in ONE read phase
      // before any DOM attribute write occurs.
      const walkSettingsElement = (
        el: WebElement,
        inButton: boolean,
        currentCard: WebElement | null,
      ) => {
        if (visitedScopes.has(el)) return;
        visitedScopes.add(el);

        const tag = el.tagName?.toUpperCase() ?? "";
        if (SETTINGS_SKIP_SUBTREE_TAGS.has(tag)) return;
        const elTestId = el.getAttribute("data-testid");
        if (
          elTestId === "theme-studio-preserve" ||
          elTestId === "plugin-sidebar-view" ||
          el.hasAttribute("data-ts-ignore") ||
          el.hasAttribute("data-ptb-root") ||
          el.getAttribute("data-cindy-sidebar") === "1" ||
          el.previousElementSibling?.getAttribute("data-testid") === "plugin-settings-tabs"
        ) {
          return;
        }

        const isBtn = isActionButtonEl(el);
        const nextInButton = inButton || isBtn;
        let nextCard: WebElement | null =
          el.getAttribute("data-ts-set") === "card" ? el : currentCard;

        if (isTextInputEl(el)) {
          if (!checkedSettings.has(el)) {
            inspectTextInput(el);
          }
          return;
        }

        if (!SETTINGS_SKIP_SELF_TAGS.has(tag) && !checkedSettings.has(el)) {
          const cs = getComputedStyle(el);
          if (cs.display === "none") {
            return;
          }

          if (isBtn) {
            const rect = el.getBoundingClientRect();
            if (rect.height > 0) {
              checkedSettings.add(el);
              const kind = classifySettingsButton(el, cs, rect, accentRgb);
              if (kind) pendingTags.push([el, "data-ts-set", kind]);
            }
          } else {
            let classifiedAsTitle = false;
            if (el.hasAttribute("dir") && !nextInButton && !nextCard) {
              checkedSettings.add(el);
              const fs = Number.parseFloat(cs.fontSize);
              const txt = el.textContent?.trim() ?? "";
              if (fs >= 20 && txt.length > 0 && txt.length <= 48) {
                pendingTags.push([el, "data-ts-set", "page-title"]);
                classifiedAsTitle = true;
              }
            }

            if (!classifiedAsTitle) {
              const borderTop = Number.parseFloat(cs.borderTopWidth);
              const borderBottom = Number.parseFloat(cs.borderBottomWidth);

              // Reuse the already-computed `cs` for card interior dividers in the same read phase!
              if (currentCard && !nextInButton && tag === "DIV") {
                inspectedDividerDivs.add(el);
                if (!el.hasAttribute("data-ts-set-divider") && (borderBottom > 0 || borderTop > 0)) {
                  dividerCandidates.push([el, currentCard]);
                }
              }

              const radius = Number.parseFloat(cs.borderRadius);
              const hasBorder = borderTop > 0;
              if (!radius || (!hasBorder && cs.backgroundColor === CLEAR_BG)) {
                checkedSettings.add(el);
              } else {
                const height = el.getBoundingClientRect().height;
                if (height > 0) {
                  checkedSettings.add(el);
                  const isPill = radius >= 999;
                  const role = el.getAttribute("role");
                  const firstChildTestId = el.firstElementChild?.getAttribute("data-testid") ?? "";
                  const isMcpCopyBlock =
                    (elTestId !== null && MCP_COPY_BLOCK_TESTIDS.has(elTestId)) ||
                    MCP_COPY_BLOCK_TESTIDS.has(firstChildTestId);
                  if (
                    !isPill &&
                    !isMcpCopyBlock &&
                    role !== "dialog" &&
                    role !== "tablist" &&
                    role !== "switch" &&
                    !el.hasAttribute("data-ts-part") &&
                    (role === "alert" || (hasBorder && radius >= 6 && height >= 40))
                  ) {
                    pendingTags.push([el, "data-ts-set", "card"]);
                    pendingCardSet.add(el);
                    cardsToScan.add(el);
                    nextCard = el;
                  }
                }
              }
            }
          }
        }

        const kids = el.children;
        for (let i = 0; i < kids.length; i += 1) {
          const child = kids[i];
          if (child) walkSettingsElement(child, nextInButton, nextCard);
        }
      };

      for (const scope of scopes) {
        if (scope.closest(PRESERVE_SEL)) continue;
        const inSettingsPane = Boolean(scope.closest(SETTINGS_PANE_SEL));
        if (!inSettingsPane) {
          // Inside modals/dialogs, only style text inputs/textareas; leave modal cards & CTAs natural.
          if (isTextInputEl(scope)) {
            inspectTextInput(scope);
          } else if (scope.firstElementChild) {
            const inputs = scope.querySelectorAll(TEXT_INPUT_SEL);
            for (let i = 0; i < inputs.length; i += 1) {
              const inp = inputs[i];
              if (inp) inspectTextInput(inp);
            }
          }
          continue;
        }

        const parentCard = scope.parentElement?.closest('[data-ts-set="card"]') ?? null;
        if (parentCard) cardsToScan.add(parentCard);
        else if (scope.getAttribute("data-ts-set") === "card") cardsToScan.add(scope);
        const startInButton = Boolean(scope.parentElement?.closest('button, [role="button"]'));
        walkSettingsElement(scope, startInButton, parentCard);
      }

      // Still inside the pure read phase (zero DOM writes so far): inspect section headings above cards
      // and any previously-checked divs inside newly-promoted cards that still need divider tagging.
      for (const card of cardsToScan) {
        if (inputFieldBoxes.has(card)) continue;
        if (pendingCardSet.has(card)) {
          const cardDivs = card.querySelectorAll("div");
          for (let i = 0; i < cardDivs.length; i += 1) {
            const child = cardDivs[i];
            if (
              !child ||
              inspectedDividerDivs.has(child) ||
              child.hasAttribute("data-ts-set-divider") ||
              child.closest(PRESERVE_SEL) ||
              child.closest('button, [role="button"]')
            ) {
              continue;
            }
            const cs = getComputedStyle(child);
            if (
              Number.parseFloat(cs.borderBottomWidth) > 0 ||
              Number.parseFloat(cs.borderTopWidth) > 0
            ) {
              dividerCandidates.push([child, card]);
            }
          }
        }
        const prev = card.previousElementSibling ?? card.parentElement?.previousElementSibling ?? null;
        if (
          prev &&
          !prev.matches('button, [role="button"], [data-ts-set="card"]') &&
          !(pendingCardSet.has(prev) && !inputFieldBoxes.has(prev))
        ) {
          const candidates = prev.hasAttribute("dir")
            ? [prev]
            : Array.from(prev.querySelectorAll("[dir]"));
          const heading = candidates.find(
            (node) => !node.closest('button, [role="button"]') && Boolean(node.textContent?.trim()),
          );
          const txt = heading?.textContent?.trim() ?? "";
          if (heading && txt.length > 0 && txt.length <= 48 && !heading.hasAttribute("data-ts-set")) {
            const fs = Number.parseFloat(getComputedStyle(heading).fontSize);
            if (fs >= 10 && fs <= 15.5) {
              sectionHeadingTargets.push(heading);
            }
          }
        }
      }

      const checkedContainers = new Set<WebElement>();
      for (const scope of scopes) {
        const container = scope.closest(`${SETTINGS_PANE_SEL}, [data-ts-part="dialog"]`);
        if (!container || checkedContainers.has(container)) continue;
        checkedContainers.add(container);
        preserveUpdates.push([container, Boolean(container.querySelector(PRESERVE_SEL))]);
      }
    }

    // Tag portaled dropdown overlays opened from Settings or Dialogs (read phase BEFORE any writes).
    const portalRoots = roots.filter(isFloatingOverlayOrPortalRoot);
    if (portalRoots.length > 0 && doc.querySelector(`${SETTINGS_PANE_SEL}, ${DIALOG_SEL}`)) {
      const appShellAncestors = new Set<WebElement>();
      const markAncestors = (el: WebElement | null) => {
        for (let cur = el; cur && cur !== doc.body; cur = cur.parentElement) {
          if (appShellAncestors.has(cur)) break;
          appShellAncestors.add(cur);
        }
      };
      markAncestors(doc.querySelector('[data-testid="wide-shell"]'));
      markAncestors(doc.querySelector(SETTINGS_PANE_SEL));
      markAncestors(doc.querySelector("[data-history-row-id]"));

      const portalCandidates = new Set<WebElement>();
      const addShallowPortalNodes = (node: WebElement, maxDepth: number) => {
        if (
          appShellAncestors.has(node) ||
          node.matches(SETTINGS_PORTAL_EXCLUDE_SEL) ||
          node.matches('[data-testid="wide-shell"]')
        ) {
          return;
        }
        portalCandidates.add(node);
        if (maxDepth <= 0) return;
        for (let i = 0; i < node.children.length; i += 1) {
          const child = node.children[i];
          if (child) addShallowPortalNodes(child, maxDepth - 1);
        }
      };

      for (const root of portalRoots) {
        if (root === doc.body) {
          for (let i = 0; i < doc.body.children.length; i += 1) {
            const child = doc.body.children[i];
            if (!child) continue;
            if (child.matches("#root")) {
              for (let j = 0; j < child.children.length; j += 1) {
                const rc = child.children[j];
                if (rc) addShallowPortalNodes(rc, 3);
              }
            } else {
              addShallowPortalNodes(child, 3);
            }
          }
          continue;
        }
        if (
          root.closest(
            `${SETTINGS_PANE_SEL}, ${SETTINGS_SIDEBAR_SEL}, [data-history-row-id], ${STREAM_PROSE_SEL}`,
          ) ||
          root.closest(SETTINGS_PORTAL_EXCLUDE_SEL)
        ) {
          continue;
        }
        for (let p = root.parentElement; p && p !== doc.body && !p.matches("#root"); p = p.parentElement) {
          if (!appShellAncestors.has(p) && !p.matches(SETTINGS_PORTAL_EXCLUDE_SEL)) {
            portalCandidates.add(p);
          }
        }
        addShallowPortalNodes(root, 4);
      }

      for (const el of portalCandidates) {
        if (
          el.hasAttribute("data-ts-setting-menu") ||
          el.hasAttribute(TS_PICKER_ATTR) ||
          el.matches(SETTINGS_PORTAL_EXCLUDE_SEL) ||
          isActionButtonEl(el) ||
          el.closest(SETTINGS_PORTAL_EXCLUDE_SEL)
        ) {
          continue;
        }
        const cs = getComputedStyle(el);
        if (cs.position !== "absolute" && cs.position !== "fixed") continue;
        if (
          Number.parseFloat(cs.borderTopWidth) < 1 ||
          Number.parseFloat(cs.borderRadius) < 8 ||
          cs.backgroundColor === CLEAR_BG
        ) {
          continue;
        }
        const rect = el.getBoundingClientRect();
        if (rect.width < 100 || rect.height < 24 || rect.width > 520) continue;
        if (
          el.querySelectorAll("button, [role=button], [role=option], [role=menuitem]").length < 1 &&
          el.querySelectorAll("*").length < 4
        ) {
          continue;
        }
        portalMenusToTag.push(el);
      }
    }

    // Single batched write phase: apply input field/area tags FIRST so tall input/textarea wrappers
    // always win over card classification, with zero read-after-write forced reflows.
    for (const [box, fieldKind] of inputFieldBoxes) {
      if (!box.hasAttribute("data-ts-set")) box.setAttribute("data-ts-set", fieldKind);
    }
    for (const inputEl of inputElTargets) {
      if (!inputEl.hasAttribute("data-ts-set-input")) inputEl.setAttribute("data-ts-set-input", "");
    }
    for (const [el, attr, val] of pendingTags) {
      if (!el.hasAttribute(attr)) el.setAttribute(attr, val);
    }
    for (const [child, ownerCard] of dividerCandidates) {
      if (!inputFieldBoxes.has(ownerCard)) {
        setAttrIfDiff(child, "data-ts-set-divider", "");
      }
    }
    for (const heading of sectionHeadingTargets) {
      setAttrIfDiff(heading, "data-ts-set", "section-title");
    }
    for (const [container, hasPreserve] of preserveUpdates) {
      if (hasPreserve) {
        setAttrIfDiff(container, "data-ts-has-preserve", "1");
      } else if (container.hasAttribute("data-ts-has-preserve")) {
        container.removeAttribute("data-ts-has-preserve");
      }
    }
    for (const el of portalMenusToTag) {
      if (!el.hasAttribute("data-ts-part")) el.setAttribute("data-ts-part", "menu");
      el.setAttribute("data-ts-setting-menu", "");
      el.setAttribute(TS_SURFACE_ATTR, "");
    }
  };

  const tagPillChevron = (styledBox: WebElement) => {
    const explicit = styledBox.querySelector('[data-testid="plugin-button-chevron"]');
    if (explicit) {
      setAttrIfDiff(explicit, "data-ts-pill-chev", "");
      return;
    }
    const svgs = Array.from(styledBox.querySelectorAll("svg"));
    const trailingSvg = svgs[svgs.length - 1];
    if (trailingSvg && trailingSvg.querySelector(PILL_CHEVRON_SEL)) {
      let chevTarget: WebElement = trailingSvg;
      while (
        chevTarget.parentElement &&
        chevTarget.parentElement !== styledBox &&
        !chevTarget.parentElement.textContent?.trim() &&
        chevTarget.parentElement.children.length === 1 &&
        chevTarget.parentElement.querySelectorAll("svg").length === 1
      ) {
        chevTarget = chevTarget.parentElement;
      }
      setAttrIfDiff(chevTarget, "data-ts-pill-chev", "");
    }
  };

  /**
   * Tag Paseo host-rendered Plugin Composer Pills (registered via `addComposerPill`)
   * sitting inside or directly above `message-input-root`, plus their trailing chevron
   * so `hideChipChevrons` can optionally hide repetitive `^` indicators.
   */
  const tagComposerPills = (roots: WebElement[]) => {
    const scopes = new Set<WebElement>();
    const addSiblingDockScopes = (inputRoot: WebElement) => {
      scopes.add(inputRoot);
      const parent = inputRoot.parentElement;
      if (!parent) return;
      for (let i = 0; i < parent.children.length; i += 1) {
        const sib = parent.children[i];
        if (!sib || sib === inputRoot) continue;
        if (
          sib.matches('[data-history-row-id], [data-testid*="timeline"]') ||
          sib.querySelector("[data-history-row-id]")
        ) {
          continue;
        }
        const h = sib.getBoundingClientRect().height;
        if (h > 0 && h <= 180) scopes.add(sib);
      }
      const prevDock = parent.previousElementSibling;
      if (
        prevDock &&
        !prevDock.matches('[data-history-row-id], [data-testid*="timeline"]') &&
        !prevDock.querySelector("[data-history-row-id]")
      ) {
        const h = prevDock.getBoundingClientRect().height;
        if (h > 0 && h <= 96) scopes.add(prevDock);
      }
    };

    for (const root of roots) {
      const existingPill = root.closest('[data-ts-part="composer-pill"]');
      if (existingPill) {
        if (!existingPill.querySelector("[data-ts-pill-chev]")) {
          tagPillChevron(existingPill);
        }
        continue;
      }
      if (
        root.closest(
          `[data-ts-part="composer"], [${TS_WIN_ATTR}="left"], ${EXPLORER_SEL}, ${SETTINGS_PANE_SEL}, ${SETTINGS_SIDEBAR_SEL}`,
        ) ||
        (root !== doc.body && isFloatingOverlayOrPortalRoot(root))
      ) {
        continue;
      }
      const insideTrack = root.closest('[data-testid="composer-track-scroll"]');
      if (insideTrack) {
        scopes.add(insideTrack);
        continue;
      }
      const nestedTracks = withinRoots([root], '[data-testid="composer-track-scroll"]');
      if (nestedTracks.length > 0) {
        for (const tr of nestedTracks) scopes.add(tr);
      }
      const insideInput = root.closest('[data-testid="message-input-root"]');
      if (insideInput) {
        addSiblingDockScopes(insideInput);
        continue;
      }
      const nestedInputs = withinRoots([root], '[data-testid="message-input-root"]');
      if (nestedInputs.length > 0) {
        for (const ir of nestedInputs) addSiblingDockScopes(ir);
        continue;
      }
      if (nestedTracks.length > 0) continue;
      if (root.closest("[data-history-row-id]")) continue;
      let anc: WebElement | null = root;
      for (let depth = 0; depth < 3 && anc; depth += 1, anc = anc.parentElement) {
        if (
          anc.querySelector(':scope > [data-testid="message-input-root"]') ||
          anc.nextElementSibling?.matches('[data-testid="message-input-root"]') ||
          anc.nextElementSibling?.querySelector(':scope > [data-testid="message-input-root"]')
        ) {
          scopes.add(root);
          break;
        }
      }
    }

    if (scopes.size === 0) return;

    const candidates = new Set<WebElement>();
    for (const scope of scopes) {
      if (scope.matches('button, [role="button"], [data-ts-part="composer-pill"]')) {
        candidates.add(scope);
      }
      const btns = scope.querySelectorAll('button, [role="button"]');
      for (let i = 0; i < btns.length; i += 1) {
        const btn = btns[i];
        if (btn) candidates.add(btn);
      }
    }

    const pillsToTag: WebElement[] = [];
    const chevronsToTag: WebElement[] = [];

    for (const btn of candidates) {
      if (checkedNonPillButtons.has(btn)) continue;
      if (btn.closest(PILL_EXCLUDE_ANCESTOR_SEL) || btn.matches(PILL_BUILTIN_SEL)) continue;
      const alreadyPill =
        btn.getAttribute("data-ts-part") === "composer-pill"
          ? btn
          : btn.children.length === 1 &&
              btn.firstElementChild?.getAttribute("data-ts-part") === "composer-pill"
            ? btn.firstElementChild
            : null;
      if (alreadyPill) {
        if (!alreadyPill.querySelector("[data-ts-pill-chev]")) {
          chevronsToTag.push(alreadyPill);
        }
        continue;
      }

      const text = btn.textContent?.trim() ?? "";
      if (!text) continue;

      const btnCs = getComputedStyle(btn);
      const styledBox =
        Number.parseFloat(btnCs.borderTopWidth) >= 1
          ? btn
          : btn.children.length === 1
            ? btn.firstElementChild
            : null;
      if (!styledBox || styledBox.hasAttribute("data-ts-part")) continue;

      const cs = styledBox === btn ? btnCs : getComputedStyle(styledBox);
      const borderW = Number.parseFloat(cs.borderTopWidth);
      const radius = Number.parseFloat(cs.borderRadius);
      const rect = styledBox.getBoundingClientRect();
      const isStadium = radius >= 999 || (rect.height > 0 && radius >= rect.height / 2 - 2);
      if (
        borderW < 1 ||
        !isStadium ||
        rect.height < 22 ||
        rect.height > 44 ||
        rect.width < 32 ||
        rect.width > 380
      ) {
        if (rect.height > 0) checkedNonPillButtons.add(btn);
        continue;
      }
      pillsToTag.push(styledBox);
    }

    // Write phase: batch attribute mutations after all pill layout reads complete.
    for (const styledBox of pillsToTag) {
      setAttrIfDiff(styledBox, "data-ts-part", "composer-pill");
      tagPillChevron(styledBox);
    }
    for (const alreadyPill of chevronsToTag) {
      tagPillChevron(alreadyPill);
    }
  };

  /**
   * Tag ONLY the outermost floating shell of Paseo plugin popovers (`addComposerPill`
   * with `behavior: { kind: "popover" }`) with `data-ts-part="plugin-popover"`.
   * Deliberately never applies `data-ts-surface` so plugin-owned inner JSX stays untouched.
   */
  const tagPluginPopovers = (roots: WebElement[]) => {
    const recentPillClick = Date.now() - clickedPillAt < 1800;
    const candidates = new Set<WebElement>();

    if (recentPillClick) {
      const appShellAncestors = new Set<WebElement>();
      const markAncestors = (el: WebElement | null) => {
        for (let cur = el; cur && cur !== doc.body; cur = cur.parentElement) {
          if (appShellAncestors.has(cur)) break;
          appShellAncestors.add(cur);
        }
      };
      markAncestors(doc.querySelector('[data-testid="wide-shell"]'));
      markAncestors(doc.querySelector(SETTINGS_PANE_SEL));

      const addShallowPopoverNodes = (node: WebElement, maxDepth: number) => {
        if (
          appShellAncestors.has(node) ||
          node.matches(PLUGIN_POPOVER_EXCLUDE_SEL) ||
          node.matches('[data-testid="wide-shell"]')
        ) {
          return;
        }
        candidates.add(node);
        if (maxDepth <= 0) return;
        for (let i = 0; i < node.children.length; i += 1) {
          const child = node.children[i];
          if (child) addShallowPopoverNodes(child, maxDepth - 1);
        }
      };

      for (const root of roots) {
        if (root === doc.body) {
          for (const el of withinRoots([root], PLUGIN_POPOVER_CANDIDATE_SEL)) {
            if (!el.closest(PLUGIN_POPOVER_EXCLUDE_SEL)) candidates.add(el);
          }
          continue;
        }
        if (root.closest(PLUGIN_POPOVER_EXCLUDE_SEL)) continue;
        // Collect ancestors outermost-first so outer shells are tagged before inner cards.
        const ancestors: WebElement[] = [];
        for (
          let p = root.parentElement;
          p && p !== doc.body && !p.matches("#root");
          p = p.parentElement
        ) {
          if (!appShellAncestors.has(p) && !p.matches(PLUGIN_POPOVER_EXCLUDE_SEL)) ancestors.push(p);
        }
        for (let i = ancestors.length - 1; i >= 0; i -= 1) {
          candidates.add(ancestors[i]!);
        }
        addShallowPopoverNodes(root, 3);
      }
    } else {
      for (const el of withinRoots(roots, PLUGIN_POPOVER_CANDIDATE_SEL)) {
        if (!el.closest(PLUGIN_POPOVER_EXCLUDE_SEL)) candidates.add(el);
      }
    }

    if (candidates.size === 0) return;

    // Pure read phase: inspect layout metrics first, then batch attribute writes in a separate loop.
    const shellsToTag: WebElement[] = [];
    const matchedShells = new Set<WebElement>();
    const hasMatchedAncestor = (node: WebElement): boolean => {
      for (let cur = node.parentElement; cur && cur !== doc.body; cur = cur.parentElement) {
        if (matchedShells.has(cur)) return true;
      }
      return false;
    };

    for (const el of candidates) {
      if (
        el.matches(PLUGIN_POPOVER_EXCLUDE_SEL) ||
        el.closest(PLUGIN_POPOVER_EXCLUDE_SEL) ||
        el.closest('[data-ts-part="plugin-popover"]') ||
        hasMatchedAncestor(el)
      ) {
        continue;
      }
      const isComposerPillSurface = el.matches(
        '[data-menu-surface="true"][data-testid^="plugin-composer-pill-"]',
      );
      const cs = getComputedStyle(el);
      if (!isComposerPillSurface && cs.position !== "fixed" && cs.position !== "absolute") continue;
      if (
        el.querySelector(
          '[data-testid="message-input-root"], [data-testid="settings-detail-pane"], [role="dialog"], [data-testid="combobox-desktop-container"], [data-cindy-model-popover="1"]',
        )
      ) {
        continue;
      }

      const shellCandidates: Array<WebElement | null | undefined> = [
        el,
        ...Array.from(el.children).slice(0, 3),
        el.firstElementChild?.firstElementChild,
      ];
      for (const shell of shellCandidates) {
        if (
          !shell ||
          isActionButtonEl(shell) ||
          shell.matches(PLUGIN_POPOVER_EXCLUDE_SEL) ||
          shell.hasAttribute(TS_SURFACE_ATTR) ||
          shell.hasAttribute(TS_PICKER_ATTR)
        ) {
          continue;
        }
        if (shell.getAttribute("data-ts-part") === "plugin-popover" || matchedShells.has(shell)) {
          break;
        }
        if (shell.hasAttribute("data-ts-part")) continue;
        if (
          shell.querySelector(
            '[data-ts-part="composer-pill"], [data-ts-part="plugin-popover"], [data-cindy-model-popover="1"]',
          )
        ) {
          continue;
        }

        const scs = shell === el ? cs : getComputedStyle(shell);
        if (
          Number.parseFloat(scs.borderTopWidth) < 1 ||
          Number.parseFloat(scs.borderRadius) < 8 ||
          scs.backgroundColor === CLEAR_BG
        ) {
          continue;
        }
        const rect = shell.getBoundingClientRect();
        if (rect.width < 150 || rect.width > 680 || rect.height < 56 || rect.height > 760) {
          continue;
        }
        matchedShells.add(shell);
        shellsToTag.push(shell);
        break;
      }
    }

    // Batched write phase: zero read-after-write layout thrashing.
    for (const shell of shellsToTag) {
      setAttrIfDiff(shell, "data-ts-part", "plugin-popover");
    }
  };

  const isRouteGateHeader = (header: WebElement): boolean => {
    if (!header.closest(DECK_SEL)) return false;
    const parent = header.parentElement;
    if (!parent || parent.previousElementSibling || parent.nextElementSibling) return false;
    if (header.querySelector('[data-testid="workspace-header-title"]')) return false;
    if (parent.querySelector('[data-testid="workspace-tabs-row"]')) return false;
    const body = header.nextElementSibling;
    if (!body) return false;
    if (
      body.querySelector(
        '[data-testid="message-input-root"], [data-history-row-id], [data-testid^="workspace-pane-"]',
      )
    ) {
      return false;
    }
    return true;
  };

  const tagRouteGates = (roots: WebElement[], styleButtons: boolean) => {
    const headers = new Set<WebElement>();
    for (const root of roots) {
      if (root === doc.body || root.matches(DECK_SEL)) {
        if (root !== doc.body) liveWorkspaceDecks.delete(root);
        for (const h of withinRoots([root], '[data-testid="composer-dock-header"]')) {
          headers.add(h);
        }
        continue;
      }
      if (root.getAttribute("data-testid") === "composer-dock-header") {
        const deck = root.closest(DECK_SEL);
        if (deck) liveWorkspaceDecks.delete(deck);
        headers.add(root);
        continue;
      }
      const insideGate = root.closest('[data-ts-part="route-gate"]');
      if (insideGate) {
        const prev = insideGate.previousElementSibling;
        if (prev?.getAttribute("data-testid") === "composer-dock-header") {
          headers.add(prev);
        }
        continue;
      }
      const enclosingDeck = root.closest(DECK_SEL);
      if (enclosingDeck) {
        if (!liveWorkspaceDecks.has(enclosingDeck)) {
          for (const h of withinRoots([enclosingDeck], '[data-testid="composer-dock-header"]')) {
            headers.add(h);
          }
        } else if (
          root.parentElement === enclosingDeck ||
          root.parentElement?.parentElement === enclosingDeck
        ) {
          // Structural top-level swap inside a previously live workspace deck (e.g. live -> archived/offline gate).
          liveWorkspaceDecks.delete(enclosingDeck);
          for (const h of withinRoots([root], '[data-testid="composer-dock-header"]')) {
            headers.add(h);
          }
        }
        continue;
      }
      if (root.firstElementChild && !isFloatingOverlayOrPortalRoot(root)) {
        for (const h of withinRoots([root], '[data-testid="composer-dock-header"]')) {
          headers.add(h);
        }
      }
    }

    for (const header of headers) {
      if (!isRouteGateHeader(header)) {
        const deck = header.closest(DECK_SEL);
        if (deck) liveWorkspaceDecks.add(deck);
        continue;
      }
      const body = header.nextElementSibling;
      if (!body) continue;
      setAttrIfDiff(body, "data-ts-part", "route-gate");

      let taggedTitle = Boolean(body.querySelector('[data-ts-part="route-gate-title"]'));
      const textNodes = body.querySelectorAll("[dir]");
      for (let i = 0; i < textNodes.length; i += 1) {
        const node = textNodes[i];
        if (
          !node ||
          node.hasAttribute("data-ts-part") ||
          node.closest('button, [role="button"]') ||
          node.matches('[data-testid="workspace-recovery-error"]') ||
          !node.textContent?.trim()
        ) {
          continue;
        }
        if (!taggedTitle) {
          setAttrIfDiff(node, "data-ts-part", "route-gate-title");
          taggedTitle = true;
        } else {
          const textColor = parseRgbChannels(getComputedStyle(node).color);
          if (!isRedDangerRgb(textColor)) {
            setAttrIfDiff(node, "data-ts-part", "route-gate-desc");
          }
        }
      }

      if (!styleButtons) continue;
      const btns = body.querySelectorAll('button, [role="button"]');
      for (let i = 0; i < btns.length; i += 1) {
        const btn = btns[i];
        if (!btn || btn.hasAttribute("data-ts-part")) continue;
        const bg = parseRgbChannels(getComputedStyle(btn).backgroundColor);
        const isPrimary = Boolean(bg && bg.a > 0.5);
        setAttrIfDiff(btn, "data-ts-part", isPrimary ? "gate-primary" : "gate-secondary");
      }
    }
  };

  const syncExpandedDisclosureTarget = (el: WebElement) => {
    if (el.isConnected === false) return;
    const tid = el.getAttribute("data-testid");
    if (tid === "tool-call-group" || tid === "tool-call-badge") {
      const first = el.firstElementChild;
      const expanded = first?.tagName === "DIV" && first.nextElementSibling?.tagName === "DIV";
      toggleBoolAttr(el, TS_EXPANDED_ATTR, expanded);
    } else if (tid === "turn-summary") {
      const expanded = el.nextElementSibling?.tagName === "DIV";
      toggleBoolAttr(el, TS_EXPANDED_ATTR, expanded);
    }
  };

  const syncExpandedDisclosures = (roots: WebElement[]) => {
    if (!config.uiSurfaceSkin) return;
    for (const root of roots) {
      if (root.isConnected === false) continue;
      const parent = root.parentElement;
      const parentTid = parent?.getAttribute("data-testid");
      if (parent && (parentTid === "tool-call-group" || parentTid === "tool-call-badge")) {
        syncExpandedDisclosureTarget(parent);
      } else if (
        root.tagName === "DIV" &&
        root.previousElementSibling?.getAttribute("data-testid") === "turn-summary"
      ) {
        syncExpandedDisclosureTarget(root.previousElementSibling);
      }
    }
    for (const el of withinRoots(roots, DISCLOSURE_SEL)) {
      syncExpandedDisclosureTarget(el);
    }
  };

  let lastCindySidebarForFooter: boolean | null = null;

  const tagSidebarUtilityWrappers = (roots: WebElement[]) => {
    if (config.hideSchedulesNav) {
      for (const sched of withinRoots(roots, '[data-testid="sidebar-schedules"]')) {
        if (
          sched.closest(
            '[data-testid="sidebar-footer-overflow-menu"], [data-menu-surface="true"], [role="menu"]',
          )
        ) {
          continue;
        }
        let wrap = sched.parentElement;
        while (
          wrap &&
          wrap.children.length === 1 &&
          wrap.getAttribute(TS_WIN_ATTR) !== "nav" &&
          wrap.getAttribute(TS_WIN_ATTR) !== "left" &&
          wrap.getAttribute("data-testid") !== "sidebar-footer-bottom-line" &&
          wrap.getAttribute("data-testid") !== "sidebar-footer" &&
          !wrap.querySelector(
            '[data-testid="sidebar-global-new-workspace"], [data-testid="sidebar-search"], [data-testid="sidebar-add-project"], [data-testid="sidebar-archived"], [data-testid="sidebar-settings"]',
          )
        ) {
          setAttrIfDiff(wrap, TS_SCHEDULES_WRAP_ATTR, "");
          wrap = wrap.parentElement;
        }
      }
    }

    if (config.minimalSidebarFooter) {
      const hasCindySidebar = Boolean(doc.querySelector('[data-cindy-sidebar="1"]'));
      if (hasCindySidebar) {
        setAttrIfDiff(doc.documentElement, TS_CINDY_SIDEBAR_ATTR, "1");
      } else if (doc.documentElement.hasAttribute(TS_CINDY_SIDEBAR_ATTR)) {
        doc.documentElement.removeAttribute(TS_CINDY_SIDEBAR_ATTR);
      }
      const cindyChanged = lastCindySidebarForFooter !== hasCindySidebar;
      lastCindySidebarForFooter = hasCindySidebar;

      const lines = new Set<WebElement>(
        withinRoots(roots, '[data-testid="sidebar-footer-bottom-line"]'),
      );
      for (const root of roots) {
        const inside = root.closest('[data-testid="sidebar-footer-bottom-line"]');
        if (inside) lines.add(inside);
        if (
          cindyChanged ||
          root.matches('[data-cindy-sidebar="1"], [data-testid="plugin-sidebar-view"]') ||
          Boolean(root.closest('[data-cindy-sidebar="1"], [data-testid="plugin-sidebar-view"]'))
        ) {
          const footerLine = doc.querySelector('[data-testid="sidebar-footer-bottom-line"]');
          if (footerLine) lines.add(footerLine);
        }
      }
      for (const line of lines) {
        // When Cindy sidebar is active, its inline Archived section replaces the bottom-left
        // `sidebar-archived` shortcut (matching the polishMinimalFooterHint copy; Command Center
        // remains accessible via Cmd/Ctrl+K). When Cindy is off, keep `sidebar-archived` visible.
        // Hide the `...` overflow trigger only when every kept action is already shown inline.
        const hasInlineAddProject = Boolean(line.querySelector('[data-testid="sidebar-add-project"]'));
        const hasInlineSettings = Boolean(line.querySelector('[data-testid="sidebar-settings"]'));
        const hasInlineSchedules = Boolean(line.querySelector('[data-testid="sidebar-schedules"]'));
        const hasInlineArchived = Boolean(line.querySelector(SIDEBAR_FOOTER_ARCHIVED_SEL));
        const allNeededInline =
          hasInlineAddProject &&
          hasInlineSettings &&
          (config.hideSchedulesNav || hasInlineSchedules) &&
          (hasCindySidebar || hasInlineArchived);

        for (let i = 0; i < line.children.length; i += 1) {
          const child = line.children[i];
          if (!child) continue;
          const isArchivedBtn =
            child.matches(SIDEBAR_FOOTER_ARCHIVED_SEL) ||
            Boolean(child.querySelector(SIDEBAR_FOOTER_ARCHIVED_SEL));
          const isOverflowBtn =
            child.matches(SIDEBAR_FOOTER_OVERFLOW_SEL) ||
            Boolean(child.querySelector(SIDEBAR_FOOTER_OVERFLOW_SEL));
          const hasHidden =
            child.matches(SIDEBAR_FOOTER_HIDDEN_SEL) ||
            Boolean(child.querySelector(SIDEBAR_FOOTER_HIDDEN_SEL)) ||
            (hasCindySidebar && isArchivedBtn) ||
            (allNeededInline && isOverflowBtn);
          const hasKept =
            child.matches(SIDEBAR_FOOTER_KEPT_SEL) ||
            Boolean(child.querySelector(SIDEBAR_FOOTER_KEPT_SEL)) ||
            (!hasCindySidebar && isArchivedBtn);
          toggleBoolAttr(child, TS_FOOTER_EXTRA_ATTR, hasHidden && !hasKept);
        }
      }
    } else {
      lastCindySidebarForFooter = null;
      if (
        doc.documentElement.hasAttribute(TS_CINDY_SIDEBAR_ATTR) &&
        !doc.querySelector('[data-cindy-sidebar="1"]')
      ) {
        doc.documentElement.removeAttribute(TS_CINDY_SIDEBAR_ATTR);
      }
    }
  };

  const HEADER_GIT_FOREIGN_BTN_SEL =
    'button:not([data-testid="changes-primary-cta"]):not([data-testid="changes-primary-cta-caret"]), [role="button"]:not([data-testid="changes-primary-cta"]):not([data-testid="changes-primary-cta-caret"])';

  const tagHeaderGitWrappers = (roots: WebElement[]) => {
    if (!config.hideHeaderGitButton) return;
    for (const cta of withinRoots(roots, '[data-testid="changes-primary-cta"]')) {
      if (cta.closest('[data-testid="workspace-explorer-sidebar"]')) continue;
      const splitButton = cta.parentElement;
      if (
        !splitButton ||
        splitButton.getAttribute(TS_WIN_ATTR) === "header" ||
        splitButton.querySelector(HEADER_GIT_FOREIGN_BTN_SEL)
      ) {
        continue;
      }
      setAttrIfDiff(splitButton, TS_HEADER_GIT_WRAP_ATTR, "");
      const row = splitButton.parentElement;
      if (
        row &&
        row.children.length === 1 &&
        row.getAttribute(TS_WIN_ATTR) !== "header" &&
        row.getAttribute("data-testid") !== "workspace-vertical-actions"
      ) {
        setAttrIfDiff(row, TS_HEADER_GIT_WRAP_ATTR, "");
      }
    }
  };

  const isStrictlyInsideSettings = (roots: WebElement[]): boolean => {
    if (roots.length === 0) return false;
    for (let i = 0; i < roots.length; i += 1) {
      const r = roots[i];
      if (!r || r === doc.body || !r.closest(`${SETTINGS_PANE_SEL}, ${SETTINGS_SIDEBAR_SEL}`)) {
        return false;
      }
    }
    return true;
  };

  const tagSurfaceParts = (roots: WebElement[]) => {
    if (!config.uiSurfaceSkin) return;
    const settingsOnly = isStrictlyInsideSettings(roots);
    if (!settingsOnly) {
      for (const [selector, parentOf, part] of SURFACE_PARTS) {
        for (const el of withinRoots(roots, selector)) {
          const target = parentOf(el);
          if (
            target &&
            !target.closest(EXTERNAL_PLUGIN_EXCLUDE_SEL) &&
            !(part === "menu" && isPluginPopoverShell(target))
          ) {
            setAttrIfDiff(target, "data-ts-part", part);
          }
        }
      }
      for (const el of withinRoots(roots, '[data-ts-part="input-extra"]')) {
        if (!isComposerFocusHintEl(el) || el.closest(EXTERNAL_PLUGIN_EXCLUDE_SEL)) {
          el.removeAttribute("data-ts-part");
        }
      }
    } else {
      for (const el of withinRoots(roots, '[data-menu-surface="true"]')) {
        if (!el.closest(EXTERNAL_PLUGIN_EXCLUDE_SEL) && !isPluginPopoverShell(el)) {
          setAttrIfDiff(el, "data-ts-part", "menu");
        }
      }
      for (const el of withinRoots(roots, DIALOG_SEL)) {
        if (!el.closest(EXTERNAL_PLUGIN_EXCLUDE_SEL)) {
          setAttrIfDiff(el, "data-ts-part", "dialog");
        }
      }
    }
    tagSettingsSidebar(roots);
    if (!settingsOnly) {
      tagPermissionActions(roots);
      tagComposerControls(roots);
      tagComposerPills(roots);
      const popoverRoots = roots.filter(isFloatingOverlayOrPortalRoot);
      if (popoverRoots.length > 0) {
        tagPluginPopovers(popoverRoots);
      }
    }
    tagSettingsPane(roots);
    tagHostMenus(roots);
    tagMenuSurfaces(roots);
    if (!settingsOnly) {
      tagRouteGates(roots, true);
      syncExpandedDisclosures(roots);
    }
    for (const el of withinRoots(roots, '[data-menu-surface="true"]')) {
      if (isPluginPopoverShell(el)) {
        setAttrIfDiff(el, "data-ts-plugin-surface", "1");
      }
    }
    for (const el of withinRoots(roots, SURFACE_SELECTOR)) {
      if (el.closest(EXTERNAL_PLUGIN_EXCLUDE_SEL) || isPluginPopoverShell(el)) continue;
      setAttrIfDiff(el, TS_SURFACE_ATTR, "");
      if (el.matches(POP_SEL) && el.querySelector('[data-testid="model-picker"]')) {
        setAttrIfDiff(el, TS_PICKER_ATTR, "models-native");
      }
    }
    if (!settingsOnly) {
      for (const mp of withinRoots(roots, '[data-testid="model-picker"]')) {
        const pop = mp.closest(POP_SEL);
        if (pop) setAttrIfDiff(pop, TS_PICKER_ATTR, "models-native");
      }
      for (const card of withinRoots(roots, `${SLASH_SEL} > div`)) {
        watchSlashCard(card);
      }
      for (const root of roots) {
        if (root.parentElement?.matches(`${SLASH_SEL} > div`)) {
          tagSlashList(root.parentElement);
        }
      }
      const bgPanels = new Set<WebElement>();
      for (const panel of withinRoots(roots, BG_PANEL_SEL)) bgPanels.add(panel);
      for (const root of roots) {
        const inside = root.closest(BG_PANEL_SEL);
        if (inside) bgPanels.add(inside);
      }
      for (const panel of bgPanels) tagBackgroundWorkPanel(panel);
    }
  };

  // 5. Window Chrome Tagger (floating / flat frame, header, sidebar, Explorer indent guides & status letters).
  const findFloatingRow = (panel: WebElement): WebElement | null => {
    const explorer = panel.closest(DECK_SEL)?.querySelector(EXPLORER_SEL);
    let row = panel.parentElement;
    if (explorer) {
      while (row && !row.querySelector(EXPLORER_SEL)) row = row.parentElement;
    } else {
      while (row && getComputedStyle(row).display === "contents") row = row.parentElement;
    }
    return row;
  };

  const applyRowTag = (panel: WebElement, row: WebElement | null) => {
    const scope = panel.closest(DECK_SEL) ?? panel.parentElement?.parentElement;
    if (scope) {
      const prevs = scope.querySelectorAll(`[${TS_WIN_ATTR}="row"]`);
      for (let i = 0; i < prevs.length; i += 1) {
        const prev = prevs[i];
        if (prev && prev !== row && prev.contains?.(panel)) {
          prev.removeAttribute(TS_WIN_ATTR);
        }
      }
    }
    if (row) setAttrIfDiff(row, TS_WIN_ATTR, "row");
  };

  const tagWindowChrome = (rootsInput: WebElement[]) => {
    const style = config.windowStyle;
    let roots = rootsInput;
    if (style !== lastWindowStyle) {
      lastWindowStyle = style;
      walkedPanels = new WeakSet<WebElement>();
      roots = style !== "paseo" ? [doc.body] : [];
    }
    if (style === "paseo") return;

    const writes: Array<() => void> = [];
    const touchedPanels = new Set<WebElement>();
    const DOCK_HEADER_SEL =
      '[data-testid="composer-dock-header"], [data-testid="new-workspace-header"]';
    const headers = new Set<WebElement>(withinRoots(roots, DOCK_HEADER_SEL));
    for (const root of roots) {
      const enclosingHeader = root.closest(DOCK_HEADER_SEL);
      if (enclosingHeader) headers.add(enclosingHeader);
    }

    for (const header of headers) {
      for (let el = header.firstElementChild; el; el = el.firstElementChild) {
        const alreadyHeader = el.getAttribute(TS_WIN_ATTR) === "header";
        if (alreadyHeader || getComputedStyle(el).borderBottomWidth !== "0px") {
          const rowEl = el;
          const isEmpty = !rowEl.textContent?.trim() && !rowEl.querySelector("button, svg, img");
          writes.push(() => {
            setAttrIfDiff(rowEl, TS_WIN_ATTR, "header");
            toggleBoolAttr(rowEl, "data-ts-empty", isEmpty);
          });
          break;
        }
      }

      const routeGate = isRouteGateHeader(header);
      const panel =
        header.closest(DECK_SEL) && !routeGate
          ? header.parentElement?.parentElement
          : header.parentElement;
      if (!panel) continue;
      touchedPanels.add(panel);

      if (style === "floating") {
        if (!panel.hasAttribute("data-ts-win-surface")) {
          const panelBg = getComputedStyle(panel).backgroundColor;
          if (panelBg === CLEAR_BG) {
            const surfaceKind =
              !routeGate &&
              Boolean(
                panel.querySelector(
                  '[data-testid="workspace-header-title"], [data-testid="workspace-tabs-row"]',
                ),
              )
                ? "workspace"
                : "0";
            writes.push(() => setAttrIfDiff(panel, "data-ts-win-surface", surfaceKind));
          }
        }
        if (panel.hasAttribute("data-ts-win-bg")) {
          writes.push(() => panel.removeAttribute("data-ts-win-bg"));
        }
      }

      if (style === "floating" && !walkedPanels.has(panel)) {
        walkedPanels.add(panel);
        for (
          let el = panel.parentElement;
          el && !el.matches('[data-testid="wide-shell"]');
          el = el.parentElement
        ) {
          if (getComputedStyle(el).backgroundColor !== CLEAR_BG) {
            const layer = el;
            writes.push(() => setAttrIfDiff(layer, "data-ts-win-bg", ""));
          }
        }
      }

      if (panel.getAttribute(TS_WIN_ATTR) === "panel") continue;
      const row = findFloatingRow(panel);
      writes.push(() => {
        panel.setAttribute(TS_WIN_ATTR, "panel");
        applyRowTag(panel, row);
      });
    }

    // Flush panel & header writes before querying `[data-ts-win="panel"]` for fallback titlebars & Explorer alignment.
    if (writes.length > 0) {
      for (const write of writes) write();
      writes.length = 0;
    }

    // Fallback: tag native Paseo screen top titlebars (Schedules) inside floating panels,
    // without touching independent plugin full-screen screens (Tasks Board / Global Search / Dashboard).
    const panels = new Set<WebElement>(withinRoots(roots, `[${TS_WIN_ATTR}="panel"]`));
    for (const p of touchedPanels) {
      if (p.getAttribute(TS_WIN_ATTR) === "panel") panels.add(p);
    }
    for (const panel of panels) {
      // Tag static non-chat panels via attribute so CSS & ZH localization never run panel-wide relational scans.
      const isStaticPanel = Boolean(
        panel.querySelector(
          '[data-testid="new-workspace-project-picker-trigger"], [data-testid="new-workspace-header"]',
        ),
      );
      if (isStaticPanel) {
        writes.push(() => setAttrIfDiff(panel, "data-ts-panel-kind", "static"));
      } else if (panel.hasAttribute("data-ts-panel-kind")) {
        writes.push(() => panel.removeAttribute("data-ts-panel-kind"));
      }

      if (!panel.querySelector(NATIVE_FALLBACK_HEADER_PANEL_SEL)) continue;
      const existing = panel.querySelector(`[${TS_WIN_ATTR}="header"]:not([data-ts-empty])`);
      if (existing) continue;
      const topCandidates = [
        panel.firstElementChild,
        panel.firstElementChild?.firstElementChild ?? null,
        panel.firstElementChild?.nextElementSibling ?? null,
      ];
      for (const cand of topCandidates) {
        if (!cand || cand.hasAttribute(TS_WIN_ATTR)) continue;
        const rect = cand.getBoundingClientRect();
        const txt = cand.textContent?.trim() ?? "";
        if (
          rect.height >= 24 &&
          rect.height <= 56 &&
          txt.length > 0 &&
          txt.length <= 48 &&
          getComputedStyle(cand).borderBottomWidth !== "0px"
        ) {
          const headerBar = cand;
          writes.push(() => setAttrIfDiff(headerBar, TS_WIN_ATTR, "header"));
          break;
        }
      }
    }

    for (const explorer of withinRoots(roots, EXPLORER_SEL)) {
      const panel = explorer.closest(DECK_SEL)?.querySelector(`[${TS_WIN_ATTR}="panel"]`);
      if (panel) {
        const row = findFloatingRow(panel);
        writes.push(() => applyRowTag(panel, row));
      }
    }

    for (const write of writes) write();

    for (const [selector, targetOf, part] of WINDOW_PARTS) {
      for (const el of withinRoots(roots, selector)) {
        const target = targetOf(el);
        if (target) setAttrIfDiff(target, TS_WIN_ATTR, part);
      }
    }

    // Tag boundary between core nav items and plugin header items inside `[data-ts-win="nav"]`
    // (runs only when native nav items live inside `sidebar-nav-scroll`; in Paseo 0.21+,
    // `sidebar-search` & `sidebar-global-new-workspace` live in the top bar and skip this cleanly).
    const NATIVE_NAV_SEL =
      '[data-testid="sidebar-global-new-workspace"], [data-testid="sidebar-search"], [data-testid="sidebar-schedules"]';
    const newWsEls = new Set<WebElement>();
    for (const el of withinRoots(roots, '[data-testid="sidebar-global-new-workspace"]')) {
      if (el.closest(`[${TS_WIN_ATTR}="nav"]`)) newWsEls.add(el);
    }
    for (const root of roots) {
      const enclosingNav = root.closest(`[${TS_WIN_ATTR}="nav"]`);
      if (
        enclosingNav &&
        !enclosingNav.querySelector(`[${TS_WIN_ATTR}="nav-plugins"], [${TS_WIN_ATTR}="nav-divider"]`)
      ) {
        const anchor = enclosingNav.querySelector('[data-testid="sidebar-global-new-workspace"]');
        if (anchor) newWsEls.add(anchor);
      }
    }
    for (const newWs of newWsEls) {
      const nav = newWs.closest(`[${TS_WIN_ATTR}="nav"]`);
      if (!nav) continue;

      let taggedBoundary = false;
      let group: WebElement | null = newWs;
      while (group && group !== nav) {
        let sib = group.nextElementSibling;
        let pluginSib: WebElement | null = null;
        const spacers: WebElement[] = [];
        while (sib) {
          if (sib.matches(NATIVE_NAV_SEL) || sib.querySelector(NATIVE_NAV_SEL)) {
            pluginSib = null;
            break;
          }
          if (sib.matches('button, [role="button"]') || sib.querySelector('button, [role="button"]')) {
            pluginSib = sib;
            break;
          }
          if (!sib.textContent?.trim()) spacers.push(sib);
          sib = sib.nextElementSibling;
        }
        if (pluginSib) {
          setAttrIfDiff(group, TS_WIN_ATTR, "nav-core");
          if (spacers.length > 0) {
            setAttrIfDiff(spacers[0], TS_WIN_ATTR, "nav-divider");
            for (let i = 1; i < spacers.length; i += 1) {
              setAttrIfDiff(spacers[i], TS_WIN_ATTR, "nav-spacer");
            }
          } else if (
            !pluginSib.matches('button, [role="button"]') &&
            pluginSib.querySelectorAll('button, [role="button"]').length > 1
          ) {
            setAttrIfDiff(pluginSib, TS_WIN_ATTR, "nav-plugins");
          }
          taggedBoundary = true;
          break;
        }
        group = group.parentElement;
      }

      // Flat-sibling fallback: native items and plugin items live directly inside the same list.
      if (!taggedBoundary) {
        const lastNative =
          nav.querySelector('[data-testid="sidebar-schedules"]') ??
          nav.querySelector('[data-testid="sidebar-search"]');
        let anchor: WebElement | null = lastNative;
        while (
          anchor?.parentElement &&
          anchor.parentElement !== nav &&
          anchor.parentElement.children.length === 1
        ) {
          anchor = anchor.parentElement;
        }
        let sib = anchor?.nextElementSibling ?? null;
        const spacers: WebElement[] = [];
        let foundPlugin = false;
        while (sib) {
          if (sib.matches('button, [role="button"]') || sib.querySelector('button, [role="button"]')) {
            foundPlugin = true;
            break;
          }
          if (!sib.textContent?.trim()) spacers.push(sib);
          sib = sib.nextElementSibling;
        }
        if (foundPlugin && spacers.length > 0) {
          setAttrIfDiff(spacers[0], TS_WIN_ATTR, "nav-divider");
          for (let i = 1; i < spacers.length; i += 1) {
            setAttrIfDiff(spacers[i], TS_WIN_ATTR, "nav-spacer");
          }
        }
      }
    }

    for (const el of withinRoots(roots, INDENTED_SEL)) {
      const depth = String(Math.round(Number.parseFloat(el.style.getPropertyValue("padding-left")) / 12) || 0);
      setAttrIfDiff(el, "data-ts-depth", depth);
    }

    for (const root of roots) {
      const repo = root.closest(REPO_SEL) ?? root.querySelector(REPO_SEL);
      if (repo) {
        const isEmpty = !repo.querySelector(":scope > * > *");
        toggleBoolAttr(repo, "data-ts-empty", isEmpty);
      }
    }

    for (const svg of withinRoots(roots, '[data-testid^="diff-tree-file-"] svg[aria-label]')) {
      const label = svg.getAttribute("aria-label");
      const letter = label ? FILE_STATUS_MAP[label] : undefined;
      if (letter && svg.parentElement) {
        setAttrIfDiff(svg.parentElement, "data-ts-fs", letter);
      }
    }
  };

  // 6. Pointer focus ring suppression, Chinese UI chrome localization & click/pointerdown handlers.
  let pointerFocusTarget: WebElement | null = null;
  const translatedTextNodes = new Map<WebNode, { original: string; applied: string }>();
  const translatedPlaceholders = new Map<WebElement, { original: string; applied: string }>();
  let untranslatedTextNodes = new WeakMap<WebNode, string>();
  let untranslatedPlaceholders = new WeakMap<WebElement, string>();
  let nextTextPruneThreshold = ZH_TEXT_PRUNE_MIN;
  let nextPlaceholderPruneThreshold = ZH_PLACEHOLDER_PRUNE_MIN;
  let lastZhPruneAt = 0;
  let zhPruneTimer: ReturnType<typeof setTimeout> | null = null;

  const isTextEditableElement = (el: WebElement): boolean => {
    const tag = el.tagName?.toUpperCase();
    return tag === "INPUT" || tag === "TEXTAREA" || el.isContentEditable === true;
  };

  const onDocumentKeyDown = () => {
    pointerFocusTarget = null;
  };

  const onDocumentFocusIn = (event: WebEvent) => {
    if (disposed || !config.pointerFocusRing) return;
    const target = event.target as WebElement | null;
    if (!target || target.nodeType !== 1 || isTextEditableElement(target)) {
      pointerFocusTarget = null;
      return;
    }
    const pressed = pointerFocusTarget;
    pointerFocusTarget = null;
    if (pressed && (target === pressed || Boolean(target.contains?.(pressed)))) {
      target.setAttribute(POINTER_FOCUS_ATTR, "");
    }
  };

  const onDocumentFocusOut = (event: WebEvent) => {
    const target = event.target as WebElement | null;
    if (target?.nodeType === 1 && target.hasAttribute(POINTER_FOCUS_ATTR)) {
      target.removeAttribute(POINTER_FOCUS_ATTR);
    }
  };

  const pruneZhPatchMaps = (force = false) => {
    const now = Date.now();
    const intervalElapsed = now - lastZhPruneAt >= ZH_DISCONNECTED_PRUNE_INTERVAL_MS;
    const shouldPruneText =
      translatedTextNodes.size > nextTextPruneThreshold ||
      (translatedTextNodes.size > 0 && (force || intervalElapsed));
    const shouldPrunePlaceholders =
      translatedPlaceholders.size > nextPlaceholderPruneThreshold ||
      (translatedPlaceholders.size > 0 && (force || intervalElapsed));

    if (shouldPruneText) {
      for (const node of translatedTextNodes.keys()) {
        if (node.isConnected === false) translatedTextNodes.delete(node);
      }
      nextTextPruneThreshold = Math.max(ZH_TEXT_PRUNE_MIN, translatedTextNodes.size + 64);
    }
    if (shouldPrunePlaceholders) {
      for (const el of translatedPlaceholders.keys()) {
        if (el.isConnected === false) translatedPlaceholders.delete(el);
      }
      nextPlaceholderPruneThreshold = Math.max(
        ZH_PLACEHOLDER_PRUNE_MIN,
        translatedPlaceholders.size + 32,
      );
    }
    if (shouldPruneText || shouldPrunePlaceholders) {
      lastZhPruneAt = now;
    }
  };

  const scheduleZhDisconnectedPrune = () => {
    if (
      disposed ||
      zhPruneTimer !== null ||
      (translatedTextNodes.size === 0 && translatedPlaceholders.size === 0)
    ) {
      return;
    }
    zhPruneTimer = scheduleTimeout(() => {
      zhPruneTimer = null;
      if (!disposed) pruneZhPatchMaps(true);
    }, 2_000);
  };

  const syncZhPickerTag = (pop: WebElement | null) => {
    if (!pop) return;
    if (pop.querySelector('[data-testid="new-workspace-ref-picker-tabs"]')) {
      setAttrIfDiff(pop, ZH_PICKER_ATTR, "refs");
    } else if (
      pop.getAttribute(TS_PICKER_ATTR) === "projects" ||
      isProjectPickerPopover(pop)
    ) {
      setAttrIfDiff(pop, ZH_PICKER_ATTR, "projects");
    } else if (pop.hasAttribute(ZH_PICKER_ATTR)) {
      pop.removeAttribute(ZH_PICKER_ATTR);
    }
  };

  const buildZhWalkContext = (el: WebElement): ZhWalkContext => ({
    inCommandCenter: Boolean(el.closest('[data-testid="command-center-panel"]')),
    inRefsPicker: Boolean(el.closest(`[${ZH_PICKER_ATTR}="refs"]`)),
    inSubagentsPanel: Boolean(el.closest('[data-testid="subagents-track-header-panel"]')),
    inWorkspaceTabsRow: Boolean(el.closest('[data-testid="workspace-tabs-row"]')),
  });

  const walkZhElement = (
    el: WebElement,
    visited: Set<WebElement>,
    scope: ZhL10nScope,
    ctx: ZhWalkContext,
  ) => {
    if (visited.has(el)) return;
    visited.add(el);
    const tid = el.getAttribute("data-testid");
    if (tid === "combobox-desktop-container") {
      syncZhPickerTag(el);
    }
    if (shouldSkipZhElementFast(el, ctx)) return;

    const role = el.getAttribute("role");
    const nextScope: ZhL10nScope =
      scope === "settings" ||
      tid === "settings-detail-pane" ||
      tid === "app-toast-message" ||
      role === "dialog"
        ? "settings"
        : "chrome";

    const tag = el.tagName?.toUpperCase();
    if (tag === "INPUT" || tag === "TEXTAREA") {
      const current = el.getAttribute("placeholder");
      if (current) {
        const tracked = translatedPlaceholders.get(el);
        if (tracked && tracked.applied === current) return;
        if (untranslatedPlaceholders.get(el) === current) return;
        const translated = translatePlaceholder(current);
        if (translated && translated !== current) {
          untranslatedPlaceholders.delete(el);
          translatedPlaceholders.set(el, { original: current, applied: translated });
          el.setAttribute("placeholder", translated);
        } else {
          untranslatedPlaceholders.set(el, current);
        }
      }
      return;
    }

    const nextInCommandCenter = ctx.inCommandCenter || tid === "command-center-panel";
    const nextInRefsPicker = ctx.inRefsPicker || el.getAttribute(ZH_PICKER_ATTR) === "refs";
    const nextInSubagentsPanel = ctx.inSubagentsPanel || tid === "subagents-track-header-panel";
    const nextInWorkspaceTabsRow = ctx.inWorkspaceTabsRow || tid === "workspace-tabs-row";
    const childCtx: ZhWalkContext =
      nextInCommandCenter === ctx.inCommandCenter &&
      nextInRefsPicker === ctx.inRefsPicker &&
      nextInSubagentsPanel === ctx.inSubagentsPanel &&
      nextInWorkspaceTabsRow === ctx.inWorkspaceTabsRow
        ? ctx
        : {
            inCommandCenter: nextInCommandCenter,
            inRefsPicker: nextInRefsPicker,
            inSubagentsPanel: nextInSubagentsPanel,
            inWorkspaceTabsRow: nextInWorkspaceTabsRow,
          };

    const children = el.childNodes;
    if (!children) return;
    let seenRefPickerTabs = false;
    for (let i = 0; i < children.length; i += 1) {
      const node = children[i];
      if (!node) continue;
      if (node.nodeType === 3) {
        const current = node.nodeValue ?? "";
        if (!current) continue;
        if (!HAS_ASCII_WORD_RE.test(current)) {
          if (translatedTextNodes.has(node)) translatedTextNodes.delete(node);
          continue;
        }
        const tracked = translatedTextNodes.get(node);
        if (tracked && tracked.applied === current) continue;
        if (untranslatedTextNodes.get(node) === current) continue;
        const translated = translateUiString(current, nextScope);
        if (translated && translated !== current) {
          untranslatedTextNodes.delete(node);
          translatedTextNodes.set(node, { original: current, applied: translated });
          node.nodeValue = translated;
        } else {
          if (tracked) translatedTextNodes.delete(node);
          untranslatedTextNodes.set(node, current);
        }
      } else if (node.nodeType === 1) {
        const childEl = node as unknown as WebElement;
        if (seenRefPickerTabs) {
          // Matches `[data-testid="new-workspace-ref-picker-tabs"] ~ *` without CSS selector evaluation.
          continue;
        }
        if (childEl.getAttribute("data-testid") === "new-workspace-ref-picker-tabs") {
          seenRefPickerTabs = true;
        }
        walkZhElement(childEl, visited, nextScope, childCtx);
      }
    }
  };

  const applyZhUiPatch = (roots: WebElement[]) => {
    if (!config.zhUiPatch || config.locale !== "zh") return;
    pruneZhPatchMaps();
    const visited = new Set<WebElement>();
    for (const root of roots) {
      if (root.isConnected === false || visited.has(root)) continue;
      const rootTag = root.tagName?.toUpperCase();
      if (!root.firstElementChild && !root.firstChild && rootTag !== "INPUT" && rootTag !== "TEXTAREA") {
        continue;
      }
      syncZhPickerTag(root.closest(POP_SEL));
      if (root.closest(ZH_SKIP_SEL)) continue;
      if (root.closest(ZH_CHROME_SCOPE_SEL)) {
        const scope: ZhL10nScope = root.closest(ZH_SETTINGS_SCOPE_SEL) ? "settings" : "chrome";
        walkZhElement(root, visited, scope, buildZhWalkContext(root));
        continue;
      }
      for (const scopeEl of withinRoots([root], ZH_CHROME_SCOPE_SEL)) {
        if (scopeEl.isConnected === false || visited.has(scopeEl) || scopeEl.closest(ZH_SKIP_SEL)) {
          continue;
        }
        const scope: ZhL10nScope = scopeEl.closest(ZH_SETTINGS_SCOPE_SEL) ? "settings" : "chrome";
        walkZhElement(scopeEl, visited, scope, buildZhWalkContext(scopeEl));
      }
    }
  };

  const restoreZhUiPatch = () => {
    cancelTrackedTimeout(initZhTimer);
    initZhTimer = null;
    cancelTrackedTimeout(initZhRetryTimer);
    initZhRetryTimer = null;
    cancelTrackedTimeout(zhFlushTimer);
    zhFlushTimer = null;
    cancelTrackedTimeout(zhPruneTimer);
    zhPruneTimer = null;
    for (const [node, entry] of translatedTextNodes.entries()) {
      if (node.isConnected !== false && node.nodeValue === entry.applied) {
        node.nodeValue = entry.original;
      }
    }
    translatedTextNodes.clear();
    for (const [el, entry] of translatedPlaceholders.entries()) {
      if (el.isConnected !== false && el.getAttribute("placeholder") === entry.applied) {
        el.setAttribute("placeholder", entry.original);
      }
    }
    translatedPlaceholders.clear();
    untranslatedTextNodes = new WeakMap<WebNode, string>();
    untranslatedPlaceholders = new WeakMap<WebElement, string>();
    nextTextPruneThreshold = ZH_TEXT_PRUNE_MIN;
    nextPlaceholderPruneThreshold = ZH_PLACEHOLDER_PRUNE_MIN;
    lastZhPruneAt = 0;
    stripAttributes([ZH_PICKER_ATTR]);
  };

  const findClickedComposerPill = (target: WebElement | null): WebElement | null => {
    if (!target) return null;
    const direct = target.closest?.('[data-ts-part="composer-pill"]');
    if (direct) return direct;
    const btn = target.closest?.('button, [role="button"]');
    if (!btn) return null;
    const inner = btn.querySelector?.('[data-ts-part="composer-pill"]');
    if (inner) return inner;
    if (btn.closest?.('[data-testid="composer-track-scroll"]') && !btn.matches?.(PILL_BUILTIN_SEL)) {
      return btn;
    }
    return null;
  };

  const onDocumentPointerDown = (event: WebEvent) => {
    if (disposed) return;
    const target = event.target as WebElement | null;
    if (config.pointerFocusRing) {
      pointerFocusTarget = target?.nodeType === 1 ? target : null;
    }
    if (config.uiSurfaceSkin && findClickedComposerPill(target)) {
      clickedPillAt = Date.now();
    }
  };

  const onDocumentClick = (event: WebEvent) => {
    if (disposed) return;
    const target = event.target as WebElement | null;
    if (config.uiSurfaceSkin && findClickedComposerPill(target)) {
      clickedPillAt = Date.now();
    }
    if (!config.enhancedPickers) return;
    const chip = target?.closest?.(CHIPS_SEL);
    if (chip) {
      openedChip = chip;
    } else if (
      openedChip &&
      doc.querySelector(POP_SEL) &&
      !target?.closest?.(POP_SEL) &&
      typeof event.clientX === "number" &&
      typeof event.clientY === "number"
    ) {
      const under = doc
        .elementsFromPoint(event.clientX, event.clientY)
        .map((el) => el.closest(CHIPS_SEL))
        .find((el): el is WebElement => Boolean(el));
      if (under && under !== openedChip) {
        scheduleTimeout(() => {
          if (!disposed && under.isConnected !== false) under.click();
        }, 0);
      }
    }

    const thinkingChip = target?.closest?.('[data-testid="agent-thinking-selector"]');
    if (thinkingChip) {
      clickedThinking = { chip: thinkingChip, at: Date.now() };
      ensureThinkingProviders();
    } else if (!target?.closest?.(POP_SEL)) {
      clickedThinking = undefined;
    }

    if (target?.closest?.('[data-testid="mode-control"]')) {
      clickedModeAt = Date.now();
    } else if (!target?.closest?.(POP_SEL)) {
      clickedModeAt = 0;
    }

    if (target?.closest?.(PROJECT_TRIGGER_SEL)) {
      clickedProjectAt = Date.now();
    } else if (!target?.closest?.(POP_SEL)) {
      clickedProjectAt = 0;
    }
  };

  // 7. Apply active stylesheets + root attributes + full pass.
  const stripAttributes = (attrs: readonly string[]) => {
    const sel = attrs.map((a) => `[${a}]`).join(", ");
    for (const el of Array.from(doc.querySelectorAll(sel))) {
      for (const attr of attrs) {
        if (el.hasAttribute(attr)) el.removeAttribute(attr);
      }
    }
  };

  const stripStampedTitles = () => {
    for (const el of Array.from(doc.querySelectorAll(`[${TITLED_ATTR}]`))) {
      el.removeAttribute("title");
      el.removeAttribute(TITLED_ATTR);
    }
  };

  // 7b. Content-aware Markdown table column balancing (zero DOM node insertion, pure CSS vars).
  const BLOCK_CELL_TAGS = new Set(["P", "DIV", "LI", "BLOCKQUOTE", "PRE"]);
  const SKIP_CELL_TAGS = new Set(["STYLE", "SCRIPT", "SVG", "MATH", "ANNOTATION", "ANNOTATION-XML"]);
  const TABLE_STRUCT_TAGS = new Set(["TABLE", "TBODY", "THEAD", "TFOOT", "TR", "TD", "TH"]);

  const isHiddenMathMlEl = (el: WebElement): boolean => {
    if (el.classList?.contains("katex-mathml")) return true;
    const rawClass = el.getAttribute("class");
    return Boolean(rawClass && /(?:^|\s)katex-mathml(?:\s|$)/.test(rawClass));
  };

  const extractTableCellText = (cell: WebElement): string => {
    if (!cell.firstElementChild) {
      return (cell.textContent ?? "").trim();
    }
    const parts: string[] = [];
    let visited = 0;
    const pushNewline = () => {
      if (parts.length > 0 && parts[parts.length - 1] !== "\n") {
        parts.push("\n");
      }
    };
    const walk = (node: WebNode, depth: number) => {
      if (visited >= 120 || depth > 14) return;
      visited += 1;
      if (node.nodeType === 3) {
        const val = node.nodeValue;
        if (val) parts.push(val);
        return;
      }
      if (node.nodeType !== 1) return;
      const el = node as unknown as WebElement;
      const tag = el.tagName?.toUpperCase() ?? "";
      if (SKIP_CELL_TAGS.has(tag) || isHiddenMathMlEl(el)) return;
      if (tag === "BR") {
        pushNewline();
        return;
      }
      const isBlock = BLOCK_CELL_TAGS.has(tag);
      if (isBlock) pushNewline();
      const children = el.childNodes;
      if (children) {
        for (let i = 0; i < children.length && visited < 120; i += 1) {
          const ch = children[i];
          if (ch) walk(ch, depth + 1);
        }
      }
      if (isBlock) pushNewline();
    };
    const children = cell.childNodes;
    if (children) {
      for (let i = 0; i < children.length && visited < 120; i += 1) {
        const ch = children[i];
        if (ch) walk(ch, 0);
      }
    }
    return parts.join("").trim();
  };

  const hasCellSpan = (cell: WebElement): boolean => {
    const cs =
      typeof cell.colSpan === "number"
        ? cell.colSpan
        : Number.parseInt(cell.getAttribute("colspan") ?? "1", 10);
    if (Number.isFinite(cs) && cs > 1) return true;
    const rs =
      typeof cell.rowSpan === "number"
        ? cell.rowSpan
        : Number.parseInt(cell.getAttribute("rowspan") ?? "1", 10);
    return Number.isFinite(rs) && rs > 1;
  };

  const clearBalancedTableState = (table: WebElement) => {
    if (table.hasAttribute(TS_TABLE_LAYOUT_ATTR)) {
      table.removeAttribute(TS_TABLE_LAYOUT_ATTR);
    }
    table.style.removeProperty("--ts-table-w");
    for (let col = 1; col <= MAX_BALANCED_TABLE_COLS; col += 1) {
      table.style.removeProperty(`--ts-c${col}`);
    }
  };

  const stripBalancedTables = () => {
    for (const table of Array.from(doc.querySelectorAll(`[${TS_TABLE_LAYOUT_ATTR}]`))) {
      clearBalancedTableState(table);
    }
  };

  const collectDirectTableRows = (
    table: WebElement,
  ): { headerTr: WebElement | null; bodyTrs: WebElement[] } => {
    let headerTr: WebElement | null = null;
    const bodyTrs: WebElement[] = [];
    const sections = table.children;
    for (let i = 0; i < sections.length; i += 1) {
      const sec = sections[i];
      if (!sec) continue;
      const tag = sec.tagName?.toUpperCase() ?? "";
      if (tag === "THEAD") {
        const rows = sec.children;
        for (let r = 0; r < rows.length; r += 1) {
          const row = rows[r];
          if (row && row.tagName?.toUpperCase() === "TR") {
            if (!headerTr) headerTr = row;
            else if (bodyTrs.length < MAX_SAMPLED_TABLE_ROWS) bodyTrs.push(row);
          }
        }
      } else if (tag === "TBODY" || tag === "TFOOT") {
        const rows = sec.children;
        for (let r = 0; r < rows.length && bodyTrs.length < MAX_SAMPLED_TABLE_ROWS; r += 1) {
          const row = rows[r];
          if (row && row.tagName?.toUpperCase() === "TR") {
            bodyTrs.push(row);
          }
        }
      } else if (tag === "TR") {
        const firstCell = sec.firstElementChild;
        if (!headerTr && firstCell?.tagName?.toUpperCase() === "TH") {
          headerTr = sec;
        } else if (bodyTrs.length < MAX_SAMPLED_TABLE_ROWS) {
          bodyTrs.push(sec);
        }
      }
    }
    return { headerTr, bodyTrs };
  };

  const extractRowCells = (tr: WebElement): string[] | null => {
    const out: string[] = [];
    const children = tr.children;
    for (let i = 0; i < children.length; i += 1) {
      const cell = children[i];
      if (!cell) continue;
      const tag = cell.tagName?.toUpperCase();
      if (tag !== "TH" && tag !== "TD") continue;
      if (hasCellSpan(cell)) return null;
      out.push(extractTableCellText(cell));
    }
    return out;
  };

  const measureTableContainerContext = (
    table: WebElement,
    colCount: number,
  ): { availableWidthPx: number; canScrollX: boolean; baseFontSizePx: number } => {
    let availableWidthPx = 0;
    let canScrollX = false;
    let cur = table.parentElement;
    for (let depth = 0; cur && cur !== doc.body && depth < 4; depth += 1) {
      const cw = cur.clientWidth;
      if (availableWidthPx === 0 && cw >= 240) {
        availableWidthPx = cw;
      }
      if (colCount >= 4 && !canScrollX) {
        try {
          const ox = getComputedStyle(cur).getPropertyValue("overflow-x").trim();
          if (ox === "auto" || ox === "scroll") {
            canScrollX = true;
          }
        } catch {
          // Ignore transient style read error.
        }
      }
      if (cur.matches(".enrm-text")) break;
      cur = cur.parentElement;
    }
    if (availableWidthPx === 0) {
      availableWidthPx = table.clientWidth >= 240 ? table.clientWidth : 760;
    }
    const baseFontSizePx = Math.max(11, Math.min(24, readHostAppearance().contentFontSize * 0.92));
    return { availableWidthPx, canScrollX, baseFontSizePx };
  };

  const balanceMarkdownTable = (table: WebElement) => {
    if (table.isConnected === false) return;
    if (table.parentElement?.closest("table")) return;
    if (!table.closest(MARKDOWN_TABLE_SCOPE_SEL)) return;

    const { headerTr, bodyTrs } = collectDirectTableRows(table);
    if (!headerTr && bodyTrs.length === 0) return;

    const headerCells = headerTr ? extractRowCells(headerTr) : [];
    if (headerCells === null) {
      clearBalancedTableState(table);
      tableSigCache.set(table, "skip:span");
      return;
    }

    const bodyRows: string[][] = [];
    let colCount = headerCells.length;
    let checksum = headerCells.length * 31;
    for (let i = 0; i < headerCells.length; i += 1) {
      const txt = headerCells[i]!;
      checksum = (checksum * 33 + txt.length) & 0x7fffffff;
    }

    for (let r = 0; r < bodyTrs.length; r += 1) {
      const cells = extractRowCells(bodyTrs[r]!);
      if (cells === null) {
        clearBalancedTableState(table);
        tableSigCache.set(table, "skip:span");
        return;
      }
      if (cells.length > colCount) colCount = cells.length;
      for (let c = 0; c < cells.length; c += 1) {
        const txt = cells[c]!;
        const len = txt.length;
        const headCode = len > 0 ? txt.charCodeAt(0) : 0;
        const tailCode = len > 1 ? txt.charCodeAt(len - 1) : 0;
        checksum = (checksum * 31 + len * 7 + headCode + tailCode) & 0x7fffffff;
      }
      bodyRows.push(cells);
    }

    if (colCount < 2 || colCount > MAX_BALANCED_TABLE_COLS) {
      clearBalancedTableState(table);
      tableSigCache.set(table, `skip:cols:${colCount}`);
      return;
    }

    const { availableWidthPx, canScrollX, baseFontSizePx } = measureTableContainerContext(
      table,
      colCount,
    );
    const widthBucket = Math.round(availableWidthPx / 48);
    const sig = `${colCount}:${bodyRows.length}:${widthBucket}:${canScrollX ? 1 : 0}:${Math.round(baseFontSizePx)}:${checksum}`;
    if (tableSigCache.get(table) === sig && table.hasAttribute(TS_TABLE_LAYOUT_ATTR)) {
      return;
    }

    const layout = computeBalancedTableLayout({
      headerCells,
      bodyRows,
      availableWidthPx,
      canScrollX,
      baseFontSizePx,
    });
    if (!layout) {
      clearBalancedTableState(table);
      tableSigCache.set(table, sig);
      return;
    }

    for (let col = 1; col <= MAX_BALANCED_TABLE_COLS; col += 1) {
      const prop = `--ts-c${col}`;
      const val = layout.colWidths[col - 1];
      if (val) {
        if (table.style.getPropertyValue(prop) !== val) {
          table.style.setProperty(prop, val);
        }
      } else if (table.style.getPropertyValue(prop)) {
        table.style.removeProperty(prop);
      }
    }
    if (layout.mode === "scroll" && layout.tableWidthPx) {
      const tw = `${layout.tableWidthPx}px`;
      if (table.style.getPropertyValue("--ts-table-w") !== tw) {
        table.style.setProperty("--ts-table-w", tw);
      }
    } else if (table.style.getPropertyValue("--ts-table-w")) {
      table.style.removeProperty("--ts-table-w");
    }

    setAttrIfDiff(table, TS_TABLE_LAYOUT_ATTR, layout.mode);
    tableSigCache.set(table, sig);
  };

  const flushTableBatch = (queue: Set<WebElement>) => {
    if (disposed || !config.tableAutoBalance || queue.size === 0) {
      queue.clear();
      return;
    }
    const batch = Array.from(queue);
    queue.clear();
    for (let i = 0; i < batch.length; i += 1) {
      const table = batch[i];
      if (!table || table.isConnected === false) continue;
      const deck = table.closest(DECK_SEL);
      if (deck && isHiddenDeck(deck)) {
        dirtyTableDecks.add(deck);
        continue;
      }
      try {
        balanceMarkdownTable(table);
      } catch {
        // Never break host chat rendering on transient streaming table DOM mismatch.
      }
    }
  };

  const scheduleTableFlush = () => {
    if (disposed || tableFlushTimer !== null) return;
    tableFlushTimer = scheduleTimeout(() => {
      tableFlushTimer = null;
      flushTableBatch(pendingTables);
    }, TABLE_DEBOUNCE_MS);
  };

  const scheduleTableSettle = () => {
    if (disposed) return;
    cancelTrackedTimeout(tableSettleTimer);
    tableSettleTimer = scheduleTimeout(() => {
      tableSettleTimer = null;
      flushTableBatch(settleTables);
    }, TABLE_SETTLE_MS);
  };

  const enqueueMarkdownTable = (table: WebElement, needsSettle: boolean) => {
    if (disposed || !config.tableAutoBalance || table.isConnected === false) return;
    const deck = table.closest(DECK_SEL);
    if (deck && isHiddenDeck(deck)) {
      dirtyTableDecks.add(deck);
      return;
    }
    if (pendingTables.size < MAX_PENDING_TABLES) {
      pendingTables.add(table);
      scheduleTableFlush();
    }
    if (needsSettle && settleTables.size < MAX_PENDING_TABLES) {
      settleTables.add(table);
      scheduleTableSettle();
    }
  };

  const queueMarkdownTablesInRoots = (roots: readonly WebElement[], needsSettle: boolean) => {
    if (disposed || !config.tableAutoBalance || roots.length === 0) return;
    let queued = 0;
    for (let r = 0; r < roots.length && queued < MAX_SCAN_TABLES_PER_PASS; r += 1) {
      const root = roots[r];
      if (!root || root.isConnected === false) continue;
      if (root.tagName?.toUpperCase() === "TABLE") {
        enqueueMarkdownTable(root, needsSettle);
        queued += 1;
        continue;
      }
      if (!root.firstElementChild) continue;
      const tables =
        root === doc.body
          ? doc.querySelectorAll(MARKDOWN_TABLE_SEL)
          : root.matches(MARKDOWN_TABLE_SCOPE_SEL) || root.closest(MARKDOWN_TABLE_SCOPE_SEL)
            ? root.querySelectorAll("table")
            : root.querySelectorAll(MARKDOWN_TABLE_SEL);
      for (let i = 0; i < tables.length && queued < MAX_SCAN_TABLES_PER_PASS; i += 1) {
        const tbl = tables[i];
        if (!tbl) continue;
        enqueueMarkdownTable(tbl, needsSettle);
        queued += 1;
      }
    }
  };

  const isDomObserverNeeded = () =>
    Boolean(
      config.uiSurfaceSkin ||
        config.enhancedPickers ||
        config.windowStyle !== "paseo" ||
        config.minimalSidebarFooter ||
        config.hideSchedulesNav ||
        config.hideHeaderGitButton ||
        (config.zhUiPatch && config.locale === "zh") ||
        config.tableAutoBalance,
    );

  const syncDomObserver = () => {
    if (disposed || !domObserver) return;
    const needed = isDomObserverNeeded();
    if (!needed) {
      if (domObserverAttached) {
        domObserver.disconnect();
        domObserverAttached = false;
      }
      return;
    }
    if (domObserverAttached) return;
    // Keep characterData: false on document.body so Chromium never allocates MutationRecords
    // for every streamed assistant token or terminal character.
    domObserver.observe(doc.body, {
      childList: true,
      subtree: true,
      characterData: false,
      attributes: true,
      attributeFilter: DOM_OBSERVER_ATTR_FILTER,
    });
    domObserverAttached = true;
  };

  const syncChromeStylesAndPass = (prev: ChromeEngineConfig | null) => {
    if (disposed) return;

    const isInit = prev === null;
    const root = doc.documentElement;
    const bodyArr = [doc.body];

    if (isInit) {
      doc.getElementById(LEGACY_CHROME_STYLE_ID)?.remove();
      // Static root-attribute-gated rules (mounted once; toggling flags flips attributes in O(1)).
      upsertStyleElement(CHROME_FLAGS_STYLE_ID, CHROME_ROOT_FLAGS_CSS, false);
    }

    const localeChanged = isInit || prev.locale !== config.locale;
    const uiSurfaceChanged = isInit || prev.uiSurfaceSkin !== config.uiSurfaceSkin;
    const pickersChanged = isInit || prev.enhancedPickers !== config.enhancedPickers;
    const chevronsChanged = isInit || prev.hideChipChevrons !== config.hideChipChevrons;
    const quietHeaderChanged = isInit || prev.quietHeaderButtons !== config.quietHeaderButtons;
    const hideHeaderGitChanged = isInit || prev.hideHeaderGitButton !== config.hideHeaderGitButton;
    const minimalFooterChanged = isInit || prev.minimalSidebarFooter !== config.minimalSidebarFooter;
    const hideSchedulesChanged = isInit || prev.hideSchedulesNav !== config.hideSchedulesNav;
    const windowStyleChanged = isInit || prev.windowStyle !== config.windowStyle;
    const windowEnabledChanged =
      isInit || (prev.windowStyle !== "paseo") !== (config.windowStyle !== "paseo");
    const centerFontChanged = isInit || prev.centerControlFont !== config.centerControlFont;
    const pointerRingChanged = isInit || prev.pointerFocusRing !== config.pointerFocusRing;
    const tableAutoBalanceChanged = isInit || prev.tableAutoBalance !== config.tableAutoBalance;
    const prevZhActive = prev !== null && prev.zhUiPatch && prev.locale === "zh";
    const nextZhActive = config.zhUiPatch && config.locale === "zh";
    const zhActiveChanged = isInit || prevZhActive !== nextZhActive;

    // 1. O(1) root attribute flips — only touch attributes that actually changed.
    if (localeChanged) {
      setAttrIfDiff(root, "data-ts-lang", config.locale);
    }
    if (windowStyleChanged) {
      if (config.windowStyle === "paseo") {
        root.removeAttribute("data-ts-window");
      } else {
        setAttrIfDiff(root, "data-ts-window", config.windowStyle);
      }
    }
    if (chevronsChanged) {
      if (config.hideChipChevrons) setAttrIfDiff(root, "data-ts-hide-chevrons", "true");
      else root.removeAttribute("data-ts-hide-chevrons");
    }
    if (quietHeaderChanged) {
      if (config.quietHeaderButtons) setAttrIfDiff(root, "data-ts-quiet-header", "true");
      else root.removeAttribute("data-ts-quiet-header");
    }
    if (hideHeaderGitChanged) {
      if (config.hideHeaderGitButton) setAttrIfDiff(root, "data-ts-hide-header-git", "true");
      else root.removeAttribute("data-ts-hide-header-git");
    }
    if (minimalFooterChanged) {
      if (config.minimalSidebarFooter) {
        setAttrIfDiff(root, "data-ts-minimal-footer", "true");
        if (doc.querySelector('[data-cindy-sidebar="1"]')) {
          setAttrIfDiff(root, TS_CINDY_SIDEBAR_ATTR, "1");
        }
      } else {
        root.removeAttribute("data-ts-minimal-footer");
      }
    }
    if (hideSchedulesChanged) {
      if (config.hideSchedulesNav) setAttrIfDiff(root, "data-ts-hide-schedules", "true");
      else root.removeAttribute("data-ts-hide-schedules");
    }
    if (pointerRingChanged) {
      if (config.pointerFocusRing) {
        setAttrIfDiff(root, "data-ts-pointer-focus-ring", "true");
      } else {
        root.removeAttribute("data-ts-pointer-focus-ring");
        pointerFocusTarget = null;
        if (!isInit) stripAttributes([POINTER_FOCUS_ATTR]);
      }
    }

    // 2. Feature-scoped stylesheets — only mount/remove the slice that actually changed.
    if (uiSurfaceChanged) {
      animatePatchState.uiSurfaceSkin = config.uiSurfaceSkin;
      if (config.uiSurfaceSkin) {
        upsertStyleElement(CHROME_SURFACE_STYLE_ID, UI_SURFACE_CSS, true, scheduleFrame);
      } else {
        cancelCssGuardFrame(CHROME_SURFACE_STYLE_ID);
        doc.getElementById(CHROME_SURFACE_STYLE_ID)?.remove();
        if (!isInit) {
          clearSlashObservers();
          checkedSettings = new WeakSet<WebElement>();
          stripStampedTitles();
          stripAttributes(SURFACE_TS_ATTRS);
        }
      }
    }

    if (pickersChanged) {
      if (config.enhancedPickers) {
        upsertStyleElement(CHROME_PICKER_STYLE_ID, MODEL_PICKER_CSS, true, scheduleFrame);
      } else {
        cancelCssGuardFrame(CHROME_PICKER_STYLE_ID);
        doc.getElementById(CHROME_PICKER_STYLE_ID)?.remove();
        if (!isInit) {
          for (const el of Array.from(doc.querySelectorAll("[data-ts-default], [data-ts-desc]"))) {
            el.remove();
          }
          stripAttributes(PICKER_TS_ATTRS);
        }
      }
    }

    if (windowEnabledChanged) {
      if (config.windowStyle !== "paseo") {
        upsertStyleElement(CHROME_WINDOW_STYLE_ID, WINDOW_CHROME_CSS, true, scheduleFrame);
      } else {
        cancelCssGuardFrame(CHROME_WINDOW_STYLE_ID);
        doc.getElementById(CHROME_WINDOW_STYLE_ID)?.remove();
        if (!isInit) {
          lastWindowStyle = "paseo";
          walkedPanels = new WeakSet<WebElement>();
          stripAttributes(WINDOW_TS_ATTRS);
        }
      }
    }

    if (quietHeaderChanged) {
      if (config.quietHeaderButtons) {
        upsertStyleElement(CHROME_QUIET_HEADER_STYLE_ID, QUIET_HEADER_CSS, false);
      } else {
        doc.getElementById(CHROME_QUIET_HEADER_STYLE_ID)?.remove();
      }
    }

    if (centerFontChanged) {
      if (config.centerControlFont) {
        lastUiFontFamily = readHostAppearance().uiFontFamily;
        applyCenteredControlFont();
      } else {
        pendingFontReadyKey = null;
        doc.getElementById(FONT_CENTER_STYLE_ID)?.remove();
      }
    }

    // 3. Targeted DOM passes — keep startup stylesheet injection & root attributes synchronous,
    //    pre-seed cached --ts-* vars on frame 0, and defer heavy full-body scans off contribute().
    if (isInit) {
      const preseeded = preseedCachedThemeVars();
      if (!preseeded) {
        syncThemeVars(false);
      } else if (preseededPluginThemeId) {
        cancelTrackedTimeout(initVarsFallbackTimer);
        initVarsFallbackTimer = scheduleTimeout(() => {
          initVarsFallbackTimer = null;
          if (!lastThemeColorSig) syncThemeVars(false);
        }, 520);
      } else {
        enqueueMicrotask(() => {
          if (!disposed) syncThemeVars(false);
        });
      }

      syncDomObserver();

      enqueueMicrotask(() => {
        if (disposed) return;
        const roots = [doc.body];
        try {
          if (config.uiSurfaceSkin) {
            tagSurfaceParts(roots);
          }
          if (config.windowStyle !== "paseo") {
            tagWindowChrome(roots);
          }
          if (config.minimalSidebarFooter || config.hideSchedulesNav) {
            tagSidebarUtilityWrappers(roots);
          }
          if (config.hideHeaderGitButton) {
            tagHeaderGitWrappers(roots);
          }
          markVisibleDecksTagged(roots);
        } catch {
          // Never break host UI rendering on transient startup DOM mismatch.
        }
      });

      const runDeferredBodyDecorations = () => {
        initPassFrameId = null;
        if (disposed) return;
        const roots = [doc.body];
        try {
          if (config.enhancedPickers) {
            decorateProjectTriggers(roots);
            decoratePopovers(roots);
          }
          if (config.tableAutoBalance) {
            queueMarkdownTablesInRoots(roots, false);
            const visibleDecks = doc.querySelectorAll(DECK_SEL);
            for (let i = 0; i < visibleDecks.length; i += 1) {
              const deck = visibleDecks[i];
              if (deck && !isHiddenDeck(deck)) balancedTableDecks.add(deck);
            }
          }
        } catch {
          // Never break host UI rendering on transient startup DOM mismatch.
        }
      };
      if (typeof requestAnimationFrame === "function") {
        initPassFrameId = scheduleFrame(runDeferredBodyDecorations);
      } else {
        runDeferredBodyDecorations();
      }

      // Paseo 0.20.0+ code-splits and lazy-loads native zh-CN-*.js asynchronously on cold boot.
      // Gently defer the initial ZH chrome pass (~180ms) so native translations hydrate first,
      // avoiding duplicate work and catching any untranslated ASCII or mixed zh+en chrome cleanly.
      if (config.zhUiPatch && config.locale === "zh") {
        cancelTrackedTimeout(initZhTimer);
        cancelTrackedTimeout(initZhRetryTimer);
        const runBootZhPass = (allowRetry: boolean) => {
          if (disposed || !config.zhUiPatch || config.locale !== "zh") return;
          const roots = [doc.body];
          try {
            if (!config.uiSurfaceSkin) {
              tagRouteGates(roots, false);
            }
            applyZhUiPatch(roots);
            if (config.uiSurfaceSkin || config.enhancedPickers) {
              const composers = doc.querySelectorAll('[data-testid="message-input-root"]');
              for (let i = 0; i < composers.length; i += 1) {
                const c = composers[i];
                if (c) syncThinkingChipLabels(c);
              }
            }
          } catch {
            // Never break host UI rendering on transient startup DOM mismatch.
          }
          if (
            allowRetry &&
            !doc.querySelector(
              '[data-testid="sidebar-footer"], [data-testid="workspace-header-title"]',
            )
          ) {
            initZhRetryTimer = scheduleTimeout(() => {
              initZhRetryTimer = null;
              runBootZhPass(false);
            }, INIT_ZH_RETRY_MS);
          }
        };
        initZhTimer = scheduleTimeout(() => {
          initZhTimer = null;
          runBootZhPass(true);
        }, INIT_ZH_DEFER_MS);
      }
      return;
    }

    if (uiSurfaceChanged || pickersChanged || windowStyleChanged) {
      taggedVisibleDecks = new WeakSet<WebElement>();
      liveWorkspaceDecks = new WeakSet<WebElement>();
      checkedNonPillButtons = new WeakSet<WebElement>();
      syncThemeVars(false);
    }

    if (uiSurfaceChanged && config.uiSurfaceSkin) {
      tagSurfaceParts(bodyArr);
    }

    if (pickersChanged && config.enhancedPickers) {
      decorateProjectTriggers(bodyArr);
      decoratePopovers(bodyArr);
    }

    if (windowStyleChanged && config.windowStyle !== "paseo") {
      tagWindowChrome(bodyArr);
    }

    if (uiSurfaceChanged || windowStyleChanged) {
      markVisibleDecksTagged(bodyArr);
    }

    if (minimalFooterChanged && !config.minimalSidebarFooter) {
      lastCindySidebarForFooter = null;
      stripAttributes([TS_FOOTER_EXTRA_ATTR]);
    }
    if (hideSchedulesChanged && !config.hideSchedulesNav) {
      stripAttributes([TS_SCHEDULES_WRAP_ATTR]);
    }
    if (
      (minimalFooterChanged && config.minimalSidebarFooter) ||
      (hideSchedulesChanged && (config.hideSchedulesNav || config.minimalSidebarFooter))
    ) {
      tagSidebarUtilityWrappers(bodyArr);
    }
    if (hideHeaderGitChanged) {
      if (config.hideHeaderGitButton) tagHeaderGitWrappers(bodyArr);
      else stripAttributes([TS_HEADER_GIT_WRAP_ATTR]);
    }

    if (tableAutoBalanceChanged) {
      if (config.tableAutoBalance) {
        syncDomObserver();
        queueMarkdownTablesInRoots(bodyArr, false);
        const visibleDecks = doc.querySelectorAll(DECK_SEL);
        for (let i = 0; i < visibleDecks.length; i += 1) {
          const deck = visibleDecks[i];
          if (deck && !isHiddenDeck(deck)) balancedTableDecks.add(deck);
        }
      } else {
        cancelTrackedTimeout(tableFlushTimer);
        tableFlushTimer = null;
        cancelTrackedTimeout(tableSettleTimer);
        tableSettleTimer = null;
        pendingTables.clear();
        settleTables.clear();
        balancedTableDecks = new WeakSet<WebElement>();
        dirtyTableDecks = new WeakSet<WebElement>();
        stripBalancedTables();
        syncDomObserver();
      }
    }

    // 4. ZH localization — only run a full-document l10n pass when zhActive actually changes.
    if (zhActiveChanged) {
      cancelTrackedTimeout(initZhTimer);
      initZhTimer = null;
      cancelTrackedTimeout(initZhRetryTimer);
      initZhRetryTimer = null;
      cancelTrackedTimeout(zhFlushTimer);
      zhFlushTimer = null;
      if (nextZhActive) {
        if (!config.uiSurfaceSkin) {
          tagRouteGates(bodyArr, false);
        }
        applyZhUiPatch(bodyArr);
      } else {
        restoreZhUiPatch();
      }
      if (config.uiSurfaceSkin || config.enhancedPickers) {
        const composers = doc.querySelectorAll('[data-testid="message-input-root"]');
        for (let i = 0; i < composers.length; i += 1) {
          const c = composers[i];
          if (c) syncThinkingChipLabels(c);
        }
      }
      syncDomObserver();
    } else if (nextZhActive) {
      if (uiSurfaceChanged && !config.uiSurfaceSkin) {
        tagRouteGates(bodyArr, false);
      }
      if (windowEnabledChanged && config.windowStyle !== "paseo") {
        const staticPanels = Array.from(doc.querySelectorAll('[data-ts-panel-kind="static"]'));
        if (staticPanels.length > 0) applyZhUiPatch(staticPanels);
      }
    }
  };

  // 8. Wire DOM & theme observers cleanly.
  let lastDetachedPruneAt = 0;

  const pruneDetachedReferences = () => {
    const now = Date.now();
    if (now - lastDetachedPruneAt < 15_000) return;
    lastDetachedPruneAt = now;
    if (openedChip && openedChip.isConnected === false) openedChip = undefined;
    if (clickedThinking && clickedThinking.chip.isConnected === false) clickedThinking = undefined;
    for (const [card, entry] of Array.from(slashObservers.entries())) {
      if (card.isConnected === false) {
        entry.observer.disconnect();
        cancelTrackedFrame(entry.frame);
        cancelTrackedTimeout(entry.timer);
        slashObservers.delete(card);
      }
    }
    pruneZhPatchMaps(true);
  };

  const isStreamOrHistoryNoise = (el: WebElement): boolean => {
    // O(1) short-circuit for streaming prose/code spans, terminal output, and ticking working indicator.
    if (
      el.closest(STREAM_PROSE_SEL) ||
      el.closest('[data-testid="terminal-surface"]') ||
      el.matches('[data-testid="turn-working-indicator"]') ||
      el.closest('[data-testid="turn-working-indicator"]')
    ) {
      return true;
    }
    if (
      el.closest('[data-testid="user-message"], [data-testid="assistant-message"]') &&
      !el.closest('[data-ts-part="permission"], [data-testid="question-form-card"], [data-testid="permission-plan-card"]')
    ) {
      return true;
    }
    if (
      el.closest("[data-history-row-id]") &&
      !el.closest(
        '[data-ts-part="permission"], [data-testid="question-form-card"], [data-testid="permission-plan-card"]',
      )
    ) {
      return !(el.matches(TIMELINE_INTERACTIVE_SEL) || Boolean(el.querySelector(TIMELINE_INTERACTIVE_SEL)));
    }
    return false;
  };

  const flushPendingZhOnly = () => {
    zhFlushTimer = null;
    if (disposed || !config.zhUiPatch || config.locale !== "zh") {
      pendingZhRoots.clear();
      return;
    }
    if (pendingZhRoots.size === 0) return;
    const zhOnly = distinctRoots(pendingZhRoots);
    pendingZhRoots.clear();
    if (zhOnly.length > 0) {
      try {
        applyZhUiPatch(zhOnly);
      } catch {
        // Never break host UI rendering on transient DOM mismatch.
      }
    }
    pruneDetachedReferences();
  };

  const scheduleZhFlush = () => {
    if (zhFlushTimer !== null || flushFrameId !== null) return;
    zhFlushTimer = scheduleTimeout(flushPendingZhOnly, ZH_DEBOUNCE_MS);
  };

  const flushPendingMutations = () => {
    flushFrameId = null;
    cancelTrackedTimeout(zhFlushTimer);
    zhFlushTimer = null;
    if (disposed) {
      pendingRoots.clear();
      pendingZhRoots.clear();
      pendingComposerTargets.clear();
      pendingPillTargets.clear();
      pendingDepthTargets.clear();
      pendingOverlayCandidates.clear();
      confirmedOverlayRoots.clear();
      pendingDisclosureTargets.clear();
      pendingDisclosureRoots.clear();
      return;
    }

    // Read phase: evaluate queued overlay candidates in one rAF batch before any DOM writes.
    if (pendingOverlayCandidates.size > 0) {
      if (config.uiSurfaceSkin) {
        for (const el of pendingOverlayCandidates) {
          if (el.isConnected === false) continue;
          try {
            const pos = getComputedStyle(el).position;
            if (pos === "absolute" || pos === "fixed") {
              pendingRoots.add(el);
              confirmedOverlayRoots.add(el);
            }
          } catch {
            // Ignore transient layout read error on detached node.
          }
        }
      }
      pendingOverlayCandidates.clear();
    }

    const depthTargets = Array.from(pendingDepthTargets);
    pendingDepthTargets.clear();
    const composerTargets = distinctRoots(pendingComposerTargets);
    pendingComposerTargets.clear();
    const pillTargets = distinctRoots(pendingPillTargets);
    pendingPillTargets.clear();
    const added = distinctRoots(pendingRoots);
    pendingRoots.clear();
    const zhOnly = distinctRoots(pendingZhRoots);
    pendingZhRoots.clear();
    const disclosureTargets = Array.from(pendingDisclosureTargets);
    pendingDisclosureTargets.clear();
    const disclosureRoots = distinctRoots(pendingDisclosureRoots);
    pendingDisclosureRoots.clear();

    if (depthTargets.length > 0 && config.windowStyle !== "paseo") {
      for (const el of depthTargets) {
        if (el.isConnected === false) continue;
        const depth = String(
          Math.round(Number.parseFloat(el.style.getPropertyValue("padding-left")) / 12) || 0,
        );
        setAttrIfDiff(el, "data-ts-depth", depth);
      }
    }

    if (composerTargets.length > 0 && (config.uiSurfaceSkin || config.enhancedPickers)) {
      try {
        if (config.uiSurfaceSkin) {
          tagComposerControls(composerTargets);
        } else {
          for (const target of composerTargets) {
            const composer = target.closest('[data-testid="message-input-root"]');
            if (composer) syncThinkingChipLabels(composer);
          }
        }
      } catch {
        // Never break host UI rendering on transient DOM mismatch.
      }
    }

    if (pillTargets.length > 0 && config.uiSurfaceSkin) {
      try {
        tagComposerPills(pillTargets);
      } catch {
        // Never break host UI rendering on transient DOM mismatch.
      }
    }

    if (config.uiSurfaceSkin && (disclosureTargets.length > 0 || disclosureRoots.length > 0)) {
      try {
        for (const target of disclosureTargets) {
          syncExpandedDisclosureTarget(target);
        }
        if (disclosureRoots.length > 0) {
          syncExpandedDisclosures(disclosureRoots);
        }
      } catch {
        // Never break host UI rendering on transient DOM mismatch.
      }
    }

    if (added.length > 0) {
      try {
        const settingsOnly = isStrictlyInsideSettings(added);
        tagSurfaceParts(added);
        if (!settingsOnly) {
          decorateProjectTriggers(added);
        }
        decoratePopovers(added);
        if (!settingsOnly) {
          const windowRoots = added.filter((r) => r === doc.body || !isFloatingOverlayOrPortalRoot(r));
          if (windowRoots.length > 0) {
            tagWindowChrome(windowRoots);
            if (config.minimalSidebarFooter || config.hideSchedulesNav) {
              tagSidebarUtilityWrappers(windowRoots);
            }
            if (config.hideHeaderGitButton) {
              tagHeaderGitWrappers(windowRoots);
            }
            if (config.tableAutoBalance) {
              queueMarkdownTablesInRoots(windowRoots, false);
            }
          }
          markVisibleDecksTagged(added);
        }
        if (config.zhUiPatch && config.locale === "zh") {
          if (!config.uiSurfaceSkin && !settingsOnly) {
            tagRouteGates(added, false);
          }
          applyZhUiPatch(added);
        }
      } catch {
        // Never break host UI rendering on transient DOM mismatch.
      } finally {
        confirmedOverlayRoots.clear();
      }
    } else {
      confirmedOverlayRoots.clear();
    }

    if (zhOnly.length > 0 && config.zhUiPatch && config.locale === "zh") {
      try {
        applyZhUiPatch(zhOnly);
      } catch {
        // Never break host UI rendering on transient DOM mismatch.
      }
    }

    pruneDetachedReferences();
  };

  const scheduleFlush = () => {
    if (flushFrameId !== null) return;
    if (typeof requestAnimationFrame === "function") {
      flushFrameId = scheduleFrame(flushPendingMutations);
    } else {
      flushPendingMutations();
    }
  };

  domObserver =
    typeof MutationObserver === "function"
      ? new MutationObserver((records) => {
          if (disposed) return;
          const trackTableRecord = (rec: WebMutationRecord, targetEl: WebElement): boolean => {
            if (!config.tableAutoBalance) return false;
            if (rec.type === "attributes") {
              const targetTid = targetEl.getAttribute("data-testid");
              if (targetTid && targetTid.startsWith("workspace-deck-entry-")) {
                if (!isHiddenDeck(targetEl)) {
                  if (
                    config.tableAutoBalance &&
                    (dirtyTableDecks.has(targetEl) || !balancedTableDecks.has(targetEl))
                  ) {
                    dirtyTableDecks.delete(targetEl);
                    balancedTableDecks.add(targetEl);
                    queueMarkdownTablesInRoots([targetEl], false);
                  }
                }
              }
              return false;
            }
            if (rec.addedNodes.length === 0) return false;
            const tTag = targetEl.tagName?.toUpperCase() ?? "";
            if (TABLE_STRUCT_TAGS.has(tTag)) {
              const tbl = tTag === "TABLE" ? targetEl : targetEl.closest("table");
              if (tbl && tbl.closest(MARKDOWN_TABLE_SCOPE_SEL)) {
                enqueueMarkdownTable(tbl, true);
                return true;
              }
              return false;
            }
            // Fast check addedNodes for TABLE / table-containing wrappers without running closest() on plain prose spans.
            let sawTableCandidate = false;
            for (let i = 0; i < rec.addedNodes.length; i += 1) {
              const node = rec.addedNodes[i] as { nodeType?: number } | null;
              if (node?.nodeType !== 1) continue;
              const el = node as unknown as WebElement;
              const elTag = el.tagName?.toUpperCase() ?? "";
              if (elTag === "TABLE") {
                sawTableCandidate = true;
                if (targetEl.closest(MARKDOWN_TABLE_SCOPE_SEL)) {
                  enqueueMarkdownTable(el, true);
                }
              } else if (
                el.firstElementChild !== null &&
                (elTag === "DIV" || elTag === "SECTION") &&
                el.firstElementChild.tagName?.toUpperCase() === "TABLE"
              ) {
                sawTableCandidate = true;
                if (targetEl.closest(MARKDOWN_TABLE_SCOPE_SEL)) {
                  enqueueMarkdownTable(el.firstElementChild, true);
                }
              }
            }
            return sawTableCandidate;
          };

          const chromeDomActive = Boolean(
            config.uiSurfaceSkin ||
              config.enhancedPickers ||
              config.windowStyle !== "paseo" ||
              config.minimalSidebarFooter ||
              config.hideSchedulesNav ||
              config.hideHeaderGitButton ||
              (config.zhUiPatch && config.locale === "zh"),
          );
          if (!chromeDomActive) {
            if (!config.tableAutoBalance) return;
            for (const rec of records) {
              const t = rec.target as { nodeType?: number; parentElement?: WebElement | null } | null;
              const targetEl = t?.nodeType === 1 ? (t as unknown as WebElement) : t?.parentElement ?? null;
              if (!targetEl) continue;
              if (trackTableRecord(rec, targetEl)) continue;
              if (rec.type === "childList" && rec.addedNodes.length > 0) {
                for (let i = 0; i < rec.addedNodes.length; i += 1) {
                  const node = rec.addedNodes[i] as { nodeType?: number } | null;
                  if (node?.nodeType !== 1) continue;
                  const el = node as unknown as WebElement;
                  if (el.firstElementChild !== null && el.querySelector("table")) {
                    queueMarkdownTablesInRoots([el], false);
                  }
                }
              }
            }
            return;
          }
          let hasSettingsContext: boolean | null = null;
          const checkSettingsContext = () => {
            if (hasSettingsContext === null) {
              hasSettingsContext =
                config.uiSurfaceSkin &&
                Boolean(doc.querySelector(`${SETTINGS_PANE_SEL}, ${SETTINGS_SIDEBAR_SEL}, ${DIALOG_SEL}`));
            }
            return hasSettingsContext;
          };

          const now = Date.now();
          const inPillWindow = now - clickedPillAt < 1800;
          const zhActive = config.zhUiPatch && config.locale === "zh";
          let queuedAny = false;
          let queuedZhOnly = false;

          for (const rec of records) {
            const t = rec.target as { nodeType?: number; parentElement?: WebElement | null } | null;
            const targetEl = t?.nodeType === 1 ? (t as unknown as WebElement) : t?.parentElement ?? null;
            if (!targetEl) continue;

            // --- ATTRIBUTES FAST PATH (O(1) rejects BEFORE any closest() call) ---
            if (rec.type === "attributes") {
              const attrName = rec.attributeName;
              if (!attrName) continue;

              if (attrName === "style" && targetEl.hasAttribute("data-ts-depth")) {
                pendingDepthTargets.add(targetEl);
                queuedAny = true;
                continue;
              }

              if (attrName === "aria-current" || attrName === "aria-selected") {
                if (config.uiSurfaceSkin && targetEl.getAttribute("data-ts-set-nav") === "item") {
                  const isActive =
                    targetEl.getAttribute("aria-current") === "page" ||
                    targetEl.getAttribute("aria-selected") === "true" ||
                    targetEl.getAttribute("data-active") === "true";
                  toggleBoolAttr(targetEl, "data-ts-set-nav-active", isActive);
                } else if (config.enhancedPickers && targetEl.hasAttribute("data-ts-project-row")) {
                  const pop = targetEl.closest(POP_SEL);
                  if (pop) markPickedRows(pop);
                }
                continue;
              }

              if (attrName === "placeholder") {
                if (zhActive) {
                  const tag = targetEl.tagName?.toUpperCase();
                  const curPlaceholder = targetEl.getAttribute("placeholder");
                  if (
                    (tag === "INPUT" || tag === "TEXTAREA") &&
                    curPlaceholder &&
                    translatedPlaceholders.get(targetEl)?.applied !== curPlaceholder &&
                    untranslatedPlaceholders.get(targetEl) !== curPlaceholder &&
                    !targetEl.closest(FAST_ATTR_IGNORE_SEL)
                  ) {
                    pendingZhRoots.add(targetEl);
                    queuedZhOnly = true;
                  }
                }
                continue;
              }

              if (attrName === "aria-label") {
                const tid = targetEl.getAttribute("data-testid");
                if (tid === "agent-thinking-selector") {
                  if (config.uiSurfaceSkin || config.enhancedPickers) {
                    pendingComposerTargets.add(targetEl);
                    queuedAny = true;
                  }
                  continue;
                }
                if (config.windowStyle !== "paseo" && targetEl.tagName?.toUpperCase() === "SVG") {
                  const label = targetEl.getAttribute("aria-label");
                  const letter = label ? FILE_STATUS_MAP[label] : undefined;
                  if (
                    letter &&
                    targetEl.parentElement &&
                    targetEl.closest('[data-testid^="diff-tree-file-"]')
                  ) {
                    setAttrIfDiff(targetEl.parentElement, "data-ts-fs", letter);
                  }
                  continue;
                }
                if (
                  config.uiSurfaceSkin &&
                  isActionButtonEl(targetEl) &&
                  targetEl.closest('[data-ts-part="composer"]')
                ) {
                  pendingComposerTargets.add(targetEl);
                  queuedAny = true;
                }
                continue;
              }

              // RetainedPanel deck visibility toggle (`workspace-deck-entry-*`)
              const targetTid = targetEl.getAttribute("data-testid");
              if (targetTid && targetTid.startsWith("workspace-deck-entry-")) {
                if (!isHiddenDeck(targetEl)) {
                  if (!taggedVisibleDecks.has(targetEl)) {
                    liveWorkspaceDecks.delete(targetEl);
                    pendingRoots.add(targetEl);
                    queuedAny = true;
                  }
                  if (
                    config.tableAutoBalance &&
                    (dirtyTableDecks.has(targetEl) || !balancedTableDecks.has(targetEl))
                  ) {
                    dirtyTableDecks.delete(targetEl);
                    balancedTableDecks.add(targetEl);
                    queueMarkdownTablesInRoots([targetEl], false);
                  }
                }
                continue;
              }

              // O(1) reject non-structural `style` mutations BEFORE any closest() walk
              if (attrName === "style") {
                if (!isRelevantStyleMutationTarget(targetEl, inPillWindow, checkSettingsContext)) {
                  continue;
                }
                const rawStyle = targetEl.getAttribute("style");
                if (rawStyle && PURE_TRANSFORM_STYLE_RE.test(rawStyle)) {
                  continue;
                }
              }

              if (targetEl.closest(FAST_ATTR_IGNORE_SEL)) continue;

              // Stateful visibility/disclosure flip on chrome (e.g., data-state="open", un-hidden panel)
              if (
                zhActive &&
                (attrName === "data-state" ||
                  attrName === "hidden" ||
                  attrName === "aria-hidden" ||
                  attrName === "aria-expanded") &&
                targetEl.getAttribute("aria-hidden") !== "true" &&
                !targetEl.hasAttribute("hidden") &&
                targetEl.getAttribute("data-state") !== "closed" &&
                !targetEl.closest(FAST_STREAM_CHAR_SKIP_SEL) &&
                !targetEl.closest("[data-history-row-id]")
              ) {
                pendingZhRoots.add(targetEl);
                queuedZhOnly = true;
              }

              if (
                config.uiSurfaceSkin &&
                (attrName === "data-state" || attrName === "hidden" || attrName === "aria-hidden") &&
                targetEl.getAttribute("aria-hidden") !== "true" &&
                !targetEl.hasAttribute("hidden") &&
                targetEl.getAttribute("data-state") !== "closed" &&
                !targetEl.hasAttribute(TS_SURFACE_ATTR) &&
                !targetEl.hasAttribute("data-ts-part") &&
                targetEl !== doc.body &&
                isFloatingOverlayOrPortalRoot(targetEl)
              ) {
                pendingRoots.add(targetEl);
                queuedAny = true;
              } else if (
                config.uiSurfaceSkin &&
                (isActionButtonEl(targetEl) || targetEl.getAttribute("data-ts-part") === "stop-agent") &&
                targetEl.closest('[data-ts-part="composer"]')
              ) {
                pendingComposerTargets.add(targetEl);
                queuedAny = true;
              } else if (
                config.uiSurfaceSkin &&
                targetEl !== doc.body &&
                !targetEl.closest(`[data-history-row-id], ${STREAM_PROSE_SEL}`) &&
                checkSettingsContext()
              ) {
                if (targetEl.closest(`${SETTINGS_PANE_SEL}, ${SETTINGS_SIDEBAR_SEL}, ${DIALOG_SEL}`)) {
                  pendingRoots.add(targetEl);
                  queuedAny = true;
                } else if (!targetEl.closest(COMMON_OVERLAY_EXCLUDE_SEL)) {
                  pendingOverlayCandidates.add(targetEl);
                  queuedAny = true;
                }
              } else if (
                config.uiSurfaceSkin &&
                inPillWindow &&
                targetEl !== doc.body &&
                !targetEl.closest(`[data-history-row-id], ${STREAM_PROSE_SEL}`) &&
                !targetEl.closest(COMMON_OVERLAY_EXCLUDE_SEL)
              ) {
                pendingOverlayCandidates.add(targetEl);
                queuedAny = true;
              }
              continue;
            }

            // --- CHILDLIST PATH: Record-level high-frequency noise short-circuits ---
            if (targetEl.closest(OBSERVER_TARGET_IGNORE_SEL)) continue;
            if (trackTableRecord(rec, targetEl)) continue;
            if (targetEl.closest(STREAM_PROSE_SEL)) continue;

            // High-frequency composer pill track (1s elapsed time, tok/s, token count ticks)
            if (targetEl.closest('[data-testid="composer-track-scroll"]')) {
              if (rec.addedNodes.length === 0) continue;
              const nativeTrackHeader = zhActive
                ? targetEl.closest(
                    '[data-testid="subagents-track-header"], [data-testid="background-work"], [data-testid="agent-heartbeats"]',
                  )
                : null;
              if (nativeTrackHeader) {
                pendingZhRoots.add(nativeTrackHeader);
                queuedZhOnly = true;
                continue;
              }
              // Mutations strictly inside any pill button (built-in or already-mounted plugin pill) are pure ticks.
              if (targetEl.closest('[data-ts-part="composer-pill"], button, [role="button"]')) {
                continue;
              }
              for (let i = 0; i < rec.addedNodes.length; i += 1) {
                const node = rec.addedNodes[i] as { nodeType?: number } | null;
                if (node?.nodeType !== 1) continue;
                const el = node as unknown as WebElement;
                if (el.closest(OBSERVER_IGNORE_SEL)) continue;
                if (
                  el.matches(TRACK_OVERLAY_SEL) ||
                  (el.firstElementChild !== null && Boolean(el.querySelector(TRACK_OVERLAY_SEL)))
                ) {
                  pendingRoots.add(el);
                  queuedAny = true;
                } else if (config.uiSurfaceSkin) {
                  pendingPillTargets.add(el);
                  queuedAny = true;
                }
              }
              continue;
            }

            // High-frequency leaf timer/status ticks inside left sidebar (`00:49` -> `00:50`, Cindy/native rows)
            if (
              targetEl.closest(
                `[${TS_WIN_ATTR}="left"], [data-testid="sidebar-project-workspace-list-scroll"], [data-testid="sidebar-status-list-scroll"], [data-testid="plugin-sidebar-view"]`,
              )
            ) {
              if (
                targetEl.closest(
                  '[data-ts-win="ws-title"], [data-testid^="sidebar-workspace-title-"]',
                )
              ) {
                continue;
              }
              if (rec.addedNodes.length === 0) {
                if (rec.removedNodes.length > 0) {
                  if (config.minimalSidebarFooter) {
                    for (let i = 0; i < rec.removedNodes.length; i += 1) {
                      const remNode = rec.removedNodes[i] as { nodeType?: number } | null;
                      if (remNode?.nodeType !== 1) continue;
                      const remEl = remNode as unknown as WebElement;
                      if (
                        remEl.matches(
                          '[data-cindy-sidebar="1"], [data-testid="plugin-sidebar-view"], [data-testid="sidebar-archived"], [data-testid="sidebar-schedules"], [data-testid="sidebar-add-project"]',
                        ) ||
                        Boolean(
                          remEl.querySelector?.(
                            '[data-cindy-sidebar="1"], [data-testid="plugin-sidebar-view"], [data-testid="sidebar-archived"], [data-testid="sidebar-schedules"], [data-testid="sidebar-add-project"]',
                          ),
                        )
                      ) {
                        const footerLine = doc.querySelector(
                          '[data-testid="sidebar-footer-bottom-line"]',
                        );
                        if (footerLine) {
                          pendingRoots.add(footerLine);
                          queuedAny = true;
                        }
                        break;
                      }
                    }
                  }
                  if (
                    !targetEl.closest(
                      '[data-testid^="sidebar-workspace-"], [data-testid^="sidebar-project-row-"]',
                    )
                  ) {
                    scheduleZhDisconnectedPrune();
                  }
                }
                continue;
              }
              const inSidebarRow = Boolean(
                targetEl.closest('[data-testid^="sidebar-workspace-"], [data-testid^="sidebar-project-row-"]'),
              );
              for (let i = 0; i < rec.addedNodes.length; i += 1) {
                const node = rec.addedNodes[i] as { nodeType?: number } | null;
                if (node?.nodeType === 3) {
                  if (!zhActive || inSidebarRow) continue;
                  const textNode = node as unknown as WebNode;
                  const textVal = textNode.nodeValue ?? "";
                  if (
                    !textVal ||
                    textVal.length > 320 ||
                    !HAS_ASCII_WORD_RE.test(textVal) ||
                    SIDEBAR_TIMER_TEXT_RE.test(textVal) ||
                    translatedTextNodes.get(textNode)?.applied === textVal ||
                    untranslatedTextNodes.get(textNode) === textVal
                  ) {
                    continue;
                  }
                  pendingZhRoots.add(targetEl);
                  queuedZhOnly = true;
                  continue;
                }
                if (node?.nodeType === 1) {
                  const el = node as unknown as WebElement;
                  if (
                    config.minimalSidebarFooter &&
                    !lastCindySidebarForFooter &&
                    (el.matches('[data-cindy-sidebar="1"], [data-testid="plugin-sidebar-view"]') ||
                      (el.firstElementChild !== null &&
                        Boolean(
                          el.querySelector?.(
                            '[data-cindy-sidebar="1"], [data-testid="plugin-sidebar-view"]',
                          ),
                        )))
                  ) {
                    const footerLine = doc.querySelector(
                      '[data-testid="sidebar-footer-bottom-line"]',
                    );
                    if (footerLine) {
                      pendingRoots.add(footerLine);
                      queuedAny = true;
                    }
                  }
                  if (el.closest(OBSERVER_IGNORE_SEL)) continue;
                  if (isSidebarLeafTick(el)) {
                    if (zhActive && !inSidebarRow && el.tagName?.toUpperCase() !== "SVG") {
                      const txt = el.textContent ?? "";
                      if (
                        txt.length > 0 &&
                        txt.length <= 320 &&
                        HAS_ASCII_WORD_RE.test(txt) &&
                        !SIDEBAR_TIMER_TEXT_RE.test(txt)
                      ) {
                        pendingZhRoots.add(el);
                        queuedZhOnly = true;
                      }
                    }
                    continue;
                  }
                  pendingRoots.add(el);
                  queuedAny = true;
                }
              }
              continue;
            }

            if (rec.removedNodes.length > 0) {
              if (config.minimalSidebarFooter && lastCindySidebarForFooter) {
                for (let i = 0; i < rec.removedNodes.length; i += 1) {
                  const remNode = rec.removedNodes[i] as { nodeType?: number } | null;
                  if (remNode?.nodeType !== 1) continue;
                  const remEl = remNode as unknown as WebElement;
                  if (
                    remEl.matches(
                      '[data-cindy-sidebar="1"], [data-testid="plugin-sidebar-view"]',
                    ) ||
                    (remEl.firstElementChild !== null &&
                      Boolean(
                        remEl.querySelector?.(
                          '[data-cindy-sidebar="1"], [data-testid="plugin-sidebar-view"]',
                        ),
                      ))
                  ) {
                    const footerLine = doc.querySelector(
                      '[data-testid="sidebar-footer-bottom-line"]',
                    );
                    if (footerLine) {
                      pendingRoots.add(footerLine);
                      queuedAny = true;
                    }
                    break;
                  }
                }
              }
              scheduleZhDisconnectedPrune();
            }

            if (config.uiSurfaceSkin) {
              // O(1) disclosure expand/collapse tracking (covers both added & removed detail divs).
              const targetTid = targetEl.getAttribute("data-testid");
              if (targetTid === "tool-call-group" || targetTid === "tool-call-badge") {
                pendingDisclosureTargets.add(targetEl);
                queuedAny = true;
              } else {
                const fc = targetEl.firstElementChild;
                if (fc?.getAttribute("data-testid") === "turn-summary") {
                  pendingDisclosureTargets.add(fc);
                  queuedAny = true;
                } else if (
                  targetEl.children.length <= 3 &&
                  targetEl.lastElementChild?.getAttribute("data-testid") === "turn-summary"
                ) {
                  pendingDisclosureTargets.add(targetEl.lastElementChild);
                  queuedAny = true;
                }
              }
            }

            if (rec.addedNodes.length === 0) continue;

            // Skip work inside hidden RetainedPanel background workspaces; mark dirty so reveal tags them once.
            const enclosingDeck = targetEl.closest(DECK_SEL);
            if (enclosingDeck && isHiddenDeck(enclosingDeck)) {
              let markedChrome = false;
              let markedTable = !config.tableAutoBalance || dirtyTableDecks.has(enclosingDeck);
              for (let i = 0; i < rec.addedNodes.length; i += 1) {
                const node = rec.addedNodes[i] as { nodeType?: number } | null;
                if (node?.nodeType === 1) {
                  const el = node as unknown as WebElement;
                  if (el.closest(OBSERVER_IGNORE_SEL)) continue;
                  if (!markedTable && (el.tagName?.toUpperCase() === "TABLE" || (el.firstElementChild !== null && Boolean(el.querySelector("table"))))) {
                    dirtyTableDecks.add(enclosingDeck);
                    markedTable = true;
                  }
                  if (!markedChrome && !isStreamOrHistoryNoise(el)) {
                    taggedVisibleDecks.delete(enclosingDeck);
                    liveWorkspaceDecks.delete(enclosingDeck);
                    markedChrome = true;
                  }
                  if (markedChrome && markedTable) break;
                }
              }
              continue;
            }

            for (let i = 0; i < rec.addedNodes.length; i += 1) {
              const node = rec.addedNodes[i] as { nodeType?: number } | null;
              if (node?.nodeType === 3) {
                if (!zhActive) continue;
                const textNode = node as unknown as WebNode;
                const textVal = textNode.nodeValue ?? "";
                if (
                  !textVal ||
                  textVal.length > 320 ||
                  !HAS_ASCII_WORD_RE.test(textVal) ||
                  SIDEBAR_TIMER_TEXT_RE.test(textVal) ||
                  translatedTextNodes.get(textNode)?.applied === textVal ||
                  untranslatedTextNodes.get(textNode) === textVal ||
                  targetEl.closest(FAST_STREAM_CHAR_SKIP_SEL)
                ) {
                  continue;
                }
                if (
                  targetEl.closest("[data-history-row-id]") &&
                  !targetEl.closest('[data-testid="turn-summary"]')
                ) {
                  continue;
                }
                pendingZhRoots.add(targetEl);
                queuedZhOnly = true;
                continue;
              }
              if (node?.nodeType === 1) {
                const el = node as unknown as WebElement;
                if (
                  config.minimalSidebarFooter &&
                  !lastCindySidebarForFooter &&
                  (el.matches('[data-cindy-sidebar="1"], [data-testid="plugin-sidebar-view"]') ||
                    (el.firstElementChild !== null &&
                      Boolean(
                        el.querySelector?.(
                          '[data-cindy-sidebar="1"], [data-testid="plugin-sidebar-view"]',
                        ),
                      )))
                ) {
                  const footerLine = doc.querySelector(
                    '[data-testid="sidebar-footer-bottom-line"]',
                  );
                  if (footerLine) {
                    pendingRoots.add(footerLine);
                    queuedAny = true;
                  }
                }
                if (el.closest(OBSERVER_IGNORE_SEL)) continue;
                if (!isStreamOrHistoryNoise(el)) {
                  pendingRoots.add(el);
                  queuedAny = true;
                } else if (!el.closest(STREAM_PROSE_SEL)) {
                  const inMessage = Boolean(
                    el.closest('[data-testid="user-message"], [data-testid="assistant-message"]'),
                  );
                  if (
                    config.tableAutoBalance &&
                    el.firstElementChild !== null &&
                    !el.closest('[data-testid="user-message"], [data-testid="terminal-surface"]') &&
                    el.querySelector("table")
                  ) {
                    queueMarkdownTablesInRoots([el], false);
                  }
                  if (!inMessage) {
                    const isWorking = el.matches('[data-testid="turn-working-indicator"]');
                    if (config.uiSurfaceSkin && !isWorking) {
                      if (
                        el.tagName === "DIV" &&
                        el.previousElementSibling?.getAttribute("data-testid") === "turn-summary"
                      ) {
                        pendingDisclosureTargets.add(el.previousElementSibling);
                        queuedAny = true;
                      }
                      if (el.matches(DISCLOSURE_SEL)) {
                        pendingDisclosureTargets.add(el);
                        queuedAny = true;
                      } else if (el.firstElementChild && el.querySelector(DISCLOSURE_SEL)) {
                        pendingDisclosureRoots.add(el);
                        queuedAny = true;
                      }
                    }
                    if (
                      zhActive &&
                      (isWorking ||
                        el.matches(ZH_TIMELINE_BADGE_SEL) ||
                        (el.firstElementChild !== null &&
                          Boolean(el.querySelector(ZH_TIMELINE_BADGE_SEL))))
                    ) {
                      pendingZhRoots.add(el);
                      queuedZhOnly = true;
                    }
                  }
                }
              }
            }
          }

          if (queuedAny) {
            scheduleFlush();
          } else if (queuedZhOnly) {
            scheduleZhFlush();
          }
        })
      : null;

  const isStylesheetHeadNode = (node: unknown): boolean => {
    const el = node as {
      nodeType?: number;
      tagName?: string;
      getAttribute?: (name: string) => string | null;
    } | null;
    if (!el || el.nodeType !== 1) return false;
    const tag = el.tagName?.toUpperCase();
    if (tag === "STYLE") return true;
    if (tag === "LINK") {
      const rel = (el.getAttribute?.("rel") ?? "").toLowerCase();
      return !rel || rel.split(/\s+/).includes("stylesheet");
    }
    return false;
  };

  const isIgnoredStyleMutation = (rec: WebMutationRecord): boolean => {
    if (rec.type === "attributes") return false;
    const t = rec.target as {
      id?: string;
      tagName?: string;
      parentElement?: { id?: string; tagName?: string } | null;
    } | null;
    if (t?.id && IGNORED_STYLE_IDS.has(t.id)) return true;
    if (t?.parentElement?.id && IGNORED_STYLE_IDS.has(t.parentElement.id)) return true;

    if (rec.type === "characterData") {
      // Ignore <title> and any non-<style> text updates inside <head>.
      return t?.parentElement?.tagName?.toUpperCase() !== "STYLE";
    }

    if (rec.type === "childList") {
      if (t !== doc.head) {
        // Ignore child mutations inside <title>, <script>, <meta>, etc.
        return t?.tagName?.toUpperCase() !== "STYLE";
      }
      if (rec.addedNodes.length === 0 && rec.removedNodes.length === 0) return true;
      for (let i = 0; i < rec.addedNodes.length; i += 1) {
        const n = rec.addedNodes[i] as { id?: string } | null;
        if (isStylesheetHeadNode(n) && (!n?.id || !IGNORED_STYLE_IDS.has(n.id))) {
          return false;
        }
      }
      for (let i = 0; i < rec.removedNodes.length; i += 1) {
        const n = rec.removedNodes[i] as { id?: string } | null;
        if (isStylesheetHeadNode(n) && (!n?.id || !IGNORED_STYLE_IDS.has(n.id))) {
          return false;
        }
      }
      return true;
    }

    return false;
  };

  const scheduleThemeSync = () => {
    if (disposed || themeSyncFrameId !== null || themeSyncMicrotaskQueued) return;
    // During startup, run on a microtask so --ts-* updates in the exact same frame React commits addTheme().
    if (Date.now() - startedAt < STARTUP_MICROTASK_WINDOW_MS) {
      themeSyncMicrotaskQueued = true;
      enqueueMicrotask(() => {
        themeSyncMicrotaskQueued = false;
        if (!disposed) syncThemeVars(true);
      });
      return;
    }
    if (typeof requestAnimationFrame === "function") {
      themeSyncFrameId = scheduleFrame(() => {
        themeSyncFrameId = null;
        if (!disposed) syncThemeVars(true);
      });
    } else {
      syncThemeVars(true);
    }
  };

  const onThemeMutation = () => {
    scheduleThemeSync();
  };

  const themeObserver =
    typeof MutationObserver === "function"
      ? new MutationObserver((records) => {
          if (records.every(isIgnoredStyleMutation)) return;
          scheduleThemeSync();
        })
      : null;

  themeObserver?.observe(doc.documentElement, {
    attributes: true,
    attributeFilter: ["class"],
  });
  themeObserver?.observe(doc.head, {
    childList: true,
    subtree: true,
    characterData: true,
  });

  const colorSchemeMedia =
    typeof matchMedia === "function" ? matchMedia("(prefers-color-scheme: dark)") : null;
  colorSchemeMedia?.addEventListener("change", onThemeMutation);

  const syncDocumentHidden = () => {
    if (disposed) return;
    if (doc.hidden) {
      setAttrIfDiff(doc.documentElement, HIDDEN_DOC_ATTR, "1");
    } else {
      doc.documentElement.removeAttribute(HIDDEN_DOC_ATTR);
    }
  };
  doc.addEventListener("visibilitychange", syncDocumentHidden);
  syncDocumentHidden();

  doc.addEventListener("pointerdown", onDocumentPointerDown, true);
  doc.addEventListener("keydown", onDocumentKeyDown, true);
  doc.addEventListener("focusin", onDocumentFocusIn, true);
  doc.addEventListener("focusout", onDocumentFocusOut, true);
  doc.addEventListener("click", onDocumentClick, true);
  syncChromeStylesAndPass(null);

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    animatePatchState.active = false;
    animatePatchState.uiSurfaceSkin = false;

    const safeCleanup = (fn: () => void) => {
      try {
        fn();
      } catch {
        // Isolate cleanup failures so remaining resources still tear down cleanly.
      }
    };

    safeCleanup(() => {
      cancelTrackedFrame(initPassFrameId);
      initPassFrameId = null;
      cancelTrackedFrame(flushFrameId);
      flushFrameId = null;
      cancelTrackedFrame(themeSyncFrameId);
      themeSyncFrameId = null;
      cancelTrackedTimeout(initVarsFallbackTimer);
      initVarsFallbackTimer = null;
      cancelTrackedTimeout(initZhTimer);
      initZhTimer = null;
      cancelTrackedTimeout(initZhRetryTimer);
      initZhRetryTimer = null;
      cancelTrackedTimeout(zhFlushTimer);
      zhFlushTimer = null;
      cancelTrackedTimeout(zhPruneTimer);
      zhPruneTimer = null;
      cancelTrackedTimeout(tableFlushTimer);
      tableFlushTimer = null;
      cancelTrackedTimeout(tableSettleTimer);
      tableSettleTimer = null;
      cancelCssGuardFrame(CHROME_SURFACE_STYLE_ID);
      cancelCssGuardFrame(CHROME_PICKER_STYLE_ID);
      cancelCssGuardFrame(CHROME_WINDOW_STYLE_ID);
      for (const id of trackedTimers) clearTimeout(id);
      trackedTimers.clear();
      if (typeof cancelAnimationFrame === "function") {
        for (const id of trackedFrames) cancelAnimationFrame(id);
      }
      trackedFrames.clear();
    });
    pendingRoots.clear();
    pendingZhRoots.clear();
    pendingTables.clear();
    settleTables.clear();
    pendingComposerTargets.clear();
    pendingPillTargets.clear();
    pendingDepthTargets.clear();
    pendingOverlayCandidates.clear();
    confirmedOverlayRoots.clear();
    pendingDisclosureTargets.clear();
    pendingDisclosureRoots.clear();
    safeCleanup(() => {
      domObserver?.disconnect();
      domObserverAttached = false;
    });
    safeCleanup(() => themeObserver?.disconnect());
    safeCleanup(() => colorSchemeMedia?.removeEventListener("change", onThemeMutation));
    safeCleanup(() => doc.removeEventListener("visibilitychange", syncDocumentHidden));
    safeCleanup(() => doc.removeEventListener("pointerdown", onDocumentPointerDown, true));
    safeCleanup(() => doc.removeEventListener("keydown", onDocumentKeyDown, true));
    safeCleanup(() => doc.removeEventListener("focusin", onDocumentFocusIn, true));
    safeCleanup(() => doc.removeEventListener("focusout", onDocumentFocusOut, true));
    safeCleanup(() => doc.removeEventListener("click", onDocumentClick, true));
    safeCleanup(restoreZhUiPatch);
    safeCleanup(clearSlashObservers);
    safeCleanup(() => {
      if (elemProto && typeof origAnimate === "function" && elemProto.animate === patchedAnimateFn) {
        elemProto.animate = origAnimate;
      }
    });
    safeCleanup(() => {
      doc.getElementById(LEGACY_CHROME_STYLE_ID)?.remove();
      doc.getElementById(CHROME_SURFACE_STYLE_ID)?.remove();
      doc.getElementById(CHROME_PICKER_STYLE_ID)?.remove();
      doc.getElementById(CHROME_WINDOW_STYLE_ID)?.remove();
      doc.getElementById(CHROME_QUIET_HEADER_STYLE_ID)?.remove();
      doc.getElementById(CHROME_FLAGS_STYLE_ID)?.remove();
      doc.getElementById(FONT_CENTER_STYLE_ID)?.remove();
    });
    safeCleanup(() => {
      const rootStyle = doc.documentElement.style;
      for (const cssVar of ROOT_TS_VARS) {
        rootStyle.removeProperty(cssVar);
      }
    });
    safeCleanup(() => {
      doc.documentElement.removeAttribute("data-ts-window");
      doc.documentElement.removeAttribute("data-ts-hide-chevrons");
      doc.documentElement.removeAttribute("data-ts-quiet-header");
      doc.documentElement.removeAttribute("data-ts-hide-header-git");
      doc.documentElement.removeAttribute("data-ts-minimal-footer");
      if (!doc.querySelector('[data-cindy-sidebar="1"]')) {
        doc.documentElement.removeAttribute(TS_CINDY_SIDEBAR_ATTR);
      }
      doc.documentElement.removeAttribute("data-ts-hide-schedules");
      doc.documentElement.removeAttribute("data-ts-lang");
      doc.documentElement.removeAttribute("data-ts-pointer-focus-ring");
      doc.documentElement.removeAttribute(HIDDEN_DOC_ATTR);
    });
    safeCleanup(() => {
      for (const el of Array.from(doc.querySelectorAll("[data-ts-default], [data-ts-desc]"))) {
        el.remove();
      }
    });
    safeCleanup(() => {
      stripStampedTitles();
      stripBalancedTables();
      stripAttributes([
        ...SURFACE_TS_ATTRS,
        ...PICKER_TS_ATTRS,
        ...WINDOW_TS_ATTRS,
        ...SIDEBAR_UTILITY_TS_ATTRS,
        TS_HEADER_GIT_WRAP_ATTR,
        POINTER_FOCUS_ATTR,
        ZH_PICKER_ATTR,
      ]);
    });
    safeCleanup(() => {
      if (Reflect.get(doc, CHROME_OWNER_KEY) === dispose) {
        Reflect.deleteProperty(doc, CHROME_OWNER_KEY);
      }
    });
  };

  Reflect.set(doc, CHROME_OWNER_KEY, dispose);

  return {
    updateConfig(next: ChromeEngineConfig) {
      if (disposed || isSameChromeConfig(config, next)) return;
      const prev = config;
      config = { ...next };
      syncChromeStylesAndPass(prev);
    },
    setProviders(providers: ChromeProviderModels[]) {
      if (disposed) return;
      providerModels = providers;
      if (
        !config.enhancedPickers ||
        !clickedThinking ||
        clickedThinking.chip.isConnected === false ||
        Date.now() - clickedThinking.at >= 5000
      ) {
        return;
      }
      for (const pop of Array.from(doc.querySelectorAll(POP_SEL))) {
        if (pop.querySelector('[data-testid="model-picker"]')) continue;
        const kind = pop.getAttribute(TS_PICKER_ATTR);
        if (kind && kind !== "thinking") continue;
        if (!kind && isProjectPickerPopover(pop)) continue;
        decorateThinkingPopover(pop, clickedThinking.chip);
        if (pop.hasAttribute(TS_PICKER_ATTR)) {
          markPickedRows(pop);
        }
      }
    },
    dispose,
  };
}

export type StudioCenterToastVariant = "default" | "info" | "success" | "warning" | "error";

export interface StudioCenterToastOptions {
  readonly variant?: StudioCenterToastVariant;
  readonly durationMs?: number;
  readonly theme?: PluginTheme | null;
}

const STUDIO_TOAST_ID = "pts-center-toast";
const STUDIO_TOAST_STYLE_ID = "pts-center-toast-styles";
const STUDIO_CENTER_TOAST_ATTR = "data-paseo-center-toast";

const STUDIO_TOAST_ICON_SVGS: Record<"info" | "success" | "warning" | "error", string> = {
  success:
    '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/></svg>',
  info:
    '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>',
  warning:
    '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>',
  error:
    '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="m15 9-6 6"/><path d="m9 9 6 6"/></svg>',
};

const STUDIO_TOAST_CSS = `
#${STUDIO_TOAST_ID} {
  position: fixed;
  z-index: 2147483645;
  left: 50%;
  top: 50%;
  display: inline-flex;
  align-items: center;
  gap: 9px;
  max-width: min(440px, calc(100vw - 48px));
  padding: 11px 18px;
  border-radius: 14px;
  border: 1px solid var(--pts-toast-border, var(--colors-border, rgba(15, 23, 42, 0.12)));
  background-color: var(--pts-toast-bg, var(--ts-raised, var(--colors-surface1, #ffffff)));
  color: var(--pts-toast-fg, var(--ts-fg, var(--colors-foreground, #111827)));
  box-shadow: var(--pts-toast-shadow, 0 14px 36px -6px rgba(15, 23, 42, 0.16), 0 4px 12px -2px rgba(15, 23, 42, 0.08));
  font-family: var(--paseo-ui-font, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", sans-serif);
  font-size: 13.5px;
  font-weight: 500;
  line-height: 1.45;
  box-sizing: border-box;
  pointer-events: none;
  user-select: none;
  -webkit-user-select: none;
  opacity: 0;
  transform: translate3d(-50%, -50%, 0) scale(0.95);
  transition: opacity 150ms cubic-bezier(0.22, 1, 0.36, 1), transform 150ms cubic-bezier(0.22, 1, 0.36, 1);
}
#${STUDIO_TOAST_ID}[data-visible="1"] {
  opacity: 1;
  transform: translate3d(-50%, -50%, 0) scale(1);
}
#${STUDIO_TOAST_ID} .pts-toast-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 18px;
  height: 18px;
  color: var(--pts-toast-accent, var(--colors-status-success, #16a34a));
}
#${STUDIO_TOAST_ID} .pts-toast-icon svg {
  display: block;
  width: 16px;
  height: 16px;
}
#${STUDIO_TOAST_ID} .pts-toast-text {
  min-width: 0;
  word-break: break-word;
}
@media (prefers-reduced-motion: reduce) {
  #${STUDIO_TOAST_ID} {
    transition: none;
    transform: translate3d(-50%, -50%, 0);
  }
}
`;

let studioToastRaf1: number | null = null;
let studioToastRaf2: number | null = null;
let studioToastHideTimer: ReturnType<typeof setTimeout> | null = null;
let studioToastRemoveTimer: ReturnType<typeof setTimeout> | null = null;

function clearStudioToastTimers(): void {
  if (studioToastRaf1 !== null) {
    if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(studioToastRaf1);
    studioToastRaf1 = null;
  }
  if (studioToastRaf2 !== null) {
    if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(studioToastRaf2);
    studioToastRaf2 = null;
  }
  if (studioToastHideTimer !== null) {
    clearTimeout(studioToastHideTimer);
    studioToastHideTimer = null;
  }
  if (studioToastRemoveTimer !== null) {
    clearTimeout(studioToastRemoveTimer);
    studioToastRemoveTimer = null;
  }
}

function parseStudioColorLum(color: string | undefined): number | null {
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

function isStudioDeckHidden(el: WebElement): boolean {
  if (el.isConnected === false) return true;
  if (el.getAttribute("hidden") !== null || el.getAttribute("aria-hidden") === "true") return true;
  const raw = el.getAttribute("style");
  if (
    raw &&
    (/(?:^|;)\s*display\s*:\s*none\b/i.test(raw) ||
      /(?:^|;)\s*visibility\s*:\s*hidden\b/i.test(raw) ||
      /(?:^|;)\s*opacity\s*:\s*0(?:\.0+)?\s*(?:;|$)/i.test(raw))
  ) {
    return true;
  }
  const cs = getComputedStyle(el);
  return Boolean(cs && (cs.display === "none" || cs.visibility === "hidden" || cs.opacity === "0"));
}

function resolveStudioCenterCoords(doc: WebDocument): { left: string; top: string } {
  const g = globalThis as unknown as { innerWidth?: number; innerHeight?: number };
  const vw = typeof g.innerWidth === "number" && g.innerWidth > 0 ? g.innerWidth : 0;
  const vh = typeof g.innerHeight === "number" && g.innerHeight > 0 ? g.innerHeight : 0;
  const decks = Array.from(doc.querySelectorAll('[data-testid^="workspace-deck-entry-"]'));
  for (let i = 0; i < decks.length; i += 1) {
    const deck = decks[i];
    if (isStudioDeckHidden(deck)) continue;
    const rect = deck.getBoundingClientRect();
    if (rect.width < 240 || rect.height < 200) continue;
    if (vw > 0 && (rect.right <= 0 || rect.left >= vw)) continue;
    if (vh > 0 && (rect.bottom <= 0 || rect.top >= vh)) continue;

    let leftEdge = rect.left;
    let rightEdge = rect.right;
    const explorer = deck.querySelector('[data-testid="workspace-explorer-sidebar"]');
    if (explorer && !isStudioDeckHidden(explorer)) {
      const exRect = explorer.getBoundingClientRect();
      if (
        exRect.width >= 160 &&
        exRect.left >= leftEdge + 260 &&
        Math.abs(exRect.right - rightEdge) <= 24
      ) {
        rightEdge = exRect.left;
      }
    }
    if (vw > 0) {
      leftEdge = Math.max(0, leftEdge);
      rightEdge = Math.min(vw, rightEdge);
    }
    const topEdge = vh > 0 ? Math.max(0, rect.top) : rect.top;
    const bottomEdge = vh > 0 ? Math.min(vh, rect.bottom) : rect.bottom;
    if (rightEdge - leftEdge < 200 || bottomEdge - topEdge < 160) continue;
    let cx = Math.round((leftEdge + rightEdge) / 2);
    let cy = Math.round((topEdge + bottomEdge) / 2);
    if (vw > 0) cx = Math.max(32, Math.min(vw - 32, cx));
    if (vh > 0) cy = Math.max(88, Math.min(vh - 48, cy));
    return { left: `${cx}px`, top: `${cy}px` };
  }
  return { left: "50%", top: "50%" };
}

export function showStudioCenterWebToast(
  message: string,
  options?: StudioCenterToastOptions,
): boolean {
  if (!isWebReady() || !document?.body) return false;
  const doc = document;
  const body = doc.body;
  if (!body) return false;

  const rawVariant = options?.variant ?? "info";
  const variant: "info" | "success" | "warning" | "error" =
    rawVariant === "default" ? "info" : rawVariant;
  const theme = options?.theme ?? null;
  const durationMs =
    options?.durationMs ?? (variant === "error" ? 3200 : message.length > 28 ? 2600 : 2100);

  if (!doc.getElementById(STUDIO_TOAST_STYLE_ID)) {
    const host = doc.head ?? body;
    const styleEl = doc.createElement("style");
    styleEl.id = STUDIO_TOAST_STYLE_ID;
    styleEl.setAttribute("data-ts-ignore", "1");
    styleEl.setAttribute("data-pfd-ignore", "1");
    styleEl.setAttribute("data-pcn-ignore", "1");
    styleEl.textContent = STUDIO_TOAST_CSS;
    host.appendChild(styleEl);
  }

  clearStudioToastTimers();

  const others = doc.querySelectorAll(`[${STUDIO_CENTER_TOAST_ATTR}="1"]`);
  for (let i = 0; i < others.length; i += 1) {
    const other = others[i];
    if (other && other.id !== STUDIO_TOAST_ID) {
      other.remove();
    }
  }

  let el = doc.getElementById(STUDIO_TOAST_ID);
  const wasCreated = !el;
  if (!el) {
    el = doc.createElement("div");
    el.id = STUDIO_TOAST_ID;
    el.setAttribute(STUDIO_CENTER_TOAST_ATTR, "1");
    el.setAttribute("data-ts-ignore", "1");
    el.setAttribute("data-pfd-ignore", "1");
    el.setAttribute("data-pcn-ignore", "1");
    el.setAttribute("data-visible", "0");
    const iconSpan = doc.createElement("span");
    iconSpan.setAttribute("class", "pts-toast-icon");
    iconSpan.setAttribute("aria-hidden", "true");
    const textSpan = doc.createElement("span");
    textSpan.setAttribute("class", "pts-toast-text");
    el.appendChild(iconSpan);
    el.appendChild(textSpan);
    body.appendChild(el);
  }

  el.setAttribute("role", variant === "error" ? "alert" : "status");
  el.setAttribute("aria-live", variant === "error" ? "assertive" : "polite");
  el.setAttribute("data-variant", variant);

  const iconEl = el.querySelector(".pts-toast-icon");
  const textEl = el.querySelector(".pts-toast-text");
  if (iconEl) iconEl.innerHTML = STUDIO_TOAST_ICON_SVGS[variant];
  if (textEl) textEl.textContent = message;

  const s0Lum = parseStudioColorLum(theme?.colors.surface0);
  const rootCls = doc.documentElement?.getAttribute("class") ?? "";
  const isDark =
    s0Lum !== null
      ? s0Lum < 0.48
      : /\b(?:dark|darkZinc|darkMidnight|darkClaude|darkGhostty|darkPureBlack|darkNikus|pluginDark)\b/i.test(
          rootCls,
        );
  const bg = theme
    ? isDark
      ? theme.colors.surface1
      : theme.colors.surface0
    : isDark
      ? "var(--ts-control, var(--colors-surface2, #222328))"
      : "var(--ts-raised, var(--colors-surface0, #ffffff))";
  const fg = theme?.colors.foreground || "var(--ts-fg, var(--colors-foreground, #111827))";
  const border = theme
    ? isDark
      ? "rgba(255, 255, 255, 0.13)"
      : theme.colors.border || "rgba(15, 23, 42, 0.1)"
    : "var(--colors-border, rgba(128, 128, 128, 0.28))";
  const shadow = isDark
    ? "0 16px 40px -8px rgba(0, 0, 0, 0.56), 0 4px 12px -2px rgba(0, 0, 0, 0.34)"
    : "0 14px 36px -6px rgba(15, 23, 42, 0.16), 0 4px 12px -2px rgba(15, 23, 42, 0.08)";
  const accent =
    variant === "success"
      ? theme?.colors.statusSuccess || "var(--colors-status-success, #16a34a)"
      : variant === "warning"
        ? theme?.colors.statusWarning || "var(--colors-status-warning, #f59e0b)"
        : variant === "error"
          ? theme?.colors.statusDanger || "var(--colors-status-danger, #ef4444)"
          : theme?.colors.accent || "var(--colors-accent, #3b82f6)";

  el.style.setProperty("--pts-toast-bg", bg);
  el.style.setProperty("--pts-toast-fg", fg);
  el.style.setProperty("--pts-toast-border", border);
  el.style.setProperty("--pts-toast-shadow", shadow);
  el.style.setProperty("--pts-toast-accent", accent);

  const coords = resolveStudioCenterCoords(doc);
  el.style.setProperty("left", coords.left);
  el.style.setProperty("top", coords.top);

  const reveal = () => {
    doc.getElementById(STUDIO_TOAST_ID)?.setAttribute("data-visible", "1");
  };

  if (wasCreated || el.getAttribute("data-visible") !== "1") {
    if (typeof requestAnimationFrame === "function") {
      studioToastRaf1 = requestAnimationFrame(() => {
        studioToastRaf1 = null;
        if (typeof requestAnimationFrame === "function") {
          studioToastRaf2 = requestAnimationFrame(() => {
            studioToastRaf2 = null;
            reveal();
          });
        } else {
          reveal();
        }
      });
    } else {
      reveal();
    }
  }

  studioToastHideTimer = setTimeout(() => {
    studioToastHideTimer = null;
    const current = doc.getElementById(STUDIO_TOAST_ID);
    if (!current) return;
    current.setAttribute("data-visible", "0");
    studioToastRemoveTimer = setTimeout(() => {
      studioToastRemoveTimer = null;
      const stale = doc.getElementById(STUDIO_TOAST_ID);
      if (stale && stale.getAttribute("data-visible") === "0") {
        stale.remove();
      }
    }, 200);
  }, durationMs);
  return true;
}

export function disposeStudioCenterWebToast(): void {
  clearStudioToastTimers();
  if (isWebReady() && document) {
    document.getElementById(STUDIO_TOAST_ID)?.remove();
    document.getElementById(STUDIO_TOAST_STYLE_ID)?.remove();
  }
}

export function disposeWebResources(): void {
  disposeStudioCenterWebToast();
  closeNativeColorPicker();
  removeStudioCss();
  if (isWebReady() && document) {
    document.getElementById(STUDIO_MOTION_STYLE_ID)?.remove();
  }
}
