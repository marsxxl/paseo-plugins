import type { PluginClientContext } from "@getpaseo/plugin/client";
import type { ShareMessage, ShareTodoItem, TodoItemStatus } from "../shared/contracts";
import { truncateCodePoints } from "../shared/text-utils";

type AgentHandle = ReturnType<PluginClientContext["paseo"]["agents"]["ref"]>;
type TimelineRefetchOptions = NonNullable<Parameters<AgentHandle["timeline"]["refetch"]>[0]>;
type TimelinePagePayload = Awaited<ReturnType<AgentHandle["timeline"]["refetch"]>>;

export type TimelineCursor = NonNullable<TimelineRefetchOptions["cursor"]>;
export type RawTimelineEntry = TimelinePagePayload["entries"][number];

type CompactToolDetail =
  | { type: "search"; toolName?: string }
  | { type: "plain_text"; label?: string }
  | { type: "worktree_setup" }
  | { type: string; toolName?: undefined; label?: undefined };

type CompactToolCallItem = {
  type: "tool_call";
  callId: string;
  name: string;
  mcp?: { server: string; tool: string };
  status?: string;
  phase?: string;
  detail: CompactToolDetail;
};

type CompactTimelineItem =
  | {
      type: "user_message";
      text: string;
      messageId?: string;
      clientMessageId?: string;
      imageCount?: number;
      attachmentCount?: number;
      attachmentNames?: string[];
    }
  | { type: "assistant_message"; text: string; messageId?: string }
  | { type: "reasoning"; text: string }
  | { type: "todo"; items: ShareTodoItem[] }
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
const MAX_TODO_ITEMS_PER_TURN = 60;
const MAX_TODO_ITEM_TEXT_LEN = 240;
const TODO_FAILED_SUFFIX_RE = /\s*\(failed\)\s*$/i;
const TODO_SKIPPED_SUFFIX_RE = /\s*\(skipped\)\s*$/i;

function normalizeTodoItems(rawItems: unknown): ShareTodoItem[] {
  if (!Array.isArray(rawItems) || rawItems.length === 0) return [];
  const normalized: ShareTodoItem[] = [];
  for (let i = 0; i < rawItems.length && normalized.length < MAX_TODO_ITEMS_PER_TURN; i += 1) {
    const raw = rawItems[i];
    if (!raw || typeof raw !== "object") continue;
    const rec = raw as {
      text?: unknown;
      completed?: unknown;
      status?: unknown;
      activeForm?: unknown;
    };
    const rawText =
      typeof rec.text === "string"
        ? rec.text.replace(/\s+/g, " ").trim()
        : typeof rec.activeForm === "string"
          ? rec.activeForm.replace(/\s+/g, " ").trim()
          : "";
    if (!rawText) continue;

    let text = rawText;
    let status: TodoItemStatus;
    if (TODO_FAILED_SUFFIX_RE.test(rawText)) {
      text = rawText.replace(TODO_FAILED_SUFFIX_RE, "").trim() || rawText;
      status = "failed";
    } else if (TODO_SKIPPED_SUFFIX_RE.test(rawText)) {
      text = rawText.replace(TODO_SKIPPED_SUFFIX_RE, "").trim() || rawText;
      status = "skipped";
    } else if (rec.status === "in_progress") {
      status = "in_progress";
    } else if (rec.completed === true || rec.status === "completed") {
      status = "completed";
    } else {
      status = "pending";
    }

    normalized.push({
      text: truncateCodePoints(text, MAX_TODO_ITEM_TEXT_LEN),
      status,
    });
  }
  return normalized;
}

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
    const imageCount = Array.isArray(item.images) ? item.images.length : 0;
    const rawAttachments = (item as { attachments?: unknown }).attachments;
    const attachmentsArr = Array.isArray(rawAttachments) ? rawAttachments : [];
    const attachmentCount = attachmentsArr.length;
    const attachmentNames: string[] = [];
    for (let ai = 0; ai < attachmentsArr.length && attachmentNames.length < 4; ai += 1) {
      const att = attachmentsArr[ai];
      if (!att || typeof att !== "object") continue;
      const rec = att as Record<string, unknown>;
      const extRes =
        rec.externalResource && typeof rec.externalResource === "object"
          ? (rec.externalResource as Record<string, unknown>)
          : null;
      const candidates = [
        rec.title,
        extRes?.title,
        extRes?.identifier,
        rec.name,
        rec.filename,
        rec.fileName,
        rec.identifier,
        rec.label,
      ];
      for (const candidate of candidates) {
        if (typeof candidate === "string") {
          const cleaned = candidate.replace(/\s+/g, " ").trim();
          if (cleaned) {
            attachmentNames.push(truncateCodePoints(cleaned, 36));
            break;
          }
        }
      }
    }
    const rawMsgId = item.messageId;
    const messageId = typeof rawMsgId === "string" && rawMsgId.trim() ? rawMsgId.trim() : undefined;
    const rawClientMsgId = (item as { clientMessageId?: unknown }).clientMessageId;
    const clientMessageId =
      typeof rawClientMsgId === "string" && rawClientMsgId.trim()
        ? rawClientMsgId.trim()
        : undefined;
    compactItem = {
      type: "user_message",
      text: item.text,
      ...(messageId ? { messageId } : {}),
      ...(clientMessageId ? { clientMessageId } : {}),
      ...(imageCount > 0 ? { imageCount } : {}),
      ...(attachmentCount > 0 ? { attachmentCount } : {}),
      ...(attachmentNames.length > 0 ? { attachmentNames } : {}),
    };
  } else if (item.type === "assistant_message") {
    const rawMsgId = item.messageId;
    const messageId = typeof rawMsgId === "string" && rawMsgId.trim() ? rawMsgId.trim() : undefined;
    compactItem = {
      type: "assistant_message",
      text: item.text,
      ...(messageId ? { messageId } : {}),
    };
  } else if (item.type === "reasoning") {
    compactItem = {
      type: "reasoning",
      text: item.text,
    };
  } else if (item.type === "todo") {
    const rawItems = (item as { items?: unknown }).items;
    const todoItems = normalizeTodoItems(rawItems);
    compactItem = todoItems.length > 0 ? { type: "todo", items: todoItems } : { type: "other" };
  } else if (item.type === "tool_call") {
    const rawDetail = item.detail;
    const detail: CompactToolDetail =
      rawDetail.type === "search"
        ? { type: "search", ...(rawDetail.toolName ? { toolName: rawDetail.toolName } : {}) }
        : rawDetail.type === "plain_text"
          ? { type: "plain_text", ...(rawDetail.label ? { label: rawDetail.label } : {}) }
          : rawDetail.type === "worktree_setup"
            ? { type: "worktree_setup" }
            : { type: rawDetail.type };
    const mcp =
      item.mcp &&
      typeof item.mcp.server === "string" &&
      typeof item.mcp.tool === "string" &&
      item.mcp.server.trim() &&
      item.mcp.tool.trim()
        ? { server: item.mcp.server.trim(), tool: item.mcp.tool.trim() }
        : undefined;
    const status = "status" in item && typeof item.status === "string" ? item.status : undefined;
    const phase = "phase" in item && typeof item.phase === "string" ? item.phase : undefined;
    compactItem = {
      type: "tool_call",
      callId: item.callId,
      name: item.name,
      ...(mcp ? { mcp } : {}),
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
  if (item.mcp) {
    return `${item.mcp.server}/${item.mcp.tool}`;
  }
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
    case "search": {
      const raw = detail.toolName?.trim();
      if (!raw) return "Search";
      const lower = raw.toLowerCase();
      if (lower === "web_search" || lower === "websearch") return "Web Search";
      if (lower === "grep") return "Grep";
      if (lower === "glob") return "Glob";
      return raw;
    }
    case "fetch":
      return "Fetch";
    case "sub_agent":
      return "Subagent";
    case "plain_text":
      return detail.label?.trim() || item.name || "Tool";
    case "worktree_setup":
      return "Worktree";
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
  let latestTurnTodos: ShareTodoItem[] | null = null;
  let latestTurnTodoSeqStart: number | undefined;
  let latestTurnTodoTimestamp: string | undefined;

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

  const flushTurnTodos = () => {
    if (!latestTurnTodos || latestTurnTodos.length === 0) {
      latestTurnTodos = null;
      latestTurnTodoSeqStart = undefined;
      latestTurnTodoTimestamp = undefined;
      return;
    }
    const itemsToAttach = latestTurnTodos;
    const seqFallback = latestTurnTodoSeqStart ?? 0;
    const todoTs = latestTurnTodoTimestamp;
    latestTurnTodos = null;
    latestTurnTodoSeqStart = undefined;
    latestTurnTodoTimestamp = undefined;

    const currentTurn = Math.max(0, turnIndex);
    const turnKey = currentTurnKey || `idx:${currentTurn}`;
    for (let j = messages.length - 1; j >= 0; j -= 1) {
      const m = messages[j];
      if (m.turnIndex !== currentTurn && m.turnKey !== turnKey) break;
      if (m.role === "assistant") {
        m.todoItems = itemsToAttach;
        return;
      }
    }

    const doneCount = itemsToAttach.filter((item) => item.status === "completed").length;
    messages.push({
      id: makeUniqueId(`assistant-todo-${seqFallback}`, seqFallback),
      role: "assistant",
      text: "",
      preview: `任务清单 (${doneCount}/${itemsToAttach.length})`,
      timestamp: todoTs,
      turnIndex: currentTurn,
      turnKey,
      ...(lastTurnId ? { turnId: lastTurnId } : {}),
      todoItems: itemsToAttach,
    });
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
    const shownNames = names.slice(0, 8).join("、");
    const extra = names.length > 8 ? " 等" : "";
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
      flushTurnTodos();
      // Always advance turnIndex before skipping empty/attachment-only user prompts
      // so the subsequent assistant turn never merges into the previous turn.
      startTurn(entry);
      const rawText = item.text.trim();
      const imageCount = item.imageCount ?? 0;
      const attachmentCount = item.attachmentCount ?? 0;
      const attachmentNames = item.attachmentNames ?? [];
      const mediaMarkers: string[] = [];
      if (imageCount > 0) {
        mediaMarkers.push(imageCount > 1 ? `[${imageCount} 张图片]` : "[图片]");
      }
      if (attachmentCount > 0) {
        if (attachmentNames.length > 0) {
          const shown = attachmentNames.slice(0, 3).join(", ");
          const suffix =
            attachmentCount > Math.min(attachmentNames.length, 3)
              ? ` 等 ${attachmentCount} 个`
              : "";
          mediaMarkers.push(`[附件: ${shown}${suffix}]`);
        } else {
          mediaMarkers.push(attachmentCount > 1 ? `[${attachmentCount} 个附件]` : "[附件]");
        }
      }
      const markerLine = mediaMarkers.join(" · ");
      const text =
        rawText && markerLine
          ? `${rawText}\n\n${markerLine}`
          : rawText || markerLine;
      if (!text) continue;
      const preferredUserId = item.clientMessageId || item.messageId;
      messages.push({
        id: makeUniqueId(
          preferredUserId ? `user-${preferredUserId}` : `user-${entry.seqStart}`,
          entry.seqStart,
        ),
        role: "user",
        text,
        preview: makePreview(text),
        timestamp: entry.timestamp,
        turnIndex,
        turnKey: currentTurnKey,
        ...(entry.turnId ? { turnId: entry.turnId } : {}),
        ...(item.messageId ? { messageId: item.messageId } : {}),
        ...(item.clientMessageId ? { clientMessageId: item.clientMessageId } : {}),
      });
      continue;
    }

    if (entry.turnId && entry.turnId !== lastTurnId) {
      if (lastTurnId !== undefined) {
        flushTools();
        flushTurnTodos();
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

    if (item.type === "todo") {
      if (item.items.length > 0) {
        ensureTurnStarted(entry);
        latestTurnTodos = item.items;
        latestTurnTodoSeqStart = entry.seqStart;
        latestTurnTodoTimestamp = entry.timestamp;
      }
      continue;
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
        ...(item.messageId ? { messageId: item.messageId } : {}),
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
  flushTurnTodos();
  return messages;
}

function hasNonEmptyChatMessage(entries: readonly CompactTimelineEntry[]): boolean {
  return entries.some(
    (e) =>
      (e.item.type === "user_message" &&
        (e.item.text.trim().length > 0 ||
          (e.item.imageCount ?? 0) > 0 ||
          (e.item.attachmentCount ?? 0) > 0)) ||
      (e.item.type === "assistant_message" && e.item.text.trim().length > 0) ||
      (e.item.type === "todo" && e.item.items.length > 0),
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
