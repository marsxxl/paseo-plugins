/**
 * Offline, zero-DOM dictionary and safe parameterized templates for completing
 * untranslated English chrome strings in Paseo's zh-CN desktop/web UI.
 *
 * Strictly intended for UI chrome containers only (sidebars, settings, menus,
 * dialogs, toolbars, tooltips) — never applied to chat prose, code blocks,
 * terminals, file trees, workspace titles, or model identifiers.
 */

export const ZH_UI_EXACT_MAP: Readonly<Record<string, string>> = {
  // Sidebar & top-level navigation
  Workspaces: "工作区",
  Workspace: "工作区",
  Agents: "智能体",
  Agent: "智能体",
  Terminals: "终端",
  Terminal: "终端",
  Providers: "提供方",
  Provider: "提供方",
  Hosts: "主机",
  Host: "主机",
  Plugins: "插件",
  Skills: "技能",
  Skill: "技能",
  Scripts: "脚本",
  Models: "模型",
  Model: "模型",
  "Model ID": "模型 ID",
  "Pull requests": "拉取请求",
  "Pull request": "拉取请求",
  "Merge request": "合并请求",
  Subagent: "子智能体",
  Worktree: "工作树",
  Overview: "概览",
  Details: "详情",
  Settings: "设置",
  Docs: "文档",
  Logs: "日志",

  // Composer, thinking & timeline chrome
  Thinking: "思考中",
  Thought: "已思考",
  "Thinking mode": "思考模式",
  "Extra high": "极高",
  Features: "特性",
  Mode: "模式",
  Plan: "计划",
  Shell: "终端",
  Chat: "对话",
  Prompt: "提示词",
  "Terminal prompt": "终端提示词",
  "System prompt": "系统提示词",
  "Upload file": "上传文件",
  "Drop files here": "将文件拖放到此处",
  "Remove file attachment": "移除文件附件",
  "Failed to upload file": "上传文件失败",
  "Copy file path": "复制文件路径",
  "Open in file manager": "在访达中打开",
  "Couldn't open folder": "无法打开文件夹",
  "Agent ID": "Agent ID",
  "Terminal ID": "终端 ID",
  "File path": "文件路径",
  Diff: "差异",
  "Unified diff": "统一视图",
  "Side-by-side diff": "分栏对比",

  // Git / PR / Workspace actions
  Commit: "提交",
  Pull: "拉取",
  Push: "推送",
  Checks: "检查项",
  Reviews: "评审",
  "Merge PR (squash)": "合并 PR（压缩）",
  "Merge PR (merge)": "合并 PR（普通）",
  "Merge PR (rebase)": "合并 PR（变基）",
  "Merge MR (squash)": "合并 MR（压缩）",
  "Merge MR (merge)": "合并 MR（普通）",
  "Merge MR (rebase)": "合并 MR（变基）",
  "Auto merge (squash)": "自动合并（压缩）",
  "Auto merge (merge)": "自动合并（普通）",
  "Auto merge (rebase)": "自动合并（变基）",
  "Workspace scripts": "工作区脚本",
  "Workspace setup": "工作区初始化",
  "Setup script": "初始化脚本",
  "Teardown script": "清理脚本",
  "Start script": "启动脚本",
  "Stop script": "停止脚本",
  "Workspace actions": "工作区操作",
  "Host actions": "主机操作",
  "Plugin actions": "插件操作",
  "Update host": "更新主机",
  "Update plugin": "更新插件",
  Setup: "初始化",
  Teardown: "清理",
  "Import from host": "从主机导入",

  // New Workspace launcher
  "Choose the project": "选择项目",
  "Choose the host": "选择主机",
  "Choose the isolation level": "选择隔离方式",
  "Choose what to launch": "选择启动内容",
  "What to launch": "启动内容",
  "Manage profiles": "管理配置",
  Launch: "启动",
  "Run a command, or leave empty for a blank terminal": "输入要运行的命令，或留空以启动空白终端",

  // Settings: Open location
  "Open location": "打开位置",
  "Main panel": "主面板",
  "On the side": "侧边分栏",
  "Explorer sidebar": "资源管理器侧边栏",
  "Clicking a file in the Explorer sidebar": "点击资源管理器中的文件",
  "Open files selected in the Explorer sidebar beside your work": "在当前工作区旁打开资源管理器中选中的文件",
  "Clicking a change in the Explorer sidebar or a chat": "点击资源管理器或对话中的更改",
  "Open diffs from Explorer and agent conversations beside your work": "在当前工作区旁打开资源管理器和对话中的差异对比",
  "Clicking a file in an agent chat": "点击对话中的文件",
  "Open file links and tool-call files beside the conversation": "在对话旁打开文件链接与工具调用文件",
  "Clicking a file in a diff": "点击差异视图中的文件",
  "Open source files selected from a diff beside it": "在差异视图旁打开对应的源文件",
  "Clicking a subagent in an agent chat": "点击对话中的子智能体",
  "Open subagents beside their parent agent": "在父智能体旁打开子智能体",
  "Clicking a pull request in the Explorer sidebar": "点击资源管理器中的拉取请求",
  "Open pull request details beside Changes": "在「更改」旁打开拉取请求详情",
  "Clicking a script's service URL": "点击脚本的服务地址",

  // Settings: Daemon & Update Daemon
  Daemon: "后台服务 (Daemon)",
  "Launched by this Desktop session": "由当前桌面端会话启动",
  "Attached to an existing daemon": "已连接到现有后台服务",
  "This daemon was launched by this Desktop session.": "此后台服务由当前桌面端会话启动。",
  "This daemon was not launched by this Desktop session.": "此后台服务并非由当前桌面端会话启动。",
  "Stop local daemon?": "停止本地后台服务？",
  "Running agent work will be interrupted.": "正在运行的智能体任务将被中断。",
  "Stop daemon": "停止后台服务",
  "Stopping…": "正在停止…",
  "Unable to stop daemon": "无法停止后台服务",
  "Pause automatic daemon management? The attached daemon will keep running.":
    "暂停自动管理后台服务？已连接的后台服务将继续运行。",
  "Pause management": "暂停管理",
  "The running supervisor retains its original code. Its launcher must stop and start it to refresh the supervisor.":
    "当前运行的主管进程仍在使用旧版本代码，需由其启动方重启后才能刷新。",
  running: "运行中",
  "not running": "未运行",
  "Update daemon": "更新后台服务",
  "Update the daemon to the latest version and restart it": "将后台服务更新到最新版本并重启",
  "This will update the daemon to the latest version and restart it. Running agents will be briefly interrupted.":
    "这会将后台服务更新至最新版本并重启，运行中的智能体会被短暂中断。",
  "Updating...": "正在更新…",
  "Updating…": "正在更新…",
  "Preparing update...": "正在准备更新…",
  "Downloading packages...": "正在下载安装包…",
  "Installing...": "正在安装…",
  "Installing…": "正在安装…",
  "Update complete, restarting...": "更新完成，正在重启…",
  "Unable to reconnect": "无法重新连接",
  "Host unavailable": "主机不可用",
  "This host is not connected. Wait for it to come online before updating.":
    "此主机尚未连接，请等待其上线后再更新。",
  "Host offline": "主机离线",
  "This host is offline. Wait until it is back online before updating.":
    "此主机已离线，请等待其恢复在线后再更新。",
  "Update failed": "更新失败",
  "Unable to open the update confirmation dialog.": "无法打开更新确认对话框。",

  // Settings: Diagnostics & App Info
  "App diagnostic": "应用诊断",
  "Collect connection, daemon, provider, desktop, and log details":
    "收集连接、后台服务、提供方、桌面端与日志详情",
  "Running diagnostic...": "正在运行诊断…",
  "Copy diagnostic": "复制诊断信息",
  "Failed to copy diagnostic": "复制诊断信息失败",
  "Refresh diagnostic": "刷新诊断信息",
  "Refreshing diagnostic": "正在刷新诊断信息",
  Client: "客户端",
  Desktop: "桌面端",
  Stable: "稳定版",
  Beta: "测试版",
  Light: "浅色",
  Dark: "深色",
  Relay: "中继",

  // Settings: Skills
  "Open skills documentation": "打开技能文档",
  "Connect to this host to manage orchestration skills": "连接到此主机以管理编排技能",
  "Update this host to manage orchestration skills": "更新此主机以管理编排技能",

  // Settings: Terminal Profiles
  "Terminal profiles": "终端配置",
  "Edit profiles": "编辑配置",
  "Connect to this host to manage terminal profiles": "连接到此主机以管理终端配置",
  "Edit profile": "编辑配置",
  "Add terminal profile": "添加终端配置",
  "Edit terminal profile": "编辑终端配置",
  Name: "名称",
  Command: "命令",
  Arguments: "参数",
  "Name is required": "名称为必填项",
  "Command is required": "命令为必填项",
  "Space-separated arguments passed to the command": "传递给命令的参数（以空格分隔）",
  "Saving...": "正在保存…",
  "Remove profile?": "移除此终端配置？",
  "Move up": "上移",
  "Move down": "下移",
  "No profiles yet. Add one to launch terminals with a specific command.":
    "暂无终端配置，添加一个即可使用指定命令快速启动终端。",

  // Settings: Providers
  "Remove provider": "移除提供方",
  "Removing...": "正在移除…",
  "This deletes the provider entry from config.json. It cannot be undone.":
    "此操作会从 config.json 中删除该提供方配置，且无法撤销。",
  "Unable to remove provider": "无法移除提供方",

  // Settings: Plugins & Plugin Gallery
  "Connect to this host to open plugin settings.": "连接到此主机以打开插件设置。",
  "Update this host to use plugin settings.": "更新此主机以使用插件设置。",
  "This plugin settings screen is unavailable.": "此插件的设置界面暂不可用。",
  "Back to plugins": "返回插件列表",
  "Plugins are trusted code": "插件为受信任代码",
  "They run on this host and inside the app without sandboxing. Install only code you trust.":
    "插件会在本机与应用内无沙箱运行，请仅安装你信任的代码。",
  "Enable plugins": "启用插件",
  "Global switch for every configured plugin": "所有已配置插件的全局总开关",
  "Plugin source": "插件来源",
  "owner/slug, directory, Git URL, or npm package": "owner/slug、本地目录、Git 仓库地址或 npm 包名",
  "Install plugin": "安装插件",
  "Loading logs…": "正在加载日志…",
  "Refreshing…": "正在刷新…",
  "Unable to load plugin logs": "无法加载插件日志",
  "No plugin output yet": "暂无插件输出日志",
  disabled: "已禁用",
  failed: "失败",
  "Reloading…": "正在重载…",
  "Enabling…": "正在启用…",
  "Disabling…": "正在禁用…",
  "Uninstalling…": "正在卸载…",
  "Plugins enabled": "已启用插件",
  "Plugins disabled": "已禁用插件",
  "Its download and settings on this host are deleted.": "将删除其在此主机上的下载文件与设置。",
  "Its settings are deleted. Its folder stays on disk.": "将删除其插件设置，本地源码文件夹会保留在磁盘上。",
  "Plugin host is offline": "插件所在主机已离线",
  "Reconnect to this host to manage its plugins.": "重新连接到此主机以管理插件。",
  "Update this host to manage plugins": "更新此主机以管理插件",
  "Update this host to install plugins": "更新此主机以安装插件",
  "Loading plugins…": "正在加载插件…",
  "Unable to load plugins": "无法加载插件列表",
  "No plugins configured": "尚未配置任何插件",
  Installed: "已安装",
  Browse: "浏览市场",
  "Search installed": "搜索已安装插件",
  "Search plugins": "搜索插件",
  "Clear search": "清空搜索",
  Category: "分类",
  "All categories": "全部分类",
  Sort: "排序",
  "Most installed": "安装最多",
  "Recently updated": "最近更新",
  Updates: "可更新",
  Featured: "精选推荐",
  "All plugins": "全部插件",
  "More plugin actions": "更多插件操作",
  Install: "安装",
  "Update all": "全部更新",
  "Turn on": "开启",
  "Turn on plugins": "开启插件",
  "Turn off plugins": "关闭插件",
  "Install from source": "从来源安装",
  "Submit a plugin": "提交插件",
  Repository: "代码仓库",
  "Show more": "显示更多",
  "Browse plugins": "浏览插件市场",
  "No plugins match": "没有匹配的插件",
  "Unable to load the plugin directory": "无法加载插件目录",
  "Update this host to browse plugins": "更新此主机以浏览插件市场",
  Author: "作者",
  Source: "来源",
  Version: "版本",
  "Plugins are not sandboxed. Install only code you trust.": "插件无沙箱隔离，请仅安装你信任的代码。",
  "Plugins are not sandboxed. Installing also turns plugins on.":
    "插件无沙箱隔离，安装后同时会开启插件功能。",
  License: "许可证",
  Updated: "更新时间",
  "Open image": "查看图片",
  "This plugin is not installed or listed": "该插件未安装或未上架",

  // Startup / Open Project & Workspace route recovery screens
  "Add a project": "添加项目",
  "Open a folder on your machine": "打开此机器上的文件夹",
  "Import session": "导入会话",
  "Setup providers": "设置提供方",
  "Pair device": "配对设备",
  "Connect your phone to this daemon": "将手机连接到此后台服务",
  Sponsor: "赞助",
  Community: "社区",
  "Workspace unavailable": "工作区不可用",
  "Workspace archived": "工作区已归档",
  "Restoring workspace": "正在恢复工作区",
  "Restoring...": "正在恢复…",
  "Couldn't check workspace": "无法检查工作区",
  "Loading workspace": "正在加载工作区",
  "Manage host": "管理主机",
  Restore: "恢复",
  Unarchive: "取消归档",

  // Common short chrome actions (safe because strictly limited to whitelisted UI chrome)
  Open: "打开",
  Run: "运行",
  Save: "保存",
  Remove: "移除",
  Retry: "重试",
  Refresh: "刷新",
  Update: "更新",
  Enable: "启用",
  Disable: "禁用",
  Reload: "重载",
  Uninstall: "卸载",
};

export type ZhL10nScope = "chrome" | "settings";

interface UiPattern {
  re: RegExp;
  replace: (...args: string[]) => string;
}

/**
 * Unambiguous numeric or exact Paseo system-message templates safe across
 * all whitelisted UI chrome containers (never matches arbitrary prose, tool
 * titles, command-palette items, or AI Q&A options).
 */
const ZH_SAFE_CHROME_PATTERNS: readonly UiPattern[] = [
  { re: /^Installed · (\d+)$/, replace: (_, n) => `已安装 · ${n}` },
  { re: /^([\d,.kKmM]+) installs?$/, replace: (_, n) => `${n} 次安装` },
  { re: /^Pull request #(\d+)$/, replace: (_, n) => `拉取请求 #${n}` },
  { re: /^exit (-?\d+)$/, replace: (_, code) => `退出码 ${code}` },
  { re: /^PID (\d+)$/, replace: (_, pid) => `进程 PID ${pid}` },
  { re: /^Supervisor PID: (\d+)$/, replace: (_, pid) => `主管进程 PID：${pid}` },
  { re: /^Home: ((?:\/|~\/|[A-Za-z]:[\\/])[^\r\n]{1,140})$/, replace: (_, home) => `目录：${home}` },
  { re: /^Worker updated to (v?\d+\.\d+[^\s]{0,32})$/, replace: (_, ver) => `工作进程已更新至 ${ver}` },
  { re: /^(\d+) plugins updated$/, replace: (_, n) => `已更新 ${n} 个插件` },
  { re: /^Plugins are off on ([^\r\n]{1,48})$/, replace: (_, host) => `${host} 上已关闭插件` },
  { re: /^Runs with your access on ([^\r\n]{1,48})$/, replace: (_, host) => `将以你的权限运行于 ${host}` },
  { re: /^Failed to update the daemon: ([^\r\n]{1,160})$/, replace: (_, err) => `更新后台服务失败：${err}` },
  {
    re: /^([^\r\n]{1,48}) did not come back online after updating\. Please verify the daemon restarted\.$/,
    replace: (_, name) => `${name} 更新后未能重新上线，请检查后台服务是否已重启。`,
  },
  {
    re: /^([^\r\n]{1,80}) is too large \(max (\d+(?:\.\d+)?\s*[KMGT]?i?B)\)$/,
    replace: (_, file, max) => `${file} 过大（最大 ${max}）`,
  },
];

// Lowercase plugin slug, owner/slug, or @scope/pkg (never matches English sentences or file paths).
const PLUGIN_SLUG_SRC =
  "(?:@[a-z0-9][a-z0-9._-]{0,30}\\/[a-z0-9][a-z0-9._-]{0,40}|[a-z0-9][a-z0-9._-]{0,30}\\/[a-z0-9][a-z0-9._-]{0,40}|[a-z0-9][a-z0-9._-]{1,48})";
const SEMVER_SRC = "v?\\d+\\.\\d+(?:\\.\\d+)?(?:-[0-9A-Za-z.-]+)?";
// Plugin slug or short 1-3 word proper name (Title Case tokens only, rejects English sentences).
const PLUGIN_NAME_SRC = `(?:${PLUGIN_SLUG_SRC}|[A-Z][A-Za-z0-9._-]{1,24}(?: [A-Z][A-Za-z0-9._-]{1,24}){0,2})`;
// Short entity label for Settings confirmation modals/headers (<=3 short words, no sentence punctuation).
const SHORT_ENTITY_SRC = `(?:${PLUGIN_SLUG_SRC}|[A-Za-z0-9][A-Za-z0-9._-]{0,30}(?: [A-Za-z0-9][A-Za-z0-9._-]{0,20}){0,2})`;

/**
 * Parameterized entity templates strictly gated to Settings detail panes,
 * native confirmation dialogs, and app status toasts (`scope === "settings"`).
 */
const ZH_SETTINGS_ENTITY_PATTERNS: readonly UiPattern[] = [
  { re: new RegExp(`^Logs: (${SHORT_ENTITY_SRC})$`), replace: (_, name) => `日志：${name}` },
  { re: new RegExp(`^Actions for (${SHORT_ENTITY_SRC})$`), replace: (_, name) => `${name} 的操作` },
  { re: /^Remove "([^"\r\n]{1,48})"\?$/, replace: (_, name) => `移除「${name}」？` },
  { re: new RegExp(`^Remove (${SHORT_ENTITY_SRC})\\?$`), replace: (_, name) => `移除 ${name}？` },
  { re: new RegExp(`^Uninstall (${SHORT_ENTITY_SRC})\\?$`), replace: (_, name) => `卸载 ${name}？` },
  { re: new RegExp(`^Install (${SHORT_ENTITY_SRC})\\?$`), replace: (_, name) => `安装 ${name}？` },
  { re: new RegExp(`^Update (${PLUGIN_SLUG_SRC}|${SEMVER_SRC})$`), replace: (_, name) => `更新 ${name}` },
  { re: new RegExp(`^Installed (${PLUGIN_NAME_SRC})$`), replace: (_, name) => `已安装 ${name}` },
  { re: new RegExp(`^Reloaded (${PLUGIN_NAME_SRC})$`), replace: (_, name) => `已重载 ${name}` },
  { re: new RegExp(`^Enabled (${PLUGIN_NAME_SRC})$`), replace: (_, name) => `已启用 ${name}` },
  { re: new RegExp(`^Disabled (${PLUGIN_NAME_SRC})$`), replace: (_, name) => `已禁用 ${name}` },
  { re: new RegExp(`^Uninstalled (${PLUGIN_NAME_SRC})$`), replace: (_, name) => `已卸载 ${name}` },
  { re: new RegExp(`^Kept (${PLUGIN_NAME_SRC})$`), replace: (_, name) => `已保留 ${name}` },
  { re: new RegExp(`^(${PLUGIN_SLUG_SRC}) updated$`), replace: (_, name) => `${name} 已更新` },
];

export const ZH_PLACEHOLDER_MAP: Readonly<Record<string, string>> = {
  "Search installed": "搜索已安装插件",
  "Search plugins": "搜索插件",
  "owner/slug, directory, Git URL, or npm package": "owner/slug、本地目录、Git 仓库地址或 npm 包名",
  "Run a command, or leave empty for a blank terminal": "输入要运行的命令，或留空以启动空白终端",
  Prompt: "提示词",
  "Terminal prompt": "终端提示词",
  "Find in pane": "在当前窗格中查找",
  "Search...": "搜索…",
  "Search workspaces, files, and actions...": "搜索工作区、文件与操作…",
  "Search workspaces and actions...": "搜索工作区与操作…",
  "Search files...": "搜索文件…",
  "Search workspaces...": "搜索工作区…",
  "Search actions...": "搜索操作…",
};

/**
 * Exact map for Paseo's half-translated mixed Chinese+English chrome strings
 * (e.g., "添加 project", "设置 providers", "Workspace 不可用").
 * Strictly exact-matched so user-authored titles or host names are never touched.
 */
export const ZH_MIXED_EXACT_MAP: Readonly<Record<string, string>> = {
  "添加 project": "添加项目",
  "设置 providers": "设置提供方",
  "将手机连接到此 daemon": "将手机连接到此后台服务",
  "正在打开 project...": "正在打开项目…",
  "正在加载 workspace": "正在加载工作区",
  "更新你的 Host 以恢复此 workspace": "更新你的主机以恢复此工作区",
  "管理 Host": "管理主机",
  "Workspace 不可用": "工作区不可用",
  "Workspace 已归档": "工作区已归档",
  "正在恢复 workspace": "正在恢复工作区",
  "无法检查 workspace": "无法检查工作区",
  "Host 不可用": "主机不可用",
  "Host 已离线": "主机已离线",
};

const CJK_RE = /[\u4e00-\u9fff]/;
const ASCII_WORD_RE = /[A-Za-z]{2,}/;

/** Translate a UI chrome text node value to Chinese, preserving leading/trailing whitespace. */
export function translateUiString(raw: string, scope: ZhL10nScope = "chrome"): string | null {
  if (!raw || raw.length > 220) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 180) return null;
  if (!ASCII_WORD_RE.test(trimmed)) return null;
  // Skip URLs, paths, CLI flags, and identifiers with leading slashes
  if (/^(?:https?:\/\/|\/|~\/|\.\.?\/|--)/.test(trimmed)) return null;

  let translated: string | undefined = ZH_MIXED_EXACT_MAP[trimmed];
  if (!translated) {
    if (CJK_RE.test(trimmed)) return null;
    translated = ZH_UI_EXACT_MAP[trimmed];
    if (!translated) {
      for (const pat of ZH_SAFE_CHROME_PATTERNS) {
        const m = pat.re.exec(trimmed);
        if (m) {
          translated = pat.replace(...m);
          break;
        }
      }
    }
    if (!translated && scope === "settings") {
      for (const pat of ZH_SETTINGS_ENTITY_PATTERNS) {
        const m = pat.re.exec(trimmed);
        if (m) {
          translated = pat.replace(...m);
          break;
        }
      }
    }
  }
  if (!translated || translated === trimmed) return null;

  const lead = raw.slice(0, raw.indexOf(trimmed));
  const trail = raw.slice(raw.indexOf(trimmed) + trimmed.length);
  return `${lead}${translated}${trail}`;
}

/** Translate an input placeholder inside UI chrome to Chinese. */
export function translatePlaceholder(raw: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || CJK_RE.test(trimmed)) return null;
  return ZH_PLACEHOLDER_MAP[trimmed] ?? null;
}
