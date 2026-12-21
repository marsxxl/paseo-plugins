import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

export const StepStatusSchema = z.enum([
  "pending",
  "in_progress",
  "done",
  "skipped",
  "failed",
]);

export type StepStatus = z.infer<typeof StepStatusSchema>;

export const ProgressSourceSchema = z.enum([
  "antigravity_steps",
  "claude_todo",
  "codex_plan",
  "paseo_todo",
  "live_activity",
]);

export type ProgressSource = z.infer<typeof ProgressSourceSchema>;

export const ProgressStepSchema = z.object({
  id: z.string(),
  title: z.string(),
  activeLabel: z.string().optional(),
  status: StepStatusSchema,
});

export type ProgressStep = z.infer<typeof ProgressStepSchema>;

export const ProgressMilestoneDataSchema = z.object({
  callId: z.string(),
  toolName: z.string(),
  source: ProgressSourceSchema,
  phase: z.enum(["streaming", "complete"]),
  status: z.enum(["running", "completed", "failed", "canceled"]),
  steps: z.array(ProgressStepSchema),
  note: z.string().optional(),
  deltaAction: z
    .object({
      kind: z.enum(["create", "update", "delete"]),
      taskId: z.string().optional(),
      title: z.string(),
      status: StepStatusSchema.optional(),
    })
    .optional(),
});

export type ProgressMilestoneData = z.infer<typeof ProgressMilestoneDataSchema>;

export const TimelineDisplayModeSchema = z.enum([
  "milestone",
  "compact",
  "hidden",
  "original",
]);

export type TimelineDisplayMode = z.infer<typeof TimelineDisplayModeSchema>;

export const LanguageModeSchema = z.enum(["auto", "zh", "en"]);

export type LanguageMode = z.infer<typeof LanguageModeSchema>;

export const WorkProgressSettingsSchema = z.object({
  timelineMode: TimelineDisplayModeSchema.default("milestone"),
  showWhenIdle: z.boolean().default(true),
  showWithoutSteps: z.boolean().default(true),
  showSidebarBadge: z.boolean().default(true),
  showChatFooter: z.boolean().default(false),
  hideNativeTaskPill: z.boolean().default(true),
  injectGuidance: z.boolean().default(true),
  forceChineseSteps: z.boolean().default(true),
  language: LanguageModeSchema.default("auto"),
});

export type WorkProgressSettingsValues = z.infer<typeof WorkProgressSettingsSchema>;

export const DEFAULT_WORK_PROGRESS_SETTINGS: WorkProgressSettingsValues = {
  timelineMode: "milestone",
  showWhenIdle: true,
  showWithoutSteps: true,
  showSidebarBadge: true,
  showChatFooter: false,
  hideNativeTaskPill: true,
  injectGuidance: true,
  forceChineseSteps: true,
  language: "auto",
};

export const workProgressSettings = defineSettings({
  id: "work-progress",
  scope: "device",
  version: 1,
  schema: WorkProgressSettingsSchema,
});

export const PROGRESS_GUIDANCE_ZH =
  "For any task that involves multi-step research, investigation, debugging, analysis, or code changes (typically 2 or more tool calls), proactively call your progress/plan tool (update_steps, TodoWrite, TaskCreate/TaskUpdate, or update_plan) early with 3 to 6 concise stage steps, and update step statuses (in_progress / done) as work advances. When the user is communicating in Chinese, write all step titles, activeForm labels, and plan notes in concise Simplified Chinese (简体中文), keeping code identifiers, file paths, and command names as-is.";

export const PROGRESS_GUIDANCE_EN =
  "For any task that involves multi-step research, investigation, debugging, analysis, or code changes (typically 2 or more tool calls), proactively call your progress/plan tool (update_steps, TodoWrite, TaskCreate/TaskUpdate, or update_plan) early with 3 to 6 concise stage steps, and update step statuses (in_progress / done) as work advances.";

export const PROGRESS_MILESTONE_KIND = "progress-milestone";
export const PROGRESS_MILESTONE_VERSION = 1;
