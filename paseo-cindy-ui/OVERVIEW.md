# Cindy UI (Sidebar & Model Picker)

Brings Cindy's minimal dual-state sidebar and unified model & reasoning-effort picker into Paseo with zero polling, zero quota probing, and full sidebar workspace management.

## Features

### 1. Cindy Minimal Sidebar
- **Project folders + Running pinned on top**: Collapsible project folders (default) with quick `+` new-workspace triggers, one-click Collapse All / Expand All folders, a Pinned section, and an optional flat status list mode.
- **Full conversation context menu**: Right-click any conversation row on desktop (or long-press on touch, or hover for quick Archive / More buttons) to **Pin / Unpin**, **Rename** (with reset to default), **Copy title / directory path**, **Archive** (with active-workspace redirect and safety confirm for running tasks), or **Delete permanently** (with inline confirmation, cross-host guard, and authoritative server-side session cleanup).
- **On-demand Archived section**: Collapsible **Archived** section at the bottom of the sidebar (collapsed by default with zero background fetches or polling). Expands on click to load recent archived conversations lazily with bounded paging, progressive rendering, search filtering, hover quick-delete, and right-click actions (**Restore**, **Copy title / path**, **Delete permanently**).
- **Native History right-click actions (desktop/web)**: A single delegated `contextmenu` listener matches Paseo's `agent-row-${serverId}-${agentId}` attribute strictly against known host IDs (zero `MutationObserver`, zero title guessing), enabling right-click **Restore** and **Delete permanently** (with inline confirmation and authoritative server-side archived check) directly on archived rows in Paseo's built-in **History** screen. Gracefully degrades to a no-op if a future Paseo release changes that `data-testid`.
- **Dual-state engine marks**: Monochrome icons at rest (Claude Code pixel face, Codex flower + `>_`, Pi `π`, Antigravity, Gemini, OpenAI) that shift to Thinking Orange (`#EA6B17`) with a compositor-only breathing pulse while running (automatically paused when the window is hidden).
- **Remote host signal arc**: Marks workspaces hosted on secondary/remote Paseo hosts with an overflowing top-right signal wave on the existing engine icon without stacking extra icons.
- **Clean typography & timing**: Elevated selected card row, compact `Model · Effort` subtitle on running and active rows, live `MM:SS` timer on running tasks (paused automatically when no task is running), 6px semantic status dots (`#19D2C1` needs input, `#2AAE5B` done, `#D91F37` error), and inline search.

### 2. Cindy Unified Model & Effort Picker
- **Composer pill trigger**: Displays the active provider brand mark, compact model name, and short reasoning-effort tier above active agent composers.
- **On-demand two-pane desktop popover (single-column on compact/mobile)**:
  - **Right unified list**: 48px left provider rail with inverted active tile, inline search input, favorites group with independent effort presets, and 18px/26px left-aligned model rows with 0ms optimistic switching (plus one-click handoff to Paseo's native picker for mid-chat provider switching).
  - **Left 256px parameter flyout (collapsed by default, opens on click)**: Model header with favorite star, interactive **EffortSlider** using Cindy's absolute tier colors (`#2AAE5B` low → `#14B8A6` medium → `#3B82F6` high → `#4F46E5` xhigh → `#8B5CF6` true top-tier max) with smooth RGB interpolation during drag, optional speed segmented control for providers supporting `fast_mode`, engine list, and reset-to-default footer.
- **Reversible hiding of duplicate native model buttons (desktop/web)**: Enabled by default via scoped pure CSS (`:has()`) only in active agent composers where the Cindy pill is mounted. New Workspace and Draft screens always keep Paseo's native buttons. Restore native controls anytime from Settings > Plugins > Cindy UI, the model picker footer, the Command Center, or `/cindy restore`.

## Setup

Requires Paseo 0.19.0 or newer.
- Enable the Cindy sidebar under **Settings > Sidebar > Cindy Minimal Sidebar** (switch back anytime).
- Configure model picker behavior, native button visibility, sidebar grouping, and language under **Settings > Plugins > Cindy UI**.

## Privacy, Safety & Resource Notes

- **Minimal on-demand daemon entrypoint**: Uses a lightweight `index.server.ts` registering only two explicit user-triggered deletion RPCs (`cindy.workspace.delete` and `cindy.agent.delete`, bounded concurrency, cross-host guard, 15s timeout). Zero background timers, zero polling, zero lifecycle hooks, zero global DOM `MutationObserver`, and a single delegated `contextmenu` listener for both active and archived sidebar rows.
- **Zero quota probing**: Reads only Paseo's cached client provider/agent snapshots and never queries provider quota or Antigravity endpoints.
- **Local device storage**: Favorites and UI preferences are stored locally via Paseo device-scoped plugin settings.
