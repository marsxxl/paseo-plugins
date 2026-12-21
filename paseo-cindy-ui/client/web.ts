import type { PluginTheme } from "@getpaseo/plugin";
import { Platform } from "react-native";
import type { CindyStrings } from "./i18n";
import { CINDY_COLORS, type CindySurfaceTokens } from "./palette";
import type {
  CindyArchiveWarning,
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
const DELETED_WS_STYLE_ELEMENT_ID = "paseo-cindy-ui-deleted-ws-style";
const MENU_ELEMENT_ID = "paseo-cindy-ui-context-menu";
const SAFE_DELETED_WS_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{3,127}$/;
const MAX_HIDDEN_DELETED_WS = 500;
const HIDE_NATIVE_ATTR = "data-cindy-hide-native-model";
const AGENT_INPUT_ATTR = "data-cindy-agent-input";
const PILL_PRESENT_ATTR = "data-cindy-pill-present";
const NATIVE_REVEAL_ATTR = "data-cindy-native-reveal";
const HIDDEN_DOC_ATTR = "data-cindy-doc-hidden";
const ROW_MENU_KEY_ATTR = "data-cindy-row-key";
const MODEL_POPOVER_ATTR = "data-cindy-model-popover";
const HIDDEN_SLOT_ATTR = "data-cindy-hidden-slot";
const PILL_BTN_ATTR = "data-cindy-pill-btn";
const POPOVER_SHELL_ATTR = "data-cindy-popover-shell";
const TS_CINDY_SIDEBAR_ROOT_ATTR = "data-ts-cindy-sidebar";
const CINDY_MODEL_PILL_SELECTOR =
  '[data-cindy-model-pill="1"], [data-testid="plugin-composer-pill-cindy-ui-model"], [data-testid="plugin-composer-pill-paseo-cindy-ui-model"]';
const CACHE_KEY_HIDE_NATIVE = "paseo-cindy-ui.hideNativeModelControls";
const WEB_SINGLETON_KEY = Symbol.for("paseo.cindy-ui.web");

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
  pointerEvents?: string;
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
  stopImmediatePropagation?(): void;
}

interface WebElementLike {
  id: string;
  tagName?: string;
  nodeType?: number;
  isConnected?: boolean;
  parentElement: WebElementLike | null;
  children?: ArrayLike<WebElementLike>;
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
  showPopover?(): void;
  hidePopover?(): void;
  appendChild(child: WebElementLike): WebElementLike;
  remove(): void;
  click?(): void;
  focus?(): void;
  select?(): void;
  addEventListener(
    type: string,
    listener: (event: WebEventLike) => void,
    options?: boolean | { capture?: boolean; passive?: boolean },
  ): void;
  removeEventListener(
    type: string,
    listener: (event: WebEventLike) => void,
    options?: boolean | { capture?: boolean; passive?: boolean },
  ): void;
}

interface WebDocumentLike {
  documentElement?: {
    style?: {
      setProperty(name: string, value: string): void;
      removeProperty(name: string): void;
    };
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
  addEventListener(
    type: string,
    listener: (event: WebEventLike) => void,
    options?: boolean | { capture?: boolean; passive?: boolean },
  ): void;
  removeEventListener(
    type: string,
    listener: (event: WebEventLike) => void,
    options?: boolean | { capture?: boolean; passive?: boolean },
  ): void;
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
    display?: string;
    visibility?: string;
    opacity?: string;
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
  addEventListener(type: string, listener: (event: WebEventLike & PointerEventLike) => void, capture?: boolean): void;
  removeEventListener(type: string, listener: (event: WebEventLike & PointerEventLike) => void, capture?: boolean): void;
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
  readonly initialArchiveWarnings?: readonly CindyArchiveWarning[];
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
   Applies via BOTH:
   a) JS-stamped interlock attributes (data-cindy-pill-present="1" + optional data-cindy-agent-input="1")
   b) Pure-CSS :has() fallback matching Paseo's ComposerDock adjacent-sibling pair:
      <div (content w/ composer-track-scroll + live Cindy pill)> + <div (message-input-root)>
   Never matches New Workspace (guarded by :not(:has([data-testid="workspace-create-submit"])))
   or Draft composers (no AgentTracks / Cindy model pill), never leaks across split panes, and
   beats Theme Studio's [data-testid="agent-thinking-selector"][data-ts-thinking-label]. */
[data-cindy-agent-composer="1"],
[${HIDDEN_SLOT_ATTR}="composer"] {
  display: none !important;
}
:root[${HIDE_NATIVE_ATTR}="true"] [data-testid="message-input-root"][${PILL_PRESENT_ATTR}="1"]:not(:has([data-testid="workspace-create-submit"])):not([${NATIVE_REVEAL_ATTR}="1"]) [data-testid="combined-model-selector"],
:root[${HIDE_NATIVE_ATTR}="true"] [data-testid="message-input-root"][${PILL_PRESENT_ATTR}="1"]:not(:has([data-testid="workspace-create-submit"])) [data-testid="agent-thinking-selector"],
:root[${HIDE_NATIVE_ATTR}="true"] [data-testid="message-input-root"][${PILL_PRESENT_ATTR}="1"]:not(:has([data-testid="workspace-create-submit"])) [data-testid="agent-thinking-selector"][data-ts-thinking-label],
:root[${HIDE_NATIVE_ATTR}="true"] [data-testid="message-input-root"][${PILL_PRESENT_ATTR}="1"]:not(:has([data-testid="workspace-create-submit"])):not([${NATIVE_REVEAL_ATTR}="1"]) div:has(> [data-testid="combined-model-selector"]:only-child),
:root[${HIDE_NATIVE_ATTR}="true"] [data-testid="message-input-root"][${PILL_PRESENT_ATTR}="1"]:not(:has([data-testid="workspace-create-submit"])) div:has(> [data-testid="agent-thinking-selector"]:only-child),
:root[${HIDE_NATIVE_ATTR}="true"] div:has([data-testid="composer-track-scroll"] :is(${CINDY_MODEL_PILL_SELECTOR})) + div [data-testid="message-input-root"]:not(:has([data-testid="workspace-create-submit"])):not([${NATIVE_REVEAL_ATTR}="1"]) [data-testid="combined-model-selector"],
:root[${HIDE_NATIVE_ATTR}="true"] div:has([data-testid="composer-track-scroll"] :is(${CINDY_MODEL_PILL_SELECTOR})) + div [data-testid="message-input-root"]:not(:has([data-testid="workspace-create-submit"])) [data-testid="agent-thinking-selector"],
:root[${HIDE_NATIVE_ATTR}="true"] div:has([data-testid="composer-track-scroll"] :is(${CINDY_MODEL_PILL_SELECTOR})) + div [data-testid="message-input-root"]:not(:has([data-testid="workspace-create-submit"])) [data-testid="agent-thinking-selector"][data-ts-thinking-label],
:root[${HIDE_NATIVE_ATTR}="true"] div:has([data-testid="composer-track-scroll"] :is(${CINDY_MODEL_PILL_SELECTOR})) + div [data-testid="message-input-root"]:not(:has([data-testid="workspace-create-submit"])):not([${NATIVE_REVEAL_ATTR}="1"]) div:has(> [data-testid="combined-model-selector"]:only-child),
:root[${HIDE_NATIVE_ATTR}="true"] div:has([data-testid="composer-track-scroll"] :is(${CINDY_MODEL_PILL_SELECTOR})) + div [data-testid="message-input-root"]:not(:has([data-testid="workspace-create-submit"])) div:has(> [data-testid="agent-thinking-selector"]:only-child) {
  display: none !important;
}

/* 2. Allow Cindy's composer model pill label (e.g. "Gemini 4 Neon · 极高") to show in full
   without premature truncation by Paseo's tight default pill max-width. */
[data-testid="composer-track-scroll"] [${PILL_BTN_ATTR}="1"],
[data-testid="composer-track-scroll"] :is([data-testid="plugin-composer-pill-cindy-ui-model"], [data-testid="plugin-composer-pill-paseo-cindy-ui-model"]) {
  max-width: 280px !important;
}
[data-testid="composer-track-scroll"] [${PILL_BTN_ATTR}="1"] [dir],
[data-testid="composer-track-scroll"] :is([data-testid="plugin-composer-pill-cindy-ui-model"], [data-testid="plugin-composer-pill-paseo-cindy-ui-model"]) [dir] {
  max-width: none !important;
}

/* 3. Widen ONLY the host popover shell wrapping Cindy's two-pane model picker on desktop so the
   left 256px parameter flyout + right 396px unified model panel never clip horizontally.
   On Paseo 0.20.3's raw popover canvas ([data-menu-surface="true"]), strip the host outer box
   chrome on desktop so Cindy's own bordered/shadowed flyoutCard & mainPanel float cleanly as
   separate cards without an ugly outer double-border box.
   Stamped directly via [${POPOVER_SHELL_ATTR}="desktop"] in expandCindyModelPopoverShell() so
   unrelated Paseo menus/popovers incur zero CSS :has() invalidation overhead. */
[${POPOVER_SHELL_ATTR}="desktop"],
[${POPOVER_SHELL_ATTR}="desktop"] > div {
  width: max-content !important;
  max-width: min(696px, calc(100vw - 24px)) !important;
}
[${POPOVER_SHELL_ATTR}="desktop"] {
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
[data-cindy-rail-active="light"],
[data-cindy-rail-pill="light"] {
  background-color: #3C3F43 !important;
  color: #FCFCFC !important;
}
[data-cindy-rail-active="dark"],
[data-cindy-rail-pill="dark"] {
  background-color: #EEEEEE !important;
  color: #151515 !important;
}
[data-cindy-rail-pill] {
  transition: transform 220ms cubic-bezier(0.22, 1.12, 0.36, 1);
  pointer-events: none;
}
[data-cindy-rail-active-gliding="light"] {
  background-color: transparent !important;
  color: #FCFCFC !important;
}
[data-cindy-rail-active-gliding="dark"] {
  background-color: transparent !important;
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
[data-cindy-sidebar-row="1"]:hover [data-cindy-row-title="idle"],
[role="button"]:hover [data-cindy-row-title="idle"] {
  opacity: 1;
}

/* 5c. Pure-CSS hover reveal for Cindy sidebar row actions (Trash / Archive / More).
   Avoids RNW nested-<Pressable> hover-stealing (which unmounts child buttons on hover)
   and eliminates React re-renders while sweeping across sidebar rows. */
[data-cindy-sidebar-row="1"] {
  transition: background-color 110ms ease-out;
}
[data-cindy-sidebar-row="1"]:not([data-cindy-row-active="1"]):hover {
  background-color: var(--cindy-row-hover-bg, rgba(128, 128, 128, 0.08)) !important;
}
[data-cindy-sidebar-row="1"] [data-cindy-row-actions="1"] {
  display: none !important;
}
[data-cindy-sidebar-row="1"]:hover [data-cindy-row-actions="1"],
[data-cindy-sidebar-row="1"]:focus-within [data-cindy-row-actions="1"] {
  display: flex !important;
}
[data-cindy-sidebar-row="1"]:hover [data-cindy-row-meta="1"],
[data-cindy-sidebar-row="1"]:focus-within [data-cindy-row-meta="1"] {
  display: none !important;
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
[data-cindy-vernier-tick="1"] {
  transition: transform 110ms cubic-bezier(0.22, 1, 0.36, 1), opacity 110ms ease-out;
  transform-origin: center bottom;
}
[data-cindy-effort-dragging="1"] [data-cindy-vernier-tick="1"] {
  transition: none !important;
}

/* 7. Hold-to-confirm permanent delete button (pure CSS perimeter + fill sweep, 0 rAF / 0 interval). */
[data-cindy-hold-btn="1"] {
  position: relative;
  overflow: hidden;
  transition: transform 130ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 150ms ease, opacity 140ms ease;
}
[data-cindy-hold-btn="1"][data-cindy-holding="1"] {
  transform: translate3d(0, 1px, 0) scale(0.972);
  box-shadow: 0 0 0 2px rgba(217, 31, 55, 0.24);
}
[data-cindy-hold-btn="1"] .cindy-hold-fill {
  position: absolute;
  inset: 0;
  background: rgba(255, 255, 255, 0.22);
  transform-origin: left center;
  transform: scaleX(0);
  transition: transform 180ms ease-out;
  pointer-events: none;
}
[data-cindy-hold-btn="1"][data-cindy-holding="1"] .cindy-hold-fill {
  transform: scaleX(1);
  transition: transform 680ms linear;
}
[data-cindy-hold-btn="1"] .cindy-hold-ring {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
}
[data-cindy-hold-btn="1"] .cindy-hold-ring rect {
  fill: none;
  stroke: rgba(255, 255, 255, 0.92);
  stroke-width: 2;
  stroke-dasharray: 100;
  stroke-dashoffset: 100;
  transition: stroke-dashoffset 180ms ease-out;
}
[data-cindy-hold-btn="1"][data-cindy-holding="1"] .cindy-hold-ring rect {
  stroke-dashoffset: 0;
  transition: stroke-dashoffset 680ms linear;
}
@keyframes cindy-hold-confirm-pulse {
  0% { box-shadow: 0 0 0 0 rgba(217, 31, 55, 0.45); }
  100% { box-shadow: 0 0 0 10px rgba(217, 31, 55, 0); }
}
[data-cindy-hold-btn="1"][data-cindy-hold-done="1"] {
  animation: cindy-hold-confirm-pulse 320ms cubic-bezier(0.16, 1, 0.3, 1) both;
}
@media (prefers-reduced-motion: reduce) {
  [data-cindy-flyout="1"],
  #${MENU_ELEMENT_ID},
  [data-cindy-hold-btn="1"][data-cindy-hold-done="1"] {
    animation: none !important;
  }
  [data-cindy-rail-pill],
  [data-cindy-vernier-tick="1"] {
    transition: none !important;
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

/**
 * Pure-CSS hiding of permanently-deleted empty workspace shells inside Paseo's native Command
 * Center ("Archived" & "All" tabs). Zero MutationObserver, zero polling: Paseo renders desktop
 * Command Center rows inside a flex-flow FlatList with deterministic `command-center-workspace-*`
 * testIDs, so hiding the row & its FlatList cell collapses cleanly with zero vertical gap.
 */
export function syncHiddenDeletedWorkspacesCss(workspaceIds: readonly string[]): void {
  const doc = getWebDocument();
  if (!doc?.head) return;
  const seen = new Set<string>();
  const cleanIds: string[] = [];
  for (const rawId of workspaceIds) {
    if (typeof rawId !== "string") continue;
    const id = rawId.trim();
    if (!SAFE_DELETED_WS_ID_RE.test(id) || seen.has(id)) continue;
    seen.add(id);
    cleanIds.push(id);
    if (cleanIds.length >= MAX_HIDDEN_DELETED_WS) break;
  }

  const existing = doc.getElementById(DELETED_WS_STYLE_ELEMENT_ID);
  if (cleanIds.length === 0) {
    existing?.remove();
    return;
  }

  const rowMatchers: string[] = [];
  for (const id of cleanIds) {
    const exact = `[data-testid="command-center-workspace-${id}"]`;
    const scoped = `[data-testid^="command-center-workspace-"][data-testid$=":${id}"]`;
    rowMatchers.push(exact, scoped);
  }

  const joined = rowMatchers.join(",");
  const css = [
    `[data-testid="command-center-results"] :is(${joined}),`,
    `[data-testid="command-center-results"] > div > div:has(${joined}) {`,
    "  display: none !important;",
    "}",
  ].join("\n");

  if (existing) {
    if (existing.textContent !== css) {
      existing.textContent = css;
    }
  } else {
    const style = doc.createElement("style");
    style.id = DELETED_WS_STYLE_ELEMENT_ID;
    style.textContent = css;
    doc.head.appendChild(style);
  }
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
  const shield = doc?.getElementById("paseo-cindy-ui-escape-shield");
  if (shield) {
    try {
      shield.hidePopover?.();
    } catch {
      // Ignore popover close errors.
    }
    shield.remove();
  }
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
  let mode: CindyWorkspaceMenuMode =
    spec.initialMode === "confirm-delete" && target.allowDelete === false
      ? "menu"
      : (spec.initialMode ?? "menu");
  let archiveWarnings: readonly CindyArchiveWarning[] = spec.initialArchiveWarnings ?? [];
  let busy = false;
  let closed = false;

  const ESCAPE_SHIELD_ID = "paseo-cindy-ui-escape-shield";
  const openEscapeShield = () => {
    let shield = doc.getElementById(ESCAPE_SHIELD_ID);
    if (!shield) {
      shield = doc.createElement("div");
      shield.id = ESCAPE_SHIELD_ID;
      shield.setAttribute("popover", "manual");
      shield.setAttribute("aria-hidden", "true");
      shield.setAttribute("data-ts-ignore", "1");
      shield.setAttribute("data-pfd-ignore", "1");
      shield.style.position = "fixed";
      shield.style.left = "0px";
      shield.style.top = "0px";
      shield.style.width = "0px";
      shield.style.height = "0px";
      shield.style.margin = "0px";
      shield.style.padding = "0px";
      shield.style.border = "0";
      shield.style.backgroundColor = "transparent";
      shield.style.opacity = "0";
      shield.style.pointerEvents = "none";
      shield.style.overflow = "hidden";
      body.appendChild(shield);
    }
    try {
      shield.showPopover?.();
    } catch {
      // Ignore unsupported Popover API or already-open state.
    }
  };
  const closeEscapeShield = () => {
    const shield = doc.getElementById(ESCAPE_SHIELD_ID);
    if (!shield) return;
    try {
      shield.hidePopover?.();
    } catch {
      // Ignore popover close errors.
    }
    shield.remove();
  };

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

  let activeHoldTimer: ReturnType<typeof setTimeout> | null = null;
  const clearActiveHoldTimer = () => {
    if (activeHoldTimer !== null) {
      clearTimeout(activeHoldTimer);
      activeHoldTimer = null;
    }
  };

  const close = () => {
    if (closed) return;
    closed = true;
    clearActiveHoldTimer();
    closeEscapeShield();
    menu.remove();
    doc.removeEventListener("mousedown", onDocMouseDown, true);
    doc.removeEventListener("contextmenu", onDocContextMenu, true);
    win.removeEventListener("keydown", onKeyDown, true);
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
            if (
              target.indicator === "running" ||
              target.indicator === "waiting" ||
              target.indicator === "needs_input"
            ) {
              archiveWarnings = [];
              mode = "confirm-archive";
              render();
              return;
            }
            if (busy || closed) return;
            busy = true;
            void callbacks
              .onArchive(target, { force: false })
              .then((res) => {
                if (closed) return;
                if (res.ok) {
                  close();
                } else if (res.warnings && res.warnings.length > 0) {
                  archiveWarnings = res.warnings;
                  mode = "confirm-archive";
                  render();
                } else {
                  close();
                }
              })
              .finally(() => {
                busy = false;
              });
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
      const hasWarnings = archiveWarnings.length > 0;
      menu.appendChild(
        makeHeader(
          hasWarnings ? strings.confirmArchiveWarningsTitle : strings.confirmArchiveTitle,
          target.title,
        ),
      );
      const box = doc.createElement("div");
      box.style.padding = "4px 8px 6px";
      box.style.display = "flex";
      box.style.flexDirection = "column";
      box.style.gap = "9px";

      const desc = doc.createElement("div");
      desc.textContent = hasWarnings
        ? strings.confirmArchiveWarningsDesc
        : strings.confirmArchiveDesc;
      desc.style.fontSize = "11.5px";
      desc.style.lineHeight = "16px";
      desc.style.color = tokens.textSecondary;
      box.appendChild(desc);

      if (hasWarnings) {
        const list = doc.createElement("div");
        list.style.display = "flex";
        list.style.flexDirection = "column";
        list.style.gap = "5px";
        for (const warning of archiveWarnings) {
          const itemEl = doc.createElement("div");
          itemEl.textContent = warning.pluginName
            ? `[${warning.pluginName}] ${warning.message}`
            : `• ${warning.message}`;
          itemEl.style.fontSize = "11px";
          itemEl.style.lineHeight = "15px";
          itemEl.style.color = tokens.textPrimary;
          itemEl.style.backgroundColor = tokens.cardBg;
          itemEl.style.border = `1px solid ${tokens.border}`;
          itemEl.style.borderRadius = "7px";
          itemEl.style.padding = "5px 7px";
          itemEl.style.boxSizing = "border-box";
          list.appendChild(itemEl);
        }
        box.appendChild(list);
      }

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

      const idleConfirmLabel = hasWarnings
        ? strings.confirmForceArchiveBtn
        : strings.confirmArchiveBtn;
      const confirmBtn = makeButton(
        idleConfirmLabel,
        hasWarnings ? CINDY_COLORS.statusError : CINDY_COLORS.thinkingOrange,
        "#FFFFFF",
      );
      confirmBtn.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        if (busy || closed) return;
        busy = true;
        confirmBtn.textContent = strings.confirmArchivingBtn;
        confirmBtn.style.opacity = "0.75";
        const forceNow = archiveWarnings.length > 0;
        void callbacks
          .onArchive(target, { force: forceNow, confirmedRunning: !forceNow })
          .then((res) => {
            if (closed) return;
            if (res.ok) {
              close();
            } else if (res.warnings && res.warnings.length > 0) {
              archiveWarnings = res.warnings;
              mode = "confirm-archive";
              busy = false;
              render();
            }
          })
          .finally(() => {
            busy = false;
            if (!closed && confirmBtn.isConnected !== false) {
              confirmBtn.textContent =
                archiveWarnings.length > 0
                  ? strings.confirmForceArchiveBtn
                  : strings.confirmArchiveBtn;
              confirmBtn.style.opacity = "1";
            }
          });
      });

      actions.appendChild(cancelBtn);
      actions.appendChild(confirmBtn);
      box.appendChild(actions);
      menu.appendChild(box);
    } else if (mode === "confirm-delete" && target.allowDelete !== false) {
      menu.appendChild(makeHeader(strings.confirmDeleteTitle, target.title));
      const box = doc.createElement("div");
      box.style.padding = "4px 8px 6px";
      box.style.display = "flex";
      box.style.flexDirection = "column";
      box.style.gap = "9px";

      const desc = doc.createElement("div");
      desc.textContent = target.isEmptyWorkspace
        ? target.isManagedDirectory
          ? strings.confirmDeleteEmptyManagedDirDesc
          : strings.confirmDeleteEmptyWorkspaceDesc
        : target.isArchived
          ? target.isManagedDirectory
            ? strings.confirmDeleteArchivedManagedDirDesc
            : strings.confirmDeleteArchivedDesc
          : target.kind === "worktree"
            ? strings.confirmDeleteWorktreeDesc
            : target.isManagedDirectory
              ? strings.confirmDeleteManagedDirDesc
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
        "",
        CINDY_COLORS.statusError,
        "#FFFFFF",
      );
      deleteBtn.setAttribute("data-cindy-hold-btn", "1");
      const holdHintZh = /[\u4e00-\u9fff]/.test(strings.confirmDeleteBtn);
      const idleLabel = holdHintZh
        ? `按住${strings.confirmDeleteBtn}`
        : `Hold to ${strings.confirmDeleteBtn}`;
      deleteBtn.setAttribute(
        "title",
        holdHintZh ? "长按 0.7 秒确认永久删除（防误触）" : "Hold 0.7s to permanently delete",
      );

      const fillLayer = doc.createElement("span");
      fillLayer.setAttribute("class", "cindy-hold-fill");
      deleteBtn.appendChild(fillLayer);

      const ringWrap = doc.createElement("span");
      ringWrap.innerHTML =
        '<svg class="cindy-hold-ring" viewBox="0 0 100 32" preserveAspectRatio="none"><rect x="1" y="1" width="98" height="30" rx="6" ry="6" pathLength="100"/></svg>';
      deleteBtn.appendChild(ringWrap);

      const labelEl = doc.createElement("span");
      labelEl.textContent = idleLabel;
      labelEl.style.position = "relative";
      labelEl.style.zIndex = "1";
      deleteBtn.appendChild(labelEl);

      const executeDelete = () => {
        if (busy || closed) return;
        busy = true;
        clearActiveHoldTimer();
        deleteBtn.removeAttribute("data-cindy-holding");
        deleteBtn.setAttribute("data-cindy-hold-done", "1");
        labelEl.textContent = strings.confirmDeletingBtn;
        deleteBtn.style.opacity = "0.78";
        void callbacks
          .onDelete(target)
          .then((ok) => {
            if (ok && !closed) close();
          })
          .finally(() => {
            busy = false;
            if (!closed) {
              deleteBtn.removeAttribute("data-cindy-hold-done");
              labelEl.textContent = idleLabel;
              deleteBtn.style.opacity = "1";
            }
          });
      };

      const startHold = (ev: WebEventLike) => {
        ev.preventDefault();
        ev.stopPropagation();
        if (busy || closed || activeHoldTimer !== null) return;
        deleteBtn.setAttribute("data-cindy-holding", "1");
        activeHoldTimer = setTimeout(() => {
          activeHoldTimer = null;
          executeDelete();
        }, 680);
      };

      const cancelHold = () => {
        clearActiveHoldTimer();
        deleteBtn.removeAttribute("data-cindy-holding");
      };

      deleteBtn.addEventListener("pointerdown", startHold);
      deleteBtn.addEventListener("pointerup", cancelHold);
      deleteBtn.addEventListener("pointerleave", cancelHold);
      deleteBtn.addEventListener("pointercancel", cancelHold);
      deleteBtn.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter" || ev.key === " ") {
          startHold(ev);
        }
      });
      deleteBtn.addEventListener("keyup", (ev) => {
        if (ev.key === "Enter" || ev.key === " ") {
          cancelHold();
        }
      });
      deleteBtn.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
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
  openEscapeShield();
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
      ev.stopImmediatePropagation?.();
      if (mode !== "menu" && (spec.initialMode ?? "menu") === "menu") {
        mode = "menu";
        render();
      } else {
        close();
      }
    }
  };
  const onDocScroll = (ev: WebEventLike) => {
    if (mode !== "menu") {
      return;
    }
    if (ev.target && menu.contains(ev.target)) {
      return;
    }
    // Only dismiss when the Cindy sidebar itself scrolls, so streaming chat auto-scroll
    // in another pane never destroys an open context menu.
    const targetEl = ev.target as WebElementLike | null;
    if (!targetEl?.closest?.('[data-cindy-sidebar="1"]')) {
      return;
    }
    close();
  };
  const onWinDismiss = () => {
    close();
  };

  doc.addEventListener("mousedown", onDocMouseDown, true);
  doc.addEventListener("contextmenu", onDocContextMenu, true);
  win.addEventListener("keydown", onKeyDown, true);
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
  let shellTagged = false;
  let widthExpanded = false;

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

    if (!shellTagged) {
      const shell =
        root.closest?.(
          '[data-menu-surface="true"], [data-popover="true"], [data-ts-part="plugin-popover"]',
        ) ?? null;
      if (shell) {
        shellTagged = true;
        shell.setAttribute(POPOVER_SHELL_ATTR, "desktop");
        restores.push(() => {
          shell.removeAttribute(POPOVER_SHELL_ATTR);
        });
      }
    }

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
        widthExpanded = true;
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
      if (!widthExpanded || !shellTagged) runOnce();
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
let pendingRetryEventsAttached = false;
let pendingRetryEventHandler: ((ev: WebEventLike) => void) | null = null;

function isDraftOrCreateComposer(el: WebElementLike): boolean {
  return Boolean(el.querySelector?.('[data-testid="workspace-create-submit"]'));
}

function isWorkspaceDeckBoundary(el: WebElementLike): boolean {
  const tid = el.getAttribute("data-testid");
  return Boolean(tid && tid.startsWith("workspace-deck-entry-"));
}

function hasCindyModelPillInScope(inputEl: WebElementLike, doc: WebDocumentLike): boolean {
  if (inputEl.querySelector?.(CINDY_MODEL_PILL_SELECTOR)) {
    return true;
  }
  let cur = inputEl.parentElement;
  let depth = 0;
  // ComposerDock sits ~6-7 levels above message-input-root in Paseo v0.22+.
  while (cur && cur !== doc.body && depth < 12) {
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
    if (isWorkspaceDeckBoundary(cur)) {
      break;
    }
    cur = cur.parentElement;
  }
  return false;
}

function detachPendingRetryEvents(doc: WebDocumentLike | null): void {
  if (!pendingRetryEventsAttached) return;
  pendingRetryEventsAttached = false;
  if (doc && pendingRetryEventHandler) {
    doc.removeEventListener("visibilitychange", pendingRetryEventHandler);
    doc.removeEventListener("focusin", pendingRetryEventHandler, { capture: true, passive: true });
  }
  pendingRetryEventHandler = null;
}

function syncPendingRetryEvents(): void {
  const doc = getWebDocument();
  if (pendingPillPresentRetries.size === 0) {
    detachPendingRetryEvents(doc);
    return;
  }
  if (!doc || pendingRetryEventsAttached) return;
  pendingRetryEventHandler = () => {
    if (doc.hidden) return;
    flushPendingPillPresentRetries();
  };
  doc.addEventListener("visibilitychange", pendingRetryEventHandler, { passive: true });
  doc.addEventListener("focusin", pendingRetryEventHandler, { capture: true, passive: true });
  pendingRetryEventsAttached = true;
}

function flushPendingPillPresentRetries(): void {
  for (const retry of Array.from(pendingPillPresentRetries)) {
    retry();
  }
  syncPendingRetryEvents();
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
  if (!marker || marker.isConnected === false) return null;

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
  const maxDepth = trackEl ? 14 : 10;
  while (cur && cur !== doc.body && depth < maxDepth) {
    depth += 1;
    if (cur.getAttribute("data-testid") === "message-input-root") {
      return isDraftOrCreateComposer(cur) ? null : cur;
    }
    if (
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
    if (isWorkspaceDeckBoundary(cur)) {
      break;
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
    onAnchor?: (anchorEl: WebElementLike) => (() => void) | void;
    onTagged?: (el: WebElementLike, doc: WebDocumentLike) => void;
    onUntagged?: (el: WebElementLike, doc: WebDocumentLike) => void;
    registerPendingRetry?: boolean;
  },
): () => void {
  const win = getWebWindow();
  const doc = win?.document;
  if (!win || !doc) return () => {};

  let taggedEl: WebElementLike | null = null;
  let anchorCleanup: (() => void) | null = null;
  let anchorHandled = false;
  let rafId: number | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let disposed = false;

  const tagOnce = () => {
    if (disposed) return;
    if (!anchorHandled && options?.onAnchor) {
      const anchorEl: WebElementLike | null = isWebElement(markerOrNull)
        ? markerOrNull
        : fallbackId
          ? doc.getElementById(fallbackId)
          : null;
      if (anchorEl && anchorEl.isConnected !== false) {
        anchorHandled = true;
        const cleanup = options.onAnchor(anchorEl);
        if (typeof cleanup === "function") {
          anchorCleanup = cleanup;
        }
      }
    }
    if (taggedEl) return;
    const found = findScopedComposerInput(markerOrNull, fallbackId, doc);
    if (!found) return;
    taggedEl = found;
    pendingPillPresentRetries.delete(tagOnce);
    syncPendingRetryEvents();
    const prevCount = refCounts.get(found) ?? 0;
    refCounts.set(found, prevCount + 1);
    found.setAttribute(attrName, "1");
    options?.onTagged?.(found, doc);
  };

  tagOnce();
  if (!taggedEl) {
    if (options?.registerPendingRetry) {
      pendingPillPresentRetries.add(tagOnce);
      syncPendingRetryEvents();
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
    syncPendingRetryEvents();
    if (rafId !== null && win.cancelAnimationFrame) {
      win.cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (retryTimer !== null) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
    if (anchorCleanup) {
      const fn = anchorCleanup;
      anchorCleanup = null;
      fn();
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
    registerPendingRetry: true,
    onAnchor: (anchorEl) => {
      const parent = anchorEl.parentElement;
      const parentTestId = parent?.getAttribute("data-testid") ?? "";
      if (
        parent &&
        (parent.tagName ?? "").toUpperCase() === "DIV" &&
        (parent.children?.length ?? 0) === 1 &&
        parentTestId !== "message-input-root" &&
        parentTestId !== "composer-track-scroll" &&
        parentTestId !== "plugin-toolbar-items"
      ) {
        parent.setAttribute(HIDDEN_SLOT_ATTR, "composer");
        return () => {
          parent.removeAttribute(HIDDEN_SLOT_ATTR);
        };
      }
      return undefined;
    },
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
    onAnchor: (anchorEl) => {
      const pillBtn = anchorEl.closest?.('button, [role="button"]') ?? null;
      if (!pillBtn) return undefined;
      pillBtn.setAttribute(PILL_BTN_ATTR, "1");
      return () => {
        pillBtn.removeAttribute(PILL_BTN_ATTR);
      };
    },
    onTagged: (el) => {
      scopeDetectedPillInputs.delete(el);
      flushPendingPillPresentRetries();
    },
    onUntagged: (el) => {
      if ((pillPresentRefCounts.get(el) ?? 0) === 0) {
        scopeDetectedPillInputs.delete(el);
        el.removeAttribute(PILL_PRESENT_ATTR);
      }
    },
  });
}

export function syncCindySidebarRowHoverBg(hoverBg: string): void {
  if (Platform.OS !== "web") return;
  const doc = getWebDocument();
  doc?.documentElement?.style?.setProperty("--cindy-row-hover-bg", hoverBg);
}

let cindySidebarRootFlagCount = 0;

/**
 * Syncs `data-ts-cindy-sidebar="1"` on `document.documentElement` while CindySidebarView is
 * mounted so Theme Studio can hide native Archived with an O(1) root attribute selector instead
 * of `:root:has([data-cindy-sidebar="1"])`.
 */
export function attachCindySidebarRootFlag(): () => void {
  if (Platform.OS !== "web") return () => {};
  const doc = getWebDocument();
  if (!doc?.documentElement) return () => {};
  cindySidebarRootFlagCount += 1;
  doc.documentElement.setAttribute(TS_CINDY_SIDEBAR_ROOT_ATTR, "1");
  let released = false;
  return () => {
    if (released) return;
    released = true;
    cindySidebarRootFlagCount = Math.max(0, cindySidebarRootFlagCount - 1);
    if (cindySidebarRootFlagCount === 0) {
      const currentDoc = getWebDocument();
      if (currentDoc?.documentElement && !currentDoc.querySelector('[data-cindy-sidebar="1"]')) {
        currentDoc.documentElement.removeAttribute(TS_CINDY_SIDEBAR_ROOT_ATTR);
      }
    }
  };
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

  let inputs = doc.querySelectorAll?.(`[${AGENT_INPUT_ATTR}="1"]`);
  if (!inputs || inputs.length === 0) {
    inputs = doc.querySelectorAll?.(`[${PILL_PRESENT_ATTR}="1"]`);
  }
  if (!inputs || inputs.length === 0) {
    inputs = doc.querySelectorAll?.('[data-testid="message-input-root"]');
  }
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
    if (!container || container.isConnected === false || isDraftOrCreateComposer(container)) continue;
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

export type CindyCenterToastVariant = "default" | "info" | "success" | "warning" | "error";

export interface CindyCenterToastOptions {
  readonly variant?: CindyCenterToastVariant;
  readonly durationMs?: number;
  readonly theme?: PluginTheme | null;
}

const CINDY_TOAST_ID = "pcu-center-toast";
const CINDY_TOAST_STYLE_ID = "pcu-center-toast-styles";
const CINDY_CENTER_TOAST_ATTR = "data-paseo-center-toast";

const CINDY_TOAST_ICON_SVGS: Record<"info" | "success" | "warning" | "error", string> = {
  success:
    '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/></svg>',
  info:
    '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>',
  warning:
    '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>',
  error:
    '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="m15 9-6 6"/><path d="m9 9 6 6"/></svg>',
};

const CINDY_TOAST_CSS = `
#${CINDY_TOAST_ID} {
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
  border: 1px solid var(--pcu-toast-border, rgba(15, 23, 42, 0.1));
  background-color: var(--pcu-toast-bg, #ffffff);
  color: var(--pcu-toast-fg, #111827);
  box-shadow: var(--pcu-toast-shadow, 0 14px 36px -6px rgba(15, 23, 42, 0.16), 0 4px 12px -2px rgba(15, 23, 42, 0.08));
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
#${CINDY_TOAST_ID}[data-visible="1"] {
  opacity: 1;
  transform: translate3d(-50%, -50%, 0) scale(1);
}
#${CINDY_TOAST_ID} .pcu-toast-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 18px;
  height: 18px;
  color: var(--pcu-toast-accent, #16a34a);
}
#${CINDY_TOAST_ID} .pcu-toast-icon svg {
  display: block;
  width: 16px;
  height: 16px;
}
#${CINDY_TOAST_ID} .pcu-toast-text {
  min-width: 0;
  word-break: break-word;
}
@media (prefers-reduced-motion: reduce) {
  #${CINDY_TOAST_ID} {
    transition: none;
    transform: translate3d(-50%, -50%, 0);
  }
}
`;

let cindyToastRaf1: number | null = null;
let cindyToastRaf2: number | null = null;
let cindyToastHideTimer: ReturnType<typeof setTimeout> | null = null;
let cindyToastRemoveTimer: ReturnType<typeof setTimeout> | null = null;

function clearCindyToastTimers(win?: WebWindowLike | null): void {
  if (cindyToastRaf1 !== null) {
    win?.cancelAnimationFrame?.(cindyToastRaf1);
    cindyToastRaf1 = null;
  }
  if (cindyToastRaf2 !== null) {
    win?.cancelAnimationFrame?.(cindyToastRaf2);
    cindyToastRaf2 = null;
  }
  if (cindyToastHideTimer !== null) {
    clearTimeout(cindyToastHideTimer);
    cindyToastHideTimer = null;
  }
  if (cindyToastRemoveTimer !== null) {
    clearTimeout(cindyToastRemoveTimer);
    cindyToastRemoveTimer = null;
  }
}

function parseCindyColorLum(color: string | undefined): number | null {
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

function isCindyDeckHidden(el: WebElementLike, win: WebWindowLike | null): boolean {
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

function resolveCindyCenterCoords(doc: WebDocumentLike, win: WebWindowLike | null): { left: string; top: string } {
  const vw = typeof win?.innerWidth === "number" && win.innerWidth > 0 ? win.innerWidth : 0;
  const vh = typeof win?.innerHeight === "number" && win.innerHeight > 0 ? win.innerHeight : 0;
  const decks = doc.querySelectorAll ? Array.from(doc.querySelectorAll('[data-testid^="workspace-deck-entry-"]')) : [];
  for (let i = 0; i < decks.length; i += 1) {
    const deck = decks[i];
    if (!deck || isCindyDeckHidden(deck, win)) continue;
    const rect = deck.getBoundingClientRect();
    if (rect.width < 240 || rect.height < 200) continue;
    if (vw > 0 && (rect.right <= 0 || rect.left >= vw)) continue;
    if (vh > 0 && (rect.bottom <= 0 || rect.top >= vh)) continue;

    let leftEdge = rect.left;
    let rightEdge = rect.right;
    const explorer = deck.querySelector?.('[data-testid="workspace-explorer-sidebar"]') ?? null;
    if (explorer && !isCindyDeckHidden(explorer, win)) {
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

export function showCindyCenterWebToast(
  message: string,
  options?: CindyCenterToastOptions,
): boolean {
  if (Platform.OS !== "web") return false;
  const doc = getWebDocument();
  const win = getWebWindow();
  const body = doc?.body;
  if (!doc || !body) return false;

  const rawVariant = options?.variant ?? "info";
  const variant: "info" | "success" | "warning" | "error" =
    rawVariant === "default" ? "info" : rawVariant;
  const theme = options?.theme ?? null;
  const durationMs =
    options?.durationMs ?? (variant === "error" ? 3200 : message.length > 28 ? 2600 : 2000);

  if (!doc.getElementById(CINDY_TOAST_STYLE_ID)) {
    const host = doc.head ?? body;
    const styleEl = doc.createElement("style");
    styleEl.id = CINDY_TOAST_STYLE_ID;
    styleEl.setAttribute("data-ts-ignore", "1");
    styleEl.setAttribute("data-pfd-ignore", "1");
    styleEl.setAttribute("data-pcn-ignore", "1");
    styleEl.textContent = CINDY_TOAST_CSS;
    host.appendChild(styleEl);
  }

  clearCindyToastTimers(win);

  const others = doc.querySelectorAll?.(`[${CINDY_CENTER_TOAST_ATTR}="1"]`);
  if (others) {
    for (let i = 0; i < others.length; i += 1) {
      const other = others[i];
      if (other && other.id !== CINDY_TOAST_ID) {
        other.remove();
      }
    }
  }

  let el = doc.getElementById(CINDY_TOAST_ID);
  const wasCreated = !el;
  if (!el) {
    el = doc.createElement("div");
    el.id = CINDY_TOAST_ID;
    el.setAttribute(CINDY_CENTER_TOAST_ATTR, "1");
    el.setAttribute("data-ts-ignore", "1");
    el.setAttribute("data-pfd-ignore", "1");
    el.setAttribute("data-pcn-ignore", "1");
    el.setAttribute("data-visible", "0");
    const iconSpan = doc.createElement("span");
    iconSpan.setAttribute("class", "pcu-toast-icon");
    iconSpan.setAttribute("aria-hidden", "true");
    const textSpan = doc.createElement("span");
    textSpan.setAttribute("class", "pcu-toast-text");
    el.appendChild(iconSpan);
    el.appendChild(textSpan);
    body.appendChild(el);
  }

  el.setAttribute("role", variant === "error" ? "alert" : "status");
  el.setAttribute("aria-live", variant === "error" ? "assertive" : "polite");
  el.setAttribute("data-variant", variant);

  const iconEl = el.querySelector?.(".pcu-toast-icon");
  const textEl = el.querySelector?.(".pcu-toast-text");
  if (iconEl) iconEl.innerHTML = CINDY_TOAST_ICON_SVGS[variant];
  if (textEl) textEl.textContent = message;

  const s0Lum = parseCindyColorLum(theme?.colors.surface0);
  const isDark = s0Lum !== null ? s0Lum < 0.48 : false;
  const bg = theme
    ? isDark
      ? theme.colors.surface1
      : theme.colors.surface0
    : "var(--ts-raised, var(--colors-surface1, #ffffff))";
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

  el.style.setProperty("--pcu-toast-bg", bg);
  el.style.setProperty("--pcu-toast-fg", fg);
  el.style.setProperty("--pcu-toast-border", border);
  el.style.setProperty("--pcu-toast-shadow", shadow);
  el.style.setProperty("--pcu-toast-accent", accent);

  const coords = resolveCindyCenterCoords(doc, win);
  el.style.setProperty("left", coords.left);
  el.style.setProperty("top", coords.top);

  const reveal = () => {
    doc.getElementById(CINDY_TOAST_ID)?.setAttribute("data-visible", "1");
  };

  if (wasCreated || el.getAttribute("data-visible") !== "1") {
    if (win?.requestAnimationFrame) {
      cindyToastRaf1 = win.requestAnimationFrame(() => {
        cindyToastRaf1 = null;
        if (win.requestAnimationFrame) {
          cindyToastRaf2 = win.requestAnimationFrame(() => {
            cindyToastRaf2 = null;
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

  cindyToastHideTimer = setTimeout(() => {
    cindyToastHideTimer = null;
    const current = doc.getElementById(CINDY_TOAST_ID);
    if (!current) return;
    current.setAttribute("data-visible", "0");
    cindyToastRemoveTimer = setTimeout(() => {
      cindyToastRemoveTimer = null;
      const stale = doc.getElementById(CINDY_TOAST_ID);
      if (stale && stale.getAttribute("data-visible") === "0") {
        stale.remove();
      }
    }, 200);
  }, durationMs);
  return true;
}

export function disposeCindyCenterWebToast(): void {
  if (Platform.OS !== "web") return;
  clearCindyToastTimers(getWebWindow());
  const doc = getWebDocument();
  doc?.getElementById(CINDY_TOAST_ID)?.remove();
  doc?.getElementById(CINDY_TOAST_STYLE_ID)?.remove();
}

export function disposeAllCindyWebResources(): void {
  disposeCindyCenterWebToast();
  disposeCindyContextMenu();
  disposeNativeModelPickerReveal();
  pendingPillPresentRetries.clear();
  detachPendingRetryEvents(getWebDocument());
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
  cindySidebarRootFlagCount = 0;
  const doc = getWebDocument();
  if (doc) {
    doc.getElementById(STYLE_ELEMENT_ID)?.remove();
    doc.getElementById(DELETED_WS_STYLE_ELEMENT_ID)?.remove();
    doc.documentElement?.removeAttribute(HIDE_NATIVE_ATTR);
    doc.documentElement?.removeAttribute(HIDDEN_DOC_ATTR);
    doc.documentElement?.removeAttribute(TS_CINDY_SIDEBAR_ROOT_ATTR);
    doc.documentElement?.style?.removeProperty("--cindy-row-hover-bg");
    for (const attr of [
      AGENT_INPUT_ATTR,
      PILL_PRESENT_ATTR,
      NATIVE_REVEAL_ATTR,
      HIDDEN_SLOT_ATTR,
      PILL_BTN_ATTR,
      POPOVER_SHELL_ATTR,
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
