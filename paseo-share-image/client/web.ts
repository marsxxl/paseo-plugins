import { Platform } from "react-native";
import type { TurnTargetHint } from "./turn-matcher";

// This plugin typechecks without the DOM library. Declare only what this module uses.
interface WebBlob {
  readonly size: number;
  readonly type: string;
}

interface WebAttr {
  readonly name: string;
  readonly value?: string;
}

interface WebRect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly width: number;
  readonly height: number;
}

interface WebStyleDecl {
  display: string;
  setProperty(name: string, value: string, priority?: string): void;
  removeProperty(name: string): void;
}

interface WebNode {
  readonly nodeType?: number;
  readonly nodeValue?: string | null;
  readonly textContent?: string | null;
  readonly id?: string;
  readonly parentElement?: WebElement | null;
  readonly childNodes?: ArrayLike<WebNode>;
  readonly attributes?: ArrayLike<WebAttr>;
  closest?(selector: string): WebElement | null;
}

interface WebElement extends WebNode {
  id: string;
  tagName: string;
  textContent: string | null;
  innerHTML: string;
  href?: string;
  download?: string;
  title?: string;
  isConnected?: boolean;
  scrollTop?: number;
  scrollHeight?: number;
  clientHeight?: number;
  parentElement: WebElement | null;
  firstElementChild: WebElement | null;
  nextElementSibling: WebElement | null;
  children: ArrayLike<WebElement>;
  style: WebStyleDecl;
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
  contains?(other: WebNode | null): boolean;
  closest(selector: string): WebElement | null;
  querySelector(selector: string): WebElement | null;
  querySelectorAll(selector: string): ArrayLike<WebElement>;
  getBoundingClientRect(): WebRect;
  appendChild(child: WebElement): WebElement;
  insertBefore(newNode: WebElement, referenceNode: WebElement | null): WebElement;
  click(): void;
  remove(): void;
}

interface WebEvent {
  readonly target: unknown;
  preventDefault(): void;
  stopPropagation(): void;
}

type WebEventListenerOptions = boolean | { capture?: boolean; passive?: boolean };

interface WebDocument {
  readonly body: WebElement | null;
  readonly head: WebElement | null;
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

interface WebMutationRecord {
  readonly type: string;
  readonly target: WebNode | null;
  readonly addedNodes?: ArrayLike<WebNode>;
  readonly removedNodes?: ArrayLike<WebNode>;
}

interface WebMutationObserver {
  observe(
    target: WebElement,
    options: { childList?: boolean; subtree?: boolean },
  ): void;
  disconnect(): void;
}

interface WebComputedStyle {
  readonly display?: string;
  readonly visibility?: string;
}

interface WebWindow {
  requestAnimationFrame?(cb: () => void): number;
  cancelAnimationFrame?(id: number): void;
  getComputedStyle?(el: WebElement): WebComputedStyle | null;
}

declare const Blob: {
  new (parts: readonly (Uint8Array | string)[], options?: { type?: string }): WebBlob;
};

declare const URL: {
  createObjectURL(blob: WebBlob): string;
  revokeObjectURL(url: string): void;
};

declare const ClipboardItem: {
  new (items: Record<string, WebBlob | Promise<WebBlob>>): unknown;
};

declare const navigator:
  | {
      clipboard?: {
        write?: (items: unknown[]) => Promise<void>;
      };
    }
  | undefined;

declare const document: WebDocument | undefined;
declare const window: WebWindow | undefined;
declare const MutationObserver:
  | (new (callback: (records: readonly WebMutationRecord[]) => void) => WebMutationObserver)
  | undefined;

const pendingRevokeTimers = new Map<ReturnType<typeof setTimeout>, string>();

export function isWebPlatform(): boolean {
  return Platform.OS === "web";
}

function isElementHiddenOrCollapsed(el: WebElement): boolean {
  if (el.isConnected === false) return true;
  let cur: WebElement | null = el;
  let depth = 0;
  while (cur && depth < 16) {
    if (cur.getAttribute("hidden") !== null || cur.getAttribute("aria-hidden") === "true") {
      return true;
    }
    const rawStyle = cur.getAttribute("style");
    if (
      rawStyle &&
      (/(?:^|;)\s*display\s*:\s*none\b/i.test(rawStyle) ||
        /(?:^|;)\s*visibility\s*:\s*hidden\b/i.test(rawStyle))
    ) {
      return true;
    }
    cur = cur.parentElement;
    depth += 1;
  }
  if (typeof window !== "undefined" && typeof window.getComputedStyle === "function") {
    try {
      const cs = window.getComputedStyle(el);
      if (cs && (cs.display === "none" || cs.visibility === "hidden")) {
        return true;
      }
    } catch {
      // ignore
    }
  }
  const rect = el.getBoundingClientRect();
  return rect.width <= 0 || rect.height <= 0;
}

/**
 * Checks whether a workspace's RetainedPanel deck entry is currently visible on screen.
 * Returns `null` on native or when no matching deck entry exists in the DOM.
 */
export function isWorkspaceDeckVisibleInDom(
  workspaceId: string | null | undefined,
): boolean | null {
  if (Platform.OS !== "web" || !workspaceId || typeof document === "undefined" || !document) {
    return null;
  }
  const targetWsId = workspaceId.trim();
  if (!targetWsId) return null;
  const decks = Array.from(document.querySelectorAll(DECK_SELECTOR));
  if (decks.length === 0) return null;
  let foundAny = false;
  for (const deck of decks) {
    if (parseWorkspaceIdFromDeck(deck) === targetWsId) {
      foundAny = true;
      if (!isElementHiddenOrCollapsed(deck)) {
        return true;
      }
    }
  }
  return foundAny ? false : null;
}

/**
 * Checks whether an element with the given DOM id (`nativeID` in React Native Web)
 * is currently mounted and visibly laid out on screen. Always returns `true` on native.
 */
export function isElementVisibleInDom(elementId: string | null | undefined): boolean {
  if (Platform.OS !== "web") return true;
  if (!elementId || typeof document === "undefined" || !document) return false;
  const el = document.getElementById(elementId);
  if (!el) return false;
  return !isElementHiddenOrCollapsed(el);
}

/**
 * Schedules a callback after two animation frames (after React commit + layout paint),
 * returning a cancel handle.
 */
export function scheduleAfterPaint(cb: () => void): () => void {
  if (Platform.OS !== "web" || typeof window === "undefined" || !window.requestAnimationFrame) {
    const timer = setTimeout(cb, 16);
    return () => clearTimeout(timer);
  }
  let raf1: number | null = null;
  let raf2: number | null = null;
  let canceled = false;
  raf1 = window.requestAnimationFrame(() => {
    raf1 = null;
    if (canceled) return;
    if (window.requestAnimationFrame) {
      raf2 = window.requestAnimationFrame(() => {
        raf2 = null;
        if (!canceled) cb();
      });
    } else {
      cb();
    }
  });
  return () => {
    canceled = true;
    if (raf1 !== null && window.cancelAnimationFrame) {
      window.cancelAnimationFrame(raf1);
      raf1 = null;
    }
    if (raf2 !== null && window.cancelAnimationFrame) {
      window.cancelAnimationFrame(raf2);
      raf2 = null;
    }
  };
}

export function createPngObjectUrl(bytes: Uint8Array): string | null {
  if (Platform.OS !== "web") return null;
  if (typeof Blob === "undefined" || typeof URL === "undefined") return null;
  try {
    const blob = new Blob([bytes], { type: "image/png" });
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}

export function revokeObjectUrl(url: string | null | undefined): void {
  if (!url || Platform.OS !== "web") return;
  if (!url.startsWith("blob:")) return;
  try {
    URL.revokeObjectURL(url);
  } catch {
    // ignore
  }
}

export function disposeWebExportTimers(): void {
  for (const [timer, url] of pendingRevokeTimers.entries()) {
    clearTimeout(timer);
    revokeObjectUrl(url);
  }
  pendingRevokeTimers.clear();
}

export async function copyPngBytesInBrowser(bytes: Uint8Array): Promise<boolean> {
  if (Platform.OS !== "web") return false;
  if (
    typeof navigator === "undefined" ||
    !navigator?.clipboard?.write ||
    typeof ClipboardItem === "undefined" ||
    typeof Blob === "undefined"
  ) {
    return false;
  }
  try {
    const blob = new Blob([bytes], { type: "image/png" });
    await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
    return true;
  } catch {
    return false;
  }
}

export interface BrowserClipboardCopyResult {
  readonly copied: boolean;
  readonly bytes: Uint8Array | null;
  readonly renderError?: unknown;
}

/**
 * Copies a lazily-rendered PNG to the browser clipboard while preserving user-activation
 * gesture across Safari, Chrome, Edge, Electron, Windows, and remote hosts by passing a
 * `Promise<Blob>` synchronously into `new ClipboardItem({ "image/png": blobPromise })`
 * before any `await`. Reuses `cachedBytes` synchronously when inputs have not changed,
 * invokes `getBytes` at most once (zero double-render), and gracefully falls back only if
 * `ClipboardItem` Promise syntax is unsupported.
 */
export function copyPngPromiseInBrowser(
  getBytes: () => Promise<Uint8Array | null>,
  cachedBytes?: Uint8Array | null,
): Promise<BrowserClipboardCopyResult> {
  if (Platform.OS !== "web") {
    return Promise.resolve({ copied: false, bytes: cachedBytes ?? null });
  }

  const hasClipboardApi =
    typeof navigator !== "undefined" &&
    typeof navigator?.clipboard?.write === "function" &&
    typeof ClipboardItem !== "undefined" &&
    typeof Blob !== "undefined";

  if (cachedBytes) {
    if (!hasClipboardApi) {
      return Promise.resolve({ copied: false, bytes: cachedBytes });
    }
    try {
      const blob = new Blob([cachedBytes], { type: "image/png" });
      const writePromise = navigator.clipboard!.write!([
        new ClipboardItem({ "image/png": blob }),
      ]);
      return writePromise.then(
        () => ({ copied: true, bytes: cachedBytes }),
        () => ({ copied: false, bytes: cachedBytes }),
      );
    } catch {
      return Promise.resolve({ copied: false, bytes: cachedBytes });
    }
  }

  let rawBytesPromise: Promise<Uint8Array | null>;
  try {
    rawBytesPromise = getBytes();
  } catch (err) {
    return Promise.resolve({ copied: false, bytes: null, renderError: err });
  }

  let renderError: unknown = undefined;
  let hasRenderError = false;
  let resolvedBytes: Uint8Array | null = null;
  const settledBytesPromise = rawBytesPromise.then(
    (bytes) => {
      resolvedBytes = bytes;
      return bytes;
    },
    (err) => {
      hasRenderError = true;
      renderError = err;
      return null;
    },
  );

  if (!hasClipboardApi) {
    return settledBytesPromise.then((bytes) =>
      hasRenderError
        ? { copied: false, bytes: null, renderError }
        : { copied: false, bytes },
    );
  }

  const blobPromise: Promise<WebBlob> = settledBytesPromise.then((bytes) => {
    if (hasRenderError) {
      throw renderError instanceof Error ? renderError : new Error("Render failed");
    }
    if (!bytes) {
      throw new Error("Empty PNG bytes");
    }
    return new Blob([bytes], { type: "image/png" });
  });
  // Avoid unhandled rejections if `new ClipboardItem(...)` throws synchronously before attaching a consumer.
  blobPromise.catch(() => undefined);

  let writePromise: Promise<void> | null = null;
  let promiseSyntaxUnsupportedSync = false;
  try {
    const item = new ClipboardItem({ "image/png": blobPromise });
    writePromise = navigator.clipboard!.write!([item]);
  } catch {
    promiseSyntaxUnsupportedSync = true;
  }

  if (writePromise) {
    return writePromise.then(
      () => ({ copied: true, bytes: resolvedBytes }),
      async (clipErr) => {
        const bytes = await settledBytesPromise;
        if (hasRenderError) {
          return { copied: false, bytes: null, renderError };
        }
        if (!bytes) {
          return { copied: false, bytes: null };
        }
        // Only retry with resolved Blob when ClipboardItem Promise syntax itself threw TypeError.
        if (clipErr instanceof TypeError) {
          const retryOk = await copyPngBytesInBrowser(bytes);
          if (retryOk) {
            return { copied: true, bytes };
          }
        }
        return { copied: false, bytes };
      },
    );
  }

  return settledBytesPromise.then(async (bytes) => {
    if (hasRenderError) {
      return { copied: false, bytes: null, renderError };
    }
    if (!bytes) {
      return { copied: false, bytes: null };
    }
    if (promiseSyntaxUnsupportedSync) {
      const retryOk = await copyPngBytesInBrowser(bytes);
      if (retryOk) {
        return { copied: true, bytes };
      }
    }
    return { copied: false, bytes };
  });
}

export function downloadPngBytesInBrowser(bytes: Uint8Array, filename: string): boolean {
  if (Platform.OS !== "web") return false;
  if (typeof document === "undefined" || !document?.body || typeof Blob === "undefined") {
    return false;
  }
  const url = createPngObjectUrl(bytes);
  if (!url) return false;
  try {
    const link = document.createElement("a");
    link.href = url;
    link.download = filename.endsWith(".png") ? filename : `${filename}.png`;
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    link.remove();
    const timer = setTimeout(() => {
      pendingRevokeTimers.delete(timer);
      revokeObjectUrl(url);
    }, 10_000);
    pendingRevokeTimers.set(timer, url);
    return true;
  } catch {
    revokeObjectUrl(url);
    return false;
  }
}

// ============================================================================
// Desktop / Web Turn Footer Quick Share Buttons Bridge
// ============================================================================

const TURN_BRIDGE_SINGLETON_KEY = Symbol.for("paseo.share-image.turn-actions.web");
const TURN_STYLE_TAG_ID = "psi-turn-actions-styles";
const TURN_ACTIONS_ATTR = "data-psi-turn-actions";
const TURN_ACTION_BTN_ATTR = "data-psi-action";
const CHAT_SCROLL_SELECTOR = '[data-testid="agent-chat-scroll"]';
const TURN_FOOTER_SELECTOR = '[data-testid="turn-footer"]';
const WORKING_INDICATOR_SELECTOR = '[data-testid="turn-working-indicator"]';
const TIMING_LABEL_SELECTOR = '[data-testid="turn-footer-timing-label"]';
const ASSISTANT_MSG_SELECTOR = '[data-testid="assistant-message"]';
const USER_MSG_SELECTOR = '[data-testid="user-message"]';
const DECK_SELECTOR = '[data-testid^="workspace-deck-entry-"]';
const SUBAGENT_PANEL_SELECTOR = '[data-testid="provider-subagent-panel"]';
const EXCLUDED_SCROLL_ANCESTOR_SELECTOR = [
  SUBAGENT_PANEL_SELECTOR,
  '[data-testid*="subagent"]',
  '[data-ptb-chat-embed="1"]',
  "[data-ptb-root]",
  '[role="dialog"]',
  '[aria-modal="true"]',
  '[role="menu"]',
  '[role="listbox"]',
  '[data-testid*="popover"]',
  '[data-testid*="modal"]',
  '[data-testid^="sidebar-"]',
  '[data-testid="workspace-explorer-sidebar"]',
].join(", ");
const EXCLUDED_NESTED_IN_CHAT_SELECTOR = [
  EXCLUDED_SCROLL_ANCESTOR_SELECTOR,
  '[data-testid*="drawer"]',
].join(", ");
const SELECTED_WORKSPACE_TAB_SELECTOR = [
  '[data-testid^="workspace-tab-"]:not([data-testid^="workspace-tab-modified-"])[aria-selected="true"]',
  '[data-testid^="workspace-tab-"]:not([data-testid^="workspace-tab-modified-"])[data-state="active"]',
].join(", ");
const AGENT_TAB_EXACT_PREFIX = "workspace-tab-agent_";
const WORKSPACE_TAB_PREFIX = "workspace-tab-";
const NON_AGENT_TAB_PREFIX_RE =
  /^(?:terminal|file|panel|plugin|diff|browser|preview|settings|search|git|explorer)(?:[_:-]|$)/i;
const DECK_PREFIX = "workspace-deck-entry-";
const SCAN_THROTTLE_MS = 200;
const COPIED_RESET_MS = 1_500;

const ICON_IMAGE_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/></svg>';

const ICON_MARKDOWN_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/></svg>';

const ICON_CHECK_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';

type WebSingletonRegistry = Record<symbol, (() => void) | undefined>;

export interface TurnFooterThemeColors {
  readonly foreground: string;
  readonly foregroundMuted: string;
  readonly surface2: string;
  readonly statusSuccess: string;
}

export interface TurnFooterActionPayload {
  readonly agentId: string | null;
  readonly agentIdExact?: boolean;
  readonly tabId?: string | null;
  readonly workspaceId: string | null;
  readonly targetTurn: TurnTargetHint;
}

export interface TurnFooterWebConfig {
  readonly enabled: boolean;
  readonly themeColors?: TurnFooterThemeColors;
}

export interface TurnFooterWebCallbacks {
  readonly onShareTurnImage: (payload: TurnFooterActionPayload) => void | Promise<void>;
  readonly onCopyTurnMarkdown: (payload: TurnFooterActionPayload) => Promise<boolean>;
}

export interface TurnFooterWebBridge {
  updateConfig(config: TurnFooterWebConfig): void;
  dispose(): void;
}

function buildTurnActionCss(theme?: TurnFooterThemeColors): string {
  const muted = theme?.foregroundMuted ?? "rgba(128, 128, 128, 0.78)";
  const fg = theme?.foreground ?? "inherit";
  const hoverBg = theme?.surface2 ?? "rgba(128, 128, 128, 0.12)";
  const success = theme?.statusSuccess ?? "#16a34a";

  return `
[${TURN_ACTIONS_ATTR}="1"] {
  display: inline-flex;
  flex-direction: row;
  align-items: center;
  height: 24px;
  gap: 4px;
  flex-shrink: 0;
  user-select: none;
  -webkit-user-select: none;
}
[${TURN_ACTIONS_ATTR}="1"] .psi-turn-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  padding: 4px;
  margin: 0;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: ${muted};
  cursor: pointer;
  line-height: 1;
  transition: color 120ms ease, background-color 120ms ease, opacity 120ms ease;
  box-sizing: border-box;
  outline: none;
}
[${TURN_ACTIONS_ATTR}="1"] .psi-turn-btn:hover {
  color: ${fg};
  background-color: ${hoverBg};
}
[${TURN_ACTIONS_ATTR}="1"] .psi-turn-btn:focus-visible {
  color: ${fg};
  box-shadow: 0 0 0 1.5px ${fg};
}
[${TURN_ACTIONS_ATTR}="1"] .psi-turn-btn:active {
  opacity: 0.72;
}
[${TURN_ACTIONS_ATTR}="1"] .psi-turn-btn[data-busy="1"] {
  opacity: 0.5;
  cursor: wait;
}
[${TURN_ACTIONS_ATTR}="1"] .psi-turn-btn[data-copied="1"] {
  color: ${success};
}
[${TURN_ACTIONS_ATTR}="1"] .psi-turn-btn svg {
  display: block;
  width: 14px;
  height: 14px;
  pointer-events: none;
}
`;
}

function ensureTurnStyles(doc: WebDocument, theme?: TurnFooterThemeColors): void {
  const host = doc.head ?? doc.body;
  if (!host) return;
  let styleEl = doc.getElementById(TURN_STYLE_TAG_ID);
  const nextCss = buildTurnActionCss(theme);
  if (styleEl) {
    if (styleEl.textContent !== nextCss) {
      styleEl.textContent = nextCss;
    }
    return;
  }
  styleEl = doc.createElement("style");
  styleEl.id = TURN_STYLE_TAG_ID;
  styleEl.setAttribute("data-ts-ignore", "1");
  styleEl.setAttribute("data-pfd-ignore", "1");
  styleEl.textContent = nextCss;
  host.appendChild(styleEl);
}

function createTurnActionsElement(doc: WebDocument): WebElement {
  const wrapper = doc.createElement("div");
  wrapper.setAttribute(TURN_ACTIONS_ATTR, "1");
  wrapper.setAttribute("data-ts-ignore", "1");
  wrapper.setAttribute("data-pfd-ignore", "1");

  const imgBtn = doc.createElement("button");
  imgBtn.setAttribute("type", "button");
  imgBtn.setAttribute("class", "psi-turn-btn");
  imgBtn.setAttribute(TURN_ACTION_BTN_ATTR, "share-image");
  imgBtn.setAttribute("aria-label", "分享该轮为图片");
  imgBtn.setAttribute("title", "分享该轮为图片");
  imgBtn.innerHTML = ICON_IMAGE_SVG;

  const mdBtn = doc.createElement("button");
  mdBtn.setAttribute("type", "button");
  mdBtn.setAttribute("class", "psi-turn-btn");
  mdBtn.setAttribute(TURN_ACTION_BTN_ATTR, "copy-markdown");
  mdBtn.setAttribute("aria-label", "复制该轮为 Markdown");
  mdBtn.setAttribute("title", "复制该轮为 Markdown");
  mdBtn.innerHTML = ICON_MARKDOWN_SVG;

  wrapper.appendChild(imgBtn);
  wrapper.appendChild(mdBtn);
  return wrapper;
}

const INJECTED_PLUGIN_ID_PREFIXES = [
  "pfd-",
  "pcn-",
  "psi-",
  "ptb-",
  "paseo-cindy-ui-",
  "paseo-theme-studio-",
  "pwp-",
] as const;
const INJECTED_PLUGIN_OVERLAY_ATTRS = new Set<string>([
  TURN_ACTIONS_ATTR,
  TURN_ACTION_BTN_ATTR,
  "data-pfd-table-bar",
  "data-pfd-toolbar",
  "data-pfd-frame",
  "data-ts-rail",
  "data-ts-tip",
  "data-ts-hint",
  "data-ts-desc",
  "data-ts-default",
  "data-ts-ghost",
  "data-ts-loader-overlay",
]);

/**
 * Matches only genuine plugin-injected overlay/toolbar/button containers so in-place
 * decorators stamped onto native message elements (`data-pfd-chip`, `data-pfd-path`,
 * `data-pfd-source`, `data-pfd-copied`, `data-pcn-flash`, `data-ts-part`)
 * never get stripped during text extraction or blind the MutationObserver.
 */
function isInjectedPluginOverlayElement(node: WebNode): boolean {
  const id = node.id;
  if (id) {
    if (id === TURN_STYLE_TAG_ID) return true;
    for (let i = 0; i < INJECTED_PLUGIN_ID_PREFIXES.length; i += 1) {
      if (id.startsWith(INJECTED_PLUGIN_ID_PREFIXES[i])) {
        return true;
      }
    }
  }
  const attrs = node.attributes;
  if (!attrs) return false;
  for (let i = 0; i < attrs.length; i += 1) {
    const attr = attrs[i];
    const name = attr.name;
    if (INJECTED_PLUGIN_OVERLAY_ATTRS.has(name)) {
      return true;
    }
    if (
      (name === "data-pfd-ignore" || name === "data-pcn-ignore") &&
      (attr.value === undefined || attr.value === "1" || attr.value === "")
    ) {
      return true;
    }
  }
  return false;
}

function isIgnoredNode(node: WebNode | null | undefined, body: WebElement | null): boolean {
  if (!node) return true;
  if (node.id === TURN_STYLE_TAG_ID) return true;
  const start: WebNode | null = node.nodeType === 1 ? node : (node.parentElement ?? null);
  if (!start) return true;
  if (start.id === TURN_STYLE_TAG_ID) return true;
  if (start.closest?.(`[${TURN_ACTIONS_ATTR}="1"]`)) return true;

  let cur: WebNode | null | undefined = start;
  let depth = 0;
  while (cur && cur !== body && depth < 5) {
    if (cur.id === TURN_STYLE_TAG_ID || isInjectedPluginOverlayElement(cur)) {
      return true;
    }
    cur = cur.parentElement;
    depth += 1;
  }
  return false;
}

const PROSE_NOISE_SELECTOR =
  '.enrm-text, [data-bcblock], pre, code, [data-testid="terminal-surface"], [data-testid^="sidebar-"], [data-testid="workspace-explorer-sidebar"], [data-testid^="chat-outline-"], [role="dialog"], [aria-modal="true"], [data-testid="app-toast-message"]';
const RELEVANT_CHAT_NODE_SELECTOR = `${CHAT_SCROLL_SELECTOR}, ${TURN_FOOTER_SELECTOR}, ${WORKING_INDICATOR_SELECTOR}, ${DECK_SELECTOR}`;

function isRelevantElementForFooters(node: WebNode): boolean {
  if (node.nodeType !== 1) return false;
  const el = node as unknown as WebElement;
  // Fast reject streaming markdown prose, code highlights, terminal output, and sidebar/explorer updates.
  if (el.closest?.(PROSE_NOISE_SELECTOR)) return false;
  if (el.closest?.(TURN_FOOTER_SELECTOR) || el.closest?.(WORKING_INDICATOR_SELECTOR)) return true;
  if (el.getAttribute?.("data-testid") === "turn-footer" || el.getAttribute?.("data-testid") === "turn-working-indicator") {
    return true;
  }
  return Boolean(el.querySelector?.(RELEVANT_CHAT_NODE_SELECTOR));
}

function hasRelevantChildListMutation(
  records: readonly WebMutationRecord[],
  body: WebElement | null,
): boolean {
  for (let i = 0; i < records.length; i += 1) {
    const rec = records[i];
    if (rec.type !== "childList") continue;
    const target = rec.target;
    if (!target) continue;
    if (target !== body && isIgnoredNode(target, body)) continue;
    if (target !== body && target.closest?.(PROSE_NOISE_SELECTOR)) continue;

    const targetEl = target.nodeType === 1 ? (target as unknown as WebElement) : null;
    if (targetEl && (targetEl.closest?.(TURN_FOOTER_SELECTOR) || targetEl.closest?.(WORKING_INDICATOR_SELECTOR))) {
      return true;
    }

    const added = rec.addedNodes;
    if (added) {
      for (let j = 0; j < added.length; j += 1) {
        const n = added[j];
        if (n.nodeType === 1 && !isIgnoredNode(n, body) && isRelevantElementForFooters(n)) {
          return true;
        }
      }
    }

    const removed = rec.removedNodes;
    if (removed) {
      for (let j = 0; j < removed.length; j += 1) {
        const n = removed[j];
        if (n.nodeType === 1 && !isIgnoredNode(n, body) && isRelevantElementForFooters(n)) {
          return true;
        }
      }
    }
  }
  return false;
}

function parseWorkspaceIdFromDeck(deck: WebElement | null): string | null {
  if (!deck) return null;
  const testId = deck.getAttribute("data-testid") ?? "";
  if (!testId.startsWith(DECK_PREFIX)) return null;
  const rest = testId.slice(DECK_PREFIX.length).trim();
  if (!rest) return null;
  const colonIdx = rest.indexOf(":");
  const wsId = colonIdx >= 0 ? rest.slice(colonIdx + 1).trim() : rest;
  return wsId || null;
}

function isExcludedChatScroll(chatScroll: WebElement): boolean {
  if (chatScroll.closest(EXCLUDED_SCROLL_ANCESTOR_SELECTOR)) {
    return true;
  }
  if (chatScroll.parentElement?.closest(CHAT_SCROLL_SELECTOR)) {
    return true;
  }
  return false;
}

function belongsDirectlyToChatScroll(el: WebElement, chatScroll: WebElement): boolean {
  if (el.closest(CHAT_SCROLL_SELECTOR) !== chatScroll) {
    return false;
  }
  const nestedExcluded = el.closest(EXCLUDED_NESTED_IN_CHAT_SELECTOR);
  if (nestedExcluded) {
    if (nestedExcluded === chatScroll || chatScroll.contains?.(nestedExcluded)) {
      return false;
    }
  }
  return true;
}

interface ParsedTabAgentId {
  readonly agentId: string;
  readonly tabId: string;
  readonly exact: boolean;
}

function parseAgentIdFromTabTestId(testId: string): ParsedTabAgentId | null {
  if (!testId.startsWith(WORKSPACE_TAB_PREFIX)) return null;
  const rawSuffix = testId.slice(WORKSPACE_TAB_PREFIX.length).trim();
  if (!rawSuffix) return null;
  if (testId.startsWith(AGENT_TAB_EXACT_PREFIX)) {
    const id = testId.slice(AGENT_TAB_EXACT_PREFIX.length).trim();
    return id ? { agentId: id, tabId: rawSuffix, exact: true } : null;
  }
  if (NON_AGENT_TAB_PREFIX_RE.test(rawSuffix)) return null;
  if (rawSuffix.startsWith("agent:") || rawSuffix.startsWith("agent-")) {
    const stripped = rawSuffix.slice(6).trim();
    return stripped ? { agentId: stripped, tabId: rawSuffix, exact: true } : null;
  }
  return { agentId: rawSuffix, tabId: rawSuffix, exact: false };
}

function resolveAgentIdForChatScroll(
  chatScroll: WebElement,
  deck: WebElement | null,
  body: WebElement | null,
): ParsedTabAgentId | null {
  const scrollRect = chatScroll.getBoundingClientRect();
  const stopAt = deck ?? body;
  let cur: WebElement | null = chatScroll.parentElement;
  let hops = 0;

  while (cur && hops < 18) {
    const selectedTabs = Array.from(cur.querySelectorAll(SELECTED_WORKSPACE_TAB_SELECTOR))
      .filter((tab) => !tab.closest(EXCLUDED_SCROLL_ANCESTOR_SELECTOR))
      .map((tab) => ({
        tab,
        parsed: parseAgentIdFromTabTestId(tab.getAttribute("data-testid") ?? ""),
      }))
      .filter((entry): entry is { tab: WebElement; parsed: ParsedTabAgentId } => entry.parsed !== null);

    if (selectedTabs.length === 1) {
      return selectedTabs[0].parsed;
    } else if (selectedTabs.length > 1) {
      // Split-pane workspace: choose the selected agent tab aligned with this chat scroll
      // on both X (side-by-side splits) and Y (top/bottom stacked splits).
      let best: ParsedTabAgentId | null = null;
      let bestTier = Number.POSITIVE_INFINITY;
      let bestPrimary = Number.POSITIVE_INFINITY;
      let bestSecondary = Number.POSITIVE_INFINITY;
      const scrollCenterX = (scrollRect.left + scrollRect.right) / 2;
      const scrollCenterY = (scrollRect.top + scrollRect.bottom) / 2;
      for (const { tab, parsed } of selectedTabs) {
        const r = tab.getBoundingClientRect();
        const centerX = (r.left + r.right) / 2;
        const centerY = (r.top + r.bottom) / 2;
        const insideX = centerX >= scrollRect.left - 24 && centerX <= scrollRect.right + 24;
        const dx = insideX
          ? Math.abs(r.left - scrollRect.left)
          : Math.abs(centerX - scrollCenterX);
        const yOverlap = r.bottom > scrollRect.top && r.top < scrollRect.bottom;
        const isBelowPane = r.top >= scrollRect.bottom - 8;

        let tier: number;
        let primary: number;
        let secondary: number;
        if (insideX && r.top <= scrollRect.top + 24 && !isBelowPane) {
          // Tab header directly above (or overlapping top edge of) this pane.
          tier = 0;
          primary = Math.max(0, scrollRect.top - r.bottom);
          secondary = dx;
        } else if (insideX && yOverlap && !isBelowPane) {
          // Tab inside the vertical bounds of this pane.
          tier = 1;
          primary = Math.abs(r.top - scrollRect.top);
          secondary = dx;
        } else if (insideX) {
          // Horizontally aligned but strictly below this pane (belongs to a lower stacked pane).
          tier = 2;
          primary = Math.max(0, r.top - scrollRect.bottom);
          secondary = dx;
        } else if (yOverlap) {
          // Side-rail tab overlapping vertically with this pane.
          tier = 3;
          primary = dx;
          secondary = Math.abs(centerY - scrollCenterY);
        } else {
          // Different column and non-overlapping vertically.
          tier = 4;
          primary = dx;
          secondary = Math.abs(centerY - scrollCenterY);
        }

        if (
          tier < bestTier ||
          (tier === bestTier && primary < bestPrimary) ||
          (tier === bestTier && primary === bestPrimary && secondary < bestSecondary) ||
          (tier === bestTier &&
            primary === bestPrimary &&
            secondary === bestSecondary &&
            parsed.exact &&
            !best?.exact)
        ) {
          bestTier = tier;
          bestPrimary = primary;
          bestSecondary = secondary;
          best = parsed;
        }
      }
      if (best) return best;
    }

    if (cur === stopAt) break;
    cur = cur.parentElement;
    hops += 1;
  }

  return null;
}

const BLOCK_TEXT_TAGS = new Set([
  "ADDRESS",
  "ARTICLE",
  "ASIDE",
  "BLOCKQUOTE",
  "DD",
  "DETAILS",
  "DIALOG",
  "DIV",
  "DL",
  "DT",
  "FIELDSET",
  "FIGCAPTION",
  "FIGURE",
  "FOOTER",
  "FORM",
  "H1",
  "H2",
  "H3",
  "H4",
  "H5",
  "H6",
  "HEADER",
  "HR",
  "LI",
  "MAIN",
  "NAV",
  "OL",
  "P",
  "PRE",
  "SECTION",
  "SUMMARY",
  "TABLE",
  "TBODY",
  "TD",
  "TFOOT",
  "TH",
  "THEAD",
  "TR",
  "UL",
]);

const SKIP_TEXT_TAGS = new Set([
  "SCRIPT",
  "STYLE",
  "NOSCRIPT",
  "SVG",
  "PATH",
  "TEMPLATE",
  "MATH",
  "ANNOTATION",
  "ANNOTATION-XML",
]);

const SKIP_TEXT_TESTIDS = new Set([
  "turn-footer",
  "turn-footer-timing-label",
  "turn-working-indicator",
  "code-copy-button",
  "copy-button",
]);

const DEFAULT_SNIPPET_NON_WS_BUDGET = 420;
const MAX_SNIPPET_RAW_CHARS = 2_400;
const MAX_EXTRACTED_DOM_DEPTH = 64;

/**
 * O(1) top-down exclusion check matching `EXCLUDED_NESTED_IN_CHAT_SELECTOR`
 * so `extractStructuredElementText` never calls `el.closest(...)` on every descendant span.
 */
function isExcludedNestedElement(el: WebElement, testId: string): boolean {
  if (el.getAttribute("aria-modal") === "true") return true;
  if (el.getAttribute("data-ptb-chat-embed") === "1" || el.getAttribute("data-ptb-root") !== null) {
    return true;
  }
  const role = el.getAttribute("role");
  if (role === "dialog" || role === "menu" || role === "listbox") return true;
  if (testId) {
    if (
      testId === "provider-subagent-panel" ||
      testId === "workspace-explorer-sidebar" ||
      testId.startsWith("sidebar-") ||
      testId.includes("subagent") ||
      testId.includes("popover") ||
      testId.includes("modal") ||
      testId.includes("drawer")
    ) {
      return true;
    }
  }
  return false;
}

function countNonWhitespaceChars(text: string): number {
  let count = 0;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code > 32 && code !== 160) {
      count += 1;
    }
  }
  return count;
}

/**
 * Fast, bounded directional text extraction from a message element.
 * Walks forward (`head`) or backward (`tail`) with O(1) top-down pruning and stops
 * once enough readable text has been gathered for a 160-char snippet, avoiding
 * full-DOM scans and per-node `closest()` calls on long turns.
 */
function extractStructuredElementText(
  root: WebElement,
  options: { direction?: "head" | "tail"; maxNonWsChars?: number; maxRawChars?: number } = {},
): string {
  const isTail = options.direction === "tail";
  const maxNonWs = options.maxNonWsChars ?? DEFAULT_SNIPPET_NON_WS_BUDGET;
  const maxRaw = options.maxRawChars ?? MAX_SNIPPET_RAW_CHARS;
  const parts: string[] = [];
  let nonWsCount = 0;
  let rawCount = 0;

  const reachedBudget = () => nonWsCount >= maxNonWs || rawCount >= maxRaw;

  const pushText = (val: string) => {
    if (!val || reachedBudget()) return;
    const remainingRaw = maxRaw - rawCount;
    const chunk =
      val.length > remainingRaw
        ? isTail
          ? val.slice(val.length - remainingRaw)
          : val.slice(0, remainingRaw)
        : val;
    if (!chunk) return;
    parts.push(chunk);
    rawCount += chunk.length;
    nonWsCount += countNonWhitespaceChars(chunk);
  };

  const walk = (node: WebNode, depth: number): void => {
    if (depth > MAX_EXTRACTED_DOM_DEPTH || reachedBudget()) {
      return;
    }
    if (node.nodeType === 3) {
      const val = node.nodeValue ?? node.textContent ?? "";
      if (val) pushText(val);
      return;
    }
    if (node.nodeType !== 1) return;

    const el = node as unknown as WebElement;
    const tag = (el.tagName || "").toUpperCase();
    if (SKIP_TEXT_TAGS.has(tag)) return;
    const cls = el.getAttribute("class") ?? "";
    if (/\bkatex-mathml\b/.test(cls)) return;
    if (el.getAttribute("role") === "math") {
      const mathSource = (el.getAttribute("data-math-source") ?? "").trim();
      if (mathSource) {
        pushText(mathSource);
        return;
      }
    }
    if (el.getAttribute("aria-hidden") === "true") return;
    if (isInjectedPluginOverlayElement(el)) return;

    const testId = el.getAttribute("data-testid") ?? "";
    if (testId && SKIP_TEXT_TESTIDS.has(testId)) return;
    if (el !== root && isExcludedNestedElement(el, testId)) return;

    // Skip toolbar/copy chrome buttons inside code headers or message footers.
    if (tag === "BUTTON") {
      return;
    }

    if (tag === "BR") {
      parts.push("\n");
      rawCount += 1;
      return;
    }

    const isBlock = BLOCK_TEXT_TAGS.has(tag);
    if (isBlock && parts.length > 0) {
      parts.push("\n");
      rawCount += 1;
    }

    const children = el.childNodes;
    if (children && children.length > 0) {
      if (isTail) {
        for (let i = children.length - 1; i >= 0; i -= 1) {
          walk(children[i], depth + 1);
          if (reachedBudget()) break;
        }
      } else {
        for (let i = 0; i < children.length; i += 1) {
          walk(children[i], depth + 1);
          if (reachedBudget()) break;
        }
      }
    } else if (el.textContent) {
      pushText(el.textContent);
    }

    if (isBlock && parts.length > 0) {
      parts.push("\n");
      rawCount += 1;
    }
  };

  walk(root, 0);
  return isTail ? parts.reverse().join("") : parts.join("");
}

const TRAILING_CLOCK_BODY =
  "(?:\\b(?:today|yesterday)\\b(?:\\s+at\\b|,)?|今天|昨天)?\\s*(?:上午|下午)?\\s*((?:[01]?\\d|2[0-3]):[0-5]\\d)(?::[0-5]\\d)?(?:\\s*[AP]M)?";
const TRAILING_CLOCK_RE = new RegExp(
  `(?:(?:\\r?\\n)+[ \\t]*|[ \\t]{2,}|[ \\t]*[·•|][ \\t]*)${TRAILING_CLOCK_BODY}[ \\t]*$`,
  "i",
);

function extractUserPromptAndTime(raw: string): { text: string; timeHint: string | null } {
  const trimmed = raw.trim();
  if (!trimmed) return { text: "", timeHint: null };
  // Only strip trailing timestamps cleanly separated from the prompt (own line, multi-space,
  // or bullet/pipe separator) so inline times ("Meet at 14:30") and bare time prompts ("14:30") stay intact.
  const timeMatch = trimmed.match(TRAILING_CLOCK_RE);
  if (timeMatch) {
    const cleaned = trimmed.slice(0, timeMatch.index).replace(/\s+/g, " ").trim();
    if (cleaned) {
      return { text: cleaned, timeHint: timeMatch[1] ?? null };
    }
  }
  return { text: trimmed.replace(/\s+/g, " ").trim(), timeHint: null };
}

function cleanAssistantText(raw: string): string {
  return raw.replace(/\s+/g, " ").trim();
}

function measureScrollState(chatScroll: WebElement): {
  isAtBottom: boolean | null;
  scrollRatio: number | null;
} {
  const candidates: WebElement[] = [chatScroll];
  if (chatScroll.firstElementChild) {
    candidates.push(chatScroll.firstElementChild);
  }
  if (chatScroll.parentElement) {
    candidates.push(chatScroll.parentElement);
  }

  for (const el of candidates) {
    if (
      typeof el.scrollHeight === "number" &&
      typeof el.clientHeight === "number" &&
      typeof el.scrollTop === "number" &&
      el.clientHeight > 40
    ) {
      const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
      if (maxScroll > 20 || el === chatScroll) {
        const distFromBottom = maxScroll - el.scrollTop;
        const isAtBottom = distFromBottom <= 120;
        const scrollRatio =
          maxScroll > 20 ? Math.max(0, Math.min(1, el.scrollTop / maxScroll)) : 1;
        if (maxScroll > 20) {
          return { isAtBottom, scrollRatio };
        }
      }
    }
  }

  return { isAtBottom: true, scrollRatio: 1 };
}

function extractTurnTargetHint(chatScroll: WebElement, footer: WebElement): TurnTargetHint {
  const completedFooters = Array.from(chatScroll.querySelectorAll(TURN_FOOTER_SELECTOR))
    .filter(
      (el) =>
        belongsDirectlyToChatScroll(el, chatScroll) && !el.querySelector(WORKING_INDICATOR_SELECTOR),
    )
    .map((el) => ({ el, rect: el.getBoundingClientRect() }))
    .filter((entry) => entry.rect.height > 0 || entry.el === footer)
    .sort((a, b) => a.rect.top - b.rect.top);

  const myIdx = completedFooters.findIndex((entry) => entry.el === footer);
  const mountedFooterCount = completedFooters.length;
  const { isAtBottom, scrollRatio } = measureScrollState(chatScroll);
  const turnIndexFromEnd =
    myIdx >= 0 && isAtBottom === true ? mountedFooterCount - 1 - myIdx : null;

  const allAssistantMsgs = Array.from(chatScroll.querySelectorAll(ASSISTANT_MSG_SELECTOR))
    .filter((el) => belongsDirectlyToChatScroll(el, chatScroll))
    .map((el) => ({ el, rect: el.getBoundingClientRect() }))
    .filter((entry) => entry.rect.height > 0)
    .sort((a, b) => a.rect.top - b.rect.top);

  const allUserMsgs = Array.from(chatScroll.querySelectorAll(USER_MSG_SELECTOR))
    .filter((el) => belongsDirectlyToChatScroll(el, chatScroll))
    .map((el) => ({ el, rect: el.getBoundingClientRect() }))
    .filter((entry) => entry.rect.height > 0)
    .sort((a, b) => a.rect.top - b.rect.top);

  const extractSliceAtFooterIndex = (idx: number, kind: "current" | "prev" | "next") => {
    const entry = completedFooters[idx];
    if (!entry) return null;
    const top = entry.rect.top;
    const prevTop = idx > 0 ? completedFooters[idx - 1].rect.top : Number.NEGATIVE_INFINITY;

    const assistantSlice = allAssistantMsgs.filter(
      (m) => m.rect.top >= prevTop - 4 && m.rect.top < top + 4,
    );
    const userSlice = allUserMsgs.filter(
      (m) => m.rect.top >= prevTop - 4 && m.rect.top < top - 4,
    );

    const firstAssistantEl = assistantSlice[0]?.el ?? null;
    const lastAssistantEl = assistantSlice[assistantSlice.length - 1]?.el ?? null;
    const turnUserEl = userSlice[userSlice.length - 1]?.el ?? null;

    let assistantMessageId: string | null = null;
    let firstAssistantHeadSnippet: string | null = null;
    let assistantHeadSnippet: string | null = null;
    let assistantTailSnippet: string | null = null;

    if (kind === "current") {
      if (firstAssistantEl && firstAssistantEl !== lastAssistantEl) {
        const firstText = cleanAssistantText(
          extractStructuredElementText(firstAssistantEl, { direction: "head" }),
        );
        if (firstText) {
          firstAssistantHeadSnippet = firstText.slice(0, 160);
        }
      }

      if (lastAssistantEl) {
        const msgRow = lastAssistantEl.closest("[data-message-id]");
        if (msgRow && !msgRow.querySelector(USER_MSG_SELECTOR)) {
          assistantMessageId = msgRow.getAttribute("data-message-id")?.trim() || null;
        }
        const headText = cleanAssistantText(
          extractStructuredElementText(lastAssistantEl, { direction: "head" }),
        );
        const tailText = cleanAssistantText(
          extractStructuredElementText(lastAssistantEl, { direction: "tail" }),
        );
        if (headText) {
          assistantHeadSnippet = headText.slice(0, 160);
        }
        if (tailText) {
          assistantTailSnippet = tailText.length > 160 ? tailText.slice(-160) : tailText;
        } else if (headText) {
          assistantTailSnippet = headText.length > 160 ? headText.slice(-160) : headText;
        }
      }
    } else if (kind === "prev") {
      if (lastAssistantEl) {
        const tailText = cleanAssistantText(
          extractStructuredElementText(lastAssistantEl, { direction: "tail" }),
        );
        if (tailText) {
          assistantTailSnippet = tailText.length > 160 ? tailText.slice(-160) : tailText;
        }
      }
    } else if (kind === "next") {
      const targetEl = firstAssistantEl ?? lastAssistantEl;
      if (targetEl) {
        const headText = cleanAssistantText(
          extractStructuredElementText(targetEl, { direction: "head" }),
        );
        if (headText) {
          firstAssistantHeadSnippet = headText.slice(0, 160);
          assistantHeadSnippet = firstAssistantHeadSnippet;
        }
      }
    }

    let userMessageId: string | null = null;
    let userSnippet: string | null = null;
    let userTimeHint: string | null = null;

    if (turnUserEl) {
      if (kind === "current") {
        const msgRow = turnUserEl.closest("[data-message-id]");
        if (msgRow && !msgRow.querySelector(ASSISTANT_MSG_SELECTOR)) {
          userMessageId = msgRow.getAttribute("data-message-id")?.trim() || null;
        }
      }
      const headRaw = extractStructuredElementText(turnUserEl, {
        direction: "head",
        maxNonWsChars: 600,
      });
      const extracted = extractUserPromptAndTime(headRaw);
      if (extracted.text) {
        userSnippet = extracted.text.slice(0, 160);
      }
      userTimeHint = extracted.timeHint;
      if (kind === "current" && !userTimeHint && headRaw.length >= 600) {
        const tailRaw = extractStructuredElementText(turnUserEl, {
          direction: "tail",
          maxNonWsChars: 64,
          maxRawChars: 160,
        });
        userTimeHint = extractUserPromptAndTime(tailRaw).timeHint;
      }
    }

    return {
      assistantMessageId,
      userMessageId,
      firstAssistantHeadSnippet,
      assistantHeadSnippet,
      assistantTailSnippet,
      userSnippet,
      userTimeHint,
    };
  };

  const currentSlice = myIdx >= 0 ? extractSliceAtFooterIndex(myIdx, "current") : null;
  const prevSlice = myIdx > 0 ? extractSliceAtFooterIndex(myIdx - 1, "prev") : null;
  const nextSlice =
    myIdx >= 0 && myIdx + 1 < completedFooters.length
      ? extractSliceAtFooterIndex(myIdx + 1, "next")
      : null;

  const domTurnId =
    footer.closest("[data-turn-id]")?.getAttribute("data-turn-id")?.trim() || null;

  return {
    turnId: domTurnId,
    assistantMessageId: currentSlice?.assistantMessageId ?? null,
    userMessageId: currentSlice?.userMessageId ?? null,
    firstAssistantHeadSnippet: currentSlice?.firstAssistantHeadSnippet ?? null,
    assistantHeadSnippet: currentSlice?.assistantHeadSnippet ?? null,
    assistantTailSnippet: currentSlice?.assistantTailSnippet ?? null,
    userSnippet: currentSlice?.userSnippet ?? null,
    userTimeHint: currentSlice?.userTimeHint ?? null,
    prevTurnAssistantSnippet: prevSlice?.assistantTailSnippet ?? null,
    prevTurnUserSnippet: prevSlice?.userSnippet ?? null,
    nextTurnAssistantSnippet:
      nextSlice?.firstAssistantHeadSnippet ?? nextSlice?.assistantHeadSnippet ?? null,
    nextTurnUserSnippet: nextSlice?.userSnippet ?? null,
    isAtBottom,
    scrollRatio,
    turnIndexFromEnd,
    mountedFooterCount,
  };
}

function findLowestCommonAncestorWithin(
  a: WebElement,
  b: WebElement,
  boundary: WebElement,
): WebElement | null {
  const ancestors = new Set<WebElement>();
  let cur: WebElement | null = a;
  let depth = 0;
  while (cur && depth < 12) {
    ancestors.add(cur);
    if (cur === boundary) break;
    cur = cur.parentElement;
    depth += 1;
  }
  cur = b;
  depth = 0;
  while (cur && depth < 12) {
    if (ancestors.has(cur)) return cur;
    if (cur === boundary) break;
    cur = cur.parentElement;
    depth += 1;
  }
  return null;
}

function isUnsafeActionContainer(el: WebElement | null): boolean {
  if (!el) return true;
  const tag = (el.tagName || "").toUpperCase();
  if (tag === "BUTTON" || tag === "SVG" || tag === "A" || tag === "PATH") {
    return true;
  }
  const role = (el.getAttribute("role") || "").toLowerCase();
  if (role === "button" || role === "link") {
    return true;
  }
  return Boolean(el.closest("button, svg, a"));
}

function resolveTurnFooterActionContainer(footer: WebElement): WebElement | null {
  const buttons = Array.from(footer.querySelectorAll('button, [role="button"]'));
  const nativeButtons: WebElement[] = [];
  for (const btn of buttons) {
    if (btn.getAttribute(TURN_ACTION_BTN_ATTR)) continue;
    if (btn.closest(`[${TURN_ACTIONS_ATTR}="1"]`)) continue;
    if (btn.querySelector(TIMING_LABEL_SELECTOR)) continue;
    nativeButtons.push(btn);
  }

  const timingLabel = footer.querySelector(TIMING_LABEL_SELECTOR);
  if (nativeButtons.length >= 2) {
    const lca = findLowestCommonAncestorWithin(
      nativeButtons[0],
      nativeButtons[nativeButtons.length - 1],
      footer,
    );
    if (lca && lca !== footer && !isUnsafeActionContainer(lca)) {
      return lca;
    }
  } else if (nativeButtons.length === 1) {
    const only = nativeButtons[0];
    if (timingLabel) {
      const lca = findLowestCommonAncestorWithin(only, timingLabel, footer);
      if (lca && lca !== footer && !isUnsafeActionContainer(lca)) {
        return lca;
      }
    }
    const parent = only.parentElement;
    if (parent && parent !== footer && parent.children.length > 0 && !isUnsafeActionContainer(parent)) {
      return parent;
    }
  }

  const nested = footer.firstElementChild?.firstElementChild ?? null;
  if (nested && !isUnsafeActionContainer(nested)) {
    return nested;
  }
  const first = footer.firstElementChild ?? null;
  if (first && !isUnsafeActionContainer(first)) {
    return first;
  }
  return !isUnsafeActionContainer(footer) ? footer : null;
}

function injectIntoTurnFooter(
  doc: WebDocument,
  footer: WebElement,
  chatScroll: WebElement,
): void {
  if (
    footer.querySelector(WORKING_INDICATOR_SELECTOR) ||
    !belongsDirectlyToChatScroll(footer, chatScroll)
  ) {
    const stale = footer.querySelector(`[${TURN_ACTIONS_ATTR}="1"]`);
    stale?.remove();
    return;
  }

  // Fast path: if a single injected action group is already in place inside a valid
  // non-button container and correctly ordered before any timing label, skip container resolution.
  const existingWrappers = Array.from(footer.querySelectorAll(`[${TURN_ACTIONS_ATTR}="1"]`));
  if (existingWrappers.length === 1) {
    const existing = existingWrappers[0];
    const parent = existing.parentElement;
    if (parent && parent !== footer && !isUnsafeActionContainer(parent)) {
      const parentTiming = parent.querySelector(TIMING_LABEL_SELECTOR);
      if (!parentTiming) {
        return;
      }
      let timingChild: WebElement | null = parentTiming;
      while (timingChild && timingChild.parentElement !== parent) {
        timingChild = timingChild.parentElement;
      }
      if (timingChild && existing.nextElementSibling === timingChild) {
        return;
      }
    }
  }

  const container = resolveTurnFooterActionContainer(footer);
  if (!container) {
    return;
  }

  const timingLabel = container.querySelector(TIMING_LABEL_SELECTOR);
  let labelChild: WebElement | null = null;
  if (timingLabel) {
    let cur: WebElement | null = timingLabel;
    while (cur && cur.parentElement !== container) {
      cur = cur.parentElement;
    }
    if (cur && cur.parentElement === container) {
      labelChild = cur;
    }
  }

  const allExisting = Array.from(footer.querySelectorAll(`[${TURN_ACTIONS_ATTR}="1"]`));
  let existing: WebElement | null = null;
  for (const node of allExisting) {
    if (!existing && node.parentElement === container) {
      existing = node;
    } else {
      node.remove();
    }
  }
  if (existing) {
    if (labelChild && existing.nextElementSibling !== labelChild) {
      container.insertBefore(existing, labelChild);
    }
    return;
  }

  const wrapper = createTurnActionsElement(doc);
  if (labelChild) {
    container.insertBefore(wrapper, labelChild);
  } else {
    container.appendChild(wrapper);
  }
}

function removeAllInjectedTurnActions(doc: WebDocument): void {
  const nodes = Array.from(doc.querySelectorAll(`[${TURN_ACTIONS_ATTR}="1"]`));
  for (const node of nodes) {
    node.remove();
  }
}

export function installTurnFooterActionsBridge(
  callbacks: TurnFooterWebCallbacks,
  initialConfig: TurnFooterWebConfig,
): TurnFooterWebBridge {
  if (Platform.OS !== "web" || typeof document === "undefined" || !document) {
    return {
      updateConfig() {},
      dispose() {},
    };
  }

  const singletonRegistry = globalThis as unknown as WebSingletonRegistry;
  const prevDispose = singletonRegistry[TURN_BRIDGE_SINGLETON_KEY];
  if (typeof prevDispose === "function") {
    try {
      prevDispose();
    } catch {
      // Ignore cleanup errors from an earlier hot-reloaded instance.
    }
  }

  const doc = document;
  const win = typeof window !== "undefined" ? window : undefined;

  let config: TurnFooterWebConfig = initialConfig;
  let disposed = false;
  let observer: WebMutationObserver | null = null;
  let scanTimer: ReturnType<typeof setTimeout> | null = null;
  let rafId: number | null = null;
  let clickAttached = false;
  const copiedTimers = new Map<WebElement, ReturnType<typeof setTimeout>>();

  const clearScheduledScan = () => {
    if (scanTimer) {
      clearTimeout(scanTimer);
      scanTimer = null;
    }
    if (rafId !== null && win?.cancelAnimationFrame) {
      win.cancelAnimationFrame(rafId);
      rafId = null;
    }
  };

  const scanAllFooters = () => {
    if (disposed || !config.enabled) return;
    const scrolls = Array.from(doc.querySelectorAll(CHAT_SCROLL_SELECTOR));
    for (const chatScroll of scrolls) {
      const deck = chatScroll.closest(DECK_SELECTOR);
      const workspaceId = parseWorkspaceIdFromDeck(deck);
      const hasOwningContext =
        Boolean(workspaceId) ||
        Boolean(resolveAgentIdForChatScroll(chatScroll, deck, doc.body)?.agentId);
      if (isExcludedChatScroll(chatScroll) || !hasOwningContext) {
        const stale = Array.from(chatScroll.querySelectorAll(`[${TURN_ACTIONS_ATTR}="1"]`));
        for (const node of stale) node.remove();
        continue;
      }
      const footers = Array.from(chatScroll.querySelectorAll(TURN_FOOTER_SELECTOR));
      for (const footer of footers) {
        injectIntoTurnFooter(doc, footer, chatScroll);
      }
    }
  };

  const scheduleScan = () => {
    if (disposed || !config.enabled || scanTimer !== null) return;
    scanTimer = setTimeout(() => {
      scanTimer = null;
      if (disposed || !config.enabled) return;
      if (win?.requestAnimationFrame) {
        if (rafId !== null) return;
        rafId = win.requestAnimationFrame(() => {
          rafId = null;
          scanAllFooters();
        });
      } else {
        scanAllFooters();
      }
    }, SCAN_THROTTLE_MS);
  };

  const handleDocumentClick = (event: WebEvent) => {
    if (disposed || !config.enabled) return;
    const rawTarget = event.target as WebNode | null;
    if (!rawTarget) return;
    const el: WebNode | null = rawTarget.nodeType === 1 ? rawTarget : (rawTarget.parentElement ?? null);
    const btn = el?.closest?.(`[${TURN_ACTION_BTN_ATTR}]`) ?? null;
    if (!btn) return;

    const action = btn.getAttribute(TURN_ACTION_BTN_ATTR);
    if (action !== "share-image" && action !== "copy-markdown") return;

    const footer = btn.closest(TURN_FOOTER_SELECTOR);
    const chatScroll = footer?.closest(CHAT_SCROLL_SELECTOR) ?? null;
    if (
      !footer ||
      !chatScroll ||
      isExcludedChatScroll(chatScroll) ||
      !belongsDirectlyToChatScroll(footer, chatScroll)
    ) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();

    const deck = chatScroll.closest(DECK_SELECTOR);
    const workspaceId = parseWorkspaceIdFromDeck(deck);
    const domAgent = resolveAgentIdForChatScroll(chatScroll, deck, doc.body);
    if (!workspaceId && !domAgent?.agentId) {
      return;
    }
    const targetTurn = extractTurnTargetHint(chatScroll, footer);
    const payload: TurnFooterActionPayload = {
      agentId: domAgent?.agentId ?? null,
      agentIdExact: domAgent?.exact ?? false,
      tabId: domAgent?.tabId ?? null,
      workspaceId,
      targetTurn,
    };

    if (action === "share-image") {
      if (btn.getAttribute("data-busy") === "1") return;
      const pending = callbacks.onShareTurnImage(payload);
      if (pending && typeof (pending as Promise<void>).then === "function") {
        btn.setAttribute("data-busy", "1");
        void (pending as Promise<void>)
          .catch(() => undefined)
          .finally(() => {
            if (!disposed) {
              btn.removeAttribute("data-busy");
            }
          });
      }
      return;
    }

    if (btn.getAttribute("data-busy") === "1") return;
    btn.setAttribute("data-busy", "1");
    void callbacks
      .onCopyTurnMarkdown(payload)
      .then((copied) => {
        if (disposed) return;
        btn.removeAttribute("data-busy");
        if (!copied || !btn.isConnected) return;

        const prevTimer = copiedTimers.get(btn);
        if (prevTimer) clearTimeout(prevTimer);

        btn.setAttribute("data-copied", "1");
        btn.setAttribute("title", "已复制该轮 Markdown");
        btn.innerHTML = ICON_CHECK_SVG;

        const timer = setTimeout(() => {
          copiedTimers.delete(btn);
          if (disposed || !btn.isConnected) return;
          btn.removeAttribute("data-copied");
          btn.setAttribute("title", "复制该轮为 Markdown");
          btn.innerHTML = ICON_MARKDOWN_SVG;
        }, COPIED_RESET_MS);
        copiedTimers.set(btn, timer);
      })
      .catch(() => {
        if (!disposed) {
          btn.removeAttribute("data-busy");
        }
      });
  };

  const scheduleInitialScan = () => {
    if (disposed || !config.enabled) return;
    if (win?.requestAnimationFrame) {
      if (rafId !== null) return;
      rafId = win.requestAnimationFrame(() => {
        rafId = null;
        scanAllFooters();
      });
    } else {
      scheduleScan();
    }
  };

  const startActive = () => {
    if (disposed) return;
    ensureTurnStyles(doc, config.themeColors);
    if (!clickAttached) {
      doc.addEventListener("click", handleDocumentClick, true);
      clickAttached = true;
    }
    if (!observer && typeof MutationObserver !== "undefined" && doc.body) {
      observer = new MutationObserver((records) => {
        if (disposed || !config.enabled) return;
        if (hasRelevantChildListMutation(records, doc.body)) {
          scheduleScan();
        }
      });
      observer.observe(doc.body, { childList: true, subtree: true });
    }
    scheduleInitialScan();
  };

  const stopActive = () => {
    clearScheduledScan();
    if (observer) {
      observer.disconnect();
      observer = null;
    }
    if (clickAttached) {
      doc.removeEventListener("click", handleDocumentClick, true);
      clickAttached = false;
    }
    for (const timer of copiedTimers.values()) {
      clearTimeout(timer);
    }
    copiedTimers.clear();
    removeAllInjectedTurnActions(doc);
  };

  if (config.enabled) {
    startActive();
  }

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    stopActive();
    doc.getElementById(TURN_STYLE_TAG_ID)?.remove();
    if (singletonRegistry[TURN_BRIDGE_SINGLETON_KEY] === dispose) {
      delete singletonRegistry[TURN_BRIDGE_SINGLETON_KEY];
    }
  };

  singletonRegistry[TURN_BRIDGE_SINGLETON_KEY] = dispose;

  return {
    updateConfig(nextConfig: TurnFooterWebConfig) {
      if (disposed) return;
      const wasEnabled = config.enabled;
      config = nextConfig;
      if (!nextConfig.enabled) {
        if (wasEnabled) {
          stopActive();
        }
        return;
      }
      if (!wasEnabled) {
        startActive();
      } else {
        ensureTurnStyles(doc, nextConfig.themeColors);
        scheduleInitialScan();
      }
    },
    dispose,
  };
}
