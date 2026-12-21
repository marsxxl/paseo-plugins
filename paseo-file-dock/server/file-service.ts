import { execFile } from "node:child_process";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import type { PluginAttachmentItem } from "@getpaseo/plugin";
import {
  buildAttachmentFromResolved,
  EDITOR_APP_LABELS,
  type ActionResult,
  type DirectoryEntry,
  type EditorAppId,
  type InspectAndReadOutput,
  type ResolvePathOutput,
} from "../shared/contracts";
import {
  describeFileType,
  extractExtension,
  parseLocalFileReference,
} from "../shared/file-types";
import {
  clearInstalledEditorsCache,
  execEditorCommand,
  listInstalledEditors,
  resolveEditorLaunch,
} from "./editor-target";
import { guessMimeType, type LocalPreviewServer } from "./preview-server";

const execFileAsync = promisify(execFile);
const DEFAULT_MAX_TEXT_BYTES = 512 * 1024;
const UNKNOWN_TEXT_SNIFF_MAX_BYTES = 256 * 1024;
const UNKNOWN_TEXT_PROBE_BYTES = 4096;
const MAX_DIR_ENTRIES = 300;
const DIR_STAT_CONCURRENCY = 24;
const SHELL_ACTION_TIMEOUT_MS = 10_000;
const MAX_RECENT_FILES = 60;

// Bounded suffix resolution limits (aligned with Better Paseo's multi-repo + BFS guards).
const SUFFIX_GIT_TIMEOUT_MS = 5_000;
const SUFFIX_GIT_MAX_BUFFER = 16 * 1024 * 1024;
const SUFFIX_GIT_REPO_DEPTH = 2;
const SUFFIX_GIT_REPO_MAX = 120;
const SUFFIX_BFS_MAX_DEPTH = 12;
const SUFFIX_BFS_MAX_DIRS = 1_500;
const SUFFIX_BFS_MAX_ENTRIES = 50_000;
const SUFFIX_SIBLING_LEVELS = 2;
const SUFFIX_SKIP_ANY_DEPTH: Readonly<Record<string, true>> = {
  ".git": true,
  ".hg": true,
  ".svn": true,
  ".worktrees": true,
  ".next": true,
  ".nuxt": true,
  ".turbo": true,
  ".cache": true,
  ".parcel-cache": true,
  ".venv": true,
  venv: true,
  __pycache__: true,
  node_modules: true,
  Pods: true,
  DerivedData: true,
};
const SUFFIX_SKIP_TOP_LEVEL: Readonly<Record<string, true>> = {
  dist: true,
  build: true,
  out: true,
  target: true,
  vendor: true,
};

function normalizePathForCompare(value: string): string {
  const resolved = path.resolve(value);
  return process.platform === "win32" ? resolved.toLowerCase() : resolved;
}

function normalizeSegmentForMatch(value: string): string {
  const nfc = value.normalize("NFC");
  return process.platform === "darwin" || process.platform === "win32" ? nfc.toLowerCase() : nfc;
}

function isWithinNormalizedDir(root: string, candidate: string): boolean {
  const rel = path.relative(root, candidate);
  return rel === "" || (!path.isAbsolute(rel) && rel !== ".." && !rel.startsWith(`..${path.sep}`));
}

function escapeGitGlob(segment: string): string {
  return segment.replace(/[\\*?[\]]/g, "\\$&");
}

function runGitLsFiles(dir: string, pathspec: string): Promise<string[] | null> {
  return new Promise((done) => {
    execFile(
      "git",
      // core.fsmonitor=false avoids 5s hangs when a user has a stuck global fsmonitor daemon.
      [
        "-C",
        dir,
        "-c",
        "core.quotepath=off",
        "-c",
        "core.fsmonitor=false",
        "ls-files",
        "-z",
        "--recurse-submodules",
        "--",
        pathspec,
      ],
      {
        timeout: SUFFIX_GIT_TIMEOUT_MS,
        maxBuffer: SUFFIX_GIT_MAX_BUFFER,
        encoding: "utf8",
        env: { ...process.env, GIT_OPTIONAL_LOCKS: "0" },
      },
      (error, stdout) => done(error ? null : stdout.split("\0").filter(Boolean)),
    );
  });
}

const NESTED_GIT_REPOS_TTL_MS = 30_000;
const NESTED_GIT_REPOS_MAX_ENTRIES = 32;
const MAX_GIT_LS_CONCURRENCY = 6;
const nestedGitReposCache = new Map<string, { readonly expiresAt: number; readonly repos: readonly string[] }>();

async function discoverNestedGitRepos(root: string): Promise<readonly string[]> {
  const now = Date.now();
  const cached = nestedGitReposCache.get(root);
  if (cached && cached.expiresAt > now) {
    return cached.repos;
  }
  const repos: string[] = [];
  let level = [root];
  for (let depth = 1; depth <= SUFFIX_GIT_REPO_DEPTH && level.length > 0; depth += 1) {
    const next: string[] = [];
    for (const dir of level) {
      let entries;
      try {
        entries = await fs.readdir(dir, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const entry of entries) {
        if (!entry.isDirectory() || entry.name.startsWith(".") || SUFFIX_SKIP_ANY_DEPTH[entry.name]) {
          continue;
        }
        const full = path.join(dir, entry.name);
        const isRepo = await fs
          .stat(path.join(full, ".git"))
          .then(() => true)
          .catch(() => false);
        if (isRepo) {
          repos.push(full);
          if (repos.length >= SUFFIX_GIT_REPO_MAX) break;
        } else {
          next.push(full);
        }
      }
      if (repos.length >= SUFFIX_GIT_REPO_MAX) break;
    }
    if (repos.length >= SUFFIX_GIT_REPO_MAX) break;
    level = next;
  }
  if (nestedGitReposCache.size >= NESTED_GIT_REPOS_MAX_ENTRIES) {
    const oldestKey = nestedGitReposCache.keys().next().value;
    if (oldestKey) nestedGitReposCache.delete(oldestKey);
  }
  nestedGitReposCache.set(root, { expiresAt: now + NESTED_GIT_REPOS_TTL_MS, repos });
  return repos;
}

type SuffixLookupResult =
  | { readonly kind: "found"; readonly path: string }
  | { readonly kind: "ambiguous" }
  | { readonly kind: "none" };

async function findTrackedSuffixInRepos(
  searchRoot: string,
  realSearchRoot: string,
  matchSegments: readonly string[],
  requestedDirSegments: ReadonlySet<string>,
): Promise<SuffixLookupResult | null> {
  const icase = process.platform === "darwin" || process.platform === "win32";
  const fileName = matchSegments[matchSegments.length - 1];
  if (!fileName) return null;
  const pathspec = `:(glob${icase ? ",icase" : ""})**/${escapeGitGlob(fileName)}`;
  const repos = [searchRoot, ...(await discoverNestedGitRepos(searchRoot))];
  // Bounded concurrency pool so nested monorepos never spawn >6 parallel `git ls-files` processes.
  const listings: Array<{ repo: string; files: string[] | null }> = new Array(repos.length);
  let cursor = 0;
  const workerCount = Math.min(MAX_GIT_LS_CONCURRENCY, repos.length);
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (cursor < repos.length) {
        const idx = cursor;
        cursor += 1;
        const repo = repos[idx];
        listings[idx] = { repo, files: await runGitLsFiles(repo, pathspec) };
      }
    }),
  );
  const suffix = `/${matchSegments.join("/")}`;
  const exactRel = matchSegments.join("/");
  const matches = new Set<string>();
  for (const { repo, files } of listings) {
    for (const file of files ?? []) {
      const full = path.join(repo, file);
      const rel = path.relative(searchRoot, full).replace(/\\/g, "/");
      if (!rel || rel.startsWith("../") || path.isAbsolute(rel)) continue;
      const parts = rel.split("/");
      const excluded = parts.slice(0, -1).some((part, index) => {
        if (requestedDirSegments.has(normalizeSegmentForMatch(part))) return false;
        return (
          Boolean(SUFFIX_SKIP_ANY_DEPTH[part]) ||
          part.startsWith(".") ||
          (index === 0 && Boolean(SUFFIX_SKIP_TOP_LEVEL[part]))
        );
      });
      if (excluded) continue;
      const candidateRel = normalizeSegmentForMatch(rel);
      if (candidateRel !== exactRel && !`/${candidateRel}`.endsWith(suffix)) continue;
      const real = await fs.realpath(full).catch(() => null);
      if (!real || !isWithinNormalizedDir(realSearchRoot, real)) continue;
      const isFile = await fs
        .stat(real)
        .then((s) => s.isFile())
        .catch(() => false);
      if (!isFile) continue;
      matches.add(full);
      if (matches.size > 1) return { kind: "ambiguous" };
    }
  }
  if (matches.size === 0) return null;
  return { kind: "found", path: Array.from(matches)[0] };
}

async function findSuffixInWorkspace(
  relativeTarget: string,
  workspaceRoot: string,
  home: string,
): Promise<SuffixLookupResult> {
  if (!workspaceRoot || !path.isAbsolute(workspaceRoot)) return { kind: "none" };
  const searchRoot = path.resolve(workspaceRoot);
  const normalizedHome = home ? normalizePathForCompare(home) : "";
  const normalizedRoot = normalizePathForCompare(searchRoot);
  if (
    path.dirname(searchRoot) === searchRoot ||
    (normalizedHome &&
      (normalizedRoot === normalizedHome || normalizedHome.startsWith(normalizedRoot + path.sep)))
  ) {
    return { kind: "none" };
  }

  const normalizedRel = relativeTarget.replace(/\\/g, "/").replace(/^(?:\.\/)+/, "").replace(/^\/+/, "");
  if (!normalizedRel || normalizedRel.startsWith("../") || normalizedRel === "..") {
    return { kind: "none" };
  }
  const segments = normalizedRel.split("/").filter(Boolean);
  if (segments.length === 0) return { kind: "none" };
  const matchSegments = segments.map(normalizeSegmentForMatch);
  const targetName = matchSegments[matchSegments.length - 1];
  const exactRel = matchSegments.join("/");
  const suffix = `/${exactRel}`;
  const requestedDirSegments = new Set(matchSegments.slice(0, -1));

  const realSearchRoot = await fs.realpath(searchRoot).catch(() => null);
  if (!realSearchRoot) return { kind: "none" };

  // Tier 1: Git index lookup across workspace repo and nested repos (milliseconds even on huge workspaces).
  const tracked = await findTrackedSuffixInRepos(
    searchRoot,
    realSearchRoot,
    matchSegments,
    requestedDirSegments,
  );
  if (tracked) return tracked;

  // Tier 2: Bounded breadth-first walk via opendir for untracked files.
  let match: string | null = null;
  let truncated = false;
  let visitedDirs = 0;
  let visitedEntries = 0;
  let level: string[] = [searchRoot];

  for (let depth = 0; depth <= SUFFIX_BFS_MAX_DEPTH && level.length > 0; depth += 1) {
    const nextLevel: string[] = [];
    for (const dir of level) {
      if (visitedDirs >= SUFFIX_BFS_MAX_DIRS || visitedEntries >= SUFFIX_BFS_MAX_ENTRIES) {
        return { kind: "none" };
      }
      visitedDirs += 1;
      let handle;
      try {
        handle = await fs.opendir(dir);
      } catch {
        continue;
      }
      let closed = false;
      try {
        for await (const entry of handle) {
          visitedEntries += 1;
          if (visitedEntries > SUFFIX_BFS_MAX_ENTRIES) {
            closed = true;
            return { kind: "none" };
          }
          const name = entry.name;
          const matchName = normalizeSegmentForMatch(name);
          const full = path.join(dir, name);
          if (entry.isDirectory()) {
            if (SUFFIX_SKIP_ANY_DEPTH[name] && !requestedDirSegments.has(matchName)) continue;
            if (depth === 0 && SUFFIX_SKIP_TOP_LEVEL[name] && !requestedDirSegments.has(matchName)) {
              continue;
            }
            if (name.startsWith(".") && !requestedDirSegments.has(matchName)) continue;
            if (depth >= SUFFIX_BFS_MAX_DEPTH) {
              truncated = true;
              continue;
            }
            nextLevel.push(full);
            continue;
          }
          if (matchName !== targetName) continue;
          if (!entry.isFile()) {
            if (!entry.isSymbolicLink()) continue;
            const confined = await fs
              .realpath(full)
              .then((real) =>
                isWithinNormalizedDir(realSearchRoot, real)
                  ? fs
                      .stat(real)
                      .then((s) => s.isFile())
                      .catch(() => false)
                  : false,
              )
              .catch(() => false);
            if (!confined) continue;
          }
          const candidateRel = normalizeSegmentForMatch(
            path.relative(searchRoot, full).replace(/\\/g, "/"),
          );
          if (candidateRel === exactRel || `/${candidateRel}`.endsWith(suffix)) {
            if (match !== null) {
              closed = true;
              return { kind: "ambiguous" };
            }
            match = full;
          }
        }
        closed = true;
      } catch {
        // Ignore unreadable directory and continue siblings.
      } finally {
        if (!closed) {
          await handle.close().catch(() => undefined);
        }
      }
    }
    level = nextLevel;
  }

  if (truncated) return { kind: "none" };
  return match ? { kind: "found", path: match } : { kind: "none" };
}

async function findInSiblingDirs(
  relativeTarget: string,
  baseDir: string,
  home: string,
): Promise<string | null> {
  if (!baseDir || !path.isAbsolute(baseDir)) return null;
  const cleanedRel = relativeTarget.replace(/\\/g, "/").replace(/^(?:\.\/)+/, "");
  if (!cleanedRel || path.isAbsolute(cleanedRel) || cleanedRel.startsWith("../")) return null;
  let level = path.resolve(baseDir);
  const normHome = home ? normalizePathForCompare(home) : "";
  for (let step = 0; step < SUFFIX_SIBLING_LEVELS; step += 1) {
    const above = path.dirname(level);
    const normAbove = normalizePathForCompare(above);
    if (
      above === level ||
      path.dirname(above) === above ||
      (normHome && (normAbove === normHome || normHome.startsWith(normAbove + path.sep)))
    ) {
      break;
    }
    level = above;
    if (path.basename(above).startsWith(".")) continue;
    const candidates = [path.join(above, cleanedRel)];
    try {
      const entries = await fs.readdir(above, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isDirectory() && !entry.name.startsWith(".") && !SUFFIX_SKIP_ANY_DEPTH[entry.name]) {
          candidates.push(path.join(above, entry.name, cleanedRel));
        }
      }
    } catch {
      continue;
    }
    const hits = (
      await Promise.all(
        candidates.map((candidate) =>
          fs
            .stat(candidate)
            .then((s) => (s.isFile() || s.isDirectory() ? candidate : null))
            .catch(() => null),
        ),
      )
    ).filter((p): p is string => p !== null);
    if (hits.length === 1) return hits[0];
    if (hits.length > 1) return null;
  }
  return null;
}

const EXECUTABLE_EXTENSIONS = new Set([
  "app",
  "command",
  "exe",
  "bat",
  "cmd",
  "msi",
  "dmg",
  "pkg",
]);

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
  private readonly inFlightSuffixLookups = new Map<string, Promise<SuffixLookupResult>>();
  private readonly getProjectRoots?: () => Promise<readonly string[]>;

  constructor(
    previewServer: LocalPreviewServer,
    options?: { readonly getProjectRoots?: () => Promise<readonly string[]> },
  ) {
    this.previewServer = previewServer;
    this.getProjectRoots = options?.getProjectRoots;
  }

  dispose(): void {
    this.inFlightSuffixLookups.clear();
    this.inFlightShellActions.clear();
    this.recentFiles.clear();
    nestedGitReposCache.clear();
    clearInstalledEditorsCache();
  }

  listInstalledEditors(forceRefresh = false): EditorAppId[] {
    return ["system", ...listInstalledEditors(forceRefresh)];
  }

  private lookupSuffixDeduped(
    relativeTarget: string,
    workspaceRoot: string,
    home: string,
  ): Promise<SuffixLookupResult> {
    const key = `${workspaceRoot}\0${relativeTarget}`;
    const existing = this.inFlightSuffixLookups.get(key);
    if (existing) return existing;
    const task = findSuffixInWorkspace(relativeTarget, workspaceRoot, home).finally(() => {
      if (this.inFlightSuffixLookups.get(key) === task) {
        this.inFlightSuffixLookups.delete(key);
      }
    });
    this.inFlightSuffixLookups.set(key, task);
    return task;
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

  private async findDirectExistingCandidate(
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
    const trimmedBase = baseDir?.trim();
    if (trimmedBase) {
      candidates.push(path.resolve(trimmedBase, expanded));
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

  private async findExistingCandidate(
    expanded: string,
    baseDir?: string,
    skipDirectCheck = false,
  ): Promise<{ hit: string | null; fallback: string; ambiguous?: boolean }> {
    const home = os.homedir();
    const trimmedBase = baseDir?.trim();
    let fallback = path.isAbsolute(expanded)
      ? path.resolve(expanded)
      : trimmedBase
        ? path.resolve(trimmedBase, expanded)
        : home
          ? path.resolve(home, expanded)
          : path.resolve(expanded);

    if (!skipDirectCheck) {
      const direct = await this.findDirectExistingCandidate(expanded, baseDir);
      if (direct.hit) {
        return { hit: direct.hit, fallback: direct.fallback };
      }
      fallback = direct.fallback;
    }

    if (path.isAbsolute(expanded)) {
      return { hit: null, fallback };
    }

    // Tiered suffix & sibling resolution for bare filenames (e.g. `blocks.ts`) or nested repo paths.
    if (trimmedBase && path.isAbsolute(trimmedBase)) {
      const suffixHit = await this.lookupSuffixDeduped(expanded, trimmedBase, home);
      if (suffixHit.kind === "found") {
        return { hit: suffixHit.path, fallback: suffixHit.path };
      }
      if (suffixHit.kind === "ambiguous") {
        return {
          hit: null,
          fallback,
          ambiguous: true,
        };
      }

      const siblingHit = await findInSiblingDirs(expanded, trimmedBase, home);
      if (siblingHit) {
        return { hit: siblingHit, fallback: siblingHit };
      }
    }

    if (this.getProjectRoots) {
      try {
        const roots = await this.getProjectRoots();
        const cleanedRel = expanded.replace(/\\/g, "/").replace(/^(?:\.\/)+/, "");
        if (cleanedRel && !cleanedRel.startsWith("../")) {
          const normHome = home ? normalizePathForCompare(home) : "";
          const rootCandidates: string[] = [];
          for (const root of roots) {
            if (!root || !path.isAbsolute(root)) continue;
            const normRoot = normalizePathForCompare(root);
            if (
              path.dirname(root) === root ||
              (normHome && (normRoot === normHome || normHome.startsWith(normRoot + path.sep)))
            ) {
              continue;
            }
            rootCandidates.push(path.join(root, cleanedRel));
          }
          const uniqueCandidates = Array.from(new Set(rootCandidates));
          const hits = (
            await Promise.all(
              uniqueCandidates.map((candidate) =>
                fs
                  .access(candidate)
                  .then(() => candidate)
                  .catch(() => null),
              ),
            )
          ).filter((p): p is string => p !== null);
          if (hits.length === 1) {
            return { hit: hits[0], fallback: hits[0] };
          }
        }
      } catch {
        // Ignore project root lookup failures.
      }
    }

    return { hit: null, fallback };
  }

  private async resolveCandidatePath(
    rawPathInput: string,
    baseDir?: string,
  ): Promise<{
    resolvedPath: string;
    lineStart?: number;
    lineEnd?: number;
    ambiguous?: boolean;
  }> {
    const trimmed = rawPathInput.trim();
    let literalCheckedExpanded: string | null = null;

    // Check literal DIRECT path existence first (fast O(1) fs.access only, never triggering
    // Tier 1/2 git/BFS scans twice) so genuine filenames containing `%20`, `:digits`, or `#L...`
    // remain openable without duplicating disk scans on line-suffixed or missing paths.
    if (trimmed && !/^file:/i.test(trimmed)) {
      const literalExpanded = this.expandHome(trimmed);
      literalCheckedExpanded = literalExpanded;
      const literal = await this.findDirectExistingCandidate(literalExpanded, baseDir);
      if (literal.hit) {
        return { resolvedPath: literal.hit };
      }
    }

    const parsed = parseLocalFileReference(trimmed);
    const raw = parsed ? parsed.rawPath : trimmed;
    const expanded = this.expandHome(raw);
    const skipDirectCheck = literalCheckedExpanded !== null && expanded === literalCheckedExpanded;
    const candidate = await this.findExistingCandidate(expanded, baseDir, skipDirectCheck);

    return {
      resolvedPath: candidate.hit ?? candidate.fallback,
      lineStart: parsed?.lineStart,
      lineEnd: parsed?.lineEnd,
      ...(candidate.ambiguous ? { ambiguous: true } : {}),
    };
  }

  private async checkInWorkspace(resolvedPath: string, baseDir?: string): Promise<boolean> {
    const trimmedBase = baseDir?.trim();
    if (!trimmedBase || !path.isAbsolute(trimmedBase)) return false;
    try {
      const [realBase, realTarget] = await Promise.all([
        fs.realpath(trimmedBase),
        fs.realpath(resolvedPath),
      ]);
      return isWithinNormalizedDir(realBase, realTarget);
    } catch {
      return isWithinNormalizedDir(path.resolve(trimmedBase), path.resolve(resolvedPath));
    }
  }

  async resolvePath(input: {
    rawPath: string;
    baseDir?: string;
  }): Promise<ResolvePathOutput> {
    const { resolvedPath, lineStart, lineEnd, ambiguous } = await this.resolveCandidatePath(
      input.rawPath,
      input.baseDir,
    );
    const displayPath = toDisplayPath(resolvedPath);
    const name = path.basename(resolvedPath) || resolvedPath;
    const fileUrl = toSafeFileUrl(resolvedPath);

    if (ambiguous) {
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
        ambiguous: true,
        error: `Multiple files match "${input.rawPath.trim()}". Use a more specific relative path.`,
      };
    }

    try {
      const stat = await fs.stat(resolvedPath);
      const isDirectory = stat.isDirectory();
      const extension = isDirectory ? "" : extractExtension(name);
      const inWorkspace = await this.checkInWorkspace(resolvedPath, input.baseDir);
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
        inWorkspace,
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
        inWorkspace: resolved.inWorkspace,
        ...(resolved.ambiguous ? { ambiguous: true } : {}),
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
        inWorkspace: resolved.inWorkspace,
        ...(resolved.ambiguous ? { ambiguous: true } : {}),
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
      inWorkspace: resolved.inWorkspace,
      ...(resolved.ambiguous ? { ambiguous: true } : {}),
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
    editorApp?: EditorAppId;
    lineStart?: number;
  }): Promise<ActionResult> {
    const resolved = await this.resolvePath(input);
    if (!resolved.exists) {
      return {
        ok: false,
        resolvedPath: resolved.path,
        error: resolved.error ?? `Path does not exist: ${resolved.displayPath}`,
      };
    }

    const effectiveLine = input.lineStart ?? resolved.lineStart;
    const requestedEditor = input.editorApp ?? "system";
    const isExecutableTarget =
      !resolved.isDirectory && EXECUTABLE_EXTENSIONS.has(resolved.extension.toLowerCase());

    // Never execute binary/installer packages directly; reveal them in the file manager instead.
    if (isExecutableTarget) {
      return this.revealInFileManager({ rawPath: resolved.path, baseDir: input.baseDir });
    }

    const dedupeKey = `open:${requestedEditor}:${effectiveLine ?? ""}:${resolved.path}`;
    return this.runShellActionDeduped(dedupeKey, async () => {
      try {
        const isTerminalEditor = requestedEditor === "nvim" || requestedEditor === "vim";
        if (requestedEditor !== "system" && (!resolved.isDirectory || !isTerminalEditor)) {
          const launch = resolveEditorLaunch(
            requestedEditor,
            resolved.path,
            resolved.isDirectory ? undefined : effectiveLine,
          );
          if (!launch) {
            return {
              ok: false,
              resolvedPath: resolved.path,
              error: `${EDITOR_APP_LABELS[requestedEditor]} is not installed or unavailable on this host.`,
            };
          }
          await execEditorCommand(launch, SHELL_ACTION_TIMEOUT_MS);
          return { ok: true, resolvedPath: resolved.path };
        }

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
