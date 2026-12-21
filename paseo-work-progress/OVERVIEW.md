Work Progress adds a live task progress indicator and expandable step checklist to Paseo agents, bringing Claude Code and Codex style progress tracking to Antigravity, Claude, and Codex sessions.

How it works

The plugin observes active agent timelines and normalizes structured progress calls from Antigravity (`update_steps` and native `todo` items), Claude (`TodoWrite`, `TaskCreate`, `TaskUpdate`), Codex (`update_plan`), and native Paseo `todo` checklists into a unified progress view. When an agent runs without emitting a step list, the plugin tracks live tool execution and elapsed turn duration instead.

The plugin runs in pure-client zero-subprocess mode (no daemon worker process, no agent reopen on reload). If you want agents to proactively report structured steps (or emit Simplified Chinese step titles), copy the built-in guidance snippet from Settings into your `AGENTS.md`, `CLAUDE.md`, or `GEMINI.md`.

Setup

Requires Paseo 0.21.0 or later. No accounts, tokens, or external tools are required.

Capabilities and settings

- Docked chat footer progress bar: displays a collapsible task checklist directly above the composer while an agent is active (automatically yielding when a question or permission prompt is waiting for input).
- Composer progress pill & optional native task pill deduplication: displays current step count, active step title or elapsed time above the composer, opening a full checklist popover with per-step durations and Markdown copy. Can automatically hide Paseo's duplicate native task pill while active (`hideNativeTaskPill`, enabled by default and restored automatically when toggled off).
- Timeline milestone cards: transforms raw `update_steps`, `TodoWrite`, `update_plan`, and native `todo` checklists into readable expandable milestone cards, compact single lines, hidden rows, or native rows.
- Sidebar workspace badge: shows active progress counts and waiting-for-input status under workspace titles in the sidebar.
- Step guidance snippets: 1-click copy of Chinese or English progress guidance prompts in Settings for `AGENTS.md` / `CLAUDE.md` / `GEMINI.md`.
- Settings: configure timeline display style, optional native task pill hiding, docked chat footer bar, idle pill retention, live activity fallback without steps, sidebar badge visibility, and interface language.

Data access

The plugin reads agent snapshots and timelines through Paseo's client API inside the Paseo app and persists its settings locally on this device (`scope: "device"`). All parsing, stage grouping, and UI rendering happen strictly locally with zero background subprocesses or external network requests.
