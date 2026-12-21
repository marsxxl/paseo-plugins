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
  computeCacheHitPct,
  emptyRawCategories,
  estimateTokensFromText,
  estimateTokensFromValue,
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
  summarizeTrendCompactions,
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
const parsedInFlight = new Map<string, Promise<ParsedSessionLog | null>>();

interface ClaudeFileEntry {
  path: string;
  mtimeMs: number;
}
let claudeFilesCache: { at: number; files: ClaudeFileEntry[] } | null = null;
let claudeFilesInFlight: Promise<ClaudeFileEntry[]> | null = null;
let cacheEpoch = 0;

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

export function evictClaudeAgentCache(
  agentId: string,
  options?: { invalidateParsedFile?: boolean },
): void {
  const existing = agentPathCache.get(agentId);
  agentPathCache.delete(agentId);
  if (options?.invalidateParsedFile && existing?.path) {
    parsedCache.delete(existing.path);
  }
}

export function invalidateClaudePathCaches(): void {
  cacheEpoch += 1;
  claudeFilesCache = null;
  claudeFilesInFlight = null;
  agentPathCache.clear();
  parsedCache.clear();
  parsedInFlight.clear();
}

function claudeProjectsRoot(): string {
  const base = process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude");
  return join(base, "projects");
}

async function listClaudeJsonlFiles(force = false): Promise<ClaudeFileEntry[]> {
  const now = Date.now();
  if (!force && claudeFilesCache && now - claudeFilesCache.at < DIR_LIST_TTL_MS) {
    return claudeFilesCache.files;
  }
  if (!force && claudeFilesInFlight) {
    return claudeFilesInFlight;
  }

  const startEpoch = cacheEpoch;
  const job = (async (): Promise<ClaudeFileEntry[]> => {
    const root = claudeProjectsRoot();
    const results: ClaudeFileEntry[] = [];
    let projectDirs: string[] = [];
    try {
      projectDirs = await fs.readdir(root);
    } catch {
      if (startEpoch === cacheEpoch) {
        claudeFilesCache = { at: Date.now(), files: [] };
      }
      return [];
    }

    const CONCURRENCY = 8;
    let cursor = 0;
    const workers = Array.from({ length: Math.min(CONCURRENCY, projectDirs.length) }, async () => {
      while (cursor < projectDirs.length) {
        const dir = projectDirs[cursor++]!;
        const fullDir = join(root, dir);
        let files: string[] = [];
        try {
          files = await fs.readdir(fullDir);
        } catch {
          continue;
        }
        for (const f of files) {
          if (!f.endsWith(".jsonl")) continue;
          const p = join(fullDir, f);
          const st = await safeStat(p);
          if (st) results.push({ path: p, mtimeMs: st.mtimeMs });
        }
      }
    });
    await Promise.all(workers);

    results.sort((a, b) => b.mtimeMs - a.mtimeMs);
    if (startEpoch === cacheEpoch) {
      claudeFilesCache = { at: Date.now(), files: results };
    }
    return results;
  })();

  claudeFilesInFlight = job;
  try {
    return await job;
  } finally {
    if (claudeFilesInFlight === job) claudeFilesInFlight = null;
  }
}

export async function resolveClaudeSessionPath(hint: AgentMatchHint): Promise<string | null> {
  const startEpoch = cacheEpoch;
  const cacheAgentPath = (entry: AgentPathCacheEntry): void => {
    if (startEpoch !== cacheEpoch) return;
    setBoundedCache(agentPathCache, hint.agentId, entry, 256);
  };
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
    (v): v is string => typeof v === "string" && v.trim().length > 0,
  );
  const hasAuthoritativeId =
    Boolean(hint.sessionId?.trim()) || looksLikeSessionUuid(hint.nativeHandle);

  // Fast path: check cached path list and direct project-dir probes BEFORE full directory crawl.
  if (directIds.length > 0) {
    // 1. Check already-cached file list (even if TTL expired) with a single stat verification
    if (claudeFilesCache) {
      for (const sid of directIds) {
        const match = claudeFilesCache.files.find((f) => basename(f.path) === `${sid}.jsonl`);
        if (match && (await safeStat(match.path))) {
          cacheAgentPath({
            path: match.path,
            exact: true,
            checkedAtMs: Date.now(),
            sessionKey,
            updatedAt: hint.updatedAt,
          });
          return match.path;
        }
      }
    }

    const root = claudeProjectsRoot();
    // 2. Direct slug probe from hint.cwd (O(1) stat without listing any directory)
    const normCwd = normalizeCwd(hint.cwd);
    if (normCwd) {
      const slugs = new Set<string>([
        normCwd.replace(/\//g, "-"),
        normCwd.replace(/[^a-zA-Z0-9-]/g, "-"),
      ]);
      for (const slug of slugs) {
        for (const sid of directIds) {
          const directPath = join(root, slug, `${sid}.jsonl`);
          if (await safeStat(directPath)) {
            cacheAgentPath({
              path: directPath,
              exact: true,
              checkedAtMs: Date.now(),
              sessionKey,
              updatedAt: hint.updatedAt,
            });
            return directPath;
          }
        }
      }
    }

    // 3. Probe `<projectsRoot>/<dir>/<sid>.jsonl` across top-level project dirs (1 stat/dir, no nested readdir)
    try {
      const projectDirs = await fs.readdir(root);
      let foundDirect: string | null = null;
      const CONCURRENCY = 8;
      let cursor = 0;
      const workers = Array.from({ length: Math.min(CONCURRENCY, projectDirs.length) }, async () => {
        while (!foundDirect && cursor < projectDirs.length) {
          const dir = projectDirs[cursor++]!;
          for (const sid of directIds) {
            if (foundDirect) break;
            const candidate = join(root, dir, `${sid}.jsonl`);
            if (await safeStat(candidate)) {
              foundDirect = candidate;
              break;
            }
          }
        }
      });
      await Promise.all(workers);
      if (foundDirect) {
        cacheAgentPath({
          path: foundDirect,
          exact: true,
          checkedAtMs: Date.now(),
          sessionKey,
          updatedAt: hint.updatedAt,
        });
        return foundDirect;
      }
    } catch {
      // projects root absent
    }

    // If Paseo already gave us an authoritative Claude session ID and none of the project dirs
    // contain `<sid>.jsonl`, skip full directory crawl and NEVER misbind to an unrelated session.
    if (hasAuthoritativeId) {
      cacheAgentPath({
        path: null,
        exact: false,
        checkedAtMs: Date.now(),
        sessionKey,
        updatedAt: hint.updatedAt,
      });
      return null;
    }
  }

  let files = await listClaudeJsonlFiles(false);

  const findDirectMatch = (list: readonly ClaudeFileEntry[]): ClaudeFileEntry | undefined => {
    for (const sid of directIds) {
      const match = list.find((f) => basename(f.path) === `${sid}.jsonl`);
      if (match) return match;
    }
    return undefined;
  };

  let directMatch = findDirectMatch(files);
  if (!directMatch && directIds.length > 0 && (!claudeFilesCache || Date.now() - claudeFilesCache.at > DIRECT_MISS_REFRESH_COOLDOWN_MS)) {
    files = await listClaudeJsonlFiles(true);
    directMatch = findDirectMatch(files);
  }
  if (directMatch) {
    cacheAgentPath({
      path: directMatch.path,
      exact: true,
      checkedAtMs: Date.now(),
      sessionKey,
      updatedAt: hint.updatedAt,
    });
    return directMatch.path;
  }

  // If Paseo already gave us an authoritative Claude session ID and its JSONL file does not exist yet,
  // NEVER misbind to an unrelated session's file in the same workspace.
  if (hasAuthoritativeId || files.length === 0) {
    cacheAgentPath({
      path: null,
      exact: false,
      checkedAtMs: Date.now(),
      sessionKey,
      updatedAt: hint.updatedAt,
    });
    return null;
  }

  const targetCwd = normalizeCwd(hint.cwd);
  if (!targetCwd) {
    cacheAgentPath({
      path: null,
      exact: false,
      checkedAtMs: Date.now(),
      sessionKey,
      updatedAt: hint.updatedAt,
    });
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

    const head = (await safeReadHead(file.path, 8_192)) ?? "";
    if (!head || extractFirstJsonCwd(head) !== targetCwd) continue;

    const fileCreated = extractFirstJsonTimestampMs(head);
    const createdDiff = fileCreated !== null ? Math.abs(fileCreated - targetCreated) : null;
    const updatedDiff =
      fileCreated !== null && hasLaterUpdatedAt ? Math.abs(fileCreated - targetUpdated) : null;
    // Reject files that started well before this agent existed (prevents binding to an older session in the same repo)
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

  // Require unambiguous fallback match if relying purely on temporal proximity without title verification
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

  cacheAgentPath({
    path: chosenPath,
    exact: false,
    checkedAtMs: Date.now(),
    sessionKey,
    updatedAt: hint.updatedAt,
  });
  return chosenPath;
}

interface ClaudeUsageEntry {
  model: string | null;
  inputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  outputTokens: number;
  thinkingTokens: number;
  timestamp: string | null;
  durationMs: number | null;
  turnIndex: number;
  deltaTool: number;
  deltaAssistant: number;
  deltaUser: number;
  overheadRaw: number;
  hasCompactBoundaryBefore: boolean;
}

export async function parseClaudeSessionFile(filePath: string): Promise<ParsedSessionLog | null> {
  const startEpoch = cacheEpoch;
  const st = await safeStat(filePath);
  if (!st) return null;

  const cached = parsedCache.get(filePath);
  if (cached && cached.mtimeMs === st.mtimeMs && cached.size === st.size) {
    return cached.parsed;
  }

  const inFlightKey = `${startEpoch}\0${filePath}:${st.mtimeMs}:${st.size}`;
  const existingJob = parsedInFlight.get(inFlightKey);
  if (existingJob) {
    return existingJob;
  }

  const job = parseClaudeSessionFileUncached(filePath, st, startEpoch);
  parsedInFlight.set(inFlightKey, job);
  try {
    return await job;
  } finally {
    if (parsedInFlight.get(inFlightKey) === job) {
      parsedInFlight.delete(inFlightKey);
    }
  }
}

async function parseClaudeSessionFileUncached(
  filePath: string,
  st: { mtimeMs: number; size: number },
  startEpoch: number,
): Promise<ParsedSessionLog | null> {

  const msgUsageOrder: string[] = [];
  const msgUsageIndexMap = new Map<string, number>();
  const msgUsageMap = new Map<string, ClaudeUsageEntry>();
  const msgStartTsMap = new Map<string, number | null>();
  const msgStreamMsMap = new Map<string, number>();

  let modelId: string | null = null;
  let turns = 0;
  let steps = 0;
  let observedToolMs = 0;

  const rawCat: Record<CategoryKey, number> = emptyRawCategories();
  const toolUseById = new Map<string, { name: string; label: string; ts: number | null }>();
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

  let lastRequestStartTs: number | null = null;
  let pendingTool = 0;
  let pendingAssistant = 0;
  let pendingUser = 0;
  let pendingCompactBoundary = false;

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
    const tsMs = parseIsoMs(obj.timestamp);

    if (
      type === "system" &&
      (obj.subtype === "compact_boundary" || obj.subtype === "microcompact_boundary")
    ) {
      pendingCompactBoundary = true;
      continue;
    }

    if (type === "attachment" && obj.attachment && typeof obj.attachment === "object") {
      const att = obj.attachment as Record<string, unknown>;
      const attType = String(att.type ?? "");
      if (attType === "prompt_snapshot") {
        rawCat.system_prompt += estimateTokensFromValue(att.systemPrompt);
      } else if (attType === "instructions") {
        rawCat.rules += estimateTokensFromValue(att.files ?? obj.rendered);
      } else if (attType === "skill_listing") {
        rawCat.skills += estimateTokensFromValue(att.content ?? obj.rendered);
      } else if (attType === "mcp_instructions_delta") {
        rawCat.mcp += estimateTokensFromValue(att.addedBlocks ?? obj.rendered);
      } else if (attType === "agent_listing_delta") {
        rawCat.subagents += estimateTokensFromValue(att.addedLines ?? obj.rendered);
      } else if (attType === "deferred_tools_delta") {
        const names = Array.isArray(att.addedNames) ? att.addedNames : [];
        let mcpCount = 0;
        let builtinCount = 0;
        for (const n of names) {
          if (String(n).startsWith("mcp__")) mcpCount += 1;
          else builtinCount += 1;
        }
        const totalTok = estimateTokensFromValue(obj.rendered ?? names);
        const totalN = mcpCount + builtinCount;
        if (totalN > 0) {
          rawCat.mcp += Math.round((totalTok * mcpCount) / totalN);
          rawCat.builtin_tools += Math.round((totalTok * builtinCount) / totalN);
        }
      } else if (attType === "environment" || attType === "model" || attType === "date" || attType === "session_context") {
        rawCat.system_prompt += estimateTokensFromValue(obj.rendered ?? att);
      }
      continue;
    }

    if (type === "user") {
      if (obj.isCompactSummary === true) {
        pendingCompactBoundary = true;
      }
      const msg = obj.message as Record<string, unknown> | undefined;
      const content = msg?.content;
      const isTaskNotification =
        typeof content === "string" && content.trimStart().startsWith("<task-notification>");
      const isHumanPrompt =
        !isTaskNotification &&
        (typeof content === "string" ||
          (obj.origin as Record<string, unknown> | undefined)?.kind === "human");
      if (tsMs !== null) {
        lastRequestStartTs = tsMs;
      }
      if (isTaskNotification) {
        pendingTool += estimateTokensFromValue(content);
      } else if (isHumanPrompt) {
        turns += 1;
        const tok = estimateTokensFromValue(content);
        pendingUser += tok;
        if (tok >= 400) {
          pushActiveHog({
            id: `u-${steps}`,
            category: "user",
            toolName: null,
            label: truncateLabel(typeof content === "string" ? content : `用户消息 #${turns}`, 48),
            tokens: tok,
            step: Math.max(1, msgUsageOrder.length + 1),
          });
        }
      } else if (Array.isArray(content)) {
        for (const block of content) {
          if (!block || typeof block !== "object") continue;
          const b = block as Record<string, unknown>;
          const tok = estimateTokensFromValue(b);
          if (b.type === "tool_result") {
            pendingTool += tok;
            const tuId = typeof b.tool_use_id === "string" ? b.tool_use_id : "";
            const meta = tuId ? toolUseById.get(tuId) : undefined;
            if (tsMs !== null && meta?.ts !== null && meta?.ts !== undefined) {
              const dt = tsMs - meta.ts;
              if (dt >= 40 && dt <= 120_000) observedToolMs += dt;
            }
            if (tok >= 500) {
              pushActiveHog({
                id: `tr-${steps}-${tuId.slice(0, 6)}`,
                category: "tool_io",
                toolName: meta?.name ?? "tool",
                label: meta?.label ?? "tool_result",
                tokens: tok,
                step: Math.max(1, msgUsageOrder.length + 1),
              });
            }
          } else {
            pendingUser += tok;
          }
        }
      }
      continue;
    }

    if (type === "assistant" && obj.message && typeof obj.message === "object") {
      const msg = obj.message as Record<string, unknown>;
      const msgModel = typeof msg.model === "string" ? msg.model : null;
      if (msgModel) modelId = msgModel;

      const key = String(msg.id ?? obj.requestId ?? obj.uuid ?? steps);
      const existingEntry = msgUsageMap.get(key);
      const existingIdx = msgUsageIndexMap.get(key);
      const msgStepNumber = existingIdx !== undefined ? existingIdx + 1 : msgUsageOrder.length + 1;

      let chunkTool = 0;
      let chunkAssistant = 0;
      if (Array.isArray(msg.content)) {
        for (const block of msg.content) {
          if (!block || typeof block !== "object") continue;
          const b = block as Record<string, unknown>;
          if (b.type === "tool_use") {
            const bId = typeof b.id === "string" ? b.id : "";
            if (bId && toolUseById.has(bId)) continue;
            const tok = estimateTokensFromValue(b);
            chunkTool += tok;
            const tName = typeof b.name === "string" ? b.name : "tool";
            const args = b.input && typeof b.input === "object" ? (b.input as Record<string, unknown>) : null;
            const fileOp = extractFileOpHint(tName, args);
            const cmdOp = extractShellCommandHint(tName, args);
            const lbl = fileOp ? shortFileName(fileOp.path) : cmdOp ? truncateLabel(cmdOp.command, 48) : tName;
            if (bId) {
              toolUseById.set(bId, { name: tName, label: lbl, ts: tsMs });
            }
          } else if (b.type === "text" || b.type === "thinking") {
            const text = String(b.text ?? b.thinking ?? "");
            const tok = estimateTokensFromText(text);
            chunkAssistant += tok;
            if (tok >= 800 && b.type === "text") {
              pushActiveHog({
                id: `a-${steps}`,
                category: "assistant",
                toolName: null,
                label: truncateLabel(text, 48),
                tokens: tok,
                step: Math.max(1, msgStepNumber),
              });
            }
          }
        }
      }

      if (!msgStartTsMap.has(key)) {
        msgStartTsMap.set(key, lastRequestStartTs);
      }
      const reqStartTs = msgStartTsMap.get(key) ?? null;
      const blockStreamMs =
        (typeof obj.thinkingDurationMs === "number" ? obj.thinkingDurationMs : 0) +
        (typeof obj.toolInputStreamMs === "number" ? obj.toolInputStreamMs : 0);
      const accumStreamMs = (msgStreamMsMap.get(key) ?? 0) + blockStreamMs;
      if (accumStreamMs > 0) {
        msgStreamMsMap.set(key, accumStreamMs);
      }
      const fallbackDur =
        tsMs !== null && reqStartTs !== null && tsMs > reqStartTs && tsMs - reqStartTs < 180_000
          ? tsMs - reqStartTs
          : null;
      const durationMs = accumStreamMs > 0 ? accumStreamMs : fallbackDur;
      if (tsMs !== null) {
        lastRequestStartTs = tsMs;
      }

      const usage = msg.usage as Record<string, unknown> | undefined;
      if (usage) {
        const inputTok = typeof usage.input_tokens === "number" ? usage.input_tokens : 0;
        const cacheRead = typeof usage.cache_read_input_tokens === "number" ? usage.cache_read_input_tokens : 0;
        const cacheWrite = typeof usage.cache_creation_input_tokens === "number" ? usage.cache_creation_input_tokens : 0;
        const outTok = typeof usage.output_tokens === "number" ? usage.output_tokens : 0;
        const outDetails = usage.output_tokens_details as Record<string, unknown> | undefined;
        const thinkTok = typeof outDetails?.thinking_tokens === "number" ? outDetails.thinking_tokens : 0;
        const prev = existingEntry;
        const overheadSnapshot =
          Math.max(rawCat.system_prompt, 4_200) +
          Math.max(rawCat.builtin_tools, 9_500) +
          rawCat.rules +
          rawCat.skills +
          rawCat.mcp +
          rawCat.subagents +
          rawCat.plugins;

        const hasPromptUsage = inputTok + cacheRead + cacheWrite > 0;
        if (!prev) {
          msgUsageIndexMap.set(key, msgUsageOrder.length);
          msgUsageOrder.push(key);
          msgUsageMap.set(key, {
            model: msgModel ?? null,
            inputTokens: inputTok,
            cacheReadTokens: cacheRead,
            cacheWriteTokens: cacheWrite,
            outputTokens: outTok,
            thinkingTokens: thinkTok,
            timestamp: typeof obj.timestamp === "string" ? obj.timestamp : null,
            durationMs,
            turnIndex: Math.max(1, turns),
            deltaTool: pendingTool + chunkTool,
            deltaAssistant: pendingAssistant + chunkAssistant,
            deltaUser: pendingUser,
            overheadRaw: overheadSnapshot,
            hasCompactBoundaryBefore: pendingCompactBoundary,
          });
          pendingTool = 0;
          pendingAssistant = 0;
          pendingUser = 0;
          pendingCompactBoundary = false;
        } else {
          msgUsageMap.set(key, {
            model: msgModel ?? prev.model,
            inputTokens: hasPromptUsage ? inputTok : prev.inputTokens,
            cacheReadTokens: hasPromptUsage ? cacheRead : prev.cacheReadTokens,
            cacheWriteTokens: hasPromptUsage ? cacheWrite : prev.cacheWriteTokens,
            outputTokens: Math.max(outTok, prev.outputTokens),
            thinkingTokens: Math.max(thinkTok, prev.thinkingTokens),
            timestamp: typeof obj.timestamp === "string" ? obj.timestamp : prev.timestamp,
            durationMs: durationMs ?? prev.durationMs,
            turnIndex: prev.turnIndex,
            deltaTool: prev.deltaTool + pendingTool + chunkTool,
            deltaAssistant: prev.deltaAssistant + pendingAssistant + chunkAssistant,
            deltaUser: prev.deltaUser + pendingUser,
            overheadRaw: overheadSnapshot,
            hasCompactBoundaryBefore: prev.hasCompactBoundaryBefore || pendingCompactBoundary,
          });
          pendingTool = 0;
          pendingAssistant = 0;
          pendingUser = 0;
          pendingCompactBoundary = false;
        }
      } else if (existingEntry) {
        existingEntry.deltaTool += chunkTool;
        existingEntry.deltaAssistant += chunkAssistant;
      } else {
        pendingTool += chunkTool;
        pendingAssistant += chunkAssistant;
      }
    }
  }
  } catch {
    return null;
  }

  let cacheReadTokens = 0;
  let uncachedInputTokens = 0;
  let cacheWriteTokens = 0;
  let outputTokens = 0;
  let thinkingTokens = 0;
  let latestContextTokens = 0;
  let prevContext = 0;
  let lastCompactStep = 0;
  let lastCompactionDropPct: number | null = null;
  const liveConv = { tool: 0, assistant: 0, user: 0 };

  const trend: ContextTrendPoint[] = [];
  const speedSamples: SpeedSample[] = [];
  msgUsageOrder.forEach((key, idx) => {
    const entry = msgUsageMap.get(key);
    if (!entry) return;
    cacheReadTokens += entry.cacheReadTokens;
    uncachedInputTokens += entry.inputTokens;
    cacheWriteTokens += entry.cacheWriteTokens;
    outputTokens += entry.outputTokens;
    thinkingTokens += entry.thinkingTokens;

    const reqCtx = entry.cacheReadTokens + entry.cacheWriteTokens + entry.inputTokens + entry.outputTokens;
    const incoming = {
      tool: entry.deltaTool,
      assistant: entry.deltaAssistant,
      user: entry.deltaUser,
    };

    if (reqCtx > 0) {
      const isDropCompaction = isCompactionDrop(prevContext, reqCtx);
      const isBoundaryCompaction =
        entry.hasCompactBoundaryBefore && prevContext > 0 && reqCtx < prevContext * 0.88;
      const isCompaction = isDropCompaction || isBoundaryCompaction;

      if (isCompaction) {
        lastCompactStep = idx + 1;
        lastCompactionDropPct = Math.round(((prevContext - reqCtx) / Math.max(1, prevContext)) * 100);
        applyCompactionDecay(liveConv, reqCtx, entry.overheadRaw, incoming, entry.hasCompactBoundaryBefore);
      } else {
        liveConv.tool += incoming.tool;
        liveConv.assistant += incoming.assistant;
        liveConv.user += incoming.user;
      }

      latestContextTokens = reqCtx;
      const delta = prevContext > 0 ? reqCtx - prevContext : reqCtx;
      prevContext = reqCtx;
      const split = buildAnchoredSplit(
        liveConv.tool,
        liveConv.assistant,
        liveConv.user,
        entry.overheadRaw,
        reqCtx,
      );
      trend.push({
        step: idx + 1,
        totalTokens: reqCtx,
        deltaTokens: delta,
        cacheHitPct: computeCacheHitPct(entry.cacheReadTokens, entry.inputTokens, entry.cacheWriteTokens),
        timestamp: entry.timestamp,
        toolTokens: split.tool,
        assistantTokens: split.assistant,
        userTokens: split.user,
        overheadTokens: split.overhead,
        turnIndex: entry.turnIndex,
        isCompaction,
      });
    } else {
      liveConv.tool += incoming.tool;
      liveConv.assistant += incoming.assistant;
      liveConv.user += incoming.user;
    }

    if (entry.durationMs && entry.durationMs >= 400 && entry.outputTokens >= 15) {
      const decodeSpeed = sanitizeTokPerSec(entry.outputTokens / (entry.durationMs / 1000));
      if (decodeSpeed !== null) {
        speedSamples.push({
          decodeTokPerSec: decodeSpeed,
          e2eTokPerSec: decodeSpeed,
          ttftMs: null,
          decodeMs: entry.durationMs,
          wallMs: entry.durationMs,
          outputTokens: entry.outputTokens,
        });
      }
    }
  });

  rawCat.tool_io = liveConv.tool + pendingTool;
  rawCat.assistant = liveConv.assistant + pendingAssistant;
  rawCat.user = liveConv.user + pendingUser;

  if (rawCat.system_prompt < 1_000) rawCat.system_prompt = 4_200;
  if (rawCat.builtin_tools < 1_000) rawCat.builtin_tools = 9_500;

  const categories = normalizeCategories(
    rawCat,
    {
      tool_io: true,
      assistant: true,
      user: true,
      builtin_tools: rawCat.builtin_tools > 0,
      system_prompt: rawCat.system_prompt > 0,
      rules: rawCat.rules > 0,
      skills: rawCat.skills > 0,
      mcp: rawCat.mcp > 0,
      subagents: rawCat.subagents > 0,
    },
    latestContextTokens,
  );

  const totalTokens = cacheReadTokens + uncachedInputTokens + cacheWriteTokens + outputTokens;
  const toolsAndContextTokens = categories
    .filter((c) => c.key !== "assistant" && c.key !== "user" && c.key !== "messages")
    .reduce((acc, c) => acc + c.tokens, 0);
  const rulesAndSkillsTokens = categories
    .filter((c) => c.key === "rules" || c.key === "skills")
    .reduce((acc, c) => acc + c.tokens, 0);

  const speedSummary = summarizeSpeedSamples(speedSamples, observedToolMs);
  const filteredHogs = lastCompactStep > 0 ? activeHogs.filter((h) => h.step >= lastCompactStep) : activeHogs;
  const topHogs: ContextHogSummary[] = filteredHogs
    .sort((a, b) => b.tokens - a.tokens)
    .slice(0, 3)
    .map((h) => ({
      ...h,
      pct: latestContextTokens > 0 ? Math.round((h.tokens / latestContextTokens) * 1000) / 10 : 0,
    }));

  const fullCompactions = summarizeTrendCompactions(trend);

  const parsed: ParsedSessionLog = {
    provider: "claude",
    logPath: filePath,
    modelId,
    totalTokens,
    cacheReadTokens,
    uncachedInputTokens,
    cacheWriteTokens,
    outputTokens,
    thinkingTokens,
    cacheHitRatePct: computeCacheHitPct(cacheReadTokens, uncachedInputTokens, cacheWriteTokens),
    latestContextTokens,
    reportedContextWindow: null,
    turns: Math.max(turns, msgUsageOrder.length > 0 ? 1 : 0),
    steps,
    requests: msgUsageOrder.length,
    toolsAndContextTokens,
    rulesAndSkillsTokens,
    precisionMode: "host_log",
    categories,
    trend: trend.slice(-40),
    estimatedTurnsRemaining: null,
    avgGrowthPerTurn: null,
    lastStepDeltaTokens: trend.length > 0 ? (trend[trend.length - 1]?.deltaTokens ?? 0) : 0,
    compactionCount: fullCompactions.compactionCount,
    lastCompactionDropPct: lastCompactionDropPct ?? fullCompactions.lastCompactionDropPct,
    topHogs,
    ...speedSummary,
  };

  if (startEpoch === cacheEpoch) {
    setBoundedCache(parsedCache, filePath, { mtimeMs: st.mtimeMs, size: st.size, parsed }, MAX_PARSED_CACHE_ENTRIES);
  }
  return parsed;
}

export async function readClaudeSession(hint: AgentMatchHint): Promise<ParsedSessionLog | null> {
  const path = await resolveClaudeSessionPath(hint);
  if (!path) return null;
  return parseClaudeSessionFile(path);
}
