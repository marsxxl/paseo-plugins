import type { LanguagePref } from "../shared/settings";

export type ResolvedLocale = "zh-CN" | "en";

export function resolveLocale(pref: LanguagePref, hostLocale?: string | null): ResolvedLocale {
  if (pref === "zh-CN" || pref === "en") return pref;
  const raw = (hostLocale ?? "").toLowerCase();
  return raw.startsWith("zh") ? "zh-CN" : "en";
}

export interface CindyStrings {
  pluginTitle: string;
  sidebarTitle: string;
  sidebarDescription: string;
  searchWorkspaces: string;
  sectionRunning: string;
  sectionPinned: string;
  sectionDone: string;
  sectionOther: string;
  sectionNoProject: string;
  noWorkspaces: string;
  noSearchMatches: string;
  justNow: string;
  yesterday: string;
  daysAgo: (n: number) => string;
  hoursAgo: (n: number) => string;
  minsAgo: (n: number) => string;
  statusNeedsInput: string;
  statusFailed: string;
  statusWaiting: string;
  statusAttention: string;
  statusRunning: string;
  statusIdle: string;
  openSettings: string;
  newWorkspaceHint: string;
  collapseAllFolders: string;
  expandAllFolders: string;

  // Sidebar Row Context Menu & Actions
  actionPin: string;
  actionUnpin: string;
  actionRename: string;
  actionRenameTitle: string;
  actionResetTitle: string;
  actionCopyTitle: string;
  actionCopyPath: string;
  actionArchive: string;
  actionRestore: string;
  actionDelete: string;
  actionMore: string;
  actionBack: string;
  actionCancel: string;
  actionSave: string;
  confirmArchiveTitle: string;
  confirmArchiveDesc: string;
  confirmArchiveWarningsTitle: string;
  confirmArchiveWarningsDesc: string;
  confirmArchiveBtn: string;
  confirmForceArchiveBtn: string;
  confirmArchivingBtn: string;
  confirmDeleteTitle: string;
  confirmDeleteWorktreeDesc: string;
  confirmDeleteLocalDesc: string;
  confirmDeleteManagedDirDesc: string;
  confirmDeleteArchivedDesc: string;
  confirmDeleteArchivedManagedDirDesc: string;
  confirmDeleteEmptyWorkspaceDesc: string;
  confirmDeleteEmptyManagedDirDesc: string;
  confirmDeleteBtn: string;
  confirmDeletingBtn: string;
  toastPinned: string;
  toastUnpinned: string;
  toastPinFailed: string;
  toastRenamed: string;
  toastRenameReset: string;
  toastRenameFailed: string;
  toastCopiedTitle: string;
  toastCopiedPath: string;
  toastCopyFailed: string;
  toastNoPath: string;
  toastArchived: string;
  toastArchiveBlocked: string;
  toastArchiveFailed: string;
  toastRestored: string;
  toastRestoredWorkspaceArchived: string;
  toastRestoreWorkspaceRequired: string;
  toastRestoreHostOffline: string;
  toastRestoreFailed: string;
  toastDeletedWithCount: (count: number) => string;
  toastDeleted: string;
  toastDeletePartial: (detail: string) => string;
  toastDeleteFailed: string;

  // Archived Section (lazy on-demand)
  sectionArchived: string;
  archivedBadge: string;
  archivedEmptyWorkspaceTag: string;
  archivedRefresh: string;
  archivedLoading: string;
  archivedEmpty: string;
  archivedNoMatches: string;
  archivedLoadFailed: string;
  archivedRetry: string;
  archivedShowMore: (remaining: number) => string;
  archivedCappedHint: (limit: number) => string;

  // Model Picker
  modelPillFallback: string;
  modelPillTitle: string;
  tabAll: string;
  searchModelsPlaceholder: string;
  groupFavorites: string;
  groupFavoritesHint: string;
  groupCurrentEngine: string;
  groupOtherEngines: string;
  groupMoreModels: string;
  groupOlderModels: string;
  flyoutEffortLabel: string;
  flyoutEffortUnsupported: string;
  flyoutFaster: string;
  flyoutSmarter: string;
  flyoutSpeedLabel: string;
  speedStandard: string;
  speedFast: string;
  flyoutEngineLabel: string;
  engineCurrentTag: string;
  engineOtherTag: string;
  flyoutContextPrefix: string;
  flyoutResetDefault: string;
  flyoutRecommended: string;
  flyoutCustomized: string;
  flyoutFavoriteCopy: string;
  flyoutRemoveFavorite: string;
  flyoutAddFavorite: string;
  flyoutCloseParams: string;
  flyoutExpandParams: string;
  footerShowNative: string;
  footerHideNative: string;
  footerSettings: string;
  emptyModels: string;
  toastModelSwitched: (label: string) => string;
  toastEffortSwitched: (label: string) => string;
  toastFastToggled: (on: boolean) => string;
  toastCrossProviderBlocked: (provider: string) => string;
  toastFavoriteSaved: (label: string) => string;
  toastFavoriteRemoved: (label: string) => string;
  toastNativeRestored: string;
  toastNativeHidden: string;
  toastSwitchFailed: (reason: string) => string;
  defaultEffortSuffix: string;

  // Effort Tier Short Labels
  effortOff: string;
  effortMinimal: string;
  effortLow: string;
  effortMedium: string;
  effortHigh: string;
  effortXHigh: string;
  effortMax: string;

  // Settings Screen
  settingsPageTitle: string;
  settingsPageSubtitle: string;
  settingsSectionModel: string;
  settingsEnableModelPicker: string;
  settingsEnableModelPickerHint: string;
  settingsHideNative: string;
  settingsHideNativeHint: string;
  settingsRestoreNativeAction: string;
  settingsRestoreNativeActionLabel: string;
  settingsHideNativeActionLabel: string;
  settingsShowSideFlyout: string;
  settingsShowSideFlyoutHint: string;
  settingsShowEffortInPill: string;
  settingsShowEffortInPillHint: string;
  settingsSectionSidebar: string;
  settingsEnableSidebar: string;
  settingsEnableSidebarHint: string;
  settingsSidebarShortcut: string;
  settingsSidebarShortcutHint: string;
  toastSidebarToggleFailed: string;
  settingsSidebarHowToEnable: string;
  settingsSidebarGrouping: string;
  settingsSidebarGroupingHint: string;
  groupingStatus: string;
  groupingProject: string;
  settingsSidebarSubtitle: string;
  settingsSidebarSubtitleHint: string;
  settingsSidebarTimestamps: string;
  settingsSidebarTimestampsHint: string;
  settingsSidebarBreathing: string;
  settingsSidebarBreathingHint: string;
  settingsSidebarRemoteSignal: string;
  settingsSidebarRemoteSignalHint: string;
  settingsSidebarProjectIcon: string;
  settingsSidebarProjectIconHint: string;
  settingsSidebarBranch: string;
  settingsSidebarBranchHint: string;
  settingsSidebarCompact: string;
  settingsSidebarCompactHint: string;
  settingsSectionGeneral: string;
  settingsLanguage: string;
  settingsLanguageAuto: string;
  settingsPurgeDeletedLabel: string;
  settingsPurgeDeletedHint: (count: number) => string;
  settingsPurgeDeletedEmptyHint: string;
  settingsPurgeDeletedActionLabel: (count: number) => string;
  settingsPurgeDeletedEmptyActionLabel: string;
  settingsPurgeDeletedBusyLabel: string;
  toastPurgeRunningBlocked: string;
  toastPurgeSuccess: (count: number) => string;
  toastPurgeNothing: string;
  toastPurgeFailed: (reason: string) => string;
  settingsResetAll: string;
  settingsResetAllHint: string;
  settingsResetActionLabel: string;
  settingsResetDone: string;

  // Commands
  cmdOpenSettings: string;
  cmdToggleNativeButtons: string;
  cmdToggleSidebar: string;
  slashDescription: string;
  slashArgHint: string;
}

const ZH: CindyStrings = {
  pluginTitle: "Cindy 风格界面",
  sidebarTitle: "Cindy 极简侧边栏",
  sidebarDescription:
    "默认按项目文件夹可折叠分组（进行中任务置顶，可切为纯状态列表），双态引擎图标（空闲单色、运行橙色呼吸）、远程信号波纹与模型·强度副标题。",
  searchWorkspaces: "筛选任务或项目…",
  sectionRunning: "进行中",
  sectionPinned: "已置顶",
  sectionDone: "已完成 / 待确认",
  sectionOther: "全部任务",
  sectionNoProject: "无项目",
  noWorkspaces: "暂无活跃任务",
  noSearchMatches: "没有匹配的任务",
  justNow: "刚刚",
  yesterday: "昨天",
  daysAgo: (n) => `${n}天前`,
  hoursAgo: (n) => `${n}小时前`,
  minsAgo: (n) => `${n}m`,
  statusNeedsInput: "等待确认",
  statusFailed: "执行出错",
  statusWaiting: "等待后台",
  statusAttention: "已完成",
  statusRunning: "进行中",
  statusIdle: "空闲",
  openSettings: "Cindy 设置",
  newWorkspaceHint: "可在设置 → 侧边栏切换回其他视图",
  collapseAllFolders: "折叠全部文件夹",
  expandAllFolders: "展开全部文件夹",

  actionPin: "置顶到顶部",
  actionUnpin: "取消置顶",
  actionRename: "重命名对话…",
  actionRenameTitle: "重命名对话",
  actionResetTitle: "恢复默认",
  actionCopyTitle: "复制对话标题",
  actionCopyPath: "复制工作区路径",
  actionArchive: "归档此对话",
  actionRestore: "恢复此对话",
  actionDelete: "永久删除此对话…",
  actionMore: "更多操作",
  actionBack: "返回",
  actionCancel: "取消",
  actionSave: "保存",
  confirmArchiveTitle: "确认归档运行中的对话？",
  confirmArchiveDesc:
    "归档会立即停止正在运行的智能体（撤销或恢复归档无法续接已中断的轮次），历史记录仍会保留。",
  confirmArchiveWarningsTitle: "归档前请确认以下提示",
  confirmArchiveWarningsDesc:
    "归档已被安全检查拦截。若选择「强制归档」，将继续执行并可能停止任务或清理对应工作区目录：",
  confirmArchiveBtn: "确认归档",
  confirmForceArchiveBtn: "强制归档",
  confirmArchivingBtn: "归档中…",
  confirmDeleteTitle: "确认永久删除此对话？",
  confirmDeleteWorktreeDesc:
    "将彻底清除此工作区下所有对话记录（不可恢复），并移除对应的 Git worktree 临时目录。",
  confirmDeleteLocalDesc:
    "将彻底清除此工作区下所有对话记录（不可恢复），不会删除本地项目文件夹。",
  confirmDeleteManagedDirDesc:
    "将彻底清除此独立工作区下所有对话记录（不可恢复），且 Paseo 会删除其托管的独立文件夹（~/.paseo/workspaces/…）及其中文件。",
  confirmDeleteArchivedDesc:
    "将从 Paseo 历史记录中永久删除此已归档会话（不可恢复），不会删除本地项目文件夹。",
  confirmDeleteArchivedManagedDirDesc:
    "将从 Paseo 历史记录中永久删除此已归档独立会话（不可恢复）；若归档时已清理托管文件夹，对应文件无法找回。",
  confirmDeleteEmptyWorkspaceDesc:
    "将永久移除此已归档的空工作区残留记录（内部无对话内容），不会删除本地项目文件夹。",
  confirmDeleteEmptyManagedDirDesc:
    "将永久移除此已归档的独立空工作区残留记录（内部无对话内容）。",
  confirmDeleteBtn: "确认删除",
  confirmDeletingBtn: "删除中…",
  toastPinned: "已置顶到顶部",
  toastUnpinned: "已取消置顶",
  toastPinFailed: "切换置顶失败",
  toastRenamed: "已重命名对话",
  toastRenameReset: "已恢复默认标题",
  toastRenameFailed: "重命名失败",
  toastCopiedTitle: "已复制对话标题",
  toastCopiedPath: "已复制工作区路径",
  toastCopyFailed: "复制失败",
  toastNoPath: "该工作区没有本地路径",
  toastArchived: "已归档该对话",
  toastArchiveBlocked: "归档已被安全检查拦截，请确认提示后再强制归档",
  toastArchiveFailed: "归档失败",
  toastRestored: "已恢复该对话",
  toastRestoredWorkspaceArchived:
    "已恢复会话；若侧边栏未显示，可按 Cmd/Ctrl+Y 在命令中心「已归档」标签页恢复所属工作区",
  toastRestoreWorkspaceRequired:
    "该对话所属工作区已归档，请按 Cmd/Ctrl+Y 打开命令中心「已归档」标签页恢复工作区",
  toastRestoreHostOffline: "该对话所在主机当前离线，无法恢复",
  toastRestoreFailed: "恢复对话失败",
  toastDeletedWithCount: (count) => `已永久删除对话（清理 ${count} 条会话）`,
  toastDeleted: "已永久删除该对话",
  toastDeletePartial: (detail) => `工作区已归档，但部分会话未能清理：${detail}`,
  toastDeleteFailed: "删除失败",

  sectionArchived: "已归档",
  archivedBadge: "已归档",
  archivedEmptyWorkspaceTag: "空工作区",
  archivedRefresh: "刷新已归档列表",
  archivedLoading: "加载已归档对话…",
  archivedEmpty: "暂无已归档对话",
  archivedNoMatches: "没有匹配的已归档对话",
  archivedLoadFailed: "加载已归档对话失败",
  archivedRetry: "重试",
  archivedShowMore: (remaining) => `展开更多（剩余 ${remaining} 条）`,
  archivedCappedHint: (limit) => `仅显示最近 ${limit} 条已归档对话`,

  modelPillFallback: "选择模型",
  modelPillTitle: "切换模型",
  tabAll: "全部",
  searchModelsPlaceholder: "搜索模型或供应商…",
  groupFavorites: "收藏",
  groupFavoritesHint: "独立参数副本",
  groupCurrentEngine: "当前引擎可用",
  groupOtherEngines: "其他引擎（原生切换）",
  groupMoreModels: "更多模型",
  groupOlderModels: "旧版模型",
  flyoutEffortLabel: "推理强度",
  flyoutEffortUnsupported: "该模型不支持调节推理强度",
  flyoutFaster: "更快",
  flyoutSmarter: "更强",
  flyoutSpeedLabel: "响应速度",
  speedStandard: "标准",
  speedFast: "快速 ⚡",
  flyoutEngineLabel: "所属引擎",
  engineCurrentTag: "当前 ✓",
  engineOtherTag: "原生切换",
  flyoutContextPrefix: "模型 ID",
  flyoutResetDefault: "恢复默认",
  flyoutRecommended: "推荐默认",
  flyoutCustomized: "已调整参数",
  flyoutFavoriteCopy: "收藏副本",
  flyoutRemoveFavorite: "取消收藏",
  flyoutAddFavorite: "收藏此配置",
  flyoutCloseParams: "收起参数",
  flyoutExpandParams: "← 参数",
  footerShowNative: "恢复原生按钮",
  footerHideNative: "隐藏原生按钮",
  footerSettings: "设置",
  emptyModels: "未找到匹配模型",
  toastModelSwitched: (label) => `已切换模型：${label}`,
  toastEffortSwitched: (label) => `推理强度已设为：${label}`,
  toastFastToggled: (on) => (on ? "已开启快速模式" : "已切回标准速度"),
  toastCrossProviderBlocked: (provider) =>
    `未能自动打开原生选择器；请运行 /cindy restore 或关闭「隐藏原生按钮」，再用 Paseo 原生选择器切换到 ${provider}`,
  toastFavoriteSaved: (label) => `已收藏：${label}`,
  toastFavoriteRemoved: (label) => `已取消收藏：${label}`,
  toastNativeRestored: "已恢复 Paseo 原生模型与思考按钮",
  toastNativeHidden: "已隐藏当前对话的重复原生模型按钮（随时可恢复）",
  toastSwitchFailed: (reason) => `切换失败：${reason}`,
  defaultEffortSuffix: "默认",

  effortOff: "关闭",
  effortMinimal: "极低",
  effortLow: "低",
  effortMedium: "中",
  effortHigh: "高",
  effortXHigh: "极高",
  effortMax: "最高",

  settingsPageTitle: "Cindy 风格界面",
  settingsPageSubtitle:
    "轻量按需的 Cindy 风格扩展（零轮询、零生命周期钩子、零额度探测；仅在确认永久删除对话时按需调用本地清理 RPC）。",
  settingsSectionModel: "模型显示与参数面板",
  settingsEnableModelPicker: "启用 Cindy 模型胶囊与统一面板",
  settingsEnableModelPickerHint:
    "在已有对话输入框上方展示 Cindy 模型·强度胶囊，点击弹出三段式面板与绝对档位色滑块。",
  settingsHideNative: "桌面端隐藏重复的原生模型/思考按钮",
  settingsHideNativeHint:
    "仅在挂有 Cindy 模型胶囊的已有对话中隐藏原生重复按钮；新建工作区与空白草稿始终保留原生按钮，可随时关闭恢复。",
  settingsRestoreNativeAction: "原生模型按钮状态",
  settingsRestoreNativeActionLabel: "立即恢复原生按钮",
  settingsHideNativeActionLabel: "隐藏重复原生按钮",
  settingsShowSideFlyout: "桌面端打开模型面板时自动展开左侧参数栏",
  settingsShowSideFlyoutHint: "默认关闭（按 Cindy 交互习惯，点击模型行右侧的强度胶囊或参数图标时再按需弹出）。",
  settingsShowEffortInPill: "在胶囊标签中显示推理强度",
  settingsShowEffortInPillHint: "如「Claude Opus 4.6 · 高」，一眼看清当前思考深度。",
  settingsSectionSidebar: "Cindy 极简侧边栏",
  settingsEnableSidebar: "启用 Cindy 极简侧边栏",
  settingsEnableSidebarHint:
    "一键切换 Cindy 极简侧边栏与 Paseo 原生侧边栏，随时可切回。",
  settingsSidebarShortcut: "切换侧边栏快捷键",
  settingsSidebarShortcutHint: "可在 Paseo「设置 → 快捷键」中自定义。",
  toastSidebarToggleFailed: "切换侧边栏失败",
  settingsSidebarHowToEnable:
    "提示：启用侧边栏请前往「设置 → 侧边栏」选择「Cindy 极简侧边栏」，可随时切回原生或其他侧边栏。",
  settingsSidebarGrouping: "任务分组方式",
  settingsSidebarGroupingHint: "默认按项目文件夹可折叠分组（进行中任务置顶），也可切为纯状态列表。",
  groupingStatus: "纯按状态列表（进行中 / 已完成）",
  groupingProject: "按项目文件夹分组（默认）",
  settingsSidebarSubtitle: "显示「模型名 · 推理强度」副标题",
  settingsSidebarSubtitleHint: "在运行中与选中任务行下方展示精简型号与思考强度。",
  settingsSidebarTimestamps: "显示运行耗时与相对时间",
  settingsSidebarTimestampsHint: "进行中任务显示等宽 MM:SS 计时（无运行任务时自动停表零耗电）。",
  settingsSidebarBreathing: "运行中引擎图标橙色呼吸动效",
  settingsSidebarBreathingHint: "纯 CSS 合成层透明度呼吸，窗口切后台自动暂停。",
  settingsSidebarRemoteSignal: "远程主机显示右上角无线波纹",
  settingsSidebarRemoteSignalHint: "在原引擎图标右上角外溢微波纹标识远程主机，不堆叠额外图标。",
  settingsSidebarProjectIcon: "文件夹显示 Paseo 项目徽标",
  settingsSidebarProjectIconHint: "默认关闭，保持极简线框文件夹图标；开启后显示项目自定义图标或首字彩块。",
  settingsSidebarBranch: "显示行内 Git 分支名",
  settingsSidebarBranchHint: "默认关闭以保持 Cindy 极简视觉；开启后在副标题展示分支名。",
  settingsSidebarCompact: "紧凑行距模式",
  settingsSidebarCompactHint: "收紧上下内边距，适合任务数较多的场景。",
  settingsSectionGeneral: "通用与重置",
  settingsLanguage: "界面语言",
  settingsLanguageAuto: "跟随 Paseo",
  settingsPurgeDeletedLabel: "物理清理已归档空工作区残留",
  settingsPurgeDeletedHint: (count) =>
    `当前检测到 ${count} 条无对话内容的已归档空工作区壳子（已在命令中心隐藏）。在无运行中对话时点击此按钮即可立刻从磁盘物理清除（将短暂重启本地服务，终端不受影响，绝不碰本地项目文件夹）。`,
  settingsPurgeDeletedEmptyHint:
    "当前没有残留的无对话空工作区壳子；今后永久删除对话时会自动在命令中心隐藏空壳，可随时回到此处在无运行任务时点击「立即清理」物理清零。",
  settingsPurgeDeletedActionLabel: (count) => `立即清理 (${count})`,
  settingsPurgeDeletedEmptyActionLabel: "无残留",
  settingsPurgeDeletedBusyLabel: "清理中…",
  toastPurgeRunningBlocked: "当前仍有正在运行的对话，请等待全部结束后再执行物理清理",
  toastPurgeSuccess: (count) => `已彻底清理 ${count} 条已删除工作区记录，正在重载本地服务…`,
  toastPurgeNothing: "没有可清理的已删除工作区残留",
  toastPurgeFailed: (reason) => (reason ? `物理清理失败：${reason}` : "物理清理失败"),
  settingsResetAll: "恢复全部默认设置",
  settingsResetAllHint: "清空收藏/最近记录并恢复默认开关。",
  settingsResetActionLabel: "恢复默认",
  settingsResetDone: "已恢复 Cindy 插件默认设置",

  cmdOpenSettings: "打开 Cindy 风格界面设置",
  cmdToggleNativeButtons: "Cindy：显示 / 隐藏重复的原生模型按钮",
  cmdToggleSidebar: "切换 Cindy 极简侧边栏",
  slashDescription: "打开 Cindy 设置，或用 /cindy sidebar 切换侧边栏、/cindy restore 恢复原生按钮",
  slashArgHint: "[sidebar | restore | hide | settings]",
};

const EN: CindyStrings = {
  pluginTitle: "Cindy UI",
  sidebarTitle: "Cindy Minimal Sidebar",
  sidebarDescription:
    "Collapsible project-folder sidebar with Running tasks pinned on top (or flat status list), dual-state engine marks, Thinking Orange breathing, remote signal arc, and model·effort subtitles.",
  searchWorkspaces: "Filter tasks or projects…",
  sectionRunning: "Running",
  sectionPinned: "Pinned",
  sectionDone: "Done / Needs Attention",
  sectionOther: "All Tasks",
  sectionNoProject: "No Project",
  noWorkspaces: "No active workspaces",
  noSearchMatches: "No matching tasks",
  justNow: "now",
  yesterday: "Yesterday",
  daysAgo: (n) => `${n}d`,
  hoursAgo: (n) => `${n}h`,
  minsAgo: (n) => `${n}m`,
  statusNeedsInput: "Needs input",
  statusFailed: "Failed",
  statusWaiting: "Waiting",
  statusAttention: "Done",
  statusRunning: "Running",
  statusIdle: "Idle",
  openSettings: "Cindy Settings",
  newWorkspaceHint: "Switch views anytime under Settings > Sidebar",
  collapseAllFolders: "Collapse all folders",
  expandAllFolders: "Expand all folders",

  actionPin: "Pin to top",
  actionUnpin: "Unpin",
  actionRename: "Rename…",
  actionRenameTitle: "Rename conversation",
  actionResetTitle: "Reset",
  actionCopyTitle: "Copy title",
  actionCopyPath: "Copy directory path",
  actionArchive: "Archive conversation",
  actionRestore: "Restore conversation",
  actionDelete: "Delete permanently…",
  actionMore: "More actions",
  actionBack: "Back",
  actionCancel: "Cancel",
  actionSave: "Save",
  confirmArchiveTitle: "Archive active conversation?",
  confirmArchiveDesc:
    "Archiving will stop any running agent (Undo or Restore cannot resume a stopped turn). Conversation history is preserved.",
  confirmArchiveWarningsTitle: "Review warnings before archiving",
  confirmArchiveWarningsDesc:
    "Archiving was blocked by the checks below. Choosing Force Archive will proceed anyway and may stop active work or remove workspace files:",
  confirmArchiveBtn: "Archive",
  confirmForceArchiveBtn: "Force Archive",
  confirmArchivingBtn: "Archiving…",
  confirmDeleteTitle: "Delete permanently?",
  confirmDeleteWorktreeDesc:
    "Permanently deletes all sessions and removes the Git worktree directory. This cannot be undone.",
  confirmDeleteLocalDesc:
    "Permanently deletes all sessions in this workspace from Paseo history. Your local directory is untouched.",
  confirmDeleteManagedDirDesc:
    "Permanently deletes all sessions in this standalone workspace and removes Paseo's managed folder (~/.paseo/workspaces/…) along with its files. This cannot be undone.",
  confirmDeleteArchivedDesc:
    "Permanently deletes this archived session from Paseo history. Your local directory is untouched.",
  confirmDeleteArchivedManagedDirDesc:
    "Permanently deletes this archived standalone session from Paseo history. Files in Paseo-managed folders removed during archive cannot be recovered.",
  confirmDeleteEmptyWorkspaceDesc:
    "Permanently removes this empty archived workspace shell (no conversations inside). Your local directory is untouched.",
  confirmDeleteEmptyManagedDirDesc:
    "Permanently removes this empty archived standalone workspace shell (no conversations inside).",
  confirmDeleteBtn: "Delete",
  confirmDeletingBtn: "Deleting…",
  toastPinned: "Pinned to top",
  toastUnpinned: "Unpinned",
  toastPinFailed: "Failed to toggle pin",
  toastRenamed: "Conversation renamed",
  toastRenameReset: "Reset to default title",
  toastRenameFailed: "Failed to rename conversation",
  toastCopiedTitle: "Copied conversation title",
  toastCopiedPath: "Copied directory path",
  toastCopyFailed: "Failed to copy",
  toastNoPath: "No local directory path available",
  toastArchived: "Conversation archived",
  toastArchiveBlocked: "Archive blocked by safety checks — review warnings to force archive",
  toastArchiveFailed: "Failed to archive conversation",
  toastRestored: "Conversation restored",
  toastRestoredWorkspaceArchived:
    "Session restored. If it stays hidden, press Cmd/Ctrl+Y to restore its workspace in Command Center → Archived.",
  toastRestoreWorkspaceRequired:
    "This conversation's workspace is archived. Press Cmd/Ctrl+Y to restore it from Command Center → Archived.",
  toastRestoreHostOffline: "Cannot restore while this conversation's host is offline",
  toastRestoreFailed: "Failed to restore conversation",
  toastDeletedWithCount: (count) =>
    `Deleted conversation (${count} session${count > 1 ? "s" : ""})`,
  toastDeleted: "Conversation deleted",
  toastDeletePartial: (detail) =>
    `Workspace archived, but some sessions failed to delete: ${detail}`,
  toastDeleteFailed: "Failed to delete conversation",

  sectionArchived: "Archived",
  archivedBadge: "Archived",
  archivedEmptyWorkspaceTag: "Empty workspace",
  archivedRefresh: "Refresh archived conversations",
  archivedLoading: "Loading archived conversations…",
  archivedEmpty: "No archived conversations",
  archivedNoMatches: "No matching archived conversations",
  archivedLoadFailed: "Failed to load archived conversations",
  archivedRetry: "Retry",
  archivedShowMore: (remaining) => `Show more (${remaining} left)`,
  archivedCappedHint: (limit) => `Showing most recent ${limit} archived conversations`,

  modelPillFallback: "Select model",
  modelPillTitle: "Switch model",
  tabAll: "All",
  searchModelsPlaceholder: "Search models or providers…",
  groupFavorites: "Favorites",
  groupFavoritesHint: "Saved presets",
  groupCurrentEngine: "Current Engine",
  groupOtherEngines: "Other Engines (Native Switch)",
  groupMoreModels: "More models",
  groupOlderModels: "Older models",
  flyoutEffortLabel: "Reasoning Effort",
  flyoutEffortUnsupported: "This model has no adjustable effort levels",
  flyoutFaster: "Faster",
  flyoutSmarter: "Smarter",
  flyoutSpeedLabel: "Speed",
  speedStandard: "Standard",
  speedFast: "Fast ⚡",
  flyoutEngineLabel: "Engine",
  engineCurrentTag: "Active ✓",
  engineOtherTag: "Native switch",
  flyoutContextPrefix: "Model ID",
  flyoutResetDefault: "Reset",
  flyoutRecommended: "Recommended",
  flyoutCustomized: "Customized",
  flyoutFavoriteCopy: "Favorite preset",
  flyoutRemoveFavorite: "Unstar",
  flyoutAddFavorite: "Star preset",
  flyoutCloseParams: "Hide params",
  flyoutExpandParams: "← Params",
  footerShowNative: "Restore native button",
  footerHideNative: "Hide native button",
  footerSettings: "Settings",
  emptyModels: "No matching models",
  toastModelSwitched: (label) => `Model switched to ${label}`,
  toastEffortSwitched: (label) => `Reasoning effort: ${label}`,
  toastFastToggled: (on) => (on ? "Fast mode enabled" : "Switched to Standard speed"),
  toastCrossProviderBlocked: (provider) =>
    `Could not open native picker. Run /cindy restore or turn off "Hide native model buttons" to switch to ${provider} with Paseo's native switcher.`,
  toastFavoriteSaved: (label) => `Starred: ${label}`,
  toastFavoriteRemoved: (label) => `Removed star: ${label}`,
  toastNativeRestored: "Restored Paseo native model & thinking buttons",
  toastNativeHidden: "Hidden duplicate native model buttons (restorable anytime)",
  toastSwitchFailed: (reason) => `Switch failed: ${reason}`,
  defaultEffortSuffix: "Default",

  effortOff: "Off",
  effortMinimal: "Minimal",
  effortLow: "Low",
  effortMedium: "Medium",
  effortHigh: "High",
  effortXHigh: "XHigh",
  effortMax: "Max",

  settingsPageTitle: "Cindy UI",
  settingsPageSubtitle:
    "Lightweight on-demand Cindy-style extension with zero polling, zero lifecycle hooks, and zero quota probes. Uses a minimal daemon RPC only when permanently deleting conversations.",
  settingsSectionModel: "Model Display & Picker",
  settingsEnableModelPicker: "Enable Cindy model pill & unified picker",
  settingsEnableModelPickerHint:
    "Adds a Cindy model·effort pill above active composers opening the two-pane picker and EffortSlider.",
  settingsHideNative: "Hide duplicate native model/thinking buttons on desktop",
  settingsHideNativeHint:
    "Only hides native controls when the Cindy pill is mounted in an active agent composer. New workspace & drafts keep native controls. Restorable anytime.",
  settingsRestoreNativeAction: "Native model buttons",
  settingsRestoreNativeActionLabel: "Restore native buttons",
  settingsHideNativeActionLabel: "Hide duplicate buttons",
  settingsShowSideFlyout: "Auto-open side parameter flyout on desktop",
  settingsShowSideFlyoutHint: "Off by default (matches Cindy: click a row's effort pill or sliders icon to expand on demand).",
  settingsShowEffortInPill: "Show reasoning effort in pill label",
  settingsShowEffortInPillHint: "e.g. Claude Opus 4.6 · High",
  settingsSectionSidebar: "Cindy Minimal Sidebar",
  settingsEnableSidebar: "Enable Cindy Minimal Sidebar",
  settingsEnableSidebarHint:
    "Switch between Cindy Minimal Sidebar and Paseo's default sidebar in one click.",
  settingsSidebarShortcut: "Sidebar toggle shortcut",
  settingsSidebarShortcutHint: "Customize anytime under Paseo Settings > Shortcuts.",
  toastSidebarToggleFailed: "Failed to toggle sidebar",
  settingsSidebarHowToEnable:
    "Tip: Enable this view under Settings > Sidebar > Cindy Minimal Sidebar. Switch back anytime.",
  settingsSidebarGrouping: "Task grouping",
  settingsSidebarGroupingHint: "Defaults to collapsible project folders with active Running tasks pinned on top.",
  groupingStatus: "Flat status list (Running / Done)",
  groupingProject: "Project folders (Default)",
  settingsSidebarSubtitle: "Show model · effort subtitle",
  settingsSidebarSubtitleHint: "Displays compact model & effort under running or selected tasks.",
  settingsSidebarTimestamps: "Show elapsed timer & relative timestamps",
  settingsSidebarTimestampsHint:
    "Live MM:SS timer on running rows (automatically pauses when idle or window hidden).",
  settingsSidebarBreathing: "Thinking Orange breathing on running rows",
  settingsSidebarBreathingHint: "Compositor-only opacity pulse; pauses when window is hidden.",
  settingsSidebarRemoteSignal: "Show remote host signal arc",
  settingsSidebarRemoteSignalHint: "Subtle overflowing wave at top-right of remote host engine icons.",
  settingsSidebarProjectIcon: "Show Paseo project badges on folders",
  settingsSidebarProjectIconHint:
    "Off by default to keep clean monochrome folder icons; enable to show Paseo ProjectIcon badges.",
  settingsSidebarBranch: "Show inline Git branch",
  settingsSidebarBranchHint: "Off by default for Cindy's clean look.",
  settingsSidebarCompact: "Compact row density",
  settingsSidebarCompactHint: "Tighter row padding for larger task lists.",
  settingsSectionGeneral: "General",
  settingsLanguage: "Language",
  settingsLanguageAuto: "Follow Paseo",
  settingsPurgeDeletedLabel: "Purge empty archived workspace shells",
  settingsPurgeDeletedHint: (count) =>
    `${count} empty archived workspace shell(s) on disk (already hidden in Command Center). Click to physically remove them when no conversations are running (briefly restarts local daemon; terminals & local project folders are untouched).`,
  settingsPurgeDeletedEmptyHint:
    "No empty archived workspace shells on disk. Newly deleted conversations are auto-hidden in Command Center and can be physically purged here anytime when idle.",
  settingsPurgeDeletedActionLabel: (count) => `Purge now (${count})`,
  settingsPurgeDeletedEmptyActionLabel: "Clean",
  settingsPurgeDeletedBusyLabel: "Purging…",
  toastPurgeRunningBlocked:
    "Active conversations are running. Wait until all turns finish before purging.",
  toastPurgeSuccess: (count) =>
    `Physically purged ${count} deleted workspace shell(s); reloading local daemon…`,
  toastPurgeNothing: "No deleted workspace shells to purge",
  toastPurgeFailed: (reason) => (reason ? `Purge failed: ${reason}` : "Purge failed"),
  settingsResetAll: "Reset all Cindy UI settings",
  settingsResetAllHint: "Clears favorites, recents, and restores defaults.",
  settingsResetActionLabel: "Reset defaults",
  settingsResetDone: "Cindy UI settings reset to defaults",

  cmdOpenSettings: "Open Cindy UI Settings",
  cmdToggleNativeButtons: "Cindy: Toggle Paseo native model buttons",
  cmdToggleSidebar: "Toggle Cindy Minimal Sidebar",
  slashDescription: "Open Cindy settings, /cindy sidebar to toggle sidebar, or /cindy restore for native buttons",
  slashArgHint: "[sidebar | restore | hide | settings]",
};

export function getStrings(locale: ResolvedLocale): CindyStrings {
  return locale === "zh-CN" ? ZH : EN;
}
