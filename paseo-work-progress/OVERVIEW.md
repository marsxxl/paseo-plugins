Work Progress adds a live task progress indicator and expandable step checklist to Paseo agents, bringing Claude Code and Codex style progress tracking to Antigravity, Claude, and Codex sessions.

How it works

The plugin observes active agent timelines and normalizes structured progress calls from Antigravity (`update_steps`), Claude (`TodoWrite`, `TaskCreate`, `TaskUpdate`), Codex (`update_plan`), and native Paseo `todo` items into a unified progress view. When an agent runs without emitting a step list, the plugin tracks live tool execution and elapsed turn duration instead.

When Chinese step localization is enabled, the plugin appends a system instruction on agent open so progress tools report steps directly in Simplified Chinese.

Setup

Requires Paseo 0.17.6 or later. No accounts, tokens, or external tools are required.

Capabilities and settings

- Composer progress pill: displays current step count, active step title or elapsed time above the composer, opening a full checklist popover with per-step durations and markdown copy.
- Timeline milestone cards: transforms raw `update_steps`, `TodoWrite`, and `update_plan` tool calls into readable expandable milestone cards, compact single lines, hidden rows, or native rows.
- Sidebar workspace badge: shows active progress counts under running workspace titles in the sidebar.
- Chinese step localization: toggle the `agent.open.before` Chinese step prompt instruction so agents emit Simplified Chinese steps directly.
- Settings: configure timeline display style, idle pill retention, live activity fallback without steps, sidebar badge visibility, Chinese step prompt instruction, and interface language.

Data access

The plugin reads agent snapshots and timelines through Paseo's client API inside the Paseo app and persists its settings on the daemon host. All parsing, stage grouping, and UI rendering happen strictly locally with zero external network requests.
