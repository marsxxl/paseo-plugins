import type { PluginTheme } from "@getpaseo/plugin";
import { Platform } from "react-native";
import {
  type ProgressSource,
  ProgressSourceSchema,
  type StepStatus,
  StepStatusSchema,
  WorkProgressSettingsSchema,
  type WorkProgressSettingsValues,
} from "../shared/contracts";

export interface CachedTrackedStep {
  id: string;
  title: string;
  activeLabel?: string;
  status: StepStatus;
  startedAtMs?: number;
  completedAtMs?: number;
}

export interface CachedAgentProgressEntry {
  source: ProgressSource;
  steps: CachedTrackedStep[];
  planNote: string | null;
  turnStartedAtMs: number | null;
  turnEndedAtMs: number | null;
  stepsStartedAtMs: number | null;
  stepsEndedAtMs: number | null;
  lastTurnOutcome: "completed" | "failed" | "canceled" | null;
  cachedAgentUpdatedAtMs?: number | null;
  savedAtMs: number;
}

// Minimal structural web types kept strictly inside client/web.ts so tsconfig stays DOM-free.
interface WebStyleDecl {
  getPropertyValue(name: string): string;
  setProperty(name: string, value: string, priority?: string): void;
}

interface WebClassList {
  contains?(token: string): boolean;
}

interface WebElement {
  parentElement: WebElement | null;
  style: WebStyleDecl;
  className?: string;
  classList?: WebClassList;
  getAttribute?(name: string): string | null;
  setAttribute?(name: string, value: string): void;
  removeAttribute?(name: string): void;
  appendChild?(child: WebElement): void;
  removeChild?(child: WebElement): void;
  remove?(): void;
}

interface WebStyleElement extends WebElement {
  id?: string;
  textContent?: string | null;
}

interface WebTextAreaElement extends WebElement {
  value: string;
  readOnly?: boolean;
  focus?(): void;
  select?(): void;
  setSelectionRange?(start: number, end: number): void;
}

interface WebDocument {
  head?: WebElement | null;
  body?: WebElement | null;
  documentElement?: WebElement | null;
  activeElement?: { focus?(): void } | null;
  hidden?: boolean;
  visibilityState?: string;
  getElementById?(id: string): WebElement | null;
  createElement?(tagName: "style"): WebStyleElement;
  createElement?(tagName: "textarea"): WebTextAreaElement;
  createElement?(tagName: string): WebElement;
  execCommand?(commandId: string): boolean;
  addEventListener?(type: string, listener: () => void): void;
  removeEventListener?(type: string, listener: () => void): void;
}

interface WebStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

interface WebClipboard {
  writeText?(text: string): Promise<void>;
}

interface WebNavigator {
  clipboard?: WebClipboard;
}

interface WebGlobal {
  document?: WebDocument;
  getComputedStyle?: (el: WebElement) => {
    backgroundColor?: string;
    colorScheme?: string;
  };
}

declare const localStorage: WebStorage | undefined;
declare const navigator: WebNavigator | undefined;

const SETTINGS_CACHE_KEY = "paseo-work-progress:settings-v1";
const SNAPSHOTS_CACHE_KEY = "paseo-work-progress:snapshots-v1";
const MAX_CACHED_PROGRESS_AGENTS = 30;
const MAX_CACHED_STEPS_PER_AGENT = 24;
const CACHED_PROGRESS_TTL_MS = 14 * 24 * 60 * 60_000;
const SPINNER_STYLE_ID = "pwp-spinner-styles";
const PWP_MOTION_STYLE_ID = "pwp-motion-styles";
const PWP_HIDE_NATIVE_TASK_STYLE_ID = "pwp-hide-native-task-styles";
const HIDE_NATIVE_TASK_ROOT_ATTR = "data-pwp-hide-native-task";
const HIDDEN_ROOT_ATTR = "data-pwp-hidden";
const PWP_HIDE_NATIVE_TASK_CSS =
  `:root[${HIDE_NATIVE_TASK_ROOT_ATTR}="true"] [data-testid="composer-track-scroll"]:has([data-testid="plugin-composer-pill-paseo-work-progress-progress"], [data-pwp-progress-pill="1"]) [data-testid="agent-task-list-header"]{display:none !important;}`;

function stampPluginIgnoreAttrs(el: WebElement): void {
  el.setAttribute?.("data-pcn-ignore", "1");
  el.setAttribute?.("data-pfd-ignore", "1");
  el.setAttribute?.("data-ts-ignore", "1");
}
const SPINNER_CSS =
  "@keyframes pwp-spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}" +
  '[data-pwp-spin="1"],[data-pwpspin="1"]{animation:pwp-spin 900ms steps(12,end) infinite;will-change:transform}' +
  `:root[${HIDDEN_ROOT_ATTR}="1"] [data-pwp-spin="1"],:root[${HIDDEN_ROOT_ATTR}="1"] [data-pwpspin="1"]{animation-play-state:paused;will-change:auto}` +
  "@media (prefers-reduced-motion: reduce){[data-pwp-spin=\"1\"],[data-pwpspin=\"1\"]{animation:none;will-change:auto}}";

const PWP_MOTION_CSS = `
@keyframes pwp-step-pop {
  0% { transform: scale(0.72); opacity: 0.45; }
  55% { transform: scale(1.12); opacity: 1; }
  100% { transform: scale(1); opacity: 1; }
}
@keyframes pwp-step-sweep {
  0% { transform: scaleX(0); opacity: 0.85; }
  70% { transform: scaleX(1); opacity: 0.55; }
  100% { transform: scaleX(1); opacity: 0; }
}
@keyframes pwp-copy-ring {
  0% { transform: scale(0.72); opacity: 0.55; }
  100% { transform: scale(1.45); opacity: 0; }
}
@keyframes pwp-check-pop {
  0% { transform: scale(0.7); opacity: 0.35; }
  65% { transform: scale(1.1); opacity: 1; }
  100% { transform: scale(1); opacity: 1; }
}
[data-pwp-step-done="1"], [data-pwpstepdone="1"] {
  animation: pwp-step-pop 280ms cubic-bezier(0.22, 1.18, 0.36, 1) both;
}
[data-pwp-step-sweep="1"], [data-pwpstepsweep="1"] {
  transform-origin: left center;
  animation: pwp-step-sweep 420ms cubic-bezier(0.22, 1, 0.36, 1) 70ms both;
}
[data-pwp-copy-check="1"], [data-pwpcopycheck="1"] {
  animation: pwp-check-pop 220ms cubic-bezier(0.22, 1.18, 0.36, 1) both;
}
[data-pwp-copy-ring="1"], [data-pwpcopyring="1"] {
  animation: pwp-copy-ring 340ms cubic-bezier(0.16, 1, 0.3, 1) both;
}
@media (prefers-reduced-motion: reduce) {
  [data-pwp-step-done="1"], [data-pwpstepdone="1"],
  [data-pwp-step-sweep="1"], [data-pwpstepsweep="1"],
  [data-pwp-copy-check="1"], [data-pwpcopycheck="1"],
  [data-pwp-copy-ring="1"], [data-pwpcopyring="1"] {
    animation: none !important;
  }
}
`;

export function ensureWorkProgressMotionStyles(): void {
  if (Platform.OS !== "web") return;
  const g = globalThis as unknown as WebGlobal | undefined;
  const doc = g?.document;
  if (!doc || typeof doc.getElementById !== "function" || typeof doc.createElement !== "function") {
    return;
  }
  if (doc.getElementById(PWP_MOTION_STYLE_ID)) return;
  const host = doc.head ?? doc.body ?? doc.documentElement;
  if (!host || typeof host.appendChild !== "function") return;
  const styleEl = doc.createElement("style");
  styleEl.id = PWP_MOTION_STYLE_ID;
  stampPluginIgnoreAttrs(styleEl);
  styleEl.textContent = PWP_MOTION_CSS;
  host.appendChild(styleEl);
}

/**
 * Pure-CSS opt-in hiding of Paseo v0.22.1's duplicate native task pill (`agent-task-list-header`)
 * scoped strictly via `:has()` to composer tracks where `paseo-work-progress`'s own pill is mounted.
 */
export function syncHideNativeTaskPillStyle(enabled: boolean): void {
  if (Platform.OS !== "web") return;
  const g = globalThis as unknown as WebGlobal | undefined;
  const doc = g?.document;
  if (!doc) return;
  doc.documentElement?.setAttribute?.(HIDE_NATIVE_TASK_ROOT_ATTR, enabled ? "true" : "false");
  if (
    enabled &&
    typeof doc.getElementById === "function" &&
    typeof doc.createElement === "function" &&
    !doc.getElementById(PWP_HIDE_NATIVE_TASK_STYLE_ID)
  ) {
    const host = doc.head ?? doc.body ?? doc.documentElement;
    if (host && typeof host.appendChild === "function") {
      const styleEl = doc.createElement("style");
      styleEl.id = PWP_HIDE_NATIVE_TASK_STYLE_ID;
      stampPluginIgnoreAttrs(styleEl);
      styleEl.textContent = PWP_HIDE_NATIVE_TASK_CSS;
      host.appendChild(styleEl);
    }
  }
}

export function disposeHideNativeTaskPillStyle(): void {
  if (Platform.OS !== "web") return;
  const g = globalThis as unknown as WebGlobal | undefined;
  const doc = g?.document;
  if (!doc) return;
  doc.documentElement?.removeAttribute?.(HIDE_NATIVE_TASK_ROOT_ATTR);
  if (typeof doc.getElementById !== "function") return;
  const existing = doc.getElementById(PWP_HIDE_NATIVE_TASK_STYLE_ID);
  if (existing) {
    if (typeof existing.remove === "function") {
      existing.remove();
    } else if (existing.parentElement && typeof existing.parentElement.removeChild === "function") {
      existing.parentElement.removeChild(existing);
    }
  }
}

let spinnerVisibilityCleanup: (() => void) | null = null;

export function readCachedWorkProgressSettings(): WorkProgressSettingsValues | null {
  if (Platform.OS !== "web" || typeof localStorage === "undefined") {
    return null;
  }
  try {
    const raw = localStorage.getItem(SETTINGS_CACHE_KEY);
    if (!raw) return null;
    const parsed = WorkProgressSettingsSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function writeCachedWorkProgressSettings(values: WorkProgressSettingsValues): void {
  if (Platform.OS !== "web" || typeof localStorage === "undefined") {
    return;
  }
  try {
    const serialized = JSON.stringify(values);
    if (localStorage.getItem(SETTINGS_CACHE_KEY) === serialized) return;
    localStorage.setItem(SETTINGS_CACHE_KEY, serialized);
  } catch {
    // Ignore storage quota or restricted-context errors.
  }
}

function asOptionalFiniteMs(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : undefined;
}

function asNullableFiniteMs(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}

function resolveSnapshotsCacheKey(hostId?: string | null): string {
  const trimmed = typeof hostId === "string" ? hostId.trim() : "";
  return trimmed ? `${SNAPSHOTS_CACHE_KEY}:${trimmed}` : SNAPSHOTS_CACHE_KEY;
}

export function readCachedAgentProgressMap(
  hostId?: string | null,
): Map<string, CachedAgentProgressEntry> {
  const result = new Map<string, CachedAgentProgressEntry>();
  if (Platform.OS !== "web" || typeof localStorage === "undefined") {
    return result;
  }
  try {
    const raw = localStorage.getItem(resolveSnapshotsCacheKey(hostId));
    if (!raw) return result;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return result;
    const now = Date.now();
    const validEntries: Array<[string, CachedAgentProgressEntry]> = [];
    for (const [agentId, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!agentId || !value || typeof value !== "object" || Array.isArray(value)) continue;
      const rec = value as Record<string, unknown>;
      const savedAtMs = asOptionalFiniteMs(rec.savedAtMs);
      if (savedAtMs === undefined || now - savedAtMs > CACHED_PROGRESS_TTL_MS) continue;
      const sourceParsed = ProgressSourceSchema.safeParse(rec.source);
      if (!sourceParsed.success) continue;
      if (!Array.isArray(rec.steps) || rec.steps.length === 0) continue;
      const steps: CachedTrackedStep[] = [];
      for (const rawStep of rec.steps.slice(0, MAX_CACHED_STEPS_PER_AGENT)) {
        if (!rawStep || typeof rawStep !== "object" || Array.isArray(rawStep)) continue;
        const s = rawStep as Record<string, unknown>;
        if (typeof s.id !== "string" || !s.id || typeof s.title !== "string" || !s.title) continue;
        const statusParsed = StepStatusSchema.safeParse(s.status);
        if (!statusParsed.success) continue;
        const startedAtMs = asOptionalFiniteMs(s.startedAtMs);
        const completedAtMs = asOptionalFiniteMs(s.completedAtMs);
        steps.push({
          id: s.id,
          title: s.title.slice(0, 200),
          ...(typeof s.activeLabel === "string" && s.activeLabel
            ? { activeLabel: s.activeLabel.slice(0, 200) }
            : {}),
          status: statusParsed.data,
          ...(startedAtMs !== undefined ? { startedAtMs } : {}),
          ...(completedAtMs !== undefined ? { completedAtMs } : {}),
        });
      }
      if (steps.length === 0) continue;
      const outcome =
        rec.lastTurnOutcome === "completed" ||
        rec.lastTurnOutcome === "failed" ||
        rec.lastTurnOutcome === "canceled"
          ? rec.lastTurnOutcome
          : null;
      const cachedAgentUpdatedAtMs = asNullableFiniteMs(rec.cachedAgentUpdatedAtMs);
      validEntries.push([
        agentId,
        {
          source: sourceParsed.data,
          steps,
          planNote: typeof rec.planNote === "string" ? rec.planNote.slice(0, 240) : null,
          turnStartedAtMs: asNullableFiniteMs(rec.turnStartedAtMs),
          turnEndedAtMs: asNullableFiniteMs(rec.turnEndedAtMs),
          stepsStartedAtMs: asNullableFiniteMs(rec.stepsStartedAtMs),
          stepsEndedAtMs: asNullableFiniteMs(rec.stepsEndedAtMs),
          lastTurnOutcome: outcome,
          ...(cachedAgentUpdatedAtMs !== null ? { cachedAgentUpdatedAtMs } : {}),
          savedAtMs,
        },
      ]);
    }
    validEntries.sort((a, b) => b[1].savedAtMs - a[1].savedAtMs);
    // Insert oldest-first so Map iteration order matches LRU eviction (oldest key first).
    for (const [agentId, entry] of validEntries.slice(0, MAX_CACHED_PROGRESS_AGENTS).reverse()) {
      result.set(agentId, entry);
    }
  } catch {
    // Ignore corrupt cache or restricted-context errors.
  }
  return result;
}

export function writeCachedAgentProgressMap(
  entries: ReadonlyMap<string, CachedAgentProgressEntry>,
  hostId?: string | null,
): void {
  if (Platform.OS !== "web" || typeof localStorage === "undefined") {
    return;
  }
  try {
    const cacheKey = resolveSnapshotsCacheKey(hostId);
    const now = Date.now();
    const ranked = [...entries.entries()]
      .filter(([, entry]) => entry.steps.length > 0 && now - entry.savedAtMs <= CACHED_PROGRESS_TTL_MS)
      .sort((a, b) => b[1].savedAtMs - a[1].savedAtMs)
      .slice(0, MAX_CACHED_PROGRESS_AGENTS);
    const payload: Record<string, CachedAgentProgressEntry> = {};
    for (const [agentId, entry] of ranked) {
      payload[agentId] = {
        ...entry,
        steps: entry.steps.slice(0, MAX_CACHED_STEPS_PER_AGENT),
      };
    }
    const serialized = JSON.stringify(payload);
    if (localStorage.getItem(cacheKey) === serialized) return;
    localStorage.setItem(cacheKey, serialized);
  } catch {
    // Ignore storage quota or restricted-context errors.
  }
}

export async function copyWorkProgressText(text: string): Promise<boolean> {
  if (Platform.OS !== "web") {
    return false;
  }
  try {
    if (typeof navigator !== "undefined" && typeof navigator.clipboard?.writeText === "function") {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to textarea execCommand fallback.
  }

  const g = globalThis as unknown as WebGlobal | undefined;
  const doc = g?.document;
  const body = doc?.body;
  if (
    !doc ||
    !body ||
    typeof doc.createElement !== "function" ||
    typeof body.appendChild !== "function" ||
    typeof doc.execCommand !== "function"
  ) {
    return false;
  }

  const prevActive = doc.activeElement;
  const textarea = doc.createElement("textarea");
  try {
    textarea.value = text;
    textarea.readOnly = true;
    textarea.setAttribute?.("aria-hidden", "true");
    textarea.style.setProperty("position", "fixed");
    textarea.style.setProperty("top", "-9999px");
    textarea.style.setProperty("left", "-9999px");
    textarea.style.setProperty("opacity", "0");
    textarea.style.setProperty("pointer-events", "none");
    body.appendChild(textarea);
    textarea.focus?.();
    textarea.select?.();
    textarea.setSelectionRange?.(0, text.length);
    return Boolean(doc.execCommand("copy"));
  } catch {
    return false;
  } finally {
    if (typeof textarea.remove === "function") {
      textarea.remove();
    } else if (textarea.parentElement && typeof textarea.parentElement.removeChild === "function") {
      textarea.parentElement.removeChild(textarea);
    }
    try {
      prevActive?.focus?.();
    } catch {
      // Ignore focus restoration errors.
    }
  }
}

export function isWebDocumentHidden(): boolean {
  if (Platform.OS !== "web") return false;
  const g = globalThis as unknown as WebGlobal | undefined;
  const doc = g?.document;
  if (!doc) return false;
  return Boolean(doc.hidden || doc.visibilityState === "hidden");
}

export function subscribeWebVisibilityChange(
  onChange: (hidden: boolean) => void,
): () => void {
  if (Platform.OS !== "web") return () => {};
  const g = globalThis as unknown as WebGlobal | undefined;
  const doc = g?.document;
  if (!doc || typeof doc.addEventListener !== "function") return () => {};
  let lastHidden = Boolean(doc.hidden || doc.visibilityState === "hidden");
  const handleVisibility = () => {
    const nextHidden = Boolean(doc.hidden || doc.visibilityState === "hidden");
    if (nextHidden === lastHidden) return;
    lastHidden = nextHidden;
    onChange(nextHidden);
  };
  doc.addEventListener("visibilitychange", handleVisibility);
  return () => {
    doc.removeEventListener?.("visibilitychange", handleVisibility);
  };
}

function syncSpinnerHiddenAttr(doc: WebDocument): void {
  const docEl = doc.documentElement;
  if (!docEl) return;
  if (doc.hidden || doc.visibilityState === "hidden") {
    docEl.setAttribute?.(HIDDEN_ROOT_ATTR, "1");
  } else {
    docEl.removeAttribute?.(HIDDEN_ROOT_ATTR);
  }
}

let spinnerStyleRefCount = 0;

/**
 * Injects the shared GPU-composited CSS @keyframes spinner stylesheet once on Web/Electron.
 * Zero JS frame loops and zero per-frame DOM style attribute mutations.
 */
export function ensureSpinnerStyles(): void {
  if (Platform.OS !== "web") return;
  spinnerStyleRefCount += 1;
  const g = globalThis as unknown as WebGlobal | undefined;
  const doc = g?.document;
  if (!doc || typeof doc.getElementById !== "function" || typeof doc.createElement !== "function") {
    return;
  }
  if (!doc.getElementById(SPINNER_STYLE_ID)) {
    const host = doc.head ?? doc.body ?? doc.documentElement;
    if (host && typeof host.appendChild === "function") {
      const styleEl = doc.createElement("style");
      styleEl.id = SPINNER_STYLE_ID;
      stampPluginIgnoreAttrs(styleEl);
      styleEl.textContent = SPINNER_CSS;
      host.appendChild(styleEl);
    }
  }
  syncSpinnerHiddenAttr(doc);
  if (!spinnerVisibilityCleanup && typeof doc.addEventListener === "function") {
    const onVisibility = () => syncSpinnerHiddenAttr(doc);
    doc.addEventListener("visibilitychange", onVisibility);
    spinnerVisibilityCleanup = () => {
      doc.removeEventListener?.("visibilitychange", onVisibility);
      doc.documentElement?.removeAttribute?.(HIDDEN_ROOT_ATTR);
    };
  }
}

export function removeSpinnerStyles(force = false): void {
  if (Platform.OS === "web") {
    spinnerStyleRefCount = force ? 0 : Math.max(0, spinnerStyleRefCount - 1);
    if (spinnerStyleRefCount > 0) return;
  }
  if (spinnerVisibilityCleanup) {
    try {
      spinnerVisibilityCleanup();
    } catch {
      // Ignore cleanup errors during teardown.
    }
    spinnerVisibilityCleanup = null;
  }
  if (Platform.OS !== "web") return;
  const g = globalThis as unknown as WebGlobal | undefined;
  const doc = g?.document;
  if (!doc) return;
  doc.documentElement?.removeAttribute?.(HIDDEN_ROOT_ATTR);
  if (typeof doc.getElementById !== "function") {
    return;
  }
  const existing = doc.getElementById(SPINNER_STYLE_ID);
  if (existing) {
    if (typeof existing.remove === "function") {
      existing.remove();
    } else if (existing.parentElement && typeof existing.parentElement.removeChild === "function") {
      existing.parentElement.removeChild(existing);
    }
  }
  const motionExisting = doc.getElementById(PWP_MOTION_STYLE_ID);
  if (motionExisting) {
    if (typeof motionExisting.remove === "function") {
      motionExisting.remove();
    } else if (
      motionExisting.parentElement &&
      typeof motionExisting.parentElement.removeChild === "function"
    ) {
      motionExisting.parentElement.removeChild(motionExisting);
    }
  }
}

const DARK_THEME_CLASS_RE =
  /\b(?:dark|darkZinc|darkMidnight|darkClaude|darkGhostty|darkNikus|darkPureBlack|pluginDark)\b/i;
const LIGHT_THEME_CLASS_RE = /\b(?:light|pluginLight)\b/i;

/**
 * Fallback dark-mode check via documentElement/body classes, attributes, and computed
 * background luminance on Web/Electron when a theme token cannot be parsed directly.
 */
export function isWebDocumentDark(): boolean {
  if (Platform.OS !== "web") return false;
  const g = globalThis as unknown as WebGlobal | undefined;
  const doc = g?.document;
  if (!doc) return false;
  const docEl = doc.documentElement ?? null;
  const body = doc.body ?? null;

  for (const el of [docEl, body]) {
    if (!el) continue;
    const dataTheme = (el.getAttribute?.("data-theme") ?? "").toLowerCase();
    if (dataTheme.includes("dark")) return true;
    if (dataTheme.includes("light")) return false;
    const className = typeof el.className === "string" ? el.className : "";
    if (DARK_THEME_CLASS_RE.test(className)) return true;
    if (LIGHT_THEME_CLASS_RE.test(className)) return false;
    if (el.classList?.contains?.("dark")) return true;
    if (el.classList?.contains?.("light")) return false;
    const colorScheme = el.style?.getPropertyValue?.("color-scheme")?.toLowerCase();
    if (colorScheme === "dark") return true;
    if (colorScheme === "light") return false;
  }

  if (typeof g?.getComputedStyle === "function") {
    for (const el of [body, docEl]) {
      if (!el) continue;
      try {
        const cs = g.getComputedStyle(el);
        const bg = cs.backgroundColor ?? "";
        const rgb = bg.match(
          /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?/,
        );
        if (rgb) {
          const alpha = rgb[4] !== undefined ? Number(rgb[4]) : 1;
          if (Number.isFinite(alpha) && alpha > 0.05) {
            const lum =
              (0.299 * Number(rgb[1]) + 0.587 * Number(rgb[2]) + 0.114 * Number(rgb[3])) / 255;
            if (Number.isFinite(lum)) return lum < 0.48;
          }
        }
        if (cs.colorScheme === "dark") return true;
        if (cs.colorScheme === "light") return false;
      } catch {
        // Ignore computed-style errors in restricted contexts.
      }
    }
  }

  return false;
}

export type CenterToastVariant = "default" | "info" | "success" | "warning" | "error";

export interface CenterToastOptions {
  readonly variant?: CenterToastVariant;
  readonly durationMs?: number;
  readonly theme?: PluginTheme | null;
}

interface ToastWebRect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly width: number;
  readonly height: number;
}

interface ToastWebEl {
  id: string;
  isConnected?: boolean;
  textContent: string | null;
  innerHTML: string;
  style: { setProperty(name: string, value: string): void };
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
  querySelector(selector: string): ToastWebEl | null;
  getBoundingClientRect(): ToastWebRect;
  appendChild(child: ToastWebEl): ToastWebEl;
  remove(): void;
}

interface ToastWebDoc {
  readonly head?: ToastWebEl | null;
  readonly body?: ToastWebEl | null;
  getElementById(id: string): ToastWebEl | null;
  createElement(tag: string): ToastWebEl;
  querySelectorAll(selector: string): ArrayLike<ToastWebEl>;
}

interface ToastWebWin {
  readonly innerWidth?: number;
  readonly innerHeight?: number;
  getComputedStyle?(el: ToastWebEl): { display?: string; visibility?: string; opacity?: string } | null;
  requestAnimationFrame?(cb: () => void): number;
  cancelAnimationFrame?(id: number): void;
}

const PWP_TOAST_ID = "pwp-center-toast";
const PWP_TOAST_STYLE_ID = "pwp-center-toast-styles";
const PWP_CENTER_TOAST_ATTR = "data-paseo-center-toast";

const PWP_TOAST_ICON_SVGS: Record<"info" | "success" | "warning" | "error", string> = {
  success:
    '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/></svg>',
  info:
    '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>',
  warning:
    '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>',
  error:
    '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="m15 9-6 6"/><path d="m9 9 6 6"/></svg>',
};

const PWP_TOAST_CSS = `
#${PWP_TOAST_ID} {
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
  border: 1px solid var(--pwp-toast-border, rgba(15, 23, 42, 0.1));
  background-color: var(--pwp-toast-bg, #ffffff);
  color: var(--pwp-toast-fg, #111827);
  box-shadow: var(--pwp-toast-shadow, 0 14px 36px -6px rgba(15, 23, 42, 0.16), 0 4px 12px -2px rgba(15, 23, 42, 0.08));
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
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
#${PWP_TOAST_ID}[data-visible="1"] {
  opacity: 1;
  transform: translate3d(-50%, -50%, 0) scale(1);
}
#${PWP_TOAST_ID} .pwp-toast-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 18px;
  height: 18px;
  color: var(--pwp-toast-accent, #16a34a);
}
#${PWP_TOAST_ID} .pwp-toast-icon svg {
  display: block;
  width: 16px;
  height: 16px;
}
#${PWP_TOAST_ID} .pwp-toast-text {
  min-width: 0;
  word-break: break-word;
}
@media (prefers-reduced-motion: reduce) {
  #${PWP_TOAST_ID} {
    transition: none;
    transform: translate3d(-50%, -50%, 0);
  }
}
`;

let pwpToastRaf1: number | null = null;
let pwpToastRaf2: number | null = null;
let pwpToastHideTimer: ReturnType<typeof setTimeout> | null = null;
let pwpToastRemoveTimer: ReturnType<typeof setTimeout> | null = null;

function clearPwpToastTimers(win?: ToastWebWin): void {
  if (pwpToastRaf1 !== null) {
    win?.cancelAnimationFrame?.(pwpToastRaf1);
    pwpToastRaf1 = null;
  }
  if (pwpToastRaf2 !== null) {
    win?.cancelAnimationFrame?.(pwpToastRaf2);
    pwpToastRaf2 = null;
  }
  if (pwpToastHideTimer !== null) {
    clearTimeout(pwpToastHideTimer);
    pwpToastHideTimer = null;
  }
  if (pwpToastRemoveTimer !== null) {
    clearTimeout(pwpToastRemoveTimer);
    pwpToastRemoveTimer = null;
  }
}

function parsePwpColorLum(color: string | undefined): number | null {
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

function isPwpDeckHidden(el: ToastWebEl, win?: ToastWebWin): boolean {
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
  const cs = win?.getComputedStyle?.(el);
  return Boolean(cs && (cs.display === "none" || cs.visibility === "hidden" || cs.opacity === "0"));
}

function resolvePwpCenterCoords(doc: ToastWebDoc, win?: ToastWebWin): { left: string; top: string } {
  const vw = typeof win?.innerWidth === "number" && win.innerWidth > 0 ? win.innerWidth : 0;
  const vh = typeof win?.innerHeight === "number" && win.innerHeight > 0 ? win.innerHeight : 0;
  const decks = Array.from(doc.querySelectorAll('[data-testid^="workspace-deck-entry-"]'));
  for (let i = 0; i < decks.length; i += 1) {
    const deck = decks[i];
    if (isPwpDeckHidden(deck, win)) continue;
    const rect = deck.getBoundingClientRect();
    if (rect.width < 240 || rect.height < 200) continue;
    if (vw > 0 && (rect.right <= 0 || rect.left >= vw)) continue;
    if (vh > 0 && (rect.bottom <= 0 || rect.top >= vh)) continue;

    let leftEdge = rect.left;
    let rightEdge = rect.right;
    const explorer = deck.querySelector('[data-testid="workspace-explorer-sidebar"]');
    if (explorer && !isPwpDeckHidden(explorer, win)) {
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

export function showCenterWebToast(message: string, options?: CenterToastOptions): boolean {
  if (Platform.OS !== "web") return false;
  const g = globalThis as unknown as { document?: ToastWebDoc; window?: ToastWebWin };
  const doc = g.document;
  const win = g.window;
  const body = doc?.body;
  if (!doc || !body) return false;

  const rawVariant = options?.variant ?? "info";
  const variant: "info" | "success" | "warning" | "error" =
    rawVariant === "default" ? "info" : rawVariant;
  const theme = options?.theme ?? null;
  const durationMs =
    options?.durationMs ?? (variant === "error" ? 3200 : message.length > 28 ? 2600 : 2000);

  if (!doc.getElementById(PWP_TOAST_STYLE_ID)) {
    const host = doc.head ?? body;
    const styleEl = doc.createElement("style");
    styleEl.id = PWP_TOAST_STYLE_ID;
    styleEl.setAttribute("data-ts-ignore", "1");
    styleEl.setAttribute("data-pfd-ignore", "1");
    styleEl.setAttribute("data-pcn-ignore", "1");
    styleEl.textContent = PWP_TOAST_CSS;
    host.appendChild(styleEl);
  }

  clearPwpToastTimers(win);

  const others = doc.querySelectorAll(`[${PWP_CENTER_TOAST_ATTR}="1"]`);
  for (let i = 0; i < others.length; i += 1) {
    const other = others[i];
    if (other && other.id !== PWP_TOAST_ID) {
      other.remove();
    }
  }

  let el = doc.getElementById(PWP_TOAST_ID);
  const wasCreated = !el;
  if (!el) {
    el = doc.createElement("div");
    el.id = PWP_TOAST_ID;
    el.setAttribute(PWP_CENTER_TOAST_ATTR, "1");
    el.setAttribute("data-ts-ignore", "1");
    el.setAttribute("data-pfd-ignore", "1");
    el.setAttribute("data-pcn-ignore", "1");
    el.setAttribute("data-visible", "0");
    const iconSpan = doc.createElement("span");
    iconSpan.setAttribute("class", "pwp-toast-icon");
    iconSpan.setAttribute("aria-hidden", "true");
    const textSpan = doc.createElement("span");
    textSpan.setAttribute("class", "pwp-toast-text");
    el.appendChild(iconSpan);
    el.appendChild(textSpan);
    body.appendChild(el);
  }

  el.setAttribute("role", variant === "error" ? "alert" : "status");
  el.setAttribute("aria-live", variant === "error" ? "assertive" : "polite");
  el.setAttribute("data-variant", variant);

  const iconEl = el.querySelector(".pwp-toast-icon");
  const textEl = el.querySelector(".pwp-toast-text");
  if (iconEl) iconEl.innerHTML = PWP_TOAST_ICON_SVGS[variant];
  if (textEl) textEl.textContent = message;

  const s0Lum = parsePwpColorLum(theme?.colors.surface0);
  const isDark = s0Lum !== null ? s0Lum < 0.48 : isWebDocumentDark();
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

  el.style.setProperty("--pwp-toast-bg", bg);
  el.style.setProperty("--pwp-toast-fg", fg);
  el.style.setProperty("--pwp-toast-border", border);
  el.style.setProperty("--pwp-toast-shadow", shadow);
  el.style.setProperty("--pwp-toast-accent", accent);

  const coords = resolvePwpCenterCoords(doc, win);
  el.style.setProperty("left", coords.left);
  el.style.setProperty("top", coords.top);

  const reveal = () => {
    doc.getElementById(PWP_TOAST_ID)?.setAttribute("data-visible", "1");
  };

  if (wasCreated || el.getAttribute("data-visible") !== "1") {
    if (win?.requestAnimationFrame) {
      pwpToastRaf1 = win.requestAnimationFrame(() => {
        pwpToastRaf1 = null;
        if (win.requestAnimationFrame) {
          pwpToastRaf2 = win.requestAnimationFrame(() => {
            pwpToastRaf2 = null;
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

  pwpToastHideTimer = setTimeout(() => {
    pwpToastHideTimer = null;
    const current = doc.getElementById(PWP_TOAST_ID);
    if (!current) return;
    current.setAttribute("data-visible", "0");
    pwpToastRemoveTimer = setTimeout(() => {
      pwpToastRemoveTimer = null;
      const stale = doc.getElementById(PWP_TOAST_ID);
      if (stale && stale.getAttribute("data-visible") === "0") {
        stale.remove();
      }
    }, 200);
  }, durationMs);
  return true;
}

export function disposeCenterWebToast(): void {
  if (Platform.OS !== "web") return;
  const g = globalThis as unknown as { document?: ToastWebDoc; window?: ToastWebWin };
  clearPwpToastTimers(g.window);
  g.document?.getElementById?.(PWP_TOAST_ID)?.remove?.();
  g.document?.getElementById?.(PWP_TOAST_STYLE_ID)?.remove?.();
}
