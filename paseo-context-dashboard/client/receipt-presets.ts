import type { PluginSvgIcon } from "@getpaseo/plugin/client";
import type { ReceiptPeriod, TrackedProvider, UsageReceiptData } from "../shared/contracts.js";
import type { DashboardLanguage, DisplayCurrency, ReceiptMetric } from "../shared/settings.js";
import { formatCompactTokens, formatExactTokens, formatMoney, formatPct } from "./format.js";

export type ReceiptBgKind =
  | "transparent"
  | "gradient"
  | "radial"
  | "gingham"
  | "grid"
  | "dots"
  | "split"
  | "seigaiha"
  | "chevron"
  | "stripe";

export interface ReceiptBgPreset {
  id: string;
  labelZh: string;
  labelEn: string;
  kind: ReceiptBgKind;
  colors: readonly string[];
  accent?: string;
  darkSurface?: boolean;
}

export const RECEIPT_BG_PRESETS: readonly ReceiptBgPreset[] = [
  {
    id: "transparent",
    labelZh: "透明",
    labelEn: "Clear",
    kind: "transparent",
    colors: ["#F1F5F9", "#CBD5E1"],
  },
  {
    id: "mint-teal",
    labelZh: "薄荷青",
    labelEn: "Mint",
    kind: "gradient",
    colors: ["#14D4C8", "#5BE3C2", "#9BF2CF"],
  },
  {
    id: "peach-coral",
    labelZh: "落日桃",
    labelEn: "Sunset",
    kind: "gradient",
    colors: ["#FB928E", "#FDBA74", "#FDE68A"],
  },
  {
    id: "cobalt-sky",
    labelZh: "钴蓝海",
    labelEn: "Cobalt",
    kind: "gradient",
    colors: ["#38BDF8", "#2563EB", "#1E3A8A"],
    darkSurface: true,
  },
  {
    id: "warm-stone",
    labelZh: "暖石纸",
    labelEn: "Stone",
    kind: "gradient",
    colors: ["#EFECE4", "#E2DDD0", "#D6CFC0"],
  },
  {
    id: "obsidian-ink",
    labelZh: "烟熏黑",
    labelEn: "Obsidian",
    kind: "radial",
    colors: ["#273147", "#111520"],
    darkSurface: true,
  },
  {
    id: "forest-glow",
    labelZh: "幽林绿",
    labelEn: "Forest",
    kind: "radial",
    colors: ["#1D4D40", "#0C211B"],
    darkSurface: true,
  },
  {
    id: "gingham-coral",
    labelZh: "珊瑚格",
    labelEn: "Gingham",
    kind: "gingham",
    colors: ["#FAF5F2", "#E88476", "#DF6B5C"],
  },
  {
    id: "notebook-grid",
    labelZh: "方格纸",
    labelEn: "Grid",
    kind: "grid",
    colors: ["#F4EFE3", "#C7D2DA"],
  },
  {
    id: "indigo-dots",
    labelZh: "靛蓝点",
    labelEn: "Indigo",
    kind: "dots",
    colors: ["#203C78", "#3B5CA4"],
    darkSurface: true,
  },
  {
    id: "charcoal-dots",
    labelZh: "暗夜点",
    labelEn: "Charcoal",
    kind: "dots",
    colors: ["#16181D", "#343946"],
    darkSurface: true,
  },
  {
    id: "split-sage",
    labelZh: "双拼松",
    labelEn: "Split",
    kind: "split",
    colors: ["#EFECE1", "#255046"],
  },
  {
    id: "seigaiha-blue",
    labelZh: "青海波",
    labelEn: "Waves",
    kind: "seigaiha",
    colors: ["#24516B", "#7FAEC8"],
    darkSurface: true,
  },
  {
    id: "chevron-sand",
    labelZh: "暖沙纹",
    labelEn: "Chevron",
    kind: "chevron",
    colors: ["#EFE5CF", "#D7C6A5"],
  },
  {
    id: "terracotta-dots",
    labelZh: "陶土点",
    labelEn: "Clay",
    kind: "dots",
    colors: ["#BC6B4B", "#D99173"],
    darkSurface: true,
  },
  {
    id: "lavender-stripe",
    labelZh: "丁香纹",
    labelEn: "Lavender",
    kind: "stripe",
    colors: ["#E5E0F3", "#CEC6E5"],
  },
];

export function resolveReceiptBgPreset(id: string): ReceiptBgPreset {
  return RECEIPT_BG_PRESETS.find((p) => p.id === id) ?? RECEIPT_BG_PRESETS[1]!;
}

/**
 * Pure vector SVG backdrop for both preset swatches and the live preview frame.
 * Scoped per-instance IDs ensure zero SVG <defs> collisions across swatches, toolbar chips, and previews.
 */
export function buildBgPresetSvg(
  preset: ReceiptBgPreset,
  scope: "sw" | "bg",
  w = 400,
  h = 560,
  instanceId?: string,
): PluginSvgIcon {
  const safeInst = instanceId ? `_${instanceId.replace(/[^a-z0-9]/gi, "")}` : "";
  const uid = `rb_${scope}${safeInst}_${preset.id.replace(/[^a-z0-9]/gi, "")}`;
  const c0 = preset.colors[0] ?? "#14D4C8";
  const c1 = preset.colors[1] ?? c0;
  const c2 = preset.colors[2] ?? c1;
  const cell = scope === "sw" ? 12 : 26;

  let body = `<rect width="${w}" height="${h}" fill="${c0}"/>`;
  if (preset.kind === "transparent") {
    body = `<defs><pattern id="${uid}p" width="${cell}" height="${cell}" patternUnits="userSpaceOnUse"><rect width="${cell}" height="${cell}" fill="#FFFFFF"/><rect width="${cell / 2}" height="${cell / 2}" fill="#E2E8F0"/><rect x="${cell / 2}" y="${cell / 2}" width="${cell / 2}" height="${cell / 2}" fill="#E2E8F0"/></pattern></defs><rect width="${w}" height="${h}" fill="url(#${uid}p)"/>`;
  } else if (preset.kind === "gradient") {
    body = `<defs><linearGradient id="${uid}g" x1="0" y1="0" x2="0.85" y2="1"><stop offset="0%" stop-color="${c0}"/><stop offset="52%" stop-color="${c1}"/><stop offset="100%" stop-color="${c2}"/></linearGradient></defs><rect width="${w}" height="${h}" fill="url(#${uid}g)"/>`;
  } else if (preset.kind === "radial") {
    body = `<defs><radialGradient id="${uid}r" cx="50%" cy="35%" r="75%"><stop offset="0%" stop-color="${c0}"/><stop offset="100%" stop-color="${c1}"/></radialGradient></defs><rect width="${w}" height="${h}" fill="url(#${uid}r)"/>`;
  } else if (preset.kind === "gingham") {
    const step = scope === "sw" ? 16 : 36;
    const half = step / 2;
    body = `<defs><pattern id="${uid}p" width="${step}" height="${step}" patternUnits="userSpaceOnUse"><rect width="${step}" height="${step}" fill="${c0}"/><rect width="${half}" height="${step}" fill="${c1}" fill-opacity="0.45"/><rect width="${step}" height="${half}" fill="${c1}" fill-opacity="0.45"/><rect width="${half}" height="${half}" fill="${c2}" fill-opacity="0.35"/></pattern></defs><rect width="${w}" height="${h}" fill="url(#${uid}p)"/>`;
  } else if (preset.kind === "grid") {
    const step = scope === "sw" ? 12 : 28;
    body = `<defs><pattern id="${uid}p" width="${step}" height="${step}" patternUnits="userSpaceOnUse"><rect width="${step}" height="${step}" fill="${c0}"/><path d="M ${step} 0 L 0 0 0 ${step}" fill="none" stroke="${c1}" stroke-width="${scope === "sw" ? 1 : 1.2}"/></pattern></defs><rect width="${w}" height="${h}" fill="url(#${uid}p)"/>`;
  } else if (preset.kind === "dots") {
    const step = scope === "sw" ? 10 : 22;
    const r = scope === "sw" ? 1.5 : 2.6;
    body = `<defs><pattern id="${uid}p" width="${step}" height="${step}" patternUnits="userSpaceOnUse"><rect width="${step}" height="${step}" fill="${c0}"/><circle cx="${step / 2}" cy="${step / 2}" r="${r}" fill="${c1}"/></pattern></defs><rect width="${w}" height="${h}" fill="url(#${uid}p)"/>`;
  } else if (preset.kind === "split") {
    body = `<rect width="${w}" height="${h}" fill="${c0}"/><rect x="${Math.round(w * 0.5)}" y="0" width="${Math.ceil(w * 0.5)}" height="${h}" fill="${c1}"/>`;
  } else if (preset.kind === "seigaiha") {
    const step = scope === "sw" ? 16 : 36;
    const half = step / 2;
    body = `<defs><pattern id="${uid}p" width="${step}" height="${half}" patternUnits="userSpaceOnUse"><rect width="${step}" height="${half}" fill="${c0}"/><circle cx="${half}" cy="${half}" r="${half}" fill="none" stroke="${c1}" stroke-opacity="0.55" stroke-width="1"/><circle cx="${half}" cy="${half}" r="${half * 0.64}" fill="none" stroke="${c1}" stroke-opacity="0.4" stroke-width="1"/><circle cx="0" cy="0" r="${half}" fill="none" stroke="${c1}" stroke-opacity="0.55" stroke-width="1"/><circle cx="${step}" cy="0" r="${half}" fill="none" stroke="${c1}" stroke-opacity="0.55" stroke-width="1"/></pattern></defs><rect width="${w}" height="${h}" fill="url(#${uid}p)"/>`;
  } else if (preset.kind === "chevron") {
    const step = scope === "sw" ? 16 : 34;
    const half = step / 2;
    body = `<defs><pattern id="${uid}p" width="${step}" height="${step}" patternUnits="userSpaceOnUse"><rect width="${step}" height="${step}" fill="${c0}"/><path d="M0 ${half} L${half} 0 L${step} ${half} L${step} ${step * 0.78} L${half} ${step * 0.28} L0 ${step * 0.78} Z" fill="${c1}"/></pattern></defs><rect width="${w}" height="${h}" fill="url(#${uid}p)"/>`;
  } else if (preset.kind === "stripe") {
    const step = scope === "sw" ? 10 : 22;
    body = `<defs><pattern id="${uid}p" width="${step}" height="${step}" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="${step}" height="${step}" fill="${c0}"/><rect width="${step * 0.34}" height="${step}" fill="${c1}"/></pattern></defs><rect width="${w}" height="${h}" fill="url(#${uid}p)"/>`;
  }

  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid slice">${body}</svg>`,
  };
}

export interface ReceiptRenderRow {
  label: string;
  value: string;
}

export interface ReceiptRenderProvider {
  provider: TrackedProvider;
  label: string;
  value: string;
  models: Array<{ label: string; value: string }>;
}

/**
 * Single source of truth consumed by BOTH the live React Native thermal receipt view
 * and the pure-vector 2D Canvas @2x PNG exporter.
 */
export interface ReceiptRenderModel {
  title: string;
  subtitle: string;
  receiptNo: string;
  periodLabelKey: string;
  periodDisplay: string;
  issuedLabelKey: string;
  issuedDisplay: string;
  heroEyebrow: string;
  heroValue: string;
  heroCaption: string;
  statRows: ReceiptRenderRow[];
  colLeftHeader: string;
  colRightHeader: string;
  providers: ReceiptRenderProvider[];
  emptyText: string;
  tokenRows: ReceiptRenderRow[];
  footerLines: string[];
  filename: string;
}

function parseDateParts(dateKey: string): { y: number; m: number; d: number; dow: number } | null {
  const parts = dateKey.split("-").map(Number);
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return null;
  const dt = new Date(parts[0], parts[1] - 1, parts[2]);
  return { y: parts[0], m: parts[1], d: parts[2], dow: dt.getDay() };
}

const ZH_WEEKDAYS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"] as const;
const ZH_TW_WEEKDAYS = ["週日", "週一", "週二", "週三", "週四", "週五", "週六"] as const;
const EN_WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const EN_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

export function formatReceiptPeriodChip(
  period: ReceiptPeriod,
  startDate: string | null,
  endDate: string,
  lang: DashboardLanguage,
): string {
  const s = startDate ? parseDateParts(startDate) : null;
  const e = parseDateParts(endDate);
  if (period === "all") {
    if (lang === "en") return s && e ? `${startDate} – ${endDate}` : "All Time";
    return lang === "zh-TW" ? "全部歷史" : "全部历史";
  }
  if (period === "day" && e) {
    if (lang === "en") return `${EN_MONTHS[e.m - 1]} ${e.d}, ${e.y} (${EN_WEEKDAYS[e.dow]})`;
    const wd = lang === "zh-TW" ? ZH_TW_WEEKDAYS[e.dow] : ZH_WEEKDAYS[e.dow];
    return `${e.y}年${e.m}月${e.d}日 ${wd}`;
  }
  if (period === "month" && e) {
    if (lang === "en") return `${EN_MONTHS[e.m - 1]} ${e.y}`;
    return `${e.y}年${e.m}月`;
  }
  if (s && e) {
    if (lang === "en") {
      return `${EN_MONTHS[s.m - 1]} ${s.d} – ${EN_MONTHS[e.m - 1]} ${e.d}`;
    }
    return `${s.m}月${s.d}日 – ${e.m}月${e.d}日`;
  }
  return endDate;
}

function formatReceiptRangeLine(
  period: ReceiptPeriod,
  startDate: string | null,
  endDate: string,
  lang: DashboardLanguage,
): string {
  const s = startDate ? parseDateParts(startDate) : null;
  const e = parseDateParts(endDate);
  if (period === "day" && e) {
    if (lang === "en") return `${endDate} (${EN_WEEKDAYS[e.dow]})`;
    return `${e.y}年${e.m}月${e.d}日`;
  }
  if (s && e) {
    if (lang === "en") return `${startDate} - ${endDate}`;
    return `${s.y}年${s.m}月${s.d}日 - ${e.y}年${e.m}月${e.d}日`;
  }
  return endDate;
}

function formatIssuedAt(iso: string, lang: DashboardLanguage): string {
  const ms = Date.parse(iso);
  const d = Number.isFinite(ms) ? new Date(ms) : new Date();
  const y = d.getFullYear();
  const m = d.getMonth() + 1;
  const day = d.getDate();
  const hh = String(d.getHours()).padStart(2, "0");
  const mi = String(d.getMinutes()).padStart(2, "0");
  if (lang === "en") {
    return `${y}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")} ${hh}:${mi}`;
  }
  return `${y}年${m}月${day}日 ${hh}:${mi}`;
}

export function buildReceiptRenderModel(
  receipt: UsageReceiptData,
  options: {
    lang: DashboardLanguage;
    currency: DisplayCurrency;
    metric: ReceiptMetric;
    footerText: string;
  },
): ReceiptRenderModel {
  const { lang, currency, metric, footerText } = options;
  const isEn = lang === "en";
  const isTw = lang === "zh-TW";

  const titleByPeriod: Record<ReceiptPeriod, string> = isEn
    ? {
        day: "DAILY AI RECEIPT",
        week: "WEEKLY AI RECEIPT",
        month: "MONTHLY AI RECEIPT",
        all: "ALL-TIME AI RECEIPT",
      }
    : isTw
      ? {
          day: "每日 AI 帳單",
          week: "每週 AI 帳單",
          month: "每月 AI 帳單",
          all: "AI 用量總帳單",
        }
      : {
          day: "每日 AI 账单",
          week: "每周 AI 账单",
          month: "每月 AI 账单",
          all: "AI 用量总账单",
        };

  const isCost = metric === "cost";
  const heroValue = isCost
    ? formatMoney(receipt.totalCostUsd, currency)
    : formatCompactTokens(receipt.totalTokens);

  const heroEyebrow = isEn
    ? isCost
      ? "ESTIMATED API COST"
      : "TOTAL TOKEN USAGE"
    : isTw
      ? isCost
        ? "API 估算總費用"
        : "TOKEN 總消耗"
      : isCost
        ? "API 估算总费用"
        : "TOKEN 总消耗";

  const savedFormatted = formatMoney(receipt.cacheSavingsUsd, currency);
  const heroCaption = isCost
    ? receipt.cacheSavingsUsd > 0.01
      ? isEn
        ? `API rate estimate · Cache saved ~${savedFormatted}`
        : isTw
          ? `按 API 價格折算 · 快取已省 ~${savedFormatted}`
          : `按 API 价格折算 · 缓存已省 ~${savedFormatted}`
      : isEn
        ? "Estimated at API list rates · Not an invoice"
        : isTw
          ? "按 API 價格折算 · 非正式發票"
          : "按 API 价格折算 · 非正式发票"
    : isEn
      ? `Est. ${formatMoney(receipt.totalCostUsd, currency)} · Cache hit ${formatPct(receipt.cacheHitRatePct, 0)}`
      : isTw
        ? `估算費用 ${formatMoney(receipt.totalCostUsd, currency)} · 快取命中 ${formatPct(receipt.cacheHitRatePct, 0)}`
        : `估算费用 ${formatMoney(receipt.totalCostUsd, currency)} · 缓存命中 ${formatPct(receipt.cacheHitRatePct, 0)}`;

  const statRows: ReceiptRenderRow[] = [
    {
      label: isEn ? "Streak" : isTw ? "連續使用" : "连续使用",
      value: isEn ? `${receipt.streakDays} d` : `${receipt.streakDays} 天`,
    },
    {
      label: isEn ? "Requests" : isTw ? "請求數" : "请求数",
      value: formatExactTokens(receipt.requests),
    },
  ];

  if (receipt.period === "day") {
    const vsPct = isCost ? receipt.vsDailyAvgCostPct : receipt.vsDailyAvgTokensPct;
    statRows.push({
      label: isEn ? "Sessions" : isTw ? "會話數" : "会话数",
      value: formatExactTokens(receipt.sessions),
    });
    statRows.push({
      label: isEn ? "vs Daily Avg" : isTw ? "對比日均" : "对比日均",
      value: vsPct === null ? "--" : `${vsPct >= 0 ? "+" : ""}${vsPct}%`,
    });
  } else {
    statRows.push({
      label: isEn ? "Active Days" : isTw ? "活躍天數" : "活跃天数",
      value:
        receipt.periodTotalDays > 0
          ? `${receipt.activeDays} / ${receipt.periodTotalDays}`
          : `${receipt.activeDays}`,
    });
    statRows.push({
      label: isEn ? "Active Daily Avg" : isTw ? "活躍日均" : "活跃日均",
      value: isCost
        ? formatMoney(receipt.avgDailyCostUsd, currency)
        : receipt.avgDailyTokens !== null
          ? formatCompactTokens(receipt.avgDailyTokens)
          : "--",
    });
  }

  const providers: ReceiptRenderProvider[] = receipt.providers.map((p) => {
    const models = p.models.map((m) => ({
      label: m.modelLabel.toUpperCase(),
      value: isCost
        ? formatMoney(m.estimatedCostUsd, currency)
        : formatCompactTokens(m.totalTokens),
    }));
    if (p.otherModelsCount > 0) {
      models.push({
        label: isEn
          ? `+${p.otherModelsCount} OTHER MODELS`
          : isTw
            ? `其餘 ${p.otherModelsCount} 個模型`
            : `其余 ${p.otherModelsCount} 个模型`,
        value: "",
      });
    }
    return {
      provider: p.provider,
      label: p.label.toUpperCase(),
      value: isCost
        ? formatMoney(p.estimatedCostUsd, currency)
        : formatCompactTokens(p.totalTokens),
      models,
    };
  });

  const tokenRows: ReceiptRenderRow[] = [
    {
      label: isEn ? "TOTAL TOKENS" : isTw ? "TOKEN 總量" : "TOKEN 总量",
      value: formatCompactTokens(receipt.totalTokens),
    },
    {
      label: isEn ? "Input (Uncached)" : isTw ? "輸入" : "输入",
      value: formatCompactTokens(receipt.inputTokens),
    },
    {
      label: isEn ? "Output" : isTw ? "輸出" : "输出",
      value: formatCompactTokens(receipt.outputTokens),
    },
    {
      label: isEn ? "Cache Hit Rate" : isTw ? "快取命中率" : "缓存命中率",
      value: formatPct(receipt.cacheHitRatePct, 0),
    },
  ];

  const footerLines = footerText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0)
    .slice(0, 3);

  const dateTag =
    receipt.startDate && receipt.startDate !== receipt.endDate
      ? `${receipt.startDate}_to_${receipt.endDate}`
      : receipt.endDate;

  return {
    title: titleByPeriod[receipt.period],
    subtitle: `PASEO · #${receipt.receiptNo}`,
    receiptNo: receipt.receiptNo,
    periodLabelKey:
      receipt.period === "day"
        ? isEn
          ? "Date"
          : "日期"
        : isEn
          ? "Period"
          : isTw
            ? "區間"
            : "区间",
    periodDisplay: formatReceiptRangeLine(receipt.period, receipt.startDate, receipt.endDate, lang),
    issuedLabelKey: isEn ? "Issued" : isTw ? "開具" : "开具",
    issuedDisplay: formatIssuedAt(receipt.generatedAt, lang),
    heroEyebrow,
    heroValue,
    heroCaption,
    statRows,
    colLeftHeader: isEn ? "AGENT / MODEL" : "AGENT / 模型",
    colRightHeader: isCost ? (isEn ? "COST" : isTw ? "費用" : "费用") : "TOKENS",
    providers,
    emptyText: isEn
      ? "No usage recorded in this period"
      : isTw
        ? "此區間暫無用量記錄"
        : "该区间暂无用量记录",
    tokenRows,
    footerLines,
    filename: `paseo-usage-${receipt.period}-${dateTag}.png`,
  };
}
