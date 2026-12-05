function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const KEYWORD_SETS: Record<string, Set<string>> = {
  ts: new Set([
    "import", "export", "from", "default", "const", "let", "var", "function", "return",
    "async", "await", "if", "else", "for", "while", "do", "switch", "case", "break",
    "continue", "try", "catch", "finally", "throw", "new", "class", "extends", "implements",
    "interface", "type", "enum", "public", "private", "protected", "readonly", "static",
    "typeof", "keyof", "infer", "as", "is", "in", "of", "instanceof", "void", "null",
    "undefined", "true", "false", "this", "super", "satisfies", "namespace", "declare",
  ]),
  py: new Set([
    "import", "from", "as", "def", "return", "async", "await", "class", "if", "elif",
    "else", "for", "while", "break", "continue", "try", "except", "finally", "raise",
    "with", "yield", "lambda", "pass", "in", "not", "and", "or", "is", "None", "True",
    "False", "global", "nonlocal", "assert", "del", "match", "case", "self",
  ]),
  ruby: new Set([
    "def", "end", "class", "module", "if", "elsif", "else", "unless", "case", "when",
    "while", "until", "for", "in", "do", "begin", "rescue", "ensure", "raise", "return",
    "yield", "break", "next", "redo", "retry", "self", "super", "nil", "true", "false",
    "and", "or", "not", "require", "require_relative", "include", "extend", "attr_reader",
    "attr_writer", "attr_accessor", "private", "protected", "public", "lambda", "proc",
  ]),
  sh: new Set([
    "if", "then", "else", "elif", "fi", "for", "in", "do", "done", "while", "case", "esac",
    "function", "return", "export", "local", "readonly", "set", "unset", "exit", "echo",
    "cd", "pwd", "ls", "rm", "cp", "mv", "mkdir", "cat", "grep", "rg", "sed", "awk",
    "curl", "git", "npm", "npx", "node", "pnpm", "yarn", "docker", "paseo", "true", "false",
  ]),
  go: new Set([
    "package", "import", "func", "return", "var", "const", "type", "struct", "interface",
    "map", "chan", "go", "defer", "if", "else", "for", "range", "switch", "case", "default",
    "break", "continue", "select", "nil", "true", "false", "make", "new", "len", "append",
  ]),
  rust: new Set([
    "fn", "let", "mut", "const", "static", "pub", "use", "mod", "struct", "enum", "trait",
    "impl", "for", "while", "loop", "if", "else", "match", "return", "break", "continue",
    "async", "await", "move", "ref", "where", "type", "as", "in", "self", "Self", "super",
    "crate", "true", "false", "Some", "None", "Ok", "Err", "Result", "Option", "Vec", "String",
  ]),
  sql: new Set([
    "SELECT", "FROM", "WHERE", "INSERT", "INTO", "VALUES", "UPDATE", "SET", "DELETE",
    "CREATE", "TABLE", "ALTER", "DROP", "INDEX", "VIEW", "JOIN", "LEFT", "RIGHT", "INNER",
    "OUTER", "FULL", "CROSS", "ON", "USING", "GROUP", "BY", "ORDER", "ASC", "DESC",
    "LIMIT", "OFFSET", "AS", "AND", "OR", "NOT", "NULL", "IS", "IN", "LIKE", "ILIKE",
    "BETWEEN", "EXISTS", "CASE", "WHEN", "THEN", "ELSE", "END", "WITH", "UNION", "ALL",
    "RETURNING", "COUNT", "SUM", "AVG", "MAX", "MIN", "DISTINCT", "HAVING", "PRIMARY",
    "KEY", "FOREIGN", "REFERENCES", "DEFAULT", "UNIQUE", "CHECK", "CONSTRAINT", "TRUE", "FALSE",
  ]),
  clike: new Set([
    "if", "else", "for", "while", "do", "switch", "case", "default", "break", "continue",
    "return", "class", "struct", "enum", "interface", "protocol", "extension", "func", "fn",
    "public", "private", "protected", "static", "final", "const", "let", "var", "val",
    "void", "int", "long", "float", "double", "bool", "boolean", "char", "string", "auto",
    "new", "null", "nil", "true", "false", "this", "self", "super", "try", "catch", "throw",
    "import", "include", "package", "using", "namespace", "async", "await", "override",
  ]),
};

function resolveLangFamily(rawLang: string): string {
  const l = rawLang.toLowerCase();
  if (["ts", "tsx", "typescript", "js", "jsx", "javascript", "mjs", "cjs", "mts", "cts"].includes(l)) {
    return "ts";
  }
  if (["py", "py3", "pyi", "python", "python3"].includes(l)) return "py";
  if (["rb", "ruby"].includes(l)) return "ruby";
  if (["sh", "bash", "zsh", "shell", "shellscript", "console", "fish", "ksh", "ps1", "powershell"].includes(l)) {
    return "sh";
  }
  if (["go", "golang"].includes(l)) return "go";
  if (["rs", "rust"].includes(l)) return "rust";
  if (["sql", "postgres", "postgresql", "sqlite", "mysql", "plsql", "tsql"].includes(l)) return "sql";
  if (["json", "jsonc", "json5"].includes(l)) return "json";
  if (["yaml", "yml"].includes(l)) return "yaml";
  if (["toml", "ini", "env", "dotenv", "properties"].includes(l)) return "toml";
  if (["html", "htm", "xhtml", "xml", "svg", "vue", "svelte", "astro", "plist"].includes(l)) return "html";
  if (["css", "scss", "less"].includes(l)) return "css";
  if (["diff", "patch"].includes(l)) return "diff";
  if (
    [
      "c", "cpp", "c++", "cc", "cxx", "h", "hpp", "java", "kt", "kotlin", "swift",
      "cs", "csharp", "c#", "php", "objc", "objective-c", "dart", "zig", "scala",
      "groovy", "solidity", "sol",
    ].includes(l)
  ) {
    return "clike";
  }
  return "plain";
}

function highlightDiff(code: string): string {
  return code
    .split("\n")
    .map((line) => {
      const esc = escapeHtml(line);
      if (line.startsWith("+++") || line.startsWith("---") || line.startsWith("diff --git")) {
        return `<span class="hljs-comment">${esc}</span>`;
      }
      if (line.startsWith("+")) {
        return `<span class="hljs-string">${esc}</span>`;
      }
      if (line.startsWith("-")) {
        return `<span class="hljs-built_in">${esc}</span>`;
      }
      if (line.startsWith("@@")) {
        return `<span class="hljs-keyword">${esc}</span>`;
      }
      return esc;
    })
    .join("\n");
}

const JSON_TOKEN_RE =
  /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\])*")\s*(?=:)|("(?:\\.|[^"\\])*")|\b(true|false|null)\b|(?<![A-Za-z0-9_$])(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)\b/g;

// Match HTML comments, doctypes, or full tags so attributes are ONLY highlighted inside tag markup.
const HTML_CHUNK_RE =
  /(<!--[\s\S]*?-->)|(<!DOCTYPE\b[^>]*>)|(<\/?)([A-Za-z][\w:-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)(\/?>)/gi;
const HTML_ATTR_RE =
  /(\s+)([A-Za-z_:][\w:.-]*)(?:(\s*=\s*)("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^\s"'=<>`/]+))?/g;

const CSS_TOKEN_RE =
  /(\/\*[\s\S]*?\*\/|\/\/[^\n]*)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(@[a-zA-Z-]+)|(--[a-zA-Z0-9-]+)|(?<=^|[\s{;])([a-zA-Z-]+)(?=\s*:\s)|(?<=[{;])([a-zA-Z-]+)(?=\s*:(?!:))|(#[0-9a-fA-F]{3,8}\b|(?<![A-Za-z0-9_-])-?\d+(?:\.\d+)?(?:%|(?:px|rem|em|vh|vw|dvh|svh|vmin|vmax|ch|fr|pt|ms|s|deg|rad|turn)\b)?)/gm;

const YAML_KV_RE = /^(\s*(?:-\s+)?)("(?:\\.|[^"\\])*"|'(?:''|[^'])*'|[\w./@-]+)(\s*:\s*)(.*)$/;
const YAML_LIST_VAL_RE = /^(\s*-\s+)(.+)$/;
const TOML_SECTION_RE = /^(\s*)(\[\[?[^[\]]+\]\]?)(\s*)$/;
const TOML_KV_RE = /^(\s*)("(?:\\.|[^"\\])*"|'(?:[^'])*'|[\w.-]+)(\s*=\s*)(.*)$/;
const MATCHED_STR_RE = /^(?:"(?:\\.|[^"\\])*"|'(?:''|[^'])*')$/;
const YAML_BOOL_RE = /^(?:true|false|null|~)$/i;
const NUM_LITERAL_RE = /^-?(?:0x[0-9a-fA-F_]+|\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)$/;
const UPPER_IDENT_RE = /^[A-Z][A-Za-z0-9_]*$/;

const GENERIC_TOKEN_RE_CACHE = new Map<string, RegExp>();

function getGenericTokenRegex(family: string): RegExp {
  const cached = GENERIC_TOKEN_RE_CACHE.get(family);
  if (cached) return cached;

  const commentPattern =
    family === "py" || family === "ruby"
      ? `#[^\\n]*`
      : family === "sh"
        ? `(?:^|(?<=[\\s;|&(]))#[^\\n]*`
        : family === "sql"
          ? `--[^\\n]*|\\/\\*[\\s\\S]*?\\*\\/`
          : `\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?\\*\\/`;

  const pyTripleQuote =
    family === "py"
      ? `[fFrRbBuU]{0,2}(?:"""[\\s\\S]*?"""|'''[\\s\\S]*?''')|`
      : "";
  const pyStrPrefix = family === "py" ? `[fFrRbBuU]{0,2}` : "";
  const doubleQuote = `${pyStrPrefix}"(?:\\\\[^\\n]|[^"\\\\\\n])*"`;
  // Rust uses single quotes for char literals (`'a'`), whereas `'a` / `'static` are lifetimes.
  // SQL escapes single quotes by doubling (`'it''s'`).
  const singleQuote =
    family === "rust"
      ? `'(?:\\\\(?:x[0-9a-fA-F]{2}|u\\{[0-9a-fA-F_]+\\}|[^\\n])|[^'\\\\\\n])'`
      : family === "sql"
        ? `'(?:''|[^'\\n])*'`
        : `${pyStrPrefix}'(?:\\\\[^\\n]|[^'\\\\\\n])*'`;
  const backtickQuote =
    family === "ts" || family === "go" || family === "sh"
      ? `\`(?:\\\\.|[^\`\\\\])*\`|`
      : "";

  const compiled = new RegExp(
    `(${commentPattern})|` +
      `(${pyTripleQuote}${backtickQuote}${doubleQuote}|${singleQuote})|` +
      `\\b(0x[0-9a-fA-F_]+|\\d+(?:\\.\\d+)?(?:[eE][+-]?\\d+)?)\\b|` +
      `(?<![A-Za-z0-9_$])([A-Za-z_$][A-Za-z0-9_$]*)(?![A-Za-z0-9_$])(\\s*\\()?`,
    "gm",
  );
  GENERIC_TOKEN_RE_CACHE.set(family, compiled);
  return compiled;
}

/**
 * Finds the start index of a trailing `#` (or optional `;`) comment outside single/double quotes.
 */
function findUnquotedCommentIndex(line: string, allowSemicolon = false): number {
  let quote: '"' | "'" | null = null;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quote) {
      if (quote === '"' && ch === "\\") {
        i += 1;
        continue;
      }
      if (quote === "'" && ch === "'" && line[i + 1] === "'") {
        i += 1;
        continue;
      }
      if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === "#" || (allowSemicolon && ch === ";")) {
      if (i === 0 || /\s/.test(line[i - 1])) {
        return i;
      }
    }
  }
  return -1;
}

function highlightScalarValue(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return escapeHtml(raw);
  if (MATCHED_STR_RE.test(trimmed)) {
    return `<span class="hljs-string">${escapeHtml(raw)}</span>`;
  }
  if (YAML_BOOL_RE.test(trimmed)) {
    return `<span class="hljs-keyword">${escapeHtml(raw)}</span>`;
  }
  if (NUM_LITERAL_RE.test(trimmed)) {
    return `<span class="hljs-number">${escapeHtml(raw)}</span>`;
  }
  return escapeHtml(raw);
}

function highlightJson(code: string): string {
  let out = "";
  let last = 0;
  for (const match of code.matchAll(JSON_TOKEN_RE)) {
    const idx = match.index ?? 0;
    if (idx > last) out += escapeHtml(code.slice(last, idx));
    const [full, comment, keyStr, valStr, lit, num] = match;
    if (comment) {
      out += `<span class="hljs-comment">${escapeHtml(comment)}</span>`;
    } else if (keyStr) {
      out += `<span class="hljs-attr">${escapeHtml(keyStr)}</span>${escapeHtml(full.slice(keyStr.length))}`;
    } else if (valStr) {
      out += `<span class="hljs-string">${escapeHtml(valStr)}</span>`;
    } else if (lit) {
      out += `<span class="hljs-keyword">${escapeHtml(lit)}</span>`;
    } else if (num) {
      out += `<span class="hljs-number">${escapeHtml(num)}</span>`;
    } else {
      out += escapeHtml(full);
    }
    last = idx + full.length;
  }
  if (last < code.length) out += escapeHtml(code.slice(last));
  return out;
}

function highlightYaml(code: string): string {
  return code
    .split("\n")
    .map((line) => {
      const commentIdx = findUnquotedCommentIndex(line, false);
      const mainPart = commentIdx >= 0 ? line.slice(0, commentIdx) : line;
      const commentPart = commentIdx >= 0 ? line.slice(commentIdx) : "";

      const kvMatch = mainPart.match(YAML_KV_RE);
      let renderedMain: string;
      if (kvMatch) {
        const [, indent, key, colon, rest] = kvMatch;
        renderedMain = `${escapeHtml(indent)}<span class="hljs-attr">${escapeHtml(key)}</span>${escapeHtml(colon)}${highlightScalarValue(rest)}`;
      } else {
        const listMatch = mainPart.match(YAML_LIST_VAL_RE);
        if (listMatch) {
          const [, prefix, val] = listMatch;
          renderedMain = `${escapeHtml(prefix)}${highlightScalarValue(val)}`;
        } else {
          renderedMain = escapeHtml(mainPart);
        }
      }

      const renderedComment = commentPart
        ? `<span class="hljs-comment">${escapeHtml(commentPart)}</span>`
        : "";
      return renderedMain + renderedComment;
    })
    .join("\n");
}

function highlightToml(code: string): string {
  return code
    .split("\n")
    .map((line) => {
      const commentIdx = findUnquotedCommentIndex(line, true);
      const mainPart = commentIdx >= 0 ? line.slice(0, commentIdx) : line;
      const commentPart = commentIdx >= 0 ? line.slice(commentIdx) : "";

      let renderedMain: string;
      const secMatch = mainPart.match(TOML_SECTION_RE);
      if (secMatch) {
        const [, indent, section, trail] = secMatch;
        renderedMain = `${escapeHtml(indent)}<span class="hljs-keyword">${escapeHtml(section)}</span>${escapeHtml(trail)}`;
      } else {
        const kvMatch = mainPart.match(TOML_KV_RE);
        if (kvMatch) {
          const [, indent, key, eq, rest] = kvMatch;
          renderedMain = `${escapeHtml(indent)}<span class="hljs-attr">${escapeHtml(key)}</span>${escapeHtml(eq)}${highlightScalarValue(rest)}`;
        } else {
          renderedMain = escapeHtml(mainPart);
        }
      }

      const renderedComment = commentPart
        ? `<span class="hljs-comment">${escapeHtml(commentPart)}</span>`
        : "";
      return renderedMain + renderedComment;
    })
    .join("\n");
}

function highlightHtmlAttributes(attrsRaw: string): string {
  if (!attrsRaw) return "";
  let out = "";
  let last = 0;
  for (const match of attrsRaw.matchAll(HTML_ATTR_RE)) {
    const idx = match.index ?? 0;
    if (idx > last) out += escapeHtml(attrsRaw.slice(last, idx));
    const [full, ws, name, eq, val] = match;
    out += `${escapeHtml(ws)}<span class="hljs-attr">${escapeHtml(name)}</span>`;
    if (eq !== undefined && val !== undefined) {
      out += `${escapeHtml(eq)}<span class="hljs-string">${escapeHtml(val)}</span>`;
    }
    last = idx + full.length;
  }
  if (last < attrsRaw.length) out += escapeHtml(attrsRaw.slice(last));
  return out;
}

function highlightHtml(code: string): string {
  let out = "";
  let last = 0;
  for (const match of code.matchAll(HTML_CHUNK_RE)) {
    const idx = match.index ?? 0;
    if (idx > last) out += escapeHtml(code.slice(last, idx));
    const [full, comment, doctype, openBracket, tag, attrs, closeBracket] = match;
    if (comment) {
      out += `<span class="hljs-comment">${escapeHtml(comment)}</span>`;
    } else if (doctype) {
      out += `<span class="hljs-comment">${escapeHtml(doctype)}</span>`;
    } else if (tag) {
      out += `${escapeHtml(openBracket)}<span class="hljs-keyword">${escapeHtml(tag)}</span>${highlightHtmlAttributes(attrs ?? "")}${escapeHtml(closeBracket ?? "")}`;
    } else {
      out += escapeHtml(full);
    }
    last = idx + full.length;
  }
  if (last < code.length) out += escapeHtml(code.slice(last));
  return out;
}

function highlightCss(code: string): string {
  let out = "";
  let last = 0;
  for (const match of code.matchAll(CSS_TOKEN_RE)) {
    const idx = match.index ?? 0;
    if (idx > last) out += escapeHtml(code.slice(last, idx));
    const [full, comment, str, atRule, cssVar, propSpaced, propCompact, num] = match;
    if (comment) {
      out += `<span class="hljs-comment">${escapeHtml(comment)}</span>`;
    } else if (str) {
      out += `<span class="hljs-string">${escapeHtml(str)}</span>`;
    } else if (atRule) {
      out += `<span class="hljs-keyword">${escapeHtml(atRule)}</span>`;
    } else if (cssVar || propSpaced || propCompact) {
      out += `<span class="hljs-attr">${escapeHtml(full)}</span>`;
    } else if (num) {
      out += `<span class="hljs-number">${escapeHtml(num)}</span>`;
    } else {
      out += escapeHtml(full);
    }
    last = idx + full.length;
  }
  if (last < code.length) out += escapeHtml(code.slice(last));
  return out;
}

function highlightGenericCode(code: string, family: string): string {
  const keywords = KEYWORD_SETS[family] ?? KEYWORD_SETS.ts;
  const caseInsensitiveKeywords = family === "sql";
  const tokenRe = getGenericTokenRegex(family);

  let out = "";
  let last = 0;
  for (const match of code.matchAll(tokenRe)) {
    const idx = match.index ?? 0;
    if (idx > last) out += escapeHtml(code.slice(last, idx));
    const [full, comment, str, num, ident, callParen] = match;

    if (comment) {
      out += `<span class="hljs-comment">${escapeHtml(comment)}</span>`;
    } else if (str) {
      out += `<span class="hljs-string">${escapeHtml(str)}</span>`;
    } else if (num) {
      out += `<span class="hljs-number">${escapeHtml(num)}</span>`;
    } else if (ident) {
      const isKeyword = caseInsensitiveKeywords
        ? keywords.has(ident.toUpperCase())
        : keywords.has(ident);
      if (isKeyword) {
        out += `<span class="hljs-keyword">${escapeHtml(ident)}</span>${escapeHtml(callParen ?? "")}`;
      } else if (callParen) {
        out += `<span class="hljs-title">${escapeHtml(ident)}</span>${escapeHtml(callParen)}`;
      } else if (UPPER_IDENT_RE.test(ident) && ident.length > 1) {
        out += `<span class="hljs-built_in">${escapeHtml(ident)}</span>`;
      } else {
        out += escapeHtml(full);
      }
    } else {
      out += escapeHtml(full);
    }
    last = idx + full.length;
  }

  if (last < code.length) out += escapeHtml(code.slice(last));
  return out;
}

const LIKELY_CODE_RE =
  /(?:^|\n)\s*(?:import\s+|export\s+|const\s+|let\s+|var\s+|function\s+|async\s+function|class\s+|interface\s+|type\s+\w+\s*=|def\s+\w+|fn\s+\w+|func\s+\w+|package\s+\w+|SELECT\s+.+\s+FROM\b)|=>|===|!==|;\s*(?:\n|$)/;

export function highlightCodeBlock(code: string, lang?: string): string {
  if (!code) return "";
  if (code.length > 30_000) return escapeHtml(code);

  const cleanLang = (lang ?? "").trim().split(/\s+/)[0] ?? "";
  if (!cleanLang) {
    // Lightweight heuristic when language tag is omitted; avoid mis-highlighting plain prose/ASCII trees.
    const trimmed = code.trim();
    if (
      ((trimmed.startsWith("{") && trimmed.endsWith("}")) ||
        (trimmed.startsWith("[") && trimmed.endsWith("]"))) &&
      (trimmed.includes('":') || trimmed.includes('": '))
    ) {
      return highlightJson(code);
    }
    if (/^(?:diff --git |@@ -\d+|--- \S+\n\+\+\+ )/m.test(trimmed)) {
      return highlightDiff(code);
    }
    if (LIKELY_CODE_RE.test(code)) {
      return highlightGenericCode(code, "ts");
    }
    return escapeHtml(code);
  }

  const family = resolveLangFamily(cleanLang);
  switch (family) {
    case "plain":
      return escapeHtml(code);
    case "diff":
      return highlightDiff(code);
    case "json":
      return highlightJson(code);
    case "yaml":
      return highlightYaml(code);
    case "toml":
      return highlightToml(code);
    case "html":
      return highlightHtml(code);
    case "css":
      return highlightCss(code);
    default:
      return highlightGenericCode(code, family);
  }
}
