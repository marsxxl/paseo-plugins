import { promises as fs } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import {
  isCompactionDrop,
  type CategoryKey,
  type ContextHogSummary,
  type ContextTrendPoint,
} from "../../shared/contracts.js";
import {
  applyCompactionDecay,
  buildAnchoredSplit,
  cleanUserPromptLabel,
  computeCacheHitPct,
  emptyRawCategories,
  estimateTokensFromText,
  estimateTokensFromValue,
  estimateTranscriptTextTokens,
  extractFirstJsonCwd,
  extractFirstJsonTimestampMs,
  forEachJsonlLine,
  headContainsExactCwd,
  looksLikeSessionUuid,
  normalizeCategories,
  normalizeCwd,
  normalizeTitleHint,
  normalizeToolArgs,
  parseAntigravitySubagentMessage,
  parseIsoMs,
  safeReadHead,
  safeReadText,
  safeStat,
  sanitizeTokPerSec,
  setBoundedCache,
  summarizeSpeedSamples,
  summarizeToolTarget,
  summarizeTrendCompactions,
  truncateLabel,
  type AgentMatchHint,
  type ParsedSessionLog,
  type SpeedSample,
} from "./common.js";

const MAX_PARSED_CACHE_ENTRIES = 128;
const DIR_LIST_TTL_MS = 20_000;
const FALLBACK_PATH_TTL_MS = 10_000;
const NEGATIVE_PATH_TTL_MS = 5_000;
const DIRECT_NEGATIVE_PATH_TTL_MS = 1_500;
const IO_CONCURRENCY = 8;
const SKILL_HEAD_MAX_BYTES = 4_096;
const MAX_ACTIVE_HOGS = 32;
const KEEP_TOP_HOGS = 14;

const parsedCache = new Map<string, { mtimeMs: number; size: number; parsed: ParsedSessionLog }>();
const parsedInFlight = new Map<string, Promise<ParsedSessionLog | null>>();
let cacheEpoch = 0;

interface AntigravityTranscriptEntry {
  path: string;
  mtimeMs: number;
}
let brainListCache: { at: number; files: AntigravityTranscriptEntry[] } | null = null;
let brainListInFlight: Promise<AntigravityTranscriptEntry[]> | null = null;
let brainListInFlightEpoch = -1;

interface AgentPathCacheEntry {
  path: string | null;
  exact: boolean;
  checkedAtMs: number;
  sessionKey: string;
  updatedAt: string;
}
const agentPathCache = new Map<string, AgentPathCacheEntry>();

function isPathOwnedByOtherAgent(candidatePath: string, currentAgentId: string): boolean {
  for (const [otherId, entry] of agentPathCache.entries()) {
    if (otherId !== currentAgentId && entry.exact && entry.path === candidatePath) {
      return true;
    }
  }
  return false;
}

export function evictAntigravityAgentCache(
  agentId: string,
  options?: { invalidateParsedFile?: boolean },
): void {
  const existing = agentPathCache.get(agentId);
  agentPathCache.delete(agentId);
  if (options?.invalidateParsedFile && existing?.path) {
    const marker = `\0${existing.path}\0`;
    for (const key of [...parsedCache.keys()]) {
      if (key.includes(marker)) {
        parsedCache.delete(key);
      }
    }
  }
}

export function invalidateAntigravityPathCaches(): void {
  cacheEpoch += 1;
  brainListCache = null;
  brainListInFlight = null;
  brainListInFlightEpoch = -1;
  agentPathCache.clear();
  parsedCache.clear();
  skillsOverheadCache.clear();
}

export interface LocalConfigItem {
  label: string;
  detail: string;
  filePath: string;
  kind: "skill" | "rule";
  tokens: number;
  charLength: number;
  byteLength: number;
}

export interface SkillsOverheadEntry {
  at: number;
  skillsTokens: number;
  rulesTokens: number;
  mcpTokens: number;
  pluginsTokens: number;
  items: LocalConfigItem[];
}

const skillsOverheadCache = new Map<string, SkillsOverheadEntry>();
const skillsOverheadInFlight = new Map<string, Promise<SkillsOverheadEntry>>();

function antigravityBrainRoots(): string[] {
  const roots: string[] = [];
  const envHome = process.env.ANTIGRAVITY_HOME?.trim();
  if (envHome) {
    roots.push(join(envHome, "brain"));
  }
  const defaultRoot = join(homedir(), ".gemini", "antigravity-cli", "brain");
  if (!roots.includes(defaultRoot)) {
    roots.push(defaultRoot);
  }
  return roots;
}

async function readSkillHead(
  filePath: string,
  maxBytes = SKILL_HEAD_MAX_BYTES,
): Promise<{ head: string; totalBytes: number; realPath: string } | null> {
  let fh: fs.FileHandle | null = null;
  try {
    fh = await fs.open(filePath, "r");
    const st = await fh.stat();
    if (!st.isFile()) return null;
    const toRead = Math.min(maxBytes, Math.max(0, st.size));
    let head = "";
    if (toRead > 0) {
      const buf = Buffer.allocUnsafe(toRead);
      const { bytesRead } = await fh.read(buf, 0, toRead, 0);
      let end = bytesRead;
      if (bytesRead === maxBytes && end > 0) {
        let back = 0;
        while (back < 3 && end - 1 - back >= 0 && (buf[end - 1 - back]! & 0xc0) === 0x80) {
          back += 1;
        }
        const leadIdx = end - 1 - back;
        if (leadIdx >= 0) {
          const lead = buf[leadIdx]!;
          const expected =
            (lead & 0x80) === 0
              ? 1
              : (lead & 0xe0) === 0xc0
                ? 2
                : (lead & 0xf0) === 0xe0
                  ? 3
                  : (lead & 0xf8) === 0xf0
                    ? 4
                    : 1;
          if (back + 1 < expected) {
            end = leadIdx;
          }
        }
      }
      head = buf.subarray(0, end).toString("utf8");
    }
    let realPath = filePath;
    try {
      realPath = await fs.realpath(filePath);
    } catch {
      // Fall back to declared path if realpath fails.
    }
    return { head, totalBytes: st.size, realPath };
  } catch {
    return null;
  } finally {
    await fh?.close().catch(() => {});
  }
}

export async function estimateLocalAntigravityConfigTokens(cwd: string): Promise<SkillsOverheadEntry> {
  const cacheKey = normalizeCwd(cwd);
  const epoch = cacheEpoch;
  const inFlightKey = `${epoch}\0${cacheKey}`;
  const now = Date.now();
  const cached = skillsOverheadCache.get(cacheKey);
  if (cached && now - cached.at < 60_000) {
    return cached;
  }
  const existing = skillsOverheadInFlight.get(inFlightKey);
  if (existing) {
    return existing;
  }

  const job = (async (): Promise<SkillsOverheadEntry> => {
    const mcpTokens = 2_800; // Paseo MCP tool definitions baseline
    const pluginsTokens = 1_200; // Built-in slash/plugin instructions baseline
    const items: LocalConfigItem[] = [];
    const seenFiles = new Set<string>();

    const envHome = process.env.ANTIGRAVITY_HOME?.trim();
    const skillDirs: Array<{ dir: string; scope: string }> = [
      { dir: join(homedir(), ".gemini", "config", "skills"), scope: "用户技能" },
      { dir: join(homedir(), ".agents", "skills"), scope: "Agent 技能" },
      ...(envHome ? [{ dir: join(envHome, "builtin", "skills"), scope: "内置技能" }] : []),
      { dir: join(homedir(), ".gemini", "antigravity-cli", "builtin", "skills"), scope: "内置技能" },
    ];
    const dirListings = await Promise.all(
      skillDirs.map(async ({ dir, scope }) => {
        try {
          const entries = await fs.readdir(dir, { withFileTypes: true });
          return { dir, scope, entries };
        } catch {
          return { dir, scope, entries: [] };
        }
      }),
    );

    const skillTargets: Array<{
      name: string;
      entryDir: string;
      skillPath: string;
      scope: string;
      isSymlink: boolean;
    }> = [];
    for (const { dir, scope, entries } of dirListings) {
      for (const entry of entries) {
        const isSymlink = entry.isSymbolicLink();
        if (!entry.isDirectory() && !isSymlink) continue;
        const entryDir = join(dir, entry.name);
        const skillPath = join(entryDir, "SKILL.md");
        if (seenFiles.has(skillPath)) continue;
        seenFiles.add(skillPath);
        skillTargets.push({ name: entry.name, entryDir, skillPath, scope, isSymlink });
      }
    }

    const ruleCandidates: Array<{ file: string; scope: string }> = [
      { file: join(homedir(), ".gemini", "config", "GEMINI.md"), scope: "全局规则" },
      { file: join(homedir(), ".gemini", "config", "AGENTS.md"), scope: "全局规则" },
      { file: join(homedir(), ".gemini", "GEMINI.md"), scope: "全局规则" },
      ...(cacheKey
        ? [
            { file: join(cacheKey, "AGENTS.md"), scope: "项目规则" },
            { file: join(cacheKey, "CLAUDE.md"), scope: "项目规则" },
            { file: join(cacheKey, "GEMINI.md"), scope: "项目规则" },
          ]
        : []),
    ];
    const ruleTargets: Array<{ file: string; scope: string }> = [];
    for (const candidate of ruleCandidates) {
      if (seenFiles.has(candidate.file)) continue;
      seenFiles.add(candidate.file);
      ruleTargets.push(candidate);
    }

    const skillContents: Array<{ head: string; totalBytes: number; realPath: string } | null> =
      new Array(skillTargets.length).fill(null);
    let skillCursor = 0;
    const skillWorkers = Array.from(
      { length: Math.min(IO_CONCURRENCY, skillTargets.length) },
      async () => {
        while (skillCursor < skillTargets.length) {
          const idx = skillCursor++;
          const target = skillTargets[idx]!;
          if (target.isSymlink) {
            try {
              const dirStat = await fs.stat(target.entryDir);
              if (!dirStat.isDirectory()) continue;
            } catch {
              // Broken symlink or symlink cycle (ELOOP): skip safely.
              continue;
            }
          }
          skillContents[idx] = await readSkillHead(target.skillPath, SKILL_HEAD_MAX_BYTES);
        }
      },
    );

    const [, ruleContents] = await Promise.all([
      Promise.all(skillWorkers),
      Promise.all(ruleTargets.map((t) => safeReadText(t.file))),
    ]);

    let skillsTokens = 0;
    const seenRealSkillPaths = new Set<string>();
    for (let i = 0; i < skillTargets.length; i += 1) {
      const readRes = skillContents[i];
      if (!readRes || !readRes.head) continue;
      if (seenRealSkillPaths.has(readRes.realPath)) continue;
      seenRealSkillPaths.add(readRes.realPath);
      const target = skillTargets[i]!;
      const skillHead = readRes.head;
      const fmMatch = /^---\s*\n([\s\S]*?)\n---/.exec(skillHead);
      const snippet = fmMatch ? fmMatch[1]! : skillHead.slice(0, 260);
      const tok = estimateTokensFromText(snippet);
      skillsTokens += tok;
      const headBytes = Buffer.byteLength(skillHead, "utf8");
      const estCharLength =
        readRes.totalBytes <= SKILL_HEAD_MAX_BYTES
          ? skillHead.length
          : headBytes > 0
            ? Math.round(skillHead.length * (readRes.totalBytes / headBytes))
            : readRes.totalBytes;
      items.push({
        label: `${target.name} / SKILL.md`,
        detail: target.scope,
        filePath: target.skillPath,
        kind: "skill",
        tokens: tok,
        charLength: estCharLength,
        byteLength: readRes.totalBytes,
      });
    }

    let rulesTokens = 0;
    for (let i = 0; i < ruleTargets.length; i += 1) {
      const content = ruleContents[i];
      if (!content) continue;
      const target = ruleTargets[i]!;
      const tok = estimateTokensFromText(content);
      rulesTokens += tok;
      items.push({
        label: basename(target.file),
        detail: target.scope,
        filePath: target.file,
        kind: "rule",
        tokens: tok,
        charLength: content.length,
        byteLength: Buffer.byteLength(content, "utf8"),
      });
    }

    items.sort((a, b) => b.tokens - a.tokens);

    const entry: SkillsOverheadEntry = {
      at: Date.now(),
      skillsTokens,
      rulesTokens,
      mcpTokens,
      pluginsTokens,
      items,
    };
    if (epoch === cacheEpoch) {
      skillsOverheadCache.set(cacheKey, entry);
      if (skillsOverheadCache.size > 64) {
        const oldestKey = skillsOverheadCache.keys().next().value;
        if (oldestKey !== undefined) skillsOverheadCache.delete(oldestKey);
      }
    }
    return entry;
  })();

  skillsOverheadInFlight.set(inFlightKey, job);
  try {
    return await job;
  } finally {
    if (skillsOverheadInFlight.get(inFlightKey) === job) {
      skillsOverheadInFlight.delete(inFlightKey);
    }
  }
}

async function listAntigravityTranscripts(force = false): Promise<AntigravityTranscriptEntry[]> {
  const epoch = cacheEpoch;
  const now = Date.now();
  if (!force && brainListCache && now - brainListCache.at < DIR_LIST_TTL_MS) {
    return brainListCache.files;
  }
  if (!force && brainListInFlight && brainListInFlightEpoch === epoch) {
    return brainListInFlight;
  }

  const job = (async (): Promise<AntigravityTranscriptEntry[]> => {
    const brainRoots = antigravityBrainRoots();
    const candidates: string[] = [];
    const seen = new Set<string>();
    for (const brainRoot of brainRoots) {
      let entries: string[] = [];
      try {
        entries = await fs.readdir(brainRoot);
      } catch {
        continue;
      }
      for (const id of entries) {
        const p = join(brainRoot, id, ".system_generated", "logs", "transcript.jsonl");
        if (seen.has(p)) continue;
        seen.add(p);
        candidates.push(p);
      }
    }

    if (candidates.length === 0) {
      if (epoch === cacheEpoch) {
        brainListCache = { at: Date.now(), files: [] };
      }
      return [];
    }

    const out: AntigravityTranscriptEntry[] = [];
    let cursor = 0;
    const workers = Array.from({ length: Math.min(IO_CONCURRENCY, candidates.length) }, async () => {
      while (cursor < candidates.length) {
        const p = candidates[cursor++]!;
        const st = await safeStat(p);
        if (st) out.push({ path: p, mtimeMs: st.mtimeMs });
      }
    });
    await Promise.all(workers);

    if (epoch === cacheEpoch) {
      brainListCache = { at: Date.now(), files: out };
    }
    return out;
  })();

  brainListInFlight = job;
  brainListInFlightEpoch = epoch;
  try {
    return await job;
  } finally {
    if (brainListInFlight === job) {
      brainListInFlight = null;
      brainListInFlightEpoch = -1;
    }
  }
}

export async function resolveAntigravityTranscriptPath(hint: AgentMatchHint): Promise<string | null> {
  const epoch = cacheEpoch;
  const sessionKey = `${hint.sessionId ?? ""}|${hint.nativeHandle ?? ""}`;
  const now = Date.now();
  const directIds = [hint.sessionId, hint.nativeHandle].filter(
    (v): v is string => typeof v === "string" && v.trim().length > 0,
  );
  const hasAuthoritativeId =
    Boolean(hint.sessionId?.trim()) || looksLikeSessionUuid(hint.nativeHandle);

  const cached = agentPathCache.get(hint.agentId);
  if (cached && cached.sessionKey === sessionKey) {
    if (cached.path) {
      if (cached.exact) {
        if (await safeStat(cached.path)) {
          return cached.path;
        }
        if (epoch === cacheEpoch) agentPathCache.delete(hint.agentId);
      } else if (
        cached.updatedAt === hint.updatedAt &&
        now - cached.checkedAtMs < FALLBACK_PATH_TTL_MS
      ) {
        if (!isPathOwnedByOtherAgent(cached.path, hint.agentId) && (await safeStat(cached.path))) {
          return cached.path;
        }
        if (epoch === cacheEpoch) agentPathCache.delete(hint.agentId);
      }
    } else if (
      cached.updatedAt === hint.updatedAt &&
      now - cached.checkedAtMs < (hasAuthoritativeId ? DIRECT_NEGATIVE_PATH_TTL_MS : NEGATIVE_PATH_TTL_MS)
    ) {
      return null;
    }
  }

  const brainRoots = antigravityBrainRoots();

  for (const convId of directIds) {
    for (const brainRoot of brainRoots) {
      const direct = join(brainRoot, convId, ".system_generated", "logs", "transcript.jsonl");
      if (await safeStat(direct)) {
        if (epoch === cacheEpoch) {
          setBoundedCache(
            agentPathCache,
            hint.agentId,
            { path: direct, exact: true, checkedAtMs: Date.now(), sessionKey, updatedAt: hint.updatedAt },
            256,
          );
        }
        return direct;
      }
    }
  }

  // If Paseo already gave us an authoritative conversation ID and its transcript has not been written yet,
  // NEVER fall back to binding an unrelated conversation's transcript.
  if (hasAuthoritativeId) {
    if (epoch === cacheEpoch) {
      setBoundedCache(
        agentPathCache,
        hint.agentId,
        { path: null, exact: false, checkedAtMs: Date.now(), sessionKey, updatedAt: hint.updatedAt },
        256,
      );
    }
    return null;
  }

  const allTranscripts = await listAntigravityTranscripts(false);
  const parsedUpdated = parseIsoMs(hint.updatedAt);
  const targetUpdated = parsedUpdated ?? Date.now();
  const targetCreated = parseIsoMs(hint.createdAt) ?? targetUpdated;
  const hasLaterUpdatedAt = parsedUpdated !== null && parsedUpdated > targetCreated + 2 * 60_000;
  const targetCwd = normalizeCwd(hint.cwd);
  const titleHint = normalizeTitleHint(hint.title);

  const candidates: Array<{ path: string; mtimeMs: number; mtimeDiff: number }> = [];
  for (const entry of allTranscripts) {
    if (isPathOwnedByOtherAgent(entry.path, hint.agentId)) continue;
    const mtimeDiff = Math.abs(entry.mtimeMs - targetUpdated);
    if (mtimeDiff > 30 * 60_000) continue;
    candidates.push({ path: entry.path, mtimeMs: entry.mtimeMs, mtimeDiff });
  }

  candidates.sort((a, b) => a.mtimeDiff - b.mtimeDiff);

  interface VerifiedCandidate {
    path: string;
    titleMatch: boolean;
    cwdMatch: boolean;
    createdDiff: number | null;
    mtimeDiff: number;
  }
  const verified: VerifiedCandidate[] = [];

  const topCandidates = candidates.slice(0, 12);
  const candidateHeads = await Promise.all(
    topCandidates.map((candidate) => safeReadHead(candidate.path, 32_768)),
  );

  for (let idx = 0; idx < topCandidates.length; idx += 1) {
    const candidate = topCandidates[idx]!;
    const head = candidateHeads[idx];
    if (!head) continue;

    const fileCreated = extractFirstJsonTimestampMs(head);
    const createdDiff = fileCreated !== null ? Math.abs(fileCreated - targetCreated) : null;
    const updatedDiff =
      fileCreated !== null && hasLaterUpdatedAt ? Math.abs(fileCreated - targetUpdated) : null;
    // Reject transcripts created significantly earlier than this agent (avoids binding older sessions).
    if (fileCreated !== null && fileCreated < targetCreated - 2 * 60_000) continue;

    const fileCwd = extractFirstJsonCwd(head);
    // Hard-reject when both cwds are explicitly present and point to different workspaces.
    if (targetCwd && fileCwd && fileCwd !== targetCwd) continue;

    const cwdMatch = Boolean(
      targetCwd && ((fileCwd && fileCwd === targetCwd) || headContainsExactCwd(head, targetCwd)),
    );
    const titleMatch = Boolean(titleHint && head.includes(titleHint));

    const createdNearStart = createdDiff !== null && createdDiff <= 2 * 60_000;
    const createdNearSwitch = updatedDiff !== null && updatedDiff <= 2 * 60_000;
    const effectiveCreatedDiff = createdNearStart
      ? createdDiff
      : createdNearSwitch
        ? updatedDiff
        : createdDiff;

    const verifiedByTitle = titleMatch && candidate.mtimeDiff <= 30 * 60_000;
    const verifiedByCwdAndTime =
      cwdMatch && (createdNearStart || createdNearSwitch) && candidate.mtimeDiff <= 5 * 60_000;
    const verifiedByStrictCreationOnly =
      !targetCwd && createdDiff !== null && createdDiff <= 30_000 && candidate.mtimeDiff <= 60_000;

    if (verifiedByTitle || verifiedByCwdAndTime || verifiedByStrictCreationOnly) {
      verified.push({
        path: candidate.path,
        titleMatch,
        cwdMatch,
        createdDiff: effectiveCreatedDiff,
        mtimeDiff: candidate.mtimeDiff,
      });
    }
  }

  verified.sort((a, b) => {
    if (a.titleMatch !== b.titleMatch) return a.titleMatch ? -1 : 1;
    if (a.cwdMatch !== b.cwdMatch) return a.cwdMatch ? -1 : 1;
    const ca = a.createdDiff ?? Number.MAX_SAFE_INTEGER;
    const cb = b.createdDiff ?? Number.MAX_SAFE_INTEGER;
    if (ca !== cb) return ca - cb;
    return a.mtimeDiff - b.mtimeDiff;
  });

  let fallbackPath: string | null = null;
  const best = verified[0];
  if (best) {
    const second = verified[1];
    const ambiguous =
      !best.titleMatch &&
      second !== undefined &&
      Math.abs((second.createdDiff ?? 0) - (best.createdDiff ?? 0)) < 30_000;
    if (!ambiguous) {
      fallbackPath = best.path;
    }
  }

  if (epoch === cacheEpoch) {
    setBoundedCache(
      agentPathCache,
      hint.agentId,
      { path: fallbackPath, exact: false, checkedAtMs: Date.now(), sessionKey, updatedAt: hint.updatedAt },
      256,
    );
  }
  return fallbackPath;
}

function summarizeAntigravityToolLabel(
  toolName: string,
  args: Record<string, unknown> | null,
): string {
  return summarizeToolTarget(toolName, args, 48) || toolName || "tool";
}

export async function parseAntigravityTranscript(
  filePath: string,
  cwd: string,
): Promise<ParsedSessionLog | null> {
  const st = await safeStat(filePath);
  if (!st) return null;

  const epoch = cacheEpoch;
  const normCwd = normalizeCwd(cwd);
  const parsedCacheKey = `${epoch}\0${filePath}\0${normCwd}`;
  const cached = parsedCache.get(parsedCacheKey);
  if (cached && cached.mtimeMs === st.mtimeMs && cached.size === st.size) {
    return cached.parsed;
  }

  const inFlightKey = `${parsedCacheKey}:${st.mtimeMs}:${st.size}`;
  const existingJob = parsedInFlight.get(inFlightKey);
  if (existingJob) {
    return existingJob;
  }

  const job = parseAntigravityTranscriptUncached(filePath, cwd, st, epoch, parsedCacheKey);
  parsedInFlight.set(inFlightKey, job);
  try {
    return await job;
  } finally {
    if (parsedInFlight.get(inFlightKey) === job) {
      parsedInFlight.delete(inFlightKey);
    }
  }
}

async function parseAntigravityTranscriptUncached(
  filePath: string,
  cwd: string,
  st: { mtimeMs: number; size: number },
  epoch: number,
  parsedCacheKey: string,
): Promise<ParsedSessionLog | null> {
  const configBaseline = await estimateLocalAntigravityConfigTokens(cwd);

  let modelId: string | null = null;
  let cacheReadTokens = 0;
  let uncachedInputTokens = 0;
  let outputTokens = 0;
  let thinkingTokens = 0;
  let latestContextTokens = 0;
  let turns = 0;
  let steps = 0;
  let requests = 0;
  let observedToolMs = 0;

  const trend: ContextTrendPoint[] = [];
  const speedSamples: SpeedSample[] = [];
  let prevContext = 0;
  let sawMcpTool = false;
  let sawSubagentTool = false;

  const rawCat: Record<CategoryKey, number> = emptyRawCategories();
  // Fixed overhead baseline for stacked trend snapshots
  const fixedOverheadBaseline =
    4_800 + 8_900 + 2_200 + Math.max(configBaseline.skillsTokens, 1_800) + configBaseline.rulesTokens + configBaseline.mcpTokens + configBaseline.pluginsTokens;

  // Lightweight bounded hot-path top hog candidates (reset after compaction so Popover shows live hogs!)
  interface ActiveHogCandidate {
    id: string;
    category: CategoryKey;
    toolName: string | null;
    label: string;
    tokens: number;
    step: number;
  }
  let activeHogs: ActiveHogCandidate[] = [];
  const pushActiveHog = (hog: ActiveHogCandidate) => {
    activeHogs.push(hog);
    if (activeHogs.length > MAX_ACTIVE_HOGS) {
      const recent = activeHogs.slice(-2);
      const older = activeHogs.slice(0, -2);
      older.sort((a, b) => b.tokens - a.tokens);
      activeHogs = [...older.slice(0, KEEP_TOP_HOGS), ...recent];
    }
  };
  interface AntigravityPendingTool {
    name: string;
    label: string;
    startedTs: number | null;
    callTokens: number;
  }
  const pendingTools = new Map<string, AntigravityPendingTool>();
  let pendingToolQueue: AntigravityPendingTool[] = [];

  // Constant-memory streaming lookahead state (replaces retaining the entire parsed events[] array).
  // Model generation ends at the FIRST emitted tool event (`firstToolTs`); subsequent tools and
  // the gap until the next PLANNER_RESPONSE represent tool execution time, NOT decode time.
  interface PendingPlannerSpeed {
    ts: number;
    outTok: number;
    toolCount: number;
    firstToolTs: number | null;
  }
  let pendingSpeed: PendingPlannerSpeed | null = null;
  let pendingToolBatchStartTs: number | null = null;
  const finalizePendingSpeed = (isEof: boolean) => {
    if (!pendingSpeed) return;
    const cur = pendingSpeed;
    pendingSpeed = null;
    let endTs = cur.firstToolTs;
    if (endTs === null && cur.toolCount === 0 && isEof && st.mtimeMs > cur.ts) {
      const diff = st.mtimeMs - cur.ts;
      if (diff >= 1_000 && diff <= 300_000) endTs = st.mtimeMs;
    }
    if (endTs !== null) {
      const wallMs = endTs - cur.ts;
      if (wallMs >= 1_000 && wallMs <= 300_000) {
        const e2eSpeed = sanitizeTokPerSec(cur.outTok / (wallMs / 1000));
        if (e2eSpeed !== null) {
          const estTtftMs = wallMs > 3_500 ? Math.min(2_800, Math.round(wallMs * 0.18)) : null;
          const decodeMs = estTtftMs !== null ? Math.max(800, wallMs - estTtftMs) : wallMs;
          const decodeSpeed = sanitizeTokPerSec(cur.outTok / (decodeMs / 1000)) ?? e2eSpeed;
          speedSamples.push({
            decodeTokPerSec: decodeSpeed,
            e2eTokPerSec: e2eSpeed,
            ttftMs: null,
            decodeMs,
            wallMs,
            outputTokens: cur.outTok,
          });
        }
      }
    }
  };

  let lineIndex = 0;
  const readOk = await forEachJsonlLine(filePath, (line) => {
    if (!line.trim()) return;
    let obj: Record<string, unknown>;
    try {
      obj = JSON.parse(line) as Record<string, unknown>;
    } catch {
      return;
    }
    const i = lineIndex;
    lineIndex += 1;
    steps += 1;
    const type = typeof obj.type === "string" ? obj.type : "";
    const src = typeof obj.source === "string" ? obj.source : "";
    const ts = parseIsoMs(obj.created_at);

    if (type === "USER_INPUT") {
      finalizePendingSpeed(false);
      pendingToolBatchStartTs = null;
    } else if (type === "PLANNER_RESPONSE") {
      finalizePendingSpeed(false);
      if (pendingToolBatchStartTs !== null && ts !== null && ts >= pendingToolBatchStartTs) {
        const toolBatchMs = ts - pendingToolBatchStartTs;
        if (toolBatchMs >= 50 && toolBatchMs <= 120_000) {
          observedToolMs += toolBatchMs;
        }
      }
      pendingToolBatchStartTs = null;
    } else if ((type === "GENERIC" || src === "TOOL") && ts !== null) {
      if (pendingSpeed && pendingSpeed.toolCount > 0) {
        // Lock onto the earliest tool creation timestamp so tool execution duration never enters decode speed.
        if (pendingSpeed.firstToolTs === null || ts < pendingSpeed.firstToolTs) {
          pendingSpeed.firstToolTs = ts;
        }
      }
      if (pendingToolBatchStartTs === null || ts < pendingToolBatchStartTs) {
        pendingToolBatchStartTs = ts;
      }
    }

    if (type === "USER_INPUT") {
      turns += 1;
      const text = typeof obj.content === "string" ? obj.content : JSON.stringify(obj.content ?? "");
      const tok = estimateTranscriptTextTokens(text).tokens;
      rawCat.user += tok;
      if (tok >= 400) {
        pushActiveHog({
          id: `u-${i}`,
          category: "user",
          toolName: null,
          label: cleanUserPromptLabel(text, `用户提问 #${turns}`, 48),
          tokens: tok,
          step: Math.max(1, requests + 1),
        });
      }
      return;
    }

    if (type === "SYSTEM_MESSAGE") {
      const sysText = typeof obj.content === "string" ? obj.content : "";
      const tok = estimateTokensFromValue(obj.content);
      if (parseAntigravitySubagentMessage(obj, sysText) !== null) {
        rawCat.messages += tok;
      } else {
        rawCat.system_prompt += tok;
      }
      return;
    }

    if (type === "PLANNER_RESPONSE") {
      requests += 1;
      pendingToolQueue = [];
      if (typeof obj.model === "string" && obj.model) {
        modelId = obj.model;
      }

      const inTok = typeof obj.input_tokens === "number" ? obj.input_tokens : 0;
      const cacheRead = typeof obj.cache_read_tokens === "number" ? obj.cache_read_tokens : 0;
      const outTok = typeof obj.output_tokens === "number" ? obj.output_tokens : 0;

      uncachedInputTokens += inTok;
      cacheReadTokens += cacheRead;
      outputTokens += outTok;

      const thinkEst = typeof obj.thinking === "string" ? estimateTranscriptTextTokens(obj.thinking).tokens : 0;
      thinkingTokens += thinkEst;
      const contentStr = typeof obj.content === "string" ? obj.content : JSON.stringify(obj.content ?? "");
      const contentEst = estimateTranscriptTextTokens(contentStr).tokens;
      const asstEst = contentEst + thinkEst;
      rawCat.assistant += asstEst;
      if (asstEst >= 800) {
        const text = typeof obj.content === "string" ? obj.content : "";
        pushActiveHog({
          id: `a-${i}`,
          category: "assistant",
          toolName: null,
          label: truncateLabel(text || `助手回复 #${requests}`, 48),
          tokens: asstEst,
          step: requests,
        });
      }

      const toolCalls = Array.isArray(obj.tool_calls) ? obj.tool_calls : [];
      for (const tc of toolCalls) {
        if (!tc || typeof tc !== "object") continue;
        const rec = tc as Record<string, unknown>;
        const rawName = String(rec.name ?? rec.tool_name ?? "");
        const nameLower = rawName.toLowerCase();
        const tcTok = estimateTokensFromValue(rec);
        rawCat.tool_io += tcTok;
        if (nameLower.startsWith("mcp_") || nameLower.includes("__")) sawMcpTool = true;
        if (nameLower.includes("subagent") || nameLower === "send_message" || nameLower === "swarm") {
          sawSubagentTool = true;
        }
        const parsedArgs = normalizeToolArgs(rec.args ?? rec.arguments ?? rec.input);
        const shortName = rawName.replace(/^default_api:/, "");
        const lbl = summarizeAntigravityToolLabel(shortName, parsedArgs);
        const meta: AntigravityPendingTool = { name: shortName, label: lbl, startedTs: ts, callTokens: tcTok };
        pendingToolQueue.push(meta);
        const callId = typeof rec.id === "string" ? rec.id : typeof rec.call_id === "string" ? rec.call_id : null;
        if (callId) pendingTools.set(callId, meta);
      }

      const reqContext = cacheRead + inTok + outTok;
      if (reqContext > 0) {
        const isCompaction = isCompactionDrop(prevContext, reqContext);
        if (isCompaction) {
          const live = {
            tool: Math.max(0, rawCat.tool_io),
            assistant: Math.max(0, rawCat.assistant - asstEst),
            user: Math.max(0, rawCat.user),
          };
          applyCompactionDecay(
            live,
            reqContext,
            fixedOverheadBaseline,
            { tool: 0, assistant: asstEst, user: 0 },
            false,
          );
          rawCat.tool_io = live.tool;
          rawCat.assistant = live.assistant;
          rawCat.user = live.user;
          activeHogs = activeHogs.slice(-2);
        }
        latestContextTokens = reqContext;
        const delta = prevContext > 0 ? reqContext - prevContext : reqContext;
        prevContext = reqContext;
        const split = buildAnchoredSplit(
          rawCat.tool_io,
          rawCat.assistant,
          rawCat.user,
          fixedOverheadBaseline,
          reqContext,
        );
        trend.push({
          step: requests,
          totalTokens: reqContext,
          deltaTokens: delta,
          cacheHitPct: computeCacheHitPct(cacheRead, inTok),
          timestamp: typeof obj.created_at === "string" ? obj.created_at : null,
          toolTokens: split.tool,
          assistantTokens: split.assistant,
          userTokens: split.user,
          overheadTokens: split.overhead,
          turnIndex: Math.max(1, turns),
          isCompaction,
        });
      }

      if (ts !== null && outTok >= 15) {
        pendingSpeed = {
          ts,
          outTok,
          toolCount: toolCalls.length,
          firstToolTs: null,
        };
      }
      return;
    }

    if (src === "TOOL" || type === "GENERIC") {
      const contentStr = typeof obj.content === "string" ? obj.content : JSON.stringify(obj.content ?? obj);
      const tok = estimateTranscriptTextTokens(contentStr).tokens;
      rawCat.tool_io += tok;
      const callId = typeof obj.call_id === "string" ? obj.call_id : typeof obj.tool_call_id === "string" ? obj.tool_call_id : null;
      const matched = (callId ? pendingTools.get(callId) : null) ?? pendingToolQueue.shift() ?? null;
      if (callId && matched) {
        pendingTools.delete(callId);
      }
      const directToolName =
        (typeof obj.tool_name === "string" && obj.tool_name) ||
        (typeof obj.name === "string" && obj.name) ||
        matched?.name ||
        "tool";
      const totalTok = tok + (matched?.callTokens ?? 0);
      if (totalTok >= 500 && (matched || src === "TOOL" || typeof obj.tool_name === "string")) {
        pushActiveHog({
          id: `t-${i}`,
          category: "tool_io",
          toolName: directToolName.replace(/^default_api:/, ""),
          label: matched?.label || directToolName.replace(/^default_api:/, ""),
          tokens: totalTok,
          step: Math.max(1, requests),
        });
      }
    }
  });
  if (!readOk) return null;
  finalizePendingSpeed(true);

  rawCat.system_prompt = Math.max(rawCat.system_prompt, 4_800);
  rawCat.builtin_tools = 8_900;
  rawCat.subagents = sawSubagentTool ? 3_200 : 2_200;
  rawCat.skills = Math.max(configBaseline.skillsTokens, 1_800);
  rawCat.rules = configBaseline.rulesTokens;
  rawCat.mcp = sawMcpTool ? configBaseline.mcpTokens + 800 : configBaseline.mcpTokens;
  rawCat.plugins = configBaseline.pluginsTokens;

  const categories = normalizeCategories(
    rawCat,
    { tool_io: true, assistant: true, user: true, skills: true, rules: true },
    latestContextTokens,
  );

  const totalTokens = cacheReadTokens + uncachedInputTokens + outputTokens;
  const toolsAndContextTokens = categories
    .filter((c) => c.key !== "assistant" && c.key !== "user" && c.key !== "messages")
    .reduce((acc, c) => acc + c.tokens, 0);
  const rulesAndSkillsTokens = categories
    .filter((c) => c.key === "rules" || c.key === "skills")
    .reduce((acc, c) => acc + c.tokens, 0);

  const speedSummary = summarizeSpeedSamples(speedSamples, observedToolMs);
  const topHogs: ContextHogSummary[] = activeHogs
    .sort((a, b) => b.tokens - a.tokens)
    .slice(0, 3)
    .map((h) => ({
      ...h,
      pct: latestContextTokens > 0 ? Math.round((h.tokens / latestContextTokens) * 1000) / 10 : 0,
    }));

  const fullCompactions = summarizeTrendCompactions(trend);

  const parsed: ParsedSessionLog = {
    provider: "antigravity",
    logPath: filePath,
    modelId,
    totalTokens,
    cacheReadTokens,
    uncachedInputTokens,
    cacheWriteTokens: 0,
    outputTokens,
    thinkingTokens,
    cacheHitRatePct: computeCacheHitPct(cacheReadTokens, uncachedInputTokens),
    latestContextTokens,
    reportedContextWindow: null,
    turns: Math.max(turns, requests > 0 ? 1 : 0),
    steps,
    requests,
    toolsAndContextTokens,
    rulesAndSkillsTokens,
    precisionMode: "host_log",
    categories,
    trend: trend.slice(-40),
    estimatedTurnsRemaining: null,
    avgGrowthPerTurn: null,
    lastStepDeltaTokens: trend.length > 0 ? (trend[trend.length - 1]?.deltaTokens ?? 0) : 0,
    compactionCount: fullCompactions.compactionCount,
    lastCompactionDropPct: fullCompactions.lastCompactionDropPct,
    topHogs,
    ...speedSummary,
  };

  if (epoch === cacheEpoch) {
    setBoundedCache(
      parsedCache,
      parsedCacheKey,
      { mtimeMs: st.mtimeMs, size: st.size, parsed },
      MAX_PARSED_CACHE_ENTRIES,
    );
  }
  return parsed;
}

export async function readAntigravitySession(hint: AgentMatchHint): Promise<ParsedSessionLog | null> {
  const transcriptPath = await resolveAntigravityTranscriptPath(hint);
  if (!transcriptPath) return null;
  return parseAntigravityTranscript(transcriptPath, hint.cwd);
}
