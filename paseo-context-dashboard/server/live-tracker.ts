import type { PluginHandlerContext } from "@getpaseo/plugin/server";

type PaseoApi = PluginHandlerContext["paseo"];
import {
  estimateTokensFromText,
  medianNumber,
  parseIsoMs,
  sanitizeTokPerSec,
  setBoundedCache,
  summarizeSpeedSamples,
  type SpeedSample,
} from "./adapters/common.js";

/** Gap without streamed text chunks that ends an active decode burst (e.g. tool call pause). */
const BURST_GAP_MS = 1_800;
/** Sliding window length used for smooth real-time tok/s while actively streaming. */
const SLIDING_WINDOW_MS = 4_000;
/** Minimum span between first and last chunk in a burst/window before reporting a rate. */
const MIN_BURST_SPAN_MS = 350;
/** Minimum streamed tokens after the opening chunk to emit a reliable burst speed sample. */
const MIN_BURST_TOKENS = 12;
/** Minimum/maximum realistic TTFT in ms. */
const MIN_TTFT_MS = 50;
const MAX_TTFT_MS = 120_000;
/** How long cached Paseo timeline TTFT backfill stays fresh. */
const TIMELINE_BACKFILL_TTL_MS = 60_000;
/** LRU upper bound for tracked live speed states. */
const MAX_AGENT_STATES = 256;
/** Maximum distinct keyed message texts tracked per active turn in a stream observer. */
const MAX_SEEN_MESSAGE_TEXTS = 64;

interface StreamChunk {
  atMs: number;
  tokens: number;
}

interface ActiveBurst {
  startedAtMs: number;
  lastChunkAtMs: number;
  totalTokens: number;
  tokensAfterFirst: number;
  chunkCount: number;
  windowChunks: StreamChunk[];
}

interface LiveTtftRecord {
  turnStartedAtMs: number;
  ttftMs: number;
}

export interface LiveSpeedState {
  turnActive: boolean;
  turnStartedAtMs: number | null;
  turnFirstTokenRecorded: boolean;
  turnBaselineOutputTokens: number | null;
  turnHadToolActivity: boolean;
  activeBurst: ActiveBurst | null;
  silenceTimer: ReturnType<typeof setTimeout> | null;
  lastBurstTokPerSec: number | null;
  lastTtftMs: number | null;
  lastDurationMs: number | null;
  liveTtftRecords: LiveTtftRecord[];
  historicalTtftSamples: number[];
  lastBackfilledUserTs: number;
  backfillAtMs: number;
  backfilledForUpdatedAt: string | null;
  backfillInFlight: Promise<void> | null;
  samples: SpeedSample[];
}

const agentStates = new Map<string, LiveSpeedState>();
const listeners = new Map<string, Set<() => void>>();
const lastObservedOutputTokens = new Map<string, number>();
const lastObservedProvider = new Map<string, string>();

interface ActiveStreamObserver {
  refCount: number;
  unsubscribe: () => void;
}
const activeStreamObservers = new Map<string, ActiveStreamObserver>();

/**
 * Tracks the last observed provider per agentId and resets per-agent speed/TTFT state
 * whenever the provider changes mid-chat so stats never mix across providers or stall
 * when a new provider's outputTokens counter restarts below the previous baseline.
 */
export function syncAgentLiveProvider(
  agentId: string,
  provider: string | null | undefined,
): boolean {
  const norm = typeof provider === "string" ? provider.trim().toLowerCase() : "";
  if (!norm) return false;
  const prev = lastObservedProvider.get(agentId);
  setBoundedCache(lastObservedProvider, agentId, norm, MAX_AGENT_STATES);
  if (prev === undefined || prev === norm) {
    return false;
  }

  lastObservedOutputTokens.delete(agentId);
  const st = agentStates.get(agentId);
  if (st) {
    clearSilenceTimer(st);
    st.activeBurst = null;
    st.turnBaselineOutputTokens = null;
    st.lastBurstTokPerSec = null;
    st.lastTtftMs = null;
    st.lastDurationMs = null;
    st.liveTtftRecords = [];
    st.historicalTtftSamples = [];
    st.lastBackfilledUserTs = 0;
    st.backfillAtMs = 0;
    st.backfilledForUpdatedAt = null;
    st.backfillInFlight = null;
    st.samples = [];
    notify(agentId);
  }
  return true;
}

export function recordObservedOutputTokens(
  agentId: string,
  outputTokens: number | null | undefined,
  provider?: string | null,
): void {
  if (provider) {
    syncAgentLiveProvider(agentId, provider);
  }
  if (typeof outputTokens === "number" && Number.isFinite(outputTokens) && outputTokens >= 0) {
    setBoundedCache(lastObservedOutputTokens, agentId, outputTokens, MAX_AGENT_STATES);
  }
}

export function getLastObservedOutputTokens(agentId: string): number | null {
  return lastObservedOutputTokens.get(agentId) ?? null;
}

export function isTurnActive(agentId: string): boolean {
  const st = agentStates.get(agentId);
  if (!st) return false;
  if (st.turnActive) return true;
  return st.activeBurst !== null && Date.now() - st.activeBurst.lastChunkAtMs <= BURST_GAP_MS;
}

export function hasBackfilledTimelineFor(agentId: string, updatedAt?: string | null): boolean {
  const st = agentStates.get(agentId);
  if (!st || st.backfilledForUpdatedAt === null) return false;
  if (!updatedAt) return true;
  return st.backfilledForUpdatedAt === updatedAt;
}

export function evictAgentLiveState(
  agentId: string,
  options?: { preserveSubscribers?: boolean },
): void {
  const st = agentStates.get(agentId);
  if (st) {
    clearSilenceTimer(st);
    agentStates.delete(agentId);
  }
  lastObservedOutputTokens.delete(agentId);
  lastObservedProvider.delete(agentId);
  if (!options?.preserveSubscribers) {
    listeners.delete(agentId);
  }
  const observer = activeStreamObservers.get(agentId);
  if (observer) {
    activeStreamObservers.delete(agentId);
    observer.unsubscribe();
  }
}

const activeBackfillTimers = new Set<ReturnType<typeof setTimeout>>();

export function disposeLiveTracker(): void {
  for (const t of activeBackfillTimers) {
    clearTimeout(t);
  }
  activeBackfillTimers.clear();
  for (const st of agentStates.values()) {
    clearSilenceTimer(st);
  }
  agentStates.clear();
  lastObservedOutputTokens.clear();
  lastObservedProvider.clear();
  listeners.clear();
  for (const observer of activeStreamObservers.values()) {
    observer.unsubscribe();
  }
  activeStreamObservers.clear();
}

function evictOverflowAgentStates(): void {
  while (agentStates.size > MAX_AGENT_STATES) {
    let victimId: string | null = null;
    for (const [id, st] of agentStates.entries()) {
      if (!activeStreamObservers.has(id) && !st.turnActive) {
        victimId = id;
        break;
      }
    }
    if (victimId === null) {
      const oldest = agentStates.keys().next().value;
      if (oldest === undefined) break;
      victimId = oldest;
    }
    const victimState = agentStates.get(victimId);
    if (victimState) {
      clearSilenceTimer(victimState);
    }
    agentStates.delete(victimId);
    lastObservedOutputTokens.delete(victimId);
    lastObservedProvider.delete(victimId);
  }
}

function getOrCreate(agentId: string): LiveSpeedState {
  const existing = agentStates.get(agentId);
  if (existing) {
    // Touch LRU position
    agentStates.delete(agentId);
    agentStates.set(agentId, existing);
    return existing;
  }
  const st: LiveSpeedState = {
    turnActive: false,
    turnStartedAtMs: null,
    turnFirstTokenRecorded: false,
    turnBaselineOutputTokens: null,
    turnHadToolActivity: false,
    activeBurst: null,
    silenceTimer: null,
    lastBurstTokPerSec: null,
    lastTtftMs: null,
    lastDurationMs: null,
    liveTtftRecords: [],
    historicalTtftSamples: [],
    lastBackfilledUserTs: 0,
    backfillAtMs: 0,
    backfilledForUpdatedAt: null,
    backfillInFlight: null,
    samples: [],
  };
  agentStates.set(agentId, st);
  evictOverflowAgentStates();
  return st;
}

function clearSilenceTimer(st: LiveSpeedState): void {
  if (st.silenceTimer) {
    clearTimeout(st.silenceTimer);
    st.silenceTimer = null;
  }
}

function notify(agentId: string): void {
  const set = listeners.get(agentId);
  if (!set) return;
  for (const fn of set) {
    try {
      fn();
    } catch {
      // ignore
    }
  }
}

export function onLiveStateChange(agentId: string, listener: () => void): () => void {
  let set = listeners.get(agentId);
  if (!set) {
    set = new Set();
    listeners.set(agentId, set);
  }
  set.add(listener);
  return () => {
    set?.delete(listener);
    if (set && set.size === 0) listeners.delete(agentId);
  };
}

function pushSample(st: LiveSpeedState, sample: SpeedSample): void {
  st.lastBurstTokPerSec = sample.decodeTokPerSec;
  st.samples.push(sample);
  if (st.samples.length > 24) {
    st.samples.splice(0, st.samples.length - 24);
  }
}

function recordFirstResponseIfPending(st: LiveSpeedState, eventAtMs: number): void {
  if (!st.turnActive || st.turnFirstTokenRecorded || st.turnStartedAtMs === null) {
    return;
  }
  st.turnFirstTokenRecorded = true;
  const ttft = eventAtMs - st.turnStartedAtMs;
  if (ttft >= MIN_TTFT_MS && ttft <= MAX_TTFT_MS) {
    st.lastTtftMs = ttft;
    st.liveTtftRecords.push({ turnStartedAtMs: st.turnStartedAtMs, ttftMs: ttft });
    if (st.liveTtftRecords.length > 30) {
      st.liveTtftRecords.splice(0, st.liveTtftRecords.length - 30);
    }
  }
}

/**
 * Finalizes the current uninterrupted streaming burst into a clean decode sample.
 * Because bursts break on tool calls or >1.8s pauses, tool execution time never
 * contaminates the denominator.
 */
function finalizeActiveBurst(st: LiveSpeedState): void {
  clearSilenceTimer(st);
  const burst = st.activeBurst;
  st.activeBurst = null;
  if (!burst) return;

  const spanMs = burst.lastChunkAtMs - burst.startedAtMs;
  if (burst.chunkCount < 2 || spanMs < MIN_BURST_SPAN_MS || burst.tokensAfterFirst < MIN_BURST_TOKENS) {
    return;
  }

  const decodeSpeed = sanitizeTokPerSec(burst.tokensAfterFirst / (spanMs / 1000));
  if (decodeSpeed === null) return;

  pushSample(st, {
    decodeTokPerSec: decodeSpeed,
    e2eTokPerSec: decodeSpeed,
    ttftMs: null,
    decodeMs: spanMs,
    wallMs: spanMs,
    outputTokens: burst.tokensAfterFirst,
  });
}

function computeSlidingLiveRate(burst: ActiveBurst, now: number): number | null {
  if (now - burst.lastChunkAtMs > BURST_GAP_MS) {
    return null;
  }
  const chunks = burst.windowChunks;
  if (chunks.length < 2) return null;

  const cutoff = now - SLIDING_WINDOW_MS;
  let firstIdx = 0;
  while (firstIdx < chunks.length - 2 && chunks[firstIdx]!.atMs < cutoff) {
    firstIdx += 1;
  }

  const anchorAt = chunks[firstIdx]!.atMs;
  const endAt = burst.lastChunkAtMs;
  const spanMs = endAt - anchorAt;
  if (spanMs < MIN_BURST_SPAN_MS) return null;

  let tokensAfterAnchor = 0;
  for (let i = firstIdx + 1; i < chunks.length; i += 1) {
    tokensAfterAnchor += chunks[i]!.tokens;
  }
  if (tokensAfterAnchor < MIN_BURST_TOKENS) return null;

  return sanitizeTokPerSec(tokensAfterAnchor / (spanMs / 1000));
}

export function recordTurnStart(
  agentId: string,
  baselineOutputTokens?: number | null,
  startedAtMs?: number | null,
): void {
  const st = getOrCreate(agentId);
  const ts = typeof startedAtMs === "number" && Number.isFinite(startedAtMs) ? startedAtMs : Date.now();
  const resolvedBaseline =
    typeof baselineOutputTokens === "number" && Number.isFinite(baselineOutputTokens) && baselineOutputTokens >= 0
      ? baselineOutputTokens
      : lastObservedOutputTokens.get(agentId) ?? null;

  // Deduplicate when both agent.turn.before hook and timeline turn_started/user_message fire for the same turn
  if (st.turnActive && st.turnStartedAtMs !== null && Math.abs(ts - st.turnStartedAtMs) < 3_000) {
    if (st.turnBaselineOutputTokens === null && resolvedBaseline !== null) {
      st.turnBaselineOutputTokens = resolvedBaseline;
    }
    return;
  }

  finalizeActiveBurst(st);
  st.turnActive = true;
  st.turnStartedAtMs = ts;
  st.turnFirstTokenRecorded = false;
  st.turnHadToolActivity = false;
  st.turnBaselineOutputTokens = resolvedBaseline;
  notify(agentId);
}

export function pauseActiveBurst(
  agentId: string,
  markToolActivity = false,
  eventAtMs?: number | null,
): void {
  const st = agentStates.get(agentId);
  if (!st) return;
  const ts = typeof eventAtMs === "number" && Number.isFinite(eventAtMs) ? eventAtMs : Date.now();
  // If the model started the turn directly with a tool_call before emitting text, count it as first response
  recordFirstResponseIfPending(st, ts);
  if (markToolActivity) {
    st.turnHadToolActivity = true;
  }
  if (st.activeBurst) {
    finalizeActiveBurst(st);
    notify(agentId);
  }
}

export function recordTurnEnd(
  agentId: string,
  totalOutputTokensAfter?: number | null,
  endedAtMs?: number | null,
): void {
  recordObservedOutputTokens(agentId, totalOutputTokensAfter);
  const st = getOrCreate(agentId);
  const now = typeof endedAtMs === "number" && Number.isFinite(endedAtMs) ? endedAtMs : Date.now();
  const start = st.turnStartedAtMs;
  const hadActiveBurst = st.activeBurst !== null;
  const samplesBefore = st.samples.length;

  finalizeActiveBurst(st);

  if (start !== null) {
    const wallMs = Math.max(250, now - start);
    st.lastDurationMs = wallMs;

    // Only synthesize a whole-turn fallback sample when this turn had NO tool pauses
    // and produced no burst sample (e.g., non-streaming single-step provider).
    const recordedBurstThisTurn = st.samples.length > samplesBefore;
    if (
      !recordedBurstThisTurn &&
      !hadActiveBurst &&
      !st.turnHadToolActivity &&
      wallMs >= 500 &&
      wallMs <= 45_000 &&
      typeof totalOutputTokensAfter === "number" &&
      st.turnBaselineOutputTokens !== null &&
      totalOutputTokensAfter > st.turnBaselineOutputTokens
    ) {
      const deltaOut = totalOutputTokensAfter - st.turnBaselineOutputTokens;
      if (deltaOut >= 20) {
        const ttftMs = st.turnFirstTokenRecorded ? st.lastTtftMs : null;
        const decodeMs = Math.max(400, wallMs - (ttftMs && ttftMs < wallMs ? ttftMs : 0));
        const decodeSpeed = sanitizeTokPerSec(deltaOut / (decodeMs / 1000));
        const e2eSpeed = sanitizeTokPerSec(deltaOut / (wallMs / 1000));
        if (decodeSpeed !== null && e2eSpeed !== null) {
          pushSample(st, {
            decodeTokPerSec: decodeSpeed,
            e2eTokPerSec: e2eSpeed,
            ttftMs,
            decodeMs,
            wallMs,
            outputTokens: deltaOut,
          });
        }
      }
    }
  }

  st.turnActive = false;
  st.turnStartedAtMs = null;
  notify(agentId);
}

export function recordStreamChunk(agentId: string, textDelta: string, eventAtMs?: number | null): void {
  if (!textDelta) return;
  const st = getOrCreate(agentId);
  const now = Date.now();
  const ts = typeof eventAtMs === "number" && Number.isFinite(eventAtMs) ? eventAtMs : now;
  const estTokens = Math.max(1, estimateTokensFromText(textDelta));

  recordFirstResponseIfPending(st, ts);

  // If the previous burst went silent for > BURST_GAP_MS (e.g., tool execution), finalize it first
  if (st.activeBurst && now - st.activeBurst.lastChunkAtMs > BURST_GAP_MS) {
    finalizeActiveBurst(st);
  }

  if (!st.activeBurst) {
    st.activeBurst = {
      startedAtMs: now,
      lastChunkAtMs: now,
      totalTokens: estTokens,
      tokensAfterFirst: 0,
      chunkCount: 1,
      windowChunks: [{ atMs: now, tokens: estTokens }],
    };
  } else {
    const b = st.activeBurst;
    b.lastChunkAtMs = now;
    b.totalTokens += estTokens;
    b.tokensAfterFirst += estTokens;
    b.chunkCount += 1;
    b.windowChunks.push({ atMs: now, tokens: estTokens });
    const pruneBefore = now - SLIDING_WINDOW_MS - 1_000;
    while (b.windowChunks.length > 4 && b.windowChunks[0]!.atMs < pruneBefore) {
      b.windowChunks.shift();
    }
  }

  // Schedule auto-pause so LIVE badge cleanly drops when streaming stops (e.g. tool call begins)
  clearSilenceTimer(st);
  st.silenceTimer = setTimeout(() => {
    st.silenceTimer = null;
    if (st.activeBurst && Date.now() - st.activeBurst.lastChunkAtMs >= BURST_GAP_MS - 50) {
      finalizeActiveBurst(st);
      notify(agentId);
    }
  }, BURST_GAP_MS + 60);
  st.silenceTimer.unref?.();

  notify(agentId);
}

/**
 * Backfills historical per-turn TTFT (user_message -> first model output) from Paseo's
 * persisted agent timeline so TTFT survives plugin reloads, Paseo restarts, and existing sessions.
 *
 * IMPORTANT: Calling `timeline.refetch` on an evicted idle agent forces Paseo Daemon to resume
 * that agent runtime from persistence. Therefore:
 * - Callers must NOT invoke this in passive background polling for idle agents.
 * - Results are cached per `(agentId, updatedAt)` so an unchanged idle agent is never refetched
 *   repeatedly on a fixed timer.
 */
export async function backfillTtftFromTimeline(
  agentId: string,
  paseo: PaseoApi,
  options: boolean | { force?: boolean; updatedAt?: string | null } = false,
): Promise<void> {
  const force = typeof options === "boolean" ? options : options.force === true;
  const updatedAt = typeof options === "boolean" ? null : (options.updatedAt ?? null);

  const st = getOrCreate(agentId);
  const now = Date.now();

  if (!force) {
    if (updatedAt && st.backfilledForUpdatedAt === updatedAt) {
      return;
    }
    if (!updatedAt && st.backfillAtMs > 0 && now - st.backfillAtMs < TIMELINE_BACKFILL_TTL_MS) {
      return;
    }
  }
  if (st.backfillInFlight) {
    return st.backfillInFlight;
  }

  const startProvider = lastObservedProvider.get(agentId);
  let job: Promise<void> | null = null;
  job = (async () => {
    let timedOut = false;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    try {
      const fetchPromise = paseo.agents.ref(agentId).timeline.refetch({
        direction: "tail",
        limit: 250,
        projection: "projected",
      });
      void fetchPromise.catch(() => {});

      const timeoutPromise = new Promise<null>((resolve) => {
        timeoutId = setTimeout(() => {
          if (timeoutId !== null) activeBackfillTimers.delete(timeoutId);
          timedOut = true;
          resolve(null);
        }, 1_500);
        timeoutId.unref?.();
        activeBackfillTimers.add(timeoutId);
      });
      const payload = await Promise.race([fetchPromise, timeoutPromise]);
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
        activeBackfillTimers.delete(timeoutId);
        timeoutId = null;
      }
      if (agentStates.get(agentId) !== st || lastObservedProvider.get(agentId) !== startProvider) {
        return;
      }
      if (!payload || !Array.isArray(payload.entries)) {
        st.backfillAtMs = Date.now();
        // On 1.5s timeout, do NOT write backfilledForUpdatedAt so subsequent opens can retry.
        if (!timedOut && updatedAt) {
          st.backfilledForUpdatedAt = updatedAt;
        }
        return;
      }

      const extracted: number[] = [];
      let pendingUserTs: number | null = null;
      let latestUserTs = st.lastBackfilledUserTs;

      for (const entry of payload.entries) {
        const ts = parseIsoMs(entry.timestamp);
        if (ts === null) continue;
        const itemType = entry.item?.type;
        if (itemType === "user_message") {
          pendingUserTs = ts;
          if (ts > latestUserTs) latestUserTs = ts;
          continue;
        }
        if (
          pendingUserTs !== null &&
          (itemType === "reasoning" || itemType === "assistant_message" || itemType === "tool_call")
        ) {
          const diff = ts - pendingUserTs;
          pendingUserTs = null;
          if (diff >= MIN_TTFT_MS && diff <= MAX_TTFT_MS) {
            extracted.push(Math.round(diff));
          }
        }
      }

      // If agent is currently mid-turn and we missed turn start (e.g. after reload), seed turnStartedAtMs.
      // Only allow live TTFT recording if the latest user_message in the timeline has not yet received a response.
      const activeStarted = parseIsoMs(payload.agent?.activeTurn?.startedAt ?? null);
      if (activeStarted !== null && !st.turnActive) {
        st.turnActive = true;
        st.turnStartedAtMs = activeStarted;
        st.turnFirstTokenRecorded = pendingUserTs === null;
      }

      if (extracted.length > 0) {
        st.historicalTtftSamples = extracted.slice(-30);
        st.lastBackfilledUserTs = latestUserTs;
      }
      st.backfillAtMs = Date.now();
      st.backfilledForUpdatedAt = updatedAt ?? "__fetched__";
    } catch {
      st.backfillAtMs = Date.now();
      if (!timedOut && updatedAt) {
        st.backfilledForUpdatedAt = updatedAt;
      }
    } finally {
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
        activeBackfillTimers.delete(timeoutId);
        timeoutId = null;
      }
      if (st.backfillInFlight === job) {
        st.backfillInFlight = null;
      }
    }
  })();

  st.backfillInFlight = job;
  return job;
}

export function getLiveSpeedSnapshot(agentId: string): {
  liveTokPerSec: number | null;
  lastTurnTokPerSec: number | null;
  avgTokPerSec: number | null;
  e2eTokPerSec: number | null;
  peakTokPerSec: number | null;
  ttftMs: number | null;
  p50TtftMs: number | null;
  lastDurationMs: number | null;
  totalWallMs: number;
  totalDecodeMs: number;
  sampledOutputTokens: number;
  sampleCount: number;
  speedHistory: number[];
  isStreaming: boolean;
} {
  const st = agentStates.get(agentId);
  if (!st) {
    return {
      liveTokPerSec: null,
      lastTurnTokPerSec: null,
      avgTokPerSec: null,
      e2eTokPerSec: null,
      peakTokPerSec: null,
      ttftMs: null,
      p50TtftMs: null,
      lastDurationMs: null,
      totalWallMs: 0,
      totalDecodeMs: 0,
      sampledOutputTokens: 0,
      sampleCount: 0,
      speedHistory: [],
      isStreaming: false,
    };
  }

  const now = Date.now();
  if (st.activeBurst && now - st.activeBurst.lastChunkAtMs > BURST_GAP_MS) {
    finalizeActiveBurst(st);
  }

  const liveTokPerSec = st.activeBurst ? computeSlidingLiveRate(st.activeBurst, now) : null;
  const isStreaming = st.activeBurst !== null && now - st.activeBurst.lastChunkAtMs <= BURST_GAP_MS;

  const summary = summarizeSpeedSamples(st.samples);

  // Merge historical Paseo timeline TTFT with newer live-observed TTFT without double-counting
  const newerLiveTtfts = st.liveTtftRecords
    .filter((r) => r.turnStartedAtMs > st.lastBackfilledUserTs + 5_000)
    .map((r) => r.ttftMs);
  const allTtfts = [...st.historicalTtftSamples, ...newerLiveTtfts];
  const latestTtft =
    newerLiveTtfts.length > 0
      ? newerLiveTtfts[newerLiveTtfts.length - 1]!
      : st.lastTtftMs ??
        (st.historicalTtftSamples.length > 0
          ? st.historicalTtftSamples[st.historicalTtftSamples.length - 1]!
          : summary.ttftMs);
  const p50Ttft = medianNumber(allTtfts) ?? summary.p50TtftMs ?? latestTtft;

  return {
    liveTokPerSec,
    lastTurnTokPerSec: st.lastBurstTokPerSec ?? summary.lastTurnTokPerSec,
    avgTokPerSec: summary.avgTokPerSec,
    e2eTokPerSec: summary.e2eTokPerSec,
    peakTokPerSec: summary.peakTokPerSec,
    ttftMs: latestTtft,
    p50TtftMs: p50Ttft,
    lastDurationMs: st.lastDurationMs ?? summary.lastDurationMs,
    totalWallMs: summary.totalWallMs,
    totalDecodeMs: summary.totalDecodeMs,
    sampledOutputTokens: summary.sampledOutputTokens,
    sampleCount: summary.sampleCount,
    speedHistory: summary.speedHistory,
    isStreaming,
  };
}

/**
 * Observe live timeline stream for a watched agent so decode speed and TTFT update smoothly
 * across every turn (handling both chunked and cumulative provider streams), and pause
 * immediately when tool execution begins.
 */
export function observeAgentStream(agentId: string, paseo: PaseoApi): () => void {
  let existing = activeStreamObservers.get(agentId);
  if (!existing) {
    const seenMessageTexts = new Map<string, string>();
    const lastUnkeyedText = new Map<string, string>();

    const resetStreamTextTracking = () => {
      seenMessageTexts.clear();
      lastUnkeyedText.clear();
    };

    const sub = paseo.agents.ref(agentId).timeline.subscribe((evt) => {
      const raw = evt as unknown as {
        timestamp?: string;
        event?: {
          type?: string;
          timestamp?: string;
          item?: {
            id?: string;
            messageId?: string;
            type?: string;
            text?: string;
            content?: string;
          };
          delta?: string;
        };
      };

      const e = raw.event;
      if (!e) return;
      const eventTs = parseIsoMs(e.timestamp ?? raw.timestamp ?? null) ?? Date.now();

      if (e.type === "turn_started") {
        resetStreamTextTracking();
        recordTurnStart(agentId, null, eventTs);
        return;
      }

      if (e.type === "turn_completed") {
        resetStreamTextTracking();
        return;
      }

      if (e.type === "turn_failed" || e.type === "turn_canceled") {
        resetStreamTextTracking();
        const st = agentStates.get(agentId);
        if (st) {
          finalizeActiveBurst(st);
          st.turnActive = false;
          st.turnStartedAtMs = null;
          notify(agentId);
        }
        return;
      }

      if (typeof e.delta === "string" && e.delta.length > 0) {
        recordStreamChunk(agentId, e.delta, eventTs);
        return;
      }

      const item = e.item;
      if (!item) return;

      if (item.type === "user_message") {
        resetStreamTextTracking();
        recordTurnStart(agentId, null, eventTs);
        return;
      }

      if (item.type === "assistant_message" || item.type === "reasoning") {
        const fullText =
          typeof item.text === "string" ? item.text : typeof item.content === "string" ? item.content : "";
        if (!fullText) return;

        const msgId = item.messageId ?? item.id ?? null;
        let delta = fullText;
        if (msgId) {
          const key = `${item.type}:${msgId}`;
          const prev = seenMessageTexts.get(key);
          if (prev !== undefined && fullText.startsWith(prev)) {
            delta = fullText.slice(prev.length);
          }
          setBoundedCache(seenMessageTexts, key, fullText, MAX_SEEN_MESSAGE_TEXTS);
        } else {
          const prev = lastUnkeyedText.get(item.type);
          if (prev !== undefined && fullText.startsWith(prev)) {
            delta = fullText.slice(prev.length);
          }
          lastUnkeyedText.set(item.type, fullText);
        }

        if (delta.length > 0) {
          recordStreamChunk(agentId, delta, eventTs);
        }
        return;
      }

      if (
        item.type === "tool_call" ||
        item.type === "tool_use" ||
        item.type === "command_execution" ||
        item.type === "mcp_tool_call"
      ) {
        // Clear unkeyed reasoning/message tracker since a new generation step will follow this tool call
        lastUnkeyedText.clear();
        pauseActiveBurst(agentId, true, eventTs);
      }
    });

    const ready = (sub as unknown as { ready?: Promise<unknown> })?.ready;
    if (ready && typeof ready.catch === "function") {
      void ready.catch(() => {});
    }

    let subClosed = false;
    existing = {
      refCount: 0,
      unsubscribe: () => {
        if (subClosed) return;
        subClosed = true;
        resetStreamTextTracking();
        try {
          sub();
        } catch {
          // ignore cleanup error
        }
      },
    };
    activeStreamObservers.set(agentId, existing);
  }

  const entry = existing;
  entry.refCount += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    entry.refCount -= 1;
    if (entry.refCount <= 0) {
      if (activeStreamObservers.get(agentId) === entry) {
        activeStreamObservers.delete(agentId);
      }
      entry.unsubscribe();
    }
  };
}
