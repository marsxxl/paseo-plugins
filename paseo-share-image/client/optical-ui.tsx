import type { PluginTheme } from "@getpaseo/plugin";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Animated, Platform, Pressable, Text, View, type ViewStyle } from "react-native";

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

export function getOpticalCardStyle(theme: PluginTheme, radius = 12): ViewStyle {
  const dark = isDarkHostTheme(theme);
  if (Platform.OS !== "web") {
    return {
      borderRadius: radius,
      backgroundColor: theme.colors.surface1,
      borderWidth: 1,
      borderColor: theme.colors.border,
    };
  }
  const hairline = dark ? "rgba(218, 230, 255, 0.095)" : "rgba(15, 23, 42, 0.09)";
  const topSpec = dark ? "rgba(255, 255, 255, 0.075)" : "rgba(255, 255, 255, 0.90)";
  const ambient = dark
    ? "0 1px 3px rgba(0, 0, 0, 0.25), 0 6px 16px -6px rgba(0, 0, 0, 0.36)"
    : "0 1px 2px rgba(15, 23, 42, 0.03), 0 5px 14px -6px rgba(15, 23, 42, 0.055)";
  return {
    borderRadius: radius,
    backgroundColor: theme.colors.surface1,
    borderWidth: 0,
    ...webStyle({
      boxShadow: `${ambient}, 0 0 0 0.75px ${hairline}, inset 0 1px 0 ${topSpec}`,
    }),
  };
}

/**
 * Recessed photography studio dot-matrix well for the live card preview stage.
 */
export function getOpticalStudioWellStyle(theme: PluginTheme): ViewStyle {
  const dark = isDarkHostTheme(theme);
  if (Platform.OS !== "web") {
    return {
      borderRadius: 14,
      backgroundColor: theme.colors.surface1,
      borderWidth: 1,
      borderColor: theme.colors.border,
    };
  }
  const dotColor = dark ? "rgba(218, 230, 255, 0.10)" : "rgba(100, 116, 139, 0.20)";
  return {
    borderRadius: 15,
    backgroundColor: dark ? "rgba(12, 15, 22, 0.72)" : theme.colors.surface1,
    borderWidth: 1,
    borderColor: dark ? "rgba(218, 230, 255, 0.085)" : "rgba(15, 23, 42, 0.08)",
    ...webStyle({
      backgroundImage: `radial-gradient(${dotColor} 1px, transparent 1px)`,
      backgroundSize: "16px 16px",
      boxShadow: dark
        ? "inset 0 2px 6px rgba(0, 0, 0, 0.34)"
        : "inset 0 1.5px 4px rgba(15, 23, 42, 0.055)",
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

export function FluidSegmentedControl<T extends string>({
  options,
  value,
  onChange,
  theme,
}: {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (next: T) => void;
  theme: PluginTheme;
}) {
  const dark = isDarkHostTheme(theme);
  const layoutsRef = useRef<Record<string, { x: number; width: number }>>({});
  const hasInitRef = useRef(false);
  const animRef = useRef<Animated.CompositeAnimation | null>(null);
  const thumbX = useRef(new Animated.Value(0)).current;
  const thumbW = useRef(new Animated.Value(0)).current;
  const [thumbReady, setThumbReady] = useState(false);

  const syncThumb = useCallback(
    (targetVal: T, immediate: boolean) => {
      const rect = layoutsRef.current[targetVal];
      if (!rect || rect.width <= 0) return;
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
    [thumbX, thumbW],
  );

  useEffect(() => {
    syncThumb(value, false);
  }, [value, syncThumb]);

  useEffect(() => {
    return () => {
      animRef.current?.stop();
    };
  }, []);

  const pillShadow = useMemo(() => getOpticalPillShadow(theme), [theme]);
  const pad = 2.5;
  const thumbBg = dark ? theme.colors.surface1 : theme.colors.surface0;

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
                if (opt.value === value) syncThumb(value, !hasInitRef.current);
              }
            }}
            style={[
              {
                paddingHorizontal: 11,
                paddingVertical: 5,
                borderRadius: 7,
                zIndex: 1,
                backgroundColor: !thumbReady && active ? thumbBg : "transparent",
              },
              webStyle({ cursor: "pointer" }),
            ]}
          >
            <Text
              style={{
                fontSize: 12.5,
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
