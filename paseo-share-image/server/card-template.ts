import { Marked, type Token } from "marked";
import type {
  BackgroundPresetId,
  CardTheme,
  RenderMessageInput,
  RenderShareImageInput,
  ShareTodoItem,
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

const MATH_PLACEHOLDER_PREFIX = "\uE000PMATH";
const MATH_PLACEHOLDER_SUFFIX = "\uE001";
const MATH_BLOCK_PARAGRAPH_RE = /<p>\s*\uE000PMATH(\d+)\uE001\s*<\/p>/g;
const MATH_PLACEHOLDER_RE = /\uE000PMATH(\d+)\uE001/g;
const MAX_MATH_DEPTH = 16;

interface ExtractedMathSlot {
  readonly source: string;
  readonly display: boolean;
}

const LATEX_SYMBOLS: Record<string, string> = {
  // Lowercase Greek
  alpha: "α",
  beta: "β",
  gamma: "γ",
  delta: "δ",
  epsilon: "ϵ",
  varepsilon: "ε",
  zeta: "ζ",
  eta: "η",
  theta: "θ",
  vartheta: "ϑ",
  iota: "ι",
  kappa: "κ",
  lambda: "λ",
  mu: "μ",
  nu: "ν",
  xi: "ξ",
  pi: "π",
  varpi: "ϖ",
  rho: "ρ",
  varrho: "ϱ",
  sigma: "σ",
  varsigma: "ς",
  tau: "τ",
  upsilon: "υ",
  phi: "ϕ",
  varphi: "φ",
  chi: "χ",
  psi: "ψ",
  omega: "ω",
  // Uppercase Greek
  Gamma: "Γ",
  Delta: "Δ",
  Theta: "Θ",
  Lambda: "Λ",
  Xi: "Ξ",
  Pi: "Π",
  Sigma: "Σ",
  Upsilon: "Υ",
  Phi: "Φ",
  Psi: "Ψ",
  Omega: "Ω",
  // Operators & relations
  le: "≤",
  leq: "≤",
  ge: "≥",
  geq: "≥",
  neq: "≠",
  ne: "≠",
  approx: "≈",
  equiv: "≡",
  sim: "∼",
  simeq: "≃",
  cong: "≅",
  propto: "∝",
  ll: "≪",
  gg: "≫",
  times: "×",
  cdot: "·",
  cdots: "⋯",
  ldots: "…",
  dots: "…",
  vdots: "⋮",
  ddots: "⋱",
  div: "÷",
  pm: "±",
  mp: "∓",
  ast: "∗",
  star: "⋆",
  circ: "∘",
  bullet: "•",
  oplus: "⊕",
  otimes: "⊗",
  // Arrows
  to: "→",
  rightarrow: "→",
  leftarrow: "←",
  gets: "←",
  leftrightarrow: "↔",
  Rightarrow: "⇒",
  implies: "⇒",
  Leftarrow: "⇐",
  Leftrightarrow: "⇔",
  iff: "⇔",
  mapsto: "↦",
  uparrow: "↑",
  downarrow: "↓",
  // Calculus, sets, logic & misc
  infty: "∞",
  sum: "∑",
  prod: "∏",
  int: "∫",
  iint: "∬",
  iiint: "∭",
  oint: "∮",
  partial: "∂",
  nabla: "∇",
  in: "∈",
  notin: "∉",
  ni: "∋",
  subset: "⊂",
  supset: "⊃",
  subseteq: "⊆",
  supseteq: "⊇",
  cup: "∪",
  cap: "∩",
  emptyset: "∅",
  varnothing: "∅",
  setminus: "∖",
  forall: "∀",
  exists: "∃",
  nexists: "∄",
  neg: "¬",
  lnot: "¬",
  land: "∧",
  wedge: "∧",
  lor: "∨",
  vee: "∨",
  top: "⊤",
  bot: "⊥",
  perp: "⊥",
  angle: "∠",
  degree: "°",
  prime: "′",
  hbar: "ℏ",
  ell: "ℓ",
  Re: "ℜ",
  Im: "ℑ",
  aleph: "ℵ",
  therefore: "∴",
  because: "∵",
  langle: "⟨",
  rangle: "⟩",
  lceil: "⌈",
  rceil: "⌉",
  lfloor: "⌊",
  rfloor: "⌋",
  mid: "∣",
};

const LATEX_OPERATOR_NAMES = new Set([
  "sin",
  "cos",
  "tan",
  "cot",
  "sec",
  "csc",
  "arcsin",
  "arccos",
  "arctan",
  "sinh",
  "cosh",
  "tanh",
  "log",
  "ln",
  "lg",
  "exp",
  "lim",
  "limsup",
  "liminf",
  "sup",
  "inf",
  "max",
  "min",
  "arg",
  "argmax",
  "argmin",
  "det",
  "dim",
  "gcd",
  "deg",
  "Pr",
  "ker",
  "hom",
  "mod",
  "bmod",
  "pmod",
]);

const LATEX_BLACKBOARD: Record<string, string> = {
  C: "ℂ",
  E: "𝔼",
  F: "𝔽",
  H: "ℍ",
  N: "ℕ",
  P: "ℙ",
  Q: "ℚ",
  R: "ℝ",
  Z: "ℤ",
};

const LATEX_SPACED_RELATIONS = new Set([
  "le",
  "leq",
  "ge",
  "geq",
  "neq",
  "ne",
  "approx",
  "equiv",
  "sim",
  "simeq",
  "cong",
  "propto",
  "ll",
  "gg",
  "to",
  "rightarrow",
  "leftarrow",
  "gets",
  "leftrightarrow",
  "Rightarrow",
  "implies",
  "Leftarrow",
  "Leftrightarrow",
  "iff",
  "mapsto",
  "in",
  "notin",
  "ni",
  "subset",
  "supset",
  "subseteq",
  "supseteq",
  "cup",
  "cap",
  "setminus",
  "times",
  "cdot",
  "div",
  "pm",
  "mp",
  "land",
  "wedge",
  "lor",
  "vee",
]);

const LATEX_BIG_OPS = new Set(["sum", "prod", "int", "iint", "iiint", "oint"]);

const LATEX_SIZING_CMDS = new Set([
  "left",
  "right",
  "big",
  "Big",
  "bigg",
  "Bigg",
  "bigl",
  "bigr",
  "Bigl",
  "Bigr",
  "biggl",
  "biggr",
  "Biggl",
  "Biggr",
  "middle",
]);

function isEscapedAt(text: string, idx: number): boolean {
  let backslashes = 0;
  for (let j = idx - 1; j >= 0 && text[j] === "\\"; j -= 1) {
    backslashes += 1;
  }
  return backslashes % 2 === 1;
}

function looksLikeCurrencyProse(inner: string): boolean {
  // Reject spans like "5 and " or "100 USD for " that start with a bare currency number
  // followed by natural-language words and contain no LaTeX commands or math operators.
  return /^\d+(?:[.,]\d+)?\s+[A-Za-z\u4e00-\u9fff]/.test(inner) && !/[\\=<>^_+\-*/(){}[\]]/.test(inner);
}

function extractMathPreservingCode(markdown: string): {
  text: string;
  slots: ExtractedMathSlot[];
} {
  const slots: ExtractedMathSlot[] = [];
  const out: string[] = [];
  const len = markdown.length;
  let i = 0;

  const pushSlot = (source: string, display: boolean): string => {
    const idx = slots.length;
    slots.push({ source, display });
    return `${MATH_PLACEHOLDER_PREFIX}${idx}${MATH_PLACEHOLDER_SUFFIX}`;
  };

  while (i < len) {
    // 1. Protect fenced code blocks (``` or ~~~) at line starts.
    if (i === 0 || markdown[i - 1] === "\n") {
      let indent = i;
      while (indent < len && indent - i < 3 && markdown[indent] === " ") {
        indent += 1;
      }
      const ch = markdown[indent];
      if (ch === "`" || ch === "~") {
        let fenceEnd = indent;
        while (fenceEnd < len && markdown[fenceEnd] === ch) {
          fenceEnd += 1;
        }
        const fenceLen = fenceEnd - indent;
        if (fenceLen >= 3) {
          // Backtick info strings cannot contain backticks in CommonMark.
          let lineEnd = markdown.indexOf("\n", fenceEnd);
          if (lineEnd === -1) lineEnd = len;
          const info = markdown.slice(fenceEnd, lineEnd);
          if (ch !== "`" || !info.includes("`")) {
            let scan = lineEnd < len ? lineEnd + 1 : len;
            let blockEnd = len;
            while (scan < len) {
              let nextNl = markdown.indexOf("\n", scan);
              if (nextNl === -1) nextNl = len;
              let cIndent = scan;
              while (cIndent < nextNl && cIndent - scan < 3 && markdown[cIndent] === " ") {
                cIndent += 1;
              }
              let cEnd = cIndent;
              while (cEnd < nextNl && markdown[cEnd] === ch) {
                cEnd += 1;
              }
              if (cEnd - cIndent >= fenceLen && markdown.slice(cEnd, nextNl).trim() === "") {
                blockEnd = nextNl < len ? nextNl + 1 : len;
                break;
              }
              scan = nextNl < len ? nextNl + 1 : len;
            }
            out.push(markdown.slice(i, blockEnd));
            i = blockEnd;
            continue;
          }
        }
      }
    }

    // 2. Protect inline code spans (`...`).
    if (markdown[i] === "`") {
      let tickEnd = i;
      while (tickEnd < len && markdown[tickEnd] === "`") {
        tickEnd += 1;
      }
      const tickLen = tickEnd - i;
      let search = tickEnd;
      let closePos = -1;
      while (search < len) {
        const idx = markdown.indexOf("`", search);
        if (idx === -1) break;
        let runEnd = idx;
        while (runEnd < len && markdown[runEnd] === "`") {
          runEnd += 1;
        }
        if (runEnd - idx === tickLen) {
          closePos = runEnd;
          break;
        }
        search = runEnd;
      }
      if (closePos !== -1) {
        out.push(markdown.slice(i, closePos));
        i = closePos;
      } else {
        out.push(markdown.slice(i, tickEnd));
        i = tickEnd;
      }
      continue;
    }

    // 3. Display math: \[ ... \]
    if (markdown[i] === "\\" && markdown[i + 1] === "[" && !isEscapedAt(markdown, i)) {
      let search = i + 2;
      let closeIdx = -1;
      while (search < len) {
        const idx = markdown.indexOf("\\]", search);
        if (idx === -1) break;
        if (!isEscapedAt(markdown, idx)) {
          closeIdx = idx;
          break;
        }
        search = idx + 2;
      }
      if (closeIdx !== -1) {
        const inner = markdown.slice(i + 2, closeIdx).trim();
        if (inner.length > 0) {
          out.push(pushSlot(inner, true));
          i = closeIdx + 2;
          continue;
        }
      }
    }

    // 3b. Inline math: \( ... \)
    if (markdown[i] === "\\" && markdown[i + 1] === "(" && !isEscapedAt(markdown, i)) {
      let search = i + 2;
      let closeIdx = -1;
      while (search < len) {
        if (
          markdown[search] === "\n" &&
          (markdown[search + 1] === "\n" ||
            (markdown[search + 1] === "\r" && markdown[search + 2] === "\n"))
        ) {
          break;
        }
        if (
          markdown[search] === "\\" &&
          markdown[search + 1] === ")" &&
          !isEscapedAt(markdown, search)
        ) {
          closeIdx = search;
          break;
        }
        search += 1;
      }
      if (closeIdx !== -1) {
        const inner = markdown.slice(i + 2, closeIdx).trim();
        if (inner.length > 0) {
          out.push(pushSlot(inner, false));
          i = closeIdx + 2;
          continue;
        }
      }
    }

    // 4. Display math: $$ ... $$
    if (markdown[i] === "$" && markdown[i + 1] === "$" && !isEscapedAt(markdown, i)) {
      let search = i + 2;
      let closeIdx = -1;
      while (search < len) {
        const idx = markdown.indexOf("$$", search);
        if (idx === -1) break;
        if (!isEscapedAt(markdown, idx)) {
          closeIdx = idx;
          break;
        }
        search = idx + 2;
      }
      if (closeIdx !== -1) {
        const inner = markdown.slice(i + 2, closeIdx).trim();
        if (inner.length > 0) {
          out.push(pushSlot(inner, true));
          i = closeIdx + 2;
          continue;
        }
      }
    }

    // 5. Inline math: $...$ (guarding against currency like $5 / $100 / $5 and $10).
    if (
      markdown[i] === "$" &&
      markdown[i + 1] !== "$" &&
      !isEscapedAt(markdown, i) &&
      i + 1 < len &&
      !/[\s]/.test(markdown[i + 1])
    ) {
      let search = i + 1;
      let closeIdx = -1;
      while (search < len) {
        const ch = markdown[search];
        if (ch === "\n" || ch === "\r") {
          break;
        }
        if (ch === "$" && !isEscapedAt(markdown, search)) {
          // Reject $$ as inline closer, whitespace before closer, or digit immediately after closer.
          if (
            markdown[search + 1] !== "$" &&
            search > i + 1 &&
            !/[\s]/.test(markdown[search - 1]) &&
            !(search + 1 < len && /[0-9]/.test(markdown[search + 1]))
          ) {
            closeIdx = search;
            break;
          }
          if (markdown[search + 1] === "$") {
            search += 2;
            continue;
          }
        }
        search += 1;
      }
      if (closeIdx !== -1) {
        const inner = markdown.slice(i + 1, closeIdx);
        if (inner.trim().length > 0 && !looksLikeCurrencyProse(inner)) {
          out.push(pushSlot(inner.trim(), false));
          i = closeIdx + 1;
          continue;
        }
      }
    }

    out.push(markdown[i]);
    i += 1;
  }

  return { text: out.join(""), slots };
}

function readBalancedBraces(src: string, start: number): { content: string; nextIndex: number } {
  let pos = start;
  while (pos < src.length && /\s/.test(src[pos])) pos += 1;
  if (pos >= src.length) return { content: "", nextIndex: pos };

  if (src[pos] === "{") {
    let depth = 0;
    let cur = pos;
    while (cur < src.length) {
      if (src[cur] === "\\" && cur + 1 < src.length) {
        cur += 2;
        continue;
      }
      if (src[cur] === "{") {
        depth += 1;
      } else if (src[cur] === "}") {
        depth -= 1;
        if (depth === 0) {
          return { content: src.slice(pos + 1, cur), nextIndex: cur + 1 };
        }
      }
      cur += 1;
    }
    return { content: src.slice(pos + 1), nextIndex: src.length };
  }

  if (src[pos] === "\\") {
    let end = pos + 1;
    if (end < src.length && /[A-Za-z]/.test(src[end])) {
      while (end < src.length && /[A-Za-z]/.test(src[end])) end += 1;
    } else if (end < src.length) {
      end += 1;
    }
    return { content: src.slice(pos, end), nextIndex: end };
  }

  return { content: src[pos], nextIndex: pos + 1 };
}

function readOptionalBracketArg(
  src: string,
  start: number,
): { content: string; nextIndex: number } | null {
  let pos = start;
  while (pos < src.length && /\s/.test(src[pos])) pos += 1;
  if (src[pos] !== "[") return null;
  let depth = 0;
  let cur = pos;
  while (cur < src.length) {
    if (src[cur] === "\\" && cur + 1 < src.length) {
      cur += 2;
      continue;
    }
    if (src[cur] === "[") depth += 1;
    else if (src[cur] === "]") {
      depth -= 1;
      if (depth === 0) {
        return { content: src.slice(pos + 1, cur), nextIndex: cur + 1 };
      }
    }
    cur += 1;
  }
  return null;
}

function renderLatexInner(src: string, display: boolean, depth = 0): string {
  if (depth > MAX_MATH_DEPTH) {
    return escapeHtml(src);
  }
  const out: string[] = [];
  const len = src.length;
  let i = 0;

  while (i < len) {
    const ch = src[i];

    if (/\s/.test(ch)) {
      while (i < len && /\s/.test(src[i])) i += 1;
      out.push(" ");
      continue;
    }

    if (ch === "{") {
      const group = readBalancedBraces(src, i);
      out.push(renderLatexInner(group.content, display, depth + 1));
      i = group.nextIndex;
      continue;
    }

    if (ch === "}") {
      i += 1;
      continue;
    }

    if (ch === "^" || ch === "_") {
      const tag = ch === "^" ? "sup" : "sub";
      const arg = readBalancedBraces(src, i + 1);
      out.push(`<${tag}>${renderLatexInner(arg.content, display, depth + 1)}</${tag}>`);
      i = arg.nextIndex;
      continue;
    }

    if (ch === "&") {
      out.push('<span class="math-align-gap">&ensp;</span>');
      i += 1;
      continue;
    }

    if (ch === "~") {
      out.push("&nbsp;");
      i += 1;
      continue;
    }

    if (ch === "\\") {
      if (i + 1 >= len) {
        out.push("\\");
        i += 1;
        continue;
      }
      const next = src[i + 1];
      if (!/[A-Za-z]/.test(next)) {
        i += 2;
        if (next === "\\") {
          // Consume optional \\[4pt] spacing argument
          const opt = readOptionalBracketArg(src, i);
          if (opt) i = opt.nextIndex;
          out.push(display ? "<br />" : " ");
        } else if (next === "," || next === ":") {
          out.push("&thinsp;");
        } else if (next === ";" || next === " ") {
          out.push("&ensp;");
        } else if (next === "!") {
          // Negative thin space: omit
        } else if (next === "|") {
          out.push("‖");
        } else {
          out.push(escapeHtml(next));
        }
        continue;
      }

      let cmdEnd = i + 1;
      while (cmdEnd < len && /[A-Za-z]/.test(src[cmdEnd])) cmdEnd += 1;
      const cmd = src.slice(i + 1, cmdEnd);
      i = cmdEnd;

      if (cmd === "frac" || cmd === "dfrac" || cmd === "tfrac" || cmd === "cfrac") {
        const num = readBalancedBraces(src, i);
        const den = readBalancedBraces(src, num.nextIndex);
        i = den.nextIndex;
        out.push(
          `<span class="math-frac"><span class="math-num">${renderLatexInner(num.content, false, depth + 1)}</span><span class="math-den">${renderLatexInner(den.content, false, depth + 1)}</span></span>`,
        );
        continue;
      }

      if (cmd === "sqrt") {
        const rootIdx = readOptionalBracketArg(src, i);
        const radicand = readBalancedBraces(src, rootIdx ? rootIdx.nextIndex : i);
        i = radicand.nextIndex;
        const idxHtml = rootIdx
          ? `<sup class="math-root-idx">${renderLatexInner(rootIdx.content, false, depth + 1)}</sup>`
          : "";
        out.push(
          `<span class="math-sqrt">${idxHtml}<span class="math-rad">√</span><span class="math-radicand">${renderLatexInner(radicand.content, false, depth + 1)}</span></span>`,
        );
        continue;
      }

      if (cmd === "text" || cmd === "textrm" || cmd === "hbox" || cmd === "mbox") {
        const arg = readBalancedBraces(src, i);
        i = arg.nextIndex;
        out.push(`<span class="math-rm">${escapeHtml(arg.content)}</span>`);
        continue;
      }

      if (cmd === "mathrm" || cmd === "textnormal" || cmd === "operatorname" || cmd === "mathsf") {
        const arg = readBalancedBraces(src, i);
        i = arg.nextIndex;
        out.push(`<span class="math-rm">${renderLatexInner(arg.content, false, depth + 1)}</span>`);
        continue;
      }

      if (cmd === "mathbf" || cmd === "textbf" || cmd === "boldsymbol" || cmd === "bm") {
        const arg = readBalancedBraces(src, i);
        i = arg.nextIndex;
        out.push(
          `<strong class="math-bf">${renderLatexInner(arg.content, false, depth + 1)}</strong>`,
        );
        continue;
      }

      if (cmd === "mathtt" || cmd === "texttt") {
        const arg = readBalancedBraces(src, i);
        i = arg.nextIndex;
        out.push(`<span class="math-tt">${escapeHtml(arg.content)}</span>`);
        continue;
      }

      if (cmd === "mathbb") {
        const arg = readBalancedBraces(src, i);
        i = arg.nextIndex;
        const mapped = Array.from(arg.content)
          .map((c) => LATEX_BLACKBOARD[c] ?? escapeHtml(c))
          .join("");
        out.push(`<span class="math-bb">${mapped}</span>`);
        continue;
      }

      if (cmd === "mathcal" || cmd === "mathit" || cmd === "emph") {
        const arg = readBalancedBraces(src, i);
        i = arg.nextIndex;
        out.push(
          `<span class="math-var">${renderLatexInner(arg.content, false, depth + 1)}</span>`,
        );
        continue;
      }

      if (cmd === "overline" || cmd === "bar") {
        const arg = readBalancedBraces(src, i);
        i = arg.nextIndex;
        out.push(
          `<span class="math-over">${renderLatexInner(arg.content, false, depth + 1)}</span>`,
        );
        continue;
      }

      if (cmd === "hat" || cmd === "widehat") {
        const arg = readBalancedBraces(src, i);
        i = arg.nextIndex;
        out.push(`${renderLatexInner(arg.content, false, depth + 1)}&#x0302;`);
        continue;
      }

      if (cmd === "vec") {
        const arg = readBalancedBraces(src, i);
        i = arg.nextIndex;
        out.push(`${renderLatexInner(arg.content, false, depth + 1)}&#x20D7;`);
        continue;
      }

      if (cmd === "tilde" || cmd === "widetilde") {
        const arg = readBalancedBraces(src, i);
        i = arg.nextIndex;
        out.push(`${renderLatexInner(arg.content, false, depth + 1)}&#x0303;`);
        continue;
      }

      if (cmd === "begin" || cmd === "end") {
        const env = readBalancedBraces(src, i);
        i = env.nextIndex;
        const envName = env.content.trim();
        if (cmd === "begin") {
          if (envName === "pmatrix") out.push("(");
          else if (envName === "bmatrix") out.push("[");
          else if (envName === "Bmatrix" || envName === "cases") out.push("{ ");
          else if (envName === "vmatrix") out.push("|");
          else if (envName === "Vmatrix") out.push("‖");
        } else {
          if (envName === "pmatrix") out.push(")");
          else if (envName === "bmatrix") out.push("]");
          else if (envName === "Bmatrix") out.push(" }");
          else if (envName === "vmatrix") out.push("|");
          else if (envName === "Vmatrix") out.push("‖");
        }
        continue;
      }

      if (cmd === "quad") {
        out.push("&emsp;");
        continue;
      }
      if (cmd === "qquad") {
        out.push("&emsp;&emsp;");
        continue;
      }
      if (cmd === "displaystyle" || cmd === "textstyle" || cmd === "limits" || cmd === "nolimits") {
        continue;
      }

      if (LATEX_SIZING_CMDS.has(cmd)) {
        while (i < len && /\s/.test(src[i])) i += 1;
        if (src[i] === ".") {
          i += 1;
        }
        continue;
      }

      if (LATEX_OPERATOR_NAMES.has(cmd)) {
        out.push(`<span class="math-fn">${escapeHtml(cmd)}</span>`);
        continue;
      }

      const sym = LATEX_SYMBOLS[cmd];
      if (sym) {
        if (LATEX_BIG_OPS.has(cmd)) {
          out.push(`<span class="math-big-op">${sym}</span>`);
        } else if (LATEX_SPACED_RELATIONS.has(cmd)) {
          out.push(`<span class="math-op">${sym}</span>`);
        } else {
          out.push(sym);
        }
        continue;
      }

      out.push(`<span class="math-rm">\\${escapeHtml(cmd)}</span>`);
      continue;
    }

    if (/[A-Za-z]/.test(ch)) {
      out.push(`<var class="math-var">${ch}</var>`);
      i += 1;
      continue;
    }

    if (ch === "+" || ch === "=" || ch === "<" || ch === ">") {
      out.push(`<span class="math-op">${escapeHtml(ch)}</span>`);
      i += 1;
      continue;
    }

    if (ch === "-") {
      out.push('<span class="math-op">−</span>');
      i += 1;
      continue;
    }

    out.push(escapeHtml(ch));
    i += 1;
  }

  return out.join("");
}

function renderLatexToHtml(source: string, display: boolean): string {
  const inner = renderLatexInner(source, display, 0).trim();
  return display
    ? `<div class="math-block">${inner}</div>`
    : `<span class="math-inline">${inner}</span>`;
}

function renderMarkdown(rawText: string, maskPaths: boolean): string {
  const prepared = maskPaths ? maskLocalPaths(rawText) : rawText;
  const { text: protectedMd, slots } = extractMathPreservingCode(prepared);
  let html = markdownParser.parse(protectedMd, { async: false }) as string;
  if (slots.length === 0) {
    return html;
  }

  html = html.replace(MATH_BLOCK_PARAGRAPH_RE, (full, idxStr: string) => {
    const slot = slots[Number.parseInt(idxStr, 10)];
    if (!slot) return full;
    if (slot.display) {
      return renderLatexToHtml(slot.source, true);
    }
    return `<p>${renderLatexToHtml(slot.source, false)}</p>`;
  });

  html = html.replace(MATH_PLACEHOLDER_RE, (full, idxStr: string) => {
    const slot = slots[Number.parseInt(idxStr, 10)];
    if (!slot) return full;
    if (slot.display) {
      return `<span class="math-block">${renderLatexInner(slot.source, true, 0).trim()}</span>`;
    }
    return renderLatexToHtml(slot.source, false);
  });

  return html;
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
function renderTodoChecklistHtml(
  items: readonly ShareTodoItem[],
  maskPaths: boolean,
): string {
  const completedCount = items.filter((item) => item.status === "completed").length;
  const rows = items
    .map((item) => {
      const safeText = escapeHtml(maskPaths ? maskLocalPaths(item.text) : item.text);
      const statusClass =
        item.status === "completed"
          ? "is-done"
          : item.status === "failed"
            ? "is-failed"
            : item.status === "skipped"
              ? "is-skipped"
              : item.status === "in_progress"
                ? "is-progress"
                : "is-pending";
      const glyph =
        item.status === "completed"
          ? "✓"
          : item.status === "failed"
            ? "!"
            : item.status === "skipped"
              ? "−"
              : item.status === "in_progress"
                ? "•"
                : "";
      const suffix =
        item.status === "skipped"
          ? '<span class="todo-tag"> (skipped)</span>'
          : item.status === "failed"
            ? '<span class="todo-tag"> (failed)</span>'
            : "";
      return `<li class="todo-item ${statusClass}"><span class="todo-icon" aria-hidden="true">${glyph}</span><span class="todo-text">${safeText}${suffix}</span></li>`;
    })
    .join("");
  return `<div class="todo-box"><div class="todo-header"><span>任务清单</span><span class="todo-count">${completedCount}/${items.length}</span></div><ul class="todo-list">${rows}</ul></div>`;
}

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
    const todoHtml =
      msg.todoItems && msg.todoItems.length > 0
        ? renderTodoChecklistHtml(msg.todoItems, maskPaths)
        : "";
    const proseHtml = msg.text.trim()
      ? `<div class="prose">${renderMarkdown(msg.text, maskPaths)}</div>`
      : "";
    if (todoHtml && proseHtml) {
      return `<div class="assistant-group${extraTurnGap}">${todoHtml}${proseHtml}</div>`;
    }
    if (todoHtml) {
      return `<div class="assistant-group${extraTurnGap}">${todoHtml}</div>`;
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
      --todo-bg: rgba(255, 255, 255, 0.03);
      --todo-border: rgba(255, 255, 255, 0.09);
      --todo-done-bg: rgba(34, 197, 94, 0.18);
      --todo-done-border: rgba(74, 222, 128, 0.48);
      --todo-done-fg: #4ade80;
      --todo-fail-bg: rgba(248, 113, 113, 0.16);
      --todo-fail-border: rgba(248, 113, 113, 0.48);
      --todo-fail-fg: #f87171;
      --todo-progress-bg: rgba(59, 130, 246, 0.16);
      --todo-progress-border: rgba(96, 165, 250, 0.4);
      --todo-progress-fg: #93c5fd;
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
    --todo-bg: #f8fafc;
    --todo-border: #e2e8f0;
    --todo-done-bg: #ecfdf5;
    --todo-done-border: #86efac;
    --todo-done-fg: #16a34a;
    --todo-fail-bg: #fef2f2;
    --todo-fail-border: #fca5a5;
    --todo-fail-fg: #dc2626;
    --todo-progress-bg: #eff6ff;
    --todo-progress-border: #bfdbfe;
    --todo-progress-fg: #2563eb;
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
  .assistant-group {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .todo-box {
    background: var(--todo-bg);
    border: 1px solid var(--todo-border);
    border-radius: 11px;
    padding: 11px 14px;
  }
  .todo-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 11.5px;
    font-weight: 600;
    color: var(--text-muted);
    margin-bottom: 8px;
  }
  .todo-count {
    font-variant-numeric: tabular-nums;
  }
  .todo-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .todo-item {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    font-size: 13.5px;
    line-height: 1.52;
    color: var(--text-body);
    word-wrap: break-word;
    overflow-wrap: anywhere;
  }
  .todo-icon {
    flex-shrink: 0;
    width: 16px;
    height: 16px;
    margin-top: 2px;
    border-radius: 4.5px;
    border: 1px solid var(--divider);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 10.5px;
    font-weight: 700;
    line-height: 1;
    color: var(--text-muted);
  }
  .todo-item.is-done .todo-icon {
    background: var(--todo-done-bg);
    border-color: var(--todo-done-border);
    color: var(--todo-done-fg);
  }
  .todo-item.is-done .todo-text {
    color: var(--text-muted);
  }
  .todo-item.is-progress .todo-icon {
    background: var(--todo-progress-bg);
    border-color: var(--todo-progress-border);
    color: var(--todo-progress-fg);
  }
  .todo-item.is-skipped .todo-text {
    color: var(--text-muted);
    text-decoration: line-through;
  }
  .todo-item.is-failed .todo-icon {
    background: var(--todo-fail-bg);
    border-color: var(--todo-fail-border);
    color: var(--todo-fail-fg);
  }
  .todo-item.is-failed .todo-text {
    color: var(--todo-fail-fg);
  }
  .todo-tag {
    font-size: 12px;
    opacity: 0.85;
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
  .math-inline {
    font-family: "STIX Two Math", "Cambria Math", "Times New Roman", "Songti SC", Georgia, serif;
    font-size: 1.04em;
    line-height: 1.35;
    color: var(--text-primary);
  }
  .math-block {
    display: block;
    margin: 13px 0;
    padding: 11px 15px;
    border-radius: 10px;
    background: var(--quote-bg);
    border: 1px solid var(--divider);
    text-align: center;
    font-family: "STIX Two Math", "Cambria Math", "Times New Roman", "Songti SC", Georgia, serif;
    font-size: 1.08em;
    line-height: 1.65;
    color: var(--text-primary);
    overflow-wrap: anywhere;
  }
  .math-var { font-style: italic; }
  .math-rm, .math-fn, .math-bb { font-style: normal; }
  .math-fn { margin-right: 0.14em; }
  .math-bf { font-style: normal; font-weight: 700; }
  .math-tt {
    font-family: "SF Mono", "JetBrains Mono", ui-monospace, Menlo, Consolas, monospace;
    font-style: normal;
    font-size: 0.9em;
  }
  .math-op { margin: 0 0.18em; font-style: normal; }
  .math-big-op { font-size: 1.22em; line-height: 1; vertical-align: -0.06em; margin-right: 0.08em; }
  .math-frac {
    display: inline-flex;
    flex-direction: column;
    align-items: center;
    vertical-align: middle;
    margin: 0 0.18em;
    font-size: 0.88em;
    line-height: 1.18;
  }
  .math-num { padding: 0 3px 1px; border-bottom: 1px solid currentColor; }
  .math-den { padding: 1px 3px 0; }
  .math-sqrt { display: inline-flex; align-items: baseline; }
  .math-root-idx { font-size: 0.68em; margin-right: -0.15em; }
  .math-rad { font-style: normal; }
  .math-radicand { border-top: 1px solid currentColor; padding: 1px 2px 0; margin-left: 1px; }
  .math-over { border-top: 1px solid currentColor; padding-top: 1px; }
  .math-inline sup,
  .math-inline sub,
  .math-block sup,
  .math-block sub {
    font-size: 0.72em;
    line-height: 0;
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
