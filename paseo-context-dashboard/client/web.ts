import { Platform } from "react-native";
import type { TrackedProvider } from "../shared/contracts.js";
import { DashboardSettingsSchema, type DashboardSettings } from "../shared/settings.js";
import type { ReceiptBgPreset, ReceiptRenderModel } from "./receipt-presets.js";

interface WebStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

declare const localStorage: WebStorage | undefined;

export interface CachedPillSummary {
  speedVal: number | null;
  speedEstimated: boolean;
  totalTokens: number;
  cacheHitRatePct: number | null;
  ctxUsedPct: number;
  ctxCompacted: boolean;
  quotaAvailable: boolean;
  quotaFiveRem: number | null;
  quotaWeekRem: number | null;
  primaryWindowLabel?: string | null;
  balanceSummary?: string | null;
  savedAtMs: number;
}

const PREFS_CACHE_KEY = "paseo-context-dashboard:prefs-v1";
const PILL_SUMMARY_CACHE_KEY = "paseo-context-dashboard:pills-v1";
const MAX_CACHED_PILL_SUMMARIES = 60;
const PILL_SUMMARY_TTL_MS = 14 * 24 * 60 * 60_000;

function asFiniteOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function readCachedDashboardPrefs(): DashboardSettings | null {
  if (Platform.OS !== "web" || typeof localStorage === "undefined") {
    return null;
  }
  try {
    const raw = localStorage.getItem(PREFS_CACHE_KEY);
    if (!raw) return null;
    const parsed = DashboardSettingsSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function writeCachedDashboardPrefs(prefs: DashboardSettings): void {
  if (Platform.OS !== "web" || typeof localStorage === "undefined") {
    return;
  }
  try {
    const serialized = JSON.stringify(prefs);
    if (localStorage.getItem(PREFS_CACHE_KEY) === serialized) return;
    localStorage.setItem(PREFS_CACHE_KEY, serialized);
  } catch {
    // Ignore storage quota or restricted-context errors.
  }
}

export function readCachedPillSummaries(): Map<string, CachedPillSummary> {
  const out = new Map<string, CachedPillSummary>();
  if (Platform.OS !== "web" || typeof localStorage === "undefined") {
    return out;
  }
  try {
    const raw = localStorage.getItem(PILL_SUMMARY_CACHE_KEY);
    if (!raw) return out;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return out;
    const now = Date.now();
    const valid: Array<[string, CachedPillSummary]> = [];
    for (const [agentId, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!agentId || !value || typeof value !== "object" || Array.isArray(value)) continue;
      const rec = value as Record<string, unknown>;
      const savedAtMs = asFiniteOrNull(rec.savedAtMs);
      if (savedAtMs === null || savedAtMs < 0 || now - savedAtMs > PILL_SUMMARY_TTL_MS) continue;
      const totalTokens = asFiniteOrNull(rec.totalTokens);
      const ctxUsedPct = asFiniteOrNull(rec.ctxUsedPct);
      if (totalTokens === null || totalTokens < 0 || ctxUsedPct === null || ctxUsedPct < 0) continue;
      valid.push([
        agentId,
        {
          speedVal: asFiniteOrNull(rec.speedVal),
          speedEstimated: rec.speedEstimated === true,
          totalTokens,
          cacheHitRatePct: asFiniteOrNull(rec.cacheHitRatePct),
          ctxUsedPct: Math.min(100, ctxUsedPct),
          ctxCompacted: rec.ctxCompacted === true,
          quotaAvailable: rec.quotaAvailable === true,
          quotaFiveRem: asFiniteOrNull(rec.quotaFiveRem),
          quotaWeekRem: asFiniteOrNull(rec.quotaWeekRem),
          ...(typeof rec.primaryWindowLabel === "string"
            ? { primaryWindowLabel: rec.primaryWindowLabel.trim() || null }
            : rec.primaryWindowLabel === null
              ? { primaryWindowLabel: null }
              : {}),
          ...(typeof rec.balanceSummary === "string"
            ? { balanceSummary: rec.balanceSummary.trim() || null }
            : rec.balanceSummary === null
              ? { balanceSummary: null }
              : {}),
          savedAtMs,
        },
      ]);
    }
    valid.sort((a, b) => b[1].savedAtMs - a[1].savedAtMs);
    // Insert oldest-first so Map iteration order matches LRU eviction (oldest key first).
    for (const [agentId, entry] of valid.slice(0, MAX_CACHED_PILL_SUMMARIES).reverse()) {
      out.set(agentId, entry);
    }
  } catch {
    // Ignore corrupt cache or restricted-context errors.
  }
  return out;
}

export function writeCachedPillSummaries(entries: ReadonlyMap<string, CachedPillSummary>): void {
  if (Platform.OS !== "web" || typeof localStorage === "undefined") {
    return;
  }
  try {
    const now = Date.now();
    const ranked = [...entries.entries()]
      .filter(([, entry]) => now - entry.savedAtMs <= PILL_SUMMARY_TTL_MS)
      .sort((a, b) => b[1].savedAtMs - a[1].savedAtMs)
      .slice(0, MAX_CACHED_PILL_SUMMARIES);
    const payload: Record<string, CachedPillSummary> = {};
    for (const [agentId, entry] of ranked) {
      payload[agentId] = entry;
    }
    const serialized = JSON.stringify(payload);
    if (localStorage.getItem(PILL_SUMMARY_CACHE_KEY) === serialized) return;
    localStorage.setItem(PILL_SUMMARY_CACHE_KEY, serialized);
  } catch {
    // Ignore storage quota or restricted-context errors.
  }
}

// Minimal structural web types so tsconfig never needs "DOM".
interface WebElement {
  className?: string;
  getAttribute(name: string): string | null;
}

interface WebDocument {
  body?: WebElement | null;
  documentElement?: WebElement | null;
}

interface WebGlobal {
  document?: WebDocument;
  getComputedStyle?: (el: WebElement) => {
    backgroundColor?: string;
    colorScheme?: string;
  };
}

function getWebGlobal(): WebGlobal | null {
  if (Platform.OS !== "web") return null;
  const g = globalThis as unknown as WebGlobal | undefined;
  if (!g?.document?.body || typeof g.getComputedStyle !== "function") return null;
  return g;
}

export function isWebDocumentDark(): boolean | null {
  const g = getWebGlobal();
  if (!g?.document) return null;
  const docEl = g.document.documentElement ?? null;
  const body = g.document.body ?? null;

  for (const el of [docEl, body]) {
    if (!el) continue;
    const dataTheme = (el.getAttribute("data-theme") ?? "").toLowerCase();
    if (dataTheme.includes("dark")) return true;
    if (dataTheme.includes("light")) return false;
    const cls = typeof el.className === "string" ? el.className : "";
    if (/\b(?:dark|darkZinc|darkMidnight|darkClaude|darkGhostty|darkNikus|darkPureBlack|pluginDark)\b/i.test(cls)) {
      return true;
    }
    if (/\b(?:light|pluginLight)\b/i.test(cls)) return false;
  }

  for (const el of [body, docEl]) {
    if (!el || !g.getComputedStyle) continue;
    const cs = g.getComputedStyle(el);
    const bg = cs.backgroundColor ?? "";
    const rgb = bg.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?/);
    if (rgb) {
      const alpha = rgb[4] !== undefined ? Number(rgb[4]) : 1;
      if (Number.isFinite(alpha) && alpha > 0.05) {
        const lum = (0.299 * Number(rgb[1]) + 0.587 * Number(rgb[2]) + 0.114 * Number(rgb[3])) / 255;
        if (Number.isFinite(lum)) return lum < 0.48;
      }
    }
    if (cs.colorScheme === "dark") return true;
    if (cs.colorScheme === "light") return false;
  }

  return null;
}

// ---------------------------------------------------------------------------
// Pure-Vector @2x HTML5 Canvas Receipt PNG Renderer, Clipboard & File Picker
// Strictly web/Electron-only (no-op fallback on native mobile).
// ---------------------------------------------------------------------------

interface WebCanvasGradient {
  addColorStop(offset: number, color: string): void;
}

interface WebCanvas2D {
  save(): void;
  restore(): void;
  scale(x: number, y: number): void;
  translate(x: number, y: number): void;
  rotate(angle: number): void;
  beginPath(): void;
  closePath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  arc(x: number, y: number, r: number, start: number, end: number): void;
  rect(x: number, y: number, w: number, h: number): void;
  quadraticCurveTo(cpx: number, cpy: number, x: number, y: number): void;
  clip(): void;
  fill(): void;
  stroke(): void;
  fillRect(x: number, y: number, w: number, h: number): void;
  strokeRect(x: number, y: number, w: number, h: number): void;
  clearRect(x: number, y: number, w: number, h: number): void;
  setLineDash(segments: number[]): void;
  fillText(text: string, x: number, y: number): void;
  measureText(text: string): { width: number };
  createLinearGradient(x0: number, y0: number, x1: number, y1: number): WebCanvasGradient;
  createRadialGradient(x0: number, y0: number, r0: number, x1: number, y1: number, r1: number): WebCanvasGradient;
  drawImage(img: unknown, sx: number, sy: number, sw: number, sh: number, dx: number, dy: number, dw: number, dh: number): void;
  fillStyle: string | WebCanvasGradient;
  strokeStyle: string | WebCanvasGradient;
  lineWidth: number;
  lineCap: string;
  lineJoin: string;
  font: string;
  textAlign: string;
  textBaseline: string;
  globalAlpha: number;
  shadowColor: string;
  shadowBlur: number;
  shadowOffsetX: number;
  shadowOffsetY: number;
}

interface WebCanvasElement {
  width: number;
  height: number;
  getContext(id: "2d"): WebCanvas2D | null;
  toDataURL(type?: string, quality?: number): string;
  toBlob?: (cb: (blob: unknown) => void, type?: string) => void;
}

interface WebImageElement {
  naturalWidth: number;
  naturalHeight: number;
  onload: (() => void) | null;
  onerror: (() => void) | null;
  src: string;
}

interface WebDomFull {
  document?: {
    createElement?: (tag: string) => unknown;
    body?: { appendChild?: (el: unknown) => void; removeChild?: (el: unknown) => void } | null;
  };
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
  Image?: new () => WebImageElement;
  navigator?: {
    clipboard?: {
      write?: (items: unknown[]) => Promise<void>;
    };
  };
  ClipboardItem?: new (items: Record<string, unknown>) => unknown;
  FileReader?: new () => {
    result: unknown;
    onload: (() => void) | null;
    onerror: (() => void) | null;
    readAsDataURL(file: unknown): void;
  };
  URL?: {
    createObjectURL?: (obj: unknown) => string;
    revokeObjectURL?: (url: string) => void;
  };
}

function getDomFull(): WebDomFull | null {
  if (Platform.OS !== "web") return null;
  const g = globalThis as unknown as WebDomFull | undefined;
  if (!g?.document?.createElement) return null;
  return g;
}

function drawRoundedRectPath(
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

function drawSerratedReceiptPath(
  ctx: WebCanvas2D,
  x: number,
  y: number,
  w: number,
  h: number,
  toothW = 10,
  toothH = 5.5,
): void {
  const teeth = Math.max(8, Math.round(w / toothW));
  const step = w / teeth;
  ctx.beginPath();
  ctx.moveTo(x, y + toothH);
  // Subtle crisp top edge (flat top like fresh-torn thermal paper)
  ctx.lineTo(x, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + h - toothH);
  // Crisp bottom sawtooth tear edge
  for (let i = teeth - 1; i >= 0; i -= 1) {
    const rightX = x + (i + 1) * step;
    const midX = x + (i + 0.5) * step;
    const leftX = x + i * step;
    ctx.lineTo(rightX, y + h - toothH);
    ctx.lineTo(midX, y + h);
    ctx.lineTo(leftX, y + h - toothH);
  }
  ctx.closePath();
}

function drawPresetBackground(
  ctx: WebCanvas2D,
  preset: ReceiptBgPreset,
  w: number,
  h: number,
  customImg: WebImageElement | null,
): void {
  if (customImg && customImg.naturalWidth > 0 && customImg.naturalHeight > 0) {
    const scale = Math.max(w / customImg.naturalWidth, h / customImg.naturalHeight);
    const sw = w / scale;
    const sh = h / scale;
    const sx = (customImg.naturalWidth - sw) / 2;
    const sy = (customImg.naturalHeight - sh) / 2;
    ctx.drawImage(customImg, sx, sy, sw, sh, 0, 0, w, h);
    return;
  }

  if (preset.kind === "transparent") return;

  const c0 = preset.colors[0] ?? "#14D4C8";
  const c1 = preset.colors[1] ?? c0;
  const c2 = preset.colors[2] ?? c1;

  if (preset.kind === "gradient") {
    const g = ctx.createLinearGradient(0, 0, w * 0.85, h);
    g.addColorStop(0, c0);
    g.addColorStop(0.52, c1);
    g.addColorStop(1, c2);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    return;
  }

  if (preset.kind === "radial") {
    const g = ctx.createRadialGradient(w * 0.5, h * 0.34, 10, w * 0.5, h * 0.48, Math.max(w, h) * 0.78);
    g.addColorStop(0, c0);
    g.addColorStop(1, c1);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    return;
  }

  if (preset.kind === "split") {
    ctx.fillStyle = c0;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = c1;
    ctx.fillRect(Math.round(w * 0.5), 0, Math.ceil(w * 0.5), h);
    return;
  }

  if (preset.kind === "gingham") {
    const step = 42;
    const half = step / 2;
    ctx.fillStyle = c0;
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.fillStyle = c1;
    ctx.globalAlpha = 0.45;
    for (let x = 0; x < w; x += step) ctx.fillRect(x, 0, half, h);
    for (let y = 0; y < h; y += step) ctx.fillRect(0, y, w, half);
    ctx.fillStyle = c2;
    ctx.globalAlpha = 0.32;
    for (let x = 0; x < w; x += step) {
      for (let y = 0; y < h; y += step) {
        ctx.fillRect(x, y, half, half);
      }
    }
    ctx.restore();
    return;
  }

  if (preset.kind === "grid") {
    const step = 30;
    ctx.fillStyle = c0;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = c1;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    for (let x = 0; x <= w; x += step) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
    }
    for (let y = 0; y <= h; y += step) {
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
    }
    ctx.stroke();
    return;
  }

  if (preset.kind === "dots") {
    const step = 24;
    ctx.fillStyle = c0;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = c1;
    for (let y = step / 2; y < h + step; y += step) {
      for (let x = step / 2; x < w + step; x += step) {
        ctx.beginPath();
        ctx.arc(x, y, 2.7, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    return;
  }

  if (preset.kind === "seigaiha") {
    const step = 40;
    const half = step / 2;
    ctx.fillStyle = c0;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = c1;
    ctx.lineWidth = 1.1;
    for (let row = 0; row * half <= h + step; row += 1) {
      const y = row * half;
      const xOffset = row % 2 === 0 ? 0 : half;
      for (let x = -step; x <= w + step; x += step) {
        for (const r of [half, half * 0.66, half * 0.34]) {
          ctx.save();
          ctx.globalAlpha = r === half ? 0.56 : 0.36;
          ctx.beginPath();
          ctx.arc(x + xOffset, y, r, Math.PI, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      }
    }
    return;
  }

  if (preset.kind === "chevron") {
    const step = 36;
    const half = step / 2;
    ctx.fillStyle = c0;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = c1;
    for (let y = -step; y < h + step; y += step) {
      for (let x = -step; x < w + step; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, y + half);
        ctx.lineTo(x + half, y);
        ctx.lineTo(x + step, y + half);
        ctx.lineTo(x + step, y + step * 0.78);
        ctx.lineTo(x + half, y + step * 0.28);
        ctx.lineTo(x, y + step * 0.78);
        ctx.closePath();
        ctx.fill();
      }
    }
    return;
  }

  if (preset.kind === "stripe") {
    const step = 22;
    ctx.fillStyle = c0;
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.strokeStyle = c1;
    ctx.lineWidth = 7.5;
    for (let d = -h; d < w + h; d += step) {
      ctx.beginPath();
      ctx.moveTo(d, 0);
      ctx.lineTo(d + h, h);
      ctx.stroke();
    }
    ctx.restore();
  }
}

function drawProviderGlyph(ctx: WebCanvas2D, provider: TrackedProvider, cx: number, cy: number): void {
  ctx.save();
  ctx.fillStyle = "#1E222A";
  ctx.strokeStyle = "#1E222A";
  if (provider === "antigravity") {
    // Sleek A-peak caret glyph
    ctx.lineWidth = 1.85;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(cx - 4.4, cy + 4.4);
    ctx.lineTo(cx, cy - 4.6);
    ctx.lineTo(cx + 4.4, cy + 4.4);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy + 1.4, 1.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (provider === "claude") {
    // 8-ray starburst glyph
    ctx.lineWidth = 1.45;
    ctx.lineCap = "round";
    for (let i = 0; i < 8; i += 1) {
      const a = (i * Math.PI) / 4;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 1.4, cy + Math.sin(a) * 1.4);
      ctx.lineTo(cx + Math.cos(a) * 4.8, cy + Math.sin(a) * 4.8);
      ctx.stroke();
    }
  } else {
    // Codex geometric hex/ring node
    ctx.lineWidth = 1.65;
    ctx.beginPath();
    ctx.arc(cx, cy, 4.3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, 1.7, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function truncateText(ctx: WebCanvas2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (ctx.measureText(`${text.slice(0, mid)}…`).width <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return `${text.slice(0, Math.max(1, lo))}…`;
}

function loadImageElement(g: WebDomFull, src: string): Promise<WebImageElement | null> {
  if (!g.Image) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new g.Image!();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/**
 * Pure-vector @2x HTML5 Canvas PNG renderer for thermal AI usage receipts.
 * Returns a crisp high-DPI `data:image/png;base64,...` URL (or null on non-web).
 */
export async function renderReceiptToPngDataUrl(
  model: ReceiptRenderModel,
  preset: ReceiptBgPreset,
  paddingPx: number,
  customBgUri: string | null,
): Promise<string | null> {
  const g = getDomFull();
  if (!g?.document?.createElement) return null;

  const customImg = customBgUri ? await loadImageElement(g, customBgUri) : null;
  const pad = preset.kind === "transparent" && !customImg ? 14 : Math.max(12, Math.min(56, Math.round(paddingPx)));
  const paperW = 396;
  const innerPadX = 28;
  const contentW = paperW - innerPadX * 2;

  // Compute exact dynamic thermal paper height before drawing
  let paperH = 30; // top padding
  paperH += 26; // title
  paperH += 18; // subtitle
  paperH += 14; // gap
  paperH += 19 * 2; // period + issued rows
  paperH += 22; // divider 1
  paperH += 18; // hero eyebrow
  paperH += 46; // giant hero value
  paperH += 20; // hero caption
  paperH += 22; // divider 2
  paperH += model.statRows.length * 22;
  paperH += 22; // divider 3
  paperH += 22; // AGENT / MODEL header
  if (model.providers.length === 0) {
    paperH += 34;
  } else {
    for (const p of model.providers) {
      paperH += 26; // provider header
      paperH += p.models.length * 20;
      paperH += 8; // group gap
    }
  }
  paperH += 18; // divider 4
  paperH += model.tokenRows.length * 21;
  paperH += 22; // divider 5
  if (model.footerLines.length > 0) {
    paperH += model.footerLines.length * 17 + 10;
  }
  paperH += 42; // micro barcode / bottom margin + sawtooth

  const totalW = paperW + pad * 2;
  const totalH = paperH + pad * 2;
  const scale = 2;

  const canvas = g.document.createElement("canvas") as WebCanvasElement;
  canvas.width = Math.round(totalW * scale);
  canvas.height = Math.round(totalH * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    canvas.width = 0;
    canvas.height = 0;
    return null;
  }

  try {
  ctx.scale(scale, scale);

  const fontSans = '-apple-system, BlinkMacSystemFont, "SF Pro Display", "PingFang SC", "Hiragino Sans GB", sans-serif';
  const fontMono = '"SF Mono", ui-monospace, Menlo, Consolas, "PingFang SC", monospace';

  // 1. Clipped rounded backdrop frame
  ctx.save();
  drawRoundedRectPath(ctx, 0, 0, totalW, totalH, preset.kind === "transparent" && !customImg ? 0 : 22);
  ctx.clip();
  drawPresetBackground(ctx, preset, totalW, totalH, customImg);
  ctx.restore();

  // 2. Paper drop shadow + serrated thermal paper body
  const px = pad;
  const py = pad;
  ctx.save();
  ctx.shadowColor = "rgba(15, 23, 42, 0.22)";
  ctx.shadowBlur = 28;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 12;
  drawSerratedReceiptPath(ctx, px, py, paperW, paperH, 10, 5.5);
  ctx.fillStyle = "#FAF8F2";
  ctx.fill();
  ctx.restore();

  // Subtle vertical thermal sheen + crisp hairline edge
  ctx.save();
  drawSerratedReceiptPath(ctx, px, py, paperW, paperH, 10, 5.5);
  ctx.clip();
  const paperSheen = ctx.createLinearGradient(px, py, px, py + paperH);
  paperSheen.addColorStop(0, "#FCFBF7");
  paperSheen.addColorStop(0.5, "#FAF8F2");
  paperSheen.addColorStop(1, "#F4F0E6");
  ctx.fillStyle = paperSheen;
  ctx.fillRect(px, py, paperW, paperH);

  // Subtle top paper edge bevel
  ctx.fillStyle = "rgba(26, 26, 26, 0.05)";
  ctx.fillRect(px, py, paperW, 1);

  const leftX = px + innerPadX;
  const rightX = px + paperW - innerPadX;
  const centerX = px + paperW / 2;

  const drawDashedLine = (yPos: number) => {
    ctx.save();
    ctx.strokeStyle = "#CFC9BC";
    ctx.lineWidth = 1;
    ctx.setLineDash([3.5, 3.5]);
    ctx.beginPath();
    ctx.moveTo(leftX, yPos);
    ctx.lineTo(rightX, yPos);
    ctx.stroke();
    ctx.restore();
  };

  let y = py + 32;

  // Title
  ctx.fillStyle = "#18181B";
  ctx.font = `700 20px ${fontSans}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillText(model.title, centerX, y);
  y += 26;

  // Subtitle / serial
  ctx.fillStyle = "#78756C";
  ctx.font = `500 10.5px ${fontMono}`;
  ctx.fillText(model.subtitle, centerX, y);
  y += 24;

  // Meta rows (Period & Issued)
  ctx.font = `500 11px ${fontMono}`;
  ctx.textAlign = "left";
  ctx.fillStyle = "#78756C";
  ctx.fillText(model.periodLabelKey, leftX, y);
  ctx.textAlign = "right";
  ctx.fillStyle = "#2E2D29";
  ctx.fillText(model.periodDisplay, rightX, y);
  y += 19;

  ctx.textAlign = "left";
  ctx.fillStyle = "#78756C";
  ctx.fillText(model.issuedLabelKey, leftX, y);
  ctx.textAlign = "right";
  ctx.fillStyle = "#2E2D29";
  ctx.fillText(model.issuedDisplay, rightX, y);
  y += 24;

  drawDashedLine(y);
  y += 16;

  // Hero block
  ctx.textAlign = "center";
  ctx.fillStyle = "#78756C";
  ctx.font = `600 11px ${fontMono}`;
  ctx.fillText(model.heroEyebrow, centerX, y);
  y += 18;

  ctx.fillStyle = "#111114";
  ctx.font = `800 38px ${fontMono}`;
  ctx.fillText(model.heroValue, centerX, y);
  y += 46;

  ctx.fillStyle = "#8C887E";
  ctx.font = `500 10.5px ${fontSans}`;
  ctx.fillText(model.heroCaption, centerX, y);
  y += 24;

  drawDashedLine(y);
  y += 14;

  // Key stats rows
  for (const row of model.statRows) {
    ctx.font = `500 11.5px ${fontSans}`;
    ctx.textAlign = "left";
    ctx.fillStyle = "#5B5850";
    ctx.fillText(row.label, leftX, y);
    ctx.font = `600 11.5px ${fontMono}`;
    ctx.textAlign = "right";
    ctx.fillStyle = "#18181B";
    ctx.fillText(row.value, rightX, y);
    y += 22;
  }
  y += 4;

  drawDashedLine(y);
  y += 14;

  // Provider / Model section header
  ctx.font = `600 10.5px ${fontMono}`;
  ctx.textAlign = "left";
  ctx.fillStyle = "#8C887E";
  ctx.fillText(model.colLeftHeader, leftX, y);
  ctx.textAlign = "right";
  ctx.fillText(model.colRightHeader, rightX, y);
  y += 22;

  if (model.providers.length === 0) {
    ctx.textAlign = "center";
    ctx.font = `500 11.5px ${fontSans}`;
    ctx.fillStyle = "#8C887E";
    ctx.fillText(model.emptyText, centerX, y + 4);
    y += 34;
  } else {
    for (const p of model.providers) {
      drawProviderGlyph(ctx, p.provider, leftX + 6, y + 6.5);
      ctx.font = `700 12px ${fontMono}`;
      ctx.textAlign = "left";
      ctx.fillStyle = "#18181B";
      ctx.fillText(p.label, leftX + 18, y);
      ctx.textAlign = "right";
      ctx.fillText(p.value, rightX, y);
      y += 23;

      for (const m of p.models) {
        ctx.font = `500 10.5px ${fontMono}`;
        ctx.textAlign = "right";
        const valW = m.value ? ctx.measureText(m.value).width + 12 : 0;
        ctx.fillStyle = "#4A4842";
        if (m.value) {
          ctx.fillText(m.value, rightX, y);
        }
        ctx.textAlign = "left";
        ctx.fillStyle = "#6E6B62";
        const maxLabelW = Math.max(80, contentW - 18 - valW);
        ctx.fillText(`• ${truncateText(ctx, m.label, maxLabelW)}`, leftX + 16, y);
        y += 20;
      }
      y += 9;
    }
  }

  drawDashedLine(y);
  y += 14;

  // Token summary block
  for (let i = 0; i < model.tokenRows.length; i += 1) {
    const row = model.tokenRows[i]!;
    ctx.font = `${i === 0 ? "600" : "500"} 11.5px ${fontSans}`;
    ctx.textAlign = "left";
    ctx.fillStyle = i === 0 ? "#2E2D29" : "#6E6B62";
    ctx.fillText(row.label, leftX, y);
    ctx.font = `${i === 0 ? "700" : "600"} 11.5px ${fontMono}`;
    ctx.textAlign = "right";
    ctx.fillStyle = i === 0 ? "#18181B" : "#3E3C37";
    ctx.fillText(row.value, rightX, y);
    y += 21;
  }
  y += 6;

  drawDashedLine(y);
  y += 14;

  // Custom Footer Signature (omitted cleanly if user cleared footerText)
  if (model.footerLines.length > 0) {
    ctx.textAlign = "center";
    ctx.font = `500 10.5px ${fontSans}`;
    ctx.fillStyle = "#78756C";
    for (const line of model.footerLines) {
      ctx.fillText(truncateText(ctx, line, contentW), centerX, y);
      y += 17;
    }
    y += 6;
  }

  // Subtle decorative thermal micro-barcode strip
  const barW = 132;
  const barX = centerX - barW / 2;
  const barH = 10;
  ctx.fillStyle = "rgba(24, 24, 27, 0.22)";
  const seed = model.receiptNo;
  let bx = barX;
  let idx = 0;
  while (bx < barX + barW - 2) {
    const ch = seed.charCodeAt(idx % seed.length) + idx * 17;
    const w = (ch % 3) + 1;
    const gap = ((ch >> 2) % 3) + 1.5;
    ctx.fillRect(bx, y, Math.min(w, barX + barW - bx), barH);
    bx += w + gap;
    idx += 1;
  }

  ctx.restore();

  return canvas.toDataURL("image/png");
  } finally {
    // Release offscreen @2x canvas backing buffer immediately after PNG encoding
    canvas.width = 0;
    canvas.height = 0;
  }
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array | null {
  const idx = dataUrl.indexOf("base64,");
  if (idx < 0) return null;
  const b64 = dataUrl.slice(idx + 7);
  const atobFn = (globalThis as unknown as { atob?: (s: string) => string }).atob;
  if (typeof atobFn !== "function") return null;
  const bin = atobFn(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

/**
 * Copy PNG data URL directly to browser/Electron clipboard if permitted.
 * Returns false if unavailable or rejected so callers can invoke macOS server fallback.
 */
export async function copyPngDataUrlToWebClipboard(dataUrl: string): Promise<boolean> {
  const g = getDomFull();
  if (!g?.navigator?.clipboard?.write || !g.ClipboardItem) return false;
  const bytes = dataUrlToUint8Array(dataUrl);
  if (!bytes) return false;
  try {
    const BlobCtor = (globalThis as unknown as { Blob?: new (parts: unknown[], opts: { type: string }) => unknown }).Blob;
    if (!BlobCtor) return false;
    const blob = new BlobCtor([bytes], { type: "image/png" });
    const item = new g.ClipboardItem({ "image/png": blob });
    await g.navigator.clipboard.write([item]);
    return true;
  } catch {
    return false;
  }
}

/**
 * Trigger browser file download fallback for a PNG data URL.
 */
export function triggerWebPngDownload(dataUrl: string, filename: string): boolean {
  const g = getDomFull();
  if (!g?.document?.createElement) return false;
  try {
    const link = g.document.createElement("a") as {
      href: string;
      download: string;
      click: () => void;
    };
    link.href = dataUrl;
    link.download = filename;
    g.document.body?.appendChild?.(link);
    link.click();
    g.document.body?.removeChild?.(link);
    return true;
  } catch {
    return false;
  }
}

const MAX_CUSTOM_BG_FILE_BYTES = 25 * 1024 * 1024;
const MAX_CUSTOM_BG_EDGE_PX = 1280;
const MAX_RAW_BG_DATA_URL_LEN = 450_000;
const CUSTOM_BG_ENCODE_QUALITY = 0.84;

/**
 * Downsample and compress oversized custom receipt background images on an offscreen
 * canvas (Web/Electron only), immediately releasing the canvas backing store afterwards.
 */
async function downsampleCustomBgImage(
  g: WebDomFull,
  srcUrl: string,
  rawFallbackDataUrl: string | null,
): Promise<string | null> {
  const img = await loadImageElement(g, srcUrl);
  if (!img || img.naturalWidth <= 0 || img.naturalHeight <= 0) {
    return rawFallbackDataUrl;
  }

  const maxDim = Math.max(img.naturalWidth, img.naturalHeight);
  const needsResize = maxDim > MAX_CUSTOM_BG_EDGE_PX;
  const needsCompress =
    !rawFallbackDataUrl || rawFallbackDataUrl.length > MAX_RAW_BG_DATA_URL_LEN;
  if (!needsResize && !needsCompress) {
    return rawFallbackDataUrl;
  }

  if (!g.document?.createElement) {
    return rawFallbackDataUrl;
  }

  const scale = needsResize ? MAX_CUSTOM_BG_EDGE_PX / maxDim : 1;
  const targetW = Math.max(1, Math.round(img.naturalWidth * scale));
  const targetH = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = g.document.createElement("canvas") as WebCanvasElement;
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    canvas.width = 0;
    canvas.height = 0;
    return rawFallbackDataUrl;
  }

  try {
    ctx.drawImage(img, 0, 0, img.naturalWidth, img.naturalHeight, 0, 0, targetW, targetH);
    // Prefer WebP (preserves alpha & compresses heavily in Chromium/Electron); fall back to JPEG
    const webp = canvas.toDataURL("image/webp", CUSTOM_BG_ENCODE_QUALITY);
    if (webp.startsWith("data:image/webp")) {
      return webp;
    }
    return canvas.toDataURL("image/jpeg", CUSTOM_BG_ENCODE_QUALITY);
  } catch {
    return rawFallbackDataUrl;
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

/**
 * Open a local image file picker (Web/Electron only), downsample/compress oversized
 * images onto a temporary offscreen canvas, and resolve as a compact data URL.
 */
export function pickLocalImageDataUrl(): Promise<string | null> {
  const g = getDomFull();
  if (!g?.document?.createElement || (!g.FileReader && !g.URL?.createObjectURL)) {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    let settled = false;
    let focusTimer: ReturnType<typeof setTimeout> | null = null;

    const cleanupFocusFallback = () => {
      if (focusTimer !== null) {
        clearTimeout(focusTimer);
        focusTimer = null;
      }
      g.removeEventListener?.("focus", onWindowFocus);
    };

    const finish = (value: string | null) => {
      if (settled) return;
      settled = true;
      cleanupFocusFallback();
      resolve(value);
    };

    const input = g.document!.createElement!("input") as {
      type: string;
      accept: string;
      files?: ArrayLike<{ size?: number }>;
      onchange: (() => void) | null;
      oncancel: (() => void) | null;
      click: () => void;
    };

    // Fallback for Chromium/Electron builds that skip `oncancel` on detached file inputs
    const onWindowFocus = () => {
      if (focusTimer !== null) clearTimeout(focusTimer);
      focusTimer = setTimeout(() => {
        focusTimer = null;
        if (!settled && (!input.files || input.files.length === 0)) {
          finish(null);
        }
      }, 450);
    };
    g.addEventListener?.("focus", onWindowFocus);

    input.type = "file";
    input.accept = "image/png,image/jpeg,image/webp,image/gif";
    input.oncancel = () => finish(null);
    input.onchange = () => {
      cleanupFocusFallback();
      const file = input.files?.[0];
      if (!file) {
        finish(null);
        return;
      }
      if (typeof file.size === "number" && file.size > MAX_CUSTOM_BG_FILE_BYTES) {
        finish(null);
        return;
      }

      if (g.URL?.createObjectURL && g.Image) {
        const objectUrl = g.URL.createObjectURL(file);
        void downsampleCustomBgImage(g, objectUrl, null)
          .then((compressed) => finish(compressed))
          .catch(() => finish(null))
          .finally(() => {
            g.URL?.revokeObjectURL?.(objectUrl);
          });
        return;
      }

      if (!g.FileReader) {
        finish(null);
        return;
      }

      const reader = new g.FileReader();
      reader.onload = () => {
        const raw = typeof reader.result === "string" ? reader.result : null;
        if (!raw) {
          finish(null);
          return;
        }
        void downsampleCustomBgImage(g, raw, raw)
          .then((compressed) => finish(compressed))
          .catch(() => finish(raw));
      };
      reader.onerror = () => finish(null);
      reader.readAsDataURL(file);
    };
    input.click();
  });
}

interface WebDrawerKeyEvent {
  key?: string;
  defaultPrevented?: boolean;
  isComposing?: boolean;
  keyCode?: number;
  target?: {
    tagName?: string;
    isContentEditable?: boolean;
    closest?: (selector: string) => unknown;
  } | null;
  preventDefault?: () => void;
  stopPropagation?: () => void;
  stopImmediatePropagation?: () => void;
}

interface WebDrawerKeyGlobal {
  addEventListener?: (
    type: string,
    listener: (ev: WebDrawerKeyEvent) => void,
    capture?: boolean,
  ) => void;
  removeEventListener?: (
    type: string,
    listener: (ev: WebDrawerKeyEvent) => void,
    capture?: boolean,
  ) => void;
  document?: {
    querySelector?: (selector: string) => unknown;
  };
}

const HOST_OVERLAY_SELECTOR =
  '[data-testid="command-center-panel"], [data-menu-surface="true"], [role="dialog"], [aria-modal="true"]';

export function subscribeWebDrawerKeys(handlers: {
  onEscape: () => void;
  onPrev: () => void;
  onNext: () => void;
}): () => void {
  if (Platform.OS !== "web") {
    return () => {};
  }
  const g = globalThis as unknown as WebDrawerKeyGlobal;
  if (typeof g.addEventListener !== "function") {
    return () => {};
  }
  const onKey = (ev: WebDrawerKeyEvent) => {
    if (ev.defaultPrevented || ev.isComposing || ev.keyCode === 229) return;
    const target = ev.target;
    const tag = (target?.tagName ?? "").toUpperCase();
    if (
      tag === "INPUT" ||
      tag === "TEXTAREA" ||
      tag === "SELECT" ||
      target?.isContentEditable ||
      target?.closest?.('[contenteditable="true"], [contenteditable=""], [data-testid="terminal-surface"]')
    ) {
      return;
    }
    if (g.document?.querySelector?.(HOST_OVERLAY_SELECTOR)) {
      return;
    }
    if (ev.key === "Escape") {
      ev.preventDefault?.();
      ev.stopPropagation?.();
      ev.stopImmediatePropagation?.();
      handlers.onEscape();
    } else if (ev.key === "ArrowLeft") {
      ev.preventDefault?.();
      ev.stopPropagation?.();
      handlers.onPrev();
    } else if (ev.key === "ArrowRight") {
      ev.preventDefault?.();
      ev.stopPropagation?.();
      handlers.onNext();
    }
  };
  g.addEventListener("keydown", onKey, true);
  return () => {
    g.removeEventListener?.("keydown", onKey, true);
  };
}
