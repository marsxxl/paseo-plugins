import type { PluginTheme } from "@getpaseo/plugin";
import type { PluginSvgIcon } from "@getpaseo/plugin/client";
import { Icon } from "@getpaseo/plugin/client/ui";
import { memo, useEffect, useId, useMemo, useRef } from "react";
import { Animated, Easing, Platform, Text, View } from "react-native";
import {
  getInstrumentWellColors,
  resolveVialTone,
  TABULAR_NUMS,
  VIAL_PALETTES,
  webStyle,
  type VialTone,
} from "./design.js";

/**
 * Normalize binary token limits (e.g. 1,048,576 -> 1M, 524,288 -> 512K) so scale ticks
 * always read as clean millimeter instrument marks (750k / 500k / 250k, 384k / 256k / 128k, 150k / 100k / 50k).
 */
export function normalizeScaleCapacity(maxTokens: number): number {
  if (maxTokens <= 0) return 200_000;
  if (maxTokens >= 980_000 && maxTokens <= 1_060_000) return 1_000_000;
  if (maxTokens >= 500_000 && maxTokens <= 530_000) return 512_000;
  if (maxTokens >= 250_000 && maxTokens <= 265_000) return 256_000;
  if (maxTokens >= 195_000 && maxTokens <= 210_000) return 200_000;
  if (maxTokens >= 125_000 && maxTokens <= 135_000) return 128_000;
  return maxTokens;
}

function formatScaleTick(tokens: number): string {
  if (tokens >= 1_000_000) {
    const val = tokens / 1_000_000;
    return `${val % 1 === 0 ? val.toFixed(0) : val.toFixed(1)}M`;
  }
  if (tokens >= 1_000) {
    return `${Math.round(tokens / 1_000)}k`;
  }
  return `${Math.round(tokens)}`;
}

const USE_NATIVE_DRIVER = Platform.OS !== "web";
let nextVialInstance = 1;

/**
 * V3 Theme-Native Precision Mineral-Glass Optical Vial (Braun × Teenage Engineering):
 * - Light theme: Frosted mineral glass cylinder inside a warm recessed stone well (zero jarring black box!)
 * - Dark theme: Smoked obsidian glass cylinder with soft ambient glow
 * - Millimeter-style calibrated scale ticks (major 75% / 50% / 25% + minor midpoint ticks)
 * - Smooth Animated.timing liquid level, seamless looping wave crest, curved meniscus, and 3 staggered bubbles
 * - Zero WebGL, zero DOM hacks, auto-stops at 0fps when unmounted
 */
export const OpticalVial = memo(function OpticalVial({
  usedPct,
  maxTokens,
  theme,
  size = "md",
  animate = true,
  recentlyCompacted = false,
  showTicks = true,
}: {
  usedPct: number;
  maxTokens: number;
  theme: PluginTheme;
  size?: "sm" | "md" | "lg";
  animate?: boolean;
  recentlyCompacted?: boolean;
  showTicks?: boolean;
}) {
  const rawId = useId();
  const instanceNum = useRef<number>(0);
  if (instanceNum.current === 0) {
    instanceNum.current = nextVialInstance++;
  }
  const uid = useMemo(
    () => `ov${instanceNum.current}${rawId.replace(/[^a-zA-Z0-9]/g, "")}`,
    [rawId],
  );

  const clampedPct = Math.max(0, Math.min(100, Number.isFinite(usedPct) ? usedPct : 0));
  const tone: VialTone = resolveVialTone(clampedPct, recentlyCompacted);
  const palette = VIAL_PALETTES[tone];
  const well = useMemo(() => getInstrumentWellColors(theme, tone), [theme, tone]);
  const isDark = well.isDark;

  const dims = useMemo(
    () =>
      size === "lg"
        ? { tubeW: 54, tubeH: 174, tickFont: 9.5, tickColW: 40, specLeft: 7.5, specW: 2.0 }
        : size === "sm"
          ? { tubeW: 36, tubeH: 86, tickFont: 8.5, tickColW: 32, specLeft: 5.5, specW: 1.5 }
          : { tubeW: 42, tubeH: 100, tickFont: 8.5, tickColW: 35, specLeft: 6.2, specW: 1.7 },
    [size],
  );

  const { tubeW, tubeH, tickFont, tickColW, specLeft, specW } = dims;
  const tubeR = tubeW / 2;
  const innerPad = 1.4;
  const innerW = tubeW - innerPad * 2;
  const innerH = tubeH - innerPad * 2;

  // Pixel-calibrated to align dead-on with the 75% / 50% / 25% instrument ticks
  // Minimum 10px floor for any non-zero usage so shallow levels (1%–10%) always display rich color
  const targetY =
    clampedPct <= 0.2
      ? innerH + 6
      : Math.max(4, Math.min(innerH - 10, innerH * (1 - clampedPct / 100)));
  const visibleFluidH = clampedPct <= 0.2 ? 0 : Math.max(11, Math.round(innerH - targetY + 4));

  const levelAnim = useRef(new Animated.Value(targetY)).current;
  const waveAnim = useRef(new Animated.Value(0)).current;
  const b1Anim = useRef(new Animated.Value(0)).current;
  const b2Anim = useRef(new Animated.Value(0)).current;
  const b3Anim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const anim = Animated.timing(levelAnim, {
      toValue: targetY,
      duration: 420,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: USE_NATIVE_DRIVER,
    });
    anim.start();
    return () => anim.stop();
  }, [levelAnim, targetY]);

  // On web/Electron, React Native Animated.loop runs on the JS thread at 60fps per loop
  // (4 loops per vial). Disable continuous JS loops on web to keep Renderer CPU near 0%.
  const shouldAnimate = animate && clampedPct >= 4 && Platform.OS !== "web";
  useEffect(() => {
    if (!shouldAnimate) {
      waveAnim.setValue(0);
      b1Anim.setValue(0);
      b2Anim.setValue(0);
      b3Anim.setValue(0);
      return;
    }

    waveAnim.setValue(0);
    const waveLoop = Animated.loop(
      Animated.timing(waveAnim, {
        toValue: -innerW,
        duration: 2400,
        easing: Easing.linear,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
    );

    const makeBubbleLoop = (val: Animated.Value, duration: number, delay: number) => {
      val.setValue(0);
      return Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.timing(val, {
            toValue: 1,
            duration,
            easing: Easing.in(Easing.quad),
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
          Animated.timing(val, {
            toValue: 0,
            duration: 0,
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
        ]),
      );
    };

    const b1Loop = makeBubbleLoop(b1Anim, 3100, 0);
    const b2Loop = makeBubbleLoop(b2Anim, 4000, 950);
    const b3Loop = makeBubbleLoop(b3Anim, 2800, 480);

    waveLoop.start();
    b1Loop.start();
    b2Loop.start();
    b3Loop.start();

    return () => {
      waveLoop.stop();
      b1Loop.stop();
      b2Loop.stop();
      b3Loop.stop();
    };
  }, [shouldAnimate, innerW, waveAnim, b1Anim, b2Anim, b3Anim]);

  const auraOpacity = isDark ? (tone === "crit" ? 0.44 : 0.36) : tone === "crit" ? 0.20 : 0.16;
  const auraSvg = useMemo<PluginSvgIcon>(
    () => ({
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 180"><defs><radialGradient id="${uid}a" cx="50%" cy="68%" r="46%"><stop offset="0%" stop-color="${palette.aura}" stop-opacity="${auraOpacity}"/><stop offset="100%" stop-color="${palette.aura}" stop-opacity="0"/></radialGradient></defs><circle cx="90" cy="112" r="76" fill="url(#${uid}a)"/></svg>`,
    }),
    [uid, palette.aura, auraOpacity],
  );

  // Light: frosted warm-mineral cylinder; Dark: luminous translucent borosilicate glass that pops on ANY dark theme
  const glassBackSvg = useMemo<PluginSvgIcon>(
    () => ({
      svg: isDark
        ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><linearGradient id="${uid}gb" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.17"/><stop offset="32%" stop-color="#CBD5E1" stop-opacity="0.06"/><stop offset="72%" stop-color="#94A3B8" stop-opacity="0.04"/><stop offset="100%" stop-color="#FFFFFF" stop-opacity="0.13"/></linearGradient></defs><rect width="100" height="100" fill="url(#${uid}gb)"/></svg>`
        : `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><linearGradient id="${uid}gb" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.78"/><stop offset="48%" stop-color="#D7D3C7" stop-opacity="0.46"/><stop offset="100%" stop-color="#B8B3A6" stop-opacity="0.34"/></linearGradient></defs><rect width="100" height="100" fill="url(#${uid}gb)"/></svg>`,
    }),
    [uid, isDark],
  );

  const gradSize = Math.max(Math.ceil(innerW) + 4, visibleFluidH + 6);
  const gradSpanRatio = Math.min(1, Math.max(0.18, visibleFluidH / gradSize));

  // Compress the 3-stop optical depth gradient into the actual visible liquid height so even 5–10% pools show rich color
  const fluidGradSvg = useMemo<PluginSvgIcon>(
    () => ({
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 180"><defs><linearGradient id="${uid}f" x1="0" y1="0" x2="0" y2="${gradSpanRatio.toFixed(3)}"><stop offset="0%" stop-color="${palette.top}"/><stop offset="36%" stop-color="${palette.mid}"/><stop offset="100%" stop-color="${palette.deep}"/></linearGradient></defs><rect width="180" height="180" fill="url(#${uid}f)"/></svg>`,
    }),
    [uid, gradSpanRatio, palette.top, palette.mid, palette.deep],
  );

  // Seamless 3-period sinusoidal wave ribbon inside 180x180 (exact period = 60 SVG units = innerW px)
  const waveSvg = useMemo<PluginSvgIcon>(
    () => ({
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 180"><path d="M0,10 Q15,2 30,10 T60,10 T90,10 T120,10 T150,10 T180,10 L180,34 L0,34 Z" fill="${palette.wave}" fill-opacity="0.88"/></svg>`,
    }),
    [palette.wave],
  );

  const auraSize = Math.round(tubeH * 1.06);
  const waveRibbonSize = Math.round(innerW * 3);
  const shellBorder = isDark ? palette.borderDark : palette.borderLight;
  const shellBg = isDark ? "rgba(255, 255, 255, 0.055)" : "#E6E2D8";

  const bubbleTravel = size === "lg" ? 56 : size === "sm" ? 26 : 36;
  const bubbleInterps = useMemo(
    () => ({
      b1Y: b1Anim.interpolate({ inputRange: [0, 1], outputRange: [bubbleTravel, 4] }),
      b1Op: b1Anim.interpolate({ inputRange: [0, 0.2, 0.85, 1], outputRange: [0, 0.88, 0.55, 0] }),
      b2Y: b2Anim.interpolate({ inputRange: [0, 1], outputRange: [bubbleTravel + 12, 6] }),
      b2Op: b2Anim.interpolate({ inputRange: [0, 0.2, 0.85, 1], outputRange: [0, 0.78, 0.48, 0] }),
      b3Y: b3Anim.interpolate({ inputRange: [0, 1], outputRange: [Math.round(bubbleTravel * 0.75), 3] }),
      b3Op: b3Anim.interpolate({ inputRange: [0, 0.2, 0.85, 1], outputRange: [0, 0.92, 0.55, 0] }),
    }),
    [b1Anim, b2Anim, b3Anim, bubbleTravel],
  );
  const { b1Y, b1Op, b2Y, b2Op, b3Y, b3Op } = bubbleInterps;

  const cachedStyles = useMemo(
    () => ({
      shell: {
        width: tubeW,
        height: tubeH,
        borderRadius: tubeR,
        borderWidth: isDark ? 1.45 : 1.25,
        borderColor: shellBorder,
        backgroundColor: shellBg,
        overflow: "hidden" as const,
        position: "relative" as const,
        ...webStyle({
          boxShadow: isDark
            ? "inset 0 1px 2px rgba(255,255,255,0.16), 0 4px 12px -4px rgba(0,0,0,0.45)"
            : "inset 0 1px 2px rgba(255,255,255,0.72), 0 3px 8px -3px rgba(23,22,21,0.12)",
        }),
      },
      topDomeGlint: {
        position: "absolute" as const,
        top: size === "sm" ? 4.5 : 6,
        left: Math.round(innerW * 0.24),
        right: Math.round(innerW * 0.24),
        height: size === "lg" ? 4.5 : 3.5,
        borderRadius: 999,
        backgroundColor: isDark ? "rgba(255,255,255,0.16)" : "rgba(255,255,255,0.58)",
      },
      bottomCaustic: {
        position: "absolute" as const,
        bottom: size === "sm" ? 3 : 4.5,
        left: Math.round(innerW * 0.16),
        right: Math.round(innerW * 0.16),
        height: size === "lg" ? 12 : 9,
        borderRadius: 999,
        backgroundColor: palette.top,
        opacity: isDark ? 0.34 : 0.24,
      },
      leftSpecular: {
        position: "absolute" as const,
        left: specLeft,
        top: size === "sm" ? 13 : 17,
        bottom: size === "sm" ? 13 : 17,
        width: specW,
        borderRadius: 2,
        backgroundColor: isDark ? "rgba(255,255,255,0.34)" : "rgba(255,255,255,0.62)",
      },
      rightSpecular: {
        position: "absolute" as const,
        right: Math.max(4, specLeft - 1.5),
        top: size === "sm" ? 17 : 23,
        bottom: size === "sm" ? 17 : 23,
        width: 1.05,
        borderRadius: 1,
        backgroundColor: isDark ? "rgba(255,255,255,0.16)" : "rgba(255,255,255,0.28)",
      },
    }),
    [tubeW, tubeH, tubeR, innerW, isDark, shellBorder, shellBg, specLeft, specW, size, palette.top],
  );

  const majorTicks = useMemo(() => {
    const cap = normalizeScaleCapacity(maxTokens);
    return [
      { ratio: 0.25, label: formatScaleTick(cap * 0.75) },
      { ratio: 0.5, label: formatScaleTick(cap * 0.5) },
      { ratio: 0.75, label: formatScaleTick(cap * 0.25) },
    ];
  }, [maxTokens]);

  const showBubbles = clampedPct >= 8;

  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: size === "lg" ? 7 : 5,
      }}
    >
      {/* Glass Vial Tube + Soft Contained Ambient Glow */}
      <View
        style={{
          width: tubeW,
          height: tubeH,
          position: "relative",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {/* Ambient Radial Glow */}
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            left: (tubeW - auraSize) / 2,
            top: (tubeH - auraSize) / 2,
            width: auraSize,
            height: auraSize,
          }}
        >
          <Icon icon={auraSvg} size={auraSize} />
        </View>

        {/* Mineral / Frosted Borosilicate Glass Capsule Shell */}
        <View style={cachedStyles.shell}>
          {/* Inner Cylindrical Glass Depth */}
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              left: (innerW - tubeH) / 2,
              top: 0,
              width: tubeH,
              height: tubeH,
            }}
          >
            <Icon icon={glassBackSvg} size={tubeH} />
          </View>

          {/* Subtle Etched Internal Calibration Marks (25% / 50% / 75%) so empty chamber reads at a glance */}
          {[0.25, 0.5, 0.75].map((ratio) => (
            <View
              key={ratio}
              pointerEvents="none"
              style={{
                position: "absolute",
                top: Math.round(innerH * ratio),
                right: 2.5,
                width: ratio === 0.5 ? 8 : 5.5,
                height: 1,
                borderRadius: 0.5,
                backgroundColor: well.innerEtch,
              }}
            />
          ))}

          {/* Animated Liquid Column */}
          <Animated.View
            pointerEvents="none"
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top: 0,
              height: innerH + 26,
              transform: [{ translateY: levelAnim }],
            }}
          >
            {/* Rolling Sinusoidal Wave Crest */}
            <View
              style={{
                position: "absolute",
                top: -4.5,
                left: 0,
                right: 0,
                height: 12,
                overflow: "hidden",
              }}
            >
              <Animated.View
                style={{
                  width: waveRibbonSize,
                  height: waveRibbonSize,
                  transform: [{ translateX: waveAnim }],
                }}
              >
                <Icon icon={waveSvg} size={waveRibbonSize} />
              </Animated.View>
            </View>

            {/* 3-Stop Shallow-Water Gradient Fluid Body (dynamically scaled to visible depth) */}
            <View
              style={{
                position: "absolute",
                top: 2.5,
                left: 0,
                right: 0,
                height: innerH + 22,
                backgroundColor: palette.deep,
                overflow: "hidden",
              }}
            >
              <View
                style={{
                  position: "absolute",
                  left: (innerW - gradSize) / 2,
                  top: 0,
                  width: gradSize,
                  height: gradSize,
                }}
              >
                <Icon icon={fluidGradSvg} size={gradSize} />
              </View>
            </View>

            {/* Razor-Crisp Specular Meniscus Line (thin so shallow pools stay saturated, never chalky white) */}
            <View
              style={{
                position: "absolute",
                top: 0.8,
                left: 3,
                right: 3,
                height: size === "sm" ? 2.0 : 2.5,
                borderRadius: 999,
                backgroundColor: palette.meniscus,
                opacity: clampedPct < 15 ? 0.55 : 0.72,
              }}
            />

            {/* 3 Staggered Rising Micro-Bubbles */}
            {showBubbles ? (
              <>
                <Animated.View
                  style={{
                    position: "absolute",
                    left: Math.round(innerW * 0.25),
                    top: 6,
                    width: size === "lg" ? 3.5 : 2.6,
                    height: size === "lg" ? 3.5 : 2.6,
                    borderRadius: 99,
                    backgroundColor: palette.bubble,
                    opacity: shouldAnimate ? b1Op : 0.78,
                    transform: [{ translateY: shouldAnimate ? b1Y : Math.round(bubbleTravel * 0.42) }],
                  }}
                />
                <Animated.View
                  style={{
                    position: "absolute",
                    left: Math.round(innerW * 0.64),
                    top: 6,
                    width: size === "lg" ? 2.6 : 2.1,
                    height: size === "lg" ? 2.6 : 2.1,
                    borderRadius: 99,
                    backgroundColor: palette.bubble,
                    opacity: shouldAnimate ? b2Op : 0.68,
                    transform: [{ translateY: shouldAnimate ? b2Y : Math.round(bubbleTravel * 0.7) }],
                  }}
                />
                <Animated.View
                  style={{
                    position: "absolute",
                    left: Math.round(innerW * 0.46),
                    top: 6,
                    width: size === "lg" ? 2.2 : 1.8,
                    height: size === "lg" ? 2.2 : 1.8,
                    borderRadius: 99,
                    backgroundColor: "#FFFFFF",
                    opacity: shouldAnimate ? b3Op : 0.88,
                    transform: [{ translateY: shouldAnimate ? b3Y : Math.round(bubbleTravel * 0.28) }],
                  }}
                />
              </>
            ) : null}
          </Animated.View>

          {/* Subtle Bottom Optical Refraction Caustic (visible when fluid fills the lower dome) */}
          {clampedPct >= 6 ? <View pointerEvents="none" style={cachedStyles.bottomCaustic} /> : null}

          {/* Top Glass Dome Specular Glint + Delicate Cylindrical Side Reflections */}
          <View pointerEvents="none" style={cachedStyles.topDomeGlint} />
          <View pointerEvents="none" style={cachedStyles.leftSpecular} />
          <View pointerEvents="none" style={cachedStyles.rightSpecular} />
        </View>
      </View>

      {/* Right-Side Precision Millimeter Scale Ruler (major + minor midpoint ticks) */}
      {showTicks ? (
        <View style={{ height: tubeH, width: tickColW, position: "relative" }}>
          {majorTicks.map((tk) => (
            <View
              key={tk.label}
              style={{
                position: "absolute",
                top: Math.round(tubeH * tk.ratio) - 5.5,
                left: 0,
                flexDirection: "row",
                alignItems: "center",
                gap: 3,
              }}
            >
              <View
                style={{
                  width: 5,
                  height: 1,
                  backgroundColor: well.tickLine,
                }}
              />
              <Text
                numberOfLines={1}
                style={[
                  {
                    fontSize: tickFont,
                    color: well.tickText,
                  },
                  TABULAR_NUMS,
                ]}
              >
                {tk.label}
              </Text>
            </View>
          ))}
          {/* Subtle minor midpoint ruler ticks at 37.5% & 62.5% */}
          {[0.375, 0.625].map((ratio) => (
            <View
              key={ratio}
              style={{
                position: "absolute",
                top: Math.round(tubeH * ratio),
                left: 0,
                width: 3,
                height: 1,
                backgroundColor: well.tickMinor,
              }}
            />
          ))}
          {/* Live Waterline Level Pointer Dot synced to liquid height */}
          {clampedPct > 0.2 ? (
            <Animated.View
              pointerEvents="none"
              style={{
                position: "absolute",
                top: 0,
                left: -2.5,
                width: 4.5,
                height: 4.5,
                borderRadius: 2.25,
                backgroundColor: well.pctAccent,
                transform: [{ translateY: levelAnim }],
              }}
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
});
