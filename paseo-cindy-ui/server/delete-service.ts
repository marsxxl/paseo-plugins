import type { RpcInput, RpcOutput } from "@getpaseo/plugin";
import { type PluginHandlerContext, execCommand } from "@getpaseo/plugin/server";
import { spawn } from "node:child_process";
import { constants, existsSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { access, mkdir, readFile, realpath, rename, stat, unlink, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import type {
  ArchivedEmptyWorkspaceSummary,
  deleteAgentRpc,
  deleteWorkspaceRpc,
  listDeletedWorkspacesRpc,
  purgeDeletedWorkspacesRpc,
} from "../shared/contracts";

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
const MAX_TOMBSTONE_IDS = 500;
const RESTART_HELPER_DELAY_MS = 300;
const RESTART_HELPER_TIMEOUT_MS = 30_000;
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
type ListDeletedWorkspacesOutput = RpcOutput<typeof listDeletedWorkspacesRpc>;
type PurgeDeletedWorkspacesOutput = RpcOutput<typeof purgeDeletedWorkspacesRpc>;

interface CliWaiter {
  resolve: () => void;
  reject: (err: Error) => void;
}

let cachedCliPromise: Promise<CliCommand | null> | null = null;
let activeCliCount = 0;
const cliWaitQueue: CliWaiter[] = [];
const workspaceDeletesInFlight = new Map<string, Promise<WorkspaceDeleteOutput>>();
const agentDeletesInFlight = new Map<string, Promise<AgentDeleteOutput>>();
let purgeInFlight: Promise<PurgeDeletedWorkspacesOutput> | null = null;
let tombstoneWriteQueue: Promise<void> = Promise.resolve();
let sawLocalCredentialAtBoot = false;
let explicitPurgeArmedUntil = 0;
const EXPLICIT_PURGE_ARM_WINDOW_MS = 30_000;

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

function expandHomePrefix(rawPath: string): string {
  const trimmed = rawPath.trim();
  if (trimmed === "~") return homedir();
  if (trimmed.startsWith("~/") || trimmed.startsWith("~\\")) {
    return join(homedir(), trimmed.slice(2));
  }
  return trimmed;
}

function buildCliEnv(command?: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  // Avoid TARGET_AMBIGUOUS / TCP redirect under Paseo v0.22.0+ private local IPC.
  delete env.PASEO_HOST;
  const paseoHome = process.env.PASEO_HOME?.trim();
  if (paseoHome) {
    env.PASEO_HOME = expandHomePrefix(paseoHome);
  }
  if (command === process.execPath) {
    env.ELECTRON_RUN_AS_NODE = "1";
  }
  return env;
}

function getDaemonHomeArgs(): string[] {
  const home = process.env.PASEO_HOME?.trim();
  return home ? ["--home", expandHomePrefix(home)] : [];
}

function resolvePaseoHomeDir(): string {
  const home = process.env.PASEO_HOME?.trim();
  return home ? expandHomePrefix(home) : join(homedir(), ".paseo");
}

function getTombstoneFilePath(paseoHome: string): string {
  return join(paseoHome, "plugin-data", "paseo-cindy-ui", "deleted-workspaces.json");
}

function getPersistedWorkspacesFilePath(paseoHome: string): string {
  const v2Path = join(paseoHome, "projects", "workspaces.v2.json");
  if (existsSync(v2Path)) return v2Path;
  return join(paseoHome, "projects", "workspaces.json");
}

function normalizeTombstoneIds(raw: unknown): string[] {
  const list = Array.isArray(raw)
    ? raw
    : raw && typeof raw === "object" && Array.isArray((raw as { workspaceIds?: unknown }).workspaceIds)
      ? (raw as { workspaceIds: unknown[] }).workspaceIds
      : [];
  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const item of list) {
    if (typeof item !== "string") continue;
    const id = item.trim();
    if (!isSafeEntityId(id) || seen.has(id)) continue;
    seen.add(id);
    ordered.push(id);
  }
  return ordered.length > MAX_TOMBSTONE_IDS
    ? ordered.slice(ordered.length - MAX_TOMBSTONE_IDS)
    : ordered;
}

async function readTombstoneIds(paseoHome: string): Promise<string[]> {
  try {
    const raw = await readFile(getTombstoneFilePath(paseoHome), "utf8");
    return normalizeTombstoneIds(JSON.parse(raw));
  } catch {
    return [];
  }
}

async function writeJsonAtomic(filePath: string, data: unknown): Promise<void> {
  await mkdir(dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.tmp.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}`;
  const payload = `${JSON.stringify(data, null, 2)}\n`;
  try {
    await writeFile(tmpPath, payload, "utf8");
    await rename(tmpPath, filePath);
  } catch (err) {
    await unlink(tmpPath).catch(() => undefined);
    throw err;
  }
}

function enqueueTombstoneMutation<T>(fn: () => Promise<T>): Promise<T> {
  const run = tombstoneWriteQueue.then(fn, fn);
  tombstoneWriteQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

async function recordTombstoneWorkspaceId(workspaceId: string): Promise<void> {
  if (!isSafeEntityId(workspaceId)) return;
  const paseoHome = resolvePaseoHomeDir();
  await enqueueTombstoneMutation(async () => {
    const existing = await readTombstoneIds(paseoHome);
    const next = existing.filter((id) => id !== workspaceId);
    next.push(workspaceId);
    const bounded =
      next.length > MAX_TOMBSTONE_IDS ? next.slice(next.length - MAX_TOMBSTONE_IDS) : next;
    await writeJsonAtomic(getTombstoneFilePath(paseoHome), {
      version: 1,
      workspaceIds: bounded,
    });
  });
}

async function replaceTombstoneWorkspaceIds(nextIds: readonly string[]): Promise<void> {
  const paseoHome = resolvePaseoHomeDir();
  await enqueueTombstoneMutation(async () => {
    const bounded = normalizeTombstoneIds(nextIds);
    await writeJsonAtomic(getTombstoneFilePath(paseoHome), {
      version: 1,
      workspaceIds: bounded,
    });
  });
}

interface PersistedWorkspaceRow {
  readonly workspaceId?: unknown;
  readonly archivedAt?: unknown;
  readonly [key: string]: unknown;
}

async function readPersistedWorkspaces(paseoHome: string): Promise<PersistedWorkspaceRow[] | null> {
  try {
    const raw = await readFile(getPersistedWorkspacesFilePath(paseoHome), "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PersistedWorkspaceRow[]) : null;
  } catch {
    return null;
  }
}

function isPersistedArchivedWorkspace(row: PersistedWorkspaceRow): row is PersistedWorkspaceRow & {
  workspaceId: string;
  archivedAt: string;
} {
  return (
    typeof row.workspaceId === "string" &&
    isSafeEntityId(row.workspaceId) &&
    typeof row.archivedAt === "string" &&
    row.archivedAt.trim().length > 0
  );
}

async function collectWorkspaceIdsWithUserAgents(
  paseo: ServerPaseoApi,
): Promise<Set<string> | null> {
  const wsIds = new Set<string>();
  let cursor: string | undefined;
  let truncated = false;

  for (let page = 0; page < MAX_LIST_PAGES; page += 1) {
    const res = await paseo.agents.list({
      includeBackground: true,
      filter: FULL_PASEO_AGENT_FILTER,
      page: cursor ? { limit: PAGE_LIMIT, cursor } : { limit: PAGE_LIMIT },
    });

    for (const entry of res.entries) {
      const agent = entry.agent;
      if (agent.background || (agent as { internal?: boolean }).internal) continue;
      if (typeof agent.workspaceId === "string" && agent.workspaceId.trim().length > 0) {
        wsIds.add(agent.workspaceId.trim());
      }
    }

    const nextCursor = res.pageInfo.nextCursor;
    if (!res.pageInfo.hasMore) break;
    if (!nextCursor || page === MAX_LIST_PAGES - 1) {
      truncated = true;
      break;
    }
    cursor = nextCursor;
  }

  return truncated ? null : wsIds;
}

async function resolveArchivedShells(
  paseoHome: string,
  paseo: ServerPaseoApi,
  options?: { readonly includeOrphans?: boolean },
): Promise<{
  workspaceIds: string[];
  purgeableCount: number;
  orphanEmptyWorkspaces: ArchivedEmptyWorkspaceSummary[];
}> {
  const includeOrphans = options?.includeOrphans === true;
  const persisted = await readPersistedWorkspaces(paseoHome);
  const storedIds = await readTombstoneIds(paseoHome);
  if (!persisted) {
    return {
      workspaceIds: storedIds,
      purgeableCount: 0,
      orphanEmptyWorkspaces: [],
    };
  }

  const archivedRows: Array<PersistedWorkspaceRow & { workspaceId: string; archivedAt: string }> = [];
  const archivedIdSet = new Set<string>();
  for (const row of persisted) {
    if (isPersistedArchivedWorkspace(row)) {
      archivedRows.push(row);
      archivedIdSet.add(row.workspaceId);
    }
  }

  // Pure read: never mutate deleted-workspaces.json as a side effect of listing.
  const activeTombstones = storedIds.filter((id) => archivedIdSet.has(id));
  const tombstoneSet = new Set(activeTombstones);

  let orphanEmptyWorkspaces: ArchivedEmptyWorkspaceSummary[] = [];
  if (includeOrphans) {
    const candidateOrphans = archivedRows.filter(
      (row) => !tombstoneSet.has(row.workspaceId) && row.background !== true,
    );
    if (candidateOrphans.length > 0) {
      try {
        const userAgentWsIds = await collectWorkspaceIdsWithUserAgents(paseo);
        if (userAgentWsIds !== null) {
          const empties: ArchivedEmptyWorkspaceSummary[] = [];
          for (const row of candidateOrphans) {
            if (userAgentWsIds.has(row.workspaceId)) continue;
            const displayName =
              typeof row.displayName === "string" && row.displayName.trim().length > 0
                ? row.displayName.trim()
                : row.workspaceId;
            const title =
              typeof row.title === "string" && row.title.trim().length > 0 ? row.title.trim() : null;
            const cwd =
              typeof row.cwd === "string" && row.cwd.trim().length > 0 ? row.cwd.trim() : null;
            const branch =
              typeof row.branch === "string" && row.branch.trim().length > 0
                ? row.branch.trim()
                : null;
            empties.push({
              workspaceId: row.workspaceId,
              displayName,
              title,
              cwd,
              branch,
              archivedAt: row.archivedAt,
            });
          }
          empties.sort((a, b) => (Date.parse(b.archivedAt) || 0) - (Date.parse(a.archivedAt) || 0));
          orphanEmptyWorkspaces =
            empties.length > MAX_TOMBSTONE_IDS ? empties.slice(0, MAX_TOMBSTONE_IDS) : empties;
        }
      } catch (err) {
        console.warn("[paseo-cindy-ui] failed to detect orphan empty archived workspaces:", err);
      }
    }
  }

  return {
    workspaceIds: activeTombstones,
    // Only explicitly user-deleted tombstones are eligible for default physical purge;
    // un-deleted empty archived workspaces (e.g. terminal-only workspaces) are never auto-wiped.
    purgeableCount: activeTombstones.length,
    orphanEmptyWorkspaces,
  };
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
): Promise<{ state: "archived" | "active" | "missing"; workspaceId: string | null }> {
  let refreshError: unknown = null;
  try {
    const snap = await paseo.agents.ref(agentId).refresh();
    if (snap?.agent) {
      if (snap.agent.id !== agentId) {
        throw new Error(`Agent ID mismatch: expected ${agentId}, received ${snap.agent.id}`);
      }
      return {
        state: snap.agent.archivedAt ? "archived" : "active",
        workspaceId: snap.agent.workspaceId ?? null,
      };
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (isNotFoundError(msg)) {
      return { state: "missing", workspaceId: null };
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
        return {
          state: entry.agent.archivedAt ? "archived" : "active",
          workspaceId: entry.agent.workspaceId ?? null,
        };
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

  return { state: "missing", workspaceId: null };
}

async function verifyAgentExistsInConnectedDaemon(
  paseo: ServerPaseoApi,
  agentId: string,
): Promise<{ state: "exists" | "missing" | "unknown"; error?: string }> {
  try {
    const { state } = await inspectAgentArchivedState(paseo, agentId);
    return { state: state === "missing" ? "missing" : "exists" };
  } catch (err) {
    return { state: "unknown", error: err instanceof Error ? err.message : String(err) };
  }
}

function extractInspectedAgentId(stdout: string): string | null {
  try {
    const parsed = JSON.parse(stdout) as unknown;
    if (Array.isArray(parsed)) {
      for (const entry of parsed) {
        if (!entry || typeof entry !== "object") continue;
        const rec = entry as { key?: unknown; value?: unknown };
        if (
          typeof rec.key === "string" &&
          rec.key.trim().toLowerCase() === "id" &&
          typeof rec.value === "string" &&
          rec.value.trim()
        ) {
          return rec.value.trim();
        }
      }
      return null;
    }
    if (parsed && typeof parsed === "object") {
      const rec = parsed as {
        id?: unknown;
        Id?: unknown;
        agent?: { id?: unknown; Id?: unknown };
      };
      if (typeof rec.id === "string" && rec.id.trim()) return rec.id.trim();
      if (typeof rec.Id === "string" && rec.Id.trim()) return rec.Id.trim();
      if (typeof rec.agent?.id === "string" && rec.agent.id.trim()) {
        return rec.agent.id.trim();
      }
      if (typeof rec.agent?.Id === "string" && rec.agent.Id.trim()) {
        return rec.agent.Id.trim();
      }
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
  let alreadyArchived = false;
  try {
    const workspaceSnap = await workspaceRef.refresh();
    if (workspaceSnap) {
      if (typeof workspaceSnap.title === "string" && workspaceSnap.title.length > 0) {
        previousTitle = workspaceSnap.title;
      }
      wasPinned = Boolean(workspaceSnap.pinnedAt);
      alreadyArchived = Boolean(
        (workspaceSnap as { archivedAt?: string | null }).archivedAt,
      );
    }
  } catch (err) {
    console.warn("[paseo-cindy-ui] failed to snapshot workspace before delete:", err);
  }

  if (!alreadyArchived) {
    const persisted = await readPersistedWorkspaces(resolvePaseoHomeDir());
    if (
      persisted?.some(
        (row) => isPersistedArchivedWorkspace(row) && row.workspaceId === workspaceId,
      )
    ) {
      alreadyArchived = true;
    }
  }

  let clearedWorkspaceTitle = false;
  if (!alreadyArchived || previousTitle !== null) {
    try {
      await workspaceRef.setTitle(null);
      clearedWorkspaceTitle = true;
    } catch (err) {
      console.warn(
        "[paseo-cindy-ui] failed to clear workspace title before archive; continuing delete:",
        err,
      );
    }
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
  // never leaves an open workspace with destroyed sessions. Skip archive() when
  // deleting an already-archived empty workspace shell.
  // Permanent delete already required explicit hold-to-confirm after warnings, so pass `{ force: true }`.
  let archivedWorkspace = alreadyArchived;
  let archiveError: string | null = null;
  if (!alreadyArchived) {
    try {
      const res = await workspaceRef.archive({ force: true });
      if (res.error) {
        archiveError = res.error;
      } else if (!res.archivedAt) {
        const warningSummary = Array.isArray(res.warnings)
          ? res.warnings
              .map((w) => (typeof w?.message === "string" ? w.message.trim() : ""))
              .filter(Boolean)
              .join("; ")
          : "";
        archiveError = warningSummary
          ? `Workspace archive blocked: ${warningSummary}`
          : "Workspace archive did not complete";
      } else {
        archivedWorkspace = true;
      }
    } catch (err) {
      archiveError = err instanceof Error ? err.message : String(err);
    }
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
    await recordTombstoneWorkspaceId(workspaceId).catch((err) => {
      console.warn("[paseo-cindy-ui] failed to persist deleted workspace tombstone:", err);
    });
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

  await recordTombstoneWorkspaceId(workspaceId).catch((err) => {
    console.warn("[paseo-cindy-ui] failed to persist deleted workspace tombstone:", err);
  });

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
  let inspected: { state: "archived" | "active" | "missing"; workspaceId: string | null };
  try {
    inspected = await inspectAgentArchivedState(paseo, agentId);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      deletedAgentCount: 0,
      autoTombstonedWorkspaceId: null,
      error: `Failed to verify agent state: ${msg}`,
    };
  }
  if (inspected.state === "missing") {
    return { ok: true, deletedAgentCount: 0, autoTombstonedWorkspaceId: null, error: null };
  }
  if (archivedOnly !== false && inspected.state === "active") {
    return {
      ok: false,
      deletedAgentCount: 0,
      autoTombstonedWorkspaceId: null,
      error: "Conversation is no longer archived",
    };
  }

  const cli = await getPaseoCli();
  if (!cli) {
    return {
      ok: false,
      deletedAgentCount: 0,
      autoTombstonedWorkspaceId: null,
      error: "Paseo CLI is not available on this host",
    };
  }

  const homeArgs = getDaemonHomeArgs();
  const env = buildCliEnv(cli.command);
  const result = await execDeleteAgent(paseo, cli, homeArgs, env, agentId);
  if (result.error) {
    return { ok: false, deletedAgentCount: 0, autoTombstonedWorkspaceId: null, error: result.error };
  }

  // If this was the last user conversation inside an already-archived workspace, clean up any
  // stray background helper agents and tombstone the empty workspace shell so Command Center
  // never accumulates a leftover orphan entry.
  let autoTombstonedWorkspaceId: string | null = null;
  const ownerWsId = inspected.workspaceId;
  if (ownerWsId && isSafeEntityId(ownerWsId)) {
    try {
      const persisted = await readPersistedWorkspaces(resolvePaseoHomeDir());
      const isArchivedOwner = Boolean(
        persisted?.some(
          (row) => isPersistedArchivedWorkspace(row) && row.workspaceId === ownerWsId,
        ),
      );
      if (isArchivedOwner) {
        const remaining = await listWorkspaceAgentSummaries(paseo, ownerWsId);
        const hasUserAgent = remaining.some((a) => !a.background && !a.internal);
        if (!hasUserAgent) {
          let strayFailed = false;
          for (const stray of remaining) {
            const del = await execDeleteAgent(paseo, cli, homeArgs, env, stray.id);
            if (del.error) {
              console.warn(
                `[paseo-cindy-ui] failed to clean stray background agent ${stray.id}:`,
                del.error,
              );
              strayFailed = true;
              break;
            }
          }
          if (!strayFailed) {
            await recordTombstoneWorkspaceId(ownerWsId);
            autoTombstonedWorkspaceId = ownerWsId;
          }
        }
      }
    } catch (err) {
      console.warn("[paseo-cindy-ui] post-delete empty workspace check skipped:", err);
    }
  }

  return {
    ok: true,
    deletedAgentCount: result.deleted ? 1 : 0,
    autoTombstonedWorkspaceId,
    error: null,
  };
}

interface WorkspaceAgentSummary {
  readonly id: string;
  readonly background: boolean;
  readonly internal: boolean;
}

async function listWorkspaceAgentSummaries(
  paseo: ServerPaseoApi,
  workspaceId: string,
): Promise<WorkspaceAgentSummary[]> {
  const collected = new Map<string, WorkspaceAgentSummary>();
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
          throw new Error(`Invalid agent ID: ${entry.agent.id}`);
        }
        collected.set(entry.agent.id, {
          id: entry.agent.id,
          background: Boolean(entry.agent.background),
          internal: Boolean((entry.agent as { internal?: boolean }).internal),
        });
      }
    }

    const nextCursor = res.pageInfo.nextCursor;
    if (!res.pageInfo.hasMore) break;
    if (!nextCursor || page === MAX_LIST_PAGES - 1) {
      truncated = true;
      break;
    }
    cursor = nextCursor;
  }

  if (truncated) {
    throw new Error(TRUNCATED_LIST_ERROR);
  }
  return Array.from(collected.values());
}

async function countActiveRunningAgents(paseo: ServerPaseoApi): Promise<number> {
  let runningCount = 0;
  let cursor: string | undefined;
  let truncated = false;

  for (let page = 0; page < MAX_LIST_PAGES; page += 1) {
    const res = await paseo.agents.list({
      includeBackground: true,
      filter: {
        includeArchived: false,
        includeBackground: true,
        includeInternal: true,
        excludeSubagents: false,
      },
      page: cursor ? { limit: PAGE_LIMIT, cursor } : { limit: PAGE_LIMIT },
    });

    for (const entry of res.entries) {
      const status = entry.agent.status;
      if (status === "running" || status === "initializing") {
        runningCount += 1;
      }
    }

    const nextCursor = res.pageInfo.nextCursor;
    if (!res.pageInfo.hasMore) break;
    if (!nextCursor || page === MAX_LIST_PAGES - 1) {
      truncated = true;
      break;
    }
    cursor = nextCursor;
  }

  if (truncated) {
    throw new Error("Agent list truncated while checking active tasks");
  }
  return runningCount;
}

// Detached daemon restart helper: ONLY invokes `paseo restart`.
// Never modifies `workspaces.v2.json` / `workspaces.json` concurrently while the daemon is live —
// physical removal runs inside `flushDeletedWorkspacesOnDaemonShutdown()` during Paseo's
// post-freeze shutdown hook (`pluginRuntime.stopAllPlugins()`), eliminating live-cache overwrite
// races and resurrection on failure.
const DETACHED_PURGE_RESTART_SCRIPT = [
  'const { execFileSync } = require("node:child_process");',
  "const delayMs = Number(process.env.CINDY_PURGE_DELAY_MS || 300);",
  "const timeoutMs = Number(process.env.CINDY_PURGE_TIMEOUT_MS || 30000);",
  "const cliCmd = process.env.CINDY_PURGE_CLI_CMD || '';",
  "const cliArgs = JSON.parse(process.env.CINDY_PURGE_CLI_ARGS || '[]');",
  "function quoteWinArg(v) { return '\"' + String(v).replace(/\"/g, '\"\"') + '\"'; }",
  "setTimeout(() => {",
  "  try {",
  "    if (cliCmd) {",
  "      const childEnv = { ...process.env };",
  "      delete childEnv.CINDY_PURGE_DELAY_MS;",
  "      delete childEnv.CINDY_PURGE_TIMEOUT_MS;",
  "      delete childEnv.CINDY_PURGE_CLI_CMD;",
  "      delete childEnv.CINDY_PURGE_CLI_ARGS;",
  "      if (cliCmd !== process.execPath) delete childEnv.ELECTRON_RUN_AS_NODE;",
  "      const isWinBatch = process.platform === 'win32' && /\\.(cmd|bat)$/i.test(cliCmd);",
  "      if (isWinBatch) {",
  "        const comspec = childEnv.ComSpec || 'cmd.exe';",
  "        const cmdLine = '\"' + [cliCmd, ...cliArgs].map(quoteWinArg).join(' ') + '\"';",
  '        execFileSync(comspec, ["/d", "/s", "/c", cmdLine], { timeout: timeoutMs, stdio: "ignore", env: childEnv, windowsHide: true, windowsVerbatimArguments: true });',
  "      } else {",
  '        execFileSync(cliCmd, cliArgs, { timeout: timeoutMs, stdio: "ignore", env: childEnv, windowsHide: true });',
  "      }",
  "    }",
  "  } catch (err) {",
  '    console.error("[paseo-cindy-ui] detached daemon restart failed:", err && err.message ? err.message : String(err));',
  "  }",
  "  process.exit(0);",
  "}, delayMs);",
].join("\n");

function spawnDetachedDaemonRestart(
  cli: CliCommand,
  homeArgs: readonly string[],
  env: NodeJS.ProcessEnv,
): void {
  const helperEnv: NodeJS.ProcessEnv = {
    ...env,
    ELECTRON_RUN_AS_NODE: "1",
    CINDY_PURGE_DELAY_MS: String(RESTART_HELPER_DELAY_MS),
    CINDY_PURGE_TIMEOUT_MS: String(RESTART_HELPER_TIMEOUT_MS),
    CINDY_PURGE_CLI_CMD: cli.command,
    CINDY_PURGE_CLI_ARGS: JSON.stringify([...cli.args, "restart", ...homeArgs]),
  };
  const child = spawn(process.execPath, ["-e", DETACHED_PURGE_RESTART_SCRIPT], {
    detached: true,
    stdio: "ignore",
    env: helperEnv,
    windowsHide: true,
  });
  child.unref();
}

async function runPurgeDeletedWorkspaces(
  input: RpcInput<typeof purgeDeletedWorkspacesRpc>,
  paseo: ServerPaseoApi,
): Promise<PurgeDeletedWorkspacesOutput> {
  if (!input.hostId) {
    return {
      ok: false,
      purgedWorkspaceCount: 0,
      deletedAgentCount: 0,
      restartingDaemon: false,
      errorCode: "host_mismatch",
      error: "Host verification is required for physical workspace cleanup",
    };
  }
  const hostError = await verifyLocalHost(paseo, input.hostId);
  if (hostError) {
    return {
      ok: false,
      purgedWorkspaceCount: 0,
      deletedAgentCount: 0,
      restartingDaemon: false,
      errorCode: "host_mismatch",
      error: hostError,
    };
  }

  let runningCount = 0;
  try {
    runningCount = await countActiveRunningAgents(paseo);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      purgedWorkspaceCount: 0,
      deletedAgentCount: 0,
      restartingDaemon: false,
      errorCode: null,
      error: `Failed to verify running tasks before purge: ${msg}`,
    };
  }
  if (runningCount > 0) {
    return {
      ok: false,
      purgedWorkspaceCount: 0,
      deletedAgentCount: 0,
      restartingDaemon: false,
      errorCode: "running_agents",
      error: `Cannot purge while ${runningCount} active conversation(s) are running`,
    };
  }

  const includeOrphanEmpty = input.includeOrphanEmpty === true;
  const paseoHome = resolvePaseoHomeDir();
  const shells = await resolveArchivedShells(paseoHome, paseo, {
    includeOrphans: includeOrphanEmpty,
  });
  const candidateIds = includeOrphanEmpty
    ? Array.from(
        new Set([
          ...shells.workspaceIds,
          ...shells.orphanEmptyWorkspaces.map((item) => item.workspaceId),
        ]),
      )
    : [...shells.workspaceIds];
  if (candidateIds.length === 0) {
    return {
      ok: true,
      purgedWorkspaceCount: 0,
      deletedAgentCount: 0,
      restartingDaemon: false,
      errorCode: null,
      error: null,
    };
  }

  const cli = await getPaseoCli();
  if (!cli) {
    return {
      ok: false,
      purgedWorkspaceCount: 0,
      deletedAgentCount: 0,
      restartingDaemon: false,
      errorCode: "cli_unavailable",
      error: "Paseo CLI is not available on this host",
    };
  }

  const homeArgs = getDaemonHomeArgs();
  const env = buildCliEnv(cli.command);
  const existingTombstoneSet = new Set(shells.workspaceIds);
  const verifiedPurgeIds: string[] = [];
  const retainedTombstoneIds: string[] = [];
  let deletedAgentCount = 0;

  for (const wsId of candidateIds) {
    let summaries: WorkspaceAgentSummary[];
    try {
      summaries = await listWorkspaceAgentSummaries(paseo, wsId);
    } catch (err) {
      console.warn(`[paseo-cindy-ui] skipping purge for ${wsId}; agent check failed:`, err);
      if (existingTombstoneSet.has(wsId)) retainedTombstoneIds.push(wsId);
      continue;
    }

    // Safety guard: never physically drop a workspace that still owns a real user conversation.
    const hasUserAgent = summaries.some((agent) => !agent.background && !agent.internal);
    if (hasUserAgent) {
      continue;
    }

    let strayDeleteFailed = false;
    for (const stray of summaries) {
      const del = await execDeleteAgent(paseo, cli, homeArgs, env, stray.id);
      if (del.error) {
        console.warn(`[paseo-cindy-ui] failed to clean stray background agent ${stray.id}:`, del.error);
        strayDeleteFailed = true;
        break;
      }
      if (del.deleted) {
        deletedAgentCount += 1;
      }
    }
    if (strayDeleteFailed) {
      if (existingTombstoneSet.has(wsId)) retainedTombstoneIds.push(wsId);
      continue;
    }

    verifiedPurgeIds.push(wsId);
  }

  if (verifiedPurgeIds.length === 0) {
    await replaceTombstoneWorkspaceIds(retainedTombstoneIds).catch(() => undefined);
    return {
      ok: true,
      purgedWorkspaceCount: 0,
      deletedAgentCount,
      restartingDaemon: false,
      errorCode: null,
      error: null,
    };
  }

  const currentRows = await readPersistedWorkspaces(paseoHome);
  if (!currentRows) {
    return {
      ok: false,
      purgedWorkspaceCount: 0,
      deletedAgentCount,
      restartingDaemon: false,
      errorCode: null,
      error: "Unable to read persisted workspaces file (workspaces.v2.json / workspaces.json)",
    };
  }

  const purgeSet = new Set(verifiedPurgeIds);
  const actuallyPurgeableIds: string[] = [];
  for (const row of currentRows) {
    if (isPersistedArchivedWorkspace(row) && purgeSet.has(row.workspaceId)) {
      actuallyPurgeableIds.push(row.workspaceId);
    }
  }

  if (actuallyPurgeableIds.length === 0) {
    await replaceTombstoneWorkspaceIds(retainedTombstoneIds).catch(() => undefined);
    return {
      ok: true,
      purgedWorkspaceCount: 0,
      deletedAgentCount,
      restartingDaemon: false,
      errorCode: null,
      error: null,
    };
  }

  // Re-check right before restarting in case the user started a conversation while stray cleanup ran.
  try {
    const runningNow = await countActiveRunningAgents(paseo);
    if (runningNow > 0) {
      return {
        ok: false,
        purgedWorkspaceCount: 0,
        deletedAgentCount,
        restartingDaemon: false,
        errorCode: "running_agents",
        error: `Cannot purge while ${runningNow} active conversation(s) are running`,
      };
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      purgedWorkspaceCount: 0,
      deletedAgentCount,
      restartingDaemon: false,
      errorCode: null,
      error: `Failed to verify running tasks before purge: ${msg}`,
    };
  }

  // Persist verified purge IDs in deleted-workspaces.json (never clear prematurely and never
  // write workspaces.v2.json / workspaces.json while the daemon is live).
  // `flushDeletedWorkspacesOnDaemonShutdown()` atomically removes them during Paseo's post-freeze
  // shutdown hook and prunes deleted-workspaces.json only after the workspaces file is safely written.
  const pendingTombstones = Array.from(new Set([...retainedTombstoneIds, ...actuallyPurgeableIds]));
  try {
    await replaceTombstoneWorkspaceIds(pendingTombstones);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      purgedWorkspaceCount: 0,
      deletedAgentCount,
      restartingDaemon: false,
      errorCode: null,
      error: `Failed to persist pending purge list: ${msg}`,
    };
  }

  explicitPurgeArmedUntil = Date.now() + EXPLICIT_PURGE_ARM_WINDOW_MS;
  try {
    spawnDetachedDaemonRestart(cli, homeArgs, env);
  } catch (err) {
    explicitPurgeArmedUntil = 0;
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      purgedWorkspaceCount: 0,
      deletedAgentCount,
      restartingDaemon: false,
      errorCode: null,
      error: `Failed to trigger daemon restart for purge: ${msg}`,
    };
  }

  return {
    ok: true,
    purgedWorkspaceCount: actuallyPurgeableIds.length,
    deletedAgentCount,
    restartingDaemon: true,
    errorCode: null,
    error: null,
  };
}

export function handleListDeletedWorkspaces(
  input: RpcInput<typeof listDeletedWorkspacesRpc>,
  ctx: PluginHandlerContext,
): Promise<ListDeletedWorkspacesOutput> {
  return resolveArchivedShells(resolvePaseoHomeDir(), ctx.paseo, {
    includeOrphans: input.includeOrphans === true,
  });
}

export function handlePurgeDeletedWorkspaces(
  input: RpcInput<typeof purgeDeletedWorkspacesRpc>,
  { paseo }: PluginHandlerContext,
): Promise<PurgeDeletedWorkspacesOutput> {
  if (purgeInFlight) return purgeInFlight;
  const work = runPurgeDeletedWorkspaces(input, paseo).finally(() => {
    if (purgeInFlight === work) {
      purgeInFlight = null;
    }
  });
  purgeInFlight = work;
  return work;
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

export function initDeleteServiceLifecycle(): void {
  try {
    sawLocalCredentialAtBoot = existsSync(join(resolvePaseoHomeDir(), "local-credential"));
  } catch {
    sawLocalCredentialAtBoot = false;
  }
}

function writeJsonAtomicSync(filePath: string, data: unknown): void {
  const tmpPath = `${filePath}.cindy-shutdown.${process.pid}.${Date.now()}`;
  const payload = `${JSON.stringify(data, null, 2)}\n`;
  try {
    writeFileSync(tmpPath, payload, "utf8");
    renameSync(tmpPath, filePath);
  } catch (err) {
    try {
      unlinkSync(tmpPath);
    } catch {
      // Ignore cleanup errors for temp file.
    }
    throw err;
  }
}

/**
 * Zero-race physical cleanup on Paseo daemon shutdown / restart.
 * Paseo v0.22.0+ removed `local-credential` and runs `pluginRuntime.stopAllPlugins()` AFTER
 * `workspaceReconciliation.dispose()`, `wsServer.prepareForShutdown()`, and `closeAllAgents()`.
 * To guarantee zero race during hot `plugin reload` / `disable` while remaining 100% reliable on
 * explicit "Purge now" restarts (plus pre-0.22 automatic quit/restart fallback), only flush when:
 * 1) `runPurgeDeletedWorkspaces` armed `explicitPurgeArmedUntil` right before spawning `paseo restart`, OR
 * 2) pre-0.22 `local-credential` was present at boot and has now been deleted by daemon shutdown.
 */
export function flushDeletedWorkspacesOnDaemonShutdown(): void {
  const armedForExplicitPurge = explicitPurgeArmedUntil > Date.now();
  try {
    const paseoHome = resolvePaseoHomeDir();
    const legacyDaemonShuttingDown =
      sawLocalCredentialAtBoot && !existsSync(join(paseoHome, "local-credential"));
    if (!armedForExplicitPurge && !legacyDaemonShuttingDown) return;
    explicitPurgeArmedUntil = 0;

    const tombstonePath = getTombstoneFilePath(paseoHome);
    if (!existsSync(tombstonePath)) return;
    const tombstoneIds = normalizeTombstoneIds(JSON.parse(readFileSync(tombstonePath, "utf8")));
    if (tombstoneIds.length === 0) return;

    const workspacesPath = getPersistedWorkspacesFilePath(paseoHome);
    if (!existsSync(workspacesPath)) return;
    const parsed = JSON.parse(readFileSync(workspacesPath, "utf8"));
    if (!Array.isArray(parsed)) return;

    const targetSet = new Set(tombstoneIds);
    const removedIds = new Set<string>();
    const filtered = (parsed as PersistedWorkspaceRow[]).filter((row) => {
      if (isPersistedArchivedWorkspace(row) && targetSet.has(row.workspaceId)) {
        removedIds.add(row.workspaceId);
        return false;
      }
      return true;
    });
    if (filtered.length !== parsed.length) {
      try {
        writeJsonAtomicSync(`${workspacesPath}.cindy-purge.bak`, parsed);
      } catch {
        // Rolling backup is best-effort.
      }
      writeJsonAtomicSync(workspacesPath, filtered);
    }

    // Prune flushed or already-absent tombstones ONLY after workspaces file is safely written.
    const remainingArchivedIds = new Set<string>();
    for (const row of filtered) {
      if (isPersistedArchivedWorkspace(row)) {
        remainingArchivedIds.add(row.workspaceId);
      }
    }
    const remainingTombstones = tombstoneIds.filter(
      (id) => !removedIds.has(id) && remainingArchivedIds.has(id),
    );
    if (remainingTombstones.length !== tombstoneIds.length) {
      try {
        writeJsonAtomicSync(tombstonePath, {
          version: 1,
          workspaceIds: remainingTombstones,
        });
      } catch {
        // Ignore tombstone pruning error on shutdown.
      }
    }
  } catch {
    // Never throw or block Paseo daemon shutdown.
  }
}

export function clearDeleteServiceCaches(): void {
  cachedCliPromise = null;
  purgeInFlight = null;
  sawLocalCredentialAtBoot = false;
  explicitPurgeArmedUntil = 0;
  workspaceDeletesInFlight.clear();
  agentDeletesInFlight.clear();
  while (cliWaitQueue.length > 0) {
    const waiter = cliWaitQueue.shift();
    waiter?.reject(new Error("Plugin server is shutting down"));
  }
}
