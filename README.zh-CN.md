# marsxxl/paseo-plugins

[English](./README.md) | **简体中文**

一套面向 [Paseo](https://paseo.sh) 的 8 款轻量化效率增强插件合集（Monorepo），涵盖精选主题工坊、Cindy 极简侧边栏与统一模型面板、多泳道任务看板、实时上下文用量与账单小票、长对话大纲与跨 Provider 全文秒搜、右侧文件分屏预览、2× 高清对话分享长图与实时步骤进度条。

- **轻量化与本地优先**：纯 UI 类插件（`Theme Studio`、`Work Progress`）采用零服务端进程架构；所有缓存有界、重型模块按需懒加载。
- **账号安全优先**：零外部遥测，严禁探测 Antigravity 额度接口、严禁后台自动调用或自动替人审批 Antigravity 权限。
- **按需单装**：基于 Paseo 原生 GitHub 子目录安装语法，无需克隆整个仓库即可单独安装与更新任意一款插件。

---

## 插件总览

| 图标 | 插件 | 架构 | 最低 Paseo 版本 | 核心特性 |
| :---: | --- | :---: | :---: | --- |
| <img src="./paseo-theme-studio/assets/icon.png" width="40" alt="主题工坊" /> | **[主题工坊](./paseo-theme-studio/OVERVIEW.md)**<br/>`paseo-theme-studio` | 纯客户端 | `>=0.20.0` | 内置 18 套精选明暗主题（Ivory / Codex / Claude / Porcelain / TE 纸面仪器 / Liquid 液态冷玻 / Matcha 森系 / Nothing 黑红 / Rosé 暮樱）、主题专属轻量材质、14 色可视化调色工坊、原生 Markdown 排版与界面中文补全。 |
| <img src="./paseo-cindy-ui/assets/icon.png" width="40" alt="Cindy 风格界面" /> | **[Cindy 风格界面](./paseo-cindy-ui/OVERVIEW.md)**<br/>`paseo-cindy-ui` | 客户端 + 服务端 | `>=0.20.0` | 极简双态侧边栏与统一模型参数面板（48px 来源栏、即时搜索、收藏参数副本、绝对档位色 `EffortSlider`），支持可折叠归档列表与对话右键永久删除。 |
| <img src="./paseo-tasks-board/assets/icon.png" width="40" alt="任务看板" /> | **[任务看板](./paseo-tasks-board/OVERVIEW.md)**<br/>`paseo-tasks-board` | 客户端 + 服务端 | `>=0.20.0` | 多泳道任务看板（待输入 / 运行中 / 待查看 / 已完成 / 已归档）、键盘 `1`/`2`/`3` 极速权限审批、侧边栏实时计数徽章与可拖拽右侧详情面板。 |
| <img src="./paseo-context-dashboard/assets/icon.png" width="40" alt="用量看板" /> | **[用量看板](./paseo-context-dashboard/OVERVIEW.md)**<br/>`paseo-context-dashboard` | 客户端 + 服务端 | `>=0.20.0` | 上下文光学浅水瓶、输出速率（`tok/s`）、缓存命中率、48 周活跃热力图、一键手动 `/compact` 与可分享的 AI 用量账单小票。 |
| <img src="./paseo-chat-navigator/assets/icon.png" width="40" alt="对话导航与检索" /> | **[对话导航与检索](./paseo-chat-navigator/OVERVIEW.md)**<br/>`paseo-chat-navigator` | 客户端 + 服务端 | `>=0.20.0` | 右侧长对话大纲 TOC、置顶当前 Prompt 浮条、持久化星标书签、跨 Provider 历史聊天全文秒搜与长工具链折叠降噪。 |
| <img src="./paseo-file-dock/assets/icon.png" width="40" alt="文件与效率工作台" /> | **[文件与效率工作台](./paseo-file-dock/OVERVIEW.md)**<br/>`paseo-file-dock` | 客户端 + 服务端 | `>=0.20.0` | 右侧多标签文件分屏预览（代码、交互式 HTML、CSV 表格、Markdown、图片、PDF）、对话文件芯片、文件拖入输入框引用、划词引用与即时翻译、表格导出、图片灯箱与中文自动命名。 |
| <img src="./paseo-share-image/assets/icon.png" width="40" alt="分享为图片" /> | **[分享为图片](./paseo-share-image/OVERVIEW.md)**<br/>`paseo-share-image` | 客户端 + 服务端 | `>=0.20.0` | 0 延迟实时预览弹窗，一键导出 2× 高清分享长图（对话 420px / 文章 680px、6 套背景预设、明暗卡片、敏感路径自动脱敏）或结构化 Markdown。 |
| <img src="./paseo-work-progress/assets/icon.png" width="40" alt="工作进度条" /> | **[工作进度条](./paseo-work-progress/OVERVIEW.zh-CN.md)**<br/>`paseo-work-progress` | 纯客户端 | `>=0.20.0` | 统一解析 Antigravity（`update_steps`）、Claude（`TodoWrite`/`Task*`）、Codex（`update_plan`）与原生 `todo` 进度，在时间线、输入框上方与侧边栏实时展示完成度。 |

---

## 安装方式

在终端运行以下命令单独安装所需插件（带 `--ref main` 以跟踪后续更新），或直接在 Paseo 的 **设置 → 插件** 中粘贴 `github:marsxxl/paseo-plugins:<插件目录>`：

```bash
paseo plugin add github:marsxxl/paseo-plugins:paseo-theme-studio --ref main
paseo plugin add github:marsxxl/paseo-plugins:paseo-cindy-ui --ref main
paseo plugin add github:marsxxl/paseo-plugins:paseo-tasks-board --ref main
paseo plugin add github:marsxxl/paseo-plugins:paseo-context-dashboard --ref main
paseo plugin add github:marsxxl/paseo-plugins:paseo-chat-navigator --ref main
paseo plugin add github:marsxxl/paseo-plugins:paseo-file-dock --ref main
paseo plugin add github:marsxxl/paseo-plugins:paseo-share-image --ref main
paseo plugin add github:marsxxl/paseo-plugins:paseo-work-progress --ref main
```

> **`paseo-share-image` 说明**：导出 PNG 需要 daemon 所在机器安装了任意 Chromium 系浏览器（Chrome / Chromium / Edge / Brave / Arc）。其运行时依赖 `marked` 会在 `paseo plugin add` 时通过 manifest 的 `build` 自动安装。

### 获取后续更新

```bash
# 先检查有哪些插件有新版本（仅预览，不直接覆盖）
paseo plugin update --all --check

# 更新单个插件
paseo plugin update paseo-theme-studio

# 一键更新全部已安装插件
paseo plugin update --all --yes
```

---

## 界面预览

### 主题工坊（`paseo-theme-studio`）
| 主题画廊 | 14 色调色工坊 |
| --- | --- |
| ![主题工坊封面](./paseo-theme-studio/assets/cover.png) | ![主题工坊详情](./paseo-theme-studio/assets/detail.png) |

### Cindy 风格界面（`paseo-cindy-ui`）
| 统一模型面板与绝对档位滑块 | 极简双态侧边栏与右键永久删除 |
| --- | --- |
| ![Cindy UI 封面](./paseo-cindy-ui/assets/cover.png) | ![Cindy UI 详情](./paseo-cindy-ui/assets/detail.png) |

### 任务看板（`paseo-tasks-board`）
| 多泳道看板与 1/2/3 键盘审批 | 可拖拽右侧详情面板 |
| --- | --- |
| ![任务看板封面](./paseo-tasks-board/assets/cover.png) | ![任务看板详情](./paseo-tasks-board/assets/detail.png) |

### 用量看板（`paseo-context-dashboard`）
| 1M 光学浅水瓶与 8 分类语义拆解 | 全局洞察与多渠道分布 |
| --- | --- |
| ![用量看板封面](./paseo-context-dashboard/assets/cover.png) | ![用量看板详情](./paseo-context-dashboard/assets/detail.png) |

### 对话导航与检索（`paseo-chat-navigator`）
| 置顶 Prompt 浮条与右侧 TOC 大纲 | 跨 Provider 全文秒搜 |
| --- | --- |
| ![对话导航封面](./paseo-chat-navigator/assets/cover.png) | ![对话导航详情](./paseo-chat-navigator/assets/detail.png) |

### 文件与效率工作台（`paseo-file-dock`）
| 多标签分屏预览与划词翻译 | 中文自动命名预设与多格式工具 |
| --- | --- |
| ![文件工作台封面](./paseo-file-dock/assets/cover.png) | ![文件工作台详情](./paseo-file-dock/assets/detail.png) |

### 分享为图片（`paseo-share-image`）
| 实时预览导出弹窗与 2× PNG 成品 | 回合精细勾选与本地路径脱敏 |
| --- | --- |
| ![分享为图片封面](./paseo-share-image/assets/cover.png) | ![分享为图片详情](./paseo-share-image/assets/detail.png) |

### 工作进度条（`paseo-work-progress`）
| 实时时间线进度、浮层与输入框胶囊 | 已完成清单与跨渠道协议解析 |
| --- | --- |
| ![工作进度条封面](./paseo-work-progress/assets/cover.png) | ![工作进度条详情](./paseo-work-progress/assets/detail.png) |

---

## 开源协议

基于 [MIT License](./LICENSE) 开源。
