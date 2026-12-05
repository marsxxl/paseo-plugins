import { execFile, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { sanitizeFilenameBase } from "../shared/text-utils";

const execFileAsync = promisify(execFile);
const CLIPBOARD_CMD_TIMEOUT_MS = 10_000;

function buildTimestampSuffix(): string {
  const now = new Date();
  const y = now.getFullYear();
  const mo = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  const h = String(now.getHours()).padStart(2, "0");
  const mi = String(now.getMinutes()).padStart(2, "0");
  const s = String(now.getSeconds()).padStart(2, "0");
  const ms = String(now.getMilliseconds()).padStart(3, "0");
  const uniq = randomBytes(2).toString("hex");
  return `${y}${mo}${d}-${h}${mi}${s}-${ms}-${uniq}`;
}

/**
 * Spawns a Linux clipboard utility (`xclip` / `wl-copy`) with stdout/stderr ignored
 * and waits for the parent process `"exit"` event rather than `"close"`, preventing
 * deadlocks when the clipboard tool forks a background daemon inheriting stdio FDs.
 */
function runClipboardCommandWithStdin(
  command: string,
  args: string[],
  input: Uint8Array,
  timeoutMs = CLIPBOARD_CMD_TIMEOUT_MS,
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    let settled = false;
    const child = spawn(command, args, {
      stdio: ["pipe", "ignore", "ignore"],
    });

    const finish = (err?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err) reject(err);
      else resolve();
    };

    const timer = setTimeout(() => {
      try {
        child.kill("SIGKILL");
      } catch {
        // ignore
      }
      finish(new Error(`${command} timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    child.on("error", (err) => {
      finish(err);
    });

    child.on("exit", (code, signal) => {
      if (code === 0) {
        finish();
      } else {
        finish(
          new Error(
            `${command} exited with code=${code ?? "null"} signal=${signal ?? "null"}`,
          ),
        );
      }
    });

    child.stdin.on("error", () => {
      // Ignore EPIPE when binary fails to spawn or exits before consuming stdin
    });
    child.stdin.end(Buffer.from(input.buffer, input.byteOffset, input.byteLength));
  });
}

export async function savePngToDownloads(
  pngBytes: Uint8Array,
  suggestedName?: string,
): Promise<{ savedPath: string; sizeBytes: number }> {
  const downloadsDir = path.join(os.homedir(), "Downloads");
  await mkdir(downloadsDir, { recursive: true });
  const baseName = sanitizeFilenameBase(suggestedName ?? "paseo-share");
  const fileName = `${baseName}-${buildTimestampSuffix()}.png`;
  const savedPath = path.join(downloadsDir, fileName);
  await writeFile(savedPath, pngBytes);
  return { savedPath, sizeBytes: pngBytes.byteLength };
}

export async function copyPngToHostClipboard(
  pngBytes: Uint8Array,
): Promise<{ copied: boolean; error: string | null }> {
  try {
    if (process.platform === "darwin") {
      const tmpFile = path.join(
        os.tmpdir(),
        `paseo-share-clip-${Date.now()}-${randomBytes(4).toString("hex")}.png`,
      );
      try {
        await writeFile(tmpFile, pngBytes, { mode: 0o600 });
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
            tmpFile,
          ],
          { timeout: CLIPBOARD_CMD_TIMEOUT_MS },
        );
        return { copied: true, error: null };
      } finally {
        await rm(tmpFile, { force: true }).catch(() => undefined);
      }
    }

    if (process.platform === "linux") {
      const candidates: Array<{ cmd: string; args: string[] }> = process.env.WAYLAND_DISPLAY
        ? [
            { cmd: "wl-copy", args: ["--type", "image/png"] },
            { cmd: "xclip", args: ["-selection", "clipboard", "-t", "image/png", "-i"] },
          ]
        : [
            { cmd: "xclip", args: ["-selection", "clipboard", "-t", "image/png", "-i"] },
            { cmd: "wl-copy", args: ["--type", "image/png"] },
          ];

      let lastErr: unknown = null;
      for (const candidate of candidates) {
        try {
          await runClipboardCommandWithStdin(candidate.cmd, candidate.args, pngBytes);
          return { copied: true, error: null };
        } catch (err) {
          lastErr = err;
        }
      }
      throw lastErr ?? new Error("未能通过 xclip 或 wl-copy 写入图片剪贴板");
    }

    return {
      copied: false,
      error: `当前宿主机平台 (${process.platform}) 不支持服务端写入图片剪贴板`,
    };
  } catch (err) {
    return {
      copied: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
