import type { PluginTheme } from "@getpaseo/plugin";
import type { PluginSvgIcon } from "@getpaseo/plugin/client";
import { useRpc } from "@getpaseo/plugin/client";
import { Icon, TextInput, useToast } from "@getpaseo/plugin/client/ui";
import { memo, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  Animated,
  Easing,
  Image,
  PanResponder,
  Platform,
  Pressable,
  Text,
  View,
} from "react-native";
import {
  copyReceiptPngRpc,
  getUsageReceiptRpc,
  saveReceiptPngRpc,
  type ProviderFilter,
  type ReceiptPeriod,
  type TrackedProvider,
  type UsageReceiptData,
} from "../shared/contracts.js";
import type { DashboardLanguage, DisplayCurrency, ReceiptMetric } from "../shared/settings.js";
import { SegmentedControl } from "./charts.js";
import { ACCENT, getTypeScale, TABULAR_NUMS, TactileButton } from "./design.js";
import {
  buildBgPresetSvg,
  buildReceiptRenderModel,
  formatReceiptPeriodChip,
  RECEIPT_BG_PRESETS,
  resolveReceiptBgPreset,
  type ReceiptBgPreset,
  type ReceiptRenderModel,
} from "./receipt-presets.js";
import { useDashboardPreferences } from "./use-telemetry.js";
import {
  copyPngDataUrlToWebClipboard,
  pickLocalImageDataUrl,
  renderReceiptToPngDataUrl,
  triggerWebPngDownload,
} from "./web.js";

const USE_NATIVE_DRIVER = Platform.OS !== "web";

type AnimPhase = "printing" | "ready_to_tear" | "tearing" | "framed";

const PROVIDER_GLYPH_SVGS: Record<TrackedProvider, PluginSvgIcon> = {
  antigravity: {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="none"><path d="M3.2 12.6L8 3.2L12.8 12.6" stroke="#18181B" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><circle cx="8" cy="9.6" r="1.5" fill="#18181B"/></svg>`,
  },
  claude: {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="none" stroke="#18181B" stroke-width="1.45" stroke-linecap="round"><line x1="8" y1="2.2" x2="8" y2="5.6"/><line x1="8" y1="10.4" x2="8" y2="13.8"/><line x1="2.2" y1="8" x2="5.6" y2="8"/><line x1="10.4" y1="8" x2="13.8" y2="8"/><line x1="3.9" y1="3.9" x2="6.3" y2="6.3"/><line x1="9.7" y1="9.7" x2="12.1" y2="12.1"/><line x1="12.1" y1="3.9" x2="9.7" y2="6.3"/><line x1="6.3" y1="9.7" x2="3.9" y2="12.1"/></svg>`,
  },
  codex: {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="none"><circle cx="8" cy="8" r="4.8" stroke="#18181B" stroke-width="1.65"/><circle cx="8" cy="8" r="1.8" fill="#18181B"/></svg>`,
  },
};

function buildSawtoothEdgeSvg(width = 360, toothW = 10, toothH = 6): PluginSvgIcon {
  const teeth = Math.max(12, Math.round(width / toothW));
  const step = width / teeth;
  const pts: string[] = [`0,0`, `${width},0`];
  for (let i = teeth - 1; i >= 0; i -= 1) {
    const midX = ((i + 0.5) * step).toFixed(2);
    const leftX = (i * step).toFixed(2);
    pts.push(`${midX},${toothH}`, `${leftX},0`);
  }
  // Square viewBox (width x width) so <Icon size={width} /> renders exact 1:1 toothH in the top strip
  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${width}"><polygon points="${pts.join(" ")}" fill="#FAF8F2"/></svg>`,
  };
}

const SAWTOOTH_SVG = buildSawtoothEdgeSvg(360, 10, 6);

function buildMicroBarcodeSvg(seed: string): PluginSvgIcon {
  const barW = 140;
  const barH = 12;
  const rects: string[] = [];
  let x = 0;
  let idx = 0;
  const safeSeed = seed || "PS-261130";
  while (x < barW - 2) {
    const ch = safeSeed.charCodeAt(idx % safeSeed.length) + idx * 17;
    const w = (ch % 3) + 1;
    const gap = ((ch >> 2) % 3) + 1.5;
    rects.push(`<rect x="${x.toFixed(1)}" y="0" width="${Math.min(w, barW - x).toFixed(1)}" height="${barH}" fill="#18181B" fill-opacity="0.24"/>`);
    x += w + gap;
    idx += 1;
  }
  // Square viewBox (140 x 140) with bars in top 12 units so <Icon size={136} /> inside height:12 renders exact 1:1
  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${barW} ${barW}">${rects.join("")}</svg>`,
  };
}

function DashedRule() {
  return (
    <View
      style={{
        height: 1,
        borderBottomWidth: 1,
        borderStyle: "dashed",
        borderColor: "#CFC9BC",
        marginVertical: 11,
      }}
    />
  );
}

const ThermalPaperView = memo(function ThermalPaperView({
  model,
  width,
}: {
  model: ReceiptRenderModel;
  width: number;
}) {
  const barcodeSvg = useMemo(() => buildMicroBarcodeSvg(model.receiptNo), [model.receiptNo]);
  const monoFont = Platform.OS === "ios" || Platform.OS === "web" ? "monospace" : undefined;

  return (
    <View style={{ width, alignItems: "stretch" }}>
      <View
        style={{
          backgroundColor: "#FAF8F2",
          paddingHorizontal: 24,
          paddingTop: 26,
          paddingBottom: 16,
          borderTopWidth: 1,
          borderTopColor: "rgba(24,24,27,0.06)",
        }}
      >
        {/* Receipt Header */}
        <View style={{ alignItems: "center", gap: 4 }}>
          <Text
            style={{
              fontSize: 19,
              fontWeight: "700",
              letterSpacing: 0.4,
              color: "#18181B",
            }}
          >
            {model.title}
          </Text>
          <Text
            style={[
              {
                fontSize: 10.5,
                fontWeight: "500",
                color: "#78756C",
                fontFamily: monoFont,
                letterSpacing: 0.6,
              },
              TABULAR_NUMS,
            ]}
          >
            {model.subtitle}
          </Text>
        </View>

        {/* Period & Issued Meta */}
        <View style={{ marginTop: 14, gap: 4 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
            <Text style={{ fontSize: 10.5, color: "#78756C", fontFamily: monoFont }}>
              {model.periodLabelKey}
            </Text>
            <Text
              numberOfLines={1}
              style={[{ fontSize: 10.5, fontWeight: "500", color: "#2E2D29", fontFamily: monoFont }, TABULAR_NUMS]}
            >
              {model.periodDisplay}
            </Text>
          </View>
          <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
            <Text style={{ fontSize: 10.5, color: "#78756C", fontFamily: monoFont }}>
              {model.issuedLabelKey}
            </Text>
            <Text
              numberOfLines={1}
              style={[{ fontSize: 10.5, fontWeight: "500", color: "#2E2D29", fontFamily: monoFont }, TABULAR_NUMS]}
            >
              {model.issuedDisplay}
            </Text>
          </View>
        </View>

        <DashedRule />

        {/* Hero Big Figure */}
        <View style={{ alignItems: "center", paddingVertical: 4, gap: 4 }}>
          <Text
            style={{
              fontSize: 10.5,
              fontWeight: "600",
              color: "#78756C",
              letterSpacing: 0.8,
              fontFamily: monoFont,
            }}
          >
            {model.heroEyebrow}
          </Text>
          <Text
            style={[
              {
                fontSize: 34,
                fontWeight: "800",
                letterSpacing: -1,
                color: "#111114",
                fontFamily: monoFont,
              },
              TABULAR_NUMS,
            ]}
          >
            {model.heroValue}
          </Text>
          <Text style={{ fontSize: 10.5, color: "#8C887E", textAlign: "center" }}>
            {model.heroCaption}
          </Text>
        </View>

        <DashedRule />

        {/* Key Stats */}
        <View style={{ gap: 5.5 }}>
          {model.statRows.map((row) => (
            <View key={row.label} style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
              <Text style={{ fontSize: 11.5, color: "#5B5850" }}>{row.label}</Text>
              <Text
                style={[
                  { fontSize: 11.5, fontWeight: "600", color: "#18181B", fontFamily: monoFont },
                  TABULAR_NUMS,
                ]}
              >
                {row.value}
              </Text>
            </View>
          ))}
        </View>

        <DashedRule />

        {/* Provider / Model Breakdown */}
        <View style={{ gap: 9 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <Text style={{ fontSize: 10, fontWeight: "600", color: "#8C887E", fontFamily: monoFont }}>
              {model.colLeftHeader}
            </Text>
            <Text style={{ fontSize: 10, fontWeight: "600", color: "#8C887E", fontFamily: monoFont }}>
              {model.colRightHeader}
            </Text>
          </View>

          {model.providers.length === 0 ? (
            <Text style={{ fontSize: 11.5, color: "#8C887E", textAlign: "center", paddingVertical: 10 }}>
              {model.emptyText}
            </Text>
          ) : (
            model.providers.map((p) => (
              <View key={p.provider} style={{ gap: 3.5 }}>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flex: 1, minWidth: 0 }}>
                    <Icon icon={PROVIDER_GLYPH_SVGS[p.provider]} size={13} />
                    <Text
                      numberOfLines={1}
                      style={{ fontSize: 11.5, fontWeight: "700", color: "#18181B", fontFamily: monoFont }}
                    >
                      {p.label}
                    </Text>
                  </View>
                  <Text
                    style={[
                      { fontSize: 11.5, fontWeight: "700", color: "#18181B", fontFamily: monoFont },
                      TABULAR_NUMS,
                    ]}
                  >
                    {p.value}
                  </Text>
                </View>

                {p.models.map((m, idx) => (
                  <View
                    key={`${p.provider}-${m.label}-${idx}`}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "space-between",
                      paddingLeft: 14,
                      gap: 8,
                    }}
                  >
                    <Text
                      numberOfLines={1}
                      style={{ fontSize: 10.5, color: "#6E6B62", fontFamily: monoFont, flex: 1 }}
                    >
                      • {m.label}
                    </Text>
                    {m.value ? (
                      <Text
                        style={[
                          { fontSize: 10.5, fontWeight: "500", color: "#4A4842", fontFamily: monoFont },
                          TABULAR_NUMS,
                        ]}
                      >
                        {m.value}
                      </Text>
                    ) : null}
                  </View>
                ))}
              </View>
            ))
          )}
        </View>

        <DashedRule />

        {/* Token Summary */}
        <View style={{ gap: 5 }}>
          {model.tokenRows.map((row, idx) => (
            <View key={row.label} style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
              <Text
                style={{
                  fontSize: 11.5,
                  fontWeight: idx === 0 ? "600" : "400",
                  color: idx === 0 ? "#2E2D29" : "#6E6B62",
                }}
              >
                {row.label}
              </Text>
              <Text
                style={[
                  {
                    fontSize: 11.5,
                    fontWeight: idx === 0 ? "700" : "600",
                    color: idx === 0 ? "#18181B" : "#3E3C37",
                    fontFamily: monoFont,
                  },
                  TABULAR_NUMS,
                ]}
              >
                {row.value}
              </Text>
            </View>
          ))}
        </View>

        <DashedRule />

        {/* Custom Footer Signature (omitted cleanly when empty) */}
        <View style={{ alignItems: "center", gap: 6, paddingTop: 2 }}>
          {model.footerLines.length > 0 ? (
            <View style={{ alignItems: "center", gap: 2 }}>
              {model.footerLines.map((line, i) => (
                <Text
                  key={`${i}-${line}`}
                  style={{ fontSize: 10.5, color: "#78756C", textAlign: "center" }}
                >
                  {line}
                </Text>
              ))}
            </View>
          ) : null}
          <View style={{ marginTop: 4, width: 136, height: 12, overflow: "hidden", opacity: 0.9 }}>
            <Icon icon={barcodeSvg} size={136} />
          </View>
        </View>
      </View>

      {/* Bottom Serrated Sawtooth Thermal Paper Edge */}
      <View style={{ width, height: 6, overflow: "hidden" }}>
        <Icon icon={SAWTOOTH_SVG} size={width} />
      </View>
    </View>
  );
});

const BackgroundSwatch = memo(function BackgroundSwatch({
  preset,
  selected,
  onSelect,
  theme,
}: {
  preset: ReceiptBgPreset;
  selected: boolean;
  onSelect: () => void;
  theme: PluginTheme;
}) {
  const rawSwatchId = useId();
  const swIcon = useMemo(
    () => buildBgPresetSvg(preset, "sw", 48, 48, rawSwatchId),
    [preset, rawSwatchId],
  );
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onSelect}
      style={({ pressed }) => ({
        width: 44,
        height: 44,
        borderRadius: 10,
        overflow: "hidden",
        borderWidth: selected ? 2.2 : 1,
        borderColor: selected ? ACCENT.blue : theme.colors.border,
        opacity: pressed ? 0.8 : 1,
        transform: [{ scale: pressed ? 0.95 : 1 }],
      })}
    >
      <Icon icon={swIcon} size={44} />
    </Pressable>
  );
});

function getReceiptUiStrings(lang: DashboardLanguage) {
  if (lang === "en") {
    return {
      back: "Back",
      day: "Day",
      week: "Week",
      month: "Month",
      all: "All",
      today: "Today",
      metricCost: "Cost",
      metricTokens: "Tokens",
      animLabel: "Print FX",
      replay: "Replay",
      bgButton: "Style",
      copyPng: "Copy Image",
      copied: "Copied",
      savePng: "Save PNG",
      saving: "Saving…",
      copySuccess: "Copied @2x receipt PNG to clipboard",
      copyFail: "Failed to copy receipt image",
      saveSuccess: (path: string) => `Saved PNG to ${path}`,
      saveFail: "Failed to save PNG",
      printing: "THERMAL PRINTER · FEEDING PAPER…",
      skipAnim: "Skip",
      tearHint: "Pull down or click to tear receipt",
      tearButton: "Tear Off",
      styleTitle: "Card Style & Footer",
      bgSection: "Backdrop",
      customBg: "Photo",
      clearCustomBg: "Remove photo",
      paddingLabel: "Padding",
      footerLabel: "Custom Footer Signature",
      footerPlaceholder: "Add your handle or tagline (leave empty to hide)",
      footerClear: "Clear",
      footerReset: "Default",
      animRowTitle: "Thermal Print & Tear Animation",
      animRowHintOn: "Scheme A: Stepped thermal paper feed + tear-off transition",
      animRowHintOff: "Scheme B: Instant static receipt card for quick export",
      loading: "Generating usage receipt…",
      loadFailed: "Failed to generate usage receipt",
      retry: "Retry",
    };
  }
  if (lang === "zh-TW") {
    return {
      back: "返回看板",
      day: "日",
      week: "週",
      month: "月",
      all: "全部",
      today: "今天",
      metricCost: "費用",
      metricTokens: "Token",
      animLabel: "列印動效",
      replay: "重播",
      bgButton: "背景與署名",
      copyPng: "複製圖片",
      copied: "已複製",
      savePng: "儲存 PNG",
      saving: "匯出中…",
      copySuccess: "已複製高清 @2x 小票到剪貼簿",
      copyFail: "複製圖片失敗",
      saveSuccess: (path: string) => `已儲存高清 PNG：${path}`,
      saveFail: "儲存 PNG 失敗",
      printing: "熱敏列印中 · 正在出紙…",
      skipAnim: "跳過動效",
      tearHint: "向下輕拉或點擊虛線撕下小票",
      tearButton: "沿虛線撕下",
      styleTitle: "背景與底部署名",
      bgSection: "背景樣式",
      customBg: "自訂圖",
      clearCustomBg: "移除背景圖",
      paddingLabel: "邊距",
      footerLabel: "自訂底部署名",
      footerPlaceholder: "輸入暱稱、簽名或網址（留空即隱藏署名）",
      footerClear: "留空",
      footerReset: "預設",
      animRowTitle: "熱敏出紙與撕紙動畫",
      animRowHintOn: "已開啟（方案 A）：分段步進出紙 + 沿虛線撕下轉場",
      animRowHintOff: "已關閉（方案 B）：極簡直出靜態帳單小票",
      loading: "正在統計區間帳單…",
      loadFailed: "生成區間帳單失敗",
      retry: "重試",
    };
  }
  return {
    back: "返回看板",
    day: "日",
    week: "周",
    month: "月",
    all: "全部",
    today: "今天",
    metricCost: "费用",
    metricTokens: "Token",
    animLabel: "打印动效",
    replay: "重播",
    bgButton: "背景与署名",
    copyPng: "复制图片",
    copied: "已复制",
    savePng: "保存 PNG",
    saving: "导出中…",
    copySuccess: "已复制高清 @2x 小票到剪贴板",
    copyFail: "复制图片失败",
    saveSuccess: (path: string) => `已保存高清 PNG：${path}`,
    saveFail: "保存 PNG 失败",
    printing: "热敏打印中 · 正在出纸…",
    skipAnim: "跳过动效",
    tearHint: "向下轻拉或点击沿虚线撕下小票",
    tearButton: "沿虚线撕下",
    styleTitle: "背景与底部署名",
    bgSection: "背景样式",
    customBg: "自定义图",
    clearCustomBg: "移除背景图",
    paddingLabel: "边距",
    footerLabel: "自定义底部署名",
    footerPlaceholder: "输入昵称、签名或网址（留空即隐藏署名）",
    footerClear: "留空",
    footerReset: "默认",
    animRowTitle: "热敏出纸与撕纸动画",
    animRowHintOn: "已开启（方案 A）：分段步进出纸 + 沿虚线撕下转场",
    animRowHintOff: "已关闭（方案 B）：极简直出静态账单小票",
    loading: "正在统计区间账单…",
    loadFailed: "生成区间账单失败",
    retry: "重试",
  };
}

export function ReceiptShareStudio({
  theme,
  compact,
  providerFilter,
  initialPeriod = "week",
  onClose,
}: {
  theme: PluginTheme;
  compact: boolean;
  providerFilter: ProviderFilter;
  initialPeriod?: ReceiptPeriod;
  onClose: () => void;
}) {
  const { values: prefs, update } = useDashboardPreferences();
  const getReceipt = useRpc(getUsageReceiptRpc);
  const savePng = useRpc(saveReceiptPngRpc);
  const copyPngFallback = useRpc(copyReceiptPngRpc);
  const toast = useToast();

  const ui = getReceiptUiStrings(prefs.language);
  const ty = getTypeScale(prefs.fontDensity);

  const [period, setPeriod] = useState<ReceiptPeriod>(initialPeriod);
  const [offset, setOffset] = useState<number>(0);
  const [receipt, setReceipt] = useState<UsageReceiptData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState<number>(0);
  const [showStylePanel, setShowStylePanel] = useState<boolean>(!compact);
  const [customBgUri, setCustomBgUri] = useState<string | null>(null);
  const [footerDraft, setFooterDraft] = useState<string>(prefs.receiptFooterText);
  const footerFocusedRef = useRef<boolean>(false);
  const lastSavedFooterRef = useRef<string | null>(null);
  const [measuredPaperH, setMeasuredPaperH] = useState<number>(620);
  const [copying, setCopying] = useState(false);
  const [copiedJustNow, setCopiedJustNow] = useState(false);
  const [saving, setSaving] = useState(false);
  const mountedRef = useRef(true);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeAnimRef = useRef<Animated.CompositeAnimation | null>(null);

  // Sync draft when persisted preference loads/changes from Settings screen (never while typing)
  useEffect(() => {
    if (footerFocusedRef.current) return;
    if (lastSavedFooterRef.current === prefs.receiptFooterText) {
      lastSavedFooterRef.current = null;
      return;
    }
    setFooterDraft(prefs.receiptFooterText);
  }, [prefs.receiptFooterText]);

  // Auto-save custom footer signature shortly after typing stops
  useEffect(() => {
    const trimmed = footerDraft.slice(0, 120);
    if (trimmed === prefs.receiptFooterText) return;
    const timer = setTimeout(() => {
      lastSavedFooterRef.current = trimmed;
      void update({ receiptFooterText: trimmed });
    }, 550);
    return () => clearTimeout(timer);
  }, [footerDraft, prefs.receiptFooterText, update]);

  // Animation state (Scheme A when prefs.receiptAnimation === true; Scheme B when false)
  const [phase, setPhase] = useState<AnimPhase>(() => (prefs.receiptAnimation ? "printing" : "framed"));
  const [replayNonce, setReplayNonce] = useState(0);
  const feedAnim = useRef(new Animated.Value(prefs.receiptAnimation ? 0 : 1)).current;
  const tearDropAnim = useRef(new Animated.Value(0)).current;
  const tearTiltAnim = useRef(new Animated.Value(0)).current;
  const frameOpacityAnim = useRef(new Animated.Value(prefs.receiptAnimation ? 0 : 1)).current;
  const slotOpacityAnim = useRef(new Animated.Value(prefs.receiptAnimation ? 1 : 0)).current;
  const pullYAnim = useRef(new Animated.Value(0)).current;

  // Fetch usage receipt data for selected period + offset
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    getReceipt({ period, offset, provider: providerFilter })
      .then((res) => {
        if (!cancelled) {
          setReceipt(res);
          setLoadError(null);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(err instanceof Error && err.message ? err.message : "FAILED");
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [period, offset, providerFilter, retryNonce, getReceipt]);

  const stopActiveAnimations = useCallback(() => {
    if (activeAnimRef.current) {
      activeAnimRef.current.stop();
      activeAnimRef.current = null;
    }
    feedAnim.stopAnimation();
    tearDropAnim.stopAnimation();
    tearTiltAnim.stopAnimation();
    frameOpacityAnim.stopAnimation();
    slotOpacityAnim.stopAnimation();
    pullYAnim.stopAnimation();
  }, [feedAnim, tearDropAnim, tearTiltAnim, frameOpacityAnim, slotOpacityAnim, pullYAnim]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (copiedTimerRef.current) {
        clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = null;
      }
      stopActiveAnimations();
    };
  }, [stopActiveAnimations]);

  const jumpToFramed = useCallback(() => {
    stopActiveAnimations();

    feedAnim.setValue(1);
    tearDropAnim.setValue(0);
    tearTiltAnim.setValue(0);
    frameOpacityAnim.setValue(1);
    slotOpacityAnim.setValue(0);
    pullYAnim.setValue(0);
    setPhase("framed");
  }, [stopActiveAnimations, feedAnim, tearDropAnim, tearTiltAnim, frameOpacityAnim, slotOpacityAnim, pullYAnim]);

  const startPrintSequence = useCallback(() => {
    stopActiveAnimations();

    setPhase("printing");
    feedAnim.setValue(0.06);
    tearDropAnim.setValue(0);
    tearTiltAnim.setValue(0);
    frameOpacityAnim.setValue(0);
    slotOpacityAnim.setValue(1);
    pullYAnim.setValue(0);

    // 7 stepped thermal printer feed pulses mimicking mechanical line-feed cadence
    const steps = [0.18, 0.32, 0.47, 0.62, 0.77, 0.91, 1.0];
    const seq: Animated.CompositeAnimation[] = [];
    for (const target of steps) {
      seq.push(
        Animated.timing(feedAnim, {
          toValue: target,
          duration: 112,
          easing: Easing.out(Easing.quad),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      );
      if (target < 1) {
        seq.push(Animated.delay(34));
      }
    }

    const composite = Animated.sequence(seq);
    activeAnimRef.current = composite;
    composite.start(({ finished }) => {
      if (activeAnimRef.current === composite) {
        activeAnimRef.current = null;
      }
      if (finished && mountedRef.current) {
        setPhase("ready_to_tear");
      }
    });
  }, [stopActiveAnimations, feedAnim, tearDropAnim, tearTiltAnim, frameOpacityAnim, slotOpacityAnim, pullYAnim]);

  const triggerTearOff = useCallback(() => {
    stopActiveAnimations();
    setPhase((cur) => {
      if (cur !== "ready_to_tear" && cur !== "printing") return cur;
      return "tearing";
    });
    feedAnim.setValue(1);
    pullYAnim.setValue(0);
    tearTiltAnim.setValue(-2.4);
    tearDropAnim.setValue(18);

    const composite = Animated.parallel([
      Animated.timing(slotOpacityAnim, {
        toValue: 0,
        duration: 210,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.spring(tearDropAnim, {
        toValue: 0,
        friction: 7,
        tension: 75,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.spring(tearTiltAnim, {
        toValue: 0,
        friction: 6.5,
        tension: 80,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(frameOpacityAnim, {
        toValue: 1,
        duration: 340,
        delay: 70,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
    ]);
    activeAnimRef.current = composite;
    composite.start(({ finished }) => {
      if (activeAnimRef.current === composite) {
        activeAnimRef.current = null;
      }
      if (finished && mountedRef.current) setPhase("framed");
    });
  }, [stopActiveAnimations, feedAnim, pullYAnim, tearTiltAnim, tearDropAnim, slotOpacityAnim, frameOpacityAnim]);

  // Run Scheme A print animation once receipt loads (or when replay is pressed);
  // immediately snap to Scheme B static framed view when receiptAnimation is OFF,
  // and reset `hasPlayedInitialRef` so toggling OFF -> ON replays cleanly.
  const hasPlayedInitialRef = useRef(false);
  useEffect(() => {
    if (!prefs.receiptAnimation) {
      hasPlayedInitialRef.current = false;
      jumpToFramed();
      return;
    }
    if (!receipt) return;
    if (!hasPlayedInitialRef.current || replayNonce > 0) {
      hasPlayedInitialRef.current = true;
      startPrintSequence();
    }
  }, [prefs.receiptAnimation, receipt !== null, replayNonce, jumpToFramed, startPrintSequence]);

  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const tearResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => phaseRef.current === "ready_to_tear",
        onMoveShouldSetPanResponder: (_, gs) =>
          phaseRef.current === "ready_to_tear" && Math.abs(gs.dy) > 4,
        onPanResponderMove: (_, gs) => {
          if (phaseRef.current !== "ready_to_tear") return;
          const clamped = Math.max(0, Math.min(48, gs.dy));
          pullYAnim.setValue(clamped);
          tearTiltAnim.setValue(-(clamped / 48) * 2.2);
        },
        onPanResponderRelease: (_, gs) => {
          if (phaseRef.current !== "ready_to_tear") return;
          if (gs.dy > 24 || Math.abs(gs.dy) < 5) {
            triggerTearOff();
          } else {
            activeAnimRef.current?.stop();
            const snapBack = Animated.parallel([
              Animated.spring(pullYAnim, {
                toValue: 0,
                useNativeDriver: USE_NATIVE_DRIVER,
              }),
              Animated.spring(tearTiltAnim, {
                toValue: 0,
                useNativeDriver: USE_NATIVE_DRIVER,
              }),
            ]);
            activeAnimRef.current = snapBack;
            snapBack.start(() => {
              if (activeAnimRef.current === snapBack) {
                activeAnimRef.current = null;
              }
            });
          }
        },
      }),
    [pullYAnim, tearTiltAnim, triggerTearOff],
  );

  const preset = useMemo(
    () => resolveReceiptBgPreset(prefs.receiptBackgroundId),
    [prefs.receiptBackgroundId],
  );

  const model = useMemo<ReceiptRenderModel | null>(() => {
    if (!receipt) return null;
    return buildReceiptRenderModel(receipt, {
      lang: prefs.language,
      currency: prefs.currency,
      metric: prefs.receiptMetric,
      footerText: footerDraft,
    });
  }, [receipt, prefs.language, prefs.currency, prefs.receiptMetric, footerDraft]);

  const periodLabel = receipt
    ? formatReceiptPeriodChip(receipt.period, receipt.startDate, receipt.endDate, prefs.language)
    : "--";

  const commitFooter = useCallback(
    (nextText: string) => {
      const trimmed = nextText.slice(0, 120);
      setFooterDraft(trimmed);
      if (trimmed !== prefs.receiptFooterText) {
        lastSavedFooterRef.current = trimmed;
        void update({ receiptFooterText: trimmed });
      }
    },
    [prefs.receiptFooterText, update],
  );

  const handleCopyPng = async () => {
    if (!model || copying) return;
    setCopying(true);
    try {
      const dataUrl = await renderReceiptToPngDataUrl(
        model,
        preset,
        prefs.receiptPadding,
        customBgUri,
      );
      if (!dataUrl) {
        toast.error(ui.copyFail);
        return;
      }
      let ok = await copyPngDataUrlToWebClipboard(dataUrl);
      if (!ok) {
        const res = await copyPngFallback({ dataUrl });
        ok = res.ok;
      }
      if (ok) {
        if (mountedRef.current) {
          setCopiedJustNow(true);
        }
        toast.show(ui.copySuccess, { variant: "success" });
        if (copiedTimerRef.current) {
          clearTimeout(copiedTimerRef.current);
        }
        copiedTimerRef.current = setTimeout(() => {
          copiedTimerRef.current = null;
          if (mountedRef.current) {
            setCopiedJustNow(false);
          }
        }, 1800);
      } else {
        toast.error(ui.copyFail);
      }
    } catch {
      toast.error(ui.copyFail);
    } finally {
      setCopying(false);
    }
  };

  const handleSavePng = async () => {
    if (!model || saving) return;
    setSaving(true);
    try {
      const dataUrl = await renderReceiptToPngDataUrl(
        model,
        preset,
        prefs.receiptPadding,
        customBgUri,
      );
      if (!dataUrl) {
        toast.error(ui.saveFail);
        return;
      }
      const res = await savePng({ filename: model.filename, dataUrl });
      if (res.ok && res.path) {
        toast.show(ui.saveSuccess(res.path), { variant: "success" });
      } else if (triggerWebPngDownload(dataUrl, model.filename)) {
        toast.show(ui.saveSuccess(model.filename), { variant: "success" });
      } else {
        toast.error(res.error ?? ui.saveFail);
      }
    } catch {
      toast.error(ui.saveFail);
    } finally {
      setSaving(false);
    }
  };

  const handlePickCustomBg = async () => {
    const uri = await pickLocalImageDataUrl();
    if (uri) {
      setCustomBgUri(uri);
    }
  };

  const rawStudioId = useId();
  const paperWidth = compact ? 316 : 360;
  const framePad = preset.kind === "transparent" && !customBgUri ? 10 : prefs.receiptPadding;
  const frameWidth = paperWidth + framePad * 2;
  const bgCoverSize = Math.max(frameWidth, measuredPaperH + framePad * 2 + 40, 820);
  const bgPreviewIcon = useMemo(
    () => buildBgPresetSvg(preset, "bg", 900, 900, `${rawStudioId}p`),
    [preset, rawStudioId],
  );
  const bgChipSwatch = useMemo(
    () => buildBgPresetSvg(preset, "sw", 20, 20, `${rawStudioId}c`),
    [preset, rawStudioId],
  );

  const periodOptions: Array<{ value: ReceiptPeriod; label: string }> = [
    { value: "day", label: ui.day },
    { value: "week", label: ui.week },
    { value: "month", label: ui.month },
    { value: "all", label: ui.all },
  ];

  const metricOptions: Array<{ value: ReceiptMetric; label: string }> = [
    { value: "cost", label: ui.metricCost },
    { value: "tokens", label: ui.metricTokens },
  ];

  const currencyOptions: Array<{ value: DisplayCurrency; label: string }> = [
    { value: "CNY", label: "¥" },
    { value: "USD", label: "$" },
  ];

  const paddingStops = [16, 24, 32, 44] as const;

  const isFramed = phase === "framed";
  const showSlot = phase === "printing" || phase === "ready_to_tear" || phase === "tearing";

  const feedRangeTop = -Math.max(460, measuredPaperH);
  const { combinedTranslateY, rotateDeg } = useMemo(() => {
    const feedTranslateY = feedAnim.interpolate({
      inputRange: [0, 1],
      outputRange: [feedRangeTop, 0],
    });
    return {
      combinedTranslateY: Animated.add(Animated.add(feedTranslateY, tearDropAnim), pullYAnim),
      rotateDeg: tearTiltAnim.interpolate({
        inputRange: [-4, 4],
        outputRange: ["-4deg", "4deg"],
      }),
    };
  }, [feedAnim, tearDropAnim, pullYAnim, tearTiltAnim, feedRangeTop]);

  return (
    <View style={{ gap: 14 }}>
      {/* Top Studio Toolbar */}
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 8,
        }}
      >
        {/* Left: Back + Period + Stepper */}
        <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 7 }}>
          <TactileButton
            onPress={onClose}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 4.5,
              paddingHorizontal: 9.5,
              paddingVertical: 5,
              borderRadius: 8,
              backgroundColor: theme.colors.surface1,
              borderWidth: 1,
              borderColor: theme.colors.border,
            }}
          >
            <Icon name="ArrowLeft" size={12.5} color={theme.colors.foregroundMuted} />
            <Text style={{ fontSize: ty.sub, fontWeight: "600", color: theme.colors.foreground }}>
              {ui.back}
            </Text>
          </TactileButton>

          <SegmentedControl
            options={periodOptions}
            value={period}
            onChange={(next) => {
              setPeriod(next);
              setOffset(0);
            }}
            theme={theme}
            compact
          />

          {period !== "all" ? (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 4,
              }}
            >
              <TactileButton
                onPress={() => setOffset((cur) => cur - 1)}
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: 7,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: theme.colors.surface1,
                  borderWidth: 1,
                  borderColor: theme.colors.border,
                }}
              >
                <Icon name="ChevronLeft" size={13} color={theme.colors.foreground} />
              </TactileButton>
              <View
                style={{
                  paddingHorizontal: 10,
                  height: 26,
                  borderRadius: 7,
                  justifyContent: "center",
                  backgroundColor: theme.colors.surface1,
                  borderWidth: 1,
                  borderColor: theme.colors.border,
                }}
              >
                <Text style={[{ fontSize: ty.sub, fontWeight: "600", color: theme.colors.foreground }, TABULAR_NUMS]}>
                  {periodLabel}
                </Text>
              </View>
              <TactileButton
                onPress={() => setOffset((cur) => Math.min(0, cur + 1))}
                disabled={offset >= 0}
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: 7,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: theme.colors.surface1,
                  borderWidth: 1,
                  borderColor: theme.colors.border,
                }}
              >
                <Icon name="ChevronRight" size={13} color={theme.colors.foreground} />
              </TactileButton>
              <TactileButton
                onPress={() => setOffset(0)}
                disabled={offset === 0}
                style={{
                  paddingHorizontal: 8,
                  height: 26,
                  borderRadius: 7,
                  justifyContent: "center",
                  backgroundColor: theme.colors.surface1,
                  borderWidth: 1,
                  borderColor: theme.colors.border,
                }}
              >
                <Text style={{ fontSize: ty.sub, fontWeight: "500", color: theme.colors.foregroundMuted }}>
                  {ui.today}
                </Text>
              </TactileButton>
            </View>
          ) : null}
        </View>

        {/* Right: Metric + Currency + Print Animation Option + Style Drawer + Copy + Save */}
        <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6.5 }}>
          <SegmentedControl
            options={metricOptions}
            value={prefs.receiptMetric}
            onChange={(next) => void update({ receiptMetric: next })}
            theme={theme}
            compact
          />
          {prefs.receiptMetric === "cost" ? (
            <SegmentedControl
              options={currencyOptions}
              value={prefs.currency}
              onChange={(next) => void update({ currency: next })}
              theme={theme}
              compact
            />
          ) : null}

          {/* Toggleable Print Animation Option (Scheme A vs Scheme B) */}
          <TactileButton
            onPress={() => {
              const next = !prefs.receiptAnimation;
              void update({ receiptAnimation: next });
              if (next) {
                setReplayNonce((n) => n + 1);
              } else {
                jumpToFramed();
              }
            }}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 5,
              paddingHorizontal: 8.5,
              paddingVertical: 5,
              borderRadius: 8,
              backgroundColor: prefs.receiptAnimation ? ACCENT.blueSoft : theme.colors.surface1,
              borderWidth: 1,
              borderColor: prefs.receiptAnimation ? ACCENT.blueBorder : theme.colors.border,
            }}
          >
            <View
              style={{
                width: 6,
                height: 6,
                borderRadius: 3,
                backgroundColor: prefs.receiptAnimation ? ACCENT.blue : theme.colors.foregroundMuted,
              }}
            />
            <Text
              style={{
                fontSize: ty.sub,
                fontWeight: "600",
                color: prefs.receiptAnimation ? ACCENT.blue : theme.colors.foregroundMuted,
              }}
            >
              {ui.animLabel}
            </Text>
          </TactileButton>

          {prefs.receiptAnimation ? (
            <TactileButton
              onPress={() => setReplayNonce((n) => n + 1)}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 4,
                paddingHorizontal: 8,
                paddingVertical: 5,
                borderRadius: 8,
                backgroundColor: theme.colors.surface1,
                borderWidth: 1,
                borderColor: theme.colors.border,
              }}
            >
              <Icon name="RotateCcw" size={11.5} color={theme.colors.foregroundMuted} />
              <Text style={{ fontSize: ty.sub, fontWeight: "500", color: theme.colors.foreground }}>
                {ui.replay}
              </Text>
            </TactileButton>
          ) : null}

          <TactileButton
            onPress={() => setShowStylePanel((v) => !v)}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 5.5,
              paddingHorizontal: 9,
              paddingVertical: 5,
              borderRadius: 8,
              backgroundColor: showStylePanel ? theme.colors.surface2 : theme.colors.surface1,
              borderWidth: 1,
              borderColor: showStylePanel ? ACCENT.blueBorder : theme.colors.border,
            }}
          >
            <View style={{ width: 13, height: 13, borderRadius: 3.5, overflow: "hidden" }}>
              {customBgUri ? (
                <Image source={{ uri: customBgUri }} style={{ width: 13, height: 13 }} resizeMode="cover" />
              ) : (
                <Icon icon={bgChipSwatch} size={13} />
              )}
            </View>
            <Text style={{ fontSize: ty.sub, fontWeight: "500", color: theme.colors.foreground }}>
              {ui.bgButton}
            </Text>
          </TactileButton>

          <TactileButton
            onPress={() => void handleCopyPng()}
            disabled={!model || copying}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 5,
              paddingHorizontal: 10,
              paddingVertical: 5,
              borderRadius: 8,
              backgroundColor: copiedJustNow ? ACCENT.emeraldSoft : theme.colors.surface1,
              borderWidth: 1,
              borderColor: copiedJustNow ? ACCENT.emeraldBorder : theme.colors.border,
            }}
          >
            <Icon
              name={copiedJustNow ? "Check" : "Copy"}
              size={12}
              color={copiedJustNow ? ACCENT.emerald : theme.colors.foreground}
            />
            <Text
              style={{
                fontSize: ty.sub,
                fontWeight: "600",
                color: copiedJustNow ? ACCENT.emerald : theme.colors.foreground,
              }}
            >
              {copiedJustNow ? ui.copied : ui.copyPng}
            </Text>
          </TactileButton>

          <TactileButton
            onPress={() => void handleSavePng()}
            disabled={!model || saving}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 5,
              paddingHorizontal: 11,
              paddingVertical: 5,
              borderRadius: 8,
              backgroundColor: ACCENT.blue,
            }}
          >
            <Icon name="Download" size={12} color="#FFFFFF" />
            <Text style={{ fontSize: ty.sub, fontWeight: "600", color: "#FFFFFF" }}>
              {saving ? ui.saving : ui.savePng}
            </Text>
          </TactileButton>
        </View>
      </View>

      {/* Main Studio Body: Left Receipt Stage + Right Style/Footer Inspector */}
      <View
        style={{
          flexDirection: compact ? "column" : "row",
          alignItems: "flex-start",
          justifyContent: "center",
          gap: 18,
        }}
      >
        {/* Receipt Stage */}
        <View
          style={{
            flex: 1,
            width: "100%",
            alignItems: "center",
            paddingVertical: 10,
            minHeight: 420,
          }}
        >
          {loading ? (
            <View
              style={{
                paddingVertical: 72,
                paddingHorizontal: 28,
                alignItems: "center",
                gap: 8,
              }}
            >
              <Text style={{ fontSize: ty.body, color: theme.colors.foregroundMuted }}>
                {ui.loading}
              </Text>
            </View>
          ) : loadError || !model ? (
            <View
              style={{
                paddingVertical: 64,
                paddingHorizontal: 28,
                alignItems: "center",
                gap: 12,
              }}
            >
              <Text style={{ fontSize: ty.body, fontWeight: "600", color: theme.colors.foreground }}>
                {ui.loadFailed}
              </Text>
              {loadError && loadError !== "FAILED" ? (
                <Text
                  style={{
                    fontSize: ty.sub,
                    color: theme.colors.foregroundMuted,
                    textAlign: "center",
                  }}
                >
                  {loadError}
                </Text>
              ) : null}
              <TactileButton
                onPress={() => setRetryNonce((n) => n + 1)}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 5,
                  paddingHorizontal: 12,
                  paddingVertical: 6,
                  borderRadius: 8,
                  backgroundColor: ACCENT.blueSoft,
                  borderWidth: 1,
                  borderColor: ACCENT.blueBorder,
                }}
              >
                <Icon name="RefreshCw" size={12} color={ACCENT.blue} />
                <Text style={{ fontSize: ty.sub, fontWeight: "600", color: ACCENT.blue }}>
                  {ui.retry}
                </Text>
              </TactileButton>
            </View>
          ) : (
            <View style={{ alignItems: "center", gap: 10 }}>
              {/* Thermal Printer Feed Slot (Visible during Scheme A printing & ready-to-tear) */}
              {showSlot ? (
                <Animated.View
                  style={{
                    width: paperWidth + 36,
                    opacity: slotOpacityAnim,
                    alignItems: "center",
                    gap: 4,
                  }}
                >
                  <View
                    style={{
                      width: "100%",
                      height: 22,
                      borderRadius: 11,
                      backgroundColor: "#1D2027",
                      borderWidth: 1,
                      borderColor: "rgba(255,255,255,0.12)",
                      paddingHorizontal: 12,
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "space-between",
                    }}
                  >
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                      <View
                        style={{
                          width: 6,
                          height: 6,
                          borderRadius: 3,
                          backgroundColor: phase === "printing" ? "#10B981" : "#38BDF8",
                        }}
                      />
                      <Text
                        style={{
                          fontSize: 9.5,
                          fontWeight: "600",
                          color: "#A1A1AA",
                          letterSpacing: 0.6,
                        }}
                      >
                        {phase === "printing" ? ui.printing : `PASEO THERMAL · #${model.receiptNo}`}
                      </Text>
                    </View>
                    {phase === "printing" ? (
                      <Pressable accessibilityRole="button" onPress={jumpToFramed}>
                        <Text style={{ fontSize: 10, fontWeight: "600", color: "#93C5FD" }}>
                          {ui.skipAnim}
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                  {/* Dark recessed feed slit */}
                  <View
                    style={{
                      width: paperWidth + 12,
                      height: 5,
                      borderRadius: 2.5,
                      backgroundColor: "#0B0D12",
                      marginTop: -6,
                    }}
                  />
                </Animated.View>
              ) : null}

              {/* Framed Canvas Stage */}
              <View
                style={{
                  position: "relative",
                  width: frameWidth,
                  padding: framePad,
                  borderRadius: preset.kind === "transparent" && !customBgUri ? 0 : 20,
                  overflow: "hidden",
                  alignItems: "center",
                  marginTop: showSlot ? -framePad - 6 : 0,
                }}
              >
                {/* Animated Backdrop Layer (blooms in once torn or immediately in Scheme B) */}
                <Animated.View
                  pointerEvents="none"
                  style={{
                    position: "absolute",
                    top: 0,
                    left: 0,
                    right: 0,
                    bottom: 0,
                    opacity: isFramed ? 1 : frameOpacityAnim,
                    borderRadius: preset.kind === "transparent" && !customBgUri ? 0 : 20,
                    overflow: "hidden",
                  }}
                >
                  {customBgUri ? (
                    <Image
                      source={{ uri: customBgUri }}
                      style={{ width: "100%", height: "100%" }}
                      resizeMode="cover"
                    />
                  ) : (
                    <View
                      style={{
                        width: "100%",
                        height: "100%",
                        overflow: "hidden",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Icon icon={bgPreviewIcon} size={bgCoverSize} />
                    </View>
                  )}
                </Animated.View>

                {/* Perforated Tear Line Banner when paper finished printing in Scheme A */}
                {phase === "ready_to_tear" ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={triggerTearOff}
                    style={{
                      width: paperWidth,
                      paddingVertical: 5,
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 6,
                      borderBottomWidth: 1,
                      borderStyle: "dashed",
                      borderColor: "#94A3B8",
                      backgroundColor: "rgba(250, 248, 242, 0.94)",
                      zIndex: 5,
                    }}
                  >
                    <Icon name="Scissors" size={11} color={ACCENT.blue} />
                    <Text style={{ fontSize: 10.5, fontWeight: "600", color: ACCENT.blue }}>
                      {ui.tearHint}
                    </Text>
                  </Pressable>
                ) : null}

                {/* Thermal Receipt Paper with Stepped Feed & Tear-off Transform */}
                <Animated.View
                  {...(phase === "ready_to_tear" ? tearResponder.panHandlers : {})}
                  onLayout={(ev) => {
                    const h = Math.round(ev.nativeEvent.layout.height);
                    if (h > 100) {
                      setMeasuredPaperH((prev) => (Math.abs(prev - h) > 8 ? h : prev));
                    }
                  }}
                  style={{
                    transform: [
                      { translateY: isFramed ? 0 : combinedTranslateY },
                      { rotate: isFramed ? "0deg" : rotateDeg },
                    ],
                    shadowColor: "#0F172A",
                    shadowOpacity: isFramed ? 0.22 : 0.14,
                    shadowRadius: isFramed ? 20 : 12,
                    shadowOffset: { width: 0, height: isFramed ? 10 : 6 },
                    elevation: 8,
                  }}
                >
                  <ThermalPaperView model={model} width={paperWidth} />
                </Animated.View>
              </View>

              {/* Prominent Tear-Off CTA during Scheme A ready_to_tear */}
              {phase === "ready_to_tear" ? (
                <TactileButton
                  onPress={triggerTearOff}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 6,
                    paddingHorizontal: 14,
                    paddingVertical: 7,
                    borderRadius: 999,
                    backgroundColor: ACCENT.blue,
                  }}
                >
                  <Icon name="Scissors" size={13} color="#FFFFFF" />
                  <Text style={{ fontSize: ty.body, fontWeight: "600", color: "#FFFFFF" }}>
                    {ui.tearButton}
                  </Text>
                </TactileButton>
              ) : null}
            </View>
          )}
        </View>

        {/* Right / Bottom Customization Panel (Backgrounds + Padding + Custom Footer + Print Animation Option) */}
        {showStylePanel ? (
          <View
            style={{
              width: compact ? "100%" : 284,
              borderRadius: 14,
              backgroundColor: theme.colors.surface1,
              borderWidth: 1,
              borderColor: theme.colors.border,
              padding: 14,
              gap: 14,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <Text style={{ fontSize: ty.section, fontWeight: "600", color: theme.colors.foreground }}>
                {ui.styleTitle}
              </Text>
              <Pressable accessibilityRole="button" onPress={() => setShowStylePanel(false)}>
                <Icon name="X" size={14} color={theme.colors.foregroundMuted} />
              </Pressable>
            </View>

            {/* 16 Preset Background Grid + Custom Image Upload */}
            <View style={{ gap: 8 }}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <Text style={{ fontSize: ty.sub, fontWeight: "600", color: theme.colors.foregroundMuted }}>
                  {ui.bgSection}
                </Text>
                {customBgUri ? (
                  <Pressable accessibilityRole="button" onPress={() => setCustomBgUri(null)}>
                    <Text style={{ fontSize: ty.micro + 0.5, fontWeight: "600", color: ACCENT.red }}>
                      {ui.clearCustomBg}
                    </Text>
                  </Pressable>
                ) : (
                  <Text style={{ fontSize: ty.micro + 0.5, color: theme.colors.foregroundMuted }}>
                    {prefs.language === "en" ? preset.labelEn : preset.labelZh}
                  </Text>
                )}
              </View>

              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {RECEIPT_BG_PRESETS.map((bg) => (
                  <BackgroundSwatch
                    key={bg.id}
                    preset={bg}
                    selected={!customBgUri && prefs.receiptBackgroundId === bg.id}
                    onSelect={() => {
                      setCustomBgUri(null);
                      void update({ receiptBackgroundId: bg.id });
                    }}
                    theme={theme}
                  />
                ))}

                {/* Custom Local Photo Picker (+) on Web/Desktop */}
                {Platform.OS === "web" ? (
                  <TactileButton
                    onPress={() => void handlePickCustomBg()}
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 10,
                      borderWidth: 1.4,
                      borderStyle: "dashed",
                      borderColor: customBgUri ? ACCENT.blue : theme.colors.border,
                      backgroundColor: theme.colors.surface0,
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 1,
                    }}
                  >
                    <Icon name="Plus" size={15} color={customBgUri ? ACCENT.blue : theme.colors.foregroundMuted} />
                    <Text style={{ fontSize: 8.5, color: theme.colors.foregroundMuted }}>{ui.customBg}</Text>
                  </TactileButton>
                ) : null}
              </View>
            </View>

            {/* Frame Padding Selector */}
            <View style={{ gap: 7 }}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <Text style={{ fontSize: ty.sub, fontWeight: "600", color: theme.colors.foregroundMuted }}>
                  {ui.paddingLabel}
                </Text>
                <Text style={[{ fontSize: ty.micro + 0.5, color: theme.colors.foregroundMuted }, TABULAR_NUMS]}>
                  {prefs.receiptPadding}px
                </Text>
              </View>
              <View style={{ flexDirection: "row", gap: 6 }}>
                {paddingStops.map((val) => {
                  const active = Math.abs(prefs.receiptPadding - val) <= 4;
                  return (
                    <TactileButton
                      key={val}
                      onPress={() => void update({ receiptPadding: val })}
                      style={{
                        flex: 1,
                        paddingVertical: 5,
                        borderRadius: 7,
                        alignItems: "center",
                        backgroundColor: active ? ACCENT.blueSoft : theme.colors.surface0,
                        borderWidth: 1,
                        borderColor: active ? ACCENT.blueBorder : theme.colors.border,
                      }}
                    >
                      <Text
                        style={[
                          {
                            fontSize: ty.sub,
                            fontWeight: active ? "700" : "500",
                            color: active ? ACCENT.blue : theme.colors.foregroundMuted,
                          },
                          TABULAR_NUMS,
                        ]}
                      >
                        {val}
                      </Text>
                    </TactileButton>
                  );
                })}
              </View>
            </View>

            {/* Custom Footer Signature Editor */}
            <View style={{ gap: 6.5 }}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <Text style={{ fontSize: ty.sub, fontWeight: "600", color: theme.colors.foregroundMuted }}>
                  {ui.footerLabel}
                </Text>
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <Pressable accessibilityRole="button" onPress={() => commitFooter("")}>
                    <Text style={{ fontSize: ty.micro + 0.5, color: theme.colors.foregroundMuted }}>
                      {ui.footerClear}
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => commitFooter("Paseo · AI Usage Receipt")}
                  >
                    <Text style={{ fontSize: ty.micro + 0.5, fontWeight: "600", color: ACCENT.blue }}>
                      {ui.footerReset}
                    </Text>
                  </Pressable>
                </View>
              </View>
              <View
                style={{
                  borderRadius: 9,
                  backgroundColor: theme.colors.surface0,
                  borderWidth: 1,
                  borderColor: theme.colors.border,
                  paddingHorizontal: 10,
                  paddingVertical: 7,
                }}
              >
                <TextInput
                  value={footerDraft}
                  onChangeText={setFooterDraft}
                  onFocus={() => {
                    footerFocusedRef.current = true;
                  }}
                  onBlur={() => {
                    footerFocusedRef.current = false;
                    commitFooter(footerDraft);
                  }}
                  onSubmitEditing={() => commitFooter(footerDraft)}
                  placeholder={ui.footerPlaceholder}
                  placeholderTextColor={theme.colors.foregroundMuted}
                  maxLength={120}
                  style={{
                    fontSize: ty.body,
                    color: theme.colors.foreground,
                    paddingVertical: 0,
                  }}
                />
              </View>
            </View>

            {/* Scheme A vs Scheme B Animation Switch Card */}
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                const next = !prefs.receiptAnimation;
                void update({ receiptAnimation: next });
                if (next) setReplayNonce((n) => n + 1);
                else jumpToFramed();
              }}
              style={{
                padding: 10,
                borderRadius: 10,
                backgroundColor: theme.colors.surface0,
                borderWidth: 1,
                borderColor: prefs.receiptAnimation ? ACCENT.blueBorder : theme.colors.border,
                gap: 4,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <Text style={{ fontSize: ty.body, fontWeight: "600", color: theme.colors.foreground }}>
                  {ui.animRowTitle}
                </Text>
                <View
                  style={{
                    width: 34,
                    height: 19,
                    borderRadius: 10,
                    backgroundColor: prefs.receiptAnimation ? ACCENT.blue : theme.colors.surface2,
                    padding: 2,
                    justifyContent: "center",
                    alignItems: prefs.receiptAnimation ? "flex-end" : "flex-start",
                  }}
                >
                  <View
                    style={{
                      width: 15,
                      height: 15,
                      borderRadius: 7.5,
                      backgroundColor: "#FFFFFF",
                    }}
                  />
                </View>
              </View>
              <Text style={{ fontSize: ty.micro + 0.5, color: theme.colors.foregroundMuted, lineHeight: 15 }}>
                {prefs.receiptAnimation ? ui.animRowHintOn : ui.animRowHintOff}
              </Text>
            </Pressable>
          </View>
        ) : null}
      </View>
    </View>
  );
}
