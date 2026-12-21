import { settingsRpc } from "@getpaseo/plugin";
import {
  type PluginClientContext,
  type PluginComposer,
  type PluginPaseoApi,
} from "@getpaseo/plugin/client";
import { copyText, type ToastApi, type ToastVariant } from "@getpaseo/plugin/client/ui";
import { useSyncExternalStore } from "react";
import {
  analyzeQuoteText,
  buildAttachmentFromResolved,
  buildQuoteAttachmentItem,
  createQuotePreviewRpc,
  DEFAULT_FILE_DOCK_SETTINGS,
  EDITOR_APP_LABELS,
  FILE_DOCK_ATTACHMENT_SOURCE_ID,
  FILE_DOCK_PANEL_ID,
  FILE_DOCK_QUOTE_SOURCE_ID,
  fileDockSettings,
  FileDockSettingsSchema,
  formatPathForComposer,
  inspectAndReadFileRpc,
  openExternalRpc,
  resolvePathRpc,
  revealInFileManagerRpc,
  translateSelectionRpc,
  translateSelectionStreamSub,
  type DropMode,
  type EditorAppId,
  type FileDockSettingsValues,
  type InspectAndReadOutput,
  type PanelLocationPref,
  type ResolvePathOutput,
} from "../shared/contracts";
import {
  describeFileType,
  extractExtension,
  parseLocalFileReference,
} from "../shared/file-types";
import { getStrings, resolveLocale, type DockStrings, type ResolvedLocale } from "./i18n";
import {
  copyTextWithWebFallback,
  showInlineCopyToast,
  type InlineCopyToastAnchor,
} from "./web";

type WorkspaceListResult = Awaited<ReturnType<PluginPaseoApi["workspaces"]["list"]>>;
type WorkspaceRecord = WorkspaceListResult["entries"][number];
type WorkspaceListSubscription = NonNullable<WorkspaceListResult["subscription"]>;

type AgentListResult = Awaited<ReturnType<PluginPaseoApi["agents"]["list"]>>;
type AgentRecord = AgentListResult["entries"][number]["agent"];
type AgentListSubscription = NonNullable<AgentListResult["subscription"]>;

export type PreviewViewMode = "preview" | "source";
export type DockSettingsTab = "file-dock" | "inline-copy" | "title-style";

export function getPreviewSlotPrefix(tabId: string): string {
  return `pfd-preview-slot-${tabId.replace(/[^a-zA-Z0-9_-]/g, "_")}`;
}

export interface PreviewTab {
  readonly id: string;
  readonly rawPath: string;
  readonly path: string;
  readonly displayPath: string;
  readonly name: string;
  readonly extension: string;
  readonly isDirectory: boolean;
  readonly loading: boolean;
  readonly error: string | null;
  readonly data: InspectAndReadOutput | null;
  readonly viewMode: PreviewViewMode;
  readonly lineStart?: number;
  readonly lineEnd?: number;
  readonly openedAt: number;
  readonly reloadNonce?: number;
  readonly workspaceId?: string | null;
  readonly baseDir?: string;
  readonly requestKey?: string;
}

export interface RecentFileItem {
  readonly path: string;
  readonly displayPath: string;
  readonly name: string;
  readonly extension: string;
  readonly isDirectory: boolean;
  readonly openedAt: number;
}

export interface WorkspaceSummary {
  readonly id: string;
  readonly directory: string;
  readonly name: string;
  readonly title: string | null;
}

export interface AgentSummary {
  readonly id: string;
  readonly workspaceId: string;
  readonly cwd: string;
  readonly title: string | null;
}

export interface DockSnapshot {
  readonly settings: FileDockSettingsValues;
  readonly settingsTab: DockSettingsTab;
  readonly tabs: readonly PreviewTab[];
  readonly activeTabId: string | null;
  readonly recentFiles: readonly RecentFileItem[];
  readonly activeWorkspaceId: string | null;
  readonly activeAgentId: string | null;
}

const MAX_TABS = 12;
const MAX_RECENT = 24;

function isAbsoluteOrHomePath(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (/^file:/i.test(trimmed)) return true;
  if (/^~(?:$|[\\/])/.test(trimmed)) return true;
  if (/^[A-Za-z]:[\\/]/.test(trimmed)) return true;
  if (trimmed.startsWith("/") || trimmed.startsWith("\\\\")) return true;
  return false;
}

function stripTrailingSeparators(dir: string): string {
  if (dir.length <= 1) return dir;
  if (/^[A-Za-z]:[\\/]$/.test(dir)) return dir;
  return dir.replace(/[\\/]+$/, "");
}

function buildScopedRequestIdentity(
  rawPath: string,
  workspaceId: string | null,
  baseDir?: string,
): {
  readonly isAbsolute: boolean;
  readonly normalizedPath: string;
  readonly requestKey: string;
  readonly predictedCanonicalPath: string | null;
  readonly parsedLineStart?: number;
  readonly parsedLineEnd?: number;
} {
  const trimmed = rawPath.trim();
  const parsed = parseLocalFileReference(trimmed);
  const effective = parsed ? parsed.rawPath : trimmed;
  const isAbsolute = isAbsoluteOrHomePath(effective) || isAbsoluteOrHomePath(trimmed);

  if (isAbsolute) {
    const predictedCanonicalPath =
      !effective.startsWith("~") && !/^file:/i.test(effective) ? effective : null;
    return {
      isAbsolute: true,
      normalizedPath: effective,
      requestKey: `abs::${effective}`,
      predictedCanonicalPath,
      parsedLineStart: parsed?.lineStart,
      parsedLineEnd: parsed?.lineEnd,
    };
  }

  const normalizedRel = effective.replace(/\\/g, "/").replace(/^(?:\.\/)+/, "");
  const normalizedBase = baseDir ? stripTrailingSeparators(baseDir.trim()) : "";
  const scope = `ws:${workspaceId ?? ""}|dir:${normalizedBase}`;

  let predictedCanonicalPath: string | null = null;
  if (
    normalizedBase &&
    normalizedRel &&
    !normalizedRel.split("/").some((seg) => seg === ".." || seg === ".")
  ) {
    const sep = normalizedBase.includes("\\") && !normalizedBase.includes("/") ? "\\" : "/";
    const relJoined = sep === "\\" ? normalizedRel.replace(/\//g, "\\") : normalizedRel;
    predictedCanonicalPath = `${normalizedBase}${sep}${relJoined}`;
  }

  return {
    isAbsolute: false,
    normalizedPath: normalizedRel,
    requestKey: `${scope}::${normalizedRel}`,
    predictedCanonicalPath,
    parsedLineStart: parsed?.lineStart,
    parsedLineEnd: parsed?.lineEnd,
  };
}

function defaultViewModeFor(ext: string, isDirectory: boolean): PreviewViewMode {
  if (isDirectory) return "preview";
  const desc = describeFileType(ext, false);
  if (
    desc.strategy === "html" ||
    desc.strategy === "csv" ||
    desc.strategy === "markdown" ||
    desc.strategy === "image" ||
    desc.strategy === "pdf" ||
    desc.strategy === "video" ||
    desc.strategy === "audio"
  ) {
    return "preview";
  }
  return "source";
}

interface LiveComposerRegistration {
  readonly getComposer: () => PluginComposer;
  readonly getWorkspaceId: () => string | null;
  readonly getAgentId: () => string | null;
}

interface ActiveFilePanelSource {
  readonly path: string;
  readonly extension: string;
  readonly viewMode: PreviewViewMode;
}

export class FileDockStore {
  private readonly client: PluginClientContext;
  private readonly listeners = new Set<() => void>();
  private readonly workspaces = new Map<string, WorkspaceSummary>();
  private readonly agents = new Map<string, AgentSummary>();
  private readonly workspaceListeners = new Set<() => void>();
  private readonly liveComposers: LiveComposerRegistration[] = [];
  private readonly filePanelSources: ActiveFilePanelSource[] = [];
  private readonly activeToasts: ToastApi[] = [];
  private readonly registeredQuotes: Array<{
    readonly quoteId: string;
    readonly previewUrl: string;
    readonly filePath: string;
    readonly title: string;
    readonly identifier: string;
  }> = [];

  private workspaceListSub: WorkspaceListSubscription | null = null;
  private workspaceListObserverUnsub: (() => void) | null = null;
  private workspaceUpdateUnsub: (() => void) | null = null;
  private agentListSub: AgentListSubscription | null = null;
  private agentListObserverUnsub: (() => void) | null = null;
  private agentUpdateUnsub: (() => void) | null = null;
  private startupSubTimer: ReturnType<typeof setTimeout> | null = null;
  private entitySubscriptionsStarted = false;

  private disposed = false;
  private settingsTouched = false;
  private previewRequestSeq = 0;
  private activeSessionKey: string | null = null;
  private readonly sessionChangeListeners = new Set<() => void>();
  private readonly tabReqSeq = new Map<string, number>();
  private readonly quickResolveCache = new Map<
    string,
    { readonly expiresAt: number; readonly result: ResolvePathOutput }
  >();
  private readonly quickResolveInFlight = new Map<string, Promise<ResolvePathOutput | null>>();
  private state: DockSnapshot = {
    settings: DEFAULT_FILE_DOCK_SETTINGS,
    settingsTab: "file-dock",
    tabs: [],
    activeTabId: null,
    recentFiles: [],
    activeWorkspaceId: null,
    activeAgentId: null,
  };

  constructor(client: PluginClientContext) {
    this.client = client;
  }

  getSnapshot = (): DockSnapshot => this.state;

  getSettings(): FileDockSettingsValues {
    return this.state.settings;
  }

  getLocale(): ResolvedLocale {
    return resolveLocale(this.state.settings.language, this.client.i18n.locale);
  }

  getStrings(): DockStrings {
    return getStrings(this.getLocale());
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  subscribeWorkspaces = (listener: () => void): (() => void) => {
    this.workspaceListeners.add(listener);
    return () => {
      this.workspaceListeners.delete(listener);
    };
  };

  private emit(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  private emitWorkspaces(): void {
    for (const listener of this.workspaceListeners) {
      listener();
    }
  }

  private setState(patch: Partial<DockSnapshot>): void {
    this.state = { ...this.state, ...patch };
    this.emit();
  }

  updateSettings(next: FileDockSettingsValues): void {
    this.settingsTouched = true;
    const prev = this.state.settings;
    const keys = Object.keys(next) as (keyof FileDockSettingsValues)[];
    if (keys.every((k) => prev[k] === next[k])) return;
    this.setState({ settings: next });
  }

  setSettingsTab(tab: DockSettingsTab): void {
    if (this.state.settingsTab === tab) return;
    this.setState({ settingsTab: tab });
  }

  async copyInlineCode(text: string, anchor?: InlineCopyToastAnchor): Promise<void> {
    const strings = this.getStrings();
    const showToast = this.state.settings.inlineCopyShowToast;
    const oneLine = text.replace(/\s+/g, " ").trim();
    const snippet = oneLine.length > 48 ? `${oneLine.slice(0, 48)}…` : oneLine;

    const notifySuccess = () => {
      if (!showToast) return;
      const msg = `${strings.iccCopiedPrefix}${snippet}`;
      // On desktop/web, show a centered mid-page toast so it never collides with top sticky prompt bars.
      if (showInlineCopyToast(msg, { variant: "success", durationMs: 1600, anchor })) {
        return;
      }
      const toast = this.activeToasts.at(-1);
      if (toast) {
        toast.show(msg, { variant: "success", durationMs: 1600 });
      }
    };

    const notifyError = () => {
      const msg = strings.iccCopyFailed;
      if (showInlineCopyToast(msg, { variant: "error", durationMs: 2200, anchor })) {
        return;
      }
      const toast = this.activeToasts.at(-1);
      if (toast) {
        toast.error(msg);
      }
    };

    try {
      await copyText(text);
      notifySuccess();
    } catch {
      const ok = await copyTextWithWebFallback(text);
      if (ok) {
        notifySuccess();
      } else {
        notifyError();
      }
    }
  }

  registerToast(toast: ToastApi): () => void {
    this.activeToasts.push(toast);
    return () => {
      const idx = this.activeToasts.indexOf(toast);
      if (idx !== -1) this.activeToasts.splice(idx, 1);
    };
  }

  registerLiveComposer(entry: LiveComposerRegistration | (() => PluginComposer)): () => void {
    const normalized: LiveComposerRegistration =
      typeof entry === "function"
        ? {
            getComposer: entry,
            getWorkspaceId: () => null,
            getAgentId: () => null,
          }
        : entry;
    this.liveComposers.push(normalized);
    return () => {
      const idx = this.liveComposers.indexOf(normalized);
      if (idx !== -1) this.liveComposers.splice(idx, 1);
    };
  }

  registerFilePanelSource(source: ActiveFilePanelSource): () => void {
    this.filePanelSources.push(source);
    return () => {
      const idx = this.filePanelSources.indexOf(source);
      if (idx !== -1) this.filePanelSources.splice(idx, 1);
    };
  }

  private findLiveComposer(
    predicate: (composer: PluginComposer, workspaceId: string | null, agentId: string | null) => boolean,
  ): PluginComposer | null {
    for (let i = this.liveComposers.length - 1; i >= 0; i -= 1) {
      const entry = this.liveComposers[i];
      try {
        const composer = entry.getComposer();
        if (composer && predicate(composer, entry.getWorkspaceId(), entry.getAgentId())) {
          return composer;
        }
      } catch {
        // Ignore unmounted/stale composer getters
      }
    }
    return null;
  }

  pushToast(message: string, variant: ToastVariant = "info"): void {
    const resolvedVariant = variant === "default" ? "info" : variant;
    const durationMs = resolvedVariant === "error" ? 3200 : 2400;
    // Prefer centered mid-page toast on desktop/web so notifications never overlap top sticky outline bars.
    if (showInlineCopyToast(message, { variant: resolvedVariant, durationMs })) {
      return;
    }
    const toast = this.activeToasts.at(-1);
    if (!toast) return;
    if (variant === "error") {
      toast.error(message);
    } else {
      toast.show(message, { variant, durationMs });
    }
  }

  onActiveSessionChange(listener: () => void): () => void {
    this.sessionChangeListeners.add(listener);
    return () => {
      this.sessionChangeListeners.delete(listener);
    };
  }

  private trackActiveSession(workspaceId: string | null, agentId: string | null): void {
    const nextKey = `${workspaceId ?? ""}:${agentId ?? ""}`;
    if (this.activeSessionKey !== null && this.activeSessionKey !== nextKey) {
      for (const listener of this.sessionChangeListeners) {
        try {
          listener();
        } catch {
          // ignore
        }
      }
    }
    this.activeSessionKey = nextKey;
  }

  markActiveWorkspace(workspaceId: string | null): void {
    if (!workspaceId) return;
    const nextAgentId =
      this.state.activeWorkspaceId === workspaceId ? this.state.activeAgentId : null;
    this.trackActiveSession(workspaceId, nextAgentId);
    if (this.state.activeWorkspaceId === workspaceId) return;
    this.setState({ activeWorkspaceId: workspaceId });
  }

  markActiveAgent(agentId: string | null, workspaceId?: string | null): void {
    const nextWs = workspaceId ?? (agentId ? this.agents.get(agentId)?.workspaceId ?? null : null);
    const resolvedWs = nextWs ?? this.state.activeWorkspaceId;
    const resolvedAgent = agentId ?? this.state.activeAgentId;
    this.trackActiveSession(resolvedWs, resolvedAgent);
    if (
      agentId === this.state.activeAgentId &&
      (!nextWs || nextWs === this.state.activeWorkspaceId)
    ) {
      return;
    }
    this.setState({
      activeAgentId: resolvedAgent,
      activeWorkspaceId: resolvedWs,
    });
  }

  getAllWorkspaces(): WorkspaceSummary[] {
    return Array.from(this.workspaces.values());
  }

  getAllAgents(): AgentSummary[] {
    return Array.from(this.agents.values());
  }

  /**
   * Match active workspace/agent IDs from a URL string (pathname/hash/search) or explicit workspaceId.
   */
  resolveContextFromHint(
    locationHint?: string | null,
    preferredWorkspaceId?: string | null,
  ): {
    workspaceId: string | null;
    agentId: string | null;
    baseDir: string | undefined;
    explicitWorkspaceId: string | null;
    explicitAgentId: string | null;
    hintMode: "new-workspace" | "draft" | "embedded" | null;
  } {
    const hintMode: "new-workspace" | "draft" | "embedded" | null = locationHint
      ? locationHint.includes("pfd-ctx:new-workspace")
        ? "new-workspace"
        : locationHint.includes("pfd-ctx:draft")
          ? "draft"
          : locationHint.includes("pfd-ctx:embedded")
            ? "embedded"
            : null
      : null;

    let matchedAgent: AgentSummary | null = null;
    let matchedWorkspace: WorkspaceSummary | null = preferredWorkspaceId
      ? this.workspaces.get(preferredWorkspaceId) ?? null
      : null;
    let explicitWorkspaceId: string | null = preferredWorkspaceId ?? null;
    let explicitAgentId: string | null = null;

    if (locationHint && hintMode !== "new-workspace") {
      if (!matchedWorkspace) {
        for (const ws of this.workspaces.values()) {
          if (locationHint.includes(ws.id)) {
            matchedWorkspace = ws;
            explicitWorkspaceId = ws.id;
            break;
          }
        }
      }
      for (const agent of this.agents.values()) {
        if (locationHint.includes(agent.id)) {
          if (!matchedWorkspace || agent.workspaceId === matchedWorkspace.id) {
            matchedAgent = agent;
            explicitAgentId = agent.id;
            break;
          }
        }
      }
    }

    if (!matchedAgent && hintMode !== "new-workspace" && hintMode !== "draft" && this.state.activeAgentId) {
      const candidate = this.agents.get(this.state.activeAgentId) ?? null;
      if (candidate && (!matchedWorkspace || candidate.workspaceId === matchedWorkspace.id)) {
        matchedAgent = candidate;
      }
    }

    if (!matchedWorkspace && hintMode !== "new-workspace") {
      const wsId = matchedAgent?.workspaceId ?? this.state.activeWorkspaceId;
      if (wsId) {
        matchedWorkspace = this.workspaces.get(wsId) ?? null;
      }
    }

    if (!matchedWorkspace && hintMode !== "new-workspace") {
      matchedWorkspace = this.workspaces.values().next().value ?? null;
    }

    if (!matchedAgent && matchedWorkspace && hintMode !== "new-workspace" && hintMode !== "draft") {
      for (const agent of this.agents.values()) {
        if (agent.workspaceId === matchedWorkspace.id) {
          matchedAgent = agent;
          break;
        }
      }
    }

    return {
      workspaceId: matchedWorkspace?.id ?? preferredWorkspaceId ?? null,
      agentId: matchedAgent?.id ?? null,
      baseDir: matchedAgent?.cwd || matchedWorkspace?.directory || undefined,
      explicitWorkspaceId,
      explicitAgentId,
      hintMode,
    };
  }

  async start(): Promise<void> {
    if (this.disposed) return;

    // Hydrate persisted settings
    void this.client
      .rpc(settingsRpc(fileDockSettings.id).read, {})
      .then((result) => {
        if (this.disposed || this.settingsTouched || result.status !== "ready") return;
        const parsed = FileDockSettingsSchema.safeParse(result.values);
        if (parsed.success) {
          this.updateSettings(parsed.data);
        }
      })
      .catch(() => undefined);

    // Defer entity list subscriptions slightly so app startup renders theme & active chat first.
    if (this.startupSubTimer === null && !this.entitySubscriptionsStarted) {
      this.startupSubTimer = setTimeout(() => {
        this.startupSubTimer = null;
        void this.startEntitySubscriptions();
      }, 100);
    }
  }

  private async startEntitySubscriptions(): Promise<void> {
    if (this.disposed || this.entitySubscriptionsStarted) return;
    this.entitySubscriptionsStarted = true;

    // Subscribe to workspaces: list({ subscribe: {} }) activates the server stream and delivers
    // connect/reconnect snapshots, while workspaces.subscribe() receives live workspace_update events.
    try {
      const res = await this.client.paseo.workspaces.list({
        page: { limit: 100 },
        subscribe: {},
      });
      if (this.disposed) {
        void res.subscription?.release();
        return;
      }
      this.workspaceListSub = res.subscription ?? null;
      this.applyWorkspaceList(res.entries);
      if (res.subscription) {
        this.workspaceListObserverUnsub = res.subscription.subscribe({
          snapshot: (next) => {
            if (!this.disposed) this.applyWorkspaceList(next.entries);
          },
          update: () => undefined,
        });
      }
    } catch {
      try {
        const res = await this.client.paseo.workspaces.list({ page: { limit: 100 } });
        if (this.disposed) return;
        this.applyWorkspaceList(res.entries);
      } catch {
        // Ignore transient disconnect
      }
    }
    if (this.disposed) return;

    this.workspaceUpdateUnsub = this.client.paseo.workspaces.subscribe((update) => {
      if (this.disposed) return;
      if (update.kind === "remove") {
        this.workspaces.delete(update.id);
        this.emitWorkspaces();
      } else if (update.kind === "upsert" && update.workspace) {
        this.upsertWorkspace(update.workspace);
        this.emitWorkspaces();
      }
    });

    // Subscribe to agents: list({ subscribe: {} }) activates the server stream and delivers
    // connect/reconnect snapshots, while agents.subscribe() receives live agent_update events.
    try {
      const res = await this.client.paseo.agents.list({
        scope: "active",
        includeBackground: false,
        page: { limit: 100 },
        subscribe: {},
      });
      if (this.disposed) {
        void res.subscription?.release();
        return;
      }
      this.agentListSub = res.subscription ?? null;
      this.applyAgentList(res);
      if (res.subscription) {
        this.agentListObserverUnsub = res.subscription.subscribe({
          snapshot: (next) => {
            if (!this.disposed) this.applyAgentList(next);
          },
          update: () => undefined,
        });
      }
    } catch {
      try {
        const res = await this.client.paseo.agents.list({
          scope: "active",
          includeBackground: false,
          page: { limit: 100 },
        });
        if (this.disposed) return;
        this.applyAgentList(res);
      } catch {
        // Ignore transient disconnect
      }
    }
    if (this.disposed) return;

    this.agentUpdateUnsub = this.client.paseo.agents.subscribe((update) => {
      if (this.disposed) return;
      if (update.kind === "remove") {
        this.agents.delete(update.agentId);
      } else if (update.kind === "upsert" && update.agent) {
        this.upsertAgent(update.agent);
      }
    });
  }

  private upsertWorkspace(ws: WorkspaceRecord): void {
    this.workspaces.set(ws.id, {
      id: ws.id,
      directory: (ws.workspaceDirectory ?? "").trim(),
      name: ws.name,
      title: ws.title ?? null,
    });
  }

  private applyWorkspaceList(entries: readonly WorkspaceRecord[]): void {
    this.workspaces.clear();
    for (const ws of entries) {
      this.upsertWorkspace(ws);
    }
    this.emitWorkspaces();
  }

  private upsertAgent(agent: AgentRecord): void {
    if (!agent.workspaceId) return;
    this.agents.set(agent.id, {
      id: agent.id,
      workspaceId: agent.workspaceId,
      cwd: agent.cwd,
      title: agent.title ?? null,
    });
  }

  private applyAgentList(result: AgentListResult): void {
    this.agents.clear();
    for (const entry of result.entries) {
      this.upsertAgent(entry.agent);
    }
  }

  private upsertRecent(item: RecentFileItem): void {
    const filtered = this.state.recentFiles.filter((r) => r.path !== item.path);
    const next = [item, ...filtered].slice(0, MAX_RECENT);
    this.setState({ recentFiles: next });
  }

  selectTab(tabId: string): void {
    if (this.state.tabs.some((t) => t.id === tabId)) {
      this.setState({ activeTabId: tabId });
    }
  }

  private pruneOverflowTabs(tabs: PreviewTab[]): PreviewTab[] {
    if (tabs.length <= MAX_TABS) return tabs;
    const evicted = tabs.slice(0, tabs.length - MAX_TABS);
    const kept = tabs.slice(-MAX_TABS);
    for (const tab of evicted) {
      this.tabReqSeq.delete(tab.id);
    }
    return kept;
  }

  closeTab(tabId: string): void {
    const idx = this.state.tabs.findIndex((t) => t.id === tabId);
    if (idx === -1) return;
    this.tabReqSeq.delete(tabId);
    const nextTabs = this.state.tabs.filter((t) => t.id !== tabId);
    let nextActive = this.state.activeTabId;
    if (nextActive === tabId) {
      nextActive = nextTabs[Math.min(idx, nextTabs.length - 1)]?.id ?? null;
    }
    this.setState({ tabs: nextTabs, activeTabId: nextActive });
  }

  closeAllTabs(): void {
    this.tabReqSeq.clear();
    this.setState({ tabs: [], activeTabId: null });
  }

  setTabViewMode(tabId: string, viewMode: PreviewViewMode): void {
    const targetTab = this.state.tabs.find((t) => t.id === tabId);
    if (!targetTab) return;
    const desc = describeFileType(targetTab.extension, targetTab.isDirectory);
    const needsSourceFetch =
      viewMode === "source" &&
      Boolean(targetTab.data?.exists) &&
      !targetTab.isDirectory &&
      targetTab.data?.text === null &&
      !targetTab.loading &&
      (desc.strategy === "html" || targetTab.extension === "svg");

    const nextTabs = this.state.tabs.map((tab) =>
      tab.id === tabId
        ? { ...tab, viewMode, ...(needsSourceFetch ? { loading: true } : {}) }
        : tab,
    );
    this.setState({ tabs: nextTabs });

    if (needsSourceFetch) {
      void this.loadSourceContentForTab(tabId, targetTab);
    }
  }

  private async loadSourceContentForTab(tabId: string, tab: PreviewTab): Promise<void> {
    const reqSeq = ++this.previewRequestSeq;
    this.tabReqSeq.set(tabId, reqSeq);
    try {
      const data = await this.client.rpc(inspectAndReadFileRpc, {
        rawPath: tab.data ? tab.path : tab.rawPath,
        baseDir: tab.baseDir,
        includeContent: true,
      });
      if (this.disposed || this.tabReqSeq.get(tabId) !== reqSeq) return;
      const nextTabs = this.state.tabs.map((t) =>
        t.id === tabId
          ? {
              ...t,
              loading: false,
              error: data.exists ? null : data.error ?? "File not found",
              data,
            }
          : t,
      );
      this.setState({ tabs: nextTabs });
    } catch (err) {
      if (this.disposed || this.tabReqSeq.get(tabId) !== reqSeq) return;
      const message = err instanceof Error ? err.message : String(err);
      const nextTabs = this.state.tabs.map((t) =>
        t.id === tabId ? { ...t, loading: false, error: message } : t,
      );
      this.setState({ tabs: nextTabs });
    }
  }

  openPanelSurface(
    workspaceId?: string | null,
    locationHint?: string | null,
    locationOverride?: PanelLocationPref,
  ): boolean {
    const ctx = this.resolveContextFromHint(locationHint, workspaceId);
    const targetWorkspaceId = workspaceId ?? ctx.workspaceId;
    if (!targetWorkspaceId) return false;
    this.markActiveWorkspace(targetWorkspaceId);
    const loc = locationOverride ?? this.state.settings.panelLocation;
    const placement =
      loc === "explorer" ? ({ type: "explorer" } as const) : ({ type: "focused" } as const);
    try {
      const layout = this.client.workspaceLayout(targetWorkspaceId);
      layout.open({ panelId: FILE_DOCK_PANEL_ID }, { placement });
      if (placement.type === "explorer" && !layout.get().explorer.visible) {
        layout.explorer.show();
      }
      return true;
    } catch {
      // Workspace may not be loaded on this client yet.
      return false;
    }
  }

  async openFilePreview(
    rawPath: string,
    options?: {
      lineStart?: number;
      lineEnd?: number;
      workspaceId?: string | null;
      baseDir?: string;
      locationHint?: string | null;
      forceRefresh?: boolean;
    },
  ): Promise<void> {
    const ctx = this.resolveContextFromHint(options?.locationHint, options?.workspaceId);
    const targetWorkspaceId = options?.workspaceId ?? ctx.workspaceId;
    const baseDir = options?.baseDir ?? ctx.baseDir;

    if (targetWorkspaceId) {
      this.openPanelSurface(targetWorkspaceId, options?.locationHint);
    }

    const reqSeq = ++this.previewRequestSeq;
    const identity = buildScopedRequestIdentity(rawPath, targetWorkspaceId, baseDir);
    const requestedLineStart = options?.lineStart ?? identity.parsedLineStart;
    const requestedLineEnd =
      options?.lineStart !== undefined ? options.lineEnd : identity.parsedLineEnd;
    const provisionalName =
      identity.normalizedPath.replace(/[?#].*$/, "").split(/[\\/]/).pop() || rawPath;
    const provisionalExt = extractExtension(provisionalName);

    // Match open tabs strictly by canonical resolved path or workspace/baseDir-scoped request key,
    // so opening the same relative path (e.g. README.md) in two different workspaces never collides.
    const existingTab = this.state.tabs.find((t) => {
      if (t.requestKey && t.requestKey === identity.requestKey) {
        return true;
      }
      if (t.data && t.path === rawPath.trim()) {
        return true;
      }
      if (identity.predictedCanonicalPath && t.path === identity.predictedCanonicalPath) {
        return true;
      }
      if (identity.isAbsolute && t.data && t.path === identity.normalizedPath) {
        return true;
      }
      return false;
    });
    const tempId = existingTab?.id ?? `pending:${identity.requestKey}`;
    const hadExistingTab = Boolean(existingTab);
    const prevReloadNonce = existingTab?.reloadNonce ?? 0;
    this.tabReqSeq.set(tempId, reqSeq);

    if (
      existingTab &&
      !options?.forceRefresh &&
      !existingTab.loading &&
      existingTab.data &&
      existingTab.data.exists &&
      !existingTab.error
    ) {
      const updated = this.state.tabs.map((t) =>
        t.id === existingTab.id
          ? {
              ...t,
              lineStart: requestedLineStart ?? t.lineStart,
              lineEnd: requestedLineStart !== undefined ? requestedLineEnd : t.lineEnd,
              openedAt: Date.now(),
            }
          : t,
      );
      this.setState({ tabs: updated, activeTabId: existingTab.id });
      return;
    }

    const desiredViewMode = existingTab?.viewMode ?? defaultViewModeFor(provisionalExt, false);
    const provisionalDesc = describeFileType(provisionalExt, false);
    const isIframeFirstPreview =
      desiredViewMode === "preview" &&
      (provisionalDesc.strategy === "html" ||
        provisionalDesc.strategy === "pdf" ||
        provisionalDesc.strategy === "image" ||
        provisionalDesc.strategy === "video" ||
        provisionalDesc.strategy === "audio");

    // Keep reloadNonce unchanged on the loading placeholder so embedded HTML/media previews
    // do not reload once before RPC and a second time after RPC completes.
    const placeholder: PreviewTab = {
      id: tempId,
      rawPath,
      path: existingTab?.path ?? rawPath,
      displayPath: existingTab?.displayPath ?? rawPath,
      name: existingTab?.name ?? provisionalName,
      extension: existingTab?.extension ?? provisionalExt,
      isDirectory: existingTab?.isDirectory ?? false,
      loading: true,
      error: null,
      data: existingTab?.data ?? null,
      viewMode: desiredViewMode,
      lineStart: requestedLineStart ?? existingTab?.lineStart,
      lineEnd: requestedLineStart !== undefined ? requestedLineEnd : existingTab?.lineEnd,
      openedAt: Date.now(),
      reloadNonce: prevReloadNonce,
      workspaceId: existingTab?.workspaceId ?? targetWorkspaceId,
      baseDir: existingTab?.baseDir ?? baseDir,
      requestKey: existingTab?.requestKey ?? identity.requestKey,
    };
    const existingIdx = this.state.tabs.findIndex((t) => t.id === tempId);
    const nextTabsInit =
      existingIdx !== -1
        ? this.state.tabs.map((t, idx) => (idx === existingIdx ? placeholder : t))
        : this.pruneOverflowTabs([...this.state.tabs, placeholder]);
    this.setState({ tabs: nextTabsInit, activeTabId: tempId });

    try {
      const data = await this.client.rpc(inspectAndReadFileRpc, {
        rawPath,
        baseDir,
        includeContent: !isIframeFirstPreview,
      });
      if (this.disposed) return;

      const canonicalId = `tab:${data.path}`;
      const latestForTemp = this.tabReqSeq.get(tempId);
      const latestForCanonical = this.tabReqSeq.get(canonicalId);
      if (
        (latestForTemp !== reqSeq && latestForCanonical !== reqSeq) ||
        (latestForCanonical !== undefined && latestForCanonical > reqSeq)
      ) {
        if (tempId !== canonicalId && latestForTemp === reqSeq) {
          this.tabReqSeq.delete(tempId);
          const cleaned = this.state.tabs.filter((t) => t.id !== tempId);
          if (cleaned.length !== this.state.tabs.length) {
            this.setState({
              tabs: cleaned,
              activeTabId:
                this.state.activeTabId === tempId ? canonicalId : this.state.activeTabId,
            });
          }
        }
        return;
      }

      const existingCanonical = this.state.tabs.find((t) => t.id === canonicalId);
      const existingTemp = this.state.tabs.find((t) => t.id === tempId);
      if (!existingCanonical && !existingTemp) {
        this.tabReqSeq.delete(tempId);
        return;
      }

      if (tempId !== canonicalId) {
        this.tabReqSeq.delete(tempId);
      }
      this.tabReqSeq.set(canonicalId, reqSeq);

      const resolvedViewMode =
        existingCanonical && existingCanonical.path === data.path
          ? existingCanonical.viewMode
          : existingTemp && hadExistingTab
            ? existingTemp.viewMode
            : defaultViewModeFor(data.extension, data.isDirectory);

      const effectiveLineStart =
        options?.lineStart !== undefined ? options.lineStart : data.lineStart;
      const effectiveLineEnd =
        options?.lineStart !== undefined ? options.lineEnd : data.lineEnd;
      const priorReloadNonce =
        existingCanonical?.reloadNonce ?? existingTemp?.reloadNonce ?? prevReloadNonce;

      const finalTab: PreviewTab = {
        id: canonicalId,
        rawPath,
        path: data.path,
        displayPath: data.displayPath,
        name: data.name,
        extension: data.extension,
        isDirectory: data.isDirectory,
        loading: false,
        error: data.exists ? null : data.error ?? "File not found",
        data,
        viewMode: resolvedViewMode,
        lineStart: effectiveLineStart,
        lineEnd: effectiveLineEnd,
        openedAt: Date.now(),
        reloadNonce: options?.forceRefresh ? priorReloadNonce + 1 : priorReloadNonce,
        workspaceId: targetWorkspaceId ?? existingCanonical?.workspaceId ?? existingTemp?.workspaceId ?? null,
        baseDir: baseDir ?? existingCanonical?.baseDir ?? existingTemp?.baseDir,
        requestKey: identity.requestKey,
      };

      const targetAnchorId = existingCanonical ? canonicalId : tempId;
      const nextTabs: PreviewTab[] = [];
      let inserted = false;
      for (const t of this.state.tabs) {
        if (t.id === targetAnchorId) {
          nextTabs.push(finalTab);
          inserted = true;
        } else if (t.id === tempId || t.id === canonicalId) {
          continue;
        } else {
          nextTabs.push(t);
        }
      }
      if (!inserted) {
        nextTabs.push(finalTab);
      }
      const boundedTabs = this.pruneOverflowTabs(nextTabs);

      const isLatestGlobal = reqSeq === this.previewRequestSeq;
      const nextActiveTabId = isLatestGlobal
        ? canonicalId
        : this.state.activeTabId === tempId
          ? canonicalId
          : this.state.activeTabId;

      this.setState({ tabs: boundedTabs, activeTabId: nextActiveTabId });

      if (data.exists) {
        this.upsertRecent({
          path: data.path,
          displayPath: data.displayPath,
          name: data.name,
          extension: data.extension,
          isDirectory: data.isDirectory,
          openedAt: Date.now(),
        });
      }
    } catch (err) {
      if (this.disposed) return;
      if (this.tabReqSeq.get(tempId) !== reqSeq) return;
      const message = err instanceof Error ? err.message : String(err);
      const nextTabs = this.state.tabs.map((t) =>
        t.id === tempId ? { ...t, loading: false, error: message } : t,
      );
      this.setState({ tabs: nextTabs });
    }
  }

  async refreshTab(tabId: string, workspaceId?: string | null): Promise<void> {
    const tab = this.state.tabs.find((t) => t.id === tabId);
    if (!tab) return;
    await this.openFilePreview(tab.data ? tab.path : tab.rawPath, {
      lineStart: tab.lineStart,
      lineEnd: tab.lineEnd,
      workspaceId: tab.workspaceId ?? workspaceId,
      baseDir: tab.baseDir,
      forceRefresh: true,
    });
  }

  async revealInFinder(
    rawPath: string,
    options?: { baseDir?: string; workspaceId?: string | null; locationHint?: string | null },
  ): Promise<void> {
    const strings = this.getStrings();
    const ctx = this.resolveContextFromHint(options?.locationHint, options?.workspaceId);
    try {
      const res = await this.client.rpc(revealInFileManagerRpc, {
        rawPath,
        baseDir: options?.baseDir ?? ctx.baseDir,
      });
      if (res.ok) {
        const name = res.resolvedPath.split(/[\\/]/).pop() || res.resolvedPath;
        this.pushToast(strings.toastRevealed(name), "success");
      } else {
        this.pushToast(strings.toastActionFailed(res.error ?? "Unknown error"), "error");
      }
    } catch (err) {
      this.pushToast(
        strings.toastActionFailed(err instanceof Error ? err.message : String(err)),
        "error",
      );
    }
  }

  async openInBesideEditor(
    rawPath: string,
    options?: {
      lineStart?: number;
      lineEnd?: number;
      workspaceId?: string | null;
      baseDir?: string;
      locationHint?: string | null;
      fallbackToPreview?: boolean;
    },
  ): Promise<boolean> {
    const strings = this.getStrings();
    const ctx = this.resolveContextFromHint(options?.locationHint, options?.workspaceId);
    const targetWorkspaceId = options?.workspaceId ?? ctx.workspaceId;
    const baseDir = options?.baseDir ?? ctx.baseDir;

    try {
      const resolved = await this.client.rpc(resolvePathRpc, {
        rawPath,
        baseDir,
      });
      if (this.disposed) return false;
      if (resolved.ambiguous) {
        this.pushToast(strings.toastAmbiguousPath(rawPath.trim()), "info");
        return false;
      }
      if (!resolved.exists) {
        if (options?.fallbackToPreview !== false) {
          await this.openFilePreview(rawPath, options);
        } else {
          this.pushToast(strings.toastActionFailed(resolved.error ?? "File not found"), "error");
        }
        return false;
      }

      const desc = describeFileType(resolved.extension, resolved.isDirectory);
      const isRichDockOnly =
        resolved.isDirectory ||
        desc.strategy === "html" ||
        desc.strategy === "csv" ||
        desc.strategy === "pdf" ||
        desc.strategy === "image" ||
        desc.strategy === "video" ||
        desc.strategy === "audio";

      if (targetWorkspaceId && resolved.inWorkspace && !isRichDockOnly) {
        const rawLineStart = options?.lineStart ?? resolved.lineStart;
        const rawLineEnd = options?.lineStart !== undefined ? options.lineEnd : resolved.lineEnd;
        const lineStart =
          typeof rawLineStart === "number" && Number.isFinite(rawLineStart) && rawLineStart >= 1
            ? Math.trunc(rawLineStart)
            : undefined;
        const lineEnd =
          lineStart !== undefined &&
          typeof rawLineEnd === "number" &&
          Number.isFinite(rawLineEnd) &&
          rawLineEnd >= lineStart
            ? Math.trunc(rawLineEnd)
            : undefined;
        try {
          const layout = this.client.workspaceLayout(targetWorkspaceId);
          layout.open(
            {
              panelId: "paseo/file",
              params: {
                path: resolved.path,
                ...(lineStart !== undefined ? { lineStart } : {}),
                ...(lineEnd !== undefined ? { lineEnd } : {}),
              },
            },
            { placement: { type: "beside" } },
          );
          this.upsertRecent({
            path: resolved.path,
            displayPath: resolved.displayPath,
            name: resolved.name,
            extension: resolved.extension,
            isDirectory: resolved.isDirectory,
            openedAt: Date.now(),
          });
          return true;
        } catch {
          // Fall back to File Dock preview when workspace layout is unavailable.
        }
      }

      if (options?.fallbackToPreview !== false) {
        await this.openFilePreview(resolved.path, {
          ...options,
          lineStart: options?.lineStart ?? resolved.lineStart,
          lineEnd: options?.lineStart !== undefined ? options.lineEnd : resolved.lineEnd,
        });
      }
      return false;
    } catch {
      if (options?.fallbackToPreview !== false) {
        await this.openFilePreview(rawPath, options);
      }
      return false;
    }
  }

  async resolvePathQuick(
    rawPath: string,
    options?: { baseDir?: string; workspaceId?: string | null; locationHint?: string | null },
  ): Promise<ResolvePathOutput | null> {
    const ctx = this.resolveContextFromHint(options?.locationHint, options?.workspaceId);
    const baseDir = options?.baseDir ?? ctx.baseDir;
    const key = `${baseDir ?? ""}\0${rawPath.trim()}`;
    const now = Date.now();
    const cached = this.quickResolveCache.get(key);
    if (cached && cached.expiresAt > now) {
      return cached.result;
    }
    const existing = this.quickResolveInFlight.get(key);
    if (existing) return existing;

    const task = this.client
      .rpc(resolvePathRpc, { rawPath, baseDir })
      .then((res) => {
        if (!this.disposed) {
          this.quickResolveCache.delete(key);
          this.quickResolveCache.set(key, { expiresAt: Date.now() + 15_000, result: res });
          while (this.quickResolveCache.size > 64) {
            const oldest = this.quickResolveCache.keys().next().value;
            if (!oldest) break;
            this.quickResolveCache.delete(oldest);
          }
        }
        return res;
      })
      .catch(() => null)
      .finally(() => {
        if (this.quickResolveInFlight.get(key) === task) {
          this.quickResolveInFlight.delete(key);
        }
      });
    this.quickResolveInFlight.set(key, task);
    return task;
  }

  async openExternal(
    rawPath: string,
    options?: {
      baseDir?: string;
      workspaceId?: string | null;
      locationHint?: string | null;
      editorApp?: EditorAppId;
      lineStart?: number;
    },
  ): Promise<void> {
    const strings = this.getStrings();
    const ctx = this.resolveContextFromHint(options?.locationHint, options?.workspaceId);
    try {
      const effectiveEditor = options?.editorApp ?? this.state.settings.preferredEditor;
      const res = await this.client.rpc(openExternalRpc, {
        rawPath,
        baseDir: options?.baseDir ?? ctx.baseDir,
        editorApp: effectiveEditor,
        ...(options?.lineStart !== undefined ? { lineStart: options.lineStart } : {}),
      });
      if (res.ok) {
        const name = res.resolvedPath.split(/[\\/]/).pop() || res.resolvedPath;
        const editorLabel =
          effectiveEditor !== "system" ? EDITOR_APP_LABELS[effectiveEditor] : undefined;
        this.pushToast(strings.toastOpenedExternal(name, editorLabel), "success");
      } else {
        this.pushToast(strings.toastActionFailed(res.error ?? "Unknown error"), "error");
      }
    } catch (err) {
      this.pushToast(
        strings.toastActionFailed(err instanceof Error ? err.message : String(err)),
        "error",
      );
    }
  }

  async copyPath(
    rawPath: string,
    mode: "full" | "name",
    options?: { baseDir?: string; workspaceId?: string | null; locationHint?: string | null },
  ): Promise<void> {
    const strings = this.getStrings();
    const ctx = this.resolveContextFromHint(options?.locationHint, options?.workspaceId);
    try {
      const resolved = await this.client.rpc(resolvePathRpc, {
        rawPath,
        baseDir: options?.baseDir ?? ctx.baseDir,
      });
      const text = mode === "name" ? resolved.name : resolved.path;
      try {
        await copyText(text);
      } catch {
        const ok = await copyTextWithWebFallback(text);
        if (!ok) {
          throw new Error("Clipboard unavailable");
        }
      }
      this.pushToast(mode === "name" ? strings.toastCopiedName : strings.toastCopiedPath, "success");
    } catch (err) {
      this.pushToast(
        strings.toastActionFailed(err instanceof Error ? err.message : String(err)),
        "error",
      );
    }
  }

  private async resolveTargetComposer(
    locationHint?: string | null,
    preferredWorkspaceId?: string | null,
  ): Promise<PluginComposer | null> {
    const ctx = this.resolveContextFromHint(locationHint, preferredWorkspaceId);

    // 0. Explicit New Workspace DOM hint: Paseo's `composers({ focused: true })` returns []
    // when agentId is null, so prioritize the mounted `"new-workspace"` live composer directly
    // instead of misrouting to a hidden background workspace's agent.
    if (ctx.hintMode === "new-workspace") {
      const newWsComposer = this.findLiveComposer((c) => c.context === "new-workspace");
      if (newWsComposer) return newWsComposer;
    }

    // 0b. Explicit Draft tab DOM hint: prioritize the matching workspace's live `"draft"`
    // composer BEFORE falling back to another running agent tab in that workspace.
    if (ctx.hintMode === "draft") {
      if (ctx.workspaceId) {
        const wsDraft = this.findLiveComposer(
          (c, wsId) => c.context === "draft" && wsId === ctx.workspaceId,
        );
        if (wsDraft) return wsDraft;
      }
      const anyDraft = this.findLiveComposer((c) => c.context === "draft");
      if (anyDraft) return anyDraft;
    }

    // 1. When an explicit workspaceId is provided (e.g. Preview Panel toolbar button),
    // target that workspace's active/available composer first so panel clicks
    // never misroute to a different workspace's composer.
    if (preferredWorkspaceId) {
      if (ctx.agentId) {
        const byAgent = this.client.composers({ agentId: ctx.agentId });
        if (byAgent.length > 0) return byAgent[0];
      }
      if (ctx.workspaceId) {
        for (const agent of this.agents.values()) {
          if (agent.workspaceId === ctx.workspaceId) {
            const found = this.client.composers({ agentId: agent.id });
            if (found.length > 0) return found[0];
          }
        }
        // Workspace with only a Draft tab mounted (no running agent yet)
        const wsDraft = this.findLiveComposer(
          (c, wsId) => wsId === ctx.workspaceId && c.context === "draft",
        );
        if (wsDraft) return wsDraft;
        const wsLive = this.findLiveComposer((_c, wsId) => wsId === ctx.workspaceId);
        if (wsLive) return wsLive;
      }
    }

    // 2. Focused composer directly from Paseo SDK (retry once after a short frame if DOM focus just fired)
    let focused = this.client.composers({ focused: true });
    if (focused.length > 0) return focused[0];

    await new Promise<void>((resolve) => setTimeout(resolve, 25));
    focused = this.client.composers({ focused: true });
    if (focused.length > 0) return focused[0];

    // 3. Embedded <AgentChat> or New Workspace / Draft surface with no focused running agent:
    // prefer the live mounted composer before falling back to any hidden background workspace state.
    if (ctx.hintMode === "embedded") {
      const liveEmbedded = this.findLiveComposer(() => true);
      if (liveEmbedded) return liveEmbedded;
    }
    if (!ctx.explicitAgentId && !ctx.explicitWorkspaceId) {
      const nonAgentLive = this.findLiveComposer(
        (c) => c.context === "new-workspace" || c.context === "draft",
      );
      if (nonAgentLive) return nonAgentLive;
    }
    if (ctx.explicitWorkspaceId && !ctx.explicitAgentId) {
      const wsDraft = this.findLiveComposer(
        (c, wsId) => c.context === "draft" && wsId === ctx.explicitWorkspaceId,
      );
      if (wsDraft) return wsDraft;
    }

    // 4. Active agent matched from DOM deck active tab / URL / tracked state
    if (ctx.agentId) {
      const byAgent = this.client.composers({ agentId: ctx.agentId });
      if (byAgent.length > 0) return byAgent[0];
    }

    // 5. Any agent in the active workspace
    if (ctx.workspaceId && ctx.hintMode !== "new-workspace") {
      for (const agent of this.agents.values()) {
        if (agent.workspaceId === ctx.workspaceId) {
          const found = this.client.composers({ agentId: agent.id });
          if (found.length > 0) return found[0];
        }
      }
    }

    // 6. Last live mounted composer registered via ComposerBridge (works in draft/new-workspace too!)
    return this.findLiveComposer(() => true);
  }

  async addFileToComposer(
    rawPath: string,
    options?: {
      modeOverride?: DropMode;
      lineStart?: number;
      lineEnd?: number;
      baseDir?: string;
      workspaceId?: string | null;
      locationHint?: string | null;
    },
  ): Promise<boolean> {
    const strings = this.getStrings();
    const composer = await this.resolveTargetComposer(
      options?.locationHint,
      options?.workspaceId,
    );
    if (!composer) {
      this.pushToast(strings.toastNoComposer, "warning");
      return false;
    }

    const ctx = this.resolveContextFromHint(options?.locationHint, options?.workspaceId);
    const mode = options?.modeOverride ?? this.state.settings.dropMode;

    try {
      const resolved = await this.client.rpc(resolvePathRpc, {
        rawPath,
        baseDir: options?.baseDir ?? ctx.baseDir,
      });

      const effective = {
        ...resolved,
        lineStart: options?.lineStart ?? resolved.lineStart,
        lineEnd: options?.lineEnd ?? resolved.lineEnd,
      };

      if (mode === "attachment") {
        const item = buildAttachmentFromResolved(effective);
        const already = composer.attachments.some(
          (a) => a.sourceId === FILE_DOCK_ATTACHMENT_SOURCE_ID && a.item.id === item.id,
        );
        if (already) {
          this.pushToast(strings.toastAlreadyAttached(effective.name), "info");
          void composer.focus().catch(() => undefined);
          return true;
        }
        try {
          composer.addAttachment({
            sourceId: FILE_DOCK_ATTACHMENT_SOURCE_ID,
            item,
          });
          void composer.focus().catch(() => undefined);
          this.pushToast(strings.toastAttachedPill(effective.name), "success");
          return true;
        } catch {
          // Fall back to inserting path text if a particular composer surface rejects plugin attachments
          const formatted = formatPathForComposer(effective.path, this.state.settings.pathInsertFormat);
          composer.insertText(formatted);
          void composer.focus().catch(() => undefined);
          this.pushToast(strings.toastInsertedPath(effective.name), "success");
          return true;
        }
      }

      const formatted = formatPathForComposer(effective.path, this.state.settings.pathInsertFormat);
      composer.insertText(formatted);
      void composer.focus().catch(() => undefined);
      this.pushToast(strings.toastInsertedPath(effective.name), "success");
      return true;
    } catch (err) {
      this.pushToast(
        strings.toastActionFailed(err instanceof Error ? err.message : String(err)),
        "error",
      );
      return false;
    }
  }

  async quoteSelectionToComposer(
    selectedText: string,
    options?: {
      fromPreviewPanel?: boolean;
      locationHint?: string | null;
    },
  ): Promise<boolean> {
    const strings = this.getStrings();
    const locale = this.getLocale();
    const info = analyzeQuoteText(selectedText);
    if (!info.cleaned) return false;

    const composer = await this.resolveTargetComposer(options?.locationHint);
    if (!composer) {
      this.pushToast(strings.toastNoComposer, "warning");
      return false;
    }

    const activeTab = options?.fromPreviewPanel
      ? this.state.tabs.find((t) => t.id === this.state.activeTabId) ?? this.state.tabs.at(-1) ?? null
      : null;
    const fallbackFilePanel =
      options?.fromPreviewPanel && !activeTab ? this.filePanelSources.at(-1) ?? null : null;
    const previewAttribution =
      activeTab && !activeTab.isDirectory
        ? {
            displayPath: activeTab.displayPath,
            extension: activeTab.extension,
            fileUrl: activeTab.data?.fileUrl,
            viewMode: activeTab.viewMode,
            desc: describeFileType(activeTab.extension, false),
          }
        : fallbackFilePanel
          ? {
              displayPath: fallbackFilePanel.path,
              extension: fallbackFilePanel.extension,
              fileUrl: undefined,
              viewMode: fallbackFilePanel.viewMode,
              desc: describeFileType(fallbackFilePanel.extension, false),
            }
          : null;

    const quoteMode = this.state.settings.quoteMode;
    const useAttachmentPill =
      quoteMode === "attachment" || (quoteMode === "smart" && info.isLong);

    if (useAttachmentPill) {
      const sourceLabel = previewAttribution?.displayPath;
      const language = previewAttribution
        ? previewAttribution.extension ||
          (previewAttribution.desc.language !== "plain"
            ? previewAttribution.desc.language
            : undefined)
        : undefined;

      const baseItem = buildQuoteAttachmentItem({
        cleaned: info.cleaned,
        lineCount: info.lineCount,
        charCount: info.charCount,
        previewLine: info.previewLine,
        sourceLabel,
        sourceFileUrl: previewAttribution?.fileUrl,
        language,
        locale,
      });

      let quotePreview: { quoteId: string; previewUrl: string; filePath: string } | null = null;
      try {
        quotePreview = await this.client.rpc(createQuotePreviewRpc, {
          title: baseItem.title,
          subtitle: baseItem.subtitle ?? baseItem.identifier,
          text: info.cleaned,
          sourceLabel,
          language,
          lineCount: info.lineCount,
          charCount: info.charCount,
          locale,
        });
      } catch {
        // If preview registration fails transiently, still attach with fallback
      }

      const item = quotePreview
        ? {
            ...baseItem,
            id: `pfd-quote:${quotePreview.quoteId}`,
            url: quotePreview.previewUrl,
          }
        : baseItem;

      if (quotePreview) {
        this.registeredQuotes.push({
          quoteId: quotePreview.quoteId,
          previewUrl: quotePreview.previewUrl,
          filePath: quotePreview.filePath,
          title: item.title,
          identifier: item.identifier,
        });
        if (this.registeredQuotes.length > 80) {
          this.registeredQuotes.shift();
        }
      }

      try {
        composer.addAttachment({
          sourceId: FILE_DOCK_QUOTE_SOURCE_ID,
          item,
        });
        void composer.focus().catch(() => undefined);
        this.pushToast(strings.toastQuotedAsPill(info.lineCount, info.charCount), "success");
        return true;
      } catch {
        // Fall through to compact inline quote if this composer surface does not support plugin attachments
      }
    }

    let quoteBlock: string;
    if (previewAttribution) {
      const isCodeSnippet =
        previewAttribution.desc.strategy === "code" ||
        previewAttribution.desc.strategy === "html" ||
        previewAttribution.viewMode === "source";
      if (isCodeSnippet) {
        const lang =
          previewAttribution.extension ||
          (previewAttribution.desc.language !== "plain" ? previewAttribution.desc.language : "");
        const fence = info.cleaned.includes("```") ? "````" : "```";
        quoteBlock = `> \`${previewAttribution.displayPath}\`\n${fence}${lang}\n${info.cleaned}\n${fence}\n\n`;
      } else {
        const quotedLines = info.cleaned
          .split("\n")
          .map((line) => `> ${line}`)
          .join("\n");
        quoteBlock = `> \`${previewAttribution.displayPath}\`\n${quotedLines}\n\n`;
      }
    } else {
      const quotedLines = info.cleaned
        .split("\n")
        .map((line) => (line.trim().length > 0 ? `> ${line}` : ">"))
        .join("\n");
      quoteBlock = `${quotedLines}\n\n`;
    }

    const existing = composer.prompt ?? "";
    const prefix =
      existing.length > 0 && !existing.endsWith("\n")
        ? "\n\n"
        : existing.length > 0 && !existing.endsWith("\n\n")
          ? "\n"
          : "";

    composer.insertText(`${prefix}${quoteBlock}`);
    void composer.focus().catch(() => undefined);
    this.pushToast(strings.toastQuotedSelection, "success");
    return true;
  }

  findRegisteredQuoteFilePath(href: string | null, cardText: string | null): string | null {
    if (href) {
      const exact = this.registeredQuotes.find((q) => q.previewUrl === href);
      if (exact) return exact.filePath;
    }
    const text = (cardText ?? "").replace(/\s+/g, " ").trim();
    if (!text) return null;
    for (let i = this.registeredQuotes.length - 1; i >= 0; i -= 1) {
      const q = this.registeredQuotes[i];
      if (text.includes(q.title) && text.includes(q.identifier)) {
        return q.filePath;
      }
    }
    return null;
  }

  async copySelectedText(selectedText: string): Promise<void> {
    const strings = this.getStrings();
    const cleaned = selectedText.trim();
    if (!cleaned) return;
    try {
      try {
        await copyText(cleaned);
      } catch {
        const ok = await copyTextWithWebFallback(cleaned);
        if (!ok) {
          throw new Error("Clipboard unavailable");
        }
      }
      this.pushToast(strings.toastCopiedSelection, "success");
    } catch (err) {
      this.pushToast(
        strings.toastActionFailed(err instanceof Error ? err.message : String(err)),
        "error",
      );
    }
  }

  async translateSelection(
    text: string,
    targetLang: "auto" | "zh-CN" | "en" = "auto",
  ): Promise<{
    ok: boolean;
    translated: string;
    sourceLang: string;
    targetLang: string;
    truncated?: boolean;
    error?: string;
  }> {
    try {
      return await this.client.rpc(translateSelectionRpc, {
        text: text.trim().slice(0, 2000),
        targetLang,
      });
    } catch (err) {
      return {
        ok: false,
        translated: "",
        sourceLang: "auto",
        targetLang: targetLang === "en" ? "en" : "zh-CN",
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  translateSelectionStream(
    text: string,
    targetLang: "auto" | "zh-CN" | "en" = "auto",
    onDelta?: (partial: {
      translated: string;
      sourceLang: string;
      targetLang: string;
    }) => void,
  ): {
    readonly promise: Promise<{
      ok: boolean;
      translated: string;
      sourceLang: string;
      targetLang: string;
      truncated?: boolean;
      error?: string;
    }>;
    readonly cancel: () => void;
  } {
    const cleaned = text.trim().slice(0, 2000);
    const fallbackTargetLang: "zh-CN" | "en" = targetLang === "en" ? "en" : "zh-CN";
    if (!cleaned) {
      return {
        promise: Promise.resolve({
          ok: false,
          translated: "",
          sourceLang: "auto",
          targetLang: fallbackTargetLang,
          error: "Empty text",
        }),
        cancel: () => undefined,
      };
    }
    if (
      this.state.settings.translationMode !== "openai_compatible" ||
      typeof this.client.subscribe !== "function"
    ) {
      return {
        promise: this.translateSelection(cleaned, targetLang),
        cancel: () => undefined,
      };
    }

    let settled = false;
    let streamReady = false;
    let fallbackStarted = false;
    let releaseHandle: (() => void) | null = null;
    let finishRef:
      | ((res: {
          ok: boolean;
          translated: string;
          sourceLang: string;
          targetLang: string;
          truncated?: boolean;
          error?: string;
        }) => void)
      | null = null;

    const promise = new Promise<{
      ok: boolean;
      translated: string;
      sourceLang: string;
      targetLang: string;
      truncated?: boolean;
      error?: string;
    }>((resolve) => {
      const finish = (res: {
        ok: boolean;
        translated: string;
        sourceLang: string;
        targetLang: string;
        truncated?: boolean;
        error?: string;
      }) => {
        if (settled) return;
        settled = true;
        try {
          releaseHandle?.();
        } catch {
          // Ignore cleanup errors.
        }
        releaseHandle = null;
        resolve(res);
      };
      finishRef = finish;

      const startFallback = (errMsg?: string) => {
        if (settled || fallbackStarted) return;
        fallbackStarted = true;
        void this.translateSelection(cleaned, targetLang).then(finish, () =>
          finish({
            ok: false,
            translated: "",
            sourceLang: "auto",
            targetLang: fallbackTargetLang,
            error: errMsg ?? "Translation stream failed",
          }),
        );
      };

      try {
        const handle = this.client.subscribe(
          translateSelectionStreamSub,
          { text: cleaned, targetLang },
          (event) => {
            if (settled) return;
            streamReady = true;
            if (event.kind === "delta") {
              onDelta?.({
                translated: event.translated,
                sourceLang: event.sourceLang,
                targetLang: event.targetLang,
              });
              return;
            }
            finish({
              ok: event.ok,
              translated: event.translated,
              sourceLang: event.sourceLang,
              targetLang: event.targetLang,
              ...(event.truncated ? { truncated: event.truncated } : {}),
              ...(event.error ? { error: event.error } : {}),
            });
          },
          {
            onClosed(closed) {
              if (settled) return;
              if (!streamReady) {
                startFallback(closed.error?.message);
                return;
              }
              finish({
                ok: false,
                translated: "",
                sourceLang: "auto",
                targetLang: fallbackTargetLang,
                error: closed.error?.message ?? "Translation stream closed unexpectedly",
              });
            },
          },
        );
        releaseHandle = () => handle();
        void handle.ready.then(
          () => {
            streamReady = true;
          },
          (err) => {
            if (!settled) {
              startFallback(err instanceof Error ? err.message : String(err));
            }
          },
        );
      } catch (err) {
        startFallback(err instanceof Error ? err.message : String(err));
      }
    });

    return {
      promise,
      cancel() {
        finishRef?.({
          ok: false,
          translated: "",
          sourceLang: "auto",
          targetLang: fallbackTargetLang,
          error: "cancelled",
        });
      },
    };
  }

  dispose(): void {
    this.disposed = true;
    if (this.startupSubTimer !== null) {
      clearTimeout(this.startupSubTimer);
      this.startupSubTimer = null;
    }
    this.entitySubscriptionsStarted = false;
    this.workspaceListObserverUnsub?.();
    this.workspaceListObserverUnsub = null;
    if (this.workspaceListSub) {
      void this.workspaceListSub.release();
      this.workspaceListSub = null;
    }
    this.workspaceUpdateUnsub?.();
    this.workspaceUpdateUnsub = null;

    this.agentListObserverUnsub?.();
    this.agentListObserverUnsub = null;
    if (this.agentListSub) {
      void this.agentListSub.release();
      this.agentListSub = null;
    }
    this.agentUpdateUnsub?.();
    this.agentUpdateUnsub = null;

    this.workspaces.clear();
    this.agents.clear();
    this.tabReqSeq.clear();
    this.quickResolveCache.clear();
    this.quickResolveInFlight.clear();
    this.listeners.clear();
    this.workspaceListeners.clear();
    this.sessionChangeListeners.clear();
    this.registeredQuotes.length = 0;
    this.liveComposers.length = 0;
    this.filePanelSources.length = 0;
    this.activeToasts.length = 0;
    this.activeSessionKey = null;
    this.state = {
      ...this.state,
      tabs: [],
      activeTabId: null,
      recentFiles: [],
    };
  }
}

export function useDockSnapshot(store: FileDockStore): DockSnapshot {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}
