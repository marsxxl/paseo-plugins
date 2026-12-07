import { defineRpc, defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

export const PLUGIN_ID = "paseo-chat-navigator";
export const NAVIGATOR_PANEL_ID = "navigator";
export const GLOBAL_SEARCH_SCREEN_ID = "global-search";
export const SETTINGS_ID = "chat-navigator";

export const COMPACT_TOOL_KIND = "chat-nav-compact-tool";
export const COMPACT_TOOL_VERSION = 1;

export const ToolCompactionModeSchema = z.enum([
  "off",
  "hide_read_search",
  "hide_all_completed",
  "read_search",
  "all_completed",
]);
export type ToolCompactionMode = z.infer<typeof ToolCompactionModeSchema>;

export const LanguageModeSchema = z.enum(["auto", "zh-CN", "en"]);
export type LanguageMode = z.infer<typeof LanguageModeSchema>;

export const ChatProviderSourceSchema = z.enum([
  "paseo",
  "claude",
  "codex",
  "antigravity",
]);
export type ChatProviderSource = z.infer<typeof ChatProviderSourceSchema>;

export const ChatProviderFilterSchema = z.enum([
  "all",
  "paseo",
  "claude",
  "codex",
  "antigravity",
]);
export type ChatProviderFilter = z.infer<typeof ChatProviderFilterSchema>;

export const ChatRoleFilterSchema = z.enum(["all", "user", "assistant"]);
export type ChatRoleFilter = z.infer<typeof ChatRoleFilterSchema>;

export const ChatNavigatorSettingsSchema = z.object({
  stickyPromptEnabled: z.boolean().default(true),
  showHeaderButton: z.boolean().default(false),
  toolCompactionMode: ToolCompactionModeSchema.default("off"),
  hideCompletedThinking: z.boolean().default(false),
  searchSourcePaseo: z.boolean().default(true),
  searchSourceClaude: z.boolean().default(true),
  searchSourceCodex: z.boolean().default(true),
  searchSourceAntigravity: z.boolean().default(true),
  maxSearchResults: z.number().int().min(10).max(300).default(50),
  language: LanguageModeSchema.default("auto"),
});

export type ChatNavigatorSettingsValues = z.infer<typeof ChatNavigatorSettingsSchema>;

export const DEFAULT_CHAT_NAVIGATOR_SETTINGS: ChatNavigatorSettingsValues = {
  stickyPromptEnabled: true,
  showHeaderButton: false,
  toolCompactionMode: "off",
  hideCompletedThinking: false,
  searchSourcePaseo: true,
  searchSourceClaude: true,
  searchSourceCodex: true,
  searchSourceAntigravity: true,
  maxSearchResults: 50,
  language: "auto",
};

export const chatNavigatorSettings = defineSettings({
  id: SETTINGS_ID,
  scope: "host",
  version: 2,
  schema: ChatNavigatorSettingsSchema,
  migrate(values, fromVersion) {
    if (!values || typeof values !== "object" || Array.isArray(values)) {
      return values;
    }
    const next = { ...(values as Record<string, unknown>) };
    if (fromVersion < 2) {
      next.showHeaderButton = false;
    }
    return next;
  },
});

// ---------------------------------------------------------------------------
// Bookmarks contracts
// ---------------------------------------------------------------------------

export const BookmarkItemSchema = z.object({
  id: z.string(),
  agentId: z.string(),
  paseoAgentId: z.string().optional(),
  workspaceId: z.string(),
  workspaceName: z.string(),
  turnIndex: z.number().int().min(0),
  anchorKey: z.string().optional(),
  turnId: z.string().optional(),
  userMessageId: z.string().optional(),
  turnSeqStart: z.number().int().min(0).optional(),
  turnTimestamp: z.string().optional(),
  promptText: z.string(),
  replySnippet: z.string(),
  note: z.string(),
  tags: z.array(z.string()),
  createdAt: z.string(),
  provider: z.string().optional(),
});

export type BookmarkItem = z.infer<typeof BookmarkItemSchema>;

export const listBookmarksRpc = defineRpc({
  name: "chat-navigator.bookmarks.list",
  input: z.object({
    agentId: z.string().optional(),
    workspaceId: z.string().optional(),
  }),
  output: z.object({
    bookmarks: z.array(BookmarkItemSchema),
  }),
});

export const upsertBookmarkRpc = defineRpc({
  name: "chat-navigator.bookmarks.upsert",
  input: z.object({
    id: z.string().optional(),
    agentId: z.string(),
    paseoAgentId: z.string().optional(),
    workspaceId: z.string(),
    workspaceName: z.string(),
    turnIndex: z.number().int().min(0),
    anchorKey: z.string().optional(),
    turnId: z.string().optional(),
    userMessageId: z.string().optional(),
    turnSeqStart: z.number().int().min(0).optional(),
    turnTimestamp: z.string().optional(),
    promptText: z.string(),
    replySnippet: z.string().default(""),
    note: z.string().optional(),
    tags: z.array(z.string()).optional(),
    provider: z.string().optional(),
  }),
  output: z.object({
    bookmark: BookmarkItemSchema,
    created: z.boolean(),
  }),
});

export const updateBookmarkRpc = defineRpc({
  name: "chat-navigator.bookmarks.update",
  input: z.object({
    id: z.string(),
    note: z.string(),
    tags: z.array(z.string()),
  }),
  output: z.object({
    bookmark: BookmarkItemSchema.nullable(),
  }),
});

export const deleteBookmarkRpc = defineRpc({
  name: "chat-navigator.bookmarks.delete",
  input: z.object({
    id: z.string(),
  }),
  output: z.object({
    deleted: z.boolean(),
  }),
});

// ---------------------------------------------------------------------------
// Global cross-provider full-text search contracts
// ---------------------------------------------------------------------------

export const SearchHitSchema = z.object({
  id: z.string(),
  provider: ChatProviderSourceSchema,
  role: z.enum(["user", "assistant"]),
  sessionId: z.string(),
  sessionTitle: z.string(),
  workspaceName: z.string(),
  cwd: z.string().optional(),
  turnIndex: z.number().int().min(0),
  timestamp: z.string(),
  snippet: z.string(),
  matchStart: z.number().int().min(0),
  matchLength: z.number().int().min(0),
  fullExcerpt: z.string(),
  promptContext: z.string().optional(),
  paseoAgentId: z.string().optional(),
  paseoWorkspaceId: z.string().optional(),
  sourceFile: z.string().optional(),
});

export type SearchHit = z.infer<typeof SearchHitSchema>;

export const SearchSourceStatsSchema = z.object({
  provider: ChatProviderSourceSchema,
  enabled: z.boolean(),
  filesScanned: z.number().int().min(0),
  hitsFound: z.number().int().min(0),
});

export type SearchSourceStats = z.infer<typeof SearchSourceStatsSchema>;

export const searchHistoryRpc = defineRpc({
  name: "chat-navigator.search.query",
  input: z.object({
    query: z.string().max(400),
    isRegex: z.boolean().default(false),
    provider: ChatProviderFilterSchema.default("all"),
    role: ChatRoleFilterSchema.default("all"),
    limit: z.number().int().min(1).max(300).optional(),
  }),
  output: z.object({
    hits: z.array(SearchHitSchema),
    totalMatches: z.number().int().min(0),
    scannedSessions: z.number().int().min(0),
    durationMs: z.number().min(0),
    truncated: z.boolean(),
    error: z.string().optional(),
    sourceStats: z.array(SearchSourceStatsSchema),
  }),
});

// ---------------------------------------------------------------------------
// Compact tool-call timeline renderer contract
// ---------------------------------------------------------------------------

export const CompactToolCategorySchema = z.enum([
  "read",
  "search",
  "shell",
  "edit",
  "write",
  "fetch",
  "other",
]);
export type CompactToolCategory = z.infer<typeof CompactToolCategorySchema>;

export const CompactToolDataSchema = z.object({
  callId: z.string(),
  toolName: z.string(),
  badge: z.string(),
  category: CompactToolCategorySchema,
  target: z.string(),
  fullTarget: z.string(),
  metric: z.string().optional(),
  inputPreview: z.string().optional(),
  outputPreview: z.string().optional(),
  status: z.enum(["completed", "failed", "canceled", "running"]),
});

export type CompactToolData = z.infer<typeof CompactToolDataSchema>;
