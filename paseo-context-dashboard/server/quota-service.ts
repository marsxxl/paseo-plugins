import { homedir } from "node:os";
import path from "node:path";
import { execCommand, type PluginHandlerContext } from "@getpaseo/plugin/server";

type PaseoApi = PluginHandlerContext["paseo"];
import {
  isAntigravityProvider,
  type QuotaBalanceItem,
  type QuotaBalanceUnit,
  type QuotaDetailItem,
  type QuotaSnapshot,
  type QuotaWindowItem,
} from "../shared/contracts.js";

export { isAntigravityProvider };

const QUOTA_CACHE_TTL_MS = 90_000;
const QUOTA_FOREGROUND_MIN_TTL_MS = 10_000;
const QUOTA_ERROR_BACKOFF_MS = 10_000;
const HOST_FORCE_REFRESH_COOLDOWN_MS = 6_000;
const MAX_FORCE_REFRESH_COOLDOWN_KEYS = 32;
const EMBEDDED_QUOTA_FRESH_MS = 15 * 60_000;
const HOST_USAGE_CLI_TIMEOUT_MS = 28_000;
const HOST_USAGE_CLI_MAX_BUFFER = 4 * 1024 * 1024;

let paseoUsageCache: { at: number; atIso: string; entries: unknown[]; complete: boolean } | null = null;
let lastQuotaErrorAt = 0;
let quotaInFlight: Promise<unknown[]> | null = null;
let resolvedPaseoCliBin: string | null = null;
const hostForceRefreshInFlight = new Map<string, Promise<unknown[] | null>>();
const lastHostForceRefreshAt = new Map<string, number>();

function emptyQuota(providerId: string): QuotaSnapshot {
  const label = isAntigravityProvider(providerId)
    ? "Antigravity"
    : providerId === "claude"
      ? "Claude"
      : providerId === "codex"
        ? "Codex"
        : providerId;
  return {
    available: false,
    providerId,
    providerLabel: label,
    planLabel: null,
    fiveHourRemainingPct: null,
    fiveHourUsedPct: null,
    fiveHourResetsAt: null,
    weeklyRemainingPct: null,
    weeklyUsedPct: null,
    weeklyResetsAt: null,
    windows: [],
    observedAt: null,
  };
}

function normalizeTone(tone: unknown, usedPct: number | null): "default" | "ok" | "warning" | "danger" {
  if (tone === "ok" || tone === "warning" || tone === "danger" || tone === "default") return tone;
  if (usedPct === null) return "default";
  if (usedPct >= 90) return "danger";
  if (usedPct >= 70) return "warning";
  return "ok";
}

type AntigravityModelPool = "gemini" | "claude_gpt";

function canonicalizeProviderForMatch(raw: string): string {
  const low = raw.toLowerCase().trim();
  if (!low) return "";
  if (isAntigravityProvider(low)) return "antigravity";
  return low;
}

function classifyAntigravityModelPool(modelHint?: string | null): AntigravityModelPool | null {
  const m = (modelHint ?? "").toLowerCase().trim();
  if (!m) return null;
  if (/(?:^|[\s/_:-])(claude|sonnet|opus|haiku|anthropic|gpt|openai|chatgpt)(?:$|[\s/_:.-])|\bo[134](?:$|[-_ .])/.test(m)) {
    return "claude_gpt";
  }
  if (/gemini|gemma|neon|hydrogen|flash|ultra/.test(m)) {
    return "gemini";
  }
  return null;
}

function classifyWindowPool(win: QuotaWindowItem): AntigravityModelPool | null {
  const text = `${win.label} ${win.shortLabel} ${win.id}`.toLowerCase();
  if (/claude|gpt|openai|anthropic/.test(text)) return "claude_gpt";
  if (/gemini/.test(text)) return "gemini";
  return null;
}

function isFiveHourWindow(win: QuotaWindowItem): boolean {
  const lower = `${win.id} ${win.label} ${win.shortLabel}`.toLowerCase();
  return (
    lower.includes("5h") ||
    lower.includes("five_hour") ||
    lower.includes("5-hour") ||
    lower.includes("5 hour") ||
    lower.includes("session")
  );
}

function isWeeklyWindow(win: QuotaWindowItem): boolean {
  const lower = `${win.id} ${win.label} ${win.shortLabel}`.toLowerCase();
  return (
    lower.includes("wk") ||
    lower.includes("week") ||
    lower.includes("seven_day") ||
    lower.includes("7d")
  );
}

function hasNumericQuota(win: QuotaWindowItem): boolean {
  return win.remainingPct !== null || win.usedPct !== null;
}

function collectEntryProviderCandidates(entry: Record<string, unknown>): string[] {
  const out: string[] = [];
  const push = (val: unknown) => {
    if (typeof val !== "string") return;
    const trimmed = val.trim().toLowerCase();
    if (trimmed) out.push(trimmed);
  };
  push(entry.providerId);
  push(entry.sourceId);
  push(entry.provider);
  push(entry.id);
  const account = entry.account as Record<string, unknown> | null | undefined;
  if (account && typeof account === "object") {
    push(account.provider);
    push(account.providerId);
  }
  const providers = entry.providers;
  if (typeof providers === "string") {
    push(providers);
  } else if (Array.isArray(providers)) {
    for (const p of providers) {
      if (typeof p === "string") {
        push(p);
      } else if (p && typeof p === "object") {
        const pr = p as Record<string, unknown>;
        push(pr.provider);
        push(pr.providerId);
        push(pr.id);
      }
    }
  }
  const report = entry.report as Record<string, unknown> | null | undefined;
  if (report && typeof report === "object") {
    push(report.providerId);
    push(report.provider);
    push(report.sourceId);
  }
  return out;
}

function scoreProviderMatch(target: string, candidates: readonly string[]): number {
  const t = canonicalizeProviderForMatch(target);
  if (!t || t === "unknown") return 0;
  const tSegs = t.split(/[-_:/]+/).filter(Boolean);
  const tBase = tSegs[0] ?? "";

  let best = 0;
  for (const raw of candidates) {
    const c = canonicalizeProviderForMatch(raw);
    if (!c) continue;
    if (c === t) return 3;
    if (
      c.startsWith(`${t}-`) ||
      c.startsWith(`${t}_`) ||
      c.startsWith(`${t}:`) ||
      c.startsWith(`${t}/`) ||
      t.startsWith(`${c}-`) ||
      t.startsWith(`${c}_`) ||
      t.startsWith(`${c}:`) ||
      t.startsWith(`${c}/`)
    ) {
      best = Math.max(best, 2);
      continue;
    }
    const cSegs = c.split(/[-_:/]+/).filter(Boolean);
    const cBase = cSegs[0] ?? "";
    if (
      (tBase.length >= 3 && cBase === tBase) ||
      (t.length >= 3 && cSegs.includes(t)) ||
      (c.length >= 3 && tSegs.includes(c))
    ) {
      best = Math.max(best, 1);
    }
  }
  return best;
}

function selectAndOrderWindows(
  rawWindows: QuotaWindowItem[],
  providerId: string,
  modelHint?: string | null,
): {
  windows: QuotaWindowItem[];
  fiveHourUsedPct: number | null;
  fiveHourRemainingPct: number | null;
  fiveHourResetsAt: string | null;
  weeklyUsedPct: number | null;
  weeklyRemainingPct: number | null;
  weeklyResetsAt: string | null;
  matchedPoolLabel: string | null;
} {
  const all = [...rawWindows];
  const poolSet = new Set<AntigravityModelPool>();
  for (const w of all) {
    const p = classifyWindowPool(w);
    if (p) poolSet.add(p);
  }
  const isMultiPoolAgy = isAntigravityProvider(providerId) && poolSet.size > 1;
  const preferredPool: AntigravityModelPool | null = isMultiPoolAgy
    ? (classifyAntigravityModelPool(modelHint) ?? "gemini")
    : null;
  const matchedPoolLabel =
    preferredPool === "claude_gpt"
      ? "Claude & GPT"
      : preferredPool === "gemini"
        ? "Gemini"
        : null;

  const numericAll = all.filter(hasNumericQuota);
  const poolNumeric = preferredPool
    ? numericAll.filter((w) => classifyWindowPool(w) === preferredPool)
    : [];
  const candidates =
    poolNumeric.length > 0 ? poolNumeric : numericAll.length > 0 ? numericAll : all;

  let pickedFive: QuotaWindowItem | null = candidates.find(isFiveHourWindow) ?? null;
  let pickedWk: QuotaWindowItem | null =
    candidates.find((w) => w !== pickedFive && isWeeklyWindow(w)) ?? null;

  if (!preferredPool) {
    if (pickedFive === null) {
      pickedFive = numericAll.find((w) => w !== pickedWk && isFiveHourWindow(w)) ?? null;
    }
    if (pickedWk === null) {
      pickedWk = numericAll.find((w) => w !== pickedFive && isWeeklyWindow(w)) ?? null;
    }
  }

  if (pickedFive === null && pickedWk === null && candidates.length > 0) {
    pickedFive =
      candidates.find((w) => w.summary === true) ?? candidates[0] ?? null;
    if (candidates.length > 1) {
      pickedWk =
        candidates.find((w) => w !== pickedFive && w.summary === true) ??
        candidates.find((w) => w !== pickedFive) ??
        null;
    }
  } else if (pickedFive === null && pickedWk !== null) {
    const alt =
      candidates.find((w) => w !== pickedWk && w.summary === true) ??
      candidates.find((w) => w !== pickedWk) ??
      null;
    if (alt) {
      pickedFive = alt;
    } else {
      // Single weekly-only window: promote to primary slot without duplicating into secondary slot.
      pickedFive = pickedWk;
      pickedWk = null;
    }
  } else if (pickedFive !== null && pickedWk === null && candidates.length > 1) {
    pickedWk =
      candidates.find((w) => w !== pickedFive && w.summary === true) ??
      candidates.find((w) => w !== pickedFive) ??
      null;
  }

  const ordered: QuotaWindowItem[] = [];
  const seen = new Set<QuotaWindowItem>();
  const pushUnique = (w: QuotaWindowItem | null) => {
    if (!w || seen.has(w)) return;
    seen.add(w);
    ordered.push(w);
  };
  pushUnique(pickedFive);
  pushUnique(pickedWk);

  if (preferredPool) {
    for (const w of all) {
      if (classifyWindowPool(w) === preferredPool) pushUnique(w);
    }
    // Order remaining pools with 5h before Weekly for visual consistency.
    const rest = all.filter((w) => !seen.has(w));
    const restFive = rest.filter(isFiveHourWindow);
    const restOther = rest.filter((w) => !isFiveHourWindow(w));
    for (const w of restFive) pushUnique(w);
    for (const w of restOther) pushUnique(w);
  } else {
    for (const w of all) pushUnique(w);
  }

  return {
    windows: ordered,
    fiveHourUsedPct: pickedFive?.usedPct ?? null,
    fiveHourRemainingPct: pickedFive?.remainingPct ?? null,
    fiveHourResetsAt: pickedFive?.resetsAt ?? null,
    weeklyUsedPct: pickedWk?.usedPct ?? null,
    weeklyRemainingPct: pickedWk?.remainingPct ?? null,
    weeklyResetsAt: pickedWk?.resetsAt ?? null,
    matchedPoolLabel,
  };
}

function extractQuotaFromPaseoEntries(
  providerId: string,
  entries: unknown[],
  fallbackObservedAt: string | null = null,
  modelHint?: string | null,
): QuotaSnapshot | null {
  const target = canonicalizeProviderForMatch(providerId);
  if (!target || target === "unknown") {
    return null;
  }

  let bestScore = 0;
  let bestFreshness = -1; // 2 = live available, 1 = stale/retained lastSuccessful
  let bestSnapshot: QuotaSnapshot | null = null;

  for (const rawEntry of entries) {
    if (!rawEntry || typeof rawEntry !== "object") continue;

    const entry = rawEntry as Record<string, unknown>;
    const candidates = collectEntryProviderCandidates(entry);
    const matchScore = scoreProviderMatch(target, candidates);
    if (matchScore <= 0 || matchScore < bestScore) continue;

    const primaryReport = (entry.report ?? entry) as Record<string, unknown>;
    const lastSucc =
      entry.lastSuccessful && typeof entry.lastSuccessful === "object"
        ? (entry.lastSuccessful as Record<string, unknown>)
        : null;
    const deferred =
      entry.refreshDeferred && typeof entry.refreshDeferred === "object"
        ? (entry.refreshDeferred as Record<string, unknown>)
        : null;

    let report: Record<string, unknown> = primaryReport;
    let isStale = false;
    let staleReason: string | null = null;
    let retryAt: string | null = null;
    let lastSuccFetchedAt: string | null = null;

    if (primaryReport.status && primaryReport.status !== "available") {
      // Paseo v0.21.4 (#12346): retain `entry.lastSuccessful.report` while rate-limited or transiently failing.
      const retainedReport =
        lastSucc?.report && typeof lastSucc.report === "object"
          ? (lastSucc.report as Record<string, unknown>)
          : null;
      if (!retainedReport || (retainedReport.status && retainedReport.status !== "available")) {
        continue;
      }
      report = retainedReport;
      isStale = true;
      staleReason =
        typeof primaryReport.error === "string" && primaryReport.error.trim().length > 0
          ? primaryReport.error.trim()
          : null;
      retryAt =
        typeof primaryReport.retryAt === "string" && primaryReport.retryAt.trim().length > 0
          ? primaryReport.retryAt.trim()
          : null;
      lastSuccFetchedAt =
        typeof lastSucc?.fetchedAt === "string" && lastSucc.fetchedAt.trim().length > 0
          ? lastSucc.fetchedAt.trim()
          : null;
    } else {
      isStale = entry.stale === true || primaryReport.stale === true || Boolean(deferred);
      if (deferred) {
        staleReason =
          typeof deferred.reason === "string" && deferred.reason.trim().length > 0
            ? deferred.reason.trim()
            : null;
        retryAt =
          typeof deferred.retryAt === "string" && deferred.retryAt.trim().length > 0
            ? deferred.retryAt.trim()
            : null;
      }
    }

    const freshness = isStale ? 1 : 2;
    if (matchScore === bestScore && freshness <= bestFreshness) continue;

    const rawWindows = Array.isArray(report.windows) ? report.windows : [];
    const rawBalances = Array.isArray(report.balances) ? report.balances : [];
    const rawDetails = Array.isArray(report.details) ? report.details : [];
    if (rawWindows.length === 0 && rawBalances.length === 0) continue;

    const parsedWindows: QuotaWindowItem[] = [];

    for (const rw of rawWindows) {
      if (!rw || typeof rw !== "object") continue;
      const w = rw as Record<string, unknown>;
      const id = String(w.id ?? w.label ?? "window");
      const label = String(w.label ?? id);
      const shortLabel = String(w.shortLabel ?? label);
      const rawUsedPct =
        typeof w.usedPct === "number" && Number.isFinite(w.usedPct) ? w.usedPct : null;
      const rawRemainingPct =
        typeof w.remainingPct === "number" && Number.isFinite(w.remainingPct) ? w.remainingPct : null;
      const usedPct =
        rawUsedPct !== null
          ? Math.round(rawUsedPct * 10) / 10
          : rawRemainingPct !== null
            ? Math.max(0, Math.round((100 - rawRemainingPct) * 10) / 10)
            : null;
      const remainingPct =
        rawRemainingPct !== null
          ? Math.round(rawRemainingPct * 10) / 10
          : usedPct !== null
            ? Math.max(0, Math.round((100 - usedPct) * 10) / 10)
            : null;
      const resetsAt =
        typeof w.resetsAt === "string" && w.resetsAt.trim().length > 0 ? w.resetsAt : null;
      const runsOutAt =
        typeof w.runsOutAt === "string" && w.runsOutAt.trim().length > 0 ? w.runsOutAt : null;
      const shortfallPct =
        typeof w.shortfallPct === "number" && Number.isFinite(w.shortfallPct)
          ? Math.round(w.shortfallPct * 10) / 10
          : null;
      const summary = typeof w.summary === "boolean" ? w.summary : undefined;

      parsedWindows.push({
        id,
        label,
        shortLabel,
        ...(summary !== undefined ? { summary } : {}),
        usedPct,
        remainingPct,
        resetsAt,
        ...(runsOutAt !== null ? { runsOutAt } : {}),
        ...(shortfallPct !== null ? { shortfallPct } : {}),
        tone: normalizeTone(w.tone, usedPct),
      });
    }

    const selected = selectAndOrderWindows(parsedWindows, providerId, modelHint);
    const windows = selected.windows;

    const balances: QuotaBalanceItem[] = [];
    for (const rb of rawBalances) {
      if (!rb || typeof rb !== "object") continue;
      const b = rb as Record<string, unknown>;
      const rawUnit = b.unit;
      if (
        rawUnit !== "tokens" &&
        rawUnit !== "usd" &&
        rawUnit !== "credits" &&
        rawUnit !== "requests"
      ) {
        continue;
      }
      const unit: QuotaBalanceUnit = rawUnit;
      const id = String(b.id ?? b.label ?? "balance");
      const label = String(b.label ?? id);
      const shortLabel =
        typeof b.shortLabel === "string" && b.shortLabel.trim().length > 0
          ? b.shortLabel.trim()
          : undefined;
      const used = typeof b.used === "number" && Number.isFinite(b.used) ? b.used : null;
      const remaining =
        typeof b.remaining === "number" && Number.isFinite(b.remaining) ? b.remaining : null;
      const limit = typeof b.limit === "number" && Number.isFinite(b.limit) ? b.limit : null;
      const resetsAt =
        typeof b.resetsAt === "string" && b.resetsAt.trim().length > 0 ? b.resetsAt : null;
      const derivedUsedPct =
        limit !== null && limit > 0
          ? used !== null
            ? Math.min(100, Math.max(0, (used / limit) * 100))
            : remaining !== null
              ? Math.min(100, Math.max(0, (1 - remaining / limit) * 100))
              : null
          : null;
      balances.push({
        id,
        label,
        ...(shortLabel !== undefined ? { shortLabel } : {}),
        used,
        remaining,
        limit,
        unit,
        resetsAt,
        tone: normalizeTone(b.tone, derivedUsedPct),
      });
    }

    const details: QuotaDetailItem[] = [];
    for (const rd of rawDetails) {
      if (!rd || typeof rd !== "object") continue;
      const d = rd as Record<string, unknown>;
      if (typeof d.value !== "string" || d.value.trim().length === 0) continue;
      const id = String(d.id ?? d.label ?? "detail");
      const label = String(d.label ?? id);
      details.push({
        id,
        label,
        value: d.value.trim(),
        tone: normalizeTone(d.tone, null),
      });
    }

    if (windows.length === 0 && balances.length === 0) continue;

    const rawPlanLabel =
      typeof report.planLabel === "string" && report.planLabel.trim().length > 0
        ? report.planLabel.trim()
        : null;

    bestScore = matchScore;
    bestFreshness = freshness;
    bestSnapshot = {
      available: windows.length > 0 || balances.length > 0,
      providerId,
      providerLabel: String(
        entry.displayName ?? entry.label ?? entry.sourceLabel ?? emptyQuota(providerId).providerLabel,
      ),
      planLabel: rawPlanLabel ?? selected.matchedPoolLabel,
      fiveHourRemainingPct: selected.fiveHourRemainingPct,
      fiveHourUsedPct: selected.fiveHourUsedPct,
      fiveHourResetsAt: selected.fiveHourResetsAt,
      weeklyRemainingPct: selected.weeklyRemainingPct,
      weeklyUsedPct: selected.weeklyUsedPct,
      weeklyResetsAt: selected.weeklyResetsAt,
      windows,
      ...(balances.length > 0 ? { balances } : {}),
      ...(details.length > 0 ? { details } : {}),
      observedAt:
        lastSuccFetchedAt ??
        (typeof report.observedAt === "string"
          ? report.observedAt
          : typeof entry.successfulAt === "string"
            ? entry.successfulAt
            : typeof entry.fetchedAt === "string"
              ? entry.fetchedAt
              : typeof report.fetchedAt === "string"
                ? report.fetchedAt
                : fallbackObservedAt),
      ...(isStale ? { stale: true } : {}),
      ...(staleReason ? { staleReason } : {}),
      ...(retryAt ? { retryAt } : {}),
    };
    if (bestScore >= 3 && bestFreshness >= 2) break;
  }

  return bestSnapshot;
}

export function invalidateQuotaCache(): void {
  paseoUsageCache = null;
  lastQuotaErrorAt = 0;
}

export function isPaseoUsageCacheStale(): boolean {
  const now = Date.now();
  if (lastQuotaErrorAt > 0 && now - lastQuotaErrorAt < QUOTA_ERROR_BACKOFF_MS) {
    return false;
  }
  return (
    paseoUsageCache === null ||
    !paseoUsageCache.complete ||
    now - paseoUsageCache.at >= QUOTA_CACHE_TTL_MS
  );
}

function getPaseoCliCandidates(): string[] {
  const candidates: string[] = [];
  const push = (val: string | undefined | null) => {
    const trimmed = val?.trim();
    if (trimmed && !candidates.includes(trimmed)) {
      candidates.push(trimmed);
    }
  };
  push(resolvedPaseoCliBin);
  push(process.env.PASEO_CLI_PATH);
  push("paseo");
  const home = homedir();
  if (process.platform === "win32") {
    push("C:\\Program Files\\Paseo\\resources\\bin\\paseo.cmd");
    if (process.env.LOCALAPPDATA) {
      push(path.join(process.env.LOCALAPPDATA, "Programs", "Paseo", "resources", "bin", "paseo.cmd"));
    }
  } else {
    push(path.join(home, ".local", "bin", "paseo"));
    if (process.platform === "darwin") {
      push("/Applications/Paseo.app/Contents/Resources/bin/paseo");
      push(path.join(home, "Applications", "Paseo.app", "Contents", "Resources", "bin", "paseo"));
    }
  }
  return candidates;
}

function isBinaryMissingError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const rec = err as { code?: unknown; message?: unknown };
  if (rec.code === "ENOENT" || rec.code === "EACCES") return true;
  if (typeof rec.message === "string" && /\bENOENT\b|not found|cannot find/i.test(rec.message)) {
    return true;
  }
  return false;
}

function parseJsonFromCliStdout(stdout: string): unknown {
  const trimmed = stdout.trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    const arrayIdx = trimmed.indexOf("[");
    const objIdx = trimmed.indexOf("{");
    const candidates = [arrayIdx, objIdx].filter((i) => i >= 0).sort((a, b) => a - b);
    for (const start of candidates) {
      try {
        return JSON.parse(trimmed.slice(start));
      } catch {
        // try next bracket offset
      }
    }
    return null;
  }
}

async function runPaseoUsageCliJson(args: string[]): Promise<unknown | null> {
  const envHome = process.env.PASEO_HOME?.trim();
  const effectiveArgs =
    envHome && !args.includes("--home") ? [...args, "--home", envHome] : args;
  const candidates = getPaseoCliCandidates();
  for (const bin of candidates) {
    try {
      const { stdout } = await execCommand(bin, effectiveArgs, {
        timeout: HOST_USAGE_CLI_TIMEOUT_MS,
        maxBuffer: HOST_USAGE_CLI_MAX_BUFFER,
      });
      resolvedPaseoCliBin = bin;
      return parseJsonFromCliStdout(stdout);
    } catch (err) {
      if (isBinaryMissingError(err)) {
        if (resolvedPaseoCliBin === bin) {
          resolvedPaseoCliBin = null;
        }
        continue;
      }
      return null;
    }
  }
  return null;
}

function normalizeEntryArray(raw: unknown, fetchedAtIso: string): unknown[] {
  const list = Array.isArray(raw) ? raw : raw && typeof raw === "object" ? [raw] : [];
  return list
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object")
    .map((rec) => (typeof rec.fetchedAt === "string" ? rec : { ...rec, fetchedAt: fetchedAtIso }));
}

function entryIdentityKey(entry: Record<string, unknown>): string | null {
  if (typeof entry.id === "string" && entry.id.trim().length > 0) {
    return `id:${entry.id.trim().toLowerCase()}`;
  }
  const source =
    typeof entry.sourceId === "string"
      ? entry.sourceId
      : typeof entry.providerId === "string"
        ? entry.providerId
        : typeof entry.provider === "string"
          ? entry.provider
          : "";
  const canonical = canonicalizeProviderForMatch(source);
  return canonical ? `src:${canonical}` : null;
}

function entryCanonicalSource(entry: Record<string, unknown>): string {
  const raw =
    (typeof entry.sourceId === "string" && entry.sourceId) ||
    (typeof entry.providerId === "string" && entry.providerId) ||
    (typeof entry.provider === "string" && entry.provider) ||
    "";
  return canonicalizeProviderForMatch(raw);
}

function extractRetainedLastSuccessful(
  entry: Record<string, unknown>,
): { fetchedAt: string; report: Record<string, unknown> } | null {
  const report = (entry.report ?? entry) as Record<string, unknown>;
  const hasData =
    (Array.isArray(report.windows) && report.windows.length > 0) ||
    (Array.isArray(report.balances) && report.balances.length > 0);
  if ((!report.status || report.status === "available") && hasData) {
    const fetchedAt =
      (typeof entry.successfulAt === "string" && entry.successfulAt) ||
      (typeof report.observedAt === "string" && report.observedAt) ||
      (typeof entry.fetchedAt === "string" && entry.fetchedAt) ||
      new Date().toISOString();
    return { fetchedAt, report };
  }
  const prevLastSucc =
    entry.lastSuccessful && typeof entry.lastSuccessful === "object"
      ? (entry.lastSuccessful as Record<string, unknown>)
      : null;
  if (prevLastSucc?.report && typeof prevLastSucc.report === "object") {
    return {
      fetchedAt:
        typeof prevLastSucc.fetchedAt === "string" ? prevLastSucc.fetchedAt : new Date().toISOString(),
      report: prevLastSucc.report as Record<string, unknown>,
    };
  }
  return null;
}

function attachRetainedLastSuccessful(existing: unknown[], incoming: unknown[]): unknown[] {
  if (existing.length === 0 || incoming.length === 0) return incoming;
  const retainedByKey = new Map<string, { fetchedAt: string; report: Record<string, unknown> }>();
  const retainedBySource = new Map<string, { fetchedAt: string; report: Record<string, unknown> }>();
  for (const raw of existing) {
    if (!raw || typeof raw !== "object") continue;
    const rec = raw as Record<string, unknown>;
    const retained = extractRetainedLastSuccessful(rec);
    if (!retained) continue;
    const key = entryIdentityKey(rec);
    if (key && !retainedByKey.has(key)) retainedByKey.set(key, retained);
    const src = entryCanonicalSource(rec);
    if (src && !retainedBySource.has(src)) retainedBySource.set(src, retained);
  }
  if (retainedByKey.size === 0 && retainedBySource.size === 0) return incoming;

  return incoming.map((raw) => {
    if (!raw || typeof raw !== "object") return raw;
    const rec = raw as Record<string, unknown>;
    const report = (rec.report ?? rec) as Record<string, unknown>;
    if (!report.status || report.status === "available") return raw;
    if (rec.lastSuccessful && typeof rec.lastSuccessful === "object") return raw;
    const key = entryIdentityKey(rec);
    const src = entryCanonicalSource(rec);
    const prev = (key ? retainedByKey.get(key) : undefined) ?? (src ? retainedBySource.get(src) : undefined);
    if (!prev) return raw;
    return { ...rec, lastSuccessful: prev };
  });
}

function mergeUsageEntries(existing: unknown[], incoming: unknown[], fetchedAtIso: string): unknown[] {
  const stampedIncoming = attachRetainedLastSuccessful(
    existing,
    normalizeEntryArray(incoming, fetchedAtIso),
  );
  if (stampedIncoming.length === 0) return existing;

  const incomingIds = new Set<string>();
  const incomingSources = new Set<string>();
  for (const item of stampedIncoming) {
    const rec = item as Record<string, unknown>;
    const key = entryIdentityKey(rec);
    if (key) incomingIds.add(key);
    const src = entryCanonicalSource(rec);
    if (src) incomingSources.add(src);
  }

  const kept: unknown[] = [];
  for (const raw of existing) {
    if (!raw || typeof raw !== "object") continue;
    const rec = raw as Record<string, unknown>;
    const key = entryIdentityKey(rec);
    if (key && incomingIds.has(key)) continue;
    // Also evict legacy `listUsage()` entries (no opaque `id`) for the same source when replaced by v2 report.
    const hasOpaqueId = typeof rec.id === "string" && rec.id.includes(":");
    const src = entryCanonicalSource(rec);
    if (!hasOpaqueId && src && incomingSources.has(src)) continue;
    kept.push(raw);
  }
  return [...stampedIncoming, ...kept];
}

function reportStatusPriority(entry: Record<string, unknown>): number {
  const report = (entry.report ?? entry) as Record<string, unknown>;
  const status = typeof report.status === "string" ? report.status : "";
  if (status === "available") return 4;
  if (status === "not_fetched") return 3;
  if (status === "error") return 2;
  if (status === "unavailable") return 1;
  return 0;
}

function pickReportIdForProvider(providerId: string, entries: unknown[]): string | null {
  const target = canonicalizeProviderForMatch(providerId);
  if (!target || target === "unknown") return null;

  let bestId: string | null = null;
  let bestScore = 0;
  let bestPriority = -1;

  for (const raw of entries) {
    if (!raw || typeof raw !== "object") continue;
    const rec = raw as Record<string, unknown>;
    const id = typeof rec.id === "string" ? rec.id.trim() : "";
    if (!id) continue;
    const score = scoreProviderMatch(target, collectEntryProviderCandidates(rec));
    if (score <= 0) continue;
    const priority = reportStatusPriority(rec);
    if (score > bestScore || (score === bestScore && priority > bestPriority)) {
      bestScore = score;
      bestPriority = priority;
      bestId = id;
    }
  }
  return bestId;
}

function hasAvailableEntryForProvider(providerId: string, entries: unknown[]): boolean {
  const target = canonicalizeProviderForMatch(providerId);
  if (!target || target === "unknown") return false;
  for (const raw of entries) {
    if (!raw || typeof raw !== "object") continue;
    const rec = raw as Record<string, unknown>;
    if (scoreProviderMatch(target, collectEntryProviderCandidates(rec)) <= 0) continue;
    const report = (rec.report ?? rec) as Record<string, unknown>;
    if (!report.status || report.status === "available") return true;
  }
  return false;
}

function hasMatchingEntryForProvider(providerId: string, entries: unknown[]): boolean {
  const target = canonicalizeProviderForMatch(providerId);
  if (!target || target === "unknown") return false;
  for (const raw of entries) {
    if (!raw || typeof raw !== "object") continue;
    const rec = raw as Record<string, unknown>;
    if (scoreProviderMatch(target, collectEntryProviderCandidates(rec)) > 0) return true;
  }
  return false;
}

function recordForceRefreshCooldown(key: string, nowMs: number): void {
  if (lastHostForceRefreshAt.has(key)) {
    lastHostForceRefreshAt.delete(key);
  } else if (lastHostForceRefreshAt.size >= MAX_FORCE_REFRESH_COOLDOWN_KEYS) {
    const oldest = lastHostForceRefreshAt.keys().next().value;
    if (oldest !== undefined) lastHostForceRefreshAt.delete(oldest);
  }
  lastHostForceRefreshAt.set(key, nowMs);
}

/**
 * Bridges an explicit manual Refresh button click directly to Paseo Daemon's native
 * `listUsageReports({ forceRefresh: true })` via the local `paseo` CLI:
 * 1. Tries `paseo usage ls --agent <agentId> --refresh --json` first (exact agent account).
 * 2. ONLY if Path 1 returned NO matching report for this provider (e.g., idle/closed agent
 *    with no live `usageSession`), reads the host report ID from `paseo usage ls --json` and
 *    runs `paseo usage inspect <reportId> --refresh --json`, refreshing ONLY that single
 *    provider card (never double-invoking `agy` or Claude when Path 1 already ran and errored).
 *
 * Strictly invoked on explicit user clicks (`forceHostUsageRefresh: true`) with a short
 * per-provider cooldown against accidental double-clicks; background polls never call this.
 */
async function forceRefreshPaseoHostUsage(
  providerId: string,
  agentId?: string | null,
): Promise<unknown[] | null> {
  const canonical = canonicalizeProviderForMatch(providerId);
  if (!canonical || canonical === "unknown") return null;
  const inflightKey = `${canonical}:${agentId ?? ""}`;
  const existingJob = hostForceRefreshInFlight.get(inflightKey);
  if (existingJob) {
    return existingJob;
  }

  // Cooldown guard: prevent rapid accidental double-clicks from firing back-to-back refreshes,
  // including when the cache is still empty after a failed/timed-out attempt.
  const nowMs = Date.now();
  const lastAt = lastHostForceRefreshAt.get(canonical) ?? 0;
  if (nowMs - lastAt < HOST_FORCE_REFRESH_COOLDOWN_MS) {
    return paseoUsageCache?.entries ?? null;
  }
  recordForceRefreshCooldown(canonical, nowMs);

  const job = (async (): Promise<unknown[] | null> => {
    const commitEntries = (incoming: unknown[], baseEntries?: unknown[], markComplete?: boolean) => {
      const commitMs = Date.now();
      const nowIso = new Date(commitMs).toISOString();
      const base = baseEntries ?? paseoUsageCache?.entries ?? [];
      const merged = mergeUsageEntries(base, incoming, nowIso);
      const complete = markComplete ?? paseoUsageCache?.complete ?? false;
      paseoUsageCache = {
        at: commitMs,
        atIso: nowIso,
        entries: merged,
        complete,
      };
      lastQuotaErrorAt = 0;
      return merged;
    };

    // Path 1: Refresh the exact account bound to this live agent session.
    const trimmedAgentId = typeof agentId === "string" ? agentId.trim() : "";
    if (trimmedAgentId) {
      const agentRaw = await runPaseoUsageCliJson([
        "usage",
        "ls",
        "--agent",
        trimmedAgentId,
        "--refresh",
        "--json",
      ]);
      // Antigravity Safety Guard (Rule #1): if Path 1 failed or timed out (`null`), stop
      // immediately instead of falling through to Path 2 and double-triggering `--refresh`.
      if (agentRaw === null) {
        return paseoUsageCache?.entries ?? null;
      }
      const agentEntries = normalizeEntryArray(agentRaw, new Date().toISOString());
      if (hasAvailableEntryForProvider(providerId, agentEntries)) {
        return commitEntries(agentEntries);
      }
      // If Path 1 already matched & executed this provider's usage source (even if it returned
      // `error` or `unavailable`), stop immediately — never fall through and double-trigger Path 2.
      if (hasMatchingEntryForProvider(providerId, agentEntries)) {
        return commitEntries(agentEntries);
      }
    }

    // Path 2: Agent session is idle/closed or had no matching account — look up the host report ID
    // (read-only) and force-refresh ONLY that single provider report via `paseo usage inspect`.
    const hostListRaw = await runPaseoUsageCliJson(["usage", "ls", "--json"]);
    if (!Array.isArray(hostListRaw)) {
      return null;
    }
    const hostEntries = normalizeEntryArray(hostListRaw, new Date().toISOString());
    const reportId = pickReportIdForProvider(providerId, hostEntries);
    if (!reportId) {
      return hostEntries.length > 0 ? commitEntries(hostEntries, [], true) : null;
    }

    const inspectedRaw = await runPaseoUsageCliJson([
      "usage",
      "inspect",
      reportId,
      "--refresh",
      "--json",
    ]);
    const inspectedEntries = normalizeEntryArray(inspectedRaw, new Date().toISOString());
    if (inspectedEntries.length > 0) {
      return commitEntries(inspectedEntries, hostEntries, true);
    }

    return hostEntries.length > 0 ? commitEntries(hostEntries, [], true) : null;
  })();

  hostForceRefreshInFlight.set(inflightKey, job);
  try {
    return await job;
  } finally {
    if (hostForceRefreshInFlight.get(inflightKey) === job) {
      hostForceRefreshInFlight.delete(inflightKey);
    }
  }
}

/**
 * Reads Paseo's host usage list (`paseo.providers.listUsage()`).
 *
 * Antigravity Safety Guard (Rule #1):
 * - Paseo 0.21+ built-in Antigravity UsageSource declares `refresh: "manual"`.
 * - `paseo.providers.listUsage()` maps to `listLegacyUsage()` which NEVER sends `forceRefresh`,
 *   so Paseo Daemon ONLY returns the cached snapshot from the user's manual Refresh (or omits
 *   `not_fetched`), with ZERO automatic `agy` invocations and ZERO background probing.
 */
async function fetchPaseoUsageEntries(
  paseo: PaseoApi,
  forceRefresh: boolean,
  maxAgeMs = QUOTA_CACHE_TTL_MS,
): Promise<unknown[]> {
  const now = Date.now();
  if (!forceRefresh && paseoUsageCache && paseoUsageCache.complete && now - paseoUsageCache.at < maxAgeMs) {
    return paseoUsageCache.entries;
  }
  if (!forceRefresh && lastQuotaErrorAt > 0 && now - lastQuotaErrorAt < QUOTA_ERROR_BACKOFF_MS) {
    return paseoUsageCache?.entries ?? [];
  }
  if (quotaInFlight) {
    return quotaInFlight;
  }

  const job = (async (): Promise<unknown[]> => {
    try {
      const usageResult = (await paseo.providers.listUsage()) as unknown as Record<string, unknown>;
      const rawEntries =
        (Array.isArray(usageResult?.reports) ? usageResult.reports : null) ??
        (Array.isArray(usageResult?.entries) ? usageResult.entries : null) ??
        (Array.isArray(usageResult?.providers) ? usageResult.providers : null) ??
        [];
      const fetchedAtMs = Date.now();
      const topFetchedAt =
        typeof usageResult?.fetchedAt === "string" ? usageResult.fetchedAt : null;
      const fetchedAtIso = topFetchedAt ?? new Date(fetchedAtMs).toISOString();
      const rawMapped = rawEntries.map((item) => {
        if (!item || typeof item !== "object") return item;
        const rec = item as Record<string, unknown>;
        if (typeof rec.fetchedAt === "string") return item;
        return { ...rec, fetchedAt: fetchedAtIso };
      });
      const entries = attachRetainedLastSuccessful(paseoUsageCache?.entries ?? [], rawMapped);
      paseoUsageCache = {
        at: fetchedAtMs,
        atIso: fetchedAtIso,
        entries,
        complete: true,
      };
      lastQuotaErrorAt = 0;
      return entries;
    } catch {
      lastQuotaErrorAt = Date.now();
      return paseoUsageCache?.entries ?? [];
    }
  })();

  quotaInFlight = job;
  try {
    return await job;
  } finally {
    if (quotaInFlight === job) {
      quotaInFlight = null;
    }
  }
}

/**
 * Non-blocking one-shot hydration of the plugin's in-memory mirror of Paseo's host usage cache.
 * Never triggers `forceRefresh` on Paseo Daemon and deduplicates via `quotaInFlight`.
 */
export async function warmPaseoUsageCache(paseo: PaseoApi): Promise<boolean> {
  if (!isPaseoUsageCacheStale()) return false;
  const prevAt = paseoUsageCache?.at ?? 0;
  await fetchPaseoUsageEntries(paseo, false, QUOTA_CACHE_TTL_MS);
  return (paseoUsageCache?.at ?? 0) > prevAt;
}

export interface GetQuotaOptions {
  forceRefresh?: boolean;
  /**
   * Whether foreground IPC sync with Paseo's host usage cache (`paseo.providers.listUsage()`)
   * is permitted. Never sends `forceRefresh` to Paseo Daemon on its own.
   */
  allowProviderUsageQuery?: boolean;
  /**
   * Explicit user click on the Quota popover's Refresh button: bridges directly to Paseo Daemon's
   * native `forceRefresh: true` via the local `paseo` CLI (`usage ls --agent --refresh` /
   * `usage inspect <id> --refresh`), refreshing manual sources like Antigravity as well.
   */
  forceHostUsageRefresh?: boolean;
  /** Agent ID associated with this telemetry query (used to scope `--agent <id>` host refresh). */
  agentId?: string | null;
  /** Current session model ID or label, used to pick the matching Antigravity quota pool. */
  modelHint?: string | null;
}

function normalizeEmbeddedQuota(
  providerId: string,
  embeddedQuota: Partial<QuotaSnapshot> | null | undefined,
  nowMs: number,
): { snapshot: QuotaSnapshot; isFresh: boolean; observedAtMs: number | null } | null {
  if (!embeddedQuota?.available) return null;
  const rawWindows = embeddedQuota.windows ?? [];
  // Filter out local windows whose reset deadline has already passed so days-old rollouts never masquerade as live usage.
  const validWindows = rawWindows.filter((w) => {
    if (!w.resetsAt) return true;
    const resetMs = Date.parse(w.resetsAt);
    return !Number.isFinite(resetMs) || resetMs > nowMs;
  });
  if (validWindows.length === 0) return null;

  const fiveWin = validWindows.find((w) => w.id === "five_hour") ?? null;
  const wkWin = validWindows.find((w) => w.id === "weekly") ?? null;
  const observedAt =
    typeof embeddedQuota.observedAt === "string" && embeddedQuota.observedAt.trim().length > 0
      ? embeddedQuota.observedAt
      : null;
  const observedAtMs = observedAt ? Date.parse(observedAt) : Number.NaN;
  const validObservedMs = Number.isFinite(observedAtMs) ? observedAtMs : null;
  const isFresh =
    validObservedMs !== null &&
    nowMs - validObservedMs >= -60_000 &&
    nowMs - validObservedMs <= EMBEDDED_QUOTA_FRESH_MS;

  const snapshot: QuotaSnapshot = {
    ...emptyQuota(providerId),
    ...embeddedQuota,
    available: true,
    fiveHourUsedPct: fiveWin ? fiveWin.usedPct : null,
    fiveHourRemainingPct: fiveWin ? fiveWin.remainingPct : null,
    fiveHourResetsAt: fiveWin ? fiveWin.resetsAt : null,
    weeklyUsedPct: wkWin ? wkWin.usedPct : null,
    weeklyRemainingPct: wkWin ? wkWin.remainingPct : null,
    weeklyResetsAt: wkWin ? wkWin.resetsAt : null,
    windows: validWindows,
    observedAt,
  };
  return { snapshot, isFresh, observedAtMs: validObservedMs };
}

export async function getQuotaForProvider(
  providerId: string,
  paseo: PaseoApi,
  embeddedQuota?: Partial<QuotaSnapshot> | null,
  options: boolean | GetQuotaOptions = false,
): Promise<QuotaSnapshot> {
  const nowMs = Date.now();
  const forceRefresh = typeof options === "boolean" ? options : options.forceRefresh === true;
  const forceHostUsageRefresh =
    typeof options === "boolean" ? false : options.forceHostUsageRefresh === true;
  const allowProviderUsageQuery =
    typeof options === "boolean"
      ? forceRefresh
      : options.allowProviderUsageQuery === true || forceHostUsageRefresh;
  const agentId = typeof options === "boolean" ? null : (options.agentId ?? null);
  const modelHint = typeof options === "boolean" ? null : (options.modelHint ?? null);
  const low = canonicalizeProviderForMatch(providerId || "");
  const normalizedEmbedded = normalizeEmbeddedQuota(providerId, embeddedQuota, nowMs);

  // Codex: reuse local rollout rate_limits directly ONLY when the embedded snapshot is actually fresh;
  // stale local rollouts fall through to live/cached Paseo usage so old logs never claim fresh quota.
  if (low === "codex" && normalizedEmbedded?.isFresh && !forceRefresh && !forceHostUsageRefresh) {
    return normalizedEmbedded.snapshot;
  }

  const isEligibleForUsageRpc = Boolean(low) && low !== "unknown";

  // Explicit Quota Refresh bridge: invoke Paseo Daemon's native forceRefresh for this provider.
  if (isEligibleForUsageRpc && forceHostUsageRefresh) {
    const refreshedEntries = await forceRefreshPaseoHostUsage(providerId, agentId);
    if (refreshedEntries && refreshedEntries.length > 0) {
      const fromRefreshed = extractQuotaFromPaseoEntries(
        providerId,
        refreshedEntries,
        paseoUsageCache?.atIso ?? null,
        modelHint,
      );
      if (fromRefreshed) return fromRefreshed;
    }
  }

  // Read-only Paseo host usage sync (also serves as graceful fallback if CLI bridge is unavailable).
  if (isEligibleForUsageRpc && allowProviderUsageQuery) {
    const entries = await fetchPaseoUsageEntries(
      paseo,
      forceRefresh || forceHostUsageRefresh,
      QUOTA_FOREGROUND_MIN_TTL_MS,
    );
    const fromPaseo = extractQuotaFromPaseoEntries(
      providerId,
      entries,
      paseoUsageCache?.atIso ?? null,
      modelHint,
    );
    if (fromPaseo) return fromPaseo;
  } else if (isEligibleForUsageRpc && paseoUsageCache) {
    // Passive subscription reads reuse already-cached entries in memory without blocking IPC.
    const fromCached = extractQuotaFromPaseoEntries(
      providerId,
      paseoUsageCache.entries,
      paseoUsageCache.atIso,
      modelHint,
    );
    if (fromCached) {
      const cachedObsMs = fromCached.observedAt ? Date.parse(fromCached.observedAt) : paseoUsageCache.at;
      const embObsMs = normalizedEmbedded?.observedAtMs ?? -1;
      if (!normalizedEmbedded || !Number.isFinite(cachedObsMs) || cachedObsMs >= embObsMs) {
        return fromCached;
      }
    }
  }

  // Fallback to unexpired local embedded rate_limits preserving its real event/mtime observedAt (never Date.now()).
  if (normalizedEmbedded) {
    return normalizedEmbedded.snapshot;
  }

  return emptyQuota(providerId);
}
