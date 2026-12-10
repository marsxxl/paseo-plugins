import type { PluginClientContext } from "@getpaseo/plugin/client";
import type { ShareMessage } from "../shared/contracts";
import { truncateCodePoints } from "../shared/text-utils";

type AgentHandle = ReturnType<PluginClientContext["paseo"]["agents"]["ref"]>;
type TimelineRefetchOptions = NonNullable<Parameters<AgentHandle["timeline"]["refetch"]>[0]>;
type TimelinePagePayload = Awaited<ReturnType<AgentHandle["timeline"]["refetch"]>>;

export type TimelineCursor = NonNullable<TimelineRefetchOptions["cursor"]>;
export type RawTimelineEntry = TimelinePagePayload["entries"][number];

type CompactToolDetail =
  | { type: "search"; toolName?: string }
  | { type: string; toolName?: undefined };

type CompactToolCallItem = {
  type: "tool_call";
  callId: string;
  name: string;
  status?: string;
  phase?: string;
  detail: CompactToolDetail;
};

type CompactTimelineItem =
  | { type: "user_message"; text: string; messageId?: string }
  | { type: "assistant_message"; text: string; messageId?: string }
  | { type: "reasoning"; text: string }
  | CompactToolCallItem
  | { type: "other" };

export interface CompactTimelineEntry {
  seqStart: number;
  epoch?: string;
  turnId?: string;
  timestamp?: string;
  item: CompactTimelineItem;
}

export interface ClientConversationSnapshot {
  agentId: string;
  title: string;
  provider: string;
  model: string | null;
  messages: ShareMessage[];
  hasOlder: boolean;
  oldestCursor: TimelineCursor | null;
  epoch?: string | null;
  rawEntries: readonly CompactTimelineEntry[];
}

const FAST_INITIAL_LIMIT = 36;
const FULL_PAGE_LIMIT = 100;
const MAX_FULL_PAGES = 10;

function makePreview(text: string, maxLen = 96): string {
  const collapsed = text
    .replace(/```[\s\S]*?```/g, "[代码块]")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "[图片]")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[#>*_`~-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return truncateCodePoints(collapsed, maxLen);
}

/**
 * Strips heavy tool inputs/outputs/diffs and media attachments down to only the
 * minimal fields needed by `buildMessagesFromEntries` so retaining `rawEntries`
 * while `hasOlder === true` never pins 10–50 MB of payloads in React state.
 */
function compactTimelineEntry(entry: RawTimelineEntry, epoch?: string): CompactTimelineEntry {
  const item = entry.item;
  let compactItem: CompactTimelineItem;

  if (item.type === "user_message") {
    compactItem = {
      type: "user_message",
      text: item.text,
      ...(item.messageId ? { messageId: item.messageId } : {}),
    };
  } else if (item.type === "assistant_message") {
    compactItem = {
      type: "assistant_message",
      text: item.text,
      ...(item.messageId ? { messageId: item.messageId } : {}),
    };
  } else if (item.type === "reasoning") {
    compactItem = {
      type: "reasoning",
      text: item.text,
    };
  } else if (item.type === "tool_call") {
    const rawDetail = item.detail;
    const detail: CompactToolDetail =
      rawDetail.type === "search"
        ? { type: "search", ...(rawDetail.toolName ? { toolName: rawDetail.toolName } : {}) }
        : { type: rawDetail.type };
    const status = "status" in item && typeof item.status === "string" ? item.status : undefined;
    const phase = "phase" in item && typeof item.phase === "string" ? item.phase : undefined;
    compactItem = {
      type: "tool_call",
      callId: item.callId,
      name: item.name,
      ...(status !== undefined ? { status } : {}),
      ...(phase !== undefined ? { phase } : {}),
      detail,
    };
  } else {
    compactItem = { type: "other" };
  }

  return {
    seqStart: entry.seqStart,
    ...(epoch ? { epoch } : {}),
    ...(entry.turnId ? { turnId: entry.turnId } : {}),
    ...(entry.timestamp ? { timestamp: entry.timestamp } : {}),
    item: compactItem,
  };
}

function summarizeToolName(item: CompactToolCallItem): string {
  const detail = item.detail;
  switch (detail.type) {
    case "read":
      return "Read";
    case "edit":
      return "Edit";
    case "write":
      return "Write";
    case "shell":
      return "Shell";
    case "search":
      return detail.toolName ?? "Search";
    case "fetch":
      return "Fetch";
    case "sub_agent":
      return "Subagent";
    case "plan":
      return "Plan";
    default:
      return item.name || "Tool";
  }
}

function deriveFallbackTitle(messages: readonly ShareMessage[]): string {
  const firstUser = messages.find((m) => m.role === "user" && m.text.trim().length > 0);
  if (firstUser) {
    const clean = makePreview(firstUser.text, 36);
    if (clean) return clean;
  }
  const firstAssistant = messages.find((m) => m.role === "assistant" && m.text.trim().length > 0);
  if (firstAssistant) {
    const headingMatch = firstAssistant.text.match(/^#{1,3}\s+(.+)$/m);
    if (headingMatch?.[1]) {
      return makePreview(headingMatch[1], 36);
    }
    const clean = makePreview(firstAssistant.text, 36);
    if (clean) return clean;
  }
  return "Paseo 对话分享";
}

function buildMessagesFromEntries(entries: readonly CompactTimelineEntry[]): ShareMessage[] {
  const messages: ShareMessage[] = [];
  const usedIds = new Set<string>();
  let turnIndex = -1;
  let lastTurnId: string | undefined;
  let currentTurnKey = "";
  let pendingTools: CompactToolCallItem[] = [];
  let pendingToolFirstIdx = 0;
  let pendingToolSeqStart: number | undefined;
  let pendingToolTimestamp: string | undefined;

  const makeUniqueId = (baseId: string, fallbackKey: number): string => {
    if (!usedIds.has(baseId)) {
      usedIds.add(baseId);
      return baseId;
    }
    let candidate = `${baseId}-${fallbackKey}`;
    let suffix = 1;
    while (usedIds.has(candidate)) {
      candidate = `${baseId}-${fallbackKey}-${suffix}`;
      suffix += 1;
    }
    usedIds.add(candidate);
    return candidate;
  };

  const startTurn = (entry: CompactTimelineEntry) => {
    turnIndex += 1;
    lastTurnId = entry.turnId;
    currentTurnKey = entry.turnId ? `turn:${entry.turnId}` : `seq:${entry.seqStart}`;
  };

  const ensureTurnStarted = (entry: CompactTimelineEntry) => {
    if (turnIndex < 0) {
      startTurn(entry);
    } else if (!currentTurnKey) {
      currentTurnKey = entry.turnId ? `turn:${entry.turnId}` : `seq:${entry.seqStart}`;
    }
  };

  const flushTools = () => {
    if (pendingTools.length === 0) return;
    const countsByName: Record<string, number> = {};
    for (const t of pendingTools) {
      const name = summarizeToolName(t);
      countsByName[name] = (countsByName[name] ?? 0) + 1;
    }
    const names = Object.keys(countsByName);
    const shownNames = names.slice(0, 4).join("、");
    const extra = names.length > 4 ? " 等" : "";
    const text = `执行了 ${pendingTools.length} 次工具调用（${shownNames}${extra}）`;
    const currentTurn = Math.max(0, turnIndex);
    const turnKey = currentTurnKey || `idx:${currentTurn}`;
    const rawCallId = pendingTools[0].callId?.trim();
    const fallbackKey = pendingToolSeqStart ?? pendingToolFirstIdx;
    const baseToolId = rawCallId ? `tool-${rawCallId}` : `tool-${fallbackKey}`;
    messages.push({
      id: makeUniqueId(baseToolId, fallbackKey),
      role: "tool",
      text,
      preview: text,
      timestamp: pendingToolTimestamp,
      turnIndex: currentTurn,
      turnKey,
      ...(lastTurnId ? { turnId: lastTurnId } : {}),
      toolCount: pendingTools.length,
      toolCountsByName: countsByName,
    });
    pendingTools = [];
    pendingToolFirstIdx = 0;
    pendingToolSeqStart = undefined;
    pendingToolTimestamp = undefined;
  };

  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i];
    const item = entry.item;

    if (item.type === "user_message") {
      flushTools();
      // Always advance turnIndex before skipping empty/attachment-only user prompts
      // so the subsequent assistant turn never merges into the previous turn.
      startTurn(entry);
      const text = item.text.trim();
      if (!text) continue;
      messages.push({
        id: makeUniqueId(
          item.messageId ? `user-${item.messageId}` : `user-${entry.seqStart}`,
          entry.seqStart,
        ),
        role: "user",
        text,
        preview: makePreview(text),
        timestamp: entry.timestamp,
        turnIndex,
        turnKey: currentTurnKey,
        ...(entry.turnId ? { turnId: entry.turnId } : {}),
      });
      continue;
    }

    if (entry.turnId && entry.turnId !== lastTurnId) {
      if (lastTurnId !== undefined) {
        flushTools();
        startTurn(entry);
      } else {
        lastTurnId = entry.turnId;
        if (turnIndex < 0) {
          turnIndex = 0;
        }
        currentTurnKey = `turn:${entry.turnId}`;
        for (let j = messages.length - 1; j >= 0 && messages[j].turnIndex === turnIndex; j -= 1) {
          messages[j].turnKey = currentTurnKey;
          messages[j].turnId = entry.turnId;
        }
      }
    }

    if (item.type === "tool_call") {
      ensureTurnStarted(entry);
      if (pendingTools.length === 0) {
        pendingToolFirstIdx = i;
        pendingToolSeqStart = entry.seqStart;
        pendingToolTimestamp = entry.timestamp;
      }
      pendingTools.push(item);
      continue;
    }

    if (item.type === "assistant_message") {
      flushTools();
      const text = item.text.trim();
      if (!text) continue;
      ensureTurnStarted(entry);

      const prev = messages[messages.length - 1];
      if (
        prev &&
        prev.role === "assistant" &&
        prev.turnIndex === turnIndex &&
        !item.messageId
      ) {
        const merged = `${prev.text}\n\n${text}`;
        prev.text = merged;
        prev.preview = makePreview(merged);
        prev.timestamp = entry.timestamp;
        continue;
      }

      messages.push({
        id: makeUniqueId(
          item.messageId ? `assistant-${item.messageId}` : `assistant-${entry.seqStart}`,
          entry.seqStart,
        ),
        role: "assistant",
        text,
        preview: makePreview(text),
        timestamp: entry.timestamp,
        turnIndex,
        turnKey: currentTurnKey,
        ...(lastTurnId ? { turnId: lastTurnId } : {}),
      });
      continue;
    }

    if (item.type === "reasoning") {
      flushTools();
      const text = item.text.trim();
      if (!text) continue;
      ensureTurnStarted(entry);
      messages.push({
        id: makeUniqueId(`reasoning-${entry.seqStart}`, entry.seqStart),
        role: "reasoning",
        text,
        preview: makePreview(text),
        timestamp: entry.timestamp,
        turnIndex,
        turnKey: currentTurnKey,
        ...(lastTurnId ? { turnId: lastTurnId } : {}),
      });
    }
  }

  flushTools();
  return messages;
}

function hasNonEmptyChatMessage(entries: readonly CompactTimelineEntry[]): boolean {
  return entries.some(
    (e) =>
      (e.item.type === "user_message" || e.item.type === "assistant_message") &&
      e.item.text.trim().length > 0,
  );
}

function dedupeEntries(
  pageChunks: readonly (readonly CompactTimelineEntry[])[],
): CompactTimelineEntry[] {
  const seenKeys = new Set<string>();
  const allEntries: CompactTimelineEntry[] = [];
  for (const chunk of pageChunks) {
    for (const entry of chunk) {
      const key = entry.epoch ? `${entry.epoch}:${entry.seqStart}` : String(entry.seqStart);
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      allEntries.push(entry);
    }
  }
  return allEntries;
}

/**
 * Fetches timeline directly over the client's existing daemon WebSocket
 * (skipping the extra plugin-subprocess IPC hop) for near-instant open.
 * When `options.existing` is provided, paginates incrementally backward from `oldestCursor`.
 */
export async function fetchConversationDirect(
  client: PluginClientContext,
  agentId: string,
  options: {
    loadAll?: boolean;
    existing?: ClientConversationSnapshot | null;
    /** Optional early-stop predicate checked after each backward page when paging older history. */
    stopWhen?: (snapshot: { messages: readonly ShareMessage[]; hasOlder: boolean }) => boolean;
    fallbackTitle?: string | null;
    fallbackProvider?: string | null;
    fallbackModel?: string | null;
  } = {},
): Promise<ClientConversationSnapshot> {
  const agentHandle = client.paseo.agents.ref(agentId);
  const loadAll = options.loadAll === true;
  const existing = options.existing;

  if (existing && existing.agentId === agentId && existing.oldestCursor) {
    const expectedEpoch = existing.epoch ?? existing.oldestCursor.epoch ?? null;
    const pageChunks: CompactTimelineEntry[][] = [[...existing.rawEntries]];
    let hasOlder = existing.hasOlder;
    let cursor: TimelineCursor | null = existing.oldestCursor;
    let pages = 0;
    let epochMismatch = false;
    let latestSnap: { title?: string | null; provider?: string; model?: string | null } | null = null;

    while (hasOlder && cursor && pages < MAX_FULL_PAGES) {
      const older = await agentHandle.timeline.refetch({
        direction: "before",
        cursor,
        limit: FULL_PAGE_LIMIT,
        wholeTurns: true,
        projection: "projected",
      });
      if (older.error) {
        throw new Error(older.error);
      }
      if (
        older.reset ||
        older.staleCursor ||
        (expectedEpoch && older.epoch && older.epoch !== expectedEpoch)
      ) {
        epochMismatch = true;
        break;
      }
      if (older.entries.length === 0) {
        hasOlder = false;
        break;
      }
      if (older.agent) {
        latestSnap = older.agent;
      }
      const pageEpoch = older.epoch || expectedEpoch || undefined;
      pageChunks.unshift(
        (older.entries as RawTimelineEntry[]).map((e) => compactTimelineEntry(e, pageEpoch)),
      );
      hasOlder = older.hasOlder;
      cursor = older.startCursor ?? null;
      pages += 1;

      if (options.stopWhen) {
        const candidateEntries = dedupeEntries(pageChunks);
        const candidateMessages = buildMessagesFromEntries(candidateEntries);
        const moreAvailable = Boolean(hasOlder && cursor);
        if (options.stopWhen({ messages: candidateMessages, hasOlder: moreAvailable })) {
          const title =
            latestSnap?.title?.trim() ||
            existing.title ||
            options.fallbackTitle?.trim() ||
            deriveFallbackTitle(candidateMessages);
          return {
            agentId,
            title,
            provider: latestSnap?.provider ?? existing.provider,
            model: latestSnap?.model ?? existing.model,
            messages: candidateMessages,
            hasOlder: moreAvailable,
            oldestCursor: cursor,
            epoch: expectedEpoch,
            rawEntries: moreAvailable ? candidateEntries : [],
          };
        }
      }
    }

    if (!epochMismatch) {
      const allEntries = dedupeEntries(pageChunks);
      const messages = buildMessagesFromEntries(allEntries);
      const title =
        latestSnap?.title?.trim() ||
        existing.title ||
        options.fallbackTitle?.trim() ||
        deriveFallbackTitle(messages);

      const moreAvailable = Boolean(hasOlder && cursor);
      return {
        agentId,
        title,
        provider: latestSnap?.provider ?? existing.provider,
        model: latestSnap?.model ?? existing.model,
        messages,
        hasOlder: moreAvailable,
        oldestCursor: cursor,
        epoch: expectedEpoch,
        // Release retained metadata entries once all pages are loaded.
        rawEntries: moreAvailable ? allEntries : [],
      };
    }
  }

  const firstPage = await agentHandle.timeline.refetch({
    direction: "tail",
    limit: loadAll ? FULL_PAGE_LIMIT : FAST_INITIAL_LIMIT,
    wholeTurns: true,
    projection: "projected",
  });

  if (firstPage.error) {
    throw new Error(firstPage.error);
  }

  const currentEpoch = firstPage.epoch || firstPage.startCursor?.epoch || undefined;
  const firstEntries = (firstPage.entries as RawTimelineEntry[]).map((e) =>
    compactTimelineEntry(e, currentEpoch),
  );
  const pageChunks: CompactTimelineEntry[][] = [firstEntries];
  let hasOlder = firstPage.hasOlder;
  let cursor: TimelineCursor | null = firstPage.startCursor ?? null;
  let pages = 1;

  const initialHasChat = hasNonEmptyChatMessage(firstEntries);
  const maxPages = loadAll ? MAX_FULL_PAGES : initialHasChat ? 1 : 3;

  while (hasOlder && cursor && pages < maxPages) {
    const older = await agentHandle.timeline.refetch({
      direction: "before",
      cursor,
      limit: FULL_PAGE_LIMIT,
      wholeTurns: true,
      projection: "projected",
    });
    if (older.error) {
      if (loadAll) {
        throw new Error(older.error);
      }
      break;
    }
    if (
      older.reset ||
      older.staleCursor ||
      (currentEpoch && older.epoch && older.epoch !== currentEpoch)
    ) {
      break;
    }
    if (older.entries.length === 0) {
      hasOlder = false;
      break;
    }
    const pageEpoch = older.epoch || currentEpoch;
    const olderEntries = (older.entries as RawTimelineEntry[]).map((e) =>
      compactTimelineEntry(e, pageEpoch),
    );
    pageChunks.unshift(olderEntries);
    hasOlder = older.hasOlder;
    cursor = older.startCursor ?? null;
    pages += 1;
    if (!loadAll && hasNonEmptyChatMessage(olderEntries)) {
      break;
    }
    if (options.stopWhen) {
      const candidateEntries = dedupeEntries(pageChunks);
      const candidateMessages = buildMessagesFromEntries(candidateEntries);
      const moreAvailable = Boolean(hasOlder && cursor);
      if (options.stopWhen({ messages: candidateMessages, hasOlder: moreAvailable })) {
        break;
      }
    }
  }

  const allEntries = dedupeEntries(pageChunks);
  const messages = buildMessagesFromEntries(allEntries);
  const snap = firstPage.agent;
  const title =
    snap?.title?.trim() ||
    options.fallbackTitle?.trim() ||
    deriveFallbackTitle(messages);

  const moreAvailable = Boolean(hasOlder && cursor);
  return {
    agentId,
    title,
    provider: snap?.provider ?? options.fallbackProvider ?? "assistant",
    model: snap?.model ?? options.fallbackModel ?? null,
    messages,
    hasOlder: moreAvailable,
    oldestCursor: cursor,
    epoch: currentEpoch ?? null,
    rawEntries: moreAvailable ? allEntries : [],
  };
}
