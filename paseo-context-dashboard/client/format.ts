import type { QuotaBalanceItem, QuotaSnapshot, QuotaWindowItem } from "../shared/contracts.js";
import { USD_TO_CNY_RATE, type DashboardLanguage, type DisplayCurrency } from "../shared/settings.js";

export function formatExactTokens(n: number): string {
  return Math.max(0, Math.round(n)).toLocaleString("en-US");
}

export function formatCompactTokens(n: number): string {
  const abs = Math.abs(n);
  if (abs >= 1_000_000_000) {
    const val = n / 1_000_000_000;
    return `${val >= 10 ? Math.round(val) : Math.round(val * 10) / 10}B`;
  }
  if (abs >= 1_000_000) {
    const val = n / 1_000_000;
    return `${val >= 10 ? Math.round(val) : Math.round(val * 10) / 10}M`;
  }
  if (abs >= 1_000) {
    const val = n / 1_000;
    return `${val >= 100 ? Math.round(val) : Math.round(val * 10) / 10}K`;
  }
  return `${Math.round(n)}`;
}

export function formatPct(n: number | null, digits = 1): string {
  if (n === null || !Number.isFinite(n)) return "--";
  return `${digits === 0 ? Math.round(n) : n.toFixed(digits)}%`;
}

export function formatSpeed(tokPerSec: number | null): string {
  if (tokPerSec === null || !Number.isFinite(tokPerSec) || tokPerSec <= 0) return "--";
  return tokPerSec.toFixed(1);
}

export function formatDurationMs(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms) || ms <= 0) return "--";
  if (ms < 1000) return `${Math.round(ms)}ms`;
  const sec = ms / 1000;
  if (sec < 59.95) return `${sec.toFixed(1)}s`;
  const totalSec = Math.round(sec);
  const m = Math.floor(totalSec / 60);
  const rem = totalSec % 60;
  return `${m}m ${rem}s`;
}

export function formatActiveDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "0m";
  const totalSec = Math.floor(ms / 1000);
  if (totalSec < 60) return `${totalSec}s`;
  const totalMin = Math.floor(totalSec / 60);
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  if (hours >= 24) {
    const days = Math.floor(hours / 24);
    const remHours = hours % 24;
    return remHours > 0 ? `${days}d ${remHours}h` : `${days}d`;
  }
  if (hours > 0) {
    return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
  }
  return `${mins}m`;
}

export function formatShortTimestamp(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "--";
  const d = new Date(ms);
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const mi = String(d.getMinutes()).padStart(2, "0");
  return `${mm}-${dd} ${hh}:${mi}`;
}

export function formatCountdown(resetsAt: string | null): string | null {
  if (!resetsAt) return null;
  const target = Date.parse(resetsAt);
  if (!Number.isFinite(target)) return null;
  const diffMs = target - Date.now();
  if (diffMs <= 0) return "0m";
  const totalMin = Math.floor(diffMs / 60_000);
  const days = Math.floor(totalMin / 1440);
  const hours = Math.floor((totalMin % 1440) / 60);
  const mins = totalMin % 60;
  if (days > 0) return `${days}d${hours}h`;
  if (hours > 0) return `${hours}h${mins}m`;
  return `${mins}m`;
}

export function formatAbsoluteResetTime(
  resetsAt: string | null,
  language: DashboardLanguage = "zh-CN",
): string | null {
  if (!resetsAt) return null;
  const target = Date.parse(resetsAt);
  if (!Number.isFinite(target)) return null;
  const d = new Date(target);
  const now = new Date();
  const hh = String(d.getHours()).padStart(2, "0");
  const mi = String(d.getMinutes()).padStart(2, "0");
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) {
    return language === "en" ? `Today ${hh}:${mi}` : `今天 ${hh}:${mi}`;
  }
  const tmrw = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const isTomorrow =
    d.getFullYear() === tmrw.getFullYear() &&
    d.getMonth() === tmrw.getMonth() &&
    d.getDate() === tmrw.getDate();
  if (isTomorrow) {
    return language === "en" ? `Tmrw ${hh}:${mi}` : `明天 ${hh}:${mi}`;
  }
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${mm}/${dd} ${hh}:${mi}`;
}

export function formatMoney(usd: number | null, currency: DisplayCurrency = "CNY"): string {
  if (usd === null || !Number.isFinite(usd)) return "--";
  const symbol = currency === "CNY" ? "¥" : "$";
  const amount = currency === "CNY" ? usd * USD_TO_CNY_RATE : usd;
  if (amount === 0) return `${symbol}0.00`;
  if (Math.abs(amount) < 0.01) return `${symbol}${amount.toFixed(4)}`;
  return `${symbol}${amount.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatMoneyAxisTick(usd: number, currency: DisplayCurrency = "CNY"): string {
  if (!Number.isFinite(usd) || usd <= 0) return "0";
  const symbol = currency === "CNY" ? "¥" : "$";
  const val = currency === "CNY" ? usd * USD_TO_CNY_RATE : usd;
  if (val >= 10_000) return `${symbol}${Math.round(val / 1000)}K`;
  if (val >= 1_000) return `${symbol}${(val / 1000).toFixed(1).replace(/\.0$/, "")}K`;
  if (val >= 100) return `${symbol}${Math.round(val)}`;
  return `${symbol}${val.toFixed(val < 1 ? 2 : 0)}`;
}

export function deriveShortWindowLabel(
  win: Pick<QuotaWindowItem, "id" | "label" | "shortLabel"> | null | undefined,
  language: DashboardLanguage = "zh-CN",
): string {
  if (!win) return "";
  const combined = `${win.id ?? ""} ${win.label ?? ""} ${win.shortLabel ?? ""}`.toLowerCase();
  if (
    combined.includes("5h") ||
    combined.includes("five_hour") ||
    combined.includes("5-hour") ||
    combined.includes("5 hour")
  ) {
    return "5h";
  }
  if (
    combined.includes("7d") ||
    combined.includes("seven_day") ||
    combined.includes("weekly") ||
    combined.includes("week")
  ) {
    return language === "en" ? "wk" : "周";
  }
  const explicitShort = (win.shortLabel ?? "").trim();
  if (explicitShort.length > 0 && explicitShort.length <= 8) {
    return explicitShort;
  }
  const unitMatch = combined.match(/\b(\d+\s*[mhdw])\b/i);
  if (unitMatch) {
    return unitMatch[1]!.replace(/\s+/g, "").toLowerCase();
  }
  if (combined.includes("daily") || combined.includes("day")) {
    return language === "en" ? "1d" : "日";
  }
  if (combined.includes("monthly") || combined.includes("month")) {
    return language === "en" ? "mo" : "月";
  }
  if (combined.includes("hourly") || combined.includes("hour")) {
    return "1h";
  }
  if (combined.includes("session")) {
    return language === "en" ? "sess" : language === "zh-TW" ? "會話" : "会话";
  }
  const fallback = (win.label ?? win.id ?? "").trim();
  return fallback.length > 8 ? fallback.slice(0, 8) : fallback;
}

export function formatCompactBalanceValue(balance: QuotaBalanceItem | null | undefined): string | null {
  if (!balance) return null;
  const val = balance.remaining ?? balance.used;
  if (val === null || !Number.isFinite(val)) return null;
  if (balance.unit === "usd") {
    const abs = Math.abs(val);
    if (abs > 0 && abs < 0.01) return `$${val.toFixed(4)}`;
    return `$${abs >= 100 ? Math.round(val) : val.toFixed(2)}`;
  }
  if (balance.unit === "tokens") {
    return `${formatCompactTokens(val)} tok`;
  }
  if (balance.unit === "credits") {
    const num = Math.abs(val) >= 1_000 ? formatCompactTokens(val) : String(Math.round(val * 100) / 100);
    return `${num} cr`;
  }
  const num = Math.abs(val) >= 1_000 ? formatCompactTokens(val) : String(Math.round(val));
  return `${num} req`;
}

export interface QuotaPrimaryDisplay {
  headerTag: string;
  primaryWindowLabel: string | null;
  primaryPct: number | null;
  secondaryWindowLabel: string | null;
  secondaryPct: number | null;
  balanceSummary: string | null;
  balanceSubtitle: string | null;
  primaryResetsAt: string | null;
}

export function resolveQuotaPrimaryDisplay(
  quota: QuotaSnapshot | null | undefined,
  language: DashboardLanguage = "zh-CN",
): QuotaPrimaryDisplay {
  if (!quota?.available) {
    return {
      headerTag: "",
      primaryWindowLabel: null,
      primaryPct: null,
      secondaryWindowLabel: null,
      secondaryPct: null,
      balanceSummary: null,
      balanceSubtitle: null,
      primaryResetsAt: null,
    };
  }

  const w0 = quota.windows[0] ?? null;
  const w1 = quota.windows[1] ?? null;
  const primaryPct = quota.fiveHourRemainingPct ?? w0?.remainingPct ?? null;
  const primaryWindowLabel =
    primaryPct !== null ? deriveShortWindowLabel(w0, language) || null : null;
  const secondaryPct = quota.weeklyRemainingPct ?? w1?.remainingPct ?? null;
  const secondaryWindowLabel =
    secondaryPct !== null
      ? deriveShortWindowLabel(w1, language) || (language === "en" ? "wk" : "周")
      : null;

  const b0 = quota.balances?.[0] ?? null;
  const balanceSummary = formatCompactBalanceValue(b0);
  let balanceSubtitle: string | null = null;
  if (b0) {
    const parts: string[] = [];
    if (b0.used !== null && b0.remaining !== null) {
      const usedFormatted = formatCompactBalanceValue({ ...b0, remaining: b0.used });
      if (usedFormatted) {
        parts.push(`${language === "en" ? "used" : "已用"} ${usedFormatted}`);
      }
    }
    if (b0.limit !== null && b0.limit > 0) {
      const limitFormatted = formatCompactBalanceValue({ ...b0, remaining: b0.limit });
      if (limitFormatted) {
        parts.push(`/ ${limitFormatted}`);
      }
    }
    if (parts.length > 0) {
      balanceSubtitle = parts.join(" ");
    } else if (b0.label) {
      balanceSubtitle = b0.label;
    }
  }

  const primaryResetsAt = quota.fiveHourResetsAt ?? w0?.resetsAt ?? b0?.resetsAt ?? null;
  const balanceTag = b0
    ? (b0.shortLabel?.trim() ||
        (b0.unit === "usd"
          ? "USD"
          : b0.unit === "credits"
            ? "CR"
            : b0.unit === "tokens"
              ? "TOK"
              : "REQ"))
    : "";
  const headerTag = primaryWindowLabel ?? balanceTag;

  return {
    headerTag,
    primaryWindowLabel,
    primaryPct,
    secondaryWindowLabel,
    secondaryPct,
    balanceSummary,
    balanceSubtitle,
    primaryResetsAt,
  };
}
