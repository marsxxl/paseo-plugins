import type { PluginHandlerContext } from "@getpaseo/plugin/server";

type PaseoApi = PluginHandlerContext["paseo"];
import {
  isAntigravityProvider,
  type QuotaSnapshot,
  type QuotaWindowItem,
} from "../shared/contracts.js";

export { isAntigravityProvider };

const QUOTA_CACHE_TTL_MS = 90_000;
const QUOTA_ERROR_BACKOFF_MS = 10_000;
const EMBEDDED_QUOTA_FRESH_MS = 15 * 60_000;

let paseoUsageCache: { at: number; atIso: string; entries: unknown[] } | null = null;
let lastQuotaErrorAt = 0;
let quotaInFlight: Promise<unknown[]> | null = null;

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

function extractQuotaFromPaseoEntries(
  providerId: string,
  entries: unknown[],
  fallbackObservedAt: string | null = null,
): QuotaSnapshot | null {
  const target = providerId.toLowerCase();

  for (const rawEntry of entries) {
    if (!rawEntry || typeof rawEntry !== "object") continue;
    const entry = rawEntry as Record<string, unknown>;
    const sourceId = String(
      entry.providerId ?? entry.sourceId ?? entry.provider ?? entry.id ?? "",
    ).toLowerCase();
    const entryProviders = Array.isArray(entry.providers)
      ? entry.providers.map((p) => String(p).toLowerCase())
      : [];
    const accountProvider = String(
      (entry.account as Record<string, unknown> | undefined)?.provider ?? "",
    ).toLowerCase();

    // Antigravity Safety Guard: never read or match any Antigravity usage report even if registered on host.
    if (
      isAntigravityProvider(sourceId) ||
      isAntigravityProvider(accountProvider) ||
      entryProviders.some((p) => isAntigravityProvider(p))
    ) {
      continue;
    }

    const matches =
      sourceId === target ||
      sourceId.includes(target) ||
      accountProvider === target ||
      entryProviders.includes(target);
    if (!matches) continue;

    const report = (entry.report ?? entry) as Record<string, unknown>;
    if (report.status && report.status !== "available") continue;
    const rawWindows = Array.isArray(report.windows) ? report.windows : [];
    if (rawWindows.length === 0) continue;

    const windows: QuotaWindowItem[] = [];
    let fiveUsed: number | null = null;
    let fiveRem: number | null = null;
    let fiveReset: string | null = null;
    let wkUsed: number | null = null;
    let wkRem: number | null = null;
    let wkReset: string | null = null;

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
      const resetsAt = typeof w.resetsAt === "string" ? w.resetsAt : null;

      const item: QuotaWindowItem = {
        id,
        label,
        shortLabel,
        usedPct,
        remainingPct,
        resetsAt,
        tone: normalizeTone(w.tone, usedPct),
      };
      windows.push(item);

      const lower = `${id} ${label} ${shortLabel}`.toLowerCase();
      if (fiveUsed === null && (lower.includes("5h") || lower.includes("five_hour") || lower.includes("session"))) {
        fiveUsed = usedPct;
        fiveRem = remainingPct;
        fiveReset = resetsAt;
      } else if (wkUsed === null && (lower.includes("wk") || lower.includes("week") || lower.includes("seven_day"))) {
        wkUsed = usedPct;
        wkRem = remainingPct;
        wkReset = resetsAt;
      }
    }

    if (fiveUsed === null && windows[0]) {
      fiveUsed = windows[0].usedPct;
      fiveRem = windows[0].remainingPct;
      fiveReset = windows[0].resetsAt;
    }
    if (wkUsed === null && windows[1]) {
      wkUsed = windows[1].usedPct;
      wkRem = windows[1].remainingPct;
      wkReset = windows[1].resetsAt;
    }

    return {
      available: windows.length > 0,
      providerId,
      providerLabel: String(
        entry.displayName ?? entry.label ?? entry.sourceLabel ?? emptyQuota(providerId).providerLabel,
      ),
      planLabel: typeof report.planLabel === "string" ? report.planLabel : null,
      fiveHourRemainingPct: fiveRem,
      fiveHourUsedPct: fiveUsed,
      fiveHourResetsAt: fiveReset,
      weeklyRemainingPct: wkRem,
      weeklyUsedPct: wkUsed,
      weeklyResetsAt: wkReset,
      windows,
      observedAt:
        typeof report.observedAt === "string"
          ? report.observedAt
          : typeof entry.fetchedAt === "string"
            ? entry.fetchedAt
            : typeof report.fetchedAt === "string"
              ? report.fetchedAt
              : fallbackObservedAt,
    };
  }

  return null;
}

export function invalidateQuotaCache(): void {
  paseoUsageCache = null;
  lastQuotaErrorAt = 0;
}

async function fetchPaseoUsageEntries(paseo: PaseoApi, forceRefresh: boolean): Promise<unknown[]> {
  const now = Date.now();
  if (!forceRefresh && paseoUsageCache && now - paseoUsageCache.at < QUOTA_CACHE_TTL_MS) {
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
      const entries = rawEntries
        .filter((item) => {
          if (!item || typeof item !== "object") return true;
          const rec = item as Record<string, unknown>;
          if (
            isAntigravityProvider(String(rec.provider ?? "")) ||
            isAntigravityProvider(String(rec.providerId ?? "")) ||
            isAntigravityProvider(String(rec.id ?? "")) ||
            isAntigravityProvider(String(rec.displayName ?? "")) ||
            isAntigravityProvider(String(rec.label ?? "")) ||
            isAntigravityProvider(String(rec.sourceId ?? ""))
          ) {
            return false;
          }
          const account = rec.account as Record<string, unknown> | null | undefined;
          if (
            account &&
            typeof account === "object" &&
            (isAntigravityProvider(String(account.provider ?? "")) ||
              isAntigravityProvider(String(account.providerId ?? "")))
          ) {
            return false;
          }
          const providers = rec.providers;
          if (typeof providers === "string" && isAntigravityProvider(providers)) {
            return false;
          }
          if (Array.isArray(providers)) {
            for (const p of providers) {
              if (typeof p === "string" && isAntigravityProvider(p)) return false;
              if (p && typeof p === "object") {
                const pr = p as Record<string, unknown>;
                if (
                  isAntigravityProvider(String(pr.provider ?? "")) ||
                  isAntigravityProvider(String(pr.providerId ?? "")) ||
                  isAntigravityProvider(String(pr.id ?? "")) ||
                  isAntigravityProvider(String(pr.displayName ?? "")) ||
                  isAntigravityProvider(String(pr.label ?? ""))
                ) {
                  return false;
                }
              }
            }
          }
          return true;
        })
        .map((item) => {
          if (!item || typeof item !== "object") return item;
          const rec = item as Record<string, unknown>;
          if (typeof rec.fetchedAt === "string") return item;
          return { ...rec, fetchedAt: fetchedAtIso };
        });
      paseoUsageCache = {
        at: fetchedAtMs,
        atIso: fetchedAtIso,
        entries,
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

export interface GetQuotaOptions {
  forceRefresh?: boolean;
  /**
   * Antigravity Safety Guard (Rule #1): `paseo.providers.listUsage()` may probe all host
   * usage sources, so it is ONLY permitted on explicit foreground user queries for
   * whitelisted non-Antigravity providers (never on background timers or passive subscriptions).
   */
  allowProviderUsageQuery?: boolean;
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
  // Antigravity Safety Guard (Rule #1): NEVER fetch or probe Antigravity quotas under any alias.
  if (isAntigravityProvider(providerId)) {
    return emptyQuota("antigravity");
  }

  const nowMs = Date.now();
  const forceRefresh = typeof options === "boolean" ? options : options.forceRefresh === true;
  const allowProviderUsageQuery =
    typeof options === "boolean" ? forceRefresh : options.allowProviderUsageQuery === true;
  const low = (providerId || "").toLowerCase().trim();
  const normalizedEmbedded = normalizeEmbeddedQuota(providerId, embeddedQuota, nowMs);

  // Codex: reuse local rollout rate_limits directly ONLY when the embedded snapshot is actually fresh;
  // stale local rollouts fall through to live/cached Paseo usage so old logs never claim fresh quota.
  if (low === "codex" && normalizedEmbedded?.isFresh && !forceRefresh) {
    return normalizedEmbedded.snapshot;
  }

  const isWhitelistedForUsageRpc = low === "claude" || low === "codex";
  if (isWhitelistedForUsageRpc && allowProviderUsageQuery) {
    const entries = await fetchPaseoUsageEntries(paseo, forceRefresh);
    const fromPaseo = extractQuotaFromPaseoEntries(providerId, entries, paseoUsageCache?.atIso ?? null);
    if (fromPaseo) return fromPaseo;
  } else if (isWhitelistedForUsageRpc && paseoUsageCache) {
    // Passive background reads only reuse already-cached entries in memory without probing host.
    const fromCached = extractQuotaFromPaseoEntries(providerId, paseoUsageCache.entries, paseoUsageCache.atIso);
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
