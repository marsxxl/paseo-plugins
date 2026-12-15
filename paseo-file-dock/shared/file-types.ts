export type FileVisualKind =
  | "html"
  | "csv"
  | "python"
  | "script"
  | "json"
  | "markdown"
  | "style"
  | "shell"
  | "code"
  | "image"
  | "video"
  | "audio"
  | "pdf"
  | "folder"
  | "text"
  | "binary";

export type PreviewStrategy =
  | "html"
  | "csv"
  | "markdown"
  | "code"
  | "image"
  | "pdf"
  | "video"
  | "audio"
  | "directory"
  | "binary";

export interface FileTypeDescriptor {
  readonly kind: FileVisualKind;
  readonly strategy: PreviewStrategy;
  readonly badge: string;
  readonly accent: string;
  readonly language: string;
  readonly iconName: string;
}

const HTML_EXTS = new Set(["html", "htm", "xhtml"]);
const CSV_EXTS = new Set(["csv", "tsv"]);
const PY_EXTS = new Set(["py", "pyw", "pyi", "ipynb"]);
const SCRIPT_EXTS = new Set(["js", "mjs", "cjs", "jsx", "ts", "mts", "cts", "tsx"]);
const JSON_EXTS = new Set(["json", "jsonc", "json5", "jsonl", "ndjson"]);
const MD_EXTS = new Set(["md", "mdx", "markdown"]);
const STYLE_EXTS = new Set(["css", "scss", "sass", "less"]);
const SHELL_EXTS = new Set(["sh", "bash", "zsh", "fish", "ps1", "bat", "cmd"]);
const CODE_EXTS = new Set([
  "go",
  "rs",
  "java",
  "kt",
  "kts",
  "swift",
  "c",
  "cc",
  "cpp",
  "cxx",
  "h",
  "hpp",
  "cs",
  "rb",
  "php",
  "sql",
  "graphql",
  "gql",
  "yaml",
  "yml",
  "toml",
  "ini",
  "conf",
  "cfg",
  "env",
  "xml",
  "plist",
  "dockerfile",
  "makefile",
  "cmake",
  "lua",
  "r",
  "dart",
  "vue",
  "svelte",
  "astro",
  "prisma",
  "proto",
  "tf",
  "tfvars",
  "hcl",
  "nix",
  "zig",
  "scala",
  "ex",
  "exs",
  "erl",
  "clj",
  "cljs",
  "edn",
  "hs",
  "ml",
  "mli",
  "m",
  "mm",
  "pl",
  "pm",
  "sol",
  "jl",
  "glsl",
  "wgsl",
  "hlsl",
  "tex",
  "bib",
  "rst",
  "adoc",
  "typ",
  "gradle",
  "groovy",
  "properties",
  "xcconfig",
  "pbxproj",
  "entitlements",
  "mod",
  "sum",
  "gemfile",
  "podfile",
  "procfile",
  "justfile",
  "brewfile",
]);
const TEXT_EXTS = new Set(["txt", "log", "out", "err", "diff", "patch", "gitignore", "editorconfig", "lock"]);
const IMAGE_EXTS = new Set(["png", "jpg", "jpeg", "gif", "webp", "svg", "ico", "bmp", "avif", "heic", "heif", "tiff"]);
const VIDEO_EXTS = new Set(["mp4", "mov", "webm", "m4v", "ogv", "mkv"]);
const AUDIO_EXTS = new Set(["mp3", "wav", "m4a", "ogg", "flac", "aac", "opus"]);
const PDF_EXTS = new Set(["pdf"]);

export const KNOWN_FILE_EXTENSIONS = new Set<string>([
  ...HTML_EXTS,
  ...CSV_EXTS,
  ...PY_EXTS,
  ...SCRIPT_EXTS,
  ...JSON_EXTS,
  ...MD_EXTS,
  ...STYLE_EXTS,
  ...SHELL_EXTS,
  ...CODE_EXTS,
  ...TEXT_EXTS,
  ...IMAGE_EXTS,
  ...VIDEO_EXTS,
  ...AUDIO_EXTS,
  ...PDF_EXTS,
  "zip",
  "tar",
  "gz",
  "tgz",
  "dmg",
  "pkg",
  "xlsx",
  "xls",
  "docx",
  "doc",
  "pptx",
  "ppt",
  "sqlite",
  "db",
]);

export function extractExtension(filenameOrPath: string): string {
  const clean = filenameOrPath.replace(/[?#].*$/, "").replace(/:\d+(?::\d+)?$/, "");
  const base = clean.split(/[\\/]/).pop() ?? "";
  const lower = base.toLowerCase();
  if (lower === "dockerfile" || lower.startsWith("dockerfile.")) return "dockerfile";
  if (lower === "makefile" || lower === "gnumakefile") return "makefile";
  if (lower === "gemfile") return "gemfile";
  if (lower === "podfile") return "podfile";
  if (lower === "procfile" || lower.startsWith("procfile.")) return "procfile";
  if (lower === "justfile" || lower === ".justfile") return "justfile";
  if (lower === "brewfile") return "brewfile";
  if (lower === ".env" || lower.startsWith(".env.")) return "env";
  if (lower === ".gitignore") return "gitignore";
  const dotIdx = lower.lastIndexOf(".");
  if (dotIdx <= 0 || dotIdx === lower.length - 1) return "";
  return lower.slice(dotIdx + 1);
}

export function describeFileType(extRaw: string, isDirectory = false): FileTypeDescriptor {
  if (isDirectory) {
    return {
      kind: "folder",
      strategy: "directory",
      badge: "DIR",
      accent: "#d97706",
      language: "plain",
      iconName: "Folder",
    };
  }

  const ext = extRaw.toLowerCase().replace(/^\./, "");

  if (HTML_EXTS.has(ext)) {
    return {
      kind: "html",
      strategy: "html",
      badge: "HTML",
      accent: "#ea580c",
      language: "html",
      iconName: "Code",
    };
  }
  if (CSV_EXTS.has(ext)) {
    return {
      kind: "csv",
      strategy: "csv",
      badge: ext.toUpperCase(),
      accent: "#16a34a",
      language: "csv",
      iconName: "Table",
    };
  }
  if (PY_EXTS.has(ext)) {
    return {
      kind: "python",
      strategy: "code",
      badge: ext === "ipynb" ? "IPYNB" : "PY",
      accent: "#2563eb",
      language: ext === "ipynb" ? "json" : "python",
      iconName: "FileCode",
    };
  }
  if (SCRIPT_EXTS.has(ext)) {
    return {
      kind: "script",
      strategy: "code",
      badge: ext.toUpperCase(),
      accent: ext.startsWith("ts") ? "#2563eb" : "#ca8a04",
      language: "javascript",
      iconName: "FileCode",
    };
  }
  if (JSON_EXTS.has(ext)) {
    return {
      kind: "json",
      strategy: "code",
      badge: "JSON",
      accent: "#d97706",
      language: "json",
      iconName: "Braces",
    };
  }
  if (MD_EXTS.has(ext)) {
    return {
      kind: "markdown",
      strategy: "markdown",
      badge: "MD",
      accent: "#4f46e5",
      language: "markdown",
      iconName: "FileText",
    };
  }
  if (STYLE_EXTS.has(ext)) {
    return {
      kind: "style",
      strategy: "code",
      badge: ext.toUpperCase(),
      accent: "#0284c7",
      language: "css",
      iconName: "FileCode",
    };
  }
  if (SHELL_EXTS.has(ext)) {
    return {
      kind: "shell",
      strategy: "code",
      badge: ext.toUpperCase(),
      accent: "#059669",
      language: "shell",
      iconName: "Terminal",
    };
  }
  if (IMAGE_EXTS.has(ext)) {
    return {
      kind: "image",
      strategy: "image",
      badge: ext.toUpperCase(),
      accent: "#db2777",
      language: ext === "svg" ? "html" : "plain",
      iconName: "Image",
    };
  }
  if (PDF_EXTS.has(ext)) {
    return {
      kind: "pdf",
      strategy: "pdf",
      badge: "PDF",
      accent: "#dc2626",
      language: "plain",
      iconName: "FileText",
    };
  }
  if (VIDEO_EXTS.has(ext)) {
    return {
      kind: "video",
      strategy: "video",
      badge: ext.toUpperCase(),
      accent: "#7c3aed",
      language: "plain",
      iconName: "Film",
    };
  }
  if (AUDIO_EXTS.has(ext)) {
    return {
      kind: "audio",
      strategy: "audio",
      badge: ext.toUpperCase(),
      accent: "#9333ea",
      language: "plain",
      iconName: "Music",
    };
  }
  if (CODE_EXTS.has(ext)) {
    return {
      kind: "code",
      strategy: "code",
      badge: ext.slice(0, 5).toUpperCase(),
      accent: "#0891b2",
      language: mapCodeLanguage(ext),
      iconName: "FileCode",
    };
  }
  if (TEXT_EXTS.has(ext) || ext === "") {
    return {
      kind: "text",
      strategy: "code",
      badge: ext ? ext.toUpperCase() : "TXT",
      accent: "#64748b",
      language: "plain",
      iconName: "FileText",
    };
  }
  return {
    kind: "binary",
    strategy: "binary",
    badge: ext.slice(0, 5).toUpperCase(),
    accent: "#64748b",
    language: "plain",
    iconName: "File",
  };
}

function mapCodeLanguage(ext: string): string {
  switch (ext) {
    case "yaml":
    case "yml":
    case "toml":
    case "ini":
    case "conf":
    case "cfg":
    case "env":
    case "properties":
    case "tfvars":
    case "xcconfig":
      return "yaml";
    case "xml":
    case "plist":
    case "entitlements":
    case "vue":
    case "svelte":
    case "astro":
      return "html";
    case "sql":
      return "sql";
    default:
      return "code";
  }
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let unitIdx = 0;
  while (value >= 1024 && unitIdx < units.length - 1) {
    value /= 1024;
    unitIdx += 1;
  }
  return `${value >= 100 ? value.toFixed(0) : value >= 10 ? value.toFixed(1) : value.toFixed(2)} ${units[unitIdx]}`;
}

export interface ParsedLocalReference {
  readonly rawPath: string;
  readonly lineStart?: number;
  readonly lineEnd?: number;
  readonly column?: number;
}

/**
 * Parse a local file reference from an href (file://..., /..., ~/..., ./..., relative)
 * or an inline path string, extracting optional line/range suffixes (#L10-L20, :42, :42:7).
 */
export function parseLocalFileReference(input: string): ParsedLocalReference | null {
  let raw = input.trim();
  if (!raw) return null;

  // Reject web/non-file schemes explicitly.
  if (/^(?:https?|mailto|tel|javascript|data|blob|about|chrome|paseo):/i.test(raw)) {
    return null;
  }
  if (raw.startsWith("#")) return null;

  let lineStart: number | undefined;
  let lineEnd: number | undefined;
  let column: number | undefined;

  const isFileUrl = /^file:/i.test(raw);

  // Handle #L10 or #L10-L20 or #L10-20
  const hashMatch = raw.match(/#L(\d+)(?:-L?(\d+))?$/i);
  if (hashMatch) {
    lineStart = Number.parseInt(hashMatch[1], 10);
    if (hashMatch[2]) lineEnd = Number.parseInt(hashMatch[2], 10);
    raw = raw.slice(0, hashMatch.index);
  }

  // Strip arbitrary URL fragments/queries on file: URLs (even when #L... was stripped above)
  if (isFileUrl) {
    const qOrHash = raw.search(/[?#]/);
    if (qOrHash !== -1) {
      raw = raw.slice(0, qOrHash);
    }
  }

  // Decode file:// and file:/ URLs
  if (isFileUrl) {
    raw = raw.replace(/^file:(?:\/\/)?/i, "");
    // Strip localhost prefix if present: file://localhost/Users/...
    if (/^localhost\//i.test(raw)) {
      raw = raw.slice("localhost".length);
    }
    try {
      raw = decodeURIComponent(raw);
    } catch {
      // Keep raw if malformed percent-encoding
    }
    // Windows drive path encoded as /C:/foo
    if (/^\/[A-Za-z]:[\\/]/.test(raw)) {
      raw = raw.slice(1);
    }
  }

  // Handle :line or :line:col suffix (avoid stripping Windows drive letter C:\)
  const lineColMatch = raw.match(/^(.*?):(\d+)(?::(\d+))?$/);
  if (lineColMatch && lineColMatch[1] && !/^[A-Za-z]$/.test(lineColMatch[1])) {
    raw = lineColMatch[1];
    if (lineStart === undefined) {
      lineStart = Number.parseInt(lineColMatch[2], 10);
    }
    if (lineColMatch[3]) {
      column = Number.parseInt(lineColMatch[3], 10);
    }
  }

  raw = raw.trim();
  if (!raw || raw.includes("\n") || raw.includes("\r")) return null;

  return { rawPath: raw, lineStart, lineEnd, column };
}

/**
 * Conservative heuristic for inline <code> spans (outside <pre>) to decide if a span
 * represents a real local file or folder path rather than a command or code identifier.
 */
export function isLikelyInlineCodePath(rawText: string): boolean {
  const text = rawText.trim();
  if (!text || text.length < 2 || text.length > 220) return false;
  if (/[\n\r\t|;&$<>`'"]/.test(text)) return false;
  // Reject prose / CJK enumeration punctuation (e.g. "、DeepSeek/Codex/...")
  if (/[、，。；！？（）【】《》「」『』]/.test(text)) return false;
  if (/^(?:https?|mailto|tel|data|blob):/i.test(text)) return false;
  // Reject CLI invocations with flags (e.g. "./deploy.sh --prod", "~/bin/tool -v")
  if (/\s--?[a-zA-Z]/.test(text)) return false;

  const parsed = parseLocalFileReference(text);
  if (!parsed) return false;
  const p = parsed.rawPath;

  // Reject brand/tool slash lists like "DeepSeek/Codex/Antigravity/Claude/Cursor"
  const rawSegments = p.split("/").filter(Boolean);
  if (!p.startsWith("/") && !p.startsWith("~/") && !p.startsWith("./") && !p.startsWith("../")) {
    const capitalizedCount = rawSegments.filter((seg) => /^[A-Z][A-Za-z0-9-]+$/.test(seg)).length;
    if (rawSegments.length >= 3 && capitalizedCount >= 3) return false;
  }

  // Home path: ~/...
  if (p.startsWith("~/") && p.length > 2) return true;

  // Explicit relative path: ./foo or ../foo
  if ((p.startsWith("./") || p.startsWith("../")) && p.length > 2) return true;

  // Windows drive path: C:\... or C:/...
  if (/^[A-Za-z]:[\\/][^\\/]/.test(p)) return true;

  // Unix absolute path (require real top-level folder or clean path with known extension)
  if (p.startsWith("/") && p.length > 2 && !p.startsWith("//")) {
    const knownRoots = [
      "/Users/",
      "/home/",
      "/Applications/",
      "/Volumes/",
      "/Library/",
      "/System/",
      "/tmp/",
      "/var/",
      "/opt/",
      "/etc/",
      "/usr/",
      "/private/",
      "/mnt/",
      "/root/",
    ];
    if (knownRoots.some((r) => p.startsWith(r))) return true;
    const ext = extractExtension(p);
    if (ext && KNOWN_FILE_EXTENSIONS.has(ext) && !p.includes(" ")) return true;
    return false;
  }

  // Relative path with directory slash and known file extension (e.g. client/web.ts, docs/guide.md)
  if (p.includes("/") && !p.startsWith("/") && !p.includes(" ") && rawSegments.length <= 8) {
    const ext = extractExtension(p);
    if (ext && KNOWN_FILE_EXTENSIONS.has(ext)) return true;
  }

  return false;
}
