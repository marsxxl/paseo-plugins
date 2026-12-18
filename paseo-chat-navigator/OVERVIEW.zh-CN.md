# 对话导航与检索 (Chat Navigator & Search)

## 插件功能

对话导航与检索为 Paseo 补充右侧长对话大纲、置顶当前提问浮条、持久消息星标书签、跨所有 Provider 的本地历史全文秒搜以及长工具链折叠降噪能力。

- **对话大纲 (TOC) 与书签面板**：在右侧工作区/文件栏新增 `navigator` 面板，按提问回合（`#1`、`#2`…）列出每轮 Prompt、助手回复预览、工具调用数、异常标记与时间戳，支持关键词即时过滤、一键回到顶部/最新消息与快速收藏书签。
- **置顶当前提问浮条**：在桌面与 Web 端滚动浏览长篇助手回复时，顶部自动浮现当前回合 Prompt 摘要，支持一键回到该提问、上一轮/下一轮切换或打开大纲面板。
- **持久消息书签**：跨工作区收藏重点回合，支持编辑备注与标签、按当前对话或全部书签筛选、复制内容及直接跳转对应智能体。
- **跨 Provider 全文历史秒搜**：新增独立全局搜索页（`global-search`）、侧边栏入口、`/chat-search` 斜杠命令与 Command Center 快捷项，按需检索 Paseo、Claude Code、Codex 与 Antigravity 的本地会话记录，支持正则匹配、来源与角色筛选、高亮摘要、加书签与一键直达已关联会话。
- **长工具链折叠降噪**：可按需将已完成的读取、搜索或全部完成工具调用折叠为紧凑单行时间线，同时保持运行中、失败、待审批、进度计划及问答交互工具原样展示。

## 工作原理

- 客户端通过 Paseo SDK（`paseo.agents.ref(agentId).timeline`）增量订阅时间线事件，无周期性全量轮询，仅在首次加载、断线重连、轮次重置或手动刷新时拉取。
- 桌面与 Web 端滚动高亮和置顶浮条全部隔离在 `client/web.ts` 并受 `Platform.OS === "web"` 保护，移动端自动平滑降级。
- 服务端将书签以原子写入方式保存在 `~/.paseo/plugin-data/paseo-chat-navigator/bookmarks.json`，采用稳定回合锚点（`userMessageId` / `turnId` / 时间戳与文本指纹），若检测到文件损坏会自动备份为 `bookmarks.corrupt.<timestamp>.json`。
- 全局搜索在宿主守护进程上执行纯本地只读扫描，按最近修改时间优先遍历并读取头尾分片，配合有界内存缓存与空闲自动释放，保证检索响应流畅。

## 环境要求与设置

- **Paseo 版本**：需要 Paseo `>=0.21.0`，无需外部账号或额外二进制依赖。
- **设置项**：在 **设置 > 插件 > 对话导航与检索** 中可配置置顶提问浮条、顶部菜单按钮、工具链折叠模式、隐藏已完成思考过程、各 Provider 搜索开关、最大返回条数与界面语言。

## 数据访问与边界

- **本地只读文件**：Paseo 会话记录（`~/.paseo/agents/`）、Claude Code 日志（`~/.claude/projects/**/*.jsonl`）、Codex 日志（`~/.codex/sessions/**/*.jsonl` 与 `archived_sessions`）以及 Antigravity 日志（`~/.gemini/antigravity-cli/brain/*/.system_generated/logs/transcript*.jsonl`）。
- **本地写入**：仅写入本插件书签文件及 Paseo 主机级插件设置。
- **零外部网络请求**：所有检索与书签管理均完全在本机完成，进度计划类与问答类工具永不被折叠隐藏。
