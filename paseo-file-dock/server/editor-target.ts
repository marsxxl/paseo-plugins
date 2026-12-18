import { execFile, spawn } from "node:child_process";
import { accessSync, constants, existsSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, delimiter, dirname, join, resolve, win32 } from "node:path";
import type { EditorAppId } from "../shared/contracts";

export type NonSystemEditorId = Exclude<EditorAppId, "system">;

export interface EditorLaunchCommand {
  readonly command: string;
  readonly args: readonly string[];
  readonly terminal?: boolean;
  readonly supportsGoto?: boolean;
  /** True for direct GUI/terminal processes that stay alive after launching (must spawn detached, not execFile with timeout). */
  readonly detached?: boolean;
}

interface EditorSpec {
  readonly macApps: readonly string[];
  readonly macBundledClis?: readonly string[];
  readonly commands: readonly string[];
  readonly kind: "gui" | "electron" | "terminal";
  readonly supportsGoto?: boolean;
  readonly windowsFolders?: readonly (readonly string[])[];
  readonly windowsExes?: readonly string[];
}

const EDITOR_SPECS: Readonly<Record<NonSystemEditorId, EditorSpec>> = {
  cursor: {
    macApps: ["Cursor"],
    macBundledClis: ["Contents/Resources/app/bin/cursor"],
    commands: ["cursor"],
    kind: "electron",
    supportsGoto: true,
    windowsFolders: [["Cursor"]],
    windowsExes: ["Cursor.exe", "cursor.cmd"],
  },
  vscode: {
    macApps: ["Visual Studio Code", "Visual Studio Code - Insiders"],
    macBundledClis: [
      "Contents/Resources/app/bin/code",
      "Contents/Resources/app/bin/code-insiders",
    ],
    commands: ["code", "code-insiders"],
    kind: "electron",
    supportsGoto: true,
    windowsFolders: [["Microsoft VS Code"]],
    windowsExes: ["Code.exe", "code.cmd"],
  },
  zed: {
    macApps: ["Zed", "Zed Preview"],
    macBundledClis: ["Contents/MacOS/cli"],
    commands: ["zed", "zeditor"],
    kind: "gui",
    supportsGoto: true,
    windowsFolders: [["Zed"]],
    windowsExes: ["Zed.exe", "zed.exe"],
  },
  sublime: {
    macApps: ["Sublime Text"],
    macBundledClis: ["Contents/SharedSupport/bin/subl"],
    commands: ["subl"],
    kind: "gui",
    supportsGoto: true,
    windowsFolders: [["Sublime Text"]],
    windowsExes: ["subl.exe", "sublime_text.exe"],
  },
  xcode: {
    macApps: ["Xcode"],
    commands: ["xed"],
    kind: "gui",
    supportsGoto: false,
  },
  webstorm: {
    macApps: ["WebStorm"],
    commands: ["webstorm"],
    kind: "gui",
    supportsGoto: false,
  },
  idea: {
    macApps: ["IntelliJ IDEA", "IntelliJ IDEA CE", "IntelliJ IDEA Ultimate"],
    commands: ["idea"],
    kind: "gui",
    supportsGoto: false,
  },
  pycharm: {
    macApps: ["PyCharm", "PyCharm CE", "PyCharm Professional"],
    commands: ["pycharm"],
    kind: "gui",
    supportsGoto: false,
  },
  goland: {
    macApps: ["GoLand"],
    commands: ["goland"],
    kind: "gui",
    supportsGoto: false,
  },
  nvim: {
    macApps: [],
    commands: ["nvim"],
    kind: "terminal",
    supportsGoto: true,
    windowsExes: ["nvim.exe"],
  },
  vim: {
    macApps: [],
    commands: ["vim"],
    kind: "terminal",
    supportsGoto: true,
    windowsExes: ["vim.exe"],
  },
};

export const NON_SYSTEM_EDITORS: readonly NonSystemEditorId[] = [
  "cursor",
  "vscode",
  "zed",
  "sublime",
  "xcode",
  "webstorm",
  "idea",
  "pycharm",
  "goland",
  "nvim",
  "vim",
];

// Terminal AppleScript takes binary + target path strictly via argv, never string interpolation.
const MAC_TERMINAL_EDITOR_SCRIPT = `on run argv
  set cmd to "exec " & quoted form of (item 1 of argv)
  if (count of argv) >= 3 then
    set cmd to cmd & " " & quoted form of (item 2 of argv) & " -- " & quoted form of (item 3 of argv)
  else
    set cmd to cmd & " -- " & quoted form of (item 2 of argv)
  end if
  tell application "Terminal"
    do script cmd
    activate
  end tell
end run`;

const INSTALLED_CACHE_TTL_MS = 60_000;
let installedCache: { expiresAt: number; editors: readonly NonSystemEditorId[] } | null = null;

function isExecutableFile(filePath: string): boolean {
  try {
    accessSync(filePath, constants.X_OK);
    return statSync(filePath).isFile();
  } catch {
    return false;
  }
}

function getPathDirs(sep: string): string[] {
  return (process.env.PATH ?? "").split(sep).filter(Boolean);
}

function findCommandOnPath(commands: readonly string[], platform: NodeJS.Platform): string | null {
  const dirs = getPathDirs(platform === "win32" ? win32.delimiter : delimiter);
  const extraDirs =
    platform === "darwin"
      ? ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin"]
      : platform === "linux"
        ? ["/usr/local/bin", "/usr/bin", join(homedir(), ".local/bin")]
        : [];
  const allDirs = Array.from(new Set([...dirs, ...extraDirs]));
  for (const cmd of commands) {
    for (const dir of allDirs) {
      const candidate = platform === "win32" ? win32.join(dir, cmd) : join(dir, cmd);
      if (platform === "win32") {
        if (existsSync(candidate)) return candidate;
      } else if (isExecutableFile(candidate)) {
        return candidate;
      }
    }
  }
  return null;
}

function findMacAppBundle(appNames: readonly string[]): string | null {
  const roots = ["/Applications", join(homedir(), "Applications")];
  for (const appName of appNames) {
    for (const root of roots) {
      const bundle = join(root, `${appName}.app`);
      if (existsSync(bundle)) return bundle;
    }
  }
  return null;
}

function findMacBundledCli(spec: EditorSpec): string | null {
  if (!spec.macBundledClis || spec.macBundledClis.length === 0) return null;
  const roots = ["/Applications", join(homedir(), "Applications")];
  for (const appName of spec.macApps) {
    for (const root of roots) {
      const bundle = join(root, `${appName}.app`);
      if (!existsSync(bundle)) continue;
      for (const rel of spec.macBundledClis) {
        const candidate = join(bundle, rel);
        if (isExecutableFile(candidate)) return candidate;
      }
    }
  }
  return null;
}

function findWindowsExecutable(spec: EditorSpec): string | null {
  const roots = [
    process.env.LOCALAPPDATA ? win32.join(process.env.LOCALAPPDATA, "Programs") : "",
    process.env.ProgramFiles ?? "",
    process.env["ProgramFiles(x86)"] ?? "",
  ].filter(Boolean);
  for (const root of roots) {
    for (const folder of spec.windowsFolders ?? []) {
      for (const exe of spec.windowsExes ?? []) {
        const direct = win32.join(root, ...folder, exe);
        if (existsSync(direct)) return direct;
        const bin = win32.join(root, ...folder, "bin", exe);
        if (existsSync(bin)) return bin;
      }
    }
  }
  return findCommandOnPath(spec.windowsExes ?? spec.commands, "win32");
}

function buildTerminalCommand(
  editorBin: string,
  targetPath: string,
  lineStart: number | undefined,
  platform: NodeJS.Platform,
): EditorLaunchCommand | null {
  const lineArg = lineStart && lineStart > 0 ? `+${lineStart}` : undefined;
  if (
    platform === "darwin" &&
    existsSync("/System/Applications/Utilities/Terminal.app") &&
    isExecutableFile("/usr/bin/osascript")
  ) {
    return {
      command: "/usr/bin/osascript",
      args: lineArg
        ? ["-e", MAC_TERMINAL_EDITOR_SCRIPT, editorBin, lineArg, targetPath]
        : ["-e", MAC_TERMINAL_EDITOR_SCRIPT, editorBin, targetPath],
      terminal: true,
    };
  }
  if (platform === "linux") {
    const term = findCommandOnPath(["x-terminal-emulator", "gnome-terminal", "kitty", "alacritty"], "linux");
    if (term) {
      return {
        command: term,
        args: lineArg ? ["-e", editorBin, lineArg, "--", targetPath] : ["-e", editorBin, "--", targetPath],
        terminal: true,
        detached: true,
      };
    }
  }
  if (platform === "win32") {
    const wt = findCommandOnPath(["wt.exe"], "win32");
    if (wt) {
      return {
        command: wt,
        args: lineArg
          ? ["-w", "new", "new-tab", "--", editorBin, lineArg, "--", targetPath]
          : ["-w", "new", "new-tab", "--", editorBin, "--", targetPath],
        terminal: true,
        detached: true,
      };
    }
  }
  return null;
}

export function resolveEditorLaunch(
  editor: NonSystemEditorId,
  targetPath: string,
  lineStart?: number,
  platform: NodeJS.Platform = process.platform,
): EditorLaunchCommand | null {
  const spec = EDITOR_SPECS[editor];
  if (!spec) return null;

  if (spec.kind === "terminal") {
    const bin =
      platform === "win32"
        ? findWindowsExecutable(spec)
        : findCommandOnPath(spec.commands, platform);
    if (!bin) return null;
    const resolvedBin = platform === "win32" ? win32.resolve(bin) : resolve(bin);
    return buildTerminalCommand(resolvedBin, targetPath, lineStart, platform);
  }

  // Prefer CLI when line jump is requested on editors that support `--goto` / `path:line`.
  if (lineStart && lineStart > 0 && spec.supportsGoto) {
    const cli =
      platform === "win32"
        ? findWindowsExecutable(spec)
        : (findCommandOnPath(spec.commands, platform) ??
          (platform === "darwin" ? findMacBundledCli(spec) : null));
    if (cli) {
      const validMacCli =
        platform !== "darwin" ||
        (() => {
          try {
            return realpathSync(cli).includes(".app/") || basename(cli) === "zed";
          } catch {
            return true;
          }
        })();
      if (validMacCli) {
        if (editor === "cursor" || editor === "vscode") {
          return {
            command: cli,
            args: ["--goto", `${targetPath}:${lineStart}`],
            supportsGoto: true,
            detached: true,
          };
        }
        return {
          command: cli,
          args: [`${targetPath}:${lineStart}`],
          supportsGoto: true,
          detached: true,
        };
      }
    }
  }

  if (platform === "darwin") {
    const bundle = findMacAppBundle(spec.macApps);
    if (bundle) {
      return { command: "open", args: ["-a", bundle, targetPath] };
    }
    const cli = findCommandOnPath(spec.commands, platform);
    if (cli) {
      try {
        const real = realpathSync(cli);
        if (real.includes(".app/") || editor === "zed") {
          return { command: cli, args: [targetPath], detached: true };
        }
      } catch {
        // Ignore invalid shim
      }
    }
    return null;
  }

  if (platform === "win32") {
    const exe = findWindowsExecutable(spec);
    if (!exe) return null;
    return { command: exe, args: [targetPath], detached: true };
  }

  const bin = findCommandOnPath(spec.commands, platform);
  if (!bin) return null;
  // On Linux, distinguish Zed editor from ZFS event daemon (/usr/sbin/zed).
  if (editor === "zed" && basename(bin) === "zed" && dirname(bin).endsWith("sbin")) {
    return null;
  }
  return { command: bin, args: [targetPath], detached: true };
}

export function listInstalledEditors(
  forceRefresh = false,
  platform: NodeJS.Platform = process.platform,
): readonly NonSystemEditorId[] {
  const now = Date.now();
  if (!forceRefresh && installedCache && installedCache.expiresAt > now) {
    return installedCache.editors;
  }
  const found: NonSystemEditorId[] = [];
  for (const id of NON_SYSTEM_EDITORS) {
    if (resolveEditorLaunch(id, "/tmp/probe.txt", undefined, platform) !== null) {
      found.push(id);
    }
  }
  installedCache = { expiresAt: now + INSTALLED_CACHE_TTL_MS, editors: found };
  return found;
}

function quoteWindowsCmdArg(value: string): string {
  // Double quotes with inner quote escaping for cmd.exe /d /s /c.
  return `"${value.replace(/"/g, '""')}"`;
}

export function execEditorCommand(
  launch: EditorLaunchCommand,
  timeoutMs = 10_000,
): Promise<void> {
  if (launch.detached) {
    return new Promise((resolveDone, rejectDone) => {
      let settled = false;
      const done = (err?: Error) => {
        if (settled) return;
        settled = true;
        clearTimeout(spawnTimer);
        if (err) {
          rejectDone(err);
        } else {
          resolveDone();
        }
      };

      const isWinBatch = process.platform === "win32" && /\.(cmd|bat)$/i.test(launch.command);
      const child = isWinBatch
        ? spawn(
            process.env.ComSpec || "cmd.exe",
            [
              "/d",
              "/s",
              "/c",
              `"${[launch.command, ...launch.args].map(quoteWindowsCmdArg).join(" ")}"`,
            ],
            {
              detached: true,
              stdio: "ignore",
              windowsHide: !launch.terminal,
              windowsVerbatimArguments: true,
            },
          )
        : spawn(launch.command, [...launch.args], {
            detached: true,
            stdio: "ignore",
            windowsHide: !launch.terminal,
          });

      const spawnTimer = setTimeout(() => {
        try {
          child.unref();
        } catch {
          // Ignore unref failures
        }
        done();
      }, Math.min(timeoutMs, 3_000));

      child.once("error", (err) => {
        done(err instanceof Error ? err : new Error(String(err)));
      });
      child.once("spawn", () => {
        try {
          child.unref();
        } catch {
          // Ignore unref failures
        }
        done();
      });
    });
  }

  return new Promise((resolveDone, rejectDone) => {
    execFile(launch.command, [...launch.args], { timeout: timeoutMs }, (err) => {
      if (err) {
        rejectDone(err);
      } else {
        resolveDone();
      }
    });
  });
}

export function clearInstalledEditorsCache(): void {
  installedCache = null;
}
