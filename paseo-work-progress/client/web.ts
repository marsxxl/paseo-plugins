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
const HIDDEN_ROOT_ATTR = "data-pwp-hidden";
const SPINNER_CSS =
  "@keyframes pwp-spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}" +
  '[data-pwp-spin="1"],[data-pwpspin="1"]{animation:pwp-spin 900ms steps(12,end) infinite;will-change:transform}' +
  `:root[${HIDDEN_ROOT_ATTR}="1"] [data-pwp-spin="1"],:root[${HIDDEN_ROOT_ATTR}="1"] [data-pwpspin="1"]{animation-play-state:paused;will-change:auto}` +
  "@media (prefers-reduced-motion: reduce){[data-pwp-spin=\"1\"],[data-pwpspin=\"1\"]{animation:none;will-change:auto}}";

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

export function removeSpinnerStyles(): void {
  if (Platform.OS === "web") {
    spinnerStyleRefCount = Math.max(0, spinnerStyleRefCount - 1);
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
  if (!existing) return;
  if (typeof existing.remove === "function") {
    existing.remove();
  } else if (existing.parentElement && typeof existing.parentElement.removeChild === "function") {
    existing.parentElement.removeChild(existing);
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
