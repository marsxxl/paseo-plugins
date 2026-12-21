import type { PluginSvgIcon } from "@getpaseo/plugin/client";

/**
 * Brand and engine SVG marks adapted from Cindy's brandMarkPaths.ts.
 * Supports solid brand colors (`currentColor`) as well as Google Antigravity's
 * 4-color curved floating arch gradient with per-instance unique gradient IDs
 * (avoids Chromium's hidden-DOM duplicate `<linearGradient id>` bug across
 * collapsed folders and background tabs).
 */

const ANTHROPIC_PATH =
  "M13.827 3.52h3.603L24 20h-3.603l-6.57-16.48zm-7.258 0h3.767L16.906 20h-3.674l-1.343-3.461H5.017l-1.344 3.461H0L6.57 3.52zm4.132 9.876L8.453 7.247 6.205 13.396z";

const OPENAI_PATH =
  "M22.282 9.821a5.985 5.985 0 0 0-.516-4.91 6.046 6.046 0 0 0-6.51-2.9A6.065 6.065 0 0 0 4.981 4.18a5.985 5.985 0 0 0-3.998 2.9 6.046 6.046 0 0 0 .743 7.097 5.98 5.98 0 0 0 .51 4.911 6.051 6.051 0 0 0 6.515 2.9A5.985 5.985 0 0 0 13.26 24a6.056 6.056 0 0 0 5.772-4.206 5.99 5.99 0 0 0 3.997-2.9 6.056 6.056 0 0 0-.747-7.073zM13.26 22.43a4.476 4.476 0 0 1-2.876-1.04l.142-.08 4.778-2.758a.795.795 0 0 0 .393-.681v-6.737l2.02 1.168a.071.071 0 0 1 .038.052v5.583a4.504 4.504 0 0 1-4.495 4.494zM3.6 18.304a4.47 4.47 0 0 1-.535-3.014l.142.085 4.783 2.759a.771.771 0 0 0 .78 0l5.843-3.369v2.332a.08.08 0 0 1-.033.062L9.74 19.95a4.5 4.5 0 0 1-6.14-1.646zM2.34 7.896a4.485 4.485 0 0 1 2.366-1.973V11.6a.766.766 0 0 0 .388.676l5.815 3.355-2.02 1.168a.076.076 0 0 1-.071 0l-4.83-2.786A4.504 4.504 0 0 1 2.34 7.872zm16.597 3.855l-5.833-3.387L15.119 7.2a.076.076 0 0 1 .071 0l4.83 2.787a4.49 4.49 0 0 1-.676 8.105v-5.678a.79.79 0 0 0-.407-.674zm2.01-3.026l-.142-.085-4.774-2.782a.776.776 0 0 0-.785 0L9.409 9.23V6.897a.066.066 0 0 1 .028-.061l4.83-2.787a4.5 4.5 0 0 1 6.68 4.66zm-12.64 4.135l-2.02-1.164a.08.08 0 0 1-.038-.057V6.075a4.5 4.5 0 0 1 7.375-3.453l-.142.08L8.704 5.46a.795.795 0 0 0-.393.681zm1.097-2.365l2.602-1.5 2.607 1.5v2.999l-2.607 1.5-2.602-1.5z";

const CLAUDE_CODE_PATH =
  "M20.998 10.949H24v3.102h-3v3.028h-1.487V20H18v-2.921h-1.487V20H15v-2.921H9V20H7.488v-2.921H6V20H4.487v-2.921H3V14.05H0v-3.1h3V5h17.998zM6 10.949h1.488V8.102H6zm10.51 0H18V8.102h-1.49z";

const CODEX_OUTLINE_PATH =
  "M9.064 3.344a4.6 4.6 0 0 1 2.285-.312q1.5.173 2.673 1.275.016.015.037.021a.1.1 0 0 0 .043 0 4.55 4.55 0 0 1 3.046.275l.047.022.116.057a4.58 4.58 0 0 1 2.188 2.399q.313.765.315 1.595a4.2 4.2 0 0 1-.134 1.223.12.12 0 0 0 .03.115q.89.91 1.183 2.17.433 2.138-.887 3.854l-.136.166a4.55 4.55 0 0 1-2.201 1.388.12.12 0 0 0-.081.076c-.191.551-.383 1.023-.74 1.494-.9 1.187-2.222 1.846-3.711 1.838q-1.78-.009-3.157-1.302a.11.11 0 0 0-.105-.024c-.388.125-.78.143-1.204.138a4.44 4.44 0 0 1-1.945-.466 4.54 4.54 0 0 1-1.61-1.335c-.152-.202-.303-.392-.414-.617a6 6 0 0 1-.37-.961 4.6 4.6 0 0 1-.014-2.298.1.1 0 0 0 .006-.056.1.1 0 0 0-.027-.048 4.5 4.5 0 0 1-1.034-1.651 3.9 3.9 0 0 1-.251-1.192 5.2 5.2 0 0 1 .141-1.6Q3.659 7.92 5.086 6.97q.318-.212.601-.33a6 6 0 0 1 .646-.227.1.1 0 0 0 .065-.066 4.5 4.5 0 0 1 .829-1.615 4.54 4.54 0 0 1 1.837-1.388z";

const CODEX_PROMPT_PATH =
  "M12.546 13.909a.637.637 0 0 0 0 1.272h3.636a.637.637 0 1 0 0-1.272zM8.462 9.23a.637.637 0 0 0-1.106.631l1.272 2.224-1.266 2.136a.636.636 0 1 0 1.095.649l1.454-2.455a.64.64 0 0 0 .005-.64z";

const GEMINI_STAR_PATH =
  "M12 2C12.9 7.2 16.8 11.1 22 12C16.8 12.9 12.9 16.8 12 22C11.1 16.8 7.2 12.9 2 12C7.2 11.1 11.1 7.2 12 2Z";

const ANTIGRAVITY_ARCH_PATH =
  "M19.94 20.59c1.09.82 2.73.27 1.23-1.23C16.67 15 17.62 3 12.03 3S7.39 15 2.89 19.36c-1.64 1.64.14 2.05 1.23 1.23c4.23-2.86 3.95-7.91 7.91-7.91s3.68 5.05 7.91 7.91";

/**
 * Official OpenCode geometric 4x5 blocky "O" mark (opencode.ai/brand) scaled to
 * an integer 4px grid inside 24x24: outer 16x20 frame with 8x12 inner counter
 * and signature 8x8 lower inner shade block.
 */
const OPENCODE_FRAME_PATH = "M4 2h16v20H4V2zm4 4v12h8V6H8z";
const OPENCODE_INNER_SHADE_PATH = "M8 10h8v8H8z";

const REMOTE_SIGNAL_SVG_INNER =
  '<path d="M19 1.6A3.8 3.8 0 0 1 22.8 5.4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><circle cx="19.6" cy="4.8" r="1.2" fill="currentColor"/>';

let autoGradientSeq = 0;

function fnv1aHash36(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36).padStart(6, "0");
}

function makeAntigravityGradientId(gradientKey?: string): string {
  if (gradientKey) {
    return `cag-${fnv1aHash36(gradientKey)}`;
  }
  autoGradientSeq = (autoGradientSeq + 1) % 0x7fffffff;
  return `cag-a${autoGradientSeq.toString(36)}`;
}

function buildAntigravityArchBody(
  scaleTransform: string,
  multicolor: boolean,
  gradientKey?: string,
): string {
  if (!multicolor) {
    return `<g${scaleTransform}><path fill="currentColor" d="${ANTIGRAVITY_ARCH_PATH}"/></g>`;
  }
  const gradId = makeAntigravityGradientId(gradientKey);
  return (
    `<defs><linearGradient id="${gradId}" x1="2" y1="20" x2="22" y2="16" gradientUnits="userSpaceOnUse">` +
    '<stop offset="0%" stop-color="#4285F4"/>' +
    '<stop offset="30%" stop-color="#4285F4"/>' +
    '<stop offset="48%" stop-color="#EA4335"/>' +
    '<stop offset="68%" stop-color="#FBBC04"/>' +
    '<stop offset="100%" stop-color="#34A853"/>' +
    `</linearGradient></defs><g${scaleTransform}><path fill="url(#${gradId})" d="${ANTIGRAVITY_ARCH_PATH}"/></g>`
  );
}

function buildOpenCodeBody(scaleTransform: string): string {
  return (
    `<g${scaleTransform}>` +
    `<path fill="currentColor" fill-opacity="0.35" d="${OPENCODE_INNER_SHADE_PATH}"/>` +
    `<path fill="currentColor" fill-rule="evenodd" clip-rule="evenodd" d="${OPENCODE_FRAME_PATH}"/>` +
    "</g>"
  );
}

export interface CindySvgIconOptions {
  color?: string;
  remote?: boolean;
  /** Render Google 4-color gradient for Antigravity arch (false keeps crisp `currentColor`). */
  multicolor?: boolean;
  /** Deterministic per-instance key (e.g. from React `useId()`) to isolate SVG gradient IDs. */
  gradientKey?: string;
}

function wrapSvg(inner: string, color?: string): PluginSvgIcon {
  const colorAttr = color ? ` color="${color}"` : "";
  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"${colorAttr}>${inner}</svg>`,
  };
}

export type EngineGlyphKind =
  | "claude"
  | "codex"
  | "opencode"
  | "pi"
  | "antigravity"
  | "gemini"
  | "openai"
  | "anthropic"
  | "generic";

function matchModelFamilyGlyphKind(model: string | null | undefined): EngineGlyphKind | null {
  const m = (model ?? "").toLowerCase();
  if (!m) return null;
  const leaf = m.includes("/") ? m.slice(m.lastIndexOf("/") + 1) : m;
  if (
    m.includes("claude") ||
    m.includes("anthropic") ||
    leaf.includes("opus") ||
    leaf.includes("sonnet") ||
    leaf.includes("haiku")
  ) {
    return "anthropic";
  }
  if (
    m.includes("gpt") ||
    m.includes("codex") ||
    m.includes("openai") ||
    /^o[134](?:$|[._-])/.test(leaf)
  ) {
    return "openai";
  }
  if (m.includes("gemini") || m.includes("google")) return "gemini";
  return null;
}

export function resolveEngineGlyphKind(
  provider: string | null | undefined,
  model?: string | null,
): EngineGlyphKind {
  const p = (provider ?? "").toLowerCase();
  if (p.includes("claude")) return "claude";
  if (p.includes("codex")) return "codex";
  if (p.includes("opencode") || p === "open-code" || p === "open_code") return "opencode";
  if (p === "pi" || p.startsWith("pi-") || p.endsWith("-pi")) return "pi";
  if (p.includes("antigravity") || p === "agy") return "antigravity";
  if (p.includes("gemini") || p.includes("google")) return "gemini";
  if (p.includes("anthropic")) return "anthropic";
  if (p.includes("openai")) return "openai";

  // Fallback by model family when provider name is generic
  return matchModelFamilyGlyphKind(model) ?? "generic";
}

/** True when Cindy provides a dedicated brand/engine SVG rather than the generic fallback mark. */
export function hasCustomCindyIcon(
  provider: string | null | undefined,
  model?: string | null,
): boolean {
  return resolveEngineGlyphKind(provider, model) !== "generic";
}

/**
 * Returns the provider/brand mark for model rows, rail, and composer pill
 * (e.g. Anthropic A\, OpenAI blossom, OpenCode block O, Pi π, Antigravity floating arch, Gemini 4-point star).
 */
export function getBrandSvgIcon(
  provider: string | null | undefined,
  model?: string | null,
  options?: CindySvgIconOptions,
): PluginSvgIcon {
  const kind = resolveEngineGlyphKind(provider, model);
  const remoteOverlay = options?.remote ? REMOTE_SIGNAL_SVG_INNER : "";
  const scaleTransform = options?.remote ? ' transform="translate(0 2) scale(0.86)"' : "";

  let body: string;
  switch (kind) {
    case "claude":
    case "anthropic":
      body = `<g${scaleTransform}><path fill="currentColor" d="${ANTHROPIC_PATH}"/></g>`;
      break;
    case "codex":
    case "openai":
      body = `<g${scaleTransform}><path fill="currentColor" d="${OPENAI_PATH}"/></g>`;
      break;
    case "opencode":
      body = buildOpenCodeBody(scaleTransform);
      break;
    case "pi":
      body = `<g${scaleTransform} fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3.6 6.6h16.8"/><path d="M8.4 6.6v11.8"/><path d="M15.6 6.6v9.6c0 1.5.9 2.2 2.4 2.2"/></g>`;
      break;
    case "antigravity":
      body = buildAntigravityArchBody(scaleTransform, Boolean(options?.multicolor), options?.gradientKey);
      break;
    case "gemini":
      body = `<g${scaleTransform}><path fill="currentColor" d="${GEMINI_STAR_PATH}"/></g>`;
      break;
    default:
      body = `<g${scaleTransform} fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="4"/><circle cx="12" cy="12" r="2.6" fill="currentColor" stroke="none"/></g>`;
      break;
  }

  return wrapSvg(`${body}${remoteOverlay}`, options?.color);
}

/**
 * Returns the agent harness / CLI mark for sidebar task rows and model row right-hand badges
 * (Claude Code pixel face, Codex flower + `>_`, OpenCode block O, Pi `π`, Antigravity floating arch, Gemini).
 */
export function getEngineSvgIcon(
  provider: string | null | undefined,
  model?: string | null,
  options?: CindySvgIconOptions,
): PluginSvgIcon {
  const kind = resolveEngineGlyphKind(provider, model);
  const remoteOverlay = options?.remote ? REMOTE_SIGNAL_SVG_INNER : "";
  const scaleTransform = options?.remote ? ' transform="translate(0 2.2) scale(0.86)"' : "";

  let body: string;
  switch (kind) {
    case "claude":
    case "anthropic":
      body = `<g${scaleTransform}><path fill="currentColor" fill-rule="evenodd" clip-rule="evenodd" d="${CLAUDE_CODE_PATH}"/></g>`;
      break;
    case "codex":
      body = `<g${scaleTransform}><path fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="${CODEX_OUTLINE_PATH}"/><path fill="currentColor" stroke="currentColor" stroke-width="0.45" stroke-linejoin="round" d="${CODEX_PROMPT_PATH}"/></g>`;
      break;
    case "openai":
      body = `<g${scaleTransform}><path fill="currentColor" d="${OPENAI_PATH}"/></g>`;
      break;
    case "opencode":
      body = buildOpenCodeBody(scaleTransform);
      break;
    case "pi":
      body = `<g${scaleTransform} fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3.6 6.6h16.8"/><path d="M8.4 6.6v11.8"/><path d="M15.6 6.6v9.6c0 1.5.9 2.2 2.4 2.2"/></g>`;
      break;
    case "antigravity":
      body = buildAntigravityArchBody(scaleTransform, Boolean(options?.multicolor), options?.gradientKey);
      break;
    case "gemini":
      body = `<g${scaleTransform}><path fill="currentColor" d="${GEMINI_STAR_PATH}"/></g>`;
      break;
    default:
      body = `<g${scaleTransform} fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none"/></g>`;
      break;
  }

  return wrapSvg(`${body}${remoteOverlay}`, options?.color);
}

export function getRemoteSignalOverlaySvgIcon(color?: string): PluginSvgIcon {
  return wrapSvg(REMOTE_SIGNAL_SVG_INNER, color);
}

export function getFastBoltSvgIcon(color?: string): PluginSvgIcon {
  return wrapSvg('<path fill="currentColor" d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/>', color);
}

export function getStarSvgIcon(filled: boolean, color?: string): PluginSvgIcon {
  if (filled) {
    return wrapSvg(
      '<polygon fill="currentColor" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
      color,
    );
  }
  return wrapSvg(
    '<polygon fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
    color,
  );
}
