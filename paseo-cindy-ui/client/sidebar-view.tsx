import type {
  PluginAgentSnapshot,
  PluginProjectSnapshot,
  PluginWorkspaceSnapshot,
} from "@getpaseo/plugin";
import {
  type AgentRef,
  type PluginSidebarViewProps,
  type ProjectRef,
  type WorkspaceRef,
  getPaseoClient,
  useAgent,
  useAgents,
  useHosts,
  usePaseo,
  useProject,
  useProjects,
  useRpc,
  useSettings,
  useWorkspace,
  useWorkspaces,
} from "@getpaseo/plugin/client";
import {
  Icon,
  ProjectIcon,
  ProviderIcon,
  ScrollView,
  TextInput,
  copyText,
  useToast,
  type ToastApi,
} from "@getpaseo/plugin/client/ui";
import {
  type MutableRefObject,
  type ReactElement,
  memo,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ViewProps,
} from "react-native";
import { deleteAgentRpc, deleteWorkspaceRpc } from "../shared/contracts";
import {
  MAX_COLLAPSED_PROJECTS,
  cindyUiSettings,
} from "../shared/settings";
import { type CindyStrings, getStrings, resolveLocale } from "./i18n";
import {
  getEngineSvgIcon,
  getRemoteSignalOverlaySvgIcon,
  hasCustomCindyIcon,
} from "./icons";
import {
  CINDY_COLORS,
  type CindySurfaceTokens,
  compactModelDisplayName,
  deriveCindySurfaceTokens,
  formatCompactRelativeTime,
  formatElapsedMmSs,
  formatShortEffortLabel,
  getEngineBrandColor,
  withAlpha,
} from "./palette";
import type { CindyRuntimeStore, ProviderCatalogEntry } from "./runtime-store";
import { useQueuedSettingsPatch } from "./use-queued-settings";
import {
  type CindyFloatingMenuSpec,
  attachCindyDelegatedContextMenu,
  attachCindySidebarRootFlag,
  copyTextOnWeb,
  disposeCindyContextMenu,
  isDocumentVisible,
  isWebFloatingMenuSupported,
  showCindyCenterWebToast,
  navigateToNewWorkspaceFallback,
  openCindyFloatingMenuAtElement,
  subscribeVisibilityChange,
  syncCindySidebarRowHoverBg,
} from "./web";
import {
  type CindyArchiveResult,
  type CindyArchiveWarning,
  type CindyWorkspaceActionTarget,
  CindyWorkspaceActionsModal,
  type CindyWorkspaceMenuCallbacks,
  type CindyWorkspaceMenuMode,
} from "./workspace-actions-modal";

/** Avoid Theme Studio zhUiPatch & File Dock mutating Cindy's sidebar UI. */
const TS_IGNORE = (
  Platform.OS === "web" ? { dataSet: { tsIgnore: "1", pfdIgnore: "1" } } : {}
) as Pick<ViewProps, never>;

const CINDY_SIDEBAR_ROOT_WEB = (
  Platform.OS === "web" ? { dataSet: { tsIgnore: "1", pfdIgnore: "1", cindySidebar: "1" } } : {}
) as Pick<ViewProps, never>;

const CINDY_INK_FOLDER_WEB = (
  Platform.OS === "web" ? { dataSet: { tsIgnore: "1", pfdIgnore: "1", cindyInk: "folder" } } : {}
) as Pick<ViewProps, never>;

const CINDY_INK_PRIMARY_WEB = (
  Platform.OS === "web" ? { dataSet: { tsIgnore: "1", pfdIgnore: "1", cindyInk: "primary" } } : {}
) as Pick<ViewProps, never>;

const CINDY_INK_MUTED_WEB = (
  Platform.OS === "web" ? { dataSet: { tsIgnore: "1", pfdIgnore: "1", cindyInk: "muted" } } : {}
) as Pick<ViewProps, never>;

const ROW_TITLE_IDLE_WEB = (
  Platform.OS === "web"
    ? { dataSet: { tsIgnore: "1", pfdIgnore: "1", cindyRowTitle: "idle", cindyInk: "primary" } }
    : {}
) as Pick<ViewProps, never>;

const SEARCH_DEBOUNCE_MS = 150;
const MAX_PARSED_MS_CACHE = 2048;
const parsedMsCache = new Map<string, number>();

const ARCHIVED_PAGE_SIZE = 100;
const MAX_ARCHIVED_PAGES = 5;
const MAX_ARCHIVED_HOSTS = 16;
const MAX_ARCHIVED_ITEMS = 120;
const INITIAL_ARCHIVED_VISIBLE = 25;
const ARCHIVED_VISIBLE_STEP = 25;
const PARENT_LABEL_KEYS = ["paseo.parent-agent-id", "parentAgentId", "parent_agent_id"] as const;

type HostPaseoApi = ReturnType<typeof getPaseoClient>;

interface ArchivedAgentItem {
  readonly kind: "agent" | "empty-workspace";
  readonly id: string;
  readonly hostId: string;
  readonly workspaceId: string;
  readonly title: string;
  readonly secondaryTitle: string | null;
  readonly projectName: string;
  readonly directory: string | null;
  readonly isManagedDirectory: boolean;
  readonly provider: string | null;
  readonly model: string | null;
  readonly archivedMs: number;
}

function extractParentAgentId(agent: {
  labels?: Record<string, string>;
  parentAgentId?: unknown;
}): string | null {
  const labels = agent.labels;
  if (labels) {
    for (const key of PARENT_LABEL_KEYS) {
      const val = labels[key];
      if (typeof val === "string" && val.trim()) return val.trim();
    }
  }
  return typeof agent.parentAgentId === "string" && agent.parentAgentId.trim()
    ? agent.parentAgentId.trim()
    : null;
}

function extractFolderName(cwd: string | null | undefined): string {
  if (!cwd) return "";
  const clean = cwd.replace(/[\\/]+$/, "");
  if (!clean) return cwd;
  const parts = clean.split(/[\\/]/);
  return parts[parts.length - 1] || clean;
}

const GENERATED_WORKSPACE_FOLDER_RE = /^wks_[0-9a-f]{8,}$/i;
const MANAGED_STANDALONE_PATH_RE = /(?:^|[\\/])\.paseo[\\/]workspaces[\\/]wks_[0-9a-f]+(?:[\\/]|$)/i;

function isGeneratedWorkspaceFolderName(name: string | null | undefined): boolean {
  return Boolean(name && GENERATED_WORKSPACE_FOLDER_RE.test(name.trim()));
}

function isManagedStandalonePath(dir: string | null | undefined): boolean {
  return Boolean(dir && MANAGED_STANDALONE_PATH_RE.test(dir));
}

const BREATHING_ATTR = (
  Platform.OS === "web" ? { dataSet: { cindyBreathing: "1" } } : {}
) as Pick<ViewProps, never>;

const ROW_ACTIONS_WEB = (
  Platform.OS === "web" ? { dataSet: { cindyRowActions: "1" } } : {}
) as Pick<ViewProps, never>;

const ROW_META_WEB = (
  Platform.OS === "web" ? { dataSet: { cindyRowMeta: "1" } } : {}
) as Pick<ViewProps, never>;

function buildRowWebAttrs(rowMenuKey: string, isActive = false): Pick<ViewProps, never> {
  if (Platform.OS !== "web") return {};
  return {
    dataSet: {
      cindyHoverRow: "1",
      cindySidebarRow: "1",
      cindyRowKey: rowMenuKey,
      cindyRowActive: isActive ? "1" : "0",
    },
  } as Pick<ViewProps, never>;
}

function isStateHovered(state: unknown): boolean {
  return Boolean(
    state && typeof state === "object" && (state as { hovered?: boolean }).hovered,
  );
}

// ============================================================================
// Shared On-Demand Clocks (zero CPU when no running rows or window is hidden)
// ============================================================================
const runningTickListeners = new Set<() => void>();
const relativeTickListeners = new Set<() => void>();
let runningTimer: ReturnType<typeof setInterval> | null = null;
let relativeTimer: ReturnType<typeof setInterval> | null = null;
let visibilityCleanup: (() => void) | null = null;

function notifyAll(set: ReadonlySet<() => void>): void {
  if (!isDocumentVisible()) return;
  for (const fn of Array.from(set)) fn();
}

function startRunningTimerIfNeeded(): void {
  if (runningTimer || runningTickListeners.size === 0 || !isDocumentVisible()) return;
  runningTimer = setInterval(() => notifyAll(runningTickListeners), 1_000);
}

function stopRunningTimer(): void {
  if (runningTimer) {
    clearInterval(runningTimer);
    runningTimer = null;
  }
}

function startRelativeTimerIfNeeded(): void {
  if (relativeTimer || relativeTickListeners.size === 0 || !isDocumentVisible()) return;
  relativeTimer = setInterval(() => notifyAll(relativeTickListeners), 60_000);
}

function stopRelativeTimer(): void {
  if (relativeTimer) {
    clearInterval(relativeTimer);
    relativeTimer = null;
  }
}

function ensureVisibilityHook(): void {
  if (visibilityCleanup) return;
  visibilityCleanup = subscribeVisibilityChange((visible) => {
    if (!visible) {
      stopRunningTimer();
      stopRelativeTimer();
      return;
    }
    notifyAll(runningTickListeners);
    notifyAll(relativeTickListeners);
    startRunningTimerIfNeeded();
    startRelativeTimerIfNeeded();
  });
}

function cleanupVisibilityHookIfIdle(): void {
  if (runningTickListeners.size === 0 && relativeTickListeners.size === 0) {
    visibilityCleanup?.();
    visibilityCleanup = null;
  }
}

function subscribeRunningClock(listener: () => void): () => void {
  runningTickListeners.add(listener);
  ensureVisibilityHook();
  startRunningTimerIfNeeded();
  return () => {
    runningTickListeners.delete(listener);
    if (runningTickListeners.size === 0) {
      stopRunningTimer();
    }
    cleanupVisibilityHookIfIdle();
  };
}

function subscribeRelativeClock(listener: () => void): () => void {
  relativeTickListeners.add(listener);
  ensureVisibilityHook();
  startRelativeTimerIfNeeded();
  return () => {
    relativeTickListeners.delete(listener);
    if (relativeTickListeners.size === 0) {
      stopRelativeTimer();
    }
    cleanupVisibilityHookIfIdle();
  };
}

export function disposeCindySidebarClocks(): void {
  stopRunningTimer();
  stopRelativeTimer();
  visibilityCleanup?.();
  visibilityCleanup = null;
  runningTickListeners.clear();
  relativeTickListeners.clear();
  parsedMsCache.clear();
}

// ============================================================================
// Pure Formatting, Ranking & Selector Helpers
// ============================================================================

function parseMs(iso: string | null | undefined): number {
  if (!iso) return 0;
  const cached = parsedMsCache.get(iso);
  if (cached !== undefined) return cached;
  const ms = Date.parse(iso);
  const normalized = Number.isFinite(ms) ? ms : 0;
  if (parsedMsCache.size >= MAX_PARSED_MS_CACHE) {
    const oldest = parsedMsCache.keys().next().value;
    if (oldest !== undefined) parsedMsCache.delete(oldest);
  }
  parsedMsCache.set(iso, normalized);
  return normalized;
}

function pickWorkspaceActivityMs(ws: Pick<PluginWorkspaceSnapshot, "lastPromptAt" | "statusEnteredAt" | "createdAt">): number {
  return Math.max(
    parseMs(ws.lastPromptAt),
    parseMs(ws.statusEnteredAt),
    parseMs(ws.createdAt),
  );
}

function agentActivityMs(a: Pick<PluginAgentSnapshot, "lastActivityAt" | "updatedAt" | "createdAt">): number {
  return Math.max(
    parseMs(a.lastActivityAt),
    parseMs(a.updatedAt),
    parseMs(a.createdAt),
  );
}

interface WorkspaceRowSlice {
  readonly id: string;
  readonly hostId: string;
  readonly projectKey: string;
  readonly title: string | null;
  readonly name: string;
  readonly projectDisplayName: string;
  readonly directory: string;
  readonly kind: PluginWorkspaceSnapshot["kind"];
  readonly indicator: PluginWorkspaceSnapshot["indicator"];
  readonly indicatorLabel: string | null;
  readonly pinnedAt: string | null;
  readonly branch: string | null;
  readonly background: boolean;
  readonly archivingAt: string | null;
  readonly statusEnteredAt: string | null;
  readonly lastPromptAt: string | null;
  readonly createdAt: string | null;
}

const PROJECTLESS_GROUP_KEY = "__cindy_projectless__";

function selectWorkspaceRow(ws: PluginWorkspaceSnapshot): WorkspaceRowSlice {
  return {
    id: ws.id,
    hostId: ws.hostId,
    projectKey: ws.project?.key ?? PROJECTLESS_GROUP_KEY,
    title: ws.title,
    name: ws.name ?? "",
    projectDisplayName: ws.projectDisplayName ?? "",
    directory: ws.directory,
    kind: ws.kind,
    indicator: ws.indicator,
    indicatorLabel: ws.indicatorLabel ?? null,
    pinnedAt: ws.pinnedAt,
    branch: ws.branch,
    background: ws.background,
    archivingAt: ws.archivingAt,
    statusEnteredAt: ws.statusEnteredAt,
    lastPromptAt: ws.lastPromptAt,
    createdAt: ws.createdAt,
  };
}

function selectWorkspaceRowEqual(
  a: WorkspaceRowSlice | null,
  b: WorkspaceRowSlice | null,
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.id === b.id &&
    a.hostId === b.hostId &&
    a.projectKey === b.projectKey &&
    a.title === b.title &&
    a.name === b.name &&
    a.projectDisplayName === b.projectDisplayName &&
    a.directory === b.directory &&
    a.kind === b.kind &&
    a.indicator === b.indicator &&
    a.indicatorLabel === b.indicatorLabel &&
    a.pinnedAt === b.pinnedAt &&
    a.branch === b.branch &&
    a.background === b.background &&
    a.archivingAt === b.archivingAt &&
    a.statusEnteredAt === b.statusEnteredAt &&
    a.lastPromptAt === b.lastPromptAt &&
    a.createdAt === b.createdAt
  );
}

interface PrimaryAgentRowSlice {
  readonly title: string | null;
  readonly provider: string;
  readonly model: string | null;
  readonly thinkingOptionId: string | null;
  readonly status: PluginAgentSnapshot["status"];
  readonly backgroundWorkCount: number;
  /** Stable fallback start timestamp while running (ignores per-chunk lastActivityAt ticks). */
  readonly runningFallbackStartMs: number;
  /** Idle activity timestamp (zeroed while running so streaming chunks never re-render rows). */
  readonly idleActivityMs: number;
}

function extractAgentBackgroundWorkCount(a: PluginAgentSnapshot): number {
  const rawWaitingOn = (a as { waitingOn?: unknown }).waitingOn;
  if (typeof rawWaitingOn === "number" && Number.isFinite(rawWaitingOn)) {
    return Math.max(0, Math.floor(rawWaitingOn));
  }
  const bg = a.backgroundWork as
    | { count?: unknown; runningCount?: unknown; heartbeatCount?: unknown }
    | undefined;
  if (typeof bg?.runningCount === "number" && Number.isFinite(bg.runningCount)) {
    return Math.max(0, Math.floor(bg.runningCount));
  }
  if (typeof bg?.count === "number" && Number.isFinite(bg.count)) {
    const hb =
      typeof bg.heartbeatCount === "number" && Number.isFinite(bg.heartbeatCount)
        ? Math.floor(bg.heartbeatCount)
        : 0;
    return Math.max(0, Math.floor(bg.count) - hb);
  }
  return 0;
}

function selectPrimaryAgent(a: PluginAgentSnapshot): PrimaryAgentRowSlice {
  const isStreaming = a.status === "running" || a.status === "initializing";
  return {
    title: a.title,
    provider: a.provider,
    model: a.model,
    thinkingOptionId: a.thinkingOptionId,
    status: a.status,
    backgroundWorkCount: extractAgentBackgroundWorkCount(a),
    runningFallbackStartMs: isStreaming ? parseMs(a.createdAt) : 0,
    idleActivityMs: isStreaming ? 0 : agentActivityMs(a),
  };
}

function selectPrimaryAgentEqual(
  a: PrimaryAgentRowSlice | null,
  b: PrimaryAgentRowSlice | null,
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.title === b.title &&
    a.provider === b.provider &&
    a.model === b.model &&
    a.thinkingOptionId === b.thinkingOptionId &&
    a.status === b.status &&
    a.backgroundWorkCount === b.backgroundWorkCount &&
    a.runningFallbackStartMs === b.runningFallbackStartMs &&
    a.idleActivityMs === b.idleActivityMs
  );
}

interface CindyRowDisplayConfig {
  readonly sidebarShowRemoteSignal: boolean;
  readonly sidebarShowModelSubtitle: boolean;
  readonly sidebarShowBranch: boolean;
  readonly sidebarShowTimestamps: boolean;
  readonly sidebarBreathingRunning: boolean;
  readonly sidebarCompact: boolean;
}

function sameStringArray(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function sameStringSet(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  if (a.size !== b.size) return false;
  for (const item of a) {
    if (!b.has(item)) return false;
  }
  return true;
}

function rankPrimaryAgent(agent: PluginAgentSnapshot): number {
  switch (agent.status) {
    case "running":
      return 6;
    case "initializing":
      return 5;
    case "idle": {
      const waiting = extractAgentBackgroundWorkCount(agent);
      return waiting > 0 ? 4.5 : 4;
    }
    case "error":
      return 3;
    case "closed":
      return 2;
    default:
      return 1;
  }
}

function isWorkspaceInProgress(w: PluginWorkspaceSnapshot): boolean {
  return w.indicator === "running" || w.indicator === "waiting";
}

function rankActiveWorkspace(w: PluginWorkspaceSnapshot): number {
  if (w.indicator === "running") return 2;
  if (w.indicator === "waiting") return 1;
  return 0;
}

function selectProjectTitle(p: PluginProjectSnapshot): string {
  return p.displayName;
}

function selectWorkspaceProjectRef(ws: PluginWorkspaceSnapshot): ProjectRef | undefined {
  return ws.project ?? undefined;
}

function selectWorkspaceProjectRefEqual(
  a: ProjectRef | null | undefined,
  b: ProjectRef | null | undefined,
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.key === b.key;
}

function sanitizeDomId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, "_");
}

// ============================================================================
// Isolated Clock Labels (prevents row/list re-renders on clock ticks)
// ============================================================================

const RunningElapsedLabel = memo(function RunningElapsedLabel({
  startedAtMs,
  color,
}: {
  startedAtMs: number;
  color: string;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => subscribeRunningClock(() => setNow(Date.now())), []);
  const text = formatElapsedMmSs(startedAtMs > 0 ? now - startedAtMs : 0);
  return (
    <Text style={[styles.rowTime, { color }]} numberOfLines={1}>
      {text}
    </Text>
  );
});

const IdleRelativeLabel = memo(function IdleRelativeLabel({
  timestampMs,
  color,
  strings,
}: {
  timestampMs: number;
  color: string;
  strings: CindyStrings;
}) {
  const [text, setText] = useState(() =>
    formatCompactRelativeTime(timestampMs, Date.now(), strings),
  );
  const latestRef = useRef({ timestampMs, strings });
  latestRef.current = { timestampMs, strings };

  useEffect(() => {
    const next = formatCompactRelativeTime(timestampMs, Date.now(), strings);
    setText((prev) => (prev === next ? prev : next));
  }, [timestampMs, strings]);

  useEffect(
    () =>
      subscribeRelativeClock(() => {
        const { timestampMs: ts, strings: str } = latestRef.current;
        const next = formatCompactRelativeTime(ts, Date.now(), str);
        setText((prev) => (prev === next ? prev : next));
      }),
    [],
  );

  if (!text) return null;
  return (
    <Text style={[styles.rowTime, { color }]} numberOfLines={1}>
      {text}
    </Text>
  );
});

// ============================================================================
// Collapsible Project Folder Header (Cindy Minimal + Paseo Folder Workflow)
// ============================================================================

const ProjectTitleText = memo(function ProjectTitleText({
  projectRef,
  fallbackTitle,
  color,
  collapsed,
}: {
  projectRef: ProjectRef;
  fallbackTitle: string;
  color: string;
  collapsed: boolean;
}) {
  const displayName = useProject(projectRef, selectProjectTitle);
  return (
    <Text
      numberOfLines={1}
      style={[
        styles.folderTitle,
        { color, fontWeight: collapsed ? "500" : "600" },
      ]}
      {...CINDY_INK_FOLDER_WEB}
    >
      {displayName || fallbackTitle}
    </Text>
  );
});

const FallbackWorkspaceProjectIcon = memo(function FallbackWorkspaceProjectIcon({
  workspaceRef,
  folderName,
  collapsed,
  tokens,
}: {
  workspaceRef: WorkspaceRef;
  folderName: string;
  collapsed: boolean;
  tokens: CindySurfaceTokens;
}) {
  const projectRef = useWorkspace(
    workspaceRef,
    selectWorkspaceProjectRef,
    selectWorkspaceProjectRefEqual,
  );
  if (typeof ProjectIcon === "function" && projectRef) {
    return (
      <View style={styles.folderIconSlot} {...TS_IGNORE}>
        <ProjectIcon project={projectRef} size={15} displayName={folderName} />
      </View>
    );
  }
  return (
    <Icon
      name={collapsed ? "Folder" : "FolderOpen"}
      size={13}
      color={collapsed ? tokens.textTertiary : tokens.textSecondary}
    />
  );
});

const CindyProjectFolderHeader = memo(function CindyProjectFolderHeader({
  groupKey,
  projectRef,
  firstWorkspaceRef,
  fallbackTitle,
  count,
  collapsed,
  showProjectIcon,
  tokens,
  onToggleCollapse,
  onOpenProject,
}: {
  groupKey: string;
  projectRef: ProjectRef | null;
  firstWorkspaceRef: WorkspaceRef | null;
  fallbackTitle: string;
  count: number;
  collapsed: boolean;
  showProjectIcon: boolean;
  tokens: CindySurfaceTokens;
  onToggleCollapse: (key: string) => void;
  onOpenProject: (ref: ProjectRef) => void;
}) {
  return (
    <View style={styles.folderHeaderRow} {...TS_IGNORE}>
      <Pressable
        accessibilityRole="button"
        onPress={() => onToggleCollapse(groupKey)}
        style={(state) => [
          styles.folderMainBtn,
          {
            backgroundColor: state.pressed
              ? tokens.selectedBg
              : isStateHovered(state)
                ? tokens.hoverBg
                : "transparent",
          },
        ]}
      >
        <Icon
          name={collapsed ? "ChevronRight" : "ChevronDown"}
          size={12.5}
          color={tokens.textTertiary}
        />
        {showProjectIcon && typeof ProjectIcon === "function" && projectRef ? (
          <View style={styles.folderIconSlot} {...TS_IGNORE}>
            <ProjectIcon
              project={projectRef}
              size={15}
              displayName={fallbackTitle}
            />
          </View>
        ) : showProjectIcon && typeof ProjectIcon === "function" && firstWorkspaceRef ? (
          <FallbackWorkspaceProjectIcon
            workspaceRef={firstWorkspaceRef}
            folderName={fallbackTitle}
            collapsed={collapsed}
            tokens={tokens}
          />
        ) : (
          <Icon
            name={collapsed ? "Folder" : "FolderOpen"}
            size={13}
            color={collapsed ? tokens.textTertiary : tokens.textSecondary}
          />
        )}
        {projectRef ? (
          <ProjectTitleText
            projectRef={projectRef}
            fallbackTitle={fallbackTitle}
            color={tokens.textPrimary}
            collapsed={collapsed}
          />
        ) : (
          <Text
            numberOfLines={1}
            style={[
              styles.folderTitle,
              {
                color: tokens.textPrimary,
                fontWeight: collapsed ? "500" : "600",
              },
            ]}
            {...CINDY_INK_FOLDER_WEB}
          >
            {fallbackTitle}
          </Text>
        )}
        <Text style={[styles.folderCount, { color: tokens.textTertiary }]}>
          {count}
        </Text>
      </Pressable>

      {projectRef ? (
        <Pressable
          accessibilityRole="button"
          hitSlop={4}
          onPress={() => onOpenProject(projectRef)}
          style={(state) => [
            styles.folderPlusBtn,
            {
              backgroundColor: state.pressed
                ? tokens.selectedBg
                : isStateHovered(state)
                  ? tokens.hoverBg
                  : "transparent",
            },
          ]}
        >
          <Icon name="Plus" size={12.5} color={tokens.textTertiary} />
        </Pressable>
      ) : null}
    </View>
  );
});

// ============================================================================
// Single Cindy Workspace Row (delegated right-click + hover quick actions)
// ============================================================================

type RegisterRowMenuFn = (
  rowKey: string,
  getSpec: (() => CindyFloatingMenuSpec) | null,
) => void;

interface CindyRowInnerProps {
  ws: WorkspaceRowSlice;
  wsRef: WorkspaceRef;
  rowSection: string;
  primaryAgentRef: AgentRef | null;
  primaryAgent: PrimaryAgentRowSlice | null;
  isActive: boolean;
  isRemoteHost: boolean;
  hostLabel: string | null;
  compactPlatform: boolean;
  displayConfig: CindyRowDisplayConfig;
  providers: readonly ProviderCatalogEntry[];
  tokens: CindySurfaceTokens;
  strings: CindyStrings;
  store: CindyRuntimeStore;
  indented: boolean;
  menuCallbacks: CindyWorkspaceMenuCallbacks;
  registerRowMenu: RegisterRowMenuFn;
  onOpenWorkspace: (ref: WorkspaceRef) => void;
  onOpenAgent: (ref: AgentRef) => void;
  onQuickArchive: (
    target: CindyWorkspaceActionTarget,
    anchorEl: unknown,
    anchorDomId: string,
  ) => void;
  onOpenFallbackModal: (
    target: CindyWorkspaceActionTarget,
    mode: CindyWorkspaceMenuMode,
  ) => void;
}

const CindyWorkspaceRowView = memo(function CindyWorkspaceRowView({
  ws,
  wsRef,
  rowSection,
  primaryAgentRef,
  primaryAgent,
  isActive,
  isRemoteHost,
  hostLabel,
  compactPlatform,
  displayConfig,
  providers: _providers,
  tokens,
  strings,
  store,
  indented,
  menuCallbacks,
  registerRowMenu,
  onOpenWorkspace,
  onOpenAgent,
  onQuickArchive,
  onOpenFallbackModal,
}: CindyRowInnerProps) {
  const iconUid = useId();
  const rowRef = useRef<View | null>(null);
  const archiveBtnRef = useRef<View | null>(null);
  const moreBtnRef = useRef<View | null>(null);
  const pressInCommittedAtRef = useRef(0);

  const rowMenuKey = useMemo(
    () => `cindy-${rowSection}-${sanitizeDomId(wsRef.key)}`,
    [rowSection, wsRef.key],
  );
  const archiveBtnDomId = `${rowMenuKey}-archive`;
  const moreBtnDomId = `${rowMenuKey}-more`;
  const rowWebAttrs = useMemo(() => buildRowWebAttrs(rowMenuKey, isActive), [rowMenuKey, isActive]);

  const isProjectless = ws.projectKey === PROJECTLESS_GROUP_KEY;
  const isManagedDirectory =
    ws.kind === "directory" && (isProjectless || isManagedStandalonePath(ws.directory));
  const safeWsName = isGeneratedWorkspaceFolderName(ws.name) ? "" : ws.name;
  const safeProjectDisplay = isProjectless
    ? strings.sectionNoProject
    : ws.projectDisplayName || safeWsName || strings.sectionNoProject;
  const title = (
    ws.title ||
    primaryAgent?.title ||
    safeWsName ||
    ws.projectDisplayName ||
    strings.sectionNoProject ||
    ws.id
  ).trim();
  const provider = primaryAgent?.provider ?? null;
  const modelId = primaryAgent?.model ?? null;
  const modelMeta = store.findModelInfo(provider, modelId);
  const compactModel = compactModelDisplayName(modelId, modelMeta?.label);
  const effortShort = formatShortEffortLabel(primaryAgent?.thinkingOptionId, strings);

  const isRunning =
    ws.indicator === "running" ||
    primaryAgent?.status === "running" ||
    primaryAgent?.status === "initializing";
  const backgroundWorkCount = primaryAgent?.backgroundWorkCount ?? 0;

  const buildActionTarget = useCallback((): CindyWorkspaceActionTarget => {
    const modelLabel = [compactModel, effortShort].filter(Boolean).join(" · ") || null;
    const effectiveIndicator: PluginWorkspaceSnapshot["indicator"] = isRunning
      ? "running"
      : backgroundWorkCount > 0 && (ws.indicator === null || ws.indicator === "done")
        ? "waiting"
        : ws.indicator;
    return {
      ref: wsRef,
      workspaceId: ws.id,
      agentId: primaryAgentRef?.id ?? null,
      hostId: ws.hostId,
      projectKey: ws.projectKey,
      title,
      defaultName: safeWsName || ws.projectDisplayName || strings.sectionNoProject,
      hasCustomTitle: Boolean(ws.title && ws.title.trim().length > 0),
      projectDisplayName: safeProjectDisplay,
      directory: ws.directory || null,
      kind: ws.kind,
      isManagedDirectory,
      indicator: effectiveIndicator,
      pinned: ws.pinnedAt !== null,
      isArchived: false,
      modelLabel,
      allowDelete: !isRemoteHost,
    };
  }, [
    wsRef,
    ws,
    primaryAgentRef,
    title,
    safeWsName,
    safeProjectDisplay,
    isManagedDirectory,
    strings.sectionNoProject,
    compactModel,
    effortShort,
    isRunning,
    backgroundWorkCount,
    isRemoteHost,
  ]);

  const buildMenuSpec = useCallback(
    (initialMode?: CindyWorkspaceMenuMode): CindyFloatingMenuSpec => ({
      target: buildActionTarget(),
      tokens,
      strings,
      callbacks: menuCallbacks,
      initialMode,
    }),
    [buildActionTarget, tokens, strings, menuCallbacks],
  );

  // Register row spec builder in the root container's delegated contextmenu map (0 per-row listeners)
  const menuSpecRef = useRef<() => CindyFloatingMenuSpec>(() => buildMenuSpec("menu"));
  menuSpecRef.current = () => buildMenuSpec("menu");

  useEffect(() => {
    registerRowMenu(rowMenuKey, () => menuSpecRef.current());
    return () => {
      registerRowMenu(rowMenuKey, null);
    };
  }, [registerRowMenu, rowMenuKey]);

  const openMenuAtTrigger = useCallback(
    (anchorEl: unknown, anchorDomId: string, initialMode: CindyWorkspaceMenuMode = "menu") => {
      if (
        isWebFloatingMenuSupported() &&
        openCindyFloatingMenuAtElement(anchorEl, anchorDomId, buildMenuSpec(initialMode))
      ) {
        return;
      }
      onOpenFallbackModal(buildActionTarget(), initialMode);
    },
    [buildMenuSpec, buildActionTarget, onOpenFallbackModal],
  );

  const isNeedsInput = !isRunning && ws.indicator === "needs_input";
  const isFailed =
    !isRunning && !isNeedsInput && (ws.indicator === "failed" || primaryAgent?.status === "error");
  const isWaiting =
    !isRunning &&
    !isNeedsInput &&
    !isFailed &&
    (ws.indicator === "waiting" || backgroundWorkCount > 0);
  const isAttention =
    !isRunning && !isNeedsInput && !isFailed && !isWaiting && ws.indicator === "attention";

  const waitingColor = tokens.dark
    ? CINDY_COLORS.statusWaitingDark
    : CINDY_COLORS.statusWaiting;
  const trimmedIndicatorLabel = ws.indicatorLabel?.trim() ?? "";
  const waitingCountSuffix =
    backgroundWorkCount > 0
      ? ` ${backgroundWorkCount}`
      : trimmedIndicatorLabel &&
          trimmedIndicatorLabel.toLowerCase() !== "waiting" &&
          trimmedIndicatorLabel !== strings.statusWaiting &&
          trimmedIndicatorLabel.length <= 8
        ? ` · ${trimmedIndicatorLabel}`
        : "";
  const waitingBadgeLabel = `${strings.statusWaiting}${waitingCountSuffix}`;
  const waitingA11yLabel =
    trimmedIndicatorLabel &&
    trimmedIndicatorLabel.toLowerCase() !== strings.statusWaiting.toLowerCase()
      ? `${strings.statusWaiting} (${trimmedIndicatorLabel})`
      : backgroundWorkCount > 0
        ? `${strings.statusWaiting} (${backgroundWorkCount})`
        : strings.statusWaiting;

  const showRemoteArc = isRemoteHost && displayConfig.sidebarShowRemoteSignal;
  const showBrandColor = !isRunning && isActive;
  const iconColor = isRunning
    ? CINDY_COLORS.thinkingOrange
    : showBrandColor
      ? getEngineBrandColor(
          provider,
          tokens.dark,
          isActive ? tokens.textEmphasis : tokens.textSecondary,
        )
      : isWaiting
        ? waitingColor
        : tokens.textSecondary;
  const useNativeProviderIcon =
    Boolean(provider) &&
    !hasCustomCindyIcon(provider, modelId) &&
    typeof ProviderIcon === "function";
  const engineIcon = useNativeProviderIcon
    ? null
    : getEngineSvgIcon(provider, modelId, {
        color: iconColor,
        remote: showRemoteArc,
        multicolor: showBrandColor,
        gradientKey: `sb-${iconUid}`,
      });
  const remoteOverlayIcon =
    useNativeProviderIcon && showRemoteArc ? getRemoteSignalOverlaySvgIcon(iconColor) : null;

  const subtitleParts: string[] = [];
  if (displayConfig.sidebarShowModelSubtitle && (isRunning || isWaiting || isActive)) {
    if (isRemoteHost && hostLabel) subtitleParts.push(hostLabel);
    if (compactModel) subtitleParts.push(compactModel);
    if (effortShort) subtitleParts.push(effortShort);
  }
  if (displayConfig.sidebarShowBranch && ws.branch) {
    subtitleParts.push(ws.branch);
  }
  const subtitle = subtitleParts.join(" · ");

  const runningStartMs =
    parseMs(ws.statusEnteredAt) ||
    parseMs(ws.lastPromptAt) ||
    (primaryAgent?.runningFallbackStartMs ?? 0);
  const lastActivityMs = Math.max(
    pickWorkspaceActivityMs(ws),
    primaryAgent?.idleActivityMs ?? 0,
  );

  const handlePress = () => {
    if (primaryAgentRef) {
      onOpenAgent(primaryAgentRef);
    } else {
      onOpenWorkspace(wsRef);
    }
  };

  // Match Paseo v0.21.4 (#12323): open workspaces immediately on primary mouse-down in the docked web sidebar.
  const canCommitOnPressIn = Platform.OS === "web" && !compactPlatform;
  const handlePressIn = (e: { nativeEvent?: unknown }) => {
    if (!canCommitOnPressIn) return;
    const ne = e?.nativeEvent as
      | {
          button?: number;
          pointerType?: string;
          metaKey?: boolean;
          ctrlKey?: boolean;
          shiftKey?: boolean;
          altKey?: boolean;
        }
      | undefined;
    if (ne?.pointerType && ne.pointerType !== "mouse") return;
    if (typeof ne?.button === "number" && ne.button !== 0) return;
    if (ne?.metaKey || ne?.ctrlKey || ne?.shiftKey || ne?.altKey) return;
    pressInCommittedAtRef.current = Date.now();
    handlePress();
  };

  const handleRowPress = () => {
    const committedAt = pressInCommittedAtRef.current;
    pressInCommittedAtRef.current = 0;
    if (committedAt > 0 && Date.now() - committedAt < 650) {
      return;
    }
    handlePress();
  };

  const breathingProps =
    isRunning && displayConfig.sidebarBreathingRunning ? BREATHING_ATTR : {};
  const enableWebHoverActions = Platform.OS === "web" && !compactPlatform;

  const metaNode =
    isRunning && displayConfig.sidebarShowTimestamps ? (
      <RunningElapsedLabel startedAtMs={runningStartMs} color={tokens.textTertiary} />
    ) : isNeedsInput ? (
      <View
        accessibilityLabel={strings.statusNeedsInput}
        style={[styles.statusDot, { backgroundColor: CINDY_COLORS.statusAwaiting }]}
      />
    ) : isFailed ? (
      <View
        accessibilityLabel={strings.statusFailed}
        style={[styles.statusDot, { backgroundColor: CINDY_COLORS.statusError }]}
      />
    ) : isWaiting ? (
      <View
        accessibilityLabel={waitingA11yLabel}
        style={[
          styles.waitingBadge,
          {
            backgroundColor: withAlpha(waitingColor, tokens.dark ? 0.14 : 0.1),
            borderColor: withAlpha(waitingColor, tokens.dark ? 0.34 : 0.28),
          },
        ]}
        {...TS_IGNORE}
      >
        <View style={[styles.waitingRing, { borderColor: waitingColor }]} />
        <Text
          numberOfLines={1}
          style={[styles.waitingBadgeText, { color: waitingColor }]}
          {...TS_IGNORE}
        >
          {waitingBadgeLabel}
        </Text>
      </View>
    ) : isAttention ? (
      <View
        accessibilityLabel={strings.statusAttention}
        style={[styles.statusDot, { backgroundColor: CINDY_COLORS.statusDone }]}
      />
    ) : displayConfig.sidebarShowTimestamps ? (
      <IdleRelativeLabel
        timestampMs={lastActivityMs}
        color={tokens.textTertiary}
        strings={strings}
      />
    ) : null;

  return (
    <View
      ref={rowRef}
      nativeID={rowMenuKey}
      style={[
        styles.rowOuter,
        displayConfig.sidebarCompact && styles.rowOuterCompact,
        {
          backgroundColor: isActive ? tokens.cardBg : "transparent",
        },
        isActive && {
          borderColor: tokens.dark ? "rgba(255,255,255,0.07)" : "rgba(0,0,0,0.05)",
          borderWidth: StyleSheet.hairlineWidth,
        },
      ]}
      {...rowWebAttrs}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={title}
        onPressIn={canCommitOnPressIn ? handlePressIn : undefined}
        onPressOut={() => {
          // Keep a short window for the matching click, clear stale flag if pointer aborted elsewhere.
          if (pressInCommittedAtRef.current > 0 && Date.now() - pressInCommittedAtRef.current >= 650) {
            pressInCommittedAtRef.current = 0;
          }
        }}
        onPress={handleRowPress}
        onLongPress={() => openMenuAtTrigger(rowRef.current, rowMenuKey, "menu")}
        style={(state) => [
          styles.rowMain,
          indented && styles.rowIndented,
          displayConfig.sidebarCompact && styles.rowMainCompact,
          !enableWebHoverActions && state.pressed && !isActive && { backgroundColor: tokens.selectedBg },
          enableWebHoverActions && state.pressed && !isActive && { opacity: 0.78 },
        ]}
      >
        <View style={styles.iconSlot} {...breathingProps}>
          {useNativeProviderIcon && provider ? (
            <View style={styles.nativeIconComposite}>
              <View style={showRemoteArc ? styles.nativeIconRemoteShift : undefined}>
                <ProviderIcon
                  provider={provider}
                  hostId={ws.hostId}
                  size={showRemoteArc ? 12.5 : 14}
                  color={iconColor}
                />
              </View>
              {remoteOverlayIcon ? (
                <View pointerEvents="none" style={styles.remoteSignalOverlay}>
                  <Icon icon={remoteOverlayIcon} size={14} color={iconColor} />
                </View>
              ) : null}
            </View>
          ) : engineIcon ? (
            <Icon icon={engineIcon} size={14} color={iconColor} />
          ) : null}
        </View>

        <View style={styles.rowTextCol}>
          <Text
            numberOfLines={1}
            style={[
              styles.rowTitle,
              {
                color: isActive ? tokens.textEmphasis : tokens.textPrimary,
                fontWeight: isActive ? "600" : "500",
              },
            ]}
            {...(isActive ? CINDY_INK_PRIMARY_WEB : ROW_TITLE_IDLE_WEB)}
          >
            {title}
          </Text>
          {subtitle ? (
            <Text
              numberOfLines={1}
              style={[styles.rowSub, { color: tokens.textTertiary }]}
              {...CINDY_INK_MUTED_WEB}
            >
              {subtitle}
            </Text>
          ) : null}
        </View>

        {!enableWebHoverActions && metaNode ? (
          <View style={styles.rowTrailing}>{metaNode}</View>
        ) : null}
      </Pressable>

      {enableWebHoverActions ? (
        <View style={styles.rowTrailing}>
          <View style={styles.hoverActions} {...ROW_ACTIONS_WEB}>
            <Pressable
              ref={archiveBtnRef}
              nativeID={archiveBtnDomId}
              accessibilityRole="button"
              accessibilityLabel={strings.actionArchive}
              hitSlop={4}
              onPressIn={(e) => {
                e.stopPropagation();
              }}
              onPress={(e) => {
                e.stopPropagation();
                onQuickArchive(buildActionTarget(), archiveBtnRef.current, archiveBtnDomId);
              }}
              style={(state) => [
                styles.rowActionBtn,
                {
                  backgroundColor: state.pressed
                    ? tokens.selectedBg
                    : isStateHovered(state)
                      ? tokens.chipBg
                      : "transparent",
                },
              ]}
            >
              <Icon name="Archive" size={12.5} color={tokens.textSecondary} />
            </Pressable>

            <Pressable
              ref={moreBtnRef}
              nativeID={moreBtnDomId}
              accessibilityRole="button"
              accessibilityLabel={strings.actionMore}
              hitSlop={4}
              onPressIn={(e) => {
                e.stopPropagation();
              }}
              onPress={(e) => {
                e.stopPropagation();
                openMenuAtTrigger(moreBtnRef.current, moreBtnDomId, "menu");
              }}
              style={(state) => [
                styles.rowActionBtn,
                {
                  backgroundColor: state.pressed
                    ? tokens.selectedBg
                    : isStateHovered(state)
                      ? tokens.chipBg
                      : "transparent",
                },
              ]}
            >
              <Icon name="MoreHorizontal" size={13} color={tokens.textSecondary} />
            </Pressable>
          </View>
          {metaNode ? (
            <View style={styles.rowMetaWrap} pointerEvents="none" {...ROW_META_WEB}>
              {metaNode}
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
});

const CindyWorkspaceRowWithAgent = memo(function CindyWorkspaceRowWithAgent(
  props: Omit<CindyRowInnerProps, "primaryAgent"> & { primaryAgentRef: AgentRef },
) {
  const primaryAgent = useAgent(
    props.primaryAgentRef,
    selectPrimaryAgent,
    selectPrimaryAgentEqual,
  );
  return <CindyWorkspaceRowView {...props} primaryAgent={primaryAgent} />;
});

interface ActiveWsKeyChannel {
  get: () => string | null;
  subscribe: (listener: () => void) => () => void;
  set: (next: string | null) => void;
}

const CindyWorkspaceRow = memo(function CindyWorkspaceRow(
  props: Omit<CindyRowInnerProps, "ws" | "primaryAgent" | "isActive"> & {
    activeWsKeyChannel: ActiveWsKeyChannel;
  },
) {
  const { activeWsKeyChannel, ...rest } = props;
  const ws = useWorkspace(rest.wsRef, selectWorkspaceRow, selectWorkspaceRowEqual);
  const isActive = useSyncExternalStore(
    activeWsKeyChannel.subscribe,
    () => activeWsKeyChannel.get() === rest.wsRef.key,
  );
  if (!ws || ws.background || ws.archivingAt) return null;
  if (rest.primaryAgentRef) {
    return (
      <CindyWorkspaceRowWithAgent
        {...rest}
        isActive={isActive}
        ws={ws}
        primaryAgentRef={rest.primaryAgentRef}
      />
    );
  }
  return <CindyWorkspaceRowView {...rest} isActive={isActive} ws={ws} primaryAgent={null} />;
});

// ============================================================================
// Conditional Agent-Level Search Bridge (mounts ONLY when search query is non-empty)
// ============================================================================

interface KeyedAgentMatch {
  readonly queryKey: string;
  readonly keys: ReadonlySet<string>;
}

const CindySearchAgentMatcher = memo(function CindySearchAgentMatcher({
  queryKey,
  searchLower,
  store,
  providers: _providers,
  onChange,
}: {
  queryKey: string;
  searchLower: string;
  store: CindyRuntimeStore;
  providers: readonly ProviderCatalogEntry[];
  onChange: (match: KeyedAgentMatch | null) => void;
}) {
  const groups = useAgents(
    useMemo(
      () => ({
        where: (a: PluginAgentSnapshot) => {
          if (a.background || a.parentAgentId !== null) return false;
          const modelMeta = store.findModelInfo(a.provider, a.model);
          const compactModel = compactModelDisplayName(a.model, modelMeta?.label);
          const hay = `${a.title ?? ""} ${a.provider} ${a.model ?? ""} ${compactModel}`.toLowerCase();
          return hay.includes(searchLower);
        },
        groupBy: (a: PluginAgentSnapshot) => a.workspace.key,
      }),
      [searchLower, store, _providers],
    ),
  );

  const prevRef = useRef<KeyedAgentMatch | null>(null);
  const useIsoLayoutEffect = Platform.OS === "web" ? useLayoutEffect : useEffect;

  useIsoLayoutEffect(() => {
    const next = new Set<string>();
    for (const group of groups) {
      next.add(group.key);
    }
    if (
      !prevRef.current ||
      prevRef.current.queryKey !== queryKey ||
      !sameStringSet(prevRef.current.keys, next)
    ) {
      const matched: KeyedAgentMatch = { queryKey, keys: next };
      prevRef.current = matched;
      onChange(matched);
    }
  }, [groups, queryKey, onChange]);

  useIsoLayoutEffect(() => {
    return () => {
      prevRef.current = null;
      onChange(null);
    };
  }, [onChange]);

  return null;
});

// ============================================================================
// Conditional List Bodies (only the active grouping mode subscribes to its queries)
// ============================================================================

interface CindyListBodyCommonProps {
  matchesSearch: (w: PluginWorkspaceSnapshot) => boolean;
  hasActiveSearch: boolean;
  sortByRecency: (a: PluginWorkspaceSnapshot, b: PluginWorkspaceSnapshot) => number;
  renderRow: (wsRef: WorkspaceRef, rowSection: string, indented: boolean) => ReactElement;
  tokens: CindySurfaceTokens;
  strings: CindyStrings;
  visibleRefsRef: MutableRefObject<readonly WorkspaceRef[]>;
}

const CindyProjectGroupedBody = memo(function CindyProjectGroupedBody({
  pinRunningTop,
  showProjectIcon,
  collapsedSet,
  projectRefByKey,
  onToggleCollapse,
  onOpenProject,
  onFolderKeysChange,
  matchesSearch,
  hasActiveSearch,
  sortByRecency,
  renderRow,
  tokens,
  strings,
  visibleRefsRef,
}: CindyListBodyCommonProps & {
  pinRunningTop: boolean;
  showProjectIcon: boolean;
  collapsedSet: ReadonlySet<string>;
  projectRefByKey: ReadonlyMap<string, ProjectRef>;
  onToggleCollapse: (key: string) => void;
  onOpenProject: (ref: ProjectRef) => void;
  onFolderKeysChange: (keys: readonly string[]) => void;
}) {
  const runningRefs = useWorkspaces(
    useMemo(
      () => ({
        where: (w: PluginWorkspaceSnapshot) =>
          pinRunningTop &&
          !w.background &&
          !w.archivingAt &&
          isWorkspaceInProgress(w) &&
          matchesSearch(w),
        orderBy: (a: PluginWorkspaceSnapshot, b: PluginWorkspaceSnapshot) => {
          const rankDiff = rankActiveWorkspace(b) - rankActiveWorkspace(a);
          if (rankDiff !== 0) return rankDiff;
          return sortByRecency(a, b);
        },
      }),
      [pinRunningTop, matchesSearch, sortByRecency],
    ),
  );

  const pinnedIdleRefs = useWorkspaces(
    useMemo(
      () => ({
        where: (w: PluginWorkspaceSnapshot) =>
          !w.background &&
          !w.archivingAt &&
          (!pinRunningTop || !isWorkspaceInProgress(w)) &&
          w.pinnedAt !== null &&
          matchesSearch(w),
        orderBy: sortByRecency,
      }),
      [pinRunningTop, matchesSearch, sortByRecency],
    ),
  );

  const projectGroups = useWorkspaces(
    useMemo(
      () => ({
        where: (w: PluginWorkspaceSnapshot) =>
          !w.background &&
          !w.archivingAt &&
          (!pinRunningTop || !isWorkspaceInProgress(w)) &&
          w.pinnedAt === null &&
          matchesSearch(w),
        orderBy: (a: PluginWorkspaceSnapshot, b: PluginWorkspaceSnapshot) => {
          const rankDiff = rankActiveWorkspace(b) - rankActiveWorkspace(a);
          if (rankDiff !== 0) return rankDiff;
          return pickWorkspaceActivityMs(b) - pickWorkspaceActivityMs(a);
        },
        groupBy: (w: PluginWorkspaceSnapshot) => {
          const pKey = w.project?.key;
          if (!pKey) {
            return {
              key: PROJECTLESS_GROUP_KEY,
              title: strings.sectionNoProject,
            };
          }
          return {
            key: pKey,
            title: (w.projectDisplayName ?? "").trim() || w.name || strings.sectionNoProject,
          };
        },
      }),
      [pinRunningTop, matchesSearch, strings.sectionNoProject],
    ),
  );

  const folderKeys = useMemo(() => projectGroups.map((g) => g.key), [projectGroups]);
  useEffect(() => {
    onFolderKeysChange(folderKeys);
  }, [folderKeys, onFolderKeysChange]);
  useEffect(() => {
    return () => {
      onFolderKeysChange([]);
    };
  }, [onFolderKeysChange]);

  const allVisibleRefs = useMemo(() => {
    const seen = new Set<string>();
    const out: WorkspaceRef[] = [];
    const push = (ref: WorkspaceRef) => {
      if (seen.has(ref.key)) return;
      seen.add(ref.key);
      out.push(ref);
    };
    for (const r of runningRefs) push(r);
    for (const r of pinnedIdleRefs) push(r);
    for (const g of projectGroups) {
      for (const r of g.items) push(r);
    }
    return out;
  }, [runningRefs, pinnedIdleRefs, projectGroups]);
  visibleRefsRef.current = allVisibleRefs;

  if (allVisibleRefs.length === 0) {
    return (
      <View style={styles.emptyWrap}>
        <Text style={[styles.emptyText, { color: tokens.textTertiary }]}>
          {hasActiveSearch ? strings.noSearchMatches : strings.noWorkspaces}
        </Text>
      </View>
    );
  }

  return (
    <>
      {pinRunningTop && runningRefs.length > 0 ? (
        <View style={styles.section}>
          <Text style={[styles.sectionLabel, { color: tokens.textTertiary }]}>
            {strings.sectionRunning}
          </Text>
          {runningRefs.map((ref) => renderRow(ref, "run", false))}
        </View>
      ) : null}

      {pinnedIdleRefs.length > 0 ? (
        <View style={styles.section}>
          <Text style={[styles.sectionLabel, { color: tokens.textTertiary }]}>
            {strings.sectionPinned}
          </Text>
          {pinnedIdleRefs.map((ref) => renderRow(ref, "pin", false))}
        </View>
      ) : null}

      {projectGroups.map((group) => {
        const isCollapsed = !hasActiveSearch && collapsedSet.has(group.key);
        const projectRef = projectRefByKey.get(group.key) ?? null;
        const firstWorkspaceRef = group.items[0] ?? null;
        return (
          <View key={group.key} style={styles.folderSection}>
            <CindyProjectFolderHeader
              groupKey={group.key}
              projectRef={projectRef}
              firstWorkspaceRef={firstWorkspaceRef}
              fallbackTitle={group.title || group.key}
              count={group.items.length}
              collapsed={isCollapsed}
              showProjectIcon={showProjectIcon}
              tokens={tokens}
              onToggleCollapse={onToggleCollapse}
              onOpenProject={onOpenProject}
            />
            {!isCollapsed ? (
              <View style={styles.folderItems}>
                {group.items.map((ref) => renderRow(ref, "grp", true))}
              </View>
            ) : null}
          </View>
        );
      })}
    </>
  );
});

const CindyStatusGroupedBody = memo(function CindyStatusGroupedBody({
  pinRunningTop,
  matchesSearch,
  hasActiveSearch,
  sortByRecency,
  renderRow,
  tokens,
  strings,
  visibleRefsRef,
}: CindyListBodyCommonProps & {
  pinRunningTop: boolean;
}) {
  const runningRefs = useWorkspaces(
    useMemo(
      () => ({
        where: (w: PluginWorkspaceSnapshot) =>
          !w.background &&
          !w.archivingAt &&
          isWorkspaceInProgress(w) &&
          matchesSearch(w),
        orderBy: (a: PluginWorkspaceSnapshot, b: PluginWorkspaceSnapshot) => {
          const rankDiff = rankActiveWorkspace(b) - rankActiveWorkspace(a);
          if (rankDiff !== 0) return rankDiff;
          return sortByRecency(a, b);
        },
      }),
      [matchesSearch, sortByRecency],
    ),
  );

  const pinnedIdleRefs = useWorkspaces(
    useMemo(
      () => ({
        where: (w: PluginWorkspaceSnapshot) =>
          !w.background &&
          !w.archivingAt &&
          !isWorkspaceInProgress(w) &&
          w.pinnedAt !== null &&
          matchesSearch(w),
        orderBy: sortByRecency,
      }),
      [matchesSearch, sortByRecency],
    ),
  );

  const doneIdleRefs = useWorkspaces(
    useMemo(
      () => ({
        where: (w: PluginWorkspaceSnapshot) =>
          !w.background &&
          !w.archivingAt &&
          !isWorkspaceInProgress(w) &&
          w.pinnedAt === null &&
          matchesSearch(w),
        orderBy: (a: PluginWorkspaceSnapshot, b: PluginWorkspaceSnapshot) => {
          const rank = (w: PluginWorkspaceSnapshot) => {
            if (w.indicator === "needs_input") return 3;
            if (w.indicator === "failed") return 2;
            if (w.indicator === "attention") return 1;
            return 0;
          };
          const rDiff = rank(b) - rank(a);
          if (rDiff !== 0) return rDiff;
          return pickWorkspaceActivityMs(b) - pickWorkspaceActivityMs(a);
        },
      }),
      [matchesSearch],
    ),
  );

  const allVisibleRefs = useMemo(() => {
    const seen = new Set<string>();
    const out: WorkspaceRef[] = [];
    const push = (ref: WorkspaceRef) => {
      if (seen.has(ref.key)) return;
      seen.add(ref.key);
      out.push(ref);
    };
    for (const r of runningRefs) push(r);
    for (const r of pinnedIdleRefs) push(r);
    for (const r of doneIdleRefs) push(r);
    return out;
  }, [runningRefs, pinnedIdleRefs, doneIdleRefs]);
  visibleRefsRef.current = allVisibleRefs;

  if (allVisibleRefs.length === 0) {
    return (
      <View style={styles.emptyWrap}>
        <Text style={[styles.emptyText, { color: tokens.textTertiary }]}>
          {hasActiveSearch ? strings.noSearchMatches : strings.noWorkspaces}
        </Text>
      </View>
    );
  }

  return (
    <>
      {pinRunningTop && runningRefs.length > 0 ? (
        <View style={styles.section}>
          <Text style={[styles.sectionLabel, { color: tokens.textTertiary }]}>
            {strings.sectionRunning}
          </Text>
          {runningRefs.map((ref) => renderRow(ref, "run", false))}
        </View>
      ) : null}

      {pinnedIdleRefs.length > 0 ? (
        <View style={styles.section}>
          <Text style={[styles.sectionLabel, { color: tokens.textTertiary }]}>
            {strings.sectionPinned}
          </Text>
          {pinnedIdleRefs.map((ref) => renderRow(ref, "pin", false))}
        </View>
      ) : null}

      {doneIdleRefs.length > 0 ? (
        <View style={styles.section}>
          <Text style={[styles.sectionLabel, { color: tokens.textTertiary }]}>
            {strings.sectionDone}
          </Text>
          {doneIdleRefs.map((ref) => renderRow(ref, "done", false))}
        </View>
      ) : null}

      {!pinRunningTop && runningRefs.length > 0 ? (
        <View style={styles.section}>
          <Text style={[styles.sectionLabel, { color: tokens.textTertiary }]}>
            {strings.sectionRunning}
          </Text>
          {runningRefs.map((ref) => renderRow(ref, "run", false))}
        </View>
      ) : null}
    </>
  );
});

// ============================================================================
// Main Cindy Sidebar View Factory
// ============================================================================

// ============================================================================
// On-Demand Collapsible Archived Conversations Section (default collapsed)
// ============================================================================

const CindyArchivedRow = memo(function CindyArchivedRow({
  item,
  activeAgentKeyChannel,
  activeWsKeyChannel,
  isRemoteHost,
  hostLabel,
  showRemoteSignal,
  loadedAtMs,
  compactPlatform,
  sidebarCompact,
  showTimestamps,
  providers: _providers,
  tokens,
  strings,
  store,
  menuCallbacks,
  registerRowMenu,
  onOpenArchivedAgent,
  onOpenArchivedWorkspace,
  onOpenFallbackModal,
}: {
  item: ArchivedAgentItem;
  activeAgentKeyChannel: ActiveWsKeyChannel;
  activeWsKeyChannel: ActiveWsKeyChannel;
  isRemoteHost: boolean;
  hostLabel: string | null;
  showRemoteSignal: boolean;
  loadedAtMs: number;
  compactPlatform: boolean;
  sidebarCompact: boolean;
  showTimestamps: boolean;
  providers: readonly ProviderCatalogEntry[];
  tokens: CindySurfaceTokens;
  strings: CindyStrings;
  store: CindyRuntimeStore;
  menuCallbacks: CindyWorkspaceMenuCallbacks;
  registerRowMenu: RegisterRowMenuFn;
  onOpenArchivedAgent: (item: ArchivedAgentItem) => boolean;
  onOpenArchivedWorkspace: (item: ArchivedAgentItem) => boolean;
  onOpenFallbackModal: (target: CindyWorkspaceActionTarget, mode: CindyWorkspaceMenuMode) => void;
}) {
  const rowRef = useRef<View | null>(null);
  const deleteBtnRef = useRef<View | null>(null);
  const moreBtnRef = useRef<View | null>(null);

  const isEmptyWorkspace = item.kind === "empty-workspace";
  const archivedAgentKey = `${item.hostId}::${item.id}`;
  const archivedWsKey = JSON.stringify([item.hostId, item.workspaceId]);
  const isAgentActive = useSyncExternalStore(
    activeAgentKeyChannel.subscribe,
    () => !isEmptyWorkspace && activeAgentKeyChannel.get() === archivedAgentKey,
  );
  const isWsActive = useSyncExternalStore(
    activeWsKeyChannel.subscribe,
    () => isEmptyWorkspace && activeWsKeyChannel.get() === archivedWsKey,
  );
  const isActive = isEmptyWorkspace ? isWsActive : isAgentActive;

  const rowMenuKey = useMemo(
    () => `cindy-arch-${item.kind === "empty-workspace" ? "ws-" : ""}${sanitizeDomId(`${item.hostId}-${item.id}`)}`,
    [item.kind, item.hostId, item.id],
  );
  const deleteBtnDomId = `${rowMenuKey}-delete`;
  const moreBtnDomId = `${rowMenuKey}-more`;
  const rowWebAttrs = useMemo(() => buildRowWebAttrs(rowMenuKey, isActive), [rowMenuKey, isActive]);

  const modelMeta = store.findModelInfo(item.provider, item.model);
  const compactModel = compactModelDisplayName(item.model, modelMeta?.label);

  const buildActionTarget = useCallback((): CindyWorkspaceActionTarget => {
    return {
      ref: null,
      workspaceId: item.workspaceId,
      agentId: isEmptyWorkspace ? null : item.id,
      hostId: item.hostId,
      projectKey: "",
      title: item.title,
      defaultName: item.title,
      hasCustomTitle: false,
      projectDisplayName: item.projectName,
      directory: item.directory,
      kind: item.isManagedDirectory ? "directory" : "local",
      isManagedDirectory: item.isManagedDirectory,
      indicator: "idle",
      pinned: false,
      isArchived: true,
      isEmptyWorkspace,
      modelLabel: isEmptyWorkspace ? strings.archivedEmptyWorkspaceTag : compactModel || null,
      allowRestore: !isEmptyWorkspace,
      allowDelete: !isRemoteHost,
    };
  }, [item, isEmptyWorkspace, compactModel, isRemoteHost, strings.archivedEmptyWorkspaceTag]);

  const buildMenuSpec = useCallback(
    (initialMode?: CindyWorkspaceMenuMode): CindyFloatingMenuSpec => ({
      target: buildActionTarget(),
      tokens,
      strings,
      callbacks: menuCallbacks,
      initialMode,
    }),
    [buildActionTarget, tokens, strings, menuCallbacks],
  );

  const menuSpecRef = useRef<() => CindyFloatingMenuSpec>(() => buildMenuSpec("menu"));
  menuSpecRef.current = () => buildMenuSpec("menu");

  useEffect(() => {
    registerRowMenu(rowMenuKey, () => menuSpecRef.current());
    return () => {
      registerRowMenu(rowMenuKey, null);
    };
  }, [registerRowMenu, rowMenuKey]);

  const openMenuAtTrigger = useCallback(
    (anchorEl: unknown, anchorDomId: string, initialMode: CindyWorkspaceMenuMode = "menu") => {
      if (
        isWebFloatingMenuSupported() &&
        openCindyFloatingMenuAtElement(anchorEl, anchorDomId, buildMenuSpec(initialMode))
      ) {
        return;
      }
      onOpenFallbackModal(buildActionTarget(), initialMode);
    },
    [buildMenuSpec, buildActionTarget, onOpenFallbackModal],
  );

  const showRemoteArc = isRemoteHost && showRemoteSignal;
  const useNativeProviderIcon =
    !isEmptyWorkspace &&
    Boolean(item.provider) &&
    !hasCustomCindyIcon(item.provider, item.model) &&
    typeof ProviderIcon === "function";
  const engineIcon =
    isEmptyWorkspace || useNativeProviderIcon
      ? null
      : getEngineSvgIcon(item.provider, item.model, {
          color: tokens.textTertiary,
          remote: showRemoteArc,
          multicolor: false,
        });
  const archivedIconColor = isActive ? tokens.textPrimary : tokens.textTertiary;
  const archivedRemoteOverlay =
    useNativeProviderIcon && showRemoteArc
      ? getRemoteSignalOverlaySvgIcon(archivedIconColor)
      : null;

  const subtitleParts: string[] = [];
  if (isRemoteHost && hostLabel) subtitleParts.push(hostLabel);
  if (item.projectName && item.projectName !== item.title) {
    subtitleParts.push(item.projectName);
  }
  if (item.secondaryTitle) subtitleParts.push(item.secondaryTitle);
  const subtitle = subtitleParts.join(" · ");
  const timeLabel = showTimestamps
    ? formatCompactRelativeTime(item.archivedMs, loadedAtMs, strings)
    : "";
  const enableWebHoverActions = Platform.OS === "web" && !compactPlatform;

  const handleOpenArchived = () => {
    const opened = isEmptyWorkspace
      ? onOpenArchivedWorkspace(item)
      : onOpenArchivedAgent(item);
    if (!opened) {
      openMenuAtTrigger(rowRef.current, rowMenuKey, "menu");
    }
  };

  return (
    <View
      ref={rowRef}
      nativeID={rowMenuKey}
      style={[
        styles.rowOuter,
        sidebarCompact && styles.rowOuterCompact,
        {
          backgroundColor: isActive ? tokens.cardBg : "transparent",
        },
        isActive && {
          borderColor: tokens.dark ? "rgba(255,255,255,0.07)" : "rgba(0,0,0,0.05)",
          borderWidth: StyleSheet.hairlineWidth,
        },
      ]}
      {...rowWebAttrs}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={item.title}
        onPress={handleOpenArchived}
        onLongPress={() => openMenuAtTrigger(rowRef.current, rowMenuKey, "menu")}
        style={(state) => [
          styles.rowMain,
          styles.rowIndented,
          sidebarCompact && styles.rowMainCompact,
          !enableWebHoverActions && state.pressed && !isActive && { backgroundColor: tokens.selectedBg },
          enableWebHoverActions && state.pressed && !isActive && { opacity: 0.78 },
        ]}
      >
        <View style={styles.iconSlot}>
          {isEmptyWorkspace ? (
            <Icon
              name="Archive"
              size={13}
              color={isActive ? tokens.textPrimary : tokens.textTertiary}
            />
          ) : useNativeProviderIcon && item.provider ? (
            <View style={styles.nativeIconComposite}>
              <View style={showRemoteArc ? styles.nativeIconRemoteShift : undefined}>
                <ProviderIcon
                  provider={item.provider}
                  hostId={item.hostId || undefined}
                  size={showRemoteArc ? 12 : 13.5}
                  color={archivedIconColor}
                />
              </View>
              {archivedRemoteOverlay ? (
                <View pointerEvents="none" style={styles.remoteSignalOverlay}>
                  <Icon icon={archivedRemoteOverlay} size={13.5} color={archivedIconColor} />
                </View>
              ) : null}
            </View>
          ) : engineIcon ? (
            <Icon
              icon={engineIcon}
              size={13.5}
              color={isActive ? tokens.textPrimary : tokens.textTertiary}
            />
          ) : null}
        </View>

        <View style={styles.rowTextCol}>
          <Text
            numberOfLines={1}
            style={[
              styles.rowTitle,
              styles.archivedRowTitle,
              {
                color: isActive ? tokens.textEmphasis : tokens.textSecondary,
                fontWeight: isActive ? "600" : "400",
              },
            ]}
            {...(isActive ? CINDY_INK_PRIMARY_WEB : CINDY_INK_MUTED_WEB)}
          >
            {item.title}
          </Text>
          {subtitle ? (
            <Text
              numberOfLines={1}
              style={[styles.rowSub, { color: tokens.textTertiary }]}
              {...TS_IGNORE}
            >
              {subtitle}
            </Text>
          ) : null}
        </View>

        {!enableWebHoverActions && timeLabel ? (
          <View style={styles.rowTrailing}>
            <Text style={[styles.rowTime, { color: tokens.textTertiary }]} {...TS_IGNORE}>
              {timeLabel}
            </Text>
          </View>
        ) : null}
      </Pressable>

      {enableWebHoverActions ? (
        <View style={styles.rowTrailing}>
          <View style={styles.hoverActions} {...ROW_ACTIONS_WEB}>
            {!isRemoteHost ? (
              <Pressable
                ref={deleteBtnRef}
                nativeID={deleteBtnDomId}
                accessibilityRole="button"
                accessibilityLabel={strings.actionDelete}
                hitSlop={4}
                onPressIn={(e) => {
                  e.stopPropagation();
                }}
                onPress={(e) => {
                  e.stopPropagation();
                  openMenuAtTrigger(deleteBtnRef.current, deleteBtnDomId, "confirm-delete");
                }}
                style={(state) => [
                  styles.rowActionBtn,
                  {
                    backgroundColor: state.pressed
                      ? tokens.selectedBg
                      : isStateHovered(state)
                        ? tokens.dark
                          ? "rgba(217, 31, 55, 0.18)"
                          : "rgba(217, 31, 55, 0.09)"
                        : "transparent",
                  },
                ]}
              >
                <Icon name="Trash2" size={12.5} color={CINDY_COLORS.statusError} />
              </Pressable>
            ) : null}

            <Pressable
              ref={moreBtnRef}
              nativeID={moreBtnDomId}
              accessibilityRole="button"
              accessibilityLabel={strings.actionMore}
              hitSlop={4}
              onPressIn={(e) => {
                e.stopPropagation();
              }}
              onPress={(e) => {
                e.stopPropagation();
                openMenuAtTrigger(moreBtnRef.current, moreBtnDomId, "menu");
              }}
              style={(state) => [
                styles.rowActionBtn,
                {
                  backgroundColor: state.pressed
                    ? tokens.selectedBg
                    : isStateHovered(state)
                      ? tokens.chipBg
                      : "transparent",
                },
              ]}
            >
              <Icon name="MoreHorizontal" size={13} color={tokens.textSecondary} />
            </Pressable>
          </View>
          {timeLabel ? (
            <View style={styles.rowMetaWrap} pointerEvents="none" {...ROW_META_WEB}>
              <Text style={[styles.rowTime, { color: tokens.textTertiary }]} {...TS_IGNORE}>
                {timeLabel}
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
});

const CindyArchivedSection = memo(function CindyArchivedSection({
  expanded,
  loading,
  loaded,
  loadedAtMs,
  capped,
  error,
  items,
  visibleCount,
  searchLower,
  compactPlatform,
  sidebarCompact,
  showTimestamps,
  showRemoteSignal,
  hostLabels,
  primaryHostId,
  hasMultipleHosts,
  providers,
  tokens,
  strings,
  store,
  activeAgentKeyChannel,
  activeWsKeyChannel,
  menuCallbacks,
  registerRowMenu,
  onToggleExpand,
  onRefresh,
  onShowMore,
  onOpenArchivedAgent,
  onOpenArchivedWorkspace,
  onOpenFallbackModal,
}: {
  expanded: boolean;
  loading: boolean;
  loaded: boolean;
  loadedAtMs: number;
  capped: boolean;
  error: string | null;
  items: readonly ArchivedAgentItem[];
  visibleCount: number;
  searchLower: string;
  compactPlatform: boolean;
  sidebarCompact: boolean;
  showTimestamps: boolean;
  showRemoteSignal: boolean;
  hostLabels: ReadonlyMap<string, string>;
  primaryHostId: string | null;
  hasMultipleHosts: boolean;
  providers: readonly ProviderCatalogEntry[];
  tokens: CindySurfaceTokens;
  strings: CindyStrings;
  store: CindyRuntimeStore;
  activeAgentKeyChannel: ActiveWsKeyChannel;
  activeWsKeyChannel: ActiveWsKeyChannel;
  menuCallbacks: CindyWorkspaceMenuCallbacks;
  registerRowMenu: RegisterRowMenuFn;
  onToggleExpand: () => void;
  onRefresh: () => void;
  onShowMore: () => void;
  onOpenArchivedAgent: (item: ArchivedAgentItem) => boolean;
  onOpenArchivedWorkspace: (item: ArchivedAgentItem) => boolean;
  onOpenFallbackModal: (target: CindyWorkspaceActionTarget, mode: CindyWorkspaceMenuMode) => void;
}) {
  const filteredItems = useMemo(() => {
    if (!expanded) return [];
    if (!searchLower) return items;
    return items.filter((item) => {
      const modelMeta = store.findModelInfo(item.provider, item.model);
      const compactModel = compactModelDisplayName(item.model, modelMeta?.label);
      const hay = `${item.title} ${item.secondaryTitle ?? ""} ${item.projectName} ${item.provider ?? ""} ${item.model ?? ""} ${compactModel}`.toLowerCase();
      return hay.includes(searchLower);
    });
  }, [expanded, items, searchLower, store, providers]);

  const visibleItems = useMemo(
    () => (expanded ? filteredItems.slice(0, visibleCount) : []),
    [expanded, filteredItems, visibleCount],
  );
  const remainingCount = Math.max(0, filteredItems.length - visibleItems.length);

  return (
    <View style={[styles.archivedSection, { borderTopColor: tokens.border }]}>
      <View style={styles.folderHeaderRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={strings.sectionArchived}
          onPress={onToggleExpand}
          style={(state) => [
            styles.folderMainBtn,
            {
              backgroundColor: state.pressed
                ? tokens.selectedBg
                : isStateHovered(state)
                  ? tokens.hoverBg
                  : "transparent",
            },
          ]}
        >
          <Icon
            name={expanded ? "ChevronDown" : "ChevronRight"}
            size={12.5}
            color={tokens.textTertiary}
          />
          <Icon
            name="Archive"
            size={13}
            color={expanded ? tokens.textSecondary : tokens.textTertiary}
          />
          <Text
            numberOfLines={1}
            style={[
              styles.folderTitle,
              {
                color: expanded ? tokens.textPrimary : tokens.textSecondary,
                fontWeight: expanded ? "600" : "500",
              },
            ]}
            {...CINDY_INK_FOLDER_WEB}
          >
            {strings.sectionArchived}
          </Text>
          {loaded ? (
            <Text style={[styles.folderCount, { color: tokens.textTertiary }]} {...TS_IGNORE}>
              {searchLower && expanded
                ? `${filteredItems.length}`
                : capped
                  ? `${items.length}+`
                  : `${items.length}`}
            </Text>
          ) : null}
        </Pressable>

        {expanded ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={strings.archivedRefresh}
            disabled={loading}
            hitSlop={4}
            onPress={onRefresh}
            style={(state) => [
              styles.folderPlusBtn,
              {
                opacity: loading ? 0.5 : 1,
                backgroundColor: state.pressed
                  ? tokens.selectedBg
                  : isStateHovered(state)
                    ? tokens.hoverBg
                    : "transparent",
              },
            ]}
          >
            <Icon name="RefreshCw" size={11.5} color={tokens.textTertiary} />
          </Pressable>
        ) : null}
      </View>

      {expanded ? (
        <View style={styles.folderItems}>
          {loading && !loaded ? (
            <Text style={[styles.archivedMetaText, { color: tokens.textTertiary }]} {...TS_IGNORE}>
              {strings.archivedLoading}
            </Text>
          ) : error && items.length === 0 ? (
            <View style={styles.archivedErrorRow}>
              <Text
                numberOfLines={2}
                style={[styles.archivedMetaText, { color: tokens.textTertiary, flex: 1 }]}
                {...TS_IGNORE}
              >
                {strings.archivedLoadFailed}
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={onRefresh}
                style={[styles.archivedMoreBtn, { borderColor: tokens.border }]}
              >
                <Text style={[styles.archivedMoreText, { color: tokens.textSecondary }]}>
                  {strings.archivedRetry}
                </Text>
              </Pressable>
            </View>
          ) : filteredItems.length === 0 ? (
            <Text style={[styles.archivedMetaText, { color: tokens.textTertiary }]} {...TS_IGNORE}>
              {searchLower ? strings.archivedNoMatches : strings.archivedEmpty}
            </Text>
          ) : (
            <>
              {visibleItems.map((item) => {
                const isRemote =
                  primaryHostId !== null && item.hostId !== primaryHostId;
                return (
                  <CindyArchivedRow
                    key={`${item.kind}::${item.hostId}::${item.id}`}
                    item={item}
                    activeAgentKeyChannel={activeAgentKeyChannel}
                    activeWsKeyChannel={activeWsKeyChannel}
                    isRemoteHost={isRemote}
                    hostLabel={hostLabels.get(item.hostId) ?? null}
                    showRemoteSignal={showRemoteSignal}
                    loadedAtMs={loadedAtMs}
                    compactPlatform={compactPlatform}
                    sidebarCompact={sidebarCompact}
                    showTimestamps={showTimestamps}
                    providers={providers}
                    tokens={tokens}
                    strings={strings}
                    store={store}
                    menuCallbacks={menuCallbacks}
                    registerRowMenu={registerRowMenu}
                    onOpenArchivedAgent={onOpenArchivedAgent}
                    onOpenArchivedWorkspace={onOpenArchivedWorkspace}
                    onOpenFallbackModal={onOpenFallbackModal}
                  />
                );
              })}

              {remainingCount > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={onShowMore}
                  style={(state) => [
                    styles.archivedMoreBtn,
                    {
                      borderColor: tokens.border,
                      backgroundColor: state.pressed
                        ? tokens.selectedBg
                        : isStateHovered(state)
                          ? tokens.hoverBg
                          : "transparent",
                    },
                  ]}
                >
                  <Text style={[styles.archivedMoreText, { color: tokens.textSecondary }]}>
                    {strings.archivedShowMore(remainingCount)}
                  </Text>
                </Pressable>
              ) : capped && !searchLower ? (
                <Text
                  style={[styles.archivedMetaText, { color: tokens.textTertiary }]}
                  {...TS_IGNORE}
                >
                  {strings.archivedCappedHint(MAX_ARCHIVED_ITEMS)}
                </Text>
              ) : null}
            </>
          )}
        </View>
      ) : null}
    </View>
  );
});

export function createCindySidebarView(options: {
  store: CindyRuntimeStore;
  hostLocale: string;
  openSettings: () => void;
}) {
  const { store, hostLocale, openSettings } = options;

  return function CindySidebarView({
    theme,
    layout,
    active,
    navigation,
    dismiss,
  }: PluginSidebarViewProps) {
    const paseo = usePaseo();
    const deleteWorkspace = useRpc(deleteWorkspaceRpc);
    const deleteAgent = useRpc(deleteAgentRpc);
    const nativeToast = useToast();
    const themeRef = useRef(theme);
    themeRef.current = theme;
    const toast = useMemo<ToastApi>(
      () => ({
        show(message, options) {
          if (
            showCindyCenterWebToast(message, {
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
          if (showCindyCenterWebToast(message, { variant: "error", theme: themeRef.current })) {
            return;
          }
          nativeToast.error(message);
        },
      }),
      [nativeToast],
    );
    const settingsState = useSettings(cindyUiSettings);
    const handleSettingsError = useCallback(
      (err: string) => {
        toast.error(err);
      },
      [toast],
    );
    const saveSettingsPatch = useQueuedSettingsPatch(
      settingsState,
      handleSettingsError,
      (pending, source) => store.handoffSettingsPatches(pending, source),
    );
    const settings =
      settingsState.status === "ready" ? settingsState.values : store.getSettings();

    useEffect(() => {
      if (settingsState.status === "ready") {
        store.ingestSettingsSnapshot(settingsState.values);
      }
    }, [settingsState]);

    useEffect(() => {
      return store.registerSettingsPatcher(saveSettingsPatch);
    }, [saveSettingsPatch]);
    const providers = useSyncExternalStore(store.subscribeProviders, store.getProviders);

    const locale = resolveLocale(settings.language, hostLocale);
    const strings = getStrings(locale);
    const tokens = useMemo(() => deriveCindySurfaceTokens(theme), [theme]);

    const hosts = useHosts();
    const [searchText, setSearchText] = useState("");
    const [debouncedSearch, setDebouncedSearch] = useState("");
    const [showSearch, setShowSearch] = useState(false);
    const [matchedAgentWsKeys, setMatchedAgentWsKeys] = useState<KeyedAgentMatch | null>(null);
    const [allFolderKeys, setAllFolderKeys] = useState<readonly string[]>([]);

    // Lazy, default-collapsed archived conversations state (zero fetch/polling until expanded)
    const [archivedExpanded, setArchivedExpanded] = useState(false);
    const [archivedLoading, setArchivedLoading] = useState(false);
    const [archivedLoaded, setArchivedLoaded] = useState(false);
    const [archivedLoadedAtMs, setArchivedLoadedAtMs] = useState(0);
    const [archivedCapped, setArchivedCapped] = useState(false);
    const [archivedError, setArchivedError] = useState<string | null>(null);
    const [archivedItems, setArchivedItems] = useState<readonly ArchivedAgentItem[]>([]);
    const [archivedVisibleCount, setArchivedVisibleCount] = useState(INITIAL_ARCHIVED_VISIBLE);
    const archivedExpandedRef = useRef(false);
    archivedExpandedRef.current = archivedExpanded;
    const archivedDirtyRef = useRef(false);
    const archivedFetchSeqRef = useRef(0);
    const [localHostId, setLocalHostId] = useState<string | null>(null);
    const localHostIdRef = useRef<string | null>(null);
    localHostIdRef.current = localHostId;
    const mountedRef = useRef(true);
    useEffect(() => {
      mountedRef.current = true;
      void paseo.hosts
        .list()
        .then((res) => {
          const selfId = res.self?.serverId?.trim() || null;
          if (mountedRef.current && selfId) {
            localHostIdRef.current = selfId;
            setLocalHostId(selfId);
          }
        })
        .catch(() => undefined);
      return () => {
        mountedRef.current = false;
      };
    }, [paseo]);

    // Keep sidebar's archived empty-workspace rows in sync when purged or deleted from Settings.
    useEffect(() => {
      return store.subscribeDeletedWorkspaces(() => {
        const liveOrphanIds = new Set(
          store.getOrphanEmptyWorkspaces().map((item) => item.workspaceId),
        );
        setArchivedItems((prev) => {
          let changed = false;
          const next = prev.filter((item) => {
            if (item.kind !== "empty-workspace") return true;
            const keep = liveOrphanIds.has(item.workspaceId);
            if (!keep) changed = true;
            return keep;
          });
          return changed ? next : prev;
        });
      });
    }, [store]);

    useEffect(() => {
      const trimmed = searchText.trim().toLowerCase();
      if (!trimmed) {
        setDebouncedSearch("");
        return;
      }
      const timer = setTimeout(() => {
        setDebouncedSearch(trimmed);
      }, SEARCH_DEBOUNCE_MS);
      return () => clearTimeout(timer);
    }, [searchText]);

    const handleFolderKeysChange = useCallback((nextKeys: readonly string[]) => {
      setAllFolderKeys((prev) => (sameStringArray(prev, nextKeys) ? prev : nextKeys));
    }, []);

    // Fallback RN modal state (iOS / Android or when web floating anchor unavailable)
    const [fallbackModal, setFallbackModal] = useState<{
      target: CindyWorkspaceActionTarget;
      mode: CindyWorkspaceMenuMode;
      archiveWarnings?: readonly CindyArchiveWarning[];
    } | null>(null);

    // Single delegated contextmenu registry for all rows (zero per-row DOM listeners)
    const instanceId = useId();
    const rootDomId = useMemo(() => `cindy-sidebar-root-${sanitizeDomId(instanceId)}`, [instanceId]);
    const rootRef = useRef<View | null>(null);
    const rowMenuRegistryRef = useRef<Map<string, () => CindyFloatingMenuSpec>>(new Map());

    const registerRowMenu = useCallback<RegisterRowMenuFn>((rowKey, getSpec) => {
      if (getSpec) {
        rowMenuRegistryRef.current.set(rowKey, getSpec);
      } else {
        rowMenuRegistryRef.current.delete(rowKey);
      }
    }, []);

    useEffect(() => {
      const detach = attachCindyDelegatedContextMenu(rootRef.current, rootDomId, (rowKey) => {
        const getter = rowMenuRegistryRef.current.get(rowKey);
        return getter ? getter() : null;
      });
      return () => {
        detach();
        disposeCindyContextMenu();
      };
    }, [rootDomId]);

    const useIsoLayoutEffect = Platform.OS === "web" ? useLayoutEffect : useEffect;
    useIsoLayoutEffect(() => attachCindySidebarRootFlag(), []);
    useIsoLayoutEffect(() => {
      syncCindySidebarRowHoverBg(tokens.hoverBg);
    }, [tokens.hoverBg]);

    // Push-based active workspace & archived-agent key channels so switching sessions only
    // re-renders the previous active row and the new active row (never busting memoized bodies).
    const activeWsKey = active.workspace?.key ?? null;
    const activeWsKeyChannelRef = useRef<ActiveWsKeyChannel | null>(null);
    if (!activeWsKeyChannelRef.current) {
      let current: string | null = activeWsKey;
      const listeners = new Set<() => void>();
      activeWsKeyChannelRef.current = {
        get: () => current,
        subscribe: (listener) => {
          listeners.add(listener);
          return () => {
            listeners.delete(listener);
          };
        },
        set: (next) => {
          if (current === next) return;
          current = next;
          for (const listener of listeners) {
            listener();
          }
        },
      };
    }
    const activeWsKeyChannel = activeWsKeyChannelRef.current;
    useIsoLayoutEffect(() => {
      activeWsKeyChannel.set(activeWsKey);
    }, [activeWsKeyChannel, activeWsKey]);

    const activeAgentKey = active.agent ? `${active.agent.hostId}::${active.agent.id}` : null;
    const activeAgentKeyChannelRef = useRef<ActiveWsKeyChannel | null>(null);
    if (!activeAgentKeyChannelRef.current) {
      let current: string | null = activeAgentKey;
      const listeners = new Set<() => void>();
      activeAgentKeyChannelRef.current = {
        get: () => current,
        subscribe: (listener) => {
          listeners.add(listener);
          return () => {
            listeners.delete(listener);
          };
        },
        set: (next) => {
          if (current === next) return;
          current = next;
          for (const listener of listeners) {
            listener();
          }
        },
      };
    }
    const activeAgentKeyChannel = activeAgentKeyChannelRef.current;
    useIsoLayoutEffect(() => {
      activeAgentKeyChannel.set(activeAgentKey);
    }, [activeAgentKeyChannel, activeAgentKey]);

    const navigationRef = useRef(navigation);
    navigationRef.current = navigation;
    const dismissRef = useRef(dismiss);
    dismissRef.current = dismiss;
    const compactLayoutRef = useRef(layout.compact);
    compactLayoutRef.current = layout.compact;

    const hostInfo = useMemo(() => {
      const labels = new Map<string, string>();
      // Prefer daemon `self.serverId` when resolved so single-remote-host clients and
      // multi-host rosters accurately detect remote vs local hosts.
      const primaryHostId = localHostId ?? (hosts.length > 1 ? (hosts[0]?.serverId ?? null) : null);
      for (const h of hosts) {
        labels.set(h.serverId, h.label);
      }
      return {
        labels,
        primaryHostId,
        hasMultipleHosts: hosts.length > 1,
      };
    }, [hosts, localHostId]);

    // 1. Single top-level project catalog for ProjectRef lookups (`+` button & archive redirect)
    const projectRefs = useProjects();
    const projectRefByKey = useMemo(() => {
      const map = new Map<string, ProjectRef>();
      for (const ref of projectRefs) {
        map.set(ref.key, ref);
        map.set(`${ref.hostId}::${ref.id}`, ref);
      }
      return map;
    }, [projectRefs]);

    // 2. Single top-level root-agent projection grouped by `workspace.key` (excludes subagents!)
    const agentsByWorkspaceGroups = useAgents(
      useMemo(
        () => ({
          where: (a: PluginAgentSnapshot) => !a.background && a.parentAgentId === null,
          orderBy: (a: PluginAgentSnapshot, b: PluginAgentSnapshot) => {
            const diff = rankPrimaryAgent(b) - rankPrimaryAgent(a);
            if (diff !== 0) return diff;
            return agentActivityMs(b) - agentActivityMs(a);
          },
          groupBy: (a: PluginAgentSnapshot) => a.workspace.key,
        }),
        [],
      ),
    );

    const primaryAgentMap = useMemo(() => {
      const map = new Map<string, AgentRef>();
      for (const group of agentsByWorkspaceGroups) {
        const first = group.items[0];
        if (first) map.set(group.key, first);
      }
      return map;
    }, [agentsByWorkspaceGroups]);

    const sortByRecency = useCallback(
      (a: PluginWorkspaceSnapshot, b: PluginWorkspaceSnapshot) =>
        pickWorkspaceActivityMs(b) - pickWorkspaceActivityMs(a),
      [],
    );

    const searchQueryKey = debouncedSearch ? `${debouncedSearch}\0${providers.length}` : "";
    const activeMatchedAgentKeys =
      searchQueryKey && matchedAgentWsKeys?.queryKey === searchQueryKey
        ? matchedAgentWsKeys.keys
        : null;

    const matchesSearch = useCallback(
      (w: PluginWorkspaceSnapshot): boolean => {
        if (!debouncedSearch) return true;
        const wsHay =
          `${w.title ?? ""} ${w.name ?? ""} ${w.projectDisplayName ?? ""} ${w.branch ?? ""}`.toLowerCase();
        if (wsHay.includes(debouncedSearch)) return true;
        return activeMatchedAgentKeys?.has(w.ref.key) ?? false;
      },
      [debouncedSearch, activeMatchedAgentKeys],
    );

    const displayConfig = useMemo<CindyRowDisplayConfig>(
      () => ({
        sidebarShowRemoteSignal: settings.sidebarShowRemoteSignal,
        sidebarShowModelSubtitle: settings.sidebarShowModelSubtitle,
        sidebarShowBranch: settings.sidebarShowBranch,
        sidebarShowTimestamps: settings.sidebarShowTimestamps,
        sidebarBreathingRunning: settings.sidebarBreathingRunning,
        sidebarCompact: settings.sidebarCompact,
      }),
      [
        settings.sidebarShowRemoteSignal,
        settings.sidebarShowModelSubtitle,
        settings.sidebarShowBranch,
        settings.sidebarShowTimestamps,
        settings.sidebarBreathingRunning,
        settings.sidebarCompact,
      ],
    );

    const collapsedSet = useMemo(
      () => new Set(settings.collapsedProjectKeys),
      [settings.collapsedProjectKeys],
    );

    const handleToggleProjectCollapse = useCallback(
      (projectKey: string) => {
        const latest = store.getSettings();
        const hasKey = latest.collapsedProjectKeys.includes(projectKey);
        const nextCollapsed = hasKey
          ? latest.collapsedProjectKeys.filter((k) => k !== projectKey)
          : [...latest.collapsedProjectKeys, projectKey].slice(-MAX_COLLAPSED_PROJECTS);
        store.ingestSettingsSnapshot({ ...latest, collapsedProjectKeys: nextCollapsed });
        saveSettingsPatch((curr) => {
          const exists = curr.collapsedProjectKeys.includes(projectKey);
          return {
            collapsedProjectKeys: exists
              ? curr.collapsedProjectKeys.filter((k) => k !== projectKey)
              : [...curr.collapsedProjectKeys, projectKey].slice(-MAX_COLLAPSED_PROJECTS),
          };
        });
      },
      [store, saveSettingsPatch],
    );

    const allFoldersCollapsed = useMemo(
      () => allFolderKeys.length > 0 && allFolderKeys.every((k) => collapsedSet.has(k)),
      [allFolderKeys, collapsedSet],
    );

    const handleToggleCollapseAllFolders = useCallback(() => {
      if (allFolderKeys.length === 0) return;
      const latest = store.getSettings();
      const nextCollapsed = allFoldersCollapsed
        ? []
        : allFolderKeys.slice(0, MAX_COLLAPSED_PROJECTS);
      store.ingestSettingsSnapshot({ ...latest, collapsedProjectKeys: nextCollapsed });
      saveSettingsPatch({ collapsedProjectKeys: nextCollapsed });
    }, [allFolderKeys, allFoldersCollapsed, store, saveSettingsPatch]);

    // Refs for safe active-workspace navigation without recreating callbacks on every render
    const activeWorkspaceRef = useRef<WorkspaceRef | null>(active.workspace);
    activeWorkspaceRef.current = active.workspace;
    const activeAgentRef = useRef<AgentRef | null>(active.agent);
    activeAgentRef.current = active.agent;
    const projectRefByKeyRef = useRef(projectRefByKey);
    projectRefByKeyRef.current = projectRefByKey;
    const projectRefsRef = useRef(projectRefs);
    projectRefsRef.current = projectRefs;
    const allVisibleRefsRef = useRef<readonly WorkspaceRef[]>([]);
    const hostsRef = useRef(hosts);
    hostsRef.current = hosts;
    const primaryHostIdRef = useRef<string | null>(hostInfo.primaryHostId);
    primaryHostIdRef.current = hostInfo.primaryHostId;

    const resolveHostApi = useCallback(
      (
        hostId: string,
      ): { ok: true; api: HostPaseoApi } | { ok: false; reason: "offline" | "unavailable" } => {
        const trimmed = hostId.trim();
        if (!trimmed) {
          return { ok: true, api: paseo };
        }
        const hostEntry = hostsRef.current.find((h) => h.serverId === trimmed);
        if (hostEntry && hostEntry.status !== "online") {
          return { ok: false, reason: "offline" };
        }
        if (typeof getPaseoClient === "function") {
          try {
            return { ok: true, api: getPaseoClient(trimmed) };
          } catch {
            // Fall through only when targeting the local host.
          }
        }
        const localId = localHostIdRef.current?.trim() || primaryHostIdRef.current?.trim() || "";
        if (!localId || trimmed === localId) {
          return { ok: true, api: paseo };
        }
        return { ok: false, reason: "unavailable" };
      },
      [paseo],
    );

    const loadArchived = useCallback(async () => {
      const seq = archivedFetchSeqRef.current + 1;
      archivedFetchSeqRef.current = seq;
      setArchivedLoading(true);
      setArchivedError(null);

      try {
        let resolvedLocalHostId = localHostIdRef.current;
        if (!resolvedLocalHostId) {
          try {
            const dir = await paseo.hosts.list();
            if (dir.self.serverId) {
              resolvedLocalHostId = dir.self.serverId;
              localHostIdRef.current = resolvedLocalHostId;
            }
          } catch {
            // Fall back to primary host ID below; server RPC still validates ownership.
          }
        }

        const targets: Array<{ hostId: string; api: HostPaseoApi }> = [];
        const seenHostIds = new Set<string>();
        if (typeof getPaseoClient === "function") {
          const onlineHosts = hostsRef.current
            .filter((h) => h.status === "online" && h.serverId.trim().length > 0)
            .slice(0, MAX_ARCHIVED_HOSTS);
          for (const host of onlineHosts) {
            const sid = host.serverId.trim();
            if (seenHostIds.has(sid)) continue;
            try {
              const api = getPaseoClient(sid);
              seenHostIds.add(sid);
              targets.push({ hostId: sid, api });
            } catch {
              // Skip host that went offline or isn't ready yet.
            }
          }
        }
        if (targets.length === 0) {
          const fallbackHostId = resolvedLocalHostId ?? primaryHostIdRef.current ?? "";
          targets.push({ hostId: fallbackHostId, api: paseo });
        }

        const fetchHostArchived = async (target: {
          hostId: string;
          api: HostPaseoApi;
        }): Promise<{ items: ArchivedAgentItem[]; hitCap: boolean }> => {
          const hostItems: ArchivedAgentItem[] = [];
          const seenIds = new Set<string>();
          let cursor: string | undefined;
          let hitCap = false;
          let useLegacyFilter = false;

          for (let page = 0; page < MAX_ARCHIVED_PAGES; page += 1) {
            let res;
            try {
              res = await target.api.agents.list(
                useLegacyFilter
                  ? {
                      filter: { includeArchived: true },
                      sort: [{ key: "updated_at", direction: "desc" }],
                      page: cursor
                        ? { limit: ARCHIVED_PAGE_SIZE, cursor }
                        : { limit: ARCHIVED_PAGE_SIZE },
                    }
                  : {
                      filter: { archivedOnly: true, excludeSubagents: true },
                      sort: [{ key: "archived_at", direction: "desc" }],
                      page: cursor
                        ? { limit: ARCHIVED_PAGE_SIZE, cursor }
                        : { limit: ARCHIVED_PAGE_SIZE },
                    },
              );
            } catch (err) {
              if (!useLegacyFilter && page === 0) {
                // Gracefully fall back if a remote host runs an older daemon predating `archivedOnly`/`archived_at`.
                useLegacyFilter = true;
                res = await target.api.agents.list({
                  filter: { includeArchived: true },
                  sort: [{ key: "updated_at", direction: "desc" }],
                  page: { limit: ARCHIVED_PAGE_SIZE },
                });
              } else {
                throw err;
              }
            }
            if (!mountedRef.current || archivedFetchSeqRef.current !== seq) {
              return { items: [], hitCap: false };
            }

            for (const entry of res.entries) {
              const agent = entry.agent;
              if (!agent.archivedAt || agent.background || agent.internal) continue;
              if (extractParentAgentId(agent)) continue;
              if (seenIds.has(agent.id)) continue;
              seenIds.add(agent.id);

              const wsNameRaw = (entry.project?.workspaceName ?? "").trim();
              const wsName = isGeneratedWorkspaceFolderName(wsNameRaw) ? "" : wsNameRaw;
              const agentTitle = (agent.title ?? "").trim();
              const rawFolder = extractFolderName(agent.cwd);
              const isManagedStandalone =
                isManagedStandalonePath(agent.cwd) || isGeneratedWorkspaceFolderName(rawFolder);
              const explicitProjectName = (entry.project?.projectName ?? "").trim();
              const projectName =
                explicitProjectName ||
                (isManagedStandalone ? strings.sectionNoProject : rawFolder);
              const hasDistinctWs = Boolean(wsName && agentTitle && wsName !== agentTitle);
              const title = hasDistinctWs
                ? wsName
                : agentTitle || wsName || projectName || agent.id;
              const secondaryTitle = hasDistinctWs ? agentTitle : null;
              const archivedMs =
                parseMs(agent.archivedAt) ||
                parseMs(agent.updatedAt) ||
                parseMs(agent.createdAt);

              hostItems.push({
                kind: "agent",
                id: agent.id,
                hostId: target.hostId,
                workspaceId: agent.workspaceId ?? "",
                title,
                secondaryTitle,
                projectName,
                directory: agent.cwd || null,
                isManagedDirectory: isManagedStandalone,
                provider: agent.provider,
                model: agent.model ?? null,
                archivedMs,
              });

              if (hostItems.length >= MAX_ARCHIVED_ITEMS) {
                hitCap = true;
                break;
              }
            }

            if (hitCap) break;
            const nextCursor = res.pageInfo.nextCursor;
            if (!res.pageInfo.hasMore || !nextCursor) break;
            if (page === MAX_ARCHIVED_PAGES - 1) {
              hitCap = true;
              break;
            }
            cursor = nextCursor;
          }

          return { items: hostItems, hitCap };
        };

        const [settled] = await Promise.all([
          Promise.allSettled(targets.map((t) => fetchHostArchived(t))),
          store.refreshDeletedWorkspaces({ includeOrphans: true }).catch(() => undefined),
        ]);
        if (!mountedRef.current || archivedFetchSeqRef.current !== seq) return;

        const collected = new Map<string, ArchivedAgentItem>();
        const wsWithArchivedAgent = new Set<string>();
        let hitCap = false;
        let succeededHosts = 0;
        let firstError: string | null = null;

        for (const outcome of settled) {
          if (outcome.status === "fulfilled") {
            succeededHosts += 1;
            if (outcome.value.hitCap) hitCap = true;
            for (const item of outcome.value.items) {
              const key = `agent::${item.hostId}::${item.id}`;
              if (!collected.has(key)) {
                collected.set(key, item);
                if (item.workspaceId) wsWithArchivedAgent.add(item.workspaceId);
              }
            }
          } else if (!firstError) {
            firstError =
              outcome.reason instanceof Error
                ? outcome.reason.message
                : strings.archivedLoadFailed;
          }
        }

        const localHostForOrphans =
          resolvedLocalHostId ?? primaryHostIdRef.current ?? targets[0]?.hostId ?? "";
        const orphanShells = store.getOrphanEmptyWorkspaces();
        for (const ws of orphanShells) {
          if (wsWithArchivedAgent.has(ws.workspaceId)) continue;
          const rawFolder = extractFolderName(ws.cwd);
          const isManagedStandalone =
            isManagedStandalonePath(ws.cwd) ||
            isGeneratedWorkspaceFolderName(rawFolder) ||
            isGeneratedWorkspaceFolderName(ws.displayName);
          const safeDisplayName = isGeneratedWorkspaceFolderName(ws.displayName)
            ? ""
            : ws.displayName;
          const projectName = isManagedStandalone
            ? strings.sectionNoProject
            : rawFolder || safeDisplayName || strings.sectionNoProject;
          const title = (ws.title || safeDisplayName || projectName || ws.workspaceId).trim();
          const key = `empty-workspace::${localHostForOrphans}::${ws.workspaceId}`;
          if (!collected.has(key)) {
            collected.set(key, {
              kind: "empty-workspace",
              id: ws.workspaceId,
              hostId: localHostForOrphans,
              workspaceId: ws.workspaceId,
              title,
              secondaryTitle: strings.archivedEmptyWorkspaceTag,
              projectName,
              directory: ws.cwd,
              isManagedDirectory: isManagedStandalone,
              provider: null,
              model: null,
              archivedMs: parseMs(ws.archivedAt),
            });
          }
        }

        if (succeededHosts === 0 && orphanShells.length === 0) {
          setArchivedError(firstError || strings.archivedLoadFailed);
          return;
        }

        const sortedAll = Array.from(collected.values()).sort(
          (a, b) => b.archivedMs - a.archivedMs,
        );
        if (sortedAll.length > MAX_ARCHIVED_ITEMS) {
          hitCap = true;
        }
        const sorted = sortedAll.slice(0, MAX_ARCHIVED_ITEMS);
        setArchivedItems(sorted);
        setArchivedCapped(hitCap);
        setArchivedLoaded(true);
        setArchivedLoadedAtMs(Date.now());
        archivedDirtyRef.current = false;
      } catch (err) {
        if (!mountedRef.current || archivedFetchSeqRef.current !== seq) return;
        const msg = err instanceof Error ? err.message : strings.archivedLoadFailed;
        setArchivedError(msg || strings.archivedLoadFailed);
      } finally {
        if (mountedRef.current && archivedFetchSeqRef.current === seq) {
          setArchivedLoading(false);
        }
      }
    }, [
      paseo,
      store,
      strings.archivedEmptyWorkspaceTag,
      strings.archivedLoadFailed,
      strings.sectionNoProject,
    ]);

    const handleToggleArchivedExpanded = useCallback(() => {
      setArchivedExpanded((prev) => {
        const next = !prev;
        if (next) {
          setArchivedVisibleCount(INITIAL_ARCHIVED_VISIBLE);
          if (!archivedLoaded || archivedDirtyRef.current) {
            void loadArchived();
          }
        }
        return next;
      });
    }, [archivedLoaded, loadArchived]);

    const handleRefreshArchived = useCallback(() => {
      void loadArchived();
    }, [loadArchived]);

    const handleShowMoreArchived = useCallback(() => {
      setArchivedVisibleCount((prev) => prev + ARCHIVED_VISIBLE_STEP);
    }, []);

    const leaveAgentIfActive = useCallback(
      (agentId: string, hostId: string) => {
        const current = activeAgentRef.current;
        if (!current) return;
        if (current.id !== agentId) return;
        if (hostId && current.hostId && current.hostId !== hostId) return;

        const fallbackWorkspace = allVisibleRefsRef.current[0];
        if (fallbackWorkspace) {
          navigationRef.current.openWorkspace(fallbackWorkspace);
          return;
        }
        const firstProject = projectRefsRef.current[0];
        if (firstProject) {
          navigationRef.current.openProject(firstProject);
          return;
        }
        navigateToNewWorkspaceFallback();
      },
      [],
    );

    const leaveWorkspaceIfActive = useCallback(
      (removingRef: WorkspaceRef, projectKey: string) => {
        const current = activeWorkspaceRef.current;
        if (!current) return;
        const isCurrent =
          current.key === removingRef.key ||
          (current.id === removingRef.id && current.hostId === removingRef.hostId);
        if (!isCurrent) return;

        // Match Paseo's native archive redirect so we never land on a dead workspace screen.
        const preferredProject = projectRefByKeyRef.current.get(projectKey);
        if (preferredProject) {
          navigationRef.current.openProject(preferredProject);
          return;
        }
        const fallbackWorkspace = allVisibleRefsRef.current.find(
          (w) =>
            w.key !== removingRef.key &&
            !(w.id === removingRef.id && w.hostId === removingRef.hostId),
        );
        if (fallbackWorkspace) {
          navigationRef.current.openWorkspace(fallbackWorkspace);
          return;
        }
        const firstProject = projectRefsRef.current[0];
        if (firstProject) {
          navigationRef.current.openProject(firstProject);
          return;
        }
        navigateToNewWorkspaceFallback();
      },
      [],
    );

    // --- Context Menu & Row Action Callbacks ---

    const handleTogglePin = useCallback(
      async (target: CindyWorkspaceActionTarget) => {
        if (!target.ref) return;
        try {
          await paseo.workspaces.ref(target.ref).setPinned(!target.pinned);
          toast.show(target.pinned ? strings.toastUnpinned : strings.toastPinned, {
            durationMs: 1400,
          });
        } catch {
          toast.error(strings.toastPinFailed);
        }
      },
      [paseo, toast, strings],
    );

    const handleRename = useCallback(
      async (target: CindyWorkspaceActionTarget, nextTitle: string | null): Promise<boolean> => {
        if (!target.ref) return false;
        try {
          await paseo.workspaces.ref(target.ref).setTitle(nextTitle);
          toast.show(nextTitle ? strings.toastRenamed : strings.toastRenameReset, {
            variant: "success",
            durationMs: 1600,
          });
          return true;
        } catch {
          toast.error(strings.toastRenameFailed);
          return false;
        }
      },
      [paseo, toast, strings],
    );

    const copyWithFeedback = useCallback(
      async (text: string, successMsg: string) => {
        try {
          await copyText(text);
          toast.show(successMsg, { durationMs: 1400 });
          return;
        } catch {
          // Fall back to direct Web clipboard helper if needed.
        }
        const ok = await copyTextOnWeb(text);
        if (ok) {
          toast.show(successMsg, { durationMs: 1400 });
        } else {
          toast.error(strings.toastCopyFailed);
        }
      },
      [toast, strings],
    );

    const handleCopyTitle = useCallback(
      (target: CindyWorkspaceActionTarget) => {
        void copyWithFeedback(target.title, strings.toastCopiedTitle);
      },
      [copyWithFeedback, strings],
    );

    const handleCopyPath = useCallback(
      (target: CindyWorkspaceActionTarget) => {
        if (!target.directory) {
          toast.show(strings.toastNoPath, { variant: "info" });
          return;
        }
        void copyWithFeedback(target.directory, strings.toastCopiedPath);
      },
      [copyWithFeedback, toast, strings],
    );

    const handleArchive = useCallback(
      async (
        target: CindyWorkspaceActionTarget,
        options?: { readonly force?: boolean; readonly confirmedRunning?: boolean },
      ): Promise<CindyArchiveResult> => {
        if (!target.ref) {
          if (!target.agentId) return { ok: false };
          const resolved = resolveHostApi(target.hostId);
          if (!resolved.ok) {
            toast.error(strings.toastArchiveFailed);
            return { ok: false };
          }
          try {
            await resolved.api.agents.ref(target.agentId).archive();
            if (archivedExpandedRef.current) {
              void loadArchived();
            } else {
              archivedDirtyRef.current = true;
            }
            toast.show(strings.toastArchived, { variant: "success", durationMs: 1800 });
            return { ok: true };
          } catch {
            toast.error(strings.toastArchiveFailed);
            return { ok: false };
          }
        }
        const wsHandle = paseo.workspaces.ref(target.ref);
        const normalizeWarnings = (
          raw:
            | ReadonlyArray<{
                message?: unknown;
                code?: unknown;
                plugin?: { name?: unknown; id?: unknown };
              }>
            | undefined,
        ): CindyArchiveWarning[] => {
          if (!Array.isArray(raw)) return [];
          const out: CindyArchiveWarning[] = [];
          for (const w of raw) {
            const msg = typeof w?.message === "string" ? w.message.trim() : "";
            if (!msg) continue;
            const code = typeof w?.code === "string" ? w.code.trim() : undefined;
            const pluginName =
              typeof w?.plugin?.name === "string" && w.plugin.name.trim()
                ? w.plugin.name.trim()
                : typeof w?.plugin?.id === "string" && w.plugin.id.trim()
                  ? w.plugin.id.trim()
                  : undefined;
            out.push({
              message: msg,
              ...(code ? { code } : {}),
              ...(pluginName ? { pluginName } : {}),
            });
          }
          return out;
        };

        try {
          let result = await wsHandle.archive(options?.force ? { force: true } : undefined);
          if (result.error) {
            toast.error(result.error);
            return { ok: false };
          }
          if (!result.archivedAt) {
            const warnings = normalizeWarnings(result.warnings);
            // If the user ALREADY confirmed the running-agent prompt and the ONLY warning
            // returned by Paseo v0.22+ is `agents.running`, proceed with `{ force: true }`
            // immediately without asking twice. Any additional warning (dirty worktree,
            // non-empty standalone folder, plugin hook) is surfaced for explicit Force Archive.
            if (
              !options?.force &&
              options?.confirmedRunning &&
              warnings.length > 0 &&
              warnings.every((w) => w.code === "agents.running")
            ) {
              result = await wsHandle.archive({ force: true });
              if (result.error) {
                toast.error(result.error);
                return { ok: false };
              }
            }
          }
          if (!result.archivedAt) {
            const warnings = normalizeWarnings(result.warnings);
            if (warnings.length > 0) {
              return { ok: false, warnings };
            }
            toast.error(strings.toastArchiveFailed);
            return { ok: false };
          }
          leaveWorkspaceIfActive(target.ref, target.projectKey);
          if (archivedExpandedRef.current) {
            void loadArchived();
          } else {
            archivedDirtyRef.current = true;
          }
          toast.show(strings.toastArchived, { variant: "success", durationMs: 1800 });
          return { ok: true };
        } catch {
          toast.error(strings.toastArchiveFailed);
          return { ok: false };
        }
      },
      [leaveWorkspaceIfActive, loadArchived, paseo, resolveHostApi, toast, strings],
    );

    const handleRestore = useCallback(
      async (target: CindyWorkspaceActionTarget): Promise<boolean> => {
        if (!target.isArchived || !target.agentId) return false;
        const resolved = resolveHostApi(target.hostId);
        if (!resolved.ok) {
          toast.error(
            resolved.reason === "offline"
              ? strings.toastRestoreHostOffline
              : strings.toastRestoreFailed,
          );
          return false;
        }
        const hostApi = resolved.api;
        const checkWorkspaceActive = async (): Promise<boolean | null> => {
          if (!target.workspaceId) return null;
          try {
            const ws = await hostApi.workspaces.ref(target.workspaceId).refresh();
            return Boolean(ws && !ws.archivingAt);
          } catch {
            return false;
          }
        };

        try {
          const handle = hostApi.agents.ref(target.agentId);
          const reloaded = await handle.reload();
          let isRestored = Boolean(reloaded && (reloaded.agent.archivedAt ?? null) === null);
          if (!isRestored) {
            const verified = await handle.refresh().catch(() => null);
            isRestored = Boolean(verified && (verified.agent.archivedAt ?? null) === null);
          }
          if (!isRestored) {
            const wsActive = await checkWorkspaceActive();
            if (wsActive === false) {
              toast.show(strings.toastRestoreWorkspaceRequired, {
                variant: "warning",
                durationMs: 4200,
              });
            } else {
              toast.error(strings.toastRestoreFailed);
            }
            return false;
          }
          setArchivedItems((prev) =>
            prev.filter(
              (item) =>
                !(item.id === target.agentId && (!target.hostId || item.hostId === target.hostId)),
            ),
          );
          const wsActive = await checkWorkspaceActive();
          if (wsActive === false) {
            toast.show(strings.toastRestoredWorkspaceArchived, {
              variant: "info",
              durationMs: 4200,
            });
          } else {
            toast.show(strings.toastRestored, { variant: "success", durationMs: 1800 });
          }
          return true;
        } catch (err) {
          const msg = err instanceof Error ? err.message : "";
          const wsActive = await checkWorkspaceActive();
          if (wsActive === false || /workspace.*archiv|archiv.*workspace/i.test(msg)) {
            toast.show(strings.toastRestoreWorkspaceRequired, {
              variant: "warning",
              durationMs: 4200,
            });
          } else {
            toast.error(msg || strings.toastRestoreFailed);
          }
          return false;
        }
      },
      [resolveHostApi, toast, strings],
    );

    const handleDelete = useCallback(
      async (target: CindyWorkspaceActionTarget): Promise<boolean> => {
        if (target.isArchived) {
          try {
            let resolvedHostId = target.hostId.trim();
            if (!resolvedHostId) {
              resolvedHostId = localHostIdRef.current?.trim() ?? "";
            }
            if (!resolvedHostId) {
              try {
                const dir = await paseo.hosts.list();
                if (dir.self.serverId) {
                  resolvedHostId = dir.self.serverId.trim();
                  localHostIdRef.current = resolvedHostId;
                }
              } catch {
                // Handled below via fail-closed check.
              }
            }
            if (!resolvedHostId) {
              toast.error(strings.toastDeleteFailed);
              return false;
            }

            // Deleting an archived empty workspace shell (0 user conversations inside)
            if (target.isEmptyWorkspace || (!target.agentId && target.workspaceId)) {
              if (!target.workspaceId) return false;
              const result = await deleteWorkspace({
                workspaceId: target.workspaceId,
                hostId: resolvedHostId,
              });
              if (!result.ok) {
                toast.error(result.error || strings.toastDeleteFailed);
                return false;
              }
              store.recordDeletedWorkspace(target.workspaceId);
              setArchivedItems((prev) =>
                prev.filter(
                  (item) =>
                    !(
                      item.kind === "empty-workspace" &&
                      item.workspaceId === target.workspaceId
                    ),
                ),
              );
              toast.show(strings.toastDeleted, { variant: "success", durationMs: 1800 });
              return true;
            }

            if (!target.agentId) return false;
            const result = await deleteAgent({
              agentId: target.agentId,
              hostId: resolvedHostId,
              archivedOnly: true,
            });
            if (!result.ok) {
              toast.error(result.error || strings.toastDeleteFailed);
              return false;
            }
            if (result.autoTombstonedWorkspaceId) {
              store.recordDeletedWorkspace(result.autoTombstonedWorkspaceId);
            }
            setArchivedItems((prev) =>
              prev.filter(
                (item) =>
                  !(
                    item.kind === "agent" &&
                    item.id === target.agentId &&
                    (!resolvedHostId || item.hostId === resolvedHostId)
                  ),
              ),
            );
            leaveAgentIfActive(target.agentId, resolvedHostId);
            toast.show(strings.toastDeleted, { variant: "success", durationMs: 1800 });
            return true;
          } catch (err) {
            const msg = err instanceof Error ? err.message : "";
            toast.error(msg || strings.toastDeleteFailed);
            return false;
          }
        }

        if (!target.ref) return false;
        const workspaceHostId = target.ref.hostId.trim();
        if (!workspaceHostId) {
          toast.error(strings.toastDeleteFailed);
          return false;
        }
        try {
          const result = await deleteWorkspace({
            workspaceId: target.ref.id,
            hostId: workspaceHostId,
          });
          if (!result.ok) {
            if (result.archivedWorkspace && result.partialError) {
              leaveWorkspaceIfActive(target.ref, target.projectKey);
              if (archivedExpandedRef.current) {
                void loadArchived();
              } else {
                archivedDirtyRef.current = true;
              }
              toast.show(strings.toastDeletePartial(result.partialError), {
                variant: "warning",
              });
              return true;
            }
            toast.error(result.error || strings.toastDeleteFailed);
            return false;
          }
          store.recordDeletedWorkspace(target.ref.id);
          leaveWorkspaceIfActive(target.ref, target.projectKey);
          if (archivedExpandedRef.current) {
            setArchivedItems((prev) =>
              prev.filter((item) => item.workspaceId !== target.workspaceId),
            );
          } else {
            archivedDirtyRef.current = true;
          }
          toast.show(
            result.deletedAgentCount > 0
              ? strings.toastDeletedWithCount(result.deletedAgentCount)
              : strings.toastDeleted,
            { variant: "success", durationMs: 1800 },
          );
          return true;
        } catch (err) {
          const msg = err instanceof Error ? err.message : "";
          toast.error(msg || strings.toastDeleteFailed);
          return false;
        }
      },
      [
        deleteAgent,
        deleteWorkspace,
        leaveAgentIfActive,
        leaveWorkspaceIfActive,
        loadArchived,
        paseo,
        store,
        toast,
        strings,
      ],
    );

    const menuCallbacks = useMemo<CindyWorkspaceMenuCallbacks>(
      () => ({
        onTogglePin: handleTogglePin,
        onRename: handleRename,
        onCopyTitle: handleCopyTitle,
        onCopyPath: handleCopyPath,
        onArchive: handleArchive,
        onRestore: handleRestore,
        onDelete: handleDelete,
      }),
      [
        handleTogglePin,
        handleRename,
        handleCopyTitle,
        handleCopyPath,
        handleArchive,
        handleRestore,
        handleDelete,
      ],
    );

    const handleQuickArchive = useCallback(
      (target: CindyWorkspaceActionTarget, anchorEl: unknown, anchorDomId: string) => {
        const openArchiveConfirm = (archiveWarnings?: readonly CindyArchiveWarning[]) => {
          const spec: CindyFloatingMenuSpec = {
            target,
            tokens,
            strings,
            callbacks: menuCallbacks,
            initialMode: "confirm-archive",
            ...(archiveWarnings && archiveWarnings.length > 0
              ? { initialArchiveWarnings: archiveWarnings }
              : {}),
          };
          if (
            isWebFloatingMenuSupported() &&
            openCindyFloatingMenuAtElement(anchorEl, anchorDomId, spec)
          ) {
            return;
          }
          setFallbackModal({ target, mode: "confirm-archive", archiveWarnings });
        };

        if (
          target.indicator === "running" ||
          target.indicator === "waiting" ||
          target.indicator === "needs_input"
        ) {
          openArchiveConfirm();
          return;
        }
        void handleArchive(target, { force: false }).then((res) => {
          if (!res.ok && res.warnings && res.warnings.length > 0) {
            openArchiveConfirm(res.warnings);
          }
        });
      },
      [tokens, strings, menuCallbacks, handleArchive],
    );

    const handleOpenFallbackModal = useCallback(
      (target: CindyWorkspaceActionTarget, mode: CindyWorkspaceMenuMode) => {
        setFallbackModal({ target, mode });
      },
      [],
    );

    const compactPlatform = layout.compact || Platform.OS !== "web";

    const handleOpenWorkspace = useCallback((ref: WorkspaceRef) => {
      navigationRef.current.openWorkspace(ref);
      if (compactLayoutRef.current) dismissRef.current();
    }, []);

    const handleOpenAgent = useCallback((ref: AgentRef) => {
      navigationRef.current.openAgent(ref);
      if (compactLayoutRef.current) dismissRef.current();
    }, []);

    const handleOpenProject = useCallback((ref: ProjectRef) => {
      navigationRef.current.openProject(ref);
      if (compactLayoutRef.current) dismissRef.current();
    }, []);

    const handleOpenArchivedAgent = useCallback((item: ArchivedAgentItem): boolean => {
      const resolvedHostId =
        item.hostId.trim() ||
        localHostIdRef.current?.trim() ||
        primaryHostIdRef.current?.trim() ||
        "";
      if (!resolvedHostId || !item.id) return false;
      const agentRef: AgentRef = Object.freeze({
        kind: "agent",
        key: JSON.stringify([resolvedHostId, item.id]),
        hostId: resolvedHostId,
        id: item.id,
      });
      navigationRef.current.openAgent(agentRef);
      if (compactLayoutRef.current) dismissRef.current();
      return true;
    }, []);

    const handleOpenArchivedWorkspace = useCallback((item: ArchivedAgentItem): boolean => {
      const resolvedHostId =
        item.hostId.trim() ||
        localHostIdRef.current?.trim() ||
        primaryHostIdRef.current?.trim() ||
        "";
      if (!resolvedHostId || !item.workspaceId) return false;
      const wsRef: WorkspaceRef = Object.freeze({
        kind: "workspace",
        key: JSON.stringify([resolvedHostId, item.workspaceId]),
        hostId: resolvedHostId,
        id: item.workspaceId,
      });
      navigationRef.current.openWorkspace(wsRef);
      if (compactLayoutRef.current) dismissRef.current();
      return true;
    }, []);

    const renderRow = useCallback(
      (wsRef: WorkspaceRef, rowSection: string, indented: boolean) => {
        const key = wsRef.key;
        const isRemote =
          hostInfo.primaryHostId !== null && wsRef.hostId !== hostInfo.primaryHostId;
        return (
          <CindyWorkspaceRow
            key={`${rowSection}:${key}`}
            wsRef={wsRef}
            rowSection={rowSection}
            primaryAgentRef={primaryAgentMap.get(key) ?? null}
            activeWsKeyChannel={activeWsKeyChannel}
            isRemoteHost={isRemote}
            hostLabel={hostInfo.labels.get(wsRef.hostId) ?? null}
            compactPlatform={compactPlatform}
            displayConfig={displayConfig}
            providers={providers}
            tokens={tokens}
            strings={strings}
            store={store}
            indented={indented}
            menuCallbacks={menuCallbacks}
            registerRowMenu={registerRowMenu}
            onOpenWorkspace={handleOpenWorkspace}
            onOpenAgent={handleOpenAgent}
            onQuickArchive={handleQuickArchive}
            onOpenFallbackModal={handleOpenFallbackModal}
          />
        );
      },
      [
        hostInfo,
        primaryAgentMap,
        activeWsKeyChannel,
        compactPlatform,
        displayConfig,
        providers,
        tokens,
        strings,
        store,
        menuCallbacks,
        registerRowMenu,
        handleOpenWorkspace,
        handleOpenAgent,
        handleQuickArchive,
        handleOpenFallbackModal,
      ],
    );

    const hasActiveSearch = debouncedSearch.length > 0;
    const showFolderCollapseToggle =
      settings.sidebarGrouping === "project" && allFolderKeys.length > 0 && !hasActiveSearch;

    return (
      <View
        ref={rootRef}
        nativeID={rootDomId}
        style={[styles.container, { backgroundColor: tokens.sidebarBg }]}
        {...CINDY_SIDEBAR_ROOT_WEB}
      >
        {hasActiveSearch ? (
          <CindySearchAgentMatcher
            queryKey={searchQueryKey}
            searchLower={debouncedSearch}
            store={store}
            providers={providers}
            onChange={setMatchedAgentWsKeys}
          />
        ) : null}
        {/* Compact search / folder collapse / settings utility strip */}
        <View style={styles.topBar}>
          {showSearch ? (
            <View
              style={[
                styles.searchWrap,
                {
                  backgroundColor: tokens.cardBg,
                  borderColor: tokens.border,
                },
              ]}
            >
              <Icon name="Search" size={12} color={tokens.textTertiary} />
              <TextInput
                value={searchText}
                onChangeText={setSearchText}
                placeholder={strings.searchWorkspaces}
                placeholderTextColor={tokens.textTertiary}
                autoFocus
                onKeyPress={(e) => {
                  if (e.nativeEvent.key === "Escape") {
                    setSearchText("");
                    setShowSearch(false);
                  }
                }}
                style={[styles.searchInput, { color: tokens.textPrimary }]}
              />
              {searchText ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setSearchText("")}
                  hitSlop={6}
                >
                  <Icon name="X" size={12} color={tokens.textTertiary} />
                </Pressable>
              ) : null}
            </View>
          ) : (
            <View style={styles.topSpacer} />
          )}

          {showFolderCollapseToggle ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                allFoldersCollapsed ? strings.expandAllFolders : strings.collapseAllFolders
              }
              onPress={handleToggleCollapseAllFolders}
              style={(state) => [
                styles.topIconBtn,
                {
                  backgroundColor: state.pressed
                    ? tokens.selectedBg
                    : isStateHovered(state)
                      ? tokens.hoverBg
                      : "transparent",
                },
              ]}
            >
              <Icon
                name={allFoldersCollapsed ? "ChevronsUpDown" : "ChevronsDownUp"}
                size={13}
                color={tokens.textSecondary}
              />
            </Pressable>
          ) : null}

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={strings.searchWorkspaces}
            onPress={() => {
              if (showSearch) {
                setSearchText("");
                setShowSearch(false);
              } else {
                setShowSearch(true);
              }
            }}
            style={(state) => [
              styles.topIconBtn,
              {
                backgroundColor: state.pressed
                  ? tokens.selectedBg
                  : isStateHovered(state) || showSearch
                    ? tokens.hoverBg
                    : "transparent",
              },
            ]}
          >
            <Icon name={showSearch ? "X" : "Search"} size={13} color={tokens.textSecondary} />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={strings.openSettings}
            onPress={openSettings}
            style={(state) => [
              styles.topIconBtn,
              {
                backgroundColor: state.pressed
                  ? tokens.selectedBg
                  : isStateHovered(state)
                    ? tokens.hoverBg
                    : "transparent",
              },
            ]}
          >
            <Icon name="SlidersHorizontal" size={13} color={tokens.textSecondary} />
          </Pressable>
        </View>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[
            styles.scrollContent,
            compactPlatform && { paddingBottom: 96 },
          ]}
          showsVerticalScrollIndicator={false}
        >
          {settings.sidebarGrouping === "project" ? (
            <CindyProjectGroupedBody
              pinRunningTop={settings.sidebarPinRunningTop}
              showProjectIcon={settings.sidebarShowProjectIcon}
              collapsedSet={collapsedSet}
              projectRefByKey={projectRefByKey}
              onToggleCollapse={handleToggleProjectCollapse}
              onOpenProject={handleOpenProject}
              onFolderKeysChange={handleFolderKeysChange}
              matchesSearch={matchesSearch}
              hasActiveSearch={hasActiveSearch}
              sortByRecency={sortByRecency}
              renderRow={renderRow}
              tokens={tokens}
              strings={strings}
              visibleRefsRef={allVisibleRefsRef}
            />
          ) : (
            <CindyStatusGroupedBody
              pinRunningTop={settings.sidebarPinRunningTop}
              matchesSearch={matchesSearch}
              hasActiveSearch={hasActiveSearch}
              sortByRecency={sortByRecency}
              renderRow={renderRow}
              tokens={tokens}
              strings={strings}
              visibleRefsRef={allVisibleRefsRef}
            />
          )}

          <CindyArchivedSection
            expanded={archivedExpanded}
            loading={archivedLoading}
            loaded={archivedLoaded}
            loadedAtMs={archivedLoadedAtMs}
            capped={archivedCapped}
            error={archivedError}
            items={archivedItems}
            visibleCount={archivedVisibleCount}
            searchLower={debouncedSearch}
            compactPlatform={compactPlatform}
            sidebarCompact={settings.sidebarCompact}
            showTimestamps={settings.sidebarShowTimestamps}
            showRemoteSignal={settings.sidebarShowRemoteSignal}
            hostLabels={hostInfo.labels}
            primaryHostId={hostInfo.primaryHostId}
            hasMultipleHosts={hostInfo.hasMultipleHosts}
            providers={providers}
            tokens={tokens}
            strings={strings}
            store={store}
            activeAgentKeyChannel={activeAgentKeyChannel}
            activeWsKeyChannel={activeWsKeyChannel}
            menuCallbacks={menuCallbacks}
            registerRowMenu={registerRowMenu}
            onToggleExpand={handleToggleArchivedExpanded}
            onRefresh={handleRefreshArchived}
            onShowMore={handleShowMoreArchived}
            onOpenArchivedAgent={handleOpenArchivedAgent}
            onOpenArchivedWorkspace={handleOpenArchivedWorkspace}
            onOpenFallbackModal={handleOpenFallbackModal}
          />
        </ScrollView>

        <CindyWorkspaceActionsModal
          target={fallbackModal?.target ?? null}
          initialMode={fallbackModal?.mode ?? "menu"}
          initialArchiveWarnings={fallbackModal?.archiveWarnings}
          tokens={tokens}
          strings={strings}
          callbacks={menuCallbacks}
          onClose={() => setFallbackModal(null)}
        />
      </View>
    );
  };
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    minHeight: 0,
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingTop: 2,
    paddingBottom: 2,
  },
  topSpacer: {
    flex: 1,
  },
  searchWrap: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: 26,
    borderRadius: 9999,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 9,
  },
  searchInput: {
    flex: 1,
    fontSize: 12,
    paddingVertical: 0,
    minWidth: 0,
  },
  topIconBtn: {
    width: 24,
    height: 24,
    borderRadius: 9999,
    alignItems: "center",
    justifyContent: "center",
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 8,
    paddingBottom: 28,
    gap: 4,
  },
  section: {
    gap: 2,
    marginBottom: 4,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: "500",
    paddingHorizontal: 10,
    paddingTop: 6,
    paddingBottom: 3,
    letterSpacing: 0.1,
  },
  folderSection: {
    gap: 1,
    marginBottom: 4,
  },
  folderHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    paddingHorizontal: 2,
  },
  folderMainBtn: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 6,
    paddingVertical: 5,
    borderRadius: 8,
  },
  folderIconSlot: {
    width: 15,
    height: 15,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  folderTitle: {
    flex: 1,
    minWidth: 0,
    fontSize: 12,
    lineHeight: 16,
  },
  folderCount: {
    fontSize: 11,
    fontVariant: ["tabular-nums"],
  },
  folderPlusBtn: {
    width: 22,
    height: 22,
    borderRadius: 6,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  folderItems: {
    gap: 1.5,
  },
  rowOuter: {
    flexDirection: "row",
    alignItems: "center",
    paddingRight: 9,
    borderRadius: 10,
  },
  rowOuterCompact: {
    borderRadius: 8,
  },
  rowMain: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingLeft: 9,
    paddingVertical: 7,
    borderRadius: 10,
  },
  rowIndented: {
    paddingLeft: 14,
  },
  rowMainCompact: {
    paddingVertical: 5,
    borderRadius: 8,
  },
  rowMetaWrap: {
    alignItems: "flex-end",
    justifyContent: "center",
  },
  iconSlot: {
    width: 18,
    height: 18,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  nativeIconComposite: {
    width: 16,
    height: 16,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  nativeIconRemoteShift: {
    transform: [{ translateX: -1 }, { translateY: 1.5 }],
  },
  remoteSignalOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  rowTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 1.5,
  },
  rowTitle: {
    fontSize: 13,
    lineHeight: 17,
  },
  rowSub: {
    fontSize: 11,
    lineHeight: 14,
  },
  rowTrailing: {
    alignItems: "flex-end",
    justifyContent: "center",
    paddingLeft: 4,
    flexShrink: 0,
    minWidth: 12,
  },
  hoverActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
  },
  rowActionBtn: {
    width: 22,
    height: 22,
    borderRadius: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  rowTime: {
    fontSize: 11,
    fontVariant: ["tabular-nums"],
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 9999,
  },
  waitingBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 5.5,
    paddingVertical: 1.5,
    borderRadius: 9999,
    borderWidth: StyleSheet.hairlineWidth,
    maxWidth: 86,
  },
  waitingRing: {
    width: 6,
    height: 6,
    borderRadius: 9999,
    borderWidth: 1.5,
    flexShrink: 0,
  },
  waitingBadgeText: {
    fontSize: 10,
    lineHeight: 13,
    fontWeight: "500",
    fontVariant: ["tabular-nums"],
    flexShrink: 1,
  },
  emptyWrap: {
    paddingVertical: 28,
    paddingHorizontal: 14,
    alignItems: "center",
  },
  emptyText: {
    fontSize: 12,
  },
  archivedSection: {
    marginTop: 8,
    paddingTop: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 2,
  },
  archivedRowTitle: {
    fontSize: 12.5,
    fontWeight: "400",
  },
  archivedMetaText: {
    fontSize: 11.5,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  archivedErrorRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingRight: 8,
  },
  archivedMoreBtn: {
    alignSelf: "center",
    marginTop: 4,
    marginBottom: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 9999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  archivedMoreText: {
    fontSize: 11,
    fontWeight: "500",
  },
});
