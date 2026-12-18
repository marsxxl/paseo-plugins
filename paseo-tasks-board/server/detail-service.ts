import type { PluginHandlerContext } from "@getpaseo/plugin/server";
import type { AgentDetailOutput } from "../shared/contracts";

type ServerPaseoApi = PluginHandlerContext["paseo"];
type TimelinePage = Awaited<
  ReturnType<ReturnType<ServerPaseoApi["agents"]["ref"]>["timeline"]["refetch"]>
>;
type AgentTimelineItem = TimelinePage["entries"][number]["item"];

const MAX_CACHE = 120;
const MAX_SNIPPET_CHARS = 1800;
const TAIL_LIMIT = 20;
const HEAD_LIMIT = 12;

interface CachedDetailEntry {
  readonly activityKey: string;
  readonly data: AgentDetailOutput;
}

function trimText(raw: string | undefined | null, limit = MAX_SNIPPET_CHARS): string | null {
  if (typeof raw !== "string") return null;
  const cleaned = raw.trim();
  if (!cleaned) return null;
  return cleaned.length > limit ? `${cleaned.slice(0, limit)}…` : cleaned;
}

function firstNonEmptyLine(raw: string | undefined | null, limit = 80): string | undefined {
  if (typeof raw !== "string") return undefined;
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed) {
      return trimmed.length > limit ? `${trimmed.slice(0, limit)}…` : trimmed;
    }
  }
  return undefined;
}

function summarizeToolItem(item: Extract<AgentTimelineItem, { type: "tool_call" }>): {
  name: string;
  status: string;
  summary?: string;
} {
  const detail = item.detail;
  const mcpServer = typeof item.mcp?.server === "string" ? item.mcp.server.trim() : "";
  const mcpTool = typeof item.mcp?.tool === "string" ? item.mcp.tool.trim() : "";
  const displayName = mcpServer && mcpTool ? `${mcpServer}.${mcpTool}` : item.name;
  let summary: string | undefined;
  if (detail) {
    if (detail.type === "shell" && detail.command) {
      summary = detail.command.slice(0, 90);
    } else if (
      (detail.type === "read" || detail.type === "edit" || detail.type === "write") &&
      detail.filePath
    ) {
      summary = detail.filePath.split(/[\\/]/).pop() ?? detail.filePath;
    } else if (detail.type === "search") {
      const q = detail.query?.trim() || detail.webResults?.[0]?.title?.trim() || "";
      if (q) {
        summary =
          detail.webResults && detail.webResults.length > 0 && !detail.query?.trim()
            ? `${q.slice(0, 68)} (${detail.webResults.length})`
            : q.slice(0, 80);
      }
    } else if (detail.type === "fetch" && detail.url) {
      summary = detail.url.slice(0, 80);
    } else if (detail.type === "sub_agent") {
      summary = firstNonEmptyLine(
        detail.description ?? detail.subAgentType ?? detail.childSessionId,
        80,
      );
    } else if (detail.type === "worktree_setup") {
      summary = firstNonEmptyLine(detail.branchName || detail.worktreePath, 80);
    } else if (detail.type === "plain_text") {
      summary = firstNonEmptyLine(detail.label ?? detail.text, 80);
    } else if (detail.type === "plan") {
      summary = firstNonEmptyLine(detail.text, 80);
    }
  }
  return {
    name: displayName,
    status: item.status,
    ...(summary ? { summary } : {}),
  };
}

export class AgentDetailService {
  // Single-slot per agentId with true LRU ordering (oldest first, most recently used last).
  private readonly cache = new Map<string, CachedDetailEntry>();
  private readonly firstPromptCache = new Map<string, string>();
  // Deduplicate concurrent fetches by full cacheKey (agentId::activityKey) so newer activity never joins stale flight.
  private readonly inFlight = new Map<string, Promise<AgentDetailOutput>>();
  private readonly latestReqSeq = new Map<string, number>();
  private reqSeq = 0;

  private getCached(agentId: string, activityKey: string): AgentDetailOutput | null {
    const hit = this.cache.get(agentId);
    if (!hit || hit.activityKey !== activityKey) return null;
    // Refresh LRU order on read.
    this.cache.delete(agentId);
    this.cache.set(agentId, hit);
    return hit.data;
  }

  private setCached(agentId: string, activityKey: string, data: AgentDetailOutput): void {
    if (!data.ok) return;
    if (this.cache.has(agentId)) {
      this.cache.delete(agentId);
    } else if (this.cache.size >= MAX_CACHE) {
      const first = this.cache.keys().next().value;
      if (first !== undefined) this.cache.delete(first);
    }
    this.cache.set(agentId, { activityKey, data });
  }

  private getFirstPromptCached(agentId: string): string | null {
    const hit = this.firstPromptCache.get(agentId);
    if (hit === undefined) return null;
    this.firstPromptCache.delete(agentId);
    this.firstPromptCache.set(agentId, hit);
    return hit;
  }

  private setFirstPromptCached(agentId: string, prompt: string): void {
    if (this.firstPromptCache.has(agentId)) {
      this.firstPromptCache.delete(agentId);
    } else if (this.firstPromptCache.size >= MAX_CACHE * 2) {
      const first = this.firstPromptCache.keys().next().value;
      if (first !== undefined) this.firstPromptCache.delete(first);
    }
    this.firstPromptCache.set(agentId, prompt);
  }

  private recordReqSeq(agentId: string): number {
    const seq = ++this.reqSeq;
    if (this.latestReqSeq.has(agentId)) {
      this.latestReqSeq.delete(agentId);
    } else if (this.latestReqSeq.size >= MAX_CACHE * 4) {
      const first = this.latestReqSeq.keys().next().value;
      if (first !== undefined) this.latestReqSeq.delete(first);
    }
    this.latestReqSeq.set(agentId, seq);
    return seq;
  }

  async getDetail(
    paseo: ServerPaseoApi,
    agentId: string,
    activityKey: string,
  ): Promise<AgentDetailOutput> {
    const hit = this.getCached(agentId, activityKey);
    if (hit) return hit;

    const cacheKey = `${agentId}::${activityKey}`;
    const existingFlight = this.inFlight.get(cacheKey);
    if (existingFlight) {
      return existingFlight;
    }

    const seq = this.recordReqSeq(agentId);
    const work = this.fetchDetail(paseo, agentId, activityKey, seq).finally(() => {
      if (this.inFlight.get(cacheKey) === work) {
        this.inFlight.delete(cacheKey);
      }
    });
    this.inFlight.set(cacheKey, work);
    return work;
  }

  private async fetchDetail(
    paseo: ServerPaseoApi,
    agentId: string,
    activityKey: string,
    seq: number,
  ): Promise<AgentDetailOutput> {
    const handle = paseo.agents.ref(agentId);
    try {
      const cachedFirstPrompt = this.getFirstPromptCached(agentId);
      const tailPage = await handle.timeline.refetch({
        direction: "tail",
        limit: TAIL_LIMIT,
      });
      if (tailPage.error) {
        throw new Error(tailPage.error);
      }

      let tailFirstPrompt: string | null = null;
      let lastPrompt: string | null = null;
      let lastReply: string | null = null;
      let turnCount = 0;
      const recentTools: Array<{ name: string; status: string; summary?: string }> = [];

      const tailEntries = tailPage.entries ?? [];
      for (const entry of tailEntries) {
        const item = entry.item;
        if (item.type === "user_message") {
          turnCount += 1;
          const txt = trimText(item.text, 900);
          if (txt) {
            if (!tailFirstPrompt) tailFirstPrompt = txt;
            lastPrompt = txt;
          }
        } else if (item.type === "assistant_message") {
          const txt = trimText(item.text, MAX_SNIPPET_CHARS);
          if (txt) lastReply = txt;
        } else if (item.type === "tool_call") {
          recentTools.push(summarizeToolItem(item));
        }
      }

      let firstPrompt: string | null = cachedFirstPrompt;
      let foundTrueFirst = Boolean(cachedFirstPrompt);
      if (!firstPrompt) {
        if (tailPage.hasOlder) {
          const headPage = await handle.timeline.refetch({
            direction: "after",
            limit: HEAD_LIMIT,
          });
          if (headPage.error) {
            throw new Error(headPage.error);
          }
          for (const entry of headPage.entries ?? []) {
            if (entry.item.type === "user_message") {
              firstPrompt = trimText(entry.item.text, 900);
              if (firstPrompt) {
                foundTrueFirst = true;
                break;
              }
            }
          }
          if (!firstPrompt) {
            firstPrompt = tailFirstPrompt;
          }
        } else {
          firstPrompt = tailFirstPrompt;
          if (firstPrompt) {
            foundTrueFirst = true;
          }
        }
      }

      if (firstPrompt && foundTrueFirst && !cachedFirstPrompt) {
        this.setFirstPromptCached(agentId, firstPrompt);
      }

      const output: AgentDetailOutput = {
        ok: true,
        firstPrompt,
        lastPrompt: lastPrompt && lastPrompt !== firstPrompt ? lastPrompt : null,
        lastReply,
        turnCount,
        recentTools: recentTools.slice(-6).reverse(),
        error: null,
      };
      // Only write cache if no newer request for this agent superseded this flight.
      if (this.latestReqSeq.get(agentId) === seq) {
        this.setCached(agentId, activityKey, output);
      }
      return output;
    } catch (err) {
      return {
        ok: false,
        firstPrompt: null,
        lastPrompt: null,
        lastReply: null,
        turnCount: 0,
        recentTools: [],
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  clear(): void {
    this.cache.clear();
    this.firstPromptCache.clear();
    this.inFlight.clear();
    this.latestReqSeq.clear();
  }
}
