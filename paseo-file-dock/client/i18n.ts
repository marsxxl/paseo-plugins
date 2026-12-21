import type { LanguagePref } from "../shared/contracts";

export type ResolvedLocale = "zh" | "en";

export function resolveLocale(pref: LanguagePref, hostLocale?: string | null): ResolvedLocale {
  if (pref === "zh-CN") return "zh";
  if (pref === "en") return "en";
  return hostLocale && hostLocale.toLowerCase().startsWith("zh") ? "zh" : "en";
}

export interface DockStrings {
  pluginTitle: string;
  panelTitle: string;
  headerButtonTitle: string;
  cmdOpenPanel: string;
  modePreview: string;
  modeSource: string;
  actionRevealFinder: string;
  actionOpenExternal: string;
  actionAttachChat: string;
  actionInsertPath: string;
  actionCopyPath: string;
  actionRefresh: string;
  actionCloseAll: string;
  selectionQuoteAction: string;
  selectionQuotePillAction: (lines: number, chars: number) => string;
  quoteSourceTitle: string;
  selectionCopyAction: string;
  selectionPreviewAction: string;
  selectionTranslateAction: string;
  translateLoading: string;
  translateFailed: string;
  translateCopyAction: string;
  translateQuoteAction: string;
  translateSwapAction: string;
  toastTranslatedCopied: string;
  tableCopyMarkdown: string;
  tableCopyImage: string;
  tableCopySelection: string;
  tableQuoteSelection: string;
  tableClearSelection: string;
  tableSelectedCount: (count: number) => string;
  toastTableMarkdownCopied: string;
  toastTableImageCopied: string;
  toastTableImageDownloaded: string;
  toastTableImageFailed: string;
  lightboxReset: string;
  lightboxCopyImage: string;
  lightboxReveal: string;
  toastImageCopied: string;
  toastImageDownloaded: string;
  toastImageUrlCopied: string;
  toastQuotedSelection: string;
  toastQuotedAsPill: (lines: number, chars: number) => string;
  toastCopiedSelection: string;
  settingsSelectionToolbarLabel: string;
  settingsSelectionToolbarHint: string;
  settingsSelectionTranslateLabel: string;
  settingsSelectionTranslateHint: string;
  settingsTableEnhancementsLabel: string;
  settingsTableEnhancementsHint: string;
  settingsImageLightboxLabel: string;
  settingsImageLightboxHint: string;
  settingsQuoteModeLabel: string;
  settingsQuoteModeHint: string;
  settingsQuoteModeSmart: string;
  settingsQuoteModeAttachment: string;
  settingsQuoteModeInline: string;
  menuPreviewInSidePanel: string;
  menuOpenBesideEditor: string;
  menuRevealInFinder: string;
  menuOpenExternal: string;
  menuOpenInEditor: (editorName: string) => string;
  menuAttachAsPill: string;
  menuInsertPathText: string;
  menuCopyFullPath: string;
  menuCopyFileName: string;
  menuNativeHint: string;
  chipTooltipSuffix: string;
  dropHintAttachment: string;
  dropHintPath: string;
  emptyTitle: string;
  emptyBody: string;
  emptyTips: readonly [string, string, string];
  recentFilesTitle: string;
  loadingFile: string;
  fileMissingTitle: string;
  binaryTitle: string;
  binarySubtitle: string;
  truncatedBanner: string;
  codeLineRange: (start: number, end: number, total: number) => string;
  csvRowRange: (start: number, end: number, total: number) => string;
  pagePrev: string;
  pageNext: string;
  jumpToLine: (line: number) => string;
  lineCharsTruncated: (omitted: number) => string;
  csvFilterPlaceholder: string;
  csvStats: (rows: number, cols: number, truncated: boolean) => string;
  dirEmpty: string;
  dirItemsCount: (count: number) => string;
  toastRevealed: (name: string) => string;
  toastOpenedExternal: (name: string, editorLabel?: string) => string;
  toastCopiedPath: string;
  toastCopiedName: string;
  toastAttachedPill: (name: string) => string;
  toastAlreadyAttached: (name: string) => string;
  toastInsertedPath: (name: string) => string;
  toastNoComposer: string;
  toastActionFailed: (msg: string) => string;
  settingsSectionInteraction: string;
  settingsSectionAppearance: string;
  settingsSectionGeneral: string;
  settingsDropModeLabel: string;
  settingsDropModeHint: string;
  settingsDropModeAttachment: string;
  settingsDropModePath: string;
  settingsPathFormatLabel: string;
  settingsPathFormatHint: string;
  settingsPathFormatPlain: string;
  settingsPathFormatBackticks: string;
  settingsPathFormatAt: string;
  settingsClickActionLabel: string;
  settingsClickActionHint: string;
  settingsClickPreview: string;
  settingsClickBesideEditor: string;
  settingsClickReveal: string;
  settingsClickExternal: string;
  settingsPreferredEditorLabel: string;
  settingsPreferredEditorHint: string;
  settingsEditorSystem: string;
  settingsFileHoverCardLabel: string;
  settingsFileHoverCardHint: string;
  hoverCardCopyPath: string;
  hoverCardReveal: string;
  hoverCardPreview: string;
  hoverCardBeside: string;
  hoverCardOpenWith: (editorName: string) => string;
  hoverCardAmbiguous: string;
  hoverCardMissing: string;
  settingsSectionTranslation: string;
  settingsTranslationModeLabel: string;
  settingsTranslationModeHint: string;
  settingsTranslationModeMyMemory: string;
  settingsTranslationModeOpenAi: string;
  settingsTranslationEndpointLabel: string;
  settingsTranslationEndpointHint: string;
  settingsTranslationModelLabel: string;
  settingsTranslationModelHint: string;
  settingsTranslationApiKeyLabel: string;
  settingsTranslationApiKeyHint: string;
  settingsTranslationApiKeySaved: string;
  settingsTranslationApiKeyMissing: string;
  settingsTranslationApiKeySave: string;
  settingsTranslationApiKeyClear: string;
  toastApiKeySaved: string;
  toastApiKeyCleared: string;
  toastOpenedBeside: (name: string) => string;
  toastAmbiguousPath: (raw: string) => string;
  settingsPanelLocationLabel: string;
  settingsPanelLocationHint: string;
  settingsPanelExplorer: string;
  settingsPanelWorkspace: string;
  settingsBeautifyLabel: string;
  settingsBeautifyHint: string;
  settingsChipStyleLabel: string;
  settingsChipStyleHint: string;
  settingsChipStyleQuiet: string;
  settingsChipStylePill: string;
  settingsInlinePathsLabel: string;
  settingsInlinePathsHint: string;
  settingsExternalDropLabel: string;
  settingsExternalDropHint: string;
  settingsHeaderBtnLabel: string;
  settingsHeaderBtnHint: string;
  settingsHideExplorerFilesLabel: string;
  settingsHideExplorerFilesHint: string;
  settingsHideExplorerChangesLabel: string;
  settingsHideExplorerChangesHint: string;
  settingsLanguageLabel: string;
  settingsLanguageHint: string;
  settingsLangAuto: string;
  settingsLangZh: string;
  settingsLangEn: string;
  settingsResetLabel: string;
  settingsResetHint: string;
  settingsResetAction: string;
  settingsSavedToast: string;
  // Unified Settings Tabs
  tabFileDock: string;
  tabInlineCopy: string;
  tabTitleStyle: string;
  // Inline Code Copy strings
  iccSectionTitle: string;
  iccSectionInfo: string;
  iccEnabledLabel: string;
  iccEnabledHint: string;
  iccScopeLabel: string;
  iccScopeHint: string;
  iccScopeAll: string;
  iccScopeRecognized: string;
  iccPreservePathsLabel: string;
  iccPreservePathsHint: string;
  iccToastLabel: string;
  iccToastHint: string;
  iccCopiedPrefix: string;
  iccCopyFailed: string;
  iccDesktopOnlyNote: string;
  // Title Style strings
  tsGeneralSection: string;
  tsEnabledLabel: string;
  tsEnabledHint: string;
  tsDetailLabel: string;
  tsDetailHint: string;
  tsPresetSection: string;
  tsPresetHint: string;
  tsCustomName: string;
  tsCustomSummary: string;
  tsActiveBadge: string;
  tsPromptSection: string;
  tsPromptLabel: string;
  tsPromptPresetHint: string;
  tsPromptCustomHint: string;
  tsModelLabel: string;
  tsModelHint: string;
  tsModelPlaceholder: string;
  tsQuickModelsLabel: string;
  tsQuickModelsHint: string;
  tsQuickModelsAuto: string;
  tsRetitleTipLabel: string;
  tsRetitleTipHint: string;
  tsResetLabel: string;
  tsResetHint: string;
  tsResetAction: string;
  tsLoading: string;
  tsRetry: string;
  tsLoadFailed: string;
  tsSaveFailed: string;
  tsSlashDescription: string;
  tsSlashArgHint: string;
  tsCmdRetitle: string;
  tsCmdOpenSettings: string;
  tsToastRetitling: string;
  tsToastRetitled: (title: string) => string;
  tsToastRetitleFailed: (msg: string) => string;
}

const ZH_STRINGS: DockStrings = {
  pluginTitle: "文件与效率工作台",
  panelTitle: "文件工作台",
  headerButtonTitle: "文件工作台",
  cmdOpenPanel: "打开文件工作台（右侧预览）",
  modePreview: "预览",
  modeSource: "源码",
  actionRevealFinder: "访达",
  actionOpenExternal: "外部打开",
  actionAttachChat: "引用到对话",
  actionInsertPath: "插入路径",
  actionCopyPath: "复制路径",
  actionRefresh: "刷新",
  actionCloseAll: "关闭全部",
  selectionQuoteAction: "引用到对话",
  selectionQuotePillAction: (lines, chars) =>
    lines > 1 ? `引用胶囊 (${lines}行)` : `引用胶囊 (${chars}字)`,
  quoteSourceTitle: "引用",
  selectionCopyAction: "复制",
  selectionPreviewAction: "右侧预览",
  selectionTranslateAction: "翻译",
  translateLoading: "正在翻译…",
  translateFailed: "翻译暂不可用，请检查网络后重试",
  translateCopyAction: "复制译文",
  translateQuoteAction: "引用译文",
  translateSwapAction: "切换语向",
  toastTranslatedCopied: "已复制译文",
  tableCopyMarkdown: "复制 Markdown",
  tableCopyImage: "复制图片",
  tableCopySelection: "复制所选",
  tableQuoteSelection: "引用所选",
  tableClearSelection: "清除",
  tableSelectedCount: (n) => `已选 ${n} 格`,
  toastTableMarkdownCopied: "已复制表格 Markdown",
  toastTableImageCopied: "已复制高清表格图片到剪贴板",
  toastTableImageDownloaded: "已导出表格 PNG 图片",
  toastTableImageFailed: "表格图片生成失败",
  lightboxReset: "1:1",
  lightboxCopyImage: "复制图片",
  lightboxReveal: "访达",
  toastImageCopied: "已复制图片到剪贴板",
  toastImageDownloaded: "已导出 PNG 图片",
  toastImageUrlCopied: "已复制图片地址",
  toastQuotedSelection: "已引用选中内容到对话输入框",
  toastQuotedAsPill: (lines, chars) =>
    lines > 1
      ? `已折叠为引用胶囊（${lines} 行 · ${chars} 字，全文完整发送）`
      : `已折叠为引用胶囊（${chars} 字，全文完整发送）`,
  toastCopiedSelection: "已复制选中内容",
  settingsSelectionToolbarLabel: "划词浮动引用条",
  settingsSelectionToolbarHint: "选中文字后弹出浮条（长选区自动贴靠输入框上方），也支持 Cmd+Shift+L 随时一键引用",
  settingsSelectionTranslateLabel: "划词即时翻译",
  settingsSelectionTranslateHint: "在划词浮动条中提供「翻译」按钮，自动识别中英互译并弹出可复制/引用的译文卡片",
  settingsTableEnhancementsLabel: "原生 Markdown 表格增强",
  settingsTableEnhancementsHint: "悬停对话表格右上角一键复制 Markdown 或高清 PNG 图片；双击单元格或跨格拖选可导出局部表格",
  settingsImageLightboxLabel: "对话图片滚轮缩放灯箱",
  settingsImageLightboxHint: "点击 Markdown 对话图片开启高清灯箱，支持滚轮 0.25x–8x 缩放、拖拽平移与一键复制",
  settingsQuoteModeLabel: "划词引用方式",
  settingsQuoteModeHint: "长文本自动收折为输入框顶部引用胶囊，不撑爆输入框且全文 100% 完整发给 Agent",
  settingsQuoteModeSmart: "智能模式：短文直接引用，长文自动胶囊（推荐）",
  settingsQuoteModeAttachment: "始终收折为引用胶囊附件",
  settingsQuoteModeInline: "始终作为正文引用块（> ...）插入",
  menuPreviewInSidePanel: "在 Paseo 右侧窗口预览",
  menuOpenBesideEditor: "在 Paseo 分屏编辑器中打开",
  menuRevealInFinder: "在访达中显示",
  menuOpenExternal: "用系统默认应用打开",
  menuOpenInEditor: (editorName) => `用 ${editorName} 打开`,
  menuAttachAsPill: "添加为对话附件胶囊",
  menuInsertPathText: "插入文件路径到输入框",
  menuCopyFullPath: "复制完整路径",
  menuCopyFileName: "复制文件名",
  menuNativeHint: "Shift + 右键：原生菜单",
  chipTooltipSuffix: "左键右侧预览 · 右键访达/更多 · Shift+右键原生菜单 · 拖入输入框引用",
  dropHintAttachment: "松开以文件胶囊形式添加到对话",
  dropHintPath: "松开以插入文件路径到输入框",
  emptyTitle: "点击对话中的文件即可在此预览",
  emptyBody: "支持 HTML 实时渲染、代码语法高亮、CSV 表格、Markdown、图片、PDF 与目录浏览，工作区外绝对路径同样可用。",
  emptyTips: [
    "左键点击对话里的文件胶囊 → 直接在右侧栏分屏预览",
    "右键点击文件胶囊 → 在访达中显示 / 外部打开 / 复制路径",
    "拖动文件胶囊到下方输入框 → 自动变成对话附件或插入路径",
  ],
  recentFilesTitle: "最近打开的文件",
  loadingFile: "正在加载文件预览…",
  fileMissingTitle: "无法读取文件",
  binaryTitle: "该文件为二进制格式，暂不支持直接文本预览",
  binarySubtitle: "你可以在访达中定位它，或使用系统默认应用打开。",
  truncatedBanner: "文件较大，仅展示前部分内容。可点击右上角在外部应用查看完整文件。",
  codeLineRange: (start, end, total) => `第 ${start}–${end} 行 / 共 ${total} 行`,
  csvRowRange: (start, end, total) => `第 ${start}–${end} 行 / 共 ${total} 行`,
  pagePrev: "上一页",
  pageNext: "下一页",
  jumpToLine: (line) => `定位 L${line}`,
  lineCharsTruncated: (omitted) => ` …（已折叠后续 ${omitted} 字符）`,
  csvFilterPlaceholder: "筛选表格行…",
  csvStats: (rows, cols, truncated) =>
    `${rows} 行 · ${cols} 列${truncated ? "（已截断前 2000 行）" : ""}`,
  dirEmpty: "目录为空",
  dirItemsCount: (count) => `${count} 项`,
  toastRevealed: (name) => `已在访达中定位：${name}`,
  toastOpenedExternal: (name, editorLabel) =>
    editorLabel ? `已在 ${editorLabel} 中打开：${name}` : `已用默认应用打开：${name}`,
  toastCopiedPath: "已复制完整文件路径",
  toastCopiedName: "已复制文件名",
  toastAttachedPill: (name) => `已添加文件胶囊：${name}`,
  toastAlreadyAttached: (name) => `该文件已在对话附件中：${name}`,
  toastInsertedPath: (name) => `已插入路径：${name}`,
  toastNoComposer: "未找到当前对话输入框，请先进入一个 Agent 对话",
  toastActionFailed: (msg) => `操作失败：${msg}`,
  settingsSectionInteraction: "拖入与点击行为",
  settingsSectionAppearance: "文件胶囊与识别",
  settingsSectionGeneral: "界面与语言",
  settingsDropModeLabel: "拖入输入框模式",
  settingsDropModeHint: "控制将聊天中的文件胶囊拖进输入框（或点击引用按钮）时的写入方式",
  settingsDropModeAttachment: "文件胶囊附件（推荐）",
  settingsDropModePath: "插入文件路径文本",
  settingsPathFormatLabel: "插入路径格式",
  settingsPathFormatHint: "仅在「插入文件路径文本」模式下生效",
  settingsPathFormatPlain: "纯路径（含空格自动加引号）",
  settingsPathFormatBackticks: "反引号包裹（`/path/to/file`）",
  settingsPathFormatAt: "@ 前缀引用（@/path/to/file）",
  settingsClickActionLabel: "左键点击默认动作",
  settingsClickActionHint: "按住 Alt/Option 点击可临时在访达中显示，按住 Cmd/Ctrl 点击可外部打开",
  settingsClickPreview: "在 Paseo 右侧栏预览",
  settingsClickBesideEditor: "代码走 Paseo 分屏编辑器，其余走右侧栏预览",
  settingsClickReveal: "在访达中显示",
  settingsClickExternal: "用选定编辑器 / 默认应用打开",
  settingsPreferredEditorLabel: "本地打开编辑器",
  settingsPreferredEditorHint: "控制「外部打开」、Cmd/Ctrl+点击 与悬停文件卡直开按钮使用的本机应用（自动探测已安装编辑器，支持 Vim/Neovim 终端打开）",
  settingsEditorSystem: "系统默认应用",
  settingsFileHoverCardLabel: "文件链接悬停快捷卡",
  settingsFileHoverCardHint: "悬停对话中的本地文件链接时显示文件大小、复制路径、访达定位与本地编辑器直开按钮",
  hoverCardCopyPath: "复制路径",
  hoverCardReveal: "访达显示",
  hoverCardPreview: "侧栏预览",
  hoverCardBeside: "分屏打开",
  hoverCardOpenWith: (editorName) => `用 ${editorName} 打开`,
  hoverCardAmbiguous: "工作区存在多个同名文件",
  hoverCardMissing: "文件不存在或路径不可达",
  settingsSectionTranslation: "划词翻译引擎",
  settingsTranslationModeLabel: "翻译服务",
  settingsTranslationModeHint: "默认使用免 Key 的 MyMemory；可切换为自定义 OpenAI 兼容端点实现流式就地翻译（不含工具调用，且禁用 Google/Antigravity 端点）",
  settingsTranslationModeMyMemory: "免费公共机翻（MyMemory · 免 Key）",
  settingsTranslationModeOpenAi: "自定义 OpenAI 兼容端点（支持流式）",
  settingsTranslationEndpointLabel: "API Endpoint",
  settingsTranslationEndpointHint: "如 https://api.openai.com/v1 或任意 OpenAI 兼容 /v1/chat/completions 地址",
  settingsTranslationModelLabel: "翻译模型",
  settingsTranslationModelHint: "推荐轻量快速模型（如 gpt-4o-mini、deepseek-chat、qwen-turbo）",
  settingsTranslationApiKeyLabel: "API Key（仅保存在本机守护进程）",
  settingsTranslationApiKeyHint: "以 0600 权限单独保存在 ~/.paseo/plugin-data/paseo-file-dock/，不写入前端设置",
  settingsTranslationApiKeySaved: "已配置本机 API Key",
  settingsTranslationApiKeyMissing: "尚未设置 API Key（本地免鉴权端点可留空）",
  settingsTranslationApiKeySave: "保存 Key",
  settingsTranslationApiKeyClear: "清除 Key",
  toastApiKeySaved: "已安全保存翻译 API Key",
  toastApiKeyCleared: "已清除翻译 API Key",
  toastOpenedBeside: (name) => `已在分屏编辑器打开：${name}`,
  toastAmbiguousPath: (raw) => `工作区存在多个匹配的「${raw}」，请使用更完整的相对路径`,
  settingsPanelLocationLabel: "预览窗口打开位置",
  settingsPanelLocationHint: "选择点击文件后预览标签页的停靠区域",
  settingsPanelExplorer: "右侧 Explorer 边栏（推荐）",
  settingsPanelWorkspace: "工作区主标签栏",
  settingsBeautifyLabel: "美化聊天文件链接样式",
  settingsBeautifyHint: "为对话中识别到的本地文件链接应用点击与悬停交互样式",
  settingsChipStyleLabel: "文件链接视觉样式",
  settingsChipStyleHint: "静谧行内链接无边框无图标，贴近 Antigravity 阅读观感；依然完整支持预览、右键菜单与拖入输入框",
  settingsChipStyleQuiet: "静谧行内链接 (Antigravity · 推荐)",
  settingsChipStylePill: "图标圆角胶囊 (经典 Pill)",
  settingsInlinePathsLabel: "识别行内代码中的本地路径",
  settingsInlinePathsHint: "自动识别消息里类似 `~/Documents/...`、`/Users/...`、`src/app.ts` 的行内路径",
  settingsExternalDropLabel: "用文件工作台接管访达拖入",
  settingsExternalDropHint: "默认关闭（Paseo 0.22+ 已原生支持拖入任意文件）；开启后拖入非图片文件到输入框将改按上方「拖入输入框模式」插入路径或文件胶囊",
  settingsHeaderBtnLabel: "顶栏显示独立文件工作台按钮",
  settingsHeaderBtnHint: "默认关闭（推荐直接点最右侧 Paseo 原生侧栏按钮展开/收起文件工作台）；开启后会在顶栏额外显示快捷入口",
  settingsHideExplorerFilesLabel: "隐藏右侧栏内置「文件」标签",
  settingsHideExplorerFilesHint: "全局隐藏 Paseo 右侧 Explorer 顶部内置的「文件 (Files)」标签页，关闭开关可随时恢复",
  settingsHideExplorerChangesLabel: "隐藏右侧栏内置「更改」标签",
  settingsHideExplorerChangesHint: "全局隐藏 Paseo 右侧 Explorer 顶部内置的「更改 (Changes)」标签页，关闭开关可随时恢复",
  settingsLanguageLabel: "界面语言",
  settingsLanguageHint: "默认自动跟随 Paseo 客户端语言",
  settingsLangAuto: "跟随系统 / Paseo",
  settingsLangZh: "简体中文",
  settingsLangEn: "English",
  settingsResetLabel: "恢复默认配置",
  settingsResetHint: "将文件工作台的所有选项重置为默认值",
  settingsResetAction: "恢复默认",
  settingsSavedToast: "配置已保存",
  tabFileDock: "文件预览",
  tabInlineCopy: "行内代码复制",
  tabTitleStyle: "工作区命名",
  iccSectionTitle: "点击复制行为",
  iccSectionInfo:
    "左键单击聊天里的普通行内代码直接复制到剪贴板，屏蔽误判文件路径导致的 ENOENT 弹窗；已识别的本地文件胶囊仍优先走文件工作台预览。按住 ⌘ / Ctrl / Shift 点击保留原生行为。",
  iccEnabledLabel: "启用行内代码单击复制",
  iccEnabledHint: "对未被识别为本地文件的行内代码，单击直接复制文本到剪贴板。",
  iccScopeLabel: "生效范围",
  iccScopeHint: "选择对全部非文件行内代码生效，还是仅对 Paseo 自动识别为路径的行内代码生效。",
  iccScopeAll: "全部行内代码（推荐）",
  iccScopeRecognized: "仅自动识别的路径（带 /）",
  iccPreservePathsLabel: "明确本机路径保留跳转",
  iccPreservePathsHint:
    "当关闭「识别行内代码中的本地路径」或使用 Better Paseo 时，/Users/...、~/...、./... 仍保留左键打开；按住 Option 点击可强制复制。",
  iccToastLabel: "显示复制成功提示",
  iccToastHint: "复制成功后弹出简短的「已复制」提示条并闪烁绿色边框。",
  iccCopiedPrefix: "已复制：",
  iccCopyFailed: "复制行内代码失败",
  iccDesktopOnlyNote: "行内代码单击复制仅在 Paseo 桌面端与 Web 端生效。",
  tsGeneralSection: "自动命名",
  tsEnabledLabel: "新建工作区自动中文命名",
  tsEnabledHint: "在新建工作区发出首条消息后，按所选风格与长度自动总结并更新侧边栏标题。",
  tsDetailLabel: "信息详细度 / 长度",
  tsDetailHint: "与下方 4 套风格自由组合（4×3 = 12 种效果），切换后下方示例实时联动。",
  tsPresetSection: "风格预设（点选立即生效）",
  tsPresetHint: "支持在 4 套内置中文风格与自定义提示词之间随时切换，无需重载插件。",
  tsCustomName: "自定义提示词",
  tsCustomSummary: "完全按你在下方手写的语言、格式与字数规则生成标题（不受上方长度档位覆盖）。",
  tsActiveBadge: "当前使用",
  tsPromptSection: "提示词与模型",
  tsPromptLabel: "当前生效提示词",
  tsPromptPresetHint: "由当前「风格预设 + 信息详细度」组合生成；直接修改会自动切为「自定义」并保存。",
  tsPromptCustomHint: "当前为自定义模式，修改后自动保存。",
  tsModelLabel: "后台命名模型",
  tsModelHint:
    "格式为 provider/model；留空则优先跟随「元数据」设置，并自动选用可用的非 Antigravity 轻量模型（为保护账号安全，后台命名始终排除 Antigravity）。",
  tsModelPlaceholder: "留空自动选择安全轻量模型，或填如 claude/claude-haiku-4-5",
  tsQuickModelsLabel: "宿主可用安全模型（按分组快选）",
  tsQuickModelsHint: "点击下方分组模型即可一键填入；列表已按账号安全规则自动过滤 Antigravity",
  tsQuickModelsAuto: "自动选择（推荐）",
  tsRetitleTipLabel: "随时测试不同风格与长度",
  tsRetitleTipHint:
    "在任意对话输入 /retitle，也可指定风格或长度，如 /retitle tag detailed、/retitle 适中、/retitle emoji 详细。",
  tsResetLabel: "恢复命名默认设置",
  tsResetHint: "重置为默认风格（标签分类风）、适中长度、默认提示词与默认轻量模型。",
  tsResetAction: "重置",
  tsLoading: "正在加载…",
  tsRetry: "重试",
  tsLoadFailed: "无法读取命名设置，请重试。",
  tsSaveFailed: "保存命名设置失败。",
  tsSlashDescription: "按当前风格与长度（或指定参数）立即重新生成当前工作区标题",
  tsSlashArgHint: "[verb|tag|noun|emoji] [精简|适中|详细] [可选补充要求]",
  tsCmdRetitle: "按当前风格重新命名工作区",
  tsCmdOpenSettings: "切换工作区标题风格",
  tsToastRetitling: "正在生成中文工作区标题…",
  tsToastRetitled: (title) => `已重命名为：${title}`,
  tsToastRetitleFailed: (msg) => `重命名失败：${msg}`,
};

const EN_STRINGS: DockStrings = {
  pluginTitle: "File & Chat Dock",
  panelTitle: "File Dock",
  headerButtonTitle: "File Dock",
  cmdOpenPanel: "Open File Dock (Side Preview)",
  modePreview: "Preview",
  modeSource: "Source",
  actionRevealFinder: "Reveal",
  actionOpenExternal: "Open External",
  actionAttachChat: "Attach to Chat",
  actionInsertPath: "Insert Path",
  actionCopyPath: "Copy Path",
  actionRefresh: "Refresh",
  actionCloseAll: "Close All",
  selectionQuoteAction: "Quote to Chat",
  selectionQuotePillAction: (lines, chars) =>
    lines > 1 ? `Quote Pill (${lines}L)` : `Quote Pill (${chars}c)`,
  quoteSourceTitle: "Quote",
  selectionCopyAction: "Copy",
  selectionPreviewAction: "Preview",
  selectionTranslateAction: "Translate",
  translateLoading: "Translating…",
  translateFailed: "Translation unavailable. Check network and retry.",
  translateCopyAction: "Copy",
  translateQuoteAction: "Quote",
  translateSwapAction: "Swap",
  toastTranslatedCopied: "Copied translation",
  tableCopyMarkdown: "Copy Markdown",
  tableCopyImage: "Copy Image",
  tableCopySelection: "Copy Cells",
  tableQuoteSelection: "Quote Cells",
  tableClearSelection: "Clear",
  tableSelectedCount: (n) => `${n} cell${n > 1 ? "s" : ""}`,
  toastTableMarkdownCopied: "Copied table as Markdown",
  toastTableImageCopied: "Copied table PNG to clipboard",
  toastTableImageDownloaded: "Downloaded table PNG image",
  toastTableImageFailed: "Failed to render table image",
  lightboxReset: "1:1",
  lightboxCopyImage: "Copy Image",
  lightboxReveal: "Reveal",
  toastImageCopied: "Copied image to clipboard",
  toastImageDownloaded: "Downloaded PNG image",
  toastImageUrlCopied: "Copied image URL",
  toastQuotedSelection: "Quoted selection to chat composer",
  toastQuotedAsPill: (lines, chars) =>
    lines > 1
      ? `Attached quote pill (${lines} lines · ${chars} chars, full text sent)`
      : `Attached quote pill (${chars} chars, full text sent)`,
  toastCopiedSelection: "Copied selected text",
  settingsSelectionToolbarLabel: "Floating Selection Quote Bar",
  settingsSelectionToolbarHint: "Show a floating quote bar on selection (auto-docks above composer for long selections; Cmd/Ctrl+Shift+L always works)",
  settingsSelectionTranslateLabel: "Instant Selection Translate",
  settingsSelectionTranslateHint: "Add a Translate button to the floating selection bar for one-click EN/ZH translation with copy & quote",
  settingsTableEnhancementsLabel: "Native Markdown Table Actions",
  settingsTableEnhancementsHint: "Hover chat tables to copy as Markdown or HiDPI PNG; double-click or drag across cells to copy/quote a sub-table",
  settingsImageLightboxLabel: "Chat Image Zoom Lightbox",
  settingsImageLightboxHint: "Click Markdown chat images to open a zoomable (0.25x–8x) & pannable lightbox viewer",
  settingsQuoteModeLabel: "Selection Quote Format",
  settingsQuoteModeHint: "Long selections collapse into a compact composer pill so the input stays clean while sending full text to the agent",
  settingsQuoteModeSmart: "Smart: inline for short, pill for long (Recommended)",
  settingsQuoteModeAttachment: "Always attach as quote pill",
  settingsQuoteModeInline: "Always insert as Markdown blockquote",
  menuPreviewInSidePanel: "Preview in Paseo Side Panel",
  menuOpenBesideEditor: "Open Beside in Paseo Editor",
  menuRevealInFinder: "Reveal in Finder / Explorer",
  menuOpenExternal: "Open in Default App",
  menuOpenInEditor: (editorName) => `Open in ${editorName}`,
  menuAttachAsPill: "Attach as File Pill",
  menuInsertPathText: "Insert File Path into Composer",
  menuCopyFullPath: "Copy Full Path",
  menuCopyFileName: "Copy File Name",
  menuNativeHint: "Shift + Right-click: native menu",
  chipTooltipSuffix: "Click to preview · Right-click for menu · Shift+Right-click native · Drag into composer",
  dropHintAttachment: "Drop to attach file pill to chat",
  dropHintPath: "Drop to insert file path into composer",
  emptyTitle: "Click any file link in chat to preview here",
  emptyBody: "Supports live HTML rendering, syntax-highlighted code, CSV tables, Markdown, images, PDFs, and directories — including files outside the workspace.",
  emptyTips: [
    "Click a chat file chip → open side-by-side preview in Explorer",
    "Right-click a file chip → Reveal in Finder / Open external / Copy path",
    "Drag a file chip into the composer → attach as pill or insert path",
  ],
  recentFilesTitle: "Recent Files",
  loadingFile: "Loading preview…",
  fileMissingTitle: "Unable to open file",
  binaryTitle: "Binary file preview is not available inline",
  binarySubtitle: "Reveal it in your file manager or open with the default system app.",
  truncatedBanner: "Large file — showing initial slice only. Open externally to view the full file.",
  codeLineRange: (start, end, total) => `Lines ${start}–${end} of ${total}`,
  csvRowRange: (start, end, total) => `Rows ${start}–${end} of ${total}`,
  pagePrev: "Prev",
  pageNext: "Next",
  jumpToLine: (line) => `Jump to L${line}`,
  lineCharsTruncated: (omitted) => ` … (+${omitted} chars omitted)`,
  csvFilterPlaceholder: "Filter rows…",
  csvStats: (rows, cols, truncated) =>
    `${rows} rows · ${cols} cols${truncated ? " (first 2,000 rows)" : ""}`,
  dirEmpty: "Empty directory",
  dirItemsCount: (count) => `${count} items`,
  toastRevealed: (name) => `Revealed in file manager: ${name}`,
  toastOpenedExternal: (name, editorLabel) =>
    editorLabel ? `Opened in ${editorLabel}: ${name}` : `Opened externally: ${name}`,
  toastCopiedPath: "Copied full file path",
  toastCopiedName: "Copied file name",
  toastAttachedPill: (name) => `Attached file pill: ${name}`,
  toastAlreadyAttached: (name) => `Already attached: ${name}`,
  toastInsertedPath: (name) => `Inserted path: ${name}`,
  toastNoComposer: "No active chat composer found. Open an agent tab first.",
  toastActionFailed: (msg) => `Action failed: ${msg}`,
  settingsSectionInteraction: "Drop & Click Behavior",
  settingsSectionAppearance: "File Chips & Detection",
  settingsSectionGeneral: "Interface & Language",
  settingsDropModeLabel: "Composer Drop Mode",
  settingsDropModeHint: "Choose how files dragged from chat (or attached via menu) are added to the composer",
  settingsDropModeAttachment: "File Attachment Pill (Recommended)",
  settingsDropModePath: "Insert File Path Text",
  settingsPathFormatLabel: "Inserted Path Format",
  settingsPathFormatHint: "Applies when Composer Drop Mode is set to Insert File Path Text",
  settingsPathFormatPlain: "Plain path (auto-quoted on spaces)",
  settingsPathFormatBackticks: "Inline code (`path/to/file`)",
  settingsPathFormatAt: "@ reference (@path/to/file)",
  settingsClickActionLabel: "Primary Click Action",
  settingsClickActionHint: "Alt/Option+click reveals in Finder; Cmd/Ctrl+click opens in default app",
  settingsClickPreview: "Preview in Paseo Side Panel",
  settingsClickBesideEditor: "Open code beside in Paseo editor (others in side panel)",
  settingsClickReveal: "Reveal in Finder / Explorer",
  settingsClickExternal: "Open in Selected Editor / Default App",
  settingsPreferredEditorLabel: "Open Files With",
  settingsPreferredEditorHint: "App used by Open External, Cmd/Ctrl+Click, and file hover cards (auto-detects installed editors including Vim/Neovim in terminal)",
  settingsEditorSystem: "System Default App",
  settingsFileHoverCardLabel: "File Link Hover Card",
  settingsFileHoverCardHint: "Show file size, copy path, reveal, and one-click local editor open when hovering chat file links",
  hoverCardCopyPath: "Copy path",
  hoverCardReveal: "Reveal",
  hoverCardPreview: "Side preview",
  hoverCardBeside: "Open beside",
  hoverCardOpenWith: (editorName) => `Open in ${editorName}`,
  hoverCardAmbiguous: "Multiple files match in workspace",
  hoverCardMissing: "File not found",
  settingsSectionTranslation: "Selection Translation Engine",
  settingsTranslationModeLabel: "Translation Provider",
  settingsTranslationModeHint: "Defaults to free MyMemory; optionally switch to an OpenAI-compatible endpoint for live streaming inline translation (no tools, Google/Antigravity endpoints blocked)",
  settingsTranslationModeMyMemory: "Free Public Translation (MyMemory · No Key)",
  settingsTranslationModeOpenAi: "OpenAI-Compatible Endpoint (Streaming)",
  settingsTranslationEndpointLabel: "API Endpoint",
  settingsTranslationEndpointHint: "e.g. https://api.openai.com/v1 or any OpenAI-compatible /v1/chat/completions URL",
  settingsTranslationModelLabel: "Translation Model",
  settingsTranslationModelHint: "Prefer a fast model such as gpt-4o-mini, deepseek-chat, or qwen-turbo",
  settingsTranslationApiKeyLabel: "API Key (Daemon-Local Only)",
  settingsTranslationApiKeyHint: "Stored with 0600 permissions under ~/.paseo/plugin-data/paseo-file-dock/, never saved in client settings",
  settingsTranslationApiKeySaved: "Local API key is configured",
  settingsTranslationApiKeyMissing: "No API key saved (optional for local endpoints)",
  settingsTranslationApiKeySave: "Save Key",
  settingsTranslationApiKeyClear: "Clear Key",
  toastApiKeySaved: "Saved translation API key",
  toastApiKeyCleared: "Cleared translation API key",
  toastOpenedBeside: (name) => `Opened beside in editor: ${name}`,
  toastAmbiguousPath: (raw) => `Multiple workspace files match "${raw}". Use a more specific path.`,
  settingsPanelLocationLabel: "Preview Panel Dock Location",
  settingsPanelLocationHint: "Where the preview tab opens when clicking a file",
  settingsPanelExplorer: "Right Explorer Sidebar (Recommended)",
  settingsPanelWorkspace: "Main Workspace Tabs",
  settingsBeautifyLabel: "Style Chat File Links",
  settingsBeautifyHint: "Apply interactive visual styling to recognized local file links in chat",
  settingsChipStyleLabel: "File Link Visual Style",
  settingsChipStyleHint: "Quiet inline links remove borders and icons for calm Antigravity-grade reading while keeping preview, context menu, and drag-to-composer",
  settingsChipStyleQuiet: "Quiet Inline Link (Antigravity · Recommended)",
  settingsChipStylePill: "Icon Pill Badge (Classic)",
  settingsInlinePathsLabel: "Detect Inline Code Paths",
  settingsInlinePathsHint: "Recognize inline paths like `~/Documents/...`, `/Users/...`, and `src/app.ts`",
  settingsExternalDropLabel: "Handle Finder Drops via File Dock",
  settingsExternalDropHint: "Off by default (Paseo 0.22+ natively supports generic file drops); enable to intercept non-image Finder drops on the composer using File Dock's pill/path drop mode",
  settingsHeaderBtnLabel: "Show Separate Workspace Header Button",
  settingsHeaderBtnHint: "Off by default (use Paseo's native right sidebar toggle to open and close File Dock); enable to add a separate header button",
  settingsHideExplorerFilesLabel: "Hide Built-in Explorer 'Files' Tab",
  settingsHideExplorerFilesHint: "Globally hide Paseo's built-in 'Files' tab in the right Explorer sidebar (toggle off to restore anytime)",
  settingsHideExplorerChangesLabel: "Hide Built-in Explorer 'Changes' Tab",
  settingsHideExplorerChangesHint: "Globally hide Paseo's built-in 'Changes' tab in the right Explorer sidebar (toggle off to restore anytime)",
  settingsLanguageLabel: "Language",
  settingsLanguageHint: "Defaults to following Paseo's display language",
  settingsLangAuto: "Follow Paseo",
  settingsLangZh: "简体中文",
  settingsLangEn: "English",
  settingsResetLabel: "Reset Settings",
  settingsResetHint: "Restore all File Dock preferences to defaults",
  settingsResetAction: "Reset",
  settingsSavedToast: "Settings saved",
  tabFileDock: "File Dock",
  tabInlineCopy: "Inline Copy",
  tabTitleStyle: "Title Style",
  iccSectionTitle: "Click-to-Copy Behavior",
  iccSectionInfo:
    "Left-click inline code in chat to copy directly to the clipboard without triggering missing-file ENOENT popups. Recognized local file chips still open in File Dock. Hold Cmd, Ctrl, or Shift to keep native behavior.",
  iccEnabledLabel: "Enable click to copy",
  iccEnabledHint: "Copy non-file inline code to the clipboard on left click.",
  iccScopeLabel: "Trigger scope",
  iccScopeHint: "Apply to all inline code or only auto-recognized path links.",
  iccScopeAll: "All inline code (Recommended)",
  iccScopeRecognized: "Auto-recognized paths only",
  iccPreservePathsLabel: "Keep clicking definite local paths to open",
  iccPreservePathsHint:
    "When File Dock path detection is off or under Better Paseo, /Users/..., ~/..., ./..., still open on click; hold Option to copy.",
  iccToastLabel: "Show copied notification",
  iccToastHint: "Display a brief confirmation toast and green flash after copying.",
  iccCopiedPrefix: "Copied: ",
  iccCopyFailed: "Failed to copy inline code",
  iccDesktopOnlyNote: "Click-to-copy applies to Paseo Desktop and Web clients.",
  tsGeneralSection: "Auto Naming",
  tsEnabledLabel: "Auto-name new workspaces",
  tsEnabledHint: "Summarize the first prompt of each new workspace in the selected Chinese style.",
  tsDetailLabel: "Title detail & length",
  tsDetailHint: "Controls how much context each built-in style includes. Preset previews update live.",
  tsPresetSection: "Style Presets",
  tsPresetHint: "Pick a preset to switch immediately. Editing the prompt below switches to Custom.",
  tsCustomName: "Custom prompt",
  tsCustomSummary: "Write your own rules for language, format, or length.",
  tsActiveBadge: "Active",
  tsPromptSection: "Prompt & Model",
  tsPromptLabel: "Active prompt",
  tsPromptPresetHint: "Generated from the active style + detail level. Edit directly to customize.",
  tsPromptCustomHint: "Custom mode is active. Changes auto-save after a short pause.",
  tsModelLabel: "Model override",
  tsModelHint:
    "Format: provider/model. Leave blank to follow Metadata Generation or an available non-Antigravity provider (Antigravity is always excluded from background naming for account safety).",
  tsModelPlaceholder: "Leave blank for auto-pick, or e.g. claude/claude-haiku-4-5",
  tsQuickModelsLabel: "Available Host Models (Grouped)",
  tsQuickModelsHint: "Click any model below to fill the override; Antigravity providers are automatically excluded for account safety",
  tsQuickModelsAuto: "Auto-pick (Recommended)",
  tsRetitleTipLabel: "Quick test in any chat",
  tsRetitleTipHint: "Type /retitle (or /retitle tag balanced, /retitle emoji detailed, etc.) in the composer.",
  tsResetLabel: "Reset title settings",
  tsResetHint: "Restore default preset, length, prompt, and model.",
  tsResetAction: "Reset",
  tsLoading: "Loading…",
  tsRetry: "Retry",
  tsLoadFailed: "Could not load title settings. Try again.",
  tsSaveFailed: "Could not save title settings.",
  tsSlashDescription: "Re-generate the current workspace title with the active (or chosen) style & length",
  tsSlashArgHint: "[verb|tag|noun|emoji] [compact|balanced|detailed] [hint]",
  tsCmdRetitle: "Retitle workspace with current style",
  tsCmdOpenSettings: "Switch workspace title style",
  tsToastRetitling: "Generating workspace title…",
  tsToastRetitled: (title) => `Renamed workspace: ${title}`,
  tsToastRetitleFailed: (msg) => `Retitle failed: ${msg}`,
};

export function getStrings(locale: ResolvedLocale): DockStrings {
  return locale === "zh" ? ZH_STRINGS : EN_STRINGS;
}
