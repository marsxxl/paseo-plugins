import { useCallback, useEffect, useMemo, useRef } from "react";

export type SettingsPatchInput<T extends object> =
  | Partial<T>
  | ((current: T) => Partial<T>);

export type QueuedSettingsState<Values extends object> = (
  | { readonly status: "loading" }
  | { readonly status: "error"; readonly error: string }
  | { readonly status: "invalid"; readonly error: string; readonly revision: string }
  | { readonly status: "ready"; readonly values: Values; readonly revision: string }
) & {
  readonly saving: boolean;
  readonly saveError: string | null;
  save(values: Values, revision: string): Promise<boolean>;
  reset(): Promise<boolean>;
  reload(): Promise<void>;
};

export interface QueuedSettingsPatcher<Values extends object> {
  (patch: SettingsPatchInput<Values>): void;
  reset(): Promise<boolean>;
}

const MAX_CONFLICT_RETRIES = 2;
const REVISION_SETTLE_TIMEOUT_MS = 150;

/**
 * Compact serialized save queue for Paseo's optimistic-revision `useSettings`.
 * Coalesces rapid toggles, waits for React to commit the updated revision before
 * flushing subsequent queued patches, and reloads automatically on stale conflicts.
 */
export function useQueuedSettingsPatch<Values extends object>(
  settingsState: QueuedSettingsState<Values>,
  onError?: (message: string) => void,
  onUnmountPending?: (
    pending: ReadonlyArray<SettingsPatchInput<Values>>,
    source: QueuedSettingsPatcher<Values>,
  ) => void,
): QueuedSettingsPatcher<Values> {
  const stateRef = useRef(settingsState);
  stateRef.current = settingsState;

  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  const onUnmountPendingRef = useRef(onUnmountPending);
  onUnmountPendingRef.current = onUnmountPending;

  const patcherRef = useRef<QueuedSettingsPatcher<Values> | null>(null);

  const queueRef = useRef<Array<SettingsPatchInput<Values>>>([]);
  const savingRef = useRef(false);
  const retriesRef = useRef(0);
  const unmountedRef = useRef(false);

  // Track revision submitted to `save()` / `reload()` so we wait for React to commit the new
  // `settingsState.revision` into `stateRef.current` instead of flushing synchronously with stale state.
  const awaitingRevisionRef = useRef<string | null>(null);
  const lastConfirmedRef = useRef<{ values: Values; submittedRevision: string } | null>(null);
  const allowSameRevisionRef = useRef(false);
  const settleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flushRef = useRef<() => Promise<void>>(async () => {});

  const clearSettleTimer = useCallback(() => {
    if (settleTimerRef.current !== null) {
      clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
    }
  }, []);

  const scheduleSettleWatchdog = useCallback(
    (needsReload: boolean) => {
      clearSettleTimer();
      settleTimerRef.current = setTimeout(() => {
        settleTimerRef.current = null;
        if (unmountedRef.current || savingRef.current || queueRef.current.length === 0) {
          return;
        }
        if (needsReload) {
          savingRef.current = true;
          void Promise.resolve()
            .then(() => stateRef.current.reload())
            .catch(() => {
              // Fall through to settle continuation below.
            })
            .finally(() => {
              savingRef.current = false;
              if (unmountedRef.current) return;
              // Allow React one turn to commit any updated revision from `reload()`.
              scheduleSettleWatchdog(false);
            });
          return;
        }
        // Revision did not change (e.g. a no-op write or already-current snapshot); unblock
        // flush using the last confirmed baseline if available.
        allowSameRevisionRef.current = true;
        void flushRef.current();
      }, REVISION_SETTLE_TIMEOUT_MS);
    },
    [clearSettleTimer],
  );

  const flush = useCallback(async () => {
    if (unmountedRef.current || savingRef.current) return;
    if (queueRef.current.length === 0) return;

    const current = stateRef.current;
    if (current.status !== "ready") return;

    if (
      awaitingRevisionRef.current !== null &&
      current.revision === awaitingRevisionRef.current &&
      !allowSameRevisionRef.current
    ) {
      scheduleSettleWatchdog(true);
      return;
    }

    clearSettleTimer();
    const submitRevision = current.revision;
    const baseValues: Values =
      lastConfirmedRef.current !== null &&
      lastConfirmedRef.current.submittedRevision === submitRevision
        ? lastConfirmedRef.current.values
        : current.values;

    const batch = queueRef.current.splice(0, queueRef.current.length);
    let nextValues: Values = baseValues;
    for (const item of batch) {
      const delta = typeof item === "function" ? item(nextValues) : item;
      nextValues = { ...nextValues, ...delta };
    }

    savingRef.current = true;
    allowSameRevisionRef.current = false;
    awaitingRevisionRef.current = submitRevision;
    let reloadedAfterConflict = false;

    try {
      const ok = await current.save(nextValues, submitRevision);
      if (unmountedRef.current) {
        if (!ok && retriesRef.current < MAX_CONFLICT_RETRIES && patcherRef.current) {
          onUnmountPendingRef.current?.(batch, patcherRef.current);
        }
        return;
      }
      if (ok) {
        retriesRef.current = 0;
        lastConfirmedRef.current = {
          values: nextValues,
          submittedRevision: submitRevision,
        };
      } else if (retriesRef.current < MAX_CONFLICT_RETRIES) {
        retriesRef.current += 1;
        lastConfirmedRef.current = null;
        queueRef.current.unshift(...batch);
        reloadedAfterConflict = true;
        try {
          await stateRef.current.reload();
        } catch {
          // Watchdog / revision effect will recover cleanly.
        }
      } else {
        retriesRef.current = 0;
        awaitingRevisionRef.current = null;
        lastConfirmedRef.current = null;
        onErrorRef.current?.(stateRef.current.saveError ?? "Failed to save settings");
      }
    } catch (err) {
      retriesRef.current = 0;
      awaitingRevisionRef.current = null;
      lastConfirmedRef.current = null;
      if (!unmountedRef.current) {
        onErrorRef.current?.(err instanceof Error ? err.message : String(err));
      }
    } finally {
      savingRef.current = false;
      if (!unmountedRef.current && queueRef.current.length > 0) {
        // Wait for React to commit the new revision via `useEffect`; if revision stays unchanged
        // (e.g. no-op write), the watchdog safely resumes after a short settle interval.
        scheduleSettleWatchdog(!reloadedAfterConflict);
      }
    }
  }, [clearSettleTimer, scheduleSettleWatchdog]);

  flushRef.current = flush;

  const currentRevision = settingsState.status === "ready" ? settingsState.revision : null;

  useEffect(() => {
    if (
      awaitingRevisionRef.current !== null &&
      currentRevision !== null &&
      currentRevision !== awaitingRevisionRef.current
    ) {
      awaitingRevisionRef.current = null;
      lastConfirmedRef.current = null;
      allowSameRevisionRef.current = false;
      clearSettleTimer();
    }
    if (settingsState.status === "ready" && queueRef.current.length > 0 && !savingRef.current) {
      void flush();
    }
  }, [settingsState.status, currentRevision, clearSettleTimer, flush]);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      clearSettleTimer();
      if (queueRef.current.length > 0 && patcherRef.current) {
        const remaining = queueRef.current.splice(0, queueRef.current.length);
        onUnmountPendingRef.current?.(remaining, patcherRef.current);
      }
    };
  }, [clearSettleTimer]);

  return useMemo(() => {
    const patch = ((input: SettingsPatchInput<Values>) => {
      if (unmountedRef.current) {
        onUnmountPendingRef.current?.([input], patch);
        return;
      }
      queueRef.current.push(input);
      if (!savingRef.current && stateRef.current.status === "ready") {
        void flush();
      }
    }) as QueuedSettingsPatcher<Values>;

    patch.reset = async () => {
      queueRef.current = [];
      retriesRef.current = 0;
      awaitingRevisionRef.current = null;
      lastConfirmedRef.current = null;
      allowSameRevisionRef.current = false;
      clearSettleTimer();
      try {
        return await stateRef.current.reset();
      } catch (err) {
        onErrorRef.current?.(err instanceof Error ? err.message : String(err));
        return false;
      }
    };

    patcherRef.current = patch;
    return patch;
  }, [flush, clearSettleTimer]);
}
