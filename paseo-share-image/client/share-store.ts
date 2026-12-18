import type { PluginTheme } from "@getpaseo/plugin";
import type { PluginClientContext } from "@getpaseo/plugin/client";
import type { ToastApi } from "@getpaseo/plugin/client/ui";
import {
  DEFAULT_SHARE_IMAGE_SETTINGS,
  type ShareImageSettingsValues,
} from "../shared/contracts";
import type { TurnTargetHint } from "./turn-matcher";
import {
  isElementVisibleInDom,
  isWorkspaceDeckVisibleInDom,
  showCenterWebToast,
} from "./web";

export interface ShareAgentHint {
  readonly title?: string | null;
  readonly provider?: string | null;
  readonly model?: string | null;
}

export interface WorkspaceAgentSummary {
  readonly id: string;
  readonly workspaceId: string;
  readonly title: string | null;
  readonly provider: string;
  readonly model: string | null;
  readonly updatedAtMs: number;
}

export interface PendingToast {
  readonly id: number;
  readonly message: string;
  readonly variant: "success" | "error" | "info";
}

export interface ShareModalSnapshot {
  readonly open: boolean;
  readonly agentId: string | null;
  readonly workspaceId: string | null;
  readonly hint: ShareAgentHint | null;
  readonly targetTurn: TurnTargetHint | null;
  readonly requestSeq: number;
  readonly primaryHostId: symbol | null;
  readonly pendingToast: PendingToast | null;
}

interface RegisteredHost {
  readonly id: symbol;
  agentId: string | null;
  workspaceId: string | null;
  readonly persistent: boolean;
  readonly visible: boolean;
  lastActiveSeq: number;
}

const REOPEN_GUARD_MS = 180;
const FALLBACK_WATCHDOG_MS = 450;
const PENDING_TOAST_TTL_MS = 5_000;
const ACTIVE_AGENT_FALLBACK_LIMIT = 100;
const WORKSPACE_AGENT_FALLBACK_LIMIT = 20;
const WORKSPACE_FETCH_TTL_MS = 10_000;
const MAX_WORKSPACE_FETCH_CACHE = 50;
const MAX_KNOWN_AGENTS = 250;
export const FALLBACK_SCREEN_ID = "share-image";

function parseIsoMs(iso?: string | null): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? 0 : ms;
}

function makeSynthesizedAgentSummary(
  id: string,
  workspaceId?: string | null,
): WorkspaceAgentSummary {
  return {
    id,
    workspaceId: workspaceId ?? "",
    title: null,
    provider: "assistant",
    model: null,
    updatedAtMs: 0,
  };
}

export const INACTIVE_MODAL_SNAPSHOT: ShareModalSnapshot = Object.freeze({
  open: false,
  agentId: null,
  workspaceId: null,
  hint: null,
  targetTurn: null,
  requestSeq: 0,
  primaryHostId: null,
  pendingToast: null,
});

/**
 * Coordinates a single Modal instance across all mounted plugin triggers
 * (header menu, per-turn footer actions, optional composer pill, slash commands, Command Center) with:
 * - Stable primaryHostId so an already-mounted <Modal> transitions open: false -> true
 * - Zero deadlock if a host unmounts mid-open
 * - Automatic fallback to a registered Plugin Screen if no modal host is mounted
 *   (e.g. narrow window overflow menu or mobile)
 * - Toast relay for triggers outside React surfaces (header menu / turn footer / slash commands)
 */
export class ShareModalStore {
  readonly client: PluginClientContext;
  private state: ShareModalSnapshot = {
    open: false,
    agentId: null,
    workspaceId: null,
    hint: null,
    targetTurn: null,
    requestSeq: 0,
    primaryHostId: null,
    pendingToast: null,
  };
  private settings: ShareImageSettingsValues = DEFAULT_SHARE_IMAGE_SETTINGS;
  private theme: PluginTheme | null = null;
  private readonly listeners = new Set<() => void>();
  private readonly themeListeners = new Set<() => void>();
  private readonly hosts: RegisteredHost[] = [];
  private readonly workspaceAgents = new Map<string, WorkspaceAgentSummary[]>();
  private readonly agentsById = new Map<string, WorkspaceAgentSummary>();
  private readonly activeAgentByWorkspace = new Map<string, string>();
  private readonly visibleAgentsByWorkspace = new Map<string, Map<string, number>>();
  private readonly visibleAgentWorkspace = new Map<string, string>();
  private visibleAgentSeq = 0;
  private lastActiveAgentId: string | null = null;
  private lastActiveWorkspaceId: string | null = null;
  private fallbackTargetTurn: { agentId: string; targetTurn: TurnTargetHint | null } | null = null;
  private fallbackSeq = 0;

  private lastClosedAtMs = 0;
  private confirmedOpenSeq = 0;
  private confirmedOpenHostId: symbol | null = null;
  private confirmedModalElementId: string | null = null;
  private watchdogTimer: ReturnType<typeof setTimeout> | null = null;
  private deferredOpenTimer: ReturnType<typeof setTimeout> | null = null;
  private toastExpireTimer: ReturnType<typeof setTimeout> | null = null;
  private toastSeq = 0;
  private fallbackFetchPromise: Promise<void> | null = null;
  private hasLoadedActiveAgents = false;
  private readonly workspaceFetchInFlight = new Map<string, Promise<void>>();
  private readonly workspaceFetchTimestamps = new Map<string, number>();
  private readonly fallbackToasts = new Map<symbol, ToastApi>();
  private focusedHostId: symbol | null = null;
  private hostActivitySeq = 0;
  private disposed = false;

  constructor(client: PluginClientContext) {
    this.client = client;
  }

  getSnapshot = (): ShareModalSnapshot => this.state;

  getHostSnapshot(hostId: symbol): ShareModalSnapshot {
    if (this.state.primaryHostId !== hostId) {
      return INACTIVE_MODAL_SNAPSHOT;
    }
    return this.state;
  }

  getSettings = (): ShareImageSettingsValues => this.settings;

  updateSettings(next: ShareImageSettingsValues): void {
    if (this.disposed) return;
    this.settings = next;
    this.emit();
  }

  getTheme = (): PluginTheme | null => this.theme;

  updateTheme(next: PluginTheme): void {
    if (this.disposed) return;
    const prev = this.theme;
    if (
      prev &&
      prev.colors.surface0 === next.colors.surface0 &&
      prev.colors.surface1 === next.colors.surface1 &&
      prev.colors.surface2 === next.colors.surface2 &&
      prev.colors.foreground === next.colors.foreground &&
      prev.colors.foregroundMuted === next.colors.foregroundMuted &&
      prev.colors.accent === next.colors.accent &&
      prev.colors.statusSuccess === next.colors.statusSuccess &&
      prev.colors.statusWarning === next.colors.statusWarning &&
      prev.colors.statusDanger === next.colors.statusDanger &&
      prev.colors.border === next.colors.border
    ) {
      return;
    }
    this.theme = next;
    for (const listener of this.themeListeners) {
      listener();
    }
  }

  subscribeTheme = (listener: () => void): (() => void) => {
    if (this.disposed) return () => undefined;
    this.themeListeners.add(listener);
    return () => {
      this.themeListeners.delete(listener);
    };
  };

  markActiveAgent(agentId: string, workspaceId?: string | null): void {
    if (this.disposed || !agentId) return;
    this.lastActiveAgentId = agentId;
    const wsId = workspaceId ?? this.agentsById.get(agentId)?.workspaceId ?? null;
    if (wsId) {
      this.lastActiveWorkspaceId = wsId;
      this.activeAgentByWorkspace.set(wsId, agentId);
    }
    this.syncPrimaryHostWhileClosed();
  }

  /**
   * Registers a currently visible agent tab mounted via `addComposerPillItem`.
   * Authoritatively tracks which agent(s) are visible in each workspace and cleans up on unmount.
   */
  registerVisibleAgent(agentId: string, workspaceId?: string | null): () => void {
    if (this.disposed || !agentId) return () => undefined;
    const wsId = workspaceId?.trim() || this.agentsById.get(agentId)?.workspaceId || "";
    this.visibleAgentSeq += 1;
    const seq = this.visibleAgentSeq;
    if (wsId) {
      let bucket = this.visibleAgentsByWorkspace.get(wsId);
      if (!bucket) {
        bucket = new Map<string, number>();
        this.visibleAgentsByWorkspace.set(wsId, bucket);
      }
      bucket.set(agentId, seq);
      this.visibleAgentWorkspace.set(agentId, wsId);
    }
    this.markActiveAgent(agentId, wsId || null);

    return () => {
      if (this.disposed) return;
      if (wsId) {
        const bucket = this.visibleAgentsByWorkspace.get(wsId);
        if (bucket && bucket.get(agentId) === seq) {
          bucket.delete(agentId);
          if (bucket.size === 0) {
            this.visibleAgentsByWorkspace.delete(wsId);
            if (this.visibleAgentWorkspace.get(agentId) === wsId) {
              this.visibleAgentWorkspace.delete(agentId);
            }
          } else if (this.activeAgentByWorkspace.get(wsId) === agentId) {
            const nextVisible = this.pickMostRecentVisibleAgent(wsId);
            if (nextVisible) {
              this.activeAgentByWorkspace.set(wsId, nextVisible);
              if (this.lastActiveAgentId === agentId) {
                this.lastActiveAgentId = nextVisible;
              }
            }
          }
        }
      }
    };
  }

  private pickMostRecentVisibleAgent(workspaceId: string): string | null {
    const bucket = this.visibleAgentsByWorkspace.get(workspaceId);
    if (!bucket || bucket.size === 0) return null;
    let bestId: string | null = null;
    let bestSeq = -1;
    for (const [id, seq] of bucket.entries()) {
      if (seq > bestSeq) {
        bestSeq = seq;
        bestId = id;
      }
    }
    return bestId;
  }

  private isVisibleAgent(agentId: string, workspaceId?: string | null): boolean {
    const wsId = workspaceId?.trim() || null;
    if (wsId) {
      return this.visibleAgentsByWorkspace.get(wsId)?.has(agentId) === true;
    }
    return this.visibleAgentWorkspace.has(agentId);
  }

  markActiveWorkspace(workspaceId: string): void {
    if (this.disposed || !workspaceId) return;
    this.lastActiveWorkspaceId = workspaceId;
    this.syncPrimaryHostWhileClosed();
  }

  markHostActive(
    hostId: symbol,
    context?: {
      agentId?: string | null;
      workspaceId?: string | null;
      focused?: boolean;
    },
  ): void {
    if (this.disposed) return;
    if (context?.focused === false && this.focusedHostId === hostId) {
      this.focusedHostId = null;
    }
    const host = this.hosts.find((h) => h.id === hostId);
    if (!host) return;

    if (context?.agentId !== undefined && context.agentId !== null) {
      host.agentId = context.agentId;
    }
    if (context?.workspaceId !== undefined && context.workspaceId !== null) {
      host.workspaceId = context.workspaceId;
    }
    if (context?.focused === true) {
      this.hostActivitySeq += 1;
      host.lastActiveSeq = this.hostActivitySeq;
      this.focusedHostId = hostId;
      const hostToast = this.fallbackToasts.get(hostId);
      if (hostToast) {
        this.fallbackToasts.delete(hostId);
        this.fallbackToasts.set(hostId, hostToast);
      }
      if (!this.state.open && this.state.primaryHostId !== hostId) {
        this.state = {
          ...this.state,
          primaryHostId: hostId,
        };
        this.emit();
      }
      return;
    }
    this.syncPrimaryHostWhileClosed();
  }

  private syncPrimaryHostWhileClosed(): void {
    if (this.disposed || this.state.open) return;
    const nextPrimary = this.pickLiveHost(null, null);
    if (nextPrimary !== this.state.primaryHostId) {
      this.state = {
        ...this.state,
        primaryHostId: nextPrimary,
      };
      this.emit();
    }
  }

  /**
   * On-demand workspace-scoped lookup for historical, closed, archived, or uncached workspaces.
   * Uses bounded in-flight deduplication and short TTL caching (zero polling or eager startup work).
   */
  async ensureWorkspaceAgentsLoaded(workspaceId: string): Promise<void> {
    const wsId = workspaceId.trim();
    if (this.disposed || !wsId) return;
    const inFlight = this.workspaceFetchInFlight.get(wsId);
    if (inFlight) {
      await inFlight;
      return;
    }
    const lastFetched = this.workspaceFetchTimestamps.get(wsId) ?? 0;
    if (
      lastFetched > 0 &&
      Date.now() - lastFetched < WORKSPACE_FETCH_TTL_MS &&
      (this.workspaceAgents.get(wsId)?.length ?? 0) > 0
    ) {
      return;
    }

    const task = (async () => {
      try {
        const result = await this.client.paseo.agents.list({
          filter: {
            workspaceId: wsId,
            includeArchived: true,
            excludeSubagents: true,
          },
          page: { limit: WORKSPACE_AGENT_FALLBACK_LIMIT },
        });
        if (this.disposed) return;
        this.workspaceFetchTimestamps.delete(wsId);
        this.workspaceFetchTimestamps.set(wsId, Date.now());
        while (this.workspaceFetchTimestamps.size > MAX_WORKSPACE_FETCH_CACHE) {
          const oldest = this.workspaceFetchTimestamps.keys().next().value;
          if (oldest === undefined) break;
          this.workspaceFetchTimestamps.delete(oldest);
        }
        for (const entry of result.entries) {
          const agent = entry.agent;
          if (!agent || agent.background) continue;
          const effectiveWsId = agent.workspaceId || wsId;
          this.upsertKnownAgent({
            id: agent.id,
            workspaceId: effectiveWsId,
            title: agent.title ?? null,
            provider: agent.provider,
            model: agent.model ?? null,
            updatedAtMs: Math.max(parseIsoMs(agent.lastUserMessageAt), parseIsoMs(agent.updatedAt)),
          });
        }
      } catch {
        // Ignore if daemon is temporarily unavailable.
      }
    })().finally(() => {
      if (this.workspaceFetchInFlight.get(wsId) === task) {
        this.workspaceFetchInFlight.delete(wsId);
      }
    });

    this.workspaceFetchInFlight.set(wsId, task);
    await task;
  }

  /**
   * Rare on-demand single-page lookup used only when a trigger lacks authoritative
   * client-state context (never called eagerly at plugin startup).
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
          page: { limit: ACTIVE_AGENT_FALLBACK_LIMIT },
        });
        if (this.disposed) return;
        this.hasLoadedActiveAgents = true;
        for (const entry of result.entries) {
          const agent = entry.agent;
          if (!agent || agent.background || agent.archivedAt || !agent.workspaceId) continue;
          this.upsertKnownAgent({
            id: agent.id,
            workspaceId: agent.workspaceId,
            title: agent.title ?? null,
            provider: agent.provider,
            model: agent.model ?? null,
            updatedAtMs: Math.max(parseIsoMs(agent.lastUserMessageAt), parseIsoMs(agent.updatedAt)),
          });
        }
      } catch {
        // Ignore if daemon is temporarily unavailable.
      }
    })().finally(() => {
      if (this.fallbackFetchPromise === task) {
        this.fallbackFetchPromise = null;
      }
    });

    this.fallbackFetchPromise = task;
    await task;
  }

  private pruneKnownAgentsIfNeeded(): void {
    if (this.agentsById.size <= MAX_KNOWN_AGENTS) return;
    const candidates = [...this.agentsById.values()].sort((a, b) => a.updatedAtMs - b.updatedAtMs);
    const excess = this.agentsById.size - MAX_KNOWN_AGENTS;
    let removed = 0;
    for (const victim of candidates) {
      if (removed >= excess) break;
      if (
        victim.id === this.lastActiveAgentId ||
        this.visibleAgentWorkspace.has(victim.id) ||
        (victim.workspaceId && this.activeAgentByWorkspace.get(victim.workspaceId) === victim.id)
      ) {
        continue;
      }
      this.agentsById.delete(victim.id);
      if (victim.workspaceId) {
        const wsList = this.workspaceAgents.get(victim.workspaceId);
        if (wsList) {
          const filtered = wsList.filter((a) => a.id !== victim.id);
          if (filtered.length === 0) this.workspaceAgents.delete(victim.workspaceId);
          else this.workspaceAgents.set(victim.workspaceId, filtered);
        }
      }
      removed += 1;
    }
  }

  upsertKnownAgent(agent: WorkspaceAgentSummary): void {
    if (this.disposed || !agent.id) return;
    const prev = this.agentsById.get(agent.id);
    if (prev && prev.workspaceId && prev.workspaceId !== agent.workspaceId) {
      const oldList = this.workspaceAgents.get(prev.workspaceId);
      if (oldList) {
        const filtered = oldList.filter((a) => a.id !== agent.id);
        if (filtered.length === 0) this.workspaceAgents.delete(prev.workspaceId);
        else this.workspaceAgents.set(prev.workspaceId, filtered);
      }
    }
    this.agentsById.set(agent.id, agent);
    if (agent.workspaceId) {
      const current = this.workspaceAgents.get(agent.workspaceId) ?? [];
      const next = current.filter((a) => a.id !== agent.id);
      next.push(agent);
      next.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      this.workspaceAgents.set(agent.workspaceId, next);
    }
    this.pruneKnownAgentsIfNeeded();
  }

  getAgentsForWorkspace(workspaceId: string | null): readonly WorkspaceAgentSummary[] {
    if (!workspaceId || this.disposed) return [];
    return this.workspaceAgents.get(workspaceId) ?? [];
  }

  private resolveAgentFromWorkspaceLayout(
    workspaceId: string,
    options: {
      tabId?: string | null;
      domAgentId?: string | null;
      exactOnly?: boolean;
      focusedOnly?: boolean;
    } = {},
  ): WorkspaceAgentSummary | null {
    if (this.disposed || !workspaceId || typeof this.client.workspaceLayout !== "function") {
      return null;
    }
    try {
      const layout = this.client.workspaceLayout(workspaceId).get();
      if (!layout || !Array.isArray(layout.tabs) || layout.tabs.length === 0) {
        return null;
      }
      const extractAgentId = (tab: (typeof layout.tabs)[number] | undefined): string | null => {
        if (!tab || !tab.params) return null;
        const raw = tab.params.agentId;
        return typeof raw === "string" && raw.trim() ? raw.trim() : null;
      };
      const byId = new Map(layout.tabs.map((t) => [t.id, t]));
      const candidates: Array<string | null> = [];

      const tabId = options.tabId?.trim() || null;
      const domAgentId = options.domAgentId?.trim() || null;
      if (tabId) {
        candidates.push(extractAgentId(byId.get(tabId)));
      }
      if (domAgentId) {
        candidates.push(extractAgentId(byId.get(domAgentId)));
        const exactTab = layout.tabs.find((t) => extractAgentId(t) === domAgentId);
        if (exactTab) {
          candidates.push(domAgentId);
        }
      }

      if (!options.exactOnly) {
        if (layout.focusedTabId) {
          candidates.push(extractAgentId(byId.get(layout.focusedTabId)));
        }
        if (layout.focusedPaneId) {
          const focusedPane = layout.panes.find((p) => p.id === layout.focusedPaneId);
          if (focusedPane?.activeTabId) {
            candidates.push(extractAgentId(byId.get(focusedPane.activeTabId)));
          }
        }
        if (!options.focusedOnly) {
          for (const pane of layout.panes) {
            if (pane.kind === "main" && pane.activeTabId) {
              candidates.push(extractAgentId(byId.get(pane.activeTabId)));
            }
          }
          for (const tab of layout.tabs) {
            candidates.push(extractAgentId(tab));
          }
        }
      }

      for (const candidateId of candidates) {
        if (!candidateId) continue;
        const known = this.agentsById.get(candidateId);
        if (known && (!known.workspaceId || known.workspaceId === workspaceId)) {
          return known;
        }
        return makeSynthesizedAgentSummary(candidateId, workspaceId);
      }
    } catch {
      // Ignore if host does not know this workspace or workspaceLayout is unavailable.
    }
    return null;
  }

  resolveAgentTarget(input: {
    agentId?: string | null;
    agentIdExact?: boolean;
    tabId?: string | null;
    workspaceId?: string | null;
  }): WorkspaceAgentSummary | null {
    if (this.disposed) return null;

    const domAgentId = input.agentId?.trim() || null;
    const domTabId = input.tabId?.trim() || null;
    const explicitWsId = input.workspaceId?.trim() || null;

    // 1. If the DOM hint matches a verified known or currently visible agent, honor it first
    //    (preserves accurate split-pane targeting when clicking a non-focused pane's turn footer).
    if (domAgentId) {
      const known = this.agentsById.get(domAgentId);
      if (known && (!explicitWsId || !known.workspaceId || known.workspaceId === explicitWsId)) {
        return known;
      }
      if (this.isVisibleAgent(domAgentId, explicitWsId)) {
        return (
          known ??
          makeSynthesizedAgentSummary(
            domAgentId,
            explicitWsId ?? this.visibleAgentWorkspace.get(domAgentId),
          )
        );
      }
    }

    // 1b. Match the exact clicked tab ID against Paseo's live workspace layout (handles split panes
    //     with opaque layout tab IDs and historical/closed tabs before pills/focus hooks populate).
    if (explicitWsId && (domTabId || domAgentId)) {
      const exactLayoutHit = this.resolveAgentFromWorkspaceLayout(explicitWsId, {
        tabId: domTabId,
        domAgentId,
        exactOnly: true,
      });
      if (exactLayoutHit) {
        return exactLayoutHit;
      }
    }

    // 2. Prefer the authoritative focused composer host when it strictly belongs to this workspace.
    if (this.focusedHostId) {
      const focusedHost = this.hosts.find((h) => h.id === this.focusedHostId);
      const workspaceMatches = explicitWsId
        ? focusedHost?.workspaceId === explicitWsId
        : true;
      if (focusedHost?.agentId && workspaceMatches) {
        const known = this.agentsById.get(focusedHost.agentId);
        if (!known || !explicitWsId || !known.workspaceId || known.workspaceId === explicitWsId) {
          return (
            known ??
            makeSynthesizedAgentSummary(
              focusedHost.agentId,
              focusedHost.workspaceId ?? explicitWsId,
            )
          );
        }
      }
    }

    // 3. Prefer Paseo's live focused layout tab first so stale activeAgentByWorkspace never wins
    //    after switching tabs, then fall back to active / visible / any layout agent in this workspace.
    if (explicitWsId) {
      const focusedLayoutHit = this.resolveAgentFromWorkspaceLayout(explicitWsId, {
        tabId: domTabId,
        domAgentId,
        exactOnly: false,
        focusedOnly: true,
      });
      if (focusedLayoutHit) {
        return focusedLayoutHit;
      }
      const activeId = this.activeAgentByWorkspace.get(explicitWsId);
      if (activeId) {
        const active = this.agentsById.get(activeId);
        if (!active || !active.workspaceId || active.workspaceId === explicitWsId) {
          return active ?? makeSynthesizedAgentSummary(activeId, explicitWsId);
        }
      }
      const visibleId = this.pickMostRecentVisibleAgent(explicitWsId);
      if (visibleId) {
        return this.agentsById.get(visibleId) ?? makeSynthesizedAgentSummary(visibleId, explicitWsId);
      }
      const layoutFallback = this.resolveAgentFromWorkspaceLayout(explicitWsId, {
        tabId: domTabId,
        domAgentId,
        exactOnly: false,
      });
      if (layoutFallback) {
        return layoutFallback;
      }
      const wsList = this.workspaceAgents.get(explicitWsId);
      if (wsList && wsList.length > 0) {
        return wsList[0];
      }
    }

    // 4. Only fall back to global last-active workspace/agent when no explicit workspaceId was given
    //    (prevents clicking an uncached historical workspace from silently targeting another workspace).
    if (!explicitWsId) {
      if (this.lastActiveAgentId) {
        const last = this.agentsById.get(this.lastActiveAgentId);
        return (
          last ??
          makeSynthesizedAgentSummary(this.lastActiveAgentId, this.lastActiveWorkspaceId)
        );
      }

      if (this.lastActiveWorkspaceId) {
        const wsList = this.workspaceAgents.get(this.lastActiveWorkspaceId);
        if (wsList && wsList.length > 0) {
          return wsList[0];
        }
      }
    }

    // 5. Final fallback: only trust an unverified DOM agentId when it came from an explicit
    //    `workspace-tab-agent_` / `agent:` prefix so opaque layout tab IDs are never sent as agentId.
    if (domAgentId && input.agentIdExact) {
      return makeSynthesizedAgentSummary(domAgentId, explicitWsId);
    }

    return null;
  }

  private clearToastExpireTimer(): void {
    if (this.toastExpireTimer) {
      clearTimeout(this.toastExpireTimer);
      this.toastExpireTimer = null;
    }
  }

  private getLatestFallbackToast(): ToastApi | null {
    let latest: ToastApi | null = null;
    for (const toast of this.fallbackToasts.values()) {
      latest = toast;
    }
    return latest;
  }

  registerFallbackToast(toast: ToastApi, hostKey?: symbol): () => void {
    if (this.disposed) return () => undefined;
    const key = hostKey ?? Symbol("share-fallback-toast");
    this.fallbackToasts.delete(key);
    this.fallbackToasts.set(key, toast);
    return () => {
      if (this.fallbackToasts.get(key) === toast) {
        this.fallbackToasts.delete(key);
      }
    };
  }

  pushToast(message: string, variant: "success" | "error" | "info" = "info"): void {
    if (this.disposed) return;
    if (showCenterWebToast(message, { variant, theme: this.theme })) {
      return;
    }
    const fallbackToast = this.getLatestFallbackToast();
    if (!this.isHostRegistered(this.state.primaryHostId) && fallbackToast) {
      if (variant === "error") {
        fallbackToast.error(message);
      } else {
        fallbackToast.show(message, { variant });
      }
      return;
    }
    this.toastSeq += 1;
    const toastId = this.toastSeq;
    this.clearToastExpireTimer();
    this.state = {
      ...this.state,
      pendingToast: { id: toastId, message, variant },
    };
    this.toastExpireTimer = setTimeout(() => {
      this.toastExpireTimer = null;
      if (this.disposed) return;
      this.consumeToast(toastId);
    }, PENDING_TOAST_TTL_MS);
    this.emit();
  }

  consumeToast(id: number): void {
    if (this.disposed) return;
    if (this.state.pendingToast?.id !== id) return;
    this.clearToastExpireTimer();
    this.state = {
      ...this.state,
      pendingToast: null,
    };
    this.emit();
  }

  subscribe = (listener: () => void): (() => void) => {
    if (this.disposed) return () => undefined;
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  registerHost(
    hostId: symbol,
    context: {
      agentId?: string | null;
      workspaceId?: string | null;
      persistent?: boolean;
      visible?: boolean;
    },
  ): () => void {
    if (this.disposed) return () => undefined;
    const existingIdx = this.hosts.findIndex((h) => h.id === hostId);
    const prev = existingIdx >= 0 ? this.hosts[existingIdx] : null;
    if (existingIdx >= 0) {
      this.hosts.splice(existingIdx, 1);
    }
    this.hostActivitySeq += 1;
    const persistent = context.persistent ?? (context.agentId ?? null) === null;
    const visible = context.visible ?? false;
    this.hosts.unshift({
      id: hostId,
      agentId: context.agentId ?? prev?.agentId ?? null,
      workspaceId: context.workspaceId ?? prev?.workspaceId ?? null,
      persistent,
      visible,
      lastActiveSeq: this.hostActivitySeq,
    });

    // Keep <Modal> mount stable while open; when closed, prefer the currently active /
    // focused workspace host so releasing a hidden composer never unmounts an open modal.
    const currentPrimary = this.hosts.find((h) => h.id === this.state.primaryHostId);
    if (!currentPrimary) {
      this.state = {
        ...this.state,
        primaryHostId: hostId,
      };
      this.emit();
    } else if (!this.state.open) {
      this.syncPrimaryHostWhileClosed();
    }

    return () => {
      if (this.disposed) return;
      const idx = this.hosts.findIndex((h) => h.id === hostId);
      if (idx >= 0) {
        this.hosts.splice(idx, 1);
      }

      if (this.focusedHostId === hostId) {
        this.focusedHostId = null;
      }

      if (this.confirmedOpenHostId === hostId) {
        this.confirmedOpenHostId = null;
        this.confirmedModalElementId = null;
      }

      if (this.state.primaryHostId === hostId) {
        const replacement = this.pickLiveHost(this.state.agentId, this.state.workspaceId);
        if (this.state.open && !replacement) {
          // Host vanished while modal was open (e.g. window resized into overflow menu):
          // reset open so future clicks can never deadlock, and hand off to screen if unconfirmed.
          const wasUnconfirmed = this.confirmedOpenSeq !== this.state.requestSeq;
          const pendingAgent = this.state.agentId;
          const pendingWs = this.state.workspaceId;
          const pendingTargetTurn = this.state.targetTurn;
          this.clearWatchdog();
          this.state = {
            ...this.state,
            open: false,
            primaryHostId: null,
          };
          this.emit();
          if (wasUnconfirmed && pendingAgent) {
            this.openFallbackScreen(pendingAgent, pendingWs, pendingTargetTurn);
          }
          return;
        }

        this.state = {
          ...this.state,
          primaryHostId: replacement,
        };
        this.emit();
      }
    };
  }

  updateHostContext(
    hostId: symbol,
    context: { agentId?: string | null; workspaceId?: string | null },
  ): void {
    if (this.disposed) return;
    const host = this.hosts.find((h) => h.id === hostId);
    if (!host) return;
    let changed = false;
    if (context.agentId !== undefined && host.agentId !== context.agentId) {
      host.agentId = context.agentId;
      changed = true;
    }
    if (context.workspaceId !== undefined && host.workspaceId !== context.workspaceId) {
      host.workspaceId = context.workspaceId;
      changed = true;
    }
    if (changed) {
      this.hostActivitySeq += 1;
      host.lastActiveSeq = this.hostActivitySeq;
      this.syncPrimaryHostWhileClosed();
    }
  }

  confirmModalRendered(
    requestSeq: number,
    hostId: symbol,
    modalElementId: string | null = null,
  ): void {
    if (this.disposed) return;
    if (this.state.open && this.state.requestSeq === requestSeq) {
      this.confirmedOpenSeq = requestSeq;
      this.confirmedOpenHostId = hostId;
      this.confirmedModalElementId = modalElementId;
      this.clearWatchdog();
    }
  }

  private isHostRegistered(hostId: symbol | null): boolean {
    if (!hostId) return false;
    return this.hosts.some((h) => h.id === hostId);
  }

  private pickLiveHost(
    agentId?: string | null,
    workspaceId?: string | null,
    options: { allowHostSwitch?: boolean } = {},
  ): symbol | null {
    const currentPrimary = this.hosts.find((h) => h.id === this.state.primaryHostId);
    // Keep the currently mounted primary host stable while the modal is open.
    if (currentPrimary && this.state.open && !options.allowHostSwitch) {
      return currentPrimary.id;
    }
    if (this.hosts.length === 0) return null;

    const explicitAgent = agentId?.trim() || null;
    const explicitWs = workspaceId?.trim() || null;
    const deckVisCache = new Map<string, boolean | null>();
    const getDeckVis = (wsId: string | null): boolean | null => {
      if (!wsId) return null;
      if (deckVisCache.has(wsId)) return deckVisCache.get(wsId) ?? null;
      const vis = isWorkspaceDeckVisibleInDom(wsId);
      deckVisCache.set(wsId, vis);
      return vis;
    };

    let best: RegisteredHost | null = null;
    let bestScore = Number.NEGATIVE_INFINITY;

    for (const host of this.hosts) {
      let score = 0;
      const deckVis = getDeckVis(host.workspaceId);
      if (deckVis === true) {
        score += 200;
      } else if (deckVis === false) {
        score -= 200;
      }
      if (host.visible) {
        score += 100;
      }
      if (explicitAgent && host.agentId === explicitAgent) {
        score += 80;
      } else if (!explicitAgent && this.lastActiveAgentId && host.agentId === this.lastActiveAgentId) {
        score += 16;
      }
      if (explicitWs && host.workspaceId === explicitWs) {
        score += 40;
      } else if (!explicitWs && this.lastActiveWorkspaceId && host.workspaceId === this.lastActiveWorkspaceId) {
        score += 12;
      }
      if (host.id === this.focusedHostId && deckVis !== false) {
        score += 30;
      }
      if (host.persistent) {
        score += 4;
      }
      if (
        !best ||
        score > bestScore ||
        (score === bestScore && host.lastActiveSeq > best.lastActiveSeq)
      ) {
        best = host;
        bestScore = score;
      }
    }

    return best?.id ?? null;
  }

  private clearWatchdog(): void {
    if (this.watchdogTimer) {
      clearTimeout(this.watchdogTimer);
      this.watchdogTimer = null;
    }
  }

  getFallbackTargetTurn(agentId: string): TurnTargetHint | null {
    if (!this.fallbackTargetTurn || this.fallbackTargetTurn.agentId !== agentId) {
      return null;
    }
    return this.fallbackTargetTurn.targetTurn;
  }

  private openFallbackScreen(
    agentId: string,
    workspaceId?: string | null,
    targetTurn: TurnTargetHint | null = null,
  ): void {
    this.fallbackSeq += 1;
    this.fallbackTargetTurn = targetTurn ? { agentId, targetTurn } : null;
    const params: Record<string, string> = { agentId, seq: String(this.fallbackSeq) };
    if (workspaceId) params.workspaceId = workspaceId;
    try {
      this.client.openScreen({ screenId: FALLBACK_SCREEN_ID, params });
    } catch {
      // ignore if host does not support screen navigation
    }
  }

  openForAgent(
    agentId: string,
    workspaceId?: string | null,
    hint?: ShareAgentHint | null,
    options: { deferMs?: number; targetTurn?: TurnTargetHint | null } = {},
  ): void {
    if (this.disposed) return;
    const deferMs = options.deferMs ?? 0;
    const targetTurn = options.targetTurn ?? null;
    if (deferMs > 0) {
      if (this.deferredOpenTimer) {
        clearTimeout(this.deferredOpenTimer);
      }
      this.deferredOpenTimer = setTimeout(() => {
        this.deferredOpenTimer = null;
        if (this.disposed) return;
        this.openForAgentNow(agentId, workspaceId, hint, targetTurn);
      }, deferMs);
      return;
    }
    this.openForAgentNow(agentId, workspaceId, hint, targetTurn);
  }

  private openForAgentNow(
    agentId: string,
    workspaceId?: string | null,
    hint?: ShareAgentHint | null,
    targetTurn: TurnTargetHint | null = null,
  ): void {
    if (this.disposed) return;
    // Suppress only genuine portal-bubbled clicks while modal is visibly confirmed open
    // or within a short guard right after manual dismissal.
    if (
      this.state.open &&
      this.confirmedOpenSeq === this.state.requestSeq &&
      this.isHostRegistered(this.confirmedOpenHostId)
    ) {
      const stillVisible =
        !this.confirmedModalElementId || isElementVisibleInDom(this.confirmedModalElementId);
      if (stillVisible) {
        return;
      }
      // Self-heal if the previously confirmed modal vanished or became hidden without closing.
      this.confirmedOpenHostId = null;
      this.confirmedModalElementId = null;
    }
    if (Date.now() - this.lastClosedAtMs < REOPEN_GUARD_MS) {
      return;
    }

    const targetHost = this.pickLiveHost(agentId, workspaceId, { allowHostSwitch: true });
    if (!targetHost) {
      // No mounted header/pill icon host (e.g. mobile or narrow-window overflow menu):
      // open directly as a full Paseo screen so the user is never left hanging.
      this.openFallbackScreen(agentId, workspaceId, targetTurn);
      return;
    }

    const nextSeq = this.state.requestSeq + 1;
    this.clearWatchdog();
    this.confirmedModalElementId = null;
    this.state = {
      ...this.state,
      open: true,
      agentId,
      workspaceId: workspaceId ?? null,
      hint: hint ?? null,
      targetTurn,
      requestSeq: nextSeq,
      primaryHostId: targetHost,
    };
    this.emit();

    // Watchdog: if the host unmounts or fails to render visibly (e.g. hidden RetainedPanel
    // or collapsed overflow menu), reset state and fall back to opening the full screen.
    this.watchdogTimer = setTimeout(() => {
      this.watchdogTimer = null;
      if (this.disposed) return;
      if (this.state.open && this.state.requestSeq === nextSeq && this.confirmedOpenSeq !== nextSeq) {
        this.confirmedOpenHostId = null;
        this.confirmedModalElementId = null;
        this.state = {
          ...this.state,
          open: false,
        };
        this.emit();
        this.openFallbackScreen(agentId, workspaceId, targetTurn);
      }
    }, FALLBACK_WATCHDOG_MS);
  }

  close(expectedSeq?: number): void {
    if (this.disposed) return;
    if (!this.state.open) return;
    if (expectedSeq !== undefined && this.state.requestSeq !== expectedSeq) return;
    this.clearWatchdog();
    this.lastClosedAtMs = Date.now();
    this.confirmedOpenHostId = null;
    this.confirmedModalElementId = null;
    this.state = {
      ...this.state,
      open: false,
    };
    this.emit();
  }

  dispose(): void {
    this.disposed = true;
    this.clearWatchdog();
    this.clearToastExpireTimer();
    if (this.deferredOpenTimer) {
      clearTimeout(this.deferredOpenTimer);
      this.deferredOpenTimer = null;
    }
    this.fallbackFetchPromise = null;
    this.workspaceFetchInFlight.clear();
    this.workspaceFetchTimestamps.clear();
    this.confirmedOpenHostId = null;
    this.confirmedModalElementId = null;
    this.fallbackToasts.clear();
    this.focusedHostId = null;
    this.listeners.clear();
    this.themeListeners.clear();
    this.hosts.length = 0;
    this.workspaceAgents.clear();
    this.agentsById.clear();
    this.activeAgentByWorkspace.clear();
    this.visibleAgentsByWorkspace.clear();
    this.visibleAgentWorkspace.clear();
    this.lastActiveAgentId = null;
    this.lastActiveWorkspaceId = null;
    this.fallbackTargetTurn = null;
    this.theme = null;
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }
}
