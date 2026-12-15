// Characters that cannot appear inside a local username segment:
// whitespace, quotes, path/URL delimiters, punctuation, and CJK/Unicode prose blocks.
const NON_USERNAME_CHARS =
  "\\s\"'`<>|()\\[\\]{},;:!?#\\u3000-\\u30ff\\u3400-\\u4dbf\\u4e00-\\u9fff\\uf900-\\ufaff\\uac00-\\ud7af\\uff00-\\uffef“”‘’—…/\\\\.";

const USERNAME_SEGMENT = `(?:[^${NON_USERNAME_CHARS}]|\\.(?=[^${NON_USERNAME_CHARS}]))+`;

// Windows home folder names may contain spaces (e.g. `C:\Users\John Doe\Desktop\a.ts`).
// Require a matching path separator immediately after multi-word usernames so prose following
// a bare home path (`C:\Users\alice is my home`) is never swallowed.
const WIN_USERNAME_WITH_SPACES = (sepGroupRef: string) =>
  `(?:${USERNAME_SEGMENT}\\.?(?:[ ]+${USERNAME_SEGMENT}\\.?){0,2}[ ]+${USERNAME_SEGMENT}(?=${sepGroupRef})|${USERNAME_SEGMENT})`;

// CLI flag prefixes attached directly to a path without whitespace, e.g. `-I/Users/alice/include`,
// `-L/Users/alice/lib`, `CFLAGS=-I/Users/alice/include` (while `--dir=/Users/alice/app` is already
// matched via the non-identifier delimiter `=`).
const UNIX_CLI_FLAG_PREFIX = `(?:^|[\\s"'` + "`" + `(\\[{,;:=])-[A-Za-z]{1,16}`;
const WIN_CLI_FLAG_PREFIX = `(?:^|[\\s"'` + "`" + `(\\[{,;:=])[-/][A-Za-z]{1,16}`;

// file:// URLs pointing to Windows home directories (file:///C:/Users/<user>, file:///c%3A/Users/<user>, file://localhost/C:/Users/<user>, file://C:/Users/<user>)
const FILE_URL_WIN_USER_PATH_RE = new RegExp(
  `\\b(file:\\/\\/(?:[A-Za-z0-9._-]+\\/|\\/)?)[A-Za-z](?::|%3[Aa])(?:\\/|\\\\\\\\|\\\\)Users(\\/|\\\\\\\\|\\\\)${WIN_USERNAME_WITH_SPACES("\\2")}`,
  "gi",
);

// file:// URLs pointing to macOS /Users/<user> (case-insensitive on APFS/HFS+) or Linux /home/<user>
const FILE_URL_UNIX_USER_PATH_RE = new RegExp(
  `\\b([fF][iI][lL][eE]:\\/\\/[A-Za-z0-9._-]*)\\/(?:[Uu][Ss][Ee][Rr][Ss]|home)\\/${USERNAME_SEGMENT}`,
  "g",
);

// Windows user paths with \, \\ (JSON-escaped), or /
const WIN_USER_PATH_RE = new RegExp(
  `(^|[^A-Za-z0-9._~/\\\\-]|${WIN_CLI_FLAG_PREFIX})[A-Za-z]:(?:\\\\\\\\|\\\\|\\/)Users(\\\\\\\\|\\\\|\\/)${WIN_USERNAME_WITH_SPACES("\\2")}`,
  "gi",
);

// macOS /Users/<name> (case-insensitive /users/<name> on APFS/HFS+) and Linux /home/<name>
const UNIX_USER_PATH_RE = new RegExp(
  `(^|[^A-Za-z0-9._~/\\\\-]|${UNIX_CLI_FLAG_PREFIX})\\/(?:[Uu][Ss][Ee][Rr][Ss]|home)\\/${USERNAME_SEGMENT}`,
  "g",
);

/**
 * Masks local user home directory paths (macOS /Users/<user>, Linux /home/<user>,
 * Windows C:\Users\<user>, C:\\Users\\<user>, C:/Users/<user>, and file:// home URLs)
 * as `~` without corrupting HTTP(S) URLs, enclosing punctuation, or CJK/Unicode prose.
 */
export function maskLocalPaths(text: string): string {
  return text
    .replace(FILE_URL_WIN_USER_PATH_RE, "$1~")
    .replace(FILE_URL_UNIX_USER_PATH_RE, "$1/~")
    .replace(WIN_USER_PATH_RE, "$1~")
    .replace(UNIX_USER_PATH_RE, "$1~");
}

/**
 * Truncates a string to at most `maxCodePoints` Unicode code points
 * so UTF-16 surrogate pairs (e.g. emoji) are never split in half.
 */
export function truncateCodePoints(text: string, maxCodePoints: number): string {
  if (maxCodePoints <= 0) return "";
  const chars = Array.from(text);
  if (chars.length <= maxCodePoints) return text;
  return chars.slice(0, maxCodePoints).join("");
}

/**
 * Produces a safe cross-platform filename stem: strips control/reserved characters,
 * removes leading/trailing dots & dashes (preventing hidden dotfiles), and truncates
 * safely by Unicode code points.
 */
export function sanitizeFilenameBase(raw: string, maxCodePoints = 48): string {
  const cleaned = raw
    .trim()
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "-")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[.-]+|[.-]+$/g, "");
  const truncated = truncateCodePoints(cleaned, maxCodePoints).replace(/^[.-]+|[.-]+$/g, "");
  return truncated || "paseo-share";
}

// ---------------------------------------------------------------------------
// Pure cross-runtime LaTeX -> Unicode math formatting (used by Live Preview)
// ---------------------------------------------------------------------------

export function looksLikeCurrencyProse(inner: string): boolean {
  return (
    /^\d+(?:[.,]\d+)?\s+[A-Za-z\u4e00-\u9fff]/.test(inner) &&
    !/[\\=<>^_+\-*/(){}[\]]/.test(inner)
  );
}

const UNICODE_LATEX_SYMBOLS: Record<string, string> = {
  alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ϵ", varepsilon: "ε",
  zeta: "ζ", eta: "η", theta: "θ", vartheta: "ϑ", iota: "ι", kappa: "κ",
  lambda: "λ", mu: "μ", nu: "ν", xi: "ξ", pi: "π", varpi: "ϖ",
  rho: "ρ", varrho: "ϱ", sigma: "σ", varsigma: "ς", tau: "τ", upsilon: "υ",
  phi: "ϕ", varphi: "φ", chi: "χ", psi: "ψ", omega: "ω",
  Gamma: "Γ", Delta: "Δ", Theta: "Θ", Lambda: "Λ", Xi: "Ξ", Pi: "Π",
  Sigma: "Σ", Upsilon: "Υ", Phi: "Φ", Psi: "Ψ", Omega: "Ω",
  le: "≤", leq: "≤", ge: "≥", geq: "≥", neq: "≠", ne: "≠",
  approx: "≈", equiv: "≡", sim: "∼", simeq: "≃", cong: "≅", propto: "∝",
  ll: "≪", gg: "≫", times: "×", cdot: "·", cdots: "⋯", ldots: "…",
  dots: "…", vdots: "⋮", ddots: "⋱", div: "÷", pm: "±", mp: "∓",
  ast: "∗", star: "⋆", circ: "∘", bullet: "•", oplus: "⊕", otimes: "⊗",
  to: "→", rightarrow: "→", leftarrow: "←", gets: "←", leftrightarrow: "↔",
  Rightarrow: "⇒", implies: "⇒", Leftarrow: "⇐", Leftrightarrow: "⇔", iff: "⇔",
  mapsto: "↦", uparrow: "↑", downarrow: "↓",
  infty: "∞", sum: "∑", prod: "∏", int: "∫", iint: "∬", iiint: "∭",
  oint: "∮", partial: "∂", nabla: "∇", in: "∈", notin: "∉", ni: "∋",
  subset: "⊂", supset: "⊃", subseteq: "⊆", supseteq: "⊇", cup: "∪", cap: "∩",
  emptyset: "∅", varnothing: "∅", setminus: "∖", forall: "∀", exists: "∃",
  nexists: "∄", neg: "¬", lnot: "¬", land: "∧", wedge: "∧", lor: "∨",
  vee: "∨", top: "⊤", bot: "⊥", perp: "⊥", angle: "∠", degree: "°",
  prime: "′", hbar: "ℏ", ell: "ℓ", Re: "ℜ", Im: "ℑ", aleph: "ℵ",
  therefore: "∴", because: "∵", langle: "⟨", rangle: "⟩", lceil: "⌈",
  rceil: "⌉", lfloor: "⌊", rfloor: "⌋", mid: "∣",
};

const UNICODE_LATEX_BLACKBOARD: Record<string, string> = {
  C: "ℂ", E: "𝔼", F: "𝔽", H: "ℍ", N: "ℕ", P: "ℙ", Q: "ℚ", R: "ℝ", Z: "ℤ",
};

const UNICODE_LATEX_OPERATORS = new Set([
  "sin", "cos", "tan", "cot", "sec", "csc", "arcsin", "arccos", "arctan",
  "sinh", "cosh", "tanh", "log", "ln", "lg", "exp", "lim", "limsup", "liminf",
  "sup", "inf", "max", "min", "arg", "argmax", "argmin", "det", "dim",
  "gcd", "deg", "Pr", "ker", "hom", "mod", "bmod", "pmod",
]);

const UNICODE_LATEX_SPACED = new Set([
  "le", "leq", "ge", "geq", "neq", "ne", "approx", "equiv", "sim", "simeq",
  "cong", "propto", "ll", "gg", "to", "rightarrow", "leftarrow", "gets",
  "leftrightarrow", "Rightarrow", "implies", "Leftarrow", "Leftrightarrow", "iff",
  "mapsto", "in", "notin", "ni", "subset", "supset", "subseteq", "supseteq",
  "cup", "cap", "setminus", "times", "cdot", "div", "pm", "mp", "land",
  "wedge", "lor", "vee",
]);

const UNICODE_LATEX_SIZING = new Set([
  "left", "right", "big", "Big", "bigg", "Bigg",
  "bigl", "bigr", "Bigl", "Bigr", "biggl", "biggr", "Biggl", "Biggr", "middle",
]);

const SUPERSCRIPT_MAP: Record<string, string> = {
  "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴",
  "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹",
  "+": "⁺", "-": "⁻", "−": "⁻", "=": "⁼", "(": "⁽", ")": "⁾",
  n: "ⁿ", i: "ⁱ", x: "ˣ", y: "ʸ", k: "ᵏ", t: "ᵗ", T: "ᵀ",
};

const SUBSCRIPT_MAP: Record<string, string> = {
  "0": "₀", "1": "₁", "2": "₂", "3": "₃", "4": "₄",
  "5": "₅", "6": "₆", "7": "₇", "8": "₈", "9": "₉",
  "+": "₊", "-": "₋", "−": "₋", "=": "₌", "(": "₍", ")": "₎",
  a: "ₐ", e: "ₑ", h: "ₕ", i: "ᵢ", j: "ⱼ", k: "ₖ", l: "ₗ",
  m: "ₘ", n: "ₙ", o: "ₒ", p: "ₚ", r: "ᵣ", s: "ₛ", t: "ₜ",
  u: "ᵤ", v: "ᵥ", x: "ₓ",
};

function readMathGroup(src: string, start: number): { content: string; nextIndex: number } {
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
      if (src[cur] === "{") depth += 1;
      else if (src[cur] === "}") {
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

function readMathOptionalBracket(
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

function mapScriptChars(text: string, table: Record<string, string>): string | null {
  const trimmed = text.trim();
  if (!trimmed) return "";
  const out: string[] = [];
  for (const ch of trimmed) {
    if (ch === " ") continue;
    const mapped = table[ch];
    if (!mapped) return null;
    out.push(mapped);
  }
  return out.join("");
}

function formatLatexInnerUnicode(src: string, display: boolean, depth: number): string {
  if (depth > 12) return src;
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
      const grp = readMathGroup(src, i);
      out.push(formatLatexInnerUnicode(grp.content, display, depth + 1));
      i = grp.nextIndex;
      continue;
    }
    if (ch === "}") {
      i += 1;
      continue;
    }

    if (ch === "^" || ch === "_") {
      const arg = readMathGroup(src, i + 1);
      i = arg.nextIndex;
      const rendered = formatLatexInnerUnicode(arg.content, false, depth + 1).trim();
      const mapped = mapScriptChars(rendered, ch === "^" ? SUPERSCRIPT_MAP : SUBSCRIPT_MAP);
      if (mapped !== null) {
        out.push(mapped);
      } else if (rendered.length <= 1) {
        out.push(`${ch}${rendered}`);
      } else {
        out.push(`${ch}(${rendered})`);
      }
      continue;
    }

    if (ch === "&") {
      out.push("  ");
      i += 1;
      continue;
    }
    if (ch === "~") {
      out.push("\u00A0");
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
          const opt = readMathOptionalBracket(src, i);
          if (opt) i = opt.nextIndex;
          out.push(display ? "\n" : " ");
        } else if (next === "," || next === ":" || next === ";" || next === " ") {
          out.push(" ");
        } else if (next === "!") {
          // negative thin space
        } else if (next === "|") {
          out.push("‖");
        } else {
          out.push(next);
        }
        continue;
      }

      let cmdEnd = i + 1;
      while (cmdEnd < len && /[A-Za-z]/.test(src[cmdEnd])) cmdEnd += 1;
      const cmd = src.slice(i + 1, cmdEnd);
      i = cmdEnd;

      if (cmd === "frac" || cmd === "dfrac" || cmd === "tfrac" || cmd === "cfrac") {
        const num = readMathGroup(src, i);
        const den = readMathGroup(src, num.nextIndex);
        i = den.nextIndex;
        const nStr = formatLatexInnerUnicode(num.content, false, depth + 1).trim();
        const dStr = formatLatexInnerUnicode(den.content, false, depth + 1).trim();
        const wrapN = /[\s+\-−=<>]/.test(nStr) ? `(${nStr})` : nStr;
        const wrapD = /[\s+\-−=<>]/.test(dStr) ? `(${dStr})` : dStr;
        out.push(`${wrapN}/${wrapD}`);
        continue;
      }

      if (cmd === "sqrt") {
        const rootIdx = readMathOptionalBracket(src, i);
        const rad = readMathGroup(src, rootIdx ? rootIdx.nextIndex : i);
        i = rad.nextIndex;
        const rStr = formatLatexInnerUnicode(rad.content, false, depth + 1).trim();
        const idxPrefix = rootIdx
          ? (mapScriptChars(
              formatLatexInnerUnicode(rootIdx.content, false, depth + 1).trim(),
              SUPERSCRIPT_MAP,
            ) ?? `${rootIdx.content}`)
          : "";
        out.push(rStr.length <= 1 ? `${idxPrefix}√${rStr}` : `${idxPrefix}√(${rStr})`);
        continue;
      }

      if (cmd === "text" || cmd === "textrm" || cmd === "hbox" || cmd === "mbox" || cmd === "texttt" || cmd === "mathtt") {
        const arg = readMathGroup(src, i);
        i = arg.nextIndex;
        out.push(arg.content);
        continue;
      }

      if (
        cmd === "mathrm" ||
        cmd === "textnormal" ||
        cmd === "operatorname" ||
        cmd === "mathsf" ||
        cmd === "mathbf" ||
        cmd === "textbf" ||
        cmd === "boldsymbol" ||
        cmd === "bm" ||
        cmd === "mathcal" ||
        cmd === "mathit" ||
        cmd === "emph"
      ) {
        const arg = readMathGroup(src, i);
        i = arg.nextIndex;
        out.push(formatLatexInnerUnicode(arg.content, false, depth + 1));
        continue;
      }

      if (cmd === "mathbb") {
        const arg = readMathGroup(src, i);
        i = arg.nextIndex;
        out.push(Array.from(arg.content).map((c) => UNICODE_LATEX_BLACKBOARD[c] ?? c).join(""));
        continue;
      }

      if (cmd === "overline" || cmd === "bar") {
        const arg = readMathGroup(src, i);
        i = arg.nextIndex;
        out.push(`${formatLatexInnerUnicode(arg.content, false, depth + 1)}\u0304`);
        continue;
      }
      if (cmd === "hat" || cmd === "widehat") {
        const arg = readMathGroup(src, i);
        i = arg.nextIndex;
        out.push(`${formatLatexInnerUnicode(arg.content, false, depth + 1)}\u0302`);
        continue;
      }
      if (cmd === "vec") {
        const arg = readMathGroup(src, i);
        i = arg.nextIndex;
        out.push(`${formatLatexInnerUnicode(arg.content, false, depth + 1)}\u20D7`);
        continue;
      }
      if (cmd === "tilde" || cmd === "widetilde") {
        const arg = readMathGroup(src, i);
        i = arg.nextIndex;
        out.push(`${formatLatexInnerUnicode(arg.content, false, depth + 1)}\u0303`);
        continue;
      }

      if (cmd === "begin" || cmd === "end") {
        const env = readMathGroup(src, i);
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
        out.push("  ");
        continue;
      }
      if (cmd === "qquad") {
        out.push("    ");
        continue;
      }
      if (cmd === "displaystyle" || cmd === "textstyle" || cmd === "limits" || cmd === "nolimits") {
        continue;
      }
      if (UNICODE_LATEX_SIZING.has(cmd)) {
        while (i < len && /\s/.test(src[i])) i += 1;
        if (src[i] === ".") i += 1;
        continue;
      }

      if (UNICODE_LATEX_OPERATORS.has(cmd)) {
        out.push(cmd);
        continue;
      }

      const sym = UNICODE_LATEX_SYMBOLS[cmd];
      if (sym) {
        out.push(UNICODE_LATEX_SPACED.has(cmd) ? ` ${sym} ` : sym);
        continue;
      }

      out.push(`\\${cmd}`);
      continue;
    }

    if (ch === "-") {
      out.push("−");
      i += 1;
      continue;
    }

    out.push(ch);
    i += 1;
  }

  return out
    .join("")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/ *\n */g, "\n")
    .trim();
}

export function formatLatexToUnicode(source: string, display = false): string {
  return formatLatexInnerUnicode(source.trim(), display, 0);
}
