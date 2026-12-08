export const STYLE_PRESET_IDS = ["verb", "tag", "noun", "emoji", "custom"] as const;
export type StylePresetId = (typeof STYLE_PRESET_IDS)[number];

export type BuiltinPresetId = Exclude<StylePresetId, "custom">;

export const TITLE_DETAIL_IDS = ["compact", "balanced", "detailed"] as const;
export type TitleDetailId = (typeof TITLE_DETAIL_IDS)[number];

export interface TitleDetailMeta {
  readonly id: TitleDetailId;
  readonly labelZh: string;
  readonly labelEn: string;
  readonly rangeZh: string;
  readonly rangeEn: string;
  readonly guidance: string;
  readonly aliases: readonly string[];
}

export const TITLE_DETAILS: readonly TitleDetailMeta[] = [
  {
    id: "compact",
    labelZh: "精简",
    labelEn: "Compact",
    rangeZh: "8–12 字 · 单行",
    rangeEn: "8–12 chars",
    guidance: "总长度严格控制在 8 到 12 个字以内，尽量单行显示，只保留最核心主题。",
    aliases: ["compact", "short", "精简", "简短", "短"],
  },
  {
    id: "balanced",
    labelZh: "适中",
    labelEn: "Balanced",
    rangeZh: "14–20 字 · 推荐",
    rangeEn: "14–20 chars",
    guidance:
      "总长度控制在 14 到 20 个字以内（侧边栏约 1.5 到 2 行），必须同时写清「核心对象 + 具体事项或关键区分点」，避免过于笼统导致多对话难以区分。",
    aliases: ["balanced", "medium", "适中", "中等", "中"],
  },
  {
    id: "detailed",
    labelZh: "详细",
    labelEn: "Detailed",
    rangeZh: "20–28 字 · 完整",
    rangeEn: "20–28 chars",
    guidance:
      "总长度控制在 20 到 28 个字以内（侧边栏 2 行），完整包含「具体对象/项目 + 核心问题或目标 + 关键标识符或产物」，方便在大量历史对话中一眼精准区分。",
    aliases: ["detailed", "long", "详细", "完整", "长"],
  },
];

export interface StylePresetMeta {
  readonly id: BuiltinPresetId;
  readonly nameZh: string;
  readonly nameEn: string;
  readonly summaryZh: string;
  readonly summaryEn: string;
  readonly examplesByDetail: Record<TitleDetailId, readonly string[]>;
  readonly basePrompt: string;
  readonly aliases: readonly string[];
}

export const CATEGORY_TAGS = [
  "开发",
  "修复",
  "排查",
  "优化",
  "重构",
  "审查",
  "配置",
  "部署",
  "调研",
  "设计",
  "规划",
  "分析",
  "写作",
  "制图",
  "整理",
  "翻译",
  "学习",
  "查询",
] as const;

const CATEGORY_TAGS_LIST = CATEGORY_TAGS.map((tag) => `[${tag}]`).join("");

export const BUILTIN_PRESETS: readonly StylePresetMeta[] = [
  {
    id: "verb",
    nameZh: "动宾极简风",
    nameEn: "Concise verb-object",
    summaryZh: "以动作开头，一眼看清在做哪件事",
    summaryEn: "Task-focused verb + object",
    examplesByDetail: {
      compact: ["评估 Prism 模型切换", "制作 Paseo 信息卡", "查看已装 Skills"],
      balanced: ["评估 Paseo 复刻 Prism 模型切换与滑块", "制作 Paseo 仓库 TE 风格信息卡"],
      detailed: [
        "评估在 Paseo 复刻 Obsidian Prism 模型切换与星空滑块",
        "基于 getpaseo/paseo 仓库制作 TE 风格中文信息卡",
      ],
    },
    basePrompt:
      "始终使用简体中文生成一个动宾结构的任务标题。保留 Paseo、Prism、Gemini、Obsidian、Skills 等英文专有名词不硬译，其余全部使用简体中文。不要包含引号、句号、编号、前缀或解释。",
    aliases: ["verb", "1", "动宾", "极简"],
  },
  {
    id: "tag",
    nameZh: "标签分类风",
    nameEn: "Bracketed category tag",
    summaryZh: "[类型] + 对象与具体区分点，内置 18 类标签归类更精准",
    summaryEn: "[Tag] + specific topic across 18 categories for clear grouping",
    examplesByDetail: {
      compact: ["[调研] Prism 模型切换", "[制图] Paseo 信息卡", "[修复] 弹窗卡顿问题"],
      balanced: [
        "[调研] 复刻 Prism 模型切换与滑块",
        "[修复] 选项确认弹窗醒目度与防卡顿",
        "[开发] 行内代码点击复制剪贴板插件",
      ],
      detailed: [
        "[调研] 在 Paseo 复刻 Obsidian Prism 模型切换与星空滑块",
        "[修复] Paseo 提供选项时不自动弹出导致卡界面的问题",
      ],
    },
    basePrompt: `始终使用简体中文生成一个带二字分类标签的工作区标题，格式严格为「[标签] 具体主题」。标签必须从以下 18 个固定分类中选一个最贴合的：${CATEGORY_TAGS_LIST}。保留 Paseo、Prism、Gemini、Obsidian、Skills 等英文专有名词不硬译，其余全部使用简体中文。不要包含引号、句号或解释。`,
    aliases: ["tag", "2", "标签", "分类"],
  },
  {
    id: "noun",
    nameZh: "名词短语风",
    nameEn: "Clean noun phrase",
    summaryZh: "去掉开头动词，像文档/笔记标题一样克制整洁",
    summaryEn: "No leading verb, clean note-like title",
    examplesByDetail: {
      compact: ["Prism 模型切换方案", "Paseo 信息卡", "已安装 Skills 清单"],
      balanced: ["Paseo 复刻 Prism 模型切换方案", "Paseo 仓库 TE 风格中文信息卡"],
      detailed: [
        "Paseo 复刻 Obsidian Prism 模型切换与星空滑块可行性方案",
        "基于 getpaseo/paseo 仓库的 TE 风格中文信息卡设计",
      ],
    },
    basePrompt:
      "始终使用简体中文生成一个名词短语型工作区标题，禁止以动词开头（不要用「查看、制作、分析、评估、优化、实现、修复、开发」等动词开头）。保留 Paseo、Prism、Gemini、Obsidian、Skills 等英文专有名词不硬译，其余全部使用简体中文。不要包含引号、句号或解释。",
    aliases: ["noun", "3", "名词", "短语"],
  },
  {
    id: "emoji",
    nameZh: "Emoji + 短标题",
    nameEn: "Emoji + short title",
    summaryZh: "语义图标开头，长列表里视觉锚点最强",
    summaryEn: "Leading semantic emoji for instant scanning",
    examplesByDetail: {
      compact: ["🧭 Prism 模型切换", "🎨 Paseo 信息卡", "🐛 弹窗卡顿修复"],
      balanced: [
        "🧭 复刻 Prism 模型切换与滑块",
        "🎨 Paseo 仓库 TE 风格信息卡",
        "🐛 修复选项弹窗卡顿与醒目度",
      ],
      detailed: [
        "🧭 在 Paseo 复刻 Obsidian Prism 模型切换与星空滑块",
        "🐛 修复 Paseo 提供选项时不自动弹出导致卡界面的问题",
      ],
    },
    basePrompt:
      "始终使用简体中文生成一个「单个语义 Emoji + 空格 + 具体标题」的工作区标题，只用 1 个最贴合任务类型的 Emoji 开头（常用参考：💻开发 🐛修复 🔍排查 ⚡优化 ♻️重构 🛡️审查 ⚙️配置 🚀部署 🧭调研 🎨设计/制图 📋规划 📊分析 ✍️写作 🗂️整理 🌐翻译 📚学习 🔎查询，也可按具体主题选用更贴切的单个 Emoji，避免千篇一律用 ✨）。保留 Paseo、Prism、Gemini、Obsidian、Skills 等英文专有名词不硬译，其余全部使用简体中文。不要包含引号、句号或解释。",
    aliases: ["emoji", "4", "表情", "图标"],
  },
];

export const DEFAULT_PRESET_ID: BuiltinPresetId = "tag";
export const DEFAULT_DETAIL_ID: TitleDetailId = "balanced";
export const DEFAULT_MODEL_OVERRIDE = "";

export function getBuiltinPreset(id: BuiltinPresetId): StylePresetMeta {
  return BUILTIN_PRESETS.find((preset) => preset.id === id) ?? BUILTIN_PRESETS[0];
}

export function getTitleDetail(id: TitleDetailId): TitleDetailMeta {
  return TITLE_DETAILS.find((detail) => detail.id === id) ?? TITLE_DETAILS[1];
}

export function resolvePresetPrompt(
  preset: StylePresetId,
  detail: TitleDetailId,
  customInstructions: string,
): string {
  if (preset === "custom") {
    const trimmed = customInstructions.trim();
    if (trimmed) return trimmed;
    const fallback = getBuiltinPreset(DEFAULT_PRESET_ID);
    const detailMeta = getTitleDetail(detail);
    return `${fallback.basePrompt}\n长度与信息量：${detailMeta.guidance}`;
  }
  const meta = getBuiltinPreset(preset);
  const detailMeta = getTitleDetail(detail);
  const sample = meta.examplesByDetail[detail].join("、");
  return `${meta.basePrompt}\n长度与信息量：${detailMeta.guidance}\n参考示例：${sample}。`;
}

export function parseRetitleArgs(rawArgs: string): {
  preset?: StylePresetId;
  detail?: TitleDetailId;
  hint?: string;
} {
  const trimmed = rawArgs.trim();
  if (!trimmed) return {};
  const tokens = trimmed.split(/\s+/);

  let preset: StylePresetId | undefined;
  let detail: TitleDetailId | undefined;
  let index = 0;

  while (index < tokens.length && index < 2) {
    const token = tokens[index].toLowerCase();
    if (!preset) {
      if (token === "custom" || token === "自定义") {
        preset = "custom";
        index += 1;
        continue;
      }
      const matchedPreset = BUILTIN_PRESETS.find((item) => item.aliases.includes(token));
      if (matchedPreset) {
        preset = matchedPreset.id;
        index += 1;
        continue;
      }
    }
    if (!detail) {
      const matchedDetail = TITLE_DETAILS.find((item) => item.aliases.includes(token));
      if (matchedDetail) {
        detail = matchedDetail.id;
        index += 1;
        continue;
      }
    }
    break;
  }

  const hint = tokens.slice(index).join(" ").trim();
  return {
    ...(preset ? { preset } : {}),
    ...(detail ? { detail } : {}),
    ...(hint ? { hint } : {}),
  };
}
