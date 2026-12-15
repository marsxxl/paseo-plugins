import type { PluginCleanup } from "@getpaseo/plugin";
import type { PluginClientContext, SettingsState } from "@getpaseo/plugin/client";
import { useSyncExternalStore } from "react";
import { isValidHex } from "../shared/color-math";
import {
  buildStudioPolishCssSlices,
  DEFAULT_STUDIO_SETTINGS,
  themeCatalogId,
  themeStudioSettings,
  toPluginThemeContribution,
  type ThemeLike,
  type ThemeStudioSettings,
} from "../shared/contracts";
import { CURATED_PRESETS } from "../shared/presets";
import {
  applyStudioPolishStyles,
  hasMigratedStudioCacheToDevice,
  invalidateCachedThemeVars,
  markMigratedStudioCacheToDevice,
  readCachedStudioSettings,
  readHostAppearance,
  writeCachedStudioSettings,
} from "./web";

type Listener = () => void;

export class ThemeStudioStore {
  private readonly client: PluginClientContext;
  private readonly listeners = new Set<Listener>();
  private readonly presetCleanups = new Map<string, PluginCleanup>();
  private readonly customCleanups = new Map<string, { sig: string; remove: PluginCleanup }>();
  private settings: ThemeStudioSettings;
  private pendingDeviceMigration: ThemeStudioSettings | null;
  private deviceMigrationInFlight = false;
  private hasLiveUpdate = false;
  private disposed = false;

  constructor(client: PluginClientContext) {
    this.client = client;
    const cached = readCachedStudioSettings();
    this.settings = cached ?? DEFAULT_STUDIO_SETTINGS;
    this.pendingDeviceMigration =
      cached &&
      !hasMigratedStudioCacheToDevice() &&
      JSON.stringify(cached) !== JSON.stringify(DEFAULT_STUDIO_SETTINGS)
        ? cached
        : null;
  }

  start(): void {
    // 1. Register visible built-in curated themes synchronously at startup.
    this.reconcilePresetThemes();
    // 2. Immediately register any cached custom themes (prevents startup flash) and apply polish CSS.
    this.reconcileCustomThemes();
    this.syncPolishCss();
  }

  getSettings(): ThemeStudioSettings {
    return this.settings;
  }

  getAllThemes(): ThemeLike[] {
    const hiddenSet = new Set(this.settings.hiddenPresetIds);
    return [
      ...CURATED_PRESETS.filter((p) => !hiddenSet.has(p.id)),
      ...this.settings.customThemes,
    ];
  }

  private applySettings(next: ThemeStudioSettings): void {
    if (this.disposed) return;
    if (JSON.stringify(next) === JSON.stringify(this.settings)) return;
    const prev = this.settings;
    this.settings = next;
    writeCachedStudioSettings(next);
    const presetsChanged =
      JSON.stringify(prev.hiddenPresetIds) !== JSON.stringify(next.hiddenPresetIds);
    const customChanged =
      JSON.stringify(prev.customThemes) !== JSON.stringify(next.customThemes);
    if (presetsChanged) {
      this.reconcilePresetThemes();
    }
    if (customChanged) {
      this.reconcileCustomThemes();
    }
    if (
      JSON.stringify(prev.polish) !== JSON.stringify(next.polish) ||
      presetsChanged ||
      customChanged
    ) {
      this.syncPolishCss();
    }
    for (const listener of this.listeners) {
      listener();
    }
  }

  /**
   * One-time migration when upgrading from host-scoped settings to pure-client device settings.
   * Returns true while migration is triggered/in-flight so callers do not clobber cached user
   * preferences with empty defaults before the migrated values commit.
   */
  migrateDeviceSettingsIfNeeded(
    settingsState: SettingsState<typeof themeStudioSettings.schema>,
  ): boolean {
    if (this.disposed || settingsState.status !== "ready" || !this.pendingDeviceMigration) {
      return false;
    }
    if (JSON.stringify(settingsState.values) !== JSON.stringify(DEFAULT_STUDIO_SETTINGS)) {
      this.pendingDeviceMigration = null;
      markMigratedStudioCacheToDevice();
      return false;
    }
    if (this.deviceMigrationInFlight) {
      return true;
    }
    this.deviceMigrationInFlight = true;
    const snapshot = this.pendingDeviceMigration;
    void settingsState
      .save(snapshot, settingsState.revision)
      .then((ok) => {
        if (ok) {
          this.pendingDeviceMigration = null;
          markMigratedStudioCacheToDevice();
        }
      })
      .catch(() => {
        // Retry on next ready notification if device storage was transiently unavailable.
      })
      .finally(() => {
        this.deviceMigrationInFlight = false;
      });
    return true;
  }

  hydrateFromStartup(next: ThemeStudioSettings): void {
    if (this.disposed || this.hasLiveUpdate) return;
    this.applySettings(next);
  }

  updateSettings(next: ThemeStudioSettings): void {
    if (this.disposed) return;
    this.hasLiveUpdate = true;
    this.applySettings(next);
  }

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private findActiveTheme(pluginThemeId: string | null): ThemeLike | null {
    if (!pluginThemeId) return null;
    for (const theme of this.getAllThemes()) {
      if (themeCatalogId(theme.id) === pluginThemeId) {
        return theme;
      }
    }
    return null;
  }

  syncPolishCss(): void {
    if (this.disposed) return;
    const activePluginThemeId = readHostAppearance().pluginThemeId;
    const activeTheme = this.findActiveTheme(activePluginThemeId);
    const activeThemeHasSidebar = activeTheme ? isValidHex(activeTheme.colors.sidebar) : false;
    const slices = buildStudioPolishCssSlices(
      this.settings.polish,
      activeThemeHasSidebar,
      activePluginThemeId,
      activeTheme,
    );
    applyStudioPolishStyles(slices);
  }

  private reconcilePresetThemes(): void {
    const hiddenSet = new Set(this.settings.hiddenPresetIds);
    for (const preset of CURATED_PRESETS) {
      const existing = this.presetCleanups.get(preset.id);
      if (hiddenSet.has(preset.id)) {
        if (existing) {
          try {
            void existing();
          } catch {
            // ignore cleanup failure
          }
          this.presetCleanups.delete(preset.id);
          invalidateCachedThemeVars(themeCatalogId(preset.id));
        }
        continue;
      }
      if (existing) continue;
      try {
        const remove = this.client.addTheme(toPluginThemeContribution(preset));
        this.presetCleanups.set(preset.id, remove);
      } catch {
        // Isolate theme registration errors so remaining presets and store startup still proceed.
      }
    }
  }

  private reconcileCustomThemes(): void {
    const nextIds = new Set<string>();
    for (const custom of this.settings.customThemes) {
      nextIds.add(custom.id);
      const sig = JSON.stringify(custom);
      const existing = this.customCleanups.get(custom.id);
      if (existing && existing.sig === sig) continue;
      if (existing) {
        try {
          void existing.remove();
        } catch {
          // ignore cleanup failure
        }
        this.customCleanups.delete(custom.id);
        invalidateCachedThemeVars(themeCatalogId(custom.id));
      }
      try {
        const remove = this.client.addTheme(toPluginThemeContribution(custom));
        this.customCleanups.set(custom.id, { sig, remove });
      } catch {
        // Isolate malformed custom theme so remaining themes, CSS, and listeners still update.
      }
    }

    for (const [id, entry] of [...this.customCleanups.entries()]) {
      if (!nextIds.has(id)) {
        try {
          void entry.remove();
        } catch {
          // ignore cleanup failure
        }
        this.customCleanups.delete(id);
        invalidateCachedThemeVars(themeCatalogId(id));
      }
    }
  }

  dispose(): void {
    this.disposed = true;
    for (const remove of this.presetCleanups.values()) {
      try {
        void remove();
      } catch {
        // Isolate cleanup failure so remaining theme registrations still tear down cleanly.
      }
    }
    this.presetCleanups.clear();
    for (const entry of this.customCleanups.values()) {
      try {
        void entry.remove();
      } catch {
        // Isolate cleanup failure so remaining custom themes still tear down cleanly.
      }
    }
    this.customCleanups.clear();
    this.listeners.clear();
  }
}

export function useStudioStoreSettings(store: ThemeStudioStore): ThemeStudioSettings {
  return useSyncExternalStore(
    store.subscribe,
    () => store.getSettings(),
    () => store.getSettings(),
  );
}
