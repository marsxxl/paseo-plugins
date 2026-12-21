import {
  useActionHandler,
  useActionScope,
  type PluginClientContext,
  type PluginScreenProps,
} from "@getpaseo/plugin/client";
import {
  AgentChat,
  copyText,
  Icon,
  Loading,
  Markdown,
  ScrollView,
  Shortcut,
  TextInput,
  useToast,
  type ToastApi,
} from "@getpaseo/plugin/client/ui";
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Platform, Pressable, Text, View, type StyleProp, type TextInput as RNTextInput, type TextStyle } from "react-native";
import {
  ALL_LANES,
  TASKS_NAV_ACTIONS,
  TASKS_NAV_SCOPE,
  TASKS_SETTINGS_ID,
  formatElapsedDuration,
  formatFullTimestamp,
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
  getOklchProviderPillColors,
  getOpticalCardStyle,
  getOpticalChipStyle,
  getOpticalKeycapStyle,
  getOpticalLaneStyle,
  OdometerNumber,
  VendorMicroBadge,
  webStyle,
} from "./optical-ui";
import {
  isQuickApprovablePermission,
  resolvePermissionChoices,
  type AgentPermissionRequest,
  type PermissionQuickChoice,
} from "./permission-actions";
import {
  NO_PROJECT_FILTER_ID,
  useTasksBoardSnapshot,
  type BoardTaskItem,
  type LaneCounts,
  type RelatedTaskMeta,
  type TasksBoardFilters,
  type TasksBoardStore,
} from "./tasks-store";
import {
  closeBoardContextMenu,
  copyTextSafe,
  hasVisibleBoardOverlay,
  isBoardRootVisible,
  isWebDesktop,
  observeBoardVisibility,
  openBoardContextMenu,
  registerBoardKeyNav,
  scrollBoardLaneIntoView,
  setBoardEscapeGuard,
  showBoardCenterToast,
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

  const exactTimestamp = useMemo(
    () => formatFullTimestamp(isRunning ? startedAt ?? lastActivityAt : lastActivityAt),
    [isRunning, startedAt, lastActivityAt],
  );

  return (
    <View
      {...(Platform.OS === "web" && exactTimestamp
        ? ({ title: exactTimestamp } as Record<string, unknown>)
        : {})}
    >
      <Text style={style}>{text}</Text>
    </View>
  );
});

const FOLD_MAX_HEIGHT = 88;

const FoldableMessage = memo(function FoldableMessage({
  children,
  resetKey,
  fadeBg,
  colors,
  strings,
}: {
  children: ReactNode;
  resetKey: string;
  fadeBg: string;
  colors: PluginScreenProps["theme"]["colors"];
  strings: BoardStrings;
}) {
  const [expanded, setExpanded] = useState(false);
  const [measuredHeight, setMeasuredHeight] = useState(0);

  useEffect(() => {
    setExpanded(false);
    setMeasuredHeight(0);
  }, [resetKey]);

  const overflows = measuredHeight > FOLD_MAX_HEIGHT + 8;

  return (
    <View style={{ gap: 4 }}>
      <View
        style={
          !expanded && overflows
            ? { maxHeight: FOLD_MAX_HEIGHT, overflow: "hidden", position: "relative" }
            : undefined
        }
      >
        <View
          key={resetKey}
          onLayout={(ev) => {
            const h = ev.nativeEvent.layout.height;
            if (h > 0 && Math.abs(h - measuredHeight) > 2) {
              setMeasuredHeight(h);
            }
          }}
        >
          {children}
        </View>
        {!expanded && overflows ? (
          <View
            pointerEvents="none"
            style={[
              {
                position: "absolute",
                left: 0,
                right: 0,
                bottom: 0,
                height: 24,
              },
              Platform.OS === "web"
                ? webStyle({
                    backgroundImage: `linear-gradient(to bottom, transparent, ${fadeBg})`,
                  })
                : { backgroundColor: fadeBg, opacity: 0.72 },
            ]}
          />
        ) : null}
      </View>
      {overflows ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => setExpanded((v) => !v)}
          style={{ alignSelf: "flex-start", paddingVertical: 2 }}
        >
          <Text style={{ fontSize: 11.5, fontWeight: "600", color: colors.accent }}>
            {expanded ? strings.foldShowLess : strings.foldShowMore}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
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
  const dark = isDarkSurface(colors.surface0);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={[
        getOpticalChipStyle(colors, dark, Boolean(active)),
        {
          flexDirection: "row",
          alignItems: "center",
          gap: 4.5,
          height: typo?.controlHeight ?? 28,
          paddingHorizontal: 9.5,
        },
      ]}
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
          color: active ? colors.accent : colors.foregroundMuted,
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
  const dark = isDarkSurface(colors.surface0);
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
      style={[
        getOpticalChipStyle(colors, dark, false),
        {
          flexDirection: "row",
          alignItems: "center",
          gap: 4.5,
          height: typo?.controlHeight ?? 28,
          paddingHorizontal: 9.5,
        },
      ]}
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
  hit,
  colors,
}: {
  label: string;
  tone: "primary" | "secondary" | "danger";
  emphasized?: boolean;
  hit?: boolean;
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
  const keycapWebProps =
    Platform.OS === "web"
      ? ({
          dataSet: {
            ptbKeycap: "1",
            ...(hit ? { ptbKeycapHit: "1" } : {}),
          },
        } as Record<string, unknown>)
      : {};

  return (
    <View
      {...keycapWebProps}
      style={[
        {
          minWidth: 15,
          height: 15,
          paddingHorizontal: 3.5,
          borderRadius: 4,
          borderWidth: 1,
          borderColor,
          backgroundColor,
          alignItems: "center",
          justifyContent: "center",
        },
        Platform.OS === "web"
          ? webStyle({
              boxShadow:
                tone === "primary"
                  ? "0 1.5px 0 rgba(0, 0, 0, 0.35), inset 0 1px 0 rgba(255, 255, 255, 0.28)"
                  : "0 1.5px 0 rgba(0, 0, 0, 0.22), inset 0 1px 0 rgba(255, 255, 255, 0.14)",
            })
          : null,
      ]}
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
  quickHitKey: "1" | "2" | "3" | null;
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
  onStopBackgroundWork: (task: BoardTaskItem) => void;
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
  onFilterLabel: (label: string) => void;
  relatedTaskMeta: ReadonlyMap<string, RelatedTaskMeta>;
  onSelectChild: (childId: string) => void;
  onMarkChildRead: (childId: string) => void;
}

function isTaskError(task: BoardTaskItem): boolean {
  return task.status === "error" || task.attentionReason === "error" || Boolean(task.lastError);
}

function formatStatusBadgeLabel(task: BoardTaskItem, strings: BoardStrings): string {
  if (task.status === "initializing") {
    return strings.statusInitializing;
  }
  const base = strings.lanes[task.lane];
  if (task.status === "closed" && !task.archivedAt) {
    return `${base} · ${strings.statusClosed}`;
  }
  if (isTaskError(task) && task.lane !== "archived") {
    return `${base} · ${strings.badgeError}`;
  }
  return base;
}

const TaskCard = memo(function TaskCard({
  task,
  focused,
  selected,
  isQuickTarget,
  quickHitKey,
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
  onStopBackgroundWork,
  onMarkRead,
  onMarkUnread,
  onArchive,
  onUnarchive,
  onPermission,
  onCopyText,
  onFilterProject,
  onFilterLabel,
  relatedTaskMeta,
  onSelectChild,
  onMarkChildRead,
}: TaskCardProps) {
  const [hovered, setHovered] = useState(false);
  const [confirmStopMode, setConfirmStopMode] = useState<"turn" | "bg" | null>(null);
  const [childrenExpanded, setChildrenExpanded] = useState(false);
  const [childScrollTop, setChildScrollTop] = useState(0);
  const [childScrollMax, setChildScrollMax] = useState(0);
  const lastTapRef = useRef(0);
  const confirmTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isWaitingBg =
    task.isWaitingBackground && task.status !== "running" && task.status !== "initializing";
  const isActivelyRunning = task.lane === "running" && !isWaitingBg;
  const canStopBgWork = isWaitingBg && task.backgroundWorkCount > 0;

  useEffect(() => {
    return () => {
      if (confirmTimerRef.current) clearTimeout(confirmTimerRef.current);
    };
  }, []);

  useEffect(() => {
    setConfirmStopMode((prev) => {
      if (prev === "turn" && !isActivelyRunning) return null;
      if (prev === "bg" && !canStopBgWork) return null;
      return prev;
    });
  }, [isActivelyRunning, canStopBgWork]);

  const handleStopPress = (mode: "turn" | "bg") => {
    if (confirmStopMode !== mode) {
      setConfirmStopMode(mode);
      if (confirmTimerRef.current) clearTimeout(confirmTimerRef.current);
      confirmTimerRef.current = setTimeout(() => setConfirmStopMode(null), 3200);
      return;
    }
    setConfirmStopMode(null);
    if (mode === "turn") {
      onStop(task);
    } else {
      onStopBackgroundWork(task);
    }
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
    if (isActivelyRunning) {
      items.push({
        kind: "item",
        label: strings.actionStop,
        danger: true,
        onSelect: () => onStop(task),
      });
    } else if (canStopBgWork) {
      items.push({
        kind: "item",
        label: strings.actionStopBgWork,
        danger: true,
        onSelect: () => onStopBackgroundWork(task),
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
    } else if (!task.isArchiving) {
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
    const filterProjectKey = task.projectId ?? NO_PROJECT_FILTER_ID;
    items.push({
      kind: "item",
      label: strings.actionFilterProject,
      onSelect: () => onFilterProject(filterProjectKey),
    });
    openBoardContextMenu(x, y, items);
  };

  const waitTint = getWaitingBgTint(isDark);
  const dotColor = isTaskError(task)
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
      style={[
        getOpticalCardStyle(colors, isDark, {
          radius: 11,
          active: selected,
          focused,
          hovered,
          lift: true,
        }),
        {
          position: "relative",
          paddingHorizontal: isCompact ? 10 : 12,
          paddingVertical: isCompact ? 8 : 10,
          gap: isCompact ? 5 : 7,
          opacity: busy ? 0.72 : 1,
        },
      ]}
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
          {task.isPinned ? (
            <Icon name="Pin" size={10.5} color={colors.foregroundMuted} />
          ) : null}
          {task.parentAgentId ? (
            <Text style={{ fontSize: typo.meta, fontWeight: "700", color: colors.accent }}>↳</Text>
          ) : null}
          {showProject ? (
            <>
              {task.projectName ? (
                <Icon name="Folder" size={12} color={colors.foregroundMuted} />
              ) : null}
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
            {isActivelyRunning ? (
              <Pressable
                accessibilityRole="button"
                onPress={(e) => {
                  e.stopPropagation();
                  handleStopPress("turn");
                }}
                style={{
                  paddingHorizontal: 6,
                  paddingVertical: 2,
                  borderRadius: 5,
                  backgroundColor: confirmStopMode === "turn" ? colors.statusDanger : colors.surface2,
                  borderWidth: 1,
                  borderColor: confirmStopMode === "turn" ? colors.statusDanger : colors.border,
                }}
              >
                <Text
                  style={{
                    fontSize: 10.5,
                    fontWeight: "600",
                    color: confirmStopMode === "turn" ? colors.accentForeground : colors.statusDanger,
                  }}
                >
                  {confirmStopMode === "turn" ? strings.actionConfirmStop : strings.actionStop}
                </Text>
              </Pressable>
            ) : null}
            {canStopBgWork ? (
              <Pressable
                accessibilityRole="button"
                onPress={(e) => {
                  e.stopPropagation();
                  handleStopPress("bg");
                }}
                style={{
                  paddingHorizontal: 6,
                  paddingVertical: 2,
                  borderRadius: 5,
                  backgroundColor: confirmStopMode === "bg" ? colors.statusDanger : colors.surface2,
                  borderWidth: 1,
                  borderColor: confirmStopMode === "bg" ? colors.statusDanger : colors.border,
                }}
              >
                <Text
                  style={{
                    fontSize: 10.5,
                    fontWeight: "600",
                    color: confirmStopMode === "bg" ? colors.accentForeground : colors.statusDanger,
                  }}
                >
                  {confirmStopMode === "bg"
                    ? strings.actionConfirmStopBgWork
                    : strings.actionStopBgWork}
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
            {task.lane === "done" ? (
              <Pressable
                accessibilityRole="button"
                onPress={(e) => {
                  e.stopPropagation();
                  onMarkUnread(task);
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
                  {strings.actionMarkUnread}
                </Text>
              </Pressable>
            ) : null}
            {task.lane !== "archived" && !task.isArchiving ? (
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

      {/* Compact Waiting-on-Background / Archiving / Initializing Badges */}
      {isCompact && (isWaitingBg || task.isArchiving || task.status === "initializing") ? (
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
          {task.status === "initializing" ? (
            <View
              style={{
                paddingHorizontal: 6,
                paddingVertical: 2,
                borderRadius: 5,
                backgroundColor: colors.surface2,
              }}
            >
              <Text numberOfLines={1} style={{ fontSize: typo.xs, fontWeight: "500", color: colors.accent }}>
                {strings.statusInitializing}
              </Text>
            </View>
          ) : null}
          {task.isArchiving ? (
            <View
              style={{
                paddingHorizontal: 6,
                paddingVertical: 2,
                borderRadius: 5,
                backgroundColor: colors.surface2,
              }}
            >
              <Text numberOfLines={1} style={{ fontSize: typo.xs, fontWeight: "500", color: colors.foregroundMuted }}>
                {strings.badgeArchiving}
              </Text>
            </View>
          ) : null}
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
                  {...(Platform.OS === "web"
                    ? ({ dataSet: { ptbPermBtn: "1" } } as Record<string, unknown>)
                    : {})}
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
                      hit={isQuickTarget && quickHitKey === "1"}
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
                    {...(Platform.OS === "web"
                      ? ({ dataSet: { ptbPermBtn: "1" } } as Record<string, unknown>)
                      : {})}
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
                        hit={isQuickTarget && quickHitKey === "2"}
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
                  {...(Platform.OS === "web"
                    ? ({ dataSet: { ptbPermBtn: "1" } } as Record<string, unknown>)
                    : {})}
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
                      hit={isQuickTarget && quickHitKey === "3"}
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

          {showModel && (task.modelLabel || task.providerLabel) ? (() => {
            const pillTone = getOklchProviderPillColors(task.provider, colors, isDark);
            return (
              <Pressable
                onPress={(e) => {
                  e.stopPropagation();
                  onCopyText(task.model ?? task.provider, task.modelLabel ?? task.providerLabel);
                }}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 4.5,
                  paddingHorizontal: 6,
                  paddingVertical: 2,
                  borderRadius: 6,
                  backgroundColor: pillTone.bg,
                }}
              >
                <VendorMicroBadge provider={task.provider} isDark={isDark} />
                <Text
                  numberOfLines={1}
                  style={{ fontSize: typo.xs, fontWeight: "500", color: pillTone.fg }}
                >
                  {task.modelLabel ?? task.providerLabel}
                </Text>
                {task.thinking ? (
                  <Text style={{ fontSize: typo.xs, color: pillTone.muted }}>
                    · {task.thinking}
                  </Text>
                ) : null}
              </Pressable>
            );
          })() : null}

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
                flexDirection: "row",
                alignItems: "center",
                gap: 5,
                paddingHorizontal: 6,
                paddingVertical: 2,
                borderRadius: 6,
                backgroundColor: colors.surface2,
              }}
            >
              <View
                style={{
                  width: 28,
                  height: 3.5,
                  borderRadius: 99,
                  backgroundColor: colors.border,
                  overflow: "hidden",
                }}
              >
                <View
                  style={{
                    width: `${Math.max(4, Math.min(100, task.contextPercent))}%`,
                    height: "100%",
                    borderRadius: 99,
                    backgroundColor:
                      task.contextPercent >= 90
                        ? colors.statusDanger
                        : task.contextPercent >= 75
                          ? colors.statusWarning
                          : colors.accent,
                  }}
                />
              </View>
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
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: childrenExpanded }}
              onPress={(e) => {
                e.stopPropagation();
                setChildrenExpanded((prev) => !prev);
              }}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 3,
                paddingHorizontal: 5,
                paddingVertical: 2,
                borderRadius: 5,
                backgroundColor: childrenExpanded ? colors.accent : colors.surface2,
              }}
            >
              <Text
                style={{
                  fontSize: typo.xs,
                  fontWeight: "600",
                  color: childrenExpanded ? colors.accentForeground : colors.accent,
                }}
              >
                ↳ {task.childIds.length}
              </Text>
              <Icon
                name={childrenExpanded ? "ChevronUp" : "ChevronDown"}
                size={9.5}
                color={childrenExpanded ? colors.accentForeground : colors.accent}
              />
            </Pressable>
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

          {task.heartbeatCount > 0 ? (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 3,
                paddingHorizontal: 5,
                paddingVertical: 2,
                borderRadius: 5,
                backgroundColor: colors.surface0,
                borderWidth: 1,
                borderColor: colors.border,
              }}
            >
              <Icon name="Activity" size={9.5} color={colors.foregroundMuted} />
              <Text
                style={{
                  fontSize: typo.xs,
                  fontWeight: "500",
                  color: colors.foregroundMuted,
                  fontVariant: ["tabular-nums"],
                }}
              >
                {strings.badgeHeartbeat(task.heartbeatCount)}
              </Text>
            </View>
          ) : null}

          {task.status === "initializing" ? (
            <View
              style={{
                paddingHorizontal: 5,
                paddingVertical: 2,
                borderRadius: 5,
                backgroundColor: colors.surface2,
              }}
            >
              <Text style={{ fontSize: typo.xs, fontWeight: "600", color: colors.accent }}>
                {strings.statusInitializing}
              </Text>
            </View>
          ) : null}

          {task.status === "closed" && !task.archivedAt ? (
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
              <Text style={{ fontSize: typo.xs, fontWeight: "500", color: colors.foregroundMuted }}>
                {strings.statusClosed}
              </Text>
            </View>
          ) : null}

          {task.isArchiving ? (
            <View
              style={{
                paddingHorizontal: 5,
                paddingVertical: 2,
                borderRadius: 5,
                backgroundColor: colors.surface2,
              }}
            >
              <Text style={{ fontSize: typo.xs, fontWeight: "500", color: colors.foregroundMuted }}>
                {strings.badgeArchiving}
              </Text>
            </View>
          ) : null}

          {showLabels &&
            task.labels.slice(0, isFull ? 4 : 2).map((lbl) => (
              <Pressable
                key={lbl}
                accessibilityRole="button"
                onPress={(e) => {
                  e.stopPropagation();
                  onFilterLabel(lbl);
                }}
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
              </Pressable>
            ))}
        </View>
      ) : null}

      {/* Expandable Card Subtasks List: capped at 8 visible rows with pointer-transparent edge fades */}
      {childrenExpanded && task.childIds.length > 0 ? (
        <View
          style={{
            position: "relative",
            borderTopWidth: 1,
            borderTopColor: colors.border,
            paddingTop: 6,
            marginTop: 2,
          }}
        >
          <ScrollView
            nestedScrollEnabled
            scrollEventThrottle={32}
            onScroll={(ev) => {
              const { contentOffset, contentSize, layoutMeasurement } = ev.nativeEvent;
              setChildScrollTop(contentOffset.y);
              setChildScrollMax(Math.max(0, contentSize.height - layoutMeasurement.height));
            }}
            style={{ maxHeight: 216 }}
            contentContainerStyle={{ gap: 3 }}
          >
            {task.childIds.map((cid) => {
              const childMeta = relatedTaskMeta.get(cid);
              const isFailedReview = childMeta?.lane === "review" && childMeta?.hasError;
              return (
                <Pressable
                  key={cid}
                  accessibilityRole="button"
                  onPress={(e) => {
                    e.stopPropagation();
                    onSelectChild(cid);
                  }}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 6,
                    minHeight: 24,
                    paddingHorizontal: 6,
                    paddingVertical: 3,
                    borderRadius: 5,
                    backgroundColor: colors.surface0,
                  }}
                >
                  <View
                    style={{
                      width: 5.5,
                      height: 5.5,
                      borderRadius: 999,
                      backgroundColor: childMeta?.hasError
                        ? colors.statusDanger
                        : childMeta
                          ? laneAccentColor(childMeta.lane, colors)
                          : colors.foregroundMuted,
                    }}
                  />
                  <Text
                    numberOfLines={1}
                    style={{ flex: 1, fontSize: typo.xs, color: colors.foreground }}
                  >
                    {childMeta?.title ?? cid}
                  </Text>
                  {isFailedReview ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={(e) => {
                        e.stopPropagation();
                        onMarkChildRead(cid);
                      }}
                      style={{
                        paddingHorizontal: 5,
                        paddingVertical: 1,
                        borderRadius: 4,
                        backgroundColor: colors.surface2,
                      }}
                    >
                      <Text style={{ fontSize: 10, fontWeight: "600", color: colors.statusSuccess }}>
                        {strings.markChildRead}
                      </Text>
                    </Pressable>
                  ) : null}
                </Pressable>
              );
            })}
          </ScrollView>
          {task.childIds.length > 8 && childScrollTop > 4 ? (
            <View
              pointerEvents="none"
              style={[
                { position: "absolute", left: 0, right: 0, top: 6, height: 14 },
                Platform.OS === "web"
                  ? webStyle({
                      backgroundImage: `linear-gradient(to bottom, ${colors.surface1}, transparent)`,
                    })
                  : { backgroundColor: colors.surface1, opacity: 0.65 },
              ]}
            />
          ) : null}
          {task.childIds.length > 8 && (childScrollMax === 0 || childScrollTop < childScrollMax - 4) ? (
            <View
              pointerEvents="none"
              style={[
                { position: "absolute", left: 0, right: 0, bottom: 0, height: 14 },
                Platform.OS === "web"
                  ? webStyle({
                      backgroundImage: `linear-gradient(to top, ${colors.surface1}, transparent)`,
                    })
                  : { backgroundColor: colors.surface1, opacity: 0.65 },
              ]}
            />
          ) : null}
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
  quickHitKey: "1" | "2" | "3" | null;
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
  onStopBackgroundWork: (task: BoardTaskItem) => void;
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
  onFilterLabel: (label: string) => void;
  relatedTaskMeta: ReadonlyMap<string, RelatedTaskMeta>;
  onSelectChild: (childId: string) => void;
  onMarkChildRead: (childId: string) => void;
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
  quickHitKey,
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
  onStopBackgroundWork,
  onMarkRead,
  onMarkUnread,
  onArchive,
  onUnarchive,
  onPermission,
  onCopyText,
  onFilterProject,
  onFilterLabel,
  relatedTaskMeta,
  onSelectChild,
  onMarkChildRead,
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
            {...(Platform.OS === "web"
              ? ({ dataSet: { ptbLane: lane } } as Record<string, unknown>)
              : {})}
            style={[
              getOpticalLaneStyle(c, isDark),
              {
                width: colWidth,
                overflow: "hidden",
                flexDirection: "column",
              },
            ]}
          >
            {/* Lane Header with subtle top accent strip */}
            <Pressable
              accessibilityRole="button"
              onPress={() => onToggleLaneCollapsed(lane)}
              style={[
                {
                  position: "relative",
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  paddingHorizontal: 11,
                  paddingVertical: 9.5,
                  borderBottomWidth: 1,
                  borderBottomColor: c.border,
                  backgroundColor: c.surface1,
                },
                webStyle({ cursor: "pointer" }),
              ]}
            >
              <View
                pointerEvents="none"
                style={{
                  position: "absolute",
                  left: 12,
                  right: 12,
                  top: 0,
                  height: 2,
                  borderBottomLeftRadius: 3,
                  borderBottomRightRadius: 3,
                  backgroundColor: dotColor,
                  opacity: lane === "done" || lane === "archived" ? 0.35 : 0.85,
                }}
              />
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
                  <OdometerNumber
                    value={list.length}
                    style={{
                      fontSize: typo.meta,
                      fontWeight: "600",
                      color: c.foregroundMuted,
                      fontVariant: ["tabular-nums"],
                    }}
                  />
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
                    quickHitKey={quickApproveTargetId === task.id ? quickHitKey : null}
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
                    onStopBackgroundWork={onStopBackgroundWork}
                    onMarkRead={onMarkRead}
                    onMarkUnread={onMarkUnread}
                    onArchive={onArchive}
                    onUnarchive={onUnarchive}
                    onPermission={onPermission}
                    onCopyText={onCopyText}
                    onFilterProject={onFilterProject}
                    onFilterLabel={onFilterLabel}
                    relatedTaskMeta={relatedTaskMeta}
                    onSelectChild={onSelectChild}
                    onMarkChildRead={onMarkChildRead}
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
  agentId,
  loading,
  data,
  error,
  onRetry,
  strings,
  colors: c,
  typo,
}: {
  agentId: string;
  loading: boolean;
  data: AgentDetailOutput | null;
  error: string | null;
  onRetry?: () => void;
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
        borderColor: error && !data ? c.statusDanger : c.border,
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
              <FoldableMessage
                resetKey={`${agentId}:fp:${data.firstPrompt.slice(0, 64)}:${data.firstPrompt.length}`}
                fadeBg={c.surface0}
                colors={c}
                strings={strings}
              >
                <Text style={{ fontSize: typo.body, lineHeight: typo.lineHeightBody, color: c.foreground }}>
                  {data.firstPrompt}
                </Text>
              </FoldableMessage>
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
              <FoldableMessage
                resetKey={`${agentId}:lp:${data.lastPrompt.slice(0, 64)}:${data.lastPrompt.length}`}
                fadeBg={c.surface0}
                colors={c}
                strings={strings}
              >
                <Text style={{ fontSize: typo.body, lineHeight: typo.lineHeightBody, color: c.foreground }}>
                  {data.lastPrompt}
                </Text>
              </FoldableMessage>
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
              <FoldableMessage
                resetKey={`${agentId}:lr:${data.lastReply.slice(0, 64)}:${data.lastReply.length}`}
                fadeBg={c.surface0}
                colors={c}
                strings={strings}
              >
                <Markdown>{data.lastReply}</Markdown>
              </FoldableMessage>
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
      ) : error ? (
        <View style={{ gap: 8 }}>
          <Text style={{ fontSize: typo.sm, color: c.statusDanger }}>
            {strings.detailsLoadFailed(error)}
          </Text>
          {onRetry ? (
            <View style={{ flexDirection: "row" }}>
              <Pressable
                accessibilityRole="button"
                onPress={onRetry}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 4,
                  paddingHorizontal: 8,
                  paddingVertical: 4,
                  borderRadius: 6,
                  borderWidth: 1,
                  borderColor: c.border,
                  backgroundColor: c.surface1,
                }}
              >
                <Icon name="RefreshCw" size={11} color={c.foreground} />
                <Text style={{ fontSize: typo.meta, fontWeight: "600", color: c.foreground }}>
                  {strings.actionRetry}
                </Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      ) : (
        <Text style={{ fontSize: typo.sm, color: c.foregroundMuted }}>{strings.detailsNoMessages}</Text>
      )}
    </View>
  );
});

interface DetailsPanelBodyProps {
  hostId: string;
  boardVisible: boolean;
  inspectorTab: "overview" | "chat";
  onChangeInspectorTab: (tab: "overview" | "chat") => void;
  selectedTask: BoardTaskItem | null;
  detailLoading: boolean;
  detailData: AgentDetailOutput | null;
  detailError: string | null;
  onRetryDetail: (agentId: string) => void;
  selectedBusy: boolean;
  showKeycaps: boolean;
  quickHitKey: "1" | "2" | "3" | null;
  quickApproveTargetTaskId: string | null;
  quickApproveTargetPermId: string | null;
  taskById: ReadonlyMap<string, BoardTaskItem>;
  relatedTaskMeta: ReadonlyMap<string, RelatedTaskMeta>;
  visibleLanes: readonly TaskLane[];
  counts: LaneCounts;
  projects: readonly { id: string; name: string }[];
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
  onStopBackgroundWork: (task: BoardTaskItem) => void;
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
  onSelectOrOpenAgent: (agentId: string, serverId?: string | null) => void;
  onToggleProjectFilter: (projectId: string, currentlyActive: boolean) => void;
  onToggleProviderFilter: (providerId: string, currentlyActive: boolean) => void;
  onFilterLabel: (label: string) => void;
  onMarkChildRead: (childId: string) => void;
}

const DetailsPanelBody = memo(function DetailsPanelBody({
  hostId,
  boardVisible,
  inspectorTab,
  onChangeInspectorTab,
  selectedTask,
  detailLoading,
  detailData,
  detailError,
  onRetryDetail,
  selectedBusy,
  showKeycaps,
  quickHitKey,
  quickApproveTargetTaskId,
  quickApproveTargetPermId,
  taskById,
  relatedTaskMeta,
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
  onStopBackgroundWork,
  onMarkRead,
  onMarkUnread,
  onArchive,
  onUnarchive,
  onPermission,
  onCopyText,
  onSelectOrOpenAgent,
  onToggleProjectFilter,
  onToggleProviderFilter,
  onFilterLabel,
  onMarkChildRead,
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
              style={[
                getOpticalCardStyle(c, isDark, { radius: 10 }),
                {
                  minWidth: 96,
                  flex: 1,
                  padding: 9.5,
                  gap: 4,
                },
                webStyle({ cursor: "default" }),
              ]}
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
                    icon={active ? "FolderOpen" : "Folder"}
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
                    leading={<VendorMicroBadge provider={p.id} isDark={isDark} />}
                    typo={typo}
                  />
                );
              })}
            </View>
          </View>
        ) : null}

        {/* Shortcuts Card */}
        <View
          style={[
            getOpticalCardStyle(c, isDark, { radius: 11 }),
            {
              padding: 11,
              gap: 7,
            },
            webStyle({ cursor: "default" }),
          ]}
        >
          <Text style={{ fontSize: typo.sm, fontWeight: "700", color: c.foregroundMuted }}>
            {strings.detailsShortcutsTitle}
          </Text>
          {typeof Shortcut === "function" ? (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
              }}
            >
              <Text style={{ fontSize: typo.sm, color: c.foregroundMuted }}>
                {strings.detailsShortcutOpenBoard}
              </Text>
              <Shortcut action="open-tasks-board" />
            </View>
          ) : null}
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
              <View style={getOpticalKeycapStyle(c, isDark)}>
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
  const selectedIsActivelyRunning = selectedTask.lane === "running" && !selectedIsWaitingBg;
  const selectedCanStopBgWork = selectedIsWaitingBg && selectedTask.backgroundWorkCount > 0;
  const selectedWaitTint = getWaitingBgTint(isDark);
  const supportsLiveChat = typeof AgentChat === "function";
  const showLiveChat = supportsLiveChat && inspectorTab === "chat" && boardVisible;

  return (
    <View style={{ flex: 1, minHeight: 0 }}>
      {/* Selected Header (always anchored above Overview or Live Chat) */}
      <View
        style={{
          flexShrink: 0,
          paddingHorizontal: 14,
          paddingTop: 14,
          paddingBottom: 10,
          gap: 8,
          borderBottomWidth: 1,
          borderBottomColor: c.border,
        }}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 1 }}>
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
                    backgroundColor: isTaskError(selectedTask)
                      ? c.statusDanger
                      : laneAccentColor(selectedTask.lane, c),
                  }}
                />
                <Text style={{ fontSize: typo.sm, fontWeight: "600", color: c.foreground }}>
                  {formatStatusBadgeLabel(selectedTask, strings)}
                </Text>
                {selectedIsActivelyRunning ? (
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

            {selectedTask.isPinned ? (
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  paddingHorizontal: 5,
                  paddingVertical: 2.5,
                  borderRadius: 999,
                  backgroundColor: c.surface0,
                  borderWidth: 1,
                  borderColor: c.border,
                }}
              >
                <Icon name="Pin" size={10.5} color={c.foregroundMuted} />
              </View>
            ) : null}

            {selectedTask.isArchiving ? (
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  paddingHorizontal: 6,
                  paddingVertical: 2.5,
                  borderRadius: 999,
                  backgroundColor: c.surface2,
                }}
              >
                <Text style={{ fontSize: typo.xs, fontWeight: "500", color: c.foregroundMuted }}>
                  {strings.badgeArchiving}
                </Text>
              </View>
            ) : null}

            {selectedTask.heartbeatCount > 0 ? (
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 3.5,
                  paddingHorizontal: 6,
                  paddingVertical: 2.5,
                  borderRadius: 999,
                  backgroundColor: c.surface0,
                  borderWidth: 1,
                  borderColor: c.border,
                }}
              >
                <Icon name="Activity" size={10.5} color={c.foregroundMuted} />
                <Text
                  style={{
                    fontSize: typo.xs,
                    fontWeight: "500",
                    color: c.foregroundMuted,
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  {strings.badgeHeartbeat(selectedTask.heartbeatCount)}
                </Text>
              </View>
            ) : null}
          </View>

          <Pressable accessibilityRole="button" onPress={onCloseDetails} style={{ padding: 4 }}>
            <Icon name="X" size={14} color={c.foregroundMuted} />
          </Pressable>
        </View>

        <Text
          numberOfLines={2}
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

          {selectedIsActivelyRunning ? (
            <PillToggle
              label={strings.actionStop}
              onPress={() => onStop(selectedTask)}
              colors={c}
              icon="Square"
              typo={typo}
            />
          ) : null}
          {selectedCanStopBgWork ? (
            <PillToggle
              label={strings.actionStopBgWork}
              onPress={() => onStopBackgroundWork(selectedTask)}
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
          ) : selectedTask.isArchiving ? (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 5,
                height: typo.controlHeight,
                paddingHorizontal: 9,
                borderRadius: 7,
                borderWidth: 1,
                borderColor: c.border,
                backgroundColor: c.surface1,
                opacity: 0.6,
              }}
            >
              <Icon name="Archive" size={12.5} color={c.foregroundMuted} />
              <Text style={{ fontSize: typo.sm, fontWeight: "500", color: c.foregroundMuted }}>
                {strings.badgeArchiving}
              </Text>
            </View>
          ) : (
            <PillToggle
              label={strings.actionArchive}
              onPress={() => onArchive(selectedTask)}
              colors={c}
              icon="Archive"
              typo={typo}
            />
          )}
        </View>

        {/* Overview | Live Chat segmented toggle */}
        {supportsLiveChat ? (
          <View
            style={{
              flexDirection: "row",
              gap: 4,
              padding: 3,
              borderRadius: 8,
              backgroundColor: c.surface0,
              borderWidth: 1,
              borderColor: c.border,
            }}
          >
            {(
              [
                ["overview", strings.detailsTabOverview, "FileText"],
                ["chat", strings.detailsTabLiveChat, "MessageSquare"],
              ] as const
            ).map(([tabKey, tabLabel, tabIcon]) => {
              const active = inspectorTab === tabKey;
              return (
                <Pressable
                  key={tabKey}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  onPress={() => onChangeInspectorTab(tabKey)}
                  style={{
                    flex: 1,
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 5,
                    paddingVertical: 5,
                    paddingHorizontal: 8,
                    borderRadius: 6,
                    backgroundColor: active ? c.surface2 : "transparent",
                  }}
                >
                  <Icon
                    name={tabIcon}
                    size={12}
                    color={active ? c.accent : c.foregroundMuted}
                  />
                  <Text
                    numberOfLines={1}
                    style={{
                      fontSize: typo.sm,
                      fontWeight: active ? "600" : "500",
                      color: active ? c.foreground : c.foregroundMuted,
                    }}
                  >
                    {tabLabel}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}
      </View>

      {showLiveChat ? (
        <View
          {...(Platform.OS === "web"
            ? ({ dataSet: { ptbChatEmbed: "1" } } as Record<string, unknown>)
            : {})}
          style={{ flex: 1, minHeight: 0, backgroundColor: c.surface0 }}
        >
          {/* Preview facts bar above embedded <AgentChat>: clarifies read-only preview & back shortcut */}
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 6,
              paddingHorizontal: 10,
              paddingVertical: 6,
              borderBottomWidth: 1,
              borderBottomColor: c.border,
              backgroundColor: c.surface1,
            }}
          >
            <Pressable
              accessibilityRole="button"
              onPress={() => onChangeInspectorTab("overview")}
              style={{
                paddingHorizontal: 6,
                paddingVertical: 2,
                borderRadius: 5,
                backgroundColor: c.surface2,
              }}
            >
              <Text style={{ fontSize: typo.xs, fontWeight: "600", color: c.accent }}>
                {strings.previewBackToOverview}
              </Text>
            </Pressable>
            <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
              {selectedTask.modelLabel ? (
                <Text numberOfLines={1} style={{ fontSize: typo.xs, fontWeight: "500", color: c.foreground }}>
                  {selectedTask.modelLabel}
                  {selectedTask.thinking ? ` · ${selectedTask.thinking}` : ""}
                </Text>
              ) : null}
              {selectedTask.contextPercent !== null ? (
                <Text
                  style={{
                    fontSize: typo.xs,
                    color: c.foregroundMuted,
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  {selectedTask.contextPercent}%
                </Text>
              ) : null}
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 3,
                  paddingHorizontal: 5,
                  paddingVertical: 1.5,
                  borderRadius: 4,
                  backgroundColor: c.surface0,
                  borderWidth: 1,
                  borderColor: c.border,
                }}
              >
                <Icon name="Info" size={10} color={c.foregroundMuted} />
                <Text style={{ fontSize: 10.5, color: c.foregroundMuted }}>
                  {strings.previewChatHint}
                </Text>
              </View>
            </View>
          </View>
          <AgentChat
            key={selectedTask.id}
            agentId={selectedTask.id}
            hostId={hostId}
            composer={false}
          />
        </View>
      ) : (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 14, gap: 14 }}>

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
                        {...(Platform.OS === "web"
                          ? ({ dataSet: { ptbPermBtn: "1" } } as Record<string, unknown>)
                          : {})}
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
                          <KeycapBadge
                            label="1"
                            tone="primary"
                            emphasized
                            hit={quickHitKey === "1"}
                            colors={c}
                          />
                        ) : null}
                        <Text
                          style={{ fontSize: 11.5, fontWeight: "600", color: c.accentForeground }}
                        >
                          {choices.once.label}
                        </Text>
                      </Pressable>
                      {allowInspectorSession && choices.session ? (
                        <Pressable
                          {...(Platform.OS === "web"
                            ? ({ dataSet: { ptbPermBtn: "1" } } as Record<string, unknown>)
                            : {})}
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
                            <KeycapBadge
                              label="2"
                              tone="secondary"
                              emphasized
                              hit={quickHitKey === "2"}
                              colors={c}
                            />
                          ) : null}
                          <Text style={{ fontSize: 11.5, fontWeight: "600", color: c.foreground }}>
                            {choices.session.label}
                          </Text>
                        </Pressable>
                      ) : null}
                      <Pressable
                        {...(Platform.OS === "web"
                          ? ({ dataSet: { ptbPermBtn: "1" } } as Record<string, unknown>)
                          : {})}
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
                          <KeycapBadge
                            label="3"
                            tone="danger"
                            emphasized
                            hit={quickHitKey === "3"}
                            colors={c}
                          />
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
        {/* Project Row */}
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
            {selectedTask.projectName ? (
              <Icon name="Folder" size={12.5} color={c.foregroundMuted} />
            ) : null}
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

        {/* Created timestamp */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "flex-start",
            justifyContent: "space-between",
            gap: 10,
          }}
        >
          <Text style={{ fontSize: typo.sm, color: c.foregroundMuted, width: 70 }}>
            {strings.detailsCreated}
          </Text>
          <View style={{ flex: 1 }}>
            <ElapsedBadge
              isRunning={false}
              startedAt={null}
              lastActivityAt={selectedTask.createdAt}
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

        {/* Workspace Labels */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "flex-start",
            justifyContent: "space-between",
            gap: 10,
          }}
        >
          <Text style={{ fontSize: typo.sm, color: c.foregroundMuted, width: 70 }}>
            {strings.detailsLabels}
          </Text>
          {selectedTask.labels.length > 0 ? (
            <View
              style={{
                flex: 1,
                flexDirection: "row",
                flexWrap: "wrap",
                justifyContent: "flex-end",
                gap: 4,
              }}
            >
              {selectedTask.labels.map((lbl) => {
                const active = filters.label === lbl;
                return (
                  <Pressable
                    key={lbl}
                    accessibilityRole="button"
                    onPress={() => onFilterLabel(lbl)}
                    style={{
                      paddingHorizontal: 6,
                      paddingVertical: 2,
                      borderRadius: 999,
                      backgroundColor: active ? c.accent : c.surface2,
                    }}
                  >
                    <Text
                      numberOfLines={1}
                      style={{
                        fontSize: typo.xs,
                        fontWeight: active ? "600" : "500",
                        color: active ? c.accentForeground : c.foregroundMuted,
                      }}
                    >
                      {lbl}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ) : (
            <Text style={{ flex: 1, fontSize: typo.sm, fontWeight: "500", color: c.foreground, textAlign: "right" }}>
              —
            </Text>
          )}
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
              onPress={() =>
                onSelectOrOpenAgent(selectedTask.parentAgentId!, selectedTask.parentServerId)
              }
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
                {relatedTaskMeta.get(selectedTask.parentAgentId)?.title ??
                  taskById.get(selectedTask.parentAgentId)?.title ??
                  selectedTask.parentAgentId}
              </Text>
            </Pressable>
          ) : null}

          {selectedTask.childIds.map((cid) => {
            const childMeta = relatedTaskMeta.get(cid);
            const childTask = taskById.get(cid);
            const childLane = childMeta?.lane ?? childTask?.lane;
            const childError = childMeta?.hasError ?? Boolean(childTask?.lastError || childTask?.status === "error");
            const showChildMarkRead = childLane === "review" && childError;
            return (
              <Pressable
                key={cid}
                onPress={() => onSelectOrOpenAgent(cid, hostId)}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  padding: 7,
                  borderRadius: 6,
                  backgroundColor: c.surface1,
                  borderWidth: 1,
                  borderColor: childError ? c.statusDanger : c.border,
                }}
              >
                <View
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: 999,
                    backgroundColor: childError
                      ? c.statusDanger
                      : childLane
                        ? laneAccentColor(childLane, c)
                        : c.foregroundMuted,
                  }}
                />
                <Text numberOfLines={1} style={{ flex: 1, fontSize: 12, color: c.foreground }}>
                  ↳ {childMeta?.title ?? childTask?.title ?? cid}
                </Text>
                {showChildMarkRead ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={(e) => {
                      e.stopPropagation();
                      onMarkChildRead(cid);
                    }}
                    style={{
                      paddingHorizontal: 6,
                      paddingVertical: 2,
                      borderRadius: 5,
                      backgroundColor: c.surface2,
                      borderWidth: 1,
                      borderColor: c.border,
                    }}
                  >
                    <Text style={{ fontSize: 10.5, fontWeight: "600", color: c.statusSuccess }}>
                      {strings.markChildRead}
                    </Text>
                  </Pressable>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      ) : null}

      {/* Conversation Excerpts (memoized separately so Markdown never re-parses needlessly) */}
      <ConversationExcerpts
        agentId={selectedTask.id}
        loading={detailLoading}
        data={detailData}
        error={detailError}
        onRetry={() => onRetryDetail(selectedTask.id)}
        strings={strings}
        colors={c}
        typo={typo}
      />
        </ScrollView>
      )}
    </View>
  );
});

export function createTasksBoardScreen(
  client: PluginClientContext,
  store: TasksBoardStore,
) {
  return function TasksBoardScreen({ theme, host, navigation, layout, params }: PluginScreenProps) {
    const snap = useTasksBoardSnapshot(store);
    const nativeToast = useToast();
    const themeRef = useRef(theme);
    themeRef.current = theme;
    const toast = useMemo<ToastApi>(
      () => ({
        show(message, options) {
          if (
            showBoardCenterToast(message, {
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
          if (showBoardCenterToast(message, { variant: "error", theme: themeRef.current })) {
            return;
          }
          nativeToast.error(message);
        },
      }),
      [nativeToast],
    );
    const strings = store.getStrings();
    const isZh = store.getLocale() === "zh";
    const c = theme.colors;
    const s = snap.settings;
    const typo = useMemo(
      () => resolveBoardTypography(theme.fontSize),
      [theme.fontSize?.sm, theme.fontSize?.base, theme.fontSize?.lg],
    );
    const isDark = useMemo(() => isDarkSurface(c.surface0), [c.surface0]);

    const searchInputRef = useRef<RNTextInput | null>(null);
    const resizeCleanupRef = useRef<(() => void) | null>(null);
    const [focusedTaskId, setFocusedTaskId] = useState<string | null>(null);
    const [pendingArchiveTask, setPendingArchiveTask] = useState<BoardTaskItem | null>(null);
    const [quickHitKey, setQuickHitKey] = useState<"1" | "2" | "3" | null>(null);
    const quickHitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const flashQuickHitKey = useCallback((key: "1" | "2" | "3") => {
      setQuickHitKey(key);
      if (quickHitTimerRef.current !== null) {
        clearTimeout(quickHitTimerRef.current);
      }
      quickHitTimerRef.current = setTimeout(() => {
        quickHitTimerRef.current = null;
        setQuickHitKey(null);
      }, 240);
    }, []);
    useEffect(() => {
      return () => {
        if (quickHitTimerRef.current !== null) {
          clearTimeout(quickHitTimerRef.current);
          quickHitTimerRef.current = null;
        }
      };
    }, []);
    const [boardVisible, setBoardVisible] = useState(() => Platform.OS !== "web" || isBoardRootVisible());
    const [inspectorTab, setInspectorTab] = useState<"overview" | "chat">("overview");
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
      setBoardVisible(initiallyVisible);
      setBoardTickVisible(initiallyVisible);
      store.setBoardShortcutActive(true);
      store.setBoardActive(true, detailsVisible && inspectorTab === "overview", initiallyVisible);
      const unsubVisibility = observeBoardVisibility(
        () => {
          store.notifyBoardVisible();
        },
        (visible) => {
          setBoardVisible(visible);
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
      if (!snap.selectedTaskId || !detailsVisible) {
        setInspectorTab("overview");
      }
    }, [snap.selectedTaskId, detailsVisible]);

    useEffect(() => {
      setBoardEscapeGuard("archive-modal", Boolean(pendingArchiveTask));
      return () => {
        setBoardEscapeGuard("archive-modal", false);
      };
    }, [pendingArchiveTask]);

    useEffect(() => {
      store.setDetailsVisible(detailsVisible && inspectorTab === "overview");
    }, [detailsVisible, inspectorTab]);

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
          navigation.openAgent({ agentId: task.id, serverId: host.id });
        } else if (task.workspaceId && navigation?.openWorkspace) {
          navigation.openWorkspace({ workspaceId: task.workspaceId, serverId: host.id });
        }
      },
      [navigation, host.id],
    );

    const handleSelectTask = useCallback((taskId: string) => {
      setFocusedTaskId(taskId);
      store.selectTask(taskId);
    }, []);

    const handleFilterProject = useCallback((projectId: string) => {
      store.setFilters({ projectId });
    }, []);

    const handleFilterLabel = useCallback((label: string) => {
      const current = store.getSnapshot().filters.label;
      store.setFilters({ label: current === label ? "" : label });
    }, []);

    const handleCopy = useCallback(
      (value: string, label: string) => {
        void (async () => {
          let ok = false;
          try {
            await copyText(value);
            ok = true;
          } catch {
            ok = await copyTextSafe(value);
          }
          if (ok) {
            toast.show(store.getStrings().toastCopied(label), {
              variant: "success",
              durationMs: 1600,
            });
          }
        })();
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

    const handleStopBackgroundWork = useCallback(
      (task: BoardTaskItem) => {
        void store.stopBackgroundWork(task.id).then((res) => {
          const curStrings = store.getStrings();
          if (res.ok) {
            toast.show(curStrings.toastBgWorkStopped(res.stopped), {
              variant: "info",
              durationMs: 1800,
            });
          } else {
            toast.error(curStrings.toastBgWorkStopFailed(res.error ?? "Unknown error"));
          }
        });
      },
      [toast],
    );

    const handleMarkChildRead = useCallback(
      (childId: string) => {
        void store.setReadMark(childId, "read").then((res) => {
          const curStrings = store.getStrings();
          if (res.ok) {
            toast.show(curStrings.toastMarkedRead, { variant: "success", durationMs: 1400 });
          } else {
            toast.error(curStrings.toastActionFailed(res.error ?? "Unknown error"));
          }
        });
      },
      [toast],
    );

    const handleSelectChildFromCard = useCallback(
      (childId: string) => {
        const existing = taskByIdRef.current.get(childId);
        if (existing) {
          setFocusedTaskId(existing.id);
          store.selectTask(existing.id);
        } else if (navigation?.openAgent) {
          navigation.openAgent({ agentId: childId, serverId: host.id });
        }
      },
      [navigation, host.id],
    );

    // Honor `params.lane` when jumping directly to a specific lane from Sidebar Overview.
    const requestedLaneParam = typeof params?.lane === "string" ? params.lane : null;
    const lastHandledLaneParamRef = useRef<string | null>(null);
    useEffect(() => {
      if (!requestedLaneParam) {
        lastHandledLaneParamRef.current = null;
        return;
      }
      if (requestedLaneParam === lastHandledLaneParamRef.current) return;
      if (!(ALL_LANES as readonly string[]).includes(requestedLaneParam)) return;
      const lane = requestedLaneParam as TaskLane;
      if (lane === "archived" && !s.showArchived) {
        store.patchSettings({ showArchived: true });
        return;
      }
      if (s.collapsedLanes.includes(lane)) {
        store.patchSettings({
          collapsedLanes: s.collapsedLanes.filter((l) => l !== lane),
        });
      }
      if (snap.loading) {
        return;
      }
      lastHandledLaneParamRef.current = lane;
      scrollBoardLaneIntoView(lane);
      const firstInLane = tasksByLane[lane]?.[0];
      if (firstInLane) {
        setFocusedTaskId(firstInLane.id);
        store.selectTask(firstInLane.id, { debounceDetailMs: 80 });
      }
    }, [requestedLaneParam, snap.loading, s.showArchived, s.collapsedLanes, tasksByLane]);

    const handleRetryDetail = useCallback((agentId: string) => {
      void store.loadAgentDetail(agentId);
    }, []);

    const executeArchive = useCallback(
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

    const handleArchive = useCallback(
      (task: BoardTaskItem) => {
        // Align with Paseo v0.21.4+ (#13043): warn before archiving a running agent or one
        // waiting on background work / subagents whose turn cannot be resumed.
        const isActivelyRunningTask =
          task.status === "running" ||
          task.status === "initializing" ||
          task.waitingCount > 0 ||
          (task.isWaitingBackground && task.backgroundWorkCount > 0);
        if (isActivelyRunningTask) {
          setPendingArchiveTask(task);
          return;
        }
        executeArchive(task);
      },
      [executeArchive],
    );

    const handleUnarchive = useCallback(
      (task: BoardTaskItem) => {
        void store.unarchiveAgent(task.id).then((res) => {
          const curStrings = store.getStrings();
          if (res.ok) {
            if (res.workspaceArchived) {
              toast.show(curStrings.toastUnarchivedWorkspaceArchived, {
                variant: "info",
                durationMs: 4200,
              });
            } else {
              toast.show(curStrings.toastUnarchived, { variant: "success", durationMs: 1800 });
            }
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
      (agentId: string, targetServerId?: string | null) => {
        const existing = taskByIdRef.current.get(agentId);
        if (existing) {
          setFocusedTaskId(existing.id);
          store.selectTask(existing.id);
        } else if (navigation?.openAgent) {
          navigation.openAgent({ agentId, serverId: targetServerId || host.id });
        }
      },
      [navigation, host.id],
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
      pendingArchiveTask,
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
      pendingArchiveTask,
      openTaskInPaseo,
      handlePermission,
      handleMarkRead,
      handleMarkUnread,
    };

    const moveVerticalRef = useRef<(delta: -1 | 1) => void>(() => undefined);
    const moveHorizontalRef = useRef<(delta: -1 | 1) => void>(() => undefined);
    const isLiveChatVisible = detailsVisible && inspectorTab === "chat";
    const isLiveChatVisibleRef = useRef(isLiveChatVisible);
    isLiveChatVisibleRef.current = isLiveChatVisible;

    // Scoped Paseo keybindings (H/J/K/L) active only while the board is visible and outside modals/live chat.
    const boardNavScope = useActionScope(TASKS_NAV_SCOPE, {
      active: boardVisible && !pendingArchiveTask && !isLiveChatVisible,
    });
    useActionHandler(
      TASKS_NAV_ACTIONS.prevLane,
      () => {
        if (hasVisibleBoardOverlay()) return { handled: false };
        moveHorizontalRef.current(-1);
      },
      { scope: boardNavScope },
    );
    useActionHandler(
      TASKS_NAV_ACTIONS.nextLane,
      () => {
        if (hasVisibleBoardOverlay()) return { handled: false };
        moveHorizontalRef.current(1);
      },
      { scope: boardNavScope },
    );
    useActionHandler(
      TASKS_NAV_ACTIONS.nextCard,
      () => {
        if (hasVisibleBoardOverlay()) return { handled: false };
        moveVerticalRef.current(1);
      },
      { scope: boardNavScope },
    );
    useActionHandler(
      TASKS_NAV_ACTIONS.prevCard,
      () => {
        if (hasVisibleBoardOverlay()) return { handled: false };
        moveVerticalRef.current(-1);
      },
      { scope: boardNavScope },
    );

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

      const moveVertical = (delta: -1 | 1) => {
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
      };

      const moveHorizontal = (delta: -1 | 1) => {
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
      };

      moveVerticalRef.current = moveVertical;
      moveHorizontalRef.current = moveHorizontal;

      return registerBoardKeyNav({
        hostOwnsVimMove: typeof useActionScope === "function" && typeof useActionHandler === "function",
        onBackFromChat() {
          if (isLiveChatVisibleRef.current) {
            setInspectorTab("overview");
            return true;
          }
          return false;
        },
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
          flashQuickHitKey(choice === "once" ? "1" : choice === "session" ? "2" : "3");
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
          flashQuickHitKey("3");
          cur.handlePermission(task, perm, "deny");
          return true;
        },
        onMoveVertical: moveVertical,
        onMoveHorizontal: moveHorizontal,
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
          if (cur.pendingArchiveTask) {
            setPendingArchiveTask(null);
            return true;
          }
          if (isLiveChatVisibleRef.current) {
            setInspectorTab("overview");
            return true;
          }
          if (cur.query) {
            store.setFilters({ query: "" });
            return true;
          }
          if (cur.selectedTaskId) {
            store.selectTask(null);
            setFocusedTaskId(null);
            return true;
          }
          return false;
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

    const labelCycleOptions = useMemo(
      () => [
        { value: "", label: strings.allLabels },
        ...snap.allLabels.map((lbl) => ({ value: lbl, label: lbl })),
      ],
      [snap.allLabels, strings.allLabels],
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
            style={[
              getOpticalCardStyle(c, isDark, { radius: 9 }),
              {
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                minWidth: 210,
                flex: 1,
                maxWidth: 320,
                height: typo.controlHeight + 2,
                paddingHorizontal: 10,
              },
              webStyle({ cursor: "text" }),
            ]}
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
                prefixIcon={snap.filters.projectId ? "FolderOpen" : "Folder"}
                typo={typo}
              />
            ) : null}
            {snap.allLabels.length > 0 ? (
              <CycleButton
                value={snap.filters.label}
                options={labelCycleOptions}
                onChange={(label) => store.setFilters({ label })}
                colors={c}
                prefixIcon="Tag"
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
              <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 5 }}>
                {snap.filters.provider ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => store.setFilters({ provider: "" })}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 4,
                      height: typo.controlHeight,
                      paddingHorizontal: 8,
                      borderRadius: 7,
                      backgroundColor: c.surface2,
                      borderWidth: 1,
                      borderColor: c.accent,
                    }}
                  >
                    <Icon name="Cpu" size={11} color={c.accent} />
                    <Text style={{ fontSize: typo.meta, fontWeight: "600", color: c.foreground }}>
                      {snap.providers.find((p) => p.id === snap.filters.provider)?.label ??
                        snap.filters.provider}
                    </Text>
                    <Icon name="X" size={11} color={c.foregroundMuted} />
                  </Pressable>
                ) : null}
                {snap.filters.projectId ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => store.setFilters({ projectId: "" })}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 4,
                      height: typo.controlHeight,
                      paddingHorizontal: 8,
                      borderRadius: 7,
                      backgroundColor: c.surface2,
                      borderWidth: 1,
                      borderColor: c.accent,
                    }}
                  >
                    <Icon name="FolderOpen" size={11} color={c.accent} />
                    <Text style={{ fontSize: typo.meta, fontWeight: "600", color: c.foreground }}>
                      {snap.projects.find((p) => p.id === snap.filters.projectId)?.name ??
                        snap.filters.projectId}
                    </Text>
                    <Icon name="X" size={11} color={c.foregroundMuted} />
                  </Pressable>
                ) : null}
                {snap.filters.label ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => store.setFilters({ label: "" })}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 4,
                      height: typo.controlHeight,
                      paddingHorizontal: 8,
                      borderRadius: 7,
                      backgroundColor: c.surface2,
                      borderWidth: 1,
                      borderColor: c.accent,
                    }}
                  >
                    <Icon name="Tag" size={11} color={c.accent} />
                    <Text style={{ fontSize: typo.meta, fontWeight: "600", color: c.foreground }}>
                      {snap.filters.label}
                    </Text>
                    <Icon name="X" size={11} color={c.foregroundMuted} />
                  </Pressable>
                ) : null}
                <PillToggle
                  label={strings.clearFilters}
                  onPress={() => store.clearFilters()}
                  colors={c}
                  icon="X"
                  typo={typo}
                />
              </View>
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
              style={[
                getOpticalChipStyle(c, isDark, false),
                {
                  width: typo.controlHeight,
                  height: typo.controlHeight,
                  alignItems: "center",
                  justifyContent: "center",
                },
              ]}
            >
              <Icon name="RefreshCw" size={13} color={c.foregroundMuted} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={strings.settings}
              onPress={() => client.openSettings(TASKS_SETTINGS_ID)}
              style={[
                getOpticalChipStyle(c, isDark, false),
                {
                  width: typo.controlHeight,
                  height: typo.controlHeight,
                  alignItems: "center",
                  justifyContent: "center",
                },
              ]}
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
              quickHitKey={quickHitKey}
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
              onStopBackgroundWork={handleStopBackgroundWork}
              onMarkRead={handleMarkRead}
              onMarkUnread={handleMarkUnread}
              onArchive={handleArchive}
              onUnarchive={handleUnarchive}
              onPermission={handlePermission}
              onCopyText={handleCopy}
              onFilterProject={handleFilterProject}
              onFilterLabel={handleFilterLabel}
              relatedTaskMeta={snap.relatedTaskMeta}
              onSelectChild={handleSelectChildFromCard}
              onMarkChildRead={handleMarkChildRead}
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
                              640,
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
                    hostId={host.id}
                    boardVisible={boardVisible}
                    inspectorTab={inspectorTab}
                    onChangeInspectorTab={setInspectorTab}
                    selectedTask={selectedTask}
                    detailLoading={snap.detailState.loading}
                    detailData={snap.detailState.data}
                    detailError={snap.detailState.error}
                    onRetryDetail={handleRetryDetail}
                    selectedBusy={selectedTask ? snap.busyAgentIds.has(selectedTask.id) : false}
                    showKeycaps={showKeycaps}
                    quickHitKey={quickHitKey}
                    quickApproveTargetTaskId={quickApproveTarget?.task.id ?? null}
                    quickApproveTargetPermId={quickApproveTarget?.permission.id ?? null}
                    taskById={taskById}
                    relatedTaskMeta={snap.relatedTaskMeta}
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
                    onStopBackgroundWork={handleStopBackgroundWork}
                    onMarkRead={handleMarkRead}
                    onMarkUnread={handleMarkUnread}
                    onArchive={handleArchive}
                    onUnarchive={handleUnarchive}
                    onPermission={handlePermission}
                    onCopyText={handleCopy}
                    onSelectOrOpenAgent={handleSelectOrOpenAgent}
                    onToggleProjectFilter={handleToggleProjectFilter}
                    onToggleProviderFilter={handleToggleProviderFilter}
                    onFilterLabel={handleFilterLabel}
                    onMarkChildRead={handleMarkChildRead}
                  />
                </View>
              </View>
            ) : null}
          </View>
        )}

        {/* Running-task archive confirmation overlay (Paseo v0.21.4 #13043) */}
        {pendingArchiveTask ? (
          <View
            accessibilityRole="alert"
            {...(Platform.OS === "web"
              ? ({
                  role: "dialog",
                  "aria-modal": "true",
                  dataSet: { ptbArchiveModal: "1" },
                } as Record<string, unknown>)
              : {})}
            style={{
              position: "absolute",
              top: 0,
              right: 0,
              bottom: 0,
              left: 0,
              zIndex: 80,
              alignItems: "center",
              justifyContent: "center",
              padding: 20,
            }}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={strings.cancelBtn}
              onPress={() => setPendingArchiveTask(null)}
              style={{
                position: "absolute",
                top: 0,
                right: 0,
                bottom: 0,
                left: 0,
                backgroundColor: isDark ? "rgba(0, 0, 0, 0.54)" : "rgba(15, 23, 42, 0.32)",
              }}
            />
            <View
              style={{
                width: "100%",
                maxWidth: 380,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: c.border,
                backgroundColor: c.surface1,
                padding: 16,
                gap: 12,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Icon name="AlertTriangle" size={16} color={c.statusWarning} />
                <Text style={{ fontSize: typo.overviewTitle, fontWeight: "700", color: c.foreground, flex: 1 }}>
                  {strings.confirmArchiveRunningTitle}
                </Text>
              </View>
              <Text style={{ fontSize: typo.body, color: c.foregroundMuted, lineHeight: 19 }}>
                {strings.confirmArchiveRunningDesc(
                  pendingArchiveTask.title || pendingArchiveTask.workspaceTitle || pendingArchiveTask.projectName,
                )}
              </Text>
              <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8, marginTop: 2 }}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setPendingArchiveTask(null)}
                  style={({ pressed }) => ({
                    paddingHorizontal: 12,
                    paddingVertical: 7,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor: c.border,
                    backgroundColor: pressed ? c.surface2 : c.surface0,
                  })}
                >
                  <Text style={{ fontSize: typo.sm, fontWeight: "600", color: c.foreground }}>
                    {strings.cancelBtn}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    const target = pendingArchiveTask;
                    setPendingArchiveTask(null);
                    executeArchive(target);
                  }}
                  style={({ pressed }) => ({
                    paddingHorizontal: 12,
                    paddingVertical: 7,
                    borderRadius: 8,
                    backgroundColor: c.statusDanger,
                    opacity: pressed ? 0.85 : 1,
                  })}
                >
                  <Text style={{ fontSize: typo.sm, fontWeight: "600", color: c.accentForeground }}>
                    {strings.confirmArchiveBtn}
                  </Text>
                </Pressable>
              </View>
            </View>
          </View>
        ) : null}
      </View>
    );
  };
}
