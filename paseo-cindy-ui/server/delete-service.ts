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
 * - Every deletion executes strictly on explicit user click + confirmation, scoped to the local host.
 */

// Disallow leading '-' so CLI flags such as "--all" can never pass validation.
const SAFE_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const MAX_LIST_PAGES = 50;
const PAGE_LIMIT = 200;
const DELETE_TIMEOUT_MS = 15_000;
const MAX_CLI_CONCURRENCY = 4;
const MAX_CLI_QUEUE = 32;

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

function isNotFoundError(message: string): boolean {
  return /not found|no such agent|does not exist/i.test(message);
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

function buildCliEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  const paseoHome = process.env.PASEO_HOME?.trim();
  if (paseoHome) {
    env.PASEO_HOME = paseoHome;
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
  for (const envCandidate of [process.env.PASEO_BIN?.trim(), process.env.PASEO_CLI?.trim()]) {
    if (envCandidate && (await isExecutableFile(envCandidate))) {
      return { command: envCandidate, args: [] };
    }
  }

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

  if (process.platform !== "win32") {
    const knownPaths = [
      join(homedir(), ".local", "bin", "paseo"),
      "/Applications/Paseo.app/Contents/Resources/bin/paseo",
      "/opt/homebrew/bin/paseo",
      "/usr/local/bin/paseo",
    ];
    for (const candidate of knownPaths) {
      if (await isExecutableFile(candidate)) {
        return { command: candidate, args: [] };
      }
    }
  }

  return await resolveBundledHostCli(process.argv[1]);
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
  if (!hostId) return null;
  try {
    const hostDirectory = await paseo.hosts.list();
    if (hostDirectory.self.serverId && hostDirectory.self.serverId !== hostId) {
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

  for (let page = 0; page < MAX_LIST_PAGES; page += 1) {
    const res = await paseo.agents.list({
      includeBackground: true,
      filter: { includeArchived: true },
      page: cursor ? { limit: PAGE_LIMIT, cursor } : { limit: PAGE_LIMIT },
    });

    for (const entry of res.entries) {
      if (entry.agent.workspaceId === workspaceId && entry.agent.id && isSafeEntityId(entry.agent.id)) {
        collected.add(entry.agent.id);
      }
    }

    const nextCursor = res.pageInfo.nextCursor;
    if (!res.pageInfo.hasMore || !nextCursor) {
      break;
    }
    cursor = nextCursor;
  }

  return Array.from(collected);
}

async function inspectAgentArchivedState(
  paseo: ServerPaseoApi,
  agentId: string,
): Promise<"archived" | "active" | "missing"> {
  try {
    const snap = await paseo.agents.ref(agentId).refresh();
    if (snap?.agent) {
      return snap.agent.archivedAt ? "archived" : "active";
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (isNotFoundError(msg)) {
      return "missing";
    }
  }

  // Fallback scan in case refresh() returned null for an archived session.
  let cursor: string | undefined;
  for (let page = 0; page < MAX_LIST_PAGES; page += 1) {
    const res = await paseo.agents.list({
      includeBackground: true,
      filter: { includeArchived: true },
      page: cursor ? { limit: PAGE_LIMIT, cursor } : { limit: PAGE_LIMIT },
    });
    for (const entry of res.entries) {
      if (entry.agent.id === agentId) {
        return entry.agent.archivedAt ? "archived" : "active";
      }
    }
    const nextCursor = res.pageInfo.nextCursor;
    if (!res.pageInfo.hasMore || !nextCursor) {
      break;
    }
    cursor = nextCursor;
  }

  return "missing";
}

async function execDeleteAgent(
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
    const msg = err instanceof Error ? err.message : String(err);
    if (isNotFoundError(msg)) {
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

  // Authoritatively enumerate agents belonging to workspaceId on the server.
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

  // Verify CLI availability before archiving when there are sessions to hard-delete,
  // so a missing CLI doesn't silently leave the workspace archived without deleting sessions.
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

  // Archive the workspace BEFORE hard-deleting its agents so a failed archive
  // never leaves an open workspace with destroyed sessions.
  let archivedWorkspace = false;
  let archiveError: string | null = null;
  try {
    const res = await paseo.workspaces.ref(workspaceId).archive();
    if (res.error) {
      archiveError = res.error;
    } else {
      archivedWorkspace = true;
    }
  } catch (err) {
    archiveError = err instanceof Error ? err.message : String(err);
  }

  if (archiveError || !archivedWorkspace) {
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

  const homeArgs = getDaemonHomeArgs();
  const env = buildCliEnv();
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
        const result = await execDeleteAgent(cli, homeArgs, env, agentId);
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

  if (archivedOnly !== false) {
    let state: "archived" | "active" | "missing";
    try {
      state = await inspectAgentArchivedState(paseo, agentId);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        ok: false,
        deletedAgentCount: 0,
        error: `Failed to verify archived state: ${msg}`,
      };
    }
    if (state === "missing") {
      return { ok: true, deletedAgentCount: 0, error: null };
    }
    if (state === "active") {
      return {
        ok: false,
        deletedAgentCount: 0,
        error: "Conversation is no longer archived",
      };
    }
  }

  const cli = await getPaseoCli();
  if (!cli) {
    return {
      ok: false,
      deletedAgentCount: 0,
      error: "Paseo CLI is not available on this host",
    };
  }

  const result = await execDeleteAgent(cli, getDaemonHomeArgs(), buildCliEnv(), agentId);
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
