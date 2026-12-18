import type { PluginCleanup, PluginTimelineData } from "@getpaseo/plugin";
import type { PluginClientContext } from "@getpaseo/plugin/client";
import {
  PROGRESS_MILESTONE_KIND,
  PROGRESS_MILESTONE_VERSION,
  ProgressMilestoneDataSchema,
  type TimelineDisplayMode,
} from "./shared/contracts";
import { createWorkProgressChatFooter } from "./client/chat-footer";
import { getCopy, resolveLocale } from "./client/i18n";
import { clearIconCache } from "./client/icons";
import { createMilestoneRenderer } from "./client/milestone-card";
import {
  buildMilestoneDataFromTodoItem,
  buildMilestoneDataFromToolCall,
} from "./client/progress-parser";
import { createProgressPillItem } from "./client/progress-pill";
import { disposePopoverTickTimers } from "./client/progress-popover";
import { WorkProgressStore } from "./client/progress-store";
import { createSettingsScreen } from "./client/settings-screen";
import { disposeCenterWebToast, removeSpinnerStyles } from "./client/web";
import { createWorkspaceProgressBadge } from "./client/workspace-badge";

type TransformerKind = "original" | "hidden" | "rendered";

function toTransformerKind(mode: TimelineDisplayMode): TransformerKind {
  if (mode === "original") return "original";
  if (mode === "hidden") return "hidden";
  return "rendered";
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
  const copy = getCopy(resolveLocale(store.getSettings().language, client.i18n.locale));
  let disposed = false;

  const ProgressPillItem = createProgressPillItem(client, store);
  const MilestoneCard = createMilestoneRenderer(store);
  const WorkspaceProgressBadge = createWorkspaceProgressBadge(store);
  const ChatFooterItem = createWorkProgressChatFooter(store);
  const SettingsScreen = createSettingsScreen(store);

  let removeToolTransformer: PluginCleanup | null = null;
  let removeTodoTransformer: PluginCleanup | null = null;
  let registeredKind: TransformerKind | null = null;

  const unregisterTransformer = () => {
    if (removeToolTransformer) {
      const cleanup = removeToolTransformer;
      removeToolTransformer = null;
      runSafeCleanup(cleanup);
    }
    if (removeTodoTransformer) {
      const cleanup = removeTodoTransformer;
      removeTodoTransformer = null;
      runSafeCleanup(cleanup);
    }
  };

  // Paseo caches timeline transform results until the transformer registration changes.
  // Both "milestone" and "compact" emit the identical progress-milestone payload, so only
  // transitions to/from "original" or "hidden" need transformer re-registration.
  const syncTransformer = () => {
    if (disposed) {
      unregisterTransformer();
      return;
    }

    const kind = toTransformerKind(store.getSettings().timelineMode);
    if (kind === registeredKind) return;
    registeredKind = kind;

    unregisterTransformer();
    if (kind === "original") {
      return;
    }

    removeToolTransformer = client.addTimelineTransformer({
      id: "work-progress-steps",
      query: { itemType: "tool_call" },
      transform({ item, phase }) {
        const data = buildMilestoneDataFromToolCall(item, phase);
        if (!data) {
          return undefined;
        }

        if (kind === "hidden") {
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

    removeTodoTransformer = client.addTimelineTransformer({
      id: "work-progress-todos",
      query: { itemType: "todo" },
      transform({ item, phase }) {
        const data = buildMilestoneDataFromTodoItem(item, phase);
        if (!data) {
          return undefined;
        }

        if (kind === "hidden") {
          return { items: [] };
        }

        return {
          items: [
            {
              type: "plugin",
              id: `work-progress-${data.callId}`,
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

  const removeComposerPill = client.addComposerPillItem({
    id: "progress",
    title: copy.pluginTitle,
    Component: ProgressPillItem,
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

  const removeChatFooter =
    typeof client.addChatFooterItem === "function"
      ? client.addChatFooterItem({
          id: "work-progress-footer",
          Component: ChatFooterItem,
        })
      : () => {};

  const removeSettingsScreen = client.addSettingsScreen({
    id: "work-progress",
    title: copy.pluginTitle,
    icon: "ListChecks",
    Component: SettingsScreen,
  });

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
    runSafeCleanup(removeComposerPill);
    runSafeCleanup(disposePopoverTickTimers);
    runSafeCleanup(() => store.dispose());
    runSafeCleanup(() => removeSpinnerStyles(true));
    runSafeCleanup(disposeCenterWebToast);
    runSafeCleanup(clearIconCache);
    runSafeCleanup(removeRenderer);
    runSafeCleanup(removeWorkspaceBadge);
    runSafeCleanup(removeChatFooter);
    runSafeCleanup(removeSettingsScreen);
  };
}
