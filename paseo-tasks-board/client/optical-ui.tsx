import type { PluginScreenProps } from "@getpaseo/plugin/client";
import type { PluginSvgIcon } from "@getpaseo/plugin/client";
import { Icon, ProviderIcon } from "@getpaseo/plugin/client/ui";
import { memo, useEffect, useRef, useState } from "react";
import { Platform, Text, View, type StyleProp, type TextStyle, type ViewProps, type ViewStyle } from "react-native";

type BoardColors = PluginScreenProps["theme"]["colors"];

export function webStyle(css: Record<string, string | number | undefined>): ViewStyle {
  if (Platform.OS !== "web") return {};
  return css as unknown as ViewStyle;
}

export function getOpticalCardStyle(
  colors: BoardColors,
  isDark: boolean,
  opts?: { radius?: number; active?: boolean; hovered?: boolean; focused?: boolean; lift?: boolean },
): ViewStyle {
  const radius = opts?.radius ?? 11;
  const active = Boolean(opts?.active);
  const hovered = Boolean(opts?.hovered);
  const focused = Boolean(opts?.focused);

  if (Platform.OS !== "web") {
    return {
      borderRadius: radius,
      backgroundColor: active ? colors.surface2 : colors.surface1,
      borderWidth: active || focused ? 1.5 : 1,
      borderColor: active ? colors.accent : focused || hovered ? colors.foregroundMuted : colors.border,
    };
  }

  const topSpec = isDark ? "rgba(255, 255, 255, 0.08)" : "rgba(255, 255, 255, 0.90)";
  const hairline = hovered || focused
    ? isDark ? "rgba(218, 230, 255, 0.175)" : "rgba(15, 23, 42, 0.16)"
    : isDark ? "rgba(218, 230, 255, 0.095)" : "rgba(15, 23, 42, 0.088)";

  let boxShadow: string;
  if (active) {
    boxShadow = isDark
      ? `0 4px 16px -4px rgba(96, 165, 250, 0.25), 0 0 0 1.25px rgba(96, 165, 250, 0.65), 0 0 0 3.5px rgba(96, 165, 250, 0.14), inset 0 1px 0 ${topSpec}`
      : `0 4px 14px -4px rgba(37, 99, 235, 0.18), 0 0 0 1.25px rgba(37, 99, 235, 0.54), 0 0 0 3.5px rgba(37, 99, 235, 0.10), inset 0 1px 0 ${topSpec}`;
  } else if (hovered) {
    const amb = isDark ? "0 8px 20px -6px rgba(0, 0, 0, 0.48)" : "0 7px 18px -8px rgba(15, 23, 42, 0.11)";
    boxShadow = `${amb}, 0 0 0 0.75px ${hairline}, inset 0 1px 0 ${topSpec}`;
  } else {
    const amb = isDark
      ? "0 1px 3px rgba(0, 0, 0, 0.24), 0 5px 14px -6px rgba(0, 0, 0, 0.34)"
      : "0 1px 2px rgba(15, 23, 42, 0.03), 0 4px 12px -6px rgba(15, 23, 42, 0.055)";
    boxShadow = `${amb}, 0 0 0 0.75px ${hairline}, inset 0 1px 0 ${topSpec}`;
  }

  return {
    borderRadius: radius,
    backgroundColor: colors.surface1,
    borderWidth: 0,
    ...webStyle({
      boxShadow,
      transform: hovered && opts?.lift ? "translateY(-1px)" : "translateY(0px)",
      transition: "box-shadow 170ms ease, transform 160ms ease, background-color 150ms ease",
      cursor: "pointer",
    }),
  };
}

export function getOpticalLaneStyle(colors: BoardColors, isDark: boolean): ViewStyle {
  if (Platform.OS !== "web") {
    return {
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface0,
    };
  }
  return {
    borderRadius: 13,
    backgroundColor: isDark ? "rgba(15, 18, 26, 0.55)" : "rgba(15, 23, 42, 0.028)",
    borderWidth: 1,
    borderColor: isDark ? "rgba(218, 230, 255, 0.075)" : "rgba(15, 23, 42, 0.068)",
    ...webStyle({
      boxShadow: isDark
        ? "inset 0 1px 4px rgba(0, 0, 0, 0.28)"
        : "inset 0 1px 3px rgba(15, 23, 42, 0.04)",
    }),
  };
}

export function getOpticalChipStyle(colors: BoardColors, isDark: boolean, active = false): ViewStyle {
  if (Platform.OS !== "web") {
    return {
      borderRadius: 8,
      borderWidth: 1,
      borderColor: active ? colors.accent : colors.border,
      backgroundColor: active ? colors.surface2 : colors.surface1,
    };
  }
  if (active) {
    return {
      borderRadius: 8,
      borderWidth: 0,
      backgroundColor: isDark ? "rgba(96, 165, 250, 0.14)" : "rgba(37, 99, 235, 0.095)",
      ...webStyle({
        boxShadow: isDark
          ? "inset 0 0 0 1px rgba(96, 165, 250, 0.36)"
          : "inset 0 0 0 1px rgba(37, 99, 235, 0.28)",
        cursor: "pointer",
        transition: "background-color 140ms ease, box-shadow 150ms ease",
      }),
    };
  }
  return {
    borderRadius: 8,
    borderWidth: 0,
    backgroundColor: colors.surface1,
    ...webStyle({
      boxShadow: isDark
        ? "0 1px 2px rgba(0,0,0,0.22), 0 0 0 0.75px rgba(218,230,255,0.085), inset 0 1px 0 rgba(255,255,255,0.06)"
        : "0 1px 2px rgba(15,23,42,0.04), 0 0 0 0.75px rgba(15,23,42,0.08), inset 0 1px 0 rgba(255,255,255,0.90)",
      cursor: "pointer",
      transition: "background-color 140ms ease, box-shadow 150ms ease",
    }),
  };
}

export function getOpticalKeycapStyle(colors: BoardColors, isDark: boolean): ViewStyle {
  if (Platform.OS !== "web") {
    return {
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: 5,
      backgroundColor: colors.surface2,
      borderWidth: 1,
      borderColor: colors.border,
    };
  }
  return {
    paddingHorizontal: 6.5,
    paddingVertical: 2,
    borderRadius: 5.5,
    backgroundColor: colors.surface1,
    borderWidth: 0,
    ...webStyle({
      boxShadow: isDark
        ? "0 1.5px 0 rgba(0, 0, 0, 0.65), 0 0 0 0.75px rgba(218, 230, 255, 0.16), inset 0 1px 0 rgba(255, 255, 255, 0.10)"
        : "0 1.5px 0 rgba(15, 23, 42, 0.16), 0 0 0 0.75px rgba(15, 23, 42, 0.13), inset 0 1px 0 rgba(255, 255, 255, 0.90)",
    }),
  };
}

/**
 * Lightweight zero-idle-power Odometer counter for lane task count badges.
 * Pure during render (no ref mutations during render); animates on value transitions via effect state.
 */
export const OdometerNumber = memo(function OdometerNumber({
  value,
  style,
}: {
  value: number;
  style?: StyleProp<TextStyle>;
}) {
  const text = String(value);
  const isWeb = Platform.OS === "web";
  const prevRef = useRef<number>(value);
  const [anim, setAnim] = useState<{
    prevText: string;
    token: string;
  } | null>(null);

  useEffect(() => {
    if (!isWeb) {
      prevRef.current = value;
      return;
    }
    const prev = prevRef.current;
    if (prev === value) return;
    prevRef.current = value;
    const dir = value >= prev ? "up" : "down";
    setAnim((cur) => ({
      prevText: String(prev),
      token: `${dir}-${cur?.token.endsWith("-a") ? "b" : "a"}`,
    }));
    const timer = setTimeout(() => {
      setAnim(null);
    }, 240);
    return () => clearTimeout(timer);
  }, [isWeb, value]);

  if (!isWeb) {
    return <Text style={style}>{text}</Text>;
  }

  const chars = [...text];
  const prevChars = anim ? [...anim.prevText] : null;
  const offsetDelta = prevChars ? chars.length - prevChars.length : 0;

  return (
    <View style={{ flexDirection: "row", alignItems: "center", overflow: "hidden" }}>
      {chars.map((ch, idx) => {
        const prevIdx = idx - offsetDelta;
        const prevCh = prevChars && prevIdx >= 0 && prevIdx < prevChars.length ? prevChars[prevIdx] : null;
        const flip = anim !== null && prevCh !== ch;
        const flipProps = (flip ? { dataSet: { ptbOdo: anim.token } } : {}) as Partial<ViewProps>;
        return (
          <View key={idx} {...flipProps} style={{ overflow: "hidden" }}>
            <Text style={style}>{ch}</Text>
          </View>
        );
      })}
    </View>
  );
});

const VENDOR_PATHS = {
  claude:
    "M4.709 15.955l4.72-2.647.08-.23-.08-.128H9.2l-.79-.048-2.698-.073-2.339-.097-2.266-.122-.571-.121L0 11.784l.055-.352.48-.321.686.06 1.52.103 2.278.158 1.652.097 2.449.255h.389l.055-.157-.134-.098-.103-.097-2.358-1.596-2.552-1.688-1.336-.972-.724-.491-.364-.462-.158-1.008.656-.722.881.06.225.061.893.686 1.908 1.476 2.491 1.833.365.304.145-.103.019-.073-.164-.274-1.355-2.446-1.446-2.49-.644-1.032-.17-.619a2.97 2.97 0 01-.104-.729L6.283.134 6.696 0l.996.134.42.364.62 1.414 1.002 2.229 1.555 3.03.456.898.243.832.091.255h.158V9.01l.128-1.706.237-2.095.23-2.695.08-.76.376-.91.747-.492.584.28.48.685-.067.444-.286 1.851-.559 2.903-.364 1.942h.212l.243-.242.985-1.306 1.652-2.064.73-.82.85-.904.547-.431h1.033l.76 1.129-.34 1.166-1.064 1.347-.881 1.142-1.264 1.7-.79 1.36.073.11.188-.02 2.856-.606 1.543-.28 1.841-.315.833.388.091.395-.328.807-1.969.486-2.309.462-3.439.813-.042.03.049.061 1.549.146.662.036h1.622l3.02.225.79.522.474.638-.079.485-1.215.62-1.64-.389-3.829-.91-1.312-.329h-.182v.11l1.093 1.068 2.006 1.81 2.509 2.33.127.578-.322.455-.34-.049-2.205-1.657-.851-.747-1.926-1.62h-.128v.17l.444.649 2.345 3.521.122 1.08-.17.353-.608.213-.668-.122-1.374-1.925-1.415-2.167-1.143-1.943-.14.08-.674 7.254-.316.37-.729.28-.607-.461-.322-.747.322-1.476.389-1.924.315-1.53.286-1.9.17-.632-.012-.042-.14.018-1.434 1.967-2.18 2.945-1.726 1.845-.414.164-.717-.37.067-.662.401-.589 2.388-3.036 1.44-1.882.93-1.086-.006-.158h-.055L4.132 18.56l-1.13.146-.487-.456.061-.746.231-.243 1.908-1.312-.006.006z",
  antigravity:
    "M21.751 22.607c1.34 1.005 3.35.335 1.508-1.508C17.73 15.74 18.904 1 12.037 1 5.17 1 6.342 15.74.815 21.1c-2.01 2.009.167 2.511 1.507 1.506 5.192-3.517 4.857-9.714 9.715-9.714 4.857 0 4.522 6.197 9.714 9.715z",
  codex:
    "M9.205 8.658v-2.26c0-.19.072-.333.238-.428l4.543-2.616c.619-.357 1.356-.523 2.117-.523 2.854 0 4.662 2.212 4.662 4.566 0 .167 0 .357-.024.547l-4.71-2.759a.797.797 0 00-.856 0l-5.97 3.473zm10.609 8.8V12.06c0-.333-.143-.57-.429-.737l-5.97-3.473 1.95-1.118a.433.433 0 01.476 0l4.543 2.617c1.309.76 2.189 2.378 2.189 3.948 0 1.808-1.07 3.473-2.76 4.163zM7.802 12.703l-1.95-1.142c-.167-.095-.239-.238-.239-.428V5.899c0-2.545 1.95-4.472 4.591-4.472 1 0 1.927.333 2.712.928L8.23 5.067c-.285.166-.428.404-.428.737v6.898zM12 15.128l-2.795-1.57v-3.33L12 8.658l2.795 1.57v3.33L12 15.128zm1.796 7.23c-1 0-1.927-.332-2.712-.927l4.686-2.712c.285-.166.428-.404.428-.737v-6.898l1.974 1.142c.167.095.238.238.238.428v5.233c0 2.545-1.974 4.472-4.614 4.472zm-5.637-5.303l-4.544-2.617c-1.308-.761-2.188-2.378-2.188-3.948A4.482 4.482 0 014.21 6.327v5.423c0 .333.143.571.428.738l5.947 3.449-1.95 1.118a.432.432 0 01-.476 0zm-.262 3.9c-2.688 0-4.662-2.021-4.662-4.519 0-.19.024-.38.047-.57l4.686 2.71c.286.167.571.167.856 0l5.97-3.448v2.26c0 .19-.07.333-.237.428l-4.543 2.616c-.619.357-1.356.523-2.117.523zm5.899 2.83a5.947 5.947 0 005.827-4.756C22.287 18.339 24 15.84 24 13.296c0-1.665-.713-3.282-1.998-4.448.119-.5.19-.999.19-1.498 0-3.401-2.759-5.947-5.946-5.947-.642 0-1.26.095-1.88.31A5.962 5.962 0 0010.205 0a5.947 5.947 0 00-5.827 4.757C1.713 5.447 0 7.945 0 10.49c0 1.666.713 3.283 1.998 4.448-.119.5-.19 1-.19 1.499 0 3.401 2.759 5.946 5.946 5.946.642 0 1.26-.095 1.88-.309a5.96 5.96 0 004.162 1.713z",
} as const;

const svgCache = new Map<string, PluginSvgIcon>();

function getVendorIcon(kind: keyof typeof VENDOR_PATHS, fillHex: string): PluginSvgIcon {
  const k = `${kind}:${fillHex}`;
  const hit = svgCache.get(k);
  if (hit) return hit;
  const icon: PluginSvgIcon = {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none"><path fill="${fillHex}" fill-rule="evenodd" d="${VENDOR_PATHS[kind]}"/></svg>`,
  };
  svgCache.set(k, icon);
  return icon;
}

export function VendorMicroBadge({
  provider,
  isDark,
}: {
  provider: string;
  isDark: boolean;
}) {
  const p = provider.toLowerCase();
  const kind: keyof typeof VENDOR_PATHS | null =
    p.includes("antigravity") || p === "agy"
      ? "antigravity"
      : p.includes("claude") || p.includes("anthropic")
        ? "claude"
        : p.includes("codex") || p.includes("openai")
          ? "codex"
          : null;
  if (!kind) {
    const trimmed = provider.trim();
    if (!trimmed || typeof ProviderIcon !== "function") return null;
    return (
      <View
        style={{
          width: 15,
          height: 15,
          borderRadius: 4,
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
        }}
      >
        <ProviderIcon provider={trimmed} size={11} />
      </View>
    );
  }

  const fill =
    kind === "antigravity"
      ? isDark ? "#60A5FA" : "#2563EB"
      : kind === "claude"
        ? isDark ? "#EE875B" : "#DC6B42"
        : isDark ? "#34D399" : "#0E9F6E";
  const bg =
    kind === "antigravity"
      ? isDark ? "rgba(96,165,250,0.14)" : "rgba(37,99,235,0.09)"
      : kind === "claude"
        ? isDark ? "rgba(238,135,91,0.14)" : "rgba(220,107,66,0.11)"
        : isDark ? "rgba(52,211,153,0.14)" : "rgba(14,159,110,0.10)";
  const bd =
    kind === "antigravity"
      ? isDark ? "rgba(96,165,250,0.32)" : "rgba(37,99,235,0.24)"
      : kind === "claude"
        ? isDark ? "rgba(238,135,91,0.30)" : "rgba(220,107,66,0.26)"
        : isDark ? "rgba(52,211,153,0.30)" : "rgba(14,159,110,0.24)";

  return (
    <View
      style={[
        {
          width: 15,
          height: 15,
          borderRadius: 4,
          backgroundColor: bg,
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
        },
        Platform.OS === "web"
          ? webStyle({ boxShadow: `inset 0 0 0 0.75px ${bd}` })
          : { borderWidth: 0.75, borderColor: bd },
      ]}
    >
      <Icon icon={getVendorIcon(kind, fill)} size={9.5} color={fill} />
    </View>
  );
}

// OKLCH perceptual chroma-balanced provider pill colors (scaled against Claude's terracotta C ≈ 0.131).
const PILL_REFERENCE_CHROMA = 0.131;

const PROVIDER_BRAND_HEX: Readonly<Record<string, string | null>> = {
  claude: "#D97757",
  anthropic: "#D97757",
  codex: "#3B82F6",
  openai: "#3B82F6",
  gemini: "#4285F4",
  antigravity: "#4285F4",
  agy: "#4285F4",
  pi: "#8B5CF6",
  fx: "#F97316",
  goose: "#0EA5E9",
  hermes: "#10B981",
  hoplite: "#EAB308",
  muse: "#EC4899",
  deepseek: "#4F46E5",
  minimax: "#E11D48",
  kiro: "#7C3AED",
  opencode: null,
  cursor: null,
  copilot: null,
  ollama: null,
};

function parseHexRgb(hex: string): [number, number, number] | null {
  const trimmed = hex.trim();
  const hex6or8 = /^#?([0-9a-f]{6})(?:[0-9a-f]{2})?$/i.exec(trimmed)?.[1];
  if (hex6or8) {
    return [
      Number.parseInt(hex6or8.slice(0, 2), 16),
      Number.parseInt(hex6or8.slice(2, 4), 16),
      Number.parseInt(hex6or8.slice(4, 6), 16),
    ];
  }
  const hex3 = /^#?([0-9a-f]{3})$/i.exec(trimmed)?.[1];
  if (hex3) {
    return [
      Number.parseInt(hex3[0] + hex3[0], 16),
      Number.parseInt(hex3[1] + hex3[1], 16),
      Number.parseInt(hex3[2] + hex3[2], 16),
    ];
  }
  return null;
}

export function parseColorRgb(color: string): [number, number, number] | null {
  const hexRgb = parseHexRgb(color);
  if (hexRgb) return hexRgb;
  const match = color
    .trim()
    .match(/^rgba?\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)/i);
  if (!match) return null;
  const r = Number(match[1]);
  const g = Number(match[2]);
  const b = Number(match[3]);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null;
  return [
    Math.max(0, Math.min(255, Math.round(r))),
    Math.max(0, Math.min(255, Math.round(g))),
    Math.max(0, Math.min(255, Math.round(b))),
  ];
}

export function isDarkSurface(color: string): boolean {
  const rgb = parseColorRgb(color);
  if (!rgb) return false;
  return (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255 < 0.45;
}

export function withAlphaColor(color: string, alpha: number): string {
  const a = Math.max(0, Math.min(1, alpha));
  const rgb = parseColorRgb(color);
  if (rgb) {
    return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${Number(a.toFixed(3))})`;
  }
  if (Platform.OS === "web") {
    return `color-mix(in srgb, ${color} ${Math.round(a * 100)}%, transparent)`;
  }
  return color;
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, "0");
  return `#${clamp(r)}${clamp(g)}${clamp(b)}`;
}

export function mixColor(a: string, b: string, ratio: number): string {
  const ra = parseColorRgb(a);
  const rb = parseColorRgb(b);
  if (!ra || !rb) return a;
  const k = Math.max(0, Math.min(1, ratio));
  return rgbToHex(
    ra[0] + (rb[0] - ra[0]) * k,
    ra[1] + (rb[1] - ra[1]) * k,
    ra[2] + (rb[2] - ra[2]) * k,
  );
}

function mixHex(a: string, b: string, ratio: number): string {
  return mixColor(a, b, ratio);
}

function relativeLuminance(hex: string): number | null {
  const rgb = parseHexRgb(hex);
  if (!rgb) return null;
  const lin = (v: number) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);
}

function contrastRatioHex(fg: string, bg: string): number {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  if (l1 === null || l2 === null) return 7;
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

export function oklchChroma(hex: string): number {
  const rgb = parseHexRgb(hex);
  if (!rgb) return 0;
  const lin = (v: number) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const r = lin(rgb[0]);
  const g = lin(rgb[1]);
  const b = lin(rgb[2]);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return Math.hypot(
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  );
}

export function getOklchProviderPillColors(
  provider: string,
  colors: BoardColors,
  isDark: boolean,
): { readonly bg: string; readonly fg: string; readonly muted: string } {
  const lower = provider.trim().toLowerCase();
  let brandHex: string | null = null;
  for (const [key, hex] of Object.entries(PROVIDER_BRAND_HEX)) {
    const matched =
      key.length <= 3
        ? lower === key ||
          lower.startsWith(`${key}-`) ||
          lower.startsWith(`${key}_`) ||
          lower.endsWith(`-${key}`) ||
          lower.endsWith(`_${key}`)
        : lower === key || lower.includes(key);
    if (matched) {
      brandHex = hex;
      break;
    }
  }
  if (!brandHex || !parseHexRgb(colors.surface1) || !parseHexRgb(colors.foreground)) {
    return { bg: colors.surface2, fg: colors.foreground, muted: colors.foregroundMuted };
  }
  const chroma = oklchChroma(brandHex);
  const scale = chroma > PILL_REFERENCE_CHROMA ? PILL_REFERENCE_CHROMA / chroma : 1;
  const bg = mixHex(colors.surface1, brandHex, (isDark ? 0.2 : 0.12) * scale);
  let toward = 0.35;
  let fg = mixHex(brandHex, colors.foreground, toward);
  while (contrastRatioHex(fg, bg) < 4.5 && toward < 1) {
    toward = Math.min(1, toward + 0.08);
    fg = mixHex(brandHex, colors.foreground, toward);
  }
  return { bg, fg, muted: mixHex(fg, colors.foregroundMuted, 0.45) };
}
