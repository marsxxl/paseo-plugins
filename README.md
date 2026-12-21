# marsxxl/paseo-plugins

**English** | [简体中文](./README.zh-CN.md)

A curated monorepo of 8 lightweight, productivity-focused plugins for [Paseo](https://paseo.sh) — covering curated themes, a Cindy-style sidebar & unified model picker, multi-lane Kanban agent management, real-time context & token telemetry, conversation navigation & global search, side-panel file preview & IDE launch, 2× PNG conversation sharing, and live turn progress tracking.

- **Local-first & lightweight**: Pure-client zero-subprocess architecture wherever possible (`Theme Studio`, `Work Progress`), bounded caches, scoped DOM hooks, and lazy-loaded server modules.
- **Safety-first**: Zero external telemetry, zero account/plan quota collection, probing, or display across all providers, zero background headless Antigravity sessions, and zero automatic permission approvals for Antigravity.
- **Monorepo-friendly**: Each plugin declares an explicit `gitFiles` allowlist and bilingual `OVERVIEW.md` / `OVERVIEW.zh-CN.md` docs — install or update any plugin individually straight from GitHub without cloning the whole repository.

---

## What's New (Paseo 0.22.1 SDK)

- **All 8 plugins**: Upgraded to `@getpaseo/plugin@0.22.1` (including per-plugin lockfiles), added English default `1600×1000` showcase screenshots paired with localized `zh-CN` showcase media in `translations["zh-CN"].media`, refined `OVERVIEW.md` / `OVERVIEW.zh-CN.md`, and audited compatibility across all Paseo 0.22 UI & runtime changes.
- **Work Progress**: Keeps the enhanced multi-provider progress pill, live timeline milestone card, and docked chat-footer progress bar while automatically hiding Paseo 0.22's duplicate built-in task pill (with an option in Settings to keep native visible), plus full structured `skipped` / `failed` status parsing.
- **Cindy UI**: Fixed hiding of Paseo 0.22's native model & thinking buttons when the unified model picker is active, added standalone `No Project` workspace grouping, pre-archive safety warning checks / Force Archive confirmation, managed folder delete confirmation, and `workspaces.v2.json` compatibility.
- **Tasks Board**: Added a dedicated `No project` filter pill for standalone workspaces, refreshed task archive/unarchive handling for Paseo 0.22, and preserved Grouped Overview sidebar cards, non-marking in-board preview, and customizable `H`/`J`/`K`/`L` navigation.
- **Context Dashboard**: Strictly local read-only telemetry with zero account/plan quota collection, probing, or display across all providers — focusing on 1M optical context vial, 8-category breakdown, decode speed, cache savings, global analytics, and shareable @2× PNG receipts.
- **File & Chat Dock, Chat Navigator, Share as Image, Theme Studio**: Audited and tuned for Paseo 0.22.1 (updated DOM selectors, markdown/table alignment, native localization deduping, external IDE/editor launch, streaming selection translation, and 2× PNG card exports).

---

## Plugins Overview

| Icon | Plugin | Runtime | Min Paseo | Highlights |
| :---: | --- | :---: | :---: | --- |
| <img src="./paseo-theme-studio/assets/icon.png" width="40" alt="Theme Studio" /> | **[Theme Studio](./paseo-theme-studio/OVERVIEW.md)**<br/>`paseo-theme-studio` | Client | `>=0.21.0` | 18 curated light/dark themes (Ivory, Codex, Claude, Porcelain, TE, Liquid, Matcha, Nothing, Rosé Pine), 14-token visual editor, per-theme materials, Markdown presets with auto-balanced tables & Chinese UI localization. |
| <img src="./paseo-cindy-ui/assets/icon.png" width="40" alt="Cindy UI" /> | **[Cindy UI](./paseo-cindy-ui/OVERVIEW.md)**<br/>`paseo-cindy-ui` | Client + Server | `>=0.21.0` | Minimal dual-state sidebar, unified model picker (48px provider rail, instant search, favorites, collapsible model groups, absolute-tier `EffortSlider`), lazy Archived section, permanent conversation deletion & empty-workspace physical purge. |
| <img src="./paseo-tasks-board/assets/icon.png" width="40" alt="Tasks Board" /> | **[Tasks Board](./paseo-tasks-board/OVERVIEW.md)**<br/>`paseo-tasks-board` | Client + Server | `>=0.21.0` | Multi-lane Kanban board (Waiting / Running / Review / Done / Archived), `1`/`2`/`3` keyboard permission approval, customizable `H`/`J`/`K`/`L` navigation, Grouped Overview sidebar card, in-board chat preview & resizable details inspector. |
| <img src="./paseo-context-dashboard/assets/icon.png" width="40" alt="Context Dashboard" /> | **[Context Dashboard](./paseo-context-dashboard/OVERVIEW.md)**<br/>`paseo-context-dashboard` | Client + Server | `>=0.21.0` | Pure local read-only telemetry (zero quota probing): 1M optical context vial, 8-category breakdown, decode speed (`tok/s`), cache hit rate, 48-week heatmap, manual `/compact` & shareable @2× PNG usage receipts. |
| <img src="./paseo-chat-navigator/assets/icon.png" width="40" alt="Chat Navigator" /> | **[Chat Navigator & Search](./paseo-chat-navigator/OVERVIEW.md)**<br/>`paseo-chat-navigator` | Client + Server | `>=0.21.0` | Right-side conversation TOC outline, sticky current prompt bar, persistent starred bookmarks, fast cross-provider full-text chat search & verbose tool-call compaction. |
| <img src="./paseo-file-dock/assets/icon.png" width="40" alt="File & Chat Dock" /> | **[File & Chat Dock](./paseo-file-dock/OVERVIEW.md)**<br/>`paseo-file-dock` | Client + Server | `>=0.21.0` | Multi-tab file preview & native HTML/CSV/PDF panels, file-chip hover cards, external IDE/editor launch & split-editor open, drag-to-composer pills, selection quote & streaming translate (MyMemory / OpenAI-compatible), table export & workspace auto-naming. |
| <img src="./paseo-share-image/assets/icon.png" width="40" alt="Share as Image" /> | **[Share as Image](./paseo-share-image/OVERVIEW.md)**<br/>`paseo-share-image` | Client + Server | `>=0.21.0` | Instant centered preview modal & turn-footer quick actions exporting conversations as crisp 2× PNG cards (Chat 420px / Post 680px, 6 backdrops, Light/Dark, local path masking) or structured Markdown. |
| <img src="./paseo-work-progress/assets/icon.png" width="40" alt="Work Progress" /> | **[Work Progress](./paseo-work-progress/OVERVIEW.md)**<br/>`paseo-work-progress` | Client | `>=0.21.0` | Unified live plan checklist & turn progress across Antigravity (`update_steps`), Claude (`TodoWrite`/`Task*`), Codex (`update_plan`) & Paseo `todo` in docked chat footer, timeline cards, composer pill & sidebar waiting badges. |

---

## Installation

Install any plugin via the Paseo CLI (using `--ref main` to track updates on `main`), or paste `github:marsxxl/paseo-plugins:<plugin-dir>` directly in **Settings → Plugins**:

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

> **Note for `paseo-share-image`**: PNG export requires a locally installed Chromium-based browser (Chrome, Chromium, Edge, Brave, or Arc) on the daemon machine. Its runtime dependency (`marked`) is installed automatically via the manifest `build` command during `paseo plugin add`.

### Updating Installed Plugins

```bash
# Preview available updates without applying changes
paseo plugin update --all --check

# Update a single plugin
paseo plugin update paseo-theme-studio

# Update all installed plugins
paseo plugin update --all --yes
```

---

## Visual Showcase

### Theme Studio (`paseo-theme-studio`)
| Gallery | 14-Token Palette Editor |
| --- | --- |
| ![Theme Studio Cover](./paseo-theme-studio/assets/cover.png) | ![Theme Studio Detail](./paseo-theme-studio/assets/detail.png) |

### Cindy UI (`paseo-cindy-ui`)
| Unified Model Picker & Absolute EffortSlider | Minimal Dual-State Sidebar & Permanent Delete |
| --- | --- |
| ![Cindy UI Cover](./paseo-cindy-ui/assets/cover.png) | ![Cindy UI Detail](./paseo-cindy-ui/assets/detail.png) |

### Tasks Board (`paseo-tasks-board`)
| Multi-Lane Kanban & 1/2/3 Keyboard Approval | Resizable Details Inspector |
| --- | --- |
| ![Tasks Board Cover](./paseo-tasks-board/assets/cover.png) | ![Tasks Board Detail](./paseo-tasks-board/assets/detail.png) |

### Context Dashboard (`paseo-context-dashboard`)
| 1M Optical Context Vial & Semantic Breakdown | Global Insights & Multi-Provider Breakdown |
| --- | --- |
| ![Context Dashboard Cover](./paseo-context-dashboard/assets/cover.png) | ![Context Dashboard Detail](./paseo-context-dashboard/assets/detail.png) |

### Chat Navigator & Search (`paseo-chat-navigator`)
| Sticky Prompt Bar & Right-Side TOC Outline | Cross-Provider Full-Text Search |
| --- | --- |
| ![Chat Navigator Cover](./paseo-chat-navigator/assets/cover.png) | ![Chat Navigator Detail](./paseo-chat-navigator/assets/detail.png) |

### File & Chat Dock (`paseo-file-dock`)
| Multi-Tab File Preview & Selection Translate | Chinese Auto-Naming Presets & Viewers |
| --- | --- |
| ![File Dock Cover](./paseo-file-dock/assets/cover.png) | ![File Dock Detail](./paseo-file-dock/assets/detail.png) |

### Share as Image (`paseo-share-image`)
| Live Preview Modal & 2× PNG Export | Turn Picker & Local Path Masking |
| --- | --- |
| ![Share as Image Cover](./paseo-share-image/assets/cover.png) | ![Share as Image Detail](./paseo-share-image/assets/detail.png) |

### Work Progress (`paseo-work-progress`)
| Live Timeline Checklist, Popover & Composer Pill | Completed Checklist & Multi-Provider Parsing |
| --- | --- |
| ![Work Progress Cover](./paseo-work-progress/assets/cover.png) | ![Work Progress Detail](./paseo-work-progress/assets/detail.png) |

---

## Development

The root `package.json` configures npm workspaces across all 8 plugins so development dependencies are shared locally:

```bash
npm install
npm run typecheck
```

---

## License

Released under the [MIT License](./LICENSE).
