import { constants } from "node:fs";
import { access, readFile, realpath, stat } from "node:fs/promises";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { execCommand, type PluginHandlerContext } from "@getpaseo/plugin/server";
import { isAntigravityProvider } from "../shared/contracts";

type ServerPaseoApi = PluginHandlerContext["paseo"];

const AGENT_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,255}$/;
const STOP_TIMEOUT_MS = 10_000;
const UNARCHIVE_TIMEOUT_MS = 45_000;
const MAX_CLI_CONCURRENCY = 4;
const MAX_CLI_QUEUE = 32;

type CliActionResult = { ok: boolean; error: string | null };

const stopInFlight = new Map<string, Promise<CliActionResult>>();
const unarchiveInFlight = new Map<string, Promise<CliActionResult>>();
let activeCliCount = 0;
const cliWaitQueue: Array<() => void> = [];

async function withCliSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (activeCliCount >= MAX_CLI_CONCURRENCY) {
    if (cliWaitQueue.length >= MAX_CLI_QUEUE) {
      throw new Error("Too many concurrent Paseo CLI operations");
    }
    await new Promise<void>((resolve) => {
      cliWaitQueue.push(resolve);
    });
  }
  activeCliCount += 1;
  try {
    return await fn();
  } finally {
    activeCliCount -= 1;
    const next = cliWaitQueue.shift();
    if (next) next();
  }
}

function buildCliEnv(command?: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  const paseoHome = process.env.PASEO_HOME?.trim();
  if (paseoHome) {
    env.PASEO_HOME = paseoHome;
  }
  if (command === process.execPath) {
    env.ELECTRON_RUN_AS_NODE = "1";
  }
  return env;
}

function parseJsonSafe(raw: string): unknown {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    // Some environments emit warning lines (possibly containing `{...}`) around JSON.
    // Scan lines from the end backwards in one pass so the final single-line or multi-line JSON block wins.
    const lines = trimmed.split(/\r?\n/);
    let attempts = 0;
    const maxAttempts = 64;
    for (let endLine = lines.length - 1; endLine >= 0 && attempts < maxAttempts; endLine -= 1) {
      const tail = lines[endLine]?.trim() ?? "";
      if (!tail) continue;
      if (
        (tail.startsWith("{") && tail.endsWith("}")) ||
        (tail.startsWith("[") && tail.endsWith("]"))
      ) {
        attempts += 1;
        try {
          return JSON.parse(tail);
        } catch {
          // Continue scanning backwards
        }
      }
      if (tail.endsWith("}") || tail.endsWith("]")) {
        const expectedOpen = tail.endsWith("}") ? "{" : "[";
        for (
          let startLine = endLine - 1;
          startLine >= 0 && attempts < maxAttempts;
          startLine -= 1
        ) {
          const head = lines[startLine]?.trim() ?? "";
          if (!head.startsWith(expectedOpen)) continue;
          attempts += 1;
          try {
            return JSON.parse(lines.slice(startLine, endLine + 1).join("\n"));
          } catch {
            // Keep scanning backwards for outer opener
          }
        }
      }
    }

    // Final fallback: outermost JSON block slice.
    const startObj = trimmed.indexOf("{");
    const startArr = trimmed.indexOf("[");
    let start = -1;
    let end = -1;
    if (startArr !== -1 && (startObj === -1 || startArr < startObj)) {
      start = startArr;
      end = trimmed.lastIndexOf("]");
    } else if (startObj !== -1) {
      start = startObj;
      end = trimmed.lastIndexOf("}");
    }
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

const CLI_NOT_FOUND_RE = /\bnot found\b|no such agent|unknown agent|does not exist/i;

function isCliSpawnFailure(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const rec = err as { code?: unknown; syscall?: unknown; message?: unknown };
  const code = typeof rec.code === "string" ? rec.code : "";
  if (code === "ENOENT" || code === "EACCES" || code === "ENOTDIR" || code === "ENOEXEC") {
    return true;
  }
  if (typeof rec.syscall === "string" && rec.syscall.startsWith("spawn")) {
    return true;
  }
  if (
    typeof rec.message === "string" &&
    /\b(?:ENOENT|EACCES|ENOEXEC|ENOTDIR)\b|spawn\s+\S+\s+(?:ENOENT|EACCES)/i.test(rec.message)
  ) {
    return true;
  }
  return false;
}

async function formatCliErrorWithHomeHint(
  handle: ReturnType<ServerPaseoApi["agents"]["ref"]>,
  err: unknown,
): Promise<string> {
  const message = err instanceof Error ? err.message : String(err);
  let combined = message;
  if (err && typeof err === "object") {
    const rec = err as { stderr?: unknown; stdout?: unknown };
    if (typeof rec.stderr === "string" && rec.stderr) combined += `\n${rec.stderr}`;
    if (typeof rec.stdout === "string" && rec.stdout) combined += `\n${rec.stdout}`;
  }
  if (CLI_NOT_FOUND_RE.test(combined)) {
    const stillExists = await handle.refresh().catch(() => null);
    if (stillExists?.agent) {
      return `${message} (agent still exists in daemon; check PASEO_HOME / --home mismatch between Paseo server and CLI)`;
    }
  }
  return message;
}

interface CliCommand {
  readonly command: string;
  readonly args: readonly string[];
}

let cachedCliPromise: Promise<CliCommand | null> | null = null;

async function isExecutableFile(filePath: string): Promise<boolean> {
  try {
    const st = await stat(filePath);
    if (!st.isFile()) return false;
    await access(filePath, process.platform === "win32" ? constants.F_OK : constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

async function readPkgVersion(pkgPath: string): Promise<string | null> {
  try {
    const raw = JSON.parse(await readFile(pkgPath, "utf8")) as { version?: unknown };
    return typeof raw.version === "string" ? raw.version : null;
  } catch {
    return null;
  }
}

async function findDaemonServerVersion(entryFile: string): Promise<string | null> {
  let dir = dirname(await realpath(entryFile).catch(() => entryFile));
  for (let i = 0; i < 12; i += 1) {
    try {
      const pkg = JSON.parse(await readFile(join(dir, "package.json"), "utf8")) as {
        name?: unknown;
        version?: unknown;
      };
      if (pkg.name === "@getpaseo/server" && typeof pkg.version === "string") {
        return pkg.version;
      }
    } catch {
      // Keep climbing
    }
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

async function resolveBundledHostCli(entryFile: string | undefined): Promise<CliCommand | null> {
  if (!entryFile) return null;
  let binPath: string;
  try {
    binPath = createRequire(entryFile).resolve("@getpaseo/cli/bin/paseo");
  } catch {
    return null;
  }
  try {
    if (!(await stat(binPath)).isFile()) return null;
  } catch {
    return null;
  }
  const cliVer = await readPkgVersion(join(dirname(binPath), "..", "package.json"));
  const serverVer = await findDaemonServerVersion(entryFile);
  if (!cliVer || !serverVer || cliVer !== serverVer) return null;
  const quiet = process.allowedNodeEnvironmentFlags.has("--disable-warning")
    ? ["--disable-warning=DEP0040"]
    : [];
  return { command: process.execPath, args: [...quiet, binPath] };
}

async function locatePaseoCli(): Promise<CliCommand | null> {
  const envCli = process.env.PASEO_CLI?.trim();
  if (envCli && (await isExecutableFile(envCli))) {
    return { command: envCli, args: [] };
  }
  // Prefer the version-matched bundled CLI for the running daemon over PATH so a stale global
  // `paseo` binary never mismatches the active daemon.
  const bundledHostCli = await resolveBundledHostCli(process.argv[1]);
  if (bundledHostCli) {
    return bundledHostCli;
  }
  // On Windows, prefer .exe/.cmd/.bat shims rather than the POSIX sh script named "paseo".
  const candidateNames =
    process.platform === "win32" ? ["paseo.exe", "paseo.cmd", "paseo.bat"] : ["paseo"];
  for (const dir of (process.env.PATH ?? "").split(delimiter)) {
    const cleanDir = dir.trim().replace(/^"(.*)"$/, "$1");
    if (!cleanDir) continue;
    for (const binName of candidateNames) {
      const candidate = join(cleanDir, binName);
      if (await isExecutableFile(candidate)) {
        return { command: candidate, args: [] };
      }
    }
  }
  if (process.platform === "darwin") {
    const home = homedir();
    const macBundledCandidates = [
      "/Applications/Paseo.app/Contents/Resources/bin/paseo",
      join(home, "Applications/Paseo.app/Contents/Resources/bin/paseo"),
      join(home, ".local/bin/paseo"),
    ];
    for (const candidate of macBundledCandidates) {
      if (await isExecutableFile(candidate)) {
        return { command: candidate, args: [] };
      }
    }
  }
  return null;
}

function getPaseoCli(): Promise<CliCommand | null> {
  if (!cachedCliPromise) {
    cachedCliPromise = locatePaseoCli()
      .then((cli) => {
        if (!cli) {
          cachedCliPromise = null;
        }
        return cli;
      })
      .catch(() => {
        cachedCliPromise = null;
        return null;
      });
  }
  return cachedCliPromise;
}

export function stopAgentSafe(
  paseo: ServerPaseoApi,
  agentId: string,
): Promise<CliActionResult> {
  if (!AGENT_ID_RE.test(agentId)) {
    return Promise.resolve({ ok: false, error: "Invalid agent ID" });
  }
  const existing = stopInFlight.get(agentId);
  if (existing) return existing;

  const work = runStopAgentSafe(paseo, agentId).finally(() => {
    if (stopInFlight.get(agentId) === work) {
      stopInFlight.delete(agentId);
    }
  });
  stopInFlight.set(agentId, work);
  return work;
}

async function runStopAgentSafe(
  paseo: ServerPaseoApi,
  agentId: string,
): Promise<CliActionResult> {
  const handle = paseo.agents.ref(agentId);
  try {
    const snap = await handle.refresh();
    if (!snap) return { ok: false, error: "Agent not found" };
    if (snap.agent.status === "idle") {
      const pending = snap.agent.pendingPermissions ?? [];
      if (pending.length > 0) {
        const providerLabel = (snap.agent as { providerLabel?: string | null }).providerLabel;
        if (
          isAntigravityProvider(snap.agent.provider, providerLabel) ||
          pending.some((req) =>
            isAntigravityProvider((req as { provider?: string | null }).provider, providerLabel),
          )
        ) {
          return {
            ok: false,
            error: "Antigravity safety guard: please answer pending permissions directly in the conversation",
          };
        }
        for (const req of pending) {
          await handle.respondToPermission({
            requestId: req.id,
            response: { behavior: "deny", message: "Interrupted from Tasks Board" },
          });
        }
        return { ok: true, error: null };
      }
      return { ok: false, error: "Agent is already idle" };
    }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }

  const cliPromise = getPaseoCli();
  const cli = await cliPromise;
  if (!cli) {
    return { ok: false, error: "Paseo CLI is not available on this host" };
  }

  try {
    // Omit `shell: false` so @getpaseo/plugin/server handles Windows .cmd/.bat shims safely.
    const { stdout } = await withCliSlot(() =>
      execCommand(cli.command, [...cli.args, "agent", "stop", agentId, "--json"], {
        timeout: STOP_TIMEOUT_MS,
        env: buildCliEnv(cli.command),
      }),
    );
    const parsed = parseJsonSafe(stdout) as { stoppedCount?: unknown; agentIds?: unknown } | null;
    if (
      typeof parsed?.stoppedCount === "number" &&
      parsed.stoppedCount >= 1 &&
      Array.isArray(parsed.agentIds) &&
      parsed.agentIds.includes(agentId)
    ) {
      return { ok: true, error: null };
    }
    return { ok: false, error: "Paseo CLI did not confirm stop" };
  } catch (err) {
    if (isCliSpawnFailure(err) && cachedCliPromise === cliPromise) {
      cachedCliPromise = null;
    }
    return { ok: false, error: await formatCliErrorWithHomeHint(handle, err) };
  }
}

export function unarchiveAgentSafe(
  paseo: ServerPaseoApi,
  agentId: string,
): Promise<CliActionResult> {
  if (!AGENT_ID_RE.test(agentId)) {
    return Promise.resolve({ ok: false, error: "Invalid agent ID" });
  }
  const existing = unarchiveInFlight.get(agentId);
  if (existing) return existing;

  const work = runUnarchiveAgentSafe(paseo, agentId).finally(() => {
    if (unarchiveInFlight.get(agentId) === work) {
      unarchiveInFlight.delete(agentId);
    }
  });
  unarchiveInFlight.set(agentId, work);
  return work;
}

async function runUnarchiveAgentSafe(
  paseo: ServerPaseoApi,
  agentId: string,
): Promise<CliActionResult> {
  const handle = paseo.agents.ref(agentId);

  // Prefer official SDK reload() which resumes an archived agent cleanly.
  try {
    const snap = await handle.refresh();
    if (snap && (snap.agent.archivedAt ?? null) === null) {
      return { ok: true, error: null };
    }
    const reloaded = await handle.reload();
    if (reloaded && (reloaded.agent.archivedAt ?? null) === null) {
      return { ok: true, error: null };
    }
    const verifiedAfterReload = await handle.refresh().catch(() => null);
    if (verifiedAfterReload && (verifiedAfterReload.agent.archivedAt ?? null) === null) {
      return { ok: true, error: null };
    }
  } catch {
    // Fall back to Paseo CLI reload below if SDK reload rejected.
  }

  const cliPromise = getPaseoCli();
  const cli = await cliPromise;
  if (!cli) {
    return { ok: false, error: "Unable to unarchive agent" };
  }
  try {
    // Omit `shell: false` so @getpaseo/plugin/server handles Windows .cmd/.bat shims safely.
    await withCliSlot(() =>
      execCommand(cli.command, [...cli.args, "agent", "reload", agentId, "--json"], {
        timeout: UNARCHIVE_TIMEOUT_MS,
        env: buildCliEnv(cli.command),
      }),
    );
    const verified = await handle.refresh().catch(() => null);
    if (verified && (verified.agent.archivedAt ?? null) === null) {
      return { ok: true, error: null };
    }
    return { ok: false, error: "Agent remained archived after reload" };
  } catch (err) {
    if (isCliSpawnFailure(err) && cachedCliPromise === cliPromise) {
      cachedCliPromise = null;
    }
    return { ok: false, error: await formatCliErrorWithHomeHint(handle, err) };
  }
}
