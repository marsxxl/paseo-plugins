import type { CategoryKey, TrackedProvider } from "../shared/contracts.js";
import type { DashboardLanguage } from "../shared/settings.js";

export interface Strings {
  tokenCacheTitle: string;
  cacheHitRate: string;
  cacheRead: string;
  uncachedInput: string;
  output: string;
  cacheDisplay: string;
  modeTotalOnly: string;
  modeTotalAndHit: string;
  modeHitOnly: string;
  todayUsage: string;
  monthUsage: string;
  viewUsageStats: string;
  contextWindowTitle: string;
  used: string;
  turnsSteps: (turns: number, steps: number) => string;
  compact: string;
  compacting: string;
  compactSent: string;
  contextComposition: string;
  precisionHost: string;
  precisionEstimated: string;
  viewList: string;
  viewBar: string;
  avgCacheHitRate: string;
  contextTrend: string;
  requestsCount: (n: number) => string;
  trendTotal: string;
  trendDelta: string;
  contextAndTools: string;
  rulesAndSkills: string;
  speedTitle: string;
  latestDecode: string;
  sessionDecode: string;
  e2eSpeed: string;
  ttftP50Latest: string;
  peakDecode: string;
  totalOutputWithThink: string;
  samplesCount: (n: number) => string;
  avgPerRequest: string;
  cacheWrite: string;
  settingsLabel: string;
  sidebarTitle: string;
  liveSpeed: string;
  lastTurnSpeed: string;
  sessionAvgSpeed: string;
  ttft: string;
  lastTurnDuration: string;
  quotaTitle: string;
  quotaUnavailable: string;
  quotaAgyHostCacheEmpty: string;
  quotaAgyPendingHost: string;
  quotaAgyScopeNote: string;
  quotaObservedAt: (ts: string) => string;
  quotaStaleCached: string;
  quotaStaleRetryIn: (dur: string) => string;
  quotaActivePoolBadge: string;
  quotaOtherPoolsLabel: string;
  quotaWindow5h: string;
  quotaWindowWeekly: string;
  quotaWindowDisabled: string;
  remaining: string;
  usedLabel: string;
  resetsIn: (dur: string) => string;
  quotaRunsOutIn: (dur: string) => string;
  quotaShortfall: (pct: string) => string;
  quotaBalancesTitle: string;
  quotaDetailsTitle: string;
  quotaLimitLabel: string;
  refresh: string;
  refreshing: string;
  sessionOverview: string;
  estimatedCost: string;
  cacheSaved: string;
  liveStreaming: string;
  runningBusy: string;
  thinkingTokens: string;
  contextRemaining: (formatted: string) => string;
  compactRecommended: string;
  noDataYet: string;
  providerLabel: string;
  modelLabel: string;
  dataSourceNative: string;
  dataSourceFallback: string;
  categories: Record<CategoryKey, string>;
  // V2 Global Dashboard
  tabCurrentSession: string;
  tabGlobalInsights: string;
  tabActivity: string;
  tabModels: string;
  rangeToday: string;
  range7d: string;
  range30d: string;
  rangeAll: string;
  rangePrefixToday: string;
  rangePrefix7d: string;
  rangePrefix30d: string;
  rangePrefixAll: string;
  heroModeCost: string;
  heroModeTokens: string;
  heroComparePrev: (range: string) => string;
  heroPerActiveDay: string;
  heroEffectivePer1M: string;
  miniWeekCaption: string;
  weekdayShortSunSat: readonly [string, string, string, string, string, string, string];
  weekdayMonSun: readonly [string, string, string, string, string, string, string];
  weekdayFullMonSun: readonly [string, string, string, string, string, string, string];
  providerAll: string;
  providerFilteredChip: (label: string) => string;
  providerModelTitle: string;
  providerModelSub: string;
  byProvider: string;
  byModel: string;
  overviewAvgDecode: string;
  overviewStreak: string;
  overviewLongestStreak: (activeDays: number, longest: number) => string;
  overviewCallsDuration: string;
  overviewToolUnit: string;
  trendTitle: string;
  metricTokens: string;
  metricCost: string;
  metricRequests: string;
  selectedPrefix: string;
  heatmapSubtitle: (weeks: number, activeDays: number, peak: string) => string;
  heatmapHint: string;
  heatmapModeCost: string;
  filterByDayAction: string;
  clearDayFilter: string;
  tokenCompTitle: string;
  tokenCompSub: string;
  thinkingShort: string;
  speedBoardTitle: string;
  speedBoardSub: string;
  sortBySpeed: string;
  sortByUsage: string;
  sortByPrice: string;
  colProvider: string;
  colDecodeSpeed: string;
  colTtftP50: string;
  colPer1M: string;
  colTotal: string;
  colProviderSplit: string;
  colCacheRead: string;
  colUncached: string;
  colOutput: string;
  habitsTitle: string;
  habitsMostProductive: string;
  habitsPeakDay: string;
  habitsSavingsRate: string;
  habitsByWeekday: string;
  habitsShareOfTotal: (pct: number) => string;
  searchPlaceholder: string;
  sortUpdated: string;
  sortTokens: string;
  sortCost: string;
  kpiTotalSessions: string;
  kpiRecentActive: (n: number) => string;
  kpiTotalTurns: (n: number) => string;
  kpiTotalTokens: string;
  kpiCacheReadSub: (formatted: string) => string;
  kpiEstimatedCost: string;
  kpiPricedSessions: (priced: number, total: number) => string;
  kpiCacheHit: string;
  kpiCachedTotal: string;
  kpiToolCalls: string;
  kpiModelCalls: (n: number) => string;
  kpiActiveDuration: string;
  kpiRecentRange: string;
  chart7DayTitle: string;
  chart30DayTitle: string;
  chartLegendCache: string;
  chartLegendOther: string;
  chartSplitCache: string;
  chartSplitProvider: string;
  heatmapTitle: string;
  heatmapModeSessions: string;
  heatmapModeTokens: string;
  heatmapActiveDays: (n: number) => string;
  heatmapStreak: (n: number) => string;
  heatmapPeak: (formatted: string) => string;
  heatmapLess: string;
  heatmapMore: string;
  weekdays: readonly [string, string, string, string];
  monthShort: (m: number) => string;
  sessionHistoryTitle: string;
  modelBreakdownTitle: string;
  dailyTableTitle: string;
  weeklySummaryTitle: string;
  weekLabel: (n: number) => string;
  colDate: string;
  colSessions: string;
  colTokens: string;
  colCacheHit: string;
  colCost: string;
  colModel: string;
  colRequests: string;
  colShare: string;
  colTools: string;
  colDuration: string;
  noMatchingSessions: string;
  noActiveAgent: string;
  selectActiveAgent: string;
  openGlobalInsights: string;
  loadingInsights: string;
  sessionsSuffix: string;
  turnsSuffix: string;
  dayUnit: string;
  // V2 Popovers
  decodeWallLabel: string;
  sampledOutputLabel: string;
  viewSpeedBoard: string;
  viewCurrentSession: string;
  viewDashboard: string;
  highContextBanner: (pct: number, remaining: string) => string;
  oneClickCompact: string;
  otherCategoriesToggle: (count: number, pctText: string) => string;
  collapseMinor: string;
  pillTabSpeed: string;
  pillTabToken: string;
  pillTabQuota: string;
  pillTabContext: string;
  // Optical Vial
  vialTitleSuffix: string;
  vialLimitLabel: (cap: string) => string;
  vialUsedCap: string;
  vialFreeCap: string;
  vialCompactHistory: string;
  compactedCount: (n: number) => string;
  trendCompactHint: string;
  vialStatusCompacted: string;
  vialStatusSuggest: string;
  vialStatusNear: string;
  // V3 Paper Precision Instrument
  cacheHitOptimal: string;
  cacheHitGood: string;
  cacheHitLow: string;
  contextOccupancy: string;
  contextPillShort: (pct: number) => string;
  pillFormatLabel: string;
  quotaScopeNote: string;
  shareReceipt: string;
}

const EN_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const ZH_CN: Strings = {
  tokenCacheTitle: "Token · 缓存",
  cacheHitRate: "缓存命中率",
  cacheRead: "缓存读取",
  uncachedInput: "未缓存输入",
  output: "输出",
  cacheDisplay: "缓存显示",
  modeTotalOnly: "仅总量",
  modeTotalAndHit: "总量+命中",
  modeHitOnly: "仅命中",
  todayUsage: "今日用量",
  monthUsage: "本月用量",
  viewUsageStats: "查看用量统计 >",
  contextWindowTitle: "上下文窗口",
  used: "已用",
  turnsSteps: (t, s) => `${t} 轮 · ${s} 步`,
  compact: "压缩",
  compacting: "压缩中…",
  compactSent: "已发送 /compact 压缩指令",
  contextComposition: "上下文构成",
  precisionHost: "8 分类日志口径",
  precisionEstimated: "估算口径",
  viewList: "清单",
  viewBar: "条形",
  avgCacheHitRate: "平均缓存命中率",
  contextTrend: "上下文趋势",
  requestsCount: (n) => `${n.toLocaleString("en-US")} 次请求`,
  trendTotal: "总计",
  trendDelta: "增量",
  contextAndTools: "上下文与工具构成",
  rulesAndSkills: "规则与技能配置",
  speedTitle: "输出速度",
  latestDecode: "最新解码",
  sessionDecode: "会话解码",
  e2eSpeed: "端到端速率",
  ttftP50Latest: "首字 (P50 / 最新)",
  peakDecode: "解码峰值",
  totalOutputWithThink: "总输出（含思考）",
  samplesCount: (n) => `${n} 次采样`,
  avgPerRequest: "单次均值",
  cacheWrite: "缓存写入",
  settingsLabel: "设置",
  sidebarTitle: "用量看板",
  liveSpeed: "实时速度",
  lastTurnSpeed: "最近一轮",
  sessionAvgSpeed: "会话均值",
  ttft: "首字延迟 (TTFT)",
  lastTurnDuration: "最近轮耗时",
  quotaTitle: "额度窗口",
  quotaUnavailable: "当前渠道暂无可用配额数据",
  quotaAgyHostCacheEmpty: "暂未读到 Paseo 宿主缓存的 Antigravity 额度。点击下方「刷新」即可触发 Paseo 原生手动刷新。",
  quotaAgyPendingHost: "Antigravity · 点击刷新",
  quotaAgyScopeNote: "默认只读同步 Paseo 宿主缓存（零后台探测）；点击下方「刷新」将触发 Paseo 原生手动刷新。",
  quotaObservedAt: (ts) => `同步 ${ts}`,
  quotaStaleCached: "上游暂时限流，当前保留最近一次有效额度缓存",
  quotaStaleRetryIn: (d) => `上游暂时限流，已保留上次缓存（预计 ${d} 后自动恢复刷新）`,
  quotaActivePoolBadge: "当前",
  quotaOtherPoolsLabel: "其他模型池",
  quotaWindow5h: "5h 窗口",
  quotaWindowWeekly: "周额度",
  quotaWindowDisabled: "已禁用",
  remaining: "剩余",
  usedLabel: "已用",
  resetsIn: (d) => `${d} 后重置`,
  quotaRunsOutIn: (d) => `预计 ${d} 后耗尽`,
  quotaShortfall: (pct) => `缺口约 ${pct}`,
  quotaBalancesTitle: "账户余额",
  quotaDetailsTitle: "配额详情",
  quotaLimitLabel: "上限",
  refresh: "刷新",
  refreshing: "刷新中…",
  sessionOverview: "当前会话",
  estimatedCost: "估算费用",
  cacheSaved: "缓存已省",
  liveStreaming: "实时输出",
  runningBusy: "运行中",
  thinkingTokens: "思考 Token",
  contextRemaining: (s) => `剩余 ${s} 可用`,
  compactRecommended: "上下文偏高，建议压缩",
  noDataYet: "暂无统计数据，发一条消息后将自动采集",
  providerLabel: "渠道",
  modelLabel: "模型",
  dataSourceNative: "本机原生日志",
  dataSourceFallback: "Paseo 运行时摘要",
  categories: {
    tool_io: "工具结果与调用",
    assistant: "助手回复与思考",
    user: "用户消息",
    messages: "对话消息",
    builtin_tools: "内置工具定义",
    system_prompt: "系统提示词",
    subagents: "子代理",
    skills: "技能",
    rules: "规则",
    mcp: "MCP",
    plugins: "插件",
  },
  tabCurrentSession: "当前会话",
  tabGlobalInsights: "全局洞察",
  tabActivity: "每日趋势",
  tabModels: "模型与速度",
  rangeToday: "今日",
  range7d: "7 天",
  range30d: "30 天",
  rangeAll: "全部",
  rangePrefixToday: "今天",
  rangePrefix7d: "近 7 天",
  rangePrefix30d: "近 30 天",
  rangePrefixAll: "全部历史",
  heroModeCost: "费用视角 ⇄ Token",
  heroModeTokens: "Token 视角 ⇄ 费用",
  heroComparePrev: (r) => `对比前${r}`,
  heroPerActiveDay: "每活跃日",
  heroEffectivePer1M: "有效均价",
  miniWeekCaption: "近 7 日活跃节奏",
  weekdayShortSunSat: ["日", "一", "二", "三", "四", "五", "六"],
  weekdayMonSun: ["周一", "周二", "周三", "周四", "周五", "周六", "周日"],
  weekdayFullMonSun: ["星期一", "星期二", "星期三", "星期四", "星期五", "星期六", "星期日"],
  providerAll: "全部",
  providerFilteredChip: (lbl) => `已筛选: ${lbl}`,
  providerModelTitle: "渠道与模型分布",
  providerModelSub: "点击任意渠道可筛选全页视图",
  byProvider: "按渠道",
  byModel: "按模型",
  overviewAvgDecode: "平均解码速度",
  overviewStreak: "连续活跃",
  overviewLongestStreak: (a, l) => `活跃 ${a} 天 · 最长 ${l} 天`,
  overviewCallsDuration: "调用与时长",
  overviewToolUnit: "工具",
  trendTitle: "用量趋势",
  metricTokens: "Token",
  metricCost: "费用",
  metricRequests: "请求",
  selectedPrefix: "选中",
  heatmapSubtitle: (w, a, p) => `最近 ${w} 周 · ${a} 个活跃日 · 峰值 ${p}`,
  heatmapHint: "点击任意方块查看当日消耗并联动下方会话列表",
  heatmapModeCost: "费用",
  filterByDayAction: "仅看当日会话 →",
  clearDayFilter: "清除日期筛选",
  tokenCompTitle: "Token 构成",
  tokenCompSub: "缓存读取、未缓存输入、输出、缓存写入与推理分布",
  thinkingShort: "推理思考",
  speedBoardTitle: "模型速度与效率排行",
  speedBoardSub: "基于三端原生日志按单次请求采样统计",
  sortBySpeed: "按速度 ↓",
  sortByUsage: "按用量",
  sortByPrice: "按均价",
  colProvider: "渠道",
  colDecodeSpeed: "解码均速",
  colTtftP50: "首字均值",
  colPer1M: "均价 / 1M",
  colTotal: "总用量",
  colProviderSplit: "渠道构成",
  colCacheRead: "缓存读取",
  colUncached: "未缓存输入",
  colOutput: "输出",
  habitsTitle: "使用习惯与节奏",
  habitsMostProductive: "最高产的一天",
  habitsPeakDay: "单日用量峰值",
  habitsSavingsRate: "缓存省钱效率",
  habitsByWeekday: "按星期的 Token 分布",
  habitsShareOfTotal: (pct) => `占总量 ${pct.toFixed(0)}%`,
  searchPlaceholder: "搜索会话标题、模型或工作目录…",
  sortUpdated: "最近更新",
  sortTokens: "Token",
  sortCost: "费用",
  kpiTotalSessions: "全部会话",
  kpiRecentActive: (n) => `近期活跃 ${n}`,
  kpiTotalTurns: (n) => `${n} 轮`,
  kpiTotalTokens: "总 Token",
  kpiCacheReadSub: (s) => `缓存读取 ${s}`,
  kpiEstimatedCost: "预估费用",
  kpiPricedSessions: (p, total) => `${p}/${total} 个已计价`,
  kpiCacheHit: "缓存命中率",
  kpiCachedTotal: "占全部输入比例",
  kpiToolCalls: "工具调用",
  kpiModelCalls: (n) => `${n.toLocaleString("en-US")} 次模型`,
  kpiActiveDuration: "活跃时长",
  kpiRecentRange: "累计有效推理/执行",
  chart7DayTitle: "近 7 天用量",
  chart30DayTitle: "近 30 天趋势",
  chartLegendCache: "缓存读取",
  chartLegendOther: "未缓存 + 输出",
  chartSplitCache: "缓存构成",
  chartSplitProvider: "按渠道",
  heatmapTitle: "每日活动热力图",
  heatmapModeSessions: "会话数",
  heatmapModeTokens: "Token",
  heatmapActiveDays: (n) => `活跃天数 ${n}`,
  heatmapStreak: (n) => `连续活跃 ${n} 天`,
  heatmapPeak: (s) => `单日峰值 ${s}`,
  heatmapLess: "少",
  heatmapMore: "多",
  weekdays: ["一", "三", "五", "日"],
  monthShort: (m) => `${m}月`,
  sessionHistoryTitle: "会话记录",
  modelBreakdownTitle: "各模型用量明细",
  dailyTableTitle: "每日细目",
  weeklySummaryTitle: "近 4 周汇总",
  weekLabel: (n) => (n === 0 ? "本周" : `前 ${n} 周`),
  colDate: "日期",
  colSessions: "会话",
  colTokens: "Token",
  colCacheHit: "命中率",
  colCost: "预估费用",
  colModel: "模型",
  colRequests: "请求数",
  colShare: "占比",
  colTools: "工具",
  colDuration: "活跃时长",
  noMatchingSessions: "暂无匹配的会话记录",
  noActiveAgent: "当前没有活跃中的 Agent 会话，可先查看「全局洞察」",
  selectActiveAgent: "活跃会话",
  openGlobalInsights: "全局统计 >",
  loadingInsights: "正在聚合多渠道本地日志…",
  sessionsSuffix: "会话",
  turnsSuffix: "轮",
  dayUnit: "天",
  decodeWallLabel: "纯解码 / 总耗时",
  sampledOutputLabel: "采样 / 总输出",
  viewSpeedBoard: "模型速度榜 →",
  viewCurrentSession: "当前会话 →",
  viewDashboard: "用量看板 →",
  highContextBanner: (pct, rem) => `上下文已用 ${pct}%，仅剩 ${rem}`,
  oneClickCompact: "一键压缩",
  otherCategoriesToggle: (count, pctText) => `其余 ${count} 项 (${pctText})`,
  collapseMinor: "收起次要项",
  pillTabSpeed: "速度",
  pillTabToken: "Token",
  pillTabQuota: "额度",
  pillTabContext: "上下文",
  vialTitleSuffix: "光学浅水瓶",
  vialLimitLabel: (cap) => `${cap} 上限`,
  vialUsedCap: "已占容量",
  vialFreeCap: "剩余空间",
  vialCompactHistory: "历史压缩",
  compactedCount: (n) => `压缩 ${n} 次`,
  trendCompactHint: "虚线 = /compact 压缩",
  vialStatusCompacted: "已压缩",
  vialStatusSuggest: "建议压缩",
  vialStatusNear: "接近压缩",
  cacheHitOptimal: "极佳",
  cacheHitGood: "良好",
  cacheHitLow: "偏低",
  contextOccupancy: "上下文占用",
  contextPillShort: (pct) => `上下文 ${pct}%`,
  pillFormatLabel: "胶囊格式",
  quotaScopeNote: "默认同步 Paseo 宿主配额缓存（零后台探测）；点击下方「刷新」将触发 Paseo 原生即时刷新。",
  shareReceipt: "分享账单",
};

const ZH_TW: Strings = {
  ...ZH_CN,
  tokenCacheTitle: "Token · 快取",
  cacheHitRate: "快取命中率",
  cacheRead: "快取讀取",
  uncachedInput: "未快取輸入",
  output: "輸出",
  cacheDisplay: "快取顯示",
  modeTotalOnly: "僅總量",
  modeTotalAndHit: "總量+命中",
  modeHitOnly: "僅命中",
  viewUsageStats: "檢視用量統計 >",
  contextWindowTitle: "上下文視窗",
  turnsSteps: (t, s) => `${t} 輪 · ${s} 步`,
  compact: "壓縮",
  compacting: "壓縮中…",
  compactSent: "已發送 /compact 壓縮指令",
  contextComposition: "上下文構成",
  precisionHost: "8 分類日誌口徑",
  precisionEstimated: "估算口徑",
  viewList: "清單",
  viewBar: "條形",
  avgCacheHitRate: "平均快取命中率",
  contextTrend: "上下文趨勢",
  requestsCount: (n) => `${n.toLocaleString("en-US")} 次請求`,
  trendTotal: "總計",
  contextAndTools: "上下文與工具構成",
  rulesAndSkills: "規則與技能配置",
  speedTitle: "輸出速度",
  latestDecode: "最新解碼",
  sessionDecode: "會話解碼",
  e2eSpeed: "端對端速率",
  peakDecode: "解碼峰值",
  totalOutputWithThink: "總輸出（含思考）",
  samplesCount: (n) => `${n} 次取樣`,
  avgPerRequest: "單次均值",
  cacheWrite: "快取寫入",
  settingsLabel: "設定",
  liveSpeed: "即時速度",
  sessionAvgSpeed: "會話均值",
  ttft: "首字延遲 (TTFT)",
  lastTurnDuration: "最近輪耗時",
  quotaTitle: "額度視窗",
  quotaUnavailable: "目前渠道暫無可用配額資料",
  quotaAgyHostCacheEmpty: "暫未讀到 Paseo 宿主快取的 Antigravity 額度。點擊下方「重新整理」即可觸發 Paseo 原生手動重新整理。",
  quotaAgyPendingHost: "Antigravity · 點擊重新整理",
  quotaAgyScopeNote: "預設唯讀同步 Paseo 宿主快取（零背景探測）；點擊下方「重新整理」將觸發 Paseo 原生手動重新整理。",
  quotaObservedAt: (ts) => `同步 ${ts}`,
  quotaStaleCached: "上游暫時限流，目前保留最近一次有效額度快取",
  quotaStaleRetryIn: (d) => `上游暫時限流，已保留上次快取（預計 ${d} 後自動恢復重新整理）`,
  quotaActivePoolBadge: "目前",
  quotaOtherPoolsLabel: "其他模型池",
  quotaWindow5h: "5h 視窗",
  quotaWindowWeekly: "週額度",
  quotaWindowDisabled: "已停用",
  remaining: "剩餘",
  resetsIn: (d) => `${d} 後重置`,
  quotaRunsOutIn: (d) => `預計 ${d} 後耗盡`,
  quotaShortfall: (pct) => `缺口約 ${pct}`,
  quotaBalancesTitle: "帳戶餘額",
  quotaDetailsTitle: "配額詳情",
  quotaLimitLabel: "上限",
  refresh: "重新整理",
  refreshing: "整理中…",
  sessionOverview: "目前會話",
  cacheSaved: "快取已省",
  liveStreaming: "即時輸出",
  runningBusy: "執行中",
  contextRemaining: (s) => `剩餘 ${s} 可用`,
  compactRecommended: "上下文偏高，建議壓縮",
  noDataYet: "尚無統計資料，發送訊息後自動採集",
  dataSourceNative: "本機原生日誌",
  dataSourceFallback: "Paseo 執行期摘要",
  categories: {
    tool_io: "工具結果與呼叫",
    assistant: "助手回覆與思考",
    user: "使用者訊息",
    messages: "對話訊息",
    builtin_tools: "內建工具定義",
    system_prompt: "系統提示詞",
    subagents: "子代理",
    skills: "技能",
    rules: "規則",
    mcp: "MCP",
    plugins: "外掛",
  },
  tabCurrentSession: "目前會話",
  tabGlobalInsights: "全域洞察",
  tabActivity: "每日趨勢",
  tabModels: "模型與速度",
  rangePrefixAll: "全部歷史",
  heroModeCost: "費用視角 ⇄ Token",
  heroModeTokens: "Token 視角 ⇄ 費用",
  heroComparePrev: (r) => `對比前${r}`,
  heroPerActiveDay: "每活躍日",
  heroEffectivePer1M: "有效均價",
  miniWeekCaption: "近 7 日活躍節奏",
  providerFilteredChip: (lbl) => `已篩選: ${lbl}`,
  providerModelTitle: "渠道與模型分佈",
  providerModelSub: "點擊任意渠道可篩選全頁檢視",
  overviewAvgDecode: "平均解碼速度",
  overviewStreak: "連續活躍",
  overviewLongestStreak: (a, l) => `活躍 ${a} 天 · 最長 ${l} 天`,
  overviewCallsDuration: "呼叫與時長",
  trendTitle: "用量趨勢",
  metricCost: "費用",
  metricRequests: "請求",
  selectedPrefix: "選中",
  heatmapSubtitle: (w, a, p) => `最近 ${w} 週 · ${a} 個活躍日 · 峰值 ${p}`,
  heatmapHint: "點擊任意方塊檢視當日消耗並聯動下方會話清單",
  heatmapModeCost: "費用",
  filterByDayAction: "僅看當日會話 →",
  clearDayFilter: "清除日期篩選",
  tokenCompTitle: "Token 構成",
  tokenCompSub: "快取讀取、未快取輸入、輸出、快取寫入與推理分佈",
  speedBoardTitle: "模型速度與效率排行",
  speedBoardSub: "基於三端原生日誌按單次請求取樣統計",
  sortByPrice: "按均價",
  colDecodeSpeed: "解碼均速",
  colPer1M: "均價 / 1M",
  colTotal: "總用量",
  colCacheRead: "快取讀取",
  colUncached: "未快取輸入",
  colOutput: "輸出",
  habitsTitle: "使用習慣與節奏",
  habitsMostProductive: "最高產的一天",
  habitsPeakDay: "單日用量峰值",
  habitsSavingsRate: "快取省錢效率",
  habitsByWeekday: "按星期的 Token 分佈",
  habitsShareOfTotal: (pct) => `佔總量 ${pct.toFixed(0)}%`,
  searchPlaceholder: "搜尋會話標題、模型或工作目錄…",
  sortCost: "費用",
  kpiTotalSessions: "全部會話",
  kpiRecentActive: (n) => `近期活躍 ${n}`,
  kpiTotalTurns: (n) => `${n} 輪`,
  kpiTotalTokens: "總 Token",
  kpiCacheReadSub: (s) => `快取讀取 ${s}`,
  kpiEstimatedCost: "預估費用",
  kpiPricedSessions: (p, total) => `${p}/${total} 個已計價`,
  kpiCacheHit: "快取命中率",
  kpiCachedTotal: "佔全部輸入比例",
  kpiToolCalls: "工具呼叫",
  kpiModelCalls: (n) => `${n.toLocaleString("en-US")} 次模型`,
  kpiActiveDuration: "活躍時長",
  kpiRecentRange: "累計有效推理/執行",
  chart30DayTitle: "近 30 天趨勢",
  chartLegendCache: "快取讀取",
  chartLegendOther: "未快取 + 輸出",
  chartSplitCache: "快取構成",
  heatmapTitle: "每日活動熱力圖",
  heatmapModeSessions: "會話數",
  sessionHistoryTitle: "會話記錄",
  modelBreakdownTitle: "各模型用量明細",
  dailyTableTitle: "每日細目",
  weeklySummaryTitle: "近 4 週彙總",
  weekLabel: (n) => (n === 0 ? "本週" : `前 ${n} 週`),
  colSessions: "會話",
  colCost: "預估費用",
  colRequests: "請求數",
  colShare: "佔比",
  colDuration: "活躍時長",
  noMatchingSessions: "暫無符合的會話記錄",
  noActiveAgent: "目前沒有活躍中的 Agent 會話，可先檢視「全域洞察」",
  selectActiveAgent: "活躍會話",
  openGlobalInsights: "全域統計 >",
  loadingInsights: "正在彙總多渠道本機日誌…",
  sessionsSuffix: "會話",
  turnsSuffix: "輪",
  decodeWallLabel: "純解碼 / 總耗時",
  sampledOutputLabel: "取樣 / 總輸出",
  viewSpeedBoard: "模型速度榜 →",
  viewCurrentSession: "目前會話 →",
  viewDashboard: "用量看板 →",
  highContextBanner: (pct, rem) => `上下文已用 ${pct}%，僅剩 ${rem}`,
  oneClickCompact: "一鍵壓縮",
  otherCategoriesToggle: (count, pctText) => `其餘 ${count} 項 (${pctText})`,
  collapseMinor: "收起次要項",
  pillTabSpeed: "速度",
  pillTabToken: "Token",
  pillTabQuota: "額度",
  pillTabContext: "上下文",
  vialTitleSuffix: "光學淺水瓶",
  vialLimitLabel: (cap) => `${cap} 上限`,
  vialUsedCap: "已佔容量",
  vialFreeCap: "剩餘空間",
  vialCompactHistory: "歷史壓縮",
  compactedCount: (n) => `壓縮 ${n} 次`,
  trendCompactHint: "虛線 = /compact 壓縮",
  vialStatusCompacted: "已壓縮",
  vialStatusSuggest: "建議壓縮",
  vialStatusNear: "接近壓縮",
  cacheHitOptimal: "極佳",
  cacheHitGood: "良好",
  cacheHitLow: "偏低",
  contextOccupancy: "上下文佔用",
  contextPillShort: (pct) => `上下文 ${pct}%`,
  pillFormatLabel: "膠囊格式",
  quotaScopeNote: "預設同步 Paseo 宿主配額快取（零背景探測）；點擊下方「重新整理」將觸發 Paseo 原生即時重新整理。",
  shareReceipt: "分享帳單",
};

const EN: Strings = {
  tokenCacheTitle: "Token · Cache",
  cacheHitRate: "Cache hit",
  cacheRead: "Cache read",
  uncachedInput: "Uncached input",
  output: "Output",
  cacheDisplay: "Cache pill",
  modeTotalOnly: "Total",
  modeTotalAndHit: "Total + Hit",
  modeHitOnly: "Hit only",
  todayUsage: "Today",
  monthUsage: "This month",
  viewUsageStats: "Usage stats >",
  contextWindowTitle: "Context window",
  used: "used",
  turnsSteps: (t, s) => `${t} turns · ${s} steps`,
  compact: "Compact",
  compacting: "Compacting…",
  compactSent: "Sent /compact command",
  contextComposition: "Context breakdown",
  precisionHost: "8-category log breakdown",
  precisionEstimated: "Estimated",
  viewList: "List",
  viewBar: "Bar",
  avgCacheHitRate: "Avg cache hit rate",
  contextTrend: "Context trend",
  requestsCount: (n) => `${n.toLocaleString("en-US")} reqs`,
  trendTotal: "Total",
  trendDelta: "Delta",
  contextAndTools: "Context & tools",
  rulesAndSkills: "Rules & skills",
  speedTitle: "Output speed",
  latestDecode: "Latest decode",
  sessionDecode: "Session decode",
  e2eSpeed: "End-to-end",
  ttftP50Latest: "TTFT (P50 / Last)",
  peakDecode: "Peak decode",
  totalOutputWithThink: "Total output (incl. thinking)",
  samplesCount: (n) => `${n} samples`,
  avgPerRequest: "Avg / req",
  cacheWrite: "Cache write",
  settingsLabel: "Settings",
  sidebarTitle: "Usage",
  liveSpeed: "Live decode",
  lastTurnSpeed: "Last turn",
  sessionAvgSpeed: "Session avg",
  ttft: "Time to first token",
  lastTurnDuration: "Last turn duration",
  quotaTitle: "Quota windows",
  quotaUnavailable: "No quota data for this provider",
  quotaAgyHostCacheEmpty: "No cached Antigravity quota on host yet. Click Refresh below to trigger Paseo's native manual refresh.",
  quotaAgyPendingHost: "Antigravity · Click Refresh",
  quotaAgyScopeNote: "Mirrors Paseo host cache by default (zero background probing). Click Refresh below to trigger Paseo's native manual refresh.",
  quotaObservedAt: (ts) => `Synced ${ts}`,
  quotaStaleCached: "Provider briefly rate-limited — showing last retained reading",
  quotaStaleRetryIn: (d) => `Rate-limited — showing cached reading (retry in ${d})`,
  quotaActivePoolBadge: "Active",
  quotaOtherPoolsLabel: "Other pools",
  quotaWindow5h: "5h window",
  quotaWindowWeekly: "Weekly",
  quotaWindowDisabled: "Disabled",
  remaining: "left",
  usedLabel: "used",
  resetsIn: (d) => `resets in ${d}`,
  quotaRunsOutIn: (d) => `runs out in ${d}`,
  quotaShortfall: (pct) => `shortfall ${pct}`,
  quotaBalancesTitle: "Balances",
  quotaDetailsTitle: "Details",
  quotaLimitLabel: "limit",
  refresh: "Refresh",
  refreshing: "Refreshing…",
  sessionOverview: "Current session",
  estimatedCost: "Est. cost",
  cacheSaved: "Cache saved",
  liveStreaming: "Streaming",
  runningBusy: "BUSY",
  thinkingTokens: "Thinking tokens",
  contextRemaining: (s) => `${s} headroom left`,
  compactRecommended: "High context usage — consider /compact",
  noDataYet: "No telemetry yet — send a message to start tracking",
  providerLabel: "Provider",
  modelLabel: "Model",
  dataSourceNative: "Local session log",
  dataSourceFallback: "Paseo runtime usage",
  categories: {
    tool_io: "Tool results & calls",
    assistant: "Assistant & thinking",
    user: "User messages",
    messages: "Messages",
    builtin_tools: "Built-in tools",
    system_prompt: "System prompt",
    subagents: "Subagents",
    skills: "Skills",
    rules: "Rules",
    mcp: "MCP",
    plugins: "Plugins",
  },
  tabCurrentSession: "Current",
  tabGlobalInsights: "Overview",
  tabActivity: "Trends",
  tabModels: "Models & Speed",
  rangeToday: "Today",
  range7d: "7D",
  range30d: "30D",
  rangeAll: "All",
  rangePrefixToday: "Today",
  rangePrefix7d: "Last 7 days",
  rangePrefix30d: "Last 30 days",
  rangePrefixAll: "All time",
  heroModeCost: "Cost ⇄ Tokens",
  heroModeTokens: "Tokens ⇄ Cost",
  heroComparePrev: (r) => `vs prior ${r}`,
  heroPerActiveDay: "Per active day",
  heroEffectivePer1M: "Effective",
  miniWeekCaption: "7-day rhythm",
  weekdayShortSunSat: ["S", "M", "T", "W", "T", "F", "S"],
  weekdayMonSun: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
  weekdayFullMonSun: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
  providerAll: "All",
  providerFilteredChip: (lbl) => `Filtered: ${lbl}`,
  providerModelTitle: "Providers & Models",
  providerModelSub: "Click any provider to filter the dashboard",
  byProvider: "By provider",
  byModel: "By model",
  overviewAvgDecode: "Avg decode speed",
  overviewStreak: "Active streak",
  overviewLongestStreak: (a, l) => `${a} active days · best ${l}d`,
  overviewCallsDuration: "Calls & active time",
  overviewToolUnit: "tools",
  trendTitle: "Usage trend",
  metricTokens: "Tokens",
  metricCost: "Cost",
  metricRequests: "Reqs",
  selectedPrefix: "Selected",
  heatmapSubtitle: (w, a, p) => `Last ${w}w · ${a} active days · peak ${p}`,
  heatmapHint: "Click any day to inspect usage and filter sessions below",
  heatmapModeCost: "Cost",
  filterByDayAction: "Filter sessions →",
  clearDayFilter: "Clear date filter",
  tokenCompTitle: "Token composition",
  tokenCompSub: "Cache read, uncached input, output, cache write, and thinking split",
  thinkingShort: "Thinking",
  speedBoardTitle: "Model Speed & Efficiency",
  speedBoardSub: "Measured from per-request local session logs across all 3 providers",
  sortBySpeed: "Speed ↓",
  sortByUsage: "Usage",
  sortByPrice: "Rate / 1M",
  colProvider: "Provider",
  colDecodeSpeed: "Decode speed",
  colTtftP50: "Avg TTFT",
  colPer1M: "Cost / 1M",
  colTotal: "Total",
  colProviderSplit: "Split",
  colCacheRead: "Cache read",
  colUncached: "Uncached",
  colOutput: "Output",
  habitsTitle: "Usage Habits & Rhythm",
  habitsMostProductive: "Most productive day",
  habitsPeakDay: "Single-day peak",
  habitsSavingsRate: "Cache savings rate",
  habitsByWeekday: "Tokens by day of week",
  habitsShareOfTotal: (pct) => `${pct.toFixed(0)}% of total`,
  searchPlaceholder: "Search sessions, models, or folders…",
  sortUpdated: "Recent",
  sortTokens: "Tokens",
  sortCost: "Cost",
  kpiTotalSessions: "Total Sessions",
  kpiRecentActive: (n) => `${n} active (24h)`,
  kpiTotalTurns: (n) => `${n} turns`,
  kpiTotalTokens: "Total Tokens",
  kpiCacheReadSub: (s) => `Cache read ${s}`,
  kpiEstimatedCost: "Est. Cost",
  kpiPricedSessions: (p, total) => `${p}/${total} priced`,
  kpiCacheHit: "Cache Hit Rate",
  kpiCachedTotal: "Share of all input",
  kpiToolCalls: "Tool Calls",
  kpiModelCalls: (n) => `${n.toLocaleString("en-US")} model calls`,
  kpiActiveDuration: "Active Time",
  kpiRecentRange: "Tracked execution time",
  chart7DayTitle: "Last 7 Days",
  chart30DayTitle: "Last 30 Days",
  chartLegendCache: "Cache read",
  chartLegendOther: "Uncached + Output",
  chartSplitCache: "Cache split",
  chartSplitProvider: "By provider",
  heatmapTitle: "Daily Activity Heatmap",
  heatmapModeSessions: "Sessions",
  heatmapModeTokens: "Tokens",
  heatmapActiveDays: (n) => `${n} active days`,
  heatmapStreak: (n) => `${n}d streak`,
  heatmapPeak: (s) => `Peak ${s}`,
  heatmapLess: "Less",
  heatmapMore: "More",
  weekdays: ["M", "W", "F", "S"],
  monthShort: (m) => EN_MONTHS[Math.max(0, Math.min(11, m - 1))] ?? `${m}`,
  sessionHistoryTitle: "Sessions",
  modelBreakdownTitle: "Usage by Model",
  dailyTableTitle: "Daily Breakdown",
  weeklySummaryTitle: "Weekly Rollup",
  weekLabel: (n) => (n === 0 ? "This week" : `${n}w ago`),
  colDate: "Date",
  colSessions: "Sessions",
  colTokens: "Tokens",
  colCacheHit: "Cache Hit",
  colCost: "Est. Cost",
  colModel: "Model",
  colRequests: "Requests",
  colShare: "Share",
  colTools: "Tools",
  colDuration: "Active",
  noMatchingSessions: "No matching sessions found",
  noActiveAgent: "No active agent session found. Switch to Overview to browse local history.",
  selectActiveAgent: "Active session",
  openGlobalInsights: "Overview >",
  loadingInsights: "Indexing local session logs…",
  sessionsSuffix: "sessions",
  turnsSuffix: "turns",
  dayUnit: "d",
  decodeWallLabel: "Decode / wall",
  sampledOutputLabel: "Sampled / out",
  viewSpeedBoard: "Speed board →",
  viewCurrentSession: "Session →",
  viewDashboard: "Dashboard →",
  highContextBanner: (pct, rem) => `Context at ${pct}% — only ${rem} left`,
  oneClickCompact: "Compact now",
  otherCategoriesToggle: (count, pctText) => `+${count} minor (${pctText})`,
  collapseMinor: "Hide minor",
  pillTabSpeed: "Speed",
  pillTabToken: "Tokens",
  pillTabQuota: "Quota",
  pillTabContext: "Context",
  vialTitleSuffix: "Optical Vial",
  vialLimitLabel: (cap) => `${cap} cap`,
  vialUsedCap: "Used",
  vialFreeCap: "Headroom",
  vialCompactHistory: "Compactions",
  compactedCount: (n) => `${n} compact`,
  trendCompactHint: "dashed = /compact",
  vialStatusCompacted: "Compacted",
  vialStatusSuggest: "Compact soon",
  vialStatusNear: "Near limit",
  cacheHitOptimal: "Optimal",
  cacheHitGood: "Good",
  cacheHitLow: "Low",
  contextOccupancy: "Context used",
  contextPillShort: (pct) => `Context ${pct}%`,
  pillFormatLabel: "Pill label",
  quotaScopeNote: "Mirrors Paseo host usage cache by default (zero background probing); click Refresh below to trigger Paseo's native live refresh.",
  shareReceipt: "Share Card",
};

export function getStrings(lang: DashboardLanguage): Strings {
  if (lang === "en") return EN;
  if (lang === "zh-TW") return ZH_TW;
  return ZH_CN;
}

// V4 Semantic Context Palette: Teal tool I/O + Cobalt assistant + Emerald user + calibrated fixed-overhead accents
export const CATEGORY_COLORS: Record<CategoryKey, string> = {
  tool_io: "#0D9488",
  assistant: "#2563EB",
  user: "#0E9F6E",
  messages: "#2563EB",
  builtin_tools: "#D97706",
  system_prompt: "#4F46E5",
  subagents: "#0891B2",
  skills: "#EA580C",
  rules: "#CA8A04",
  mcp: "#7C3AED",
  plugins: "#64748B",
};

export const PROVIDER_COLORS: Record<TrackedProvider, string> = {
  antigravity: "#2563EB",
  claude: "#DC6B42",
  codex: "#0E9F6E",
};
