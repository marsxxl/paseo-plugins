# Chat Navigator & Search (对话导航与检索)

## What this plugin does

Chat Navigator & Search adds conversation navigation, persistent bookmarks, cross-provider chat history search, and verbose tool-call compaction to Paseo.

- **Conversation Outline (TOC) & Bookmarks panel**: Adds a workspace and explorer panel (`navigator`) with an Outline tab listing every user prompt turn (`#1`, `#2`, ...) alongside assistant reply previews, tool-call counts, error indicators, timestamps, instant turn filtering, jump-to-top/latest buttons, and one-click bookmarking.
- **Sticky current prompt bar**: On desktop and web clients, displays a translucent floating bar at the top of the chat viewport when scrolling inside a long assistant response, showing the active prompt summary with controls to scroll back to the prompt, step between turns, or open the TOC panel.
- **Persistent bookmarks**: Saves starred turns with editable notes and tags across workspaces, with filtering by current chat or all bookmarks, tag pills, copy, and direct agent navigation.
- **Global cross-provider full-text search**: Adds a full-screen search view (`global-search`), sidebar item, `/chat-search` slash command, and Command Center entry to search local transcripts across Paseo, Claude Code, Codex, and Antigravity with optional regex matching, provider and role filters, highlighted match snippets, bookmarking, and direct agent opening when linked.
- **Verbose tool-call compactor**: Optionally collapses completed read, search, list, or all completed tool calls into compact expandable single-line timeline rows while leaving running, failed, approval-waiting, progress/plan, and question tools untouched.

## How it works

- The client reads live agent timelines through the Paseo SDK (`paseo.agents.ref(agentId).timeline`) and folds live `timeline.subscribe(...)` events incrementally without periodic full-timeline polling, falling back to refetch only on initial load, epoch replacement, reconnect recovery, or manual refresh.
- Desktop and web scroll-to-turn highlighting and the sticky prompt bar are isolated in `client/web.ts` and gated on `Platform.OS === "web"`. Mobile and native clients degrade gracefully without DOM access.
- The server subprocess persists bookmarks atomically in `~/.paseo/plugin-data/paseo-chat-navigator/bookmarks.json` keyed by stable turn anchors (`userMessageId` / `turnId` / timestamp + prompt fingerprint, with legacy bookmark compatibility) and backs up any corrupted JSON file to `bookmarks.corrupt.<timestamp>.json` instead of silently overwriting history.
- Cross-provider search runs read-only local scans on the daemon machine using an mtime-prioritized discovery walk, header + tail transcript reading, and an mtime-indexed in-memory cache with idle memory purge and bounded file size, message window, and time budgets.

## Setup and requirements

- **Paseo version**: Requires Paseo `>=0.21.0`.
- **Operating systems**: Works on macOS, Linux, and Windows hosts running the Paseo daemon; client surfaces run on desktop, web, iOS, and Android (DOM scroll jump and sticky prompt bar are desktop/web only).
- **External tools or accounts**: None required. Local transcript scanning automatically skips missing or unreadable provider directories.

## Capabilities, settings, data access, and limits

### Registered contributions

- **Workspace/Explorer panel**: `navigator` (Outline and Bookmarks tabs).
- **Screen & sidebar header item**: `global-search`.
- **Header button** (optional, off by default): Workspace header menu to open the TOC panel, open global search, toggle sticky prompt bar, toggle completed Thinking visibility, or cycle tool-call compaction mode.
- **Slash commands**: `/toc [filter]` (agent context) and `/chat-search [query]` (workspace context).
- **Command Center items**: Open conversation outline & bookmarks; global cross-provider chat search.
- **Timeline transformers & renderer**: `compact-verbose-tools` / `chat-nav-compact-tool` (version 1) and optional `hide-completed-thinking`.
- **Settings screen**: `chat-navigator` under Settings > Plugins.

### Settings

- `stickyPromptEnabled` (default: `true`): Enable or disable the floating current-prompt bar on desktop/web.
- `showHeaderButton` (default: `false`): Show or hide the optional workspace header menu button.
- `toolCompactionMode` (default: `"off"`): Choose `"off"` (Paseo native grouping), `"hide_read_search"`, `"hide_all_completed"`, `"read_search"`, or `"all_completed"`.
- `hideCompletedThinking` (default: `false`): Hide completed reasoning/thinking blocks once streaming finishes.
- `searchSourcePaseo`, `searchSourceClaude`, `searchSourceCodex`, `searchSourceAntigravity` (default: all `true`): Toggle individual search sources.
- `maxSearchResults` (default: `50`): Cap returned matches per search (`30`, `50`, `100`, or `200`).
- `language` (default: `"auto"`): Follow Paseo locale, Simplified Chinese (`zh-CN`), or English (`en`).

### Data read, stored, and limits

- **Local files read (read-only)**: Paseo agent records (`~/.paseo/agents/` and live daemon timelines via `paseo` SDK), Claude Code transcripts (`~/.claude/projects/**/*.jsonl`), Codex session rollouts (`~/.codex/sessions/**/*.jsonl` and `~/.codex/archived_sessions/**/*.jsonl`), and Antigravity transcripts (`~/.gemini/antigravity-cli/brain/*/.system_generated/logs/transcript*.jsonl`).
- **Local files written**: `~/.paseo/plugin-data/paseo-chat-navigator/bookmarks.json` (plus `bookmarks.corrupt.<timestamp>.json` backups if corruption is detected) and Paseo host-scoped plugin settings.
- **Network traffic**: None. All indexing, searching, and bookmark storage happen locally on the daemon host; no chat data is sent to external services.
- **Limits**: Search prioritizes the 140 most recently modified transcript files per provider, reads a 64 KB head metadata slice (preserving line-1 metadata such as Codex `session_meta`) plus up to the 2 MB tail of oversized transcripts, retains the 800 most recent messages per file, and runs within a soft 2.4-second deadline to keep searches responsive. Progress/plan tools (`update_steps`, `TodoWrite`, `TaskCreate`, `TaskUpdate`, `update_plan`) and interactive question tools (`ask_question`, `AskUserQuestion`) are never compacted or hidden.
