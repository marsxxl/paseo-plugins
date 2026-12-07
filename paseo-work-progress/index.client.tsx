import type { PluginAgentSnapshot, PluginCleanup, PluginTimelineData } from "@getpaseo/plugin";
import {
  type AgentRef,
  type PluginClientContext,
  type PluginComposer,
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

interface UnmatchedComposerScan {
  agentRefs: readonly AgentRef[];
  target: PluginComposer;
  context: PluginComposer["context"];
  provider: string | null;
  model: string | null;
  mode: string | null;
}

function isSameUnmatchedScan(
  prev: UnmatchedComposerScan | null,
  agentRefs: readonly AgentRef[],
  target: PluginComposer,
): boolean {
  return Boolean(
    prev &&
      prev.target === target &&
      prev.agentRefs === agentRefs &&
      prev.context === target.context &&
      prev.provider === target.agent.provider &&
      prev.model === target.agent.model &&
      prev.mode === target.agent.mode,
  );
}

function resolveComposerAgentId(
  client: PluginClientContext,
  target: PluginComposer,
  agentRefs: readonly AgentRef[],
  preferredId: string | null,
  propAgentId: string | null,
  isOwnComposer: boolean,
): string | null {
  if (isOwnComposer && propAgentId) return propAgentId;
  if (preferredId) {
    const resolvedPrev = client.composers({ agentId: preferredId });
    if (resolvedPrev.length > 0 && resolvedPrev[0] === target) {
      return preferredId;
    }
  }
  for (const ref of agentRefs) {
    const resolved = client.composers({ agentId: ref.id });
    if (resolved.length > 0 && resolved[0] === target) {
      return ref.id;
    }
  }
  return null;
}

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

    const lastOwnTargetRef = useRef<PluginComposer | null>(null);
    const matchedOwnIdRef = useRef<string | null>(null);
    const unmatchedOwnRef = useRef<UnmatchedComposerScan | null>(null);

    const lastFocusedTargetRef = useRef<PluginComposer | null>(null);
    const matchedFocusedIdRef = useRef<string | null>(null);
    const unmatchedFocusedRef = useRef<UnmatchedComposerScan | null>(null);

    const runtimeProps = props as PluginComposerItemProps & {
      agentId?: unknown;
    };
    const propAgentId =
      typeof runtimeProps.agentId === "string" && runtimeProps.agentId
        ? runtimeProps.agentId
        : null;

    const focusedComposer = focusedComposers[0] ?? null;

    useEffect(() => {
      // 1. Track newly focused agent composer (handles keep-alive tab switches via focus,
      //    including rapid A -> B -> A switches where focusedComposer returns to own composer).
      let handledOwnAsFocused = false;
      if (focusedComposer && focusedComposer.context === "agent") {
        const isOwn = focusedComposer === composer;
        const focusedChanged = focusedComposer !== lastFocusedTargetRef.current;
        const prevFocusedId = matchedFocusedIdRef.current;
        if (!focusedChanged && prevFocusedId !== null) {
          if (isOwn) {
            handledOwnAsFocused = true;
          }
        } else if (prevFocusedId !== null) {
          // O(1) keystroke fast path: same agent composer object recreated due to prompt edits.
          const sameAsPrev =
            (isOwn && propAgentId !== null && propAgentId === prevFocusedId) ||
            client.composers({ agentId: prevFocusedId })[0] === focusedComposer;
          if (sameAsPrev) {
            lastFocusedTargetRef.current = focusedComposer;
            if (isOwn) {
              lastOwnTargetRef.current = composer;
              matchedOwnIdRef.current = prevFocusedId;
              unmatchedOwnRef.current = null;
              handledOwnAsFocused = true;
            }
          } else if (!isSameUnmatchedScan(unmatchedFocusedRef.current, agentRefs, focusedComposer)) {
            const preferred = isOwn ? matchedOwnIdRef.current : null;
            const id = resolveComposerAgentId(
              client,
              focusedComposer,
              agentRefs,
              preferred,
              propAgentId,
              isOwn,
            );
            lastFocusedTargetRef.current = focusedComposer;
            if (id) {
              matchedFocusedIdRef.current = id;
              unmatchedFocusedRef.current = null;
              if (isOwn) {
                lastOwnTargetRef.current = composer;
                matchedOwnIdRef.current = id;
                unmatchedOwnRef.current = null;
                handledOwnAsFocused = true;
              }
              store.scheduleForegroundHydrate(id, "focused");
            } else {
              matchedFocusedIdRef.current = null;
              unmatchedFocusedRef.current = {
                agentRefs,
                target: focusedComposer,
                context: focusedComposer.context,
                provider: focusedComposer.agent.provider,
                model: focusedComposer.agent.model,
                mode: focusedComposer.agent.mode,
              };
            }
          }
        } else if (!isSameUnmatchedScan(unmatchedFocusedRef.current, agentRefs, focusedComposer)) {
          const preferred = isOwn ? matchedOwnIdRef.current : null;
          const id = resolveComposerAgentId(
            client,
            focusedComposer,
            agentRefs,
            preferred,
            propAgentId,
            isOwn,
          );
          lastFocusedTargetRef.current = focusedComposer;
          if (id) {
            matchedFocusedIdRef.current = id;
            unmatchedFocusedRef.current = null;
            if (isOwn) {
              lastOwnTargetRef.current = composer;
              matchedOwnIdRef.current = id;
              unmatchedOwnRef.current = null;
              handledOwnAsFocused = true;
            }
            store.scheduleForegroundHydrate(id, "focused");
          } else {
            matchedFocusedIdRef.current = null;
            unmatchedFocusedRef.current = {
              agentRefs,
              target: focusedComposer,
              context: focusedComposer.context,
              provider: focusedComposer.agent.provider,
              model: focusedComposer.agent.model,
              mode: focusedComposer.agent.mode,
            };
          }
        }
      } else {
        lastFocusedTargetRef.current = null;
        matchedFocusedIdRef.current = null;
        unmatchedFocusedRef.current = null;
      }

      if (handledOwnAsFocused) {
        return;
      }

      // 2. Track this mounted host composer itself (handles sidebar switches between idle
      //    sessions where the textarea is unfocused). Uses "mounted" priority so a hidden
      //    keep-alive tab cannot clobber a pending focused agent's hydrate slot.
      if (composer.context !== "agent") {
        lastOwnTargetRef.current = composer;
        matchedOwnIdRef.current = null;
        unmatchedOwnRef.current = null;
        return;
      }
      const prevOwnId = matchedOwnIdRef.current;
      if (propAgentId !== null && propAgentId === prevOwnId) {
        lastOwnTargetRef.current = composer;
        return;
      }
      const ownChanged =
        composer !== lastOwnTargetRef.current ||
        (propAgentId !== null && propAgentId !== prevOwnId);
      if (!ownChanged && prevOwnId !== null) {
        return;
      }
      if (
        prevOwnId !== null &&
        propAgentId === null &&
        client.composers({ agentId: prevOwnId })[0] === composer
      ) {
        lastOwnTargetRef.current = composer;
        return;
      }
      if (
        prevOwnId === null &&
        isSameUnmatchedScan(unmatchedOwnRef.current, agentRefs, composer)
      ) {
        return;
      }
      const ownId = resolveComposerAgentId(
        client,
        composer,
        agentRefs,
        prevOwnId,
        propAgentId,
        true,
      );
      lastOwnTargetRef.current = composer;
      if (ownId) {
        matchedOwnIdRef.current = ownId;
        unmatchedOwnRef.current = null;
        store.scheduleForegroundHydrate(ownId, "mounted");
      } else {
        matchedOwnIdRef.current = null;
        unmatchedOwnRef.current = {
          agentRefs,
          target: composer,
          context: composer.context,
          provider: composer.agent.provider,
          model: composer.agent.model,
          mode: composer.agent.mode,
        };
      }
    }, [agentRefs, composer, focusedComposer, propAgentId]);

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
