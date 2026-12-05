export interface ParsedCsvData {
  readonly headers: readonly string[];
  readonly rows: readonly (readonly string[])[];
  readonly totalCols: number;
  readonly truncated: boolean;
}

const MAX_PARSED_ROWS = 2000;
const MAX_PARSED_COLS = 200;

function hasNonWhitespaceAfter(text: string, start: number): boolean {
  for (let i = start; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code !== 32 && code !== 9 && code !== 10 && code !== 13) {
      return true;
    }
  }
  return false;
}

export function parseCsvContent(raw: string, isTsv = false): ParsedCsvData {
  const text = raw.replace(/^\uFEFF/, "");
  const delimiter = isTsv ? "\t" : detectDelimiter(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  let truncated = false;

  const len = text.length;

  for (let i = 0; i < len; i += 1) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (i + 1 < len && text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"' && cell.length === 0) {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && i + 1 < len && text[i + 1] === "\n") {
        i += 1;
      }
      row.push(cell);
      cell = "";
      if (row.length > 1 || row[0] !== "") {
        rows.push(row);
      }
      row = [];
      if (rows.length > MAX_PARSED_ROWS) {
        if (i + 1 < len && hasNonWhitespaceAfter(text, i + 1)) {
          truncated = true;
        }
        break;
      }
    } else {
      cell += ch;
    }
  }

  if (!truncated && (cell.length > 0 || row.length > 0)) {
    row.push(cell);
    if (row.length > 1 || row[0] !== "") {
      rows.push(row);
    }
  }

  if (rows.length === 0) {
    return { headers: [], rows: [], totalCols: 0, truncated: false };
  }

  const headers = rows[0];
  const body = rows.slice(1);
  let rawMaxCols = headers.length;
  for (const r of body) {
    if (r.length > rawMaxCols) rawMaxCols = r.length;
  }
  if (rawMaxCols > MAX_PARSED_COLS) {
    truncated = true;
  }
  const totalCols = Math.min(rawMaxCols, MAX_PARSED_COLS);

  const normalizedHeaders = Array.from({ length: totalCols }, (_, idx) => headers[idx] ?? `Col ${idx + 1}`);
  const normalizedBody = body.map((r) =>
    Array.from({ length: totalCols }, (_, idx) => r[idx] ?? ""),
  );

  return {
    headers: normalizedHeaders,
    rows: normalizedBody,
    totalCols,
    truncated,
  };
}

function detectDelimiter(sample: string): string {
  const firstLine = sample.split(/\r?\n/, 1)[0] ?? "";
  let commas = 0;
  let tabs = 0;
  let semis = 0;
  let inQuotes = false;
  for (let i = 0; i < firstLine.length; i += 1) {
    const ch = firstLine[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (!inQuotes) {
      if (ch === ",") commas += 1;
      else if (ch === "\t") tabs += 1;
      else if (ch === ";") semis += 1;
    }
  }
  if (tabs > commas && tabs >= semis) return "\t";
  if (semis > commas && commas === 0) return ";";
  return ",";
}
