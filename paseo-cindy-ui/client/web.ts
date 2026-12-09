import { Platform } from "react-native";
import type { CindyStrings } from "./i18n";
import { CINDY_COLORS, type CindySurfaceTokens } from "./palette";
import type {
  CindyWorkspaceActionTarget,
  CindyWorkspaceMenuCallbacks,
  CindyWorkspaceMenuMode,
} from "./workspace-actions-modal";

/**
 * Browser / Electron Web-only DOM helpers for paseo-cindy-ui.
 * All exports are gated on `Platform.OS === "web"` and fall back cleanly on iOS/Android.
 *
 * Design & performance guarantees (AGENTS.md Rule #2):
 * - Zero MutationObserver: hiding duplicate native model buttons and widening our own
 *   model picker popover shell both use pure CSS `:has()`, scoped strictly to Cindy's
 *   data attributes. New Workspace & Draft screens never match and always keep native controls.
 * - Single delegated `contextmenu` listener on the sidebar root container (zero per-row DOM listeners).
 * - Crisp opaque Cindy floating menu surface (zero backdrop-filter blur cost).
 * - Running breathing animation uses compositor-only `opacity` and freezes automatically
 *   when `document.hidden` is true or `prefers-reduced-motion: reduce` is active.
 */

const STYLE_ELEMENT_ID = "paseo-cindy-ui-web-style";
const DELETED_HISTORY_STYLE_ID = "paseo-cindy-ui-deleted-history-style";
const MENU_ELEMENT_ID = "paseo-cindy-ui-context-menu";
const HIDE_NATIVE_ATTR = "data-cindy-hide-native-model";
const AGENT_INPUT_ATTR = "data-cindy-agent-input";
const PILL_PRESENT_ATTR = "data-cindy-pill-present";
const NATIVE_REVEAL_ATTR = "data-cindy-native-reveal";
const HIDDEN_DOC_ATTR = "data-cindy-doc-hidden";
const ROW_MENU_KEY_ATTR = "data-cindy-row-key";
const DELETED_ROW_ATTR = "data-cindy-deleted-row";
const MODEL_POPOVER_ATTR = "data-cindy-model-popover";
const CINDY_MODEL_PILL_SELECTOR =
  '[data-cindy-model-pill="1"], [data-testid="plugin-composer-pill-cindy-ui-model"], [data-testid="plugin-composer-pill-paseo-cindy-ui-model"]';
const CACHE_KEY_HIDE_NATIVE = "paseo-cindy-ui.hideNativeModelControls";
const WEB_SINGLETON_KEY = Symbol.for("paseo.cindy-ui.web");
const MAX_HIDDEN_HISTORY_ROWS = 64;
const SAFE_ROW_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const SAFE_TESTID_RE = /^[A-Za-z0-9._:-]{1,300}$/;
const NATIVE_AGENT_ROW_PREFIX = "agent-row-";
const NATIVE_AGENT_ROW_CHILD_PREFIXES = [
  "agent-row-title-",
  "agent-row-workspace-",
  "agent-row-project-",
  "agent-row-branch-",
] as const;

interface WebStyleLike {
  position: string;
  left: string;
  top: string;
  zIndex: string;
  minWidth: string;
  maxWidth: string;
  width: string;
  height: string;
  padding: string;
  margin: string;
  borderRadius: string;
  backgroundColor: string;
  border: string;
  boxShadow: string;
  color: string;
  fontSize: string;
  fontWeight: string;
  fontFamily: string;
  lineHeight: string;
  display: string;
  flexDirection: string;
  alignItems: string;
  justifyContent: string;
  flex: string;
  gap: string;
  cursor: string;
  userSelect: string;
  outline: string;
  overflow: string;
  textOverflow: string;
  whiteSpace: string;
  boxSizing: string;
  textAlign: string;
  opacity: string;
  getPropertyValue(name: string): string;
  getPropertyPriority?(name: string): string;
  setProperty(name: string, value: string, priority?: string): void;
  removeProperty(name: string): void;
}

export interface CindyWebRect {
  width: number;
  height: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

type WebRectLike = CindyWebRect;

interface WebEventLike {
  target: unknown;
  clientX?: number;
  clientY?: number;
  key?: string;
  keyCode?: number;
  isComposing?: boolean;
  preventDefault(): void;
  stopPropagation(): void;
}

interface WebElementLike {
  id: string;
  nodeType?: number;
  isConnected?: boolean;
  parentElement: WebElementLike | null;
  value?: string;
  type?: string;
  disabled?: boolean;
  placeholder?: string;
  textContent: string | null;
  innerHTML: string;
  style: WebStyleLike;
  contains(node: unknown): boolean;
  closest?(selector: string): WebElementLike | null;
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
  getBoundingClientRect(): WebRectLike;
  querySelector?(selector: string): WebElementLike | null;
  querySelectorAll?(selector: string): ArrayLike<WebElementLike>;
  appendChild(child: WebElementLike): WebElementLike;
  remove(): void;
  click?(): void;
  focus?(): void;
  select?(): void;
  addEventListener(type: string, listener: (event: WebEventLike) => void, capture?: boolean): void;
  removeEventListener(type: string, listener: (event: WebEventLike) => void, capture?: boolean): void;
}

interface WebDocumentLike {
  documentElement?: {
    setAttribute(name: string, value: string): void;
    removeAttribute(name: string): void;
  };
  body?: WebElementLike | null;
  head?: {
    appendChild(node: unknown): void;
  };
  activeElement?: unknown;
  hidden?: boolean;
  getElementById(id: string): WebElementLike | null;
  querySelector(selector: string): WebElementLike | null;
  querySelectorAll?(selector: string): ArrayLike<WebElementLike>;
  createElement(tag: string): WebElementLike;
  execCommand?(commandId: string): boolean;
  addEventListener(type: string, listener: (event: WebEventLike) => void, capture?: boolean): void;
  removeEventListener(type: string, listener: (event: WebEventLike) => void, capture?: boolean): void;
}

interface WebNavigatorLike {
  clipboard?: {
    writeText(text: string): Promise<void>;
  };
}

interface WebWindowLike {
  innerWidth?: number;
  innerHeight?: number;
  document?: WebDocumentLike;
  navigator?: WebNavigatorLike;
  getComputedStyle?(el: WebElementLike): {
    position: string;
    maxWidth: string;
    width: string;
    overflow: string;
    overflowX: string;
    left: string;
    borderTopWidth?: string;
    borderRadius?: string;
    backgroundColor?: string;
  };
  localStorage?: {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
  };
  requestAnimationFrame?(cb: () => void): number;
  cancelAnimationFrame?(id: number): void;
  addEventListener(type: string, listener: (event: PointerEventLike) => void): void;
  removeEventListener(type: string, listener: (event: PointerEventLike) => void): void;
}

export interface PointerEventLike {
  clientX: number;
  preventDefault?: () => void;
}

export interface CindyFloatingMenuSpec {
  readonly target: CindyWorkspaceActionTarget;
  readonly tokens: CindySurfaceTokens;
  readonly strings: CindyStrings;
  readonly callbacks: CindyWorkspaceMenuCallbacks;
  readonly initialMode?: CindyWorkspaceMenuMode;
}

export interface NativeHistoryRowHit {
  readonly hostId: string;
  readonly agentId: string;
  readonly workspaceTitle: string;
  readonly agentTitle: string;
  readonly projectName: string;
  readonly hasArchivedBadgeHint: boolean;
  readonly markDeleted: () => void;
}

function getWebWindow(): WebWindowLike | null {
  if (Platform.OS !== "web") return null;
  const g = globalThis as unknown as { window?: WebWindowLike };
  return g.window ?? null;
}

function getWebDocument(): WebDocumentLike | null {
  return getWebWindow()?.document ?? null;
}

function isWebElement(value: unknown): value is WebElementLike {
  return Boolean(
    value &&
      typeof value === "object" &&
      typeof (value as WebElementLike).getBoundingClientRect === "function" &&
      typeof (value as WebElementLike).addEventListener === "function",
  );
}

function resolveElementFromNode(node: unknown): WebElementLike | null {
  if (isWebElement(node)) return node;
  if (node && typeof node === "object" && "parentElement" in node) {
    const parent = (node as { parentElement?: unknown }).parentElement;
    if (isWebElement(parent)) return parent;
  }
  return null;
}

function isImeComposing(ev: WebEventLike): boolean {
  return Boolean(ev.isComposing || ev.keyCode === 229);
}

const CINDY_WEB_CSS = `
/* 1. Fail-safe scoped hiding of duplicate native model/thinking buttons on Desktop/Web.
   Requires BOTH:
   - data-cindy-agent-input="1" (official useComposer().context === "agent" — never New Workspace/Draft)
   - data-cindy-pill-present="1" (live Cindy model pill is actually mounted above this exact composer)
   So if a pill is ever absent on any tab, Paseo's native selectors stay visible as a fail-safe,
   and "+" / mode-control (Auto) always stay visible. High specificity beats Theme Studio inline-flex. */
[data-cindy-agent-composer="1"],
[data-testid="message-input-root"] div:has(> [data-cindy-agent-composer="1"]:only-child),
[data-testid="composer-track-scroll"] div:has(> [data-cindy-agent-composer="1"]:only-child) {
  display: none !important;
}
:root[${HIDE_NATIVE_ATTR}="true"] [data-testid="message-input-root"][${AGENT_INPUT_ATTR}="1"][${PILL_PRESENT_ATTR}="1"]:not([${NATIVE_REVEAL_ATTR}="1"]) [data-testid="combined-model-selector"],
:root[${HIDE_NATIVE_ATTR}="true"] [data-testid="message-input-root"][${AGENT_INPUT_ATTR}="1"][${PILL_PRESENT_ATTR}="1"] [data-testid="agent-thinking-selector"],
:root[${HIDE_NATIVE_ATTR}="true"] [data-testid="message-input-root"][${AGENT_INPUT_ATTR}="1"][${PILL_PRESENT_ATTR}="1"] [data-testid="agent-thinking-selector"][data-ts-thinking-label],
:root[${HIDE_NATIVE_ATTR}="true"] [data-testid="message-input-root"][${AGENT_INPUT_ATTR}="1"][${PILL_PRESENT_ATTR}="1"]:not([${NATIVE_REVEAL_ATTR}="1"]) div:has(> [data-testid="combined-model-selector"]:only-child),
:root[${HIDE_NATIVE_ATTR}="true"] [data-testid="message-input-root"][${AGENT_INPUT_ATTR}="1"][${PILL_PRESENT_ATTR}="1"] div:has(> [data-testid="agent-thinking-selector"]:only-child) {
  display: none !important;
}

/* 2. Allow Cindy's composer model pill label (e.g. "Gemini 4 Neon · 极高") to show in full
   without premature truncation by Paseo's tight default pill max-width. */
[data-testid="composer-track-scroll"] :is(button, [role="button"]):has([data-cindy-model-pill="1"]),
[data-testid="composer-track-scroll"] :is([data-testid="plugin-composer-pill-cindy-ui-model"], [data-testid="plugin-composer-pill-paseo-cindy-ui-model"]) {
  max-width: 280px !important;
}
[data-testid="composer-track-scroll"] :is(button, [role="button"]):has([data-cindy-model-pill="1"]) [dir],
[data-testid="composer-track-scroll"] :is([data-testid="plugin-composer-pill-cindy-ui-model"], [data-testid="plugin-composer-pill-paseo-cindy-ui-model"]) [dir] {
  max-width: none !important;
}

/* 3. Widen ONLY the host popover shell wrapping Cindy's two-pane model picker on desktop so the
   left 256px parameter flyout + right 396px unified model panel never clip horizontally.
   On Paseo 0.20.3's raw popover canvas ([data-menu-surface="true"]), strip the host outer box
   chrome on desktop so Cindy's own bordered/shadowed flyoutCard & mainPanel float cleanly as
   separate cards without an ugly outer double-border box. */
:is([data-menu-surface="true"], [data-popover="true"], [data-ts-part="plugin-popover"]):has([${MODEL_POPOVER_ATTR}="1"]:not([data-cindy-popover-mode="compact"])),
:is([data-menu-surface="true"], [data-popover="true"], [data-ts-part="plugin-popover"]):has([${MODEL_POPOVER_ATTR}="1"]:not([data-cindy-popover-mode="compact"])) > div {
  width: max-content !important;
  max-width: min(696px, calc(100vw - 24px)) !important;
}
:is([data-menu-surface="true"], [data-popover="true"], [data-ts-part="plugin-popover"]):has([${MODEL_POPOVER_ATTR}="1"]:not([data-cindy-popover-mode="compact"])) {
  overflow: visible !important;
  background: transparent !important;
  background-color: transparent !important;
  border-color: transparent !important;
  box-shadow: none !important;
}

/* 3b. Floating card shadows for Cindy's independent flyout & model panel cards on desktop,
   replacing the stripped host outer shell chrome on Paseo 0.20.3's raw popover canvas. */
[data-cindy-popover-card="light"] {
  box-shadow: 0 10px 28px rgba(24, 22, 18, 0.12), 0 2px 6px rgba(24, 22, 18, 0.06);
}
[data-cindy-popover-card="dark"] {
  box-shadow: 0 14px 34px rgba(0, 0, 0, 0.52), 0 2px 8px rgba(0, 0, 0, 0.30);
}

/* 4. Protect Cindy's inverted active rail button contrast from host/theme generic button rules. */
[data-cindy-rail-active="light"] {
  background-color: #3C3F43 !important;
  color: #FCFCFC !important;
}
[data-cindy-rail-active="dark"] {
  background-color: #EEEEEE !important;
  color: #151515 !important;
}

/* 5. Low-frequency stepped compositor-only Cindy Thinking Orange breathing for running sidebar
   icons (4 keyframe segments × 2 steps = 8 discrete opacity updates per 1.8s ≈ 4.4 Hz instead
   of 120fps, sharply reducing GPU & WindowServer wakeups). */
@keyframes cindy-sidebar-breathe {
  0%, 100% { opacity: 1; }
  25%, 75% { opacity: 0.65; }
  50% { opacity: 0.34; }
}
[data-cindy-breathing="1"] {
  animation: cindy-sidebar-breathe 1.8s steps(2, end) infinite;
  will-change: opacity;
}
:root[${HIDDEN_DOC_ATTR}="true"] [data-cindy-breathing="1"] {
  animation-play-state: paused !important;
}
@media (prefers-reduced-motion: reduce) {
  [data-cindy-breathing="1"] {
    animation: none !important;
  }
}

/* 5b. Balanced weight for inactive Cindy sidebar session titles on Web.
   Uses true 500 inheriting host font smoothing (matching top nav fullness), with subtle
   opacity separation below 600 folders and active rows. */
[data-cindy-row-title="idle"] {
  font-weight: 500 !important;
  opacity: 0.92;
}
[role="button"]:hover [data-cindy-row-title="idle"] {
  opacity: 1;
}

/* 6. Smooth hover, flyout & context menu micro-interactions on Web (compositor-only). */
@keyframes cindy-flyout-in {
  from {
    opacity: 0;
    transform: translateX(6px) scale(0.985);
  }
  to {
    opacity: 1;
    transform: translateX(0) scale(1);
  }
}
@keyframes cindy-menu-in {
  from {
    opacity: 0;
    transform: scale(0.97);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}
[data-cindy-flyout="1"] {
  animation: cindy-flyout-in 150ms cubic-bezier(0.16, 1, 0.3, 1) both;
  will-change: transform, opacity;
}
#${MENU_ELEMENT_ID} {
  animation: cindy-menu-in 110ms cubic-bezier(0.16, 1, 0.3, 1) both;
}
[data-cindy-hover-row="1"] {
  transition: background-color 110ms ease-out;
}
[${DELETED_ROW_ATTR}="1"] {
  display: none !important;
}
[data-cindy-effort-thumb="1"] {
  transition: width 130ms cubic-bezier(0.16, 1, 0.3, 1), height 130ms cubic-bezier(0.16, 1, 0.3, 1);
}
[data-cindy-effort-track="1"]:hover [data-cindy-effort-thumb="1"] {
  width: 23px !important;
  height: 23px !important;
}
[data-cindy-effort-dragging="1"] [data-cindy-effort-thumb="1"] {
  width: 27px !important;
  height: 21px !important;
  transition: none !important;
}
@media (prefers-reduced-motion: reduce) {
  [data-cindy-flyout="1"],
  #${MENU_ELEMENT_ID} {
    animation: none !important;
  }
}
`;

const CONTEXT_MENU_ICONS = {
  pin: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/></svg>',
  pinOff:
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 17v5"/><path d="M15 9.34V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H7.89"/><path d="m2 2 20 20"/><path d="M9 9v1.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h11"/></svg>',
  pencil:
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/></svg>',
  copy: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>',
  folder:
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/></svg>',
  archive:
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="20" height="5" x="2" y="3" rx="1"/><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8"/><path d="M10 12h4"/></svg>',
  archiveRestore:
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="20" height="5" x="2" y="3" rx="1"/><path d="M4 8v11a2 2 0 0 0 2 2h2"/><path d="M20 8v11a2 2 0 0 1-2 2h-2"/><path d="m9 15 3-3 3 3"/><path d="M12 12v9"/></svg>',
  trash:
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/></svg>',
} as const;

let visibilityListenerAttached = false;
let visibilityHandler: ((ev: WebEventLike) => void) | null = null;
const visibilitySubscribers = new Set<(visible: boolean) => void>();
let activeCloseMenu: (() => void) | null = null;
let activeNativeRevealCleanup: (() => void) | null = null;
const hiddenHistoryRowTestIds = new Set<string>();

function syncDocumentHiddenAttr(): void {
  const doc = getWebDocument();
  if (!doc?.documentElement) return;
  if (doc.hidden) {
    doc.documentElement.setAttribute(HIDDEN_DOC_ATTR, "true");
  } else {
    doc.documentElement.removeAttribute(HIDDEN_DOC_ATTR);
  }
}

function ensureVisibilityListener(): void {
  const doc = getWebDocument();
  if (!doc || visibilityListenerAttached) return;
  visibilityHandler = () => {
    syncDocumentHiddenAttr();
    const visible = !doc.hidden;
    for (const cb of Array.from(visibilitySubscribers)) {
      cb(visible);
    }
  };
  doc.addEventListener("visibilitychange", visibilityHandler);
  visibilityListenerAttached = true;
  syncDocumentHiddenAttr();
}

export function isDocumentVisible(): boolean {
  const doc = getWebDocument();
  if (!doc) return true;
  return !doc.hidden;
}

export function subscribeVisibilityChange(listener: (visible: boolean) => void): () => void {
  if (Platform.OS !== "web") return () => {};
  ensureVisibilityListener();
  visibilitySubscribers.add(listener);
  return () => {
    visibilitySubscribers.delete(listener);
  };
}

export function installCindyWebStyles(): void {
  const doc = getWebDocument();
  if (!doc?.head) return;
  const existing = doc.getElementById(STYLE_ELEMENT_ID);
  if (existing) {
    if (existing.textContent !== CINDY_WEB_CSS) {
      existing.textContent = CINDY_WEB_CSS;
    }
  } else {
    const style = doc.createElement("style");
    style.id = STYLE_ELEMENT_ID;
    style.textContent = CINDY_WEB_CSS;
    doc.head.appendChild(style);
  }
  ensureVisibilityListener();
}

export function applyHideNativeModelControls(enabled: boolean, persist = true): void {
  const win = getWebWindow();
  const doc = win?.document;
  if (!doc?.documentElement) return;
  if (enabled) {
    doc.documentElement.setAttribute(HIDE_NATIVE_ATTR, "true");
  } else {
    doc.documentElement.removeAttribute(HIDE_NATIVE_ATTR);
  }
  if (!persist) return;
  try {
    win?.localStorage?.setItem(CACHE_KEY_HIDE_NATIVE, enabled ? "1" : "0");
  } catch {
    // Ignore storage errors in restricted webviews.
  }
}

export function readCachedHideNativeModelControls(fallback = true): boolean {
  const win = getWebWindow();
  if (!win?.localStorage) return fallback;
  try {
    const raw = win.localStorage.getItem(CACHE_KEY_HIDE_NATIVE);
    if (raw === "1") return true;
    if (raw === "0") return false;
  } catch {
    // Ignore storage read errors.
  }
  return fallback;
}

/** Whether desktop/web floating context menus are supported on this runtime. */
export function isWebFloatingMenuSupported(): boolean {
  const win = getWebWindow();
  return Boolean(win?.document?.body);
}

/** Copy text to clipboard on desktop/web with safe fallback. */
export async function copyTextOnWeb(text: string): Promise<boolean> {
  const win = getWebWindow();
  const doc = win?.document;
  if (!win || !doc) return false;
  if (win.navigator?.clipboard?.writeText) {
    try {
      await win.navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback.
    }
  }
  if (!doc.body || typeof doc.execCommand !== "function") return false;
  const ta = doc.createElement("textarea");
  ta.value = text;
  ta.style.position = "fixed";
  ta.style.left = "-9999px";
  ta.style.top = "0";
  ta.style.opacity = "0";
  doc.body.appendChild(ta);
  try {
    ta.focus?.();
    ta.select?.();
    return Boolean(doc.execCommand("copy"));
  } catch {
    return false;
  } finally {
    ta.remove();
  }
}

/**
 * Last-resort desktop/web fallback when leaving an archived/deleted active workspace
 * and no other project or workspace ref is available.
 */
export function navigateToNewWorkspaceFallback(): boolean {
  const doc = getWebDocument();
  if (!doc) return false;
  const trigger = doc.querySelector('[data-testid="sidebar-global-new-workspace"]');
  if (trigger && typeof trigger.click === "function") {
    trigger.click();
    return true;
  }
  return false;
}

/** Close any open Cindy floating context menu and detach all global dismiss listeners. */
export function disposeCindyContextMenu(): void {
  if (activeCloseMenu) {
    activeCloseMenu();
    activeCloseMenu = null;
  }
  const doc = getWebDocument();
  doc?.getElementById(MENU_ELEMENT_ID)?.remove();
}

function positionPopoverInViewport(
  menu: WebElementLike,
  anchorX: number,
  anchorY: number,
  win: WebWindowLike,
): void {
  const rect = menu.getBoundingClientRect();
  const vw = win.innerWidth && win.innerWidth > 0 ? win.innerWidth : 1280;
  const vh = win.innerHeight && win.innerHeight > 0 ? win.innerHeight : 800;
  const margin = 10;
  const maxX = Math.max(margin, vw - rect.width - margin);
  const maxY = Math.max(margin, vh - rect.height - margin);
  menu.style.left = `${Math.max(margin, Math.min(anchorX, maxX))}px`;
  menu.style.top = `${Math.max(margin, Math.min(anchorY, maxY))}px`;
}

function openCindyFloatingMenuAt(
  anchorX: number,
  anchorY: number,
  spec: CindyFloatingMenuSpec,
): boolean {
  const win = getWebWindow();
  const doc = win?.document;
  const body = doc?.body;
  if (!win || !doc || !body) return false;

  disposeCindyContextMenu();

  const { target, tokens, strings, callbacks } = spec;
  let mode: CindyWorkspaceMenuMode = spec.initialMode ?? "menu";
  let busy = false;
  let closed = false;

  const menu = doc.createElement("div");
  menu.id = MENU_ELEMENT_ID;
  menu.setAttribute("data-ts-ignore", "1");
  menu.setAttribute("data-pfd-ignore", "1");

  menu.style.position = "fixed";
  menu.style.left = `${anchorX}px`;
  menu.style.top = `${anchorY}px`;
  menu.style.zIndex = "2147483000";
  menu.style.minWidth = "222px";
  menu.style.maxWidth = "276px";
  menu.style.padding = "6px";
  menu.style.borderRadius = "11px";
  menu.style.backgroundColor = tokens.panelBg;
  menu.style.border = `1px solid ${tokens.border}`;
  menu.style.boxShadow = tokens.dark
    ? "0 14px 32px rgba(0, 0, 0, 0.52), 0 2px 8px rgba(0, 0, 0, 0.32)"
    : "0 12px 28px rgba(24, 22, 18, 0.14), 0 2px 6px rgba(24, 22, 18, 0.06)";
  menu.style.fontFamily =
    '-apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Hiragino Sans GB", sans-serif';
  menu.style.display = "flex";
  menu.style.flexDirection = "column";
  menu.style.gap = "2px";
  menu.style.userSelect = "none";
  menu.style.boxSizing = "border-box";

  const dangerHoverBg = tokens.dark ? "rgba(217, 31, 55, 0.18)" : "rgba(217, 31, 55, 0.08)";

  const close = () => {
    if (closed) return;
    closed = true;
    menu.remove();
    doc.removeEventListener("mousedown", onDocMouseDown, true);
    doc.removeEventListener("contextmenu", onDocContextMenu, true);
    doc.removeEventListener("keydown", onKeyDown, true);
    doc.removeEventListener("scroll", onDocScroll, true);
    win.removeEventListener("blur", onWinDismiss);
    win.removeEventListener("resize", onWinDismiss);
    if (activeCloseMenu === close) {
      activeCloseMenu = null;
    }
  };

  const makeSep = () => {
    const sep = doc.createElement("div");
    sep.style.height = "1px";
    sep.style.margin = "4px 6px";
    sep.style.backgroundColor = tokens.border;
    return sep;
  };

  const makeHeader = (title: string, subtitle?: string) => {
    const hdr = doc.createElement("div");
    hdr.style.padding = "5px 9px 6px";
    hdr.style.display = "flex";
    hdr.style.flexDirection = "column";
    hdr.style.gap = "2px";

    const titleEl = doc.createElement("div");
    titleEl.textContent = title;
    titleEl.style.fontSize = "12px";
    titleEl.style.fontWeight = "600";
    titleEl.style.color = tokens.textEmphasis;
    titleEl.style.overflow = "hidden";
    titleEl.style.textOverflow = "ellipsis";
    titleEl.style.whiteSpace = "nowrap";
    hdr.appendChild(titleEl);

    if (subtitle) {
      const subEl = doc.createElement("div");
      subEl.textContent = subtitle;
      subEl.style.fontSize = "11px";
      subEl.style.color = tokens.textTertiary;
      subEl.style.overflow = "hidden";
      subEl.style.textOverflow = "ellipsis";
      subEl.style.whiteSpace = "nowrap";
      hdr.appendChild(subEl);
    }
    return hdr;
  };

  const makeActionRow = (
    label: string,
    iconSvg: string,
    onSelect: () => void,
    options?: { danger?: boolean },
  ) => {
    const btn = doc.createElement("button");
    btn.style.display = "flex";
    btn.style.alignItems = "center";
    btn.style.gap = "9px";
    btn.style.width = "100%";
    btn.style.padding = "7px 9px";
    btn.style.borderRadius = "7px";
    btn.style.border = "none";
    btn.style.outline = "none";
    btn.style.backgroundColor = "transparent";
    btn.style.color = options?.danger ? CINDY_COLORS.statusError : tokens.textPrimary;
    btn.style.fontSize = "12.5px";
    btn.style.fontWeight = options?.danger ? "600" : "500";
    btn.style.lineHeight = "16px";
    btn.style.cursor = "pointer";
    btn.style.textAlign = "left";
    btn.style.fontFamily = "inherit";
    btn.style.boxSizing = "border-box";

    const iconWrap = doc.createElement("span");
    iconWrap.innerHTML = iconSvg;
    iconWrap.style.display = "flex";
    iconWrap.style.alignItems = "center";
    iconWrap.style.width = "15px";
    iconWrap.style.height = "15px";
    iconWrap.style.color = options?.danger ? CINDY_COLORS.statusError : tokens.textSecondary;
    btn.appendChild(iconWrap);

    const textEl = doc.createElement("span");
    textEl.textContent = label;
    textEl.style.overflow = "hidden";
    textEl.style.textOverflow = "ellipsis";
    textEl.style.whiteSpace = "nowrap";
    btn.appendChild(textEl);

    btn.addEventListener("mouseenter", () => {
      btn.style.backgroundColor = options?.danger ? dangerHoverBg : tokens.hoverBg;
    });
    btn.addEventListener("mouseleave", () => {
      btn.style.backgroundColor = "transparent";
    });
    btn.addEventListener("click", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      if (busy) return;
      onSelect();
    });
    return btn;
  };

  const makeButton = (label: string, bg: string, fg: string, border?: string) => {
    const btn = doc.createElement("button");
    btn.textContent = label;
    btn.style.padding = "6px 11px";
    btn.style.borderRadius = "7px";
    btn.style.border = border ? `1px solid ${border}` : "none";
    btn.style.outline = "none";
    btn.style.backgroundColor = bg;
    btn.style.color = fg;
    btn.style.fontSize = "12px";
    btn.style.fontWeight = "600";
    btn.style.cursor = "pointer";
    btn.style.fontFamily = "inherit";
    btn.style.boxSizing = "border-box";
    return btn;
  };

  const render = () => {
    if (closed) return;
    menu.innerHTML = "";

    const subtitle = [
      target.projectDisplayName,
      target.modelLabel,
      target.isArchived ? strings.archivedBadge : null,
    ]
      .filter(Boolean)
      .join(" · ");

    if (mode === "menu") {
      menu.appendChild(makeHeader(target.title, subtitle));
      menu.appendChild(makeSep());

      if (!target.isArchived && target.ref !== null) {
        menu.appendChild(
          makeActionRow(
            target.pinned ? strings.actionUnpin : strings.actionPin,
            target.pinned ? CONTEXT_MENU_ICONS.pinOff : CONTEXT_MENU_ICONS.pin,
            () => {
              close();
              void callbacks.onTogglePin(target);
            },
          ),
        );

        menu.appendChild(
          makeActionRow(strings.actionRename, CONTEXT_MENU_ICONS.pencil, () => {
            mode = "rename";
            render();
          }),
        );

        menu.appendChild(makeSep());
      } else if (target.isArchived && callbacks.onRestore && target.allowRestore !== false) {
        menu.appendChild(
          makeActionRow(strings.actionRestore, CONTEXT_MENU_ICONS.archiveRestore, () => {
            close();
            void callbacks.onRestore?.(target);
          }),
        );

        menu.appendChild(makeSep());
      }

      menu.appendChild(
        makeActionRow(strings.actionCopyTitle, CONTEXT_MENU_ICONS.copy, () => {
          close();
          callbacks.onCopyTitle(target);
        }),
      );

      menu.appendChild(
        makeActionRow(strings.actionCopyPath, CONTEXT_MENU_ICONS.folder, () => {
          close();
          callbacks.onCopyPath(target);
        }),
      );

      const showArchive = !target.isArchived && target.allowArchive !== false;
      const showDelete = target.allowDelete !== false;
      if (showArchive || showDelete) {
        menu.appendChild(makeSep());
      }

      if (showArchive) {
        menu.appendChild(
          makeActionRow(strings.actionArchive, CONTEXT_MENU_ICONS.archive, () => {
            if (target.indicator === "running" || target.indicator === "needs_input") {
              mode = "confirm-archive";
              render();
              return;
            }
            close();
            void callbacks.onArchive(target);
          }),
        );
      }

      if (showDelete) {
        menu.appendChild(
          makeActionRow(
            strings.actionDelete,
            CONTEXT_MENU_ICONS.trash,
            () => {
              mode = "confirm-delete";
              render();
            },
            { danger: true },
          ),
        );
      }
    } else if (mode === "rename") {
      menu.appendChild(makeHeader(strings.actionRenameTitle, target.projectDisplayName));
      const box = doc.createElement("div");
      box.style.padding = "4px 6px 6px";
      box.style.display = "flex";
      box.style.flexDirection = "column";
      box.style.gap = "8px";

      const input = doc.createElement("input");
      input.type = "text";
      input.value = target.title;
      input.placeholder = target.defaultName;
      input.style.width = "100%";
      input.style.padding = "7px 9px";
      input.style.borderRadius = "7px";
      input.style.border = `1px solid ${tokens.border}`;
      input.style.backgroundColor = tokens.cardBg;
      input.style.color = tokens.textPrimary;
      input.style.fontSize = "12.5px";
      input.style.outline = "none";
      input.style.boxSizing = "border-box";
      input.style.fontFamily = "inherit";
      box.appendChild(input);

      const submitRename = async (resetToDefault: boolean) => {
        if (busy || closed) return;
        busy = true;
        const trimmed = (input.value ?? "").trim();
        const nextTitle = resetToDefault ? null : trimmed.length > 0 ? trimmed : null;
        try {
          const ok = await callbacks.onRename(target, nextTitle);
          if (ok && !closed) close();
        } finally {
          busy = false;
        }
      };

      input.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter" && !isImeComposing(ev)) {
          ev.preventDefault();
          ev.stopPropagation();
          void submitRename(false);
        }
      });

      const actions = doc.createElement("div");
      actions.style.display = "flex";
      actions.style.alignItems = "center";
      actions.style.justifyContent = "flex-end";
      actions.style.gap = "6px";

      if (target.hasCustomTitle) {
        const resetBtn = makeButton(
          strings.actionResetTitle,
          "transparent",
          tokens.textSecondary,
          tokens.border,
        );
        resetBtn.addEventListener("click", (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          void submitRename(true);
        });
        actions.appendChild(resetBtn);
      }

      const backBtn = makeButton(
        strings.actionBack,
        "transparent",
        tokens.textPrimary,
        tokens.border,
      );
      backBtn.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        mode = "menu";
        render();
      });
      actions.appendChild(backBtn);

      const saveBtn = makeButton(
        strings.actionSave,
        tokens.ctaBg,
        tokens.ctaFg,
      );
      saveBtn.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        void submitRename(false);
      });
      actions.appendChild(saveBtn);

      box.appendChild(actions);
      menu.appendChild(box);
      input.focus?.();
      input.select?.();
    } else if (mode === "confirm-archive") {
      menu.appendChild(makeHeader(strings.confirmArchiveTitle, target.title));
      const box = doc.createElement("div");
      box.style.padding = "4px 8px 6px";
      box.style.display = "flex";
      box.style.flexDirection = "column";
      box.style.gap = "9px";

      const desc = doc.createElement("div");
      desc.textContent = strings.confirmArchiveDesc;
      desc.style.fontSize = "11.5px";
      desc.style.lineHeight = "16px";
      desc.style.color = tokens.textSecondary;
      box.appendChild(desc);

      const actions = doc.createElement("div");
      actions.style.display = "flex";
      actions.style.justifyContent = "flex-end";
      actions.style.gap = "6px";

      const cancelBtn = makeButton(
        strings.actionCancel,
        "transparent",
        tokens.textPrimary,
        tokens.border,
      );
      cancelBtn.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        close();
      });

      const confirmBtn = makeButton(
        strings.confirmArchiveBtn,
        CINDY_COLORS.thinkingOrange,
        "#FFFFFF",
      );
      confirmBtn.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        if (busy || closed) return;
        busy = true;
        confirmBtn.textContent = strings.confirmArchivingBtn;
        confirmBtn.style.opacity = "0.75";
        void callbacks
          .onArchive(target)
          .then((ok) => {
            if (ok && !closed) close();
          })
          .finally(() => {
            busy = false;
            if (!closed) {
              confirmBtn.textContent = strings.confirmArchiveBtn;
              confirmBtn.style.opacity = "1";
            }
          });
      });

      actions.appendChild(cancelBtn);
      actions.appendChild(confirmBtn);
      box.appendChild(actions);
      menu.appendChild(box);
    } else if (mode === "confirm-delete") {
      menu.appendChild(makeHeader(strings.confirmDeleteTitle, target.title));
      const box = doc.createElement("div");
      box.style.padding = "4px 8px 6px";
      box.style.display = "flex";
      box.style.flexDirection = "column";
      box.style.gap = "9px";

      const desc = doc.createElement("div");
      desc.textContent = target.isArchived
        ? strings.confirmDeleteArchivedDesc
        : target.kind === "worktree"
          ? strings.confirmDeleteWorktreeDesc
          : strings.confirmDeleteLocalDesc;
      desc.style.fontSize = "11.5px";
      desc.style.lineHeight = "16px";
      desc.style.color = tokens.textSecondary;
      box.appendChild(desc);

      const actions = doc.createElement("div");
      actions.style.display = "flex";
      actions.style.justifyContent = "flex-end";
      actions.style.gap = "6px";

      const cancelBtn = makeButton(
        strings.actionCancel,
        "transparent",
        tokens.textPrimary,
        tokens.border,
      );
      cancelBtn.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        close();
      });

      const deleteBtn = makeButton(
        strings.confirmDeleteBtn,
        CINDY_COLORS.statusError,
        "#FFFFFF",
      );
      deleteBtn.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        if (busy || closed) return;
        busy = true;
        deleteBtn.textContent = strings.confirmDeletingBtn;
        deleteBtn.style.opacity = "0.75";
        void callbacks
          .onDelete(target)
          .then((ok) => {
            if (ok && !closed) close();
          })
          .finally(() => {
            busy = false;
            if (!closed) {
              deleteBtn.textContent = strings.confirmDeleteBtn;
              deleteBtn.style.opacity = "1";
            }
          });
      });

      actions.appendChild(cancelBtn);
      actions.appendChild(deleteBtn);
      box.appendChild(actions);
      menu.appendChild(box);
    }

    positionPopoverInViewport(menu, anchorX, anchorY, win);
  };

  menu.addEventListener("contextmenu", (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
  });

  body.appendChild(menu);
  render();

  const onDocMouseDown = (ev: WebEventLike) => {
    if (!menu.contains(ev.target)) {
      close();
    }
  };
  const onDocContextMenu = (ev: WebEventLike) => {
    if (!menu.contains(ev.target)) {
      close();
    }
  };
  const onKeyDown = (ev: WebEventLike) => {
    if (ev.key === "Escape" && !isImeComposing(ev)) {
      ev.preventDefault();
      ev.stopPropagation();
      if (mode !== "menu" && (spec.initialMode ?? "menu") === "menu") {
        mode = "menu";
        render();
      } else {
        close();
      }
    }
  };
  const onDocScroll = (ev: WebEventLike) => {
    if (ev.target && menu.contains(ev.target)) {
      return;
    }
    close();
  };
  const onWinDismiss = () => {
    close();
  };

  doc.addEventListener("mousedown", onDocMouseDown, true);
  doc.addEventListener("contextmenu", onDocContextMenu, true);
  doc.addEventListener("keydown", onKeyDown, true);
  doc.addEventListener("scroll", onDocScroll, true);
  win.addEventListener("blur", onWinDismiss);
  win.addEventListener("resize", onWinDismiss);

  activeCloseMenu = close;
  return true;
}

/**
 * Open the desktop floating workspace menu anchored to a trigger element.
 * Returns false on native or if the anchor cannot be resolved (caller falls back to RN Modal).
 */
export function openCindyFloatingMenuAtElement(
  elementOrNull: unknown,
  fallbackElementId: string,
  spec: CindyFloatingMenuSpec,
): boolean {
  const doc = getWebDocument();
  if (!doc) return false;
  const el: WebElementLike | null = isWebElement(elementOrNull)
    ? elementOrNull
    : fallbackElementId
      ? doc.getElementById(fallbackElementId)
      : null;
  if (!el) return false;
  const rect = el.getBoundingClientRect();
  return openCindyFloatingMenuAt(rect.left, rect.bottom + 6, spec);
}

function findRowMenuKey(target: unknown, boundary: WebElementLike): string | null {
  const start = resolveElementFromNode(target);
  if (!start) return null;

  if (typeof start.closest === "function") {
    const matched = start.closest(`[${ROW_MENU_KEY_ATTR}]`);
    if (matched && boundary.contains(matched)) {
      const key = matched.getAttribute(ROW_MENU_KEY_ATTR);
      if (key) return key;
    }
  }

  let cursor: WebElementLike | null = start;
  while (cursor) {
    const key = cursor.getAttribute(ROW_MENU_KEY_ATTR);
    if (key) return key;
    if (cursor === boundary) break;
    cursor = cursor.parentElement ?? null;
  }
  return null;
}

/**
 * Attach ONE delegated `contextmenu` listener on the sidebar root container.
 * Resolves the clicked row via its `data-cindy-row-key` attribute (zero per-row listeners).
 */
export function attachCindyDelegatedContextMenu(
  containerOrNull: unknown,
  fallbackContainerId: string,
  getSpec: (rowKey: string) => CindyFloatingMenuSpec | null,
): () => void {
  const doc = getWebDocument();
  if (!doc) return () => {};

  const container: WebElementLike | null = isWebElement(containerOrNull)
    ? containerOrNull
    : fallbackContainerId
      ? doc.getElementById(fallbackContainerId)
      : null;
  if (!container) return () => {};

  const onContextMenu = (ev: WebEventLike) => {
    const rowKey = findRowMenuKey(ev.target, container);
    if (!rowKey) return;
    const spec = getSpec(rowKey);
    if (!spec) return;
    ev.preventDefault();
    ev.stopPropagation();
    const x = typeof ev.clientX === "number" ? ev.clientX : 24;
    const y = typeof ev.clientY === "number" ? ev.clientY : 24;
    openCindyFloatingMenuAt(x, y, spec);
  };

  container.addEventListener("contextmenu", onContextMenu);
  return () => {
    container.removeEventListener("contextmenu", onContextMenu);
  };
}

function isSafeRowId(value: string): boolean {
  return SAFE_ROW_ID_RE.test(value) && !value.includes("..");
}

function isNativeAgentRowContainerTestId(testId: string): boolean {
  if (!testId.startsWith(NATIVE_AGENT_ROW_PREFIX)) return false;
  for (const childPrefix of NATIVE_AGENT_ROW_CHILD_PREFIXES) {
    if (testId.startsWith(childPrefix)) return false;
  }
  return true;
}

function findNativeAgentRowElement(target: unknown): { el: WebElementLike; testId: string } | null {
  let cursor = resolveElementFromNode(target);
  let depth = 0;
  while (cursor && depth < 24) {
    depth += 1;
    const testId = cursor.getAttribute("data-testid");
    if (testId && isNativeAgentRowContainerTestId(testId)) {
      return { el: cursor, testId };
    }
    cursor = cursor.parentElement ?? null;
  }
  return null;
}

/**
 * Unambiguously split `agent-row-${serverId}-${agentId}` using known host IDs
 * (longest-prefix match). Never blindly splits on `-`, so hyphenated server IDs
 * and UUID agent IDs cannot collide or truncate.
 */
function parseNativeAgentRowTestId(
  testId: string,
  knownHostIds: readonly string[],
): { hostId: string; agentId: string } | null {
  if (!isNativeAgentRowContainerTestId(testId)) return null;
  const suffix = testId.slice(NATIVE_AGENT_ROW_PREFIX.length);
  if (!suffix) return null;

  const uniqueHosts = Array.from(
    new Set(knownHostIds.map((id) => id.trim()).filter((id) => id.length > 0 && isSafeRowId(id))),
  ).sort((a, b) => b.length - a.length);

  for (const hostId of uniqueHosts) {
    const prefix = `${hostId}-`;
    if (!suffix.startsWith(prefix)) continue;
    const agentId = suffix.slice(prefix.length);
    if (agentId && isSafeRowId(agentId)) {
      return { hostId, agentId };
    }
  }
  return null;
}

function readRowChildTextByTestId(rowEl: WebElementLike, exactTestId: string): string {
  if (!SAFE_TESTID_RE.test(exactTestId) || typeof rowEl.querySelector !== "function") {
    return "";
  }
  const matched = rowEl.querySelector(`[data-testid="${exactTestId}"]`);
  return (matched?.textContent ?? "").trim();
}

function detectArchivedBadgeHint(rowEl: WebElementLike): boolean {
  if (typeof rowEl.querySelectorAll !== "function") return false;
  const nodes = rowEl.querySelectorAll("div, span");
  const limit = Math.min(nodes.length, 80);
  for (let i = 0; i < limit; i += 1) {
    const node = nodes[i];
    if (!node) continue;
    if (node.querySelector && node.querySelector("div, span")) continue;
    const text = (node.textContent ?? "").trim().toLowerCase();
    if (text === "已归档" || text === "archived") {
      return true;
    }
  }
  return false;
}

function syncDeletedHistoryRowStyle(doc: WebDocumentLike): void {
  const existing = doc.getElementById(DELETED_HISTORY_STYLE_ID);
  if (hiddenHistoryRowTestIds.size === 0) {
    existing?.remove();
    return;
  }
  const selectors: string[] = [];
  for (const testId of hiddenHistoryRowTestIds) {
    if (SAFE_TESTID_RE.test(testId)) {
      selectors.push(`[data-testid="${testId}"]`);
    }
  }
  if (selectors.length === 0) {
    existing?.remove();
    return;
  }
  const cssText = `${selectors.join(",")} { display: none !important; }`;
  if (existing) {
    existing.textContent = cssText;
    return;
  }
  if (!doc.head) return;
  const styleEl = doc.createElement("style");
  styleEl.id = DELETED_HISTORY_STYLE_ID;
  styleEl.textContent = cssText;
  doc.head.appendChild(styleEl);
}

/**
 * React-safe 0ms visual hiding of a deleted native History row (`agent-row-${hostId}-${agentId}`),
 * preventing ghost rows while Paseo's 30s history query cache refetches.
 * Never removes React-owned DOM nodes directly.
 */
export function markNativeHistoryRowDeleted(
  hostId: string,
  agentId: string,
  rowEl?: WebElementLike | null,
): void {
  const doc = getWebDocument();
  if (!doc) return;
  if (rowEl) {
    rowEl.setAttribute(DELETED_ROW_ATTR, "1");
  }
  const testId = `${NATIVE_AGENT_ROW_PREFIX}${hostId}-${agentId}`;
  if (!SAFE_TESTID_RE.test(testId)) return;
  if (hiddenHistoryRowTestIds.has(testId)) {
    hiddenHistoryRowTestIds.delete(testId);
  }
  hiddenHistoryRowTestIds.add(testId);
  while (hiddenHistoryRowTestIds.size > MAX_HIDDEN_HISTORY_ROWS) {
    const oldest = hiddenHistoryRowTestIds.values().next().value;
    if (!oldest) break;
    hiddenHistoryRowTestIds.delete(oldest);
  }
  syncDeletedHistoryRowStyle(doc);
}

/**
 * Attach ONE lightweight delegated `contextmenu` listener on `document` for Paseo Desktop's
 * native History screen (`AgentList`), whose rows expose `data-testid="agent-row-${serverId}-${agentId}"`.
 *
 * Zero MutationObserver, zero timers, zero polling, and returns immediately for any non-matching click.
 * Falls back cleanly to a no-op if a future Paseo release changes that `data-testid`.
 */
export function attachCindyNativeHistoryContextMenu(options: {
  getSidebarRoot: () => unknown;
  sidebarFallbackId: string;
  getKnownHostIds: () => readonly string[];
  shouldIntercept?: (hit: NativeHistoryRowHit) => boolean;
  resolveSpec: (hit: NativeHistoryRowHit) => Promise<CindyFloatingMenuSpec | null>;
}): () => void {
  const win = getWebWindow();
  const doc = win?.document;
  if (!win || !doc) return () => {};

  let disposed = false;
  let pendingSeq = 0;
  let activeDetachAbort: (() => void) | null = null;

  const cancelPending = () => {
    pendingSeq += 1;
    if (activeDetachAbort) {
      activeDetachAbort();
      activeDetachAbort = null;
    }
  };

  const onContextMenu = (ev: WebEventLike) => {
    if (disposed) return;

    const existingMenu = doc.getElementById(MENU_ELEMENT_ID);
    if (existingMenu && existingMenu.contains(ev.target)) return;

    const rootCandidate = options.getSidebarRoot();
    const sidebarRoot = isWebElement(rootCandidate)
      ? rootCandidate
      : options.sidebarFallbackId
        ? doc.getElementById(options.sidebarFallbackId)
        : null;
    if (sidebarRoot && sidebarRoot.contains(ev.target)) return;

    const rowMatch = findNativeAgentRowElement(ev.target);
    if (!rowMatch) return;

    const parsed = parseNativeAgentRowTestId(rowMatch.testId, options.getKnownHostIds());
    if (!parsed) return;

    const anchorX = typeof ev.clientX === "number" ? ev.clientX : 24;
    const anchorY = typeof ev.clientY === "number" ? ev.clientY : 24;
    const { hostId, agentId } = parsed;
    const rowEl = rowMatch.el;
    const idPair = `${hostId}-${agentId}`;

    const hit: NativeHistoryRowHit = {
      hostId,
      agentId,
      workspaceTitle: readRowChildTextByTestId(rowEl, `agent-row-workspace-${idPair}`),
      agentTitle: readRowChildTextByTestId(rowEl, `agent-row-title-${idPair}`),
      projectName: readRowChildTextByTestId(rowEl, `agent-row-project-${idPair}`),
      hasArchivedBadgeHint: detectArchivedBadgeHint(rowEl),
      markDeleted: () => markNativeHistoryRowDeleted(hostId, agentId, rowEl),
    };

    const intercept = options.shouldIntercept
      ? options.shouldIntercept(hit)
      : hit.hasArchivedBadgeHint;
    if (!intercept) return;

    ev.preventDefault();
    ev.stopPropagation();

    cancelPending();
    const seq = pendingSeq;

    const detachAbort = () => {
      doc.removeEventListener("mousedown", onAbort, true);
      doc.removeEventListener("keydown", onAbort, true);
      win.removeEventListener("blur", onAbort);
      if (activeDetachAbort === detachAbort) {
        activeDetachAbort = null;
      }
    };
    const onAbort = () => {
      if (pendingSeq === seq) {
        pendingSeq += 1;
      }
      detachAbort();
    };
    activeDetachAbort = detachAbort;
    doc.addEventListener("mousedown", onAbort, true);
    doc.addEventListener("keydown", onAbort, true);
    win.addEventListener("blur", onAbort);

    void options
      .resolveSpec(hit)
      .then((spec) => {
        detachAbort();
        if (disposed || pendingSeq !== seq || !spec) return;
        openCindyFloatingMenuAt(anchorX, anchorY, spec);
      })
      .catch(() => {
        detachAbort();
      });
  };

  doc.addEventListener("contextmenu", onContextMenu);
  return () => {
    disposed = true;
    cancelPending();
    doc.removeEventListener("contextmenu", onContextMenu);
  };
}

/**
 * Subscribe to window-level pointermove / pointerup during an active EffortSlider drag on web
 * with requestAnimationFrame coalescing (at most 1 React state update per display frame).
 */
export function attachWebWindowPointerDrag(
  onMove: (clientX: number) => void,
  onEnd: (clientX: number) => void,
): (() => void) | null {
  const win = getWebWindow();
  if (!win) return null;
  let pendingX: number | null = null;
  let rafId: number | null = null;

  const flushMove = () => {
    rafId = null;
    if (pendingX !== null) {
      const x = pendingX;
      pendingX = null;
      onMove(x);
    }
  };

  const handleMove = (event: PointerEventLike) => {
    pendingX = event.clientX;
    if (win.requestAnimationFrame) {
      if (rafId === null) {
        rafId = win.requestAnimationFrame(flushMove);
      }
    } else {
      flushMove();
    }
  };

  const handleUp = (event: PointerEventLike) => {
    if (rafId !== null && win.cancelAnimationFrame) {
      win.cancelAnimationFrame(rafId);
      rafId = null;
    }
    pendingX = null;
    onEnd(event.clientX);
  };

  win.addEventListener("pointermove", handleMove);
  win.addEventListener("pointerup", handleUp);
  win.addEventListener("pointercancel", handleUp);
  return () => {
    if (rafId !== null && win.cancelAnimationFrame) {
      win.cancelAnimationFrame(rafId);
      rafId = null;
    }
    pendingX = null;
    win.removeEventListener("pointermove", handleMove);
    win.removeEventListener("pointerup", handleUp);
    win.removeEventListener("pointercancel", handleUp);
  };
}

export function isNarrowWebViewport(minWidthPx = 720): boolean {
  const win = getWebWindow();
  if (!win?.innerWidth || win.innerWidth <= 0) return false;
  return win.innerWidth < minWidthPx;
}

/**
 * One-shot popover shell width unblocker scoped strictly to the given popover root element.
 */
export function expandCindyModelPopoverShell(
  rootOrNull: unknown,
  fallbackId: string,
  targetWidthPx = 688,
): () => void {
  const win = getWebWindow();
  const doc = win?.document;
  if (!win || !doc || !win.getComputedStyle) return () => {};

  const restores: Array<() => void> = [];
  let rafId: number | null = null;
  let cancelled = false;

  const restoreProp = (el: WebElementLike, prop: string, value: string, priority: string) => {
    if (value) el.style.setProperty(prop, value, priority);
    else el.style.removeProperty(prop);
  };

  const runOnce = () => {
    if (cancelled) return;
    const root: WebElementLike | null = isWebElement(rootOrNull)
      ? rootOrNull
      : fallbackId
        ? doc.getElementById(fallbackId)
        : null;
    if (!root || root.isConnected === false) return;

    const vw = win.innerWidth && win.innerWidth > 0 ? win.innerWidth : 1280;
    const desiredMax = Math.min(targetWidthPx, Math.max(320, vw - 24));
    let cur = root.parentElement;
    let depth = 0;

    while (cur && cur !== doc.body && depth < 8) {
      depth += 1;
      if (
        typeof cur.querySelectorAll === "function" &&
        cur.querySelectorAll(`[${MODEL_POPOVER_ATTR}="1"]`).length > 1
      ) {
        break;
      }
      const rect = cur.getBoundingClientRect();
      const cs = win.getComputedStyle!(cur);
      const isViewportBackdrop = rect.width >= vw * 0.92;
      if (isViewportBackdrop) break;

      const parsedMaxW = Number.parseFloat(cs.maxWidth);
      const parsedW = Number.parseFloat(cs.width);
      const isNarrowClamped =
        (Number.isFinite(parsedMaxW) && parsedMaxW > 0 && parsedMaxW < desiredMax) ||
        (Number.isFinite(parsedW) && parsedW > 0 && parsedW < desiredMax) ||
        rect.width < desiredMax - 12;

      const el = cur;
      if (isNarrowClamped) {
        const prevWidth = el.style.getPropertyValue("width");
        const prevWidthPrio = el.style.getPropertyPriority?.("width") ?? "";
        const prevMaxWidth = el.style.getPropertyValue("max-width");
        const prevMaxWidthPrio = el.style.getPropertyPriority?.("max-width") ?? "";
        const prevOverflow = el.style.getPropertyValue("overflow");
        const prevOverflowPrio = el.style.getPropertyPriority?.("overflow") ?? "";
        el.style.setProperty("width", "max-content", "important");
        el.style.setProperty("max-width", `${desiredMax}px`, "important");
        if (cs.overflow === "hidden" || cs.overflowX === "hidden") {
          el.style.setProperty("overflow", "visible", "important");
        }
        restores.push(() => {
          restoreProp(el, "width", prevWidth, prevWidthPrio);
          restoreProp(el, "max-width", prevMaxWidth, prevMaxWidthPrio);
          restoreProp(el, "overflow", prevOverflow, prevOverflowPrio);
        });
      }

      if (cs.position === "fixed" || cs.position === "absolute") {
        const updatedRect = el.getBoundingClientRect();
        if (updatedRect.left + desiredMax > vw - 12) {
          const prevLeft = el.style.getPropertyValue("left");
          const prevLeftPrio = el.style.getPropertyPriority?.("left") ?? "";
          const clampedLeft = Math.max(12, vw - desiredMax - 12);
          el.style.setProperty("left", `${clampedLeft}px`, "important");
          restores.push(() => {
            restoreProp(el, "left", prevLeft, prevLeftPrio);
          });
        }
        break;
      }

      cur = cur.parentElement;
    }
  };

  runOnce();
  if (win.requestAnimationFrame) {
    rafId = win.requestAnimationFrame(() => {
      rafId = null;
      if (restores.length === 0) runOnce();
    });
  }

  return () => {
    cancelled = true;
    if (rafId !== null && win.cancelAnimationFrame) {
      win.cancelAnimationFrame(rafId);
    }
    for (let i = restores.length - 1; i >= 0; i -= 1) {
      restores[i]?.();
    }
    restores.length = 0;
  };
}

const agentInputRefCounts = new Map<WebElementLike, number>();
const pillPresentRefCounts = new Map<WebElementLike, number>();
const scopeDetectedPillInputs = new Set<WebElementLike>();
const pendingPillPresentRetries = new Set<() => void>();

function isDraftOrCreateComposer(el: WebElementLike): boolean {
  return Boolean(el.querySelector?.('[data-testid="workspace-create-submit"]'));
}

function hasCindyModelPillInScope(inputEl: WebElementLike, doc: WebDocumentLike): boolean {
  if (inputEl.querySelector?.(CINDY_MODEL_PILL_SELECTOR)) {
    return true;
  }
  let cur = inputEl.parentElement;
  let depth = 0;
  while (cur && cur !== doc.body && depth < 5) {
    depth += 1;
    if (
      cur.getAttribute("role") === "dialog" ||
      cur.getAttribute("data-popover") === "true" ||
      cur.getAttribute("data-menu-surface") === "true"
    ) {
      break;
    }
    const inputs = cur.querySelectorAll?.('[data-testid="message-input-root"]');
    if (inputs && inputs.length > 1) {
      break;
    }
    if (cur.querySelector?.(CINDY_MODEL_PILL_SELECTOR)) {
      return true;
    }
    cur = cur.parentElement;
  }
  return false;
}

function flushPendingPillPresentRetries(): void {
  for (const retry of Array.from(pendingPillPresentRetries)) {
    retry();
  }
}

function findScopedComposerInput(
  markerOrNull: unknown,
  fallbackId: string,
  doc: WebDocumentLike,
): WebElementLike | null {
  const marker: WebElementLike | null = isWebElement(markerOrNull)
    ? markerOrNull
    : fallbackId
      ? doc.getElementById(fallbackId)
      : null;
  if (!marker) return null;

  if (typeof marker.closest === "function") {
    const direct = marker.closest('[data-testid="message-input-root"]');
    if (direct) {
      return isDraftOrCreateComposer(direct) ? null : direct;
    }
    if (
      marker.closest(
        '[data-menu-surface="true"], [data-popover="true"], [role="dialog"], [role="menu"], [data-ts-part="plugin-popover"]',
      )
    ) {
      return null;
    }
  }

  const trackEl =
    typeof marker.closest === "function"
      ? marker.closest('[data-testid="composer-track-scroll"]')
      : null;
  const anchorEl = trackEl ?? marker;
  const anchorRect = anchorEl.getBoundingClientRect();

  const pickBestVisibleInput = (
    nodes: ArrayLike<WebElementLike>,
  ): WebElementLike | null => {
    const visible: Array<{ el: WebElementLike; rect: ReturnType<WebElementLike["getBoundingClientRect"]> }> = [];
    for (let i = 0; i < nodes.length; i += 1) {
      const el = nodes[i];
      if (!el || isDraftOrCreateComposer(el)) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;
      visible.push({ el, rect });
    }
    if (visible.length === 0) return null;

    // Prefer the visible composer input directly beneath this pill track with horizontal overlap.
    if (anchorRect.width > 0 && anchorRect.height > 0) {
      let best: WebElementLike | null = null;
      let bestGap = Number.POSITIVE_INFINITY;
      for (const item of visible) {
        const horizOverlap =
          Math.min(anchorRect.right, item.rect.right) -
          Math.max(anchorRect.left, item.rect.left);
        if (horizOverlap <= 0) continue;
        const vGap = item.rect.top - anchorRect.bottom;
        if (vGap >= -24 && vGap <= 180 && Math.abs(vGap) < bestGap) {
          bestGap = Math.abs(vGap);
          best = item.el;
        }
      }
      if (best) return best;
    }

    // Single visible input inside this local container (skipping hidden background tabs).
    if (visible.length === 1) {
      return visible[0]?.el ?? null;
    }
    return null;
  };

  let cur = anchorEl.parentElement;
  let depth = 0;
  const maxDepth = trackEl ? 12 : 8;
  while (cur && cur !== doc.body && depth < maxDepth) {
    depth += 1;
    if (cur.getAttribute("data-testid") === "message-input-root") {
      return isDraftOrCreateComposer(cur) ? null : cur;
    }
    if (
      cur.getAttribute("data-history-row-id") !== null ||
      cur.getAttribute("role") === "dialog" ||
      cur.getAttribute("data-popover") === "true" ||
      cur.getAttribute("data-menu-surface") === "true"
    ) {
      return null;
    }
    if (typeof cur.querySelectorAll === "function") {
      const inputs = cur.querySelectorAll('[data-testid="message-input-root"]');
      if (inputs.length === 1) {
        const only = inputs[0];
        if (only && !isDraftOrCreateComposer(only)) {
          return only;
        }
      } else if (inputs.length > 1) {
        const matched = pickBestVisibleInput(inputs);
        if (matched) return matched;
      }
    }
    cur = cur.parentElement;
  }
  return null;
}

function attachScopedInputAttr(
  markerOrNull: unknown,
  fallbackId: string,
  attrName: string,
  refCounts: Map<WebElementLike, number>,
  options?: {
    onTagged?: (el: WebElementLike, doc: WebDocumentLike) => void;
    onUntagged?: (el: WebElementLike, doc: WebDocumentLike) => void;
    registerPendingRetry?: boolean;
  },
): () => void {
  const win = getWebWindow();
  const doc = win?.document;
  if (!win || !doc) return () => {};

  let taggedEl: WebElementLike | null = null;
  let rafId: number | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let disposed = false;

  const tagOnce = () => {
    if (disposed || taggedEl) return;
    const found = findScopedComposerInput(markerOrNull, fallbackId, doc);
    if (!found) return;
    taggedEl = found;
    pendingPillPresentRetries.delete(tagOnce);
    const prevCount = refCounts.get(found) ?? 0;
    refCounts.set(found, prevCount + 1);
    found.setAttribute(attrName, "1");
    options?.onTagged?.(found, doc);
  };

  tagOnce();
  if (!taggedEl) {
    if (options?.registerPendingRetry) {
      pendingPillPresentRetries.add(tagOnce);
    }
    if (win.requestAnimationFrame) {
      rafId = win.requestAnimationFrame(() => {
        rafId = null;
        tagOnce();
        if (!disposed && !taggedEl) {
          retryTimer = setTimeout(() => {
            retryTimer = null;
            tagOnce();
          }, 120);
        }
      });
    } else {
      retryTimer = setTimeout(() => {
        retryTimer = null;
        tagOnce();
      }, 120);
    }
  }

  return () => {
    disposed = true;
    pendingPillPresentRetries.delete(tagOnce);
    if (rafId !== null && win.cancelAnimationFrame) {
      win.cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (retryTimer !== null) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
    if (taggedEl) {
      const target = taggedEl;
      taggedEl = null;
      const prevCount = refCounts.get(target) ?? 1;
      if (prevCount <= 1) {
        refCounts.delete(target);
        target.removeAttribute(attrName);
      } else {
        refCounts.set(target, prevCount - 1);
      }
      options?.onUntagged?.(target, doc);
    }
  };
}

/**
 * One-shot composer root marker called ONLY by `addComposerItem` when `composer.context === "agent"`.
 * Also flushes any pending pill interlocks and checks for an already-mounted Cindy model pill
 * (`[data-cindy-model-pill="1"]` or `[data-testid="plugin-composer-pill-*-model"]`) in scope so
 * `data-cindy-pill-present="1"` stays 100% reliable regardless of mount order.
 */
export function attachCindyAgentComposerScope(
  markerOrNull: unknown,
  fallbackId: string,
): () => void {
  return attachScopedInputAttr(markerOrNull, fallbackId, AGENT_INPUT_ATTR, agentInputRefCounts, {
    onTagged: (el, doc) => {
      flushPendingPillPresentRetries();
      if ((pillPresentRefCounts.get(el) ?? 0) === 0 && hasCindyModelPillInScope(el, doc)) {
        scopeDetectedPillInputs.add(el);
        el.setAttribute(PILL_PRESENT_ATTR, "1");
      }
    },
    onUntagged: (el) => {
      if (scopeDetectedPillInputs.delete(el) && (pillPresentRefCounts.get(el) ?? 0) === 0) {
        el.removeAttribute(PILL_PRESENT_ATTR);
      }
    },
  });
}

/**
 * Fail-safe interlock called ONLY by `CindyModelPillIcon` while the Cindy pill is actually mounted.
 * Ensures native model/thinking buttons are NEVER hidden on a tab whose Cindy pill is absent.
 */
export function attachCindyPillPresentScope(
  markerOrNull: unknown,
  fallbackId: string,
): () => void {
  return attachScopedInputAttr(markerOrNull, fallbackId, PILL_PRESENT_ATTR, pillPresentRefCounts, {
    registerPendingRetry: true,
    onTagged: (el) => {
      scopeDetectedPillInputs.delete(el);
    },
    onUntagged: (el) => {
      if ((pillPresentRefCounts.get(el) ?? 0) === 0) {
        scopeDetectedPillInputs.delete(el);
        el.removeAttribute(PILL_PRESENT_ATTR);
      }
    },
  });
}

function disposeNativeModelPickerReveal(): void {
  if (activeNativeRevealCleanup) {
    const fn = activeNativeRevealCleanup;
    activeNativeRevealCleanup = null;
    try {
      fn();
    } catch {
      // Ignore reveal cleanup errors on unload.
    }
  }
}

function isNativeModelPickerOpen(doc: WebDocumentLike): boolean {
  const nodes = doc.querySelectorAll?.(
    '[data-testid="model-picker"], [data-testid="combobox-desktop-container"]',
  );
  if (nodes) {
    for (let i = 0; i < nodes.length; i += 1) {
      const el = nodes[i];
      if (!el || el.isConnected === false) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) return true;
    }
    return false;
  }
  const single = doc.querySelector(
    '[data-testid="model-picker"], [data-testid="combobox-desktop-container"]',
  );
  if (!single || single.isConnected === false) return false;
  const rect = single.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

export interface OpenNativeModelPickerOptions {
  popoverRect?: CindyWebRect | null;
  onFailed?: () => void;
}

export function measureCindyElementRect(
  elOrNull: unknown,
  fallbackId?: string,
): CindyWebRect | null {
  if (Platform.OS !== "web") return null;
  const doc = getWebDocument();
  const el = isWebElement(elOrNull)
    ? elOrNull
    : fallbackId && doc
      ? doc.getElementById(fallbackId)
      : null;
  if (!el || el.isConnected === false) return null;
  const r = el.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) return null;
  return {
    width: r.width,
    height: r.height,
    left: r.left,
    right: r.right,
    top: r.top,
    bottom: r.bottom,
  };
}

function isNativeSelectorUnavailable(button: WebElementLike): boolean {
  return (
    button.disabled === true ||
    button.getAttribute("disabled") !== null ||
    button.getAttribute("aria-disabled") === "true" ||
    button.getAttribute("aria-busy") === "true"
  );
}

/**
 * Temporarily reveals Paseo's native `[data-testid="combined-model-selector"]` button on the
 * active visible agent composer so the native picker anchors accurately (supporting Paseo 0.19.0+
 * mid-chat provider switching `#11410`), focuses & clicks it after one layout frame, and hides
 * the native button again as soon as the native picker closes. Returns `false` on native/unavailable.
 */
export function openNativeModelPickerForActiveComposer(
  options?: OpenNativeModelPickerOptions,
): boolean {
  if (Platform.OS !== "web") return false;
  const win = getWebWindow();
  const doc = win?.document;
  if (!win || !doc) return false;

  disposeNativeModelPickerReveal();

  const inputs = doc.querySelectorAll?.(`[${AGENT_INPUT_ATTR}="1"]`);
  if (!inputs || inputs.length === 0) return false;

  const vw = win.innerWidth && win.innerWidth > 0 ? win.innerWidth : 1440;
  const vh = win.innerHeight && win.innerHeight > 0 ? win.innerHeight : 900;
  const activeEl = doc.activeElement ?? null;

  interface Candidate {
    container: WebElementLike;
    button: WebElementLike;
    rect: WebRectLike;
    hasFocus: boolean;
  }

  const candidates: Candidate[] = [];
  for (let i = 0; i < inputs.length; i += 1) {
    const container = inputs[i];
    if (!container || container.isConnected === false) continue;
    const rect = container.getBoundingClientRect();
    if (
      rect.width <= 0 ||
      rect.height <= 0 ||
      rect.right <= 0 ||
      rect.left >= vw ||
      rect.bottom <= 0 ||
      rect.top >= vh
    ) {
      continue;
    }
    const button = container.querySelector?.('[data-testid="combined-model-selector"]') ?? null;
    if (!button || typeof button.click !== "function" || isNativeSelectorUnavailable(button)) {
      continue;
    }
    candidates.push({
      container,
      button,
      rect,
      hasFocus: Boolean(activeEl && container.contains(activeEl)),
    });
  }

  if (candidates.length === 0) return false;

  let chosen: Candidate | null = null;
  if (candidates.length > 1) {
    // Prioritize popover proximity BEFORE focus so clicking Pane B's Cindy pill while
    // Pane A's textarea holds focus opens Pane B's native model picker in split panes.
    let popoverRect: WebRectLike | null = null;
    const providedRect = options?.popoverRect ?? null;
    if (
      providedRect &&
      providedRect.width > 0 &&
      providedRect.height > 0 &&
      providedRect.right > 0 &&
      providedRect.left < vw &&
      providedRect.bottom > 0 &&
      providedRect.top < vh
    ) {
      popoverRect = providedRect;
    } else {
      const popovers = doc.querySelectorAll?.(`[${MODEL_POPOVER_ATTR}="1"]`);
      if (popovers) {
        for (let i = 0; i < popovers.length; i += 1) {
          const pop = popovers[i];
          if (!pop || pop.isConnected === false) continue;
          const r = pop.getBoundingClientRect();
          if (
            r.width > 0 &&
            r.height > 0 &&
            r.right > 0 &&
            r.left < vw &&
            r.bottom > 0 &&
            r.top < vh
          ) {
            popoverRect = r;
            break;
          }
        }
      }
    }
    if (popoverRect) {
      const popCenterX = (popoverRect.left + popoverRect.right) / 2;
      let bestScore = Number.POSITIVE_INFINITY;
      let bestCenterDist = Number.POSITIVE_INFINITY;
      for (const c of candidates) {
        const hGap = Math.max(0, c.rect.left - popoverRect.right, popoverRect.left - c.rect.right);
        const vGap = Math.min(
          Math.abs(c.rect.top - popoverRect.bottom),
          Math.abs(popoverRect.top - c.rect.bottom),
        );
        const score = hGap + vGap;
        const centerDist = Math.abs((c.rect.left + c.rect.right) / 2 - popCenterX);
        if (score < bestScore || (score === bestScore && centerDist < bestCenterDist)) {
          bestScore = score;
          bestCenterDist = centerDist;
          chosen = c;
        }
      }
    }
  }
  const target = chosen ?? candidates.find((c) => c.hasFocus) ?? candidates[0]!;
  const { container, button: nativeBtn } = target;

  container.setAttribute(NATIVE_REVEAL_ATTR, "1");

  let cleaned = false;
  let clicked = false;
  let failedNotified = false;
  let listenersAttached = false;
  let openRafId: number | null = null;
  let openFallbackTimer: ReturnType<typeof setTimeout> | null = null;
  let openedCheckTimer: ReturnType<typeof setTimeout> | null = null;
  let settleTimer1: ReturnType<typeof setTimeout> | null = null;
  let settleTimer2: ReturnType<typeof setTimeout> | null = null;
  let maxSafetyTimer: ReturnType<typeof setTimeout> | null = null;

  const notifyFailed = () => {
    if (failedNotified || !options?.onFailed) return;
    failedNotified = true;
    try {
      options.onFailed();
    } catch {
      // Ignore callback error if host surface already unmounted.
    }
  };

  const clearSettleTimers = () => {
    if (settleTimer1 !== null) {
      clearTimeout(settleTimer1);
      settleTimer1 = null;
    }
    if (settleTimer2 !== null) {
      clearTimeout(settleTimer2);
      settleTimer2 = null;
    }
  };

  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    if (activeNativeRevealCleanup === cleanup) {
      activeNativeRevealCleanup = null;
    }
    if (openRafId !== null && win.cancelAnimationFrame) {
      win.cancelAnimationFrame(openRafId);
      openRafId = null;
    }
    if (openFallbackTimer !== null) {
      clearTimeout(openFallbackTimer);
      openFallbackTimer = null;
    }
    if (openedCheckTimer !== null) {
      clearTimeout(openedCheckTimer);
      openedCheckTimer = null;
    }
    clearSettleTimers();
    if (maxSafetyTimer !== null) {
      clearTimeout(maxSafetyTimer);
      maxSafetyTimer = null;
    }
    if (listenersAttached) {
      listenersAttached = false;
      doc.removeEventListener("pointerdown", onPointerDown, true);
      doc.removeEventListener("keydown", onKeyDown, true);
      win.removeEventListener("blur", onWinBlur);
    }
    container.removeAttribute(NATIVE_REVEAL_ATTR);
  };

  const scheduleCloseCheck = () => {
    clearSettleTimers();
    settleTimer1 = setTimeout(() => {
      settleTimer1 = null;
      if (!cleaned && clicked && !isNativeModelPickerOpen(doc)) {
        cleanup();
      }
    }, 120);
    settleTimer2 = setTimeout(() => {
      settleTimer2 = null;
      if (!cleaned && clicked && !isNativeModelPickerOpen(doc)) {
        cleanup();
      }
    }, 360);
  };

  const onPointerDown = () => {
    if (!cleaned && clicked) {
      scheduleCloseCheck();
    }
  };

  const onKeyDown = (ev: WebEventLike) => {
    if (
      !cleaned &&
      clicked &&
      (ev.key === "Escape" || ev.key === "Enter" || ev.key === " " || ev.key === "Tab")
    ) {
      scheduleCloseCheck();
    }
  };

  const onWinBlur = () => {
    if (!cleaned && clicked) {
      scheduleCloseCheck();
    }
  };

  const triggerOpen = () => {
    if (
      cleaned ||
      container.isConnected === false ||
      nativeBtn.isConnected === false ||
      isNativeSelectorUnavailable(nativeBtn)
    ) {
      const wasActive = !cleaned;
      cleanup();
      if (wasActive) notifyFailed();
      return;
    }
    doc.addEventListener("pointerdown", onPointerDown, true);
    doc.addEventListener("keydown", onKeyDown, true);
    win.addEventListener("blur", onWinBlur);
    listenersAttached = true;
    clicked = true;
    nativeBtn.focus?.();
    nativeBtn.click?.();
    openedCheckTimer = setTimeout(() => {
      openedCheckTimer = null;
      if (!cleaned && !isNativeModelPickerOpen(doc)) {
        cleanup();
        notifyFailed();
      }
    }, 450);
  };

  if (typeof win.requestAnimationFrame === "function") {
    openRafId = win.requestAnimationFrame(() => {
      openRafId = null;
      triggerOpen();
    });
  } else {
    openFallbackTimer = setTimeout(() => {
      openFallbackTimer = null;
      triggerOpen();
    }, 16);
  }

  const SAFETY_STEP_MS = 15_000;
  const SAFETY_CAP_MS = 120_000;
  const revealStartedAt = Date.now();
  const scheduleSafetyCheck = () => {
    const remaining = SAFETY_CAP_MS - (Date.now() - revealStartedAt);
    if (remaining <= 0) {
      cleanup();
      return;
    }
    maxSafetyTimer = setTimeout(() => {
      maxSafetyTimer = null;
      if (cleaned) return;
      if (clicked && isNativeModelPickerOpen(doc) && Date.now() - revealStartedAt < SAFETY_CAP_MS) {
        scheduleSafetyCheck();
        return;
      }
      cleanup();
    }, Math.min(SAFETY_STEP_MS, remaining));
  };
  scheduleSafetyCheck();

  activeNativeRevealCleanup = cleanup;
  return true;
}

export function disposeAllCindyWebResources(): void {
  disposeCindyContextMenu();
  disposeNativeModelPickerReveal();
  pendingPillPresentRetries.clear();
  for (const el of Array.from(agentInputRefCounts.keys())) {
    el.removeAttribute(AGENT_INPUT_ATTR);
  }
  agentInputRefCounts.clear();
  for (const el of Array.from(pillPresentRefCounts.keys())) {
    el.removeAttribute(PILL_PRESENT_ATTR);
  }
  pillPresentRefCounts.clear();
  for (const el of Array.from(scopeDetectedPillInputs)) {
    el.removeAttribute(PILL_PRESENT_ATTR);
  }
  scopeDetectedPillInputs.clear();
  hiddenHistoryRowTestIds.clear();
  const doc = getWebDocument();
  if (doc) {
    doc.getElementById(STYLE_ELEMENT_ID)?.remove();
    doc.getElementById(DELETED_HISTORY_STYLE_ID)?.remove();
    doc.documentElement?.removeAttribute(HIDE_NATIVE_ATTR);
    doc.documentElement?.removeAttribute(HIDDEN_DOC_ATTR);
    for (const attr of [
      AGENT_INPUT_ATTR,
      PILL_PRESENT_ATTR,
      NATIVE_REVEAL_ATTR,
      DELETED_ROW_ATTR,
    ]) {
      const taggedNodes = doc.querySelectorAll?.(`[${attr}]`);
      if (taggedNodes) {
        for (let i = 0; i < taggedNodes.length; i += 1) {
          taggedNodes[i]?.removeAttribute(attr);
        }
      }
    }
    if (visibilityListenerAttached && visibilityHandler) {
      doc.removeEventListener("visibilitychange", visibilityHandler);
    }
  }
  visibilityListenerAttached = false;
  visibilityHandler = null;
  visibilitySubscribers.clear();
  const registry = globalThis as unknown as Record<symbol, { dispose(): void } | undefined>;
  if (registry[WEB_SINGLETON_KEY]?.dispose === disposeAllCindyWebResources) {
    delete registry[WEB_SINGLETON_KEY];
  }
}

// Hot-reload cleanup guard: tear down any prior bundle's web listeners/styles before registering ours.
if (Platform.OS === "web") {
  const registry = globalThis as unknown as Record<symbol, { dispose(): void } | undefined>;
  try {
    registry[WEB_SINGLETON_KEY]?.dispose();
  } catch {
    // Ignore cleanup errors from a stale bundle instance.
  }
  registry[WEB_SINGLETON_KEY] = { dispose: disposeAllCindyWebResources };
}
