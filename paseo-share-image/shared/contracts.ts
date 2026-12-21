import { defineRpc, defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

export const ShareModeSchema = z.enum(["conversation", "post"]);
export type ShareMode = z.infer<typeof ShareModeSchema>;

export const CardThemeSchema = z.enum(["light", "dark"]);
export type CardTheme = z.infer<typeof CardThemeSchema>;

export const BackgroundPresetIdSchema = z.enum([
  "none",
  "midnight",
  "silver",
  "violet",
  "ocean",
  "sunset",
]);
export type BackgroundPresetId = z.infer<typeof BackgroundPresetIdSchema>;

export interface BackgroundPresetMeta {
  readonly id: BackgroundPresetId;
  readonly labelZh: string;
  readonly labelEn: string;
  readonly swatchPrimary: string;
  readonly swatchSecondary: string;
  readonly swatchAccent?: string;
  readonly isDarkBackdrop: boolean;
}

export const BACKGROUND_PRESETS: readonly BackgroundPresetMeta[] = [
  {
    id: "none",
    labelZh: "无背景",
    labelEn: "None",
    swatchPrimary: "transparent",
    swatchSecondary: "transparent",
    isDarkBackdrop: false,
  },
  {
    id: "midnight",
    labelZh: "深海蓝",
    labelEn: "Midnight",
    swatchPrimary: "#071426",
    swatchSecondary: "#103a49",
    swatchAccent: "#0c254d",
    isDarkBackdrop: true,
  },
  {
    id: "silver",
    labelZh: "雾银灰",
    labelEn: "Silver",
    swatchPrimary: "#edf1f7",
    swatchSecondary: "#cfd8e6",
    swatchAccent: "#dfe6f0",
    isDarkBackdrop: false,
  },
  {
    id: "violet",
    labelZh: "紫粉霞",
    labelEn: "Violet",
    swatchPrimary: "#6366f1",
    swatchSecondary: "#a855f7",
    swatchAccent: "#ec4899",
    isDarkBackdrop: true,
  },
  {
    id: "ocean",
    labelZh: "青蓝海",
    labelEn: "Ocean",
    swatchPrimary: "#0ea5e9",
    swatchSecondary: "#14b8a6",
    swatchAccent: "#0f766e",
    isDarkBackdrop: true,
  },
  {
    id: "sunset",
    labelZh: "暖日橙",
    labelEn: "Sunset",
    swatchPrimary: "#f97316",
    swatchSecondary: "#ea580c",
    swatchAccent: "#9a3412",
    isDarkBackdrop: true,
  },
] as const;

/** Lody fixed-template card widths: chat = 420px (mobile/IM friendly), post = 680px (article/X friendly). */
export const MODE_DEFAULT_WIDTH: Record<ShareMode, number> = {
  conversation: 420,
  post: 680,
};

export const MODE_DEFAULT_PADDING: Record<ShareMode, number> = {
  conversation: 36,
  post: 56,
};

export const MAX_SHARE_IMAGE_HEIGHT_PX = 15_800;
export const PNG_SHARE_META_KEYWORD = "paseo-share-meta";

export const ShareMessageRoleSchema = z.enum(["user", "assistant", "reasoning", "tool"]);
export type ShareMessageRole = z.infer<typeof ShareMessageRoleSchema>;

export const TodoItemStatusSchema = z.enum([
  "pending",
  "in_progress",
  "completed",
  "skipped",
  "failed",
]);
export type TodoItemStatus = z.infer<typeof TodoItemStatusSchema>;

export const ShareTodoItemSchema = z.object({
  text: z.string(),
  status: TodoItemStatusSchema,
});
export type ShareTodoItem = z.infer<typeof ShareTodoItemSchema>;

export const ShareMessageSchema = z.object({
  id: z.string(),
  role: ShareMessageRoleSchema,
  text: z.string(),
  preview: z.string(),
  timestamp: z.string().optional(),
  turnIndex: z.number().int().min(0),
  /** Pagination-invariant turn identity (`turn:<turnId>` or `seq:<firstSeq>`). */
  turnKey: z.string().optional(),
  /** Daemon-assigned turnId when available. */
  turnId: z.string().optional(),
  /** Server-assigned messageId when available. */
  messageId: z.string().optional(),
  /** Client-assigned optimistic messageId for live-sent user rows. */
  clientMessageId: z.string().optional(),
  toolCount: z.number().int().min(0).optional(),
  toolCountsByName: z.record(z.string(), z.number().int().min(0)).optional(),
  /** Latest deduplicated task/todo checklist snapshot for this turn. */
  todoItems: z.array(ShareTodoItemSchema).optional(),
});
export type ShareMessage = z.infer<typeof ShareMessageSchema>;

export const RenderMessageInputSchema = z.object({
  role: ShareMessageRoleSchema,
  text: z.string(),
  timestamp: z.string().optional(),
  todoItems: z.array(ShareTodoItemSchema).optional(),
});
export type RenderMessageInput = z.infer<typeof RenderMessageInputSchema>;

export const RenderShareImageInputSchema = z.object({
  title: z.string(),
  provider: z.string().optional(),
  model: z.string().nullable().optional(),
  messages: z.array(RenderMessageInputSchema).min(1),
  mode: ShareModeSchema,
  theme: CardThemeSchema,
  background: BackgroundPresetIdSchema,
  padding: z.number().int().min(0).max(120),
  width: z.number().int().min(320).max(1080).default(680),
  scale: z.number().min(1).max(3).default(2),
  maskPaths: z.boolean().default(false),
  showMetaFooter: z.boolean().default(true),
});
export type RenderShareImageInput = z.infer<typeof RenderShareImageInputSchema>;

export const warmupBrowserRpc = defineRpc({
  name: "share-image.warmup",
  input: z.object({}),
  output: z.object({
    browserAvailable: z.boolean(),
    browserName: z.string().nullable(),
  }),
});

/**
 * Top-level Uint8Array crosses Paseo plugin IPC as a native binary frame.
 */
export const renderShareImageRpc = defineRpc({
  name: "share-image.render",
  input: RenderShareImageInputSchema,
  output: z.instanceof(Uint8Array),
});

export const copyImageLocalRpc = defineRpc({
  name: "share-image.copy-local",
  input: RenderShareImageInputSchema,
  output: z.object({
    copied: z.boolean(),
    error: z.string().nullable(),
    truncated: z.boolean().optional(),
    measuredHeight: z.number().int().min(0).optional(),
    maxHeight: z.number().int().min(0).optional(),
  }),
});

export const saveImageLocalRpc = defineRpc({
  name: "share-image.save-local",
  input: RenderShareImageInputSchema.extend({
    filename: z.string().optional(),
  }),
  output: z.object({
    savedPath: z.string(),
    sizeBytes: z.number().int().min(0),
    truncated: z.boolean().optional(),
    measuredHeight: z.number().int().min(0).optional(),
    maxHeight: z.number().int().min(0).optional(),
  }),
});

export const ShareImageSettingsSchema = z.object({
  showTurnFooterButtons: z.boolean().default(true),
  showComposerPill: z.boolean().default(false),
  defaultMode: ShareModeSchema.default("post"),
  defaultTheme: CardThemeSchema.default("light"),
  defaultBackground: BackgroundPresetIdSchema.default("midnight"),
  defaultPadding: z.number().int().min(0).max(120).default(56),
  defaultWidth: z.number().int().min(320).max(1080).default(680),
  defaultScale: z.number().min(1).max(3).default(2),
  defaultMaskPaths: z.boolean().default(false),
  defaultShowMetaFooter: z.boolean().default(true),
  customChromePath: z.string().default(""),
});

export type ShareImageSettingsValues = z.infer<typeof ShareImageSettingsSchema>;

export const DEFAULT_SHARE_IMAGE_SETTINGS: ShareImageSettingsValues = {
  showTurnFooterButtons: true,
  showComposerPill: false,
  defaultMode: "post",
  defaultTheme: "light",
  defaultBackground: "midnight",
  defaultPadding: 56,
  defaultWidth: 680,
  defaultScale: 2,
  defaultMaskPaths: false,
  defaultShowMetaFooter: true,
  customChromePath: "",
};

export const shareImageSettings = defineSettings({
  id: "share-image",
  scope: "host",
  version: 1,
  schema: ShareImageSettingsSchema,
});
