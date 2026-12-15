import type { PluginWorkspacePanelProps } from "@getpaseo/plugin/client";
import {
  DocumentFrame,
  Icon,
  Loading,
  Markdown,
  ScrollView,
  TextInput,
} from "@getpaseo/plugin/client/ui";
import { Fragment, memo, useDeferredValue, useEffect, useId, useMemo, useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import type { DirectoryEntry, InspectAndReadOutput } from "../shared/contracts";
import { describeFileType, formatFileSize } from "../shared/file-types";
import { parseCsvContent } from "./csv-parser";
import {
  getPreviewSlotPrefix,
  useDockSnapshot,
  type FileDockStore,
  type PreviewTab,
  type PreviewViewMode,
} from "./dock-store";
import type { DockStrings } from "./i18n";
import {
  getCheckerboardStageStyle,
  getOpticalCardStyle,
  getOpticalPillShadow,
  webStyle,
} from "./optical-ui";
import { createSyntaxPalette, tokenizeLine, type SyntaxPalette, type SyntaxToken } from "./syntax-highlight";
import { mountEmbeddedPreviewInSlot } from "./web";

const MAX_CODE_LINES = 8000;
const CODE_PAGE_THRESHOLD = 300;
const CODE_PAGE_SIZE = 250;
const MAX_RENDER_LINE_CHARS = 4000;
const CSV_PAGE_SIZE = 100;

function parseOpaqueColorLuminance(color: string | undefined): number | null {
  if (!color) return null;
  const raw = color.trim().toLowerCase();
  if (!raw || raw === "transparent" || raw === "none") return null;

  if (raw.startsWith("#")) {
    const clean = raw.slice(1);
    let r: number;
    let g: number;
    let b: number;
    let alpha = 1;
    if (clean.length === 3 || clean.length === 4) {
      r = Number.parseInt(`${clean[0]}${clean[0]}`, 16);
      g = Number.parseInt(`${clean[1]}${clean[1]}`, 16);
      b = Number.parseInt(`${clean[2]}${clean[2]}`, 16);
      if (clean.length === 4) {
        alpha = Number.parseInt(`${clean[3]}${clean[3]}`, 16) / 255;
      }
    } else if (clean.length === 6 || clean.length === 8) {
      r = Number.parseInt(clean.slice(0, 2), 16);
      g = Number.parseInt(clean.slice(2, 4), 16);
      b = Number.parseInt(clean.slice(4, 6), 16);
      if (clean.length === 8) {
        alpha = Number.parseInt(clean.slice(6, 8), 16) / 255;
      }
    } else {
      return null;
    }
    if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b) || !Number.isFinite(alpha) || alpha <= 0.01) {
      return null;
    }
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  }

  const rgbMatch = raw.match(
    /^rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/,
  );
  if (rgbMatch) {
    const r = Number.parseFloat(rgbMatch[1]);
    const g = Number.parseFloat(rgbMatch[2]);
    const b = Number.parseFloat(rgbMatch[3]);
    let alpha = 1;
    if (rgbMatch[4] !== undefined) {
      alpha = rgbMatch[4].endsWith("%")
        ? Number.parseFloat(rgbMatch[4]) / 100
        : Number.parseFloat(rgbMatch[4]);
    }
    if (
      !Number.isFinite(r) ||
      !Number.isFinite(g) ||
      !Number.isFinite(b) ||
      !Number.isFinite(alpha) ||
      alpha <= 0.01
    ) {
      return null;
    }
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  }

  return null;
}

function isDarkThemeSurface(theme: PluginWorkspacePanelProps["theme"]): boolean {
  const s0 = parseOpaqueColorLuminance(theme.colors.surface0);
  if (s0 !== null) return s0 < 0.5;
  const s1 = parseOpaqueColorLuminance(theme.colors.surface1);
  if (s1 !== null) return s1 < 0.5;
  const fg = parseOpaqueColorLuminance(theme.colors.foreground);
  if (fg !== null) return fg >= 0.5;
  return false;
}

function withCacheBustParam(url: string, reloadNonce?: number): string {
  if (!reloadNonce || reloadNonce <= 0) return url;
  if (/^(?:data|blob):/i.test(url)) return url;
  const hashIdx = url.indexOf("#");
  const base = hashIdx >= 0 ? url.slice(0, hashIdx) : url;
  const hash = hashIdx >= 0 ? url.slice(hashIdx) : "";
  const cleaned = base.replace(/([?&])_pfd_v=\d+&?/g, "$1").replace(/[?&]$/, "");
  const sep = cleaned.includes("?") ? "&" : "?";
  return `${cleaned}${sep}_pfd_v=${reloadNonce}${hash}`;
}

function splitBreadcrumbSegments(absPath: string): Array<{ label: string; fullPath: string }> {
  const normalized = absPath.replace(/\\/g, "/");
  if (normalized === "/") {
    return [{ label: "/", fullPath: "/" }];
  }
  const isUnixRoot = normalized.startsWith("/");
  const parts = normalized.split("/").filter(Boolean);
  const out: Array<{ label: string; fullPath: string }> = [];
  let acc = "";
  for (let i = 0; i < parts.length; i += 1) {
    const part = parts[i];
    if (i === 0 && !isUnixRoot && /^[A-Za-z]:$/.test(part)) {
      acc = `${part}/`;
    } else if (isUnixRoot) {
      acc = `${acc}/${part}`;
    } else if (!acc) {
      acc = part;
    } else {
      acc = acc.endsWith("/") ? `${acc}${part}` : `${acc}/${part}`;
    }
    out.push({ label: part, fullPath: acc });
  }
  return out;
}

function EmbeddedMediaHost({
  slotId,
  url,
  kind,
  altText,
  reloadNonce,
}: {
  slotId: string;
  url: string;
  kind: "html" | "pdf" | "video" | "audio" | "image";
  altText?: string;
  reloadNonce?: number;
}) {
  const instanceId = useId().replace(/[^a-zA-Z0-9_-]/g, "_");
  const uniqueSlotId = `${slotId}-${instanceId}`;
  const effectiveUrl = useMemo(() => withCacheBustParam(url, reloadNonce), [url, reloadNonce]);

  useEffect(() => {
    if (Platform.OS !== "web") return;
    return mountEmbeddedPreviewInSlot(uniqueSlotId, effectiveUrl, kind, altText);
  }, [uniqueSlotId, effectiveUrl, kind, altText, reloadNonce]);

  if (Platform.OS === "web") {
    return <View testID={uniqueSlotId} style={{ flex: 1, width: "100%", height: "100%" }} />;
  }
  return <DocumentFrame key={`${effectiveUrl}:${reloadNonce ?? 0}`} url={effectiveUrl} testID={uniqueSlotId} />;
}

function PaginationBar({
  rangeLabel,
  page,
  totalPages,
  theme,
  strings,
  extraAction,
  onPrev,
  onNext,
  borderPosition,
}: {
  rangeLabel: string;
  page: number;
  totalPages: number;
  theme: PluginWorkspacePanelProps["theme"];
  strings: DockStrings;
  extraAction?: { label: string; onPress: () => void } | null;
  onPrev: () => void;
  onNext: () => void;
  borderPosition: "bottom" | "top";
}) {
  const canPrev = page > 0;
  const canNext = page < totalPages - 1;
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 8,
        paddingHorizontal: 12,
        paddingVertical: 6,
        backgroundColor: theme.colors.surface1,
        ...(borderPosition === "bottom"
          ? { borderBottomWidth: 1, borderBottomColor: theme.colors.border }
          : { borderTopWidth: 1, borderTopColor: theme.colors.border }),
      }}
    >
      <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11.5 }}>{rangeLabel}</Text>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        {extraAction ? (
          <Pressable
            accessibilityRole="button"
            onPress={extraAction.onPress}
            style={{
              paddingHorizontal: 7,
              paddingVertical: 3,
              borderRadius: 5,
              borderWidth: 1,
              borderColor: theme.colors.accent,
              backgroundColor: theme.colors.surface0,
            }}
          >
            <Text style={{ color: theme.colors.accent, fontSize: 11, fontWeight: "600" }}>
              {extraAction.label}
            </Text>
          </Pressable>
        ) : null}
        <Pressable
          accessibilityRole="button"
          disabled={!canPrev}
          onPress={onPrev}
          style={{
            paddingHorizontal: 8,
            paddingVertical: 3,
            borderRadius: 5,
            borderWidth: 1,
            borderColor: theme.colors.border,
            backgroundColor: theme.colors.surface0,
            opacity: canPrev ? 1 : 0.4,
          }}
        >
          <Text style={{ color: theme.colors.foreground, fontSize: 11.5 }}>{strings.pagePrev}</Text>
        </Pressable>
        <Text
          style={{
            color: theme.colors.foregroundMuted,
            fontSize: 11.5,
            fontFamily: "monospace",
            minWidth: 42,
            textAlign: "center",
          }}
        >
          {page + 1}/{totalPages}
        </Text>
        <Pressable
          accessibilityRole="button"
          disabled={!canNext}
          onPress={onNext}
          style={{
            paddingHorizontal: 8,
            paddingVertical: 3,
            borderRadius: 5,
            borderWidth: 1,
            borderColor: theme.colors.border,
            backgroundColor: theme.colors.surface0,
            opacity: canNext ? 1 : 0.4,
          }}
        >
          <Text style={{ color: theme.colors.foreground, fontSize: 11.5 }}>{strings.pageNext}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const CodeLineRow = memo(function CodeLineRow({
  lineNum,
  tokens,
  gutterWidth,
  isHighlighted,
  isDark,
  palette,
  accentColor,
  mutedColor,
  foregroundColor,
}: {
  lineNum: number;
  tokens: readonly SyntaxToken[];
  gutterWidth: number;
  isHighlighted: boolean;
  isDark: boolean;
  palette: SyntaxPalette;
  accentColor: string;
  mutedColor: string;
  foregroundColor: string;
}) {
  return (
    <View
      style={{
        flexDirection: "row",
        paddingHorizontal: 8,
        paddingVertical: 1,
        backgroundColor: isHighlighted
          ? isDark
            ? "rgba(59, 130, 246, 0.18)"
            : "rgba(59, 130, 246, 0.12)"
          : "transparent",
      }}
    >
      <Text
        style={{
          width: gutterWidth,
          textAlign: "right",
          paddingRight: 12,
          color: isHighlighted ? accentColor : mutedColor,
          fontFamily: "monospace",
          fontSize: 12,
          lineHeight: 19,
          opacity: isHighlighted ? 1 : 0.65,
        }}
      >
        {lineNum}
      </Text>
      <Text
        selectable
        style={{
          fontFamily: "monospace",
          fontSize: 12.5,
          lineHeight: 19,
          color: foregroundColor,
        }}
      >
        {tokens.length === 0
          ? " "
          : tokens.length === 1 && tokens[0].kind === "plain"
            ? tokens[0].text
            : tokens.map((tok, tIdx) => (
                <Text key={tIdx} style={{ color: palette[tok.kind] }}>
                  {tok.text}
                </Text>
              ))}
      </Text>
    </View>
  );
});

export function CodeViewer({
  text,
  language,
  lineStart,
  lineEnd,
  truncated,
  theme,
  strings,
}: {
  text: string;
  language: string;
  lineStart?: number;
  lineEnd?: number;
  truncated: boolean;
  theme: PluginWorkspacePanelProps["theme"];
  strings: DockStrings;
}) {
  const isDark = isDarkThemeSurface(theme);
  const palette = useMemo(
    () => createSyntaxPalette(isDark, theme.colors.foreground, theme.colors.foregroundMuted),
    [isDark, theme.colors.foreground, theme.colors.foregroundMuted],
  );
  const { lines, lineTruncated } = useMemo(() => {
    const raw = text.includes("\r") ? text.replace(/\r\n?/g, "\n").split("\n") : text.split("\n");
    return {
      lines: raw.length > MAX_CODE_LINES ? raw.slice(0, MAX_CODE_LINES) : raw,
      lineTruncated: raw.length > MAX_CODE_LINES,
    };
  }, [text]);

  const isTruncated = truncated || lineTruncated;
  const isPaginated = lines.length > CODE_PAGE_THRESHOLD;
  const totalPages = isPaginated ? Math.ceil(lines.length / CODE_PAGE_SIZE) : 1;

  const rawStart = lineStart ?? -1;
  const rawEnd = lineEnd ?? rawStart;
  const targetStart = rawStart > 0 && rawEnd > 0 ? Math.min(rawStart, rawEnd) : rawStart;
  const targetEnd = rawStart > 0 && rawEnd > 0 ? Math.max(rawStart, rawEnd) : rawEnd;

  const targetPage =
    isPaginated && targetStart > 0
      ? Math.min(totalPages - 1, Math.max(0, Math.floor((targetStart - 1) / CODE_PAGE_SIZE)))
      : 0;

  const [page, setPage] = useState(targetPage);
  useEffect(() => {
    setPage(targetPage);
  }, [text, targetPage]);

  const safePage = Math.min(page, Math.max(0, totalPages - 1));
  const pageStartIdx = isPaginated ? safePage * CODE_PAGE_SIZE : 0;
  const pageEndIdx = isPaginated ? Math.min(lines.length, pageStartIdx + CODE_PAGE_SIZE) : lines.length;

  // Tokenize ONLY the currently visible page slice to prevent main-thread freezes on large files.
  const visibleTokenizedLines = useMemo(() => {
    const slice = lines.slice(pageStartIdx, pageEndIdx);
    return slice.map((line) => {
      if (line.length > MAX_RENDER_LINE_CHARS) {
        const omitted = line.length - MAX_RENDER_LINE_CHARS;
        return [
          {
            kind: "plain" as const,
            text: `${line.slice(0, MAX_RENDER_LINE_CHARS)}${strings.lineCharsTruncated(omitted)}`,
          },
        ];
      }
      return tokenizeLine(line, language);
    });
  }, [lines, pageStartIdx, pageEndIdx, language, strings]);

  const gutterWidth = Math.max(34, String(pageEndIdx).length * 9 + 14);
  const jumpAction =
    isPaginated && targetStart > 0 && targetPage !== safePage
      ? { label: strings.jumpToLine(targetStart), onPress: () => setPage(targetPage) }
      : null;

  return (
    <View style={{ flex: 1 }}>
      {isTruncated ? (
        <View
          style={{
            paddingHorizontal: 12,
            paddingVertical: 7,
            backgroundColor: theme.colors.surface2,
            borderBottomWidth: 1,
            borderBottomColor: theme.colors.border,
          }}
        >
          <Text style={{ color: theme.colors.statusWarning, fontSize: 12 }}>
            {strings.truncatedBanner}
          </Text>
        </View>
      ) : null}
      {isPaginated ? (
        <PaginationBar
          rangeLabel={strings.codeLineRange(pageStartIdx + 1, pageEndIdx, lines.length)}
          page={safePage}
          totalPages={totalPages}
          theme={theme}
          strings={strings}
          extraAction={jumpAction}
          onPrev={() => setPage((p) => Math.max(0, p - 1))}
          onNext={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
          borderPosition="bottom"
        />
      ) : null}
      <ScrollView style={{ flex: 1 }}>
        <ScrollView horizontal contentContainerStyle={{ minWidth: "100%" }}>
          <View style={{ paddingVertical: 10, paddingRight: 16, minWidth: "100%" }}>
            {visibleTokenizedLines.map((tokens, idx) => {
              const lineNum = pageStartIdx + idx + 1;
              const isHighlighted =
                targetStart > 0 && lineNum >= targetStart && lineNum <= targetEnd;
              return (
                <CodeLineRow
                  key={lineNum}
                  lineNum={lineNum}
                  tokens={tokens}
                  gutterWidth={gutterWidth}
                  isHighlighted={isHighlighted}
                  isDark={isDark}
                  palette={palette}
                  accentColor={theme.colors.accent}
                  mutedColor={theme.colors.foregroundMuted}
                  foregroundColor={theme.colors.foreground}
                />
              );
            })}
          </View>
        </ScrollView>
      </ScrollView>
      {isPaginated ? (
        <PaginationBar
          rangeLabel={strings.codeLineRange(pageStartIdx + 1, pageEndIdx, lines.length)}
          page={safePage}
          totalPages={totalPages}
          theme={theme}
          strings={strings}
          extraAction={jumpAction}
          onPrev={() => setPage((p) => Math.max(0, p - 1))}
          onNext={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
          borderPosition="top"
        />
      ) : null}
    </View>
  );
}

const CsvBodyRow = memo(function CsvBodyRow({
  rowNumber,
  row,
  colWidths,
  striped,
  surface0,
  surface1,
  borderColor,
  mutedColor,
  foregroundColor,
}: {
  rowNumber: number;
  row: readonly string[];
  colWidths: readonly number[];
  striped: boolean;
  surface0: string;
  surface1: string;
  borderColor: string;
  mutedColor: string;
  foregroundColor: string;
}) {
  return (
    <View
      style={{
        flexDirection: "row",
        backgroundColor: striped ? surface1 : surface0,
        borderBottomWidth: 1,
        borderBottomColor: borderColor,
      }}
    >
      <View style={{ width: 44, paddingVertical: 6, paddingHorizontal: 8 }}>
        <Text
          style={{
            color: mutedColor,
            fontSize: 11,
            fontFamily: "monospace",
            textAlign: "right",
          }}
        >
          {rowNumber}
        </Text>
      </View>
      {row.map((cell, colIdx) => (
        <View
          key={colIdx}
          style={{
            width: colWidths[colIdx],
            paddingVertical: 6,
            paddingHorizontal: 10,
            borderLeftWidth: 1,
            borderLeftColor: borderColor,
          }}
        >
          <Text
            selectable
            numberOfLines={2}
            style={{
              color: foregroundColor,
              fontSize: 12,
            }}
          >
            {cell}
          </Text>
        </View>
      ))}
    </View>
  );
});

export function CsvTableViewer({
  text,
  isTsv,
  theme,
  strings,
}: {
  text: string;
  isTsv: boolean;
  theme: PluginWorkspacePanelProps["theme"];
  strings: DockStrings;
}) {
  const [filter, setFilter] = useState("");
  const deferredFilter = useDeferredValue(filter);
  const [page, setPage] = useState(0);

  const parsed = useMemo(() => parseCsvContent(text, isTsv), [text, isTsv]);
  const filteredRows = useMemo(() => {
    const q = deferredFilter.trim().toLowerCase();
    if (!q) return parsed.rows;
    return parsed.rows.filter((row) => row.some((cell) => cell.toLowerCase().includes(q)));
  }, [parsed.rows, deferredFilter]);

  useEffect(() => {
    setPage(0);
  }, [text, deferredFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / CSV_PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const pageStartIdx = safePage * CSV_PAGE_SIZE;
  const pageEndIdx = Math.min(filteredRows.length, pageStartIdx + CSV_PAGE_SIZE);
  const visibleRows = useMemo(
    () => filteredRows.slice(pageStartIdx, pageEndIdx),
    [filteredRows, pageStartIdx, pageEndIdx],
  );

  const colWidths = useMemo(() => {
    return parsed.headers.map((header, colIdx) => {
      let maxLen = header.length;
      const sampleCount = Math.min(parsed.rows.length, 40);
      for (let r = 0; r < sampleCount; r += 1) {
        const len = (parsed.rows[r]?.[colIdx] ?? "").length;
        if (len > maxLen) maxLen = len;
      }
      return Math.max(88, Math.min(280, maxLen * 8 + 24));
    });
  }, [parsed.headers, parsed.rows]);

  const isPaginated = filteredRows.length > CSV_PAGE_SIZE;

  return (
    <View style={{ flex: 1 }}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          paddingHorizontal: 12,
          paddingVertical: 8,
          borderBottomWidth: 1,
          borderBottomColor: theme.colors.border,
          backgroundColor: theme.colors.surface1,
        }}
      >
        <Icon name="Search" size={14} color={theme.colors.foregroundMuted} />
        <TextInput
          value={filter}
          onChangeText={setFilter}
          placeholder={strings.csvFilterPlaceholder}
          placeholderTextColor={theme.colors.foregroundMuted}
          style={{
            flex: 1,
            color: theme.colors.foreground,
            fontSize: 12.5,
            paddingVertical: 2,
          }}
        />
        <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11.5 }}>
          {strings.csvStats(filteredRows.length, parsed.totalCols, parsed.truncated)}
        </Text>
      </View>

      {parsed.truncated ? (
        <View
          style={{
            paddingHorizontal: 12,
            paddingVertical: 6,
            backgroundColor: theme.colors.surface2,
            borderBottomWidth: 1,
            borderBottomColor: theme.colors.border,
          }}
        >
          <Text style={{ color: theme.colors.statusWarning, fontSize: 11.5 }}>
            {strings.truncatedBanner}
          </Text>
        </View>
      ) : null}

      {isPaginated ? (
        <PaginationBar
          rangeLabel={strings.csvRowRange(pageStartIdx + 1, pageEndIdx, filteredRows.length)}
          page={safePage}
          totalPages={totalPages}
          theme={theme}
          strings={strings}
          onPrev={() => setPage((p) => Math.max(0, p - 1))}
          onNext={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
          borderPosition="bottom"
        />
      ) : null}

      <ScrollView style={{ flex: 1 }}>
        <ScrollView horizontal contentContainerStyle={{ minWidth: "100%" }}>
          <View style={{ minWidth: "100%" }}>
            {/* Header Row */}
            <View
              style={{
                flexDirection: "row",
                backgroundColor: theme.colors.surface2,
                borderBottomWidth: 1,
                borderBottomColor: theme.colors.border,
              }}
            >
              <View style={{ width: 44, paddingVertical: 7, paddingHorizontal: 8 }}>
                <Text
                  style={{
                    color: theme.colors.foregroundMuted,
                    fontSize: 11,
                    fontWeight: "600",
                    textAlign: "right",
                  }}
                >
                  #
                </Text>
              </View>
              {parsed.headers.map((header, idx) => (
                <View
                  key={idx}
                  style={{
                    width: colWidths[idx],
                    paddingVertical: 7,
                    paddingHorizontal: 10,
                    borderLeftWidth: 1,
                    borderLeftColor: theme.colors.border,
                  }}
                >
                  <Text
                    numberOfLines={1}
                    style={{
                      color: theme.colors.foreground,
                      fontSize: 12,
                      fontWeight: "600",
                    }}
                  >
                    {header}
                  </Text>
                </View>
              ))}
            </View>

            {/* Body Rows (bounded to CSV_PAGE_SIZE rows per page) */}
            {visibleRows.map((row, idx) => (
              <CsvBodyRow
                key={pageStartIdx + idx}
                rowNumber={pageStartIdx + idx + 1}
                row={row}
                colWidths={colWidths}
                striped={idx % 2 === 1}
                surface0={theme.colors.surface0}
                surface1={theme.colors.surface1}
                borderColor={theme.colors.border}
                mutedColor={theme.colors.foregroundMuted}
                foregroundColor={theme.colors.foreground}
              />
            ))}
          </View>
        </ScrollView>
      </ScrollView>

      {isPaginated ? (
        <PaginationBar
          rangeLabel={strings.csvRowRange(pageStartIdx + 1, pageEndIdx, filteredRows.length)}
          page={safePage}
          totalPages={totalPages}
          theme={theme}
          strings={strings}
          onPrev={() => setPage((p) => Math.max(0, p - 1))}
          onNext={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
          borderPosition="top"
        />
      ) : null}
    </View>
  );
}

function DirectoryViewer({
  entries,
  theme,
  strings,
  onOpenEntry,
  onRevealEntry,
  onAttachEntry,
}: {
  entries: readonly DirectoryEntry[];
  theme: PluginWorkspacePanelProps["theme"];
  strings: DockStrings;
  onOpenEntry(entry: DirectoryEntry): void;
  onRevealEntry(entry: DirectoryEntry): void;
  onAttachEntry(entry: DirectoryEntry): void;
}) {
  if (entries.length === 0) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24 }}>
        <Text style={{ color: theme.colors.foregroundMuted, fontSize: 13 }}>
          {strings.dirEmpty}
        </Text>
      </View>
    );
  }

  return (
    <ScrollView style={{ flex: 1 }}>
      <View style={{ padding: 10, gap: 4 }}>
        <Text
          style={{
            color: theme.colors.foregroundMuted,
            fontSize: 11.5,
            paddingHorizontal: 6,
            paddingBottom: 4,
          }}
        >
          {strings.dirItemsCount(entries.length)}
        </Text>
        {entries.map((entry) => {
          const desc = describeFileType(entry.extension, entry.isDirectory);
          return (
            <View
              key={entry.path}
              style={{
                flexDirection: "row",
                alignItems: "center",
                borderRadius: 8,
                borderWidth: 1,
                borderColor: theme.colors.border,
                backgroundColor: theme.colors.surface1,
                paddingHorizontal: 10,
                paddingVertical: 8,
                gap: 8,
              }}
            >
              <Pressable
                onPress={() => onOpenEntry(entry)}
                style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 8 }}
              >
                <Icon name={desc.iconName} size={15} color={desc.accent} />
                <Text
                  numberOfLines={1}
                  style={{ flex: 1, color: theme.colors.foreground, fontSize: 13 }}
                >
                  {entry.name}
                </Text>
                {!entry.isDirectory ? (
                  <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11.5 }}>
                    {formatFileSize(entry.size)}
                  </Text>
                ) : null}
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={strings.actionAttachChat}
                onPress={() => onAttachEntry(entry)}
                style={{ padding: 4, borderRadius: 6 }}
              >
                <Icon name="Paperclip" size={14} color={theme.colors.foregroundMuted} />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={strings.actionRevealFinder}
                onPress={() => onRevealEntry(entry)}
                style={{ padding: 4, borderRadius: 6 }}
              >
                <Icon name="FolderOpen" size={14} color={theme.colors.foregroundMuted} />
              </Pressable>
            </View>
          );
        })}
      </View>
    </ScrollView>
  );
}

function ToolbarButton({
  icon,
  label,
  compact,
  primary,
  theme,
  onPress,
}: {
  icon: string;
  label: string;
  compact: boolean;
  primary?: boolean;
  theme: PluginWorkspacePanelProps["theme"];
  onPress(): void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={[
        {
          flexDirection: "row",
          alignItems: "center",
          gap: 4.5,
          paddingHorizontal: compact ? 7 : 9.5,
          paddingVertical: 4.5,
          borderRadius: 7.5,
          borderWidth: primary ? 0 : 1,
          borderColor: primary ? theme.colors.accent : theme.colors.border,
          backgroundColor: primary ? theme.colors.accent : theme.colors.surface1,
        },
        primary
          ? webStyle({
              boxShadow: "0 1px 3px rgba(37, 99, 235, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.22)",
              cursor: "pointer",
            })
          : [getOpticalPillShadow(theme), webStyle({ cursor: "pointer" })],
      ]}
    >
      <Icon
        name={icon}
        size={13}
        color={primary ? theme.colors.accentForeground : theme.colors.foreground}
      />
      {!compact ? (
        <Text
          style={{
            fontSize: 12,
            fontWeight: primary ? "600" : "500",
            color: primary ? theme.colors.accentForeground : theme.colors.foreground,
          }}
        >
          {label}
        </Text>
      ) : null}
    </Pressable>
  );
}

function TabBody({
  tab,
  data,
  theme,
  strings,
  store,
  workspaceId,
}: {
  tab: PreviewTab;
  data: InspectAndReadOutput;
  theme: PluginWorkspacePanelProps["theme"];
  strings: DockStrings;
  store: FileDockStore;
  workspaceId: string;
}) {
  const desc = describeFileType(data.extension, data.isDirectory);
  const slotId = getPreviewSlotPrefix(tab.id);

  if (data.isDirectory) {
    return (
      <DirectoryViewer
        entries={data.entries ?? []}
        theme={theme}
        strings={strings}
        onOpenEntry={(entry) => {
          void store.openFilePreview(entry.path, { workspaceId });
        }}
        onRevealEntry={(entry) => {
          void store.revealInFinder(entry.path, { workspaceId });
        }}
        onAttachEntry={(entry) => {
          void store.addFileToComposer(entry.path, { workspaceId });
        }}
      />
    );
  }

  // HTML live render vs source
  if (desc.strategy === "html") {
    if (tab.viewMode === "preview" && data.previewUrl) {
      return (
        <EmbeddedMediaHost
          slotId={slotId}
          url={data.previewUrl}
          kind="html"
          altText={data.name}
          reloadNonce={tab.reloadNonce}
        />
      );
    }
    if (tab.viewMode === "source" && data.text === null && tab.loading) {
      return (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 10 }}>
          <Loading />
          <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12.5 }}>
            {strings.loadingFile}
          </Text>
        </View>
      );
    }
    if (data.text !== null) {
      return (
        <CodeViewer
          text={data.text}
          language="html"
          lineStart={tab.lineStart}
          lineEnd={tab.lineEnd}
          truncated={data.truncated}
          theme={theme}
          strings={strings}
        />
      );
    }
  }

  // CSV / TSV table vs source
  if (desc.strategy === "csv" && data.text !== null) {
    if (tab.viewMode === "preview") {
      return (
        <CsvTableViewer
          text={data.text}
          isTsv={data.extension === "tsv"}
          theme={theme}
          strings={strings}
        />
      );
    }
    return (
      <CodeViewer
        text={data.text}
        language="csv"
        lineStart={tab.lineStart}
        lineEnd={tab.lineEnd}
        truncated={data.truncated}
        theme={theme}
        strings={strings}
      />
    );
  }

  // Markdown rendered vs source
  if (desc.strategy === "markdown" && data.text !== null) {
    if (tab.viewMode === "preview") {
      return (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16 }}>
          <Markdown>{data.text}</Markdown>
        </ScrollView>
      );
    }
    return (
      <CodeViewer
        text={data.text}
        language="markdown"
        lineStart={tab.lineStart}
        lineEnd={tab.lineEnd}
        truncated={data.truncated}
        theme={theme}
        strings={strings}
      />
    );
  }

  // Images (SVG also supports source mode!)
  if (desc.strategy === "image") {
    if (data.extension === "svg" && tab.viewMode === "source") {
      if (data.text === null && tab.loading) {
        return (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 10 }}>
            <Loading />
            <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12.5 }}>
              {strings.loadingFile}
            </Text>
          </View>
        );
      }
      if (data.text !== null) {
        return (
          <CodeViewer
            text={data.text}
            language="html"
            lineStart={tab.lineStart}
            lineEnd={tab.lineEnd}
            truncated={data.truncated}
            theme={theme}
            strings={strings}
          />
        );
      }
    }
    if (data.previewUrl) {
      return (
        <View style={[{ flex: 1 }, getCheckerboardStageStyle(theme)]}>
          <EmbeddedMediaHost
            slotId={slotId}
            url={data.previewUrl}
            kind="image"
            altText={data.name}
            reloadNonce={tab.reloadNonce}
          />
        </View>
      );
    }
  }

  // PDF / Video / Audio
  if (
    (desc.strategy === "pdf" || desc.strategy === "video" || desc.strategy === "audio") &&
    data.previewUrl
  ) {
    return (
      <EmbeddedMediaHost
        slotId={slotId}
        url={data.previewUrl}
        kind={desc.strategy}
        altText={data.name}
        reloadNonce={tab.reloadNonce}
      />
    );
  }

  // Code / text
  if (data.text !== null) {
    return (
      <CodeViewer
        text={data.text}
        language={desc.language}
        lineStart={tab.lineStart}
        lineEnd={tab.lineEnd}
        truncated={data.truncated}
        theme={theme}
        strings={strings}
      />
    );
  }

  // Binary fallback
  return (
    <View
      style={{
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        padding: 28,
        gap: 10,
      }}
    >
      <Icon name={desc.iconName} size={36} color={desc.accent} />
      <Text
        style={{
          color: theme.colors.foreground,
          fontSize: 15,
          fontWeight: "600",
          textAlign: "center",
        }}
      >
        {strings.binaryTitle}
      </Text>
      <Text
        style={{
          color: theme.colors.foregroundMuted,
          fontSize: 13,
          textAlign: "center",
          maxWidth: 320,
        }}
      >
        {strings.binarySubtitle}
      </Text>
      <View style={{ flexDirection: "row", gap: 10, marginTop: 8 }}>
        <ToolbarButton
          icon="FolderOpen"
          label={strings.actionRevealFinder}
          compact={false}
          primary
          theme={theme}
          onPress={() => void store.revealInFinder(data.path, { workspaceId })}
        />
        <ToolbarButton
          icon="ExternalLink"
          label={strings.actionOpenExternal}
          compact={false}
          theme={theme}
          onPress={() => void store.openExternal(data.path, { workspaceId })}
        />
      </View>
    </View>
  );
}

function formatDynamicPanelTitle(panelTitle: string, fileName: string): string {
  const trimmed = fileName.trim();
  if (!trimmed) return panelTitle;
  const shortName = trimmed.length > 24 ? `${trimmed.slice(0, 23).trimEnd()}…` : trimmed;
  return `${panelTitle} · ${shortName}`;
}

export function createPreviewPanel(store: FileDockStore) {
  return function FileDockPreviewPanel({
    theme,
    layout,
    workspaceId,
    tab,
  }: PluginWorkspacePanelProps) {
    const snap = useDockSnapshot(store);
    const strings = store.getStrings();
    const { setTitle } = tab;

    useEffect(() => {
      store.markActiveWorkspace(workspaceId);
    }, [workspaceId]);

    const activeTab = useMemo(
      () => snap.tabs.find((t) => t.id === snap.activeTabId) ?? snap.tabs.at(-1) ?? null,
      [snap.tabs, snap.activeTabId],
    );

    const activeFileName = activeTab?.name ?? null;
    useEffect(() => {
      if (activeFileName) {
        setTitle(formatDynamicPanelTitle(strings.panelTitle, activeFileName));
      } else {
        setTitle(null);
      }
    }, [activeFileName, setTitle, strings.panelTitle]);

    const activeDesc = activeTab
      ? describeFileType(activeTab.extension, activeTab.isDirectory)
      : null;

    const supportsViewToggle = Boolean(
      activeTab &&
        activeTab.data &&
        !activeTab.data.isDirectory &&
        activeDesc &&
        (activeDesc.strategy === "html" ||
          activeDesc.strategy === "csv" ||
          activeDesc.strategy === "markdown" ||
          activeTab.extension === "svg"),
    );

    const breadcrumbs = useMemo(
      () => (activeTab ? splitBreadcrumbSegments(activeTab.path) : []),
      [activeTab?.path],
    );

    // Empty state
    if (!activeTab) {
      return (
        <View style={{ flex: 1, backgroundColor: theme.colors.surface0 }}>
          <ScrollView
            style={{ flex: 1, backgroundColor: theme.colors.surface0 }}
            contentContainerStyle={{ padding: layout.compact ? 16 : 22, gap: 18 }}
          >
            <View
              style={{
                padding: 18,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: theme.colors.border,
                backgroundColor: theme.colors.surface1,
                gap: 10,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Icon name="PanelRight" size={18} color={theme.colors.accent} />
                <Text style={{ color: theme.colors.foreground, fontSize: 15, fontWeight: "600" }}>
                  {strings.emptyTitle}
                </Text>
              </View>
              <Text style={{ color: theme.colors.foregroundMuted, fontSize: 13, lineHeight: 19 }}>
                {strings.emptyBody}
              </Text>
              <View style={{ gap: 6, marginTop: 4 }}>
                {strings.emptyTips.map((tip, idx) => (
                  <View key={idx} style={{ flexDirection: "row", alignItems: "flex-start", gap: 7 }}>
                    <Text style={{ color: theme.colors.accent, fontWeight: "700", fontSize: 12.5 }}>
                      •
                    </Text>
                    <Text style={{ flex: 1, color: theme.colors.foreground, fontSize: 12.5, lineHeight: 18 }}>
                      {tip}
                    </Text>
                  </View>
                ))}
              </View>
            </View>

            {snap.recentFiles.length > 0 ? (
              <View style={{ gap: 8 }}>
                <Text
                  style={{
                    color: theme.colors.foregroundMuted,
                    fontSize: 12,
                    fontWeight: "600",
                    paddingHorizontal: 2,
                  }}
                >
                  {strings.recentFilesTitle}
                </Text>
                {snap.recentFiles.map((item) => {
                  const desc = describeFileType(item.extension, item.isDirectory);
                  return (
                    <View
                      key={item.path}
                      style={[
                        getOpticalCardStyle(theme, { radius: 10 }),
                        {
                          flexDirection: "row",
                          alignItems: "center",
                          paddingHorizontal: 10,
                          paddingVertical: 8,
                          gap: 8,
                        },
                      ]}
                    >
                      <Pressable
                        onPress={() => void store.openFilePreview(item.path, { workspaceId })}
                        style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 8 }}
                      >
                        <Icon name={desc.iconName} size={15} color={desc.accent} />
                        <View style={{ flex: 1 }}>
                          <Text
                            numberOfLines={1}
                            style={{ color: theme.colors.foreground, fontSize: 13, fontWeight: "500" }}
                          >
                            {item.name}
                          </Text>
                          <Text
                            numberOfLines={1}
                            style={{ color: theme.colors.foregroundMuted, fontSize: 11 }}
                          >
                            {item.displayPath}
                          </Text>
                        </View>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => void store.addFileToComposer(item.path, { workspaceId })}
                        style={{ padding: 5 }}
                      >
                        <Icon name="Paperclip" size={14} color={theme.colors.foregroundMuted} />
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => void store.revealInFinder(item.path, { workspaceId })}
                        style={{ padding: 5 }}
                      >
                        <Icon name="FolderOpen" size={14} color={theme.colors.foregroundMuted} />
                      </Pressable>
                    </View>
                  );
                })}
              </View>
            ) : null}
          </ScrollView>
        </View>
      );
    }

    return (
      <View style={{ flex: 1, backgroundColor: theme.colors.surface0 }}>
        {/* Tab Strip */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            borderBottomWidth: 1,
            borderBottomColor: theme.colors.border,
            backgroundColor: theme.colors.surface1,
            paddingHorizontal: 6,
          }}
        >
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ flexDirection: "row", alignItems: "center", gap: 4, paddingVertical: 5 }}
          >
            {snap.tabs.map((tab) => {
              const isSelected = tab.id === activeTab.id;
              const tabDesc = describeFileType(tab.extension, tab.isDirectory);
              return (
                <View
                  key={tab.id}
                  style={[
                    {
                      flexDirection: "row",
                      alignItems: "center",
                      borderRadius: 7.5,
                      borderWidth: isSelected ? 0 : 1,
                      borderColor: "transparent",
                      backgroundColor: isSelected ? theme.colors.surface0 : "transparent",
                      paddingLeft: 8,
                      paddingRight: 4,
                      paddingVertical: 3.5,
                      gap: 5,
                    },
                    isSelected ? getOpticalPillShadow(theme) : undefined,
                  ]}
                >
                  <Pressable
                    onPress={() => store.selectTab(tab.id)}
                    style={{ flexDirection: "row", alignItems: "center", gap: 5, maxWidth: 180 }}
                  >
                    <Icon name={tabDesc.iconName} size={13} color={tabDesc.accent} />
                    <Text
                      numberOfLines={1}
                      style={{
                        color: isSelected ? theme.colors.foreground : theme.colors.foregroundMuted,
                        fontSize: 12,
                        fontWeight: isSelected ? "600" : "400",
                      }}
                    >
                      {tab.name}
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Close ${tab.name}`}
                    onPress={() => store.closeTab(tab.id)}
                    style={{ padding: 2, borderRadius: 4 }}
                  >
                    <Icon name="X" size={12} color={theme.colors.foregroundMuted} />
                  </Pressable>
                </View>
              );
            })}
          </ScrollView>
          {snap.tabs.length > 1 ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => store.closeAllTabs()}
              style={{ paddingHorizontal: 6, paddingVertical: 4 }}
            >
              <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11 }}>
                {strings.actionCloseAll}
              </Text>
            </Pressable>
          ) : null}
        </View>

        {/* Breadcrumb Bar */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{
            flexGrow: 0,
            borderBottomWidth: 1,
            borderBottomColor: theme.colors.border,
            backgroundColor: theme.colors.surface0,
          }}
          contentContainerStyle={{
            flexDirection: "row",
            alignItems: "center",
            paddingHorizontal: 10,
            paddingVertical: 4.5,
            gap: 3,
          }}
        >
          {breadcrumbs.map((seg, idx) => {
            const isLast = idx === breadcrumbs.length - 1;
            return (
              <Fragment key={`${seg.fullPath}:${idx}`}>
                {idx > 0 ? (
                  <Icon name="ChevronRight" size={11} color={theme.colors.foregroundMuted} />
                ) : null}
                <Pressable
                  onPress={() => {
                    if (!isLast) {
                      void store.openFilePreview(seg.fullPath, { workspaceId });
                    }
                  }}
                >
                  <Text
                    style={{
                      fontSize: 11.5,
                      color: isLast ? theme.colors.foreground : theme.colors.foregroundMuted,
                      fontWeight: isLast ? "600" : "400",
                    }}
                  >
                    {seg.label}
                  </Text>
                </Pressable>
              </Fragment>
            );
          })}
          {activeTab.data && !activeTab.data.isDirectory ? (
            <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11, marginLeft: 8 }}>
              · {formatFileSize(activeTab.data.size)}
            </Text>
          ) : null}
        </ScrollView>

        {/* Action Toolbar — compact frosted bar */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 6,
            paddingHorizontal: 10,
            paddingVertical: 5.5,
            borderBottomWidth: 1,
            borderBottomColor: theme.colors.border,
            backgroundColor: theme.colors.surface1,
          }}
        >
          {/* Left: Mode Toggle or Badge */}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            {supportsViewToggle ? (
              <View
                style={{
                  flexDirection: "row",
                  borderRadius: 7,
                  borderWidth: 1,
                  borderColor: theme.colors.border,
                  backgroundColor: theme.colors.surface2,
                  padding: 2,
                }}
              >
                {(["preview", "source"] as readonly PreviewViewMode[]).map((mode) => {
                  const selected = activeTab.viewMode === mode;
                  return (
                    <Pressable
                      key={mode}
                      onPress={() => store.setTabViewMode(activeTab.id, mode)}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 4,
                        paddingHorizontal: 8,
                        paddingVertical: 3,
                        borderRadius: 5,
                        backgroundColor: selected ? theme.colors.surface0 : "transparent",
                      }}
                    >
                      <Icon
                        name={mode === "preview" ? "Eye" : "Code"}
                        size={12}
                        color={selected ? theme.colors.foreground : theme.colors.foregroundMuted}
                      />
                      <Text
                        style={{
                          fontSize: 11.5,
                          fontWeight: selected ? "600" : "400",
                          color: selected ? theme.colors.foreground : theme.colors.foregroundMuted,
                        }}
                      >
                        {mode === "preview" ? strings.modePreview : strings.modeSource}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : activeDesc ? (
              <View
                style={{
                  paddingHorizontal: 7,
                  paddingVertical: 3,
                  borderRadius: 5,
                  backgroundColor: theme.colors.surface2,
                }}
              >
                <Text
                  style={{
                    fontSize: 11,
                    fontWeight: "600",
                    color: activeDesc.accent,
                  }}
                >
                  {activeDesc.badge}
                </Text>
              </View>
            ) : null}
          </View>

          {/* Right: Quick Actions */}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            <ToolbarButton
              icon="Paperclip"
              label={
                snap.settings.dropMode === "attachment"
                  ? strings.actionAttachChat
                  : strings.actionInsertPath
              }
              compact={layout.compact}
              primary
              theme={theme}
              onPress={() => {
                void store.addFileToComposer(activeTab.path, {
                  workspaceId,
                  lineStart: activeTab.lineStart,
                  lineEnd: activeTab.lineEnd,
                });
              }}
            />
            <ToolbarButton
              icon="FolderOpen"
              label={strings.actionRevealFinder}
              compact={layout.compact}
              theme={theme}
              onPress={() => void store.revealInFinder(activeTab.path, { workspaceId })}
            />
            <ToolbarButton
              icon="ExternalLink"
              label={strings.actionOpenExternal}
              compact={true}
              theme={theme}
              onPress={() => void store.openExternal(activeTab.path, { workspaceId })}
            />
            <ToolbarButton
              icon="Copy"
              label={strings.actionCopyPath}
              compact={true}
              theme={theme}
              onPress={() => void store.copyPath(activeTab.path, "full", { workspaceId })}
            />
            <ToolbarButton
              icon="RefreshCw"
              label={strings.actionRefresh}
              compact={true}
              theme={theme}
              onPress={() => void store.refreshTab(activeTab.id, workspaceId)}
            />
          </View>
        </View>

        {/* Main Content */}
        <View testID="pfd-preview-body" style={{ flex: 1 }}>
          {activeTab.loading && !activeTab.data ? (
            <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 10 }}>
              <Loading />
              <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12.5 }}>
                {strings.loadingFile}
              </Text>
            </View>
          ) : activeTab.error || !activeTab.data?.exists ? (
            <View
              style={{
                flex: 1,
                alignItems: "center",
                justifyContent: "center",
                padding: 24,
                gap: 8,
              }}
            >
              <Icon name="File" size={28} color={theme.colors.statusDanger} />
              <Text style={{ color: theme.colors.foreground, fontSize: 14, fontWeight: "600" }}>
                {strings.fileMissingTitle}
              </Text>
              <Text
                selectable
                style={{
                  color: theme.colors.foregroundMuted,
                  fontSize: 12,
                  textAlign: "center",
                }}
              >
                {activeTab.path}
              </Text>
              {activeTab.error ? (
                <Text
                  style={{
                    color: theme.colors.statusDanger,
                    fontSize: 12,
                    textAlign: "center",
                  }}
                >
                  {activeTab.error}
                </Text>
              ) : null}
            </View>
          ) : (
            <TabBody
              key={activeTab.id}
              tab={activeTab}
              data={activeTab.data}
              theme={theme}
              strings={strings}
              store={store}
              workspaceId={workspaceId}
            />
          )}
        </View>
      </View>
    );
  };
}
