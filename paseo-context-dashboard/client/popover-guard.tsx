import { useLayoutEffect, useRef, type ReactNode } from "react";
import { View } from "react-native";
import { guardDuplicatePopover } from "./web.js";

const POPOVER_GROUP_KEY = "paseo-context-dashboard-popover";

/**
 * Wraps composer-pill popover content so that if Paseo Desktop mounts a duplicate
 * ghost popover at the top-left (0, 0) fallback origin, only the properly anchored
 * popover remains visible.
 */
export function PopoverGuard({
  children,
}: {
  children: ReactNode;
}) {
  const ref = useRef<View | null>(null);

  useLayoutEffect(() => {
    return guardDuplicatePopover(POPOVER_GROUP_KEY, ref.current);
  }, []);

  return (
    <View ref={ref} collapsable={false}>
      {children}
    </View>
  );
}
