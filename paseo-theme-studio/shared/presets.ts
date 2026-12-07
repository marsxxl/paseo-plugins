export type ThemeAppearance = "light" | "dark";

export const CORE_COLOR_TOKENS = [
  "background",
  "foreground",
  "raised",
  "control",
  "border",
  "accent",
  "mutedForeground",
  "ring",
] as const;

export const OPTIONAL_COLOR_TOKENS = [
  "sidebar",
  "sidebarHover",
  "sidebarSelected",
  "surface3",
  "surface4",
  "foregroundExtraMuted",
] as const;

export const ALL_COLOR_TOKENS = [...CORE_COLOR_TOKENS, ...OPTIONAL_COLOR_TOKENS] as const;

export type ColorToken = (typeof ALL_COLOR_TOKENS)[number];

export interface ThemePalette {
  background: string;
  foreground: string;
  raised: string;
  control: string;
  border: string;
  accent: string;
  mutedForeground: string;
  ring: string;
  sidebar: string;
  sidebarHover: string;
  sidebarSelected: string;
  surface3: string;
  surface4: string;
  foregroundExtraMuted: string;
}

export interface ThemePreset {
  readonly id: string;
  readonly name: string;
  readonly nameZh: string;
  readonly taglineEn: string;
  readonly taglineZh: string;
  readonly appearance: ThemeAppearance;
  readonly syntaxSuggestion: string;
  readonly colors: ThemePalette;
}

export const CURATED_PRESETS: readonly ThemePreset[] = [
  {
    id: "preset-ivory",
    name: "Ivory",
    nameZh: "Ivory · 象牙纸感",
    taglineEn: "Warm ivory paper, deep ink & burnt-orange accent",
    taglineZh: "暖调象牙纸感底色，深墨文字与焦橙强调",
    appearance: "light",
    syntaxSuggestion: "github-light",
    colors: {
      background: "#efeee9",
      foreground: "#151314",
      raised: "#f8f7f3",
      control: "#e4e2db",
      border: "#d6d3ca",
      accent: "#e85d04",
      mutedForeground: "#5c5850",
      ring: "#8c887f",
      sidebar: "#e5e4de",
      sidebarHover: "#dcdad3",
      sidebarSelected: "#d2d0c7",
      surface3: "#dcdad2",
      surface4: "#d1cfc6",
      foregroundExtraMuted: "#7a756c",
    },
  },
  {
    id: "preset-codex-light",
    name: "Codex Light",
    nameZh: "Codex Light · 纯白",
    taglineEn: "Pure-white canvas, neutral ink & Codex cobalt accent",
    taglineZh: "纯白极简画布、浅灰侧边栏与 Codex 蓝强调",
    appearance: "light",
    syntaxSuggestion: "github-light",
    colors: {
      background: "#ffffff",
      foreground: "#0d0d0d",
      raised: "#fafafa",
      control: "#f2f2f3",
      border: "#e5e5e5",
      accent: "#1d6fef",
      mutedForeground: "#676767",
      ring: "#8c8c8c",
      sidebar: "#f9f9f9",
      sidebarHover: "#f4f4f4",
      sidebarSelected: "#efefef",
      surface3: "#efefef",
      surface4: "#e4e4e6",
      foregroundExtraMuted: "#808080",
    },
  },
  {
    id: "preset-claude-light",
    name: "Claude Light",
    nameZh: "Claude Light · 暖陶",
    taglineEn: "Warm alabaster paper, cream sidebar & terracotta clay",
    taglineZh: "暖白纸感画布、米白侧边栏与赤陶橙强调",
    appearance: "light",
    syntaxSuggestion: "github-light",
    colors: {
      background: "#faf9f5",
      foreground: "#141413",
      raised: "#ffffff",
      control: "#f0eee6",
      border: "#e3e0d5",
      accent: "#b85635",
      mutedForeground: "#5e5d59",
      ring: "#87867f",
      sidebar: "#f5f4ed",
      sidebarHover: "#ebe9df",
      sidebarSelected: "#e3e0d4",
      surface3: "#e8e6dc",
      surface4: "#dcd9cc",
      foregroundExtraMuted: "#7c7b74",
    },
  },
  {
    id: "preset-ivory-ink",
    name: "Ivory Ink",
    nameZh: "Ivory Ink · 高对比",
    taglineEn: "Ivory paper with pure black ink for crisp reading",
    taglineZh: "象牙纸底搭配纯黑文字，阅读最锐利清晰",
    appearance: "light",
    syntaxSuggestion: "github-light",
    colors: {
      background: "#efeee9",
      foreground: "#000000",
      raised: "#f9f8f4",
      control: "#e4e2db",
      border: "#cecabe",
      accent: "#d94e00",
      mutedForeground: "#27272a",
      ring: "#52525b",
      sidebar: "#e4e3dc",
      sidebarHover: "#d8d6ce",
      sidebarSelected: "#cdcbc1",
      surface3: "#dad8d0",
      surface4: "#ceccc2",
      foregroundExtraMuted: "#45454d",
    },
  },
  {
    id: "preset-codex-dark",
    name: "Codex Dark",
    nameZh: "Codex Dark · 炭黑",
    taglineEn: "Neutral charcoal canvas, soft dark sidebar & cobalt",
    taglineZh: "零偏色中性炭黑画布、深灰侧栏与 Codex 蓝",
    appearance: "dark",
    syntaxSuggestion: "github-dark",
    colors: {
      background: "#181818",
      foreground: "#ffffff",
      raised: "#232323",
      control: "#2d2d2d",
      border: "#303030",
      accent: "#3774d6",
      mutedForeground: "#959595",
      ring: "#787878",
      sidebar: "#232323",
      sidebarHover: "#2e2e2e",
      sidebarSelected: "#353535",
      surface3: "#363636",
      surface4: "#404040",
      foregroundExtraMuted: "#737373",
    },
  },
  {
    id: "preset-claude-dark",
    name: "Claude Dark",
    nameZh: "Claude Dark · 暖炭",
    taglineEn: "Warm charcoal canvas, espresso sidebar & coral clay",
    taglineZh: "暖炭灰画布、深咖侧边栏与赤陶珊瑚强调",
    appearance: "dark",
    syntaxSuggestion: "one",
    colors: {
      background: "#262624",
      foreground: "#eeeeec",
      raised: "#30302e",
      control: "#393936",
      border: "#3f3e3a",
      accent: "#d97757",
      mutedForeground: "#a6a49d",
      ring: "#7d7b74",
      sidebar: "#1f1e1d",
      sidebarHover: "#2a2926",
      sidebarSelected: "#33322e",
      surface3: "#43423e",
      surface4: "#4d4c47",
      foregroundExtraMuted: "#83817a",
    },
  },
  {
    id: "preset-porcelain-sky",
    name: "Porcelain Sky",
    nameZh: "Porcelain Sky · 晴空白瓷",
    taglineEn: "Luminous porcelain light field, mist-blue chrome & sky accent",
    taglineZh: "晴空白瓷光场、雾蓝侧边栏与克制天蓝强调",
    appearance: "light",
    syntaxSuggestion: "github-light",
    colors: {
      background: "#f6f9fd",
      foreground: "#161f2e",
      raised: "#ffffff",
      control: "#ecf2fa",
      border: "#d7e2f1",
      accent: "#1c69db",
      mutedForeground: "#506078",
      ring: "#8291a6",
      sidebar: "#ebf2fb",
      sidebarHover: "#e1ebfa",
      sidebarSelected: "#d4e4fb",
      surface3: "#e2ecf9",
      surface4: "#d4e2f4",
      foregroundExtraMuted: "#5f6f86",
    },
  },
  {
    id: "preset-porcelain-obsidian",
    name: "Porcelain Obsidian",
    nameZh: "Porcelain Obsidian · 曜石深瓷",
    taglineEn: "Quiet obsidian porcelain, deep indigo chrome & ice-sky accent",
    taglineZh: "曜石深瓷画布、静谧靛黑侧栏与冰蓝天光强调",
    appearance: "dark",
    syntaxSuggestion: "github-dark",
    colors: {
      background: "#121823",
      foreground: "#e6edf8",
      raised: "#18202f",
      control: "#202a3d",
      border: "#29364b",
      accent: "#68a4ff",
      mutedForeground: "#8e9eb7",
      ring: "#667690",
      sidebar: "#0d121b",
      sidebarHover: "#151d2b",
      sidebarSelected: "#1d2c44",
      surface3: "#27344b",
      surface4: "#30405c",
      foregroundExtraMuted: "#6f809a",
    },
  },
];

export interface PaseoBuiltinThemeSpec {
  readonly id: string;
  readonly name: string;
  readonly nameZh: string;
  readonly appearance: ThemeAppearance;
  readonly colors: Pick<
    ThemePalette,
    "background" | "raised" | "control" | "border" | "foreground" | "mutedForeground" | "accent"
  >;
}

export const PASEO_BUILTIN_THEMES: readonly PaseoBuiltinThemeSpec[] = [
  {
    id: "auto",
    name: "System",
    nameZh: "跟随系统",
    appearance: "dark",
    colors: {
      background: "#181b1a",
      raised: "#1e2120",
      control: "#272a29",
      border: "#252b2a",
      foreground: "#fafafa",
      mutedForeground: "#a1a5a4",
      accent: "#20744a",
    },
  },
  {
    id: "light",
    name: "Light",
    nameZh: "原生浅色",
    appearance: "light",
    colors: {
      background: "#ffffff",
      raised: "#fafafa",
      control: "#f4f4f5",
      border: "#e4e4e7",
      foreground: "#1a1a1e",
      mutedForeground: "#71717a",
      accent: "#20744a",
    },
  },
  {
    id: "dark",
    name: "Dark",
    nameZh: "原生深色",
    appearance: "dark",
    colors: {
      background: "#181b1a",
      raised: "#1e2120",
      control: "#272a29",
      border: "#252b2a",
      foreground: "#fafafa",
      mutedForeground: "#a1a5a4",
      accent: "#20744a",
    },
  },
  {
    id: "zinc",
    name: "Zinc",
    nameZh: "Zinc 锌灰",
    appearance: "dark",
    colors: {
      background: "#18181b",
      raised: "#1f1f22",
      control: "#27272a",
      border: "#27272a",
      foreground: "#fafafa",
      mutedForeground: "#a1a1aa",
      accent: "#e4e4e7",
    },
  },
  {
    id: "midnight",
    name: "Midnight",
    nameZh: "Midnight 午夜蓝",
    appearance: "dark",
    colors: {
      background: "#161820",
      raised: "#1c1e27",
      control: "#252731",
      border: "#242636",
      foreground: "#fafafa",
      mutedForeground: "#9a9db0",
      accent: "#3b6fcf",
    },
  },
  {
    id: "claude",
    name: "Claude",
    nameZh: "Claude 暖炭",
    appearance: "dark",
    colors: {
      background: "#1f1f1e",
      raised: "#262523",
      control: "#2f2d2b",
      border: "#2c2a27",
      foreground: "#fafafa",
      mutedForeground: "#ada9a5",
      accent: "#d97757",
    },
  },
  {
    id: "ghostty",
    name: "Ghostty",
    nameZh: "Ghostty 终端",
    appearance: "dark",
    colors: {
      background: "#282c34",
      raised: "#2f333d",
      control: "#383c48",
      border: "#353a47",
      foreground: "#fafafa",
      mutedForeground: "#c8ccd8",
      accent: "#89b4fa",
    },
  },
  {
    id: "pureBlack",
    name: "Pure Black",
    nameZh: "Pure Black 纯黑",
    appearance: "dark",
    colors: {
      background: "#000000",
      raised: "#0a0a0a",
      control: "#111111",
      border: "#1c1c1c",
      foreground: "#fafafa",
      mutedForeground: "#a1a1aa",
      accent: "#20744a",
    },
  },
];

export const QUICK_ACCENT_SWATCHES: readonly string[] = [
  "#e85d04",
  "#d97757",
  "#b85635",
  "#dc2626",
  "#b4637a",
  "#8839ef",
  "#7287fd",
  "#1d6fef",
  "#1c69db",
  "#68a4ff",
  "#3774d6",
  "#0284c7",
  "#0d9488",
  "#20744a",
  "#6f8d24",
  "#d97706",
];
