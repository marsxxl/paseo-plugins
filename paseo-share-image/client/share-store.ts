import type { PluginTheme } from "@getpaseo/plugin";
import type { PluginClientContext } from "@getpaseo/plugin/client";
import type { ToastApi } from "@getpaseo/plugin/client/ui";
import {
  DEFAULT_SHARE_IMAGE_SETTINGS,
  type ShareImageSettingsValues,
} from "../shared/contracts";
import type { TurnTargetHint } from "./turn-matcher";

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
  lastActiveSeq: number;
}

const REOPEN_GUARD_MS = 180;
const FALLBACK_WATCHDOG_MS = 180;
const PENDING_TOAST_TTL_MS = 5_000;
export const FALLBACK_SCREEN_ID = "share-image";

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
  private lastActiveAgentId: string | null = null;
  private lastActiveWorkspaceId: string | null = null;
  private fallbackTargetTurn: { agentId: string; targetTurn: TurnTargetHint | null } | null = null;
  private fallbackSeq = 0;

  private lastClosedAtMs = 0;
  private confirmedOpenSeq = 0;
  private confirmedOpenHostId: symbol | null = null;
  private watchdogTimer: ReturnType<typeof setTimeout> | null = null;
  private deferredOpenTimer: ReturnType<typeof setTimeout> | null = null;
  private toastExpireTimer: ReturnType<typeof setTimeout> | null = null;
  private toastSeq = 0;
  private onBeforeReadWorkspaceAgents: (() => void) | null = null;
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
      prev.colors.foreground === next.colors.foreground &&
      prev.colors.foregroundMuted === next.colors.foregroundMuted &&
      prev.colors.surface2 === next.colors.surface2 &&
      prev.colors.statusSuccess === next.colors.statusSuccess &&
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

  setBeforeReadWorkspaceAgentsHook(hook: (() => void) | null): void {
    if (this.disposed) return;
    this.onBeforeReadWorkspaceAgents = hook;
  }

  setWorkspaceAgents(agentsByWorkspace: Map<string, WorkspaceAgentSummary[]>): void {
    if (this.disposed) return;
    this.workspaceAgents.clear();
    this.agentsById.clear();
    for (const [wsId, list] of agentsByWorkspace.entries()) {
      this.workspaceAgents.set(wsId, list);
      for (const ag of list) {
        this.agentsById.set(ag.id, ag);
      }
    }
  }

  updateWorkspaceAgents(workspaceId: string, agents: WorkspaceAgentSummary[]): void {
    if (this.disposed) return;
    const previous = this.workspaceAgents.get(workspaceId);
    if (previous) {
      for (const oldAg of previous) {
        if (this.agentsById.get(oldAg.id)?.workspaceId === workspaceId) {
          this.agentsById.delete(oldAg.id);
        }
      }
    }
    if (agents.length === 0) {
      this.workspaceAgents.delete(workspaceId);
    } else {
      this.workspaceAgents.set(workspaceId, agents);
      for (const ag of agents) {
        this.agentsById.set(ag.id, ag);
      }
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
    if (!agent.workspaceId) return;
    const current = this.workspaceAgents.get(agent.workspaceId) ?? [];
    const next = current.filter((a) => a.id !== agent.id);
    next.push(agent);
    next.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
    this.workspaceAgents.set(agent.workspaceId, next);
  }

  getAgentsForWorkspace(workspaceId: string | null): readonly WorkspaceAgentSummary[] {
    if (!workspaceId || this.disposed) return [];
    this.onBeforeReadWorkspaceAgents?.();
    return this.workspaceAgents.get(workspaceId) ?? [];
  }

  resolveAgentTarget(input: {
    agentId?: string | null;
    workspaceId?: string | null;
  }): WorkspaceAgentSummary | null {
    if (this.disposed) return null;
    this.onBeforeReadWorkspaceAgents?.();

    const explicitAgentId = input.agentId?.trim() || null;
    const explicitWsId = input.workspaceId?.trim() || null;

    if (explicitAgentId) {
      const known = this.agentsById.get(explicitAgentId);
      if (known) return known;
      return {
        id: explicitAgentId,
        workspaceId: explicitWsId ?? "",
        title: null,
        provider: "assistant",
        model: null,
        updatedAtMs: 0,
      };
    }

    if (explicitWsId) {
      const activeId = this.activeAgentByWorkspace.get(explicitWsId);
      if (activeId) {
        const active = this.agentsById.get(activeId);
        if (active && active.workspaceId === explicitWsId) {
          return active;
        }
      }
      const wsList = this.workspaceAgents.get(explicitWsId);
      if (wsList && wsList.length > 0) {
        return wsList[0];
      }
    }

    if (this.lastActiveAgentId) {
      const last = this.agentsById.get(this.lastActiveAgentId);
      if (last) return last;
    }

    if (this.lastActiveWorkspaceId) {
      const wsList = this.workspaceAgents.get(this.lastActiveWorkspaceId);
      if (wsList && wsList.length > 0) {
        return wsList[0];
      }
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
    context: { agentId?: string | null; workspaceId?: string | null; persistent?: boolean },
  ): () => void {
    if (this.disposed) return () => undefined;
    const existingIdx = this.hosts.findIndex((h) => h.id === hostId);
    const prev = existingIdx >= 0 ? this.hosts[existingIdx] : null;
    if (existingIdx >= 0) {
      this.hosts.splice(existingIdx, 1);
    }
    this.hostActivitySeq += 1;
    const persistent = context.persistent ?? (context.agentId ?? null) === null;
    this.hosts.unshift({
      id: hostId,
      agentId: context.agentId ?? prev?.agentId ?? null,
      workspaceId: context.workspaceId ?? prev?.workspaceId ?? null,
      persistent,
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

  confirmModalRendered(requestSeq: number, hostId: symbol): void {
    if (this.disposed) return;
    if (this.state.open && this.state.requestSeq === requestSeq) {
      this.confirmedOpenSeq = requestSeq;
      this.confirmedOpenHostId = hostId;
      this.clearWatchdog();
    }
  }

  private isHostRegistered(hostId: symbol | null): boolean {
    if (!hostId) return false;
    return this.hosts.some((h) => h.id === hostId);
  }

  private pickLiveHost(agentId?: string | null, workspaceId?: string | null): symbol | null {
    const currentPrimary = this.hosts.find((h) => h.id === this.state.primaryHostId);
    // Keep the currently mounted primary host stable while the modal is open.
    if (currentPrimary && this.state.open) {
      return currentPrimary.id;
    }
    if (this.hosts.length === 0) return null;

    const explicitAgent = agentId?.trim() || null;
    const explicitWs = workspaceId?.trim() || null;
    let best: RegisteredHost | null = null;
    let bestScore = -1;

    for (const host of this.hosts) {
      let score = 0;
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
      if (host.id === this.focusedHostId) {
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
      return;
    }
    if (Date.now() - this.lastClosedAtMs < REOPEN_GUARD_MS) {
      return;
    }

    const targetHost = this.pickLiveHost(agentId, workspaceId);
    if (!targetHost) {
      // No mounted header/pill icon host (e.g. mobile or narrow-window overflow menu):
      // open directly as a full Paseo screen so the user is never left hanging.
      this.openFallbackScreen(agentId, workspaceId, targetTurn);
      return;
    }

    const nextSeq = this.state.requestSeq + 1;
    this.clearWatchdog();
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

    // Watchdog: if the host unmounts or fails to confirm mount (e.g. overflow menu closed),
    // automatically fall back to opening the full screen instead of silently failing.
    this.watchdogTimer = setTimeout(() => {
      this.watchdogTimer = null;
      if (this.disposed) return;
      if (this.state.open && this.state.requestSeq === nextSeq && this.confirmedOpenSeq !== nextSeq) {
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
    this.onBeforeReadWorkspaceAgents = null;
    this.fallbackToasts.clear();
    this.focusedHostId = null;
    this.listeners.clear();
    this.themeListeners.clear();
    this.hosts.length = 0;
    this.workspaceAgents.clear();
    this.agentsById.clear();
    this.activeAgentByWorkspace.clear();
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
