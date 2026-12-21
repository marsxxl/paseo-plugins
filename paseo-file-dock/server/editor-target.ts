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

type LineJumpMode = "goto" | "colon" | "jetbrains" | "none";

interface EditorSpec {
  readonly macApps: readonly string[];
  readonly macBundledClis?: readonly string[];
  /** Explicit extra macOS CLI relative paths under /Applications & ~/Applications (e.g. legacy bundle rename). */
  readonly macExtraBundledClis?: readonly string[];
  readonly commands: readonly string[];
  readonly kind: "gui" | "electron" | "terminal";
  readonly lineJumpMode: LineJumpMode;
  readonly windowsFolders?: readonly (readonly string[])[];
  readonly windowsExes?: readonly string[];
}

const EDITOR_SPECS: Readonly<Record<NonSystemEditorId, EditorSpec>> = {
  // On macOS, Antigravity IDE ships `Antigravity IDE.app` and `antigravity-ide`.
  // NEVER probe or invoke the standalone `agy` CLI agent binary.
  antigravity: {
    macApps: ["Antigravity IDE"],
    macBundledClis: ["Contents/Resources/app/bin/antigravity-ide"],
    macExtraBundledClis: ["Antigravity.app/Contents/Resources/app/bin/antigravity"],
    commands: ["antigravity-ide", "antigravity"],
    kind: "electron",
    lineJumpMode: "goto",
    windowsFolders: [["Antigravity IDE"], ["Antigravity"]],
    windowsExes: ["Antigravity IDE.exe", "antigravity-ide.cmd", "Antigravity.exe", "antigravity.cmd"],
  },
  cursor: {
    macApps: ["Cursor"],
    macBundledClis: ["Contents/Resources/app/bin/cursor"],
    commands: ["cursor"],
    kind: "electron",
    lineJumpMode: "goto",
    windowsFolders: [["Cursor"]],
    windowsExes: ["Cursor.exe", "cursor.cmd"],
  },
  vscode: {
    macApps: ["Visual Studio Code"],
    macBundledClis: ["Contents/Resources/app/bin/code"],
    commands: ["code"],
    kind: "electron",
    lineJumpMode: "goto",
    windowsFolders: [["Microsoft VS Code"]],
    windowsExes: ["Code.exe", "code.cmd"],
  },
  "vscode-insiders": {
    macApps: ["Visual Studio Code - Insiders"],
    macBundledClis: [
      "Contents/Resources/app/bin/code",
      "Contents/Resources/app/bin/code-insiders",
    ],
    commands: ["code-insiders"],
    kind: "electron",
    lineJumpMode: "goto",
    windowsFolders: [["Microsoft VS Code Insiders"]],
    windowsExes: ["Code - Insiders.exe", "code-insiders.cmd"],
  },
  vscodium: {
    macApps: ["VSCodium"],
    macBundledClis: ["Contents/Resources/app/bin/codium"],
    commands: ["codium"],
    kind: "electron",
    lineJumpMode: "goto",
    windowsFolders: [["VSCodium"]],
    windowsExes: ["VSCodium.exe", "codium.cmd"],
  },
  kiro: {
    macApps: ["Kiro"],
    macBundledClis: ["Contents/Resources/app/bin/kiro"],
    commands: ["kiro"],
    kind: "electron",
    lineJumpMode: "goto",
    windowsFolders: [["Kiro"]],
    windowsExes: ["Kiro.exe", "kiro.cmd"],
  },
  trae: {
    macApps: ["Trae"],
    macBundledClis: ["Contents/Resources/app/bin/trae"],
    commands: ["trae"],
    kind: "electron",
    lineJumpMode: "goto",
    windowsFolders: [["Trae"]],
    windowsExes: ["Trae.exe", "trae.cmd"],
  },
  zed: {
    macApps: ["Zed", "Zed Preview"],
    macBundledClis: ["Contents/MacOS/cli"],
    commands: ["zed", "zeditor"],
    kind: "gui",
    lineJumpMode: "colon",
    windowsFolders: [["Zed"]],
    windowsExes: ["Zed.exe", "zed.exe"],
  },
  sublime: {
    macApps: ["Sublime Text"],
    macBundledClis: ["Contents/SharedSupport/bin/subl"],
    commands: ["subl"],
    kind: "gui",
    lineJumpMode: "colon",
    windowsFolders: [["Sublime Text"]],
    windowsExes: ["subl.exe", "sublime_text.exe"],
  },
  xcode: {
    macApps: ["Xcode"],
    commands: ["xed"],
    kind: "gui",
    lineJumpMode: "none",
  },
  "android-studio": {
    macApps: ["Android Studio"],
    macBundledClis: ["Contents/MacOS/studio"],
    commands: ["studio", "studio64"],
    kind: "gui",
    lineJumpMode: "jetbrains",
    windowsFolders: [["Android", "Android Studio"]],
    windowsExes: ["studio64.exe", "studio.exe"],
  },
  webstorm: {
    macApps: ["WebStorm"],
    macBundledClis: ["Contents/MacOS/webstorm"],
    commands: ["webstorm", "webstorm64"],
    kind: "gui",
    lineJumpMode: "jetbrains",
    windowsFolders: [["JetBrains", "WebStorm"]],
    windowsExes: ["webstorm64.exe", "webstorm.exe"],
  },
  idea: {
    macApps: ["IntelliJ IDEA", "IntelliJ IDEA CE", "IntelliJ IDEA Ultimate"],
    macBundledClis: ["Contents/MacOS/idea"],
    commands: ["idea", "idea64"],
    kind: "gui",
    lineJumpMode: "jetbrains",
    windowsFolders: [["JetBrains", "IntelliJ IDEA"]],
    windowsExes: ["idea64.exe", "idea.exe"],
  },
  pycharm: {
    macApps: ["PyCharm", "PyCharm CE", "PyCharm Professional"],
    macBundledClis: ["Contents/MacOS/pycharm"],
    commands: ["pycharm", "pycharm64"],
    kind: "gui",
    lineJumpMode: "jetbrains",
    windowsFolders: [["JetBrains", "PyCharm"]],
    windowsExes: ["pycharm64.exe", "pycharm.exe"],
  },
  goland: {
    macApps: ["GoLand"],
    macBundledClis: ["Contents/MacOS/goland"],
    commands: ["goland", "goland64"],
    kind: "gui",
    lineJumpMode: "jetbrains",
    windowsFolders: [["JetBrains", "GoLand"]],
    windowsExes: ["goland64.exe", "goland.exe"],
  },
  nvim: {
    macApps: [],
    commands: ["nvim"],
    kind: "terminal",
    lineJumpMode: "colon",
    windowsExes: ["nvim.exe"],
  },
  vim: {
    macApps: [],
    commands: ["vim"],
    kind: "terminal",
    lineJumpMode: "colon",
    windowsExes: ["vim.exe"],
  },
};

export const NON_SYSTEM_EDITORS: readonly NonSystemEditorId[] = [
  "antigravity",
  "cursor",
  "vscode",
  "vscode-insiders",
  "vscodium",
  "kiro",
  "trae",
  "zed",
  "sublime",
  "xcode",
  "android-studio",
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
  const roots = ["/Applications", join(homedir(), "Applications")];
  if (spec.macBundledClis && spec.macBundledClis.length > 0) {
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
  }
  if (spec.macExtraBundledClis && spec.macExtraBundledClis.length > 0) {
    for (const root of roots) {
      for (const rel of spec.macExtraBundledClis) {
        const candidate = join(root, rel);
        if (isExecutableFile(candidate)) return candidate;
      }
    }
  }
  return null;
}

function isTrustedMacCli(cli: string, editor: NonSystemEditorId, spec: EditorSpec): boolean {
  try {
    const real = realpathSync(cli);
    if (real.includes(".app/")) return true;
    if (spec.lineJumpMode === "jetbrains" && real.includes("JetBrains/Toolbox/")) return true;
    const base = basename(cli).toLowerCase();
    return (
      editor === "zed" ||
      base === "antigravity-ide" ||
      base === "code-insiders" ||
      base === "codium" ||
      base === "kiro" ||
      base === "trae" ||
      base === "studio" ||
      base === "studio64" ||
      base === "webstorm" ||
      base === "pycharm" ||
      base === "goland" ||
      base === "idea"
    );
  } catch {
    return false;
  }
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

  // Prefer CLI when line jump is requested on editors that support `--goto`, `path:line`, or `--line`.
  if (lineStart && lineStart > 0 && spec.lineJumpMode !== "none") {
    const cli =
      platform === "win32"
        ? findWindowsExecutable(spec)
        : platform === "darwin"
          ? (findMacBundledCli(spec) ?? findCommandOnPath(spec.commands, platform))
          : findCommandOnPath(spec.commands, platform);
    if (cli && (platform !== "darwin" || isTrustedMacCli(cli, editor, spec))) {
      if (spec.lineJumpMode === "goto") {
        return {
          command: cli,
          args: ["--goto", `${targetPath}:${lineStart}`],
          supportsGoto: true,
          detached: true,
        };
      }
      if (spec.lineJumpMode === "jetbrains") {
        return {
          command: cli,
          args: ["--line", String(lineStart), targetPath],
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

  if (platform === "darwin") {
    const bundle = findMacAppBundle(spec.macApps);
    if (bundle) {
      return { command: "open", args: ["-a", bundle, targetPath] };
    }
    const bundledCli = findMacBundledCli(spec);
    if (bundledCli) {
      return { command: bundledCli, args: [targetPath], detached: true };
    }
    const cli = findCommandOnPath(spec.commands, platform);
    if (cli && isTrustedMacCli(cli, editor, spec)) {
      return { command: cli, args: [targetPath], detached: true };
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
