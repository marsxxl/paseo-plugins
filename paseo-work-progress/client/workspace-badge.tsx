import type { PluginWorkspaceRowBadgeItemProps } from "@getpaseo/plugin/client";
import { WorkspaceRowBadge } from "@getpaseo/plugin/client/ui";
import { useCallback, useSyncExternalStore } from "react";
import { getCopy } from "./i18n";
import type { WorkProgressStore } from "./progress-store";

export function createWorkspaceProgressBadge(store: WorkProgressStore) {
  return function WorkspaceProgressBadge({
    workspaceId,
  }: PluginWorkspaceRowBadgeItemProps) {
    const subscribeSettings = useCallback(
      (onChange: () => void) => store.subscribeSettings(onChange),
      [],
    );
    const getSettings = useCallback(() => store.getSettings(), []);
    const settings = useSyncExternalStore(subscribeSettings, getSettings);

    const subscribeWorkspace = useCallback(
      (onChange: () => void) => store.subscribeWorkspace(workspaceId, onChange),
      [workspaceId],
    );
    const getWorkspaceSnapshot = useCallback(
      () => store.getWorkspaceBestSnapshot(workspaceId),
      [workspaceId],
    );
    const snapshot = useSyncExternalStore(subscribeWorkspace, getWorkspaceSnapshot);

    if (!settings.showSidebarBadge || !snapshot) {
      return null;
    }

    const isTurnFailed =
      snapshot.agentStatus === "error" || snapshot.lastTurnOutcome === "failed";
    const stats = snapshot.stepStats;

    if (!snapshot.isRunning && snapshot.isWaitingBackground) {
      const copy = getCopy(store.getLocale());
      return (
        <WorkspaceRowBadge
          icon="Clock"
          label={copy.waitingBackgroundBadge(snapshot.waitingCount)}
          tone="warning"
        />
      );
    }

    if (stats.total > 0) {
      if (snapshot.isRunning) {
        return (
          <WorkspaceRowBadge
            icon="ListChecks"
            label={`${stats.currentIndex}/${stats.total}`}
            tone="info"
          />
        );
      }

      if (stats.failed > 0 || isTurnFailed) {
        return (
          <WorkspaceRowBadge
            icon="AlertCircle"
            label={`${stats.done}/${stats.total}`}
            tone="danger"
          />
        );
      }

      if (stats.allDone && settings.showWhenIdle) {
        return (
          <WorkspaceRowBadge
            icon="Check"
            label={`${stats.done}/${stats.total}`}
            tone="success"
          />
        );
      }

      return null;
    }

    if (!settings.showWithoutSteps) {
      return null;
    }

    const copy = getCopy(store.getLocale());
    const stageStats = snapshot.effectiveStats;

    if (snapshot.isRunning) {
      return (
        <WorkspaceRowBadge
          icon="ListChecks"
          label={copy.workspaceStageBadge(Math.max(1, stageStats.total))}
          tone="info"
        />
      );
    }

    if (stageStats.total === 0 || snapshot.recentActions.length === 0) {
      return null;
    }

    if (stageStats.failed > 0 || isTurnFailed) {
      return (
        <WorkspaceRowBadge
          icon="AlertCircle"
          label={`${stageStats.done}/${stageStats.total}`}
          tone="danger"
        />
      );
    }

    if (stageStats.allDone && settings.showWhenIdle) {
      return (
        <WorkspaceRowBadge
          icon="Check"
          label={`${stageStats.done}/${stageStats.total}`}
          tone="success"
        />
      );
    }

    return null;
  };
}
