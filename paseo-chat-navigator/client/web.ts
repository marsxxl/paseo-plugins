import type { PluginTheme } from "@getpaseo/plugin";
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
  nodeValue?: string | null;
  id?: string;
  tagName?: string;
  parentElement?: WebElement | null;
  childNodes?: ArrayLike<WebNode>;
  attributes?: ArrayLike<WebAttr>;
  classList?: { contains(token: string): boolean };
  getAttribute?(name: string): string | null;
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
  click?(): void;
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
  key?: string;
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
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
  documentElement?: WebElement | null;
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
    options: {
      childList?: boolean;
      subtree?: boolean;
      attributes?: boolean;
      attributeFilter?: readonly string[];
    },
  ): void;
  disconnect(): void;
}

interface WebResizeObserver {
  observe(target: WebElement): void;
  unobserve?(target: WebElement): void;
  disconnect(): void;
}

declare const document: WebDocument | undefined;
declare const window: WebWindow | undefined;
declare const MutationObserver:
  | (new (callback: (records: readonly WebMutationRecord[]) => void) => WebMutationObserver)
  | undefined;
declare const ResizeObserver:
  | (new (callback: () => void) => WebResizeObserver)
  | undefined;

const WEB_BRIDGE_SINGLETON_KEY = Symbol.for("paseo.chat-navigator.web");
const STYLE_TAG_ID = "pcn-chat-navigator-styles";
const STICKY_BAR_ID = "pcn-sticky-prompt-bar";
const FALLBACK_TOAST_ID = "pcn-fallback-toast";
const CENTER_TOAST_ATTR = "data-paseo-center-toast";
const CHAT_SCROLL_SELECTOR = '[data-testid="agent-chat-scroll"]';
const USER_MSG_SELECTOR = '[data-testid="user-message"]';
const DECK_SELECTOR = '[data-testid^="workspace-deck-entry-"]';
const EXCLUDED_CHAT_SCROLL_ANCESTOR_SELECTOR =
  '[data-testid="provider-subagent-panel"], [data-ptb-chat-embed="1"], [data-ptb-root]';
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
  '[data-testid="agent-heartbeats-panel"]',
  '[data-testid="background-work-panel"]',
  '[data-testid="subagents-track-header-panel"]',
  '[data-testid="agent-task-list-header-panel"]',
  '[data-testid="workspace-hover-card"]',
  '[data-testid="chat-outline-preview"]',
  '[data-testid="chat-outline-list"]',
  '[data-testid="composer-fullscreen"]',
  '[data-testid="tool-call-group-sheet"]',
  '[data-testid="workspace-label-manager"]',
  '[data-popover="true"]',
  "#pfd-context-menu",
  "#pfd-file-hover-card",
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
  readonly userMessageId?: string;
  readonly clientMessageId?: string;
  readonly promptPreview?: string;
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

let lastInteractedChatScroll: WebElement | null = null;

function isExcludedChatScroll(el: WebElement): boolean {
  if (el.closest(EXCLUDED_CHAT_SCROLL_ANCESTOR_SELECTOR)) return true;
  if (el.parentElement?.closest(CHAT_SCROLL_SELECTOR)) return true;
  return false;
}

function isDeckHiddenFast(deck: WebElement): boolean {
  if (deck.isConnected === false) return true;
  if (deck.getAttribute("hidden") !== null || deck.getAttribute("aria-hidden") === "true") {
    return true;
  }
  const rawStyle = deck.getAttribute("style");
  if (
    rawStyle &&
    (/(?:^|;)\s*display\s*:\s*none\b/i.test(rawStyle) ||
      /(?:^|;)\s*visibility\s*:\s*hidden\b/i.test(rawStyle) ||
      /(?:^|;)\s*pointer-events\s*:\s*none\b/i.test(rawStyle) ||
      /(?:^|;)\s*opacity\s*:\s*0(?:\.0+)?\s*(?:;|$)/i.test(rawStyle))
  ) {
    return true;
  }
  return false;
}

function isChatScrollVisibleWithRect(
  el: WebElement,
  win: WebWindow,
): WebRect | null {
  if (el.isConnected === false) return null;
  if (isExcludedChatScroll(el)) return null;
  const deck = el.closest(DECK_SELECTOR);
  if (deck && isDeckHiddenFast(deck)) return null;
  const rect = getVisibleRect(el, win, 40);
  if (!rect) return null;
  if (deck && !getVisibleRect(deck, win, 40)) return null;
  return rect;
}

function findActiveChatScrollWithRect(
  doc: WebDocument,
  win: WebWindow,
  preferred?: WebElement | null,
): { element: WebElement; rect: WebRect } | null {
  // Respect the most recently scrolled/focused visible split-pane chat container when still visible
  const primaryCandidate = preferred ?? lastInteractedChatScroll;
  if (primaryCandidate) {
    const rect = isChatScrollVisibleWithRect(primaryCandidate, win);
    if (rect) {
      return { element: primaryCandidate, rect };
    }
    if (primaryCandidate === lastInteractedChatScroll) {
      lastInteractedChatScroll = null;
    }
  }

  // Fallback: prefer a visible agent-chat-scroll inside a visible deck entry, choosing the largest visible viewport
  const candidates = Array.from(doc.querySelectorAll(CHAT_SCROLL_SELECTOR));
  let best: WebElement | null = null;
  let bestRect: WebRect | null = null;
  let bestArea = 0;

  for (const el of candidates) {
    const rect = isChatScrollVisibleWithRect(el, win);
    if (!rect) continue;
    const area = rect.width * rect.height;
    if (area > bestArea) {
      bestArea = area;
      best = el;
      bestRect = rect;
    }
  }
  return best && bestRect ? { element: best, rect: bestRect } : null;
}

function findActiveChatScroll(
  doc: WebDocument,
  win: WebWindow,
  preferred?: WebElement | null,
): WebElement | null {
  return findActiveChatScrollWithRect(doc, win, preferred)?.element ?? null;
}

function normalizeMatchKey(text: string): string {
  return text.replace(/\s+/g, " ").trim().toLowerCase();
}

const TOP_PANE_INPUT_EXCLUDED_ANCESTOR_SELECTOR = [
  `#${STICKY_BAR_ID}`,
  '[data-testid="message-input-root"]',
  '[data-testid="question-form-card"]',
  '[data-testid="workspace-explorer-sidebar"]',
  '[data-testid^="sidebar-"]',
  '[data-testid="user-message"]',
  '[data-testid="assistant-message"]',
  '[data-testid="tool-call-group"]',
].join(", ");

const TOP_PANE_FIND_BAR_SELECTOR = [
  '[data-chat-find-widget="true"]',
  '[role="search"]',
  '[data-testid*="find-bar"]',
  '[data-testid*="find-in-pane"]',
  '[data-testid*="pane-find"]',
  '[data-testid*="pane-search"]',
  '[data-testid*="chat-find"]',
  '[data-testid*="find-input"]',
  '[data-testid="app-toast-message"]',
].join(", ");

const OVERLAY_CACHE_TTL_MS = 250;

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

function isElementOrAncestorHidden(el: WebElement, win: WebWindow): boolean {
  if (el.isConnected === false) return true;
  const deck = el.closest(DECK_SELECTOR);
  if (deck && isDeckHiddenFast(deck)) return true;
  let cur: WebElement | null = el;
  for (let depth = 0; cur && depth < 8; depth += 1, cur = cur.parentElement) {
    if (cur.tagName === "BODY" || cur.tagName === "HTML") break;
    if (cur.getAttribute("hidden") !== null || cur.getAttribute("aria-hidden") === "true") {
      return true;
    }
    const raw = cur.getAttribute("style");
    if (
      raw &&
      (/(?:^|;)\s*display\s*:\s*none\b/i.test(raw) ||
        /(?:^|;)\s*visibility\s*:\s*hidden\b/i.test(raw) ||
        /(?:^|;)\s*opacity\s*:\s*0(?:\.0+)?\s*(?:;|$)/i.test(raw))
    ) {
      return true;
    }
    const cs = win.getComputedStyle?.(cur);
    if (cs) {
      if (cs.display === "none" || cs.visibility === "hidden") return true;
      const op = Number.parseFloat(cs.opacity ?? "1");
      if (!Number.isNaN(op) && op <= 0.02) return true;
    }
  }
  return false;
}

/**
 * Detects Paseo's native in-pane Cmd+F find bar (`[data-chat-find-widget="true"]`)
 * or any explicit top-edge find/toast overlay overlapping the active chat pane's top strip,
 * without scanning all `<input>` elements on every scroll frame.
 */
function hasTopPaneOverlayOpen(
  containerRect: WebRect,
  doc: WebDocument,
  win: WebWindow,
): boolean {
  const explicitOverlays = Array.from(doc.querySelectorAll(TOP_PANE_FIND_BAR_SELECTOR));
  if (explicitOverlays.length === 0) return false;

  const overlapsTopStrip = (rect: WebRect): boolean =>
    rect.bottom > containerRect.top + 4 &&
    rect.top < containerRect.top + 64 &&
    rect.right > containerRect.left + 8 &&
    rect.left < containerRect.right - 8;

  for (let i = 0; i < explicitOverlays.length; i += 1) {
    const el = explicitOverlays[i];
    if (el.id === STICKY_BAR_ID) continue;
    if (el.closest(TOP_PANE_INPUT_EXCLUDED_ANCESTOR_SELECTOR)) continue;
    const rect = getVisibleRect(el, win, 16);
    if (rect && overlapsTopStrip(rect) && !isElementOrAncestorHidden(el, win)) {
      return true;
    }
  }

  return false;
}

const MATH_EXTRACT_CHECK_SELECTOR =
  '.katex-mathml, math, annotation, annotation-xml, [role="math"][data-math-source]';

const SKIPPED_TEXT_TAGS = new Set(["math", "annotation", "annotation-xml", "style", "script"]);

function hasKatexMathMlClass(node: WebNode): boolean {
  if (node.classList?.contains?.("katex-mathml")) return true;
  const cls = node.getAttribute?.("class");
  return typeof cls === "string" && /\bkatex-mathml\b/.test(cls);
}

/**
 * KaTeX-aware text extractor for `[data-testid="user-message"]` elements.
 * Skips hidden MathML (`.katex-mathml`, `<math>`, `<annotation>`, `<annotation-xml>`)
 * and prefers `[role="math"][data-math-source]` when present so formulas never duplicate
 * or garble sticky prompt text and TOC matching.
 */
function extractReadableElementText(root: WebElement): string {
  if (!root.querySelector?.(MATH_EXTRACT_CHECK_SELECTOR)) {
    return root.textContent ?? "";
  }
  const parts: string[] = [];
  const walk = (node: WebNode) => {
    if (node.nodeType === 3) {
      if (node.nodeValue) parts.push(node.nodeValue);
      return;
    }
    if (node.nodeType !== 1) return;
    const tag = node.tagName ? node.tagName.toLowerCase() : "";
    if (SKIPPED_TEXT_TAGS.has(tag)) return;
    if (hasKatexMathMlClass(node)) return;
    if (node.getAttribute?.("role") === "math") {
      const source = node.getAttribute("data-math-source");
      if (source && source.trim().length > 0) {
        parts.push(source);
        return;
      }
    }
    const children = node.childNodes;
    if (!children) return;
    for (let i = 0; i < children.length; i += 1) {
      walk(children[i]);
    }
  };
  walk(root);
  return parts.join("");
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
  "pwp-spinner-styles",
  "pwp-motion-styles",
  "pwp-hide-native-task-styles",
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
  '[data-testid="plugin-chat-footer-items"]',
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
    el?.closest?.('.enrm-text, [data-bcblock], [data-testid="assistant-message"], [data-testid="turn-working-indicator"], [data-testid="turn-summary"]'),
  );
}

function isInsideHiddenDeck(node: WebNode | null | undefined): boolean {
  if (!node) return false;
  const el: WebNode | null = node.nodeType === 1 ? node : (node.parentElement ?? null);
  const deck = el?.closest?.(DECK_SELECTOR) ?? null;
  return Boolean(deck && isDeckHiddenFast(deck));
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
    // Fast-skip live terminal output and hidden RetainedPanel background decks before inspecting children.
    if (target !== body && isInsideTerminalSurface(target)) continue;
    if (target !== body && isInsideHiddenDeck(target)) continue;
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
  styleEl.setAttribute("data-pcn-ignore", "1");
  styleEl.setAttribute("data-pfd-ignore", "1");
  styleEl.setAttribute("data-ts-ignore", "1");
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
  left: 50%;
  top: 50%;
  z-index: 2147483645;
  display: inline-flex;
  align-items: center;
  gap: 9px;
  max-width: min(440px, calc(100vw - 48px));
  padding: 11px 18px;
  border-radius: 14px;
  border: 1px solid var(--pcn-toast-border, var(--colors-border, rgba(15, 23, 42, 0.12)));
  background-color: var(--pcn-toast-bg, var(--colors-surface1, #ffffff));
  color: var(--pcn-toast-fg, var(--colors-foreground, #111827));
  box-shadow: var(--pcn-toast-shadow, 0 14px 36px -6px rgba(15, 23, 42, 0.16), 0 4px 12px -2px rgba(15, 23, 42, 0.08));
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
#${FALLBACK_TOAST_ID}[data-visible="1"] {
  opacity: 1;
  transform: translate3d(-50%, -50%, 0) scale(1);
}
#${FALLBACK_TOAST_ID} .pcn-toast-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 18px;
  height: 18px;
  color: var(--pcn-toast-accent, var(--colors-accent, #3b82f6));
}
#${FALLBACK_TOAST_ID} .pcn-toast-icon svg {
  display: block;
  width: 16px;
  height: 16px;
}
#${FALLBACK_TOAST_ID} .pcn-toast-text {
  min-width: 0;
  word-break: break-word;
}
@media (prefers-reduced-motion: reduce) {
  #${FALLBACK_TOAST_ID} {
    transition: none;
    transform: translate3d(-50%, -50%, 0);
  }
}
`;
  host.appendChild(styleEl);
}

export type CenterToastVariant = "default" | "info" | "success" | "warning" | "error";

export interface CenterToastOptions {
  readonly variant?: CenterToastVariant;
  readonly durationMs?: number;
  readonly theme?: PluginTheme | null;
}

const PCN_TOAST_ICON_SVGS: Record<"info" | "success" | "warning" | "error", string> = {
  success:
    '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/></svg>',
  info:
    '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>',
  warning:
    '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>',
  error:
    '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="m15 9-6 6"/><path d="m9 9 6 6"/></svg>',
};

let fallbackToastRaf1: number | null = null;
let fallbackToastRaf2: number | null = null;
let fallbackToastTimer: ReturnType<typeof setTimeout> | null = null;
let fallbackToastRemoveTimer: ReturnType<typeof setTimeout> | null = null;

function parseToastColorLum(color: string | undefined): number | null {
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

function isDarkCenterTheme(theme: PluginTheme | null | undefined, doc: WebDocument): boolean {
  if (theme) {
    const s0 = parseToastColorLum(theme.colors.surface0);
    if (s0 !== null) return s0 < 0.48;
    const s1 = parseToastColorLum(theme.colors.surface1);
    if (s1 !== null) return s1 < 0.48;
  }
  const rootCls = doc.documentElement?.getAttribute?.("class") ?? "";
  if (/\b(?:dark|darkZinc|darkMidnight|darkClaude|darkGhostty|darkPureBlack|darkNikus|pluginDark)\b/i.test(rootCls)) {
    return true;
  }
  return false;
}

function isToastContainerHidden(el: WebElement, win: WebWindow): boolean {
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
  const cs = win.getComputedStyle?.(el);
  if (cs && (cs.display === "none" || cs.visibility === "hidden" || cs.opacity === "0")) {
    return true;
  }
  return false;
}

function resolveCenterToastPos(doc: WebDocument, win: WebWindow): { left: string; top: string } {
  const vw = win.innerWidth > 0 ? win.innerWidth : 0;
  const vh = win.innerHeight > 0 ? win.innerHeight : 0;
  const decks = Array.from(doc.querySelectorAll(DECK_SELECTOR));
  for (let i = 0; i < decks.length; i += 1) {
    const deck = decks[i];
    if (isToastContainerHidden(deck, win)) continue;
    const rect = deck.getBoundingClientRect();
    if (rect.width < 240 || rect.height < 200) continue;
    if (vw > 0 && (rect.right <= 0 || rect.left >= vw)) continue;
    if (vh > 0 && (rect.bottom <= 0 || rect.top >= vh)) continue;

    let leftEdge = rect.left;
    let rightEdge = rect.right;
    const explorer = deck.querySelector('[data-testid="workspace-explorer-sidebar"]');
    if (explorer && !isToastContainerHidden(explorer, win)) {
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

function clearFallbackToastTimers(win?: WebWindow): void {
  if (fallbackToastRaf1 !== null) {
    win?.cancelAnimationFrame?.(fallbackToastRaf1);
    fallbackToastRaf1 = null;
  }
  if (fallbackToastRaf2 !== null) {
    win?.cancelAnimationFrame?.(fallbackToastRaf2);
    fallbackToastRaf2 = null;
  }
  if (fallbackToastTimer !== null) {
    clearTimeout(fallbackToastTimer);
    fallbackToastTimer = null;
  }
  if (fallbackToastRemoveTimer !== null) {
    clearTimeout(fallbackToastRemoveTimer);
    fallbackToastRemoveTimer = null;
  }
}

function clearFallbackWebToast(doc?: WebDocument): void {
  clearFallbackToastTimers(getWebGlobals()?.win);
  doc?.getElementById(FALLBACK_TOAST_ID)?.remove();
}

export function showCenterWebToast(
  message: string,
  options?: CenterToastOptions,
): boolean {
  const globals = getWebGlobals();
  const body = globals?.doc.body;
  if (!globals || !body) return false;
  const { doc, win } = globals;
  const rawVariant = options?.variant ?? "info";
  const variant: "info" | "success" | "warning" | "error" =
    rawVariant === "default" ? "info" : rawVariant;
  const theme = options?.theme ?? null;
  const durationMs =
    options?.durationMs ?? (variant === "error" ? 3200 : message.length > 28 ? 2600 : 2100);

  ensureStylesInjected(doc);
  clearFallbackToastTimers(win);

  const others = doc.querySelectorAll(`[${CENTER_TOAST_ATTR}="1"]`);
  for (let i = 0; i < others.length; i += 1) {
    const other = others[i];
    if (other && other.id !== FALLBACK_TOAST_ID) {
      other.remove();
    }
  }

  let el = doc.getElementById(FALLBACK_TOAST_ID);
  const wasCreated = !el;
  if (!el) {
    el = doc.createElement("div");
    el.id = FALLBACK_TOAST_ID;
    el.setAttribute(CENTER_TOAST_ATTR, "1");
    el.setAttribute("data-pcn-ignore", "1");
    el.setAttribute("data-pfd-ignore", "1");
    el.setAttribute("data-ts-ignore", "1");
    el.setAttribute("data-visible", "0");
    const iconSpan = doc.createElement("span");
    iconSpan.setAttribute("class", "pcn-toast-icon");
    iconSpan.setAttribute("aria-hidden", "true");
    const textSpan = doc.createElement("span");
    textSpan.setAttribute("class", "pcn-toast-text");
    el.appendChild(iconSpan);
    el.appendChild(textSpan);
    body.appendChild(el);
  }

  el.setAttribute("role", variant === "error" ? "alert" : "status");
  el.setAttribute("aria-live", variant === "error" ? "assertive" : "polite");
  el.setAttribute("data-variant", variant);

  const iconEl = el.querySelector(".pcn-toast-icon");
  const textEl = el.querySelector(".pcn-toast-text");
  if (iconEl) iconEl.innerHTML = PCN_TOAST_ICON_SVGS[variant];
  if (textEl) textEl.textContent = message;

  const isDark = isDarkCenterTheme(theme, doc);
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

  el.style.setProperty("--pcn-toast-bg", bg);
  el.style.setProperty("--pcn-toast-fg", fg);
  el.style.setProperty("--pcn-toast-border", border);
  el.style.setProperty("--pcn-toast-shadow", shadow);
  el.style.setProperty("--pcn-toast-accent", accent);

  const pos = resolveCenterToastPos(doc, win);
  el.style.setProperty("left", pos.left);
  el.style.setProperty("top", pos.top);

  const reveal = () => {
    const current = getWebGlobals()?.doc.getElementById(FALLBACK_TOAST_ID);
    current?.setAttribute("data-visible", "1");
  };

  if (wasCreated || el.getAttribute("data-visible") !== "1") {
    if (win.requestAnimationFrame) {
      fallbackToastRaf1 = win.requestAnimationFrame(() => {
        fallbackToastRaf1 = null;
        if (win.requestAnimationFrame) {
          fallbackToastRaf2 = win.requestAnimationFrame(() => {
            fallbackToastRaf2 = null;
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

  fallbackToastTimer = setTimeout(() => {
    fallbackToastTimer = null;
    const current = getWebGlobals()?.doc.getElementById(FALLBACK_TOAST_ID);
    if (!current) return;
    current.setAttribute("data-visible", "0");
    fallbackToastRemoveTimer = setTimeout(() => {
      fallbackToastRemoveTimer = null;
      const stale = getWebGlobals()?.doc.getElementById(FALLBACK_TOAST_ID);
      if (stale && stale.getAttribute("data-visible") === "0") {
        stale.remove();
      }
    }, 200);
  }, durationMs);
  return true;
}

export function showFallbackWebToast(
  message: string,
  variant: CenterToastVariant = "info",
): void {
  showCenterWebToast(message, { variant });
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

function escapeCssAttrValue(value: string): string {
  const cssApi = (globalThis as { CSS?: { escape?: (s: string) => string } }).CSS;
  if (typeof cssApi?.escape === "function") {
    return cssApi.escape(value);
  }
  return value.replace(/["\\\r\n\f]/g, (ch) => `\\${ch.charCodeAt(0).toString(16)} `);
}

function getElementMessageId(el: WebElement): string | null {
  const direct = el.getAttribute("data-message-id");
  if (direct) return direct;
  return el.closest("[data-message-id]")?.getAttribute("data-message-id") ?? null;
}

const outlineMessageIdMapCache = new WeakMap<OutlineSnapshotHint, Map<string, number>>();

function getOutlineMessageIdMap(outline: OutlineSnapshotHint): Map<string, number> {
  let map = outlineMessageIdMapCache.get(outline);
  if (map) return map;
  map = new Map<string, number>();
  for (let i = 0; i < outline.turns.length; i += 1) {
    const hint = outline.turns[i];
    if (hint.clientMessageId && !map.has(hint.clientMessageId)) {
      map.set(hint.clientMessageId, hint.turnIndex);
    }
    if (hint.userMessageId && !map.has(hint.userMessageId)) {
      map.set(hint.userMessageId, hint.turnIndex);
    }
  }
  outlineMessageIdMapCache.set(outline, map);
  return map;
}

function matchMountedMessageToOutlineTurn(
  rawDomText: string,
  mountedIdx: number,
  mountedCount: number,
  outline: OutlineSnapshotHint,
  domMessageId?: string | null,
): number | null {
  // 0. Exact O(1) match via Paseo v0.22.1+ `[data-message-id]` row attribute.
  if (domMessageId) {
    const exactTurn = getOutlineMessageIdMap(outline).get(domMessageId);
    if (exactTurn !== undefined) {
      return exactTurn;
    }
  }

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

let activeVirtualSeekCancel: (() => void) | null = null;
let latestBridgeOutlineSnapshot: OutlineSnapshotHint | null = null;

function cancelActiveVirtualSeek(): void {
  const cancel = activeVirtualSeekCancel;
  activeVirtualSeekCancel = null;
  if (cancel) {
    try {
      cancel();
    } catch {
      // Ignore cleanup errors from detached elements.
    }
  }
}

function isVirtualizedChatScroll(el: WebElement): boolean {
  const id = (el.id ?? "").toLowerCase();
  return id.includes("virtualized");
}

function queryTurnByMessageId(chatScroll: WebElement, messageId: string): WebElement | null {
  try {
    const row = chatScroll.querySelector(`[data-message-id="${escapeCssAttrValue(messageId)}"]`);
    if (!row) return null;
    if (row.getAttribute("data-testid") === "user-message") {
      return row;
    }
    return row.querySelector(USER_MSG_SELECTOR) ?? row;
  } catch {
    return null;
  }
}

function findMountedTurnElement(
  chatScroll: WebElement,
  options: {
    turnIndex: number;
    totalTurns: number;
    hasOlder?: boolean;
    userMessageId?: string;
    clientMessageId?: string;
    promptText?: string;
    turnTimestamp?: string;
  },
): WebElement | null {
  // 0. Exact O(1) DOM lookup via Paseo v0.22.1+ `[data-message-id]`.
  if (options.clientMessageId) {
    const exact = queryTurnByMessageId(chatScroll, options.clientMessageId);
    if (exact) return exact;
  }
  if (options.userMessageId && options.userMessageId !== options.clientMessageId) {
    const exact = queryTurnByMessageId(chatScroll, options.userMessageId);
    if (exact) return exact;
  }

  const userMessages = Array.from(chatScroll.querySelectorAll(USER_MSG_SELECTOR));
  if (userMessages.length === 0) return null;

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
      const elText = normalizeMatchKey(
        cleanUserPromptText(extractReadableElementText(userMessages[i])),
      );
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
    !isVirtualizedChatScroll(chatScroll) &&
    options.totalTurns > 0 &&
    !options.hasOlder &&
    userMessages.length === options.totalTurns
  ) {
    const directIdx = options.turnIndex - 1;
    if (directIdx >= 0 && directIdx < userMessages.length) {
      targetEl = userMessages[directIdx];
    }
  }

  return targetEl;
}

function findNativeOutlineRail(chatScroll: WebElement): WebElement | null {
  let scope: WebElement | null = chatScroll.parentElement;
  let hops = 0;
  while (scope && hops < 5) {
    const scrollsInScope = scope.querySelectorAll(CHAT_SCROLL_SELECTOR);
    if (scrollsInScope.length > 1) break;
    const found = scope.querySelector('[data-testid="chat-outline-rail"]');
    if (found) {
      return found;
    }
    scope = scope.parentElement;
    hops += 1;
  }
  return null;
}

/**
 * Attempts to click Paseo v0.21.2+'s native `chat-outline-rail` tick inside the same pane:
 * - Normal mode (<= 24 prompts): exact `[data-testid^="chat-outline-tick-"]` tick.
 * - Long-chat capped mode (> 24 prompts): `[data-testid^="chat-outline-range-tick-"]` bucket
 *   (and matching `[data-testid^="chat-outline-list-row-"]` if the outline popover is open).
 * Automatically aligns local loaded-window indices with full-chat counts when `hasOlder` is true.
 */
function tryTriggerNativeOutlineTick(
  chatScroll: WebElement,
  turnIndex: number,
  totalTurns: number,
  needle: string,
): boolean {
  if (turnIndex < 1 || totalTurns < 1) return false;
  const rail = findNativeOutlineRail(chatScroll);
  if (!rail) return false;

  const resolveAdjustedTurn = (nativeTotal: number): number =>
    nativeTotal >= totalTurns ? nativeTotal - (totalTurns - turnIndex) : turnIndex;

  // 1. Standard <=24-prompt ticks (`aria-label="3 of 12: ..."` or `"Prompt 3 of 12: ..."`)
  const ticks = Array.from(rail.querySelectorAll('[data-testid^="chat-outline-tick-"]'));
  if (ticks.length > 0) {
    let nativeTotal = ticks.length;
    for (let i = 0; i < ticks.length; i += 1) {
      const m = (ticks[i].getAttribute("aria-label") ?? "").match(/\b\d+\s+of\s+(\d+)\b/i);
      if (m) {
        const parsed = Number(m[1]);
        if (Number.isFinite(parsed) && parsed > 0) {
          nativeTotal = parsed;
          break;
        }
      }
    }
    const targetTurn = resolveAdjustedTurn(nativeTotal);
    const exactPrefix = `${targetTurn} of ${nativeTotal}:`;
    let candidate: WebElement | null = null;
    for (let i = 0; i < ticks.length; i += 1) {
      const label = (ticks[i].getAttribute("aria-label") ?? "").trim();
      if (label.startsWith(exactPrefix) || label.startsWith(`Prompt ${exactPrefix}`)) {
        candidate = ticks[i];
        break;
      }
    }
    if (!candidate && needle.length >= 6) {
      for (let i = 0; i < ticks.length; i += 1) {
        const label = normalizeMatchKey(ticks[i].getAttribute("aria-label") ?? "");
        if (label.includes(needle.slice(0, 32))) {
          candidate = ticks[i];
          break;
        }
      }
    }
    if (candidate && typeof candidate.click === "function") {
      candidate.click();
      return true;
    }
    return false;
  }

  // 2. Paseo v0.21.2+ >24-prompt capped range ticks (`aria-label="Prompts 5–8 of 42: ..."`)
  const rangeTicks = Array.from(rail.querySelectorAll('[data-testid^="chat-outline-range-tick-"]'));
  if (rangeTicks.length === 0) return false;

  let nativeTotal = 0;
  const parsedRanges: Array<{ el: WebElement; start: number; end: number; label: string }> = [];
  for (let i = 0; i < rangeTicks.length; i += 1) {
    const el = rangeTicks[i];
    const label = (el.getAttribute("aria-label") ?? "").trim();
    const rangeMatch = label.match(/Prompts?\s+(\d+)\s*[–-]\s*(\d+)\s+of\s+(\d+)/i);
    if (rangeMatch) {
      const start = Number(rangeMatch[1]);
      const end = Number(rangeMatch[2]);
      const tot = Number(rangeMatch[3]);
      if (Number.isFinite(tot) && tot > nativeTotal) nativeTotal = tot;
      if (Number.isFinite(start) && Number.isFinite(end)) {
        parsedRanges.push({ el, start, end, label });
        continue;
      }
    }
    const singleMatch = label.match(/Prompt\s+(\d+)\s+of\s+(\d+)/i);
    if (singleMatch) {
      const idx = Number(singleMatch[1]);
      const tot = Number(singleMatch[2]);
      if (Number.isFinite(tot) && tot > nativeTotal) nativeTotal = tot;
      if (Number.isFinite(idx)) {
        parsedRanges.push({ el, start: idx, end: idx, label });
      }
    }
  }

  const targetTurn = nativeTotal > 0 ? resolveAdjustedTurn(nativeTotal) : turnIndex;
  let candidate: WebElement | null = null;
  for (const r of parsedRanges) {
    if (targetTurn >= r.start && targetTurn <= r.end) {
      candidate = r.el;
      break;
    }
  }
  if (!candidate && needle.length >= 6) {
    for (const r of parsedRanges) {
      if (normalizeMatchKey(r.label).includes(needle.slice(0, 32))) {
        candidate = r.el;
        break;
      }
    }
  }
  if (candidate && typeof candidate.click === "function") {
    candidate.click();
    return true;
  }
  return false;
}

function resolveSeekDirectionFromMounted(
  chatScroll: WebElement,
  targetTurnIndex: number,
  outline: OutlineSnapshotHint | null,
): -1 | 0 | 1 | null {
  if (!outline || outline.turns.length === 0) return null;
  const userMessages = Array.from(chatScroll.querySelectorAll(USER_MSG_SELECTOR));
  if (userMessages.length === 0) return null;

  let minTurn = Number.POSITIVE_INFINITY;
  let maxTurn = Number.NEGATIVE_INFINITY;
  let matchedAny = false;
  for (let i = 0; i < userMessages.length; i += 1) {
    const turn = matchMountedMessageToOutlineTurn(
      extractReadableElementText(userMessages[i]),
      i,
      userMessages.length,
      outline,
      getElementMessageId(userMessages[i]),
    );
    if (turn !== null) {
      matchedAny = true;
      if (turn < minTurn) minTurn = turn;
      if (turn > maxTurn) maxTurn = turn;
    }
  }
  if (!matchedAny) return null;
  if (targetTurnIndex < minTurn) return -1;
  if (targetTurnIndex > maxTurn) return 1;
  return 0;
}

export function scrollToTurnInChat(options: {
  turnIndex: number;
  totalTurns: number;
  hasOlder?: boolean;
  userMessageId?: string;
  clientMessageId?: string;
  promptText?: string;
  turnTimestamp?: string;
  accentColor?: string;
  outlineSnapshot?: OutlineSnapshotHint | null;
  onSeekResult?: (result: "scrolled" | "not_found") => void;
}): "scrolled" | "seeking" | "not_found" | "unsupported" {
  const globals = getWebGlobals();
  if (!globals) return "unsupported";
  const { doc, win } = globals;

  cancelActiveVirtualSeek();

  const chatScroll = findActiveChatScroll(doc, win);
  if (!chatScroll) return "not_found";

  const immediateTarget = findMountedTurnElement(chatScroll, options);
  if (immediateTarget) {
    scrollMessageIntoView(doc, chatScroll, immediateTarget, options.accentColor);
    return "scrolled";
  }

  const maxScroll = Math.max(0, chatScroll.scrollHeight - chatScroll.clientHeight);
  const mountedCount = chatScroll.querySelectorAll(USER_MSG_SELECTOR).length;
  const shouldVirtualSeek =
    maxScroll > 40 &&
    options.turnIndex >= 1 &&
    (isVirtualizedChatScroll(chatScroll) ||
      (options.totalTurns > 0 && mountedCount < options.totalTurns));

  if (!shouldVirtualSeek) {
    return "not_found";
  }

  const outline =
    options.outlineSnapshot ??
    (latestBridgeOutlineSnapshot &&
    options.totalTurns > 0 &&
    latestBridgeOutlineSnapshot.totalTurns === options.totalTurns
      ? latestBridgeOutlineSnapshot
      : null);

  const needle = options.promptText ? normalizeMatchKey(options.promptText).slice(0, 72) : "";
  const nativeTriggered = tryTriggerNativeOutlineTick(
    chatScroll,
    options.turnIndex,
    options.totalTurns,
    needle,
  );

  // Bounded binary/proportional virtualized seek (max 14 probes, ~400ms worst-case, zero leaks).
  const MAX_SEEK_STEPS = 14;
  let lo = 0;
  let hi = maxScroll;
  let step = 0;
  let cancelled = false;
  let rafA: number | null = null;
  let rafB: number | null = null;
  let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
  let lastProbeTop = chatScroll.scrollTop;
  let localSweepDir: -1 | 1 = 1;
  let localSweepHop = 1;
  let sweepAnchor = lastProbeTop;

  const scheduleTwoFrames = (fn: () => void) => {
    if (typeof win.requestAnimationFrame === "function") {
      rafA = win.requestAnimationFrame(() => {
        rafA = null;
        if (cancelled) return;
        rafB =
          win.requestAnimationFrame?.(() => {
            rafB = null;
            if (cancelled) return;
            fn();
          }) ?? null;
      });
    } else {
      fallbackTimer = setTimeout(() => {
        fallbackTimer = null;
        if (cancelled) return;
        fn();
      }, 34);
    }
  };

  const onUserInterrupt = () => {
    cleanup(false);
  };

  const cleanup = (notifyNotFound: boolean) => {
    if (cancelled) return;
    cancelled = true;
    if (rafA !== null && typeof win.cancelAnimationFrame === "function") {
      win.cancelAnimationFrame(rafA);
      rafA = null;
    }
    if (rafB !== null && typeof win.cancelAnimationFrame === "function") {
      win.cancelAnimationFrame(rafB);
      rafB = null;
    }
    if (fallbackTimer !== null) {
      clearTimeout(fallbackTimer);
      fallbackTimer = null;
    }
    chatScroll.removeEventListener("wheel", onUserInterrupt, true);
    chatScroll.removeEventListener("pointerdown", onUserInterrupt, true);
    chatScroll.removeEventListener("touchstart", onUserInterrupt, true);
    if (activeVirtualSeekCancel === cancelThisSeek) {
      activeVirtualSeekCancel = null;
    }
    if (notifyNotFound) {
      options.onSeekResult?.("not_found");
    }
  };

  const cancelThisSeek = () => cleanup(false);
  activeVirtualSeekCancel = cancelThisSeek;
  chatScroll.addEventListener("wheel", onUserInterrupt, CAPTURE_PASSIVE_OPTS);
  chatScroll.addEventListener("pointerdown", onUserInterrupt, CAPTURE_PASSIVE_OPTS);
  chatScroll.addEventListener("touchstart", onUserInterrupt, CAPTURE_PASSIVE_OPTS);

  const jumpScrollTop = (nextTop: number) => {
    const currentMax = Math.max(0, chatScroll.scrollHeight - chatScroll.clientHeight);
    if (currentMax > hi) {
      hi = currentMax;
    }
    const clamped = Math.max(0, Math.min(currentMax, Math.round(nextTop)));
    lastProbeTop = clamped;
    if (typeof chatScroll.scrollTo === "function") {
      chatScroll.scrollTo({ top: clamped, behavior: "auto" });
    } else {
      chatScroll.scrollTop = clamped;
    }
  };

  const runProbeStep = () => {
    if (cancelled) return;
    if (chatScroll.isConnected === false) {
      cleanup(true);
      return;
    }

    const found = findMountedTurnElement(chatScroll, options);
    if (found) {
      cleanup(false);
      scrollMessageIntoView(doc, chatScroll, found, options.accentColor);
      options.onSeekResult?.("scrolled");
      return;
    }

    step += 1;
    if (step > MAX_SEEK_STEPS) {
      cleanup(true);
      return;
    }

    const currentMax = Math.max(0, chatScroll.scrollHeight - chatScroll.clientHeight);
    const viewportStep = Math.max(240, Math.round(chatScroll.clientHeight * 0.72));

    if (step === 1 && !nativeTriggered) {
      // Initial proportional jump based on 1-based turnIndex / totalTurns.
      const ratio =
        options.totalTurns > 1
          ? Math.max(0, Math.min(1, (options.turnIndex - 1) / (options.totalTurns - 1)))
          : 0;
      const estTop = options.turnIndex <= 1 ? 0 : Math.round(currentMax * ratio);
      sweepAnchor = estTop;
      jumpScrollTop(estTop);
      scheduleTwoFrames(runProbeStep);
      return;
    }

    const dir = resolveSeekDirectionFromMounted(chatScroll, options.turnIndex, outline);
    if (dir === -1) {
      hi = Math.max(0, Math.min(hi, lastProbeTop));
      const nextTop =
        hi - lo <= viewportStep ? Math.max(0, lastProbeTop - viewportStep) : (lo + hi) / 2;
      if (Math.abs(nextTop - lastProbeTop) < 8 && lastProbeTop <= 2) {
        cleanup(true);
        return;
      }
      sweepAnchor = nextTop;
      jumpScrollTop(nextTop);
    } else if (dir === 1) {
      lo = Math.min(currentMax, Math.max(lo, lastProbeTop));
      const nextTop =
        hi - lo <= viewportStep
          ? Math.min(currentMax, lastProbeTop + viewportStep)
          : (lo + hi) / 2;
      if (Math.abs(nextTop - lastProbeTop) < 8 && lastProbeTop >= currentMax - 2) {
        cleanup(true);
        return;
      }
      sweepAnchor = nextTop;
      jumpScrollTop(nextTop);
    } else {
      // Either target is straddling the mounted window or outline is unavailable:
      // expand alternating +/- hops around the anchor to mount adjacent virtualized items.
      const offset = localSweepDir * localSweepHop * viewportStep;
      const nextTop = Math.max(0, Math.min(currentMax, sweepAnchor + offset));
      if (localSweepDir === 1) {
        localSweepDir = -1;
      } else {
        localSweepDir = 1;
        localSweepHop += 1;
      }
      jumpScrollTop(nextTop);
    }

    scheduleTwoFrames(runProbeStep);
  };

  if (nativeTriggered) {
    scheduleTwoFrames(runProbeStep);
  } else {
    runProbeStep();
  }

  return "seeking";
}

export function scrollChatToBoundary(
  boundary: "top" | "bottom",
): "scrolled" | "not_found" | "unsupported" {
  const globals = getWebGlobals();
  if (!globals) return "unsupported";
  cancelActiveVirtualSeek();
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
  const raw = colorStr.trim().toLowerCase();
  if (!raw || raw === "transparent" || raw === "none") return null;
  const rgb = raw.match(
    /rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)/i,
  );
  if (rgb) {
    if (rgb[4] !== undefined) {
      const alpha = rgb[4].endsWith("%")
        ? Number.parseFloat(rgb[4]) / 100
        : Number.parseFloat(rgb[4]);
      if (!Number.isFinite(alpha) || alpha <= 0.01) {
        return null;
      }
    }
    const r = Number.parseFloat(rgb[1]) / 255;
    const g = Number.parseFloat(rgb[2]) / 255;
    const b = Number.parseFloat(rgb[3]) / 255;
    if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) return null;
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  const hex = raw.match(/^#([0-9a-f]{6}|[0-9a-f]{8})$/i);
  if (hex) {
    if (hex[1].length === 8) {
      const alpha = Number.parseInt(hex[1].slice(6, 8), 16) / 255;
      if (!Number.isFinite(alpha) || alpha <= 0.01) return null;
    }
    const val = Number.parseInt(hex[1].slice(0, 6), 16);
    const r = ((val >> 16) & 255) / 255;
    const g = ((val >> 8) & 255) / 255;
    const b = (val & 255) / 255;
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  return null;
}

function detectDomDarkTheme(
  doc: WebDocument,
  win: WebWindow,
  chatScroll: WebElement | null,
): boolean {
  let cur: WebElement | null = chatScroll;
  let depth = 0;
  while (cur && depth < 8) {
    const lum = parseRgbLuminance(win.getComputedStyle?.(cur)?.backgroundColor);
    if (lum !== null) return lum < 0.45;
    cur = cur.parentElement;
    depth += 1;
  }
  const bodyLum = doc.body
    ? parseRgbLuminance(win.getComputedStyle?.(doc.body)?.backgroundColor)
    : null;
  if (bodyLum !== null) return bodyLum < 0.45;
  const rootEl = doc.documentElement ?? null;
  const rootLum = rootEl
    ? parseRgbLuminance(win.getComputedStyle?.(rootEl)?.backgroundColor)
    : null;
  if (rootLum !== null) return rootLum < 0.45;

  const inspectDarkMarkers = (el: WebElement | null): boolean | null => {
    if (!el) return null;
    const cls = el.getAttribute?.("class") ?? "";
    if (
      /\b(?:dark|darkZinc|darkMidnight|darkClaude|darkGhostty|darkNikus|darkPureBlack|pluginDark|theme-dark)\b/i.test(
        cls,
      )
    ) {
      return true;
    }
    if (/\b(?:light|theme-light)\b/i.test(cls)) return false;
    const dataTheme = (el.getAttribute?.("data-theme") ?? "").toLowerCase();
    if (dataTheme.includes("dark")) return true;
    if (dataTheme.includes("light")) return false;
    return null;
  };
  return inspectDarkMarkers(rootEl) ?? inspectDarkMarkers(doc.body) ?? false;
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
  let deckAttrObserver: WebMutationObserver | null = null;
  let observedDeckElements = new Set<WebElement>();
  let deckObserverDirty = true;
  let resizeObserver: WebResizeObserver | null = null;
  let observedResizeTarget: WebElement | null = null;
  let rafId: number | null = null;
  let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
  let mutationTimer: ReturnType<typeof setTimeout> | null = null;
  let pointerDownTimer: ReturnType<typeof setTimeout> | null = null;
  let lastReportedTurn: number | null = null;

  let activeChatScroll: WebElement | null = null;
  let preferredChatScroll: WebElement | null = null;
  let currentDomMessages: WebElement[] = [];
  let currentStickyIdx = -1;
  let currentStickyTurnNumber: number | null = null;
  let currentStickyTurnKey: string | null = null;
  let lastVirtualizedStickyTurn: {
    chatScroll: WebElement;
    turnIndex: number;
    prompt: string;
  } | null = null;
  let dismissedTurnKey: string | null = null;

  latestBridgeOutlineSnapshot = initialConfig.outlineSnapshot ?? null;

  // Strict dirty-check cache so unchanged state never mutates the DOM
  let lastVisible = false;
  let hiddenByOverlay = false;
  let overlayCheckDirty = true;
  let lastOverlayCheckAt = 0;
  let lastOverlayContainerKey = "";
  let cachedOverlayBlocked = false;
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

    // Fallback: inspect opaque computed background luminance & root dark-theme markers
    const isDark = detectDomDarkTheme(doc, win, chatScroll);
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
    currentStickyTurnNumber = null;
    currentStickyTurnKey = null;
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

  const disconnectResizeObserver = () => {
    if (resizeObserver) {
      resizeObserver.disconnect();
      resizeObserver = null;
    }
    observedResizeTarget = null;
  };

  const syncResizeObserver = (target: WebElement | null) => {
    if (target === observedResizeTarget) return;
    disconnectResizeObserver();
    if (!target || disposed || !isBridgeActive() || typeof ResizeObserver !== "function") {
      return;
    }
    resizeObserver = new ResizeObserver(() => {
      scheduleEvaluate();
    });
    resizeObserver.observe(target);
    observedResizeTarget = target;
  };

  const disconnectDeckAttrObserver = () => {
    if (deckAttrObserver) {
      deckAttrObserver.disconnect();
      deckAttrObserver = null;
    }
    observedDeckElements.clear();
  };

  const syncDeckAttrObserver = () => {
    if (disposed || !isBridgeActive() || typeof MutationObserver !== "function") {
      disconnectDeckAttrObserver();
      return;
    }
    const decks = Array.from(doc.querySelectorAll(DECK_SELECTOR));
    if (decks.length === 0) {
      disconnectDeckAttrObserver();
      return;
    }
    let changed = decks.length !== observedDeckElements.size;
    if (!changed) {
      for (let i = 0; i < decks.length; i += 1) {
        if (!observedDeckElements.has(decks[i])) {
          changed = true;
          break;
        }
      }
    }
    if (!changed && deckAttrObserver) return;

    disconnectDeckAttrObserver();
    deckAttrObserver = new MutationObserver(() => {
      if (disposed || !isBridgeActive()) return;
      scheduleEvaluate();
    });
    for (let i = 0; i < decks.length; i += 1) {
      const deckEl = decks[i];
      deckAttrObserver.observe(deckEl, {
        attributes: true,
        attributeFilter: ["class", "style", "hidden", "aria-hidden"],
      });
      observedDeckElements.add(deckEl);
    }
  };

  const evaluateStickyBar = () => {
    if (disposed || !isBridgeActive()) {
      disconnectResizeObserver();
      hideBar();
      return;
    }

    if (deckObserverDirty || !activeChatScroll) {
      deckObserverDirty = false;
      syncDeckAttrObserver();
    }

    if (preferredChatScroll && !isChatScrollVisibleWithRect(preferredChatScroll, win)) {
      preferredChatScroll = null;
    }

    const found = findActiveChatScrollWithRect(doc, win, preferredChatScroll);
    if (!found) {
      activeChatScroll = null;
      syncResizeObserver(null);
      currentDomMessages = [];
      hideBar();
      if (lastReportedTurn !== null) {
        lastReportedTurn = null;
        callbacks.onVisibleTurnChange?.(null);
      }
      return;
    }

    const { element: chatScroll, rect: containerRect } = found;
    if (activeChatScroll !== chatScroll) {
      lastVirtualizedStickyTurn = null;
    }
    activeChatScroll = chatScroll;
    syncResizeObserver(chatScroll);

    const outline = config.outlineSnapshot;
    const isVirtualized = isVirtualizedChatScroll(chatScroll);
    const userMessages = Array.from(chatScroll.querySelectorAll(USER_MSG_SELECTOR));
    currentDomMessages = userMessages;

    if (chatScroll.scrollTop <= 160) {
      lastVirtualizedStickyTurn = null;
    }

    const isBlockedByOverlay = (): boolean => {
      const now = Date.now();
      const containerKey = `${Math.round(containerRect.left)}|${Math.round(containerRect.top)}|${Math.round(containerRect.right)}`;
      if (
        !overlayCheckDirty &&
        containerKey === lastOverlayContainerKey &&
        now - lastOverlayCheckAt < OVERLAY_CACHE_TTL_MS
      ) {
        return cachedOverlayBlocked;
      }
      overlayCheckDirty = false;
      lastOverlayCheckAt = now;
      lastOverlayContainerKey = containerKey;
      cachedOverlayBlocked =
        hasBlockingOverlayOpen(doc, win) || hasTopPaneOverlayOpen(containerRect, doc, win);
      return cachedOverlayBlocked;
    };

    const renderStickyBar = (params: {
      domIdx: number;
      turnNumber: number | null;
      badge: string;
      promptText: string;
      turnKey: string;
      prevDisabled: boolean;
      nextDisabled: boolean;
    }) => {
      if (isBlockedByOverlay()) {
        hiddenByOverlay = true;
        hideBar();
        return;
      }
      hiddenByOverlay = false;
      if (dismissedTurnKey && dismissedTurnKey === params.turnKey) {
        hideBar();
        return;
      }
      if (dismissedTurnKey && dismissedTurnKey !== params.turnKey) {
        dismissedTurnKey = null;
      }

      ensureBarMounted();
      applyThemeAndStrings(chatScroll);
      currentStickyIdx = params.domIdx;
      currentStickyTurnNumber = params.turnNumber;
      currentStickyTurnKey = params.turnKey;

      if (params.badge !== lastBadge) {
        lastBadge = params.badge;
        badgeEl.textContent = params.badge;
      }
      if (params.promptText !== lastPrompt) {
        lastPrompt = params.promptText;
        promptBtn.textContent = params.promptText;
      }
      if (params.prevDisabled !== lastPrevDisabled) {
        lastPrevDisabled = params.prevDisabled;
        prevBtn.disabled = params.prevDisabled;
      }
      if (params.nextDisabled !== lastNextDisabled) {
        lastNextDisabled = params.nextDisabled;
        nextBtn.disabled = params.nextDisabled;
      }

      // Dock flush to the top edge of the chat scroll container so text never pokes above the bar,
      // while leaving a left gutter whenever Paseo v0.21.2+'s native `chat-outline-rail` is visible.
      let railInsetPx = 0;
      const nativeRail = findNativeOutlineRail(chatScroll);
      if (nativeRail) {
        const railRect = nativeRail.getBoundingClientRect();
        if (railRect.width > 0 && railRect.height > 0 && railRect.right > containerRect.left) {
          const offset = Math.ceil(railRect.right - containerRect.left) + 4;
          if (offset > 0 && offset <= 64 && containerRect.width - offset >= 220) {
            railInsetPx = offset;
          }
        }
      }
      const leftPx = Math.round(containerRect.left + railInsetPx);
      const topPx = Math.round(containerRect.top);
      const widthPx = Math.round(containerRect.width - railInsetPx);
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

    const renderVirtualizedFallbackTurn = (turnIdx: number): boolean => {
      if (!outline || outline.totalTurns <= 0) return false;
      const hint = outline.turns.find((t) => t.turnIndex === turnIdx);
      if (!hint) return false;
      const raw = (hint.promptPreview ?? hint.matchKey ?? "").trim();
      const isZh = /[\u4e00-\u9fff]/.test(config.strings.openToc);
      const displayPrompt =
        raw.length > 90 ? `${raw.slice(0, 89)}…` : raw || (isZh ? "[附件]" : "[Attachment]");
      const turnKey = `turn:${turnIdx}:${raw.slice(0, 32)}`;
      lastVirtualizedStickyTurn = { chatScroll, turnIndex: turnIdx, prompt: displayPrompt };
      if (turnIdx !== lastReportedTurn) {
        lastReportedTurn = turnIdx;
        callbacks.onVisibleTurnChange?.(turnIdx);
      }
      if (!config.stickyPromptEnabled || containerRect.width < 280) {
        hideBar();
        return true;
      }
      renderStickyBar({
        domIdx: -1,
        turnNumber: turnIdx,
        badge: `#${turnIdx}/${outline.totalTurns}`,
        promptText: displayPrompt,
        turnKey,
        prevDisabled: turnIdx <= 1,
        nextDisabled: turnIdx >= outline.totalTurns,
      });
      return true;
    };

    if (userMessages.length === 0) {
      // In Paseo v0.21.2 virtualized long turns, user-message can unmount above viewport while scrolling deep inside a reply.
      if (
        isVirtualized &&
        chatScroll.scrollTop > 160 &&
        lastVirtualizedStickyTurn &&
        lastVirtualizedStickyTurn.chatScroll === chatScroll &&
        renderVirtualizedFallbackTurn(lastVirtualizedStickyTurn.turnIndex)
      ) {
        return;
      }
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

    const isVirtualizedOrPartial = Boolean(
      isVirtualized ||
        (outline &&
          outline.totalTurns > 0 &&
          (userMessages.length !== outline.totalTurns || outline.hasOlder)),
    );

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
      // If the active turn's user-message was virtualized off the top while the next turn sits below viewport,
      // infer the current turn directly as `firstMountedTurn - 1` so the sticky prompt stays rock-solid.
      if (isVirtualized && chatScroll.scrollTop > 160 && outline && outline.turns.length > 0) {
        const firstRect = getMsgRect(0);
        const firstMountedTurn = matchMountedMessageToOutlineTurn(
          extractReadableElementText(userMessages[0]),
          0,
          userMessages.length,
          outline,
          getElementMessageId(userMessages[0]),
        );
        if (firstMountedTurn !== null && firstMountedTurn > 1 && firstRect.top >= containerRect.top + 72) {
          if (renderVirtualizedFallbackTurn(firstMountedTurn - 1)) {
            return;
          }
        }
      }
      const activeTurnNumber: number | null =
        isVirtualizedOrPartial && outline
          ? matchMountedMessageToOutlineTurn(
              extractReadableElementText(userMessages[activeVisibleIdx]),
              activeVisibleIdx,
              userMessages.length,
              outline,
              getElementMessageId(userMessages[activeVisibleIdx]),
            )
          : activeVisibleIdx + 1;
      if (activeTurnNumber !== lastReportedTurn) {
        lastReportedTurn = activeTurnNumber;
        callbacks.onVisibleTurnChange?.(activeTurnNumber);
      }
      hideBar();
      return;
    }

    const activeTurnNumber: number | null =
      isVirtualizedOrPartial && outline
        ? matchMountedMessageToOutlineTurn(
            extractReadableElementText(userMessages[activeVisibleIdx]),
            activeVisibleIdx,
            userMessages.length,
            outline,
            getElementMessageId(userMessages[activeVisibleIdx]),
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

    const passedUserEl = userMessages[lastPassedIdx];
    const passedReadableText = extractReadableElementText(passedUserEl);
    const rawPrompt = cleanUserPromptText(passedReadableText);
    const matchedStickyTurn =
      isVirtualizedOrPartial && outline
        ? matchMountedMessageToOutlineTurn(
            passedReadableText,
            lastPassedIdx,
            userMessages.length,
            outline,
            getElementMessageId(passedUserEl),
          )
        : null;
    const effectiveTurnNumber =
      matchedStickyTurn !== null && outline ? matchedStickyTurn : lastPassedIdx + 1;
    const turnKey =
      matchedStickyTurn !== null
        ? `turn:${matchedStickyTurn}:${rawPrompt.slice(0, 32)}`
        : `${lastPassedIdx}:${rawPrompt.slice(0, 32)}`;

    const nextBadge =
      matchedStickyTurn !== null && outline
        ? `#${matchedStickyTurn}/${outline.totalTurns}`
        : `#${lastPassedIdx + 1}/${userMessages.length}`;

    let fallbackPrompt = "...";
    if (!rawPrompt) {
      const isZh = /[\u4e00-\u9fff]/.test(config.strings.openToc);
      const imgCount = passedUserEl.querySelectorAll("img").length;
      if (imgCount > 0) {
        fallbackPrompt = isZh
          ? imgCount > 1
            ? `[${imgCount} 张图片]`
            : "[图片]"
          : imgCount > 1
            ? `[${imgCount} Images]`
            : "[Image]";
      } else {
        fallbackPrompt = isZh ? "[附件]" : "[Attachment]";
      }
    }

    const displayPrompt =
      rawPrompt.length > 90 ? `${rawPrompt.slice(0, 89)}…` : rawPrompt || fallbackPrompt;
    if (matchedStickyTurn !== null) {
      lastVirtualizedStickyTurn = {
        chatScroll,
        turnIndex: matchedStickyTurn,
        prompt: displayPrompt,
      };
    }

    const hasOutlineBounds = Boolean(matchedStickyTurn !== null && outline && outline.totalTurns > 0);
    const nextPrevDisabled = hasOutlineBounds
      ? effectiveTurnNumber <= 1
      : lastPassedIdx <= 0;
    const nextNextDisabled = hasOutlineBounds
      ? effectiveTurnNumber >= outline!.totalTurns
      : lastPassedIdx >= userMessages.length - 1;

    renderStickyBar({
      domIdx: lastPassedIdx,
      turnNumber: matchedStickyTurn,
      badge: nextBadge,
      promptText: displayPrompt,
      turnKey,
      prevDisabled: nextPrevDisabled,
      nextDisabled: nextNextDisabled,
    });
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

  const jumpToStickyTurn = (delta: -1 | 0 | 1) => {
    if (!activeChatScroll || activeChatScroll.isConnected === false) return;
    if (currentStickyIdx >= 0) {
      const domIdx = currentStickyIdx + delta;
      if (domIdx >= 0 && domIdx < currentDomMessages.length) {
        const target = currentDomMessages[domIdx];
        if (target && target.isConnected !== false) {
          scrollMessageIntoView(doc, activeChatScroll, target, config.themeColors?.accent);
          return;
        }
      }
    }
    const outline = config.outlineSnapshot;
    if (currentStickyTurnNumber !== null && outline && outline.totalTurns > 0) {
      const targetTurn = currentStickyTurnNumber + delta;
      if (targetTurn < 1 || targetTurn > outline.totalTurns) return;
      const hint = outline.turns.find((t) => t.turnIndex === targetTurn);
      scrollToTurnInChat({
        turnIndex: targetTurn,
        totalTurns: outline.totalTurns,
        hasOlder: outline.hasOlder,
        userMessageId: hint?.userMessageId,
        clientMessageId: hint?.clientMessageId,
        promptText: hint?.promptPreview ?? hint?.matchKey,
        turnTimestamp: hint?.timestamp,
        outlineSnapshot: outline,
        accentColor: config.themeColors?.accent,
      });
    }
  };

  promptBtn.addEventListener("click", (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    jumpToStickyTurn(0);
  });

  prevBtn.addEventListener("click", (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    jumpToStickyTurn(-1);
  });

  nextBtn.addEventListener("click", (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    jumpToStickyTurn(1);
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
    if (currentStickyTurnKey) {
      dismissedTurnKey = currentStickyTurnKey;
    } else if (currentStickyIdx >= 0 && currentStickyIdx < currentDomMessages.length) {
      const text = cleanUserPromptText(
        extractReadableElementText(currentDomMessages[currentStickyIdx]),
      );
      dismissedTurnKey = `${currentStickyIdx}:${text.slice(0, 32)}`;
    }
    hideBar();
  });

  const resolveChatScrollFromNode = (rawTarget: WebNode | null | undefined): WebElement | null => {
    if (!rawTarget || rawTarget === doc || rawTarget === doc.body) return null;
    const targetEl =
      rawTarget.nodeType === 1
        ? (rawTarget as unknown as WebElement)
        : (rawTarget.parentElement ?? null);
    if (!targetEl) return null;
    const found =
      targetEl.getAttribute?.("data-testid") === "agent-chat-scroll"
        ? targetEl
        : (targetEl.closest?.(CHAT_SCROLL_SELECTOR) ?? null);
    if (!found || isExcludedChatScroll(found)) return null;
    return found;
  };

  const onScrollOrResize = (ev?: WebEvent) => {
    // Ignore scroll events from unrelated containers (sidebar, terminal, file tree, outline panel).
    const rawTarget = (ev as unknown as { target?: WebNode | null } | undefined)?.target;
    if (rawTarget && rawTarget !== doc && rawTarget !== doc.body) {
      const scrolledChat = resolveChatScrollFromNode(rawTarget);
      if (!scrolledChat) {
        return;
      }
      preferredChatScroll = scrolledChat;
      lastInteractedChatScroll = scrolledChat;
    }
    scheduleEvaluate();
  };
  const onResize = () => {
    overlayCheckDirty = true;
    scheduleEvaluate();
  };
  const onFocusIn = (ev?: WebEvent) => {
    if (!isBridgeActive()) return;
    overlayCheckDirty = true;
    const rawTarget = (ev as unknown as { target?: WebNode | null } | undefined)?.target;
    const targetEl =
      rawTarget && rawTarget.nodeType === 1
        ? (rawTarget as unknown as WebElement)
        : (rawTarget?.parentElement ?? null);
    if (targetEl && (targetEl === bar || bar.contains?.(targetEl))) {
      return;
    }
    const isInputFocus = targetEl?.tagName?.toUpperCase() === "INPUT";
    const focusedChat = resolveChatScrollFromNode(rawTarget);
    if (focusedChat) {
      if (focusedChat !== preferredChatScroll || isInputFocus) {
        preferredChatScroll = focusedChat;
        lastInteractedChatScroll = focusedChat;
        scheduleEvaluate();
      }
      return;
    }
    if (
      lastVisible ||
      hiddenByOverlay ||
      isInputFocus ||
      config.outlinePanelOpen ||
      targetEl?.closest?.(POINTER_EVAL_TRIGGER_SELECTOR)
    ) {
      scheduleEvaluate();
    }
  };
  const onKeyUp = (ev?: WebEvent) => {
    if (!isBridgeActive()) return;
    if (!ev) return;
    // Only re-evaluate on navigation/shortcut keys (Cmd/Ctrl/Alt combos, Escape, Tab) — zero typing overhead.
    if (ev.metaKey || ev.ctrlKey || ev.altKey || ev.key === "Escape" || ev.key === "Tab") {
      overlayCheckDirty = true;
      scheduleEvaluate();
    }
  };
  const onPointerDown = (ev?: WebEvent) => {
    overlayCheckDirty = true;
    const rawTarget = (ev as unknown as { target?: WebNode | null } | undefined)?.target;
    const clickedChat = resolveChatScrollFromNode(rawTarget);
    if (clickedChat && clickedChat !== preferredChatScroll) {
      preferredChatScroll = clickedChat;
      lastInteractedChatScroll = clickedChat;
      scheduleEvaluate();
    }
    // Keep retained tab switches refreshing Outline viewport highlight even when sticky bar is disabled.
    if (!isBridgeActive()) return;
    const targetEl =
      rawTarget && rawTarget.nodeType === 1
        ? (rawTarget as unknown as WebElement)
        : (rawTarget?.parentElement ?? null);
    if (targetEl && (targetEl === bar || bar.contains?.(targetEl))) {
      return;
    }
    if (!lastVisible && !hiddenByOverlay && !targetEl?.closest?.(POINTER_EVAL_TRIGGER_SELECTOR)) {
      return;
    }
    if (pointerDownTimer !== null) {
      clearTimeout(pointerDownTimer);
    }
    pointerDownTimer = setTimeout(() => {
      pointerDownTimer = null;
      if (isBridgeActive()) scheduleEvaluate();
    }, 45);
  };

  const attachListeners = () => {
    if (disposed || listenersAttached) return;
    listenersAttached = true;
    doc.addEventListener("scroll", onScrollOrResize, CAPTURE_PASSIVE_OPTS);
    doc.addEventListener("pointerdown", onPointerDown, CAPTURE_PASSIVE_OPTS);
    doc.addEventListener("focusin", onFocusIn, CAPTURE_PASSIVE_OPTS);
    doc.addEventListener("keyup", onKeyUp, CAPTURE_PASSIVE_OPTS);
    win.addEventListener("resize", onResize, PASSIVE_OPTS);

    if (typeof MutationObserver === "function" && doc.body) {
      observer = new MutationObserver((records) => {
        if (disposed || !isBridgeActive()) return;
        if (!hasRelevantMutation(records, bar, doc.body)) return;
        overlayCheckDirty = true;
        deckObserverDirty = true;
        scheduleMutationEvaluate();
      });
      observer.observe(doc.body, { childList: true, subtree: true });
    }
    deckObserverDirty = false;
    syncDeckAttrObserver();
  };

  const detachListeners = () => {
    clearPendingTimers();
    disconnectResizeObserver();
    disconnectDeckAttrObserver();
    deckObserverDirty = true;
    if (observer) {
      observer.disconnect();
      observer = null;
    }
    if (listenersAttached) {
      listenersAttached = false;
      doc.removeEventListener("scroll", onScrollOrResize, true);
      doc.removeEventListener("pointerdown", onPointerDown, true);
      doc.removeEventListener("focusin", onFocusIn, true);
      doc.removeEventListener("keyup", onKeyUp, true);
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
    cancelActiveVirtualSeek();
    detachListeners();
    clearAllFlashTimers();
    clearFallbackWebToast(doc);
    activeChatScroll = null;
    preferredChatScroll = null;
    lastInteractedChatScroll = null;
    lastVirtualizedStickyTurn = null;
    latestBridgeOutlineSnapshot = null;
    currentDomMessages = [];
    currentStickyIdx = -1;
    currentStickyTurnNumber = null;
    currentStickyTurnKey = null;
    lastVisible = false;
    bar.remove();
    const styleEl = doc.getElementById(STYLE_TAG_ID);
    if (styleEl) styleEl.remove();
    disposeNavigatorMotionStyles();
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
      overlayCheckDirty = true;
      config = nextConfig;
      latestBridgeOutlineSnapshot = nextConfig.outlineSnapshot ?? null;
      if (initialized) {
        syncActivation();
      }
    },
    dispose,
  };
}

const PCN_MOTION_STYLE_ID = "pcn-motion-styles";

const PCN_MOTION_CSS = `
@keyframes pcn-seg-stretch-a {
  0% { transform: scale3d(1, 1, 1); }
  38% { transform: scale3d(1.075, 0.955, 1); }
  100% { transform: scale3d(1, 1, 1); }
}
@keyframes pcn-seg-stretch-b {
  0% { transform: scale3d(1, 1, 1); }
  38% { transform: scale3d(1.075, 0.955, 1); }
  100% { transform: scale3d(1, 1, 1); }
}
[data-pcn-seg-pulse="a"], [data-pcnsegpulse="a"] {
  animation: pcn-seg-stretch-a 210ms cubic-bezier(0.22, 1, 0.36, 1) both;
}
[data-pcn-seg-pulse="b"], [data-pcnsegpulse="b"] {
  animation: pcn-seg-stretch-b 210ms cubic-bezier(0.22, 1, 0.36, 1) both;
}
[data-pcn-toc-rail="1"], [data-pcntocrail="1"] {
  transition: transform 200ms cubic-bezier(0.22, 1.12, 0.36, 1), height 200ms cubic-bezier(0.22, 1.12, 0.36, 1), opacity 150ms ease;
}
@keyframes pcn-check-pop {
  0% { transform: scale(0.7); opacity: 0.35; }
  65% { transform: scale(1.12); opacity: 1; }
  100% { transform: scale(1); opacity: 1; }
}
@keyframes pcn-copy-ring {
  0% { transform: scale(0.72); opacity: 0.55; }
  100% { transform: scale(1.48); opacity: 0; }
}
[data-pcn-copy-check="1"], [data-pcncopycheck="1"] {
  animation: pcn-check-pop 220ms cubic-bezier(0.22, 1.18, 0.36, 1) both;
}
[data-pcn-copy-ring="1"], [data-pcncopyring="1"] {
  animation: pcn-copy-ring 340ms cubic-bezier(0.16, 1, 0.3, 1) both;
}
[data-pcn-jump-btn="1"] [data-pcn-jump-arrow],
[data-pcnjumpbtn="1"] [data-pcnjumparrow] {
  transition: transform 180ms cubic-bezier(0.22, 1.2, 0.36, 1);
}
[data-pcn-jump-btn="1"]:hover [data-pcn-jump-arrow="up"],
[data-pcnjumpbtn="1"]:hover [data-pcnjumparrow="up"] {
  transform: translate3d(0, -2px, 0);
}
[data-pcn-jump-btn="1"]:hover [data-pcn-jump-arrow="down"],
[data-pcnjumpbtn="1"]:hover [data-pcnjumparrow="down"] {
  transform: translate3d(0, 2px, 0);
}
[data-pcn-jump-btn="1"]:active,
[data-pcnjumpbtn="1"]:active {
  transform: translate3d(0, 1px, 0) scale(0.96);
}
@keyframes pcn-skel-sheen {
  0% { transform: translate3d(-110%, 0, 0); }
  100% { transform: translate3d(130%, 0, 0); }
}
[data-pcn-skel="1"], [data-pcnskel="1"] {
  position: relative;
  overflow: hidden;
}
[data-pcn-skel="1"]::after, [data-pcnskel="1"]::after {
  content: "";
  position: absolute;
  inset: 0;
  background: linear-gradient(105deg, transparent 25%, rgba(148, 163, 184, 0.16) 50%, transparent 75%);
  animation: pcn-skel-sheen 1.4s cubic-bezier(0.22, 1, 0.36, 1) 2;
  pointer-events: none;
}
@media (prefers-reduced-motion: reduce) {
  [data-pcn-seg-thumb="1"], [data-pcnsegthumb="1"],
  [data-pcn-toc-rail="1"], [data-pcntocrail="1"],
  [data-pcn-jump-btn="1"] [data-pcn-jump-arrow],
  [data-pcnjumpbtn="1"] [data-pcnjumparrow] {
    transition: none !important;
  }
  [data-pcn-seg-pulse], [data-pcnsegpulse],
  [data-pcn-copy-check="1"], [data-pcncopycheck="1"],
  [data-pcn-copy-ring="1"], [data-pcncopyring="1"],
  [data-pcn-skel="1"]::after, [data-pcnskel="1"]::after {
    animation: none !important;
  }
}
`;

export function ensureNavigatorMotionStyles(): void {
  if (Platform.OS !== "web") return;
  const g = globalThis as unknown as { document?: WebDocument };
  const doc = g.document;
  if (!doc || typeof doc.getElementById !== "function" || typeof doc.createElement !== "function") {
    return;
  }
  if (doc.getElementById(PCN_MOTION_STYLE_ID)) return;
  const host = doc.head ?? doc.body;
  if (!host) return;
  const styleEl = doc.createElement("style");
  styleEl.id = PCN_MOTION_STYLE_ID;
  styleEl.setAttribute("data-pcn-ignore", "1");
  styleEl.setAttribute("data-pfd-ignore", "1");
  styleEl.setAttribute("data-ts-ignore", "1");
  styleEl.textContent = PCN_MOTION_CSS;
  host.appendChild(styleEl);
}

export function disposeNavigatorMotionStyles(): void {
  if (Platform.OS !== "web") return;
  const g = globalThis as unknown as { document?: WebDocument };
  g.document?.getElementById?.(PCN_MOTION_STYLE_ID)?.remove?.();
}
