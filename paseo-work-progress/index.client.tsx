import type { PluginAgentSnapshot, PluginCleanup, PluginTimelineData } from "@getpaseo/plugin";
import {
  type PluginClientContext,
  type PluginComposerItemProps,
  useAgents,
  useComposer,
  useComposers,
  useSettings,
} from "@getpaseo/plugin/client";
import { useEffect, useRef } from "react";
import {
  PROGRESS_MILESTONE_KIND,
  PROGRESS_MILESTONE_VERSION,
  ProgressMilestoneDataSchema,
  type TimelineDisplayMode,
  workProgressSettings,
} from "./shared/contracts";
import { getCopy, resolveLocale } from "./client/i18n";
import { clearIconCache } from "./client/icons";
import { createMilestoneRenderer } from "./client/milestone-card";
import { ProgressPillController } from "./client/pill-controller";
import { buildMilestoneDataFromToolCall } from "./client/progress-parser";
import { WorkProgressStore } from "./client/progress-store";
import { createSettingsScreen } from "./client/settings-screen";
import { removeSpinnerStyles } from "./client/web";
import { createWorkspaceProgressBadge } from "./client/workspace-badge";

const ACTIVE_AGENTS_QUERY = {
  where: (a: PluginAgentSnapshot) => !a.background,
};

function createSettingsBridge(client: PluginClientContext, store: WorkProgressStore) {
  return function SettingsBridge(props: PluginComposerItemProps) {
    const state = useSettings(workProgressSettings);
    const readyRevision = state.status === "ready" ? state.revision : null;
    const readyValues = state.status === "ready" ? state.values : null;

    useEffect(() => {
      if (state.status !== "ready" || !readyValues) return;
      store.hydrateFromSettings(readyValues);
    }, [state.status, readyRevision, readyValues]);

    const composer = useComposer();
    const focusedComposers = useComposers({ focused: true });
    const agentRefs = useAgents(ACTIVE_AGENTS_QUERY);
    const matchedAgentIdRef = useRef<string | null>(null);
    const composerRef = useRef(composer);
    composerRef.current = composer;
    const lastMissedScanKeyRef = useRef<string | null>(null);

    const runtimeProps = props as PluginComposerItemProps & {
      agentId?: unknown;
    };
    const propAgentId =
      typeof runtimeProps.agentId === "string" && runtimeProps.agentId
        ? runtimeProps.agentId
        : null;

    const focusedComposer = focusedComposers[0] ?? null;
    const composerContext = composer.context;
    const agentIdsKey = agentRefs.map((ref) => ref.id).join("\0");

    useEffect(() => {
      const currentComposer = composerRef.current;
      const target =
        focusedComposer ?? (composerContext === "agent" ? currentComposer : null);
      if (!target || target.context !== "agent") return;

      // Fast path when host supplies runtime agentId directly on props.
      if (target === currentComposer && propAgentId) {
        lastMissedScanKeyRef.current = null;
        matchedAgentIdRef.current = propAgentId;
        store.scheduleForegroundHydrate(propAgentId);
        return;
      }

      // O(1) fast path on prompt edits when the active agent hasn't changed.
      const prevId = matchedAgentIdRef.current;
      if (prevId) {
        const resolvedPrev = client.composers({ agentId: prevId });
        if (resolvedPrev.length > 0 && resolvedPrev[0] === target) {
          store.scheduleForegroundHydrate(prevId);
          return;
        }
        lastMissedScanKeyRef.current = null;
      } else {
        const scanKey = `${agentIdsKey}|${composerContext}|${Boolean(focusedComposer)}|${target.agent.provider ?? ""}|${target.agent.model ?? ""}`;
        if (lastMissedScanKeyRef.current === scanKey) {
          return;
        }
        lastMissedScanKeyRef.current = scanKey;
      }

      for (const ref of agentRefs) {
        const resolved = client.composers({ agentId: ref.id });
        if (resolved.length > 0 && resolved[0] === target) {
          lastMissedScanKeyRef.current = null;
          matchedAgentIdRef.current = ref.id;
          store.scheduleForegroundHydrate(ref.id);
          return;
        }
      }
    }, [agentIdsKey, agentRefs, composerContext, focusedComposer, propAgentId]);

    return null;
  };
}

function runSafeCleanup(fn: (() => unknown) | null | undefined): void {
  if (!fn) return;
  try {
    const res = fn();
    if (res && typeof (res as Promise<unknown>).catch === "function") {
      void (res as Promise<unknown>).catch(() => {});
    }
  } catch {
    // Isolate cleanup failures so every remaining resource is released.
  }
}

export default function contribute(client: PluginClientContext) {
  const store = new WorkProgressStore(client);
  const pillController = new ProgressPillController(client, store);
  const copy = getCopy(resolveLocale(store.getSettings().language, client.i18n.locale));
  let disposed = false;

  const SettingsBridge = createSettingsBridge(client, store);
  const MilestoneCard = createMilestoneRenderer(store);
  const WorkspaceProgressBadge = createWorkspaceProgressBadge(store);
  const SettingsScreen = createSettingsScreen(store);

  let removeTransformer: PluginCleanup | null = null;
  let registeredMode: TimelineDisplayMode | null = null;

  const unregisterTransformer = () => {
    if (!removeTransformer) return;
    const cleanup = removeTransformer;
    removeTransformer = null;
    runSafeCleanup(cleanup);
  };

  // Paseo caches timeline transform results until the transformer registration changes.
  // Re-registering (or unregistering for "original") on timelineMode changes invalidates that cache.
  const syncTransformer = () => {
    if (disposed) {
      unregisterTransformer();
      return;
    }

    const mode = store.getSettings().timelineMode;
    if (mode === registeredMode) return;
    registeredMode = mode;

    unregisterTransformer();
    if (mode === "original") {
      return;
    }

    removeTransformer = client.addTimelineTransformer({
      id: "work-progress-steps",
      query: { itemType: "tool_call" },
      transform({ item, phase }) {
        const data = buildMilestoneDataFromToolCall(item, phase);
        if (!data) {
          return undefined;
        }

        if (mode === "hidden") {
          return { items: [] };
        }

        return {
          items: [
            {
              type: "plugin",
              id: `work-progress-${item.callId}`,
              kind: PROGRESS_MILESTONE_KIND,
              version: PROGRESS_MILESTONE_VERSION,
              data: data as unknown as PluginTimelineData,
            },
          ],
        };
      },
    });
  };

  syncTransformer();
  const unsubSettings = store.subscribeSettings(() => {
    syncTransformer();
  });

  const removeSettingsBridge = client.addComposerItem({
    id: "work-progress-settings-bridge",
    Component: SettingsBridge,
  });

  const removeRenderer = client.addTimelineRenderer({
    kind: PROGRESS_MILESTONE_KIND,
    version: PROGRESS_MILESTONE_VERSION,
    schema: ProgressMilestoneDataSchema,
    Component: MilestoneCard,
  });

  const removeWorkspaceBadge = client.addWorkspaceRowBadgeItem({
    id: "work-progress-badge",
    title: copy.sidebarBadgeTitle,
    icon: "ListChecks",
    Component: WorkspaceProgressBadge,
  });

  const removeSettingsScreen = client.addSettingsScreen({
    id: "work-progress",
    title: copy.pluginTitle,
    icon: "ListChecks",
    Component: SettingsScreen,
  });

  pillController.start();
  // Defer store.start() slightly off initial synchronous contribute() so first-paint / theme work runs first.
  const startTimer = setTimeout(() => {
    if (disposed) return;
    void store.start();
  }, 16);

  return () => {
    disposed = true;
    clearTimeout(startTimer);
    runSafeCleanup(unsubSettings);
    runSafeCleanup(unregisterTransformer);
    runSafeCleanup(() => pillController.dispose());
    runSafeCleanup(() => store.dispose());
    runSafeCleanup(removeSpinnerStyles);
    runSafeCleanup(clearIconCache);
    runSafeCleanup(removeSettingsBridge);
    runSafeCleanup(removeRenderer);
    runSafeCleanup(removeWorkspaceBadge);
    runSafeCleanup(removeSettingsScreen);
  };
}
