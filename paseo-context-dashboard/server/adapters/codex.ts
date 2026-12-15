import { promises as fs } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import {
  isCompactionDrop,
  type CategoryKey,
  type ContextHogSummary,
  type ContextTrendPoint,
  type QuotaSnapshot,
  type QuotaWindowItem,
} from "../../shared/contracts.js";
import {
  applyCompactionDecay,
  buildAnchoredSplit,
  computeCacheHitPct,
  emptyRawCategories,
  estimateTokensFromText,
  estimateTokensFromValue,
  extractCodexSessionMetaId,
  extractFileOpHint,
  extractFirstJsonCwd,
  extractFirstJsonTimestampMs,
  extractShellCommandHint,
  iterateJsonlLines,
  looksLikeSessionUuid,
  normalizeCategories,
  normalizeCwd,
  normalizeTitleHint,
  parseIsoMs,
  safeReadHead,
  safeStat,
  sanitizeTokPerSec,
  setBoundedCache,
  shortFileName,
  summarizeSpeedSamples,
  truncateLabel,
  type AgentMatchHint,
  type ParsedSessionLog,
  type SpeedSample,
} from "./common.js";

const MAX_PARSED_CACHE_ENTRIES = 128;
const DIR_LIST_TTL_MS = 20_000;
const DIRECT_MISS_REFRESH_COOLDOWN_MS = 2_500;
const FALLBACK_PATH_TTL_MS = 10_000;
const NEGATIVE_PATH_TTL_MS = 5_000;
const MAX_ACTIVE_HOGS = 32;
const KEEP_TOP_HOGS = 14;

const parsedCache = new Map<string, { mtimeMs: number; size: number; parsed: ParsedSessionLog }>();

interface CodexFileEntry {
  path: string;
  mtimeMs: number;
}
let codexFilesCache: { at: number; files: CodexFileEntry[] } | null = null;
let codexFilesInFlight: Promise<CodexFileEntry[]> | null = null;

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

export function evictCodexAgentCache(
  agentId: string,
  options?: { invalidateParsedFile?: boolean },
): void {
  const existing = agentPathCache.get(agentId);
  agentPathCache.delete(agentId);
  if (options?.invalidateParsedFile && existing?.path) {
    parsedCache.delete(existing.path);
  }
}

export function invalidateCodexPathCaches(): void {
  codexFilesCache = null;
  agentPathCache.clear();
  parsedCache.clear();
}

function codexHomeDir(): string {
  return process.env.CODEX_HOME || join(homedir(), ".codex");
}

async function collectJsonlRecursive(rootDirs: readonly string[], out: CodexFileEntry[]): Promise<void> {
  const dirQueue: string[] = [...rootDirs];
  const filePaths: string[] = [];

  while (dirQueue.length > 0) {
    const batch = dirQueue.splice(0, 8);
    await Promise.all(
      batch.map(async (dir) => {
        let entries;
        try {
          entries = await fs.readdir(dir, { withFileTypes: true });
        } catch {
          return;
        }
        for (const entry of entries) {
          const full = join(dir, entry.name);
          if (entry.isDirectory()) {
            dirQueue.push(full);
          } else if (entry.isFile() && entry.name.endsWith(".jsonl")) {
            filePaths.push(full);
          }
        }
      }),
    );
  }

  const CONCURRENCY = 8;
  let cursor = 0;
  const workers = Array.from({ length: Math.min(CONCURRENCY, filePaths.length) }, async () => {
    while (cursor < filePaths.length) {
      const full = filePaths[cursor++]!;
      const st = await safeStat(full);
      if (st) out.push({ path: full, mtimeMs: st.mtimeMs });
    }
  });
  await Promise.all(workers);
}

async function listCodexRolloutFiles(force = false): Promise<CodexFileEntry[]> {
  const now = Date.now();
  if (!force && codexFilesCache && now - codexFilesCache.at < DIR_LIST_TTL_MS) {
    return codexFilesCache.files;
  }
  if (!force && codexFilesInFlight) {
    return codexFilesInFlight;
  }

  const job = (async (): Promise<CodexFileEntry[]> => {
    const home = codexHomeDir();
    const out: CodexFileEntry[] = [];
    await collectJsonlRecursive([join(home, "sessions"), join(home, "archived_sessions")], out);
    out.sort((a, b) => b.mtimeMs - a.mtimeMs);
    codexFilesCache = { at: Date.now(), files: out };
    return out;
  })();

  codexFilesInFlight = job;
  try {
    return await job;
  } finally {
    if (codexFilesInFlight === job) codexFilesInFlight = null;
  }
}

export async function resolveCodexSessionPath(hint: AgentMatchHint): Promise<string | null> {
  const sessionKey = `${hint.sessionId ?? ""}|${hint.nativeHandle ?? ""}`;
  const now = Date.now();
  const cached = agentPathCache.get(hint.agentId);
  if (cached && cached.sessionKey === sessionKey) {
    if (cached.path) {
      if (cached.exact) {
        if (await safeStat(cached.path)) {
          return cached.path;
        }
        agentPathCache.delete(hint.agentId);
      } else if (
        cached.updatedAt === hint.updatedAt &&
        now - cached.checkedAtMs < FALLBACK_PATH_TTL_MS
      ) {
        if (!isPathOwnedByOtherAgent(cached.path, hint.agentId) && (await safeStat(cached.path))) {
          return cached.path;
        }
        agentPathCache.delete(hint.agentId);
      }
    } else if (
      cached.updatedAt === hint.updatedAt &&
      now - cached.checkedAtMs < NEGATIVE_PATH_TTL_MS
    ) {
      return null;
    }
  }

  const directIds = [hint.sessionId, hint.nativeHandle].filter(
    (v): v is string => typeof v === "string" && v.trim().length >= 6,
  );
  const hasAuthoritativeId =
    Boolean(hint.sessionId?.trim()) || looksLikeSessionUuid(hint.nativeHandle);

  // Fast path: check cached path list and likely YYYY/MM/DD date folders BEFORE full recursive scan.
  if (directIds.length > 0) {
    if (codexFilesCache) {
      for (const sid of directIds) {
        const match = codexFilesCache.files.find((f) => basename(f.path).includes(sid));
        if (match && (await safeStat(match.path))) {
          setBoundedCache(
            agentPathCache,
            hint.agentId,
            { path: match.path, exact: true, checkedAtMs: Date.now(), sessionKey, updatedAt: hint.updatedAt },
            256,
          );
          return match.path;
        }
      }
    }

    const home = codexHomeDir();
    const sessionsRoot = join(home, "sessions");
    const probeDirs = new Set<string>();
    const addDateDirs = (ms: number | null) => {
      if (ms === null || !Number.isFinite(ms)) return;
      const d = new Date(ms);
      const ly = String(d.getFullYear());
      const lm = String(d.getMonth() + 1).padStart(2, "0");
      const ld = String(d.getDate()).padStart(2, "0");
      probeDirs.add(join(sessionsRoot, ly, lm, ld));
      const uy = String(d.getUTCFullYear());
      const um = String(d.getUTCMonth() + 1).padStart(2, "0");
      const ud = String(d.getUTCDate()).padStart(2, "0");
      probeDirs.add(join(sessionsRoot, uy, um, ud));
    };
    addDateDirs(parseIsoMs(hint.createdAt));
    addDateDirs(parseIsoMs(hint.updatedAt));
    addDateDirs(now);
    probeDirs.add(join(home, "archived_sessions"));

    for (const dir of probeDirs) {
      let names: string[] = [];
      try {
        names = await fs.readdir(dir);
      } catch {
        continue;
      }
      for (const sid of directIds) {
        const hit = names.find((name) => name.endsWith(".jsonl") && name.includes(sid));
        if (hit) {
          const fullPath = join(dir, hit);
          setBoundedCache(
            agentPathCache,
            hint.agentId,
            { path: fullPath, exact: true, checkedAtMs: Date.now(), sessionKey, updatedAt: hint.updatedAt },
            256,
          );
          return fullPath;
        }
      }
    }
  }

  let files = await listCodexRolloutFiles(false);

  const findDirectMatch = (list: readonly CodexFileEntry[]): CodexFileEntry | undefined => {
    for (const sid of directIds) {
      const match = list.find((f) => basename(f.path).includes(sid));
      if (match) return match;
    }
    return undefined;
  };

  let directMatch = findDirectMatch(files);
  if (
    !directMatch &&
    directIds.length > 0 &&
    (!codexFilesCache || Date.now() - codexFilesCache.at > DIRECT_MISS_REFRESH_COOLDOWN_MS)
  ) {
    files = await listCodexRolloutFiles(true);
    directMatch = findDirectMatch(files);
  }
  if (directMatch) {
    setBoundedCache(
      agentPathCache,
      hint.agentId,
      { path: directMatch.path, exact: true, checkedAtMs: Date.now(), sessionKey, updatedAt: hint.updatedAt },
      256,
    );
    return directMatch.path;
  }

  // If we have an authoritative session ID, check recent files' session_meta.id directly before giving up,
  // and NEVER misbind to an unrelated rollout with a different session_meta.id.
  if (hasAuthoritativeId) {
    const directIdSet = new Set(directIds);
    const targetUpdated = parseIsoMs(hint.updatedAt) ?? Date.now();
    for (const file of files.slice(0, 12)) {
      if (Math.abs(file.mtimeMs - targetUpdated) > 6 * 3600_000) continue;
      const head = (await safeReadHead(file.path, 4_096)) ?? "";
      const metaId = extractCodexSessionMetaId(head);
      if (metaId && directIdSet.has(metaId)) {
        setBoundedCache(
          agentPathCache,
          hint.agentId,
          { path: file.path, exact: true, checkedAtMs: Date.now(), sessionKey, updatedAt: hint.updatedAt },
          256,
        );
        return file.path;
      }
    }
    setBoundedCache(
      agentPathCache,
      hint.agentId,
      { path: null, exact: false, checkedAtMs: Date.now(), sessionKey, updatedAt: hint.updatedAt },
      256,
    );
    return null;
  }

  const targetCwd = normalizeCwd(hint.cwd);
  if (files.length === 0 || !targetCwd) {
    setBoundedCache(
      agentPathCache,
      hint.agentId,
      { path: null, exact: false, checkedAtMs: Date.now(), sessionKey, updatedAt: hint.updatedAt },
      256,
    );
    return null;
  }

  const parsedUpdated = parseIsoMs(hint.updatedAt);
  const targetUpdated = parsedUpdated ?? Date.now();
  const targetCreated = parseIsoMs(hint.createdAt) ?? targetUpdated;
  const hasLaterUpdatedAt = parsedUpdated !== null && parsedUpdated > targetCreated + 2 * 60_000;
  const titleHint = normalizeTitleHint(hint.title);

  interface ScoredCandidate {
    path: string;
    titleMatch: boolean;
    createdDiff: number | null;
    mtimeDiff: number;
  }
  const matchedCandidates: ScoredCandidate[] = [];

  for (const file of files.slice(0, 20)) {
    if (isPathOwnedByOtherAgent(file.path, hint.agentId)) continue;
    const mtimeDiff = Math.abs(file.mtimeMs - targetUpdated);
    if (mtimeDiff > 30 * 60_000) continue;

    const head = (await safeReadHead(file.path, 16_384)) ?? "";
    if (!head || extractFirstJsonCwd(head) !== targetCwd) continue;

    const fileCreated = extractFirstJsonTimestampMs(head);
    const createdDiff = fileCreated !== null ? Math.abs(fileCreated - targetCreated) : null;
    const updatedDiff =
      fileCreated !== null && hasLaterUpdatedAt ? Math.abs(fileCreated - targetUpdated) : null;
    if (fileCreated !== null && fileCreated < targetCreated - 2 * 60_000) continue;

    const createdNearStart = createdDiff !== null && createdDiff <= 2 * 60_000;
    const createdNearSwitch = updatedDiff !== null && updatedDiff <= 2 * 60_000;
    const effectiveCreatedDiff = createdNearStart
      ? createdDiff
      : createdNearSwitch
        ? updatedDiff
        : createdDiff;
    const titleMatch = Boolean(titleHint && head.includes(titleHint));
    if (titleMatch || ((createdNearStart || createdNearSwitch) && mtimeDiff <= 5 * 60_000)) {
      matchedCandidates.push({
        path: file.path,
        titleMatch,
        createdDiff: effectiveCreatedDiff,
        mtimeDiff,
      });
    }
  }

  matchedCandidates.sort((a, b) => {
    if (a.titleMatch !== b.titleMatch) return a.titleMatch ? -1 : 1;
    const ca = a.createdDiff ?? Number.MAX_SAFE_INTEGER;
    const cb = b.createdDiff ?? Number.MAX_SAFE_INTEGER;
    if (ca !== cb) return ca - cb;
    return a.mtimeDiff - b.mtimeDiff;
  });

  let chosenPath: string | null = null;
  const best = matchedCandidates[0];
  if (best) {
    const second = matchedCandidates[1];
    const ambiguous =
      !best.titleMatch &&
      second !== undefined &&
      Math.abs((second.createdDiff ?? 0) - (best.createdDiff ?? 0)) < 30_000;
    if (!ambiguous) {
      chosenPath = best.path;
    }
  }

  setBoundedCache(
    agentPathCache,
    hint.agentId,
    { path: chosenPath, exact: false, checkedAtMs: Date.now(), sessionKey, updatedAt: hint.updatedAt },
    256,
  );
  return chosenPath;
}

function toneForUsed(usedPct: number | null): "default" | "ok" | "warning" | "danger" {
  if (usedPct === null) return "default";
  if (usedPct >= 90) return "danger";
  if (usedPct >= 70) return "warning";
  return "ok";
}

function parseCodexRateLimits(
  raw: Record<string, unknown>,
  observedAt: string | null,
): Partial<QuotaSnapshot> | null {
  const primary = raw.primary as { used_percent?: number; window_minutes?: number; resets_at?: number } | null | undefined;
  const secondary = raw.secondary as { used_percent?: number; window_minutes?: number; resets_at?: number } | null | undefined;
  if (!primary && !secondary) return null;

  const windows: QuotaWindowItem[] = [];
  const fiveUsed = typeof primary?.used_percent === "number" ? Math.round(primary.used_percent * 10) / 10 : null;
  const fiveRem = fiveUsed !== null ? Math.max(0, Math.round((100 - fiveUsed) * 10) / 10) : null;
  const fiveReset =
    typeof primary?.resets_at === "number" ? new Date(primary.resets_at * 1000).toISOString() : null;

  if (fiveUsed !== null) {
    windows.push({
      id: "five_hour",
      label: "5h 窗口",
      shortLabel: "5h",
      usedPct: fiveUsed,
      remainingPct: fiveRem,
      resetsAt: fiveReset,
      tone: toneForUsed(fiveUsed),
    });
  }

  const wkUsed = typeof secondary?.used_percent === "number" ? Math.round(secondary.used_percent * 10) / 10 : null;
  const wkRem = wkUsed !== null ? Math.max(0, Math.round((100 - wkUsed) * 10) / 10) : null;
  const wkReset =
    typeof secondary?.resets_at === "number" ? new Date(secondary.resets_at * 1000).toISOString() : null;

  if (wkUsed !== null) {
    windows.push({
      id: "weekly",
      label: "周额度",
      shortLabel: "周",
      usedPct: wkUsed,
      remainingPct: wkRem,
      resetsAt: wkReset,
      tone: toneForUsed(wkUsed),
    });
  }

  return {
    available: windows.length > 0,
    providerId: "codex",
    providerLabel: "Codex",
    planLabel: typeof raw.plan_type === "string" ? raw.plan_type : null,
    fiveHourUsedPct: fiveUsed,
    fiveHourRemainingPct: fiveRem,
    fiveHourResetsAt: fiveReset,
    weeklyUsedPct: wkUsed,
    weeklyRemainingPct: wkRem,
    weeklyResetsAt: wkReset,
    windows,
    observedAt,
  };
}

export async function parseCodexSessionFile(filePath: string): Promise<ParsedSessionLog | null> {
  const st = await safeStat(filePath);
  if (!st) return null;

  const cached = parsedCache.get(filePath);
  if (cached && cached.mtimeMs === st.mtimeMs && cached.size === st.size) {
    return cached.parsed;
  }

  let modelId: string | null = null;
  let reportedContextWindow: number | null = null;
  // Separate accumulators prevent token_count cumulative snapshots from ever being summed with token_usage_record events.
  let recordInput = 0;
  let recordCached = 0;
  let recordCacheWrite = 0;
  let recordOutput = 0;
  let recordReasoning = 0;
  let recordRequests = 0;

  let fallbackTotalUsage: {
    input: number;
    cached: number;
    cacheWrite: number;
    output: number;
    reasoning: number;
  } | null = null;
  let prevCumInput = 0;
  let prevCumOutput = 0;
  let tokenCountRequests = 0;

  let latestContextTokens = 0;
  let turns = 0;
  let steps = 0;
  let observedToolMs = 0;

  let embeddedQuota: Partial<QuotaSnapshot> | null = null;

  const recordTrend: ContextTrendPoint[] = [];
  const tokenCountTrend: ContextTrendPoint[] = [];
  const speedSamples: SpeedSample[] = [];
  let prevRecordContext = 0;
  let prevTokenCountContext = 0;
  const seenResponseIds = new Set<string>();
  const rawCat: Record<CategoryKey, number> = emptyRawCategories();

  const callMetaById = new Map<string, { name: string; label: string; ts: number | null }>();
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

  let pendingTurnOutFromRecords = 0;
  let pendingTurnOutFromCounts = 0;
  const fileMtimeIso = new Date(st.mtimeMs).toISOString();

  try {
  for await (const line of iterateJsonlLines(filePath)) {
    if (!line.trim()) continue;
    let obj: Record<string, unknown>;
    try {
      obj = JSON.parse(line) as Record<string, unknown>;
    } catch {
      continue;
    }

    steps += 1;
    const type = typeof obj.type === "string" ? obj.type : "";
    const payload = (obj.payload ?? {}) as Record<string, unknown>;
    const tsMs = parseIsoMs(obj.timestamp);
    const tsIso = typeof obj.timestamp === "string" ? obj.timestamp : null;

    if (type === "session_meta") {
      const baseInstr = payload.base_instructions as { text?: string; provenance?: { model?: string } } | undefined;
      if (baseInstr?.text) rawCat.system_prompt += estimateTokensFromText(baseInstr.text);
      if (baseInstr?.provenance?.model) modelId = baseInstr.provenance.model;
      continue;
    }

    if (type === "turn_context") {
      if (typeof payload.model === "string" && payload.model) modelId = payload.model;
      continue;
    }

    if (type === "token_usage_record") {
      const u = payload.usage as Record<string, number> | undefined;
      if (!u) continue;
      const inTok = u.input_tokens ?? 0;
      const cached = u.cached_input_tokens ?? 0;
      const cacheWrite = u.cache_write_input_tokens ?? 0;
      const outTok = u.output_tokens ?? 0;
      const reasonTok = u.reasoning_output_tokens ?? 0;

      const respId =
        typeof payload.response_id === "string" && payload.response_id.trim()
          ? payload.response_id.trim()
          : `${tsIso ?? steps}|${inTok}|${cached}|${cacheWrite}|${outTok}`;
      if (seenResponseIds.has(respId)) continue;
      seenResponseIds.add(respId);

      recordRequests += 1;
      const uncachedPure = Math.max(0, Math.max(0, inTok - cached) - cacheWrite);
      recordInput += uncachedPure;
      recordCached += cached;
      recordCacheWrite += cacheWrite;
      recordOutput += outTok;
      recordReasoning += reasonTok;
      pendingTurnOutFromRecords += outTok;

      const reqCtx = inTok + outTok;
      if (reqCtx > 0) {
        const isCompaction = isCompactionDrop(prevRecordContext, reqCtx);
        const overheadSnap =
          Math.max(rawCat.system_prompt, 3_800) +
          Math.max(rawCat.builtin_tools, 6_500) +
          rawCat.mcp +
          rawCat.rules +
          rawCat.skills;
        if (isCompaction) {
          const live = { tool: rawCat.tool_io, assistant: rawCat.assistant, user: rawCat.user };
          applyCompactionDecay(live, reqCtx, overheadSnap, { tool: 0, assistant: 0, user: 0 }, false);
          rawCat.tool_io = live.tool;
          rawCat.assistant = live.assistant;
          rawCat.user = live.user;
          activeHogs = activeHogs.slice(-2);
        }
        latestContextTokens = reqCtx;
        const delta = prevRecordContext > 0 ? reqCtx - prevRecordContext : reqCtx;
        prevRecordContext = reqCtx;
        const split = buildAnchoredSplit(
          rawCat.tool_io,
          rawCat.assistant,
          rawCat.user,
          overheadSnap,
          reqCtx,
        );
        recordTrend.push({
          step: recordRequests,
          totalTokens: reqCtx,
          deltaTokens: delta,
          cacheHitPct: computeCacheHitPct(cached, uncachedPure, cacheWrite),
          timestamp: tsIso,
          toolTokens: split.tool,
          assistantTokens: split.assistant,
          userTokens: split.user,
          overheadTokens: split.overhead,
          turnIndex: Math.max(1, turns),
          isCompaction,
        });
      }
      continue;
    }

    if (type === "event_msg") {
      const pType = String(payload.type ?? "");
      if (pType === "task_started") {
        turns += 1;
        pendingTurnOutFromRecords = 0;
        pendingTurnOutFromCounts = 0;
        if (typeof payload.model_context_window === "number") {
          reportedContextWindow = payload.model_context_window;
        }
      } else if (pType === "token_count") {
        const info = payload.info as Record<string, unknown> | undefined;
        if (typeof info?.model_context_window === "number") {
          reportedContextWindow = info.model_context_window;
        }
        const total = info?.total_token_usage as Record<string, number> | undefined;
        const last = info?.last_token_usage as Record<string, number> | undefined;
        if (total) {
          const cumIn = total.input_tokens ?? 0;
          const cumCached = total.cached_input_tokens ?? 0;
          const cumCacheWrite = total.cache_write_input_tokens ?? 0;
          const cumOut = total.output_tokens ?? 0;
          const cumReason = total.reasoning_output_tokens ?? 0;

          // Keep the latest monotonically non-decreasing cumulative total snapshot (never added twice).
          if (
            !fallbackTotalUsage ||
            cumIn + cumOut >= fallbackTotalUsage.input + fallbackTotalUsage.cached + fallbackTotalUsage.cacheWrite + fallbackTotalUsage.output
          ) {
            fallbackTotalUsage = {
              input: Math.max(0, Math.max(0, cumIn - cumCached) - cumCacheWrite),
              cached: cumCached,
              cacheWrite: cumCacheWrite,
              output: cumOut,
              reasoning: cumReason,
            };
          }

          // Deduplicate repeated identical token_count frames: only advance step metrics when cumulative counters grow.
          const advanced = cumIn > prevCumInput || cumOut > prevCumOutput;
          if (advanced) {
            const deltaOut = Math.max(0, cumOut - prevCumOutput);
            prevCumInput = Math.max(prevCumInput, cumIn);
            prevCumOutput = Math.max(prevCumOutput, cumOut);
            tokenCountRequests += 1;
            pendingTurnOutFromCounts += deltaOut;

            if (last) {
              const lastIn = last.input_tokens ?? 0;
              const lastCached = last.cached_input_tokens ?? 0;
              const lastCacheWrite = last.cache_write_input_tokens ?? 0;
              const lastOut = last.output_tokens ?? 0;
              const lastUncachedPure = Math.max(0, Math.max(0, lastIn - lastCached) - lastCacheWrite);
              const lastCtx = lastIn + lastOut;
              if (lastCtx > 0) {
                if (recordRequests === 0) {
                  latestContextTokens = lastCtx;
                }
                const isCompaction = isCompactionDrop(prevTokenCountContext, lastCtx);
                const overheadSnap =
                  Math.max(rawCat.system_prompt, 3_800) +
                  Math.max(rawCat.builtin_tools, 6_500) +
                  rawCat.mcp +
                  rawCat.rules +
                  rawCat.skills;
                if (isCompaction && recordRequests === 0) {
                  const live = { tool: rawCat.tool_io, assistant: rawCat.assistant, user: rawCat.user };
                  applyCompactionDecay(live, lastCtx, overheadSnap, { tool: 0, assistant: 0, user: 0 }, false);
                  rawCat.tool_io = live.tool;
                  rawCat.assistant = live.assistant;
                  rawCat.user = live.user;
                  activeHogs = activeHogs.slice(-2);
                }
                const delta = prevTokenCountContext > 0 ? lastCtx - prevTokenCountContext : lastCtx;
                prevTokenCountContext = lastCtx;
                const split = buildAnchoredSplit(
                  rawCat.tool_io,
                  rawCat.assistant,
                  rawCat.user,
                  overheadSnap,
                  lastCtx,
                );
                tokenCountTrend.push({
                  step: tokenCountRequests,
                  totalTokens: lastCtx,
                  deltaTokens: delta,
                  cacheHitPct: computeCacheHitPct(lastCached, lastUncachedPure, lastCacheWrite),
                  timestamp: tsIso,
                  toolTokens: split.tool,
                  assistantTokens: split.assistant,
                  userTokens: split.user,
                  overheadTokens: split.overhead,
                  turnIndex: Math.max(1, turns),
                  isCompaction,
                });
              }
            }
          }
        } else if (last) {
          const lastCtx = (last.input_tokens ?? 0) + (last.output_tokens ?? 0);
          if (lastCtx > 0 && recordRequests === 0) latestContextTokens = lastCtx;
        }
        if (payload.rate_limits && typeof payload.rate_limits === "object") {
          embeddedQuota = parseCodexRateLimits(
            payload.rate_limits as Record<string, unknown>,
            tsIso ?? fileMtimeIso,
          );
        }
      } else if (pType === "task_complete") {
        const durMs = typeof payload.duration_ms === "number" ? payload.duration_ms : null;
        const ttftMs = typeof payload.time_to_first_token_ms === "number" ? payload.time_to_first_token_ms : null;
        const turnOut = recordRequests > 0 ? pendingTurnOutFromRecords : pendingTurnOutFromCounts;
        if (durMs && durMs >= 400 && turnOut >= 15) {
          const decodeMs = Math.max(350, durMs - (ttftMs ?? 0));
          const decodeSpeed = sanitizeTokPerSec(turnOut / (decodeMs / 1000));
          const e2eSpeed = sanitizeTokPerSec(turnOut / (durMs / 1000));
          if (decodeSpeed !== null && e2eSpeed !== null) {
            speedSamples.push({
              decodeTokPerSec: decodeSpeed,
              e2eTokPerSec: e2eSpeed,
              ttftMs,
              decodeMs,
              wallMs: durMs,
              outputTokens: turnOut,
            });
          }
        }
      } else if (pType === "thread_settings_applied") {
        const settings = payload.thread_settings as Record<string, unknown> | undefined;
        if (typeof settings?.model === "string" && settings.model) modelId = settings.model;
      }
      continue;
    }

    if (type === "response_item") {
      const pType = String(payload.type ?? "");
      if (pType === "additional_tools") {
        rawCat.builtin_tools += estimateTokensFromValue(payload.tools);
      } else if (pType === "message") {
        const role = String(payload.role ?? "");
        const tok = estimateTokensFromValue(payload.content);
        if (role === "developer" || role === "system") {
          const text = JSON.stringify(payload.content ?? "");
          if (text.includes("mcp__")) rawCat.mcp += tok;
          else if (text.includes("AGENTS.md")) rawCat.rules += tok;
          else if (text.includes("SKILL.md")) rawCat.skills += tok;
          else rawCat.system_prompt += tok;
        } else if (role === "user") {
          rawCat.user += tok;
          if (tok >= 400) {
            pushActiveHog({
              id: `u-${steps}`,
              category: "user",
              toolName: null,
              label: truncateLabel(typeof payload.content === "string" ? payload.content : `用户消息 #${Math.max(1, turns)}`, 48),
              tokens: tok,
              step: Math.max(1, recordRequests || tokenCountRequests),
            });
          }
        } else {
          rawCat.assistant += tok;
          if (tok >= 800) {
            pushActiveHog({
              id: `a-${steps}`,
              category: "assistant",
              toolName: null,
              label: truncateLabel(typeof payload.content === "string" ? payload.content : `助手回复 #${Math.max(1, recordRequests || tokenCountRequests)}`, 48),
              tokens: tok,
              step: Math.max(1, recordRequests || tokenCountRequests),
            });
          }
        }
      } else if (pType === "reasoning") {
        rawCat.assistant += estimateTokensFromValue(payload.summary ?? payload.content ?? payload);
      } else if (pType === "custom_tool_call" || pType === "function_call") {
        const tok = estimateTokensFromValue(payload);
        rawCat.tool_io += tok;
        const tName = typeof payload.name === "string" ? payload.name : "tool";
        let args: Record<string, unknown> | null = null;
        if (typeof payload.arguments === "string") {
          try {
            const parsed = JSON.parse(payload.arguments);
            if (parsed && typeof parsed === "object") args = parsed as Record<string, unknown>;
          } catch {
            // ignore
          }
        } else if (payload.input && typeof payload.input === "object") {
          args = payload.input as Record<string, unknown>;
        }
        const fileOp = extractFileOpHint(tName, args);
        const cmdOp = extractShellCommandHint(tName, args);
        const lbl = fileOp ? shortFileName(fileOp.path) : cmdOp ? truncateLabel(cmdOp.command, 48) : tName;
        const callId = typeof payload.call_id === "string" ? payload.call_id : "";
        if (callId) callMetaById.set(callId, { name: tName, label: lbl, ts: tsMs });
      } else if (pType === "custom_tool_call_output" || pType === "function_call_output") {
        const tok = estimateTokensFromValue(payload.output ?? payload);
        rawCat.tool_io += tok;
        const callId = typeof payload.call_id === "string" ? payload.call_id : "";
        const meta = callId ? callMetaById.get(callId) : undefined;
        if (tsMs !== null && meta?.ts !== null && meta?.ts !== undefined) {
          const dt = tsMs - meta.ts;
          if (dt >= 40 && dt <= 120_000) observedToolMs += dt;
        }
        if (tok >= 500) {
          pushActiveHog({
            id: `to-${steps}`,
            category: "tool_io",
            toolName: meta?.name ?? "tool",
            label: meta?.label ?? "tool_output",
            tokens: tok,
            step: Math.max(1, recordRequests || tokenCountRequests),
          });
        }
      }
    }
  }
  } catch {
    return null;
  }

  const useRecords = recordRequests > 0;
  const totalInput = useRecords ? recordInput : (fallbackTotalUsage?.input ?? 0);
  const totalCached = useRecords ? recordCached : (fallbackTotalUsage?.cached ?? 0);
  const totalCacheWrite = useRecords ? recordCacheWrite : (fallbackTotalUsage?.cacheWrite ?? 0);
  const totalOutput = useRecords ? recordOutput : (fallbackTotalUsage?.output ?? 0);
  const totalReasoning = useRecords ? recordReasoning : (fallbackTotalUsage?.reasoning ?? 0);
  const requests = useRecords ? recordRequests : tokenCountRequests;
  const trend = useRecords ? recordTrend : tokenCountTrend;

  if (rawCat.system_prompt < 1_000) rawCat.system_prompt = 3_800;
  if (rawCat.builtin_tools < 1_000) rawCat.builtin_tools = 6_500;

  const categories = normalizeCategories(
    rawCat,
    {
      tool_io: true,
      assistant: true,
      user: true,
      builtin_tools: rawCat.builtin_tools > 0,
      system_prompt: rawCat.system_prompt > 0,
      mcp: rawCat.mcp > 0,
      rules: rawCat.rules > 0,
      skills: rawCat.skills > 0,
    },
    latestContextTokens,
  );

  const totalTokens = totalCached + totalInput + totalCacheWrite + totalOutput;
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

  const parsed: ParsedSessionLog = {
    provider: "codex",
    logPath: filePath,
    modelId,
    totalTokens,
    cacheReadTokens: totalCached,
    uncachedInputTokens: totalInput,
    cacheWriteTokens: totalCacheWrite,
    outputTokens: totalOutput,
    thinkingTokens: totalReasoning,
    cacheHitRatePct: computeCacheHitPct(totalCached, totalInput, totalCacheWrite),
    latestContextTokens,
    reportedContextWindow,
    turns: Math.max(turns, requests > 0 ? 1 : 0),
    steps,
    requests: Math.max(requests, turns),
    toolsAndContextTokens,
    rulesAndSkillsTokens,
    precisionMode: "host_log",
    categories,
    trend: trend.slice(-40),
    estimatedTurnsRemaining: null,
    avgGrowthPerTurn: null,
    lastStepDeltaTokens: trend.length > 0 ? (trend[trend.length - 1]?.deltaTokens ?? 0) : 0,
    compactionCount: trend.filter((pt) => pt.isCompaction).length,
    lastCompactionDropPct: null,
    topHogs,
    ...speedSummary,
    embeddedQuota,
  };

  setBoundedCache(parsedCache, filePath, { mtimeMs: st.mtimeMs, size: st.size, parsed }, MAX_PARSED_CACHE_ENTRIES);
  return parsed;
}

export async function readCodexSession(hint: AgentMatchHint): Promise<ParsedSessionLog | null> {
  const path = await resolveCodexSessionPath(hint);
  if (!path) return null;
  return parseCodexSessionFile(path);
}
