import type { LanguagePref, TaskLane } from "../shared/contracts";

export type ResolvedLocale = "zh" | "en";

export function resolveLocale(pref: LanguagePref, hostLocale?: string | null): ResolvedLocale {
  if (pref === "zh-CN") return "zh";
  if (pref === "en") return "en";
  return hostLocale && hostLocale.toLowerCase().startsWith("zh") ? "zh" : "en";
}

export interface BoardStrings {
  pluginTitle: string;
  sidebarTitle: string;
  cmdOpenBoard: string;
  searchPlaceholder: string;
  allProviders: string;
  allProjects: string;
  noProject: string;
  allLabels: string;
  clearFilters: string;
  refresh: string;
  settings: string;
  toggleDetails: string;
  subtasksToggle: string;
  archivedToggle: string;
  sortActivity: string;
  sortCreated: string;
  sortTitle: string;
  densityCompact: string;
  densityStandard: string;
  densityFull: string;
  widthCompact: string;
  widthDefault: string;
  widthWide: string;
  window24h: string;
  window7d: string;
  windowAll: string;
  lanes: Record<TaskLane, string>;
  laneEmpty: string;
  loadMore: (remaining: number) => string;
  actionOpen: string;
  actionStop: string;
  actionConfirmStop: string;
  actionStopBgWork: string;
  actionConfirmStopBgWork: string;
  actionMarkRead: string;
  actionMarkUnread: string;
  actionArchive: string;
  actionUnarchive: string;
  actionAllow: string;
  actionAllowOnce: string;
  actionAllowSession: string;
  actionDeny: string;
  actionAnswer: string;
  quickApproveHint: string;
  toastPermissionOnce: (title: string) => string;
  toastPermissionSession: (title: string) => string;
  toastPermissionDenied: (title: string) => string;
  actionCopyId: string;
  actionCopyPath: string;
  actionFilterProject: string;
  badgeSubtask: string;
  badgeSubtasksCount: (n: number) => string;
  badgeBgWork: (n: number) => string;
  badgeWaitingBg: (n: number) => string;
  badgeHeartbeat: (n: number) => string;
  badgeError: string;
  badgePermission: string;
  badgeArchiving: string;
  statusInitializing: string;
  statusClosed: string;
  detailsTabOverview: string;
  detailsTabLiveChat: string;
  detailsOverviewTitle: string;
  detailsOverviewHint: string;
  detailsByProject: string;
  detailsByProvider: string;
  detailsShortcutsTitle: string;
  detailsShortcutOpenBoard: string;
  detailsShortcutList: ReadonlyArray<readonly [string, string]>;
  detailsProperties: string;
  detailsProject: string;
  detailsWorkspace: string;
  detailsBranch: string;
  detailsFolder: string;
  detailsProvider: string;
  detailsModel: string;
  detailsThinking: string;
  detailsMode: string;
  detailsContext: string;
  detailsUpdated: string;
  detailsCreated: string;
  detailsLabels: string;
  detailsPendingPermissions: string;
  detailsLastError: string;
  detailsFirstPrompt: string;
  detailsLastPrompt: string;
  detailsLastReply: string;
  detailsRecentTools: string;
  detailsRelated: string;
  detailsParentTask: string;
  detailsChildTasks: string;
  detailsLoading: string;
  detailsNoMessages: string;
  detailsLoadFailed: (err: string) => string;
  actionRetry: string;
  toastCopied: (label: string) => string;
  toastStopped: string;
  toastStopFailed: (err: string) => string;
  toastBgWorkStopped: (count: number) => string;
  toastBgWorkStopFailed: (err: string) => string;
  toastArchived: string;
  toastUnarchived: string;
  toastUnarchivedWorkspaceArchived: string;
  confirmArchiveRunningTitle: string;
  confirmArchiveRunningDesc: (title: string) => string;
  confirmArchiveBtn: string;
  cancelBtn: string;
  toastActionFailed: (err: string) => string;
  toastPermissionSent: string;
  toastMarkedRead: string;
  toastMarkedUnread: string;
  toastSettingsSaved: string;
  // Settings screen
  setDisplaySection: string;
  setDisplayHint: string;
  setDensityLabel: string;
  setDensityHint: string;
  setLaneWidthLabel: string;
  setLaneWidthHint: string;
  setDoneWindowLabel: string;
  setDoneWindowHint: string;
  setShowArchivedLabel: string;
  setShowArchivedHint: string;
  setShowSubtasksLabel: string;
  setShowSubtasksHint: string;
  setCardFieldsSection: string;
  setShowProjectLabel: string;
  setShowModelLabel: string;
  setShowBranchLabel: string;
  setShowLabelsLabel: string;
  setShowContextLabel: string;
  setNavSection: string;
  setSidebarPlacementLabel: string;
  setPlacementHeader: string;
  setPlacementFooter: string;
  setPlacementHidden: string;
  setSidebarCountsLabel: string;
  setCountsAll: string;
  setCountsInputOnly: string;
  setCountsNone: string;
  setShortcutLabel: string;
  setShortcutHint: string;
  setShortcutUnbound: string;
  setQuickApproveLabel: string;
  setQuickApproveHint: string;
  setGlobalQuickApproveLabel: string;
  setGlobalQuickApproveHint: string;
  setLanguageLabel: string;
  setLangAuto: string;
  setLangZh: string;
  setLangEn: string;
  setResetLabel: string;
  setResetHint: string;
  setResetBtn: string;
  setSidebarStyleLabel: string;
  setSidebarStyleHint: string;
  setStyleClassic: string;
  setStyleOverview: string;
  sidebarOverviewTotal: (n: number) => string;
  sidebarOverviewUnit: (n: number) => string;
  sidebarOverviewSubtasksToggle: string;
  sidebarOverviewHideSubtasks: string;
  sidebarOverviewShowSubtasks: string;
  sidebarOverviewHideSubtasksHint: string;
  sidebarOverviewShowSubtasksHint: string;
  navActionPrevLane: string;
  navActionNextCard: string;
  navActionPrevCard: string;
  navActionNextLane: string;
  previewChatHint: string;
  previewBackToOverview: string;
  foldShowMore: string;
  foldShowLess: string;
  markChildRead: string;
}

const ZH: BoardStrings = {
  pluginTitle: "任务看板",
  sidebarTitle: "任务",
  cmdOpenBoard: "打开任务看板 (Tasks Board)",
  searchPlaceholder: "搜索任务、工作区、模型或分支… ( / )",
  allProviders: "全部提供方",
  allProjects: "全部项目",
  noProject: "无项目",
  allLabels: "全部标签",
  clearFilters: "清空筛选",
  refresh: "刷新",
  settings: "设置",
  toggleDetails: "详情栏",
  subtasksToggle: "子任务",
  archivedToggle: "已归档",
  sortActivity: "最近活跃",
  sortCreated: "创建时间",
  sortTitle: "按标题",
  densityCompact: "紧凑",
  densityStandard: "标准",
  densityFull: "完整",
  widthCompact: "窄列",
  widthDefault: "标准宽",
  widthWide: "宽列",
  window24h: "近 24 小时",
  window7d: "近 7 天",
  windowAll: "全部完成",
  lanes: {
    waiting: "待输入",
    running: "运行中",
    review: "待查看",
    done: "已完成",
    archived: "已归档",
  },
  laneEmpty: "暂无任务",
  loadMore: (n) => `加载更多（还有 ${n} 项）`,
  actionOpen: "打开",
  actionStop: "停止",
  actionConfirmStop: "确认停止?",
  actionStopBgWork: "停止后台",
  actionConfirmStopBgWork: "确认停后台?",
  actionMarkRead: "已读",
  actionMarkUnread: "标为未读",
  actionArchive: "归档",
  actionUnarchive: "恢复",
  actionAllow: "允许",
  actionAllowOnce: "允许一次",
  actionAllowSession: "始终允许",
  actionDeny: "拒绝",
  actionAnswer: "去回答",
  quickApproveHint: "1 允许一次 · 2 始终允许 · 3 拒绝",
  toastPermissionOnce: (title) => `[1] 已允许一次：${title}`,
  toastPermissionSession: (title) => `[2] 已始终允许：${title}`,
  toastPermissionDenied: (title) => `[3] 已拒绝请求：${title}`,
  actionCopyId: "复制 Agent ID",
  actionCopyPath: "复制工作目录",
  actionFilterProject: "仅看同项目",
  badgeSubtask: "子任务",
  badgeSubtasksCount: (n) => `${n} 个子任务`,
  badgeBgWork: (n) => `后台 ${n}`,
  badgeWaitingBg: (n) => `等待后台 · ${n}`,
  badgeHeartbeat: (n) => `心跳 ${n}`,
  badgeError: "出错",
  badgePermission: "等待确认",
  badgeArchiving: "归档中…",
  statusInitializing: "初始化中",
  statusClosed: "已关闭",
  detailsTabOverview: "概览",
  detailsTabLiveChat: "实时对话",
  detailsOverviewTitle: "看板概览",
  detailsOverviewHint: "单击任意卡片查看详情，双击或按 Enter 直接进入对话",
  detailsByProject: "按项目筛选",
  detailsByProvider: "按提供方筛选",
  detailsShortcutsTitle: "快捷键",
  detailsShortcutOpenBoard: "打开任务看板",
  detailsShortcutList: [
    ["1 / 2 / 3", "极速审批（允许一次 / 始终 / 拒绝）"],
    ["D / ⌫", "快速拒绝当前待审批"],
    ["J / K / ↑ / ↓", "上下移动卡片"],
    ["H / L / ← / →", "切换泳道列"],
    ["Enter", "打开当前对话"],
    ["Space", "展开详情预览"],
    ["R", "切换已读 / 未读"],
    ["I", "开关右侧详情栏"],
    ["/", "聚焦搜索框"],
  ],
  detailsProperties: "任务属性",
  detailsProject: "项目",
  detailsWorkspace: "工作区",
  detailsBranch: "分支",
  detailsFolder: "目录",
  detailsProvider: "提供方",
  detailsModel: "模型",
  detailsThinking: "思考档位",
  detailsMode: "权限模式",
  detailsContext: "上下文窗口",
  detailsUpdated: "最近活跃",
  detailsCreated: "创建时间",
  detailsLabels: "标签",
  detailsPendingPermissions: "待处理请求",
  detailsLastError: "最近错误",
  detailsFirstPrompt: "首条指令",
  detailsLastPrompt: "最近发送",
  detailsLastReply: "最新回复",
  detailsRecentTools: "最近工具调用",
  detailsRelated: "关联任务",
  detailsParentTask: "父级任务",
  detailsChildTasks: "子任务",
  detailsLoading: "正在读取对话摘要…",
  detailsNoMessages: "暂无对话内容",
  detailsLoadFailed: (err) => `读取对话摘要失败：${err}`,
  actionRetry: "重试",
  toastCopied: (label) => `已复制：${label}`,
  toastStopped: "已发送停止指令",
  toastStopFailed: (err) => `停止失败：${err}`,
  toastBgWorkStopped: (count) => `已停止 ${count} 项后台任务`,
  toastBgWorkStopFailed: (err) => `停止后台失败：${err}`,
  toastArchived: "已归档任务",
  toastUnarchived: "已恢复归档任务",
  toastUnarchivedWorkspaceArchived:
    "已恢复任务，但其所属工作区仍处于已归档状态；按 Cmd/Ctrl+Y 在命令中心「已归档」恢复工作区后即可在侧边栏显示",
  confirmArchiveRunningTitle: "归档正在运行的任务？",
  confirmArchiveRunningDesc: (title) =>
    `「${title}」仍在运行。归档会立即停止该任务（撤销或恢复归档无法续接已停止的轮次）。`,
  confirmArchiveBtn: "停止并归档",
  cancelBtn: "取消",
  toastActionFailed: (err) => `操作失败：${err}`,
  toastPermissionSent: "已提交审批响应",
  toastMarkedRead: "已标记为已读",
  toastMarkedUnread: "已移回待查看",
  toastSettingsSaved: "任务看板设置已保存",
  setDisplaySection: "看板布局与过滤",
  setDisplayHint: "调整泳道列宽、卡片信息密度、已完成时间窗口与默认显示的泳道",
  setDensityLabel: "卡片信息密度",
  setDensityHint: "紧凑模式仅显示标题与状态；完整模式展示分支、目录与上下文进度",
  setLaneWidthLabel: "泳道列宽",
  setLaneWidthHint: "适配不同屏幕宽度下的同屏列数",
  setDoneWindowLabel: "「已完成」默认时间范围",
  setDoneWindowHint: "避免历史已完成任务过多撑长列表，也可在看板顶栏随时切换",
  setShowArchivedLabel: "显示「已归档」泳道",
  setShowArchivedHint: "在最右侧增加已归档列，支持一键恢复历史对话",
  setShowSubtasksLabel: "显示子智能体卡片",
  setShowSubtasksHint: "开启后以 ↳ 标记展示由主 Agent 派生的子任务，并支持父子跳转",
  setCardFieldsSection: "卡片显示字段",
  setShowProjectLabel: "显示项目与工作区路径",
  setShowModelLabel: "显示模型与思考档位胶囊",
  setShowBranchLabel: "显示 Git 分支与目录",
  setShowLabelsLabel: "显示工作区标签",
  setShowContextLabel: "显示上下文窗口占用率",
  setNavSection: "侧边栏入口与快捷键",
  setSidebarPlacementLabel: "侧边栏入口位置",
  setPlacementHeader: "侧边栏顶部（推荐）",
  setPlacementFooter: "侧边栏底部",
  setPlacementHidden: "隐藏（仅通过 ⌘K / 快捷键打开）",
  setSidebarCountsLabel: "侧边栏实时计数徽章",
  setCountsAll: "显示全部（待输入 · 运行中 · 待查看）",
  setCountsInputOnly: "仅显示待输入提醒",
  setCountsNone: "不显示数字",
  setShortcutLabel: "全局打开快捷键",
  setShortcutHint: "默认 Mod+Shift+Y（macOS 为 ⌘⇧Y），可在 Paseo「设置 → 键盘快捷键」中自定义或解绑",
  setShortcutUnbound: "未绑定（可在「设置 → 键盘快捷键」中配置）",
  setQuickApproveLabel: "看板键盘 1 / 2 / 3 极速审批",
  setQuickApproveHint: "在任务看板中按 1（允许一次）、2（始终允许）、3（拒绝）快速响应待审批权限，输入文字时自动静默",
  setGlobalQuickApproveLabel: "全局桌面 1 / 2 / 3 极速审批",
  setGlobalQuickApproveHint: "离开看板时也可用 1/2/3 审批队首待处理权限（仅在未聚焦任何输入框或终端时生效）",
  setLanguageLabel: "界面语言",
  setLangAuto: "跟随 Paseo",
  setLangZh: "简体中文",
  setLangEn: "English",
  setResetLabel: "恢复默认设置",
  setResetHint: "将任务看板的所有布局与显示选项恢复为默认",
  setResetBtn: "恢复默认",
  setSidebarStyleLabel: "侧边栏入口样式",
  setSidebarStyleHint: "「分组总览卡」在侧边栏直接展示各泳道独立计数与子任务开关，点击任一格可直达对应泳道；「经典单行」适合搭配极简侧边栏。",
  setStyleClassic: "经典单行 + 计数徽章",
  setStyleOverview: "分组总览卡片（Paseo 0.21+）",
  sidebarOverviewTotal: (n) => `${n} 个任务`,
  sidebarOverviewUnit: () => "个任务",
  sidebarOverviewSubtasksToggle: "切换子任务显示",
  sidebarOverviewHideSubtasks: "隐藏子任务",
  sidebarOverviewShowSubtasks: "显示子任务",
  sidebarOverviewHideSubtasksHint: "点击隐藏子任务",
  sidebarOverviewShowSubtasksHint: "当前已隐藏子任务，点击显示全部",
  navActionPrevLane: "看板：移到上一泳道",
  navActionNextCard: "看板：移到下一张卡片",
  navActionPrevCard: "看板：移到上一张卡片",
  navActionNextLane: "看板：移到下一泳道",
  previewChatHint: "对话预览 · 不自动标为已读",
  previewBackToOverview: "← 概览 (Esc)",
  foldShowMore: "展开全文",
  foldShowLess: "收起",
  markChildRead: "标为已读",
};

const EN: BoardStrings = {
  pluginTitle: "Tasks Board",
  sidebarTitle: "Tasks",
  cmdOpenBoard: "Open Tasks Board",
  searchPlaceholder: "Search tasks, workspaces, models, branches… ( / )",
  allProviders: "All Providers",
  allProjects: "All Projects",
  noProject: "No project",
  allLabels: "All Labels",
  clearFilters: "Clear",
  refresh: "Refresh",
  settings: "Settings",
  toggleDetails: "Details",
  subtasksToggle: "Subtasks",
  archivedToggle: "Archived",
  sortActivity: "Recent",
  sortCreated: "Created",
  sortTitle: "Title",
  densityCompact: "Compact",
  densityStandard: "Standard",
  densityFull: "Full",
  widthCompact: "Narrow",
  widthDefault: "Default",
  widthWide: "Wide",
  window24h: "24h",
  window7d: "7d",
  windowAll: "All",
  lanes: {
    waiting: "Needs Input",
    running: "Running",
    review: "To Review",
    done: "Done",
    archived: "Archived",
  },
  laneEmpty: "No tasks",
  loadMore: (n) => `Load more (${n} left)`,
  actionOpen: "Open",
  actionStop: "Stop",
  actionConfirmStop: "Confirm Stop?",
  actionStopBgWork: "Stop BG",
  actionConfirmStopBgWork: "Stop BG?",
  actionMarkRead: "Read",
  actionMarkUnread: "Mark Unread",
  actionArchive: "Archive",
  actionUnarchive: "Restore",
  actionAllow: "Allow",
  actionAllowOnce: "Allow Once",
  actionAllowSession: "Always Allow",
  actionDeny: "Deny",
  actionAnswer: "Answer",
  quickApproveHint: "1 Allow Once · 2 Always · 3 Deny",
  toastPermissionOnce: (title) => `[1] Allowed once: ${title}`,
  toastPermissionSession: (title) => `[2] Always allowed: ${title}`,
  toastPermissionDenied: (title) => `[3] Denied request: ${title}`,
  actionCopyId: "Copy Agent ID",
  actionCopyPath: "Copy Directory",
  actionFilterProject: "Filter Project",
  badgeSubtask: "Subtask",
  badgeSubtasksCount: (n) => `${n} subtask${n > 1 ? "s" : ""}`,
  badgeBgWork: (n) => `BG ${n}`,
  badgeWaitingBg: (n) => `Waiting · ${n}`,
  badgeHeartbeat: (n) => `HB ${n}`,
  badgeError: "Error",
  badgePermission: "Needs Input",
  badgeArchiving: "Archiving…",
  statusInitializing: "Initializing",
  statusClosed: "Closed",
  detailsTabOverview: "Overview",
  detailsTabLiveChat: "Live Chat",
  detailsOverviewTitle: "Board Overview",
  detailsOverviewHint: "Click any card to inspect; double-click or press Enter to open chat",
  detailsByProject: "Quick Filter by Project",
  detailsByProvider: "Quick Filter by Provider",
  detailsShortcutsTitle: "Keyboard Shortcuts",
  detailsShortcutOpenBoard: "Open Tasks Board",
  detailsShortcutList: [
    ["1 / 2 / 3", "Quick Approve (Once / Always / Deny)"],
    ["D / ⌫", "Quick Deny pending permission"],
    ["J / K / ↑ / ↓", "Move up / down"],
    ["H / L / ← / →", "Switch lane"],
    ["Enter", "Open focused task"],
    ["Space", "Inspect in Details"],
    ["R", "Toggle Read / Unread"],
    ["I", "Toggle Details sidebar"],
    ["/", "Focus search"],
  ],
  detailsProperties: "Properties",
  detailsProject: "Project",
  detailsWorkspace: "Workspace",
  detailsBranch: "Branch",
  detailsFolder: "Directory",
  detailsProvider: "Provider",
  detailsModel: "Model",
  detailsThinking: "Thinking",
  detailsMode: "Mode",
  detailsContext: "Context",
  detailsUpdated: "Last Activity",
  detailsCreated: "Created",
  detailsLabels: "Labels",
  detailsPendingPermissions: "Pending Requests",
  detailsLastError: "Last Error",
  detailsFirstPrompt: "First Prompt",
  detailsLastPrompt: "Last Sent",
  detailsLastReply: "Last Reply",
  detailsRecentTools: "Recent Tools",
  detailsRelated: "Related Tasks",
  detailsParentTask: "Parent Task",
  detailsChildTasks: "Subtasks",
  detailsLoading: "Loading conversation summary…",
  detailsNoMessages: "No messages yet",
  detailsLoadFailed: (err) => `Failed to load summary: ${err}`,
  actionRetry: "Retry",
  toastCopied: (label) => `Copied: ${label}`,
  toastStopped: "Stop requested",
  toastStopFailed: (err) => `Stop failed: ${err}`,
  toastBgWorkStopped: (count) => `Stopped ${count} background ${count === 1 ? "task" : "tasks"}`,
  toastBgWorkStopFailed: (err) => `Failed to stop background work: ${err}`,
  toastArchived: "Task archived",
  toastUnarchived: "Task restored",
  toastUnarchivedWorkspaceArchived:
    "Task restored inside an archived workspace. Restore its workspace in Command Center → Archived (Cmd/Ctrl+Y) to show it in the sidebar.",
  confirmArchiveRunningTitle: "Archive running task?",
  confirmArchiveRunningDesc: (title) =>
    `"${title}" is still running. Archiving will stop it immediately (Undo or Restore cannot resume a stopped turn).`,
  confirmArchiveBtn: "Stop & Archive",
  cancelBtn: "Cancel",
  toastActionFailed: (err) => `Action failed: ${err}`,
  toastPermissionSent: "Permission response sent",
  toastMarkedRead: "Marked as read",
  toastMarkedUnread: "Moved back to To Review",
  toastSettingsSaved: "Tasks Board settings saved",
  setDisplaySection: "Board Layout & Filtering",
  setDisplayHint: "Configure lane width, card density, completed window, and visible lanes.",
  setDensityLabel: "Card Density",
  setDensityHint: "Compact shows title and status; Full adds branch, directory, and context ring.",
  setLaneWidthLabel: "Lane Width",
  setLaneWidthHint: "Adjust column width to fit more or wider lanes on screen.",
  setDoneWindowLabel: "Done Lane Time Window",
  setDoneWindowHint: "Keep the Done lane focused on recent completions (overridable in toolbar).",
  setShowArchivedLabel: "Show Archived Lane",
  setShowArchivedHint: "Adds an Archived column with one-click Restore support.",
  setShowSubtasksLabel: "Show Subagent Cards",
  setShowSubtasksHint: "Display child subagents with ↳ links between parent and child tasks.",
  setCardFieldsSection: "Visible Card Fields",
  setShowProjectLabel: "Show Project & Workspace Breadcrumb",
  setShowModelLabel: "Show Model & Thinking Pill",
  setShowBranchLabel: "Show Git Branch & Folder",
  setShowLabelsLabel: "Show Workspace Labels",
  setShowContextLabel: "Show Context Window Usage",
  setNavSection: "Sidebar & Shortcuts",
  setSidebarPlacementLabel: "Sidebar Entry Placement",
  setPlacementHeader: "Sidebar Header (Recommended)",
  setPlacementFooter: "Sidebar Footer",
  setPlacementHidden: "Hidden (Cmd+K / shortcut only)",
  setSidebarCountsLabel: "Sidebar Live Count Badges",
  setCountsAll: "All (Needs Input · Running · To Review)",
  setCountsInputOnly: "Needs input only",
  setCountsNone: "Hidden",
  setShortcutLabel: "Open Tasks Board Shortcut",
  setShortcutHint: "Defaults to Mod+Shift+Y (Cmd+Shift+Y on macOS). Rebind or clear in Paseo Settings → Shortcuts.",
  setShortcutUnbound: "Unbound (configure in Settings → Shortcuts)",
  setQuickApproveLabel: "Board Keyboard 1 / 2 / 3 Quick Approve",
  setQuickApproveHint:
    "Press 1 (Allow Once), 2 (Always Allow), or 3 (Deny) on the Tasks Board to answer pending permissions; never active while typing.",
  setGlobalQuickApproveLabel: "Desktop-Wide 1 / 2 / 3 Quick Approve",
  setGlobalQuickApproveHint:
    "Allow 1/2/3 to answer the top pending permission even outside the board (ignored inside inputs, editors, and terminals).",
  setLanguageLabel: "Language",
  setLangAuto: "Follow Paseo",
  setLangZh: "简体中文",
  setLangEn: "English",
  setResetLabel: "Reset Settings",
  setResetHint: "Restore all Tasks Board layout and display defaults.",
  setResetBtn: "Reset",
  setSidebarStyleLabel: "Sidebar Entry Style",
  setSidebarStyleHint: "Grouped Overview shows per-lane counters and a quick subtasks switch right in the sidebar; Classic keeps a compact single row.",
  setStyleClassic: "Classic Single Row",
  setStyleOverview: "Grouped Overview Card (Paseo 0.21+)",
  sidebarOverviewTotal: (n) => (n === 1 ? "1 task" : `${n} tasks`),
  sidebarOverviewUnit: (n) => (n === 1 ? "task" : "tasks"),
  sidebarOverviewSubtasksToggle: "Toggle subtasks visibility",
  sidebarOverviewHideSubtasks: "Hide subtasks",
  sidebarOverviewShowSubtasks: "Show subtasks",
  sidebarOverviewHideSubtasksHint: "Click to hide subtasks",
  sidebarOverviewShowSubtasksHint: "Subtasks hidden — click to show all",
  navActionPrevLane: "Tasks Board: Previous lane",
  navActionNextCard: "Tasks Board: Next card",
  navActionPrevCard: "Tasks Board: Previous card",
  navActionNextLane: "Tasks Board: Next lane",
  previewChatHint: "Preview · Keeps unread status",
  previewBackToOverview: "← Overview (Esc)",
  foldShowMore: "Show more",
  foldShowLess: "Show less",
  markChildRead: "Mark read",
};

export function getBoardStrings(locale: ResolvedLocale): BoardStrings {
  return locale === "zh" ? ZH : EN;
}
