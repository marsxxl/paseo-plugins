import { type PluginCleanup, type PluginTimelineData, settingsRpc } from "@getpaseo/plugin";
import type { PluginClientContext } from "@getpaseo/plugin/client";
import {
  PROGRESS_MILESTONE_KIND,
  PROGRESS_MILESTONE_VERSION,
  ProgressMilestoneDataSchema,
  type TimelineDisplayMode,
  workProgressSettings,
  WorkProgressSettingsSchema,
} from "./shared/contracts";
import { getCopy, resolveLocale } from "./client/i18n";
import { clearIconCache } from "./client/icons";
import { createMilestoneRenderer } from "./client/milestone-card";
import { ProgressPillController } from "./client/pill-controller";
import { buildMilestoneDataFromToolCall } from "./client/progress-parser";
import { WorkProgressStore } from "./client/progress-store";
import { createSettingsScreen } from "./client/settings-screen";
import { disposeAllPopoverGuards } from "./client/web";
import { createWorkspaceProgressBadge } from "./client/workspace-badge";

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
  const copy = getCopy(resolveLocale("auto", client.i18n.locale));
  let disposed = false;
  let hasLiveSettingsUpdate = false;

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
    hasLiveSettingsUpdate = true;
    syncTransformer();
  });

  // Hydrate persisted host settings in a microtask so synchronous contribute() returns promptly.
  void Promise.resolve().then(() => {
    if (disposed) return;
    void client
      .rpc(settingsRpc(workProgressSettings.id).read, {})
      .then((result) => {
        if (disposed || hasLiveSettingsUpdate || result.status !== "ready") return;
        const parsed = WorkProgressSettingsSchema.safeParse(result.values);
        if (parsed.success) {
          store.updateSettings(parsed.data);
        }
      })
      .catch(() => {
        // Fall back to defaults when settings are not yet initialized.
      });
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
  }, 80);

  return () => {
    disposed = true;
    clearTimeout(startTimer);
    runSafeCleanup(unsubSettings);
    runSafeCleanup(unregisterTransformer);
    runSafeCleanup(() => pillController.dispose());
    runSafeCleanup(() => store.dispose());
    runSafeCleanup(disposeAllPopoverGuards);
    runSafeCleanup(clearIconCache);
    runSafeCleanup(removeRenderer);
    runSafeCleanup(removeWorkspaceBadge);
    runSafeCleanup(removeSettingsScreen);
  };
}
