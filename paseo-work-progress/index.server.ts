import type { PluginServerContext } from "@getpaseo/plugin/server";
import {
  DEFAULT_WORK_PROGRESS_SETTINGS,
  workProgressSettings,
  type WorkProgressSettingsValues,
} from "./shared/contracts";

const PROGRESS_GUIDANCE_ZH =
  "For any task that involves multi-step research, investigation, debugging, analysis, or code changes (typically 2 or more tool calls), proactively call your progress/plan tool (update_steps, TodoWrite, TaskCreate/TaskUpdate, or update_plan) early with 3 to 6 concise stage steps, and update step statuses (in_progress / done) as work advances. When the user is communicating in Chinese, write all step titles, activeForm labels, and plan notes in concise Simplified Chinese (简体中文), keeping code identifiers, file paths, and command names as-is.";

const PROGRESS_GUIDANCE_EN =
  "For any task that involves multi-step research, investigation, debugging, analysis, or code changes (typically 2 or more tool calls), proactively call your progress/plan tool (update_steps, TodoWrite, TaskCreate/TaskUpdate, or update_plan) early with 3 to 6 concise stage steps, and update step statuses (in_progress / done) as work advances.";

export default function contribute(server: PluginServerContext) {
  const settingsHandle = server.registerSettings(workProgressSettings);
  let currentSettings: WorkProgressSettingsValues = DEFAULT_WORK_PROGRESS_SETTINGS;
  let hasLiveSettingsUpdate = false;
  let disposed = false;
  let removeOpenHook: (() => void) | null = null;

  const unregisterOpenHook = () => {
    if (!removeOpenHook) return;
    const cleanup = removeOpenHook;
    removeOpenHook = null;
    try {
      cleanup();
    } catch {
      // Ignore hook cleanup errors.
    }
  };

  const syncOpenHook = () => {
    if (disposed || !currentSettings.injectGuidance) {
      unregisterOpenHook();
      return;
    }
    if (removeOpenHook) return;
    removeOpenHook = server.addHook("agent.open.before", async ({ request }) => {
      if (request.background || (request as { purpose?: string }).purpose === "history") return;
      await settingsReady;
      if (!currentSettings.injectGuidance) return;
      const instruction =
        currentSettings.forceChineseSteps && currentSettings.language !== "en"
          ? PROGRESS_GUIDANCE_ZH
          : PROGRESS_GUIDANCE_EN;
      const existing = request.appendSystemPrompt ?? [];
      if (
        existing.includes(PROGRESS_GUIDANCE_ZH) ||
        existing.includes(PROGRESS_GUIDANCE_EN)
      ) {
        return;
      }
      return {
        ...request,
        appendSystemPrompt: [...existing, instruction],
      };
    });
  };

  const settingsReady = settingsHandle
    .read()
    .then((state) => {
      if (disposed) return;
      if (!hasLiveSettingsUpdate && state.status === "ready") {
        currentSettings = state.values;
      }
      syncOpenHook();
    })
    .catch(() => {
      // Keep default settings if unreadable.
    });

  const unsubSettings = settingsHandle.subscribe((state) => {
    if (disposed) return;
    if (state.status === "ready") {
      hasLiveSettingsUpdate = true;
      currentSettings = state.values;
      syncOpenHook();
    }
  });

  // Register immediately while DEFAULT_WORK_PROGRESS_SETTINGS.injectGuidance is true
  // so an agent opened before settingsReady resolves does not miss guidance;
  // settingsReady unregisters it automatically when persisted injectGuidance is false.
  syncOpenHook();

  return () => {
    disposed = true;
    try {
      unsubSettings();
    } catch {
      // Ignore settings unsubscribe errors.
    }
    unregisterOpenHook();
  };
}
