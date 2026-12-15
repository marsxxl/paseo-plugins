import { CURATED_PRESETS, type ColorToken } from "../shared/presets";
import type { LanguagePref } from "../shared/contracts";

export type ResolvedLocale = "zh" | "en";

export function resolveLocale(pref: LanguagePref, hostLocale?: string | null): ResolvedLocale {
  if (pref === "zh-CN") return "zh";
  if (pref === "en") return "en";
  return hostLocale && hostLocale.toLowerCase().startsWith("zh") ? "zh" : "en";
}

export interface StudioStrings {
  pluginTitle: string;
  pluginSubtitle: string;
  openFullStudio: string;
  tabGallery: string;
  tabEditor: string;
  tabPolish: string;
  filterAll: string;
  filterLight: string;
  filterDark: string;
  filterCustom: string;
  badgeLight: string;
  badgeDark: string;
  badgeActive: string;
  badgeCustom: string;
  actionApply: string;
  actionApplied: string;
  actionCustomize: string;
  actionEdit: string;
  actionNewTheme: string;
  actionImportExport: string;
  actionFavorite: string;
  actionUnfavorite: string;
  actionSave: string;
  actionSaveAndApply: string;
  actionSaving: string;
  actionReset: string;
  actionDuplicate: string;
  actionDelete: string;
  actionRestore: string;
  actionRestorePresets: (count: number) => string;
  actionRestoreAllPresets: (count: number) => string;
  actionAutoDerive: string;
  actionAutoDeriveHint: string;
  actionCopyJson: string;
  actionImportJson: string;
  actionClose: string;
  sectionCurated: (count: number) => string;
  sectionCuratedHint: string;
  sectionCustom: string;
  sectionCustomHint: string;
  sectionBuiltin: string;
  sectionBuiltinHint: string;
  emptyCuratedHint: string;
  emptyCustomHint: string;
  mobileSwitchHint: string;
  editorEmptyTitle: string;
  editorEmptyBody: string;
  editorCreateFromIvory: string;
  editorCreateFromDark: string;
  editorThemeName: string;
  editorThemeNamePlaceholder: string;
  editorAppearance: string;
  editorCoreColors: string;
  editorCoreColorsHint: string;
  editorAdvancedColors: string;
  editorAdvancedColorsHint: string;
  editorQuickAccents: string;
  editorPickerHint: string;
  editorOptionalEmpty: string;
  editorClearOptional: string;
  editorUnsavedBadge: string;
  editorUnsavedSwitchPrompt: (name: string) => string;
  actionSaveAndSwitch: string;
  actionDiscardChanges: string;
  actionCancel: string;
  editorNameTooLong: (max: number) => string;
  previewTitle: string;
  previewLiveBadge: string;
  previewDesktop: string;
  previewPhone: string;
  previewContrastTitle: string;
  contrastBody: string;
  contrastMuted: string;
  contrastAccent: string;
  polishChromeTitle: string;
  polishChromeHint: string;
  polishWindowStyleLabel: string;
  polishWindowStyleHint: string;
  polishWindowFloating: string;
  polishWindowFlat: string;
  polishWindowPaseo: string;
  polishSurfaceSkinLabel: string;
  polishSurfaceSkinHint: string;
  polishEnhancedPickersLabel: string;
  polishEnhancedPickersHint: string;
  polishHideChevronsLabel: string;
  polishHideChevronsHint: string;
  polishQuietHeaderLabel: string;
  polishQuietHeaderHint: string;
  polishHideHeaderGitLabel: string;
  polishHideHeaderGitHint: string;
  polishMinimalFooterLabel: string;
  polishMinimalFooterHint: string;
  polishHideSchedulesLabel: string;
  polishHideSchedulesHint: string;
  polishCenterFontLabel: string;
  polishCenterFontHint: string;
  polishPointerFocusRingLabel: string;
  polishPointerFocusRingHint: string;
  polishZhUiPatchLabel: string;
  polishZhUiPatchHint: string;
  polishTypographyTitle: string;
  polishTypographyHint: string;
  polishUiFont: string;
  polishMonoFont: string;
  polishUiSize: string;
  polishContentSize: string;
  polishCodeSize: string;
  polishSyntaxTheme: string;
  polishApplyTypography: string;
  polishResetTypography: string;
  polishSystemDefault: string;
  polishEnhancementsTitle: string;
  polishEnhancementsHint: string;
  polishMarkdownVariantLabel: string;
  polishMarkdownVariantHint: string;
  polishMarkdownCalm: string;
  polishMarkdownDocument: string;
  polishMarkdownCompact: string;
  polishMarkdownTerminal: string;
  polishMarkdownPaseo: string;
  polishSyncExplorerLabel: string;
  polishSyncExplorerHint: string;
  polishSubpixelLabel: string;
  polishSubpixelHint: string;
  polishBoldSidebarLabel: string;
  polishBoldSidebarHint: string;
  polishStrongLightInkLabel: string;
  polishStrongLightInkHint: string;
  polishCrispChatLabel: string;
  polishCrispChatHint: string;
  polishCustomCssTitle: string;
  polishCustomCssEnable: string;
  polishCustomCssEnableHint: string;
  polishCustomCssPlaceholder: string;
  polishSaveCss: string;
  polishCssTooLong: (max: number) => string;
  polishPluginPrefsTitle: string;
  polishSidebarPlacement: string;
  polishPlacementFooter: string;
  polishPlacementHeader: string;
  polishPlacementHidden: string;
  polishLanguage: string;
  polishLangAuto: string;
  polishLangZh: string;
  polishLangEn: string;
  modalTitle: string;
  modalExportCurrent: string;
  modalExportAllCustom: string;
  modalImportLabel: string;
  modalImportPlaceholder: string;
  modalImportBtn: string;
  restoreModalTitle: string;
  restoreModalSubtitle: (count: number) => string;
  toastSaved: string;
  toastSaveFailed: string;
  toastCopied: string;
  toastImported: (count: number) => string;
  toastImportedPartial: (added: number, total: number, max: number) => string;
  toastImportNoneAdded: (max: number) => string;
  toastMaxThemesReached: (max: number) => string;
  toastDeleted: string;
  toastPresetDeleted: string;
  toastPresetRestored: string;
  toastPresetsRestoredAll: string;
  toastMobileThemeNote: (name: string) => string;
  toastSlashNotFound: (query: string) => string;
  cmdOpenStudio: string;
  cmdSwitchPrefix: string;
  slashDescription: string;
  slashArgHint: string;
  tokenLabels: Record<ColorToken, { title: string; role: string }>;
}

const ZH_STRINGS: StudioStrings = {
  pluginTitle: "主题工坊",
  pluginSubtitle: "原生多主题库、统一界面皮肤（精修选择器 + 悬浮窗口）、调色工坊与排印增强（零时间线冲突）",
  openFullStudio: "在全屏工坊打开",
  tabGallery: "主题库",
  tabEditor: "调色工坊",
  tabPolish: "界面与质感",
  filterAll: "全部",
  filterLight: "浅色",
  filterDark: "深色",
  filterCustom: "自定义",
  badgeLight: "浅色",
  badgeDark: "深色",
  badgeActive: "使用中",
  badgeCustom: "自定义",
  actionApply: "一键应用",
  actionApplied: "当前主题",
  actionCustomize: "派生定制",
  actionEdit: "编辑",
  actionNewTheme: "新建主题",
  actionImportExport: "导入 / 导出",
  actionFavorite: "加入快捷切换",
  actionUnfavorite: "移出快捷切换",
  actionSave: "保存",
  actionSaveAndApply: "保存并应用",
  actionSaving: "保存中…",
  actionReset: "还原更改",
  actionDuplicate: "复制副本",
  actionDelete: "删除",
  actionRestore: "恢复",
  actionRestorePresets: (count) => `恢复预设 (${count})`,
  actionRestoreAllPresets: (count) => `恢复全部预设 (${count})`,
  actionAutoDerive: "根据三基色一键推导全套配色",
  actionAutoDeriveHint: "基于当前背景、文字、强调色与明暗模式，自动补齐其余 11 个表面/边框/侧边栏层级色",
  actionCopyJson: "复制 JSON",
  actionImportJson: "导入 JSON",
  actionClose: "关闭",
  sectionCurated: (count) => `精选预设主题（${count} 套）`,
  sectionCuratedHint: "全部通过 Paseo 原生 addTheme 注册，桌面端点击即可切换，移动端可在 设置 → 外观 中选用",
  sectionCustom: "我的自定义主题",
  sectionCustomHint: "支持保存多套个人主题并存储在当前设备的 Paseo 插件配置中",
  sectionBuiltin: "Paseo 原生内置主题",
  sectionBuiltinHint: "一键切回 Paseo 官方预设，或派生为自定义主题继续微调",
  emptyCuratedHint: "当前视图下已没有精选预设主题，可随时点击下方按钮恢复已删除的预设。",
  emptyCustomHint: "还没有自定义主题。点击任意预设卡片的「派生定制」或上方「新建主题」即可开始调色。",
  mobileSwitchHint: "移动端暂不支持插件自动刷新切主题，请在「设置 → 外观 → 主题」中选择已注册的主题名。",
  editorEmptyTitle: "选择或新建一套自定义主题",
  editorEmptyBody: `内置 ${CURATED_PRESETS.length} 套预设（Ivory / Codex / Claude / Porcelain / TE / Liquid / Matcha / Nothing / Rosé）保持只读；点击下方按钮即可基于象牙白或深色预设快速派生一套属于你的主题。`,
  editorCreateFromIvory: "基于 Ivory 象牙白创建",
  editorCreateFromDark: "基于 Claude Dark 创建",
  editorThemeName: "主题名称",
  editorThemeNamePlaceholder: "例如：My Ivory Pro",
  editorAppearance: "明暗基调",
  editorCoreColors: "核心 8 色（画布、文字与强调）",
  editorCoreColorsHint: "点击左侧色块可直接唤起系统取色器，也可输入 #RRGGBB；文字色右侧实时显示 WCAG 对比度",
  editorAdvancedColors: "进阶 6 色（侧边栏与多级表面 · Paseo 0.18）",
  editorAdvancedColorsHint: "留空将由 Paseo 根据核心色自动推导",
  editorQuickAccents: "常用强调色快选",
  editorPickerHint: "点击色块取色",
  editorOptionalEmpty: "自动推导",
  editorClearOptional: "清空",
  editorUnsavedBadge: "未保存",
  editorUnsavedSwitchPrompt: (name) => `「${name}」有未保存的更改，切换前要先保存吗？`,
  actionSaveAndSwitch: "保存并切换",
  actionDiscardChanges: "放弃更改",
  actionCancel: "取消",
  editorNameTooLong: (max) => `名称不能超过 ${max} 个字符`,
  previewTitle: "实时工作台预览",
  previewLiveBadge: "LIVE",
  previewDesktop: "桌面",
  previewPhone: "移动",
  previewContrastTitle: "WCAG 2.1 可读性检测",
  contrastBody: "正文 / 画布",
  contrastMuted: "次文 / 画布",
  contrastAccent: "强调色 / 画布",
  polishChromeTitle: "界面皮肤与控件外观（桌面 / Web · 即时生效）",
  polishChromeHint: "只美化窗口框架、悬浮弹窗、选择器、输入框与设置控件，不接管任何聊天时间线，与 Better Paseo 零冲突",
  polishWindowStyleLabel: "窗口框架风格",
  polishWindowStyleHint: "悬浮卡片会在主画布外留出侧边栏底色外框与精致圆角；齐平极简保持满铺但优化顶栏、标签页与文件树",
  polishWindowFloating: "悬浮卡片 (Floating)",
  polishWindowFlat: "齐平极简 (Flat)",
  polishWindowPaseo: "Paseo 原生",
  polishSurfaceSkinLabel: "悬浮弹窗、菜单与输入框统一皮肤",
  polishSurfaceSkinHint: "为 Mode/Thinking/Model 弹窗、菜单、斜杠补全、Command Center、权限卡与弹窗赋予阴影圆角与内缩高亮行",
  polishEnhancedPickersLabel: "增强 Thinking / Mode 与项目选择器弹窗",
  polishEnhancedPickersHint: "完整保留 Paseo 原生双栏模型选择器；精修 Thinking/Mode 弹窗（去重图标、标注「默认」档位与说明），并将新建工作区项目选择器触发器改为单色文件夹图标、隐藏下拉彩色首字方块",
  polishHideChevronsLabel: "隐藏输入框底部按钮冗余下箭头（∨）",
  polishHideChevronsHint: "让 Gemini 4 Neon / Extra / Auto 等快捷胶囊更干净紧凑",
  polishQuietHeaderLabel: "工作区顶栏按钮无框静默化（Antigravity 风格）",
  polishQuietHeaderHint: "移除顶栏工具按钮在静息态的边框与灰底，仅在鼠标悬停或展开菜单时显现柔和底色",
  polishHideHeaderGitLabel: "隐藏顶栏原生「Commit / Git」快捷按钮",
  polishHideHeaderGitHint: "隐藏工作区右上角的 Commit / Push / Pull / PR 组合按钮（默认关闭；右侧变更面板与 Cmd+K 中的 Git 操作不受影响）",
  polishMinimalFooterLabel: "左下角底栏精简（仅保留常用入口）",
  polishMinimalFooterHint: "隐藏侧边栏左下角的用量、主机、帮助及冗余溢出图标（启用 Cindy 侧边栏时同步隐藏重复的原生归档按钮，关闭 Cindy 时自动保留）",
  polishHideSchedulesLabel: "隐藏侧边栏原生「计划 (Schedules)」入口",
  polishHideSchedulesHint: "收起左侧导航栏中不常用的「计划」项，需要时仍可通过 Cmd+K 打开或关闭开关恢复",
  polishCenterFontLabel: "低基线界面字体自动垂直居中",
  polishCenterFontHint: "自动测量当前 UI 字体（如 Berkeley Mono），修正按钮、标签与菜单内文字偏下问题",
  polishPointerFocusRingLabel: "隐藏鼠标点击产生的焦点框（保留键盘 Tab 焦点）",
  polishPointerFocusRingHint: "点击卡片、按钮或后续按 Cmd+C 时不再显示生硬的外框线，使用键盘 Tab 导航时自动恢复",
  polishZhUiPatchLabel: "补全 Paseo 界面未汉化的英文文案",
  polishZhUiPatchHint: "复用纯客户端 O(1) 词典补全 Paseo 0.19+ 残留的英文与中英混杂壳层文案（思考强度、模式、Git、主机/后台服务、插件列表等；保持 body characterData: false，绝不改动聊天正文、终端与代码）",
  polishTypographyTitle: "Paseo 全局字体与字号（桌面 / Web）",
  polishTypographyHint: "直接读写 Paseo 原生外观字体配置，应用后会刷新窗口生效",
  polishUiFont: "界面字体 (UI Font)",
  polishMonoFont: "代码等宽字体 (Mono Font)",
  polishUiSize: "界面字号",
  polishContentSize: "正文字号",
  polishCodeSize: "代码字号",
  polishSyntaxTheme: "代码高亮主题",
  polishApplyTypography: "应用字体设置",
  polishResetTypography: "恢复默认字体",
  polishSystemDefault: "留空跟随系统默认",
  polishEnhancementsTitle: "阅读质感与对比度增强（桌面 / Web · 即时生效）",
  polishEnhancementsHint: "纯轻量 CSS 注入，不修改聊天渲染器，可替代 Markdown Styler",
  polishMarkdownVariantLabel: "原生 Markdown 排版风格",
  polishMarkdownVariantHint: "纯 CSS 精修 Paseo 原生 .enrm-text 与用户气泡排版（不接管时间线，完整保留 Cmd+F / Fork / Rewind）",
  polishMarkdownCalm: "静谧阅读 (Antigravity · 推荐)",
  polishMarkdownDocument: "文档排版 (Document)",
  polishMarkdownCompact: "紧凑高效 (Compact)",
  polishMarkdownTerminal: "极客终端 (Terminal)",
  polishMarkdownPaseo: "Paseo 原生",
  polishSyncExplorerLabel: "右侧栏顶部标签背景与侧边栏对齐",
  polishSyncExplorerHint: "修复自定义侧边栏颜色时，右侧 Explorer 标签行仍显示主画布底色的问题",
  polishSubpixelLabel: "关闭 macOS 字体变细抗锯齿",
  polishSubpixelHint: "使用 subpixel-antialiased，让浅色背景下的中文与代码边缘更扎实",
  polishBoldSidebarLabel: "全局界面文字加粗并去灰雾（500 / 标题 600）",
  polishBoldSidebarHint: "统一提升侧边栏、页面顶栏标题（历史/用量看板等）、设置卡片与弹窗文字清晰度",
  polishStrongLightInkLabel: "浅色模式文字强制纯黑（#000000）",
  polishStrongLightInkHint: "仅在浅色主题生效，拉满主文字与次级文字对比度",
  polishCrispChatLabel: "聊天正文加粗增强（同时兼容原生与 Better Paseo）",
  polishCrispChatHint: "正文使用 font-weight: 500，标题与加粗使用 700",
  polishCustomCssTitle: "自定义全局 CSS（进阶）",
  polishCustomCssEnable: "启用自定义 CSS",
  polishCustomCssEnableHint: "开启后追加到文档头部，可无缝替代 Markdown Styler 的自定义 CSS 功能",
  polishCustomCssPlaceholder: "/* 在此编写额外 CSS，例如：*/\n.enrm-text blockquote { border-left-width: 3px; }",
  polishSaveCss: "保存并立即应用 CSS",
  polishCssTooLong: (max) => `自定义 CSS 不能超过 ${max} 个字符`,
  polishPluginPrefsTitle: "插件入口与语言",
  polishSidebarPlacement: "侧边栏入口位置",
  polishPlacementFooter: "侧边栏底部",
  polishPlacementHeader: "侧边栏顶部",
  polishPlacementHidden: "隐藏（仅通过设置 / Cmd+K / /theme 打开）",
  polishLanguage: "界面语言",
  polishLangAuto: "跟随 Paseo",
  polishLangZh: "简体中文",
  polishLangEn: "English",
  modalTitle: "导入 / 导出主题 JSON",
  modalExportCurrent: "复制当前编辑主题 JSON",
  modalExportAllCustom: "复制全部自定义主题 JSON",
  modalImportLabel: "粘贴单套主题或主题包 JSON",
  modalImportPlaceholder: '{\n  "name": "My Theme",\n  "appearance": "light",\n  "colors": { "background": "#efeee9", ... }\n}',
  modalImportBtn: "解析并导入",
  restoreModalTitle: "恢复已删除的预设主题",
  restoreModalSubtitle: (count) =>
    `已移除 ${count} 套预设主题，恢复后将重新注册并显示在主题库与外观设置中。`,
  toastSaved: "主题设置已保存",
  toastSaveFailed: "主题设置保存失败，请重试",
  toastCopied: "主题 JSON 已复制到剪贴板",
  toastImported: (n) => `已成功导入 ${n} 套自定义主题`,
  toastImportedPartial: (added, total, max) => `已导入 ${added}/${total} 套主题（受 ${max} 套上限限制）`,
  toastImportNoneAdded: (max) => `已达到 ${max} 套自定义主题上限，未导入新主题`,
  toastMaxThemesReached: (max) => `最多支持 ${max} 套自定义主题，请先删除旧主题`,
  toastDeleted: "已删除自定义主题",
  toastPresetDeleted: "已删除预设主题，可随时点击「恢复预设」找回",
  toastPresetRestored: "已恢复预设主题",
  toastPresetsRestoredAll: "已恢复全部精选预设主题",
  toastMobileThemeNote: (name) => `已保存「${name}」，请在 设置 → 外观 → 主题 中选用`,
  toastSlashNotFound: (q) => `未找到匹配「${q}」的主题，已为你打开主题工坊`,
  cmdOpenStudio: "打开主题工坊 (Theme Studio)",
  cmdSwitchPrefix: "切换主题",
  slashDescription: "打开主题工坊，或输入关键词快速切换主题（如 /theme ivory）",
  slashArgHint: "[主题名，如 ivory / te / liquid / matcha / nothing / rose]",
  tokenLabels: {
    background: { title: "background", role: "主画布背景 (surface0)" },
    foreground: { title: "foreground", role: "主要文字颜色" },
    raised: { title: "raised", role: "卡片、浮层与悬停表面 (surface1)" },
    control: { title: "control", role: "输入框、按钮与标签底色 (surface2)" },
    border: { title: "border", role: "分割线与轮廓边框" },
    accent: { title: "accent", role: "主强调色、高亮与选中态" },
    mutedForeground: { title: "mutedForeground", role: "次要说明文字与元信息" },
    ring: { title: "ring", role: "占位符与极弱提示文字" },
    sidebar: { title: "sidebar", role: "左侧边栏与右侧资源栏背景" },
    sidebarHover: { title: "sidebarHover", role: "侧边栏条目悬停底色" },
    sidebarSelected: { title: "sidebarSelected", role: "侧边栏条目选中底色" },
    surface3: { title: "surface3", role: "第三层级嵌套表面" },
    surface4: { title: "surface4", role: "第四层级强调表面" },
    foregroundExtraMuted: { title: "foregroundExtraMuted", role: "极淡辅助文字" },
  },
};

const EN_STRINGS: StudioStrings = {
  pluginTitle: "Theme Studio",
  pluginSubtitle: "Native themes, unified UI chrome (refined pickers + floating frame), palette editor & typography",
  openFullStudio: "Open Full Studio",
  tabGallery: "Gallery",
  tabEditor: "Studio Editor",
  tabPolish: "UI & Polish",
  filterAll: "All",
  filterLight: "Light",
  filterDark: "Dark",
  filterCustom: "Custom",
  badgeLight: "Light",
  badgeDark: "Dark",
  badgeActive: "Active",
  badgeCustom: "Custom",
  actionApply: "Apply",
  actionApplied: "In use",
  actionCustomize: "Fork & Edit",
  actionEdit: "Edit",
  actionNewTheme: "New Theme",
  actionImportExport: "Import / Export",
  actionFavorite: "Pin to Cmd+K",
  actionUnfavorite: "Unpin from Cmd+K",
  actionSave: "Save",
  actionSaveAndApply: "Save & Apply",
  actionSaving: "Saving…",
  actionReset: "Revert",
  actionDuplicate: "Duplicate",
  actionDelete: "Delete",
  actionRestore: "Restore",
  actionRestorePresets: (count) => `Restore Presets (${count})`,
  actionRestoreAllPresets: (count) => `Restore All (${count})`,
  actionAutoDerive: "Auto-derive full palette from 3 seed colors",
  actionAutoDeriveHint: "Computes all 11 secondary surface, border, muted, and sidebar tokens from background, foreground & accent",
  actionCopyJson: "Copy JSON",
  actionImportJson: "Import JSON",
  actionClose: "Close",
  sectionCurated: (count) => `Curated Presets (${count})`,
  sectionCuratedHint: "Registered natively via Paseo addTheme. One-click apply on Desktop/Web; also selectable in Settings → Appearance on mobile.",
  sectionCustom: "My Custom Themes",
  sectionCustomHint: "Saved locally in this device's Paseo plugin settings.",
  sectionBuiltin: "Paseo Built-in Themes",
  sectionBuiltinHint: "Switch back to native Paseo themes or fork any of them into the editor.",
  emptyCuratedHint: "No curated presets left in this view. Restore any removed preset anytime.",
  emptyCustomHint: "No custom themes yet. Fork any preset below or click New Theme to start crafting your own palette.",
  mobileSwitchHint: "Select any registered theme under Settings → Appearance → Theme on iOS/Android.",
  editorEmptyTitle: "Pick or create a custom theme",
  editorEmptyBody: `Built-in ${CURATED_PRESETS.length} presets (Ivory / Codex / Claude / Porcelain / TE / Liquid / Matcha / Nothing / Rosé) stay read-only. Create a new theme derived from Ivory or Claude Dark to start customizing.`,
  editorCreateFromIvory: "Start from Ivory (Light)",
  editorCreateFromDark: "Start from Claude Dark",
  editorThemeName: "Theme name",
  editorThemeNamePlaceholder: "e.g. My Ivory Pro",
  editorAppearance: "Appearance",
  editorCoreColors: "Core 8 Tokens (Canvas, Ink & Accent)",
  editorCoreColorsHint: "Click any swatch on Desktop/Web for the native color picker, or type #RRGGBB.",
  editorAdvancedColors: "Advanced 6 Tokens (Sidebar & Elevated Surfaces · Paseo 0.18)",
  editorAdvancedColorsHint: "Leave empty to let Paseo derive automatically from core colors.",
  editorQuickAccents: "Quick Accent Swatches",
  editorPickerHint: "Click to pick",
  editorOptionalEmpty: "Auto",
  editorClearOptional: "Clear",
  editorUnsavedBadge: "Unsaved",
  editorUnsavedSwitchPrompt: (name) => `"${name}" has unsaved changes. Save before switching?`,
  actionSaveAndSwitch: "Save & Switch",
  actionDiscardChanges: "Discard",
  actionCancel: "Cancel",
  editorNameTooLong: (max) => `Name cannot exceed ${max} characters`,
  previewTitle: "Live Workbench Preview",
  previewLiveBadge: "LIVE",
  previewDesktop: "Desktop",
  previewPhone: "Phone",
  previewContrastTitle: "WCAG 2.1 Contrast Check",
  contrastBody: "Body / Canvas",
  contrastMuted: "Muted / Canvas",
  contrastAccent: "Accent / Canvas",
  polishChromeTitle: "UI Chrome & Surface Skin (Desktop / Web · Instant)",
  polishChromeHint: "Polishes window chrome, popovers, pickers, composer & dialogs without touching chat timeline transformers.",
  polishWindowStyleLabel: "Window Frame Style",
  polishWindowStyleHint: "Floating insets the main pane with rounded corners over sidebar chrome; Flat refines tabs & Explorer flush.",
  polishWindowFloating: "Floating",
  polishWindowFlat: "Flat",
  polishWindowPaseo: "Paseo Default",
  polishSurfaceSkinLabel: "Elevated Popovers, Menus & Composer Skin",
  polishSurfaceSkinHint: "Adds crisp shadows, squircle/12px corners, inset rounded rows & accent focus rings to popovers, slash list, Command Center & dialogs.",
  polishEnhancedPickersLabel: "Clean Thinking, Mode & Project Picker Popovers",
  polishEnhancedPickersHint: "Preserves Paseo's native two-pane model picker while removing repeated thinking icons, labeling Default levels with descriptions, and refining the Mode and New Workspace project pickers.",
  polishHideChevronsLabel: "Hide trailing chevrons (∨) on composer chips",
  polishHideChevronsHint: "Keeps model, thinking, and mode selector pills crisp and compact.",
  polishQuietHeaderLabel: "Quiet borderless workspace header buttons (Antigravity)",
  polishQuietHeaderHint: "Removes resting borders and fills on top header buttons, revealing a soft tint on hover or when open.",
  polishHideHeaderGitLabel: "Hide native header 'Commit / Git' action button",
  polishHideHeaderGitHint: "Hides the Commit / Push / Pull / PR split button in the top-right workspace header (off by default; Changes pane and Cmd+K actions remain available).",
  polishMinimalFooterLabel: "Minimal sidebar footer (keep essentials)",
  polishMinimalFooterHint: "Hides the Usage, Hosts, Help, and redundant overflow icons in the bottom-left footer (auto-hides the native Archived icon when Cindy sidebar is active, keeps it otherwise).",
  polishHideSchedulesLabel: "Hide native 'Schedules' sidebar navigation item",
  polishHideSchedulesHint: "Hides the Schedules entry in the left sidebar (still reachable via Cmd+K or by toggling off).",
  polishCenterFontLabel: "Auto-center low-baseline UI fonts in controls",
  polishCenterFontHint: "Measures the active UI font (e.g. Berkeley Mono) and balances ascent/descent inside buttons & tabs.",
  polishPointerFocusRingLabel: "Hide focus rings after mouse clicks (keep Tab focus)",
  polishPointerFocusRingHint: "Suppresses focus outlines triggered by pointer clicks while keeping full keyboard navigation outlines.",
  polishZhUiPatchLabel: "Complete untranslated Chinese UI labels",
  polishZhUiPatchHint: "Uses a lightweight O(1) dictionary to polish remaining untranslated English and mixed zh+en chrome labels in zh-CN (never touches chat prose, terminals, or code; keeps body characterData: false).",
  polishTypographyTitle: "Paseo Typography (Desktop / Web)",
  polishTypographyHint: "Reads and updates Paseo's own font settings, then reloads the window.",
  polishUiFont: "Interface Font",
  polishMonoFont: "Code Monospace Font",
  polishUiSize: "Interface Size",
  polishContentSize: "Body Size",
  polishCodeSize: "Code Size",
  polishSyntaxTheme: "Code Syntax Theme",
  polishApplyTypography: "Apply Typography",
  polishResetTypography: "Reset Defaults",
  polishSystemDefault: "Empty uses system default",
  polishEnhancementsTitle: "Reading Contrast & Polish (Desktop / Web · Instant)",
  polishEnhancementsHint: "Pure lightweight CSS with zero timeline transformers; fully compatible with Better Paseo.",
  polishMarkdownVariantLabel: "Native Markdown Typography Style",
  polishMarkdownVariantHint: "Pure CSS refinement for Paseo's native .enrm-text & user bubbles (keeps native Cmd+F, Fork & Rewind intact).",
  polishMarkdownCalm: "Calm Reading (Antigravity · Recommended)",
  polishMarkdownDocument: "Document",
  polishMarkdownCompact: "Compact",
  polishMarkdownTerminal: "Terminal",
  polishMarkdownPaseo: "Paseo Default",
  polishSyncExplorerLabel: "Align Explorer tab row with sidebar color",
  polishSyncExplorerHint: "Fixes Explorer's top tab bar inheriting canvas color instead of custom sidebar color.",
  polishSubpixelLabel: "Disable macOS thin font smoothing",
  polishSubpixelHint: "Applies subpixel-antialiased for crisper text strokes on light themes.",
  polishBoldSidebarLabel: "Stronger UI typography (500 / titles 600)",
  polishBoldSidebarHint: "Removes thin font fade across sidebars, screen titlebars (History/Usage/etc.), Settings cards & dialogs.",
  polishStrongLightInkLabel: "Pure black ink in light mode (#000000)",
  polishStrongLightInkHint: "Maximizes text contrast on light themes without altering backgrounds.",
  polishCrispChatLabel: "Crisp medium-weight chat prose (Native & Better Paseo)",
  polishCrispChatHint: "Applies font-weight 500 to chat body and 700 to headings/bold text.",
  polishCustomCssTitle: "Custom Global CSS (Advanced)",
  polishCustomCssEnable: "Enable Custom CSS",
  polishCustomCssEnableHint: "Injects your stylesheet into document head (clean replacement for Markdown Styler).",
  polishCustomCssPlaceholder: "/* Add extra CSS rules here */\n.enrm-text blockquote { border-left-width: 3px; }",
  polishSaveCss: "Save & Apply CSS",
  polishCssTooLong: (max) => `Custom CSS cannot exceed ${max} characters`,
  polishPluginPrefsTitle: "Plugin Entry & Language",
  polishSidebarPlacement: "Sidebar Entry Placement",
  polishPlacementFooter: "Sidebar Footer",
  polishPlacementHeader: "Sidebar Header",
  polishPlacementHidden: "Hidden (Settings / Cmd+K / /theme only)",
  polishLanguage: "Interface Language",
  polishLangAuto: "Follow Paseo",
  polishLangZh: "简体中文",
  polishLangEn: "English",
  modalTitle: "Import / Export Theme JSON",
  modalExportCurrent: "Copy Current Theme JSON",
  modalExportAllCustom: "Copy All Custom Themes JSON",
  modalImportLabel: "Paste a single theme or theme pack JSON",
  modalImportPlaceholder: '{\n  "name": "My Theme",\n  "appearance": "light",\n  "colors": { "background": "#efeee9", ... }\n}',
  modalImportBtn: "Parse & Import",
  restoreModalTitle: "Restore Removed Presets",
  restoreModalSubtitle: (count) =>
    `${count} curated preset${count > 1 ? "s" : ""} removed. Restoring re-registers them in Theme Studio and Appearance settings.`,
  toastSaved: "Theme settings saved",
  toastSaveFailed: "Failed to save theme settings",
  toastCopied: "Theme JSON copied to clipboard",
  toastImported: (n) => `Imported ${n} custom theme${n > 1 ? "s" : ""}`,
  toastImportedPartial: (added, total, max) => `Imported ${added} of ${total} themes (${max}-theme limit reached)`,
  toastImportNoneAdded: (max) => `Custom theme limit (${max}) reached; no new themes imported`,
  toastMaxThemesReached: (max) => `Maximum of ${max} custom themes reached. Delete one first.`,
  toastDeleted: "Custom theme deleted",
  toastPresetDeleted: "Preset theme removed. Use Restore Presets to bring it back anytime.",
  toastPresetRestored: "Preset theme restored",
  toastPresetsRestoredAll: "All curated presets restored",
  toastMobileThemeNote: (name) => `Saved "${name}". Select it in Settings → Appearance → Theme.`,
  toastSlashNotFound: (q) => `No theme matched "${q}". Opened Theme Studio.`,
  cmdOpenStudio: "Open Theme Studio",
  cmdSwitchPrefix: "Switch theme",
  slashDescription: "Open Theme Studio or switch theme by keyword (e.g. /theme ivory)",
  slashArgHint: "[theme keyword, e.g. ivory / te / liquid / matcha / nothing / rose]",
  tokenLabels: {
    background: { title: "background", role: "Main app canvas (surface0)" },
    foreground: { title: "foreground", role: "Primary text color" },
    raised: { title: "raised", role: "Cards, popovers & hover rows (surface1)" },
    control: { title: "control", role: "Inputs, chips & buttons (surface2)" },
    border: { title: "border", role: "Dividers & hairline outlines" },
    accent: { title: "accent", role: "Brand highlights & active indicator" },
    mutedForeground: { title: "mutedForeground", role: "Secondary text & metadata" },
    ring: { title: "ring", role: "Placeholders & faint hints" },
    sidebar: { title: "sidebar", role: "Left sidebar & Explorer surface" },
    sidebarHover: { title: "sidebarHover", role: "Sidebar hovered item fill" },
    sidebarSelected: { title: "sidebarSelected", role: "Sidebar selected item fill" },
    surface3: { title: "surface3", role: "Third-level nested surface" },
    surface4: { title: "surface4", role: "Fourth-level elevated surface" },
    foregroundExtraMuted: { title: "foregroundExtraMuted", role: "Extra-muted subtle text" },
  },
};

export function getStrings(locale: ResolvedLocale): StudioStrings {
  return locale === "zh" ? ZH_STRINGS : EN_STRINGS;
}
