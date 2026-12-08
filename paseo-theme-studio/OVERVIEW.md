# Theme Studio

Theme Studio provides a curated gallery of 18 light and dark themes (Ivory, Codex, Claude, Porcelain, Teenage Engineering, Liquid Glass, Matcha/Forest, Swiss/Nothing Mono, and Rosé Pine pairs) for Paseo, per-theme lightweight material styling, a visual custom theme editor supporting all 14 Paseo theme color tokens, real-time workbench previews, WCAG contrast checks, JSON theme import and export, typography controls, non-invasive UI chrome polish, native Markdown typography presets, and Chinese UI chrome localization.

## How it works

The plugin registers its built-in presets and every user-defined custom theme through Paseo's native `addTheme` API so all themes appear under Settings > Appearance > Theme across desktop, web, iOS, and Android. It never installs timeline transformers or agent lifecycle hooks, so chat rendering and running agents remain completely unaffected.

On desktop and web clients, Theme Studio also offers one-click theme activation, a native OS color picker when clicking swatches, floating/flat window framing and elevated popover chrome, pointer focus-ring polish, Paseo font family and size controls, pure-CSS Markdown typography presets, optional reading-contrast and font-weight toggles, optional header Git button hiding, Chinese UI chrome completion, and an optional custom CSS sheet.

## Setup

Requires Paseo 0.19.0 or newer. No external accounts, API keys, or external binaries are required. Open Theme Studio from the sidebar, Settings > Plugins > Theme Studio, Command Center, or the `/theme` slash command.

## Data and privacy

Theme Studio is a pure client-side plugin with zero background daemon subprocess. All custom themes and preferences are stored locally on the device via Paseo's device-scoped plugin settings. On desktop and web clients, a lightweight local cache avoids startup flash for custom themes, and applying a theme updates Paseo's local appearance settings. No data is transmitted to external services.
