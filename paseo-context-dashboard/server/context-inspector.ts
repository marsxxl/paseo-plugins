import { createReadStream } from "node:fs";
import {
  isAntigravityProvider,
  isCompactionDrop,
  type CategoryKey,
  type ContextCommandActivity,
  type ContextCompactionDetail,
  type ContextEvent,
  type ContextFileActivity,
  type ContextInspectorData,
  type ContextInspectorItem,
  type ContextSplitSnapshot,
  type ContextToolStat,
  type ContextTrendPoint,
} from "../shared/contracts.js";
import {
  estimateLocalAntigravityConfigTokens,
  resolveAntigravityTranscriptPath,
} from "./adapters/antigravity.js";
import { resolveClaudeSessionPath } from "./adapters/claude.js";
import { resolveCodexSessionPath } from "./adapters/codex.js";
import {
  applyCompactionDecay,
  assembleInspectorGroups,
  buildAnchoredSplit,
  buildContextDiagnostics,
  cleanUserPromptLabel,
  computeCacheHitPct,
  computeRunwayEstimate,
  emptyRawCategories,
  estimateTokensFromText,
  estimateTokensFromValue,
  estimateTranscriptTextTokens,
  extractFileOpHint,
  extractShellCommandHint,
  normalizeCategories,
  normalizeToolArgs,
  parseIsoMs,
  readBoundedByteExcerpt,
  safeStat,
  setBoundedCache,
  shortFileName,
  summarizeToolTarget,
  truncateLabel,
  type AgentMatchHint,
} from "./adapters/common.js";
import { inspectorReadBudget } from "./read-budget.js";

const INSPECTOR_CACHE_MAX = 8;
const INSPECTOR_CACHE_TTL_MS = 5 * 60_000;

interface CachedInspectorEntry {
  cacheKey: string;
  cachedAtMs: number;
  data: ContextInspectorData;
  allowedPaths: Set<string>;
}

const inspectorCache = new Map<string, CachedInspectorEntry>();

export function evictInspectorCache(agentId: string): void {
  inspectorCache.delete(agentId);
}

export function clearInspectorCache(): void {
  inspectorCache.clear();
}

interface LineSpan {
  text: string;
  byteOffset: number;
  byteLength: number;
}

/**
 * Streams a UTF-8 JSONL file in 64 KB chunks while tracking exact byte offsets per line
 * and yielding to the Node event loop every 256 lines (matching `adapters/common.ts`)
 * so large transcripts never spike RAM or freeze concurrent host work.
 */
async function forEachJsonlLineWithOffsets(
  filePath: string,
  onLine: (span: LineSpan, index: number) => void,
): Promise<void> {
  const stream = createReadStream(filePath, { highWaterMark: 64 * 1024 });
  let pendingParts: Buffer[] = [];
  let pendingLen = 0;
  let lineStartOffset = 0;
  let lineIdx = 0;

  try {
    for await (const rawChunk of stream) {
      const chunk = Buffer.isBuffer(rawChunk) ? rawChunk : Buffer.from(rawChunk);
      let pos = 0;
      let nl = chunk.indexOf(0x0a, pos);
      while (nl !== -1) {
        const segLen = nl - pos;
        const totalLineLen = pendingLen + segLen;
        if (totalLineLen > 0) {
          const lineBuf =
            pendingParts.length > 0
              ? Buffer.concat([...pendingParts, chunk.subarray(pos, nl)], totalLineLen)
              : chunk.subarray(pos, nl);
          const text = lineBuf.toString("utf8").trim();
          if (text) {
            onLine({ text, byteOffset: lineStartOffset, byteLength: totalLineLen }, lineIdx);
            lineIdx += 1;
            if ((lineIdx & 255) === 0) {
              await new Promise<void>((resolve) => setImmediate(resolve));
            }
          }
        }
        lineStartOffset += totalLineLen + 1;
        pendingParts = [];
        pendingLen = 0;
        pos = nl + 1;
        nl = chunk.indexOf(0x0a, pos);
      }
      if (pos < chunk.length) {
        const rem = chunk.subarray(pos);
        pendingParts.push(pos === 0 ? chunk : Buffer.from(rem));
        pendingLen += rem.length;
      }
    }

    if (pendingLen > 0) {
      const lineBuf =
        pendingParts.length === 1 ? pendingParts[0]! : Buffer.concat(pendingParts, pendingLen);
      const text = lineBuf.toString("utf8").trim();
      if (text) {
        onLine({ text, byteOffset: lineStartOffset, byteLength: pendingLen }, lineIdx);
      }
    }
  } finally {
    stream.destroy();
  }
}

function safeParseArgs(raw: unknown): Record<string, unknown> | null {
  return normalizeToolArgs(raw);
}

function recordFileActivity(
  fileMap: Map<string, ContextFileActivity>,
  toolName: string,
  args: Record<string, unknown> | null,
  tokens: number,
  readRangeMap?: Map<string, Set<string>>,
): void {
  const op = extractFileOpHint(toolName, args);
  if (!op) return;
  let sawSameRange = false;
  if (op.kind === "read" && readRangeMap) {
    let set = readRangeMap.get(op.path);
    if (!set) {
      set = new Set<string>();
      readRangeMap.set(op.path, set);
    }
    if (set.has(op.rangeKey)) {
      sawSameRange = true;
    } else {
      set.add(op.rangeKey);
    }
  }

  const existing = fileMap.get(op.path);
  if (!existing) {
    fileMap.set(op.path, {
      path: op.path,
      shortName: shortFileName(op.path),
      reads: op.kind === "read" ? 1 : 0,
      writes: op.kind === "write" ? 1 : 0,
      searches: op.kind === "search" ? 1 : 0,
      addedLines: op.addedLines,
      removedLines: op.removedLines,
      readLines: op.readLines,
      tokens: Math.max(0, tokens),
      duplicateRead: false,
    });
    return;
  }
  if (op.kind === "read") existing.reads += 1;
  else if (op.kind === "write") existing.writes += 1;
  else existing.searches += 1;
  existing.addedLines += op.addedLines;
  existing.removedLines += op.removedLines;
  existing.readLines += op.readLines;
  existing.tokens += Math.max(0, tokens);
  if (op.kind === "read") {
    existing.duplicateRead =
      existing.duplicateRead || sawSameRange || (readRangeMap ? existing.reads >= 4 : existing.reads >= 2);
  }
}

function recordToolStat(
  toolMap: Map<string, ContextToolStat>,
  toolName: string,
  tokens: number,
  durationMs = 0,
  failed = false,
): void {
  const key = toolName.replace(/^default_api:/, "") || "tool";
  const cur = toolMap.get(key);
  if (!cur) {
    toolMap.set(key, {
      name: key,
      calls: 1,
      errors: failed ? 1 : 0,
      tokens: Math.max(0, tokens),
      totalMs: Math.max(0, Math.round(durationMs)),
    });
    return;
  }
  cur.calls += 1;
  if (failed) cur.errors += 1;
  cur.tokens += Math.max(0, tokens);
  cur.totalMs += Math.max(0, Math.round(durationMs));
}

function detectToolOutputFailed(rawContent: unknown): boolean {
  if (typeof rawContent !== "string") return false;
  const head = rawContent.slice(0, 320);
  return (
    /Command exited with code [1-9]/.test(head) ||
    /error\s+TS\d+/i.test(head) ||
    /"is_error"\s*:\s*true/.test(head) ||
    /^Error:/m.test(head)
  );
}

interface ParsedInspectionBundle {
  actualTokens: number;
  categories: ReturnType<typeof normalizeCategories>;
  items: ContextInspectorItem[];
  files: ContextFileActivity[];
  tools: ContextToolStat[];
  commands: ContextCommandActivity[];
  events: ContextEvent[];
  compactions: ContextCompactionDetail[];
  trend: ContextTrendPoint[];
  lastStep: number;
  lastTurn: number;
  allowedPaths: Set<string>;
}

async function inspectAntigravityFile(
  filePath: string,
  cwd: string,
): Promise<ParsedInspectionBundle> {
  const configBaseline = await estimateLocalAntigravityConfigTokens(cwd);
  const allowedPaths = new Set<string>([filePath]);

  const rawCat = emptyRawCategories();
  const fixedOverheadBaseline =
    4_800 +
    8_900 +
    2_200 +
    Math.max(configBaseline.skillsTokens, 1_800) +
    configBaseline.rulesTokens +
    configBaseline.mcpTokens +
    configBaseline.pluginsTokens;

  let turns = 0;
  let requests = 0;
  let latestContextTokens = 0;
  let prevContext = 0;
  let prevSplit: ContextSplitSnapshot = { tool: 0, assistant: 0, user: 0, overhead: fixedOverheadBaseline };
  let prevCacheHit: number | null = null;
  let sawMcpTool = false;
  let sawSubagentTool = false;

  const trend: ContextTrendPoint[] = [];
  const compactions: ContextCompactionDetail[] = [];
  const events: ContextEvent[] = [];
  const fileMap = new Map<string, ContextFileActivity>();
  const readRangeMap = new Map<string, Set<string>>();
  const toolMap = new Map<string, ContextToolStat>();
  const commands: ContextCommandActivity[] = [];
  let activeItems: ContextInspectorItem[] = [];

  interface InspectorToolMeta {
    name: string;
    label: string;
    args: Record<string, unknown> | null;
    startedTs: number | null;
    command: { command: string; program: string } | null;
    step: number;
    callTokens: number;
    callByteOffset: number;
    callByteLength: number;
  }
  const pendingTools = new Map<string, InspectorToolMeta>();
  let pendingToolQueue: InspectorToolMeta[] = [];

  await forEachJsonlLineWithOffsets(filePath, (span, i) => {
    let obj: Record<string, unknown>;
    try {
      obj = JSON.parse(span.text) as Record<string, unknown>;
    } catch {
      return;
    }

    const type = typeof obj.type === "string" ? obj.type : "";
    const ts = parseIsoMs(obj.created_at);
    const tsIso = typeof obj.created_at === "string" ? obj.created_at : null;

    if (type === "USER_INPUT") {
      turns += 1;
      const contentStr = typeof obj.content === "string" ? obj.content : JSON.stringify(obj.content ?? "");
      const est = estimateTranscriptTextTokens(contentStr);
      rawCat.user += est.tokens;
      if (est.tokens > 0) {
        activeItems.push({
          id: `u-${i}`,
          category: "user",
          kind: "user",
          toolName: null,
          label: cleanUserPromptLabel(contentStr, `用户提问 #${turns}`, 64),
          detail: `第 ${turns} 轮`,
          step: Math.max(1, requests + 1),
          turn: turns,
          tokens: est.tokens,
          pct: 0,
          isNewInLastStep: false,
          isNewInLastTurn: false,
          byteOffset: span.byteOffset,
          byteLength: span.byteLength,
          charLength: est.charLength,
          filePath: null,
        });
      }
      return;
    }

    if (type === "SYSTEM_MESSAGE") {
      const contentStr = typeof obj.content === "string" ? obj.content : JSON.stringify(obj.content ?? "");
      const tok = estimateTranscriptTextTokens(contentStr).tokens;
      rawCat.system_prompt += tok;
      return;
    }

    if (type === "PLANNER_RESPONSE") {
      requests += 1;
      pendingToolQueue = [];
      const inTok = typeof obj.input_tokens === "number" ? obj.input_tokens : 0;
      const cacheRead = typeof obj.cache_read_tokens === "number" ? obj.cache_read_tokens : 0;
      const outTok = typeof obj.output_tokens === "number" ? obj.output_tokens : 0;

      const thinkStr = typeof obj.thinking === "string" ? obj.thinking : "";
      const contentStr = typeof obj.content === "string" ? obj.content : JSON.stringify(obj.content ?? "");
      const thinkEstObj = thinkStr ? estimateTranscriptTextTokens(thinkStr) : { tokens: 0, charLength: 0, truncatedBytes: 0 };
      const contentEstObj = contentStr ? estimateTranscriptTextTokens(contentStr) : { tokens: 0, charLength: 0, truncatedBytes: 0 };
      const thinkEst = thinkEstObj.tokens;
      const asstEst = contentEstObj.tokens + thinkEst;
      rawCat.assistant += asstEst;

      if (asstEst >= 80) {
        activeItems.push({
          id: `a-${i}`,
          category: "assistant",
          kind: "assistant",
          toolName: null,
          label: truncateLabel(contentStr || (thinkStr ? `思考：${thinkStr}` : `助手回复 #${requests}`), 64),
          detail: thinkEst > 0 ? `含思考 ${Math.round(thinkEst / 100) / 10}K` : `请求 #${requests}`,
          step: requests,
          turn: Math.max(1, turns),
          tokens: asstEst,
          pct: 0,
          isNewInLastStep: false,
          isNewInLastTurn: false,
          byteOffset: span.byteOffset,
          byteLength: span.byteLength,
          charLength: contentEstObj.charLength + thinkEstObj.charLength,
          filePath: null,
        });
      }

      const toolCalls = Array.isArray(obj.tool_calls) ? obj.tool_calls : [];
      for (const tc of toolCalls) {
        if (!tc || typeof tc !== "object") continue;
        const rec = tc as Record<string, unknown>;
        const rawName = String(rec.name ?? rec.tool_name ?? "").replace(/^default_api:/, "");
        const nameLower = rawName.toLowerCase();
        const tcTok = estimateTokensFromValue(rec);
        rawCat.tool_io += tcTok;
        if (nameLower.startsWith("mcp_") || nameLower.includes("__")) sawMcpTool = true;
        if (nameLower.includes("subagent") || nameLower === "send_message" || nameLower === "swarm") {
          sawSubagentTool = true;
        }
        const args = safeParseArgs(rec.args ?? rec.arguments ?? rec.input);
        const fileOp = extractFileOpHint(rawName, args);
        const cmdOp = extractShellCommandHint(rawName, args);
        const lbl = summarizeToolTarget(rawName, args, 56);
        if (fileOp) recordFileActivity(fileMap, rawName, args, tcTok, readRangeMap);
        const meta: InspectorToolMeta = {
          name: rawName || "tool",
          label: lbl,
          args,
          startedTs: ts,
          command: cmdOp,
          step: requests,
          callTokens: tcTok,
          callByteOffset: span.byteOffset,
          callByteLength: span.byteLength,
        };
        pendingToolQueue.push(meta);
        const callId = typeof rec.id === "string" ? rec.id : typeof rec.call_id === "string" ? rec.call_id : null;
        if (callId) pendingTools.set(callId, meta);
      }

      const reqContext = cacheRead + inTok + outTok;
      if (reqContext > 0) {
        const hitPct = computeCacheHitPct(cacheRead, inTok);
        const isCompaction = isCompactionDrop(prevContext, reqContext);
        const beforeSnap = { ...prevSplit };
        const beforeTot = prevContext;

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
          activeItems = activeItems.slice(-2);
        }

        const split = buildAnchoredSplit(
          rawCat.tool_io,
          rawCat.assistant,
          rawCat.user,
          fixedOverheadBaseline,
          reqContext,
        );

        if (isCompaction) {
          const savedTokens = Math.max(0, beforeTot - reqContext);
          const dropPct = Math.round((savedTokens / Math.max(1, beforeTot)) * 100);
          const cIdx = compactions.length;
          compactions.push({
            step: requests,
            turn: Math.max(1, turns),
            timestamp: tsIso,
            beforeTokens: beforeTot,
            afterTokens: reqContext,
            savedTokens,
            dropPct,
            before: beforeSnap,
            after: split,
          });
          events.push({
            id: `cmp-${requests}`,
            kind: "compaction",
            step: requests,
            turn: Math.max(1, turns),
            timestamp: tsIso,
            label: `上下文压缩 (-${dropPct}%)`,
            detail: `${Math.round(beforeTot / 1000)}K → ${Math.round(reqContext / 1000)}K · 释放 ${Math.round(savedTokens / 1000)}K`,
            tokensDelta: -savedTokens,
            compactionIndex: cIdx,
          });
        } else if (prevCacheHit !== null && hitPct !== null && prevCacheHit - hitPct >= 30 && reqContext >= 25_000) {
          events.push({
            id: `cdrop-${requests}`,
            kind: "cache_drop",
            step: requests,
            turn: Math.max(1, turns),
            timestamp: tsIso,
            label: `缓存命中回落 (${Math.round(prevCacheHit)}% → ${Math.round(hitPct)}%)`,
            detail: "提示前缀可能发生变更或缓存过期，触发部分重算",
            tokensDelta: null,
            compactionIndex: null,
          });
        }

        latestContextTokens = reqContext;
        const delta = prevContext > 0 ? reqContext - prevContext : reqContext;
        prevContext = reqContext;
        prevSplit = split;
        prevCacheHit = hitPct;

        trend.push({
          step: requests,
          totalTokens: reqContext,
          deltaTokens: delta,
          cacheHitPct: hitPct,
          timestamp: tsIso,
          toolTokens: split.tool,
          assistantTokens: split.assistant,
          userTokens: split.user,
          overheadTokens: split.overhead,
          turnIndex: Math.max(1, turns),
          isCompaction,
        });
      }
      return;
    }

    const src = typeof obj.source === "string" ? obj.source : "";
    if (src === "TOOL" || type === "GENERIC") {
      const contentStr = typeof obj.content === "string" ? obj.content : JSON.stringify(obj.content ?? obj);
      const est = estimateTranscriptTextTokens(contentStr);
      const tok = est.tokens;
      rawCat.tool_io += tok;
      const callId = typeof obj.call_id === "string" ? obj.call_id : typeof obj.tool_call_id === "string" ? obj.tool_call_id : null;
      const matched = (callId ? pendingTools.get(callId) : null) ?? pendingToolQueue.shift() ?? null;
      if (callId && matched) {
        pendingTools.delete(callId);
      }
      const hasToolSignal = Boolean(matched) || src === "TOOL" || typeof obj.tool_name === "string";
      if (!hasToolSignal) return;

      const toolName = (
        (typeof obj.tool_name === "string" && obj.tool_name) ||
        (typeof obj.name === "string" && obj.name) ||
        matched?.name ||
        "tool"
      ).replace(/^default_api:/, "");
      const failed = obj.status === "ERROR" || detectToolOutputFailed(contentStr);
      const completedTs = parseIsoMs(obj.completed_at);
      const durMs =
        ts !== null && completedTs !== null && completedTs >= ts
          ? Math.max(0, Math.min(120_000, completedTs - ts))
          : 0;
      const totalToolTok = tok + (matched?.callTokens ?? 0);

      recordToolStat(toolMap, toolName, totalToolTok, durMs, failed);
      if (matched?.args) {
        const fop = extractFileOpHint(toolName, matched.args);
        if (fop) {
          const existing = fileMap.get(fop.path);
          if (existing) existing.tokens += tok;
          else recordFileActivity(fileMap, toolName, matched.args, tok, readRangeMap);
        }
      }
      if (matched?.command) {
        commands.push({
          id: `cmd-${i}`,
          command: matched.command.command,
          program: matched.command.program,
          step: Math.max(1, matched.step || requests),
          durationMs: durMs > 0 ? durMs : null,
          tokens: totalToolTok,
          failed,
          byteOffset: span.byteOffset,
          byteLength: span.byteLength,
        });
      }

      if (totalToolTok >= 150) {
        const previewFromCall =
          matched && matched.callTokens > tok * 2 ? true : false;
        activeItems.push({
          id: `t-${i}`,
          category: "tool_io",
          kind: "tool",
          toolName,
          label: matched?.label || toolName,
          detail: failed ? "返回错误" : `#${Math.max(1, matched?.step || requests)}`,
          step: Math.max(1, matched?.step || requests),
          turn: Math.max(1, turns),
          tokens: totalToolTok,
          pct: 0,
          isNewInLastStep: false,
          isNewInLastTurn: false,
          byteOffset: previewFromCall ? matched!.callByteOffset : span.byteOffset,
          byteLength: previewFromCall ? matched!.callByteLength : span.byteLength,
          charLength: est.charLength,
          filePath: null,
        });
      }
      if (totalToolTok >= 15_000) {
        events.push({
          id: `inj-${i}`,
          kind: "large_inject",
          step: Math.max(1, matched?.step || requests),
          turn: Math.max(1, turns),
          timestamp: tsIso,
          label: `大块工具输出 (+${Math.round(totalToolTok / 1000)}K)`,
          detail: `${toolName}${matched?.label ? ` · ${matched.label}` : ""}`,
          tokensDelta: totalToolTok,
          compactionIndex: null,
        });
      }
    }
  });

  rawCat.system_prompt = Math.max(rawCat.system_prompt, 4_800);
  rawCat.builtin_tools = 8_900;
  rawCat.subagents = sawSubagentTool ? 3_200 : 2_200;
  rawCat.skills = Math.max(configBaseline.skillsTokens, 1_800);
  rawCat.rules = configBaseline.rulesTokens;
  rawCat.mcp = sawMcpTool ? configBaseline.mcpTokens + 800 : configBaseline.mcpTokens;
  rawCat.plugins = configBaseline.pluginsTokens;

  // Enhancement #1: Add real discovered SKILL.md / AGENTS.md / CLAUDE.md / GEMINI.md + MCP + System items
  for (const cfg of configBaseline.items) {
    allowedPaths.add(cfg.filePath);
    activeItems.push({
      id: `cfg-${cfg.kind}-${cfg.label}`,
      category: cfg.kind === "skill" ? "skills" : "rules",
      kind: cfg.kind,
      toolName: cfg.kind === "skill" ? "SKILL.md" : "RULE",
      label: cfg.label,
      detail: cfg.detail,
      step: 0,
      turn: 0,
      tokens: cfg.tokens,
      pct: 0,
      isNewInLastStep: false,
      isNewInLastTurn: false,
      byteOffset: 0,
      byteLength: Math.max(1, cfg.byteLength),
      charLength: cfg.charLength,
      filePath: cfg.filePath,
    });
  }
  activeItems.push(
    {
      id: "cfg-mcp-paseo",
      category: "mcp",
      kind: "mcp",
      toolName: "MCP",
      label: "paseo MCP 工具定义",
      detail: sawMcpTool ? "本会话已调用 · 38+ tools" : "宿主默认挂载",
      step: 0,
      turn: 0,
      tokens: rawCat.mcp,
      pct: 0,
      isNewInLastStep: false,
      isNewInLastTurn: false,
      byteOffset: null,
      byteLength: null,
      charLength: rawCat.mcp * 4,
      filePath: null,
    },
    {
      id: "cfg-builtin-tools",
      category: "builtin_tools",
      kind: "system",
      toolName: "BUILTIN",
      label: "Antigravity 内置工具定义",
      detail: "读写 / 终端 / 子代理 / 搜索",
      step: 0,
      turn: 0,
      tokens: rawCat.builtin_tools,
      pct: 0,
      isNewInLastStep: false,
      isNewInLastTurn: false,
      byteOffset: null,
      byteLength: null,
      charLength: rawCat.builtin_tools * 4,
      filePath: null,
    },
    {
      id: "cfg-sys-prompt",
      category: "system_prompt",
      kind: "system",
      toolName: "SYSTEM",
      label: "宿主系统提示词",
      detail: "核心人设、安全与工具指令基线",
      step: 0,
      turn: 0,
      tokens: rawCat.system_prompt,
      pct: 0,
      isNewInLastStep: false,
      isNewInLastTurn: false,
      byteOffset: null,
      byteLength: null,
      charLength: rawCat.system_prompt * 4,
      filePath: null,
    },
  );
  if (configBaseline.items.length > 0) {
    events.unshift({
      id: "cfg-loaded",
      kind: "config_load",
      step: 1,
      turn: 1,
      timestamp: trend[0]?.timestamp ?? null,
      label: `加载 ${configBaseline.items.length} 份本地技能/规则配置`,
      detail: configBaseline.items
        .slice(0, 3)
        .map((c) => c.label)
        .join(" · "),
      tokensDelta: configBaseline.skillsTokens + configBaseline.rulesTokens,
      compactionIndex: null,
    });
  }

  const categories = normalizeCategories(
    rawCat,
    { tool_io: true, assistant: true, user: true, skills: true, rules: true },
    latestContextTokens,
  );

  const lastStep = Math.max(1, requests);
  const lastTurn = Math.max(1, turns);
  const items = activeItems.map((it) => ({
    ...it,
    pct: latestContextTokens > 0 ? Math.round((it.tokens / latestContextTokens) * 1000) / 10 : 0,
    isNewInLastStep: it.step > 0 && it.step === lastStep,
    isNewInLastTurn: it.turn > 0 && it.turn === lastTurn,
  }));

  return {
    actualTokens: latestContextTokens,
    categories,
    items,
    files: [...fileMap.values()].sort((a, b) => b.tokens - a.tokens).slice(0, 25),
    tools: [...toolMap.values()].sort((a, b) => b.tokens - a.tokens).slice(0, 15),
    commands: commands.sort((a, b) => b.tokens - a.tokens).slice(0, 20),
    events: events.slice(-30).reverse(),
    compactions,
    trend: trend.slice(-40),
    lastStep,
    lastTurn,
    allowedPaths,
  };
}

async function inspectClaudeFile(filePath: string): Promise<ParsedInspectionBundle> {
  const allowedPaths = new Set<string>([filePath]);
  const rawCat = emptyRawCategories();

  const fileMap = new Map<string, ContextFileActivity>();
  const toolMap = new Map<string, ContextToolStat>();
  const commands: ContextCommandActivity[] = [];
  const events: ContextEvent[] = [];
  const compactions: ContextCompactionDetail[] = [];
  const trend: ContextTrendPoint[] = [];
  const toolUseById = new Map<
    string,
    {
      name: string;
      label: string;
      args: Record<string, unknown> | null;
      ts: number | null;
      command: { command: string; program: string } | null;
    }
  >();

  let turns = 0;
  let latestContextTokens = 0;
  let prevContext = 0;
  let prevSplit: ContextSplitSnapshot = { tool: 0, assistant: 0, user: 0, overhead: 13_700 };
  let prevCacheHit: number | null = null;
  let activeItems: ContextInspectorItem[] = [];

  interface ClaudeInspectorMsg {
    step: number;
    turn: number;
    tsIso: string | null;
    inputTokens: number;
    cacheReadTokens: number;
    cacheWriteTokens: number;
    outputTokens: number;
    deltaTool: number;
    deltaAssistant: number;
    deltaUser: number;
    overheadRaw: number;
    hasCompactBoundaryBefore: boolean;
  }
  const msgOrder: string[] = [];
  const msgRecords = new Map<string, ClaudeInspectorMsg>();
  let pendingTool = 0;
  let pendingAssistant = 0;
  let pendingUser = 0;
  let pendingCompactBoundary = false;

  await forEachJsonlLineWithOffsets(filePath, (span, i) => {
    let obj: Record<string, unknown>;
    try {
      obj = JSON.parse(span.text) as Record<string, unknown>;
    } catch {
      return;
    }
    const type = typeof obj.type === "string" ? obj.type : "";
    const ts = parseIsoMs(obj.timestamp);
    const tsIso = typeof obj.timestamp === "string" ? obj.timestamp : null;

    if (
      type === "system" &&
      (obj.subtype === "compact_boundary" || obj.subtype === "microcompact_boundary")
    ) {
      pendingCompactBoundary = true;
      return;
    }

    if (type === "attachment" && obj.attachment && typeof obj.attachment === "object") {
      const att = obj.attachment as Record<string, unknown>;
      const attType = String(att.type ?? "");
      if (attType === "instructions") {
        const files = Array.isArray(att.files) ? att.files : [];
        if (files.length > 0) {
          for (let fi = 0; fi < files.length; fi += 1) {
            const f = files[fi] as Record<string, unknown>;
            const fPath = typeof f?.path === "string" ? f.path : `CLAUDE.md #${fi + 1}`;
            const fContent = typeof f?.content === "string" ? f.content : JSON.stringify(f ?? "");
            const tok = estimateTokensFromText(fContent);
            rawCat.rules += tok;
            activeItems.push({
              id: `cl-rule-${i}-${fi}`,
              category: "rules",
              kind: "rule",
              toolName: "RULE",
              label: shortFileName(fPath),
              detail: fPath,
              step: 0,
              turn: 0,
              tokens: tok,
              pct: 0,
              isNewInLastStep: false,
              isNewInLastTurn: false,
              byteOffset: span.byteOffset,
              byteLength: span.byteLength,
              charLength: fContent.length,
              filePath: null,
            });
          }
        } else {
          const tok = estimateTokensFromValue(obj.rendered ?? att);
          rawCat.rules += tok;
          activeItems.push({
            id: `cl-rule-${i}`,
            category: "rules",
            kind: "rule",
            toolName: "RULE",
            label: "CLAUDE.md / 指令规则",
            detail: "会话规则注入",
            step: 0,
            turn: 0,
            tokens: tok,
            pct: 0,
            isNewInLastStep: false,
            isNewInLastTurn: false,
            byteOffset: span.byteOffset,
            byteLength: span.byteLength,
            charLength: span.text.length,
            filePath: null,
          });
        }
      } else if (attType === "skill_listing") {
        const tok = estimateTokensFromValue(att.content ?? obj.rendered);
        rawCat.skills += tok;
        activeItems.push({
          id: `cl-skill-${i}`,
          category: "skills",
          kind: "skill",
          toolName: "SKILL.md",
          label: "Skills 技能清单",
          detail: "Claude 技能索引",
          step: 0,
          turn: 0,
          tokens: tok,
          pct: 0,
          isNewInLastStep: false,
          isNewInLastTurn: false,
          byteOffset: span.byteOffset,
          byteLength: span.byteLength,
          charLength: span.text.length,
          filePath: null,
        });
      } else if (attType === "mcp_instructions_delta") {
        const tok = estimateTokensFromValue(att.addedBlocks ?? obj.rendered);
        rawCat.mcp += tok;
        activeItems.push({
          id: `cl-mcp-${i}`,
          category: "mcp",
          kind: "mcp",
          toolName: "MCP",
          label: "MCP 服务指令增量",
          detail: "Claude MCP",
          step: Math.max(1, msgOrder.length),
          turn: Math.max(1, turns),
          tokens: tok,
          pct: 0,
          isNewInLastStep: false,
          isNewInLastTurn: false,
          byteOffset: span.byteOffset,
          byteLength: span.byteLength,
          charLength: span.text.length,
          filePath: null,
        });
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
          const mcpTok = Math.round((totalTok * mcpCount) / totalN);
          const biTok = totalTok - mcpTok;
          rawCat.mcp += mcpTok;
          rawCat.builtin_tools += biTok;
          if (mcpTok > 0) {
            activeItems.push({
              id: `cl-mcptools-${i}`,
              category: "mcp",
              kind: "mcp",
              toolName: "MCP",
              label: `MCP 延迟工具 (${mcpCount} 个)`,
              detail: names.filter((n) => String(n).startsWith("mcp__")).slice(0, 3).join(", "),
              step: Math.max(1, msgOrder.length),
              turn: Math.max(1, turns),
              tokens: mcpTok,
              pct: 0,
              isNewInLastStep: false,
              isNewInLastTurn: false,
              byteOffset: span.byteOffset,
              byteLength: span.byteLength,
              charLength: span.text.length,
              filePath: null,
            });
          }
        }
      } else if (attType === "prompt_snapshot" || attType === "environment" || attType === "session_context") {
        rawCat.system_prompt += estimateTokensFromValue(att.systemPrompt ?? obj.rendered ?? att);
      } else if (attType === "agent_listing_delta") {
        rawCat.subagents += estimateTokensFromValue(att.addedLines ?? obj.rendered);
      }
      return;
    }

    if (type === "user") {
      if (obj.isCompactSummary === true) {
        pendingCompactBoundary = true;
      }
      const msg = obj.message as Record<string, unknown> | undefined;
      const content = msg?.content;
      const isTaskNotification =
        typeof content === "string" && content.trimStart().startsWith("<task-notification>");
      const isHuman =
        !isTaskNotification &&
        (typeof content === "string" ||
          (obj.origin as Record<string, unknown> | undefined)?.kind === "human");
      const nextStep = Math.max(1, msgOrder.length + 1);
      if (isTaskNotification) {
        const tok = estimateTokensFromText(content);
        pendingTool += tok;
      } else if (isHuman) {
        turns += 1;
        const str = typeof content === "string" ? content : JSON.stringify(content ?? "");
        const tok = estimateTokensFromText(str);
        pendingUser += tok;
        if (tok > 0) {
          activeItems.push({
            id: `cu-${i}`,
            category: "user",
            kind: "user",
            toolName: null,
            label: truncateLabel(str || `用户提问 #${turns}`, 64),
            detail: `第 ${turns} 轮`,
            step: nextStep,
            turn: turns,
            tokens: tok,
            pct: 0,
            isNewInLastStep: false,
            isNewInLastTurn: false,
            byteOffset: span.byteOffset,
            byteLength: span.byteLength,
            charLength: str.length,
            filePath: null,
          });
        }
      } else if (Array.isArray(content)) {
        for (let bi = 0; bi < content.length; bi += 1) {
          const block = content[bi] as Record<string, unknown> | undefined;
          if (!block || typeof block !== "object") continue;
          const str = typeof block.content === "string" ? block.content : JSON.stringify(block.content ?? block);
          const tok = estimateTokensFromText(str);
          if (block.type === "tool_result") {
            pendingTool += tok;
            const tuId = typeof block.tool_use_id === "string" ? block.tool_use_id : "";
            const meta = tuId ? toolUseById.get(tuId) : undefined;
            const failed = block.is_error === true || detectToolOutputFailed(str);
            const durMs =
              ts !== null && meta?.ts !== null && meta?.ts !== undefined
                ? Math.max(0, Math.min(120_000, ts - meta.ts))
                : 0;
            const toolName = meta?.name ?? "tool";
            recordToolStat(toolMap, toolName, tok, durMs, failed);
            if (meta?.args) {
              const fop = extractFileOpHint(toolName, meta.args);
              if (fop) {
                const ex = fileMap.get(fop.path);
                if (ex) ex.tokens += tok;
                else recordFileActivity(fileMap, toolName, meta.args, tok);
              }
            }
            if (meta?.command) {
              commands.push({
                id: `ccmd-${i}-${bi}`,
                command: meta.command.command,
                program: meta.command.program,
                step: nextStep,
                durationMs: durMs > 0 ? durMs : null,
                tokens: tok,
                failed,
                byteOffset: span.byteOffset,
                byteLength: span.byteLength,
              });
            }
            if (tok >= 150) {
              activeItems.push({
                id: `ctr-${i}-${bi}`,
                category: "tool_io",
                kind: "tool",
                toolName,
                label: meta?.label || toolName,
                detail: failed ? "返回错误" : `#${nextStep}`,
                step: nextStep,
                turn: Math.max(1, turns),
                tokens: tok,
                pct: 0,
                isNewInLastStep: false,
                isNewInLastTurn: false,
                byteOffset: span.byteOffset,
                byteLength: span.byteLength,
                charLength: str.length,
                filePath: null,
              });
            }
            if (tok >= 15_000) {
              events.push({
                id: `cinj-${i}-${bi}`,
                kind: "large_inject",
                step: nextStep,
                turn: Math.max(1, turns),
                timestamp: tsIso,
                label: `大块工具输出 (+${Math.round(tok / 1000)}K)`,
                detail: `${toolName} · ${meta?.label || ""}`,
                tokensDelta: tok,
                compactionIndex: null,
              });
            }
          } else {
            pendingUser += tok;
          }
        }
      }
      return;
    }

    if (type === "assistant" && obj.message && typeof obj.message === "object") {
      const msg = obj.message as Record<string, unknown>;
      const msgKey = String(msg.id ?? obj.requestId ?? obj.uuid ?? i);
      const existingRec = msgRecords.get(msgKey);
      const stepForMsg = existingRec ? existingRec.step : msgOrder.length + 1;

      let chunkTool = 0;
      let chunkAssistant = 0;
      if (Array.isArray(msg.content)) {
        for (let bi = 0; bi < msg.content.length; bi += 1) {
          const b = msg.content[bi] as Record<string, unknown> | undefined;
          if (!b || typeof b !== "object") continue;
          if (b.type === "tool_use") {
            const bId = typeof b.id === "string" ? b.id : "";
            if (bId && toolUseById.has(bId)) continue;
            const tok = estimateTokensFromValue(b);
            chunkTool += tok;
            const tName = typeof b.name === "string" ? b.name : "tool";
            const args = safeParseArgs(b.input);
            const fileOp = extractFileOpHint(tName, args);
            const cmdOp = extractShellCommandHint(tName, args);
            const lbl = summarizeToolTarget(tName, args, 56);
            if (fileOp) recordFileActivity(fileMap, tName, args, tok);
            if (bId) {
              toolUseById.set(bId, { name: tName, label: lbl, args, ts, command: cmdOp });
            }
          } else if (b.type === "text" || b.type === "thinking") {
            const str = String(b.text ?? b.thinking ?? "");
            const tok = estimateTokensFromText(str);
            chunkAssistant += tok;
            if (tok >= 120) {
              activeItems.push({
                id: `ca-${i}-${bi}`,
                category: "assistant",
                kind: "assistant",
                toolName: b.type === "thinking" ? "thinking" : null,
                label: truncateLabel(str, 64),
                detail: b.type === "thinking" ? "思考过程" : `请求 #${stepForMsg}`,
                step: stepForMsg,
                turn: Math.max(1, turns),
                tokens: tok,
                pct: 0,
                isNewInLastStep: false,
                isNewInLastTurn: false,
                byteOffset: span.byteOffset,
                byteLength: span.byteLength,
                charLength: str.length,
                filePath: null,
              });
            }
          }
        }
      }

      const usage = msg.usage as Record<string, unknown> | undefined;
      if (usage) {
        const inputTok = typeof usage.input_tokens === "number" ? usage.input_tokens : 0;
        const cacheRead = typeof usage.cache_read_input_tokens === "number" ? usage.cache_read_input_tokens : 0;
        const cacheWrite = typeof usage.cache_creation_input_tokens === "number" ? usage.cache_creation_input_tokens : 0;
        const outTok = typeof usage.output_tokens === "number" ? usage.output_tokens : 0;
        const overheadSnap =
          Math.max(rawCat.system_prompt, 4_200) +
          Math.max(rawCat.builtin_tools, 9_500) +
          rawCat.rules +
          rawCat.skills +
          rawCat.mcp +
          rawCat.subagents;
        const hasPromptUsage = inputTok + cacheRead + cacheWrite > 0;

        if (!existingRec) {
          msgOrder.push(msgKey);
          msgRecords.set(msgKey, {
            step: stepForMsg,
            turn: Math.max(1, turns),
            tsIso,
            inputTokens: inputTok,
            cacheReadTokens: cacheRead,
            cacheWriteTokens: cacheWrite,
            outputTokens: outTok,
            deltaTool: pendingTool + chunkTool,
            deltaAssistant: pendingAssistant + chunkAssistant,
            deltaUser: pendingUser,
            overheadRaw: overheadSnap,
            hasCompactBoundaryBefore: pendingCompactBoundary,
          });
        } else {
          // Update streaming chunk in place so final/highest output_tokens & prompt usage always win.
          existingRec.tsIso = tsIso ?? existingRec.tsIso;
          if (hasPromptUsage) {
            existingRec.inputTokens = inputTok;
            existingRec.cacheReadTokens = cacheRead;
            existingRec.cacheWriteTokens = cacheWrite;
          }
          existingRec.outputTokens = Math.max(outTok, existingRec.outputTokens);
          existingRec.deltaTool += pendingTool + chunkTool;
          existingRec.deltaAssistant += pendingAssistant + chunkAssistant;
          existingRec.deltaUser += pendingUser;
          existingRec.overheadRaw = overheadSnap;
          existingRec.hasCompactBoundaryBefore = existingRec.hasCompactBoundaryBefore || pendingCompactBoundary;
        }
        pendingTool = 0;
        pendingAssistant = 0;
        pendingUser = 0;
        pendingCompactBoundary = false;
      } else if (existingRec) {
        existingRec.deltaTool += chunkTool;
        existingRec.deltaAssistant += chunkAssistant;
      } else {
        pendingTool += chunkTool;
        pendingAssistant += chunkAssistant;
      }
    }
  });

  let requests = 0;
  let lastCompactStep = 0;
  const liveConv = { tool: 0, assistant: 0, user: 0 };

  for (const msgKey of msgOrder) {
    const rec = msgRecords.get(msgKey);
    if (!rec) continue;
    requests += 1;
    const reqCtx = rec.cacheReadTokens + rec.cacheWriteTokens + rec.inputTokens + rec.outputTokens;
    const incoming = {
      tool: rec.deltaTool,
      assistant: rec.deltaAssistant,
      user: rec.deltaUser,
    };

    if (reqCtx > 0) {
      const hitPct = computeCacheHitPct(rec.cacheReadTokens, rec.inputTokens, rec.cacheWriteTokens);
      const isDropCompaction = isCompactionDrop(prevContext, reqCtx);
      const isBoundaryCompaction =
        rec.hasCompactBoundaryBefore && prevContext > 0 && reqCtx < prevContext * 0.88;
      const isCompaction = isDropCompaction || isBoundaryCompaction;
      const beforeSnap = { ...prevSplit };
      const beforeTot = prevContext;

      if (isCompaction) {
        lastCompactStep = rec.step;
        applyCompactionDecay(liveConv, reqCtx, rec.overheadRaw, incoming, rec.hasCompactBoundaryBefore);
      } else {
        liveConv.tool += incoming.tool;
        liveConv.assistant += incoming.assistant;
        liveConv.user += incoming.user;
      }

      const split = buildAnchoredSplit(liveConv.tool, liveConv.assistant, liveConv.user, rec.overheadRaw, reqCtx);
      if (isCompaction) {
        const saved = Math.max(0, beforeTot - reqCtx);
        const dropPct = Math.round((saved / Math.max(1, beforeTot)) * 100);
        const cIdx = compactions.length;
        compactions.push({
          step: requests,
          turn: rec.turn,
          timestamp: rec.tsIso,
          beforeTokens: beforeTot,
          afterTokens: reqCtx,
          savedTokens: saved,
          dropPct,
          before: beforeSnap,
          after: split,
        });
        events.push({
          id: `ccmp-${requests}`,
          kind: "compaction",
          step: requests,
          turn: rec.turn,
          timestamp: rec.tsIso,
          label: `上下文压缩 (-${dropPct}%)`,
          detail: `${Math.round(beforeTot / 1000)}K → ${Math.round(reqCtx / 1000)}K · 释放 ${Math.round(saved / 1000)}K`,
          tokensDelta: -saved,
          compactionIndex: cIdx,
        });
      } else if (prevCacheHit !== null && hitPct !== null && prevCacheHit - hitPct >= 30 && reqCtx >= 25_000) {
        events.push({
          id: `ccdrop-${requests}`,
          kind: "cache_drop",
          step: requests,
          turn: rec.turn,
          timestamp: rec.tsIso,
          label: `缓存命中回落 (${Math.round(prevCacheHit)}% → ${Math.round(hitPct)}%)`,
          detail: "提示前缀变化或 TTL 到期触发重算",
          tokensDelta: null,
          compactionIndex: null,
        });
      }

      latestContextTokens = reqCtx;
      const delta = prevContext > 0 ? reqCtx - prevContext : reqCtx;
      prevContext = reqCtx;
      prevSplit = split;
      prevCacheHit = hitPct;
      trend.push({
        step: requests,
        totalTokens: reqCtx,
        deltaTokens: delta,
        cacheHitPct: hitPct,
        timestamp: rec.tsIso,
        toolTokens: split.tool,
        assistantTokens: split.assistant,
        userTokens: split.user,
        overheadTokens: split.overhead,
        turnIndex: rec.turn,
        isCompaction,
      });
    } else {
      liveConv.tool += incoming.tool;
      liveConv.assistant += incoming.assistant;
      liveConv.user += incoming.user;
    }
  }

  if (lastCompactStep > 0) {
    const fixedItems = activeItems.filter((it) => it.step === 0);
    const postItems = activeItems.filter((it) => it.step >= lastCompactStep);
    activeItems = fixedItems.concat(postItems.length > 0 ? postItems : activeItems.filter((it) => it.step > 0).slice(-2));
  }

  rawCat.tool_io = liveConv.tool + pendingTool;
  rawCat.assistant = liveConv.assistant + pendingAssistant;
  rawCat.user = liveConv.user + pendingUser;

  if (rawCat.system_prompt < 1_000) rawCat.system_prompt = 4_200;
  if (rawCat.builtin_tools < 1_000) rawCat.builtin_tools = 9_500;

  const categories = normalizeCategories(
    rawCat,
    { tool_io: true, assistant: true, user: true, rules: rawCat.rules > 0, skills: rawCat.skills > 0, mcp: rawCat.mcp > 0 },
    latestContextTokens,
  );
  const lastStep = Math.max(1, requests);
  const lastTurn = Math.max(1, turns);
  const items = activeItems.map((it) => ({
    ...it,
    pct: latestContextTokens > 0 ? Math.round((it.tokens / latestContextTokens) * 1000) / 10 : 0,
    isNewInLastStep: it.step > 0 && it.step === lastStep,
    isNewInLastTurn: it.turn > 0 && it.turn === lastTurn,
  }));

  return {
    actualTokens: latestContextTokens,
    categories,
    items,
    files: [...fileMap.values()].sort((a, b) => b.tokens - a.tokens).slice(0, 25),
    tools: [...toolMap.values()].sort((a, b) => b.tokens - a.tokens).slice(0, 15),
    commands: commands.sort((a, b) => b.tokens - a.tokens).slice(0, 20),
    events: events.slice(-30).reverse(),
    compactions,
    trend: trend.slice(-40),
    lastStep,
    lastTurn,
    allowedPaths,
  };
}

async function inspectCodexFile(filePath: string): Promise<ParsedInspectionBundle> {
  const allowedPaths = new Set<string>([filePath]);
  const rawCat = emptyRawCategories();

  const fileMap = new Map<string, ContextFileActivity>();
  const toolMap = new Map<string, ContextToolStat>();
  const commands: ContextCommandActivity[] = [];
  const events: ContextEvent[] = [];
  const compactions: ContextCompactionDetail[] = [];
  const trend: ContextTrendPoint[] = [];
  const callMetaById = new Map<
    string,
    {
      name: string;
      label: string;
      args: Record<string, unknown> | null;
      ts: number | null;
      command: { command: string; program: string } | null;
    }
  >();

  let turns = 0;
  let requests = 0;
  let sawTokenUsageRecord = false;
  let prevCumInput = 0;
  let prevCumOutput = 0;
  let latestContextTokens = 0;
  let prevContext = 0;
  let prevSplit: ContextSplitSnapshot = { tool: 0, assistant: 0, user: 0, overhead: 10_300 };
  let prevCacheHit: number | null = null;
  const seenResponseIds = new Set<string>();
  let activeItems: ContextInspectorItem[] = [];

  const recordCodexContextStep = (
    inTok: number,
    cached: number,
    cacheWrite: number,
    outTok: number,
    tsIso: string | null,
  ) => {
    requests += 1;
    const uncachedPure = Math.max(0, Math.max(0, inTok - cached) - cacheWrite);
    const reqCtx = inTok + outTok;
    if (reqCtx <= 0) return;

    const hitPct = computeCacheHitPct(cached, uncachedPure, cacheWrite);
    const isCompaction = isCompactionDrop(prevContext, reqCtx);
    const beforeSnap = { ...prevSplit };
    const beforeTot = prevContext;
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
      activeItems = activeItems.filter((it) => it.step === 0).concat(activeItems.filter((it) => it.step > 0).slice(-2));
    }
    const split = buildAnchoredSplit(rawCat.tool_io, rawCat.assistant, rawCat.user, overheadSnap, reqCtx);
    if (isCompaction) {
      const saved = Math.max(0, beforeTot - reqCtx);
      const dropPct = Math.round((saved / Math.max(1, beforeTot)) * 100);
      const cIdx = compactions.length;
      compactions.push({
        step: requests,
        turn: Math.max(1, turns),
        timestamp: tsIso,
        beforeTokens: beforeTot,
        afterTokens: reqCtx,
        savedTokens: saved,
        dropPct,
        before: beforeSnap,
        after: split,
      });
      events.push({
        id: `cxcmp-${requests}`,
        kind: "compaction",
        step: requests,
        turn: Math.max(1, turns),
        timestamp: tsIso,
        label: `上下文压缩 (-${dropPct}%)`,
        detail: `${Math.round(beforeTot / 1000)}K → ${Math.round(reqCtx / 1000)}K · 释放 ${Math.round(saved / 1000)}K`,
        tokensDelta: -saved,
        compactionIndex: cIdx,
      });
    } else if (prevCacheHit !== null && hitPct !== null && prevCacheHit - hitPct >= 30 && reqCtx >= 25_000) {
      events.push({
        id: `cxcdrop-${requests}`,
        kind: "cache_drop",
        step: requests,
        turn: Math.max(1, turns),
        timestamp: tsIso,
        label: `缓存命中回落 (${Math.round(prevCacheHit)}% → ${Math.round(hitPct)}%)`,
        detail: "提示前缀变化或缓存过期",
        tokensDelta: null,
        compactionIndex: null,
      });
    }
    latestContextTokens = reqCtx;
    const delta = prevContext > 0 ? reqCtx - prevContext : reqCtx;
    prevContext = reqCtx;
    prevSplit = split;
    prevCacheHit = hitPct;
    trend.push({
      step: requests,
      totalTokens: reqCtx,
      deltaTokens: delta,
      cacheHitPct: hitPct,
      timestamp: tsIso,
      toolTokens: split.tool,
      assistantTokens: split.assistant,
      userTokens: split.user,
      overheadTokens: split.overhead,
      turnIndex: Math.max(1, turns),
      isCompaction,
    });
  };

  await forEachJsonlLineWithOffsets(filePath, (span, i) => {
    let obj: Record<string, unknown>;
    try {
      obj = JSON.parse(span.text) as Record<string, unknown>;
    } catch {
      return;
    }
    const type = typeof obj.type === "string" ? obj.type : "";
    const payload = (obj.payload ?? {}) as Record<string, unknown>;
    const ts = parseIsoMs(obj.timestamp);
    const tsIso = typeof obj.timestamp === "string" ? obj.timestamp : null;

    if (type === "session_meta") {
      const baseInstr = payload.base_instructions as { text?: string } | undefined;
      if (baseInstr?.text) {
        const tok = estimateTokensFromText(baseInstr.text);
        rawCat.system_prompt += tok;
        activeItems.push({
          id: `cx-sys-${i}`,
          category: "system_prompt",
          kind: "system",
          toolName: "SYSTEM",
          label: "Codex 基础系统指令",
          detail: "session_meta.base_instructions",
          step: 0,
          turn: 0,
          tokens: tok,
          pct: 0,
          isNewInLastStep: false,
          isNewInLastTurn: false,
          byteOffset: span.byteOffset,
          byteLength: span.byteLength,
          charLength: baseInstr.text.length,
          filePath: null,
        });
      }
      return;
    }

    if (type === "event_msg") {
      if (payload.type === "task_started") {
        turns += 1;
      } else if (payload.type === "token_count" && !sawTokenUsageRecord) {
        const info = payload.info as Record<string, unknown> | undefined;
        const total = info?.total_token_usage as Record<string, number> | undefined;
        const last = info?.last_token_usage as Record<string, number> | undefined;
        if (total && last) {
          const cumIn = total.input_tokens ?? 0;
          const cumOut = total.output_tokens ?? 0;
          if (cumIn > prevCumInput || cumOut > prevCumOutput) {
            prevCumInput = Math.max(prevCumInput, cumIn);
            prevCumOutput = Math.max(prevCumOutput, cumOut);
            recordCodexContextStep(
              last.input_tokens ?? 0,
              last.cached_input_tokens ?? 0,
              last.cache_write_input_tokens ?? 0,
              last.output_tokens ?? 0,
              tsIso,
            );
          }
        }
      }
      return;
    }

    if (type === "token_usage_record") {
      const u = payload.usage as Record<string, number> | undefined;
      if (!u) return;
      const inTok = u.input_tokens ?? 0;
      const cached = u.cached_input_tokens ?? 0;
      const cacheWrite = u.cache_write_input_tokens ?? 0;
      const outTok = u.output_tokens ?? 0;
      const respId =
        typeof payload.response_id === "string" && payload.response_id.trim()
          ? payload.response_id.trim()
          : `${tsIso ?? i}|${inTok}|${cached}|${cacheWrite}|${outTok}`;
      if (seenResponseIds.has(respId)) return;
      seenResponseIds.add(respId);
      if (!sawTokenUsageRecord && requests > 0) {
        // Reset any provisional token_count steps if canonical token_usage_record events appear.
        requests = 0;
        latestContextTokens = 0;
        prevContext = 0;
        prevSplit = { tool: 0, assistant: 0, user: 0, overhead: 10_300 };
        prevCacheHit = null;
        trend.length = 0;
        compactions.length = 0;
      }
      sawTokenUsageRecord = true;
      recordCodexContextStep(inTok, cached, cacheWrite, outTok, tsIso);
      return;
    }

    if (type === "response_item") {
      const pType = String(payload.type ?? "");
      if (pType === "additional_tools") {
        rawCat.builtin_tools += estimateTokensFromValue(payload.tools);
      } else if (pType === "message") {
        const role = String(payload.role ?? "");
        const str = typeof payload.content === "string" ? payload.content : JSON.stringify(payload.content ?? "");
        const tok = estimateTokensFromText(str);
        if (role === "developer" || role === "system") {
          if (str.includes("mcp__")) {
            rawCat.mcp += tok;
            activeItems.push({
              id: `cx-mcp-${i}`,
              category: "mcp",
              kind: "mcp",
              toolName: "MCP",
              label: "Codex MCP 定义",
              detail: "developer/system",
              step: 0,
              turn: 0,
              tokens: tok,
              pct: 0,
              isNewInLastStep: false,
              isNewInLastTurn: false,
              byteOffset: span.byteOffset,
              byteLength: span.byteLength,
              charLength: str.length,
              filePath: null,
            });
          } else if (str.includes("AGENTS.md")) {
            rawCat.rules += tok;
            activeItems.push({
              id: `cx-rule-${i}`,
              category: "rules",
              kind: "rule",
              toolName: "RULE",
              label: "AGENTS.md 项目规则",
              detail: "Codex 规则注入",
              step: 0,
              turn: 0,
              tokens: tok,
              pct: 0,
              isNewInLastStep: false,
              isNewInLastTurn: false,
              byteOffset: span.byteOffset,
              byteLength: span.byteLength,
              charLength: str.length,
              filePath: null,
            });
          } else if (str.includes("SKILL.md")) {
            rawCat.skills += tok;
            activeItems.push({
              id: `cx-skill-${i}`,
              category: "skills",
              kind: "skill",
              toolName: "SKILL.md",
              label: "SKILL.md 技能配置",
              detail: "Codex 技能注入",
              step: 0,
              turn: 0,
              tokens: tok,
              pct: 0,
              isNewInLastStep: false,
              isNewInLastTurn: false,
              byteOffset: span.byteOffset,
              byteLength: span.byteLength,
              charLength: str.length,
              filePath: null,
            });
          } else {
            rawCat.system_prompt += tok;
          }
        } else if (role === "user") {
          rawCat.user += tok;
          if (tok > 0) {
            activeItems.push({
              id: `cxu-${i}`,
              category: "user",
              kind: "user",
              toolName: null,
              label: truncateLabel(str || `用户消息 #${Math.max(1, turns)}`, 64),
              detail: `第 ${Math.max(1, turns)} 轮`,
              step: Math.max(1, requests),
              turn: Math.max(1, turns),
              tokens: tok,
              pct: 0,
              isNewInLastStep: false,
              isNewInLastTurn: false,
              byteOffset: span.byteOffset,
              byteLength: span.byteLength,
              charLength: str.length,
              filePath: null,
            });
          }
        } else {
          rawCat.assistant += tok;
          if (tok >= 80) {
            activeItems.push({
              id: `cxa-${i}`,
              category: "assistant",
              kind: "assistant",
              toolName: null,
              label: truncateLabel(str || `助手回复 #${Math.max(1, requests)}`, 64),
              detail: `请求 #${Math.max(1, requests)}`,
              step: Math.max(1, requests),
              turn: Math.max(1, turns),
              tokens: tok,
              pct: 0,
              isNewInLastStep: false,
              isNewInLastTurn: false,
              byteOffset: span.byteOffset,
              byteLength: span.byteLength,
              charLength: str.length,
              filePath: null,
            });
          }
        }
      } else if (pType === "reasoning") {
        const str = JSON.stringify(payload.summary ?? payload.content ?? "");
        rawCat.assistant += estimateTokensFromText(str);
      } else if (pType === "web_search_call") {
        const tok = estimateTokensFromValue(payload);
        rawCat.tool_io += tok;
        recordToolStat(toolMap, "web_search", tok, 0, false);
      } else if (pType === "custom_tool_call" || pType === "function_call") {
        const tok = estimateTokensFromValue(payload);
        rawCat.tool_io += tok;
        const tName = typeof payload.name === "string" ? payload.name : "tool";
        const args = safeParseArgs(payload.arguments ?? payload.input);
        const fileOp = extractFileOpHint(tName, args);
        const cmdOp = extractShellCommandHint(tName, args);
        const lbl = fileOp ? shortFileName(fileOp.path) : cmdOp ? truncateLabel(cmdOp.command, 56) : tName;
        if (fileOp) recordFileActivity(fileMap, tName, args, tok);
        const callId = typeof payload.call_id === "string" ? payload.call_id : "";
        if (callId) callMetaById.set(callId, { name: tName, label: lbl, args, ts, command: cmdOp });
      } else if (pType === "custom_tool_call_output" || pType === "function_call_output") {
        const outStr = typeof payload.output === "string" ? payload.output : JSON.stringify(payload.output ?? payload);
        const tok = estimateTokensFromText(outStr);
        rawCat.tool_io += tok;
        const callId = typeof payload.call_id === "string" ? payload.call_id : "";
        const meta = callId ? callMetaById.get(callId) : undefined;
        const toolName = meta?.name ?? "tool";
        const failed = detectToolOutputFailed(outStr);
        const durMs =
          ts !== null && meta?.ts !== null && meta?.ts !== undefined
            ? Math.max(0, Math.min(120_000, ts - meta.ts))
            : 0;
        recordToolStat(toolMap, toolName, tok, durMs, failed);
        if (meta?.args) {
          const fop = extractFileOpHint(toolName, meta.args);
          if (fop) {
            const ex = fileMap.get(fop.path);
            if (ex) ex.tokens += tok;
            else recordFileActivity(fileMap, toolName, meta.args, tok);
          }
        }
        if (meta?.command) {
          commands.push({
            id: `cxcmd-${i}`,
            command: meta.command.command,
            program: meta.command.program,
            step: Math.max(1, requests),
            durationMs: durMs > 0 ? durMs : null,
            tokens: tok,
            failed,
            byteOffset: span.byteOffset,
            byteLength: span.byteLength,
          });
        }
        if (tok >= 150) {
          activeItems.push({
            id: `cxto-${i}`,
            category: "tool_io",
            kind: "tool",
            toolName,
            label: meta?.label || toolName,
            detail: failed ? "返回错误" : `#${Math.max(1, requests)}`,
            step: Math.max(1, requests),
            turn: Math.max(1, turns),
            tokens: tok,
            pct: 0,
            isNewInLastStep: false,
            isNewInLastTurn: false,
            byteOffset: span.byteOffset,
            byteLength: span.byteLength,
            charLength: outStr.length,
            filePath: null,
          });
        }
        if (tok >= 15_000) {
          events.push({
            id: `cxinj-${i}`,
            kind: "large_inject",
            step: Math.max(1, requests),
            turn: Math.max(1, turns),
            timestamp: tsIso,
            label: `大块工具输出 (+${Math.round(tok / 1000)}K)`,
            detail: `${toolName} · ${meta?.label || ""}`,
            tokensDelta: tok,
            compactionIndex: null,
          });
        }
      }
    }
  });

  if (rawCat.system_prompt < 1_000) rawCat.system_prompt = 3_800;
  if (rawCat.builtin_tools < 1_000) rawCat.builtin_tools = 6_500;

  const categories = normalizeCategories(
    rawCat,
    { tool_io: true, assistant: true, user: true, mcp: rawCat.mcp > 0, rules: rawCat.rules > 0, skills: rawCat.skills > 0 },
    latestContextTokens,
  );
  const lastStep = Math.max(1, requests);
  const lastTurn = Math.max(1, turns);
  const items = activeItems.map((it) => ({
    ...it,
    pct: latestContextTokens > 0 ? Math.round((it.tokens / latestContextTokens) * 1000) / 10 : 0,
    isNewInLastStep: it.step > 0 && it.step === lastStep,
    isNewInLastTurn: it.turn > 0 && it.turn === lastTurn,
  }));

  return {
    actualTokens: latestContextTokens,
    categories,
    items,
    files: [...fileMap.values()].sort((a, b) => b.tokens - a.tokens).slice(0, 25),
    tools: [...toolMap.values()].sort((a, b) => b.tokens - a.tokens).slice(0, 15),
    commands: commands.sort((a, b) => b.tokens - a.tokens).slice(0, 20),
    events: events.slice(-30).reverse(),
    compactions,
    trend: trend.slice(-40),
    lastStep,
    lastTurn,
    allowedPaths,
  };
}

export async function buildContextInspectorForAgent(input: {
  agentId: string;
  provider: string;
  hint: AgentMatchHint;
  maxTokens: number;
  fallbackUsedTokens: number;
  forceRefresh?: boolean;
}): Promise<ContextInspectorData> {
  const { agentId, provider, hint, maxTokens, fallbackUsedTokens, forceRefresh } = input;
  const provLower = provider.toLowerCase();

  let logPath: string | null = null;
  if (isAntigravityProvider(provider)) {
    logPath = await resolveAntigravityTranscriptPath(hint).catch(() => null);
  } else if (provLower === "claude") {
    logPath = await resolveClaudeSessionPath(hint).catch(() => null);
  } else if (provLower === "codex") {
    logPath = await resolveCodexSessionPath(hint).catch(() => null);
  }

  if (!logPath) {
    return {
      agentId,
      provider,
      logPath: null,
      actualTokens: fallbackUsedTokens,
      estimatedSumTokens: fallbackUsedTokens,
      maxTokens,
      usedPct: maxTokens > 0 ? Math.min(100, Math.round((fallbackUsedTokens / maxTokens) * 1000) / 10) : 0,
      lastStepNumber: 0,
      lastTurnNumber: 0,
      groups: [],
      diagnostics: [],
      files: [],
      tools: [],
      commands: [],
      events: [],
      compactions: [],
      trend: [],
      updatedAt: new Date().toISOString(),
    };
  }

  const st = await safeStat(logPath);
  if (!st) {
    return {
      agentId,
      provider,
      logPath: null,
      actualTokens: fallbackUsedTokens,
      estimatedSumTokens: fallbackUsedTokens,
      maxTokens,
      usedPct: maxTokens > 0 ? Math.min(100, Math.round((fallbackUsedTokens / maxTokens) * 1000) / 10) : 0,
      lastStepNumber: 0,
      lastTurnNumber: 0,
      groups: [],
      diagnostics: [],
      files: [],
      tools: [],
      commands: [],
      events: [],
      compactions: [],
      trend: [],
      updatedAt: new Date().toISOString(),
    };
  }

  const cacheKey = `${provider}:${maxTokens}:${logPath}:${st.mtimeMs}:${st.size}`;
  const now = Date.now();
  const cached = inspectorCache.get(agentId);
  if (!forceRefresh && cached && cached.cacheKey === cacheKey && now - cached.cachedAtMs < INSPECTOR_CACHE_TTL_MS) {
    return cached.data;
  }

  // Prune stale TTL entries lazily so resident memory stays < 2 MB
  for (const [k, v] of inspectorCache.entries()) {
    if (now - v.cachedAtMs >= INSPECTOR_CACHE_TTL_MS) inspectorCache.delete(k);
  }

  const bundle = await inspectorReadBudget.run(st.size, async () => {
    if (provLower === "claude") return inspectClaudeFile(logPath!);
    if (provLower === "codex") return inspectCodexFile(logPath!);
    return inspectAntigravityFile(logPath!, hint.cwd);
  });

  const actualTokens = bundle.actualTokens > 0 ? bundle.actualTokens : fallbackUsedTokens;
  const usedPct = maxTokens > 0 ? Math.min(100, Math.round((actualTokens / maxTokens) * 1000) / 10) : 0;
  const estimatedSumTokens = bundle.items.reduce((acc, it) => acc + it.tokens, 0);
  const groups = assembleInspectorGroups(
    bundle.items,
    bundle.categories,
    actualTokens,
    bundle.lastStep,
    bundle.lastTurn,
  );
  const runway = computeRunwayEstimate(bundle.trend, actualTokens, maxTokens);
  const diagnostics = buildContextDiagnostics({
    usedTokens: actualTokens,
    maxTokens,
    usedPct,
    categories: bundle.categories,
    files: bundle.files,
    estimatedTurnsRemaining: runway.estimatedTurnsRemaining,
    groups,
  });

  const data: ContextInspectorData = {
    agentId,
    provider,
    logPath,
    actualTokens,
    estimatedSumTokens,
    maxTokens,
    usedPct,
    lastStepNumber: bundle.lastStep,
    lastTurnNumber: bundle.lastTurn,
    groups,
    diagnostics,
    files: bundle.files,
    tools: bundle.tools,
    commands: bundle.commands,
    events: bundle.events,
    compactions: bundle.compactions,
    trend: bundle.trend,
    updatedAt: new Date().toISOString(),
  };

  setBoundedCache(
    inspectorCache,
    agentId,
    {
      cacheKey,
      cachedAtMs: now,
      data,
      allowedPaths: bundle.allowedPaths,
    },
    INSPECTOR_CACHE_MAX,
  );

  return data;
}

export async function readContextItemPreview(input: {
  agentId: string;
  byteOffset: number;
  byteLength: number;
  filePath?: string | null;
}): Promise<{ ok: boolean; excerpt: string; truncated: boolean; totalBytes: number; error?: string }> {
  const cached = inspectorCache.get(input.agentId);
  if (!cached) {
    return { ok: false, excerpt: "", truncated: false, totalBytes: 0, error: "请先刷新上下文浏览器" };
  }
  const targetPath = input.filePath || cached.data.logPath;
  if (!targetPath || !cached.allowedPaths.has(targetPath)) {
    return { ok: false, excerpt: "", truncated: false, totalBytes: 0, error: "该条目不支持原文预览" };
  }
  return readBoundedByteExcerpt(targetPath, input.byteOffset, input.byteLength, 2_048);
}
