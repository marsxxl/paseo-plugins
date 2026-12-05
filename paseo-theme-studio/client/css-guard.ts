/**
 * Positional pseudo-class guard for Chromium/Electron virtualized timelines.
 *
 * Rewrites complex selectors containing :first-child / :last-child / :nth-child / :only-child
 * by prefixing the subject compound with `:where(<selector without positional pseudos>)`.
 * Specificity stays identical, while Chromium stops flagging unrelated sibling rows in Paseo's
 * virtualized chat list during scroll/mount.
 */

const PAREN_CONTENT_SRC = "(?:\\([^()]*\\)|[^()])*";
const NTH_CHILD_SRC = `nth-(?:last-)?child\\(${PAREN_CONTENT_SRC}\\)`;

export const POSITIONAL_PSEUDO_RE = new RegExp(
  `:(?:${NTH_CHILD_SRC}|first-child|last-child|only-child)`,
);

const POSITIONAL_PSEUDO_GLOBAL_RE = new RegExp(POSITIONAL_PSEUDO_RE.source, "g");
const NOT_POSITIONAL_RE = new RegExp(
  `:not\\(\\s*:(?:${NTH_CHILD_SRC}|first-child|last-child|only-child)\\s*\\)`,
  "g",
);
const PSEUDO_ELEMENT_RE = new RegExp(
  `::[a-zA-Z_-][\\w-]*(?:\\(${PAREN_CONTENT_SRC}\\))?|:(?:before|after|first-line|first-letter)\\b`,
  "g",
);
const LONE_POSITIONAL_RE = new RegExp(
  `(^|[\\s>+~,(])(?:${NOT_POSITIONAL_RE.source}|${POSITIONAL_PSEUDO_RE.source})+(?=$|[\\s>+~),])`,
  "g",
);

function supportsSelector(selector: string): boolean {
  const cssGlobal = (globalThis as { CSS?: { supports?: (condition: string) => boolean } }).CSS;
  if (!cssGlobal || typeof cssGlobal.supports !== "function") return true;
  try {
    return cssGlobal.supports(`selector(${selector})`);
  } catch {
    return true;
  }
}

/** Splits a selector list or complex selector at top-level delimiter characters. */
export function splitTopLevel(text: string, predicate: (ch: string) => boolean): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quote = "";
  let escaped = false;
  let start = 0;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!;
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === "\\") {
      escaped = true;
      continue;
    }
    if (quote) {
      if (ch === quote) quote = "";
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === "(" || ch === "[") {
      depth += 1;
    } else if (ch === ")" || ch === "]") {
      depth = Math.max(0, depth - 1);
    } else if (depth === 0 && predicate(ch)) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(text.slice(start));
  return parts;
}

/** Guard one complex selector (single item from a comma-separated selector list). */
export function guardPositionalSelector(complex: string): string {
  const trimmed = complex.trim();
  if (!POSITIONAL_PSEUDO_RE.test(trimmed)) return complex;
  const compounds = splitTopLevel(
    trimmed,
    (ch) => ch === " " || ch === ">" || ch === "+" || ch === "~",
  );
  const subject = compounds.at(-1);
  if (!subject || /^::/.test(subject) || !POSITIONAL_PSEUDO_RE.test(subject)) return complex;
  const head = trimmed.slice(0, trimmed.length - subject.length);

  // Strip pseudo-elements before replacing lone positional pseudos so `.list > :first-child::before`
  // becomes `.list > *` instead of leaving a dangling combinator `.list >`.
  const pre = trimmed
    .replace(PSEUDO_ELEMENT_RE, "")
    .replace(LONE_POSITIONAL_RE, "$1*")
    .replace(NOT_POSITIONAL_RE, "")
    .replace(POSITIONAL_PSEUDO_GLOBAL_RE, "")
    .trim();

  if (!pre) return complex;
  const lead = /^(?:\*|[a-zA-Z][\w-]*)?/.exec(subject)?.[0] ?? "";
  const guarded = `${head}${lead}:where(${pre})${subject.slice(lead.length)}`;
  return supportsSelector(guarded) ? guarded : complex;
}

export interface CssRuleLike {
  selectorText?: string;
  cssRules?: ArrayLike<CssRuleLike>;
}

/** Recursively rewrites CSSOM rules (including @media / @supports blocks) in place. */
export function guardCssRuleList(rules: ArrayLike<CssRuleLike>): void {
  for (let i = 0; i < rules.length; i += 1) {
    const rule = rules[i];
    if (!rule) continue;
    if (rule.cssRules) {
      guardCssRuleList(rule.cssRules);
    }
    if (rule.selectorText && POSITIONAL_PSEUDO_RE.test(rule.selectorText)) {
      const parts = splitTopLevel(rule.selectorText, (ch) => ch === ",");
      let changed = false;
      const guardedParts = parts.map((raw) => {
        const sel = raw.trim();
        if (!POSITIONAL_PSEUDO_RE.test(sel)) return sel;
        const next = guardPositionalSelector(sel);
        if (next !== sel) {
          changed = true;
          return next;
        }
        return sel;
      });
      if (changed) {
        // Browsers ignore invalid selectorText assignments and keep the original rule intact.
        rule.selectorText = guardedParts.join(", ");
      }
    }
  }
}
