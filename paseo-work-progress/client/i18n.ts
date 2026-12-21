import type { LanguageMode, ProgressSource } from "../shared/contracts";

export type ResolvedLocale = "zh" | "en";

export function resolveLocale(language: LanguageMode, appLocale: string): ResolvedLocale {
  if (language === "zh" || language === "en") return language;
  return appLocale.toLowerCase().startsWith("zh") ? "zh" : "en";
}

export interface CopyDict {
  pluginTitle: string;
  popoverTitle: string;
  autoStageTitle: string;
  statusRunning: string;
  statusNeedsInput: string;
  statusWaitingBackground: (count: number) => string;
  statusCompleted: string;
  statusFailed: string;
  statusPaused: string;
  statusIdle: string;
  needsInputPill: string;
  heartbeatChip: (count: number) => string;
  waitingBackgroundPill: (count: number) => string;
  waitingBackgroundShort: (count: number) => string;
  waitingBackgroundSubtitle: (count: number) => string;
  waitingBackgroundBadge: (count: number) => string;
  doneWord: string;
  elapsedPrefix: string;
  metricProgress: string;
  metricStage: string;
  metricElapsed: string;
  metricActivity: string;
  remainingSteps: (count: number) => string;
  skippedBreakdown: (done: number, skipped: number) => string;
  remainingWithSkipped: (remaining: number, skipped: number) => string;
  skippedOnlyCount: (skipped: number) => string;
  autoStageRunningSub: (done: number) => string;
  currentStepSub: (time: string) => string;
  totalDurationSub: string;
  actionsCount: (count: number) => string;
  stagesCountLabel: (count: number) => string;
  modePlanShort: string;
  modeAutoShort: string;
  autoSyncLabel: string;
  runningPrefix: string;
  thinkingLabel: string;
  thinkingShort: string;
  respondingLabel: string;
  respondingShort: string;
  workingLabel: string;
  workingShort: string;
  pausedLabel: string;
  allDoneLabel: string;
  failedLabel: string;
  pendingLabel: string;
  skippedLabel: string;
  currentActionPrefix: string;
  liveActivityTitle: string;
  liveActivityEmpty: string;
  autoStageSummary: (stageCount: number, actionCount: number) => string;
  autoStageCompletedSummary: (stageCount: number, actionCount: number) => string;
  autoStageAllDone: (stageCount: number) => string;
  autoStageFooter: (actionCount: number) => string;
  workspaceStageBadge: (stageCount: number) => string;
  listSeparator: string;
  listMoreSuffix: string;
  sourcePrefix: string;
  sourceName: (source: ProgressSource) => string;
  copyMarkdown: string;
  copiedToast: string;
  copyFailedToast: string;
  openSettings: string;
  milestoneAllDone: (done: number, total: number) => string;
  milestoneAllSkipped: (total: number) => string;
  milestoneTransition: (completed: string, current: string) => string;
  milestoneStarted: (current: string) => string;
  milestoneFailed: (failed: string) => string;
  milestoneUpdated: (done: number, total: number) => string;
  milestoneTaskCreated: (title: string) => string;
  milestoneTaskUpdated: (title: string) => string;
  milestoneTaskDeleted: (title: string) => string;
  rawToolBadge: (toolName: string) => string;
  settingsSectionDisplay: string;
  settingsSectionChinese: string;
  settingsTimelineModeLabel: string;
  settingsTimelineModeHint: string;
  settingsModeMilestone: string;
  settingsModeCompact: string;
  settingsModeHidden: string;
  settingsModeOriginal: string;
  settingsShowWhenIdleLabel: string;
  settingsShowWhenIdleHint: string;
  settingsShowWithoutStepsLabel: string;
  settingsShowWithoutStepsHint: string;
  settingsShowSidebarBadgeLabel: string;
  settingsShowSidebarBadgeHint: string;
  settingsShowChatFooterLabel: string;
  settingsShowChatFooterHint: string;
  settingsHideNativeTaskPillLabel: string;
  settingsHideNativeTaskPillHint: string;
  settingsPureClientModeLabel: string;
  settingsPureClientModeHint: string;
  settingsGuidanceAltLabel: string;
  settingsGuidanceAltHint: string;
  settingsCopyGuidanceZhAction: string;
  settingsCopyGuidanceEnAction: string;
  settingsCopiedAction: string;
  settingsResetLabel: string;
  settingsResetHint: string;
  settingsResetAction: string;
  settingsReloadLabel: string;
  settingsReloadHint: string;
  settingsReloadAction: string;
  settingsLanguageLabel: string;
  settingsLanguageHint: string;
  settingsLanguageAuto: string;
  settingsLanguageZh: string;
  settingsLanguageEn: string;
  toolRead: (target: string) => string;
  toolEdit: (target: string) => string;
  toolWrite: (target: string) => string;
  toolShell: (cmd: string) => string;
  toolSearch: (query: string) => string;
  toolFetch: (url: string) => string;
  toolSubAgent: (desc: string) => string;
  toolPlan: string;
  toolGeneric: (name: string) => string;
  verbRead: string;
  verbEdit: string;
  verbShell: string;
  verbSearch: string;
  verbSubAgent: string;
  verbPlan: string;
  verbTool: string;
  stageRead: (count: number) => string;
  stageInspect: (count: number) => string;
  stageEdit: (count: number) => string;
  stageShell: (count: number) => string;
  stageSearch: (count: number) => string;
  stageSubAgent: (count: number) => string;
  stagePlan: string;
  stageOther: (count: number) => string;
  stageThinking: string;
  stageResponding: string;
  sidebarBadgeTitle: string;
}

const ZH: CopyDict = {
  pluginTitle: "工作进度",
  popoverTitle: "工作进度清单",
  autoStageTitle: "执行进度",
  statusRunning: "进行中",
  statusNeedsInput: "待确认",
  statusWaitingBackground: (count) => `等待后台 (${count})`,
  statusCompleted: "已完成",
  statusFailed: "出错",
  statusPaused: "已暂停",
  statusIdle: "空闲",
  needsInputPill: "待确认",
  heartbeatChip: (count) => `心跳 ${count}`,
  waitingBackgroundPill: (count) => `等待后台 · ${count}`,
  waitingBackgroundShort: (count) => `等待 ${count}`,
  waitingBackgroundSubtitle: (count) => `正在等待 ${count} 项后台任务或子智能体完成…`,
  waitingBackgroundBadge: (count) => `等 ${count}`,
  doneWord: "已完成",
  elapsedPrefix: "已耗时",
  metricProgress: "完成进度",
  metricStage: "执行阶段",
  metricElapsed: "本轮耗时",
  metricActivity: "工具调用",
  remainingSteps: (count) => `剩余 ${count} 步`,
  skippedBreakdown: (done, skipped) => `${done} 完成 · ${skipped} 跳过`,
  remainingWithSkipped: (remaining, skipped) => `剩 ${remaining} · ${skipped} 跳过`,
  skippedOnlyCount: (skipped) => `${skipped} 步已跳过`,
  autoStageRunningSub: (done) => (done > 0 ? `已完成 ${done} 阶段` : "执行中"),
  currentStepSub: (time) => `当前步 ${time}`,
  totalDurationSub: "总计用时",
  actionsCount: (count) => `${count} 次`,
  stagesCountLabel: (count) => `${count} 阶段`,
  modePlanShort: "计划步骤",
  modeAutoShort: "自动归类",
  autoSyncLabel: "自动同步",
  runningPrefix: "运行中",
  thinkingLabel: "思考分析中",
  thinkingShort: "思考",
  respondingLabel: "整理并输出回复",
  respondingShort: "回复",
  workingLabel: "执行中",
  workingShort: "运行",
  pausedLabel: "已暂停",
  allDoneLabel: "已完成",
  failedLabel: "出错",
  pendingLabel: "待开始",
  skippedLabel: "已跳过",
  currentActionPrefix: "正在执行：",
  liveActivityTitle: "执行进度",
  liveActivityEmpty: "等待智能体开始执行…",
  autoStageSummary: (stageCount, actionCount) =>
    actionCount > 0 ? `第 ${stageCount} 阶段 · ${actionCount} 次操作` : `第 ${stageCount} 阶段`,
  autoStageCompletedSummary: (stageCount, actionCount) =>
    actionCount > 0 ? `共 ${stageCount} 阶段 · ${actionCount} 次操作` : `共 ${stageCount} 阶段`,
  autoStageAllDone: (stageCount) => `全部 ${stageCount} 个阶段已完成`,
  autoStageFooter: (actionCount) =>
    actionCount > 0 ? `自动归类阶段 · ${actionCount} 次工具调用` : "自动归类阶段 · 推理与回复",
  workspaceStageBadge: (stageCount) => `${stageCount} 步`,
  listSeparator: "、",
  listMoreSuffix: " 等",
  sourcePrefix: "来源：",
  sourceName: (source) => {
    switch (source) {
      case "antigravity_steps":
        return "Antigravity 计划步骤";
      case "claude_todo":
        return "Claude 任务清单";
      case "codex_plan":
        return "Codex 执行计划";
      case "paseo_todo":
        return "Paseo 任务清单";
      case "live_activity":
        return "自动归类阶段";
    }
  },
  copyMarkdown: "复制清单",
  copiedToast: "已复制进度清单",
  copyFailedToast: "复制失败",
  openSettings: "设置",
  milestoneAllDone: (done, total) => `全部 ${done}/${total} 个步骤已完成`,
  milestoneAllSkipped: (total) => `全部 ${total} 个步骤已跳过`,
  milestoneTransition: (completed, current) => `已完成「${completed}」→ 进行中「${current}」`,
  milestoneStarted: (current) => `开始执行计划 →「${current}」`,
  milestoneFailed: (failed) => `步骤出错「${failed}」`,
  milestoneUpdated: (done, total) => `进度已更新（已完成 ${done}/${total}）`,
  milestoneTaskCreated: (title) => `新增任务「${title}」`,
  milestoneTaskUpdated: (title) => `更新任务「${title}」`,
  milestoneTaskDeleted: (title) => `移除任务「${title}」`,
  rawToolBadge: (toolName) => `原 ${toolName}`,
  settingsSectionDisplay: "进度显示",
  settingsSectionChinese: "进度引导与中文化",
  settingsTimelineModeLabel: "时间线进度节点样式",
  settingsTimelineModeHint:
    "控制时间线里任务清单与计划步骤（update_steps / TodoWrite / update_plan）的展示方式",
  settingsModeMilestone: "阶段节点卡片（可展开清单）",
  settingsModeCompact: "极简单行里程碑",
  settingsModeHidden: "隐藏时间线调用（仅底部 Pill 显示）",
  settingsModeOriginal: "保留 Paseo 原生任务清单卡片",
  settingsShowWhenIdleLabel: "完成后保留进度 Pill",
  settingsShowWhenIdleHint: "本轮结束后仍在输入框上方保留已完成的步骤清单，方便核对",
  settingsShowWithoutStepsLabel: "无步骤清单时显示实时进度",
  settingsShowWithoutStepsHint: "智能体未调用计划工具时，自动按执行阶段归类成 01/02/03 步进进度",
  settingsShowSidebarBadgeLabel: "侧边栏工作区进度角标",
  settingsShowSidebarBadgeHint:
    "在原生侧边栏的工作区标题下方显示运行进度（如 4/6）；仅原生侧边栏可见，使用自定义侧边栏视图时可配合输入框胶囊或底部进度条使用",
  settingsShowChatFooterLabel: "对话底部实时进度条（Paseo 0.21+）",
  settingsShowChatFooterHint:
    "任务运行且存在步骤清单时，在对话流底部展示紧凑实时进度条（可点击展开全部步骤）",
  settingsHideNativeTaskPillLabel: "隐藏 Paseo 原生任务胶囊",
  settingsHideNativeTaskPillHint:
    "工作进度胶囊显示时，自动隐藏输入框上方重复的 Paseo 原生「任务」胶囊（关闭本插件胶囊后自动恢复）",
  settingsPureClientModeLabel: "纯客户端模式 · 中文引导提示词",
  settingsPureClientModeHint:
    "现以纯客户端零子进程模式运行（省去约 62 MB 内存，重载不触发智能体重开）。如需引导多步任务主动上报简体中文步骤，可一键复制并粘贴到 AGENTS.md / CLAUDE.md / GEMINI.md。",
  settingsGuidanceAltLabel: "英文引导提示词",
  settingsGuidanceAltHint:
    "仅引导多步任务主动调用进度工具，不强制要求简体中文步骤标题。",
  settingsCopyGuidanceZhAction: "复制中文",
  settingsCopyGuidanceEnAction: "复制英文",
  settingsCopiedAction: "已复制",
  settingsResetLabel: "恢复默认设置",
  settingsResetHint: "当前已保存的插件设置格式无效，可一键重置为默认配置以恢复使用",
  settingsResetAction: "重置为默认",
  settingsReloadLabel: "重新加载设置",
  settingsReloadHint: "读取本机插件设置失败，请重试重新加载",
  settingsReloadAction: "重试加载",
  settingsLanguageLabel: "界面语言",
  settingsLanguageHint: "默认自动跟随 Paseo 应用语言",
  settingsLanguageAuto: "跟随 Paseo",
  settingsLanguageZh: "简体中文",
  settingsLanguageEn: "English",
  toolRead: (target) => `读取 ${target}`,
  toolEdit: (target) => `编辑 ${target}`,
  toolWrite: (target) => `写入 ${target}`,
  toolShell: (cmd) => `运行 ${cmd}`,
  toolSearch: (query) => `搜索 ${query}`,
  toolFetch: (url) => `抓取 ${url}`,
  toolSubAgent: (desc) => `子智能体：${desc}`,
  toolPlan: "整理执行计划",
  toolGeneric: (name) => `调用 ${name}`,
  verbRead: "查阅",
  verbEdit: "编辑",
  verbShell: "运行",
  verbSearch: "搜索",
  verbSubAgent: "协作",
  verbPlan: "规划",
  verbTool: "执行",
  stageRead: (count) => (count > 1 ? `查阅 ${count} 个相关文件` : "查阅相关文件"),
  stageInspect: (count) => `检索并查阅相关文件（${count} 次）`,
  stageEdit: (count) => (count > 1 ? `修改 ${count} 处代码文件` : "修改代码文件"),
  stageShell: (count) => (count > 1 ? `执行 ${count} 次终端命令` : "执行终端命令"),
  stageSearch: (count) => (count > 1 ? `检索代码与资料（${count} 次）` : "检索代码与资料"),
  stageSubAgent: (count) => (count > 1 ? `委派 ${count} 个子智能体` : "委派子智能体"),
  stagePlan: "梳理执行方案",
  stageOther: (count) => (count > 1 ? `执行 ${count} 项工具操作` : "执行工具操作"),
  stageThinking: "分析问题与制定思路",
  stageResponding: "整理结论并输出回复",
  sidebarBadgeTitle: "工作进度",
};

const EN: CopyDict = {
  pluginTitle: "Work Progress",
  popoverTitle: "Work Progress",
  autoStageTitle: "Execution Progress",
  statusRunning: "Running",
  statusNeedsInput: "Awaiting approval",
  statusWaitingBackground: (count) => `Waiting (${count})`,
  statusCompleted: "Completed",
  statusFailed: "Failed",
  statusPaused: "Paused",
  statusIdle: "Idle",
  needsInputPill: "Awaiting approval",
  heartbeatChip: (count) => `HB ${count}`,
  waitingBackgroundPill: (count) => `Waiting · ${count}`,
  waitingBackgroundShort: (count) => `Wait ${count}`,
  waitingBackgroundSubtitle: (count) =>
    `Waiting on ${count} background ${count === 1 ? "task" : "tasks"} or subagents…`,
  waitingBackgroundBadge: (count) => `W${count}`,
  doneWord: "done",
  elapsedPrefix: "Elapsed",
  metricProgress: "Progress",
  metricStage: "Stages",
  metricElapsed: "Elapsed",
  metricActivity: "Tool Calls",
  remainingSteps: (count) => `${count} left`,
  skippedBreakdown: (done, skipped) => `${done} done · ${skipped} skipped`,
  remainingWithSkipped: (remaining, skipped) => `${remaining} left · ${skipped} skip`,
  skippedOnlyCount: (skipped) => `${skipped} skipped`,
  autoStageRunningSub: (done) => (done > 0 ? `${done} done` : "In progress"),
  currentStepSub: (time) => `Step ${time}`,
  totalDurationSub: "Total wall",
  actionsCount: (count) => `${count} ops`,
  stagesCountLabel: (count) => `${count} ${count === 1 ? "stage" : "stages"}`,
  modePlanShort: "Explicit plan",
  modeAutoShort: "Auto stages",
  autoSyncLabel: "Auto-sync",
  runningPrefix: "Working",
  thinkingLabel: "Thinking",
  thinkingShort: "Think",
  respondingLabel: "Writing response",
  respondingShort: "Write",
  workingLabel: "Working",
  workingShort: "Work",
  pausedLabel: "Paused",
  allDoneLabel: "Done",
  failedLabel: "Failed",
  pendingLabel: "Pending",
  skippedLabel: "Skipped",
  currentActionPrefix: "Running: ",
  liveActivityTitle: "Execution Progress",
  liveActivityEmpty: "Waiting for agent activity…",
  autoStageSummary: (stageCount, actionCount) =>
    actionCount > 0 ? `Stage ${stageCount} · ${actionCount} ops` : `Stage ${stageCount}`,
  autoStageCompletedSummary: (stageCount, actionCount) =>
    actionCount > 0
      ? `${stageCount} ${stageCount === 1 ? "stage" : "stages"} · ${actionCount} ops`
      : `${stageCount} ${stageCount === 1 ? "stage" : "stages"}`,
  autoStageAllDone: (stageCount) =>
    `All ${stageCount} ${stageCount === 1 ? "stage" : "stages"} completed`,
  autoStageFooter: (actionCount) =>
    actionCount > 0
      ? `Auto-grouped stages · ${actionCount} tool calls`
      : "Auto-grouped stages · Reasoning & reply",
  workspaceStageBadge: (stageCount) => `${stageCount} stg`,
  listSeparator: ", ",
  listMoreSuffix: " etc.",
  sourcePrefix: "Source: ",
  sourceName: (source) => {
    switch (source) {
      case "antigravity_steps":
        return "Antigravity Plan";
      case "claude_todo":
        return "Claude Tasks";
      case "codex_plan":
        return "Codex Plan";
      case "paseo_todo":
        return "Paseo Tasks";
      case "live_activity":
        return "Auto-grouped stages";
    }
  },
  copyMarkdown: "Copy",
  copiedToast: "Progress copied",
  copyFailedToast: "Copy failed",
  openSettings: "Settings",
  milestoneAllDone: (done, total) => `All ${done}/${total} steps completed`,
  milestoneAllSkipped: (total) => `All ${total} steps skipped`,
  milestoneTransition: (completed, current) => `Done "${completed}" -> Working on "${current}"`,
  milestoneStarted: (current) => `Started plan -> "${current}"`,
  milestoneFailed: (failed) => `Step failed "${failed}"`,
  milestoneUpdated: (done, total) => `Progress updated (${done}/${total} done)`,
  milestoneTaskCreated: (title) => `Added task "${title}"`,
  milestoneTaskUpdated: (title) => `Updated task "${title}"`,
  milestoneTaskDeleted: (title) => `Removed task "${title}"`,
  rawToolBadge: (toolName) => toolName,
  settingsSectionDisplay: "Progress Display",
  settingsSectionChinese: "Step Guidance & Localization",
  settingsTimelineModeLabel: "Timeline step call style",
  settingsTimelineModeHint:
    "Controls how task checklists and plan steps (update_steps, TodoWrite, update_plan) render in the timeline",
  settingsModeMilestone: "Milestone card (expandable)",
  settingsModeCompact: "Compact single line",
  settingsModeHidden: "Hide in timeline (composer pill only)",
  settingsModeOriginal: "Keep Paseo native task list card",
  settingsShowWhenIdleLabel: "Keep pill after completion",
  settingsShowWhenIdleHint: "Keep the finished checklist pill visible above the composer when a turn completes",
  settingsShowWithoutStepsLabel: "Show auto-grouped stages without steps",
  settingsShowWithoutStepsHint: "Group live tool execution into clean 01/02/03 stages when no explicit checklist is reported",
  settingsShowSidebarBadgeLabel: "Sidebar workspace progress badge",
  settingsShowSidebarBadgeHint:
    "Show active progress (e.g. 4/6) under workspace titles in the native sidebar (for custom sidebar views, use the composer progress pill or chat footer bar)",
  settingsShowChatFooterLabel: "Chat footer live progress bar (Paseo 0.21+)",
  settingsShowChatFooterHint:
    "Show a compact expandable live progress strip at the bottom of scrolling chats while an agent is running with plan steps",
  settingsHideNativeTaskPillLabel: "Hide Paseo native task pill",
  settingsHideNativeTaskPillHint:
    "Automatically hide Paseo's duplicate native task pill above the composer while this plugin's progress pill is visible",
  settingsPureClientModeLabel: "Pure-client mode · English guidance",
  settingsPureClientModeHint:
    "Runs in pure-client zero-subprocess mode (~62 MB saved, no agent reopen on reload). Optionally copy this prompt snippet into AGENTS.md, CLAUDE.md, or GEMINI.md to encourage multi-step progress tool calls.",
  settingsGuidanceAltLabel: "Chinese step guidance snippet",
  settingsGuidanceAltHint:
    "Also asks agents to write step titles and plan notes in Simplified Chinese during Chinese conversations.",
  settingsCopyGuidanceZhAction: "Copy ZH",
  settingsCopyGuidanceEnAction: "Copy EN",
  settingsCopiedAction: "Copied",
  settingsResetLabel: "Reset to defaults",
  settingsResetHint: "Saved plugin settings are invalid. Reset them to defaults to recover.",
  settingsResetAction: "Reset defaults",
  settingsReloadLabel: "Reload settings",
  settingsReloadHint: "Failed to load plugin settings on this device. Try reloading.",
  settingsReloadAction: "Reload",
  settingsLanguageLabel: "Language",
  settingsLanguageHint: "Follows Paseo's app language by default",
  settingsLanguageAuto: "Follow Paseo",
  settingsLanguageZh: "简体中文",
  settingsLanguageEn: "English",
  toolRead: (target) => `Reading ${target}`,
  toolEdit: (target) => `Editing ${target}`,
  toolWrite: (target) => `Writing ${target}`,
  toolShell: (cmd) => `Running ${cmd}`,
  toolSearch: (query) => `Searching ${query}`,
  toolFetch: (url) => `Fetching ${url}`,
  toolSubAgent: (desc) => `Subagent: ${desc}`,
  toolPlan: "Drafting plan",
  toolGeneric: (name) => `Running ${name}`,
  verbRead: "Read",
  verbEdit: "Edit",
  verbShell: "Run",
  verbSearch: "Search",
  verbSubAgent: "Agent",
  verbPlan: "Plan",
  verbTool: "Work",
  stageRead: (count) => (count > 1 ? `Inspect ${count} files` : "Inspect file"),
  stageInspect: (count) => `Search & inspect files (${count})`,
  stageEdit: (count) => (count > 1 ? `Update ${count} files` : "Update file"),
  stageShell: (count) => (count > 1 ? `Run ${count} shell commands` : "Run shell command"),
  stageSearch: (count) => (count > 1 ? `Search code & web (${count})` : "Search code & web"),
  stageSubAgent: (count) => (count > 1 ? `Run ${count} subagents` : "Run subagent"),
  stagePlan: "Outline execution plan",
  stageOther: (count) => (count > 1 ? `Run ${count} tool operations` : "Run tool operation"),
  stageThinking: "Analyze problem & plan approach",
  stageResponding: "Compose final response",
  sidebarBadgeTitle: "Work Progress",
};

export function getCopy(locale: ResolvedLocale): CopyDict {
  return locale === "zh" ? ZH : EN;
}

export function formatDuration(ms: number): string {
  if (ms < 1000) {
    return "<1s";
  }
  const safeSeconds = Math.floor(ms / 1000);
  if (safeSeconds < 60) {
    return `${String(safeSeconds).padStart(2, "0")}s`;
  }
  const minutes = Math.floor(safeSeconds / 60);
  const seconds = safeSeconds % 60;
  if (minutes < 60) {
    return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }
  const hours = Math.floor(minutes / 60);
  const remMinutes = minutes % 60;
  return `${hours}h${String(remMinutes).padStart(2, "0")}m`;
}

export function formatClockDuration(ms: number): string {
  const safeSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const seconds = safeSeconds % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

/**
 * Compact duration tailored for composer pills (e.g. "11s", "01:18", "1:05:12").
 */
export function formatCompactPillDuration(ms: number): string {
  if (ms < 1000) return "";
  const safeSeconds = Math.floor(ms / 1000);
  if (safeSeconds < 60) {
    return `${safeSeconds}s`;
  }
  return formatClockDuration(ms);
}

export function truncateText(text: string, maxUnits: number): string {
  if (!text) return "";
  const sliceLimit = Math.max(256, Math.ceil(maxUnits * 8));
  const sliced = text.length > sliceLimit;
  const raw = sliced ? text.slice(0, sliceLimit) : text;
  const clean = raw.replace(/\s+/g, " ").trim();
  let units = 0;
  let result = "";
  for (const ch of clean) {
    const weight = ch.charCodeAt(0) > 255 ? 1.85 : 1;
    if (units + weight > maxUnits) {
      return `${result.trimEnd()}…`;
    }
    result += ch;
    units += weight;
  }
  return sliced && clean.length > 0 ? `${result.trimEnd()}…` : result;
}
