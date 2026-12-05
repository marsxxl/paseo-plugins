import type { PluginClientContext } from "@getpaseo/plugin/client";
import {
  type CindyUiSettings,
  DEFAULT_CINDY_UI_SETTINGS,
  MAX_FAVORITE_MODELS,
  MAX_RECENT_MODELS,
  type ModelFavorite,
  type RecentModelEntry,
  makeFavoriteKey,
} from "../shared/settings";
import {
  applyHideNativeModelControls,
  readCachedHideNativeModelControls,
} from "./web";

export interface ProviderThinkingOptionInfo {
  readonly id: string;
  readonly label: string;
  readonly description?: string;
  readonly isDefault: boolean;
}

export interface ProviderModelInfo {
  readonly id: string;
  readonly label: string;
  readonly description?: string;
  readonly defaultThinkingOptionId: string | null;
  readonly thinkingOptions: readonly ProviderThinkingOptionInfo[];
}

export interface ProviderCatalogEntry {
  readonly provider: string;
  readonly label: string;
  readonly status: string;
  readonly iconSvg?: string;
  readonly models: readonly ProviderModelInfo[];
}

export interface TrackedAgentInfo {
  readonly id: string;
  readonly workspaceId: string;
  readonly provider: string;
  readonly model: string | null;
  readonly thinkingOptionId: string | null;
  readonly currentModeId: string | null;
  readonly status: string;
  readonly updatedAtMs: number;
}

const MAX_TRACKED_AGENTS = 250;

type SettingsPatchFn = (
  patch: Partial<CindyUiSettings> | ((current: CindyUiSettings) => Partial<CindyUiSettings>),
) => void;

function parseIsoMs(raw: unknown): number {
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  if (typeof raw !== "string" || !raw) return 0;
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? parsed : 0;
}

function normalizeProviderEntries(rawEntries: readonly unknown[]): ProviderCatalogEntry[] {
  const result: ProviderCatalogEntry[] = [];
  for (const item of rawEntries) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    if (rec.enabled === false) continue;
    const provider = typeof rec.provider === "string" ? rec.provider.trim() : "";
    if (!provider) continue;
    const label = typeof rec.label === "string" && rec.label.trim() ? rec.label.trim() : provider;
    const status = typeof rec.status === "string" ? rec.status : "unknown";
    const iconSvg = typeof rec.iconSvg === "string" && rec.iconSvg.length < 32_768 ? rec.iconSvg : undefined;
    const rawModels = Array.isArray(rec.models) ? rec.models : [];
    const models: ProviderModelInfo[] = [];
    for (const m of rawModels) {
      if (!m || typeof m !== "object") continue;
      const mRec = m as Record<string, unknown>;
      if (mRec.isSelectable === false) continue;
      const id = typeof mRec.id === "string" ? mRec.id.trim() : "";
      if (!id) continue;
      const mLabel = typeof mRec.label === "string" && mRec.label.trim() ? mRec.label.trim() : id;
      const description = typeof mRec.description === "string" && mRec.description.trim()
        ? mRec.description.trim()
        : undefined;
      const explicitDefaultThinkingId =
        typeof mRec.defaultThinkingOptionId === "string" && mRec.defaultThinkingOptionId.trim()
          ? mRec.defaultThinkingOptionId.trim()
          : null;
      const rawThinking = Array.isArray(mRec.thinkingOptions) ? mRec.thinkingOptions : [];
      const parsedOptions: Array<{
        id: string;
        label: string;
        description?: string;
        rawIsDefault: boolean;
      }> = [];
      let inferredDefaultThinkingId: string | null = null;
      for (const opt of rawThinking) {
        if (!opt || typeof opt !== "object") continue;
        const oRec = opt as Record<string, unknown>;
        const optId = typeof oRec.id === "string" ? oRec.id.trim() : "";
        if (!optId) continue;
        const optLabel =
          typeof oRec.label === "string" && oRec.label.trim() ? oRec.label.trim() : optId;
        const optDesc =
          typeof oRec.description === "string" && oRec.description.trim()
            ? oRec.description.trim()
            : undefined;
        const rawIsDefault = oRec.isDefault === true;
        if (rawIsDefault && inferredDefaultThinkingId === null) {
          inferredDefaultThinkingId = optId;
        }
        parsedOptions.push({
          id: optId,
          label: optLabel,
          description: optDesc,
          rawIsDefault,
        });
      }
      const defaultThinkingOptionId = explicitDefaultThinkingId ?? inferredDefaultThinkingId;
      const thinkingOptions: ProviderThinkingOptionInfo[] = parsedOptions.map((opt) => ({
        id: opt.id,
        label: opt.label,
        description: opt.description,
        isDefault:
          defaultThinkingOptionId !== null
            ? opt.id === defaultThinkingOptionId
            : opt.rawIsDefault,
      }));
      models.push({
        id,
        label: mLabel,
        description,
        defaultThinkingOptionId,
        thinkingOptions,
      });
    }
    result.push({ provider, label, status, iconSvg, models });
  }
  return result;
}

function extractAgentRecord(raw: unknown): TrackedAgentInfo | null {
  if (!raw || typeof raw !== "object") return null;
  const outer = raw as Record<string, unknown>;
  const rec =
    outer.agent && typeof outer.agent === "object"
      ? (outer.agent as Record<string, unknown>)
      : outer;
  if (rec.background === true) return null;
  if (typeof rec.archivedAt === "string" && rec.archivedAt.length > 0) return null;
  const id = typeof rec.id === "string" ? rec.id : "";
  const workspaceId = typeof rec.workspaceId === "string" ? rec.workspaceId : "";
  if (!id || !workspaceId) return null;
  const provider = typeof rec.provider === "string" ? rec.provider : "";
  const model = typeof rec.model === "string" && rec.model ? rec.model : null;
  const thinkingOptionId =
    typeof rec.thinkingOptionId === "string" && rec.thinkingOptionId.trim()
      ? rec.thinkingOptionId.trim()
      : typeof rec.effectiveThinkingOptionId === "string" && rec.effectiveThinkingOptionId.trim()
        ? rec.effectiveThinkingOptionId.trim()
        : null;
  const currentModeId =
    typeof rec.currentModeId === "string" && rec.currentModeId ? rec.currentModeId : null;
  const status = typeof rec.status === "string" ? rec.status : "idle";
  const updatedAtMs = Math.max(
    parseIsoMs(rec.lastActivityAt),
    parseIsoMs(rec.updatedAt),
    parseIsoMs(rec.createdAt),
  );
  return {
    id,
    workspaceId,
    provider,
    model,
    thinkingOptionId,
    currentModeId,
    status,
    updatedAtMs,
  };
}

/**
 * Lightweight, event-driven client runtime store for `paseo-cindy-ui`.
 *
 * Security & resource guarantees:
 * - Zero `listUsage()` / quota probes (strict Antigravity Safety Guard).
 * - Zero background `.send()` / `.run()` / `.create()` / `respondToPermission()` calls.
 * - Zero `setInterval` polling: driven purely by Paseo's push subscriptions.
 * - Bounded in-memory caches (`MAX_TRACKED_AGENTS = 250`).
 */
export class CindyRuntimeStore {
  private readonly client: PluginClientContext;
  private settings: CindyUiSettings;
  private providers: readonly ProviderCatalogEntry[] = [];
  private modelIndexByProvider = new Map<string, ProviderModelInfo>();
  private modelIndexById = new Map<string, ProviderModelInfo>();
  private readonly agents = new Map<string, TrackedAgentInfo>();
  private settingsListeners = new Set<() => void>();
  private providerListeners = new Set<() => void>();
  private agentListeners = new Set<(agentId: string) => void>();
  private settingsPatchers = new Set<SettingsPatchFn>();
  private pendingPatches: Array<
    Partial<CindyUiSettings> | ((current: CindyUiSettings) => Partial<CindyUiSettings>)
  > = [];

  private unsubProviders: (() => void) | null = null;
  private unsubAgentEvents: (() => void) | null = null;
  private unsubAgentListObserver: (() => void) | null = null;
  private agentListSub: { release(): unknown } | null = null;
  private disposed = false;
  private started = false;
  private providerRefreshInFlight = false;
  private providerRefreshQueued = false;
  private agentRefreshInFlight = false;
  private lastAgentRefreshAtMs = 0;
  private recentFlushTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingRecentEntry: RecentModelEntry | null = null;

  constructor(client: PluginClientContext) {
    this.client = client;
    const cachedHideNative = readCachedHideNativeModelControls(
      DEFAULT_CINDY_UI_SETTINGS.hideNativeModelControls,
    );
    this.settings = {
      ...DEFAULT_CINDY_UI_SETTINGS,
      hideNativeModelControls: cachedHideNative,
    };
    this.syncHideNativeCss(false);
  }

  start(): void {
    if (this.started || this.disposed) return;
    this.started = true;
    // Mark startup timestamp so composer mount self-heal doesn't duplicate the initial list call.
    this.lastAgentRefreshAtMs = Date.now();

    // 1. Subscribe to live updates synchronously (O(1)) so no event is missed during boot.
    try {
      this.unsubProviders = this.client.paseo.providers.subscribe(() => {
        void this.refreshProviders();
      });
    } catch {
      // Older or offline host; initial snapshot remains valid.
    }

    try {
      this.unsubAgentEvents = this.client.paseo.agents.subscribe((update) => {
        this.handleAgentEvent(update);
      });
    } catch {
      // Ignore if subscribe unavailable.
    }

    // 2. Defer initial snapshot RPC launches off synchronous `contribute(client)` turn
    //    so CindySidebarView and UI styles commit immediately with zero boot stall.
    void Promise.resolve().then(() => {
      if (this.disposed) return;
      void this.loadInitialAgents();
      void this.refreshProviders();
    });
  }

  dispose(): void {
    this.disposed = true;
    if (this.recentFlushTimer !== null) {
      clearTimeout(this.recentFlushTimer);
      this.recentFlushTimer = null;
    }
    this.pendingRecentEntry = null;
    this.unsubProviders?.();
    this.unsubProviders = null;
    this.unsubAgentEvents?.();
    this.unsubAgentEvents = null;
    this.unsubAgentListObserver?.();
    this.unsubAgentListObserver = null;
    if (this.agentListSub) {
      const sub = this.agentListSub;
      this.agentListSub = null;
      void Promise.resolve(sub.release()).catch(() => {});
    }
    this.settingsPatchers.clear();
    this.pendingPatches = [];
    this.settingsListeners.clear();
    this.providerListeners.clear();
    this.agentListeners.clear();
    this.agents.clear();
    this.modelIndexByProvider.clear();
    this.modelIndexById.clear();
  }

  private rebuildModelIndex(): void {
    const byProvider = new Map<string, ProviderModelInfo>();
    const byId = new Map<string, ProviderModelInfo>();
    for (const entry of this.providers) {
      const pNorm = entry.provider.toLowerCase();
      for (const model of entry.models) {
        const providerKey = `${pNorm}\0${model.id}`;
        if (!byProvider.has(providerKey)) {
          byProvider.set(providerKey, model);
        }
        if (!byId.has(model.id)) {
          byId.set(model.id, model);
        }
      }
    }
    this.modelIndexByProvider = byProvider;
    this.modelIndexById = byId;
  }

  private async refreshProviders(): Promise<void> {
    if (this.disposed) return;
    if (this.providerRefreshInFlight) {
      this.providerRefreshQueued = true;
      return;
    }
    this.providerRefreshInFlight = true;
    try {
      const snap = await this.client.paseo.providers.snapshot();
      if (this.disposed) return;
      const rawEntries = Array.isArray(snap?.entries) ? snap.entries : [];
      this.providers = normalizeProviderEntries(rawEntries);
      this.rebuildModelIndex();
      this.emitProviders();
    } catch {
      // Preserve last valid provider catalog on transient error.
    } finally {
      this.providerRefreshInFlight = false;
      if (this.providerRefreshQueued && !this.disposed) {
        this.providerRefreshQueued = false;
        void this.refreshProviders();
      }
    }
  }

  private async loadInitialAgents(): Promise<void> {
    if (this.disposed) return;
    this.agentRefreshInFlight = true;
    this.lastAgentRefreshAtMs = Date.now();
    try {
      // Subscribe to the full non-background agent list (including idle/closed-runtime open tabs)
      // so the daemon streams live additions, resumptions, and status changes without polling.
      const result = await this.client.paseo.agents.list({
        includeBackground: false,
        sort: [{ key: "updated_at", direction: "desc" }],
        page: { limit: 200 },
        subscribe: {},
      });
      if (this.disposed) {
        void Promise.resolve(result.subscription?.release()).catch(() => {});
        return;
      }
      this.agentListSub = result.subscription ?? null;
      // Non-destructive initial merge so agents created mid-flight via `agents.subscribe` are never wiped.
      this.applyAgentSnapshot(result, false);
      if (result.subscription) {
        this.unsubAgentListObserver = result.subscription.subscribe({
          snapshot: (snap) => {
            this.applyAgentSnapshot(snap, false);
          },
          update: (upd) => {
            this.handleAgentEvent(upd);
          },
        });
      }
    } catch {
      // Incremental agent events & mount-triggered refresh will still hydrate active agents.
    } finally {
      this.agentRefreshInFlight = false;
    }
  }

  /**
   * Event-driven self-healing refresh triggered when an active agent composer mounts
   * (strictly throttled with a 2s cooldown and zero background polling).
   */
  refreshAgentsIfStale(): void {
    if (this.disposed || this.agentRefreshInFlight) return;
    const now = Date.now();
    if (now - this.lastAgentRefreshAtMs < 2_000) return;
    this.agentRefreshInFlight = true;
    this.lastAgentRefreshAtMs = now;
    void this.client.paseo.agents
      .list({
        includeBackground: false,
        sort: [{ key: "updated_at", direction: "desc" }],
        page: { limit: 200 },
      })
      .then((result) => {
        if (this.disposed) return;
        this.applyAgentSnapshot(result, false);
      })
      .catch(() => {
        // Keep tracked agents on transient read error.
      })
      .finally(() => {
        this.agentRefreshInFlight = false;
      });
  }

  private applyAgentSnapshot(payload: unknown, pruneMissing: boolean): void {
    if (this.disposed || !payload || typeof payload !== "object") return;
    const rec = payload as Record<string, unknown>;
    const list = Array.isArray(rec.entries)
      ? rec.entries
      : Array.isArray(rec.agents)
        ? rec.agents
        : Array.isArray(rec.items)
          ? rec.items
          : [];
    const seen = new Set<string>();
    for (const raw of list) {
      const info = extractAgentRecord(raw);
      if (!info) continue;
      seen.add(info.id);
      this.upsertAgent(info);
    }
    if (pruneMissing) {
      for (const existingId of Array.from(this.agents.keys())) {
        if (!seen.has(existingId)) {
          this.agents.delete(existingId);
          this.emitAgent(existingId);
        }
      }
    }
  }

  private handleAgentEvent(update: unknown): void {
    if (this.disposed || !update || typeof update !== "object") return;
    const rec = update as Record<string, unknown>;
    if (Array.isArray(rec.entries) || Array.isArray(rec.agents)) {
      this.applyAgentSnapshot(rec, false);
      return;
    }
    const kind =
      typeof rec.kind === "string"
        ? rec.kind
        : typeof rec.type === "string"
          ? rec.type
          : "";
    const agentObj = rec.agent ?? rec.snapshot ?? (typeof rec.id === "string" ? rec : null);
    const agentId =
      typeof rec.agentId === "string"
        ? rec.agentId
        : agentObj &&
            typeof agentObj === "object" &&
            typeof (agentObj as Record<string, unknown>).id === "string"
          ? ((agentObj as Record<string, unknown>).id as string)
          : "";

    if (
      kind === "remove" ||
      kind === "removed" ||
      kind === "deleted" ||
      kind === "archived"
    ) {
      if (agentId && this.agents.delete(agentId)) {
        this.emitAgent(agentId);
      }
      return;
    }

    if (agentObj) {
      const info = extractAgentRecord(agentObj);
      if (info) {
        this.upsertAgent(info);
      } else if (agentId && this.agents.delete(agentId)) {
        this.emitAgent(agentId);
      }
    }
  }

  private upsertAgent(info: TrackedAgentInfo): void {
    const prev = this.agents.get(info.id);
    if (
      prev &&
      prev.workspaceId === info.workspaceId &&
      prev.provider === info.provider &&
      prev.model === info.model &&
      prev.thinkingOptionId === info.thinkingOptionId &&
      prev.currentModeId === info.currentModeId &&
      prev.status === info.status
    ) {
      return;
    }
    this.agents.set(info.id, info);
    this.pruneAgentsIfNeeded();
    this.emitAgent(info.id);
  }

  private pruneAgentsIfNeeded(): void {
    if (this.agents.size <= MAX_TRACKED_AGENTS) return;
    const sorted = Array.from(this.agents.values()).sort((a, b) => a.updatedAtMs - b.updatedAtMs);
    const toDrop = this.agents.size - MAX_TRACKED_AGENTS;
    for (let i = 0; i < toDrop; i += 1) {
      const victim = sorted[i];
      if (!victim || victim.status === "running") continue;
      this.agents.delete(victim.id);
      this.emitAgent(victim.id);
    }
  }

  // --- Settings Bridge (syncs React `useSettings(cindyUiSettings)` with non-React controllers) ---

  private getActiveSettingsPatcher(): SettingsPatchFn | null {
    let latest: SettingsPatchFn | null = null;
    for (const fn of this.settingsPatchers) {
      latest = fn;
    }
    return latest;
  }

  registerSettingsPatcher(patcher: SettingsPatchFn): () => void {
    this.settingsPatchers.delete(patcher);
    this.settingsPatchers.add(patcher);
    if (this.pendingPatches.length > 0) {
      const queued = this.pendingPatches.splice(0, this.pendingPatches.length);
      for (const patch of queued) {
        patcher(patch);
      }
    }
    return () => {
      this.settingsPatchers.delete(patcher);
    };
  }

  ingestSettingsSnapshot(next: CindyUiSettings): void {
    this.settings = next;
    this.syncHideNativeCss();
    this.emitSettings();
  }

  patchSettings(
    patch: Partial<CindyUiSettings> | ((current: CindyUiSettings) => Partial<CindyUiSettings>),
  ): void {
    const delta = typeof patch === "function" ? patch(this.settings) : patch;
    this.settings = { ...this.settings, ...delta };
    this.syncHideNativeCss();
    this.emitSettings();

    const activePatcher = this.getActiveSettingsPatcher();
    if (activePatcher) {
      activePatcher(patch);
    } else if (this.pendingPatches.length < 16) {
      this.pendingPatches.push(patch);
    }
  }

  toggleHideNativeModelControls(): boolean {
    const next = !this.settings.hideNativeModelControls;
    this.patchSettings({ hideNativeModelControls: next });
    return next;
  }

  /**
   * Immediately mirror a user-initiated model/thinking switch into the cached agent snapshot
   * so the composer pill label and sidebar reflect the change on frame 0 without waiting
   * for daemon round-trip latency. Authoritative agent events reconcile cleanly afterward.
   */
  applyOptimisticAgentPatch(
    agentId: string,
    patch: Partial<Pick<TrackedAgentInfo, "provider" | "model" | "thinkingOptionId">>,
  ): void {
    if (this.disposed || !agentId) return;
    const prev = this.agents.get(agentId);
    if (!prev) return;
    const next: TrackedAgentInfo = {
      ...prev,
      provider: patch.provider !== undefined ? patch.provider : prev.provider,
      model: patch.model !== undefined ? patch.model : prev.model,
      thinkingOptionId:
        patch.thinkingOptionId !== undefined ? patch.thinkingOptionId : prev.thinkingOptionId,
      updatedAtMs: Date.now(),
    };
    if (
      next.provider === prev.provider &&
      next.model === prev.model &&
      next.thinkingOptionId === prev.thinkingOptionId
    ) {
      return;
    }
    this.agents.set(agentId, next);
    this.emitAgent(agentId);
  }

  recordRecentModel(provider: string, modelId: string, label: string): void {
    const key = makeFavoriteKey(provider, modelId);
    const first = this.settings.recentModels[0];
    if (first && makeFavoriteKey(first.provider, first.modelId) === key) {
      return;
    }
    // Debounce recent-model persistence so rapid model switching never triggers
    // redundant settings saves or whole-popover re-renders on the click frame.
    this.pendingRecentEntry = {
      provider,
      modelId,
      label,
      usedAt: Date.now(),
    };
    if (this.recentFlushTimer !== null) {
      clearTimeout(this.recentFlushTimer);
    }
    this.recentFlushTimer = setTimeout(() => {
      this.recentFlushTimer = null;
      const entry = this.pendingRecentEntry;
      this.pendingRecentEntry = null;
      if (this.disposed || !entry) return;
      const entryKey = makeFavoriteKey(entry.provider, entry.modelId);
      this.patchSettings((current) => {
        const filtered = current.recentModels.filter(
          (item) => makeFavoriteKey(item.provider, item.modelId) !== entryKey,
        );
        return {
          recentModels: [entry, ...filtered].slice(0, MAX_RECENT_MODELS),
        };
      });
    }, 600);
  }

  toggleFavoriteModel(input: {
    provider: string;
    modelId: string;
    label: string;
    thinkingOptionId: string | null;
    fastMode: boolean | null;
  }): boolean {
    const key = makeFavoriteKey(input.provider, input.modelId);
    const exists = this.settings.favorites.some((fav) => fav.key === key);
    if (exists) {
      this.patchSettings((current) => ({
        favorites: current.favorites.filter((fav) => fav.key !== key),
      }));
      return false;
    }
    const nextFav: ModelFavorite = {
      key,
      provider: input.provider,
      modelId: input.modelId,
      label: input.label,
      thinkingOptionId: input.thinkingOptionId,
      fastMode: input.fastMode,
      savedAt: Date.now(),
    };
    this.patchSettings((current) => ({
      favorites: [nextFav, ...current.favorites.filter((fav) => fav.key !== key)].slice(
        0,
        MAX_FAVORITE_MODELS,
      ),
    }));
    return true;
  }

  updateFavoritePreset(
    provider: string,
    modelId: string,
    patch: { thinkingOptionId?: string | null; fastMode?: boolean | null },
  ): void {
    const key = makeFavoriteKey(provider, modelId);
    if (!this.settings.favorites.some((fav) => fav.key === key)) return;
    this.patchSettings((current) => ({
      favorites: current.favorites.map((fav) => (fav.key === key ? { ...fav, ...patch } : fav)),
    }));
  }

  private syncHideNativeCss(persist = true): void {
    const shouldHide =
      this.settings.enableModelPicker && this.settings.hideNativeModelControls;
    applyHideNativeModelControls(shouldHide, persist);
  }

  // --- Read & Subscribe APIs ---

  getSettings = (): CindyUiSettings => this.settings;

  getProviders = (): readonly ProviderCatalogEntry[] => this.providers;

  getAgent(agentId: string): TrackedAgentInfo | null {
    return this.agents.get(agentId) ?? null;
  }

  getAllAgents(): readonly TrackedAgentInfo[] {
    return Array.from(this.agents.values());
  }

  findModelInfo(provider: string | null | undefined, modelId: string | null | undefined): ProviderModelInfo | null {
    if (!modelId) return null;
    const pNorm = (provider ?? "").toLowerCase();
    if (pNorm) {
      const exact = this.modelIndexByProvider.get(`${pNorm}\0${modelId}`);
      if (exact) return exact;
    }
    return this.modelIndexById.get(modelId) ?? null;
  }

  subscribeSettings = (listener: () => void): (() => void) => {
    this.settingsListeners.add(listener);
    return () => {
      this.settingsListeners.delete(listener);
    };
  };

  subscribeProviders = (listener: () => void): (() => void) => {
    this.providerListeners.add(listener);
    return () => {
      this.providerListeners.delete(listener);
    };
  };

  subscribeAgentChanges = (listener: (agentId: string) => void): (() => void) => {
    this.agentListeners.add(listener);
    return () => {
      this.agentListeners.delete(listener);
    };
  };

  private emitSettings(): void {
    for (const cb of Array.from(this.settingsListeners)) cb();
  }

  private emitProviders(): void {
    for (const cb of Array.from(this.providerListeners)) cb();
  }

  private emitAgent(agentId: string): void {
    for (const cb of Array.from(this.agentListeners)) cb(agentId);
  }
}
