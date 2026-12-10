import type { PluginClientContext } from "@getpaseo/plugin/client";
import { copyText } from "@getpaseo/plugin/client/ui";
import { buildConversationMarkdown } from "../shared/conversation-markdown";
import { fetchConversationDirect } from "./timeline-client";
import {
  getMessageTurnKey,
  resolveTargetTurnIndex,
  shouldLoadOlderHistoryForTarget,
  type TurnTargetHint,
} from "./turn-matcher";

export interface CopyMarkdownContext {
  agentId: string;
  title?: string | null;
  provider?: string | null;
  model?: string | null;
  workspaceName?: string | null;
  branch?: string | null;
  maskPaths?: boolean;
  /** When set, copies only the matching conversation turn (user prompt + assistant reply). */
  targetTurn?: TurnTargetHint | null;
}

export interface CopyMarkdownResult {
  turnCount: number;
  charCount: number;
  trimmed: boolean;
  singleTurn: boolean;
  historyTruncated: boolean;
}

export function formatCopyMarkdownToast(res: CopyMarkdownResult): {
  message: string;
  variant: "success" | "info";
} {
  if (res.singleTurn) {
    return res.trimmed
      ? {
          message: `已复制该轮 Markdown（${res.charCount.toLocaleString()} 字，超长内容已截断）`,
          variant: "info",
        }
      : {
          message: `已复制该轮 Markdown（${res.charCount.toLocaleString()} 字）`,
          variant: "success",
        };
  }
  if (res.historyTruncated) {
    const trimSuffix = res.trimmed ? "，内容已截断" : "";
    return {
      message: `已复制最近 ${res.turnCount} 轮 Markdown（${res.charCount.toLocaleString()} 字，更早记录已达上限未包含${trimSuffix}）`,
      variant: "info",
    };
  }
  if (res.trimmed) {
    return {
      message: `已复制 Markdown（${res.turnCount} 轮 · ${res.charCount.toLocaleString()} 字，超长内容已截断）`,
      variant: "info",
    };
  }
  return {
    message: `已复制 Markdown（${res.turnCount} 轮 · ${res.charCount.toLocaleString()} 字）`,
    variant: "success",
  };
}

export async function copyAgentAsMarkdown(
  client: PluginClientContext,
  ctx: CopyMarkdownContext,
): Promise<CopyMarkdownResult> {
  const targetTurn = ctx.targetTurn ?? null;

  let conv = await fetchConversationDirect(client, ctx.agentId, {
    loadAll: !targetTurn,
    fallbackTitle: ctx.title,
    fallbackProvider: ctx.provider,
    fallbackModel: ctx.model,
  });

  if (conv.messages.length === 0) {
    throw new Error("当前对话暂无可复制的消息");
  }

  let messagesToExport = conv.messages;
  let singleTurn = false;

  if (targetTurn) {
    let match = resolveTargetTurnIndex(conv.messages, targetTurn, { hasOlder: conv.hasOlder });
    if (shouldLoadOlderHistoryForTarget(match, targetTurn, conv.hasOlder)) {
      conv = await fetchConversationDirect(client, ctx.agentId, {
        loadAll: true,
        existing: conv,
        stopWhen: ({ messages, hasOlder }) => {
          const candidate = resolveTargetTurnIndex(messages, targetTurn, { hasOlder });
          return !shouldLoadOlderHistoryForTarget(candidate, targetTurn, hasOlder);
        },
        fallbackTitle: ctx.title,
        fallbackProvider: ctx.provider,
        fallbackModel: ctx.model,
      });
      match = resolveTargetTurnIndex(conv.messages, targetTurn, { hasOlder: conv.hasOlder });
    }

    if (match) {
      const turnChatMessages = conv.messages.filter(
        (m) =>
          getMessageTurnKey(m) === match.turnKey &&
          (m.role === "user" || m.role === "assistant"),
      );
      if (turnChatMessages.length > 0) {
        messagesToExport = turnChatMessages;
        singleTurn = true;
      } else {
        const turnAllMessages = conv.messages.filter(
          (m) => getMessageTurnKey(m) === match.turnKey,
        );
        if (turnAllMessages.length > 0) {
          messagesToExport = turnAllMessages;
          singleTurn = true;
        }
      }
    }
  }

  const result = buildConversationMarkdown({
    title: conv.title,
    provider: conv.provider,
    model: conv.model,
    workspaceName: ctx.workspaceName,
    branch: ctx.branch,
    messages: messagesToExport,
    maskPaths: ctx.maskPaths,
  });

  await copyText(result.markdown);
  return {
    turnCount: result.turnCount,
    charCount: result.charCount,
    trimmed: result.trimmed,
    singleTurn,
    historyTruncated: !singleTurn && conv.hasOlder,
  };
}
