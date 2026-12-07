import { Marked, type Token } from "marked";
import type {
  BackgroundPresetId,
  CardTheme,
  RenderMessageInput,
  RenderShareImageInput,
} from "../shared/contracts";
import { maskLocalPaths } from "../shared/text-utils";
import { highlightCodeBlock } from "./syntax-highlight";

const DOUBLE_TILDE_DEL_RE = /^(~~)(?=[^\s~])((?:\\.|[^\\])*?(?:\\.|[^\s~\\]))\1(?=[^~]|$)/;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function extractInlinePlainText(tokens: readonly Token[] | undefined): string {
  if (!tokens || tokens.length === 0) return "";
  let out = "";
  for (const token of tokens) {
    if (token.type === "br") {
      out += " ";
      continue;
    }
    if ("tokens" in token && Array.isArray(token.tokens) && token.tokens.length > 0) {
      out += extractInlinePlainText(token.tokens);
    } else if ("text" in token && typeof token.text === "string") {
      out += token.text;
    }
  }
  return out;
}

export function formatDateLabel(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function createMarkdownParser(): Marked {
  const md = new Marked({
    gfm: true,
    breaks: true,
  });

  md.use({
    tokenizer: {
      // Require double-tilde (~~...~~) for GFM strikethrough so single `~`
      // (including masked home paths `~/...` and numeric ranges `10~20`) never triggers <del>.
      del(src) {
        const cap = DOUBLE_TILDE_DEL_RE.exec(src);
        if (cap) {
          return {
            type: "del",
            raw: cap[0],
            text: cap[2],
            tokens: this.lexer.inlineTokens(cap[2]),
          };
        }
        return undefined;
      },
    },
    renderer: {
      html({ text }) {
        return escapeHtml(text);
      },
      code({ text, lang }) {
        const displayLang = (lang ?? "").trim().split(/\s+/)[0] ?? "";
        const highlighted = highlightCodeBlock(text, displayLang);
        const langBadge = displayLang
          ? `<div class="code-header"><span class="code-lang">${escapeHtml(displayLang)}</span></div>`
          : "";

        return `<div class="code-block">${langBadge}<pre><code class="hljs">${highlighted}</code></pre></div>`;
      },
      table(token) {
        let headerHtml = "";
        for (const cell of token.header) {
          const align =
            cell.align === "left" || cell.align === "center" || cell.align === "right"
              ? ` style="text-align:${cell.align}"`
              : "";
          headerHtml += `<th${align}>${this.parser.parseInline(cell.tokens)}</th>`;
        }
        let bodyHtml = "";
        for (const row of token.rows) {
          let rowHtml = "";
          for (const cell of row) {
            const align =
              cell.align === "left" || cell.align === "center" || cell.align === "right"
                ? ` style="text-align:${cell.align}"`
                : "";
            rowHtml += `<td${align}>${this.parser.parseInline(cell.tokens)}</td>`;
          }
          bodyHtml += `<tr>${rowHtml}</tr>`;
        }
        let colCount = token.header.length;
        for (const row of token.rows) {
          if (row.length > colCount) colCount = row.length;
        }
        const widthClass =
          colCount >= 6
            ? " table-dense"
            : colCount >= 4
              ? " table-wide"
              : colCount >= 3
                ? " table-mid"
                : "";
        return `<div class="table-wrap${widthClass}"><table><thead><tr>${headerHtml}</tr></thead><tbody>${bodyHtml}</tbody></table></div>`;
      },
      link({ href, title, tokens }) {
        const label = this.parser.parseInline(tokens);
        const safeHref = href && /^https?:\/\//i.test(href) ? escapeHtml(href) : "";
        const titleAttr = title ? ` title="${escapeHtml(title)}"` : "";
        if (!safeHref) {
          return `<span class="md-link">${label}</span>`;
        }
        return `<a class="md-link" href="${safeHref}"${titleAttr}>${label}</a>`;
      },
      image({ text, tokens }) {
        const alt = (tokens ? extractInlinePlainText(tokens) : text).trim();
        return `<span class="md-link">[图片${alt ? `: ${escapeHtml(alt)}` : ""}]</span>`;
      },
    },
  });

  return md;
}

const markdownParser = createMarkdownParser();

function renderMarkdown(rawText: string, maskPaths: boolean): string {
  const prepared = maskPaths ? maskLocalPaths(rawText) : rawText;
  return markdownParser.parse(prepared, { async: false }) as string;
}

function getStageBackgroundCss(preset: BackgroundPresetId): {
  css: string;
  isDarkBackdrop: boolean;
} {
  switch (preset) {
    case "none":
      return { css: "transparent", isDarkBackdrop: false };
    case "midnight":
      return {
        isDarkBackdrop: true,
        css: [
          "radial-gradient(ellipse 92% 76% at 12% 10%, rgba(21, 96, 98, 0.72) 0%, transparent 56%)",
          "radial-gradient(ellipse 88% 72% at 88% 16%, rgba(15, 45, 92, 0.80) 0%, transparent 60%)",
          "radial-gradient(ellipse 76% 68% at 52% 96%, rgba(9, 29, 64, 0.74) 0%, transparent 62%)",
          "linear-gradient(148deg, #0b2029 0%, #071526 48%, #040d1b 100%)",
        ].join(", "),
      };
    case "silver":
      return {
        isDarkBackdrop: false,
        css: [
          "radial-gradient(ellipse 85% 70% at 16% 12%, rgba(255, 255, 255, 0.85) 0%, transparent 58%)",
          "linear-gradient(138deg, #edf1f7 0%, #d3dce8 52%, #e3eaf2 100%)",
        ].join(", "),
      };
    case "violet":
      return {
        isDarkBackdrop: true,
        css: [
          "radial-gradient(ellipse 80% 70% at 14% 12%, rgba(129, 140, 248, 0.78) 0%, transparent 56%)",
          "radial-gradient(ellipse 75% 75% at 88% 85%, rgba(236, 72, 153, 0.72) 0%, transparent 60%)",
          "linear-gradient(135deg, #5649f2 0%, #9846eb 50%, #df4799 100%)",
        ].join(", "),
      };
    case "ocean":
      return {
        isDarkBackdrop: true,
        css: [
          "radial-gradient(ellipse 82% 72% at 16% 16%, rgba(56, 189, 248, 0.65) 0%, transparent 58%)",
          "radial-gradient(ellipse 78% 70% at 86% 86%, rgba(13, 148, 136, 0.75) 0%, transparent 60%)",
          "linear-gradient(138deg, #0284c7 0%, #0d9488 54%, #0f5860 100%)",
        ].join(", "),
      };
    case "sunset":
      return {
        isDarkBackdrop: true,
        css: [
          "radial-gradient(ellipse 82% 70% at 18% 15%, rgba(251, 191, 36, 0.45) 0%, transparent 58%)",
          "radial-gradient(ellipse 75% 70% at 85% 88%, rgba(154, 52, 18, 0.75) 0%, transparent 62%)",
          "linear-gradient(138deg, #f97316 0%, #dc551f 52%, #923012 100%)",
        ].join(", "),
      };
  }
}

function getProviderDisplayName(provider?: string, model?: string | null): string {
  const cleanModel = model?.trim();
  if (cleanModel) return cleanModel;
  const cleanProvider = provider?.trim();
  if (!cleanProvider) return "AI";
  return cleanProvider.charAt(0).toUpperCase() + cleanProvider.slice(1);
}

/**
 * Renders unified left-aligned Lody fixed-template message flow:
 * - User prompts sit in a subtle tinted block aligned to the exact same gutter.
 * - Assistant replies flow as clean editorial Markdown prose.
 * - Vertical rhythm separates distinct turns with double the intra-turn gap.
 */
function renderUnifiedCardBody(
  messages: readonly RenderMessageInput[],
  title: string,
  maskPaths: boolean,
): string {
  const safeTitle = escapeHtml(maskPaths ? maskLocalPaths(title) : title);
  const titleHtml = safeTitle.trim() ? `<h1 class="card-title">${safeTitle}</h1>` : "";

  const blocks = messages.map((msg, idx) => {
    const prev = idx > 0 ? messages[idx - 1] : null;
    const extraTurnGap =
      prev !== null && msg.role === "user" && prev.role !== "user" ? " turn-break" : "";

    if (msg.role === "user") {
      const content = renderMarkdown(msg.text, maskPaths);
      return `<div class="user-block${extraTurnGap}"><div class="prose user-prose">${content}</div></div>`;
    }
    if (msg.role === "reasoning") {
      const content = renderMarkdown(msg.text, maskPaths);
      return `<div class="thought-box${extraTurnGap}"><div class="thought-label">思考过程</div><div class="prose thought-body">${content}</div></div>`;
    }
    if (msg.role === "tool") {
      return `<div class="tool-summary-pill${extraTurnGap}">${escapeHtml(maskPaths ? maskLocalPaths(msg.text) : msg.text)}</div>`;
    }
    return `<div class="prose assistant-section${extraTurnGap}">${renderMarkdown(msg.text, maskPaths)}</div>`;
  });

  return `${titleHtml}<div class="card-flow">${blocks.join("")}</div>`;
}

function buildThemeVariables(theme: CardTheme, isTransparent: boolean): string {
  if (theme === "dark") {
    return `
      --card-bg: #161922;
      --card-border: ${isTransparent ? "rgba(255, 255, 255, 0.14)" : "rgba(255, 255, 255, 0.08)"};
      --card-shadow: ${isTransparent ? "0 12px 36px rgba(0, 0, 0, 0.32)" : "0 24px 64px rgba(0, 0, 0, 0.45), 0 4px 16px rgba(0, 0, 0, 0.25)"};
      --text-primary: #f1f5f9;
      --text-body: #d5dce6;
      --text-muted: #8b96a8;
      --divider: rgba(255, 255, 255, 0.08);
      --inline-code-bg: #222a3a;
      --inline-code-border: rgba(147, 197, 253, 0.16);
      --inline-code-fg: #93c5fd;
      --code-bg: #0e1118;
      --code-header-bg: #151924;
      --code-border: rgba(255, 255, 255, 0.08);
      --code-fg: #e2e8f0;
      --quote-bg: rgba(255, 255, 255, 0.03);
      --quote-border: #3b82f6;
      --table-head-bg: #1d2230;
      --table-stripe-bg: rgba(255, 255, 255, 0.025);
      --table-border: rgba(255, 255, 255, 0.09);
      --user-block-bg: #202736;
      --user-block-border: rgba(255, 255, 255, 0.08);
      --pill-bg: rgba(255, 255, 255, 0.07);
      --pill-fg: #cbd5e1;
      --link-fg: #60a5fa;
      --hljs-keyword: #c084fc;
      --hljs-string: #86efac;
      --hljs-number: #fdba74;
      --hljs-title: #60a5fa;
      --hljs-comment: #64748b;
      --hljs-attr: #7dd3fc;
      --hljs-built_in: #f472b6;
    `;
  }

  return `
    --card-bg: #ffffff;
    --card-border: ${isTransparent ? "rgba(15, 23, 42, 0.10)" : "rgba(255, 255, 255, 0.65)"};
    --card-shadow: ${isTransparent ? "0 10px 30px rgba(15, 23, 42, 0.12)" : "0 24px 60px rgba(6, 15, 32, 0.28), 0 4px 16px rgba(6, 15, 32, 0.12)"};
    --text-primary: #111827;
    --text-body: #1f2937;
    --text-muted: #6b7280;
    --divider: #e5e7eb;
    --inline-code-bg: #edf4fc;
    --inline-code-border: rgba(59, 130, 246, 0.15);
    --inline-code-fg: #1e3a5f;
    --code-bg: #f6f8fa;
    --code-header-bg: #edf1f6;
    --code-border: #e2e8f0;
    --code-fg: #1e293b;
    --quote-bg: #f8fafc;
    --quote-border: #3b82f6;
    --table-head-bg: #f3f6fa;
    --table-stripe-bg: #fafbfd;
    --table-border: #e2e8f0;
    --user-block-bg: #f3f6fa;
    --user-block-border: #e5eaf2;
    --pill-bg: #f3f4f6;
    --pill-fg: #4b5563;
    --link-fg: #2563eb;
    --hljs-keyword: #8250df;
    --hljs-string: #116329;
    --hljs-number: #b35900;
    --hljs-title: #0550ae;
    --hljs-comment: #6e7781;
    --hljs-attr: #0a3069;
    --hljs-built_in: #953800;
  `;
}

export function buildShareCardHtml(
  input: RenderShareImageInput,
  dateLabel?: string,
): {
  html: string;
  viewportWidth: number;
} {
  const isTransparent = input.background === "none";
  const stageBg = getStageBackgroundCss(input.background);
  const pad = Math.max(0, Math.min(120, Math.round(input.padding)));
  const isChat = input.mode === "conversation";
  const cardWidth = Math.max(320, Math.min(1080, Math.round(input.width)));
  const viewportWidth = cardWidth + pad * 2;
  const providerLabel = getProviderDisplayName(input.provider, input.model);
  const gutterX = isChat ? 26 : 44;
  const gutterY = isChat ? 28 : 40;

  // Lody sign-off rule: brand sits on backdrop mat when mat >= 24px, otherwise falls back into metadata bar
  const showBackdropBrand = input.showMetaFooter && !isTransparent && pad >= 24;
  const brandInk = stageBg.isDarkBackdrop ? "rgba(255,255,255,0.65)" : "rgba(15,23,42,0.48)";

  const bodyHtml = renderUnifiedCardBody(input.messages, input.title, input.maskPaths);

  const footerHtml = input.showMetaFooter
    ? `<div class="card-footer">
        <span class="footer-brand">${escapeHtml(showBackdropBrand ? providerLabel : `Paseo · ${providerLabel}`)}</span>
        <span class="footer-date">${escapeHtml(dateLabel ?? formatDateLabel())}</span>
      </div>`
    : "";

  const backdropBrandHtml = showBackdropBrand
    ? `<div class="backdrop-brand">Paseo</div>`
    : "";

  const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline';" />
<style>
  :root {
    ${buildThemeVariables(input.theme, isTransparent)}
  }
  * {
    box-sizing: border-box;
  }
  html, body {
    margin: 0;
    padding: 0;
    background: transparent;
    -webkit-font-smoothing: antialiased;
    -moz-osx-font-smoothing: grayscale;
    text-rendering: optimizeLegibility;
    font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "SF Pro Text", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", "Helvetica Neue", Arial, sans-serif;
  }
  #share-stage {
    width: ${viewportWidth}px;
    padding: ${pad}px;
    ${showBackdropBrand ? `padding-bottom: ${Math.max(18, Math.round(pad * 0.62))}px;` : ""}
    background: ${stageBg.css};
    display: flex;
    flex-direction: column;
    align-items: center;
  }
  .share-card {
    width: ${cardWidth}px;
    background: var(--card-bg);
    border: 1px solid var(--card-border);
    border-radius: ${pad === 0 && isTransparent ? 16 : isChat ? 18 : 22}px;
    box-shadow: ${pad < 16 ? "none" : "var(--card-shadow)"};
    padding: ${gutterY}px ${gutterX}px;
    color: var(--text-body);
    overflow: hidden;
  }
  .backdrop-brand {
    margin-top: ${Math.max(12, Math.round(pad * 0.34))}px;
    font-size: 12px;
    font-weight: 500;
    letter-spacing: 0.04em;
    color: ${brandInk};
  }
  .card-title {
    margin: 0 0 ${isChat ? 18 : 24}px 0;
    font-size: ${isChat ? 21 : 27}px;
    font-weight: 700;
    line-height: 1.32;
    letter-spacing: -0.02em;
    color: var(--text-primary);
  }
  .card-flow {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .turn-break {
    margin-top: 14px;
  }
  .user-block {
    background: var(--user-block-bg);
    border: 1px solid var(--user-block-border);
    border-radius: 12px;
    padding: ${isChat ? "11px 14px" : "14px 18px"};
  }
  .user-prose {
    color: var(--text-primary);
  }
  .thought-box {
    background: var(--quote-bg);
    border-left: 3px solid var(--divider);
    border-radius: 8px;
    padding: 10px 14px;
    color: var(--text-muted);
  }
  .thought-label {
    font-size: 11.5px;
    font-weight: 600;
    margin-bottom: 4px;
    color: var(--text-muted);
  }
  .thought-body {
    font-size: 13.5px;
    color: var(--text-muted);
  }
  .tool-summary-pill {
    display: inline-flex;
    align-items: center;
    align-self: flex-start;
    padding: 5px 11px;
    border-radius: 8px;
    font-size: 12px;
    font-family: "SF Mono", "JetBrains Mono", ui-monospace, Menlo, Consolas, monospace;
    background: var(--pill-bg);
    color: var(--pill-fg);
    border: 1px solid var(--divider);
  }

  /* Shared fixed typography across chat & post modes (Lody rule) */
  .prose {
    font-size: 15px;
    line-height: 1.76;
    color: var(--text-body);
    word-wrap: break-word;
    overflow-wrap: anywhere;
  }
  .prose > :first-child { margin-top: 0; }
  .prose > :last-child { margin-bottom: 0; }
  .prose p { margin: 0 0 13px 0; }
  .prose h1 { margin: 24px 0 11px 0; font-size: 21px; font-weight: 700; line-height: 1.35; color: var(--text-primary); }
  .prose h2 { margin: 22px 0 10px 0; font-size: 18px; font-weight: 700; line-height: 1.38; color: var(--text-primary); }
  .prose h3 { margin: 18px 0 8px 0; font-size: 16px; font-weight: 700; line-height: 1.4; color: var(--text-primary); }
  .prose h4, .prose h5, .prose h6 { margin: 14px 0 6px 0; font-size: 15px; font-weight: 700; color: var(--text-primary); }
  .prose strong { font-weight: 650; color: var(--text-primary); }
  .prose ul, .prose ol { margin: 0 0 13px 0; padding-left: 20px; }
  .prose li { margin: 4px 0; }
  .prose li > p { margin-bottom: 5px; }
  .prose hr { border: 0; border-top: 1px solid var(--divider); margin: 18px 0; }
  .prose blockquote {
    margin: 13px 0;
    padding: 10px 14px;
    background: var(--quote-bg);
    border-left: 3px solid var(--quote-border);
    border-radius: 0 8px 8px 0;
    color: var(--text-muted);
  }
  .prose :not(pre) > code {
    font-family: "SF Mono", "JetBrains Mono", ui-monospace, Menlo, Consolas, monospace;
    font-size: 13px;
    padding: 2px 6px;
    margin: 0 1px;
    border-radius: 6px;
    background: var(--inline-code-bg);
    border: 1px solid var(--inline-code-border);
    color: var(--inline-code-fg);
    word-break: break-word;
  }
  .md-link {
    color: var(--link-fg);
    text-decoration: none;
    border-bottom: 1px solid rgba(59, 130, 246, 0.35);
  }

  /* Unconditional soft-wrap code blocks so nothing clips in exported images */
  .code-block {
    margin: 13px 0;
    border-radius: 11px;
    overflow: hidden;
    background: var(--code-bg);
    border: 1px solid var(--code-border);
  }
  .code-header {
    display: flex;
    align-items: center;
    padding: 6px 14px;
    background: var(--code-header-bg);
    border-bottom: 1px solid var(--code-border);
  }
  .code-lang {
    font-family: "SF Mono", "JetBrains Mono", ui-monospace, Menlo, Consolas, monospace;
    font-size: 11px;
    font-weight: 600;
    text-transform: lowercase;
    color: var(--text-muted);
  }
  .code-block pre {
    margin: 0;
    padding: 13px 15px;
    font-size: 13px;
    line-height: 1.6;
    width: auto;
    min-width: 0;
    overflow-x: hidden;
    white-space: pre-wrap;
    word-break: break-word;
  }
  .code-block code {
    display: block;
    font-family: "SF Mono", "JetBrains Mono", ui-monospace, Menlo, Consolas, monospace;
    font-size: 13px;
    line-height: 1.6;
    color: var(--code-fg);
  }

  .hljs-keyword, .hljs-selector-tag, .hljs-meta .hljs-keyword { color: var(--hljs-keyword); font-weight: 500; }
  .hljs-string, .hljs-regexp, .hljs-addition { color: var(--hljs-string); }
  .hljs-number, .hljs-literal, .hljs-symbol { color: var(--hljs-number); }
  .hljs-title, .hljs-section, .hljs-name { color: var(--hljs-title); }
  .hljs-comment, .hljs-quote { color: var(--hljs-comment); font-style: italic; }
  .hljs-attr, .hljs-attribute, .hljs-variable, .hljs-property { color: var(--hljs-attr); }
  .hljs-built_in, .hljs-type, .hljs-class .hljs-title { color: var(--hljs-built_in); }

  .table-wrap {
    margin: 14px 0;
    max-width: 100%;
    border-radius: 10px;
    overflow: hidden;
    border: 1px solid var(--table-border);
  }
  .table-wrap table {
    width: 100%;
    max-width: 100%;
    border-collapse: collapse;
    table-layout: auto;
    font-size: ${isChat ? 12 : 13.5}px;
    line-height: 1.5;
  }
  .table-wrap thead th {
    background: var(--table-head-bg);
    color: var(--text-primary);
    font-weight: 650;
    text-align: left;
    padding: ${isChat ? "7px 8px" : "9px 11px"};
    border-bottom: 1px solid var(--table-border);
    min-width: 0;
    overflow-wrap: anywhere;
    word-break: break-word;
  }
  .table-wrap tbody td {
    padding: ${isChat ? "7px 8px" : "8px 11px"};
    border-bottom: 1px solid var(--table-border);
    vertical-align: top;
    min-width: 0;
    overflow-wrap: anywhere;
    word-break: break-word;
  }
  .table-wrap th code,
  .table-wrap td code {
    font-size: 0.9em;
    padding: 1px 4px;
    overflow-wrap: anywhere;
    word-break: break-word;
  }
  ${
    isChat || cardWidth <= 480
      ? `.table-wrap.table-mid table { table-layout: fixed; font-size: 11.5px; line-height: 1.45; }
  .table-wrap.table-mid thead th,
  .table-wrap.table-mid tbody td { padding: 6px 6px; }`
      : ""
  }
  .table-wrap.table-wide table {
    table-layout: fixed;
    font-size: ${isChat || cardWidth <= 480 ? 10.5 : 12.5}px;
    line-height: 1.42;
  }
  .table-wrap.table-wide thead th,
  .table-wrap.table-wide tbody td {
    padding: ${isChat || cardWidth <= 480 ? "5px 5px" : "7px 8px"};
  }
  .table-wrap.table-dense table {
    table-layout: fixed;
    font-size: ${isChat || cardWidth <= 480 ? 9.5 : 11.5}px;
    line-height: 1.38;
  }
  .table-wrap.table-dense thead th,
  .table-wrap.table-dense tbody td {
    padding: ${isChat || cardWidth <= 480 ? "4px 4px" : "6px 6px"};
  }
  .table-wrap tbody tr:last-child td { border-bottom: none; }
  .table-wrap tbody tr:nth-child(even) td { background: var(--table-stripe-bg); }

  .card-footer {
    margin-top: 24px;
    padding-top: 13px;
    border-top: 1px solid var(--divider);
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 12px;
    color: var(--text-muted);
  }
  .footer-brand { font-weight: 500; }
  .footer-date { font-variant-numeric: tabular-nums; }
</style>
</head>
<body>
  <div id="share-stage">
    <article class="share-card">
      ${bodyHtml}
      ${footerHtml}
    </article>
    ${backdropBrandHtml}
  </div>
</body>
</html>`;

  return { html, viewportWidth };
}
