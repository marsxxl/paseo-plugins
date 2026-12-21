import { randomBytes } from "node:crypto";
import { createReadStream, promises as fs, realpathSync } from "node:fs";
import http, { type IncomingMessage, type Server, type ServerResponse } from "node:http";
import os from "node:os";
import path from "node:path";

const MIME_MAP: Record<string, string> = {
  html: "text/html; charset=utf-8",
  htm: "text/html; charset=utf-8",
  xhtml: "application/xhtml+xml; charset=utf-8",
  css: "text/css; charset=utf-8",
  js: "application/javascript; charset=utf-8",
  mjs: "application/javascript; charset=utf-8",
  json: "application/json; charset=utf-8",
  map: "application/json; charset=utf-8",
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  ico: "image/x-icon",
  bmp: "image/bmp",
  avif: "image/avif",
  heic: "image/heic",
  heif: "image/heif",
  tiff: "image/tiff",
  pdf: "application/pdf",
  mp4: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
  m4v: "video/mp4",
  ogv: "video/ogg",
  mkv: "video/x-matroska",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  m4a: "audio/mp4",
  ogg: "audio/ogg",
  flac: "audio/flac",
  aac: "audio/aac",
  opus: "audio/opus",
  woff: "font/woff",
  woff2: "font/woff2",
  ttf: "font/ttf",
  otf: "font/otf",
  csv: "text/csv; charset=utf-8",
  tsv: "text/tab-separated-values; charset=utf-8",
  md: "text/markdown; charset=utf-8",
  txt: "text/plain; charset=utf-8",
  xml: "application/xml; charset=utf-8",
  wasm: "application/wasm",
};

const MAX_QUOTE_FILES = 100;
const MAX_QUOTE_TOTAL_BYTES = 10 * 1024 * 1024;
const QUOTE_TMP_PREFIX = "paseo-file-dock-quotes-";
const STALE_QUOTE_DIR_MS = 60 * 60 * 1000;
const MAX_ROOT_TOKENS = 128;
const ROOT_TOKEN_TTL_MS = 30 * 60 * 1000;
const IDLE_SHUTDOWN_MS = 5 * 60 * 1000;
const CASE_INSENSITIVE_FS = process.platform === "darwin" || process.platform === "win32";

interface RegisteredPreviewRoot {
  readonly realRoot: string;
  /** When set, only this exact real file path may be served under this token (never sibling files). */
  readonly allowedSingleFile: string | null;
  expiresAt: number;
}

const SENSITIVE_EXACT_SEGMENTS = new Set([
  ".env",
  ".git",
  ".ssh",
  ".gnupg",
  ".aws",
  ".zshrc",
  ".bashrc",
  ".bash_profile",
  ".zprofile",
  ".gitconfig",
  ".npmrc",
  ".pypirc",
  ".netrc",
  ".mcp.json",
  ".ds_store",
  "id_rsa",
  "id_ed25519",
  "id_ecdsa",
  "credentials.json",
]);

const SENSITIVE_DIR_SEGMENTS = new Set([".git", ".ssh", ".gnupg", ".aws"]);

function isSensitivePathSegment(segment: string): boolean {
  const lower = segment.trim().toLowerCase();
  if (!lower) return false;
  if (SENSITIVE_EXACT_SEGMENTS.has(lower)) return true;
  if (
    lower.startsWith(".env.") ||
    lower.endsWith(".env") ||
    lower.startsWith("id_rsa") ||
    lower.startsWith("id_ed25519") ||
    lower.startsWith("id_ecdsa") ||
    lower.endsWith(".pem") ||
    lower.endsWith(".key") ||
    lower.endsWith(".p12") ||
    lower.endsWith(".pfx")
  ) {
    return true;
  }
  return false;
}

function hasSensitiveRelativeSegment(segments: readonly string[]): boolean {
  return segments.some((seg) => isSensitivePathSegment(seg));
}

function hasSensitiveDirectorySegment(realDir: string): boolean {
  const normalized = path.resolve(realDir);
  return normalized
    .split(/[\\/]+/)
    .some((seg) => SENSITIVE_DIR_SEGMENTS.has(seg.toLowerCase()));
}

function resolveRealPathOrFallback(dirPath: string): string {
  try {
    return realpathSync(dirPath);
  } catch {
    return path.resolve(dirPath);
  }
}

function isUnsafeDirectoryRoot(realDir: string): boolean {
  const normalized = path.resolve(realDir);
  // Filesystem root (e.g. "/", "C:\\")
  if (path.dirname(normalized) === normalized) return true;
  const home = path.resolve(os.homedir());
  const realHome = resolveRealPathOrFallback(home);
  const tmp = path.resolve(os.tmpdir());
  const realTmp = resolveRealPathOrFallback(tmp);
  const lower = normalized.toLowerCase();
  const unsafeExact = new Set(
    [
      home,
      realHome,
      tmp,
      realTmp,
      "/users",
      "/home",
      "/etc",
      "/var",
      "/tmp",
      "/private/tmp",
      "/private/etc",
      "/private/var",
      "/system",
      "/library",
      "/applications",
    ].map((p) => path.resolve(p).toLowerCase()),
  );
  if (unsafeExact.has(lower)) return true;
  // Never expose credential / dot-config roots as directory-wide origins.
  const homeRoots = realHome.toLowerCase() === home.toLowerCase() ? [home] : [home, realHome];
  const sensitiveRelDirs = [
    ".gemini",
    ".claude",
    ".codex",
    ".ssh",
    ".aws",
    ".kube",
    ".docker",
    ".gnupg",
    ".config",
    ".paseo",
    "Library",
  ];
  for (const baseHome of homeRoots) {
    for (const rel of sensitiveRelDirs) {
      if (isPathInside(path.join(baseHome, rel), normalized)) return true;
    }
  }
  return false;
}

export function guessMimeType(filePath: string): string {
  const ext = path.extname(filePath).slice(1).toLowerCase();
  return MIME_MAP[ext] ?? "application/octet-stream";
}

function normalizePathForCompare(p: string): string {
  const resolved = path.resolve(p);
  return CASE_INSENSITIVE_FS ? resolved.toLowerCase() : resolved;
}

function isPathInside(rootDir: string, candidate: string): boolean {
  const resolvedRoot = normalizePathForCompare(rootDir);
  const resolvedCandidate = normalizePathForCompare(candidate);
  if (resolvedCandidate === resolvedRoot) return true;
  const prefix = resolvedRoot.endsWith(path.sep) ? resolvedRoot : `${resolvedRoot}${path.sep}`;
  return resolvedCandidate.startsWith(prefix);
}

function isSamePath(a: string, b: string): boolean {
  return normalizePathForCompare(a) === normalizePathForCompare(b);
}

export interface StoredQuoteRecord {
  readonly quoteId: string;
  readonly title: string;
  readonly subtitle: string;
  readonly text: string;
  readonly sourceLabel?: string;
  readonly language?: string;
  readonly lineCount: number;
  readonly charCount: number;
  readonly locale: "zh" | "en";
  readonly previewUrl: string;
  readonly filePath: string;
  readonly createdAt: string;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildQuoteViewerHtml(quote: StoredQuoteRecord): string {
  const isZh = quote.locale === "zh";
  const pageTitle = escapeHtml(quote.title || (isZh ? "引用内容" : "Quoted Excerpt"));
  const badge = escapeHtml(
    quote.sourceLabel
      ? `${quote.sourceLabel} · ${quote.lineCount}${isZh ? " 行" : " lines"} · ${quote.charCount}${isZh ? " 字" : " chars"}`
      : `${isZh ? "对话引用" : "Chat Quote"} · ${quote.lineCount}${isZh ? " 行" : " lines"} · ${quote.charCount}${isZh ? " 字" : " chars"}`,
  );
  const copyLabel = isZh ? "复制全文" : "Copy Full Text";
  const copiedLabel = isZh ? "已复制" : "Copied";
  const bodyEscaped = escapeHtml(quote.text);

  return `<!doctype html>
<html lang="${isZh ? "zh-CN" : "en"}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${pageTitle}</title>
<style>
  :root {
    color-scheme: light dark;
    --bg: #f8f7f4;
    --card: #ffffff;
    --fg: #18181b;
    --muted: #6b7280;
    --border: rgba(24, 24, 27, 0.1);
    --accent: #c2410c;
    --code-bg: #f4f3ef;
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --bg: #111318;
      --card: #181b22;
      --fg: #f1f5f9;
      --muted: #94a3b8;
      --border: rgba(255, 255, 255, 0.1);
      --accent: #60a5fa;
      --code-bg: #0e1015;
    }
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 28px 20px 48px;
    background: var(--bg);
    color: var(--fg);
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    line-height: 1.65;
  }
  .wrap { max-width: 820px; margin: 0 auto; }
  .card {
    background: var(--card);
    border: 1px solid var(--border);
    border-radius: 14px;
    overflow: hidden;
    box-shadow: 0 10px 30px rgba(0, 0, 0, 0.06);
  }
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 14px 18px;
    border-bottom: 1px solid var(--border);
    flex-wrap: wrap;
  }
  .meta { min-width: 0; flex: 1; }
  .title {
    margin: 0;
    font-size: 15px;
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .sub {
    margin-top: 3px;
    font-size: 12px;
    color: var(--muted);
  }
  button.copy-btn {
    border: 1px solid var(--border);
    background: transparent;
    color: var(--accent);
    font-size: 12.5px;
    font-weight: 600;
    padding: 6px 12px;
    border-radius: 8px;
    cursor: pointer;
    flex-shrink: 0;
  }
  button.copy-btn:hover { background: var(--code-bg); }
  pre.content {
    margin: 0;
    padding: 18px 20px;
    white-space: pre-wrap;
    word-break: break-word;
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "PingFang SC", sans-serif;
    font-size: 13.5px;
    line-height: 1.7;
    background: var(--card);
    color: var(--fg);
  }
</style>
</head>
<body>
  <div class="wrap">
    <div class="card">
      <div class="head">
        <div class="meta">
          <h1 class="title">❝ ${pageTitle}</h1>
          <div class="sub">${badge}</div>
        </div>
        <button class="copy-btn" id="copyBtn" type="button">${copyLabel}</button>
      </div>
      <pre class="content" id="quoteBody">${bodyEscaped}</pre>
    </div>
  </div>
  <script>
    const btn = document.getElementById("copyBtn");
    const body = document.getElementById("quoteBody");
    btn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(body.textContent || "");
        btn.textContent = ${JSON.stringify(copiedLabel)};
        setTimeout(() => { btn.textContent = ${JSON.stringify(copyLabel)}; }, 1600);
      } catch {}
    });
  </script>
</body>
</html>`;
}

function closeHttpServer(server: Server): Promise<void> {
  return new Promise<void>((resolve) => {
    try {
      server.close(() => resolve());
      const withCloseAll = server as Server & { closeAllConnections?: () => void };
      withCloseAll.closeAllConnections?.();
    } catch {
      resolve();
    }
  });
}

/**
 * Loopback-only HTTP server (127.0.0.1, ephemeral port, per-root random token)
 * used to render interactive HTML, images, PDFs, media, and quoted excerpts.
 */
export class LocalPreviewServer {
  private readonly rootsByToken = new Map<string, RegisteredPreviewRoot>();
  private readonly tokenByRootKey = new Map<string, string>();
  private readonly quotesByToken = new Map<string, StoredQuoteRecord>();
  private readonly quoteBytesByToken = new Map<string, number>();
  private totalQuoteBytes = 0;
  private readonly quoteTmpDir = path.join(
    os.tmpdir(),
    `${QUOTE_TMP_PREFIX}${process.pid}-${randomBytes(4).toString("hex")}`,
  );
  private staleCleaned = false;
  private server: Server | null = null;
  private port: number | null = null;
  private startingPromise: Promise<number> | null = null;
  private closingServerPromise: Promise<void> | null = null;
  private idleShutdownTimer: ReturnType<typeof setTimeout> | null = null;
  private inFlightRequests = 0;
  private disposed = false;

  private clearIdleTimer(): void {
    if (this.idleShutdownTimer !== null) {
      clearTimeout(this.idleShutdownTimer);
      this.idleShutdownTimer = null;
    }
  }

  private touchIdleTimer(): void {
    this.clearIdleTimer();
    if (this.disposed || !this.server) return;
    const timer = setTimeout(() => {
      if (this.idleShutdownTimer === timer) {
        this.idleShutdownTimer = null;
      }
      void this.shutdownIfIdle();
    }, IDLE_SHUTDOWN_MS);
    timer.unref?.();
    this.idleShutdownTimer = timer;
  }

  private async shutdownIfIdle(): Promise<void> {
    if (this.disposed || !this.server) return;
    if (this.inFlightRequests > 0) {
      this.touchIdleTimer();
      return;
    }
    this.pruneExpiredRoots();
    const serverToClose = this.server;
    this.server = null;
    this.port = null;
    this.startingPromise = null;
    const closeTask = closeHttpServer(serverToClose).finally(() => {
      if (this.closingServerPromise === closeTask) {
        this.closingServerPromise = null;
      }
    });
    this.closingServerPromise = closeTask;
    await closeTask;
  }

  private removeRootToken(token: string, entry?: RegisteredPreviewRoot): void {
    const target = entry ?? this.rootsByToken.get(token);
    this.rootsByToken.delete(token);
    if (target) {
      const rootKey = target.allowedSingleFile
        ? `file:${target.allowedSingleFile}`
        : `dir:${target.realRoot}`;
      if (this.tokenByRootKey.get(rootKey) === token) {
        this.tokenByRootKey.delete(rootKey);
      }
    }
  }

  private pruneExpiredRoots(now = Date.now()): void {
    for (const [token, entry] of this.rootsByToken) {
      if (entry.expiresAt <= now) {
        this.removeRootToken(token, entry);
      }
    }
  }

  private pruneStaleQuoteDirsOnce(): void {
    if (this.staleCleaned) return;
    this.staleCleaned = true;
    const baseTmp = os.tmpdir();
    const ownName = path.basename(this.quoteTmpDir);
    void fs
      .readdir(baseTmp)
      .then(async (entries) => {
        const now = Date.now();
        for (const name of entries) {
          if (name === ownName) continue;
          if (name !== "paseo-file-dock-quotes" && !name.startsWith(QUOTE_TMP_PREFIX)) continue;
          const full = path.join(baseTmp, name);
          const stat = await fs.stat(full).catch(() => null);
          if (!stat?.isDirectory()) continue;
          if (now - stat.mtimeMs > STALE_QUOTE_DIR_MS) {
            await fs.rm(full, { recursive: true, force: true }).catch(() => undefined);
          }
        }
      })
      .catch(() => undefined);
  }

  async registerQuotePreview(input: {
    title: string;
    subtitle: string;
    text: string;
    sourceLabel?: string;
    language?: string;
    lineCount: number;
    charCount: number;
    locale: "zh" | "en";
  }): Promise<StoredQuoteRecord> {
    if (this.disposed) {
      throw new Error("LocalPreviewServer disposed");
    }
    const port = await this.ensureStarted();
    if (this.disposed) {
      throw new Error("LocalPreviewServer disposed");
    }
    this.pruneStaleQuoteDirsOnce();

    const quoteToken = randomBytes(18).toString("hex");
    await fs.mkdir(this.quoteTmpDir, { recursive: true, mode: 0o700 });

    const shortId = quoteToken.slice(0, 8);
    const filePath = path.join(this.quoteTmpDir, `quote-${shortId}.md`);
    const isCode = Boolean(input.sourceLabel && input.language && input.language !== "plain");
    const headerLines = [`# ${input.title}`, "", `> ${input.subtitle}`, ""];
    let mdContent: string;
    if (isCode) {
      const fence = input.text.includes("```") ? "````" : "```";
      mdContent = `${headerLines.join("\n")}${fence}${input.language}\n${input.text}\n${fence}\n`;
    } else {
      mdContent = `${headerLines.join("\n")}${input.text}\n`;
    }
    await fs.writeFile(filePath, mdContent, { encoding: "utf8", mode: 0o600 });
    if (this.disposed) {
      void fs.unlink(filePath).catch(() => undefined);
      throw new Error("LocalPreviewServer disposed");
    }

    const previewUrl = `http://127.0.0.1:${port}/q/${quoteToken}`;
    const record: StoredQuoteRecord = {
      quoteId: quoteToken,
      title: input.title,
      subtitle: input.subtitle,
      text: input.text,
      sourceLabel: input.sourceLabel,
      language: input.language,
      lineCount: input.lineCount,
      charCount: input.charCount,
      locale: input.locale,
      previewUrl,
      filePath,
      createdAt: new Date().toISOString(),
    };

    const quoteBytes =
      Buffer.byteLength(mdContent, "utf8") + Buffer.byteLength(input.text, "utf8");
    this.quotesByToken.set(quoteToken, record);
    this.quoteBytesByToken.set(quoteToken, quoteBytes);
    this.totalQuoteBytes += quoteBytes;
    while (
      this.quotesByToken.size > MAX_QUOTE_FILES ||
      (this.totalQuoteBytes > MAX_QUOTE_TOTAL_BYTES && this.quotesByToken.size > 1)
    ) {
      const oldest = this.quotesByToken.keys().next().value;
      if (!oldest) break;
      const evicted = this.quotesByToken.get(oldest);
      const evictedBytes = this.quoteBytesByToken.get(oldest) ?? 0;
      this.quotesByToken.delete(oldest);
      this.quoteBytesByToken.delete(oldest);
      this.totalQuoteBytes = Math.max(0, this.totalQuoteBytes - evictedBytes);
      if (evicted?.filePath) {
        void fs.unlink(evicted.filePath).catch(() => undefined);
      }
    }

    return record;
  }

  listRecentQuotes(queryRaw: string): StoredQuoteRecord[] {
    const q = queryRaw.trim().toLowerCase();
    const all = Array.from(this.quotesByToken.values()).reverse();
    if (!q) return all.slice(0, 20);
    return all
      .filter(
        (item) =>
          item.title.toLowerCase().includes(q) ||
          item.subtitle.toLowerCase().includes(q) ||
          item.text.toLowerCase().includes(q),
      )
      .slice(0, 20);
  }

  async registerFileUrl(absFilePath: string): Promise<string | null> {
    if (this.disposed) return null;
    let port: number;
    try {
      port = await this.ensureStarted();
    } catch (err) {
      if (this.disposed) return null;
      throw err;
    }
    if (this.disposed) return null;

    const resolved = path.resolve(absFilePath);
    const realFile = await fs.realpath(resolved).catch(() => resolved);
    if (this.disposed) return null;

    const parentDir = path.dirname(realFile);
    const realParentDir = await fs.realpath(parentDir).catch(() => parentDir);
    if (this.disposed) return null;
    const baseName = path.basename(realFile);

    // Broad system/home/credential roots — and explicitly registered sensitive files or files
    // inside sensitive dirs (.git/.ssh/.gnupg/.aws) — are restricted to single-file whitelisting
    // so that exact target works without exposing sibling sensitive files under a shared token.
    const singleFileOnly =
      isUnsafeDirectoryRoot(realParentDir) ||
      isSensitivePathSegment(baseName) ||
      hasSensitiveDirectorySegment(realParentDir);
    const now = Date.now();
    this.pruneExpiredRoots(now);
    const rootKey = singleFileOnly ? `file:${realFile}` : `dir:${realParentDir}`;
    const rootEntry: RegisteredPreviewRoot = {
      realRoot: realParentDir,
      allowedSingleFile: singleFileOnly ? realFile : null,
      expiresAt: now + ROOT_TOKEN_TTL_MS,
    };

    let rootToken = this.tokenByRootKey.get(rootKey);
    if (rootToken) {
      // Refresh LRU position and TTL
      this.rootsByToken.delete(rootToken);
      this.rootsByToken.set(rootToken, rootEntry);
    } else {
      rootToken = randomBytes(24).toString("hex");
      this.rootsByToken.set(rootToken, rootEntry);
      this.tokenByRootKey.set(rootKey, rootToken);
      // Cap tracked roots to avoid unbounded growth over long daemon uptime.
      while (this.rootsByToken.size > MAX_ROOT_TOKENS) {
        const oldestToken = this.rootsByToken.keys().next().value;
        if (!oldestToken) break;
        this.removeRootToken(oldestToken);
      }
    }

    this.touchIdleTimer();
    return `http://127.0.0.1:${port}/p/${rootToken}/${encodeURIComponent(baseName)}`;
  }

  private async ensureStarted(): Promise<number> {
    if (this.disposed) {
      throw new Error("LocalPreviewServer disposed");
    }
    if (this.port !== null && this.server !== null) {
      this.touchIdleTimer();
      return this.port;
    }
    if (this.startingPromise) return this.startingPromise;

    this.startingPromise = new Promise<number>((resolve, reject) => {
      const server = http.createServer((req, res) => {
        void this.handleRequest(req, res);
      });
      this.server = server;

      const onStartupError = (err: Error) => {
        if (this.server === server) this.server = null;
        this.startingPromise = null;
        reject(err);
      };
      server.once("error", onStartupError);

      server.listen(0, "127.0.0.1", () => {
        server.off("error", onStartupError);
        server.on("error", (err) => {
          console.error("[file-dock:preview] runtime server error:", err);
        });
        if (this.disposed) {
          this.startingPromise = null;
          if (this.server === server) this.server = null;
          void closeHttpServer(server);
          reject(new Error("LocalPreviewServer disposed"));
          return;
        }
        const addr = server.address();
        if (!addr || typeof addr === "string") {
          this.startingPromise = null;
          if (this.server === server) this.server = null;
          void closeHttpServer(server);
          reject(new Error("Failed to bind loopback preview server"));
          return;
        }
        this.port = addr.port;
        this.startingPromise = null;
        this.touchIdleTimer();
        resolve(addr.port);
      });
    });

    return this.startingPromise;
  }

  private async handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
    this.inFlightRequests += 1;
    let decremented = false;
    const finishInFlight = () => {
      if (decremented) return;
      decremented = true;
      this.inFlightRequests = Math.max(0, this.inFlightRequests - 1);
      this.touchIdleTimer();
    };
    res.once("finish", finishInFlight);
    res.once("close", finishInFlight);
    this.touchIdleTimer();

    try {
      // Reject DNS-rebinding Host headers; only allow exact loopback host:port.
      const hostHeader = (req.headers.host ?? "").trim().toLowerCase();
      const expectedHost = this.port !== null ? `127.0.0.1:${this.port}` : null;
      if (expectedHost && hostHeader !== expectedHost && hostHeader !== `[::1]:${this.port}`) {
        res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Forbidden host");
        return;
      }

      const rawUrl = req.url ?? "/";
      const parsedReqUrl = new URL(rawUrl, "http://127.0.0.1");
      const urlPath = parsedReqUrl.pathname;

      const method = req.method ?? "GET";
      if (method !== "GET" && method !== "HEAD") {
        res.writeHead(405, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Method Not Allowed");
        return;
      }

      const parts = urlPath.split("/").filter(Boolean);

      // Quote preview route: /q/<quoteToken>
      if (parts.length === 2 && parts[0] === "q") {
        const quote = this.quotesByToken.get(parts[1]);
        if (!quote) {
          res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
          res.end("Quote not found or expired");
          return;
        }
        const html = buildQuoteViewerHtml(quote);
        const body = Buffer.from(html, "utf8");
        res.writeHead(200, {
          "Content-Type": "text/html; charset=utf-8",
          "Content-Length": String(body.byteLength),
          "Cache-Control": "no-store, max-age=0",
          "X-Content-Type-Options": "nosniff",
          "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline';",
        });
        if (method === "HEAD") {
          res.end();
          return;
        }
        res.end(body);
        return;
      }

      // Expected: /p/<rootToken>/<relPath...>
      if (parts.length < 3 || parts[0] !== "p") {
        res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Forbidden");
        return;
      }

      const rootToken = parts[1];
      const rootEntry = this.rootsByToken.get(rootToken);
      const now = Date.now();
      if (!rootEntry || rootEntry.expiresAt <= now) {
        if (rootEntry) {
          this.removeRootToken(rootToken, rootEntry);
        }
        res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Forbidden");
        return;
      }
      // Refresh active token TTL and LRU order on valid access.
      rootEntry.expiresAt = now + ROOT_TOKEN_TTL_MS;
      this.rootsByToken.delete(rootToken);
      this.rootsByToken.set(rootToken, rootEntry);
      const realRoot = rootEntry.realRoot;

      let relSegments: string[];
      try {
        relSegments = parts.slice(2).map((seg) => decodeURIComponent(seg));
      } catch {
        res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Invalid URL encoding");
        return;
      }
      if (relSegments.some((seg) => seg.includes("\0"))) {
        res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Invalid path");
        return;
      }

      const targetPath = path.resolve(realRoot, ...relSegments);
      if (!isPathInside(realRoot, targetPath)) {
        res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Path traversal blocked");
        return;
      }

      const realTarget = await fs.realpath(targetPath).catch(() => null);
      if (!realTarget) {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Not Found");
        return;
      }
      if (!isPathInside(realRoot, realTarget)) {
        res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Path traversal blocked");
        return;
      }
      if (rootEntry.allowedSingleFile && !isSamePath(realTarget, rootEntry.allowedSingleFile)) {
        res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Sibling access blocked for restricted directory");
        return;
      }
      if (rootEntry.allowedSingleFile === null) {
        const resolvedRel = path.relative(realRoot, realTarget);
        const resolvedSegments = resolvedRel ? resolvedRel.split(/[\\/]+/) : [];
        if (
          hasSensitiveRelativeSegment(relSegments) ||
          hasSensitiveRelativeSegment(resolvedSegments)
        ) {
          res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
          res.end("Access to sensitive file blocked");
          return;
        }
      }

      const stat = await fs.stat(realTarget).catch(() => null);
      if (!stat || !stat.isFile()) {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Not Found");
        return;
      }

      const contentType = guessMimeType(realTarget);
      const totalSize = stat.size;
      const baseHeaders: Record<string, string> = {
        "Content-Type": contentType,
        "Cache-Control": "no-store, max-age=0",
        "Accept-Ranges": "bytes",
        "X-Content-Type-Options": "nosniff",
      };
      if (contentType === "image/svg+xml") {
        baseHeaders["Content-Security-Policy"] = "sandbox";
      } else if (
        contentType.startsWith("text/html") ||
        contentType.startsWith("application/xhtml+xml")
      ) {
        // Allow local assets/scripts for interactive HTML previews while blocking outbound exfiltration.
        baseHeaders["Content-Security-Policy"] =
          "default-src 'self' data: blob:; script-src 'self' 'unsafe-inline' 'unsafe-eval' data: blob:; style-src 'self' 'unsafe-inline' data: blob:; img-src 'self' data: blob:; font-src 'self' data: blob:; media-src 'self' data: blob:; connect-src 'self' data: blob:; frame-src 'self' data: blob:; form-action 'self'; object-src 'none'; base-uri 'self';";
      }

      const rangeHeader = req.headers.range;
      if (rangeHeader && /^bytes=/i.test(rangeHeader)) {
        const rangeSpec = rangeHeader.replace(/^bytes=/i, "").trim();
        if (!rangeSpec.includes(",")) {
          const match = /^(\d*)-(\d*)$/.exec(rangeSpec);
          const startStr = match?.[1] ?? "";
          const endStr = match?.[2] ?? "";
          let start = -1;
          let end = -1;
          let satisfiable = false;

          if (match && (startStr !== "" || endStr !== "") && totalSize > 0) {
            if (startStr === "") {
              // Suffix range: bytes=-N (last N bytes)
              const suffix = Number.parseInt(endStr, 10);
              if (Number.isFinite(suffix) && suffix > 0) {
                start = Math.max(0, totalSize - suffix);
                end = totalSize - 1;
                satisfiable = true;
              }
            } else {
              start = Number.parseInt(startStr, 10);
              end =
                endStr !== ""
                  ? Math.min(Number.parseInt(endStr, 10), totalSize - 1)
                  : totalSize - 1;
              if (
                Number.isFinite(start) &&
                Number.isFinite(end) &&
                start >= 0 &&
                start <= end &&
                start < totalSize
              ) {
                satisfiable = true;
              }
            }
          }

          if (!satisfiable) {
            res.writeHead(416, {
              "Content-Range": `bytes */${totalSize}`,
              "Cache-Control": "no-store, max-age=0",
            });
            res.end();
            return;
          }

          res.writeHead(206, {
            ...baseHeaders,
            "Content-Range": `bytes ${start}-${end}/${totalSize}`,
            "Content-Length": String(end - start + 1),
          });
          if (method === "HEAD") {
            res.end();
            return;
          }
          const stream = createReadStream(realTarget, { start, end });
          res.on("close", () => {
            if (!res.writableEnded) stream.destroy();
          });
          stream.on("error", () => {
            if (!res.headersSent) {
              res.writeHead(500);
              res.end();
            } else {
              res.destroy();
            }
          });
          stream.pipe(res);
          return;
        }
      }

      res.writeHead(200, {
        ...baseHeaders,
        "Content-Length": String(totalSize),
      });
      if (method === "HEAD") {
        res.end();
        return;
      }
      const stream = createReadStream(realTarget);
      res.on("close", () => {
        if (!res.writableEnded) stream.destroy();
      });
      stream.on("error", () => {
        if (!res.headersSent) {
          res.writeHead(500);
          res.end();
        } else {
          res.destroy();
        }
      });
      stream.pipe(res);
    } catch {
      if (!res.headersSent) {
        res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Internal Server Error");
      } else {
        res.destroy();
      }
    }
  }

  async dispose(): Promise<void> {
    this.disposed = true;
    this.clearIdleTimer();
    this.rootsByToken.clear();
    this.tokenByRootKey.clear();
    this.quotesByToken.clear();
    this.quoteBytesByToken.clear();
    this.totalQuoteBytes = 0;

    const server = this.server;
    const pendingClose = this.closingServerPromise;
    this.server = null;
    this.port = null;
    this.startingPromise = null;
    this.closingServerPromise = null;

    await Promise.all([
      server ? closeHttpServer(server) : Promise.resolve(),
      pendingClose ?? Promise.resolve(),
      fs.rm(this.quoteTmpDir, { recursive: true, force: true }).catch(() => undefined),
    ]);
  }
}
