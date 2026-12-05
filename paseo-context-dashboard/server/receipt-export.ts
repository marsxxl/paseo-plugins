import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, join } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const MAX_PNG_BYTES = 12 * 1024 * 1024;
const PNG_DATA_URL_PREFIX = "data:image/png;base64,";

function decodePngDataUrl(dataUrl: string): Buffer | null {
  if (!dataUrl.startsWith(PNG_DATA_URL_PREFIX)) return null;
  const b64 = dataUrl.slice(PNG_DATA_URL_PREFIX.length).trim();
  if (!b64 || b64.length > MAX_PNG_BYTES * 1.4) return null;
  const buf = Buffer.from(b64, "base64");
  // Verify PNG magic signature: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf.length < 16 ||
    buf.length > MAX_PNG_BYTES ||
    buf[0] !== 0x89 ||
    buf[1] !== 0x50 ||
    buf[2] !== 0x4e ||
    buf[3] !== 0x47
  ) {
    return null;
  }
  return buf;
}

function sanitizeFilename(raw: string): string {
  const base = basename(raw.trim()).replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^[.-]+|-+$/g, "");
  const stem = base.toLowerCase().endsWith(".png") ? base.slice(0, -4) : base;
  const clean = stem.replace(/^[.-]+|[.-]+$/g, "") || `paseo-usage-${new Date().toISOString().slice(0, 10)}`;
  return `${clean.slice(0, 96)}.png`;
}

async function resolveNonClobberingPath(dir: string, filename: string): Promise<string> {
  const stem = filename.slice(0, -4);
  for (let i = 0; i < 100; i += 1) {
    const candidate = join(dir, i === 0 ? `${stem}.png` : `${stem}-${i + 1}.png`);
    try {
      await fs.access(candidate);
    } catch {
      return candidate;
    }
  }
  return join(dir, `${stem}-${Date.now()}.png`);
}

export async function saveReceiptPng(
  filename: string,
  dataUrl: string,
): Promise<{ ok: boolean; path?: string; error?: string }> {
  const buf = decodePngDataUrl(dataUrl);
  if (!buf) {
    return { ok: false, error: "Invalid PNG image payload" };
  }

  try {
    const downloadsDir = join(homedir(), "Downloads");
    await fs.mkdir(downloadsDir, { recursive: true });
    const safeName = sanitizeFilename(filename);
    const targetPath = await resolveNonClobberingPath(downloadsDir, safeName);
    await fs.writeFile(targetPath, buf);
    return { ok: true, path: targetPath };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to write PNG file",
    };
  }
}

export async function copyReceiptPngToClipboard(
  dataUrl: string,
): Promise<{ ok: boolean; error?: string }> {
  const buf = decodePngDataUrl(dataUrl);
  if (!buf) {
    return { ok: false, error: "Invalid PNG image payload" };
  }

  if (process.platform !== "darwin") {
    return { ok: false, error: "Server clipboard fallback is only supported on macOS" };
  }

  const tmpPath = join(tmpdir(), `paseo-receipt-${process.pid}-${randomUUID()}.png`);
  try {
    await fs.writeFile(tmpPath, buf);
    await execFileAsync(
      "osascript",
      [
        "-e",
        "on run argv",
        "-e",
        "set the clipboard to (read (POSIX file (item 1 of argv)) as «class PNGf»)",
        "-e",
        "end run",
        "--",
        tmpPath,
      ],
      { timeout: 6_000 },
    );
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to copy PNG to clipboard",
    };
  } finally {
    await fs.unlink(tmpPath).catch(() => {});
  }
}
