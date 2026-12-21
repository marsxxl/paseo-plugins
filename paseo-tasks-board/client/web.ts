import type { PluginTheme } from "@getpaseo/plugin";
import { Platform } from "react-native";

// Minimal DOM declarations kept strictly inside client/web.ts so tsconfig stays DOM-free.
interface WebStyle {
  position: string;
  left: string;
  top: string;
  opacity: string;
  pointerEvents: string;
  backgroundColor: string;
  color: string;
  border: string;
  visibility: string;
  cursor: string;
  userSelect: string;
  setProperty(name: string, value: string, priority?: string): void;
}

interface WebElement {
  id: string;
  tagName: string;
  nodeType: number;
  textContent: string | null;
  innerHTML: string;
  value?: string;
  isConnected?: boolean;
  isContentEditable?: boolean;
  parentElement?: WebElement | null;
  shadowRoot?: { activeElement?: WebElement | null } | null;
  style: WebStyle;
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
  closest(selector: string): WebElement | null;
  querySelector?(selector: string): WebElement | null;
  getBoundingClientRect(): {
    left: number;
    top: number;
    right?: number;
    bottom?: number;
    width: number;
    height: number;
  };
  appendChild(child: WebElement): WebElement;
  remove(): void;
  focus?(): void;
  select?(): void;
  scrollIntoView?(opts?: { behavior?: string; inline?: string; block?: string }): void;
  showPopover?(): void;
  hidePopover?(): void;
  addEventListener(type: string, cb: (ev: WebEvent) => void, capture?: boolean): void;
  removeEventListener(type: string, cb: (ev: WebEvent) => void, capture?: boolean): void;
}

interface WebEvent {
  target: unknown;
  key?: string;
  code?: string;
  keyCode?: number;
  isComposing?: boolean;
  defaultPrevented?: boolean;
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  clientX?: number;
  clientY?: number;
  button?: number;
  preventDefault(): void;
  stopPropagation(): void;
}

interface WebDocument {
  body: WebElement | null;
  head: WebElement | null;
  documentElement: WebElement;
  activeElement?: WebElement | null;
  visibilityState?: string;
  createElement(tag: string): WebElement;
  getElementById(id: string): WebElement | null;
  querySelector(sel: string): WebElement | null;
  querySelectorAll(sel: string): ArrayLike<WebElement>;
  execCommand?(cmd: string): boolean;
  addEventListener(type: string, cb: (ev: WebEvent) => void, capture?: boolean): void;
  removeEventListener(type: string, cb: (ev: WebEvent) => void, capture?: boolean): void;
}

interface WebWindow {
  innerWidth: number;
  innerHeight: number;
  getComputedStyle?(el: WebElement): { display?: string; visibility?: string; opacity?: string };
  matchMedia?(query: string): { matches: boolean };
  requestAnimationFrame?(cb: (time: number) => void): number;
  cancelAnimationFrame?(handle: number): void;
  addEventListener(type: string, cb: (ev: WebEvent) => void, capture?: boolean): void;
  removeEventListener(type: string, cb: (ev: WebEvent) => void, capture?: boolean): void;
}

interface WebNavigator {
  platform?: string;
  clipboard?: { writeText(text: string): Promise<void> };
}

interface WebIntersectionObserverEntry {
  isIntersecting: boolean;
}

interface WebIntersectionObserver {
  observe(target: WebElement): void;
  disconnect(): void;
}

interface WebMutationObserver {
  observe(
    target: WebElement,
    options: { attributes?: boolean; attributeFilter?: string[] },
  ): void;
  disconnect(): void;
}

declare const document: WebDocument | undefined;
declare const window: WebWindow | undefined;
declare const navigator: WebNavigator | undefined;
declare const IntersectionObserver:
  | (new (cb: (entries: readonly WebIntersectionObserverEntry[]) => void) => WebIntersectionObserver)
  | undefined;
declare const MutationObserver:
  | (new (cb: () => void) => WebMutationObserver)
  | undefined;

const CONTEXT_MENU_ID = "ptb-context-menu";
const STYLE_ID = "ptb-board-styles";
const QUICK_TOAST_ID = "ptb-quick-toast";
const PTB_CENTER_TOAST_ATTR = "data-paseo-center-toast";
const ESCAPE_SHIELD_ID = "ptb-escape-popover-shield";
const ARCHIVE_MODAL_SELECTOR = '[data-ptb-archive-modal="1"]';
const MAX_VISIBILITY_ANCESTOR_HOPS = 16;
let boardStyleRefCount = 0;
let escapeShieldOwners = new Set<string>();

function syncEscapePopoverShield(): void {
  if (!isWebDesktop() || !document?.body) return;
  const existing = document.getElementById(ESCAPE_SHIELD_ID);
  if (escapeShieldOwners.size === 0) {
    if (existing) {
      try {
        existing.hidePopover?.();
      } catch {
        // Ignore popover close errors.
      }
      existing.remove();
    }
    return;
  }
  let el = existing;
  if (!el) {
    el = document.createElement("div");
    el.id = ESCAPE_SHIELD_ID;
    el.setAttribute("popover", "manual");
    el.setAttribute("aria-hidden", "true");
    el.setAttribute("data-ts-ignore", "1");
    el.setAttribute("data-pfd-ignore", "1");
    el.style.setProperty("position", "fixed", "important");
    el.style.setProperty("inset", "auto", "important");
    el.style.setProperty("left", "0", "important");
    el.style.setProperty("top", "0", "important");
    el.style.setProperty("width", "0", "important");
    el.style.setProperty("height", "0", "important");
    el.style.setProperty("margin", "0", "important");
    el.style.setProperty("padding", "0", "important");
    el.style.setProperty("border", "0", "important");
    el.style.setProperty("background", "transparent", "important");
    el.style.setProperty("opacity", "0", "important");
    el.style.setProperty("pointer-events", "none", "important");
    el.style.setProperty("overflow", "hidden", "important");
    document.body.appendChild(el);
  }
  try {
    el.showPopover?.();
  } catch {
    // Already open or unsupported browser.
  }
}

export function setBoardEscapeGuard(owner: string, active: boolean): void {
  if (active) {
    escapeShieldOwners.add(owner);
  } else {
    escapeShieldOwners.delete(owner);
  }
  syncEscapePopoverShield();
}

const BLOCKING_OVERLAY_SELECTOR = [
  '[role="dialog"]',
  '[aria-modal="true"]',
  '[role="menu"]',
  '[role="listbox"]',
  '[data-menu-surface="true"]',
  '[data-popover="true"]',
  '[data-ts-part="plugin-popover"]',
  '[data-cindy-model-popover="1"]',
  '[data-testid="command-center-panel"]',
  '[data-testid="combobox-desktop-container"]',
  '[data-testid="composer-autocomplete-popover"]',
  '[data-testid="question-form-card"]',
  '[data-testid="permission-plan-card"]',
  '[data-testid="permission-request-question"]',
  '[data-testid="external-protocol-prompt"]',
  '[data-testid="plugin-execution-approval"]',
  '[data-testid="sidebar-footer-overflow-menu"]',
  '[data-testid="chat-outline-preview"]',
  '[data-testid="chat-outline-list"]',
  '[data-testid="keyboard-shortcuts-dialog"]',
  '[data-testid="usage-modal"]',
  '[data-testid="agent-heartbeats-panel"]',
  '[data-testid="background-work-panel"]',
  '[data-testid="subagents-track-header-panel"]',
  '[data-testid="agent-task-list-header-panel"]',
  "#paseo-cindy-ui-context-menu",
  "#pfd-context-menu",
  "#pfd-file-hover-card",
  "#pfd-selection-toolbar",
  "#pfd-table-toolbar",
  "#pfd-translate-popover",
  "#pfd-image-lightbox",
  `#${CONTEXT_MENU_ID}`,
].join(", ");

export function isWebDesktop(): boolean {
  return Platform.OS === "web" && typeof document !== "undefined" && typeof window !== "undefined";
}

export function isTouchViewport(): boolean {
  if (Platform.OS !== "web") return true;
  if (!isWebDesktop() || !window?.matchMedia) return false;
  try {
    return window.matchMedia("(hover: none), (pointer: coarse)").matches;
  } catch {
    return false;
  }
}

function isElementVisible(el: WebElement | null): boolean {
  if (!el) return false;
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return false;
  const style = window?.getComputedStyle?.(el);
  if (style) {
    if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") {
      return false;
    }
  }
  return true;
}

function hasVisibleOverlay(): boolean {
  if (!document) return false;
  const nodes = document.querySelectorAll(BLOCKING_OVERLAY_SELECTOR);
  for (let i = 0; i < nodes.length; i += 1) {
    if (isElementVisible(nodes[i])) return true;
  }
  return false;
}

function isBoardElementVisible(el: WebElement | null): boolean {
  if (!isElementVisible(el)) return false;
  if (!el || !document) return false;
  let ancestor = el.parentElement ?? null;
  let hops = 0;
  while (
    ancestor &&
    ancestor !== document.body &&
    ancestor !== document.documentElement &&
    hops < MAX_VISIBILITY_ANCESTOR_HOPS
  ) {
    const style = window?.getComputedStyle?.(ancestor);
    if (
      style &&
      (style.display === "none" || style.visibility === "hidden" || style.opacity === "0")
    ) {
      return false;
    }
    ancestor = ancestor.parentElement ?? null;
    hops += 1;
  }
  return true;
}

export function isBoardRootVisible(): boolean {
  if (Platform.OS !== "web") return true;
  if (!isWebDesktop() || !document) return false;
  if (document.visibilityState === "hidden") {
    return false;
  }
  const roots = document.querySelectorAll('[data-ptb-root="1"]');
  for (let i = 0; i < roots.length; i += 1) {
    const el = roots[i];
    if (el.id === CONTEXT_MENU_ID || el.id === QUICK_TOAST_ID) continue;
    if (isBoardElementVisible(el)) return true;
  }
  return false;
}

export function observeBoardVisibility(
  onVisible: () => void,
  onVisibilityChange?: (visible: boolean) => void,
): () => void {
  if (!isWebDesktop() || !document || !window) return () => undefined;
  const doc = document;
  const win = window;
  let wasVisible = isBoardRootVisible();
  let disposed = false;
  let rafHandle: number | null = null;
  onVisibilityChange?.(wasVisible);

  const checkVisibility = () => {
    if (disposed) return;
    const nowVisible = isBoardRootVisible();
    if (nowVisible !== wasVisible) {
      wasVisible = nowVisible;
      onVisibilityChange?.(nowVisible);
      if (nowVisible) {
        onVisible();
      }
    }
  };

  const scheduleCheck = () => {
    if (disposed) return;
    if (typeof win.requestAnimationFrame === "function") {
      if (rafHandle !== null) return;
      rafHandle = win.requestAnimationFrame(() => {
        rafHandle = null;
        checkVisibility();
      });
      return;
    }
    checkVisibility();
  };

  const rootElements: WebElement[] = [];
  const roots = doc.querySelectorAll('[data-ptb-root="1"]');
  for (let i = 0; i < roots.length; i += 1) {
    const el = roots[i];
    if (el.id === CONTEXT_MENU_ID || el.id === QUICK_TOAST_ID) continue;
    rootElements.push(el);
  }

  let observer: WebIntersectionObserver | null = null;
  if (typeof IntersectionObserver !== "undefined" && rootElements.length > 0) {
    try {
      observer = new IntersectionObserver(() => {
        checkVisibility();
      });
      for (const el of rootElements) {
        observer.observe(el);
      }
    } catch {
      observer = null;
    }
  }

  // Observe direct style/class/hidden mutations on board roots and a few non-body ancestors
  // (without subtree observation) so opacity/visibility reveals trigger reliably.
  const watchedChain = new Set<WebElement>();
  for (const el of rootElements) {
    watchedChain.add(el);
    let ancestor = el.parentElement ?? null;
    let hops = 0;
    while (
      ancestor &&
      ancestor !== doc.body &&
      ancestor !== doc.documentElement &&
      hops < MAX_VISIBILITY_ANCESTOR_HOPS
    ) {
      watchedChain.add(ancestor);
      ancestor = ancestor.parentElement ?? null;
      hops += 1;
    }
  }

  let attrObserver: WebMutationObserver | null = null;
  if (typeof MutationObserver !== "undefined" && watchedChain.size > 0) {
    try {
      attrObserver = new MutationObserver(() => {
        scheduleCheck();
      });
      for (const node of watchedChain) {
        attrObserver.observe(node, {
          attributes: true,
          attributeFilter: ["style", "class", "hidden"],
        });
      }
    } catch {
      attrObserver = null;
    }
  }

  for (const node of watchedChain) {
    node.addEventListener("transitionend", scheduleCheck, false);
    node.addEventListener("animationend", scheduleCheck, false);
  }

  doc.addEventListener("visibilitychange", checkVisibility, false);
  win.addEventListener("focus", checkVisibility, false);
  return () => {
    disposed = true;
    if (rafHandle !== null && typeof win.cancelAnimationFrame === "function") {
      win.cancelAnimationFrame(rafHandle);
      rafHandle = null;
    }
    observer?.disconnect();
    attrObserver?.disconnect();
    for (const node of watchedChain) {
      node.removeEventListener("transitionend", scheduleCheck, false);
      node.removeEventListener("animationend", scheduleCheck, false);
    }
    watchedChain.clear();
    doc.removeEventListener("visibilitychange", checkVisibility, false);
    win.removeEventListener("focus", checkVisibility, false);
  };
}

function getDeepActiveElement(): WebElement | null {
  let active = document?.activeElement ?? null;
  let guard = 0;
  while (active?.shadowRoot?.activeElement && guard < 8) {
    active = active.shadowRoot.activeElement;
    guard += 1;
  }
  return active;
}

function isEditableElement(target: unknown): boolean {
  if (!target || typeof target !== "object") return false;
  const el = target as Partial<WebElement>;
  const tag = el.tagName?.toUpperCase();
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (el.isContentEditable) return true;
  const contentEditableAttr = el.getAttribute?.("contenteditable");
  if (
    contentEditableAttr === "" ||
    contentEditableAttr === "true" ||
    contentEditableAttr === "plaintext-only"
  ) {
    return true;
  }
  const role = el.getAttribute?.("role");
  if (role === "textbox" || role === "combobox" || role === "searchbox") return true;
  return Boolean(
    el.closest?.(
      'input, textarea, select, [contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"], [role="textbox"], [role="combobox"], [role="searchbox"], .xterm, [data-testid="terminal-surface"], .monaco-editor, .cm-editor, .ProseMirror',
    ),
  );
}

function isTypingContext(ev: WebEvent): boolean {
  if (ev.isComposing || ev.keyCode === 229) return true;
  if (isEditableElement(ev.target)) return true;
  const active = getDeepActiveElement();
  if (active && isEditableElement(active)) return true;
  return false;
}

function isInteractiveControlElement(target: unknown): boolean {
  if (!target || typeof target !== "object") return false;
  const el = target as Partial<WebElement>;
  const tag = el.tagName?.toUpperCase();
  if (tag === "BUTTON" || tag === "A") return true;
  const role = el.getAttribute?.("role");
  if (role === "button" || role === "tab" || role === "switch") return true;
  return Boolean(el.closest?.('button, a, [role="button"], [role="tab"], [role="switch"]'));
}

function isInteractiveControlFocused(ev: WebEvent): boolean {
  if (isInteractiveControlElement(ev.target)) return true;
  const active = getDeepActiveElement();
  if (active && isInteractiveControlElement(active)) return true;
  return false;
}

function isElementInsideChatEmbed(target: unknown): boolean {
  if (!target || typeof target !== "object") return false;
  const el = target as Partial<WebElement>;
  if (el.getAttribute?.("data-ptb-chat-embed") === "1") return true;
  return Boolean(el.closest?.('[data-ptb-chat-embed="1"]'));
}

function isInsideChatEmbed(ev: WebEvent): boolean {
  if (isElementInsideChatEmbed(ev.target)) return true;
  const active = getDeepActiveElement();
  if (active && isElementInsideChatEmbed(active)) return true;
  return false;
}

export function ensureBoardStyles(): () => void {
  if (!isWebDesktop() || !document) return () => undefined;
  const doc = document;
  boardStyleRefCount += 1;
  let released = false;
  let styleEl = doc.getElementById(STYLE_ID);
  if (!styleEl) {
    styleEl = doc.createElement("style");
    styleEl.id = STYLE_ID;
    (doc.head ?? doc.documentElement).appendChild(styleEl);
  }
  styleEl.textContent = `
#${CONTEXT_MENU_ID} {
  position: fixed;
  z-index: 10000;
  min-width: 196px;
  max-width: 280px;
  padding: 4px;
  border-radius: 12px;
  font-family: var(--paseo-ui-font, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif);
  font-size: 13px;
  line-height: 18px;
  background-color: var(--ts-control, var(--colors-surface2, #222328));
  color: var(--ts-fg, var(--colors-foreground, #f1f5f9));
  border: 1px solid var(--colors-border, rgba(128, 128, 128, 0.28));
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.42);
  user-select: none;
  -webkit-user-select: none;
}
:root:is(.light, .pluginLight) #${CONTEXT_MENU_ID} {
  background-color: var(--ts-raised, var(--colors-surface1, #ffffff));
  box-shadow: 0 10px 26px rgba(0, 0, 0, 0.14), 0 1px 3px rgba(0, 0, 0, 0.06);
}
@media (prefers-color-scheme: light) {
  :root:not(.dark):not(.darkZinc):not(.darkMidnight):not(.darkClaude):not(.darkGhostty):not(.darkPureBlack):not(.darkNikus):not(.pluginDark) #${CONTEXT_MENU_ID} {
    background-color: var(--ts-raised, var(--colors-surface1, #ffffff));
    box-shadow: 0 10px 26px rgba(0, 0, 0, 0.14), 0 1px 3px rgba(0, 0, 0, 0.06);
  }
  :root:not(.dark):not(.darkZinc):not(.darkMidnight):not(.darkClaude):not(.darkGhostty):not(.darkPureBlack):not(.darkNikus):not(.pluginDark) #${CONTEXT_MENU_ID} .ptb-cm-item:hover {
    background-color: var(--ts-control, var(--colors-surface2));
  }
}
#${CONTEXT_MENU_ID} .ptb-cm-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  min-height: 30px;
  box-sizing: border-box;
  border: 0;
  background: transparent;
  padding: 5px 8px;
  margin: 1px 0;
  border-radius: 8px;
  cursor: pointer;
  text-align: left;
  font-size: 13px;
  line-height: 18px;
  font-weight: 500;
  font-family: inherit;
  color: inherit;
  transition: background-color 90ms ease;
}
#${CONTEXT_MENU_ID} .ptb-cm-item:hover {
  background-color: color-mix(in srgb, var(--ts-control, var(--colors-surface2)), var(--ts-fg, var(--colors-foreground)) 12%);
}
:root:is(.light, .pluginLight) #${CONTEXT_MENU_ID} .ptb-cm-item:hover {
  background-color: var(--ts-control, var(--colors-surface2));
}
#${CONTEXT_MENU_ID} .ptb-cm-danger {
  color: var(--colors-status-danger, #dc2626);
}
#${CONTEXT_MENU_ID} .ptb-cm-sep {
  height: 1px;
  margin: 4px 6px;
  background-color: var(--ts-rule, var(--colors-border, rgba(128, 128, 128, 0.22)));
}
[data-ptb-lane-scroll="1"],
[data-ptb-board-scroll="1"] {
  scrollbar-width: thin;
  scrollbar-color: color-mix(in srgb, var(--colors-foreground-muted, #71717a) 32%, transparent) transparent;
}
[data-ptb-perm-btn="1"], [data-ptbpermbtn="1"] {
  transition: transform 110ms cubic-bezier(0.22, 1, 0.36, 1), opacity 110ms ease, box-shadow 130ms ease;
}
[data-ptb-perm-btn="1"]:active:not(:disabled):not([aria-disabled="true"]),
[data-ptbpermbtn="1"]:active:not(:disabled):not([aria-disabled="true"]) {
  transform: translate3d(0, 1px, 0) scale(0.975);
}
[data-ptb-keycap="1"], [data-ptbkeycap="1"] {
  transition: transform 105ms cubic-bezier(0.22, 1.15, 0.36, 1), box-shadow 105ms ease;
}
[data-ptb-perm-btn="1"]:active [data-ptb-keycap="1"],
[data-ptbpermbtn="1"]:active [data-ptbkeycap="1"],
[data-ptb-keycap-hit="1"], [data-ptbkeycaphit="1"] {
  transform: translate3d(0, 1.5px, 0) scale(0.94) !important;
  box-shadow: 0 0 0 0 transparent !important;
}
@keyframes ptb-keycap-ring {
  0% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--colors-accent, #3b82f6) 55%, transparent); }
  100% { box-shadow: 0 0 0 8px transparent; }
}
[data-ptb-keycap-hit="1"], [data-ptbkeycaphit="1"] {
  animation: ptb-keycap-ring 260ms cubic-bezier(0.16, 1, 0.3, 1) both;
}
@keyframes ptb-odo-up-a {
  0% { transform: translate3d(0, 68%, 0); opacity: 0.15; }
  100% { transform: translate3d(0, 0, 0); opacity: 1; }
}
@keyframes ptb-odo-up-b {
  0% { transform: translate3d(0, 68%, 0); opacity: 0.15; }
  100% { transform: translate3d(0, 0, 0); opacity: 1; }
}
@keyframes ptb-odo-down-a {
  0% { transform: translate3d(0, -68%, 0); opacity: 0.15; }
  100% { transform: translate3d(0, 0, 0); opacity: 1; }
}
@keyframes ptb-odo-down-b {
  0% { transform: translate3d(0, -68%, 0); opacity: 0.15; }
  100% { transform: translate3d(0, 0, 0); opacity: 1; }
}
[data-ptb-odo="up-a"], [data-ptbodo="up-a"] {
  animation: ptb-odo-up-a 200ms cubic-bezier(0.22, 1.12, 0.36, 1) both;
}
[data-ptb-odo="up-b"], [data-ptbodo="up-b"] {
  animation: ptb-odo-up-b 200ms cubic-bezier(0.22, 1.12, 0.36, 1) both;
}
[data-ptb-odo="down-a"], [data-ptbodo="down-a"] {
  animation: ptb-odo-down-a 200ms cubic-bezier(0.22, 1.12, 0.36, 1) both;
}
[data-ptb-odo="down-b"], [data-ptbodo="down-b"] {
  animation: ptb-odo-down-b 200ms cubic-bezier(0.22, 1.12, 0.36, 1) both;
}
@media (prefers-reduced-motion: reduce) {
  [data-ptb-perm-btn="1"], [data-ptbpermbtn="1"],
  [data-ptb-keycap="1"], [data-ptbkeycap="1"] {
    transition: none !important;
  }
  [data-ptb-keycap-hit="1"], [data-ptbkeycaphit="1"],
  [data-ptb-odo], [data-ptbodo] {
    animation: none !important;
  }
}
#${QUICK_TOAST_ID} {
  position: fixed;
  left: 50%;
  top: 50%;
  z-index: 2147483645;
  display: inline-flex;
  align-items: center;
  gap: 9px;
  max-width: min(440px, calc(100vw - 48px));
  padding: 11px 18px;
  border-radius: 14px;
  border: 1px solid var(--ptb-toast-border, var(--colors-border, rgba(15, 23, 42, 0.12)));
  background-color: var(--ptb-toast-bg, var(--ts-raised, var(--colors-surface1, #ffffff)));
  color: var(--ptb-toast-fg, var(--ts-fg, var(--colors-foreground, #111827)));
  box-shadow: var(--ptb-toast-shadow, 0 14px 36px -6px rgba(15, 23, 42, 0.16), 0 4px 12px -2px rgba(15, 23, 42, 0.08));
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
#${QUICK_TOAST_ID}[data-visible="1"] {
  opacity: 1;
  transform: translate3d(-50%, -50%, 0) scale(1);
}
#${QUICK_TOAST_ID} .ptb-toast-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 18px;
  height: 18px;
  color: var(--ptb-toast-accent, var(--colors-status-success, #16a34a));
}
#${QUICK_TOAST_ID} .ptb-toast-icon svg {
  display: block;
  width: 16px;
  height: 16px;
}
#${QUICK_TOAST_ID} .ptb-toast-text {
  min-width: 0;
  word-break: break-word;
}
@media (prefers-reduced-motion: reduce) {
  #${QUICK_TOAST_ID} {
    transition: none;
    transform: translate3d(-50%, -50%, 0);
  }
}
[data-ptb-sb-card="light"] [data-ptb-sb-btn],
[data-ptbsbcard="light"] [data-ptbsbbtn],
[data-ptb-sb-card="dark"] [data-ptb-sb-btn],
[data-ptbsbcard="dark"] [data-ptbsbbtn],
[data-ptb-sb-card="light"] [data-ptb-sb-cell],
[data-ptbsbcard="light"] [data-ptbsbcell],
[data-ptb-sb-card="dark"] [data-ptb-sb-cell],
[data-ptbsbcard="dark"] [data-ptbsbcell] {
  cursor: pointer;
  transition: background-color 140ms ease, opacity 140ms ease, filter 140ms ease;
}
[data-ptb-sb-card="light"] [data-ptb-sb-btn="idle"]:hover,
[data-ptbsbcard="light"] [data-ptbsbbtn="idle"]:hover {
  background-color: rgba(15, 23, 42, 0.055) !important;
  opacity: 1 !important;
}
[data-ptb-sb-card="dark"] [data-ptb-sb-btn="idle"]:hover,
[data-ptbsbcard="dark"] [data-ptbsbbtn="idle"]:hover {
  background-color: rgba(255, 255, 255, 0.075) !important;
  opacity: 1 !important;
}
[data-ptb-sb-card="light"] [data-ptb-sb-btn="active"]:hover,
[data-ptbsbcard="light"] [data-ptbsbbtn="active"]:hover,
[data-ptb-sb-card="light"] [data-ptb-sb-cell="active"]:hover,
[data-ptbsbcard="light"] [data-ptbsbcell="active"]:hover {
  filter: saturate(1.12) brightness(0.97);
}
[data-ptb-sb-card="dark"] [data-ptb-sb-btn="active"]:hover,
[data-ptbsbcard="dark"] [data-ptbsbbtn="active"]:hover,
[data-ptb-sb-card="dark"] [data-ptb-sb-cell="active"]:hover,
[data-ptbsbcard="dark"] [data-ptbsbcell="active"]:hover {
  filter: saturate(1.12) brightness(1.1);
}
[data-ptb-sb-card="light"] [data-ptb-sb-cell="idle"]:hover,
[data-ptbsbcard="light"] [data-ptbsbcell="idle"]:hover {
  background-color: rgba(15, 23, 42, 0.042) !important;
}
[data-ptb-sb-card="dark"] [data-ptb-sb-cell="idle"]:hover,
[data-ptbsbcard="dark"] [data-ptbsbcell="idle"]:hover {
  background-color: rgba(255, 255, 255, 0.055) !important;
}
@media (prefers-reduced-motion: reduce) {
  [data-ptb-sb-card] [data-ptb-sb-btn],
  [data-ptbsbcard] [data-ptbsbbtn],
  [data-ptb-sb-card] [data-ptb-sb-cell],
  [data-ptbsbcard] [data-ptbsbcell] {
    transition: none !important;
  }
}
`;
  return () => {
    if (released) return;
    released = true;
    boardStyleRefCount = Math.max(0, boardStyleRefCount - 1);
    closeBoardContextMenu();
    if (boardStyleRefCount > 0) return;
    disposeBoardCenterToast();
    doc.getElementById(STYLE_ID)?.remove();
  };
}

export async function copyTextSafe(text: string): Promise<boolean> {
  if (!isWebDesktop() || !document) return false;
  if (typeof navigator !== "undefined" && navigator?.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.left = "-9999px";
    ta.style.top = "-9999px";
    ta.style.opacity = "0";
    ta.style.pointerEvents = "none";
    (document.body ?? document.documentElement).appendChild(ta);
    ta.select?.();
    const ok = Boolean(document.execCommand?.("copy"));
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

const BOARD_HANDLED_KEYS = new Set([
  "Escape",
  "1",
  "2",
  "3",
  "d",
  "D",
  "Backspace",
  "/",
  "j",
  "J",
  "ArrowDown",
  "k",
  "K",
  "ArrowUp",
  "h",
  "H",
  "ArrowLeft",
  "l",
  "L",
  "ArrowRight",
  "Enter",
  " ",
  "i",
  "I",
  "r",
  "R",
]);

export interface BoardKeyHandlers {
  onMoveVertical(delta: -1 | 1): void;
  onMoveHorizontal(delta: -1 | 1): void;
  onOpenFocused(): void;
  onInspectFocused(): void;
  onToggleRead(): void;
  onToggleDetails(): void;
  onFocusSearch(): void;
  onEscape(): boolean | void;
  onBackFromChat?: () => boolean;
  onQuickPermission?: (choice: "once" | "session" | "deny") => boolean;
  onQuickDenyFocused?: () => boolean;
  /** True when Paseo scoped actions (`useActionScope` + `addKeybinding`) own H/J/K/L navigation. */
  hostOwnsVimMove?: boolean;
}

export function registerBoardKeyNav(handlers: BoardKeyHandlers): () => void {
  if (!isWebDesktop() || !document) return () => undefined;
  const doc = document;
  const onKeyDown = (ev: WebEvent) => {
    if (ev.defaultPrevented) return;
    if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
    if (ev.isComposing || ev.keyCode === 229) return;
    const key = ev.key ?? "";
    // Check O(1) key whitelist BEFORE any DOM query / forced reflow so typing elsewhere is zero-cost.
    if (!BOARD_HANDLED_KEYS.has(key)) return;
    if (!isBoardRootVisible()) return;

    // Always let Escape close our own board context menu or archive confirmation modal first.
    if (key === "Escape" && doc.getElementById(CONTEXT_MENU_ID)) {
      closeBoardContextMenu();
      ev.preventDefault();
      ev.stopPropagation();
      return;
    }
    if (key === "Escape" && doc.querySelector(ARCHIVE_MODAL_SELECTOR)) {
      if (handlers.onEscape()) {
        ev.preventDefault();
        ev.stopPropagation();
      }
      return;
    }

    if (isTypingContext(ev)) return;
    if (hasVisibleOverlay()) return;

    if (key === "Escape") {
      if (handlers.onEscape()) {
        ev.preventDefault();
        ev.stopPropagation();
      }
      return;
    }

    // Never hijack scrolling, copying, or interaction inside the embedded <AgentChat> Live Chat view,
    // except Backspace when outside typing inputs to return cleanly to Overview.
    if (isInsideChatEmbed(ev)) {
      if (key === "Backspace" && !isInteractiveControlFocused(ev) && handlers.onBackFromChat?.()) {
        ev.preventDefault();
        ev.stopPropagation();
      }
      return;
    }

    if (!ev.shiftKey && key === "1") {
      if (handlers.onQuickPermission?.("once")) {
        ev.preventDefault();
        ev.stopPropagation();
      }
      return;
    }
    if (!ev.shiftKey && key === "2") {
      if (handlers.onQuickPermission?.("session")) {
        ev.preventDefault();
        ev.stopPropagation();
      }
      return;
    }
    if (!ev.shiftKey && key === "3") {
      if (handlers.onQuickPermission?.("deny")) {
        ev.preventDefault();
        ev.stopPropagation();
      }
      return;
    }
    if ((!ev.shiftKey && (key === "d" || key === "D")) || key === "Backspace") {
      if (isInteractiveControlFocused(ev)) return;
      if (key === "Backspace" && handlers.onBackFromChat?.()) {
        ev.preventDefault();
        ev.stopPropagation();
        return;
      }
      if (handlers.onQuickDenyFocused?.()) {
        ev.preventDefault();
        ev.stopPropagation();
      }
      return;
    }

    const vimOwnedByHost = handlers.hostOwnsVimMove === true;
    if (key === "/") {
      ev.preventDefault();
      handlers.onFocusSearch();
    } else if ((!vimOwnedByHost && !ev.shiftKey && (key === "j" || key === "J")) || key === "ArrowDown") {
      ev.preventDefault();
      handlers.onMoveVertical(1);
    } else if ((!vimOwnedByHost && !ev.shiftKey && (key === "k" || key === "K")) || key === "ArrowUp") {
      ev.preventDefault();
      handlers.onMoveVertical(-1);
    } else if ((!vimOwnedByHost && !ev.shiftKey && (key === "h" || key === "H")) || key === "ArrowLeft") {
      ev.preventDefault();
      handlers.onMoveHorizontal(-1);
    } else if ((!vimOwnedByHost && !ev.shiftKey && (key === "l" || key === "L")) || key === "ArrowRight") {
      ev.preventDefault();
      handlers.onMoveHorizontal(1);
    } else if (key === "Enter") {
      if (isInteractiveControlFocused(ev)) return;
      ev.preventDefault();
      handlers.onOpenFocused();
    } else if (key === " ") {
      if (isInteractiveControlFocused(ev)) return;
      ev.preventDefault();
      handlers.onInspectFocused();
    } else if (!ev.shiftKey && (key === "i" || key === "I")) {
      ev.preventDefault();
      handlers.onToggleDetails();
    } else if (!ev.shiftKey && (key === "r" || key === "R")) {
      ev.preventDefault();
      handlers.onToggleRead();
    }
  };
  doc.addEventListener("keydown", onKeyDown, false);
  return () => doc.removeEventListener("keydown", onKeyDown, false);
}

export function registerGlobalQuickApprove(
  isEnabled: () => boolean,
  onChoice: (choice: "once" | "session" | "deny") => boolean,
): () => void {
  if (!isWebDesktop() || !document) return () => undefined;
  const doc = document;
  const onKeyDown = (ev: WebEvent) => {
    // Check O(1) toggle BEFORE any DOM queries / forced reflows when disabled.
    if (!isEnabled()) return;
    if (ev.defaultPrevented) return;
    if (ev.metaKey || ev.ctrlKey || ev.altKey || ev.shiftKey) return;
    const key = ev.key ?? "";
    if (key !== "1" && key !== "2" && key !== "3") return;
    if (isTypingContext(ev)) return;
    if (isInsideChatEmbed(ev)) return;
    if (isInteractiveControlFocused(ev)) return;
    if (hasVisibleOverlay()) return;
    const choice: "once" | "session" | "deny" =
      key === "1" ? "once" : key === "2" ? "session" : "deny";
    if (onChoice(choice)) {
      ev.preventDefault();
      ev.stopPropagation();
    }
  };
  doc.addEventListener("keydown", onKeyDown, false);
  return () => doc.removeEventListener("keydown", onKeyDown, false);
}

export type BoardCenterToastVariant = "default" | "info" | "success" | "warning" | "error";

export interface BoardCenterToastOptions {
  readonly variant?: BoardCenterToastVariant;
  readonly durationMs?: number;
  readonly theme?: PluginTheme | null;
}

const PTB_TOAST_ICON_SVGS: Record<"info" | "success" | "warning" | "error", string> = {
  success:
    '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/></svg>',
  info:
    '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>',
  warning:
    '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>',
  error:
    '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="m15 9-6 6"/><path d="m9 9 6 6"/></svg>',
};

let quickToastRaf1: number | null = null;
let quickToastRaf2: number | null = null;
let quickToastTimer: ReturnType<typeof setTimeout> | null = null;
let quickToastRemoveTimer: ReturnType<typeof setTimeout> | null = null;

function clearBoardToastTimers(): void {
  if (quickToastRaf1 !== null) {
    window?.cancelAnimationFrame?.(quickToastRaf1);
    quickToastRaf1 = null;
  }
  if (quickToastRaf2 !== null) {
    window?.cancelAnimationFrame?.(quickToastRaf2);
    quickToastRaf2 = null;
  }
  if (quickToastTimer !== null) {
    clearTimeout(quickToastTimer);
    quickToastTimer = null;
  }
  if (quickToastRemoveTimer !== null) {
    clearTimeout(quickToastRemoveTimer);
    quickToastRemoveTimer = null;
  }
}

function parseBoardColorLum(color: string | undefined): number | null {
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

function isBoardDeckHidden(el: WebElement): boolean {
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
  const cs = window?.getComputedStyle?.(el);
  return Boolean(cs && (cs.display === "none" || cs.visibility === "hidden" || cs.opacity === "0"));
}

function resolveBoardCenterCoords(doc: WebDocument): { left: string; top: string } {
  const vw = typeof window?.innerWidth === "number" && window.innerWidth > 0 ? window.innerWidth : 0;
  const vh = typeof window?.innerHeight === "number" && window.innerHeight > 0 ? window.innerHeight : 0;
  const decks = Array.from(doc.querySelectorAll('[data-testid^="workspace-deck-entry-"]'));
  for (let i = 0; i < decks.length; i += 1) {
    const deck = decks[i];
    if (isBoardDeckHidden(deck)) continue;
    const rect = deck.getBoundingClientRect();
    const rightVal = rect.right ?? rect.left + rect.width;
    const bottomVal = rect.bottom ?? rect.top + rect.height;
    if (rect.width < 240 || rect.height < 200) continue;
    if (vw > 0 && (rightVal <= 0 || rect.left >= vw)) continue;
    if (vh > 0 && (bottomVal <= 0 || rect.top >= vh)) continue;

    let leftEdge = rect.left;
    let rightEdge = rightVal;
    const explorer = deck.querySelector?.('[data-testid="workspace-explorer-sidebar"]') ?? null;
    if (explorer && !isBoardDeckHidden(explorer)) {
      const exRect = explorer.getBoundingClientRect();
      const exRight = exRect.right ?? exRect.left + exRect.width;
      if (
        exRect.width >= 160 &&
        exRect.left >= leftEdge + 260 &&
        Math.abs(exRight - rightEdge) <= 24
      ) {
        rightEdge = exRect.left;
      }
    }
    if (vw > 0) {
      leftEdge = Math.max(0, leftEdge);
      rightEdge = Math.min(vw, rightEdge);
    }
    const topEdge = vh > 0 ? Math.max(0, rect.top) : rect.top;
    const bottomEdge = vh > 0 ? Math.min(vh, bottomVal) : bottomVal;
    if (rightEdge - leftEdge < 200 || bottomEdge - topEdge < 160) continue;
    let cx = Math.round((leftEdge + rightEdge) / 2);
    let cy = Math.round((topEdge + bottomEdge) / 2);
    if (vw > 0) cx = Math.max(32, Math.min(vw - 32, cx));
    if (vh > 0) cy = Math.max(88, Math.min(vh - 48, cy));
    return { left: `${cx}px`, top: `${cy}px` };
  }
  return { left: "50%", top: "50%" };
}

export function showBoardCenterToast(
  message: string,
  options?: BoardCenterToastOptions,
): boolean {
  if (!isWebDesktop() || !document?.body) return false;
  const doc = document;
  const body = doc.body;
  if (!body) return false;

  const rawVariant = options?.variant ?? "info";
  const variant: "info" | "success" | "warning" | "error" =
    rawVariant === "default" ? "info" : rawVariant;
  const theme = options?.theme ?? null;
  const durationMs =
    options?.durationMs ?? (variant === "error" ? 3200 : message.length > 28 ? 2600 : 2100);

  clearBoardToastTimers();

  const others = doc.querySelectorAll(`[${PTB_CENTER_TOAST_ATTR}="1"]`);
  for (let i = 0; i < others.length; i += 1) {
    const other = others[i];
    if (other && other.id !== QUICK_TOAST_ID) {
      other.remove();
    }
  }

  let el = doc.getElementById(QUICK_TOAST_ID);
  const wasCreated = !el;
  if (!el) {
    el = doc.createElement("div");
    el.id = QUICK_TOAST_ID;
    el.setAttribute(PTB_CENTER_TOAST_ATTR, "1");
    el.setAttribute("data-ts-ignore", "1");
    el.setAttribute("data-pfd-ignore", "1");
    el.setAttribute("data-pcn-ignore", "1");
    el.setAttribute("data-visible", "0");
    const iconSpan = doc.createElement("span");
    iconSpan.setAttribute("class", "ptb-toast-icon");
    iconSpan.setAttribute("aria-hidden", "true");
    const textSpan = doc.createElement("span");
    textSpan.setAttribute("class", "ptb-toast-text");
    el.appendChild(iconSpan);
    el.appendChild(textSpan);
    body.appendChild(el);
  }

  el.setAttribute("role", variant === "error" ? "alert" : "status");
  el.setAttribute("aria-live", variant === "error" ? "assertive" : "polite");
  el.setAttribute("data-variant", variant);

  const iconEl = el.querySelector?.(".ptb-toast-icon");
  const textEl = el.querySelector?.(".ptb-toast-text");
  if (iconEl) iconEl.innerHTML = PTB_TOAST_ICON_SVGS[variant];
  if (textEl) textEl.textContent = message;

  const s0Lum = parseBoardColorLum(theme?.colors.surface0);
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

  el.style.setProperty("--ptb-toast-bg", bg);
  el.style.setProperty("--ptb-toast-fg", fg);
  el.style.setProperty("--ptb-toast-border", border);
  el.style.setProperty("--ptb-toast-shadow", shadow);
  el.style.setProperty("--ptb-toast-accent", accent);

  const coords = resolveBoardCenterCoords(doc);
  el.style.setProperty("left", coords.left);
  el.style.setProperty("top", coords.top);

  const reveal = () => {
    doc.getElementById(QUICK_TOAST_ID)?.setAttribute("data-visible", "1");
  };

  if (wasCreated || el.getAttribute("data-visible") !== "1") {
    if (window?.requestAnimationFrame) {
      quickToastRaf1 = window.requestAnimationFrame(() => {
        quickToastRaf1 = null;
        if (window?.requestAnimationFrame) {
          quickToastRaf2 = window.requestAnimationFrame(() => {
            quickToastRaf2 = null;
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

  quickToastTimer = setTimeout(() => {
    quickToastTimer = null;
    const current = doc.getElementById(QUICK_TOAST_ID);
    if (!current) return;
    current.setAttribute("data-visible", "0");
    quickToastRemoveTimer = setTimeout(() => {
      quickToastRemoveTimer = null;
      const stale = doc.getElementById(QUICK_TOAST_ID);
      if (stale && stale.getAttribute("data-visible") === "0") {
        stale.remove();
      }
    }, 200);
  }, durationMs);
  return true;
}

export function disposeBoardCenterToast(): void {
  clearBoardToastTimers();
  document?.getElementById(QUICK_TOAST_ID)?.remove();
}

export function disposeAllTasksWebResources(): void {
  closeBoardContextMenu();
  escapeShieldOwners.clear();
  syncEscapePopoverShield();
  disposeBoardCenterToast();
  boardStyleRefCount = 0;
  if (isWebDesktop() && document) {
    document.getElementById(STYLE_ID)?.remove();
  }
}

export function showWebQuickToast(
  message: string,
  variant: "info" | "success" | "error" = "success",
): void {
  showBoardCenterToast(message, { variant, durationMs: 2200 });
}

export interface ContextMenuItem {
  readonly kind: "item" | "separator";
  readonly label?: string;
  readonly danger?: boolean;
  readonly onSelect?: () => void;
}

let activeMenuCleanup: (() => void) | null = null;

export function hasVisibleBoardOverlay(): boolean {
  return hasVisibleOverlay();
}

export function scrollBoardLaneIntoView(lane: string): void {
  if (!isWebDesktop() || !document) return;
  const safeLane = lane.replace(/[^a-z0-9_-]/gi, "");
  if (!safeLane) return;
  const el = document.querySelector(`[data-ptb-lane="${safeLane}"]`);
  try {
    el?.scrollIntoView?.({ behavior: "smooth", inline: "nearest", block: "nearest" });
  } catch {
    // Ignore unsupported scrollIntoView options.
  }
}

export function closeBoardContextMenu(): void {
  activeMenuCleanup?.();
  activeMenuCleanup = null;
  setBoardEscapeGuard("context-menu", false);
  if (isWebDesktop() && document) {
    document.getElementById(CONTEXT_MENU_ID)?.remove();
  }
}

export function openBoardContextMenu(
  clientX: number,
  clientY: number,
  items: readonly ContextMenuItem[],
): void {
  if (!isWebDesktop() || !document?.body || !window) return;
  closeBoardContextMenu();
  const doc = document;
  const body = doc.body;
  const win = window;
  if (!body) return;

  const menu = doc.createElement("div");
  menu.id = CONTEXT_MENU_ID;
  menu.setAttribute("data-ptb-root", "1");
  menu.setAttribute("data-ts-ignore", "1");
  menu.setAttribute("data-pfd-ignore", "1");

  for (const item of items) {
    if (item.kind === "separator") {
      const sep = doc.createElement("div");
      sep.setAttribute("class", "ptb-cm-sep");
      menu.appendChild(sep);
      continue;
    }
    const btn = doc.createElement("button");
    btn.setAttribute("type", "button");
    btn.setAttribute("class", item.danger ? "ptb-cm-item ptb-cm-danger" : "ptb-cm-item");
    btn.textContent = item.label ?? "";
    btn.addEventListener("click", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      closeBoardContextMenu();
      item.onSelect?.();
    });
    menu.appendChild(btn);
  }

  menu.style.visibility = "hidden";
  menu.style.left = `${Math.round(clientX)}px`;
  menu.style.top = `${Math.round(clientY)}px`;
  body.appendChild(menu);

  const rect = menu.getBoundingClientRect();
  const x = Math.max(8, Math.min(clientX, win.innerWidth - rect.width - 8));
  const y = Math.max(8, Math.min(clientY, win.innerHeight - rect.height - 8));
  menu.style.left = `${Math.round(x)}px`;
  menu.style.top = `${Math.round(y)}px`;
  menu.style.visibility = "visible";
  setBoardEscapeGuard("context-menu", true);

  const onOutside = (ev: WebEvent) => {
    const t = ev.target as Partial<WebElement> | null;
    if (t?.closest?.(`#${CONTEXT_MENU_ID}`)) return;
    closeBoardContextMenu();
  };
  const onDismiss = () => closeBoardContextMenu();
  // Only close the context menu when a Tasks Board scroll container itself scrolls,
  // ignoring unrelated scroll events from terminals or other panes.
  const onScroll = (ev: WebEvent) => {
    const t = ev.target as Partial<WebElement> | null;
    if (!t || typeof t !== "object") return;
    if (
      t.getAttribute?.("data-ptb-lane-scroll") === "1" ||
      t.getAttribute?.("data-ptb-board-scroll") === "1" ||
      t.closest?.('[data-ptb-lane-scroll="1"], [data-ptb-board-scroll="1"]')
    ) {
      closeBoardContextMenu();
    }
  };

  doc.addEventListener("mousedown", onOutside, true);
  win.addEventListener("resize", onDismiss, false);
  doc.addEventListener("scroll", onScroll, true);

  activeMenuCleanup = () => {
    doc.removeEventListener("mousedown", onOutside, true);
    win.removeEventListener("resize", onDismiss, false);
    doc.removeEventListener("scroll", onScroll, true);
  };
}

export function startHorizontalResizeDrag(
  startX: number,
  initialWidth: number,
  minWidth: number,
  maxWidth: number,
  onResize: (nextWidth: number) => void,
  onEnd: (finalWidth: number) => void,
): () => void {
  if (!isWebDesktop() || !window || !document?.body) return () => undefined;
  const win = window;
  const body = document.body;
  let lastEmittedWidth = initialWidth;
  let pendingWidth = initialWidth;
  let rafId: number | null = null;
  let finished = false;
  const prevUserSelect = body.style.userSelect;
  const prevCursor = body.style.cursor;
  body.style.userSelect = "none";
  body.style.cursor = "col-resize";

  const cancelScheduledFrame = () => {
    if (rafId !== null) {
      win.cancelAnimationFrame?.(rafId);
      rafId = null;
    }
  };

  const cleanup = () => {
    if (finished) return;
    finished = true;
    cancelScheduledFrame();
    body.style.userSelect = prevUserSelect;
    body.style.cursor = prevCursor;
    win.removeEventListener("mousemove", onMove, true);
    win.removeEventListener("mouseup", onUp, true);
    win.removeEventListener("blur", onUp, false);
  };

  const onMove = (ev: WebEvent) => {
    const cx = ev.clientX ?? startX;
    // Right sidebar: dragging left increases width, dragging right decreases width
    const delta = startX - cx;
    const clamped = Math.round(Math.max(minWidth, Math.min(maxWidth, initialWidth + delta)));
    pendingWidth = clamped;
    if (clamped === lastEmittedWidth) return;
    if (win.requestAnimationFrame) {
      if (rafId !== null) return;
      rafId = win.requestAnimationFrame(() => {
        rafId = null;
        if (finished) return;
        if (pendingWidth !== lastEmittedWidth) {
          lastEmittedWidth = pendingWidth;
          onResize(pendingWidth);
        }
      });
    } else {
      lastEmittedWidth = clamped;
      onResize(clamped);
    }
  };

  const onUp = () => {
    if (finished) return;
    const finalWidth = pendingWidth;
    cleanup();
    if (finalWidth !== lastEmittedWidth) {
      lastEmittedWidth = finalWidth;
      onResize(finalWidth);
    }
    onEnd(finalWidth);
  };

  win.addEventListener("mousemove", onMove, true);
  win.addEventListener("mouseup", onUp, true);
  win.addEventListener("blur", onUp, false);
  return cleanup;
}
