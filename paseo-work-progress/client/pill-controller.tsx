import type {
  PluginButtonIconProps,
  PluginButtonRegistration,
  PluginClientContext,
} from "@getpaseo/plugin/client";
import { Icon } from "@getpaseo/plugin/client/ui";
import { useCallback, useSyncExternalStore } from "react";
import type { WorkProgressSettingsValues } from "../shared/contracts";
import { formatCompactPillDuration, getCopy } from "./i18n";
import {
  makeCompletedRingSvg,
  makeFailedRingSvg,
  makeProgressRingSvg,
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

interface PillEntry {
  workspaceId: string;
  registration: PluginButtonRegistration;
  lastVisible: boolean;
  lastLabel: string;
  lastTitle: string;
}

const PILL_BUTTON_ID_PREFIX = "work-progress";
const NOOP_UNSUBSCRIBE = () => {};
const EMPTY_STEP_STATS = computeStepStats([]);

function fnv1aHash32(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36).padStart(6, "0");
}

/**
 * Paseo plugin button IDs must match lowercase [a-z0-9-] (underscores throw).
 * Giving every agent its own unique button ID with a short FNV-1a suffix avoids
 * both cross-agent popover collisions and sanitization collisions (e.g. a_1 vs a-1).
 */
function buildAgentPillId(agentId: string): string {
  const sanitized = agentId
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  const hash = fnv1aHash32(agentId);
  return sanitized
    ? `${PILL_BUTTON_ID_PREFIX}-${sanitized}-${hash}`
    : `${PILL_BUTTON_ID_PREFIX}-${hash}`;
}

function createProgressPillIcon(store: WorkProgressStore) {
  return function ProgressPillIcon(props: PluginButtonIconProps) {
    const { size, color, theme } = props;
    const agentId = props.context === "agent" ? props.agentId : "";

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

    const palette = getProgressPalette(theme);

    if (snapshot?.isRunning) {
      return (
        <SpinnerRing
          size={Math.max(12, Math.min(15, size))}
          strokeWidth={1.9}
          color={palette.accent}
          trackColor={palette.accentRing}
        />
      );
    }

    const stats = snapshot?.effectiveStats ?? EMPTY_STEP_STATS;

    if (
      stats.failed > 0 ||
      snapshot?.agentStatus === "error" ||
      snapshot?.lastTurnOutcome === "failed"
    ) {
      return <Icon icon={makeFailedRingSvg(palette.danger)} size={size} color={palette.danger} />;
    }

    if (stats.allDone) {
      return (
        <Icon icon={makeCompletedRingSvg(palette.success)} size={size} color={palette.success} />
      );
    }

    if (stats.total > 0) {
      return (
        <Icon
          icon={makeProgressRingSvg(stats.percent, palette.accent)}
          size={size}
          color={color}
        />
      );
    }

    return <Icon name="ListChecks" size={size} color={color} />;
  };
}

export function shouldShowPill(
  snap: AgentProgressSnapshot,
  settings: WorkProgressSettingsValues,
): boolean {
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
): string {
  const stats = snap.stepStats;
  const elapsedMs = getTurnElapsedMs(snap, nowMs);
  const timeStr = formatCompactPillDuration(elapsedMs);
  const isTurnFailed = snap.agentStatus === "error" || snap.lastTurnOutcome === "failed";

  if (stats.total > 0) {
    if (snap.isRunning) {
      const stepNum = `${stats.currentIndex}/${stats.total}`;
      return timeStr ? `${stepNum} · ${timeStr}` : `${stepNum} ${copy.workingShort}`;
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

  // Fallback pill when running without explicit steps: crisp 2-char verb + compact clock (e.g. "搜索 · 11s" / "搜索 · 01:18")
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

export class ProgressPillController {
  private readonly client: PluginClientContext;
  private readonly store: WorkProgressStore;
  private readonly pills = new Map<string, PillEntry>();
  private readonly IconComponent: ReturnType<typeof createProgressPillIcon>;
  private readonly PopoverContent: ReturnType<typeof createProgressPopover>;
  private unsubAgentChanges: (() => void) | null = null;
  private unsubRunningTick: (() => void) | null = null;
  private disposed = false;

  constructor(client: PluginClientContext, store: WorkProgressStore) {
    this.client = client;
    this.store = store;
    this.IconComponent = createProgressPillIcon(store);
    this.PopoverContent = createProgressPopover({
      store,
      openSettings: () => client.openSettings("work-progress"),
    });
  }

  start(): void {
    if (this.disposed || this.unsubAgentChanges) return;
    this.unsubAgentChanges = this.store.subscribeAgentChanges((agentId) => {
      this.syncAgent(agentId);
    });
    this.unsubRunningTick = this.store.subscribeRunningTick((runningAgentIds, nowMs) => {
      for (const agentId of runningAgentIds) {
        this.syncAgent(agentId, nowMs);
      }
    });
    const nowMs = Date.now();
    for (const snap of this.store.getAllAgentSnapshots()) {
      this.syncAgent(snap.agentId, nowMs);
    }
  }

  dispose(): void {
    this.disposed = true;
    this.unsubAgentChanges?.();
    this.unsubAgentChanges = null;
    this.unsubRunningTick?.();
    this.unsubRunningTick = null;
    for (const entry of this.pills.values()) {
      try {
        entry.registration.remove();
      } catch {
        // Ignore pill removal errors during disposal.
      }
    }
    this.pills.clear();
  }

  private registerPill(
    agentId: string,
    workspaceId: string,
    title: string,
    label: string,
    visible: boolean,
  ): void {
    try {
      const registration = this.client.addComposerPill({
        id: buildAgentPillId(agentId),
        workspaceId,
        agentId,
        button: {
          title,
          label,
          icon: this.IconComponent,
          visible,
          behavior: {
            kind: "popover",
            Content: this.PopoverContent,
          },
        },
      });
      this.pills.set(agentId, {
        workspaceId,
        registration,
        lastVisible: visible,
        lastLabel: label,
        lastTitle: title,
      });
    } catch {
      // Never let one invalid/rejected pill registration abort sync for remaining agents.
    }
  }

  private syncAgent(agentId: string, nowMs = Date.now()): void {
    if (this.disposed) return;
    const snap = this.store.getAgentSnapshot(agentId);
    const existing = this.pills.get(agentId);

    if (!snap || !snap.workspaceId) {
      if (existing) {
        existing.registration.remove();
        this.pills.delete(agentId);
      }
      return;
    }

    const settings = this.store.getSettings();
    const visible = shouldShowPill(snap, settings);

    if (!existing) {
      if (!visible) return;
      const copy = getCopy(this.store.getLocale());
      const label = buildPillLabelForSnapshot(snap, copy, nowMs);
      this.registerPill(agentId, snap.workspaceId, copy.pluginTitle, label, visible);
      return;
    }

    const copy = getCopy(this.store.getLocale());
    const label = buildPillLabelForSnapshot(snap, copy, nowMs);

    if (existing.workspaceId !== snap.workspaceId) {
      existing.registration.remove();
      this.pills.delete(agentId);
      if (visible) {
        this.registerPill(agentId, snap.workspaceId, copy.pluginTitle, label, visible);
      }
      return;
    }

    if (
      existing.lastVisible !== visible ||
      existing.lastLabel !== label ||
      existing.lastTitle !== copy.pluginTitle
    ) {
      existing.lastVisible = visible;
      existing.lastLabel = label;
      existing.lastTitle = copy.pluginTitle;
      existing.registration.update({
        title: copy.pluginTitle,
        label,
        visible,
      });
    }
  }
}
