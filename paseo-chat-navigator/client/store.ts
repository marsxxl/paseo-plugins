import { settingsRpc, type PluginTheme } from "@getpaseo/plugin";
import type { PluginClientContext } from "@getpaseo/plugin/client";
import { useToast, type ToastApi, type ToastVariant } from "@getpaseo/plugin/client/ui";
import { useMemo, useRef } from "react";
import {
  chatNavigatorSettings,
  ChatNavigatorSettingsSchema,
  DEFAULT_CHAT_NAVIGATOR_SETTINGS,
  NAVIGATOR_PANEL_ID,
  type ChatNavigatorSettingsValues,
  type ToolCompactionMode,
} from "../shared/contracts";
import { getCopy, resolveLocale, type NavigatorCopy, type ResolvedLocale } from "./i18n";
import { showCenterWebToast, type OutlineSnapshotHint, type OutlineTurnMatchHint } from "./web";

export function useCenterToast(theme?: PluginTheme | null): ToastApi {
  const nativeToast = useToast();
  const themeRef = useRef<PluginTheme | null>(theme ?? null);
  themeRef.current = theme ?? null;
  return useMemo<ToastApi>(
    () => ({
      show(message, options) {
        if (
          showCenterWebToast(message, {
            variant: options?.variant ?? "info",
            durationMs: options?.durationMs,
            theme: themeRef.current,
          })
        ) {
          return;
        }
        nativeToast.show(message, options);
      },
      error(message) {
        if (
          showCenterWebToast(message, {
            variant: "error",
            theme: themeRef.current,
          })
        ) {
          return;
        }
        nativeToast.error(message);
      },
    }),
    [nativeToast],
  );
}

type StrKey = string;

type PaseoClientApi = PluginClientContext["paseo"];
type PaseoWorkspaceListResult = Awaited<ReturnType<PaseoClientApi["workspaces"]["list"]>>;
type PaseoWorkspace = PaseoWorkspaceListResult["entries"][number];
type WorkspaceSubHandle = NonNullable<PaseoWorkspaceListResult["subscription"]>;
type PaseoWorkspaceUpdate = Parameters<Parameters<PaseoClientApi["workspaces"]["subscribe"]>[0]>[0];

export type NavigatorTab = "outline" | "bookmarks";

export type SettingsPatchInput =
  | Partial<ChatNavigatorSettingsValues>
  | ((current: ChatNavigatorSettingsValues) => Partial<ChatNavigatorSettingsValues>);

export interface SettingsSaveState {
  readonly saving: boolean;
  readonly saveError: string | null;
}

interface ToastRegistration {
  readonly toast: ToastApi;
}

const MAX_SETTINGS_CONFLICT_RETRIES = 2;
const MAX_TRACKED_OUTLINE_COUNTS = 20;

export class ChatNavigatorStore {
  private readonly client: PluginClientContext;
  private settings: ChatNavigatorSettingsValues = DEFAULT_CHAT_NAVIGATOR_SETTINGS;
  private settingsRevision: string | null = null;
  private settingsWriteQueue: Promise<void> = Promise.resolve();
  private pendingSettingsWriteCount = 0;
  private settingsSaveState: SettingsSaveState = { saving: false, saveError: null };

  private readonly settingsListeners = new Set<() => void>();
  private readonly settingsSaveStateListeners = new Set<() => void>();
  private readonly bookmarksListeners = new Set<() => void>();
  private readonly outlineFilterSeedListeners = new Set<() => void>();
  private readonly uiListeners = new Set<() => void>();
  private readonly visibleTurnListeners = new Set<() => void>();
  private readonly outlineMountListeners = new Set<() => void>();
  private readonly outlineSnapshotListeners = new Set<() => void>();
  private readonly workspacesListeners = new Set<() => void>();

  private readonly workspaces = new Map<string, PaseoWorkspace>();
  private workspaceListSub: WorkspaceSubHandle | null = null;
  private workspaceObserverUnsub: (() => void) | null = null;

  private readonly activeAgentByWorkspace = new Map<string, string>();
  private lastActiveWorkspaceId: string | null = null;
  private lastActiveAgentId: string | null = null;
  private preferredTab: NavigatorTab = "outline";
  private outlineFilterSeed = "";
  private outlineFilterSeedSeq = 0;
  private outlinePanelMountCount = 0;
  private visibleTurnIndex: number | null = null;
  private activeOutlineAgentId: string | null = null;
  private activeOutlineSnapshot: OutlineSnapshotHint | null = null;
  private activeOutlineSnapshotKey = "";
  private readonly outlineSnapshotsByAgent = new Map<string, OutlineSnapshotHint>();
  private readonly outlineTotalTurnsByAgent = new Map<string, { totalTurns: number; hasOlder: boolean }>();
  private uiRevision = 0;

  private readonly toastRegistrations = new Set<ToastRegistration>();
  private latestTheme: PluginTheme | null = null;

  private started = false;
  private disposed = false;

  constructor(client: PluginClientContext) {
    this.client = client;
  }

  getClient(): PluginClientContext {
    return this.client;
  }

  getSettings(): ChatNavigatorSettingsValues {
    return this.settings;
  }

  getSettingsRevision(): string | null {
    return this.settingsRevision;
  }

  hasPendingSettingsWrites(): boolean {
    return this.pendingSettingsWriteCount > 0;
  }

  getSettingsSaveState(): SettingsSaveState {
    return this.settingsSaveState;
  }

  getAppLocale(): string {
    return this.client.i18n.locale;
  }

  getLocale(): ResolvedLocale {
    return resolveLocale(this.settings.language, this.client.i18n.locale);
  }

  getCopy(): NavigatorCopy {
    return getCopy(this.getLocale());
  }

  getTheme(): PluginTheme | null {
    return this.latestTheme;
  }

  registerTheme(theme: PluginTheme): void {
    const prev = this.latestTheme?.colors;
    const next = theme.colors;
    if (
      prev &&
      prev.surface0 === next.surface0 &&
      prev.surface1 === next.surface1 &&
      prev.border === next.border &&
      prev.foreground === next.foreground &&
      prev.foregroundMuted === next.foregroundMuted &&
      prev.accent === next.accent &&
      prev.accentForeground === next.accentForeground
    ) {
      return;
    }
    this.latestTheme = theme;
    this.emitUi();
  }

  registerToast(toast: ToastApi): () => void {
    const token: ToastRegistration = { toast };
    this.toastRegistrations.add(token);
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.toastRegistrations.delete(token);
    };
  }

  private getActiveToast(): ToastApi | null {
    let latest: ToastApi | null = null;
    for (const reg of this.toastRegistrations) {
      latest = reg.toast;
    }
    return latest;
  }

  pushToast(message: string, variant: ToastVariant = "info"): void {
    if (showCenterWebToast(message, { variant, durationMs: 2400, theme: this.getTheme() })) {
      return;
    }
    const toast = this.getActiveToast();
    if (!toast) return;
    if (variant === "error") {
      toast.error(message);
    } else {
      toast.show(message, { variant, durationMs: 2400 });
    }
  }

  subscribeSettings(listener: () => void): () => void {
    this.settingsListeners.add(listener);
    return () => {
      this.settingsListeners.delete(listener);
    };
  }

  subscribeSettingsSaveState(listener: () => void): () => void {
    this.settingsSaveStateListeners.add(listener);
    return () => {
      this.settingsSaveStateListeners.delete(listener);
    };
  }

  subscribeBookmarks(listener: () => void): () => void {
    this.bookmarksListeners.add(listener);
    return () => {
      this.bookmarksListeners.delete(listener);
    };
  }

  subscribeOutlineFilterSeed(listener: () => void): () => void {
    this.outlineFilterSeedListeners.add(listener);
    return () => {
      this.outlineFilterSeedListeners.delete(listener);
    };
  }

  subscribeUi(listener: () => void): () => void {
    this.uiListeners.add(listener);
    return () => {
      this.uiListeners.delete(listener);
    };
  }

  subscribeVisibleTurn(listener: () => void): () => void {
    this.visibleTurnListeners.add(listener);
    return () => {
      this.visibleTurnListeners.delete(listener);
    };
  }

  subscribeOutlinePanelMount(listener: () => void): () => void {
    this.outlineMountListeners.add(listener);
    return () => {
      this.outlineMountListeners.delete(listener);
    };
  }

  subscribeOutlineSnapshot(listener: () => void): () => void {
    this.outlineSnapshotListeners.add(listener);
    return () => {
      this.outlineSnapshotListeners.delete(listener);
    };
  }

  subscribeWorkspaces(listener: () => void): () => void {
    this.workspacesListeners.add(listener);
    return () => {
      this.workspacesListeners.delete(listener);
    };
  }

  private emitSettings(): void {
    this.syncWorkspaceSubscription();
    for (const fn of this.settingsListeners) fn();
    this.emitUi();
  }

  private setSettingsSaveState(next: SettingsSaveState): void {
    if (
      this.settingsSaveState.saving === next.saving &&
      this.settingsSaveState.saveError === next.saveError
    ) {
      return;
    }
    this.settingsSaveState = next;
    for (const fn of this.settingsSaveStateListeners) fn();
  }

  private emitUi(): void {
    this.uiRevision += 1;
    for (const fn of this.uiListeners) fn();
  }

  private emitVisibleTurn(): void {
    for (const fn of this.visibleTurnListeners) fn();
  }

  private emitOutlineMount(): void {
    for (const fn of this.outlineMountListeners) fn();
  }

  private emitOutlineSnapshot(): void {
    for (const fn of this.outlineSnapshotListeners) fn();
  }

  private emitWorkspaces(): void {
    for (const fn of this.workspacesListeners) fn();
  }

  getUiRevision(): number {
    return this.uiRevision;
  }

  registerOutlinePanelMount(): () => void {
    const wasOpen = this.outlinePanelMountCount > 0;
    this.outlinePanelMountCount += 1;
    if (!wasOpen) {
      this.emitOutlineMount();
    }
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.outlinePanelMountCount = Math.max(0, this.outlinePanelMountCount - 1);
      if (this.outlinePanelMountCount === 0) {
        this.emitOutlineMount();
      }
    };
  }

  isOutlinePanelOpen(): boolean {
    return this.outlinePanelMountCount > 0;
  }

  setOutlineSnapshot(
    agentId: string,
    totalTurns: number,
    hasOlder: boolean,
    turns: readonly OutlineTurnMatchHint[],
  ): void {
    if (this.disposed || !agentId) return;
    if (this.outlineTotalTurnsByAgent.has(agentId)) {
      this.outlineTotalTurnsByAgent.delete(agentId);
    } else if (this.outlineTotalTurnsByAgent.size >= MAX_TRACKED_OUTLINE_COUNTS) {
      const oldest = this.outlineTotalTurnsByAgent.keys().next().value;
      if (oldest !== undefined) this.outlineTotalTurnsByAgent.delete(oldest);
    }
    this.outlineTotalTurnsByAgent.set(agentId, { totalTurns, hasOlder });

    const nextKey = `${agentId}|${totalTurns}|${hasOlder ? 1 : 0}|${turns
      .map(
        (t) =>
          `${t.turnIndex}:${t.userMessageId ?? ""}:${t.clientMessageId ?? ""}:${t.matchKey}:${t.promptPreview?.slice(0, 24) ?? ""}:${t.timestamp ?? ""}`,
      )
      .join("\x1f")}`;
    const snapshot: OutlineSnapshotHint = { totalTurns, hasOlder, turns };
    if (this.outlineSnapshotsByAgent.has(agentId)) {
      this.outlineSnapshotsByAgent.delete(agentId);
    } else if (this.outlineSnapshotsByAgent.size >= MAX_TRACKED_OUTLINE_COUNTS) {
      const oldest = this.outlineSnapshotsByAgent.keys().next().value;
      if (oldest !== undefined) this.outlineSnapshotsByAgent.delete(oldest);
    }
    this.outlineSnapshotsByAgent.set(agentId, snapshot);

    if (nextKey === this.activeOutlineSnapshotKey) return;
    this.activeOutlineAgentId = agentId;
    this.activeOutlineSnapshotKey = nextKey;
    this.activeOutlineSnapshot = snapshot;
    this.emitOutlineSnapshot();
  }

  clearOutlineSnapshot(agentId: string): void {
    this.outlineSnapshotsByAgent.delete(agentId);
    if (this.activeOutlineAgentId !== agentId) return;
    this.activeOutlineAgentId = null;
    this.activeOutlineSnapshot = null;
    this.activeOutlineSnapshotKey = "";
    this.emitOutlineSnapshot();
  }

  getOutlineSnapshot(agentId?: string | null): OutlineSnapshotHint | null {
    if (agentId) {
      return (
        this.outlineSnapshotsByAgent.get(agentId) ??
        (this.activeOutlineAgentId === agentId ? this.activeOutlineSnapshot : null)
      );
    }
    return this.activeOutlineSnapshot;
  }

  getOutlineMeta(agentId: string | null): { totalTurns: number; hasOlder: boolean } {
    if (!agentId) return { totalTurns: 0, hasOlder: false };
    return this.outlineTotalTurnsByAgent.get(agentId) ?? { totalTurns: 0, hasOlder: false };
  }

  updateSettings(next: ChatNavigatorSettingsValues, revision?: string): void {
    if (revision) {
      this.settingsRevision = revision;
    }
    const prev = this.settings;
    if (
      prev.stickyPromptEnabled === next.stickyPromptEnabled &&
      prev.showHeaderButton === next.showHeaderButton &&
      prev.toolCompactionMode === next.toolCompactionMode &&
      prev.hideCompletedThinking === next.hideCompletedThinking &&
      prev.searchSourcePaseo === next.searchSourcePaseo &&
      prev.searchSourceClaude === next.searchSourceClaude &&
      prev.searchSourceCodex === next.searchSourceCodex &&
      prev.searchSourceAntigravity === next.searchSourceAntigravity &&
      prev.maxSearchResults === next.maxSearchResults &&
      prev.language === next.language
    ) {
      return;
    }
    this.settings = next;
    this.emitSettings();
  }

  private enqueueSettingsOp<T>(task: () => Promise<T>): Promise<T> {
    const run = this.settingsWriteQueue.then(task, task);
    this.settingsWriteQueue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  hydrateSettings(): Promise<void> {
    return this.enqueueSettingsOp(async () => {
      if (this.disposed) return;
      try {
        const result = await this.client.rpc(settingsRpc(chatNavigatorSettings.id).read, {});
        if (this.disposed || result.status !== "ready") return;
        this.settingsRevision = result.revision;
        const parsed = ChatNavigatorSettingsSchema.safeParse(result.values);
        if (parsed.success) {
          this.updateSettings(parsed.data, result.revision);
        }
      } catch {
        // Fall back to defaults when settings are not yet persisted.
      }
    });
  }

  /**
   * Synchronizes settings observed externally (e.g. from useSettings) without ever
   * clobbering in-flight writes or downgrading a newer local revision.
   */
  syncObservedSettings(values: ChatNavigatorSettingsValues, revision: string): void {
    if (this.disposed || this.pendingSettingsWriteCount > 0) return;
    if (this.settingsRevision === revision) {
      return;
    }
    if (this.settingsRevision === null) {
      this.updateSettings(values, revision);
      return;
    }
    // Revisions diverged: fetch the authoritative server snapshot through the serialized queue.
    void this.hydrateSettings();
  }

  patchSettings(
    patchInput: SettingsPatchInput,
  ): Promise<{ ok: boolean; settings: ChatNavigatorSettingsValues; error?: string }> {
    this.pendingSettingsWriteCount += 1;
    this.setSettingsSaveState({ saving: true, saveError: null });

    return this.enqueueSettingsOp(async () => {
      if (this.disposed) {
        return { ok: false, settings: this.settings, error: "disposed" };
      }

      const prevSettings = this.settings;
      const computeNext = (base: ChatNavigatorSettingsValues): ChatNavigatorSettingsValues => {
        const patch = typeof patchInput === "function" ? patchInput(base) : patchInput;
        return { ...base, ...patch };
      };

      let candidateSettings = computeNext(prevSettings);
      // Apply optimistically so UI and timeline transformers update immediately.
      this.updateSettings(candidateSettings);

      try {
        let revision = this.settingsRevision;
        if (!revision) {
          const readRes = await this.client.rpc(settingsRpc(chatNavigatorSettings.id).read, {});
          if (readRes.status === "ready") {
            revision = readRes.revision;
            this.settingsRevision = revision;
            const parsedInitial = ChatNavigatorSettingsSchema.safeParse(readRes.values);
            if (parsedInitial.success) {
              candidateSettings = computeNext(parsedInitial.data);
              if (!this.disposed) {
                this.updateSettings(candidateSettings, revision);
              }
            }
          }
        }
        if (!revision) {
          throw new Error("Settings revision unavailable");
        }

        let writeRes = await this.client.rpc(settingsRpc(chatNavigatorSettings.id).write, {
          revision,
          values: candidateSettings,
        });

        let retries = 0;
        while (writeRes.status === "conflict" && retries < MAX_SETTINGS_CONFLICT_RETRIES) {
          retries += 1;
          const reread = await this.client.rpc(settingsRpc(chatNavigatorSettings.id).read, {});
          if (reread.status !== "ready") {
            break;
          }
          this.settingsRevision = reread.revision;
          const parsedBase = ChatNavigatorSettingsSchema.safeParse(reread.values);
          const freshBase = parsedBase.success ? parsedBase.data : prevSettings;
          candidateSettings = computeNext(freshBase);
          writeRes = await this.client.rpc(settingsRpc(chatNavigatorSettings.id).write, {
            revision: reread.revision,
            values: candidateSettings,
          });
        }

        if (writeRes.status === "saved") {
          this.settingsRevision = writeRes.revision;
          if (!this.disposed) {
            this.updateSettings(candidateSettings, writeRes.revision);
            this.setSettingsSaveState({
              saving: this.pendingSettingsWriteCount > 1,
              saveError: null,
            });
          }
          return { ok: true, settings: candidateSettings };
        }

        const errMsg =
          writeRes.status === "conflict" || writeRes.status === "invalid"
            ? writeRes.error
            : "Settings save rejected";
        throw new Error(errMsg);
      } catch (err) {
        const message = err instanceof Error ? err.message : this.getCopy().toastSettingsSaveFailed;
        if (!this.disposed) {
          // Re-read authoritative settings on failure so local revision never stays desynced.
          let restored = prevSettings;
          try {
            const reread = await this.client.rpc(settingsRpc(chatNavigatorSettings.id).read, {});
            if (!this.disposed && reread.status === "ready") {
              this.settingsRevision = reread.revision;
              const parsed = ChatNavigatorSettingsSchema.safeParse(reread.values);
              if (parsed.success) {
                restored = parsed.data;
              }
            }
          } catch {
            // Fall back to previous snapshot if reread also fails.
          }
          if (!this.disposed) {
            this.updateSettings(restored);
            this.setSettingsSaveState({
              saving: this.pendingSettingsWriteCount > 1,
              saveError: message,
            });
            this.pushToast(this.getCopy().toastSettingsSaveFailed, "error");
          }
          return { ok: false, settings: restored, error: message };
        }
        return { ok: false, settings: prevSettings, error: message };
      } finally {
        this.pendingSettingsWriteCount = Math.max(0, this.pendingSettingsWriteCount - 1);
        if (!this.disposed) {
          this.setSettingsSaveState({
            saving: this.pendingSettingsWriteCount > 0,
            saveError: this.settingsSaveState.saveError,
          });
        }
      }
    });
  }

  async cycleToolCompactionMode(): Promise<ToolCompactionMode> {
    const order: readonly ToolCompactionMode[] = [
      "off",
      "hide_read_search",
      "hide_all_completed",
      "read_search",
      "all_completed",
    ];
    const result = await this.patchSettings((current) => {
      const currentIdx = order.indexOf(current.toolCompactionMode);
      const nextMode = order[(currentIdx + 1) % order.length];
      return { toolCompactionMode: nextMode };
    });
    if (result.ok) {
      this.pushToast(
        this.getCopy().toastCompactionChanged(result.settings.toolCompactionMode),
        "info",
      );
    }
    return result.settings.toolCompactionMode;
  }

  async toggleStickyPrompt(): Promise<boolean> {
    const result = await this.patchSettings((current) => ({
      stickyPromptEnabled: !current.stickyPromptEnabled,
    }));
    if (result.ok) {
      this.pushToast(
        this.getCopy().toastStickyChanged(result.settings.stickyPromptEnabled),
        "info",
      );
    }
    return result.settings.stickyPromptEnabled;
  }

  async toggleHideCompletedThinking(): Promise<boolean> {
    const result = await this.patchSettings((current) => ({
      hideCompletedThinking: !current.hideCompletedThinking,
    }));
    if (result.ok) {
      this.pushToast(
        this.getCopy().toastThinkingChanged(result.settings.hideCompletedThinking),
        "info",
      );
    }
    return result.settings.hideCompletedThinking;
  }

  markActiveWorkspace(workspaceId: string): void {
    if (!workspaceId) return;
    if (this.lastActiveWorkspaceId !== workspaceId) {
      this.lastActiveWorkspaceId = workspaceId;
      this.emitUi();
    }
  }

  markActiveAgent(agentId: string, workspaceId?: string): void {
    if (!agentId) return;
    let changed = false;
    if (workspaceId) {
      if (this.lastActiveWorkspaceId !== workspaceId) {
        this.lastActiveWorkspaceId = workspaceId;
        changed = true;
      }
      if (this.activeAgentByWorkspace.get(workspaceId) !== agentId) {
        this.activeAgentByWorkspace.set(workspaceId, agentId);
        changed = true;
      }
    }
    if (this.lastActiveAgentId !== agentId) {
      this.lastActiveAgentId = agentId;
      changed = true;
    }
    if (changed) {
      this.emitUi();
    }
  }

  getActiveAgentForWorkspace(workspaceId: string): string | null {
    return this.activeAgentByWorkspace.get(workspaceId) ?? null;
  }

  getLastActiveWorkspaceId(): string | null {
    return this.lastActiveWorkspaceId;
  }

  getLastActiveAgentId(): string | null {
    return this.lastActiveAgentId;
  }

  getPreferredTab(): NavigatorTab {
    return this.preferredTab;
  }

  setPreferredTab(tab: NavigatorTab): void {
    if (this.preferredTab !== tab) {
      this.preferredTab = tab;
      this.emitUi();
    }
  }

  setOutlineFilterSeed(filter: string): void {
    this.outlineFilterSeed = filter;
    this.outlineFilterSeedSeq += 1;
    for (const fn of this.outlineFilterSeedListeners) fn();
  }

  getOutlineFilterSeedSeq(): number {
    return this.outlineFilterSeedSeq;
  }

  consumeOutlineFilterSeed(): string {
    const val = this.outlineFilterSeed;
    this.outlineFilterSeed = "";
    return val;
  }

  getVisibleTurnIndex(): number | null {
    return this.visibleTurnIndex;
  }

  setVisibleTurnIndex(turnIndex: number | null): void {
    if (this.visibleTurnIndex !== turnIndex) {
      this.visibleTurnIndex = turnIndex;
      this.emitVisibleTurn();
    }
  }

  notifyBookmarksChanged(): void {
    for (const fn of this.bookmarksListeners) fn();
  }

  private resolveWorkspaceIdHint(hint?: string): string | undefined {
    const trimmed = hint?.trim();
    if (!trimmed) return undefined;
    if (this.workspaces.has(trimmed)) return trimmed;
    for (const ws of this.workspaces.values()) {
      if (trimmed.endsWith(`:${ws.id}`) || trimmed.endsWith(`/${ws.id}`) || trimmed.includes(ws.id)) {
        return ws.id;
      }
    }
    // When showHeaderButton is false (default), this.workspaces is empty;
    // extract workspaceId directly from deckId ("hostId:wsId" or raw "wsId").
    const stripped = trimmed.replace(/^workspace-deck-entry-/, "");
    const colonIdx = stripped.lastIndexOf(":");
    const extracted = colonIdx >= 0 ? stripped.slice(colonIdx + 1).trim() : stripped;
    return extracted || undefined;
  }

  openNavigatorPanel(workspaceId?: string, tab: NavigatorTab = "outline"): void {
    const resolvedHint = this.resolveWorkspaceIdHint(workspaceId);
    const targetWs = resolvedHint ?? this.lastActiveWorkspaceId ?? this.getAllWorkspaces()[0]?.id;
    this.preferredTab = tab;
    this.emitUi();
    if (!targetWs) return;
    try {
      const layout = this.client.workspaceLayout(targetWs);
      layout.open({ panelId: NAVIGATOR_PANEL_ID }, { placement: { type: "explorer" } });
      if (!layout.get().explorer.visible) {
        layout.explorer.show();
      }
    } catch {
      // Workspace may not be loaded on this client yet.
    }
  }

  getAllWorkspaces(): PaseoWorkspace[] {
    return [...this.workspaces.values()];
  }

  private applyWorkspaceUpdate(update: PaseoWorkspaceUpdate): void {
    if (this.disposed) return;
    if (update.kind === "remove") {
      if (this.workspaces.delete(update.id)) {
        this.emitWorkspaces();
      }
      return;
    }
    if (update.workspace.background || update.workspace.archivingAt) {
      if (this.workspaces.delete(update.workspace.id)) {
        this.emitWorkspaces();
      }
      return;
    }
    const existed = this.workspaces.has(update.workspace.id);
    this.workspaces.set(update.workspace.id, update.workspace);
    if (!existed) {
      this.emitWorkspaces();
    }
  }

  private workspaceSubStarting = false;

  private stopWorkspaceSubscription(): void {
    this.workspaceObserverUnsub?.();
    this.workspaceObserverUnsub = null;
    void this.workspaceListSub?.release().catch(() => {});
    this.workspaceListSub = null;
    if (this.workspaces.size > 0) {
      this.workspaces.clear();
      this.emitWorkspaces();
    }
  }

  private syncWorkspaceSubscription(): void {
    if (this.disposed || !this.started) return;
    if (this.settings.showHeaderButton) {
      if (!this.workspaceListSub && !this.workspaceSubStarting) {
        void this.startWorkspaceSubscription();
      }
    } else if (this.workspaceListSub || this.workspaceObserverUnsub) {
      this.stopWorkspaceSubscription();
    }
  }

  private async startWorkspaceSubscription(): Promise<void> {
    if (this.disposed || this.workspaceListSub || this.workspaceSubStarting) return;
    this.workspaceSubStarting = true;
    try {
      const result = await this.client.paseo.workspaces.list({
        includeBackground: false,
        page: { limit: 150 },
        subscribe: {},
      });
      if (this.disposed || !this.settings.showHeaderButton) {
        void result.subscription?.release().catch(() => {});
        return;
      }
      this.workspaceListSub = result.subscription ?? null;
      if (this.workspaceListSub) {
        this.workspaceObserverUnsub = this.workspaceListSub.subscribe({
          snapshot: (snap) => this.syncWorkspaceList(snap),
          update: (message) => {
            if (message.type === "workspace_update") {
              this.applyWorkspaceUpdate(message.payload);
            }
          },
        });
      }
      this.syncWorkspaceList(result);
    } catch {
      // Keep running even if workspace list fails initially.
    } finally {
      this.workspaceSubStarting = false;
    }
  }

  async start(): Promise<void> {
    if (this.started || this.disposed) return;
    this.started = true;

    await this.hydrateSettings();
    this.syncWorkspaceSubscription();
  }

  private syncWorkspaceList(result: PaseoWorkspaceListResult): void {
    if (this.disposed) return;
    let setChanged = false;
    const seen = new Set<StrKey>();
    for (const ws of result.entries) {
      if (ws.background || ws.archivingAt) {
        if (this.workspaces.delete(ws.id)) {
          setChanged = true;
        }
        continue;
      }
      seen.add(ws.id);
      if (!this.workspaces.has(ws.id)) {
        setChanged = true;
      }
      this.workspaces.set(ws.id, ws);
    }
    if (!result.pageInfo.hasMore) {
      for (const id of [...this.workspaces.keys()]) {
        if (!seen.has(id)) {
          this.workspaces.delete(id);
          setChanged = true;
        }
      }
    }
    if (setChanged) {
      this.emitWorkspaces();
    }
  }

  dispose(): void {
    this.disposed = true;
    this.stopWorkspaceSubscription();
    this.activeAgentByWorkspace.clear();
    this.settingsListeners.clear();
    this.settingsSaveStateListeners.clear();
    this.bookmarksListeners.clear();
    this.outlineFilterSeedListeners.clear();
    this.uiListeners.clear();
    this.visibleTurnListeners.clear();
    this.outlineMountListeners.clear();
    this.outlineSnapshotListeners.clear();
    this.workspacesListeners.clear();
    this.toastRegistrations.clear();
    this.outlineSnapshotsByAgent.clear();
    this.outlineTotalTurnsByAgent.clear();
    this.activeOutlineAgentId = null;
    this.activeOutlineSnapshot = null;
    this.activeOutlineSnapshotKey = "";
    this.outlinePanelMountCount = 0;
  }
}
