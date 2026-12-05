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
  TS_EXPANDED_ATTR,
  TS_FOOTER_EXTRA_ATTR,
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
  parentElement: WebElement | null;
  firstElementChild: WebElement | null;
  lastElementChild: WebElement | null;
  previousElementSibling: WebElement | null;
  nextElementSibling: WebElement | null;
  firstChild: { nodeValue: string | null } | null;
  childNodes?: ArrayLike<WebNode>;
  children: ArrayLike<WebElement>;
  style: WebStyleDecl;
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

interface WebDocument {
  documentElement: WebElement;
  head: WebElement;
  body: WebElement;
  hidden?: boolean;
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
const TS_VARS_CACHE_MAX_BYTES = 1024;
const FONT_METRICS_CACHE_KEY = "paseo-theme-studio/font-center-cache/v1";
const FONT_METRICS_CACHE_MAX_ENTRIES = 6;
const HIDDEN_DOC_ATTR = "data-ts-doc-hidden";
const STARTUP_MICROTASK_WINDOW_MS = 2500;
const LEGACY_POLISH_STYLE_ID = "paseo-theme-studio-css";
const LEGACY_CHROME_STYLE_ID = "paseo-theme-studio-chrome";
const CHROME_SURFACE_STYLE_ID = "paseo-theme-studio-surface";
const CHROME_PICKER_STYLE_ID = "paseo-theme-studio-picker";
const CHROME_WINDOW_STYLE_ID = "paseo-theme-studio-window";
const CHROME_QUIET_HEADER_STYLE_ID = "paseo-theme-studio-quiet-header";
const CHROME_FLAGS_STYLE_ID = "paseo-theme-studio-flags";
const FONT_CENTER_STYLE_ID = "paseo-theme-studio-font-center";
const POLISH_SLICE_SPECS: ReadonlyArray<{
  key: keyof StudioPolishCssSlices;
  id: string;
  guardPositionals: boolean;
}> = [
  { key: "explorerBg", id: "paseo-theme-studio-explorer-bg", guardPositionals: false },
  { key: "strongLightInk", id: "paseo-theme-studio-light-ink", guardPositionals: false },
  { key: "subpixel", id: "paseo-theme-studio-subpixel", guardPositionals: false },
  { key: "boldSidebar", id: "paseo-theme-studio-bold-sidebar", guardPositionals: true },
  { key: "crispChat", id: "paseo-theme-studio-crisp-chat", guardPositionals: false },
  { key: "markdown", id: "paseo-theme-studio-markdown", guardPositionals: true },
  { key: "customCss", id: "paseo-theme-studio-custom-css", guardPositionals: true },
];

export const canControlHostAppearance = Platform.OS === "web";

export interface HostAppearanceSnapshot {
  theme: string;
  pluginThemeId: string | null;
  uiFontFamily: string;
  monoFontFamily: string;
  contentFontSize: number;
  codeFontSize: number;
  syntaxTheme: string;
}

export const DEFAULT_HOST_APPEARANCE: HostAppearanceSnapshot = {
  theme: "auto",
  pluginThemeId: null,
  uiFontFamily: "",
  monoFontFamily: "",
  contentFontSize: 15,
  codeFontSize: 12,
  syntaxTheme: "one",
};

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
    cachedAppearanceRaw = raw;
    if (!raw) {
      cachedAppearanceSnapshot = { ...DEFAULT_HOST_APPEARANCE };
      return cachedAppearanceSnapshot;
    }
    const parsed = JSON.parse(raw) as Record<string, unknown> | null;
    if (!parsed || typeof parsed !== "object") {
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
      contentFontSize: readNum(parsed.contentFontSize, DEFAULT_HOST_APPEARANCE.contentFontSize),
      codeFontSize: readNum(parsed.codeFontSize, DEFAULT_HOST_APPEARANCE.codeFontSize),
      syntaxTheme: readStr(parsed.syntaxTheme, "one") || "one",
    };
    return cachedAppearanceSnapshot;
  } catch {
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

export function writeCachedStudioSettings(settings: ThemeStudioSettings): void {
  if (Platform.OS !== "web" || typeof localStorage === "undefined") {
    return;
  }
  try {
    localStorage.setItem(STUDIO_CACHE_KEY, JSON.stringify(settings));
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

function readCachedThemeVarsEntry(
  host: HostAppearanceSnapshot,
  isDarkGuess: boolean,
): CachedThemeVarsEntry | null {
  const map = parseCachedThemeVarsMap();
  const baseKey = host.pluginThemeId ?? host.theme;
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
    const baseKey = host.pluginThemeId ?? host.theme;
    const key = `${baseKey}|${isDarkSurface ? "d" : "l"}`;
    if (host.pluginThemeId) {
      delete map[`${baseKey}|${isDarkSurface ? "l" : "d"}`];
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
    if (!raw || raw.length > 2048) return { hit: false };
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
    localStorage.setItem(FONT_METRICS_CACHE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors.
  }
}

function buildCenteredControlFontCss(): string {
  if (!isWebReady() || !document) return "";
  const font = readHostAppearance().uiFontFamily;
  if (!font || /[;{}\r\n]/.test(font)) return "";
  const primaryName = font.split(",")[0]?.trim().replace(/^["']|["']$/g, "") ?? "";
  if (!primaryName) return "";

  const escapedPrimary = escapeCssString(primaryName);
  const escapedPs = escapeCssString(primaryName.replace(/\s+/g, ""));

  let fix: { ascent: number; descent: number } | undefined;
  const cached = readCachedFontMetrics(font);
  if (cached.hit) {
    fix = cached.fix;
  } else {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext?.("2d", { willReadFrequently: false });
    if (!ctx) return "";

    ctx.font = `100px "${escapedPrimary}"`;
    const measured = ctx.measureText("H");
    const ascent = (measured.fontBoundingBoxAscent ?? 0) / 100;
    const descent = (measured.fontBoundingBoxDescent ?? 0) / 100;
    const capHeight = (measured.actualBoundingBoxAscent ?? 0) / 100;
    if (!(ascent > 0 && descent >= 0 && capHeight > 0)) return "";

    fix = computeCenteredFontMetrics({ ascent, descent, capHeight });
    writeCachedFontMetrics(font, fix);
  }
  if (!fix) return "";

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

  return `${faces.join("\n")}\n:is(${CONTROL_FONT_SELECTORS}) { --paseo-ui-font: "${CENTERED_FONT_FAMILY}", ${font}; }`;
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
    armTimer();
    if (pickRafId !== null && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(pickRafId);
      pickRafId = null;
    }
    pendingHex = null;
    if (/^#[0-9a-f]{6}$/i.test(input.value)) {
      onPick(input.value.toLowerCase());
    }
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

export interface ChromeRailProvider {
  id: string;
  label: string;
  status: "ready" | "loading" | "error" | "unavailable";
  iconSvg?: string;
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
  minimalSidebarFooter: boolean;
  hideSchedulesNav: boolean;
  windowStyle: WindowStyle;
  centerControlFont: boolean;
  pointerFocusRing: boolean;
  zhUiPatch: boolean;
  locale: ResolvedLocale;
}

const filledSvg = (viewBox: string, body: string) =>
  `<svg viewBox="${viewBox}" fill="currentColor">${body}</svg>`;

const PROVIDER_ICONS: Record<string, string> = {
  claude: filledSvg(
    "0 0 24 24",
    '<path fill-rule="evenodd" d="M4.709 15.955l4.72-2.647.08-.23-.08-.128H9.2l-.79-.048-2.698-.073-2.339-.097-2.266-.122-.571-.121L0 11.784l.055-.352.48-.321.686.06 1.52.103 2.278.158 1.652.097 2.449.255h.389l.055-.157-.134-.098-.103-.097-2.358-1.596-2.552-1.688-1.336-.972-.724-.491-.364-.462-.158-1.008.656-.722.881.06.225.061.893.686 1.908 1.476 2.491 1.833.365.304.145-.103.019-.073-.164-.274-1.355-2.446-1.446-2.49-.644-1.032-.17-.619a2.97 2.97 0 01-.104-.729L6.283.134 6.696 0l.996.134.42.364.62 1.414 1.002 2.229 1.555 3.03.456.898.243.832.091.255h.158V9.01l.128-1.706.237-2.095.23-2.695.08-.76.376-.91.747-.492.584.28.48.685-.067.444-.286 1.851-.559 2.903-.364 1.942h.212l.243-.242.985-1.306 1.652-2.064.73-.82.85-.904.547-.431h1.033l.76 1.129-.34 1.166-1.064 1.347-.881 1.142-1.264 1.7-.79 1.36.073.11.188-.02 2.856-.606 1.543-.28 1.841-.315.833.388.091.395-.328.807-1.969.486-2.309.462-3.439.813-.042.03.049.061 1.549.146.662.036h1.622l3.02.225.79.522.474.638-.079.485-1.215.62-1.64-.389-3.829-.91-1.312-.329h-.182v.11l1.093 1.068 2.006 1.81 2.509 2.33.127.578-.322.455-.34-.049-2.205-1.657-.851-.747-1.926-1.62h-.128v.17l.444.649 2.345 3.521.122 1.08-.17.353-.608.213-.668-.122-1.374-1.925-1.415-2.167-1.143-1.943-.14.08-.674 7.254-.316.37-.729.28-.607-.461-.322-.747.322-1.476.389-1.924.315-1.53.286-1.9.17-.632-.012-.042-.14.018-1.434 1.967-2.18 2.945-1.726 1.845-.414.164-.717-.37.067-.662.401-.589 2.388-3.036 1.44-1.882.93-1.086-.006-.158h-.055L4.132 18.56l-1.13.146-.487-.456.061-.746.231-.243 1.908-1.312-.006.006z"/>',
  ),
  codex: filledSvg(
    "0 0 24 24",
    '<path fill-rule="evenodd" d="M21.55 10.004a5.416 5.416 0 00-.478-4.501c-1.217-2.09-3.662-3.166-6.05-2.66A5.59 5.59 0 0010.831 1C8.39.995 6.224 2.546 5.473 4.838A5.553 5.553 0 001.76 7.496a5.487 5.487 0 00.691 6.5 5.416 5.416 0 00.477 4.502c1.217 2.09 3.662 3.165 6.05 2.66A5.586 5.586 0 0013.168 23c2.443.006 4.61-1.546 5.361-3.84a5.553 5.553 0 003.715-2.66 5.488 5.488 0 00-.693-6.497v.001zm-8.381 11.558a4.199 4.199 0 01-2.675-.954c.034-.018.093-.05.132-.074l4.44-2.53a.71.71 0 00.364-.623v-6.176l1.877 1.069c.02.01.033.029.036.05v5.115c-.003 2.274-1.87 4.118-4.174 4.123zM4.192 17.78a4.059 4.059 0 01-.498-2.763c.032.02.09.055.131.078l4.44 2.53c.225.13.504.13.73 0l5.42-3.088v2.138a.068.068 0 01-.027.057L9.9 19.288c-1.999 1.136-4.552.46-5.707-1.51h-.001zM3.023 8.216A4.15 4.15 0 015.198 6.41l-.002.151v5.06a.711.711 0 00.364.624l5.42 3.087-1.876 1.07a.067.067 0 01-.063.005l-4.489-2.559c-1.995-1.14-2.679-3.658-1.53-5.63h.001zm15.417 3.54l-5.42-3.088L14.896 7.6a.067.067 0 01.063-.006l4.489 2.557c1.998 1.14 2.683 3.662 1.529 5.633a4.163 4.163 0 01-2.174 1.807V12.38a.71.71 0 00-.363-.623zm1.867-2.773a6.04 6.04 0 00-.132-.078l-4.44-2.53a.731.731 0 00-.729 0l-5.42 3.088V7.325a.068.068 0 01.027-.057L14.1 4.713c2-1.137 4.555-.46 5.707 1.513.487.833.664 1.809.499 2.757h.001zm-11.741 3.81l-1.877-1.068a.065.065 0 01-.036-.051V6.559c.001-2.277 1.873-4.122 4.181-4.12.976 0 1.92.338 2.671.954-.034.018-.092.05-.131.073l-4.44 2.53a.71.71 0 00-.365.623l-.003 6.173v.002zm1.02-2.168L12 9.25l2.414 1.375v2.75L12 14.75l-2.415-1.375v-2.75z"/>',
  ),
  copilot: filledSvg(
    "0 0 512 416",
    '<path d="M181.33 266.143c0-11.497 9.32-20.818 20.818-20.818 11.498 0 20.819 9.321 20.819 20.818v38.373c0 11.497-9.321 20.818-20.819 20.818-11.497 0-20.818-9.32-20.818-20.818v-38.373zM308.807 245.325c-11.477 0-20.798 9.321-20.798 20.818v38.373c0 11.497 9.32 20.818 20.798 20.818 11.497 0 20.818-9.32 20.818-20.818v-38.373c0-11.497-9.32-20.818-20.818-20.818z"/><path d="M512.002 246.393v57.384c-.02 7.411-3.696 14.638-9.67 19.011C431.767 374.444 344.695 416 256 416c-98.138 0-196.379-56.542-246.33-93.21-5.975-4.374-9.65-11.6-9.671-19.012v-57.384a35.347 35.347 0 016.857-20.922l15.583-21.085c8.336-11.312 20.757-14.31 33.980-14.31 4.988-56.953 16.794-97.604 45.024-127.354C155.194 5.770 226.560 0 256 0c29.441 0 100.807 5.770 154.557 62.722 28.190 29.750 40.036 70.401 45.025 127.354 13.263 0 25.602 2.936 33.958 14.310l15.583 21.127c4.476 6.077 6.878 13.345 6.878 20.880zm-97.666-26.075c-.677-13.058-11.292-18.19-22.338-21.824-11.64 7.309-25.848 10.183-39.46 10.183-14.454 0-41.432-3.47-63.872-25.869-5.667-5.625-9.527-14.454-12.155-24.247a212.902 212.902 0 00-20.469-1.088c-6.098 0-13.099.349-20.551 1.088-2.628 9.793-6.509 18.622-12.155 24.247-22.4 22.4-49.418 25.87-63.872 25.87-13.612 0-27.86-2.855-39.501-10.184-11.005 3.613-21.558 8.828-22.277 21.824-1.17 24.555-1.272 49.11-1.375 73.645-.041 12.318-.082 24.658-.288 36.976.062 7.166 4.374 13.818 10.882 16.774 52.97 24.124 103.045 36.278 149.137 36.278 46.01 0 96.085-12.154 149.014-36.278 6.508-2.956 10.84-9.608 10.881-16.774.637-36.832.124-73.809-1.642-110.62h.041zM107.521 168.97c8.643 8.623 24.966 14.392 42.56 14.392 13.448 0 39.03-2.874 60.156-24.329 9.28-8.951 15.05-31.35 14.413-54.079-.657-18.231-5.769-33.28-13.448-39.665-8.315-7.371-27.203-10.574-48.33-8.644-22.399 2.238-41.267 9.588-50.875 19.833-20.798 22.728-16.323 80.317-4.476 92.492zm130.556-56.008c.637 3.51.965 7.35 1.273 11.517 0 2.875 0 5.77-.308 8.952 6.406-.636 11.847-.636 16.959-.636s10.553 0 16.959.636c-.329-3.182-.329-6.077-.329-8.952.329-4.167.657-8.007 1.294-11.517-6.735-.637-12.812-.965-17.924-.965s-11.21.328-17.924.965zm49.275-8.008c-.637 22.728 5.133 45.128 14.413 54.08 21.105 21.454 46.708 24.328 60.155 24.328 17.596 0 33.918-5.769 42.561-14.392 11.847-12.175 16.322-69.764-4.476-92.492-9.608-10.245-28.476-17.595-50.875-19.833-21.127-1.93-40.015 1.273-48.33 8.644-7.679 6.385-12.791 21.434-13.448 39.665z"/>',
  ),
  opencode: filledSvg(
    "96 64 288 384",
    '<path d="M320 224V352H192V224H320Z" opacity="0.4"/><path fill-rule="evenodd" clip-rule="evenodd" d="M384 416H128V96H384V416ZM320 160H192V352H320V160Z"/>',
  ),
  pi: filledSvg(
    "100 100 600 600",
    '<path fill-rule="evenodd" d="M165.29 165.29 H517.36 V400 H400 V517.36 H282.65 V634.72 H165.29 Z M282.65 282.65 V400 H400 V282.65 Z"/><path d="M517.36 400 H634.72 V634.72 H517.36 Z"/>',
  ),
  omp: filledSvg("4 4 56 56", '<path d="M10 14h44v9H43v33h-9V23h-9v22h-9V23H10z"/>'),
};

const strokeSvg = (paths: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
const BOT_ICON = strokeSvg(
  '<path d="M12 8V4H8"/><rect width="16" height="12" x="4" y="8" rx="2"/><path d="M2 14h2"/><path d="M20 14h2"/><path d="M15 13v2"/><path d="M9 13v2"/>',
);
const BOOKMARK_ICON = strokeSvg('<path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/>');
const LOADER_ICON = strokeSvg('<path d="M21 12a9 9 0 1 1-6.219-8.56"/>');
const ALERT_ICON = strokeSvg(
  '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
);

const MONO_FALLBACK = "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
const CLEAR_BG = "rgba(0, 0, 0, 0)";
const POP_SEL = '[data-testid="combobox-desktop-container"]';
const MODEL_POP_SEL = `${POP_SEL}[${TS_PICKER_ATTR}="models"]`;
const PROJECT_TRIGGER_SEL = '[data-testid="new-workspace-project-picker-trigger"]';
const PROJECT_SEARCH_PLACEHOLDER_RE = /search\s+projects|搜索项目|搜索\s*project/i;
const SHORTCUT_KEYCAP_CHAR_RE = /[⌘⌥⇧⌃⏎⌫⎋]/;
const MODEL_ROW_SEL = '[data-testid^="model-row-"]';
const PICKER_ROW_SEL = `:is([data-combobox-option-index] > button, ${MODEL_ROW_SEL})`;
const BACK_SEL = '[data-testid="sheet-header-back"]';
const SETTINGS_BTN_SEL = '[data-testid^="selector-header-settings-"]';
const CHIPS_SEL =
  '[data-testid="combined-model-selector"], [data-testid="agent-thinking-selector"], [data-testid="mode-control"]';
const PILL_EXCLUDE_ANCESTOR_SEL =
  '[data-ts-part="composer"], [data-ts-part="queued"], [data-testid="composer-autocomplete-popover"], [data-ts-part="permission"], [data-testid="question-form-card"], [data-testid="permission-plan-card"], [data-ts-surface], [data-ts-part="plugin-popover"], [role="dialog"], [role="menu"], [role="listbox"], [data-history-row-id], [data-testid="subagents-track-header-panel"], [data-testid="agent-task-list-header-panel"], [data-testid="background-work-panel"], [data-testid="parent-agent-callout"], [data-testid="agent-timeline-sync-error"]';
const PILL_BUILTIN_SEL =
  '[data-testid="subagents-track-header"], [data-testid="agent-task-list-header"], [data-testid="background-work"], [data-testid="composer-diff-stat-pill"], [data-testid="composer-parent-agent-pill"], [data-testid="scroll-to-bottom-button"], [data-testid="parent-agent-callout-open"], [data-testid*="attachment"], [data-ts-part="primary"], [data-ts-part="secondary"], [data-ts-part="chip"]';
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
  "#pms-floating-context-menu",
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
  "#pms-floating-context-menu",
  "#ptb-context-menu",
  "#ptb-quick-toast",
  "[data-pms-glow]",
  "[data-pwp-spin]",
  "#paseo-cindy-ui-context-menu",
  '[data-cindy-model-popover="1"]',
  '[data-cindy-breathing="1"]',
  '[data-psi-turn-actions="1"]',
].join(", ");
const PURE_TRANSFORM_STYLE_RE =
  /^\s*(?:(?:transform|-webkit-transform|will-change|transform-origin|top|height|opacity)\s*:[^;]+;?\s*)+$/i;
const DOM_OBSERVER_ATTR_FILTER = [
  "class",
  "style",
  "hidden",
  "aria-hidden",
  "aria-expanded",
  "aria-current",
  "aria-selected",
  "aria-label",
  "data-state",
];
const NATIVE_FALLBACK_HEADER_PANEL_SEL = [
  '[data-testid="sessions-search-input"]',
  '[data-testid="schedules-list"]',
  '[data-testid="schedules-table"]',
  '[data-testid="schedules-empty"]',
  '[data-testid="sessions-empty"]',
].join(", ");
const COMMON_OVERLAY_EXCLUDE_SEL =
  `[data-ts-part="composer"], [data-ts-part="queued"], [data-testid="composer-autocomplete-popover"], [data-ts-part="permission"], [data-testid="question-form-card"], [data-testid="permission-plan-card"], [data-testid="settings-detail-pane"], nav[data-testid="settings-sidebar"], [role="dialog"], [role="tooltip"], [data-ts-picker], [data-ts-part="host-menu"], [data-ts-setting-menu], [data-testid="combobox-desktop-container"], [data-testid="command-center-panel"], [data-testid="workspace-hover-card"], [data-testid="chat-outline-preview"], [data-testid="context-window-details"], [data-testid="turn-metrics-details"], [data-testid="subagents-track-header-panel"], [data-testid="agent-task-list-header-panel"], [data-testid="background-work-panel"], [data-history-row-id], ${EXTERNAL_PLUGIN_EXCLUDE_SEL}`;
const PLUGIN_POPOVER_EXCLUDE_SEL = `${COMMON_OVERLAY_EXCLUDE_SEL}, [role="menu"], [role="listbox"], [data-ts-surface], [data-ts-part="menu"]`;
const SETTINGS_PORTAL_EXCLUDE_SEL = `${COMMON_OVERLAY_EXCLUDE_SEL}, [data-ts-part="plugin-popover"]`;
const TEXT_INPUT_SEL =
  'textarea, input:not([type]), input[type="text"], input[type="search"], input[type="url"], input[type="email"], input[type="password"], input[type="number"]';
const STREAM_PROSE_SEL = ".enrm-text, [data-bcblock]";
const FAST_STREAM_CHAR_SKIP_SEL =
  '.enrm-text, [data-testid="assistant-message"], [data-testid="terminal-surface"]';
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
  "data-ts-count",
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
  ...POLISH_SLICE_SPECS.map((s) => s.id),
  "pfd-file-dock-styles",
  "pcn-chat-navigator-styles",
  "pms-cmux-glow-ring-styles",
  "ptb-board-styles",
  "pwp-spinner-styles",
  "paseo-cindy-ui-web-style",
  "paseo-cindy-ui-deleted-history-style",
  "psi-turn-actions-styles",
]);
const DISCLOSURE_SEL =
  '[data-testid="tool-call-group"], [data-testid="tool-call-badge"], [data-testid="turn-summary"]';
const SIDEBAR_FOOTER_HIDDEN_SEL =
  '[data-testid="sidebar-usage-icon"], [data-testid="sidebar-hosts-trigger"], [data-testid="sidebar-help"]';
const SIDEBAR_FOOTER_KEPT_SEL =
  '[data-testid="sidebar-add-project"], [data-testid="sidebar-settings"]';
const SETTINGS_PANE_SEL = '[data-testid="settings-detail-pane"]';
const SETTINGS_SIDEBAR_SEL = 'nav[data-testid="settings-sidebar"]';
const DIALOG_SEL = '[role="dialog"]';
const PRESERVE_SEL = '[data-testid="theme-studio-preserve"]';
const DECK_SEL = '[data-testid^="workspace-deck-entry-"]';
const EXPLORER_SEL = '[data-testid="workspace-explorer-sidebar"]';
const REPO_SEL = '[data-testid="changes-repository-header"]';
const SLASH_SEL = '[data-testid="composer-autocomplete-popover"]';
const BG_PANEL_SEL = '[data-testid="background-work-panel"]';
const OUTLINE_PREVIEW_SEL = '[data-testid="chat-outline-preview"]';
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
  '[data-testid="sessions-empty"]',
  '[data-testid="schedules-empty"]',
  '[data-ts-panel-kind="static"]',
  '[data-testid="open-project-submit"]',
  '[data-testid="open-project-import-session"]',
  '[data-testid="open-project-setup-providers"]',
  '[data-testid="open-project-pair-device"]',
  '[data-testid^="community-links-"]',
  '[data-ts-part="route-gate"]',
  '[data-testid="workspace-loading"]',
  '[data-testid="message-input-root"]',
  '[data-testid="turn-working-indicator"]',
  '[data-testid="turn-summary"]',
  '[data-testid="background-work"]',
  '[data-testid="background-work-panel"]',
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
  "textarea",
  '[contenteditable="true"]',
  '[data-testid="user-message"]',
  '[data-testid="assistant-message"]',
  '[data-testid="terminal-surface"]',
  '[data-testid^="sidebar-workspace-title-"]',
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
  "[data-pfd-chip]",
  "[data-pfd-ignore]",
  "[data-pfd-frame]",
  '[data-testid="pfd-preview-body"]',
  '[data-testid="composer-track-scroll"]',
  '[data-ts-part="plugin-popover"]',
  "[data-ptb-root]",
  "#pms-floating-context-menu",
  "#ptb-context-menu",
  "#ptb-quick-toast",
  "#pcn-sticky-prompt-bar",
  "#paseo-cindy-ui-context-menu",
  '[data-cindy-model-popover="1"]',
  '[data-cindy-breathing="1"]',
  '[data-psi-turn-actions="1"]',
].join(", ");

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

function escapeHtml(s: string): string {
  return s.replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch] ?? ch);
}

function safeInlineSvg(svg?: string): string | undefined {
  return svg &&
    /^<svg[\s>]/.test(svg) &&
    !/<(?:script|foreignObject|iframe)(?:[\s/>]|$)|\son\w+\s*=|javascript\s*:/i.test(svg)
    ? svg
    : undefined;
}

function iconForProvider(p: ChromeRailProvider): string {
  return PROVIDER_ICONS[p.id] ?? safeInlineSvg(p.iconSvg) ?? BOT_ICON;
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
  // Menu surfaces (including DropdownMenu/MenuSurface, workspace ⋮ menu & background tasks panel)
  ['[data-menu-surface="true"]', (el) => el, "menu"],
  [
    '[role="menuitem"]',
    (el) =>
      el.closest(
        '[data-menu-surface="true"], [role="menu"], [data-testid="workspace-hover-card"], [data-testid="subagents-track-header-panel"], [data-testid="agent-task-list-header-panel"], [data-testid="background-work-panel"]',
      ),
    "menu",
  ],
  [BG_PANEL_SEL, (el) => el, "menu"],
  [`${MODEL_ROW_SEL} > div > div:nth-child(2)`, (el) => el, "model-text"],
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
  [
    '[data-testid="sidebar-global-new-workspace"]',
    (el) => el.parentElement?.parentElement?.parentElement,
    "nav",
  ],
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
  setProviders(providers: ChromeRailProvider[]): void;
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
    a.minimalSidebarFooter === b.minimalSidebarFooter &&
    a.hideSchedulesNav === b.hideSchedulesNav &&
    a.windowStyle === b.windowStyle &&
    a.centerControlFont === b.centerControlFont &&
    a.pointerFocusRing === b.pointerFocusRing &&
    a.zhUiPatch === b.zhUiPatch &&
    a.locale === b.locale
  );
}

export interface ThemeChromeOptions {
  onThemeChange?: () => void;
  onNeedLegacyProviders?: () => void;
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
  let railProviders: ChromeRailProvider[] = [];
  let legacyProvidersRequested = false;
  let disposed = false;
  const startedAt = Date.now();
  let preseededPluginThemeId: string | null = null;
  let initPassFrameId: number | null = null;
  let initVarsFallbackTimer: ReturnType<typeof setTimeout> | null = null;
  let themeSyncMicrotaskQueued = false;

  const ensureLegacyProviders = () => {
    if (legacyProvidersRequested || disposed) return;
    legacyProvidersRequested = true;
    options?.onNeedLegacyProviders?.();
  };

  const enqueueMicrotask = (cb: () => void) => {
    if (typeof queueMicrotask === "function") {
      queueMicrotask(cb);
    } else {
      void Promise.resolve().then(cb);
    }
  };

  const railHtmlMap = new WeakMap<WebElement, string>();
  const scrolledPops = new WeakSet<WebElement>();
  let checkedSettings = new WeakSet<WebElement>();
  let walkedPanels = new WeakSet<WebElement>();
  const slashObservers = new Map<
    WebElement,
    { observer: WebResizeObserver; timer?: ReturnType<typeof setTimeout>; frame?: number | null }
  >();
  const popListenerCleanups = new Map<WebElement, () => void>();
  const seenComposerChips = new WeakMap<WebElement, { model: string; thinking: string }>();

  let clickedThinking: { chip: WebElement; at: number } | undefined;
  let openedChip: WebElement | undefined;
  let pickedModelAt = 0;
  let clickedModeAt = 0;
  let clickedProjectAt = 0;
  let clickedPillAt = 0;
  let lastWindowStyle: WindowStyle | null = null;
  let lastThemeColorSig = "";
  let lastUiFontFamily = readHostAppearance().uiFontFamily;
  let settleTimer: ReturnType<typeof setTimeout> | null = null;
  let flushFrameId: number | null = null;
  let themeSyncFrameId: number | null = null;
  let domObserver: WebMutationObserver | null = null;
  let domObserverAttached = false;
  const pendingRoots = new Set<WebElement>();
  const pendingZhRoots = new Set<WebElement>();
  const pendingComposerTargets = new Set<WebElement>();
  const pendingOverlayCandidates = new Set<WebElement>();
  const pendingDisclosureTargets = new Set<WebElement>();
  const pendingDisclosureRoots = new Set<WebElement>();
  const trackedTimers = new Set<ReturnType<typeof setTimeout>>();
  const trackedFrames = new Set<number>();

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

  const copyTextFor = (
    key: "profiles" | "default" | "newChatsOnly",
    arg?: Record<string, string | number>,
  ): string => {
    const zh = config.locale === "zh";
    if (key === "profiles") return zh ? "配置文件" : "Profiles";
    if (key === "default") return zh ? "默认" : "Default";
    if (key === "newChatsOnly") return zh ? "仅新对话可切换" : "New chats only";
    return String(arg ?? "");
  };

  const formatModelCount = (count: number): string =>
    config.locale === "zh"
      ? `${count} 个模型`
      : count === 1
        ? "1 model"
        : `${count} models`;

  const formatProviderLocked = (provider: string, target: string): string =>
    config.locale === "zh"
      ? `当前对话固定使用 ${provider}，新建对话后可切换到 ${target}。`
      : `This chat stays on ${provider}. Start a new chat to use ${target}.`;

  const formatThinkingFallback = (before: string, model: string, now: string): string =>
    config.locale === "zh"
      ? `${model} 不支持「${before}」，已切换为「${now}」`
      : `${model} has no ${before} level; switched to ${now}`;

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
    if (entry.warn) rootStyle.setProperty("--ts-warn", entry.warn);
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
    const isDarkGuess = /\b(dark|pluginDark)\b/.test(rootClass)
      ? true
      : /\b(light|pluginLight)\b/.test(rootClass)
        ? false
        : host.theme === "dark" ||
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
        upsertStyleElement(FONT_CENTER_STYLE_ID, buildCenteredControlFontCss(), false);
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

  // 3. Helper functions for Model / Thinking / Mode Pickers.
  const normLevel = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "")
      .replace(/^extra/, "x");

  const chipText = (scope: WebElement, testId: string) =>
    scope.querySelector(`[data-testid="${testId}"]`)?.textContent?.trim() ?? "";

  const thinkingChipText = (scope: WebElement) => {
    const aria = scope
      .querySelector('[data-testid="agent-thinking-selector"]')
      ?.getAttribute("aria-label");
    const match = aria ? /\((.+)\)$/.exec(aria) : null;
    return match?.[1] ?? chipText(scope, "agent-thinking-selector");
  };

  const findModel = (label: string, thinkingCount?: number) => {
    const named = railProviders.flatMap((p) => p.models).filter((m) => m.label === label);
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
      const picked = row.matches(MODEL_ROW_SEL)
        ? row.getAttribute("aria-selected") === "true"
        : isProjects
          ? row.getAttribute("aria-selected") === "true" ||
            (row.hasAttribute("data-ts-project-row") &&
              (row.children.length > 2 || Boolean(row.querySelector("svg"))))
          : row.children.length > 2;
      toggleBoolAttr(row, "data-ts-picked", picked);
    }
  };

  const cleanupProviderRailListeners = (onlyDisconnected = false) => {
    for (const [pop, remove] of Array.from(popListenerCleanups.entries())) {
      if (onlyDisconnected && pop.isConnected !== false) continue;
      remove();
      popListenerCleanups.delete(pop);
    }
  };

  const wireProviderRail = (pop: WebElement, rail: WebElement) => {
    cleanupProviderRailListeners(true);
    popListenerCleanups.get(pop)?.();
    popListenerCleanups.delete(pop);

    const tip = doc.createElement("div");
    tip.setAttribute("data-ts-tip", "");
    tip.setAttribute("data-ts-ignore", "");
    pop.appendChild(tip);

    const itemOf = (target: unknown) =>
      (target as WebElement | null)?.closest?.("[data-ts-provider]") ?? null;

    rail.addEventListener("click", (event) => {
      const item = itemOf(event.target);
      if (
        !item ||
        item.getAttribute("aria-disabled") === "true" ||
        item.getAttribute("aria-current") === "true"
      ) {
        return;
      }
      const id = item.getAttribute("data-ts-provider");
      if (!id) return;
      pop.querySelector(BACK_SEL)?.click();
      if (id === "profiles") return;
      let tries = 0;
      const openProvider = () => {
        if (disposed || pop.isConnected === false) return;
        const row = pop.querySelector(`[data-testid="model-provider-${id}"]`);
        if (row) {
          row.click();
        } else if (tries < 30) {
          tries += 1;
          scheduleFrame(openProvider);
        }
      };
      openProvider();
    });

    rail.addEventListener("mouseover", (event) => {
      const item = itemOf(event.target);
      if (!item || item.getAttribute("aria-disabled") !== "true") {
        tip.style.setProperty("display", "none");
        return;
      }
      const curId = pop
        .querySelector('[data-ts-provider][aria-current="true"]')
        ?.getAttribute("data-ts-provider");
      const curProvider = railProviders.find((p) => p.id === curId);
      const targetName = item.textContent?.trim() ?? "";
      tip.innerHTML = `<b>${escapeHtml(copyTextFor("newChatsOnly"))}</b>${escapeHtml(
        formatProviderLocked(curProvider?.label ?? "this provider", targetName),
      )}`;
      const box = pop.getBoundingClientRect();
      const at = item.getBoundingClientRect();
      tip.style.setProperty("left", `${Math.max(8, at.right - box.left - 24)}px`);
      tip.style.setProperty("top", `${at.bottom - box.top + 4}px`);
      tip.style.setProperty("display", "block");
    });

    rail.addEventListener("mouseleave", () => {
      tip.style.setProperty("display", "none");
    });

    const onPopMouseOver = (event: WebEvent) => {
      if (disposed || !config.enhancedPickers || tip.isConnected === false) return;
      const target = event.target as WebElement | null;
      const row = target?.closest?.(MODEL_ROW_SEL);
      if (!row && target?.closest?.("[data-ts-rail]")) return;
      const textWrap = row?.querySelector('[data-ts-part="model-text"]');
      const parts = textWrap ? Array.from(textWrap.children) : [];
      if (!row || !parts.some((el) => el.scrollWidth > el.clientWidth)) {
        tip.style.setProperty("display", "none");
        return;
      }
      const [name = "", desc = ""] = parts.map((el) => el.textContent ?? "");
      tip.innerHTML = `<b>${escapeHtml(name)}</b>${escapeHtml(desc)}`;
      const box = pop.getBoundingClientRect();
      const at = row.getBoundingClientRect();
      tip.style.setProperty("left", `${at.left - box.left + 8}px`);
      tip.style.setProperty("display", "block");
      const tipH = tip.getBoundingClientRect().height;
      const fitsBelow = at.bottom + 4 + tipH <= box.bottom;
      tip.style.setProperty(
        "top",
        `${fitsBelow ? at.bottom - box.top + 4 : at.top - box.top - 4 - tipH}px`,
      );
    };

    const onPopMouseLeave = () => {
      tip.style.setProperty("display", "none");
    };

    pop.addEventListener("mouseover", onPopMouseOver);
    pop.addEventListener("mouseleave", onPopMouseLeave);
    popListenerCleanups.set(pop, () => {
      pop.removeEventListener("mouseover", onPopMouseOver);
      pop.removeEventListener("mouseleave", onPopMouseLeave);
    });
  };

  const decorateModelPopover = (pop: WebElement) => {
    const currentProvider = pop
      .querySelector(SETTINGS_BTN_SEL)
      ?.getAttribute("data-testid")
      ?.slice("selector-header-settings-".length);
    const canSwitchProvider = Boolean(
      pop.querySelector(`${BACK_SEL}, [data-testid="compact-provider-list"]`),
    );

    const topChildren = Array.from(pop.firstElementChild?.children ?? []);
    for (const el of topChildren) {
      setAttrIfDiff(el, "data-ts-part", el.querySelector("input") ? "search" : "header");
    }
    for (const el of Array.from(pop.querySelectorAll('[data-ts-part="header"] > div'))) {
      if (el.querySelector(":scope > svg")) setAttrIfDiff(el, "data-ts-part", "icon");
    }
    for (const el of Array.from(pop.querySelectorAll('[data-testid^="model-provider-"]'))) {
      const listWrap = el.parentElement?.parentElement?.parentElement;
      if (listWrap) setAttrIfDiff(listWrap, "data-ts-part", "providers");
    }
    const modelRows = Array.from(pop.querySelectorAll(MODEL_ROW_SEL));
    for (const row of modelRows) {
      if (row.parentElement) setAttrIfDiff(row.parentElement, "data-ts-part", "rows");
    }
    const listChild = pop.children[1]?.firstElementChild;
    if (listChild) setAttrIfDiff(listChild, "data-ts-part", "model-list");

    // Provider title + model count badge
    let titleEl = pop.querySelector(SETTINGS_BTN_SEL);
    while (titleEl && titleEl.parentElement?.getAttribute("data-ts-part") !== "header") {
      titleEl = titleEl.parentElement;
    }
    titleEl = titleEl?.previousElementSibling ?? null;
    if (titleEl) {
      setAttrIfDiff(titleEl, "data-ts-part", "title");
      const searchVal = (pop.querySelector("input")?.value ?? "").trim();
      if (modelRows.length > 0 && !searchVal) {
        setAttrIfDiff(titleEl, "data-ts-count", formatModelCount(modelRows.length));
      } else if (titleEl.hasAttribute("data-ts-count")) {
        titleEl.removeAttribute("data-ts-count");
      }
    }

    // Trim redundant "<Model Name> · " prefix in descriptions
    for (const textWrap of Array.from(
      pop.querySelectorAll(`${MODEL_ROW_SEL} > div > div:nth-child(2)`),
    )) {
      const [nameEl, descEl] = Array.from(textWrap.children);
      const firstNode = descEl?.firstChild;
      const prefix = `${nameEl?.textContent ?? ""} · `;
      if (firstNode?.nodeValue?.startsWith(prefix)) {
        firstNode.nodeValue = firstNode.nodeValue.slice(prefix.length);
      }
    }

    // Inject / update left provider rail
    let rail = Array.from(pop.children).find((el) => el.hasAttribute("data-ts-rail"));
    const opening = !rail;
    if (!rail) {
      rail = doc.createElement("div");
      rail.setAttribute("data-ts-rail", "");
      rail.setAttribute("data-ts-ignore", "");
      const inputEl = pop.querySelector("input");
      if (inputEl) {
        rail.style.setProperty("font-family", getComputedStyle(inputEl).fontFamily);
      }
      wireProviderRail(pop, rail);
      pop.appendChild(rail);
    }

    const renderBtn = (id: string, label: string, icon: string, statusHtml = "") => {
      const isCurrent = id === (currentProvider ?? "profiles");
      const disabledAttr = !canSwitchProvider && id !== currentProvider ? ' aria-disabled="true"' : "";
      return `<button type="button" data-ts-provider="${escapeHtml(id)}" aria-current="${isCurrent}"${disabledAttr}><span data-ts-icon>${icon}</span><span data-ts-label title="${escapeHtml(label)}">${escapeHtml(label)}</span>${statusHtml}</button>`;
    };

    const statusBadge = (p: ChromeRailProvider) =>
      p.status === "loading"
        ? `<span data-ts-icon data-ts-status="loading">${LOADER_ICON}</span>`
        : p.status === "error" || p.status === "unavailable"
          ? `<span data-ts-icon data-ts-status="error">${ALERT_ICON}</span>`
          : "";

    const html = [
      canSwitchProvider ? `${renderBtn("profiles", copyTextFor("profiles"), BOOKMARK_ICON)}<hr>` : "",
      ...railProviders.map((p) => renderBtn(p.id, p.label, iconForProvider(p), statusBadge(p))),
    ].join("");

    if (railHtmlMap.get(rail) !== html) {
      rail.innerHTML = html;
      railHtmlMap.set(rail, html);
    }

    if (opening) {
      const activeBtn = rail.querySelector('[aria-current="true"]');
      if (activeBtn) {
        const offset = activeBtn.getBoundingClientRect().top - rail.getBoundingClientRect().top;
        if (offset > rail.getBoundingClientRect().height - 36) {
          rail.scrollTop += offset - 120;
        }
      }
    }

    // Auto-scroll active model into view once when opening
    if (!scrolledPops.has(pop)) {
      const pickedRow = modelRows.find((r) => Boolean(r.querySelector(":scope > div > div:last-child svg")));
      if (pickedRow) {
        scrolledPops.add(pop);
        scheduleFrame(() => {
          if (disposed || pop.isConnected === false) return;
          const list = pop.querySelector('[data-ts-part="model-list"]');
          if (!list) return;
          const at = pickedRow.getBoundingClientRect().top - list.getBoundingClientRect().top;
          if (at > list.clientHeight - 36) {
            list.scrollTop += at - list.clientHeight / 2;
          }
        });
      }
    }
  };

  const decorateThinkingPopover = (pop: WebElement, chip: WebElement) => {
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
        badge.textContent = copyTextFor("default");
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
        // Mark it explicitly so neither legacy dual-column DOM injection nor generic MENU_PICKER CSS interferes.
        setAttrIfDiff(pop, TS_PICKER_ATTR, "models-native");
        continue;
      }
      if (pop.querySelector('[data-testid="compact-model-list"], [data-testid="compact-provider-list"]')) {
        ensureLegacyProviders();
        setAttrIfDiff(pop, TS_PICKER_ATTR, "models");
        decorateModelPopover(pop);
      } else if (pop.getAttribute(TS_PICKER_ATTR) === "projects") {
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

  const snapshotComposerChips = () => {
    if (!config.enhancedPickers) return;
    for (const composer of Array.from(doc.querySelectorAll('[data-testid="message-input-root"]'))) {
      seenComposerChips.set(composer, {
        model: chipText(composer, "combined-model-selector"),
        thinking: composer.querySelector('[data-testid="agent-thinking-selector"]')
          ? thinkingChipText(composer)
          : "",
      });
    }
  };

  const checkThinkingFallback = () => {
    if (!config.enhancedPickers) return;
    for (const composer of Array.from(doc.querySelectorAll('[data-testid="message-input-root"]'))) {
      const now = {
        model: chipText(composer, "combined-model-selector"),
        thinking: composer.querySelector('[data-testid="agent-thinking-selector"]')
          ? thinkingChipText(composer)
          : "",
      };
      const before = seenComposerChips.get(composer);
      seenComposerChips.set(composer, now);
      if (
        !before ||
        before.model === now.model ||
        !before.thinking ||
        !now.thinking ||
        before.thinking === now.thinking
      ) {
        continue;
      }
      if (Date.now() - pickedModelAt > 3000) continue;
      const model = findModel(now.model);
      if (!model || model.thinking.some((t) => normLevel(t.label) === normLevel(before.thinking))) {
        continue;
      }
      composer.querySelector("[data-ts-hint]")?.remove();
      const hint = doc.createElement("div");
      hint.setAttribute("data-ts-hint", "");
      hint.setAttribute("data-ts-ignore", "");
      hint.textContent = formatThinkingFallback(before.thinking, now.model, now.thinking);
      composer.appendChild(hint);
      scheduleTimeout(() => hint.remove(), 5500);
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
      if (card.hasAttribute("data-ts-glide")) return;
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
    const paren = /\(([^)]+)\)\s*$/.exec(raw);
    if (paren?.[1]) return paren[1].trim();
    const colon = /[:：]\s*([^·•(|]+?)(?:\s*[⇧⌘⌃⌥].*)?$/.exec(raw);
    if (colon?.[1]) return colon[1].trim();
    return "";
  };

  const syncThinkingChipLabels = (composer: WebElement) => {
    const chips = composer.querySelectorAll('[data-testid="agent-thinking-selector"]');
    for (let i = 0; i < chips.length; i += 1) {
      const chip = chips[i];
      if (!chip) continue;
      if (chip.textContent?.trim()) {
        if (chip.hasAttribute("data-ts-thinking-label")) {
          chip.removeAttribute("data-ts-thinking-label");
        }
        continue;
      }
      const label = extractThinkingLabel(chip);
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
        surf.closest(EXTERNAL_PLUGIN_EXCLUDE_SEL)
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
      menu.removeAttribute("data-ts-setting-menu");
      setAttrIfDiff(menu, "data-ts-part", "host-menu");
      setAttrIfDiff(menu, TS_SURFACE_ATTR, "");

      const items = menu.querySelectorAll(
        '[data-testid^="sidebar-host-row-"], [data-testid="sidebar-host-add"], button, [role="button"], [role="menuitem"]',
      );
      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        if (!item) continue;
        // Skip inner nested buttons only if ancestor is already a host item
        if (item.parentElement?.closest("[data-ts-host-item]")) continue;
        const txt = item.textContent?.trim() ?? "";
        const isAdd =
          item.matches('[data-testid="sidebar-host-add"]') ||
          /^(?:\+\s*)?(?:Add host|添加主机)$/i.test(txt);
        setAttrIfDiff(item, "data-ts-host-item", isAdd ? "add" : "row");

        if (!isAdd) {
          const texts = Array.from(item.querySelectorAll("[dir]"));
          texts.forEach((node, idx) => {
            if (idx === 0) return;
            const t = node.textContent?.trim() ?? "";
            if (!t) return;
            // Right-aligned port/latency/status vs secondary local/remote subtitle
            if (/\d/.test(t) && t.length <= 16) {
              setAttrIfDiff(node, "data-ts-host-meta", "");
            } else {
              setAttrIfDiff(node, "data-ts-host-sub", "");
            }
          });
        }
      }

      // Soften any full-width horizontal border/divider inside the host menu
      for (const el of Array.from(menu.querySelectorAll("div"))) {
        if (el.hasAttribute("data-ts-host-item") || el.closest("[data-ts-host-item]")) continue;
        const cs = getComputedStyle(el);
        const hasLine =
          Number.parseFloat(cs.borderTopWidth) > 0 ||
          Number.parseFloat(cs.borderBottomWidth) > 0 ||
          (!el.firstElementChild && !el.textContent?.trim() && el.getBoundingClientRect().height <= 2);
        if (hasLine) setAttrIfDiff(el, "data-ts-host-divider", "");
      }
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
    for (const menu of menus) {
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
            if (v && v.textContent?.trim()) setAttrIfDiff(v, "data-ts-menu-val", "");
          }
        }
        // Optional description text sits as the 2nd child [dir] inside itemContent (no SVG inside).
        for (const kid of kids) {
          if (kid === last && kid.querySelector("svg")) continue;
          if (kid.querySelector("svg")) continue;
          if (kid.children.length >= 2) {
            const desc = kid.children[1];
            if (desc && desc.hasAttribute("dir") && desc.textContent?.trim()) {
              setAttrIfDiff(desc, "data-ts-menu-desc", "");
            }
          }
        }
      }

      // Soften full-bleed MenuSeparator 1px dividers (outside menu items).
      const divs = menu.querySelectorAll("div");
      for (let i = 0; i < divs.length; i += 1) {
        const el = divs[i];
        if (!el || el.firstElementChild || el.textContent?.trim()) continue;
        if (el.closest('[data-menu-item="true"]')) continue;
        const rect = el.getBoundingClientRect();
        if (rect.height > 0 && rect.height <= 2 && rect.width >= 40) {
          setAttrIfDiff(el, "data-ts-menu-sep", "");
        }
      }
    }
  };

  /** Refine Settings left navigation sidebar (`nav[data-testid="settings-sidebar"]`). */
  const tagSettingsSidebar = (roots: WebElement[]) => {
    const sidebars = new Set<WebElement>();
    for (const root of roots) {
      const inside = root.closest(SETTINGS_SIDEBAR_SEL);
      if (inside) sidebars.add(inside);
      else for (const nav of withinRoots([root], SETTINGS_SIDEBAR_SEL)) sidebars.add(nav);
    }
    for (const nav of sidebars) {
      // Top back-button header row with bottom hairline
      const firstChild = nav.firstElementChild;
      if (firstChild) {
        const cs = getComputedStyle(firstChild);
        if (Number.parseFloat(cs.borderBottomWidth) > 0) {
          setAttrIfDiff(firstChild, "data-ts-set-nav", "header");
        } else if (
          firstChild.firstElementChild &&
          Number.parseFloat(getComputedStyle(firstChild.firstElementChild).borderBottomWidth) > 0
        ) {
          setAttrIfDiff(firstChild.firstElementChild, "data-ts-set-nav", "header");
        }
      }

      // Navigation buttons & host dropdown trigger
      const btns = nav.querySelectorAll('button, [role="button"]');
      for (let i = 0; i < btns.length; i += 1) {
        const btn = btns[i];
        if (!btn) continue;
        if (btn.closest('[data-ts-set-nav="header"]')) continue;
        const hasChevron = Boolean(btn.querySelector('svg path[d="m6 9 6 6 6-6"]'));
        if (hasChevron) {
          setAttrIfDiff(btn, "data-ts-set-nav", "host-trigger");
          continue;
        }
        setAttrIfDiff(btn, "data-ts-set-nav", "item");
        const isActive =
          btn.getAttribute("aria-current") === "page" ||
          btn.getAttribute("aria-selected") === "true" ||
          btn.getAttribute("data-active") === "true";
        toggleBoolAttr(btn, "data-ts-set-nav-active", isActive);
      }

      // Section labels ("此设备", "主机", "This device", "Host", etc.)
      for (const el of Array.from(nav.querySelectorAll("[dir]"))) {
        if (el.closest('button, [role="button"], [data-ts-set-nav="header"]')) continue;
        const txt = el.textContent?.trim() ?? "";
        if (txt.length > 0 && txt.length <= 28) {
          setAttrIfDiff(el, "data-ts-set-nav", "section");
        }
      }
    }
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
      } else {
        for (const pane of withinRoots([root], `${SETTINGS_PANE_SEL}, ${DIALOG_SEL}`)) {
          scopes.add(pane);
        }
      }
    }
    for (const root of roots) checkedSettings.delete(root);
    const accentRgb = parseRgbChannels(
      getComputedStyle(doc.documentElement).getPropertyValue("--colors-accent"),
    );

    const pendingTags: Array<[WebElement, string, string]> = [];
    const cardsToScan = new Set<WebElement>();

    for (const scope of scopes) {
      const inSettingsPane = Boolean(scope.closest(SETTINGS_PANE_SEL));
      const parentCard = scope.closest('[data-ts-set="card"]');
      if (parentCard) cardsToScan.add(parentCard);
      const allNodes = [scope, ...Array.from(scope.querySelectorAll("*"))];
      for (const el of allNodes) {
        if (el.closest(PRESERVE_SEL)) continue;
        if (checkedSettings.has(el)) continue;

        if (el.matches(TEXT_INPUT_SEL)) {
          const inputCs = getComputedStyle(el);
          if (inputCs.display === "none") continue;
          if (el.getBoundingClientRect().height === 0) continue;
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
            pendingTags.push([matchedBox, "data-ts-set", el.matches("textarea") ? "area" : "field"]);
          }
          pendingTags.push([el, "data-ts-set-input", ""]);
          continue;
        }

        // Inside modals/dialogs, only style text inputs/textareas above; leave modal cards & CTAs natural.
        if (!inSettingsPane) {
          checkedSettings.add(el);
          continue;
        }

        const cs = getComputedStyle(el);
        if (cs.display === "none") continue;

        if (isActionButtonEl(el)) {
          const rect = el.getBoundingClientRect();
          if (rect.height === 0) continue;
          checkedSettings.add(el);
          const kind = classifySettingsButton(el, cs, rect, accentRgb);
          if (kind) pendingTags.push([el, "data-ts-set", kind]);
          continue;
        }

        if (
          el.hasAttribute("dir") &&
          !el.closest('button, [role="button"], [data-ts-set="card"]')
        ) {
          checkedSettings.add(el);
          const fs = Number.parseFloat(cs.fontSize);
          const txt = el.textContent?.trim() ?? "";
          if (fs >= 20 && txt.length > 0 && txt.length <= 48) {
            pendingTags.push([el, "data-ts-set", "page-title"]);
            continue;
          }
        }

        const radius = Number.parseFloat(cs.borderRadius);
        const hasBorder = Number.parseFloat(cs.borderTopWidth) > 0;
        if (!radius || (!hasBorder && cs.backgroundColor === CLEAR_BG)) {
          checkedSettings.add(el);
          continue;
        }
        const height = el.getBoundingClientRect().height;
        if (height === 0) continue;
        checkedSettings.add(el);
        const isPill = radius >= 999;
        if (
          !isPill &&
          !el.matches('[role="dialog"], [role="tablist"], [role="switch"]') &&
          !el.hasAttribute("data-ts-part") &&
          (el.getAttribute("role") === "alert" || (hasBorder && radius >= 6 && height >= 40))
        ) {
          pendingTags.push([el, "data-ts-set", "card"]);
          cardsToScan.add(el);
        }
      }
    }

    for (const [el, attr, val] of pendingTags) {
      if (!el.hasAttribute(attr)) el.setAttribute(attr, val);
    }

    // Batch read phase before writes to eliminate Layout Thrashing inside Settings cards.
    const dividerTargets: WebElement[] = [];
    const sectionHeadingTargets: WebElement[] = [];
    for (const card of cardsToScan) {
      for (const child of Array.from(card.querySelectorAll("div"))) {
        if (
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
          dividerTargets.push(child);
        }
      }
      const prev = card.previousElementSibling ?? card.parentElement?.previousElementSibling ?? null;
      if (prev && !prev.matches('button, [role="button"], [data-ts-set="card"]')) {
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
    for (const child of dividerTargets) {
      setAttrIfDiff(child, "data-ts-set-divider", "");
    }
    for (const heading of sectionHeadingTargets) {
      setAttrIfDiff(heading, "data-ts-set", "section-title");
    }

    // Mark settings panes/dialogs containing theme-studio-preserve via a cheap attribute
    // so CSS rules never need expensive relational selector scans.
    for (const scope of scopes) {
      const container = scope.closest(`${SETTINGS_PANE_SEL}, [data-ts-part="dialog"]`);
      if (!container) continue;
      if (container.querySelector(PRESERVE_SEL)) {
        setAttrIfDiff(container, "data-ts-has-preserve", "1");
      } else if (container.hasAttribute("data-ts-has-preserve")) {
        container.removeAttribute("data-ts-has-preserve");
      }
    }

    // Tag portaled dropdown overlays opened from Settings or Dialogs (whether inside or outside #root)
    if (doc.querySelector(`${SETTINGS_PANE_SEL}, ${DIALOG_SEL}`)) {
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

      for (const root of roots) {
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
        if (!el.hasAttribute("data-ts-part")) el.setAttribute("data-ts-part", "menu");
        el.setAttribute("data-ts-setting-menu", "");
        el.setAttribute(TS_SURFACE_ATTR, "");
      }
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
      if (root.closest('[data-ts-part="composer"]')) continue;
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

    for (const btn of candidates) {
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
          tagPillChevron(alreadyPill);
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
        continue;
      }
      setAttrIfDiff(styledBox, "data-ts-part", "composer-pill");
      tagPillChevron(styledBox);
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
          for (const el of withinRoots([root], '[data-testid*="popover"], [data-popover="true"]')) {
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
      for (const el of withinRoots(roots, '[data-testid*="popover"], [data-popover="true"]')) {
        if (!el.closest(PLUGIN_POPOVER_EXCLUDE_SEL)) candidates.add(el);
      }
    }

    if (candidates.size === 0) return;

    for (const el of candidates) {
      if (
        el.matches(PLUGIN_POPOVER_EXCLUDE_SEL) ||
        el.closest(PLUGIN_POPOVER_EXCLUDE_SEL) ||
        el.closest('[data-ts-part="plugin-popover"]')
      ) {
        continue;
      }
      const cs = getComputedStyle(el);
      if (cs.position !== "fixed" && cs.position !== "absolute") continue;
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
        if (shell.getAttribute("data-ts-part") === "plugin-popover") break;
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
        setAttrIfDiff(shell, "data-ts-part", "plugin-popover");
        break;
      }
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
    const headers = new Set<WebElement>(withinRoots(roots, '[data-testid="composer-dock-header"]'));
    for (const root of roots) {
      const enclosingDeck = root.closest(DECK_SEL);
      if (enclosingDeck) {
        for (const h of withinRoots([enclosingDeck], '[data-testid="composer-dock-header"]')) {
          headers.add(h);
        }
      }
    }
    for (const header of headers) {
      if (!isRouteGateHeader(header)) continue;
      const body = header.nextElementSibling;
      if (!body) continue;
      setAttrIfDiff(body, "data-ts-part", "route-gate");

      let taggedTitle = false;
      const textNodes = body.querySelectorAll("[dir]");
      for (let i = 0; i < textNodes.length; i += 1) {
        const node = textNodes[i];
        if (
          !node ||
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

  const tagSidebarUtilityWrappers = (roots: WebElement[]) => {
    if (config.hideSchedulesNav) {
      for (const sched of withinRoots(roots, '[data-testid="sidebar-schedules"]')) {
        let wrap = sched.parentElement;
        while (
          wrap &&
          wrap.children.length === 1 &&
          wrap.getAttribute(TS_WIN_ATTR) !== "nav" &&
          !wrap.querySelector(
            '[data-testid="sidebar-global-new-workspace"], [data-testid="sidebar-search"]',
          )
        ) {
          setAttrIfDiff(wrap, TS_SCHEDULES_WRAP_ATTR, "");
          wrap = wrap.parentElement;
        }
      }
    }

    if (config.minimalSidebarFooter) {
      const lines = new Set<WebElement>(
        withinRoots(roots, '[data-testid="sidebar-footer-bottom-line"]'),
      );
      for (const root of roots) {
        const inside = root.closest('[data-testid="sidebar-footer-bottom-line"]');
        if (inside) lines.add(inside);
      }
      for (const line of lines) {
        for (let i = 0; i < line.children.length; i += 1) {
          const child = line.children[i];
          if (!child) continue;
          const hasHidden =
            child.matches(SIDEBAR_FOOTER_HIDDEN_SEL) ||
            Boolean(child.querySelector(SIDEBAR_FOOTER_HIDDEN_SEL));
          const hasKept =
            child.matches(SIDEBAR_FOOTER_KEPT_SEL) ||
            Boolean(child.querySelector(SIDEBAR_FOOTER_KEPT_SEL));
          toggleBoolAttr(child, TS_FOOTER_EXTRA_ATTR, hasHidden && !hasKept);
        }
      }
    }
  };

  const tagSurfaceParts = (roots: WebElement[]) => {
    if (!config.uiSurfaceSkin && !config.enhancedPickers) return;
    if (config.uiSurfaceSkin) {
      for (const [selector, parentOf, part] of SURFACE_PARTS) {
        for (const el of withinRoots(roots, selector)) {
          const target = parentOf(el);
          if (target && !target.closest(EXTERNAL_PLUGIN_EXCLUDE_SEL)) {
            setAttrIfDiff(target, "data-ts-part", part);
          }
        }
      }
      tagSettingsSidebar(roots);
      tagPermissionActions(roots);
      tagComposerControls(roots);
      tagComposerPills(roots);
      tagPluginPopovers(roots);
      tagSettingsPane(roots);
      tagHostMenus(roots);
      tagMenuSurfaces(roots);
      tagRouteGates(roots, true);
      syncExpandedDisclosures(roots);
      for (const el of withinRoots(roots, SURFACE_SELECTOR)) {
        if (el.closest(EXTERNAL_PLUGIN_EXCLUDE_SEL)) continue;
        setAttrIfDiff(el, TS_SURFACE_ATTR, "");
        if (el.matches(POP_SEL) && el.querySelector('[data-testid="model-picker"]')) {
          setAttrIfDiff(el, TS_PICKER_ATTR, "models-native");
        }
      }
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
    } else if (config.enhancedPickers) {
      for (const el of withinRoots(roots, `${MODEL_ROW_SEL} > div > div:nth-child(2)`)) {
        setAttrIfDiff(el, "data-ts-part", "model-text");
      }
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
    const headers = new Set<WebElement>(withinRoots(roots, '[data-testid="composer-dock-header"]'));
    for (const root of roots) {
      const enclosingHeader = root.closest('[data-testid="composer-dock-header"]');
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

    // Fallback: tag native Paseo screen top titlebars (History/Schedules) inside floating panels,
    // without touching independent plugin full-screen screens (Tasks Board / Global Search / Dashboard).
    const panels = new Set<WebElement>(withinRoots(roots, `[${TS_WIN_ATTR}="panel"]`));
    for (const p of touchedPanels) {
      if (p.getAttribute(TS_WIN_ATTR) === "panel") panels.add(p);
    }
    for (const panel of panels) {
      // Tag static non-chat panels via attribute so CSS & ZH localization never run panel-wide relational scans.
      const isStaticPanel = Boolean(
        panel.querySelector(
          '[data-testid="sessions-search-input"], [data-testid="new-workspace-project-picker-trigger"], [data-testid="open-project-submit"]',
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
    // (runs once when sidebar/plugin nav mounts; replaces wide blank gap with a clean 1px inset hairline).
    const NATIVE_NAV_SEL =
      '[data-testid="sidebar-global-new-workspace"], [data-testid="sidebar-history"], [data-testid="sidebar-search"], [data-testid="sidebar-schedules"]';
    const newWsEls = new Set<WebElement>(
      withinRoots(roots, '[data-testid="sidebar-global-new-workspace"]'),
    );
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
      const nav = newWs.parentElement?.parentElement?.parentElement;
      if (!nav || nav.getAttribute(TS_WIN_ATTR) !== "nav") continue;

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

  const walkZhElement = (el: WebElement, visited: Set<WebElement>, scope: ZhL10nScope) => {
    if (visited.has(el)) return;
    visited.add(el);
    if (el.getAttribute("data-testid") === "combobox-desktop-container") {
      syncZhPickerTag(el);
    }
    if (el.matches(ZH_SKIP_SEL)) return;
    const nextScope: ZhL10nScope =
      scope === "settings" || el.matches(ZH_SETTINGS_SCOPE_SEL) ? "settings" : "chrome";
    if (el.tagName?.toUpperCase() === "INPUT") {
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
    const children = el.childNodes;
    if (!children) return;
    for (let i = 0; i < children.length; i += 1) {
      const node = children[i];
      if (!node) continue;
      if (node.nodeType === 3) {
        const current = node.nodeValue ?? "";
        if (!current) continue;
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
        walkZhElement(node as unknown as WebElement, visited, nextScope);
      }
    }
  };

  const applyZhUiPatch = (roots: WebElement[]) => {
    if (!config.zhUiPatch || config.locale !== "zh") return;
    pruneZhPatchMaps();
    const visited = new Set<WebElement>();
    for (const root of roots) {
      if (root.isConnected === false || visited.has(root)) continue;
      syncZhPickerTag(root.closest(POP_SEL));
      if (root.closest(ZH_SKIP_SEL)) continue;
      if (root.closest(ZH_CHROME_SCOPE_SEL)) {
        const scope: ZhL10nScope = root.closest(ZH_SETTINGS_SCOPE_SEL) ? "settings" : "chrome";
        walkZhElement(root, visited, scope);
        continue;
      }
      for (const scopeEl of withinRoots([root], ZH_CHROME_SCOPE_SEL)) {
        if (scopeEl.isConnected === false || visited.has(scopeEl) || scopeEl.closest(ZH_SKIP_SEL)) {
          continue;
        }
        const scope: ZhL10nScope = scopeEl.closest(ZH_SETTINGS_SCOPE_SEL) ? "settings" : "chrome";
        walkZhElement(scopeEl, visited, scope);
      }
    }
  };

  const restoreZhUiPatch = () => {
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
    return btn?.querySelector?.('[data-ts-part="composer-pill"]') ?? null;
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
    if (config.enhancedPickers && target?.closest?.(`${CHIPS_SEL}, ${MODEL_ROW_SEL}`)) {
      snapshotComposerChips();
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
    } else if (!target?.closest?.(POP_SEL)) {
      clickedThinking = undefined;
    }

    if (target?.closest?.(`${MODEL_POP_SEL} ${MODEL_ROW_SEL}`)) {
      pickedModelAt = Date.now();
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

  const syncDomObserver = () => {
    if (disposed || !domObserver || domObserverAttached) return;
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
    const minimalFooterChanged = isInit || prev.minimalSidebarFooter !== config.minimalSidebarFooter;
    const hideSchedulesChanged = isInit || prev.hideSchedulesNav !== config.hideSchedulesNav;
    const windowStyleChanged = isInit || prev.windowStyle !== config.windowStyle;
    const windowEnabledChanged =
      isInit || (prev.windowStyle !== "paseo") !== (config.windowStyle !== "paseo");
    const centerFontChanged = isInit || prev.centerControlFont !== config.centerControlFont;
    const pointerRingChanged = isInit || prev.pointerFocusRing !== config.pointerFocusRing;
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
    if (minimalFooterChanged) {
      if (config.minimalSidebarFooter) setAttrIfDiff(root, "data-ts-minimal-footer", "true");
      else root.removeAttribute("data-ts-minimal-footer");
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
          cleanupProviderRailListeners(false);
          for (const el of Array.from(
            doc.querySelectorAll(
              "[data-ts-rail], [data-ts-tip], [data-ts-default], [data-ts-desc], [data-ts-hint]",
            ),
          )) {
            el.remove();
          }
          stripAttributes(PICKER_TS_ATTRS);
        }
      }
    }

    if (windowEnabledChanged) {
      if (config.windowStyle !== "paseo") {
        upsertStyleElement(CHROME_WINDOW_STYLE_ID, WINDOW_CHROME_CSS, false);
      } else {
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
        upsertStyleElement(FONT_CENTER_STYLE_ID, buildCenteredControlFontCss(), false);
      } else {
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
          if (config.uiSurfaceSkin || config.enhancedPickers) {
            tagSurfaceParts(roots);
          }
          if (config.windowStyle !== "paseo") {
            tagWindowChrome(roots);
          }
          if (config.minimalSidebarFooter || config.hideSchedulesNav) {
            tagSidebarUtilityWrappers(roots);
          }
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
          if (config.zhUiPatch && config.locale === "zh") {
            if (!config.uiSurfaceSkin) {
              tagRouteGates(roots, false);
            }
            applyZhUiPatch(roots);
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
      return;
    }

    if (uiSurfaceChanged || pickersChanged || windowStyleChanged) {
      syncThemeVars(false);
    }

    if (uiSurfaceChanged && config.uiSurfaceSkin) {
      tagSurfaceParts(bodyArr);
    } else if (
      (pickersChanged && config.enhancedPickers && !config.uiSurfaceSkin) ||
      (uiSurfaceChanged && !config.uiSurfaceSkin && config.enhancedPickers)
    ) {
      tagSurfaceParts(bodyArr);
    }

    if (pickersChanged && config.enhancedPickers) {
      decorateProjectTriggers(bodyArr);
      decoratePopovers(bodyArr);
    } else if (localeChanged && config.enhancedPickers) {
      for (const pop of Array.from(doc.querySelectorAll(MODEL_POP_SEL))) {
        decorateModelPopover(pop);
      }
    }

    if (windowStyleChanged && config.windowStyle !== "paseo") {
      tagWindowChrome(bodyArr);
    }

    if (minimalFooterChanged && !config.minimalSidebarFooter) {
      stripAttributes([TS_FOOTER_EXTRA_ATTR]);
    }
    if (hideSchedulesChanged && !config.hideSchedulesNav) {
      stripAttributes([TS_SCHEDULES_WRAP_ATTR]);
    }
    if (
      (minimalFooterChanged && config.minimalSidebarFooter) ||
      (hideSchedulesChanged && config.hideSchedulesNav)
    ) {
      tagSidebarUtilityWrappers(bodyArr);
    }

    // 4. ZH localization — only run a full-document l10n pass when zhActive actually changes.
    if (zhActiveChanged) {
      if (nextZhActive) {
        if (!config.uiSurfaceSkin) {
          tagRouteGates(bodyArr, false);
        }
        applyZhUiPatch(bodyArr);
      } else {
        restoreZhUiPatch();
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
  const HAS_ASCII_WORD_RE = /[A-Za-z]{2}/;
  let lastDetachedPruneAt = 0;

  const pruneDetachedReferences = () => {
    const now = Date.now();
    if (now - lastDetachedPruneAt < 15_000) return;
    lastDetachedPruneAt = now;
    if (openedChip && openedChip.isConnected === false) openedChip = undefined;
    if (clickedThinking && clickedThinking.chip.isConnected === false) clickedThinking = undefined;
    cleanupProviderRailListeners(true);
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
    // O(1) short-circuit for streaming prose/code spans: they never contain permission/question dialogs.
    if (el.closest(STREAM_PROSE_SEL)) {
      return true;
    }
    if (
      el.closest('[data-testid="user-message"], [data-testid="assistant-message"]') &&
      !el.closest('[data-ts-part="permission"], [data-testid="question-form-card"], [data-testid="permission-plan-card"]')
    ) {
      return true;
    }
    // Exclude high-frequency ticking turn-working-indicator from the heavy full-surface pendingRoots pipeline.
    if (
      el.matches('[data-testid="turn-working-indicator"]') ||
      el.closest('[data-testid="turn-working-indicator"]')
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

  const isHighFreqAttrNoise = (el: WebElement, attrName: string): boolean => {
    if (el.closest("svg")) return true;
    if (el.closest('[data-testid="composer-track-scroll"]')) return true;
    if (attrName === "style") {
      const rawStyle = el.getAttribute("style");
      if (rawStyle && PURE_TRANSFORM_STYLE_RE.test(rawStyle)) return true;
    }
    return false;
  };

  const flushPendingMutations = () => {
    flushFrameId = null;
    if (disposed) {
      pendingRoots.clear();
      pendingZhRoots.clear();
      pendingComposerTargets.clear();
      pendingOverlayCandidates.clear();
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
            }
          } catch {
            // Ignore transient layout read error on detached node.
          }
        }
      }
      pendingOverlayCandidates.clear();
    }

    const composerTargets = distinctRoots(pendingComposerTargets);
    pendingComposerTargets.clear();
    const added = distinctRoots(pendingRoots);
    pendingRoots.clear();
    const zhOnly = distinctRoots(pendingZhRoots);
    pendingZhRoots.clear();
    const disclosureTargets = Array.from(pendingDisclosureTargets);
    pendingDisclosureTargets.clear();
    const disclosureRoots = distinctRoots(pendingDisclosureRoots);
    pendingDisclosureRoots.clear();

    if (composerTargets.length > 0 && config.uiSurfaceSkin) {
      try {
        tagComposerControls(composerTargets);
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
        tagSurfaceParts(added);
        decorateProjectTriggers(added);
        decoratePopovers(added);
        tagWindowChrome(added);
        if (config.minimalSidebarFooter || config.hideSchedulesNav) {
          tagSidebarUtilityWrappers(added);
        }
        if (config.zhUiPatch && config.locale === "zh") {
          if (!config.uiSurfaceSkin) {
            tagRouteGates(added, false);
          }
          applyZhUiPatch(added);
        }
      } catch {
        // Never break host UI rendering on transient DOM mismatch.
      }
    }

    if (zhOnly.length > 0 && config.zhUiPatch && config.locale === "zh") {
      try {
        applyZhUiPatch(zhOnly);
      } catch {
        // Never break host UI rendering on transient DOM mismatch.
      }
    }

    pruneDetachedReferences();

    if (
      config.enhancedPickers &&
      pickedModelAt > 0 &&
      Date.now() - pickedModelAt <= 3500 &&
      (added.length > 0 || composerTargets.length > 0) &&
      settleTimer === null
    ) {
      settleTimer = scheduleTimeout(() => {
        settleTimer = null;
        if (!disposed) checkThinkingFallback();
      }, 220);
    }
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
          if (
            !config.uiSurfaceSkin &&
            !config.enhancedPickers &&
            config.windowStyle === "paseo" &&
            !config.minimalSidebarFooter &&
            !config.hideSchedulesNav &&
            !(config.zhUiPatch && config.locale === "zh")
          ) {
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

          let queuedAny = false;
          for (const rec of records) {
            const t = rec.target as { nodeType?: number; parentElement?: WebElement | null } | null;
            const targetEl = t?.nodeType === 1 ? (t as unknown as WebElement) : t?.parentElement ?? null;

            if (rec.type === "childList" && rec.removedNodes.length > 0) {
              scheduleZhDisconnectedPrune();
            }

            if (config.uiSurfaceSkin && rec.type === "childList" && targetEl) {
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

            for (let i = 0; i < rec.addedNodes.length; i += 1) {
              const node = rec.addedNodes[i] as { nodeType?: number } | null;
              if (node?.nodeType === 3) {
                if (!config.zhUiPatch || config.locale !== "zh" || !targetEl) continue;
                const textNode = node as unknown as WebNode;
                const textVal = textNode.nodeValue ?? "";
                if (
                  !textVal ||
                  !HAS_ASCII_WORD_RE.test(textVal) ||
                  translatedTextNodes.get(textNode)?.applied === textVal ||
                  untranslatedTextNodes.get(textNode) === textVal ||
                  targetEl.closest(FAST_STREAM_CHAR_SKIP_SEL)
                ) {
                  continue;
                }
                if (
                  !targetEl.closest(OBSERVER_IGNORE_SEL) &&
                  !targetEl.closest(ZH_SKIP_SEL) &&
                  targetEl.closest(ZH_CHROME_SCOPE_SEL)
                ) {
                  pendingZhRoots.add(targetEl);
                  queuedAny = true;
                }
                continue;
              }
              if (node?.nodeType === 1) {
                const el = node as unknown as WebElement;
                if (el.closest(OBSERVER_IGNORE_SEL)) continue;
                if (!isStreamOrHistoryNoise(el)) {
                  pendingRoots.add(el);
                  queuedAny = true;
                } else if (!el.closest(STREAM_PROSE_SEL)) {
                  if (
                    config.uiSurfaceSkin &&
                    !el.matches('[data-testid="turn-working-indicator"]') &&
                    !el.closest('[data-testid="turn-working-indicator"]')
                  ) {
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
                    } else if (
                      !el.closest('[data-testid="user-message"], [data-testid="assistant-message"]') &&
                      el.querySelector(DISCLOSURE_SEL)
                    ) {
                      pendingDisclosureRoots.add(el);
                      queuedAny = true;
                    }
                  }
                  if (
                    config.zhUiPatch &&
                    config.locale === "zh" &&
                    !el.closest(ZH_SKIP_SEL) &&
                    (el.matches(ZH_TIMELINE_BADGE_SEL) ||
                      Boolean(el.closest(ZH_TIMELINE_BADGE_SEL)) ||
                      Boolean(el.querySelector(ZH_TIMELINE_BADGE_SEL)))
                  ) {
                    pendingZhRoots.add(el);
                    queuedAny = true;
                  }
                }
              }
            }
            if (!targetEl || !rec.attributeName) continue;
            if (targetEl.closest(OBSERVER_IGNORE_SEL)) continue;

            if (rec.attributeName === "style" && targetEl.hasAttribute("data-ts-depth")) {
              pendingRoots.add(targetEl);
              queuedAny = true;
              continue;
            }
            if (isHighFreqAttrNoise(targetEl, rec.attributeName)) continue;

            // With characterData disabled on document.body, refresh ZH chrome strings when
            // stateful aria-*/data-state/hidden attributes flip on non-chat/non-terminal chrome.
            if (
              config.zhUiPatch &&
              config.locale === "zh" &&
              (rec.attributeName === "data-state" ||
                rec.attributeName === "hidden" ||
                rec.attributeName.startsWith("aria-")) &&
              !targetEl.closest(FAST_STREAM_CHAR_SKIP_SEL) &&
              !targetEl.closest(`[data-history-row-id]`) &&
              !targetEl.closest(ZH_SKIP_SEL) &&
              targetEl.closest(ZH_CHROME_SCOPE_SEL)
            ) {
              pendingZhRoots.add(targetEl);
              queuedAny = true;
            }

            if (
              config.uiSurfaceSkin &&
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
              Date.now() - clickedPillAt < 1800 &&
              targetEl !== doc.body &&
              !targetEl.closest(`[data-history-row-id], ${STREAM_PROSE_SEL}`) &&
              !targetEl.closest(COMMON_OVERLAY_EXCLUDE_SEL)
            ) {
              pendingOverlayCandidates.add(targetEl);
              queuedAny = true;
            }
          }

          if (queuedAny) {
            scheduleFlush();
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
      cancelTrackedTimeout(settleTimer);
      settleTimer = null;
      cancelTrackedTimeout(zhPruneTimer);
      zhPruneTimer = null;
      cancelCssGuardFrame(CHROME_SURFACE_STYLE_ID);
      cancelCssGuardFrame(CHROME_PICKER_STYLE_ID);
      for (const id of trackedTimers) clearTimeout(id);
      trackedTimers.clear();
      if (typeof cancelAnimationFrame === "function") {
        for (const id of trackedFrames) cancelAnimationFrame(id);
      }
      trackedFrames.clear();
    });
    pendingRoots.clear();
    pendingZhRoots.clear();
    pendingComposerTargets.clear();
    pendingOverlayCandidates.clear();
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
    safeCleanup(() => cleanupProviderRailListeners(false));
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
      doc.documentElement.removeAttribute("data-ts-minimal-footer");
      doc.documentElement.removeAttribute("data-ts-hide-schedules");
      doc.documentElement.removeAttribute("data-ts-lang");
      doc.documentElement.removeAttribute("data-ts-pointer-focus-ring");
      doc.documentElement.removeAttribute(HIDDEN_DOC_ATTR);
    });
    safeCleanup(() => {
      for (const el of Array.from(
        doc.querySelectorAll(
          "[data-ts-rail], [data-ts-tip], [data-ts-default], [data-ts-desc], [data-ts-hint]",
        ),
      )) {
        el.remove();
      }
    });
    safeCleanup(() => {
      stripStampedTitles();
      stripAttributes([
        ...SURFACE_TS_ATTRS,
        ...PICKER_TS_ATTRS,
        ...WINDOW_TS_ATTRS,
        ...SIDEBAR_UTILITY_TS_ATTRS,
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
    setProviders(providers: ChromeRailProvider[]) {
      if (disposed) return;
      railProviders = providers;
      if (!config.enhancedPickers) return;
      for (const pop of Array.from(doc.querySelectorAll(MODEL_POP_SEL))) {
        decorateModelPopover(pop);
      }
    },
    dispose,
  };
}

export function disposeWebResources(): void {
  closeNativeColorPicker();
  removeStudioCss();
}
