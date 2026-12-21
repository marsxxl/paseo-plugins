import { Fragment, memo, useMemo } from "react";
import { Text, View } from "react-native";
import {
  BACKGROUND_PRESETS,
  type BackgroundPresetId,
  type CardTheme,
  type ShareMessage,
  type ShareMode,
  type ShareTodoItem,
} from "../shared/contracts";
import {
  formatLatexToUnicode,
  looksLikeCurrencyProse,
  maskLocalPaths,
  truncateCodePoints,
} from "../shared/text-utils";

const MAX_PREVIEW_MESSAGES = 16;
const MAX_PREVIEW_TOTAL_CHARS = 18_000;
const MAX_PREVIEW_MSG_CHARS = 4_000;
const MAX_PREVIEW_BLOCKS_PER_MSG = 40;
const MAX_PREVIEW_TABLE_ROWS = 24;
const MAX_PREVIEW_CODE_LINES = 80;

interface CardPalette {
  cardBg: string;
  cardBorder: string;
  textPrimary: string;
  textBody: string;
  textMuted: string;
  divider: string;
  inlineCodeBg: string;
  inlineCodeFg: string;
  codeBg: string;
  codeHeaderBg: string;
  codeBorder: string;
  codeFg: string;
  quoteBg: string;
  quoteBorder: string;
  tableHeadBg: string;
  tableStripeBg: string;
  tableBorder: string;
  userBlockBg: string;
  userBlockBorder: string;
  pillBg: string;
  pillFg: string;
  mcpBadgeBg: string;
  mcpBadgeBorder: string;
  mcpBadgeFg: string;
  todoBg: string;
  todoBorder: string;
  todoDoneBg: string;
  todoDoneBorder: string;
  todoDoneFg: string;
  todoFailBg: string;
  todoFailBorder: string;
  todoFailFg: string;
}

function getCardPalette(theme: CardTheme, isTransparent: boolean): CardPalette {
  if (theme === "dark") {
    return {
      cardBg: "#161922",
      cardBorder: isTransparent ? "rgba(255,255,255,0.16)" : "rgba(255,255,255,0.09)",
      textPrimary: "#f1f5f9",
      textBody: "#d5dce6",
      textMuted: "#8b96a8",
      divider: "rgba(255,255,255,0.09)",
      inlineCodeBg: "#222a3a",
      inlineCodeFg: "#93c5fd",
      codeBg: "#0e1118",
      codeHeaderBg: "#151924",
      codeBorder: "rgba(255,255,255,0.09)",
      codeFg: "#e2e8f0",
      quoteBg: "rgba(255,255,255,0.035)",
      quoteBorder: "#3b82f6",
      tableHeadBg: "#1d2230",
      tableStripeBg: "rgba(255,255,255,0.025)",
      tableBorder: "rgba(255,255,255,0.1)",
      userBlockBg: "#202736",
      userBlockBorder: "rgba(255,255,255,0.08)",
      pillBg: "rgba(255,255,255,0.07)",
      pillFg: "#cbd5e1",
      mcpBadgeBg: "rgba(59,130,246,0.16)",
      mcpBadgeBorder: "rgba(96,165,250,0.34)",
      mcpBadgeFg: "#93c5fd",
      todoBg: "rgba(255,255,255,0.03)",
      todoBorder: "rgba(255,255,255,0.09)",
      todoDoneBg: "rgba(34,197,94,0.18)",
      todoDoneBorder: "rgba(74,222,128,0.48)",
      todoDoneFg: "#4ade80",
      todoFailBg: "rgba(248,113,113,0.16)",
      todoFailBorder: "rgba(248,113,113,0.48)",
      todoFailFg: "#f87171",
    };
  }
  return {
    cardBg: "#ffffff",
    cardBorder: isTransparent ? "rgba(15,23,42,0.12)" : "rgba(255,255,255,0.7)",
    textPrimary: "#111827",
    textBody: "#1f2937",
    textMuted: "#6b7280",
    divider: "#e5e7eb",
    inlineCodeBg: "#edf4fc",
    inlineCodeFg: "#1e3a5f",
    codeBg: "#f6f8fa",
    codeHeaderBg: "#edf1f6",
    codeBorder: "#e2e8f0",
    codeFg: "#1e293b",
    quoteBg: "#f8fafc",
    quoteBorder: "#3b82f6",
    tableHeadBg: "#f3f6fa",
    tableStripeBg: "rgba(15,23,42,0.025)",
    tableBorder: "#e2e8f0",
    userBlockBg: "#f3f6fa",
    userBlockBorder: "#e5eaf2",
    pillBg: "#f3f4f6",
    pillFg: "#4b5563",
    mcpBadgeBg: "#eff6ff",
    mcpBadgeBorder: "#bfdbfe",
    mcpBadgeFg: "#1d4ed8",
    todoBg: "#f8fafc",
    todoBorder: "#e2e8f0",
    todoDoneBg: "#ecfdf5",
    todoDoneBorder: "#86efac",
    todoDoneFg: "#16a34a",
    todoFailBg: "#fef2f2",
    todoFailBorder: "#fca5a5",
    todoFailFg: "#dc2626",
  };
}

function formatDateToday(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

type TableAlign = "left" | "center" | "right";

interface MdListItem {
  readonly indent: number;
  readonly ordered: boolean;
  readonly markerIndex: number;
  readonly checked?: boolean;
  readonly text: string;
}

type MdBlock =
  | { type: "heading"; level: number; text: string }
  | { type: "code"; lang: string; code: string }
  | { type: "math"; text: string }
  | { type: "quote"; lines: string[] }
  | { type: "list"; items: MdListItem[] }
  | { type: "table"; headers: string[]; alignments: TableAlign[]; rows: string[][] }
  | { type: "hr" }
  | { type: "paragraph"; text: string };

function hasClosingBackticks(line: string, start: number, tickCount: number): boolean {
  let i = start;
  while (i < line.length) {
    if (line[i] === "`") {
      let run = 0;
      while (i < line.length && line[i] === "`") {
        run += 1;
        i += 1;
      }
      if (run === tickCount) {
        return true;
      }
      continue;
    }
    i += 1;
  }
  return false;
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim();
  if (!trimmed) return [];

  const cells: string[] = [];
  let current = "";
  let inCodeTicks = 0;
  let hasLeadingPipe = false;
  let hasTrailingPipe = false;

  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i];

    if (ch === "\\" && i + 1 < trimmed.length) {
      const next = trimmed[i + 1];
      if (next === "|") {
        // Escaped pipe is literal content (even inside inline code in GFM tables)
        current += "|";
        i += 1;
        continue;
      }
      if (inCodeTicks === 0 && (next === "\\" || next === "`")) {
        current += ch + next;
        i += 1;
        continue;
      }
    }

    if (ch === "`") {
      let run = 0;
      while (i + run < trimmed.length && trimmed[i + run] === "`") {
        run += 1;
      }
      const ticks = trimmed.slice(i, i + run);
      if (inCodeTicks === 0) {
        if (hasClosingBackticks(trimmed, i + run, run)) {
          inCodeTicks = run;
        }
      } else if (run === inCodeTicks) {
        inCodeTicks = 0;
      }
      current += ticks;
      i += run - 1;
      continue;
    }

    if (ch === "|" && inCodeTicks === 0) {
      if (i === 0) {
        hasLeadingPipe = true;
      }
      if (i === trimmed.length - 1) {
        hasTrailingPipe = true;
      }
      cells.push(current);
      current = "";
      continue;
    }

    current += ch;
  }

  cells.push(current);
  if (hasLeadingPipe && cells.length > 0) {
    cells.shift();
  }
  if (hasTrailingPipe && cells.length > 0) {
    cells.pop();
  }
  return cells.map((c) => c.trim());
}

function isTableStart(lines: readonly string[], idx: number): boolean {
  if (idx + 1 >= lines.length) return false;
  const header = lines[idx].trim();
  const sep = lines[idx + 1].trim();
  if (!header.includes("|")) return false;
  return /^\|?[\s:-]+\|[\s|:-]*$/.test(sep) && sep.includes("-");
}

function parseTableAlignments(sepLine: string, colCount: number): TableAlign[] {
  const rawCells = splitTableRow(sepLine);
  const aligns: TableAlign[] = [];
  for (let c = 0; c < colCount; c += 1) {
    const cell = (rawCells[c] ?? "").trim();
    const startsColon = cell.startsWith(":");
    const endsColon = cell.endsWith(":");
    if (startsColon && endsColon) aligns.push("center");
    else if (endsColon) aligns.push("right");
    else aligns.push("left");
  }
  return aligns;
}

function measureLeadingSpaces(line: string): number {
  let spaces = 0;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === " ") spaces += 1;
    else if (ch === "\t") spaces += 2;
    else break;
  }
  return spaces;
}

const LIST_ITEM_RE = /^([ \t]*)([-*+]|\d+\.)\s+(.*)$/;
const TASK_CHECKBOX_RE = /^\[([ xX])\]\s+(.*)$/;

function isDisplayMathStartLine(trimmed: string): boolean {
  return trimmed.startsWith("$$") || trimmed.startsWith("\\[");
}

function parseMarkdownBlocks(raw: string): MdBlock[] {
  const lines = raw.replace(/\r\n/g, "\n").split("\n");
  const blocks: MdBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block (CommonMark: backtick opening info string cannot contain backticks)
    const fence = line.match(/^ {0,3}(`{3,}(?=[^`\n]*$)|~{3,})(.*)$/);
    if (fence) {
      const marker = fence[1];
      const lang = fence[2].trim().split(/\s+/)[0] ?? "";
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length) {
        const closeMatch = lines[i].match(/^ {0,3}(`{3,}|~{3,})[ \t]*$/);
        if (closeMatch && closeMatch[1][0] === marker[0] && closeMatch[1].length >= marker.length) {
          i += 1;
          break;
        }
        codeLines.push(lines[i]);
        i += 1;
      }
      blocks.push({ type: "code", lang, code: codeLines.join("\n") });
      continue;
    }

    // Display math block: $$...$$ or \[...\] (single-line or multi-line)
    if (trimmed.startsWith("$$")) {
      const firstClose = trimmed.indexOf("$$", 2);
      if (firstClose !== -1 && firstClose === trimmed.length - 2 && trimmed.length > 4) {
        const inner = trimmed.slice(2, firstClose).trim();
        if (inner) {
          blocks.push({ type: "math", text: inner });
          i += 1;
          continue;
        }
      } else if (trimmed === "$$" || firstClose === -1) {
        const mathLines: string[] = [];
        const firstRest = trimmed.slice(2).trim();
        if (firstRest) mathLines.push(firstRest);
        let j = i + 1;
        let closed = false;
        while (j < lines.length) {
          const t = lines[j].trim();
          const closePos = t.indexOf("$$");
          if (closePos !== -1) {
            const before = t.slice(0, closePos).trim();
            if (before) mathLines.push(before);
            closed = true;
            j += 1;
            break;
          }
          mathLines.push(lines[j]);
          j += 1;
        }
        if (closed && mathLines.join("\n").trim()) {
          blocks.push({ type: "math", text: mathLines.join("\n").trim() });
          i = j;
          continue;
        }
      }
    }
    if (trimmed.startsWith("\\[")) {
      const firstClose = trimmed.indexOf("\\]", 2);
      if (firstClose !== -1 && firstClose === trimmed.length - 2 && trimmed.length > 4) {
        const inner = trimmed.slice(2, firstClose).trim();
        if (inner) {
          blocks.push({ type: "math", text: inner });
          i += 1;
          continue;
        }
      } else if (trimmed === "\\[" || firstClose === -1) {
        const mathLines: string[] = [];
        const firstRest = trimmed.slice(2).trim();
        if (firstRest) mathLines.push(firstRest);
        let j = i + 1;
        let closed = false;
        while (j < lines.length) {
          const t = lines[j].trim();
          const closePos = t.indexOf("\\]");
          if (closePos !== -1) {
            const before = t.slice(0, closePos).trim();
            if (before) mathLines.push(before);
            closed = true;
            j += 1;
            break;
          }
          mathLines.push(lines[j]);
          j += 1;
        }
        if (closed && mathLines.join("\n").trim()) {
          blocks.push({ type: "math", text: mathLines.join("\n").trim() });
          i = j;
          continue;
        }
      }
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ type: "hr" });
      i += 1;
      continue;
    }

    // Heading
    const heading = line.match(/^\s*(#{1,6})\s+(.+)$/);
    if (heading) {
      blocks.push({ type: "heading", level: heading[1].length, text: heading[2].trim() });
      i += 1;
      continue;
    }

    // Table (with alignments and uniform padded column counts)
    if (isTableStart(lines, i)) {
      const rawHeaders = splitTableRow(line);
      const sepLine = lines[i + 1];
      i += 2;
      const rawRows: string[][] = [];
      while (
        i < lines.length &&
        lines[i].trim().includes("|") &&
        !/^\s*(#{1,6}\s|`{3,}|~{3,})/.test(lines[i])
      ) {
        rawRows.push(splitTableRow(lines[i]));
        i += 1;
      }
      let colCount = rawHeaders.length;
      for (const r of rawRows) {
        if (r.length > colCount) colCount = r.length;
      }
      colCount = Math.max(1, colCount);
      const padRow = (cells: readonly string[]): string[] => {
        if (cells.length === colCount) return cells.slice();
        const padded = cells.slice(0, colCount);
        while (padded.length < colCount) padded.push("");
        return padded;
      };
      const headers = padRow(rawHeaders);
      const alignments = parseTableAlignments(sepLine, colCount);
      const rows = rawRows.map(padRow);
      blocks.push({ type: "table", headers, alignments, rows });
      continue;
    }

    // Blockquote
    if (/^\s*>\s?/.test(line)) {
      const qLines: string[] = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        qLines.push(lines[i].replace(/^\s*>\s?/, ""));
        i += 1;
      }
      blocks.push({ type: "quote", lines: qLines });
      continue;
    }

    // List (supports nested indentation, mixed ordered/unordered sub-lists, and GFM task checkboxes)
    if (LIST_ITEM_RE.test(line)) {
      const items: MdListItem[] = [];
      const levelCounters = new Map<number, number>();
      let prevIndent = -1;
      while (i < lines.length) {
        const m = lines[i].match(LIST_ITEM_RE);
        if (!m) break;
        const spaces = measureLeadingSpaces(m[1]);
        const indent = Math.min(4, Math.floor(spaces / 2));
        const ordered = /\d+\./.test(m[2]);
        let itemText = m[3];
        let checked: boolean | undefined;

        if (!ordered) {
          const taskMatch = itemText.match(TASK_CHECKBOX_RE);
          if (taskMatch) {
            checked = taskMatch[1].toLowerCase() === "x";
            itemText = taskMatch[2];
          }
        }

        if (indent < prevIndent) {
          for (const key of Array.from(levelCounters.keys())) {
            if (key > indent) levelCounters.delete(key);
          }
        }
        prevIndent = indent;

        let markerIndex = 0;
        if (ordered) {
          const prevCount = levelCounters.get(indent);
          if (prevCount === undefined) {
            const explicitStart = Number.parseInt(m[2], 10);
            markerIndex = Number.isFinite(explicitStart) && explicitStart > 0 ? explicitStart : 1;
          } else {
            markerIndex = prevCount + 1;
          }
          levelCounters.set(indent, markerIndex);
        } else {
          levelCounters.delete(indent);
        }

        items.push({
          indent,
          ordered,
          markerIndex,
          ...(checked !== undefined ? { checked } : {}),
          text: itemText,
        });
        i += 1;
      }
      blocks.push({ type: "list", items });
      continue;
    }

    // Paragraph
    const paraLines: string[] = [trimmed];
    i += 1;
    while (
      i < lines.length &&
      lines[i].trim() &&
      !isTableStart(lines, i) &&
      !isDisplayMathStartLine(lines[i].trim()) &&
      !/^\s*(#{1,6}\s|`{3,}(?=[^`\n]*$)|~{3,}|>\s?|[-*+]\s|\d+\.\s|-{3,}$|\*{3,}$|_{3,}$)/.test(
        lines[i],
      )
    ) {
      paraLines.push(lines[i].trim());
      i += 1;
    }
    blocks.push({ type: "paragraph", text: paraLines.join("\n") });
  }

  return blocks;
}

type InlineToken =
  | { kind: "text"; value: string }
  | { kind: "code"; value: string }
  | { kind: "bold"; value: string }
  | { kind: "italic"; value: string }
  | { kind: "boldItalic"; value: string }
  | { kind: "strike"; value: string }
  | { kind: "math"; value: string }
  | { kind: "link"; value: string };

interface ParsedListItem {
  readonly indent: number;
  readonly ordered: boolean;
  readonly markerIndex: number;
  readonly checked?: boolean;
  readonly tokens: InlineToken[];
}

type ParsedMdBlock =
  | { type: "heading"; level: number; tokens: InlineToken[] }
  | { type: "code"; lang: string; code: string }
  | { type: "math"; rendered: string }
  | { type: "quote"; tokens: InlineToken[] }
  | { type: "list"; items: ParsedListItem[] }
  | { type: "table"; headers: InlineToken[][]; alignments: TableAlign[]; rows: InlineToken[][][] }
  | { type: "hr" }
  | { type: "paragraph"; tokens: InlineToken[] };

function isWordChar(ch: string | undefined): boolean {
  return Boolean(ch && /[A-Za-z0-9_]/.test(ch));
}

function isEscaped(text: string, idx: number): boolean {
  let backslashes = 0;
  for (let j = idx - 1; j >= 0 && text[j] === "\\"; j -= 1) {
    backslashes += 1;
  }
  return backslashes % 2 === 1;
}

function tokenizeInline(text: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  let plainBuf = "";
  const len = text.length;
  let i = 0;

  const flushPlain = () => {
    if (plainBuf) {
      tokens.push({ kind: "text", value: plainBuf });
      plainBuf = "";
    }
  };

  while (i < len) {
    const ch = text[i];

    // 1. Inline code span (`...` or ``...``)
    if (ch === "`") {
      let runEnd = i;
      while (runEnd < len && text[runEnd] === "`") runEnd += 1;
      const tickCount = runEnd - i;
      let search = runEnd;
      let closeIdx = -1;
      while (search < len) {
        const nextTick = text.indexOf("`", search);
        if (nextTick === -1) break;
        let end = nextTick;
        while (end < len && text[end] === "`") end += 1;
        if (end - nextTick === tickCount) {
          closeIdx = nextTick;
          break;
        }
        search = end;
      }
      if (closeIdx !== -1) {
        flushPlain();
        tokens.push({ kind: "code", value: text.slice(runEnd, closeIdx) });
        i = closeIdx + tickCount;
        continue;
      }
    }

    // 2. Inline math \( ... \)
    if (ch === "\\" && text[i + 1] === "(" && !isEscaped(text, i)) {
      let search = i + 2;
      let closeIdx = -1;
      while (search < len) {
        if (text[search] === "\\" && text[search + 1] === ")" && !isEscaped(text, search)) {
          closeIdx = search;
          break;
        }
        search += 1;
      }
      if (closeIdx !== -1) {
        const inner = text.slice(i + 2, closeIdx).trim();
        if (inner) {
          flushPlain();
          tokens.push({ kind: "math", value: formatLatexToUnicode(inner, false) });
          i = closeIdx + 2;
          continue;
        }
      }
    }

    // 3. Inline math $$...$$ or $...$ (with currency guard)
    if (ch === "$" && !isEscaped(text, i)) {
      if (text[i + 1] === "$") {
        let search = i + 2;
        let closeIdx = -1;
        while (search < len) {
          const idx = text.indexOf("$$", search);
          if (idx === -1) break;
          if (!isEscaped(text, idx)) {
            closeIdx = idx;
            break;
          }
          search = idx + 2;
        }
        if (closeIdx !== -1) {
          const inner = text.slice(i + 2, closeIdx).trim();
          if (inner) {
            flushPlain();
            tokens.push({ kind: "math", value: formatLatexToUnicode(inner, false) });
            i = closeIdx + 2;
            continue;
          }
        }
      } else if (i + 1 < len && !/\s/.test(text[i + 1])) {
        let search = i + 1;
        let closeIdx = -1;
        while (search < len) {
          const c = text[search];
          if (c === "\n" || c === "\r") break;
          if (c === "$" && !isEscaped(text, search)) {
            if (
              text[search + 1] !== "$" &&
              search > i + 1 &&
              !/\s/.test(text[search - 1]) &&
              !(search + 1 < len && /[0-9]/.test(text[search + 1]))
            ) {
              closeIdx = search;
              break;
            }
            if (text[search + 1] === "$") {
              search += 2;
              continue;
            }
          }
          search += 1;
        }
        if (closeIdx !== -1) {
          const inner = text.slice(i + 1, closeIdx);
          if (inner.trim() && !looksLikeCurrencyProse(inner)) {
            flushPlain();
            tokens.push({ kind: "math", value: formatLatexToUnicode(inner, false) });
            i = closeIdx + 1;
            continue;
          }
        }
      }
    }

    // 4. Image ![alt](url) or Link [label](url)
    if ((ch === "!" && text[i + 1] === "[") || ch === "[") {
      const isImg = ch === "!";
      const openBracket = isImg ? i + 1 : i;
      const closeBracket = text.indexOf("]", openBracket + 1);
      if (closeBracket !== -1 && text[closeBracket + 1] === "(") {
        const closeParen = text.indexOf(")", closeBracket + 2);
        if (closeParen !== -1) {
          const label = text.slice(openBracket + 1, closeBracket);
          flushPlain();
          if (isImg) {
            const alt = label.trim();
            tokens.push({ kind: "link", value: `[图片${alt ? `: ${alt}` : ""}]` });
          } else if (label) {
            tokens.push({ kind: "link", value: label });
          } else {
            tokens.push({ kind: "text", value: text.slice(i, closeParen + 1) });
          }
          i = closeParen + 1;
          continue;
        }
      }
    }

    // 5. Double-tilde strikethrough ~~...~~ (single ~ like ~/path or 10~20 stays literal)
    if (ch === "~" && text[i + 1] === "~" && text[i + 2] !== "~" && i + 2 < len && !/\s/.test(text[i + 2])) {
      let search = i + 2;
      let closeIdx = -1;
      while (search < len) {
        const idx = text.indexOf("~~", search);
        if (idx === -1) break;
        if (idx > i + 2 && !/\s/.test(text[idx - 1]) && text[idx + 2] !== "~") {
          closeIdx = idx;
          break;
        }
        search = idx + 2;
      }
      if (closeIdx !== -1) {
        flushPlain();
        tokens.push({ kind: "strike", value: text.slice(i + 2, closeIdx) });
        i = closeIdx + 2;
        continue;
      }
    }

    // 6. ***bold-italic***, **bold**, *italic*
    if (ch === "*") {
      if (text[i + 1] === "*" && text[i + 2] === "*" && i + 3 < len && !/\s/.test(text[i + 3])) {
        const closeIdx = text.indexOf("***", i + 3);
        if (closeIdx !== -1 && closeIdx > i + 3 && !/\s/.test(text[closeIdx - 1])) {
          flushPlain();
          tokens.push({ kind: "boldItalic", value: text.slice(i + 3, closeIdx) });
          i = closeIdx + 3;
          continue;
        }
      }
      if (text[i + 1] === "*" && i + 2 < len && !/\s/.test(text[i + 2])) {
        const closeIdx = text.indexOf("**", i + 2);
        if (closeIdx !== -1 && closeIdx > i + 2 && !/\s/.test(text[closeIdx - 1])) {
          flushPlain();
          tokens.push({ kind: "bold", value: text.slice(i + 2, closeIdx) });
          i = closeIdx + 2;
          continue;
        }
      }
      if (text[i + 1] !== "*" && i + 1 < len && !/\s/.test(text[i + 1])) {
        let search = i + 1;
        let closeIdx = -1;
        while (search < len) {
          const idx = text.indexOf("*", search);
          if (idx === -1) break;
          if (text[idx + 1] === "*") {
            search = idx + 2;
            continue;
          }
          if (idx > i + 1 && !/\s/.test(text[idx - 1])) {
            closeIdx = idx;
            break;
          }
          search = idx + 1;
        }
        if (closeIdx !== -1) {
          flushPlain();
          tokens.push({ kind: "italic", value: text.slice(i + 1, closeIdx) });
          i = closeIdx + 1;
          continue;
        }
      }
    }

    // 7. Word-bounded ___bold-italic___, __bold__, _italic_ (preserves snake_case / foo_bar)
    if (ch === "_" && !isWordChar(text[i - 1])) {
      if (text[i + 1] === "_" && text[i + 2] === "_" && i + 3 < len && !/\s/.test(text[i + 3])) {
        const closeIdx = text.indexOf("___", i + 3);
        if (
          closeIdx !== -1 &&
          closeIdx > i + 3 &&
          !/\s/.test(text[closeIdx - 1]) &&
          !isWordChar(text[closeIdx + 3])
        ) {
          flushPlain();
          tokens.push({ kind: "boldItalic", value: text.slice(i + 3, closeIdx) });
          i = closeIdx + 3;
          continue;
        }
      }
      if (text[i + 1] === "_" && i + 2 < len && !/\s/.test(text[i + 2])) {
        const closeIdx = text.indexOf("__", i + 2);
        if (
          closeIdx !== -1 &&
          closeIdx > i + 2 &&
          !/\s/.test(text[closeIdx - 1]) &&
          !isWordChar(text[closeIdx + 2])
        ) {
          flushPlain();
          tokens.push({ kind: "bold", value: text.slice(i + 2, closeIdx) });
          i = closeIdx + 2;
          continue;
        }
      }
      if (text[i + 1] !== "_" && i + 1 < len && !/\s/.test(text[i + 1])) {
        let search = i + 1;
        let closeIdx = -1;
        while (search < len) {
          const idx = text.indexOf("_", search);
          if (idx === -1) break;
          if (text[idx + 1] === "_") {
            search = idx + 2;
            continue;
          }
          if (idx > i + 1 && !/\s/.test(text[idx - 1]) && !isWordChar(text[idx + 1])) {
            closeIdx = idx;
            break;
          }
          search = idx + 1;
        }
        if (closeIdx !== -1) {
          flushPlain();
          tokens.push({ kind: "italic", value: text.slice(i + 1, closeIdx) });
          i = closeIdx + 1;
          continue;
        }
      }
    }

    plainBuf += ch;
    i += 1;
  }

  flushPlain();
  return tokens;
}

function parseAndTokenizeMarkdown(raw: string): {
  blocks: ParsedMdBlock[];
  omittedBlocks: number;
} {
  const allBlocks = parseMarkdownBlocks(raw);
  const limited = allBlocks.slice(0, MAX_PREVIEW_BLOCKS_PER_MSG);
  const omittedBlocks = Math.max(0, allBlocks.length - limited.length);

  const blocks = limited.map((block): ParsedMdBlock => {
    switch (block.type) {
      case "heading":
        return { type: "heading", level: block.level, tokens: tokenizeInline(block.text) };
      case "math":
        return { type: "math", rendered: formatLatexToUnicode(block.text, true) };
      case "quote":
        return { type: "quote", tokens: tokenizeInline(block.lines.join("\n")) };
      case "list":
        return {
          type: "list",
          items: block.items.map((item) => ({
            indent: item.indent,
            ordered: item.ordered,
            markerIndex: item.markerIndex,
            ...(item.checked !== undefined ? { checked: item.checked } : {}),
            tokens: tokenizeInline(item.text),
          })),
        };
      case "table": {
        const cappedRows = block.rows.slice(0, MAX_PREVIEW_TABLE_ROWS);
        return {
          type: "table",
          headers: block.headers.map((h) => tokenizeInline(h)),
          alignments: block.alignments,
          rows: cappedRows.map((r) => r.map((c) => tokenizeInline(c))),
        };
      }
      case "paragraph":
        return { type: "paragraph", tokens: tokenizeInline(block.text) };
      case "code": {
        const lines = block.code.split("\n");
        if (lines.length > MAX_PREVIEW_CODE_LINES) {
          const omitted = lines.length - MAX_PREVIEW_CODE_LINES;
          return {
            type: "code",
            lang: block.lang,
            code: `${lines.slice(0, MAX_PREVIEW_CODE_LINES).join("\n")}\n…（预览省略其余 ${omitted} 行，导出 PNG 时完整渲染）`,
          };
        }
        return block;
      }
      case "hr":
        return block;
    }
  });

  return { blocks, omittedBlocks };
}

function renderInlineTokens(tokens: readonly InlineToken[], palette: CardPalette, fontSize: number) {
  return tokens.map((p, idx) => {
    if (p.kind === "code") {
      return (
        <Text
          key={idx}
          style={{
            fontFamily: "monospace",
            fontSize: Math.max(10, fontSize - 1.5),
            backgroundColor: palette.inlineCodeBg,
            color: palette.inlineCodeFg,
          }}
        >
          {` ${p.value} `}
        </Text>
      );
    }
    if (p.kind === "bold") {
      return (
        <Text key={idx} style={{ fontWeight: "700", color: palette.textPrimary }}>
          {p.value}
        </Text>
      );
    }
    if (p.kind === "italic") {
      return (
        <Text key={idx} style={{ fontStyle: "italic" }}>
          {p.value}
        </Text>
      );
    }
    if (p.kind === "boldItalic") {
      return (
        <Text key={idx} style={{ fontWeight: "700", fontStyle: "italic", color: palette.textPrimary }}>
          {p.value}
        </Text>
      );
    }
    if (p.kind === "strike") {
      return (
        <Text
          key={idx}
          style={{
            textDecorationLine: "line-through",
            color: palette.textMuted,
          }}
        >
          {p.value}
        </Text>
      );
    }
    if (p.kind === "math") {
      return (
        <Text
          key={idx}
          style={{
            fontFamily: "Georgia",
            fontStyle: "italic",
            fontSize: fontSize + 0.5,
            color: palette.textPrimary,
          }}
        >
          {p.value}
        </Text>
      );
    }
    if (p.kind === "link") {
      return (
        <Text key={idx} style={{ color: palette.quoteBorder }}>
          {p.value}
        </Text>
      );
    }
    return <Fragment key={idx}>{p.value}</Fragment>;
  });
}

const LiveMarkdownBody = memo(function LiveMarkdownBody({
  text,
  maskPaths,
  palette,
  fontSize,
}: {
  text: string;
  maskPaths: boolean;
  palette: CardPalette;
  fontSize: number;
}) {
  const { blocks, omittedBlocks } = useMemo(
    () => parseAndTokenizeMarkdown(maskPaths ? maskLocalPaths(text) : text),
    [text, maskPaths],
  );
  const lineHeight = Math.round(fontSize * 1.65);

  return (
    <View style={{ gap: 8 }}>
      {blocks.map((block, idx) => {
        if (block.type === "heading") {
          const hSize =
            block.level === 1
              ? fontSize + 4
              : block.level === 2
                ? fontSize + 2.5
                : fontSize + 1;
          return (
            <Text
              key={idx}
              style={{
                fontSize: hSize,
                fontWeight: "700",
                lineHeight: Math.round(hSize * 1.38),
                color: palette.textPrimary,
                marginTop: idx > 0 ? 6 : 0,
              }}
            >
              {renderInlineTokens(block.tokens, palette, hSize)}
            </Text>
          );
        }

        if (block.type === "hr") {
          return (
            <View
              key={idx}
              style={{ height: 1, backgroundColor: palette.divider, marginVertical: 4 }}
            />
          );
        }

        if (block.type === "math") {
          return (
            <View
              key={idx}
              style={{
                backgroundColor: palette.quoteBg,
                borderWidth: 1,
                borderColor: palette.divider,
                borderRadius: 9,
                paddingHorizontal: 12,
                paddingVertical: 9,
                alignItems: "center",
              }}
            >
              <Text
                style={{
                  fontFamily: "Georgia",
                  fontStyle: "italic",
                  fontSize: fontSize + 1,
                  lineHeight: Math.round((fontSize + 1) * 1.6),
                  color: palette.textPrimary,
                  textAlign: "center",
                }}
              >
                {block.rendered}
              </Text>
            </View>
          );
        }

        if (block.type === "quote") {
          return (
            <View
              key={idx}
              style={{
                backgroundColor: palette.quoteBg,
                borderLeftWidth: 3,
                borderLeftColor: palette.quoteBorder,
                borderRadius: 6,
                paddingHorizontal: 10,
                paddingVertical: 7,
              }}
            >
              <Text style={{ fontSize: fontSize - 0.5, lineHeight, color: palette.textMuted }}>
                {renderInlineTokens(block.tokens, palette, fontSize - 0.5)}
              </Text>
            </View>
          );
        }

        if (block.type === "code") {
          return (
            <View
              key={idx}
              style={{
                borderRadius: 9,
                overflow: "hidden",
                backgroundColor: palette.codeBg,
                borderWidth: 1,
                borderColor: palette.codeBorder,
              }}
            >
              {block.lang ? (
                <View
                  style={{
                    backgroundColor: palette.codeHeaderBg,
                    paddingHorizontal: 10,
                    paddingVertical: 4,
                    borderBottomWidth: 1,
                    borderBottomColor: palette.codeBorder,
                  }}
                >
                  <Text
                    style={{
                      fontFamily: "monospace",
                      fontSize: 10,
                      fontWeight: "600",
                      color: palette.textMuted,
                    }}
                  >
                    {block.lang}
                  </Text>
                </View>
              ) : null}
              <Text
                style={{
                  fontFamily: "monospace",
                  fontSize: Math.max(10, fontSize - 2),
                  lineHeight: Math.round(Math.max(10, fontSize - 2) * 1.55),
                  color: palette.codeFg,
                  padding: 10,
                }}
              >
                {block.code}
              </Text>
            </View>
          );
        }

        if (block.type === "list") {
          const bulletGlyphs = ["•", "◦", "▪"];
          return (
            <View key={idx} style={{ gap: 4, paddingLeft: 4 }}>
              {block.items.map((item, j) => (
                <View
                  key={j}
                  style={{
                    flexDirection: "row",
                    alignItems: "flex-start",
                    gap: 6,
                    paddingLeft: item.indent * 16,
                  }}
                >
                  {item.checked !== undefined ? (
                    <View
                      style={{
                        width: 14,
                        height: 14,
                        marginTop: Math.max(2, Math.round((lineHeight - 14) / 2)),
                        borderRadius: 3.5,
                        borderWidth: 1.5,
                        borderColor: item.checked ? palette.quoteBorder : palette.textMuted,
                        backgroundColor: item.checked ? palette.quoteBorder : "transparent",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      {item.checked ? (
                        <Text
                          style={{
                            fontSize: 9,
                            fontWeight: "700",
                            lineHeight: 11,
                            color: "#ffffff",
                          }}
                        >
                          ✓
                        </Text>
                      ) : null}
                    </View>
                  ) : (
                    <Text style={{ fontSize, lineHeight, color: palette.textMuted }}>
                      {item.ordered
                        ? `${item.markerIndex}.`
                        : bulletGlyphs[item.indent % bulletGlyphs.length]}
                    </Text>
                  )}
                  <Text
                    style={{
                      flex: 1,
                      fontSize,
                      lineHeight,
                      color: item.checked ? palette.textMuted : palette.textBody,
                    }}
                  >
                    {renderInlineTokens(item.tokens, palette, fontSize)}
                  </Text>
                </View>
              ))}
            </View>
          );
        }

        if (block.type === "table") {
          return (
            <View
              key={idx}
              style={{
                borderRadius: 8,
                overflow: "hidden",
                borderWidth: 1,
                borderColor: palette.tableBorder,
              }}
            >
              <View
                style={{
                  flexDirection: "row",
                  backgroundColor: palette.tableHeadBg,
                  borderBottomWidth: 1,
                  borderBottomColor: palette.tableBorder,
                }}
              >
                {block.headers.map((headerTokens, ci) => (
                  <Text
                    key={ci}
                    style={{
                      flex: 1,
                      paddingHorizontal: 7,
                      paddingVertical: 6,
                      fontSize: Math.max(10, fontSize - 1.5),
                      fontWeight: "700",
                      color: palette.textPrimary,
                      textAlign: block.alignments[ci] ?? "left",
                    }}
                  >
                    {renderInlineTokens(headerTokens, palette, Math.max(10, fontSize - 1.5))}
                  </Text>
                ))}
              </View>
              {block.rows.map((row, ri) => (
                <View
                  key={ri}
                  style={{
                    flexDirection: "row",
                    backgroundColor: ri % 2 === 1 ? palette.tableStripeBg : "transparent",
                    borderBottomWidth: ri === block.rows.length - 1 ? 0 : 1,
                    borderBottomColor: palette.tableBorder,
                  }}
                >
                  {row.map((cellTokens, ci) => (
                    <Text
                      key={ci}
                      style={{
                        flex: 1,
                        paddingHorizontal: 7,
                        paddingVertical: 6,
                        fontSize: Math.max(10, fontSize - 1.5),
                        lineHeight: Math.round(Math.max(10, fontSize - 1.5) * 1.45),
                        color: palette.textBody,
                        textAlign: block.alignments[ci] ?? "left",
                      }}
                    >
                      {renderInlineTokens(cellTokens, palette, Math.max(10, fontSize - 1.5))}
                    </Text>
                  ))}
                </View>
              ))}
            </View>
          );
        }

        return (
          <Text key={idx} style={{ fontSize, lineHeight, color: palette.textBody }}>
            {renderInlineTokens(block.tokens, palette, fontSize)}
          </Text>
        );
      })}
      {omittedBlocks > 0 ? (
        <Text style={{ fontSize: 11, color: palette.textMuted, fontStyle: "italic" }}>
          … 预览省略其余 {omittedBlocks} 个段落/区块（导出 PNG 时将完整渲染）
        </Text>
      ) : null}
    </View>
  );
});

interface PreviewMessageSliceItem {
  readonly msg: ShareMessage;
  readonly previewText: string;
  readonly truncatedChars: number;
}

function buildPreviewMessageSlice(messages: readonly ShareMessage[]): {
  items: PreviewMessageSliceItem[];
  omittedMessages: number;
  omittedTotalChars: number;
} {
  const items: PreviewMessageSliceItem[] = [];
  let remainingChars = MAX_PREVIEW_TOTAL_CHARS;
  let omittedMessages = 0;
  let omittedTotalChars = 0;

  for (let i = 0; i < messages.length; i += 1) {
    const msg = messages[i];
    if (items.length >= MAX_PREVIEW_MESSAGES || remainingChars <= 0) {
      omittedMessages += 1;
      omittedTotalChars += msg.text.length;
      continue;
    }

    const allowance = Math.min(MAX_PREVIEW_MSG_CHARS, remainingChars);
    if (msg.text.length > allowance) {
      const clipped = truncateCodePoints(msg.text, Math.max(120, allowance)).trimEnd();
      const omitted = Math.max(1, msg.text.length - clipped.length);
      items.push({ msg, previewText: clipped, truncatedChars: omitted });
      remainingChars = Math.max(0, remainingChars - clipped.length);
      omittedTotalChars += omitted;
    } else {
      items.push({ msg, previewText: msg.text, truncatedChars: 0 });
      remainingChars -= msg.text.length;
    }
  }

  return { items, omittedMessages, omittedTotalChars };
}

/**
 * Isolated memoized message tree so dragging the padding slider, editing the card title,
 * or switching backdrop presets never re-parses or reconciles Markdown blocks.
 */
const LiveTodoChecklist = memo(function LiveTodoChecklist({
  items,
  maskPaths,
  palette,
  fontSize,
}: {
  items: readonly ShareTodoItem[];
  maskPaths: boolean;
  palette: CardPalette;
  fontSize: number;
}) {
  const completedCount = items.filter((item) => item.status === "completed").length;
  const itemFontSize = Math.max(11, fontSize - 1);
  const itemLineHeight = Math.round(itemFontSize * 1.5);

  return (
    <View
      style={{
        backgroundColor: palette.todoBg,
        borderWidth: 1,
        borderColor: palette.todoBorder,
        borderRadius: 10,
        paddingHorizontal: 11,
        paddingVertical: 9,
        gap: 6,
      }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <Text style={{ fontSize: 10.5, fontWeight: "600", color: palette.textMuted }}>
          任务清单
        </Text>
        <Text style={{ fontSize: 10.5, color: palette.textMuted }}>
          {completedCount}/{items.length}
        </Text>
      </View>
      <View style={{ gap: 5 }}>
        {items.map((item, idx) => {
          const text = maskPaths ? maskLocalPaths(item.text) : item.text;
          const isDone = item.status === "completed";
          const isSkipped = item.status === "skipped";
          const isFailed = item.status === "failed";
          const isInProgress = item.status === "in_progress";
          const badgeBg = isDone
            ? palette.todoDoneBg
            : isFailed
              ? palette.todoFailBg
              : isInProgress
                ? palette.mcpBadgeBg
                : "transparent";
          const badgeBorder = isDone
            ? palette.todoDoneBorder
            : isFailed
              ? palette.todoFailBorder
              : isInProgress
                ? palette.mcpBadgeBorder
                : palette.divider;
          const badgeGlyph = isDone
            ? "✓"
            : isFailed
              ? "!"
              : isSkipped
                ? "−"
                : isInProgress
                  ? "•"
                  : "";
          const badgeFg = isDone
            ? palette.todoDoneFg
            : isFailed
              ? palette.todoFailFg
              : isInProgress
                ? palette.mcpBadgeFg
                : palette.textMuted;

          return (
            <View
              key={`${idx}:${item.text.slice(0, 24)}`}
              style={{ flexDirection: "row", alignItems: "flex-start", gap: 7 }}
            >
              <View
                style={{
                  width: 14,
                  height: 14,
                  marginTop: Math.max(1, Math.round((itemLineHeight - 14) / 2)),
                  borderRadius: 4,
                  borderWidth: 1,
                  borderColor: badgeBorder,
                  backgroundColor: badgeBg,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {badgeGlyph ? (
                  <Text
                    style={{
                      fontSize: 9.5,
                      fontWeight: "700",
                      lineHeight: 11,
                      color: badgeFg,
                    }}
                  >
                    {badgeGlyph}
                  </Text>
                ) : null}
              </View>
              <Text
                style={{
                  flex: 1,
                  fontSize: itemFontSize,
                  lineHeight: itemLineHeight,
                  color: isFailed
                    ? palette.todoFailFg
                    : isDone || isSkipped
                      ? palette.textMuted
                      : palette.textBody,
                  textDecorationLine: isSkipped ? "line-through" : "none",
                }}
              >
                {text}
                {isSkipped ? " (skipped)" : isFailed ? " (failed)" : ""}
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
});

const PreviewMessageFlow = memo(function PreviewMessageFlow({
  messages,
  maskPaths,
  palette,
  reasoningPalette,
  fontSize,
}: {
  messages: readonly ShareMessage[];
  maskPaths: boolean;
  palette: CardPalette;
  reasoningPalette: CardPalette;
  fontSize: number;
}) {
  const slice = useMemo(() => buildPreviewMessageSlice(messages), [messages]);

  return (
    <View style={{ gap: 12 }}>
      {slice.items.map(({ msg, previewText, truncatedChars }, idx) => {
        const prevMsg = idx > 0 ? slice.items[idx - 1].msg : null;
        const isNewTurn =
          prevMsg !== null &&
          (prevMsg.turnKey || prevMsg.turnIndex) !== (msg.turnKey || msg.turnIndex);

        if (msg.role === "user") {
          return (
            <View
              key={msg.id}
              style={{
                marginTop: isNewTurn ? 8 : 0,
                backgroundColor: palette.userBlockBg,
                borderWidth: 1,
                borderColor: palette.userBlockBorder,
                borderRadius: 10,
                paddingHorizontal: 12,
                paddingVertical: 9,
                gap: 6,
              }}
            >
              <LiveMarkdownBody
                text={previewText}
                maskPaths={maskPaths}
                palette={palette}
                fontSize={fontSize}
              />
              {truncatedChars > 0 ? (
                <Text style={{ fontSize: 10.5, color: palette.textMuted }}>
                  … 预览省略约 {truncatedChars.toLocaleString()} 字（导出 PNG 时完整渲染）
                </Text>
              ) : null}
            </View>
          );
        }

        if (msg.role === "reasoning") {
          return (
            <View
              key={msg.id}
              style={{
                borderLeftWidth: 2.5,
                borderLeftColor: palette.divider,
                paddingLeft: 10,
                gap: 4,
              }}
            >
              <Text
                style={{
                  fontSize: 10.5,
                  fontWeight: "600",
                  color: palette.textMuted,
                  marginBottom: 3,
                }}
              >
                思考过程
              </Text>
              <LiveMarkdownBody
                text={previewText}
                maskPaths={maskPaths}
                palette={reasoningPalette}
                fontSize={fontSize - 1}
              />
              {truncatedChars > 0 ? (
                <Text style={{ fontSize: 10.5, color: palette.textMuted }}>
                  … 预览省略约 {truncatedChars.toLocaleString()} 字（导出 PNG 时完整渲染）
                </Text>
              ) : null}
            </View>
          );
        }

        if (msg.role === "tool") {
          const toolEntries = msg.toolCountsByName ? Object.entries(msg.toolCountsByName) : [];
          if (toolEntries.length > 0) {
            const shown = toolEntries.slice(0, 8);
            const extraCount = toolEntries.length - shown.length;
            return (
              <View
                key={msg.id}
                style={{
                  alignSelf: "flex-start",
                  flexDirection: "row",
                  flexWrap: "wrap",
                  alignItems: "center",
                  gap: 5,
                  backgroundColor: palette.pillBg,
                  borderWidth: 1,
                  borderColor: palette.divider,
                  borderRadius: 8,
                  paddingHorizontal: 9,
                  paddingVertical: 5,
                }}
              >
                <Text
                  style={{
                    fontSize: 10.5,
                    fontWeight: "600",
                    color: palette.textMuted,
                    marginRight: 2,
                  }}
                >
                  工具 ×{msg.toolCount ?? toolEntries.reduce((acc, [, c]) => acc + c, 0)}
                </Text>
                {shown.map(([rawName, count]) => {
                  const displayName = maskPaths ? maskLocalPaths(rawName) : rawName;
                  const isMcp = displayName.includes("/");
                  return (
                    <View
                      key={rawName}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 3,
                        backgroundColor: isMcp ? palette.mcpBadgeBg : palette.cardBg,
                        borderWidth: 1,
                        borderColor: isMcp ? palette.mcpBadgeBorder : palette.divider,
                        borderRadius: 5,
                        paddingHorizontal: 6,
                        paddingVertical: 2,
                      }}
                    >
                      {isMcp ? (
                        <Text
                          style={{
                            fontSize: 9,
                            fontWeight: "700",
                            color: palette.mcpBadgeFg,
                          }}
                        >
                          MCP
                        </Text>
                      ) : null}
                      <Text
                        style={{
                          fontSize: 10.5,
                          fontFamily: "monospace",
                          color: isMcp ? palette.mcpBadgeFg : palette.pillFg,
                        }}
                      >
                        {displayName}
                        {count > 1 ? ` ×${count}` : ""}
                      </Text>
                    </View>
                  );
                })}
                {extraCount > 0 ? (
                  <Text style={{ fontSize: 10.5, color: palette.textMuted }}>
                    +{extraCount}
                  </Text>
                ) : null}
              </View>
            );
          }

          return (
            <View
              key={msg.id}
              style={{
                alignSelf: "flex-start",
                backgroundColor: palette.pillBg,
                borderWidth: 1,
                borderColor: palette.divider,
                borderRadius: 8,
                paddingHorizontal: 9,
                paddingVertical: 5,
              }}
            >
              <Text style={{ fontSize: 11, fontFamily: "monospace", color: palette.pillFg }}>
                {maskPaths ? maskLocalPaths(previewText) : previewText}
              </Text>
            </View>
          );
        }

        return (
          <View key={msg.id} style={{ marginTop: isNewTurn ? 8 : 0, gap: 8 }}>
            {msg.todoItems && msg.todoItems.length > 0 ? (
              <LiveTodoChecklist
                items={msg.todoItems}
                maskPaths={maskPaths}
                palette={palette}
                fontSize={fontSize}
              />
            ) : null}
            {previewText.trim().length > 0 ? (
              <LiveMarkdownBody
                text={previewText}
                maskPaths={maskPaths}
                palette={palette}
                fontSize={fontSize}
              />
            ) : null}
            {truncatedChars > 0 ? (
              <Text style={{ fontSize: 10.5, color: palette.textMuted }}>
                … 预览省略约 {truncatedChars.toLocaleString()} 字（导出 PNG 时完整渲染）
              </Text>
            ) : null}
          </View>
        );
      })}

      {slice.omittedMessages > 0 ? (
        <View
          style={{
            marginTop: 4,
            paddingHorizontal: 12,
            paddingVertical: 9,
            borderRadius: 9,
            backgroundColor: palette.pillBg,
            borderWidth: 1,
            borderColor: palette.divider,
          }}
        >
          <Text style={{ fontSize: 11.5, lineHeight: 17, color: palette.textMuted }}>
            长对话预览已精简：当前展示前 {slice.items.length} / {messages.length} 条（已隐藏其余{" "}
            {slice.omittedMessages} 条，约 {slice.omittedTotalChars.toLocaleString()} 字）。点击「复制图片」或「导出 PNG」时将按完整内容渲染。
          </Text>
        </View>
      ) : null}
    </View>
  );
});

export interface LiveCardPreviewProps {
  title: string;
  provider: string;
  model: string | null;
  messages: readonly ShareMessage[];
  mode: ShareMode;
  cardTheme: CardTheme;
  background: BackgroundPresetId;
  padding: number;
  maskPaths: boolean;
  showMetaFooter: boolean;
  viewportWidth: number;
}

/**
 * 0ms pure React Native live preview (mirrors Lody's live DOM preview architecture):
 * changing mode, padding, background, theme, or message selection updates at 60fps
 * without waiting on Chrome PNG rasterization.
 */
export const LiveCardPreview = memo(function LiveCardPreview({
  title,
  provider,
  model,
  messages,
  mode,
  cardTheme,
  background,
  padding,
  maskPaths,
  showMetaFooter,
  viewportWidth,
}: LiveCardPreviewProps) {
  const preset =
    BACKGROUND_PRESETS.find((b) => b.id === background) ?? BACKGROUND_PRESETS[1];
  const isTransparent = background === "none";
  const palette = useMemo(
    () => getCardPalette(cardTheme, isTransparent),
    [cardTheme, isTransparent],
  );
  const reasoningPalette = useMemo(
    () => ({ ...palette, textBody: palette.textMuted }),
    [palette],
  );

  // Scale outer padding & card width proportionally to fit the preview box crisply,
  // capping `post` mode so wide desktop viewports never stretch the 680px card beyond real scale.
  const maxStageWidth = Math.max(240, viewportWidth - 20);
  const targetLogicalWidth = mode === "conversation" ? 420 : 680;
  const naturalStageWidth = targetLogicalWidth + padding * 2;
  const stageWidth =
    mode === "conversation"
      ? Math.min(maxStageWidth, 380)
      : Math.min(maxStageWidth, naturalStageWidth, 720);
  const scaleRatio = Math.min(1, stageWidth / naturalStageWidth);
  const scaledPadding = Math.round(padding * scaleRatio);
  const fontSize = mode === "conversation" ? 12.5 : 13;
  const innerPadH = mode === "conversation" ? 18 : 24;
  const innerPadV = mode === "conversation" ? 20 : 24;

  const cleanTitle = useMemo(
    () => (maskPaths ? maskLocalPaths(title) : title).trim(),
    [title, maskPaths],
  );
  const dateLabel = useMemo(() => formatDateToday(), []);
  const providerLabel = model?.trim() || (provider ? provider[0].toUpperCase() + provider.slice(1) : "AI");
  const showBackdropBrand = showMetaFooter && !isTransparent && padding >= 24;
  const brandColor = preset.isDarkBackdrop ? "rgba(255,255,255,0.68)" : "rgba(15,23,42,0.52)";

  return (
    <View
      style={{
        width: stageWidth,
        padding: scaledPadding,
        borderRadius: isTransparent ? 14 : 6,
        backgroundColor: isTransparent ? "transparent" : preset.swatchPrimary,
        overflow: "hidden",
        alignItems: "center",
      }}
    >
      {/* Layered soft backdrop accents matching the Chrome radial mesh gradient */}
      {!isTransparent ? (
        <>
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              top: -stageWidth * 0.25,
              left: -stageWidth * 0.15,
              width: stageWidth * 0.75,
              height: stageWidth * 0.75,
              borderRadius: stageWidth * 0.4,
              backgroundColor: preset.swatchSecondary,
              opacity: 0.52,
            }}
          />
          {preset.swatchAccent ? (
            <View
              pointerEvents="none"
              style={{
                position: "absolute",
                bottom: -stageWidth * 0.25,
                right: -stageWidth * 0.15,
                width: stageWidth * 0.7,
                height: stageWidth * 0.7,
                borderRadius: stageWidth * 0.35,
                backgroundColor: preset.swatchAccent,
                opacity: 0.45,
              }}
            />
          ) : null}
        </>
      ) : null}

      {/* Card Surface (Lody unified-gutter left-aligned design) */}
      <View
        style={{
          width: "100%",
          backgroundColor: palette.cardBg,
          borderRadius: padding === 0 && isTransparent ? 12 : 16,
          borderWidth: 1,
          borderColor: palette.cardBorder,
          paddingHorizontal: innerPadH,
          paddingVertical: innerPadV,
          shadowColor: "#000000",
          shadowOpacity: padding === 0 ? 0 : cardTheme === "dark" ? 0.36 : 0.2,
          shadowRadius: padding === 0 ? 0 : 18,
          shadowOffset: { width: 0, height: padding === 0 ? 0 : 10 },
          elevation: padding === 0 ? 0 : 6,
        }}
      >
        {cleanTitle ? (
          <Text
            style={{
              fontSize: mode === "conversation" ? 16 : 19,
              fontWeight: "700",
              lineHeight: mode === "conversation" ? 22 : 26,
              color: palette.textPrimary,
              marginBottom: 14,
            }}
          >
            {cleanTitle}
          </Text>
        ) : null}

        <PreviewMessageFlow
          messages={messages}
          maskPaths={maskPaths}
          palette={palette}
          reasoningPalette={reasoningPalette}
          fontSize={fontSize}
        />

        {/* Camera-style provenance bar inside card */}
        {showMetaFooter ? (
          <View
            style={{
              marginTop: 18,
              paddingTop: 10,
              borderTopWidth: 1,
              borderTopColor: palette.divider,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <Text style={{ fontSize: 10.5, color: palette.textMuted }}>
              {showBackdropBrand ? providerLabel : `Paseo · ${providerLabel}`}
            </Text>
            <Text style={{ fontSize: 10.5, color: palette.textMuted }}>
              {dateLabel}
            </Text>
          </View>
        ) : null}
      </View>

      {/* Backdrop signature below card when outer mat is thick enough (Lody fixed template) */}
      {showBackdropBrand ? (
        <Text
          style={{
            marginTop: Math.max(8, Math.round(scaledPadding * 0.35)),
            fontSize: 11,
            fontWeight: "500",
            letterSpacing: 0.4,
            color: brandColor,
          }}
        >
          Paseo
        </Text>
      ) : null}
    </View>
  );
});
