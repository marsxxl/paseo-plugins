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
