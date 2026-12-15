import type { PluginSurfaceProps } from "@getpaseo/plugin/client";
import {
  ScrollView,
  SettingsCard,
  SettingsInput,
  SettingsSection,
  SettingsSelect,
  SettingsSwitch,
} from "@getpaseo/plugin/client/ui";
import { useEffect, useRef } from "react";
import type {
  CacheDisplayMode,
  ContextIconStyle,
  ContextViewMode,
  DashboardLanguage,
  DisplayCurrency,
  EntryPlacement,
  FontDensity,
  PillLayout,
} from "../shared/settings.js";
import { USD_TO_CNY_RATE } from "../shared/settings.js";
import { useDashboardPreferences } from "./use-telemetry.js";

function getSettingsStrings(lang: DashboardLanguage) {
  if (lang === "en") {
    return {
      secPlacement: "Placement & Typography",
      entryPlacement: "Global Dashboard Entry",
      entryPlacementHint: "Controls where the Usage Dashboard shortcut appears in Paseo",
      entrySidebarHeader: "Top-left Sidebar (Recommended)",
      entryWorkspaceHeader: "Workspace Header Button",
      entrySidebarFooter: "Bottom-left Sidebar Footer",
      entryHidden: "Hidden (via Composer Pills & Cmd+K only)",
      fontDensity: "Font Size & Density",
      fontDensityHint: "Adjusts typography scale and spacing across popovers, session panel, and dashboard",
      densityCompact: "Compact (Recommended)",
      densityStandard: "Standard",
      densityComfortable: "Comfortable",
      secPills: "Composer Pills",
      pillLayout: "Pill Layout Mode",
      pillLayoutHint: "Separate shows individual metric pills above the composer; Merged combines them into 1 pill",
      pillSeparate: "Separate Pills (Speed / Token / Quota / Context) (Default)",
      pillMerged: "Merged Single Pill",
      showSpeed: "Output Speed (tok/s)",
      showSpeedHint: "Show live and latest decode speed in the composer bar",
      showToken: "Tokens & Cache Hit Rate",
      showTokenHint: "Show session total tokens & cache hit rate; tap for cost, breakdown, and daily/monthly totals",
      showQuota: "5h / Weekly Quota",
      showQuotaHint: "Follows provider quota (Claude / Codex native; Antigravity reads Paseo host manual-refresh cache only, zero extra probing)",
      showContext: "Context Window Pill",
      showContextHint: "Show context occupancy %; tap for optical vial, breakdown, trend, and manual /compact",
      iconStyle: "Context Pill Icon Style",
      iconStyleHint: "Display a miniature optical vial or classic progress ring on context & merged pills",
      iconVial: "Optical Vial (Recommended)",
      iconRing: "Classic Ring",
      vialAnim: "Optical Vial Wave & Bubble Animation",
      vialAnimHint: "Liquid wave & bubbles inside the optical vial (mobile native only; automatically disabled on Desktop/Web to save CPU/GPU)",
      secReceipt: "Usage Receipt Sharing",
      receiptAnim: "Thermal Print & Tear Animation",
      receiptAnimHint: "On (Scheme A): stepped thermal feed + tear-off transition; Off (Scheme B): instant static receipt",
      footerText: "Receipt Footer Signature",
      footerTextHint: "Custom signature printed at the bottom of exported receipts; leave blank to hide",
      footerPlaceholder: "Paseo · AI Usage Receipt (leave blank to hide)",
      secDisplay: "Display Preferences",
      cacheMode: "Token Pill Display Format",
      cacheTotalAndHit: "Total + Cache Hit (271.9K · 79.0%)",
      cacheTotalOnly: "Total Only (271.9K)",
      cacheHitOnly: "Cache Hit Only (79.0%)",
      ctxViewMode: "Default Context Composition View",
      ctxList: "List View",
      ctxBar: "Bar View",
      currency: "Display Currency",
      currencyHint: `Estimated cost & cache savings currency (ref rate 1 USD = ${USD_TO_CNY_RATE} CNY); also switchable in dashboard header`,
      currencyCny: "CNY (¥) (Default)",
      currencyUsd: "USD ($)",
      language: "Interface Language",
    };
  }
  if (lang === "zh-TW") {
    return {
      secPlacement: "入口位置與排版",
      entryPlacement: "全域看板入口位置",
      entryPlacementHint: "控制「用量看板」快捷入口在 Paseo 中的顯示位置",
      entrySidebarHeader: "左上角導覽區（推薦）",
      entryWorkspaceHeader: "工作區右上角圖示按鈕",
      entrySidebarFooter: "左下角底欄",
      entryHidden: "隱藏（僅從膠囊與 Cmd+K 進入）",
      fontDensity: "介面字體大小",
      fontDensityHint: "調整彈窗、會話面板與全域看板的字號與間距密度",
      densityCompact: "緊湊精緻（推薦）",
      densityStandard: "標準",
      densityComfortable: "舒適",
      secPills: "輸入框膠囊顯示",
      pillLayout: "膠囊排布模式",
      pillLayoutHint: "獨立模式在輸入框上方分別展示各指標膠囊；合併模式收斂為 1 個緊湊膠囊",
      pillSeparate: "獨立膠囊（速度 / Token / 額度 / 上下文）（預設）",
      pillMerged: "精簡合併為 1 個膠囊",
      showSpeed: "輸出速度 (tok/s)",
      showSpeedHint: "在輸入框欄顯示即時與最近一輪輸出速度",
      showToken: "Token 與快取命中率",
      showTokenHint: "顯示目前會話總 Token 與快取命中率，點擊查看費用、構成與今日/本月用量",
      showQuota: "5h / 週額度配額",
      showQuotaHint: "自動跟隨目前渠道顯示剩餘額度（Claude / Codex 跟隨原生；Antigravity 僅唯讀 Paseo 宿主手動重新整理快取，零額外探測）",
      showContext: "上下文視窗占用膠囊",
      showContextHint: "顯示目前上下文占用百分比，點擊查看光學淺水瓶、分類構成、趨勢圖與一鍵壓縮",
      iconStyle: "上下文膠囊圖示樣式",
      iconStyleHint: "在底欄上下文膠囊與精簡合併膠囊中顯示迷你光學淺水瓶或經典環形進度圖示",
      iconVial: "光學淺水瓶（推薦）",
      iconRing: "經典圓環",
      vialAnim: "淺水瓶波浪與氣泡動效",
      vialAnimHint: "僅在行動原生端啟用流動波面與氣泡動效；桌面/Web 端已自動停用以節省 CPU/GPU 資源",
      secReceipt: "用量帳單分享",
      receiptAnim: "熱敏出紙與撕紙動畫",
      receiptAnimHint: "開啟（方案 A）：展示熱敏印表機分段出紙與沿虛線撕下轉場；關閉（方案 B）：極簡直出靜態帳單小票",
      footerText: "帳單底部署名",
      footerTextHint: "印在分享小票底部的自訂簽名（如個人暱稱、網址或標語）；留空則完全隱藏署名",
      footerPlaceholder: "Paseo · AI Usage Receipt（留空即隱藏）",
      secDisplay: "展示偏好",
      cacheMode: "Token 膠囊顯示格式",
      cacheTotalAndHit: "總量 + 命中率 (271.9K · 79.0%)",
      cacheTotalOnly: "僅總量 (271.9K)",
      cacheHitOnly: "僅快取命中率 (79.0%)",
      ctxViewMode: "上下文構成預設檢視",
      ctxList: "清單模式",
      ctxBar: "條形模式",
      currency: "金額計價貨幣",
      currencyHint: `預設以人民幣 (CNY) 顯示預估費用與快取節省（參考匯率 1 USD = ${USD_TO_CNY_RATE} CNY），亦可在看板右上角快速切換`,
      currencyCny: "人民幣 CNY (¥)（預設）",
      currencyUsd: "美元 USD ($)",
      language: "介面語言",
    };
  }
  return {
    secPlacement: "入口位置与排版",
    entryPlacement: "全局看板入口位置",
    entryPlacementHint: "控制「用量看板」快捷入口在 Paseo 中的显示位置",
    entrySidebarHeader: "左上角导航区（推荐）",
    entryWorkspaceHeader: "工作区右上角图标按钮",
    entrySidebarFooter: "左下角底栏",
    entryHidden: "隐藏（仅从胶囊与 Cmd+K 进入）",
    fontDensity: "界面字体大小",
    fontDensityHint: "调整弹窗、会话面板与全局看板的字号和间距密度",
    densityCompact: "紧凑精致（推荐）",
    densityStandard: "标准",
    densityComfortable: "舒适",
    secPills: "输入框胶囊显示",
    pillLayout: "胶囊排布模式",
    pillLayoutHint: "独立模式在输入框上方分别展示各指标胶囊；合并模式将所有指标收敛为 1 个紧凑胶囊",
    pillSeparate: "独立胶囊（速度 / Token / 额度 / 上下文）（默认）",
    pillMerged: "精简合并为 1 个胶囊",
    showSpeed: "输出速度 (tok/s)",
    showSpeedHint: "在输入框栏显示实时与最近一轮输出速度",
    showToken: "Token 与缓存命中率",
    showTokenHint: "显示当前会话总 Token 与缓存命中率，点击查看费用、构成与今日/本月用量",
    showQuota: "5h / 周额度配额",
    showQuotaHint: "自动跟随当前渠道显示剩余额度（Claude / Codex 跟随原生；Antigravity 仅只读 Paseo 宿主手动刷新缓存，零额外探测）",
    showContext: "上下文窗口占用胶囊",
    showContextHint: "显示当前上下文占用百分比，点击查看光学浅水瓶、分类构成、趋势图与一键压缩",
    iconStyle: "上下文胶囊图标样式",
    iconStyleHint: "在底栏上下文胶囊与精简合并胶囊中显示迷你光学浅水瓶或经典环形进度图标",
    iconVial: "光学浅水瓶（推荐）",
    iconRing: "经典圆环",
    vialAnim: "浅水瓶波浪与气泡动效",
    vialAnimHint: "仅在移动原生端启用流动波面与微气泡动效；桌面/Web 端已自动停用以节省 CPU/GPU 开销",
    secReceipt: "用量账单分享",
    receiptAnim: "热敏出纸与撕纸动画",
    receiptAnimHint: "开启（方案 A）：展示热敏打印机分段出纸与沿虚线撕下转场；关闭（方案 B）：极简直出静态账单小票",
    footerText: "账单底部署名",
    footerTextHint: "印在分享小票底部的自定义签名（如个人昵称、网址或标语）；留空则完全隐藏署名",
    footerPlaceholder: "Paseo · AI Usage Receipt（留空即隐藏）",
    secDisplay: "展示偏好",
    cacheMode: "Token 胶囊显示格式",
    cacheTotalAndHit: "总量 + 命中率 (271.9K · 79.0%)",
    cacheTotalOnly: "仅总量 (271.9K)",
    cacheHitOnly: "仅缓存命中率 (79.0%)",
    ctxViewMode: "上下文构成默认视图",
    ctxList: "清单模式",
    ctxBar: "条形模式",
    currency: "金额计价货币",
    currencyHint: `默认以人民币 (CNY) 显示预估费用与缓存节省（参考汇率 1 USD = ${USD_TO_CNY_RATE} CNY），也可在看板右上角快速切换`,
    currencyCny: "人民币 CNY (¥)（默认）",
    currencyUsd: "美元 USD ($)",
    language: "界面语言",
  };
}

export function DashboardSettingsScreen({ theme, layout }: PluginSurfaceProps) {
  const { values, update, state } = useDashboardPreferences();
  const s = getSettingsStrings(values.language);
  const disabled = state.status !== "ready" || state.saving;
  const footerSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingFooterRef = useRef<string | null>(null);
  const updateRef = useRef(update);
  updateRef.current = update;

  useEffect(() => {
    return () => {
      if (footerSaveTimer.current) {
        clearTimeout(footerSaveTimer.current);
        footerSaveTimer.current = null;
      }
      if (pendingFooterRef.current !== null) {
        const toSave = pendingFooterRef.current;
        pendingFooterRef.current = null;
        void updateRef.current({ receiptFooterText: toSave });
      }
    };
  }, []);

  const handleFooterChange = (text: string) => {
    if (footerSaveTimer.current) clearTimeout(footerSaveTimer.current);
    const trimmed = text.slice(0, 120);
    pendingFooterRef.current = trimmed;
    footerSaveTimer.current = setTimeout(() => {
      footerSaveTimer.current = null;
      pendingFooterRef.current = null;
      void updateRef.current({ receiptFooterText: trimmed });
    }, 450);
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.colors.surface0 }}
      contentContainerStyle={{ padding: layout.compact ? 16 : 24, gap: 16 }}
    >
      <SettingsSection title={s.secPlacement}>
        <SettingsCard>
          <SettingsSelect<EntryPlacement>
            label={s.entryPlacement}
            hint={s.entryPlacementHint}
            value={values.entryPlacement}
            disabled={disabled}
            options={[
              { value: "sidebar_header", label: s.entrySidebarHeader },
              { value: "workspace_header", label: s.entryWorkspaceHeader },
              { value: "sidebar_footer", label: s.entrySidebarFooter },
              { value: "hidden", label: s.entryHidden },
            ]}
            onValueChange={(v) => void update({ entryPlacement: v })}
          />
          <SettingsSelect<FontDensity>
            label={s.fontDensity}
            hint={s.fontDensityHint}
            value={values.fontDensity}
            disabled={disabled}
            options={[
              { value: "compact", label: s.densityCompact },
              { value: "standard", label: s.densityStandard },
              { value: "comfortable", label: s.densityComfortable },
            ]}
            onValueChange={(v) => void update({ fontDensity: v })}
          />
        </SettingsCard>
      </SettingsSection>

      <SettingsSection title={s.secPills}>
        <SettingsCard>
          <SettingsSelect<PillLayout>
            label={s.pillLayout}
            hint={s.pillLayoutHint}
            value={values.pillLayout}
            disabled={disabled}
            options={[
              { value: "separate", label: s.pillSeparate },
              { value: "merged", label: s.pillMerged },
            ]}
            onValueChange={(v) => void update({ pillLayout: v })}
          />
          <SettingsSwitch
            label={s.showSpeed}
            hint={s.showSpeedHint}
            value={values.showSpeedPill}
            disabled={disabled || values.pillLayout !== "separate"}
            onValueChange={(v) => void update({ showSpeedPill: v })}
          />
          <SettingsSwitch
            label={s.showToken}
            hint={s.showTokenHint}
            value={values.showTokenPill}
            disabled={disabled || values.pillLayout !== "separate"}
            onValueChange={(v) => void update({ showTokenPill: v })}
          />
          <SettingsSwitch
            label={s.showQuota}
            hint={s.showQuotaHint}
            value={values.showQuotaPill}
            disabled={disabled || values.pillLayout !== "separate"}
            onValueChange={(v) => void update({ showQuotaPill: v })}
          />
          <SettingsSwitch
            label={s.showContext}
            hint={s.showContextHint}
            value={values.showContextPill}
            disabled={disabled || values.pillLayout !== "separate"}
            onValueChange={(v) => void update({ showContextPill: v })}
          />
          <SettingsSelect<ContextIconStyle>
            label={s.iconStyle}
            hint={s.iconStyleHint}
            value={values.contextIconStyle}
            disabled={disabled}
            options={[
              { value: "vial", label: s.iconVial },
              { value: "ring", label: s.iconRing },
            ]}
            onValueChange={(v) => void update({ contextIconStyle: v })}
          />
          <SettingsSwitch
            label={s.vialAnim}
            hint={s.vialAnimHint}
            value={values.vialAnimation}
            disabled={disabled}
            onValueChange={(v) => void update({ vialAnimation: v })}
          />
        </SettingsCard>
      </SettingsSection>

      <SettingsSection title={s.secReceipt}>
        <SettingsCard>
          <SettingsSwitch
            label={s.receiptAnim}
            hint={s.receiptAnimHint}
            value={values.receiptAnimation}
            disabled={disabled}
            onValueChange={(v) => void update({ receiptAnimation: v })}
          />
          <SettingsInput
            key={state.status === "ready" ? "ready" : "loading"}
            label={s.footerText}
            hint={s.footerTextHint}
            initialValue={values.receiptFooterText}
            placeholder={s.footerPlaceholder}
            disabled={state.status !== "ready"}
            onChangeText={handleFooterChange}
          />
        </SettingsCard>
      </SettingsSection>

      <SettingsSection title={s.secDisplay}>
        <SettingsCard>
          <SettingsSelect<CacheDisplayMode>
            label={s.cacheMode}
            value={values.cacheDisplayMode}
            disabled={disabled}
            options={[
              { value: "total_and_hit", label: s.cacheTotalAndHit },
              { value: "total_only", label: s.cacheTotalOnly },
              { value: "hit_only", label: s.cacheHitOnly },
            ]}
            onValueChange={(v) => void update({ cacheDisplayMode: v })}
          />
          <SettingsSelect<ContextViewMode>
            label={s.ctxViewMode}
            value={values.contextViewMode}
            disabled={disabled}
            options={[
              { value: "list", label: s.ctxList },
              { value: "bar", label: s.ctxBar },
            ]}
            onValueChange={(v) => void update({ contextViewMode: v })}
          />
          <SettingsSelect<DisplayCurrency>
            label={s.currency}
            hint={s.currencyHint}
            value={values.currency}
            disabled={disabled}
            options={[
              { value: "CNY", label: s.currencyCny },
              { value: "USD", label: s.currencyUsd },
            ]}
            onValueChange={(v) => void update({ currency: v })}
          />
          <SettingsSelect<DashboardLanguage>
            label={s.language}
            value={values.language}
            disabled={disabled}
            options={[
              { value: "zh-CN", label: "简体中文" },
              { value: "zh-TW", label: "繁體中文" },
              { value: "en", label: "English" },
            ]}
            onValueChange={(v) => void update({ language: v })}
          />
        </SettingsCard>
      </SettingsSection>
    </ScrollView>
  );
}
