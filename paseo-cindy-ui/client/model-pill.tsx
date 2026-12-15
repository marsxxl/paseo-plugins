import {
  type PluginComposerPillItemProps,
  type PluginIconProps,
  useAgent,
} from "@getpaseo/plugin/client";
import { ComposerPill, Icon, ProviderIcon } from "@getpaseo/plugin/client/ui";
import {
  type ComponentType,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
} from "react";
import { Platform, View, type ViewProps } from "react-native";
import { getStrings, resolveLocale } from "./i18n";
import { getBrandSvgIcon, hasCustomCindyIcon } from "./icons";
import { createCindyModelPickerPopover } from "./model-picker-popover";
import {
  compactModelDisplayName,
  formatShortEffortLabel,
  getEngineBrandColor,
  isDarkTheme,
} from "./palette";
import type { CindyRuntimeStore } from "./runtime-store";
import { attachCindyPillPresentScope } from "./web";

/**
 * Web-only marker placed on the Cindy model pill icon wrapper so pure CSS `:has()`
 * and `attachCindyPillPresentScope` / `attachCindyAgentComposerScope` can hide duplicate
 * native Paseo model/thinking buttons ONLY inside composers where this Cindy pill is live
 * (zero MutationObserver, zero New-Workspace impact).
 */
const MODEL_PILL_MARKER = (
  Platform.OS === "web"
    ? { dataSet: { cindyModelPill: "1", tsIgnore: "1", pfdIgnore: "1" } }
    : {}
) as Pick<ViewProps, never>;

interface PillIconStore {
  snapshot: string;
  listeners: Set<() => void>;
}

const useIsoLayoutEffect = Platform.OS === "web" ? useLayoutEffect : useEffect;

/**
 * Creates a declarative Paseo 0.20.3+ `addComposerPillItem` component for Cindy's
 * unified Model & Reasoning Effort pill.
 *
 * - Mounted by Paseo ONLY for visible agent tabs (zero imperative per-agent tracking).
 * - Passes a single stable `ModelPickerPopover` component to `openPopover(...)` so React
 *   never remounts the popover while open, and Paseo's per-mount popover state natively
 *   prevents duplicate ghost popovers.
 * - Keeps a stable per-mount `PillIcon` component so label/model changes never unmount
 *   the `[data-cindy-model-pill="1"]` interlock marker.
 */
export function createCindyModelPillItem(options: {
  store: CindyRuntimeStore;
  hostLocale: string;
  openSettings: () => void;
}): ComponentType<PluginComposerPillItemProps> {
  const { store, hostLocale, openSettings } = options;

  // Created ONCE outside render so `openPopover(ModelPickerPopover)` always receives
  // a stable component identity.
  const ModelPickerPopover = createCindyModelPickerPopover({
    store,
    hostLocale,
    openSettings,
  });

  return function CindyModelPillItem({
    theme,
    agentId,
    openPopover,
  }: PluginComposerPillItemProps) {
    const settings = useSyncExternalStore(store.subscribeSettings, store.getSettings);
    // Subscribe to provider catalog so model labels resolve as soon as providers finish loading.
    useSyncExternalStore(store.subscribeProviders, store.getProviders);

    const liveAgentKey = useAgent(
      agentId,
      (agent) => `${agent.provider}\0${agent.model ?? ""}\0${agent.thinkingOptionId ?? ""}`,
    );

    const subscribeOptimistic = useCallback(
      (onStoreChange: () => void) => {
        if (!agentId) return () => {};
        return store.subscribeAgentChanges((changedId) => {
          if (changedId === agentId) onStoreChange();
        });
      },
      [agentId],
    );
    const optimistic = useSyncExternalStore(
      subscribeOptimistic,
      () => (agentId ? store.getOptimisticAgentPatch(agentId) : null),
      () => null,
    );

    const [liveProvider, liveModelRaw, liveThinkingRaw] = liveAgentKey
      ? liveAgentKey.split("\0")
      : ["", "", ""];
    const liveModel = liveModelRaw || null;
    const liveThinking = liveThinkingRaw || null;

    // Clear optimistic override early once authoritative `useAgent` catches up.
    useEffect(() => {
      if (!optimistic || !agentId || !liveAgentKey) return;
      const providerMatches =
        optimistic.provider === undefined ||
        optimistic.provider.toLowerCase() === liveProvider.toLowerCase();
      const modelMatches =
        optimistic.model === undefined || optimistic.model === liveModel;
      const modelMeta = store.findModelInfo(
        optimistic.provider ?? liveProvider,
        optimistic.model ?? liveModel,
      );
      const defaultThinking = modelMeta?.defaultThinkingOptionId ?? null;
      const thinkingMatches =
        optimistic.thinkingOptionId === undefined ||
        optimistic.thinkingOptionId === liveThinking ||
        (optimistic.thinkingOptionId ?? defaultThinking) === (liveThinking ?? defaultThinking);
      if (providerMatches && modelMatches && thinkingMatches) {
        store.clearOptimisticAgentPatch(agentId);
      }
    }, [optimistic, agentId, liveAgentKey, liveProvider, liveModel, liveThinking]);

    const provider =
      (optimistic && optimistic.provider !== undefined ? optimistic.provider : liveProvider) || "";
    const model =
      optimistic && optimistic.model !== undefined ? optimistic.model : liveModel;
    const thinkingOptionId =
      optimistic && optimistic.thinkingOptionId !== undefined
        ? optimistic.thinkingOptionId
        : liveThinking;

    const dark = isDarkTheme(theme);
    const nextIconSnapshot = `${provider}\0${model ?? ""}\0${dark ? "1" : "0"}`;
    const iconStoreRef = useRef<PillIconStore | null>(null);
    if (!iconStoreRef.current) {
      iconStoreRef.current = {
        snapshot: nextIconSnapshot,
        listeners: new Set(),
      };
    }

    useIsoLayoutEffect(() => {
      const iconStore = iconStoreRef.current;
      if (!iconStore || iconStore.snapshot === nextIconSnapshot) return;
      iconStore.snapshot = nextIconSnapshot;
      for (const listener of Array.from(iconStore.listeners)) {
        listener();
      }
    }, [nextIconSnapshot]);

    // Stable per-mount icon component (reads icon inputs via `iconStoreRef` so it works
    // whether `<ComposerPill>` renders inline or in a host slot/portal, and never remounts).
    const PillIcon = useMemo<ComponentType<PluginIconProps>>(
      () =>
        function CindyModelPillIcon({ size, color }: PluginIconProps) {
          const markerRef = useRef<View | null>(null);
          const rawId = useId();
          const markerId = `cindy-pill-icon-${rawId.replace(/[^a-zA-Z0-9_-]/g, "_")}`;

          const subscribeIcon = useCallback((onStoreChange: () => void) => {
            const iconStore = iconStoreRef.current;
            if (!iconStore) return () => {};
            iconStore.listeners.add(onStoreChange);
            return () => {
              iconStore.listeners.delete(onStoreChange);
            };
          }, []);

          const snapshot = useSyncExternalStore(
            subscribeIcon,
            () => iconStoreRef.current?.snapshot ?? "",
            () => "",
          );

          const [iconProvider, iconModel, darkFlag] = snapshot.split("\0");
          const isDark = darkFlag === "1";
          const pillColor = iconProvider
            ? getEngineBrandColor(iconProvider, isDark, color)
            : color;
          const useNativeProviderIcon =
            Boolean(iconProvider) &&
            !hasCustomCindyIcon(iconProvider, iconModel || null) &&
            typeof ProviderIcon === "function";
          const icon = useNativeProviderIcon
            ? null
            : getBrandSvgIcon(iconProvider || null, iconModel || null, {
                color: pillColor,
                multicolor: true,
                gradientKey: `pill-${rawId}`,
              });

          // Interlock: mark this composer's `message-input-root` ONLY while Cindy's pill is live.
          useIsoLayoutEffect(() => {
            if (Platform.OS !== "web") return;
            return attachCindyPillPresentScope(markerRef.current, markerId);
          }, [markerId]);

          return (
            <View
              ref={markerRef}
              nativeID={markerId}
              style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}
              {...MODEL_PILL_MARKER}
            >
              {useNativeProviderIcon && iconProvider ? (
                <ProviderIcon provider={iconProvider} size={size} color={pillColor} />
              ) : icon ? (
                <Icon icon={icon} size={size} color={pillColor} />
              ) : null}
            </View>
          );
        },
      [],
    );

    const handlePress = useCallback(() => {
      openPopover(ModelPickerPopover);
    }, [openPopover]);

    if (!settings.enableModelPicker) {
      return null;
    }

    const locale = resolveLocale(settings.language, hostLocale);
    const strings = getStrings(locale);
    const modelMeta = store.findModelInfo(provider, model);
    const modelName =
      compactModelDisplayName(model, modelMeta?.label) ||
      provider ||
      strings.modelPillFallback;
    const effortShort = settings.showEffortInPill
      ? formatShortEffortLabel(thinkingOptionId, strings)
      : "";
    const label = effortShort ? `${modelName} · ${effortShort}` : modelName;
    const title = label ? `${strings.modelPillTitle} (${label})` : strings.modelPillTitle;

    return (
      <ComposerPill
        icon={PillIcon}
        label={label}
        title={title}
        onPress={handlePress}
      />
    );
  };
}
