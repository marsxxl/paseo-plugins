import { Platform } from "react-native";

// Minimal DOM interfaces kept strictly inside client/web.ts so tsconfig stays DOM-free.
interface WebStyleDecl {
  position: string;
  left: string;
  top: string;
  width: string;
  display: string;
  opacity: string;
  pointerEvents: string;
  backgroundColor: string;
  borderColor: string;
  color: string;
  setProperty(name: string, value: string, priority?: string): void;
  removeProperty(name: string): void;
}

interface WebRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

interface WebAttr {
  name: string;
}

type WebEventListenerOptions = boolean | { capture?: boolean; passive?: boolean };

interface WebNode {
  nodeType?: number;
  id?: string;
  parentElement?: WebElement | null;
  attributes?: ArrayLike<WebAttr>;
  closest?(selector: string): WebElement | null;
}

interface WebElement extends WebNode {
  id: string;
  tagName: string;
  textContent: string | null;
  innerHTML: string;
  isConnected?: boolean;
  scrollTop: number;
  scrollHeight: number;
  clientHeight: number;
  parentElement: WebElement | null;
  style: WebStyleDecl;
  disabled?: boolean;
  title?: string;
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
  contains?(other: WebNode | null): boolean;
  closest(selector: string): WebElement | null;
  querySelector(selector: string): WebElement | null;
  querySelectorAll(selector: string): ArrayLike<WebElement>;
  getBoundingClientRect(): WebRect;
  scrollTo?(options: { top: number; behavior?: "smooth" | "auto" }): void;
  scrollIntoView?(options?: { behavior?: "smooth" | "auto"; block?: "start" | "center" | "nearest" }): void;
  appendChild(child: WebElement): WebElement;
  remove(): void;
  addEventListener(
    type: string,
    listener: (event: WebEvent) => void,
    options?: WebEventListenerOptions,
  ): void;
  removeEventListener(
    type: string,
    listener: (event: WebEvent) => void,
    options?: WebEventListenerOptions,
  ): void;
}

interface WebEvent {
  target: unknown;
  preventDefault(): void;
  stopPropagation(): void;
}

interface WebComputedStyle {
  backgroundColor: string;
  color: string;
  display?: string;
  visibility?: string;
  opacity?: string;
}

interface WebDocument {
  body: WebElement | null;
  head: WebElement | null;
  createElement(tag: string): WebElement;
  getElementById(id: string): WebElement | null;
  querySelector(selector: string): WebElement | null;
  querySelectorAll(selector: string): ArrayLike<WebElement>;
  addEventListener(
    type: string,
    listener: (event: WebEvent) => void,
    options?: WebEventListenerOptions,
  ): void;
  removeEventListener(
    type: string,
    listener: (event: WebEvent) => void,
    options?: WebEventListenerOptions,
  ): void;
}

interface WebWindow {
  innerWidth: number;
  innerHeight: number;
  getComputedStyle?(el: WebElement): WebComputedStyle;
  requestAnimationFrame?(cb: () => void): number;
  cancelAnimationFrame?(id: number): void;
  addEventListener(
    type: string,
    listener: (event: WebEvent) => void,
    options?: WebEventListenerOptions,
  ): void;
  removeEventListener(
    type: string,
    listener: (event: WebEvent) => void,
    options?: WebEventListenerOptions,
  ): void;
}

interface WebMutationRecord {
  type: string;
  target: WebNode | null;
  addedNodes?: ArrayLike<WebNode>;
  removedNodes?: ArrayLike<WebNode>;
}

interface WebMutationObserver {
  observe(
    target: WebElement,
    options: { childList?: boolean; subtree?: boolean; attributes?: boolean },
  ): void;
  disconnect(): void;
}

declare const document: WebDocument | undefined;
declare const window: WebWindow | undefined;
declare const MutationObserver:
  | (new (callback: (records: readonly WebMutationRecord[]) => void) => WebMutationObserver)
  | undefined;

const WEB_BRIDGE_SINGLETON_KEY = Symbol.for("paseo.chat-navigator.web");
const STYLE_TAG_ID = "pcn-chat-navigator-styles";
const STICKY_BAR_ID = "pcn-sticky-prompt-bar";
const FALLBACK_TOAST_ID = "pcn-fallback-toast";
const CHAT_SCROLL_SELECTOR = '[data-testid="agent-chat-scroll"]';
const USER_MSG_SELECTOR = '[data-testid="user-message"]';
const DECK_SELECTOR = '[data-testid^="workspace-deck-entry-"]';
const MUTATION_THROTTLE_MS = 300;
const CAPTURE_PASSIVE_OPTS: WebEventListenerOptions = { capture: true, passive: true };
const PASSIVE_OPTS: WebEventListenerOptions = { passive: true };

const BLOCKING_OVERLAY_SELECTOR = [
  '[data-menu-surface="true"]',
  '[role="menu"]',
  '[role="listbox"]',
  '[role="dialog"]',
  '[aria-modal="true"]',
  '[data-ts-part="plugin-popover"]',
  '[data-ts-part="host-menu"]',
  '[data-ts-setting-menu]',
  '[data-ts-picker]',
  '[data-testid="command-center-panel"]',
  '[data-testid="combobox-desktop-container"]',
  '[data-testid="composer-autocomplete-popover"]',
  '[data-testid="context-window-details"]',
  '[data-testid="turn-metrics-details"]',
  "#pfd-context-menu",
  "#pfd-selection-toolbar",
  "#pfd-translate-popover",
  "#pfd-table-toolbar",
  "#pfd-image-lightbox",
  "#pms-floating-context-menu",
  "#ptb-context-menu",
  "#paseo-cindy-ui-context-menu",
  '[data-cindy-model-popover="1"]',
].join(", ");

const POINTER_EVAL_TRIGGER_SELECTOR = [
  "button",
  '[role="button"]',
  '[role="tab"]',
  "[aria-haspopup]",
  "[aria-expanded]",
  '[data-testid^="workspace-tab-"]',
  '[data-testid^="sidebar-workspace-row-"]',
  BLOCKING_OVERLAY_SELECTOR,
].join(", ");

type WebSingletonRegistry = Record<symbol, (() => void) | undefined>;

export interface StickyBarStrings {
  readonly backToPrompt: string;
  readonly prevTurn: string;
  readonly nextTurn: string;
  readonly openToc: string;
  readonly dismissTurn?: string;
}

export interface StickyBarThemeColors {
  readonly surface0?: string;
  readonly surface1: string;
  readonly border: string;
  readonly foreground: string;
  readonly foregroundMuted: string;
  readonly accent: string;
  readonly accentForeground: string;
}

export interface OutlineTurnMatchHint {
  readonly turnIndex: number;
  readonly matchKey: string;
  readonly timestamp?: string;
}

export interface OutlineSnapshotHint {
  readonly totalTurns: number;
  readonly hasOlder?: boolean;
  readonly turns: readonly OutlineTurnMatchHint[];
}

export interface WebBridgeConfig {
  readonly stickyPromptEnabled: boolean;
  readonly outlinePanelOpen?: boolean;
  readonly outlineSnapshot?: OutlineSnapshotHint;
  readonly strings: StickyBarStrings;
  readonly themeColors?: StickyBarThemeColors;
}

export interface WebBridgeCallbacks {
  readonly onOpenToc: (workspaceIdHint?: string) => void;
  readonly onVisibleTurnChange?: (turnIndex: number | null) => void;
}

export interface WebBridgeHandle {
  updateConfig(config: WebBridgeConfig): void;
  dispose(): void;
}

function getWebGlobals(): { doc: WebDocument; win: WebWindow } | null {
  if (Platform.OS !== "web") return null;
  if (typeof document === "undefined" || typeof window === "undefined") return null;
  if (!document || !window) return null;
  return { doc: document, win: window };
}

function getVisibleRect(el: WebElement, win: WebWindow, minSize = 40): WebRect | null {
  const rect = el.getBoundingClientRect();
  if (rect.width < minSize || rect.height < minSize) return null;
  if (
    rect.right <= 0 ||
    rect.bottom <= 0 ||
    rect.left >= win.innerWidth ||
    rect.top >= win.innerHeight
  ) {
    return null;
  }
  const style = win.getComputedStyle?.(el);
  if (style) {
    if (style.display === "none" || style.visibility === "hidden") return null;
    const op = Number.parseFloat(style.opacity ?? "1");
    if (!Number.isNaN(op) && op <= 0.02) return null;
  }
  return rect;
}

function findActiveChatScrollWithRect(
  doc: WebDocument,
  win: WebWindow,
): { element: WebElement; rect: WebRect } | null {
  // Prefer a visible agent-chat-scroll inside a visible deck entry, choosing the largest visible viewport
  const candidates = Array.from(doc.querySelectorAll(CHAT_SCROLL_SELECTOR));
  let best: WebElement | null = null;
  let bestRect: WebRect | null = null;
  let bestArea = 0;

  for (const el of candidates) {
    const rect = getVisibleRect(el, win, 40);
    if (!rect) continue;
    const deck = el.closest(DECK_SELECTOR);
    if (deck && !getVisibleRect(deck, win, 40)) continue;
    const area = rect.width * rect.height;
    if (area > bestArea) {
      bestArea = area;
      best = el;
      bestRect = rect;
    }
  }
  return best && bestRect ? { element: best, rect: bestRect } : null;
}

function findActiveChatScroll(doc: WebDocument, win: WebWindow): WebElement | null {
  return findActiveChatScrollWithRect(doc, win)?.element ?? null;
}

function normalizeMatchKey(text: string): string {
  return text.replace(/\s+/g, " ").trim().toLowerCase();
}

function hasBlockingOverlayOpen(doc: WebDocument, win: WebWindow): boolean {
  const overlays = Array.from(doc.querySelectorAll(BLOCKING_OVERLAY_SELECTOR));
  for (const el of overlays) {
    if (el.id === STICKY_BAR_ID) continue;
    if (getVisibleRect(el, win, 20)) {
      return true;
    }
  }
  return false;
}

function cleanUserPromptText(raw: string): string {
  return raw
    .replace(/\s+/g, " ")
    .trim()
    // Strip trailing message timestamp glued into textContent (e.g. "15:19", "03:45 PM", "今天 15:19", "Today 15:19", "Yesterday 3:45 PM")
    .replace(
      /\s*(?:\b(?:today|yesterday)\b(?:\s+at\b|,)?|今天|昨天)?\s*(?:上午|下午)?\s*\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AP]M)?$/i,
      "",
    )
    .trim();
}

const IGNORED_PLUGIN_NODE_IDS = new Set([
  FALLBACK_TOAST_ID,
  "pfd-copy-toast",
  "pfd-drop-badge",
  "ptb-quick-toast",
]);

const IGNORED_PLUGIN_ATTRS = new Set([
  "data-pcn-ignore",
  "data-pcn-flash",
  "data-pfd-ignore",
  "data-psi-turn-actions",
  "data-pms-glow",
  "data-cindy-breathing",
  "data-ts-rail",
  "data-ts-tip",
  "data-ts-default",
  "data-ts-desc",
  "data-ts-hint",
  "data-ts-ghost",
  "data-ts-loader-overlay",
]);

function hasIgnoredPluginAttr(node: WebNode): boolean {
  if (node.id && IGNORED_PLUGIN_NODE_IDS.has(node.id)) {
    return true;
  }
  const attrs = node.attributes;
  if (!attrs) return false;
  for (let i = 0; i < attrs.length; i += 1) {
    if (IGNORED_PLUGIN_ATTRS.has(attrs[i].name)) {
      return true;
    }
  }
  return false;
}

const IGNORED_MUTATION_REGION_SELECTOR = [
  `#${STICKY_BAR_ID}`,
  '[data-testid="composer-track-scroll"]',
  '[data-testid="turn-working-indicator"]',
  '[data-testid="message-input-root"]',
  '[data-testid="status-waiting-ring"]',
  '[data-testid="workspace-status-indicator-waiting"]',
  '[data-testid="agent-heartbeats"]',
  '[data-ts-win="left"]',
  "[data-pwp-spin]",
  '[data-cindy-breathing="1"]',
].join(", ");

function isIgnoredMutationNode(
  node: WebNode | null | undefined,
  bar: WebElement,
  body: WebElement | null,
): boolean {
  if (!node) return true;
  if (node === bar || bar.contains?.(node)) return true;
  if (node.id === STICKY_BAR_ID || node.id === STYLE_TAG_ID) return true;

  const el: WebNode | null = node.nodeType === 1 ? node : (node.parentElement ?? null);
  if (!el) return true;
  if (el === bar || bar.contains?.(el)) return true;
  if (el.id === STICKY_BAR_ID || el.id === STYLE_TAG_ID) return true;
  if (el.closest?.(IGNORED_MUTATION_REGION_SELECTOR)) return true;

  // Check node and non-body ancestors (stop before body so theme attrs on body don't mask real mutations)
  let cur: WebNode | null | undefined = el;
  let depth = 0;
  while (cur && cur !== body && depth < 6) {
    if (cur === bar || cur.id === STICKY_BAR_ID || cur.id === STYLE_TAG_ID) return true;
    if (hasIgnoredPluginAttr(cur)) return true;
    cur = cur.parentElement;
    depth += 1;
  }
  return false;
}

function isInsideTerminalSurface(node: WebNode | null | undefined): boolean {
  if (!node) return false;
  const el: WebNode | null = node.nodeType === 1 ? node : (node.parentElement ?? null);
  return Boolean(el?.closest?.('[data-testid="terminal-surface"]'));
}

function isInsideStreamingProse(node: WebNode | null | undefined): boolean {
  if (!node) return false;
  const el: WebNode | null = node.nodeType === 1 ? node : (node.parentElement ?? null);
  return Boolean(
    el?.closest?.('.enrm-text, [data-bcblock], [data-testid="assistant-message"], [data-testid="turn-working-indicator"]'),
  );
}

function hasRelevantMutation(
  records: readonly WebMutationRecord[],
  bar: WebElement,
  body: WebElement | null,
): boolean {
  for (let i = 0; i < records.length; i += 1) {
    const record = records[i];
    if (record.type !== "childList") continue;
    const target = record.target;
    if (!target || target === bar || bar.contains?.(target)) continue;
    if (target.id === STICKY_BAR_ID || target.id === STYLE_TAG_ID) continue;
    // Fast-skip live terminal output mutations before inspecting attributes or children.
    if (target !== body && isInsideTerminalSurface(target)) continue;
    if (target !== body && isIgnoredMutationNode(target, bar, body)) continue;
    // Streaming assistant prose / tool spinner ticks never change user-message positions or overlays.
    if (target !== body && isInsideStreamingProse(target)) continue;

    const added = record.addedNodes;
    if (added) {
      for (let j = 0; j < added.length; j += 1) {
        const node = added[j];
        if (
          node.nodeType === 1 &&
          !isInsideTerminalSurface(node) &&
          !isIgnoredMutationNode(node, bar, body) &&
          !isInsideStreamingProse(node)
        ) {
          return true;
        }
      }
    }

    const removed = record.removedNodes;
    if (removed) {
      for (let j = 0; j < removed.length; j += 1) {
        const node = removed[j];
        if (
          node.nodeType === 1 &&
          !isInsideTerminalSurface(node) &&
          !isIgnoredMutationNode(node, bar, body) &&
          !isInsideStreamingProse(node)
        ) {
          return true;
        }
      }
    }
  }
  return false;
}

function ensureStylesInjected(doc: WebDocument): void {
  if (doc.getElementById(STYLE_TAG_ID)) return;
  const host = doc.head ?? doc.body;
  if (!host) return;
  const styleEl = doc.createElement("style");
  styleEl.id = STYLE_TAG_ID;
  styleEl.textContent = `
@keyframes pcnHighlightPulse {
  0% { box-shadow: 0 0 0 2px var(--pcn-accent, #6366f1), 0 0 0 6px rgba(99, 102, 241, 0.24); border-radius: 12px; }
  70% { box-shadow: 0 0 0 2px var(--pcn-accent, #6366f1), 0 0 0 4px rgba(99, 102, 241, 0.14); border-radius: 12px; }
  100% { box-shadow: 0 0 0 0px transparent; border-radius: 12px; }
}
[data-pcn-flash="1"] {
  animation: pcnHighlightPulse 1.45s ease-out !important;
}
#${STICKY_BAR_ID} {
  position: fixed;
  z-index: 4;
  display: flex;
  align-items: center;
  gap: 8px;
  height: 30px;
  padding: 0 14px;
  border-radius: 0;
  border-top: none;
  border-left: none;
  border-right: none;
  border-bottom: 1px solid rgba(128, 128, 128, 0.18);
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.04);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  font-size: 12px;
  line-height: 1.3;
  transition: opacity 140ms ease, transform 140ms ease;
  box-sizing: border-box;
  user-select: none;
}
#${STICKY_BAR_ID}[data-visible="0"] {
  opacity: 0;
  pointer-events: none;
  transform: translateY(-4px);
}
#${STICKY_BAR_ID}[data-visible="1"] {
  opacity: 1;
  pointer-events: auto;
  transform: translateY(0);
}
#${STICKY_BAR_ID} .pcn-badge {
  flex-shrink: 0;
  font-weight: 700;
  font-size: 10px;
  padding: 1px 5px;
  border-radius: 4px;
  letter-spacing: 0.2px;
}
#${STICKY_BAR_ID} .pcn-prompt-btn {
  flex: 1;
  min-width: 0;
  background: transparent;
  border: none;
  padding: 0 2px;
  margin: 0;
  text-align: left;
  cursor: pointer;
  color: inherit;
  font: inherit;
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
#${STICKY_BAR_ID} .pcn-prompt-btn:hover {
  text-decoration: underline;
}
#${STICKY_BAR_ID} .pcn-actions {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}
#${STICKY_BAR_ID} .pcn-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 20px;
  padding: 0 6px;
  border-radius: 5px;
  border: 1px solid rgba(128, 128, 128, 0.22);
  background: rgba(128, 128, 128, 0.08);
  color: inherit;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  transition: background 120ms ease, opacity 120ms ease;
}
#${STICKY_BAR_ID} .pcn-btn:hover:not(:disabled) {
  background: rgba(128, 128, 128, 0.18);
}
#${STICKY_BAR_ID} .pcn-btn:disabled {
  opacity: 0.35;
  cursor: default;
}
#${STICKY_BAR_ID} .pcn-dismiss-btn {
  border-color: transparent;
  background: transparent;
  padding: 0 4px;
  font-size: 13px;
  opacity: 0.65;
}
#${STICKY_BAR_ID} .pcn-dismiss-btn:hover {
  opacity: 1;
  background: rgba(128, 128, 128, 0.15);
}
#${FALLBACK_TOAST_ID} {
  position: fixed;
  right: 20px;
  bottom: 20px;
  z-index: 2147483000;
  max-width: 360px;
  padding: 7px 12px;
  border-radius: 8px;
  border: 1px solid var(--colors-border, rgba(128, 128, 128, 0.35));
  background-color: var(--colors-surface2, #27272a);
  color: var(--colors-foreground, #ffffff);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  font-size: 12px;
  font-weight: 500;
  line-height: 1.4;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.25);
  pointer-events: none;
  opacity: 0;
  transform: translateY(4px);
  transition: opacity 140ms ease-out, transform 140ms ease-out;
}
#${FALLBACK_TOAST_ID}[data-visible="1"] {
  opacity: 1;
  transform: translateY(0);
}
#${FALLBACK_TOAST_ID}[data-variant="error"] {
  border-color: var(--colors-status-danger, #ef4444);
}
#${FALLBACK_TOAST_ID}[data-variant="warning"] {
  border-color: var(--colors-status-warning, #f59e0b);
}
#${FALLBACK_TOAST_ID}[data-variant="success"] {
  border-color: var(--colors-status-success, #10b981);
}
`;
  host.appendChild(styleEl);
}

let fallbackToastTimer: ReturnType<typeof setTimeout> | null = null;

function clearFallbackWebToast(doc?: WebDocument): void {
  if (fallbackToastTimer !== null) {
    clearTimeout(fallbackToastTimer);
    fallbackToastTimer = null;
  }
  doc?.getElementById(FALLBACK_TOAST_ID)?.remove();
}

export function showFallbackWebToast(
  message: string,
  variant: "default" | "info" | "success" | "warning" | "error" = "info",
): void {
  const globals = getWebGlobals();
  const body = globals?.doc.body;
  if (!globals || !body) return;
  const { doc } = globals;
  ensureStylesInjected(doc);
  let el = doc.getElementById(FALLBACK_TOAST_ID);
  if (!el) {
    el = doc.createElement("div");
    el.id = FALLBACK_TOAST_ID;
    el.setAttribute("data-pcn-ignore", "1");
    el.setAttribute("data-pfd-ignore", "1");
    el.setAttribute("data-ts-ignore", "1");
    body.appendChild(el);
  }
  el.textContent = message;
  el.setAttribute("data-variant", variant);
  el.setAttribute("data-visible", "1");
  if (fallbackToastTimer !== null) {
    clearTimeout(fallbackToastTimer);
  }
  fallbackToastTimer = setTimeout(() => {
    fallbackToastTimer = null;
    const current = getWebGlobals()?.doc.getElementById(FALLBACK_TOAST_ID);
    current?.setAttribute("data-visible", "0");
  }, 2400);
}

const flashTimers = new Map<WebElement, ReturnType<typeof setTimeout>>();

function clearAllFlashTimers(): void {
  for (const [el, timer] of flashTimers.entries()) {
    clearTimeout(timer);
    el.removeAttribute("data-pcn-flash");
    el.style.removeProperty("--pcn-accent");
  }
  flashTimers.clear();
}

function flashElement(doc: WebDocument, el: WebElement, accentColor?: string): void {
  ensureStylesInjected(doc);
  const prev = flashTimers.get(el);
  if (prev) {
    clearTimeout(prev);
    flashTimers.delete(el);
  }
  if (accentColor) {
    el.style.setProperty("--pcn-accent", accentColor);
  } else {
    el.style.removeProperty("--pcn-accent");
  }
  el.removeAttribute("data-pcn-flash");
  // Force style reflow by reading bounding rect
  void el.getBoundingClientRect();
  el.setAttribute("data-pcn-flash", "1");

  const timer = setTimeout(() => {
    el.removeAttribute("data-pcn-flash");
    el.style.removeProperty("--pcn-accent");
    flashTimers.delete(el);
  }, 1550);
  flashTimers.set(el, timer);
}

function scrollMessageIntoView(
  doc: WebDocument,
  chatScroll: WebElement,
  msgEl: WebElement,
  accentColor?: string,
): void {
  const containerRect = chatScroll.getBoundingClientRect();
  const msgRect = msgEl.getBoundingClientRect();
  const desiredTopOffset = 38;
  const targetTop = Math.max(
    0,
    chatScroll.scrollTop + (msgRect.top - containerRect.top) - desiredTopOffset,
  );
  if (typeof chatScroll.scrollTo === "function") {
    chatScroll.scrollTo({ top: targetTop, behavior: "smooth" });
  } else if (typeof msgEl.scrollIntoView === "function") {
    msgEl.scrollIntoView({ behavior: "smooth", block: "start" });
  } else {
    chatScroll.scrollTop = targetTop;
  }
  flashElement(doc, msgEl, accentColor);
}

function doesPromptMatchElement(needle: string, elText: string): boolean {
  if (!needle || !elText) return false;
  if (needle.length < 3) {
    return elText === needle;
  }
  if (elText.includes(needle)) return true;
  const prefixSample = elText.slice(0, 48);
  const boundaryChar = needle[prefixSample.length];
  const exactPrefixWithBoundary =
    prefixSample.length >= 16 &&
    needle.startsWith(prefixSample) &&
    (boundaryChar === undefined || /[\s.,!?;:()[\]{}"'，。！？；：]/.test(boundaryChar));
  return (
    (elText.length >= 24 &&
      elText.length >= needle.length * 0.6 &&
      needle.includes(prefixSample)) ||
    exactPrefixWithBoundary
  );
}

function extractDomClockMinutes(rawText: string): number | null {
  const trimmed = rawText.replace(/\s+/g, " ").trim();
  const match = trimmed.match(/(上午|下午)?\s*(\d{1,2}):(\d{2})(?::\d{2})?(?:\s*([AP]M))?$/i);
  if (!match) return null;
  const cnPeriod = match[1];
  let hour = Number.parseInt(match[2], 10);
  const minute = Number.parseInt(match[3], 10);
  const enPeriod = match[4]?.toUpperCase();
  if (!Number.isFinite(hour) || !Number.isFinite(minute) || minute < 0 || minute > 59) {
    return null;
  }
  if (enPeriod === "AM" || cnPeriod === "上午") {
    if (hour === 12) hour = 0;
  } else if (enPeriod === "PM" || cnPeriod === "下午") {
    if (hour < 12) hour += 12;
  }
  if (hour < 0 || hour > 23) return null;
  return hour * 60 + minute;
}

function parseIsoClockMinutes(iso?: string): number | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  const d = new Date(ms);
  return d.getHours() * 60 + d.getMinutes();
}

function matchMountedMessageToOutlineTurn(
  rawDomText: string,
  mountedIdx: number,
  mountedCount: number,
  outline: OutlineSnapshotHint,
): number | null {
  const elText = normalizeMatchKey(cleanUserPromptText(rawDomText));
  const expectedTurn = outline.totalTurns - (mountedCount - 1 - mountedIdx);
  if (elText) {
    let bestTurn: number | null = null;
    let bestDist = Number.POSITIVE_INFINITY;
    for (let i = 0; i < outline.turns.length; i += 1) {
      const hint = outline.turns[i];
      if (!hint.matchKey) continue;
      if (doesPromptMatchElement(hint.matchKey, elText)) {
        const dist = Math.abs(hint.turnIndex - expectedTurn);
        if (dist < bestDist) {
          bestDist = dist;
          bestTurn = hint.turnIndex;
        }
      }
    }
    if (bestTurn !== null) return bestTurn;
  }

  // Unique local clock match fallback for blank / attachment-only turns.
  const domClock = extractDomClockMinutes(rawDomText);
  if (domClock !== null && elText.length < 3) {
    let matchedTurn: number | null = null;
    let matchCount = 0;
    for (let i = 0; i < outline.turns.length; i += 1) {
      const hint = outline.turns[i];
      if (parseIsoClockMinutes(hint.timestamp) === domClock) {
        matchedTurn = hint.turnIndex;
        matchCount += 1;
        if (matchCount > 1) return null;
      }
    }
    if (matchCount === 1) return matchedTurn;
  }

  return null;
}

export function scrollToTurnInChat(options: {
  turnIndex: number;
  totalTurns: number;
  hasOlder?: boolean;
  promptText?: string;
  turnTimestamp?: string;
  accentColor?: string;
}): "scrolled" | "not_found" | "unsupported" {
  const globals = getWebGlobals();
  if (!globals) return "unsupported";
  const { doc, win } = globals;

  const chatScroll = findActiveChatScroll(doc, win);
  if (!chatScroll) return "not_found";

  const userMessages = Array.from(chatScroll.querySelectorAll(USER_MSG_SELECTOR));
  if (userMessages.length === 0) return "not_found";

  let targetEl: WebElement | null = null;
  const needle = options.promptText ? normalizeMatchKey(options.promptText).slice(0, 72) : "";
  const expectedIdx =
    options.totalTurns > 0
      ? userMessages.length - 1 - (options.totalTurns - options.turnIndex)
      : options.turnIndex - 1;

  // 1. Best match: match prompt text snippet against mounted DOM user-message elements
  if (needle.length >= 1) {
    // If multiple turns share text, pick the one closest to the expected offset from tail
    let bestDist = Number.POSITIVE_INFINITY;
    for (let i = 0; i < userMessages.length; i += 1) {
      const elText = normalizeMatchKey(cleanUserPromptText(userMessages[i].textContent ?? ""));
      if (!elText) continue;
      if (doesPromptMatchElement(needle, elText)) {
        const dist = Math.abs(i - expectedIdx);
        if (dist < bestDist) {
          bestDist = dist;
          targetEl = userMessages[i];
        }
      }
    }
  }

  // 2. Fallback: unique clock match for empty / very short (e.g. attachment-only) turns
  if (!targetEl && needle.length < 3 && options.turnTimestamp) {
    const targetClock = parseIsoClockMinutes(options.turnTimestamp);
    if (targetClock !== null) {
      let uniqueMatch: WebElement | null = null;
      let matchCount = 0;
      for (let i = 0; i < userMessages.length; i += 1) {
        if (extractDomClockMinutes(userMessages[i].textContent ?? "") === targetClock) {
          uniqueMatch = userMessages[i];
          matchCount += 1;
          if (matchCount > 1) break;
        }
      }
      if (matchCount === 1 && uniqueMatch) {
        targetEl = uniqueMatch;
      }
    }
  }

  // 3. Exact 1:1 index fallback ONLY when all turns are confirmed mounted (not virtualized / unknown).
  // Never blindly jump to an unrelated mounted DOM node when mountedCount !== totalTurns or totalTurns <= 0.
  if (
    !targetEl &&
    options.totalTurns > 0 &&
    !options.hasOlder &&
    userMessages.length === options.totalTurns
  ) {
    const directIdx = options.turnIndex - 1;
    if (directIdx >= 0 && directIdx < userMessages.length) {
      targetEl = userMessages[directIdx];
    }
  }

  if (!targetEl) return "not_found";
  scrollMessageIntoView(doc, chatScroll, targetEl, options.accentColor);
  return "scrolled";
}

export function scrollChatToBoundary(
  boundary: "top" | "bottom",
): "scrolled" | "not_found" | "unsupported" {
  const globals = getWebGlobals();
  if (!globals) return "unsupported";
  const { doc, win } = globals;
  const chatScroll = findActiveChatScroll(doc, win);
  if (!chatScroll) return "not_found";

  const targetTop = boundary === "top" ? 0 : Math.max(0, chatScroll.scrollHeight);
  if (typeof chatScroll.scrollTo === "function") {
    chatScroll.scrollTo({ top: targetTop, behavior: "smooth" });
  } else {
    chatScroll.scrollTop = targetTop;
  }
  return "scrolled";
}

function parseRgbLuminance(colorStr: string | undefined): number | null {
  if (!colorStr) return null;
  const rgb = colorStr.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (rgb) {
    const r = Number(rgb[1]) / 255;
    const g = Number(rgb[2]) / 255;
    const b = Number(rgb[3]) / 255;
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  const hex = colorStr.trim().match(/^#([0-9a-f]{6})$/i);
  if (hex) {
    const val = Number.parseInt(hex[1], 16);
    const r = ((val >> 16) & 255) / 255;
    const g = ((val >> 8) & 255) / 255;
    const b = (val & 255) / 255;
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  return null;
}

export function installChatNavigatorWebBridge(
  callbacks: WebBridgeCallbacks,
  initialConfig: WebBridgeConfig,
): WebBridgeHandle {
  const globals = getWebGlobals();
  if (!globals) {
    return {
      updateConfig() {},
      dispose() {},
    };
  }

  const singletonRegistry = globalThis as unknown as WebSingletonRegistry;
  const prevDispose = singletonRegistry[WEB_BRIDGE_SINGLETON_KEY];
  if (typeof prevDispose === "function") {
    try {
      prevDispose();
    } catch {
      // Ignore cleanup failures from an earlier hot-reloaded instance.
    }
  }

  const { doc, win } = globals;

  let config: WebBridgeConfig = initialConfig;
  let disposed = false;
  let initialized = false;
  let initRafId: number | null = null;
  let initTimer: ReturnType<typeof setTimeout> | null = null;
  let listenersAttached = false;
  let observer: WebMutationObserver | null = null;
  let rafId: number | null = null;
  let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
  let mutationTimer: ReturnType<typeof setTimeout> | null = null;
  let pointerDownTimer: ReturnType<typeof setTimeout> | null = null;
  let lastReportedTurn: number | null = null;

  let activeChatScroll: WebElement | null = null;
  let currentDomMessages: WebElement[] = [];
  let currentStickyIdx = -1;
  let dismissedTurnKey: string | null = null;

  // Strict dirty-check cache so unchanged state never mutates the DOM
  let lastVisible = false;
  let lastRectKey = "";
  let lastBadge = "";
  let lastPrompt = "";
  let lastTocLabel = "";
  let lastThemeKey = "";
  let lastDismissLabel = "";
  let lastBackToPromptLabel = "";
  let lastPrevLabel = "";
  let lastNextLabel = "";
  let lastPrevDisabled: boolean | null = null;
  let lastNextDisabled: boolean | null = null;

  // Build reusable flush sticky sub-header strip
  const existing = doc.getElementById(STICKY_BAR_ID);
  if (existing) existing.remove();

  const bar = doc.createElement("div");
  bar.id = STICKY_BAR_ID;
  bar.setAttribute("data-visible", "0");
  bar.setAttribute("data-ts-ignore", "1");
  bar.setAttribute("data-pfd-ignore", "1");

  const badgeEl = doc.createElement("span");
  badgeEl.setAttribute("class", "pcn-badge");

  const promptBtn = doc.createElement("button");
  promptBtn.setAttribute("type", "button");
  promptBtn.setAttribute("class", "pcn-prompt-btn");

  const actionsEl = doc.createElement("div");
  actionsEl.setAttribute("class", "pcn-actions");

  const prevBtn = doc.createElement("button");
  prevBtn.setAttribute("type", "button");
  prevBtn.setAttribute("class", "pcn-btn");
  prevBtn.textContent = "↑";

  const nextBtn = doc.createElement("button");
  nextBtn.setAttribute("type", "button");
  nextBtn.setAttribute("class", "pcn-btn");
  nextBtn.textContent = "↓";

  const tocBtn = doc.createElement("button");
  tocBtn.setAttribute("type", "button");
  tocBtn.setAttribute("class", "pcn-btn");

  const dismissBtn = doc.createElement("button");
  dismissBtn.setAttribute("type", "button");
  dismissBtn.setAttribute("class", "pcn-btn pcn-dismiss-btn");
  dismissBtn.textContent = "×";

  actionsEl.appendChild(prevBtn);
  actionsEl.appendChild(nextBtn);
  actionsEl.appendChild(tocBtn);
  actionsEl.appendChild(dismissBtn);
  bar.appendChild(badgeEl);
  bar.appendChild(promptBtn);
  bar.appendChild(actionsEl);

  const isBridgeActive = (): boolean =>
    config.stickyPromptEnabled || Boolean(config.outlinePanelOpen);

  const ensureBarMounted = () => {
    if (!doc.body) return;
    if (!bar.isConnected) {
      doc.body.appendChild(bar);
    }
  };

  const applyThemeAndStrings = (chatScroll: WebElement | null) => {
    if (config.strings.backToPrompt !== lastBackToPromptLabel) {
      lastBackToPromptLabel = config.strings.backToPrompt;
      promptBtn.title = config.strings.backToPrompt;
    }
    if (config.strings.prevTurn !== lastPrevLabel) {
      lastPrevLabel = config.strings.prevTurn;
      prevBtn.title = config.strings.prevTurn;
    }
    if (config.strings.nextTurn !== lastNextLabel) {
      lastNextLabel = config.strings.nextTurn;
      nextBtn.title = config.strings.nextTurn;
    }
    if (config.strings.openToc !== lastTocLabel) {
      lastTocLabel = config.strings.openToc;
      tocBtn.textContent = config.strings.openToc;
      tocBtn.title = config.strings.openToc;
    }
    const dismissLabel = config.strings.dismissTurn ?? "Hide";
    if (dismissLabel !== lastDismissLabel) {
      lastDismissLabel = dismissLabel;
      dismissBtn.title = dismissLabel;
    }

    const theme = config.themeColors;
    if (theme) {
      const baseSurface = theme.surface0 ?? theme.surface1;
      const themeKey = `theme:${baseSurface}|${theme.border}|${theme.foreground}|${theme.accent}`;
      if (themeKey !== lastThemeKey) {
        lastThemeKey = themeKey;
        bar.style.backgroundColor = `color-mix(in srgb, ${baseSurface} 96%, transparent)`;
        bar.style.borderColor = theme.border;
        bar.style.color = theme.foreground;
        badgeEl.style.backgroundColor = `color-mix(in srgb, ${theme.accent} 14%, transparent)`;
        badgeEl.style.color = theme.accent;
      }
      return;
    }

    // Fallback: inspect computed background luminance from Paseo's DOM
    const sampleStyle =
      (chatScroll ? win.getComputedStyle?.(chatScroll) : undefined) ??
      (doc.body ? win.getComputedStyle?.(doc.body) : undefined);
    const lum = parseRgbLuminance(sampleStyle?.backgroundColor);
    const isDark = lum !== null ? lum < 0.45 : true;
    const fallbackThemeKey = isDark ? "fallback:dark" : "fallback:light";
    if (fallbackThemeKey !== lastThemeKey) {
      lastThemeKey = fallbackThemeKey;
      bar.style.backgroundColor = isDark ? "rgba(24, 24, 28, 0.95)" : "rgba(250, 250, 252, 0.96)";
      bar.style.borderColor = isDark ? "rgba(255, 255, 255, 0.12)" : "rgba(15, 23, 42, 0.10)";
      bar.style.color = isDark ? "#f4f4f5" : "#0f172a";
      badgeEl.style.backgroundColor = isDark
        ? "rgba(99, 102, 241, 0.22)"
        : "rgba(79, 70, 229, 0.10)";
      badgeEl.style.color = isDark ? "#a5b4fc" : "#4338ca";
    }
  };

  const hideBar = () => {
    currentStickyIdx = -1;
    if (!lastVisible) return;
    lastVisible = false;
    bar.setAttribute("data-visible", "0");
  };

  const clearPendingTimers = () => {
    if (rafId !== null && typeof win.cancelAnimationFrame === "function") {
      win.cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (fallbackTimer !== null) {
      clearTimeout(fallbackTimer);
      fallbackTimer = null;
    }
    if (mutationTimer !== null) {
      clearTimeout(mutationTimer);
      mutationTimer = null;
    }
    if (pointerDownTimer !== null) {
      clearTimeout(pointerDownTimer);
      pointerDownTimer = null;
    }
  };

  const evaluateStickyBar = () => {
    if (disposed || !isBridgeActive()) {
      hideBar();
      return;
    }

    const found = findActiveChatScrollWithRect(doc, win);
    if (!found) {
      activeChatScroll = null;
      currentDomMessages = [];
      hideBar();
      if (lastReportedTurn !== null) {
        lastReportedTurn = null;
        callbacks.onVisibleTurnChange?.(null);
      }
      return;
    }

    const { element: chatScroll, rect: containerRect } = found;
    activeChatScroll = chatScroll;

    const userMessages = Array.from(chatScroll.querySelectorAll(USER_MSG_SELECTOR));
    currentDomMessages = userMessages;

    if (userMessages.length === 0) {
      hideBar();
      if (lastReportedTurn !== null) {
        lastReportedTurn = null;
        callbacks.onVisibleTurnChange?.(null);
      }
      return;
    }

    // Cache bounding rects measured during this evaluation pass to avoid duplicate reflows
    const measuredRects = new Map<number, WebRect>();
    const getMsgRect = (idx: number): WebRect => {
      const cached = measuredRects.get(idx);
      if (cached) return cached;
      const rect = userMessages[idx].getBoundingClientRect();
      measuredRects.set(idx, rect);
      return rect;
    };

    // O(log N) binary search for the last message whose top is <= containerRect.top + 80
    const visibleThreshold = containerRect.top + 80;
    let lo = 0;
    let hi = userMessages.length - 1;
    let activeVisibleIdx = 0;
    while (lo <= hi) {
      const mid = (lo + hi) >>> 1;
      if (getMsgRect(mid).top <= visibleThreshold) {
        activeVisibleIdx = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }

    const outline = config.outlineSnapshot;
    const isVirtualizedOrPartial = Boolean(
      outline &&
        outline.totalTurns > 0 &&
        (userMessages.length !== outline.totalTurns || outline.hasOlder),
    );
    const activeTurnNumber: number | null =
      isVirtualizedOrPartial && outline
        ? matchMountedMessageToOutlineTurn(
            userMessages[activeVisibleIdx].textContent ?? "",
            activeVisibleIdx,
            userMessages.length,
            outline,
          )
        : activeVisibleIdx + 1;
    if (activeTurnNumber !== lastReportedTurn) {
      lastReportedTurn = activeTurnNumber;
      callbacks.onVisibleTurnChange?.(activeTurnNumber);
    }

    if (!config.stickyPromptEnabled || containerRect.width < 280) {
      hideBar();
      return;
    }

    // O(log N) binary search within [0, activeVisibleIdx] for the last prompt scrolled past the top
    const passedThreshold = containerRect.top + 6;
    let pLo = 0;
    let pHi = activeVisibleIdx;
    let lastPassedIdx = -1;
    while (pLo <= pHi) {
      const mid = (pLo + pHi) >>> 1;
      if (getMsgRect(mid).bottom < passedThreshold) {
        lastPassedIdx = mid;
        pLo = mid + 1;
      } else {
        pHi = mid - 1;
      }
    }

    if (lastPassedIdx < 0) {
      hideBar();
      return;
    }

    // Only show sticky strip when scrolled deeply past that prompt (avoid cluttering short turns)
    const passedRect = getMsgRect(lastPassedIdx);
    const scrolledPastPx = containerRect.top - passedRect.bottom;
    if (scrolledPastPx < 160) {
      hideBar();
      return;
    }

    // Also hide if the very next prompt is already approaching the top of the viewport
    if (lastPassedIdx + 1 < userMessages.length) {
      const nextRect = getMsgRect(lastPassedIdx + 1);
      if (nextRect.top < containerRect.top + 72) {
        hideBar();
        return;
      }
    }

    if (hasBlockingOverlayOpen(doc, win)) {
      hideBar();
      return;
    }

    const rawPrompt = cleanUserPromptText(userMessages[lastPassedIdx].textContent ?? "");
    const turnKey = `${lastPassedIdx}:${rawPrompt.slice(0, 32)}`;
    if (dismissedTurnKey && dismissedTurnKey === turnKey) {
      hideBar();
      return;
    }
    if (dismissedTurnKey && dismissedTurnKey !== turnKey) {
      dismissedTurnKey = null;
    }

    ensureBarMounted();
    applyThemeAndStrings(chatScroll);
    currentStickyIdx = lastPassedIdx;

    const matchedStickyTurn =
      isVirtualizedOrPartial && outline
        ? matchMountedMessageToOutlineTurn(
            userMessages[lastPassedIdx].textContent ?? "",
            lastPassedIdx,
            userMessages.length,
            outline,
          )
        : null;
    const nextBadge =
      matchedStickyTurn !== null && outline
        ? `#${matchedStickyTurn}/${outline.totalTurns}`
        : `#${lastPassedIdx + 1}/${userMessages.length}`;
    if (nextBadge !== lastBadge) {
      lastBadge = nextBadge;
      badgeEl.textContent = nextBadge;
    }

    const displayPrompt =
      rawPrompt.length > 90 ? `${rawPrompt.slice(0, 89)}…` : rawPrompt || "...";
    if (displayPrompt !== lastPrompt) {
      lastPrompt = displayPrompt;
      promptBtn.textContent = displayPrompt;
    }

    const nextPrevDisabled = lastPassedIdx <= 0;
    if (nextPrevDisabled !== lastPrevDisabled) {
      lastPrevDisabled = nextPrevDisabled;
      prevBtn.disabled = nextPrevDisabled;
    }

    const nextNextDisabled = lastPassedIdx >= userMessages.length - 1;
    if (nextNextDisabled !== lastNextDisabled) {
      lastNextDisabled = nextNextDisabled;
      nextBtn.disabled = nextNextDisabled;
    }

    // Dock flush to the top edge of the chat scroll container so text never pokes above the bar
    const leftPx = Math.round(containerRect.left);
    const topPx = Math.round(containerRect.top);
    const widthPx = Math.round(containerRect.width);
    const rectKey = `${leftPx}|${topPx}|${widthPx}`;
    if (rectKey !== lastRectKey) {
      lastRectKey = rectKey;
      bar.style.left = `${leftPx}px`;
      bar.style.top = `${topPx}px`;
      bar.style.width = `${widthPx}px`;
    }

    if (!lastVisible) {
      lastVisible = true;
      bar.setAttribute("data-visible", "1");
    }
  };

  const scheduleEvaluate = () => {
    if (disposed || !isBridgeActive()) return;
    if (typeof win.requestAnimationFrame === "function") {
      if (rafId !== null) return;
      rafId = win.requestAnimationFrame(() => {
        rafId = null;
        evaluateStickyBar();
      });
    } else {
      if (fallbackTimer !== null) return;
      fallbackTimer = setTimeout(() => {
        fallbackTimer = null;
        evaluateStickyBar();
      }, 32);
    }
  };

  const scheduleMutationEvaluate = () => {
    if (disposed || !isBridgeActive()) return;
    if (mutationTimer !== null || rafId !== null) return;
    mutationTimer = setTimeout(() => {
      mutationTimer = null;
      scheduleEvaluate();
    }, MUTATION_THROTTLE_MS);
  };

  const jumpToStickyIndex = (idx: number) => {
    if (!activeChatScroll || activeChatScroll.isConnected === false) return;
    if (idx < 0 || idx >= currentDomMessages.length) return;
    const target = currentDomMessages[idx];
    if (!target || target.isConnected === false) return;
    scrollMessageIntoView(doc, activeChatScroll, target, config.themeColors?.accent);
  };

  promptBtn.addEventListener("click", (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    jumpToStickyIndex(currentStickyIdx);
  });

  prevBtn.addEventListener("click", (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    jumpToStickyIndex(currentStickyIdx - 1);
  });

  nextBtn.addEventListener("click", (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    jumpToStickyIndex(currentStickyIdx + 1);
  });

  tocBtn.addEventListener("click", (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    const scrollEl =
      activeChatScroll && activeChatScroll.isConnected
        ? activeChatScroll
        : findActiveChatScroll(doc, win);
    const deckId = scrollEl
      ?.closest(DECK_SELECTOR)
      ?.getAttribute("data-testid")
      ?.replace(/^workspace-deck-entry-/, "");
    callbacks.onOpenToc(deckId || undefined);
  });

  dismissBtn.addEventListener("click", (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    if (currentStickyIdx >= 0 && currentStickyIdx < currentDomMessages.length) {
      const text = cleanUserPromptText(currentDomMessages[currentStickyIdx].textContent ?? "");
      dismissedTurnKey = `${currentStickyIdx}:${text.slice(0, 32)}`;
    }
    hideBar();
  });

  const onScrollOrResize = (ev?: WebEvent) => {
    // Ignore scroll events from unrelated containers (sidebar, terminal, file tree, outline panel).
    const rawTarget = (ev as unknown as { target?: WebNode | null } | undefined)?.target;
    if (rawTarget && rawTarget !== doc && rawTarget !== doc.body) {
      const targetEl = rawTarget.nodeType === 1 ? (rawTarget as unknown as WebElement) : null;
      if (
        targetEl &&
        targetEl !== activeChatScroll &&
        targetEl.getAttribute?.("data-testid") !== "agent-chat-scroll" &&
        !targetEl.closest?.(CHAT_SCROLL_SELECTOR)
      ) {
        return;
      }
    }
    scheduleEvaluate();
  };
  const onResize = () => scheduleEvaluate();
  const onPointerDown = (ev?: WebEvent) => {
    // Overlay collision checks are only needed when the sticky bar itself is enabled,
    // and only when the sticky bar is currently visible or the click targets a tab/dialog/overlay trigger.
    if (!config.stickyPromptEnabled) return;
    const rawTarget = (ev as unknown as { target?: WebNode | null } | undefined)?.target;
    const targetEl =
      rawTarget && rawTarget.nodeType === 1
        ? (rawTarget as unknown as WebElement)
        : (rawTarget?.parentElement ?? null);
    if (targetEl && (targetEl === bar || bar.contains?.(targetEl))) {
      return;
    }
    if (!lastVisible && !targetEl?.closest?.(POINTER_EVAL_TRIGGER_SELECTOR)) {
      return;
    }
    if (pointerDownTimer !== null) {
      clearTimeout(pointerDownTimer);
    }
    pointerDownTimer = setTimeout(() => {
      pointerDownTimer = null;
      if (config.stickyPromptEnabled) scheduleEvaluate();
    }, 45);
  };

  const attachListeners = () => {
    if (disposed || listenersAttached) return;
    listenersAttached = true;
    doc.addEventListener("scroll", onScrollOrResize, CAPTURE_PASSIVE_OPTS);
    doc.addEventListener("pointerdown", onPointerDown, CAPTURE_PASSIVE_OPTS);
    win.addEventListener("resize", onResize, PASSIVE_OPTS);

    if (typeof MutationObserver === "function" && doc.body) {
      observer = new MutationObserver((records) => {
        if (disposed || !isBridgeActive()) return;
        if (!hasRelevantMutation(records, bar, doc.body)) return;
        scheduleMutationEvaluate();
      });
      observer.observe(doc.body, { childList: true, subtree: true });
    }
  };

  const detachListeners = () => {
    clearPendingTimers();
    if (observer) {
      observer.disconnect();
      observer = null;
    }
    if (listenersAttached) {
      listenersAttached = false;
      doc.removeEventListener("scroll", onScrollOrResize, true);
      doc.removeEventListener("pointerdown", onPointerDown, true);
      win.removeEventListener("resize", onResize, false);
    }
  };

  const syncActivation = () => {
    if (disposed) return;
    if (isBridgeActive()) {
      attachListeners();
      scheduleEvaluate();
    } else {
      detachListeners();
      hideBar();
      activeChatScroll = null;
      currentDomMessages = [];
      if (lastReportedTurn !== null) {
        lastReportedTurn = null;
        callbacks.onVisibleTurnChange?.(null);
      }
    }
  };

  const clearInitDeferred = () => {
    if (initRafId !== null && typeof win.cancelAnimationFrame === "function") {
      win.cancelAnimationFrame(initRafId);
      initRafId = null;
    }
    if (initTimer !== null) {
      clearTimeout(initTimer);
      initTimer = null;
    }
  };

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    clearInitDeferred();
    detachListeners();
    clearAllFlashTimers();
    clearFallbackWebToast(doc);
    activeChatScroll = null;
    currentDomMessages = [];
    currentStickyIdx = -1;
    lastVisible = false;
    bar.remove();
    const styleEl = doc.getElementById(STYLE_TAG_ID);
    if (styleEl) styleEl.remove();
    if (singletonRegistry[WEB_BRIDGE_SINGLETON_KEY] === dispose) {
      delete singletonRegistry[WEB_BRIDGE_SINGLETON_KEY];
    }
  };

  const runInitialActivation = () => {
    initRafId = null;
    initTimer = null;
    if (disposed || initialized) return;
    initialized = true;
    ensureStylesInjected(doc);
    syncActivation();
  };

  singletonRegistry[WEB_BRIDGE_SINGLETON_KEY] = dispose;
  // Defer initial DOM/observer activation off the synchronous plugin install turn.
  if (typeof win.requestAnimationFrame === "function") {
    initRafId = win.requestAnimationFrame(runInitialActivation);
  } else {
    initTimer = setTimeout(runInitialActivation, 0);
  }

  return {
    updateConfig(nextConfig: WebBridgeConfig) {
      if (disposed) return;
      config = nextConfig;
      if (initialized) {
        syncActivation();
      }
    },
    dispose,
  };
}
