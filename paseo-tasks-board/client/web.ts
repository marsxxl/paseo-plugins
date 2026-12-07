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
  isContentEditable?: boolean;
  parentElement?: WebElement | null;
  shadowRoot?: { activeElement?: WebElement | null } | null;
  style: WebStyle;
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
  closest(selector: string): WebElement | null;
  getBoundingClientRect(): { left: number; top: number; width: number; height: number };
  appendChild(child: WebElement): WebElement;
  remove(): void;
  focus?(): void;
  select?(): void;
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
const MAX_VISIBILITY_ANCESTOR_HOPS = 6;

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
  "#paseo-cindy-ui-context-menu",
  "#pfd-context-menu",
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

function isTerminalFocused(ev: WebEvent): boolean {
  const inTerminal = (target: unknown): boolean => {
    if (!target || typeof target !== "object") return false;
    return Boolean(
      (target as Partial<WebElement>).closest?.('.xterm, [data-testid="terminal-surface"]'),
    );
  };
  return inTerminal(ev.target) || inTerminal(getDeepActiveElement());
}

export function ensureBoardStyles(): () => void {
  if (!isWebDesktop() || !document) return () => undefined;
  const doc = document;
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
  :root:not(.dark):not(.darkZinc):not(.darkMidnight):not(.darkClaude):not(.darkGhostty):not(.darkPureBlack):not(.pluginDark) #${CONTEXT_MENU_ID} {
    background-color: var(--ts-raised, var(--colors-surface1, #ffffff));
    box-shadow: 0 10px 26px rgba(0, 0, 0, 0.14), 0 1px 3px rgba(0, 0, 0, 0.06);
  }
  :root:not(.dark):not(.darkZinc):not(.darkMidnight):not(.darkClaude):not(.darkGhostty):not(.darkPureBlack):not(.pluginDark) #${CONTEXT_MENU_ID} .ptb-cm-item:hover {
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
#${QUICK_TOAST_ID} {
  position: fixed;
  right: 18px;
  bottom: 18px;
  z-index: 10001;
  max-width: 360px;
  padding: 9px 13px;
  border-radius: 10px;
  font-family: var(--paseo-ui-font, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif);
  font-size: 12.5px;
  font-weight: 600;
  line-height: 18px;
  background-color: var(--ts-control, var(--colors-surface2, #222328));
  color: var(--ts-fg, var(--colors-foreground, #f1f5f9));
  border: 1px solid var(--colors-border, rgba(128, 128, 128, 0.32));
  box-shadow: 0 10px 26px rgba(0, 0, 0, 0.34);
  pointer-events: none;
}
#${QUICK_TOAST_ID}[data-variant="success"] {
  border-color: var(--colors-status-success, #22c55e);
}
#${QUICK_TOAST_ID}[data-variant="error"] {
  border-color: var(--colors-status-danger, #dc2626);
}
`;
  return () => {
    closeBoardContextMenu();
    if (quickToastTimer) {
      clearTimeout(quickToastTimer);
      quickToastTimer = null;
    }
    doc.getElementById(STYLE_ID)?.remove();
    doc.getElementById(QUICK_TOAST_ID)?.remove();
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

interface ParsedShortcut {
  mod: boolean;
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  key: string;
}

function parseShortcut(raw: string): ParsedShortcut | null {
  const parts = raw
    .split("+")
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean);
  if (parts.length === 0) return null;
  let mod = false;
  let ctrl = false;
  let alt = false;
  let shift = false;
  let key = "";
  for (const part of parts) {
    if (part === "mod" || part === "cmd" || part === "meta" || part === "command") mod = true;
    else if (part === "ctrl" || part === "control") ctrl = true;
    else if (part === "alt" || part === "option" || part === "opt") alt = true;
    else if (part === "shift") shift = true;
    else key = part;
  }
  if (!key) return null;
  return { mod, ctrl, alt, shift, key };
}

function matchesShortcut(ev: WebEvent, sc: ParsedShortcut): boolean {
  const isMac = /mac/i.test(navigator?.platform ?? "");
  if (isMac) {
    if (sc.mod !== Boolean(ev.metaKey)) return false;
    if (sc.ctrl !== Boolean(ev.ctrlKey)) return false;
  } else {
    const expectedCtrl = sc.mod || sc.ctrl;
    if (expectedCtrl !== Boolean(ev.ctrlKey)) return false;
    if (ev.metaKey) return false;
  }
  if (sc.alt !== Boolean(ev.altKey)) return false;
  if (sc.shift !== Boolean(ev.shiftKey)) return false;
  const evKey = (ev.key ?? "").toLowerCase();
  if (evKey === sc.key) return true;
  if (ev.code && ev.code.toLowerCase() === `key${sc.key}`) return true;
  return false;
}

export function registerGlobalShortcut(
  getShortcut: () => string,
  onTrigger: () => void,
): () => void {
  if (!isWebDesktop() || !document) return () => undefined;
  const doc = document;
  let cachedRaw = "";
  let cachedParsed: ParsedShortcut | null = null;
  const onKeyDown = (ev: WebEvent) => {
    if (ev.defaultPrevented) return;
    // Fast O(1) bailout: shortcuts require at least one primary modifier.
    if (!ev.metaKey && !ev.ctrlKey && !ev.altKey) return;
    if (ev.isComposing || ev.keyCode === 229) return;
    const raw = getShortcut().trim();
    if (!raw) return;
    if (raw !== cachedRaw) {
      cachedRaw = raw;
      cachedParsed = parseShortcut(raw);
    }
    const parsed = cachedParsed;
    if (!parsed) return;
    // Require at least one primary modifier so bare characters can never hijack text entry.
    if (!parsed.mod && !parsed.ctrl && !parsed.alt) return;
    if (!matchesShortcut(ev, parsed)) return;
    // Never hijack Ctrl+/Alt+ chords when an xterm terminal has focus.
    if (!ev.metaKey && isTerminalFocused(ev)) return;
    ev.preventDefault();
    ev.stopPropagation();
    onTrigger();
  };
  doc.addEventListener("keydown", onKeyDown, true);
  return () => doc.removeEventListener("keydown", onKeyDown, true);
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
  onEscape(): void;
  onQuickPermission?: (choice: "once" | "session" | "deny") => boolean;
  onQuickDenyFocused?: () => boolean;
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

    // Always let Escape close our own board context menu first.
    if (key === "Escape" && doc.getElementById(CONTEXT_MENU_ID)) {
      closeBoardContextMenu();
      ev.preventDefault();
      ev.stopPropagation();
      return;
    }

    if (isTypingContext(ev)) return;
    if (hasVisibleOverlay()) return;

    if (key === "Escape") {
      handlers.onEscape();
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
    if (key === "d" || key === "D" || key === "Backspace") {
      if (handlers.onQuickDenyFocused?.()) {
        ev.preventDefault();
        ev.stopPropagation();
      }
      return;
    }

    if (key === "/") {
      ev.preventDefault();
      handlers.onFocusSearch();
    } else if (key === "j" || key === "J" || key === "ArrowDown") {
      ev.preventDefault();
      handlers.onMoveVertical(1);
    } else if (key === "k" || key === "K" || key === "ArrowUp") {
      ev.preventDefault();
      handlers.onMoveVertical(-1);
    } else if (key === "h" || key === "H" || key === "ArrowLeft") {
      ev.preventDefault();
      handlers.onMoveHorizontal(-1);
    } else if (key === "l" || key === "L" || key === "ArrowRight") {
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
    } else if (key === "i" || key === "I") {
      ev.preventDefault();
      handlers.onToggleDetails();
    } else if (key === "r" || key === "R") {
      ev.preventDefault();
      handlers.onToggleRead();
    }
  };
  doc.addEventListener("keydown", onKeyDown, false);
  return () => doc.removeEventListener("keydown", onKeyDown, false);
}

export function registerGlobalQuickApprove(
  onChoice: (choice: "once" | "session" | "deny") => boolean,
): () => void {
  if (!isWebDesktop() || !document) return () => undefined;
  const doc = document;
  const onKeyDown = (ev: WebEvent) => {
    if (ev.defaultPrevented) return;
    if (ev.metaKey || ev.ctrlKey || ev.altKey || ev.shiftKey) return;
    const key = ev.key ?? "";
    if (key !== "1" && key !== "2" && key !== "3") return;
    if (isTypingContext(ev)) return;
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

let quickToastTimer: ReturnType<typeof setTimeout> | null = null;

export function showWebQuickToast(
  message: string,
  variant: "info" | "success" | "error" = "success",
): void {
  if (!isWebDesktop() || !document?.body) return;
  const doc = document;
  const body = doc.body;
  if (!body) return;
  let el = doc.getElementById(QUICK_TOAST_ID);
  if (!el) {
    el = doc.createElement("div");
    el.id = QUICK_TOAST_ID;
    el.setAttribute("data-ts-ignore", "1");
    el.setAttribute("data-pfd-ignore", "1");
    body.appendChild(el);
  }
  el.setAttribute("data-variant", variant);
  el.textContent = message;
  if (quickToastTimer) clearTimeout(quickToastTimer);
  quickToastTimer = setTimeout(() => {
    doc.getElementById(QUICK_TOAST_ID)?.remove();
    quickToastTimer = null;
  }, 2200);
}

export interface ContextMenuItem {
  readonly kind: "item" | "separator";
  readonly label?: string;
  readonly danger?: boolean;
  readonly onSelect?: () => void;
}

let activeMenuCleanup: (() => void) | null = null;

export function closeBoardContextMenu(): void {
  activeMenuCleanup?.();
  activeMenuCleanup = null;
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
