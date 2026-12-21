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
  turnMetricsTtftSamples: number[];
  turnMetricsLastDurationMs: number | null;
  turnMetricsTotalWallMs: number;
  turnMetricsTotalDecodeMs: number;
  turnMetricsTotalToolMs: number;
  turnMetricsSamples: SpeedSample[];
  lastBackfilledUserTs: number;
  backfillAtMs: number;
  backfilledForUpdatedAt: string | null;
  backfillInFlight: Promise<void> | null;
  samples: SpeedSample[];
}

interface ParsedTurnMetricSummary {
  elapsedMs: number | null;
  modelMs: number | null;
  toolMs: number | null;
  ttftMs: number | null;
  tokPerSec: number | null;
  outputTokens: number | null;
}

function parseDurationLabelMs(raw: string): number | null {
  const s = raw.trim().toLowerCase();
  if (!s) return null;
  let totalMs = 0;
  let matched = false;
  const partRe = /(\d+(?:\.\d+)?)\s*(ms|s|m|h)\b/g;
  let m: RegExpExecArray | null;
  while ((m = partRe.exec(s)) !== null) {
    const num = Number(m[1]);
    const unit = m[2];
    if (!Number.isFinite(num) || num < 0) continue;
    matched = true;
    if (unit === "ms") totalMs += num;
    else if (unit === "s") totalMs += num * 1_000;
    else if (unit === "m") totalMs += num * 60_000;
    else if (unit === "h") totalMs += num * 3_600_000;
  }
  if (!matched || totalMs <= 0) return null;
  return Math.round(totalMs);
}

function parseCompactCount(raw: string): number | null {
  const m = /(\d+(?:,\d{3})*(?:\.\d+)?)\s*([km])?/i.exec(raw.trim());
  if (!m) return null;
  const base = Number(m[1]!.replace(/,/g, ""));
  if (!Number.isFinite(base) || base <= 0) return null;
  const suffix = (m[2] ?? "").toLowerCase();
  const mult = suffix === "m" ? 1_000_000 : suffix === "k" ? 1_000 : 1;
  return Math.round(base * mult);
}

function parseTimelineTurnMetrics(rawMetrics: unknown): ParsedTurnMetricSummary | null {
  if (!Array.isArray(rawMetrics) || rawMetrics.length === 0) return null;
  const out: ParsedTurnMetricSummary = {
    elapsedMs: null,
    modelMs: null,
    toolMs: null,
    ttftMs: null,
    tokPerSec: null,
    outputTokens: null,
  };
  let foundAny = false;
  for (const item of rawMetrics) {
    if (!item || typeof item !== "object") continue;
    const rec = item as { label?: unknown; value?: unknown };
    const label = typeof rec.label === "string" ? rec.label.trim().toLowerCase() : "";
    const value = typeof rec.value === "string" ? rec.value.trim() : "";
    if (!label || !value) continue;

    if (label === "elapsed") {
      const ms = parseDurationLabelMs(value);
      if (ms !== null) {
        out.elapsedMs = ms;
        foundAny = true;
      }
    } else if (label === "model time") {
      const ms = parseDurationLabelMs(value);
      if (ms !== null) {
        out.modelMs = ms;
        foundAny = true;
      }
    } else if (label === "tool time") {
      const ms = parseDurationLabelMs(value);
      if (ms !== null) {
        out.toolMs = ms;
        foundAny = true;
      }
    } else if (label === "average ttft" || label === "ttft") {
      const ms = parseDurationLabelMs(value);
      if (ms !== null && ms >= MIN_TTFT_MS && ms <= MAX_TTFT_MS) {
        out.ttftMs = ms;
        foundAny = true;
      }
    } else if (label === "speed" || value.toLowerCase().includes("tok/s")) {
      const m = /(\d+(?:\.\d+)?)\s*tok\/s/i.exec(value);
      const speed = m ? sanitizeTokPerSec(Number(m[1])) : null;
      if (speed !== null) {
        out.tokPerSec = speed;
        foundAny = true;
      }
    } else if (label === "output" || label === "output tokens") {
      const tok = parseCompactCount(value);
      if (tok !== null) {
        out.outputTokens = tok;
        foundAny = true;
      }
    }
  }
  return foundAny ? out : null;
}

export type StreamTelemetryHint =
  | { kind: "thread_started"; sessionId: string; provider?: string }
  | { kind: "usage"; usage: Record<string, unknown>; provider?: string }
  | { kind: "step_activity" };

const agentStates = new Map<string, LiveSpeedState>();
const listeners = new Map<string, Set<() => void>>();
const streamHintListeners = new Map<string, Set<(hint: StreamTelemetryHint) => void>>();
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
    st.turnMetricsTtftSamples = [];
    st.turnMetricsLastDurationMs = null;
    st.turnMetricsTotalWallMs = 0;
    st.turnMetricsTotalDecodeMs = 0;
    st.turnMetricsTotalToolMs = 0;
    st.turnMetricsSamples = [];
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
    streamHintListeners.delete(agentId);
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
  streamHintListeners.clear();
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
    turnMetricsTtftSamples: [],
    turnMetricsLastDurationMs: null,
    turnMetricsTotalWallMs: 0,
    turnMetricsTotalDecodeMs: 0,
    turnMetricsTotalToolMs: 0,
    turnMetricsSamples: [],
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

function emitStreamHint(agentId: string, hint: StreamTelemetryHint): void {
  const set = streamHintListeners.get(agentId);
  if (!set) return;
  for (const fn of set) {
    try {
      fn(hint);
    } catch {
      // ignore
    }
  }
}

export function onStreamTelemetryHint(
  agentId: string,
  listener: (hint: StreamTelemetryHint) => void,
): () => void {
  let set = streamHintListeners.get(agentId);
  if (!set) {
    set = new Set();
    streamHintListeners.set(agentId, set);
  }
  set.add(listener);
  return () => {
    set?.delete(listener);
    if (set && set.size === 0) streamHintListeners.delete(agentId);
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
      const metricTtfts: number[] = [];
      const metricSamples: SpeedSample[] = [];
      let metricTotalWallMs = 0;
      let metricTotalDecodeMs = 0;
      let metricTotalToolMs = 0;
      let metricLastDurationMs: number | null = null;
      let pendingUserTs: number | null = null;
      let latestUserTs = st.lastBackfilledUserTs;

      for (const entry of payload.entries) {
        const rawEntry = entry as unknown as {
          timestamp?: string;
          item?: { type?: string };
          turnMetrics?: unknown;
        };
        const parsedMetrics = parseTimelineTurnMetrics(rawEntry.turnMetrics);
        if (parsedMetrics) {
          if (parsedMetrics.ttftMs !== null) {
            metricTtfts.push(parsedMetrics.ttftMs);
          }
          if (parsedMetrics.elapsedMs !== null) {
            metricLastDurationMs = parsedMetrics.elapsedMs;
            metricTotalWallMs += parsedMetrics.elapsedMs;
          }
          if (parsedMetrics.modelMs !== null) {
            metricTotalDecodeMs += parsedMetrics.modelMs;
          }
          if (parsedMetrics.toolMs !== null) {
            metricTotalToolMs += parsedMetrics.toolMs;
          }
          const decodeMs = parsedMetrics.modelMs ?? parsedMetrics.elapsedMs;
          const wallMs = parsedMetrics.elapsedMs ?? parsedMetrics.modelMs;
          if (parsedMetrics.tokPerSec !== null && decodeMs !== null && wallMs !== null) {
            const estOut =
              parsedMetrics.outputTokens ?? Math.max(1, Math.round(parsedMetrics.tokPerSec * (decodeMs / 1000)));
            const e2e =
              wallMs > 0 ? sanitizeTokPerSec(estOut / (wallMs / 1000)) ?? parsedMetrics.tokPerSec : parsedMetrics.tokPerSec;
            metricSamples.push({
              decodeTokPerSec: parsedMetrics.tokPerSec,
              e2eTokPerSec: e2e,
              ttftMs: parsedMetrics.ttftMs,
              decodeMs,
              wallMs,
              outputTokens: estOut,
            });
          } else if (
            parsedMetrics.outputTokens !== null &&
            parsedMetrics.outputTokens >= 15 &&
            decodeMs !== null &&
            decodeMs >= 400 &&
            wallMs !== null
          ) {
            const decSpd = sanitizeTokPerSec(parsedMetrics.outputTokens / (decodeMs / 1000));
            const e2eSpd = sanitizeTokPerSec(parsedMetrics.outputTokens / (wallMs / 1000));
            if (decSpd !== null && e2eSpd !== null) {
              metricSamples.push({
                decodeTokPerSec: decSpd,
                e2eTokPerSec: e2eSpd,
                ttftMs: parsedMetrics.ttftMs,
                decodeMs,
                wallMs,
                outputTokens: parsedMetrics.outputTokens,
              });
            }
          }
        }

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
      if (metricTtfts.length > 0) {
        st.turnMetricsTtftSamples = metricTtfts.slice(-30);
      }
      if (metricLastDurationMs !== null) {
        st.turnMetricsLastDurationMs = metricLastDurationMs;
      }
      if (metricTotalWallMs > 0 || metricTotalDecodeMs > 0 || metricTotalToolMs > 0) {
        st.turnMetricsTotalWallMs = metricTotalWallMs;
        st.turnMetricsTotalDecodeMs = metricTotalDecodeMs;
        st.turnMetricsTotalToolMs = metricTotalToolMs;
      }
      if (metricSamples.length > 0) {
        st.turnMetricsSamples = metricSamples.slice(-24);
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
  totalToolMs: number;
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
      totalToolMs: 0,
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

  const effectiveSamples = st.samples.length > 0 ? st.samples : st.turnMetricsSamples;
  const summary = summarizeSpeedSamples(effectiveSamples, st.turnMetricsTotalToolMs);

  // Merge historical Paseo timeline TTFT (and native v0.22+ turnMetrics TTFT) with newer live-observed TTFT
  const newerLiveTtfts = st.liveTtftRecords
    .filter((r) => r.turnStartedAtMs > st.lastBackfilledUserTs + 5_000)
    .map((r) => r.ttftMs);
  const baseHistoricalTtfts =
    st.historicalTtftSamples.length > 0 ? st.historicalTtftSamples : st.turnMetricsTtftSamples;
  const allTtfts = [...baseHistoricalTtfts, ...newerLiveTtfts];
  const latestTtft =
    newerLiveTtfts.length > 0
      ? newerLiveTtfts[newerLiveTtfts.length - 1]!
      : st.lastTtftMs ??
        (baseHistoricalTtfts.length > 0
          ? baseHistoricalTtfts[baseHistoricalTtfts.length - 1]!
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
    lastDurationMs: st.lastDurationMs ?? st.turnMetricsLastDurationMs ?? summary.lastDurationMs,
    totalWallMs: summary.totalWallMs > 0 ? summary.totalWallMs : st.turnMetricsTotalWallMs,
    totalDecodeMs: summary.totalDecodeMs > 0 ? summary.totalDecodeMs : st.turnMetricsTotalDecodeMs,
    totalToolMs: summary.totalToolMs,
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
          sessionId?: string;
          provider?: string;
          usage?: Record<string, unknown>;
          item?: {
            id?: string;
            messageId?: string;
            type?: string;
            status?: string;
            text?: string;
            content?: string;
          };
          delta?: string;
        };
      };

      const e = raw.event;
      if (!e) return;
      const eventTs = parseIsoMs(e.timestamp ?? raw.timestamp ?? null) ?? Date.now();
      const eventProvider = typeof e.provider === "string" && e.provider ? e.provider : undefined;

      if (e.type === "thread_started") {
        if (typeof e.sessionId === "string" && e.sessionId.trim()) {
          emitStreamHint(agentId, {
            kind: "thread_started",
            sessionId: e.sessionId.trim(),
            provider: eventProvider,
          });
        }
        return;
      }

      if (e.type === "usage_updated") {
        if (e.usage && typeof e.usage === "object") {
          const outTok =
            typeof e.usage.outputTokens === "number" && Number.isFinite(e.usage.outputTokens)
              ? e.usage.outputTokens
              : null;
          if (outTok !== null) {
            recordObservedOutputTokens(agentId, outTok, eventProvider);
          }
          emitStreamHint(agentId, {
            kind: "usage",
            usage: e.usage,
            provider: eventProvider,
          });
        }
        return;
      }

      if (e.type === "turn_started") {
        resetStreamTextTracking();
        recordTurnStart(agentId, null, eventTs);
        return;
      }

      if (e.type === "turn_completed") {
        resetStreamTextTracking();
        if (e.usage && typeof e.usage === "object") {
          const outTok =
            typeof e.usage.outputTokens === "number" && Number.isFinite(e.usage.outputTokens)
              ? e.usage.outputTokens
              : null;
          if (outTok !== null) {
            recordObservedOutputTokens(agentId, outTok, eventProvider);
          }
          emitStreamHint(agentId, {
            kind: "usage",
            usage: e.usage,
            provider: eventProvider,
          });
        }
        emitStreamHint(agentId, { kind: "step_activity" });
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
        emitStreamHint(agentId, { kind: "step_activity" });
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
        emitStreamHint(agentId, { kind: "step_activity" });
        return;
      }

      if (
        (item.type === "compaction" && item.status === "completed") ||
        item.type === "provider_switch"
      ) {
        emitStreamHint(agentId, { kind: "step_activity" });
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
