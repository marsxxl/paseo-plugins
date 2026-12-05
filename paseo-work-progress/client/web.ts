import { Platform } from "react-native";

// Minimal structural web types kept strictly inside client/web.ts so tsconfig stays DOM-free.
interface WebRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface WebStyleDecl {
  getPropertyValue(name: string): string;
  getPropertyPriority?(name: string): string;
  setProperty(name: string, value: string, priority?: string): void;
  removeProperty(name: string): string;
}

interface WebClassList {
  contains?(token: string): boolean;
}

interface WebElement {
  nodeType: number;
  isConnected?: boolean;
  parentElement: WebElement | null;
  style: WebStyleDecl;
  className?: string;
  classList?: WebClassList;
  getBoundingClientRect(): WebRect;
  getAttribute(name: string): string | null;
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

interface WebDocument {
  head?: WebElement | null;
  body?: WebElement | null;
  documentElement?: WebElement | null;
  hidden?: boolean;
  visibilityState?: string;
  getElementById?(id: string): WebElement | null;
  createElement?(tagName: string): WebStyleElement;
  addEventListener?(type: string, listener: () => void): void;
  removeEventListener?(type: string, listener: () => void): void;
}

interface WebMutationObserver {
  observe(
    target: WebElement,
    options: { attributes?: boolean; attributeFilter?: string[] },
  ): void;
  disconnect(): void;
  takeRecords?(): unknown[];
}

interface WebGlobal {
  innerWidth?: number;
  innerHeight?: number;
  document?: WebDocument;
  MutationObserver?: new (callback: () => void) => WebMutationObserver;
  getComputedStyle?: (el: WebElement) => {
    position: string;
    visibility?: string;
    display?: string;
    opacity?: string;
    borderTopWidth?: string;
    borderRadius?: string;
    backgroundColor?: string;
  };
  requestAnimationFrame?: (cb: () => void) => number;
  cancelAnimationFrame?: (id: number) => void;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

interface SavedStyles {
  visibility: string;
  visibilityPriority: string;
  opacity: string;
  opacityPriority: string;
  pointerEvents: string;
  pointerEventsPriority: string;
}

interface PopoverInstance {
  id: number;
  node: WebElement;
  container: WebElement | null;
  hidden: boolean;
  saved: SavedStyles | null;
  observer: WebMutationObserver | null;
  observedTarget: WebElement | null;
}

const SPINNER_STYLE_ID = "pwp-spinner-styles";
const HIDDEN_ROOT_ATTR = "data-pwp-hidden";
const SPINNER_CSS =
  "@keyframes pwp-spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}" +
  '[data-pwp-spin="1"],[data-pwpspin="1"]{animation:pwp-spin 950ms linear infinite;will-change:transform}' +
  `:root[${HIDDEN_ROOT_ATTR}="1"] [data-pwp-spin="1"],:root[${HIDDEN_ROOT_ATTR}="1"] [data-pwpspin="1"]{animation-play-state:paused;will-change:auto}` +
  "@media (prefers-reduced-motion: reduce){[data-pwp-spin=\"1\"],[data-pwpspin=\"1\"]{animation:none;will-change:auto}}";

const groups = new Map<string, Set<PopoverInstance>>();
const pendingReconcileRafs = new Map<string, number>();
const activeDisposers = new Set<() => void>();
let spinnerVisibilityCleanup: (() => void) | null = null;
let nextInstanceId = 1;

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

function getWebGlobal(): WebGlobal | null {
  if (Platform.OS !== "web") return null;
  const g = globalThis as unknown as WebGlobal | undefined;
  if (!g?.document?.body || typeof g.getComputedStyle !== "function") return null;
  return g;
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

function isWebElement(value: unknown): value is WebElement {
  return (
    Boolean(value) &&
    typeof value === "object" &&
    (value as { nodeType?: number }).nodeType === 1 &&
    typeof (value as { getBoundingClientRect?: unknown }).getBoundingClientRect === "function"
  );
}

function isTopLeftGhostOrigin(rect: WebRect): boolean {
  return rect.left <= 44 && rect.top <= 44;
}

function isPopoverSized(rect: WebRect, vw: number, vh: number): boolean {
  // Never grab a full-viewport portal backdrop or root pane.
  if (rect.width >= vw - 16 && rect.height >= vh - 16) {
    return false;
  }
  const maxWidth = Math.min(760, vw * 0.94);
  const maxHeight = vh * 0.92;
  return (
    rect.width >= 100 &&
    rect.height >= 56 &&
    rect.width <= maxWidth &&
    rect.height <= maxHeight
  );
}

/**
 * Walk upward from an element inside a popover to the outermost tight floating popover shell
 * (never jumping out to a workspace pane, sidebar, full-viewport backdrop, or document.body).
 */
function findPopoverContainer(g: WebGlobal, rootEl: WebElement): WebElement | null {
  const body = g.document?.body ?? null;
  const docEl = g.document?.documentElement ?? null;
  const vw = g.innerWidth && g.innerWidth > 0 ? g.innerWidth : 1440;
  const vh = g.innerHeight && g.innerHeight > 0 ? g.innerHeight : 900;

  let best: WebElement | null = null;
  let bestRect: WebRect | null = null;
  let tightShellFallback: WebElement | null = null;
  const rootRect = rootEl.getBoundingClientRect();
  let cur: WebElement | null = rootEl;
  let depth = 0;

  while (cur && cur !== body && cur !== docEl && depth < 18) {
    depth += 1;
    const rect = cur.getBoundingClientRect();
    const cs = g.getComputedStyle!(cur);
    const isFloating =
      cs.position === "fixed" ||
      cs.position === "absolute" ||
      cur.getAttribute("role") === "dialog" ||
      cur.getAttribute("data-popover") === "true" ||
      cur.getAttribute("data-ts-part") === "plugin-popover";

    if (isFloating && isPopoverSized(rect, vw, vh)) {
      if (!bestRect) {
        best = cur;
        bestRect = rect;
      } else if (
        rect.width <= bestRect.width + 48 &&
        rect.height <= bestRect.height + 48
      ) {
        best = cur;
        bestRect = rect;
      } else {
        // Reached a significantly larger ancestor container; stop expanding.
        break;
      }
    } else if (
      !best &&
      depth <= 6 &&
      cur !== rootEl &&
      isPopoverSized(rect, vw, vh) &&
      rootRect.width >= 100 &&
      rect.width <= rootRect.width + 64 &&
      rect.height <= rootRect.height + 64
    ) {
      const borderW = Number.parseFloat(cs.borderTopWidth ?? "0");
      const radius = Number.parseFloat(cs.borderRadius ?? "0");
      if (borderW >= 1 && radius >= 8) {
        tightShellFallback = cur;
      }
    }
    cur = cur.parentElement;
  }

  return best ?? tightShellFallback;
}

function isHiddenApplied(target: WebElement): boolean {
  const priority = (prop: string) => target.style.getPropertyPriority?.(prop) ?? "important";
  return (
    target.style.getPropertyValue("visibility") === "hidden" &&
    priority("visibility") === "important" &&
    target.style.getPropertyValue("opacity") === "0" &&
    priority("opacity") === "important" &&
    target.style.getPropertyValue("pointer-events") === "none" &&
    priority("pointer-events") === "important"
  );
}

function readSavedStyles(target: WebElement): SavedStyles {
  return {
    visibility: target.style.getPropertyValue("visibility"),
    visibilityPriority: target.style.getPropertyPriority?.("visibility") ?? "",
    opacity: target.style.getPropertyValue("opacity"),
    opacityPriority: target.style.getPropertyPriority?.("opacity") ?? "",
    pointerEvents: target.style.getPropertyValue("pointer-events"),
    pointerEventsPriority: target.style.getPropertyPriority?.("pointer-events") ?? "",
  };
}

function applyHidden(target: WebElement): void {
  target.style.setProperty("visibility", "hidden", "important");
  target.style.setProperty("opacity", "0", "important");
  target.style.setProperty("pointer-events", "none", "important");
}

function restoreHidden(target: WebElement, saved: SavedStyles | null): void {
  if (saved) {
    if (saved.visibility) {
      target.style.setProperty("visibility", saved.visibility, saved.visibilityPriority);
    } else {
      target.style.removeProperty("visibility");
    }
    if (saved.opacity) {
      target.style.setProperty("opacity", saved.opacity, saved.opacityPriority);
    } else {
      target.style.removeProperty("opacity");
    }
    if (saved.pointerEvents) {
      target.style.setProperty("pointer-events", saved.pointerEvents, saved.pointerEventsPriority);
    } else {
      target.style.removeProperty("pointer-events");
    }
  } else {
    target.style.removeProperty("visibility");
    target.style.removeProperty("opacity");
    target.style.removeProperty("pointer-events");
  }
}

function setGhostHidden(inst: PopoverInstance, hide: boolean): void {
  const target = inst.container ?? inst.node;
  if (hide) {
    if (inst.hidden) {
      // Re-enforce if Paseo's host popover wrapper overwrote inline styles during a live update.
      if (!isHiddenApplied(target)) {
        applyHidden(target);
        inst.observer?.takeRecords?.();
      }
      return;
    }
    inst.saved = readSavedStyles(target);
    applyHidden(target);
    inst.observer?.takeRecords?.();
    inst.hidden = true;
  } else {
    if (!inst.hidden) return;
    restoreHidden(target, inst.saved);
    inst.observer?.takeRecords?.();
    inst.saved = null;
    inst.hidden = false;
  }
}

function detachObserver(inst: PopoverInstance): void {
  if (inst.observer) {
    inst.observer.disconnect();
    inst.observer = null;
  }
  inst.observedTarget = null;
}

function cancelScheduledReconcile(g: WebGlobal | null, groupKey: string): void {
  const rafId = pendingReconcileRafs.get(groupKey);
  if (rafId !== undefined) {
    pendingReconcileRafs.delete(groupKey);
    g?.cancelAnimationFrame?.(rafId);
  }
}

function scheduleReconcileGroup(g: WebGlobal, groupKey: string): void {
  if (typeof g.requestAnimationFrame !== "function") {
    reconcileGroup(g, groupKey);
    return;
  }
  if (pendingReconcileRafs.has(groupKey)) {
    return;
  }
  const rafId = g.requestAnimationFrame(() => {
    pendingReconcileRafs.delete(groupKey);
    reconcileGroup(g, groupKey);
  });
  pendingReconcileRafs.set(groupKey, rafId);
}

function syncObserver(
  g: WebGlobal,
  groupKey: string,
  inst: PopoverInstance,
  shouldWatch: boolean,
): void {
  const target = inst.container ?? inst.node;
  if (!shouldWatch || typeof g.MutationObserver !== "function") {
    detachObserver(inst);
    return;
  }
  if (inst.observer && inst.observedTarget === target) {
    return;
  }
  detachObserver(inst);
  const observer = new g.MutationObserver(() => {
    scheduleReconcileGroup(g, groupKey);
  });
  observer.observe(target, { attributes: true, attributeFilter: ["style"] });
  inst.observer = observer;
  inst.observedTarget = target;
}

function reconcileGroup(g: WebGlobal, groupKey: string): void {
  const set = groups.get(groupKey);
  if (!set || set.size === 0) return;

  const live: PopoverInstance[] = [];
  for (const inst of [...set]) {
    if (inst.node.isConnected === false) {
      detachObserver(inst);
      setGhostHidden(inst, false);
      set.delete(inst);
      continue;
    }
    live.push(inst);
  }

  if (set.size === 0) {
    groups.delete(groupKey);
    cancelScheduledReconcile(g, groupKey);
    return;
  }

  if (live.length <= 1) {
    for (const inst of live) {
      setGhostHidden(inst, false);
      syncObserver(g, groupKey, inst, false);
    }
    return;
  }

  const measured = live.map((inst) => {
    const container = findPopoverContainer(g, inst.node) ?? inst.node;
    if (inst.container && inst.container !== container && inst.hidden) {
      setGhostHidden(inst, false);
    }
    inst.container = container;
    const rect = container.getBoundingClientRect();
    return {
      inst,
      rect,
      isGhostOrigin: isTopLeftGhostOrigin(rect),
    };
  });

  // Only hide genuine top-left (<=44, <=44) ghost-origin popovers when at least one
  // anchored popover exists so legitimate split-pane dual popovers remain visible.
  const anchored = measured.filter((m) => !m.isGhostOrigin);
  if (anchored.length > 0) {
    const hasGhost = anchored.length < measured.length;
    for (const m of measured) {
      setGhostHidden(m.inst, m.isGhostOrigin);
      syncObserver(g, groupKey, m.inst, hasGhost);
    }
    return;
  }

  const winner = measured[measured.length - 1]!.inst;
  for (const m of measured) {
    setGhostHidden(m.inst, m.inst !== winner);
    syncObserver(g, groupKey, m.inst, true);
  }
}

/**
 * Per-popover pre-paint guard for composer pill popovers on Paseo Desktop/Web.
 * Prevents duplicate ghost popovers mounted at the top-left (0, 0) fallback origin
 * from appearing alongside the properly anchored popover. No-op on native iOS/Android.
 */
export function guardDuplicatePopover(groupKey: string, hostNode: unknown): () => void {
  const g = getWebGlobal();
  if (!g || !isWebElement(hostNode)) {
    return () => {};
  }

  const inst: PopoverInstance = {
    id: nextInstanceId++,
    node: hostNode,
    container: null,
    hidden: false,
    saved: null,
    observer: null,
    observedTarget: null,
  };

  let set = groups.get(groupKey);
  if (!set) {
    set = new Set();
    groups.set(groupKey, set);
  }
  set.add(inst);

  const releaseInstance = () => {
    detachObserver(inst);
    setGhostHidden(inst, false);
    const cur = groups.get(groupKey);
    if (cur) {
      cur.delete(inst);
      if (cur.size === 0) {
        groups.delete(groupKey);
        cancelScheduledReconcile(g, groupKey);
      } else {
        reconcileGroup(g, groupKey);
      }
    }
  };

  let disposed = false;
  const run = () => {
    if (!disposed) reconcileGroup(g, groupKey);
  };

  run();

  // Fast path on Paseo 0.19.0+ (#11748): when <= 1 live popover exists and it is already
  // validly anchored, skip attaching the extra resize listener and cascading delayed timers.
  // If a second popover joins the group later, its guard sets up full reconciliation.
  const currentSet = groups.get(groupKey);
  if (!currentSet || currentSet.size <= 1) {
    const container = findPopoverContainer(g, hostNode) ?? hostNode;
    inst.container = container;
    if (!isTopLeftGhostOrigin(container.getBoundingClientRect())) {
      const dispose = () => {
        if (disposed) return;
        disposed = true;
        activeDisposers.delete(dispose);
        releaseInstance();
      };
      activeDisposers.add(dispose);
      return dispose;
    }
  }

  void Promise.resolve().then(run);
  const raf1 = g.requestAnimationFrame ? g.requestAnimationFrame(run) : null;
  let raf2: number | null = null;
  let raf2Inner: number | null = null;
  if (g.requestAnimationFrame) {
    raf2 = g.requestAnimationFrame(() => {
      if (!disposed && g.requestAnimationFrame) {
        raf2Inner = g.requestAnimationFrame(run);
      }
    });
  }
  const t1 = setTimeout(run, 45);
  const t2 = setTimeout(run, 140);
  const t3 = setTimeout(run, 300);
  g.addEventListener?.("resize", run);

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    activeDisposers.delete(dispose);
    clearTimeout(t1);
    clearTimeout(t2);
    clearTimeout(t3);
    if (raf1 !== null && g.cancelAnimationFrame) g.cancelAnimationFrame(raf1);
    if (raf2 !== null && g.cancelAnimationFrame) g.cancelAnimationFrame(raf2);
    if (raf2Inner !== null && g.cancelAnimationFrame) g.cancelAnimationFrame(raf2Inner);
    g.removeEventListener?.("resize", run);
    releaseInstance();
  };

  activeDisposers.add(dispose);
  return dispose;
}

/**
 * Releases all active popover guards, pending animation frames, MutationObservers,
 * and removes the injected #pwp-spinner-styles tag on plugin unload / hot reload.
 */
export function disposeAllPopoverGuards(): void {
  const g = getWebGlobal();
  for (const dispose of [...activeDisposers]) {
    try {
      dispose();
    } catch {
      // Ignore individual guard disposal errors.
    }
  }
  activeDisposers.clear();

  for (const [groupKey, set] of [...groups.entries()]) {
    cancelScheduledReconcile(g, groupKey);
    for (const inst of set) {
      detachObserver(inst);
      setGhostHidden(inst, false);
    }
  }
  groups.clear();

  for (const [groupKey] of [...pendingReconcileRafs.entries()]) {
    cancelScheduledReconcile(g, groupKey);
  }
  pendingReconcileRafs.clear();

  removeSpinnerStyles();
}
