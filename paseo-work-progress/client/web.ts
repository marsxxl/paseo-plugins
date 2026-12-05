import { Platform } from "react-native";
import {
  WorkProgressSettingsSchema,
  type WorkProgressSettingsValues,
} from "../shared/contracts";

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
}

declare const localStorage: WebStorage | undefined;
declare const navigator: WebNavigator | undefined;

const SETTINGS_CACHE_KEY = "paseo-work-progress:settings-v1";
const SPINNER_STYLE_ID = "pwp-spinner-styles";
const HIDDEN_ROOT_ATTR = "data-pwp-hidden";
const SPINNER_CSS =
  "@keyframes pwp-spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}" +
  '[data-pwp-spin="1"],[data-pwpspin="1"]{animation:pwp-spin 950ms linear infinite;will-change:transform}' +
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

/**
 * Injects the shared GPU-composited CSS @keyframes spinner stylesheet once on Web/Electron.
 * Zero JS frame loops and zero per-frame DOM style attribute mutations.
 */
export function ensureSpinnerStyles(): void {
  if (Platform.OS !== "web") return;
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

/**
 * Fallback dark-mode check via documentElement classes/attributes on Web/Electron
 * when a theme token cannot be parsed as hex/rgb (e.g. CSS variables).
 */
export function isWebDocumentDark(): boolean {
  if (Platform.OS !== "web") return false;
  const g = globalThis as unknown as WebGlobal | undefined;
  const docEl = g?.document?.documentElement;
  if (!docEl) return false;
  if (docEl.classList?.contains?.("dark")) return true;
  const className = typeof docEl.className === "string" ? docEl.className : "";
  if (/\bdark\b/i.test(className)) return true;
  const dataTheme = docEl.getAttribute?.("data-theme")?.toLowerCase();
  if (dataTheme === "dark") return true;
  const colorScheme = docEl.style?.getPropertyValue?.("color-scheme")?.toLowerCase();
  if (colorScheme === "dark") return true;
  return false;
}
