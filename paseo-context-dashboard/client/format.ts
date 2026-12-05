import { USD_TO_CNY_RATE, type DisplayCurrency } from "../shared/settings.js";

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
