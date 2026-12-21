# Tasks Board

Tasks Board adds a multi-lane Kanban board screen to Paseo for monitoring active agents and answering permission prompts.

## How it works

The client subscribes to the selected Paseo host's agents, workspaces, projects, and providers to group conversations into five live lanes: Needs Input, Running, To Review, Done, and Archived. Instant toolbar and inspector filters narrow the board by provider, project (including a dedicated `No project` filter for standalone workspaces), label, search text, completion window, archived state, and subagent visibility. A companion desktop keyboard handler supports lane navigation and 1/2/3 instant permission approval (Allow Once, Always Allow / Session, and Deny) with keycap indicators on cards and in the resizable details inspector.

The daemon-side service persists read/unread marks under `<PASEO_HOME>/plugin-data/paseo-tasks-board/`, fetches recent conversation excerpts on demand for the details inspector, and delegates stop or unarchive actions through the Paseo SDK (falling back to the local `paseo` CLI when needed).

## Setup

- Requires Paseo 0.21.0 or newer with plugins enabled on the target host.
- Works on desktop, web, iOS, and Android. Keyboard navigation, 1/2/3 quick permission approval, context menus, and resizable inspector dragging apply to web and desktop clients.

## Capabilities, settings, and data

- Client contributions: full-page Tasks Board screen, configurable sidebar row with live status counts, Command Center entry, and a plugin settings screen.
- Server contributions: RPC handlers for settings reads, agent detail excerpts, read/unread marks, and stop/unarchive helpers.
- Settings: card density, lane width, completed time window, archived and subagent visibility, visible card fields, sidebar placement and count mode, global open shortcut, board and optional desktop-wide 1/2/3 quick-approve toggles, and interface language.
- Data and limits: all data stays on the Paseo daemon host and connected Paseo clients; no external services are contacted. Local storage keeps up to 800 read marks. Keyboard shortcuts are automatically disabled while focus is inside inputs, editors, or terminals.
