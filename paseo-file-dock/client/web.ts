import { Platform } from "react-native";
import {
  analyzeQuoteText,
  EDITOR_APP_LABELS,
  type ClickAction,
  type DropMode,
  type EditorAppId,
  type FileChipStyle,
  type InlineCopyScope,
  type QuoteMode,
  type ResolvePathOutput,
} from "../shared/contracts";
import {
  describeFileType,
  extractExtension,
  isLikelyInlineCodePath,
  parseLocalFileReference,
  type FileVisualKind,
} from "../shared/file-types";
import type { DockStrings } from "./i18n";

// Minimal DOM interfaces kept strictly inside client/web.ts so tsconfig stays DOM-free.
interface WebStyleDecl {
  position: string;
  left: string;
  top: string;
  right: string;
  bottom: string;
  width: string;
  height: string;
  border: string;
  background: string;
  backgroundColor: string;
  color: string;
  display: string;
  zIndex: string;
  pointerEvents: string;
  opacity: string;
  visibility: string;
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

interface WebCanvas2D {
  fillStyle: string;
  strokeStyle: string;
  lineWidth: number;
  font: string;
  textBaseline: string;
  textAlign: string;
  scale(x: number, y: number): void;
  measureText(text: string): { width: number };
  fillRect(x: number, y: number, w: number, h: number): void;
  strokeRect(x: number, y: number, w: number, h: number): void;
  beginPath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  quadraticCurveTo(cpx: number, cpy: number, x: number, y: number): void;
  closePath(): void;
  fill(): void;
  stroke(): void;
  fillText(text: string, x: number, y: number): void;
  drawImage(img: WebElement, dx: number, dy: number): void;
  save(): void;
  restore(): void;
  clip(): void;
}

type WebEventListenerOptions =
  | boolean
  | {
      capture?: boolean;
      passive?: boolean;
      once?: boolean;
    };

interface WebNode {
  readonly nodeType: number;
  readonly nodeValue?: string | null;
  readonly textContent?: string | null;
  readonly parentElement?: WebElement | null;
  readonly childNodes?: ArrayLike<WebNode>;
}

interface WebElement extends WebNode {
  id: string;
  tagName: string;
  nodeType: number;
  textContent: string | null;
  innerHTML: string;
  isConnected?: boolean;
  parentElement: WebElement | null;
  firstElementChild: WebElement | null;
  children: ArrayLike<WebElement>;
  childNodes?: ArrayLike<WebNode>;
  style: WebStyleDecl;
  src?: string;
  href?: string;
  download?: string;
  controls?: boolean;
  sandbox?: string;
  alt?: string;
  value?: string;
  colSpan?: number;
  rowSpan?: number;
  width?: number;
  height?: number;
  naturalWidth?: number;
  naturalHeight?: number;
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
  hasAttribute(name: string): boolean;
  closest(selector: string): WebElement | null;
  matches(selector: string): boolean;
  contains?(other: unknown): boolean;
  querySelector(selector: string): WebElement | null;
  querySelectorAll(selector: string): ArrayLike<WebElement>;
  getBoundingClientRect(): WebRect;
  appendChild(child: WebElement | WebNode): WebElement;
  remove(): void;
  click?(): void;
  focus?(): void;
  select?(): void;
  showPopover?(): void;
  hidePopover?(): void;
  getContext?(kind: "2d"): WebCanvas2D | null;
  toBlob?(callback: (blob: unknown) => void, type?: string): void;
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
  dispatchEvent?(event: unknown): boolean;
}

interface WebFile {
  readonly name: string;
  readonly type: string;
  readonly path?: string;
}

interface WebDataTransferItem {
  readonly kind: string;
  readonly type: string;
}

interface WebDataTransfer {
  dropEffect: string;
  effectAllowed: string;
  readonly types?: ArrayLike<string>;
  readonly files?: ArrayLike<WebFile>;
  readonly items?: ArrayLike<WebDataTransferItem>;
  setData(format: string, data: string): void;
  getData(format: string): string;
  setDragImage?(image: WebElement, x: number, y: number): void;
}

interface WebEvent {
  target: unknown;
  relatedTarget?: unknown;
  clientX?: number;
  clientY?: number;
  deltaY?: number;
  button?: number;
  buttons?: number;
  key?: string;
  altKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  dataTransfer?: WebDataTransfer | null;
  preventDefault(): void;
  stopPropagation(): void;
  stopImmediatePropagation?(): void;
}

interface WebComputedStyle {
  backgroundColor: string;
  color: string;
  fontFamily?: string;
  textAlign?: string;
  display?: string;
  visibility?: string;
  opacity?: string;
  pointerEvents?: string;
  overflow?: string;
  overflowX?: string;
  overflowY?: string;
  getPropertyValue?(name: string): string;
}

interface WebDocument {
  body: WebElement | null;
  head: WebElement | null;
  documentElement: WebElement;
  createElement(tag: string): WebElement;
  getElementById(id: string): WebElement | null;
  querySelector(selector: string): WebElement | null;
  querySelectorAll(selector: string): ArrayLike<WebElement>;
  execCommand?(command: string): boolean;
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
  dispatchEvent?(event: unknown): boolean;
}

interface WebNavigator {
  clipboard?: {
    writeText(text: string): Promise<void>;
    write?(items: unknown[]): Promise<void>;
  };
}

interface WebRange {
  readonly commonAncestorContainer: unknown;
  getBoundingClientRect(): WebRect;
  cloneContents?(): WebNode;
}

interface WebSelection {
  readonly isCollapsed?: boolean;
  readonly rangeCount?: number;
  readonly anchorNode?: unknown;
  readonly focusNode?: unknown;
  toString(): string;
  getRangeAt?(index: number): WebRange;
  removeAllRanges?(): void;
}

interface WebWindow {
  innerWidth: number;
  innerHeight: number;
  location?: { href?: string; pathname?: string; hash?: string; search?: string };
  getComputedStyle?(el: WebElement): WebComputedStyle;
  getSelection?(): WebSelection | null;
  matchMedia?(query: string): { readonly matches: boolean };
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
  dispatchEvent?(event: unknown): boolean;
}

interface WebMutationRecord {
  readonly type: string;
  readonly target: unknown;
  readonly addedNodes?: ArrayLike<unknown>;
  readonly removedNodes?: ArrayLike<unknown>;
  readonly attributeName?: string | null;
}

interface WebMutationObserver {
  observe(
    target: WebElement,
    options: {
      childList?: boolean;
      subtree?: boolean;
      characterData?: boolean;
      attributes?: boolean;
      attributeFilter?: string[];
    },
  ): void;
  disconnect(): void;
}

interface WebResizeObserver {
  observe(target: WebElement): void;
  disconnect(): void;
}

declare const document: WebDocument | undefined;
declare const window: WebWindow | undefined;
declare const navigator: WebNavigator | undefined;
declare const MutationObserver:
  | (new (callback: (records: readonly WebMutationRecord[]) => void) => WebMutationObserver)
  | undefined;
declare const ResizeObserver:
  | (new (callback: () => void) => WebResizeObserver)
  | undefined;
declare const ClipboardItem: (new (items: Record<string, unknown>) => unknown) | undefined;
declare const URL: { createObjectURL?(blob: unknown): string; revokeObjectURL?(url: string): void } | undefined;
declare const devicePixelRatio: number | undefined;
declare const requestAnimationFrame: ((cb: () => void) => number) | undefined;
declare const cancelAnimationFrame: ((id: number) => void) | undefined;
declare const File: { readonly prototype?: Record<string, unknown> } | undefined;

export interface WebFileTarget {
  readonly rawPath: string;
  readonly label: string;
  readonly kind: FileVisualKind;
  readonly lineStart?: number;
  readonly lineEnd?: number;
}

export interface FileDockWebConfig {
  readonly beautifyFileChips: boolean;
  readonly fileChipStyle: FileChipStyle;
  readonly detectInlineCodePaths: boolean;
  readonly clickAction: ClickAction;
  readonly preferredEditor: EditorAppId;
  readonly fileHoverCardEnabled: boolean;
  readonly dropMode: DropMode;
  readonly externalFinderDrop: boolean;
  readonly selectionQuoteToolbar: boolean;
  readonly selectionTranslateEnabled: boolean;
  readonly tableEnhancementsEnabled: boolean;
  readonly imageLightboxEnabled: boolean;
  readonly quoteMode: QuoteMode;
  readonly hideExplorerFilesTab: boolean;
  readonly hideExplorerChangesTab: boolean;
  readonly inlineCopyEnabled: boolean;
  readonly inlineCopyScope: InlineCopyScope;
  readonly inlineCopyPreserveLocalPaths: boolean;
  readonly inlineCopyShowToast: boolean;
  readonly strings: DockStrings;
}

export interface TranslationCallbackResult {
  readonly ok: boolean;
  readonly translated: string;
  readonly sourceLang: string;
  readonly targetLang: string;
  readonly truncated?: boolean;
  readonly error?: string;
}

export interface InlineCopyToastAnchor {
  readonly centerX: number;
  readonly centerY: number;
  readonly maxWidth?: number;
}

export type InlineCopyToastVariant = "success" | "error" | "info" | "warning";

export interface InlineCopyToastOptions {
  readonly durationMs?: number;
  readonly variant?: InlineCopyToastVariant;
  readonly anchor?: InlineCopyToastAnchor;
}

export interface FileDockWebCallbacks {
  onPreview(target: WebFileTarget, locationHint: string | null): void;
  onOpenBesideEditor(target: WebFileTarget, locationHint: string | null): void;
  onResolvePathQuick(
    target: WebFileTarget,
    locationHint: string | null,
  ): Promise<ResolvePathOutput | null>;
  onReveal(target: WebFileTarget, locationHint: string | null): void;
  onOpenExternal(target: WebFileTarget, locationHint: string | null): void;
  onAttachToComposer(
    target: WebFileTarget,
    modeOverride: DropMode | undefined,
    locationHint: string | null,
  ): void;
  onCopyPath(target: WebFileTarget, mode: "full" | "name", locationHint: string | null): void;
  onCopyInlineCode(text: string, anchor?: InlineCopyToastAnchor): void;
  onQuoteSelection(text: string, fromPreviewPanel: boolean, locationHint: string | null): void;
  onCopySelection(text: string): void;
  onTranslateSelection(
    text: string,
    targetLang: "auto" | "zh-CN" | "en",
  ): Promise<TranslationCallbackResult>;
  onTranslateSelectionStream?(
    text: string,
    targetLang: "auto" | "zh-CN" | "en",
    onDelta?: (partial: {
      translated: string;
      sourceLang: string;
      targetLang: string;
    }) => void,
  ): {
    readonly promise: Promise<TranslationCallbackResult>;
    readonly cancel: () => void;
  };
  onNotify(message: string, variant?: "info" | "success" | "error"): void;
  resolveQuoteFilePath(href: string | null, cardText: string | null): string | null;
  onEnsureDockInExplorer(workspaceId: string, locationHint: string | null): boolean;
}

export interface FileDockWebBridge {
  updateConfig(config: FileDockWebConfig): void;
  syncExplorer(): void;
  syncVisible(): void;
  closeImageLightbox(): void;
  dispose(): void;
}

const STYLE_ELEMENT_ID = "pfd-file-dock-styles";
const CONTEXT_MENU_ID = "pfd-context-menu";
const FILE_HOVER_CARD_ID = "pfd-file-hover-card";
const SELECTION_TOOLBAR_ID = "pfd-selection-toolbar";
const TRANSLATE_POPOVER_ID = "pfd-translate-popover";
const TABLE_TOOLBAR_ID = "pfd-table-toolbar";
const IMAGE_LIGHTBOX_ID = "pfd-image-lightbox";
const DROP_BADGE_ID = "pfd-drop-badge";
const COPY_TOAST_ID = "pfd-copy-toast";
const CENTER_TOAST_ATTR = "data-paseo-center-toast";
const PREVIEW_BODY_SELECTOR = '[data-testid="pfd-preview-body"]';
const COMPOSER_SELECTOR = '[data-testid="message-input-root"]';
const DECK_SELECTOR = '[data-testid^="workspace-deck-entry-"]';
const DECK_PREFIX = "workspace-deck-entry-";
const EXPLORER_SELECTOR = '[data-testid="workspace-explorer-sidebar"]';
const EXPLORER_TOGGLE_SELECTOR = '[data-testid="workspace-explorer-toggle"]';
const EXPLORER_TAB_SELECTOR =
  'button[data-testid^="workspace-tab-"]:not([data-testid^="workspace-tab-modified-"]), [role="button"][data-testid^="workspace-tab-"]:not([data-testid^="workspace-tab-modified-"]), [role="tab"][data-testid^="workspace-tab-"]';

const INLINE_COPY_NATIVE_CONTAINER_SELECTOR = [
  ".enrm-text",
  '[data-testid="assistant-message"]',
  '[data-testid="user-message"]',
  '[data-testid="agent-chat-scroll"]',
  "[data-cp-plan-md]",
  '[data-testid="markdown-preview-frame"]',
].join(", ");

const CHAT_RICH_CONTENT_SELECTOR =
  '.enrm-text, [data-bcblock], [data-testid="markdown-preview-frame"], [data-testid="pfd-preview-body"]';
const CHAT_TABLE_SELECTOR =
  '.enrm-text table, [data-bcblock] table, [data-testid="markdown-preview-frame"] table, [data-testid="pfd-preview-body"] table';

const CHAT_MARKDOWN_CONTAINER_SELECTOR = [
  INLINE_COPY_NATIVE_CONTAINER_SELECTOR,
  "[data-bcblock]",
  PREVIEW_BODY_SELECTOR,
].join(", ");

const INLINE_COPY_EXCLUDED_SELECTOR = [
  "pre",
  '[data-paseo-markdown-tag="pre"]',
  "[data-bccode]",
  "button",
  '[role="button"]',
  "input",
  "textarea",
  '[contenteditable="true"]',
  "[data-pcn-ignore]",
  "[data-psi-turn-actions]",
  "[data-cindy-model-popover]",
  '[data-ts-part="plugin-popover"]',
].join(", ");

const SELECTION_ALLOWED_SELECTOR = [
  CHAT_MARKDOWN_CONTAINER_SELECTOR,
  PREVIEW_BODY_SELECTOR,
  EXPLORER_SELECTOR,
  '[data-testid="workspace-file-pane"]',
].join(", ");

const SELECTION_EXCLUDED_SELECTOR = [
  '[aria-modal="true"]',
  '[data-testid="message-input-root"]',
  '[data-testid="settings-detail-pane"]',
  'nav[data-testid="settings-sidebar"]',
  '[data-testid="combobox-desktop-container"]',
  '[data-testid^="sidebar-workspace-row-"]',
  '[role="menu"]',
  '[role="listbox"]',
  '[role="tab"]',
  '[data-pfd-ignore="1"]',
  `#${CONTEXT_MENU_ID}`,
  `#${SELECTION_TOOLBAR_ID}`,
  `#${TRANSLATE_POPOVER_ID}`,
  `#${TABLE_TOOLBAR_ID}`,
  `#${IMAGE_LIGHTBOX_ID}`,
  `#${DROP_BADGE_ID}`,
  `#${COPY_TOAST_ID}`,
  "#pcn-sticky-prompt-bar",
  "#pms-floating-context-menu",
  "#ptb-context-menu",
  "#ptb-quick-toast",
  "textarea",
  "input",
  '[contenteditable="true"]:not(.cm-content)',
].join(", ");

const EXCLUDED_ANCESTOR_SELECTOR = [
  '[data-testid="file-explorer-tree-scroll"]',
  '[data-testid="changes-file-tree"]',
  '[data-testid="files-pane-header"]',
  '[data-testid="changes-header"]',
  '[data-testid="workspace-tabs-row"]',
  '[data-testid="settings-detail-pane"]',
  'nav[data-testid="settings-sidebar"]',
  '[data-testid="message-input-root"]',
  '[data-testid="combobox-desktop-container"]',
  '[data-testid="question-form-card"]',
  '[data-testid^="sidebar-workspace-row-"]',
  '[data-pfd-ignore="1"]',
  "button",
  '[role="button"]',
  `#${CONTEXT_MENU_ID}`,
  `#${SELECTION_TOOLBAR_ID}`,
  `#${TRANSLATE_POPOVER_ID}`,
  `#${TABLE_TOOLBAR_ID}`,
  `#${IMAGE_LIGHTBOX_ID}`,
  `#${DROP_BADGE_ID}`,
  `#${COPY_TOAST_ID}`,
  "#pcn-sticky-prompt-bar",
  "#pms-floating-context-menu",
  "#ptb-context-menu",
  "#ptb-quick-toast",
  "pre",
  "[data-bccode]",
  "textarea",
  "input",
  '[contenteditable="true"]',
].join(", ");

const TERMINAL_SURFACE_SELECTOR = '[data-testid="terminal-surface"]';

const MUTATION_IGNORED_SELECTOR = [
  '[id^="pfd-"]',
  '[data-pfd-ignore="1"]',
  '[data-testid="composer-track-scroll"]',
  '[data-testid="turn-working-indicator"]',
  '[data-testid="message-input-root"]',
  '[data-testid="status-waiting-ring"]',
  '[data-testid="workspace-status-indicator-waiting"]',
  '[data-testid="agent-heartbeats"]',
  '[data-ts-win="left"]',
  "[data-pwp-spin]",
  "#pcn-sticky-prompt-bar",
  "#pms-floating-context-menu",
  "#ptb-context-menu",
  "#ptb-quick-toast",
  "#paseo-cindy-ui-context-menu",
  '[data-cindy-model-popover="1"]',
  '[data-cindy-breathing="1"]',
  "[data-ts-rail]",
  "[data-ts-tip]",
  "[data-ts-default]",
  "[data-ts-desc]",
  "[data-ts-hint]",
  "[data-ts-ghost]",
  "[data-ts-loader-overlay]",
].join(", ");

const WEB_BRIDGE_SINGLETON_KEY = Symbol.for("paseo.file-dock.web-bridge");
const SCAN_THROTTLE_MS = 280;
const STREAM_BURST_THROTTLE_MS = 600;
const activePreviewIframes = new Set<WebElement>();
let iframeShieldActive = false;

function setIframePointerShield(active: boolean): void {
  if (iframeShieldActive === active) return;
  iframeShieldActive = active;
  if (activePreviewIframes.size === 0) return;
  for (const iframe of activePreviewIframes) {
    if (iframe.isConnected === false) {
      activePreviewIframes.delete(iframe);
      continue;
    }
    iframe.style.pointerEvents = active ? "none" : "";
  }
}

function setAttrIfDiff(el: WebElement, name: string, value: string): boolean {
  if (el.getAttribute(name) === value) return false;
  el.setAttribute(name, value);
  return true;
}

function removeAttrIfPresent(el: WebElement, name: string): boolean {
  if (!el.hasAttribute(name)) return false;
  el.removeAttribute(name);
  return true;
}

function markOverlayIgnored(el: WebElement): void {
  setAttrIfDiff(el, "data-pfd-ignore", "1");
  setAttrIfDiff(el, "data-ts-ignore", "1");
  setAttrIfDiff(el, "data-pcn-ignore", "1");
}

function isIgnoredMutationNode(node: unknown): boolean {
  const el = resolveElementFromTarget(node);
  if (!el) return false;
  if (el.id && el.id.startsWith("pfd-")) return true;
  if (el.closest(TERMINAL_SURFACE_SELECTOR)) return true;
  return Boolean(el.closest(MUTATION_IGNORED_SELECTOR));
}

function getCurrentLocationHint(): string | null {
  if (Platform.OS !== "web" || typeof window === "undefined") return null;
  const loc = window.location;
  if (!loc) return null;
  return `${loc.pathname ?? ""}${loc.search ?? ""}${loc.hash ?? ""}` || loc.href || null;
}

function isWebElement(value: unknown): value is WebElement {
  return (
    typeof value === "object" &&
    value !== null &&
    "nodeType" in value &&
    (value as { nodeType: unknown }).nodeType === 1
  );
}

function resolveElementFromTarget(target: unknown): WebElement | null {
  if (isWebElement(target)) return target;
  if (
    typeof target === "object" &&
    target !== null &&
    "parentElement" in target &&
    isWebElement((target as { parentElement: unknown }).parentElement)
  ) {
    return (target as { parentElement: WebElement }).parentElement;
  }
  return null;
}

function svgDataUri(svgMarkup: string): string {
  return `url("data:image/svg+xml,${encodeURIComponent(svgMarkup)}")`;
}

function iconSvgForKind(kind: FileVisualKind, color: string): string {
  switch (kind) {
    case "html":
      return `<svg xmlns='http://www.w3.org/2000/svg' width='14' height='14' viewBox='0 0 24 24' fill='none' stroke='${color}' stroke-width='2.1' stroke-linecap='round' stroke-linejoin='round'><polyline points='16 18 22 12 16 6'/><polyline points='8 6 2 12 8 18'/><line x1='14' y1='4' x2='10' y2='20'/></svg>`;
    case "csv":
      return `<svg xmlns='http://www.w3.org/2000/svg' width='14' height='14' viewBox='0 0 24 24' fill='none' stroke='${color}' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><rect x='3' y='3' width='18' height='18' rx='2'/><line x1='3' y1='9' x2='21' y2='9'/><line x1='3' y1='15' x2='21' y2='15'/><line x1='9' y1='3' x2='9' y2='21'/></svg>`;
    case "python":
    case "script":
    case "style":
    case "code":
      return `<svg xmlns='http://www.w3.org/2000/svg' width='14' height='14' viewBox='0 0 24 24' fill='none' stroke='${color}' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z'/><polyline points='14 2 14 8 20 8'/><polyline points='10 13 8 15 10 17'/><polyline points='14 13 16 15 14 17'/></svg>`;
    case "json":
      return `<svg xmlns='http://www.w3.org/2000/svg' width='14' height='14' viewBox='0 0 24 24' fill='none' stroke='${color}' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M8 3H7a2 2 0 0 0-2 2v5a2 2 0 0 1-2 2 2 2 0 0 1 2 2v5c0 1.1.9 2 2 2h1'/><path d='M16 21h1a2 2 0 0 0 2-2v-5c0-1.1.9-2 2-2a2 2 0 0 1-2-2V5a2 2 0 0 0-2-2h-1'/></svg>`;
    case "shell":
      return `<svg xmlns='http://www.w3.org/2000/svg' width='14' height='14' viewBox='0 0 24 24' fill='none' stroke='${color}' stroke-width='2.1' stroke-linecap='round' stroke-linejoin='round'><polyline points='4 17 10 11 4 5'/><line x1='12' y1='19' x2='20' y2='19'/></svg>`;
    case "image":
      return `<svg xmlns='http://www.w3.org/2000/svg' width='14' height='14' viewBox='0 0 24 24' fill='none' stroke='${color}' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><rect x='3' y='3' width='18' height='18' rx='2'/><circle cx='8.5' cy='8.5' r='1.5'/><polyline points='21 15 16 10 5 21'/></svg>`;
    case "video":
      return `<svg xmlns='http://www.w3.org/2000/svg' width='14' height='14' viewBox='0 0 24 24' fill='none' stroke='${color}' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><rect x='2' y='4' width='20' height='16' rx='2'/><polygon points='10 9 15 12 10 15 10 9'/></svg>`;
    case "audio":
      return `<svg xmlns='http://www.w3.org/2000/svg' width='14' height='14' viewBox='0 0 24 24' fill='none' stroke='${color}' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M9 18V5l12-2v13'/><circle cx='6' cy='18' r='3'/><circle cx='18' cy='16' r='3'/></svg>`;
    case "folder":
      return `<svg xmlns='http://www.w3.org/2000/svg' width='14' height='14' viewBox='0 0 24 24' fill='none' stroke='${color}' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z'/></svg>`;
    case "markdown":
    case "pdf":
    case "text":
    default:
      return `<svg xmlns='http://www.w3.org/2000/svg' width='14' height='14' viewBox='0 0 24 24' fill='none' stroke='${color}' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z'/><polyline points='14 2 14 8 20 8'/><line x1='8' y1='13' x2='16' y2='13'/><line x1='8' y1='17' x2='13' y2='17'/></svg>`;
  }
}

const KIND_ACCENTS: Record<FileVisualKind, string> = {
  html: "#ea580c",
  csv: "#16a34a",
  python: "#2563eb",
  script: "#d97706",
  json: "#d97706",
  markdown: "#4f46e5",
  style: "#0284c7",
  shell: "#059669",
  code: "#0891b2",
  image: "#db2777",
  video: "#7c3aed",
  audio: "#9333ea",
  pdf: "#dc2626",
  folder: "#d97706",
  text: "#64748b",
  binary: "#64748b",
};

function buildInjectedCss(): string {
  const kindRules = (Object.keys(KIND_ACCENTS) as FileVisualKind[])
    .map((kind) => {
      const iconUri = svgDataUri(iconSvgForKind(kind, KIND_ACCENTS[kind]));
      return `:root[data-pfd-chip-style="pill"] [data-pfd-chip="1"][data-pfd-styled="1"][data-pfd-kind="${kind}"]::before { background-image: ${iconUri}; }`;
    })
    .join("\n");

  return `
:root:not([data-pfd-chip-style="pill"]) [data-pfd-chip="1"][data-pfd-styled="1"] {
  display: inline !important;
  padding: 1px 4.5px !important;
  margin: 0 1px !important;
  border-radius: 4px !important;
  border: 0 !important;
  background-color: color-mix(in srgb, var(--colors-foreground, currentColor) 5.5%, transparent) !important;
  color: var(--colors-foreground, inherit) !important;
  text-decoration: underline !important;
  text-decoration-style: solid !important;
  text-decoration-color: color-mix(in srgb, var(--colors-foreground-muted, currentColor) 36%, transparent) !important;
  text-decoration-thickness: 1px !important;
  text-underline-offset: 3px !important;
  font-family: var(--ts-mono, ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace) !important;
  font-size: 0.875em !important;
  font-weight: 400 !important;
  line-height: inherit !important;
  cursor: pointer !important;
  transition: background-color 140ms ease, text-decoration-color 140ms ease, color 140ms ease !important;
  user-select: text !important;
  -webkit-user-select: text !important;
  -webkit-user-drag: element !important;
}
:root:not([data-pfd-chip-style="pill"]) [data-pfd-chip="1"][data-pfd-styled="1"]::before {
  display: none !important;
  content: none !important;
}
:root:not([data-pfd-chip-style="pill"]) [data-pfd-chip="1"][data-pfd-styled="1"]:hover {
  background-color: color-mix(in srgb, var(--colors-accent, currentColor) 11%, transparent) !important;
  color: var(--colors-accent, inherit) !important;
  text-decoration-color: color-mix(in srgb, var(--colors-accent, currentColor) 72%, transparent) !important;
}
:root[data-pfd-chip-style="pill"] [data-pfd-chip="1"][data-pfd-styled="1"] {
  display: inline-flex !important;
  align-items: center !important;
  gap: 5px !important;
  max-width: 100% !important;
  padding: 1px 8px 1px 6px !important;
  margin: 0 2px !important;
  border-radius: 6px !important;
  border: 1px solid color-mix(in srgb, currentColor 15%, transparent) !important;
  background-color: color-mix(in srgb, currentColor 6%, transparent) !important;
  text-decoration: none !important;
  font-size: 0.92em !important;
  line-height: 1.5 !important;
  vertical-align: -2px !important;
  white-space: nowrap !important;
  overflow: hidden !important;
  text-overflow: ellipsis !important;
  cursor: pointer !important;
  transition: background-color 140ms ease, border-color 140ms ease, box-shadow 140ms ease !important;
  user-select: text !important;
  -webkit-user-select: text !important;
  -webkit-user-drag: element !important;
}
:root[data-pfd-chip-style="pill"] [data-pfd-chip="1"][data-pfd-styled="1"]::before {
  content: "" !important;
  display: inline-block !important;
  width: 13px !important;
  height: 13px !important;
  flex-shrink: 0 !important;
  background-size: 13px 13px !important;
  background-repeat: no-repeat !important;
  background-position: center !important;
}
:root[data-pfd-chip-style="pill"] [data-pfd-chip="1"][data-pfd-styled="1"]:hover {
  background-color: color-mix(in srgb, currentColor 12%, transparent) !important;
  border-color: color-mix(in srgb, currentColor 28%, transparent) !important;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.08) !important;
}
[data-pfd-chip="1"][data-pfd-dragging="1"] {
  opacity: 0.55 !important;
}
[data-pfd-chip="1"][data-pfd-styled="0"] {
  cursor: pointer !important;
  user-select: text !important;
  -webkit-user-select: text !important;
  -webkit-user-drag: element !important;
}
${kindRules}
:root[data-pfd-hide-files="1"] ${EXPLORER_SELECTOR} [data-pfd-explorer-tab="files"] {
  display: none !important;
}
:root[data-pfd-hide-changes="1"] ${EXPLORER_SELECTOR} [data-pfd-explorer-tab="changes"] {
  display: none !important;
}
[data-pfd-drop-active="1"] {
  outline: 2px dashed var(--ts-accent, var(--colors-accent, #3b82f6)) !important;
  outline-offset: -2px !important;
  border-radius: 14px !important;
  box-shadow: 0 0 0 4px color-mix(in srgb, var(--ts-accent, var(--colors-accent, #3b82f6)) 18%, transparent) !important;
  transition: outline-color 120ms ease, box-shadow 120ms ease !important;
}
#${DROP_BADGE_ID} {
  position: fixed;
  z-index: 2147483645;
  pointer-events: none;
  padding: 5px 12px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  font-family: var(--paseo-ui-font, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif);
  background: var(--ts-accent, var(--colors-accent, #2563eb));
  color: var(--ts-accent-fg, var(--colors-accent-foreground, #ffffff));
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.22);
  transform: translate(-50%, -100%);
}
#${CONTEXT_MENU_ID} {
  position: fixed;
  z-index: 2147483646;
  min-width: 224px;
  max-width: 310px;
  padding: 4px;
  border-radius: 12px;
  font-family: var(--paseo-ui-font, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif);
  font-size: 13px;
  line-height: 18px;
  background-color: var(--ts-control, var(--colors-surface2, #222328));
  color: var(--ts-fg, var(--colors-foreground, #f1f5f9));
  border: 1px solid var(--colors-border, rgba(128, 128, 128, 0.28));
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.42);
  user-select: none;
  -webkit-user-select: none;
}
:root:is(.light, .pluginLight) #${CONTEXT_MENU_ID},
:root:is(.light, .pluginLight) #${FILE_HOVER_CARD_ID},
:root:is(.light, .pluginLight) #${SELECTION_TOOLBAR_ID},
:root:is(.light, .pluginLight) #${TRANSLATE_POPOVER_ID},
:root:is(.light, .pluginLight) #${TABLE_TOOLBAR_ID},
:root:is(.light, .pluginLight) #${COPY_TOAST_ID} {
  background-color: var(--ts-raised, var(--colors-surface1, #ffffff));
  box-shadow: 0 10px 26px rgba(0, 0, 0, 0.14), 0 1px 3px rgba(0, 0, 0, 0.06);
}
@media (prefers-color-scheme: light) {
  :root:not(.dark):not(.darkZinc):not(.darkMidnight):not(.darkClaude):not(.darkGhostty):not(.darkPureBlack):not(.darkNikus):not(.pluginDark) :is(#${CONTEXT_MENU_ID}, #${FILE_HOVER_CARD_ID}, #${SELECTION_TOOLBAR_ID}, #${TRANSLATE_POPOVER_ID}, #${TABLE_TOOLBAR_ID}, #${COPY_TOAST_ID}) {
    background-color: var(--ts-raised, var(--colors-surface1, #ffffff));
    box-shadow: 0 10px 26px rgba(0, 0, 0, 0.14), 0 1px 3px rgba(0, 0, 0, 0.06);
  }
  :root:not(.dark):not(.darkZinc):not(.darkMidnight):not(.darkClaude):not(.darkGhostty):not(.darkPureBlack):not(.darkNikus):not(.pluginDark) :is(#${CONTEXT_MENU_ID} .pfd-menu-item, #${FILE_HOVER_CARD_ID} .pfd-hc-btn, #${SELECTION_TOOLBAR_ID} .pfd-sel-btn, #${TRANSLATE_POPOVER_ID} .pfd-tr-btn, #${TABLE_TOOLBAR_ID} .pfd-tbl-btn):is(:hover, :focus-visible) {
    background-color: var(--ts-control, var(--colors-surface2));
  }
}
#${CONTEXT_MENU_ID} .pfd-menu-header {
  padding: 5px 8px 6px;
  font-size: 11.5px;
  font-weight: 500;
  color: var(--ts-muted, var(--colors-foreground-muted));
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
#${CONTEXT_MENU_ID} .pfd-menu-sep {
  height: 1px;
  margin: 4px 6px;
  background-color: var(--ts-rule, var(--colors-border, rgba(128, 128, 128, 0.22)));
}
#${CONTEXT_MENU_ID} .pfd-menu-item {
  display: flex;
  align-items: center;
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
#${CONTEXT_MENU_ID} .pfd-menu-item:hover,
#${CONTEXT_MENU_ID} .pfd-menu-item:focus-visible {
  background-color: color-mix(in srgb, var(--ts-control, var(--colors-surface2)), var(--ts-fg, var(--colors-foreground)) 12%);
}
:root:is(.light, .pluginLight) #${CONTEXT_MENU_ID} .pfd-menu-item:hover,
:root:is(.light, .pluginLight) #${CONTEXT_MENU_ID} .pfd-menu-item:focus-visible {
  background-color: var(--ts-control, var(--colors-surface2));
}
#${CONTEXT_MENU_ID} .pfd-menu-icon {
  width: 14px;
  height: 14px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  color: var(--ts-muted, var(--colors-foreground-muted));
}
#${CONTEXT_MENU_ID} .pfd-menu-item:hover .pfd-menu-icon {
  color: var(--ts-fg, var(--colors-foreground));
}
#${CONTEXT_MENU_ID} .pfd-menu-hint {
  padding: 4px 8px 3px;
  font-size: 11px;
  line-height: 14px;
  color: var(--ts-muted, var(--colors-foreground-muted));
  opacity: 0.78;
  user-select: none;
}
:root[data-pfd-icc="1"][data-pfd-icc-scope="all"] .enrm-text code,
:root[data-pfd-icc="1"][data-pfd-icc-scope="recognized-only"] .enrm-text a[data-paseo-markdown-recognized-link="true"] code,
:root[data-pfd-icc="1"][data-pfd-icc-scope="all"] [data-bcblock] span[data-pmono=""],
:root[data-pfd-icc="1"][data-pfd-icc-scope="recognized-only"] [data-bcblock] span[data-pmono=""][role="link"][aria-label],
:root[data-pfd-icc="1"][data-pfd-icc-scope="recognized-only"] [data-bcblock] [role="link"][aria-label] span[data-pmono=""] {
  cursor: pointer !important;
  transition: box-shadow 140ms ease-out;
}
:root[data-pfd-icc="1"] .enrm-text pre code,
:root[data-pfd-icc="1"] [data-paseo-markdown-tag="pre"] code,
:root[data-pfd-icc="1"] [data-bccode] span[data-pmono=""] {
  cursor: text !important;
}
@keyframes pfd-copy-pulse {
  0% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--colors-status-success, #10b981) 52%, transparent); }
  55% { box-shadow: 0 0 0 4px color-mix(in srgb, var(--colors-status-success, #10b981) 18%, transparent); }
  100% { box-shadow: 0 0 0 1.5px var(--colors-status-success, var(--colors-accent, #10b981)); }
}
[data-pfd-copied="1"] {
  box-shadow: 0 0 0 1.5px var(--colors-status-success, var(--colors-accent, #10b981)) !important;
  animation: pfd-copy-pulse 320ms cubic-bezier(0.16, 1, 0.3, 1) both;
}
[data-pfd-btn-copied="1"] {
  color: var(--colors-status-success, #10b981) !important;
}
#${SELECTION_TOOLBAR_ID} .pfd-sel-btn:active,
.pfd-hc-btn:active,
.pfd-tr-btn:active {
  transform: translate3d(0, 1px, 0) scale(0.965);
}
@media (prefers-reduced-motion: reduce) {
  [data-pfd-copied="1"] { animation: none !important; }
  #${COPY_TOAST_ID} {
    transform: translate3d(-50%, -50%, 0);
    transition: opacity 120ms ease-out;
  }
}
#${COPY_TOAST_ID} {
  position: fixed;
  left: 50%;
  top: 50%;
  z-index: 2147483645;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  max-width: min(440px, calc(100vw - 48px));
  padding: 10px 16px;
  border-radius: 14px;
  border: 1px solid var(--colors-border, rgba(128, 128, 128, 0.3));
  background-color: var(--ts-control, var(--colors-surface2, #222328));
  color: var(--ts-fg, var(--colors-foreground, #f1f5f9));
  font-family: var(--paseo-ui-font, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif);
  font-size: 13px;
  font-weight: 500;
  line-height: 1.45;
  box-shadow: 0 12px 32px -4px rgba(0, 0, 0, 0.42);
  pointer-events: none;
  user-select: none;
  -webkit-user-select: none;
  opacity: 0;
  transform: translate3d(-50%, calc(-50% + 6px), 0) scale(0.96);
  transition: opacity 150ms ease-out, transform 180ms cubic-bezier(0.16, 1, 0.3, 1);
}
#${COPY_TOAST_ID}[data-pfd-visible="1"] {
  opacity: 1;
  transform: translate3d(-50%, -50%, 0) scale(1);
}
#${COPY_TOAST_ID} .pfd-toast-icon {
  width: 16px;
  height: 16px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  color: var(--colors-status-success, #10b981);
}
#${COPY_TOAST_ID}[data-pfd-variant="error"] .pfd-toast-icon {
  color: var(--colors-status-danger, #ef4444);
}
#${COPY_TOAST_ID}[data-pfd-variant="warning"] .pfd-toast-icon {
  color: var(--colors-status-warning, #f59e0b);
}
#${COPY_TOAST_ID}[data-pfd-variant="info"] .pfd-toast-icon {
  color: var(--ts-accent, var(--colors-accent, #3b82f6));
}
#${COPY_TOAST_ID} .pfd-toast-text {
  min-width: 0;
  word-break: break-word;
}
#${SELECTION_TOOLBAR_ID} {
  position: fixed;
  z-index: 2147483646;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 3px;
  border-radius: 12px;
  font-family: var(--paseo-ui-font, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif);
  font-size: 12.5px;
  line-height: 1.25;
  background-color: var(--ts-control, var(--colors-surface2, #222328));
  color: var(--ts-fg, var(--colors-foreground, #f1f5f9));
  border: 1px solid var(--colors-border, rgba(128, 128, 128, 0.28));
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.42);
  user-select: none;
  -webkit-user-select: none;
  animation: pfd-sel-pop 110ms ease-out;
}
@keyframes pfd-sel-pop {
  from { opacity: 0; transform: translateY(3px) scale(0.98); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}
#${SELECTION_TOOLBAR_ID} .pfd-sel-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  border: 0;
  background: transparent;
  padding: 5px 9px;
  border-radius: 8px;
  cursor: pointer;
  font-size: 12.5px;
  font-weight: 500;
  font-family: inherit;
  color: inherit;
  white-space: nowrap;
  transition: background-color 90ms ease;
}
#${SELECTION_TOOLBAR_ID} .pfd-sel-btn:hover {
  background-color: color-mix(in srgb, var(--ts-control, var(--colors-surface2)), var(--ts-fg, var(--colors-foreground)) 12%);
}
:root:is(.light, .pluginLight) #${SELECTION_TOOLBAR_ID} .pfd-sel-btn:hover {
  background-color: var(--ts-control, var(--colors-surface2));
}
#${SELECTION_TOOLBAR_ID} .pfd-sel-btn-primary {
  font-weight: 600;
  color: var(--ts-accent, var(--colors-accent));
}
#${SELECTION_TOOLBAR_ID} .pfd-sel-sep {
  width: 1px;
  height: 16px;
  margin: 0 1px;
  flex-shrink: 0;
  background-color: var(--ts-rule, var(--colors-border, rgba(128, 128, 128, 0.22)));
}
#${SELECTION_TOOLBAR_ID} .pfd-sel-kbd {
  font-size: 10.5px;
  font-weight: 500;
  color: var(--ts-muted, var(--colors-foreground-muted));
  padding: 1px 4px;
  border-radius: 4px;
  border: 1px solid var(--ts-rule, var(--colors-border));
  margin-left: 2px;
}
#${TRANSLATE_POPOVER_ID} {
  position: fixed;
  z-index: 2147483646;
  width: 340px;
  max-width: calc(100vw - 24px);
  border-radius: 12px;
  padding: 10px 12px;
  font-family: var(--paseo-ui-font, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif);
  font-size: 13px;
  line-height: 1.55;
  background-color: var(--ts-control, var(--colors-surface2, #222328));
  color: var(--ts-fg, var(--colors-foreground, #f1f5f9));
  border: 1px solid var(--colors-border, rgba(128, 128, 128, 0.28));
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.42);
  animation: pfd-sel-pop 110ms ease-out;
}
#${TRANSLATE_POPOVER_ID} .pfd-tr-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  margin-bottom: 8px;
  padding-bottom: 6px;
  border-bottom: 1px solid var(--ts-rule, var(--colors-border));
}
#${TRANSLATE_POPOVER_ID} .pfd-tr-badge {
  font-size: 11px;
  font-weight: 600;
  color: var(--ts-muted, var(--colors-foreground-muted));
  letter-spacing: 0.02em;
}
#${TRANSLATE_POPOVER_ID} .pfd-tr-actions {
  display: inline-flex;
  align-items: center;
  gap: 2px;
}
#${TRANSLATE_POPOVER_ID} .pfd-tr-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border: 0;
  background: transparent;
  padding: 3px 7px;
  border-radius: 7px;
  cursor: pointer;
  font-size: 11.5px;
  font-weight: 500;
  font-family: inherit;
  color: inherit;
  transition: background-color 90ms ease;
}
#${TRANSLATE_POPOVER_ID} .pfd-tr-btn:hover {
  background-color: color-mix(in srgb, var(--ts-control, var(--colors-surface2)), var(--ts-fg, var(--colors-foreground)) 12%);
}
:root:is(.light, .pluginLight) #${TRANSLATE_POPOVER_ID} .pfd-tr-btn:hover {
  background-color: var(--ts-control, var(--colors-surface2));
}
#${TRANSLATE_POPOVER_ID} .pfd-tr-body {
  max-height: 240px;
  overflow-y: auto;
  white-space: pre-wrap;
  word-break: break-word;
  user-select: text;
  -webkit-user-select: text;
}
#${TRANSLATE_POPOVER_ID} .pfd-tr-muted {
  color: var(--ts-muted, var(--colors-foreground-muted));
  font-size: 12.5px;
}
#${FILE_HOVER_CARD_ID} {
  position: fixed;
  z-index: 2147483645;
  min-width: 240px;
  max-width: min(380px, calc(100vw - 24px));
  border-radius: 11px;
  padding: 8px 10px;
  font-family: var(--paseo-ui-font, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif);
  font-size: 12px;
  line-height: 1.4;
  background-color: var(--ts-control, var(--colors-surface2, #222328));
  color: var(--ts-fg, var(--colors-foreground, #f1f5f9));
  border: 1px solid var(--colors-border, rgba(128, 128, 128, 0.28));
  box-shadow: 0 10px 26px rgba(0, 0, 0, 0.36);
  animation: pfd-sel-pop 100ms ease-out;
  user-select: none;
  -webkit-user-select: none;
}
#${FILE_HOVER_CARD_ID} .pfd-hc-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
#${FILE_HOVER_CARD_ID} .pfd-hc-name {
  font-size: 12.5px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1;
  min-width: 0;
}
#${FILE_HOVER_CARD_ID} .pfd-hc-actions {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
}
#${FILE_HOVER_CARD_ID} .pfd-hc-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--ts-muted, var(--colors-foreground-muted));
  cursor: pointer;
  padding: 0;
  transition: background-color 90ms ease, color 90ms ease;
}
#${FILE_HOVER_CARD_ID} .pfd-hc-btn:hover {
  color: var(--ts-fg, var(--colors-foreground));
  background-color: color-mix(in srgb, var(--ts-control, var(--colors-surface2)), var(--ts-fg, var(--colors-foreground)) 12%);
}
#${FILE_HOVER_CARD_ID} .pfd-hc-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 4px;
  font-size: 11px;
  color: var(--ts-muted, var(--colors-foreground-muted));
}
#${FILE_HOVER_CARD_ID} .pfd-hc-path {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1;
  min-width: 0;
  font-family: var(--paseo-code-font, ui-monospace, SFMono-Regular, Menlo, monospace);
}
#${FILE_HOVER_CARD_ID} .pfd-hc-size {
  flex-shrink: 0;
  font-variant-numeric: tabular-nums;
}
#${TABLE_TOOLBAR_ID} {
  position: fixed;
  z-index: 2147483644;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 3px;
  border-radius: 10px;
  font-family: var(--paseo-ui-font, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif);
  font-size: 12px;
  line-height: 1.2;
  background-color: var(--ts-control, var(--colors-surface2, #222328));
  color: var(--ts-fg, var(--colors-foreground, #f1f5f9));
  border: 1px solid var(--colors-border, rgba(128, 128, 128, 0.28));
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.36);
  user-select: none;
  -webkit-user-select: none;
}
#${TABLE_TOOLBAR_ID} .pfd-tbl-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border: 0;
  background: transparent;
  padding: 4px 8px;
  border-radius: 7px;
  cursor: pointer;
  font-size: 12px;
  font-weight: 500;
  font-family: inherit;
  color: inherit;
  white-space: nowrap;
  transition: background-color 90ms ease;
}
#${TABLE_TOOLBAR_ID} .pfd-tbl-btn:hover {
  background-color: color-mix(in srgb, var(--ts-control, var(--colors-surface2)), var(--ts-fg, var(--colors-foreground)) 12%);
}
:root:is(.light, .pluginLight) #${TABLE_TOOLBAR_ID} .pfd-tbl-btn:hover {
  background-color: var(--ts-control, var(--colors-surface2));
}
#${TABLE_TOOLBAR_ID} .pfd-tbl-count {
  padding: 0 6px;
  font-size: 11px;
  font-weight: 600;
  color: var(--ts-muted, var(--colors-foreground-muted));
  font-variant-numeric: tabular-nums;
}
#${TABLE_TOOLBAR_ID} .pfd-tbl-sep {
  width: 1px;
  height: 14px;
  background-color: var(--ts-rule, var(--colors-border));
  flex-shrink: 0;
}
:is(.enrm-text, [data-bcblock], [data-testid="markdown-preview-frame"], [data-testid="pfd-preview-body"]) table :is(th, td)[data-pfd-cell-sel="1"] {
  background-color: color-mix(in srgb, var(--colors-accent, #3b82f6) 18%, transparent) !important;
  box-shadow: inset 0 0 0 1.5px color-mix(in srgb, var(--colors-accent, #3b82f6) 72%, transparent) !important;
}
:root[data-pfd-lightbox="1"] :is(.enrm-text, [data-bcblock], [data-testid="markdown-preview-frame"], [data-testid="pfd-preview-body"]) img {
  cursor: zoom-in;
}
:root[data-pfd-lightbox="1"] [data-testid="user-message"] img {
  cursor: auto;
}
#${IMAGE_LIGHTBOX_ID} {
  position: fixed;
  inset: 0;
  z-index: 2147483647;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(10, 12, 16, 0.88);
  overflow: hidden;
  user-select: none;
  -webkit-user-select: none;
}
#${IMAGE_LIGHTBOX_ID} .pfd-lb-bar {
  position: fixed;
  top: 16px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 2;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 6px;
  border-radius: 999px;
  background: rgba(24, 26, 32, 0.88);
  border: 1px solid rgba(255, 255, 255, 0.14);
  color: #f8fafc;
  font-family: var(--paseo-ui-font, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif);
  font-size: 12px;
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.4);
}
#${IMAGE_LIGHTBOX_ID} .pfd-lb-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  min-width: 26px;
  height: 26px;
  padding: 0 8px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: #f8fafc;
  cursor: pointer;
  font-size: 12px;
  font-weight: 500;
  font-family: inherit;
  transition: background-color 100ms ease;
}
#${IMAGE_LIGHTBOX_ID} .pfd-lb-btn:hover {
  background: rgba(255, 255, 255, 0.14);
}
#${IMAGE_LIGHTBOX_ID} .pfd-lb-zoom {
  min-width: 44px;
  text-align: center;
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
  opacity: 0.82;
}
#${IMAGE_LIGHTBOX_ID} .pfd-lb-sep {
  width: 1px;
  height: 14px;
  background: rgba(255, 255, 255, 0.16);
  margin: 0 2px;
}
#${IMAGE_LIGHTBOX_ID} .pfd-lb-img {
  max-width: 90vw;
  max-height: 86vh;
  object-fit: contain;
  border-radius: 8px;
  box-shadow: 0 20px 56px rgba(0, 0, 0, 0.55);
  transform-origin: center center;
  transition: transform 60ms ease-out;
  will-change: transform;
  cursor: grab;
}
#${IMAGE_LIGHTBOX_ID} .pfd-lb-img[data-pfd-panning="1"] {
  transition: none;
  cursor: grabbing;
}
`;
}

function parseOpaqueColorLuminance(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed || trimmed === "transparent" || trimmed === "none") return null;

  if (trimmed.startsWith("#")) {
    const clean = trimmed.slice(1);
    let r: number;
    let g: number;
    let b: number;
    let alpha = 1;
    if (clean.length === 3 || clean.length === 4) {
      r = Number.parseInt(`${clean[0]}${clean[0]}`, 16);
      g = Number.parseInt(`${clean[1]}${clean[1]}`, 16);
      b = Number.parseInt(`${clean[2]}${clean[2]}`, 16);
      if (clean.length === 4) {
        alpha = Number.parseInt(`${clean[3]}${clean[3]}`, 16) / 255;
      }
    } else if (clean.length === 6 || clean.length === 8) {
      r = Number.parseInt(clean.slice(0, 2), 16);
      g = Number.parseInt(clean.slice(2, 4), 16);
      b = Number.parseInt(clean.slice(4, 6), 16);
      if (clean.length === 8) {
        alpha = Number.parseInt(clean.slice(6, 8), 16) / 255;
      }
    } else {
      return null;
    }
    if (
      Number.isNaN(r) ||
      Number.isNaN(g) ||
      Number.isNaN(b) ||
      !Number.isFinite(alpha) ||
      alpha <= 0.01
    ) {
      return null;
    }
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  }

  const m = trimmed.match(
    /^rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/,
  );
  if (!m) return null;
  const r = Number.parseFloat(m[1]);
  const g = Number.parseFloat(m[2]);
  const b = Number.parseFloat(m[3]);
  let alpha = 1;
  if (m[4] !== undefined) {
    alpha = m[4].endsWith("%") ? Number.parseFloat(m[4]) / 100 : Number.parseFloat(m[4]);
  }
  if (
    !Number.isFinite(r) ||
    !Number.isFinite(g) ||
    !Number.isFinite(b) ||
    !Number.isFinite(alpha) ||
    alpha <= 0.01
  ) {
    return null;
  }
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

function isTransparentCssColor(raw: string | null | undefined): boolean {
  if (!raw) return true;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed || trimmed === "transparent" || trimmed === "none") return true;
  if (trimmed.startsWith("#") || trimmed.startsWith("rgb")) {
    return parseOpaqueColorLuminance(trimmed) === null;
  }
  return false;
}

function detectDarkSurface(anchorEl?: WebElement | null): boolean {
  if (typeof document === "undefined" || typeof window === "undefined") {
    return false;
  }

  // 1. Walk up from the anchor element to find the nearest opaque computed background
  let cur: WebElement | null = anchorEl ?? null;
  for (let depth = 0; cur && depth < 32; depth += 1) {
    const lum = parseOpaqueColorLuminance(window.getComputedStyle?.(cur)?.backgroundColor);
    if (lum !== null) return lum < 0.5;
    cur = cur.parentElement;
  }

  // 2. Check Paseo / Theme Studio surface CSS custom properties on :root
  const rootStyle = window.getComputedStyle?.(document.documentElement);
  for (const varName of ["--colors-surface0", "--colors-surface1", "--ts-bg"]) {
    const lum = parseOpaqueColorLuminance(rootStyle?.getPropertyValue?.(varName));
    if (lum !== null) return lum < 0.5;
  }

  // 3. Check opaque body / documentElement background (skipping transparent rgba(..., 0))
  if (document.body) {
    const bodyLum = parseOpaqueColorLuminance(
      window.getComputedStyle?.(document.body)?.backgroundColor,
    );
    if (bodyLum !== null) return bodyLum < 0.5;
  }
  const rootLum = parseOpaqueColorLuminance(rootStyle?.backgroundColor);
  if (rootLum !== null) return rootLum < 0.5;

  // 4. Inspect root light/dark theme classes
  const rootClass = document.documentElement.getAttribute("class") ?? "";
  if (/\b(?:light|pluginLight)\b/.test(rootClass)) return false;
  if (
    /\b(?:dark|darkZinc|darkMidnight|darkClaude|darkGhostty|darkPureBlack|darkNikus|pluginDark)\b/.test(
      rootClass,
    )
  ) {
    return true;
  }

  // 5. System prefers-color-scheme fallback
  return Boolean(window.matchMedia?.("(prefers-color-scheme: dark)")?.matches);
}

function inferVisualKind(rawPath: string): FileVisualKind {
  if (rawPath.endsWith("/") || rawPath.endsWith("\\")) return "folder";
  const ext = extractExtension(rawPath);
  if (!ext && (rawPath.startsWith("~/") || rawPath.startsWith("/"))) {
    // Dot-folders like ~/.npm/_cacache or directories without extension
    const base = rawPath.split(/[\\/]/).pop() ?? "";
    if (!base.includes(".") || base.startsWith(".")) return "folder";
  }
  return describeFileType(ext, false).kind;
}

function isExcludedElement(el: WebElement): boolean {
  return Boolean(el.closest(EXCLUDED_ANCESTOR_SELECTOR));
}

function readInlineCodeCandidatePath(
  el: WebElement,
): { readonly candidateText: string; readonly displayLabel: string } | null {
  const liveText = (el.textContent ?? "").trim();
  if (!liveText) return null;
  // Better Paseo wraps recognized paths in <span data-pmono=""> and stores the full path in aria-label
  // when visually middle-truncated.
  if (el.hasAttribute("data-pmono")) {
    const ariaPath = (
      el.getAttribute("aria-label") ??
      el.closest('[role="link"][aria-label]')?.getAttribute("aria-label") ??
      ""
    ).trim();
    if (ariaPath && isLikelyInlineCodePath(ariaPath)) {
      return { candidateText: ariaPath, displayLabel: liveText };
    }
  }
  return { candidateText: liveText, displayLabel: liveText };
}

function extractTargetFromElement(
  el: WebElement,
  detectInlineCodePaths = true,
): WebFileTarget | null {
  // Always inspect live anchor href first so recycled DOM nodes never carry stale paths
  const href = (el.getAttribute("href") ?? el.getAttribute("data-href") ?? "").trim();
  if (href) {
    const parsed = parseLocalFileReference(href);
    // A non-empty href that fails local-file parsing (e.g. recycled <a> now pointing to https://...)
    // must immediately return null and never fall through to stale data-pfd-path attributes.
    if (!parsed) return null;
    if (
      el.getAttribute("data-paseo-markdown-recognized-link") === "true" &&
      (!detectInlineCodePaths || !isLikelyInlineCodePath(parsed.rawPath))
    ) {
      return null;
    }
    const label =
      (el.textContent ?? "").trim() || parsed.rawPath.split(/[\\/]/).pop() || parsed.rawPath;
    return {
      rawPath: parsed.rawPath,
      label,
      kind: inferVisualKind(parsed.rawPath),
      lineStart: parsed.lineStart,
      lineEnd: parsed.lineEnd,
    };
  }

  // Recycled anchor whose href was removed must not fall back to stale cached path
  if (el.getAttribute("data-pfd-source") === "anchor" || el.tagName.toLowerCase() === "a") {
    return null;
  }

  // For inline <code> / Better Paseo <span data-pmono=""> chips, re-validate live content so
  // virtualized list reuse never stays stale.
  if (
    el.getAttribute("data-pfd-source") === "code" ||
    el.tagName.toLowerCase() === "code" ||
    el.hasAttribute("data-pmono")
  ) {
    if (!detectInlineCodePaths) return null;
    const candidate = readInlineCodeCandidatePath(el);
    if (!candidate || !isLikelyInlineCodePath(candidate.candidateText)) return null;
    const parsed = parseLocalFileReference(candidate.candidateText);
    if (!parsed) return null;
    return {
      rawPath: parsed.rawPath,
      label: candidate.displayLabel,
      kind: inferVisualKind(parsed.rawPath),
      lineStart: parsed.lineStart,
      lineEnd: parsed.lineEnd,
    };
  }

  const cachedPath = el.getAttribute("data-pfd-path");
  if (cachedPath) {
    const ls = el.getAttribute("data-pfd-line-start");
    const le = el.getAttribute("data-pfd-line-end");
    const kind = (el.getAttribute("data-pfd-kind") as FileVisualKind | null) ?? inferVisualKind(cachedPath);
    const label = (el.textContent ?? "").trim() || cachedPath.split(/[\\/]/).pop() || cachedPath;
    return {
      rawPath: cachedPath,
      label,
      kind,
      lineStart: ls ? Number.parseInt(ls, 10) : undefined,
      lineEnd: le ? Number.parseInt(le, 10) : undefined,
    };
  }

  return null;
}

function isDeckHiddenFast(deck: WebElement): boolean {
  if (deck.isConnected === false) return true;
  if (deck.hasAttribute("hidden") || deck.getAttribute("aria-hidden") === "true") return true;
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

function isDeckHidden(deck: WebElement, win: WebWindow): boolean {
  if (isDeckHiddenFast(deck)) return true;
  const cs = win.getComputedStyle?.(deck);
  if (
    cs &&
    (cs.display === "none" ||
      cs.visibility === "hidden" ||
      cs.opacity === "0" ||
      cs.pointerEvents === "none")
  ) {
    return true;
  }
  return false;
}

function isElementVisible(el: WebElement, win: WebWindow): boolean {
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return false;
  if (rect.right <= 0 || rect.bottom <= 0 || rect.left >= win.innerWidth || rect.top >= win.innerHeight) {
    return false;
  }
  let cur: WebElement | null = el;
  for (let depth = 0; cur && depth < 24; depth += 1) {
    if (cur.getAttribute("aria-hidden") === "true") return false;
    const cs = win.getComputedStyle?.(cur);
    if (cs) {
      if (cs.display === "none" || cs.visibility === "hidden" || cs.opacity === "0") {
        return false;
      }
      if (cur.matches(DECK_SELECTOR) && cs.pointerEvents === "none") {
        return false;
      }
    }
    cur = cur.parentElement;
  }
  return true;
}

function findOwningPaneScope(
  anchorEl: WebElement | null,
  deck: WebElement,
  win: WebWindow,
): WebElement {
  const composerEl = anchorEl?.closest(COMPOSER_SELECTOR) ?? null;
  const start = composerEl ?? anchorEl;
  if (!start || start === deck) return deck;

  let cur: WebElement | null = start.parentElement;
  let lastSingleComposerScope: WebElement | null = null;
  let hops = 0;
  while (cur && cur !== deck && hops < 24) {
    if (composerEl) {
      const visibleComposers = Array.from(cur.querySelectorAll(COMPOSER_SELECTOR)).filter(
        (c) => !c.closest(EXPLORER_SELECTOR) && isElementVisible(c, win),
      );
      if (visibleComposers.length > 1) {
        break;
      }
      lastSingleComposerScope = cur;
    }
    const visibleTabRows = Array.from(
      cur.querySelectorAll('[data-testid="workspace-tabs-row"]'),
    ).filter((row) => !row.closest(EXPLORER_SELECTOR) && isElementVisible(row, win));
    if (visibleTabRows.length === 1) {
      return cur;
    }
    if (visibleTabRows.length > 1) {
      break;
    }
    cur = cur.parentElement;
    hops += 1;
  }

  return lastSingleComposerScope ?? deck;
}

function collectDomContextHint(
  doc: WebDocument,
  win: WebWindow,
  anchorEl: WebElement | null,
): string | null {
  const parts: string[] = [];

  const newWsHeader = doc.querySelector('[data-testid="new-workspace-header"]');
  const isNewWorkspaceVisible = Boolean(newWsHeader && isElementVisible(newWsHeader, win));

  let deck: WebElement | null = anchorEl?.closest(DECK_SELECTOR) ?? null;
  if (deck && !isElementVisible(deck, win)) {
    deck = null;
  }
  if (!deck && !isNewWorkspaceVisible) {
    const decks = Array.from(doc.querySelectorAll(DECK_SELECTOR));
    // Never fall back to a hidden/inactive decks[0]
    deck = decks.find((d) => isElementVisible(d, win)) ?? null;
  }

  if (isNewWorkspaceVisible && (!deck || !anchorEl?.closest(DECK_SELECTOR))) {
    parts.push("pfd-ctx:new-workspace");
  } else if (deck) {
    const deckId = deck.getAttribute("data-testid");
    if (deckId) parts.push(deckId);

    // Scope tab + agent-chat-scroll inspection to the split pane owning anchorEl/composerEl
    // so an open agent tab in a sibling split pane never masks a draft tab in this pane.
    const paneScope = findOwningPaneScope(anchorEl, deck, win);

    // Find active agent/draft tab inside this exact pane (excluding right-side explorer tabs)
    let hasSelectedTab = false;
    let hasSelectedAgentTab = false;
    let hasSelectedDraftTab = false;
    const tabs = Array.from(paneScope.querySelectorAll(EXPLORER_TAB_SELECTOR));
    for (const tab of tabs) {
      if (tab.closest(EXPLORER_SELECTOR)) continue;
      if (!isElementVisible(tab, win)) continue;
      if (
        tab.getAttribute("aria-selected") === "true" ||
        tab.getAttribute("data-state") === "active"
      ) {
        hasSelectedTab = true;
        const tid = tab.getAttribute("data-testid");
        if (tid) {
          parts.push(tid);
          if (/draft/i.test(tid) || /^workspace-tab-new(?:[-_:]|$)/i.test(tid)) {
            hasSelectedDraftTab = true;
          } else if (
            tid.startsWith("workspace-tab-agent_") ||
            /^workspace-tab-agent[-:]/i.test(tid)
          ) {
            hasSelectedAgentTab = true;
          }
        }
      }
    }

    if (hasSelectedDraftTab) {
      parts.push("pfd-ctx:draft");
    } else if (!hasSelectedAgentTab) {
      const hasVisibleAgentScroll = Array.from(
        paneScope.querySelectorAll('[data-testid="agent-chat-scroll"]'),
      ).some((s) => !s.closest(EXPLORER_SELECTOR) && isElementVisible(s, win));
      if (!hasVisibleAgentScroll && (hasSelectedTab || Boolean(anchorEl?.closest(COMPOSER_SELECTOR)))) {
        parts.push("pfd-ctx:draft");
      }
    }
  } else if (anchorEl?.closest(COMPOSER_SELECTOR)) {
    parts.push("pfd-ctx:embedded");
  }

  const loc = getCurrentLocationHint();
  if (loc) parts.push(loc);

  return parts.length > 0 ? parts.join(" ") : null;
}

type GetPathForFileFn = (file: WebFile) => unknown;

function getHostFilePathResolver(win?: WebWindow | null): GetPathForFileFn | null {
  if (!win) return null;
  const host = win as unknown as {
    paseoDesktop?: {
      getPathForFile?: GetPathForFileFn;
      webUtils?: { getPathForFile?: GetPathForFileFn };
    };
    electron?: { webUtils?: { getPathForFile?: GetPathForFileFn } };
    webUtils?: { getPathForFile?: GetPathForFileFn };
  };
  // Paseo Desktop (Electron 44 preload.js) exposes `window.paseoDesktop.webUtils.getPathForFile`.
  if (typeof host.paseoDesktop?.webUtils?.getPathForFile === "function") {
    return (file) => host.paseoDesktop!.webUtils!.getPathForFile!(file);
  }
  if (typeof host.paseoDesktop?.getPathForFile === "function") {
    return (file) => host.paseoDesktop!.getPathForFile!(file);
  }
  if (typeof host.electron?.webUtils?.getPathForFile === "function") {
    return (file) => host.electron!.webUtils!.getPathForFile!(file);
  }
  if (typeof host.webUtils?.getPathForFile === "function") {
    return (file) => host.webUtils!.getPathForFile!(file);
  }
  return null;
}

function hasLegacyFilePathSupport(): boolean {
  return typeof File !== "undefined" && Boolean(File?.prototype && "path" in File.prototype);
}

function resolveFilePathFromObject(file: WebFile, resolver: GetPathForFileFn | null): string | null {
  if (resolver) {
    try {
      const bridged = resolver(file);
      if (typeof bridged === "string" && bridged.trim()) {
        return bridged.trim();
      }
    } catch {
      // Electron webUtils.getPathForFile throws for synthetic/non-native File instances.
    }
  }
  if (typeof file.path === "string" && file.path.trim()) {
    return file.path.trim();
  }
  return null;
}

function extractStrictlyAbsoluteLocalPaths(rawText: string): string[] | null {
  if (!rawText || rawText.length > 4096) return null;
  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length === 0 || lines.length > 32) return null;

  const paths: string[] = [];
  for (const rawLine of lines) {
    if (/[\x00-\x1f]/.test(rawLine)) return null;
    const unquoted =
      (rawLine.startsWith('"') && rawLine.endsWith('"') && rawLine.length > 2) ||
      (rawLine.startsWith("'") && rawLine.endsWith("'") && rawLine.length > 2)
        ? rawLine.slice(1, -1).trim()
        : rawLine;
    if (!unquoted || /\s{2,}|\t/.test(unquoted)) return null;
    if (/[<>|?*;`]|[\u3002\uff01\uff1f\uff1b]/.test(unquoted)) return null;

    const isFileUri = /^file:\/\//i.test(unquoted);
    const isPosixAbs =
      unquoted.startsWith("/") &&
      !unquoted.startsWith("//") &&
      !unquoted.startsWith("/*") &&
      !unquoted.includes("://") &&
      /^\/[^/\0]+\/[^/\0]+/.test(unquoted);
    const isHomeAbs = /^~\/[^/\0]+/.test(unquoted);
    const isWinDrive = /^[A-Za-z]:[\\/][^\\/\0]+/.test(unquoted);
    const isWinUnc = /^\\\\[^\\/\s]+\\[^\\/\s]+/.test(unquoted);
    if (!isFileUri && !isPosixAbs && !isHomeAbs && !isWinDrive && !isWinUnc) {
      return null;
    }

    const parsed = parseLocalFileReference(unquoted);
    if (!parsed) return null;
    const ext = extractExtension(parsed.rawPath);
    if (describeFileType(ext, false).strategy === "image") {
      return null;
    }
    paths.push(parsed.rawPath);
  }
  return paths.length > 0 ? paths : null;
}

function extractExternalFilePaths(
  dt: WebDataTransfer | null | undefined,
  win?: WebWindow | null,
): string[] | null {
  if (!dt) return null;
  const resolver = getHostFilePathResolver(win);
  const files = dt.files ? Array.from(dt.files) : [];
  if (files.length > 0) {
    // Never hijack image drags — preserve Paseo's built-in image upload!
    const hasAnyImage = files.some((f) => (f.type ?? "").toLowerCase().startsWith("image/"));
    if (hasAnyImage) return null;

    const paths: string[] = [];
    for (const file of files) {
      const resolved = resolveFilePathFromObject(file, resolver);
      if (resolved) {
        if (describeFileType(extractExtension(resolved), false).strategy === "image") {
          return null;
        }
        paths.push(resolved);
      }
    }
    if (paths.length > 0) return paths;
  }

  // Fallback to text/uri-list containing file:// URLs
  try {
    const uriList = dt.getData("text/uri-list");
    if (uriList) {
      const lines = uriList
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith("#") && /^file:/i.test(l));
      const parsedPaths: string[] = [];
      for (const line of lines) {
        const parsed = parseLocalFileReference(line);
        if (parsed) {
          const ext = extractExtension(parsed.rawPath);
          if (describeFileType(ext, false).strategy === "image") {
            return null;
          }
          parsedPaths.push(parsed.rawPath);
        }
      }
      if (parsedPaths.length > 0) return parsedPaths;
    }
  } catch {
    // getData may be empty during dragover
  }

  // Final fallback to text/plain strictly when every line is a valid local absolute path
  try {
    const plain = dt.getData("text/plain");
    if (plain) {
      const parsedPaths = extractStrictlyAbsoluteLocalPaths(plain);
      if (parsedPaths && parsedPaths.length > 0) return parsedPaths;
    }
  } catch {
    // getData may be empty during dragover
  }

  return null;
}

function canResolveExternalDropOnDragOver(
  dt: WebDataTransfer | null | undefined,
  win: WebWindow,
): boolean {
  if (!dt) return false;
  if (getHostFilePathResolver(win) !== null) return true;
  if (hasLegacyFilePathSupport()) return true;
  const immediate = extractExternalFilePaths(dt, win);
  if (immediate && immediate.length > 0) return true;
  const types = dt.types ? Array.from(dt.types) : [];
  // In Electron 44 without a getPathForFile bridge, do not hijack native Files drags over
  // the composer — only intercept URI-list-only drags that Paseo's native upload does not claim.
  return types.includes("text/uri-list") && !types.includes("Files");
}

function hasExternalFilesType(dt: WebDataTransfer | null | undefined): boolean {
  if (!dt?.types) return false;
  const types = Array.from(dt.types);
  return types.includes("Files") || types.includes("text/uri-list");
}

function findComposerAtPoint(
  doc: WebDocument,
  win: WebWindow,
  target: unknown,
  clientX?: number,
  clientY?: number,
): WebElement | null {
  const el = resolveElementFromTarget(target);
  const viaClosest = el?.closest(COMPOSER_SELECTOR) ?? null;
  if (viaClosest && isElementVisible(viaClosest, win)) return viaClosest;

  if (typeof clientX === "number" && typeof clientY === "number") {
    const composers = Array.from(doc.querySelectorAll(COMPOSER_SELECTOR));
    for (const comp of composers) {
      if (!isElementVisible(comp, win)) continue;
      const rect = comp.getBoundingClientRect();
      if (
        clientX >= rect.left - 20 &&
        clientX <= rect.right + 20 &&
        clientY >= rect.top - 20 &&
        clientY <= rect.bottom + 20
      ) {
        return comp;
      }
    }
  }
  return null;
}

const MENU_SVGS = {
  preview: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="14" y1="3" x2="14" y2="21"/></svg>`,
  beside: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="12" y1="3" x2="12" y2="21"/></svg>`,
  finder: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z"/></svg>`,
  external: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>`,
  pill: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>`,
  path: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2='19'/></svg>`,
  copy: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`,
  translate: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 8 6 6"/><path d="m4 14 6-6 2-3"/><path d="M2 5h12"/><path d="M7 2h1"/><path d="m22 22-5-10-5 10"/><path d="M14 18h6"/></svg>`,
  image: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>`,
  table: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="3" y1="15" x2="21" y2="15"/><line x1="9" y1="3" x2="9" y2="21"/></svg>`,
};

// Small-size outlined editor marks for hover cards and context menu (14x14 crisp stroke).
function getEditorOutlineSvg(editor: EditorAppId): string {
  switch (editor) {
    case "antigravity":
      return `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M5 19 12 4l7 15"/><path d="M8.5 14.5c2.2-1.8 4.8-1.8 7 0"/></svg>`;
    case "cursor":
      return `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2.5 20.5 7.5 20.5 16.5 12 21.5 3.5 16.5 3.5 7.5 12 2.5"/><polyline points="12 12 20.5 7.5"/><polyline points="12 12 12 21.5"/><polyline points="12 12 3.5 7.5"/></svg>`;
    case "vscode":
    case "vscode-insiders":
    case "vscodium":
      return `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M16.5 3.5 20.5 5.5v13l-4 2-9-8.5-4 3-1.5-1.2L5.5 12 2 10.2 3.5 9l4 3 9-8.5Z"/></svg>`;
    case "kiro":
    case "trae":
      return `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="3.5" width="17" height="17" rx="3.5"/><polyline points="8.5 9.5 11.5 12 8.5 14.5"/><line x1="13.5" y1="14.5" x2="16.5" y2="14.5"/></svg>`;
    case "zed":
      return `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="3.5" width="17" height="17" rx="3"/><polyline points="8 9 16 9 8 15 16 15"/></svg>`;
    case "nvim":
    case "vim":
      return `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2.5 21.5 12 12 21.5 2.5 12 12 2.5"/><polyline points="8.5 8.5 12 16 15.5 8.5"/></svg>`;
    case "xcode":
      return `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="m14.5 6.5 3 3-9 9H5.5v-3l9-9Z"/><path d="M13 5l1.5-1.5a2.1 2.1 0 0 1 3 0l3 3a2.1 2.1 0 0 1 0 3L19 11"/></svg>`;
    case "sublime":
      return `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M18 5 6 9v4l12 4v-4L6 9"/><path d="M6 15l12 4"/></svg>`;
    case "android-studio":
    case "webstorm":
    case "idea":
    case "pycharm":
    case "goland":
      return `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="3.5" width="17" height="17" rx="3"/><line x1="7.5" y1="16.5" x2="13.5" y2="16.5"/><polyline points="8 9 10.5 12 8 14"/></svg>`;
    case "system":
    default:
      return MENU_SVGS.external;
  }
}

function formatHoverBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

interface TableCellInfo {
  readonly el: WebElement;
  readonly text: string;
  readonly visualText: string;
  readonly isHeader: boolean;
  readonly align: "left" | "center" | "right";
  readonly row: number;
  readonly col: number;
}

interface TableSelectionBounds {
  readonly r0: number;
  readonly r1: number;
  readonly c0: number;
  readonly c1: number;
}

const MATH_SKIP_TAGS = new Set([
  "SCRIPT",
  "STYLE",
  "NOSCRIPT",
  "MATH",
  "ANNOTATION",
  "ANNOTATION-XML",
]);

const SELECTION_BLOCK_TAGS = new Set([
  "ADDRESS",
  "ARTICLE",
  "ASIDE",
  "BLOCKQUOTE",
  "DD",
  "DIV",
  "DL",
  "DT",
  "FIGCAPTION",
  "FIGURE",
  "FOOTER",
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
  "TABLE",
  "TR",
  "UL",
]);

function isDisplayMathElement(el: WebElement): boolean {
  const dataDisplay = (el.getAttribute("data-display") ?? "").trim().toLowerCase();
  const dataMathDisplay = (el.getAttribute("data-math-display") ?? "").trim().toLowerCase();
  const dataPaseoDisplay = (el.getAttribute("data-paseo-math-display") ?? "").trim().toLowerCase();
  if (
    dataDisplay === "block" ||
    dataDisplay === "true" ||
    dataMathDisplay === "block" ||
    dataMathDisplay === "true" ||
    dataPaseoDisplay === "block" ||
    dataPaseoDisplay === "true"
  ) {
    return true;
  }
  if (
    dataDisplay === "inline" ||
    dataDisplay === "false" ||
    dataMathDisplay === "inline" ||
    dataMathDisplay === "false"
  ) {
    return false;
  }
  const cls = el.getAttribute("class") ?? "";
  if (/\bkatex-display\b/.test(cls)) return true;
  if (el.tagName.toUpperCase() === "DIV") return true;
  return Boolean(el.querySelector(".katex-display"));
}

function isAlreadyDelimitedMath(text: string): boolean {
  if (text.length >= 4 && text.startsWith("$$") && text.endsWith("$$")) {
    return !text.slice(2, -2).includes("$$");
  }
  if (
    text.length >= 3 &&
    text.startsWith("$") &&
    text.endsWith("$") &&
    !text.startsWith("$$") &&
    !text.endsWith("$$")
  ) {
    return !/(^|[^\\])\$/.test(text.slice(1, -1));
  }
  if (text.length >= 4 && text.startsWith("\\[") && text.endsWith("\\]")) {
    return true;
  }
  if (text.length >= 4 && text.startsWith("\\(") && text.endsWith("\\)")) {
    return true;
  }
  return false;
}

function formatMathSource(source: string, display: boolean, preserveNewlines = false): string {
  const trimmed = source.trim();
  if (!trimmed) return "";
  if (isAlreadyDelimitedMath(trimmed)) {
    return preserveNewlines ? trimmed : trimmed.replace(/\r?\n+/g, " ").trim();
  }
  const cleaned = preserveNewlines ? trimmed : trimmed.replace(/\r?\n+/g, " ").trim();
  if (!cleaned) return "";
  return display ? `$$${cleaned}$$` : `$${cleaned}$`;
}

function readKatexAnnotation(el: WebElement): string {
  const ann =
    el.querySelector('annotation[encoding="application/x-tex"]') ?? el.querySelector("annotation");
  return (ann?.textContent ?? "").trim();
}

function extractCleanCellText(cell: WebElement, mode: "markdown" | "visual"): string {
  const parts: string[] = [];

  const walk = (node: WebNode): void => {
    if (node.nodeType === 3) {
      if (node.nodeValue) parts.push(node.nodeValue);
      return;
    }
    if (node.nodeType !== 1) return;
    const el = node as unknown as WebElement;
    const tag = (el.tagName || "").toUpperCase();
    if (MATH_SKIP_TAGS.has(tag)) return;
    const cls = el.getAttribute("class") ?? "";
    if (/\bkatex-mathml\b/.test(cls)) return;
    if (tag === "BR") {
      parts.push(" ");
      return;
    }

    const isMathRole = el.getAttribute("role") === "math";
    const mathSrc = isMathRole ? (el.getAttribute("data-math-source") ?? "").trim() : "";
    const isKatexRoot = /\bkatex(?:-display)?\b/.test(cls);

    if (mode === "markdown") {
      if (mathSrc) {
        parts.push(formatMathSource(mathSrc, isDisplayMathElement(el)));
        return;
      }
      if (isMathRole || isKatexRoot) {
        const ann = readKatexAnnotation(el);
        if (ann) {
          parts.push(formatMathSource(ann, isDisplayMathElement(el)));
          return;
        }
      }
    } else if (isMathRole || isKatexRoot) {
      const katexHtml = el.querySelector(".katex-html");
      if (katexHtml) {
        const visual = (katexHtml.textContent ?? "").replace(/\u200B/g, "");
        if (visual.trim()) {
          parts.push(visual);
          return;
        }
      }
      if (mathSrc) {
        parts.push(mathSrc);
        return;
      }
    }

    const children = el.childNodes;
    if (children && children.length > 0) {
      for (let i = 0; i < children.length; i += 1) {
        walk(children[i]);
      }
    } else if (el.textContent) {
      parts.push(el.textContent);
    }
  };

  walk(cell);
  return parts.join("").replace(/\r?\n+/g, " ").replace(/\s+/g, " ").trim();
}

function extractFragmentTextWithBlocks(root: WebElement): string {
  const parts: string[] = [];

  const appendNewline = () => {
    if (parts.length === 0) return;
    const last = parts[parts.length - 1];
    if (!last.endsWith("\n")) {
      parts.push("\n");
    }
  };

  const walk = (node: WebNode): void => {
    if (node.nodeType === 3) {
      const val = node.nodeValue ?? "";
      if (val) parts.push(val);
      return;
    }
    if (node.nodeType !== 1) return;
    const el = node as unknown as WebElement;
    const tag = (el.tagName || "").toUpperCase();
    if (MATH_SKIP_TAGS.has(tag)) return;
    const cls = el.getAttribute("class") ?? "";
    if (/\bkatex-mathml\b/.test(cls)) return;
    if (tag === "BR") {
      parts.push("\n");
      return;
    }

    const isBlock = SELECTION_BLOCK_TAGS.has(tag);
    if (isBlock) appendNewline();

    const children = el.childNodes;
    if (children && children.length > 0) {
      for (let i = 0; i < children.length; i += 1) {
        const child = children[i];
        if (tag === "TR" && i > 0 && child.nodeType === 1) {
          const childTag = ((child as unknown as WebElement).tagName || "").toUpperCase();
          if (childTag === "TD" || childTag === "TH") {
            parts.push("\t");
          }
        }
        walk(child);
      }
    } else if (el.textContent) {
      parts.push(el.textContent);
    }

    if (isBlock) appendNewline();
  };

  walk(root);
  return parts.join("").replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

function extractCleanSelectedText(
  sel: WebSelection,
  range: WebRange,
  doc: WebDocument,
): string {
  const fallback = sel.toString();
  if (!range.cloneContents) return fallback;

  const commonEl = resolveElementFromTarget(range.commonAncestorContainer);
  const mathAncestor =
    commonEl?.closest('[role="math"][data-math-source], .katex, .katex-mathml, math') ?? null;
  const hasMathInside =
    mathAncestor !== null ||
    Boolean(
      commonEl?.querySelector(
        '[role="math"][data-math-source], .katex, .katex-mathml, math, annotation, annotation-xml',
      ),
    );
  if (!hasMathInside) {
    return fallback;
  }

  try {
    const wrapper = doc.createElement("div");
    wrapper.appendChild(range.cloneContents());

    const enclosingMath = commonEl?.closest('[role="math"][data-math-source]') ?? null;
    if (enclosingMath && !wrapper.querySelector('[role="math"][data-math-source]')) {
      const src = (enclosingMath.getAttribute("data-math-source") ?? "").trim();
      if (src) {
        return formatMathSource(src, isDisplayMathElement(enclosingMath), true);
      }
    }

    const mathNodes = Array.from(wrapper.querySelectorAll('[role="math"][data-math-source]'));
    for (const node of mathNodes) {
      const src = (node.getAttribute("data-math-source") ?? "").trim();
      if (src) {
        node.textContent = formatMathSource(src, isDisplayMathElement(node), true);
      }
    }

    const katexNodes = Array.from(wrapper.querySelectorAll(".katex-display, .katex"));
    for (const node of katexNodes) {
      if (node.closest('[role="math"][data-math-source]')) continue;
      const ann = readKatexAnnotation(node);
      if (ann) {
        node.textContent = formatMathSource(ann, isDisplayMathElement(node), true);
      }
    }

    const mathmlNodes = Array.from(
      wrapper.querySelectorAll(".katex-mathml, math, annotation, annotation-xml"),
    );
    for (const node of mathmlNodes) {
      node.remove();
    }

    const cleaned = extractFragmentTextWithBlocks(wrapper);
    return cleaned || fallback;
  } catch {
    return fallback;
  }
}

function parseTableGrid(table: WebElement, win: WebWindow): TableCellInfo[][] {
  const trs = Array.from(table.querySelectorAll("tr")).filter((tr) => tr.closest("table") === table);
  const grid: TableCellInfo[][] = [];
  for (let r = 0; r < trs.length; r += 1) {
    const tr = trs[r];
    const row: TableCellInfo[] = [];
    const cells = Array.from(tr.children).filter((ch) => {
      const tag = ch.tagName.toUpperCase();
      return tag === "TH" || tag === "TD";
    });
    let colIdx = 0;
    for (const cell of cells) {
      const span = Math.max(1, Math.min(24, cell.colSpan ?? 1));
      const text = extractCleanCellText(cell, "markdown");
      const visualText = extractCleanCellText(cell, "visual") || text;
      const isHeader = cell.tagName.toUpperCase() === "TH" || Boolean(cell.closest("thead"));
      const rawAlign =
        (cell.getAttribute("data-paseo-markdown-align") ??
          cell.getAttribute("align") ??
          win.getComputedStyle?.(cell)?.textAlign ??
          "left").toLowerCase();
      const align: "left" | "center" | "right" =
        rawAlign === "center" ? "center" : rawAlign === "right" ? "right" : "left";
      for (let s = 0; s < span; s += 1) {
        row.push({
          el: cell,
          text: s === 0 ? text : "",
          visualText: s === 0 ? visualText : "",
          isHeader,
          align,
          row: r,
          col: colIdx,
        });
        colIdx += 1;
      }
    }
    if (row.length > 0) grid.push(row);
  }
  return grid;
}

function escapeMarkdownCell(text: string): string {
  return text.replace(/\|/g, "\\|").replace(/\r?\n/g, " ").trim();
}

function sliceTableGrid(
  grid: TableCellInfo[][],
  bounds?: TableSelectionBounds | null,
): TableCellInfo[][] {
  if (!bounds) return grid;
  const r0 = Math.max(0, Math.min(bounds.r0, bounds.r1));
  const r1 = Math.min(grid.length - 1, Math.max(bounds.r0, bounds.r1));
  const c0 = Math.max(0, Math.min(bounds.c0, bounds.c1));
  const c1 = Math.max(bounds.c0, bounds.c1);
  const out: TableCellInfo[][] = [];
  const hasHeaderRow0 = r0 > 0 && grid[0]?.some((c) => c.isHeader);
  const selectedCellCount = (r1 - r0 + 1) * (c1 - c0 + 1);
  if (hasHeaderRow0 && selectedCellCount > 1) {
    out.push(grid[0].slice(c0, c1 + 1));
  }
  for (let r = r0; r <= r1; r += 1) {
    const row = grid[r];
    if (!row) continue;
    out.push(row.slice(c0, c1 + 1));
  }
  return out;
}

function serializeGridToMarkdown(
  grid: TableCellInfo[][],
  bounds?: TableSelectionBounds | null,
): string {
  if (grid.length === 0) return "";
  if (bounds && bounds.r0 === bounds.r1 && bounds.c0 === bounds.c1) {
    return grid[bounds.r0]?.[bounds.c0]?.text ?? "";
  }
  const sliced = sliceTableGrid(grid, bounds);
  if (sliced.length === 0) return "";
  const colCount = Math.max(...sliced.map((r) => r.length), 1);
  const padRow = (row: TableCellInfo[]) =>
    Array.from({ length: colCount }, (_, i) => escapeMarkdownCell(row[i]?.text ?? ""));
  const headerRow = sliced[0];
  const sepCells = Array.from({ length: colCount }, (_, i) => {
    const align = headerRow[i]?.align ?? "left";
    if (align === "center") return ":---:";
    if (align === "right") return "---:";
    return "---";
  });
  const lines: string[] = [
    `| ${padRow(headerRow).join(" | ")} |`,
    `| ${sepCells.join(" | ")} |`,
  ];
  for (let r = 1; r < sliced.length; r += 1) {
    lines.push(`| ${padRow(sliced[r]).join(" | ")} |`);
  }
  return lines.join("\n");
}

function wrapCanvasText(ctx: WebCanvas2D, text: string, maxWidth: number): string[] {
  if (!text) return [""];
  const lines: string[] = [];
  let line = "";
  for (const ch of Array.from(text)) {
    const next = line + ch;
    if (line && ctx.measureText(next).width > maxWidth) {
      lines.push(line);
      line = ch === " " ? "" : ch;
    } else {
      line = next;
    }
  }
  if (line || lines.length === 0) lines.push(line);
  return lines;
}

function readThemeVar(win: WebWindow, doc: WebDocument, name: string, fallback: string): string {
  const v = win.getComputedStyle?.(doc.documentElement)?.getPropertyValue?.(name)?.trim();
  return v || fallback;
}

function drawRoundedRect(
  ctx: WebCanvas2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

async function renderTableGridToPngBlob(
  doc: WebDocument,
  win: WebWindow,
  grid: TableCellInfo[][],
  bounds?: TableSelectionBounds | null,
  anchorEl?: WebElement | null,
): Promise<unknown | null> {
  const sliced = sliceTableGrid(grid, bounds);
  if (sliced.length === 0) return null;
  const colCount = Math.max(...sliced.map((r) => r.length), 1);

  const canvas = doc.createElement("canvas");
  const ctx = canvas.getContext?.("2d");
  if (!ctx) return null;

  const isDark = detectDarkSurface(anchorEl);
  const rawOuterBg = readThemeVar(win, doc, "--colors-surface0", "");
  const rawCardBg = readThemeVar(win, doc, "--colors-surface1", "");
  const rawHeaderBg = readThemeVar(win, doc, "--colors-surface2", "");
  const outerBg = !isTransparentCssColor(rawOuterBg)
    ? rawOuterBg
    : isDark
      ? "#18181b"
      : "#f7f6f2";
  const cardBg = !isTransparentCssColor(rawCardBg)
    ? rawCardBg
    : isDark
      ? "#222328"
      : "#ffffff";
  const headerBg = !isTransparentCssColor(rawHeaderBg)
    ? rawHeaderBg
    : isDark
      ? "#2c2e36"
      : "#f1efe8";
  const zebraBg = isDark ? "rgba(255,255,255,0.025)" : "rgba(0,0,0,0.018)";
  const borderCol = readThemeVar(
    win,
    doc,
    "--colors-border",
    isDark ? "rgba(255,255,255,0.14)" : "rgba(15,23,42,0.14)",
  );
  const fgCol = readThemeVar(win, doc, "--colors-foreground", isDark ? "#f4f4f5" : "#111827");
  const fontFamily =
    readThemeVar(win, doc, "--paseo-ui-font", "") ||
    '-apple-system, BlinkMacSystemFont, "PingFang SC", "Segoe UI", sans-serif';

  const outerPad = 18;
  const cellPadX = 13;
  const cellPadY = 9;
  const fontSize = 13;
  const lineHeight = 19;
  const minColW = 64;
  const maxColW = colCount <= 3 ? 340 : colCount <= 5 ? 250 : 195;

  const colWidths = Array.from({ length: colCount }, () => minColW);
  for (let r = 0; r < sliced.length; r += 1) {
    const isHdr = r === 0 && sliced[r].some((c) => c.isHeader);
    ctx.font = `${isHdr ? 600 : 400} ${fontSize}px ${fontFamily}`;
    for (let c = 0; c < colCount; c += 1) {
      const txt = sliced[r][c]?.visualText ?? sliced[r][c]?.text ?? "";
      const measured = Math.ceil(ctx.measureText(txt).width) + cellPadX * 2 + 4;
      colWidths[c] = Math.max(colWidths[c], Math.min(maxColW, measured));
    }
  }

  const wrappedRows: string[][][] = [];
  const rowHeights: number[] = [];
  for (let r = 0; r < sliced.length; r += 1) {
    const isHdr = r === 0 && sliced[r].some((c) => c.isHeader);
    ctx.font = `${isHdr ? 600 : 400} ${fontSize}px ${fontFamily}`;
    const rowLines: string[][] = [];
    let maxLines = 1;
    for (let c = 0; c < colCount; c += 1) {
      const lines = wrapCanvasText(
        ctx,
        sliced[r][c]?.visualText ?? sliced[r][c]?.text ?? "",
        colWidths[c] - cellPadX * 2,
      );
      rowLines.push(lines);
      if (lines.length > maxLines) maxLines = lines.length;
    }
    wrappedRows.push(rowLines);
    rowHeights.push(maxLines * lineHeight + cellPadY * 2);
  }

  const tableW = colWidths.reduce((a, b) => a + b, 0);
  const tableH = rowHeights.reduce((a, b) => a + b, 0);
  const rawTotalW = tableW + outerPad * 2;
  const rawTotalH = tableH + outerPad * 2;
  const fitScale = Math.min(1, 2600 / Math.max(1, rawTotalW), 4800 / Math.max(1, rawTotalH));
  const totalW = rawTotalW;
  const totalH = rawTotalH;
  const dpr = Math.min(2, Math.max(1.5, typeof devicePixelRatio === "number" ? devicePixelRatio : 2));

  canvas.width = Math.max(1, Math.round(totalW * fitScale * dpr));
  canvas.height = Math.max(1, Math.round(totalH * fitScale * dpr));
  ctx.scale(dpr * fitScale, dpr * fitScale);

  ctx.fillStyle = outerBg;
  ctx.fillRect(0, 0, totalW, totalH);

  ctx.save();
  drawRoundedRect(ctx, outerPad, outerPad, tableW, tableH, 10);
  ctx.fillStyle = cardBg;
  ctx.fill();
  ctx.clip();

  let curY = outerPad;
  for (let r = 0; r < sliced.length; r += 1) {
    const rh = rowHeights[r];
    const isHdr = r === 0 && sliced[r].some((c) => c.isHeader);
    if (isHdr) {
      ctx.fillStyle = headerBg;
      ctx.fillRect(outerPad, curY, tableW, rh);
    } else if (r % 2 === 0) {
      ctx.fillStyle = zebraBg;
      ctx.fillRect(outerPad, curY, tableW, rh);
    }

    ctx.font = `${isHdr ? 600 : 400} ${fontSize}px ${fontFamily}`;
    ctx.fillStyle = fgCol;
    ctx.textBaseline = "top";

    let curX = outerPad;
    for (let c = 0; c < colCount; c += 1) {
      const cw = colWidths[c];
      const cell = sliced[r][c];
      const align = cell?.align ?? "left";
      ctx.textAlign = align;
      const textX =
        align === "center"
          ? curX + cw / 2
          : align === "right"
            ? curX + cw - cellPadX
            : curX + cellPadX;
      const lines = wrappedRows[r][c] ?? [""];
      for (let li = 0; li < lines.length; li += 1) {
        ctx.fillText(lines[li], textX, curY + cellPadY + li * lineHeight);
      }

      if (c > 0) {
        ctx.strokeStyle = borderCol;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(curX + 0.5, curY);
        ctx.lineTo(curX + 0.5, curY + rh);
        ctx.stroke();
      }
      curX += cw;
    }

    if (r < sliced.length - 1) {
      ctx.strokeStyle = borderCol;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(outerPad, curY + rh - 0.5);
      ctx.lineTo(outerPad + tableW, curY + rh - 0.5);
      ctx.stroke();
    }
    curY += rh;
  }
  ctx.restore();

  drawRoundedRect(ctx, outerPad + 0.5, outerPad + 0.5, tableW - 1, tableH - 1, 10);
  ctx.strokeStyle = borderCol;
  ctx.lineWidth = 1;
  ctx.stroke();

  const releaseCanvas = () => {
    canvas.width = 0;
    canvas.height = 0;
  };
  return await new Promise((resolve) => {
    if (canvas.toBlob) {
      try {
        canvas.toBlob((blob) => {
          releaseCanvas();
          resolve(blob ?? null);
        }, "image/png");
      } catch {
        releaseCanvas();
        resolve(null);
      }
    } else {
      releaseCanvas();
      resolve(null);
    }
  });
}

async function writePngBlobToClipboardOrDownload(
  doc: WebDocument,
  blob: unknown,
  filename: string,
): Promise<"copied" | "downloaded" | "failed"> {
  if (!blob) return "failed";
  if (typeof ClipboardItem === "function" && navigator?.clipboard?.write) {
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      return "copied";
    } catch {
      // Fall back to PNG file download if clipboard image write is restricted.
    }
  }
  if (URL?.createObjectURL && doc.body) {
    try {
      const objectUrl = URL.createObjectURL(blob);
      const link = doc.createElement("a");
      link.href = objectUrl;
      link.download = filename;
      link.style.display = "none";
      doc.body.appendChild(link);
      link.click?.();
      link.remove();
      setTimeout(() => URL?.revokeObjectURL?.(objectUrl), 3000);
      return "downloaded";
    } catch {
      return "failed";
    }
  }
  return "failed";
}

interface InlineCodeHit {
  element: WebElement;
  isRecognizedPath: boolean;
}

function isLocalFileHref(href: string): boolean {
  const trimmed = href.trim();
  if (!trimmed || trimmed.startsWith("#")) return false;
  // Reject any URL scheme other than file: (e.g. https:, mailto:, paseo://, vscode://).
  if (/^[a-z][a-z0-9+.-]+:/i.test(trimmed) && !/^file:/i.test(trimmed)) {
    return false;
  }
  return parseLocalFileReference(trimmed) !== null;
}

/**
 * Matches unambiguous local filesystem paths so left-clicking them can still
 * open/reveal the file or folder when File Dock path decoration is off or in Better Paseo,
 * while keeping repo slugs (`owner/repo`), slash commands (`/compact`), and plain code as click-to-copy.
 */
function isDefiniteLocalPath(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || /[\r\n]/.test(trimmed)) return false;
  if (/\s--?[a-zA-Z]/.test(trimmed)) return false;
  if (/^(?:~\/|\.\.?\/)/.test(trimmed)) return true;
  if (/^(?:file:\/\/|[a-zA-Z]:[\\/])/.test(trimmed)) return true;
  if (
    /^\/(?:Users|Applications|Library|System|Volumes|opt|etc|var|tmp|private|usr|bin|sbin|home|root|mnt|media|srv)\/[^/\r\n]+/.test(
      trimmed,
    )
  ) {
    return true;
  }
  return false;
}

function findInlineCodeTarget(target: unknown): InlineCodeHit | null {
  const el = resolveElementFromTarget(target);
  if (!el) return null;

  // 1. Paseo native Markdown renderer (.enrm-text -> <code>, auto-recognized links -> <a data-paseo-markdown-recognized-link="true"><code>)
  let code = el.closest("code");
  if (!code) {
    const recognizedLink = el.closest('a[data-paseo-markdown-recognized-link="true"]');
    if (recognizedLink) {
      code = recognizedLink.querySelector("code");
    }
  }
  if (
    code &&
    code.closest(INLINE_COPY_NATIVE_CONTAINER_SELECTOR) &&
    !code.closest(INLINE_COPY_EXCLUDED_SELECTOR)
  ) {
    const anchor = code.closest("a[href]");
    const isRecognizedLink = anchor?.getAttribute("data-paseo-markdown-recognized-link") === "true";
    const href = anchor?.getAttribute("href") ?? "";
    const isLocalAnchor = Boolean(anchor && isLocalFileHref(href));
    if (anchor && !isRecognizedLink && !isLocalAnchor) {
      return null;
    }
    return {
      element: code,
      isRecognizedPath: Boolean(isRecognizedLink || isLocalAnchor),
    };
  }

  // 2. Better Paseo Markdown renderer (<span data-bcblock=""> -> <span data-pmono="">)
  const bcBlock = el.closest("[data-bcblock]");
  if (!bcBlock) return null;
  if (el.closest(INLINE_COPY_EXCLUDED_SELECTOR)) return null;

  const monoSpan = el.closest('span[data-pmono=""]');
  if (!monoSpan) return null;
  if (monoSpan.closest("[data-bcblock]") !== bcBlock) return null;
  if (monoSpan.closest(INLINE_COPY_EXCLUDED_SELECTOR)) return null;

  const ancestorLink = monoSpan.parentElement?.closest('[role="link"]') ?? null;
  if (ancestorLink && !ancestorLink.hasAttribute("aria-label")) {
    return null;
  }

  const isPathSpan =
    (monoSpan.getAttribute("role") === "link" && monoSpan.hasAttribute("aria-label")) ||
    Boolean(ancestorLink && ancestorLink.hasAttribute("aria-label"));

  return {
    element: monoSpan,
    isRecognizedPath: isPathSpan,
  };
}

export async function copyTextWithWebFallback(text: string): Promise<boolean> {
  if (Platform.OS !== "web" || typeof document === "undefined") return false;
  if (typeof navigator !== "undefined" && navigator?.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback.
    }
  }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    area.style.pointerEvents = "none";
    area.style.left = "-9999px";
    area.style.top = "-9999px";
    (document.body ?? document.documentElement).appendChild(area);
    area.select?.();
    const ok = Boolean(document.execCommand?.("copy"));
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

const TOAST_VARIANT_SVGS: Record<InlineCopyToastVariant, string> = {
  success: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/></svg>`,
  error: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>`,
  warning: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>`,
  info: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>`,
};

let copyFallbackToastTimer: ReturnType<typeof setTimeout> | null = null;
let copyToastRemoveTimer: ReturnType<typeof setTimeout> | null = null;
let copyToastRafId: number | null = null;
let copyToastRaf2Id: number | null = null;

function isToastDeckHidden(el: WebElement): boolean {
  if (el.isConnected === false) return true;
  if (el.getAttribute("hidden") !== null || el.getAttribute("aria-hidden") === "true") return true;
  const raw = el.getAttribute("style");
  if (
    raw &&
    (/(?:^|;)\s*display\s*:\s*none\b/i.test(raw) ||
      /(?:^|;)\s*visibility\s*:\s*hidden\b/i.test(raw) ||
      /(?:^|;)\s*opacity\s*:\s*0(?:\.0+)?\s*(?:;|$)/i.test(raw) ||
      /(?:^|;)\s*pointer-events\s*:\s*none\b/i.test(raw))
  ) {
    return true;
  }
  if (typeof window !== "undefined" && typeof window.getComputedStyle === "function") {
    try {
      const cs = window.getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden" || cs.opacity === "0") {
        return true;
      }
    } catch {
      // ignore
    }
  }
  return false;
}

function resolveDefaultCenterAnchor(vw: number, vh: number): InlineCopyToastAnchor | null {
  if (typeof document === "undefined" || !document) return null;
  const decks = Array.from(document.querySelectorAll('[data-testid^="workspace-deck-entry-"]'));
  for (let i = 0; i < decks.length; i += 1) {
    const deck = decks[i];
    if (isToastDeckHidden(deck)) continue;
    const rect = deck.getBoundingClientRect();
    if (rect.width < 240 || rect.height < 200) continue;
    if (vw > 0 && (rect.right <= 0 || rect.left >= vw)) continue;
    if (vh > 0 && (rect.bottom <= 0 || rect.top >= vh)) continue;

    let leftEdge = rect.left;
    let rightEdge = rect.right;
    const explorer = deck.querySelector('[data-testid="workspace-explorer-sidebar"]');
    if (explorer && !isToastDeckHidden(explorer)) {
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
    return {
      centerX: (leftEdge + rightEdge) / 2,
      centerY: (topEdge + bottomEdge) / 2,
      maxWidth: Math.min(440, Math.max(220, rightEdge - leftEdge - 48)),
    };
  }
  return null;
}

function clearCopyToastTimers(): void {
  if (copyToastRafId !== null && typeof cancelAnimationFrame === "function") {
    cancelAnimationFrame(copyToastRafId);
    copyToastRafId = null;
  }
  if (copyToastRaf2Id !== null && typeof cancelAnimationFrame === "function") {
    cancelAnimationFrame(copyToastRaf2Id);
    copyToastRaf2Id = null;
  }
  if (copyFallbackToastTimer !== null) {
    clearTimeout(copyFallbackToastTimer);
    copyFallbackToastTimer = null;
  }
  if (copyToastRemoveTimer !== null) {
    clearTimeout(copyToastRemoveTimer);
    copyToastRemoveTimer = null;
  }
}

export function showInlineCopyToast(
  message: string,
  options?: InlineCopyToastOptions,
): boolean {
  if (Platform.OS !== "web" || typeof document === "undefined" || !document.body) return false;
  const durationMs = options?.durationMs ?? 2000;
  const variant: InlineCopyToastVariant = options?.variant ?? "success";

  clearCopyToastTimers();

  // Dismiss any active centered toast from sibling Paseo plugins so they never stack.
  const others = document.querySelectorAll(`[${CENTER_TOAST_ATTR}="1"]`);
  for (let i = 0; i < others.length; i += 1) {
    const other = others[i];
    if (other && other.id !== COPY_TOAST_ID) {
      other.remove();
    }
  }

  let toastEl = document.getElementById(COPY_TOAST_ID);
  let newlyCreated = false;
  if (!toastEl) {
    toastEl = document.createElement("div");
    toastEl.id = COPY_TOAST_ID;
    setAttrIfDiff(toastEl, CENTER_TOAST_ATTR, "1");
    markOverlayIgnored(toastEl);
    const iconSpan = document.createElement("span");
    iconSpan.setAttribute("class", "pfd-toast-icon");
    iconSpan.setAttribute("aria-hidden", "true");
    const textSpan = document.createElement("span");
    textSpan.setAttribute("class", "pfd-toast-text");
    toastEl.appendChild(iconSpan);
    toastEl.appendChild(textSpan);
    document.body.appendChild(toastEl);
    newlyCreated = true;
  } else {
    setAttrIfDiff(toastEl, CENTER_TOAST_ATTR, "1");
    markOverlayIgnored(toastEl);
  }

  setAttrIfDiff(toastEl, "role", variant === "error" ? "alert" : "status");
  setAttrIfDiff(toastEl, "aria-live", variant === "error" ? "assertive" : "polite");

  let iconEl = toastEl.querySelector(".pfd-toast-icon");
  let textEl = toastEl.querySelector(".pfd-toast-text");
  if (!iconEl || !textEl) {
    toastEl.innerHTML = "";
    iconEl = document.createElement("span");
    iconEl.setAttribute("class", "pfd-toast-icon");
    iconEl.setAttribute("aria-hidden", "true");
    textEl = document.createElement("span");
    textEl.setAttribute("class", "pfd-toast-text");
    toastEl.appendChild(iconEl);
    toastEl.appendChild(textEl);
  }

  if (toastEl.getAttribute("data-pfd-variant") !== variant || !iconEl.innerHTML) {
    setAttrIfDiff(toastEl, "data-pfd-variant", variant);
    iconEl.innerHTML = TOAST_VARIANT_SVGS[variant];
  }
  textEl.textContent = message;

  const vw = typeof window !== "undefined" && window.innerWidth > 0 ? window.innerWidth : 0;
  const vh = typeof window !== "undefined" && window.innerHeight > 0 ? window.innerHeight : 0;
  const anchor = options?.anchor ?? resolveDefaultCenterAnchor(vw, vh) ?? undefined;
  if (vw > 0 && vh > 0) {
    const viewportMaxWidth = Math.min(440, Math.max(200, Math.floor(vw - 48)));
    const maxWidth =
      typeof anchor?.maxWidth === "number" && Number.isFinite(anchor.maxWidth)
        ? Math.min(viewportMaxWidth, Math.max(200, Math.floor(anchor.maxWidth)))
        : viewportMaxWidth;
    const halfMax = maxWidth / 2;
    const rawCenterX =
      typeof anchor?.centerX === "number" && Number.isFinite(anchor.centerX)
        ? anchor.centerX
        : vw / 2;
    const rawCenterY =
      typeof anchor?.centerY === "number" && Number.isFinite(anchor.centerY)
        ? anchor.centerY
        : vh / 2;
    const minX = Math.min(vw / 2, halfMax + 16);
    const maxX = Math.max(vw / 2, vw - halfMax - 16);
    const centerX = Math.max(minX, Math.min(rawCenterX, maxX));
    const minY = Math.min(vh / 2, 88);
    const maxY = Math.max(vh / 2, vh - 48);
    const centerY = Math.max(minY, Math.min(rawCenterY, maxY));

    toastEl.style.left = `${Math.round(centerX)}px`;
    toastEl.style.top = `${Math.round(centerY)}px`;
    toastEl.style.setProperty("max-width", `${Math.round(maxWidth)}px`);
  } else {
    toastEl.style.left = "50%";
    toastEl.style.top = "50%";
    toastEl.style.removeProperty("max-width");
  }

  const reveal = () => {
    const current = document?.getElementById(COPY_TOAST_ID);
    if (current) setAttrIfDiff(current, "data-pfd-visible", "1");
  };

  if (
    (newlyCreated || toastEl.getAttribute("data-pfd-visible") !== "1") &&
    typeof requestAnimationFrame === "function"
  ) {
    copyToastRafId = requestAnimationFrame(() => {
      copyToastRafId = null;
      copyToastRaf2Id = requestAnimationFrame(() => {
        copyToastRaf2Id = null;
        reveal();
      });
    });
  } else {
    reveal();
  }

  copyFallbackToastTimer = setTimeout(() => {
    copyFallbackToastTimer = null;
    const current = document?.getElementById(COPY_TOAST_ID);
    if (!current) return;
    removeAttrIfPresent(current, "data-pfd-visible");
    copyToastRemoveTimer = setTimeout(() => {
      copyToastRemoveTimer = null;
      const stale = document?.getElementById(COPY_TOAST_ID);
      if (stale && stale.getAttribute("data-pfd-visible") !== "1") {
        stale.remove();
      }
    }, 200);
  }, durationMs);
  return true;
}

export function showInlineCopyFallbackToast(message: string, durationMs = 1600): void {
  showInlineCopyToast(message, { durationMs, variant: "info" });
}

export function installFileDockWebBridge(
  callbacks: FileDockWebCallbacks,
  initialConfig: FileDockWebConfig,
): FileDockWebBridge {
  if (Platform.OS !== "web" || typeof document === "undefined" || typeof window === "undefined") {
    return {
      updateConfig: () => undefined,
      syncExplorer: () => undefined,
      syncVisible: () => undefined,
      closeImageLightbox: () => undefined,
      dispose: () => undefined,
    };
  }

  // Hot-reload singleton guard: clean up any prior bridge instance before installing a new one
  const globalHost = globalThis as unknown as Record<PropertyKey, unknown>;
  const prevBridge = globalHost[WEB_BRIDGE_SINGLETON_KEY] as FileDockWebBridge | undefined;
  if (prevBridge && typeof prevBridge.dispose === "function") {
    try {
      prevBridge.dispose();
    } catch {
      // Ignore prior bridge cleanup errors
    }
  }

  const doc = document;
  const win = window;
  let config = initialConfig;
  let disposed = false;
  let scanTimer: ReturnType<typeof setTimeout> | null = null;
  let initialScanRafId: number | null = null;
  let initialScanTimer: ReturnType<typeof setTimeout> | null = null;
  let selectionTimer: ReturnType<typeof setTimeout> | null = null;
  let scrollReshowTimer: ReturnType<typeof setTimeout> | null = null;
  let mouseMoveRafId: number | null = null;
  let pendingMouseMoveTarget: unknown = null;
  let lastIdleMouseTarget: unknown = null;
  let scrollRafId: number | null = null;
  let isPointerDown = false;
  let lastMouseUpPos: { x: number; y: number } | null = null;
  let activeDrag: WebFileTarget | null = null;
  let activeDragEl: WebElement | null = null;
  let activeDropComposer: WebElement | null = null;
  const copiedFlashTimers = new Map<WebElement, ReturnType<typeof setTimeout>>();

  // Incremental DOM scan state
  const pendingScanRoots = new Set<WebElement>();
  let pendingVisibleScan = false;
  let pendingForceRescan = false;
  let pendingExplorerSync = false;
  let streamingBurstActive = false;
  let currentConfigGen = 1;
  const deckConfigGen = new WeakMap<WebElement, number>();
  const dirtyHiddenDecks = new WeakSet<WebElement>();
  let lastPointerExplorerSyncAt = 0;
  let lastObservedHref: string | null = win.location?.href ?? null;

  // Selection translation popover state
  let translateReqSeq = 0;
  let activeTranslateCancel: (() => void) | null = null;

  // Lightweight file hover card state
  let hoveredChipEl: WebElement | null = null;
  let hoverCardEl: WebElement | null = null;
  let hoverCardShowTimer: ReturnType<typeof setTimeout> | null = null;
  let hoverCardHideTimer: ReturnType<typeof setTimeout> | null = null;
  let hoverCardReqSeq = 0;

  // Table hover toolbar & cell range selection state
  let hoveredTable: WebElement | null = null;
  let tableHideTimer: ReturnType<typeof setTimeout> | null = null;
  let selectedTable: WebElement | null = null;
  let selectedTableBounds: TableSelectionBounds | null = null;
  let cellDragAnchor: { table: WebElement; row: number; col: number } | null = null;
  let cellDragActive = false;
  let cachedDragGrid: TableCellInfo[][] | null = null;
  let cachedDragCellMap: Map<WebElement, { row: number; col: number }> | null = null;
  let lastDragHoverCoord: { row: number; col: number } | null = null;

  // Reusable table toolbar references (avoid destroy/recreate on drag & scroll)
  let tableToolbarEl: WebElement | null = null;
  let tableToolbarTable: WebElement | null = null;
  let tableToolbarMode: "full" | "selection" | null = null;
  let tableToolbarCountEl: WebElement | null = null;
  let tableToolbarStrings: DockStrings | null = null;

  // Image lightbox cleanup hook & source-session guard (aligned with Paseo v0.18.2 #11358)
  let lightboxCleanup: (() => void) | null = null;
  let lightboxSourceImg: WebElement | null = null;
  let lightboxOpenedHref: string | null = null;

  // Native HTML Popover API Escape shield so pressing Escape while a File Dock overlay
  // is open triggers Paseo v0.21.6's `hasOpenDomPopover()` guard instead of interrupting a running agent.
  const ESCAPE_SHIELD_ID = "pfd-escape-popover-shield";
  const escapeShieldOwners = new Set<string>();
  const syncEscapeShield = () => {
    if (!doc.body) return;
    const existing = doc.getElementById(ESCAPE_SHIELD_ID);
    if (escapeShieldOwners.size === 0) {
      if (existing) {
        try {
          existing.hidePopover?.();
        } catch {
          // Ignore popover hide errors.
        }
        existing.remove();
      }
      return;
    }
    let shield = existing;
    if (!shield) {
      shield = doc.createElement("div");
      shield.id = ESCAPE_SHIELD_ID;
      shield.setAttribute("popover", "manual");
      shield.setAttribute("aria-hidden", "true");
      markOverlayIgnored(shield);
      shield.style.setProperty("position", "fixed", "important");
      shield.style.setProperty("inset", "auto", "important");
      shield.style.setProperty("left", "0", "important");
      shield.style.setProperty("top", "0", "important");
      shield.style.setProperty("width", "0", "important");
      shield.style.setProperty("height", "0", "important");
      shield.style.setProperty("margin", "0", "important");
      shield.style.setProperty("padding", "0", "important");
      shield.style.setProperty("border", "0", "important");
      shield.style.setProperty("background", "transparent", "important");
      shield.style.setProperty("opacity", "0", "important");
      shield.style.setProperty("pointer-events", "none", "important");
      shield.style.setProperty("overflow", "hidden", "important");
      doc.body.appendChild(shield);
    }
    try {
      shield.showPopover?.();
    } catch {
      // Already open or unsupported browser.
    }
  };
  const setEscapeShield = (owner: string, active: boolean) => {
    if (active) {
      escapeShieldOwners.add(owner);
    } else {
      escapeShieldOwners.delete(owner);
    }
    syncEscapeShield();
  };

  const closeFileHoverCard = () => {
    hoverCardReqSeq += 1;
    hoveredChipEl = null;
    if (hoverCardShowTimer !== null) {
      clearTimeout(hoverCardShowTimer);
      hoverCardShowTimer = null;
    }
    if (hoverCardHideTimer !== null) {
      clearTimeout(hoverCardHideTimer);
      hoverCardHideTimer = null;
    }
    hoverCardEl?.remove();
    hoverCardEl = null;
    doc.getElementById(FILE_HOVER_CARD_ID)?.remove();
    setEscapeShield("hover-card", false);
  };

  const openFileHoverCard = (target: WebFileTarget, chipEl: WebElement) => {
    if (disposed || !config.fileHoverCardEnabled || !doc.body || !chipEl.isConnected) return;
    if (doc.getElementById(CONTEXT_MENU_ID)) return;
    const reqId = ++hoverCardReqSeq;
    doc.getElementById(FILE_HOVER_CARD_ID)?.remove();

    const s = config.strings;
    const hint = collectDomContextHint(doc, win, chipEl);
    const editorId = config.preferredEditor;
    const editorLabel =
      editorId === "system" ? s.settingsEditorSystem : EDITOR_APP_LABELS[editorId];

    const card = doc.createElement("div");
    card.id = FILE_HOVER_CARD_ID;
    markOverlayIgnored(card);

    const head = doc.createElement("div");
    head.setAttribute("class", "pfd-hc-head");
    const nameEl = doc.createElement("span");
    nameEl.setAttribute("class", "pfd-hc-name");
    nameEl.textContent = target.label;

    const actions = doc.createElement("div");
    actions.setAttribute("class", "pfd-hc-actions");
    const addIconBtn = (tip: string, iconSvg: string, onPress: () => void) => {
      const btn = doc.createElement("button");
      btn.setAttribute("type", "button");
      btn.setAttribute("class", "pfd-hc-btn");
      btn.setAttribute("title", tip);
      btn.setAttribute("aria-label", tip);
      btn.innerHTML = iconSvg;
      btn.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        closeFileHoverCard();
        onPress();
      });
      actions.appendChild(btn);
    };

    addIconBtn(s.hoverCardCopyPath, MENU_SVGS.copy, () => {
      callbacks.onCopyPath(target, "full", hint);
    });
    addIconBtn(s.hoverCardReveal, MENU_SVGS.finder, () => {
      callbacks.onReveal(target, hint);
    });
    addIconBtn(s.hoverCardOpenWith(editorLabel), getEditorOutlineSvg(editorId), () => {
      callbacks.onOpenExternal(target, hint);
    });
    addIconBtn(s.hoverCardBeside, MENU_SVGS.beside, () => {
      callbacks.onOpenBesideEditor(target, hint);
    });
    addIconBtn(s.hoverCardPreview, MENU_SVGS.preview, () => {
      callbacks.onPreview(target, hint);
    });

    head.appendChild(nameEl);
    head.appendChild(actions);

    const meta = doc.createElement("div");
    meta.setAttribute("class", "pfd-hc-meta");
    const pathEl = doc.createElement("span");
    pathEl.setAttribute("class", "pfd-hc-path");
    pathEl.textContent = target.rawPath;
    const sizeEl = doc.createElement("span");
    sizeEl.setAttribute("class", "pfd-hc-size");
    sizeEl.textContent = "";
    meta.appendChild(pathEl);
    meta.appendChild(sizeEl);

    card.appendChild(head);
    card.appendChild(meta);
    card.style.visibility = "hidden";
    card.style.left = "0px";
    card.style.top = "0px";
    doc.body.appendChild(card);
    setEscapeShield("hover-card", true);
    hoverCardEl = card;

    const placeCard = () => {
      if (!card.isConnected || !chipEl.isConnected) return;
      const chipRect = chipEl.getBoundingClientRect();
      const cardRect = card.getBoundingClientRect();
      const x = Math.max(10, Math.min(chipRect.left, win.innerWidth - cardRect.width - 10));
      const belowY = chipRect.bottom + 6;
      const y =
        belowY + cardRect.height <= win.innerHeight - 10
          ? belowY
          : Math.max(10, chipRect.top - cardRect.height - 6);
      card.style.left = `${Math.round(x)}px`;
      card.style.top = `${Math.round(y)}px`;
      card.style.visibility = "visible";
    };
    placeCard();

    void callbacks.onResolvePathQuick(target, hint).then((resolved) => {
      if (disposed || reqId !== hoverCardReqSeq || !card.isConnected || !resolved) return;
      if (resolved.ambiguous) {
        sizeEl.textContent = s.hoverCardAmbiguous;
      } else if (!resolved.exists) {
        sizeEl.textContent = s.hoverCardMissing;
      } else {
        pathEl.textContent = resolved.displayPath;
        sizeEl.textContent = resolved.isDirectory ? "dir" : formatHoverBytes(resolved.size);
      }
      placeCard();
    });
  };

  const closeTranslatePopover = () => {
    translateReqSeq += 1;
    try {
      activeTranslateCancel?.();
    } catch {
      // Ignore cancel errors.
    }
    activeTranslateCancel = null;
    doc.getElementById(TRANSLATE_POPOVER_ID)?.remove();
    setEscapeShield("translate", false);
  };

  const openTranslatePopover = (
    sourceText: string,
    anchorRect: WebRect,
    anchorEl: WebElement,
    fromPreviewPanel: boolean,
    requestedLang: "auto" | "zh-CN" | "en" = "auto",
  ) => {
    closeTranslatePopover();
    if (!doc.body) return;
    const reqId = ++translateReqSeq;
    const s = config.strings;

    const pop = doc.createElement("div");
    pop.id = TRANSLATE_POPOVER_ID;
    markOverlayIgnored(pop);

    const head = doc.createElement("div");
    head.setAttribute("class", "pfd-tr-head");
    const badge = doc.createElement("span");
    badge.setAttribute("class", "pfd-tr-badge");
    badge.textContent = s.selectionTranslateAction;
    const actions = doc.createElement("div");
    actions.setAttribute("class", "pfd-tr-actions");

    const closeBtn = doc.createElement("button");
    closeBtn.setAttribute("type", "button");
    closeBtn.setAttribute("class", "pfd-tr-btn");
    closeBtn.textContent = "×";
    closeBtn.addEventListener("click", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      closeTranslatePopover();
    });
    actions.appendChild(closeBtn);
    head.appendChild(badge);
    head.appendChild(actions);

    const body = doc.createElement("div");
    body.setAttribute("class", "pfd-tr-body pfd-tr-muted");
    body.textContent = s.translateLoading;

    pop.appendChild(head);
    pop.appendChild(body);
    pop.style.visibility = "hidden";
    pop.style.left = "0px";
    pop.style.top = "0px";
    doc.body.appendChild(pop);
    setEscapeShield("translate", true);

    const placePopover = () => {
      const r = pop.getBoundingClientRect();
      const baseX =
        anchorRect.width > 0
          ? anchorRect.left + anchorRect.width / 2 - r.width / 2
          : (lastMouseUpPos?.x ?? win.innerWidth / 2) - r.width / 2;
      const baseY =
        anchorRect.height > 0
          ? anchorRect.bottom + 10
          : (lastMouseUpPos?.y ?? win.innerHeight / 2) + 12;
      const clampedX = Math.max(12, Math.min(baseX, win.innerWidth - r.width - 12));
      const preferY =
        baseY + r.height <= win.innerHeight - 12
          ? baseY
          : Math.max(12, anchorRect.top - r.height - 10);
      pop.style.left = `${Math.round(clampedX)}px`;
      pop.style.top = `${Math.round(Math.max(12, Math.min(preferY, win.innerHeight - r.height - 12)))}px`;
      pop.style.visibility = "visible";
    };
    placePopover();

    const formatSrcLabel = (src: string) => {
      const lower = src.toLowerCase();
      if (lower === "ja") return "JA";
      if (lower === "ko") return "KO";
      if (lower.startsWith("zh")) return "中文";
      return "EN";
    };

    const streamCall = callbacks.onTranslateSelectionStream
      ? callbacks.onTranslateSelectionStream(sourceText, requestedLang, (partial) => {
          if (disposed || reqId !== translateReqSeq || pop.isConnected === false) return;
          const targetIsZh = partial.targetLang.toLowerCase().startsWith("zh");
          badge.textContent = `${formatSrcLabel(partial.sourceLang)} → ${targetIsZh ? "中文" : "EN"}`;
          body.setAttribute("class", "pfd-tr-body");
          body.textContent = partial.translated;
          placePopover();
        })
      : {
          promise: callbacks.onTranslateSelection(sourceText, requestedLang),
          cancel: () => undefined,
        };
    activeTranslateCancel = streamCall.cancel;

    void streamCall.promise.then((res) => {
      if (activeTranslateCancel === streamCall.cancel) {
        activeTranslateCancel = null;
      }
      if (disposed || reqId !== translateReqSeq || pop.isConnected === false) return;
      if (!res.ok || !res.translated) {
        body.setAttribute("class", "pfd-tr-body pfd-tr-muted");
        body.textContent = res.error || s.translateFailed;
        placePopover();
        return;
      }

      const targetIsZh = res.targetLang.toLowerCase().startsWith("zh");
      badge.textContent = `${formatSrcLabel(res.sourceLang)} → ${targetIsZh ? "中文" : "EN"}${res.truncated ? " · …" : ""}`;
      body.setAttribute("class", "pfd-tr-body");
      body.textContent = res.translated;

      actions.innerHTML = "";
      const addAction = (label: string, onPress: (btn: WebElement) => void) => {
        const b = doc.createElement("button");
        b.setAttribute("type", "button");
        b.setAttribute("class", "pfd-tr-btn");
        b.textContent = label;
        b.addEventListener("click", (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          onPress(b);
        });
        actions.appendChild(b);
      };

      addAction(s.translateSwapAction, () => {
        openTranslatePopover(
          sourceText,
          anchorRect,
          anchorEl,
          fromPreviewPanel,
          targetIsZh ? "en" : "zh-CN",
        );
      });
      const copyBtnLabel = s.translateCopyAction;
      addAction(copyBtnLabel, (btn) => {
        void copyTextWithWebFallback(res.translated).then((ok) => {
          if (ok) {
            btn.setAttribute("data-pfd-btn-copied", "1");
            btn.textContent = `✓ ${copyBtnLabel}`;
            const prevTimer = copiedFlashTimers.get(btn);
            if (prevTimer) clearTimeout(prevTimer);
            const t = setTimeout(() => {
              btn.removeAttribute("data-pfd-btn-copied");
              btn.textContent = copyBtnLabel;
              copiedFlashTimers.delete(btn);
            }, 1100);
            copiedFlashTimers.set(btn, t);
            callbacks.onNotify(s.toastTranslatedCopied, "success");
          }
        });
      });
      addAction(s.translateQuoteAction, () => {
        const composerEl = focusComposerForElement(anchorEl);
        const hint = collectDomContextHint(doc, win, composerEl ?? anchorEl);
        closeTranslatePopover();
        callbacks.onQuoteSelection(res.translated, fromPreviewPanel, hint);
      });
      addAction("×", () => closeTranslatePopover());
      placePopover();
    });
  };

  const clearTableDragCache = () => {
    cellDragAnchor = null;
    cellDragActive = false;
    cachedDragGrid = null;
    cachedDragCellMap = null;
    lastDragHoverCoord = null;
  };

  let tableResizeObserver: WebResizeObserver | null = null;
  let observedResizeTable: WebElement | null = null;

  const stopTableResizeObserver = () => {
    tableResizeObserver?.disconnect();
    tableResizeObserver = null;
    observedResizeTable = null;
  };

  const watchTableResize = (table: WebElement) => {
    if (typeof ResizeObserver !== "function" || observedResizeTable === table) return;
    stopTableResizeObserver();
    observedResizeTable = table;
    tableResizeObserver = new ResizeObserver(() => {
      if (disposed || !tableToolbarEl || tableToolbarTable !== table || table.isConnected === false) {
        return;
      }
      const nextRect = table.getBoundingClientRect();
      if (nextRect.width >= 40 && nextRect.height >= 24) {
        positionTableToolbar(tableToolbarEl, table, nextRect);
      }
    });
    tableResizeObserver.observe(table);
  };

  const closeTableToolbar = () => {
    if (tableHideTimer !== null) {
      clearTimeout(tableHideTimer);
      tableHideTimer = null;
    }
    stopTableResizeObserver();
    hoveredTable = null;
    tableToolbarEl?.remove();
    doc.getElementById(TABLE_TOOLBAR_ID)?.remove();
    tableToolbarEl = null;
    tableToolbarTable = null;
    tableToolbarMode = null;
    tableToolbarCountEl = null;
    tableToolbarStrings = null;
  };

  const clearCellSelection = (hideBar = false) => {
    if (selectedTable) {
      const cells = Array.from(selectedTable.querySelectorAll('[data-pfd-cell-sel="1"]'));
      for (const cell of cells) {
        removeAttrIfPresent(cell, "data-pfd-cell-sel");
      }
    }
    selectedTable = null;
    selectedTableBounds = null;
    clearTableDragCache();
    if (hideBar) {
      closeTableToolbar();
    } else if (hoveredTable && hoveredTable.isConnected !== false) {
      showTableToolbar(hoveredTable);
    } else {
      closeTableToolbar();
    }
  };

  const applyCellSelectionHighlights = (
    table: WebElement,
    bounds: TableSelectionBounds,
    preParsedGrid?: TableCellInfo[][],
  ) => {
    const grid = preParsedGrid ?? parseTableGrid(table, win);
    const r0 = Math.min(bounds.r0, bounds.r1);
    const r1 = Math.max(bounds.r0, bounds.r1);
    const c0 = Math.min(bounds.c0, bounds.c1);
    const c1 = Math.max(bounds.c0, bounds.c1);

    const nextSelected = new Set<WebElement>();
    for (let r = r0; r <= r1; r += 1) {
      const row = grid[r];
      if (!row) continue;
      for (let c = c0; c <= c1; c += 1) {
        const cellEl = row[c]?.el;
        if (cellEl) nextSelected.add(cellEl);
      }
    }

    const prevCells = Array.from(table.querySelectorAll('[data-pfd-cell-sel="1"]'));
    for (const prev of prevCells) {
      if (!nextSelected.has(prev)) {
        removeAttrIfPresent(prev, "data-pfd-cell-sel");
      }
    }
    for (const cellEl of nextSelected) {
      setAttrIfDiff(cellEl, "data-pfd-cell-sel", "1");
    }

    selectedTable = table;
    selectedTableBounds = { r0, r1, c0, c1 };
  };

  const buildCellCoordMap = (
    grid: TableCellInfo[][],
  ): Map<WebElement, { row: number; col: number }> => {
    const map = new Map<WebElement, { row: number; col: number }>();
    for (let r = 0; r < grid.length; r += 1) {
      for (let c = 0; c < grid[r].length; c += 1) {
        const el = grid[r][c].el;
        if (!map.has(el)) {
          map.set(el, { row: r, col: c });
        }
      }
    }
    return map;
  };

  const findCellCoords = (
    table: WebElement,
    cell: WebElement,
    preParsedGrid?: TableCellInfo[][],
  ): { row: number; col: number } | null => {
    const grid = preParsedGrid ?? parseTableGrid(table, win);
    for (let r = 0; r < grid.length; r += 1) {
      for (let c = 0; c < grid[r].length; c += 1) {
        if (grid[r][c].el === cell) return { row: r, col: c };
      }
    }
    return null;
  };

  const findTableClipRect = (table: WebElement): WebRect => {
    let left = 0;
    let top = 0;
    let right = win.innerWidth;
    let bottom = win.innerHeight;
    let cur: WebElement | null = table.parentElement;
    for (let depth = 0; cur && cur !== doc.body && cur !== doc.documentElement && depth < 24; depth += 1) {
      const cs = win.getComputedStyle?.(cur);
      const ovX = (cs?.overflowX ?? cs?.overflow ?? "").toLowerCase();
      const ovY = (cs?.overflowY ?? cs?.overflow ?? "").toLowerCase();
      const clipsX = ovX === "hidden" || ovX === "auto" || ovX === "scroll" || ovX === "clip";
      const clipsY = ovY === "hidden" || ovY === "auto" || ovY === "scroll" || ovY === "clip";
      const isScrollHost =
        cur.matches('[data-testid="agent-chat-scroll"]') ||
        cur.matches(".enrm-text") ||
        cur.matches("[data-bcblock]");
      if (clipsX || clipsY || isScrollHost) {
        const cr = cur.getBoundingClientRect();
        if (cr.width > 0 && cr.height > 0) {
          if (clipsX || isScrollHost) {
            left = Math.max(left, cr.left);
            right = Math.min(right, cr.right);
          }
          if (clipsY || isScrollHost) {
            top = Math.max(top, cr.top);
            bottom = Math.min(bottom, cr.bottom);
          }
        }
      }
      cur = cur.parentElement;
    }
    return {
      left,
      top,
      right,
      bottom,
      width: Math.max(0, right - left),
      height: Math.max(0, bottom - top),
    };
  };

  const positionTableToolbar = (bar: WebElement, table: WebElement, rect: WebRect) => {
    const barRect = bar.getBoundingClientRect();
    const clipRect = findTableClipRect(table);
    const anchorLeft = Math.max(rect.left, clipRect.left);
    const anchorRight = Math.min(rect.right, clipRect.right);
    if (anchorRight <= anchorLeft + 16) {
      bar.style.visibility = "hidden";
      bar.style.pointerEvents = "none";
      return;
    }
    const minLeft = Math.max(10, clipRect.left + 4);
    const maxRight = Math.min(win.innerWidth - 10, clipRect.right - 4);
    const maxLeft = Math.max(10, maxRight - barRect.width);
    const preferredLeft = anchorRight - barRect.width;
    const leftX =
      minLeft <= maxLeft
        ? Math.max(minLeft, Math.min(preferredLeft, maxLeft))
        : Math.max(10, Math.min(preferredLeft, win.innerWidth - barRect.width - 10));
    const minTop = Math.max(14, clipRect.top + 6);
    const maxTop = Math.max(minTop, Math.min(win.innerHeight - barRect.height - 14, clipRect.bottom - barRect.height - 6));
    const anchorTop = Math.max(
      minTop,
      Math.min(rect.top - barRect.height - 6, maxTop),
    );
    const topY =
      rect.top < minTop + barRect.height + 6
        ? Math.max(minTop, Math.min(Math.min(rect.bottom, clipRect.bottom) - barRect.height - 6, minTop + 38))
        : anchorTop;
    const nextLeft = `${Math.round(leftX)}px`;
    const nextTop = `${Math.round(topY)}px`;
    if (bar.style.left !== nextLeft) bar.style.left = nextLeft;
    if (bar.style.top !== nextTop) bar.style.top = nextTop;
    if (bar.style.pointerEvents !== "") bar.style.pointerEvents = "";
    if (bar.style.visibility !== "visible") bar.style.visibility = "visible";
  };

  const showTableToolbar = (table: WebElement) => {
    if (disposed || !config.tableEnhancementsEnabled || !doc.body) return;
    if (table.isConnected === false) {
      closeTableToolbar();
      return;
    }
    if (tableHideTimer !== null) {
      clearTimeout(tableHideTimer);
      tableHideTimer = null;
    }

    const rect = table.getBoundingClientRect();
    if (rect.width < 40 || rect.height < 24 || rect.bottom < 0 || rect.top > win.innerHeight) {
      if (tableToolbarEl && tableToolbarEl.isConnected !== false) {
        if (selectedTable === table && selectedTableBounds) {
          tableToolbarEl.style.visibility = "hidden";
          tableToolbarEl.style.pointerEvents = "none";
          return;
        }
      }
      closeTableToolbar();
      return;
    }

    const activeBounds = selectedTable === table ? selectedTableBounds : null;
    const desiredMode: "full" | "selection" = activeBounds ? "selection" : "full";
    const s = config.strings;

    // Fast path: reuse existing #pfd-table-toolbar when table, mode, and locale match
    if (
      tableToolbarEl &&
      tableToolbarEl.isConnected !== false &&
      tableToolbarTable === table &&
      tableToolbarMode === desiredMode &&
      tableToolbarStrings === s
    ) {
      if (activeBounds && tableToolbarCountEl) {
        const count =
          (activeBounds.r1 - activeBounds.r0 + 1) * (activeBounds.c1 - activeBounds.c0 + 1);
        const nextCountText = s.tableSelectedCount(count);
        if (tableToolbarCountEl.textContent !== nextCountText) {
          tableToolbarCountEl.textContent = nextCountText;
        }
      }
      positionTableToolbar(tableToolbarEl, table, rect);
      watchTableResize(table);
      return;
    }

    tableToolbarEl?.remove();
    doc.getElementById(TABLE_TOOLBAR_ID)?.remove();
    tableToolbarEl = null;
    tableToolbarCountEl = null;

    const bar = doc.createElement("div");
    bar.id = TABLE_TOOLBAR_ID;
    markOverlayIgnored(bar);

    bar.addEventListener("mousedown", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
    });
    bar.addEventListener("mouseenter", () => {
      if (tableHideTimer !== null) {
        clearTimeout(tableHideTimer);
        tableHideTimer = null;
      }
    });
    bar.addEventListener("mouseleave", () => {
      if (!selectedTableBounds) {
        if (tableHideTimer !== null) clearTimeout(tableHideTimer);
        tableHideTimer = setTimeout(() => {
          tableHideTimer = null;
          if (!selectedTableBounds) closeTableToolbar();
        }, 180);
      }
    });

    const addSep = () => {
      const sep = doc.createElement("div");
      sep.setAttribute("class", "pfd-tbl-sep");
      bar.appendChild(sep);
    };

    const addBtn = (label: string, iconSvg: string, onPress: () => void) => {
      const btn = doc.createElement("button");
      btn.setAttribute("type", "button");
      btn.setAttribute("class", "pfd-tbl-btn");
      btn.innerHTML = `${iconSvg}<span>${escapeHtml(label)}</span>`;
      btn.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        ev.stopImmediatePropagation?.();
        onPress();
      });
      bar.appendChild(btn);
    };

    let countEl: WebElement | null = null;
    if (activeBounds) {
      const count =
        (activeBounds.r1 - activeBounds.r0 + 1) * (activeBounds.c1 - activeBounds.c0 + 1);
      countEl = doc.createElement("span");
      countEl.setAttribute("class", "pfd-tbl-count");
      countEl.textContent = s.tableSelectedCount(count);
      bar.appendChild(countEl);
      addSep();
      addBtn(s.tableCopySelection, MENU_SVGS.copy, () => {
        const liveBounds = selectedTable === table ? selectedTableBounds : null;
        if (!liveBounds) return;
        const md = serializeGridToMarkdown(parseTableGrid(table, win), liveBounds);
        if (!md) return;
        void copyTextWithWebFallback(md).then((ok) => {
          if (ok) callbacks.onNotify(s.toastTableMarkdownCopied, "success");
        });
      });
      addSep();
      addBtn(s.tableQuoteSelection, QUOTE_SVG, () => {
        const liveBounds = selectedTable === table ? selectedTableBounds : null;
        if (!liveBounds) return;
        const md = serializeGridToMarkdown(parseTableGrid(table, win), liveBounds);
        if (!md) return;
        const composerEl = focusComposerForElement(table);
        const hint = collectDomContextHint(doc, win, composerEl ?? table);
        clearCellSelection(true);
        callbacks.onQuoteSelection(md, false, hint);
      });
      addSep();
      addBtn(s.tableCopyImage, MENU_SVGS.image, () => {
        const liveBounds = selectedTable === table ? selectedTableBounds : null;
        if (!liveBounds) return;
        void renderTableGridToPngBlob(doc, win, parseTableGrid(table, win), liveBounds, table).then(
          async (blob) => {
            const status = await writePngBlobToClipboardOrDownload(
              doc,
              blob,
              "paseo-table-selection.png",
            );
            if (status === "copied") callbacks.onNotify(s.toastTableImageCopied, "success");
            else if (status === "downloaded")
              callbacks.onNotify(s.toastTableImageDownloaded, "success");
            else callbacks.onNotify(s.toastTableImageFailed, "error");
          },
        );
      });
      addSep();
      addBtn(s.tableClearSelection, "", () => clearCellSelection(false));
    } else {
      addBtn(s.tableCopyMarkdown, MENU_SVGS.table, () => {
        const md = serializeGridToMarkdown(parseTableGrid(table, win));
        if (!md) return;
        void copyTextWithWebFallback(md).then((ok) => {
          if (ok) callbacks.onNotify(s.toastTableMarkdownCopied, "success");
        });
      });
      addSep();
      addBtn(s.tableCopyImage, MENU_SVGS.image, () => {
        void renderTableGridToPngBlob(doc, win, parseTableGrid(table, win), null, table).then(async (blob) => {
          const status = await writePngBlobToClipboardOrDownload(doc, blob, "paseo-table.png");
          if (status === "copied") callbacks.onNotify(s.toastTableImageCopied, "success");
          else if (status === "downloaded")
            callbacks.onNotify(s.toastTableImageDownloaded, "success");
          else callbacks.onNotify(s.toastTableImageFailed, "error");
        });
      });
    }

    bar.style.visibility = "hidden";
    bar.style.left = "0px";
    bar.style.top = "0px";
    doc.body.appendChild(bar);
    tableToolbarEl = bar;
    tableToolbarTable = table;
    tableToolbarMode = desiredMode;
    tableToolbarCountEl = countEl;
    tableToolbarStrings = s;
    positionTableToolbar(bar, table, rect);
    watchTableResize(table);
  };

  const closeImageLightbox = () => {
    lightboxCleanup?.();
    lightboxCleanup = null;
    lightboxSourceImg = null;
    lightboxOpenedHref = null;
    doc.getElementById(IMAGE_LIGHTBOX_ID)?.remove();
    setEscapeShield("lightbox", false);
  };

  const openImageLightbox = (imgEl: WebElement) => {
    const src = (imgEl.getAttribute("src") ?? imgEl.src ?? "").trim();
    if (!src || !doc.body) return;
    closeImageLightbox();
    closeFileHoverCard();
    closeSelectionToolbar();
    closeContextMenu();
    closeTranslatePopover();

    const s = config.strings;
    const localParsed = parseLocalFileReference(src);

    let scale = 1;
    let tx = 0;
    let ty = 0;
    let panning = false;
    let panStartX = 0;
    let panStartY = 0;
    let panBaseX = 0;
    let panBaseY = 0;

    const overlay = doc.createElement("div");
    overlay.id = IMAGE_LIGHTBOX_ID;
    markOverlayIgnored(overlay);

    const bar = doc.createElement("div");
    bar.setAttribute("class", "pfd-lb-bar");

    const zoomLabel = doc.createElement("span");
    zoomLabel.setAttribute("class", "pfd-lb-zoom");
    zoomLabel.textContent = "100%";

    const img = doc.createElement("img");
    img.setAttribute("class", "pfd-lb-img");
    img.src = src;
    img.alt = imgEl.getAttribute("alt") ?? "";

    const applyTransform = () => {
      img.style.setProperty("transform", `translate3d(${Math.round(tx)}px, ${Math.round(ty)}px, 0) scale(${scale.toFixed(3)})`);
      zoomLabel.textContent = `${Math.round(scale * 100)}%`;
    };

    const setScale = (next: number) => {
      scale = Math.max(0.25, Math.min(8, next));
      if (scale <= 1.01) {
        tx = 0;
        ty = 0;
      }
      applyTransform();
    };

    const addLbBtn = (label: string, onPress: () => void) => {
      const b = doc.createElement("button");
      b.setAttribute("type", "button");
      b.setAttribute("class", "pfd-lb-btn");
      b.textContent = label;
      b.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        onPress();
      });
      bar.appendChild(b);
    };

    const addLbSep = () => {
      const sep = doc.createElement("div");
      sep.setAttribute("class", "pfd-lb-sep");
      bar.appendChild(sep);
    };

    addLbBtn("−", () => setScale(scale / 1.25));
    bar.appendChild(zoomLabel);
    addLbBtn("+", () => setScale(scale * 1.25));
    addLbBtn(s.lightboxReset, () => {
      scale = 1;
      tx = 0;
      ty = 0;
      applyTransform();
    });
    addLbSep();
    addLbBtn(s.lightboxCopyImage, () => {
      const w = img.naturalWidth || img.width || 0;
      const h = img.naturalHeight || img.height || 0;
      if (w > 0 && h > 0) {
        let cv: WebElement | null = null;
        let releaseInCallback = false;
        try {
          cv = doc.createElement("canvas");
          cv.width = w;
          cv.height = h;
          const ctx = cv.getContext?.("2d");
          if (ctx && cv.toBlob) {
            ctx.drawImage(img, 0, 0);
            const canvasRef = cv;
            cv.toBlob((blob) => {
              canvasRef.width = 0;
              canvasRef.height = 0;
              void writePngBlobToClipboardOrDownload(doc, blob, "paseo-image.png").then((status) => {
                if (status === "copied") {
                  callbacks.onNotify(s.toastImageCopied, "success");
                } else if (status === "downloaded") {
                  callbacks.onNotify(s.toastImageDownloaded, "success");
                } else {
                  void copyTextWithWebFallback(src).then((ok) => {
                    if (ok) callbacks.onNotify(s.toastImageUrlCopied, "success");
                  });
                }
              });
            }, "image/png");
            releaseInCallback = true;
            return;
          }
        } catch {
          // Cross-origin image tainted canvas — fall back to copying URL.
        } finally {
          if (cv && !releaseInCallback) {
            cv.width = 0;
            cv.height = 0;
          }
        }
      }
      void copyTextWithWebFallback(src).then((ok) => {
        if (ok) callbacks.onNotify(s.toastImageUrlCopied, "success");
      });
    });

    if (localParsed) {
      addLbBtn(s.lightboxReveal, () => {
        const hint = collectDomContextHint(doc, win, imgEl);
        closeImageLightbox();
        callbacks.onReveal(
          {
            rawPath: localParsed.rawPath,
            label: localParsed.rawPath.split(/[\\/]/).pop() || localParsed.rawPath,
            kind: "image",
          },
          hint,
        );
      });
    }
    addLbSep();
    addLbBtn("×", () => closeImageLightbox());

    const onWheel = (ev: WebEvent) => {
      ev.preventDefault();
      ev.stopPropagation();
      const dy = ev.deltaY ?? 0;
      const factor = dy < 0 ? 1.14 : 1 / 1.14;
      setScale(scale * factor);
    };

    const onImgDown = (ev: WebEvent) => {
      if (ev.button !== undefined && ev.button !== 0) return;
      ev.preventDefault();
      ev.stopPropagation();
      panning = true;
      panStartX = ev.clientX ?? 0;
      panStartY = ev.clientY ?? 0;
      panBaseX = tx;
      panBaseY = ty;
      img.setAttribute("data-pfd-panning", "1");
    };

    const onPanMove = (ev: WebEvent) => {
      if (!panning) return;
      tx = panBaseX + ((ev.clientX ?? 0) - panStartX);
      ty = panBaseY + ((ev.clientY ?? 0) - panStartY);
      applyTransform();
    };

    const onPanUp = () => {
      if (!panning) return;
      panning = false;
      img.removeAttribute("data-pfd-panning");
    };

    img.addEventListener("mousedown", onImgDown);
    img.addEventListener("dblclick", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      if (scale > 1.1) {
        scale = 1;
        tx = 0;
        ty = 0;
        applyTransform();
      } else {
        setScale(2);
      }
    });
    overlay.addEventListener("wheel", onWheel);
    overlay.addEventListener("click", (ev) => {
      if (ev.target === overlay) {
        closeImageLightbox();
      }
    });

    win.addEventListener("mousemove", onPanMove, true);
    win.addEventListener("mouseup", onPanUp, true);

    overlay.appendChild(bar);
    overlay.appendChild(img);
    doc.body.appendChild(overlay);
    setEscapeShield("lightbox", true);
    applyTransform();

    lightboxSourceImg = imgEl;
    lightboxOpenedHref = win.location?.href ?? null;
    lightboxCleanup = () => {
      win.removeEventListener("mousemove", onPanMove, true);
      win.removeEventListener("mouseup", onPanUp, true);
    };
  };

  const QUOTE_SVG = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21c3 0 7-1 7-8V5c0-1.25-.756-2.017-2-2H4c-1.25 0-2 .75-2 1.972V11c0 1.25.75 2 2 2 1 0 1 0 1 1v1c0 1-1 2-2 2s-1 .008-1 1.031V20c0 1 0 1 1 1z"/><path d="M15 21c3 0 7-1 7-8V5c0-1.25-.757-2.017-2-2h-4c-1.25 0-2 .75-2 1.972V11c0 1.25.75 2 2 2h.75c0 2.25.25 4-2.75 4v3c0 1 0 1 1 1z"/></svg>`;

  const closeSelectionToolbar = (keepScrollReshow = false) => {
    if (selectionTimer !== null) {
      clearTimeout(selectionTimer);
      selectionTimer = null;
    }
    if (!keepScrollReshow && scrollReshowTimer !== null) {
      clearTimeout(scrollReshowTimer);
      scrollReshowTimer = null;
    }
    doc.getElementById(SELECTION_TOOLBAR_ID)?.remove();
    setEscapeShield("selection", false);
  };

  const findVisibleComposerForElement = (sourceEl: WebElement | null): WebElement | null => {
    const directComposer = sourceEl?.closest(COMPOSER_SELECTOR) ?? null;
    if (directComposer && isElementVisible(directComposer, win)) {
      return directComposer;
    }
    const sourceDeck = sourceEl?.closest(DECK_SELECTOR) ?? null;
    const visibleDeck =
      (sourceDeck && isElementVisible(sourceDeck, win) ? sourceDeck : null) ??
      Array.from(doc.querySelectorAll(DECK_SELECTOR)).find((d) => isElementVisible(d, win)) ??
      null;
    if (visibleDeck) {
      const deckComposers = Array.from(visibleDeck.querySelectorAll(COMPOSER_SELECTOR));
      const visibleInDeck = deckComposers.find((c) => isElementVisible(c, win));
      if (visibleInDeck) return visibleInDeck;
    }
    if (!doc.body) return null;
    const allComposers = Array.from(doc.body.querySelectorAll(COMPOSER_SELECTOR));
    return allComposers.find((c) => isElementVisible(c, win)) ?? null;
  };

  const focusComposerForElement = (sourceEl: WebElement | null): WebElement | null => {
    const visible = findVisibleComposerForElement(sourceEl);
    visible?.querySelector("textarea")?.focus?.();
    return visible;
  };

  interface ActiveSelectionContext {
    readonly selectedText: string;
    readonly anchorEl: WebElement;
    readonly fromPreviewPanel: boolean;
    readonly rect: WebRect;
  }

  const readValidSelectionContext = (): ActiveSelectionContext | null => {
    const sel = win.getSelection?.();
    if (!sel || sel.isCollapsed || !sel.rangeCount || sel.rangeCount <= 0) {
      return null;
    }

    const rawSelectedText = sel.toString();
    if (rawSelectedText.trim().length < 2) {
      return null;
    }

    const range = sel.getRangeAt?.(0);
    if (!range) return null;

    const selectedText = extractCleanSelectedText(sel, range, doc);
    if (selectedText.trim().length < 2) {
      return null;
    }

    const rawAnchor = resolveElementFromTarget(sel.anchorNode);
    const rawFocus = resolveElementFromTarget(sel.focusNode);
    const rawCommon = resolveElementFromTarget(range.commonAncestorContainer);

    // Reject if the selection itself started inside an input/settings/sidebar/menu
    if (rawAnchor?.closest(SELECTION_EXCLUDED_SELECTOR)) {
      return null;
    }

    // Pick the best element belonging to chat/preview (tolerates long drag overshoot onto margins/scrollbars/buttons)
    const candidates = [rawAnchor, rawFocus, rawCommon].filter(
      (el): el is WebElement => el !== null && !el.closest(SELECTION_EXCLUDED_SELECTOR),
    );
    const anchorEl =
      candidates.find((el) => Boolean(el.closest(SELECTION_ALLOWED_SELECTOR))) ??
      candidates.find((el) => Boolean(el.closest(DECK_SELECTOR))) ??
      null;

    if (!anchorEl) return null;

    // Avoid popping up for tiny accidental selections purely inside a single UI button
    if (
      rawAnchor === rawFocus &&
      anchorEl.closest("button") &&
      !anchorEl.closest(PREVIEW_BODY_SELECTOR) &&
      !anchorEl.closest(CHAT_MARKDOWN_CONTAINER_SELECTOR)
    ) {
      return null;
    }

    const rect = range.getBoundingClientRect();
    const fromPreviewPanel = Boolean(anchorEl.closest(PREVIEW_BODY_SELECTOR));
    return { selectedText, anchorEl, fromPreviewPanel, rect };
  };

  const triggerQuoteFromSelection = (ctx: ActiveSelectionContext) => {
    const composerEl = focusComposerForElement(ctx.anchorEl);
    const hint = collectDomContextHint(doc, win, composerEl ?? ctx.anchorEl);
    closeSelectionToolbar();
    win.getSelection?.()?.removeAllRanges?.();
    callbacks.onQuoteSelection(ctx.selectedText, ctx.fromPreviewPanel, hint);
  };

  const showSelectionToolbar = (ctx: ActiveSelectionContext) => {
    closeSelectionToolbar();
    if (!doc.body) return;

    const { selectedText, anchorEl, rect } = ctx;
    const info = analyzeQuoteText(selectedText);
    const trimmed = info.cleaned;
    const parsedPath = isLikelyInlineCodePath(trimmed) ? parseLocalFileReference(trimmed) : null;
    const willUsePill =
      config.quoteMode === "attachment" || (config.quoteMode === "smart" && info.isLong);

    const visibleComposer = findVisibleComposerForElement(anchorEl);
    const composerRect =
      visibleComposer && isElementVisible(visibleComposer, win)
        ? visibleComposer.getBoundingClientRect()
        : null;
    const composerTop = composerRect ? composerRect.top : win.innerHeight - 100;
    const isLongOrOffscreen =
      info.isLong ||
      rect.height > 180 ||
      rect.top < 56 ||
      rect.bottom > composerTop - 8 ||
      (rect.width <= 0 && rect.height <= 0);

    const bar = doc.createElement("div");
    bar.id = SELECTION_TOOLBAR_ID;
    markOverlayIgnored(bar);

    // Keep browser text selection alive while clicking toolbar buttons
    bar.addEventListener(
      "mousedown",
      (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
      },
      false,
    );

    const addSep = () => {
      const sep = doc.createElement("div");
      sep.setAttribute("class", "pfd-sel-sep");
      bar.appendChild(sep);
    };

    const addBtn = (
      label: string,
      iconSvg: string,
      primary: boolean,
      onPress: () => void,
      kbdHint?: string,
    ) => {
      const btn = doc.createElement("button");
      btn.setAttribute("type", "button");
      btn.setAttribute("class", primary ? "pfd-sel-btn pfd-sel-btn-primary" : "pfd-sel-btn");
      const kbdMarkup = kbdHint ? `<span class="pfd-sel-kbd">${escapeHtml(kbdHint)}</span>` : "";
      btn.innerHTML = `${iconSvg}<span>${escapeHtml(label)}</span>${kbdMarkup}`;
      btn.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        ev.stopImmediatePropagation?.();
        onPress();
      });
      bar.appendChild(btn);
    };

    const s = config.strings;
    const primaryLabel = willUsePill
      ? s.selectionQuotePillAction(info.lineCount, info.charCount)
      : s.selectionQuoteAction;

    addBtn(
      primaryLabel,
      QUOTE_SVG,
      true,
      () => triggerQuoteFromSelection(ctx),
      isLongOrOffscreen ? "⌘⇧L" : undefined,
    );

    addSep();

    addBtn(s.selectionCopyAction, MENU_SVGS.copy, false, () => {
      closeSelectionToolbar();
      callbacks.onCopySelection(selectedText);
    });

    if (config.selectionTranslateEnabled && trimmed.length <= 2000 && !parsedPath) {
      addSep();
      addBtn(s.selectionTranslateAction, MENU_SVGS.translate, false, () => {
        closeSelectionToolbar();
        openTranslatePopover(trimmed, rect, anchorEl, ctx.fromPreviewPanel, "auto");
      });
    }

    if (parsedPath) {
      addSep();
      addBtn(s.selectionPreviewAction, MENU_SVGS.preview, false, () => {
        const hint = collectDomContextHint(doc, win, anchorEl);
        closeSelectionToolbar();
        win.getSelection?.()?.removeAllRanges?.();
        callbacks.onPreview(
          {
            rawPath: parsedPath.rawPath,
            label: trimmed,
            kind: inferVisualKind(parsedPath.rawPath),
            lineStart: parsedPath.lineStart,
            lineEnd: parsedPath.lineEnd,
          },
          hint,
        );
      });
    }

    bar.style.visibility = "hidden";
    bar.style.left = "0px";
    bar.style.top = "0px";
    doc.body.appendChild(bar);
    setEscapeShield("selection", true);

    const barRect = bar.getBoundingClientRect();
    let leftX: number;
    let topY: number;

    if (isLongOrOffscreen && composerRect) {
      // Long / multi-screen selections dock predictably right above the composer — never off-screen!
      leftX = composerRect.left + composerRect.width / 2 - barRect.width / 2;
      topY = composerRect.top - barRect.height - 12;
    } else if (rect.width <= 0 && rect.height <= 0 && lastMouseUpPos) {
      leftX = lastMouseUpPos.x - barRect.width / 2;
      topY = lastMouseUpPos.y - barRect.height - 12;
    } else {
      leftX = rect.left + rect.width / 2 - barRect.width / 2;
      const preferTop = rect.top - barRect.height - 8;
      topY =
        preferTop >= 14
          ? preferTop
          : Math.min(rect.bottom + 8, composerTop - barRect.height - 10);
    }

    const clampedX = Math.max(10, Math.min(leftX, win.innerWidth - barRect.width - 10));
    const maxTop = Math.max(12, win.innerHeight - barRect.height - 10);
    const clampedY = Math.max(12, Math.min(topY, maxTop));

    bar.style.left = `${Math.round(clampedX)}px`;
    bar.style.top = `${Math.round(clampedY)}px`;
    bar.style.visibility = "visible";
  };

  const evaluateSelectionToolbar = () => {
    if (disposed || !config.selectionQuoteToolbar || activeDrag !== null || isPointerDown) {
      closeSelectionToolbar();
      return;
    }
    const ctx = readValidSelectionContext();
    if (!ctx) {
      closeSelectionToolbar();
      return;
    }
    showSelectionToolbar(ctx);
  };

  const scheduleSelectionCheck = (delayMs = 28) => {
    if (disposed) return;
    if (selectionTimer !== null) clearTimeout(selectionTimer);
    selectionTimer = setTimeout(() => {
      selectionTimer = null;
      evaluateSelectionToolbar();
    }, delayMs);
  };

  const resolveInlineCopyToastAnchor = (sourceEl: WebElement): InlineCopyToastAnchor | undefined => {
    const pane = sourceEl.closest(
      '[data-testid="agent-chat-scroll"], [data-testid="pfd-preview-body"], [data-testid="markdown-preview-frame"], [data-cp-plan-md], [data-testid^="workspace-deck-entry-"]',
    );
    if (!pane) return undefined;
    const paneRect = pane.getBoundingClientRect();
    const visibleLeft = Math.max(0, paneRect.left);
    const visibleRight = Math.min(win.innerWidth, paneRect.right);
    const visibleTop = Math.max(0, paneRect.top);
    let visibleBottom = Math.min(win.innerHeight, paneRect.bottom);

    const visibleComposer = findVisibleComposerForElement(sourceEl);
    if (visibleComposer && isElementVisible(visibleComposer, win)) {
      const composerRect = visibleComposer.getBoundingClientRect();
      const overlapsHorizontally =
        composerRect.right > visibleLeft + 40 && composerRect.left < visibleRight - 40;
      if (overlapsHorizontally && composerRect.top > visibleTop + 120) {
        visibleBottom = Math.min(visibleBottom, composerRect.top);
      }
    }

    const visibleWidth = visibleRight - visibleLeft;
    const visibleHeight = visibleBottom - visibleTop;
    if (visibleWidth < 160 || visibleHeight < 120) return undefined;

    return {
      centerX: visibleLeft + visibleWidth / 2,
      centerY: visibleTop + visibleHeight / 2,
      maxWidth: Math.min(360, Math.max(180, Math.floor(visibleWidth - 32))),
    };
  };

  const flashCopiedElement = (el: WebElement) => {
    const existing = copiedFlashTimers.get(el);
    if (existing !== undefined) clearTimeout(existing);
    el.setAttribute("data-pfd-copied", "1");
    const timer = setTimeout(() => {
      el.removeAttribute("data-pfd-copied");
      copiedFlashTimers.delete(el);
    }, 650);
    copiedFlashTimers.set(el, timer);
  };

  // Inject or refresh stylesheet
  let styleEl = doc.getElementById(STYLE_ELEMENT_ID);
  if (!styleEl) {
    styleEl = doc.createElement("style");
    styleEl.id = STYLE_ELEMENT_ID;
    markOverlayIgnored(styleEl);
    (doc.head ?? doc.documentElement).appendChild(styleEl);
  } else {
    markOverlayIgnored(styleEl);
  }
  const injectedCss = buildInjectedCss();
  if (styleEl.textContent !== injectedCss) {
    styleEl.textContent = injectedCss;
  }

  const syncInlineCopyAttributes = () => {
    const root = doc.documentElement;
    setAttrIfDiff(root, "data-pfd-chip-style", config.fileChipStyle);
    setAttrIfDiff(root, "data-pfd-icc", config.inlineCopyEnabled ? "1" : "0");
    setAttrIfDiff(root, "data-pfd-icc-scope", config.inlineCopyScope);
    if (config.imageLightboxEnabled) {
      setAttrIfDiff(root, "data-pfd-lightbox", "1");
    } else {
      removeAttrIfPresent(root, "data-pfd-lightbox");
    }
  };
  syncInlineCopyAttributes();

  interface ExplorerWatchState {
    wasVisible: boolean;
    prevVisibleTabCount: number;
    prevHadOnlyFileDockTab: boolean;
    lastOtherPluginTabMs: number;
    autoOpenedThisCycle: boolean;
    lastOpenAttemptMs: number;
    lastCloseAttemptMs: number;
    lastSwitchAttemptMs: number;
  }

  const explorerStates = new WeakMap<WebElement, ExplorerWatchState>();
  let explorerSyncTimer: ReturnType<typeof setTimeout> | null = null;
  let explorerFollowupTimer: ReturnType<typeof setTimeout> | null = null;

  const parseWorkspaceIdFromDeck = (deck: WebElement | null): string | null => {
    if (!deck) return null;
    const tid = deck.getAttribute("data-testid") ?? "";
    if (!tid.startsWith(DECK_PREFIX)) return null;
    const rest = tid.slice(DECK_PREFIX.length);
    const colonIdx = rest.indexOf(":");
    const wsId = (colonIdx < 0 ? rest : rest.slice(colonIdx + 1)).trim();
    return wsId || null;
  };

  const isExplorerTabActive = (tab: WebElement): boolean =>
    tab.getAttribute("aria-selected") === "true" || tab.getAttribute("data-state") === "active";

  const isFileDockExplorerTab = (tab: WebElement): boolean => {
    const tid = (tab.getAttribute("data-testid") ?? "").toLowerCase();
    const label = (tab.textContent ?? "").trim();
    const lowerLabel = label.toLowerCase();
    return (
      tid.includes("paseo-file-dock") ||
      tid.includes("file-preview") ||
      label.includes("文件工作台") ||
      label.includes("文件预览") ||
      lowerLabel.includes("file dock") ||
      lowerLabel.includes("file preview")
    );
  };

  const syncExplorerTabVisibility = () => {
    if (disposed) return;
    const root = doc.documentElement;
    if (config.hideExplorerFilesTab) {
      setAttrIfDiff(root, "data-pfd-hide-files", "1");
    } else {
      removeAttrIfPresent(root, "data-pfd-hide-files");
    }
    if (config.hideExplorerChangesTab) {
      setAttrIfDiff(root, "data-pfd-hide-changes", "1");
    } else {
      removeAttrIfPresent(root, "data-pfd-hide-changes");
    }

    const resolveTabSlot = (tab: WebElement): WebElement => {
      const parent = tab.parentElement;
      if (parent && parent.querySelectorAll(EXPLORER_TAB_SELECTOR).length === 1) {
        return parent;
      }
      return tab;
    };

    const hidingAnyNative = config.hideExplorerFilesTab || config.hideExplorerChangesTab;
    if (!hidingAnyNative) {
      const stale = doc.querySelectorAll("[data-pfd-explorer-tab]");
      for (let i = 0; i < stale.length; i += 1) {
        removeAttrIfPresent(stale[i], "data-pfd-explorer-tab");
      }
      return;
    }

    const explorers = Array.from(doc.querySelectorAll(EXPLORER_SELECTOR));
    // Read phase first: filter out hidden RetainedPanel decks and read visibility before any
    // attribute writes so we never trigger read-after-write forced reflows across 20+ hidden decks.
    const visibleDeckExplorers: Array<{
      explorer: WebElement;
      deck: WebElement | null;
      nowVisible: boolean;
    }> = [];

    for (const explorer of explorers) {
      const deck = explorer.closest(DECK_SELECTOR);
      if (deck && isDeckHidden(deck, win)) {
        const st = explorerStates.get(explorer);
        if (st) {
          st.wasVisible = false;
          st.prevVisibleTabCount = 0;
          st.prevHadOnlyFileDockTab = false;
          st.autoOpenedThisCycle = false;
        }
        continue;
      }
      visibleDeckExplorers.push({
        explorer,
        deck,
        nowVisible: isElementVisible(explorer, win),
      });
    }

    for (const { explorer, deck, nowVisible } of visibleDeckExplorers) {
      const tabs = Array.from(explorer.querySelectorAll(EXPLORER_TAB_SELECTOR));
      const hiddenTabs = new Set<WebElement>();
      const visibleTabs: WebElement[] = [];
      const otherPluginTabs: WebElement[] = [];
      let fileDockTab: WebElement | null = null;
      let activeTab: WebElement | null = null;

      for (const tab of tabs) {
        const slot = resolveTabSlot(tab);
        const tid = (tab.getAttribute("data-testid") ?? "").toLowerCase();
        const label = (tab.textContent ?? "").trim();
        const lowerLabel = label.toLowerCase();

        if (isExplorerTabActive(tab)) {
          activeTab = tab;
        }

        if (isFileDockExplorerTab(tab)) {
          removeAttrIfPresent(tab, "data-pfd-explorer-tab");
          removeAttrIfPresent(slot, "data-pfd-explorer-tab");
          fileDockTab = tab;
          visibleTabs.push(tab);
          continue;
        }

        const isFilesTab =
          lowerLabel === "文件" ||
          lowerLabel === "files" ||
          tid.endsWith("-files") ||
          tid.includes("tab-files");
        const isChangesTab =
          lowerLabel === "更改" ||
          lowerLabel.startsWith("更改 ") ||
          lowerLabel === "changes" ||
          lowerLabel.startsWith("changes ") ||
          tid.endsWith("-changes") ||
          tid.includes("tab-changes");

        if (isFilesTab) {
          setAttrIfDiff(slot, "data-pfd-explorer-tab", "files");
          if (config.hideExplorerFilesTab) {
            hiddenTabs.add(tab);
          } else {
            visibleTabs.push(tab);
          }
        } else if (isChangesTab) {
          setAttrIfDiff(slot, "data-pfd-explorer-tab", "changes");
          if (config.hideExplorerChangesTab) {
            hiddenTabs.add(tab);
          } else {
            visibleTabs.push(tab);
          }
        } else {
          removeAttrIfPresent(tab, "data-pfd-explorer-tab");
          removeAttrIfPresent(slot, "data-pfd-explorer-tab");
          visibleTabs.push(tab);
          otherPluginTabs.push(tab);
        }
      }

      let st = explorerStates.get(explorer);
      if (!st) {
        st = {
          wasVisible: false,
          prevVisibleTabCount: 0,
          prevHadOnlyFileDockTab: false,
          lastOtherPluginTabMs: 0,
          autoOpenedThisCycle: false,
          lastOpenAttemptMs: 0,
          lastCloseAttemptMs: 0,
          lastSwitchAttemptMs: 0,
        };
        explorerStates.set(explorer, st);
      }

      if (!nowVisible) {
        st.wasVisible = false;
        st.prevVisibleTabCount = 0;
        st.prevHadOnlyFileDockTab = false;
        st.autoOpenedThisCycle = false;
        continue;
      }

      const now = Date.now();
      if (otherPluginTabs.length > 0) {
        st.lastOtherPluginTabMs = now;
      }
      const workspaceId = parseWorkspaceIdFromDeck(deck);

      // Only intervene when hiding built-in tabs caused an empty or hidden-active sidebar state.
      if (hidingAnyNative && (hiddenTabs.size > 0 || tabs.length === 0)) {
        if (visibleTabs.length === 0) {
          if (st.wasVisible && st.prevVisibleTabCount > 0) {
            // Only auto-collapse if File Dock hid native tabs, the closed tab was File Dock itself,
            // and no other Explorer plugin tab (e.g. paseo-chat-navigator) was recently active.
            const shouldAutoCollapse =
              hiddenTabs.size > 0 &&
              st.prevHadOnlyFileDockTab &&
              now - st.lastOtherPluginTabMs > 2000;
            st.prevVisibleTabCount = 0;
            st.prevHadOnlyFileDockTab = false;
            st.autoOpenedThisCycle = true;
            if (shouldAutoCollapse && now - st.lastCloseAttemptMs > 600) {
              st.lastCloseAttemptMs = now;
              const scope = deck ?? doc;
              const toggles = Array.from(scope.querySelectorAll(EXPLORER_TOGGLE_SELECTOR));
              const toggleBtn =
                toggles.find((btn) => isElementVisible(btn, win)) ?? toggles[0] ?? null;
              toggleBtn?.click?.();
            }
          } else if (
            !st.autoOpenedThisCycle &&
            workspaceId &&
            now - st.lastOpenAttemptMs > 800
          ) {
            // Right sidebar opened with no visible tabs: seamlessly open File Dock in place.
            st.lastOpenAttemptMs = now;
            const opened = callbacks.onEnsureDockInExplorer(
              workspaceId,
              collectDomContextHint(doc, win, explorer),
            );
            if (opened) {
              st.autoOpenedThisCycle = true;
              scheduleExplorerSync(120, false);
            }
          }
          st.wasVisible = true;
          continue;
        }

        // At least one visible tab exists, but Paseo is still focused on a hidden built-in tab.
        if ((!activeTab || hiddenTabs.has(activeTab)) && now - st.lastSwitchAttemptMs > 300) {
          st.lastSwitchAttemptMs = now;
          const preferred = fileDockTab ?? visibleTabs[0];
          preferred?.click?.();
        }
      }

      st.wasVisible = true;
      st.prevVisibleTabCount = visibleTabs.length;
      st.prevHadOnlyFileDockTab = Boolean(fileDockTab && otherPluginTabs.length === 0);
      if (visibleTabs.length > 0) {
        st.autoOpenedThisCycle = true;
      }
    }
  };

  const scheduleExplorerSync = (delayMs = 50, withFollowup = true) => {
    if (disposed) return;
    if (!config.hideExplorerFilesTab && !config.hideExplorerChangesTab) {
      if (explorerSyncTimer !== null) {
        clearTimeout(explorerSyncTimer);
        explorerSyncTimer = null;
      }
      if (explorerFollowupTimer !== null) {
        clearTimeout(explorerFollowupTimer);
        explorerFollowupTimer = null;
      }
      return;
    }
    if (explorerSyncTimer !== null) clearTimeout(explorerSyncTimer);
    explorerSyncTimer = setTimeout(() => {
      explorerSyncTimer = null;
      syncExplorerTabVisibility();
    }, delayMs);
    if (withFollowup) {
      if (explorerFollowupTimer !== null) clearTimeout(explorerFollowupTimer);
      explorerFollowupTimer = setTimeout(() => {
        explorerFollowupTimer = null;
        syncExplorerTabVisibility();
      }, delayMs + 180);
    }
  };

  const clearDropVisuals = () => {
    if (activeDropComposer) {
      removeAttrIfPresent(activeDropComposer, "data-pfd-drop-active");
      activeDropComposer = null;
    }
    doc.getElementById(DROP_BADGE_ID)?.remove();
  };

  const showDropVisuals = (composerEl: WebElement) => {
    if (activeDropComposer && activeDropComposer !== composerEl) {
      removeAttrIfPresent(activeDropComposer, "data-pfd-drop-active");
    }
    activeDropComposer = composerEl;
    setAttrIfDiff(composerEl, "data-pfd-drop-active", "1");

    const rect = composerEl.getBoundingClientRect();
    let badge = doc.getElementById(DROP_BADGE_ID);
    if (!badge && doc.body) {
      badge = doc.createElement("div");
      badge.id = DROP_BADGE_ID;
      markOverlayIgnored(badge);
      doc.body.appendChild(badge);
    } else if (badge) {
      markOverlayIgnored(badge);
    }
    if (badge) {
      const nextText =
        config.dropMode === "attachment"
          ? config.strings.dropHintAttachment
          : config.strings.dropHintPath;
      if (badge.textContent !== nextText) {
        badge.textContent = nextText;
      }
      badge.style.left = `${Math.round(rect.left + rect.width / 2)}px`;
      badge.style.top = `${Math.max(36, Math.round(rect.top - 8))}px`;
    }
  };

  const closeContextMenu = () => {
    doc.getElementById(CONTEXT_MENU_ID)?.remove();
    setEscapeShield("context-menu", false);
  };

  const openContextMenu = (
    target: WebFileTarget,
    sourceEl: WebElement,
    clientX: number,
    clientY: number,
  ) => {
    closeContextMenu();
    if (!doc.body) return;

    const menu = doc.createElement("div");
    menu.id = CONTEXT_MENU_ID;
    markOverlayIgnored(menu);

    const header = doc.createElement("div");
    header.setAttribute("class", "pfd-menu-header");
    header.textContent = target.label;
    header.setAttribute("title", target.rawPath);
    menu.appendChild(header);

    const addSep = () => {
      const sep = doc.createElement("div");
      sep.setAttribute("class", "pfd-menu-sep");
      menu.appendChild(sep);
    };

    const addItem = (label: string, iconSvg: string, onSelect: () => void) => {
      const btn = doc.createElement("button");
      btn.setAttribute("type", "button");
      btn.setAttribute("class", "pfd-menu-item");
      const iconSpan = doc.createElement("span");
      iconSpan.setAttribute("class", "pfd-menu-icon");
      iconSpan.innerHTML = iconSvg;
      const textSpan = doc.createElement("span");
      textSpan.textContent = label;
      btn.appendChild(iconSpan);
      btn.appendChild(textSpan);
      btn.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        releaseIframeShield();
      closeContextMenu();
        onSelect();
      });
      menu.appendChild(btn);
    };

    const s = config.strings;
    const hint = collectDomContextHint(doc, win, sourceEl);
    const editorId = config.preferredEditor;
    const openExternalLabel =
      editorId === "system"
        ? s.menuOpenExternal
        : s.menuOpenInEditor(EDITOR_APP_LABELS[editorId]);

    addItem(s.menuPreviewInSidePanel, MENU_SVGS.preview, () => {
      callbacks.onPreview(target, hint);
    });
    addItem(s.menuOpenBesideEditor, MENU_SVGS.beside, () => {
      callbacks.onOpenBesideEditor(target, hint);
    });
    addItem(s.menuRevealInFinder, MENU_SVGS.finder, () => {
      callbacks.onReveal(target, hint);
    });
    addItem(openExternalLabel, getEditorOutlineSvg(editorId), () => {
      callbacks.onOpenExternal(target, hint);
    });
    addSep();
    addItem(s.menuAttachAsPill, MENU_SVGS.pill, () => {
      callbacks.onAttachToComposer(target, "attachment", hint);
    });
    addItem(s.menuInsertPathText, MENU_SVGS.path, () => {
      callbacks.onAttachToComposer(target, "path", hint);
    });
    addSep();
    addItem(s.menuCopyFullPath, MENU_SVGS.copy, () => {
      callbacks.onCopyPath(target, "full", hint);
    });
    addItem(s.menuCopyFileName, MENU_SVGS.copy, () => {
      callbacks.onCopyPath(target, "name", hint);
    });
    addSep();
    const nativeHint = doc.createElement("div");
    nativeHint.setAttribute("class", "pfd-menu-hint");
    nativeHint.textContent = s.menuNativeHint;
    menu.appendChild(nativeHint);

    // Position and clamp to viewport
    menu.style.left = `${Math.round(clientX)}px`;
    menu.style.top = `${Math.round(clientY)}px`;
    menu.style.visibility = "hidden";
    doc.body.appendChild(menu);

    const rect = menu.getBoundingClientRect();
    const clampedX = Math.max(8, Math.min(clientX, win.innerWidth - rect.width - 8));
    const clampedY = Math.max(8, Math.min(clientY, win.innerHeight - rect.height - 8));
    menu.style.left = `${Math.round(clampedX)}px`;
    menu.style.top = `${Math.round(clampedY)}px`;
    menu.style.visibility = "visible";
    setEscapeShield("context-menu", true);
  };

  const decorateElement = (
    el: WebElement,
    rawPath: string,
    lineStart?: number,
    lineEnd?: number,
  ) => {
    const kind = inferVisualKind(rawPath);
    setAttrIfDiff(el, "data-pfd-chip", "1");
    setAttrIfDiff(el, "data-pfd-path", rawPath);
    setAttrIfDiff(el, "data-pfd-kind", kind);
    setAttrIfDiff(el, "data-pfd-styled", config.beautifyFileChips ? "1" : "0");
    setAttrIfDiff(el, "draggable", "true");
    if (lineStart !== undefined) {
      setAttrIfDiff(el, "data-pfd-line-start", String(lineStart));
    } else {
      removeAttrIfPresent(el, "data-pfd-line-start");
    }
    if (lineEnd !== undefined) {
      setAttrIfDiff(el, "data-pfd-line-end", String(lineEnd));
    } else {
      removeAttrIfPresent(el, "data-pfd-line-end");
    }
    // Avoid setting native HTML `title` on `<a>` links: Paseo v0.21.2+ renders a custom
    // React `<Tooltip>` showing link destinations on hover, so an HTML `title` causes a double tooltip.
    const isAnchorLink = (el.tagName || "").toUpperCase() === "A";
    if (isAnchorLink) {
      if (el.getAttribute("data-pfd-titled") === "1") {
        removeAttrIfPresent(el, "title");
        removeAttrIfPresent(el, "data-pfd-titled");
      }
    } else if (!el.hasAttribute("title") || el.getAttribute("data-pfd-titled") === "1") {
      setAttrIfDiff(el, "title", `${rawPath}\n${config.strings.chipTooltipSuffix}`);
      setAttrIfDiff(el, "data-pfd-titled", "1");
    }
  };

  const undecorateElement = (el: WebElement) => {
    removeAttrIfPresent(el, "data-pfd-chip");
    removeAttrIfPresent(el, "data-pfd-path");
    removeAttrIfPresent(el, "data-pfd-kind");
    removeAttrIfPresent(el, "data-pfd-styled");
    removeAttrIfPresent(el, "data-pfd-line-start");
    removeAttrIfPresent(el, "data-pfd-line-end");
    removeAttrIfPresent(el, "data-pfd-source");
    removeAttrIfPresent(el, "data-pfd-dragging");
    removeAttrIfPresent(el, "draggable");
    if (el.getAttribute("data-pfd-titled") === "1") {
      removeAttrIfPresent(el, "title");
      removeAttrIfPresent(el, "data-pfd-titled");
    }
  };

  const ANCHOR_SCAN_SELECTOR = 'a[href], [role="link"][data-href], [data-pfd-source="anchor"]';
  const scannedAnchorCache = new WeakMap<WebElement, string>();
  const scannedCodeCache = new WeakMap<WebElement, string>();
  let settledAnchorNodes = new WeakSet<WebElement>();
  let settledCodeNodes = new WeakSet<WebElement>();
  const CHAT_CODE_SCAN_SELECTOR =
    '.enrm-text code, [data-bcblock] code, [data-bcblock] span[data-pmono=""], [data-testid="agent-chat-scroll"] code';
  const SUBTREE_CODE_SCAN_SELECTOR = 'code, span[data-pmono=""]';

  const scanAnchorElement = (anchor: WebElement) => {
    const wasAnchorChip = anchor.getAttribute("data-pfd-source") === "anchor";
    const rawHref = (anchor.getAttribute("href") ?? anchor.getAttribute("data-href") ?? "").trim();
    const recognized = anchor.getAttribute("data-paseo-markdown-recognized-link") ?? "";
    const fingerprint = `${rawHref}|${recognized}|${config.detectInlineCodePaths ? 1 : 0}|${config.beautifyFileChips ? 1 : 0}`;
    if (scannedAnchorCache.get(anchor) === fingerprint) {
      return;
    }
    if (isExcludedElement(anchor)) {
      scannedAnchorCache.set(anchor, fingerprint);
      settledAnchorNodes.add(anchor);
      if (wasAnchorChip) undecorateElement(anchor);
      return;
    }
    const href = rawHref;
    const isFileScheme = /^file:/i.test(href);
    const inChatContainer = Boolean(anchor.closest(CHAT_MARKDOWN_CONTAINER_SELECTOR));
    if (!href || (!inChatContainer && !isFileScheme)) {
      scannedAnchorCache.set(anchor, fingerprint);
      if (href) settledAnchorNodes.add(anchor);
      if (wasAnchorChip) undecorateElement(anchor);
      return;
    }
    const parsed = parseLocalFileReference(href);
    if (!parsed) {
      scannedAnchorCache.set(anchor, fingerprint);
      settledAnchorNodes.add(anchor);
      if (wasAnchorChip) undecorateElement(anchor);
      return;
    }
    const isRecognizedMarkdownLink = recognized === "true";
    if (
      isRecognizedMarkdownLink &&
      (!config.detectInlineCodePaths || !isLikelyInlineCodePath(parsed.rawPath))
    ) {
      scannedAnchorCache.set(anchor, fingerprint);
      settledAnchorNodes.add(anchor);
      if (wasAnchorChip || anchor.getAttribute("data-pfd-chip") === "1") {
        undecorateElement(anchor);
      }
      return;
    }
    setAttrIfDiff(anchor, "data-pfd-source", "anchor");
    decorateElement(anchor, parsed.rawPath, parsed.lineStart, parsed.lineEnd);
    scannedAnchorCache.set(anchor, fingerprint);
    settledAnchorNodes.add(anchor);
  };

  const scanCodeElement = (code: WebElement, skipIfSettled = false) => {
    if (skipIfSettled && settledCodeNodes.has(code)) {
      return;
    }
    const wasCodeChip = code.getAttribute("data-pfd-source") === "code";
    if (!config.detectInlineCodePaths) {
      if (wasCodeChip) undecorateElement(code);
      return;
    }
    // Fast-skip fenced code blocks (<pre>, Better Paseo [data-bccode]), stray non-bcblock mono spans,
    // and multi-node elements before reading textContent.
    if (
      code.children.length > 0 ||
      code.closest("pre, [data-bccode]") ||
      (code.hasAttribute("data-pmono") && !code.closest("[data-bcblock]"))
    ) {
      settledCodeNodes.add(code);
      if (wasCodeChip) undecorateElement(code);
      return;
    }
    const candidate = readInlineCodeCandidatePath(code);
    const text = candidate?.candidateText ?? "";
    const fingerprint = `${text}|${config.beautifyFileChips ? 1 : 0}`;
    if (scannedCodeCache.get(code) === fingerprint) {
      settledCodeNodes.add(code);
      return;
    }
    if (
      isExcludedElement(code) ||
      !code.closest(CHAT_MARKDOWN_CONTAINER_SELECTOR) ||
      code.closest('a, [data-pfd-source="anchor"], [role="link"][data-href]')
    ) {
      scannedCodeCache.set(code, fingerprint);
      settledCodeNodes.add(code);
      if (wasCodeChip) undecorateElement(code);
      return;
    }
    if (!text || !isLikelyInlineCodePath(text)) {
      scannedCodeCache.set(code, fingerprint);
      settledCodeNodes.add(code);
      if (wasCodeChip) undecorateElement(code);
      return;
    }
    const parsed = parseLocalFileReference(text);
    if (!parsed) {
      scannedCodeCache.set(code, fingerprint);
      settledCodeNodes.add(code);
      if (wasCodeChip) undecorateElement(code);
      return;
    }
    setAttrIfDiff(code, "data-pfd-source", "code");
    decorateElement(code, parsed.rawPath, parsed.lineStart, parsed.lineEnd);
    scannedCodeCache.set(code, fingerprint);
    settledCodeNodes.add(code);
  };

  const scanSubtree = (root: WebElement) => {
    if (disposed || root.isConnected === false || isIgnoredMutationNode(root)) return;

    const isBroadChatContainer =
      root.matches('[data-testid="agent-chat-scroll"]') ||
      root.matches(CHAT_MARKDOWN_CONTAINER_SELECTOR);

    // 1. Anchors in subtree (including root itself or enclosing anchor)
    const enclosingAnchor = root.matches(ANCHOR_SCAN_SELECTOR)
      ? root
      : root.closest(ANCHOR_SCAN_SELECTOR);
    if (enclosingAnchor) {
      scanAnchorElement(enclosingAnchor);
    }
    const anchors = Array.from(root.querySelectorAll(ANCHOR_SCAN_SELECTOR));
    for (let i = 0; i < anchors.length; i += 1) {
      const anchor = anchors[i];
      if (isBroadChatContainer && i < anchors.length - 4 && settledAnchorNodes.has(anchor)) {
        continue;
      }
      scanAnchorElement(anchor);
    }

    // 2. Inline <code> and Better Paseo [data-bcblock] span[data-pmono=""] spans in subtree
    if (config.detectInlineCodePaths) {
      const enclosingCode = root.matches(SUBTREE_CODE_SCAN_SELECTOR)
        ? root
        : root.closest(SUBTREE_CODE_SCAN_SELECTOR);
      if (enclosingCode) {
        scanCodeElement(enclosingCode, false);
      }
      const codes = Array.from(root.querySelectorAll(SUBTREE_CODE_SCAN_SELECTOR));
      // Keep the trailing 4 nodes eligible during broad chat-scroll scans so actively streaming
      // inline code finishes cleanly while skipping all settled earlier nodes before reading textContent.
      const settledCutoff = isBroadChatContainer ? codes.length - 4 : codes.length;
      for (let i = 0; i < codes.length; i += 1) {
        scanCodeElement(codes[i], isBroadChatContainer && i < settledCutoff);
      }
    } else {
      if (root.matches('[data-pfd-source="code"]')) {
        undecorateElement(root);
      }
      const oldCodes = Array.from(root.querySelectorAll('[data-pfd-source="code"]'));
      for (const el of oldCodes) {
        undecorateElement(el);
      }
    }
  };

  const NON_DECK_CHAT_ROOT_SELECTOR =
    '[data-testid="agent-chat-scroll"], [data-testid="pfd-preview-body"], [data-testid="markdown-preview-frame"], [data-cp-plan-md]';

  const scanContainer = (
    container: WebElement,
    forceRescan: boolean,
    isDirtyDeck: boolean,
  ) => {
    if (disposed || container.isConnected === false || isIgnoredMutationNode(container)) return;

    // Collect trailing nodes per `[data-testid="agent-chat-scroll"]` so Split Pane (分屏双开)
    // refreshes the active streaming tail of EVERY visible pane inside a deck when revealed.
    let dirtyTailAnchors: Set<WebElement> | null = null;
    let dirtyTailCodes: Set<WebElement> | null = null;
    let scrollsInContainer: WebElement[] | null = null;
    const getScrollsInContainer = (): WebElement[] => {
      if (scrollsInContainer === null) {
        scrollsInContainer = Array.from(
          container.querySelectorAll('[data-testid="agent-chat-scroll"]'),
        );
      }
      return scrollsInContainer;
    };

    const anchors = Array.from(container.querySelectorAll(ANCHOR_SCAN_SELECTOR));
    if (!forceRescan && isDirtyDeck && anchors.length > 0) {
      const scrolls = getScrollsInContainer();
      dirtyTailAnchors = new Set<WebElement>();
      if (scrolls.length > 0) {
        for (const sc of scrolls) {
          const scAnchors = sc.querySelectorAll(ANCHOR_SCAN_SELECTOR);
          const start = Math.max(0, scAnchors.length - 6);
          for (let i = start; i < scAnchors.length; i += 1) {
            dirtyTailAnchors.add(scAnchors[i]);
          }
        }
      } else {
        const start = Math.max(0, anchors.length - 6);
        for (let i = start; i < anchors.length; i += 1) {
          dirtyTailAnchors.add(anchors[i]);
        }
      }
    }
    for (let i = 0; i < anchors.length; i += 1) {
      const anchor = anchors[i];
      if (
        !forceRescan &&
        settledAnchorNodes.has(anchor) &&
        !(dirtyTailAnchors && dirtyTailAnchors.has(anchor))
      ) {
        continue;
      }
      scanAnchorElement(anchor);
    }

    if (config.detectInlineCodePaths) {
      const codeSelector = container.matches(CHAT_MARKDOWN_CONTAINER_SELECTOR)
        ? SUBTREE_CODE_SCAN_SELECTOR
        : CHAT_CODE_SCAN_SELECTOR;
      const codes = Array.from(container.querySelectorAll(codeSelector));
      if (!forceRescan && isDirtyDeck && codes.length > 0) {
        const scrolls = getScrollsInContainer();
        dirtyTailCodes = new Set<WebElement>();
        if (scrolls.length > 0) {
          for (const sc of scrolls) {
            const scCodes = sc.querySelectorAll(SUBTREE_CODE_SCAN_SELECTOR);
            const start = Math.max(0, scCodes.length - 6);
            for (let i = start; i < scCodes.length; i += 1) {
              dirtyTailCodes.add(scCodes[i]);
            }
          }
        } else {
          const start = Math.max(0, codes.length - 6);
          for (let i = start; i < codes.length; i += 1) {
            dirtyTailCodes.add(codes[i]);
          }
        }
      }
      for (let i = 0; i < codes.length; i += 1) {
        const code = codes[i];
        const skipSettled = !forceRescan && !(dirtyTailCodes && dirtyTailCodes.has(code));
        scanCodeElement(code, skipSettled);
      }
    } else if (forceRescan) {
      const oldCodes = Array.from(container.querySelectorAll('[data-pfd-source="code"]'));
      for (const el of oldCodes) {
        undecorateElement(el);
      }
    }

    if (forceRescan) {
      const allChips = Array.from(container.querySelectorAll('[data-pfd-chip="1"]'));
      const styledVal = config.beautifyFileChips ? "1" : "0";
      for (const chip of allChips) {
        setAttrIfDiff(chip, "data-pfd-styled", styledVal);
      }
    }
  };

  const scanVisibleContexts = (forceRescan = false) => {
    if (initialScanRafId !== null && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(initialScanRafId);
      initialScanRafId = null;
    }
    if (initialScanTimer !== null) {
      clearTimeout(initialScanTimer);
      initialScanTimer = null;
    }
    if (disposed || !doc.body) return;

    const decks = Array.from(doc.querySelectorAll(DECK_SELECTOR));
    if (decks.length === 0) {
      // Standalone non-deck screen fallback
      scanContainer(doc.body, forceRescan, false);
      syncExplorerTabVisibility();
      return;
    }

    // Pure read phase first: find EVERY visible deck (supporting both single-deck Split Pane
    // and multi-deck Split Pane layouts) without writing attributes in between.
    const visibleDecks: WebElement[] = [];
    for (let i = 0; i < decks.length; i += 1) {
      const deck = decks[i];
      if (!isDeckHidden(deck, win)) {
        visibleDecks.push(deck);
      }
    }

    const nonDeckContainers: WebElement[] = [];
    const candidateRoots = doc.querySelectorAll(NON_DECK_CHAT_ROOT_SELECTOR);
    for (let i = 0; i < candidateRoots.length; i += 1) {
      const root = candidateRoots[i];
      if (!root.closest(DECK_SELECTOR) && !isDeckHiddenFast(root)) {
        nonDeckContainers.push(root);
      }
    }

    // Write/scan phase: process all visible decks (and every split pane within each deck)
    for (const deck of visibleDecks) {
      const needsFullDeckSync = forceRescan || deckConfigGen.get(deck) !== currentConfigGen;
      const wasDirty = dirtyHiddenDecks.has(deck);
      if (wasDirty) dirtyHiddenDecks.delete(deck);
      scanContainer(deck, needsFullDeckSync, wasDirty);
      deckConfigGen.set(deck, currentConfigGen);
    }

    // Also process visible non-deck chat/preview containers (Tasks Board, standalone previews, etc.)
    for (const root of nonDeckContainers) {
      scanContainer(root, forceRescan, false);
    }

    // Catch standalone file: anchors outside workspace decks
    const standaloneFileLinks = doc.querySelectorAll('a[href^="file:" i]');
    for (let i = 0; i < standaloneFileLinks.length; i += 1) {
      const link = standaloneFileLinks[i];
      if (link.closest(DECK_SELECTOR)) continue;
      if (!forceRescan && settledAnchorNodes.has(link)) continue;
      scanAnchorElement(link);
    }

    syncExplorerTabVisibility();
  };

  const STREAM_BURST_MESSAGE_SELECTOR =
    '[data-testid="assistant-message"], [data-testid="user-message"], [data-bcblock], .enrm-text';
  const MAX_STREAM_BURST_TRAILING_CHILDREN = 4;

  const collectTrailingChatBurstRoots = (
    chatScroll: WebElement,
    mutatedEl: WebElement,
  ): WebElement[] => {
    const rawClosestMsg = mutatedEl.closest(STREAM_BURST_MESSAGE_SELECTOR);
    const closestMsg =
      rawClosestMsg && rawClosestMsg !== chatScroll && chatScroll.contains?.(rawClosestMsg)
        ? rawClosestMsg
        : null;
    const anchor = closestMsg ?? (mutatedEl !== chatScroll ? mutatedEl : null);

    let listContainer: WebElement = chatScroll;
    for (let depth = 0; depth < 6; depth += 1) {
      const kids = listContainer.children;
      if (kids.length === 0) break;
      if (kids.length === 1) {
        const only = kids[0];
        if (!only || only === anchor || only.matches(STREAM_BURST_MESSAGE_SELECTOR)) {
          break;
        }
        listContainer = only;
        continue;
      }
      if (kids.length <= 3 && anchor) {
        let nextWrapper: WebElement | null = null;
        for (let i = 0; i < kids.length; i += 1) {
          const child = kids[i];
          if (
            child &&
            child !== anchor &&
            !child.matches(STREAM_BURST_MESSAGE_SELECTOR) &&
            child.contains?.(anchor) &&
            child.children.length > MAX_STREAM_BURST_TRAILING_CHILDREN
          ) {
            nextWrapper = child;
            break;
          }
        }
        if (nextWrapper) {
          listContainer = nextWrapper;
          continue;
        }
      }
      break;
    }

    const targets: WebElement[] = [];
    const kids = listContainer.children;
    for (
      let i = kids.length - 1;
      i >= 0 && targets.length < MAX_STREAM_BURST_TRAILING_CHILDREN;
      i -= 1
    ) {
      const child = kids[i];
      if (!child || child === chatScroll || child.isConnected === false || isIgnoredMutationNode(child)) {
        continue;
      }
      targets.push(child);
    }

    if (closestMsg) {
      const covered = targets.some((t) => t === closestMsg || t.contains?.(closestMsg));
      if (!covered) {
        targets.push(closestMsg);
      }
    }

    return targets;
  };

  const addDedupedScanRoot = (root: WebElement) => {
    if (root.isConnected === false || isIgnoredMutationNode(root)) return;
    for (const existing of pendingScanRoots) {
      if (existing === root || existing.contains?.(root)) {
        return;
      }
      if (root.contains?.(existing)) {
        pendingScanRoots.delete(existing);
      }
    }
    pendingScanRoots.add(root);
  };

  const enqueueScanRoot = (el: WebElement) => {
    if (disposed || pendingVisibleScan) return;
    if (el.isConnected === false || isIgnoredMutationNode(el)) return;
    if (el === doc.body || el === doc.documentElement) {
      pendingVisibleScan = true;
      pendingScanRoots.clear();
      return;
    }
    const deck = el.closest(DECK_SELECTOR);
    if (deck && isDeckHiddenFast(deck)) {
      dirtyHiddenDecks.add(deck);
      return;
    }
    if (el.closest(EXPLORER_SELECTOR)) {
      pendingExplorerSync = true;
    }
    // Collapse streaming bursts inside chat scroll containers to ONLY the last 4 turn/message
    // containers (never the whole agent-chat-scroll) so streaming does not rescan chat history.
    if (pendingScanRoots.size >= 48) {
      const chatScroll = el.closest('[data-testid="agent-chat-scroll"]');
      if (chatScroll) {
        streamingBurstActive = true;
        for (const existing of pendingScanRoots) {
          if (existing === chatScroll || chatScroll.contains?.(existing)) {
            pendingScanRoots.delete(existing);
          }
        }
        const burstRoots = collectTrailingChatBurstRoots(chatScroll, el);
        for (const root of burstRoots) {
          addDedupedScanRoot(root);
        }
        return;
      }
      const fallbackContainer =
        el.closest(STREAM_BURST_MESSAGE_SELECTOR) ?? el.closest(CHAT_MARKDOWN_CONTAINER_SELECTOR);
      if (fallbackContainer && !fallbackContainer.matches('[data-testid="agent-chat-scroll"]')) {
        streamingBurstActive = true;
        addDedupedScanRoot(fallbackContainer);
      }
      return;
    }
    addDedupedScanRoot(el);
  };

  const flushPendingScan = () => {
    if (disposed || !doc.body) return;
    streamingBurstActive = false;
    if (pendingVisibleScan) {
      const force = pendingForceRescan;
      pendingVisibleScan = false;
      pendingForceRescan = false;
      pendingExplorerSync = false;
      pendingScanRoots.clear();
      scanVisibleContexts(force);
      return;
    }
    const roots = Array.from(pendingScanRoots);
    const shouldSyncExplorer = pendingExplorerSync;
    pendingScanRoots.clear();
    pendingExplorerSync = false;
    for (const root of roots) {
      if (root.isConnected !== false) {
        scanSubtree(root);
      }
    }
    if (shouldSyncExplorer) {
      syncExplorerTabVisibility();
    }
  };

  const scheduleVisibleScan = (forceRescan = false) => {
    if (disposed) return;
    pendingVisibleScan = true;
    if (forceRescan) {
      pendingForceRescan = true;
    }
    pendingScanRoots.clear();
    if (scanTimer !== null) return;
    scanTimer = setTimeout(() => {
      scanTimer = null;
      flushPendingScan();
    }, SCAN_THROTTLE_MS);
  };

  const scheduleScan = (full = false) => {
    if (disposed) return;
    if (full) {
      scheduleVisibleScan(true);
      return;
    }
    if (scanTimer !== null) return;
    const delay = streamingBurstActive ? STREAM_BURST_THROTTLE_MS : SCAN_THROTTLE_MS;
    scanTimer = setTimeout(() => {
      scanTimer = null;
      flushPendingScan();
    }, delay);
  };

  const findChipFromEvent = (event: WebEvent): { el: WebElement; target: WebFileTarget } | null => {
    const el = resolveElementFromTarget(event.target);
    if (!el) return null;
    if (isExcludedElement(el)) return null;

    const chip = el.closest('[data-pfd-chip="1"]') ?? el.closest('a[href^="file:" i]');
    if (!chip || isExcludedElement(chip)) return null;

    const target = extractTargetFromElement(chip, config.detectInlineCodePaths);
    if (!target) return null;
    return { el: chip, target };
  };

  const onClick = (event: WebEvent) => {
    if (disposed) return;

    // Dismiss open context menu or translate popover if clicking outside them
    const targetEl = resolveElementFromTarget(event.target);
    if (targetEl && !targetEl.closest(`#${CONTEXT_MENU_ID}`)) {
      releaseIframeShield();
      closeContextMenu();
    }
    if (targetEl && !targetEl.closest(`#${FILE_HOVER_CARD_ID}`) && !findChipFromEvent(event)) {
      closeFileHoverCard();
    }
    if (targetEl && !targetEl.closest(`#${TRANSLATE_POPOVER_ID}`) && !targetEl.closest(`#${SELECTION_TOOLBAR_ID}`)) {
      closeTranslatePopover();
    }
    if (
      selectedTable &&
      targetEl &&
      !targetEl.closest(`#${TABLE_TOOLBAR_ID}`) &&
      targetEl.closest("table") !== selectedTable
    ) {
      clearCellSelection(true);
    }

    if (
      (config.hideExplorerFilesTab || config.hideExplorerChangesTab) &&
      targetEl
    ) {
      const isExplorerClick = Boolean(
        targetEl.closest(EXPLORER_TOGGLE_SELECTOR) || targetEl.closest(EXPLORER_SELECTOR),
      );
      if (
        isExplorerClick ||
        (Date.now() - lastPointerExplorerSyncAt > 350 &&
          targetEl.closest('[data-testid^="sidebar-workspace-row-"]'))
      ) {
        scheduleExplorerSync(50, true);
      }
    }

    if (event.button !== undefined && event.button !== 0) return;

    // 0a. Markdown chat & File Dock preview image lightbox (supports native .enrm-text,
    // Better Paseo [data-bcblock], markdown-preview-frame, and pfd-preview-body,
    // while excluding user attachment thumbnails and linked/button images)
    if (
      config.imageLightboxEnabled &&
      targetEl &&
      targetEl.tagName.toUpperCase() === "IMG" &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.shiftKey &&
      !event.altKey &&
      targetEl.closest(CHAT_RICH_CONTENT_SELECTOR) &&
      !targetEl.closest('[data-testid="user-message"]') &&
      !targetEl.closest(`#${IMAGE_LIGHTBOX_ID}`)
    ) {
      // Paseo 0.21.1 sets role="button" directly on Markdown <img> (or its direct RNW
      // pressable image wrapper), so check ancestors for real links/buttons/code blocks
      // and allow single-image press wrappers without hijacking linked badges or UI buttons.
      const parentEl = targetEl.parentElement;
      const blockingAncestor = parentEl?.closest("a[href], button, [data-bccode]") ?? null;
      const roleBtnAncestor = parentEl?.closest('[role="button"]') ?? null;
      const isNonImageRoleButton = Boolean(
        roleBtnAncestor &&
          ((roleBtnAncestor.textContent ?? "").trim().length > 0 ||
            roleBtnAncestor.querySelectorAll("img").length !== 1),
      );
      if (!blockingAncestor && !isNonImageRoleButton) {
        const imgRect = targetEl.getBoundingClientRect();
        if (imgRect.width >= 28 && imgRect.height >= 28) {
          event.preventDefault();
          event.stopPropagation();
          event.stopImmediatePropagation?.();
          openImageLightbox(targetEl);
          return;
        }
      }
    }

    // Ignore when the user finished dragging a text selection
    const selection = win.getSelection?.();
    if (selection && !selection.isCollapsed && selection.toString().trim().length > 0) return;

    // 0. Quote attachment pill click: open directly inside Paseo's right-side preview panel
    // instead of launching an external browser (Cmd/Ctrl+Click still opens the loopback web viewer).
    // Covers composer pills, portaled overflow attachment lists/sheets (#12986/#13464), and sent user-message attachment lines.
    if (targetEl && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
      const anchorCard = targetEl.closest('a[href*="/q/"]');
      const anchorHref = anchorCard?.getAttribute("href")?.trim() ?? null;
      const isExactQuoteLink = Boolean(
        anchorHref && /^http:\/\/127\.0\.0\.1:\d+\/q\/[a-zA-Z0-9_-]+(?:[?#].*)?$/i.test(anchorHref),
      );
      const isAttachmentSummaryTrigger = Boolean(targetEl.closest('[data-testid="attachment-summary"]'));
      const composerRoot = targetEl.closest(COMPOSER_SELECTOR);
      const inComposerAttachments = Boolean(
        composerRoot && !targetEl.closest('textarea, input, [contenteditable="true"]'),
      );
      const attachmentListRoot = targetEl.closest(
        '[data-testid="attachment-list"], [data-testid="attachment-sheet"]',
      );
      const attachmentLineRoot = targetEl.closest('[data-testid="attachment-line"]');
      const inSentAttachments = Boolean(
        attachmentLineRoot && attachmentLineRoot.closest('[data-testid="user-message"]'),
      );
      const pluginPill = targetEl.closest('[data-testid="composer-plugin-resource-attachment-pill"]');
      const attachmentBoundary =
        attachmentListRoot ??
        (inSentAttachments ? attachmentLineRoot : null) ??
        (inComposerAttachments ? composerRoot : null) ??
        pluginPill?.parentElement ??
        null;
      const inAnyAttachmentSurface =
        !isAttachmentSummaryTrigger &&
        Boolean(
          inComposerAttachments || attachmentListRoot || inSentAttachments || pluginPill,
        );

      if (isExactQuoteLink || inAnyAttachmentSurface) {
        const actionBtn = targetEl.closest('button, [role="button"]');
        const actionLabel = actionBtn?.getAttribute("aria-label") ?? "";
        const isRemoveAction =
          Boolean(actionBtn) &&
          (/remove|delete|close|clear|移除|删除|关闭/i.test(actionLabel) ||
            ((actionBtn?.textContent ?? "").trim() === "" &&
              (actionBtn?.getBoundingClientRect().width ?? 99) <= 32));

        if (!isRemoveAction) {
          let quoteFilePath: string | null = null;
          if (isExactQuoteLink && anchorHref) {
            quoteFilePath = callbacks.resolveQuoteFilePath(anchorHref, null);
          }
          if (!quoteFilePath && inAnyAttachmentSurface) {
            let candidateCard: WebElement | null =
              anchorCard ??
              pluginPill ??
              targetEl.closest('button, [role="button"], [role="link"]');
            for (let depth = 0; candidateCard && depth < 4; depth += 1) {
              if (candidateCard === attachmentBoundary) break;
              const rawText = candidateCard.textContent ?? "";
              const ariaLabel = candidateCard.getAttribute("aria-label") ?? "";
              const combined = ariaLabel ? `${rawText} ${ariaLabel}` : rawText;
              if (combined.length > 0 && combined.length <= 360) {
                quoteFilePath = callbacks.resolveQuoteFilePath(
                  isExactQuoteLink ? anchorHref : null,
                  combined,
                );
                if (quoteFilePath) break;
              }
              candidateCard = candidateCard.parentElement;
            }
          }

          if (quoteFilePath) {
            event.preventDefault();
            event.stopPropagation();
            event.stopImmediatePropagation?.();
            const hint = collectDomContextHint(doc, win, targetEl);
            callbacks.onPreview(
              {
                rawPath: quoteFilePath,
                label: quoteFilePath.split(/[\\/]/).pop() || "quote.md",
                kind: "markdown",
              },
              hint,
            );
            return;
          }
        }
      }
    }

    // 1. Unified Priority A: File Dock chips (file links & recognized local code paths)
    const hit = findChipFromEvent(event);
    if (hit) {
      if (event.shiftKey) return;

      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation?.();

      const hint = collectDomContextHint(doc, win, hit.el);
      if (event.altKey) {
        closeFileHoverCard();
        callbacks.onReveal(hit.target, hint);
        return;
      }
      if (event.metaKey || event.ctrlKey) {
        closeFileHoverCard();
        callbacks.onOpenExternal(hit.target, hint);
        return;
      }

      switch (config.clickAction) {
        case "beside_editor":
          closeFileHoverCard();
          callbacks.onOpenBesideEditor(hit.target, hint);
          break;
        case "reveal":
          closeFileHoverCard();
          callbacks.onReveal(hit.target, hint);
          break;
        case "external":
          closeFileHoverCard();
          callbacks.onOpenExternal(hit.target, hint);
          break;
        case "preview":
        default:
          closeFileHoverCard();
          callbacks.onPreview(hit.target, hint);
          break;
      }
      return;
    }

    // 2. Unified Priority B: Inline Code Click-to-Copy (zero competition with File Dock)
    if (!config.inlineCopyEnabled) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey) return;

    const codeHit = findInlineCodeTarget(event.target);
    if (!codeHit) return;
    const chipAncestor = codeHit.element.closest('[data-pfd-chip="1"]');
    if (chipAncestor && extractTargetFromElement(chipAncestor, config.detectInlineCodePaths)) {
      return;
    }

    const rawText = (codeHit.element.textContent ?? "").trim();
    if (!rawText) return;

    const ariaLabel = (
      codeHit.element.getAttribute("aria-label") ??
      codeHit.element.closest('[role="link"][aria-label]')?.getAttribute("aria-label")
    )?.trim();

    const definiteLocalPath =
      codeHit.isRecognizedPath &&
      (isDefiniteLocalPath(rawText) || Boolean(ariaLabel && isDefiniteLocalPath(ariaLabel)));

    // When preserveLocalPaths is enabled (e.g. detectInlineCodePaths is off or Better Paseo path span),
    // left-click keeps opening definite local paths while Option+Click forces copy.
    if (definiteLocalPath && config.inlineCopyPreserveLocalPaths) {
      if (!event.altKey) return;
    } else if (event.altKey) {
      return;
    }

    if (config.inlineCopyScope === "recognized-only" && !codeHit.isRecognizedPath) {
      return;
    }

    // If Better Paseo middle-truncated a long definite local path, copy the full aria-label path.
    const text =
      definiteLocalPath && rawText.includes("…") && ariaLabel && isDefiniteLocalPath(ariaLabel)
        ? ariaLabel
        : rawText;

    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation?.();

    flashCopiedElement(codeHit.element);
    callbacks.onCopyInlineCode(text, resolveInlineCopyToastAnchor(codeHit.element));
  };

  const onContextMenu = (event: WebEvent) => {
    if (disposed) return;
    if (event.shiftKey) {
      releaseIframeShield();
      closeContextMenu();
      return;
    }
    const hit = findChipFromEvent(event);
    if (!hit) {
      releaseIframeShield();
      closeContextMenu();
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation?.();

    closeSelectionToolbar();
    closeFileHoverCard();
    openContextMenu(hit.target, hit.el, event.clientX ?? 120, event.clientY ?? 120);
  };

  const engageIframeShield = () => {
    if (activePreviewIframes.size > 0) {
      setIframePointerShield(true);
    }
  };

  const releaseIframeShield = () => {
    if (iframeShieldActive) {
      setIframePointerShield(false);
    }
  };

  const onPointerDown = (event: WebEvent) => {
    if (disposed) return;
    if (event.button === undefined || event.button === 0) {
      engageIframeShield();
      // Paseo v0.21.4 (#12323) & Cindy UI switch docked sidebar workspaces on mouse-down (`onPressIn`),
      // so sync the right Explorer sidebar on primary pointerdown in case pointer drag skips `click`.
      if (config.hideExplorerFilesTab || config.hideExplorerChangesTab) {
        const targetEl = resolveElementFromTarget(event.target);
        if (
          targetEl?.closest(
            '[data-testid^="sidebar-workspace-row-"], [data-cindy-hover-row="1"]',
          )
        ) {
          lastPointerExplorerSyncAt = Date.now();
          scheduleExplorerSync(50, true);
        }
      }
    }
  };

  const onPointerUpOrCancel = () => {
    releaseIframeShield();
  };

  const onVisibilityChange = () => {
    releaseIframeShield();
  };

  const onMouseDown = (event: WebEvent) => {
    if (disposed) return;
    if (event.button === undefined || event.button === 0) {
      engageIframeShield();
    }
    const el = resolveElementFromTarget(event.target);
    if (el?.closest(`#${SELECTION_TOOLBAR_ID}`) || el?.closest(`#${TABLE_TOOLBAR_ID}`)) return;
    if (el && !el.closest(`#${TRANSLATE_POPOVER_ID}`)) {
      closeTranslatePopover();
    }
    if (event.button === undefined || event.button === 0) {
      isPointerDown = true;
      if (
        config.tableEnhancementsEnabled &&
        el &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.shiftKey
      ) {
        const cell = el.closest("th, td");
        const table = cell?.closest(CHAT_TABLE_SELECTOR) ?? null;
        if (
          cell &&
          table &&
          !table.closest(EXCLUDED_ANCESTOR_SELECTOR) &&
          table.closest(CHAT_MARKDOWN_CONTAINER_SELECTOR)
        ) {
          const grid = parseTableGrid(table, win);
          const cellMap = buildCellCoordMap(grid);
          const coords = cellMap.get(cell) ?? findCellCoords(table, cell, grid);
          if (coords) {
            cellDragAnchor = { table, row: coords.row, col: coords.col };
            cellDragActive = false;
            cachedDragGrid = grid;
            cachedDragCellMap = cellMap;
            lastDragHoverCoord = { row: coords.row, col: coords.col };
          }
        } else if (selectedTable) {
          clearCellSelection(true);
        }
      }
    }
    closeSelectionToolbar();
  };

  const processMouseMove = () => {
    mouseMoveRafId = null;
    if (disposed) return;
    const target = pendingMouseMoveTarget;
    pendingMouseMoveTarget = null;
    const el = resolveElementFromTarget(target);
    if (!el) return;

    // File chip hover card (380ms dwell, single reused overlay)
    if (config.fileHoverCardEnabled && !isPointerDown && !cellDragActive) {
      if (el.closest(`#${FILE_HOVER_CARD_ID}`)) {
        if (hoverCardHideTimer !== null) {
          clearTimeout(hoverCardHideTimer);
          hoverCardHideTimer = null;
        }
      } else {
        const chipEl = el.closest('[data-pfd-chip="1"]');
        const chipTarget = chipEl
          ? extractTargetFromElement(chipEl, config.detectInlineCodePaths)
          : null;
        if (chipEl && chipTarget && !chipEl.closest(EXCLUDED_ANCESTOR_SELECTOR)) {
          if (hoverCardHideTimer !== null) {
            clearTimeout(hoverCardHideTimer);
            hoverCardHideTimer = null;
          }
          if (hoveredChipEl !== chipEl) {
            hoveredChipEl = chipEl;
            if (hoverCardShowTimer !== null) {
              clearTimeout(hoverCardShowTimer);
              hoverCardShowTimer = null;
            }
            hoverCardShowTimer = setTimeout(() => {
              hoverCardShowTimer = null;
              if (hoveredChipEl === chipEl) {
                openFileHoverCard(chipTarget, chipEl);
              }
            }, 380);
          }
        } else if (hoveredChipEl || hoverCardEl) {
          if (hoverCardShowTimer !== null) {
            clearTimeout(hoverCardShowTimer);
            hoverCardShowTimer = null;
          }
          if (hoverCardHideTimer === null) {
            hoverCardHideTimer = setTimeout(() => {
              hoverCardHideTimer = null;
              closeFileHoverCard();
            }, 220);
          }
        }
      }
    }

    if (!config.tableEnhancementsEnabled) return;

    // Active rectangular cell-range drag (only engages once pointer crosses into a second cell)
    if (isPointerDown && cellDragAnchor) {
      const cell = el.closest("th, td");
      const table = cell?.closest("table") ?? null;
      if (cell && table === cellDragAnchor.table) {
        const coords =
          cachedDragCellMap?.get(cell) ??
          findCellCoords(table, cell, cachedDragGrid ?? undefined);
        if (!coords) return;
        if (
          lastDragHoverCoord &&
          lastDragHoverCoord.row === coords.row &&
          lastDragHoverCoord.col === coords.col
        ) {
          return;
        }
        if (
          cellDragActive ||
          coords.row !== cellDragAnchor.row ||
          coords.col !== cellDragAnchor.col
        ) {
          lastDragHoverCoord = { row: coords.row, col: coords.col };
          cellDragActive = true;
          win.getSelection?.()?.removeAllRanges?.();
          closeSelectionToolbar();
          applyCellSelectionHighlights(
            table,
            {
              r0: cellDragAnchor.row,
              r1: coords.row,
              c0: cellDragAnchor.col,
              c1: coords.col,
            },
            cachedDragGrid ?? undefined,
          );
          hoveredTable = table;
          showTableToolbar(table);
        }
      }
      return;
    }

    if (el.closest(`#${TABLE_TOOLBAR_ID}`)) {
      if (tableHideTimer !== null) {
        clearTimeout(tableHideTimer);
        tableHideTimer = null;
      }
      return;
    }

    const table = el.closest(CHAT_TABLE_SELECTOR);
    if (
      table &&
      !table.closest(EXCLUDED_ANCESTOR_SELECTOR) &&
      table.closest(CHAT_MARKDOWN_CONTAINER_SELECTOR)
    ) {
      if (hoveredTable !== table || !tableToolbarEl || tableToolbarEl.isConnected === false) {
        hoveredTable = table;
        showTableToolbar(table);
      } else if (tableHideTimer !== null) {
        clearTimeout(tableHideTimer);
        tableHideTimer = null;
      }
    } else if (hoveredTable && !selectedTableBounds && tableHideTimer === null) {
      tableHideTimer = setTimeout(() => {
        tableHideTimer = null;
        if (!selectedTableBounds) closeTableToolbar();
      }, 200);
    }
  };

  const onMouseMove = (event: WebEvent) => {
    if (disposed) return;
    // Safety release: if mouse button was released off-window and mouseup was missed, restore iframe events.
    if (iframeShieldActive && activeDrag === null && event.buttons === 0) {
      releaseIframeShield();
    }
    if (!config.tableEnhancementsEnabled && !config.fileHoverCardEnabled) return;
    // Fast bailout when idle outside any markdown/chat table or file chip so sidebar/composer/header motion does zero DOM work.
    if (
      !hoveredTable &&
      !selectedTableBounds &&
      !cellDragActive &&
      !tableToolbarEl &&
      !hoveredChipEl &&
      !hoverCardEl
    ) {
      if (event.target === lastIdleMouseTarget) return;
      lastIdleMouseTarget = event.target;
      const el = resolveElementFromTarget(event.target);
      if (!el) return;
      const isFileChipHover =
        config.fileHoverCardEnabled && Boolean(el.closest('[data-pfd-chip="1"]'));
      const isTableHover =
        config.tableEnhancementsEnabled &&
        Boolean(el.closest(CHAT_RICH_CONTENT_SELECTOR) && el.closest("table"));
      if (!isFileChipHover && !isTableHover) return;
      lastIdleMouseTarget = null;
    } else {
      lastIdleMouseTarget = null;
    }
    pendingMouseMoveTarget = event.target;
    if (mouseMoveRafId !== null) return;
    if (typeof requestAnimationFrame === "function") {
      mouseMoveRafId = requestAnimationFrame(processMouseMove);
    } else {
      processMouseMove();
    }
  };

  const onDblClick = (event: WebEvent) => {
    if (disposed || !config.tableEnhancementsEnabled) return;
    const el = resolveElementFromTarget(event.target);
    const cell = el?.closest("th, td") ?? null;
    const table = cell?.closest(CHAT_TABLE_SELECTOR) ?? null;
    if (
      !cell ||
      !table ||
      table.closest(EXCLUDED_ANCESTOR_SELECTOR) ||
      !table.closest(CHAT_MARKDOWN_CONTAINER_SELECTOR)
    ) {
      return;
    }
    const grid = parseTableGrid(table, win);
    const coords = findCellCoords(table, cell, grid);
    if (!coords) return;
    event.preventDefault();
    win.getSelection?.()?.removeAllRanges?.();
    closeSelectionToolbar();
    if (selectedTable && selectedTable !== table) {
      clearCellSelection(false);
    }
    applyCellSelectionHighlights(
      table,
      {
        r0: coords.row,
        r1: coords.row,
        c0: coords.col,
        c1: coords.col,
      },
      grid,
    );
    hoveredTable = table;
    showTableToolbar(table);
  };

  const onMouseUp = (event: WebEvent) => {
    releaseIframeShield();
    if (disposed) return;
    isPointerDown = false;
    const finishedCellDrag = cellDragActive;
    clearTableDragCache();
    if (finishedCellDrag) return;
    if (typeof event.clientX === "number" && typeof event.clientY === "number") {
      lastMouseUpPos = { x: event.clientX, y: event.clientY };
    }
    if (event.button !== undefined && event.button !== 0) return;
    const el = resolveElementFromTarget(event.target);
    if (
      el?.closest(`#${SELECTION_TOOLBAR_ID}`) ||
      el?.closest(`#${CONTEXT_MENU_ID}`) ||
      el?.closest(`#${TRANSLATE_POPOVER_ID}`) ||
      el?.closest(`#${TABLE_TOOLBAR_ID}`) ||
      el?.closest(`#${IMAGE_LIGHTBOX_ID}`)
    ) {
      return;
    }
    scheduleSelectionCheck(30);
  };

  const onSelectionChange = () => {
    if (disposed || isPointerDown || !config.selectionQuoteToolbar) return;
    const sel = win.getSelection?.();
    const hasOpenBar = Boolean(doc.getElementById(SELECTION_TOOLBAR_ID));
    if ((!sel || sel.isCollapsed) && !hasOpenBar) return;
    scheduleSelectionCheck(110);
  };

  const onWindowBlur = () => {
    isPointerDown = false;
    releaseIframeShield();
    clearTableDragCache();
  };

  const onKeyUp = (event: WebEvent) => {
    if (disposed) return;
    if (event.key === "Escape") {
      closeSelectionToolbar();
      return;
    }
    if (event.shiftKey || event.metaKey || event.ctrlKey) {
      scheduleSelectionCheck(40);
    }
  };

  const onKeyDown = (event: WebEvent) => {
    if (event.key === "Escape") {
      if (doc.getElementById(IMAGE_LIGHTBOX_ID)) {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation?.();
        closeImageLightbox();
        return;
      }
      const hadOverlay = Boolean(
        doc.getElementById(CONTEXT_MENU_ID) ||
          doc.getElementById(FILE_HOVER_CARD_ID) ||
          doc.getElementById(SELECTION_TOOLBAR_ID) ||
          doc.getElementById(TRANSLATE_POPOVER_ID) ||
          selectedTableBounds !== null ||
          activeDrag !== null,
      );
      if (hadOverlay) {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation?.();
      }
      releaseIframeShield();
      activeDrag = null;
      if (activeDragEl) {
        removeAttrIfPresent(activeDragEl, "data-pfd-dragging");
        activeDragEl = null;
      }
      closeContextMenu();
      closeFileHoverCard();
      closeSelectionToolbar();
      closeTranslatePopover();
      clearCellSelection(true);
      escapeShieldOwners.clear();
      syncEscapeShield();
      clearDropVisuals();
      return;
    }

    // Sync right Explorer sidebar after native Cmd/Ctrl+E, Cmd/Ctrl+., or Ctrl+` toggle shortcuts
    if (
      (config.hideExplorerFilesTab || config.hideExplorerChangesTab) &&
      !event.altKey &&
      !event.shiftKey &&
      (((event.metaKey || event.ctrlKey) &&
        (event.key === "e" || event.key === "E" || event.key === ".")) ||
        (event.ctrlKey && !event.metaKey && event.key === "`"))
    ) {
      scheduleExplorerSync(60, true);
    }

    // Cmd+Shift+L (macOS) / Ctrl+Shift+L (Win/Linux): instant zero-miss quote of any active selection
    // Never hijack CodeMirror's native Mod+Shift+L (selectSelectionMatches) inside editable file editors.
    if (
      (event.metaKey || event.ctrlKey) &&
      event.shiftKey &&
      !event.altKey &&
      (event.key === "l" || event.key === "L")
    ) {
      const targetEl = resolveElementFromTarget(event.target);
      const insideCodeMirrorEditor = Boolean(
        targetEl?.closest?.('[data-testid="file-source-editor"], .cm-content, .cm-editor'),
      );
      if (!insideCodeMirrorEditor) {
        const ctx = readValidSelectionContext();
        if (ctx) {
          event.preventDefault();
          event.stopPropagation();
          event.stopImmediatePropagation?.();
          triggerQuoteFromSelection(ctx);
        }
      }
    }
  };

  const onDragStart = (event: WebEvent) => {
    if (disposed) return;
    const hit = findChipFromEvent(event);
    if (!hit) return;

    closeContextMenu();
    closeFileHoverCard();
    closeSelectionToolbar();
    engageIframeShield();
    activeDrag = hit.target;
    activeDragEl = hit.el;
    hit.el.setAttribute("data-pfd-dragging", "1");

    const dt = event.dataTransfer;
    if (dt) {
      dt.effectAllowed = "copy";
      try {
        dt.setData("application/x-paseo-file-dock", JSON.stringify(hit.target));
        dt.setData("text/plain", hit.target.rawPath);
      } catch {
        // Ignore restricted dataTransfer
      }

      // Create Antigravity-style crisp floating pill drag preview
      if (dt.setDragImage && doc.body) {
        const ghost = doc.createElement("div");
        markOverlayIgnored(ghost);
        const isDark = detectDarkSurface(hit.el);
        const accent = KIND_ACCENTS[hit.target.kind];
        ghost.style.position = "fixed";
        ghost.style.top = "-200px";
        ghost.style.left = "-200px";
        ghost.style.pointerEvents = "none";
        ghost.style.display = "inline-flex";
        ghost.style.setProperty("align-items", "center");
        ghost.style.setProperty("gap", "6px");
        ghost.style.setProperty("padding", "5px 11px");
        ghost.style.setProperty("border-radius", "8px");
        ghost.style.setProperty("font-size", "12.5px");
        ghost.style.setProperty("font-weight", "500");
        ghost.style.setProperty("font-family", 'var(--paseo-ui-font, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif)');
        ghost.style.backgroundColor = readThemeVar(win, doc, "--colors-surface1", isDark ? "#1f2937" : "#f5f3ec");
        ghost.style.color = readThemeVar(win, doc, "--colors-foreground", isDark ? "#f8fafc" : "#1e293b");
        ghost.style.border = `1px solid ${accent}`;
        ghost.style.setProperty("box-shadow", "0 6px 16px rgba(0, 0, 0, 0.18)");
        ghost.innerHTML = `${iconSvgForKind(hit.target.kind, accent)}<span>${escapeHtml(hit.target.label)}</span>`;
        doc.body.appendChild(ghost);
        dt.setDragImage(ghost, 18, 16);
        setTimeout(() => ghost.remove(), 0);
      }
    }
  };

  const onDragOverOrEnter = (event: WebEvent) => {
    if (disposed) return;

    const isInternalDrag = activeDrag !== null;
    const isExternalCandidate =
      !isInternalDrag && config.externalFinderDrop && hasExternalFilesType(event.dataTransfer);

    if (!isInternalDrag && !isExternalCandidate) return;

    const composerEl = findComposerAtPoint(doc, win, event.target, event.clientX, event.clientY);
    if (!composerEl) {
      clearDropVisuals();
      return;
    }

    if (isExternalCandidate) {
      // Inspect DataTransferItemList during dragover (Chromium keeps .files empty until drop)
      const items = event.dataTransfer?.items ? Array.from(event.dataTransfer.items) : [];
      const fileItems = items.filter((item) => item.kind === "file");
      if (fileItems.some((item) => (item.type ?? "").toLowerCase().startsWith("image/"))) {
        clearDropVisuals();
        return;
      }
      const files = event.dataTransfer?.files ? Array.from(event.dataTransfer.files) : [];
      if (files.some((f) => (f.type ?? "").toLowerCase().startsWith("image/"))) {
        clearDropVisuals();
        return;
      }
      // In Electron 44 without a getPathForFile bridge, do NOT intercept dragover or show
      // a misleading drop badge — let Paseo 0.21's native file upload handle the drop cleanly.
      if (!canResolveExternalDropOnDragOver(event.dataTransfer, win)) {
        clearDropVisuals();
        return;
      }
      if (fileItems.length === 0 && files.length === 0) {
        const types = event.dataTransfer?.types ? Array.from(event.dataTransfer.types) : [];
        if (!types.includes("text/uri-list")) {
          clearDropVisuals();
          return;
        }
      }
    }

    event.preventDefault();
    event.stopPropagation();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = "copy";
    }
    showDropVisuals(composerEl);
  };

  // Tracks synthetic empty drop events dispatched to reset Paseo v0.22+ FileDropZone
  // (`dragDepth.current = 0; isDragging.value = false`) without attaching duplicate files.
  const syntheticResetDropEvents = new WeakSet<object>();

  const createSyntheticResetDropEvent = (): object | null => {
    const g = globalThis as unknown as {
      DragEvent?: new (type: string, init?: { bubbles?: boolean; cancelable?: boolean }) => object;
      Event?: new (type: string, init?: { bubbles?: boolean; cancelable?: boolean }) => object;
    };
    try {
      if (typeof g.DragEvent === "function") {
        return new g.DragEvent("drop", { bubbles: true, cancelable: true });
      }
      if (typeof g.Event === "function") {
        return new g.Event("drop", { bubbles: true, cancelable: true });
      }
    } catch {
      try {
        if (typeof g.Event === "function") {
          return new g.Event("drop", { bubbles: true, cancelable: true });
        }
      } catch {
        // Ignore unavailable Event constructor
      }
    }
    return null;
  };

  const resetHostFileDropZone = (originEl: WebElement | null) => {
    const dispatchedHosts = new Set<WebElement>();
    const dispatchOn = (target: WebElement | null) => {
      if (!target || typeof target.dispatchEvent !== "function") return;
      if (dispatchedHosts.has(target)) return;
      dispatchedHosts.add(target);
      const ev = createSyntheticResetDropEvent();
      if (!ev) return;
      syntheticResetDropEvents.add(ev);
      try {
        target.dispatchEvent(ev);
      } catch {
        // Ignore synthetic dispatch errors
      }
    };

    if (originEl) {
      dispatchOn(originEl);
    }
    // Also reset any mounted FileDropZone host whose backdrop is outside originEl's ancestor chain.
    const backdrops = Array.from(doc.querySelectorAll('[data-testid="file-drop-backdrop"]'));
    for (const backdrop of backdrops) {
      const dropHost = backdrop.parentElement;
      if (!dropHost) continue;
      if (originEl && dropHost.contains?.(originEl)) continue;
      dispatchOn(dropHost);
    }
  };

  const onDrop = (event: WebEvent) => {
    if (syntheticResetDropEvents.has(event as unknown as object)) return;
    if (disposed) return;
    const composerEl = findComposerAtPoint(doc, win, event.target, event.clientX, event.clientY);

    if (activeDrag && composerEl) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation?.();

      const payload = activeDrag;
      activeDrag = null;
      activeDragEl?.removeAttribute("data-pfd-dragging");
      activeDragEl = null;
      releaseIframeShield();
      clearDropVisuals();
      resetHostFileDropZone(composerEl);

      composerEl.querySelector("textarea")?.focus?.();
      callbacks.onAttachToComposer(payload, undefined, collectDomContextHint(doc, win, composerEl));
      return;
    }

    if (
      !activeDrag &&
      config.externalFinderDrop &&
      composerEl &&
      hasExternalFilesType(event.dataTransfer)
    ) {
      const externalPaths = extractExternalFilePaths(event.dataTransfer, win);
      if (externalPaths && externalPaths.length > 0) {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation?.();
        clearDropVisuals();
        resetHostFileDropZone(composerEl);

        composerEl.querySelector("textarea")?.focus?.();
        const hint = collectDomContextHint(doc, win, composerEl);
        for (const p of externalPaths) {
          const name = p.split(/[\\/]/).pop() || p;
          callbacks.onAttachToComposer(
            {
              rawPath: p,
              label: name,
              kind: inferVisualKind(p),
            },
            undefined,
            hint,
          );
        }
        return;
      }
    }

    releaseIframeShield();
    clearDropVisuals();
  };

  const onDragLeave = (event: WebEvent) => {
    if (disposed) return;
    if (!activeDropComposer && !activeDrag) return;
    const related = resolveElementFromTarget(event.relatedTarget);
    if (!related) {
      // Do not cancel internal activeDrag on null relatedTarget (fires across nested/text boundaries);
      // only clear drop visuals if pointer actually left viewport bounds.
      const x = event.clientX;
      const y = event.clientY;
      const leftViewport =
        typeof x === "number" &&
        typeof y === "number" &&
        (x <= 0 || y <= 0 || x >= win.innerWidth || y >= win.innerHeight);
      if (leftViewport) {
        const leavingComposer = activeDropComposer;
        clearDropVisuals();
        if (leavingComposer) {
          resetHostFileDropZone(leavingComposer);
        }
        if (!activeDrag) {
          releaseIframeShield();
        }
      }
      return;
    }
    if (activeDropComposer) {
      const relatedComposer = related.closest(COMPOSER_SELECTOR);
      if (relatedComposer === activeDropComposer) {
        // Keep FileDropZone's dragDepth balanced when moving between composer children
        // whose dragenter events were intercepted by File Dock.
        event.stopPropagation();
      } else {
        clearDropVisuals();
      }
    }
  };

  const onDragEnd = () => {
    const prevComposer = activeDropComposer;
    activeDrag = null;
    activeDragEl?.removeAttribute("data-pfd-dragging");
    activeDragEl = null;
    releaseIframeShield();
    clearDropVisuals();
    if (prevComposer) {
      resetHostFileDropZone(prevComposer);
    }
  };

  const runWindowScrollOrResize = () => {
    scrollRafId = null;
    if (disposed) return;
    closeContextMenu();
    closeFileHoverCard();
    closeTranslatePopover();
    if (selectedTable && selectedTableBounds) {
      showTableToolbar(selectedTable);
    } else if (hoveredTable || tableToolbarEl) {
      closeTableToolbar();
    }
    // Temporarily hide selection toolbar while scrolling without destroying/recreating every frame,
    // then re-show smoothly once scroll settles if selection remains.
    const selBar = doc.getElementById(SELECTION_TOOLBAR_ID);
    if (selBar) {
      selBar.style.visibility = "hidden";
      selBar.style.pointerEvents = "none";
    }
    if (selectionTimer !== null) {
      clearTimeout(selectionTimer);
      selectionTimer = null;
    }
    if (scrollReshowTimer !== null) clearTimeout(scrollReshowTimer);
    if (!disposed && !isPointerDown && config.selectionQuoteToolbar) {
      scrollReshowTimer = setTimeout(() => {
        scrollReshowTimer = null;
        evaluateSelectionToolbar();
      }, 160);
    }
  };

  const onWindowScrollOrResize = (event?: WebEvent) => {
    if (disposed) return;
    // Never destroy our own translate popover or context menu when the user scrolls inside them!
    const targetEl = event ? resolveElementFromTarget(event.target) : null;
    if (
      targetEl &&
      (targetEl.closest(`#${TRANSLATE_POPOVER_ID}`) || targetEl.closest(`#${CONTEXT_MENU_ID}`))
    ) {
      return;
    }
    // Fast bailout when no overlay/table toolbar is open and there is no active text selection.
    const hasActiveOverlay = Boolean(
      doc.getElementById(CONTEXT_MENU_ID) ||
        doc.getElementById(FILE_HOVER_CARD_ID) ||
        doc.getElementById(TRANSLATE_POPOVER_ID) ||
        doc.getElementById(SELECTION_TOOLBAR_ID) ||
        selectedTable ||
        hoveredTable ||
        tableToolbarEl,
    );
    if (!hasActiveOverlay) {
      const sel = config.selectionQuoteToolbar ? win.getSelection?.() : null;
      if (!sel || sel.isCollapsed) return;
    }
    if (scrollRafId !== null) return;
    if (typeof requestAnimationFrame === "function") {
      scrollRafId = requestAnimationFrame(runWindowScrollOrResize);
    } else {
      runWindowScrollOrResize();
    }
  };

  let mouseMoveAttached = false;
  const syncMouseMoveListener = () => {
    const want = !disposed && (config.fileHoverCardEnabled || config.tableEnhancementsEnabled);
    if (want === mouseMoveAttached) return;
    if (want) {
      doc.addEventListener("mousemove", onMouseMove, true);
      mouseMoveAttached = true;
    } else {
      doc.removeEventListener("mousemove", onMouseMove, true);
      mouseMoveAttached = false;
      if (mouseMoveRafId !== null && typeof cancelAnimationFrame === "function") {
        cancelAnimationFrame(mouseMoveRafId);
      }
      mouseMoveRafId = null;
      pendingMouseMoveTarget = null;
      lastIdleMouseTarget = null;
    }
  };

  doc.addEventListener("pointerdown", onPointerDown, true);
  win.addEventListener("pointerup", onPointerUpOrCancel, true);
  win.addEventListener("pointercancel", onPointerUpOrCancel, true);
  doc.addEventListener("visibilitychange", onVisibilityChange, false);
  doc.addEventListener("mousedown", onMouseDown, true);
  syncMouseMoveListener();
  doc.addEventListener("dblclick", onDblClick, true);
  win.addEventListener("mouseup", onMouseUp, true);
  doc.addEventListener("selectionchange", onSelectionChange, false);
  win.addEventListener("blur", onWindowBlur, false);
  doc.addEventListener("keyup", onKeyUp, true);
  doc.addEventListener("click", onClick, true);
  doc.addEventListener("contextmenu", onContextMenu, true);
  win.addEventListener("keydown", onKeyDown, true);
  doc.addEventListener("dragstart", onDragStart, true);
  doc.addEventListener("dragenter", onDragOverOrEnter, true);
  doc.addEventListener("dragover", onDragOverOrEnter, true);
  doc.addEventListener("dragleave", onDragLeave, true);
  doc.addEventListener("drop", onDrop, true);
  doc.addEventListener("dragend", onDragEnd, true);
  const onRouteOrSessionNavigate = () => {
    lastObservedHref = win.location?.href ?? null;
    if (lightboxCleanup) {
      closeImageLightbox();
    }
    scheduleVisibleScan(false);
  };

  doc.addEventListener("scroll", onWindowScrollOrResize, { capture: true, passive: true });
  win.addEventListener("resize", onWindowScrollOrResize, false);
  win.addEventListener("popstate", onRouteOrSessionNavigate, false);
  win.addEventListener("hashchange", onRouteOrSessionNavigate, false);

  let observer: WebMutationObserver | null = null;
  if (typeof MutationObserver !== "undefined" && doc.body) {
    observer = new MutationObserver((records) => {
      if (disposed) return;

      const currentHref = win.location?.href ?? null;
      const routeChanged =
        currentHref !== null && lastObservedHref !== null && currentHref !== lastObservedHref;
      if (routeChanged) {
        lastObservedHref = currentHref;
      }

      if (lightboxCleanup) {
        const hrefChanged =
          lightboxOpenedHref !== null &&
          currentHref !== null &&
          currentHref !== lightboxOpenedHref;
        if (hrefChanged || lightboxSourceImg?.isConnected === false) {
          closeImageLightbox();
        }
      }

      if (routeChanged) {
        scheduleVisibleScan(false);
        return;
      }

      let hasRelevantMutation = false;
      let nonTerminalRecords = 0;
      let lastTerminalTarget: unknown = null;
      for (const rec of records) {
        if (rec.target === lastTerminalTarget) continue;
        const recEl = resolveElementFromTarget(rec.target);
        if (recEl && recEl.closest(TERMINAL_SURFACE_SELECTOR)) {
          lastTerminalTarget = rec.target;
          continue;
        }
        nonTerminalRecords += 1;
        if (isIgnoredMutationNode(rec.target)) continue;

        const hiddenDeck = recEl ? recEl.closest(DECK_SELECTOR) : null;
        if (hiddenDeck && isDeckHiddenFast(hiddenDeck)) {
          if (rec.type === "attributes" && recEl === hiddenDeck) {
            continue;
          }
          dirtyHiddenDecks.add(hiddenDeck);
          continue;
        }

        if (rec.type === "attributes") {
          const targetEl = recEl;
          if (targetEl && !isIgnoredMutationNode(targetEl)) {
            if (rec.attributeName === "aria-hidden" || rec.attributeName === "hidden") {
              if (targetEl.matches(DECK_SELECTOR) && !isDeckHiddenFast(targetEl)) {
                scheduleVisibleScan(false);
                if (config.hideExplorerFilesTab || config.hideExplorerChangesTab) {
                  scheduleExplorerSync(45, false);
                }
                continue;
              }
            }
            if (
              rec.attributeName === "aria-hidden" ||
              rec.attributeName === "aria-selected" ||
              rec.attributeName === "hidden"
            ) {
              if (
                (config.hideExplorerFilesTab || config.hideExplorerChangesTab) &&
                (targetEl.closest(EXPLORER_SELECTOR) ||
                  targetEl.querySelector(EXPLORER_SELECTOR))
              ) {
                scheduleExplorerSync(45, false);
              }
            } else {
              settledAnchorNodes.delete(targetEl);
              enqueueScanRoot(targetEl);
              hasRelevantMutation = true;
            }
          }
          continue;
        }

        if (rec.type === "childList") {
          const added = rec.addedNodes ? Array.from(rec.addedNodes) : [];
          let addedRelevant = false;
          for (const node of added) {
            if (isIgnoredMutationNode(node)) continue;
            if (isWebElement(node)) {
              enqueueScanRoot(node);
              addedRelevant = true;
              hasRelevantMutation = true;
            } else {
              const parentEl = resolveElementFromTarget(rec.target);
              if (
                parentEl &&
                parentEl !== doc.body &&
                !isIgnoredMutationNode(parentEl)
              ) {
                const relevantHost = parentEl.closest(
                  `code, span[data-pmono=""], a, [role="link"], ${EXPLORER_SELECTOR}`,
                );
                if (relevantHost) {
                  settledCodeNodes.delete(relevantHost);
                  settledAnchorNodes.delete(relevantHost);
                  enqueueScanRoot(relevantHost);
                  addedRelevant = true;
                  hasRelevantMutation = true;
                }
              }
            }
          }
          if (!addedRelevant && rec.removedNodes && rec.removedNodes.length > 0) {
            const targetEl = resolveElementFromTarget(rec.target);
            if (
              targetEl &&
              targetEl !== doc.body &&
              !isIgnoredMutationNode(targetEl)
            ) {
              const relevantHost = targetEl.closest(
                `code, span[data-pmono=""], a, [role="link"], ${EXPLORER_SELECTOR}`,
              );
              if (relevantHost) {
                settledCodeNodes.delete(relevantHost);
                settledAnchorNodes.delete(relevantHost);
                enqueueScanRoot(relevantHost);
                hasRelevantMutation = true;
              }
            }
          }
        }
      }

      if (nonTerminalRecords >= 24) {
        streamingBurstActive = true;
      }

      if (hasRelevantMutation) {
        scheduleScan(false);
      }
    });
    observer.observe(doc.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["href", "data-href", "aria-hidden", "aria-selected", "hidden"],
    });
  }

  // Defer initial visible-deck scan off the synchronous contribute() tick so sibling plugins
  // (e.g. themes) register without waiting on a document walk.
  if (typeof requestAnimationFrame === "function") {
    initialScanRafId = requestAnimationFrame(() => {
      initialScanRafId = null;
      if (!disposed) {
        scanVisibleContexts(false);
      }
    });
  } else {
    initialScanTimer = setTimeout(() => {
      initialScanTimer = null;
      if (!disposed) {
        scanVisibleContexts(false);
      }
    }, 0);
  }

  const bridge: FileDockWebBridge = {
    updateConfig(next: FileDockWebConfig) {
      config = next;
      currentConfigGen += 1;
      settledAnchorNodes = new WeakSet<WebElement>();
      settledCodeNodes = new WeakSet<WebElement>();
      if (!config.selectionQuoteToolbar) {
        closeSelectionToolbar();
        closeTranslatePopover();
      }
      if (!config.selectionTranslateEnabled) {
        closeTranslatePopover();
      }
      if (!config.fileHoverCardEnabled) {
        closeFileHoverCard();
      }
      if (!config.tableEnhancementsEnabled) {
        clearCellSelection(true);
      }
      if (!config.imageLightboxEnabled) {
        closeImageLightbox();
      }
      syncMouseMoveListener();
      syncInlineCopyAttributes();
      syncExplorerTabVisibility();
      scheduleVisibleScan(true);
    },
    syncExplorer() {
      scheduleExplorerSync(40, false);
    },
    syncVisible() {
      scheduleVisibleScan(false);
    },
    closeImageLightbox,
    dispose() {
      if (disposed) return;
      disposed = true;
      if (globalHost[WEB_BRIDGE_SINGLETON_KEY] === bridge) {
        delete globalHost[WEB_BRIDGE_SINGLETON_KEY];
      }
      if (scanTimer !== null) {
        clearTimeout(scanTimer);
        scanTimer = null;
      }
      if (initialScanRafId !== null && typeof cancelAnimationFrame === "function") {
        cancelAnimationFrame(initialScanRafId);
      }
      initialScanRafId = null;
      if (initialScanTimer !== null) {
        clearTimeout(initialScanTimer);
        initialScanTimer = null;
      }
      if (explorerSyncTimer !== null) {
        clearTimeout(explorerSyncTimer);
        explorerSyncTimer = null;
      }
      if (explorerFollowupTimer !== null) {
        clearTimeout(explorerFollowupTimer);
        explorerFollowupTimer = null;
      }
      if (mouseMoveRafId !== null && typeof cancelAnimationFrame === "function") {
        cancelAnimationFrame(mouseMoveRafId);
      }
      mouseMoveRafId = null;
      pendingMouseMoveTarget = null;
      lastIdleMouseTarget = null;
      if (scrollRafId !== null && typeof cancelAnimationFrame === "function") {
        cancelAnimationFrame(scrollRafId);
      }
      scrollRafId = null;
      pendingScanRoots.clear();
      pendingVisibleScan = false;
      pendingForceRescan = false;
      pendingExplorerSync = false;
      streamingBurstActive = false;

      observer?.disconnect();
      observer = null;

      doc.removeEventListener("pointerdown", onPointerDown, true);
      win.removeEventListener("pointerup", onPointerUpOrCancel, true);
      win.removeEventListener("pointercancel", onPointerUpOrCancel, true);
      doc.removeEventListener("visibilitychange", onVisibilityChange, false);
      doc.removeEventListener("mousedown", onMouseDown, true);
      syncMouseMoveListener();
      doc.removeEventListener("dblclick", onDblClick, true);
      win.removeEventListener("mouseup", onMouseUp, true);
      doc.removeEventListener("selectionchange", onSelectionChange, false);
      win.removeEventListener("blur", onWindowBlur, false);
      doc.removeEventListener("keyup", onKeyUp, true);
      doc.removeEventListener("click", onClick, true);
      doc.removeEventListener("contextmenu", onContextMenu, true);
      win.removeEventListener("keydown", onKeyDown, true);
      doc.removeEventListener("dragstart", onDragStart, true);
      doc.removeEventListener("dragenter", onDragOverOrEnter, true);
      doc.removeEventListener("dragover", onDragOverOrEnter, true);
      doc.removeEventListener("dragleave", onDragLeave, true);
      doc.removeEventListener("drop", onDrop, true);
      doc.removeEventListener("dragend", onDragEnd, true);
      doc.removeEventListener("scroll", onWindowScrollOrResize, { capture: true });
      win.removeEventListener("resize", onWindowScrollOrResize, false);
      win.removeEventListener("popstate", onRouteOrSessionNavigate, false);
      win.removeEventListener("hashchange", onRouteOrSessionNavigate, false);

      releaseIframeShield();
      activePreviewIframes.clear();
      closeContextMenu();
      closeFileHoverCard();
      closeSelectionToolbar();
      closeTranslatePopover();
      clearCellSelection(true);
      escapeShieldOwners.clear();
      syncEscapeShield();
      closeImageLightbox();
      clearDropVisuals();

      activeDrag = null;
      if (activeDragEl) {
        removeAttrIfPresent(activeDragEl, "data-pfd-dragging");
        activeDragEl = null;
      }
      hoveredTable = null;
      selectedTable = null;
      selectedTableBounds = null;
      lightboxSourceImg = null;
      lightboxOpenedHref = null;
      clearTableDragCache();

      removeAttrIfPresent(doc.documentElement, "data-pfd-hide-files");
      removeAttrIfPresent(doc.documentElement, "data-pfd-hide-changes");
      removeAttrIfPresent(doc.documentElement, "data-pfd-chip-style");
      removeAttrIfPresent(doc.documentElement, "data-pfd-icc");
      removeAttrIfPresent(doc.documentElement, "data-pfd-icc-scope");
      removeAttrIfPresent(doc.documentElement, "data-pfd-lightbox");
      for (const [el, timer] of copiedFlashTimers) {
        clearTimeout(timer);
        removeAttrIfPresent(el, "data-pfd-copied");
      }
      copiedFlashTimers.clear();
      clearCopyToastTimers();
      doc.getElementById(COPY_TOAST_ID)?.remove();

      const taggedTabs = Array.from(doc.querySelectorAll("[data-pfd-explorer-tab]"));
      for (const tab of taggedTabs) {
        removeAttrIfPresent(tab, "data-pfd-explorer-tab");
      }

      const draggingNodes = Array.from(doc.querySelectorAll('[data-pfd-dragging="1"]'));
      for (const node of draggingNodes) {
        removeAttrIfPresent(node, "data-pfd-dragging");
      }

      const chips = Array.from(doc.querySelectorAll('[data-pfd-chip="1"]'));
      for (const chip of chips) {
        undecorateElement(chip);
      }
      doc.getElementById(STYLE_ELEMENT_ID)?.remove();
    },
  };

  globalHost[WEB_BRIDGE_SINGLETON_KEY] = bridge;
  return bridge;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Mounts an embedded iframe / media / image element into a React Native Web <View testID={slotId} />.
 * Strictly gated on Platform.OS === "web"; returns a cleanup function.
 */
export function mountEmbeddedPreviewInSlot(
  slotTestId: string,
  url: string,
  kind: "html" | "pdf" | "video" | "audio" | "image",
  altText?: string,
): () => void {
  if (Platform.OS !== "web" || typeof document === "undefined") {
    return () => undefined;
  }
  const doc = document;
  let mountedNode: WebElement | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let cancelled = false;

  const attach = (attempt: number) => {
    if (cancelled) return;
    const host = doc.querySelector(`[data-testid="${slotTestId}"]`);
    if (!host) {
      if (attempt < 10) {
        retryTimer = setTimeout(() => attach(attempt + 1), 30);
      }
      return;
    }

    // Clear previous embedded child if any
    const prevFrame = host.querySelector('[data-pfd-frame="1"]');
    if (prevFrame) {
      activePreviewIframes.delete(prevFrame);
      prevFrame.remove();
    }

    if (kind === "html" || kind === "pdf") {
      const iframe = doc.createElement("iframe");
      iframe.setAttribute("data-pfd-frame", "1");
      markOverlayIgnored(iframe);
      iframe.src = url;
      if (kind === "html") {
        // Strict sandbox: omit allow-popups, allow-top-navigation, and allow-same-origin so
        // untrusted local HTML cannot exfiltrate via window.open or fetch('./sibling') and
        // separate local previews stay isolated from shared storage/cookies. Classic relative
        // <img>/<link>/<script src> subresources continue loading under the loopback server's CSP.
        iframe.setAttribute(
          "sandbox",
          "allow-scripts allow-forms allow-downloads allow-modals",
        );
      }
      iframe.style.width = "100%";
      iframe.style.height = "100%";
      iframe.style.border = "0";
      iframe.style.display = "block";
      iframe.style.backgroundColor = kind === "html" ? "#ffffff" : "transparent";
      iframe.style.pointerEvents = iframeShieldActive ? "none" : "";
      host.appendChild(iframe);
      activePreviewIframes.add(iframe);
      mountedNode = iframe;
      return;
    }

    const wrapper = doc.createElement("div");
    wrapper.setAttribute("data-pfd-frame", "1");
    markOverlayIgnored(wrapper);
    wrapper.style.width = "100%";
    wrapper.style.height = "100%";
    wrapper.style.display = "flex";
    wrapper.style.setProperty("align-items", "center");
    wrapper.style.setProperty("justify-content", "center");
    wrapper.style.setProperty("overflow", "auto");
    wrapper.style.setProperty("padding", "16px");
    wrapper.style.setProperty("box-sizing", "border-box");

    if (kind === "image") {
      const img = doc.createElement("img");
      img.src = url;
      img.alt = altText ?? "";
      img.style.setProperty("max-width", "100%");
      img.style.setProperty("max-height", "100%");
      img.style.setProperty("object-fit", "contain");
      img.style.setProperty("border-radius", "8px");
      img.style.setProperty("box-shadow", "0 4px 18px rgba(0, 0, 0, 0.14)");
      wrapper.appendChild(img);
    } else if (kind === "video") {
      const video = doc.createElement("video");
      video.src = url;
      video.controls = true;
      video.style.setProperty("max-width", "100%");
      video.style.setProperty("max-height", "100%");
      video.style.setProperty("border-radius", "8px");
      wrapper.appendChild(video);
    } else if (kind === "audio") {
      const audio = doc.createElement("audio");
      audio.src = url;
      audio.controls = true;
      audio.style.width = "100%";
      audio.style.setProperty("max-width", "420px");
      wrapper.appendChild(audio);
    }

    host.appendChild(wrapper);
    mountedNode = wrapper;
  };

  attach(0);

  return () => {
    cancelled = true;
    if (retryTimer !== null) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
    if (mountedNode) {
      activePreviewIframes.delete(mountedNode);
      mountedNode.style.pointerEvents = "";
      for (const media of Array.from(mountedNode.querySelectorAll("video, audio"))) {
        try {
          (media as unknown as { pause?: () => void }).pause?.();
          media.removeAttribute("src");
          (media as unknown as { load?: () => void }).load?.();
        } catch {
          // Ignore media cleanup errors.
        }
      }
      mountedNode.remove();
      mountedNode = null;
    }
  };
}
