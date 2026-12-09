import type { PluginClientContext } from "@getpaseo/plugin/client";
import {
  type CindyUiSettings,
  DEFAULT_CINDY_UI_SETTINGS,
  MAX_FAVORITE_MODELS,
  type ModelFavorite,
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

export interface OptimisticAgentPatch {
  readonly provider?: string;
  readonly model?: string | null;
  readonly thinkingOptionId?: string | null;
}

const MAX_OPTIMISTIC_AGENT_PATCHES = 32;
const OPTIMISTIC_PATCH_TTL_MS = 2_500;

type SettingsPatchFn = (
  patch: Partial<CindyUiSettings> | ((current: CindyUiSettings) => Partial<CindyUiSettings>),
) => void;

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

/**
 * Lightweight, event-driven client runtime store for `paseo-cindy-ui`.
 *
 * Security & resource guarantees:
 * - Zero `listUsage()` / quota probes (strict Antigravity Safety Guard).
 * - Zero background `.send()` / `.run()` / `.create()` / `respondToPermission()` calls.
 * - Zero `setInterval` polling and zero redundant `agents.list` daemon subscriptions
 *   (visible tabs read live agent state directly via Paseo 0.20.3's `useAgent`).
 * - Bounded in-memory caches (`MAX_OPTIMISTIC_AGENT_PATCHES = 32`).
 */
export class CindyRuntimeStore {
  private readonly client: PluginClientContext;
  private settings: CindyUiSettings;
  private providers: readonly ProviderCatalogEntry[] = [];
  private modelIndexByProvider = new Map<string, ProviderModelInfo>();
  private modelIndexById = new Map<string, ProviderModelInfo>();
  private readonly optimisticAgentPatches = new Map<string, OptimisticAgentPatch>();
  private readonly optimisticTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private settingsListeners = new Set<() => void>();
  private providerListeners = new Set<() => void>();
  private agentListeners = new Set<(agentId: string) => void>();
  private settingsPatchers = new Set<SettingsPatchFn>();
  private pendingPatches: Array<
    Partial<CindyUiSettings> | ((current: CindyUiSettings) => Partial<CindyUiSettings>)
  > = [];

  private unsubProviders: (() => void) | null = null;
  private disposed = false;
  private started = false;
  private providerRefreshInFlight = false;
  private providerRefreshQueued = false;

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

    // 1. Subscribe to live provider updates synchronously (O(1)) so no event is missed during boot.
    try {
      this.unsubProviders = this.client.paseo.providers.subscribe(() => {
        void this.refreshProviders();
      });
    } catch {
      // Older or offline host; initial snapshot remains valid.
    }

    // 2. Defer initial provider catalog snapshot off synchronous `contribute(client)` turn
    //    so CindySidebarView and UI styles commit immediately with zero boot stall.
    void Promise.resolve().then(() => {
      if (this.disposed) return;
      void this.refreshProviders();
    });
  }

  dispose(): void {
    this.disposed = true;
    this.unsubProviders?.();
    this.unsubProviders = null;
    for (const timer of this.optimisticTimers.values()) {
      clearTimeout(timer);
    }
    this.optimisticTimers.clear();
    this.optimisticAgentPatches.clear();
    this.settingsPatchers.clear();
    this.pendingPatches = [];
    this.settingsListeners.clear();
    this.providerListeners.clear();
    this.agentListeners.clear();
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

  handoffSettingsPatches(
    patches: ReadonlyArray<
      Partial<CindyUiSettings> | ((current: CindyUiSettings) => Partial<CindyUiSettings>)
    >,
    sourcePatcher?: SettingsPatchFn,
  ): void {
    if (this.disposed || patches.length === 0) return;
    if (sourcePatcher) {
      this.settingsPatchers.delete(sourcePatcher);
    }
    const nextPatcher = this.getActiveSettingsPatcher();
    if (nextPatcher) {
      for (const patch of patches) {
        nextPatcher(patch);
      }
      return;
    }
    for (const patch of patches) {
      if (this.pendingPatches.length >= 16) break;
      this.pendingPatches.push(patch);
    }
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
   * Immediately mirror a user-initiated model/thinking switch into a short-lived optimistic
   * override so the declarative composer pill reflects the change on frame 0 without waiting
   * for daemon round-trip latency. Authoritative `useAgent` state reconciles or expires it.
   */
  applyOptimisticAgentPatch(agentId: string, patch: OptimisticAgentPatch): void {
    if (this.disposed || !agentId) return;
    const prev = this.optimisticAgentPatches.get(agentId);
    const next: OptimisticAgentPatch = {
      provider: patch.provider !== undefined ? patch.provider : prev?.provider,
      model: patch.model !== undefined ? patch.model : prev?.model,
      thinkingOptionId:
        patch.thinkingOptionId !== undefined ? patch.thinkingOptionId : prev?.thinkingOptionId,
    };
    const existingTimer = this.optimisticTimers.get(agentId);
    if (existingTimer) {
      clearTimeout(existingTimer);
    }
    if (
      !this.optimisticAgentPatches.has(agentId) &&
      this.optimisticAgentPatches.size >= MAX_OPTIMISTIC_AGENT_PATCHES
    ) {
      const oldestKey = this.optimisticAgentPatches.keys().next().value;
      if (oldestKey) {
        this.clearOptimisticAgentPatch(oldestKey);
      }
    }
    this.optimisticAgentPatches.set(agentId, next);
    const timer = setTimeout(() => {
      this.optimisticTimers.delete(agentId);
      if (this.optimisticAgentPatches.delete(agentId)) {
        this.emitAgent(agentId);
      }
    }, OPTIMISTIC_PATCH_TTL_MS);
    this.optimisticTimers.set(agentId, timer);
    this.emitAgent(agentId);
  }

  clearOptimisticAgentPatch(agentId: string): void {
    if (!agentId) return;
    const timer = this.optimisticTimers.get(agentId);
    if (timer) {
      clearTimeout(timer);
      this.optimisticTimers.delete(agentId);
    }
    if (this.optimisticAgentPatches.delete(agentId)) {
      this.emitAgent(agentId);
    }
  }

  getOptimisticAgentPatch(agentId: string): OptimisticAgentPatch | null {
    return this.optimisticAgentPatches.get(agentId) ?? null;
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
