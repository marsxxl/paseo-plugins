import {
  useSettings,
  type PluginClientContext,
  type PluginScreenProps,
  type PluginSurfaceProps,
} from "@getpaseo/plugin/client";
import {
  copyText,
  Icon,
  Modal,
  SettingsAction,
  TextInput,
  useToast,
  type ToastApi,
} from "@getpaseo/plugin/client/ui";
import { useEffect, useMemo, useRef, useState } from "react";
import { Platform, Pressable, ScrollView, Text, View } from "react-native";
import { derivePaletteFromSeeds, withAlpha } from "../shared/color-math";
import {
  makeCustomThemeId,
  MAX_CUSTOM_THEMES,
  MAX_THEME_NAME_LENGTH,
  parseImportedThemesJson,
  serializeThemeExport,
  themeCatalogId,
  themeStudioSettings,
  type CustomTheme,
  type ThemeLike,
  type ThemeStudioSettings,
} from "../shared/contracts";
import {
  CURATED_PRESETS,
  type PaseoBuiltinThemeSpec,
} from "../shared/presets";
import { EditorTab } from "./editor-tab";
import { GalleryTab } from "./gallery-tab";
import { getStrings, resolveLocale } from "./i18n";
import {
  FluidSegmentedControl,
  getOpticalButtonShadow,
  getStickyBarStyle,
} from "./optical-ui";
import { PolishTab } from "./polish-tab";
import type { ThemeStudioStore } from "./theme-store";
import {
  applyBuiltinAppTheme,
  applyPluginAppTheme,
  canControlHostAppearance,
  invalidateCachedThemeVars,
  readHostAppearance,
  showStudioCenterWebToast,
} from "./web";

type StudioTab = "gallery" | "editor" | "polish";
type SavePhase = "idle" | "saving" | "awaiting-revision" | "reloading";

interface QueuedSave {
  updater: (base: ThemeStudioSettings) => ThemeStudioSettings;
  quiet: boolean;
  attempt: number;
  resolve: (ok: boolean) => void;
}

interface InFlightSave {
  sentValues: ThemeStudioSettings;
  baseRevision: string;
}

const MAX_CONFLICT_RETRIES = 2;
const REVISION_WATCHDOG_MS = 600;
const POST_RELOAD_SETTLE_MS = 180;

function makeForkedThemeName(baseName: string, suffix: string): string {
  const trimmed = baseName.trim() || "Theme";
  const maxBase = Math.max(1, MAX_THEME_NAME_LENGTH - suffix.length);
  return `${trimmed.slice(0, maxBase).trimEnd()}${suffix}`.slice(0, MAX_THEME_NAME_LENGTH);
}

interface StudioScreenInternalProps extends PluginSurfaceProps {
  client: PluginClientContext;
  store: ThemeStudioStore;
  embeddedInSettings: boolean;
  params?: Record<string, string>;
}

function StudioScreenBody({
  theme,
  layout,
  client,
  store,
  embeddedInSettings,
  params,
}: StudioScreenInternalProps) {
  const c = theme.colors;
  const nativeToast = useToast();
  const themeRef = useRef(theme);
  themeRef.current = theme;
  const toast = useMemo<ToastApi>(
    () => ({
      show(message, options) {
        if (
          showStudioCenterWebToast(message, {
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
        if (showStudioCenterWebToast(message, { variant: "error", theme: themeRef.current })) {
          return;
        }
        nativeToast.error(message);
      },
    }),
    [nativeToast],
  );
  const settingsState = useSettings(themeStudioSettings);

  const initialTab: StudioTab =
    params?.tab === "editor" || params?.tab === "polish" ? params.tab : "gallery";
  const [tab, setTab] = useState<StudioTab>(initialTab);
  const [selectedEditId, setSelectedEditId] = useState<string | null>(params?.editId ?? null);

  // Import / Export Modal state
  const [ioOpen, setIoOpen] = useState(false);
  const [ioExportTarget, setIoExportTarget] = useState<ThemeLike | null>(null);
  const [importText, setImportText] = useState("");
  const [importError, setImportError] = useState("");
  // Restore Removed Presets Modal state
  const [restoreOpen, setRestoreOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);

  useEffect(() => {
    if (params?.tab === "gallery" || params?.tab === "editor" || params?.tab === "polish") {
      setTab(params.tab);
    }
    if (params?.editId) {
      setSelectedEditId(params.editId);
    }
  }, [params?.tab, params?.editId]);

  const mountedRef = useRef(true);
  const latestSettingsRef = useRef(settingsState);
  latestSettingsRef.current = settingsState;
  const lastSyncedRevisionRef = useRef<string | null>(null);
  const queueRef = useRef<QueuedSave[]>([]);
  const phaseRef = useRef<SavePhase>("idle");
  const inFlightRef = useRef<InFlightSave | null>(null);
  const postReloadFailedRevRef = useRef<string | null>(null);
  const postReloadSuccessRef = useRef<{
    savedRevision: string;
    savedValues: ThemeStudioSettings;
  } | null>(null);
  const watchdogTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const idleWaitersRef = useRef<Array<() => void>>([]);
  const [optimisticValues, setOptimisticValues] = useState<ThemeStudioSettings | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const currentValues: ThemeStudioSettings =
    optimisticValues ??
    (settingsState.status === "ready" ? settingsState.values : store.getSettings());

  const locale = resolveLocale(currentValues.language, client.i18n.locale);
  const strings = useMemo(() => getStrings(locale), [locale]);
  const latestStringsRef = useRef(strings);
  latestStringsRef.current = strings;
  const hostAppearance = useMemo(
    () => readHostAppearance(),
    [c.surface0, c.surface1, c.foreground, c.accent],
  );

  const clearWatchdog = () => {
    if (watchdogTimerRef.current !== null) {
      clearTimeout(watchdogTimerRef.current);
      watchdogTimerRef.current = null;
    }
  };

  const syncOptimisticPreview = () => {
    if (!mountedRef.current) return;
    const base =
      (phaseRef.current === "saving" || phaseRef.current === "awaiting-revision") &&
      inFlightRef.current
        ? inFlightRef.current.sentValues
        : latestSettingsRef.current.status === "ready"
          ? latestSettingsRef.current.values
          : store.getSettings();
    let preview = base;
    for (const item of queueRef.current) {
      preview = item.updater(preview);
    }
    setOptimisticValues(preview);
  };

  const failAllPending = (explicitError?: string) => {
    clearWatchdog();
    phaseRef.current = "idle";
    inFlightRef.current = null;
    postReloadFailedRevRef.current = null;
    postReloadSuccessRef.current = null;
    const dropped = queueRef.current.splice(0);
    for (const item of dropped) item.resolve(false);
    if (mountedRef.current) {
      setIsSaving(false);
      setOptimisticValues(null);
      toast.error(
        explicitError ||
          latestSettingsRef.current.saveError ||
          latestStringsRef.current.toastSaveFailed,
      );
    }
  };

  const triggerReloadForConflict = (failedRevision: string) => {
    clearWatchdog();
    phaseRef.current = "reloading";
    inFlightRef.current = null;
    postReloadSuccessRef.current = null;
    postReloadFailedRevRef.current = failedRevision;
    void latestSettingsRef.current
      .reload()
      .then(() => {
        if (!mountedRef.current || postReloadFailedRevRef.current !== failedRevision) return;
        const cur = latestSettingsRef.current;
        if (cur.status === "ready" && cur.revision !== failedRevision) {
          postReloadFailedRevRef.current = null;
          phaseRef.current = "idle";
          syncOptimisticPreview();
          flushSaveQueue();
          return;
        }
        if (cur.status === "error" || cur.status === "invalid") {
          failAllPending(cur.error);
          return;
        }
        // Allow one brief React commit window for useSettings to publish the reloaded revision.
        clearWatchdog();
        watchdogTimerRef.current = setTimeout(() => {
          watchdogTimerRef.current = null;
          if (!mountedRef.current || postReloadFailedRevRef.current !== failedRevision) return;
          const after = latestSettingsRef.current;
          if (after.status === "ready" && after.revision !== failedRevision) {
            postReloadFailedRevRef.current = null;
            phaseRef.current = "idle";
            syncOptimisticPreview();
            flushSaveQueue();
          } else {
            // Revision did not advance after reload: genuine validation/server error, stop retrying.
            failAllPending(
              after.status === "error" || after.status === "invalid" ? after.error : undefined,
            );
          }
        }, POST_RELOAD_SETTLE_MS);
      })
      .catch(() => {
        if (mountedRef.current && postReloadFailedRevRef.current === failedRevision) {
          failAllPending();
        }
      });
  };

  const triggerWatchdogReloadAfterSuccess = (
    savedRevision: string,
    savedValues: ThemeStudioSettings,
  ) => {
    clearWatchdog();
    phaseRef.current = "reloading";
    postReloadFailedRevRef.current = null;
    postReloadSuccessRef.current = { savedRevision, savedValues };
    const finishPostSuccessReload = () => {
      if (!mountedRef.current || !postReloadSuccessRef.current) return;
      const cur = latestSettingsRef.current;
      postReloadSuccessRef.current = null;
      inFlightRef.current = null;
      phaseRef.current = "idle";
      if (cur.status === "ready") {
        const synced =
          cur.revision !== savedRevision ||
          JSON.stringify(cur.values) === JSON.stringify(savedValues);
        if (queueRef.current.length > 0) {
          if (synced) {
            syncOptimisticPreview();
            flushSaveQueue();
          } else {
            // Refuse to overwrite confirmed edits against stale pre-save values.
            failAllPending(latestStringsRef.current.toastSaveFailed);
          }
          return;
        }
        setIsSaving(false);
        setOptimisticValues(null);
        return;
      }
      if (queueRef.current.length > 0) {
        failAllPending(cur.status === "error" || cur.status === "invalid" ? cur.error : undefined);
      } else {
        setIsSaving(false);
        setOptimisticValues(null);
      }
    };
    void latestSettingsRef.current
      .reload()
      .then(() => {
        if (!mountedRef.current || !postReloadSuccessRef.current) return;
        const cur = latestSettingsRef.current;
        if (cur.status === "ready" && cur.revision !== savedRevision) {
          finishPostSuccessReload();
          return;
        }
        clearWatchdog();
        watchdogTimerRef.current = setTimeout(() => {
          watchdogTimerRef.current = null;
          finishPostSuccessReload();
        }, POST_RELOAD_SETTLE_MS);
      })
      .catch(() => {
        finishPostSuccessReload();
      });
  };

  const flushSaveQueue = () => {
    if (phaseRef.current !== "idle" || queueRef.current.length === 0) return;
    const state = latestSettingsRef.current;
    if (state.status !== "ready") {
      if (state.status === "error" || state.status === "invalid") {
        failAllPending(state.error);
      }
      return;
    }
    if (state.saving) return;

    const batch = queueRef.current.splice(0);
    const rev = state.revision;
    let next = state.values;
    let showSavedToast = false;
    let maxAttempt = 0;
    for (const item of batch) {
      next = item.updater(next);
      if (!item.quiet) showSavedToast = true;
      if (item.attempt > maxAttempt) maxAttempt = item.attempt;
    }

    // Short-circuit pure no-op updates without issuing a redundant save round-trip.
    if (JSON.stringify(next) === JSON.stringify(state.values)) {
      for (const item of batch) item.resolve(true);
      if (mountedRef.current) {
        if (queueRef.current.length > 0) {
          syncOptimisticPreview();
          flushSaveQueue();
        } else {
          setIsSaving(false);
          setOptimisticValues(null);
        }
      }
      return;
    }

    phaseRef.current = "saving";
    inFlightRef.current = { sentValues: next, baseRevision: rev };
    if (mountedRef.current) {
      setIsSaving(true);
      syncOptimisticPreview();
    }

    void state
      .save(next, rev)
      .then((ok) => {
        if (ok) {
          store.updateSettings(next);
          for (const item of batch) item.resolve(true);
          if (mountedRef.current && showSavedToast) {
            toast.show(latestStringsRef.current.toastSaved, {
              variant: "success",
              durationMs: 1800,
            });
          }
          if (!mountedRef.current) {
            inFlightRef.current = null;
            phaseRef.current = "idle";
            return;
          }
          const cur = latestSettingsRef.current;
          if (cur.status === "ready" && cur.revision !== rev) {
            inFlightRef.current = null;
            phaseRef.current = "idle";
            if (queueRef.current.length > 0) {
              syncOptimisticPreview();
              flushSaveQueue();
            } else {
              setIsSaving(false);
              setOptimisticValues(null);
            }
          } else {
            // Keep optimistic state intact until useSettings commits the new revision;
            // never fire a follow-up save against the stale pre-save revision.
            phaseRef.current = "awaiting-revision";
            clearWatchdog();
            watchdogTimerRef.current = setTimeout(() => {
              watchdogTimerRef.current = null;
              if (mountedRef.current && phaseRef.current === "awaiting-revision") {
                triggerWatchdogReloadAfterSuccess(rev, next);
              }
            }, REVISION_WATCHDOG_MS);
          }
        } else {
          if (!mountedRef.current) {
            inFlightRef.current = null;
            phaseRef.current = "idle";
            for (const item of batch) item.resolve(false);
            const dropped = queueRef.current.splice(0);
            for (const item of dropped) item.resolve(false);
            return;
          }
          if (maxAttempt < MAX_CONFLICT_RETRIES && latestSettingsRef.current.status === "ready") {
            const retried = batch.map((item) => ({
              ...item,
              attempt: item.attempt + 1,
            }));
            queueRef.current.unshift(...retried);
            triggerReloadForConflict(rev);
          } else {
            for (const item of batch) item.resolve(false);
            failAllPending();
            void latestSettingsRef.current.reload();
          }
        }
      })
      .catch(() => {
        for (const item of batch) item.resolve(false);
        failAllPending(latestStringsRef.current.toastSaveFailed);
      });
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearWatchdog();
      phaseRef.current = "idle";
      inFlightRef.current = null;
      postReloadFailedRevRef.current = null;
      postReloadSuccessRef.current = null;
      const dropped = queueRef.current.splice(0);
      for (const item of dropped) item.resolve(false);
      const waiters = idleWaitersRef.current.splice(0);
      for (const resolve of waiters) resolve();
    };
  }, []);

  const readyRevision = settingsState.status === "ready" ? settingsState.revision : null;
  useEffect(() => {
    if (settingsState.status === "ready") {
      if (store.migrateDeviceSettingsIfNeeded(settingsState)) {
        return;
      }
      if (lastSyncedRevisionRef.current !== settingsState.revision) {
        lastSyncedRevisionRef.current = settingsState.revision;
        if (
          (phaseRef.current === "idle" && queueRef.current.length === 0) ||
          (phaseRef.current === "awaiting-revision" &&
            inFlightRef.current !== null &&
            settingsState.revision !== inFlightRef.current.baseRevision)
        ) {
          store.updateSettings(settingsState.values);
        }
      }

      if (
        phaseRef.current === "awaiting-revision" &&
        inFlightRef.current !== null &&
        settingsState.revision !== inFlightRef.current.baseRevision
      ) {
        clearWatchdog();
        inFlightRef.current = null;
        phaseRef.current = "idle";
        if (queueRef.current.length > 0) {
          syncOptimisticPreview();
          flushSaveQueue();
        } else {
          setIsSaving(false);
          setOptimisticValues(null);
        }
        return;
      }

      if (
        phaseRef.current === "reloading" &&
        postReloadFailedRevRef.current !== null &&
        settingsState.revision !== postReloadFailedRevRef.current
      ) {
        clearWatchdog();
        postReloadFailedRevRef.current = null;
        phaseRef.current = "idle";
        syncOptimisticPreview();
        if (queueRef.current.length > 0) {
          flushSaveQueue();
        } else {
          setIsSaving(false);
          setOptimisticValues(null);
        }
        return;
      }

      if (
        phaseRef.current === "reloading" &&
        postReloadSuccessRef.current !== null &&
        settingsState.revision !== postReloadSuccessRef.current.savedRevision
      ) {
        clearWatchdog();
        postReloadSuccessRef.current = null;
        inFlightRef.current = null;
        phaseRef.current = "idle";
        syncOptimisticPreview();
        if (queueRef.current.length > 0) {
          flushSaveQueue();
        } else {
          setIsSaving(false);
          setOptimisticValues(null);
        }
        return;
      }
    } else if (
      (settingsState.status === "error" || settingsState.status === "invalid") &&
      (phaseRef.current === "reloading" || queueRef.current.length > 0)
    ) {
      failAllPending(settingsState.error);
      return;
    }

    if (phaseRef.current === "idle" && queueRef.current.length > 0 && !settingsState.saving) {
      flushSaveQueue();
    }
  }, [
    store,
    toast,
    settingsState.status,
    readyRevision,
    settingsState.saving,
    settingsState.saveError,
  ]);

  const persistSettings = (
    updater: ThemeStudioSettings | ((prev: ThemeStudioSettings) => ThemeStudioSettings),
    quiet = false,
  ): Promise<boolean> => {
    const fn = typeof updater === "function" ? updater : () => updater;
    const state = latestSettingsRef.current;
    if (state.status === "error" || state.status === "invalid") {
      toast.error(state.error || latestStringsRef.current.toastSaveFailed);
      return Promise.resolve(false);
    }
    return new Promise<boolean>((resolve) => {
      queueRef.current.push({ updater: fn, quiet, attempt: 0, resolve });
      syncOptimisticPreview();
      if (phaseRef.current === "idle") {
        flushSaveQueue();
      }
    });
  };

  useEffect(() => {
    if (
      !isSaving &&
      phaseRef.current === "idle" &&
      queueRef.current.length === 0 &&
      !latestSettingsRef.current.saving &&
      idleWaitersRef.current.length > 0
    ) {
      const waiters = idleWaitersRef.current.splice(0);
      for (const resolve of waiters) resolve();
    }
  }, [isSaving, readyRevision, settingsState.saving]);

  const drainPendingSaves = (timeoutMs = 2500): Promise<void> => {
    if (
      phaseRef.current === "idle" &&
      queueRef.current.length === 0 &&
      !latestSettingsRef.current.saving
    ) {
      return Promise.resolve();
    }
    return new Promise<void>((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        const idx = idleWaitersRef.current.indexOf(finish);
        if (idx >= 0) idleWaitersRef.current.splice(idx, 1);
        resolve();
      };
      const timer = setTimeout(finish, timeoutMs);
      idleWaitersRef.current.push(finish);
    });
  };

  const handleApplyPluginTheme = (item: ThemeLike) => {
    if (!canControlHostAppearance) {
      toast.show(strings.toastMobileThemeNote(item.name), { variant: "info", durationMs: 2800 });
      return;
    }
    void drainPendingSaves().then(() => {
      applyPluginAppTheme(themeCatalogId(item.id));
    });
  };

  const handleApplyBuiltinTheme = (spec: PaseoBuiltinThemeSpec) => {
    if (!canControlHostAppearance) return;
    void drainPendingSaves().then(() => {
      applyBuiltinAppTheme(spec.id);
    });
  };

  const createCustomThemeFrom = async (
    name: string,
    appearance: "light" | "dark",
    colors: ThemeLike["colors"],
  ) => {
    if (currentValues.customThemes.length >= MAX_CUSTOM_THEMES) {
      toast.show(strings.toastMaxThemesReached(MAX_CUSTOM_THEMES), {
        variant: "warning",
        durationMs: 2600,
      });
      return;
    }
    const safeName = (name.trim() || "Custom Theme").slice(0, MAX_THEME_NAME_LENGTH);
    const createdRef: { id: string | null } = { id: null };
    const ok = await persistSettings((prev) => {
      if (prev.customThemes.length >= MAX_CUSTOM_THEMES) {
        createdRef.id = null;
        return prev;
      }
      const existingIds = new Set(prev.customThemes.map((t) => t.id));
      const id = makeCustomThemeId(safeName, existingIds);
      const created: CustomTheme = {
        id,
        name: safeName,
        appearance,
        colors: { ...colors },
        updatedAt: new Date().toISOString(),
      };
      createdRef.id = id;
      return {
        ...prev,
        customThemes: [...prev.customThemes, created],
      };
    }, true);
    if (ok && createdRef.id) {
      setSelectedEditId(createdRef.id);
      setTab("editor");
    } else if (ok && !createdRef.id) {
      toast.show(strings.toastMaxThemesReached(MAX_CUSTOM_THEMES), {
        variant: "warning",
        durationMs: 2600,
      });
    }
  };

  const handleForkTheme = (source: ThemeLike) => {
    void createCustomThemeFrom(
      makeForkedThemeName(source.name, " Copy"),
      source.appearance,
      source.colors,
    );
  };

  const handleForkBuiltin = (spec: PaseoBuiltinThemeSpec) => {
    const derived = derivePaletteFromSeeds(
      spec.colors.background,
      spec.colors.foreground,
      spec.colors.accent,
      spec.appearance,
    );
    void createCustomThemeFrom(makeForkedThemeName(spec.name, " Custom"), spec.appearance, {
      ...derived,
      raised: spec.colors.raised,
      control: spec.colors.control,
      border: spec.colors.border,
      mutedForeground: spec.colors.mutedForeground,
    });
  };

  const handleCreateStarter = (kind: "ivory" | "dark") => {
    const preset =
      CURATED_PRESETS.find((p) =>
        kind === "ivory" ? p.id === "preset-ivory" : p.id === "preset-claude-dark",
      ) ?? CURATED_PRESETS[0]!;
    void createCustomThemeFrom(
      kind === "ivory" ? "My Ivory Theme" : "My Dark Theme",
      preset.appearance,
      preset.colors,
    );
  };

  const handleSaveEditorDraft = async (draft: CustomTheme, andApply: boolean) => {
    const stamped: CustomTheme = {
      ...draft,
      name: draft.name.trim().slice(0, MAX_THEME_NAME_LENGTH),
      updatedAt: new Date().toISOString(),
    };
    const ok = await persistSettings(
      (prev) => ({
        ...prev,
        customThemes: prev.customThemes.map((item) =>
          item.id === stamped.id ? stamped : item,
        ),
      }),
      andApply,
    );
    if (ok) {
      invalidateCachedThemeVars(themeCatalogId(stamped.id));
      if (andApply) {
        handleApplyPluginTheme(stamped);
      }
    }
    return ok;
  };

  const handleDeleteCustom = (id: string) => {
    const wasActive =
      canControlHostAppearance && readHostAppearance().pluginThemeId === themeCatalogId(id);
    const deleteRef: { nextEditId: string | null } = { nextEditId: null };
    void persistSettings(
      (prev) => {
        const remaining = prev.customThemes.filter((t) => t.id !== id);
        deleteRef.nextEditId = remaining[0]?.id ?? null;
        return {
          ...prev,
          customThemes: remaining,
          favoriteThemeIds: prev.favoriteThemeIds.filter((f) => f !== id),
        };
      },
      true,
    ).then((ok) => {
      if (ok) {
        invalidateCachedThemeVars(themeCatalogId(id));
        if (selectedEditId === id) {
          setSelectedEditId(deleteRef.nextEditId);
        }
        toast.show(strings.toastDeleted, { variant: "info", durationMs: 1800 });
        if (wasActive) {
          void drainPendingSaves().then(() => {
            applyBuiltinAppTheme("auto");
          });
        }
      }
    });
  };

  const handleDeletePreset = (id: string) => {
    if (!CURATED_PRESETS.some((p) => p.id === id)) return;
    const wasActive =
      canControlHostAppearance && readHostAppearance().pluginThemeId === themeCatalogId(id);
    void persistSettings(
      (prev) => {
        const cleaned = prev.hiddenPresetIds.filter((h) =>
          CURATED_PRESETS.some((p) => p.id === h),
        );
        return {
          ...prev,
          hiddenPresetIds: cleaned.includes(id) ? cleaned : [...cleaned, id],
          favoriteThemeIds: prev.favoriteThemeIds.filter((f) => f !== id),
        };
      },
      true,
    ).then((ok) => {
      if (ok) {
        invalidateCachedThemeVars(themeCatalogId(id));
        toast.show(strings.toastPresetDeleted, { variant: "info", durationMs: 2200 });
        if (wasActive) {
          void drainPendingSaves().then(() => {
            applyBuiltinAppTheme("auto");
          });
        }
      }
    });
  };

  const handleRestorePreset = (id: string) => {
    void persistSettings(
      (prev) => ({
        ...prev,
        hiddenPresetIds: prev.hiddenPresetIds.filter(
          (h) => h !== id && CURATED_PRESETS.some((p) => p.id === h),
        ),
      }),
      true,
    ).then((ok) => {
      if (ok) {
        toast.show(strings.toastPresetRestored, { variant: "success", durationMs: 1800 });
      }
    });
  };

  const handleRestoreAllPresets = () => {
    void persistSettings(
      (prev) => ({
        ...prev,
        hiddenPresetIds: [],
      }),
      true,
    ).then((ok) => {
      if (ok) {
        setRestoreOpen(false);
        toast.show(strings.toastPresetsRestoredAll, { variant: "success", durationMs: 2000 });
      }
    });
  };

  const hiddenPresets = useMemo(() => {
    const hiddenSet = new Set(currentValues.hiddenPresetIds);
    return CURATED_PRESETS.filter((p) => hiddenSet.has(p.id));
  }, [currentValues.hiddenPresetIds]);

  useEffect(() => {
    if (restoreOpen && hiddenPresets.length === 0) {
      setRestoreOpen(false);
    }
  }, [restoreOpen, hiddenPresets.length]);

  const handleToggleFavorite = (id: string) => {
    void persistSettings((prev) => {
      const exists = prev.favoriteThemeIds.includes(id);
      const nextFavs = exists
        ? prev.favoriteThemeIds.filter((x) => x !== id)
        : [...prev.favoriteThemeIds, id].slice(0, 16);
      return { ...prev, favoriteThemeIds: nextFavs };
    }, true);
  };

  const handleCopyJson = async (themes: readonly ThemeLike[]) => {
    try {
      await copyText(serializeThemeExport(themes));
      toast.show(strings.toastCopied, { variant: "success", durationMs: 1800 });
    } catch {
      toast.error("Copy failed");
    }
  };

  const handleImportJson = async () => {
    const parsed = parseImportedThemesJson(importText);
    if (!parsed.ok) {
      setImportError(parsed.error);
      return;
    }
    const availableNow = MAX_CUSTOM_THEMES - currentValues.customThemes.length;
    if (availableNow <= 0) {
      const msg = strings.toastImportNoneAdded(MAX_CUSTOM_THEMES);
      setImportError(msg);
      toast.show(msg, { variant: "warning", durationMs: 2600 });
      return;
    }
    const importRef: { added: CustomTheme[] } = { added: [] };
    const ok = await persistSettings((prev) => {
      const slots = Math.max(0, MAX_CUSTOM_THEMES - prev.customThemes.length);
      if (slots === 0) {
        importRef.added = [];
        return prev;
      }
      const existingIds = new Set(prev.customThemes.map((t) => t.id));
      const added: CustomTheme[] = [];
      for (const cand of parsed.themes.slice(0, slots)) {
        const id = makeCustomThemeId(cand.name, existingIds);
        existingIds.add(id);
        added.push({
          id,
          name: cand.name.trim().slice(0, MAX_THEME_NAME_LENGTH),
          appearance: cand.appearance,
          colors: cand.colors,
          updatedAt: new Date().toISOString(),
        });
      }
      importRef.added = added;
      return { ...prev, customThemes: [...prev.customThemes, ...added] };
    }, true);
    if (ok) {
      const actuallyAdded = importRef.added;
      if (actuallyAdded.length === 0) {
        const msg = strings.toastImportNoneAdded(MAX_CUSTOM_THEMES);
        setImportError(msg);
        toast.show(msg, { variant: "warning", durationMs: 2600 });
        return;
      }
      setImportError("");
      setImportText("");
      setIoOpen(false);
      const firstAdded = actuallyAdded[0];
      if (firstAdded) {
        setSelectedEditId(firstAdded.id);
        setTab("editor");
      }
      toast.show(
        actuallyAdded.length < parsed.themes.length
          ? strings.toastImportedPartial(
              actuallyAdded.length,
              parsed.themes.length,
              MAX_CUSTOM_THEMES,
            )
          : strings.toastImported(actuallyAdded.length),
        { variant: "success", durationMs: 2400 },
      );
    }
  };

  const topNavRow = (
    <View
      testID="theme-studio-preserve"
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
      }}
    >
      <FluidSegmentedControl<StudioTab>
        theme={theme}
        compact={layout.compact}
        value={tab}
        onChange={setTab}
        options={[
          { value: "gallery", icon: "Layers", label: strings.tabGallery },
          { value: "editor", icon: "Paintbrush", label: strings.tabEditor },
          { value: "polish", icon: "SlidersHorizontal", label: strings.tabPolish },
        ]}
      />

      {tab === "gallery" ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setIoExportTarget(null);
              setImportError("");
              setIoOpen(true);
            }}
            {...(Platform.OS === "web" ? ({ dataSet: { tsTactile: "1" } } as Record<string, unknown>) : {})}
            style={[
              {
                flexDirection: "row",
                alignItems: "center",
                gap: 5,
                height: 32,
                paddingHorizontal: 11,
                borderRadius: 8.5,
                backgroundColor: c.surface1,
                borderWidth: 1,
                borderColor: c.border,
              },
              getOpticalButtonShadow(theme, false),
            ]}
          >
            <Icon name="Upload" size={13} color={c.foregroundMuted} />
            <Text style={{ fontSize: 12, fontWeight: "500", color: c.foreground }}>
              {strings.actionImportExport}
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            onPress={() => handleCreateStarter("ivory")}
            {...(Platform.OS === "web" ? ({ dataSet: { tsTactile: "1" } } as Record<string, unknown>) : {})}
            style={[
              {
                flexDirection: "row",
                alignItems: "center",
                gap: 5,
                height: 32,
                paddingHorizontal: 12,
                borderRadius: 8.5,
                backgroundColor: c.accent,
              },
              getOpticalButtonShadow(theme, true),
            ]}
          >
            <Icon name="Plus" size={13} color={c.accentForeground} />
            <Text style={{ fontSize: 12, fontWeight: "600", color: c.accentForeground }}>
              {strings.actionNewTheme}
            </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );

  const content = (
    <View
      style={{
        paddingHorizontal: layout.compact ? 14 : 24,
        paddingTop: embeddedInSettings ? (layout.compact ? 14 : 24) : 16,
        paddingBottom: layout.compact ? 14 : 24,
        gap: 20,
        maxWidth: 1120,
        width: "100%",
        alignSelf: "center",
      }}
    >
      {/* Compact Header only when embedded inside Settings */}
      {embeddedInSettings ? (
        <View
          testID="theme-studio-preserve"
          style={{
            flexDirection: layout.compact ? "column" : "row",
            alignItems: layout.compact ? "flex-start" : "center",
            gap: 12,
            paddingBottom: 14,
            borderBottomWidth: 1,
            borderBottomColor: c.border,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flex: 1 }}>
            <View
              style={{
                width: 34,
                height: 34,
                borderRadius: 9,
                backgroundColor: withAlpha(c.accent, 0.14),
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon name="Palette" size={17} color={c.accent} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ fontSize: 16, fontWeight: "700", color: c.foreground }}>
                {strings.pluginTitle}
              </Text>
              <Text style={{ fontSize: 12, color: c.foregroundMuted }} numberOfLines={2}>
                {strings.pluginSubtitle}
              </Text>
            </View>
          </View>

          <Pressable
            accessibilityRole="button"
            onPress={() => client.openScreen({ screenId: "studio", params: { tab } })}
            style={[
              {
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                paddingHorizontal: 12,
                paddingVertical: 7,
                borderRadius: 8.5,
                backgroundColor: c.accent,
              },
              getOpticalButtonShadow(theme, true),
            ]}
          >
            <Icon name="Eye" size={13} color={c.accentForeground} />
            <Text style={{ fontSize: 12, fontWeight: "600", color: c.accentForeground }}>
              {strings.openFullStudio}
            </Text>
          </Pressable>
        </View>
      ) : null}

      {/* Inline Top Navigation Row when embedded inside Settings */}
      {embeddedInSettings ? topNavRow : null}

      {/* Error Recovery State */}
      {settingsState.status === "error" || settingsState.status === "invalid" ? (
        <View
          style={{
            padding: 16,
            borderRadius: 10,
            backgroundColor: c.surface1,
            borderWidth: 1,
            borderColor: c.statusDanger,
            gap: 10,
          }}
        >
          <Text style={{ fontSize: 13, color: c.statusDanger }}>{settingsState.error}</Text>
          <SettingsAction
            label="Reload settings"
            actionLabel="Reload"
            onPress={settingsState.reload}
          />
          {settingsState.status === "invalid" ? (
            <SettingsAction
              label="Reset settings to defaults"
              actionLabel="Reset"
              onPress={settingsState.reset}
            />
          ) : null}
        </View>
      ) : null}

      {/* Active Tab Content */}
      {tab === "gallery" ? (
        <View testID="theme-studio-preserve">
          <GalleryTab
            hostTheme={theme}
            locale={locale}
            strings={strings}
            compact={layout.compact}
            hostAppearance={hostAppearance}
            customThemes={currentValues.customThemes}
            hiddenPresetIds={currentValues.hiddenPresetIds}
            favoriteIds={currentValues.favoriteThemeIds}
            onApplyPluginTheme={handleApplyPluginTheme}
            onApplyBuiltinTheme={handleApplyBuiltinTheme}
            onForkTheme={handleForkTheme}
            onForkBuiltinTheme={handleForkBuiltin}
            onEditCustomTheme={(id) => {
              setSelectedEditId(id);
              setTab("editor");
            }}
            onDeleteCustomTheme={handleDeleteCustom}
            onDeletePresetTheme={handleDeletePreset}
            onOpenRestorePresets={() => setRestoreOpen(true)}
            onToggleFavorite={handleToggleFavorite}
            onOpenImportExport={(item) => {
              setIoExportTarget(item ?? null);
              setImportError("");
              setIoOpen(true);
            }}
          />
        </View>
      ) : null}

      {tab === "editor" ? (
        <View testID="theme-studio-preserve">
          <EditorTab
            hostTheme={theme}
            strings={strings}
            compact={layout.compact}
            embeddedInSettings={embeddedInSettings}
            saving={isSaving || (settingsState.status === "ready" ? settingsState.saving : false)}
            customThemes={currentValues.customThemes}
            selectedId={selectedEditId}
            onSelectId={setSelectedEditId}
            onCreateFromStarter={handleCreateStarter}
            onSaveDraft={handleSaveEditorDraft}
            onDuplicateTheme={handleForkTheme}
            onDeleteTheme={handleDeleteCustom}
            onExportTheme={(draft) => {
              setIoExportTarget(draft);
              setImportError("");
              setIoOpen(true);
            }}
          />
        </View>
      ) : null}

      {tab === "polish" ? (
        <PolishTab
          hostTheme={theme}
          strings={strings}
          compact={layout.compact}
          settings={currentValues}
          onPatchSettings={async (updater) => {
            await persistSettings(updater);
          }}
          onBeforeReload={drainPendingSaves}
        />
      ) : null}

      {/* Import / Export Modal */}
      <Modal
        title={strings.modalTitle}
        icon={<Icon name="Palette" size={16} color={c.accent} />}
        open={ioOpen}
        onOpenChange={setIoOpen}
      >
        <Modal.Content>
          <View style={{ gap: 14 }}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {ioExportTarget ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void handleCopyJson([ioExportTarget])}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 6,
                    paddingHorizontal: 12,
                    paddingVertical: 8,
                    borderRadius: 8,
                    backgroundColor: c.surface2,
                    borderWidth: 1,
                    borderColor: c.border,
                  }}
                >
                  <Icon name="Copy" size={13} color={c.foreground} />
                  <Text style={{ fontSize: 12.5, color: c.foreground }}>
                    {strings.modalExportCurrent}: {ioExportTarget.name}
                  </Text>
                </Pressable>
              ) : null}

              {currentValues.customThemes.length > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void handleCopyJson(currentValues.customThemes)}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 6,
                    paddingHorizontal: 12,
                    paddingVertical: 8,
                    borderRadius: 8,
                    backgroundColor: c.surface2,
                    borderWidth: 1,
                    borderColor: c.border,
                  }}
                >
                  <Icon name="Download" size={13} color={c.foreground} />
                  <Text style={{ fontSize: 12.5, color: c.foreground }}>
                    {strings.modalExportAllCustom} ({currentValues.customThemes.length})
                  </Text>
                </Pressable>
              ) : null}
            </View>

            <View style={{ gap: 6 }}>
              <Text style={{ fontSize: 12.5, fontWeight: "600", color: c.foreground }}>
                {strings.modalImportLabel}
              </Text>
              <TextInput
                accessibilityLabel={strings.modalImportLabel}
                value={importText}
                onChangeText={(t) => {
                  setImportText(t);
                  if (importError) setImportError("");
                }}
                placeholder={strings.modalImportPlaceholder}
                placeholderTextColor={c.foregroundMuted}
                multiline
                textAlignVertical="top"
                autoCapitalize="none"
                autoCorrect={false}
                style={{
                  minHeight: 160,
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: importError ? c.statusDanger : c.border,
                  backgroundColor: c.surface0,
                  color: c.foreground,
                  fontFamily: "monospace",
                  fontSize: 12,
                  padding: 10,
                }}
              />
              {importError ? (
                <Text style={{ fontSize: 11.5, color: c.statusDanger }}>{importError}</Text>
              ) : null}
            </View>

            <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
              <Pressable
                accessibilityRole="button"
                onPress={() => setIoOpen(false)}
                style={{
                  paddingHorizontal: 13,
                  paddingVertical: 8,
                  borderRadius: 8,
                  backgroundColor: c.surface2,
                  borderWidth: 1,
                  borderColor: c.border,
                }}
              >
                <Text style={{ fontSize: 12.5, color: c.foreground }}>{strings.actionClose}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={!importText.trim()}
                onPress={() => void handleImportJson()}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  paddingHorizontal: 14,
                  paddingVertical: 8,
                  borderRadius: 8,
                  backgroundColor: c.accent,
                  opacity: importText.trim() ? 1 : 0.5,
                }}
              >
                <Icon name="Upload" size={13} color={c.accentForeground} />
                <Text style={{ fontSize: 12.5, fontWeight: "600", color: c.accentForeground }}>
                  {strings.modalImportBtn}
                </Text>
              </Pressable>
            </View>
          </View>
        </Modal.Content>
      </Modal>

      {/* Restore Removed Presets Modal */}
      <Modal
        title={strings.restoreModalTitle}
        icon={<Icon name="RotateCcw" size={16} color={c.accent} />}
        open={restoreOpen}
        onOpenChange={setRestoreOpen}
      >
        <Modal.Content>
          <View style={{ gap: 14 }}>
            <Text style={{ fontSize: 12.5, lineHeight: 18, color: c.foregroundMuted }}>
              {strings.restoreModalSubtitle(hiddenPresets.length)}
            </Text>

            <ScrollView style={{ maxHeight: 360 }}>
              <View style={{ gap: 8 }}>
                {hiddenPresets.map((preset) => (
                  <View
                    key={preset.id}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 10,
                      paddingHorizontal: 10,
                      paddingVertical: 8,
                      borderRadius: 9,
                      backgroundColor: c.surface1,
                      borderWidth: 1,
                      borderColor: c.border,
                    }}
                  >
                    <View
                      style={{
                        width: 32,
                        height: 32,
                        borderRadius: 7,
                        backgroundColor: preset.colors.background,
                        borderWidth: 1,
                        borderColor: preset.colors.border,
                        alignItems: "center",
                        justifyContent: "center",
                        position: "relative",
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight: "700",
                          color: preset.colors.foreground,
                          letterSpacing: -0.3,
                        }}
                      >
                        Aa
                      </Text>
                      <View
                        style={{
                          position: "absolute",
                          right: 3.5,
                          bottom: 3.5,
                          width: 5.5,
                          height: 5.5,
                          borderRadius: 999,
                          backgroundColor: preset.colors.accent,
                        }}
                      />
                    </View>

                    <View style={{ flex: 1, gap: 2 }}>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                        <Text
                          style={{ fontSize: 12.5, fontWeight: "600", color: c.foreground }}
                          numberOfLines={1}
                        >
                          {locale === "zh" ? preset.nameZh : preset.name}
                        </Text>
                        <Text style={{ fontSize: 10.5, color: c.foregroundMuted }}>
                          {preset.appearance === "light" ? strings.badgeLight : strings.badgeDark}
                        </Text>
                      </View>
                      <Text
                        style={{ fontSize: 11, color: c.foregroundMuted }}
                        numberOfLines={1}
                      >
                        {locale === "zh" ? preset.taglineZh : preset.taglineEn}
                      </Text>
                    </View>

                    <Pressable
                      accessibilityRole="button"
                      onPress={() => handleRestorePreset(preset.id)}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 4,
                        height: 28,
                        paddingHorizontal: 10,
                        borderRadius: 7,
                        backgroundColor: c.surface2,
                        borderWidth: 1,
                        borderColor: c.border,
                      }}
                    >
                      <Icon name="RotateCcw" size={11.5} color={c.foreground} />
                      <Text style={{ fontSize: 11.5, fontWeight: "500", color: c.foreground }}>
                        {strings.actionRestore}
                      </Text>
                    </Pressable>
                  </View>
                ))}
              </View>
            </ScrollView>

            <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
              <Pressable
                accessibilityRole="button"
                onPress={() => setRestoreOpen(false)}
                style={{
                  paddingHorizontal: 13,
                  paddingVertical: 8,
                  borderRadius: 8,
                  backgroundColor: c.surface2,
                  borderWidth: 1,
                  borderColor: c.border,
                }}
              >
                <Text style={{ fontSize: 12.5, color: c.foreground }}>{strings.actionClose}</Text>
              </Pressable>
              {hiddenPresets.length > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={handleRestoreAllPresets}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 6,
                    paddingHorizontal: 14,
                    paddingVertical: 8,
                    borderRadius: 8,
                    backgroundColor: c.accent,
                  }}
                >
                  <Icon name="RotateCcw" size={13} color={c.accentForeground} />
                  <Text style={{ fontSize: 12.5, fontWeight: "600", color: c.accentForeground }}>
                    {strings.actionRestoreAllPresets(hiddenPresets.length)}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        </Modal.Content>
      </Modal>
    </View>
  );

  if (embeddedInSettings) {
    return <View style={{ backgroundColor: c.surface0 }}>{content}</View>;
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.surface0 }}>
      <View
        style={[
          {
            paddingHorizontal: layout.compact ? 14 : 24,
            paddingVertical: 11,
            zIndex: 10,
            borderBottomWidth: isScrolled ? 0 : 1,
            borderBottomColor: withAlpha(c.border, 0.55),
          },
          getStickyBarStyle(theme, isScrolled),
        ]}
      >
        <View style={{ maxWidth: 1072, width: "100%", alignSelf: "center" }}>{topNavRow}</View>
      </View>
      <ScrollView
        style={{ flex: 1, backgroundColor: c.surface0 }}
        contentContainerStyle={{ paddingBottom: 40 }}
        scrollEventThrottle={32}
        onScroll={(ev) => {
          const y = ev.nativeEvent.contentOffset.y;
          const next = y > 6;
          if (next !== isScrolled) setIsScrolled(next);
        }}
      >
        {content}
      </ScrollView>
    </View>
  );
}

export function createFullStudioScreen(client: PluginClientContext, store: ThemeStudioStore) {
  return function FullStudioScreen(props: PluginScreenProps) {
    return (
      <StudioScreenBody
        {...props}
        client={client}
        store={store}
        embeddedInSettings={false}
        params={props.params}
      />
    );
  };
}

export function createSettingsStudioScreen(client: PluginClientContext, store: ThemeStudioStore) {
  return function SettingsStudioScreen(props: PluginSurfaceProps) {
    return (
      <StudioScreenBody
        {...props}
        client={client}
        store={store}
        embeddedInSettings
      />
    );
  };
}
