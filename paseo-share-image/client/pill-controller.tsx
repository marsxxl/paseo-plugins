import type {
  PluginButtonIconProps,
  PluginButtonRegistration,
  PluginClientContext,
} from "@getpaseo/plugin/client";
import { Icon } from "@getpaseo/plugin/client/ui";
import { ShareModalHost } from "./share-modal";
import type { ShareModalStore, WorkspaceAgentSummary } from "./share-store";

type AgentListResult = Awaited<ReturnType<PluginClientContext["paseo"]["agents"]["list"]>>;
type AgentListEntry = AgentListResult["entries"][number];
type AgentRecord = AgentListEntry["agent"];
type AgentListSubscription = NonNullable<AgentListResult["subscription"]>;

interface PillRecord {
  workspaceId: string;
  registration: PluginButtonRegistration;
}

const ACTIVE_AGENT_PAGE_LIMIT = 100;
const MAX_ACTIVE_AGENT_PAGES = 2;
const WORKSPACE_PUSH_THROTTLE_MS = 150;

function fnv1aHash36(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

/**
 * Paseo plugin button IDs must match lowercase [a-z0-9-] (underscores like `wks_...` throw!).
 * Appends a short FNV-1a base36 suffix so distinct raw IDs never collide after sanitization.
 */
function sanitizeButtonId(raw: string): string {
  const slug = raw
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48)
    .replace(/-$/g, "");
  const hash = fnv1aHash36(raw);
  return slug ? `${slug}-${hash}` : hash;
}

function parseMs(iso?: string | null): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? 0 : ms;
}

function createSharePillIcon(store: ShareModalStore) {
  return function SharePillIcon(props: PluginButtonIconProps) {
    const agentId = props.context === "agent" ? props.agentId : null;
    const workspaceId = props.workspaceId;
    return (
      <>
        <Icon name="Image" size={props.size} color={props.color} />
        <ShareModalHost
          store={store}
          theme={props.theme}
          layout={props.layout}
          hostAgentId={agentId}
          hostWorkspaceId={workspaceId}
        />
      </>
    );
  };
}

/**
 * Passively tracks streamed agent updates and lazily loads active agents ONLY on demand
 * (when the optional Composer Pill is enabled in settings, or when a fallback lookup is needed),
 * avoiding eager multi-page agent listing at plugin startup.
 */
export class ShareTriggerController {
  private readonly client: PluginClientContext;
  private readonly store: ShareModalStore;
  private readonly PillIcon: ReturnType<typeof createSharePillIcon>;

  private readonly agents = new Map<string, WorkspaceAgentSummary>();
  private readonly agentsByWorkspace = new Map<string, Map<string, WorkspaceAgentSummary>>();
  private readonly topAgentIdByWorkspace = new Map<string, string>();
  private readonly dirtyWorkspaces = new Set<string>();
  private readonly pills = new Map<string, PillRecord>();

  private agentListSub: AgentListSubscription | null = null;
  private agentListObserverUnsub: (() => void) | null = null;
  private agentUpdateUnsub: (() => void) | null = null;
  private storeUnsub: (() => void) | null = null;
  private pushTimer: ReturnType<typeof setTimeout> | null = null;
  private fallbackFetchPromise: Promise<void> | null = null;
  private hasLoadedActiveAgents = false;
  private listLoadGen = 0;
  private lastShowComposerPill = false;
  private lastModalOpen = false;
  private disposed = false;

  constructor(client: PluginClientContext, store: ShareModalStore) {
    this.client = client;
    this.store = store;
    this.PillIcon = createSharePillIcon(store);
    this.lastShowComposerPill = store.getSettings().showComposerPill;
    this.lastModalOpen = store.getSnapshot().open;
  }

  start(): void {
    if (this.disposed) return;

    this.store.setBeforeReadWorkspaceAgentsHook(() => {
      if (!this.disposed && this.dirtyWorkspaces.size > 0) {
        this.flushDirtyWorkspaces();
      }
    });

    this.storeUnsub = this.store.subscribe(() => {
      if (this.disposed) return;
      const showPill = this.store.getSettings().showComposerPill;
      if (showPill !== this.lastShowComposerPill) {
        this.lastShowComposerPill = showPill;
        if (showPill) {
          this.syncAllComposerPills();
          void this.startPillSubscription();
        } else {
          this.stopPillSubscription();
          this.syncAllComposerPills();
        }
      }
      const isOpen = this.store.getSnapshot().open;
      if (isOpen && !this.lastModalOpen && this.dirtyWorkspaces.size > 0) {
        this.flushDirtyWorkspaces();
      }
      this.lastModalOpen = isOpen;
    });

    // Local SDK listener over already-arriving daemon updates (zero network RPC at startup).
    this.agentUpdateUnsub = this.client.paseo.agents.subscribe((update) => {
      if (this.disposed) return;
      if (update.kind === "remove") {
        this.removeAgent(update.agentId, true);
        return;
      }
      if (update.kind === "upsert" && update.agent) {
        this.upsertAgent(update.agent, true);
      }
    });

    if (this.lastShowComposerPill) {
      void this.startPillSubscription();
    }
  }

  /**
   * Rare on-demand single-page lookup used only when a trigger lacks both DOM agentId
   * and React client-state context. Never called eagerly at startup.
   */
  async ensureActiveAgentsLoadedOnce(): Promise<void> {
    if (this.disposed || this.hasLoadedActiveAgents) return;
    if (this.fallbackFetchPromise) {
      await this.fallbackFetchPromise;
      return;
    }

    const task = (async () => {
      try {
        const result = await this.client.paseo.agents.list({
          scope: "active",
          page: { limit: ACTIVE_AGENT_PAGE_LIMIT },
        });
        if (this.disposed) return;
        this.hasLoadedActiveAgents = true;
        for (const entry of result.entries) {
          if (entry.agent) {
            this.upsertAgent(entry.agent, false);
          }
        }
        this.pushAllWorkspaceAgents();
      } catch {
        // Ignore if daemon is temporarily unavailable
      }
    })().finally(() => {
      if (this.fallbackFetchPromise === task) {
        this.fallbackFetchPromise = null;
      }
    });

    this.fallbackFetchPromise = task;
    await task;
  }

  private stopPillSubscription(): void {
    this.listLoadGen += 1;
    this.agentListObserverUnsub?.();
    this.agentListObserverUnsub = null;
    if (this.agentListSub) {
      void this.agentListSub.release();
      this.agentListSub = null;
    }
  }

  private async startPillSubscription(): Promise<void> {
    if (this.disposed || !this.store.getSettings().showComposerPill) return;
    if (this.agentListSub) return;

    const loadGen = ++this.listLoadGen;
    try {
      const result = await this.client.paseo.agents.list({
        scope: "active",
        subscribe: {},
        page: { limit: ACTIVE_AGENT_PAGE_LIMIT },
      });
      if (
        this.disposed ||
        !this.store.getSettings().showComposerPill ||
        this.listLoadGen !== loadGen
      ) {
        void result.subscription.release();
        return;
      }

      this.agentListSub = result.subscription;
      const entries = await this.collectActiveAgentEntries(result, loadGen);
      if (this.disposed || this.listLoadGen !== loadGen) return;
      if (entries) {
        this.applyAgentEntries(entries);
      }

      this.agentListObserverUnsub = result.subscription.subscribe({
        snapshot: (next) => {
          if (this.disposed || !this.store.getSettings().showComposerPill) return;
          const snapGen = ++this.listLoadGen;
          void this.collectActiveAgentEntries(next, snapGen).then((allEntries) => {
            if (this.disposed || !allEntries || this.listLoadGen !== snapGen) return;
            this.applyAgentEntries(allEntries);
          });
        },
        update: () => {
          // Incremental updates flow through client.paseo.agents.subscribe
        },
      });
    } catch {
      if (this.disposed || !this.store.getSettings().showComposerPill) return;
      try {
        const result = await this.client.paseo.agents.list({
          scope: "active",
          page: { limit: ACTIVE_AGENT_PAGE_LIMIT },
        });
        if (this.disposed || this.listLoadGen !== loadGen) return;
        const entries = await this.collectActiveAgentEntries(result, loadGen);
        if (!this.disposed && entries && this.listLoadGen === loadGen) {
          this.applyAgentEntries(entries);
        }
      } catch {
        // Ignore if daemon is not yet connected
      }
    }
  }

  private async collectActiveAgentEntries(
    firstPage: AgentListResult,
    loadGen: number,
  ): Promise<AgentListEntry[] | null> {
    const allEntries = [...firstPage.entries];
    let pageInfo = firstPage.pageInfo;
    let pages = 1;

    while (pageInfo?.hasMore && pageInfo.nextCursor && pages < MAX_ACTIVE_AGENT_PAGES) {
      if (this.disposed || this.listLoadGen !== loadGen) return null;
      try {
        const nextPage = await this.client.paseo.agents.list({
          scope: "active",
          page: {
            limit: ACTIVE_AGENT_PAGE_LIMIT,
            cursor: pageInfo.nextCursor,
          },
        });
        if (this.disposed || this.listLoadGen !== loadGen) return null;
        if (nextPage.entries.length === 0) break;
        allEntries.push(...nextPage.entries);
        pageInfo = nextPage.pageInfo;
        pages += 1;
      } catch {
        break;
      }
    }

    return allEntries;
  }

  private clearPushTimer(): void {
    if (this.pushTimer) {
      clearTimeout(this.pushTimer);
      this.pushTimer = null;
    }
  }

  private scheduleWorkspacePush(): void {
    if (this.disposed || this.pushTimer) return;
    this.pushTimer = setTimeout(() => {
      this.pushTimer = null;
      if (this.disposed) return;
      this.flushDirtyWorkspaces();
    }, WORKSPACE_PUSH_THROTTLE_MS);
  }

  private flushDirtyWorkspaces(): void {
    this.clearPushTimer();
    if (this.disposed || this.dirtyWorkspaces.size === 0) return;

    for (const wsId of this.dirtyWorkspaces) {
      const bucket = this.agentsByWorkspace.get(wsId);
      if (!bucket || bucket.size === 0) {
        this.topAgentIdByWorkspace.delete(wsId);
        this.store.updateWorkspaceAgents(wsId, []);
        continue;
      }
      const sorted = [...bucket.values()].sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      this.topAgentIdByWorkspace.set(wsId, sorted[0].id);
      this.store.updateWorkspaceAgents(wsId, sorted);
    }
    this.dirtyWorkspaces.clear();
  }

  private removeFromWorkspaceBucket(workspaceId: string, agentId: string): void {
    const bucket = this.agentsByWorkspace.get(workspaceId);
    if (!bucket) return;
    bucket.delete(agentId);
    if (bucket.size === 0) {
      this.agentsByWorkspace.delete(workspaceId);
      this.topAgentIdByWorkspace.delete(workspaceId);
    }
  }

  private pushAllWorkspaceAgents(): void {
    this.clearPushTimer();
    this.dirtyWorkspaces.clear();
    this.topAgentIdByWorkspace.clear();
    const grouped = new Map<string, WorkspaceAgentSummary[]>();
    for (const [wsId, bucket] of this.agentsByWorkspace.entries()) {
      if (bucket.size === 0) continue;
      const sorted = [...bucket.values()].sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      this.topAgentIdByWorkspace.set(wsId, sorted[0].id);
      grouped.set(wsId, sorted);
    }
    this.store.setWorkspaceAgents(grouped);
  }

  private applyAgentEntries(entries: readonly AgentListEntry[]): void {
    this.hasLoadedActiveAgents = true;
    const activeIds = new Set<string>();

    for (const entry of entries) {
      const agent = entry.agent;
      if (!agent || agent.background || agent.archivedAt || !agent.workspaceId) continue;
      activeIds.add(agent.id);
      this.upsertAgent(agent, false);
    }

    for (const existingId of [...this.agents.keys()]) {
      if (!activeIds.has(existingId)) {
        this.removeAgent(existingId, false);
      }
    }

    this.pushAllWorkspaceAgents();
  }

  private upsertAgent(agent: AgentRecord, schedulePush: boolean): void {
    if (agent.background || agent.archivedAt || !agent.workspaceId) {
      this.removeAgent(agent.id, schedulePush);
      return;
    }

    const prev = this.agents.get(agent.id);
    const tracked: WorkspaceAgentSummary = {
      id: agent.id,
      workspaceId: agent.workspaceId,
      title: agent.title ?? null,
      provider: agent.provider,
      model: agent.model ?? null,
      updatedAtMs: Math.max(parseMs(agent.lastUserMessageAt), parseMs(agent.updatedAt)),
    };

    const movedWorkspace = prev !== undefined && prev.workspaceId !== tracked.workspaceId;
    if (movedWorkspace && prev) {
      this.removeFromWorkspaceBucket(prev.workspaceId, prev.id);
      this.dirtyWorkspaces.add(prev.workspaceId);
    }

    this.agents.set(agent.id, tracked);
    let bucket = this.agentsByWorkspace.get(tracked.workspaceId);
    if (!bucket) {
      bucket = new Map<string, WorkspaceAgentSummary>();
      this.agentsByWorkspace.set(tracked.workspaceId, bucket);
    }
    bucket.set(tracked.id, tracked);

    if (this.store.getSettings().showComposerPill) {
      this.ensureComposerPillForAgent(tracked);
    } else {
      this.removeComposerPill(agent.id);
    }

    if (schedulePush) {
      const listChanged =
        !prev ||
        movedWorkspace ||
        prev.title !== tracked.title ||
        prev.provider !== tracked.provider ||
        prev.model !== tracked.model;
      const orderMayChange =
        prev !== undefined &&
        prev.updatedAtMs !== tracked.updatedAtMs &&
        bucket.size > 1 &&
        (this.topAgentIdByWorkspace.get(tracked.workspaceId) !== tracked.id ||
          tracked.updatedAtMs < prev.updatedAtMs);

      if (listChanged || orderMayChange) {
        this.dirtyWorkspaces.add(tracked.workspaceId);
      }
      if (listChanged || movedWorkspace || (orderMayChange && this.store.getSnapshot().open)) {
        this.scheduleWorkspacePush();
      }
    }
  }

  private ensureComposerPillForAgent(tracked: WorkspaceAgentSummary): void {
    const existingPill = this.pills.get(tracked.id);
    if (existingPill && existingPill.workspaceId === tracked.workspaceId) {
      return;
    }
    existingPill?.registration.remove();
    const agentId = tracked.id;
    const workspaceId = tracked.workspaceId;
    try {
      const registration = this.client.addComposerPill({
        id: `share-image-pill-${sanitizeButtonId(agentId)}`,
        workspaceId,
        agentId,
        button: {
          title: "分享为图片",
          label: "分享图片",
          icon: this.PillIcon,
          behavior: {
            kind: "action",
            onPress: () => {
              if (this.disposed) return;
              const latest = this.agents.get(agentId);
              this.store.openForAgent(agentId, workspaceId, {
                title: latest?.title,
                provider: latest?.provider,
                model: latest?.model,
              });
            },
          },
        },
      });
      this.pills.set(agentId, {
        workspaceId,
        registration,
      });
    } catch {
      // Never break subscription callbacks if a host rejects a button ID
    }
  }

  private removeComposerPill(agentId: string): void {
    const pill = this.pills.get(agentId);
    if (pill) {
      pill.registration.remove();
      this.pills.delete(agentId);
    }
  }

  private syncAllComposerPills(): void {
    if (this.store.getSettings().showComposerPill) {
      for (const tracked of this.agents.values()) {
        this.ensureComposerPillForAgent(tracked);
      }
      return;
    }
    for (const pill of this.pills.values()) {
      pill.registration.remove();
    }
    this.pills.clear();
  }

  private removeAgent(agentId: string, schedulePush: boolean): void {
    const prev = this.agents.get(agentId);
    this.agents.delete(agentId);
    this.removeComposerPill(agentId);
    if (prev) {
      this.removeFromWorkspaceBucket(prev.workspaceId, agentId);
    }
    if (schedulePush && prev) {
      this.dirtyWorkspaces.add(prev.workspaceId);
      this.scheduleWorkspacePush();
    }
  }

  dispose(): void {
    this.disposed = true;
    this.stopPillSubscription();
    this.clearPushTimer();
    this.store.setBeforeReadWorkspaceAgentsHook(null);
    this.storeUnsub?.();
    this.storeUnsub = null;
    this.agentUpdateUnsub?.();
    this.agentUpdateUnsub = null;
    this.fallbackFetchPromise = null;
    for (const pill of this.pills.values()) {
      pill.registration.remove();
    }
    this.pills.clear();
    this.agents.clear();
    this.agentsByWorkspace.clear();
    this.topAgentIdByWorkspace.clear();
    this.dirtyWorkspaces.clear();
  }
}
