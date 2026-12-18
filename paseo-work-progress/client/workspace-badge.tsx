import type { PluginWorkspaceSnapshot, WorkspaceIndicator } from "@getpaseo/plugin";
import {
  useWorkspace,
  type PluginWorkspaceRowBadgeItemProps,
} from "@getpaseo/plugin/client";
import { WorkspaceRowBadge } from "@getpaseo/plugin/client/ui";
import { useCallback, useEffect, useSyncExternalStore } from "react";
import { getCopy } from "./i18n";
import type { WorkProgressStore } from "./progress-store";
import { useHydrateWorkProgressSettings } from "./settings-screen";

interface WorkspaceBadgeMeta {
  archivingAt: string | null;
  indicator: WorkspaceIndicator;
}

function selectWorkspaceBadgeMeta(w: PluginWorkspaceSnapshot): WorkspaceBadgeMeta {
  return {
    archivingAt: w.archivingAt ?? null,
    indicator: w.indicator,
  };
}

function sameWorkspaceBadgeMeta(
  a: WorkspaceBadgeMeta | null,
  b: WorkspaceBadgeMeta | null,
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.archivingAt === b.archivingAt && a.indicator === b.indicator;
}

export function createWorkspaceProgressBadge(store: WorkProgressStore) {
  return function WorkspaceProgressBadge({
    workspaceId,
    host,
  }: PluginWorkspaceRowBadgeItemProps) {
    useHydrateWorkProgressSettings(store);

    useEffect(() => {
      if (host?.id) {
        store.setHostId(host.id);
      }
    }, [host?.id]);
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
    const wsMeta = useWorkspace(workspaceId, selectWorkspaceBadgeMeta, sameWorkspaceBadgeMeta);

    if (!settings.showSidebarBadge || wsMeta?.archivingAt) {
      return null;
    }

    if (wsMeta?.indicator === "needs_input") {
      const copy = getCopy(store.getLocale());
      return (
        <WorkspaceRowBadge
          icon="AlertCircle"
          label={copy.needsInputPill}
          tone="warning"
        />
      );
    }

    if (!snapshot) {
      if (wsMeta?.indicator === "waiting") {
        const copy = getCopy(store.getLocale());
        return (
          <WorkspaceRowBadge
            icon="Clock"
            label={copy.waitingBackgroundBadge(1)}
            tone="warning"
          />
        );
      }
      return null;
    }

    const isTurnFailed =
      snapshot.agentStatus === "error" || snapshot.lastTurnOutcome === "failed";
    const stats = snapshot.stepStats;

    if (!snapshot.isRunning && (snapshot.isWaitingBackground || wsMeta?.indicator === "waiting")) {
      const copy = getCopy(store.getLocale());
      return (
        <WorkspaceRowBadge
          icon="Clock"
          label={copy.waitingBackgroundBadge(Math.max(1, snapshot.waitingCount))}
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

      if (settings.showWhenIdle) {
        if (stats.allDone) {
          return (
            <WorkspaceRowBadge
              icon="Check"
              label={`${stats.done}/${stats.total}`}
              tone="success"
            />
          );
        }
        return (
          <WorkspaceRowBadge
            icon="ListChecks"
            label={stats.allSkipped ? `0/${stats.total}` : `${stats.done}/${stats.total}`}
            tone="muted"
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

    if (settings.showWhenIdle) {
      if (stageStats.allDone) {
        return (
          <WorkspaceRowBadge
            icon="Check"
            label={`${stageStats.done}/${stageStats.total}`}
            tone="success"
          />
        );
      }
      return (
        <WorkspaceRowBadge
          icon="ListChecks"
          label={`${stageStats.done}/${stageStats.total}`}
          tone="muted"
        />
      );
    }

    return null;
  };
}
