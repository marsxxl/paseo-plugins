import {
  type PluginButtonContentProps,
  type PluginComposer,
  useComposers,
} from "@getpaseo/plugin/client";
import { Icon, ScrollView, TextInput, useToast } from "@getpaseo/plugin/client/ui";
import {
  memo,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Platform, Pressable, StyleSheet, Text, View, type ViewProps } from "react-native";
import { type ModelFavorite, makeFavoriteKey } from "../shared/settings";
import { EffortSlider } from "./effort-slider";
import { type CindyStrings, getStrings, resolveLocale } from "./i18n";
import {
  getBrandSvgIcon,
  getEngineSvgIcon,
  getFastBoltSvgIcon,
  getStarSvgIcon,
} from "./icons";
import {
  type CindySurfaceTokens,
  compactModelDisplayName,
  deriveCindySurfaceTokens,
  effortTierColor,
  formatShortEffortLabel,
  getEngineBrandColor,
  withAlpha,
} from "./palette";
import type {
  CindyRuntimeStore,
  ProviderCatalogEntry,
  ProviderModelInfo,
} from "./runtime-store";
import {
  expandCindyModelPopoverShell,
  guardDuplicateCindyModelPopover,
  isNarrowWebViewport,
  openNativeModelPickerForActiveComposer,
} from "./web";

const TS_IGNORE = (
  Platform.OS === "web" ? { dataSet: { tsIgnore: "1", pfdIgnore: "1" } } : {}
) as Pick<ViewProps, never>;

const POPOVER_ROOT_ATTR = (
  Platform.OS === "web"
    ? { dataSet: { cindyModelPopover: "1", tsIgnore: "1", pfdIgnore: "1" } }
    : {}
) as Pick<ViewProps, never>;

const FLYOUT_ANIM_ATTR = (
  Platform.OS === "web"
    ? { dataSet: { cindyFlyout: "1", tsIgnore: "1", pfdIgnore: "1" } }
    : {}
) as Pick<ViewProps, never>;

const HOVER_ROW = (
  Platform.OS === "web" ? { dataSet: { cindyHoverRow: "1" } } : {}
) as Pick<ViewProps, never>;

function railActiveProps(isActive: boolean, dark: boolean): Pick<ViewProps, never> {
  if (Platform.OS !== "web" || !isActive) return TS_IGNORE;
  return {
    dataSet: { cindyRailActive: dark ? "dark" : "light", tsIgnore: "1", pfdIgnore: "1" },
  } as Pick<ViewProps, never>;
}

function isStateHovered(state: unknown): boolean {
  return Boolean(
    state && typeof state === "object" && (state as { hovered?: boolean }).hovered,
  );
}

type SubTabId = "all" | "recent" | "favorites";

interface FlattenedModelRow {
  readonly key: string;
  readonly provider: string;
  readonly providerLabel: string;
  readonly model: ProviderModelInfo;
  readonly isCurrentEngine: boolean;
}

interface OptimisticSelection {
  readonly provider: string | null;
  readonly modelId: string | null;
  readonly thinkingId: string | null;
  readonly fastMode: boolean | null;
}

function readFastModeOption(composer: PluginComposer | null): boolean | null {
  if (!composer) return null;
  const opts = composer.agent.options;
  if (typeof opts.fast_mode === "boolean") return opts.fast_mode;
  if (typeof opts.fastMode === "boolean") return opts.fastMode;
  return null;
}

function supportsFastMode(provider: string, composer: PluginComposer | null): boolean {
  const p = provider.toLowerCase();
  if (p.includes("codex")) return true;
  if (composer && ("fast_mode" in composer.agent.options || "fastMode" in composer.agent.options)) {
    return true;
  }
  return false;
}

// ============================================================================
// Memoized Single Model Row (isolates re-renders strictly to old/new active rows)
// ============================================================================

const CindyModelRow = memo(function CindyModelRow({
  row,
  favoriteEntry,
  isSelected,
  isInspected,
  isStarred,
  showFlyout,
  locked,
  effectiveEffort,
  showFastBolt,
  showProviderPrefix,
  tokens,
  strings,
  onSelect,
  onToggleStar,
  onOpenParams,
}: {
  row: FlattenedModelRow;
  favoriteEntry?: ModelFavorite;
  isSelected: boolean;
  isInspected: boolean;
  isStarred: boolean;
  showFlyout: boolean;
  locked: boolean;
  effectiveEffort: string | null;
  showFastBolt: boolean;
  showProviderPrefix: boolean;
  tokens: CindySurfaceTokens;
  strings: CindyStrings;
  onSelect: (row: FlattenedModelRow, fav?: ModelFavorite) => void;
  onToggleStar: (row: FlattenedModelRow) => void;
  onOpenParams: (row: FlattenedModelRow) => void;
}) {
  const displayName = compactModelDisplayName(row.model.id, row.model.label);
  const engineColor = getEngineBrandColor(row.provider);
  const effortShort = formatShortEffortLabel(effectiveEffort, strings);
  const subtitle = showProviderPrefix
    ? row.model.description
      ? `${row.providerLabel} · ${row.model.description}`
      : `${row.providerLabel} · ${row.model.id}`
    : (row.model.description ?? row.model.id);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={displayName}
      onPress={() => onSelect(row, favoriteEntry)}
      style={(state) => [
        styles.modelRow,
        {
          backgroundColor: isSelected
            ? tokens.selectedBg
            : state.pressed
              ? tokens.selectedBg
              : isStateHovered(state)
                ? tokens.hoverBg
                : "transparent",
          opacity: locked ? 0.8 : 1,
        },
      ]}
      {...HOVER_ROW}
    >
      {/* Row 1: 18px icon box + 8px gap + name + star + sliders + right-aligned effort pill */}
      <View style={styles.modelRowTop}>
        <View style={styles.modelIconBox}>
          <Icon
            icon={getBrandSvgIcon(row.provider, row.model.id, {
              color: isSelected ? tokens.textEmphasis : tokens.textSecondary,
            })}
            size={13}
            color={isSelected ? tokens.textEmphasis : tokens.textSecondary}
          />
        </View>

        <Text
          numberOfLines={1}
          style={[
            styles.modelName,
            { color: isSelected ? tokens.textEmphasis : tokens.textPrimary },
          ]}
          {...TS_IGNORE}
        >
          {displayName}
        </Text>

        {/* Star button */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={isStarred ? strings.flyoutRemoveFavorite : strings.flyoutAddFavorite}
          hitSlop={4}
          onPress={(e) => {
            e.stopPropagation();
            onToggleStar(row);
          }}
          style={(state) => [
            styles.inlineActionBtn,
            { backgroundColor: isStateHovered(state) ? tokens.chipBg : "transparent" },
          ]}
        >
          <Icon
            icon={getStarSvgIcon(
              isStarred,
              isStarred ? tokens.favoriteStar : tokens.textTertiary,
            )}
            size={12}
            color={isStarred ? tokens.favoriteStar : tokens.textTertiary}
          />
        </Pressable>

        {/* Sliders config button to expand/toggle left parameter flyout */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={strings.flyoutExpandParams}
          hitSlop={4}
          onPress={(e) => {
            e.stopPropagation();
            onOpenParams(row);
          }}
          style={(state) => [
            styles.inlineActionBtn,
            {
              backgroundColor:
                isStateHovered(state) || (showFlyout && isInspected)
                  ? tokens.chipBg
                  : "transparent",
            },
          ]}
        >
          <Icon name="SlidersHorizontal" size={12} color={tokens.textTertiary} />
        </Pressable>

        {/* Right-aligned [EngineMark 12px] Effort [dot] [bolt] pill */}
        <Pressable
          accessibilityRole="button"
          onPress={(e) => {
            e.stopPropagation();
            onOpenParams(row);
          }}
          style={(state) => [
            styles.rightEffortPill,
            {
              backgroundColor:
                isStateHovered(state) || isSelected
                  ? withAlpha(tokens.textEmphasis, tokens.dark ? 0.09 : 0.065)
                  : "transparent",
            },
          ]}
        >
          <Icon
            icon={getEngineSvgIcon(row.provider, row.model.id, { color: engineColor })}
            size={12}
            color={engineColor}
          />
          {effortShort ? (
            <Text
              style={[
                styles.rightEffortText,
                {
                  color: effectiveEffort ? tokens.textSecondary : tokens.textTertiary,
                },
              ]}
              numberOfLines={1}
            >
              {effortShort}
            </Text>
          ) : null}
          {effectiveEffort && row.model.thinkingOptions.length >= 2 ? (
            <View
              style={[
                styles.miniEffortDot,
                { backgroundColor: effortTierColor(effectiveEffort) },
              ]}
            />
          ) : null}
          {showFastBolt ? (
            <Icon
              icon={getFastBoltSvgIcon(tokens.textSecondary)}
              size={10.5}
              color={tokens.textSecondary}
            />
          ) : null}
        </Pressable>
      </View>

      {/* Row 2: pl = 26px (18px icon + 8px gap) exact alignment with model name */}
      <Text
        numberOfLines={1}
        style={[styles.modelRowSub, { color: tokens.textTertiary }]}
        {...TS_IGNORE}
      >
        {subtitle}
      </Text>
    </Pressable>
  );
});

// ============================================================================
// Main Popover Component Factory
// ============================================================================

export function createCindyModelPickerPopover(options: {
  store: CindyRuntimeStore;
  hostLocale: string;
  openSettings: () => void;
}) {
  const { store, hostLocale, openSettings } = options;

  return function CindyModelPickerPopover({
    theme,
    layout,
    close,
    ...ctx
  }: PluginButtonContentProps) {
    const agentId = ctx.context === "agent" ? ctx.agentId : "";
    const composers = useComposers(agentId ? { agentId } : { focused: true });
    const composer = composers[0] ?? null;
    const toast = useToast();

    const settings = useSyncExternalStore(store.subscribeSettings, store.getSettings);
    const providers = useSyncExternalStore(store.subscribeProviders, store.getProviders);
    const trackedAgent = agentId ? store.getAgent(agentId) : null;

    const locale = resolveLocale(settings.language, hostLocale);
    const strings = getStrings(locale);
    const tokens = useMemo(() => deriveCindySurfaceTokens(theme), [theme]);

    const committedProvider = composer?.agent.provider ?? trackedAgent?.provider ?? null;
    const committedModelId = composer?.agent.model ?? trackedAgent?.model ?? null;
    const committedThinkingId =
      composer?.agent.thinking ?? trackedAgent?.thinkingOptionId ?? null;
    const committedFastMode = readFastModeOption(composer);
    const isRunningAgentContext = composer?.context === "agent";

    // Frame-0 optimistic selection (reconciled automatically when host state catches up)
    const [optimistic, setOptimistic] = useState<OptimisticSelection | null>(null);
    const actionSeqRef = useRef(0);

    // Clear optimistic override once committed host state matches (accounting for null/default
    // thinking and unset/false fast_mode semantics so optimistic state never sticks).
    useEffect(() => {
      if (!optimistic) return;
      const providerMatches =
        (optimistic.provider ?? "").toLowerCase() === (committedProvider ?? "").toLowerCase();
      const modelMatches = optimistic.modelId === committedModelId;
      const modelMeta = optimistic.modelId
        ? store.findModelInfo(optimistic.provider, optimistic.modelId)
        : null;
      const defaultThinking = modelMeta?.defaultThinkingOptionId ?? null;
      const thinkingMatches =
        optimistic.thinkingId === committedThinkingId ||
        (optimistic.thinkingId ?? defaultThinking) === (committedThinkingId ?? defaultThinking);
      const fastMatches =
        optimistic.fastMode === committedFastMode ||
        (optimistic.fastMode ?? false) === (committedFastMode ?? false);

      if (providerMatches && modelMatches && thinkingMatches && fastMatches) {
        setOptimistic(null);
      }
    }, [
      optimistic,
      committedProvider,
      committedModelId,
      committedThinkingId,
      committedFastMode,
      providers,
      store,
    ]);

    // Safety fallback: reconcile optimistic selection if host normalizes or rejects silently.
    useEffect(() => {
      if (!optimistic) return;
      const timer = setTimeout(() => {
        setOptimistic(null);
      }, 2_500);
      return () => clearTimeout(timer);
    }, [optimistic]);

    const activeProvider = optimistic ? optimistic.provider : committedProvider;
    const activeModelId = optimistic ? optimistic.modelId : committedModelId;
    const activeThinkingId = optimistic ? optimistic.thinkingId : committedThinkingId;
    const activeFastMode = optimistic ? optimistic.fastMode : committedFastMode;

    // Rail filter: "all" or specific provider id
    const [railFilter, setRailFilter] = useState<string>("all");
    const [subTab, setSubTab] = useState<SubTabId>("all");
    const [searchText, setSearchText] = useState("");
    const [showFlyout, setShowFlyout] = useState<boolean>(
      !layout.compact && settings.showSideFlyoutByDefault,
    );
    const [compactView, setCompactView] = useState<"list" | "params">("list");
    const effectiveCompact = layout.compact || isNarrowWebViewport(720);
    const popoverRootRef = useRef<View | null>(null);
    const rawPopoverId = useId();
    const popoverRootId = `cindy-model-popover-${rawPopoverId.replace(/[^a-zA-Z0-9_-]/g, "_")}`;

    // Pre-paint duplicate ghost popover guard (suppresses Paseo Desktop's unanchored top-left clone)
    // and instance-scoped shell width unblocker so flyout expansion never targets a ghost shell.
    const useIsoLayoutEffect = Platform.OS === "web" ? useLayoutEffect : useEffect;
    useIsoLayoutEffect(() => {
      if (Platform.OS !== "web") return;
      return guardDuplicateCindyModelPopover(popoverRootRef.current, popoverRootId);
    }, [popoverRootId]);

    useIsoLayoutEffect(() => {
      if (Platform.OS !== "web" || effectiveCompact) return;
      const neededWidth = showFlyout ? 684 : 424;
      return expandCindyModelPopoverShell(popoverRootRef.current, popoverRootId, neededWidth);
    }, [effectiveCompact, showFlyout, popoverRootId]);

    const [inspectedKey, setInspectedKey] = useState<string | null>(() =>
      activeProvider && activeModelId ? makeFavoriteKey(activeProvider, activeModelId) : null,
    );

    const favoriteMap = useMemo(() => {
      const map = new Map<string, ModelFavorite>();
      for (const fav of settings.favorites) {
        map.set(fav.key, fav);
      }
      return map;
    }, [settings.favorites]);

    // Decoupled from `favoriteMap` so starring never rebuilds the provider model index
    const allFlattened = useMemo<FlattenedModelRow[]>(() => {
      const list: FlattenedModelRow[] = [];
      for (const entry of providers) {
        const isCurrent =
          !activeProvider || entry.provider.toLowerCase() === activeProvider.toLowerCase();
        for (const model of entry.models) {
          list.push({
            key: makeFavoriteKey(entry.provider, model.id),
            provider: entry.provider,
            providerLabel: entry.label,
            model,
            isCurrentEngine: isCurrent,
          });
        }
      }
      return list;
    }, [providers, activeProvider]);

    const rowByKey = useMemo(() => {
      const map = new Map<string, FlattenedModelRow>();
      for (const r of allFlattened) map.set(r.key, r);
      return map;
    }, [allFlattened]);

    const inspectedRow = useMemo<FlattenedModelRow | null>(() => {
      if (inspectedKey) {
        const match = rowByKey.get(inspectedKey);
        if (match) return match;
      }
      if (activeProvider && activeModelId) {
        const activeMatch = rowByKey.get(makeFavoriteKey(activeProvider, activeModelId));
        if (activeMatch) return activeMatch;
      }
      return allFlattened.find((r) => r.isCurrentEngine) ?? allFlattened[0] ?? null;
    }, [rowByKey, allFlattened, inspectedKey, activeProvider, activeModelId]);

    const queryLower = searchText.trim().toLowerCase();

    const filteredRows = useMemo(() => {
      return allFlattened.filter((row) => {
        if (railFilter !== "all" && row.provider !== railFilter) return false;
        if (queryLower) {
          const hay = `${row.model.label} ${row.model.id} ${row.providerLabel} ${row.provider} ${row.model.description ?? ""}`.toLowerCase();
          if (!hay.includes(queryLower)) return false;
        }
        return true;
      });
    }, [allFlattened, railFilter, queryLower]);

    const favoriteRows = useMemo(() => {
      const rows: Array<{ row: FlattenedModelRow; fav: ModelFavorite }> = [];
      for (const fav of settings.favorites) {
        if (railFilter !== "all" && fav.provider !== railFilter) continue;
        const match = rowByKey.get(fav.key);
        if (!match) continue;
        if (queryLower) {
          const hay = `${match.model.label} ${match.model.id} ${match.providerLabel}`.toLowerCase();
          if (!hay.includes(queryLower)) continue;
        }
        rows.push({ row: match, fav });
      }
      return rows;
    }, [settings.favorites, rowByKey, railFilter, queryLower]);

    const recentRows = useMemo(() => {
      const rows: FlattenedModelRow[] = [];
      for (const rec of settings.recentModels) {
        if (railFilter !== "all" && rec.provider !== railFilter) continue;
        const match = rowByKey.get(makeFavoriteKey(rec.provider, rec.modelId));
        if (!match) continue;
        if (queryLower) {
          const hay = `${match.model.label} ${match.model.id} ${match.providerLabel}`.toLowerCase();
          if (!hay.includes(queryLower)) continue;
        }
        rows.push(match);
      }
      return rows;
    }, [settings.recentModels, rowByKey, railFilter, queryLower]);

    const providerSections = useMemo(() => {
      const byProvider = new Map<string, { entry: ProviderCatalogEntry; rows: FlattenedModelRow[] }>();
      for (const entry of providers) {
        if (railFilter !== "all" && entry.provider !== railFilter) continue;
        byProvider.set(entry.provider, { entry, rows: [] });
      }
      for (const row of filteredRows) {
        byProvider.get(row.provider)?.rows.push(row);
      }
      return Array.from(byProvider.values())
        .filter((s) => s.rows.length > 0)
        .sort((a, b) => {
          const aCurr =
            activeProvider && a.entry.provider.toLowerCase() === activeProvider.toLowerCase() ? 1 : 0;
          const bCurr =
            activeProvider && b.entry.provider.toLowerCase() === activeProvider.toLowerCase() ? 1 : 0;
          return bCurr - aCurr;
        });
    }, [providers, railFilter, filteredRows, activeProvider]);

    // --- 0ms Optimistic Actions with Last-Write-Wins Sequence Guard ---

    const handleOpenNativeProviderPicker = useCallback(
      (providerLabel: string) => {
        if (Platform.OS === "web") {
          close();
          if (openNativeModelPickerForActiveComposer()) {
            return;
          }
        }
        toast.show(strings.toastCrossProviderBlocked(providerLabel), {
          variant: "info",
          durationMs: 3200,
        });
      },
      [close, strings, toast],
    );

    const handleSelectModel = useCallback(
      (row: FlattenedModelRow, applyFavoritePreset?: ModelFavorite) => {
        setInspectedKey(row.key);
        if (!composer) return;

        const sameProvider =
          !activeProvider || row.provider.toLowerCase() === activeProvider.toLowerCase();

        if (!sameProvider && isRunningAgentContext) {
          handleOpenNativeProviderPicker(row.providerLabel);
          return;
        }

        // Resolve target thinking / fastMode up front for instant frame-0 optimistic update
        const presetThinking =
          applyFavoritePreset?.thinkingOptionId &&
          row.model.thinkingOptions.some((o) => o.id === applyFavoritePreset.thinkingOptionId)
            ? applyFavoritePreset.thinkingOptionId
            : null;
        const nextThinking =
          presetThinking ??
          (activeThinkingId && row.model.thinkingOptions.some((o) => o.id === activeThinkingId)
            ? activeThinkingId
            : row.model.defaultThinkingOptionId);
        const nextFast =
          typeof applyFavoritePreset?.fastMode === "boolean" &&
          supportsFastMode(row.provider, composer)
            ? applyFavoritePreset.fastMode
            : activeFastMode;

        const seq = ++actionSeqRef.current;

        // 1. Frame-0 optimistic update (zero wait, zero greyed-out stall)
        setOptimistic({
          provider: row.provider,
          modelId: row.model.id,
          thinkingId: nextThinking,
          fastMode: nextFast,
        });
        if (agentId) {
          store.applyOptimisticAgentPatch(agentId, {
            provider: row.provider,
            model: row.model.id,
            thinkingOptionId: nextThinking,
          });
        }

        // 2. When parameter flyout is collapsed, close popover immediately for crisp 1-click flow
        const shouldAutoClose = !showFlyout && !effectiveCompact;
        if (shouldAutoClose) {
          close();
        }

        // 3. Fire official Paseo composer mutations asynchronously
        void (async () => {
          try {
            if (!sameProvider) {
              await composer.setProvider(row.provider);
            }
            if (seq !== actionSeqRef.current) return;
            await composer.setModel(row.model.id);

            if (presetThinking && seq === actionSeqRef.current) {
              await composer.setThinking(presetThinking);
            }
            if (
              typeof applyFavoritePreset?.fastMode === "boolean" &&
              supportsFastMode(row.provider, composer) &&
              seq === actionSeqRef.current
            ) {
              await composer.setOptions({ fast_mode: applyFavoritePreset.fastMode });
            }

            store.recordRecentModel(row.provider, row.model.id, row.model.label);
          } catch (err) {
            if (seq === actionSeqRef.current) {
              setOptimistic(null);
              if (agentId) {
                store.applyOptimisticAgentPatch(agentId, {
                  provider: committedProvider ?? undefined,
                  model: committedModelId,
                  thinkingOptionId: committedThinkingId,
                });
              }
              toast.error(
                strings.toastSwitchFailed(err instanceof Error ? err.message : String(err)),
              );
            }
          }
        })();
      },
      [
        composer,
        activeProvider,
        activeThinkingId,
        activeFastMode,
        isRunningAgentContext,
        handleOpenNativeProviderPicker,
        agentId,
        showFlyout,
        effectiveCompact,
        close,
        store,
        committedProvider,
        committedModelId,
        committedThinkingId,
        strings,
        toast,
      ],
    );

    const handleSelectEffort = useCallback(
      (row: FlattenedModelRow, optionId: string) => {
        if (!composer) return;
        const isRowActive =
          activeProvider?.toLowerCase() === row.provider.toLowerCase() &&
          activeModelId === row.model.id;

        if (
          !isRowActive &&
          activeProvider &&
          row.provider.toLowerCase() !== activeProvider.toLowerCase() &&
          isRunningAgentContext
        ) {
          if (favoriteMap.has(row.key)) {
            store.updateFavoritePreset(row.provider, row.model.id, {
              thinkingOptionId: optionId,
            });
          }
          handleOpenNativeProviderPicker(row.providerLabel);
          return;
        }

        const seq = ++actionSeqRef.current;

        // Frame-0 optimistic color + pill update
        setOptimistic({
          provider: row.provider,
          modelId: row.model.id,
          thinkingId: optionId,
          fastMode: activeFastMode,
        });
        if (agentId) {
          store.applyOptimisticAgentPatch(agentId, {
            provider: row.provider,
            model: row.model.id,
            thinkingOptionId: optionId,
          });
        }

        void (async () => {
          try {
            if (!isRowActive) {
              if (activeProvider && row.provider.toLowerCase() !== activeProvider.toLowerCase()) {
                await composer.setProvider(row.provider);
              }
              if (seq !== actionSeqRef.current) return;
              await composer.setModel(row.model.id);
            }
            if (seq !== actionSeqRef.current) return;
            await composer.setThinking(optionId);
            store.updateFavoritePreset(row.provider, row.model.id, {
              thinkingOptionId: optionId,
            });
          } catch (err) {
            if (seq === actionSeqRef.current) {
              setOptimistic(null);
              if (agentId) {
                store.applyOptimisticAgentPatch(agentId, {
                  provider: committedProvider ?? undefined,
                  model: committedModelId,
                  thinkingOptionId: committedThinkingId,
                });
              }
              toast.error(
                strings.toastSwitchFailed(err instanceof Error ? err.message : String(err)),
              );
            }
          }
        })();
      },
      [
        composer,
        activeProvider,
        activeModelId,
        activeFastMode,
        isRunningAgentContext,
        handleOpenNativeProviderPicker,
        favoriteMap,
        agentId,
        store,
        committedProvider,
        committedModelId,
        committedThinkingId,
        strings,
        toast,
      ],
    );

    const handleToggleFast = useCallback(
      (row: FlattenedModelRow, nextFast: boolean) => {
        if (!composer) return;
        const isRowActive =
          activeProvider?.toLowerCase() === row.provider.toLowerCase() &&
          activeModelId === row.model.id;
        const sameProvider =
          !activeProvider || row.provider.toLowerCase() === activeProvider.toLowerCase();

        // Guard: never mutate an active agent of a different provider (e.g., active Claude agent
        // when inspecting a Codex model), and never mutate composer options for an inactive row.
        if (!sameProvider && isRunningAgentContext) {
          if (favoriteMap.has(row.key)) {
            store.updateFavoritePreset(row.provider, row.model.id, { fastMode: nextFast });
          }
          handleOpenNativeProviderPicker(row.providerLabel);
          return;
        }
        if (!isRowActive) {
          if (favoriteMap.has(row.key)) {
            store.updateFavoritePreset(row.provider, row.model.id, { fastMode: nextFast });
          }
          return;
        }

        const seq = ++actionSeqRef.current;
        setOptimistic({
          provider: activeProvider,
          modelId: activeModelId,
          thinkingId: activeThinkingId,
          fastMode: nextFast,
        });
        void (async () => {
          try {
            await composer.setOptions({ fast_mode: nextFast });
            store.updateFavoritePreset(row.provider, row.model.id, { fastMode: nextFast });
          } catch (err) {
            if (seq === actionSeqRef.current) {
              setOptimistic(null);
              toast.error(
                strings.toastSwitchFailed(err instanceof Error ? err.message : String(err)),
              );
            }
          }
        })();
      },
      [
        composer,
        activeProvider,
        activeModelId,
        activeThinkingId,
        isRunningAgentContext,
        handleOpenNativeProviderPicker,
        favoriteMap,
        store,
        strings,
        toast,
      ],
    );

    const handleResetInspected = useCallback(
      (row: FlattenedModelRow, isRowActive: boolean) => {
        if (isRowActive) {
          if (row.model.defaultThinkingOptionId) {
            handleSelectEffort(row, row.model.defaultThinkingOptionId);
          }
          return;
        }
        // When inspecting an inactive model, only reset its saved favorite preset in place —
        // never silently switch the active agent's model.
        if (favoriteMap.has(row.key)) {
          store.updateFavoritePreset(row.provider, row.model.id, {
            thinkingOptionId: row.model.defaultThinkingOptionId,
            fastMode: null,
          });
        }
      },
      [handleSelectEffort, favoriteMap, store],
    );

    const handleToggleStar = useCallback(
      (row: FlattenedModelRow) => {
        const isCurrent =
          activeProvider?.toLowerCase() === row.provider.toLowerCase() &&
          activeModelId === row.model.id;
        const added = store.toggleFavoriteModel({
          provider: row.provider,
          modelId: row.model.id,
          label: row.model.label,
          thinkingOptionId: isCurrent
            ? activeThinkingId
            : row.model.defaultThinkingOptionId,
          fastMode: isCurrent ? activeFastMode : null,
        });
        const label = compactModelDisplayName(row.model.id, row.model.label);
        toast.show(
          added ? strings.toastFavoriteSaved(label) : strings.toastFavoriteRemoved(label),
          { durationMs: 1400 },
        );
      },
      [activeProvider, activeModelId, activeThinkingId, activeFastMode, store, strings, toast],
    );

    const handleToggleNativeButtons = useCallback(() => {
      const nextHidden = store.toggleHideNativeModelControls();
      toast.show(nextHidden ? strings.toastNativeHidden : strings.toastNativeRestored, {
        variant: "info",
        durationMs: 2000,
      });
    }, [store, strings, toast]);

    const openRowParams = useCallback(
      (row: FlattenedModelRow) => {
        if (effectiveCompact) {
          setInspectedKey(row.key);
          setCompactView("params");
          return;
        }
        if (showFlyout && inspectedKey === row.key) {
          setShowFlyout(false);
          return;
        }
        setInspectedKey(row.key);
        setShowFlyout(true);
      },
      [effectiveCompact, showFlyout, inspectedKey],
    );

    // --- Sub-Renderers ---

    const renderFlyout = () => {
      if (!inspectedRow) return null;
      const isRowActive =
        activeProvider?.toLowerCase() === inspectedRow.provider.toLowerCase() &&
        activeModelId === inspectedRow.model.id;
      const favEntry = favoriteMap.get(inspectedRow.key);
      const isStarred = Boolean(favEntry);
      const effectiveEffortId = isRowActive
        ? activeThinkingId
        : (favEntry?.thinkingOptionId ?? inspectedRow.model.defaultThinkingOptionId);
      const isEffortCustomized =
        Boolean(effectiveEffortId) &&
        effectiveEffortId !== inspectedRow.model.defaultThinkingOptionId;
      const isFastCustomized = !isRowActive && favEntry?.fastMode === true;
      const isCustomized = isEffortCustomized || isFastCustomized;
      const canReset =
        (isRowActive && isEffortCustomized && Boolean(inspectedRow.model.defaultThinkingOptionId)) ||
        (!isRowActive && isStarred && isCustomized);
      const canFast = supportsFastMode(inspectedRow.provider, isRowActive ? composer : null);
      const isCrossProviderRunning = !inspectedRow.isCurrentEngine && isRunningAgentContext;
      const fastDisabled = !composer || (!isRowActive && !isStarred && !isCrossProviderRunning);
      const effectiveFast = isRowActive
        ? activeFastMode === true
        : favEntry?.fastMode === true;

      return (
        <View
          style={[
            styles.flyoutCard,
            effectiveCompact ? styles.flyoutCardCompact : null,
            {
              backgroundColor: tokens.panelBg,
              borderColor: tokens.border,
            },
          ]}
          {...FLYOUT_ANIM_ATTR}
        >
          {effectiveCompact ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => setCompactView("list")}
              style={styles.compactBackBtn}
            >
              <Icon name="ChevronLeft" size={14} color={tokens.textSecondary} />
              <Text style={[styles.compactBackText, { color: tokens.textSecondary }]}>
                {strings.tabAll}
              </Text>
            </Pressable>
          ) : null}

          {/* Title + Favorite Star + Close */}
          <View style={styles.flyoutHead}>
            <View style={styles.flyoutHeadText}>
              <Text
                style={[styles.flyoutTitle, { color: tokens.textEmphasis }]}
                numberOfLines={2}
                {...TS_IGNORE}
              >
                {compactModelDisplayName(inspectedRow.model.id, inspectedRow.model.label)}
              </Text>
              <Text
                style={[styles.flyoutMeta, { color: tokens.textSecondary }]}
                numberOfLines={1}
                {...TS_IGNORE}
              >
                {inspectedRow.providerLabel} · {inspectedRow.model.id}
              </Text>
            </View>
            <View style={styles.flyoutHeadActions}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={isStarred ? strings.flyoutRemoveFavorite : strings.flyoutAddFavorite}
                onPress={() => handleToggleStar(inspectedRow)}
                style={(state) => [
                  styles.starIconBtn,
                  { backgroundColor: isStateHovered(state) ? tokens.hoverBg : "transparent" },
                ]}
              >
                <Icon
                  icon={getStarSvgIcon(
                    isStarred,
                    isStarred ? tokens.favoriteStar : tokens.textTertiary,
                  )}
                  size={15}
                  color={isStarred ? tokens.favoriteStar : tokens.textTertiary}
                />
              </Pressable>
              {!effectiveCompact ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={strings.flyoutCloseParams}
                  onPress={() => setShowFlyout(false)}
                  style={(state) => [
                    styles.starIconBtn,
                    { backgroundColor: isStateHovered(state) ? tokens.hoverBg : "transparent" },
                  ]}
                >
                  <Icon name="X" size={14} color={tokens.textTertiary} />
                </Pressable>
              ) : null}
            </View>
          </View>

          {/* Absolute-Tier EffortSlider */}
          <EffortSlider
            options={inspectedRow.model.thinkingOptions}
            valueId={effectiveEffortId}
            disabled={!composer}
            tokens={tokens}
            strings={strings}
            onSelect={(optId) => handleSelectEffort(inspectedRow, optId)}
          />

          {/* Speed Segmented Control */}
          {canFast ? (
            <View style={styles.flyoutBlock}>
              <Text style={[styles.flyoutSectionLabel, { color: tokens.textTertiary }]}>
                {strings.flyoutSpeedLabel}
              </Text>
              <View
                style={[
                  styles.segControl,
                  fastDisabled && { opacity: 0.5 },
                  { backgroundColor: tokens.chipBg, borderColor: tokens.border },
                ]}
              >
                <Pressable
                  accessibilityRole="button"
                  disabled={fastDisabled}
                  onPress={() => handleToggleFast(inspectedRow, false)}
                  style={[styles.segItem, !effectiveFast && { backgroundColor: tokens.cardBg }]}
                >
                  <Text
                    style={[
                      styles.segText,
                      {
                        color: !effectiveFast ? tokens.textEmphasis : tokens.textSecondary,
                        fontWeight: !effectiveFast ? "500" : "400",
                      },
                    ]}
                  >
                    {strings.speedStandard}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  disabled={fastDisabled}
                  onPress={() => handleToggleFast(inspectedRow, true)}
                  style={[styles.segItem, effectiveFast && { backgroundColor: tokens.cardBg }]}
                >
                  <Text
                    style={[
                      styles.segText,
                      {
                        color: effectiveFast ? tokens.textEmphasis : tokens.textSecondary,
                        fontWeight: effectiveFast ? "500" : "400",
                      },
                    ]}
                  >
                    {strings.speedFast}
                  </Text>
                </Pressable>
              </View>
            </View>
          ) : null}

          {/* Engine / Provider Identity Block */}
          <View style={styles.flyoutBlock}>
            <Text style={[styles.flyoutSectionLabel, { color: tokens.textTertiary }]}>
              {strings.flyoutEngineLabel}
            </Text>
            <View style={styles.engineList}>
              {providers.map((p) => {
                const isThis = p.provider === inspectedRow.provider;
                const isSessionProvider =
                  activeProvider && p.provider.toLowerCase() === activeProvider.toLowerCase();
                const brandColor = getEngineBrandColor(p.provider);
                return (
                  <Pressable
                    key={p.provider}
                    accessibilityRole="button"
                    onPress={() => {
                      setRailFilter(p.provider);
                      const first = p.models[0];
                      if (first) setInspectedKey(makeFavoriteKey(p.provider, first.id));
                    }}
                    style={(state) => [
                      styles.engineRow,
                      {
                        backgroundColor: isThis
                          ? tokens.selectedBg
                          : isStateHovered(state)
                            ? tokens.hoverBg
                            : "transparent",
                      },
                    ]}
                  >
                    <Icon
                      icon={getEngineSvgIcon(p.provider, undefined, { color: brandColor })}
                      size={13}
                      color={brandColor}
                    />
                    <Text
                      style={[
                        styles.engineRowText,
                        {
                          color: isThis ? tokens.textEmphasis : tokens.textPrimary,
                          fontWeight: isThis ? "500" : "400",
                        },
                      ]}
                      numberOfLines={1}
                      {...TS_IGNORE}
                    >
                      {p.label}
                    </Text>
                    <Text style={[styles.engineTag, { color: tokens.textTertiary }]}>
                      {isSessionProvider ? strings.engineCurrentTag : strings.engineOtherTag}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {inspectedRow.model.description ? (
            <Text
              style={[styles.flyoutDesc, { color: tokens.textSecondary }]}
              numberOfLines={3}
              {...TS_IGNORE}
            >
              {inspectedRow.model.description}
            </Text>
          ) : null}

          {/* Constant-height Three-State Footer */}
          <View style={[styles.flyoutFooter, { borderTopColor: tokens.border }]}>
            <Text style={[styles.flyoutFooterLabel, { color: tokens.textTertiary }]}>
              {isStarred
                ? strings.flyoutFavoriteCopy
                : isCustomized
                  ? strings.flyoutCustomized
                  : strings.flyoutRecommended}
            </Text>
            {canReset ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => handleResetInspected(inspectedRow, isRowActive)}
              >
                <Text style={[styles.flyoutFooterAction, { color: tokens.textPrimary }]}>
                  {strings.flyoutResetDefault}
                </Text>
              </Pressable>
            ) : !isRowActive && inspectedRow.isCurrentEngine ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => handleSelectModel(inspectedRow, favEntry)}
              >
                <Text style={[styles.flyoutFooterAction, { color: tokens.textPrimary }]}>
                  {strings.engineCurrentTag}
                </Text>
              </Pressable>
            ) : !isRowActive && isCrossProviderRunning ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => handleOpenNativeProviderPicker(inspectedRow.providerLabel)}
              >
                <Text style={[styles.flyoutFooterAction, { color: tokens.textPrimary }]}>
                  {strings.engineOtherTag} ↗
                </Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      );
    };

    const renderRowItem = (
      row: FlattenedModelRow,
      sectionPrefix: string,
      favoriteEntry?: ModelFavorite,
    ) => {
      const isSelected =
        activeProvider?.toLowerCase() === row.provider.toLowerCase() &&
        activeModelId === row.model.id;
      const effectiveEffort = isSelected
        ? activeThinkingId
        : (favoriteEntry?.thinkingOptionId ?? row.model.defaultThinkingOptionId);
      const showFastBolt =
        (isSelected && activeFastMode === true) ||
        (!isSelected && favoriteEntry?.fastMode === true);

      return (
        <CindyModelRow
          key={`${sectionPrefix}:${row.key}`}
          row={row}
          favoriteEntry={favoriteEntry}
          isSelected={isSelected}
          isInspected={inspectedRow?.key === row.key}
          isStarred={favoriteMap.has(row.key)}
          showFlyout={showFlyout}
          locked={!row.isCurrentEngine && isRunningAgentContext}
          effectiveEffort={effectiveEffort}
          showFastBolt={showFastBolt}
          showProviderPrefix={railFilter === "all"}
          tokens={tokens}
          strings={strings}
          onSelect={handleSelectModel}
          onToggleStar={handleToggleStar}
          onOpenParams={openRowParams}
        />
      );
    };

    const renderMainPanel = () => (
      <View
        style={[
          styles.mainPanel,
          effectiveCompact ? styles.mainPanelCompact : null,
          {
            backgroundColor: tokens.panelBg,
            borderColor: tokens.border,
          },
        ]}
      >
        {/* 48px Left Source Rail */}
        <View style={[styles.rail, { borderRightColor: tokens.border }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={strings.tabAll}
            onPress={() => setRailFilter("all")}
            style={(state) => [
              styles.railBtn,
              {
                backgroundColor:
                  railFilter === "all"
                    ? tokens.ctaBg
                    : isStateHovered(state)
                      ? tokens.hoverBg
                      : "transparent",
              },
            ]}
            {...railActiveProps(railFilter === "all", tokens.dark)}
          >
            <Icon
              name="LayoutGrid"
              size={15}
              color={railFilter === "all" ? tokens.ctaFg : tokens.textTertiary}
            />
          </Pressable>

          <View style={[styles.railDivider, { backgroundColor: tokens.border }]} />

          {providers.map((entry) => {
            const active = railFilter === entry.provider;
            const iconColor = active ? tokens.ctaFg : tokens.textTertiary;
            return (
              <Pressable
                key={entry.provider}
                accessibilityRole="button"
                accessibilityLabel={entry.label}
                onPress={() => {
                  setRailFilter(entry.provider);
                  setSubTab("all");
                }}
                style={(state) => [
                  styles.railBtn,
                  {
                    backgroundColor: active
                      ? tokens.ctaBg
                      : isStateHovered(state)
                        ? tokens.hoverBg
                        : "transparent",
                  },
                ]}
                {...railActiveProps(active, tokens.dark)}
              >
                <Icon
                  icon={getBrandSvgIcon(entry.provider, undefined, { color: iconColor })}
                  size={15}
                  color={iconColor}
                />
                {activeProvider?.toLowerCase() === entry.provider.toLowerCase() ? (
                  <View
                    style={[
                      styles.railActiveIndicator,
                      {
                        backgroundColor: active
                          ? tokens.ctaFg
                          : getEngineBrandColor(entry.provider),
                      },
                    ]}
                  />
                ) : null}
              </Pressable>
            );
          })}
        </View>

        {/* Right Content Column: Accordion SubTabs + Search + Grouped Model List + Footer */}
        <View style={styles.mainContent}>
          {!queryLower ? (
            <View style={[styles.subTabsBar, { borderBottomColor: tokens.border }]}>
              {(
                [
                  { id: "all" as const, icon: "Layers", label: strings.tabAll },
                  { id: "recent" as const, icon: "Clock", label: strings.tabRecent },
                  { id: "favorites" as const, icon: "Star", label: strings.tabFavorites },
                ] as const
              ).map((tab) => {
                const isActive = subTab === tab.id;
                const showLabel = isActive || effectiveCompact;
                return (
                  <Pressable
                    key={tab.id}
                    accessibilityRole="button"
                    accessibilityLabel={tab.label}
                    onPress={() => setSubTab(tab.id)}
                    style={(state) => [
                      styles.subTabBtn,
                      {
                        backgroundColor: isActive
                          ? tokens.hoverBg
                          : isStateHovered(state)
                            ? tokens.chipBg
                            : "transparent",
                        paddingHorizontal: showLabel ? 10 : 7,
                      },
                    ]}
                  >
                    <Icon
                      name={tab.icon}
                      size={12.5}
                      color={isActive ? tokens.textEmphasis : tokens.textTertiary}
                    />
                    {showLabel ? (
                      <Text
                        style={[
                          styles.subTabLabel,
                          {
                            color: isActive ? tokens.textEmphasis : tokens.textSecondary,
                            fontWeight: isActive ? "500" : "400",
                          },
                        ]}
                      >
                        {tab.label}
                      </Text>
                    ) : null}
                  </Pressable>
                );
              })}

              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  if (effectiveCompact) {
                    setCompactView("params");
                  } else {
                    setShowFlyout((v) => !v);
                  }
                }}
                style={(state) => [
                  styles.flyoutToggleBtn,
                  { backgroundColor: isStateHovered(state) ? tokens.hoverBg : "transparent" },
                ]}
              >
                <Text style={[styles.flyoutToggleText, { color: tokens.textTertiary }]}>
                  {!effectiveCompact && showFlyout
                    ? strings.flyoutCloseParams
                    : strings.flyoutExpandParams}
                </Text>
              </Pressable>
            </View>
          ) : null}

          <ScrollView
            style={styles.listScroll}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
          >
            <View
              style={[
                styles.searchBox,
                { backgroundColor: tokens.cardBg, borderColor: tokens.border },
              ]}
            >
              <Icon name="Search" size={12.5} color={tokens.textTertiary} />
              <TextInput
                value={searchText}
                onChangeText={setSearchText}
                placeholder={strings.searchModelsPlaceholder}
                placeholderTextColor={tokens.textTertiary}
                style={[styles.searchInput, { color: tokens.textPrimary }]}
              />
              {searchText ? (
                <Pressable accessibilityRole="button" onPress={() => setSearchText("")} hitSlop={6}>
                  <Icon name="X" size={12} color={tokens.textTertiary} />
                </Pressable>
              ) : null}
            </View>

            {isRunningAgentContext &&
            railFilter !== "all" &&
            activeProvider &&
            railFilter.toLowerCase() !== activeProvider.toLowerCase() ? (
              <View
                style={[
                  styles.engineNotice,
                  { backgroundColor: tokens.chipBg, borderColor: tokens.border },
                ]}
              >
                <View style={styles.engineNoticeRow}>
                  <Icon name="ArrowLeftRight" size={12} color={tokens.textSecondary} />
                  <Text style={[styles.engineNoticeText, { color: tokens.textSecondary }]}>
                    {strings.engineLockedHint}
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    const targetEntry = providers.find((p) => p.provider === railFilter);
                    handleOpenNativeProviderPicker(targetEntry?.label ?? railFilter);
                  }}
                  style={(state) => [
                    styles.engineNoticeBtn,
                    {
                      backgroundColor: isStateHovered(state) ? tokens.hoverBg : tokens.cardBg,
                      borderColor: tokens.border,
                    },
                  ]}
                >
                  <Text style={[styles.engineNoticeBtnText, { color: tokens.textPrimary }]}>
                    {strings.switchViaNativePicker}
                  </Text>
                </Pressable>
              </View>
            ) : null}

            {subTab === "favorites" && !queryLower ? (
              favoriteRows.length === 0 ? (
                <View style={styles.emptyBox}>
                  <Text style={[styles.emptyText, { color: tokens.textTertiary }]}>
                    {strings.emptyFavorites}
                  </Text>
                </View>
              ) : (
                favoriteRows.map(({ row, fav }) => renderRowItem(row, "fav-tab", fav))
              )
            ) : subTab === "recent" && !queryLower ? (
              recentRows.length === 0 ? (
                <View style={styles.emptyBox}>
                  <Text style={[styles.emptyText, { color: tokens.textTertiary }]}>
                    {strings.emptyRecent}
                  </Text>
                </View>
              ) : (
                recentRows.map((row) =>
                  renderRowItem(row, "recent-tab", favoriteMap.get(row.key)),
                )
              )
            ) : (
              <>
                {favoriteRows.length > 0 ? (
                  <View style={styles.groupBlock}>
                    <View style={styles.groupHead}>
                      <Text style={[styles.groupTitle, { color: tokens.textSecondary }]}>
                        {strings.groupFavorites}
                      </Text>
                      <Text style={[styles.groupMeta, { color: tokens.textTertiary }]}>
                        {strings.groupFavoritesHint}
                      </Text>
                    </View>
                    {favoriteRows.map(({ row, fav }) => renderRowItem(row, "fav", fav))}
                  </View>
                ) : null}

                {providerSections.length === 0 ? (
                  <View style={styles.emptyBox}>
                    <Text style={[styles.emptyText, { color: tokens.textTertiary }]}>
                      {strings.emptyModels}
                    </Text>
                  </View>
                ) : (
                  providerSections.map(({ entry, rows }) => {
                    const isCurr =
                      activeProvider &&
                      entry.provider.toLowerCase() === activeProvider.toLowerCase();
                    return (
                      <View key={entry.provider} style={styles.groupBlock}>
                        <View style={styles.groupHead}>
                          <Text
                            style={[styles.groupTitle, { color: tokens.textSecondary }]}
                            {...TS_IGNORE}
                          >
                            {entry.label}
                          </Text>
                          {isCurr ? (
                            <Text style={[styles.groupMeta, { color: tokens.textTertiary }]}>
                              {strings.groupCurrentEngine}
                            </Text>
                          ) : isRunningAgentContext ? (
                            <Pressable
                              accessibilityRole="button"
                              hitSlop={4}
                              onPress={() => handleOpenNativeProviderPicker(entry.label)}
                            >
                              <Text style={[styles.groupMetaAction, { color: tokens.textSecondary }]}>
                                {strings.engineOtherTag} ↗
                              </Text>
                            </Pressable>
                          ) : (
                            <Text style={[styles.groupMeta, { color: tokens.textTertiary }]}>
                              {`${rows.length}`}
                            </Text>
                          )}
                        </View>
                        {rows.map((row) => renderRowItem(row, `prov-${entry.provider}`))}
                      </View>
                    );
                  })
                )}
              </>
            )}
          </ScrollView>

          {/* Footer: Quick restore/hide native model button + open settings */}
          <View style={[styles.footer, { borderTopColor: tokens.border }]}>
            {Platform.OS === "web" ? (
              <Pressable
                accessibilityRole="button"
                onPress={handleToggleNativeButtons}
                style={(state) => [
                  styles.footerBtn,
                  { backgroundColor: isStateHovered(state) ? tokens.hoverBg : "transparent" },
                ]}
              >
                <Icon
                  name={settings.hideNativeModelControls ? "Eye" : "EyeOff"}
                  size={12}
                  color={tokens.textSecondary}
                />
                <Text style={[styles.footerBtnText, { color: tokens.textSecondary }]}>
                  {settings.hideNativeModelControls
                    ? strings.footerShowNative
                    : strings.footerHideNative}
                </Text>
              </Pressable>
            ) : (
              <View />
            )}

            <Pressable
              accessibilityRole="button"
              onPress={() => {
                close();
                openSettings();
              }}
              style={(state) => [
                styles.footerBtn,
                { backgroundColor: isStateHovered(state) ? tokens.hoverBg : "transparent" },
              ]}
            >
              <Icon name="Settings" size={12} color={tokens.textSecondary} />
              <Text style={[styles.footerBtnText, { color: tokens.textSecondary }]}>
                {strings.footerSettings}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    );

    return (
      <View
        ref={popoverRootRef}
        nativeID={popoverRootId}
        collapsable={false}
        style={effectiveCompact ? styles.compactContainer : styles.desktopRow}
        {...POPOVER_ROOT_ATTR}
      >
        {effectiveCompact ? (
          compactView === "params" ? (
            renderFlyout()
          ) : (
            renderMainPanel()
          )
        ) : (
          <>
            {showFlyout ? renderFlyout() : null}
            {renderMainPanel()}
          </>
        )}
      </View>
    );
  };
}

const styles = StyleSheet.create({
  desktopRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
  },
  compactContainer: {
    width: "100%",
  },
  flyoutCard: {
    width: 256,
    maxHeight: 432,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 13,
    gap: 10,
  },
  flyoutCardCompact: {
    width: 344,
    maxWidth: "100%",
    maxHeight: undefined,
  },
  compactBackBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginBottom: 2,
  },
  compactBackText: {
    fontSize: 12,
    fontWeight: "500",
  },
  flyoutHead: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 8,
  },
  flyoutHeadText: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  flyoutHeadActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    flexShrink: 0,
  },
  flyoutTitle: {
    fontSize: 14,
    fontWeight: "600",
    lineHeight: 18,
  },
  flyoutMeta: {
    fontSize: 11,
    lineHeight: 15,
  },
  starIconBtn: {
    width: 26,
    height: 26,
    borderRadius: 9999,
    alignItems: "center",
    justifyContent: "center",
  },
  flyoutBlock: {
    gap: 5,
  },
  flyoutSectionLabel: {
    fontSize: 11,
    fontWeight: "500",
  },
  segControl: {
    flexDirection: "row",
    borderRadius: 9999,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 2,
    gap: 2,
  },
  segItem: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 4,
    borderRadius: 9999,
  },
  segText: {
    fontSize: 11.5,
  },
  engineList: {
    gap: 2,
  },
  engineRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingHorizontal: 8,
    paddingVertical: 5.5,
    borderRadius: 8,
  },
  engineRowText: {
    flex: 1,
    fontSize: 12,
    minWidth: 0,
  },
  engineTag: {
    fontSize: 10.5,
  },
  flyoutDesc: {
    fontSize: 11.5,
    lineHeight: 16,
  },
  flyoutFooter: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 24,
  },
  flyoutFooterLabel: {
    fontSize: 11,
  },
  flyoutFooterAction: {
    fontSize: 11.5,
    fontWeight: "500",
  },
  mainPanel: {
    width: 396,
    height: 432,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    overflow: "hidden",
  },
  mainPanelCompact: {
    width: 360,
    maxWidth: "100%",
    height: 420,
  },
  rail: {
    width: 48,
    borderRightWidth: StyleSheet.hairlineWidth,
    paddingVertical: 8,
    paddingHorizontal: 6,
    alignItems: "center",
    gap: 3,
  },
  railBtn: {
    width: 34,
    height: 36,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  railDivider: {
    width: 22,
    height: StyleSheet.hairlineWidth,
    marginVertical: 3,
  },
  railActiveIndicator: {
    position: "absolute",
    bottom: 3,
    width: 12,
    height: 2.5,
    borderRadius: 9999,
  },
  mainContent: {
    flex: 1,
    minWidth: 0,
  },
  subTabsBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 7,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  subTabBtn: {
    height: 26,
    borderRadius: 9999,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  subTabLabel: {
    fontSize: 11.5,
  },
  flyoutToggleBtn: {
    marginLeft: "auto",
    paddingHorizontal: 7,
    paddingVertical: 4,
    borderRadius: 9999,
  },
  flyoutToggleText: {
    fontSize: 11,
    fontWeight: "500",
  },
  listScroll: {
    flex: 1,
  },
  listContent: {
    padding: 8,
    gap: 4,
  },
  searchBox: {
    height: 30,
    borderRadius: 9999,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 4,
  },
  searchInput: {
    flex: 1,
    fontSize: 12,
    paddingVertical: 0,
    minWidth: 0,
  },
  engineNotice: {
    flexDirection: "column",
    alignItems: "stretch",
    gap: 6,
    paddingHorizontal: 9,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 4,
  },
  engineNoticeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  engineNoticeText: {
    flex: 1,
    fontSize: 11,
    lineHeight: 15,
  },
  engineNoticeBtn: {
    alignSelf: "flex-start",
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 9999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  engineNoticeBtnText: {
    fontSize: 11,
    fontWeight: "500",
  },
  groupBlock: {
    gap: 2,
    marginBottom: 4,
  },
  groupHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 9,
    paddingTop: 5,
    paddingBottom: 2,
  },
  groupTitle: {
    fontSize: 11,
    fontWeight: "500",
  },
  groupMeta: {
    fontSize: 10.5,
  },
  groupMetaAction: {
    fontSize: 10.5,
    fontWeight: "500",
  },
  modelRow: {
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 7,
    gap: 1.5,
  },
  modelRowTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minWidth: 0,
  },
  modelIconBox: {
    width: 18,
    height: 18,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  modelName: {
    flex: 1,
    fontSize: 13,
    fontWeight: "500",
    lineHeight: 18,
    minWidth: 0,
  },
  inlineActionBtn: {
    width: 22,
    height: 22,
    borderRadius: 9999,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  rightEffortPill: {
    height: 23,
    paddingHorizontal: 7,
    borderRadius: 9999,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    flexShrink: 0,
  },
  rightEffortText: {
    fontSize: 11,
  },
  miniEffortDot: {
    width: 5,
    height: 5,
    borderRadius: 9999,
  },
  modelRowSub: {
    paddingLeft: 26,
    fontSize: 11,
    lineHeight: 15,
  },
  emptyBox: {
    paddingVertical: 28,
    paddingHorizontal: 14,
    alignItems: "center",
  },
  emptyText: {
    fontSize: 12,
    textAlign: "center",
  },
  footer: {
    height: 36,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  footerBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 7,
    paddingVertical: 4,
    borderRadius: 9999,
  },
  footerBtnText: {
    fontSize: 11.5,
    fontWeight: "500",
  },
});
