import type { ChatProviderSource, LanguageMode, ToolCompactionMode } from "../shared/contracts";

export type ResolvedLocale = "zh-CN" | "en";

export function resolveLocale(setting: LanguageMode, appLocale?: string): ResolvedLocale {
  if (setting === "zh-CN") return "zh-CN";
  if (setting === "en") return "en";
  const normalized = (appLocale ?? "").toLowerCase();
  return normalized.startsWith("zh") ? "zh-CN" : "en";
}

export interface NavigatorCopy {
  pluginTitle: string;
  panelTitle: string;
  searchScreenTitle: string;
  sidebarSearchTitle: string;

  // Header menu & commands
  headerButtonTitle: string;
  menuOpenToc: string;
  menuOpenGlobalSearch: string;
  menuToggleCompaction: (mode: ToolCompactionMode) => string;
  menuToggleSticky: (enabled: boolean) => string;
  menuToggleThinking: (hidden: boolean) => string;
  slashTocDescription: string;
  slashTocArgHint: string;
  slashSearchDescription: string;
  slashSearchArgHint: string;
  cmdOpenToc: string;
  cmdOpenGlobalSearch: string;
  toastCompactionChanged: (mode: ToolCompactionMode) => string;
  toastStickyChanged: (enabled: boolean) => string;
  toastThinkingChanged: (hidden: boolean) => string;
  toastSettingsSaveFailed: string;

  // Panel tabs
  tabOutline: string;
  tabBookmarks: string;

  // Outline tab
  noAgentInWorkspace: string;
  noAgentHint: string;
  idleAntigravityOutlineTitle: string;
  idleAntigravityOutlineHint: string;
  loadOutlineAction: string;
  loadingTimeline: string;
  emptyOutline: string;
  emptyOutlineFiltered: string;
  filterOutlinePlaceholder: string;
  jumpToTop: string;
  jumpToLatest: string;
  refreshLabel: string;
  loadOlderTurns: string;
  loadingOlderTurns: string;
  olderTurnsCapped: (maxEntries: number) => string;
  turnsSummary: (shown: number, total: number) => string;
  toolCallsCount: (count: number) => string;
  errorBadge: string;
  runningBadge: string;
  waitingBadge: string;
  starTurn: string;
  unstarTurn: string;
  copyPrompt: string;
  toastCopied: string;
  toastCopyFailed: string;
  toastBookmarked: string;
  toastBookmarkRemoved: string;
  toastBookmarkFailed: string;
  toastScrollNotFound: string;
  toastNoActiveChatScroll: string;
  toastWebOnlyScroll: string;

  // Sticky bar (web)
  stickyBackToPrompt: string;
  stickyPrevTurn: string;
  stickyNextTurn: string;
  stickyOpenToc: string;
  stickyDismissTurn: string;

  // Bookmarks tab
  scopeCurrentChat: string;
  scopeAllBookmarks: string;
  filterBookmarksPlaceholder: string;
  allTagsLabel: string;
  emptyBookmarksCurrent: string;
  emptyBookmarksAll: string;
  showMoreBookmarks: (remaining: number) => string;
  editBookmark: string;
  saveLabel: string;
  cancelLabel: string;
  deleteLabel: string;
  jumpToChat: string;
  notePlaceholder: string;
  tagsPlaceholder: string;
  noteLabel: string;
  tagsLabel: string;
  toastBookmarkSaved: string;
  toastBookmarkDeleted: string;

  // Global search screen
  searchPlaceholder: string;
  searchButton: string;
  regexToggle: string;
  providerAll: string;
  providerLabel: (p: string) => string;
  roleAll: string;
  roleUser: string;
  roleAssistant: string;
  searchIdleTitle: string;
  searchIdleHint: string;
  searchNoResults: string;
  searchNoResultsHint: string;
  searchStats: (hits: number, sessions: number, ms: number, truncated: boolean) => string;
  openAgentButton: string;
  bookmarkHitButton: string;
  copyHitButton: string;
  expandExcerpt: string;
  collapseExcerpt: string;
  turnLabel: (n: number) => string;

  // Compact tool row
  compactInputLabel: string;
  compactOutputLabel: string;
  compactEmptyDetail: string;
  compactCopyTarget: string;
  compactCopyOutput: string;

  // Settings screen
  settingsSectionNavigation: string;
  settingsStickyLabel: string;
  settingsStickyHint: string;
  settingsShowHeaderButtonLabel: string;
  settingsShowHeaderButtonHint: string;
  settingsCompactionLabel: string;
  settingsCompactionHint: string;
  settingsCompactionOff: string;
  settingsCompactionHideReadSearch: string;
  settingsCompactionHideAll: string;
  settingsCompactionReadSearch: string;
  settingsCompactionAll: string;
  settingsHideThinkingLabel: string;
  settingsHideThinkingHint: string;
  settingsLanguageLabel: string;
  settingsLanguageHint: string;
  settingsLanguageAuto: string;
  settingsLanguageZh: string;
  settingsLanguageEn: string;
  settingsSectionSearch: string;
  settingsSourcePaseoLabel: string;
  settingsSourcePaseoHint: string;
  settingsSourceClaudeLabel: string;
  settingsSourceClaudeHint: string;
  settingsSourceCodexLabel: string;
  settingsSourceCodexHint: string;
  settingsSourceAgyLabel: string;
  settingsSourceAgyHint: string;
  settingsMaxResultsLabel: string;
  settingsMaxResultsHint: string;
}

const COMPACTION_MODE_ZH: Record<ToolCompactionMode, string> = {
  off: "原生归类（推荐）",
  hide_read_search: "隐藏读/搜过程",
  hide_all_completed: "超净（隐藏已完成工具）",
  read_search: "细行·仅读/搜",
  all_completed: "细行·全部工具",
};

const COMPACTION_MODE_EN: Record<ToolCompactionMode, string> = {
  off: "Native Grouping (Recommended)",
  hide_read_search: "Hide Read & Search",
  hide_all_completed: "Ultra-Clean (Hide Completed Tools)",
  read_search: "Slim Row · Read/Search",
  all_completed: "Slim Row · All Tools",
};

const PROVIDER_ZH: Record<ChatProviderSource, string> = {
  paseo: "Paseo",
  claude: "Claude Code",
  codex: "Codex",
  antigravity: "Antigravity",
};

const PROVIDER_EN: Record<ChatProviderSource, string> = {
  paseo: "Paseo",
  claude: "Claude Code",
  codex: "Codex",
  antigravity: "Antigravity",
};

function formatProviderLabel(
  provider: string,
  knownMap: Record<ChatProviderSource, string>,
): string {
  const norm = provider.trim().toLowerCase();
  if (!norm) return knownMap.paseo;
  if (norm in knownMap) {
    return knownMap[norm as ChatProviderSource];
  }
  if (norm === "fx") return "FX";
  return norm
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

const ZH_COPY: NavigatorCopy = {
  pluginTitle: "对话导航与检索",
  panelTitle: "对话导航",
  searchScreenTitle: "全文检索",
  sidebarSearchTitle: "全文检索",

  headerButtonTitle: "对话导航与检索",
  menuOpenToc: "打开对话大纲 TOC",
  menuOpenGlobalSearch: "全局历史全文搜索",
  menuToggleCompaction: (mode) => `信息流精简（当前：${COMPACTION_MODE_ZH[mode]}）`,
  menuToggleSticky: (enabled) => (enabled ? "隐藏置顶提问细条" : "显示置顶提问细条"),
  menuToggleThinking: (hidden) => (hidden ? "恢复显示已完成 Thinking" : "隐藏已完成 Thinking"),
  slashTocDescription: "打开右侧对话大纲 TOC 面板，快速定位长对话回合",
  slashTocArgHint: "[过滤关键词]",
  slashSearchDescription: "跨所有 Provider 全局搜索历史聊天记录",
  slashSearchArgHint: "[搜索关键词]",
  cmdOpenToc: "打开对话大纲与书签",
  cmdOpenGlobalSearch: "全局历史聊天全文搜索",
  toastCompactionChanged: (mode) => `信息流模式已切换为：${COMPACTION_MODE_ZH[mode]}`,
  toastStickyChanged: (enabled) => (enabled ? "已开启置顶提问细条" : "已关闭置顶提问细条"),
  toastThinkingChanged: (hidden) => (hidden ? "已隐藏已完成 Thinking 过程" : "已恢复显示 Thinking 过程"),
  toastSettingsSaveFailed: "设置保存失败，已恢复原值",

  tabOutline: "对话大纲",
  tabBookmarks: "星标书签",

  noAgentInWorkspace: "当前工作区暂无活跃对话",
  noAgentHint: "在工作区中发起一次对话后，右侧大纲将自动同步每个提问回合。",
  idleAntigravityOutlineTitle: "按需加载 Antigravity 大纲",
  idleAntigravityOutlineHint:
    "当前未聚焦该 Antigravity 对话标签页；为避免自动读取空闲会话，请切换至其对话或点击下方手动加载。",
  loadOutlineAction: "加载对话大纲",
  loadingTimeline: "正在同步对话时间线…",
  emptyOutline: "暂无提问回合",
  emptyOutlineFiltered: "没有匹配该关键词的回合",
  filterOutlinePlaceholder: "过滤回合 (#序号 / 提问 / 回复)…",
  jumpToTop: "跳至开头",
  jumpToLatest: "跳至最新",
  refreshLabel: "刷新",
  loadOlderTurns: "加载更早回合",
  loadingOlderTurns: "正在加载更早回合…",
  olderTurnsCapped: (maxEntries) =>
    `已达大纲内存上限（${maxEntries} 条），更早记录请用全局搜索`,
  turnsSummary: (shown, total) =>
    shown === total ? `共 ${total} 轮对话` : `匹配 ${shown} / ${total} 轮`,
  toolCallsCount: (count) => `${count} 工具`,
  errorBadge: "错误",
  runningBadge: "进行中",
  waitingBadge: "等待中",
  starTurn: "收藏此回合",
  unstarTurn: "取消收藏",
  copyPrompt: "复制提问",
  toastCopied: "已复制到剪贴板",
  toastCopyFailed: "复制失败",
  toastBookmarked: "已加入星标书签",
  toastBookmarkRemoved: "已移出星标书签",
  toastBookmarkFailed: "书签保存失败",
  toastScrollNotFound: "当前视图未渲染该回合，请先在聊天区向上滚动加载",
  toastNoActiveChatScroll: "当前视图未挂载可滚动的对话窗口",
  toastWebOnlyScroll: "滚动定位仅支持桌面端与 Web 端",

  stickyBackToPrompt: "回到提问",
  stickyPrevTurn: "上一轮",
  stickyNextTurn: "下一轮",
  stickyOpenToc: "大纲",
  stickyDismissTurn: "暂时隐藏本轮置顶条",

  scopeCurrentChat: "当前对话",
  scopeAllBookmarks: "全部书签",
  filterBookmarksPlaceholder: "搜索书签内容、备注或标签…",
  allTagsLabel: "全部标签",
  emptyBookmarksCurrent: "当前对话还没有星标书签，在大纲中点击 ★ 即可收藏",
  emptyBookmarksAll: "还没有任何星标书签，在对话大纲或全局搜索中点击 ★ 收藏",
  showMoreBookmarks: (remaining) => `显示更多（剩余 ${remaining} 条）`,
  editBookmark: "编辑",
  saveLabel: "保存",
  cancelLabel: "取消",
  deleteLabel: "删除",
  jumpToChat: "跳转对话",
  notePlaceholder: "添加备注说明…",
  tagsPlaceholder: "标签，逗号分隔（如：架构, 待办）",
  noteLabel: "备注",
  tagsLabel: "标签",
  toastBookmarkSaved: "书签备注已更新",
  toastBookmarkDeleted: "书签已删除",

  searchPlaceholder: "输入关键词跨 Paseo / Claude / Codex / Antigravity 秒搜历史聊天…",
  searchButton: "搜索",
  regexToggle: "正则",
  providerAll: "全部来源",
  providerLabel: (p) => formatProviderLabel(p, PROVIDER_ZH),
  roleAll: "全部角色",
  roleUser: "用户提问",
  roleAssistant: "AI 回复",
  searchIdleTitle: "跨所有 Provider 历史聊天全文秒搜",
  searchIdleHint:
    "本地只读扫描 Paseo、Claude Code、Codex 与 Antigravity 会话记录，支持正则过滤、一键复制、收藏书签或直达对话。",
  searchNoResults: "未找到匹配的历史记录",
  searchNoResultsHint: "试试换一个关键词、取消角色过滤，或在插件设置中确认已开启对应数据源。",
  searchStats: (hits, sessions, ms, truncated) =>
    `找到 ${hits}${truncated ? "+" : ""} 条匹配 · 扫描 ${sessions} 个会话 · ${ms}ms`,
  openAgentButton: "打开对话",
  bookmarkHitButton: "收藏",
  copyHitButton: "复制",
  expandExcerpt: "展开上下文",
  collapseExcerpt: "收起",
  turnLabel: (n) => `#${n}`,

  compactInputLabel: "输入参数",
  compactOutputLabel: "执行输出",
  compactEmptyDetail: "无额外输入或输出详情",
  compactCopyTarget: "复制目标",
  compactCopyOutput: "复制输出",

  settingsSectionNavigation: "导航与视图增强",
  settingsStickyLabel: "置顶当前 Prompt 浮条",
  settingsStickyHint: "在长 AI 回复中向下滚动时，于聊天区顶部浮动显示当前提问摘要与快捷跳转（桌面/Web 端）",
  settingsShowHeaderButtonLabel: "在工作区顶栏显示导航菜单按钮",
  settingsShowHeaderButtonHint: "默认隐藏以保持顶栏极简；关闭后仍可通过置顶条「大纲」按钮、/toc、/chat-search 与 Cmd+K 完整使用",
  settingsCompactionLabel: "信息流工具归类与精简模式",
  settingsCompactionHint:
    "默认保留 Paseo 原生多工具连续归类（最整洁）；也可直接隐藏已完成的只读/搜索或全部常规工具调用（始终保留报错、运行中、进度条与提问弹窗）",
  settingsCompactionOff: "原生连续归类（推荐，自动合并连续读写）",
  settingsCompactionHideReadSearch: "极简：隐藏已完成的读文件/搜索/列表",
  settingsCompactionHideAll: "超净：隐藏全部已完成常规工具（仅留正文与关键步骤）",
  settingsCompactionReadSearch: "细行展开：仅读/搜工具逐条细行",
  settingsCompactionAll: "细行展开：全部已完成工具逐条细行",
  settingsHideThinkingLabel: "隐藏已完成 Thinking 思考过程",
  settingsHideThinkingHint: "仅在思考进行中展示，思考完成后自动收起以进一步精简信息流",
  settingsLanguageLabel: "界面语言",
  settingsLanguageHint: "覆盖插件面板与搜索页的显示语言",
  settingsLanguageAuto: "跟随 Paseo 应用语言",
  settingsLanguageZh: "简体中文",
  settingsLanguageEn: "English",
  settingsSectionSearch: "全局历史检索数据源",
  settingsSourcePaseoLabel: "Paseo 对话记录",
  settingsSourcePaseoHint: "扫描活跃与归档 Paseo Agent 及 ~/.paseo/agents/ 本地记录",
  settingsSourceClaudeLabel: "Claude Code 记录",
  settingsSourceClaudeHint: "扫描 ~/.claude/projects/**/*.jsonl",
  settingsSourceCodexLabel: "Codex 会话记录",
  settingsSourceCodexHint: "扫描 ~/.codex/sessions/**/*.jsonl",
  settingsSourceAgyLabel: "Antigravity 记录",
  settingsSourceAgyHint: "扫描 ~/.gemini/antigravity-cli/brain/*/.system_generated/logs/transcript*.jsonl",
  settingsMaxResultsLabel: "单次搜索最大结果数",
  settingsMaxResultsHint: "限制每次全文检索返回的匹配条数以保持毫秒级响应",
};

const EN_COPY: NavigatorCopy = {
  pluginTitle: "Chat Navigator & Search",
  panelTitle: "Navigator",
  searchScreenTitle: "Full-Text Search",
  sidebarSearchTitle: "Full-Text Search",

  headerButtonTitle: "Chat Navigator & Search",
  menuOpenToc: "Open Conversation Outline (TOC)",
  menuOpenGlobalSearch: "Global Chat History Search",
  menuToggleCompaction: (mode) => `Timeline Stream Mode (${COMPACTION_MODE_EN[mode]})`,
  menuToggleSticky: (enabled) => (enabled ? "Hide Sticky Prompt Strip" : "Show Sticky Prompt Strip"),
  menuToggleThinking: (hidden) => (hidden ? "Show Completed Thinking" : "Hide Completed Thinking"),
  slashTocDescription: "Open the Conversation Outline TOC panel to jump between turns",
  slashTocArgHint: "[filter keyword]",
  slashSearchDescription: "Full-text search chat history across all providers",
  slashSearchArgHint: "[search query]",
  cmdOpenToc: "Open Conversation Outline & Bookmarks",
  cmdOpenGlobalSearch: "Global Cross-Provider Chat Search",
  toastCompactionChanged: (mode) => `Timeline stream mode: ${COMPACTION_MODE_EN[mode]}`,
  toastStickyChanged: (enabled) => (enabled ? "Sticky prompt strip enabled" : "Sticky prompt strip hidden"),
  toastThinkingChanged: (hidden) => (hidden ? "Completed Thinking hidden" : "Completed Thinking visible"),
  toastSettingsSaveFailed: "Failed to save settings; reverted to previous value",

  tabOutline: "Outline",
  tabBookmarks: "Bookmarks",

  noAgentInWorkspace: "No active conversation in this workspace",
  noAgentHint: "Start a chat in this workspace to populate the live turn outline.",
  idleAntigravityOutlineTitle: "Load Antigravity Outline on Demand",
  idleAntigravityOutlineHint:
    "This idle Antigravity chat is not currently focused. Switch to its chat tab or click below to load its outline.",
  loadOutlineAction: "Load Outline",
  loadingTimeline: "Syncing conversation timeline…",
  emptyOutline: "No prompt turns yet",
  emptyOutlineFiltered: "No turns match your filter",
  filterOutlinePlaceholder: "Filter turns (#index / prompt / reply)…",
  jumpToTop: "Top",
  jumpToLatest: "Latest",
  refreshLabel: "Refresh",
  loadOlderTurns: "Load older turns",
  loadingOlderTurns: "Loading older turns…",
  olderTurnsCapped: (maxEntries) =>
    `Outline cap reached (${maxEntries} entries); use Global Search for older turns`,
  turnsSummary: (shown, total) =>
    shown === total ? `${total} turns` : `${shown} / ${total} turns`,
  toolCallsCount: (count) => `${count} tools`,
  errorBadge: "Error",
  runningBadge: "Live",
  waitingBadge: "Waiting",
  starTurn: "Bookmark turn",
  unstarTurn: "Remove bookmark",
  copyPrompt: "Copy prompt",
  toastCopied: "Copied to clipboard",
  toastCopyFailed: "Failed to copy",
  toastBookmarked: "Saved to bookmarks",
  toastBookmarkRemoved: "Removed from bookmarks",
  toastBookmarkFailed: "Failed to save bookmark",
  toastScrollNotFound: "Turn is not currently mounted in chat view; scroll up to load older messages",
  toastNoActiveChatScroll: "No active chat view is currently mounted",
  toastWebOnlyScroll: "Scroll jumping is available on desktop and web",

  stickyBackToPrompt: "Back to Prompt",
  stickyPrevTurn: "Prev",
  stickyNextTurn: "Next",
  stickyOpenToc: "TOC",
  stickyDismissTurn: "Dismiss for this turn",

  scopeCurrentChat: "Current Chat",
  scopeAllBookmarks: "All Bookmarks",
  filterBookmarksPlaceholder: "Search bookmarks, notes, or tags…",
  allTagsLabel: "All Tags",
  emptyBookmarksCurrent: "No bookmarks in this chat yet. Click ★ on any outline item.",
  emptyBookmarksAll: "No bookmarks saved yet. Star any turn from the outline or global search.",
  showMoreBookmarks: (remaining) => `Show more (${remaining} left)`,
  editBookmark: "Edit",
  saveLabel: "Save",
  cancelLabel: "Cancel",
  deleteLabel: "Delete",
  jumpToChat: "Open Chat",
  notePlaceholder: "Add a note…",
  tagsPlaceholder: "Comma-separated tags (e.g. architecture, todo)",
  noteLabel: "Note",
  tagsLabel: "Tags",
  toastBookmarkSaved: "Bookmark updated",
  toastBookmarkDeleted: "Bookmark deleted",

  searchPlaceholder: "Search across Paseo, Claude Code, Codex, and Antigravity transcripts…",
  searchButton: "Search",
  regexToggle: "Regex",
  providerAll: "All Sources",
  providerLabel: (p) => formatProviderLabel(p, PROVIDER_EN),
  roleAll: "All Roles",
  roleUser: "User",
  roleAssistant: "Assistant",
  searchIdleTitle: "Global Cross-Provider Chat Search",
  searchIdleHint:
    "Fast local read-only search over Paseo, Claude Code, Codex, and Antigravity transcripts with regex support, bookmarking, and direct agent jump.",
  searchNoResults: "No matching messages found",
  searchNoResultsHint:
    "Try another keyword, broaden provider/role filters, or verify enabled sources in plugin settings.",
  searchStats: (hits, sessions, ms, truncated) =>
    `${hits}${truncated ? "+" : ""} hits · ${sessions} sessions scanned · ${ms}ms`,
  openAgentButton: "Open Agent",
  bookmarkHitButton: "Bookmark",
  copyHitButton: "Copy",
  expandExcerpt: "Expand",
  collapseExcerpt: "Collapse",
  turnLabel: (n) => `#${n}`,

  compactInputLabel: "Input",
  compactOutputLabel: "Output",
  compactEmptyDetail: "No additional input or output details",
  compactCopyTarget: "Copy target",
  compactCopyOutput: "Copy output",

  settingsSectionNavigation: "Navigation & Timeline",
  settingsStickyLabel: "Sticky Current Prompt Bar",
  settingsStickyHint:
    "Float a translucent current-prompt bar at the top of the chat viewport while scrolling long responses (desktop/web)",
  settingsShowHeaderButtonLabel: "Show Workspace Header Menu Button",
  settingsShowHeaderButtonHint:
    "Hidden by default for a cleaner top header; Outline TOC, bookmarks, and search remain available via the sticky bar, /toc, /chat-search, and Cmd+K",
  settingsCompactionLabel: "Timeline Stream & Tool Grouping",
  settingsCompactionHint:
    "Defaults to Paseo native consecutive tool grouping (cleanest). Or hide completed read/search or all routine tools while always keeping live, failed, progress, and question items.",
  settingsCompactionOff: "Native Grouping (recommended)",
  settingsCompactionHideReadSearch: "Minimal: Hide completed Read / Search / List",
  settingsCompactionHideAll: "Ultra-Clean: Hide all completed routine tools",
  settingsCompactionReadSearch: "Slim Rows: Read / Search / List",
  settingsCompactionAll: "Slim Rows: All completed tools",
  settingsHideThinkingLabel: "Hide Completed Thinking Rows",
  settingsHideThinkingHint: "Show Thinking while streaming and automatically hide once completed",
  settingsLanguageLabel: "Language",
  settingsLanguageHint: "Override display language for plugin surfaces",
  settingsLanguageAuto: "Follow Paseo locale",
  settingsLanguageZh: "简体中文",
  settingsLanguageEn: "English",
  settingsSectionSearch: "Global Search Sources",
  settingsSourcePaseoLabel: "Paseo Chats",
  settingsSourcePaseoHint: "Scan active & archived Paseo agents and ~/.paseo/agents/",
  settingsSourceClaudeLabel: "Claude Code Transcripts",
  settingsSourceClaudeHint: "Scan ~/.claude/projects/**/*.jsonl",
  settingsSourceCodexLabel: "Codex Session Rollouts",
  settingsSourceCodexHint: "Scan ~/.codex/sessions/**/*.jsonl",
  settingsSourceAgyLabel: "Antigravity Transcripts",
  settingsSourceAgyHint: "Scan ~/.gemini/antigravity-cli/brain/*/.system_generated/logs/transcript*.jsonl",
  settingsMaxResultsLabel: "Max Search Results",
  settingsMaxResultsHint: "Cap returned matches per query to keep search instant",
};

export function getCopy(locale: ResolvedLocale): NavigatorCopy {
  return locale === "zh-CN" ? ZH_COPY : EN_COPY;
}

export function truncateText(text: string, maxChars: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= maxChars) return clean;
  return `${clean.slice(0, Math.max(1, maxChars - 1)).trimEnd()}…`;
}

export function formatShortTimestamp(iso: string | undefined | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const now = new Date();
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  if (sameDay) {
    return `${hh}:${mm}`;
  }
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${month}-${day} ${hh}:${mm}`;
}
