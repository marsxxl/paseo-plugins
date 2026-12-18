import type { PluginTheme } from "@getpaseo/plugin";
import { Icon } from "@getpaseo/plugin/client/ui";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Animated, Platform, Pressable, Text, View, type ViewProps, type ViewStyle } from "react-native";
import { withAlpha } from "../shared/color-math";
import { ensureStudioMotionStyles } from "./web";

const WEB_SEG_THUMB_PROPS = (
  Platform.OS === "web" ? { dataSet: { tsSegThumb: "1" } } : {}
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
  opts?: { radius?: number; active?: boolean; hovered?: boolean; borderColor?: string; lift?: boolean },
): ViewStyle {
  const dark = isDarkHostTheme(theme);
  const radius = opts?.radius ?? 12;
  const active = Boolean(opts?.active);
  const hovered = Boolean(opts?.hovered);
  if (Platform.OS !== "web") {
    return {
      borderRadius: radius,
      backgroundColor: theme.colors.surface1,
      borderWidth: active ? 1.5 : 1,
      borderColor: active ? theme.colors.accent : (opts?.borderColor ?? theme.colors.border),
    };
  }
  const topSpec = dark ? "rgba(255, 255, 255, 0.08)" : "rgba(255, 255, 255, 0.90)";
  const hairline =
    opts?.borderColor ??
    (hovered
      ? dark ? "rgba(218, 230, 255, 0.17)" : "rgba(15, 23, 42, 0.155)"
      : dark ? "rgba(218, 230, 255, 0.095)" : "rgba(15, 23, 42, 0.088)");

  let boxShadow: string;
  if (active) {
    const halo = withAlpha(theme.colors.accent, dark ? 0.16 : 0.11);
    const ring = withAlpha(theme.colors.accent, dark ? 0.68 : 0.56);
    const glow = withAlpha(theme.colors.accent, dark ? 0.28 : 0.18);
    boxShadow = `0 4px 16px -4px ${glow}, 0 0 0 1.25px ${ring}, 0 0 0 3.5px ${halo}, inset 0 1px 0 ${topSpec}`;
  } else if (hovered) {
    const amb = dark
      ? "0 8px 22px -6px rgba(0, 0, 0, 0.50)"
      : "0 8px 20px -8px rgba(15, 23, 42, 0.11)";
    boxShadow = `${amb}, 0 0 0 0.75px ${hairline}, inset 0 1px 0 ${topSpec}`;
  } else {
    const amb = dark
      ? "0 1px 3px rgba(0, 0, 0, 0.25), 0 6px 16px -6px rgba(0, 0, 0, 0.35)"
      : "0 1px 2px rgba(15, 23, 42, 0.03), 0 5px 14px -6px rgba(15, 23, 42, 0.058)";
    boxShadow = `${amb}, 0 0 0 0.75px ${hairline}, inset 0 1px 0 ${topSpec}`;
  }

  return {
    borderRadius: radius,
    backgroundColor: theme.colors.surface1,
    borderWidth: 0,
    ...webStyle({
      boxShadow,
      transform: hovered && opts?.lift ? "translateY(-2px)" : "translateY(0px)",
      transition: "box-shadow 180ms ease, transform 180ms cubic-bezier(.22,1,.36,1)",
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

export function getOpticalButtonShadow(theme: PluginTheme, primary = false): ViewStyle {
  if (Platform.OS !== "web") return {};
  if (primary) {
    return webStyle({
      boxShadow: `0 1.5px 3px ${withAlpha(theme.colors.accent, 0.30)}, inset 0 1px 0 rgba(255, 255, 255, 0.24)`,
      cursor: "pointer",
      transition: "opacity 130ms ease, transform 120ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 140ms ease",
    });
  }
  return webStyle({
    ...((getOpticalPillShadow(theme) as unknown as Record<string, string>) ?? {}),
    cursor: "pointer",
    transition: "opacity 130ms ease, transform 120ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 140ms ease",
  });
}

const ECLIPSE_RAY_ANGLES = [0, 45, 90, 135, 180, 225, 270, 315] as const;

/**
 * Pure geometric Sun/Moon Eclipse toggle (inspired by dinggao.design motion-theme-sun-moon).
 * Zero rAF, zero WebGL, pure GPU CSS transform/opacity transitions on click; 100% RN cross-platform.
 */
export function EclipseThemeButton({
  isDark,
  theme,
  accessibilityLabel,
  onPress,
}: {
  isDark: boolean;
  theme: PluginTheme;
  accessibilityLabel: string;
  onPress: () => void;
}) {
  const hostDark = isDarkHostTheme(theme);
  const bg = theme.colors.surface1;
  const fg = isDark ? theme.colors.accent : hostDark ? "#F59E0B" : "#1E293B";
  const tactileProps = (
    Platform.OS === "web" ? { dataSet: { tsTactile: "1" } } : {}
  ) as Partial<ViewProps>;

  useEffect(() => {
    if (Platform.OS === "web") ensureStudioMotionStyles();
  }, []);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      {...tactileProps}
      style={[
        {
          width: 30,
          height: 30,
          borderRadius: 999,
          backgroundColor: bg,
          alignItems: "center",
          justifyContent: "center",
          borderWidth: Platform.OS === "web" ? 0 : 1,
          borderColor: theme.colors.border,
          overflow: "hidden",
        },
        getOpticalButtonShadow(theme, false),
      ]}
    >
      <View
        pointerEvents="none"
        style={{
          width: 18,
          height: 18,
          alignItems: "center",
          justifyContent: "center",
          position: "relative",
        }}
      >
        {/* 8 radial sun rays retracting cleanly on eclipse */}
        <View
          style={[
            {
              position: "absolute",
              width: 18,
              height: 18,
              alignItems: "center",
              justifyContent: "center",
              opacity: isDark ? 0 : 1,
              transform: [{ rotate: isDark ? "45deg" : "0deg" }, { scale: isDark ? 0.35 : 1 }],
            },
            webStyle({
              transition:
                "transform 270ms cubic-bezier(0.22, 1.12, 0.36, 1), opacity 180ms ease",
            }),
          ]}
        >
          {ECLIPSE_RAY_ANGLES.map((deg) => (
            <View
              key={deg}
              style={{
                position: "absolute",
                width: 1.5,
                height: 2.6,
                borderRadius: 1,
                backgroundColor: fg,
                transform: [{ rotate: `${deg}deg` }, { translateY: -6.8 }],
              }}
            />
          ))}
        </View>

        {/* Core sun/moon disc */}
        <View
          style={[
            {
              width: 9,
              height: 9,
              borderRadius: 99,
              backgroundColor: fg,
              transform: [{ scale: isDark ? 1.24 : 1 }],
            },
            webStyle({
              transition:
                "transform 280ms cubic-bezier(0.22, 1.12, 0.36, 1), background-color 220ms ease",
            }),
          ]}
        />

        {/* Sliding eclipse shadow mask carving the crescent */}
        <View
          style={[
            {
              position: "absolute",
              width: 9,
              height: 9,
              borderRadius: 99,
              backgroundColor: bg,
              transform: [
                { translateX: isDark ? 3.4 : 11 },
                { translateY: isDark ? -2.8 : -11 },
                { scale: isDark ? 1 : 0.45 },
              ],
            },
            webStyle({
              transition: "transform 280ms cubic-bezier(0.22, 1.12, 0.36, 1)",
            }),
          ]}
        />

        {/* Twin celestial stars blooming inside the crescent bay */}
        <View
          style={[
            {
              position: "absolute",
              top: 2.5,
              right: 2.2,
              width: 2.2,
              height: 2.2,
              borderRadius: 1,
              backgroundColor: fg,
              opacity: isDark ? 0.92 : 0,
              transform: [{ rotate: "45deg" }, { scale: isDark ? 1 : 0 }],
            },
            webStyle({
              transition:
                "transform 240ms cubic-bezier(0.22, 1.25, 0.36, 1) 70ms, opacity 180ms ease 50ms",
            }),
          ]}
        />
        <View
          style={[
            {
              position: "absolute",
              top: 6.2,
              right: 0.8,
              width: 1.6,
              height: 1.6,
              borderRadius: 1,
              backgroundColor: fg,
              opacity: isDark ? 0.68 : 0,
              transform: [{ rotate: "45deg" }, { scale: isDark ? 1 : 0 }],
            },
            webStyle({
              transition:
                "transform 240ms cubic-bezier(0.22, 1.25, 0.36, 1) 110ms, opacity 180ms ease 80ms",
            }),
          ]}
        />
      </View>
    </Pressable>
  );
}

export function getStickyBarStyle(theme: PluginTheme, scrolled: boolean): ViewStyle {
  if (Platform.OS !== "web" || !scrolled) return {};
  const dark = isDarkHostTheme(theme);
  return webStyle({
    backgroundColor: theme.colors.surface0,
    boxShadow: dark
      ? "0 8px 20px -12px rgba(0, 0, 0, 0.62), inset 0 -1px 0 rgba(218, 230, 255, 0.085)"
      : "0 8px 18px -12px rgba(15, 23, 42, 0.15), inset 0 -1px 0 rgba(15, 23, 42, 0.08)",
  });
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
  compact = false,
  size = "md",
}: {
  options: readonly FluidSegmentOption<T>[];
  value: T;
  onChange: (next: T) => void;
  theme: PluginTheme;
  compact?: boolean;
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
    if (isWeb) ensureStudioMotionStyles();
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
  const pad = size === "sm" ? 2.5 : 3;
  const padH = size === "sm" ? 10 : compact ? 11 : 13.5;
  const padV = size === "sm" ? 4.5 : 6;
  const fontSize = size === "sm" ? 11.5 : 12.5;
  const thumbBg = dark ? theme.colors.surface1 : theme.colors.surface0;
  const thumbRadius = size === "sm" ? 6.5 : 7.5;
  const pulseProps = (
    isWeb && pulseSlot ? { dataSet: { tsSegPulse: pulseSlot } } : {}
  ) as Partial<ViewProps>;

  return (
    <View
      style={[
        {
          flexDirection: "row",
          alignItems: "center",
          borderRadius: size === "sm" ? 9 : 10,
          backgroundColor: theme.colors.surface2,
          padding: pad,
          gap: 2,
          position: "relative",
        },
        Platform.OS === "web"
          ? webStyle({
              boxShadow: dark
                ? "inset 0 1px 2px rgba(0, 0, 0, 0.30)"
                : "inset 0 1px 2px rgba(15, 23, 42, 0.06)",
            })
          : { borderWidth: 1, borderColor: theme.colors.border },
      ]}
    >
      {thumbReady ? (
        isWeb && webThumbRect ? (
          <View
            pointerEvents="none"
            {...WEB_SEG_THUMB_PROPS}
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
                  borderRadius: thumbRadius,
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
                borderRadius: thumbRadius,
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
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(opt.value)}
            onLayout={(e) => {
              const { x, width } = e.nativeEvent.layout;
              const prev = layoutsRef.current[opt.value];
              if (!prev || Math.abs(prev.x - x) > 0.5 || Math.abs(prev.width - width) > 0.5) {
                layoutsRef.current[opt.value] = { x, width };
                if (opt.value === value) {
                  syncThumb(value, !hasInitRef.current);
                }
              }
            }}
            style={[
              {
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "center",
                gap: 5.5,
                paddingHorizontal: padH,
                paddingVertical: padV,
                borderRadius: size === "sm" ? 6.5 : 7.5,
                zIndex: 1,
                backgroundColor: !thumbReady && active ? thumbBg : "transparent",
              },
              webStyle({ cursor: "pointer" }),
            ]}
          >
            {opt.icon ? (
              <Icon
                name={opt.icon}
                size={size === "sm" ? 12 : 13}
                color={active ? theme.colors.accent : theme.colors.foregroundMuted}
              />
            ) : null}
            <Text
              numberOfLines={1}
              style={{
                fontSize,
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
