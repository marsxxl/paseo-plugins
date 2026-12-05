import { MAX_SHARE_IMAGE_HEIGHT_PX, PNG_SHARE_META_KEYWORD } from "../shared/contracts";
import { sanitizeFilenameBase } from "../shared/text-utils";

const BASE64_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

export interface PngShareMeta {
  readonly truncated: boolean;
  readonly measuredHeight: number;
  readonly maxHeight: number;
  readonly effectiveScale?: number;
}

/**
 * Parses width and height directly from a PNG IHDR chunk (bytes 16..23)
 * with zero async image probing and full cross-platform compatibility.
 */
export function parsePngDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.byteLength < 24) return null;
  // Verify PNG signature: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] !== 0x89 ||
    bytes[1] !== 0x50 ||
    bytes[2] !== 0x4e ||
    bytes[3] !== 0x47 ||
    bytes[4] !== 0x0d ||
    bytes[5] !== 0x0a ||
    bytes[6] !== 0x1a ||
    bytes[7] !== 0x0a
  ) {
    return null;
  }
  const width =
    ((bytes[16] << 24) | (bytes[17] << 16) | (bytes[18] << 8) | bytes[19]) >>> 0;
  const height =
    ((bytes[20] << 24) | (bytes[21] << 16) | (bytes[22] << 8) | bytes[23]) >>> 0;
  if (width === 0 || height === 0) return null;
  return { width, height };
}

/**
 * Reads optional `paseo-share-meta` PNG `tEXt` metadata chunk embedded by the server
 * renderer when a very tall card exceeds Chrome's max screenshot surface height.
 */
export function parsePngShareMeta(bytes: Uint8Array): PngShareMeta | null {
  if (bytes.byteLength < 33) return null;
  if (
    bytes[0] !== 0x89 ||
    bytes[1] !== 0x50 ||
    bytes[2] !== 0x4e ||
    bytes[3] !== 0x47 ||
    bytes[4] !== 0x0d ||
    bytes[5] !== 0x0a ||
    bytes[6] !== 0x1a ||
    bytes[7] !== 0x0a
  ) {
    return null;
  }

  const keyLen = PNG_SHARE_META_KEYWORD.length;
  let offset = 8;
  while (offset + 12 <= bytes.byteLength) {
    const length =
      ((bytes[offset] << 24) |
        (bytes[offset + 1] << 16) |
        (bytes[offset + 2] << 8) |
        bytes[offset + 3]) >>>
      0;
    const isTextChunk =
      bytes[offset + 4] === 0x74 && // 't'
      bytes[offset + 5] === 0x45 && // 'E'
      bytes[offset + 6] === 0x58 && // 'X'
      bytes[offset + 7] === 0x74; // 't'
    const isIendChunk =
      bytes[offset + 4] === 0x49 && // 'I'
      bytes[offset + 5] === 0x45 && // 'E'
      bytes[offset + 6] === 0x4e && // 'N'
      bytes[offset + 7] === 0x44; // 'D'

    const dataStart = offset + 8;
    const nextOffset = dataStart + length + 4;
    if (nextOffset > bytes.byteLength) break;

    if (isTextChunk && length > keyLen + 1 && length <= 2048) {
      let keyMatches = bytes[dataStart + keyLen] === 0;
      if (keyMatches) {
        for (let i = 0; i < keyLen; i += 1) {
          if (bytes[dataStart + i] !== PNG_SHARE_META_KEYWORD.charCodeAt(i)) {
            keyMatches = false;
            break;
          }
        }
      }
      if (keyMatches) {
        let jsonStr = "";
        for (let i = dataStart + keyLen + 1; i < dataStart + length; i += 1) {
          jsonStr += String.fromCharCode(bytes[i]);
        }
        try {
          const parsed = JSON.parse(jsonStr) as Record<string, unknown>;
          const truncated = parsed.truncated === true;
          const measuredHeight =
            typeof parsed.measuredHeight === "number" && Number.isFinite(parsed.measuredHeight)
              ? Math.round(parsed.measuredHeight)
              : 0;
          const maxHeight =
            typeof parsed.maxHeight === "number" && Number.isFinite(parsed.maxHeight)
              ? Math.round(parsed.maxHeight)
              : MAX_SHARE_IMAGE_HEIGHT_PX;
          const effectiveScale =
            typeof parsed.effectiveScale === "number" && Number.isFinite(parsed.effectiveScale)
              ? parsed.effectiveScale
              : undefined;
          return { truncated, measuredHeight, maxHeight, effectiveScale };
        } catch {
          return null;
        }
      }
    }

    if (isIendChunk) break;
    offset = nextOffset;
  }

  return null;
}

export function uint8ArrayToBase64(bytes: Uint8Array): string {
  const len = bytes.byteLength;
  const chunks: string[] = [];
  let i = 0;
  while (i < len) {
    const chunkEnd = Math.min(i + 24_576, len);
    let out = "";
    for (; i < chunkEnd; i += 3) {
      const a = bytes[i];
      const hasB = i + 1 < len;
      const hasC = i + 2 < len;
      const b = hasB ? bytes[i + 1] : 0;
      const c = hasC ? bytes[i + 2] : 0;
      const triplet = (a << 16) | (b << 8) | c;
      out += BASE64_CHARS[(triplet >> 18) & 0x3f];
      out += BASE64_CHARS[(triplet >> 12) & 0x3f];
      out += hasB ? BASE64_CHARS[(triplet >> 6) & 0x3f] : "=";
      out += hasC ? BASE64_CHARS[triplet & 0x3f] : "=";
    }
    chunks.push(out);
  }
  return chunks.join("");
}

export function formatBytesSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export function makeSafeDownloadFilename(title: string): string {
  const cleaned = sanitizeFilenameBase(title);
  const now = new Date();
  const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}-${String(now.getHours()).padStart(2, "0")}${String(now.getMinutes()).padStart(2, "0")}`;
  return `${cleaned}-${stamp}.png`;
}
