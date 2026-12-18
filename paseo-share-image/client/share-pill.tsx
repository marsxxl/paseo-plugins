import type { PluginAgentSnapshot } from "@getpaseo/plugin";
import {
  type PluginComposerPillItemProps,
  useAgent,
} from "@getpaseo/plugin/client";
import { ComposerPill, useToast } from "@getpaseo/plugin/client/ui";
import { type ComponentType, useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { ShareModalHost } from "./share-modal";
import type { ShareModalStore } from "./share-store";

interface SharePillAgentSlice {
  readonly id: string;
  readonly background: boolean;
  readonly workspaceId: string | null;
  readonly title: string | null;
  readonly provider: string;
  readonly model: string | null;
  readonly updatedAtMs: number;
}

function selectSharePillAgent(agent: PluginAgentSnapshot): SharePillAgentSlice {
  return {
    id: agent.id,
    background: agent.background,
    workspaceId: agent.workspaceId,
    title: agent.title,
    provider: agent.provider,
    model: agent.model,
    updatedAtMs: Math.max(
      Date.parse(agent.lastActivityAt) || 0,
      Date.parse(agent.updatedAt) || 0,
    ),
  };
}

function selectSharePillAgentEqual(
  a: SharePillAgentSlice | null,
  b: SharePillAgentSlice | null,
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  // Omit `updatedAtMs` from equality so streaming heartbeat ticks do not re-render
  // SharePillItem / ComposerPill / ShareModalHost.
  return (
    a.id === b.id &&
    a.background === b.background &&
    a.workspaceId === b.workspaceId &&
    a.title === b.title &&
    a.provider === b.provider &&
    a.model === b.model
  );
}

/**
 * Creates a declarative Paseo 0.20.3+ `addComposerPillItem` component for `paseo-share-image`.
 *
 * - Mounted by Paseo for every visible agent tab on this host (zero eager agent-list RPCs).
 * - Always keeps `ShareModalStore` synced with the authoritative visible `{ agentId, workspaceId }`
 *   and live `useAgent(agentId)` metadata — even when `showComposerPill` is disabled — so turn
 *   footer actions never have to rely on fragile DOM tab scraping.
 * - Hosts a lightweight `ShareModalHost` (`visible`) bound to this exact `{ agentId, workspaceId }`;
 *   non-primary hosts return `null` (0 DOM nodes), while the active visible tab reliably hosts `<Modal>`
 *   even on historical/inactive sessions whose composer is unfocused or collapsed into overflow.
 * - Renders `<ComposerPill>` when `showComposerPill` is enabled.
 */
export function createSharePillItem(
  store: ShareModalStore,
  options?: {
    onVisibleAgentMount?: () => void;
  },
): ComponentType<PluginComposerPillItemProps> {
  return function SharePillItem({
    theme,
    layout,
    workspaceId,
    agentId,
  }: PluginComposerPillItemProps) {
    const toast = useToast();
    const toastKeyRef = useRef<symbol | null>(null);
    if (toastKeyRef.current === null) {
      toastKeyRef.current = Symbol("share-pill-toast");
    }
    const toastKey = toastKeyRef.current;

    const showComposerPill = useSyncExternalStore(
      store.subscribe,
      () => store.getSettings().showComposerPill,
      () => store.getSettings().showComposerPill,
    );
    const agent = useAgent(agentId, selectSharePillAgent, selectSharePillAgentEqual);

    useEffect(() => store.registerFallbackToast(toast, toastKey), [toast, toastKey]);

    // Keep theme synced even if composer controls collapse into an overflow sheet.
    useEffect(() => {
      store.updateTheme(theme);
    }, [theme]);

    // Authoritatively register this visible agent tab (only runs on mount/unmount or ID change
    // so background streaming ticks in another split pane never steal active focus).
    useEffect(() => {
      if (!agentId) return;
      options?.onVisibleAgentMount?.();
      return store.registerVisibleAgent(agentId, workspaceId);
    }, [agentId, workspaceId]);

    // Keep known agent metadata fresh in the store from Paseo's client state cache.
    useEffect(() => {
      if (!agent || agent.background) return;
      const effectiveWorkspaceId = agent.workspaceId || workspaceId;
      if (!effectiveWorkspaceId) return;
      store.upsertKnownAgent({
        id: agent.id,
        workspaceId: effectiveWorkspaceId,
        title: agent.title,
        provider: agent.provider,
        model: agent.model,
        updatedAtMs: agent.updatedAtMs,
      });
    }, [
      workspaceId,
      agent?.id,
      agent?.background,
      agent?.workspaceId,
      agent?.title,
      agent?.provider,
      agent?.model,
      agent?.updatedAtMs,
    ]);

    const handlePress = useCallback(() => {
      if (!agentId) return;
      const effectiveWorkspaceId = agent?.workspaceId || workspaceId;
      store.markActiveAgent(agentId, effectiveWorkspaceId);
      store.openForAgent(agentId, effectiveWorkspaceId, {
        title: agent?.title,
        provider: agent?.provider,
        model: agent?.model,
      });
    }, [agentId, workspaceId, agent?.workspaceId, agent?.title, agent?.provider, agent?.model]);

    const effectiveWorkspaceId = agent?.workspaceId || workspaceId;

    if (!showComposerPill) {
      return (
        <ShareModalHost
          store={store}
          theme={theme}
          layout={layout}
          hostAgentId={agentId || null}
          hostWorkspaceId={effectiveWorkspaceId || null}
          persistent={false}
          visible
        />
      );
    }

    return (
      <>
        <ShareModalHost
          store={store}
          theme={theme}
          layout={layout}
          hostAgentId={agentId || null}
          hostWorkspaceId={effectiveWorkspaceId || null}
          persistent={false}
          visible
        />
        <ComposerPill
          icon="Image"
          label="分享图片"
          title="分享为图片"
          onPress={handlePress}
        />
      </>
    );
  };
}
