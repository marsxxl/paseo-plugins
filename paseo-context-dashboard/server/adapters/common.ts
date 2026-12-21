import { createReadStream, promises as fs } from "node:fs";
import { basename } from "node:path";
import { createInterface } from "node:readline";
import {
  isCompactionDrop,
  type CategoryKey,
  type ContextCategory,
  type ContextCommandActivity,
  type ContextCompactionDetail,
  type ContextDiagnostic,
  type ContextEvent,
  type ContextFileActivity,
  type ContextHogSummary,
  type ContextInspectorGroup,
  type ContextInspectorItem,
  type ContextSplitSnapshot,
  type ContextToolStat,
  type ContextTrendPoint,
} from "../../shared/contracts.js";

export interface AgentMatchHint {
  agentId: string;
  provider: string;
  cwd: string;
  title: string | null;
  createdAt: string;
  updatedAt: string;
  sessionId: string | null;
  nativeHandle: string | null;
}

export interface SpeedSample {
  decodeTokPerSec: number;
  e2eTokPerSec: number;
  ttftMs: number | null;
  decodeMs: number;
  wallMs: number;
  outputTokens: number;
}

export interface ParsedSessionLog {
  provider: string;
  logPath: string;
  modelId: string | null;
  totalTokens: number;
  cacheReadTokens: number;
  uncachedInputTokens: number;
  cacheWriteTokens: number;
  outputTokens: number;
  thinkingTokens: number;
  cacheHitRatePct: number | null;
  latestContextTokens: number;
  reportedContextWindow: number | null;
  turns: number;
  steps: number;
  requests: number;
  toolsAndContextTokens: number;
  rulesAndSkillsTokens: number;
  precisionMode: "host_log" | "estimated";
  categories: ContextCategory[];
  trend: ContextTrendPoint[];
  estimatedTurnsRemaining: number | null;
  avgGrowthPerTurn: number | null;
  lastStepDeltaTokens: number;
  compactionCount: number;
  lastCompactionDropPct: number | null;
  topHogs: ContextHogSummary[];
  avgTokPerSec: number | null;
  e2eTokPerSec: number | null;
  peakTokPerSec: number | null;
  lastTurnTokPerSec: number | null;
  ttftMs: number | null;
  p50TtftMs: number | null;
  lastDurationMs: number | null;
  totalWallMs: number;
  totalDecodeMs: number;
  totalWaitMs: number;
  totalToolMs: number;
  sampledOutputTokens: number;
  sampleCount: number;
  speedHistory: number[];
}

export const MAX_REALISTIC_TOK_PER_SEC = 500;
export const MIN_REALISTIC_TOK_PER_SEC = 2;

export function sanitizeTokPerSec(val: number | null): number | null {
  if (val === null || !Number.isFinite(val)) return null;
  if (val < MIN_REALISTIC_TOK_PER_SEC || val > MAX_REALISTIC_TOK_PER_SEC) return null;
  return Math.round(val * 10) / 10;
}

export function medianNumber(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return Math.round(sorted[mid]!);
  return Math.round((sorted[mid - 1]! + sorted[mid]!) / 2);
}

export function summarizeSpeedSamples(
  samples: readonly SpeedSample[],
  observedToolMs = 0,
): {
  avgTokPerSec: number | null;
  e2eTokPerSec: number | null;
  peakTokPerSec: number | null;
  lastTurnTokPerSec: number | null;
  ttftMs: number | null;
  p50TtftMs: number | null;
  lastDurationMs: number | null;
  totalWallMs: number;
  totalDecodeMs: number;
  totalWaitMs: number;
  totalToolMs: number;
  sampledOutputTokens: number;
  sampleCount: number;
  speedHistory: number[];
} {
  if (samples.length === 0) {
    return {
      avgTokPerSec: null,
      e2eTokPerSec: null,
      peakTokPerSec: null,
      lastTurnTokPerSec: null,
      ttftMs: null,
      p50TtftMs: null,
      lastDurationMs: null,
      totalWallMs: 0,
      totalDecodeMs: 0,
      totalWaitMs: 0,
      totalToolMs: Math.max(0, Math.round(observedToolMs)),
      sampledOutputTokens: 0,
      sampleCount: 0,
      speedHistory: [],
    };
  }

  let totalOut = 0;
  let totalDecodeMs = 0;
  let totalWallMs = 0;
  let peak = 0;
  const ttfts: number[] = [];
  const history: number[] = [];

  for (const s of samples) {
    totalOut += s.outputTokens;
    totalDecodeMs += s.decodeMs;
    totalWallMs += s.wallMs;
    if (s.decodeTokPerSec > peak) peak = s.decodeTokPerSec;
    if (s.ttftMs !== null && s.ttftMs >= 0) ttfts.push(s.ttftMs);
    history.push(Math.round(s.decodeTokPerSec * 10) / 10);
  }

  const last = samples[samples.length - 1]!;
  const avgDecode =
    totalDecodeMs > 0 ? sanitizeTokPerSec(totalOut / (totalDecodeMs / 1000)) : null;
  const avgE2e =
    totalWallMs > 0 ? sanitizeTokPerSec(totalOut / (totalWallMs / 1000)) : null;
  const totalWaitMs = Math.max(0, Math.round(totalWallMs - totalDecodeMs));

  return {
    avgTokPerSec: avgDecode,
    e2eTokPerSec: avgE2e,
    peakTokPerSec: sanitizeTokPerSec(peak),
    lastTurnTokPerSec: sanitizeTokPerSec(last.decodeTokPerSec),
    ttftMs: ttfts.length > 0 ? Math.round(ttfts[ttfts.length - 1]!) : null,
    p50TtftMs: medianNumber(ttfts),
    lastDurationMs: Math.round(last.wallMs),
    totalWallMs: Math.round(totalWallMs),
    totalDecodeMs: Math.round(totalDecodeMs),
    totalWaitMs,
    totalToolMs: Math.max(0, Math.round(observedToolMs)),
    sampledOutputTokens: Math.round(totalOut),
    sampleCount: samples.length,
    speedHistory: history.slice(-20),
  };
}

function isCjkCode(code: number): boolean {
  return (
    (code >= 0x4e00 && code <= 0x9fff) ||
    (code >= 0x3400 && code <= 0x4dbf) ||
    (code >= 0x3000 && code <= 0x30ff) ||
    (code >= 0xff00 && code <= 0xffef)
  );
}

/**
 * Fast token estimator accounting for CJK (~1.5 chars/tok) vs Latin/code (~3.8 chars/tok).
 * - Strings <= 4096 chars: exact per-char scan.
 * - Strings > 4096 chars: O(1) stratified 2048-char sample (head + middle) scaled by length,
 *   cutting CPU cost by 70–85% on large tool outputs and multi-MB JSONL transcripts.
 */
export function estimateTokensFromText(text: string | null | undefined): number {
  if (!text) return 0;
  const len = text.length;
  if (len <= 4_096) {
    let cjk = 0;
    for (let i = 0; i < len; i += 1) {
      if (isCjkCode(text.charCodeAt(i))) cjk += 1;
    }
    return Math.ceil(cjk / 1.5 + (len - cjk) / 3.8);
  }

  const headEnd = 1_024;
  const midStart = Math.max(headEnd, Math.floor(len / 2) - 512);
  const midEnd = Math.min(len, midStart + 1_024);
  let sampled = 0;
  let cjk = 0;
  for (let i = 0; i < headEnd; i += 1) {
    sampled += 1;
    if (isCjkCode(text.charCodeAt(i))) cjk += 1;
  }
  for (let i = midStart; i < midEnd; i += 1) {
    sampled += 1;
    if (isCjkCode(text.charCodeAt(i))) cjk += 1;
  }
  const cjkRatio = sampled > 0 ? cjk / sampled : 0;
  const estCjk = len * cjkRatio;
  return Math.ceil(estCjk / 1.5 + (len - estCjk) / 3.8);
}

export function estimateTokensFromValue(value: unknown): number {
  if (value == null) return 0;
  if (typeof value === "string") return estimateTranscriptTextTokens(value).tokens;
  try {
    return estimateTranscriptTextTokens(JSON.stringify(value)).tokens;
  } catch {
    return 0;
  }
}

const TRUNCATED_BYTES_RE = /<truncated\s+(\d+)\s+bytes>/g;

/**
 * Estimates tokens for transcript text that may include Antigravity compact-log
 * `<truncated N bytes>` placeholders. Recovers the true token weight of large tool
 * outputs and file reads directly from compact `transcript.jsonl` without loading
 * multi-tens-of-MB `transcript_full.jsonl` into memory.
 */
export function estimateTranscriptTextTokens(
  text: string | null | undefined,
): { tokens: number; charLength: number; truncatedBytes: number } {
  if (!text) return { tokens: 0, charLength: 0, truncatedBytes: 0 };
  const visibleTokens = estimateTokensFromText(text);
  if (!text.includes("<truncated ")) {
    return { tokens: visibleTokens, charLength: text.length, truncatedBytes: 0 };
  }

  let truncatedBytes = 0;
  TRUNCATED_BYTES_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = TRUNCATED_BYTES_RE.exec(text)) !== null) {
    const n = Number(match[1]);
    if (Number.isFinite(n) && n > 0) truncatedBytes += n;
  }
  if (truncatedBytes <= 0) {
    return { tokens: visibleTokens, charLength: text.length, truncatedBytes: 0 };
  }

  // Derive realistic UTF-8 bytes/token from the visible text (CJK ~2.2 B/tok, code/ASCII ~3.8 B/tok)
  const visibleBytes = Buffer.byteLength(text, "utf8");
  const bytesPerTok =
    visibleTokens > 0 ? Math.max(2.1, Math.min(4.0, visibleBytes / visibleTokens)) : 3.4;
  const extraTokens = Math.ceil(truncatedBytes / bytesPerTok);
  return {
    tokens: visibleTokens + extraTokens,
    charLength: text.length + truncatedBytes,
    truncatedBytes,
  };
}

export function computeCacheHitPct(cacheRead: number, uncachedInput: number, cacheWrite = 0): number | null {
  const denom = cacheRead + uncachedInput + cacheWrite;
  if (denom <= 0) return null;
  return Math.round((cacheRead / denom) * 1000) / 10;
}

export const ALL_CATEGORY_KEYS: readonly CategoryKey[] = [
  "tool_io",
  "assistant",
  "user",
  "messages",
  "builtin_tools",
  "system_prompt",
  "subagents",
  "skills",
  "rules",
  "mcp",
  "plugins",
];

const CONVERSATION_KEYS: readonly CategoryKey[] = ["tool_io", "assistant", "user", "messages"];

const OVERHEAD_KEYS: readonly CategoryKey[] = [
  "builtin_tools",
  "system_prompt",
  "subagents",
  "skills",
  "rules",
  "mcp",
  "plugins",
];

export function emptyRawCategories(): Record<CategoryKey, number> {
  return {
    tool_io: 0,
    assistant: 0,
    user: 0,
    messages: 0,
    builtin_tools: 0,
    system_prompt: 0,
    subagents: 0,
    skills: 0,
    rules: 0,
    mcp: 0,
    plugins: 0,
  };
}

/**
 * Normalize raw per-category token estimates to match the real latest context window total.
 * Preserves fixed prompt overhead (system prompt, tool schemas, rules, skills, MCP, plugins)
 * and proportionally scales active conversation buckets (tool_io / assistant / user / messages)
 * so the 90% black-box is cleanly broken down while summing faithfully to realContextTokens.
 */
export function normalizeCategories(
  raw: Partial<Record<CategoryKey, number>>,
  exactFlags: Partial<Record<CategoryKey, boolean>>,
  realContextTokens: number,
): ContextCategory[] {
  const cleaned = emptyRawCategories();
  for (const k of ALL_CATEGORY_KEYS) {
    cleaned[k] = Math.max(0, raw[k] || 0);
  }

  const overheadSum = OVERHEAD_KEYS.reduce((acc, k) => acc + cleaned[k], 0);
  const convSum = CONVERSATION_KEYS.reduce((acc, k) => acc + cleaned[k], 0);
  const rawSum = convSum + overheadSum;
  const targetTotal = realContextTokens > 0 ? realContextTokens : rawSum;
  if (targetTotal <= 0) {
    return [];
  }

  const finalTokens: Record<CategoryKey, number> = { ...cleaned };

  if (realContextTokens > 0) {
    if (overheadSum > 0 && overheadSum < realContextTokens * 0.85) {
      const convBudget = Math.max(0, realContextTokens - overheadSum);
      if (convSum > 0) {
        let assigned = 0;
        let largestKey: CategoryKey = "tool_io";
        let largestRaw = -1;
        for (const k of CONVERSATION_KEYS) {
          if (cleaned[k] > largestRaw) {
            largestRaw = cleaned[k];
            largestKey = k;
          }
          const scaled = Math.round((cleaned[k] / convSum) * convBudget);
          finalTokens[k] = scaled;
          assigned += scaled;
        }
        finalTokens[largestKey] = Math.max(0, finalTokens[largestKey] + (convBudget - assigned));
      } else {
        finalTokens.messages = convBudget;
      }
    } else if (overheadSum === 0) {
      finalTokens.system_prompt = Math.round(realContextTokens * 0.14);
      finalTokens.builtin_tools = Math.round(realContextTokens * 0.16);
      const convBudget = Math.max(
        0,
        realContextTokens - finalTokens.system_prompt - finalTokens.builtin_tools,
      );
      if (convSum > 0) {
        let assigned = 0;
        let largestKey: CategoryKey = "tool_io";
        let largestRaw = -1;
        for (const k of CONVERSATION_KEYS) {
          if (cleaned[k] > largestRaw) {
            largestRaw = cleaned[k];
            largestKey = k;
          }
          const scaled = Math.round((cleaned[k] / convSum) * convBudget);
          finalTokens[k] = scaled;
          assigned += scaled;
        }
        finalTokens[largestKey] = Math.max(0, finalTokens[largestKey] + (convBudget - assigned));
      } else {
        finalTokens.messages = convBudget;
      }
    } else {
      const scale = realContextTokens / Math.max(1, rawSum);
      for (const k of ALL_CATEGORY_KEYS) {
        finalTokens[k] = Math.round(cleaned[k] * scale);
      }
    }
  }

  return ALL_CATEGORY_KEYS.map((key) => {
    const tokens = Math.round(finalTokens[key]);
    const pct = targetTotal > 0 ? Math.round((tokens / targetTotal) * 1000) / 10 : 0;
    return {
      key,
      tokens,
      pct,
      exact: Boolean(exactFlags[key]),
    };
  })
    .filter((item) => item.tokens > 0 && item.pct > 0)
    .sort((a, b) => b.tokens - a.tokens);
}

/**
 * Decays pre-compaction conversation buckets when a compaction occurs and caps any carried-over
 * remainder to the post-compaction conversation budget so pre-compaction bloat cannot drown out
 * fresh post-compaction turns.
 */
export function applyCompactionDecay(
  live: { tool: number; assistant: number; user: number },
  reqCtx: number,
  overheadRaw: number,
  incoming: { tool: number; assistant: number; user: number },
  explicitBoundary = false,
): void {
  const toolFactor = explicitBoundary ? 0.06 : 0.14;
  const asstFactor = explicitBoundary ? 0.14 : 0.24;
  const userFactor = explicitBoundary ? 0.20 : 0.34;

  let t = Math.round(Math.max(0, live.tool) * toolFactor);
  let a = Math.round(Math.max(0, live.assistant) * asstFactor);
  let u = Math.round(Math.max(0, live.user) * userFactor);

  const clampedOverhead = Math.min(Math.round(Math.max(0, overheadRaw)), Math.round(Math.max(0, reqCtx) * 0.85));
  const convBudget = Math.max(0, Math.round(reqCtx) - clampedOverhead);
  const incomingSum =
    Math.max(0, incoming.tool) + Math.max(0, incoming.assistant) + Math.max(0, incoming.user);
  const maxCarry = Math.max(0, convBudget - incomingSum);
  const decayedSum = t + a + u;

  if (decayedSum > maxCarry) {
    if (maxCarry <= 0) {
      t = 0;
      a = 0;
      u = 0;
    } else {
      const scale = maxCarry / decayedSum;
      t = Math.round(t * scale);
      a = Math.round(a * scale);
      u = Math.round(u * scale);
    }
  }

  live.tool = t + Math.max(0, incoming.tool);
  live.assistant = a + Math.max(0, incoming.assistant);
  live.user = u + Math.max(0, incoming.user);
}

/**
 * Compute proportional 4-way split (tool / assistant / user / overhead) anchored to `realTokens`.
 */
export function buildAnchoredSplit(
  toolRaw: number,
  assistantRaw: number,
  userRaw: number,
  overheadRaw: number,
  realTokens: number,
): ContextSplitSnapshot {
  const t = Math.max(0, toolRaw);
  const a = Math.max(0, assistantRaw);
  const u = Math.max(0, userRaw);
  const o = Math.max(0, overheadRaw);
  if (realTokens <= 0) {
    return { tool: Math.round(t), assistant: Math.round(a), user: Math.round(u), overhead: Math.round(o) };
  }
  const convSum = t + a + u;
  const clampedOverhead = Math.min(Math.round(o), Math.round(realTokens * 0.85));
  const convBudget = Math.max(0, realTokens - clampedOverhead);
  if (convSum <= 0) {
    return { tool: 0, assistant: convBudget, user: 0, overhead: clampedOverhead };
  }
  const tool = Math.round((t / convSum) * convBudget);
  const assistant = Math.round((a / convSum) * convBudget);
  const user = Math.max(0, convBudget - tool - assistant);
  return { tool, assistant, user, overhead: clampedOverhead };
}

/**
 * Computes full-history compaction count and the latest compaction's drop percentage
 * over an unsliced context trend array (so truncating `trend` to the last N points
 * never loses earlier compactions or the last drop percentage).
 */
export function summarizeTrendCompactions(
  trend: readonly ContextTrendPoint[],
): {
  compactionCount: number;
  lastCompactionIdx: number;
  lastCompactionDropPct: number | null;
} {
  let compactionCount = 0;
  let lastCompactionIdx = -1;
  let lastCompactionDropPct: number | null = null;

  for (let i = 1; i < trend.length; i += 1) {
    const prev = trend[i - 1]!;
    const cur = trend[i]!;
    if (cur.isCompaction || isCompactionDrop(prev.totalTokens, cur.totalTokens)) {
      compactionCount += 1;
      lastCompactionIdx = i;
      if (prev.totalTokens > 0) {
        lastCompactionDropPct = Math.round(((prev.totalTokens - cur.totalTokens) / prev.totalTokens) * 100);
      }
    }
  }

  return { compactionCount, lastCompactionIdx, lastCompactionDropPct };
}

/**
 * Estimate remaining turns before reaching 80% warning line (or 100% ceiling if already >=80%),
 * using median/mean positive net token growth across recent turns after the latest compaction.
 */
export function computeRunwayEstimate(
  trend: readonly ContextTrendPoint[],
  usedTokens: number,
  maxTokens: number,
): {
  estimatedTurnsRemaining: number | null;
  avgGrowthPerTurn: number | null;
  compactionCount: number;
  lastCompactionDropPct: number | null;
  lastStepDeltaTokens: number;
} {
  const lastStepDeltaTokens = trend.length > 0 ? (trend[trend.length - 1]?.deltaTokens ?? 0) : 0;
  const { compactionCount, lastCompactionIdx, lastCompactionDropPct } = summarizeTrendCompactions(trend);

  if (maxTokens <= 0 || usedTokens <= 0 || trend.length < 2) {
    return {
      estimatedTurnsRemaining: null,
      avgGrowthPerTurn: null,
      compactionCount,
      lastCompactionDropPct,
      lastStepDeltaTokens,
    };
  }

  // Group points after the latest compaction by turnIndex
  const postSlice = lastCompactionIdx >= 0 ? trend.slice(lastCompactionIdx) : trend;
  const turnPeaks = new Map<number, number>();
  for (const pt of postSlice) {
    const k = pt.turnIndex > 0 ? pt.turnIndex : pt.step;
    const prev = turnPeaks.get(k) ?? 0;
    if (pt.totalTokens > prev) turnPeaks.set(k, pt.totalTokens);
  }
  const orderedPeaks = [...turnPeaks.entries()]
    .sort((a, b) => a[0] - b[0])
    .map((e) => e[1]);

  const deltas: number[] = [];
  for (let i = 1; i < orderedPeaks.length; i += 1) {
    const d = orderedPeaks[i]! - orderedPeaks[i - 1]!;
    if (d > 500) deltas.push(d);
  }

  // Fallback to positive step deltas when all requests fall within 1 turn
  if (deltas.length === 0) {
    for (let i = 1; i < postSlice.length; i += 1) {
      const d = postSlice[i]!.totalTokens - postSlice[i - 1]!.totalTokens;
      if (d > 500) deltas.push(d);
    }
  }

  if (deltas.length === 0) {
    return {
      estimatedTurnsRemaining: null,
      avgGrowthPerTurn: null,
      compactionCount,
      lastCompactionDropPct,
      lastStepDeltaTokens,
    };
  }

  const recent = deltas.slice(-5);
  const avgGrowth = Math.round(recent.reduce((a, b) => a + b, 0) / recent.length);
  if (avgGrowth <= 0) {
    return {
      estimatedTurnsRemaining: null,
      avgGrowthPerTurn: null,
      compactionCount,
      lastCompactionDropPct,
      lastStepDeltaTokens,
    };
  }

  const ceiling = usedTokens >= maxTokens * 0.8 ? maxTokens : Math.round(maxTokens * 0.85);
  const headroom = Math.max(0, ceiling - usedTokens);
  const estTurns = Math.max(0, Math.min(999, Math.floor(headroom / avgGrowth)));

  return {
    estimatedTurnsRemaining: estTurns,
    avgGrowthPerTurn: avgGrowth,
    compactionCount,
    lastCompactionDropPct,
    lastStepDeltaTokens,
  };
}

export function unwrapJsonStringValue(value: unknown): unknown {
  if (typeof value !== "string") return value;
  const trimmed = value.trim();
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (typeof parsed === "string") return parsed;
    } catch {
      return trimmed.slice(1, -1).replace(/\\"/g, '"').replace(/\\n/g, "\n");
    }
  }
  return value;
}

/**
 * Unwraps Antigravity's double-JSON-encoded tool call arguments (where string values
 * are serialized as `"\"/path/to/file.ts\""` or `"\"ls -la \\\"dir\\\"\""`) while
 * leaving standard Claude / Codex argument objects completely untouched.
 */
export function normalizeToolArgs(raw: unknown): Record<string, unknown> | null {
  if (!raw) return null;
  let obj: Record<string, unknown> | null = null;
  if (typeof raw === "object" && !Array.isArray(raw)) {
    obj = raw as Record<string, unknown>;
  } else if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        obj = parsed as Record<string, unknown>;
      }
    } catch {
      return null;
    }
  }
  if (!obj) return null;

  let changed = false;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    const unwrapped = unwrapJsonStringValue(v);
    if (unwrapped !== v) changed = true;
    out[k] = unwrapped;
  }
  return changed ? out : obj;
}

export function cleanUserPromptLabel(raw: string, fallback = "用户提问", maxLen = 64): string {
  if (!raw) return fallback;
  let text = raw;
  const reqMatch = /<USER_REQUEST>\s*([\s\S]*?)\s*<\/USER_REQUEST>/i.exec(text);
  if (reqMatch && reqMatch[1]?.trim()) {
    text = reqMatch[1].trim();
  } else {
    text = text
      .replace(/<CONTEXT_SUMMARY>[\s\S]*?<\/CONTEXT_SUMMARY>/gi, " ")
      .replace(/<ADDITIONAL_METADATA>[\s\S]*?<\/ADDITIONAL_METADATA>/gi, " ")
      .replace(/<USER_SETTINGS_CHANGE>[\s\S]*?<\/USER_SETTINGS_CHANGE>/gi, " ")
      .replace(/<\/?USER_REQUEST>/gi, " ")
      .replace(/^\s*Created At:[^\n]*$/gim, " ")
      .trim();
  }
  return truncateLabel(text || fallback, maxLen);
}

const AGY_PARENT_MSG_RE =
  /\[Message\][^\n]*?\bsender=([^\s\]]+)[^\n]*?\bcontent=([\s\S]+)/i;

/**
 * Detects an Antigravity nested subagent's incoming parent-agent `SYSTEM_MESSAGE`
 * (where `sender` is a parent conversation UUID/agent id rather than `"system"`),
 * returning the sender id and unwrapped task prompt content.
 */
export function parseAntigravitySubagentMessage(
  obj: Record<string, unknown>,
  rawContent?: string,
): { sender: string; content: string } | null {
  const directSender = typeof obj.sender === "string" ? obj.sender.trim() : "";
  const contentStr =
    typeof rawContent === "string"
      ? rawContent
      : typeof obj.content === "string"
        ? obj.content
        : "";

  const m = AGY_PARENT_MSG_RE.exec(contentStr);
  if (m && m[1]) {
    const sender = m[1].trim();
    if (sender && sender.toLowerCase() !== "system") {
      const body = (m[2] ?? "")
        .replace(/<\/SYSTEM_MESSAGE>\s*$/i, "")
        .trim();
      return { sender, content: body };
    }
  }

  if (directSender && directSender.toLowerCase() !== "system") {
    return { sender: directSender, content: contentStr.trim() };
  }

  return null;
}

export function truncateLabel(text: string, maxLen = 72): string {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, maxLen - 1)}…`;
}

export function shortFileName(filePath: string): string {
  if (!filePath) return "";
  const unwrapped = unwrapJsonStringValue(filePath);
  const clean = String(unwrapped)
    .replace(/^file:\/\//, "")
    .replace(/^["']+|["']+$/g, "")
    .trim();
  return basename(clean) || clean;
}

export function extractFileOpHint(
  toolName: string,
  rawArgs: Record<string, unknown> | null,
): {
  kind: "read" | "write" | "search";
  path: string;
  addedLines: number;
  removedLines: number;
  readLines: number;
  rangeKey: string;
} | null {
  const args = normalizeToolArgs(rawArgs);
  const name = toolName.toLowerCase();
  let kind: "read" | "write" | "search" | null = null;
  if (
    name === "read_file" ||
    name === "read" ||
    name === "view_file" ||
    name === "cat" ||
    name === "read_image"
  ) {
    kind = "read";
  } else if (
    name === "edit_file" ||
    name === "edit" ||
    name === "write_file" ||
    name === "write" ||
    name === "write_to_file" ||
    name === "replace_file_content" ||
    name === "multi_replace_file_content" ||
    name === "apply_patch"
  ) {
    kind = "write";
  } else if (
    name === "grep" ||
    name === "glob" ||
    name === "grep_search" ||
    name === "find_by_name" ||
    name === "list_dir" ||
    name === "search_files"
  ) {
    kind = "search";
  } else if (name === "str_replace_editor" && args) {
    kind = args.command === "view" ? "read" : "write";
  }

  if (!kind || !args) return null;

  let path = "";
  for (const key of [
    "Path",
    "path",
    "file_path",
    "filePath",
    "TargetFile",
    "target_file",
    "AbsolutePath",
    "SearchPath",
    "SearchDirectory",
    "DirectoryPath",
  ]) {
    const v = args[key];
    if (typeof v === "string" && v.trim()) {
      path = v.trim().replace(/^["']+|["']+$/g, "");
      break;
    }
  }
  if (!path && kind === "search") {
    const pat = args.pattern ?? args.Query ?? args.query;
    if (typeof pat === "string" && pat.trim()) path = pat.trim();
  }
  if (!path) return null;

  const countLines = (val: unknown): number => {
    if (typeof val !== "string" || !val) return 0;
    let n = 1;
    for (let i = 0; i < val.length; i += 1) {
      if (val.charCodeAt(i) === 10) n += 1;
    }
    return n;
  };

  let addedLines = 0;
  let removedLines = 0;
  let readLines = 0;
  let rangeKey = "full";
  if (kind === "write") {
    if (Array.isArray(args.Edits)) {
      for (const ed of args.Edits) {
        if (!ed || typeof ed !== "object") continue;
        const r = ed as Record<string, unknown>;
        addedLines += countLines(unwrapJsonStringValue(r.Replacement));
        removedLines += countLines(unwrapJsonStringValue(r.Target));
      }
    } else {
      addedLines = countLines(
        args.Replacement ?? args.new_string ?? args.new_str ?? args.Content ?? args.content ?? args.CodeContent,
      );
      removedLines = countLines(args.Target ?? args.old_string ?? args.old_str);
    }
  } else if (kind === "read") {
    const start = Number(args.StartLine ?? args.offset ?? 0);
    const end = Number(args.EndLine ?? 0);
    const limit = Number(args.limit ?? 0);
    if (end > 0 && end >= start) {
      readLines = end - Math.max(1, start) + 1;
      rangeKey = `${Math.max(1, start)}-${end}`;
    } else if (limit > 0) {
      readLines = limit;
      rangeKey = `${Math.max(1, start)}+${limit}`;
    }
  }

  return { kind, path, addedLines, removedLines, readLines, rangeKey };
}

export function extractShellCommandHint(
  toolName: string,
  rawArgs: Record<string, unknown> | null,
): { command: string; program: string } | null {
  const args = normalizeToolArgs(rawArgs);
  const name = toolName.toLowerCase();
  if (
    name !== "run_command" &&
    name !== "bash" &&
    name !== "exec_command" &&
    name !== "shell" &&
    name !== "terminal" &&
    name !== "run_terminal_command"
  ) {
    return null;
  }
  if (!args) return null;
  const raw =
    args.CommandLine ?? args.command ?? args.cmd ?? args.script ?? args.input;
  if (typeof raw !== "string" || !raw.trim()) return null;
  const command = raw.replace(/\s+/g, " ").trim();
  const firstToken = command.split(/\s+/)[0] ?? "";
  const program = basename(firstToken.replace(/^['"]|['"]$/g, "")) || firstToken.slice(0, 24);
  return { command: truncateLabel(command, 120), program: program || "sh" };
}

/**
 * Produces a concise human-readable target summary for any tool invocation
 * (file name + line range, shell command, web search query, subagent role, etc.)
 * and avoids repeating the tool name itself.
 */
export function summarizeToolTarget(
  toolName: string,
  rawArgs: Record<string, unknown> | null,
  maxLen = 56,
): string {
  const args = normalizeToolArgs(rawArgs);
  const fileOp = extractFileOpHint(toolName, args);
  if (fileOp) {
    const base = shortFileName(fileOp.path);
    if (fileOp.kind === "read" && fileOp.readLines > 0) {
      return `${base} (${fileOp.readLines} 行)`;
    }
    if (fileOp.kind === "write" && (fileOp.addedLines > 0 || fileOp.removedLines > 0)) {
      return `${base} (+${fileOp.addedLines}/-${fileOp.removedLines})`;
    }
    return base;
  }
  const cmdOp = extractShellCommandHint(toolName, args);
  if (cmdOp) {
    return truncateLabel(cmdOp.command, maxLen);
  }
  if (args) {
    for (const key of [
      "toolSummary",
      "query",
      "Query",
      "url",
      "URL",
      "pattern",
      "Pattern",
      "Role",
      "title",
      "Title",
      "Prompt",
      "prompt",
      "Description",
      "Message",
      "Name",
      "name",
      "Action",
      "action",
    ]) {
      const val = args[key];
      if (typeof val === "string" && val.trim()) {
        return truncateLabel(val.trim(), maxLen);
      }
    }
    for (const val of Object.values(args)) {
      if (typeof val === "string" && val.trim().length > 0 && val.trim().length < 240) {
        return truncateLabel(val.trim(), maxLen);
      }
    }
  }
  return "";
}

export function buildContextDiagnostics(input: {
  usedTokens: number;
  maxTokens: number;
  usedPct: number;
  categories: readonly ContextCategory[];
  files: readonly ContextFileActivity[];
  estimatedTurnsRemaining: number | null;
  groups: readonly ContextInspectorGroup[];
}): ContextDiagnostic[] {
  const out: ContextDiagnostic[] = [];
  const toolCat = input.categories.find((c) => c.key === "tool_io");
  const dupFile = input.files.find((f) => f.duplicateRead && f.tokens >= 6_000);
  const overheadTokens = input.categories
    .filter((c) => c.key === "mcp" || c.key === "rules" || c.key === "skills" || c.key === "builtin_tools")
    .reduce((acc, c) => acc + c.tokens, 0);
  const overheadWindowPct = input.maxTokens > 0 ? (overheadTokens / input.maxTokens) * 100 : 0;

  if (input.usedPct >= 80 || (input.estimatedTurnsRemaining !== null && input.estimatedTurnsRemaining <= 3)) {
    out.push({
      id: "near-ceiling",
      severity: input.usedPct >= 85 ? "crit" : "warn",
      title: `上下文已达 ${Math.round(input.usedPct)}%`,
      detail:
        input.estimatedTurnsRemaining !== null
          ? `按近期增速预计仅剩 ~${input.estimatedTurnsRemaining} 轮，建议尽快执行 /compact 释放空间。`
          : "接近上限，建议执行 /compact 释放历史工具输出空间。",
      targetCategory: toolCat ? "tool_io" : null,
      targetItemId: null,
    });
  }

  if (dupFile) {
    out.push({
      id: `dup-${dupFile.shortName}`,
      severity: "warn",
      title: `${dupFile.shortName} 被重复读取 ${dupFile.reads} 次`,
      detail: `单文件累计占用约 ${Math.round(dupFile.tokens / 1000)}K tokens，完成当前任务后可压缩清理重复片段。`,
      targetCategory: "tool_io",
      targetItemId: null,
    });
  } else if (toolCat && toolCat.pct >= 55) {
    const toolGroup = input.groups.find((g) => g.key === "tool_io");
    const top3Sum = (toolGroup?.items ?? []).slice(0, 3).reduce((acc, it) => acc + it.tokens, 0);
    const top3K = Math.round(top3Sum / 1000);
    out.push({
      id: "tool-heavy",
      severity: "info",
      title: `工具结果占当前上下文 ${toolCat.pct.toFixed(1)}%`,
      detail:
        top3K > 0
          ? `仅前 3 条大输出即占约 ${top3K}K tokens；阶段性收尾后执行 /compact 可大幅瘦身。`
          : "大部分上下文为工具输出与文件读取，阶段性完成后可执行 /compact 释放空间。",
      targetCategory: "tool_io",
      targetItemId: toolGroup?.items[0]?.id ?? null,
    });
  }

  if (overheadWindowPct >= 15) {
    out.push({
      id: "high-fixed-overhead",
      severity: "warn",
      title: `固定规则 / MCP / 工具定义占窗口 ${Math.round(overheadWindowPct)}%`,
      detail: "可展开下方「规则 / 技能 / MCP」分组，检查是否有过长的规则文件或未使用的 MCP 定义。",
      targetCategory: "mcp",
      targetItemId: null,
    });
  }

  return out.slice(0, 2);
}

/**
 * Build grouped ContextInspectorGroup list from collected active items with strict bounds
 * (max 30 items per group, 120 total) so RPC payload stays < 25 KB.
 */
export function assembleInspectorGroups(
  items: readonly ContextInspectorItem[],
  categories: readonly ContextCategory[],
  actualTokens: number,
  lastStep: number,
  lastTurn: number,
): ContextInspectorGroup[] {
  const byCat = new Map<CategoryKey, ContextInspectorItem[]>();
  for (const item of items) {
    const list = byCat.get(item.category) ?? [];
    list.push(item);
    byCat.set(item.category, list);
  }

  const catTokenMap = new Map<CategoryKey, { tokens: number; pct: number }>();
  for (const c of categories) {
    catTokenMap.set(c.key, { tokens: c.tokens, pct: c.pct });
  }

  const keys = new Set<CategoryKey>([
    ...categories.map((c) => c.key),
    ...byCat.keys(),
  ]);

  const groups: ContextInspectorGroup[] = [];
  for (const key of keys) {
    const list = [...(byCat.get(key) ?? [])].sort((a, b) => b.tokens - a.tokens);
    const estSum = list.reduce((acc, it) => acc + it.tokens, 0);
    const catRef = catTokenMap.get(key);
    const tokens = catRef ? catRef.tokens : estSum;
    const pct = catRef
      ? catRef.pct
      : actualTokens > 0
        ? Math.round((tokens / actualTokens) * 1000) / 10
        : 0;
    if (tokens <= 0 && list.length === 0) continue;

    let deltaStepItems = 0;
    let deltaStepTokens = 0;
    let deltaTurnItems = 0;
    let deltaTurnTokens = 0;
    for (const it of list) {
      if (it.isNewInLastStep || (lastStep > 0 && it.step === lastStep)) {
        deltaStepItems += 1;
        deltaStepTokens += it.tokens;
      }
      if (it.isNewInLastTurn || (lastTurn > 0 && it.turn === lastTurn)) {
        deltaTurnItems += 1;
        deltaTurnTokens += it.tokens;
      }
    }

    groups.push({
      key,
      itemCount: list.length,
      tokens,
      pct,
      deltaStepItems,
      deltaStepTokens,
      deltaTurnItems,
      deltaTurnTokens,
      items: list.slice(0, 30),
    });
  }

  groups.sort((a, b) => b.tokens - a.tokens);

  // Global cap at 120 items total across all groups
  let remainingBudget = 120;
  return groups.map((g) => {
    const take = Math.min(g.items.length, remainingBudget);
    remainingBudget = Math.max(0, remainingBudget - take);
    return { ...g, items: g.items.slice(0, take) };
  });
}

/**
 * Decodes a UTF-8 buffer slice cleanly on character boundaries so truncating at a byte limit
 * never splits multi-byte CJK or emoji sequences into U+FFFD replacement garbage.
 */
export function decodeUtf8CleanSlice(buf: Buffer, trimIncompleteStart = false): string {
  let start = 0;
  let end = buf.length;
  if (trimIncompleteStart) {
    while (start < end && start < 3 && (buf[start]! & 0xc0) === 0x80) {
      start += 1;
    }
  }
  if (end > start) {
    let i = end - 1;
    while (i >= start && end - i <= 3 && (buf[i]! & 0xc0) === 0x80) {
      i -= 1;
    }
    if (i >= start) {
      const lead = buf[i]!;
      let expectedLen = 1;
      if ((lead & 0x80) === 0x00) expectedLen = 1;
      else if ((lead & 0xe0) === 0xc0) expectedLen = 2;
      else if ((lead & 0xf0) === 0xe0) expectedLen = 3;
      else if ((lead & 0xf8) === 0xf0) expectedLen = 4;
      else expectedLen = 0;
      const actualLen = end - i;
      if (expectedLen > 0 && actualLen < expectedLen) {
        end = i;
      }
    }
  }
  return buf.subarray(start, end).toString("utf8");
}

/**
 * Slices a JS string to at most `maxChars` UTF-16 code units without splitting a surrogate pair.
 */
export function safeSliceChars(str: string, maxChars: number): string {
  if (str.length <= maxChars) return str;
  let end = Math.max(0, maxChars);
  if (end > 0) {
    const code = str.charCodeAt(end - 1);
    if (code >= 0xd800 && code <= 0xdbff) {
      end -= 1;
    }
  }
  return str.slice(0, end);
}

/**
 * Safely reads a bounded UTF-8 excerpt starting at `byteOffset` from a file,
 * extracting human-readable preview text from a JSONL line or plain markdown rule/skill file
 * without ever splitting multi-byte CJK / emoji characters.
 */
export async function readBoundedByteExcerpt(
  filePath: string,
  byteOffset: number,
  byteLength: number,
  maxChars = 2_048,
): Promise<{ ok: boolean; excerpt: string; truncated: boolean; totalBytes: number; error?: string }> {
  let fh: fs.FileHandle | null = null;
  try {
    const st = await fs.stat(filePath);
    const safeOffset = Math.max(0, Math.min(byteOffset, st.size));
    const available = Math.max(0, st.size - safeOffset);
    const targetLen = byteLength > 0 ? Math.min(byteLength, available) : available;
    // Allow up to 3 bytes/char so UTF-8 CJK markdown files decode cleanly up to `maxChars` characters.
    const readLen = Math.min(maxChars * 3, targetLen);
    if (readLen <= 0) {
      return { ok: true, excerpt: "(空内容)", truncated: false, totalBytes: 0 };
    }
    fh = await fs.open(filePath, "r");
    const buf = Buffer.allocUnsafe(readLen);
    const { bytesRead } = await fh.read(buf, 0, readLen, safeOffset);
    const readAllTarget = bytesRead >= targetLen;
    let raw = decodeUtf8CleanSlice(buf.subarray(0, bytesRead), safeOffset > 0);
    let parsedJsonlFully = false;

    // If this is a JSONL record that parses cleanly (or starts with '{'), pull the cleanest readable payload
    const trimmed = raw.trim();
    if (trimmed.startsWith("{")) {
      const nl = trimmed.indexOf("\n");
      const firstLine = nl >= 0 ? trimmed.slice(0, nl) : trimmed;
      try {
        const parsed = JSON.parse(firstLine) as Record<string, unknown>;
        const candidate =
          parsed.content ??
          (parsed.message as Record<string, unknown> | undefined)?.content ??
          (parsed.payload as Record<string, unknown> | undefined)?.output ??
          (parsed.payload as Record<string, unknown> | undefined)?.content ??
          parsed.rendered ??
          parsed.thinking ??
          parsed;
        raw = typeof candidate === "string" ? candidate : JSON.stringify(candidate, null, 2);
        parsedJsonlFully = true;
      } catch {
        // Line longer than readLen: pretty-clean prefix directly
        const contentIdx = firstLine.indexOf('"content":');
        if (contentIdx >= 0 && contentIdx < 400) {
          raw = firstLine.slice(contentIdx + 10).replace(/^[\s"]*/, "").replace(/\\n/g, "\n").replace(/\\"/g, '"');
        }
      }
    }

    const truncated = (!readAllTarget && !parsedJsonlFully) || raw.length > maxChars;
    const excerpt = raw.length > maxChars ? safeSliceChars(raw, maxChars) : raw;
    return { ok: true, excerpt, truncated, totalBytes: targetLen };
  } catch (err) {
    return {
      ok: false,
      excerpt: "",
      truncated: false,
      totalBytes: 0,
      error: err instanceof Error ? err.message : "Failed to read preview",
    };
  } finally {
    await fh?.close().catch(() => {});
  }
}

export async function safeReadText(filePath: string): Promise<string | null> {
  try {
    return await fs.readFile(filePath, "utf8");
  } catch {
    return null;
  }
}

/**
 * Streams a UTF-8 JSONL file line-by-line without allocating a full-file string or line array,
 * yielding periodically so large multi-megabyte transcripts never block the plugin event loop.
 */
export async function* iterateJsonlLines(filePath: string): AsyncGenerator<string> {
  const stream = createReadStream(filePath, { encoding: "utf8", highWaterMark: 64 * 1024 });
  const rl = createInterface({ input: stream, crlfDelay: Infinity });
  try {
    let count = 0;
    for await (const line of rl) {
      if (line.length > 0) {
        yield line;
      }
      count += 1;
      if ((count & 255) === 0) {
        await new Promise<void>((resolve) => setImmediate(resolve));
      }
    }
  } finally {
    rl.close();
    stream.destroy();
  }
}

export async function forEachJsonlLine(
  filePath: string,
  onLine: (line: string) => void,
): Promise<boolean> {
  let stream: ReturnType<typeof createReadStream> | null = null;
  let rl: ReturnType<typeof createInterface> | null = null;
  try {
    stream = createReadStream(filePath, { encoding: "utf8", highWaterMark: 64 * 1024 });
    rl = createInterface({ input: stream, crlfDelay: Infinity });
    let count = 0;
    for await (const line of rl) {
      if (line.length > 0) {
        onLine(line);
      }
      count += 1;
      if ((count & 255) === 0) {
        await new Promise<void>((resolve) => setImmediate(resolve));
      }
    }
    return true;
  } catch {
    return false;
  } finally {
    rl?.close();
    stream?.destroy();
  }
}

/**
 * Reads only the leading `maxBytes` of a file so fallback session matching never loads
 * multi-megabyte JSONL transcripts into memory just to check cwd/title/created_at.
 */
export async function safeReadHead(filePath: string, maxBytes = 8_192): Promise<string | null> {
  let fh: fs.FileHandle | null = null;
  try {
    fh = await fs.open(filePath, "r");
    const buf = Buffer.allocUnsafe(maxBytes);
    const { bytesRead } = await fh.read(buf, 0, maxBytes, 0);
    return decodeUtf8CleanSlice(buf.subarray(0, bytesRead), false);
  } catch {
    return null;
  } finally {
    await fh?.close().catch(() => {});
  }
}

export function setBoundedCache<K, V>(map: Map<K, V>, key: K, value: V, maxEntries: number): void {
  if (map.has(key)) {
    map.delete(key);
  }
  map.set(key, value);
  while (map.size > maxEntries) {
    const oldest = map.keys().next().value;
    if (oldest === undefined) break;
    map.delete(oldest);
  }
}

export async function safeStat(filePath: string): Promise<{ mtimeMs: number; size: number } | null> {
  try {
    const st = await fs.stat(filePath);
    return { mtimeMs: st.mtimeMs, size: st.size };
  } catch {
    return null;
  }
}

export function parseIsoMs(value: unknown): number | null {
  if (typeof value !== "string" || !value) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

const SESSION_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function looksLikeSessionUuid(val: string | null | undefined): boolean {
  return typeof val === "string" && SESSION_UUID_RE.test(val.trim());
}

const GENERIC_AGENT_TITLES = new Set([
  "new chat",
  "new agent",
  "new session",
  "untitled",
  "antigravity",
  "claude",
  "claude code",
  "codex",
  "新对话",
  "新会话",
  "未命名",
]);

export function normalizeTitleHint(title: string | null | undefined): string | null {
  if (!title) return null;
  const cleaned = title.replace(/\s+/g, " ").trim();
  if (cleaned.length < 4) return null;
  if (GENERIC_AGENT_TITLES.has(cleaned.toLowerCase())) return null;
  return cleaned.slice(0, 28);
}

/**
 * Checks whether `targetCwd` appears as an exact path boundary inside a transcript head
 * (avoiding prefix false positives like `/work/Paseo` matching `/work/Paseo/AI`).
 */
export function headContainsExactCwd(head: string, targetCwd: string): boolean {
  if (!head || !targetCwd) return false;
  let idx = head.indexOf(targetCwd);
  while (idx !== -1) {
    const before = idx > 0 ? head[idx - 1] : "\n";
    const after = head[idx + targetCwd.length] ?? "\n";
    const validBefore =
      before === undefined ||
      before === "\n" ||
      before === " " ||
      before === '"' ||
      before === "'" ||
      before === ":" ||
      before === "=" ||
      before === "-";
    const validAfter =
      after === "\n" ||
      after === "\r" ||
      after === '"' ||
      after === "'" ||
      after === " " ||
      after === "," ||
      after === "}" ||
      after === "]" ||
      after === "\\";
    if (validBefore && validAfter) return true;
    idx = head.indexOf(targetCwd, idx + targetCwd.length);
  }
  return false;
}

export function extractFirstJsonTimestampMs(head: string, maxLines = 6): number | null {
  const lines = head.split("\n");
  const limit = Math.min(lines.length, maxLines);
  for (let i = 0; i < limit; i += 1) {
    const line = lines[i]?.trim();
    if (!line) continue;
    try {
      const obj = JSON.parse(line) as Record<string, unknown>;
      const payload = obj.payload as Record<string, unknown> | undefined;
      const ms =
        parseIsoMs(obj.created_at) ??
        parseIsoMs(obj.timestamp) ??
        parseIsoMs(payload?.timestamp);
      if (ms !== null) return ms;
    } catch {
      // ignore partial or malformed line
    }
  }
  return null;
}

export function extractCodexSessionMetaId(head: string): string | null {
  const firstLine = head.split("\n", 1)[0]?.trim();
  if (!firstLine) return null;
  try {
    const obj = JSON.parse(firstLine) as Record<string, unknown>;
    if (obj.type !== "session_meta" || !obj.payload || typeof obj.payload !== "object") return null;
    const payload = obj.payload as Record<string, unknown>;
    if (typeof payload.id === "string" && payload.id.trim()) return payload.id.trim();
    if (typeof payload.session_id === "string" && payload.session_id.trim()) return payload.session_id.trim();
  } catch {
    // ignore
  }
  return null;
}

export function normalizeCwd(cwd: string | null | undefined): string {
  if (!cwd) return "";
  return cwd.replace(/\/+$/, "").trim();
}

/**
 * Extracts and normalizes a `cwd` field from the first valid JSON lines of a JSONL head.
 * Avoids substring false positives such as `/work/Paseo` matching `/work/Paseo/AI`.
 */
export function extractFirstJsonCwd(head: string, maxLines = 6): string {
  const lines = head.split("\n");
  const limit = Math.min(lines.length, maxLines);
  for (let i = 0; i < limit; i += 1) {
    const line = lines[i]?.trim();
    if (!line) continue;
    try {
      const obj = JSON.parse(line) as Record<string, unknown>;
      const direct = typeof obj.cwd === "string" ? obj.cwd : null;
      const payload = obj.payload as Record<string, unknown> | undefined;
      const fromPayload = typeof payload?.cwd === "string" ? payload.cwd : null;
      const meta = obj.metadata as Record<string, unknown> | undefined;
      const fromMeta = typeof meta?.cwd === "string" ? meta.cwd : null;
      const found = direct ?? fromPayload ?? fromMeta;
      if (found) {
        return normalizeCwd(found);
      }
    } catch {
      // ignore partial or malformed line
    }
  }
  return "";
}

export type { ContextCommandActivity, ContextCompactionDetail, ContextDiagnostic, ContextEvent, ContextFileActivity, ContextInspectorGroup, ContextInspectorItem, ContextToolStat };
