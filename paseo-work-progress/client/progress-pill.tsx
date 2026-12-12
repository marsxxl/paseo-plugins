import type { PluginAgentSnapshot, PluginWorkspaceSnapshot } from "@getpaseo/plugin";
import {
  useAgent,
  useWorkspace,
  type PluginClientContext,
  type PluginComposerPillItemProps,
  type PluginIcon,
  type PluginIconProps,
} from "@getpaseo/plugin/client";
import { ComposerPill } from "@getpaseo/plugin/client/ui";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { WorkProgressSettingsValues } from "../shared/contracts";
import { formatCompactPillDuration, getCopy } from "./i18n";
import {
  makeCompletedRingSvg,
  makeFailedRingSvg,
  makeProgressRingSvg,
  makeWaitingRingSvg,
} from "./icons";
import { computeStepStats, shortVerbForCategory } from "./progress-parser";
import { createProgressPopover } from "./progress-popover";
import {
  getTurnElapsedMs,
  type AgentProgressSnapshot,
  type WorkProgressStore,
} from "./progress-store";
import { SpinnerRing } from "./spinner";
import { getProgressPalette } from "./theme-utils";

const NOOP_UNSUBSCRIBE = () => {};
const EMPTY_STEP_STATS = computeStepStats([]);

function selectLiveAgentWaiting(a: PluginAgentSnapshot): {
  isActive: boolean;
  waitingCount: number;
} {
  const rawWaitingOn = (a as { waitingOn?: unknown }).waitingOn;
  const waitingOn =
    typeof rawWaitingOn === "number" && Number.isFinite(rawWaitingOn) && rawWaitingOn > 0
      ? Math.floor(rawWaitingOn)
      : 0;
  const bg = a.backgroundWork as { count?: unknown; runningCount?: unknown } | undefined;
  const rawBg = bg?.runningCount ?? bg?.count;
  const bgCount =
    typeof rawBg === "number" && Number.isFinite(rawBg) && rawBg > 0
      ? Math.floor(rawBg)
      : 0;
  return {
    isActive: a.status === "running" || a.status === "initializing",
    waitingCount: Math.max(waitingOn, bgCount),
  };
}

function selectWorkspaceIndicator(w: PluginWorkspaceSnapshot) {
  return w.indicator;
}

export function shouldShowPill(
  snap: AgentProgressSnapshot,
  settings: WorkProgressSettingsValues,
  waitingCountOverride?: number,
): boolean {
  const waitingCount = Math.max(snap.waitingCount, waitingCountOverride ?? 0);
  if (!snap.isRunning && waitingCount > 0) {
    return true;
  }
  const hasSteps = snap.steps.length > 0;
  if (snap.isRunning) {
    return hasSteps || settings.showWithoutSteps;
  }
  if (!settings.showWhenIdle) {
    return false;
  }
  if (hasSteps) {
    return true;
  }
  if (!settings.showWithoutSteps) {
    return false;
  }
  return (
    snap.recentActions.length > 0 ||
    snap.hadThinking ||
    (snap.hadResponse && snap.turnStartedAtMs !== null)
  );
}

export function buildPillLabelForSnapshot(
  snap: AgentProgressSnapshot,
  copy: ReturnType<typeof getCopy>,
  nowMs = Date.now(),
  waitingCountOverride?: number,
): string {
  const stats = snap.stepStats;
  const elapsedMs = getTurnElapsedMs(snap, nowMs);
  const timeStr = formatCompactPillDuration(elapsedMs);
  const isTurnFailed = snap.agentStatus === "error" || snap.lastTurnOutcome === "failed";
  const waitingCount = Math.max(snap.waitingCount, waitingCountOverride ?? 0);
  const isWaitingBackground = !snap.isRunning && waitingCount > 0;

  if (stats.total > 0) {
    if (snap.isRunning) {
      const stepNum = `${stats.currentIndex}/${stats.total}`;
      return timeStr ? `${stepNum} · ${timeStr}` : `${stepNum} ${copy.workingShort}`;
    }

    if (isWaitingBackground) {
      if (!stats.allDone && stats.failed === 0 && !isTurnFailed) {
        return `${stats.done}/${stats.total} · ${copy.waitingBackgroundShort(waitingCount)}`;
      }
      return copy.waitingBackgroundPill(waitingCount);
    }

    if (stats.failed > 0 || isTurnFailed) {
      return `${stats.done}/${stats.total} ${copy.failedLabel}`;
    }

    if (stats.allDone) {
      return timeStr
        ? `${stats.done}/${stats.total} · ${timeStr}`
        : `${stats.done}/${stats.total} ${copy.allDoneLabel}`;
    }

    return `${stats.done}/${stats.total} ${copy.pausedLabel}`;
  }

  // Fallback pill when running without explicit steps: crisp 2-char verb + compact clock
  if (snap.isRunning) {
    let shortVerb = copy.workingShort;
    if (snap.currentAction && snap.currentAction.status === "running") {
      shortVerb = shortVerbForCategory(snap.currentAction.category, copy);
    } else if (snap.currentPhase === "responding") {
      shortVerb = copy.respondingShort;
    } else if (snap.currentPhase === "thinking") {
      shortVerb = copy.thinkingShort;
    } else if (snap.currentAction) {
      shortVerb = shortVerbForCategory(snap.currentAction.category, copy);
    }
    return timeStr ? `${shortVerb} · ${timeStr}` : shortVerb;
  }

  if (isWaitingBackground) {
    return copy.waitingBackgroundPill(waitingCount);
  }

  // Completed / failed / canceled auto-stage turn without explicit steps
  const stageStats = snap.effectiveStats;
  if (stageStats.total > 0) {
    if (stageStats.failed > 0 || isTurnFailed) {
      return `${stageStats.done}/${stageStats.total} ${copy.failedLabel}`;
    }
    if (stageStats.allDone) {
      return timeStr
        ? `${stageStats.done}/${stageStats.total} · ${timeStr}`
        : `${stageStats.done}/${stageStats.total} ${copy.allDoneLabel}`;
    }
    return `${stageStats.done}/${stageStats.total} ${copy.pausedLabel}`;
  }

  return copy.pluginTitle;
}

export function createProgressPillItem(client: PluginClientContext, store: WorkProgressStore) {
  // Stable popover component identity created once outside render so Paseo never remounts it while open.
  const ProgressPopover = createProgressPopover({
    store,
    openSettings: () => client.openSettings("work-progress"),
  });

  return function ProgressPillItem({
    workspaceId,
    agentId,
    theme,
    openPopover,
  }: PluginComposerPillItemProps) {
    useEffect(() => {
      if (!agentId) return;
      store.scheduleForegroundHydrate(agentId, "focused");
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

    const liveAgent = useAgent(agentId, selectLiveAgentWaiting);
    const workspaceIndicator = useWorkspace(workspaceId, selectWorkspaceIndicator);

    const isRunning = snapshot ? snapshot.isRunning : (liveAgent?.isActive ?? false);
    const directWaitingCount = Math.max(
      snapshot?.waitingCount ?? 0,
      liveAgent?.waitingCount ?? 0,
    );
    const fallbackWorkspaceWaiting =
      !isRunning &&
      directWaitingCount === 0 &&
      workspaceIndicator === "waiting" &&
      store.getWorkspaceAgentCount(workspaceId) <= 1
        ? 1
        : 0;
    const waitingCount = Math.max(directWaitingCount, fallbackWorkspaceWaiting);
    const isWaitingBackground = !isRunning && waitingCount > 0;

    const [nowMs, setNowMs] = useState(() => Date.now());

    useEffect(() => {
      if (!agentId || !isRunning) return;
      setNowMs(Date.now());
      return store.subscribeRunningTick((runningIds, nextNowMs) => {
        if (runningIds.includes(agentId)) {
          setNowMs(nextNowMs);
        }
      });
    }, [agentId, isRunning]);

    const palette = useMemo(() => getProgressPalette(theme), [theme]);

    // Stable spinner icon component keyed only on theme palette colors so 1s label ticks never reset CSS rotation.
    const RunningSpinnerIcon = useMemo(() => {
      const accent = palette.accent;
      const accentRing = palette.accentRing;
      return function ProgressRunningSpinnerIcon({ size }: PluginIconProps) {
        return (
          <SpinnerRing
            size={Math.max(12, Math.min(15, size))}
            strokeWidth={1.9}
            color={accent}
            trackColor={accentRing}
          />
        );
      };
    }, [palette.accent, palette.accentRing]);

    const handlePress = useCallback(() => {
      openPopover(ProgressPopover);
    }, [openPopover]);

    if (!snapshot) {
      if (!isWaitingBackground) {
        return null;
      }
      const copy = getCopy(store.getLocale());
      return (
        <ComposerPill
          icon={makeWaitingRingSvg(palette.warning)}
          label={copy.waitingBackgroundPill(waitingCount)}
          title={copy.pluginTitle}
          onPress={handlePress}
        />
      );
    }

    if (!shouldShowPill(snapshot, settings, waitingCount)) {
      return null;
    }

    const locale = store.getLocale();
    const copy = getCopy(locale);
    const label = buildPillLabelForSnapshot(
      snapshot,
      copy,
      isRunning ? nowMs : snapshot.lastUpdatedAtMs,
      waitingCount,
    );

    let icon: PluginIcon;
    if (snapshot.isRunning) {
      icon = RunningSpinnerIcon;
    } else if (isWaitingBackground) {
      // Static non-spinning SVG icon for waiting-on-background (zero GPU animation overhead).
      icon = makeWaitingRingSvg(palette.warning);
    } else {
      const stats = snapshot.effectiveStats ?? EMPTY_STEP_STATS;
      if (
        stats.failed > 0 ||
        snapshot.agentStatus === "error" ||
        snapshot.lastTurnOutcome === "failed"
      ) {
        icon = makeFailedRingSvg(palette.danger);
      } else if (stats.allDone) {
        icon = makeCompletedRingSvg(palette.success);
      } else if (stats.total > 0) {
        icon = makeProgressRingSvg(stats.percent, palette.accent);
      } else {
        icon = "ListChecks";
      }
    }

    return (
      <ComposerPill
        icon={icon}
        label={label}
        title={copy.pluginTitle}
        onPress={handlePress}
      />
    );
  };
}
