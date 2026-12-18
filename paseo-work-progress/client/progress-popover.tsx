import type { PluginAgentSnapshot, PluginWorkspaceSnapshot } from "@getpaseo/plugin";
import {
  useAgent,
  useWorkspace,
  type PluginComposerPillPopoverProps,
} from "@getpaseo/plugin/client";
import { copyText, Icon, ScrollView, useToast, type ToastApi } from "@getpaseo/plugin/client/ui";
import { memo, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Platform, Text, View, type ViewProps } from "react-native";
import type { StepStatus } from "../shared/contracts";
import {
  formatClockDuration,
  formatCompactPillDuration,
  formatDuration,
  getCopy,
  type CopyDict,
} from "./i18n";
import {
  makeCompletedRingSvg,
  makeFailedRingSvg,
  makeProgressRingSvg,
  makeWaitingRingSvg,
} from "./icons";
import {
  computeStepStats,
  formatActivityLabel,
  formatStepsAsMarkdown,
  synthesizeStagesFromActivities,
} from "./progress-parser";
import {
  getTurnElapsedMs,
  type AgentProgressSnapshot,
  type WorkProgressStore,
} from "./progress-store";
import { SpinnerRing } from "./spinner";
import { showCenterWebToast } from "./web";
import {
  ACCENT,
  getOpticalCardStyle,
  getProgressPalette,
  HairlineMetricCell,
  ProviderDotLabel,
  SegmentedStepBar,
  TABULAR_NUMS,
  TactileButton,
  TintedStatusBadge,
  webStyle,
  withAlpha,
} from "./theme-utils";
import {
  copyWorkProgressText,
  ensureWorkProgressMotionStyles,
  isWebDocumentHidden,
  subscribeWebVisibilityChange,
} from "./web";

export interface ProgressPopoverDeps {
  store: WorkProgressStore;
  openSettings: () => void;
}

interface UnifiedRow {
  id: string;
  title: string;
  subtitle?: string;
  status: StepStatus;
  startedAtMs?: number;
  completedAtMs?: number;
}

const NOOP_UNSUBSCRIBE = () => {};

interface LiveAgentWaitingSelection {
  isActive: boolean;
  explicitWaitingCount: number | null;
  needsInput: boolean;
  heartbeatCount: number;
}

function selectLiveAgentWaiting(a: PluginAgentSnapshot): LiveAgentWaitingSelection {
  const isActive = a.status === "running" || a.status === "initializing";
  const needsInput = a.attentionReason === "permission";
  const bg = a.backgroundWork as { runningCount?: unknown; heartbeatCount?: unknown } | undefined;
  const heartbeatCount =
    typeof bg?.heartbeatCount === "number" &&
    Number.isFinite(bg.heartbeatCount) &&
    bg.heartbeatCount > 0
      ? Math.floor(bg.heartbeatCount)
      : 0;
  const rawWaitingOn = (a as { waitingOn?: unknown }).waitingOn;
  if (typeof rawWaitingOn === "number" && Number.isFinite(rawWaitingOn) && rawWaitingOn >= 0) {
    return { isActive, explicitWaitingCount: Math.floor(rawWaitingOn), needsInput, heartbeatCount };
  }
  if (
    typeof bg?.runningCount === "number" &&
    Number.isFinite(bg.runningCount) &&
    bg.runningCount >= 0
  ) {
    return { isActive, explicitWaitingCount: Math.floor(bg.runningCount), needsInput, heartbeatCount };
  }
  // Never fall back to raw backgroundWork.count on PluginAgentSnapshot (it includes heartbeats).
  return { isActive, explicitWaitingCount: null, needsInput, heartbeatCount };
}

function sameLiveAgentWaiting(
  a: LiveAgentWaitingSelection | null,
  b: LiveAgentWaitingSelection | null,
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.isActive === b.isActive &&
    a.explicitWaitingCount === b.explicitWaitingCount &&
    a.needsInput === b.needsInput &&
    a.heartbeatCount === b.heartbeatCount
  );
}

function selectWorkspaceIndicator(w: PluginWorkspaceSnapshot) {
  return w.indicator;
}

// Shared lightweight 1s ticker used strictly by tiny elapsed-time leaf components inside an
// open + running popover. Automatically stops when no running leaves are mounted or window is hidden.
const popoverTickListeners = new Set<(nowMs: number) => void>();
let popoverTickTimer: ReturnType<typeof setInterval> | null = null;
let popoverVisibilityUnsub: (() => void) | null = null;

function stopPopoverTickTimer(): void {
  if (popoverTickTimer) {
    clearInterval(popoverTickTimer);
    popoverTickTimer = null;
  }
}

export function disposePopoverTickTimers(): void {
  stopPopoverTickTimer();
  popoverVisibilityUnsub?.();
  popoverVisibilityUnsub = null;
  popoverTickListeners.clear();
}

function ensurePopoverTickTimer(): void {
  if (popoverTickListeners.size === 0 || isWebDocumentHidden() || popoverTickTimer) return;
  popoverTickTimer = setInterval(() => {
    if (popoverTickListeners.size === 0 || isWebDocumentHidden()) {
      stopPopoverTickTimer();
      return;
    }
    const now = Date.now();
    for (const fn of popoverTickListeners) fn(now);
  }, 1000);
}

function subscribePopoverTick(cb: (nowMs: number) => void): () => void {
  popoverTickListeners.add(cb);
  if (!popoverVisibilityUnsub) {
    popoverVisibilityUnsub = subscribeWebVisibilityChange((hidden) => {
      if (hidden) {
        stopPopoverTickTimer();
      } else {
        const now = Date.now();
        for (const fn of popoverTickListeners) fn(now);
        ensurePopoverTickTimer();
      }
    });
  }
  ensurePopoverTickTimer();
  return () => {
    popoverTickListeners.delete(cb);
    if (popoverTickListeners.size === 0) {
      stopPopoverTickTimer();
      popoverVisibilityUnsub?.();
      popoverVisibilityUnsub = null;
    }
  };
}

function usePopoverLiveNow(enabled: boolean): number {
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    if (!enabled) return;
    setNowMs(Date.now());
    return subscribePopoverTick(setNowMs);
  }, [enabled]);
  return nowMs;
}

function getRowDurationLabel(
  row: UnifiedRow,
  snap: AgentProgressSnapshot,
  nowMs: number,
  pendingLabel: string,
  skippedLabel: string,
): string {
  if (row.status === "pending") return pendingLabel;
  if (row.status === "skipped") return skippedLabel;
  if (row.status === "in_progress") {
    const start = row.startedAtMs ?? snap.turnStartedAtMs;
    if (!start) return "";
    const end = snap.isRunning ? nowMs : snap.turnEndedAtMs ?? snap.lastUpdatedAtMs;
    return formatDuration(Math.max(0, end - start));
  }
  if (row.startedAtMs && row.completedAtMs && row.completedAtMs > row.startedAtMs) {
    return formatDuration(row.completedAtMs - row.startedAtMs);
  }
  return "";
}

const LiveHeroPrimaryText = memo(function LiveHeroPrimaryText({
  snapshot,
  hasExplicitSteps,
  isRunning,
  percent,
  rowsLength,
  color,
}: {
  snapshot: AgentProgressSnapshot | null;
  hasExplicitSteps: boolean;
  isRunning: boolean;
  percent: number;
  rowsLength: number;
  color: string;
}) {
  const nowMs = usePopoverLiveNow(!hasExplicitSteps && isRunning);
  const totalElapsedMs = snapshot ? getTurnElapsedMs(snapshot, nowMs) : 0;
  const text = hasExplicitSteps
    ? `${percent}%`
    : totalElapsedMs >= 1000
      ? formatClockDuration(totalElapsedMs)
      : !isRunning && rowsLength > 0
        ? `${percent}%`
        : "00:00";

  return (
    <Text
      style={[
        {
          fontSize: 27,
          fontWeight: "700",
          letterSpacing: -0.8,
          lineHeight: 30,
          color,
        },
        TABULAR_NUMS,
      ]}
    >
      {text}
    </Text>
  );
});

const LiveElapsedMetricCell = memo(function LiveElapsedMetricCell({
  snapshot,
  isRunning,
  activeRowStartedAtMs,
  accentColor,
  copy,
  theme,
}: {
  snapshot: AgentProgressSnapshot | null;
  isRunning: boolean;
  activeRowStartedAtMs: number | null;
  accentColor: string;
  copy: CopyDict;
  theme: PluginComposerPillPopoverProps["theme"];
}) {
  const nowMs = usePopoverLiveNow(isRunning);
  const totalElapsedMs = snapshot ? getTurnElapsedMs(snapshot, nowMs) : 0;
  const elapsedMetricValue =
    totalElapsedMs >= 1000
      ? formatCompactPillDuration(totalElapsedMs)
      : totalElapsedMs > 0
        ? "<1s"
        : "--";
  const activeRowElapsedLabel =
    isRunning && activeRowStartedAtMs !== null
      ? formatDuration(Math.max(0, nowMs - activeRowStartedAtMs))
      : null;

  return (
    <HairlineMetricCell
      dotColor={isRunning ? accentColor : ACCENT.slateMid}
      label={copy.metricElapsed}
      value={elapsedMetricValue}
      sub={
        activeRowElapsedLabel
          ? copy.currentStepSub(activeRowElapsedLabel)
          : copy.totalDurationSub
      }
      valueColor={isRunning ? accentColor : undefined}
      rightBorder
      theme={theme}
    />
  );
});

const LiveRowDurationText = memo(function LiveRowDurationText({
  row,
  snapshot,
  isRunning,
  isCurrent,
  pendingLabel,
  skippedLabel,
  accentColor,
  mutedColor,
}: {
  row: UnifiedRow;
  snapshot: AgentProgressSnapshot;
  isRunning: boolean;
  isCurrent: boolean;
  pendingLabel: string;
  skippedLabel: string;
  accentColor: string;
  mutedColor: string;
}) {
  const nowMs = usePopoverLiveNow(isRunning && isCurrent);
  const timeLabel = getRowDurationLabel(row, snapshot, nowMs, pendingLabel, skippedLabel);
  if (!timeLabel) return null;
  if (isCurrent) {
    return (
      <View
        style={{
          paddingHorizontal: 6,
          paddingVertical: 1,
          borderRadius: 99,
          backgroundColor: withAlpha(accentColor, 0.12),
          flexShrink: 0,
        }}
      >
        <Text
          style={[
            {
              fontSize: 10.5,
              lineHeight: 15,
              fontWeight: "600",
              color: accentColor,
            },
            TABULAR_NUMS,
          ]}
        >
          {timeLabel}
        </Text>
      </View>
    );
  }
  return (
    <Text
      style={[
        {
          fontSize: 10.5,
          lineHeight: 17,
          fontWeight: "400",
          color: mutedColor,
          flexShrink: 0,
        },
        TABULAR_NUMS,
      ]}
    >
      {timeLabel}
    </Text>
  );
});

export function createProgressPopover({
  store,
  openSettings,
}: ProgressPopoverDeps) {
  return function ProgressPopover(props: PluginComposerPillPopoverProps) {
    const { theme, host, layout, close, agentId, workspaceId } = props;
    const nativeToast = useToast();
    const themeRef = useRef(theme);
    themeRef.current = theme;
    const toast = useMemo<ToastApi>(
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
          if (showCenterWebToast(message, { variant: "error", theme: themeRef.current })) {
            return;
          }
          nativeToast.error(message);
        },
      }),
      [nativeToast],
    );

    useEffect(() => {
      if (host?.id) {
        store.setHostId(host.id);
      }
    }, [host?.id]);

    useEffect(() => {
      if (agentId) {
        store.hydrateOnDemand(agentId);
      }
    }, [agentId]);

    const subscribeAgent = useCallback(
      (onChange: () => void) =>
        agentId ? store.subscribeAgent(agentId, onChange) : NOOP_UNSUBSCRIBE,
      [agentId],
    );
    const getAgentSnapshot = useCallback(
      () => (agentId ? store.getAgentSnapshot(agentId) : null),
      [agentId],
    );
    const snapshot = useSyncExternalStore(subscribeAgent, getAgentSnapshot);

    const subscribeSettings = useCallback(
      (onChange: () => void) => store.subscribeSettings(onChange),
      [],
    );
    const getSettings = useCallback(() => store.getSettings(), []);
    const settings = useSyncExternalStore(subscribeSettings, getSettings);

    const locale = store.getLocale();
    const copy = useMemo(() => getCopy(locale), [locale, settings.language]);
    const palette = useMemo(() => getProgressPalette(theme), [theme]);

    const liveAgent = useAgent(agentId, selectLiveAgentWaiting, sameLiveAgentWaiting);
    const workspaceIndicator = useWorkspace(workspaceId, selectWorkspaceIndicator);

    const isRunning = snapshot ? snapshot.isRunning : (liveAgent?.isActive ?? false);
    const directWaitingCount =
      liveAgent?.explicitWaitingCount !== null && liveAgent?.explicitWaitingCount !== undefined
        ? liveAgent.explicitWaitingCount
        : (snapshot?.waitingCount ?? 0);
    const fallbackWorkspaceWaiting =
      !isRunning &&
      !snapshot &&
      directWaitingCount === 0 &&
      workspaceIndicator === "waiting" &&
      store.getWorkspaceAgentCount(workspaceId) <= 1
        ? 1
        : 0;
    const waitingCount = Math.max(directWaitingCount, fallbackWorkspaceWaiting);
    const isWaitingBackground = !isRunning && waitingCount > 0;
    const isNeedsInput =
      Boolean(liveAgent?.needsInput) ||
      (workspaceIndicator === "needs_input" &&
        liveAgent !== null &&
        store.getWorkspaceAgentCount(workspaceId) <= 1);
    const heartbeatCount = Math.max(snapshot?.heartbeatCount ?? 0, liveAgent?.heartbeatCount ?? 0);
    const hasExplicitSteps = (snapshot?.steps.length ?? 0) > 0;
    const isTurnFailed =
      snapshot?.agentStatus === "error" || snapshot?.lastTurnOutcome === "failed";

    const liveSubAction = useMemo(() => {
      if (!snapshot || !isRunning) return null;
      if (snapshot.currentAction && snapshot.currentAction.status === "running") {
        return formatActivityLabel(snapshot.currentAction, copy);
      }
      if (snapshot.currentPhase === "responding") {
        return copy.respondingLabel;
      }
      if (snapshot.currentPhase === "thinking") {
        return copy.thinkingLabel;
      }
      if (snapshot.currentAction) {
        return formatActivityLabel(snapshot.currentAction, copy);
      }
      return null;
    }, [snapshot, isRunning, copy]);

    const rows = useMemo<UnifiedRow[]>(() => {
      if (!snapshot) return [];
      if (snapshot.steps.length > 0) {
        return snapshot.steps.map((step) => ({
          id: step.id,
          title: step.title,
          subtitle:
            step.status === "in_progress" && liveSubAction
              ? `${copy.currentActionPrefix}${liveSubAction}`
              : undefined,
          status: step.status,
          startedAtMs: step.startedAtMs,
          completedAtMs: step.completedAtMs,
        }));
      }
      const stages =
        snapshot.locale === locale
          ? snapshot.synthesizedStages
          : synthesizeStagesFromActivities(snapshot.recentActions, {
              isRunning: snapshot.isRunning,
              currentPhase: snapshot.currentPhase,
              turnStartedAtMs: snapshot.turnStartedAtMs,
              turnEndedAtMs: snapshot.turnEndedAtMs,
              hadThinking: snapshot.hadThinking,
              hadResponse: snapshot.hadResponse,
              thinkingStartedAtMs: snapshot.thinkingStartedAtMs,
              responseStartedAtMs: snapshot.responseStartedAtMs,
              phaseStartedAtMs: snapshot.phaseStartedAtMs,
              turnFailed: isTurnFailed,
              turnCanceled: snapshot.lastTurnOutcome === "canceled",
              copy,
            });
      return stages.map((stage) => ({
        id: stage.id,
        title: stage.title,
        subtitle:
          stage.status === "in_progress" && stage.subtitle
            ? `${copy.currentActionPrefix}${stage.subtitle}`
            : stage.subtitle,
        status: stage.status,
        startedAtMs: stage.startedAtMs,
        completedAtMs: stage.completedAtMs,
      }));
    }, [snapshot, locale, liveSubAction, isTurnFailed, copy]);

    const displayPlanNote = snapshot?.planNote || null;

    const stats = useMemo(() => computeStepStats(rows), [rows]);
    const staticElapsedMs = snapshot && !isRunning ? getTurnElapsedMs(snapshot, 0) : 0;
    const actionCount = snapshot?.recentActions.length ?? 0;

    const statusTone = useMemo(() => {
      if (isNeedsInput) {
        return {
          label: copy.statusNeedsInput,
          color: palette.warning,
          bg: palette.warningSoft,
        };
      }
      if (isRunning) {
        return {
          label: copy.statusRunning,
          color: palette.accent,
          bg: palette.accentSoft,
        };
      }
      if (isWaitingBackground) {
        return {
          label: copy.statusWaitingBackground(waitingCount),
          color: palette.warning,
          bg: palette.warningSoft,
        };
      }
      if (stats.failed > 0 || isTurnFailed) {
        return {
          label: copy.statusFailed,
          color: palette.danger,
          bg: palette.dangerSoft,
        };
      }
      if (stats.allDone) {
        return {
          label: copy.statusCompleted,
          color: palette.success,
          bg: palette.successSoft,
        };
      }
      return {
        label: rows.length > 0 ? copy.statusPaused : copy.statusIdle,
        color: theme.colors.foregroundMuted,
        bg: theme.colors.surface2,
      };
    }, [
      isNeedsInput,
      isRunning,
      isWaitingBackground,
      waitingCount,
      stats.failed,
      stats.allDone,
      rows.length,
      isTurnFailed,
      copy,
      palette,
      theme,
    ]);

    const heroSubtitle = useMemo(() => {
      if (stats.currentStep) {
        return stats.currentStep.title;
      }
      if (stats.failedStep) {
        return stats.failedStep.title;
      }
      if (isWaitingBackground) {
        return copy.waitingBackgroundSubtitle(waitingCount);
      }
      if (stats.allSkipped && !isRunning) {
        return copy.milestoneAllSkipped(stats.total);
      }
      if (stats.allDone && !isRunning) {
        return hasExplicitSteps
          ? copy.milestoneAllDone(stats.done, stats.total)
          : copy.autoStageAllDone(stats.done);
      }
      if (rows.length > 0) {
        return rows[rows.length - 1].title;
      }
      return copy.liveActivityEmpty;
    }, [stats, isRunning, isWaitingBackground, waitingCount, hasExplicitSteps, rows, copy]);

    const headerIcon = useMemo(() => {
      if (isNeedsInput || isWaitingBackground) {
        return makeWaitingRingSvg(palette.warning);
      }
      if (stats.failed > 0 || isTurnFailed) {
        return makeFailedRingSvg(palette.danger);
      }
      if (stats.allDone && !isRunning) {
        return makeCompletedRingSvg(palette.success);
      }
      return makeProgressRingSvg(
        hasExplicitSteps ? stats.percent : isRunning ? 35 : stats.percent,
        isRunning ? palette.accent : theme.colors.foregroundMuted,
      );
    }, [
      isNeedsInput,
      isWaitingBackground,
      stats.failed,
      stats.allDone,
      stats.percent,
      hasExplicitSteps,
      isRunning,
      isTurnFailed,
      palette,
      theme,
    ]);

    const activeRowStartedAtMs = useMemo(() => {
      if (!snapshot || !isRunning) return null;
      const activeRow = rows.find((r) => r.status === "in_progress");
      return activeRow?.startedAtMs ?? null;
    }, [snapshot, isRunning, rows]);

    const prevStatusesRef = useRef<Map<string, StepStatus> | null>(null);
    const [freshDoneIds, setFreshDoneIds] = useState<ReadonlySet<string>>(() => new Set());
    const freshDoneTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const [copiedJustNow, setCopiedJustNow] = useState(false);
    const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => {
      if (Platform.OS === "web") ensureWorkProgressMotionStyles();
    }, []);

    useEffect(() => {
      prevStatusesRef.current = null;
      setFreshDoneIds(new Set());
      if (freshDoneTimerRef.current !== null) {
        clearTimeout(freshDoneTimerRef.current);
        freshDoneTimerRef.current = null;
      }
    }, [agentId]);

    useEffect(() => {
      const nextMap = new Map<string, StepStatus>();
      const newlyCompleted: string[] = [];
      for (const r of rows) {
        nextMap.set(r.id, r.status);
        const prev = prevStatusesRef.current?.get(r.id);
        if (prev && prev !== "done" && r.status === "done") {
          newlyCompleted.push(r.id);
        }
      }
      prevStatusesRef.current = nextMap;
      if (newlyCompleted.length > 0) {
        setFreshDoneIds((prev) => {
          const merged = new Set(prev);
          for (const id of newlyCompleted) merged.add(id);
          return merged;
        });
        if (freshDoneTimerRef.current !== null) {
          clearTimeout(freshDoneTimerRef.current);
        }
        freshDoneTimerRef.current = setTimeout(() => {
          freshDoneTimerRef.current = null;
          setFreshDoneIds(new Set());
        }, 680);
      }
    }, [rows]);

    useEffect(() => {
      return () => {
        if (freshDoneTimerRef.current !== null) {
          clearTimeout(freshDoneTimerRef.current);
          freshDoneTimerRef.current = null;
        }
        if (copyTimerRef.current !== null) {
          clearTimeout(copyTimerRef.current);
          copyTimerRef.current = null;
        }
      };
    }, []);

    const handleCopy = async () => {
      if (rows.length === 0) return;
      const md = formatStepsAsMarkdown(
        rows.map((r) => ({ id: r.id, title: r.title, status: r.status })),
      );
      let ok = false;
      try {
        await copyText(md);
        ok = true;
      } catch {
        ok = await copyWorkProgressText(md);
      }
      if (ok) {
        setCopiedJustNow(true);
        if (copyTimerRef.current !== null) {
          clearTimeout(copyTimerRef.current);
        }
        copyTimerRef.current = setTimeout(() => {
          copyTimerRef.current = null;
          setCopiedJustNow(false);
        }, 1450);
        toast.show(copy.copiedToast, { variant: "success", durationMs: 1800 });
      } else {
        toast.error(copy.copyFailedToast);
      }
    };

    const stepStatuses = useMemo(() => rows.map((r) => r.status), [rows]);
    const containerWidth = layout.compact ? undefined : 356;

    const showingClockHero =
      !hasExplicitSteps && (isRunning || staticElapsedMs >= 1000 || rows.length === 0);

    const heroUnitLabel = showingClockHero
      ? copy.elapsedPrefix
      : stats.allDone && !isRunning
        ? copy.allDoneLabel
        : copy.doneWord;

    const heroValueColor =
      stats.failed > 0 || isTurnFailed
        ? palette.danger
        : stats.allDone && !isRunning
          ? palette.success
          : theme.colors.foreground;

    const effectiveDoneCount = stats.done + stats.skipped;
    const remainingCount = Math.max(0, stats.total - effectiveDoneCount);

    const progressMetricValue = hasExplicitSteps
      ? stats.allSkipped
        ? `0 / ${stats.total}`
        : stats.skipped > 0
          ? `${effectiveDoneCount} / ${stats.total}`
          : `${stats.done} / ${stats.total}`
      : isRunning
        ? copy.stagesCountLabel(stats.total)
        : copy.stagesCountLabel(stats.done);

    const progressMetricSub = hasExplicitSteps
      ? stats.allSkipped
        ? copy.skippedOnlyCount(stats.skipped)
        : stats.skipped > 0
          ? remainingCount === 0
            ? copy.skippedBreakdown(stats.done, stats.skipped)
            : copy.remainingWithSkipped(remainingCount, stats.skipped)
          : stats.allDone && !isRunning
            ? copy.allDoneLabel
            : copy.remainingSteps(remainingCount)
      : isRunning
        ? copy.autoStageRunningSub(stats.done)
        : stats.allDone
          ? copy.allDoneLabel
          : copy.statusPaused;

    const activityMetricSub = isNeedsInput
      ? copy.statusNeedsInput
      : isRunning
        ? snapshot?.currentPhase === "responding"
          ? copy.respondingShort
          : snapshot?.currentPhase === "thinking"
            ? copy.thinkingShort
            : copy.workingShort
        : isWaitingBackground
          ? copy.waitingBackgroundPill(waitingCount)
          : hasExplicitSteps
            ? copy.modePlanShort
            : copy.modeAutoShort;

    return (
      <View
        style={{
          width: containerWidth,
          maxWidth: "100%",
          ...(layout.compact
            ? { flex: 1, minHeight: 0 }
            : { maxHeight: 438, overflow: "hidden" as const }),
          padding: 12,
          backgroundColor: "transparent",
          gap: 9.5,
        }}
      >
        {/* 1. Unified V3 Quiet Header */}
        <View
          style={{
            flexShrink: 0,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 0 }}>
            {isRunning && !isNeedsInput ? (
              <SpinnerRing
                size={13}
                strokeWidth={1.85}
                color={palette.accent}
                trackColor={palette.accentRing}
              />
            ) : (
              <Icon icon={headerIcon} size={14} color={statusTone.color} />
            )}
            <Text
              numberOfLines={1}
              style={{
                fontSize: 12.5,
                fontWeight: "600",
                color: theme.colors.foreground,
              }}
            >
              {hasExplicitSteps ? copy.popoverTitle : copy.autoStageTitle}
            </Text>
          </View>

          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 1 }}>
            {heartbeatCount > 0 ? (
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 3.5,
                  paddingHorizontal: 6,
                  paddingVertical: 1.5,
                  borderRadius: 999,
                  backgroundColor: theme.colors.surface2,
                  borderWidth: 1,
                  borderColor: theme.colors.border,
                }}
              >
                <Icon name="Activity" size={10} color={theme.colors.foregroundMuted} />
                <Text
                  numberOfLines={1}
                  style={[
                    {
                      fontSize: 10,
                      fontWeight: "500",
                      color: theme.colors.foregroundMuted,
                    },
                    TABULAR_NUMS,
                  ]}
                >
                  {copy.heartbeatChip(heartbeatCount)}
                </Text>
              </View>
            ) : null}
            {snapshot?.provider ? (
              <ProviderDotLabel provider={snapshot.provider} theme={theme} fontSize={10.5} />
            ) : null}
          </View>
        </View>

        {/* 2. V3 Editorial Hero + Precision Segmented Bar */}
        <View style={{ flexShrink: 0, gap: 5.5 }}>
          <View style={{ gap: 2.5 }}>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "baseline", gap: 5, flexShrink: 1 }}>
                <LiveHeroPrimaryText
                  snapshot={snapshot}
                  hasExplicitSteps={hasExplicitSteps}
                  isRunning={isRunning}
                  percent={stats.percent}
                  rowsLength={rows.length}
                  color={heroValueColor}
                />
                <Text
                  style={{
                    fontSize: 11.5,
                    fontWeight: "500",
                    color: theme.colors.foregroundMuted,
                  }}
                >
                  {heroUnitLabel}
                </Text>
              </View>

              <TintedStatusBadge
                label={statusTone.label}
                color={statusTone.color}
                backgroundColor={statusTone.bg}
                dot={isRunning || isWaitingBackground || isNeedsInput}
                fontSize={10}
              />
            </View>

            <Text
              numberOfLines={1}
              style={{
                fontSize: 11,
                color: theme.colors.foregroundMuted,
                lineHeight: 15.5,
              }}
            >
              {heroSubtitle}
            </Text>
          </View>

          {stepStatuses.length > 0 ? (
            <SegmentedStepBar statuses={stepStatuses} palette={palette} height={5.5} gap={2} />
          ) : null}

          {displayPlanNote ? (
            <Text
              numberOfLines={2}
              style={{
                fontSize: 10.5,
                lineHeight: 14.5,
                color: theme.colors.foregroundMuted,
              }}
            >
              {displayPlanNote}
            </Text>
          ) : null}
        </View>

        {/* 3. Unified V5 Optical 3-Column Hairline Telemetry Strip */}
        {rows.length > 0 ? (
          <View
            style={[
              getOpticalCardStyle(theme, { radius: 11 }),
              {
                flexShrink: 0,
                flexDirection: "row",
                overflow: "hidden",
              },
            ]}
          >
            <HairlineMetricCell
              dotColor={
                stats.failed > 0 || isTurnFailed
                  ? palette.danger
                  : stats.allDone && !isRunning
                    ? palette.success
                    : palette.accent
              }
              label={hasExplicitSteps ? copy.metricProgress : copy.metricStage}
              value={progressMetricValue}
              sub={progressMetricSub}
              rightBorder
              theme={theme}
            />
            <LiveElapsedMetricCell
              snapshot={snapshot}
              isRunning={isRunning}
              activeRowStartedAtMs={activeRowStartedAtMs}
              accentColor={palette.accent}
              copy={copy}
              theme={theme}
            />
            <HairlineMetricCell
              dotColor={actionCount > 0 ? ACCENT.emerald : ACCENT.slateLight}
              label={copy.metricActivity}
              value={
                actionCount > 0
                  ? copy.actionsCount(actionCount)
                  : copy.stagesCountLabel(rows.length)
              }
              sub={activityMetricSub}
              theme={theme}
            />
          </View>
        ) : null}

        {/* 4. Unified V5 Optical Hairline Stepper Card */}
        <View
          style={[
            getOpticalCardStyle(theme, { radius: 11 }),
            {
              flexShrink: 1,
              minHeight: 0,
              overflow: "hidden",
              position: "relative",
            },
          ]}
        >
          <ScrollView
            style={{
              flexShrink: 1,
              minHeight: 0,
            }}
            contentContainerStyle={{ paddingBottom: rows.length > 4 ? 10 : 2 }}
          >
            {rows.length > 0 && snapshot ? (
              rows.map((row, index) => {
                const isCurrent = row.status === "in_progress";
                const isDone = row.status === "done";
                const isFreshDone = isDone && freshDoneIds.has(row.id);
                const isFailed = row.status === "failed";
                const isSkipped = row.status === "skipped";
                const indexStr = String(index + 1).padStart(2, "0");

                return (
                  <View
                    key={`${row.id}-${index}`}
                    style={{
                      position: "relative",
                      paddingHorizontal: 10.5,
                      paddingVertical: isCurrent || isFailed ? 8.5 : 7,
                      borderTopWidth: index === 0 ? 0 : 1,
                      borderTopColor: theme.colors.border,
                      backgroundColor: isCurrent
                        ? palette.accentCardBg
                        : isFailed
                          ? palette.dangerSoft
                          : "transparent",
                    }}
                  >
                    {/* V5 inset rounded precision indicator pill on active/failed row */}
                    {isCurrent || isFailed ? (
                      <View
                        style={{
                          position: "absolute",
                          left: 3.5,
                          top: 6,
                          bottom: 6,
                          width: 2.5,
                          borderRadius: 99,
                          backgroundColor: isFailed ? palette.danger : palette.accent,
                        }}
                      />
                    ) : null}

                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "flex-start",
                        justifyContent: "space-between",
                        gap: 8,
                      }}
                    >
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "flex-start",
                          gap: 7.5,
                          flex: 1,
                          minWidth: 0,
                        }}
                      >
                        {/* Status Glyph */}
                        <View
                          style={{
                            width: 15,
                            height: 17,
                            alignItems: "center",
                            justifyContent: "center",
                            flexShrink: 0,
                          }}
                        >
                          {isDone ? (
                            <View
                              {...(Platform.OS === "web" && isFreshDone
                                ? ({ dataSet: { pwpStepDone: "1" } } as Partial<ViewProps>)
                                : {})}
                              style={{
                                width: 14,
                                height: 14,
                                borderRadius: 7,
                                backgroundColor: palette.successSoft,
                                alignItems: "center",
                                justifyContent: "center",
                              }}
                            >
                              <Icon name="Check" size={8.5} color={palette.success} />
                            </View>
                          ) : isCurrent ? (
                            isRunning ? (
                              <SpinnerRing
                                size={13}
                                strokeWidth={1.8}
                                color={palette.accent}
                                trackColor={palette.accentRing}
                              />
                            ) : (
                              <View
                                style={{
                                  width: 7.5,
                                  height: 7.5,
                                  borderRadius: 4,
                                  backgroundColor: palette.accent,
                                }}
                              />
                            )
                          ) : isFailed ? (
                            <Icon name="AlertCircle" size={13.5} color={palette.danger} />
                          ) : isSkipped ? (
                            <View
                              style={{
                                width: 11.5,
                                height: 11.5,
                                borderRadius: 6,
                                backgroundColor: withAlpha(theme.colors.foregroundMuted, 0.14),
                                alignItems: "center",
                                justifyContent: "center",
                              }}
                            >
                              <View
                                style={{
                                  width: 5.5,
                                  height: 1.5,
                                  borderRadius: 1,
                                  backgroundColor: withAlpha(theme.colors.foregroundMuted, 0.65),
                                }}
                              />
                            </View>
                          ) : (
                            <View
                              style={{
                                width: 11.5,
                                height: 11.5,
                                borderRadius: 6,
                                borderWidth: 1.4,
                                borderColor: withAlpha(theme.colors.foregroundMuted, 0.38),
                              }}
                            />
                          )}
                        </View>

                        {/* Index + Title + Subtitle */}
                        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                          <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 5.5 }}>
                            <Text
                              style={[
                                {
                                  fontSize: 10.5,
                                  lineHeight: 17,
                                  fontWeight: "600",
                                  color: isCurrent
                                    ? palette.accent
                                    : isFailed
                                      ? palette.danger
                                      : withAlpha(theme.colors.foregroundMuted, 0.72),
                                },
                                TABULAR_NUMS,
                              ]}
                            >
                              {indexStr}
                            </Text>
                            <View style={{ flex: 1, position: "relative" }}>
                              <Text
                                style={[
                                  {
                                    fontSize: 12,
                                    lineHeight: 17,
                                    fontWeight: isCurrent || isFailed ? "600" : "400",
                                    color:
                                      isCurrent || isFailed
                                        ? theme.colors.foreground
                                        : isDone
                                          ? withAlpha(theme.colors.foreground, 0.84)
                                          : theme.colors.foregroundMuted,
                                    textDecorationLine: isSkipped ? "line-through" : "none",
                                  },
                                  webStyle({ transition: "color 220ms ease, opacity 220ms ease" }),
                                ]}
                              >
                                {row.title}
                              </Text>
                              {Platform.OS === "web" && isFreshDone ? (
                                <View
                                  pointerEvents="none"
                                  {...({ dataSet: { pwpStepSweep: "1" } } as Partial<ViewProps>)}
                                  style={{
                                    position: "absolute",
                                    left: 0,
                                    right: 0,
                                    top: 8.5,
                                    height: 1.25,
                                    borderRadius: 1,
                                    backgroundColor: palette.success,
                                  }}
                                />
                              ) : null}
                            </View>
                          </View>

                          {row.subtitle ? (
                            <Text
                              numberOfLines={1}
                              style={{
                                marginLeft: 19,
                                fontSize: 10.5,
                                lineHeight: 14,
                                color: isCurrent
                                  ? palette.accentSubText
                                  : theme.colors.foregroundMuted,
                              }}
                            >
                              {isCurrent ? `↳ ${row.subtitle}` : row.subtitle}
                            </Text>
                          ) : null}
                        </View>
                      </View>

                      <LiveRowDurationText
                        row={row}
                        snapshot={snapshot}
                        isRunning={isRunning}
                        isCurrent={isCurrent}
                        pendingLabel={copy.pendingLabel}
                        skippedLabel={copy.skippedLabel}
                        accentColor={palette.accent}
                        mutedColor={theme.colors.foregroundMuted}
                      />
                    </View>
                  </View>
                );
              })
            ) : (
              <View style={{ paddingVertical: 18, alignItems: "center" }}>
                <Text style={{ fontSize: 11.5, color: theme.colors.foregroundMuted }}>
                  {isWaitingBackground
                    ? copy.waitingBackgroundSubtitle(waitingCount)
                    : copy.liveActivityEmpty}
                </Text>
              </View>
            )}
          </ScrollView>
          {rows.length > 4 ? (
            <View
              pointerEvents="none"
              style={[
                {
                  position: "absolute",
                  left: 0,
                  right: 0,
                  bottom: 0,
                  height: 16,
                },
                webStyle({
                  backgroundImage: `linear-gradient(to bottom, transparent, ${theme.colors.surface1})`,
                }),
              ]}
            />
          ) : null}
        </View>

        <View style={{ flexShrink: 0, height: 1, backgroundColor: theme.colors.border }} />

        {/* 5. Unified V3 Minimal Footer */}
        <View
          style={{
            flexShrink: 0,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
          }}
        >
          <Text
            numberOfLines={1}
            style={{
              flex: 1,
              fontSize: 10.5,
              color: theme.colors.foregroundMuted,
            }}
          >
            {hasExplicitSteps
              ? copy.sourceName(snapshot?.source ?? "antigravity_steps")
              : copy.autoStageFooter(actionCount)}
          </Text>

          <View style={{ flexDirection: "row", alignItems: "center", gap: 5.5 }}>
            <TactileButton
              accessibilityLabel={copy.openSettings}
              onPress={() => {
                close();
                openSettings();
              }}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 3.5,
                paddingHorizontal: 7.5,
                paddingVertical: 4,
                borderRadius: 6.5,
                backgroundColor: theme.colors.surface2,
              }}
            >
              <Icon name="Settings" size={11} color={theme.colors.foregroundMuted} />
              <Text style={{ fontSize: 11, fontWeight: "500", color: theme.colors.foreground }}>
                {copy.openSettings}
              </Text>
            </TactileButton>

            {rows.length > 0 ? (
              <TactileButton
                accessibilityLabel={copy.copyMarkdown}
                onPress={() => void handleCopy()}
                style={{
                  position: "relative",
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 3.5,
                  paddingHorizontal: 8.5,
                  paddingVertical: 4,
                  borderRadius: 6.5,
                  backgroundColor: copiedJustNow ? palette.successSoft : palette.accentSoft,
                }}
              >
                {Platform.OS === "web" && copiedJustNow ? (
                  <View
                    pointerEvents="none"
                    {...({ dataSet: { pwpCopyRing: "1" } } as Partial<ViewProps>)}
                    style={{
                      position: "absolute",
                      top: 0,
                      right: 0,
                      bottom: 0,
                      left: 0,
                      borderRadius: 6.5,
                      borderWidth: 1.5,
                      borderColor: palette.success,
                    }}
                  />
                ) : null}
                <View
                  {...(Platform.OS === "web" && copiedJustNow
                    ? ({ dataSet: { pwpCopyCheck: "1" } } as Partial<ViewProps>)
                    : {})}
                >
                  <Icon
                    name={copiedJustNow ? "Check" : "Copy"}
                    size={11}
                    color={copiedJustNow ? palette.success : palette.accent}
                  />
                </View>
                <Text
                  style={{
                    fontSize: 11,
                    fontWeight: "600",
                    color: copiedJustNow ? palette.success : palette.accent,
                  }}
                >
                  {copiedJustNow ? copy.copiedToast : copy.copyMarkdown}
                </Text>
              </TactileButton>
            ) : null}
          </View>
        </View>
      </View>
    );
  };
}
