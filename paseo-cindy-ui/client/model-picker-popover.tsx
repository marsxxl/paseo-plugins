import {
  type PluginComposer,
  type PluginComposerPillPopoverProps,
  useAgent,
  useComposers,
  usePaseo,
} from "@getpaseo/plugin/client";
import { Icon, ProviderIcon, ScrollView, TextInput, useToast, type ToastApi } from "@getpaseo/plugin/client/ui";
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
  hasCustomCindyIcon,
} from "./icons";
import {
  type CindySurfaceTokens,
  compactModelDisplayName,
  deriveCindySurfaceTokens,
  effortTierColor,
  formatShortEffortLabel,
  getBalancedBrandPillColors,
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
  isNarrowWebViewport,
  measureCindyElementRect,
  openNativeModelPickerForActiveComposer,
  showCindyCenterWebToast,
} from "./web";

const TS_IGNORE = (
  Platform.OS === "web" ? { dataSet: { tsIgnore: "1", pfdIgnore: "1" } } : {}
) as Pick<ViewProps, never>;

const POPOVER_ROOT_DESKTOP_ATTR = (
  Platform.OS === "web"
    ? {
        dataSet: {
          cindyModelPopover: "1",
          cindyPopoverMode: "desktop",
          tsIgnore: "1",
          pfdIgnore: "1",
        },
      }
    : {}
) as Pick<ViewProps, never>;

const POPOVER_ROOT_COMPACT_ATTR = (
  Platform.OS === "web"
    ? {
        dataSet: {
          cindyModelPopover: "1",
          cindyPopoverMode: "compact",
          tsIgnore: "1",
          pfdIgnore: "1",
        },
      }
    : {}
) as Pick<ViewProps, never>;

function flyoutSurfaceAttr(dark: boolean, compact: boolean): Pick<ViewProps, never> {
  if (Platform.OS !== "web") return {};
  return {
    dataSet: compact
      ? { cindyFlyout: "1", tsIgnore: "1", pfdIgnore: "1" }
      : {
          cindyFlyout: "1",
          cindyPopoverCard: dark ? "dark" : "light",
          tsIgnore: "1",
          pfdIgnore: "1",
        },
  } as Pick<ViewProps, never>;
}

function mainPanelSurfaceAttr(dark: boolean, compact: boolean): Pick<ViewProps, never> {
  if (Platform.OS !== "web" || compact) return TS_IGNORE;
  return {
    dataSet: {
      cindyPopoverCard: dark ? "dark" : "light",
      tsIgnore: "1",
      pfdIgnore: "1",
    },
  } as Pick<ViewProps, never>;
}

const HOVER_ROW = (
  Platform.OS === "web" ? { dataSet: { cindyHoverRow: "1" } } : {}
) as Pick<ViewProps, never>;

function railActiveProps(
  isActive: boolean,
  dark: boolean,
  glidingReady = false,
): Pick<ViewProps, never> {
  if (Platform.OS !== "web" || !isActive) return TS_IGNORE;
  if (glidingReady) {
    return {
      dataSet: { cindyRailActiveGliding: dark ? "dark" : "light", tsIgnore: "1", pfdIgnore: "1" },
    } as Pick<ViewProps, never>;
  }
  return {
    dataSet: { cindyRailActive: dark ? "dark" : "light", tsIgnore: "1", pfdIgnore: "1" },
  } as Pick<ViewProps, never>;
}

function railPillProps(dark: boolean): Pick<ViewProps, never> {
  if (Platform.OS !== "web") return {};
  return {
    dataSet: { cindyRailPill: dark ? "dark" : "light", tsIgnore: "1", pfdIgnore: "1" },
  } as Pick<ViewProps, never>;
}

function isStateHovered(state: unknown): boolean {
  return Boolean(
    state && typeof state === "object" && (state as { hovered?: boolean }).hovered,
  );
}

interface FlattenedModelRow {
  readonly key: string;
  readonly provider: string;
  readonly providerLabel: string;
  readonly model: ProviderModelInfo;
  readonly isCurrentEngine: boolean;
}

interface PartitionedProviderSection {
  readonly subgroups: ReadonlyArray<{
    readonly key: string;
    readonly label: string | null;
    readonly rows: readonly FlattenedModelRow[];
  }>;
  readonly fold: {
    readonly label: string;
    readonly rows: readonly FlattenedModelRow[];
  } | null;
}

function partitionProviderRows(
  entry: ProviderCatalogEntry,
  rows: readonly FlattenedModelRow[],
  strings: CindyStrings,
): PartitionedProviderSection {
  if (entry.modelGroups && entry.modelGroups.length > 0) {
    const byId = new Map(rows.map((r) => [r.model.id, r]));
    const subgroups: Array<{ key: string; label: string | null; rows: FlattenedModelRow[] }> = [];
    for (let i = 0; i < entry.modelGroups.length; i += 1) {
      const grp = entry.modelGroups[i];
      const picked: FlattenedModelRow[] = [];
      for (const id of grp.modelIds) {
        const hit = byId.get(id);
        if (!hit) continue;
        picked.push(hit);
        byId.delete(id);
      }
      if (picked.length > 0) {
        subgroups.push({
          key: `g-${i}`,
          label: grp.label === entry.label ? null : grp.label,
          rows: picked,
        });
      }
    }
    if (subgroups.length > 0) {
      const remaining = Array.from(byId.values());
      return {
        subgroups,
        fold:
          remaining.length > 0
            ? { label: strings.groupMoreModels, rows: remaining }
            : null,
      };
    }
  }

  if (entry.shownModels && entry.shownModels.length > 0) {
    const byId = new Map(rows.map((r) => [r.model.id, r]));
    const primary: FlattenedModelRow[] = [];
    for (const id of entry.shownModels) {
      const hit = byId.get(id);
      if (!hit) continue;
      primary.push(hit);
      byId.delete(id);
    }
    if (primary.length > 0) {
      const remaining = Array.from(byId.values());
      return {
        subgroups: [{ key: "primary", label: null, rows: primary }],
        fold:
          remaining.length > 0
            ? { label: strings.groupMoreModels, rows: remaining }
            : null,
      };
    }
  }

  const current = rows.filter((r) => !r.model.legacy);
  const legacy = rows.filter((r) => Boolean(r.model.legacy));
  if (current.length > 0 && legacy.length > 0) {
    return {
      subgroups: [{ key: "current", label: null, rows: current }],
      fold: { label: strings.groupOlderModels, rows: legacy },
    };
  }

  return {
    subgroups: [{ key: "all", label: null, rows }],
    fold: null,
  };
}

interface OptimisticSelection {
  readonly provider: string | null;
  readonly modelId: string | null;
  readonly thinkingId: string | null;
  readonly fastMode: boolean | null;
}

type OptionControlChoiceLike = {
  readonly value: string;
  readonly label?: string;
};

type OptionControlLike =
  | {
      readonly type: "toggle";
      readonly key: string;
      readonly defaultValue?: boolean;
    }
  | {
      readonly type: "select";
      readonly key: string;
      readonly defaultValue?: string;
      readonly choices: readonly OptionControlChoiceLike[];
    };

type FastModeControlSpec =
  | {
      readonly kind: "toggle";
      readonly key: string;
      readonly defaultFast: boolean;
    }
  | {
      readonly kind: "select";
      readonly key: string;
      readonly fastValue: string;
      readonly standardValue: string | null;
      readonly defaultFast: boolean;
    };

const MAX_CONTROLS_CACHE = 48;
const providerControlsCache = new Map<string, readonly OptionControlLike[] | null>();
const providerControlsInFlight = new Map<string, Promise<readonly OptionControlLike[] | null>>();

export function clearModelPickerControlsCache(): void {
  providerControlsCache.clear();
  providerControlsInFlight.clear();
}

function makeControlsCacheKey(provider: string, modelId: string | null | undefined): string {
  return `${provider.toLowerCase()}\0${modelId ?? ""}`;
}

function setCachedProviderControls(
  key: string,
  controls: readonly OptionControlLike[] | null,
): void {
  if (!providerControlsCache.has(key) && providerControlsCache.size >= MAX_CONTROLS_CACHE) {
    const oldest = providerControlsCache.keys().next().value;
    if (oldest !== undefined) providerControlsCache.delete(oldest);
  }
  providerControlsCache.set(key, controls);
}

function isAntigravityProviderId(provider: string | null | undefined): boolean {
  const p = (provider ?? "").toLowerCase();
  return p.includes("antigravity") || p === "agy";
}

function findFastModeControlInList(
  controls: readonly OptionControlLike[],
): FastModeControlSpec | null {
  for (const ctrl of controls) {
    const k = ctrl.key.toLowerCase();
    if (
      ctrl.type === "toggle" &&
      (k === "fast_mode" || k === "fastmode" || k === "fast")
    ) {
      return {
        kind: "toggle",
        key: ctrl.key,
        defaultFast: ctrl.defaultValue === true,
      };
    }
    if (
      ctrl.type === "select" &&
      (k === "service_tier" || k === "servicetier" || k === "speed")
    ) {
      const fastChoice = ctrl.choices.find((c) => /^(fast|priority)$/i.test(c.value));
      if (!fastChoice) continue;
      const defaultChoice =
        ctrl.defaultValue && ctrl.defaultValue !== fastChoice.value ? ctrl.defaultValue : null;
      const stdChoice =
        ctrl.choices.find(
          (c) =>
            c.value !== fastChoice.value &&
            /^(default|standard|auto|normal|flex)$/i.test(c.value),
        ) ?? ctrl.choices.find((c) => c.value !== fastChoice.value);
      return {
        kind: "select",
        key: ctrl.key,
        fastValue: fastChoice.value,
        standardValue: defaultChoice ?? stdChoice?.value ?? null,
        defaultFast: ctrl.defaultValue === fastChoice.value,
      };
    }
  }
  return null;
}

function resolveFastModeSpec(
  provider: string | null | undefined,
  controls: readonly OptionControlLike[] | null | undefined,
  composer: PluginComposer | null,
): FastModeControlSpec | null {
  if (controls && controls.length > 0) {
    const matched = findFastModeControlInList(controls);
    if (matched) return matched;
  }
  if (composer) {
    const opts = composer.agent.options;
    if ("fast_mode" in opts && typeof opts.fast_mode === "boolean") {
      return { kind: "toggle", key: "fast_mode", defaultFast: false };
    }
    if ("fastMode" in opts && typeof opts.fastMode === "boolean") {
      return { kind: "toggle", key: "fastMode", defaultFast: false };
    }
    if ("service_tier" in opts) {
      return {
        kind: "select",
        key: "service_tier",
        fastValue: "fast",
        standardValue: null,
        defaultFast: false,
      };
    }
  }
  if (controls === undefined || controls === null) {
    const p = (provider ?? "").toLowerCase();
    if (p.includes("codex")) {
      return { kind: "toggle", key: "fast_mode", defaultFast: false };
    }
  }
  return null;
}

function readFastModeOption(
  composer: PluginComposer | null,
  spec: FastModeControlSpec | null,
): boolean | null {
  if (!composer) return null;
  const opts = composer.agent.options;
  if (spec) {
    const raw = opts[spec.key];
    if (spec.kind === "toggle") {
      return typeof raw === "boolean" ? raw : spec.defaultFast;
    }
    if (typeof raw === "string") {
      return raw.toLowerCase() === spec.fastValue.toLowerCase();
    }
    return spec.defaultFast;
  }
  if (typeof opts.fast_mode === "boolean") return opts.fast_mode;
  if (typeof opts.fastMode === "boolean") return opts.fastMode;
  if (typeof opts.service_tier === "string") {
    return /^(fast|priority)$/i.test(opts.service_tier);
  }
  return null;
}

function buildFastModePatch(
  spec: FastModeControlSpec,
  nextFast: boolean,
): Record<string, boolean | string | null> {
  if (spec.kind === "select") {
    return { [spec.key]: nextFast ? spec.fastValue : spec.standardValue };
  }
  return { [spec.key]: nextFast };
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
  const [hovered, setHovered] = useState(false);
  const rowUid = useId();
  const displayName = compactModelDisplayName(row.model.id, row.model.label);
  const showBrandColor = isSelected || hovered || (showFlyout && isInspected);
  const fallbackIconColor = isSelected ? tokens.textEmphasis : tokens.textSecondary;
  const engineColor = showBrandColor
    ? getEngineBrandColor(row.provider, tokens.dark, fallbackIconColor)
    : tokens.textSecondary;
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
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      style={(state) => [
        styles.modelRow,
        {
          backgroundColor: isSelected
            ? tokens.selectedAccentBg
            : state.pressed
              ? tokens.selectedBg
              : hovered || isStateHovered(state)
                ? tokens.hoverBg
                : "transparent",
          opacity: locked ? 0.8 : 1,
        },
        isSelected && Platform.OS === "web"
          ? ({
              boxShadow: `inset 0 0 0 1px ${tokens.selectedAccentBorder}, inset 0 1px 0 ${tokens.dark ? "rgba(255,255,255,0.08)" : "rgba(255,255,255,0.72)"}`,
              transition: "background-color 140ms ease, box-shadow 160ms ease",
            } as unknown as Record<string, unknown>)
          : null,
      ]}
      {...HOVER_ROW}
    >
      {/* Row 1: 18px icon box + 8px gap + name + star + sliders + right-aligned effort pill */}
      <View style={styles.modelRowTop}>
        <View style={styles.modelIconBox}>
          {!hasCustomCindyIcon(row.provider, row.model.id) &&
          typeof ProviderIcon === "function" ? (
            <ProviderIcon provider={row.provider} size={13} color={engineColor} />
          ) : (
            <Icon
              icon={getBrandSvgIcon(row.provider, row.model.id, {
                color: engineColor,
                multicolor: showBrandColor,
                gradientKey: `ml-${rowUid}`,
              })}
              size={13}
              color={engineColor}
            />
          )}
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
          {!hasCustomCindyIcon(row.provider, row.model.id) &&
          typeof ProviderIcon === "function" ? (
            <ProviderIcon provider={row.provider} size={12} color={engineColor} />
          ) : (
            <Icon
              icon={getEngineSvgIcon(row.provider, row.model.id, {
                color: engineColor,
                multicolor: showBrandColor,
                gradientKey: `mr-${rowUid}`,
              })}
              size={12}
              color={engineColor}
            />
          )}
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
    agentId,
  }: PluginComposerPillPopoverProps) {
    const popoverIconUid = useId();
    const paseo = usePaseo();
    const composers = useComposers(agentId ? { agentId } : { focused: true });
    const composer = composers[0] ?? null;
    const nativeToast = useToast();
    const themeRef = useRef(theme);
    themeRef.current = theme;
    const toast = useMemo<ToastApi>(
      () => ({
        show(message, options) {
          if (
            showCindyCenterWebToast(message, {
              variant: options?.variant ?? "info",
              durationMs: options?.durationMs,
              theme: themeRef.current,
            })
          ) {
            return;
          }
          nativeToast.show(message, options);
        },
        error(message) {
          if (showCindyCenterWebToast(message, { variant: "error", theme: themeRef.current })) {
            return;
          }
          nativeToast.error(message);
        },
      }),
      [nativeToast],
    );

    const settings = useSyncExternalStore(store.subscribeSettings, store.getSettings);
    const providers = useSyncExternalStore(store.subscribeProviders, store.getProviders);
    const liveAgent = useAgent(agentId);

    const locale = resolveLocale(settings.language, hostLocale);
    const strings = getStrings(locale);
    const tokens = useMemo(() => deriveCindySurfaceTokens(theme), [theme]);

    const committedProvider = composer?.agent.provider ?? liveAgent?.provider ?? null;
    const committedModelId = composer?.agent.model ?? liveAgent?.model ?? null;
    const committedThinkingId =
      composer?.agent.thinking ?? liveAgent?.thinkingOptionId ?? null;
    const isRunningAgentContext = composer?.context === "agent";

    // On-demand provider option controls lookup (cached, zero background polling, skips Antigravity).
    const [controlsRevision, setControlsRevision] = useState(0);
    const mountedPopoverRef = useRef(true);
    useEffect(() => {
      mountedPopoverRef.current = true;
      return () => {
        mountedPopoverRef.current = false;
      };
    }, []);

    const liveAgentControls = useMemo<readonly OptionControlLike[] | null>(() => {
      if (!agentId) return null;
      try {
        const snap = paseo.agents.ref(agentId).current();
        return Array.isArray(snap?.controls) ? (snap.controls as readonly OptionControlLike[]) : null;
      } catch {
        return null;
      }
    }, [paseo, agentId, committedProvider, committedModelId, controlsRevision]);

    const getControlsFor = useCallback(
      (
        provider: string | null | undefined,
        modelId: string | null | undefined,
      ): readonly OptionControlLike[] | null | undefined => {
        if (!provider) return undefined;
        if (
          liveAgentControls &&
          committedProvider &&
          provider.toLowerCase() === committedProvider.toLowerCase() &&
          (!modelId || modelId === committedModelId)
        ) {
          return liveAgentControls;
        }
        const key = makeControlsCacheKey(provider, modelId);
        return providerControlsCache.has(key) ? providerControlsCache.get(key) : undefined;
      },
      [liveAgentControls, committedProvider, committedModelId, controlsRevision],
    );

    const ensureControlsLoaded = useCallback(
      (provider: string | null | undefined, modelId: string | null | undefined) => {
        if (!provider || isAntigravityProviderId(provider)) return;
        if (
          liveAgentControls &&
          committedProvider &&
          provider.toLowerCase() === committedProvider.toLowerCase() &&
          (!modelId || modelId === committedModelId)
        ) {
          return;
        }
        const key = makeControlsCacheKey(provider, modelId);
        if (providerControlsCache.has(key) || providerControlsInFlight.has(key)) return;
        const cwd = liveAgent?.cwd ?? "";
        const providerSpec = modelId ? `${provider}/${modelId}` : provider;
        const work = paseo.providers
          .listControls({ provider: providerSpec, cwd })
          .then((res) => {
            const list = Array.isArray(res?.controls)
              ? (res.controls as readonly OptionControlLike[])
              : [];
            setCachedProviderControls(key, list);
            return list;
          })
          .catch(() => {
            setCachedProviderControls(key, null);
            return null;
          })
          .finally(() => {
            providerControlsInFlight.delete(key);
            if (mountedPopoverRef.current) {
              setControlsRevision((v) => v + 1);
            }
          });
        providerControlsInFlight.set(key, work);
      },
      [paseo, liveAgent?.cwd, liveAgentControls, committedProvider, committedModelId],
    );

    const activeFastSpec = useMemo(
      () =>
        resolveFastModeSpec(
          committedProvider,
          getControlsFor(committedProvider, committedModelId),
          composer,
        ),
      [committedProvider, committedModelId, getControlsFor, composer],
    );
    const committedFastMode = readFastModeOption(composer, activeFastSpec);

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
        if (agentId) {
          store.clearOptimisticAgentPatch(agentId);
        }
      }
    }, [
      optimistic,
      agentId,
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
    const [searchText, setSearchText] = useState("");
    const [expandedFolds, setExpandedFolds] = useState<Record<string, boolean>>({});
    const [showFlyout, setShowFlyout] = useState<boolean>(
      !layout.compact && settings.showSideFlyoutByDefault,
    );
    const [compactView, setCompactView] = useState<"list" | "params">("list");
    const effectiveCompact = layout.compact || isNarrowWebViewport(720);
    const popoverRootRef = useRef<View | null>(null);
    const rawPopoverId = useId();
    const popoverRootId = `cindy-model-popover-${rawPopoverId.replace(/[^a-zA-Z0-9_-]/g, "_")}`;

    // Instance-scoped shell width unblocker so expanding flyout clears host width clamps cleanly.
    const useIsoLayoutEffect = Platform.OS === "web" ? useLayoutEffect : useEffect;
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

    useEffect(() => {
      if (committedProvider) {
        ensureControlsLoaded(committedProvider, committedModelId);
      }
      if (inspectedRow) {
        ensureControlsLoaded(inspectedRow.provider, inspectedRow.model.id);
      }
    }, [committedProvider, committedModelId, inspectedRow, ensureControlsLoaded]);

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
        const showFallbackToast = () => {
          toast.show(strings.toastCrossProviderBlocked(providerLabel), {
            variant: "info",
            durationMs: 3200,
          });
        };
        if (Platform.OS === "web") {
          const popoverRect = measureCindyElementRect(popoverRootRef.current, popoverRootId);
          close();
          if (
            openNativeModelPickerForActiveComposer({
              popoverRect,
              onFailed: showFallbackToast,
            })
          ) {
            return;
          }
        }
        showFallbackToast();
      },
      [close, popoverRootId, strings, toast],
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
        const rowFastSpec = resolveFastModeSpec(
          row.provider,
          getControlsFor(row.provider, row.model.id),
          sameProvider ? composer : null,
        );
        const nextFast =
          typeof applyFavoritePreset?.fastMode === "boolean" && rowFastSpec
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
              rowFastSpec &&
              seq === actionSeqRef.current
            ) {
              await composer.setOptions(
                buildFastModePatch(rowFastSpec, applyFavoritePreset.fastMode),
              );
            }
          } catch (err) {
            if (seq === actionSeqRef.current) {
              setOptimistic(null);
              if (agentId) {
                store.clearOptimisticAgentPatch(agentId);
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
        getControlsFor,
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
                store.clearOptimisticAgentPatch(agentId);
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

        const rowFastSpec = resolveFastModeSpec(
          row.provider,
          getControlsFor(row.provider, row.model.id),
          composer,
        );
        if (!rowFastSpec) return;

        const seq = ++actionSeqRef.current;
        setOptimistic({
          provider: activeProvider,
          modelId: activeModelId,
          thinkingId: activeThinkingId,
          fastMode: nextFast,
        });
        void (async () => {
          try {
            await composer.setOptions(buildFastModePatch(rowFastSpec, nextFast));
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
        getControlsFor,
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
          if (!composer) return;
          const needEffortReset = Boolean(
            row.model.defaultThinkingOptionId &&
              activeThinkingId !== row.model.defaultThinkingOptionId,
          );
          const rowFastSpec = activeFastMode
            ? resolveFastModeSpec(
                row.provider,
                getControlsFor(row.provider, row.model.id),
                composer,
              )
            : null;
          const needFastReset = Boolean(activeFastMode && rowFastSpec);
          if (!needEffortReset && !needFastReset) return;

          const nextThinkingId = needEffortReset
            ? row.model.defaultThinkingOptionId
            : activeThinkingId;
          const nextFastMode = needFastReset ? false : activeFastMode;
          const seq = ++actionSeqRef.current;
          setOptimistic({
            provider: activeProvider,
            modelId: activeModelId,
            thinkingId: nextThinkingId,
            fastMode: nextFastMode,
          });

          void (async () => {
            try {
              if (needEffortReset && row.model.defaultThinkingOptionId) {
                await composer.setThinking(row.model.defaultThinkingOptionId);
              }
              if (seq !== actionSeqRef.current) return;
              if (needFastReset && rowFastSpec) {
                await composer.setOptions(buildFastModePatch(rowFastSpec, false));
              }
              if (seq !== actionSeqRef.current) return;
              store.updateFavoritePreset(row.provider, row.model.id, {
                ...(needEffortReset ? { thinkingOptionId: row.model.defaultThinkingOptionId } : {}),
                ...(needFastReset ? { fastMode: false } : {}),
              });
            } catch (err) {
              if (seq === actionSeqRef.current) {
                setOptimistic(null);
                toast.error(
                  strings.toastSwitchFailed(err instanceof Error ? err.message : String(err)),
                );
              }
            }
          })();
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
      [
        composer,
        activeProvider,
        activeModelId,
        activeThinkingId,
        activeFastMode,
        getControlsFor,
        favoriteMap,
        store,
        strings,
        toast,
      ],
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
      const isFastCustomized = isRowActive ? activeFastMode === true : favEntry?.fastMode === true;
      const isCustomized = isEffortCustomized || isFastCustomized;
      const canReset =
        (isRowActive &&
          ((isEffortCustomized && Boolean(inspectedRow.model.defaultThinkingOptionId)) ||
            isFastCustomized)) ||
        (!isRowActive && isStarred && isCustomized);
      const inspectedFastSpec = resolveFastModeSpec(
        inspectedRow.provider,
        getControlsFor(inspectedRow.provider, inspectedRow.model.id),
        isRowActive ? composer : null,
      );
      const canFast = Boolean(inspectedFastSpec);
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
              borderColor: effectiveCompact ? tokens.border : tokens.borderStrong,
              borderWidth: effectiveCompact ? StyleSheet.hairlineWidth : 1,
            },
            Platform.OS !== "web" && !effectiveCompact
              ? {
                  shadowColor: "#000000",
                  shadowOffset: { width: 0, height: 6 },
                  shadowOpacity: tokens.dark ? 0.36 : 0.12,
                  shadowRadius: 14,
                  elevation: 6,
                }
              : null,
          ]}
          {...flyoutSurfaceAttr(tokens.dark, effectiveCompact)}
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
            <ScrollView
              style={styles.engineListScroll}
              contentContainerStyle={styles.engineList}
              showsVerticalScrollIndicator={false}
            >
              {providers.map((p) => {
                const isThis = p.provider === inspectedRow.provider;
                const isSessionProvider =
                  activeProvider && p.provider.toLowerCase() === activeProvider.toLowerCase();
                const brandColor = getEngineBrandColor(
                  p.provider,
                  tokens.dark,
                  tokens.textSecondary,
                );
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
                    {!hasCustomCindyIcon(p.provider) && typeof ProviderIcon === "function" ? (
                      <ProviderIcon provider={p.provider} size={13} color={brandColor} />
                    ) : (
                      <Icon
                        icon={getEngineSvgIcon(p.provider, undefined, {
                          color: brandColor,
                          multicolor: true,
                          gradientKey: `fly-${popoverIconUid}-${p.provider}`,
                        })}
                        size={13}
                        color={brandColor}
                      />
                    )}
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
            </ScrollView>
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

    const railOffsetsRef = useRef<Record<string, { x: number; y: number }>>({});
    const [railPillPos, setRailPillPos] = useState<{ x: number; y: number } | null>(null);

    // Reset railFilter when the filtered provider disappears or is disabled,
    // and prune stale railOffsetsRef entries so removed providers never linger in memory.
    useEffect(() => {
      const activeKeys = new Set<string>(["all"]);
      for (const entry of providers) {
        activeKeys.add(entry.provider);
      }
      for (const key of Object.keys(railOffsetsRef.current)) {
        if (!activeKeys.has(key)) {
          delete railOffsetsRef.current[key];
        }
      }
      if (railFilter !== "all" && !activeKeys.has(railFilter)) {
        setRailFilter("all");
      }
    }, [providers, railFilter]);

    const recordRailPos = useCallback(
      (key: string, x: number, y: number) => {
        if (Platform.OS !== "web") return;
        const prev = railOffsetsRef.current[key];
        if (prev && Math.abs(prev.x - x) <= 0.5 && Math.abs(prev.y - y) <= 0.5) return;
        const next = { x, y };
        railOffsetsRef.current[key] = next;
        if (key === railFilter) {
          setRailPillPos(next);
        }
      },
      [railFilter],
    );

    useEffect(() => {
      if (Platform.OS !== "web") return;
      const pos = railOffsetsRef.current[railFilter];
      if (pos) {
        setRailPillPos(pos);
      }
    }, [railFilter]);

    const railGlidingReady = Platform.OS === "web" && railPillPos !== null;

    const renderMainPanel = () => (
      <View
        style={[
          styles.mainPanel,
          effectiveCompact ? styles.mainPanelCompact : null,
          {
            backgroundColor: tokens.panelBg,
            borderColor: effectiveCompact ? tokens.border : tokens.borderStrong,
            borderWidth: effectiveCompact ? StyleSheet.hairlineWidth : 1,
          },
          Platform.OS !== "web" && !effectiveCompact
            ? {
                shadowColor: "#000000",
                shadowOffset: { width: 0, height: 6 },
                shadowOpacity: tokens.dark ? 0.36 : 0.12,
                shadowRadius: 14,
                elevation: 6,
              }
            : null,
        ]}
        {...mainPanelSurfaceAttr(tokens.dark, effectiveCompact)}
      >
        {/* 48px Left Source Rail (scrollable so >9 enabled providers never clip) */}
        <ScrollView
          style={[styles.rail, { borderRightColor: tokens.border }]}
          contentContainerStyle={[styles.railContent, { position: "relative" }]}
          showsVerticalScrollIndicator={false}
        >
          {railGlidingReady && railPillPos ? (
            <View
              pointerEvents="none"
              {...railPillProps(tokens.dark)}
              style={[
                styles.railGlidePill,
                {
                  left: railPillPos.x,
                  backgroundColor: tokens.ctaBg,
                  transform: [{ translateY: railPillPos.y }],
                },
              ]}
            />
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={strings.tabAll}
            onLayout={(e) => recordRailPos("all", e.nativeEvent.layout.x, e.nativeEvent.layout.y)}
            onPress={() => setRailFilter("all")}
            style={(state) => [
              styles.railBtn,
              {
                zIndex: 1,
                backgroundColor:
                  railFilter === "all"
                    ? railGlidingReady
                      ? "transparent"
                      : tokens.ctaBg
                    : isStateHovered(state)
                      ? tokens.hoverBg
                      : "transparent",
              },
            ]}
            {...railActiveProps(railFilter === "all", tokens.dark, railGlidingReady)}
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
            const brandColor = getEngineBrandColor(
              entry.provider,
              tokens.dark,
              tokens.textTertiary,
            );
            const iconColor = active ? tokens.ctaFg : brandColor;
            return (
              <Pressable
                key={entry.provider}
                accessibilityRole="button"
                accessibilityLabel={entry.label}
                onLayout={(e) =>
                  recordRailPos(entry.provider, e.nativeEvent.layout.x, e.nativeEvent.layout.y)
                }
                onPress={() => setRailFilter(entry.provider)}
                style={(state) => [
                  styles.railBtn,
                  {
                    zIndex: 1,
                    backgroundColor: active
                      ? railGlidingReady
                        ? "transparent"
                        : tokens.ctaBg
                      : isStateHovered(state)
                        ? tokens.hoverBg
                        : "transparent",
                  },
                ]}
                {...railActiveProps(active, tokens.dark, railGlidingReady)}
              >
                {!hasCustomCindyIcon(entry.provider) && typeof ProviderIcon === "function" ? (
                  <ProviderIcon provider={entry.provider} size={15} color={iconColor} />
                ) : (
                  <Icon
                    icon={getBrandSvgIcon(entry.provider, undefined, {
                      color: iconColor,
                      multicolor: !active,
                      gradientKey: `rail-${popoverIconUid}-${entry.provider}`,
                    })}
                    size={15}
                    color={iconColor}
                  />
                )}
                {activeProvider?.toLowerCase() === entry.provider.toLowerCase() ? (
                  <View
                    style={[
                      styles.railActiveIndicator,
                      {
                        backgroundColor: active ? tokens.ctaFg : brandColor,
                      },
                    ]}
                  />
                ) : null}
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Right Content Column: Compact Search + Params Header + Grouped Model List + Footer */}
        <View style={styles.mainContent}>
          <View style={[styles.topHeaderBar, { borderBottomColor: tokens.border }]}>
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

          <ScrollView
            style={styles.listScroll}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
          >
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
                const partitioned = partitionProviderRows(entry, rows, strings);
                const activeInFold = Boolean(
                  partitioned.fold &&
                    isCurr &&
                    activeModelId &&
                    partitioned.fold.rows.some((r) => r.model.id === activeModelId),
                );
                const foldExpanded =
                  Boolean(expandedFolds[entry.provider]) ||
                  queryLower.length > 0 ||
                  activeInFold;
                const balancedCurrPill = isCurr
                  ? getBalancedBrandPillColors(entry.provider, theme)
                  : null;
                return (
                  <View key={entry.provider} style={styles.groupBlock}>
                    <View style={styles.groupHead}>
                      <Text
                        style={[styles.groupTitle, { color: tokens.textSecondary }]}
                        {...TS_IGNORE}
                      >
                        {entry.label}
                      </Text>
                      {isCurr && balancedCurrPill ? (
                        <View
                          style={[
                            styles.currEngineBadge,
                            {
                              backgroundColor: balancedCurrPill.bg,
                              borderColor: balancedCurrPill.border,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.currEngineBadgeText,
                              { color: balancedCurrPill.text },
                            ]}
                          >
                            {strings.groupCurrentEngine}
                          </Text>
                        </View>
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
                    {partitioned.subgroups.map((sg) => (
                      <View key={`${entry.provider}:${sg.key}`} style={styles.subgroupBlock}>
                        {sg.label ? (
                          <Text
                            style={[styles.subgroupLabel, { color: tokens.textTertiary }]}
                            numberOfLines={1}
                            {...TS_IGNORE}
                          >
                            {sg.label}
                          </Text>
                        ) : null}
                        {sg.rows.map((row) => renderRowItem(row, `prov-${entry.provider}`))}
                      </View>
                    ))}
                    {partitioned.fold ? (
                      <View style={styles.foldBlock}>
                        <Pressable
                          accessibilityRole="button"
                          onPress={() =>
                            setExpandedFolds((prev) => ({
                              ...prev,
                              [entry.provider]: !foldExpanded,
                            }))
                          }
                          style={(state) => [
                            styles.foldToggleBtn,
                            {
                              backgroundColor: isStateHovered(state)
                                ? tokens.hoverBg
                                : "transparent",
                            },
                          ]}
                        >
                          <Icon
                            name={foldExpanded ? "ChevronDown" : "ChevronRight"}
                            size={11.5}
                            color={tokens.textTertiary}
                          />
                          <Text style={[styles.foldToggleText, { color: tokens.textTertiary }]}>
                            {partitioned.fold.label} ({partitioned.fold.rows.length})
                          </Text>
                        </Pressable>
                        {foldExpanded
                          ? partitioned.fold.rows.map((row) =>
                              renderRowItem(row, `prov-${entry.provider}-fold`),
                            )
                          : null}
                      </View>
                    ) : null}
                  </View>
                );
              })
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
        {...(effectiveCompact ? POPOVER_ROOT_COMPACT_ATTR : POPOVER_ROOT_DESKTOP_ATTR)}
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
  engineListScroll: {
    maxHeight: 152,
    flexGrow: 0,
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
    flexGrow: 0,
    flexShrink: 0,
    borderRightWidth: StyleSheet.hairlineWidth,
  },
  railContent: {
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
  railGlidePill: {
    position: "absolute",
    top: 0,
    left: 0,
    width: 34,
    height: 36,
    borderRadius: 8,
    zIndex: 0,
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
  topHeaderBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 7,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  flyoutToggleBtn: {
    paddingHorizontal: 7,
    paddingVertical: 5,
    borderRadius: 9999,
    flexShrink: 0,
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
    flex: 1,
    minWidth: 0,
    height: 29,
    borderRadius: 9999,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  searchInput: {
    flex: 1,
    fontSize: 12,
    paddingVertical: 0,
    minWidth: 0,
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
  currEngineBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 9999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  currEngineBadgeText: {
    fontSize: 10,
    fontWeight: "600",
  },
  subgroupBlock: {
    gap: 2,
  },
  subgroupLabel: {
    fontSize: 10,
    fontWeight: "500",
    paddingHorizontal: 9,
    paddingTop: 4,
    paddingBottom: 1,
  },
  foldBlock: {
    gap: 2,
    marginTop: 2,
  },
  foldToggleBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 7,
  },
  foldToggleText: {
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
