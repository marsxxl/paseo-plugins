import { Fragment, memo, useMemo } from "react";
import { Text, View } from "react-native";
import {
  BACKGROUND_PRESETS,
  type BackgroundPresetId,
  type CardTheme,
  type ShareMessage,
  type ShareMode,
} from "../shared/contracts";
import { maskLocalPaths, truncateCodePoints } from "../shared/text-utils";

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
  tableBorder: string;
  userBlockBg: string;
  userBlockBorder: string;
  pillBg: string;
  pillFg: string;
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
      tableBorder: "rgba(255,255,255,0.1)",
      userBlockBg: "#202736",
      userBlockBorder: "rgba(255,255,255,0.08)",
      pillBg: "rgba(255,255,255,0.07)",
      pillFg: "#cbd5e1",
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
    tableBorder: "#e2e8f0",
    userBlockBg: "#f3f6fa",
    userBlockBorder: "#e5eaf2",
    pillBg: "#f3f4f6",
    pillFg: "#4b5563",
  };
}

function formatDateToday(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

type MdBlock =
  | { type: "heading"; level: number; text: string }
  | { type: "code"; lang: string; code: string }
  | { type: "quote"; lines: string[] }
  | { type: "list"; ordered: boolean; items: string[] }
  | { type: "table"; headers: string[]; rows: string[][] }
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

    // Table
    if (isTableStart(lines, i)) {
      const headers = splitTableRow(line);
      i += 2;
      const rows: string[][] = [];
      while (
        i < lines.length &&
        lines[i].trim().includes("|") &&
        !/^\s*(#{1,6}\s|`{3,}|~{3,})/.test(lines[i])
      ) {
        rows.push(splitTableRow(lines[i]));
        i += 1;
      }
      blocks.push({ type: "table", headers, rows });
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

    // List (separate contiguous ordered and unordered lists)
    const listStart = line.match(/^\s*([-*+]|\d+\.)\s+(.+)$/);
    if (listStart) {
      const ordered = /\d+\./.test(listStart[1]);
      const itemRe = ordered ? /^\s*\d+\.\s+(.+)$/ : /^\s*[-*+]\s+(.+)$/;
      const items: string[] = [];
      while (i < lines.length) {
        const m = lines[i].match(itemRe);
        if (!m) break;
        items.push(m[1]);
        i += 1;
      }
      blocks.push({ type: "list", ordered, items });
      continue;
    }

    // Paragraph
    const paraLines: string[] = [trimmed];
    i += 1;
    while (
      i < lines.length &&
      lines[i].trim() &&
      !isTableStart(lines, i) &&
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
  | { kind: "link"; value: string };

type ParsedMdBlock =
  | { type: "heading"; level: number; tokens: InlineToken[] }
  | { type: "code"; lang: string; code: string }
  | { type: "quote"; tokens: InlineToken[] }
  | { type: "list"; ordered: boolean; items: InlineToken[][] }
  | { type: "table"; headers: InlineToken[][]; rows: InlineToken[][][] }
  | { type: "hr" }
  | { type: "paragraph"; tokens: InlineToken[] };

const INLINE_TOKEN_RE = /(`[^`]+`|\*\*[^*]+\*\*|__[^_]+__|(!?)\[([^\]]*)\]\(([^)]+)\))/g;

function tokenizeInline(text: string): InlineToken[] {
  const parts: InlineToken[] = [];
  let last = 0;
  for (const match of text.matchAll(INLINE_TOKEN_RE)) {
    const idx = match.index ?? 0;
    if (idx > last) {
      parts.push({ kind: "text", value: text.slice(last, idx) });
    }
    const token = match[0];
    if (token.startsWith("`")) {
      parts.push({ kind: "code", value: token.slice(1, -1) });
    } else if (token.startsWith("**")) {
      parts.push({ kind: "bold", value: token.slice(2, -2) });
    } else if (token.startsWith("__")) {
      const prevChar = idx > 0 ? text[idx - 1] : "";
      const nextChar = idx + token.length < text.length ? text[idx + token.length] : "";
      const isIntraword = /[A-Za-z0-9_]/.test(prevChar) || /[A-Za-z0-9_]/.test(nextChar);
      if (isIntraword) {
        parts.push({ kind: "text", value: token });
      } else {
        parts.push({ kind: "bold", value: token.slice(2, -2) });
      }
    } else if (match[2] === "!") {
      const alt = (match[3] ?? "").trim();
      parts.push({ kind: "link", value: `[图片${alt ? `: ${alt}` : ""}]` });
    } else if (match[3]) {
      parts.push({ kind: "link", value: match[3] });
    } else {
      parts.push({ kind: "text", value: token });
    }
    last = idx + token.length;
  }
  if (last < text.length) {
    parts.push({ kind: "text", value: text.slice(last) });
  }
  return parts;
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
      case "quote":
        return { type: "quote", tokens: tokenizeInline(block.lines.join("\n")) };
      case "list":
        return {
          type: "list",
          ordered: block.ordered,
          items: block.items.map((item) => tokenizeInline(item)),
        };
      case "table": {
        const cappedRows = block.rows.slice(0, MAX_PREVIEW_TABLE_ROWS);
        return {
          type: "table",
          headers: block.headers.map((h) => tokenizeInline(h)),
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
          return (
            <View key={idx} style={{ gap: 4, paddingLeft: 4 }}>
              {block.items.map((itemTokens, j) => (
                <View key={j} style={{ flexDirection: "row", alignItems: "flex-start", gap: 6 }}>
                  <Text style={{ fontSize, lineHeight, color: palette.textMuted }}>
                    {block.ordered ? `${j + 1}.` : "•"}
                  </Text>
                  <Text style={{ flex: 1, fontSize, lineHeight, color: palette.textBody }}>
                    {renderInlineTokens(itemTokens, palette, fontSize)}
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
          return (
            <View
              key={msg.id}
              style={{
                alignSelf: "flex-start",
                backgroundColor: palette.pillBg,
                borderRadius: 7,
                paddingHorizontal: 9,
                paddingVertical: 4,
              }}
            >
              <Text style={{ fontSize: 11, fontFamily: "monospace", color: palette.pillFg }}>
                {maskPaths ? maskLocalPaths(previewText) : previewText}
              </Text>
            </View>
          );
        }

        return (
          <View key={msg.id} style={{ marginTop: isNewTurn ? 8 : 0, gap: 6 }}>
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
