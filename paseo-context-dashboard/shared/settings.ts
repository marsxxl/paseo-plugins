import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

export const CacheDisplayModeSchema = z.enum(["total_only", "total_and_hit", "hit_only"]);
export type CacheDisplayMode = z.infer<typeof CacheDisplayModeSchema>;

export const ContextViewModeSchema = z.enum(["list", "bar"]);
export type ContextViewMode = z.infer<typeof ContextViewModeSchema>;

export const TrendModeSchema = z.enum(["total", "delta"]);
export type TrendMode = z.infer<typeof TrendModeSchema>;

export const LanguageSchema = z.enum(["zh-CN", "zh-TW", "en"]);
export type DashboardLanguage = z.infer<typeof LanguageSchema>;

export const EntryPlacementSchema = z.enum([
  "sidebar_header",
  "workspace_header",
  "sidebar_footer",
  "hidden",
]);
export type EntryPlacement = z.infer<typeof EntryPlacementSchema>;

export const FontDensitySchema = z.enum(["compact", "standard", "comfortable"]);
export type FontDensity = z.infer<typeof FontDensitySchema>;

export const PillLayoutSchema = z.enum(["separate", "merged"]);
export type PillLayout = z.infer<typeof PillLayoutSchema>;

export const ContextIconStyleSchema = z.enum(["vial", "ring"]);
export type ContextIconStyle = z.infer<typeof ContextIconStyleSchema>;

export const CurrencySchema = z.enum(["CNY", "USD"]);
export type DisplayCurrency = z.infer<typeof CurrencySchema>;

export const ReceiptMetricSchema = z.enum(["cost", "tokens"]);
export type ReceiptMetric = z.infer<typeof ReceiptMetricSchema>;

export const USD_TO_CNY_RATE = 7.25;

export const DashboardSettingsSchema = z.object({
  cacheDisplayMode: CacheDisplayModeSchema.default("total_and_hit"),
  contextViewMode: ContextViewModeSchema.default("list"),
  trendMode: TrendModeSchema.default("total"),
  language: LanguageSchema.default("zh-CN"),
  currency: CurrencySchema.default("CNY"),
  entryPlacement: EntryPlacementSchema.default("sidebar_header"),
  fontDensity: FontDensitySchema.default("compact"),
  pillLayout: PillLayoutSchema.default("separate"),
  contextIconStyle: ContextIconStyleSchema.default("vial"),
  vialAnimation: z.boolean().default(true),
  receiptAnimation: z.boolean().default(true),
  receiptFooterText: z.string().max(120).default("Paseo · AI Usage Receipt"),
  receiptBackgroundId: z.string().default("mint-teal"),
  receiptPadding: z.number().min(12).max(56).default(28),
  receiptMetric: ReceiptMetricSchema.default("cost"),
  showSpeedPill: z.boolean().default(true),
  showTokenPill: z.boolean().default(true),
  showContextPill: z.boolean().default(true),
});

export type DashboardSettings = z.infer<typeof DashboardSettingsSchema>;

export const DEFAULT_DASHBOARD_SETTINGS: DashboardSettings = {
  cacheDisplayMode: "total_and_hit",
  contextViewMode: "list",
  trendMode: "total",
  language: "zh-CN",
  currency: "CNY",
  entryPlacement: "sidebar_header",
  fontDensity: "compact",
  pillLayout: "separate",
  contextIconStyle: "vial",
  vialAnimation: true,
  receiptAnimation: true,
  receiptFooterText: "Paseo · AI Usage Receipt",
  receiptBackgroundId: "mint-teal",
  receiptPadding: 28,
  receiptMetric: "cost",
  showSpeedPill: true,
  showTokenPill: true,
  showContextPill: true,
};

export const dashboardSettings = defineSettings({
  id: "preferences",
  scope: "host",
  version: 4,
  schema: DashboardSettingsSchema,
  migrate(values, fromVersion) {
    const rec =
      values && typeof values === "object" ? { ...(values as Record<string, unknown>) } : {};
    if (fromVersion < 3 && (rec.pillLayout === "composer_inline" || !rec.pillLayout)) {
      rec.pillLayout = "separate";
    }
    if ("showQuotaPill" in rec) {
      delete rec.showQuotaPill;
    }
    return rec;
  },
});
