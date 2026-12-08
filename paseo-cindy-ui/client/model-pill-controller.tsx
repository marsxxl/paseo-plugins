import type {
  PluginButtonIconProps,
  PluginButtonRegistration,
  PluginClientContext,
} from "@getpaseo/plugin/client";
import { Icon } from "@getpaseo/plugin/client/ui";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { Platform, View, type ViewProps } from "react-native";
import { getStrings, resolveLocale } from "./i18n";
import { getBrandSvgIcon } from "./icons";
import { createCindyModelPickerPopover } from "./model-picker-popover";
import {
  compactModelDisplayName,
  formatShortEffortLabel,
  getEngineBrandColor,
  isDarkTheme,
} from "./palette";
import type { CindyRuntimeStore, TrackedAgentInfo } from "./runtime-store";
import { attachCindyPillPresentScope } from "./web";

const PILL_ID_PREFIX = "cindy-model";

/**
 * Web-only marker placed on the Cindy model pill icon wrapper so pure CSS `:has()`
 * can hide duplicate native Paseo model/thinking buttons ONLY inside composers where
 * this Cindy pill is actually mounted (zero MutationObserver, zero New-Workspace impact).
 */
const MODEL_PILL_MARKER = (
  Platform.OS === "web"
    ? { dataSet: { cindyModelPill: "1", tsIgnore: "1", pfdIgnore: "1" } }
    : {}
) as Pick<ViewProps, never>;

interface PillEntry {
  workspaceId: string;
  registration: PluginButtonRegistration;
  lastLabel: string;
  lastTitle: string;
  lastVisible: boolean;
}

function fnv1aHash32(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36).padStart(6, "0");
}

function buildPillId(agentId: string): string {
  const sanitized = agentId
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  const hash = fnv1aHash32(agentId);
  return sanitized ? `${PILL_ID_PREFIX}-${sanitized}-${hash}` : `${PILL_ID_PREFIX}-${hash}`;
}

function createModelPillIcon(store: CindyRuntimeStore) {
  return function CindyModelPillIcon(props: PluginButtonIconProps) {
    const { size, color, theme } = props;
    const agentId = props.context === "agent" ? props.agentId : "";
    const markerRef = useRef<View | null>(null);
    const rawId = useId();
    const markerId = `cindy-pill-icon-${rawId.replace(/[^a-zA-Z0-9_-]/g, "_")}`;

    const subscribe = useCallback(
      (onStoreChange: () => void) => {
        if (!agentId) return () => {};
        return store.subscribeAgentChanges((changedId) => {
          if (changedId === agentId) onStoreChange();
        });
      },
      [agentId],
    );
    const identityKey = useSyncExternalStore(
      subscribe,
      () => {
        if (!agentId) return "";
        const a = store.getAgent(agentId);
        return a ? `${a.provider}\0${a.model ?? ""}` : "";
      },
      () => "",
    );
    const sepIdx = identityKey.indexOf("\0");
    const provider = sepIdx >= 0 ? identityKey.slice(0, sepIdx) : "";
    const model = sepIdx >= 0 ? identityKey.slice(sepIdx + 1) : "";
    const dark = isDarkTheme(theme);
    const pillColor = provider ? getEngineBrandColor(provider, dark, color) : color;
    const icon = getBrandSvgIcon(provider || null, model || null, {
      color: pillColor,
      multicolor: true,
      gradientKey: `pill-${rawId}`,
    });

    // Interlock: mark this composer's `message-input-root` ONLY while Cindy's pill is live in DOM.
    // Guarantees Paseo's native buttons automatically remain visible if a pill is ever absent.
    const useIsoLayoutEffect = Platform.OS === "web" ? useLayoutEffect : useEffect;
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
        <Icon icon={icon} size={size} color={pillColor} />
      </View>
    );
  };
}

/**
 * Event-driven controller managing one Cindy unified model pill per active agent composer.
 * Zero polling; updates strictly in response to agent, provider, or settings changes.
 */
export class CindyModelPillController {
  private readonly client: PluginClientContext;
  private readonly store: CindyRuntimeStore;
  private readonly pills = new Map<string, PillEntry>();
  private readonly IconComponent: ReturnType<typeof createModelPillIcon>;
  private readonly PopoverContent: ReturnType<typeof createCindyModelPickerPopover>;

  private unsubAgents: (() => void) | null = null;
  private unsubProviders: (() => void) | null = null;
  private unsubSettings: (() => void) | null = null;
  private lastPillSettingsKey = "";
  private disposed = false;

  constructor(options: {
    client: PluginClientContext;
    store: CindyRuntimeStore;
    openSettings: () => void;
  }) {
    this.client = options.client;
    this.store = options.store;
    this.IconComponent = createModelPillIcon(options.store);
    this.PopoverContent = createCindyModelPickerPopover({
      store: options.store,
      hostLocale: options.client.i18n.locale,
      openSettings: options.openSettings,
    });
  }

  start(): void {
    if (this.disposed || this.unsubAgents) return;
    this.lastPillSettingsKey = this.computePillSettingsKey();
    this.unsubAgents = this.store.subscribeAgentChanges((agentId) => {
      this.syncAgent(agentId);
    });
    this.unsubProviders = this.store.subscribeProviders(() => {
      this.syncAll();
    });
    this.unsubSettings = this.store.subscribeSettings(() => {
      // Only re-sync pills when pill-affecting preferences actually change
      // (ignore favorites, recentModels, sidebar toggles, collapsed folders).
      const nextKey = this.computePillSettingsKey();
      if (nextKey === this.lastPillSettingsKey) return;
      this.lastPillSettingsKey = nextKey;
      this.syncAll();
    });
    this.syncAll();
  }

  private computePillSettingsKey(): string {
    const s = this.store.getSettings();
    return `${s.enableModelPicker ? 1 : 0}:${s.showEffortInPill ? 1 : 0}:${s.language}`;
  }

  dispose(): void {
    this.disposed = true;
    this.unsubAgents?.();
    this.unsubAgents = null;
    this.unsubProviders?.();
    this.unsubProviders = null;
    this.unsubSettings?.();
    this.unsubSettings = null;
    for (const entry of this.pills.values()) {
      try {
        entry.registration.remove();
      } catch {
        // Ignore pill removal errors on unload.
      }
    }
    this.pills.clear();
  }

  private syncAll(): void {
    if (this.disposed) return;
    const activeIds = new Set<string>();
    for (const agent of this.store.getAllAgents()) {
      activeIds.add(agent.id);
      this.syncAgent(agent.id);
    }
    for (const existingId of Array.from(this.pills.keys())) {
      if (!activeIds.has(existingId)) {
        this.removePill(existingId);
      }
    }
  }

  private removePill(agentId: string): void {
    const existing = this.pills.get(agentId);
    if (!existing) return;
    this.pills.delete(agentId);
    try {
      existing.registration.remove();
    } catch {
      // Ignore removal error.
    }
  }

  private buildLabel(agent: TrackedAgentInfo): { label: string; title: string } {
    const settings = this.store.getSettings();
    const locale = resolveLocale(settings.language, this.client.i18n.locale);
    const strings = getStrings(locale);
    const modelMeta = this.store.findModelInfo(agent.provider, agent.model);
    const modelName =
      compactModelDisplayName(agent.model, modelMeta?.label) ||
      agent.provider ||
      strings.modelPillFallback;
    const effortShort = settings.showEffortInPill
      ? formatShortEffortLabel(agent.thinkingOptionId, strings)
      : "";
    const label = effortShort ? `${modelName} · ${effortShort}` : modelName;
    const title = label ? `${strings.modelPillTitle} (${label})` : strings.modelPillTitle;
    return { label, title };
  }

  private syncAgent(agentId: string): void {
    if (this.disposed) return;
    const agent = this.store.getAgent(agentId);
    const settings = this.store.getSettings();

    if (!agent || !agent.workspaceId || !settings.enableModelPicker) {
      this.removePill(agentId);
      return;
    }

    const { label, title } = this.buildLabel(agent);
    const visible = settings.enableModelPicker;
    const existing = this.pills.get(agentId);

    if (existing && existing.workspaceId !== agent.workspaceId) {
      this.removePill(agentId);
    }

    const current = this.pills.get(agentId);
    if (!current) {
      try {
        const registration = this.client.addComposerPill({
          id: buildPillId(agentId),
          workspaceId: agent.workspaceId,
          agentId,
          button: {
            title,
            label,
            icon: this.IconComponent,
            visible,
            behavior: {
              kind: "popover",
              Content: this.PopoverContent,
            },
          },
        });
        this.pills.set(agentId, {
          workspaceId: agent.workspaceId,
          registration,
          lastLabel: label,
          lastTitle: title,
          lastVisible: visible,
        });
      } catch {
        // Never allow one rejected registration to break other agents.
      }
      return;
    }

    if (
      current.lastLabel !== label ||
      current.lastTitle !== title ||
      current.lastVisible !== visible
    ) {
      current.lastLabel = label;
      current.lastTitle = title;
      current.lastVisible = visible;
      try {
        current.registration.update({
          title,
          label,
          visible,
          icon: this.IconComponent,
        });
      } catch {
        // Ignore stale pill update errors.
      }
    }
  }
}
