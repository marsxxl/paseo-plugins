# Context Dashboard

Context Dashboard adds unified token, prompt-cache, decode speed, context-window, global usage analytics, and shareable usage receipts across Antigravity, Claude Code, and Codex agents in Paseo.

## How it works

Compact composer pills display live output speed (tok/s), session tokens and cache hit rate, 5-hour and weekly quota windows (Antigravity mirrors Paseo's manual-refresh host cache only with zero extra probing, matching the active Gemini or Claude/GPT pool automatically), and context window utilization. Clicking a pill opens an interactive detail popover with token and cache breakdowns, an 8-category context composition breakdown (list and stacked bar views), an optical context vial, a per-request context trend chart, a manual one-click `/compact` trigger, and language switching (Simplified Chinese, Traditional Chinese, English).

A full-page Global Insights screen accessible from the sidebar adds on-demand cross-provider analytics (Antigravity, Claude Code, Codex), including current-session telemetry, KPI summary cards, 7-day and 30-day usage charts, a 48-week activity heatmap, per-model speed and cost breakdowns, searchable session history, and a Usage Receipt studio for generating, copying, and saving PNG usage receipt cards.

## Setup

Requires Paseo 0.21.0 or newer. No external accounts, API keys, or extra binaries are required. Open Global Insights from the sidebar, Command Center, or the `/ctx` slash command, and configure pill visibility, layout (`separate` or `merged`), entry placement, and warning thresholds under **Settings > Plugins > Context Dashboard**.

## Capabilities, data access, and limits

- **Read-only local inspection**: On the daemon host, the plugin reads local Antigravity, Claude Code, and Codex session logs in read-only mode on demand (without startup full-disk scanning) and tracks live turn timing via Paseo agent lifecycle hooks.
- **No Antigravity quota probing or automated sends**: Quota pills mirror Paseo's host usage cache via read-only `listUsage()` (which never forces a refresh on Paseo's manual Antigravity source, keeping extra backend requests at zero). Context alerts on Antigravity are notify-only; `/compact` runs only when explicitly clicked by the user.
- **Usage receipt export**: PNG copy and save actions run locally on desktop/web; daemon-side fallback saves to `~/Downloads` on the host running Paseo.
- **Mid-chat provider switches**: Single-adapter log reads reflect the active provider session; when no transcript matches, the dashboard falls back to Paseo's normalized runtime usage snapshot.
