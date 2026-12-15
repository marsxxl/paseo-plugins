import type { PluginTheme } from "@getpaseo/plugin";
import { useCallback, useRef, useState } from "react";
import {
  type GestureResponderEvent,
  type LayoutChangeEvent,
  Platform,
  Text,
  View,
  type ViewStyle,
} from "react-native";

export interface PaddingSliderProps {
  value: number;
  min?: number;
  max?: number;
  step?: number;
  theme: PluginTheme;
  onChange: (value: number) => void;
  onCommit?: (value: number) => void;
}

function clampAndStep(raw: number, min: number, max: number, step: number): number {
  if (!Number.isFinite(raw)) return min;
  const clamped = Math.max(min, Math.min(max, raw));
  const stepped = Math.round((clamped - min) / step) * step + min;
  return Math.max(min, Math.min(max, stepped));
}

export function PaddingSlider({
  value,
  min = 0,
  max = 96,
  step = 4,
  theme,
  onChange,
  onCommit,
}: PaddingSliderProps) {
  const [trackWidth, setTrackWidth] = useState(180);
  const dragStartRef = useRef<{ pageX: number; startValue: number } | null>(null);
  const latestValueRef = useRef(value);
  latestValueRef.current = value;

  const ratio = max > min ? Math.max(0, Math.min(1, (value - min) / (max - min))) : 0;

  const handleLayout = useCallback((event: LayoutChangeEvent) => {
    const nextW = event.nativeEvent.layout.width;
    if (nextW > 20) {
      setTrackWidth(nextW);
    }
  }, []);

  const handleGrant = useCallback(
    (event: GestureResponderEvent) => {
      const locX = event.nativeEvent.locationX;
      const pageX = event.nativeEvent.pageX;
      const w = Math.max(trackWidth, 1);
      const next = Number.isFinite(locX)
        ? clampAndStep(min + (locX / w) * (max - min), min, max, step)
        : latestValueRef.current;
      dragStartRef.current = Number.isFinite(pageX)
        ? { pageX, startValue: next }
        : null;
      latestValueRef.current = next;
      onChange(next);
    },
    [trackWidth, min, max, step, onChange],
  );

  const handleMove = useCallback(
    (event: GestureResponderEvent) => {
      const start = dragStartRef.current;
      const pageX = event.nativeEvent.pageX;
      if (!start || !Number.isFinite(pageX)) return;
      const deltaX = pageX - start.pageX;
      const w = Math.max(trackWidth, 1);
      const next = clampAndStep(start.startValue + (deltaX / w) * (max - min), min, max, step);
      if (next !== latestValueRef.current) {
        latestValueRef.current = next;
        onChange(next);
      }
    },
    [trackWidth, min, max, step, onChange],
  );

  const handleRelease = useCallback(() => {
    dragStartRef.current = null;
    onCommit?.(latestValueRef.current);
  }, [onCommit]);

  const thumbSize = 18;
  const thumbLeft = Math.max(0, Math.min(trackWidth - thumbSize, ratio * trackWidth - thumbSize / 2));
  const webNoSelectStyle =
    Platform.OS === "web"
      ? ({ userSelect: "none", touchAction: "none" } as unknown as ViewStyle)
      : undefined;

  return (
    <View style={[{ flex: 1, flexDirection: "row", alignItems: "center", gap: 10 }, webNoSelectStyle]}>
      <View
        onLayout={handleLayout}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderTerminationRequest={() => false}
        onResponderGrant={handleGrant}
        onResponderMove={handleMove}
        onResponderRelease={handleRelease}
        onResponderTerminate={handleRelease}
        accessibilityRole="adjustable"
        accessibilityLabel={`留白 ${value} 像素`}
        style={[
          {
            flex: 1,
            height: 28,
            justifyContent: "center",
            cursor: Platform.OS === "web" ? "pointer" : undefined,
          },
          webNoSelectStyle,
        ]}
      >
        <View
          pointerEvents="none"
          style={[
            {
              height: 4.5,
              borderRadius: 999,
              backgroundColor: theme.colors.border,
              overflow: "hidden",
            },
            Platform.OS === "web"
              ? ({ boxShadow: "inset 0 1px 2px rgba(15, 23, 42, 0.12)" } as unknown as ViewStyle)
              : undefined,
          ]}
        >
          <View
            style={{
              width: `${ratio * 100}%`,
              height: "100%",
              backgroundColor: theme.colors.accent,
              borderRadius: 999,
            }}
          />
        </View>
        <View
          pointerEvents="none"
          style={[
            {
              position: "absolute",
              left: thumbLeft,
              top: (28 - thumbSize) / 2,
              width: thumbSize,
              height: thumbSize,
              borderRadius: thumbSize / 2,
              backgroundColor: "#ffffff",
              borderWidth: 1.75,
              borderColor: theme.colors.accent,
              shadowColor: "#000000",
              shadowOpacity: 0.18,
              shadowRadius: 4,
              shadowOffset: { width: 0, height: 1.5 },
              elevation: 2,
            },
            Platform.OS === "web"
              ? ({
                  boxShadow: "0 2px 6px rgba(15, 23, 42, 0.22), inset 0 1px 0 rgba(255, 255, 255, 0.9)",
                } as unknown as ViewStyle)
              : undefined,
          ]}
        />
      </View>
      <Text
        selectable={false}
        style={{
          minWidth: 26,
          textAlign: "right",
          fontSize: 13,
          fontWeight: "500",
          color: theme.colors.foregroundMuted,
          fontVariant: ["tabular-nums"],
          userSelect: "none",
        }}
      >
        {value}
      </Text>
    </View>
  );
}
