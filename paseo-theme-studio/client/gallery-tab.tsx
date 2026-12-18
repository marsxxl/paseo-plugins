import type { PluginTheme } from "@getpaseo/plugin";
import { Icon } from "@getpaseo/plugin/client/ui";
import { useState } from "react";
import { Pressable, Text, View, type LayoutChangeEvent } from "react-native";
import { isValidHex, mixHex, pickOnAccent, withAlpha } from "../shared/color-math";
import {
  themeCatalogId,
  type CustomTheme,
  type ThemeLike,
} from "../shared/contracts";
import {
  CURATED_PRESETS,
  PASEO_BUILTIN_THEMES,
  type PaseoBuiltinThemeSpec,
  type ThemePreset,
} from "../shared/presets";
import type { ResolvedLocale, StudioStrings } from "./i18n";
import {
  EclipseThemeButton,
  FluidSegmentedControl,
  getOpticalCardStyle,
  isDarkHostTheme,
  webStyle,
} from "./optical-ui";
import { canControlHostAppearance, type HostAppearanceSnapshot } from "./web";

type GalleryFilter = "all" | "light" | "dark" | "custom";

interface GalleryTabProps {
  hostTheme: PluginTheme;
  locale: ResolvedLocale;
  strings: StudioStrings;
  compact: boolean;
  hostAppearance: HostAppearanceSnapshot;
  customThemes: readonly CustomTheme[];
  hiddenPresetIds: readonly string[];
  favoriteIds: readonly string[];
  onApplyPluginTheme(theme: ThemeLike): void;
  onApplyBuiltinTheme(spec: PaseoBuiltinThemeSpec): void;
  onForkTheme(source: ThemeLike): void;
  onForkBuiltinTheme(spec: PaseoBuiltinThemeSpec): void;
  onEditCustomTheme(id: string): void;
  onDeleteCustomTheme(id: string): void;
  onDeletePresetTheme(id: string): void;
  onOpenRestorePresets(): void;
  onToggleFavorite(id: string): void;
  onOpenImportExport(theme?: ThemeLike): void;
}

function chunkIntoRows<T>(items: readonly T[], cols: number): T[][] {
  const safeCols = Math.max(1, cols);
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += safeCols) {
    rows.push(items.slice(i, i + safeCols));
  }
  return rows;
}

function resolveSidebarBg(colors: ThemeLike["colors"], appearance: "light" | "dark"): string {
  if (isValidHex(colors.sidebar)) return colors.sidebar;
  return appearance === "light"
    ? mixHex(colors.background, colors.foreground, 0.045)
    : mixHex(colors.background, "#000000", 0.16);
}

function ThemeMiniWindow({
  colors,
  appearance,
  isActive,
  hovered,
  activeLabel,
  applyLabel,
  onPress,
}: {
  colors: ThemeLike["colors"];
  appearance: "light" | "dark";
  isActive: boolean;
  hovered: boolean;
  activeLabel: string;
  applyLabel: string;
  onPress(): void;
}) {
  const sidebarBg = resolveSidebarBg(colors, appearance);
  const sidebarSel = isValidHex(colors.sidebarSelected)
    ? colors.sidebarSelected
    : withAlpha(colors.foreground, 0.11);
  const onAccent = pickOnAccent(colors.accent, colors.background, colors.foreground);

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={isActive || !canControlHostAppearance}
      style={{
        height: 92,
        flexDirection: "row",
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
        backgroundColor: colors.background,
        position: "relative",
      }}
    >
      {/* Mini Sidebar */}
      <View
        style={{
          width: 62,
          backgroundColor: sidebarBg,
          borderRightWidth: 1,
          borderRightColor: colors.border,
          paddingHorizontal: 8,
          paddingVertical: 8,
          justifyContent: "space-between",
        }}
      >
        {/* Subtle window dots */}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 3.5 }}>
          <View
            style={{
              width: 5,
              height: 5,
              borderRadius: 999,
              backgroundColor: withAlpha(colors.foreground, 0.2),
            }}
          />
          <View
            style={{
              width: 5,
              height: 5,
              borderRadius: 999,
              backgroundColor: withAlpha(colors.foreground, 0.16),
            }}
          />
          <View
            style={{
              width: 5,
              height: 5,
              borderRadius: 999,
              backgroundColor: withAlpha(colors.foreground, 0.12),
            }}
          />
        </View>

        {/* Mini sidebar nav rows */}
        <View style={{ gap: 4.5 }}>
          <View
            style={{
              height: 5,
              width: 34,
              borderRadius: 2.5,
              backgroundColor: withAlpha(colors.foreground, 0.16),
            }}
          />
          <View
            style={{
              height: 11,
              borderRadius: 4,
              backgroundColor: sidebarSel,
              flexDirection: "row",
              alignItems: "center",
              paddingHorizontal: 4,
              gap: 3.5,
            }}
          >
            <View
              style={{
                width: 4,
                height: 4,
                borderRadius: 999,
                backgroundColor: colors.accent,
              }}
            />
            <View
              style={{
                height: 3.5,
                flex: 1,
                borderRadius: 2,
                backgroundColor: withAlpha(colors.foreground, 0.55),
              }}
            />
          </View>
          <View
            style={{
              height: 5,
              width: 28,
              borderRadius: 2.5,
              backgroundColor: withAlpha(colors.foreground, 0.12),
            }}
          />
        </View>

        <View
          style={{
            height: 4,
            width: 22,
            borderRadius: 2,
            backgroundColor: withAlpha(colors.foreground, 0.14),
          }}
        />
      </View>

      {/* Main Canvas Preview */}
      <View
        style={{
          flex: 1,
          paddingHorizontal: 12,
          paddingVertical: 10,
          justifyContent: "space-between",
          backgroundColor: colors.background,
        }}
      >
        {/* Top typography sample row */}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
          <Text
            style={{
              fontSize: 15,
              fontWeight: "700",
              color: colors.foreground,
              letterSpacing: -0.3,
            }}
          >
            Aa
          </Text>
          <View style={{ gap: 3, flex: 1 }}>
            <View
              style={{
                height: 5,
                width: "62%",
                borderRadius: 2.5,
                backgroundColor: withAlpha(colors.foreground, 0.62),
              }}
            />
            <View
              style={{
                height: 4,
                width: "42%",
                borderRadius: 2,
                backgroundColor: withAlpha(colors.mutedForeground, 0.55),
              }}
            />
          </View>
        </View>

        {/* Mini raised card + composer pill */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            paddingHorizontal: 7,
            paddingVertical: 5,
            borderRadius: 7,
            backgroundColor: colors.raised,
            borderWidth: 1,
            borderColor: colors.border,
          }}
        >
          <View
            style={{
              height: 4.5,
              flex: 1,
              borderRadius: 2.5,
              backgroundColor: withAlpha(colors.mutedForeground, 0.45),
            }}
          />
          <View
            style={{
              paddingHorizontal: 7,
              paddingVertical: 2.5,
              borderRadius: 999,
              backgroundColor: colors.accent,
            }}
          >
            <View
              style={{
                width: 14,
                height: 3.5,
                borderRadius: 2,
                backgroundColor: onAccent,
              }}
            />
          </View>
        </View>
      </View>

      {/* Active Pill Overlay in Preview Top-Right */}
      {isActive ? (
        <View
          style={[
            {
              position: "absolute",
              top: 8,
              right: 8,
              flexDirection: "row",
              alignItems: "center",
              gap: 3.5,
              paddingHorizontal: 7.5,
              paddingVertical: 3,
              borderRadius: 999,
              backgroundColor: colors.accent,
            },
            webStyle({ boxShadow: "0 2px 8px rgba(0,0,0,0.22)" }),
          ]}
        >
          <Icon name="Check" size={10} color={onAccent} />
          <Text style={{ fontSize: 10, fontWeight: "700", color: onAccent }}>
            {activeLabel}
          </Text>
        </View>
      ) : hovered && canControlHostAppearance ? (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            backgroundColor: "rgba(15, 23, 42, 0.22)",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <View
            style={[
              {
                paddingHorizontal: 10,
                paddingVertical: 4,
                borderRadius: 999,
                backgroundColor: "rgba(255, 255, 255, 0.94)",
              },
              webStyle({ boxShadow: "0 4px 12px rgba(0, 0, 0, 0.18)" }),
            ]}
          >
            <Text style={{ fontSize: 11, fontWeight: "600", color: "#111827" }}>
              {applyLabel}
            </Text>
          </View>
        </View>
      ) : null}
    </Pressable>
  );
}

function PaletteDots({
  colors,
  appearance,
  surfaceColor,
}: {
  colors: ThemeLike["colors"];
  appearance: "light" | "dark";
  surfaceColor: string;
}) {
  const swatches = [
    colors.background,
    resolveSidebarBg(colors, appearance),
    colors.foreground,
    colors.accent,
  ];
  return (
    <View style={{ flexDirection: "row", alignItems: "center" }}>
      {swatches.map((hex, idx) => (
        <View
          key={`${hex}-${idx}`}
          style={[
            {
              width: 12.5,
              height: 12.5,
              borderRadius: 999,
              backgroundColor: hex,
              borderWidth: 1.5,
              borderColor: surfaceColor,
              marginLeft: idx === 0 ? 0 : -3.5,
            },
            webStyle({ boxShadow: "0 0 0 0.5px rgba(15, 23, 42, 0.20)" }),
          ]}
        />
      ))}
    </View>
  );
}

function GhostIconButton({
  icon,
  label,
  color,
  hoverColor,
  activeBg,
  hoverBg,
  activeBorder,
  onPress,
}: {
  icon: string;
  label: string;
  color: string;
  hoverColor?: string;
  activeBg?: string;
  hoverBg?: string;
  activeBorder?: string;
  onPress(): void;
}) {
  const [hovered, setHovered] = useState(false);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 28,
        height: 28,
        borderRadius: 7,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor:
          pressed || hovered ? (hoverBg ?? activeBg ?? "transparent") : (activeBg ?? "transparent"),
        borderWidth: activeBorder ? 1 : 0,
        borderColor: activeBorder ?? "transparent",
      })}
    >
      {({ pressed }) => (
        <Icon
          name={icon}
          size={13.5}
          color={pressed || hovered ? (hoverColor ?? color) : color}
        />
      )}
    </Pressable>
  );
}

function ThemeCard({
  hostTheme,
  strings,
  title,
  subtitle,
  themeData,
  isCustom,
  isActive,
  isFavorite,
  onApply,
  onPrimarySecondary,
  onToggleFavorite,
  onExport,
  onDelete,
}: {
  hostTheme: PluginTheme;
  strings: StudioStrings;
  title: string;
  subtitle?: string;
  themeData: ThemeLike;
  isCustom: boolean;
  isActive: boolean;
  isFavorite: boolean;
  onApply(): void;
  onPrimarySecondary(): void;
  onToggleFavorite(): void;
  onExport(): void;
  onDelete?: () => void;
}) {
  const c = hostTheme.colors;
  const [hovered, setHovered] = useState(false);

  return (
    <View
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      style={[
        getOpticalCardStyle(hostTheme, {
          radius: 13,
          active: isActive,
          hovered,
          lift: true,
        }),
        {
          flex: 1,
          overflow: "hidden",
        },
      ]}
    >
      <ThemeMiniWindow
        colors={themeData.colors}
        appearance={themeData.appearance}
        isActive={isActive}
        hovered={hovered}
        activeLabel={strings.badgeActive}
        applyLabel={strings.actionApply}
        onPress={onApply}
      />

      <View style={{ flex: 1, padding: 12, justifyContent: "space-between", gap: 10 }}>
        {/* Title + Swatches + Single-Line Subtitle */}
        <View style={{ gap: 5 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Text
              style={{
                fontSize: 13.5,
                fontWeight: "600",
                color: c.foreground,
                flex: 1,
              }}
              numberOfLines={1}
            >
              {title}
            </Text>
            <PaletteDots
              colors={themeData.colors}
              appearance={themeData.appearance}
              surfaceColor={c.surface1}
            />
          </View>

          {subtitle ? (
            <Text
              style={{ fontSize: 11.5, lineHeight: 16, color: c.foregroundMuted }}
              numberOfLines={1}
            >
              {subtitle}
            </Text>
          ) : null}
        </View>

        {/* Bottom-Aligned Clean Action Footer */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingTop: 9,
            borderTopWidth: 1,
            borderTopColor: withAlpha(c.border, 0.7),
            gap: 6,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            {isActive ? (
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 4,
                  height: 28,
                  paddingHorizontal: 10,
                  borderRadius: 7,
                  backgroundColor: withAlpha(c.accent, 0.14),
                }}
              >
                <Icon name="Check" size={12} color={c.accent} />
                <Text style={{ fontSize: 12, fontWeight: "600", color: c.accent }} numberOfLines={1}>
                  {strings.actionApplied}
                </Text>
              </View>
            ) : (
              <Pressable
                accessibilityRole="button"
                disabled={!canControlHostAppearance}
                onPress={onApply}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 5,
                  height: 28,
                  paddingHorizontal: 10,
                  borderRadius: 7,
                  backgroundColor: c.surface2,
                  borderWidth: 1,
                  borderColor: c.border,
                  opacity: canControlHostAppearance ? 1 : 0.5,
                }}
              >
                <Icon name="Paintbrush" size={12} color={c.foreground} />
                <Text style={{ fontSize: 12, fontWeight: "500", color: c.foreground }} numberOfLines={1}>
                  {strings.actionApply}
                </Text>
              </Pressable>
            )}

            <Pressable
              accessibilityRole="button"
              onPress={onPrimarySecondary}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 4.5,
                height: 28,
                paddingHorizontal: 8,
                borderRadius: 7,
                backgroundColor: "transparent",
              }}
            >
              <Icon
                name={isCustom ? "SlidersHorizontal" : "Copy"}
                size={12}
                color={c.foregroundMuted}
              />
              <Text style={{ fontSize: 12, fontWeight: "500", color: c.foregroundMuted }} numberOfLines={1}>
                {isCustom ? strings.actionEdit : strings.actionCustomize}
              </Text>
            </Pressable>
          </View>

          <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
            <GhostIconButton
              icon="Sparkles"
              label={isFavorite ? strings.actionUnfavorite : strings.actionFavorite}
              color={isFavorite ? c.accent : c.foregroundMuted}
              hoverColor={isFavorite ? c.accent : c.foreground}
              activeBg={isFavorite ? withAlpha(c.accent, 0.13) : undefined}
              hoverBg={isFavorite ? withAlpha(c.accent, 0.18) : withAlpha(c.foreground, 0.06)}
              onPress={onToggleFavorite}
            />
            <GhostIconButton
              icon="Download"
              label={strings.actionCopyJson}
              color={c.foregroundMuted}
              hoverColor={c.foreground}
              hoverBg={withAlpha(c.foreground, 0.06)}
              onPress={onExport}
            />
            {onDelete ? (
              <GhostIconButton
                icon="Trash2"
                label={strings.actionDelete}
                color={c.foregroundMuted}
                hoverColor={c.statusDanger}
                hoverBg={withAlpha(c.statusDanger, 0.12)}
                onPress={onDelete}
              />
            ) : null}
          </View>
        </View>
      </View>
    </View>
  );
}

function BuiltinThemeTile({
  hostTheme,
  strings,
  spec,
  label,
  active,
  onApply,
  onFork,
}: {
  hostTheme: PluginTheme;
  strings: StudioStrings;
  spec: PaseoBuiltinThemeSpec;
  label: string;
  active: boolean;
  onApply(): void;
  onFork(): void;
}) {
  const c = hostTheme.colors;
  const [hovered, setHovered] = useState(false);

  return (
    <View
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      style={[
        getOpticalCardStyle(hostTheme, {
          radius: 11,
          active,
          hovered,
        }),
        {
          flex: 1,
          flexDirection: "row",
          alignItems: "center",
          paddingLeft: 9,
          paddingRight: 6,
          paddingVertical: 8,
          gap: 9,
        },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        disabled={active || !canControlHostAppearance}
        onPress={onApply}
        style={{
          flex: 1,
          flexDirection: "row",
          alignItems: "center",
          gap: 9,
          opacity: !canControlHostAppearance && !active ? 0.6 : 1,
        }}
      >
        {/* 34x34 Miniature Swatch Chip */}
        <View
          style={{
            width: 34,
            height: 34,
            borderRadius: 8,
            backgroundColor: spec.colors.background,
            borderWidth: 1,
            borderColor: spec.colors.border,
            alignItems: "center",
            justifyContent: "center",
            position: "relative",
          }}
        >
          <Text
            style={{
              fontSize: 12.5,
              fontWeight: "700",
              color: spec.colors.foreground,
              letterSpacing: -0.3,
            }}
          >
            Aa
          </Text>
          <View
            style={{
              position: "absolute",
              right: 4,
              bottom: 4,
              width: 6,
              height: 6,
              borderRadius: 999,
              backgroundColor: spec.colors.accent,
            }}
          />
        </View>

        <View style={{ flex: 1, gap: 2 }}>
          <Text
            style={{
              fontSize: 12.5,
              fontWeight: active ? "600" : "500",
              color: c.foreground,
            }}
            numberOfLines={1}
          >
            {label}
          </Text>
          <Text
            style={{
              fontSize: 10.5,
              fontWeight: active ? "600" : "400",
              color: active ? c.accent : c.foregroundMuted,
            }}
            numberOfLines={1}
          >
            {active
              ? strings.badgeActive
              : spec.appearance === "light"
                ? strings.badgeLight
                : strings.badgeDark}
          </Text>
        </View>
      </Pressable>

      <GhostIconButton
        icon="Copy"
        label={strings.actionCustomize}
        color={c.foregroundMuted}
        hoverColor={c.foreground}
        hoverBg={withAlpha(c.foreground, 0.06)}
        onPress={onFork}
      />
    </View>
  );
}

export function GalleryTab({
  hostTheme,
  locale,
  strings,
  compact,
  hostAppearance,
  customThemes,
  hiddenPresetIds,
  favoriteIds,
  onApplyPluginTheme,
  onApplyBuiltinTheme,
  onForkTheme,
  onForkBuiltinTheme,
  onEditCustomTheme,
  onDeleteCustomTheme,
  onDeletePresetTheme,
  onOpenRestorePresets,
  onToggleFavorite,
  onOpenImportExport,
}: GalleryTabProps) {
  const [filter, setFilter] = useState<GalleryFilter>("all");
  const [containerWidth, setContainerWidth] = useState<number>(compact ? 360 : 1040);
  const c = hostTheme.colors;
  const favSet = new Set(favoriteIds);
  const hiddenPresetSet = new Set(hiddenPresetIds);

  const handleLayout = (event: LayoutChangeEvent) => {
    const w = Math.round(event.nativeEvent.layout.width);
    if (w > 0 && Math.abs(w - containerWidth) >= 12) {
      setContainerWidth(w);
    }
  };

  const curatedCols = compact || containerWidth < 580 ? 1 : containerWidth < 900 ? 2 : 3;
  const builtinCols = compact || containerWidth < 520 ? 1 : containerWidth < 760 ? 2 : 4;

  const matchesFilter = (appearance: "light" | "dark", isCustom: boolean) => {
    if (filter === "all") return true;
    if (filter === "custom") return isCustom;
    return appearance === filter;
  };

  const activePresets = CURATED_PRESETS.filter((p) => !hiddenPresetSet.has(p.id));
  const hiddenPresetCount = CURATED_PRESETS.length - activePresets.length;
  const visibleCustom = customThemes.filter((t) => matchesFilter(t.appearance, true));
  const visiblePresets: readonly ThemePreset[] =
    filter === "custom"
      ? []
      : activePresets.filter((p) => matchesFilter(p.appearance, false));
  const visibleBuiltins =
    filter === "custom"
      ? []
      : PASEO_BUILTIN_THEMES.filter(
          (spec) => filter === "all" || spec.id === "auto" || spec.appearance === filter,
        );

  const isPluginActive = (id: string) =>
    canControlHostAppearance && hostAppearance.pluginThemeId === themeCatalogId(id);

  const isBuiltinActive = (id: string) =>
    canControlHostAppearance && !hostAppearance.pluginThemeId && hostAppearance.theme === id;

  const eclipseIsDark =
    filter === "dark" ? true : filter === "light" ? false : isDarkHostTheme(hostTheme);

  const filterBar = (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <EclipseThemeButton
        isDark={eclipseIsDark}
        theme={hostTheme}
        accessibilityLabel={eclipseIsDark ? strings.filterLight : strings.filterDark}
        onPress={() => setFilter(eclipseIsDark ? "light" : "dark")}
      />
      <FluidSegmentedControl<GalleryFilter>
        theme={hostTheme}
        size="sm"
        value={filter}
        onChange={setFilter}
        options={[
          { value: "all", label: strings.filterAll },
          { value: "light", label: strings.filterLight },
          { value: "dark", label: strings.filterDark },
          { value: "custom", label: `${strings.filterCustom} (${customThemes.length})` },
        ]}
      />
    </View>
  );

  const customRows = chunkIntoRows(visibleCustom, curatedCols);
  const presetRows = chunkIntoRows(visiblePresets, curatedCols);
  const builtinRows = chunkIntoRows(visibleBuiltins, builtinCols);

  const showFilterOnCustom = filter === "custom" || visibleCustom.length > 0;

  return (
    <View style={{ gap: 24 }} onLayout={handleLayout}>
      {!canControlHostAppearance ? (
        <View
          style={{
            padding: 12,
            borderRadius: 9,
            backgroundColor: withAlpha(c.accent, 0.1),
            borderWidth: 1,
            borderColor: withAlpha(c.accent, 0.25),
          }}
        >
          <Text style={{ fontSize: 12, lineHeight: 18, color: c.foreground }}>
            {strings.mobileSwitchHint}
          </Text>
        </View>
      ) : null}

      {/* Custom Themes Section */}
      {filter === "custom" || visibleCustom.length > 0 ? (
        <View style={{ gap: 12 }}>
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
            }}
          >
            <View style={{ gap: 2 }}>
              <Text style={{ fontSize: 14, fontWeight: "700", color: c.foreground }}>
                {strings.sectionCustom}
              </Text>
              <Text style={{ fontSize: 12, color: c.foregroundMuted }}>
                {strings.sectionCustomHint}
              </Text>
            </View>
            {showFilterOnCustom ? filterBar : null}
          </View>

          {visibleCustom.length === 0 ? (
            <View
              style={{
                padding: 18,
                borderRadius: 10,
                borderWidth: 1,
                borderColor: c.border,
                backgroundColor: c.surface1,
              }}
            >
              <Text style={{ fontSize: 12.5, lineHeight: 18, color: c.foregroundMuted }}>
                {strings.emptyCustomHint}
              </Text>
            </View>
          ) : (
            <View style={{ gap: 14 }}>
              {customRows.map((row, rIdx) => (
                <View key={`custom-row-${rIdx}`} style={{ flexDirection: "row", gap: 14 }}>
                  {row.map((item) => (
                    <ThemeCard
                      key={item.id}
                      hostTheme={hostTheme}
                      strings={strings}
                      title={item.name}
                      subtitle={`ID: ${item.id}`}
                      themeData={item}
                      isCustom
                      isActive={isPluginActive(item.id)}
                      isFavorite={favSet.has(item.id)}
                      onApply={() => onApplyPluginTheme(item)}
                      onPrimarySecondary={() => onEditCustomTheme(item.id)}
                      onToggleFavorite={() => onToggleFavorite(item.id)}
                      onExport={() => onOpenImportExport(item)}
                      onDelete={() => onDeleteCustomTheme(item.id)}
                    />
                  ))}
                  {Array.from({ length: curatedCols - row.length }).map((_, spIdx) => (
                    <View key={`custom-sp-${rIdx}-${spIdx}`} style={{ flex: 1 }} />
                  ))}
                </View>
              ))}
            </View>
          )}
        </View>
      ) : null}

      {/* Curated Presets Section (Responsive 3-Column Desktop Grid) */}
      {filter !== "custom" ? (
        <View style={{ gap: 12 }}>
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
            }}
          >
            <View style={{ gap: 2 }}>
              <Text style={{ fontSize: 14, fontWeight: "700", color: c.foreground }}>
                {strings.sectionCurated(activePresets.length)}
              </Text>
              <Text style={{ fontSize: 12, color: c.foregroundMuted }}>
                {strings.sectionCuratedHint}
              </Text>
            </View>
            <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
              {hiddenPresetCount > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={onOpenRestorePresets}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 5,
                    height: 30,
                    paddingHorizontal: 10,
                    borderRadius: 8,
                    backgroundColor: c.surface1,
                    borderWidth: 1,
                    borderColor: c.border,
                  }}
                >
                  <Icon name="RotateCcw" size={12} color={c.foregroundMuted} />
                  <Text style={{ fontSize: 11.5, fontWeight: "500", color: c.foreground }}>
                    {strings.actionRestorePresets(hiddenPresetCount)}
                  </Text>
                </Pressable>
              ) : null}
              {!showFilterOnCustom ? filterBar : null}
            </View>
          </View>

          {visiblePresets.length === 0 ? (
            <View
              style={{
                padding: 18,
                borderRadius: 10,
                borderWidth: 1,
                borderColor: c.border,
                backgroundColor: c.surface1,
                flexDirection: compact ? "column" : "row",
                alignItems: compact ? "flex-start" : "center",
                justifyContent: "space-between",
                gap: 12,
              }}
            >
              <Text style={{ fontSize: 12.5, lineHeight: 18, color: c.foregroundMuted, flex: 1 }}>
                {strings.emptyCuratedHint}
              </Text>
              {hiddenPresetCount > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={onOpenRestorePresets}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 5,
                    height: 30,
                    paddingHorizontal: 11,
                    borderRadius: 8,
                    backgroundColor: c.surface2,
                    borderWidth: 1,
                    borderColor: c.border,
                  }}
                >
                  <Icon name="RotateCcw" size={12} color={c.foreground} />
                  <Text style={{ fontSize: 12, fontWeight: "500", color: c.foreground }}>
                    {strings.actionRestorePresets(hiddenPresetCount)}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : (
            <View style={{ gap: 14 }}>
              {presetRows.map((row, rIdx) => (
                <View key={`preset-row-${rIdx}`} style={{ flexDirection: "row", gap: 14 }}>
                  {row.map((preset) => (
                    <ThemeCard
                      key={preset.id}
                      hostTheme={hostTheme}
                      strings={strings}
                      title={locale === "zh" ? preset.nameZh : preset.name}
                      subtitle={locale === "zh" ? preset.taglineZh : preset.taglineEn}
                      themeData={preset}
                      isCustom={false}
                      isActive={isPluginActive(preset.id)}
                      isFavorite={favSet.has(preset.id)}
                      onApply={() => onApplyPluginTheme(preset)}
                      onPrimarySecondary={() => onForkTheme(preset)}
                      onToggleFavorite={() => onToggleFavorite(preset.id)}
                      onExport={() => onOpenImportExport(preset)}
                      onDelete={() => onDeletePresetTheme(preset.id)}
                    />
                  ))}
                  {Array.from({ length: curatedCols - row.length }).map((_, spIdx) => (
                    <View key={`preset-sp-${rIdx}-${spIdx}`} style={{ flex: 1 }} />
                  ))}
                </View>
              ))}
            </View>
          )}
        </View>
      ) : null}

      {/* Paseo Native Built-in Themes (Symmetrical 4x2 Compact Grid) */}
      {visibleBuiltins.length > 0 ? (
        <View
          style={{
            gap: 12,
            paddingTop: 18,
            borderTopWidth: 1,
            borderTopColor: withAlpha(c.border, 0.7),
          }}
        >
          <View style={{ gap: 2 }}>
            <Text style={{ fontSize: 13.5, fontWeight: "600", color: c.foreground }}>
              {strings.sectionBuiltin}
            </Text>
            <Text style={{ fontSize: 11.5, color: c.foregroundMuted }}>
              {strings.sectionBuiltinHint}
            </Text>
          </View>

          <View style={{ gap: 10 }}>
            {builtinRows.map((row, rIdx) => (
              <View key={`builtin-row-${rIdx}`} style={{ flexDirection: "row", gap: 10 }}>
                {row.map((spec) => (
                  <BuiltinThemeTile
                    key={spec.id}
                    hostTheme={hostTheme}
                    strings={strings}
                    spec={spec}
                    label={locale === "zh" ? spec.nameZh : spec.name}
                    active={isBuiltinActive(spec.id)}
                    onApply={() => onApplyBuiltinTheme(spec)}
                    onFork={() => onForkBuiltinTheme(spec)}
                  />
                ))}
                {Array.from({ length: builtinCols - row.length }).map((_, spIdx) => (
                  <View key={`builtin-sp-${rIdx}-${spIdx}`} style={{ flex: 1 }} />
                ))}
              </View>
            ))}
          </View>
        </View>
      ) : null}
    </View>
  );
}
