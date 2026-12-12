import {
  useProjects,
  type PluginClientContext,
  type PluginScreenProps,
  type ProjectRef,
} from "@getpaseo/plugin/client";
import {
  Icon,
  Loading,
  Markdown,
  ProjectIcon,
  ScrollView,
  TextInput,
  useToast,
} from "@getpaseo/plugin/client/ui";
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Platform, Pressable, Text, View, type StyleProp, type TextInput as RNTextInput, type TextStyle } from "react-native";
import {
  ALL_LANES,
  TASKS_SETTINGS_ID,
  formatElapsedDuration,
  formatRelativeTime,
  formatTokensCompact,
  isAntigravityProvider,
  laneWidthPx,
  type AgentDetailOutput,
  type CardDensity,
  type DoneWindow,
  type LaneWidth,
  type SortBy,
  type TaskLane,
} from "../shared/contracts";
import type { BoardStrings } from "./i18n";
import {
  isQuickApprovablePermission,
  resolvePermissionChoices,
  type AgentPermissionRequest,
  type PermissionQuickChoice,
} from "./permission-actions";
import {
  useTasksBoardSnapshot,
  type BoardTaskItem,
  type LaneCounts,
  type TasksBoardFilters,
  type TasksBoardStore,
} from "./tasks-store";
import {
  closeBoardContextMenu,
  copyTextSafe,
  isBoardRootVisible,
  isWebDesktop,
  observeBoardVisibility,
  openBoardContextMenu,
  registerBoardKeyNav,
  startHorizontalResizeDrag,
  type ContextMenuItem,
} from "./web";

const LANE_PAGE_SIZE = 24;

// Shared lightweight timers for leaf <ElapsedBadge> components so 1s ticks never re-render the board.
// Completely stops intervals while the board screen is hidden-mounted, unmounted, or backgrounded.
const fastTickListeners = new Set<(now: number) => void>();
let fastTickTimer: ReturnType<typeof setInterval> | null = null;
const slowTickListeners = new Set<(now: number) => void>();
let slowTickTimer: ReturnType<typeof setInterval> | null = null;
let boardTickVisible = Platform.OS !== "web";
let mountedBoardCount = 0;

function stopFastTickTimer(): void {
  if (fastTickTimer) {
    clearInterval(fastTickTimer);
    fastTickTimer = null;
  }
}

function stopSlowTickTimer(): void {
  if (slowTickTimer) {
    clearInterval(slowTickTimer);
    slowTickTimer = null;
  }
}

function ensureFastTickTimer(): void {
  if (!boardTickVisible || fastTickListeners.size === 0 || fastTickTimer) return;
  fastTickTimer = setInterval(() => {
    if (!boardTickVisible) {
      stopFastTickTimer();
      return;
    }
    if (Platform.OS === "web" && !isBoardRootVisible()) {
      setBoardTickVisible(false);
      return;
    }
    const now = Date.now();
    for (const fn of fastTickListeners) fn(now);
  }, 1000);
}

function ensureSlowTickTimer(): void {
  if (!boardTickVisible || slowTickListeners.size === 0 || slowTickTimer) return;
  slowTickTimer = setInterval(() => {
    if (!boardTickVisible) {
      stopSlowTickTimer();
      return;
    }
    if (Platform.OS === "web" && !isBoardRootVisible()) {
      setBoardTickVisible(false);
      return;
    }
    const now = Date.now();
    for (const fn of slowTickListeners) fn(now);
  }, 30_000);
}

function setBoardTickVisible(visible: boolean): void {
  const effective = visible && (Platform.OS !== "web" || mountedBoardCount > 0);
  if (boardTickVisible === effective) {
    if (effective) {
      ensureFastTickTimer();
      ensureSlowTickTimer();
    }
    return;
  }
  boardTickVisible = effective;
  if (!effective) {
    stopFastTickTimer();
    stopSlowTickTimer();
    return;
  }
  const now = Date.now();
  for (const fn of fastTickListeners) fn(now);
  for (const fn of slowTickListeners) fn(now);
  ensureFastTickTimer();
  ensureSlowTickTimer();
}

export function disposeBoardTickTimers(): void {
  boardTickVisible = false;
  mountedBoardCount = 0;
  stopFastTickTimer();
  stopSlowTickTimer();
  fastTickListeners.clear();
  slowTickListeners.clear();
}

function subscribeFastTick(cb: (now: number) => void): () => void {
  fastTickListeners.add(cb);
  ensureFastTickTimer();
  return () => {
    fastTickListeners.delete(cb);
    if (fastTickListeners.size === 0) {
      stopFastTickTimer();
    }
  };
}

function subscribeSlowTick(cb: (now: number) => void): () => void {
  slowTickListeners.add(cb);
  ensureSlowTickTimer();
  return () => {
    slowTickListeners.delete(cb);
    if (slowTickListeners.size === 0) {
      stopSlowTickTimer();
    }
  };
}

const ElapsedBadge = memo(function ElapsedBadge({
  isRunning,
  startedAt,
  lastActivityAt,
  isZh,
  fallback,
  style,
}: {
  isRunning: boolean;
  startedAt: string | null;
  lastActivityAt: string;
  isZh: boolean;
  fallback?: string;
  style?: StyleProp<TextStyle>;
}) {
  const compute = useCallback(
    (now: number) =>
      isRunning
        ? formatElapsedDuration(startedAt, now)
        : formatRelativeTime(lastActivityAt, isZh, now) || (fallback ?? ""),
    [isRunning, startedAt, lastActivityAt, isZh, fallback],
  );
  const [text, setText] = useState(() => compute(Date.now()));

  useEffect(() => {
    const sync = (now: number) => {
      const next = compute(now);
      setText((prev) => (prev === next ? prev : next));
    };
    sync(Date.now());
    return isRunning ? subscribeFastTick(sync) : subscribeSlowTick(sync);
  }, [compute, isRunning]);

  return <Text style={style}>{text}</Text>;
});

function laneAccentColor(lane: TaskLane, colors: PluginScreenProps["theme"]["colors"]): string {
  switch (lane) {
    case "waiting":
      return colors.statusWarning;
    case "running":
      return colors.accent;
    case "review":
      return colors.statusSuccess;
    case "done":
      return colors.foregroundMuted;
    case "archived":
      return colors.foregroundMuted;
  }
}

interface BoardTypography {
  readonly xs: number;
  readonly meta: number;
  readonly sm: number;
  readonly cardTitle: number;
  readonly compactTitle: number;
  readonly laneHeader: number;
  readonly body: number;
  readonly detailsTitle: number;
  readonly overviewTitle: number;
  readonly statNum: number;
  readonly lineHeightCard: number;
  readonly lineHeightCompact: number;
  readonly lineHeightBody: number;
  readonly lineHeightDetailsTitle: number;
  readonly controlHeight: number;
  readonly scale: number;
}

function clampNum(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function roundHalf(value: number): number {
  return Math.round(value * 2) / 2;
}

function resolveBoardTypography(
  fontSize?: PluginScreenProps["theme"]["fontSize"],
): BoardTypography {
  const baseFs = clampNum(fontSize?.base ?? 14, 11, 20);
  const smFs = clampNum(fontSize?.sm ?? 12, 10, 17);
  const lgFs = clampNum(fontSize?.lg ?? 16, 13, 24);
  const scale = clampNum(baseFs / 14, 0.85, 1.35);

  const xs = roundHalf(clampNum(10.5 * scale, 9.5, 14));
  const meta = roundHalf(clampNum(smFs * 0.92, 9.5, 15));
  const sm = roundHalf(clampNum(smFs * 0.96, 10, 16));
  const cardTitle = roundHalf(clampNum(baseFs * 0.93, 11.5, 18));
  const compactTitle = roundHalf(clampNum(baseFs * 0.89, 11, 17));
  const laneHeader = roundHalf(clampNum(baseFs * 0.9, 11, 17));
  const body = roundHalf(clampNum(baseFs * 0.9, 11, 17.5));
  const detailsTitle = roundHalf(clampNum(lgFs * 0.94, 13, 21));
  const overviewTitle = roundHalf(clampNum(baseFs, 12, 19));
  const statNum = Math.round(clampNum(lgFs * 1.125, 15, 25));

  return {
    xs,
    meta,
    sm,
    cardTitle,
    compactTitle,
    laneHeader,
    body,
    detailsTitle,
    overviewTitle,
    statNum,
    lineHeightCard: Math.round(cardTitle * 1.38),
    lineHeightCompact: Math.round(compactTitle * 1.38),
    lineHeightBody: Math.round(body * 1.44),
    lineHeightDetailsTitle: Math.round(detailsTitle * 1.38),
    controlHeight: Math.round(clampNum(28 * scale, 26, 36)),
    scale,
  };
}

function isDarkSurface(color: string): boolean {
  const clean = color.trim();
  let r: number | null = null;
  let g: number | null = null;
  let b: number | null = null;
  if (clean.startsWith("#")) {
    const hex = clean.slice(1);
    if (hex.length === 3) {
      r = Number.parseInt(hex[0] + hex[0], 16);
      g = Number.parseInt(hex[1] + hex[1], 16);
      b = Number.parseInt(hex[2] + hex[2], 16);
    } else if (hex.length === 6 || hex.length === 8) {
      r = Number.parseInt(hex.slice(0, 2), 16);
      g = Number.parseInt(hex.slice(2, 4), 16);
      b = Number.parseInt(hex.slice(4, 6), 16);
    }
  } else {
    const match = clean.match(
      /^rgba?\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)/i,
    );
    if (match) {
      r = Number(match[1]);
      g = Number(match[2]);
      b = Number(match[3]);
    }
  }
  if (r === null || g === null || b === null || Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) {
    return false;
  }
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.45;
}

function getWaitingBgTint(isDark: boolean): { fg: string; bg: string; border: string } {
  if (isDark) {
    return {
      fg: "#A5B4FC",
      bg: "rgba(129, 140, 248, 0.16)",
      border: "rgba(129, 140, 248, 0.34)",
    };
  }
  return {
    fg: "#4F46E5",
    bg: "rgba(99, 102, 241, 0.11)",
    border: "rgba(99, 102, 241, 0.28)",
  };
}

function renderProjectIcon(
  projectRef: ProjectRef | null,
  displayName: string,
  size = 13,
): ReactNode {
  if (typeof ProjectIcon !== "function" || !projectRef) return null;
  return <ProjectIcon project={projectRef} size={size} displayName={displayName} />;
}

function PillToggle({
  label,
  active,
  onPress,
  colors,
  icon,
  leading,
  typo,
}: {
  label: string;
  active?: boolean;
  onPress: () => void;
  colors: PluginScreenProps["theme"]["colors"];
  icon?: string;
  leading?: ReactNode;
  typo?: BoardTypography;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 4.5,
        height: typo?.controlHeight ?? 28,
        paddingHorizontal: 9,
        borderRadius: 7,
        borderWidth: 1,
        borderColor: active ? colors.accent : colors.border,
        backgroundColor: active ? colors.surface2 : colors.surface1,
      }}
    >
      {leading ? (
        leading
      ) : icon ? (
        <Icon name={icon} size={12.5} color={active ? colors.accent : colors.foregroundMuted} />
      ) : null}
      <Text
        numberOfLines={1}
        style={{
          fontSize: typo?.sm ?? 12,
          fontWeight: active ? "600" : "500",
          color: active ? colors.foreground : colors.foregroundMuted,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function CycleButton<T extends string>({
  value,
  options,
  onChange,
  colors,
  prefixIcon,
  leading,
  typo,
}: {
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (next: T) => void;
  colors: PluginScreenProps["theme"]["colors"];
  prefixIcon?: string;
  leading?: ReactNode;
  typo?: BoardTypography;
}) {
  const idx = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );
  const current = options[idx] ?? options[0];
  const next = options[(idx + 1) % options.length] ?? options[0];
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => onChange(next.value)}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 4.5,
        height: typo?.controlHeight ?? 28,
        paddingHorizontal: 9,
        borderRadius: 7,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surface1,
      }}
    >
      {leading ? (
        leading
      ) : prefixIcon ? (
        <Icon name={prefixIcon} size={12.5} color={colors.foregroundMuted} />
      ) : null}
      <Text
        numberOfLines={1}
        style={{ fontSize: typo?.sm ?? 12, fontWeight: "500", color: colors.foreground }}
      >
        {current.label}
      </Text>
    </Pressable>
  );
}

function KeycapBadge({
  label,
  tone,
  emphasized,
  colors,
}: {
  label: string;
  tone: "primary" | "secondary" | "danger";
  emphasized?: boolean;
  colors: PluginScreenProps["theme"]["colors"];
}) {
  const borderColor =
    tone === "primary"
      ? colors.accentForeground
      : emphasized
        ? colors.accent
        : colors.border;
  const textColor =
    tone === "primary"
      ? colors.accentForeground
      : tone === "danger"
        ? colors.statusDanger
        : emphasized
          ? colors.accent
          : colors.foreground;
  const backgroundColor =
    tone === "primary" ? colors.accent : colors.surface0;

  return (
    <View
      style={{
        minWidth: 15,
        height: 15,
        paddingHorizontal: 3.5,
        borderRadius: 4,
        borderWidth: 1,
        borderColor,
        backgroundColor,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text
        style={{
          fontSize: 9.5,
          fontWeight: "700",
          lineHeight: 11,
          color: textColor,
          fontVariant: ["tabular-nums"],
        }}
      >
        {label}
      </Text>
    </View>
  );
}

interface TaskCardProps {
  task: BoardTaskItem;
  focused: boolean;
  selected: boolean;
  isQuickTarget: boolean;
  showKeycaps: boolean;
  busy: boolean;
  isZh: boolean;
  density: CardDensity;
  showProject: boolean;
  showModel: boolean;
  showBranch: boolean;
  showLabels: boolean;
  showContextUsage: boolean;
  strings: BoardStrings;
  colors: PluginScreenProps["theme"]["colors"];
  typo: BoardTypography;
  isDark: boolean;
  onSelect: (taskId: string) => void;
  onOpen: (task: BoardTaskItem) => void;
  onStop: (task: BoardTaskItem) => void;
  onMarkRead: (task: BoardTaskItem) => void;
  onMarkUnread: (task: BoardTaskItem) => void;
  onArchive: (task: BoardTaskItem) => void;
  onUnarchive: (task: BoardTaskItem) => void;
  onPermission: (
    task: BoardTaskItem,
    perm: AgentPermissionRequest,
    choice: PermissionQuickChoice,
  ) => void;
  onCopyText: (value: string, label: string) => void;
  onFilterProject: (projectId: string) => void;
}

const TaskCard = memo(function TaskCard({
  task,
  focused,
  selected,
  isQuickTarget,
  showKeycaps,
  busy,
  isZh,
  density,
  showProject,
  showModel,
  showBranch,
  showLabels,
  showContextUsage,
  strings,
  colors,
  typo,
  isDark,
  onSelect,
  onOpen,
  onStop,
  onMarkRead,
  onMarkUnread,
  onArchive,
  onUnarchive,
  onPermission,
  onCopyText,
  onFilterProject,
}: TaskCardProps) {
  const [hovered, setHovered] = useState(false);
  const [confirmStop, setConfirmStop] = useState(false);
  const lastTapRef = useRef(0);
  const confirmTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (confirmTimerRef.current) clearTimeout(confirmTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (task.lane !== "running") setConfirmStop(false);
  }, [task.lane]);

  const handleStopPress = () => {
    if (!confirmStop) {
      setConfirmStop(true);
      if (confirmTimerRef.current) clearTimeout(confirmTimerRef.current);
      confirmTimerRef.current = setTimeout(() => setConfirmStop(false), 3200);
      return;
    }
    setConfirmStop(false);
    onStop(task);
  };

  const handlePress = () => {
    const now = Date.now();
    if (now - lastTapRef.current < 320) {
      lastTapRef.current = 0;
      onOpen(task);
      return;
    }
    lastTapRef.current = now;
    onSelect(task.id);
  };

  const handleContextMenu = (ev: {
    preventDefault?: () => void;
    stopPropagation?: () => void;
    nativeEvent?: { pageX?: number; pageY?: number; clientX?: number; clientY?: number };
  }) => {
    if (!isWebDesktop()) return;
    ev.preventDefault?.();
    ev.stopPropagation?.();
    const x = ev.nativeEvent?.clientX ?? ev.nativeEvent?.pageX ?? 160;
    const y = ev.nativeEvent?.clientY ?? ev.nativeEvent?.pageY ?? 160;

    const items: ContextMenuItem[] = [
      { kind: "item", label: strings.actionOpen, onSelect: () => onOpen(task) },
      { kind: "separator" },
    ];
    if (task.lane === "running") {
      items.push({
        kind: "item",
        label: strings.actionStop,
        danger: true,
        onSelect: () => onStop(task),
      });
    }
    if (task.lane === "review") {
      items.push({ kind: "item", label: strings.actionMarkRead, onSelect: () => onMarkRead(task) });
    } else if (task.lane === "done") {
      items.push({
        kind: "item",
        label: strings.actionMarkUnread,
        onSelect: () => onMarkUnread(task),
      });
    }
    if (task.lane === "archived") {
      items.push({
        kind: "item",
        label: strings.actionUnarchive,
        onSelect: () => onUnarchive(task),
      });
    } else if (task.lane !== "running") {
      items.push({ kind: "item", label: strings.actionArchive, onSelect: () => onArchive(task) });
    }
    items.push(
      { kind: "separator" },
      {
        kind: "item",
        label: strings.actionCopyId,
        onSelect: () => onCopyText(task.id, task.id),
      },
      {
        kind: "item",
        label: strings.actionCopyPath,
        onSelect: () => onCopyText(task.cwd, task.folderName),
      },
    );
    if (task.projectId) {
      const pid = task.projectId;
      items.push({
        kind: "item",
        label: strings.actionFilterProject,
        onSelect: () => onFilterProject(pid),
      });
    }
    openBoardContextMenu(x, y, items);
  };

  const isWaitingBg =
    task.isWaitingBackground && task.status !== "running" && task.status !== "initializing";
  const isActivelyRunning = task.lane === "running" && !isWaitingBg;
  const waitTint = getWaitingBgTint(isDark);
  const dotColor = task.lastError
    ? colors.statusDanger
    : isWaitingBg
      ? waitTint.fg
      : laneAccentColor(task.lane, colors);

  const firstPerm = task.pendingPermissions[0] ?? null;
  const permChoices = firstPerm
    ? resolvePermissionChoices(firstPerm, {
        allowOnce: strings.actionAllowOnce,
        allowSession: strings.actionAllowSession,
        deny: strings.actionDeny,
      })
    : null;
  const allowSessionChoice = Boolean(
    permChoices?.session && !isAntigravityProvider(task.provider, task.providerLabel),
  );
  const showCardKeycaps =
    isQuickTarget && showKeycaps && !isAntigravityProvider(task.provider, task.providerLabel);
  const isCompact = density === "compact";
  const isFull = density === "full";

  const ctxColor =
    task.contextPercent !== null && task.contextPercent >= 90
      ? colors.statusDanger
      : task.contextPercent !== null && task.contextPercent >= 75
        ? colors.statusWarning
        : colors.foregroundMuted;

  const webCardProps =
    Platform.OS === "web"
      ? ({
          onContextMenu: handleContextMenu,
          onMouseEnter: () => setHovered(true),
          onMouseLeave: () => setHovered(false),
        } as Record<string, unknown>)
      : {};

  return (
    <Pressable
      {...webCardProps}
      onPress={handlePress}
      style={{
        position: "relative",
        borderRadius: 10,
        borderWidth: selected || focused ? 1.5 : 1,
        borderColor: selected
          ? colors.accent
          : focused
            ? colors.foregroundMuted
            : hovered
              ? colors.foregroundMuted
              : colors.border,
        backgroundColor: selected ? colors.surface2 : colors.surface1,
        paddingHorizontal: isCompact ? 10 : 12,
        paddingVertical: isCompact ? 8 : 10,
        gap: isCompact ? 5 : 7,
        opacity: busy ? 0.72 : 1,
      }}
    >
      {/* Top Row: Project › Workspace + Time / Hover Quick Actions */}
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 6,
          minHeight: 18,
        }}
      >
        <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 5, minWidth: 0 }}>
          <View
            style={{
              width: 7,
              height: 7,
              borderRadius: 999,
              backgroundColor: dotColor,
              flexShrink: 0,
            }}
          />
          {task.parentAgentId ? (
            <Text style={{ fontSize: typo.meta, fontWeight: "700", color: colors.accent }}>↳</Text>
          ) : null}
          {showProject ? (
            <>
              {renderProjectIcon(task.projectRef, task.projectName, 13)}
              <Text
                numberOfLines={1}
                style={{
                  flex: 1,
                  fontSize: typo.meta,
                  fontWeight: "500",
                  color: colors.foregroundMuted,
                }}
              >
                {task.projectName}
                {task.workspaceTitle && task.workspaceTitle !== task.projectName
                  ? ` › ${task.workspaceTitle}`
                  : ""}
              </Text>
            </>
          ) : (
            <Text
              numberOfLines={1}
              style={{ flex: 1, fontSize: typo.meta, color: colors.foregroundMuted }}
            >
              {task.providerLabel}
            </Text>
          )}
        </View>

        {hovered && !busy ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
            <Pressable
              accessibilityRole="button"
              onPress={(e) => {
                e.stopPropagation();
                onOpen(task);
              }}
              style={{
                paddingHorizontal: 6,
                paddingVertical: 2,
                borderRadius: 5,
                backgroundColor: colors.surface2,
                borderWidth: 1,
                borderColor: colors.border,
              }}
            >
              <Text style={{ fontSize: 10.5, fontWeight: "600", color: colors.foreground }}>
                {strings.actionOpen}
              </Text>
            </Pressable>
            {task.lane === "running" ? (
              <Pressable
                accessibilityRole="button"
                onPress={(e) => {
                  e.stopPropagation();
                  handleStopPress();
                }}
                style={{
                  paddingHorizontal: 6,
                  paddingVertical: 2,
                  borderRadius: 5,
                  backgroundColor: confirmStop ? colors.statusDanger : colors.surface2,
                  borderWidth: 1,
                  borderColor: confirmStop ? colors.statusDanger : colors.border,
                }}
              >
                <Text
                  style={{
                    fontSize: 10.5,
                    fontWeight: "600",
                    color: confirmStop ? colors.accentForeground : colors.statusDanger,
                  }}
                >
                  {confirmStop ? strings.actionConfirmStop : strings.actionStop}
                </Text>
              </Pressable>
            ) : null}
            {task.lane === "review" ? (
              <Pressable
                accessibilityRole="button"
                onPress={(e) => {
                  e.stopPropagation();
                  onMarkRead(task);
                }}
                style={{
                  paddingHorizontal: 6,
                  paddingVertical: 2,
                  borderRadius: 5,
                  backgroundColor: colors.surface2,
                  borderWidth: 1,
                  borderColor: colors.border,
                }}
              >
                <Text style={{ fontSize: 10.5, fontWeight: "500", color: colors.statusSuccess }}>
                  {strings.actionMarkRead}
                </Text>
              </Pressable>
            ) : null}
            {task.lane === "done" || task.lane === "review" ? (
              <Pressable
                accessibilityRole="button"
                onPress={(e) => {
                  e.stopPropagation();
                  onArchive(task);
                }}
                style={{
                  paddingHorizontal: 6,
                  paddingVertical: 2,
                  borderRadius: 5,
                  backgroundColor: colors.surface2,
                  borderWidth: 1,
                  borderColor: colors.border,
                }}
              >
                <Text style={{ fontSize: 10.5, fontWeight: "500", color: colors.foregroundMuted }}>
                  {strings.actionArchive}
                </Text>
              </Pressable>
            ) : null}
            {task.lane === "archived" ? (
              <Pressable
                accessibilityRole="button"
                onPress={(e) => {
                  e.stopPropagation();
                  onUnarchive(task);
                }}
                style={{
                  paddingHorizontal: 6,
                  paddingVertical: 2,
                  borderRadius: 5,
                  backgroundColor: colors.surface2,
                  borderWidth: 1,
                  borderColor: colors.border,
                }}
              >
                <Text style={{ fontSize: 10.5, fontWeight: "600", color: colors.accent }}>
                  {strings.actionUnarchive}
                </Text>
              </Pressable>
            ) : null}
          </View>
        ) : (
          <ElapsedBadge
            isRunning={isActivelyRunning}
            startedAt={task.activeTurnStartedAt}
            lastActivityAt={task.lastActivityAt}
            isZh={isZh}
            style={{
              fontSize: typo.meta,
              fontWeight: isActivelyRunning ? "600" : "400",
              color: isActivelyRunning ? colors.accent : colors.foregroundMuted,
              fontVariant: ["tabular-nums"],
            }}
          />
        )}
      </View>

      {/* Card Title */}
      <Text
        numberOfLines={isCompact ? 1 : 2}
        style={{
          fontSize: isCompact ? typo.compactTitle : typo.cardTitle,
          fontWeight: "600",
          lineHeight: isCompact ? typo.lineHeightCompact : typo.lineHeightCard,
          color: colors.foreground,
        }}
      >
        {task.title}
      </Text>

      {/* Compact Waiting-on-Background Calm Badge */}
      {isCompact && isWaitingBg ? (
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
              paddingHorizontal: 6,
              paddingVertical: 2,
              borderRadius: 5,
              backgroundColor: waitTint.bg,
              borderWidth: 1,
              borderColor: waitTint.border,
            }}
          >
            <Icon name="Clock" size={10} color={waitTint.fg} />
            <Text
              numberOfLines={1}
              style={{
                fontSize: typo.xs,
                fontWeight: "600",
                color: waitTint.fg,
                fontVariant: ["tabular-nums"],
              }}
            >
              {strings.badgeWaitingBg(task.waitingCount)}
            </Text>
          </View>
        </View>
      ) : null}

      {/* Waiting Permission Inline Bar */}
      {firstPerm ? (
        <View
          style={{
            borderRadius: 7,
            paddingHorizontal: 8,
            paddingVertical: 6,
            backgroundColor: colors.surface0,
            borderWidth: showCardKeycaps ? 1.5 : 1,
            borderColor: showCardKeycaps ? colors.accent : colors.statusWarning,
            gap: 6,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 6 }}>
            <Text
              numberOfLines={2}
              style={{ flex: 1, fontSize: typo.sm, fontWeight: "500", color: colors.foreground }}
            >
              {firstPerm.title || firstPerm.name}
              {firstPerm.description ? ` · ${firstPerm.description}` : ""}
            </Text>
            {showCardKeycaps && permChoices ? (
              <View
                style={{
                  paddingHorizontal: 4,
                  paddingVertical: 1,
                  borderRadius: 4,
                  backgroundColor: colors.surface2,
                  borderWidth: 1,
                  borderColor: colors.accent,
                }}
              >
                <Icon name="Keyboard" size={10} color={colors.accent} />
              </View>
            ) : null}
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 5 }}>
            {permChoices ? (
              <>
                <Pressable
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={(e) => {
                    e.stopPropagation();
                    onPermission(task, firstPerm, "once");
                  }}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 4,
                    paddingHorizontal: 7,
                    paddingVertical: 3,
                    borderRadius: 5,
                    backgroundColor: colors.accent,
                  }}
                >
                  {showCardKeycaps ? (
                    <KeycapBadge
                      label="1"
                      tone="primary"
                      emphasized={isQuickTarget}
                      colors={colors}
                    />
                  ) : null}
                  <Text
                    numberOfLines={1}
                    style={{ fontSize: 11, fontWeight: "600", color: colors.accentForeground }}
                  >
                    {permChoices.once.label}
                  </Text>
                </Pressable>
                {allowSessionChoice && permChoices.session ? (
                  <Pressable
                    accessibilityRole="button"
                    disabled={busy}
                    onPress={(e) => {
                      e.stopPropagation();
                      onPermission(task, firstPerm, "session");
                    }}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 4,
                      paddingHorizontal: 7,
                      paddingVertical: 3,
                      borderRadius: 5,
                      backgroundColor: colors.surface2,
                      borderWidth: 1,
                      borderColor: showCardKeycaps ? colors.accent : colors.border,
                    }}
                  >
                    {showCardKeycaps ? (
                      <KeycapBadge
                        label="2"
                        tone="secondary"
                        emphasized={isQuickTarget}
                        colors={colors}
                      />
                    ) : null}
                    <Text
                      numberOfLines={1}
                      style={{ fontSize: 11, fontWeight: "600", color: colors.foreground }}
                    >
                      {permChoices.session.label}
                    </Text>
                  </Pressable>
                ) : null}
                <Pressable
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={(e) => {
                    e.stopPropagation();
                    onPermission(task, firstPerm, "deny");
                  }}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 4,
                    paddingHorizontal: 7,
                    paddingVertical: 3,
                    borderRadius: 5,
                    backgroundColor: colors.surface2,
                    borderWidth: 1,
                    borderColor: colors.border,
                  }}
                >
                  {showCardKeycaps ? (
                    <KeycapBadge
                      label="3"
                      tone="danger"
                      emphasized={isQuickTarget}
                      colors={colors}
                    />
                  ) : null}
                  <Text
                    numberOfLines={1}
                    style={{ fontSize: 11, fontWeight: "500", color: colors.statusDanger }}
                  >
                    {permChoices.deny.label}
                  </Text>
                </Pressable>
              </>
            ) : (
              <Pressable
                accessibilityRole="button"
                onPress={(e) => {
                  e.stopPropagation();
                  onOpen(task);
                }}
                style={{
                  paddingHorizontal: 8,
                  paddingVertical: 3,
                  borderRadius: 5,
                  backgroundColor: colors.statusWarning,
                }}
              >
                <Text style={{ fontSize: 11, fontWeight: "600", color: colors.accentForeground }}>
                  {strings.actionAnswer}
                </Text>
              </Pressable>
            )}
          </View>
        </View>
      ) : null}

      {/* Error snippet */}
      {task.lastError && !isCompact ? (
        <Text
          numberOfLines={1}
          style={{
            fontSize: typo.meta,
            color: colors.statusDanger,
            backgroundColor: colors.surface0,
            paddingHorizontal: 6,
            paddingVertical: 3,
            borderRadius: 5,
          }}
        >
          {strings.badgeError}: {task.lastError}
        </Text>
      ) : null}

      {/* Metadata Pills Row (Standard / Full) */}
      {!isCompact ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 4 }}>
          {isWaitingBg ? (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 4,
                paddingHorizontal: 6,
                paddingVertical: 2,
                borderRadius: 5,
                backgroundColor: waitTint.bg,
                borderWidth: 1,
                borderColor: waitTint.border,
              }}
            >
              <Icon name="Clock" size={10} color={waitTint.fg} />
              <Text
                numberOfLines={1}
                style={{
                  fontSize: typo.xs,
                  fontWeight: "600",
                  color: waitTint.fg,
                  fontVariant: ["tabular-nums"],
                }}
              >
                {strings.badgeWaitingBg(task.waitingCount)}
              </Text>
            </View>
          ) : null}

          {showModel && (task.modelLabel || task.providerLabel) ? (
            <Pressable
              onPress={(e) => {
                e.stopPropagation();
                onCopyText(task.model ?? task.provider, task.modelLabel ?? task.providerLabel);
              }}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 3,
                paddingHorizontal: 6,
                paddingVertical: 2,
                borderRadius: 5,
                backgroundColor: colors.surface2,
              }}
            >
              <Text
                numberOfLines={1}
                style={{ fontSize: typo.xs, fontWeight: "500", color: colors.foreground }}
              >
                {task.modelLabel ?? task.providerLabel}
              </Text>
              {task.thinking ? (
                <Text style={{ fontSize: typo.xs, color: colors.foregroundMuted }}>
                  · {task.thinking}
                </Text>
              ) : null}
            </Pressable>
          ) : null}

          {showBranch && task.branch && (isFull || task.lane !== "done") ? (
            <Pressable
              onPress={(e) => {
                e.stopPropagation();
                onCopyText(task.branch!, task.branch!);
              }}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 3,
                paddingHorizontal: 6,
                paddingVertical: 2,
                borderRadius: 5,
                backgroundColor: colors.surface0,
                borderWidth: 1,
                borderColor: colors.border,
                maxWidth: 130,
              }}
            >
              <Icon name="GitBranch" size={10} color={colors.foregroundMuted} />
              <Text numberOfLines={1} style={{ fontSize: typo.xs, color: colors.foregroundMuted }}>
                {task.branch}
              </Text>
            </Pressable>
          ) : null}

          {isFull && showBranch ? (
            <Pressable
              onPress={(e) => {
                e.stopPropagation();
                onCopyText(task.cwd, task.folderName);
              }}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 3,
                paddingHorizontal: 6,
                paddingVertical: 2,
                borderRadius: 5,
                backgroundColor: colors.surface0,
                borderWidth: 1,
                borderColor: colors.border,
                maxWidth: 120,
              }}
            >
              <Icon name="Folder" size={10} color={colors.foregroundMuted} />
              <Text numberOfLines={1} style={{ fontSize: typo.xs, color: colors.foregroundMuted }}>
                {task.folderName}
              </Text>
            </Pressable>
          ) : null}

          {showContextUsage && task.contextPercent !== null ? (
            <View
              style={{
                paddingHorizontal: 5,
                paddingVertical: 2,
                borderRadius: 5,
                backgroundColor: colors.surface0,
                borderWidth: 1,
                borderColor: colors.border,
              }}
            >
              <Text
                style={{
                  fontSize: typo.xs,
                  fontWeight: "600",
                  color: ctxColor,
                  fontVariant: ["tabular-nums"],
                }}
              >
                {task.contextPercent}%
              </Text>
            </View>
          ) : null}

          {task.childIds.length > 0 ? (
            <View
              style={{
                paddingHorizontal: 5,
                paddingVertical: 2,
                borderRadius: 5,
                backgroundColor: colors.surface2,
              }}
            >
              <Text style={{ fontSize: typo.xs, fontWeight: "600", color: colors.accent }}>
                ↳ {task.childIds.length}
              </Text>
            </View>
          ) : null}

          {!isWaitingBg && task.backgroundWorkCount > 0 ? (
            <View
              style={{
                paddingHorizontal: 5,
                paddingVertical: 2,
                borderRadius: 5,
                backgroundColor: colors.surface2,
              }}
            >
              <Text style={{ fontSize: typo.xs, fontWeight: "500", color: colors.statusSuccess }}>
                {strings.badgeBgWork(task.backgroundWorkCount)}
              </Text>
            </View>
          ) : null}

          {showLabels &&
            task.labels.slice(0, isFull ? 4 : 2).map((lbl) => (
              <View
                key={lbl}
                style={{
                  paddingHorizontal: 6,
                  paddingVertical: 2,
                  borderRadius: 999,
                  backgroundColor: colors.surface2,
                }}
              >
                <Text numberOfLines={1} style={{ fontSize: typo.xs, color: colors.foregroundMuted }}>
                  {lbl}
                </Text>
              </View>
            ))}
        </View>
      ) : null}
    </Pressable>
  );
});

interface BoardLanesAreaProps {
  visibleLanes: readonly TaskLane[];
  tasksByLane: Record<TaskLane, BoardTaskItem[]>;
  collapsedLanes: readonly TaskLane[];
  laneLimits: Record<TaskLane, number>;
  colWidth: number;
  density: CardDensity;
  showProject: boolean;
  showModel: boolean;
  showBranch: boolean;
  showLabels: boolean;
  showContextUsage: boolean;
  focusedTaskId: string | null;
  selectedTaskId: string | null;
  quickApproveTargetId: string | null;
  showKeycaps: boolean;
  busyAgentIds: ReadonlySet<string>;
  isZh: boolean;
  strings: BoardStrings;
  colors: PluginScreenProps["theme"]["colors"];
  typo: BoardTypography;
  isDark: boolean;
  onToggleLaneCollapsed: (lane: TaskLane) => void;
  onLoadMoreLane: (lane: TaskLane) => void;
  onSelect: (taskId: string) => void;
  onOpen: (task: BoardTaskItem) => void;
  onStop: (task: BoardTaskItem) => void;
  onMarkRead: (task: BoardTaskItem) => void;
  onMarkUnread: (task: BoardTaskItem) => void;
  onArchive: (task: BoardTaskItem) => void;
  onUnarchive: (task: BoardTaskItem) => void;
  onPermission: (
    task: BoardTaskItem,
    perm: AgentPermissionRequest,
    choice: PermissionQuickChoice,
  ) => void;
  onCopyText: (value: string, label: string) => void;
  onFilterProject: (projectId: string) => void;
}

const BoardLanesArea = memo(function BoardLanesArea({
  visibleLanes,
  tasksByLane,
  collapsedLanes,
  laneLimits,
  colWidth,
  density,
  showProject,
  showModel,
  showBranch,
  showLabels,
  showContextUsage,
  focusedTaskId,
  selectedTaskId,
  quickApproveTargetId,
  showKeycaps,
  busyAgentIds,
  isZh,
  strings,
  colors: c,
  typo,
  isDark,
  onToggleLaneCollapsed,
  onLoadMoreLane,
  onSelect,
  onOpen,
  onStop,
  onMarkRead,
  onMarkUnread,
  onArchive,
  onUnarchive,
  onPermission,
  onCopyText,
  onFilterProject,
}: BoardLanesAreaProps) {
  return (
    <ScrollView
      horizontal
      {...(Platform.OS === "web"
        ? ({ dataSet: { ptbBoardScroll: "1" } } as Record<string, unknown>)
        : {})}
      style={{ flex: 1 }}
      contentContainerStyle={{
        padding: 12,
        gap: 10,
        alignItems: "stretch",
        minHeight: "100%",
      }}
    >
      {visibleLanes.map((lane) => {
        const list = tasksByLane[lane];
        const collapsed = collapsedLanes.includes(lane);
        const dotColor = laneAccentColor(lane, c);
        const limit = laneLimits[lane] ?? LANE_PAGE_SIZE;
        const shown = list.slice(0, limit);
        const remaining = Math.max(0, list.length - shown.length);

        if (collapsed) {
          return (
            <Pressable
              key={lane}
              accessibilityRole="button"
              onPress={() => onToggleLaneCollapsed(lane)}
              style={{
                width: 40,
                borderRadius: 11,
                borderWidth: 1,
                borderColor: c.border,
                backgroundColor: c.surface1,
                alignItems: "center",
                paddingVertical: 12,
                gap: 10,
              }}
            >
              <View
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: 999,
                  backgroundColor: dotColor,
                }}
              />
              <Text
                style={{
                  fontSize: typo.meta,
                  fontWeight: "700",
                  color: c.foreground,
                  fontVariant: ["tabular-nums"],
                }}
              >
                {list.length}
              </Text>
              <Icon name="ChevronRight" size={13} color={c.foregroundMuted} />
              <Text
                style={{
                  fontSize: typo.sm,
                  fontWeight: "600",
                  color: c.foregroundMuted,
                  textAlign: "center",
                  paddingHorizontal: 3,
                }}
              >
                {strings.lanes[lane]}
              </Text>
            </Pressable>
          );
        }

        return (
          <View
            key={lane}
            style={{
              width: colWidth,
              borderRadius: 11,
              borderWidth: 1,
              borderColor: c.border,
              backgroundColor: c.surface0,
              overflow: "hidden",
              flexDirection: "column",
            }}
          >
            {/* Lane Header */}
            <Pressable
              accessibilityRole="button"
              onPress={() => onToggleLaneCollapsed(lane)}
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                paddingHorizontal: 11,
                paddingVertical: 9,
                borderBottomWidth: 1,
                borderBottomColor: c.border,
                backgroundColor: c.surface1,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
                <View
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: 999,
                    backgroundColor: dotColor,
                  }}
                />
                <Text style={{ fontSize: typo.laneHeader, fontWeight: "700", color: c.foreground }}>
                  {strings.lanes[lane]}
                </Text>
                <View
                  style={{
                    paddingHorizontal: 6,
                    paddingVertical: 1,
                    borderRadius: 999,
                    backgroundColor: c.surface2,
                  }}
                >
                  <Text
                    style={{
                      fontSize: typo.meta,
                      fontWeight: "600",
                      color: c.foregroundMuted,
                      fontVariant: ["tabular-nums"],
                    }}
                  >
                    {list.length}
                  </Text>
                </View>
              </View>
              <Icon name="ChevronDown" size={13} color={c.foregroundMuted} />
            </Pressable>

            {/* Lane Body */}
            <ScrollView
              {...(Platform.OS === "web"
                ? ({ dataSet: { ptbLaneScroll: "1" } } as Record<string, unknown>)
                : {})}
              style={{ flex: 1 }}
              contentContainerStyle={{
                padding: 8,
                gap: density === "compact" ? 6 : 8,
              }}
            >
              {shown.length === 0 ? (
                <View style={{ paddingVertical: 28, alignItems: "center" }}>
                  <Text style={{ fontSize: typo.sm, color: c.foregroundMuted }}>
                    {strings.laneEmpty}
                  </Text>
                </View>
              ) : (
                shown.map((task) => (
                  <TaskCard
                    key={task.id}
                    task={task}
                    focused={focusedTaskId === task.id}
                    selected={selectedTaskId === task.id}
                    isQuickTarget={quickApproveTargetId === task.id}
                    showKeycaps={showKeycaps}
                    busy={busyAgentIds.has(task.id)}
                    isZh={isZh}
                    density={density}
                    showProject={showProject}
                    showModel={showModel}
                    showBranch={showBranch}
                    showLabels={showLabels}
                    showContextUsage={showContextUsage}
                    strings={strings}
                    colors={c}
                    typo={typo}
                    isDark={isDark}
                    onSelect={onSelect}
                    onOpen={onOpen}
                    onStop={onStop}
                    onMarkRead={onMarkRead}
                    onMarkUnread={onMarkUnread}
                    onArchive={onArchive}
                    onUnarchive={onUnarchive}
                    onPermission={onPermission}
                    onCopyText={onCopyText}
                    onFilterProject={onFilterProject}
                  />
                ))
              )}

              {remaining > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => onLoadMoreLane(lane)}
                  style={{
                    paddingVertical: 7,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor: c.border,
                    backgroundColor: c.surface1,
                    alignItems: "center",
                  }}
                >
                  <Text style={{ fontSize: typo.sm, fontWeight: "500", color: c.foregroundMuted }}>
                    {strings.loadMore(remaining)}
                  </Text>
                </Pressable>
              ) : null}
            </ScrollView>
          </View>
        );
      })}
    </ScrollView>
  );
});

const ConversationExcerpts = memo(function ConversationExcerpts({
  loading,
  data,
  strings,
  colors: c,
  typo,
}: {
  loading: boolean;
  data: AgentDetailOutput | null;
  strings: BoardStrings;
  colors: PluginScreenProps["theme"]["colors"];
  typo: BoardTypography;
}) {
  return (
    <View
      style={{
        borderRadius: 9,
        padding: 10,
        backgroundColor: c.surface0,
        borderWidth: 1,
        borderColor: c.border,
        gap: 10,
      }}
    >
      {loading ? (
        <Text style={{ fontSize: typo.sm, color: c.foregroundMuted }}>{strings.detailsLoading}</Text>
      ) : data ? (
        <>
          {data.firstPrompt ? (
            <View style={{ gap: 4 }}>
              <Text style={{ fontSize: typo.meta, fontWeight: "700", color: c.foregroundMuted }}>
                {strings.detailsFirstPrompt}
              </Text>
              <Text style={{ fontSize: typo.body, lineHeight: typo.lineHeightBody, color: c.foreground }}>
                {data.firstPrompt}
              </Text>
            </View>
          ) : null}

          {data.lastPrompt ? (
            <View
              style={{
                gap: 4,
                paddingTop: 8,
                borderTopWidth: 1,
                borderTopColor: c.border,
              }}
            >
              <Text style={{ fontSize: typo.meta, fontWeight: "700", color: c.foregroundMuted }}>
                {strings.detailsLastPrompt}
              </Text>
              <Text style={{ fontSize: typo.body, lineHeight: typo.lineHeightBody, color: c.foreground }}>
                {data.lastPrompt}
              </Text>
            </View>
          ) : null}

          {data.lastReply ? (
            <View
              style={{
                gap: 4,
                paddingTop: 8,
                borderTopWidth: 1,
                borderTopColor: c.border,
              }}
            >
              <Text style={{ fontSize: typo.meta, fontWeight: "700", color: c.foregroundMuted }}>
                {strings.detailsLastReply}
              </Text>
              <Markdown>{data.lastReply}</Markdown>
            </View>
          ) : null}

          {data.recentTools.length > 0 ? (
            <View
              style={{
                gap: 5,
                paddingTop: 8,
                borderTopWidth: 1,
                borderTopColor: c.border,
              }}
            >
              <Text style={{ fontSize: typo.meta, fontWeight: "700", color: c.foregroundMuted }}>
                {strings.detailsRecentTools}
              </Text>
              {data.recentTools.map((tool, i) => (
                <View
                  key={`${tool.name}-${i}`}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 6,
                    paddingHorizontal: 7,
                    paddingVertical: 4,
                    borderRadius: 6,
                    backgroundColor: c.surface1,
                  }}
                >
                  <Text style={{ fontSize: typo.meta, fontWeight: "600", color: c.foreground }}>
                    {tool.name}
                  </Text>
                  {tool.summary ? (
                    <Text
                      numberOfLines={1}
                      style={{ flex: 1, fontSize: typo.meta, color: c.foregroundMuted }}
                    >
                      {tool.summary}
                    </Text>
                  ) : null}
                </View>
              ))}
            </View>
          ) : null}

          {!data.firstPrompt && !data.lastReply ? (
            <Text style={{ fontSize: typo.sm, color: c.foregroundMuted }}>
              {strings.detailsNoMessages}
            </Text>
          ) : null}
        </>
      ) : (
        <Text style={{ fontSize: typo.sm, color: c.foregroundMuted }}>{strings.detailsNoMessages}</Text>
      )}
    </View>
  );
});

interface DetailsPanelBodyProps {
  selectedTask: BoardTaskItem | null;
  detailLoading: boolean;
  detailData: AgentDetailOutput | null;
  selectedBusy: boolean;
  showKeycaps: boolean;
  quickApproveTargetTaskId: string | null;
  quickApproveTargetPermId: string | null;
  taskById: ReadonlyMap<string, BoardTaskItem>;
  visibleLanes: readonly TaskLane[];
  counts: LaneCounts;
  projects: readonly { id: string; name: string; ref: ProjectRef | null }[];
  providers: readonly { id: string; label: string }[];
  filters: TasksBoardFilters;
  isZh: boolean;
  strings: BoardStrings;
  colors: PluginScreenProps["theme"]["colors"];
  typo: BoardTypography;
  isDark: boolean;
  onCloseDetails: () => void;
  onOpen: (task: BoardTaskItem) => void;
  onStop: (task: BoardTaskItem) => void;
  onMarkRead: (task: BoardTaskItem) => void;
  onMarkUnread: (task: BoardTaskItem) => void;
  onArchive: (task: BoardTaskItem) => void;
  onUnarchive: (task: BoardTaskItem) => void;
  onPermission: (
    task: BoardTaskItem,
    perm: AgentPermissionRequest,
    choice: PermissionQuickChoice,
  ) => void;
  onCopyText: (value: string, label: string) => void;
  onSelectOrOpenAgent: (agentId: string) => void;
  onToggleProjectFilter: (projectId: string, currentlyActive: boolean) => void;
  onToggleProviderFilter: (providerId: string, currentlyActive: boolean) => void;
}

const DetailsPanelBody = memo(function DetailsPanelBody({
  selectedTask,
  detailLoading,
  detailData,
  selectedBusy,
  showKeycaps,
  quickApproveTargetTaskId,
  quickApproveTargetPermId,
  taskById,
  visibleLanes,
  counts,
  projects,
  providers,
  filters,
  isZh,
  strings,
  colors: c,
  typo,
  isDark,
  onCloseDetails,
  onOpen,
  onStop,
  onMarkRead,
  onMarkUnread,
  onArchive,
  onUnarchive,
  onPermission,
  onCopyText,
  onSelectOrOpenAgent,
  onToggleProjectFilter,
  onToggleProviderFilter,
}: DetailsPanelBodyProps) {
  if (!selectedTask) {
    return (
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 14, gap: 14 }}>
        <View style={{ gap: 3 }}>
          <Text style={{ fontSize: typo.overviewTitle, fontWeight: "700", color: c.foreground }}>
            {strings.detailsOverviewTitle}
          </Text>
          <Text style={{ fontSize: typo.sm, color: c.foregroundMuted, lineHeight: Math.round(typo.sm * 1.45) }}>
            {strings.detailsOverviewHint}
          </Text>
        </View>

        {/* Status Summary Grid */}
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {visibleLanes.map((lane) => (
            <View
              key={lane}
              style={{
                minWidth: 96,
                flex: 1,
                padding: 9,
                borderRadius: 9,
                backgroundColor: c.surface0,
                borderWidth: 1,
                borderColor: c.border,
                gap: 4,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                <View
                  style={{
                    width: 7,
                    height: 7,
                    borderRadius: 999,
                    backgroundColor: laneAccentColor(lane, c),
                  }}
                />
                <Text style={{ fontSize: typo.meta, color: c.foregroundMuted }}>
                  {strings.lanes[lane]}
                </Text>
              </View>
              <Text
                style={{
                  fontSize: typo.statNum,
                  fontWeight: "700",
                  color: c.foreground,
                  fontVariant: ["tabular-nums"],
                }}
              >
                {counts[lane]}
              </Text>
            </View>
          ))}
        </View>

        {/* Quick Filter by Project */}
        {projects.length > 0 ? (
          <View style={{ gap: 7 }}>
            <Text style={{ fontSize: typo.sm, fontWeight: "700", color: c.foregroundMuted }}>
              {strings.detailsByProject}
            </Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {projects.map((p) => {
                const active = filters.projectId === p.id;
                return (
                  <PillToggle
                    key={p.id}
                    label={p.name}
                    active={active}
                    onPress={() => onToggleProjectFilter(p.id, active)}
                    colors={c}
                    leading={renderProjectIcon(p.ref, p.name, 13)}
                    typo={typo}
                  />
                );
              })}
            </View>
          </View>
        ) : null}

        {/* Quick Filter by Provider */}
        {providers.length > 0 ? (
          <View style={{ gap: 7 }}>
            <Text style={{ fontSize: typo.sm, fontWeight: "700", color: c.foregroundMuted }}>
              {strings.detailsByProvider}
            </Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {providers.map((p) => {
                const active = filters.provider === p.id;
                return (
                  <PillToggle
                    key={p.id}
                    label={p.label}
                    active={active}
                    onPress={() => onToggleProviderFilter(p.id, active)}
                    colors={c}
                    typo={typo}
                  />
                );
              })}
            </View>
          </View>
        ) : null}

        {/* Shortcuts Card */}
        <View
          style={{
            borderRadius: 9,
            padding: 10,
            backgroundColor: c.surface0,
            borderWidth: 1,
            borderColor: c.border,
            gap: 6,
          }}
        >
          <Text style={{ fontSize: typo.sm, fontWeight: "700", color: c.foregroundMuted }}>
            {strings.detailsShortcutsTitle}
          </Text>
          {strings.detailsShortcutList.map(([kbd, desc]) => (
            <View
              key={kbd}
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
              }}
            >
              <Text style={{ fontSize: typo.sm, color: c.foregroundMuted }}>{desc}</Text>
              <View
                style={{
                  paddingHorizontal: 6,
                  paddingVertical: 2,
                  borderRadius: 5,
                  backgroundColor: c.surface2,
                  borderWidth: 1,
                  borderColor: c.border,
                }}
              >
                <Text style={{ fontSize: typo.xs, fontWeight: "600", color: c.foreground }}>
                  {kbd}
                </Text>
              </View>
            </View>
          ))}
        </View>
      </ScrollView>
    );
  }

  const selectedIsWaitingBg =
    selectedTask.isWaitingBackground &&
    selectedTask.status !== "running" &&
    selectedTask.status !== "initializing";
  const selectedWaitTint = getWaitingBgTint(isDark);

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 14, gap: 14 }}>
      {/* Selected Header */}
      <View style={{ gap: 8 }}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
          }}
        >
          {selectedIsWaitingBg ? (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 5,
                paddingHorizontal: 8,
                paddingVertical: 3,
                borderRadius: 999,
                backgroundColor: selectedWaitTint.bg,
                borderWidth: 1,
                borderColor: selectedWaitTint.border,
              }}
            >
              <Icon name="Clock" size={11.5} color={selectedWaitTint.fg} />
              <Text
                style={{
                  fontSize: typo.sm,
                  fontWeight: "600",
                  color: selectedWaitTint.fg,
                  fontVariant: ["tabular-nums"],
                }}
              >
                {strings.badgeWaitingBg(selectedTask.waitingCount)}
              </Text>
            </View>
          ) : (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                paddingHorizontal: 8,
                paddingVertical: 3,
                borderRadius: 999,
                backgroundColor: c.surface2,
              }}
            >
              <View
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: 999,
                  backgroundColor: laneAccentColor(selectedTask.lane, c),
                }}
              />
              <Text style={{ fontSize: typo.sm, fontWeight: "600", color: c.foreground }}>
                {strings.lanes[selectedTask.lane]}
              </Text>
              {selectedTask.lane === "running" ? (
                <ElapsedBadge
                  isRunning
                  startedAt={selectedTask.activeTurnStartedAt}
                  lastActivityAt={selectedTask.lastActivityAt}
                  isZh={isZh}
                  style={{
                    fontSize: typo.meta,
                    color: c.accent,
                    fontVariant: ["tabular-nums"],
                  }}
                />
              ) : null}
            </View>
          )}

          <Pressable accessibilityRole="button" onPress={onCloseDetails} style={{ padding: 4 }}>
            <Icon name="X" size={14} color={c.foregroundMuted} />
          </Pressable>
        </View>

        <Text
          style={{
            fontSize: typo.detailsTitle,
            fontWeight: "700",
            lineHeight: typo.lineHeightDetailsTitle,
            color: c.foreground,
          }}
        >
          {selectedTask.title}
        </Text>

        {/* Action Buttons */}
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          <Pressable
            accessibilityRole="button"
            onPress={() => onOpen(selectedTask)}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 5,
              paddingHorizontal: 11,
              paddingVertical: 6,
              borderRadius: 7,
              backgroundColor: c.accent,
            }}
          >
            <Icon name="ExternalLink" size={12.5} color={c.accentForeground} />
            <Text style={{ fontSize: typo.sm, fontWeight: "600", color: c.accentForeground }}>
              {strings.actionOpen}
            </Text>
          </Pressable>

          {selectedTask.lane === "running" ? (
            <PillToggle
              label={strings.actionStop}
              onPress={() => onStop(selectedTask)}
              colors={c}
              icon="Square"
              typo={typo}
            />
          ) : null}
          {selectedTask.lane === "review" ? (
            <PillToggle
              label={strings.actionMarkRead}
              onPress={() => onMarkRead(selectedTask)}
              colors={c}
              icon="Check"
              typo={typo}
            />
          ) : null}
          {selectedTask.lane === "done" ? (
            <PillToggle
              label={strings.actionMarkUnread}
              onPress={() => onMarkUnread(selectedTask)}
              colors={c}
              icon="Eye"
              typo={typo}
            />
          ) : null}
          {selectedTask.lane === "archived" ? (
            <PillToggle
              label={strings.actionUnarchive}
              onPress={() => onUnarchive(selectedTask)}
              colors={c}
              icon="ArchiveRestore"
              typo={typo}
            />
          ) : selectedTask.lane !== "running" ? (
            <PillToggle
              label={strings.actionArchive}
              onPress={() => onArchive(selectedTask)}
              colors={c}
              icon="Archive"
              typo={typo}
            />
          ) : null}
        </View>
      </View>

      {/* Pending Permissions */}
      {selectedTask.pendingPermissions.length > 0 ? (
        <View
          style={{
            borderRadius: 9,
            padding: 10,
            borderWidth: 1,
            borderColor: c.statusWarning,
            backgroundColor: c.surface0,
            gap: 8,
          }}
        >
          <Text style={{ fontSize: 11.5, fontWeight: "700", color: c.statusWarning }}>
            {strings.detailsPendingPermissions} ({selectedTask.pendingPermissions.length})
          </Text>
          {selectedTask.pendingPermissions.map((perm, idx) => {
            const choices = resolvePermissionChoices(perm, {
              allowOnce: strings.actionAllowOnce,
              allowSession: strings.actionAllowSession,
              deny: strings.actionDeny,
            });
            const showInspectorKeycaps =
              showKeycaps &&
              idx === 0 &&
              !isAntigravityProvider(selectedTask.provider, selectedTask.providerLabel) &&
              quickApproveTargetTaskId === selectedTask.id &&
              quickApproveTargetPermId === perm.id;
            const allowInspectorSession = Boolean(
              choices?.session &&
                !isAntigravityProvider(selectedTask.provider, selectedTask.providerLabel),
            );
            return (
              <View key={perm.id} style={{ gap: 6 }}>
                <Text style={{ fontSize: 12.5, fontWeight: "600", color: c.foreground }}>
                  {perm.title || perm.name}
                </Text>
                {perm.description ? (
                  <Text style={{ fontSize: 12, color: c.foregroundMuted }}>{perm.description}</Text>
                ) : null}
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                  {choices ? (
                    <>
                      <Pressable
                        accessibilityRole="button"
                        disabled={selectedBusy}
                        onPress={() => onPermission(selectedTask, perm, "once")}
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 5,
                          paddingHorizontal: 9,
                          paddingVertical: 5,
                          borderRadius: 6,
                          backgroundColor: c.accent,
                        }}
                      >
                        {showInspectorKeycaps ? (
                          <KeycapBadge label="1" tone="primary" emphasized colors={c} />
                        ) : null}
                        <Text
                          style={{ fontSize: 11.5, fontWeight: "600", color: c.accentForeground }}
                        >
                          {choices.once.label}
                        </Text>
                      </Pressable>
                      {allowInspectorSession && choices.session ? (
                        <Pressable
                          accessibilityRole="button"
                          disabled={selectedBusy}
                          onPress={() => onPermission(selectedTask, perm, "session")}
                          style={{
                            flexDirection: "row",
                            alignItems: "center",
                            gap: 5,
                            paddingHorizontal: 9,
                            paddingVertical: 5,
                            borderRadius: 6,
                            backgroundColor: c.surface2,
                            borderWidth: 1,
                            borderColor: showInspectorKeycaps ? c.accent : c.border,
                          }}
                        >
                          {showInspectorKeycaps ? (
                            <KeycapBadge label="2" tone="secondary" emphasized colors={c} />
                          ) : null}
                          <Text style={{ fontSize: 11.5, fontWeight: "600", color: c.foreground }}>
                            {choices.session.label}
                          </Text>
                        </Pressable>
                      ) : null}
                      <Pressable
                        accessibilityRole="button"
                        disabled={selectedBusy}
                        onPress={() => onPermission(selectedTask, perm, "deny")}
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 5,
                          paddingHorizontal: 9,
                          paddingVertical: 5,
                          borderRadius: 6,
                          backgroundColor: c.surface2,
                          borderWidth: 1,
                          borderColor: c.border,
                        }}
                      >
                        {showInspectorKeycaps ? (
                          <KeycapBadge label="3" tone="danger" emphasized colors={c} />
                        ) : null}
                        <Text style={{ fontSize: 11.5, fontWeight: "500", color: c.statusDanger }}>
                          {choices.deny.label}
                        </Text>
                      </Pressable>
                    </>
                  ) : (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => onOpen(selectedTask)}
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 4,
                        borderRadius: 6,
                        backgroundColor: c.statusWarning,
                      }}
                    >
                      <Text
                        style={{ fontSize: 11.5, fontWeight: "600", color: c.accentForeground }}
                      >
                        {strings.actionAnswer}
                      </Text>
                    </Pressable>
                  )}
                </View>
              </View>
            );
          })}
        </View>
      ) : null}

      {/* Last Error */}
      {selectedTask.lastError ? (
        <View
          style={{
            borderRadius: 9,
            padding: 10,
            borderWidth: 1,
            borderColor: c.statusDanger,
            backgroundColor: c.surface0,
            gap: 4,
          }}
        >
          <Text style={{ fontSize: 11.5, fontWeight: "700", color: c.statusDanger }}>
            {strings.detailsLastError}
          </Text>
          <Text style={{ fontSize: 12, color: c.foreground }}>{selectedTask.lastError}</Text>
        </View>
      ) : null}

      {/* Properties Grid */}
      <View
        style={{
          borderRadius: 9,
          padding: 10,
          backgroundColor: c.surface0,
          borderWidth: 1,
          borderColor: c.border,
          gap: 7,
        }}
      >
        <Text
          style={{
            fontSize: typo.meta,
            fontWeight: "700",
            color: c.foregroundMuted,
            textTransform: "uppercase",
          }}
        >
          {strings.detailsProperties}
        </Text>
        {/* Project Row with official ProjectIcon */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
          }}
        >
          <Text style={{ fontSize: typo.sm, color: c.foregroundMuted, width: 70 }}>
            {strings.detailsProject}
          </Text>
          <View
            style={{
              flex: 1,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "flex-end",
              gap: 5,
              minWidth: 0,
            }}
          >
            {renderProjectIcon(selectedTask.projectRef, selectedTask.projectName, 13)}
            <Text
              numberOfLines={2}
              style={{
                flexShrink: 1,
                fontSize: typo.sm,
                fontWeight: "500",
                color: c.foreground,
                textAlign: "right",
              }}
            >
              {selectedTask.projectName}
            </Text>
          </View>
        </View>
        {(
          [
            [strings.detailsWorkspace, selectedTask.workspaceTitle, null],
            [strings.detailsProvider, selectedTask.providerLabel, null],
            [strings.detailsModel, selectedTask.modelLabel ?? "—", selectedTask.model],
            [strings.detailsThinking, selectedTask.thinking ?? "—", null],
            [strings.detailsMode, selectedTask.mode ?? "—", null],
            [strings.detailsBranch, selectedTask.branch ?? "—", selectedTask.branch],
            [strings.detailsFolder, selectedTask.cwd, selectedTask.cwd],
          ] as ReadonlyArray<readonly [string, string, string | null]>
        ).map(([k, v, copyVal]) => (
          <View
            key={k}
            style={{
              flexDirection: "row",
              alignItems: "flex-start",
              justifyContent: "space-between",
              gap: 10,
            }}
          >
            <Text style={{ fontSize: typo.sm, color: c.foregroundMuted, width: 70 }}>{k}</Text>
            <Pressable
              disabled={!copyVal}
              onPress={() => copyVal && onCopyText(copyVal, v)}
              style={{ flex: 1 }}
            >
              <Text
                numberOfLines={2}
                style={{
                  fontSize: typo.sm,
                  fontWeight: "500",
                  color: c.foreground,
                  textAlign: "right",
                }}
              >
                {v}
              </Text>
            </Pressable>
          </View>
        ))}

        {/* Updated timestamp kept live via leaf <ElapsedBadge> instead of inline Date.now() */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "flex-start",
            justifyContent: "space-between",
            gap: 10,
          }}
        >
          <Text style={{ fontSize: typo.sm, color: c.foregroundMuted, width: 70 }}>
            {strings.detailsUpdated}
          </Text>
          <View style={{ flex: 1 }}>
            <ElapsedBadge
              isRunning={false}
              startedAt={null}
              lastActivityAt={selectedTask.lastActivityAt}
              isZh={isZh}
              fallback="—"
              style={{
                fontSize: typo.sm,
                fontWeight: "500",
                color: c.foreground,
                textAlign: "right",
              }}
            />
          </View>
        </View>

        {selectedTask.contextPercent !== null &&
        selectedTask.contextUsedTokens !== null &&
        selectedTask.contextMaxTokens !== null ? (
          <View style={{ gap: 4, paddingTop: 4 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
              <Text style={{ fontSize: 11.5, color: c.foregroundMuted }}>
                {strings.detailsContext}
              </Text>
              <Text
                style={{
                  fontSize: 11.5,
                  fontWeight: "600",
                  color: c.foreground,
                  fontVariant: ["tabular-nums"],
                }}
              >
                {formatTokensCompact(selectedTask.contextUsedTokens)} /{" "}
                {formatTokensCompact(selectedTask.contextMaxTokens)} ({selectedTask.contextPercent}
                %)
              </Text>
            </View>
            <View
              style={{
                height: 5,
                borderRadius: 999,
                backgroundColor: c.surface2,
                overflow: "hidden",
              }}
            >
              <View
                style={{
                  width: `${selectedTask.contextPercent}%`,
                  height: "100%",
                  backgroundColor:
                    selectedTask.contextPercent >= 90
                      ? c.statusDanger
                      : selectedTask.contextPercent >= 75
                        ? c.statusWarning
                        : c.accent,
                }}
              />
            </View>
          </View>
        ) : null}
      </View>

      {/* Parent / Child Links */}
      {selectedTask.parentAgentId || selectedTask.childIds.length > 0 ? (
        <View
          style={{
            borderRadius: 9,
            padding: 10,
            backgroundColor: c.surface0,
            borderWidth: 1,
            borderColor: c.border,
            gap: 6,
          }}
        >
          <Text style={{ fontSize: 11, fontWeight: "700", color: c.foregroundMuted }}>
            {strings.detailsRelated}
          </Text>
          {selectedTask.parentAgentId ? (
            <Pressable
              onPress={() => onSelectOrOpenAgent(selectedTask.parentAgentId!)}
              style={{
                padding: 7,
                borderRadius: 6,
                backgroundColor: c.surface1,
                borderWidth: 1,
                borderColor: c.border,
              }}
            >
              <Text style={{ fontSize: 11, color: c.foregroundMuted }}>
                ↑ {strings.detailsParentTask}
              </Text>
              <Text numberOfLines={1} style={{ fontSize: 12, fontWeight: "600", color: c.accent }}>
                {taskById.get(selectedTask.parentAgentId)?.title ?? selectedTask.parentAgentId}
              </Text>
            </Pressable>
          ) : null}

          {selectedTask.childIds.map((cid) => {
            const child = taskById.get(cid);
            return (
              <Pressable
                key={cid}
                onPress={() => onSelectOrOpenAgent(cid)}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  padding: 7,
                  borderRadius: 6,
                  backgroundColor: c.surface1,
                  borderWidth: 1,
                  borderColor: c.border,
                }}
              >
                <View
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: 999,
                    backgroundColor: child ? laneAccentColor(child.lane, c) : c.foregroundMuted,
                  }}
                />
                <Text numberOfLines={1} style={{ flex: 1, fontSize: 12, color: c.foreground }}>
                  ↳ {child?.title ?? cid}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      {/* Conversation Excerpts (memoized separately so Markdown never re-parses needlessly) */}
      <ConversationExcerpts
        loading={detailLoading}
        data={detailData}
        strings={strings}
        colors={c}
        typo={typo}
      />
    </ScrollView>
  );
});

export function createTasksBoardScreen(
  client: PluginClientContext,
  store: TasksBoardStore,
) {
  return function TasksBoardScreen({ theme, host, navigation, layout }: PluginScreenProps) {
    const snap = useTasksBoardSnapshot(store);
    const toast = useToast();
    const strings = store.getStrings();
    const isZh = store.getLocale() === "zh";
    const c = theme.colors;
    const s = snap.settings;
    const typo = useMemo(
      () => resolveBoardTypography(theme.fontSize),
      [theme.fontSize?.sm, theme.fontSize?.base, theme.fontSize?.lg],
    );
    const isDark = useMemo(() => isDarkSurface(c.surface0), [c.surface0]);

    const hostProjectsQuery = useMemo(() => ({ hosts: [host.id] }), [host.id]);
    const hostProjectRefs = useProjects(hostProjectsQuery);
    useEffect(() => {
      store.syncHostProjects(host.id, hostProjectRefs);
    }, [host.id, hostProjectRefs]);

    const searchInputRef = useRef<RNTextInput | null>(null);
    const resizeCleanupRef = useRef<(() => void) | null>(null);
    const [focusedTaskId, setFocusedTaskId] = useState<string | null>(null);
    const [laneLimits, setLaneLimits] = useState<Record<TaskLane, number>>({
      waiting: LANE_PAGE_SIZE,
      running: LANE_PAGE_SIZE,
      review: LANE_PAGE_SIZE,
      done: LANE_PAGE_SIZE,
      archived: LANE_PAGE_SIZE,
    });
    const [liveDetailsWidth, setLiveDetailsWidth] = useState(s.detailsWidth);

    const visibleLanes = useMemo<TaskLane[]>(
      () => (s.showArchived ? [...ALL_LANES] : ALL_LANES.filter((l) => l !== "archived")),
      [s.showArchived],
    );

    const tasksByLane = useMemo(() => {
      const map: Record<TaskLane, BoardTaskItem[]> = {
        waiting: [],
        running: [],
        review: [],
        done: [],
        archived: [],
      };
      for (const t of snap.tasks) {
        map[t.lane].push(t);
      }
      return map;
    }, [snap.tasks]);

    const taskById = useMemo(() => {
      const m = new Map<string, BoardTaskItem>();
      for (const t of snap.tasks) m.set(t.id, t);
      return m;
    }, [snap.tasks]);

    const selectedTask = snap.selectedTaskId ? taskById.get(snap.selectedTaskId) ?? null : null;

    const showDetails = s.showDetailsPanel && !layout.compact;
    const showCompactDetailsDrawer = layout.compact && selectedTask !== null;
    const detailsVisible = showDetails || showCompactDetailsDrawer;

    useEffect(() => {
      mountedBoardCount += 1;
      const initiallyVisible = Platform.OS !== "web" || isBoardRootVisible();
      setBoardTickVisible(initiallyVisible);
      store.setBoardShortcutActive(true);
      store.setBoardActive(true, detailsVisible, initiallyVisible);
      const unsubVisibility = observeBoardVisibility(
        () => {
          store.notifyBoardVisible();
        },
        (visible) => {
          setBoardTickVisible(visible);
          store.setBoardVisible(visible);
        },
      );
      return () => {
        unsubVisibility();
        mountedBoardCount = Math.max(0, mountedBoardCount - 1);
        if (mountedBoardCount === 0) {
          setBoardTickVisible(false);
          store.setBoardShortcutActive(false);
          store.setBoardActive(false);
        }
      };
    }, []);

    useEffect(() => {
      store.setDetailsVisible(detailsVisible);
    }, [detailsVisible]);

    useEffect(() => {
      setLiveDetailsWidth(s.detailsWidth);
    }, [s.detailsWidth]);

    useEffect(() => {
      return () => {
        resizeCleanupRef.current?.();
        resizeCleanupRef.current = null;
        closeBoardContextMenu();
      };
    }, []);

    const openTaskInPaseo = useCallback(
      (task: BoardTaskItem) => {
        if (navigation?.openAgent) {
          navigation.openAgent({ agentId: task.id });
        } else if (task.workspaceId && navigation?.openWorkspace) {
          navigation.openWorkspace({ workspaceId: task.workspaceId });
        }
      },
      [navigation],
    );

    const handleSelectTask = useCallback((taskId: string) => {
      setFocusedTaskId(taskId);
      store.selectTask(taskId);
    }, []);

    const handleFilterProject = useCallback((projectId: string) => {
      store.setFilters({ projectId });
    }, []);

    const handleCopy = useCallback(
      (value: string, label: string) => {
        void copyTextSafe(value).then((ok) => {
          if (ok) {
            toast.show(store.getStrings().toastCopied(label), {
              variant: "success",
              durationMs: 1600,
            });
          }
        });
      },
      [toast],
    );

    const handleStop = useCallback(
      (task: BoardTaskItem) => {
        void store.stopAgent(task.id).then((res) => {
          const curStrings = store.getStrings();
          if (res.ok) toast.show(curStrings.toastStopped, { variant: "info", durationMs: 1800 });
          else toast.error(curStrings.toastStopFailed(res.error ?? "Unknown error"));
        });
      },
      [toast],
    );

    const handleArchive = useCallback(
      (task: BoardTaskItem) => {
        void store.archiveAgent(task.id).then((res) => {
          const curStrings = store.getStrings();
          if (res.ok) {
            toast.show(curStrings.toastArchived, { variant: "success", durationMs: 1800 });
          } else {
            toast.error(curStrings.toastActionFailed(res.error ?? "Unknown error"));
          }
        });
      },
      [toast],
    );

    const handleUnarchive = useCallback(
      (task: BoardTaskItem) => {
        void store.unarchiveAgent(task.id).then((res) => {
          const curStrings = store.getStrings();
          if (res.ok) {
            toast.show(curStrings.toastUnarchived, { variant: "success", durationMs: 1800 });
          } else {
            toast.error(curStrings.toastActionFailed(res.error ?? "Unknown error"));
          }
        });
      },
      [toast],
    );

    const handleMarkRead = useCallback(
      (task: BoardTaskItem) => {
        void store.setReadMark(task.id, "read").then((res) => {
          const curStrings = store.getStrings();
          if (res.ok) {
            toast.show(curStrings.toastMarkedRead, { variant: "success", durationMs: 1500 });
          } else {
            toast.error(curStrings.toastActionFailed(res.error ?? "Unknown error"));
          }
        });
      },
      [toast],
    );

    const handleMarkUnread = useCallback(
      (task: BoardTaskItem) => {
        void store.setReadMark(task.id, "unread").then((res) => {
          const curStrings = store.getStrings();
          if (res.ok) {
            toast.show(curStrings.toastMarkedUnread, { variant: "info", durationMs: 1500 });
          } else {
            toast.error(curStrings.toastActionFailed(res.error ?? "Unknown error"));
          }
        });
      },
      [toast],
    );

    const handleToggleLaneCollapsed = useCallback((lane: TaskLane) => {
      store.toggleLaneCollapsed(lane);
    }, []);

    const handleLoadMoreLane = useCallback((lane: TaskLane) => {
      setLaneLimits((prev) => ({
        ...prev,
        [lane]: (prev[lane] ?? LANE_PAGE_SIZE) + LANE_PAGE_SIZE,
      }));
    }, []);

    const handleCloseDetails = useCallback(() => {
      store.selectTask(null);
      setFocusedTaskId(null);
    }, []);

    const taskByIdRef = useRef(taskById);
    taskByIdRef.current = taskById;

    const handleSelectOrOpenAgent = useCallback(
      (agentId: string) => {
        const existing = taskByIdRef.current.get(agentId);
        if (existing) {
          setFocusedTaskId(existing.id);
          store.selectTask(existing.id);
        } else if (navigation?.openAgent) {
          navigation.openAgent({ agentId });
        }
      },
      [navigation],
    );

    const handleToggleProjectFilter = useCallback((projectId: string, active: boolean) => {
      store.setFilters({ projectId: active ? "" : projectId });
    }, []);

    const handleToggleProviderFilter = useCallback((provider: string, active: boolean) => {
      store.setFilters({ provider: active ? "" : provider });
    }, []);

    const showKeycaps = isWebDesktop() && s.quickApproveEnabled;

    const quickApproveTarget = useMemo(() => {
      if (!s.quickApproveEnabled) return null;
      return store.getQuickApproveTarget(focusedTaskId ?? snap.selectedTaskId);
    }, [s.quickApproveEnabled, focusedTaskId, snap.selectedTaskId, snap.tasks]);

    const handlePermission = useCallback(
      (task: BoardTaskItem, perm: AgentPermissionRequest, choice: PermissionQuickChoice) => {
        void store.respondPermissionChoice(task.id, perm, choice).then((res) => {
          const curStrings = store.getStrings();
          if (res.ok) {
            const msg =
              choice === "once"
                ? curStrings.toastPermissionOnce(task.title)
                : choice === "session"
                  ? curStrings.toastPermissionSession(task.title)
                  : curStrings.toastPermissionDenied(task.title);
            toast.show(msg, {
              variant: choice === "deny" ? "info" : "success",
              durationMs: 1800,
            });
          } else {
            toast.error(curStrings.toastActionFailed(res.error ?? "Unknown error"));
          }
        });
      },
      [toast],
    );

    // Keep latest keyboard state in a ref so the DOM listener mounts once per active board tab.
    const keyNavStateRef = useRef({
      focusedTaskId,
      selectedTaskId: snap.selectedTaskId,
      query: snap.filters.query,
      busyAgentIds: snap.busyAgentIds,
      visibleLanes,
      tasksByLane,
      taskById,
      laneLimits,
      collapsedLanes: s.collapsedLanes,
      showDetailsPanel: s.showDetailsPanel,
      quickApproveEnabled: s.quickApproveEnabled,
      openTaskInPaseo,
      handlePermission,
      handleMarkRead,
      handleMarkUnread,
    });
    keyNavStateRef.current = {
      focusedTaskId,
      selectedTaskId: snap.selectedTaskId,
      query: snap.filters.query,
      busyAgentIds: snap.busyAgentIds,
      visibleLanes,
      tasksByLane,
      taskById,
      laneLimits,
      collapsedLanes: s.collapsedLanes,
      showDetailsPanel: s.showDetailsPanel,
      quickApproveEnabled: s.quickApproveEnabled,
      openTaskInPaseo,
      handlePermission,
      handleMarkRead,
      handleMarkUnread,
    };

    // Keyboard navigation & 1/2/3 quick permission approval
    useEffect(() => {
      const findFocusedPos = (): { laneIdx: number; cardIdx: number } | null => {
        const cur = keyNavStateRef.current;
        const targetId = cur.focusedTaskId ?? cur.selectedTaskId;
        if (!targetId) return null;
        for (let li = 0; li < cur.visibleLanes.length; li += 1) {
          const lane = cur.visibleLanes[li];
          if (cur.collapsedLanes.includes(lane)) continue;
          const list = cur.tasksByLane[lane];
          const ci = list.findIndex((t) => t.id === targetId);
          if (ci !== -1) return { laneIdx: li, cardIdx: ci };
        }
        return null;
      };

      const pickFirstVisibleTask = (fromEnd = false): BoardTaskItem | null => {
        const cur = keyNavStateRef.current;
        const lanes = fromEnd ? [...cur.visibleLanes].reverse() : cur.visibleLanes;
        for (const lane of lanes) {
          if (cur.collapsedLanes.includes(lane)) continue;
          const first = cur.tasksByLane[lane][0];
          if (first) return first;
        }
        return null;
      };

      return registerBoardKeyNav({
        onQuickPermission(choice) {
          const cur = keyNavStateRef.current;
          if (!cur.quickApproveEnabled) return false;
          const target = store.getQuickApproveTarget(cur.focusedTaskId ?? cur.selectedTaskId);
          if (!target || store.isAgentBusy(target.task.id)) return false;
          if (choice === "session") {
            const curStrings = store.getStrings();
            const resolved = resolvePermissionChoices(target.permission, {
              allowOnce: curStrings.actionAllowOnce,
              allowSession: curStrings.actionAllowSession,
              deny: curStrings.actionDeny,
            });
            if (!resolved?.session) return false;
          }
          cur.handlePermission(target.task, target.permission, choice);
          return true;
        },
        onQuickDenyFocused() {
          const cur = keyNavStateRef.current;
          if (!cur.quickApproveEnabled) return false;
          const id = cur.focusedTaskId ?? cur.selectedTaskId;
          if (!id) return false;
          const task = cur.taskById.get(id);
          if (!task || isAntigravityProvider(task.provider, task.providerLabel)) return false;
          if (store.isAgentBusy(task.id)) return false;
          const perm = task.pendingPermissions.find((p) => isQuickApprovablePermission(p));
          if (!perm) return false;
          cur.handlePermission(task, perm, "deny");
          return true;
        },
        onMoveVertical(delta) {
          const cur = keyNavStateRef.current;
          const pos = findFocusedPos();
          if (!pos) {
            const first = pickFirstVisibleTask(false);
            if (first) {
              setFocusedTaskId(first.id);
              store.selectTask(first.id, { debounceDetailMs: 120 });
            }
            return;
          }
          const lane = cur.visibleLanes[pos.laneIdx];
          const list = cur.tasksByLane[lane];
          if (list.length === 0) return;
          const nextIdx = Math.max(0, Math.min(list.length - 1, pos.cardIdx + delta));
          const curLimit = cur.laneLimits[lane] ?? LANE_PAGE_SIZE;
          if (nextIdx >= curLimit) {
            setLaneLimits((prev) => ({
              ...prev,
              [lane]: Math.max(prev[lane] ?? LANE_PAGE_SIZE, nextIdx + LANE_PAGE_SIZE),
            }));
          }
          const next = list[nextIdx];
          if (next) {
            setFocusedTaskId(next.id);
            store.selectTask(next.id, { debounceDetailMs: 120 });
          }
        },
        onMoveHorizontal(delta) {
          const cur = keyNavStateRef.current;
          const pos = findFocusedPos();
          let li = pos
            ? pos.laneIdx + delta
            : delta < 0
              ? cur.visibleLanes.length - 1
              : 0;
          while (li >= 0 && li < cur.visibleLanes.length) {
            const lane = cur.visibleLanes[li];
            const list = cur.tasksByLane[lane];
            if (!cur.collapsedLanes.includes(lane) && list.length > 0) {
              const shownMax = Math.min(list.length, cur.laneLimits[lane] ?? LANE_PAGE_SIZE);
              const targetIdx = Math.min(pos?.cardIdx ?? 0, Math.max(0, shownMax - 1));
              const target = list[targetIdx];
              if (target) {
                setFocusedTaskId(target.id);
                store.selectTask(target.id, { debounceDetailMs: 120 });
              }
              return;
            }
            li += delta;
          }
        },
        onOpenFocused() {
          const cur = keyNavStateRef.current;
          const id = cur.focusedTaskId ?? cur.selectedTaskId;
          const t = id ? cur.taskById.get(id) : null;
          if (t) cur.openTaskInPaseo(t);
        },
        onInspectFocused() {
          const cur = keyNavStateRef.current;
          const id = cur.focusedTaskId ?? cur.selectedTaskId;
          if (!id) return;
          if (!cur.showDetailsPanel) store.patchSettings({ showDetailsPanel: true });
          store.selectTask(id);
        },
        onToggleRead() {
          const cur = keyNavStateRef.current;
          const id = cur.focusedTaskId ?? cur.selectedTaskId;
          const t = id ? cur.taskById.get(id) : null;
          if (!t) return;
          if (t.lane === "review") cur.handleMarkRead(t);
          else if (t.lane === "done") cur.handleMarkUnread(t);
        },
        onToggleDetails() {
          const cur = keyNavStateRef.current;
          store.patchSettings({ showDetailsPanel: !cur.showDetailsPanel });
        },
        onFocusSearch() {
          searchInputRef.current?.focus();
        },
        onEscape() {
          const cur = keyNavStateRef.current;
          if (cur.query) {
            store.setFilters({ query: "" });
          } else if (cur.selectedTaskId) {
            store.selectTask(null);
            setFocusedTaskId(null);
          }
        },
      });
    }, []);

    const hasActiveFilters = Boolean(
      snap.filters.query || snap.filters.provider || snap.filters.projectId || snap.filters.label,
    );

    const colWidth = laneWidthPx(s.laneWidth);

    const providerCycleOptions = useMemo(
      () => [
        { value: "", label: strings.allProviders },
        ...snap.providers.map((p) => ({ value: p.id, label: p.label })),
      ],
      [snap.providers, strings.allProviders],
    );

    const projectCycleOptions = useMemo(
      () => [
        { value: "", label: strings.allProjects },
        ...snap.projects.map((p) => ({ value: p.id, label: p.name })),
      ],
      [snap.projects, strings.allProjects],
    );

    const activeFilterProject = useMemo(
      () =>
        snap.filters.projectId
          ? snap.projects.find((p) => p.id === snap.filters.projectId) ?? null
          : null,
      [snap.filters.projectId, snap.projects],
    );

    return (
      <View
        {...(Platform.OS === "web" ? ({ dataSet: { ptbRoot: "1" } } as Record<string, unknown>) : {})}
        style={{ flex: 1, backgroundColor: c.surface0 }}
      >
        {/* Top Toolbar */}
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 8,
            paddingHorizontal: 14,
            paddingVertical: 10,
            borderBottomWidth: 1,
            borderBottomColor: c.border,
            backgroundColor: c.surface0,
          }}
        >
          {/* Search Input */}
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              minWidth: 210,
              flex: 1,
              maxWidth: 320,
              height: typo.controlHeight + 2,
              paddingHorizontal: 9,
              borderRadius: 8,
              borderWidth: 1,
              borderColor: c.border,
              backgroundColor: c.surface1,
            }}
          >
            <Icon name="Search" size={13} color={c.foregroundMuted} />
            <TextInput
              ref={searchInputRef}
              value={snap.filters.query}
              onChangeText={(query) => store.setFilters({ query })}
              placeholder={strings.searchPlaceholder}
              placeholderTextColor={c.foregroundMuted}
              style={{
                flex: 1,
                fontSize: typo.body,
                color: c.foreground,
                paddingVertical: 0,
              }}
            />
            {snap.filters.query ? (
              <Pressable onPress={() => store.setFilters({ query: "" })}>
                <Icon name="X" size={13} color={c.foregroundMuted} />
              </Pressable>
            ) : null}
          </View>

          {/* Filter & Layout Controls */}
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
            {snap.providers.length > 1 ? (
              <CycleButton
                value={snap.filters.provider}
                options={providerCycleOptions}
                onChange={(provider) => store.setFilters({ provider })}
                colors={c}
                prefixIcon="Cpu"
                typo={typo}
              />
            ) : null}
            {snap.projects.length > 1 ? (
              <CycleButton
                value={snap.filters.projectId}
                options={projectCycleOptions}
                onChange={(projectId) => store.setFilters({ projectId })}
                colors={c}
                prefixIcon="Folder"
                leading={
                  activeFilterProject
                    ? renderProjectIcon(activeFilterProject.ref, activeFilterProject.name, 13)
                    : undefined
                }
                typo={typo}
              />
            ) : null}
            <CycleButton<SortBy>
              value={s.sortBy}
              options={[
                { value: "activity", label: strings.sortActivity },
                { value: "created", label: strings.sortCreated },
                { value: "title", label: strings.sortTitle },
              ]}
              onChange={(sortBy) => store.patchSettings({ sortBy })}
              colors={c}
              prefixIcon="ArrowUpDown"
              typo={typo}
            />
            <CycleButton<DoneWindow>
              value={s.doneWindow}
              options={[
                { value: "24h", label: strings.window24h },
                { value: "7d", label: strings.window7d },
                { value: "all", label: strings.windowAll },
              ]}
              onChange={(doneWindow) => store.patchSettings({ doneWindow })}
              colors={c}
              prefixIcon="Clock"
              typo={typo}
            />
            <CycleButton<CardDensity>
              value={s.density}
              options={[
                { value: "compact", label: strings.densityCompact },
                { value: "standard", label: strings.densityStandard },
                { value: "full", label: strings.densityFull },
              ]}
              onChange={(density) => store.patchSettings({ density })}
              colors={c}
              typo={typo}
            />
            <CycleButton<LaneWidth>
              value={s.laneWidth}
              options={[
                { value: "compact", label: strings.widthCompact },
                { value: "default", label: strings.widthDefault },
                { value: "wide", label: strings.widthWide },
              ]}
              onChange={(laneWidth) => store.patchSettings({ laneWidth })}
              colors={c}
              typo={typo}
            />
            <PillToggle
              label={strings.subtasksToggle}
              active={s.showSubtasks}
              onPress={() => store.patchSettings({ showSubtasks: !s.showSubtasks })}
              colors={c}
              typo={typo}
            />
            <PillToggle
              label={strings.archivedToggle}
              active={s.showArchived}
              onPress={() => store.patchSettings({ showArchived: !s.showArchived })}
              colors={c}
              typo={typo}
            />
            {hasActiveFilters ? (
              <PillToggle
                label={strings.clearFilters}
                onPress={() => store.clearFilters()}
                colors={c}
                icon="X"
                typo={typo}
              />
            ) : null}
            {!layout.compact ? (
              <PillToggle
                label={strings.toggleDetails}
                active={s.showDetailsPanel}
                onPress={() => store.patchSettings({ showDetailsPanel: !s.showDetailsPanel })}
                colors={c}
                icon="PanelRight"
                typo={typo}
              />
            ) : null}
            {showKeycaps && quickApproveTarget ? (
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 5,
                  height: typo.controlHeight,
                  paddingHorizontal: 8,
                  borderRadius: 7,
                  backgroundColor: c.surface1,
                  borderWidth: 1,
                  borderColor: c.statusWarning,
                }}
              >
                <Icon name="Keyboard" size={12} color={c.statusWarning} />
                <Text
                  numberOfLines={1}
                  style={{ fontSize: typo.meta, fontWeight: "600", color: c.foreground }}
                >
                  {strings.quickApproveHint}
                </Text>
              </View>
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={strings.refresh}
              onPress={() => void store.refreshAll()}
              style={{
                width: typo.controlHeight,
                height: typo.controlHeight,
                borderRadius: 7,
                borderWidth: 1,
                borderColor: c.border,
                backgroundColor: c.surface1,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon name="RefreshCw" size={13} color={c.foregroundMuted} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={strings.settings}
              onPress={() => client.openSettings(TASKS_SETTINGS_ID)}
              style={{
                width: typo.controlHeight,
                height: typo.controlHeight,
                borderRadius: 7,
                borderWidth: 1,
                borderColor: c.border,
                backgroundColor: c.surface1,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon name="Settings" size={13} color={c.foregroundMuted} />
            </Pressable>
          </View>
        </View>

        {/* Main Workspace: Kanban Columns + Optional Resizable Details Sidebar */}
        {snap.loading ? (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
            <Loading />
          </View>
        ) : (
          <View style={{ flex: 1, flexDirection: "row", minHeight: 0 }}>
            {/* Horizontal Kanban Columns (memoized so details resize never re-renders lanes) */}
            <BoardLanesArea
              visibleLanes={visibleLanes}
              tasksByLane={tasksByLane}
              collapsedLanes={s.collapsedLanes}
              laneLimits={laneLimits}
              colWidth={colWidth}
              density={s.density}
              showProject={s.showProject}
              showModel={s.showModel}
              showBranch={s.showBranch}
              showLabels={s.showLabels}
              showContextUsage={s.showContextUsage}
              focusedTaskId={focusedTaskId}
              selectedTaskId={snap.selectedTaskId}
              quickApproveTargetId={quickApproveTarget?.task.id ?? null}
              showKeycaps={showKeycaps}
              busyAgentIds={snap.busyAgentIds}
              isZh={isZh}
              strings={strings}
              colors={c}
              typo={typo}
              isDark={isDark}
              onToggleLaneCollapsed={handleToggleLaneCollapsed}
              onLoadMoreLane={handleLoadMoreLane}
              onSelect={handleSelectTask}
              onOpen={openTaskInPaseo}
              onStop={handleStop}
              onMarkRead={handleMarkRead}
              onMarkUnread={handleMarkUnread}
              onArchive={handleArchive}
              onUnarchive={handleUnarchive}
              onPermission={handlePermission}
              onCopyText={handleCopy}
              onFilterProject={handleFilterProject}
            />

            {/* Resizable Right Details Sidebar (wide) or Overlay Drawer (compact/mobile) */}
            {showDetails || (showCompactDetailsDrawer && selectedTask) ? (
              <View
                style={
                  showCompactDetailsDrawer
                    ? {
                        position: "absolute",
                        top: 0,
                        right: 0,
                        bottom: 0,
                        left: 0,
                        flexDirection: "row",
                        zIndex: 50,
                      }
                    : { flexDirection: "row", height: "100%" }
                }
              >
                {showCompactDetailsDrawer ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={isZh ? "关闭详情抽屉" : "Close details drawer"}
                    onPress={() => {
                      store.selectTask(null);
                      setFocusedTaskId(null);
                    }}
                    style={{
                      flex: 1,
                      backgroundColor: "rgba(0, 0, 0, 0.36)",
                    }}
                  />
                ) : (
                  /* Draggable Resize Handle */
                  <View
                    {...(Platform.OS === "web"
                      ? ({
                          onMouseDown: (ev: {
                            preventDefault?: () => void;
                            nativeEvent?: { clientX?: number };
                            clientX?: number;
                          }) => {
                            ev.preventDefault?.();
                            const sx = ev.clientX ?? ev.nativeEvent?.clientX ?? 0;
                            resizeCleanupRef.current?.();
                            resizeCleanupRef.current = startHorizontalResizeDrag(
                              sx,
                              liveDetailsWidth,
                              260,
                              520,
                              (w) => setLiveDetailsWidth(w),
                              (finalW) => {
                                resizeCleanupRef.current = null;
                                store.patchSettings({ detailsWidth: finalW });
                              },
                            );
                          },
                        } as Record<string, unknown>)
                      : {})}
                    style={{
                      width: 6,
                      backgroundColor: "transparent",
                      borderLeftWidth: 1,
                      borderLeftColor: c.border,
                      ...(Platform.OS === "web" ? ({ cursor: "col-resize" } as Record<string, unknown>) : {}),
                    }}
                  />
                )}

                <View
                  style={
                    showCompactDetailsDrawer
                      ? {
                          width: "88%",
                          maxWidth: 420,
                          backgroundColor: c.surface1,
                          borderLeftWidth: 1,
                          borderLeftColor: c.border,
                          height: "100%",
                        }
                      : {
                          width: liveDetailsWidth,
                          backgroundColor: c.surface1,
                          height: "100%",
                        }
                  }
                >
                  <DetailsPanelBody
                    selectedTask={selectedTask}
                    detailLoading={snap.detailState.loading}
                    detailData={snap.detailState.data}
                    selectedBusy={selectedTask ? snap.busyAgentIds.has(selectedTask.id) : false}
                    showKeycaps={showKeycaps}
                    quickApproveTargetTaskId={quickApproveTarget?.task.id ?? null}
                    quickApproveTargetPermId={quickApproveTarget?.permission.id ?? null}
                    taskById={taskById}
                    visibleLanes={visibleLanes}
                    counts={snap.counts}
                    projects={snap.projects}
                    providers={snap.providers}
                    filters={snap.filters}
                    isZh={isZh}
                    strings={strings}
                    colors={c}
                    typo={typo}
                    isDark={isDark}
                    onCloseDetails={handleCloseDetails}
                    onOpen={openTaskInPaseo}
                    onStop={handleStop}
                    onMarkRead={handleMarkRead}
                    onMarkUnread={handleMarkUnread}
                    onArchive={handleArchive}
                    onUnarchive={handleUnarchive}
                    onPermission={handlePermission}
                    onCopyText={handleCopy}
                    onSelectOrOpenAgent={handleSelectOrOpenAgent}
                    onToggleProjectFilter={handleToggleProjectFilter}
                    onToggleProviderFilter={handleToggleProviderFilter}
                  />
                </View>
              </View>
            ) : null}
          </View>
        )}
      </View>
    );
  };
}
