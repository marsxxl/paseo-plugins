import { useEffect, useLayoutEffect, useRef } from "react";
import { Animated, Easing, Platform, View, type ViewProps } from "react-native";
import { ensureSpinnerStyles, removeSpinnerStyles } from "./web";

export interface SpinnerRingProps {
  size?: number;
  color: string;
  trackColor: string;
  strokeWidth?: number;
}

const WEB_SPIN_PROPS = {
  dataSet: { pwpSpin: "1" },
} as unknown as Partial<ViewProps>;

function WebSpinnerRing({ size, color, trackColor, strokeWidth }: Required<SpinnerRingProps>) {
  useLayoutEffect(() => {
    ensureSpinnerStyles();
    return () => {
      removeSpinnerStyles();
    };
  }, []);

  return (
    <View
      {...WEB_SPIN_PROPS}
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        borderWidth: strokeWidth,
        borderColor: trackColor,
        borderTopColor: color,
      }}
    />
  );
}

function NativeSpinnerRing({ size, color, trackColor, strokeWidth }: Required<SpinnerRingProps>) {
  const spin = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    spin.setValue(0);
    const loop = Animated.loop(
      Animated.timing(spin, {
        toValue: 1,
        duration: 900,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => {
      loop.stop();
    };
  }, [spin]);

  const rotate = spin.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "360deg"],
  });

  return (
    <Animated.View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        borderWidth: strokeWidth,
        borderColor: trackColor,
        borderTopColor: color,
        transform: [{ rotate }],
      }}
    />
  );
}

export function SpinnerRing({
  size = 14,
  color,
  trackColor,
  strokeWidth = 2,
}: SpinnerRingProps) {
  if (Platform.OS === "web") {
    return (
      <WebSpinnerRing
        size={size}
        color={color}
        trackColor={trackColor}
        strokeWidth={strokeWidth}
      />
    );
  }
  return (
    <NativeSpinnerRing
      size={size}
      color={color}
      trackColor={trackColor}
      strokeWidth={strokeWidth}
    />
  );
}
