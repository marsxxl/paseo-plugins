import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type { PluginHandlerContext } from "@getpaseo/plugin/server";
import type { RpcInput } from "@getpaseo/plugin";

const execFileAsync = promisify(execFile);

type PaseoApi = PluginHandlerContext["paseo"];
import type {
  ChatNavigatorSettingsValues,
  ChatProviderSource,
  SearchHit,
  SearchSourceStats,
  searchHistoryRpc,
} from "../shared/contracts";

interface IndexedMessage {
  role: "user" | "assistant";
  text: string;
  textLower: string;
  timestamp: string;
  turnIndex: number;
  promptContext?: string;
}

interface CachedTranscript {
  filePath: string;
  mtimeMs: number;
  size: number;
  provider: ChatProviderSource;
  sessionId: string;
  sessionTitle: string;
  workspaceName: string;
  cwd?: string;
  messages: IndexedMessage[];
  truncatedHead: boolean;
  approxBytes: number;
  lastAccessed: number;
}

interface PaseoAgentLookup {
  agentId: string;
  workspaceId: string;
  workspaceName: string;
  title: string;
  provider: string;
  status: string;
  archivedAt: string | null;
  cwd: string;
  updatedAt: string;
  primarySessionIds: ReadonlySet<string>;
  hasSecondarySessions: boolean;
}

const ANTIGRAVITY_PROVIDER_RE = /antigravity|\bagy\b|(?:^|[_/-])agy(?:$|[_/-])/i;

function isAntigravityProvider(providerId: string | null | undefined): boolean {
  const low = (providerId ?? "").trim();
  return low.length > 0 && ANTIGRAVITY_PROVIDER_RE.test(low);
}

/**
 * Antigravity Safety Guard (Rule #1): never wake idle/closed/archived Antigravity
 * runtimes via `timeline.refetch()`. Disk transcripts remain fully searchable.
 */
function isIdleOrArchivedAntigravity(agent: Pick<PaseoAgentLookup, "provider" | "status" | "archivedAt">): boolean {
  return (
    isAntigravityProvider(agent.provider) &&
    (agent.status !== "running" || agent.archivedAt !== null)
  );
}

interface PaseoDirectoryIndex {
  byAgentId: Map<string, PaseoAgentLookup>;
  bySessionId: Map<string, PaseoAgentLookup>;
  recentAgents: PaseoAgentLookup[];
}

interface LiveTimelineCacheEntry {
  updatedAt: string;
  fetchedAtMs: number;
  messages: IndexedMessage[];
  approxBytes: number;
  lastAccessed: number;
}

interface SqliteScopeCacheEntry {
  maxSeqEnd: number;
  activeCount: number;
  messages: IndexedMessage[];
  firstUserText: string | null;
  approxBytes: number;
  lastAccessed: number;
}

interface SqliteStatementLike {
  all(...params: unknown[]): Array<Record<string, unknown>>;
}

interface SqliteDatabaseLike {
  prepare(sql: string): SqliteStatementLike;
  close(): void;
}

interface NodeSqliteModuleLike {
  DatabaseSync: new (
    path: string,
    options?: { readOnly?: boolean; timeout?: number },
  ) => SqliteDatabaseLike;
}

let cachedNodeSqliteModule: NodeSqliteModuleLike | null | undefined;

async function loadNodeSqliteModule(): Promise<NodeSqliteModuleLike | null> {
  if (cachedNodeSqliteModule !== undefined) {
    return cachedNodeSqliteModule;
  }
  try {
    const specifier = "node:sqlite";
    const mod = (await import(specifier)) as unknown as Partial<NodeSqliteModuleLike>;
    cachedNodeSqliteModule =
      typeof mod?.DatabaseSync === "function" ? (mod as NodeSqliteModuleLike) : null;
  } catch {
    cachedNodeSqliteModule = null;
  }
  return cachedNodeSqliteModule;
}

interface DiscoveredFile {
  filePath: string;
  mtimeMs: number;
  size: number;
  provider: ChatProviderSource;
  hintSessionId?: string;
  hintWorkspace?: string;
}

const MAX_FILE_READ_BYTES = 2 * 1024 * 1024; // Read up to 2MB tail for huge transcripts
const MAX_HEADER_READ_BYTES = 64 * 1024; // Read first 64KB header for session_meta / cwd / title when file > 2MB
const MAX_MESSAGE_TEXT_CHARS = 16_000;
const MAX_MESSAGES_PER_FILE = 800;
const MAX_FILES_PER_PROVIDER = 140;
const MAX_WALK_FILES = 30_000;
const MAX_WALK_DIRS = 10_000;
const WALK_STAT_BATCH_SIZE = 128;
const MAX_CACHE_ENTRIES = 320;
const MAX_CACHE_BYTES = 28 * 1024 * 1024;
const MAX_HITS_PER_SESSION = 4;
const LIVE_TIMELINE_MAX_AGENTS = 18;
const LIVE_TIMELINE_TTL_MS = 25_000;
const MAX_LIVE_CACHE_ENTRIES = 80;
const MAX_LIVE_CACHE_BYTES = 10 * 1024 * 1024;
const SQLITE_MAX_SCOPES = 180;
const SQLITE_CLI_MAX_SCOPES = 60;
const SQLITE_MAX_ROWS_PER_SCOPE = 400;
const SQLITE_MAX_TEXT_CHUNKS_PER_SCOPE = 12_000;
const SQLITE_CLI_TIMEOUT_MS = 1_500;
const SQLITE_CLI_MAX_BUFFER = 6 * 1024 * 1024;
const MAX_SQLITE_CACHE_ENTRIES = 220;
const MAX_SQLITE_CACHE_BYTES = 18 * 1024 * 1024;
const DISCOVERY_TTL_MS = 12_000;
const PARTIAL_DISCOVERY_TTL_MS = 4_000;
const DISCOVERY_DEADLINE_MS = 1_800;
const STAT_CONCURRENCY = 16;
const MAX_REGEX_LENGTH = 120;
const MAX_REGEX_QUANTIFIERS = 6;
const MAX_REGEX_UNBOUNDED_QUANTIFIERS = 2;
const MAX_REGEX_REPEAT_BOUND = 100;
const SEARCH_DEADLINE_MS = 2400;
const STALE_TRANSCRIPT_THRESHOLD_MS = 30_000;
const SHORT_DEDUPE_MAX_LEN = 40;
const SHORT_DEDUPE_TIME_WINDOW_MS = 5_000;
const MAX_COLLECTED_SESSION_IDS = 32;

const SESSION_HISTORY_KEYS = [
  "sessionHistory",
  "previousSessions",
  "sessions",
  "persistenceHistory",
  "previousPersistence",
  "previousSessionIds",
  "sessionIds",
  "providerHistory",
  "providerSessions",
  "handles",
  "previousHandles",
  "nativeHandles",
  "handoffs",
  "resumeFrom",
] as const;

const SESSION_ID_FIELD_KEYS = [
  "sessionId",
  "nativeHandle",
  "handle",
  "threadId",
  "conversationId",
  "previousSessionId",
  "priorSessionId",
  "resumeToken",
] as const;

function collectSecondarySessionIds(
  root: unknown,
  out: Set<string>,
  depth = 0,
): void {
  if (depth > 2 || out.size >= MAX_COLLECTED_SESSION_IDS || !root || typeof root !== "object") {
    return;
  }
  if (Array.isArray(root)) {
    const limit = Math.min(root.length, MAX_COLLECTED_SESSION_IDS);
    for (let i = 0; i < limit; i += 1) {
      if (out.size >= MAX_COLLECTED_SESSION_IDS) break;
      const item = root[i];
      if (typeof item === "string") {
        const trimmed = item.trim();
        if (trimmed.length >= 4) out.add(trimmed);
      } else if (item && typeof item === "object") {
        collectSecondarySessionIds(item, out, depth + 1);
      }
    }
    return;
  }
  const rec = root as Record<string, unknown>;
  for (const key of SESSION_ID_FIELD_KEYS) {
    if (out.size >= MAX_COLLECTED_SESSION_IDS) break;
    const val = rec[key];
    if (typeof val === "string") {
      const trimmed = val.trim();
      if (trimmed.length >= 4) out.add(trimmed);
    }
  }
  if (depth < 2) {
    for (const histKey of SESSION_HISTORY_KEYS) {
      if (out.size >= MAX_COLLECTED_SESSION_IDS) break;
      const val = rec[histKey];
      if (val && typeof val === "object") {
        collectSecondarySessionIds(val, out, depth + 1);
      }
    }
  }
}

function resolveHomeExpandedPath(rawPath: string): string {
  const trimmed = rawPath.trim();
  if (trimmed === "~") return os.homedir();
  if (trimmed.startsWith("~/") || trimmed.startsWith("~\\")) {
    return path.join(os.homedir(), trimmed.slice(2));
  }
  return path.resolve(trimmed);
}

function resolveAttributedProvider(rawProvider: string | null | undefined): string {
  const norm = (rawProvider ?? "").trim().toLowerCase();
  if (!norm) return "paseo";
  if (norm === "claude" || norm.startsWith("claude")) return "claude";
  if (norm === "codex" || norm.startsWith("codex")) return "codex";
  if (norm === "antigravity" || norm.startsWith("antigravity") || norm === "agy") {
    return "antigravity";
  }
  return norm;
}

function isKnownProviderSource(provider: string): provider is ChatProviderSource {
  return (
    provider === "paseo" ||
    provider === "claude" ||
    provider === "codex" ||
    provider === "antigravity"
  );
}

function isMatchingTranscriptProvider(
  transcriptProvider: ChatProviderSource,
  agentProvider: string,
): boolean {
  if (transcriptProvider === "paseo") return true;
  const norm = agentProvider.trim().toLowerCase();
  if (!norm) return true;
  if (transcriptProvider === "claude") return norm === "claude" || norm.startsWith("claude");
  if (transcriptProvider === "codex") return norm === "codex" || norm.startsWith("codex");
  if (transcriptProvider === "antigravity") {
    return norm === "antigravity" || norm.startsWith("antigravity") || norm === "agy";
  }
  return norm === transcriptProvider;
}

function yieldEventLoop(): Promise<void> {
  return new Promise<void>((resolve) => setImmediate(resolve));
}

const NON_TIMELINE_JSON_NAMES = new Set([
  "settings.json",
  "config.json",
  "metadata.json",
  "state.json",
  "bookmarks.json",
  "manifest.json",
  "package.json",
  "index.json",
  "agents.json",
  "workspaces.json",
]);

async function mapWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  const count = Math.max(1, Math.min(concurrency, items.length));
  await Promise.all(
    Array.from({ length: count }, async () => {
      while (cursor < items.length) {
        const idx = cursor;
        cursor += 1;
        results[idx] = await worker(items[idx]);
      }
    }),
  );
  return results;
}

type RegexAtomKind = "space" | "digit" | "word" | "literal" | "other";

interface RegexAtomInfo {
  readonly kind: RegexAtomKind;
  readonly literalChar?: string;
}

function classifyLiteralChar(ch: string): RegexAtomInfo {
  return { kind: "literal", literalChar: ch.toLowerCase() };
}

function regexAtomsMayOverlap(a: RegexAtomInfo, b: RegexAtomInfo): boolean {
  if (a.kind === "other" || b.kind === "other") return true;
  if (a.kind === "literal" && b.kind === "literal") {
    return a.literalChar === b.literalChar;
  }
  const [lit, cls] =
    a.kind === "literal"
      ? [a, b]
      : b.kind === "literal"
        ? [b, a]
        : [null, null];
  if (lit && cls) {
    const ch = lit.literalChar ?? "";
    if (cls.kind === "space") return /\s/.test(ch);
    if (cls.kind === "digit") return /[0-9]/.test(ch);
    if (cls.kind === "word") return /[a-z0-9_]/.test(ch);
    return true;
  }
  if (
    (a.kind === "space" && (b.kind === "digit" || b.kind === "word")) ||
    (b.kind === "space" && (a.kind === "digit" || a.kind === "word"))
  ) {
    return false;
  }
  // digit & word overlap (digits are word chars), and identical classes overlap.
  return true;
}

function validateSafeRegex(pattern: string): string | null {
  if (pattern.length > MAX_REGEX_LENGTH) {
    return `Regex pattern is too long (max ${MAX_REGEX_LENGTH} chars)`;
  }

  let totalQuantifiers = 0;
  let unboundedQuantifiers = 0;

  interface GroupState {
    hasQuantifier: boolean;
    hasAlternation: boolean;
    prevQuantifiedAtom: RegexAtomInfo | null;
  }

  const stack: GroupState[] = [
    { hasQuantifier: false, hasAlternation: false, prevQuantifiedAtom: null },
  ];

  const top = (): GroupState => stack[stack.length - 1];

  const parseQuantifier = (
    idx: number,
  ): {
    endIdx: number;
    isRepeating: boolean;
    isUnbounded: boolean;
    isOptionalOnly: boolean;
    error?: string;
  } | null => {
    const ch = pattern[idx];
    if (ch === "*" || ch === "+") {
      let endIdx = idx + 1;
      if (pattern[endIdx] === "?") endIdx += 1;
      return { endIdx, isRepeating: true, isUnbounded: true, isOptionalOnly: false };
    }
    if (ch === "?") {
      let endIdx = idx + 1;
      if (pattern[endIdx] === "?") endIdx += 1;
      return { endIdx, isRepeating: false, isUnbounded: false, isOptionalOnly: true };
    }
    if (ch === "{") {
      const m = pattern.slice(idx).match(/^\{(\d+)(?:,(\d*))?\}/);
      if (!m) return null;
      const min = Number.parseInt(m[1], 10);
      const hasComma = m[2] !== undefined;
      const maxStr = m[2] ?? "";
      const isUnbounded = hasComma && maxStr === "";
      const max = isUnbounded ? Number.POSITIVE_INFINITY : hasComma ? Number.parseInt(maxStr, 10) : min;
      if (min > MAX_REGEX_REPEAT_BOUND || (!isUnbounded && max > MAX_REGEX_REPEAT_BOUND)) {
        return {
          endIdx: idx + m[0].length,
          isRepeating: true,
          isUnbounded: true,
          isOptionalOnly: false,
          error: `Regex repetition bound exceeds max ${MAX_REGEX_REPEAT_BOUND}`,
        };
      }
      let endIdx = idx + m[0].length;
      if (pattern[endIdx] === "?") endIdx += 1;
      const isOptionalOnly = !isUnbounded && min === 0 && max <= 1;
      const isRepeating = isUnbounded || max > 1;
      const treatAsUnbounded = isUnbounded || max - min >= 10;
      return { endIdx, isRepeating, isUnbounded: treatAsUnbounded, isOptionalOnly };
    }
    return null;
  };

  let i = 0;
  while (i < pattern.length) {
    const ch = pattern[i];

    // Group open
    if (ch === "(") {
      let nextIdx = i + 1;
      if (pattern[nextIdx] === "?") {
        const mod = pattern[nextIdx + 1];
        if (mod === ":" || mod === "=" || mod === "!") {
          nextIdx += 2;
        } else if (mod === "<") {
          const mod2 = pattern[nextIdx + 2];
          if (mod2 === "=" || mod2 === "!") {
            nextIdx += 3;
          } else {
            const closeAngle = pattern.indexOf(">", nextIdx + 2);
            if (closeAngle > nextIdx) nextIdx = closeAngle + 1;
          }
        }
      }
      stack.push({ hasQuantifier: false, hasAlternation: false, prevQuantifiedAtom: null });
      i = nextIdx;
      continue;
    }

    // Alternation resets adjacent sequence tracking within current group
    if (ch === "|") {
      top().hasAlternation = true;
      top().prevQuantifiedAtom = null;
      i += 1;
      continue;
    }

    // Group close (produces a group atom that may itself be quantified)
    let atom: RegexAtomInfo | null = null;
    let isZeroWidthAnchor = false;
    let closedGroup: GroupState | null = null;

    if (ch === ")") {
      if (stack.length <= 1) {
        i += 1;
        continue;
      }
      closedGroup = stack.pop()!;
      atom = { kind: "other" };
      i += 1;
    } else if (ch === "^" || ch === "$") {
      isZeroWidthAnchor = true;
      i += 1;
    } else if (ch === "\\") {
      if (i + 1 >= pattern.length) {
        i += 1;
        continue;
      }
      const next = pattern[i + 1];
      if (next >= "1" && next <= "9") {
        return "Regex backreferences are disabled for safety";
      }
      if (next === "k" && pattern[i + 2] === "<") {
        return "Regex backreferences are disabled for safety";
      }
      if (next === "b" || next === "B") {
        isZeroWidthAnchor = true;
        i += 2;
      } else if (next === "d") {
        atom = { kind: "digit" };
        i += 2;
      } else if (next === "w") {
        atom = { kind: "word" };
        i += 2;
      } else if (next === "s") {
        atom = { kind: "space" };
        i += 2;
      } else if (next === "D" || next === "W" || next === "S") {
        atom = { kind: "other" };
        i += 2;
      } else if ((next === "p" || next === "P") && pattern[i + 2] === "{") {
        const closeBrace = pattern.indexOf("}", i + 3);
        atom = { kind: "other" };
        i = closeBrace > i ? closeBrace + 1 : i + 2;
      } else if (next === "x") {
        atom = { kind: "other" };
        i += 4;
      } else if (next === "u") {
        if (pattern[i + 2] === "{") {
          const closeBrace = pattern.indexOf("}", i + 3);
          i = closeBrace > i ? closeBrace + 1 : i + 2;
        } else {
          i += 6;
        }
        atom = { kind: "other" };
      } else {
        // Escaped literal such as \\, \., \+, \*, etc.
        atom = classifyLiteralChar(next);
        i += 2;
      }
    } else if (ch === "[") {
      // Parse character class atom up to matching unescaped ]
      let j = i + 1;
      if (pattern[j] === "^") j += 1;
      if (pattern[j] === "]") j += 1;
      while (j < pattern.length) {
        if (pattern[j] === "\\") {
          j += 2;
          continue;
        }
        if (pattern[j] === "]") {
          j += 1;
          break;
        }
        j += 1;
      }
      atom = { kind: "other" };
      i = j;
    } else if (ch === "*" || ch === "+" || ch === "?") {
      return "Unexpected or consecutive quantifier in regex";
    } else if (ch === ".") {
      atom = { kind: "other" };
      i += 1;
    } else {
      atom = classifyLiteralChar(ch);
      i += 1;
    }

    if (isZeroWidthAnchor) {
      // Anchors do not consume input, so keep prevQuantifiedAtom intact to catch `\w+\b\w+`.
      continue;
    }

    const q = i < pattern.length ? parseQuantifier(i) : null;
    if (q?.error) {
      return q.error;
    }

    if (q) {
      // Reject chained quantifiers such as `++`, `**`, `+*`, `{1,5}+`, `??+`
      const chained = q.endIdx < pattern.length ? parseQuantifier(q.endIdx) : null;
      if (chained && (chained.isRepeating || chained.isOptionalOnly)) {
        return "Consecutive quantifiers in regex are disallowed";
      }
    }

    const isRepeating = Boolean(q?.isRepeating);
    const isUnbounded = Boolean(q?.isUnbounded);

    if (closedGroup) {
      if (closedGroup.hasQuantifier && isRepeating) {
        return "Nested quantifiers in regex are disallowed to prevent backtracking stalls";
      }
      if (closedGroup.hasAlternation && isRepeating) {
        return "Quantified alternation groups are disallowed to prevent backtracking stalls";
      }
      if (closedGroup.hasQuantifier || isRepeating) {
        top().hasQuantifier = true;
      }
    }

    if (q && isRepeating) {
      totalQuantifiers += 1;
      if (totalQuantifiers > MAX_REGEX_QUANTIFIERS) {
        return `Too many quantifiers in regex (max ${MAX_REGEX_QUANTIFIERS})`;
      }
      if (isUnbounded) {
        unboundedQuantifiers += 1;
        if (unboundedQuantifiers > MAX_REGEX_UNBOUNDED_QUANTIFIERS) {
          return `Too many unbounded quantifiers in regex (max ${MAX_REGEX_UNBOUNDED_QUANTIFIERS})`;
        }
      }
      top().hasQuantifier = true;

      if (atom && top().prevQuantifiedAtom && regexAtomsMayOverlap(top().prevQuantifiedAtom!, atom)) {
        return "Adjacent repeating quantifiers on overlapping tokens are disallowed";
      }
      top().prevQuantifiedAtom = atom;
      i = q.endIdx;
    } else if (q && q.isOptionalOnly) {
      // Optional atom (e.g. `a?` or `{0,1}`): keep prevQuantifiedAtom so `\w+a?\w+` is still caught.
      i = q.endIdx;
    } else {
      // Required non-repeating atom breaks adjacency between repeating quantifiers.
      top().prevQuantifiedAtom = null;
    }
  }

  return null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

function cleanDisplayText(raw: string): string {
  return raw
    .replace(/<\/?USER_REQUEST>/gi, "")
    .replace(/\r\n/g, "\n")
    .trim();
}

function isBoilerplateMessage(text: string): boolean {
  const t = text.trim();
  if (!t) return true;
  if (
    t.startsWith("<environment_context>") ||
    t.startsWith("<permissions instructions>") ||
    t.startsWith("# AGENTS.md instructions") ||
    t.startsWith("<SYSTEM_MESSAGE>")
  ) {
    return true;
  }
  return false;
}

function extractTextFromContent(content: unknown, depth = 0): string {
  if (depth > 4 || content == null) return "";
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    const parts: string[] = [];
    for (const part of content) {
      if (typeof part === "string") {
        if (part.trim()) parts.push(part);
        continue;
      }
      const rec = asRecord(part);
      if (!rec) continue;
      const type = typeof rec.type === "string" ? rec.type.toLowerCase() : "";
      // Skip raw tool results / thinking / signatures / base64 images
      if (
        type === "tool_use" ||
        type === "tool_result" ||
        type === "tool_call" ||
        type === "functioncall" ||
        type === "functionresponse" ||
        type === "image" ||
        type === "thinking" ||
        type === "reasoning"
      ) {
        continue;
      }
      if (typeof rec.text === "string" && rec.text.trim()) {
        parts.push(rec.text);
      } else if (typeof rec.content === "string" && rec.content.trim()) {
        parts.push(rec.content);
      } else if (Array.isArray(rec.parts)) {
        const nested = extractTextFromContent(rec.parts, depth + 1);
        if (nested) parts.push(nested);
      }
    }
    return parts.join("\n").trim();
  }
  const rec = asRecord(content);
  if (!rec) return "";
  if (typeof rec.text === "string") return rec.text;
  if (rec.parts !== undefined) return extractTextFromContent(rec.parts, depth + 1);
  if (rec.content !== undefined) return extractTextFromContent(rec.content, depth + 1);
  if (typeof rec.message === "string") return rec.message;
  return "";
}

function basenameSafe(dirPath: string | undefined): string {
  if (!dirPath) return "";
  const normalized = dirPath.replace(/\\/g, "/").replace(/\/+$/, "");
  const idx = normalized.lastIndexOf("/");
  return idx >= 0 ? normalized.slice(idx + 1) : normalized;
}

function decodeClaudeProjectDirName(dirName: string): string {
  // Claude stores cwd as "-Users-foo-bar-project"
  const parts = dirName.split("-").filter(Boolean);
  if (parts.length === 0) return dirName;
  return parts.slice(-2).join("/");
}

function formatTitleCandidate(raw: string): string {
  const firstLine = raw.split("\n").find((line) => line.trim().length > 0) ?? raw;
  const cleaned = firstLine.replace(/^#+\s*/, "").trim();
  if (!cleaned) return "";
  return cleaned.length > 72 ? `${cleaned.slice(0, 71)}…` : cleaned;
}

function makeTitleFromMessages(
  messages: readonly IndexedMessage[],
  fallback: string,
  firstUserText?: string | null,
): string {
  if (firstUserText) {
    const formatted = formatTitleCandidate(firstUserText);
    if (formatted) return formatted;
  }
  for (const msg of messages) {
    if (msg.role === "user" && msg.text.length > 0) {
      const formatted = formatTitleCandidate(msg.text);
      if (formatted) return formatted;
    }
  }
  return fallback;
}

interface BoundedFileText {
  header: string;
  body: string;
  truncatedHead: boolean;
}

async function readBoundedTranscript(filePath: string, size: number): Promise<BoundedFileText> {
  if (size <= MAX_FILE_READ_BYTES) {
    const body = await fs.readFile(filePath, "utf8");
    return { header: "", body, truncatedHead: false };
  }
  const handle = await fs.open(filePath, "r");
  try {
    // Always capture the head slice first so line-1 metadata (e.g. Codex session_meta) is preserved.
    const headerLen = Math.min(MAX_HEADER_READ_BYTES, size);
    const headerBuf = Buffer.allocUnsafe(headerLen);
    const { bytesRead: headerBytesRead } = await handle.read(headerBuf, 0, headerLen, 0);
    const header = headerBuf.toString("utf8", 0, headerBytesRead);

    const start = Math.max(0, size - MAX_FILE_READ_BYTES);
    const len = size - start;
    const buffer = Buffer.allocUnsafe(len);
    const { bytesRead } = await handle.read(buffer, 0, len, start);
    const text = buffer.toString("utf8", 0, bytesRead);
    const firstNewline = text.indexOf("\n");
    const body = firstNewline >= 0 ? text.slice(firstNewline + 1) : text;
    return { header, body, truncatedHead: true };
  } finally {
    await handle.close();
  }
}

function forEachLine(text: string, onLine: (line: string) => void): void {
  let start = 0;
  const len = text.length;
  while (start < len) {
    const nl = text.indexOf("\n", start);
    if (nl < 0) {
      onLine(text.slice(start));
      break;
    }
    onLine(text.slice(start, nl));
    start = nl + 1;
  }
}

function decodeJsonStringLiteral(rawEscaped: string): string | undefined {
  try {
    const parsed: unknown = JSON.parse(`"${rawEscaped}"`);
    return typeof parsed === "string" && parsed.trim().length > 0 ? parsed.trim() : undefined;
  } catch {
    return undefined;
  }
}

function extractTruncatedCodexSessionMeta(line: string): { id?: string; cwd?: string } {
  const payloadIdx = line.indexOf('"payload"');
  const slice = payloadIdx >= 0 ? line.slice(payloadIdx, payloadIdx + 8192) : line.slice(0, 8192);
  const idMatch = slice.match(/"id"\s*:\s*"((?:[^"\\]|\\.){1,256})"/);
  const cwdMatch = slice.match(/"cwd"\s*:\s*"((?:[^"\\]|\\.){1,2048})"/);
  return {
    ...(idMatch ? { id: decodeJsonStringLiteral(idMatch[1]) } : {}),
    ...(cwdMatch ? { cwd: decodeJsonStringLiteral(cwdMatch[1]) } : {}),
  };
}

const NUMERIC_DIR_RE = /^\d{2,4}$/;

function computeDateShardUpperBoundMs(dateParts: readonly number[]): number | null {
  if (dateParts.length === 1) {
    const [year] = dateParts;
    if (year < 1970 || year > 2200) return null;
    // End of YYYY with +1 day timezone/clock skew margin
    return Date.UTC(year + 1, 0, 2);
  }
  if (dateParts.length === 2) {
    const [year, month] = dateParts;
    if (year < 1970 || year > 2200 || month < 1 || month > 12) return null;
    // End of YYYY/MM with +1 day margin (JS Date months are 0-based so `month` is next month)
    return Date.UTC(year, month, 2);
  }
  if (dateParts.length === 3) {
    const [year, month, day] = dateParts;
    if (year < 1970 || year > 2200 || month < 1 || month > 12 || day < 1 || day > 31) return null;
    // End of YYYY/MM/DD with +1 day timezone/clock skew margin
    return Date.UTC(year, month - 1, day + 2);
  }
  return null;
}

interface WalkFilesResult {
  files: Array<{ filePath: string; mtimeMs: number; size: number }>;
  partial: boolean;
  capped: boolean;
}

interface DiscoveryOutcome {
  files: DiscoveredFile[];
  partial: boolean;
  capped: boolean;
}

interface DiscoveryResult {
  files: DiscoveredFile[];
  truncated: boolean;
}

async function walkFiles(
  rootDir: string,
  options: {
    maxDepth: number;
    accept: (fileName: string, fullPath: string) => boolean;
    topK?: number;
    maxVisitedFiles?: number;
    deadlineMs?: number;
    isDisposed?: () => boolean;
    dateSharded?: boolean;
  },
): Promise<WalkFilesResult> {
  type FileEntry = { filePath: string; mtimeMs: number; size: number };
  const topK = options.topK ?? MAX_FILES_PER_PROVIDER;
  const maxVisitedFiles = options.maxVisitedFiles ?? MAX_WALK_FILES;

  const topFiles: FileEntry[] = [];
  let minTopMtime = Number.NEGATIVE_INFINITY;
  const pendingPaths: string[] = [];
  let visitedFiles = 0;
  let visitedDirs = 0;
  let partial = false;
  let capped = false;

  const isStopped = (): boolean => {
    if (options.isDisposed?.()) {
      partial = true;
      return true;
    }
    if (options.deadlineMs !== undefined && Date.now() >= options.deadlineMs) {
      partial = true;
      return true;
    }
    return false;
  };

  const foldFileEntry = (item: FileEntry) => {
    if (topFiles.length >= topK && item.mtimeMs <= minTopMtime) {
      capped = true;
      return;
    }
    topFiles.push(item);
    if (topFiles.length >= topK * 2) {
      topFiles.sort((a, b) => b.mtimeMs - a.mtimeMs);
      topFiles.length = topK;
      minTopMtime = topFiles[topK - 1].mtimeMs;
      capped = true;
    } else if (topFiles.length === topK) {
      topFiles.sort((a, b) => b.mtimeMs - a.mtimeMs);
      minTopMtime = topFiles[topK - 1].mtimeMs;
    }
  };

  const flushBatch = async () => {
    if (pendingPaths.length === 0) return;
    const batch = pendingPaths.splice(0, pendingPaths.length);
    const stated = await mapWithConcurrency(batch, STAT_CONCURRENCY, async (filePath) => {
      if (isStopped()) return null;
      try {
        const stat = await fs.stat(filePath);
        if (stat.size > 0) {
          return { filePath, mtimeMs: stat.mtimeMs, size: stat.size };
        }
      } catch {
        // Skip unreadable files.
      }
      return null;
    });
    for (const item of stated) {
      if (item) foldFileEntry(item);
    }
  };

  async function orderSubdirs(
    dirEntries: Array<{ name: string; fullPath: string }>,
  ): Promise<{ entries: Array<{ name: string; fullPath: string }>; allNumeric: boolean }> {
    if (dirEntries.length <= 1) {
      return {
        entries: dirEntries,
        allNumeric: dirEntries.length === 1 && NUMERIC_DIR_RE.test(dirEntries[0].name),
      };
    }
    const allNumeric = dirEntries.every((d) => NUMERIC_DIR_RE.test(d.name));
    if (allNumeric) {
      // Date-sharded trees (e.g. ~/.codex/sessions/YYYY/MM/DD): newest dates first with zero extra stat calls.
      return {
        entries: [...dirEntries].sort((a, b) => b.name.localeCompare(a.name)),
        allNumeric: true,
      };
    }
    const statedDirs = await mapWithConcurrency(dirEntries, STAT_CONCURRENCY, async (d) => {
      if (isStopped()) return { ...d, mtimeMs: 0 };
      try {
        const st = await fs.stat(d.fullPath);
        return { ...d, mtimeMs: st.mtimeMs };
      } catch {
        return { ...d, mtimeMs: 0 };
      }
    });
    statedDirs.sort((a, b) => {
      if (b.mtimeMs !== a.mtimeMs) return b.mtimeMs - a.mtimeMs;
      return b.name.localeCompare(a.name);
    });
    return { entries: statedDirs, allNumeric: false };
  }

  async function visit(dir: string, depth: number, dateParts: readonly number[]): Promise<void> {
    if (isStopped() || depth > options.maxDepth) {
      return;
    }
    if (visitedFiles >= maxVisitedFiles || visitedDirs >= MAX_WALK_DIRS) {
      capped = true;
      return;
    }
    visitedDirs += 1;
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    if (isStopped()) return;

    const childDirs: Array<{ name: string; fullPath: string }> = [];
    for (const entry of entries) {
      if (isStopped()) break;
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === "node_modules" || entry.name === ".git") continue;
        childDirs.push({ name: entry.name, fullPath });
      } else if (entry.isFile() && options.accept(entry.name, fullPath)) {
        if (visitedFiles >= maxVisitedFiles) {
          capped = true;
          continue;
        }
        visitedFiles += 1;
        pendingPaths.push(fullPath);
        if (pendingPaths.length >= WALK_STAT_BATCH_SIZE) {
          await flushBatch();
        }
      }
    }

    if (!isStopped() && depth < options.maxDepth && childDirs.length > 0) {
      if (visitedFiles >= maxVisitedFiles || visitedDirs >= MAX_WALK_DIRS) {
        capped = true;
        return;
      }
      const { entries: ordered, allNumeric } = await orderSubdirs(childDirs);
      for (const child of ordered) {
        if (isStopped()) {
          break;
        }
        if (visitedFiles >= maxVisitedFiles || visitedDirs >= MAX_WALK_DIRS) {
          capped = true;
          break;
        }
        const nextDateParts =
          options.dateSharded && allNumeric && dateParts.length < 3
            ? [...dateParts, Number.parseInt(child.name, 10)]
            : dateParts;

        // Early-stop date-sharded trees (e.g. Codex YYYY/MM/DD) once topK is full
        // and the folder date is strictly older than the worst retained mtime.
        if (options.dateSharded && allNumeric && nextDateParts.length > dateParts.length) {
          if (pendingPaths.length > 0) {
            await flushBatch();
          }
          if (topFiles.length >= topK) {
            const folderUpperBound = computeDateShardUpperBoundMs(nextDateParts);
            if (folderUpperBound !== null && folderUpperBound < minTopMtime) {
              capped = true;
              break;
            }
          }
        }

        await visit(child.fullPath, depth + 1, nextDateParts);
      }
    }
  }

  await visit(rootDir, 0, []);
  if (!isStopped()) {
    await flushBatch();
  }

  topFiles.sort((a, b) => b.mtimeMs - a.mtimeMs);
  if (topFiles.length > topK) {
    topFiles.length = topK;
    capped = true;
  }
  return { files: topFiles, partial, capped };
}

class BoundedMessageWindow {
  private readonly buf: Array<IndexedMessage | undefined>;
  private readonly capacity: number;
  private writePos = 0;
  private count = 0;
  private lastMsg: IndexedMessage | null = null;
  private turnIndex = 0;
  private lastPrompt = "";
  firstUserText: string | null = null;

  constructor(capacity: number) {
    this.capacity = Math.max(1, capacity);
    this.buf = new Array<IndexedMessage | undefined>(this.capacity);
  }

  append(role: "user" | "assistant", rawText: string, timestamp: string): void {
    const cleaned = cleanDisplayText(rawText);
    if (!cleaned || isBoilerplateMessage(cleaned)) return;
    const clipped =
      cleaned.length > MAX_MESSAGE_TEXT_CHARS
        ? cleaned.slice(0, MAX_MESSAGE_TEXT_CHARS)
        : cleaned;

    // Dedupe adjacent identical messages (common when rollouts log both event_msg and response_item)
    if (this.lastMsg && this.lastMsg.role === role && this.lastMsg.text === clipped) {
      return;
    }

    if (role === "user") {
      this.turnIndex += 1;
      this.lastPrompt = clipped.slice(0, 320);
      if (this.firstUserText === null) {
        this.firstUserText = clipped;
      }
    }

    const msg: IndexedMessage = {
      role,
      text: clipped,
      textLower: clipped.toLowerCase(),
      timestamp,
      turnIndex: Math.max(1, this.turnIndex),
      ...(role === "assistant" && this.lastPrompt ? { promptContext: this.lastPrompt } : {}),
    };

    this.buf[this.writePos] = msg;
    this.writePos = (this.writePos + 1) % this.capacity;
    if (this.count < this.capacity) {
      this.count += 1;
    }
    this.lastMsg = msg;
  }

  toArray(): IndexedMessage[] {
    if (this.count === 0) return [];
    const out = new Array<IndexedMessage>(this.count);
    const start = this.count < this.capacity ? 0 : this.writePos;
    for (let i = 0; i < this.count; i += 1) {
      out[i] = this.buf[(start + i) % this.capacity]!;
    }
    return out;
  }
}

function parseClaudeTranscript(raw: BoundedFileText, file: DiscoveredFile): CachedTranscript {
  const window = new BoundedMessageWindow(MAX_MESSAGES_PER_FILE);
  const fileStem = path.basename(file.filePath, ".jsonl");
  const isSubagentFile =
    path.basename(path.dirname(file.filePath)).toLowerCase() === "subagents";
  let sessionId = file.hintSessionId ?? fileStem;
  let cwd: string | undefined;
  let customTitle: string | undefined;
  let headerFirstUserText: string | null = null;
  const fallbackIso = new Date(file.mtimeMs).toISOString();

  const processLine = (line: string, metadataOnly: boolean) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed[0] !== "{") return;
    let obj: Record<string, unknown> | null = null;
    try {
      obj = asRecord(JSON.parse(trimmed));
    } catch {
      return;
    }
    if (!obj) return;
    if (obj.isMeta === true) return;

    if (!cwd) cwd = asString(obj.cwd);
    const sid = asString(obj.sessionId);
    if (sid) {
      // Subagent JSONL files carry their parent's sessionId; preserve the unique file stem
      // so subagent hits never collide with the parent session or sibling subagents.
      sessionId = isSubagentFile ? `${sid}:${fileStem}` : sid;
    }

    const entryType = typeof obj.type === "string" ? obj.type.toLowerCase() : "";
    if (entryType === "summary") {
      const summary = asString(obj.summary);
      if (summary) customTitle = summary;
      return;
    }

    const msgObj = asRecord(obj.message);
    const roleRaw =
      (typeof msgObj?.role === "string" ? msgObj.role : undefined) ??
      (entryType === "user" || entryType === "assistant" ? entryType : undefined) ??
      (typeof obj.role === "string" ? obj.role : undefined);

    if (roleRaw !== "user" && roleRaw !== "assistant") return;
    const content = msgObj ? msgObj.content : obj.content ?? obj.text;
    const text = extractTextFromContent(content);
    if (!text) return;

    if (metadataOnly) {
      if (roleRaw === "user" && headerFirstUserText === null) {
        const cleaned = cleanDisplayText(text);
        if (cleaned && !isBoilerplateMessage(cleaned)) {
          headerFirstUserText = cleaned;
        }
      }
      return;
    }

    const ts = asString(obj.timestamp) ?? fallbackIso;
    window.append(roleRaw, text, ts);
  };

  if (raw.header) {
    forEachLine(raw.header, (line) => processLine(line, true));
  }
  forEachLine(raw.body, (line) => processLine(line, false));

  const messages = window.toArray();
  const workspaceName =
    basenameSafe(cwd) ||
    file.hintWorkspace ||
    decodeClaudeProjectDirName(path.basename(path.dirname(file.filePath)));
  const sessionTitle =
    customTitle ??
    makeTitleFromMessages(messages, workspaceName || sessionId, headerFirstUserText ?? window.firstUserText);

  return buildCachedTranscript(
    file,
    "claude",
    sessionId,
    sessionTitle,
    workspaceName,
    cwd,
    messages,
    raw.truncatedHead,
  );
}

function parseCodexTranscript(raw: BoundedFileText, file: DiscoveredFile): CachedTranscript {
  const window = new BoundedMessageWindow(MAX_MESSAGES_PER_FILE);
  let sessionId = file.hintSessionId ?? path.basename(file.filePath, ".jsonl");
  let cwd: string | undefined;
  let headerFirstUserText: string | null = null;
  const fallbackIso = new Date(file.mtimeMs).toISOString();

  const processLine = (line: string, metadataOnly: boolean) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed[0] !== "{") return;
    let obj: Record<string, unknown> | null = null;
    try {
      obj = asRecord(JSON.parse(trimmed));
    } catch {
      if (metadataOnly && trimmed.includes('"session_meta"')) {
        const extracted = extractTruncatedCodexSessionMeta(trimmed);
        if (extracted.id) sessionId = extracted.id;
        if (extracted.cwd && !cwd) cwd = extracted.cwd;
      }
      return;
    }
    if (!obj) return;

    const ts = asString(obj.timestamp) ?? fallbackIso;
    const entryType = typeof obj.type === "string" ? obj.type : "";
    const payload = asRecord(obj.payload);

    if (entryType === "session_meta" && payload) {
      const id = asString(payload.id);
      if (id) sessionId = id;
      const c = asString(payload.cwd);
      if (c) cwd = c;
      return;
    }

    const recordMessage = (role: "user" | "assistant", text: string) => {
      if (!text) return;
      if (metadataOnly) {
        if (role === "user" && headerFirstUserText === null) {
          const cleaned = cleanDisplayText(text);
          if (cleaned && !isBoilerplateMessage(cleaned)) {
            headerFirstUserText = cleaned;
          }
        }
        return;
      }
      window.append(role, text, ts);
    };

    if (entryType === "response_item" && payload && payload.type === "message") {
      const roleRaw = typeof payload.role === "string" ? payload.role : "";
      if (roleRaw !== "user" && roleRaw !== "assistant") return;
      recordMessage(roleRaw, extractTextFromContent(payload.content));
      return;
    }

    if (entryType === "event_msg" && payload) {
      const pType = typeof payload.type === "string" ? payload.type : "";
      if (pType === "user_message") {
        recordMessage("user", asString(payload.message) ?? asString(payload.text) ?? "");
      } else if (pType === "agent_message" || pType === "assistant_message") {
        recordMessage("assistant", asString(payload.message) ?? asString(payload.text) ?? "");
      }
      return;
    }

    // Legacy / flat Codex format
    if (entryType === "message" || obj.role === "user" || obj.role === "assistant") {
      const roleRaw = typeof obj.role === "string" ? obj.role : "";
      if (roleRaw !== "user" && roleRaw !== "assistant") return;
      recordMessage(roleRaw, extractTextFromContent(obj.content ?? obj.text));
    }
  };

  if (raw.header) {
    forEachLine(raw.header, (line) => processLine(line, true));
  }
  forEachLine(raw.body, (line) => processLine(line, false));

  const messages = window.toArray();
  const workspaceName = basenameSafe(cwd) || "Codex";
  const sessionTitle = makeTitleFromMessages(
    messages,
    workspaceName,
    headerFirstUserText ?? window.firstUserText,
  );
  return buildCachedTranscript(
    file,
    "codex",
    sessionId,
    sessionTitle,
    workspaceName,
    cwd,
    messages,
    raw.truncatedHead,
  );
}

function parseAntigravityTranscript(raw: BoundedFileText, file: DiscoveredFile): CachedTranscript {
  const window = new BoundedMessageWindow(MAX_MESSAGES_PER_FILE);
  const sessionId = file.hintSessionId ?? path.basename(path.dirname(path.dirname(path.dirname(file.filePath))));
  let cwd: string | undefined;
  let headerFirstUserText: string | null = null;
  const fallbackIso = new Date(file.mtimeMs).toISOString();

  const processLine = (line: string, metadataOnly: boolean) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed[0] !== "{") return;
    let obj: Record<string, unknown> | null = null;
    try {
      obj = asRecord(JSON.parse(trimmed));
    } catch {
      return;
    }
    if (!obj) return;

    if (!cwd) {
      cwd = asString(obj.cwd) ?? asString(obj.workspace) ?? asString(asRecord(obj.metadata)?.cwd);
    }

    const ts =
      asString(obj.timestamp) ??
      asString(obj.created_at) ??
      asString(obj.createdAt) ??
      asString(obj.time) ??
      fallbackIso;

    const payload = asRecord(obj.payload) ?? asRecord(obj.data) ?? asRecord(obj.message) ?? obj;
    const typeRaw = String(obj.type ?? obj.event ?? obj.kind ?? payload.type ?? "").toLowerCase();
    const roleField = String(
      obj.role ?? obj.author ?? obj.sender ?? payload.role ?? payload.author ?? "",
    ).toLowerCase();
    const sourceField = String(obj.source ?? payload.source ?? "").toLowerCase();

    // Skip tool outputs, system prompts, and generic tool events from conversation search.
    if (
      sourceField === "tool" ||
      sourceField === "system" ||
      typeRaw === "system_message" ||
      typeRaw === "generic"
    ) {
      return;
    }

    let role: "user" | "assistant" | null = null;
    if (
      roleField === "user" ||
      sourceField === "user" ||
      typeRaw === "user" ||
      typeRaw === "user_input" ||
      typeRaw === "user_message" ||
      typeRaw === "user_request"
    ) {
      role = "user";
    } else if (
      roleField === "assistant" ||
      roleField === "model" ||
      sourceField === "model" ||
      sourceField === "assistant" ||
      typeRaw === "assistant" ||
      typeRaw === "assistant_message" ||
      typeRaw === "model" ||
      typeRaw === "model_response" ||
      typeRaw === "planner_response"
    ) {
      role = "assistant";
    }

    if (!role) return;

    const textCandidate =
      extractTextFromContent(payload.content) ||
      extractTextFromContent(payload.parts) ||
      extractTextFromContent(payload.text) ||
      extractTextFromContent(obj.content) ||
      extractTextFromContent(obj.parts) ||
      extractTextFromContent(obj.text) ||
      extractTextFromContent(obj.user_request) ||
      extractTextFromContent(obj.response);

    if (!textCandidate) return;

    if (metadataOnly) {
      if (role === "user" && headerFirstUserText === null) {
        const cleaned = cleanDisplayText(textCandidate);
        if (cleaned && !isBoilerplateMessage(cleaned)) {
          headerFirstUserText = cleaned;
        }
      }
      return;
    }

    window.append(role, textCandidate, ts);
  };

  if (raw.header) {
    forEachLine(raw.header, (line) => processLine(line, true));
  }
  forEachLine(raw.body, (line) => processLine(line, false));

  const messages = window.toArray();
  const workspaceName = basenameSafe(cwd) || "Antigravity";
  const sessionTitle = makeTitleFromMessages(
    messages,
    `Antigravity ${sessionId.slice(0, 8)}`,
    headerFirstUserText ?? window.firstUserText,
  );
  return buildCachedTranscript(
    file,
    "antigravity",
    sessionId,
    sessionTitle,
    workspaceName,
    cwd,
    messages,
    raw.truncatedHead,
  );
}

function extractPaseoItemMessage(
  obj: Record<string, unknown>,
  fallbackIso: string,
): { role: "user" | "assistant"; text: string; timestamp: string } | null {
  const ts = asString(obj.timestamp) ?? asString(obj.createdAt) ?? fallbackIso;
  const item = asRecord(obj.item) ?? asRecord(obj.message) ?? obj;
  const type = typeof item.type === "string" ? item.type : "";
  if (type === "user_message") {
    const text = extractTextFromContent(item.text ?? item.content);
    return text ? { role: "user", text, timestamp: ts } : null;
  }
  if (type === "assistant_message") {
    const text = extractTextFromContent(item.text ?? item.content);
    return text ? { role: "assistant", text, timestamp: ts } : null;
  }
  const role = typeof item.role === "string" ? item.role : "";
  if (role === "user" || role === "assistant") {
    const text = extractTextFromContent(item.text ?? item.content ?? item.message);
    return text ? { role, text, timestamp: ts } : null;
  }
  return null;
}

function parsePaseoFileTranscript(raw: BoundedFileText, file: DiscoveredFile): CachedTranscript {
  const window = new BoundedMessageWindow(MAX_MESSAGES_PER_FILE);
  let sessionId =
    file.hintSessionId ??
    path.basename(file.filePath).replace(/\.(jsonl|json)$/i, "");
  let cwd: string | undefined;
  let title: string | undefined;
  let headerFirstUserText: string | null = null;
  const fallbackIso = new Date(file.mtimeMs).toISOString();

  const trimmedAll = raw.body.trim();
  if (file.filePath.endsWith(".json") && (trimmedAll.startsWith("{") || trimmedAll.startsWith("["))) {
    try {
      const parsed: unknown = JSON.parse(trimmedAll);
      if (Array.isArray(parsed)) {
        for (const el of parsed) {
          const rec = asRecord(el);
          if (!rec) continue;
          const extracted = extractPaseoItemMessage(rec, fallbackIso);
          if (extracted) {
            window.append(extracted.role, extracted.text, extracted.timestamp);
          }
        }
      } else {
        const rec = asRecord(parsed);
        if (rec) {
          sessionId = asString(rec.agentId) ?? asString(rec.id) ?? sessionId;
          cwd = asString(rec.cwd);
          title = asString(rec.title);
          const list = Array.isArray(rec.entries)
            ? rec.entries
            : Array.isArray(rec.timeline)
              ? rec.timeline
              : Array.isArray(rec.messages)
                ? rec.messages
                : [];
          for (const el of list) {
            const itemRec = asRecord(el);
            if (!itemRec) continue;
            const extracted = extractPaseoItemMessage(itemRec, fallbackIso);
            if (extracted) {
              window.append(extracted.role, extracted.text, extracted.timestamp);
            }
          }
        }
      }
    } catch {
      // Ignore malformed JSON file.
    }
  } else {
    const processLine = (line: string, metadataOnly: boolean) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed[0] !== "{") return;
      let rec: Record<string, unknown> | null = null;
      try {
        rec = asRecord(JSON.parse(trimmed));
      } catch {
        return;
      }
      if (!rec) return;
      if (!cwd) cwd = asString(rec.cwd);
      if (!title) title = asString(rec.title) ?? asString(rec.name);
      const recType = typeof rec.type === "string" ? rec.type : "";
      const aid =
        asString(rec.agentId) ??
        (recType === "session" ? asString(rec.id) : undefined);
      if (aid) sessionId = aid;
      if (recType === "session") return;
      const extracted = extractPaseoItemMessage(rec, fallbackIso);
      if (!extracted) return;
      if (metadataOnly) {
        if (extracted.role === "user" && headerFirstUserText === null) {
          const cleaned = cleanDisplayText(extracted.text);
          if (cleaned && !isBoilerplateMessage(cleaned)) {
            headerFirstUserText = cleaned;
          }
        }
        return;
      }
      window.append(extracted.role, extracted.text, extracted.timestamp);
    };

    if (raw.header) {
      forEachLine(raw.header, (line) => processLine(line, true));
    }
    forEachLine(raw.body, (line) => processLine(line, false));
  }

  const messages = window.toArray();
  const workspaceName = basenameSafe(cwd) || "Paseo";
  const sessionTitle =
    title ?? makeTitleFromMessages(messages, workspaceName, headerFirstUserText ?? window.firstUserText);
  return buildCachedTranscript(
    file,
    "paseo",
    sessionId,
    sessionTitle,
    workspaceName,
    cwd,
    messages,
    raw.truncatedHead,
  );
}

function buildCachedTranscript(
  file: DiscoveredFile,
  provider: ChatProviderSource,
  sessionId: string,
  sessionTitle: string,
  workspaceName: string,
  cwd: string | undefined,
  messages: IndexedMessage[],
  truncatedHead: boolean,
): CachedTranscript {
  let approxBytes = 256;
  for (const m of messages) {
    approxBytes += m.text.length * 4 + 64;
  }
  return {
    filePath: file.filePath,
    mtimeMs: file.mtimeMs,
    size: file.size,
    provider,
    sessionId,
    sessionTitle,
    workspaceName,
    cwd,
    messages,
    truncatedHead,
    approxBytes,
    lastAccessed: Date.now(),
  };
}

interface MatchLocation {
  index: number;
  length: number;
}

function findMatch(
  text: string,
  textLower: string,
  queryLower: string,
  queryTokens: readonly string[],
  regex: RegExp | null,
): MatchLocation | null {
  if (regex) {
    regex.lastIndex = 0;
    const m = regex.exec(text);
    if (!m || m[0].length === 0) return null;
    return { index: m.index, length: m[0].length };
  }
  const exactIdx = textLower.indexOf(queryLower);
  if (exactIdx >= 0) {
    return { index: exactIdx, length: queryLower.length };
  }
  if (queryTokens.length > 1) {
    let firstIdx = -1;
    let firstLen = 0;
    for (const token of queryTokens) {
      const idx = textLower.indexOf(token);
      if (idx < 0) return null;
      if (firstIdx < 0 || idx < firstIdx) {
        firstIdx = idx;
        firstLen = token.length;
      }
    }
    if (firstIdx >= 0) {
      return { index: firstIdx, length: firstLen };
    }
  }
  return null;
}

function buildSnippet(
  text: string,
  matchIndex: number,
  matchLength: number,
): { snippet: string; matchStart: number; matchLength: number } {
  const safeIndex = Math.max(0, Math.min(text.length, matchIndex));
  const safeLen = Math.max(0, Math.min(text.length - safeIndex, matchLength));
  const radiusBefore = 68;
  const radiusAfter = 116;

  // Slice a bounded window around the actual match occurrence before flattening whitespace
  // so repeated matches earlier in the message never hijack the highlighted position.
  const rawStart = Math.max(0, safeIndex - radiusBefore * 3);
  const rawEnd = Math.min(text.length, safeIndex + safeLen + radiusAfter * 3);

  const flatBeforeFull = text.slice(rawStart, safeIndex).replace(/\s+/g, " ");
  const flatMatch = text.slice(safeIndex, safeIndex + safeLen).replace(/\s+/g, " ");
  const flatAfterFull = text.slice(safeIndex + safeLen, rawEnd).replace(/\s+/g, " ");

  const beforeClipped = flatBeforeFull.length > radiusBefore;
  const afterClipped = flatAfterFull.length > radiusAfter;
  const before = beforeClipped ? flatBeforeFull.slice(flatBeforeFull.length - radiusBefore) : flatBeforeFull;
  const after = afterClipped ? flatAfterFull.slice(0, radiusAfter) : flatAfterFull;

  const prefix = rawStart > 0 || beforeClipped ? "…" : "";
  const suffix = rawEnd < text.length || afterClipped ? "…" : "";
  const snippet = `${prefix}${before}${flatMatch}${after}${suffix}`;
  const matchStart = prefix.length + before.length;
  return {
    snippet,
    matchStart: Math.max(0, Math.min(snippet.length, matchStart)),
    matchLength: Math.max(0, Math.min(snippet.length - matchStart, flatMatch.length)),
  };
}

function estimateMessagesBytes(messages: readonly IndexedMessage[]): number {
  let approxBytes = 256;
  for (const m of messages) {
    approxBytes += m.text.length * 4 + 64;
  }
  return approxBytes;
}

export class SearchService {
  private readonly fileCache = new Map<string, CachedTranscript>();
  private cacheBytes = 0;
  private readonly inFlightLoads = new Map<string, Promise<CachedTranscript | null>>();
  private readonly liveTimelineCache = new Map<string, LiveTimelineCacheEntry>();
  private liveCacheBytes = 0;
  private readonly sqliteScopeCache = new Map<string, SqliteScopeCacheEntry>();
  private sqliteCacheBytes = 0;
  private readonly discoveryCache = new Map<
    ChatProviderSource,
    { fetchedAtMs: number; files: DiscoveredFile[]; partial: boolean; capped: boolean }
  >();
  private readonly discoveryInFlight = new Map<ChatProviderSource, Promise<DiscoveryResult>>();
  private paseoIndexCache: { fetchedAtMs: number; index: PaseoDirectoryIndex } | null = null;
  private paseoIndexInFlight: Promise<PaseoDirectoryIndex> | null = null;
  private idlePurgeTimer: ReturnType<typeof setTimeout> | null = null;
  private disposed = false;

  private scheduleIdlePurge(): void {
    if (this.disposed) return;
    if (this.idlePurgeTimer) {
      clearTimeout(this.idlePurgeTimer);
    }
    this.idlePurgeTimer = setTimeout(() => {
      this.idlePurgeTimer = null;
      this.fileCache.clear();
      this.cacheBytes = 0;
      this.liveTimelineCache.clear();
      this.liveCacheBytes = 0;
      this.sqliteScopeCache.clear();
      this.sqliteCacheBytes = 0;
      this.discoveryCache.clear();
      this.paseoIndexCache = null;
    }, 3 * 60 * 1000);
    (this.idlePurgeTimer as unknown as { unref?: () => void }).unref?.();
  }

  dispose(): void {
    this.disposed = true;
    if (this.idlePurgeTimer) {
      clearTimeout(this.idlePurgeTimer);
      this.idlePurgeTimer = null;
    }
    this.fileCache.clear();
    this.cacheBytes = 0;
    this.inFlightLoads.clear();
    this.liveTimelineCache.clear();
    this.liveCacheBytes = 0;
    this.sqliteScopeCache.clear();
    this.sqliteCacheBytes = 0;
    this.discoveryCache.clear();
    this.discoveryInFlight.clear();
    this.paseoIndexCache = null;
    this.paseoIndexInFlight = null;
  }

  private evictCacheIfNeeded(): void {
    if (this.fileCache.size <= MAX_CACHE_ENTRIES && this.cacheBytes <= MAX_CACHE_BYTES) {
      return;
    }
    const entries = [...this.fileCache.values()].sort((a, b) => a.lastAccessed - b.lastAccessed);
    for (const entry of entries) {
      if (this.fileCache.size <= MAX_CACHE_ENTRIES * 0.8 && this.cacheBytes <= MAX_CACHE_BYTES * 0.8) {
        break;
      }
      this.fileCache.delete(entry.filePath);
      this.cacheBytes = Math.max(0, this.cacheBytes - entry.approxBytes);
    }
  }

  private evictLiveCacheIfNeeded(): void {
    if (
      this.liveTimelineCache.size <= MAX_LIVE_CACHE_ENTRIES &&
      this.liveCacheBytes <= MAX_LIVE_CACHE_BYTES
    ) {
      return;
    }
    const entries = [...this.liveTimelineCache.entries()].sort(
      (a, b) => a[1].lastAccessed - b[1].lastAccessed,
    );
    for (const [agentId, entry] of entries) {
      if (
        this.liveTimelineCache.size <= MAX_LIVE_CACHE_ENTRIES * 0.8 &&
        this.liveCacheBytes <= MAX_LIVE_CACHE_BYTES * 0.8
      ) {
        break;
      }
      this.liveTimelineCache.delete(agentId);
      this.liveCacheBytes = Math.max(0, this.liveCacheBytes - entry.approxBytes);
    }
  }

  private async loadTranscript(file: DiscoveredFile): Promise<CachedTranscript | null> {
    if (this.disposed) return null;
    if (file.filePath.endsWith(".json") && file.size > MAX_FILE_READ_BYTES) {
      return null;
    }
    const cached = this.fileCache.get(file.filePath);
    if (cached && cached.mtimeMs === file.mtimeMs && cached.size === file.size) {
      cached.lastAccessed = Date.now();
      return cached;
    }

    const loadKey = `${file.filePath}:${file.mtimeMs}:${file.size}`;
    const inFlight = this.inFlightLoads.get(loadKey);
    if (inFlight) {
      return inFlight;
    }

    const task = (async (): Promise<CachedTranscript | null> => {
      let raw: BoundedFileText;
      try {
        raw = await readBoundedTranscript(file.filePath, file.size);
      } catch {
        return null;
      }
      if (this.disposed) return null;
      if (raw.body.length > 128 * 1024) {
        await yieldEventLoop();
        if (this.disposed) return null;
      }

      let parsed: CachedTranscript;
      switch (file.provider) {
        case "claude":
          parsed = parseClaudeTranscript(raw, file);
          break;
        case "codex":
          parsed = parseCodexTranscript(raw, file);
          break;
        case "antigravity":
          parsed = parseAntigravityTranscript(raw, file);
          break;
        case "paseo":
          parsed = parsePaseoFileTranscript(raw, file);
          break;
      }

      if (this.disposed) return null;
      const prev = this.fileCache.get(file.filePath);
      if (prev) {
        this.cacheBytes = Math.max(0, this.cacheBytes - prev.approxBytes);
      }
      this.fileCache.set(file.filePath, parsed);
      this.cacheBytes += parsed.approxBytes;
      this.evictCacheIfNeeded();
      return parsed;
    })().finally(() => {
      this.inFlightLoads.delete(loadKey);
    });

    this.inFlightLoads.set(loadKey, task);
    return task;
  }

  private async getPaseoIndex(paseo: PaseoApi): Promise<PaseoDirectoryIndex> {
    if (this.disposed) {
      return { byAgentId: new Map(), bySessionId: new Map(), recentAgents: [] };
    }
    const now = Date.now();
    if (this.paseoIndexCache && now - this.paseoIndexCache.fetchedAtMs < DISCOVERY_TTL_MS) {
      return this.paseoIndexCache.index;
    }
    if (this.paseoIndexInFlight) {
      return this.paseoIndexInFlight;
    }
    const task = this.buildPaseoIndex(paseo)
      .then((index) => {
        if (!this.disposed) {
          this.paseoIndexCache = { fetchedAtMs: Date.now(), index };
        }
        return index;
      })
      .finally(() => {
        this.paseoIndexInFlight = null;
      });
    this.paseoIndexInFlight = task;
    return task;
  }

  private async getDiscoveredFiles(provider: ChatProviderSource): Promise<DiscoveryResult> {
    if (this.disposed) return { files: [], truncated: true };
    const now = Date.now();
    const cached = this.discoveryCache.get(provider);
    if (cached) {
      const ttl = cached.partial ? PARTIAL_DISCOVERY_TTL_MS : DISCOVERY_TTL_MS;
      if (now - cached.fetchedAtMs < ttl) {
        return { files: cached.files, truncated: cached.partial || cached.capped };
      }
    }
    const inFlight = this.discoveryInFlight.get(provider);
    if (inFlight) {
      return inFlight;
    }
    // Give shared discovery its own bounded deadline budget so concurrent callers
    // never inherit a nearly-expired deadline from an earlier search request.
    const sharedDeadlineMs = now + DISCOVERY_DEADLINE_MS;
    const loader: () => Promise<DiscoveryOutcome> =
      provider === "paseo"
        ? () => this.discoverPaseoFiles(sharedDeadlineMs)
        : provider === "claude"
          ? () => this.discoverClaudeFiles(sharedDeadlineMs)
          : provider === "codex"
            ? () => this.discoverCodexFiles(sharedDeadlineMs)
            : () => this.discoverAntigravityFiles(sharedDeadlineMs);

    const task = loader()
      .then(({ files, partial, capped }): DiscoveryResult => {
        if (!this.disposed && (!partial || files.length > 0)) {
          this.discoveryCache.set(provider, {
            fetchedAtMs: Date.now(),
            files,
            partial,
            capped,
          });
        }
        return { files, truncated: partial || capped };
      })
      .finally(() => {
        this.discoveryInFlight.delete(provider);
      });
    this.discoveryInFlight.set(provider, task);
    return task;
  }

  private async buildPaseoIndex(paseo: PaseoApi): Promise<PaseoDirectoryIndex> {
    const byAgentId = new Map<string, PaseoAgentLookup>();
    const bySessionId = new Map<string, PaseoAgentLookup>();
    const recentAgents: PaseoAgentLookup[] = [];

    const [agentsRes, workspacesRes] = await Promise.all([
      paseo.agents
        .list({
          includeBackground: false,
          filter: { includeArchived: true, includeBackground: false },
          sort: [{ key: "updated_at", direction: "desc" }],
          page: { limit: 200 },
        })
        .catch(() => null),
      paseo.workspaces
        .list({
          includeBackground: false,
          page: { limit: 200 },
        })
        .catch(() => null),
    ]);

    if (this.disposed) {
      return { byAgentId, bySessionId, recentAgents };
    }

    const workspaceNameById = new Map<string, string>();
    if (workspacesRes) {
      for (const ws of workspacesRes.entries) {
        workspaceNameById.set(
          ws.id,
          ws.title || ws.name || basenameSafe(ws.workspaceDirectory),
        );
      }
    }

    if (agentsRes) {
      for (const entry of agentsRes.entries) {
        const agent = entry.agent;
        if (agent.background || agent.internal) continue;
        const workspaceId = agent.workspaceId ?? "";
        const workspaceName =
          workspaceNameById.get(workspaceId) || basenameSafe(agent.cwd) || "Paseo";
        const primarySessionIds = new Set<string>([agent.id]);
        if (agent.persistence?.sessionId) {
          primarySessionIds.add(agent.persistence.sessionId);
        }
        if (agent.persistence?.nativeHandle) {
          primarySessionIds.add(agent.persistence.nativeHandle);
        }
        if (agent.runtimeInfo?.sessionId) {
          primarySessionIds.add(agent.runtimeInfo.sessionId);
        }
        const extraIds = new Set<string>();
        const rawAgent = agent as unknown as Record<string, unknown>;
        collectSecondarySessionIds(rawAgent, extraIds, 0);
        collectSecondarySessionIds(agent.persistence, extraIds, 0);
        collectSecondarySessionIds(agent.persistence?.metadata, extraIds, 0);
        collectSecondarySessionIds(agent.runtimeInfo, extraIds, 0);
        collectSecondarySessionIds(agent.runtimeInfo?.extra, extraIds, 0);
        collectSecondarySessionIds(rawAgent.metadata, extraIds, 0);
        let hasSecondarySessions = false;
        for (const sid of extraIds) {
          if (!primarySessionIds.has(sid)) {
            hasSecondarySessions = true;
            break;
          }
        }
        const lookup: PaseoAgentLookup = {
          agentId: agent.id,
          workspaceId,
          workspaceName,
          title: agent.title || workspaceName || agent.id.slice(0, 8),
          provider: agent.provider,
          status: typeof agent.status === "string" ? agent.status : "idle",
          archivedAt:
            typeof agent.archivedAt === "string" && agent.archivedAt.length > 0
              ? agent.archivedAt
              : null,
          cwd: agent.cwd,
          updatedAt: agent.updatedAt,
          primarySessionIds,
          hasSecondarySessions,
        };
        byAgentId.set(agent.id, lookup);
        for (const sid of primarySessionIds) {
          bySessionId.set(sid, lookup);
        }
        for (const sid of extraIds) {
          if (!bySessionId.has(sid)) {
            bySessionId.set(sid, lookup);
          }
        }
        recentAgents.push(lookup);
      }
    }

    return { byAgentId, bySessionId, recentAgents };
  }

  private async discoverClaudeFiles(deadlineMs?: number): Promise<DiscoveryOutcome> {
    const root = path.join(os.homedir(), ".claude", "projects");
    const { files, partial, capped } = await walkFiles(root, {
      maxDepth: 4,
      topK: MAX_FILES_PER_PROVIDER,
      deadlineMs,
      isDisposed: () => this.disposed,
      accept: (name) => name.endsWith(".jsonl"),
    });
    return {
      partial,
      capped,
      files: files.map((f) => {
        const stem = path.basename(f.filePath, ".jsonl");
        const parentDir = path.dirname(f.filePath);
        const parentName = path.basename(parentDir);
        const isSubagent = parentName.toLowerCase() === "subagents";
        const grandParentName = isSubagent ? path.basename(path.dirname(parentDir)) : "";
        const relTop = path.relative(root, f.filePath).split(path.sep)[0] || parentName;
        return {
          ...f,
          provider: "claude" as const,
          hintSessionId: isSubagent && grandParentName ? `${grandParentName}:${stem}` : stem,
          hintWorkspace: decodeClaudeProjectDirName(relTop),
        };
      }),
    };
  }

  private async discoverCodexFiles(deadlineMs?: number): Promise<DiscoveryOutcome> {
    const codexHome = process.env.CODEX_HOME?.trim() || path.join(os.homedir(), ".codex");
    const activeRoot = path.join(codexHome, "sessions");
    const archivedRoot = path.join(codexHome, "archived_sessions");

    const active = await walkFiles(activeRoot, {
      maxDepth: 5,
      topK: MAX_FILES_PER_PROVIDER,
      deadlineMs,
      isDisposed: () => this.disposed,
      dateSharded: true,
      accept: (name) => name.endsWith(".jsonl"),
    });

    let archivedFiles: Array<{ filePath: string; mtimeMs: number; size: number }> = [];
    let archivedPartial = false;
    let archivedCapped = false;
    if (!this.disposed && (deadlineMs === undefined || Date.now() < deadlineMs)) {
      const archived = await walkFiles(archivedRoot, {
        maxDepth: 5,
        topK: MAX_FILES_PER_PROVIDER,
        deadlineMs,
        isDisposed: () => this.disposed,
        accept: (name) => name.endsWith(".jsonl"),
      });
      archivedFiles = archived.files;
      archivedPartial = archived.partial;
      archivedCapped = archived.capped;
    } else if (!this.disposed) {
      archivedPartial = true;
    }

    const seen = new Set<string>();
    const merged: DiscoveredFile[] = [];
    for (const f of [...active.files, ...archivedFiles]) {
      if (seen.has(f.filePath)) continue;
      seen.add(f.filePath);
      merged.push({
        ...f,
        provider: "codex" as const,
        hintSessionId: path.basename(f.filePath, ".jsonl"),
      });
    }
    merged.sort((a, b) => b.mtimeMs - a.mtimeMs);
    const truncatedByCap = merged.length > MAX_FILES_PER_PROVIDER;
    return {
      partial: active.partial || archivedPartial,
      capped: active.capped || archivedCapped || truncatedByCap,
      files: merged.slice(0, MAX_FILES_PER_PROVIDER),
    };
  }

  private async discoverAntigravityFiles(deadlineMs?: number): Promise<DiscoveryOutcome> {
    const rawAgyHome = process.env.ANTIGRAVITY_HOME?.trim();
    const agyHome = rawAgyHome
      ? resolveHomeExpandedPath(rawAgyHome)
      : path.join(os.homedir(), ".gemini", "antigravity-cli");
    const brainRoot = path.join(agyHome, "brain");
    let dirs;
    try {
      dirs = await fs.readdir(brainRoot, { withFileTypes: true });
    } catch {
      return { files: [], partial: false, capped: false };
    }
    if (this.disposed) return { files: [], partial: true, capped: false };

    let partial = false;
    let capped = false;
    const isStopped = () => {
      if (this.disposed || (deadlineMs !== undefined && Date.now() >= deadlineMs)) {
        partial = true;
        return true;
      }
      return false;
    };

    const allDirSet = new Set<string>();
    const allDirNames: string[] = [];
    for (const d of dirs) {
      if (!d.isDirectory()) continue;
      allDirSet.add(d.name);
      allDirNames.push(d.name);
    }

    // Prioritize known active/recent Antigravity session IDs (from Paseo index & prior cache) first.
    const priorityOrder: string[] = [];
    const prioritySet = new Set<string>();
    const addPriority = (id: string | undefined) => {
      if (!id || prioritySet.has(id) || !allDirSet.has(id)) return;
      prioritySet.add(id);
      priorityOrder.push(id);
    };
    const recentAgents = this.paseoIndexCache?.index.recentAgents;
    if (recentAgents) {
      for (const agent of recentAgents) {
        if (!isMatchingTranscriptProvider("antigravity", agent.provider)) continue;
        for (const sid of agent.primarySessionIds) {
          addPriority(sid);
        }
      }
    }
    const prevCached = this.discoveryCache.get("antigravity");
    if (prevCached) {
      for (const f of prevCached.files) {
        addPriority(f.hintSessionId);
      }
    }

    let otherDirs = allDirNames.filter((name) => !prioritySet.has(name));
    if (priorityOrder.length + otherDirs.length > MAX_WALK_DIRS) {
      capped = true;
      const remainingBudget = Math.max(0, MAX_WALK_DIRS - priorityOrder.length);
      otherDirs = otherDirs.slice(0, remainingBudget);
    }

    const resolveTranscript = async (dirName: string): Promise<DiscoveredFile | null> => {
      if (isStopped()) return null;
      const logsDir = path.join(brainRoot, dirName, ".system_generated", "logs");
      const compactPath = path.join(logsDir, "transcript.jsonl");
      const fullPath = path.join(logsDir, "transcript_full.jsonl");

      try {
        const s = await fs.stat(compactPath);
        if (s.size > 0) {
          return {
            filePath: compactPath,
            mtimeMs: s.mtimeMs,
            size: s.size,
            provider: "antigravity" as const,
            hintSessionId: dirName,
          };
        }
      } catch {
        // Fallback to transcript_full.jsonl when compact transcript is missing
      }

      if (isStopped()) return null;

      try {
        const s = await fs.stat(fullPath);
        if (s.size > 0) {
          return {
            filePath: fullPath,
            mtimeMs: s.mtimeMs,
            size: s.size,
            provider: "antigravity" as const,
            hintSessionId: dirName,
          };
        }
      } catch {
        // Ignore directories without transcript logs.
      }
      return null;
    };

    const found: DiscoveredFile[] = [];
    const resolveInBatches = async (names: readonly string[]) => {
      for (let i = 0; i < names.length; i += WALK_STAT_BATCH_SIZE) {
        if (isStopped()) break;
        const batch = names.slice(i, i + WALK_STAT_BATCH_SIZE);
        const resolved = await mapWithConcurrency(batch, STAT_CONCURRENCY, resolveTranscript);
        for (const item of resolved) {
          if (item) found.push(item);
        }
      }
    };

    // Phase 1: resolve prioritized active/recent conversation directories immediately.
    if (priorityOrder.length > 0) {
      await resolveInBatches(priorityOrder);
    }

    // Phase 2: when many remaining brain dirs exist, stat top-level dirs first and scan newest-first
    // instead of blindly running 2x deep transcript stats in unsorted UUID order.
    if (!isStopped() && otherDirs.length > 0) {
      let orderedOther = otherDirs;
      if (otherDirs.length > MAX_FILES_PER_PROVIDER) {
        const statedDirs: Array<{ name: string; mtimeMs: number }> = [];
        for (let i = 0; i < otherDirs.length; i += WALK_STAT_BATCH_SIZE) {
          if (isStopped()) break;
          const batch = otherDirs.slice(i, i + WALK_STAT_BATCH_SIZE);
          const batchStats = await mapWithConcurrency(batch, STAT_CONCURRENCY, async (name) => {
            if (isStopped()) return null;
            try {
              const st = await fs.stat(path.join(brainRoot, name));
              return { name, mtimeMs: st.mtimeMs };
            } catch {
              return null;
            }
          });
          for (const st of batchStats) {
            if (st) statedDirs.push(st);
          }
        }
        statedDirs.sort((a, b) => b.mtimeMs - a.mtimeMs);
        orderedOther = statedDirs.map((d) => d.name);
      }

      if (!isStopped() && orderedOther.length > 0) {
        await resolveInBatches(orderedOther);
      }
    }

    found.sort((a, b) => b.mtimeMs - a.mtimeMs);
    if (found.length > MAX_FILES_PER_PROVIDER) {
      capped = true;
    }
    return { files: found.slice(0, MAX_FILES_PER_PROVIDER), partial, capped };
  }

  private evictSqliteCacheIfNeeded(): void {
    if (
      this.sqliteScopeCache.size <= MAX_SQLITE_CACHE_ENTRIES &&
      this.sqliteCacheBytes <= MAX_SQLITE_CACHE_BYTES
    ) {
      return;
    }
    const entries = [...this.sqliteScopeCache.entries()].sort(
      (a, b) => a[1].lastAccessed - b[1].lastAccessed,
    );
    for (const [key, entry] of entries) {
      if (
        this.sqliteScopeCache.size <= MAX_SQLITE_CACHE_ENTRIES * 0.8 &&
        this.sqliteCacheBytes <= MAX_SQLITE_CACHE_BYTES * 0.8
      ) {
        break;
      }
      this.sqliteScopeCache.delete(key);
      this.sqliteCacheBytes = Math.max(0, this.sqliteCacheBytes - entry.approxBytes);
    }
  }

  private putSqliteScopeCache(key: string, entry: SqliteScopeCacheEntry): void {
    const prev = this.sqliteScopeCache.get(key);
    if (prev) {
      this.sqliteCacheBytes = Math.max(0, this.sqliteCacheBytes - prev.approxBytes);
    }
    this.sqliteScopeCache.set(key, entry);
    this.sqliteCacheBytes += entry.approxBytes;
    this.evictSqliteCacheIfNeeded();
  }

  private getPaseoSqlitePaths(): string[] {
    const paths = new Set<string>();
    const envHome = process.env.PASEO_HOME?.trim();
    if (envHome) {
      paths.add(path.join(envHome, "paseo.db"));
    }
    paths.add(path.join(os.homedir(), ".paseo", "paseo.db"));
    return [...paths];
  }

  private parseSqliteTimelineRows(
    rows: readonly Record<string, unknown>[],
    chunksBySeqStart: ReadonlyMap<number, string>,
    fallbackIso: string,
  ): { messages: IndexedMessage[]; firstUserText: string | null } {
    const window = new BoundedMessageWindow(MAX_MESSAGES_PER_FILE);
    for (let i = 0; i < rows.length; i += 1) {
      const rec = rows[i];
      const seqStart = Number(rec.seq_start);
      const itemType = typeof rec.item_type === "string" ? rec.item_type : "";
      const rowJson = typeof rec.row === "string" ? rec.row : "";
      if (!rowJson) continue;
      let parsed: Record<string, unknown> | null = null;
      try {
        parsed = asRecord(JSON.parse(rowJson));
      } catch {
        continue;
      }
      if (!parsed) continue;
      const ts = asString(parsed.timestamp) ?? asString(parsed.createdAt) ?? fallbackIso;
      const item = asRecord(parsed.item) ?? parsed;
      const effectiveType = typeof item.type === "string" ? item.type : itemType;
      if (effectiveType === "user_message") {
        const text = extractTextFromContent(item.text ?? item.content);
        if (text) {
          window.append("user", text, ts);
        }
      } else if (effectiveType === "assistant_message") {
        const streamedText = Number.isFinite(seqStart) ? chunksBySeqStart.get(seqStart) : undefined;
        const text =
          streamedText && streamedText.length > 0
            ? streamedText
            : extractTextFromContent(item.text ?? item.content);
        if (text) {
          window.append("assistant", text, ts);
        }
      }
    }
    return { messages: window.toArray(), firstUserText: window.firstUserText };
  }

  private async readPaseoSqliteViaCli(
    dbPath: string,
    paseoIndex: PaseoDirectoryIndex,
    deadlineMs: number,
  ): Promise<{
    sessions: Array<{
      agentId: string;
      messages: IndexedMessage[];
      firstUserText: string | null;
      dbPath: string;
    }>;
    truncated: boolean;
  }> {
    const runSqlJson = async (sql: string): Promise<Array<Record<string, unknown>>> => {
      const remaining = Math.max(250, Math.min(SQLITE_CLI_TIMEOUT_MS, deadlineMs - Date.now()));
      const { stdout } = await execFileAsync("sqlite3", ["-readonly", "-json", dbPath, sql], {
        timeout: remaining,
        maxBuffer: SQLITE_CLI_MAX_BUFFER,
      });
      const trimmed = stdout.trim();
      if (!trimmed) return [];
      const parsed: unknown = JSON.parse(trimmed);
      return Array.isArray(parsed) ? (parsed as Array<Record<string, unknown>>) : [];
    };

    const sessions: Array<{
      agentId: string;
      messages: IndexedMessage[];
      firstUserText: string | null;
      dbPath: string;
    }> = [];
    let truncated = false;

    try {
      const rawScopes = await runSqlJson(
        "SELECT id, agent_id, active_count, active_max_seq_end " +
          "FROM timeline_scopes " +
          "WHERE subagent_id IS NULL AND active_count > 0 " +
          `ORDER BY id DESC LIMIT ${SQLITE_CLI_MAX_SCOPES + 1};`,
      );
      if (this.disposed || rawScopes.length === 0) {
        return { sessions, truncated: this.disposed };
      }
      if (rawScopes.length > SQLITE_CLI_MAX_SCOPES) {
        truncated = true;
      }

      const recentRank = new Map<string, number>();
      for (let i = 0; i < paseoIndex.recentAgents.length; i += 1) {
        recentRank.set(paseoIndex.recentAgents[i].agentId, i);
      }

      const scopes = rawScopes
        .slice(0, SQLITE_CLI_MAX_SCOPES)
        .map((r) => ({
          id: Number(r.id),
          agentId: typeof r.agent_id === "string" ? r.agent_id : "",
          activeCount: Number(r.active_count) || 0,
          maxSeqEnd: Number(r.active_max_seq_end) || 0,
        }))
        .filter((s) => Number.isInteger(s.id) && s.id > 0 && s.agentId.length > 0)
        .sort((a, b) => {
          const ra = recentRank.get(a.agentId) ?? Number.MAX_SAFE_INTEGER;
          const rb = recentRank.get(b.agentId) ?? Number.MAX_SAFE_INTEGER;
          if (ra !== rb) return ra - rb;
          return b.id - a.id;
        });

      const uncachedScopes: typeof scopes = [];
      const now = Date.now();
      for (const scope of scopes) {
        const cacheKey = `${dbPath}:${scope.agentId}`;
        const cached = this.sqliteScopeCache.get(cacheKey);
        if (
          cached &&
          cached.maxSeqEnd === scope.maxSeqEnd &&
          cached.activeCount === scope.activeCount
        ) {
          cached.lastAccessed = now;
          if (cached.messages.length > 0) {
            sessions.push({
              agentId: scope.agentId,
              messages: cached.messages,
              firstUserText: cached.firstUserText,
              dbPath,
            });
          }
        } else {
          uncachedScopes.push(scope);
        }
      }

      if (uncachedScopes.length === 0 || Date.now() >= deadlineMs || this.disposed) {
        if (uncachedScopes.length > 0) truncated = true;
        return { sessions, truncated };
      }

      // Query uncached scopes in small batches so global SQLite CLI row/text limits never starve
      // later scopes, and never cache a scope that sits at or past a truncated query boundary.
      const SQLITE_CLI_SCOPE_BATCH = 10;
      const SQLITE_CLI_ROW_LIMIT = 2000;
      const SQLITE_CLI_TEXT_LIMIT = 16000;
      const fallbackIso = new Date().toISOString();
      const emptyMap = new Map<number, string>();

      for (let offset = 0; offset < uncachedScopes.length; offset += SQLITE_CLI_SCOPE_BATCH) {
        if (Date.now() >= deadlineMs || this.disposed) {
          truncated = true;
          break;
        }
        const batch = uncachedScopes.slice(offset, offset + SQLITE_CLI_SCOPE_BATCH);
        // Strictly validated positive integers in IN (...) clause — zero SQL injection risk.
        const idList = batch.map((s) => Math.trunc(s.id)).join(",");
        const [rowRecords, textRecords] = await Promise.all([
          runSqlJson(
            "SELECT scope_id, seq_start, item_type, row " +
              "FROM timeline_rows " +
              `WHERE scope_id IN (${idList}) ` +
              "AND retired_by IS NULL " +
              "AND item_type IN ('user_message', 'assistant_message') " +
              `ORDER BY scope_id ASC, seq_start DESC LIMIT ${SQLITE_CLI_ROW_LIMIT};`,
          ),
          runSqlJson(
            "SELECT scope_id, seq_start, text_json " +
              "FROM timeline_text " +
              `WHERE scope_id IN (${idList}) ` +
              `ORDER BY scope_id ASC, seq_start ASC, seq ASC LIMIT ${SQLITE_CLI_TEXT_LIMIT};`,
          ).catch(() => [] as Array<Record<string, unknown>>),
        ]);

        if (this.disposed) return { sessions, truncated: true };
        const rowsTruncated = rowRecords.length >= SQLITE_CLI_ROW_LIMIT;
        const textTruncated = textRecords.length >= SQLITE_CLI_TEXT_LIMIT;
        if (rowsTruncated || textTruncated) {
          truncated = true;
        }

        const rowsByScope = new Map<number, Array<Record<string, unknown>>>();
        let maxRowScopeId = -1;
        for (const r of rowRecords) {
          const sid = Number(r.scope_id);
          if (Number.isFinite(sid) && sid > maxRowScopeId) maxRowScopeId = sid;
          let list = rowsByScope.get(sid);
          if (!list) {
            list = [];
            rowsByScope.set(sid, list);
          }
          if (list.length < SQLITE_MAX_ROWS_PER_SCOPE) {
            list.push(r);
          }
        }

        const chunksByScope = new Map<number, Map<number, string>>();
        let maxTextScopeId = -1;
        for (const t of textRecords) {
          const sid = Number(t.scope_id);
          const seqStart = Number(t.seq_start);
          const rawJson = typeof t.text_json === "string" ? t.text_json : "";
          if (!Number.isFinite(sid) || !Number.isFinite(seqStart) || !rawJson) continue;
          if (sid > maxTextScopeId) maxTextScopeId = sid;
          let bySeq = chunksByScope.get(sid);
          if (!bySeq) {
            bySeq = new Map<number, string>();
            chunksByScope.set(sid, bySeq);
          }
          const prev = bySeq.get(seqStart) ?? "";
          if (prev.length > MAX_MESSAGE_TEXT_CHARS + 512) continue;
          try {
            const piece: unknown = JSON.parse(rawJson);
            if (typeof piece === "string" && piece.length > 0) {
              bySeq.set(seqStart, prev + piece);
            }
          } catch {
            // Skip malformed chunk JSON
          }
        }

        const safeRowCutoff = rowsTruncated ? maxRowScopeId : Number.POSITIVE_INFINITY;
        const safeTextCutoff = textTruncated ? maxTextScopeId : Number.POSITIVE_INFINITY;
        const safeCacheCutoff = Math.min(safeRowCutoff, safeTextCutoff);

        for (const scope of batch) {
          const descRows = rowsByScope.get(scope.id) ?? [];
          const ascRows = descRows.slice().reverse();
          const parsed = this.parseSqliteTimelineRows(
            ascRows,
            chunksByScope.get(scope.id) ?? emptyMap,
            fallbackIso,
          );
          // Only cache scopes strictly before any truncation boundary so starved/partial scopes
          // are never poisoned in cache as empty.
          if (scope.id < safeCacheCutoff) {
            const approxBytes = estimateMessagesBytes(parsed.messages);
            this.putSqliteScopeCache(`${dbPath}:${scope.agentId}`, {
              maxSeqEnd: scope.maxSeqEnd,
              activeCount: scope.activeCount,
              messages: parsed.messages,
              firstUserText: parsed.firstUserText,
              approxBytes,
              lastAccessed: Date.now(),
            });
          }
          if (parsed.messages.length > 0) {
            sessions.push({
              agentId: scope.agentId,
              messages: parsed.messages,
              firstUserText: parsed.firstUserText,
              dbPath,
            });
          }
        }
      }
    } catch {
      // sqlite3 CLI missing, DB locked, or incompatible schema — caller falls back cleanly.
    }

    return { sessions, truncated };
  }

  private async loadPaseoSqliteSessions(
    paseoIndex: PaseoDirectoryIndex,
    deadlineMs: number,
  ): Promise<{
    sessions: Array<{
      agentId: string;
      messages: IndexedMessage[];
      firstUserText: string | null;
      dbPath: string;
    }>;
    truncated: boolean;
  }> {
    const dbPaths = this.getPaseoSqlitePaths();
    const sessions: Array<{
      agentId: string;
      messages: IndexedMessage[];
      firstUserText: string | null;
      dbPath: string;
    }> = [];
    let truncated = false;

    const sqliteMod = await loadNodeSqliteModule();
    if (this.disposed) return { sessions, truncated: true };

    const recentRank = new Map<string, number>();
    for (let i = 0; i < paseoIndex.recentAgents.length; i += 1) {
      recentRank.set(paseoIndex.recentAgents[i].agentId, i);
    }

    for (const dbPath of dbPaths) {
      if (this.disposed || Date.now() >= deadlineMs) {
        truncated = true;
        break;
      }
      const stat = await fs.stat(dbPath).catch(() => null);
      if (!stat?.isFile() || stat.size <= 0) continue;

      if (!sqliteMod) {
        const cliRes = await this.readPaseoSqliteViaCli(dbPath, paseoIndex, deadlineMs);
        sessions.push(...cliRes.sessions);
        if (cliRes.truncated) truncated = true;
        continue;
      }

      let db: SqliteDatabaseLike | null = null;
      try {
        db = new sqliteMod.DatabaseSync(dbPath, { readOnly: true, timeout: 1000 });
        const tables = db
          .prepare(
            "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('timeline_scopes', 'timeline_rows', 'timeline_text')",
          )
          .all();
        const tableNames = new Set(
          tables.map((t) => (typeof t.name === "string" ? t.name : "")),
        );
        if (!tableNames.has("timeline_scopes") || !tableNames.has("timeline_rows")) {
          continue;
        }
        const hasTimelineText = tableNames.has("timeline_text");

        const rawScopes = db
          .prepare(
            "SELECT id, agent_id, active_count, active_max_seq_end " +
              "FROM timeline_scopes " +
              "WHERE subagent_id IS NULL AND active_count > 0 " +
              "ORDER BY id DESC LIMIT ?",
          )
          .all(SQLITE_MAX_SCOPES + 1);

        if (rawScopes.length > SQLITE_MAX_SCOPES) {
          truncated = true;
        }

        const scopes = rawScopes
          .slice(0, SQLITE_MAX_SCOPES)
          .map((r) => ({
            id: Number(r.id),
            agentId: typeof r.agent_id === "string" ? r.agent_id : "",
            activeCount: Number(r.active_count) || 0,
            maxSeqEnd: Number(r.active_max_seq_end) || 0,
          }))
          .filter((s) => Number.isInteger(s.id) && s.id > 0 && s.agentId.length > 0)
          .sort((a, b) => {
            const ra = recentRank.get(a.agentId) ?? Number.MAX_SAFE_INTEGER;
            const rb = recentRank.get(b.agentId) ?? Number.MAX_SAFE_INTEGER;
            if (ra !== rb) return ra - rb;
            return b.id - a.id;
          });

        const stmtRows = db.prepare(
          "SELECT seq_start, item_type, row " +
            "FROM timeline_rows " +
            "WHERE scope_id = ? " +
            "AND retired_by IS NULL " +
            "AND item_type IN ('user_message', 'assistant_message') " +
            "ORDER BY seq_start DESC LIMIT ?",
        );
        const stmtText = hasTimelineText
          ? db.prepare(
              "SELECT seq_start, text_json " +
                "FROM timeline_text " +
                "WHERE scope_id = ? AND seq_start >= ? AND seq_start <= ? " +
                "ORDER BY seq_start ASC, seq ASC LIMIT ?",
            )
          : null;

        const fallbackIso = new Date(stat.mtimeMs).toISOString();
        const emptyChunks = new Map<number, string>();

        for (let i = 0; i < scopes.length; i += 1) {
          if (this.disposed || Date.now() >= deadlineMs) {
            truncated = true;
            break;
          }
          const scope = scopes[i];
          const cacheKey = `${dbPath}:${scope.agentId}`;
          const cached = this.sqliteScopeCache.get(cacheKey);
          if (
            cached &&
            cached.maxSeqEnd === scope.maxSeqEnd &&
            cached.activeCount === scope.activeCount
          ) {
            cached.lastAccessed = Date.now();
            if (cached.messages.length > 0) {
              sessions.push({
                agentId: scope.agentId,
                messages: cached.messages,
                firstUserText: cached.firstUserText,
                dbPath,
              });
            }
            continue;
          }

          const descRows = stmtRows.all(scope.id, SQLITE_MAX_ROWS_PER_SCOPE);
          if (descRows.length >= SQLITE_MAX_ROWS_PER_SCOPE) {
            truncated = true;
          }
          const ascRows = descRows.reverse();

          let chunksBySeqStart: Map<number, string> = emptyChunks;
          if (stmtText && ascRows.length > 0) {
            let minAssistantSeq = Number.POSITIVE_INFINITY;
            let maxAssistantSeq = Number.NEGATIVE_INFINITY;
            for (let r = 0; r < ascRows.length; r += 1) {
              if (ascRows[r].item_type === "assistant_message") {
                const seq = Number(ascRows[r].seq_start);
                if (Number.isFinite(seq)) {
                  if (seq < minAssistantSeq) minAssistantSeq = seq;
                  if (seq > maxAssistantSeq) maxAssistantSeq = seq;
                }
              }
            }
            if (minAssistantSeq <= maxAssistantSeq) {
              const textRows = stmtText.all(
                scope.id,
                minAssistantSeq,
                maxAssistantSeq,
                SQLITE_MAX_TEXT_CHUNKS_PER_SCOPE,
              );
              if (textRows.length > 0) {
                chunksBySeqStart = new Map<number, string>();
                for (let t = 0; t < textRows.length; t += 1) {
                  const tr = textRows[t];
                  const seqStart = Number(tr.seq_start);
                  const rawJson = typeof tr.text_json === "string" ? tr.text_json : "";
                  if (!Number.isFinite(seqStart) || !rawJson) continue;
                  const prev = chunksBySeqStart.get(seqStart) ?? "";
                  if (prev.length > MAX_MESSAGE_TEXT_CHARS + 512) continue;
                  try {
                    const piece: unknown = JSON.parse(rawJson);
                    if (typeof piece === "string" && piece.length > 0) {
                      chunksBySeqStart.set(seqStart, prev + piece);
                    }
                  } catch {
                    // Ignore malformed chunk JSON
                  }
                }
              }
            }
          }

          const parsed = this.parseSqliteTimelineRows(ascRows, chunksBySeqStart, fallbackIso);
          const approxBytes = estimateMessagesBytes(parsed.messages);
          this.putSqliteScopeCache(cacheKey, {
            maxSeqEnd: scope.maxSeqEnd,
            activeCount: scope.activeCount,
            messages: parsed.messages,
            firstUserText: parsed.firstUserText,
            approxBytes,
            lastAccessed: Date.now(),
          });
          if (parsed.messages.length > 0) {
            sessions.push({
              agentId: scope.agentId,
              messages: parsed.messages,
              firstUserText: parsed.firstUserText,
              dbPath,
            });
          }
        }
      } catch {
        // If node:sqlite fails to open this DB, try safe sqlite3 CLI read-only fallback.
        if (!this.disposed && Date.now() < deadlineMs) {
          const cliRes = await this.readPaseoSqliteViaCli(dbPath, paseoIndex, deadlineMs);
          sessions.push(...cliRes.sessions);
          if (cliRes.truncated) truncated = true;
        }
      } finally {
        if (db) {
          try {
            db.close();
          } catch {
            // Ignore close error
          }
        }
      }
    }

    return { sessions, truncated };
  }

  private async discoverPaseoFiles(deadlineMs?: number): Promise<DiscoveryOutcome> {
    const home = os.homedir();
    const roots = new Set<string>([
      path.join(home, ".paseo", "agents"),
      path.join(home, ".pi", "agent", "sessions"),
      path.join(home, ".omp", "agent", "sessions"),
      path.join(home, ".omp", "sessions"),
    ]);
    if (process.env.PASEO_HOME?.trim()) {
      roots.add(path.join(process.env.PASEO_HOME.trim(), "agents"));
    }
    if (process.env.PI_CODING_AGENT_DIR?.trim()) {
      roots.add(path.join(process.env.PI_CODING_AGENT_DIR.trim(), "sessions"));
    }
    if (process.env.PI_CODING_AGENT_SESSION_DIR?.trim()) {
      roots.add(process.env.PI_CODING_AGENT_SESSION_DIR.trim());
    }

    const found: DiscoveredFile[] = [];
    const seenPaths = new Set<string>();
    let anyPartial = false;
    let anyCapped = false;
    for (const root of roots) {
      if (this.disposed || (deadlineMs !== undefined && Date.now() >= deadlineMs)) {
        anyPartial = true;
        break;
      }
      const isPiOrOmpRoot =
        root.includes(`${path.sep}.pi${path.sep}`) ||
        root.includes(`${path.sep}.omp${path.sep}`) ||
        root === process.env.PI_CODING_AGENT_SESSION_DIR?.trim();
      const { files, partial, capped } = await walkFiles(root, {
        maxDepth: 4,
        topK: MAX_FILES_PER_PROVIDER,
        deadlineMs,
        isDisposed: () => this.disposed,
        accept: (name) => {
          const lower = name.toLowerCase();
          if (lower.endsWith(".jsonl")) return true;
          if (!isPiOrOmpRoot && lower.endsWith(".json") && !NON_TIMELINE_JSON_NAMES.has(lower)) {
            return true;
          }
          return false;
        },
      });
      if (partial) anyPartial = true;
      if (capped) anyCapped = true;
      for (const f of files) {
        if (seenPaths.has(f.filePath)) continue;
        if (f.filePath.endsWith(".json") && f.size > MAX_FILE_READ_BYTES) {
          anyCapped = true;
          continue;
        }
        seenPaths.add(f.filePath);
        const rel = path.relative(root, f.filePath);
        const topSegment = rel.split(path.sep)[0];
        const hintAgentId =
          !isPiOrOmpRoot &&
          topSegment &&
          !topSegment.endsWith(".json") &&
          !topSegment.endsWith(".jsonl")
            ? topSegment
            : path.basename(f.filePath).replace(/\.(jsonl|json)$/i, "");
        found.push({
          ...f,
          provider: "paseo",
          hintSessionId: hintAgentId,
        });
      }
    }

    found.sort((a, b) => b.mtimeMs - a.mtimeMs);
    if (found.length > MAX_FILES_PER_PROVIDER) {
      anyCapped = true;
    }
    return {
      files: found.slice(0, MAX_FILES_PER_PROVIDER),
      partial: anyPartial,
      capped: anyCapped,
    };
  }

  private async loadLivePaseoAgentMessages(
    paseo: PaseoApi,
    agent: PaseoAgentLookup,
  ): Promise<IndexedMessage[]> {
    if (this.disposed) return [];
    // Antigravity Safety Guard (Rule #1): never wake idle/closed/archived Antigravity runtimes.
    if (isIdleOrArchivedAntigravity(agent)) return [];
    const now = Date.now();
    const cached = this.liveTimelineCache.get(agent.agentId);
    if (
      cached &&
      cached.updatedAt === agent.updatedAt &&
      now - cached.fetchedAtMs < LIVE_TIMELINE_TTL_MS
    ) {
      cached.lastAccessed = now;
      return cached.messages;
    }

    try {
      const payload = await paseo.agents.ref(agent.agentId).timeline.refetch({
        direction: "tail",
        limit: 120,
        wholeTurns: true,
      });
      if (this.disposed) return [];
      const window = new BoundedMessageWindow(MAX_MESSAGES_PER_FILE);
      for (const entry of payload.entries) {
        const item = entry.item;
        if (item.type === "user_message") {
          window.append("user", item.text, entry.timestamp);
        } else if (item.type === "assistant_message") {
          window.append("assistant", item.text, entry.timestamp);
        }
      }
      const messages = window.toArray();
      const approxBytes = estimateMessagesBytes(messages);
      if (this.disposed) return [];
      const prev = this.liveTimelineCache.get(agent.agentId);
      if (prev) {
        this.liveCacheBytes = Math.max(0, this.liveCacheBytes - prev.approxBytes);
      }
      this.liveTimelineCache.set(agent.agentId, {
        updatedAt: agent.updatedAt,
        fetchedAtMs: now,
        messages,
        approxBytes,
        lastAccessed: now,
      });
      this.liveCacheBytes += approxBytes;
      this.evictLiveCacheIfNeeded();
      return messages;
    } catch {
      return [];
    }
  }

  async search(
    input: RpcInput<typeof searchHistoryRpc>,
    paseo: PaseoApi,
    settings: ChatNavigatorSettingsValues,
  ) {
    const startedAt = Date.now();
    const deadline = startedAt + SEARCH_DEADLINE_MS;
    const rawQuery = input.query.trim();
    const effectiveLimit = Math.min(300, Math.max(1, input.limit ?? settings.maxSearchResults));

    const enabledByProvider: Record<ChatProviderSource, boolean> = {
      paseo: settings.searchSourcePaseo,
      claude: settings.searchSourceClaude,
      codex: settings.searchSourceCodex,
      antigravity: settings.searchSourceAntigravity,
    };

    const statsMap: Record<ChatProviderSource, SearchSourceStats> = {
      paseo: { provider: "paseo", enabled: enabledByProvider.paseo, filesScanned: 0, hitsFound: 0 },
      claude: { provider: "claude", enabled: enabledByProvider.claude, filesScanned: 0, hitsFound: 0 },
      codex: { provider: "codex", enabled: enabledByProvider.codex, filesScanned: 0, hitsFound: 0 },
      antigravity: {
        provider: "antigravity",
        enabled: enabledByProvider.antigravity,
        filesScanned: 0,
        hitsFound: 0,
      },
    };

    const toStatsArray = (): SearchSourceStats[] => [
      statsMap.paseo,
      statsMap.claude,
      statsMap.codex,
      statsMap.antigravity,
    ];

    if (!rawQuery) {
      return {
        hits: [],
        totalMatches: 0,
        scannedSessions: 0,
        durationMs: Date.now() - startedAt,
        truncated: false,
        sourceStats: toStatsArray(),
      };
    }

    let regex: RegExp | null = null;
    if (input.isRegex) {
      const safetyError = validateSafeRegex(rawQuery);
      if (safetyError) {
        return {
          hits: [],
          totalMatches: 0,
          scannedSessions: 0,
          durationMs: Date.now() - startedAt,
          truncated: false,
          error: safetyError,
          sourceStats: toStatsArray(),
        };
      }
      try {
        regex = new RegExp(rawQuery, "i");
      } catch (err) {
        return {
          hits: [],
          totalMatches: 0,
          scannedSessions: 0,
          durationMs: Date.now() - startedAt,
          truncated: false,
          error: err instanceof Error ? err.message : "Invalid regular expression",
          sourceStats: toStatsArray(),
        };
      }
    }

    const queryLower = rawQuery.toLowerCase();
    const queryTokens = queryLower
      .split(/\s+/)
      .map((t) => t.trim())
      .filter((t) => t.length > 0);

    const shouldScanProvider = (p: ChatProviderSource): boolean => {
      if (!enabledByProvider[p]) return false;
      if (input.provider !== "all" && input.provider !== p) return false;
      return true;
    };

    // Build Paseo metadata lookup (12s TTL cached, enables cross-linking even when filtering providers)
    const paseoIndex = await this.getPaseoIndex(paseo);
    if (this.disposed) {
      return {
        hits: [],
        totalMatches: 0,
        scannedSessions: 0,
        durationMs: Date.now() - startedAt,
        truncated: true,
        sourceStats: toStatsArray(),
      };
    }

    // Discover files in parallel across enabled providers (12s complete / 4s partial TTL cached,
    // each shared discovery promise uses its own bounded deadline budget).
    const emptyDiscovery: DiscoveryResult = { files: [], truncated: false };
    const [paseoDisc, claudeDisc, codexDisc, agyDisc] = await Promise.all([
      shouldScanProvider("paseo") ? this.getDiscoveredFiles("paseo") : Promise.resolve(emptyDiscovery),
      shouldScanProvider("claude") ? this.getDiscoveredFiles("claude") : Promise.resolve(emptyDiscovery),
      shouldScanProvider("codex") ? this.getDiscoveredFiles("codex") : Promise.resolve(emptyDiscovery),
      shouldScanProvider("antigravity")
        ? this.getDiscoveredFiles("antigravity")
        : Promise.resolve(emptyDiscovery),
    ]);
    if (this.disposed) {
      return {
        hits: [],
        totalMatches: 0,
        scannedSessions: 0,
        durationMs: Date.now() - startedAt,
        truncated: true,
        sourceStats: toStatsArray(),
      };
    }

    const allFiles: DiscoveredFile[] = [
      ...paseoDisc.files,
      ...claudeDisc.files,
      ...codexDisc.files,
      ...agyDisc.files,
    ];
    allFiles.sort((a, b) => b.mtimeMs - a.mtimeMs);

    const hits: SearchHit[] = [];
    let totalMatches = 0;
    let scannedSessions = 0;
    let truncated =
      paseoDisc.truncated || claudeDisc.truncated || codexDisc.truncated || agyDisc.truncated;
    const coveredPaseoAgentIds = new Set<string>();
    const paseoUnifiedCoveredIds = new Set<string>();
    const seenProvidersByAgent = new Map<string, Set<ChatProviderSource>>();
    const hitDedupeKeys = new Set<string>();
    const shortHitTimestamps = new Map<string, number[]>();
    const collectCap = Math.min(effectiveLimit * 3, 450);

    const scanMessages = (params: {
      provider: string;
      statsProvider?: ChatProviderSource;
      sessionId: string;
      sessionTitle: string;
      workspaceName: string;
      cwd?: string;
      paseoAgentId?: string;
      paseoWorkspaceId?: string;
      sourceFile?: string;
      messages: readonly IndexedMessage[];
    }) => {
      const statsKey: ChatProviderSource =
        params.statsProvider ??
        (isKnownProviderSource(params.provider) ? params.provider : "paseo");
      let sessionHits = 0;
      for (let i = params.messages.length - 1; i >= 0; i -= 1) {
        const msg = params.messages[i];
        if (input.role !== "all" && msg.role !== input.role) continue;
        const loc = findMatch(msg.text, msg.textLower, queryLower, queryTokens, regex);
        if (!loc) continue;

        const normalizedText = msg.text.replace(/\s+/g, " ").trim();
        const compactPrefix = normalizedText.slice(0, 80);
        const compactSuffix = normalizedText.length > 80 ? normalizedText.slice(-40) : "";
        const dedupeKey = `${params.paseoAgentId ?? params.sessionId}:${msg.role}:${compactPrefix}:${normalizedText.length}:${compactSuffix}`;
        if (normalizedText.length <= SHORT_DEDUPE_MAX_LEN) {
          const msgMs = Date.parse(msg.timestamp);
          if (Number.isFinite(msgMs) && msgMs > 0) {
            const seenTimes = shortHitTimestamps.get(dedupeKey);
            if (
              seenTimes &&
              seenTimes.some((t) => Math.abs(t - msgMs) <= SHORT_DEDUPE_TIME_WINDOW_MS)
            ) {
              continue;
            }
            if (seenTimes) {
              if (seenTimes.length < MAX_HITS_PER_SESSION + 4) {
                seenTimes.push(msgMs);
              }
            } else {
              shortHitTimestamps.set(dedupeKey, [msgMs]);
            }
          } else {
            if (hitDedupeKeys.has(dedupeKey)) continue;
            hitDedupeKeys.add(dedupeKey);
          }
        } else {
          if (hitDedupeKeys.has(dedupeKey)) continue;
          hitDedupeKeys.add(dedupeKey);
        }

        totalMatches += 1;
        statsMap[statsKey].hitsFound += 1;

        if (sessionHits >= MAX_HITS_PER_SESSION) {
          truncated = true;
          continue;
        }

        const built = buildSnippet(msg.text, loc.index, loc.length);
        hits.push({
          id: `${params.provider}:${params.sessionId}:${msg.turnIndex}:${i}`,
          provider: params.provider,
          role: msg.role,
          sessionId: params.sessionId,
          sessionTitle: params.sessionTitle,
          workspaceName: params.workspaceName,
          ...(params.cwd ? { cwd: params.cwd } : {}),
          turnIndex: msg.turnIndex,
          timestamp: msg.timestamp,
          snippet: built.snippet,
          matchStart: built.matchStart,
          matchLength: built.matchLength,
          fullExcerpt: msg.text.slice(0, 1200),
          ...(msg.promptContext ? { promptContext: msg.promptContext } : {}),
          ...(params.paseoAgentId ? { paseoAgentId: params.paseoAgentId } : {}),
          ...(params.paseoWorkspaceId ? { paseoWorkspaceId: params.paseoWorkspaceId } : {}),
          ...(params.sourceFile ? { sourceFile: params.sourceFile } : {}),
        });
        sessionHits += 1;
        if (hits.length >= collectCap) {
          truncated = true;
          break;
        }
      }
    };

    // Scan Paseo 0.21+ read-only SQLite timeline database (~/.paseo/paseo.db) first when
    // Paseo source is enabled. Strictly local & read-only, so even archived / idle Antigravity
    // conversations are searchable without ever waking runtimes via `timeline.refetch()`.
    if (!this.disposed && shouldScanProvider("paseo") && Date.now() < deadline && hits.length < collectCap) {
      const sqliteRes = await this.loadPaseoSqliteSessions(paseoIndex, deadline);
      if (sqliteRes.truncated) {
        truncated = true;
      }
      for (let s = 0; s < sqliteRes.sessions.length; s += 1) {
        if (this.disposed || Date.now() > deadline || hits.length >= collectCap) {
          truncated = true;
          break;
        }
        const session = sqliteRes.sessions[s];
        const linkedAgent =
          paseoIndex.byAgentId.get(session.agentId) ??
          paseoIndex.bySessionId.get(session.agentId);
        scannedSessions += 1;
        statsMap.paseo.filesScanned += 1;
        paseoUnifiedCoveredIds.add(session.agentId);
        coveredPaseoAgentIds.add(session.agentId);
        if (linkedAgent) {
          paseoUnifiedCoveredIds.add(linkedAgent.agentId);
          coveredPaseoAgentIds.add(linkedAgent.agentId);
        }
        const workspaceName = linkedAgent?.workspaceName || "Paseo";
        const sessionTitle =
          linkedAgent?.title ||
          makeTitleFromMessages(session.messages, workspaceName, session.firstUserText);
        scanMessages({
          provider: resolveAttributedProvider(linkedAgent?.provider),
          statsProvider: "paseo",
          sessionId: session.agentId,
          sessionTitle,
          workspaceName,
          cwd: linkedAgent?.cwd,
          paseoAgentId: linkedAgent?.agentId ?? session.agentId,
          paseoWorkspaceId: linkedAgent?.workspaceId || undefined,
          sourceFile: session.dbPath,
          messages: session.messages,
        });
        if (s > 0 && s % 16 === 0) {
          await yieldEventLoop();
        }
      }
    }

    // Scan local transcript files in bounded parallel batches, yielding between batches
    // so concurrent RPCs (e.g. bookmarks) stay responsive.
    const BATCH_SIZE = 8;
    for (let i = 0; i < allFiles.length; i += BATCH_SIZE) {
      if (this.disposed || Date.now() > deadline || hits.length >= collectCap) {
        truncated = true;
        break;
      }
      const batch = allFiles.slice(i, i + BATCH_SIZE);
      const loadedBatch = await Promise.all(batch.map((f) => this.loadTranscript(f)));
      if (this.disposed) {
        truncated = true;
        break;
      }
      for (let b = 0; b < loadedBatch.length; b += 1) {
        const file = batch[b];
        const transcript = loadedBatch[b];
        if (!transcript) {
          if (file.filePath.endsWith(".json") && file.size > MAX_FILE_READ_BYTES) {
            truncated = true;
          }
          continue;
        }
        if (transcript.truncatedHead) {
          truncated = true;
        }
        scannedSessions += 1;
        statsMap[transcript.provider].filesScanned += 1;

        const linkedAgent =
          paseoIndex.bySessionId.get(transcript.sessionId) ??
          paseoIndex.byAgentId.get(transcript.sessionId);

        if (linkedAgent && transcript.messages.length > 0) {
          const agentUpdatedMs = Date.parse(linkedAgent.updatedAt);
          const isStale =
            Number.isFinite(agentUpdatedMs) &&
            agentUpdatedMs - transcript.mtimeMs > STALE_TRANSCRIPT_THRESHOLD_MS;
          const sameProvider = isMatchingTranscriptProvider(
            transcript.provider,
            linkedAgent.provider,
          );
          let seenProviders = seenProvidersByAgent.get(linkedAgent.agentId);
          if (!seenProviders) {
            seenProviders = new Set<ChatProviderSource>();
            seenProvidersByAgent.set(linkedAgent.agentId, seenProviders);
          }
          seenProviders.add(transcript.provider);

          if (transcript.provider === "paseo") {
            if (!isStale) {
              paseoUnifiedCoveredIds.add(linkedAgent.agentId);
              coveredPaseoAgentIds.add(linkedAgent.agentId);
            }
          } else {
            // Mid-chat provider switch / handoff guard: do not let a single secondary or
            // post-switch provider transcript suppress unified live Paseo timeline scanning.
            const isPrimarySession = linkedAgent.primarySessionIds.has(transcript.sessionId);
            const hasMultipleProviders = seenProviders.size > 1;
            if (
              !isStale &&
              sameProvider &&
              isPrimarySession &&
              !linkedAgent.hasSecondarySessions &&
              !hasMultipleProviders
            ) {
              coveredPaseoAgentIds.add(linkedAgent.agentId);
            } else if (hasMultipleProviders && !paseoUnifiedCoveredIds.has(linkedAgent.agentId)) {
              coveredPaseoAgentIds.delete(linkedAgent.agentId);
            }
          }
        }

        scanMessages({
          provider: transcript.provider,
          sessionId: transcript.sessionId,
          sessionTitle: linkedAgent?.title || transcript.sessionTitle,
          workspaceName: linkedAgent?.workspaceName || transcript.workspaceName,
          cwd: linkedAgent?.cwd || transcript.cwd,
          paseoAgentId: linkedAgent?.agentId,
          paseoWorkspaceId: linkedAgent?.workspaceId || undefined,
          sourceFile: transcript.filePath,
          messages: transcript.messages,
        });
      }
      await yieldEventLoop();
      if (this.disposed) {
        truncated = true;
        break;
      }
    }

    // Supplement with live Paseo agent timelines not covered by plain disk JSON/JSONL files
    if (!this.disposed && shouldScanProvider("paseo")) {
      const allUncovered = paseoIndex.recentAgents.filter(
        (a) => !coveredPaseoAgentIds.has(a.agentId) && !isIdleOrArchivedAntigravity(a),
      );
      if (allUncovered.length > LIVE_TIMELINE_MAX_AGENTS) {
        truncated = true;
      }
      if (allUncovered.length > 0 && (Date.now() >= deadline || hits.length >= collectCap)) {
        truncated = true;
      } else if (allUncovered.length > 0) {
        const uncoveredAgents = allUncovered.slice(0, LIVE_TIMELINE_MAX_AGENTS);

        const LIVE_BATCH = 4;
        for (let i = 0; i < uncoveredAgents.length; i += LIVE_BATCH) {
          if (this.disposed || Date.now() > deadline || hits.length >= collectCap) {
            truncated = true;
            break;
          }
          const batch = uncoveredAgents.slice(i, i + LIVE_BATCH);
          const batchMessages = await Promise.all(
            batch.map((agent) => this.loadLivePaseoAgentMessages(paseo, agent)),
          );
          if (this.disposed) {
            truncated = true;
            break;
          }
          for (let j = 0; j < batch.length; j += 1) {
            const agent = batch[j];
            const messages = batchMessages[j];
            if (messages.length === 0) continue;
            scannedSessions += 1;
            statsMap.paseo.filesScanned += 1;
            scanMessages({
              provider: resolveAttributedProvider(agent.provider),
              statsProvider: "paseo",
              sessionId: agent.agentId,
              sessionTitle: agent.title,
              workspaceName: agent.workspaceName,
              cwd: agent.cwd,
              paseoAgentId: agent.agentId,
              paseoWorkspaceId: agent.workspaceId || undefined,
              messages,
            });
          }
          await yieldEventLoop();
        }
      }
    }

    hits.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
    const finalHits = hits.slice(0, effectiveLimit);
    if (hits.length > effectiveLimit) {
      truncated = true;
    }

    if (!this.disposed) {
      this.scheduleIdlePurge();
    }

    return {
      hits: finalHits,
      totalMatches,
      scannedSessions,
      durationMs: Date.now() - startedAt,
      truncated,
      sourceStats: toStatsArray(),
    };
  }
}
