import { type PluginAgentSnapshot, settingsRpc } from "@getpaseo/plugin";
import {
  type PluginClientContext,
  type PluginComposerItemProps,
  useAgent,
  useAgents,
  useComposer,
  useComposers,
} from "@getpaseo/plugin/client";
import { useToast } from "@getpaseo/plugin/client/ui";
import { memo, useEffect, useRef, useState } from "react";
import {
  ShareImageSettingsSchema,
  shareImageSettings,
} from "./shared/contracts";
import { copyAgentAsMarkdown, formatCopyMarkdownToast } from "./client/copy-markdown";
import { createSettingsScreen } from "./client/settings-screen";
import { createFallbackShareScreen, ShareModalHost } from "./client/share-modal";
import { createSharePillItem } from "./client/share-pill";
import { FALLBACK_SCREEN_ID, ShareModalStore } from "./client/share-store";
import {
  disposeCenterWebToast,
  disposeWebExportTimers,
  installTurnFooterActionsBridge,
  type TurnFooterActionPayload,
  type TurnFooterWebConfig,
} from "./client/web";

const ACTIVE_AGENTS_QUERY = {
  where: (a: PluginAgentSnapshot) => !a.background,
};

export default function contribute(client: PluginClientContext) {
  let disposed = false;
  const store = new ShareModalStore(client);
  const hasComposerPillApi = typeof client.addComposerPillItem === "function";

  function ActiveAgentSync({
    agentId,
    hostId,
    isOwnHost,
    isHostFocused,
  }: {
    agentId: string;
    hostId: symbol;
    isOwnHost: boolean;
    isHostFocused: boolean;
  }) {
    const agent = useAgent(agentId);
    useEffect(() => {
      if (agent && !agent.background && agent.workspaceId) {
        const updatedAtMs = Math.max(
          Date.parse(agent.lastActivityAt) || 0,
          Date.parse(agent.updatedAt) || 0,
        );
        store.upsertKnownAgent({
          id: agent.id,
          workspaceId: agent.workspaceId,
          title: agent.title,
          provider: agent.provider,
          model: agent.model,
          updatedAtMs,
        });
      }
      store.markActiveAgent(agentId, agent?.workspaceId ?? null);
      if (isOwnHost) {
        store.markHostActive(hostId, {
          agentId,
          workspaceId: agent?.workspaceId ?? null,
          focused: isHostFocused,
        });
      }
    }, [
      agentId,
      hostId,
      isOwnHost,
      isHostFocused,
      agent?.background,
      agent?.workspaceId,
      agent?.title,
      agent?.provider,
      agent?.model,
      agent?.lastActivityAt,
      agent?.updatedAt,
    ]);
    return null;
  }

  // Isolated focus tracker subscribes to composer/agent hooks separately from
  // ComposerContextBridge so prompt keystrokes never re-render ShareModalHost,
  // and guards against scanning all agentRefs on every prompt edit.
  const ComposerFocusTracker = memo(function ComposerFocusTracker({
    hostId,
    propAgentId,
    propWorkspaceId,
  }: {
    hostId: symbol;
    propAgentId: string | null;
    propWorkspaceId: string | null;
  }) {
    const composer = useComposer();
    const focusedComposers = useComposers({ focused: true });
    const agentRefs = useAgents(ACTIVE_AGENTS_QUERY);
    const [matchedState, setMatchedState] = useState<{
      agentId: string | null;
      isOwnHost: boolean;
    }>({
      agentId: propAgentId,
      isOwnHost: propAgentId !== null,
    });
    const matchedAgentIdRef = useRef<string | null>(propAgentId);
    const matchedIsOwnHostRef = useRef<boolean>(propAgentId !== null);
    const lastReportedFocusRef = useRef<{
      focused: boolean;
      agentId: string | null;
      workspaceId: string | null;
    } | null>(null);
    const lastHandledTargetRef = useRef<typeof composer | null>(null);
    const lastUnmatchedScanRef = useRef<{
      agentRefs: typeof agentRefs;
      context: string;
      provider: string | null;
      model: string | null;
      mode: string | null;
    } | null>(null);

    const isHostFocused = focusedComposers.length > 0 && focusedComposers[0] === composer;

    useEffect(() => {
      const ownAgentId = matchedIsOwnHostRef.current ? matchedAgentIdRef.current : propAgentId;
      const prev = lastReportedFocusRef.current;
      if (
        prev &&
        prev.focused === isHostFocused &&
        prev.agentId === ownAgentId &&
        prev.workspaceId === propWorkspaceId
      ) {
        return;
      }
      lastReportedFocusRef.current = {
        focused: isHostFocused,
        agentId: ownAgentId,
        workspaceId: propWorkspaceId,
      };
      if (isHostFocused || ownAgentId || propWorkspaceId) {
        store.markHostActive(hostId, {
          agentId: ownAgentId,
          workspaceId: propWorkspaceId,
          focused: isHostFocused,
        });
      }
    }, [hostId, isHostFocused, propAgentId, propWorkspaceId, matchedState]);

    useEffect(() => {
      const focused = focusedComposers[0] ?? null;
      const target =
        (focused && focused.context === "agent" ? focused : null) ??
        (composer.context === "agent" ? composer : null);
      if (!target) return;
      const targetIsOwnHost = target === composer;

      if (targetIsOwnHost && propAgentId) {
        lastHandledTargetRef.current = target;
        lastUnmatchedScanRef.current = null;
        if (matchedAgentIdRef.current !== propAgentId || !matchedIsOwnHostRef.current) {
          matchedAgentIdRef.current = propAgentId;
          matchedIsOwnHostRef.current = true;
          setMatchedState({ agentId: propAgentId, isOwnHost: true });
        }
        return;
      }

      if (
        target === lastHandledTargetRef.current &&
        matchedAgentIdRef.current !== null &&
        matchedIsOwnHostRef.current === targetIsOwnHost
      ) {
        return;
      }

      const prevId = matchedAgentIdRef.current;
      if (prevId) {
        const resolvedPrev = client.composers({ agentId: prevId });
        if (resolvedPrev.length > 0 && resolvedPrev[0] === target) {
          lastHandledTargetRef.current = target;
          lastUnmatchedScanRef.current = null;
          if (matchedIsOwnHostRef.current !== targetIsOwnHost) {
            matchedIsOwnHostRef.current = targetIsOwnHost;
            setMatchedState({ agentId: prevId, isOwnHost: targetIsOwnHost });
          }
          return;
        }
      }

      // Avoid rescanning all agentRefs on every prompt keystroke when the previous
      // scan for the exact same agent list & composer metadata already found no match.
      const prevUnmatched = lastUnmatchedScanRef.current;
      if (
        prevUnmatched &&
        prevUnmatched.agentRefs === agentRefs &&
        prevUnmatched.context === target.context &&
        prevUnmatched.provider === target.agent.provider &&
        prevUnmatched.model === target.agent.model &&
        prevUnmatched.mode === target.agent.mode
      ) {
        return;
      }

      for (const ref of agentRefs) {
        const resolved = client.composers({ agentId: ref.id });
        if (resolved.length > 0 && resolved[0] === target) {
          lastHandledTargetRef.current = target;
          lastUnmatchedScanRef.current = null;
          matchedAgentIdRef.current = ref.id;
          matchedIsOwnHostRef.current = targetIsOwnHost;
          setMatchedState({ agentId: ref.id, isOwnHost: targetIsOwnHost });
          return;
        }
      }

      lastUnmatchedScanRef.current = {
        agentRefs,
        context: target.context,
        provider: target.agent.provider,
        model: target.agent.model,
        mode: target.agent.mode,
      };
    }, [agentRefs, composer, focusedComposers, propAgentId]);

    return matchedState.agentId ? (
      <ActiveAgentSync
        agentId={matchedState.agentId}
        hostId={hostId}
        isOwnHost={matchedState.isOwnHost}
        isHostFocused={isHostFocused}
      />
    ) : null;
  });

  // Zero-UI composer bridge keeps theme, fallback toast, and focused agent synced
  // even when header buttons collapse into a narrow-window overflow menu.
  function ComposerContextBridge(props: PluginComposerItemProps) {
    const toast = useToast();
    const hostIdRef = useRef<symbol | null>(null);
    if (hostIdRef.current === null) {
      hostIdRef.current = Symbol("share-composer-bridge");
    }
    const hostId = hostIdRef.current;

    const runtimeProps = props as PluginComposerItemProps & {
      workspaceId?: unknown;
      agentId?: unknown;
    };
    const propWorkspaceId =
      typeof runtimeProps.workspaceId === "string" && runtimeProps.workspaceId
        ? runtimeProps.workspaceId
        : null;
    const propAgentId =
      typeof runtimeProps.agentId === "string" && runtimeProps.agentId
        ? runtimeProps.agentId
        : null;

    useEffect(() => store.registerFallbackToast(toast, hostId), [toast, hostId]);
    useEffect(() => {
      store.updateTheme(props.theme);
    }, [props.theme]);
    useEffect(() => {
      if (propWorkspaceId) {
        store.markActiveWorkspace(propWorkspaceId);
      }
    }, [propWorkspaceId]);

    return (
      <>
        <ShareModalHost
          store={store}
          theme={props.theme}
          layout={props.layout}
          hostId={hostId}
          hostAgentId={propAgentId}
          hostWorkspaceId={propWorkspaceId}
          persistent
        />
        {!hasComposerPillApi ? (
          <ComposerFocusTracker
            hostId={hostId}
            propAgentId={propAgentId}
            propWorkspaceId={propWorkspaceId}
          />
        ) : null}
      </>
    );
  }

  const removeComposerBridge = client.addComposerItem({
    id: "share-image-context-bridge",
    Component: ComposerContextBridge,
  });

  const buildTurnWebConfig = (): TurnFooterWebConfig => {
    const theme = store.getTheme();
    return {
      enabled: store.getSettings().showTurnFooterButtons,
      ...(theme
        ? {
            themeColors: {
              foreground: theme.colors.foreground,
              foregroundMuted: theme.colors.foregroundMuted,
              surface2: theme.colors.surface2,
              statusSuccess: theme.colors.statusSuccess,
            },
          }
        : {}),
    };
  };

  const resolveTurnAgentTarget = async (payload: TurnFooterActionPayload) => {
    let target = store.resolveAgentTarget({
      agentId: payload.agentId,
      agentIdExact: payload.agentIdExact,
      tabId: payload.tabId,
      workspaceId: payload.workspaceId,
    });
    if (!target) {
      if (payload.workspaceId) {
        await store.ensureWorkspaceAgentsLoaded(payload.workspaceId);
        if (disposed) return null;
        target = store.resolveAgentTarget({
          agentId: payload.agentId,
          agentIdExact: payload.agentIdExact,
          tabId: payload.tabId,
          workspaceId: payload.workspaceId,
        });
      }
      if (!target) {
        await store.ensureActiveAgentsLoadedOnce();
        if (disposed) return null;
        target = store.resolveAgentTarget({
          agentId: payload.agentId,
          agentIdExact: payload.agentIdExact,
          tabId: payload.tabId,
          workspaceId: payload.workspaceId,
        });
      }
    }
    return target;
  };

  const handleTurnShareImage = (payload: TurnFooterActionPayload): void | Promise<void> => {
    if (disposed) return;
    const syncTarget = store.resolveAgentTarget({
      agentId: payload.agentId,
      agentIdExact: payload.agentIdExact,
      tabId: payload.tabId,
      workspaceId: payload.workspaceId,
    });
    if (syncTarget) {
      store.openForAgent(
        syncTarget.id,
        syncTarget.workspaceId || payload.workspaceId,
        {
          title: syncTarget.title,
          provider: syncTarget.provider,
          model: syncTarget.model,
        },
        { targetTurn: payload.targetTurn },
      );
      return;
    }

    return resolveTurnAgentTarget(payload).then((target) => {
      if (disposed) return;
      if (!target) {
        store.pushToast("当前工作区暂无可分享的对话", "error");
        return;
      }
      store.openForAgent(
        target.id,
        target.workspaceId || payload.workspaceId,
        {
          title: target.title,
          provider: target.provider,
          model: target.model,
        },
        { targetTurn: payload.targetTurn },
      );
    });
  };

  const handleTurnCopyMarkdown = async (payload: TurnFooterActionPayload): Promise<boolean> => {
    if (disposed) return false;
    const target = await resolveTurnAgentTarget(payload);
    if (disposed) return false;
    if (!target) {
      store.pushToast("当前工作区暂无可复制的对话", "error");
      return false;
    }
    try {
      const res = await copyAgentAsMarkdown(client, {
        agentId: target.id,
        title: target.title,
        provider: target.provider,
        model: target.model,
        maskPaths: store.getSettings().defaultMaskPaths,
        targetTurn: payload.targetTurn,
      });
      if (disposed) return false;
      const notice = formatCopyMarkdownToast(res);
      store.pushToast(notice.message, notice.variant);
      return true;
    } catch (err) {
      if (!disposed) {
        store.pushToast(err instanceof Error ? err.message : "复制 Markdown 失败", "error");
      }
      return false;
    }
  };

  const turnFooterBridge = installTurnFooterActionsBridge(
    {
      onShareTurnImage: handleTurnShareImage,
      onCopyTurnMarkdown: handleTurnCopyMarkdown,
    },
    buildTurnWebConfig(),
  );

  let lastTurnButtonsEnabled = store.getSettings().showTurnFooterButtons;
  const unsubStoreForWeb = store.subscribe(() => {
    if (disposed) return;
    const enabled = store.getSettings().showTurnFooterButtons;
    if (enabled !== lastTurnButtonsEnabled) {
      lastTurnButtonsEnabled = enabled;
      turnFooterBridge.updateConfig(buildTurnWebConfig());
    }
  });
  const unsubThemeForWeb = store.subscribeTheme(() => {
    if (disposed) return;
    turnFooterBridge.updateConfig(buildTurnWebConfig());
  });

  void client
    .rpc(settingsRpc(shareImageSettings.id).read, {})
    .then((result) => {
      if (disposed || result.status !== "ready") return;
      const parsed = ShareImageSettingsSchema.safeParse(result.values);
      if (parsed.success) {
        store.updateSettings(parsed.data);
      }
    })
    .catch(() => undefined);

  const FallbackScreen = createFallbackShareScreen(store);
  const removeFallbackScreen = client.addScreen({
    id: FALLBACK_SCREEN_ID,
    title: "分享为图片",
    Component: FallbackScreen,
  });

  const runCopyMarkdown = async (input: {
    agentId: string;
    title: string | null;
    provider: string;
    model: string | null;
    workspaceName?: string | null;
    branch?: string | null;
  }) => {
    if (disposed) return;
    try {
      const res = await copyAgentAsMarkdown(client, {
        ...input,
        maskPaths: store.getSettings().defaultMaskPaths,
      });
      if (disposed) return;
      const notice = formatCopyMarkdownToast(res);
      store.pushToast(notice.message, notice.variant);
    } catch (err) {
      if (disposed) return;
      store.pushToast(err instanceof Error ? err.message : "复制 Markdown 失败", "error");
    }
  };

  const removeShareImageSlash = client.addSlashCommand({
    name: "share-image",
    description: "打开分享为图片弹窗（0延迟实时预览 + 2x 高清 PNG）",
    argumentHint: "",
    context: "agent",
    onSubmit({ agent, workspace }) {
      store.openForAgent(agent.id, workspace.id, {
        title: agent.title,
        provider: agent.provider,
        model: agent.model,
      });
    },
  });

  const removeCopyMdSlash = client.addSlashCommand({
    name: "copy-md",
    description: "将当前对话按结构化 Markdown 格式复制到剪贴板",
    argumentHint: "",
    context: "agent",
    async onSubmit({ agent, workspace }) {
      await runCopyMarkdown({
        agentId: agent.id,
        title: agent.title,
        provider: agent.provider,
        model: agent.model,
        workspaceName: workspace.title ?? workspace.name,
        branch: workspace.branch,
      });
    },
  });

  const removeShareImageCmd = client.addCommandCenterItem({
    id: "open-share-image",
    title: "分享为图片…",
    icon: "Image",
    keywords: ["share", "image", "png", "card", "screenshot", "分享", "图片", "长图"],
    context: "agent",
    onSelect({ agent, workspace }) {
      store.openForAgent(
        agent.id,
        workspace.id,
        {
          title: agent.title,
          provider: agent.provider,
          model: agent.model,
        },
        { deferMs: 40 },
      );
    },
  });

  const removeCopyMdCmd = client.addCommandCenterItem({
    id: "copy-as-markdown",
    title: "复制为 Markdown",
    icon: "Copy",
    keywords: ["copy", "markdown", "md", "export", "复制", "导出"],
    context: "agent",
    async onSelect({ agent, workspace }) {
      await runCopyMarkdown({
        agentId: agent.id,
        title: agent.title,
        provider: agent.provider,
        model: agent.model,
        workspaceName: workspace.title ?? workspace.name,
        branch: workspace.branch,
      });
    },
  });

  const SharePillItem = createSharePillItem(store, {
    onVisibleAgentMount: () => {
      turnFooterBridge.syncVisible();
    },
  });
  const removeSharePill = hasComposerPillApi
    ? client.addComposerPillItem({
        id: "share",
        title: "分享为图片",
        Component: SharePillItem,
      })
    : () => undefined;

  const SettingsScreen = createSettingsScreen(store);
  const removeSettingsScreen = client.addSettingsScreen({
    id: "share-image",
    title: "分享为图片",
    icon: "Image",
    Component: SettingsScreen,
  });

  return () => {
    disposed = true;
    unsubStoreForWeb();
    unsubThemeForWeb();
    turnFooterBridge.dispose();
    disposeCenterWebToast();
    disposeWebExportTimers();
    store.dispose();
    removeSharePill();
    removeComposerBridge();
    removeFallbackScreen();
    removeShareImageSlash();
    removeCopyMdSlash();
    removeShareImageCmd();
    removeCopyMdCmd();
    removeSettingsScreen();
  };
}
