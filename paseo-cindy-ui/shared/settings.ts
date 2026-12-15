import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

export const LanguagePrefSchema = z.enum(["auto", "zh-CN", "en"]);
export type LanguagePref = z.infer<typeof LanguagePrefSchema>;

export const SidebarGroupingSchema = z.enum(["project", "status"]);
export type SidebarGrouping = z.infer<typeof SidebarGroupingSchema>;

export const ModelFavoriteSchema = z.object({
  /** Stable composite key: `${provider}::${modelId}` */
  key: z.string().min(1),
  provider: z.string().min(1),
  modelId: z.string().min(1),
  label: z.string().min(1),
  /** Independent thinking effort snapshot stored with this favorite entry. */
  thinkingOptionId: z.string().nullable().default(null),
  /** Optional provider fast-mode toggle snapshot. */
  fastMode: z.boolean().nullable().default(null),
  savedAt: z.number().int().nonnegative().default(0),
});
export type ModelFavorite = z.infer<typeof ModelFavoriteSchema>;

export const RecentModelEntrySchema = z.object({
  provider: z.string().min(1),
  modelId: z.string().min(1),
  label: z.string().min(1),
  usedAt: z.number().int().nonnegative(),
});
export type RecentModelEntry = z.infer<typeof RecentModelEntrySchema>;

export const MAX_FAVORITE_MODELS = 24;
export const MAX_RECENT_MODELS = 12;
export const MAX_COLLAPSED_PROJECTS = 120;

export const CindyUiSettingsSchema = z.object({
  /** Display language override. */
  language: LanguagePrefSchema.default("auto"),

  // --- Model Picker Module ---
  /** Enable the Cindy unified model & effort pill in agent composers. */
  enableModelPicker: z.boolean().default(true),
  /**
   * Desktop/Web only: hide Paseo's built-in model & thinking buttons inside active
   * agent composers where the Cindy model pill is rendered. New-workspace and draft
   * composers always retain Paseo's native buttons. Can be restored anytime.
   */
  hideNativeModelControls: z.boolean().default(true),
  /** Show the 256px side parameter flyout automatically when opening the model picker on desktop (default: false, opens on demand). */
  showSideFlyoutByDefault: z.boolean().default(false),
  /** Show current thinking effort label inside the composer model pill. */
  showEffortInPill: z.boolean().default(true),

  // --- Sidebar Module ---
  /** Group workspaces by project folder (default) or flat by status. */
  sidebarGrouping: SidebarGroupingSchema.default("project"),
  /** Show a dedicated Running section at top when any task is actively running. */
  sidebarPinRunningTop: z.boolean().default(true),
  /** Show model name and effort subtitle on running / selected rows. */
  sidebarShowModelSubtitle: z.boolean().default(true),
  /** Show elapsed MM:SS counter on running rows and compact relative time on idle rows. */
  sidebarShowTimestamps: z.boolean().default(true),
  /** Animate running engine icons with Cindy Thinking Orange breathing. */
  sidebarBreathingRunning: z.boolean().default(true),
  /** Show overflowing signal arc on workspaces hosted on remote Paseo hosts. */
  sidebarShowRemoteSignal: z.boolean().default(true),
  /** Show Paseo ProjectIcon badges instead of monochrome Folder icons on project folders. */
  sidebarShowProjectIcon: z.boolean().default(false),
  /** Show subtle Git branch tag on rows when branch info is present. */
  sidebarShowBranch: z.boolean().default(false),
  /** Compact vertical padding for dense task lists. */
  sidebarCompact: z.boolean().default(false),
  /** Persisted collapsed project folder keys (`hostId::projectId`). */
  collapsedProjectKeys: z.array(z.string().min(1)).max(MAX_COLLAPSED_PROJECTS).default([]),

  // --- Bounded User Preferences ---
  favorites: z.array(ModelFavoriteSchema).max(MAX_FAVORITE_MODELS).default([]),
  recentModels: z.array(RecentModelEntrySchema).max(MAX_RECENT_MODELS).default([]),
});

export type CindyUiSettings = z.infer<typeof CindyUiSettingsSchema>;

export const DEFAULT_CINDY_UI_SETTINGS: CindyUiSettings = {
  language: "auto",
  enableModelPicker: true,
  hideNativeModelControls: true,
  showSideFlyoutByDefault: false,
  showEffortInPill: true,
  sidebarGrouping: "project",
  sidebarPinRunningTop: true,
  sidebarShowModelSubtitle: true,
  sidebarShowTimestamps: true,
  sidebarBreathingRunning: true,
  sidebarShowRemoteSignal: true,
  sidebarShowProjectIcon: false,
  sidebarShowBranch: false,
  sidebarCompact: false,
  collapsedProjectKeys: [],
  favorites: [],
  recentModels: [],
};

export const cindyUiSettings = defineSettings({
  id: "preferences",
  scope: "device",
  version: 6,
  schema: CindyUiSettingsSchema,
  migrate(values, fromVersion) {
    if (values && typeof values === "object" && !Array.isArray(values)) {
      const next = { ...(values as Record<string, unknown>) };
      if (fromVersion < 2) {
        // v2 switches default sidebar grouping to project folders while keeping Running section pinned at top
        next.sidebarGrouping = "project";
        next.sidebarPinRunningTop = true;
        if (!Array.isArray(next.collapsedProjectKeys)) {
          next.collapsedProjectKeys = [];
        }
      }
      if (fromVersion < 3) {
        // v3 matches Cindy's on-demand flyout: closed by default until user clicks a row's effort/params trigger
        next.showSideFlyoutByDefault = false;
      }
      delete next.deleteProviderNativeSession;
      delete next.modelPickerStyle;
      delete next.t4StardustMotion;
      return next;
    }
    return values;
  },
});

export function makeFavoriteKey(provider: string, modelId: string): string {
  return `${provider.trim().toLowerCase()}::${modelId.trim()}`;
}
