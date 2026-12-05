export type SyntaxTokenKind =
  | "plain"
  | "keyword"
  | "string"
  | "comment"
  | "number"
  | "property"
  | "tag"
  | "type"
  | "punctuation";

export interface SyntaxToken {
  readonly kind: SyntaxTokenKind;
  readonly text: string;
}

export interface SyntaxPalette {
  readonly plain: string;
  readonly keyword: string;
  readonly string: string;
  readonly comment: string;
  readonly number: string;
  readonly property: string;
  readonly tag: string;
  readonly type: string;
  readonly punctuation: string;
}

export function createSyntaxPalette(isDark: boolean, foreground: string, muted: string): SyntaxPalette {
  if (isDark) {
    return {
      plain: foreground,
      keyword: "#c084fc",
      string: "#86efac",
      comment: muted,
      number: "#fbbf24",
      property: "#7dd3fc",
      tag: "#fb7185",
      type: "#67e8f9",
      punctuation: muted,
    };
  }
  return {
    plain: foreground,
    keyword: "#7c3aed",
    string: "#15803d",
    comment: muted,
    number: "#b45309",
    property: "#0369a1",
    tag: "#be123c",
    type: "#0f766e",
    punctuation: muted,
  };
}

const PY_KEYWORDS = new Set([
  "and", "as", "assert", "async", "await", "break", "class", "continue", "def", "del",
  "elif", "else", "except", "False", "finally", "for", "from", "global", "if", "import",
  "in", "is", "lambda", "None", "nonlocal", "not", "or", "pass", "raise", "return",
  "True", "try", "while", "with", "yield", "match", "case", "self",
]);

const JS_KEYWORDS = new Set([
  "async", "await", "break", "case", "catch", "class", "const", "continue", "debugger",
  "default", "delete", "do", "else", "enum", "export", "extends", "false", "finally",
  "for", "from", "function", "if", "implements", "import", "in", "instanceof", "interface",
  "let", "new", "null", "of", "package", "private", "protected", "public", "readonly",
  "return", "static", "super", "switch", "this", "throw", "true", "try", "type", "typeof",
  "undefined", "var", "void", "while", "with", "yield", "as", "satisfies", "keyof",
]);

const SHELL_KEYWORDS = new Set([
  "if", "then", "else", "elif", "fi", "for", "in", "do", "done", "while", "until",
  "case", "esac", "function", "return", "export", "local", "readonly", "set", "unset",
  "exit", "trap", "source", "echo", "printf", "cd", "true", "false",
]);

const SQL_KEYWORDS = new Set([
  "select", "from", "where", "join", "left", "right", "inner", "outer", "on", "group",
  "by", "order", "having", "limit", "offset", "insert", "into", "values", "update", "set",
  "delete", "create", "table", "index", "view", "drop", "alter", "as", "and", "or", "not",
  "null", "is", "in", "distinct", "union", "all", "case", "when", "then", "else", "end",
]);

const GENERIC_KEYWORDS = new Set([
  ...JS_KEYWORDS,
  "fn", "mut", "pub", "struct", "trait", "impl", "mod", "use", "match", "func", "go",
  "defer", "chan", "select", "range", "nil", "int", "string", "bool", "float", "double",
  "char", "namespace", "template", "typename", "virtual", "override", "final",
]);

export const MAX_HIGHLIGHT_LINE_LENGTH = 1000;
const MAX_TOKENS_PER_LINE = 120;

const JSON_TOKEN_RE =
  /("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|[{}[\],:]/g;
const HTML_TOKEN_RE =
  /<!--.*?-->|<\/?[A-Za-z][A-Za-z0-9:-]*|\/?>|\b[A-Za-z_:][A-Za-z0-9_.:-]*(?==)|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g;

function isDigitCode(code: number): boolean {
  return code >= 48 && code <= 57;
}

function isUpperAsciiCode(code: number): boolean {
  return code >= 65 && code <= 90;
}

function isIdentStartCode(code: number): boolean {
  return (
    (code >= 65 && code <= 90) ||
    (code >= 97 && code <= 122) ||
    code === 95 || // _
    code === 36 || // $
    code === 64 // @
  );
}

function isIdentPartCode(code: number): boolean {
  return (
    (code >= 65 && code <= 90) ||
    (code >= 97 && code <= 122) ||
    (code >= 48 && code <= 57) ||
    code === 95 || // _
    code === 36 // $
  );
}

function isNumberPartCode(code: number): boolean {
  return (
    (code >= 48 && code <= 57) ||
    (code >= 65 && code <= 70) || // A-F
    (code >= 97 && code <= 102) || // a-f
    code === 120 || code === 88 || // x X
    code === 111 || code === 79 || // o O
    code === 46 || // .
    code === 95 // _
  );
}

function isYamlKeyCode(code: number): boolean {
  return (
    (code >= 65 && code <= 90) ||
    (code >= 97 && code <= 122) ||
    (code >= 48 && code <= 57) ||
    code === 95 || // _
    code === 46 || // .
    code === 45 // -
  );
}

function isPascalTypeName(word: string): boolean {
  if (word.length <= 1 || !isUpperAsciiCode(word.charCodeAt(0))) return false;
  for (let i = 1; i < word.length; i += 1) {
    const code = word.charCodeAt(i);
    if (
      !(
        (code >= 65 && code <= 90) ||
        (code >= 97 && code <= 122) ||
        (code >= 48 && code <= 57) ||
        code === 95
      )
    ) {
      return false;
    }
  }
  return true;
}

function getKeywordSet(language: string): Set<string> | null {
  switch (language) {
    case "python":
      return PY_KEYWORDS;
    case "javascript":
      return JS_KEYWORDS;
    case "shell":
      return SHELL_KEYWORDS;
    case "sql":
      return SQL_KEYWORDS;
    case "code":
      return GENERIC_KEYWORDS;
    default:
      return null;
  }
}

function pushToken(out: SyntaxToken[], kind: SyntaxTokenKind, text: string): void {
  if (!text) return;
  const last = out[out.length - 1];
  if (last && last.kind === kind) {
    out[out.length - 1] = { kind, text: last.text + text };
  } else {
    out.push({ kind, text });
  }
}

export function tokenizeLine(line: string, language: string): readonly SyntaxToken[] {
  if (!line) return [];
  if (language === "plain" || language === "csv" || line.length > MAX_HIGHLIGHT_LINE_LENGTH) {
    return [{ kind: "plain", text: line }];
  }

  if (language === "json") {
    return tokenizeJsonLine(line);
  }
  if (language === "html") {
    return tokenizeHtmlLine(line);
  }
  if (language === "yaml") {
    return tokenizeYamlLine(line);
  }
  if (language === "markdown") {
    return tokenizeMarkdownLine(line);
  }

  return tokenizeCodeLine(line, language);
}

function tokenizeJsonLine(line: string): SyntaxToken[] {
  const out: SyntaxToken[] = [];
  JSON_TOKEN_RE.lastIndex = 0;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = JSON_TOKEN_RE.exec(line)) !== null) {
    if (out.length >= MAX_TOKENS_PER_LINE) {
      pushToken(out, "plain", line.slice(lastIndex));
      return out;
    }
    if (match.index > lastIndex) {
      pushToken(out, "plain", line.slice(lastIndex, match.index));
    }
    if (match[1]) {
      pushToken(out, match[2] ? "property" : "string", match[1]);
      if (match[2]) pushToken(out, "punctuation", match[2]);
    } else if (match[3]) {
      pushToken(out, "keyword", match[3]);
    } else {
      const m0 = match[0];
      if (m0.length === 1 && "{}[],:".includes(m0)) {
        pushToken(out, "punctuation", m0);
      } else {
        pushToken(out, "number", m0);
      }
    }
    lastIndex = JSON_TOKEN_RE.lastIndex;
  }
  if (lastIndex < line.length) {
    pushToken(out, "plain", line.slice(lastIndex));
  }
  return out;
}

function tokenizeHtmlLine(line: string): SyntaxToken[] {
  const out: SyntaxToken[] = [];
  HTML_TOKEN_RE.lastIndex = 0;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = HTML_TOKEN_RE.exec(line)) !== null) {
    if (out.length >= MAX_TOKENS_PER_LINE) {
      pushToken(out, "plain", line.slice(lastIndex));
      return out;
    }
    if (match.index > lastIndex) {
      pushToken(out, "plain", line.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith("<!--")) {
      pushToken(out, "comment", token);
    } else if (token.startsWith("<") || token === ">" || token === "/>") {
      pushToken(out, "tag", token);
    } else if (token.startsWith('"') || token.startsWith("'")) {
      pushToken(out, "string", token);
    } else {
      pushToken(out, "property", token);
    }
    lastIndex = HTML_TOKEN_RE.lastIndex;
  }
  if (lastIndex < line.length) {
    pushToken(out, "plain", line.slice(lastIndex));
  }
  return out;
}

function tokenizeYamlLine(line: string): SyntaxToken[] {
  const len = line.length;
  let i = 0;
  while (i < len && (line.charCodeAt(i) === 32 || line.charCodeAt(i) === 9)) {
    i += 1;
  }
  if (i < len && line.charCodeAt(i) === 35 /* # */) {
    return [{ kind: "comment", text: line }];
  }

  // Linear scan without backtracking regexes: optional list dash + key + colon + value
  let prefixEnd = i;
  if (prefixEnd < len && line.charCodeAt(prefixEnd) === 45 /* - */) {
    const afterDash = prefixEnd + 1;
    if (afterDash < len && (line.charCodeAt(afterDash) === 32 || line.charCodeAt(afterDash) === 9)) {
      prefixEnd = afterDash;
      while (prefixEnd < len && (line.charCodeAt(prefixEnd) === 32 || line.charCodeAt(prefixEnd) === 9)) {
        prefixEnd += 1;
      }
    }
  }

  let keyEnd = prefixEnd;
  while (keyEnd < len && isYamlKeyCode(line.charCodeAt(keyEnd))) {
    keyEnd += 1;
  }
  if (keyEnd > prefixEnd) {
    let colonPos = keyEnd;
    while (colonPos < len && (line.charCodeAt(colonPos) === 32 || line.charCodeAt(colonPos) === 9)) {
      colonPos += 1;
    }
    if (colonPos < len && line.charCodeAt(colonPos) === 58 /* : */) {
      let sepEnd = colonPos + 1;
      while (sepEnd < len && (line.charCodeAt(sepEnd) === 32 || line.charCodeAt(sepEnd) === 9)) {
        sepEnd += 1;
      }
      const out: SyntaxToken[] = [];
      if (prefixEnd > 0) pushToken(out, "plain", line.slice(0, prefixEnd));
      pushToken(out, "property", line.slice(prefixEnd, keyEnd));
      pushToken(out, "punctuation", line.slice(keyEnd, sepEnd));
      const rest = line.slice(sepEnd);
      if (rest) {
        const trimmedRest = rest.trim();
        if (/^(?:true|false|null|~)$/i.test(trimmedRest)) {
          pushToken(out, "keyword", rest);
        } else if (/^-?\d+(?:\.\d+)?$/.test(trimmedRest)) {
          pushToken(out, "number", rest);
        } else if (trimmedRest.startsWith('"') || trimmedRest.startsWith("'")) {
          pushToken(out, "string", rest);
        } else {
          pushToken(out, "plain", rest);
        }
      }
      return out;
    }
  }
  return [{ kind: "plain", text: line }];
}

function tokenizeMarkdownLine(line: string): SyntaxToken[] {
  if (/^\s*#{1,6}\s/.test(line)) {
    return [{ kind: "keyword", text: line }];
  }
  if (/^\s*```/.test(line)) {
    return [{ kind: "tag", text: line }];
  }
  if (/^\s*>\s?/.test(line)) {
    return [{ kind: "comment", text: line }];
  }
  return [{ kind: "plain", text: line }];
}

function tokenizeCodeLine(line: string, language: string): SyntaxToken[] {
  const keywords = getKeywordSet(language);
  const hashComment = language === "python" || language === "shell";
  const slashComment = language !== "python" && language !== "shell" && language !== "sql";
  const dashComment = language === "sql";

  const out: SyntaxToken[] = [];
  let i = 0;
  let plainStart = -1;
  const len = line.length;

  const flushPlain = (end: number) => {
    if (plainStart !== -1 && end > plainStart) {
      pushToken(out, "plain", line.slice(plainStart, end));
    }
    plainStart = -1;
  };

  while (i < len) {
    if (out.length >= MAX_TOKENS_PER_LINE) {
      const start = plainStart !== -1 ? plainStart : i;
      plainStart = -1;
      pushToken(out, "plain", line.slice(start));
      return out;
    }

    const code = line.charCodeAt(i);

    // Comments
    if (hashComment && code === 35 /* # */) {
      flushPlain(i);
      pushToken(out, "comment", line.slice(i));
      break;
    }
    if (slashComment && code === 47 /* / */ && line.charCodeAt(i + 1) === 47) {
      flushPlain(i);
      pushToken(out, "comment", line.slice(i));
      break;
    }
    if (dashComment && code === 45 /* - */ && line.charCodeAt(i + 1) === 45) {
      flushPlain(i);
      pushToken(out, "comment", line.slice(i));
      break;
    }
    if (slashComment && code === 47 /* / */ && line.charCodeAt(i + 1) === 42 /* * */) {
      flushPlain(i);
      const end = line.indexOf("*/", i + 2);
      if (end === -1) {
        pushToken(out, "comment", line.slice(i));
        break;
      }
      pushToken(out, "comment", line.slice(i, end + 2));
      i = end + 2;
      continue;
    }

    // Strings
    if (code === 34 /* " */ || code === 39 /* ' */ || code === 96 /* ` */) {
      flushPlain(i);
      let j = i + 1;
      while (j < len) {
        const c = line.charCodeAt(j);
        if (c === 92 /* \ */) {
          j += 2;
          continue;
        }
        if (c === code) {
          j += 1;
          break;
        }
        j += 1;
      }
      pushToken(out, "string", line.slice(i, j));
      i = j;
      continue;
    }

    // Numbers
    if (isDigitCode(code) && (i === 0 || !isIdentPartCode(line.charCodeAt(i - 1)))) {
      flushPlain(i);
      let j = i + 1;
      while (j < len && isNumberPartCode(line.charCodeAt(j))) j += 1;
      pushToken(out, "number", line.slice(i, j));
      i = j;
      continue;
    }

    // Identifiers / Keywords / PascalCase types
    if (isIdentStartCode(code)) {
      let j = i + 1;
      while (j < len && isIdentPartCode(line.charCodeAt(j))) j += 1;
      const word = line.slice(i, j);
      if (code === 64 /* @ */) {
        flushPlain(i);
        pushToken(out, "tag", word);
      } else if (
        keywords &&
        (keywords.has(word) || (language === "sql" && keywords.has(word.toLowerCase())))
      ) {
        flushPlain(i);
        pushToken(out, "keyword", word);
      } else if (isPascalTypeName(word)) {
        flushPlain(i);
        pushToken(out, "type", word);
      } else {
        if (plainStart === -1) plainStart = i;
      }
      i = j;
      continue;
    }

    // CSS property separator
    if (language === "css" && code === 58 /* : */) {
      flushPlain(i);
      pushToken(out, "punctuation", ":");
      i += 1;
      continue;
    }

    if (plainStart === -1) plainStart = i;
    i += 1;
  }

  flushPlain(len);
  return out;
}
