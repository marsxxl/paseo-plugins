/**
 * Pure, DOM-free content-aware column width balancer for Markdown tables.
 *
 * Solves Chromium `table-layout: auto` column starvation on CJK + mixed-prose tables
 * (where Chinese text has 1-char `min-content` while dense columns with long prose /
 * inline code steal 75-85% of the table width).
 *
 * Uses sublinear visual-weight scaling (`L^0.55`), content-aware floors/caps, and
 * exact water-filling allocation so:
 * - Multi-sentence prose columns never get crushed into 2-char vertical towers.
 * - Compact index/badge columns (`#`, `状态`, `P0`) stay tight instead of bloating.
 * - Multi-column wide tables can scroll smoothly when their host wrapper scrolls.
 */

export const MAX_BALANCED_TABLE_COLS = 12;
export const MAX_SAMPLED_TABLE_ROWS = 48;
export const TS_TABLE_LAYOUT_ATTR = "data-ts-table-layout";

export interface TableBalanceInput {
  /** Header row cell texts (empty array if no explicit header row). */
  readonly headerCells: readonly string[];
  /** Body row cell texts (sampled up to MAX_SAMPLED_TABLE_ROWS). */
  readonly bodyRows: readonly (readonly string[])[];
  /** Available horizontal width in px (0 or undefined falls back to 760px). */
  readonly availableWidthPx?: number;
  /** Whether a direct wrapper inside the Markdown block supports horizontal scrolling. */
  readonly canScrollX?: boolean;
  /** Base table font size in px (defaults to 14). */
  readonly baseFontSizePx?: number;
}

export interface TableBalanceResult {
  readonly mode: "balanced" | "scroll";
  /** Column width strings for `--ts-c1..N` (e.g. `"19.40%"` or `"148px"`). */
  readonly colWidths: readonly string[];
  /** Total pixel width for `--ts-table-w` when `mode === "scroll"`. */
  readonly tableWidthPx?: number;
}

interface CellTextMetrics {
  readonly totalUnits: number;
  readonly maxLineUnits: number;
  readonly longestWordUnits: number;
}

function isWideCodePoint(code: number): boolean {
  return (
    (code >= 0x1100 && code <= 0x115f) || // Hangul Jamo
    (code >= 0x2e80 && code <= 0x303e) || // CJK radicals, symbols & punctuation
    (code >= 0x3040 && code <= 0xa4cf) || // Hiragana, Katakana, Bopomofo, CJK Unified
    (code >= 0xac00 && code <= 0xd7a3) || // Hangul syllables
    (code >= 0xf900 && code <= 0xfaff) || // CJK compatibility ideographs
    (code >= 0xfe10 && code <= 0xfe6f) || // CJK compatibility forms
    (code >= 0xff01 && code <= 0xff60) || // Fullwidth forms
    (code >= 0xffe0 && code <= 0xffe6) ||
    (code >= 0x1f300 && code <= 0x1faff) || // Emoji
    (code >= 0x20000 && code <= 0x3ffff) // CJK Extension B+
  );
}

function isAsciiWordBreakChar(code: number): boolean {
  // Space, tab, newline, slash, backslash, pipe, comma, semicolon, brackets/parens, colon
  return (
    code <= 0x20 ||
    code === 0x2f || // /
    code === 0x5c || // \
    code === 0x7c || // |
    code === 0x2c || // ,
    code === 0x3b || // ;
    code === 0x28 || // (
    code === 0x29 || // )
    code === 0x5b || // [
    code === 0x5d || // ]
    code === 0x7b || // {
    code === 0x7d // }
  );
}

/** Measure visual width units (ASCII ≈ 1.0, CJK/fullwidth ≈ 1.85) with line-break awareness. */
export function measureCellTextMetrics(raw: string): CellTextMetrics {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { totalUnits: 0, maxLineUnits: 0, longestWordUnits: 0 };
  }

  let totalUnits = 0;
  let lineUnits = 0;
  let maxLineUnits = 0;
  let curWordUnits = 0;
  let longestWordUnits = 0;
  let prevWasSpace = false;

  // Cap per-cell scan so huge pasted blobs inside a cell stay O(1).
  const limit = Math.min(trimmed.length, 1200);
  for (let i = 0; i < limit; i += 1) {
    const code = trimmed.codePointAt(i) ?? 0;
    if (code > 0xffff) i += 1;

    if (code === 0x0a || code === 0x0d) {
      if (lineUnits > maxLineUnits) maxLineUnits = lineUnits;
      if (curWordUnits > longestWordUnits) longestWordUnits = curWordUnits;
      lineUnits = 0;
      curWordUnits = 0;
      prevWasSpace = true;
      continue;
    }

    if (code <= 0x20) {
      if (!prevWasSpace && lineUnits > 0) {
        totalUnits += 0.5;
        lineUnits += 0.5;
      }
      if (curWordUnits > longestWordUnits) longestWordUnits = curWordUnits;
      curWordUnits = 0;
      prevWasSpace = true;
      continue;
    }

    prevWasSpace = false;
    if (isWideCodePoint(code)) {
      totalUnits += 1.85;
      lineUnits += 1.85;
      if (curWordUnits > longestWordUnits) longestWordUnits = curWordUnits;
      curWordUnits = 0;
    } else {
      const unit = code >= 0x41 && code <= 0x5a ? 1.08 : 0.96;
      totalUnits += unit;
      lineUnits += unit;
      if (isAsciiWordBreakChar(code)) {
        if (curWordUnits > longestWordUnits) longestWordUnits = curWordUnits;
        curWordUnits = 0;
      } else {
        curWordUnits += unit;
      }
    }
  }

  if (lineUnits > maxLineUnits) maxLineUnits = lineUnits;
  if (curWordUnits > longestWordUnits) longestWordUnits = curWordUnits;
  return { totalUnits, maxLineUnits, longestWordUnits };
}

function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0;
  if (sorted.length === 1) return sorted[0]!;
  const pos = Math.max(0, Math.min(sorted.length - 1, (sorted.length - 1) * p));
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo]!;
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (pos - lo);
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/**
 * Water-filling proportional allocation subject to per-column `[minPx, maxPx]` bounds.
 * Converges in at most `weights.length` iterations and guarantees exact sum = `targetWidth`.
 */
function allocateBoundedWidths(
  weights: readonly number[],
  minPx: readonly number[],
  maxPx: readonly number[],
  targetWidth: number,
): number[] {
  const n = weights.length;
  const result = new Array<number>(n).fill(0);
  const locked = new Array<boolean>(n).fill(false);

  // Ensure feasibility: sum(minPx) <= targetWidth <= sum(maxPx)
  const effMin = minPx.slice();
  const effMax = maxPx.slice();
  let sumMin = 0;
  for (let i = 0; i < n; i += 1) sumMin += effMin[i]!;
  if (sumMin > targetWidth && sumMin > 0) {
    const scale = targetWidth / sumMin;
    for (let i = 0; i < n; i += 1) {
      effMin[i] = effMin[i]! * scale;
      if (effMax[i]! < effMin[i]!) effMax[i] = effMin[i]!;
    }
  }

  let sumMax = 0;
  for (let i = 0; i < n; i += 1) sumMax += effMax[i]!;
  if (sumMax < targetWidth) {
    for (let i = 0; i < n; i += 1) effMax[i] = targetWidth;
  }

  for (let iter = 0; iter < n + 1; iter += 1) {
    let lockedSum = 0;
    let freeWeight = 0;
    let unlockedCount = 0;
    for (let i = 0; i < n; i += 1) {
      if (locked[i]) {
        lockedSum += result[i]!;
      } else {
        freeWeight += weights[i]!;
        unlockedCount += 1;
      }
    }
    if (unlockedCount === 0) break;

    const remaining = Math.max(0, targetWidth - lockedSum);
    let violated = false;
    for (let i = 0; i < n; i += 1) {
      if (locked[i]) continue;
      const share =
        freeWeight > 0 ? remaining * (weights[i]! / freeWeight) : remaining / unlockedCount;
      if (share < effMin[i]! - 0.01) {
        result[i] = effMin[i]!;
        locked[i] = true;
        violated = true;
      } else if (share > effMax[i]! + 0.01) {
        result[i] = effMax[i]!;
        locked[i] = true;
        violated = true;
      } else {
        result[i] = share;
      }
    }
    if (!violated) break;
  }

  return result;
}

/**
 * Compute balanced column widths for a Markdown table.
 * Returns `null` if the table has < 2 or > MAX_BALANCED_TABLE_COLS columns or no content.
 */
export function computeBalancedTableLayout(
  input: TableBalanceInput,
): TableBalanceResult | null {
  const { headerCells, bodyRows } = input;
  let colCount = headerCells.length;
  const sampledRowCount = Math.min(bodyRows.length, MAX_SAMPLED_TABLE_ROWS);
  for (let r = 0; r < sampledRowCount; r += 1) {
    const rowLen = bodyRows[r]?.length ?? 0;
    if (rowLen > colCount) colCount = rowLen;
  }
  if (colCount < 2 || colCount > MAX_BALANCED_TABLE_COLS) {
    return null;
  }

  const baseFontSize =
    typeof input.baseFontSizePx === "number" &&
    Number.isFinite(input.baseFontSizePx) &&
    input.baseFontSizePx >= 10 &&
    input.baseFontSizePx <= 28
      ? input.baseFontSizePx
      : 14;
  const availableWidth =
    typeof input.availableWidthPx === "number" &&
    Number.isFinite(input.availableWidthPx) &&
    input.availableWidthPx >= 240
      ? input.availableWidthPx
      : 760;

  const unitPx = baseFontSize * 0.56;
  const cellPadPx = 28; // Horizontal cell padding + border allowance

  const weights: number[] = [];
  const minPx: number[] = [];
  const maxPx: number[] = [];
  const naturalFitPx: number[] = [];
  let hasAnyContent = false;

  for (let c = 0; c < colCount; c += 1) {
    const headerMetrics = measureCellTextMetrics(headerCells[c] ?? "");
    if (headerMetrics.totalUnits > 0) hasAnyContent = true;

    const effectiveSamples: number[] = [];
    let maxCellLineUnits = headerMetrics.maxLineUnits;
    let longestWord = headerMetrics.longestWordUnits;

    for (let r = 0; r < sampledRowCount; r += 1) {
      const cellText = bodyRows[r]?.[c] ?? "";
      const m = measureCellTextMetrics(cellText);
      if (m.totalUnits > 0) hasAnyContent = true;
      // Blend total cell volume with longest explicit line so `<br>`-stacked lists
      // get generous width without starving sibling columns.
      const effective = 0.65 * m.totalUnits + 0.35 * m.maxLineUnits;
      effectiveSamples.push(effective);
      if (m.maxLineUnits > maxCellLineUnits) maxCellLineUnits = m.maxLineUnits;
      if (m.longestWordUnits > longestWord) longestWord = m.longestWordUnits;
    }

    effectiveSamples.sort((a, b) => a - b);
    const bodyP50 = percentile(effectiveSamples, 0.5);
    const bodyP90 = percentile(effectiveSamples, 0.9);
    const bodyScore =
      effectiveSamples.length > 0 ? 0.35 * bodyP50 + 0.65 * bodyP90 : headerMetrics.totalUnits;
    const colScore = Math.max(bodyScore, headerMetrics.totalUnits * 0.95, 2);

    // Sublinear exponent (0.55) sits near the theoretical minimum-height optimum (0.5..0.67)
    // while preventing a 300-char column from crushing a 50-char CJK column.
    weights.push(Math.pow(colScore, 0.55));

    const fitPx = Math.ceil(maxCellLineUnits * unitPx + cellPadPx + 4);
    naturalFitPx.push(Math.max(46, fitPx));

    // Keep short words & headers intact without letting 60-char URLs hijack column min-width.
    const wordFloorPx = Math.min(longestWord, 15) * unitPx + cellPadPx;
    const headerFloorPx = Math.min(headerMetrics.maxLineUnits, 14) * unitPx + cellPadPx;

    // Guarantee real prose columns a comfortable minimum measure (~8-10 CJK chars/line on 2-4 cols).
    let proseFloorPx = 0;
    if (colScore >= 24) {
      const colShareCap =
        colCount <= 3
          ? Math.round(availableWidth * 0.2)
          : Math.round(availableWidth / (colCount + 0.9));
      proseFloorPx = clamp(colShareCap, 108, 164);
    } else if (colScore >= 12) {
      proseFloorPx = clamp(Math.round(availableWidth / (colCount + 1.8)), 84, 126);
    }

    const colMin = Math.min(
      Math.max(46, fitPx),
      Math.max(46, wordFloorPx, headerFloorPx * 0.78, proseFloorPx),
    );
    minPx.push(colMin);

    // Compact badge/index columns (`#`, `状态`, `P0`) stay tight around their natural fit
    // so leftover width flows to columns that actually wrap.
    if (fitPx <= availableWidth * 0.26) {
      maxPx.push(Math.max(colMin, Math.ceil(fitPx * 1.18)));
    } else if (colCount >= 3) {
      maxPx.push(Math.max(colMin, Math.round(availableWidth * 0.68)));
    } else {
      maxPx.push(Math.max(colMin, Math.round(availableWidth * 0.82)));
    }
  }

  if (!hasAnyContent) return null;

  // Wide multi-column tables: if sum of readable minimums exceeds available width AND a
  // horizontal scroll wrapper exists, switch to crisp fixed-pixel horizontal scroll mode.
  let sumMin = 0;
  let sumNatural = 0;
  for (let c = 0; c < colCount; c += 1) {
    sumMin += minPx[c]!;
    sumNatural += naturalFitPx[c]!;
  }

  if (input.canScrollX && colCount >= 4 && sumMin > availableWidth * 1.04) {
    const scrollTarget = Math.round(
      Math.min(sumNatural, Math.max(sumMin * 1.08, colCount * 150)),
    );
    const scrollMax = naturalFitPx.map((fit, idx) => Math.max(minPx[idx]!, fit));
    const pxWidths = allocateBoundedWidths(weights, minPx, scrollMax, scrollTarget);
    const rounded = pxWidths.map((w) => Math.max(44, Math.round(w)));
    const totalPx = rounded.reduce((acc, v) => acc + v, 0);
    return {
      mode: "scroll",
      colWidths: rounded.map((px) => `${px}px`),
      tableWidthPx: totalPx,
    };
  }

  // Standard responsive balanced mode: percentage widths summing to exactly 100.00%.
  const pxWidths = allocateBoundedWidths(weights, minPx, maxPx, availableWidth);
  const totalPx = pxWidths.reduce((acc, v) => acc + v, 0) || availableWidth;
  const pcts = pxWidths.map((w) => Math.round((w / totalPx) * 10000) / 100);
  // Adjust the widest column slightly so percentage sum equals 100.00% exactly.
  const pctSum = pcts.reduce((acc, v) => acc + v, 0);
  const diff = Math.round((100 - pctSum) * 100) / 100;
  if (Math.abs(diff) > 0 && pcts.length > 0) {
    let widestIdx = 0;
    for (let i = 1; i < pcts.length; i += 1) {
      if (pcts[i]! > pcts[widestIdx]!) widestIdx = i;
    }
    pcts[widestIdx] = Math.round((pcts[widestIdx]! + diff) * 100) / 100;
  }

  return {
    mode: "balanced",
    colWidths: pcts.map((p) => `${p.toFixed(2)}%`),
  };
}
