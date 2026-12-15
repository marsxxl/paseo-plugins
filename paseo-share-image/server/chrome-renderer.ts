import { spawn, type ChildProcess } from "node:child_process";
import { constants as fsConstants, rmSync } from "node:fs";
import { access, mkdtemp, readdir, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { terminateProcess } from "@getpaseo/plugin/server";
import { MAX_SHARE_IMAGE_HEIGHT_PX, PNG_SHARE_META_KEYWORD } from "../shared/contracts";

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function computeCrc32(buf: Uint8Array, start: number, end: number): number {
  let c = 0xffffffff;
  for (let i = start; i < end; i += 1) {
    c = CRC32_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * Inserts a standard PNG `tEXt` ancillary chunk immediately before `IEND` so
 * `renderShareImageRpc` can keep returning a top-level native binary `Uint8Array`
 * while still conveying exact truncation metadata to the client.
 */
function embedPngTextChunkBeforeIend(
  pngBytes: Uint8Array,
  keyword: string,
  value: string,
): Uint8Array {
  if (pngBytes.byteLength < 33) return pngBytes;
  if (
    pngBytes[0] !== 0x89 ||
    pngBytes[1] !== 0x50 ||
    pngBytes[2] !== 0x4e ||
    pngBytes[3] !== 0x47 ||
    pngBytes[4] !== 0x0d ||
    pngBytes[5] !== 0x0a ||
    pngBytes[6] !== 0x1a ||
    pngBytes[7] !== 0x0a
  ) {
    return pngBytes;
  }

  let iendOffset = -1;
  let offset = 8;
  while (offset + 12 <= pngBytes.byteLength) {
    const len =
      ((pngBytes[offset] << 24) |
        (pngBytes[offset + 1] << 16) |
        (pngBytes[offset + 2] << 8) |
        pngBytes[offset + 3]) >>>
      0;
    const isIend =
      pngBytes[offset + 4] === 0x49 &&
      pngBytes[offset + 5] === 0x45 &&
      pngBytes[offset + 6] === 0x4e &&
      pngBytes[offset + 7] === 0x44;
    if (isIend) {
      iendOffset = offset;
      break;
    }
    const next = offset + 12 + len;
    if (next > pngBytes.byteLength) return pngBytes;
    offset = next;
  }
  if (iendOffset < 0) return pngBytes;

  const keyBuf = Buffer.from(keyword, "latin1");
  const valBuf = Buffer.from(value, "latin1");
  const dataLen = keyBuf.byteLength + 1 + valBuf.byteLength;
  const chunk = Buffer.allocUnsafe(12 + dataLen);
  chunk.writeUInt32BE(dataLen, 0);
  chunk.write("tEXt", 4, 4, "ascii");
  keyBuf.copy(chunk, 8);
  chunk[8 + keyBuf.byteLength] = 0;
  valBuf.copy(chunk, 9 + keyBuf.byteLength);
  const crc = computeCrc32(chunk, 4, 8 + dataLen);
  chunk.writeUInt32BE(crc, 8 + dataLen);

  const out = new Uint8Array(pngBytes.byteLength + chunk.byteLength);
  out.set(pngBytes.subarray(0, iendOffset), 0);
  out.set(chunk, iendOffset);
  out.set(pngBytes.subarray(iendOffset), iendOffset + chunk.byteLength);
  return out;
}

export interface DetectedBrowser {
  name: string;
  executablePath: string;
}

interface CdpPending {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

interface CdpMessage {
  id?: number;
  sessionId?: string;
  result?: unknown;
  error?: { code?: number; message?: string };
}

interface CdpFrameTreeResult {
  frameTree: {
    frame: {
      id: string;
    };
  };
}

const STALE_PROFILE_PREFIX = "paseo-share-image-chrome-";
const STALE_PROFILE_AGE_MS = 60 * 60 * 1000;

async function removeDirWithRetry(dir: string): Promise<void> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      await rm(dir, { recursive: true, force: true });
      return;
    } catch {
      if (attempt < 2) {
        await new Promise((r) => setTimeout(r, 150 * (attempt + 1)));
      }
    }
  }
}

async function pruneStaleChromeProfilesOnce(): Promise<void> {
  const baseTmp = os.tmpdir();
  try {
    const entries = await readdir(baseTmp);
    const now = Date.now();
    for (const name of entries) {
      if (!name.startsWith(STALE_PROFILE_PREFIX)) continue;
      const full = path.join(baseTmp, name);
      const info = await stat(full).catch(() => null);
      if (!info?.isDirectory()) continue;
      if (now - info.mtimeMs > STALE_PROFILE_AGE_MS) {
        await rm(full, { recursive: true, force: true }).catch(() => undefined);
      }
    }
  } catch {
    // Best-effort orphan profile cleanup.
  }
}

interface CdpGetTargetsResult {
  targetInfos?: Array<{ targetId: string; type: string; url: string }>;
}

interface CdpCreateTargetResult {
  targetId: string;
}

interface CdpAttachTargetResult {
  sessionId: string;
}

interface CdpEvalResult {
  result?: {
    value?: unknown;
  };
  exceptionDetails?: {
    text?: string;
    exception?: { description?: string };
  };
}

interface CdpScreenshotResult {
  data: string;
}

interface CdpNavigateResult {
  frameId?: string;
}

interface BrowserCandidate {
  name: string;
  path: string;
}

interface WarmPageState {
  targetId: string;
  sessionId: string;
  frameId: string;
  fontsReady: boolean;
  lastWidth: number;
  lastHeight: number;
  lastScale: number;
  lastTransparent: boolean | null;
}

const IDLE_SHUTDOWN_MS = 90_000;
const CDP_CALL_TIMEOUT_MS = 20_000;
const BROWSER_CLOSE_TIMEOUT_MS = 1_500;
const LAUNCH_TIMEOUT_MS = 15_000;
const WARM_PAGE_RESET_TIMEOUT_MS = 5_000;
const MAX_SURFACE_PIXELS = MAX_SHARE_IMAGE_HEIGHT_PX;
const MAX_QUEUE_LENGTH = 8;

const FAST_MEASURE_EXPR = `new Promise((r) => requestAnimationFrame(() => {
  const el = document.getElementById("share-stage") || document.body;
  const rect = el.getBoundingClientRect();
  r({ width: Math.ceil(rect.width), height: Math.ceil(Math.max(rect.height, el.scrollHeight, 120)) });
}))`;

const FIRST_PAINT_MEASURE_EXPR = `(async () => {
  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready;
  }
  return await ${FAST_MEASURE_EXPR};
})()`;

export class NonRetryableRenderError extends Error {
  readonly nonRetryable = true;

  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "NonRetryableRenderError";
  }
}

function isNonRetryableError(err: unknown): boolean {
  if (err instanceof NonRetryableRenderError) {
    return true;
  }
  if (err && typeof err === "object") {
    const code = (err as { code?: unknown }).code;
    if (code === "ENOENT" || code === "EACCES" || code === "EPERM") {
      return true;
    }
    const cause = (err as { cause?: unknown }).cause;
    if (cause && isNonRetryableError(cause)) {
      return true;
    }
  }
  if (err instanceof Error) {
    if (
      err.message.includes("ENOENT") ||
      err.message.includes("EACCES") ||
      err.message.includes("未检测到本机 Chrome") ||
      err.message.includes("自定义浏览器路径无效") ||
      err.message.includes("Node runtime does not provide global WebSocket") ||
      err.message.includes("Chrome renderer has been disposed") ||
      err.message.includes("拒绝连接非回环")
    ) {
      return true;
    }
  }
  return false;
}

function assertLoopbackWsUrl(rawUrl: string): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new NonRetryableRenderError(`无效的 Chrome DevTools WebSocket 地址: ${rawUrl}`);
  }
  if (parsed.protocol !== "ws:") {
    throw new NonRetryableRenderError(`拒绝非 ws:// 协议的 DevTools 地址: ${parsed.protocol}`);
  }
  const host = parsed.hostname.toLowerCase();
  if (host !== "127.0.0.1" && host !== "::1" && host !== "[::1]") {
    throw new NonRetryableRenderError(`拒绝连接非回环 DevTools 地址: ${parsed.hostname}`);
  }
  return rawUrl;
}

let cachedBrowserKey: string | null = null;
let cachedBrowserResult: DetectedBrowser | null = null;

export function clearBrowserDetectionCache(): void {
  cachedBrowserKey = null;
  cachedBrowserResult = null;
}

async function isExecutableFile(filePath: string): Promise<boolean> {
  if (!filePath) return false;
  try {
    const st = await stat(filePath);
    if (!st.isFile()) return false;
    await access(filePath, process.platform === "win32" ? fsConstants.F_OK : fsConstants.X_OK);
    return true;
  } catch {
    return false;
  }
}

async function resolveExecutablePath(filePath: string): Promise<string | null> {
  if (!filePath) return null;
  if (await isExecutableFile(filePath)) {
    return filePath;
  }

  // On macOS, users commonly configure a `.app` bundle path (e.g. `/Applications/Google Chrome.app`).
  // Resolve the bundle directory to its executable under `Contents/MacOS/`.
  if (process.platform === "darwin" && filePath.toLowerCase().endsWith(".app")) {
    try {
      const st = await stat(filePath);
      if (st.isDirectory()) {
        const appName = path.basename(filePath, path.extname(filePath));
        const preferred = path.join(filePath, "Contents", "MacOS", appName);
        if (await isExecutableFile(preferred)) {
          return preferred;
        }
        const macosDir = path.join(filePath, "Contents", "MacOS");
        const entries = await readdir(macosDir);
        for (const entry of entries) {
          const candidate = path.join(macosDir, entry);
          if (await isExecutableFile(candidate)) {
            return candidate;
          }
        }
      }
    } catch {
      return null;
    }
  }

  return null;
}

function getPlatformBrowserCandidates(): BrowserCandidate[] {
  const platform = process.platform;
  if (platform === "darwin") {
    const userApps = path.join(os.homedir(), "Applications");
    const appDefs: Array<{ name: string; rel: string }> = [
      { name: "Google Chrome", rel: "Google Chrome.app/Contents/MacOS/Google Chrome" },
      {
        name: "Google Chrome Canary",
        rel: "Google Chrome Canary.app/Contents/MacOS/Google Chrome Canary",
      },
      { name: "Microsoft Edge", rel: "Microsoft Edge.app/Contents/MacOS/Microsoft Edge" },
      { name: "Brave Browser", rel: "Brave Browser.app/Contents/MacOS/Brave Browser" },
      { name: "Arc", rel: "Arc.app/Contents/MacOS/Arc" },
      { name: "Chromium", rel: "Chromium.app/Contents/MacOS/Chromium" },
    ];
    const candidates: BrowserCandidate[] = [];
    for (const app of appDefs) {
      candidates.push({ name: app.name, path: path.join("/Applications", app.rel) });
      candidates.push({ name: app.name, path: path.join(userApps, app.rel) });
    }
    return candidates;
  }

  if (platform === "win32") {
    const localAppData = process.env.LOCALAPPDATA?.trim() ?? "";
    const programFiles = process.env.PROGRAMFILES?.trim() || "C:\\Program Files";
    const programFilesX86 = process.env["PROGRAMFILES(X86)"]?.trim() || "C:\\Program Files (x86)";
    const candidates: BrowserCandidate[] = [
      { name: "Google Chrome", path: path.join(programFiles, "Google\\Chrome\\Application\\chrome.exe") },
      { name: "Google Chrome", path: path.join(programFilesX86, "Google\\Chrome\\Application\\chrome.exe") },
    ];
    if (localAppData) {
      candidates.push({
        name: "Google Chrome",
        path: path.join(localAppData, "Google\\Chrome\\Application\\chrome.exe"),
      });
    }
    candidates.push(
      { name: "Microsoft Edge", path: path.join(programFilesX86, "Microsoft\\Edge\\Application\\msedge.exe") },
      { name: "Microsoft Edge", path: path.join(programFiles, "Microsoft\\Edge\\Application\\msedge.exe") },
      { name: "Brave Browser", path: path.join(programFiles, "BraveSoftware\\Brave-Browser\\Application\\brave.exe") },
    );
    if (localAppData) {
      candidates.push({
        name: "Brave Browser",
        path: path.join(localAppData, "BraveSoftware\\Brave-Browser\\Application\\brave.exe"),
      });
    }
    return candidates;
  }

  const seen = new Set<string>();
  const candidates: BrowserCandidate[] = [];
  const pushUnique = (name: string, candidatePath: string) => {
    if (!candidatePath || seen.has(candidatePath)) return;
    seen.add(candidatePath);
    candidates.push({ name, path: candidatePath });
  };

  const linuxBins: Array<{ name: string; bin: string }> = [
    { name: "Google Chrome", bin: "google-chrome" },
    { name: "Google Chrome", bin: "google-chrome-stable" },
    { name: "Chromium", bin: "chromium" },
    { name: "Chromium", bin: "chromium-browser" },
    { name: "Microsoft Edge", bin: "microsoft-edge" },
    { name: "Microsoft Edge", bin: "microsoft-edge-stable" },
    { name: "Brave Browser", bin: "brave-browser" },
  ];

  for (const dir of ["/usr/bin", "/usr/local/bin", "/snap/bin"]) {
    for (const item of linuxBins) {
      pushUnique(item.name, path.join(dir, item.bin));
    }
  }

  const flatpakBins: Array<{ name: string; bin: string }> = [
    { name: "Google Chrome", bin: "com.google.Chrome" },
    { name: "Chromium", bin: "org.chromium.Chromium" },
    { name: "Microsoft Edge", bin: "com.microsoft.Edge" },
    { name: "Brave Browser", bin: "com.brave.Browser" },
  ];
  for (const dir of [
    "/var/lib/flatpak/exports/bin",
    path.join(os.homedir(), ".local/share/flatpak/exports/bin"),
  ]) {
    for (const item of flatpakBins) {
      pushUnique(item.name, path.join(dir, item.bin));
    }
  }

  for (const rawDir of (process.env.PATH ?? "").split(path.delimiter)) {
    const cleanDir = rawDir.trim().replace(/^"(.*)"$/, "$1");
    if (!cleanDir || !path.isAbsolute(cleanDir)) continue;
    for (const item of linuxBins) {
      pushUnique(item.name, path.join(cleanDir, item.bin));
    }
  }

  return candidates;
}

export async function detectLocalBrowser(customPath?: string): Promise<DetectedBrowser | null> {
  const trimmedCustom = customPath?.trim() ?? "";
  if (trimmedCustom) {
    const cacheKey = `custom::${trimmedCustom}`;
    if (cachedBrowserKey === cacheKey && cachedBrowserResult) {
      return cachedBrowserResult;
    }
    const resolvedCustom = await resolveExecutablePath(trimmedCustom);
    if (!resolvedCustom) {
      clearBrowserDetectionCache();
      throw new NonRetryableRenderError(
        `自定义浏览器路径无效或不可执行：${trimmedCustom}。请检查插件设置中的 Chrome / Chromium 路径，或清空以自动探测本机浏览器。`,
      );
    }
    const foundCustom: DetectedBrowser = { name: "Custom Browser", executablePath: resolvedCustom };
    cachedBrowserKey = cacheKey;
    cachedBrowserResult = foundCustom;
    return foundCustom;
  }

  const envPath = process.env.PASEO_CHROME_PATH?.trim() || process.env.CHROME_PATH?.trim() || "";
  const cacheKey = `auto::${envPath}`;
  if (cachedBrowserKey === cacheKey && cachedBrowserResult) {
    return cachedBrowserResult;
  }

  const candidates: BrowserCandidate[] = [];
  if (envPath) {
    candidates.push({ name: "Configured Browser", path: envPath });
  }
  candidates.push(...getPlatformBrowserCandidates());

  let found: DetectedBrowser | null = null;
  for (const candidate of candidates) {
    const resolvedPath = await resolveExecutablePath(candidate.path);
    if (resolvedPath) {
      found = { name: candidate.name, executablePath: resolvedPath };
      break;
    }
  }

  if (found) {
    cachedBrowserKey = cacheKey;
    cachedBrowserResult = found;
  }
  return found;
}

class CdpConnection {
  private ws: WebSocket;
  private nextId = 1;
  private pending = new Map<number, CdpPending>();
  private closed = false;
  private onCloseCallback: () => void;

  private constructor(ws: WebSocket, onClose: () => void) {
    this.ws = ws;
    this.onCloseCallback = onClose;

    ws.addEventListener("message", (event) => {
      const raw = typeof event.data === "string" ? event.data : String(event.data);
      let msg: CdpMessage;
      try {
        msg = JSON.parse(raw) as CdpMessage;
      } catch {
        return;
      }
      if (typeof msg.id !== "number") return;
      const entry = this.pending.get(msg.id);
      if (!entry) return;
      this.pending.delete(msg.id);
      clearTimeout(entry.timer);
      if (msg.error) {
        entry.reject(new Error(msg.error.message ?? `CDP error ${msg.error.code ?? "unknown"}`));
      } else {
        entry.resolve(msg.result);
      }
    });

    ws.addEventListener("close", () => {
      this.failAll(new Error("Chrome CDP connection closed"));
    });

    ws.addEventListener("error", () => {
      this.failAll(new Error("Chrome CDP WebSocket error"));
    });
  }

  static async connect(wsUrl: string, onClose: () => void): Promise<CdpConnection> {
    if (typeof globalThis.WebSocket !== "function") {
      throw new NonRetryableRenderError(
        "Node runtime does not provide global WebSocket required for Chrome CDP.",
      );
    }
    const safeWsUrl = assertLoopbackWsUrl(wsUrl);
    return await new Promise<CdpConnection>((resolve, reject) => {
      const ws = new globalThis.WebSocket(safeWsUrl);
      let settled = false;

      const cleanup = () => {
        clearTimeout(timer);
        ws.removeEventListener("open", onOpen);
        ws.removeEventListener("error", onError);
        ws.removeEventListener("close", onEarlyClose);
      };

      const fail = (err: Error) => {
        if (settled) return;
        settled = true;
        cleanup();
        try {
          ws.close();
        } catch {
          // ignore
        }
        reject(err);
      };

      const onOpen = () => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(new CdpConnection(ws, onClose));
      };

      const onError = () => {
        fail(new Error("Failed to connect to Chrome DevTools WebSocket"));
      };

      const onEarlyClose = () => {
        fail(new Error("Chrome DevTools WebSocket closed before opening"));
      };

      const timer = setTimeout(() => {
        fail(new Error("Timed out connecting to Chrome DevTools WebSocket"));
      }, LAUNCH_TIMEOUT_MS);

      ws.addEventListener("open", onOpen);
      ws.addEventListener("error", onError);
      ws.addEventListener("close", onEarlyClose);
    });
  }

  private failAll(error: Error): void {
    if (this.closed) return;
    this.closed = true;
    for (const entry of this.pending.values()) {
      clearTimeout(entry.timer);
      entry.reject(error);
    }
    this.pending.clear();
    this.onCloseCallback();
  }

  isOpen(): boolean {
    return !this.closed && this.ws.readyState === globalThis.WebSocket.OPEN;
  }

  send<T = unknown>(
    method: string,
    params?: Record<string, unknown>,
    sessionId?: string,
    timeoutMs = CDP_CALL_TIMEOUT_MS,
  ): Promise<T> {
    if (!this.isOpen()) {
      return Promise.reject(new Error("Chrome CDP connection is not open"));
    }
    const id = this.nextId++;
    const payload: Record<string, unknown> = { id, method };
    if (params) payload.params = params;
    if (sessionId) payload.sessionId = sessionId;

    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP call timed out: ${method}`));
      }, timeoutMs);

      this.pending.set(id, {
        resolve: resolve as (v: unknown) => void,
        reject,
        timer,
      });

      try {
        this.ws.send(JSON.stringify(payload));
      } catch (err) {
        this.pending.delete(id);
        clearTimeout(timer);
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  }

  close(): void {
    this.closed = true;
    try {
      this.ws.close();
    } catch {
      // ignore
    }
    for (const entry of this.pending.values()) {
      clearTimeout(entry.timer);
      entry.reject(new Error("Chrome CDP connection closed"));
    }
    this.pending.clear();
  }
}

export interface RenderHtmlOptions {
  html: string;
  viewportWidth: number;
  scale: number;
  transparentBackground: boolean;
  optimizeForSpeed?: boolean;
  customChromePath?: string;
}

export interface RenderHtmlResult {
  readonly bytes: Uint8Array;
  readonly width: number;
  readonly height: number;
  readonly measuredHeight: number;
  readonly maxHeight: number;
  readonly effectiveScale: number;
  readonly truncated: boolean;
}

export class ChromeRenderer {
  private proc: ChildProcess | null = null;
  private cdp: CdpConnection | null = null;
  private warmPage: WarmPageState | null = null;
  private userDataDir: string | null = null;
  private launchedExecutable: string | null = null;
  private launchPromise: Promise<CdpConnection> | null = null;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private idleSeq = 0;
  private queue: Promise<unknown> = Promise.resolve();
  private pendingCount = 0;
  private queuedRenderCount = 0;
  private warmPageResetScheduled = false;
  private warmPageNeedsReset = false;
  private readonly activeShutdowns = new Set<Promise<void>>();
  private disposed = false;

  private isProcAlive(proc: ChildProcess | null): proc is ChildProcess {
    return proc !== null && proc.exitCode === null && proc.signalCode === null;
  }

  private cancelIdleShutdown(): void {
    this.idleSeq += 1;
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
  }

  /**
   * Starts the headless browser and attaches a warm blank page in the background
   * so the first screenshot completes in ~50–100ms instead of paying Chrome cold boot.
   */
  warmup(customChromePath?: string): void {
    if (this.disposed || this.pendingCount >= MAX_QUEUE_LENGTH) return;
    this.pendingCount += 1;
    const task = this.queue.then(async () => {
      if (this.disposed) return;
      this.cancelIdleShutdown();
      try {
        const cdp = await this.ensureBrowser(customChromePath);
        if (this.disposed) {
          await this.shutdownBrowser();
          return;
        }
        await this.ensureWarmPage(cdp);
        if (this.disposed) {
          await this.shutdownBrowser();
          return;
        }
      } catch {
        await this.shutdownBrowser();
      } finally {
        if (!this.disposed && this.proc) {
          this.scheduleIdleShutdown();
        }
      }
    });
    this.queue = task
      .catch(() => undefined)
      .finally(() => {
        this.pendingCount = Math.max(0, this.pendingCount - 1);
      });
  }

  async renderHtmlToPngWithMeta(options: RenderHtmlOptions): Promise<RenderHtmlResult> {
    if (this.disposed) {
      throw new NonRetryableRenderError("Chrome renderer has been disposed");
    }
    if (this.pendingCount >= MAX_QUEUE_LENGTH) {
      throw new NonRetryableRenderError("图片渲染队列已满，请稍后重试");
    }

    this.pendingCount += 1;
    this.queuedRenderCount += 1;
    const task = this.queue.then(() => this.executeRenderWithRetry(options));
    this.queue = task
      .catch(() => undefined)
      .finally(() => {
        this.queuedRenderCount = Math.max(0, this.queuedRenderCount - 1);
        this.pendingCount = Math.max(0, this.pendingCount - 1);
      });
    return await task;
  }

  async renderHtmlToPng(options: RenderHtmlOptions): Promise<Uint8Array> {
    const result = await this.renderHtmlToPngWithMeta(options);
    return result.bytes;
  }

  private staleProfilesPruned = false;
  private onIdleShutdownCb?: () => void;
  private launchAbortCallback: (() => void) | null = null;

  setOnIdleShutdown(cb: (() => void) | undefined): void {
    this.onIdleShutdownCb = cb;
  }

  private scheduleIdleShutdown(): void {
    if (this.disposed) return;
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
    }
    const scheduledSeq = ++this.idleSeq;
    this.idleTimer = setTimeout(() => {
      this.idleTimer = null;
      if (this.disposed || this.idleSeq !== scheduledSeq) return;
      const task = this.queue.then(async () => {
        if (this.disposed || this.idleSeq !== scheduledSeq) return;
        await this.shutdownBrowser();
        this.onIdleShutdownCb?.();
      });
      this.queue = task.catch(() => undefined);
    }, IDLE_SHUTDOWN_MS);
    (this.idleTimer as unknown as { unref?: () => void }).unref?.();
  }

  private async ensureBrowser(customChromePath?: string): Promise<CdpConnection> {
    const detected = await detectLocalBrowser(customChromePath);
    if (this.disposed) {
      throw new NonRetryableRenderError("Chrome renderer has been disposed");
    }
    if (!detected) {
      throw new NonRetryableRenderError(
        "未检测到本机 Chrome / Chromium 浏览器。请安装 Google Chrome，或在插件设置中配置浏览器可执行文件路径。",
      );
    }

    if (
      this.cdp &&
      this.cdp.isOpen() &&
      this.isProcAlive(this.proc) &&
      this.launchedExecutable === detected.executablePath
    ) {
      return this.cdp;
    }

    if (this.launchedExecutable && this.launchedExecutable !== detected.executablePath) {
      await this.shutdownBrowser();
    }
    if (this.disposed) {
      throw new NonRetryableRenderError("Chrome renderer has been disposed");
    }

    if (this.launchPromise) {
      return await this.launchPromise;
    }

    this.launchPromise = this.launchBrowser(detected.executablePath).finally(() => {
      this.launchPromise = null;
    });
    return await this.launchPromise;
  }

  private async launchBrowser(executablePath: string): Promise<CdpConnection> {
    await this.shutdownBrowser();
    if (this.disposed) {
      throw new NonRetryableRenderError("Chrome renderer disposed during launch");
    }

    if (!this.staleProfilesPruned) {
      this.staleProfilesPruned = true;
      void pruneStaleChromeProfilesOnce();
    }

    try {
      const tempDir = await mkdtemp(path.join(os.tmpdir(), STALE_PROFILE_PREFIX));
      this.userDataDir = tempDir;
      if (this.disposed) {
        throw new NonRetryableRenderError("Chrome renderer disposed during launch");
      }

      const args = [
        "--headless=new",
        "--disable-gpu",
        "--disable-crash-reporter",
        "--no-crash-upload",
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-extensions",
        "--disable-background-networking",
        "--disable-component-update",
        "--disable-sync",
        "--disable-default-apps",
        "--disable-dev-shm-usage",
        "--hide-scrollbars",
        "--mute-audio",
        "--font-render-hinting=none",
        "--remote-debugging-address=127.0.0.1",
        "--remote-debugging-port=0",
        `--user-data-dir=${tempDir}`,
        "about:blank",
      ];

      let proc: ChildProcess;
      try {
        proc = spawn(executablePath, args, {
          stdio: ["ignore", "ignore", "pipe"],
          detached: process.platform !== "win32",
          windowsHide: true,
        });
      } catch (err) {
        clearBrowserDetectionCache();
        const message = err instanceof Error ? err.message : String(err);
        throw new NonRetryableRenderError(`无法启动浏览器 (${executablePath}): ${message}`, {
          cause: err,
        });
      }

      this.proc = proc;
      this.launchedExecutable = executablePath;
      if (this.disposed) {
        throw new NonRetryableRenderError("Chrome renderer disposed during launch");
      }

      const wsUrl = await new Promise<string>((resolve, reject) => {
        let stderrBuf = "";
        let settled = false;

        const cleanup = () => {
          clearTimeout(timer);
          if (this.launchAbortCallback === abortLaunch) {
            this.launchAbortCallback = null;
          }
          proc.stderr?.off("data", onStderrData);
          proc.stderr?.resume();
          proc.off("error", onProcError);
          proc.off("exit", onProcExit);
        };

        const finishResolve = (url: string) => {
          if (settled) return;
          settled = true;
          cleanup();
          resolve(url);
        };

        const finishReject = (err: Error) => {
          if (settled) return;
          settled = true;
          cleanup();
          reject(err);
        };

        const abortLaunch = () => {
          finishReject(new NonRetryableRenderError("Chrome renderer disposed during launch"));
        };
        this.launchAbortCallback = abortLaunch;
        if (this.disposed) {
          abortLaunch();
          return;
        }

        const timer = setTimeout(() => {
          finishReject(new Error(`启动无头 Chrome 超时。stderr: ${stderrBuf.slice(-400)}`));
        }, LAUNCH_TIMEOUT_MS);

        const onStderrData = (chunk: Buffer) => {
          const text = chunk.toString("utf8");
          stderrBuf += text;
          if (stderrBuf.length > 8000) {
            stderrBuf = stderrBuf.slice(-4000);
          }
          // Require line terminator so chunked stderr packets never truncate the WS URL.
          const match = stderrBuf.match(/DevTools listening on (ws:\/\/[^\s]+)\r?\n/);
          if (match) {
            finishResolve(match[1]);
          }
        };

        const onProcError = (err: Error) => {
          clearBrowserDetectionCache();
          const code = (err as NodeJS.ErrnoException).code;
          if (code === "ENOENT" || code === "EACCES" || code === "EPERM") {
            finishReject(
              new NonRetryableRenderError(`无法启动浏览器 (${executablePath}): ${err.message}`, {
                cause: err,
              }),
            );
            return;
          }
          finishReject(
            new Error(`无法启动浏览器 (${executablePath}): ${err.message}`, { cause: err }),
          );
        };

        const onProcExit = (code: number | null, signal: NodeJS.Signals | null) => {
          finishReject(
            new Error(
              `无头 Chrome 意外退出 (code=${code ?? "null"}, signal=${signal ?? "null"}): ${stderrBuf.slice(-300)}`,
            ),
          );
        };

        proc.stderr?.on("data", onStderrData);
        proc.on("error", onProcError);
        proc.on("exit", onProcExit);
      });

      const safeWsUrl = assertLoopbackWsUrl(wsUrl);

      if (this.disposed) {
        throw new NonRetryableRenderError("Chrome renderer disposed during launch");
      }

      const cdp = await CdpConnection.connect(safeWsUrl, () => {
        if (this.cdp === cdp) {
          this.cdp = null;
          this.warmPage = null;
        }
      });
      this.cdp = cdp;

      if (this.disposed) {
        throw new NonRetryableRenderError("Chrome renderer disposed during launch");
      }

      proc.once("exit", () => {
        if (this.proc === proc) {
          const orphanDir = this.userDataDir;
          this.proc = null;
          this.warmPage = null;
          this.userDataDir = null;
          this.cdp?.close();
          this.cdp = null;
          // Ensure any remaining helper processes in the detached process group exit before removing profile dir.
          this.signalProcessGroupOrChild(proc, "SIGKILL");
          if (orphanDir) {
            void removeDirWithRetry(orphanDir);
          }
        }
      });

      return cdp;
    } catch (err) {
      await this.shutdownBrowser();
      throw err;
    }
  }

  private async ensureWarmPage(cdp: CdpConnection): Promise<WarmPageState> {
    if (this.warmPage) {
      return this.warmPage;
    }

    // Reuse the initial about:blank page target spawned by Chrome CLI instead of leaking a 2nd idle tab.
    let targetId: string | null = null;
    try {
      const existing = await cdp.send<CdpGetTargetsResult>("Target.getTargets", {});
      const pageTarget = existing.targetInfos?.find(
        (t) => t.type === "page" && (t.url === "about:blank" || t.url === ""),
      );
      if (pageTarget?.targetId) {
        targetId = pageTarget.targetId;
      }
    } catch {
      // Fallback to creating a fresh target below.
    }

    if (!targetId) {
      const created = await cdp.send<CdpCreateTargetResult>("Target.createTarget", {
        url: "about:blank",
      });
      targetId = created.targetId;
    }

    const attached = await cdp.send<CdpAttachTargetResult>("Target.attachToTarget", {
      targetId,
      flatten: true,
    });
    const sessionId = attached.sessionId;
    const [, frameTree] = await Promise.all([
      cdp.send("Page.enable", {}, sessionId),
      cdp.send<CdpFrameTreeResult>("Page.getFrameTree", {}, sessionId),
    ]);

    const page: WarmPageState = {
      targetId,
      sessionId,
      frameId: frameTree.frameTree.frame.id,
      fontsReady: false,
      lastWidth: 0,
      lastHeight: 0,
      lastScale: 0,
      lastTransparent: null,
    };
    this.warmPage = page;
    return page;
  }

  private async resetWarmPage(cdp: CdpConnection, page: WarmPageState): Promise<void> {
    if (this.disposed || !cdp.isOpen() || this.warmPage !== page) return;
    try {
      const nav = await cdp.send<CdpNavigateResult>(
        "Page.navigate",
        { url: "about:blank" },
        page.sessionId,
        WARM_PAGE_RESET_TIMEOUT_MS,
      );
      if (nav?.frameId) {
        page.frameId = nav.frameId;
      }
      await cdp.send(
        "Emulation.setDeviceMetricsOverride",
        {
          width: 320,
          height: 200,
          deviceScaleFactor: 1,
          mobile: false,
        },
        page.sessionId,
        WARM_PAGE_RESET_TIMEOUT_MS,
      );
      // Flush renderer navigation/surface shrink synchronously before returning to idle.
      await cdp.send(
        "Runtime.evaluate",
        { expression: "void 0", returnByValue: true },
        page.sessionId,
        WARM_PAGE_RESET_TIMEOUT_MS,
      );
      page.lastWidth = 320;
      page.lastHeight = 200;
      page.lastScale = 1;
    } catch {
      if (this.warmPage === page) {
        this.warmPage = null;
      }
      if (cdp.isOpen()) {
        void cdp
          .send("Target.closeTarget", { targetId: page.targetId }, undefined, 1_000)
          .catch(() => undefined);
      }
    }
  }

  private scheduleWarmPageReset(): void {
    if (this.disposed || this.warmPageResetScheduled) return;
    this.warmPageResetScheduled = true;
    this.queue = this.queue
      .then(async () => {
        this.warmPageResetScheduled = false;
        if (this.disposed || !this.warmPageNeedsReset) return;
        // Skip resetting while another render is already queued behind us;
        // that render will overwrite the page and re-arm reset once the queue drains.
        if (this.queuedRenderCount > 0) return;
        const cdp = this.cdp;
        const page = this.warmPage;
        this.warmPageNeedsReset = false;
        if (cdp && page && cdp.isOpen()) {
          await this.resetWarmPage(cdp, page);
        }
      })
      .catch(() => undefined);
  }

  private async executeRenderWithRetry(options: RenderHtmlOptions): Promise<RenderHtmlResult> {
    try {
      return await this.executeRender(options);
    } catch (err) {
      // Fully reset browser & warm page on failure so a wedged process self-heals cleanly.
      await this.shutdownBrowser();
      if (this.disposed || isNonRetryableError(err)) {
        throw err;
      }
      try {
        return await this.executeRender(options);
      } catch (retryErr) {
        // Shut down a potentially wedged Chrome process on retry failure instead of leaving it idle for 90s.
        await this.shutdownBrowser();
        throw retryErr;
      }
    }
  }

  private async executeRender(options: RenderHtmlOptions): Promise<RenderHtmlResult> {
    this.cancelIdleShutdown();
    if (this.disposed) {
      throw new NonRetryableRenderError("Chrome renderer has been disposed");
    }

    let activeCdp: CdpConnection | null = null;
    let activePage: WarmPageState | null = null;

    try {
      const cdp = await this.ensureBrowser(options.customChromePath);
      const page = await this.ensureWarmPage(cdp);
      this.warmPageNeedsReset = false;
      activeCdp = cdp;
      activePage = page;
      const { sessionId, frameId } = page;

      const width = Math.max(320, Math.min(1600, Math.round(options.viewportWidth)));
      const requestedScale = Math.max(1, Math.min(3, options.scale));

      // Reset viewport height to a compact baseline before measuring so shrinking from
      // a previously tall card to a short card never leaves stale trailing whitespace.
      const setupCalls: Promise<unknown>[] = [];
      if (page.lastWidth !== width || page.lastScale !== requestedScale || page.lastHeight !== 200) {
        setupCalls.push(
          cdp.send(
            "Emulation.setDeviceMetricsOverride",
            {
              width,
              height: 200,
              deviceScaleFactor: requestedScale,
              mobile: false,
            },
            sessionId,
          ),
        );
        page.lastWidth = width;
        page.lastHeight = 200;
        page.lastScale = requestedScale;
      }

      if (page.lastTransparent !== options.transparentBackground) {
        setupCalls.push(
          cdp.send(
            "Emulation.setDefaultBackgroundColorOverride",
            options.transparentBackground
              ? { color: { r: 0, g: 0, b: 0, a: 0 } }
              : {},
            sessionId,
          ),
        );
        page.lastTransparent = options.transparentBackground;
      }

      if (setupCalls.length > 0) {
        await Promise.all(setupCalls);
      }

      await cdp.send(
        "Page.setDocumentContent",
        {
          frameId,
          html: options.html,
        },
        sessionId,
      );

      // On warm page, system fonts are already cached; wait only 1 rAF (plus fonts.ready on first paint)
      const measureExpr = page.fontsReady ? FAST_MEASURE_EXPR : FIRST_PAINT_MEASURE_EXPR;

      const measureRes = await cdp.send<CdpEvalResult>(
        "Runtime.evaluate",
        {
          expression: measureExpr,
          awaitPromise: true,
          returnByValue: true,
        },
        sessionId,
      );

      if (measureRes.exceptionDetails) {
        throw new Error(
          measureRes.exceptionDetails.exception?.description ??
            measureRes.exceptionDetails.text ??
            "Failed to measure rendered share card",
        );
      }
      page.fontsReady = true;

      const measured = measureRes.result?.value as { width?: number; height?: number } | undefined;
      let finalWidth = Math.max(width, Math.min(1800, Math.ceil(measured?.width ?? width)));
      let measuredHeight = Math.max(120, Math.ceil(measured?.height ?? 600));
      let finalHeight = Math.min(MAX_SURFACE_PIXELS, measuredHeight);

      let effectiveScale = requestedScale;
      if (finalHeight * effectiveScale > MAX_SURFACE_PIXELS) {
        effectiveScale = Math.max(
          1,
          Math.floor((MAX_SURFACE_PIXELS / finalHeight) * 10) / 10,
        );
      }

      if (
        page.lastWidth !== finalWidth ||
        page.lastHeight !== finalHeight ||
        page.lastScale !== effectiveScale
      ) {
        await cdp.send(
          "Emulation.setDeviceMetricsOverride",
          {
            width: finalWidth,
            height: finalHeight,
            deviceScaleFactor: effectiveScale,
            mobile: false,
          },
          sessionId,
        );
        page.lastWidth = finalWidth;
        page.lastHeight = finalHeight;
        page.lastScale = effectiveScale;
      }

      // When scale was downgraded for a very tall card, font metrics/line-wrapping may shift slightly;
      // re-measure once so the bottom footer is never clipped.
      if (effectiveScale !== requestedScale) {
        const remeasureRes = await cdp.send<CdpEvalResult>(
          "Runtime.evaluate",
          {
            expression: FAST_MEASURE_EXPR,
            awaitPromise: true,
            returnByValue: true,
          },
          sessionId,
        );
        if (!remeasureRes.exceptionDetails) {
          const remeasured = remeasureRes.result?.value as
            | { width?: number; height?: number }
            | undefined;
          const nextWidth = Math.max(
            width,
            Math.min(1800, Math.ceil(remeasured?.width ?? finalWidth)),
          );
          const nextMeasuredHeight = Math.max(120, Math.ceil(remeasured?.height ?? measuredHeight));
          measuredHeight = nextMeasuredHeight;
          const nextHeight = Math.min(MAX_SURFACE_PIXELS, nextMeasuredHeight);
          let nextScale = effectiveScale;
          if (nextHeight * nextScale > MAX_SURFACE_PIXELS) {
            nextScale = Math.max(1, Math.floor((MAX_SURFACE_PIXELS / nextHeight) * 10) / 10);
          }
          if (
            nextWidth !== finalWidth ||
            nextHeight !== finalHeight ||
            nextScale !== effectiveScale
          ) {
            finalWidth = nextWidth;
            finalHeight = nextHeight;
            effectiveScale = nextScale;
            await cdp.send(
              "Emulation.setDeviceMetricsOverride",
              {
                width: finalWidth,
                height: finalHeight,
                deviceScaleFactor: effectiveScale,
                mobile: false,
              },
              sessionId,
            );
            page.lastWidth = finalWidth;
            page.lastHeight = finalHeight;
            page.lastScale = effectiveScale;
          }
        }
      }

      const shot = await cdp.send<CdpScreenshotResult>(
        "Page.captureScreenshot",
        {
          format: "png",
          fromSurface: true,
          captureBeyondViewport: true,
          optimizeForSpeed: options.optimizeForSpeed === true,
          clip: {
            x: 0,
            y: 0,
            width: finalWidth,
            height: finalHeight,
            scale: 1,
          },
        },
        sessionId,
      );

      const buffer = Buffer.from(shot.data, "base64");
      let bytes: Uint8Array = new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
      const truncated = measuredHeight > MAX_SURFACE_PIXELS;
      if (truncated) {
        const metaJson = JSON.stringify({
          truncated: true,
          measuredHeight,
          maxHeight: MAX_SURFACE_PIXELS,
          effectiveScale,
        });
        bytes = embedPngTextChunkBeforeIend(bytes, PNG_SHARE_META_KEYWORD, metaJson);
      }

      // Coalesce warm-page shrink asynchronously when the render queue drains so PNG
      // returns immediately without waiting for serial CDP round-trips or running
      // redundant resets for back-to-back renders.
      if (activeCdp && activePage && !this.disposed) {
        this.warmPageNeedsReset = true;
        this.scheduleWarmPageReset();
      }
      return {
        bytes,
        width: finalWidth,
        height: finalHeight,
        measuredHeight,
        maxHeight: MAX_SURFACE_PIXELS,
        effectiveScale,
        truncated,
      };
    } finally {
      if (!this.disposed && this.proc) {
        this.scheduleIdleShutdown();
      }
    }
  }

  private waitForProcExit(proc: ChildProcess, timeoutMs: number): Promise<void> {
    if (!this.isProcAlive(proc)) return Promise.resolve();
    return new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        proc.off("exit", onExit);
        resolve();
      }, timeoutMs);
      const onExit = () => {
        clearTimeout(timer);
        resolve();
      };
      proc.once("exit", onExit);
    });
  }

  private isProcessGroupAlive(pid: number): boolean {
    if (process.platform === "win32" || pid <= 0) return false;
    try {
      process.kill(-pid, 0);
      return true;
    } catch (err) {
      return (err as NodeJS.ErrnoException)?.code === "EPERM";
    }
  }

  private signalProcessGroupOrChild(proc: ChildProcess, signal: NodeJS.Signals): void {
    const pid = proc.pid;
    if (process.platform !== "win32" && pid !== undefined && pid > 0) {
      try {
        process.kill(-pid, signal);
        return;
      } catch {
        // Fall through to direct child signal if main process is still alive
      }
    }
    if (this.isProcAlive(proc)) {
      try {
        proc.kill(signal);
      } catch {
        // ignore
      }
    }
  }

  private async killProcessTree(proc: ChildProcess): Promise<void> {
    proc.stderr?.removeAllListeners("data");
    proc.stderr?.resume();
    const pid = proc.pid;

    if (this.isProcAlive(proc)) {
      // Give Browser.close a brief grace window to exit cleanly on all platforms (including Windows).
      await this.waitForProcExit(proc, 400);
    }

    if (!this.isProcAlive(proc)) {
      // Main Chrome process already exited, but detached helper children (renderer/network/crashpad)
      // may still hold locks on `userDataDir`. Reap any remaining members of the process group.
      if (process.platform !== "win32" && pid !== undefined && pid > 0 && this.isProcessGroupAlive(pid)) {
        this.signalProcessGroupOrChild(proc, "SIGTERM");
        await new Promise((r) => setTimeout(r, 150));
        if (this.isProcessGroupAlive(pid)) {
          this.signalProcessGroupOrChild(proc, "SIGKILL");
          await new Promise((r) => setTimeout(r, 100));
        }
      }
      return;
    }

    if (process.platform === "win32") {
      try {
        await terminateProcess(proc, "SIGKILL");
      } catch {
        this.signalProcessGroupOrChild(proc, "SIGKILL");
      }
      await this.waitForProcExit(proc, 500);
      return;
    }

    try {
      this.signalProcessGroupOrChild(proc, "SIGTERM");
      await this.waitForProcExit(proc, BROWSER_CLOSE_TIMEOUT_MS);
      if (this.isProcAlive(proc) || (pid !== undefined && pid > 0 && this.isProcessGroupAlive(pid))) {
        this.signalProcessGroupOrChild(proc, "SIGKILL");
        if (this.isProcAlive(proc)) {
          void terminateProcess(proc, "SIGKILL").catch(() => undefined);
          await this.waitForProcExit(proc, 500);
        } else {
          await new Promise((r) => setTimeout(r, 100));
        }
      }
    } catch {
      this.signalProcessGroupOrChild(proc, "SIGKILL");
      void terminateProcess(proc, "SIGKILL").catch(() => undefined);
      await this.waitForProcExit(proc, 500);
    }
  }

  private async shutdownBrowser(): Promise<void> {
    this.cancelIdleShutdown();
    this.warmPageNeedsReset = false;

    // Capture all live handles synchronously before any await so a concurrent
    // launch or render can never have its newly created handles clobbered.
    const cdp = this.cdp;
    const proc = this.proc;
    const dir = this.userDataDir;
    this.warmPage = null;
    this.cdp = null;
    this.proc = null;
    this.userDataDir = null;
    this.launchedExecutable = null;

    if (cdp || proc || dir) {
      const cleanupTask = (async () => {
        if (cdp) {
          try {
            if (cdp.isOpen()) {
              await cdp
                .send("Browser.close", undefined, undefined, BROWSER_CLOSE_TIMEOUT_MS)
                .catch(() => undefined);
            }
          } finally {
            cdp.close();
          }
        }

        if (proc) {
          await this.killProcessTree(proc);
        }

        if (dir) {
          await removeDirWithRetry(dir);
        }
      })();

      this.activeShutdowns.add(cleanupTask);
      cleanupTask.finally(() => {
        this.activeShutdowns.delete(cleanupTask);
      });
    }

    if (this.activeShutdowns.size > 0) {
      await Promise.all([...this.activeShutdowns]);
    }
  }

  /**
   * Best-effort synchronous teardown invoked on process `exit` so headless Chrome
   * and temporary profile directories are cleaned up even if the host exits abruptly.
   */
  disposeSync(): void {
    this.disposed = true;
    this.cancelIdleShutdown();
    this.warmPageNeedsReset = false;
    const cdp = this.cdp;
    const proc = this.proc;
    const dir = this.userDataDir;
    this.warmPage = null;
    this.cdp = null;
    this.proc = null;
    this.userDataDir = null;
    this.launchedExecutable = null;

    cdp?.close();
    if (proc) {
      const pid = proc.pid;
      if (this.isProcAlive(proc) || (pid !== undefined && pid > 0 && this.isProcessGroupAlive(pid))) {
        this.signalProcessGroupOrChild(proc, "SIGKILL");
      }
    }
    if (dir) {
      try {
        rmSync(dir, { recursive: true, force: true });
      } catch {
        // ignore
      }
    }
  }

  async dispose(): Promise<void> {
    this.disposed = true;
    this.cancelIdleShutdown();
    this.launchAbortCallback?.();
    await this.shutdownBrowser();
    await this.launchPromise?.catch(() => undefined);
    await this.queue.catch(() => undefined);
    await this.shutdownBrowser();
  }
}
