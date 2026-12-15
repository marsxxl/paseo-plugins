/**
 * Offline, zero-DOM dictionary and safe parameterized templates for completing
 * untranslated English and half-translated mixed zh+en chrome strings in
 * Paseo 0.20.x–0.21.x's zh-CN desktop/web UI.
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
  Hub: "中枢",
  Plugins: "插件",
  Skills: "技能",
  Skill: "技能",
  Scripts: "脚本",
  Models: "模型",
  Model: "模型",
  "Model ID": "模型 ID",
  "Provider ID": "提供方 ID",
  "Pull requests": "拉取请求",
  "Pull request": "拉取请求",
  "Merge request": "合并请求",
  Subagent: "子智能体",
  Worktree: "工作树",
  Overview: "概览",
  Details: "详情",
  Scorecard: "评分卡",
  Settings: "设置",
  Docs: "文档",
  Logs: "日志",

  // Composer, thinking, modes, permissions & timeline chrome
  Thinking: "思考",
  "Thinking...": "思考中…",
  "Thinking…": "思考中…",
  Thought: "已思考",
  "Thinking mode": "思考模式",
  Off: "关闭",
  Minimal: "极低",
  Low: "低",
  Medium: "中",
  High: "高",
  Extra: "极高",
  "Extra high": "极高",
  "Extra High": "极高",
  XHigh: "极高",
  Max: "最高",
  Auto: "自动",
  Normal: "标准",
  Fast: "快速",
  Default: "默认",
  Speed: "速度",
  Steps: "步骤",
  Tokens: "Token",
  "Tool calls": "工具调用",
  Questions: "提问",
  Response: "回复",
  Session: "会话",
  Credits: "额度",
  Weekly: "每周",
  "Premium requests": "高级请求",
  Features: "功能",
  Mode: "模式",
  Plan: "计划",
  "Plan Mode": "计划模式",
  Build: "构建",
  Implement: "实现",
  "Auto mode": "自动模式",
  "Auto Accept": "自动接受",
  "Auto-accept": "自动接受",
  "Auto-review": "自动审查",
  "Accept File Edits": "自动接受文件编辑",
  "Full access": "完全访问",
  "Full Access": "完全访问",
  "Default Permissions": "默认权限",
  "Always Ask": "始终询问",
  Bypass: "跳过审批",
  "Allow once": "允许一次",
  "Allow always": "始终允许",
  "Always allow": "始终允许",
  "Allow All": "全部允许",
  Deny: "拒绝",
  Reject: "拒绝",
  Dismiss: "忽略",
  Done: "完成",
  Error: "错误",
  Auth: "认证",
  Immediately: "立即",
  "Whole turn": "整轮",
  Yes: "是",
  No: "否",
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
  base: "基准",
  "Unified diff": "统一视图",
  "Side-by-side diff": "分栏对比",

  // Provider thinking / mode / speed descriptions (from host & built-in providers)
  "No extra reasoning": "无额外推理",
  "Light reasoning": "轻量推理",
  "Faster reasoning": "快速推理",
  "Balanced reasoning": "均衡推理",
  "Deeper reasoning": "深度推理",
  "Very deep reasoning": "极深推理",
  "Extra-high reasoning": "超高强度推理",
  "Extreme reasoning": "极限强度推理",
  "Maximum reasoning": "最高强度推理",
  "Approve tool requests without asking.": "无需询问直接批准工具请求。",
  "Skip all permission prompts (use with caution)": "跳过所有权限提示（请谨慎使用）",
  "Prompts for permission the first time a tool is used": "首次使用工具时请求权限确认",
  "Automatically approves edit-focused tools without prompting": "无需提示自动批准编辑类工具",
  "Automatically approves ACP permission prompts.": "自动批准 ACP 权限提示。",
  "Automatically approves OpenCode tool permission prompts.": "自动批准 OpenCode 工具权限提示。",
  "Automatically approves all Copilot tool, path, and URL requests.":
    "自动批准所有 Copilot 工具、路径和 URL 请求。",
  "Uses a model classifier to review permission prompts automatically":
    "使用模型分类器自动审查权限提示",
  "Edit files and run commands with Codex's default approval flow.":
    "按 Codex 默认审批流程编辑文件与运行命令。",
  "Edit files, run commands, and access the network without additional prompts.":
    "无需额外提示即可编辑文件、运行命令与访问网络。",
  "Let Claude plan workflows for substantive tasks": "让 Claude 为复杂任务先规划工作流",
  "Plan mode for creating and executing multi-step plans": "用于制定与执行多步骤方案的计划模式",
  "Read-only planning mode that avoids file edits": "只读规划模式，避免修改文件",
  "Switch Codex into planning-only collaboration mode": "将 Codex 切换为仅规划协作模式",
  "Review the proposed plan before implementation starts.": "在开始实施前审查拟定方案。",
  "Analyze the codebase without executing tools or edits": "仅分析代码库，不执行工具或修改文件",
  "Allows edits and tool execution for implementation work": "允许修改文件与执行工具以完成实现",
  "Default agent mode for conversational interactions": "对话交互的默认智能体模式",
  "Choose processing speed. Faster tiers increase usage.":
    "选择响应速度，更快档位会增加额度消耗。",
  "Lower latency responses at higher token cost": "更低延迟响应，Token 消耗更高",
  "Slower processing, reduced usage": "更慢处理速度，降低额度消耗",
  "Cursor fast mode": "Cursor 快速模式",
  "Antigravity CLI on your host": "本机上的 Antigravity CLI",
  "Compact the current session": "压缩当前会话上下文",
  "Manually compact the session context": "手动压缩会话上下文",
  "Summarize conversation to prevent hitting the context limit": "总结对话以防触及上下文上限",
  "Toggle automatic context compaction": "切换自动上下文压缩",
  "Rewind tracked files to a previous user message": "将已跟踪文件回退到之前的用户消息",
  "Reply without starting a turn": "直接回复而不开启新回合",
  "Hand off from planning to implementation": "从规划阶段转入实现阶段",
  "Set, pause, resume, or clear the agent's goal": "设置、暂停、恢复或清除智能体目标",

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
  "Add script": "添加脚本",
  "Edit script": "编辑脚本",
  "Run script": "运行脚本",
  "Remove script": "移除脚本",
  "Delete script": "删除脚本",
  "Workspace actions": "工作区操作",
  "Host actions": "主机操作",
  "Plugin actions": "插件操作",
  "More actions": "更多操作",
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
  "Open files selected in the Explorer sidebar beside your work":
    "在当前工作区旁打开资源管理器中选中的文件",
  "Clicking a change in the Explorer sidebar or a chat": "点击资源管理器或对话中的更改",
  "Open diffs from Explorer and agent conversations beside your work":
    "在当前工作区旁打开资源管理器和对话中的差异对比",
  "Clicking a file in an agent chat": "点击对话中的文件",
  "Open file links and tool-call files beside the conversation":
    "在对话旁打开文件链接与工具调用文件",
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
  Diagnostic: "诊断",
  "Collect connection, daemon, provider, desktop, and log details":
    "收集连接、后台服务、提供方、桌面端与日志详情",
  "Running diagnostic...": "正在运行诊断…",
  "Copy diagnostic": "复制诊断信息",
  "Failed to copy diagnostic": "复制诊断信息失败",
  "Refresh diagnostic": "刷新诊断信息",
  "Refreshing diagnostic": "正在刷新诊断信息",
  "Active profile": "当前配置",
  "Resolved path": "解析路径",
  "Command source": "命令来源",
  "Configured command": "已配置命令",
  "Config root": "配置根目录",
  "Agent database": "智能体数据库",
  "Agent directory": "智能体目录",
  "Daemon PATH": "后台服务 PATH",
  "Daemon shell": "后台服务 Shell",
  "Launcher binary": "启动器程序",
  "Version command": "版本命令",
  "Version support": "版本支持",
  "PATH matches": "PATH 匹配",
  "Behind feature flag": "需开启实验特性",
  "Individual spend limit": "个人消费上限",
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
  "Saving…": "正在保存…",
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
  "owner/slug, directory, Git URL, or npm package":
    "owner/slug、本地目录、Git 仓库地址或 npm 包名",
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
  "Its settings are deleted. Its folder stays on disk.":
    "将删除其插件设置，本地源码文件夹会保留在磁盘上。",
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
  "Plugins are not sandboxed. Install only code you trust.":
    "插件无沙箱隔离，请仅安装你信任的代码。",
  "Plugins are not sandboxed. Installing also turns plugins on.":
    "插件无沙箱隔离，安装后同时会开启插件功能。",
  License: "许可证",
  Updated: "更新时间",
  "Open image": "查看图片",
  "This plugin is not installed or listed": "该插件未安装或未上架",

  // Paseo 0.21.2 Schedules & Host PR auto-archive controls (hardcoded English)
  "Archive on finish": "完成后归档",
  "Default mode": "默认模式",
  "Select mode": "选择模式",
  "No modes found": "未找到可用模式",
  "No modes are available for this model.": "当前模型暂无可用模式。",
  "Archive merged PR workspaces": "自动归档已合并 PR 的工作区",
  "Automatically archive clean Paseo workspaces after their pull request is merged":
    "在拉取请求合并后，自动归档无未提交更改的 Paseo 工作区",
  "Unable to update workspaces": "无法更新工作区设置",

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

/**
 * Exact translations strictly gated to Settings detail panes, native dialogs,
 * and app toasts (`scope === "settings"`). Includes local manifest English names
 * & descriptions for registry-compliant plugins whose root fields are English.
 */
export const ZH_SETTINGS_EXACT_MAP: Readonly<Record<string, string>> = {
  diagnostic: "诊断信息",

  // Paseo 0.21.x Settings: Plugin client-execution trust prompt & required-plugin controls (missing in zh-CN)
  Plugin: "插件",
  Allow: "允许",
  "Don't allow": "不允许",
  "Allow plugin in this app?": "允许在此应用中运行插件？",
  "This plugin runs unsandboxed code in Paseo and can reach your connected hosts. Only allow plugins you trust.":
    "此插件会在 Paseo 中运行无沙箱代码并可访问已连接的主机，请仅允许你信任的插件。",
  blocked: "已拦截",
  "Blocked on this device": "已在此设备上拦截",
  "This plugin runs on the host, but its app code is blocked here.":
    "此插件运行在主机上，但其客户端代码已在此设备上被拦截。",
  "App code for this plugin is blocked on this device.":
    "此插件的客户端代码已在此设备上被拦截。",
  "Allow on this device": "在此设备上允许",
  "Block on this device": "在此设备上拦截",
  required: "必需",
  Required: "必需",
  "Stop daemon if this plugin fails": "此插件失败时停止后台服务",

  // Local registry-compliant plugin manifests (Settings -> Plugins displays root English fields locally)
  "Chat Navigator & Search": "对话导航与检索",
  "Adds a right-side conversation TOC outline, sticky current prompt bar, persistent message bookmarks, fast cross-provider full-text chat search, and verbose tool-call compaction.":
    "提供右侧长对话大纲 TOC、置顶当前 Prompt 浮条、消息星标书签、跨所有 Provider 历史聊天全文秒搜与长工具链折叠降噪。",
  "Cindy UI (Sidebar & Model Picker)": "Cindy 风格界面（侧边栏与模型面板）",
  "Brings Cindy's minimal dual-state sidebar and unified model picker (48px provider rail, search, favorites, and absolute-tier EffortSlider) to Paseo, with permanent conversation deletion and an on-demand collapsible Archived section.":
    "将 Cindy 的极简双态侧边栏与统一模型参数面板（48px 来源栏、即时搜索、收藏参数副本与绝对档位色 EffortSlider）带入 Paseo，支持活跃与已归档对话右键永久删除、按需折叠归档列表，零轮询且可随时恢复原生模型按钮。",
  "Context Dashboard": "用量看板",
  "Real-time context window usage, token throughput, cache hit rate, activity heatmap, one-click manual /compact, and shareable usage receipts.":
    "实时监测上下文窗口占用率、输出速率、缓存命中率与活跃度热力图，支持光学浅水瓶可视化、一键手动 /compact 与 AI 用量账单小票分享。",
  "File & Chat Dock": "文件与效率工作台",
  "All-in-one chat productivity kit: side-panel file preview, drag-to-composer file pills, selection quote & translate, Markdown table export, image lightbox, click-to-copy inline code, and workspace auto-naming.":
    "融合右侧栏文件分屏预览、对话文件拖入引用、划词引用与即时翻译、原生表格导出、图片灯箱、行内代码单击复制与中文自动命名。",
  "Share as Image": "分享为图片",
  "Export conversations as crisp 2x PNG share cards or structured Markdown with instant live preview and path masking.":
    "将当前对话或选定回合一键导出为 2× 高清精美长图或结构化 Markdown，支持 0 延迟实时预览、多套卡片主题与敏感路径脱敏。",
  "Tasks Board": "任务看板",
  "Multi-lane Kanban Tasks Board for Paseo agents with live status counters, keyboard 1/2/3 instant permission approval, keyboard navigation, and a resizable details inspector.":
    "多泳道任务看板：支持待输入 / 运行中 / 待查看 / 已完成 / 已归档实时分组、键盘 1/2/3 极速权限审批（允许一次 / 始终允许 / 拒绝）、侧边栏计数徽章与可拖拽右侧详情面板。",
  "Theme Studio": "主题工坊",
  "18 curated light/dark Paseo themes (Ivory, Codex, Claude, Porcelain, TE, Liquid, Matcha, Nothing, and Rosé Pine) with per-theme lightweight materials, a visual 14-token palette editor with live preview, UI chrome skin, native Markdown typography presets, pointer focus-ring polish, and Chinese UI localization.":
    "内置 18 套精选主题（Ivory / Codex / Claude / Porcelain / TE 纸面仪器 / Liquid 液态冷玻 / Matcha 森系 / Nothing 黑红 / Rosé 暮樱）与 14 色调色工坊，支持主题专属轻量材质、悬浮窗口皮肤、增强选择器外观、原生 Markdown 排版、隐藏鼠标焦点框与界面中文补全。",
  "Work Progress": "工作进度条",
  "Tracks live agent plan steps and turn progress locally across the timeline, composer pill, and sidebar badge.":
    "实时追踪智能体当前轮次的计划步骤与执行进度，纯本地解析并在时间线、输入框上方与侧边栏清晰展示任务完成度。",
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
  { re: /^Updates · (\d+)$/, replace: (_, n) => `可更新 · ${n}` },
  { re: /^([\d,.kKmM]+) installs?$/, replace: (_, n) => `${n} 次安装` },
  { re: /^Pull request #(\d+)$/, replace: (_, n) => `拉取请求 #${n}` },
  { re: /^exit (-?\d+)$/, replace: (_, code) => `退出码 ${code}` },
  { re: /^PID (\d+)$/, replace: (_, pid) => `进程 PID ${pid}` },
  { re: /^Supervisor PID: (\d+)$/, replace: (_, pid) => `主管进程 PID：${pid}` },
  {
    re: /^Home: ((?:\/|~\/|[A-Za-z]:[\\/])[^\r\n]{1,140})$/,
    replace: (_, home) => `目录：${home}`,
  },
  {
    re: /^Worker updated to (v?\d+\.\d+[^\s]{0,32})$/,
    replace: (_, ver) => `工作进程已更新至 ${ver}`,
  },
  { re: /^(\d+) plugins updated$/, replace: (_, n) => `已更新 ${n} 个插件` },
  { re: /^Plugins are off on ([^\r\n]{1,48})$/, replace: (_, host) => `${host} 上已关闭插件` },
  { re: /^Runs with your access on ([^\r\n]{1,48})$/, replace: (_, host) => `将以你的权限运行于 ${host}` },
  {
    re: /^Failed to update the daemon: ([^\r\n]{1,160})$/,
    replace: (_, err) => `更新后台服务失败：${err}`,
  },
  {
    re: /^([^\r\n]{1,48}) did not come back online after updating\. Please verify the daemon restarted\.$/,
    replace: (_, name) => `${name} 更新后未能重新上线，请检查后台服务是否已重启。`,
  },
  {
    re: /^([^\r\n]{1,80}) is too large \(max (\d+(?:\.\d+)?\s*[KMGT]?i?B)\)$/,
    replace: (_, file, max) => `${file} 过大（最大 ${max}）`,
  },
];

// Anchored linear-time templates for mixed zh+en dynamic strings in Paseo 0.20.x zh-CN.
const ZH_MIXED_SAFE_PATTERNS: readonly UiPattern[] = [
  { re: /^(\d+) 个未 push 的 commit$/, replace: (_, n) => `${n} 个未推送的提交` },
  { re: /^Host 状态：([^\r\n]{1,48})$/, replace: (_, status) => `主机状态：${status}` },
  { re: /^在 ([^\r\n]{1,48}) 中打开 workspace$/, replace: (_, target) => `在 ${target} 中打开工作区` },
  { re: /^为 ([^\r\n]{1,64}) 新建 workspace$/, replace: (_, project) => `为 ${project} 新建工作区` },
  { re: /^([^\r\n]{1,48}) Provider 详情$/, replace: (_, name) => `${name} 提供方详情` },
  {
    re: /^无法加载 daemon 日志：([^\r\n]{1,180})$/,
    replace: (_, msg) => `无法加载后台服务日志：${msg}`,
  },
  {
    re: /^无法加载 ([^\r\n]{1,48}) commands$/,
    replace: (_, provider) => `无法加载 ${provider} 命令`,
  },
  {
    re: /^无法从 Host ([^\r\n]{1,48}) 加载 projects：([^\r\n]{1,160})$/,
    replace: (_, host, msg) => `无法从主机 ${host} 加载项目：${msg}`,
  },
  {
    re: /^这会关闭 (\d+) 个 Terminal。已关闭 Terminal 中任何正在运行的进程都会立即停止。$/,
    replace: (_, n) => `这会关闭 ${n} 个终端。已关闭终端中任何正在运行的进程都会立即停止。`,
  },
  {
    re: /^这会关闭 (\d+) 个 Terminal，并关闭 (\d+) 个标签。已关闭 Terminal 中任何正在运行的进程都会立即停止。$/,
    replace: (_, t, tabs) =>
      `这会关闭 ${t} 个终端，并关闭 ${tabs} 个标签。已关闭终端中任何正在运行的进程都会立即停止。`,
  },
  {
    re: /^这会归档 (\d+) 个 Agent，关闭 (\d+) 个 Terminal，并关闭 (\d+) 个标签。已关闭 Terminal 中任何正在运行的进程都会立即停止。$/,
    replace: (_, a, t, tabs) =>
      `这会归档 ${a} 个智能体，关闭 ${t} 个终端，并关闭 ${tabs} 个标签。已关闭终端中任何正在运行的进程都会立即停止。`,
  },
  // Paseo 0.21.3–0.21.4 archive toast & running-agent confirmation templates
  { re: /^已归档 (\d+) 个 Agent$/, replace: (_, n) => `已归档 ${n} 个智能体` },
  {
    re: /^将停止 (\d+) 个正在运行的 Agent（撤销无法恢复已停止的轮次）$/,
    replace: (_, n) => `将停止 ${n} 个正在运行的智能体（撤销无法恢复已停止的轮次）`,
  },
  { re: /^(\d+) 个正在运行的 Agent$/, replace: (_, n) => `${n} 个正在运行的智能体` },
  {
    re: /^这会归档 (\d+) 个 Agent，并关闭 (\d+) 个 Terminal。已关闭 Terminal 中任何正在运行的进程都会立即停止。$/,
    replace: (_, a, t) =>
      `这会归档 ${a} 个智能体，并关闭 ${t} 个终端。已关闭终端中任何正在运行的进程都会立即停止。`,
  },
  { re: /^这会归档 (\d+) 个 Agent，并关闭 (\d+) 个标签。$/, replace: (_, a, tabs) => `这会归档 ${a} 个智能体，并关闭 ${tabs} 个标签。` },
  { re: /^这会归档 (\d+) 个 Agent。$/, replace: (_, a) => `这会归档 ${a} 个智能体。` },
];

// Lowercase plugin slug, owner/slug, or @scope/pkg (never matches English sentences or file paths).
const PLUGIN_SLUG_SRC =
  "(?:@[a-z0-9][a-z0-9._-]{0,30}\\/[a-z0-9][a-z0-9._-]{0,40}|[a-z0-9][a-z0-9._-]{0,30}\\/[a-z0-9][a-z0-9._-]{0,40}|[a-z0-9][a-z0-9._-]{1,48})";
const SEMVER_SRC = "v?\\d+\\.\\d+(?:\\.\\d+)?(?:-[0-9A-Za-z.-]+)?";
// Plugin slug or short 1-3 word proper name (Title Case tokens only, rejects English sentences).
const PLUGIN_NAME_SRC = `(?:${PLUGIN_SLUG_SRC}|[A-Z][A-Za-z0-9._-]{1,24}(?: [A-Z][A-Za-z0-9._-]{1,24}){0,2})`;
// Short entity label for Settings confirmation modals/headers (<=3 short words, no sentence punctuation).
const SHORT_ENTITY_SRC = `(?:${PLUGIN_SLUG_SRC}|[A-Za-z0-9][A-Za-z0-9._-]{0,30}(?: [A-Za-z0-9][A-Za-z0-9._-]{0,20}){0,2})`;
// Guard entity-prefix patterns (`<entity> actions`, `<entity> script`) from half-translating English verb phrases.
const ENTITY_VERB_GUARD =
  "(?!(?:Run|Add|Edit|Open|New|Delete|Remove|Create|Show|Hide|More|All|No|View|Copy|Toggle|Select|Enable|Disable|Start|Stop|Restart|Manage|Configure|Custom)\\b)";

/**
 * Parameterized entity templates strictly gated to Settings detail panes,
 * native confirmation dialogs, and app status toasts (`scope === "settings"`).
 */
const ZH_SETTINGS_ENTITY_PATTERNS: readonly UiPattern[] = [
  { re: new RegExp(`^Logs: (${SHORT_ENTITY_SRC})$`), replace: (_, name) => `日志：${name}` },
  { re: new RegExp(`^Actions for (${SHORT_ENTITY_SRC})$`), replace: (_, name) => `${name} 的操作` },
  {
    re: new RegExp(`^${ENTITY_VERB_GUARD}(${SHORT_ENTITY_SRC}) actions$`),
    replace: (_, name) => `${name} 操作`,
  },
  {
    re: new RegExp(`^${ENTITY_VERB_GUARD}(${SHORT_ENTITY_SRC}) script$`),
    replace: (_, name) => `${name} 脚本`,
  },
  { re: new RegExp(`^Prompt (${SHORT_ENTITY_SRC})$`), replace: (_, name) => `向 ${name} 发消息` },
  { re: /^Remove "([^"\r\n]{1,48})"\?$/, replace: (_, name) => `移除「${name}」？` },
  { re: new RegExp(`^Remove (${SHORT_ENTITY_SRC})\\?$`), replace: (_, name) => `移除 ${name}？` },
  { re: new RegExp(`^Uninstall (${SHORT_ENTITY_SRC})\\?$`), replace: (_, name) => `卸载 ${name}？` },
  { re: new RegExp(`^Install (${SHORT_ENTITY_SRC})\\?$`), replace: (_, name) => `安装 ${name}？` },
  {
    re: new RegExp(`^Update (${PLUGIN_SLUG_SRC}|${SEMVER_SRC}|${SHORT_ENTITY_SRC})$`),
    replace: (_, name) => `更新 ${name}`,
  },
  { re: new RegExp(`^Installed (${PLUGIN_NAME_SRC})$`), replace: (_, name) => `已安装 ${name}` },
  { re: new RegExp(`^Reloaded (${PLUGIN_NAME_SRC})$`), replace: (_, name) => `已重载 ${name}` },
  { re: new RegExp(`^Enabled (${PLUGIN_NAME_SRC})$`), replace: (_, name) => `已启用 ${name}` },
  { re: new RegExp(`^Disabled (${PLUGIN_NAME_SRC})$`), replace: (_, name) => `已禁用 ${name}` },
  { re: new RegExp(`^Uninstalled (${PLUGIN_NAME_SRC})$`), replace: (_, name) => `已卸载 ${name}` },
  { re: new RegExp(`^Kept (${PLUGIN_NAME_SRC})$`), replace: (_, name) => `已保留 ${name}` },
  { re: new RegExp(`^(${PLUGIN_SLUG_SRC}) updated$`), replace: (_, name) => `${name} 已更新` },
  { re: /^(\d+) of (\d+)$/, replace: (_, step, total) => `第 ${step} / ${total} 项` },
  {
    re: new RegExp(`^Allowed (${PLUGIN_NAME_SRC}) on this device$`),
    replace: (_, name) => `已在此设备上允许 ${name}`,
  },
  {
    re: new RegExp(`^Blocked (${PLUGIN_NAME_SRC}) on this device$`),
    replace: (_, name) => `已在此设备上拦截 ${name}`,
  },
  {
    re: new RegExp(`^Marked (${PLUGIN_NAME_SRC}) as required$`),
    replace: (_, name) => `已将 ${name} 设为必需`,
  },
  {
    re: new RegExp(`^(${PLUGIN_NAME_SRC}) is no longer required$`),
    replace: (_, name) => `${name} 已取消必需标记`,
  },
];

export const ZH_PLACEHOLDER_MAP: Readonly<Record<string, string>> = {
  "Search installed": "搜索已安装插件",
  "Search plugins": "搜索插件",
  "owner/slug, directory, Git URL, or npm package":
    "owner/slug、本地目录、Git 仓库地址或 npm 包名",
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

  // Mixed zh+en placeholders from Paseo 0.20.x native zh-CN pack
  "搜索 Hosts...": "搜索主机…",
  "搜索 issues 和 PRs...": "搜索 Issue 和 PR…",
  "搜索 issues 和 MRs...": "搜索 Issue 和 MR…",
  "搜索 worktree": "搜索工作树",
  "搜索 providers": "搜索提供方",
  "我的 Host": "我的主机",
  "选择一个 Provider": "选择一个提供方",
  "先写一段摘要，并包含 Test plan 部分": "先写一段摘要，并包含测试计划部分",
};

/**
 * Exact map for Paseo 0.20.x's half-translated mixed Chinese+English chrome strings
 * (e.g., "添加 project", "设置 providers", "Workspace 不可用", "未 commit 的变更").
 * Strictly exact-matched so user-authored titles or host names are never touched.
 */
export const ZH_MIXED_EXACT_MAP: Readonly<Record<string, string>> = {
  // Route recovery / startup / common
  "添加 project": "添加项目",
  "设置 providers": "设置提供方",
  "将手机连接到此 daemon": "将手机连接到此后台服务",
  "正在打开 project...": "正在打开项目…",
  "正在加载 workspace": "正在加载工作区",
  "更新你的 Host 以恢复此 workspace": "更新你的主机以恢复此工作区",
  "更新你的 Host 以取消归档此 workspace": "更新你的主机以取消归档此工作区",
  "管理 Host": "管理主机",
  "Workspace 不可用": "工作区不可用",
  "Workspace 已归档": "工作区已归档",
  "正在恢复 workspace": "正在恢复工作区",
  "无法检查 workspace": "无法检查工作区",
  "Host 不可用": "主机不可用",
  "Host 已离线": "主机已离线",
  "Host 离线": "主机离线",
  "Host 未连接": "主机未连接",
  "Host 未找到": "未找到主机",
  "Host 必填": "主机必填",
  "Host 没有响应。": "主机没有响应。",
  "没有 Host": "没有主机",
  "未选择 Host": "未选择主机",
  "选中的 Host": "选中的主机",
  "切换 Host": "切换主机",
  "重命名 Host": "重命名主机",
  "移除 Host": "移除主机",
  "无法移除 Host": "无法移除主机",
  "已连接的 Host": "已连接的主机",
  "下载 Host 不可用。": "下载主机不可用。",
  "Daemon 不可用": "后台服务不可用",
  "Daemon client 不可用": "后台服务客户端不可用",
  "Daemon client 已断开连接": "后台服务客户端已断开连接",
  "正在停止本地 daemon。": "正在停止本地后台服务。",
  "正在加载 daemon 日志...": "正在加载后台服务日志…",
  "没有可用的 daemon 日志。": "没有可用的后台服务日志。",
  "Daemon 状态": "后台服务状态",
  "Daemon 日志": "后台服务日志",
  "启用内置 daemon": "启用内置后台服务",
  "管理内置 daemon": "管理内置后台服务",
  "暂停内置 daemon": "暂停内置后台服务",
  "让 Paseo 启动和停止内置 daemon": "让 Paseo 启动和停止内置后台服务",
  "这里只显示内置桌面 daemon": "这里只显示内置桌面后台服务",
  "退出后保持 daemon 运行": "退出后保持后台服务运行",
  "退出 Paseo 后 daemon 会继续运行": "退出 Paseo 后后台服务会继续运行",
  "打开 daemon 高级设置": "打开后台服务高级设置",
  "无法加载桌面 daemon 状态。": "无法加载桌面后台服务状态。",
  "无法更新内置 daemon 管理设置。": "无法更新内置后台服务管理设置。",
  "内置 daemon 管理已暂停，但 Paseo 无法停止 daemon。":
    "内置后台服务管理已暂停，但 Paseo 无法停止它。",
  "这会立即停止内置 daemon。连接到内置 daemon 的运行中 agents 和 terminals 会被停止。":
    "这会立即停止内置后台服务。连接中的运行中智能体与终端将被停止。",
  "内置 daemon 已启动，但 Paseo 无法保存 localhost 连接。请关闭后重新开启 daemon 管理，或手动添加 localhost。":
    "内置后台服务已启动，但 Paseo 无法保存 localhost 连接。请关闭后重新开启管理开关，或手动添加 localhost。",
  "App 和 daemon 版本不匹配。请将两者更新到相同版本，以获得最佳体验。":
    "应用与后台服务版本不匹配，请将两者更新到相同版本以获得最佳体验。",
  "无法安装 desktop app 更新。": "无法安装桌面端更新。",
  "升级 app 会停止正在运行的 agents，并关闭 terminal 会话。":
    "升级应用会停止正在运行的智能体，并关闭终端会话。",
  "通知未送达。请检查 System Settings > Notifications。":
    "通知未送达，请检查「系统设置 > 通知」。",
  "重启 Daemon": "重启后台服务",
  "重启 Daemon 进程。应用会自动重新连接": "重启后台服务进程，应用会自动重新连接",
  "这会重启 Daemon。其上运行的 Agent 会继续运行；应用会自动重新连接。":
    "这会重启后台服务。其上运行的智能体会继续运行，应用会自动重新连接。",
  "这个 Host 尚未连接。请等待它上线后再重启。": "此主机尚未连接，请等待其上线后再重启。",
  "这个 Host 已离线。Paseo 会自动重连，请等它恢复在线后再重启。":
    "此主机已离线。Paseo 会自动重连，请等其恢复在线后再重启。",
  "发送重启请求失败。Paseo 会自动重连，请在 Host 显示在线后重试。":
    "发送重启请求失败。Paseo 会自动重连，请在主机显示在线后重试。",
  "此 Daemon 由 Paseo Desktop 管理。请在 Host 上更新 Paseo Desktop。":
    "此后台服务由 Paseo 桌面端管理，请在主机上更新 Paseo 桌面端。",
  "从此设备移除这个 Host 及其已保存连接": "从此设备移除此主机及其已保存连接",
  "从此设备移除 localhost，并停止内置 Daemon": "从此设备移除 localhost，并停止内置后台服务",
  "移除 localhost 连接并停止 Daemon？": "移除 localhost 连接并停止后台服务？",
  "这会移除 localhost 连接、关闭内置 Daemon 管理，并停止托管 Daemon。远程 Host 会保持连接。":
    "这会移除 localhost 连接、关闭内置后台服务管理并停止托管服务，远程主机保持连接。",

  // Pairing & Relay
  "加密 relay 连接。": "加密中继连接。",
  "Relay 未启用。启用 relay 后才能配对设备。": "中继未启用，请先启用中继再配对设备。",
  "无法配对 host": "无法配对主机",
  "粘贴来自 server 的配对链接。": "粘贴来自服务端的配对链接。",
  "连接超时。请检查 host/port 和网络。": "连接超时，请检查主机/端口和网络。",
  "未找到 host。请检查主机名后重试。": "未找到主机，请检查主机名后重试。",
  "Host 不可达。请检查网络和防火墙。": "主机不可达，请检查网络和防火墙。",
  "连接被拒绝。server 是否正在此地址运行？": "连接被拒绝，服务端是否正在此地址运行？",
  "无法连接。请检查 host/port，并确认 daemon 可达。":
    "无法连接，请检查主机/端口并确认后台服务可达。",
  "允许相机访问，以扫描 daemon 提供的配对二维码。":
    "允许相机访问，以扫描后台服务提供的配对二维码。",
  "TLS 错误。只有 daemon 前方有 TLS terminator 时，直接连接才使用 SSL。":
    "TLS 错误。仅当后台服务前方部署了 TLS 终止代理时，直连才使用 SSL。",

  // Composer, attachments, autocomplete & voice
  "添加 issue 或 PR": "添加 Issue 或 PR",
  "添加 issue 或 MR": "添加 Issue 或 MR",
  "附加 issue 或 PR": "附加 Issue 或 PR",
  "附加 issue 或 MR": "附加 Issue 或 MR",
  "打开 review 附件": "打开评审附件",
  "移除 review 附件": "移除评审附件",
  "添加 review 评论": "添加评审评论",
  "编辑 review 评论": "编辑评审评论",
  "删除 review 评论": "删除评审评论",
  "取消 review 评论": "取消评审评论",
  "保存 review 评论": "保存评审评论",
  "Review 评论": "评审评论",
  "初始 prompt 必填": "初始提示词必填",
  "没有 prompt 预览": "没有提示词预览",
  "Composer 状态必填": "输入框状态必填",
  "Workspace setup composer 状态必填": "工作区初始化输入框状态必填",
  "正在搜索 workspace...": "正在搜索工作区…",
  "正在加载 commands...": "正在加载命令…",
  "没有找到 commands": "没有找到命令",
  "无法加载 commands": "无法加载命令",
  "静音 realtime voice": "静音实时语音",
  "取消静音 realtime voice": "取消静音实时语音",
  "停止 realtime voice 并中断 turn": "停止实时语音并中断当前回合",
  "1 个 subagent": "1 个子智能体",
  "分离 subagent": "分离子智能体",
  "归档 subagent": "归档子智能体",
  "归档已完成的 subagent": "归档已完成的子智能体",

  // Agent availability & session import
  "请在设置中添加 Host，或打开已配置 server 上的 Agent 后继续。":
    "请在设置中添加主机，或打开已配置服务端上的智能体后继续。",
  "Host 在线后将显示此 Agent。": "主机在线后将显示此智能体。",
  "Host 可访问后将再次显示此 Agent。": "主机可访问后将再次显示此智能体。",
  "此 workspace": "此工作区",
  "连接到 Host 以导入会话": "连接到主机以导入会话",
  "更新 Host 以导入会话。": "更新主机以导入会话。",
  "没有已启用的可导入 Provider。": "没有已启用的可导入提供方。",
  "重新加载 Agent 以更新 skills、MCPs 或登录状态。":
    "重新加载智能体以更新技能、MCP 或登录状态。",
  "已归档 Agent": "已归档智能体",
  "此 Agent 已归档": "此智能体已归档",
  "停止 Agent": "停止智能体",
  "归档正在运行的 Agent？": "归档正在运行的智能体？",
  "此 Agent 仍在运行。归档会停止该 Agent 并关闭标签。":
    "此智能体仍在运行，归档会停止该智能体并关闭标签页。",
  "正在重新加载 Agent...": "正在重新加载智能体…",
  "已重新加载 Agent": "已重新加载智能体",
  "重新加载 Agent 失败": "重新加载智能体失败",
  "关闭 Agent 失败": "关闭智能体失败",
  "已重新加载 Agent，但提供方的历史记录与此对话不一致，因此未同步":
    "已重新加载智能体，但提供方的历史记录与此对话不一致，因此未同步",

  // Workspace, project, worktree, terminal & scripts
  "新建 workspace": "新建工作区",
  "创建 workspace": "创建工作区",
  "重命名 workspace": "重命名工作区",
  "隐藏 workspace？": "隐藏工作区？",
  "隐藏 workspace 失败": "隐藏工作区失败",
  "打开 workspace 失败": "打开工作区失败",
  "跳转到 workspace": "跳转到工作区",
  "下一个 workspace": "下一个工作区",
  "上一个 workspace": "上一个工作区",
  "Workspace 操作": "工作区操作",
  "Workspace 操作，有服务异常": "工作区操作（有服务异常）",
  "Workspace 标签": "工作区标签",
  "Workspace 路径": "工作区路径",
  "Workspace 路径不可用": "工作区路径不可用",
  "Workspace 路径尚不可用": "工作区路径尚不可用",
  "复制 workspace 路径": "复制工作区路径",
  "Workspace 目录未找到": "未找到工作区目录",
  "未找到 workspace 目录。": "未找到工作区目录。",
  "部分 workspace 移除失败": "部分工作区移除失败",
  "正在 setup workspace...": "正在初始化工作区…",
  "没有待处理的 workspace setup": "没有待处理的工作区初始化",
  "此 workspace 没有运行 setup 命令。": "此工作区没有运行初始化命令。",
  "此 workspace 没有运行 setup 命令": "此工作区没有运行初始化命令",
  "打开 Agent features": "打开智能体功能",
  "Workspace setup 日志": "工作区初始化日志",
  "Setup 已完成": "初始化已完成",
  "Setup 失败": "初始化失败",
  "正在等待 setup 输出": "正在等待初始化输出",
  "显示 setup": "显示初始化",
  "最近 workspace": "最近工作区",
  "暂无最近 workspace": "暂无最近工作区",
  "切换最近 workspace": "切换最近工作区",
  "反向切换最近 workspace": "反向切换最近工作区",
  "在 Electron 中打开此 workspace 以使用内置浏览器。":
    "在桌面端中打开此工作区以使用内置浏览器。",
  "正在准备 workspace，Terminal 准备好后会打开...": "正在准备工作区，终端就绪后将自动打开…",
  "新建 Terminal": "新建终端",
  "重命名 Terminal": "重命名终端",
  "关闭 Terminal？": "关闭终端？",
  "此 Terminal 中任何正在运行的进程都会立即停止。": "此终端中任何正在运行的进程都会立即停止。",
  "复制 Terminal ID": "复制终端 ID",
  "正在准备 Terminal...": "正在准备终端…",
  "正在准备 Terminal 标签": "正在准备终端标签",
  "无法订阅 Terminal": "无法订阅终端",
  "新建 worktree": "新建工作树",
  "已有 worktree": "已有工作树",
  "在 worktree 中": "在工作树中",
  "选择要工作的 worktree": "选择要使用的工作树",
  "没有匹配的 worktree。": "没有匹配的工作树。",
  "创建 worktree 失败": "创建工作树失败",
  "设置 worktree scripts": "设置工作树脚本",
  "添加 setup 命令，让新的 worktree 自动安装依赖并完成准备。":
    "添加初始化命令，让新工作树自动安装依赖并完成准备。",
  "Worktree 生命周期 hooks": "工作树生命周期钩子",
  "为此 Project 创建或清理 worktree 时运行的命令": "为此项目创建或清理工作树时运行的命令",
  "Worktree setup 命令": "工作树初始化命令",
  "Worktree teardown 命令": "工作树清理命令",
  "Project 操作": "项目操作",
  "打开 project 设置": "打开项目设置",
  "移除 project": "移除项目",
  "移除 project？": "移除项目？",
  "从 Paseo 移除此 project，不会删除磁盘上的文件": "从 Paseo 移除此项目，不会删除磁盘上的文件",
  "打开 project 失败": "打开项目失败",
  "更新 host 以移除 projects。": "更新主机以移除项目。",
  "还没有 projects": "还没有项目",
  "添加 project 以开始": "添加项目以开始",
  "编辑 Project": "编辑项目",
  "Project 名称": "项目名称",
  "Project 已更新": "项目已更新",
  "Project 已保存": "项目已保存",
  "返回 Projects": "返回项目列表",
  "此项目无法在这个 Host 上编辑。": "此项目无法在此主机上编辑。",
  "这个 Host 没有这个 Project": "此主机没有该项目",
  "所选 Host 没有这个 Project 的记录。": "所选主机没有该项目的记录。",
  "还没有 scripts。": "还没有脚本。",
  "打开 script 菜单": "打开脚本菜单",
  "这个 script": "此脚本",
  "Script 命令": "脚本命令",
  "Script 名称": "脚本名称",
  "添加 script": "添加脚本",
  "新建 script": "新建脚本",
  "未命名 script": "未命名脚本",
  "移除 script？": "移除脚本？",
  "可从此 Project 中任意 Agent 启动的长期服务和一次性命令":
    "可从此项目中任意智能体启动的长期服务和一次性命令",
  "注入到 Paseo 用来生成元数据的 AI prompts 中的 Project 专属指令，可用于强制执行团队约定，例如分支命名、提交风格或 PR 格式":
    "注入到 Paseo 元数据生成提示词中的项目专属指令，用于统一分支命名、提交风格或 PR 格式等约定",

  // Git / Diff / PR / Branch switcher
  "正在 commit...": "正在提交…",
  "已 commit": "已提交",
  "未 commit": "未提交",
  "Commit 失败": "提交失败",
  "未 commit 的变更": "未提交的变更",
  "查看未 commit 的变更": "查看未提交的变更",
  "查看已 commit 的变更": "查看已提交的变更",
  "正在 pull...": "正在拉取…",
  "已 pull": "已拉取",
  "Pull 失败": "拉取失败",
  "正在 push...": "正在推送…",
  "已 push": "已推送",
  "Push 失败": "推送失败",
  "Pull 并 push": "拉取并推送",
  "正在 pull 并 push...": "正在拉取并推送…",
  "已 pull 并 push": "已拉取并推送",
  "Pull 并 push 失败": "拉取并推送失败",
  "本地 merge": "本地合并",
  "正在 merge...": "正在合并…",
  "已 merge": "已合并",
  "Merge 失败": "合并失败",
  "从 base merge 失败": "从基准分支合并失败",
  "正在 merge PR...": "正在合并 PR…",
  "PR 已 merge": "PR 已合并",
  "Merge PR 失败": "合并 PR 失败",
  "正在 merge MR...": "正在合并 MR…",
  "MR 已 merge": "MR 已合并",
  "正在启用 auto-merge...": "正在启用自动合并…",
  "Auto-merge 已启用": "自动合并已启用",
  "正在禁用 auto-merge...": "正在禁用自动合并…",
  "Auto-merge 已禁用": "自动合并已禁用",
  "启用 auto-merge 失败": "启用自动合并失败",
  "禁用 auto-merge 失败": "禁用自动合并失败",
  "Auto-merge 已启用，但此账号无法禁用": "自动合并已启用，但此账号无法禁用",
  "此处无法 pull，因为此分支尚未连接到 remote": "无法拉取：此分支尚未关联远程分支",
  "无法 pull，因为此分支已是最新": "无法拉取：此分支已是最新",
  "有本地变更时无法 pull，请先 commit 或 stash": "有本地变更时无法拉取，请先提交或暂存",
  "此处无法 push，因为此分支尚未连接到 remote": "无法推送：此分支尚未关联远程分支",
  "无法 push，因为没有新的内容可发送": "无法推送：没有新提交可发送",
  "暂时无法 push，因为需要先拉取更新的变更": "暂时无法推送，请先拉取远程更新",
  "无法 push，因为此分支跟踪的分支已不存在": "无法推送：上游跟踪分支已不存在",
  "此处无法 pull 并 push，因为此分支尚未连接到 remote": "无法拉取并推送：此分支尚未关联远程分支",
  "有本地变更时无法 pull 并 push，请先 commit 或 stash":
    "有本地变更时无法拉取并推送，请先提交或暂存",
  "无法 pull 并 push，因为此分支已同步": "无法拉取并推送：此分支已同步",
  "无法 pull 并 push，因为没有需要先 pull 的传入变更": "无法拉取并推送：没有需要先拉取的更新",
  "无法 pull 并 push，因为 pull 之后没有新的内容可发送":
    "无法拉取并推送：拉取后没有新提交可发送",
  "无法创建 PR，因为此分支还没有新的 commit": "无法创建 PR：此分支还没有新提交",
  "无法 merge，因为无法确定 base branch": "无法合并：无法确定基准分支",
  "有本地变更时无法 merge，请先 commit 或 stash": "有本地变更时无法合并，请先提交或暂存",
  "无法 merge，因为此分支没有可 merge 的新内容": "无法合并：此分支没有可合并的新内容",
  "无法更新，因为无法确定 base branch": "无法更新：无法确定基准分支",
  "有本地变更时无法更新，请先 commit 或 stash": "有本地变更时无法更新，请先提交或暂存",
  "此处无法归档，因为此 workspace 不是作为 Paseo worktree 创建的":
    "此处无法归档：该工作区不是作为 Paseo 工作树创建的",
  "当前无法 merge PR，因为 GitHub 未连接": "无法合并 PR：GitHub 未连接",
  "无法 merge PR，因为还没有 pull request": "无法合并 PR：尚未创建拉取请求",
  "无法 merge PR，因为 pull request 仍是 draft": "无法合并 PR：拉取请求仍为草稿",
  "无法 merge PR，因为 pull request 已 merge": "无法合并 PR：拉取请求已合并",
  "无法 merge PR，因为 pull request 已关闭": "无法合并 PR：拉取请求已关闭",
  "无法 merge PR，因为 pull request 存在冲突": "无法合并 PR：拉取请求存在冲突",
  "此处无法 merge PR，因为此 repository 使用 merge queue":
    "无法在此合并 PR：该仓库启用了合并队列",
  "正在检查 repository...": "正在检查仓库…",
  "不是 git repository": "不是 Git 仓库",
  "无法加载 Pull Request 状态": "无法加载拉取请求状态",
  "无法加载 Pull Request 活动": "无法加载拉取请求活动",
  "你有未 commit 的变更。切换分支前要先 stash 吗？": "你有未提交的变更，切换分支前要先暂存吗？",
  "Stash 并切换": "暂存并切换",
  "Stash 变更失败": "暂存变更失败",

  // Providers, Agent Profiles, Tools & Skills settings
  "选择 provider": "选择提供方",
  "选择 Agent Provider": "选择智能体提供方",
  "选择 thinking 选项": "选择思考强度",
  "添加 provider": "添加提供方",
  "添加 Provider": "添加提供方",
  "未找到 providers": "未找到提供方",
  "无法安装 provider": "无法安装提供方",
  "无法添加 Provider": "无法添加提供方",
  "无法更新 Provider": "无法更新提供方",
  "所选 provider 没有可用模型": "所选提供方没有可用模型",
  "所选 Host 上没有可用的 provider": "所选主机上没有可用的提供方",
  "此 Host 上没有可用的 Provider": "此主机上没有可用的提供方",
  "此 Host 上没有这个 Provider": "此主机上没有该提供方",
  "此 Provider 没有可选择的 Model": "此提供方没有可选模型",
  "此 Provider 没有可选择的 Mode": "此提供方没有可选模式",
  "此 Model 没有 Thinking 级别": "此模型没有思考强度级别",
  "返回 Provider 列表": "返回提供方列表",
  "Provider 状态": "提供方状态",
  "连接到这个 Host 以查看 Providers": "连接到此主机以查看提供方",
  "从 config.json 中删除此 Provider": "从 config.json 中删除此提供方",
  "连接到这个 Host 以管理编排": "连接到此主机以管理编排",
  "连接到这个 Host 以管理 Agent": "连接到此主机以管理智能体",
  "连接到这个 Host 以管理 Workspace": "连接到此主机以管理工作区",
  "连接到这个 Host 以管理 Agent 配置": "连接到此主机以管理智能体配置",
  "此 Host 运行的 Daemon 尚不支持 Agent 配置": "此主机的后台服务尚不支持智能体配置",
  "还没有配置。添加一个以便使用保存的 Provider 和 Model 启动 Agent。":
    "还没有配置，添加一个即可使用保存的提供方和模型快速启动智能体。",
  "更新此 Host 以单独配置各个工具组": "更新此主机以单独配置各个工具组",
  "监控 Pull Request 和 Merge Request 的更新": "监控拉取请求与合并请求的更新",
  "为所有 Agent 添加 system prompt": "为所有智能体添加系统提示词",
  "追加 system prompt": "追加系统提示词",
  "编排 skills": "编排技能",
  "全部 skills": "全部技能",
  "内置 skills": "内置技能",
  "选择 skills": "选择技能",
  "添加 skill": "添加技能",
  "更新 skill": "更新技能",
  "删除 skill": "删除技能",
  "此版本未内置 skills。": "此版本未内置技能。",
  "保持安装所有内置 skills，包括以后新增的。": "保持安装所有内置技能（含后续新增）。",
  "无法检查编排 skills 状态。": "无法检查编排技能状态。",
  "无法更新编排 skills。": "无法更新编排技能。",
  "无法卸载编排 skills。": "无法卸载编排技能。",
  "无法保存编排 skills 的选择。": "无法保存编排技能的选择。",
  "无法保存你的 skills 选择。": "无法保存你的技能选择。",
  "更新 Paseo skills？": "更新 Paseo 技能？",
  "卸载 Paseo skills？": "卸载 Paseo 技能？",
  "移除取消勾选的 skills？": "移除取消勾选的技能？",
  "会从 ~/.agents、~/.claude、~/.codex、~/.gemini/config 移除所有 Paseo 编排 skills。":
    "会从 ~/.agents、~/.claude、~/.codex、~/.gemini/config 移除所有 Paseo 编排技能。",
};

const CJK_RE = /[\u4e00-\u9fff]/;
const ASCII_WORD_RE = /[A-Za-z]{2,}/;
const PROMPT_PLACEHOLDER_RE = /^Prompt ([^\r\n]{1,48})$/;
const hasOwn = Object.prototype.hasOwnProperty;

function lookupExact(map: Readonly<Record<string, string>>, key: string): string | undefined {
  return hasOwn.call(map, key) ? map[key] : undefined;
}

/** Translate a UI chrome text node value to Chinese, preserving leading/trailing whitespace. */
export function translateUiString(raw: string, scope: ZhL10nScope = "chrome"): string | null {
  if (!raw || raw.length > 320) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 280) return null;
  if (!ASCII_WORD_RE.test(trimmed)) return null;
  // Skip URLs, paths, CLI flags, and identifiers with leading slashes
  if (/^(?:https?:\/\/|\/|~\/|\.\.?\/|--)/.test(trimmed)) return null;

  let translated: string | undefined = lookupExact(ZH_MIXED_EXACT_MAP, trimmed);
  if (!translated) {
    if (CJK_RE.test(trimmed)) {
      for (const pat of ZH_MIXED_SAFE_PATTERNS) {
        const m = pat.re.exec(trimmed);
        if (m) {
          translated = pat.replace(...m);
          break;
        }
      }
    } else {
      translated =
        (scope === "settings" ? lookupExact(ZH_SETTINGS_EXACT_MAP, trimmed) : undefined) ??
        lookupExact(ZH_UI_EXACT_MAP, trimmed);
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
  }
  if (!translated || translated === trimmed) return null;

  const lead = raw.slice(0, raw.indexOf(trimmed));
  const trail = raw.slice(raw.indexOf(trimmed) + trimmed.length);
  return `${lead}${translated}${trail}`;
}

/** Translate an input placeholder inside UI chrome to Chinese. */
export function translatePlaceholder(raw: string): string | null {
  if (!raw || raw.length > 240) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const exact = lookupExact(ZH_PLACEHOLDER_MAP, trimmed);
  if (exact) return exact;
  if (CJK_RE.test(trimmed)) return null;
  const promptMatch = PROMPT_PLACEHOLDER_RE.exec(trimmed);
  if (promptMatch?.[1]) {
    return `向 ${promptMatch[1]} 发消息`;
  }
  return null;
}
