import { settingsRpc } from "@getpaseo/plugin";
import { type PluginSurfaceProps, useSettings } from "@getpaseo/plugin/client";
import {
  Loading,
  ScrollView,
  SettingsCard,
  SettingsInput,
  SettingsSection,
  SettingsSelect,
  SettingsSwitch,
  useToast,
} from "@getpaseo/plugin/client/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import {
  BACKGROUND_PRESETS,
  type BackgroundPresetId,
  type CardTheme,
  ShareImageSettingsSchema,
  type ShareImageSettingsValues,
  type ShareMode,
  shareImageSettings,
} from "../shared/contracts";
import type { ShareModalStore } from "./share-store";
import { isWebPlatform, showCenterWebToast } from "./web";

const INPUT_DEBOUNCE_MS = 400;
const WEB_SETTINGS_ROOT_PROPS: Record<string, unknown> = isWebPlatform()
  ? { dataSet: { pfdIgnore: "1", tsIgnore: "1" } }
  : {};

export function createSettingsScreen(store: ShareModalStore) {
  return function ShareImageSettingsScreen({ theme, layout }: PluginSurfaceProps) {
    const settings = useSettings(shareImageSettings);
    const toast = useToast();

    const settingsRef = useRef(settings);
    settingsRef.current = settings;
    const mountedRef = useRef(true);

    const [localValues, setLocalValues] = useState<ShareImageSettingsValues | null>(null);
    const localValuesRef = useRef<ShareImageSettingsValues | null>(null);
    localValuesRef.current = localValues;

    const lastSyncedRevisionRef = useRef<string | null>(null);
    const pendingPatchRef = useRef<Partial<ShareImageSettingsValues>>({});
    const inFlightRef = useRef(false);
    const inputDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const pendingInputValueRef = useRef<string | null>(null);
    const lastShownErrorRef = useRef<string | null>(null);

    const readyRevision = settings.status === "ready" ? settings.revision : null;
    const readyValues = settings.status === "ready" ? settings.values : null;

    // Sync committed server values only when the document revision actually changes,
    // preventing mid-save `saving: true` renders from clobbering optimistic state.
    useEffect(() => {
      if (readyRevision === null || readyValues === null) return;
      if (lastSyncedRevisionRef.current === readyRevision) return;
      lastSyncedRevisionRef.current = readyRevision;

      const merged: ShareImageSettingsValues = {
        ...readyValues,
        ...pendingPatchRef.current,
      };
      setLocalValues(merged);
      store.updateSettings(merged);
    }, [readyRevision, readyValues, store]);

    // Observe `settings.saveError` reactively instead of reading a stale pre-await closure.
    useEffect(() => {
      if (settings.saveError && settings.saveError !== lastShownErrorRef.current) {
        lastShownErrorRef.current = settings.saveError;
        if (!showCenterWebToast(settings.saveError, { variant: "error", theme })) {
          toast.error(settings.saveError);
        }
      } else if (!settings.saveError) {
        lastShownErrorRef.current = null;
      }
    }, [settings.saveError, theme, toast]);

    // Unmount-safe RPC drain: once unmounted, React never re-renders to deliver a fresh
    // `settings.revision`, so read the latest server revision directly before writing.
    const flushPendingViaRpc = useCallback(async (): Promise<void> => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      try {
        for (let attempt = 0; attempt < 3; attempt += 1) {
          const queued = pendingPatchRef.current;
          if (Object.keys(queued).length === 0) break;
          pendingPatchRef.current = {};
          const rpc = settingsRpc(shareImageSettings.id);
          const readRes = await store.client.rpc(rpc.read, {});
          if (readRes.status !== "ready") break;
          const parsedBase = ShareImageSettingsSchema.safeParse(readRes.values);
          const baseValues: ShareImageSettingsValues = parsedBase.success
            ? parsedBase.data
            : store.getSettings();
          const merged: ShareImageSettingsValues = { ...baseValues, ...queued };
          const writeRes = await store.client.rpc(rpc.write, {
            revision: readRes.revision,
            values: merged,
          });
          if (writeRes.status === "saved") {
            store.updateSettings(merged);
            if (Object.keys(pendingPatchRef.current).length === 0) break;
          } else if (writeRes.status === "conflict") {
            // Re-queue any non-overridden fields and retry with the fresh revision.
            pendingPatchRef.current = { ...queued, ...pendingPatchRef.current };
          } else {
            break;
          }
        }
      } catch {
        // Ignore transient RPC failures during teardown.
      } finally {
        inFlightRef.current = false;
      }
    }, [store]);

    const flushPendingSave = useCallback(async (): Promise<void> => {
      if (inFlightRef.current) return;
      const current = settingsRef.current;
      if (current.status !== "ready") return;
      const queued = pendingPatchRef.current;
      if (Object.keys(queued).length === 0) return;

      pendingPatchRef.current = {};
      const sentRevision = current.revision;
      const merged: ShareImageSettingsValues = { ...current.values, ...queued };

      inFlightRef.current = true;
      let ok = false;
      try {
        ok = await current.save(merged, sentRevision);
        if (!ok) {
          const latest = settingsRef.current;
          if (latest.status === "ready" && Object.keys(pendingPatchRef.current).length === 0) {
            if (mountedRef.current) {
              setLocalValues(latest.values);
            }
            store.updateSettings(latest.values);
          }
        }
      } finally {
        inFlightRef.current = false;
        const hasPending = Object.keys(pendingPatchRef.current).length > 0;
        if (hasPending) {
          if (!mountedRef.current) {
            // Component unmounted while this save was in flight: drain remaining patches
            // directly via RPC with a freshly fetched revision so edits are never dropped.
            void flushPendingViaRpc();
          } else {
            const latest = settingsRef.current;
            if (ok && latest.status === "ready" && latest.revision !== sentRevision) {
              void flushPendingSave();
            }
          }
        }
      }
    }, [flushPendingViaRpc, store]);

    // Drain any queued patches once React commits the incremented revision after a save.
    useEffect(() => {
      if (readyRevision === null || settings.saving) return;
      if (!inFlightRef.current && Object.keys(pendingPatchRef.current).length > 0) {
        void flushPendingSave();
      }
    }, [readyRevision, settings.saving, flushPendingSave]);

    const enqueuePatch = useCallback(
      (next: Partial<ShareImageSettingsValues>) => {
        const current = settingsRef.current;
        const base =
          localValuesRef.current ??
          (current.status === "ready" ? current.values : store.getSettings());
        const optimistic: ShareImageSettingsValues = { ...base, ...next };
        pendingPatchRef.current = { ...pendingPatchRef.current, ...next };
        if (mountedRef.current) {
          setLocalValues(optimistic);
        }
        store.updateSettings(optimistic);
        void flushPendingSave();
      },
      [flushPendingSave, store],
    );

    const handleChromePathChange = useCallback(
      (customChromePath: string) => {
        pendingInputValueRef.current = customChromePath;
        if (inputDebounceRef.current) {
          clearTimeout(inputDebounceRef.current);
        }
        inputDebounceRef.current = setTimeout(() => {
          inputDebounceRef.current = null;
          const nextPath = pendingInputValueRef.current;
          pendingInputValueRef.current = null;
          if (nextPath !== null) {
            enqueuePatch({ customChromePath: nextPath });
          }
        }, INPUT_DEBOUNCE_MS);
      },
      [enqueuePatch],
    );

    useEffect(() => {
      mountedRef.current = true;
      return () => {
        mountedRef.current = false;
        if (inputDebounceRef.current) {
          clearTimeout(inputDebounceRef.current);
          inputDebounceRef.current = null;
          const nextPath = pendingInputValueRef.current;
          pendingInputValueRef.current = null;
          if (nextPath !== null) {
            pendingPatchRef.current = { ...pendingPatchRef.current, customChromePath: nextPath };
            const current = settingsRef.current;
            const base =
              localValuesRef.current ??
              (current.status === "ready" ? current.values : store.getSettings());
            store.updateSettings({ ...base, customChromePath: nextPath });
          }
        }
        // If no save is in flight right now, drain any queued/debounced patches immediately via RPC
        // (avoids relying on a React re-render after unmount). If a save IS in flight, its finally
        // block sees `!mountedRef.current` and chains `flushPendingViaRpc()` automatically.
        if (!inFlightRef.current && Object.keys(pendingPatchRef.current).length > 0) {
          void flushPendingViaRpc();
        }
      };
    }, [flushPendingViaRpc, store]);

    if (settings.status === "loading") {
      return (
        <View
          {...WEB_SETTINGS_ROOT_PROPS}
          style={{ flex: 1, backgroundColor: theme.colors.surface0 }}
        >
          <Loading />
        </View>
      );
    }

    if (settings.status !== "ready") {
      return (
        <View
          {...WEB_SETTINGS_ROOT_PROPS}
          style={{ flex: 1, padding: layout.compact ? 16 : 24, backgroundColor: theme.colors.surface0 }}
        >
          <Text style={{ color: theme.colors.statusDanger }}>
            无法读取插件设置：{settings.error}
          </Text>
        </View>
      );
    }

    const values = localValues ?? settings.values;

    return (
      <View
        {...WEB_SETTINGS_ROOT_PROPS}
        style={{ flex: 1, backgroundColor: theme.colors.surface0 }}
      >
        <ScrollView
          style={{ flex: 1, backgroundColor: theme.colors.surface0 }}
          contentContainerStyle={{ padding: layout.compact ? 16 : 24, gap: 20 }}
        >
        <SettingsSection title="入口显示">
          <SettingsCard>
            <SettingsSwitch
              label="在每轮回复下方显示快捷分享图标"
              hint="桌面 / Web 端在每轮对话操作栏旁显示「分享图片」与「复制 Markdown」，点击默认选中当前这轮"
              value={values.showTurnFooterButtons}
              onValueChange={(showTurnFooterButtons) => enqueuePatch({ showTurnFooterButtons })}
            />
            <SettingsSwitch
              label="在输入框上方显示「分享图片」胶囊"
              hint="默认关闭；关闭后可通过对话底部图标、/share-image、/copy-md 或 Cmd+K 触发"
              value={values.showComposerPill}
              onValueChange={(showComposerPill) => enqueuePatch({ showComposerPill })}
            />
          </SettingsCard>
        </SettingsSection>

        <SettingsSection title="默认卡片样式">
          <SettingsCard>
            <SettingsSelect<ShareMode>
              label="默认分享模式"
              hint="对话适合群聊窄版阅读（420px）；帖子适合社区长文（680px）"
              value={values.defaultMode}
              options={[
                { label: "帖子（宽版长文）", value: "post" },
                { label: "对话（窄版聊天）", value: "conversation" },
              ]}
              onValueChange={(defaultMode) => enqueuePatch({ defaultMode })}
            />
            <SettingsSelect<CardTheme>
              label="默认卡片主题"
              value={values.defaultTheme}
              options={[
                { label: "浅色", value: "light" },
                { label: "深色", value: "dark" },
              ]}
              onValueChange={(defaultTheme) => enqueuePatch({ defaultTheme })}
            />
            <SettingsSelect<BackgroundPresetId>
              label="默认外框背景"
              value={values.defaultBackground}
              options={BACKGROUND_PRESETS.map((bg) => ({
                label: bg.labelZh,
                value: bg.id,
              }))}
              onValueChange={(defaultBackground) => enqueuePatch({ defaultBackground })}
            />
            <SettingsSelect<string>
              label="导出清晰度"
              hint="2x 为 Retina 高清，适合社交媒体与微信分享"
              value={String(values.defaultScale)}
              options={[
                { label: "1x 标准", value: "1" },
                { label: "2x 高清（推荐）", value: "2" },
                { label: "3x 超清", value: "3" },
              ]}
              onValueChange={(v) => enqueuePatch({ defaultScale: Number(v) })}
            />
          </SettingsCard>
        </SettingsSection>

        <SettingsSection title="内容与隐私">
          <SettingsCard>
            <SettingsSwitch
              label="默认隐藏本机路径"
              hint="自动将 /Users/用户名 或 /home/用户名 替换为 ~"
              value={values.defaultMaskPaths}
              onValueChange={(defaultMaskPaths) => enqueuePatch({ defaultMaskPaths })}
            />
            <SettingsSwitch
              label="默认显示底部署名"
              hint="在卡片底部附加模型名称与生成日期"
              value={values.defaultShowMetaFooter}
              onValueChange={(defaultShowMetaFooter) => enqueuePatch({ defaultShowMetaFooter })}
            />
          </SettingsCard>
        </SettingsSection>

        <SettingsSection title="本机浏览器渲染器">
          <SettingsCard>
            <SettingsInput
              label="自定义 Chrome / Chromium 路径"
              hint="留空则自动探测本机 Google Chrome / Edge / Brave / Arc / Chromium"
              initialValue={values.customChromePath}
              placeholder="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
              onChangeText={handleChromePathChange}
            />
          </SettingsCard>
        </SettingsSection>
        </ScrollView>
      </View>
    );
  };
}
