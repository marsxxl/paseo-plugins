/**
 * Pure CSS definitions for Theme Studio's non-invasive UI chrome layer:
 * 1. Elevated floating surfaces, popovers, menus, composer, queued cards, slash glide,
 *    background tasks, permission/question/plan cards, Add Project & Usage modals & Settings.
 * 2. Dual-column Provider+Model picker, clean Thinking picker, and clean Mode picker.
 * 3. Floating / Flat window chrome framing, tabs, sidebar dividers & Explorer file tree.
 *
 * Intentionally never touches assistant chat rows, tool-call timelines, or Better Paseo blocks.
 * All positional pseudo-classes are automatically guarded via `client/css-guard.ts` on injection.
 */

export const TS_PICKER_ATTR = "data-ts-picker";
export const TS_PROJECT_BADGE_ATTR = "data-ts-project-badge";
export const TS_WIN_ATTR = "data-ts-win";
export const TS_SURFACE_ATTR = "data-ts-surface";
export const TS_EXPANDED_ATTR = "data-ts-expanded";
export const TS_FOOTER_EXTRA_ATTR = "data-ts-footer-extra";
export const TS_SCHEDULES_WRAP_ATTR = "data-ts-schedules-wrap";
export const SLASH_GLIDE_MS = 140;

const POP = '[data-testid="combobox-desktop-container"]';
const MODEL_POP = `${POP}[${TS_PICKER_ATTR}="models"]`;
const NATIVE_MODEL_POP = `${POP}[${TS_PICKER_ATTR}="models-native"]`;
const THINKING_POP = `${POP}[${TS_PICKER_ATTR}="thinking"]`;
const PROJECT_POP = `${POP}[${TS_PICKER_ATTR}="projects"]`;
const PROJECT_TRIGGER = '[data-testid="new-workspace-project-picker-trigger"]';
const MENU_PICKER = `${POP}:not([${TS_PICKER_ATTR}="models"]):not([${TS_PICKER_ATTR}="models-native"]):not([${TS_PICKER_ATTR}="thinking"])`;
const MODEL_ROW = '[data-testid^="model-row-"]';
const PICKER_ROW = `:is([data-combobox-option-index] > button, ${MODEL_ROW})`;
const PICKER = `${POP}[${TS_PICKER_ATTR}]:not([${TS_PICKER_ATTR}="models-native"]):not([${TS_PICKER_ATTR}="projects"]) ${PICKER_ROW}`;

const SURFACE_EXCLUDE_SEL =
  ':not([data-ts-ignore], [data-ts-ignore] *, [data-pfd-ignore], [data-pfd-ignore] *, [data-pfd-frame], [data-pfd-frame] *, [data-ptb-root], [data-ptb-root] *, #pfd-context-menu, #pms-floating-context-menu, #ptb-context-menu, #paseo-cindy-ui-context-menu, #paseo-cindy-ui-context-menu *, [data-cindy-model-popover="1"], [data-cindy-model-popover="1"] *)';
export const SURFACE_SELECTOR =
  `:is([data-testid="combobox-desktop-container"], [data-menu-surface="true"], [data-ts-part="menu"], [data-ts-part="host-menu"], [role="menu"], [role="listbox"], [data-testid="command-center-panel"])${SURFACE_EXCLUDE_SEL}`;
const IN_SURFACE = `[${TS_SURFACE_ATTR}]`;
const TRACK_PANEL =
  ':is([data-testid="subagents-track-header-panel"], [data-testid="agent-task-list-header-panel"], [data-testid="background-work-panel"])';
const TRACK_PLUGIN_PILL =
  '[data-testid="composer-track-scroll"] :is(button, [role="button"]):not([data-testid="subagents-track-header"]):not([data-testid="agent-task-list-header"]):not([data-testid="background-work"]):not([data-testid="composer-diff-stat-pill"]):not([data-testid="composer-parent-agent-pill"])';
const SLASH = '[data-testid="composer-autocomplete-popover"]';
const CHIP =
  ':is([data-testid="combined-model-selector"], [data-testid="agent-thinking-selector"], [data-testid="mode-control"])';
const COMPOSER_BUTTON =
  ':is([data-ts-part="composer-icon"], [data-ts-part="stop-agent"], [data-testid="message-input-attach-button"], [data-testid^="agent-feature-"], [data-testid="workspace-create-submit"], [data-testid="context-window-meter"], button[aria-label^="Context window"], button:is([aria-label="Open agent features"], [aria-label="Start dictation"], [aria-label="Send message"], [aria-label="Stop agent"], [aria-label="Canceling agent"], [aria-label$="Voice mode"]))';
const STOP_BUTTON =
  ':is(button[aria-label="Stop agent"], button[aria-label="Canceling agent"], [data-ts-part="stop-agent"])';
const PERMISSION = '[data-ts-part="permission"]';
const QUESTION = '[data-testid="question-form-card"]';
const PLAN = '[data-testid="permission-plan-card"]';
const CTX = '[data-testid="context-window-details"]';

const CLOCK_MASK = `url("data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16.5 12"/></svg>',
)}")`;
const FOLDER_MASK = `url("data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/></svg>',
)}")`;

const POPOVER_ENTER =
  `:is(:is(${POP}, [data-testid="chat-outline-preview"]):not([style*="opacity: 0"]), ${CTX}[style*="FadeIn"], :is([data-ts-setting-menu], [role="listbox"]):not([hidden]):not([aria-hidden="true"]):not([data-state="closed"]):not([style*="opacity: 0"])):not([style*="-9999"], [style*="FadeOut"])`;

const PRESSABLE_ACTIONS =
  ':is([data-ts-part="primary"], [data-ts-part="secondary"], [data-ts-part="gate-primary"], [data-ts-part="gate-secondary"], [data-ts-part="composer-pill"], [data-ts-set="primary"], [data-ts-set="control"], [data-ts-set="danger"], [data-ts-set="icon-btn"], [data-testid="scroll-to-bottom-button"], [data-testid="parent-agent-callout-open"])';
const OPEN_PROJECT_TILE =
  ':is([data-testid="open-project-submit"], [data-testid="open-project-import-session"], [data-testid="open-project-setup-providers"], [data-testid="open-project-pair-device"])';
const COMMUNITY_LINK =
  ':is([data-testid="community-links-github-star"], [data-testid="community-links-sponsor"], [data-testid="community-links-discord"])';

export const UI_SURFACE_CSS = `
:root {
  --ts-track: color-mix(in srgb, var(--ts-fg, var(--colors-foreground)) 14%, transparent);
  --ts-fg: var(--colors-foreground);
  --ts-muted: var(--colors-foreground-muted);
  --ts-accent: var(--colors-accent);
  --ts-accent-fg: var(--colors-accent-foreground);
  --ts-raised: var(--colors-surface1);
  --ts-control: var(--colors-surface2);
  --ts-sunken: var(--colors-surface0);
  --ts-rule: color-mix(in srgb, var(--colors-border) 68%, transparent);
  --ts-ok: var(--colors-status-success);
  --ts-warn: var(--colors-status-warning);
  --ts-mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
}

/* Extend Paseo's active UI font to React Native Web <Modal> portals outside #root / #overlay-root.
   Use CSS inheritance on portal root instead of a universal '*' rule to avoid full-document style recalculation. */
body > div:not(#root):not(#overlay-root) {
  font-family: var(--paseo-ui-font);
}

/* Keyboard focus ring follows the active theme accent instead of hardcoded green. */
:focus-visible { outline-color: var(--ts-accent, var(--colors-accent)) !important; }

/* Popover entrance animation & crisp dismiss. */
@keyframes ts-pop {
  from { opacity: 0; transform: translateY(2px) scale(0.99); }
  to { opacity: 1; transform: none; }
}
@keyframes ts-pop-shell {
  from { opacity: 0; translate: 0 2px; scale: 0.99; }
  to { opacity: 1; translate: 0 0; scale: 1; }
}
${POPOVER_ENTER} { animation: ts-pop 40ms cubic-bezier(0.16, 1, 0.3, 1) both !important; }
[data-ts-part="plugin-popover"]:not([hidden]):not([aria-hidden="true"]):not([data-state="closed"]):not([style*="opacity: 0"]):not([style*="-9999"]):not([style*="FadeOut"]) {
  animation: ts-pop-shell 40ms cubic-bezier(0.16, 1, 0.3, 1) !important;
}
:is(${POP}, ${CTX}, [data-ts-part="plugin-popover"]) { transform-origin: bottom left; }
${SURFACE_SELECTOR} { transition: none !important; animation-duration: 40ms !important; }
${SURFACE_SELECTOR}:is([hidden], [aria-hidden="true"], [data-state="closed"], [style*="opacity: 0"], [style*="-9999"]),
[data-ts-part="plugin-popover"]:is([hidden], [aria-hidden="true"], [data-state="closed"], [style*="opacity: 0"], [style*="-9999"]),
[data-testid="chat-outline-preview"]:is([hidden], [aria-hidden="true"], [data-state="closed"], [style*="opacity: 0"], [style*="-9999"]) {
  animation: none !important;
  transition: none !important;
}
@media (prefers-reduced-motion: reduce) {
  ${POPOVER_ENTER},
  [data-ts-part="plugin-popover"] { animation: none !important; }
}

/* Unified elevated floating surfaces: pickers, menus, listboxes, Command Center. */
${SURFACE_SELECTOR} {
  border-radius: 12px !important;
  border-color: var(--colors-border) !important;
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.42) !important;
  background-color: var(--ts-control) !important;
}
:root:is(.light, .pluginLight) ${SURFACE_SELECTOR} {
  background-color: var(--ts-raised) !important;
  box-shadow: 0 10px 26px rgba(0, 0, 0, 0.14), 0 1px 3px rgba(0, 0, 0, 0.06) !important;
}
/* Plugin popover outer shells (addComposerPill behavior: popover): frame, shadow & corners only.
   Intentionally never tagged with data-ts-surface so plugin-owned inner controls stay untouched. */
[data-ts-part="plugin-popover"] {
  border-radius: 12px !important;
  border-color: var(--colors-border) !important;
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.42) !important;
}
:root:is(.light, .pluginLight) [data-ts-part="plugin-popover"] {
  box-shadow: 0 10px 26px rgba(0, 0, 0, 0.14), 0 1px 3px rgba(0, 0, 0, 0.06) !important;
}
[data-ts-setting-menu] {
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.2) !important;
}
:root:is(.light, .pluginLight) [data-ts-setting-menu] {
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.12) !important;
}

/* Clean cursor & rounded interactive rows inside popovers/menus (cursor inherits cleanly without '*' bucket). */
${SURFACE_SELECTOR} { cursor: default !important; }
${IN_SURFACE} :is(input, textarea, [contenteditable="true"]) { cursor: text !important; }
${IN_SURFACE} :is(button, [role="button"], [role="menuitem"], [role="checkbox"], [role="option"], [data-menu-item="true"], a[href]):not(:disabled):not([aria-disabled="true"]) {
  cursor: pointer !important;
}
${IN_SURFACE}:not([${TS_PICKER_ATTR}]) :is(button, [role="button"], [role="menuitem"], [role="checkbox"], [role="option"], [data-menu-item="true"], a[href]):not([data-ts-provider]) {
  border-radius: 10px !important;
}
${IN_SURFACE}:not([${TS_PICKER_ATTR}]) :is(button, [role="button"], [role="menuitem"], [role="checkbox"], [role="option"], [data-menu-item="true"], a[href]):not([data-ts-provider]):not(:disabled):not([aria-disabled="true"]):is(:hover, :focus-visible) {
  background-color: color-mix(in srgb, var(--ts-control), var(--ts-fg) 12%) !important;
}
:root:is(.light, .pluginLight) ${IN_SURFACE}:not([${TS_PICKER_ATTR}]) :is(button, [role="button"], [role="menuitem"], [role="checkbox"], [role="option"], [data-menu-item="true"], a[href]):not([data-ts-provider]):not(:disabled):not([aria-disabled="true"]):is(:hover, :focus-visible) {
  background-color: var(--ts-control) !important;
}
/* Avoid double highlight when moving pointer away from Paseo's initial parked keyboard cursor.
   Exclude Paseo 0.19+ native model picker & aria-selected rows so resting cursor never strips arrow-key highlight. */
:root :is(${IN_SURFACE}:not(${POP}):not([${TS_PICKER_ATTR}="models-native"]), ${IN_SURFACE}${POP}:not([${TS_PICKER_ATTR}="models-native"]) > div:nth-child(2)):hover :is([role="menuitem"], [role="checkbox"], [data-menu-item="true"], [data-combobox-option-index] > button):not(:hover):not(:disabled):not([data-ts-picked]):not([aria-selected="true"]) {
  background-color: transparent !important;
}
:is([data-testid$="-backdrop"], [data-ts-part="backdrop"]) { cursor: default !important; }

/* Unified Paseo DropdownMenu / MenuSurface (sidebar display preferences, workspace ⋯ menu, submenus). */
[data-menu-surface="true"] {
  padding: 2px 0 !important;
}
[data-menu-surface="true"] [data-menu-item="true"] {
  min-height: 30px !important;
  padding: 4px 8px !important;
  margin: 1px 4px !important;
  border-radius: 8px !important;
  gap: 8px !important;
}
[data-menu-surface="true"] [data-menu-item="true"] [dir] {
  font-size: 13px !important;
  line-height: 18px !important;
  font-weight: 500 !important;
}
[data-menu-surface="true"] [data-menu-item="true"] [data-ts-menu-val] {
  font-size: 12px !important;
  line-height: 16px !important;
  font-weight: 400 !important;
  color: var(--ts-muted) !important;
}
[data-menu-surface="true"] [data-menu-item="true"] [data-ts-menu-desc] {
  font-size: 11.5px !important;
  line-height: 15px !important;
  font-weight: 400 !important;
  color: var(--ts-muted) !important;
}
[data-menu-surface="true"] [data-menu-item="true"] svg {
  width: 14px !important;
  height: 14px !important;
  flex-shrink: 0;
}
[data-menu-surface="true"] [data-ts-menu-sep] {
  height: 1px !important;
  margin: 4px 8px !important;
  background-color: var(--ts-rule) !important;
}

/* Track panels (Subagents / Tasks / Background work). */
:root ${TRACK_PANEL} [role="menuitem"]:not(:disabled):not([aria-disabled="true"]):is(:hover, :focus-visible) {
  background-color: transparent !important;
}
${TRACK_PANEL} [role="menuitem"] > div { border-radius: 9px !important; }
@supports (corner-shape: squircle) {
  ${TRACK_PANEL} [role="menuitem"] > div { border-radius: 11px !important; corner-shape: squircle; }
}
${TRACK_PANEL} [role="menuitem"]:is(:hover, :focus-visible) > div {
  background-color: color-mix(in srgb, var(--ts-control), var(--ts-fg) 12%) !important;
}
:root:is(.light, .pluginLight) ${TRACK_PANEL} [role="menuitem"]:is(:hover, :focus-visible) > div {
  background-color: var(--ts-control) !important;
}

/* Background tasks panel: status dot + breathing live indicator + 2-line compact grid. */
[data-ts-part="bg-item"] { position: relative; }
[data-ts-part="bg-item"] + [data-ts-part="bg-item"]::before {
  content: "";
  position: absolute;
  top: 0;
  left: 16px;
  right: 16px;
  height: 1px;
  background-color: var(--ts-rule);
}
[data-ts-part="bg-row"] {
  min-height: 52px !important;
  padding: 8px 8px 8px 10px !important;
  gap: 10px !important;
  align-items: center !important;
}
[data-ts-part="bg-row"]::before {
  content: "";
  flex: none;
  align-self: flex-start;
  width: 6px;
  height: 6px;
  margin: 6px 2px 0;
  border-radius: 50%;
  background-color: var(--ts-muted);
  opacity: 0.5;
}
[data-ts-part="bg-row"][data-ts-live]::before {
  background-color: var(--ts-ok);
  opacity: 1;
  animation: ts-bg-live 2s ease-in-out infinite;
}
@keyframes ts-bg-live { 50% { opacity: 0.4; } }
:root[data-ts-doc-hidden="1"] [data-ts-part="bg-row"][data-ts-live]::before { animation-play-state: paused !important; }
@media (prefers-reduced-motion: reduce) {
  [data-ts-part="bg-row"][data-ts-live]::before { animation: none !important; }
}
[data-ts-part="bg-text"] {
  display: grid !important;
  grid-template-columns: minmax(0, 1fr) auto;
  column-gap: 12px;
  row-gap: 2px;
  align-items: baseline;
}
[data-ts-part="bg-text"] > [dir] {
  line-height: 18px !important;
  white-space: nowrap !important;
  overflow: hidden;
  text-overflow: ellipsis;
}
[data-ts-part="bg-title"] {
  grid-column: 1;
  grid-row: 1;
  font-size: 13px !important;
  font-weight: 500 !important;
  color: var(--ts-fg) !important;
}
[data-ts-part="bg-facts"] {
  grid-column: 2;
  grid-row: 1;
  font-size: 12px !important;
  color: var(--ts-muted) !important;
  font-variant-numeric: tabular-nums;
}
[data-ts-part="bg-cmd"] {
  grid-column: 1 / -1;
  font-family: var(--ts-mono) !important;
  font-size: var(--ts-code, 12px) !important;
  color: var(--ts-muted) !important;
}
[data-ts-part="bg-error"] {
  grid-column: 1 / -1;
  font-size: 12px !important;
  color: var(--colors-status-danger) !important;
}
[data-ts-part="bg-row"] > button {
  flex: none;
  height: 24px !important;
  min-height: 24px !important;
  padding: 0 10px !important;
  border: 1px solid var(--ts-rule) !important;
}
[data-ts-part="bg-row"] > button [dir] {
  font-size: 12px !important;
  font-weight: 500 !important;
  color: var(--ts-muted) !important;
}
[data-ts-part="bg-row"] > button:not(:disabled):is(:hover, :focus-visible) [dir] {
  color: var(--colors-status-danger) !important;
}

/* Workspace hover card menu rows inset cleanly inside rounded card. */
[data-testid="workspace-hover-card"] { padding: 4px !important; }
[data-testid="workspace-hover-card"] > * { min-height: 28px !important; padding: 0 8px !important; gap: 8px !important; align-items: center !important; }
[data-testid="workspace-hover-card"] > :first-child { min-height: 0 !important; padding: 8px 8px 6px !important; }
[data-testid="workspace-hover-card"] > :empty { min-height: 0 !important; height: 1px !important; margin: 4px 0 !important; padding: 0 !important; background-color: var(--ts-rule) !important; }
[data-testid="workspace-hover-card"] svg { width: 14px !important; height: 14px !important; flex-shrink: 0; }
[data-testid="workspace-hover-card"] [dir] { font-size: 13px !important; line-height: 18px !important; }
[data-testid="workspace-hover-card"] > :first-child [dir] { font-weight: 600 !important; color: var(--ts-fg) !important; }

/* Command Center inset rows + accent match highlights. */
[data-testid="command-center-panel"] [dir] > span[class*="unistyles"]:not([data-testid]) {
  background-color: transparent !important;
  color: var(--ts-accent) !important;
}
[data-testid="command-center-panel"] button:not([data-testid^="command-center-tab-"]) {
  margin: 0 6px !important;
  padding: 8px 10px !important;
  border-radius: 7px !important;
}

/* Standard combobox pickers (Modes, Host picker, etc.): concentric 4px inset rows, 7px radius. */
${MENU_PICKER} > div:first-child > div { padding: 6px 12px !important; }
${MENU_PICKER} > div:nth-child(2) { padding-top: 4px !important; padding-bottom: 4px !important; }
${MENU_PICKER} > div:nth-child(2) button {
  min-height: 30px !important;
  margin: 1px 6px !important;
  padding: 0 8px !important;
}
${POP}:not([${TS_PICKER_ATTR}="models"]):not([${TS_PICKER_ATTR}="models-native"]) button { border-radius: 7px !important; }
:is(${MENU_PICKER} > div:nth-child(2) button, [data-ts-part="menu"] [role="menuitem"]) > div:nth-child(2) > :first-child,
[data-testid="command-center-panel"] button > div > div:first-child > div:nth-child(2) > :first-child {
  font-size: 13px !important;
  font-weight: 500 !important;
}
/* Sidebar & Settings Host Switcher popover: compact inset rows, crisp 13px typography & soft inset dividers. */
[data-ts-part="host-menu"] > div:first-child > div {
  padding: 4px !important;
}
[data-ts-part="host-menu"] {
  padding: 4px !important;
  min-width: 224px !important;
  max-width: 312px !important;
}
[data-ts-part="host-menu"] [data-ts-host-divider] {
  border-color: var(--ts-rule) !important;
  margin-left: 6px !important;
  margin-right: 6px !important;
}
:is([data-testid^="sidebar-host-row-"], [data-testid="sidebar-host-add"], [data-ts-host-item]) {
  min-height: 30px !important;
  padding: 6px 8px !important;
  margin: 1px 0 !important;
  border-radius: 8px !important;
  gap: 8px !important;
}
:is([data-testid^="sidebar-host-row-"], [data-testid="sidebar-host-add"], [data-ts-host-item]) [dir] {
  font-size: 13px !important;
  line-height: 18px !important;
  font-weight: 500 !important;
}
[data-ts-host-item="row"] [data-ts-host-sub],
[data-testid^="sidebar-host-row-"] [data-ts-host-sub] {
  font-size: 11.5px !important;
  line-height: 15px !important;
  font-weight: 400 !important;
  color: var(--ts-muted) !important;
}
[data-ts-host-item="row"] [data-ts-host-meta],
[data-testid^="sidebar-host-row-"] [data-ts-host-meta] {
  font-size: 11.5px !important;
  line-height: 16px !important;
  font-weight: 400 !important;
  color: var(--ts-muted) !important;
  font-variant-numeric: tabular-nums;
}
:is([data-testid^="sidebar-host-row-"], [data-testid="sidebar-host-add"], [data-ts-host-item]) svg {
  width: 14px !important;
  height: 14px !important;
  flex-shrink: 0;
}

/* Queued messages: dashed row with clock icon, Queued/已排队 badge & quiet 26px actions. */
[data-ts-part="queued"] {
  min-height: 36px !important;
  padding: 0 6px 0 12px !important;
  gap: 8px !important;
  align-items: center !important;
  box-sizing: border-box !important;
  border: 1px dashed var(--ts-rule) !important;
  border-radius: 12px !important;
  background-color: transparent !important;
}
[data-ts-part="queued"]::before {
  content: "";
  order: -2;
  flex-shrink: 0;
  width: 13px;
  height: 13px;
  background-color: var(--ts-muted);
  -webkit-mask: ${CLOCK_MASK} center / contain no-repeat;
  mask: ${CLOCK_MASK} center / contain no-repeat;
}
[data-ts-part="queued"]::after {
  content: "Queued";
  order: -1;
  flex-shrink: 0;
  font-size: 11px;
  color: var(--ts-muted);
}
:root[data-ts-lang="zh"] [data-ts-part="queued"]::after { content: "已排队"; }
[data-ts-part="queued"] > div:first-child {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-size: 13px !important;
  color: var(--ts-fg) !important;
}
[data-ts-part="queued"] > div:last-child { gap: 0 !important; align-items: center !important; }
[data-ts-part="queued"] > div:last-child > * {
  width: 26px !important;
  height: 26px !important;
  min-width: 0 !important;
  border: 0 !important;
  border-radius: 8px !important;
  background-color: transparent !important;
  box-shadow: none !important;
}
[data-ts-part="queued"] > div:last-child > * * { background-color: transparent !important; }
[data-ts-part="queued"] > div:last-child > *:hover { background-color: var(--ts-control) !important; }
[data-ts-part="queued"] > div:last-child svg { width: 14px !important; height: 14px !important; }
[data-ts-part="queued"] > div:last-child :is(svg, svg *) { stroke: var(--ts-muted) !important; }
[data-ts-part="queued"] > div:last-child > :last-child :is(svg, svg *) { stroke: var(--ts-accent) !important; }
[data-ts-part="queued"] > div:last-child > :last-child:is(:disabled, [aria-disabled="true"]) :is(svg, svg *) { stroke: var(--ts-muted) !important; }
[data-ts-part="queued"] > div:last-child > :is(:disabled, [aria-disabled="true"]) { opacity: 0.45 !important; }
[data-ts-part="queued"] > div:last-child > :is(:disabled, [aria-disabled="true"]):hover { background-color: transparent !important; }

/* Composer box, chips, icon controls, hidden ⌘L shortcut hint & slash autocomplete popover. */
[data-ts-part="composer"] {
  border-radius: 14px !important;
  padding: 13px 10px 10px 16px !important;
  gap: 18px !important;
}
[data-testid="composer-fullscreen"] [data-ts-part="composer"] {
  padding: 0 !important;
  gap: 0 !important;
  border-radius: 0 !important;
}
[data-ts-part="composer"] > div:last-child { margin-right: 0 !important; }
[data-testid="message-input-root"] textarea {
  field-sizing: content !important;
  height: auto !important;
  min-height: 21px !important;
}
[data-ts-part="input-extra"] { display: none !important; }
:is([data-testid^="composer-"][data-testid$="-attachment-pill"], [data-testid="composer-pending-file-attachment"]) {
  border-radius: 10px !important;
}
${CHIP} {
  height: 25px !important;
  padding: 0 8px !important;
  border-radius: 8px !important;
}
[data-ts-part="chip"] * {
  font-size: 13px !important;
  font-weight: 500 !important;
}
:root[data-ts-hide-chevrons="true"] [data-ts-part="chip"] > div > div:last-child:nth-child(3) {
  display: none !important;
}
[data-testid="agent-thinking-selector"][data-ts-thinking-label] {
  display: inline-flex !important;
  flex-direction: row !important;
  align-items: center !important;
  width: auto !important;
  min-width: auto !important;
  padding: 0 8px !important;
  gap: 5px !important;
}
[data-testid="agent-thinking-selector"][data-ts-thinking-label]::after {
  content: attr(data-ts-thinking-label);
  font-size: 13px !important;
  font-weight: 500 !important;
  line-height: 1 !important;
  white-space: nowrap !important;
  color: var(--ts-fg, currentColor) !important;
}
${CHIP}:hover { background-color: var(--ts-control) !important; }
[data-testid="message-input-root"] ${COMPOSER_BUTTON} {
  width: 26px !important;
  min-width: 26px !important;
  height: 26px !important;
  border-radius: 8px !important;
}
[data-testid="message-input-root"] :is([data-ts-part="composer-icon"], [data-testid="message-input-attach-button"]) {
  padding: 0 !important;
}
[data-testid="message-input-root"] :is([data-ts-part="composer-icon"], [data-testid="message-input-attach-button"]) > div {
  width: 100% !important;
  height: 100% !important;
  border-radius: inherit !important;
}
[data-testid="message-input-root"] :is([data-testid="context-window-meter"], button[aria-label^="Context window"]) {
  border-radius: 999px !important;
}
${STOP_BUTTON} {
  width: 26px !important;
  min-width: 26px !important;
  height: 26px !important;
  border-radius: 8px !important;
  background-color: var(--ts-control) !important;
  border: 1px solid var(--ts-rule) !important;
  box-shadow: none !important;
  padding: 0 !important;
  overflow: hidden !important;
}
${STOP_BUTTON}:hover {
  background-color: color-mix(in srgb, var(--ts-control), var(--ts-fg) 10%) !important;
}
${STOP_BUTTON} > div {
  width: 100% !important;
  height: 100% !important;
  border-radius: inherit !important;
  background-color: transparent !important;
  border: 0 !important;
  box-shadow: none !important;
}
${STOP_BUTTON} :is(svg, svg *) {
  stroke: var(--ts-fg) !important;
}
${STOP_BUTTON} svg rect {
  fill: var(--ts-fg) !important;
}
${STOP_BUTTON} svg {
  width: 11px !important;
  height: 11px !important;
}
${STOP_BUTTON} [role="progressbar"] svg {
  width: 14px !important;
  height: 14px !important;
}
${STOP_BUTTON} > div:empty,
${STOP_BUTTON} > div > div:empty {
  background-color: var(--ts-fg) !important;
}
:is([data-testid="subagents-track-header"], [data-testid="background-work"], [data-testid="composer-diff-stat-pill"], [data-testid="composer-parent-agent-pill"]) {
  height: 24px !important;
  min-height: 24px !important;
  padding: 0 10px !important;
  border-radius: 999px !important;
  border-color: var(--ts-rule) !important;
}
[data-testid="composer-parent-agent-pill"] {
  padding-left: 6px !important;
  background-color: var(--colors-surface0) !important;
  box-shadow: 0 0 0 4px var(--colors-surface0);
}
:is([data-testid="background-work"], [data-testid="composer-parent-agent-pill"]) [dir] {
  font-size: 12px !important;
}
/* Plugin composer pills (registered via addComposerPill inside composer-track-scroll above the composer). */
:is([data-ts-part="composer-pill"], ${TRACK_PLUGIN_PILL}) {
  box-sizing: border-box !important;
  height: 26px !important;
  min-height: 26px !important;
  padding: 0 9px !important;
  gap: 5px !important;
  border-radius: 999px !important;
  border-color: var(--ts-rule) !important;
  background-color: var(--ts-raised) !important;
}
:is([data-ts-part="composer-pill"], ${TRACK_PLUGIN_PILL}):not(:disabled):not([aria-disabled="true"]):hover {
  background-color: var(--ts-control) !important;
  border-color: color-mix(in srgb, var(--ts-muted) 42%, transparent) !important;
}
:is([data-ts-part="composer-pill"], ${TRACK_PLUGIN_PILL}):is([aria-expanded="true"], [data-state="open"]) {
  border-color: color-mix(in srgb, var(--ts-muted) 42%, transparent) !important;
}
:is([data-ts-part="composer-pill"], ${TRACK_PLUGIN_PILL}) [dir] {
  font-size: 12px !important;
  line-height: 16px !important;
  font-weight: 500 !important;
  font-variant-numeric: tabular-nums;
}
[data-ts-pill-chev] svg,
svg[data-ts-pill-chev],
[data-testid="composer-track-scroll"] [data-testid="plugin-button-chevron"] svg {
  width: 11px !important;
  height: 11px !important;
  opacity: 0.6;
}
:root[data-ts-hide-chevrons="true"] :is([data-ts-pill-chev], [data-testid="composer-track-scroll"] [data-testid="plugin-button-chevron"]) {
  display: none !important;
}
[data-testid="parent-agent-callout"] {
  border-radius: 12px !important;
  border-color: var(--ts-rule) !important;
  padding: 8px 8px 8px 14px !important;
}
[data-testid="parent-agent-callout-open"] {
  height: 28px !important;
  min-height: 28px !important;
  padding: 0 12px !important;
  border-radius: 8px !important;
  background-color: transparent !important;
  border: 1px solid var(--ts-rule) !important;
}
[data-testid="parent-agent-callout-open"] [dir] {
  font-size: 13px !important;
  font-weight: 500 !important;
}
[data-testid="agent-timeline-sync-error"] {
  padding: 6px 6px 6px 14px !important;
  gap: 12px !important;
  border-radius: 12px !important;
}
[data-testid="agent-timeline-sync-error"] > [dir] { font-size: 13px !important; }

/* Expanded native tool-call group, turn-summary & tool-call badge disclosure chrome.
   RNW does not project accessibilityState.expanded to aria-expanded on web, so web.ts
   maintains a lightweight data-ts-expanded attribute instead of relational CSS selectors
   that would trigger style invalidations during streaming tool-call insertions. */
[data-testid="tool-call-group"][${TS_EXPANDED_ATTR}] {
  margin-left: 0 !important;
  margin-right: 0 !important;
  background-color: color-mix(in srgb, var(--ts-raised) 74%, var(--colors-surface0)) !important;
  border: 1px solid var(--ts-rule) !important;
  border-radius: 12px !important;
  overflow: hidden !important;
}
[data-testid="tool-call-group"][${TS_EXPANDED_ATTR}] > div:first-child {
  background-color: color-mix(in srgb, var(--ts-control) 65%, var(--ts-raised)) !important;
  border: 0 !important;
  border-bottom: 1px solid var(--ts-rule) !important;
  border-radius: 0 !important;
  padding: 2px 4px !important;
}
[data-testid="tool-call-group"] > div + div {
  background-color: transparent !important;
  border: 0 !important;
  padding: 4px 4px 6px !important;
}
[data-testid="tool-call-group"] > div + div > div {
  scrollbar-width: thin;
  scrollbar-color: color-mix(in srgb, var(--ts-muted) 36%, transparent) transparent;
}
[data-testid="turn-summary"][${TS_EXPANDED_ATTR}] {
  margin-left: 0 !important;
  margin-right: 0 !important;
}
[data-testid="turn-summary"][${TS_EXPANDED_ATTR}] > div {
  background-color: color-mix(in srgb, var(--ts-control) 65%, var(--ts-raised)) !important;
  border: 1px solid var(--ts-rule) !important;
  border-radius: 10px !important;
  padding: 2px 4px !important;
}
[data-testid="tool-call-badge"][${TS_EXPANDED_ATTR}] > div:first-child {
  background-color: color-mix(in srgb, var(--ts-control) 55%, var(--ts-raised)) !important;
  border-color: var(--ts-rule) !important;
  border-top-left-radius: 10px !important;
  border-top-right-radius: 10px !important;
}
[data-testid="tool-call-badge"] > div + div {
  border-color: var(--ts-rule) !important;
  border-bottom-left-radius: 10px !important;
  border-bottom-right-radius: 10px !important;
}

/* Slash command autocomplete popup with smooth height glide. */
${SLASH} > div {
  background-color: var(--ts-raised) !important;
  border: 1px solid var(--colors-border) !important;
  border-radius: 16px !important;
  padding: 0 4px !important;
  min-height: 0 !important;
  gap: 0 !important;
  overflow: hidden !important;
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.34) !important;
}
:root:is(.light, .pluginLight) ${SLASH} > div {
  box-shadow: 0 10px 26px rgba(0, 0, 0, 0.14) !important;
}
${SLASH} > div > div {
  background-color: transparent !important;
  border-width: 0 !important;
  border-radius: 0 !important;
  box-shadow: none !important;
}
${SLASH} > div[data-ts-glide] {
  transition: height ${SLASH_GLIDE_MS}ms cubic-bezier(0.2, 0.8, 0.2, 1) !important;
}
[data-ts-part="slash-list"] > div > div { padding: 0 !important; }
[data-ts-part="slash-list"] > div > div > [aria-label] {
  min-height: 32px !important;
  padding: 0 10px !important;
  border-radius: 11px !important;
}
[data-ts-part="slash-list"] > div > div > [aria-label] > :nth-child(2) {
  font-size: 13px !important;
  font-weight: 500 !important;
  color: var(--ts-fg) !important;
}

/* Scroll-to-bottom button, tooltips, outline preview, context & turn metrics cards. */
[data-testid="scroll-to-bottom-button"] {
  width: 36px !important;
  height: 36px !important;
  margin: 6px !important;
  border: 1px solid var(--ts-rule) !important;
  background-color: var(--ts-control) !important;
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.28) !important;
}
:root:is(.light, .pluginLight) [data-testid="scroll-to-bottom-button"] {
  background-color: var(--ts-raised) !important;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.12) !important;
}
[data-testid="scroll-to-bottom-button"]:hover {
  background-color: color-mix(in srgb, var(--ts-control), var(--ts-fg) 12%) !important;
}
:root:is(.light, .pluginLight) [data-testid="scroll-to-bottom-button"]:hover {
  background-color: var(--ts-control) !important;
}
[data-testid="scroll-to-bottom-button"] svg { width: 16px !important; height: 16px !important; }
[role="tooltip"] {
  padding: 5px 8px !important;
  border-radius: 8px !important;
  border: 1px solid var(--colors-border) !important;
  background-color: var(--ts-control) !important;
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.32) !important;
}
:root:is(.light, .pluginLight) [role="tooltip"] {
  background-color: var(--ts-raised) !important;
  box-shadow: 0 6px 16px rgba(0, 0, 0, 0.10), 0 1px 2px rgba(0, 0, 0, 0.05) !important;
}
[role="tooltip"] > div {
  gap: 6px !important;
  align-items: center !important;
}
[role="tooltip"] [dir] {
  font-size: 12px !important;
  line-height: 16px !important;
  color: var(--ts-fg) !important;
}
[role="tooltip"] > div > [dir] + div {
  padding: 1px 5px !important;
  border-radius: 5px !important;
}
[role="tooltip"] > div > [dir] + div [dir] {
  font-size: 11px !important;
  line-height: 14px !important;
  color: var(--ts-muted) !important;
}
:is([data-testid="workspace-archived-toast"], [data-testid="workspace-selection-toast"], [data-ts-part="toast-shell"]) {
  border-radius: 12px !important;
  border-color: var(--colors-border) !important;
  background-color: var(--ts-control) !important;
  box-shadow: 0 10px 26px rgba(0, 0, 0, 0.34) !important;
}
:root:is(.light, .pluginLight) :is([data-testid="workspace-archived-toast"], [data-testid="workspace-selection-toast"], [data-ts-part="toast-shell"]) {
  background-color: var(--ts-raised) !important;
  box-shadow: 0 8px 22px rgba(0, 0, 0, 0.12), 0 1px 3px rgba(0, 0, 0, 0.06) !important;
}
:is([data-testid="app-toast-message"], [data-testid="app-toast-message"] [dir]) {
  font-size: 13px !important;
  line-height: 18px !important;
  color: var(--ts-fg) !important;
}
[data-testid^="chat-outline-tick-"][aria-selected="true"] > div {
  background-color: var(--ts-accent) !important;
}
[data-testid="chat-outline-preview"],
${CTX},
[data-testid="turn-metrics-details"] {
  border-radius: 12px !important;
  border: 1px solid var(--colors-border) !important;
  box-shadow: 0 10px 26px rgba(0, 0, 0, 0.34) !important;
}
[data-testid="chat-outline-preview"] { background-color: var(--ts-raised) !important; }
[data-ts-part="outline-preview"],
[data-ts-part="outline-preview"] [dir] { font-size: 13px !important; }
[data-testid="turn-metrics-details"] {
  padding: 14px !important;
  gap: 10px !important;
  font-variant-numeric: tabular-nums;
}
[data-testid="turn-metrics-details"] > :first-child {
  font-size: 11px !important;
  font-weight: 600 !important;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--ts-muted) !important;
}
:root:is(.light, .pluginLight) :is([data-testid="chat-outline-preview"], ${CTX}, [data-testid="turn-metrics-details"]) {
  background-color: var(--ts-raised) !important;
  box-shadow: 0 8px 22px rgba(0, 0, 0, 0.12) !important;
}

/* Permission, Question & Plan cards: unified 28px action buttons, sunken diff well & crisp focus. */
${PERMISSION}, ${QUESTION} {
  padding: 12px 14px !important;
  border-color: var(--ts-rule) !important;
  border-radius: 12px !important;
}
${PERMISSION} > div:first-child, [data-testid="question-form-current-question"] {
  font-weight: 500 !important;
  color: var(--ts-fg) !important;
}
[data-testid="question-form-current-question"] .enrm-text > p {
  font-weight: 500 !important;
  color: var(--ts-fg) !important;
}
${QUESTION} [role="radio"] > div > div:nth-child(2) > :first-child .enrm-text > p {
  color: var(--ts-fg) !important;
}
[data-testid="question-form-option-description"] .enrm-text > p {
  font-size: 12px !important;
  line-height: 18px !important;
}
[data-ts-part="permission-body"] > div > div:first-child {
  background-color: var(--ts-sunken) !important;
  border: 1px solid var(--ts-rule) !important;
  border-radius: 8px !important;
  overflow: hidden !important;
}
[data-testid="permission-request-question"] {
  font-size: 12px !important;
  margin: 0 !important;
}
${PERMISSION} > div:last-child,
${QUESTION} > div:last-child,
${PLAN} > div:last-child > div:last-child {
  justify-content: flex-end !important;
  align-items: center !important;
}
${PRESSABLE_ACTIONS} {
  transition: transform 160ms cubic-bezier(0.23, 1, 0.32, 1), background-color 120ms ease, opacity 120ms ease;
}
${PRESSABLE_ACTIONS}:not(:disabled):not([aria-disabled="true"]):active {
  transform: scale(0.97);
}
@media (prefers-reduced-motion: reduce) {
  ${PRESSABLE_ACTIONS}:active { transform: none; }
}
:is([data-ts-part="primary"], [data-ts-part="secondary"]) {
  box-sizing: border-box !important;
  height: 28px !important;
  min-height: 28px !important;
  padding: 0 12px !important;
  border-radius: 8px !important;
  align-items: center !important;
  justify-content: center !important;
}
[data-ts-part="primary"] *, [data-ts-part="secondary"] * {
  font-size: 13px !important;
  font-weight: 500 !important;
}
[data-ts-part="primary"] {
  background-color: var(--ts-accent) !important;
  border-color: var(--ts-accent) !important;
}
[data-ts-part="primary"] * {
  color: var(--ts-accent-fg) !important;
  font-weight: 600 !important;
}
[data-ts-part="primary"] :is(svg, svg *) { stroke: var(--ts-accent-fg) !important; }
[data-ts-part="primary"][aria-disabled="true"] { opacity: 0.45 !important; }
[data-ts-part="primary"]:not([aria-disabled="true"]):hover {
  background-color: color-mix(in srgb, var(--ts-accent), var(--ts-fg) 12%) !important;
  border-color: transparent !important;
}
[data-ts-part="secondary"] {
  background-color: transparent !important;
  border-color: var(--ts-rule) !important;
}
[data-ts-part="secondary"]:not([aria-disabled="true"]):hover {
  background-color: var(--ts-control) !important;
}
${QUESTION} [role="radio"] { padding: 7px 10px !important; }
${QUESTION} [role="radio"][aria-checked="true"] { background-color: var(--ts-control) !important; }
${QUESTION} [role="radio"] > div > div:first-child { width: 14px !important; height: 14px !important; margin-top: 4px !important; }
${QUESTION} [role="radio"][aria-checked="true"] > div > div:first-child {
  border-color: var(--ts-accent) !important;
  background-color: var(--ts-accent) !important;
  box-shadow: inset 0 0 0 3px var(--ts-control) !important;
}
${QUESTION} [role="radio"] > div > div:nth-child(2) > :first-child { color: var(--ts-fg) !important; }
${QUESTION} [role="radio"] > div > div:nth-child(2) > :nth-child(2):not([data-testid="question-form-option-preview"]) {
  font-size: 12px !important;
  line-height: 18px !important;
}
${PLAN} {
  border-radius: 12px !important;
  padding: 0 !important;
  gap: 0 !important;
  border-color: var(--ts-rule) !important;
  overflow: hidden !important;
}
${PLAN} > button:first-child {
  padding: 12px 16px !important;
  border-bottom: 1px solid var(--ts-rule) !important;
}
[data-ts-part="plan-head"] * { font-weight: 600 !important; }
${PLAN} > div:nth-child(2) { padding: 14px 16px !important; }
${PLAN} > div:last-child {
  padding: 10px 16px 12px !important;
  border-top: 1px solid var(--ts-rule) !important;
}

/* Native Paseo Add Project & Usage modals: frame, segmented tabs, quiet fields, pick-list & usage cards. */
[data-ts-part="dialog"] {
  border-color: var(--ts-rule) !important;
  border-radius: 12px !important;
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.42) !important;
}
:root:is(.light, .pluginLight) [data-ts-part="dialog"] {
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.14) !important;
}
:is([data-ts-part="dialog-head"], [data-ts-part="dialog-foot"]) { border-color: var(--ts-rule) !important; }
[data-ts-part="dialog-head"] button { border-radius: 6px !important; }
[data-ts-part="dialog-head"] button:hover { background-color: var(--ts-control) !important; }
[data-testid="add-project-flow-tabs"] {
  height: auto !important;
  padding: 2px !important;
  gap: 2px !important;
  border-radius: 10px !important;
  background-color: var(--ts-track) !important;
}
[data-testid^="add-project-flow-tab-"] { border-radius: 8px !important; }
[data-testid^="add-project-flow-tab-"][aria-selected="true"] {
  background-color: color-mix(in srgb, var(--ts-control), var(--ts-fg) 10%) !important;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.25);
}
:root:is(.light, .pluginLight) [data-testid^="add-project-flow-tab-"][aria-selected="true"] {
  background-color: var(--colors-surface0) !important;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.12), 0 0 0 1px var(--ts-rule);
}
[data-testid^="add-project-flow-tab-"] [dir] { font-size: 13px !important; }
[data-testid^="add-project-flow-tab-"][aria-selected="true"] [dir] {
  color: var(--ts-fg) !important;
  font-weight: 500 !important;
}
[data-ts-part="field"] {
  background-color: transparent !important;
  border-color: var(--ts-rule) !important;
  border-radius: 8px !important;
}
[data-ts-part="field"]:focus-within {
  border-color: var(--ts-accent) !important;
  box-shadow: none !important;
  outline: none !important;
}
[data-ts-part="field"] input { outline: none !important; }
[data-testid="add-project-flow-browse"][data-ts-part="secondary"] {
  height: 32px !important;
  min-height: 32px !important;
}
[data-ts-part="pick-list"] {
  padding: 4px !important;
  background-color: transparent !important;
  border-color: var(--ts-rule) !important;
  border-radius: 10px !important;
}
:is([data-testid^="add-project-flow-folder-"], [data-testid^="add-project-flow-repository-"]) {
  padding: 8px 10px !important;
  gap: 10px !important;
  border-width: 0 !important;
  border-radius: 8px !important;
}
:is([data-testid^="add-project-flow-folder-"], [data-testid^="add-project-flow-repository-"]):hover {
  background-color: var(--ts-control) !important;
}
[data-ts-part="pick-text"] > :first-child {
  font-size: 13px !important;
  font-weight: 500 !important;
  color: var(--ts-fg) !important;
}
[data-ts-part="pick-path"] {
  font-family: var(--ts-mono) !important;
  font-size: var(--ts-code, 12px) !important;
}
[data-testid="add-project-flow-location"] {
  background-color: transparent !important;
  border: 1px solid var(--ts-rule) !important;
  border-radius: 8px !important;
}
[data-testid="add-project-flow-location"]:hover { background-color: var(--ts-control) !important; }
[data-ts-part="usage-card"] {
  background-color: transparent !important;
  border-color: var(--ts-rule) !important;
  border-radius: 10px !important;
}
[data-ts-part="usage-name"] {
  font-size: 13px !important;
  font-weight: 500 !important;
  color: var(--ts-fg) !important;
}
[data-ts-part="usage-card"] [data-ts-part="usage-plan"] {
  background-color: transparent !important;
  border-color: var(--ts-rule) !important;
}
[data-ts-part="usage-plan"] > div { font-size: 11px !important; }
[data-ts-part="usage-card"] [data-testid="usage-refresh"] {
  opacity: 0.4;
  transition: opacity 120ms ease-out;
}
[data-ts-part="usage-card"]:is(:hover, :focus-within) [data-testid="usage-refresh"] { opacity: 1; }
[data-testid="usage-login-error"] { color: var(--colors-status-danger) !important; }
[data-ts-part="usage-card"] [data-testid^="usage-pin-"][role="checkbox"] {
  margin: 0 -8px !important;
  padding: 6px 8px !important;
  border-radius: 8px !important;
}
[data-ts-part="usage-card"] [data-testid^="usage-pin-"][role="checkbox"]:hover {
  background-color: var(--ts-control) !important;
}
[data-ts-part="limit-body"] { gap: 6px !important; }
[data-ts-part="limit-body"] > div:first-child > div:nth-child(2),
[data-ts-part="limit-body"] > div:last-child {
  font-variant-numeric: tabular-nums;
}
[data-ts-part="limit-bar"] {
  height: 4px !important;
  border-radius: 999px !important;
  background-color: var(--ts-track) !important;
}
[data-ts-part="limit-bar"] > div { border-radius: 999px !important; }

/* Settings left navigation sidebar: inset hairlines, crisp section labels, host pill & active indicator. */
nav[data-testid="settings-sidebar"] [data-ts-set-nav="header"] {
  border-bottom-color: transparent !important;
  background-image: linear-gradient(var(--ts-rule), var(--ts-rule));
  background-size: calc(100% - 20px) 1px;
  background-position: center bottom;
  background-repeat: no-repeat;
}
nav[data-testid="settings-sidebar"] [data-ts-set-nav="section"] {
  font-size: 11.5px !important;
  font-weight: 600 !important;
  letter-spacing: 0.03em;
  color: var(--ts-muted) !important;
}
nav[data-testid="settings-sidebar"] [data-ts-set-nav="host-trigger"] {
  min-height: 32px !important;
  border-radius: 8px !important;
  border: 1px solid var(--ts-rule) !important;
  background-color: color-mix(in srgb, var(--ts-fg) 3.5%, transparent) !important;
  transition: background-color 110ms ease, border-color 110ms ease;
}
nav[data-testid="settings-sidebar"] [data-ts-set-nav="host-trigger"]:hover {
  background-color: color-mix(in srgb, var(--ts-fg) 7%, transparent) !important;
  border-color: color-mix(in srgb, var(--ts-muted) 42%, transparent) !important;
}
nav[data-testid="settings-sidebar"] [data-ts-set-nav="host-trigger"] [dir] {
  font-size: 13px !important;
  font-weight: 500 !important;
}
nav[data-testid="settings-sidebar"] [data-ts-set-nav="item"] {
  position: relative;
  min-height: 30px !important;
  border-radius: 8px !important;
  transition: background-color 100ms ease, color 100ms ease;
}
nav[data-testid="settings-sidebar"] [data-ts-set-nav="item"] [dir] {
  font-size: 13px !important;
  line-height: 18px !important;
}
nav[data-testid="settings-sidebar"] [data-ts-set-nav="item"] svg {
  width: 15px !important;
  height: 15px !important;
  flex-shrink: 0;
}
nav[data-testid="settings-sidebar"] [data-ts-set-nav="item"]:not([data-ts-set-nav-active]):hover {
  background-color: var(--colors-surface-sidebar-hover) !important;
}
nav[data-testid="settings-sidebar"] [data-ts-set-nav="item"][data-ts-set-nav-active] {
  background-color: var(--colors-surface-sidebar-selected) !important;
}
nav[data-testid="settings-sidebar"] [data-ts-set-nav="item"][data-ts-set-nav-active] [dir] {
  font-weight: 600 !important;
  color: var(--ts-fg) !important;
}
nav[data-testid="settings-sidebar"] [data-ts-set-nav="item"][data-ts-set-nav-active]::before {
  content: "";
  position: absolute;
  left: -4px;
  top: 7px;
  bottom: 7px;
  width: 2.5px;
  border-radius: 999px;
  background-color: var(--ts-accent);
}

/* Settings detail pane & universal dialogs: tailored cards, tinted controls, switches, tabs & fields. */
[data-ts-set="page-title"] {
  font-size: 22px !important;
  font-weight: 600 !important;
  letter-spacing: -0.02em;
  color: var(--ts-fg) !important;
}
[data-ts-set="section-title"] {
  font-size: 12px !important;
  font-weight: 600 !important;
  letter-spacing: 0.02em;
  color: var(--ts-muted) !important;
}
[data-ts-set="card"] {
  border-radius: 12px !important;
  border-color: var(--ts-rule) !important;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.22) !important;
}
:root:is(.light, .pluginLight) [data-ts-set="card"] {
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04) !important;
}
[data-ts-set="card"] [data-ts-set-divider] {
  border-color: var(--ts-rule) !important;
}
[data-ts-set="control"] {
  box-sizing: border-box !important;
  height: 30px !important;
  min-height: 30px !important;
  padding: 0 10px !important;
  border-radius: 8px !important;
  border: 1px solid var(--ts-rule) !important;
  background-color: var(--ts-control) !important;
}
[data-ts-set="control"]:not(:disabled):not([aria-disabled="true"]):hover {
  background-color: color-mix(in srgb, var(--ts-control), var(--ts-fg) 7%) !important;
  border-color: color-mix(in srgb, var(--ts-muted) 42%, transparent) !important;
}
[data-ts-set="control"] [dir],
[data-ts-set="primary"] [dir],
[data-ts-set="danger"] [dir] {
  font-size: 13px !important;
  font-weight: 500 !important;
}
[data-ts-set="primary"] {
  box-sizing: border-box !important;
  height: 30px !important;
  min-height: 30px !important;
  padding: 0 12px !important;
  border-radius: 8px !important;
  background-color: var(--ts-accent) !important;
  border-color: var(--ts-accent) !important;
}
[data-ts-set="primary"] * {
  color: var(--ts-accent-fg) !important;
  font-weight: 600 !important;
}
[data-ts-set="primary"] :is(svg, svg *) { stroke: var(--ts-accent-fg) !important; }
[data-ts-set="primary"]:not(:disabled):not([aria-disabled="true"]):hover {
  background-color: color-mix(in srgb, var(--ts-accent), var(--ts-fg) 12%) !important;
  border-color: transparent !important;
}
[data-ts-set="danger"] {
  box-sizing: border-box !important;
  height: 30px !important;
  min-height: 30px !important;
  padding: 0 10px !important;
  border-radius: 8px !important;
}
[data-ts-set="danger"]:not(:disabled):not([aria-disabled="true"]):hover {
  background-color: color-mix(in srgb, var(--colors-status-danger) 14%, transparent) !important;
  border-color: color-mix(in srgb, var(--colors-status-danger) 42%, transparent) !important;
}
[data-ts-set="icon-btn"] {
  border-radius: 8px !important;
}
[data-ts-set="icon-btn"]:not(:disabled):not([aria-disabled="true"]):hover {
  background-color: var(--ts-control) !important;
}
/* Segmented tab bars inside Settings, Dialogs, Schedules & New Workspace. */
:is([data-testid="settings-detail-pane"], [role="dialog"]) [role="tablist"]:not([data-testid="add-project-flow-tabs"]),
[data-testid="schedules-status-filter"],
[data-testid="new-workspace-ref-picker-tabs"] {
  padding: 2px !important;
  gap: 2px !important;
  border-radius: 10px !important;
  background-color: var(--ts-track) !important;
}
:is([data-testid="settings-detail-pane"], [role="dialog"]) [role="tablist"]:not([data-testid="add-project-flow-tabs"]) [role="tab"],
:is([data-testid="schedules-status-filter"], [data-testid="new-workspace-ref-picker-tabs"]) :is([role="tab"], button, [role="button"]) {
  border-radius: 8px !important;
  min-height: 28px !important;
}
:is([data-testid="settings-detail-pane"], [role="dialog"]) [role="tablist"]:not([data-testid="add-project-flow-tabs"]) [role="tab"][aria-selected="true"],
:is([data-testid="schedules-status-filter"], [data-testid="new-workspace-ref-picker-tabs"]) :is([aria-selected="true"], [aria-pressed="true"]) {
  background-color: color-mix(in srgb, var(--ts-control), var(--ts-fg) 10%) !important;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.25);
}
:root:is(.light, .pluginLight) :is([data-testid="settings-detail-pane"], [role="dialog"]) [role="tablist"]:not([data-testid="add-project-flow-tabs"]) [role="tab"][aria-selected="true"],
:root:is(.light, .pluginLight) :is([data-testid="schedules-status-filter"], [data-testid="new-workspace-ref-picker-tabs"]) :is([aria-selected="true"], [aria-pressed="true"]) {
  background-color: var(--colors-surface0) !important;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.12), 0 0 0 1px var(--ts-rule);
}
/* Portaled Settings select popovers: concentric inset rows & clean typography. */
[data-ts-setting-menu]:not([data-ts-part="host-menu"]) {
  padding: 4px !important;
}
[data-ts-setting-menu]:not([data-ts-part="host-menu"]) :is(button, [role="button"], [role="option"], [role="menuitem"]) {
  min-height: 30px !important;
  border-radius: 7px !important;
  padding: 0 10px !important;
  margin: 1px 0 !important;
}
[data-ts-setting-menu]:not([data-ts-part="host-menu"]) :is(button, [role="button"], [role="option"], [role="menuitem"]) [dir] {
  font-size: 13px !important;
  font-weight: 500 !important;
}
:is([data-ts-set="field"], [data-ts-set="area"]) {
  border: 1px solid var(--ts-rule) !important;
  border-radius: 8px !important;
  background-color: var(--ts-sunken, color-mix(in srgb, var(--colors-surface0), #000 15%)) !important;
  transition: border-color 120ms ease-out, box-shadow 120ms ease-out;
}
:root:is(.light, .pluginLight) :is([data-ts-set="field"], [data-ts-set="area"]) {
  background-color: var(--ts-sunken, var(--colors-surface2)) !important;
}
[data-ts-set="field"] {
  height: 32px !important;
  min-height: 32px !important;
  padding: 0 10px !important;
}
:is([data-ts-set="field"], [data-ts-set="area"]):hover {
  border-color: color-mix(in srgb, var(--ts-muted, var(--colors-foreground-muted)) 55%, transparent) !important;
}
:is([data-ts-set="field"], [data-ts-set="area"]):focus-within {
  border-color: var(--ts-accent, var(--colors-accent)) !important;
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--ts-accent, var(--colors-accent)) 22%, transparent) !important;
}
[data-ts-set-input] { outline: none !important; }
[data-ts-set-input]:not([data-ts-set]) { background-color: transparent !important; }

/* Startup / Open Project screen tiles & community links: match Theme Studio card elevation & typography. */
${OPEN_PROJECT_TILE} {
  background-color: var(--ts-raised) !important;
  border-color: var(--ts-rule) !important;
  border-radius: 12px !important;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.22) !important;
  transition: background-color 120ms ease, border-color 120ms ease, box-shadow 140ms ease, transform 160ms cubic-bezier(0.23, 1, 0.32, 1);
}
:root:is(.light, .pluginLight) ${OPEN_PROJECT_TILE} {
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04) !important;
}
${OPEN_PROJECT_TILE}:is(:hover, :focus-visible) {
  background-color: var(--ts-control) !important;
  border-color: color-mix(in srgb, var(--ts-muted) 42%, transparent) !important;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.24) !important;
}
:root:is(.light, .pluginLight) ${OPEN_PROJECT_TILE}:is(:hover, :focus-visible) {
  box-shadow: 0 3px 10px rgba(0, 0, 0, 0.07) !important;
}
${OPEN_PROJECT_TILE}:active {
  transform: scale(0.985);
}
@media (prefers-reduced-motion: reduce) {
  ${OPEN_PROJECT_TILE} { transition: none; }
  ${OPEN_PROJECT_TILE}:active { transform: none; }
}
${OPEN_PROJECT_TILE} > div > [dir]:first-child {
  font-size: 14px !important;
  line-height: 20px !important;
  font-weight: 600 !important;
  color: var(--ts-fg) !important;
}
${OPEN_PROJECT_TILE} > div > [dir]:nth-child(2) {
  font-size: 12.5px !important;
  line-height: 18px !important;
  color: var(--ts-muted) !important;
}
${COMMUNITY_LINK} {
  border-radius: 8px !important;
  min-height: 30px !important;
  padding: 0 10px !important;
  transition: background-color 120ms ease, color 120ms ease;
}
${COMMUNITY_LINK}:hover {
  background-color: var(--ts-control) !important;
}
${COMMUNITY_LINK} [dir] {
  font-size: 13px !important;
  font-weight: 500 !important;
}

/* Workspace route gate screens (unavailable, archived, offline, recovery): unified typography & buttons. */
[data-ts-part="route-gate-title"] {
  font-size: 15px !important;
  line-height: 22px !important;
  font-weight: 600 !important;
  color: var(--ts-fg) !important;
}
[data-ts-part="route-gate-desc"] {
  font-size: 13px !important;
  line-height: 19px !important;
  color: var(--ts-muted) !important;
}
:is([data-ts-part="gate-primary"], [data-ts-part="gate-secondary"]) {
  box-sizing: border-box !important;
  height: 32px !important;
  min-height: 32px !important;
  padding: 0 14px !important;
  border-radius: 8px !important;
  gap: 6px !important;
  align-items: center !important;
  justify-content: center !important;
}
:is([data-ts-part="gate-primary"], [data-ts-part="gate-secondary"]) [dir] {
  font-size: 13px !important;
  font-weight: 500 !important;
}
[data-ts-part="gate-primary"] {
  background-color: var(--ts-accent) !important;
  border-color: var(--ts-accent) !important;
}
[data-ts-part="gate-primary"] * {
  color: var(--ts-accent-fg) !important;
  font-weight: 600 !important;
}
[data-ts-part="gate-primary"] :is(svg, svg *) {
  stroke: var(--ts-accent-fg) !important;
}
[data-ts-part="gate-primary"]:not(:disabled):not([aria-disabled="true"]):hover {
  background-color: color-mix(in srgb, var(--ts-accent), var(--ts-fg) 12%) !important;
  border-color: transparent !important;
}
[data-ts-part="gate-secondary"] {
  background-color: transparent !important;
  border-color: var(--ts-rule) !important;
}
[data-ts-part="gate-secondary"]:not(:disabled):not([aria-disabled="true"]):hover {
  background-color: var(--ts-control) !important;
}

/* Chromium/Electron squircle corners when supported. */
@supports (corner-shape: squircle) {
  ${SURFACE_SELECTOR}, [data-ts-part="plugin-popover"], ${CTX}, [data-testid="turn-metrics-details"], [data-testid="chat-outline-preview"], ${PERMISSION}, ${QUESTION}, [data-ts-part="dialog"] {
    border-radius: 20px !important;
    corner-shape: squircle;
  }
  [data-ts-part="composer"], [data-testid="parent-agent-callout"] {
    border-radius: 28px !important;
    corner-shape: squircle;
  }
  :is([data-testid^="composer-"][data-testid$="-attachment-pill"], [data-testid="composer-pending-file-attachment"]) {
    border-radius: 20px !important;
    corner-shape: squircle;
  }
  ${SLASH} > div {
    border-radius: 28px !important;
    corner-shape: squircle;
  }
  [data-ts-part="slash-list"] > div > div > [aria-label] {
    border-radius: 18px !important;
    corner-shape: squircle;
  }
  [data-ts-set="card"], ${OPEN_PROJECT_TILE} {
    border-radius: 16px !important;
    corner-shape: squircle;
  }
}
`;

export const MODEL_PICKER_CSS = `
${MODEL_POP} {
  width: 440px !important;
  min-width: 440px !important;
  max-width: 440px !important;
  display: grid !important;
  grid-template-columns: 168px minmax(0, 1fr);
  grid-template-rows: auto auto minmax(0, 1fr);
  border-radius: 12px !important;
  border-color: var(--colors-border) !important;
  overflow: hidden !important;
}
${MODEL_POP} > div:first-child { display: contents !important; }
${MODEL_POP} [data-ts-part="search"] {
  grid-column: 1 / -1;
  grid-row: 1;
  padding: 5px 12px !important;
  border-bottom: 1px solid var(--ts-rule) !important;
}
${MODEL_POP} [data-ts-part="header"] {
  grid-column: 2;
  grid-row: 2;
  padding: 10px 12px 6px 34px !important;
}
${MODEL_POP} [data-ts-part="header"] > :is(button, [data-ts-part="icon"]) {
  display: none !important;
}
${MODEL_POP} [data-ts-part="header"] > [data-ts-part="title"] {
  font-size: 13px !important;
  font-weight: 600 !important;
  color: var(--ts-fg) !important;
}
${MODEL_POP} [data-ts-part="header"] > [data-ts-part="title"]::after {
  content: attr(data-ts-count);
  margin-left: 8px;
  font-size: 12px;
  font-weight: 400;
  color: var(--ts-muted);
}
${MODEL_POP} > div:nth-child(2) {
  grid-column: 2;
  grid-row: 3;
  min-height: 0 !important;
}
${MODEL_POP} [data-ts-part="model-list"],
[data-ts-rail] {
  -webkit-mask-image: linear-gradient(to bottom, #000 calc(100% - 14px), transparent);
  mask-image: linear-gradient(to bottom, #000 calc(100% - 14px), transparent);
  padding-bottom: 14px !important;
}
${MODEL_POP} [data-ts-part="providers"] { display: none !important; }
${MODEL_POP} :is([data-ts-part="rows"], [data-testid="model-profiles-empty"]) {
  margin: 0 6px 2px !important;
  border-radius: 7px !important;
  overflow: hidden !important;
}
${MODEL_POP} :is(${MODEL_ROW}, [data-testid="model-profiles-empty"]) {
  min-height: 29px !important;
  padding: 0 !important;
  justify-content: center !important;
}
${MODEL_POP} :is(${MODEL_ROW}, [data-testid="model-profiles-empty"]) > div {
  padding: 0 8px !important;
  gap: 8px !important;
}
/* Remove repetitive provider icon on every model row; move check icon neatly to the left. */
${MODEL_POP} ${MODEL_ROW} > div > div:first-child { display: none !important; }
${MODEL_POP} ${MODEL_ROW} > div > div:nth-child(2) {
  flex: 1 1 auto !important;
  min-width: 0 !important;
  align-items: baseline !important;
}
${MODEL_POP} [data-ts-part="model-text"] > div:last-child {
  min-width: 0 !important;
  white-space: nowrap !important;
  overflow: hidden !important;
  text-overflow: ellipsis !important;
}
${MODEL_POP} ${MODEL_ROW} > div > div:last-child { display: contents !important; }
${MODEL_POP} ${MODEL_ROW} > div > div:last-child > div:first-child {
  order: -1;
  width: 14px !important;
}
${MODEL_POP} ${MODEL_ROW} svg { stroke: var(--ts-accent) !important; }

/* Left Provider Rail inside dual-column Model Picker. */
[data-ts-rail] {
  grid-column: 1;
  grid-row: 2 / 4;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 6px;
  overflow-y: auto;
  min-height: 0;
  background: rgba(0, 0, 0, 0.14);
  border-right: 1px solid var(--ts-rule);
}
:root:is(.light, .pluginLight) [data-ts-rail] {
  background: color-mix(in srgb, var(--ts-fg) 4.5%, transparent);
}
[data-ts-rail] button {
  all: unset;
  box-sizing: border-box;
  position: relative;
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
  height: 29px;
  padding: 0 8px;
  border-radius: 7px;
  font-size: 13px;
  color: var(--ts-fg);
  cursor: pointer;
}
[data-ts-rail] button:hover {
  background: color-mix(in srgb, var(--ts-control), var(--ts-fg) 8%);
}
:root:is(.light, .pluginLight) [data-ts-rail] button:hover {
  background: color-mix(in srgb, var(--ts-raised), var(--ts-fg) 6%);
}
[data-ts-rail] button[aria-current="true"] {
  background: color-mix(in srgb, var(--ts-control), var(--ts-fg) 7%);
  font-weight: 600;
}
:root:is(.light, .pluginLight) [data-ts-rail] button[aria-current="true"] {
  background: color-mix(in srgb, var(--ts-raised), var(--ts-fg) 7%);
}
[data-ts-rail] button[aria-current="true"]::before {
  content: "";
  position: absolute;
  left: -4px;
  top: 7px;
  bottom: 7px;
  width: 2.5px;
  border-radius: 999px;
  background: var(--ts-accent);
}
[data-ts-rail] button[aria-disabled="true"] {
  opacity: 0.45;
  cursor: default;
}
[data-ts-rail] button[aria-disabled="true"]:hover {
  background: transparent;
}
[data-ts-rail] hr {
  border: 0;
  height: 1px;
  margin: 4px 2px;
  background: var(--ts-rule);
  flex-shrink: 0;
}
[data-ts-rail] [data-ts-icon] {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 14px;
  height: 14px;
  flex-shrink: 0;
  color: var(--ts-muted);
}
[data-ts-rail] button[aria-current="true"] [data-ts-icon] {
  color: var(--ts-fg);
}
[data-ts-rail] svg { width: 14px; height: 14px; }
[data-ts-rail] [data-ts-label] {
  flex: 1;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
[data-ts-rail] [data-ts-status="loading"] svg {
  color: var(--ts-muted);
  animation: ts-spin 1s linear infinite;
}
[data-ts-rail] [data-ts-status="error"] svg { color: #e06c75; }
@keyframes ts-spin { to { transform: rotate(360deg); } }
:root[data-ts-doc-hidden="1"] [data-ts-rail] [data-ts-status="loading"] svg { animation-play-state: paused !important; }
@media (prefers-reduced-motion: reduce) {
  [data-ts-rail] [data-ts-status="loading"] svg { animation: none !important; }
}

[data-ts-tip] {
  position: absolute;
  z-index: 2;
  display: none;
  max-width: 220px;
  padding: 8px 10px;
  border-radius: 8px;
  border: 1px solid var(--colors-border);
  background: var(--ts-raised);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.32);
  font-size: 12px;
  line-height: 1.45;
  color: var(--ts-muted);
  overflow-wrap: anywhere;
  pointer-events: none;
}
:root:is(.light, .pluginLight) [data-ts-tip] {
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.12);
}
[data-ts-tip] b {
  display: block;
  margin-bottom: 2px;
  font-weight: 600;
  color: var(--ts-fg);
}

/* Composer picker row states (Model, Thinking, Mode): subtle fill on picked choice, crisp step on hover. */
${PICKER}:not([data-ts-picked]):not(:hover):not(:focus-visible) {
  background-color: transparent !important;
}
${PICKER}[data-ts-picked] {
  background-color: color-mix(in srgb, var(--ts-control), var(--ts-fg) 8%) !important;
}
${PICKER}:is(:hover, :focus-visible) {
  background-color: color-mix(in srgb, var(--ts-control), var(--ts-fg) 13%) !important;
}
:root:is(.light, .pluginLight) ${PICKER}[data-ts-picked] {
  background-color: color-mix(in srgb, var(--ts-control) 72%, var(--ts-raised)) !important;
}
:root:is(.light, .pluginLight) ${PICKER}:is(:hover, :focus-visible) {
  background-color: var(--ts-control) !important;
}

/* Thinking Level Picker: remove repeated brain icons, left check icon, crisp Default pill badge. */
${THINKING_POP} {
  border-radius: 12px !important;
  border-color: var(--colors-border) !important;
  padding-top: 4px !important;
  padding-bottom: 4px !important;
}
${THINKING_POP}[data-ts-described] { width: 410px !important; }
${THINKING_POP} button {
  min-height: 30px !important;
  margin: 1px 6px !important;
  padding: 0 8px !important;
  gap: 8px !important;
}
${THINKING_POP} button > div:nth-child(2) > :first-child,
${MODEL_POP} ${MODEL_ROW} > div > div:nth-child(2) > :first-child {
  font-size: 13px !important;
  font-weight: 500 !important;
}
${THINKING_POP} button > div:first-child { visibility: hidden !important; }
${THINKING_POP} button[data-ts-part="checked"] > div:first-child { display: none !important; }
${THINKING_POP} button > div:nth-child(3) { order: -1; }
${THINKING_POP} button > div:nth-child(3) svg { stroke: var(--ts-accent) !important; }
${THINKING_POP} button > div:nth-child(2) {
  flex: 1 1 auto !important;
  min-width: 0 !important;
  flex-direction: row !important;
  align-items: center !important;
  gap: 8px !important;
}
[data-ts-default] {
  flex-shrink: 0;
  padding: 0 6px;
  border: 1px solid var(--ts-rule);
  border-radius: 999px;
  font-size: 11px;
  line-height: 16px;
  color: var(--ts-muted);
}
[data-ts-desc] {
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-size: 12px;
  color: var(--ts-muted);
}
[data-ts-hint] {
  position: absolute;
  right: 12px;
  bottom: calc(100% + 8px);
  padding: 3px 10px;
  border: 1px solid var(--ts-rule);
  border-radius: 999px;
  background: var(--ts-raised);
  font-size: 12px;
  line-height: 16px;
  white-space: nowrap;
  color: var(--ts-muted);
  pointer-events: none;
}

/* New Workspace Project Picker (Plan A): monochrome Folder icon on trigger, clean text-only dropdown rows. */
${PROJECT_TRIGGER} [${TS_PROJECT_BADGE_ATTR}="trigger"] {
  position: relative !important;
  width: 16px !important;
  height: 16px !important;
  min-width: 16px !important;
  min-height: 16px !important;
  padding: 0 !important;
  border: 0 !important;
  border-radius: 0 !important;
  background-color: transparent !important;
  background-image: none !important;
  box-shadow: none !important;
  color: transparent !important;
  font-size: 0 !important;
  line-height: 0 !important;
  overflow: visible !important;
  display: inline-flex !important;
  align-items: center !important;
  justify-content: center !important;
  flex-shrink: 0 !important;
}
${PROJECT_TRIGGER} [${TS_PROJECT_BADGE_ATTR}="trigger"] > * {
  display: none !important;
}
${PROJECT_TRIGGER} [${TS_PROJECT_BADGE_ATTR}="trigger"]::before {
  content: "";
  display: block;
  width: 15px;
  height: 15px;
  background-color: var(--ts-muted, var(--colors-foreground-muted));
  -webkit-mask: ${FOLDER_MASK} center / contain no-repeat;
  mask: ${FOLDER_MASK} center / contain no-repeat;
  transition: background-color 120ms ease;
}
${PROJECT_TRIGGER}:is(:hover, :focus-visible, [aria-expanded="true"], [data-state="open"]) [${TS_PROJECT_BADGE_ATTR}="trigger"]::before {
  background-color: var(--ts-fg, var(--colors-foreground));
}
@media (prefers-reduced-motion: reduce) {
  ${PROJECT_TRIGGER} [${TS_PROJECT_BADGE_ATTR}="trigger"]::before {
    transition: none;
  }
}
${PROJECT_POP} [${TS_PROJECT_BADGE_ATTR}="row"] {
  display: none !important;
}
${PROJECT_POP} [data-ts-project-row][data-ts-picked] {
  background-color: color-mix(in srgb, var(--ts-control), var(--ts-fg) 8%) !important;
}
${PROJECT_POP} :is([data-combobox-option-index] > button, button, [role="option"]):not(:disabled):not([aria-disabled="true"]):is(:hover, :focus-visible) {
  background-color: color-mix(in srgb, var(--ts-control), var(--ts-fg) 13%) !important;
}
:root:is(.light, .pluginLight) ${PROJECT_POP} [data-ts-project-row][data-ts-picked] {
  background-color: color-mix(in srgb, var(--ts-control) 72%, var(--ts-raised)) !important;
}
:root:is(.light, .pluginLight) ${PROJECT_POP} :is([data-combobox-option-index] > button, button, [role="option"]):not(:disabled):not([aria-disabled="true"]):is(:hover, :focus-visible) {
  background-color: var(--ts-control) !important;
}

@supports (corner-shape: squircle) {
  ${THINKING_POP}, ${MODEL_POP}, ${NATIVE_MODEL_POP}, ${PROJECT_POP} {
    border-radius: 20px !important;
    corner-shape: squircle;
  }
  ${MODEL_POP} :is([data-ts-part="rows"], [data-testid="model-profiles-empty"]) {
    border-radius: 16px !important;
    corner-shape: squircle;
  }
}
`;

const W = ":root[data-ts-window]";
const FLAT = ':root[data-ts-window="flat"]';
const FLOAT = ':root[data-ts-window="floating"]';
const LIGHT = ":is(.light, .pluginLight)";
const TAB = 'button[data-testid^="workspace-tab-"]';
const TAB_LABEL = `${TAB} > div > [dir]`;
const DIFF_FILE = '[data-testid^="diff-tree-file-"]';
const DIFF_FOLDER = '[data-testid^="diff-folder-"]';
const LEFT_EDGE = [`[${TS_WIN_ATTR}="left"]`, 'nav[data-testid="settings-sidebar"]'];
const TREE_NAMES = [
  '[data-testid^="diff-tree-file-"][data-testid$="-name"]',
  '[data-testid^="diff-folder-"][data-testid$="-name"]',
  '[data-testid^="file-explorer-row-"][data-testid$="-name"]',
];
const ROW_HEIGHTS = [
  '[data-testid^="diff-tree-file-"][data-testid$="-toggle"]',
  '[data-testid^="diff-folder-"][data-testid$="-toggle"]',
  '[data-testid^="file-explorer-row-"][tabindex]:not([data-testid*="-context-menu"])',
];
const LEFT_HANDLE = '[data-testid="left-sidebar-resize-handle"]';
const EXPLORER_HANDLE = '[data-testid="workspace-explorer-sidebar-resize-handle"]';
const EXPLORER_HIT = `${EXPLORER_HANDLE} > [role="separator"]`;
const EXPLORER_HIGHLIGHT = '[data-testid="workspace-explorer-sidebar-resize-handle-highlight"]';

const each = (pre: string, list: string[], post = "") =>
  list.map((s) => `${pre} ${s}${post}`).join(", ");

const guides = (depth: number) => {
  const lines = Array.from({ length: depth - 1 }, (_, k) => k);
  return `background-image: ${lines.map(() => "linear-gradient(var(--ts-w-hair), var(--ts-w-hair))").join(", ")}; background-position: ${lines.map((k) => `${12 * (k + 1) + 7}px 0`).join(", ")}; background-size: 1px 100%; background-repeat: no-repeat;`;
};

const INDENT_GUIDES = Array.from({ length: 11 }, (_, i) => i + 2)
  .map((depth) => `${W} [data-ts-depth="${depth}"] { ${guides(depth)} }`)
  .join("\n");

export const WINDOW_CHROME_CSS = `
${W} {
  --ts-w-strong: color-mix(in srgb, var(--colors-foreground) 50%, #fff);
  --ts-w-faint: color-mix(in srgb, var(--colors-foreground-muted) 58%, var(--colors-surface-sidebar));
  --ts-w-hair: color-mix(in srgb, var(--colors-border) 37%, var(--colors-surface-sidebar));
  --ts-w-edge: var(--ts-w-hair);
}
${W}${LIGHT} {
  --ts-w-strong: var(--colors-foreground);
  --ts-w-faint: var(--colors-foreground-muted);
  --ts-w-hair: var(--colors-border);
  --ts-w-edge: color-mix(in srgb, var(--colors-border) 88%, var(--colors-foreground));
}

/* Left sidebar: inset hairlines, refined nav sizing. */
${each(W, LEFT_EDGE)} { --colors-border: var(--ts-w-hair); border-right-color: transparent !important; }
${each(FLAT + LIGHT, LEFT_EDGE)} { border-right-color: var(--colors-border) !important; }
${W} [${TS_WIN_ATTR}="nav"] [role="button"] > [dir] { font-size: 13px !important; }
${each(W, [`[${TS_WIN_ATTR}="nav"]`, '[data-testid="sidebar-footer"]'])} {
  border-color: transparent !important;
  background-image: linear-gradient(var(--ts-w-hair), var(--ts-w-hair));
  background-size: calc(100% - 20px) 1px;
  background-repeat: no-repeat;
}
${W} [${TS_WIN_ATTR}="nav"] { background-position: center bottom; }
${W} [data-testid="sidebar-nav-separator"] {
  border-color: transparent !important;
  background-color: transparent !important;
  height: 0 !important;
  min-height: 0 !important;
  padding: 0 !important;
  margin: 0 !important;
  overflow: hidden !important;
}
${W} [${TS_WIN_ATTR}="nav-core"] {
  margin-bottom: 0 !important;
  padding-bottom: 0 !important;
}
${W} [${TS_WIN_ATTR}="nav-divider"] {
  border-color: transparent !important;
  height: 1px !important;
  min-height: 0 !important;
  padding: 0 !important;
  margin: 5px 10px !important;
  background-color: var(--ts-w-hair) !important;
  overflow: hidden !important;
}
${W} [${TS_WIN_ATTR}="nav-spacer"] {
  display: none !important;
}
${W} [${TS_WIN_ATTR}="nav-plugins"] {
  margin-top: 5px !important;
  padding-top: 6px !important;
  border-top: 0 !important;
  background-image: linear-gradient(var(--ts-w-hair), var(--ts-w-hair));
  background-size: calc(100% - 20px) 1px;
  background-repeat: no-repeat;
  background-position: center top;
}
${W} [data-testid="sidebar-footer"] { background-position: center top; }
${W} [data-testid="sidebar-project-workspace-list-scroll"],
${W} [data-testid="sidebar-status-list-scroll"] {
  -webkit-mask-image: linear-gradient(to bottom, #000 calc(100% - 14px), transparent);
  mask-image: linear-gradient(to bottom, #000 calc(100% - 14px), transparent);
  padding-bottom: 12px !important;
}
${W} [${TS_WIN_ATTR}="ws-label"],
${W} [data-testid="sidebar-pinned-section-header"] [dir],
${W} [data-testid^="sidebar-status-group-"]:not([data-testid^="sidebar-status-group-rows-"]):not([data-testid^="sidebar-status-group-show-more-"]) [dir] {
  font-size: 12px !important;
  letter-spacing: 0.02em;
}
${W} [${TS_WIN_ATTR}="ws-title"],
${W} [data-testid^="sidebar-workspace-title-"] {
  font-size: 13px !important;
}
${W} [data-testid="sidebar-workspace-timestamp"] { font-size: 11.5px !important; }

/* Workspace & screen headers and tabs. */
${W} [${TS_WIN_ATTR}="header"], ${W} [data-testid="workspace-tabs-row"] {
  border-bottom-color: var(--ts-w-hair) !important;
}
${W} [${TS_WIN_ATTR}="header"][data-ts-empty] { border-bottom-color: transparent !important; }
${W} [${TS_WIN_ATTR}="header"] *,
${W} [data-testid="composer-dock-header"] * {
  font-weight: 500 !important;
}
${W} [${TS_WIN_ATTR}="header"] [dir],
${W} [data-testid="composer-dock-header"] [dir],
${W} [data-testid="workspace-header-title"] {
  font-weight: 500 !important;
  color: var(--ts-w-strong) !important;
}
${W} [data-testid="workspace-header-subtitle"] {
  font-weight: 400 !important;
  color: var(--ts-w-faint) !important;
}
${W} ${TAB}[aria-selected="true"] { background-color: var(--colors-surface1) !important; }
${W} ${TAB_LABEL} { font-size: 13px !important; color: var(--ts-w-faint) !important; }
${W} ${TAB}[aria-selected="true"] > div > [dir] { color: var(--ts-w-strong) !important; }
${W} ${TAB}[aria-selected="true"] + div stop { stop-color: var(--colors-surface1); }

/* Explorer: compact file tree, indent guides, A/M/D status letters. */
${W} [data-testid="workspace-explorer-sidebar"] { --colors-border: var(--ts-w-hair); }
${each(W, ['[data-testid="changes-repository-header"]', '[data-testid="changes-header"]', '[data-testid="files-pane-header"]'])} {
  border-bottom-color: transparent !important;
}
${W} [data-testid="changes-repository-header"][data-ts-empty] { display: none !important; }
${W} [data-testid="workspace-explorer-sidebar"] ${TAB_LABEL} { font-size: 12.5px !important; }
${each(W, TREE_NAMES)} { font-size: 12.5px !important; }
${W} ${DIFF_FOLDER}[data-testid$="-name"] { color: var(--colors-foreground-muted) !important; }
${W}${LIGHT} ${DIFF_FOLDER}[data-testid$="-name"] { opacity: 1 !important; }
${W} ${DIFF_FOLDER}[data-testid$="-stat"] > [dir] { color: var(--ts-w-faint) !important; }
${each(W, ROW_HEIGHTS)} {
  height: 26px !important;
  min-height: 0 !important;
  padding-top: 0 !important;
  padding-bottom: 0 !important;
}
${W} ${DIFF_FILE}[data-testid$="-toggle"][aria-selected="true"] {
  background-color: var(--colors-surface-sidebar-selected) !important;
  border-radius: 6px;
}
${W} ${DIFF_FILE}[data-testid$="-toggle"][aria-selected="true"] [data-testid$="-name"] {
  color: var(--ts-w-strong) !important;
}
${INDENT_GUIDES}
${W} [data-ts-fs] > svg { display: none !important; }
${W} [data-ts-fs]::after {
  content: attr(data-ts-fs);
  display: flex;
  align-items: center;
  justify-content: center;
  width: 15px;
  height: 15px;
  border-radius: 4px;
  font: 600 10px/1 var(--ts-mono);
  color: var(--ts-fs);
  background-color: color-mix(in srgb, var(--ts-fs) 18%, transparent);
}
${W} [data-ts-fs="A"] { --ts-fs: var(--colors-status-success); }
${W} [data-ts-fs="M"] { --ts-fs: var(--colors-status-warning); }
${W} [data-ts-fs="D"] { --ts-fs: var(--colors-status-danger); }

/* Clean edge between sidebars and main pane. */
${W} ${EXPLORER_HANDLE} { background-color: transparent !important; }
${FLAT}${LIGHT} ${EXPLORER_HANDLE} { background-color: var(--colors-border) !important; }

/* Floating inset card frame. */
${FLOAT}, ${FLOAT} body, ${FLOAT} #root, ${FLOAT} [data-testid="wide-shell"], ${FLOAT} [data-ts-win-bg] {
  background-color: var(--colors-surface-sidebar) !important;
}
${FLOAT} [${TS_WIN_ATTR}="row"] {
  padding-right: 8px !important;
  background-color: var(--colors-surface-sidebar) !important;
}
${FLOAT} [${TS_WIN_ATTR}="panel"] {
  margin: 8px 0 8px 8px !important;
  border: 1px solid var(--ts-w-edge);
  border-radius: 10px;
  overflow: hidden;
}
${FLOAT} [${TS_WIN_ATTR}="panel"][data-ts-win-surface="0"] {
  background-color: var(--colors-surface0) !important;
}
${FLOAT} [${TS_WIN_ATTR}="panel"][data-ts-win-surface="workspace"] {
  background-color: var(--colors-surface-workspace, var(--colors-surface0)) !important;
}
${FLOAT} [data-testid="workspace-explorer-sidebar"] {
  padding-left: 8px !important;
  padding-top: 9px !important;
}
${FLOAT} [${TS_WIN_ATTR}="titlebar"] {
  margin-top: 9px;
  margin-right: 9px;
}

/* Hover-glow accent resize handles. */
${W} ${LEFT_HANDLE}::after {
  content: "";
  position: absolute;
  top: 0;
  bottom: 0;
  left: 4px;
  width: 2px;
  background-color: var(--colors-accent);
  opacity: 0;
  transition: opacity 150ms ease-out;
  pointer-events: none;
}
${W} ${LEFT_HANDLE}:is(:hover, :active)::after { opacity: 1; }
${W} [${TS_WIN_ATTR}="left-wrap"], ${W} [${TS_WIN_ATTR}="left-col"] { z-index: 1 !important; }
${W} [${TS_WIN_ATTR}="left-clip"] { overflow: visible !important; }
${FLOAT} ${LEFT_HANDLE} { right: -9px !important; width: 10px !important; }
${W} ${EXPLORER_HIGHLIGHT} { width: 2px !important; left: 0 !important; }
${FLOAT} ${EXPLORER_HIT} { left: 0 !important; width: 8px !important; }
${FLOAT} ${EXPLORER_HIGHLIGHT} { left: 3px !important; }
@media (prefers-reduced-motion: reduce) {
  ${W} ${LEFT_HANDLE}::after { transition: none; }
}
`;

const POINTER_FOCUS_RING_CSS = `
/* Hide focus ring after mouse clicks while preserving Tab / keyboard navigation outlines. */
:root[data-ts-pointer-focus-ring="true"] [data-ts-pointer-focus]:focus-visible {
  outline: none !important;
  outline-width: 0 !important;
}
`;

export const QUIET_HEADER_CSS = `
/* Antigravity-style quiet borderless workspace header buttons (reveal soft fill on hover/active). */
:root[data-ts-quiet-header="true"] :is([${TS_WIN_ATTR}="header"], [data-testid="composer-dock-header"]) :is(button, [role="button"]):not([role="tab"]):not([role="menuitem"]):not([data-testid^="workspace-tab-"]):not([data-testid="workspace-tabs-row"] *):not([data-ts-surface] *) {
  background-color: transparent !important;
  border-color: transparent !important;
  box-shadow: none !important;
  border-radius: 7px !important;
  transition: background-color 140ms ease, color 140ms ease !important;
}
:root[data-ts-quiet-header="true"] :is([${TS_WIN_ATTR}="header"], [data-testid="composer-dock-header"]) :is(button, [role="button"]):not([role="tab"]):not([role="menuitem"]):not([data-testid^="workspace-tab-"]):not([data-testid="workspace-tabs-row"] *):not([data-ts-surface] *):is(:hover, :focus-visible, [aria-expanded="true"], [aria-pressed="true"], [data-state="open"]) {
  background-color: color-mix(in srgb, var(--colors-foreground) 7.5%, transparent) !important;
  border-color: transparent !important;
}
`;

const MINIMAL_SIDEBAR_FOOTER_CSS = `
/* Minimal sidebar footer: keep Add Project and Settings, hide Usage / Hosts / Help icons. */
:root[data-ts-minimal-footer="true"] [data-testid="sidebar-footer-bottom-line"] :is([data-testid="sidebar-usage-icon"], [data-testid="sidebar-hosts-trigger"], [data-testid="sidebar-help"]),
:root[data-ts-minimal-footer="true"] [data-testid="sidebar-footer-bottom-line"] > [${TS_FOOTER_EXTRA_ATTR}] {
  display: none !important;
}
`;

const HIDE_SCHEDULES_NAV_CSS = `
/* Hide Paseo native Schedules entry (and any single-child wrapper) in the left sidebar navigation. */
:root[data-ts-hide-schedules="true"] [data-testid="sidebar-schedules"],
:root[data-ts-hide-schedules="true"] [${TS_SCHEDULES_WRAP_ATTR}] {
  display: none !important;
}
`;

/** Static root-attribute-gated rules with ultra-narrow rightmost selectors (mounted once, flipped in O(1)). */
export const CHROME_ROOT_FLAGS_CSS = [
  POINTER_FOCUS_RING_CSS,
  MINIMAL_SIDEBAR_FOOTER_CSS,
  HIDE_SCHEDULES_NAV_CSS,
].join("\n");
