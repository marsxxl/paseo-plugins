import type { RpcInput, RpcOutput } from "@getpaseo/plugin";
import { type PluginHandlerContext, execCommand } from "@getpaseo/plugin/server";
import { constants } from "node:fs";
import { access, readFile, realpath, stat } from "node:fs/promises";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import type { deleteAgentRpc, deleteWorkspaceRpc } from "../shared/contracts";

/**
 * Antigravity Safety & Resource Notes:
 * - Zero background timers, zero lifecycle hooks, zero polling, zero quota probing.
 * - Zero `.send()`, `.run()`, `.create()`, `respondToPermission()`, `listUsage()`, or `fetch()`.
 * - Strictly scoped to Paseo's own records (`workspaces` + `agents` + `paseo.db`); never touches
 *   underlying Provider/Agent native sessions or storage (OpenCode, Codex, Claude, Pi, Antigravity).
 * - Every deletion executes strictly on explicit user click + confirmation, scoped to the local host.
 */

// Disallow leading '-' (CLI flags like "--all") and require min length 4 to guard against
// short prefix matching by `paseo agent delete` (exact ID is also verified against daemon state).
const SAFE_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{3,127}$/;
const MAX_LIST_PAGES = 50;
const PAGE_LIMIT = 200;
const DELETE_TIMEOUT_MS = 15_000;
const VERSION_TIMEOUT_MS = 3_000;
const MAX_CLI_CONCURRENCY = 4;
const MAX_CLI_QUEUE = 32;
const MAX_ERROR_DETAIL_CHARS = 320;
const TRUNCATED_LIST_ERROR =
  "Agent list truncated after 10,000 entries; refusing partial permanent delete";
const CLI_HOME_MISMATCH_ERROR =
  "Paseo CLI reported agent not found, but it still exists in the connected daemon (check PASEO_HOME / --home)";

const FULL_PASEO_AGENT_FILTER = {
  includeArchived: true,
  includeBackground: true,
  includeInternal: true,
  excludeSubagents: false,
} as const;

interface CliCommand {
  readonly command: string;
  readonly args: readonly string[];
}

type ServerPaseoApi = PluginHandlerContext["paseo"];
type WorkspaceDeleteOutput = RpcOutput<typeof deleteWorkspaceRpc>;
type AgentDeleteOutput = RpcOutput<typeof deleteAgentRpc>;

interface CliWaiter {
  resolve: () => void;
  reject: (err: Error) => void;
}

let cachedCliPromise: Promise<CliCommand | null> | null = null;
let activeCliCount = 0;
const cliWaitQueue: CliWaiter[] = [];
const workspaceDeletesInFlight = new Map<string, Promise<WorkspaceDeleteOutput>>();
const agentDeletesInFlight = new Map<string, Promise<AgentDeleteOutput>>();

function isSafeEntityId(id: string): boolean {
  return SAFE_ID_RE.test(id) && !id.includes("..");
}

function truncateErrorText(text: string): string {
  const compact = text.replace(/\s+/g, " ").trim();
  if (compact.length <= MAX_ERROR_DETAIL_CHARS) return compact;
  return `${compact.slice(0, MAX_ERROR_DETAIL_CHARS - 1)}…`;
}

function extractExecErrorMessage(err: unknown): string {
  const parts: string[] = [];
  if (err && typeof err === "object") {
    const rec = err as { stderr?: unknown; stdout?: unknown; message?: unknown };
    if (typeof rec.stderr === "string" && rec.stderr.trim()) {
      parts.push(rec.stderr.trim());
    }
    if (typeof rec.stdout === "string" && rec.stdout.trim()) {
      parts.push(rec.stdout.trim());
    }
    if (parts.length === 0 && typeof rec.message === "string" && rec.message.trim()) {
      parts.push(rec.message.trim());
    }
  }
  if (parts.length === 0) {
    parts.push(err instanceof Error ? err.message : String(err));
  }
  return truncateErrorText(parts.join(" | "));
}

function isNotFoundError(message: string): boolean {
  return /not found|no such agent|does not exist/i.test(message);
}

function isCliSpawnError(err: unknown, message: string): boolean {
  const code =
    err && typeof err === "object" && "code" in err
      ? String((err as { code?: unknown }).code ?? "")
      : "";
  if (
    code === "ENOENT" ||
    code === "EACCES" ||
    code === "ENOTDIR" ||
    code === "ENOEXEC" ||
    code === "EISDIR"
  ) {
    return true;
  }
  return /\b(ENOENT|EACCES|ENOEXEC|ENOTDIR)\b|command not found|permission denied|spawn .* failed/i.test(
    message,
  );
}

function isUnknownCommandError(message: string): boolean {
  return /unknown command|unrecognized (command|subcommand)/i.test(message);
}

function parseSemverString(raw: string): string | null {
  const match = raw.match(/\b(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)\b/);
  return match?.[1] ?? null;
}

async function readCandidateCliVersion(candidatePath: string): Promise<string | null> {
  const resolved = await realpath(candidatePath).catch(() => candidatePath);
  const directPkgVer = await readPkgVersion(join(dirname(resolved), "..", "package.json"));
  if (directPkgVer) return directPkgVer;

  try {
    const res = await execCommand(candidatePath, ["--version"], {
      timeout: VERSION_TIMEOUT_MS,
      env: buildCliEnv(candidatePath),
    });
    return parseSemverString(res.stdout) ?? parseSemverString(res.stderr);
  } catch {
    return null;
  }
}

async function withCliSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (activeCliCount >= MAX_CLI_CONCURRENCY) {
    if (cliWaitQueue.length >= MAX_CLI_QUEUE) {
      throw new Error("Too many concurrent Paseo CLI operations");
    }
    await new Promise<void>((resolve, reject) => {
      cliWaitQueue.push({ resolve, reject });
    });
  }
  activeCliCount += 1;
  try {
    return await fn();
  } finally {
    activeCliCount -= 1;
    const next = cliWaitQueue.shift();
    if (next) next.resolve();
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

function getDaemonHomeArgs(): string[] {
  const home = process.env.PASEO_HOME?.trim();
  return home ? ["--home", home] : [];
}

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
  const serverVer = process.argv[1] ? await findDaemonServerVersion(process.argv[1]) : null;

  for (const envCandidate of [process.env.PASEO_BIN?.trim(), process.env.PASEO_CLI?.trim()]) {
    if (envCandidate && (await isExecutableFile(envCandidate))) {
      if (serverVer) {
        const cliVer = await readCandidateCliVersion(envCandidate);
        if (cliVer && cliVer !== serverVer) {
          console.warn(
            `[paseo-cindy-ui] CLI override ${envCandidate} version (${cliVer}) differs from daemon (${serverVer})`,
          );
        }
      }
      return { command: envCandidate, args: [] };
    }
  }

  const rawCandidates: string[] = [];
  const candidateNames =
    process.platform === "win32" ? ["paseo.exe", "paseo.cmd", "paseo.bat"] : ["paseo"];
  for (const dir of (process.env.PATH ?? "").split(delimiter)) {
    const cleanDir = dir.trim().replace(/^"(.*)"$/, "$1");
    if (!cleanDir) continue;
    for (const binName of candidateNames) {
      rawCandidates.push(join(cleanDir, binName));
    }
  }

  if (process.platform !== "win32") {
    rawCandidates.push(
      join(homedir(), ".local", "bin", "paseo"),
      "/Applications/Paseo.app/Contents/Resources/bin/paseo",
      "/opt/homebrew/bin/paseo",
      "/usr/local/bin/paseo",
    );
  }

  const seenRealPaths = new Set<string>();
  let fallbackCandidate: { command: string; version: string | null } | null = null;

  for (const candidate of rawCandidates) {
    if (!(await isExecutableFile(candidate))) continue;
    const real = await realpath(candidate).catch(() => candidate);
    if (seenRealPaths.has(real)) continue;
    seenRealPaths.add(real);

    if (!serverVer) {
      return { command: candidate, args: [] };
    }
    const cliVer = await readCandidateCliVersion(candidate);
    if (cliVer === serverVer) {
      return { command: candidate, args: [] };
    }
    if (!fallbackCandidate) {
      fallbackCandidate = { command: candidate, version: cliVer };
    }
  }

  const bundled = await resolveBundledHostCli(process.argv[1]);
  if (bundled) {
    return bundled;
  }

  if (fallbackCandidate) {
    if (serverVer && fallbackCandidate.version && fallbackCandidate.version !== serverVer) {
      console.warn(
        `[paseo-cindy-ui] Paseo CLI ${fallbackCandidate.command} version (${fallbackCandidate.version}) differs from daemon (${serverVer}); using as fallback`,
      );
    }
    return { command: fallbackCandidate.command, args: [] };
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

async function verifyLocalHost(
  paseo: ServerPaseoApi,
  hostId: string | undefined,
): Promise<string | null> {
  const normalizedHostId = hostId?.trim() ?? "";
  if (!normalizedHostId) {
    return "Local host verification required for permanent deletion";
  }
  try {
    const hostDirectory = await paseo.hosts.list();
    const selfServerId = hostDirectory.self?.serverId?.trim() ?? "";
    if (!selfServerId) {
      return "Local host verification required for permanent deletion";
    }
    if (selfServerId !== normalizedHostId) {
      return "Cross-host permanent deletion is not supported";
    }
    return null;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("[paseo-cindy-ui] failed to verify host ownership before delete:", err);
    return `Failed to verify host ownership: ${msg}`;
  }
}

async function listWorkspaceAgentIds(
  paseo: ServerPaseoApi,
  workspaceId: string,
): Promise<string[]> {
  const collected = new Set<string>();
  let cursor: string | undefined;
  let truncated = false;

  for (let page = 0; page < MAX_LIST_PAGES; page += 1) {
    const res = await paseo.agents.list({
      includeBackground: true,
      filter: {
        ...FULL_PASEO_AGENT_FILTER,
        workspaceId,
      },
      page: cursor ? { limit: PAGE_LIMIT, cursor } : { limit: PAGE_LIMIT },
    });

    for (const entry of res.entries) {
      if (entry.agent.workspaceId === workspaceId && entry.agent.id) {
        if (!isSafeEntityId(entry.agent.id)) {
          throw new Error(`Refusing permanent delete for invalid agent ID: ${entry.agent.id}`);
        }
        collected.add(entry.agent.id);
      }
    }

    const nextCursor = res.pageInfo.nextCursor;
    if (!res.pageInfo.hasMore) {
      break;
    }
    if (!nextCursor || page === MAX_LIST_PAGES - 1) {
      truncated = true;
      break;
    }
    cursor = nextCursor;
  }

  if (truncated) {
    throw new Error(TRUNCATED_LIST_ERROR);
  }

  return Array.from(collected);
}

async function inspectAgentArchivedState(
  paseo: ServerPaseoApi,
  agentId: string,
): Promise<"archived" | "active" | "missing"> {
  let refreshError: unknown = null;
  try {
    const snap = await paseo.agents.ref(agentId).refresh();
    if (snap?.agent) {
      if (snap.agent.id !== agentId) {
        throw new Error(`Agent ID mismatch: expected ${agentId}, received ${snap.agent.id}`);
      }
      return snap.agent.archivedAt ? "archived" : "active";
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (isNotFoundError(msg)) {
      return "missing";
    }
    refreshError = err;
  }

  // Fallback scan in case refresh() returned null (e.g. archived/internal/background session).
  let cursor: string | undefined;
  let truncated = false;
  for (let page = 0; page < MAX_LIST_PAGES; page += 1) {
    const res = await paseo.agents.list({
      includeBackground: true,
      filter: FULL_PASEO_AGENT_FILTER,
      page: cursor ? { limit: PAGE_LIMIT, cursor } : { limit: PAGE_LIMIT },
    });
    for (const entry of res.entries) {
      if (entry.agent.id === agentId) {
        return entry.agent.archivedAt ? "archived" : "active";
      }
    }
    const nextCursor = res.pageInfo.nextCursor;
    if (!res.pageInfo.hasMore) {
      break;
    }
    if (!nextCursor || page === MAX_LIST_PAGES - 1) {
      truncated = true;
      break;
    }
    cursor = nextCursor;
  }

  if (truncated) {
    throw new Error(TRUNCATED_LIST_ERROR);
  }

  if (refreshError !== null) {
    throw refreshError instanceof Error ? refreshError : new Error(String(refreshError));
  }

  return "missing";
}

async function verifyAgentExistsInConnectedDaemon(
  paseo: ServerPaseoApi,
  agentId: string,
): Promise<{ state: "exists" | "missing" | "unknown"; error?: string }> {
  try {
    const state = await inspectAgentArchivedState(paseo, agentId);
    return { state: state === "missing" ? "missing" : "exists" };
  } catch (err) {
    return { state: "unknown", error: err instanceof Error ? err.message : String(err) };
  }
}

function extractInspectedAgentId(stdout: string): string | null {
  try {
    const parsed = JSON.parse(stdout) as { id?: unknown; agent?: { id?: unknown } };
    if (typeof parsed?.id === "string" && parsed.id.trim()) return parsed.id.trim();
    if (typeof parsed?.agent?.id === "string" && parsed.agent.id.trim()) {
      return parsed.agent.id.trim();
    }
  } catch {
    // Ignore non-JSON preamble/output; exit code still verified lookup.
  }
  return null;
}

async function preflightWorkspaceCliHomeMatch(
  paseo: ServerPaseoApi,
  cli: CliCommand,
  homeArgs: readonly string[],
  env: NodeJS.ProcessEnv,
  agentList: readonly string[],
): Promise<string | null> {
  for (const agentId of agentList) {
    try {
      const res = await withCliSlot(() =>
        execCommand(
          cli.command,
          [...cli.args, "agent", "inspect", ...homeArgs, "--json", "--", agentId],
          { timeout: DELETE_TIMEOUT_MS, env },
        ),
      );
      const inspectedId = extractInspectedAgentId(res.stdout);
      if (inspectedId && inspectedId !== agentId) {
        return `Paseo CLI resolved unexpected agent ID (${inspectedId} !== ${agentId}); refusing delete`;
      }
      return null;
    } catch (err) {
      const msg = extractExecErrorMessage(err);
      if (isCliSpawnError(err, msg)) {
        cachedCliPromise = null;
        return msg;
      }
      if (isUnknownCommandError(msg)) {
        // Older CLI without `agent inspect`; fall back to post-delete verification.
        return null;
      }
      if (isNotFoundError(msg)) {
        const check = await verifyAgentExistsInConnectedDaemon(paseo, agentId);
        if (check.state === "exists") {
          return CLI_HOME_MISMATCH_ERROR;
        }
        if (check.state === "unknown") {
          return `Paseo CLI reported agent not found, and daemon verification failed: ${check.error ?? msg}`;
        }
        // Agent genuinely disappeared concurrently; probe next agent if any.
        continue;
      }
      return msg;
    }
  }
  return null;
}

async function execDeleteAgent(
  paseo: ServerPaseoApi,
  cli: CliCommand,
  homeArgs: readonly string[],
  env: NodeJS.ProcessEnv,
  agentId: string,
): Promise<{ deleted: boolean; error: string | null }> {
  try {
    // Omit `shell: false` so @getpaseo/plugin/server handles Windows .cmd/.bat shims safely.
    await withCliSlot(() =>
      execCommand(
        cli.command,
        [...cli.args, "agent", "delete", ...homeArgs, "--json", "--", agentId],
        { timeout: DELETE_TIMEOUT_MS, env },
      ),
    );
    return { deleted: true, error: null };
  } catch (err) {
    const msg = extractExecErrorMessage(err);
    if (isCliSpawnError(err, msg)) {
      cachedCliPromise = null;
      return { deleted: false, error: msg };
    }
    if (isNotFoundError(msg)) {
      const check = await verifyAgentExistsInConnectedDaemon(paseo, agentId);
      if (check.state === "exists") {
        return { deleted: false, error: CLI_HOME_MISMATCH_ERROR };
      }
      if (check.state === "unknown") {
        return {
          deleted: false,
          error: `Paseo CLI reported agent not found, and daemon verification failed: ${check.error ?? msg}`,
        };
      }
      return { deleted: false, error: null };
    }
    return { deleted: false, error: msg };
  }
}

async function runDeleteWorkspace(
  input: RpcInput<typeof deleteWorkspaceRpc>,
  paseo: ServerPaseoApi,
): Promise<WorkspaceDeleteOutput> {
  const { workspaceId, hostId } = input;
  if (!isSafeEntityId(workspaceId)) {
    return {
      ok: false,
      deletedAgentCount: 0,
      archivedWorkspace: false,
      error: "Invalid workspace ID",
      partialError: null,
    };
  }

  const hostError = await verifyLocalHost(paseo, hostId);
  if (hostError) {
    return {
      ok: false,
      deletedAgentCount: 0,
      archivedWorkspace: false,
      error: hostError,
      partialError: null,
    };
  }

  // Authoritatively enumerate every Paseo agent belonging to workspaceId on the server
  // (active, archived, background, internal, and subagents).
  let agentList: string[];
  try {
    agentList = await listWorkspaceAgentIds(paseo, workspaceId);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("[paseo-cindy-ui] failed to list agents for workspace:", err);
    return {
      ok: false,
      deletedAgentCount: 0,
      archivedWorkspace: false,
      error: `Failed to enumerate workspace agents: ${msg}`,
      partialError: null,
    };
  }

  // Verify CLI availability and PASEO_HOME parity BEFORE archiving when there are sessions
  // to hard-delete, so a missing or mismatched CLI never leaves the workspace archived.
  const cli = agentList.length > 0 ? await getPaseoCli() : null;
  if (agentList.length > 0 && !cli) {
    return {
      ok: false,
      deletedAgentCount: 0,
      archivedWorkspace: false,
      error: "Paseo CLI is not available on this host",
      partialError: null,
    };
  }

  const homeArgs = getDaemonHomeArgs();
  const env = buildCliEnv(cli?.command);
  if (cli && agentList.length > 0) {
    const preflightError = await preflightWorkspaceCliHomeMatch(
      paseo,
      cli,
      homeArgs,
      env,
      agentList,
    );
    if (preflightError) {
      return {
        ok: false,
        deletedAgentCount: 0,
        archivedWorkspace: false,
        error: preflightError,
        partialError: null,
      };
    }
  }

  // Desensitize workspace metadata before archiving so Paseo's native Archived workspaces
  // list no longer exposes the deleted conversation's custom title or pinned state.
  // Snapshot original values first so we can best-effort restore them if archive() fails.
  const workspaceRef = paseo.workspaces.ref(workspaceId);
  let previousTitle: string | null = null;
  let wasPinned = false;
  try {
    const workspaceSnap = await workspaceRef.refresh();
    if (workspaceSnap) {
      if (typeof workspaceSnap.title === "string" && workspaceSnap.title.length > 0) {
        previousTitle = workspaceSnap.title;
      }
      wasPinned = Boolean(workspaceSnap.pinnedAt);
    }
  } catch (err) {
    console.warn("[paseo-cindy-ui] failed to snapshot workspace before delete:", err);
  }

  let clearedWorkspaceTitle = false;
  try {
    await workspaceRef.setTitle(null);
    clearedWorkspaceTitle = true;
  } catch (err) {
    console.warn(
      "[paseo-cindy-ui] failed to clear workspace title before archive; continuing delete:",
      err,
    );
  }

  let clearedWorkspacePin = false;
  if (wasPinned) {
    try {
      await workspaceRef.setPinned(false);
      clearedWorkspacePin = true;
    } catch (err) {
      console.warn(
        "[paseo-cindy-ui] failed to clear workspace pin before archive; continuing delete:",
        err,
      );
    }
  }

  // Archive the workspace BEFORE hard-deleting its agents so a failed archive
  // never leaves an open workspace with destroyed sessions.
  let archivedWorkspace = false;
  let archiveError: string | null = null;
  try {
    const res = await workspaceRef.archive();
    if (res.error) {
      archiveError = res.error;
    } else {
      archivedWorkspace = true;
    }
  } catch (err) {
    archiveError = err instanceof Error ? err.message : String(err);
  }

  if (archiveError || !archivedWorkspace) {
    if (clearedWorkspaceTitle && previousTitle !== null) {
      try {
        await workspaceRef.setTitle(previousTitle);
      } catch (restoreErr) {
        console.warn(
          "[paseo-cindy-ui] failed to restore workspace title after archive failure:",
          restoreErr,
        );
      }
    }
    if (clearedWorkspacePin && wasPinned) {
      try {
        await workspaceRef.setPinned(true);
      } catch (restoreErr) {
        console.warn(
          "[paseo-cindy-ui] failed to restore workspace pin after archive failure:",
          restoreErr,
        );
      }
    }
    return {
      ok: false,
      deletedAgentCount: 0,
      archivedWorkspace: false,
      error: archiveError ?? "Failed to archive workspace before deleting sessions",
      partialError: null,
    };
  }

  if (!cli || agentList.length === 0) {
    return {
      ok: true,
      deletedAgentCount: 0,
      archivedWorkspace: true,
      error: null,
      partialError: null,
    };
  }

  let deletedAgentCount = 0;
  const failures: string[] = [];

  let cursor = 0;
  const workerCount = Math.min(MAX_CLI_CONCURRENCY, agentList.length);
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (cursor < agentList.length) {
        const agentId = agentList[cursor];
        cursor += 1;
        if (!agentId) continue;
        const result = await execDeleteAgent(paseo, cli, homeArgs, env, agentId);
        if (result.error) {
          failures.push(`${agentId}: ${result.error}`);
        } else if (result.deleted) {
          deletedAgentCount += 1;
        }
      }
    }),
  );

  const partialError = failures.length > 0 ? failures.join("; ") : null;
  if (failures.length > 0) {
    return {
      ok: false,
      deletedAgentCount,
      archivedWorkspace,
      error: failures[0] ?? "Failed to delete one or more workspace agents",
      partialError,
    };
  }

  return {
    ok: true,
    deletedAgentCount,
    archivedWorkspace,
    error: null,
    partialError: null,
  };
}

async function runDeleteAgent(
  input: RpcInput<typeof deleteAgentRpc>,
  paseo: ServerPaseoApi,
): Promise<AgentDeleteOutput> {
  const { agentId, hostId, archivedOnly } = input;
  if (!isSafeEntityId(agentId)) {
    return { ok: false, deletedAgentCount: 0, error: "Invalid agent ID" };
  }

  const hostError = await verifyLocalHost(paseo, hostId);
  if (hostError) {
    return { ok: false, deletedAgentCount: 0, error: hostError };
  }

  // Always verify exact agent ID existence against the connected daemon before calling CLI,
  // preventing `paseo agent delete` prefix matching even when `archivedOnly === false`.
  let state: "archived" | "active" | "missing";
  try {
    state = await inspectAgentArchivedState(paseo, agentId);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      deletedAgentCount: 0,
      error: `Failed to verify agent state: ${msg}`,
    };
  }
  if (state === "missing") {
    return { ok: true, deletedAgentCount: 0, error: null };
  }
  if (archivedOnly !== false && state === "active") {
    return {
      ok: false,
      deletedAgentCount: 0,
      error: "Conversation is no longer archived",
    };
  }

  const cli = await getPaseoCli();
  if (!cli) {
    return {
      ok: false,
      deletedAgentCount: 0,
      error: "Paseo CLI is not available on this host",
    };
  }

  const result = await execDeleteAgent(
    paseo,
    cli,
    getDaemonHomeArgs(),
    buildCliEnv(cli.command),
    agentId,
  );
  if (result.error) {
    return { ok: false, deletedAgentCount: 0, error: result.error };
  }

  return {
    ok: true,
    deletedAgentCount: result.deleted ? 1 : 0,
    error: null,
  };
}

export function handleDeleteWorkspace(
  input: RpcInput<typeof deleteWorkspaceRpc>,
  { paseo }: PluginHandlerContext,
): Promise<WorkspaceDeleteOutput> {
  const key = input.workspaceId;
  const existing = workspaceDeletesInFlight.get(key);
  if (existing) return existing;

  const work = runDeleteWorkspace(input, paseo).finally(() => {
    if (workspaceDeletesInFlight.get(key) === work) {
      workspaceDeletesInFlight.delete(key);
    }
  });
  workspaceDeletesInFlight.set(key, work);
  return work;
}

export function handleDeleteAgent(
  input: RpcInput<typeof deleteAgentRpc>,
  { paseo }: PluginHandlerContext,
): Promise<AgentDeleteOutput> {
  const key = input.agentId;
  const existing = agentDeletesInFlight.get(key);
  if (existing) return existing;

  const work = runDeleteAgent(input, paseo).finally(() => {
    if (agentDeletesInFlight.get(key) === work) {
      agentDeletesInFlight.delete(key);
    }
  });
  agentDeletesInFlight.set(key, work);
  return work;
}

export function clearDeleteServiceCaches(): void {
  cachedCliPromise = null;
  workspaceDeletesInFlight.clear();
  agentDeletesInFlight.clear();
  while (cliWaitQueue.length > 0) {
    const waiter = cliWaitQueue.shift();
    waiter?.reject(new Error("Plugin server is shutting down"));
  }
}
