import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import {
  isAntigravityProvider,
  type DailyBucket,
  type GlobalInsights,
  type HeatmapCell,
  type ModelUsageRow,
  type ProviderFilter,
  type ProviderTopModel,
  type ProviderTotals,
  type ReceiptModelItem,
  type ReceiptPeriod,
  type ReceiptProviderGroup,
  type SessionSortKey,
  type SessionSummaryRow,
  type TimeRange,
  type TrackedProvider,
  type UsageReceiptData,
  type WeekdayBucket,
} from "../shared/contracts.js";
import {
  cleanUserPromptLabel,
  computeCacheHitPct,
  estimateTokensFromText,
  forEachJsonlLine,
  iterateJsonlLines,
  parseAntigravitySubagentMessage,
  parseIsoMs,
  safeStat,
  sanitizeTokPerSec,
  setBoundedCache,
} from "./adapters/common.js";
import { estimateCacheSavingsUsd, estimateCostUsd, formatModelLabel } from "./model-catalog.js";

/**
 * Per-(date, model) slice inside an indexed session.
 * Plain JSON-serializable structure so disk index caching needs zero Map conversions
 * and arbitrary time-range filtering (today / 7d / 30d / all) is 100% exact even for multi-day sessions.
 */
interface SessionSlice {
  date: string; // YYYY-MM-DD (local)
  modelId: string;
  requests: number;
  turns: number;
  toolCalls: number;
  cacheRead: number;
  uncachedInput: number;
  cacheWrite: number;
  output: number;
  thinking: number;
  cost: number;
  savings: number;
  decodeOutTokens: number;
  decodeMs: number;
  peakDecodeTokPerSec: number;
  speedSamples: number;
  ttftSumMs: number;
  ttftCount: number;
  activeDurationMs: number;
}

interface IndexedSession {
  id: string;
  provider: TrackedProvider;
  title: string;
  cwd: string | null;
  primaryModelId: string | null;
  primaryModelLabel: string;
  updatedAtMs: number;
  isSubagent?: boolean;
  slices: SessionSlice[];
}

interface DiskCacheEntry {
  mtimeMs: number;
  size: number;
  session: IndexedSession | null;
}

interface DiskIndexPayload {
  version: number;
  entries: Record<string, DiskCacheEntry>;
}

const INDEX_VERSION = 4;
const MAX_STEP_GAP_MS = 180_000;
const FULL_SCAN_TTL_MS = 60_000;
const ALL_SESSIONS_IDLE_TTL_MS = 5 * 60_000;
const SUMMARY_TTL_MS = 45_000;
const ACTIVE_FILE_REFRESH_THROTTLE_MS = 20_000;
const DISK_SAVE_DEBOUNCE_MS = 5_000;
const SUMMARY_RECENT_FILES_LIMIT = 24;
const HEATMAP_WEEKS = 48;
const IO_CONCURRENCY = 3;
const MAX_FILE_INDEX_CACHE_ENTRIES = 2_000;

interface TodayMonthSummary {
  dateKey: string;
  computedAtMs: number;
  todayCostUsd: number;
  todayTokens: number;
  monthTokens: number;
}

export interface TodayMonthSummaryOptions {
  forceRefresh?: boolean;
  forceActiveFileRefresh?: boolean;
  isActiveTurn?: boolean;
  activeFile?: { provider: string; path: string } | null;
  allowRecentDiscovery?: boolean;
}

const fileIndexCache = new Map<string, DiskCacheEntry>();
const fileRefreshInFlight = new Map<string, Promise<boolean>>();
const lastActiveFileRefreshAt = new Map<string, number>();
let diskLoadPromise: Promise<void> | null = null;
let diskLoadInFlightCount = 0;
let diskCacheDirty = false;
let suppressDiskScheduleDepth = 0;
let diskSaveTimer: ReturnType<typeof setTimeout> | null = null;
let diskFlushChain: Promise<void> = Promise.resolve();
let allSessionsCache: { at: number; sessions: IndexedSession[] } | null = null;
let allSessionsEvictTimer: ReturnType<typeof setTimeout> | null = null;
let todayMonthSummaryCache: TodayMonthSummary | null = null;
let todaySummaryStale = false;
let scanInFlight: Promise<IndexedSession[]> | null = null;
let analyticsAccessSeq = 0;
let analyticsDisposed = false;

function hasEvictableAnalyticsCache(): boolean {
  return (
    allSessionsCache !== null ||
    todayMonthSummaryCache !== null ||
    fileIndexCache.size > 0 ||
    lastActiveFileRefreshAt.size > 0 ||
    diskLoadPromise !== null
  );
}

function clearAllSessionsEvictTimer(): void {
  if (allSessionsEvictTimer !== null) {
    clearTimeout(allSessionsEvictTimer);
    allSessionsEvictTimer = null;
  }
}

function clearAllSessionsCache(): void {
  allSessionsCache = null;
  if (!hasEvictableAnalyticsCache()) {
    clearAllSessionsEvictTimer();
  }
}

function touchAnalyticsAccess(): void {
  analyticsAccessSeq += 1;
  clearAllSessionsEvictTimer();
  if (!analyticsDisposed && hasEvictableAnalyticsCache()) {
    scheduleAllSessionsIdleEviction();
  }
}

async function runIdleEviction(): Promise<void> {
  if (analyticsDisposed) return;

  allSessionsCache = null;
  todayMonthSummaryCache = null;
  todaySummaryStale = false;

  if (
    scanInFlight !== null ||
    fileRefreshInFlight.size > 0 ||
    diskLoadInFlightCount > 0 ||
    suppressDiskScheduleDepth > 0
  ) {
    scheduleAllSessionsIdleEviction();
    return;
  }

  const evictSeq = analyticsAccessSeq;
  if (diskSaveTimer !== null) {
    clearTimeout(diskSaveTimer);
    diskSaveTimer = null;
  }
  if (diskCacheDirty) {
    diskCacheDirty = false;
    await flushDiskIndex();
    if (
      analyticsDisposed ||
      evictSeq !== analyticsAccessSeq ||
      scanInFlight !== null ||
      fileRefreshInFlight.size > 0 ||
      diskLoadInFlightCount > 0 ||
      suppressDiskScheduleDepth > 0
    ) {
      if (!analyticsDisposed && hasEvictableAnalyticsCache() && allSessionsEvictTimer === null) {
        scheduleAllSessionsIdleEviction();
      }
      return;
    }
  }

  if (diskCacheDirty) {
    scheduleAllSessionsIdleEviction();
    return;
  }

  fileIndexCache.clear();
  lastActiveFileRefreshAt.clear();
  diskLoadPromise = null;
}

function scheduleAllSessionsIdleEviction(): void {
  clearAllSessionsEvictTimer();
  if (analyticsDisposed || !hasEvictableAnalyticsCache()) return;
  allSessionsEvictTimer = setTimeout(() => {
    allSessionsEvictTimer = null;
    void runIdleEviction();
  }, ALL_SESSIONS_IDLE_TTL_MS);
  allSessionsEvictTimer.unref?.();
}

export function initGlobalAnalytics(): void {
  analyticsDisposed = false;
}

function diskIndexPath(): string {
  return join(homedir(), ".cache", "paseo-context-dashboard", "global-index-v2.json");
}

function loadDiskIndexOnce(): Promise<void> {
  if (!diskLoadPromise) {
    diskLoadInFlightCount += 1;
    let job: Promise<void> | null = null;
    job = (async () => {
      try {
        const raw = await fs.readFile(diskIndexPath(), "utf8");
        if (analyticsDisposed || diskLoadPromise !== job) return;
        const parsed = JSON.parse(raw) as Partial<DiskIndexPayload>;
        if (parsed?.version !== INDEX_VERSION || !parsed.entries || typeof parsed.entries !== "object") {
          return;
        }
        const validEntries: Array<[string, DiskCacheEntry]> = [];
        for (const [filePath, entry] of Object.entries(parsed.entries)) {
          if (
            entry &&
            typeof entry.mtimeMs === "number" &&
            typeof entry.size === "number" &&
            !fileIndexCache.has(filePath)
          ) {
            validEntries.push([filePath, entry]);
          }
        }
        // Keep at most MAX_FILE_INDEX_CACHE_ENTRIES newest entries by mtimeMs;
        // insert oldest-first so LRU eviction naturally drops oldest mtime entries first.
        validEntries.sort((a, b) => b[1].mtimeMs - a[1].mtimeMs);
        const keep = validEntries.slice(0, MAX_FILE_INDEX_CACHE_ENTRIES).reverse();
        for (const [filePath, entry] of keep) {
          setBoundedCache(fileIndexCache, filePath, entry, MAX_FILE_INDEX_CACHE_ENTRIES);
        }
      } catch {
        // Cache absent or unreadable on first run; ignore safely
      } finally {
        diskLoadInFlightCount = Math.max(0, diskLoadInFlightCount - 1);
      }
    })();
    diskLoadPromise = job;
  }
  return diskLoadPromise;
}

function scheduleDiskSave(): void {
  if (analyticsDisposed) return;
  diskCacheDirty = true;
  if (suppressDiskScheduleDepth > 0 || diskSaveTimer) return;
  diskSaveTimer = setTimeout(() => {
    diskSaveTimer = null;
    if (analyticsDisposed || !diskCacheDirty) return;
    diskCacheDirty = false;
    void flushDiskIndex();
  }, DISK_SAVE_DEBOUNCE_MS);
  diskSaveTimer.unref?.();
}

function flushDiskIndex(): Promise<void> {
  const entriesSnapshot: Record<string, DiskCacheEntry> = {};
  for (const [k, v] of fileIndexCache.entries()) {
    entriesSnapshot[k] = v;
  }
  const run = async () => {
    const target = diskIndexPath();
    const tmp = `${target}.${process.pid}.${randomUUID()}.tmp`;
    try {
      await fs.mkdir(dirname(target), { recursive: true });
      const payload: DiskIndexPayload = { version: INDEX_VERSION, entries: entriesSnapshot };
      await fs.writeFile(tmp, JSON.stringify(payload), "utf8");
      await fs.rename(tmp, target);
    } catch {
      await fs.unlink(tmp).catch(() => {});
      // Ignore disk cache persistence errors (read-only fs / quota)
    }
  };
  diskFlushChain = diskFlushChain.then(run, run);
  return diskFlushChain;
}

export async function disposeGlobalAnalytics(): Promise<void> {
  analyticsDisposed = true;
  analyticsAccessSeq += 1;
  clearAllSessionsEvictTimer();
  if (diskSaveTimer) {
    clearTimeout(diskSaveTimer);
    diskSaveTimer = null;
  }
  const shouldFlush = diskCacheDirty;
  diskCacheDirty = false;
  if (shouldFlush) {
    await flushDiskIndex();
  } else {
    await diskFlushChain;
  }
  allSessionsCache = null;
  todayMonthSummaryCache = null;
  todaySummaryStale = false;
  fileIndexCache.clear();
  diskLoadPromise = null;
  lastActiveFileRefreshAt.clear();
  fileRefreshInFlight.clear();
}

async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx]!);
    }
  });
  await Promise.all(runners);
  return results;
}

export function invalidateGlobalAnalyticsCache(): void {
  clearAllSessionsCache();
  todayMonthSummaryCache = null;
  todaySummaryStale = true;
  lastActiveFileRefreshAt.clear();
}

/**
 * Lightweight hint called from `agent.turn.after` so Today / Month aggregates
 * re-stat active & recent files on the next summary read without doing disk I/O inside hooks.
 */
export function markTodaySummaryStale(): void {
  todaySummaryStale = true;
  clearAllSessionsCache();
  lastActiveFileRefreshAt.clear();
}

function recomputeTodayMonthSummary(
  sessions: readonly IndexedSession[],
  now = Date.now(),
): TodayMonthSummary {
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const dateKey = dateKeyFromParts(today);
  const monthPrefix = dateKey.slice(0, 8); // "YYYY-MM-"

  let todayCostSum = 0;
  let todayTokens = 0;
  let monthTokens = 0;

  for (const s of sessions) {
    for (const sl of s.slices) {
      if (sl.date.startsWith(monthPrefix)) {
        const tok = sl.cacheRead + sl.uncachedInput + sl.cacheWrite + sl.output;
        monthTokens += tok;
        if (sl.date === dateKey) {
          todayTokens += tok;
          todayCostSum += sl.cost;
        }
      }
    }
  }

  return {
    dateKey,
    computedAtMs: now,
    todayCostUsd: Math.round(todayCostSum * 10_000) / 10_000,
    todayTokens,
    monthTokens,
  };
}

function collectSessionsFromFileIndex(): IndexedSession[] {
  const list: IndexedSession[] = [];
  for (const entry of fileIndexCache.values()) {
    if (entry.session) list.push(entry.session);
  }
  return list;
}

function normalizeTrackedProvider(provider: string): TrackedProvider | null {
  if (isAntigravityProvider(provider)) return "antigravity";
  const lower = provider.toLowerCase();
  if (lower === "claude") return "claude";
  if (lower === "codex") return "codex";
  return null;
}

function extractAntigravityConvIdFromPath(filePath: string): string {
  // <brainRoot>/<convId>/.system_generated/logs/transcript.jsonl
  const logsDir = dirname(filePath);
  const sysGenDir = dirname(logsDir);
  const convDir = dirname(sysGenDir);
  return basename(convDir) || basename(filePath, ".jsonl");
}

/**
 * O(1) stat check + single-file incremental re-index when `mtimeMs` or `size` changed.
 * Coalesced per `filePath` so concurrent subscribers never parse the same JSONL twice.
 * During active running turns, throttles re-indexing of the actively changing file to at most
 * once every ACTIVE_FILE_REFRESH_THROTTLE_MS (20s); clears immediately on `agent.turn.after`.
 */
async function refreshIndexedSessionFile(
  provider: string,
  filePath: string,
  options?: { isActiveTurn?: boolean; force?: boolean },
): Promise<boolean> {
  if (analyticsDisposed || !filePath) return false;
  const tracked = normalizeTrackedProvider(provider);
  if (!tracked) return false;
  analyticsAccessSeq += 1;

  const existing = fileRefreshInFlight.get(filePath);
  if (existing) return existing;

  if (options?.isActiveTurn && !options?.force) {
    const lastAt = lastActiveFileRefreshAt.get(filePath) ?? 0;
    if (lastAt > 0 && Date.now() - lastAt < ACTIVE_FILE_REFRESH_THROTTLE_MS) {
      return false;
    }
  }

  const job = (async (): Promise<boolean> => {
    await loadDiskIndexOnce();
    if (analyticsDisposed) return false;

    const st = await safeStat(filePath);
    const prev = fileIndexCache.get(filePath);
    if (!st) {
      if (prev) {
        fileIndexCache.delete(filePath);
        clearAllSessionsCache();
        scheduleDiskSave();
        return true;
      }
      return false;
    }

    if (prev && prev.mtimeMs === st.mtimeMs && prev.size === st.size) {
      if (options?.isActiveTurn) {
        setBoundedCache(lastActiveFileRefreshAt, filePath, Date.now(), 256);
      }
      return false;
    }

    try {
      if (tracked === "antigravity") {
        await indexAntigravityFile(extractAntigravityConvIdFromPath(filePath), filePath);
      } else if (tracked === "claude") {
        await indexClaudeFile(filePath);
      } else {
        await indexCodexFile(filePath);
      }
      setBoundedCache(lastActiveFileRefreshAt, filePath, Date.now(), 256);
      clearAllSessionsCache();
      return true;
    } catch {
      return false;
    }
  })();

  fileRefreshInFlight.set(filePath, job);
  try {
    return await job;
  } finally {
    if (fileRefreshInFlight.get(filePath) === job) {
      fileRefreshInFlight.delete(filePath);
    }
  }
}

async function refreshRecentCachedFiles(
  now: number,
  skipPath: string | null,
): Promise<boolean> {
  if (analyticsDisposed || fileIndexCache.size === 0) return false;
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const cutoffMs = today.getTime() - 86_400_000;

  const candidates: Array<{ filePath: string; provider: TrackedProvider; updatedAtMs: number }> = [];
  for (const [filePath, entry] of fileIndexCache.entries()) {
    if (skipPath && filePath === skipPath) continue;
    const sess = entry.session;
    if (!sess) continue;
    if (sess.updatedAtMs >= cutoffMs || entry.mtimeMs >= cutoffMs) {
      candidates.push({
        filePath,
        provider: sess.provider,
        updatedAtMs: Math.max(sess.updatedAtMs, entry.mtimeMs),
      });
    }
  }
  if (candidates.length === 0) return false;

  candidates.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  const bounded = candidates.slice(0, SUMMARY_RECENT_FILES_LIMIT);

  let anyChanged = false;
  suppressDiskScheduleDepth += 1;
  try {
    await mapWithConcurrency(bounded, IO_CONCURRENCY, async (item) => {
      if (analyticsDisposed) return;
      const changed = await refreshIndexedSessionFile(item.provider, item.filePath);
      if (changed) anyChanged = true;
    });
  } finally {
    suppressDiskScheduleDepth = Math.max(0, suppressDiskScheduleDepth - 1);
  }
  if (diskCacheDirty) {
    scheduleDiskSave();
  }
  return anyChanged;
}

/**
 * Bounded-TTL summary for today's cost, today's tokens, and current-month tokens.
 * - Immediately stats/re-indexes the caller's `activeFile` (O(1) stat, re-parse only on mtime/size change).
 * - Refreshes recent today/yesterday indexed files when `SUMMARY_TTL_MS` elapses or after turns complete.
 * - Runs a coalesced full-directory discovery scan only on `forceRefresh` or foreground `allowRecentDiscovery`
 *   when `FULL_SCAN_TTL_MS` has elapsed (never during passive background subscriptions).
 */
export function getCachedTodayAndMonthSummary(): TodayMonthSummary | null {
  if (!todayMonthSummaryCache) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const dateKey = dateKeyFromParts(today);
  return todayMonthSummaryCache.dateKey === dateKey ? todayMonthSummaryCache : null;
}

export async function getTodayAndMonthSummary(
  options: boolean | TodayMonthSummaryOptions = false,
): Promise<TodayMonthSummary> {
  touchAnalyticsAccess();
  try {
    const opts: TodayMonthSummaryOptions =
      typeof options === "boolean" ? { forceRefresh: options } : options;
    const now = Date.now();
    const today = new Date(now);
    today.setHours(0, 0, 0, 0);
    const dateKey = dateKeyFromParts(today);

    if (opts.forceRefresh) {
      const allSessions = await scanAllSessions(true);
      todaySummaryStale = false;
      todayMonthSummaryCache = recomputeTodayMonthSummary(allSessions, Date.now());
      return todayMonthSummaryCache;
    }

    await loadDiskIndexOnce();

    let activeFileChanged = false;
    const activeFilePath = opts.activeFile?.path ?? null;
    if (opts.activeFile && activeFilePath) {
      activeFileChanged = await refreshIndexedSessionFile(opts.activeFile.provider, activeFilePath, {
        isActiveTurn: opts.isActiveTurn === true,
        force: opts.forceActiveFileRefresh === true,
      });
      if (activeFileChanged) {
        todaySummaryStale = true;
      }
    }

    const cachedSummary = todayMonthSummaryCache;
    if (
      cachedSummary !== null &&
      cachedSummary.dateKey === dateKey &&
      !todaySummaryStale &&
      now - cachedSummary.computedAtMs < SUMMARY_TTL_MS
    ) {
      return cachedSummary;
    }

    // Foreground popovers / RPC queries may discover newly created sessions from other windows,
    // throttled by FULL_SCAN_TTL_MS and coalesced via scanInFlight.
    if (
      opts.allowRecentDiscovery &&
      (!allSessionsCache || now - allSessionsCache.at >= FULL_SCAN_TTL_MS)
    ) {
      const allSessions = await scanAllSessions(false);
      todaySummaryStale = false;
      todayMonthSummaryCache = recomputeTodayMonthSummary(allSessions, Date.now());
      return todayMonthSummaryCache;
    }

    // Lightweight mtime check on today/yesterday cached files (bounded & concurrency-limited)
    await refreshRecentCachedFiles(now, activeFilePath);
    todaySummaryStale = false;
    todayMonthSummaryCache = recomputeTodayMonthSummary(collectSessionsFromFileIndex(), Date.now());
    return todayMonthSummaryCache;
  } finally {
    scheduleAllSessionsIdleEviction();
  }
}

function toLocalDateKey(ms: number): string {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function dateKeyFromParts(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function shortDateLabel(dateKey: string): string {
  return dateKey.slice(5);
}

function cleanSnippet(raw: string, fallback: string): string {
  if (!raw) return fallback;
  const extracted = cleanUserPromptLabel(raw, "", 160);
  const cleaned = extracted
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return fallback;
  return cleaned.length > 72 ? `${cleaned.slice(0, 72)}…` : cleaned;
}

function extractTextSnippet(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) {
    const parts: string[] = [];
    for (const item of value) {
      if (typeof item === "string") {
        parts.push(item);
      } else if (item && typeof item === "object") {
        const rec = item as Record<string, unknown>;
        if (typeof rec.text === "string") parts.push(rec.text);
        else if (typeof rec.content === "string") parts.push(rec.content);
      }
      if (parts.join(" ").length > 160) break;
    }
    return parts.join(" ");
  }
  return "";
}

function getOrCreateSlice(map: Map<string, SessionSlice>, date: string, modelId: string): SessionSlice {
  const key = `${date}::${modelId}`;
  let cur = map.get(key);
  if (!cur) {
    cur = {
      date,
      modelId,
      requests: 0,
      turns: 0,
      toolCalls: 0,
      cacheRead: 0,
      uncachedInput: 0,
      cacheWrite: 0,
      output: 0,
      thinking: 0,
      cost: 0,
      savings: 0,
      decodeOutTokens: 0,
      decodeMs: 0,
      peakDecodeTokPerSec: 0,
      speedSamples: 0,
      ttftSumMs: 0,
      ttftCount: 0,
      activeDurationMs: 0,
    };
    map.set(key, cur);
  }
  return cur;
}

function mergePlaceholderSlice(target: SessionSlice, src: SessionSlice): void {
  target.turns += src.turns;
  target.toolCalls += src.toolCalls;
  target.activeDurationMs += src.activeDurationMs;
  target.decodeOutTokens += src.decodeOutTokens;
  target.decodeMs += src.decodeMs;
  target.speedSamples += src.speedSamples;
  if (src.peakDecodeTokPerSec > target.peakDecodeTokPerSec) {
    target.peakDecodeTokPerSec = src.peakDecodeTokPerSec;
  }
  target.ttftSumMs += src.ttftSumMs;
  target.ttftCount += src.ttftCount;
}

function setCachedEntry(filePath: string, entry: DiskCacheEntry): void {
  if (fileIndexCache.has(filePath)) {
    fileIndexCache.delete(filePath);
  }
  fileIndexCache.set(filePath, entry);
  while (fileIndexCache.size > MAX_FILE_INDEX_CACHE_ENTRIES) {
    const oldest = fileIndexCache.keys().next().value;
    if (oldest === undefined) break;
    fileIndexCache.delete(oldest);
  }
  scheduleDiskSave();
}

async function indexAntigravityFile(
  convId: string,
  filePath: string,
): Promise<IndexedSession | null> {
  const st = await safeStat(filePath);
  if (!st || st.size === 0) return null;

  const cached = fileIndexCache.get(filePath);
  if (cached && cached.mtimeMs === st.mtimeMs && cached.size === st.size) {
    return cached.session;
  }

  let title = "";
  let modelId: string | null = null;
  let lastTs: number | null = null;
  let maxTs = st.mtimeMs;
  const sliceMap = new Map<string, SessionSlice>();
  let totalRequests = 0;
  let totalTurns = 0;
  let sawUserInput = false;
  let subagentSender: string | null = null;
  let subagentTitle = "";

  interface PendingIdxSpeed {
    ts: number;
    outTok: number;
    toolCount: number;
    firstToolTs: number | null;
    slice: SessionSlice;
  }
  let pendingSpeed: PendingIdxSpeed | null = null;
  const finalizePendingSpeed = (isEof: boolean) => {
    if (!pendingSpeed) return;
    const cur = pendingSpeed;
    pendingSpeed = null;
    // Lock onto the EARLIEST tool event timestamp (not the latest) so tool execution time
    // is never mixed into model decode speed.
    let endTs = cur.firstToolTs;
    if (endTs === null && cur.toolCount === 0 && isEof && st.mtimeMs > cur.ts) {
      const diff = st.mtimeMs - cur.ts;
      if (diff >= 1_000 && diff <= 300_000) endTs = st.mtimeMs;
    }
    if (endTs !== null) {
      const wallMs = endTs - cur.ts;
      if (wallMs >= 1_000 && wallMs <= 300_000) {
        const estTtft = wallMs > 3_500 ? Math.min(2_800, Math.round(wallMs * 0.18)) : 0;
        const decodeMs = Math.max(800, wallMs - estTtft);
        const decodeSpeed = sanitizeTokPerSec(cur.outTok / (decodeMs / 1000));
        if (decodeSpeed !== null) {
          cur.slice.decodeOutTokens += cur.outTok;
          cur.slice.decodeMs += decodeMs;
          cur.slice.speedSamples += 1;
          if (decodeSpeed > cur.slice.peakDecodeTokPerSec) {
            cur.slice.peakDecodeTokPerSec = decodeSpeed;
          }
        }
      }
    }
  };

  const readOk = await forEachJsonlLine(filePath, (line) => {
    if (!line.trim()) return;
    let obj: Record<string, unknown>;
    try {
      obj = JSON.parse(line) as Record<string, unknown>;
    } catch {
      return;
    }
    const type = typeof obj.type === "string" ? obj.type : "";
    const source = typeof obj.source === "string" ? obj.source : "";
    const ts = parseIsoMs(obj.created_at);

    if (type === "USER_INPUT" || type === "PLANNER_RESPONSE") {
      finalizePendingSpeed(false);
    } else if (
      pendingSpeed &&
      pendingSpeed.toolCount > 0 &&
      (type === "GENERIC" || source === "TOOL") &&
      ts !== null &&
      ts > pendingSpeed.ts
    ) {
      if (pendingSpeed.firstToolTs === null || ts < pendingSpeed.firstToolTs) {
        pendingSpeed.firstToolTs = ts;
      }
    }

    const dateKey = toLocalDateKey(ts ?? st.mtimeMs);
    let stepDuration = 0;
    if (ts !== null) {
      if (ts > maxTs) maxTs = ts;
      if (lastTs !== null && ts > lastTs && ts - lastTs <= MAX_STEP_GAP_MS) {
        stepDuration = ts - lastTs;
      }
      lastTs = ts;
    }

    if (type === "USER_INPUT") {
      sawUserInput = true;
      totalTurns += 1;
      const sl = getOrCreateSlice(sliceMap, dateKey, modelId ?? "antigravity");
      sl.turns += 1;
      sl.activeDurationMs += stepDuration;
      if (!title) {
        const txt = extractTextSnippet(obj.content);
        if (txt.trim()) title = cleanSnippet(txt, "");
      }
      return;
    }

    if (type === "SYSTEM_MESSAGE") {
      const sysTxt = extractTextSnippet(obj.content);
      const subMsg = parseAntigravitySubagentMessage(obj, sysTxt);
      if (subMsg && !subagentSender) {
        subagentSender = subMsg.sender;
        if (!subagentTitle && subMsg.content) {
          subagentTitle = cleanSnippet(subMsg.content, "");
        }
      }
      if (stepDuration > 0) {
        const sl = getOrCreateSlice(sliceMap, dateKey, modelId ?? "antigravity");
        sl.activeDurationMs += stepDuration;
      }
      return;
    }

    if (type === "PLANNER_RESPONSE") {
      totalRequests += 1;
      const reqModel = typeof obj.model === "string" && obj.model ? obj.model : modelId ?? "antigravity";
      if (typeof obj.model === "string" && obj.model) modelId = obj.model;

      const inTok = typeof obj.input_tokens === "number" ? obj.input_tokens : 0;
      const cacheRead = typeof obj.cache_read_tokens === "number" ? obj.cache_read_tokens : 0;
      const outTok = typeof obj.output_tokens === "number" ? obj.output_tokens : 0;
      const thinkTok = typeof obj.thinking === "string" ? estimateTokensFromText(obj.thinking) : 0;
      const toolCalls = Array.isArray(obj.tool_calls) ? obj.tool_calls : [];

      const cost = estimateCostUsd("antigravity", reqModel, {
        uncachedInputTokens: inTok,
        cacheReadTokens: cacheRead,
        cacheWriteTokens: 0,
        outputTokens: outTok,
      });
      const savings = estimateCacheSavingsUsd("antigravity", reqModel, cacheRead);

      const sl = getOrCreateSlice(sliceMap, dateKey, reqModel);
      sl.requests += 1;
      sl.toolCalls += toolCalls.length;
      sl.cacheRead += cacheRead;
      sl.uncachedInput += inTok;
      sl.output += outTok;
      sl.thinking += thinkTok;
      sl.cost += cost;
      sl.savings += savings;
      sl.activeDurationMs += stepDuration;

      if (ts !== null && outTok >= 15) {
        pendingSpeed = {
          ts,
          outTok,
          toolCount: toolCalls.length,
          firstToolTs: null,
          slice: sl,
        };
      }
      return;
    }

    if (stepDuration > 0) {
      const sl = getOrCreateSlice(sliceMap, dateKey, modelId ?? "antigravity");
      sl.activeDurationMs += stepDuration;
    }
  });

  if (!readOk) {
    setCachedEntry(filePath, { mtimeMs: st.mtimeMs, size: st.size, session: null });
    return null;
  }
  finalizePendingSpeed(true);

  // Reassign placeholder "antigravity" turn/duration/speed slices to the session's real modelId if discovered
  if (modelId && modelId !== "antigravity") {
    for (const [k, sl] of [...sliceMap.entries()]) {
      if (sl.modelId === "antigravity" && sl.requests === 0) {
        const target = getOrCreateSlice(sliceMap, sl.date, modelId);
        mergePlaceholderSlice(target, sl);
        sliceMap.delete(k);
      }
    }
  }

  const slices = [...sliceMap.values()].filter(
    (s) => s.requests > 0 || s.turns > 0 || s.cacheRead + s.uncachedInput + s.output > 0,
  );
  if (slices.length === 0 && totalRequests === 0 && totalTurns === 0) {
    setCachedEntry(filePath, { mtimeMs: st.mtimeMs, size: st.size, session: null });
    return null;
  }

  const isSubagent = !sawUserInput && subagentSender !== null;
  const resolvedTitle =
    title ||
    (subagentTitle ? `[Subagent] ${subagentTitle}` : "") ||
    (isSubagent ? `Antigravity Subagent ${convId.slice(0, 8)}` : `Antigravity ${convId.slice(0, 8)}`);

  const session: IndexedSession = {
    id: `antigravity:${convId}`,
    provider: "antigravity",
    title: resolvedTitle,
    cwd: null,
    primaryModelId: modelId,
    primaryModelLabel: formatModelLabel("antigravity", modelId, null),
    updatedAtMs: maxTs,
    ...(isSubagent ? { isSubagent: true } : {}),
    slices,
  };

  setCachedEntry(filePath, { mtimeMs: st.mtimeMs, size: st.size, session });
  return session;
}

async function indexClaudeFile(filePath: string): Promise<IndexedSession | null> {
  const st = await safeStat(filePath);
  if (!st || st.size === 0) return null;

  const cached = fileIndexCache.get(filePath);
  if (cached && cached.mtimeMs === st.mtimeMs && cached.size === st.size) {
    return cached.session;
  }

  let title = "";
  let cwd: string | null = null;
  let modelId: string | null = null;
  let lastTs: number | null = null;
  let lastRequestStartTs: number | null = null;
  let maxTs = st.mtimeMs;

  const dailyTurns = new Map<string, number>();
  const dailyDuration = new Map<string, number>();
  const dailyToolCalls = new Map<string, number>();
  const seenToolUseIds = new Set<string>();

  const msgMap = new Map<
    string,
    {
      model: string;
      input: number;
      cacheRead: number;
      cacheWrite: number;
      output: number;
      thinking: number;
      ts: number;
      durationMs: number | null;
    }
  >();
  const msgStartTsMap = new Map<string, number | null>();
  const msgStreamMsMap = new Map<string, number>();

  let lineIdx = 0;
  try {
  for await (const line of iterateJsonlLines(filePath)) {
    if (!line.trim()) continue;
    lineIdx += 1;
    let obj: Record<string, unknown>;
    try {
      obj = JSON.parse(line) as Record<string, unknown>;
    } catch {
      continue;
    }

    if (!cwd && typeof obj.cwd === "string" && obj.cwd) {
      cwd = obj.cwd;
    }

    const type = typeof obj.type === "string" ? obj.type : "";
    const ts = parseIsoMs(obj.timestamp);
    const dateKey = toLocalDateKey(ts ?? st.mtimeMs);
    if (ts !== null) {
      if (ts > maxTs) maxTs = ts;
      if (lastTs !== null && ts > lastTs && ts - lastTs <= MAX_STEP_GAP_MS) {
        dailyDuration.set(dateKey, (dailyDuration.get(dateKey) ?? 0) + (ts - lastTs));
      }
      lastTs = ts;
    }

    if (type === "user") {
      if (ts !== null) lastRequestStartTs = ts;
      const msg = obj.message as Record<string, unknown> | undefined;
      const content = msg?.content;
      const isTaskNotification =
        typeof content === "string" && content.trimStart().startsWith("<task-notification>");
      const isHuman =
        !isTaskNotification &&
        (typeof content === "string" ||
          (obj.origin as Record<string, unknown> | undefined)?.kind === "human");
      if (isHuman) {
        dailyTurns.set(dateKey, (dailyTurns.get(dateKey) ?? 0) + 1);
        if (!title) {
          const txt = extractTextSnippet(content);
          if (txt.trim()) title = cleanSnippet(txt, "");
        }
      }
      continue;
    }

    if (type === "assistant" && obj.message && typeof obj.message === "object") {
      const msg = obj.message as Record<string, unknown>;
      const msgModel = typeof msg.model === "string" && msg.model ? msg.model : modelId ?? "claude";
      if (typeof msg.model === "string" && msg.model) modelId = msg.model;

      let thinkingEst = 0;
      if (Array.isArray(msg.content)) {
        for (const block of msg.content) {
          if (!block || typeof block !== "object") continue;
          const b = block as Record<string, unknown>;
          if (b.type === "tool_use") {
            const toolId = typeof b.id === "string" && b.id ? b.id : null;
            if (!toolId || !seenToolUseIds.has(toolId)) {
              if (toolId) seenToolUseIds.add(toolId);
              dailyToolCalls.set(dateKey, (dailyToolCalls.get(dateKey) ?? 0) + 1);
            }
          } else if (b.type === "thinking" && typeof b.thinking === "string") {
            thinkingEst += estimateTokensFromText(b.thinking);
          }
        }
      }

      const key = String(msg.id ?? obj.requestId ?? obj.uuid ?? lineIdx);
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
        ts !== null && reqStartTs !== null && ts > reqStartTs && ts - reqStartTs < 180_000
          ? ts - reqStartTs
          : null;
      const durationMs = accumStreamMs > 0 ? accumStreamMs : fallbackDur;
      if (ts !== null) lastRequestStartTs = ts;

      const usage = msg.usage as Record<string, unknown> | undefined;
      if (usage) {
        const outDetails = usage.output_tokens_details as Record<string, unknown> | undefined;
        const reportedThink = typeof outDetails?.thinking_tokens === "number" ? outDetails.thinking_tokens : 0;
        const curInput = typeof usage.input_tokens === "number" ? usage.input_tokens : 0;
        const curCacheRead = typeof usage.cache_read_input_tokens === "number" ? usage.cache_read_input_tokens : 0;
        const curCacheWrite =
          typeof usage.cache_creation_input_tokens === "number" ? usage.cache_creation_input_tokens : 0;
        const curOutput = typeof usage.output_tokens === "number" ? usage.output_tokens : 0;
        const curPrompt = curInput + curCacheRead + curCacheWrite;
        const prev = msgMap.get(key);
        msgMap.set(key, {
          model: msgModel,
          input: curPrompt > 0 ? curInput : (prev?.input ?? 0),
          cacheRead: curPrompt > 0 ? curCacheRead : (prev?.cacheRead ?? 0),
          cacheWrite: curPrompt > 0 ? curCacheWrite : (prev?.cacheWrite ?? 0),
          output: Math.max(prev?.output ?? 0, curOutput),
          thinking: Math.max(prev?.thinking ?? 0, reportedThink, thinkingEst),
          ts: ts ?? prev?.ts ?? st.mtimeMs,
          durationMs: durationMs ?? prev?.durationMs ?? null,
        });
      }
    }
  }
  } catch {
    setCachedEntry(filePath, { mtimeMs: st.mtimeMs, size: st.size, session: null });
    return null;
  }

  const sliceMap = new Map<string, SessionSlice>();
  const primaryModel = modelId ?? "claude";

  for (const [dateKey, tCount] of dailyTurns.entries()) {
    getOrCreateSlice(sliceMap, dateKey, primaryModel).turns += tCount;
  }
  for (const [dateKey, dur] of dailyDuration.entries()) {
    getOrCreateSlice(sliceMap, dateKey, primaryModel).activeDurationMs += dur;
  }
  for (const [dateKey, tc] of dailyToolCalls.entries()) {
    getOrCreateSlice(sliceMap, dateKey, primaryModel).toolCalls += tc;
  }

  for (const entry of msgMap.values()) {
    const dateKey = toLocalDateKey(entry.ts);
    const sl = getOrCreateSlice(sliceMap, dateKey, entry.model);
    const cost = estimateCostUsd("claude", entry.model, {
      uncachedInputTokens: entry.input,
      cacheReadTokens: entry.cacheRead,
      cacheWriteTokens: entry.cacheWrite,
      outputTokens: entry.output,
    });
    const savings = estimateCacheSavingsUsd("claude", entry.model, entry.cacheRead);

    sl.requests += 1;
    sl.cacheRead += entry.cacheRead;
    sl.uncachedInput += entry.input;
    sl.cacheWrite += entry.cacheWrite;
    sl.output += entry.output;
    sl.thinking += entry.thinking;
    sl.cost += cost;
    sl.savings += savings;

    if (entry.durationMs && entry.durationMs >= 400 && entry.output >= 15) {
      const spd = sanitizeTokPerSec(entry.output / (entry.durationMs / 1000));
      if (spd !== null) {
        sl.decodeOutTokens += entry.output;
        sl.decodeMs += entry.durationMs;
        sl.speedSamples += 1;
        if (spd > sl.peakDecodeTokPerSec) sl.peakDecodeTokPerSec = spd;
      }
    }
  }

  const slices = [...sliceMap.values()].filter(
    (s) => s.requests > 0 || s.turns > 0 || s.cacheRead + s.uncachedInput + s.cacheWrite + s.output > 0,
  );
  if (slices.length === 0) {
    setCachedEntry(filePath, { mtimeMs: st.mtimeMs, size: st.size, session: null });
    return null;
  }

  const stem = basename(filePath, ".jsonl");
  const session: IndexedSession = {
    id: `claude:${stem}`,
    provider: "claude",
    title: title || `Claude ${stem.slice(0, 8)}`,
    cwd,
    primaryModelId: modelId,
    primaryModelLabel: formatModelLabel("claude", modelId, null),
    updatedAtMs: maxTs,
    slices,
  };

  setCachedEntry(filePath, { mtimeMs: st.mtimeMs, size: st.size, session });
  return session;
}

async function indexCodexFile(filePath: string): Promise<IndexedSession | null> {
  const st = await safeStat(filePath);
  if (!st || st.size === 0) return null;

  const cached = fileIndexCache.get(filePath);
  if (cached && cached.mtimeMs === st.mtimeMs && cached.size === st.size) {
    return cached.session;
  }

  let sessionId = basename(filePath, ".jsonl");
  let title = "";
  let cwd: string | null = null;
  let modelId: string | null = null;
  let lastTs: number | null = null;
  let maxTs = st.mtimeMs;
  let pendingTurnOut = 0;
  let pendingTurnOutFromCounts = 0;
  let turnStepDurationMs = 0;
  let totalRequests = 0;
  let totalTurns = 0;

  let fallbackTotalUsage: {
    input: number;
    cached: number;
    cacheWrite: number;
    output: number;
    reasoning: number;
  } | null = null;
  let prevTokenCountCum = {
    input: 0,
    cached: 0,
    cacheWrite: 0,
    output: 0,
    reasoning: 0,
  };
  const fallbackTokenCountDeltas: Array<{
    dateKey: string;
    model: string;
    input: number;
    cached: number;
    cacheWrite: number;
    output: number;
    reasoning: number;
  }> = [];

  const seenResp = new Set<string>();
  const sliceMap = new Map<string, SessionSlice>();

  try {
  for await (const line of iterateJsonlLines(filePath)) {
    if (!line.trim()) continue;
    let obj: Record<string, unknown>;
    try {
      obj = JSON.parse(line) as Record<string, unknown>;
    } catch {
      continue;
    }

    const type = typeof obj.type === "string" ? obj.type : "";
    const payload = (obj.payload ?? {}) as Record<string, unknown>;
    const ts = parseIsoMs(obj.timestamp);
    const dateKey = toLocalDateKey(ts ?? st.mtimeMs);
    let stepDuration = 0;
    if (ts !== null) {
      if (ts > maxTs) maxTs = ts;
      if (lastTs !== null && ts > lastTs && ts - lastTs <= MAX_STEP_GAP_MS) {
        stepDuration = ts - lastTs;
      }
      lastTs = ts;
    }

    if (type === "session_meta") {
      if (typeof payload.id === "string" && payload.id) sessionId = payload.id;
      else if (typeof payload.session_id === "string" && payload.session_id) sessionId = payload.session_id;
      if (typeof payload.cwd === "string" && payload.cwd) cwd = payload.cwd;
      const baseInstr = payload.base_instructions as { provenance?: { model?: string } } | undefined;
      if (baseInstr?.provenance?.model) modelId = baseInstr.provenance.model;
      continue;
    }

    if (type === "turn_context") {
      if (typeof payload.model === "string" && payload.model) modelId = payload.model;
      if (!cwd && typeof payload.cwd === "string" && payload.cwd) cwd = payload.cwd;
      continue;
    }

    if (type === "token_usage_record") {
      const u = payload.usage as Record<string, number> | undefined;
      if (u) {
        const rawRespId = typeof payload.response_id === "string" && payload.response_id ? payload.response_id : null;
        const dedupeKey =
          rawRespId ??
          `ts:${typeof obj.timestamp === "string" ? obj.timestamp : ""}:${u.input_tokens ?? 0}:${u.cached_input_tokens ?? 0}:${u.cache_write_input_tokens ?? 0}:${u.output_tokens ?? 0}`;
        if (seenResp.has(dedupeKey)) continue;
        seenResp.add(dedupeKey);

        totalRequests += 1;
        const reqModel = modelId ?? "codex";
        const inTok = u.input_tokens ?? 0;
        const cached = u.cached_input_tokens ?? 0;
        const cacheWrite = u.cache_write_input_tokens ?? 0;
        const uncachedAll = Math.max(0, inTok - cached);
        const uncachedPure = Math.max(0, uncachedAll - cacheWrite);
        const outTok = u.output_tokens ?? 0;
        const reasonTok = u.reasoning_output_tokens ?? 0;

        pendingTurnOut += outTok;

        const cost = estimateCostUsd("codex", reqModel, {
          uncachedInputTokens: uncachedPure,
          cacheReadTokens: cached,
          cacheWriteTokens: cacheWrite,
          outputTokens: outTok,
        });
        const savings = estimateCacheSavingsUsd("codex", reqModel, cached);

        const sl = getOrCreateSlice(sliceMap, dateKey, reqModel);
        sl.requests += 1;
        sl.cacheRead += cached;
        sl.uncachedInput += uncachedPure;
        sl.cacheWrite += cacheWrite;
        sl.output += outTok;
        sl.thinking += reasonTok;
        sl.cost += cost;
        sl.savings += savings;
        sl.activeDurationMs += stepDuration;
        turnStepDurationMs += stepDuration;
      }
      continue;
    }

    if (type === "event_msg") {
      const pType = String(payload.type ?? "");
      if (pType === "task_started") {
        totalTurns += 1;
        pendingTurnOut = 0;
        pendingTurnOutFromCounts = 0;
        turnStepDurationMs = 0;
        getOrCreateSlice(sliceMap, dateKey, modelId ?? "codex").turns += 1;
      } else if (pType === "task_complete") {
        const durMs = typeof payload.duration_ms === "number" && payload.duration_ms > 0 ? payload.duration_ms : null;
        const ttftMs =
          typeof payload.time_to_first_token_ms === "number" && payload.time_to_first_token_ms > 0
            ? payload.time_to_first_token_ms
            : null;
        const sl = getOrCreateSlice(sliceMap, dateKey, modelId ?? "codex");
        if (turnStepDurationMs === 0 && durMs !== null) {
          // Only fall back to task_complete.duration_ms when this turn accumulated no inter-event stepDuration
          sl.activeDurationMs += durMs;
        } else if (stepDuration > 0) {
          sl.activeDurationMs += stepDuration;
        }
        turnStepDurationMs = 0;
        if (ttftMs !== null && ttftMs >= 50 && ttftMs <= 120_000) {
          sl.ttftSumMs += ttftMs;
          sl.ttftCount += 1;
        }
        const effectiveTurnOut = pendingTurnOut > 0 ? pendingTurnOut : pendingTurnOutFromCounts;
        if (durMs && durMs >= 400 && effectiveTurnOut >= 15) {
          const decodeMs = Math.max(350, durMs - (ttftMs ?? 0));
          const spd = sanitizeTokPerSec(effectiveTurnOut / (decodeMs / 1000));
          if (spd !== null) {
            sl.decodeOutTokens += effectiveTurnOut;
            sl.decodeMs += decodeMs;
            sl.speedSamples += 1;
            if (spd > sl.peakDecodeTokPerSec) sl.peakDecodeTokPerSec = spd;
          }
        }
        pendingTurnOut = 0;
        pendingTurnOutFromCounts = 0;
      } else if (pType === "token_count") {
        const info = payload.info as Record<string, unknown> | undefined;
        const total = info?.total_token_usage as Record<string, number> | undefined;
        if (total) {
          const nextIn = total.input_tokens ?? 0;
          const nextCached = total.cached_input_tokens ?? 0;
          const nextCacheWrite = total.cache_write_input_tokens ?? 0;
          const nextOut = total.output_tokens ?? 0;
          const nextReason = total.reasoning_output_tokens ?? 0;

          const prevFallback = fallbackTotalUsage as {
            input: number;
            cached: number;
            cacheWrite: number;
            output: number;
            reasoning: number;
          } | null;
          fallbackTotalUsage = {
            input: Math.max(prevFallback?.input ?? 0, nextIn),
            cached: Math.max(prevFallback?.cached ?? 0, nextCached),
            cacheWrite: Math.max(prevFallback?.cacheWrite ?? 0, nextCacheWrite),
            output: Math.max(prevFallback?.output ?? 0, nextOut),
            reasoning: Math.max(prevFallback?.reasoning ?? 0, nextReason),
          };

          // Deduplicate repeated cumulative token_count frames by taking only strict positive advances.
          // Applied at EOF ONLY when the rollout contains no token_usage_record entries (zero double-counting).
          const dIn = Math.max(0, nextIn - prevTokenCountCum.input);
          const dCached = Math.max(0, nextCached - prevTokenCountCum.cached);
          const dCacheWrite = Math.max(0, nextCacheWrite - prevTokenCountCum.cacheWrite);
          const dOut = Math.max(0, nextOut - prevTokenCountCum.output);
          const dReason = Math.max(0, nextReason - prevTokenCountCum.reasoning);
          if (dIn > 0 || dCached > 0 || dCacheWrite > 0 || dOut > 0 || dReason > 0) {
            prevTokenCountCum = {
              input: Math.max(prevTokenCountCum.input, nextIn),
              cached: Math.max(prevTokenCountCum.cached, nextCached),
              cacheWrite: Math.max(prevTokenCountCum.cacheWrite, nextCacheWrite),
              output: Math.max(prevTokenCountCum.output, nextOut),
              reasoning: Math.max(prevTokenCountCum.reasoning, nextReason),
            };
            pendingTurnOutFromCounts += dOut;
            fallbackTokenCountDeltas.push({
              dateKey,
              model: modelId ?? "codex",
              input: dIn,
              cached: dCached,
              cacheWrite: dCacheWrite,
              output: dOut,
              reasoning: dReason,
            });
          }
        }
        if (stepDuration > 0) {
          getOrCreateSlice(sliceMap, dateKey, modelId ?? "codex").activeDurationMs += stepDuration;
          turnStepDurationMs += stepDuration;
        }
      } else if (pType === "thread_settings_applied") {
        const settings = payload.thread_settings as Record<string, unknown> | undefined;
        if (typeof settings?.model === "string" && settings.model) modelId = settings.model;
      }
      continue;
    }

    if (type === "response_item") {
      const pType = String(payload.type ?? "");
      if (pType === "custom_tool_call" || pType === "function_call" || pType === "web_search_call") {
        getOrCreateSlice(sliceMap, dateKey, modelId ?? "codex").toolCalls += 1;
      } else if (!title && pType === "message" && payload.role === "user") {
        const rawUser = extractTextSnippet(payload.content).trim();
        if (
          rawUser &&
          !rawUser.startsWith("<environment_context>") &&
          !rawUser.startsWith("# AGENTS.md") &&
          !rawUser.startsWith("<INSTRUCTIONS>")
        ) {
          title = cleanSnippet(rawUser, "");
        }
      }
    }

    if (stepDuration > 0) {
      getOrCreateSlice(sliceMap, dateKey, modelId ?? "codex").activeDurationMs += stepDuration;
      turnStepDurationMs += stepDuration;
    }
  }
  } catch {
    setCachedEntry(filePath, { mtimeMs: st.mtimeMs, size: st.size, session: null });
    return null;
  }

  if (totalRequests === 0 && fallbackTokenCountDeltas.length > 0) {
    for (const d of fallbackTokenCountDeltas) {
      const reqModel = d.model || modelId || "codex";
      const cached = d.cached;
      const uncachedAll = Math.max(0, d.input - cached);
      const cacheWrite = d.cacheWrite;
      const uncachedPure = Math.max(0, uncachedAll - cacheWrite);
      const outTok = d.output;
      if (cached + uncachedAll + outTok <= 0) continue;
      const sl = getOrCreateSlice(sliceMap, d.dateKey, reqModel);
      sl.requests += 1;
      sl.cacheRead += cached;
      sl.uncachedInput += uncachedPure;
      sl.cacheWrite += cacheWrite;
      sl.output += outTok;
      sl.thinking += d.reasoning;
      sl.cost += estimateCostUsd("codex", reqModel, {
        uncachedInputTokens: uncachedPure,
        cacheReadTokens: cached,
        cacheWriteTokens: cacheWrite,
        outputTokens: outTok,
      });
      sl.savings += estimateCacheSavingsUsd("codex", reqModel, cached);
    }
  } else if (totalRequests === 0 && fallbackTotalUsage) {
    const reqModel = modelId ?? "codex";
    const cached = fallbackTotalUsage.cached;
    const uncachedAll = Math.max(0, fallbackTotalUsage.input - cached);
    const cacheWrite = fallbackTotalUsage.cacheWrite;
    const uncachedPure = Math.max(0, uncachedAll - cacheWrite);
    const outTok = fallbackTotalUsage.output;
    if (cached + uncachedAll + outTok > 0) {
      const sl = getOrCreateSlice(sliceMap, toLocalDateKey(maxTs), reqModel);
      sl.requests += Math.max(1, totalTurns);
      sl.cacheRead += cached;
      sl.uncachedInput += uncachedPure;
      sl.cacheWrite += cacheWrite;
      sl.output += outTok;
      sl.thinking += fallbackTotalUsage.reasoning;
      sl.cost += estimateCostUsd("codex", reqModel, {
        uncachedInputTokens: uncachedPure,
        cacheReadTokens: cached,
        cacheWriteTokens: cacheWrite,
        outputTokens: outTok,
      });
      sl.savings += estimateCacheSavingsUsd("codex", reqModel, cached);
    }
  }

  if (modelId && modelId !== "codex") {
    for (const [k, sl] of [...sliceMap.entries()]) {
      if (sl.modelId === "codex" && sl.requests === 0) {
        const target = getOrCreateSlice(sliceMap, sl.date, modelId);
        mergePlaceholderSlice(target, sl);
        sliceMap.delete(k);
      }
    }
  }

  const slices = [...sliceMap.values()].filter(
    (s) => s.requests > 0 || s.turns > 0 || s.cacheRead + s.uncachedInput + s.cacheWrite + s.output > 0,
  );
  if (slices.length === 0) {
    setCachedEntry(filePath, { mtimeMs: st.mtimeMs, size: st.size, session: null });
    return null;
  }

  const session: IndexedSession = {
    id: `codex:${sessionId}`,
    provider: "codex",
    title: title || `Codex ${sessionId.slice(0, 8)}`,
    cwd,
    primaryModelId: modelId,
    primaryModelLabel: formatModelLabel("codex", modelId, null),
    updatedAtMs: maxTs,
    slices,
  };

  setCachedEntry(filePath, { mtimeMs: st.mtimeMs, size: st.size, session });
  return session;
}

async function collectJsonlBounded(
  roots: readonly string[],
  concurrency = IO_CONCURRENCY,
): Promise<string[]> {
  const out: string[] = [];
  const queue: string[] = [...roots];
  let active = 0;

  return new Promise((resolve) => {
    const pump = () => {
      if (analyticsDisposed || (queue.length === 0 && active === 0)) {
        if (active === 0) resolve(out);
        return;
      }
      while (!analyticsDisposed && active < concurrency && queue.length > 0) {
        const dir = queue.shift()!;
        active += 1;
        fs.readdir(dir, { withFileTypes: true })
          .then((entries) => {
            if (analyticsDisposed) return;
            for (const entry of entries) {
              const full = join(dir, entry.name);
              if (entry.isDirectory()) {
                queue.push(full);
              } else if (entry.isFile() && entry.name.endsWith(".jsonl")) {
                out.push(full);
              }
            }
          })
          .catch(() => {
            // ignore absent or unreadable dir
          })
          .finally(() => {
            active -= 1;
            pump();
          });
      }
    };
    pump();
  });
}

async function scanAllSessions(force = false): Promise<IndexedSession[]> {
  if (analyticsDisposed) return [];
  analyticsAccessSeq += 1;
  await loadDiskIndexOnce();
  if (analyticsDisposed) return [];

  const now = Date.now();
  if (!force && allSessionsCache && now - allSessionsCache.at < FULL_SCAN_TTL_MS) {
    scheduleAllSessionsIdleEviction();
    return allSessionsCache.sessions;
  }
  if (!force && scanInFlight) {
    return scanInFlight;
  }

  let job: Promise<IndexedSession[]> | null = null;
  job = (async () => {
    const brainRoots: string[] = [];
    const envAgyHome = process.env.ANTIGRAVITY_HOME?.trim();
    if (envAgyHome) {
      brainRoots.push(join(envAgyHome, "brain"));
    }
    const defaultBrainRoot = join(homedir(), ".gemini", "antigravity-cli", "brain");
    if (!brainRoots.includes(defaultBrainRoot)) {
      brainRoots.push(defaultBrainRoot);
    }
    const claudeRoot = join(process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude"), "projects");
    const codexHome = process.env.CODEX_HOME || join(homedir(), ".codex");

    const [agyTasks, claudeFiles, codexFiles] = await Promise.all([
      (async () => {
        const out: Array<{ id: string; path: string }> = [];
        const seen = new Set<string>();
        for (const root of brainRoots) {
          const entries = await fs.readdir(root).catch(() => [] as string[]);
          for (const id of entries) {
            const p = join(root, id, ".system_generated", "logs", "transcript.jsonl");
            if (seen.has(p)) continue;
            seen.add(p);
            out.push({ id, path: p });
          }
        }
        return out;
      })(),
      (async () => {
        const out: string[] = [];
        let dirs: string[] = [];
        try {
          dirs = await fs.readdir(claudeRoot);
        } catch {
          return out;
        }
        await mapWithConcurrency(dirs, IO_CONCURRENCY, async (d) => {
          if (analyticsDisposed) return;
          let files: string[] = [];
          try {
            files = await fs.readdir(join(claudeRoot, d));
          } catch {
            return;
          }
          for (const f of files) {
            if (f.endsWith(".jsonl")) out.push(join(claudeRoot, d, f));
          }
        });
        return out;
      })(),
      collectJsonlBounded([join(codexHome, "sessions"), join(codexHome, "archived_sessions")]),
    ]);

    if (analyticsDisposed) return [];

    type ScanTask =
      | { kind: "antigravity"; id: string; path: string }
      | { kind: "claude"; path: string }
      | { kind: "codex"; path: string };

    const tasks: ScanTask[] = [
      ...agyTasks.map(({ id, path }) => ({
        kind: "antigravity" as const,
        id,
        path,
      })),
      ...claudeFiles.map((path) => ({ kind: "claude" as const, path })),
      ...codexFiles.map((path) => ({ kind: "codex" as const, path })),
    ];

    let scanTasks = tasks;
    if (tasks.length > MAX_FILE_INDEX_CACHE_ENTRIES) {
      const statted = await mapWithConcurrency(tasks, IO_CONCURRENCY, async (task) => {
        if (analyticsDisposed) return null;
        const st = await safeStat(task.path);
        return st ? { task, mtimeMs: st.mtimeMs } : null;
      });
      if (analyticsDisposed) return [];
      const existing = statted.filter(
        (entry): entry is { task: ScanTask; mtimeMs: number } => entry !== null,
      );
      existing.sort((a, b) => b.mtimeMs - a.mtimeMs);
      scanTasks = existing.slice(0, MAX_FILE_INDEX_CACHE_ENTRIES).map((entry) => entry.task);
    }

    const activePaths = new Set<string>(scanTasks.map((t) => t.path));
    for (const cachedPath of [...fileIndexCache.keys()]) {
      if (!activePaths.has(cachedPath)) {
        fileIndexCache.delete(cachedPath);
        diskCacheDirty = true;
      }
    }

    suppressDiskScheduleDepth += 1;
    let results: Array<IndexedSession | null>;
    try {
      results = await mapWithConcurrency(scanTasks, IO_CONCURRENCY, async (task) => {
        if (analyticsDisposed) return null;
        try {
          if (task.kind === "antigravity") return await indexAntigravityFile(task.id, task.path);
          if (task.kind === "claude") return await indexClaudeFile(task.path);
          return await indexCodexFile(task.path);
        } catch {
          return null;
        }
      });
    } finally {
      suppressDiskScheduleDepth = Math.max(0, suppressDiskScheduleDepth - 1);
    }

    if (analyticsDisposed) return [];

    if (diskCacheDirty) {
      scheduleDiskSave();
    }

    const sessions = results.filter((s): s is IndexedSession => s !== null);
    const completedAt = Date.now();
    allSessionsCache = { at: completedAt, sessions };
    scheduleAllSessionsIdleEviction();
    todaySummaryStale = false;
    todayMonthSummaryCache = recomputeTodayMonthSummary(sessions, completedAt);
    return sessions;
  })();

  scanInFlight = job;
  try {
    return await job;
  } finally {
    if (scanInFlight === job) scanInFlight = null;
    scheduleAllSessionsIdleEviction();
  }
}

function quantizeLevel(value: number, max: number): number {
  if (value <= 0 || max <= 0) return 0;
  const ratio = value / max;
  if (ratio >= 0.72) return 4;
  if (ratio >= 0.42) return 3;
  if (ratio >= 0.18) return 2;
  return 1;
}

function providerLabel(p: TrackedProvider): string {
  if (p === "antigravity") return "Antigravity";
  if (p === "claude") return "Claude Code";
  return "Codex";
}

function computeRangeBounds(
  range: TimeRange,
  today: Date,
): {
  startKey: string | null;
  endKey: string;
  prevStartKey: string | null;
  prevEndKey: string | null;
} {
  const endKey = dateKeyFromParts(today);
  if (range === "all") {
    return { startKey: null, endKey, prevStartKey: null, prevEndKey: null };
  }
  const spanDays = range === "today" ? 1 : range === "7d" ? 7 : 30;
  const start = new Date(today);
  start.setDate(today.getDate() - (spanDays - 1));
  const prevEnd = new Date(start);
  prevEnd.setDate(start.getDate() - 1);
  const prevStart = new Date(prevEnd);
  prevStart.setDate(prevEnd.getDate() - (spanDays - 1));
  return {
    startKey: dateKeyFromParts(start),
    endKey,
    prevStartKey: dateKeyFromParts(prevStart),
    prevEndKey: dateKeyFromParts(prevEnd),
  };
}

function dayIndexMon0(dateKey: string): number {
  const parts = dateKey.split("-").map(Number);
  if (parts.length !== 3) return 0;
  const d = new Date(parts[0]!, (parts[1]! || 1) - 1, parts[2]! || 1);
  return (d.getDay() + 6) % 7;
}

function nextDateKey(dateKey: string): string {
  const parts = dateKey.split("-").map(Number);
  const d = new Date(parts[0]!, (parts[1]! || 1) - 1, parts[2]! || 1);
  d.setDate(d.getDate() + 1);
  return dateKeyFromParts(d);
}

export async function buildGlobalInsights(options?: {
  provider?: ProviderFilter;
  range?: TimeRange;
  query?: string;
  sortBy?: SessionSortKey;
  date?: string;
  forceRefresh?: boolean;
}): Promise<GlobalInsights> {
  const filter: ProviderFilter = options?.provider ?? "all";
  const range: TimeRange = options?.range ?? "30d";
  const query = (options?.query ?? "").trim().toLowerCase();
  const sortBy: SessionSortKey = options?.sortBy ?? "updated";
  const dateFilter = (options?.date ?? "").trim() || null;
  const now = Date.now();

  touchAnalyticsAccess();
  let allSessions: IndexedSession[];
  try {
    allSessions = await scanAllSessions(options?.forceRefresh === true);
  } finally {
    scheduleAllSessionsIdleEviction();
  }

  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const bounds = computeRangeBounds(range, today);

  const inRange = (dateKey: string): boolean => {
    if (bounds.startKey && dateKey < bounds.startKey) return false;
    return dateKey <= bounds.endKey;
  };
  const inPrevRange = (dateKey: string): boolean => {
    if (!bounds.prevStartKey || !bounds.prevEndKey) return false;
    return dateKey >= bounds.prevStartKey && dateKey <= bounds.prevEndKey;
  };

  // 1. Per-provider overview totals (always across all 3 providers, scoped to selected time range)
  const providerOrder: TrackedProvider[] = ["antigravity", "claude", "codex"];
  interface ProvAgg {
    sessions: Set<string>;
    turns: number;
    requests: number;
    totalTokens: number;
    cacheReadTokens: number;
    uncachedInputTokens: number;
    cacheWriteTokens: number;
    estimatedCostUsd: number;
    toolCalls: number;
    decodeOut: number;
    decodeMs: number;
    models: Map<
      string,
      {
        requests: number;
        totalTokens: number;
        cacheRead: number;
        uncached: number;
        cacheWrite: number;
        cost: number;
        decodeOut: number;
        decodeMs: number;
      }
    >;
  }
  const providerMap = new Map<TrackedProvider, ProvAgg>();
  for (const p of providerOrder) {
    providerMap.set(p, {
      sessions: new Set(),
      turns: 0,
      requests: 0,
      totalTokens: 0,
      cacheReadTokens: 0,
      uncachedInputTokens: 0,
      cacheWriteTokens: 0,
      estimatedCostUsd: 0,
      toolCalls: 0,
      decodeOut: 0,
      decodeMs: 0,
      models: new Map(),
    });
  }

  for (const s of allSessions) {
    const pAgg = providerMap.get(s.provider)!;
    let sessionTouched = false;
    for (const sl of s.slices) {
      if (!inRange(sl.date)) continue;
      sessionTouched = true;
      const tok = sl.cacheRead + sl.uncachedInput + sl.cacheWrite + sl.output;
      pAgg.turns += sl.turns;
      pAgg.requests += sl.requests;
      pAgg.totalTokens += tok;
      pAgg.cacheReadTokens += sl.cacheRead;
      pAgg.uncachedInputTokens += sl.uncachedInput;
      pAgg.cacheWriteTokens += sl.cacheWrite;
      pAgg.estimatedCostUsd += sl.cost;
      pAgg.toolCalls += sl.toolCalls;
      pAgg.decodeOut += sl.decodeOutTokens;
      pAgg.decodeMs += sl.decodeMs;

      if (sl.requests > 0 || tok > 0) {
        let pm = pAgg.models.get(sl.modelId);
        if (!pm) {
          pm = {
            requests: 0,
            totalTokens: 0,
            cacheRead: 0,
            uncached: 0,
            cacheWrite: 0,
            cost: 0,
            decodeOut: 0,
            decodeMs: 0,
          };
          pAgg.models.set(sl.modelId, pm);
        }
        pm.requests += sl.requests;
        pm.totalTokens += tok;
        pm.cacheRead += sl.cacheRead;
        pm.uncached += sl.uncachedInput;
        pm.cacheWrite += sl.cacheWrite;
        pm.cost += sl.cost;
        pm.decodeOut += sl.decodeOutTokens;
        pm.decodeMs += sl.decodeMs;
      }
    }
    if (sessionTouched && !s.isSubagent) pAgg.sessions.add(s.id);
  }

  const providerTotals: ProviderTotals[] = providerOrder.map((p) => {
    const agg = providerMap.get(p)!;
    const topModels: ProviderTopModel[] = [...agg.models.entries()]
      .map(([mId, m]) => ({
        modelId: mId,
        modelLabel: formatModelLabel(p, mId, null),
        requests: m.requests,
        totalTokens: m.totalTokens,
        estimatedCostUsd: Math.round(m.cost * 100) / 100,
        cacheHitRatePct: computeCacheHitPct(m.cacheRead, m.uncached, m.cacheWrite),
        avgTokPerSec: m.decodeMs > 0 ? sanitizeTokPerSec(m.decodeOut / (m.decodeMs / 1000)) : null,
      }))
      .sort((a, b) => b.totalTokens - a.totalTokens)
      .slice(0, 3);

    return {
      provider: p,
      label: providerLabel(p),
      sessions: agg.sessions.size,
      turns: agg.turns,
      requests: agg.requests,
      totalTokens: agg.totalTokens,
      cacheReadTokens: agg.cacheReadTokens,
      cacheHitRatePct: computeCacheHitPct(agg.cacheReadTokens, agg.uncachedInputTokens, agg.cacheWriteTokens),
      estimatedCostUsd: Math.round(agg.estimatedCostUsd * 100) / 100,
      toolCalls: agg.toolCalls,
      avgTokPerSec: agg.decodeMs > 0 ? sanitizeTokPerSec(agg.decodeOut / (agg.decodeMs / 1000)) : null,
      topModels,
    };
  });

  // 2. Scoped aggregation (filtered by provider)
  const scopedSessions =
    filter === "all" ? allSessions : allSessions.filter((s) => s.provider === filter);

  const recentThreshold = now - 24 * 3600_000;
  let totalTurns = 0;
  let totalTokens = 0;
  let totalCacheReadTokens = 0;
  let totalUncachedInputTokens = 0;
  let totalCacheWriteTokens = 0;
  let totalOutputTokens = 0;
  let totalThinkingTokens = 0;
  let estimatedCostUsd = 0;
  let totalCacheSavingsUsd = 0;
  let pricedSessions = 0;
  let recentActiveSessions = 0;
  let totalToolCalls = 0;
  let totalModelCalls = 0;
  let totalActiveDurationMs = 0;
  let totalDecodeOut = 0;
  let totalDecodeMs = 0;
  let peakDecodeTokPerSec = 0;
  let totalTtftSumMs = 0;
  let totalTtftCount = 0;
  let prevPeriodCost = 0;
  let prevPeriodTokens = 0;

  // All-time daily aggregation (feeds 30d/14d/7d charts, 48w heatmap, streaks)
  interface DayAgg {
    sessions: Set<string>;
    turns: number;
    requests: number;
    totalTokens: number;
    cacheReadTokens: number;
    uncachedInputTokens: number;
    cacheWriteTokens: number;
    outputTokens: number;
    thinkingTokens: number;
    estimatedCostUsd: number;
    antigravityTokens: number;
    claudeTokens: number;
    codexTokens: number;
    antigravityCostUsd: number;
    claudeCostUsd: number;
    codexCostUsd: number;
    antigravityRequests: number;
    claudeRequests: number;
    codexRequests: number;
  }
  const dailyAggAll = new Map<string, DayAgg>();
  const rangeActiveDateSet = new Set<string>();

  // Weekday distribution (scoped to selected range)
  const weekdayAgg = Array.from({ length: 7 }, (_, dayIndex) => ({
    dayIndex,
    totalTokens: 0,
    estimatedCostUsd: 0,
    sessions: new Set<string>(),
  }));

  // Per-model aggregation (scoped to selected range)
  const modelAgg = new Map<
    string,
    {
      provider: TrackedProvider;
      modelId: string;
      sessions: Set<string>;
      requests: number;
      totalTokens: number;
      cacheReadTokens: number;
      uncachedInputTokens: number;
      cacheWriteTokens: number;
      outputTokens: number;
      thinkingTokens: number;
      estimatedCostUsd: number;
      decodeOut: number;
      decodeMs: number;
      peakTokPerSec: number;
      speedSamples: number;
      ttftSumMs: number;
      ttftCount: number;
    }
  >();

  // Scoped session rows (aggregated strictly within selected time range)
  const rangedSessions: Array<{
    row: SessionSummaryRow;
    updatedAtMs: number;
    isSubagent: boolean;
  }> = [];
  let topLevelSessionCount = 0;

  for (const s of scopedSessions) {
    let sTurns = 0;
    let sRequests = 0;
    let sToolCalls = 0;
    let sCacheRead = 0;
    let sUncached = 0;
    let sCacheWrite = 0;
    let sOutput = 0;
    let sCost = 0;
    let sSavings = 0;
    let sDuration = 0;
    let sDecodeOut = 0;
    let sDecodeMs = 0;
    const sDates = new Set<string>();

    for (const sl of s.slices) {
      const tok = sl.cacheRead + sl.uncachedInput + sl.cacheWrite + sl.output;

      // Always populate all-time daily map for charts / 48w heatmap / streaks
      let dayBucket = dailyAggAll.get(sl.date);
      if (!dayBucket) {
        dayBucket = {
          sessions: new Set<string>(),
          turns: 0,
          requests: 0,
          totalTokens: 0,
          cacheReadTokens: 0,
          uncachedInputTokens: 0,
          cacheWriteTokens: 0,
          outputTokens: 0,
          thinkingTokens: 0,
          estimatedCostUsd: 0,
          antigravityTokens: 0,
          claudeTokens: 0,
          codexTokens: 0,
          antigravityCostUsd: 0,
          claudeCostUsd: 0,
          codexCostUsd: 0,
          antigravityRequests: 0,
          claudeRequests: 0,
          codexRequests: 0,
        };
        dailyAggAll.set(sl.date, dayBucket);
      }
      if (!s.isSubagent) dayBucket.sessions.add(s.id);
      dayBucket.turns += sl.turns;
      dayBucket.requests += sl.requests;
      dayBucket.totalTokens += tok;
      dayBucket.cacheReadTokens += sl.cacheRead;
      dayBucket.uncachedInputTokens += sl.uncachedInput;
      dayBucket.cacheWriteTokens += sl.cacheWrite;
      dayBucket.outputTokens += sl.output;
      dayBucket.thinkingTokens += sl.thinking;
      dayBucket.estimatedCostUsd += sl.cost;
      if (s.provider === "antigravity") {
        dayBucket.antigravityTokens += tok;
        dayBucket.antigravityCostUsd += sl.cost;
        dayBucket.antigravityRequests += sl.requests;
      } else if (s.provider === "claude") {
        dayBucket.claudeTokens += tok;
        dayBucket.claudeCostUsd += sl.cost;
        dayBucket.claudeRequests += sl.requests;
      } else {
        dayBucket.codexTokens += tok;
        dayBucket.codexCostUsd += sl.cost;
        dayBucket.codexRequests += sl.requests;
      }

      if (inPrevRange(sl.date)) {
        prevPeriodCost += sl.cost;
        prevPeriodTokens += tok;
      }

      if (!inRange(sl.date)) continue;

      sDates.add(sl.date);
      rangeActiveDateSet.add(sl.date);
      sTurns += sl.turns;
      sRequests += sl.requests;
      sToolCalls += sl.toolCalls;
      sCacheRead += sl.cacheRead;
      sUncached += sl.uncachedInput;
      sCacheWrite += sl.cacheWrite;
      sOutput += sl.output;
      sCost += sl.cost;
      sSavings += sl.savings;
      sDuration += sl.activeDurationMs;
      sDecodeOut += sl.decodeOutTokens;
      sDecodeMs += sl.decodeMs;

      totalTurns += sl.turns;
      totalTokens += tok;
      totalCacheReadTokens += sl.cacheRead;
      totalUncachedInputTokens += sl.uncachedInput;
      totalCacheWriteTokens += sl.cacheWrite;
      totalOutputTokens += sl.output;
      totalThinkingTokens += sl.thinking;
      estimatedCostUsd += sl.cost;
      totalCacheSavingsUsd += sl.savings;
      totalToolCalls += sl.toolCalls;
      totalModelCalls += sl.requests;
      totalActiveDurationMs += sl.activeDurationMs;
      totalDecodeOut += sl.decodeOutTokens;
      totalDecodeMs += sl.decodeMs;
      if (sl.peakDecodeTokPerSec > peakDecodeTokPerSec) peakDecodeTokPerSec = sl.peakDecodeTokPerSec;
      totalTtftSumMs += sl.ttftSumMs;
      totalTtftCount += sl.ttftCount;

      const wd = weekdayAgg[dayIndexMon0(sl.date)]!;
      wd.totalTokens += tok;
      wd.estimatedCostUsd += sl.cost;
      if (!s.isSubagent) wd.sessions.add(s.id);

      if (sl.requests > 0 || tok > 0) {
        const mKey = `${s.provider}::${sl.modelId}`;
        let mAgg = modelAgg.get(mKey);
        if (!mAgg) {
          mAgg = {
            provider: s.provider,
            modelId: sl.modelId,
            sessions: new Set<string>(),
            requests: 0,
            totalTokens: 0,
            cacheReadTokens: 0,
            uncachedInputTokens: 0,
            cacheWriteTokens: 0,
            outputTokens: 0,
            thinkingTokens: 0,
            estimatedCostUsd: 0,
            decodeOut: 0,
            decodeMs: 0,
            peakTokPerSec: 0,
            speedSamples: 0,
            ttftSumMs: 0,
            ttftCount: 0,
          };
          modelAgg.set(mKey, mAgg);
        }
        if (!s.isSubagent) mAgg.sessions.add(s.id);
        mAgg.requests += sl.requests;
        mAgg.totalTokens += tok;
        mAgg.cacheReadTokens += sl.cacheRead;
        mAgg.uncachedInputTokens += sl.uncachedInput;
        mAgg.cacheWriteTokens += sl.cacheWrite;
        mAgg.outputTokens += sl.output;
        mAgg.thinkingTokens += sl.thinking;
        mAgg.estimatedCostUsd += sl.cost;
        mAgg.decodeOut += sl.decodeOutTokens;
        mAgg.decodeMs += sl.decodeMs;
        mAgg.speedSamples += sl.speedSamples;
        if (sl.peakDecodeTokPerSec > mAgg.peakTokPerSec) mAgg.peakTokPerSec = sl.peakDecodeTokPerSec;
        mAgg.ttftSumMs += sl.ttftSumMs;
        mAgg.ttftCount += sl.ttftCount;
      }
    }

    const sTotalTok = sCacheRead + sUncached + sCacheWrite + sOutput;
    if (sDates.size === 0) continue;

    if (!s.isSubagent) {
      topLevelSessionCount += 1;
      if (sCost > 0) pricedSessions += 1;
      if (s.updatedAtMs >= recentThreshold) recentActiveSessions += 1;
    }

    rangedSessions.push({
      updatedAtMs: s.updatedAtMs,
      isSubagent: s.isSubagent === true,
      row: {
        id: s.id,
        provider: s.provider,
        title: s.title,
        cwd: s.cwd,
        modelId: s.primaryModelId,
        modelLabel: s.primaryModelLabel,
        turns: Math.max(sTurns, sRequests > 0 ? 1 : 0),
        requests: sRequests,
        toolCalls: sToolCalls,
        totalTokens: sTotalTok,
        cacheReadTokens: sCacheRead,
        cacheHitRatePct: computeCacheHitPct(sCacheRead, sUncached, sCacheWrite),
        estimatedCostUsd: Math.round(sCost * 100) / 100,
        cacheSavingsUsd: Math.round(sSavings * 100) / 100,
        activeDurationMs: sDuration,
        avgTokPerSec: sDecodeMs > 0 ? sanitizeTokPerSec(sDecodeOut / (sDecodeMs / 1000)) : null,
        activeDates: [...sDates].sort(),
        updatedAt: new Date(s.updatedAtMs).toISOString(),
      },
    });
  }

  // Build daily buckets (last 30d / 14d / 7d)
  const buildDayBucket = (d: Date): DailyBucket => {
    const dateKey = dateKeyFromParts(d);
    const agg = dailyAggAll.get(dateKey);
    const cacheRead = agg?.cacheReadTokens ?? 0;
    const uncachedIn = agg?.uncachedInputTokens ?? 0;
    const cacheWrite = agg?.cacheWriteTokens ?? 0;
    const out = agg?.outputTokens ?? 0;
    const think = agg?.thinkingTokens ?? 0;
    return {
      date: dateKey,
      label: shortDateLabel(dateKey),
      sessions: agg?.sessions.size ?? 0,
      turns: agg?.turns ?? 0,
      requests: agg?.requests ?? 0,
      totalTokens: agg?.totalTokens ?? 0,
      cacheReadTokens: cacheRead,
      uncachedInputTokens: uncachedIn,
      cacheWriteTokens: cacheWrite,
      outputTokens: out,
      thinkingTokens: think,
      uncachedAndOutputTokens: uncachedIn + cacheWrite + out,
      cacheHitRatePct: computeCacheHitPct(cacheRead, uncachedIn, cacheWrite),
      estimatedCostUsd: Math.round((agg?.estimatedCostUsd ?? 0) * 100) / 100,
      antigravityTokens: agg?.antigravityTokens ?? 0,
      claudeTokens: agg?.claudeTokens ?? 0,
      codexTokens: agg?.codexTokens ?? 0,
      antigravityCostUsd: Math.round((agg?.antigravityCostUsd ?? 0) * 100) / 100,
      claudeCostUsd: Math.round((agg?.claudeCostUsd ?? 0) * 100) / 100,
      codexCostUsd: Math.round((agg?.codexCostUsd ?? 0) * 100) / 100,
      antigravityRequests: agg?.antigravityRequests ?? 0,
      claudeRequests: agg?.claudeRequests ?? 0,
      codexRequests: agg?.codexRequests ?? 0,
    };
  };

  const last30Days: DailyBucket[] = [];
  for (let offset = 29; offset >= 0; offset -= 1) {
    const d = new Date(today);
    d.setDate(today.getDate() - offset);
    last30Days.push(buildDayBucket(d));
  }
  const last14Days = last30Days.slice(-14);
  const last7Days = last30Days.slice(-7);
  const last7DaysTotalTokens = last7Days.reduce((acc, b) => acc + b.totalTokens, 0);

  // Peak day inside selected range
  let peakDayDate: string | null = null;
  let peakDayTokens = 0;
  let peakDayCost = 0;
  let peakDaySessions = 0;
  for (const [dateKey, agg] of dailyAggAll.entries()) {
    if (!inRange(dateKey)) continue;
    if (agg.totalTokens > peakDayTokens) {
      peakDayTokens = agg.totalTokens;
      peakDayDate = dateKey;
      peakDayCost = Math.round(agg.estimatedCostUsd * 100) / 100;
      peakDaySessions = agg.sessions.size;
    }
  }

  // Build 48-week Monday-aligned heatmap
  const todayDowMon0 = (today.getDay() + 6) % 7;
  const currentWeekMonday = new Date(today);
  currentWeekMonday.setDate(today.getDate() - todayDowMon0);

  const heatmapStart = new Date(currentWeekMonday);
  heatmapStart.setDate(currentWeekMonday.getDate() - (HEATMAP_WEEKS - 1) * 7);

  const todayKey = dateKeyFromParts(today);
  const rawHeatmap: Array<{
    date: string;
    month: number;
    dayOfWeek: number;
    inFuture: boolean;
    sessions: number;
    tokens: number;
    cost: number;
    cacheHitRatePct: number | null;
  }> = [];

  let peakDailySessions = 0;
  let peakDailyTokens = 0;
  let peakDailyCost = 0;
  let activeDays = 0;

  for (let i = 0; i < HEATMAP_WEEKS * 7; i += 1) {
    const d = new Date(heatmapStart);
    d.setDate(heatmapStart.getDate() + i);
    const key = dateKeyFromParts(d);
    const inFuture = key > todayKey;
    const agg = !inFuture ? dailyAggAll.get(key) : undefined;
    const sessions = agg?.sessions.size ?? 0;
    const tokens = agg?.totalTokens ?? 0;
    const cost = Math.round((agg?.estimatedCostUsd ?? 0) * 100) / 100;
    const hit = agg
      ? computeCacheHitPct(agg.cacheReadTokens, agg.uncachedInputTokens, agg.cacheWriteTokens)
      : null;
    if (sessions > 0 || tokens > 0) activeDays += 1;
    if (sessions > peakDailySessions) peakDailySessions = sessions;
    if (tokens > peakDailyTokens) peakDailyTokens = tokens;
    if (cost > peakDailyCost) peakDailyCost = cost;

    rawHeatmap.push({
      date: key,
      month: d.getMonth() + 1,
      dayOfWeek: i % 7,
      inFuture,
      sessions,
      tokens,
      cost,
      cacheHitRatePct: hit,
    });
  }

  const heatmap: HeatmapCell[] = rawHeatmap.map((cell) => ({
    ...cell,
    sessionLevel: cell.inFuture ? 0 : quantizeLevel(cell.sessions, peakDailySessions),
    tokenLevel: cell.inFuture ? 0 : quantizeLevel(cell.tokens, peakDailyTokens),
    costLevel: cell.inFuture ? 0 : quantizeLevel(cell.cost, peakDailyCost),
  }));

  // Compute current active streak & all-time longest streak
  const hasDayActivity = (agg: DayAgg | undefined): boolean =>
    Boolean(agg && (agg.sessions.size > 0 || agg.totalTokens > 0));
  let streakDays = 0;
  const cursor = new Date(today);
  if (!hasDayActivity(dailyAggAll.get(dateKeyFromParts(cursor)))) {
    cursor.setDate(cursor.getDate() - 1);
  }
  while (hasDayActivity(dailyAggAll.get(dateKeyFromParts(cursor))) && streakDays < 365) {
    streakDays += 1;
    cursor.setDate(cursor.getDate() - 1);
  }

  const sortedActiveDates = [...dailyAggAll.entries()]
    .filter(([, agg]) => hasDayActivity(agg))
    .map(([dk]) => dk)
    .sort();
  let longestStreakDays = streakDays;
  let runLen = 0;
  let expectedNext: string | null = null;
  for (const dk of sortedActiveDates) {
    if (expectedNext !== null && dk === expectedNext) {
      runLen += 1;
    } else {
      runLen = 1;
    }
    if (runLen > longestStreakDays) longestStreakDays = runLen;
    expectedNext = nextDateKey(dk);
  }

  // Weekday distribution (Mon..Sun)
  const weekdayTotalTokens = weekdayAgg.reduce((acc, w) => acc + w.totalTokens, 0);
  const weekdayDistribution: WeekdayBucket[] = weekdayAgg.map((w) => ({
    dayIndex: w.dayIndex,
    totalTokens: w.totalTokens,
    estimatedCostUsd: Math.round(w.estimatedCostUsd * 100) / 100,
    sessions: w.sessions.size,
    sharePct:
      weekdayTotalTokens > 0 ? Math.round((w.totalTokens / weekdayTotalTokens) * 1000) / 10 : 0,
  }));

  // Model breakdown with speed + effective $/1M
  const modelBreakdown: ModelUsageRow[] = [...modelAgg.values()]
    .map((m) => {
      const avgSpd = m.decodeMs > 0 ? sanitizeTokPerSec(m.decodeOut / (m.decodeMs / 1000)) : null;
      const effPer1M =
        m.totalTokens > 0 && m.estimatedCostUsd > 0
          ? Math.round((m.estimatedCostUsd / (m.totalTokens / 1_000_000)) * 100) / 100
          : null;
      return {
        provider: m.provider,
        modelId: m.modelId,
        modelLabel: formatModelLabel(m.provider, m.modelId, null),
        sessions: m.sessions.size,
        requests: m.requests,
        totalTokens: m.totalTokens,
        cacheReadTokens: m.cacheReadTokens,
        uncachedInputTokens: m.uncachedInputTokens,
        cacheWriteTokens: m.cacheWriteTokens,
        outputTokens: m.outputTokens,
        thinkingTokens: m.thinkingTokens,
        cacheHitRatePct: computeCacheHitPct(m.cacheReadTokens, m.uncachedInputTokens, m.cacheWriteTokens),
        estimatedCostUsd: Math.round(m.estimatedCostUsd * 100) / 100,
        effectiveCostPer1M: effPer1M,
        avgTokPerSec: avgSpd,
        peakTokPerSec: m.peakTokPerSec > 0 ? Math.round(m.peakTokPerSec * 10) / 10 : avgSpd,
        avgTtftMs: m.ttftCount > 0 ? Math.round(m.ttftSumMs / m.ttftCount) : null,
        speedSampleCount: m.speedSamples,
        sharePct: totalTokens > 0 ? Math.round((m.totalTokens / totalTokens) * 1000) / 10 : 0,
      };
    })
    .sort((a, b) => b.totalTokens - a.totalTokens);

  // Filter & sort session rows
  const matchingSessions =
    query || dateFilter
      ? rangedSessions.filter(({ row }) => {
          if (dateFilter && !row.activeDates.includes(dateFilter)) return false;
          if (!query) return true;
          return `${row.title} ${row.modelLabel} ${row.provider} ${row.cwd ?? ""}`.toLowerCase().includes(query);
        })
      : [...rangedSessions];

  matchingSessions.sort((a, b) => {
    if (sortBy === "tokens") return b.row.totalTokens - a.row.totalTokens;
    if (sortBy === "cost") return b.row.estimatedCostUsd - a.row.estimatedCostUsd;
    return b.updatedAtMs - a.updatedAtMs;
  });

  const sessions = matchingSessions.slice(0, 400).map((item) => item.row);

  const roundedCost = Math.round(estimatedCostUsd * 100) / 100;
  const roundedSavings = Math.round(totalCacheSavingsUsd * 100) / 100;
  const rangeActiveDays = rangeActiveDateSet.size;
  const effectiveCostPer1M =
    totalTokens > 0 && estimatedCostUsd > 0
      ? Math.round((estimatedCostUsd / (totalTokens / 1_000_000)) * 100) / 100
      : null;
  const avgCostPerActiveDay =
    rangeActiveDays > 0 && estimatedCostUsd > 0
      ? Math.round((estimatedCostUsd / rangeActiveDays) * 100) / 100
      : null;
  const cacheSavingsRatePct =
    roundedCost + roundedSavings > 0
      ? Math.round((roundedSavings / (roundedCost + roundedSavings)) * 1000) / 10
      : null;

  const hasPrevWindow = range !== "all" && prevPeriodTokens > 0;
  const costDeltaPct =
    hasPrevWindow && prevPeriodCost > 0.01
      ? Math.round(((estimatedCostUsd - prevPeriodCost) / prevPeriodCost) * 100)
      : null;
  const tokensDeltaPct =
    hasPrevWindow && prevPeriodTokens > 0
      ? Math.round(((totalTokens - prevPeriodTokens) / prevPeriodTokens) * 100)
      : null;

  const avgDecodeTokPerSec =
    totalDecodeMs > 0 ? sanitizeTokPerSec(totalDecodeOut / (totalDecodeMs / 1000)) : null;

  return {
    filter,
    range,
    rangeStartDate: bounds.startKey,
    rangeEndDate: bounds.endKey,
    summary: {
      totalSessions: topLevelSessionCount,
      recentActiveSessions,
      totalTurns,
      totalTokens,
      totalCacheReadTokens,
      totalUncachedInputTokens,
      totalCacheWriteTokens,
      totalOutputTokens,
      totalThinkingTokens,
      avgCacheHitRatePct: computeCacheHitPct(
        totalCacheReadTokens,
        totalUncachedInputTokens,
        totalCacheWriteTokens,
      ),
      estimatedCostUsd: roundedCost,
      cacheSavingsUsd: roundedSavings,
      cacheSavingsRatePct,
      effectiveCostPer1M,
      avgCostPerActiveDay,
      previousPeriodCostUsd: hasPrevWindow ? Math.round(prevPeriodCost * 100) / 100 : null,
      costDeltaPct,
      previousPeriodTokens: hasPrevWindow ? prevPeriodTokens : null,
      tokensDeltaPct,
      pricedSessions,
      totalToolCalls,
      totalModelCalls,
      totalActiveDurationMs,
      avgDecodeTokPerSec,
      peakDecodeTokPerSec:
        peakDecodeTokPerSec > 0 ? Math.round(peakDecodeTokPerSec * 10) / 10 : avgDecodeTokPerSec,
      avgTtftMs: totalTtftCount > 0 ? Math.round(totalTtftSumMs / totalTtftCount) : null,
      last7DaysTotalTokens,
      rangeActiveDays,
      activeDays,
      streakDays,
      longestStreakDays,
      peakDailySessions,
      peakDailyTokens,
      peakDailyCost,
      peakDayDate,
      peakDayTokens,
      peakDayCost,
      peakDaySessions,
    },
    providerTotals,
    last7Days,
    last14Days,
    last30Days,
    heatmap,
    weekdayDistribution,
    modelBreakdown,
    sessions,
    updatedAt: new Date(now).toISOString(),
  };
}

function computeReceiptBounds(
  period: ReceiptPeriod,
  offset: number,
  today: Date,
): { startKey: string | null; endKey: string; periodTotalDays: number } {
  const safeOffset = Math.min(0, Math.trunc(offset));
  if (period === "all") {
    return { startKey: null, endKey: dateKeyFromParts(today), periodTotalDays: 0 };
  }

  if (period === "day") {
    const target = new Date(today);
    target.setDate(today.getDate() + safeOffset);
    const key = dateKeyFromParts(target);
    return { startKey: key, endKey: key, periodTotalDays: 1 };
  }

  if (period === "week") {
    // 7-day rolling window aligned to today when offset === 0, stepping cleanly by 7 days
    const end = new Date(today);
    end.setDate(today.getDate() + safeOffset * 7);
    const start = new Date(end);
    start.setDate(end.getDate() - 6);
    return { startKey: dateKeyFromParts(start), endKey: dateKeyFromParts(end), periodTotalDays: 7 };
  }

  // period === "month": calendar month (current month when offset === 0, stepping by whole months)
  const monthRef = new Date(today.getFullYear(), today.getMonth() + safeOffset, 1);
  const start = new Date(monthRef.getFullYear(), monthRef.getMonth(), 1);
  const lastDayOfMonth = new Date(monthRef.getFullYear(), monthRef.getMonth() + 1, 0);
  const end = safeOffset === 0 && lastDayOfMonth > today ? new Date(today) : lastDayOfMonth;
  const periodTotalDays = lastDayOfMonth.getDate();
  return {
    startKey: dateKeyFromParts(start),
    endKey: dateKeyFromParts(end),
    periodTotalDays,
  };
}

export async function buildUsageReceipt(options?: {
  period?: ReceiptPeriod;
  offset?: number;
  provider?: ProviderFilter;
  forceRefresh?: boolean;
}): Promise<UsageReceiptData> {
  const period: ReceiptPeriod = options?.period ?? "week";
  const offset = Math.min(0, Math.trunc(options?.offset ?? 0));
  const filter: ProviderFilter = options?.provider ?? "all";
  const now = Date.now();

  touchAnalyticsAccess();
  let allSessions: IndexedSession[];
  try {
    allSessions = await scanAllSessions(options?.forceRefresh === true);
  } finally {
    scheduleAllSessionsIdleEviction();
  }
  const scopedSessions =
    filter === "all" ? allSessions : allSessions.filter((s) => s.provider === filter);

  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const todayKey = dateKeyFromParts(today);
  const bounds = computeReceiptBounds(period, offset, today);

  const inRange = (dateKey: string): boolean => {
    if (bounds.startKey && dateKey < bounds.startKey) return false;
    return dateKey <= bounds.endKey;
  };

  // All-time daily totals for streak & 30d active daily baseline comparison
  const allDaily = new Map<string, { tokens: number; cost: number; sessions: Set<string> }>();
  const activeDatesInPeriod = new Set<string>();
  const activeSessionsInPeriod = new Set<string>();
  let earliestActiveDate: string | null = null;

  let totalCostUsd = 0;
  let cacheSavingsUsd = 0;
  let totalTokens = 0;
  let inputTokens = 0;
  let cacheReadTokens = 0;
  let outputTokens = 0;
  let thinkingTokens = 0;
  let totalUncachedPure = 0;
  let totalCacheWrite = 0;
  let requests = 0;
  let turns = 0;

  interface ProvBucket {
    provider: TrackedProvider;
    requests: number;
    totalTokens: number;
    estimatedCostUsd: number;
    models: Map<string, { requests: number; totalTokens: number; cost: number }>;
  }
  const provMap = new Map<TrackedProvider, ProvBucket>();

  for (const s of scopedSessions) {
    for (const sl of s.slices) {
      const tok = sl.cacheRead + sl.uncachedInput + sl.cacheWrite + sl.output;
      if (tok <= 0 && sl.requests <= 0 && sl.turns <= 0) continue;

      let dayRec = allDaily.get(sl.date);
      if (!dayRec) {
        dayRec = { tokens: 0, cost: 0, sessions: new Set() };
        allDaily.set(sl.date, dayRec);
      }
      dayRec.tokens += tok;
      dayRec.cost += sl.cost;
      if (!s.isSubagent) dayRec.sessions.add(s.id);

      if (!inRange(sl.date)) continue;

      if (earliestActiveDate === null || sl.date < earliestActiveDate) {
        earliestActiveDate = sl.date;
      }
      activeDatesInPeriod.add(sl.date);
      if (!s.isSubagent) activeSessionsInPeriod.add(s.id);

      totalCostUsd += sl.cost;
      cacheSavingsUsd += sl.savings;
      totalTokens += tok;
      inputTokens += sl.uncachedInput + sl.cacheWrite;
      totalUncachedPure += sl.uncachedInput;
      totalCacheWrite += sl.cacheWrite;
      cacheReadTokens += sl.cacheRead;
      outputTokens += sl.output;
      thinkingTokens += sl.thinking;
      requests += sl.requests;
      turns += sl.turns;

      let pb = provMap.get(s.provider);
      if (!pb) {
        pb = {
          provider: s.provider,
          requests: 0,
          totalTokens: 0,
          estimatedCostUsd: 0,
          models: new Map(),
        };
        provMap.set(s.provider, pb);
      }
      pb.requests += sl.requests;
      pb.totalTokens += tok;
      pb.estimatedCostUsd += sl.cost;

      if (sl.requests > 0 || tok > 0) {
        let mb = pb.models.get(sl.modelId);
        if (!mb) {
          mb = { requests: 0, totalTokens: 0, cost: 0 };
          pb.models.set(sl.modelId, mb);
        }
        mb.requests += sl.requests;
        mb.totalTokens += tok;
        mb.cost += sl.cost;
      }
    }
  }

  // Current streak (all-time, ending today or yesterday)
  const hasReceiptDayActivity = (
    agg: { tokens: number; cost: number; sessions: Set<string> } | undefined,
  ): boolean => Boolean(agg && (agg.sessions.size > 0 || agg.tokens > 0));
  let streakDays = 0;
  const cursor = new Date(today);
  if (!hasReceiptDayActivity(allDaily.get(dateKeyFromParts(cursor)))) {
    cursor.setDate(cursor.getDate() - 1);
  }
  while (hasReceiptDayActivity(allDaily.get(dateKeyFromParts(cursor))) && streakDays < 365) {
    streakDays += 1;
    cursor.setDate(cursor.getDate() - 1);
  }

  // Trailing 30-day active daily baseline for day-mode comparison
  const d30Start = new Date(today);
  d30Start.setDate(today.getDate() - 29);
  const d30StartKey = dateKeyFromParts(d30Start);
  let baseDays = 0;
  let baseCostSum = 0;
  let baseTokSum = 0;
  for (const [dk, agg] of allDaily.entries()) {
    if (dk >= d30StartKey && dk <= todayKey && agg.tokens > 0) {
      baseDays += 1;
      baseCostSum += agg.cost;
      baseTokSum += agg.tokens;
    }
  }
  const baselineDailyCost = baseDays > 0 ? baseCostSum / baseDays : null;
  const baselineDailyTokens = baseDays > 0 ? baseTokSum / baseDays : null;

  const activeDays = activeDatesInPeriod.size;
  const effectiveStartDate = bounds.startKey ?? earliestActiveDate;
  let periodTotalDays = bounds.periodTotalDays;
  if (period === "all") {
    if (effectiveStartDate) {
      const sp = effectiveStartDate.split("-").map(Number);
      const sd = new Date(sp[0]!, (sp[1]! || 1) - 1, sp[2]! || 1);
      periodTotalDays = Math.max(1, Math.round((today.getTime() - sd.getTime()) / 86_400_000) + 1);
    } else {
      periodTotalDays = Math.max(1, activeDays);
    }
  }

  const avgDailyCostUsd =
    activeDays > 0 ? Math.round((totalCostUsd / activeDays) * 100) / 100 : null;
  const avgDailyTokens = activeDays > 0 ? Math.round(totalTokens / activeDays) : null;

  const vsDailyAvgCostPct =
    period === "day" && baselineDailyCost && baselineDailyCost > 0.01 && totalTokens > 0
      ? Math.round(((totalCostUsd - baselineDailyCost) / baselineDailyCost) * 100)
      : null;
  const vsDailyAvgTokensPct =
    period === "day" && baselineDailyTokens && baselineDailyTokens > 0 && totalTokens > 0
      ? Math.round(((totalTokens - baselineDailyTokens) / baselineDailyTokens) * 100)
      : null;

  const providers: ReceiptProviderGroup[] = [...provMap.values()]
    .filter((p) => p.totalTokens > 0 || p.estimatedCostUsd > 0)
    .map((p) => {
      const sortedModels: ReceiptModelItem[] = [...p.models.entries()]
        .map(([modelId, m]) => ({
          modelId,
          modelLabel: formatModelLabel(p.provider, modelId, null),
          requests: m.requests,
          totalTokens: m.totalTokens,
          estimatedCostUsd: Math.round(m.cost * 100) / 100,
        }))
        .sort((a, b) => b.estimatedCostUsd - a.estimatedCostUsd || b.totalTokens - a.totalTokens);
      const visible = sortedModels.slice(0, 5);
      return {
        provider: p.provider,
        label: providerLabel(p.provider),
        requests: p.requests,
        totalTokens: p.totalTokens,
        estimatedCostUsd: Math.round(p.estimatedCostUsd * 100) / 100,
        models: visible,
        otherModelsCount: Math.max(0, sortedModels.length - visible.length),
      };
    })
    .sort((a, b) => b.estimatedCostUsd - a.estimatedCostUsd || b.totalTokens - a.totalTokens);

  const nowD = new Date(now);
  const yy = String(nowD.getFullYear()).slice(-2);
  const mm = String(nowD.getMonth() + 1).padStart(2, "0");
  const dd = String(nowD.getDate()).padStart(2, "0");
  const hh = String(nowD.getHours()).padStart(2, "0");
  const mi = String(nowD.getMinutes()).padStart(2, "0");

  return {
    period,
    offset,
    startDate: effectiveStartDate,
    endDate: bounds.endKey,
    generatedAt: nowD.toISOString(),
    receiptNo: `PS-${yy}${mm}${dd}-${hh}${mi}`,
    totalCostUsd: Math.round(totalCostUsd * 100) / 100,
    cacheSavingsUsd: Math.round(cacheSavingsUsd * 100) / 100,
    totalTokens,
    inputTokens,
    cacheReadTokens,
    outputTokens,
    thinkingTokens,
    cacheHitRatePct: computeCacheHitPct(cacheReadTokens, totalUncachedPure, totalCacheWrite),
    requests,
    sessions: activeSessionsInPeriod.size,
    turns,
    streakDays,
    activeDays,
    periodTotalDays,
    avgDailyCostUsd,
    avgDailyTokens,
    vsDailyAvgCostPct,
    vsDailyAvgTokensPct,
    providers,
  };
}
