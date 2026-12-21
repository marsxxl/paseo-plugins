import {
  defineAttachmentSource,
  defineRpc,
  defineSettings,
  defineSubscription,
  PluginAttachmentSearchPayloadSchema,
} from "@getpaseo/plugin";
import { z } from "zod";
import {
  DEFAULT_DETAIL_ID,
  DEFAULT_MODEL_OVERRIDE,
  DEFAULT_PRESET_ID,
  STYLE_PRESET_IDS,
  TITLE_DETAIL_IDS,
  resolvePresetPrompt,
} from "./title-presets";

export const FILE_DOCK_SETTINGS_ID = "file-dock";
export const TITLE_STYLE_SETTINGS_ID = "title-style";
export const FILE_DOCK_PANEL_ID = "file-preview";
export const FILE_DOCK_ATTACHMENT_SOURCE_ID = "local-files";
export const FILE_DOCK_QUOTE_SOURCE_ID = "text-quotes";

export const DropModeSchema = z.enum(["attachment", "path"]);
export type DropMode = z.infer<typeof DropModeSchema>;

export const QuoteModeSchema = z.enum(["smart", "attachment", "inline"]);
export type QuoteMode = z.infer<typeof QuoteModeSchema>;

export const PathInsertFormatSchema = z.enum(["plain", "backticks", "at"]);
export type PathInsertFormat = z.infer<typeof PathInsertFormatSchema>;

export const ClickActionSchema = z.enum(["preview", "beside_editor", "reveal", "external"]);
export type ClickAction = z.infer<typeof ClickActionSchema>;

export const EditorAppIdSchema = z.enum([
  "system",
  "antigravity",
  "cursor",
  "vscode",
  "vscode-insiders",
  "vscodium",
  "kiro",
  "trae",
  "zed",
  "sublime",
  "xcode",
  "android-studio",
  "webstorm",
  "idea",
  "pycharm",
  "goland",
  "nvim",
  "vim",
]);
export type EditorAppId = z.infer<typeof EditorAppIdSchema>;

export const EDITOR_APP_LABELS: Readonly<Record<EditorAppId, string>> = {
  system: "System Default",
  antigravity: "Antigravity IDE",
  cursor: "Cursor",
  vscode: "VS Code",
  "vscode-insiders": "VS Code Insiders",
  vscodium: "VSCodium",
  kiro: "Kiro",
  trae: "Trae",
  zed: "Zed",
  sublime: "Sublime Text",
  xcode: "Xcode",
  "android-studio": "Android Studio",
  webstorm: "WebStorm",
  idea: "IntelliJ IDEA",
  pycharm: "PyCharm",
  goland: "GoLand",
  nvim: "Neovim",
  vim: "Vim",
};

export const TranslationModeSchema = z.enum(["mymemory", "openai_compatible"]);
export type TranslationMode = z.infer<typeof TranslationModeSchema>;

export const PanelLocationSchema = z.enum(["explorer", "workspace"]);
export type PanelLocationPref = z.infer<typeof PanelLocationSchema>;

export const LanguagePrefSchema = z.enum(["auto", "zh-CN", "en"]);
export type LanguagePref = z.infer<typeof LanguagePrefSchema>;

export const InlineCopyScopeSchema = z.enum(["all", "recognized-only"]);
export type InlineCopyScope = z.infer<typeof InlineCopyScopeSchema>;

export const FileChipStyleSchema = z.enum(["quiet", "pill"]);
export type FileChipStyle = z.infer<typeof FileChipStyleSchema>;

export const FileDockSettingsSchema = z.object({
  dropMode: DropModeSchema.default("attachment"),
  pathInsertFormat: PathInsertFormatSchema.default("plain"),
  beautifyFileChips: z.boolean().default(true),
  fileChipStyle: FileChipStyleSchema.default("quiet"),
  detectInlineCodePaths: z.boolean().default(true),
  clickAction: ClickActionSchema.default("preview"),
  preferredEditor: EditorAppIdSchema.default("system"),
  fileHoverCardEnabled: z.boolean().default(true),
  translationMode: TranslationModeSchema.default("mymemory"),
  translationEndpoint: z.string().trim().max(500).default(""),
  translationModel: z.string().trim().max(200).default(""),
  panelLocation: PanelLocationSchema.default("explorer"),
  externalFinderDrop: z.boolean().default(false),
  selectionQuoteToolbar: z.boolean().default(true),
  selectionTranslateEnabled: z.boolean().default(true),
  tableEnhancementsEnabled: z.boolean().default(true),
  imageLightboxEnabled: z.boolean().default(true),
  quoteMode: QuoteModeSchema.default("smart"),
  showHeaderButton: z.boolean().default(false),
  hideExplorerFilesTab: z.boolean().default(false),
  hideExplorerChangesTab: z.boolean().default(false),
  language: LanguagePrefSchema.default("auto"),
  // Merged Inline Code Copy preferences
  inlineCopyEnabled: z.boolean().default(true),
  inlineCopyScope: InlineCopyScopeSchema.default("all"),
  inlineCopyPreserveLocalPaths: z.boolean().default(true),
  inlineCopyShowToast: z.boolean().default(true),
});

export type FileDockSettingsValues = z.infer<typeof FileDockSettingsSchema>;

export const DEFAULT_FILE_DOCK_SETTINGS: FileDockSettingsValues = {
  dropMode: "attachment",
  pathInsertFormat: "plain",
  beautifyFileChips: true,
  fileChipStyle: "quiet",
  detectInlineCodePaths: true,
  clickAction: "preview",
  preferredEditor: "system",
  fileHoverCardEnabled: true,
  translationMode: "mymemory",
  translationEndpoint: "",
  translationModel: "",
  panelLocation: "explorer",
  externalFinderDrop: false,
  selectionQuoteToolbar: true,
  selectionTranslateEnabled: true,
  tableEnhancementsEnabled: true,
  imageLightboxEnabled: true,
  quoteMode: "smart",
  showHeaderButton: false,
  hideExplorerFilesTab: false,
  hideExplorerChangesTab: false,
  language: "auto",
  inlineCopyEnabled: true,
  inlineCopyScope: "all",
  inlineCopyPreserveLocalPaths: true,
  inlineCopyShowToast: true,
};

export const fileDockSettings = defineSettings({
  id: FILE_DOCK_SETTINGS_ID,
  scope: "host",
  version: 3,
  schema: FileDockSettingsSchema,
  migrate(values, fromVersion) {
    if (!values || typeof values !== "object" || Array.isArray(values)) {
      return values;
    }
    const next = { ...(values as Record<string, unknown>) };
    if (fromVersion < 2) {
      if (typeof next.hideExplorerFilesTab !== "boolean") {
        next.hideExplorerFilesTab = false;
      }
      if (typeof next.hideExplorerChangesTab !== "boolean") {
        next.hideExplorerChangesTab = false;
      }
    }
    if (fromVersion < 3) {
      next.showHeaderButton = false;
    }
    return next;
  },
});

export const titleStyleSettings = defineSettings({
  id: TITLE_STYLE_SETTINGS_ID,
  scope: "host",
  version: 1,
  schema: z.object({
    enabled: z.boolean().default(true),
    preset: z.enum(STYLE_PRESET_IDS).default(DEFAULT_PRESET_ID),
    detail: z.enum(TITLE_DETAIL_IDS).default(DEFAULT_DETAIL_ID),
    customInstructions: z
      .string()
      .trim()
      .default(resolvePresetPrompt(DEFAULT_PRESET_ID, DEFAULT_DETAIL_ID, "")),
    model: z.string().trim().default(DEFAULT_MODEL_OVERRIDE),
  }),
});

export type TitleStyleSettings = z.output<typeof titleStyleSettings.schema>;

export const retitleWorkspaceRpc = defineRpc({
  name: "file_dock.retitle",
  input: z.object({
    workspaceId: z.string().min(1),
    agentId: z.string().min(1).optional(),
    preset: z.enum(STYLE_PRESET_IDS).optional(),
    detail: z.enum(TITLE_DETAIL_IDS).optional(),
    hint: z.string().trim().max(300).optional(),
  }),
  output: z.object({
    title: z.string(),
    preset: z.enum(STYLE_PRESET_IDS),
    detail: z.enum(TITLE_DETAIL_IDS),
  }),
});

export const DirectoryEntrySchema = z.object({
  name: z.string(),
  path: z.string(),
  isDirectory: z.boolean(),
  size: z.number(),
  modifiedAt: z.string(),
  extension: z.string(),
});
export type DirectoryEntry = z.infer<typeof DirectoryEntrySchema>;

export const ResolvePathOutputSchema = z.object({
  exists: z.boolean(),
  isDirectory: z.boolean(),
  path: z.string(),
  displayPath: z.string(),
  name: z.string(),
  extension: z.string(),
  size: z.number(),
  modifiedAt: z.string(),
  fileUrl: z.string(),
  lineStart: z.number().optional(),
  lineEnd: z.number().optional(),
  inWorkspace: z.boolean().optional(),
  ambiguous: z.boolean().optional(),
  error: z.string().optional(),
});
export type ResolvePathOutput = z.infer<typeof ResolvePathOutputSchema>;

export const InspectAndReadOutputSchema = z.object({
  exists: z.boolean(),
  isDirectory: z.boolean(),
  path: z.string(),
  displayPath: z.string(),
  name: z.string(),
  extension: z.string(),
  size: z.number(),
  modifiedAt: z.string(),
  mimeType: z.string(),
  fileUrl: z.string(),
  previewUrl: z.string().nullable(),
  text: z.string().nullable(),
  truncated: z.boolean(),
  entries: z.array(DirectoryEntrySchema).nullable(),
  lineStart: z.number().optional(),
  lineEnd: z.number().optional(),
  inWorkspace: z.boolean().optional(),
  ambiguous: z.boolean().optional(),
  error: z.string().optional(),
});
export type InspectAndReadOutput = z.infer<typeof InspectAndReadOutputSchema>;

export const ActionResultSchema = z.object({
  ok: z.boolean(),
  resolvedPath: z.string(),
  error: z.string().optional(),
});
export type ActionResult = z.infer<typeof ActionResultSchema>;

export const resolvePathRpc = defineRpc({
  name: "file_dock.resolve_path",
  input: z.object({
    rawPath: z.string(),
    baseDir: z.string().optional(),
  }),
  output: ResolvePathOutputSchema,
});

export const inspectAndReadFileRpc = defineRpc({
  name: "file_dock.inspect_and_read",
  input: z.object({
    rawPath: z.string(),
    baseDir: z.string().optional(),
    includeContent: z.boolean().optional(),
    maxBytes: z.number().int().positive().max(2 * 1024 * 1024).optional(),
  }),
  output: InspectAndReadOutputSchema,
});

export const revealInFileManagerRpc = defineRpc({
  name: "file_dock.reveal",
  input: z.object({
    rawPath: z.string(),
    baseDir: z.string().optional(),
  }),
  output: ActionResultSchema,
});

export const openExternalRpc = defineRpc({
  name: "file_dock.open_external",
  input: z.object({
    rawPath: z.string(),
    baseDir: z.string().optional(),
    editorApp: EditorAppIdSchema.optional(),
    lineStart: z.number().int().positive().optional(),
  }),
  output: ActionResultSchema,
});

export const listInstalledEditorsRpc = defineRpc({
  name: "file_dock.list_editors",
  input: z.object({
    forceRefresh: z.boolean().optional(),
  }),
  output: z.object({
    editors: z.array(EditorAppIdSchema),
  }),
});

export const translationSecretRpc = defineRpc({
  name: "file_dock.translation_secret",
  input: z.object({
    action: z.enum(["status", "set", "clear"]),
    apiKey: z.string().max(500).optional(),
  }),
  output: z.object({
    hasKey: z.boolean(),
  }),
});

export const translateSelectionStreamSub = defineSubscription({
  name: "file_dock.translate_stream",
  input: z.object({
    text: z.string().min(1).max(2000),
    targetLang: z.enum(["auto", "zh-CN", "en"]).default("auto"),
  }),
  event: z.discriminatedUnion("kind", [
    z.object({
      kind: z.literal("delta"),
      translated: z.string(),
      sourceLang: z.string(),
      targetLang: z.string(),
      provider: z.string().optional(),
    }),
    z.object({
      kind: z.literal("done"),
      ok: z.boolean(),
      translated: z.string(),
      sourceLang: z.string(),
      targetLang: z.string(),
      provider: z.string().optional(),
      truncated: z.boolean().optional(),
      error: z.string().optional(),
    }),
  ]),
});

export const listTitleModelsRpc = defineRpc({
  name: "file_dock.title_models",
  input: z.object({}),
  output: z.object({
    groups: z.array(
      z.object({
        provider: z.string(),
        providerLabel: z.string(),
        groupLabel: z.string(),
        models: z.array(
          z.object({
            id: z.string(),
            label: z.string(),
            value: z.string(),
          }),
        ),
      }),
    ),
  }),
});

export const translateSelectionRpc = defineRpc({
  name: "file_dock.translate_selection",
  input: z.object({
    text: z.string().min(1).max(2000),
    targetLang: z.enum(["auto", "zh-CN", "en"]).default("auto"),
  }),
  output: z.object({
    ok: z.boolean(),
    translated: z.string(),
    sourceLang: z.string(),
    targetLang: z.string(),
    provider: z.string().optional(),
    truncated: z.boolean().optional(),
    error: z.string().optional(),
  }),
});

export const searchAttachmentsRpc = defineRpc({
  name: "file_dock.search_attachments",
  input: z.object({
    query: z.string(),
  }),
  output: PluginAttachmentSearchPayloadSchema,
});

export const localFileAttachmentSource = defineAttachmentSource({
  id: FILE_DOCK_ATTACHMENT_SOURCE_ID,
  title: "Local file",
  icon: "FileText",
  pickerTitle: "Attach local file",
  searchPlaceholder: "Search recent files or paste a file path...",
  search: searchAttachmentsRpc,
});

export const searchQuotesRpc = defineRpc({
  name: "file_dock.search_quotes",
  input: z.object({
    query: z.string(),
  }),
  output: PluginAttachmentSearchPayloadSchema,
});

export const createQuotePreviewRpc = defineRpc({
  name: "file_dock.create_quote_preview",
  input: z.object({
    title: z.string(),
    subtitle: z.string(),
    text: z.string().max(200_000),
    sourceLabel: z.string().optional(),
    language: z.string().optional(),
    lineCount: z.number().int().positive(),
    charCount: z.number().int().positive(),
    locale: z.enum(["zh", "en"]).default("zh"),
  }),
  output: z.object({
    quoteId: z.string(),
    previewUrl: z.string(),
    filePath: z.string(),
  }),
});

export const textQuoteAttachmentSource = defineAttachmentSource({
  id: FILE_DOCK_QUOTE_SOURCE_ID,
  title: "Quote",
  icon: "Quote",
  pickerTitle: "Quoted excerpts",
  searchPlaceholder: "Search recent quoted excerpts...",
  search: searchQuotesRpc,
});

export const LONG_QUOTE_LINE_THRESHOLD = 3;
export const LONG_QUOTE_CHAR_THRESHOLD = 160;

export function analyzeQuoteText(raw: string): {
  readonly cleaned: string;
  readonly lineCount: number;
  readonly charCount: number;
  readonly isLong: boolean;
  readonly previewLine: string;
} {
  const cleaned = raw.replace(/\r\n/g, "\n").trim();
  const lines = cleaned ? cleaned.split("\n") : [];
  const nonEmptyLines = lines.filter((l) => l.trim().length > 0);
  const lineCount = lines.length;
  const charCount = cleaned.length;
  const isLong = lineCount > LONG_QUOTE_LINE_THRESHOLD || charCount > LONG_QUOTE_CHAR_THRESHOLD;
  const firstLine = (nonEmptyLines[0] ?? cleaned).replace(/\s+/g, " ").trim();
  const previewLine = firstLine.length > 44 ? `${firstLine.slice(0, 44)}…` : firstLine;
  return { cleaned, lineCount, charCount, isLong, previewLine };
}

export function buildQuoteAttachmentItem(input: {
  cleaned: string;
  lineCount: number;
  charCount: number;
  previewLine: string;
  sourceLabel?: string;
  sourceFileUrl?: string;
  language?: string;
  locale: "zh" | "en";
}) {
  const stamp = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const isZh = input.locale === "zh";
  const countLabel =
    input.lineCount > 1
      ? isZh
        ? `${input.lineCount}行 · ${input.charCount}字`
        : `${input.lineCount} lines · ${input.charCount} chars`
      : isZh
        ? `${input.charCount}字`
        : `${input.charCount} chars`;

  const identifier = input.sourceLabel
    ? `${input.sourceLabel} · ${input.lineCount > 1 ? (isZh ? `${input.lineCount}行` : `${input.lineCount}L`) : countLabel}`
    : countLabel;

  const title = input.previewLine || (isZh ? "选中摘录" : "Selected excerpt");
  const subtitle = input.sourceLabel
    ? `${input.sourceLabel} · ${countLabel}`
    : isZh
      ? `对话摘录 · ${countLabel}`
      : `Chat excerpt · ${countLabel}`;

  let contextText: string;
  if (input.sourceLabel && input.language && input.language !== "plain") {
    const fence = input.cleaned.includes("```") ? "````" : "```";
    contextText = `Quoted excerpt from ${input.sourceLabel}:\n${fence}${input.language}\n${input.cleaned}\n${fence}`;
  } else if (input.sourceLabel) {
    contextText = `Quoted excerpt from ${input.sourceLabel}:\n${input.cleaned}`;
  } else {
    contextText = `Quoted excerpt from conversation:\n${input.cleaned}`;
  }

  return {
    id: `pfd-quote:${stamp}`,
    identifier,
    title,
    subtitle,
    url: input.sourceFileUrl ?? `https://paseo.local/file-dock/quote/${stamp}`,
    text: contextText,
    resourceType: "quote",
  };
}

export function formatPathForComposer(absPath: string, format: PathInsertFormat): string {
  switch (format) {
    case "backticks":
      return `\`${absPath}\` `;
    case "at":
      return `@${absPath} `;
    case "plain":
    default:
      return absPath.includes(" ") ? `"${absPath}" ` : `${absPath} `;
  }
}

export function buildAttachmentFromResolved(resolved: {
  path: string;
  displayPath: string;
  name: string;
  isDirectory: boolean;
  fileUrl: string;
  lineStart?: number;
  lineEnd?: number;
}) {
  const lineSuffix =
    resolved.lineStart !== undefined
      ? resolved.lineEnd !== undefined && resolved.lineEnd !== resolved.lineStart
        ? `#L${resolved.lineStart}-L${resolved.lineEnd}`
        : `#L${resolved.lineStart}`
      : "";
  const lastSepIdx = Math.max(
    resolved.displayPath.lastIndexOf("/"),
    resolved.displayPath.lastIndexOf("\\"),
  );
  let parentDisplay = resolved.displayPath;
  if (lastSepIdx >= 0) {
    const sliced = resolved.displayPath.slice(0, lastSepIdx);
    if (!sliced) {
      parentDisplay = resolved.displayPath[lastSepIdx];
    } else if (/^[A-Za-z]:$/.test(sliced)) {
      parentDisplay = `${sliced}${resolved.displayPath[lastSepIdx]}`;
    } else {
      parentDisplay = sliced;
    }
  }

  const fullRef = `${resolved.path}${lineSuffix}`;
  return {
    id: `pfd:${fullRef}`,
    identifier: `${resolved.name}${lineSuffix}`,
    title: `${resolved.name}${lineSuffix}`,
    subtitle: parentDisplay,
    url: resolved.fileUrl,
    text: resolved.isDirectory
      ? `Referenced directory: ${fullRef}`
      : `Referenced file: ${fullRef}`,
    resourceType: resolved.isDirectory ? "directory" : "file",
  };
}
