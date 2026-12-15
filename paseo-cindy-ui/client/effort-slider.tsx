import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  type GestureResponderEvent,
  type LayoutChangeEvent,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ViewProps,
} from "react-native";
import type { CindyStrings } from "./i18n";
import {
  type CindySurfaceTokens,
  effortTierColor,
  effortTierColorAt,
  formatShortEffortLabel,
  withAlpha,
} from "./palette";
import type { ProviderThinkingOptionInfo } from "./runtime-store";
import { attachWebWindowPointerDrag } from "./web";

const TRACK_ATTR = (
  Platform.OS === "web" ? { dataSet: { cindyEffortTrack: "1" } } : {}
) as Pick<ViewProps, never>;

const THUMB_ATTR = (
  Platform.OS === "web" ? { dataSet: { cindyEffortThumb: "1" } } : {}
) as Pick<ViewProps, never>;

const DRAGGING_ATTR = (
  Platform.OS === "web" ? { dataSet: { cindyEffortDragging: "1" } } : {}
) as Pick<ViewProps, never>;

function isStateHovered(state: unknown): boolean {
  return Boolean(
    state && typeof state === "object" && (state as { hovered?: boolean }).hovered,
  );
}

export interface EffortSliderProps {
  options: readonly ProviderThinkingOptionInfo[];
  valueId: string | null;
  disabled?: boolean;
  tokens: CindySurfaceTokens;
  strings: CindyStrings;
  onSelect: (optionId: string) => void;
}

/**
 * 1:1 Cindy EffortSlider implementation in pure React Native primitives:
 * - Absolute tier colors (low green -> medium teal -> high blue -> xhigh indigo -> max purple).
 * - Solid single-color track whose hue interpolates smoothly across time during drag via `hexLerp`.
 * - 21px circular thumb expanding to 23px on hover and 27x21px capsule while dragging (Web),
 *   plus direct tap-to-stop fallback across desktop, web, iOS, and Android.
 */
export const EffortSlider = memo(function EffortSlider({
  options,
  valueId,
  disabled = false,
  tokens,
  strings,
  onSelect,
}: EffortSliderProps) {
  const [trackWidth, setTrackWidth] = useState(0);
  const [dragPos, setDragPos] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);

  const trackRef = useRef<View | null>(null);
  const trackLeftRef = useRef(0);
  const trackWidthRef = useRef(0);
  const dragCleanupRef = useRef<(() => void) | null>(null);
  const dragPosRef = useRef<number | null>(null);

  const lastIndex = Math.max(0, options.length - 1);
  const committedIndex = useMemo(() => {
    if (options.length === 0) return 0;
    if (valueId) {
      const idx = options.findIndex((o) => o.id === valueId);
      if (idx >= 0) return idx;
    }
    const defIdx = options.findIndex((o) => o.isDefault);
    return defIdx >= 0 ? defIdx : 0;
  }, [options, valueId]);

  const activePos = dragPos ?? committedIndex;
  const activeIndex = Math.max(0, Math.min(lastIndex, Math.round(activePos)));
  const activeOption = options[activeIndex] ?? options[0];
  const committedOption = options[committedIndex] ?? options[0];
  const ratio = lastIndex > 0 ? activePos / lastIndex : 1;
  const activeColor =
    dragPos === null
      ? effortTierColor(committedOption?.id, committedOption?.label)
      : effortTierColorAt(options, dragPos);

  const stopCleanup = useCallback(() => {
    dragCleanupRef.current?.();
    dragCleanupRef.current = null;
  }, []);

  useEffect(() => stopCleanup, [stopCleanup]);

  const handleLayout = useCallback((event: LayoutChangeEvent) => {
    const w = event.nativeEvent.layout.width;
    if (w > 0) {
      setTrackWidth(w);
      trackWidthRef.current = w;
    }
  }, []);

  const commitIndex = useCallback(
    (idx: number) => {
      const clamped = Math.max(0, Math.min(lastIndex, Math.round(idx)));
      const target = options[clamped];
      if (target && target.id !== valueId) {
        onSelect(target.id);
      }
    },
    [lastIndex, options, valueId, onSelect],
  );

  const computePosFromLocalX = useCallback(
    (localX: number, width: number): number => {
      if (width <= 0 || lastIndex <= 0) return 0;
      const clampedRatio = Math.max(0, Math.min(1, localX / width));
      return clampedRatio * lastIndex;
    },
    [lastIndex],
  );

  const startDrag = useCallback(
    (event: GestureResponderEvent) => {
      if (disabled || options.length < 2) return;
      const nativeEvent = event.nativeEvent as GestureResponderEvent["nativeEvent"] & {
        clientX?: number;
        touches?: Array<{ clientX?: number; pageX?: number }>;
      };
      const localX = nativeEvent.locationX ?? 0;
      const width = trackWidthRef.current || trackWidth;
      if (width <= 0) return;

      const initialPos = computePosFromLocalX(localX, width);

      if (Platform.OS === "web") {
        const rawClientX =
          typeof nativeEvent.clientX === "number"
            ? nativeEvent.clientX
            : typeof nativeEvent.touches?.[0]?.clientX === "number"
              ? nativeEvent.touches[0].clientX
              : typeof nativeEvent.pageX === "number"
                ? nativeEvent.pageX
                : null;

        if (rawClientX === null || !Number.isFinite(rawClientX)) {
          // Cannot attach window pointer tracking without a valid clientX — commit tap immediately
          // so `dragging` can never get locked in true state.
          commitIndex(initialPos);
          return;
        }

        // Prefer exact track DOM bounding rect when available so clicking a child thumb/tick
        // never drifts trackLeftRef; fall back to clientX - locationX otherwise.
        const currentTargetRect = (
          event as unknown as { currentTarget?: { getBoundingClientRect?: () => { left?: number } } }
        )?.currentTarget?.getBoundingClientRect?.();
        const rectLeft =
          typeof currentTargetRect?.left === "number" && Number.isFinite(currentTargetRect.left)
            ? currentTargetRect.left
            : null;
        trackLeftRef.current = rectLeft ?? rawClientX - localX;
        stopCleanup();
        const detach = attachWebWindowPointerDrag(
          (clientX) => {
            const nextPos = computePosFromLocalX(
              clientX - trackLeftRef.current,
              trackWidthRef.current,
            );
            dragPosRef.current = nextPos;
            setDragPos(nextPos);
          },
          (clientX) => {
            stopCleanup();
            const finalPos = computePosFromLocalX(
              clientX - trackLeftRef.current,
              trackWidthRef.current,
            );
            dragPosRef.current = null;
            setDragging(false);
            setDragPos(null);
            commitIndex(finalPos);
          },
        );
        if (!detach) {
          commitIndex(initialPos);
          return;
        }
        dragCleanupRef.current = detach;
        dragPosRef.current = initialPos;
        setDragPos(initialPos);
        setDragging(true);
        return;
      }

      dragPosRef.current = initialPos;
      setDragPos(initialPos);
      setDragging(true);
    },
    [disabled, options.length, trackWidth, computePosFromLocalX, stopCleanup, commitIndex],
  );

  const handleNativeMove = useCallback(
    (event: GestureResponderEvent) => {
      if ((Platform.OS === "web" && dragCleanupRef.current !== null) || !dragging || disabled) {
        return;
      }
      const width = trackWidthRef.current || trackWidth;
      const nextPos = computePosFromLocalX(event.nativeEvent.locationX ?? 0, width);
      dragPosRef.current = nextPos;
      setDragPos(nextPos);
    },
    [dragging, disabled, trackWidth, computePosFromLocalX],
  );

  const handleNativeRelease = useCallback(() => {
    if ((Platform.OS === "web" && dragCleanupRef.current !== null) || !dragging) {
      return;
    }
    const finalPos = dragPosRef.current ?? committedIndex;
    dragPosRef.current = null;
    setDragging(false);
    setDragPos(null);
    commitIndex(finalPos);
  }, [dragging, committedIndex, commitIndex]);

  if (options.length < 2) {
    return (
      <View style={styles.singleWrap}>
        <Text style={[styles.unsupportedText, { color: tokens.textTertiary }]}>
          {strings.flyoutEffortUnsupported}
        </Text>
      </View>
    );
  }

  const shortTier = formatShortEffortLabel(activeOption?.id, strings, activeOption?.label);
  const rawOptLabel = (activeOption?.label ?? "").trim();
  const displayLabel = shortTier || rawOptLabel;

  const fillWidth = trackWidth > 0 ? Math.max(12, ratio * trackWidth) : undefined;
  const thumbCenterX = trackWidth > 0 ? Math.max(10, Math.min(trackWidth - 10, ratio * trackWidth)) : 10;

  return (
    <View style={[styles.root, disabled && styles.rootDisabled]}>
      {/* Header: label + absolute color dot & active tier */}
      <View style={styles.headerRow}>
        <Text style={[styles.headerLabel, { color: tokens.textTertiary }]}>
          {strings.flyoutEffortLabel}
        </Text>
        <View style={styles.activeBadge}>
          <View style={[styles.activeDot, { backgroundColor: activeColor }]} />
          <Text
            style={[styles.activeText, { color: tokens.textEmphasis }]}
            numberOfLines={1}
          >
            {displayLabel}
          </Text>
        </View>
      </View>

      {/* Interactive 36px hit-target slider with 12px solid track */}
      <View
        ref={trackRef}
        onLayout={handleLayout}
        onStartShouldSetResponder={() => !disabled}
        onMoveShouldSetResponder={() => !disabled}
        onResponderGrant={startDrag}
        onResponderMove={handleNativeMove}
        onResponderRelease={handleNativeRelease}
        onResponderTerminate={handleNativeRelease}
        style={styles.hitArea}
        {...TRACK_ATTR}
        {...(dragging ? DRAGGING_ATTR : {})}
      >
        {/* Solid track + time-interpolated fill + intermediate recessed stop dots */}
        <View
          pointerEvents="none"
          style={[styles.track, { backgroundColor: tokens.sliderTrack }]}
        >
          <View
            style={[
              styles.fill,
              {
                backgroundColor: activeColor,
                width: fillWidth !== undefined ? fillWidth : `${Math.round(ratio * 100)}%`,
              },
            ]}
          />
          {options.map((opt, idx) => {
            if (idx === 0 || idx === lastIndex) return null;
            const leftPct = `${(idx / lastIndex) * 100}%` as `${number}%`;
            return (
              <View
                key={opt.id}
                style={[
                  styles.stopDot,
                  {
                    left: leftPct,
                    backgroundColor: withAlpha(tokens.panelBg, 0.72),
                  },
                ]}
              />
            );
          })}
        </View>

        {/* Thumb halo + morphing capsule thumb */}
        {trackWidth > 0 ? (
          <View
            pointerEvents="none"
            style={[
              styles.thumbAnchor,
              { left: thumbCenterX },
            ]}
          >
            <View
              style={[
                styles.thumbHalo,
                {
                  width: dragging ? 35 : 29,
                  height: 29,
                  backgroundColor: withAlpha(activeColor, dragging ? 0.28 : 0.2),
                },
              ]}
            />
            <View
              style={[
                styles.thumb,
                {
                  width: dragging ? 27 : 21,
                  height: 21,
                  backgroundColor: activeColor,
                  borderColor: tokens.panelBg,
                },
              ]}
              {...THUMB_ATTR}
            />
          </View>
        ) : null}
      </View>

      {/* Direct tap chips for keyboard/screen-reader accessibility + Faster / Smarter ends */}
      <View style={styles.endsRow}>
        <Text style={[styles.endLabel, { color: tokens.textTertiary }]}>
          {strings.flyoutFaster}
        </Text>
        <View style={styles.stopTapRow}>
          {options.map((opt, idx) => {
            const selected = idx === activeIndex;
            const tierColor = effortTierColor(opt.id, opt.label);
            return (
              <Pressable
                key={opt.id}
                accessibilityRole="button"
                accessibilityLabel={opt.label}
                disabled={disabled}
                onPress={() => commitIndex(idx)}
                style={(state) => [
                  styles.stopMiniBtn,
                  {
                    backgroundColor: selected
                      ? withAlpha(tierColor, 0.14)
                      : isStateHovered(state)
                        ? tokens.hoverBg
                        : "transparent",
                  },
                ]}
              >
                <Text
                  style={[
                    styles.stopMiniText,
                    {
                      color: selected ? tierColor : tokens.textTertiary,
                      fontWeight: selected ? "600" : "400",
                    },
                  ]}
                  numberOfLines={1}
                >
                  {formatShortEffortLabel(opt.id, strings, opt.label)}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={[styles.endLabel, { color: tokens.textTertiary }]}>
          {strings.flyoutSmarter}
        </Text>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  root: {
    gap: 2,
  },
  rootDisabled: {
    opacity: 0.5,
  },
  singleWrap: {
    paddingVertical: 6,
  },
  unsupportedText: {
    fontSize: 11.5,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  headerLabel: {
    fontSize: 11,
    fontWeight: "500",
  },
  activeBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    flexShrink: 1,
  },
  activeDot: {
    width: 6,
    height: 6,
    borderRadius: 9999,
  },
  activeText: {
    fontSize: 12,
    fontWeight: "500",
  },
  hitArea: {
    height: 34,
    justifyContent: "center",
    position: "relative",
  },
  track: {
    height: 12,
    borderRadius: 9999,
    overflow: "hidden",
    position: "relative",
  },
  fill: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    borderRadius: 9999,
  },
  stopDot: {
    position: "absolute",
    top: 3.5,
    width: 5,
    height: 5,
    borderRadius: 9999,
    marginLeft: -2.5,
  },
  thumbAnchor: {
    position: "absolute",
    top: 0,
    bottom: 0,
    width: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  thumbHalo: {
    position: "absolute",
    borderRadius: 9999,
  },
  thumb: {
    borderRadius: 9999,
    borderWidth: 2.5,
  },
  endsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 4,
  },
  endLabel: {
    fontSize: 10,
  },
  stopTapRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    flexWrap: "wrap",
    justifyContent: "center",
    flex: 1,
  },
  stopMiniBtn: {
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 9999,
  },
  stopMiniText: {
    fontSize: 10,
  },
});
