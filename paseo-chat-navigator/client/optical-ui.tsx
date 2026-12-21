import type { PluginTheme } from "@getpaseo/plugin";
import type { PluginSvgIcon } from "@getpaseo/plugin/client";
import { Icon, ProviderIcon } from "@getpaseo/plugin/client/ui";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Animated, Platform, Pressable, Text, View, type ViewProps, type ViewStyle } from "react-native";
import { ensureNavigatorMotionStyles } from "./web";

const PCN_SEG_THUMB_PROPS = (
  Platform.OS === "web" ? { dataSet: { pcnSegThumb: "1" } } : {}
) as Partial<ViewProps>;

function parseLum(color: string | undefined): number | null {
  if (!color) return null;
  const s = color.trim().toLowerCase();
  let r: number | null = null;
  let g: number | null = null;
  let b: number | null = null;
  if (s.startsWith("#")) {
    const h = s.slice(1);
    if (h.length === 3 || h.length === 4) {
      r = parseInt(h[0]! + h[0]!, 16);
      g = parseInt(h[1]! + h[1]!, 16);
      b = parseInt(h[2]! + h[2]!, 16);
    } else if (h.length >= 6) {
      r = parseInt(h.slice(0, 2), 16);
      g = parseInt(h.slice(2, 4), 16);
      b = parseInt(h.slice(4, 6), 16);
    }
  } else {
    const m = s.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/);
    if (m) {
      r = Number(m[1]);
      g = Number(m[2]);
      b = Number(m[3]);
    }
  }
  if (r === null || g === null || b === null || Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) {
    return null;
  }
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

export function isDarkHostTheme(theme: PluginTheme): boolean {
  const s0 = parseLum(theme.colors.surface0);
  if (s0 !== null) return s0 < 0.48;
  const s1 = parseLum(theme.colors.surface1);
  if (s1 !== null) return s1 < 0.48;
  const fg = parseLum(theme.colors.foreground);
  return fg !== null ? fg > 0.52 : false;
}

export function webStyle(css: Record<string, string | number | undefined>): ViewStyle {
  if (Platform.OS !== "web") return {};
  return css as unknown as ViewStyle;
}

export function getOpticalCardStyle(
  theme: PluginTheme,
  opts?: { radius?: number; active?: boolean; borderColor?: string },
): ViewStyle {
  const dark = isDarkHostTheme(theme);
  const radius = opts?.radius ?? 11;
  const active = Boolean(opts?.active);
  if (Platform.OS !== "web") {
    return {
      borderRadius: radius,
      backgroundColor: theme.colors.surface1,
      borderWidth: active ? 1.5 : 1,
      borderColor: active ? theme.colors.accent : (opts?.borderColor ?? theme.colors.border),
    };
  }
  const topSpec = dark ? "rgba(255, 255, 255, 0.08)" : "rgba(255, 255, 255, 0.90)";
  const hairline = opts?.borderColor ?? (dark ? "rgba(218, 230, 255, 0.095)" : "rgba(15, 23, 42, 0.09)");
  const boxShadow = active
    ? dark
      ? `0 4px 16px -4px rgba(96, 165, 250, 0.24), 0 0 0 1.25px rgba(96, 165, 250, 0.62), 0 0 0 3px rgba(96, 165, 250, 0.13), inset 0 1px 0 ${topSpec}`
      : `0 4px 14px -4px rgba(37, 99, 235, 0.16), 0 0 0 1.25px rgba(37, 99, 235, 0.52), 0 0 0 3px rgba(37, 99, 235, 0.09), inset 0 1px 0 ${topSpec}`
    : dark
      ? `0 1px 3px rgba(0, 0, 0, 0.25), 0 5px 14px -6px rgba(0, 0, 0, 0.35), 0 0 0 0.75px ${hairline}, inset 0 1px 0 ${topSpec}`
      : `0 1px 2px rgba(15, 23, 42, 0.03), 0 5px 14px -6px rgba(15, 23, 42, 0.055), 0 0 0 0.75px ${hairline}, inset 0 1px 0 ${topSpec}`;

  return {
    borderRadius: radius,
    backgroundColor: theme.colors.surface1,
    borderWidth: 0,
    ...webStyle({
      boxShadow,
      transition: "box-shadow 180ms ease, background-color 160ms ease",
    }),
  };
}

export function getOpticalPillShadow(theme: PluginTheme): ViewStyle {
  const dark = isDarkHostTheme(theme);
  return webStyle({
    boxShadow: dark
      ? "0 2px 6px rgba(0, 0, 0, 0.34), 0 0 0 0.5px rgba(255, 255, 255, 0.09), inset 0 1px 0 rgba(255, 255, 255, 0.11)"
      : "0 1px 2.5px rgba(15, 23, 42, 0.085), 0 0 0 0.5px rgba(15, 23, 42, 0.07), inset 0 1px 0 rgba(255, 255, 255, 0.92)",
  });
}

export function getOpticalWellStyle(theme: PluginTheme): ViewStyle {
  const dark = isDarkHostTheme(theme);
  return webStyle({
    boxShadow: dark
      ? "inset 0 1px 3px rgba(0, 0, 0, 0.32)"
      : "inset 0 1px 2.5px rgba(15, 23, 42, 0.05)",
  });
}

/**
 * Strip noisy inline Markdown markers (**bold**, `code`, ### heading) for cleaner outline card previews.
 */
export function stripPreviewMarkdown(text: string): string {
  return text
    .replace(/#{1,6}\s+/g, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/`([^`]+)`/g, "$1");
}

const VENDOR_PATHS = {
  claude:
    "M4.709 15.955l4.72-2.647.08-.23-.08-.128H9.2l-.79-.048-2.698-.073-2.339-.097-2.266-.122-.571-.121L0 11.784l.055-.352.48-.321.686.06 1.52.103 2.278.158 1.652.097 2.449.255h.389l.055-.157-.134-.098-.103-.097-2.358-1.596-2.552-1.688-1.336-.972-.724-.491-.364-.462-.158-1.008.656-.722.881.06.225.061.893.686 1.908 1.476 2.491 1.833.365.304.145-.103.019-.073-.164-.274-1.355-2.446-1.446-2.49-.644-1.032-.17-.619a2.97 2.97 0 01-.104-.729L6.283.134 6.696 0l.996.134.42.364.62 1.414 1.002 2.229 1.555 3.03.456.898.243.832.091.255h.158V9.01l.128-1.706.237-2.095.23-2.695.08-.76.376-.91.747-.492.584.28.48.685-.067.444-.286 1.851-.559 2.903-.364 1.942h.212l.243-.242.985-1.306 1.652-2.064.73-.82.85-.904.547-.431h1.033l.76 1.129-.34 1.166-1.064 1.347-.881 1.142-1.264 1.7-.79 1.36.073.11.188-.02 2.856-.606 1.543-.28 1.841-.315.833.388.091.395-.328.807-1.969.486-2.309.462-3.439.813-.042.03.049.061 1.549.146.662.036h1.622l3.02.225.79.522.474.638-.079.485-1.215.62-1.64-.389-3.829-.91-1.312-.329h-.182v.11l1.093 1.068 2.006 1.81 2.509 2.33.127.578-.322.455-.34-.049-2.205-1.657-.851-.747-1.926-1.62h-.128v.17l.444.649 2.345 3.521.122 1.08-.17.353-.608.213-.668-.122-1.374-1.925-1.415-2.167-1.143-1.943-.14.08-.674 7.254-.316.37-.729.28-.607-.461-.322-.747.322-1.476.389-1.924.315-1.53.286-1.9.17-.632-.012-.042-.14.018-1.434 1.967-2.18 2.945-1.726 1.845-.414.164-.717-.37.067-.662.401-.589 2.388-3.036 1.44-1.882.93-1.086-.006-.158h-.055L4.132 18.56l-1.13.146-.487-.456.061-.746.231-.243 1.908-1.312-.006.006z",
  antigravity:
    "M21.751 22.607c1.34 1.005 3.35.335 1.508-1.508C17.73 15.74 18.904 1 12.037 1 5.17 1 6.342 15.74.815 21.1c-2.01 2.009.167 2.511 1.507 1.506 5.192-3.517 4.857-9.714 9.715-9.714 4.857 0 4.522 6.197 9.714 9.715z",
  codex:
    "M9.205 8.658v-2.26c0-.19.072-.333.238-.428l4.543-2.616c.619-.357 1.356-.523 2.117-.523 2.854 0 4.662 2.212 4.662 4.566 0 .167 0 .357-.024.547l-4.71-2.759a.797.797 0 00-.856 0l-5.97 3.473zm10.609 8.8V12.06c0-.333-.143-.57-.429-.737l-5.97-3.473 1.95-1.118a.433.433 0 01.476 0l4.543 2.617c1.309.76 2.189 2.378 2.189 3.948 0 1.808-1.07 3.473-2.76 4.163zM7.802 12.703l-1.95-1.142c-.167-.095-.239-.238-.239-.428V5.899c0-2.545 1.95-4.472 4.591-4.472 1 0 1.927.333 2.712.928L8.23 5.067c-.285.166-.428.404-.428.737v6.898zM12 15.128l-2.795-1.57v-3.33L12 8.658l2.795 1.57v3.33L12 15.128zm1.796 7.23c-1 0-1.927-.332-2.712-.927l4.686-2.712c.285-.166.428-.404.428-.737v-6.898l1.974 1.142c.167.095.238.238.238.428v5.233c0 2.545-1.974 4.472-4.614 4.472zm-5.637-5.303l-4.544-2.617c-1.308-.761-2.188-2.378-2.188-3.948A4.482 4.482 0 014.21 6.327v5.423c0 .333.143.571.428.738l5.947 3.449-1.95 1.118a.432.432 0 01-.476 0zm-.262 3.9c-2.688 0-4.662-2.021-4.662-4.519 0-.19.024-.38.047-.57l4.686 2.71c.286.167.571.167.856 0l5.97-3.448v2.26c0 .19-.07.333-.237.428l-4.543 2.616c-.619.357-1.356.523-2.117.523zm5.899 2.83a5.947 5.947 0 005.827-4.756C22.287 18.339 24 15.84 24 13.296c0-1.665-.713-3.282-1.998-4.448.119-.5.19-.999.19-1.498 0-3.401-2.759-5.947-5.946-5.947-.642 0-1.26.095-1.88.31A5.962 5.962 0 0010.205 0a5.947 5.947 0 00-5.827 4.757C1.713 5.447 0 7.945 0 10.49c0 1.666.713 3.283 1.998 4.448-.119.5-.19 1-.19 1.499 0 3.401 2.759 5.946 5.946 5.946.642 0 1.26-.095 1.88-.309a5.96 5.96 0 004.162 1.713z",
} as const;

const svgCache = new Map<string, PluginSvgIcon>();

export function clearVendorIconCache(): void {
  svgCache.clear();
}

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
  hostId,
  theme,
}: {
  provider: "paseo" | "claude" | "codex" | "antigravity" | string;
  hostId?: string;
  theme: PluginTheme;
}) {
  const dark = isDarkHostTheme(theme);
  const p = provider.trim().toLowerCase();
  if (p === "claude" || p === "codex" || p === "antigravity") {
    const fill =
      p === "antigravity"
        ? dark ? "#60A5FA" : "#2563EB"
        : p === "claude"
          ? dark ? "#EE875B" : "#DC6B42"
          : dark ? "#34D399" : "#0E9F6E";
    const bg =
      p === "antigravity"
        ? dark ? "rgba(96,165,250,0.14)" : "rgba(37,99,235,0.09)"
        : p === "claude"
          ? dark ? "rgba(238,135,91,0.14)" : "rgba(220,107,66,0.11)"
          : dark ? "rgba(52,211,153,0.14)" : "rgba(14,159,110,0.10)";
    const bd =
      p === "antigravity"
        ? dark ? "rgba(96,165,250,0.32)" : "rgba(37,99,235,0.25)"
        : p === "claude"
          ? dark ? "rgba(238,135,91,0.32)" : "rgba(220,107,66,0.28)"
          : dark ? "rgba(52,211,153,0.30)" : "rgba(14,159,110,0.26)";
    return (
      <View
        style={[
          {
            width: 16,
            height: 16,
            borderRadius: 4.5,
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
        <Icon icon={getVendorIcon(p, fill)} size={10.5} color={fill} />
      </View>
    );
  }
  const useHostProviderIcon = Boolean(p && p !== "paseo" && typeof ProviderIcon === "function");
  return (
    <View
      style={{
        width: 16,
        height: 16,
        borderRadius: 4.5,
        backgroundColor: theme.colors.surface2,
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
      }}
    >
      {useHostProviderIcon ? (
        <ProviderIcon
          provider={p}
          {...(hostId ? { hostId } : {})}
          size={11}
          color={theme.colors.foregroundMuted}
        />
      ) : (
        <Icon name="Terminal" size={10} color={theme.colors.foregroundMuted} />
      )}
    </View>
  );
}

export interface FluidSegmentOption<T extends string> {
  value: T;
  label: string;
  icon?: string;
}

export function FluidSegmentedControl<T extends string>({
  options,
  value,
  onChange,
  theme,
  fullWidth = false,
  size = "sm",
}: {
  options: readonly FluidSegmentOption<T>[];
  value: T;
  onChange: (next: T) => void;
  theme: PluginTheme;
  fullWidth?: boolean;
  size?: "sm" | "md";
}) {
  const dark = isDarkHostTheme(theme);
  const isWeb = Platform.OS === "web";
  const layoutsRef = useRef<Record<string, { x: number; width: number }>>({});
  const hasInitRef = useRef(false);
  const prevValueRef = useRef<T>(value);
  const animRef = useRef<Animated.CompositeAnimation | null>(null);
  const thumbX = useRef(new Animated.Value(0)).current;
  const thumbW = useRef(new Animated.Value(0)).current;
  const [thumbReady, setThumbReady] = useState(false);
  const [webThumbRect, setWebThumbRect] = useState<{ x: number; width: number } | null>(null);
  const [webAnimate, setWebAnimate] = useState(false);
  const [pulseSlot, setPulseSlot] = useState<"" | "a" | "b">("");

  useEffect(() => {
    if (isWeb) ensureNavigatorMotionStyles();
  }, [isWeb]);

  const syncThumb = useCallback(
    (targetVal: T, immediate: boolean, valueChanged = false) => {
      const rect = layoutsRef.current[targetVal];
      if (!rect || rect.width <= 0) return;

      if (isWeb) {
        const shouldAnimate = !immediate && hasInitRef.current;
        hasInitRef.current = true;
        setWebAnimate(shouldAnimate);
        setWebThumbRect((prev) =>
          prev && Math.abs(prev.x - rect.x) <= 0.5 && Math.abs(prev.width - rect.width) <= 0.5
            ? prev
            : { x: rect.x, width: rect.width },
        );
        setThumbReady(true);
        if (shouldAnimate && valueChanged) {
          setPulseSlot((prev) => (prev === "a" ? "b" : "a"));
        }
        return;
      }

      animRef.current?.stop();
      if (immediate || !hasInitRef.current) {
        thumbX.setValue(rect.x);
        thumbW.setValue(rect.width);
        hasInitRef.current = true;
        setThumbReady(true);
        return;
      }
      const nextAnim = Animated.parallel([
        Animated.spring(thumbX, {
          toValue: rect.x,
          tension: 290,
          friction: 27,
          useNativeDriver: false,
        }),
        Animated.spring(thumbW, {
          toValue: rect.width,
          tension: 290,
          friction: 27,
          useNativeDriver: false,
        }),
      ]);
      animRef.current = nextAnim;
      nextAnim.start(() => {
        if (animRef.current === nextAnim) animRef.current = null;
      });
    },
    [isWeb, thumbX, thumbW],
  );

  useEffect(() => {
    const changed = prevValueRef.current !== value;
    prevValueRef.current = value;
    syncThumb(value, false, changed);
  }, [value, syncThumb]);

  useEffect(() => {
    return () => {
      animRef.current?.stop();
    };
  }, []);

  const pillShadow = useMemo(() => getOpticalPillShadow(theme), [theme]);
  const pad = 2.5;
  const thumbBg = dark ? theme.colors.surface1 : theme.colors.surface0;
  const pulseProps = (
    isWeb && pulseSlot ? { dataSet: { pcnSegPulse: pulseSlot } } : {}
  ) as Partial<ViewProps>;

  return (
    <View
      style={[
        {
          flexDirection: "row",
          alignItems: "center",
          borderRadius: 9.5,
          backgroundColor: theme.colors.surface2,
          padding: pad,
          gap: 2,
          position: "relative",
          ...(fullWidth ? { width: "100%" as const } : {}),
        },
        Platform.OS === "web"
          ? webStyle({
              boxShadow: dark
                ? "inset 0 1px 2px rgba(0,0,0,0.30)"
                : "inset 0 1px 2px rgba(15,23,42,0.06)",
            })
          : { borderWidth: 1, borderColor: theme.colors.border },
      ]}
    >
      {thumbReady ? (
        isWeb && webThumbRect ? (
          <View
            pointerEvents="none"
            {...PCN_SEG_THUMB_PROPS}
            style={[
              {
                position: "absolute",
                top: pad,
                bottom: pad,
                left: 0,
                width: webThumbRect.width,
              },
              webStyle({
                transform: `translate3d(${webThumbRect.x}px, 0, 0)`,
                transition: webAnimate
                  ? "transform 240ms cubic-bezier(0.22, 1.12, 0.36, 1), width 240ms cubic-bezier(0.22, 1.12, 0.36, 1)"
                  : "none",
              }),
            ]}
          >
            <View
              {...pulseProps}
              style={[
                {
                  position: "absolute",
                  top: 0,
                  right: 0,
                  bottom: 0,
                  left: 0,
                  borderRadius: 7,
                  backgroundColor: thumbBg,
                },
                pillShadow,
              ]}
            />
          </View>
        ) : (
          <Animated.View
            pointerEvents="none"
            style={[
              {
                position: "absolute",
                top: pad,
                bottom: pad,
                left: 0,
                borderRadius: 7,
                backgroundColor: thumbBg,
                width: thumbW,
                transform: [{ translateX: thumbX }],
              },
              pillShadow,
            ]}
          />
        )
      ) : null}

      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <Pressable
            key={opt.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(opt.value)}
            onLayout={(e) => {
              const { x, width } = e.nativeEvent.layout;
              const prev = layoutsRef.current[opt.value];
              if (!prev || Math.abs(prev.x - x) > 0.5 || Math.abs(prev.width - width) > 0.5) {
                layoutsRef.current[opt.value] = { x, width };
                if (opt.value === value) syncThumb(value, !hasInitRef.current);
              }
            }}
            style={[
              {
                ...(fullWidth ? { flex: 1 } : {}),
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "center",
                gap: 5.5,
                paddingHorizontal: size === "md" ? 12 : 10,
                paddingVertical: size === "md" ? 6 : 5,
                borderRadius: 7,
                zIndex: 1,
                backgroundColor: !thumbReady && active ? thumbBg : "transparent",
              },
              webStyle({ cursor: "pointer" }),
            ]}
          >
            {opt.icon ? (
              <Icon
                name={opt.icon}
                size={12.5}
                color={active ? theme.colors.accent : theme.colors.foregroundMuted}
              />
            ) : null}
            <Text
              numberOfLines={1}
              style={{
                fontSize: 12,
                fontWeight: active ? "600" : "500",
                color: active ? theme.colors.foreground : theme.colors.foregroundMuted,
              }}
            >
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
