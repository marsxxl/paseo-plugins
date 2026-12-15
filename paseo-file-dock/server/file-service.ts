import { execFile } from "node:child_process";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import type { PluginAttachmentItem } from "@getpaseo/plugin";
import {
  buildAttachmentFromResolved,
  type ActionResult,
  type DirectoryEntry,
  type InspectAndReadOutput,
  type ResolvePathOutput,
} from "../shared/contracts";
import {
  describeFileType,
  extractExtension,
  parseLocalFileReference,
} from "../shared/file-types";
import { guessMimeType, type LocalPreviewServer } from "./preview-server";

const execFileAsync = promisify(execFile);
const DEFAULT_MAX_TEXT_BYTES = 512 * 1024;
const UNKNOWN_TEXT_SNIFF_MAX_BYTES = 256 * 1024;
const UNKNOWN_TEXT_PROBE_BYTES = 4096;
const MAX_DIR_ENTRIES = 300;
const DIR_STAT_CONCURRENCY = 24;
const SHELL_ACTION_TIMEOUT_MS = 10_000;
const MAX_RECENT_FILES = 60;

interface RecentEntry {
  path: string;
  displayPath: string;
  name: string;
  isDirectory: boolean;
  fileUrl: string;
  touchedAt: number;
}

function toDisplayPath(absPath: string): string {
  const home = os.homedir();
  if (!home) return absPath;
  if (absPath === home) return "~";
  const prefix = home.endsWith(path.sep) ? home : `${home}${path.sep}`;
  if (absPath.startsWith(prefix)) {
    const rel =
      path.sep === "\\"
        ? absPath.slice(prefix.length).replace(/\\/g, "/")
        : absPath.slice(prefix.length);
    return `~/${rel}`;
  }
  return absPath;
}

function toSafeFileUrl(absPath: string): string {
  try {
    return pathToFileURL(absPath).href;
  } catch {
    return `file://${encodeURI(absPath)}`;
  }
}

function looksBinary(buf: Buffer): boolean {
  const len = Math.min(buf.byteLength, 4096);
  let suspicious = 0;
  for (let i = 0; i < len; i += 1) {
    const byte = buf[i];
    if (byte === 0) return true;
    if (byte < 7 || (byte > 14 && byte < 32)) {
      suspicious += 1;
    }
  }
  return len > 0 && suspicious / len > 0.25;
}

export class FileService {
  private readonly previewServer: LocalPreviewServer;
  private readonly recentFiles = new Map<string, RecentEntry>();
  private readonly inFlightShellActions = new Map<string, Promise<ActionResult>>();

  constructor(previewServer: LocalPreviewServer) {
    this.previewServer = previewServer;
  }

  private runShellActionDeduped(
    key: string,
    action: () => Promise<ActionResult>,
  ): Promise<ActionResult> {
    const existing = this.inFlightShellActions.get(key);
    if (existing) return existing;
    const task = action().finally(() => {
      if (this.inFlightShellActions.get(key) === task) {
        this.inFlightShellActions.delete(key);
      }
    });
    this.inFlightShellActions.set(key, task);
    return task;
  }

  private rememberRecent(entry: Omit<RecentEntry, "touchedAt">): void {
    this.recentFiles.delete(entry.path);
    this.recentFiles.set(entry.path, { ...entry, touchedAt: Date.now() });
    if (this.recentFiles.size > MAX_RECENT_FILES) {
      const oldest = this.recentFiles.keys().next().value;
      if (oldest) this.recentFiles.delete(oldest);
    }
  }

  private expandHome(raw: string): string {
    const home = os.homedir();
    if (!home) return raw;
    if (raw === "~") return home;
    if (raw.startsWith("~/") || raw.startsWith("~\\")) {
      return path.join(home, raw.slice(2));
    }
    return raw;
  }

  private async findExistingCandidate(
    expanded: string,
    baseDir?: string,
  ): Promise<{ hit: string | null; fallback: string }> {
    const home = os.homedir();
    if (path.isAbsolute(expanded)) {
      const abs = path.resolve(expanded);
      const exists = await fs
        .access(abs)
        .then(() => true)
        .catch(() => false);
      return { hit: exists ? abs : null, fallback: abs };
    }

    const candidates: string[] = [];
    if (baseDir && baseDir.trim()) {
      candidates.push(path.resolve(baseDir.trim(), expanded));
    }
    if (home) {
      candidates.push(path.resolve(home, expanded));
    }

    for (const candidate of candidates) {
      const exists = await fs
        .access(candidate)
        .then(() => true)
        .catch(() => false);
      if (exists) {
        return { hit: candidate, fallback: candidate };
      }
    }

    return { hit: null, fallback: candidates[0] ?? path.resolve(expanded) };
  }

  private async resolveCandidatePath(
    rawPathInput: string,
    baseDir?: string,
  ): Promise<{
    resolvedPath: string;
    lineStart?: number;
    lineEnd?: number;
  }> {
    const trimmed = rawPathInput.trim();

    // Check literal path existence first before percent-decoding or stripping :line / #L suffixes,
    // so genuine filenames containing `%20`, `:digits`, or `#L...` remain openable.
    if (trimmed && !/^file:/i.test(trimmed)) {
      const literalExpanded = this.expandHome(trimmed);
      const literal = await this.findExistingCandidate(literalExpanded, baseDir);
      if (literal.hit) {
        return { resolvedPath: literal.hit };
      }
    }

    const parsed = parseLocalFileReference(trimmed);
    const raw = parsed ? parsed.rawPath : trimmed;
    const expanded = this.expandHome(raw);
    const candidate = await this.findExistingCandidate(expanded, baseDir);

    return {
      resolvedPath: candidate.hit ?? candidate.fallback,
      lineStart: parsed?.lineStart,
      lineEnd: parsed?.lineEnd,
    };
  }

  async resolvePath(input: {
    rawPath: string;
    baseDir?: string;
  }): Promise<ResolvePathOutput> {
    const { resolvedPath, lineStart, lineEnd } = await this.resolveCandidatePath(
      input.rawPath,
      input.baseDir,
    );
    const displayPath = toDisplayPath(resolvedPath);
    const name = path.basename(resolvedPath) || resolvedPath;
    const fileUrl = toSafeFileUrl(resolvedPath);

    try {
      const stat = await fs.stat(resolvedPath);
      const isDirectory = stat.isDirectory();
      const extension = isDirectory ? "" : extractExtension(name);
      this.rememberRecent({ path: resolvedPath, displayPath, name, isDirectory, fileUrl });

      return {
        exists: true,
        isDirectory,
        path: resolvedPath,
        displayPath,
        name,
        extension,
        size: stat.size,
        modifiedAt: stat.mtime.toISOString(),
        fileUrl,
        lineStart,
        lineEnd,
      };
    } catch (err) {
      return {
        exists: false,
        isDirectory: false,
        path: resolvedPath,
        displayPath,
        name,
        extension: extractExtension(name),
        size: 0,
        modifiedAt: "",
        fileUrl,
        lineStart,
        lineEnd,
        error: err instanceof Error ? err.message : "File not found",
      };
    }
  }

  async inspectAndRead(input: {
    rawPath: string;
    baseDir?: string;
    includeContent?: boolean;
    maxBytes?: number;
  }): Promise<InspectAndReadOutput> {
    const resolved = await this.resolvePath({
      rawPath: input.rawPath,
      baseDir: input.baseDir,
    });

    if (!resolved.exists) {
      return {
        exists: false,
        isDirectory: false,
        path: resolved.path,
        displayPath: resolved.displayPath,
        name: resolved.name,
        extension: resolved.extension,
        size: 0,
        modifiedAt: "",
        mimeType: "application/octet-stream",
        fileUrl: resolved.fileUrl,
        previewUrl: null,
        text: null,
        truncated: false,
        entries: null,
        lineStart: resolved.lineStart,
        lineEnd: resolved.lineEnd,
        error: resolved.error ?? "File not found",
      };
    }

    if (resolved.isDirectory) {
      const entries = await this.readDirectoryEntries(resolved.path);
      return {
        exists: true,
        isDirectory: true,
        path: resolved.path,
        displayPath: resolved.displayPath,
        name: resolved.name,
        extension: "",
        size: resolved.size,
        modifiedAt: resolved.modifiedAt,
        mimeType: "inode/directory",
        fileUrl: resolved.fileUrl,
        previewUrl: null,
        text: null,
        truncated: false,
        entries,
        lineStart: resolved.lineStart,
        lineEnd: resolved.lineEnd,
      };
    }

    const desc = describeFileType(resolved.extension, false);
    const mimeType = guessMimeType(resolved.path);
    const shouldServeUrl =
      desc.strategy === "html" ||
      desc.strategy === "pdf" ||
      desc.strategy === "image" ||
      desc.strategy === "video" ||
      desc.strategy === "audio";

    let previewUrl: string | null = null;
    if (shouldServeUrl) {
      try {
        previewUrl = await this.previewServer.registerFileUrl(resolved.path);
      } catch (err) {
        console.error("[file-dock] preview server error:", err);
      }
    }

    const includeContent = input.includeContent !== false;
    const isKnownTextStrategy =
      desc.strategy === "code" ||
      desc.strategy === "markdown" ||
      desc.strategy === "csv" ||
      desc.strategy === "html" ||
      resolved.extension === "svg";
    const shouldSniffUnknownBinary = includeContent && desc.strategy === "binary";
    const shouldReadText = includeContent && isKnownTextStrategy;

    let text: string | null = null;
    let truncated = false;
    let actualSize = resolved.size;

    if (shouldReadText || shouldSniffUnknownBinary) {
      const limit = Math.min(input.maxBytes ?? DEFAULT_MAX_TEXT_BYTES, 2 * 1024 * 1024);
      try {
        const fileStat = await fs.stat(resolved.path).catch(() => null);
        if (fileStat?.isFile()) {
          actualSize = fileStat.size;
          if (shouldReadText) {
            const handle = await fs.open(resolved.path, "r");
            try {
              const readLen = Math.min(fileStat.size, limit);
              const buf = Buffer.alloc(readLen);
              const { bytesRead } = await handle.read(buf, 0, readLen, 0);
              const slice = buf.subarray(0, bytesRead);
              if (!looksBinary(slice)) {
                text = slice.toString("utf8").replace(/^\uFEFF/, "");
                truncated = fileStat.size > bytesRead;
              }
            } finally {
              await handle.close();
            }
          } else if (shouldSniffUnknownBinary && fileStat.size <= UNKNOWN_TEXT_SNIFF_MAX_BYTES) {
            // For small unknown-extension files (<= 256 KB), sniff the first 4 KB to allow
            // clean text preview instead of refusing text files with custom extensions.
            const handle = await fs.open(resolved.path, "r");
            try {
              const probeLen = Math.min(fileStat.size, UNKNOWN_TEXT_PROBE_BYTES);
              const probeBuf = Buffer.alloc(probeLen);
              const { bytesRead: probeRead } = await handle.read(probeBuf, 0, probeLen, 0);
              const probeSlice = probeBuf.subarray(0, probeRead);
              if (!looksBinary(probeSlice)) {
                const readLen = Math.min(fileStat.size, limit, UNKNOWN_TEXT_SNIFF_MAX_BYTES);
                if (readLen <= probeRead) {
                  text = probeSlice.toString("utf8").replace(/^\uFEFF/, "");
                  truncated = fileStat.size > probeRead;
                } else {
                  const fullBuf = Buffer.alloc(readLen);
                  probeSlice.copy(fullBuf, 0, 0, probeRead);
                  const { bytesRead: restRead } = await handle.read(
                    fullBuf,
                    probeRead,
                    readLen - probeRead,
                    probeRead,
                  );
                  const slice = fullBuf.subarray(0, probeRead + restRead);
                  if (!looksBinary(slice)) {
                    text = slice.toString("utf8").replace(/^\uFEFF/, "");
                    truncated = fileStat.size > slice.byteLength;
                  }
                }
              }
            } finally {
              await handle.close();
            }
          }
        }
      } catch (err) {
        console.error("[file-dock] read file error:", err);
      }
    }

    return {
      exists: true,
      isDirectory: false,
      path: resolved.path,
      displayPath: resolved.displayPath,
      name: resolved.name,
      extension: resolved.extension,
      size: actualSize,
      modifiedAt: resolved.modifiedAt,
      mimeType,
      fileUrl: resolved.fileUrl,
      previewUrl,
      text,
      truncated,
      entries: null,
      lineStart: resolved.lineStart,
      lineEnd: resolved.lineEnd,
    };
  }

  private async readDirectoryEntries(dirPath: string): Promise<DirectoryEntry[]> {
    try {
      const dirents = await fs.readdir(dirPath, { withFileTypes: true });
      const filtered = dirents
        .filter((d) => d.name !== ".DS_Store")
        .sort((a, b) => {
          const aDir = a.isDirectory();
          const bDir = b.isDirectory();
          if (aDir !== bDir) return aDir ? -1 : 1;
          return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });
        })
        .slice(0, MAX_DIR_ENTRIES);
      const entries: DirectoryEntry[] = [];
      for (let i = 0; i < filtered.length; i += DIR_STAT_CONCURRENCY) {
        const batch = filtered.slice(i, i + DIR_STAT_CONCURRENCY);
        const batchResults = await Promise.all(
          batch.map(async (dirent): Promise<DirectoryEntry> => {
            const fullPath = path.join(dirPath, dirent.name);
            const stat = await fs.stat(fullPath).catch(() => null);
            const isDirectory = stat ? stat.isDirectory() : dirent.isDirectory();
            return {
              name: dirent.name,
              path: fullPath,
              isDirectory,
              size: stat && !isDirectory ? stat.size : 0,
              modifiedAt: stat ? stat.mtime.toISOString() : "",
              extension: isDirectory ? "" : extractExtension(dirent.name),
            };
          }),
        );
        entries.push(...batchResults);
      }

      entries.sort((a, b) => {
        if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
        return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });
      });

      return entries;
    } catch {
      return [];
    }
  }

  async revealInFileManager(input: {
    rawPath: string;
    baseDir?: string;
  }): Promise<ActionResult> {
    const resolved = await this.resolvePath(input);
    if (!resolved.exists) {
      return {
        ok: false,
        resolvedPath: resolved.path,
        error: `Path does not exist: ${resolved.displayPath}`,
      };
    }

    return this.runShellActionDeduped(`reveal:${resolved.path}`, async () => {
      try {
        if (process.platform === "darwin") {
          await execFileAsync("open", ["-R", resolved.path], {
            timeout: SHELL_ACTION_TIMEOUT_MS,
          });
        } else if (process.platform === "win32") {
          try {
            await execFileAsync(
              "explorer.exe",
              resolved.isDirectory ? [resolved.path] : ["/select,", resolved.path],
              { timeout: SHELL_ACTION_TIMEOUT_MS },
            );
          } catch (winErr) {
            const code = (winErr as { code?: unknown } | null)?.code;
            const killed = (winErr as { killed?: unknown } | null)?.killed;
            // Windows explorer.exe /select, routinely exits with code 1 even on success.
            if (!(!resolved.isDirectory && code === 1 && !killed)) {
              throw winErr;
            }
          }
        } else {
          const target = resolved.isDirectory ? resolved.path : path.dirname(resolved.path);
          await execFileAsync("xdg-open", [target], { timeout: SHELL_ACTION_TIMEOUT_MS });
        }
        return { ok: true, resolvedPath: resolved.path };
      } catch (err) {
        return {
          ok: false,
          resolvedPath: resolved.path,
          error: err instanceof Error ? err.message : "Failed to reveal file",
        };
      }
    });
  }

  async openExternal(input: {
    rawPath: string;
    baseDir?: string;
  }): Promise<ActionResult> {
    const resolved = await this.resolvePath(input);
    if (!resolved.exists) {
      return {
        ok: false,
        resolvedPath: resolved.path,
        error: `Path does not exist: ${resolved.displayPath}`,
      };
    }

    return this.runShellActionDeduped(`open:${resolved.path}`, async () => {
      try {
        if (process.platform === "darwin") {
          await execFileAsync("open", [resolved.path], { timeout: SHELL_ACTION_TIMEOUT_MS });
        } else if (process.platform === "win32") {
          await execFileAsync("rundll32.exe", ["url.dll,FileProtocolHandler", resolved.path], {
            timeout: SHELL_ACTION_TIMEOUT_MS,
          });
        } else {
          await execFileAsync("xdg-open", [resolved.path], { timeout: SHELL_ACTION_TIMEOUT_MS });
        }
        return { ok: true, resolvedPath: resolved.path };
      } catch (err) {
        return {
          ok: false,
          resolvedPath: resolved.path,
          error: err instanceof Error ? err.message : "Failed to open file",
        };
      }
    });
  }

  async searchAttachments(queryRaw: string): Promise<{ items: PluginAttachmentItem[] }> {
    const query = queryRaw.trim();
    const results: PluginAttachmentItem[] = [];
    const seen = new Set<string>();

    // If the user typed or pasted a direct local path, resolve it first.
    if (
      query.startsWith("/") ||
      query.startsWith("~/") ||
      query.startsWith("file://") ||
      /^[A-Za-z]:[\\/]/.test(query)
    ) {
      const resolved = await this.resolvePath({ rawPath: query });
      if (resolved.exists) {
        const item = buildAttachmentFromResolved(resolved);
        seen.add(item.id);
        results.push(item);
      }
    }

    const lower = query.toLowerCase();
    const recent = Array.from(this.recentFiles.values()).reverse();
    for (const entry of recent) {
      if (
        !lower ||
        entry.name.toLowerCase().includes(lower) ||
        entry.displayPath.toLowerCase().includes(lower)
      ) {
        const item = buildAttachmentFromResolved(entry);
        if (!seen.has(item.id)) {
          seen.add(item.id);
          results.push(item);
        }
      }
      if (results.length >= 20) break;
    }

    return { items: results };
  }
}
