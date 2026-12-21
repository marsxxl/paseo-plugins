import type { ShareMessage, ShareTodoItem } from "./contracts";
import { maskLocalPaths, truncateCodePoints } from "./text-utils";

const OPEN_FENCE_RE = /^ {0,3}(`{3,}(?=[^`\r\n]*\r?$)|~{3,})/;
const CLOSE_FENCE_RE = /^ {0,3}(`{3,}|~{3,})[ \t]*\r?$/;

export interface ConversationMarkdownOptions {
  title: string;
  provider?: string;
  model?: string | null;
  workspaceName?: string | null;
  branch?: string | null;
  messages: readonly ShareMessage[];
  maxChars?: number;
  maskPaths?: boolean;
}

export interface ConversationMarkdownResult {
  markdown: string;
  trimmed: boolean;
  charCount: number;
  turnCount: number;
}

const DEFAULT_MAX_CHARS = 150_000;

function formatLocalMonthDayTime(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const mo = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${mo}-${day} ${hh}:${mm}`;
}

/**
 * Demotes ATX Markdown headings outside fenced code blocks by 2 levels (clamped at h6)
 * so headings inside assistant prose never collide with `## Turn N · Assistant`.
 */
export function demoteMarkdownHeadings(markdown: string, shift = 2): string {
  const lines = markdown.split("\n");
  let activeFence: { char: string; len: number } | null = null;
  let inDisplayMath = false;
  const out: string[] = [];

  for (const line of lines) {
    if (!activeFence) {
      if (inDisplayMath) {
        if (/\$\$[ \t]*\r?$/.test(line)) {
          inDisplayMath = false;
        }
        out.push(line);
        continue;
      }

      const openMatch = line.match(OPEN_FENCE_RE);
      if (openMatch) {
        const marker = openMatch[1];
        activeFence = { char: marker[0], len: marker.length };
        out.push(line);
        continue;
      }

      // Track multi-line $$ ... $$ display math blocks so lines inside formulas
      // are never misidentified as ATX Markdown headings.
      const mathStart = line.match(/^[ \t]*\$\$(.*)$/);
      if (mathStart) {
        const rest = mathStart[1].replace(/\r$/, "");
        if (!rest.includes("$$")) {
          inDisplayMath = true;
        }
        out.push(line);
        continue;
      }
    } else {
      const closeMatch = line.match(CLOSE_FENCE_RE);
      if (
        closeMatch &&
        closeMatch[1][0] === activeFence.char &&
        closeMatch[1].length >= activeFence.len
      ) {
        activeFence = null;
      }
      out.push(line);
      continue;
    }

    const headingMatch = line.match(/^(\s*)(#{1,6})(\s+.*)$/);
    if (headingMatch) {
      const [, indent, hashes, rest] = headingMatch;
      const nextLevel = Math.min(6, hashes.length + shift);
      out.push(`${indent}${"#".repeat(nextLevel)}${rest}`);
      continue;
    }

    out.push(line);
  }

  return out.join("\n");
}

/**
 * Preserves opening and closing reasoning context while eliding the middle when over budget.
 */
function clampMiddle(text: string, maxChars: number): { text: string; elided: boolean } {
  if (text.length <= maxChars) return { text, elided: false };
  if (maxChars < 80) {
    return { text: truncateCodePoints(text, Math.max(1, maxChars)), elided: true };
  }
  const chars = Array.from(text);
  if (chars.length <= maxChars) return { text, elided: false };
  const headLen = Math.floor(maxChars * 0.55);
  const tailLen = Math.max(20, maxChars - headLen - 40);
  const removed = Math.max(1, chars.length - headLen - tailLen);
  const head = chars.slice(0, headLen).join("").trimEnd();
  const tail = chars.slice(chars.length - tailLen).join("").trimStart();
  return {
    text: `${head}\n\n... (${removed} characters elided) ...\n\n${tail}`,
    elided: true,
  };
}

function formatTodoChecklistMarkdown(
  items: readonly ShareTodoItem[],
  prep: (s: string) => string,
): string {
  return items
    .map((item) => {
      const text = prep(item.text);
      switch (item.status) {
        case "completed":
          return `- [x] ${text}`;
        case "skipped":
          return `- [-] ${text} (skipped)`;
        case "failed":
          return `- [!] ${text} (failed)`;
        case "in_progress":
        case "pending":
        default:
          return `- [ ] ${text}`;
      }
    })
    .join("\n");
}

function formatCollapsedTools(
  toolMsgs: readonly ShareMessage[],
  prep: (s: string) => string,
): string {
  const counts = new Map<string, number>();
  let total = 0;

  for (const msg of toolMsgs) {
    if (msg.toolCountsByName) {
      for (const [name, count] of Object.entries(msg.toolCountsByName)) {
        counts.set(name, (counts.get(name) ?? 0) + count);
        total += count;
      }
    } else {
      const n = msg.toolCount ?? 1;
      counts.set("Tool", (counts.get("Tool") ?? 0) + n);
      total += n;
    }
  }

  const summaryParts = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([name, count]) => `${name} ×${count}`);

  return [
    `<details>`,
    `<summary>工具调用（共 ${total} 次：${summaryParts.join("，")}）</summary>`,
    "",
    ...toolMsgs.map((m) => `- ${prep(m.text)}`),
    "",
    `</details>`,
  ].join("\n");
}

interface RenderLevelConfig {
  collapseTools: boolean;
  omitTools: boolean;
  thinkingCap: number;
}

const TRIM_LEVELS: readonly RenderLevelConfig[] = [
  { collapseTools: false, omitTools: false, thinkingCap: 8_000 },
  { collapseTools: true, omitTools: false, thinkingCap: 2_000 },
  { collapseTools: true, omitTools: false, thinkingCap: 500 },
  { collapseTools: true, omitTools: true, thinkingCap: 300 },
];

function renderWithLevel(
  options: ConversationMarkdownOptions,
  level: RenderLevelConfig,
  trimNote: string | null,
): { markdown: string; turnCount: number; anyTrimmed: boolean } {
  const mask = options.maskPaths === true;
  const prep = (s: string) => (mask ? maskLocalPaths(s) : s);

  // Group messages by stable turnKey (falling back to turnIndex) while preserving chronological order
  const turns = new Map<string, { sortOrder: number; messages: ShareMessage[] }>();
  for (const msg of options.messages) {
    const key = msg.turnKey || `idx:${msg.turnIndex}`;
    const bucket = turns.get(key);
    if (bucket) {
      bucket.messages.push(msg);
      if (msg.turnIndex < bucket.sortOrder) {
        bucket.sortOrder = msg.turnIndex;
      }
    } else {
      turns.set(key, { sortOrder: msg.turnIndex, messages: [msg] });
    }
  }
  const orderedTurns = [...turns.values()]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((entry, idx) => [idx, entry.messages] as const);

  const timestamps = options.messages
    .map((m) => m.timestamp)
    .filter((t): t is string => typeof t === "string" && t.length > 0);
  const firstTime = formatLocalMonthDayTime(timestamps[0]);
  const lastTime = formatLocalMonthDayTime(timestamps[timestamps.length - 1]);
  const timeRange =
    firstTime && lastTime && firstTime !== lastTime ? `${firstTime} ~ ${lastTime}` : firstTime;

  const modelLabel = options.model?.trim() || options.provider?.trim() || "AI";

  const metaLines: string[] = [];
  if (timeRange) metaLines.push(`> **时间**：${timeRange}`);
  if (options.workspaceName) {
    const branchPart = options.branch ? ` (\`${prep(options.branch)}\`)` : "";
    metaLines.push(`> **工作区**：${prep(options.workspaceName)}${branchPart}`);
  }
  metaLines.push(`> **模型**：${modelLabel}`);
  if (trimNote) metaLines.push(`> **裁剪说明**：${trimNote}`);

  const sections: string[] = [
    `# ${prep(options.title || "Paseo 对话记录")}`,
    "",
    metaLines.join("\n"),
  ];

  let anyTrimmed = false;

  orderedTurns.forEach(([, turnMsgs], idx) => {
    const turnNo = idx + 1;
    const users = turnMsgs.filter((m) => m.role === "user");
    const assistants = turnMsgs.filter((m) => m.role === "assistant");
    const reasonings = turnMsgs.filter((m) => m.role === "reasoning");
    const tools = turnMsgs.filter((m) => m.role === "tool");
    let turnTodoItems: readonly ShareTodoItem[] | undefined;
    for (const m of turnMsgs) {
      if (m.todoItems && m.todoItems.length > 0) {
        turnTodoItems = m.todoItems;
      }
    }

    sections.push("", "---");

    for (const u of users) {
      const ts = formatLocalMonthDayTime(u.timestamp);
      const tsPart = ts ? ` · ${ts}` : "";
      sections.push("", `## Turn ${turnNo} · User${tsPart}`, "", demoteMarkdownHeadings(prep(u.text)));
    }

    const hasAssistantText = assistants.some((a) => a.text.trim().length > 0);
    const hasTurnTodos = Boolean(turnTodoItems && turnTodoItems.length > 0);

    if (
      hasAssistantText ||
      hasTurnTodos ||
      reasonings.length > 0 ||
      (!level.omitTools && tools.length > 0)
    ) {
      const lastTs = formatLocalMonthDayTime(
        assistants[assistants.length - 1]?.timestamp ??
          reasonings[reasonings.length - 1]?.timestamp ??
          tools[tools.length - 1]?.timestamp,
      );
      const tsPart = lastTs ? ` · ${lastTs}` : "";
      sections.push("", `## Turn ${turnNo} · Assistant (${modelLabel})${tsPart}`);

      if (reasonings.length > 0) {
        const joinedThought = prep(reasonings.map((r) => r.text).join("\n\n"));
        const clamped = clampMiddle(joinedThought, level.thinkingCap);
        if (clamped.elided) anyTrimmed = true;
        sections.push(
          "",
          "<details>",
          "<summary>思考过程</summary>",
          "",
          demoteMarkdownHeadings(clamped.text),
          "",
          "</details>",
        );
      }

      if (tools.length > 0) {
        if (level.omitTools) {
          anyTrimmed = true;
        } else if (level.collapseTools) {
          anyTrimmed = true;
          sections.push("", formatCollapsedTools(tools, prep));
        } else {
          sections.push("", ...tools.map((t) => `> ${prep(t.text)}`));
        }
      }

      if (hasTurnTodos && turnTodoItems) {
        sections.push("", formatTodoChecklistMarkdown(turnTodoItems, prep));
      }

      for (const a of assistants) {
        if (a.text.trim().length > 0) {
          sections.push("", demoteMarkdownHeadings(prep(a.text)));
        }
      }
    }
  });

  return {
    markdown: `${sections.join("\n").trim()}\n`,
    turnCount: orderedTurns.length,
    anyTrimmed,
  };
}

/**
 * Formats a Paseo conversation into portable Markdown following Lody's priority ladder:
 * prose & plans > clamped reasoning > collapsed per-turn tool summaries.
 */
export function buildConversationMarkdown(
  options: ConversationMarkdownOptions,
): ConversationMarkdownResult {
  const maxChars = options.maxChars ?? DEFAULT_MAX_CHARS;
  const hasTools = options.messages.some((m) => m.role === "tool");
  const hasReasoning = options.messages.some((m) => m.role === "reasoning");

  const buildTrimNote = (level: RenderLevelConfig): string | null => {
    const parts: string[] = [];
    if (hasTools) {
      if (level.omitTools) parts.push("工具摘要已省略");
      else if (level.collapseTools) parts.push("工具调用已按轮次折叠");
    }
    if (hasReasoning) {
      parts.push("思考过程保留首尾");
    }
    if (parts.length === 0) {
      return "已超出字符预算，正文已保留首尾并省略中间部分。";
    }
    return `已超出字符预算，${parts.join("，")}。`;
  };

  for (let i = 0; i < TRIM_LEVELS.length; i += 1) {
    const level = TRIM_LEVELS[i];
    const trimNote = i === 0 ? null : buildTrimNote(level);

    const rendered = renderWithLevel(options, level, trimNote);
    if (rendered.markdown.length <= maxChars || i === TRIM_LEVELS.length - 1) {
      let finalMd = rendered.markdown;
      let trimmed = rendered.anyTrimmed;
      if (finalMd.length > maxChars) {
        finalMd = clampMiddle(finalMd, maxChars).text;
        trimmed = true;
      }
      return {
        markdown: finalMd,
        trimmed,
        charCount: finalMd.length,
        turnCount: rendered.turnCount,
      };
    }
  }

  return { markdown: "", trimmed: false, charCount: 0, turnCount: 0 };
}
