import type { PluginAgentSnapshot, PluginCleanup, PluginTimelineData } from "@getpaseo/plugin";
import {
  type PluginButtonIconProps,
  type PluginButtonRegistration,
  type PluginClientContext,
  type PluginComposerItemProps,
  useAgent,
  useAgents,
  useComposer,
  useComposers,
} from "@getpaseo/plugin/client";
import { Icon, useToast } from "@getpaseo/plugin/client/ui";
import { useEffect, useRef, useState } from "react";
import {
  COMPACT_TOOL_KIND,
  COMPACT_TOOL_VERSION,
  CompactToolDataSchema,
  GLOBAL_SEARCH_SCREEN_ID,
  NAVIGATOR_PANEL_ID,
  SETTINGS_ID,
  type ToolCompactionMode,
} from "./shared/contracts";
import { createCompactToolRenderer } from "./client/compact-tool-row";
import {
  createGlobalSearchScreen,
  createGlobalSearchSidebarItem,
} from "./client/global-search-screen";
import { createNavigatorPanel } from "./client/navigator-panel";
import { createSettingsScreen } from "./client/settings-screen";
import { ChatNavigatorStore } from "./client/store";
import { buildCompactToolData, shouldHideToolCall } from "./client/timeline-turns";
import { installChatNavigatorWebBridge, type WebBridgeConfig } from "./client/web";

const ACTIVE_AGENTS_QUERY = {
  where: (a: PluginAgentSnapshot) => !a.background,
};

function shortHash(raw: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < raw.length; i += 1) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

function sanitizeButtonId(raw: string): string {
  const slug = raw
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 32);
  const hash = shortHash(raw);
  return slug ? `${slug}-${hash}` : `ws-${hash}`;
}

export default function contribute(client: PluginClientContext) {
  const store = new ChatNavigatorStore(client);
  let disposed = false;

  function ActiveAgentSync({ agentId }: { agentId: string }) {
    const workspaceId = useAgent(agentId, (a) => a.workspaceId);
    useEffect(() => {
      store.markActiveAgent(agentId, workspaceId ?? undefined);
    }, [agentId, workspaceId]);
    return null;
  }

  // Zero-UI composer bridge keeps theme, toast, and active workspace/agent synced even when header button is hidden.
  function ComposerContextBridge(props: PluginComposerItemProps) {
    const toast = useToast();
    const composer = useComposer();
    const focusedComposers = useComposers({ focused: true });
    const agentRefs = useAgents(ACTIVE_AGENTS_QUERY);
    const [matchedAgentId, setMatchedAgentId] = useState<string | null>(null);
    const matchedAgentIdRef = useRef<string | null>(null);
    const composerRef = useRef(composer);
    composerRef.current = composer;
    const lastMissedScanKeyRef = useRef<string | null>(null);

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

    const focusedComposer = focusedComposers[0] ?? null;
    const composerContext = composer.context;
    const agentIdsKey = agentRefs.map((ref) => ref.id).join("\0");

    useEffect(() => store.registerToast(toast), [toast]);
    useEffect(() => {
      store.registerTheme(props.theme);
    }, [props.theme]);

    useEffect(() => {
      if (propWorkspaceId) {
        store.markActiveWorkspace(propWorkspaceId);
      }
    }, [propWorkspaceId]);

    useEffect(() => {
      const currentComposer = composerRef.current;
      const target =
        focusedComposer ??
        (composerContext === "agent" && !store.getLastActiveAgentId() ? currentComposer : null);

      if (!target || target.context !== "agent") {
        return;
      }

      // Fast path when host supplies runtime agentId matching the target composer
      if (target === currentComposer && propAgentId) {
        lastMissedScanKeyRef.current = null;
        if (matchedAgentIdRef.current !== propAgentId) {
          matchedAgentIdRef.current = propAgentId;
          setMatchedAgentId(propAgentId);
        }
        return;
      }

      // O(1) fast path on prompt keystrokes when the active agent hasn't changed
      const prevId = matchedAgentIdRef.current;
      if (prevId) {
        const resolvedPrev = client.composers({ agentId: prevId });
        if (resolvedPrev.length > 0 && resolvedPrev[0] === target) {
          return;
        }
        lastMissedScanKeyRef.current = null;
      } else {
        // Avoid scanning all agentRefs on every prompt keystroke when no agent matched yet
        const scanKey = `${agentIdsKey}|${composerContext}|${Boolean(focusedComposer)}|${target.agent.provider ?? ""}|${target.agent.model ?? ""}`;
        if (lastMissedScanKeyRef.current === scanKey) {
          return;
        }
        lastMissedScanKeyRef.current = scanKey;
      }

      for (const ref of agentRefs) {
        const resolved = client.composers({ agentId: ref.id });
        if (resolved.length > 0 && resolved[0] === target) {
          lastMissedScanKeyRef.current = null;
          matchedAgentIdRef.current = ref.id;
          setMatchedAgentId(ref.id);
          return;
        }
      }
    }, [agentIdsKey, agentRefs, composerContext, focusedComposer, propAgentId]);

    return matchedAgentId ? <ActiveAgentSync agentId={matchedAgentId} /> : null;
  }

  // Header button icon component tracks active workspace, active agent, theme, and live toast API
  function HeaderNavigatorIcon(props: PluginButtonIconProps) {
    const toast = useToast();
    useEffect(() => store.registerToast(toast), [toast]);
    useEffect(() => {
      store.registerTheme(props.theme);
    }, [props.theme]);
    useEffect(() => {
      if (props.context === "workspace" || props.context === "agent") {
        store.markActiveWorkspace(props.workspaceId);
      }
      if (props.context === "agent") {
        store.markActiveAgent(props.agentId, props.workspaceId);
      }
    }, [props.context, props.workspaceId, props.context === "agent" ? props.agentId : null]);

    return <Icon name="ListTree" size={props.size} color={props.color} />;
  }

  const initialCopy = store.getCopy();
  const NavigatorPanel = createNavigatorPanel(store);
  const GlobalSearchScreen = createGlobalSearchScreen(store);
  const GlobalSearchSidebarItem = createGlobalSearchSidebarItem(store);
  const CompactToolRow = createCompactToolRenderer(store);
  const SettingsScreen = createSettingsScreen(store);

  const removeComposerBridge = client.addComposerItem({
    id: "chat-navigator-context-bridge",
    Component: ComposerContextBridge,
  });

  // 1. Workspace/Explorer panel ("navigator") with Outline TOC & Bookmarks tabs
  const removeWorkspacePanel = client.addWorkspacePanel({
    id: NAVIGATOR_PANEL_ID,
    title: initialCopy.panelTitle,
    icon: "ListTree",
    locations: ["explorer", "workspace"],
    minWidth: 300,
    Component: NavigatorPanel,
  });

  // 2. Global Cross-Provider Full-Text Search Screen + Sidebar Header entry
  const removeSearchScreen = client.addScreen({
    id: GLOBAL_SEARCH_SCREEN_ID,
    title: initialCopy.searchScreenTitle,
    Component: GlobalSearchScreen,
  });

  const removeSidebarItem = client.addSidebarHeaderItem({
    id: "chat-navigator-global-search",
    title: initialCopy.sidebarSearchTitle,
    Component: GlobalSearchSidebarItem,
  });

  // 3. Slash Commands — strictly ONLY `toc` (agent) and `chat-search` (workspace)
  const removeSlashToc = client.addSlashCommand({
    name: "toc",
    description: initialCopy.slashTocDescription,
    argumentHint: initialCopy.slashTocArgHint,
    context: "agent",
    onSubmit({ workspace, agent, args, workspaceLayout }) {
      store.markActiveAgent(agent.id, workspace.id);
      store.setPreferredTab("outline");
      if (args.trim()) {
        store.setOutlineFilterSeed(args.trim());
      }
      workspaceLayout.open({ panelId: NAVIGATOR_PANEL_ID }, { placement: { type: "explorer" } });
      if (!workspaceLayout.get().explorer.visible) {
        workspaceLayout.explorer.show();
      }
    },
  });

  const removeSlashSearch = client.addSlashCommand({
    name: "chat-search",
    description: initialCopy.slashSearchDescription,
    argumentHint: initialCopy.slashSearchArgHint,
    context: "workspace",
    onSubmit({ args, openScreen }) {
      const q = args.trim();
      openScreen({
        screenId: GLOBAL_SEARCH_SCREEN_ID,
        ...(q ? { params: { q } } : {}),
      });
    },
  });

  // 4. Actions, Keybindings & Command Center Items (Cmd+K)
  const removeActionSearch = client.addAction({
    id: "open-global-chat-search",
    title: initialCopy.cmdOpenGlobalSearch,
    icon: "Search",
    context: "global",
    run({ openScreen }) {
      openScreen({ screenId: GLOBAL_SEARCH_SCREEN_ID });
    },
  });

  const removeKeybindingSearch = client.addKeybinding({
    action: "open-global-chat-search",
    combo: "Mod+Shift+H",
  });

  const removeCmdSearch = client.addCommandCenterItem({
    id: "open-global-chat-search",
    action: "open-global-chat-search",
    keywords: [
      "search",
      "chat",
      "history",
      "claude",
      "codex",
      "antigravity",
      "paseo",
      "搜索",
      "历史",
      "聊天",
      "全文",
    ],
  });

  const removeActionToc = client.addAction({
    id: "open-conversation-toc",
    title: initialCopy.cmdOpenToc,
    icon: "ListTree",
    context: "workspace",
    run({ workspace, workspaceLayout }) {
      store.markActiveWorkspace(workspace.id);
      store.setPreferredTab("outline");
      workspaceLayout.open({ panelId: NAVIGATOR_PANEL_ID }, { placement: { type: "explorer" } });
      if (!workspaceLayout.get().explorer.visible) {
        workspaceLayout.explorer.show();
      }
    },
  });

  const removeKeybindingToc = client.addKeybinding({
    action: "open-conversation-toc",
    combo: "Mod+Shift+O",
  });

  const removeCmdToc = client.addCommandCenterItem({
    id: "open-conversation-toc",
    action: "open-conversation-toc",
    keywords: ["toc", "outline", "navigator", "bookmarks", "大纲", "目录", "书签", "导航"],
  });

  // 5. Verbose Tool-Call Compactor (Timeline Renderer + Mode-Synced Transformer)
  const removeCompactRenderer = client.addTimelineRenderer({
    kind: COMPACT_TOOL_KIND,
    version: COMPACT_TOOL_VERSION,
    schema: CompactToolDataSchema,
    Component: CompactToolRow,
  });

  let removeTransformer: PluginCleanup | null = null;
  let registeredCompactionMode: ToolCompactionMode | null = null;
  let removeThinkingTransformer: PluginCleanup | null = null;
  let registeredHideThinking: boolean | null = null;

  const unregisterTransformer = () => {
    if (!removeTransformer) return;
    const cleanup = removeTransformer;
    removeTransformer = null;
    void cleanup();
  };

  const unregisterThinkingTransformer = () => {
    if (!removeThinkingTransformer) return;
    const cleanup = removeThinkingTransformer;
    removeThinkingTransformer = null;
    void cleanup();
  };

  // Re-registering (or unregistering when "off") invalidates Paseo's timeline transform cache immediately.
  const syncTransformer = () => {
    if (disposed) {
      unregisterTransformer();
      unregisterThinkingTransformer();
      return;
    }

    const { toolCompactionMode: mode, hideCompletedThinking } = store.getSettings();

    if (mode !== registeredCompactionMode) {
      registeredCompactionMode = mode;
      unregisterTransformer();
      if (mode !== "off") {
        removeTransformer = client.addTimelineTransformer({
          id: "compact-verbose-tools",
          query: { itemType: "tool_call" },
          transform({ item, phase }) {
            if (shouldHideToolCall(item, phase, mode)) {
              return { items: [] };
            }
            const compactData = buildCompactToolData(item, phase, mode);
            if (!compactData) {
              return undefined;
            }
            return {
              items: [
                {
                  type: "plugin",
                  id: `chat-nav-compact-${item.callId}`,
                  kind: COMPACT_TOOL_KIND,
                  version: COMPACT_TOOL_VERSION,
                  data: compactData as unknown as PluginTimelineData,
                },
              ],
            };
          },
        });
      }
    }

    if (hideCompletedThinking !== registeredHideThinking) {
      registeredHideThinking = hideCompletedThinking;
      unregisterThinkingTransformer();
      if (hideCompletedThinking) {
        removeThinkingTransformer = client.addTimelineTransformer({
          id: "hide-completed-thinking",
          query: { itemType: "reasoning" },
          transform({ phase }) {
            if (phase === "complete") {
              return { items: [] };
            }
            return undefined;
          },
        });
      }
    }
  };

  syncTransformer();

  // 6. Settings Screen
  const removeSettingsScreen = client.addSettingsScreen({
    id: SETTINGS_ID,
    title: initialCopy.pluginTitle,
    icon: "ListTree",
    Component: SettingsScreen,
  });

  // 7. Workspace Header Button (menu behavior — NO composer pill!)
  const headerButtons = new Map<string, PluginButtonRegistration>();

  const buildHeaderButtonConfig = (workspaceId: string) => {
    const copy = store.getCopy();
    const { toolCompactionMode: mode, stickyPromptEnabled, hideCompletedThinking } = store.getSettings();
    return {
      title: copy.headerButtonTitle,
      icon: HeaderNavigatorIcon,
      behavior: {
        kind: "menu" as const,
        items: [
          {
            kind: "item" as const,
            id: "open-toc",
            title: copy.menuOpenToc,
            icon: "ListTree",
            behavior: {
              kind: "action" as const,
              onPress() {
                store.openNavigatorPanel(workspaceId, "outline");
              },
            },
          },
          {
            kind: "item" as const,
            id: "open-global-search",
            title: copy.menuOpenGlobalSearch,
            icon: "Search",
            behavior: {
              kind: "action" as const,
              onPress() {
                client.openScreen({ screenId: GLOBAL_SEARCH_SCREEN_ID });
              },
            },
          },
          {
            kind: "separator" as const,
            id: "sep-compaction",
          },
          {
            kind: "item" as const,
            id: "toggle-compaction",
            title: copy.menuToggleCompaction(mode),
            icon: "Minimize2",
            behavior: {
              kind: "action" as const,
              async onPress() {
                await store.cycleToolCompactionMode();
              },
            },
          },
          {
            kind: "item" as const,
            id: "toggle-thinking",
            title: copy.menuToggleThinking(hideCompletedThinking),
            icon: "Sparkles",
            behavior: {
              kind: "action" as const,
              async onPress() {
                await store.toggleHideCompletedThinking();
              },
            },
          },
          {
            kind: "item" as const,
            id: "toggle-sticky",
            title: copy.menuToggleSticky(stickyPromptEnabled),
            icon: "Pin",
            behavior: {
              kind: "action" as const,
              async onPress() {
                await store.toggleStickyPrompt();
              },
            },
          },
        ],
      },
    };
  };

  let lastHeaderButtonConfigKey = "";

  const computeHeaderButtonConfigKey = (): string => {
    const s = store.getSettings();
    return `${store.getLocale()}|${s.toolCompactionMode}|${s.hideCompletedThinking ? 1 : 0}|${s.stickyPromptEnabled ? 1 : 0}`;
  };

  const syncHeaderButtons = () => {
    if (disposed) return;
    if (!store.getSettings().showHeaderButton) {
      for (const reg of headerButtons.values()) {
        reg.remove();
      }
      headerButtons.clear();
      lastHeaderButtonConfigKey = "";
      return;
    }

    const workspaces = store.getAllWorkspaces();
    const activeIds = new Set(workspaces.map((w) => w.id));
    const nextConfigKey = computeHeaderButtonConfigKey();
    const configChanged = nextConfigKey !== lastHeaderButtonConfigKey;

    for (const [wsId, reg] of headerButtons.entries()) {
      if (!activeIds.has(wsId)) {
        reg.remove();
        headerButtons.delete(wsId);
      }
    }

    for (const ws of workspaces) {
      const existing = headerButtons.get(ws.id);
      if (existing) {
        if (configChanged) {
          existing.update(buildHeaderButtonConfig(ws.id));
        }
        continue;
      }
      const btnId = `chat-nav-${sanitizeButtonId(ws.id) || "ws"}`;
      const reg = client.addHeaderButton({
        id: btnId,
        workspaceId: ws.id,
        button: buildHeaderButtonConfig(ws.id),
      });
      headerButtons.set(ws.id, reg);
    }

    lastHeaderButtonConfigKey = nextConfigKey;
  };

  // 8. Web-only DOM bridge (Sticky Current Prompt Bar & viewport turn sync, gated on Platform.OS === "web")
  const buildWebConfig = (): WebBridgeConfig => {
    const copy = store.getCopy();
    const settings = store.getSettings();
    const theme = store.getTheme();
    const outlineSnapshot = store.getOutlineSnapshot();
    return {
      stickyPromptEnabled: settings.stickyPromptEnabled,
      outlinePanelOpen: store.isOutlinePanelOpen(),
      ...(outlineSnapshot ? { outlineSnapshot } : {}),
      strings: {
        backToPrompt: copy.stickyBackToPrompt,
        prevTurn: copy.stickyPrevTurn,
        nextTurn: copy.stickyNextTurn,
        openToc: copy.stickyOpenToc,
        dismissTurn: copy.stickyDismissTurn,
      },
      ...(theme
        ? {
            themeColors: {
              surface0: theme.colors.surface0,
              surface1: theme.colors.surface1,
              border: theme.colors.border,
              foreground: theme.colors.foreground,
              foregroundMuted: theme.colors.foregroundMuted,
              accent: theme.colors.accent,
              accentForeground: theme.colors.accentForeground,
            },
          }
        : {}),
    };
  };

  const webBridge = installChatNavigatorWebBridge(
    {
      onOpenToc(workspaceIdHint) {
        store.openNavigatorPanel(workspaceIdHint, "outline");
      },
      onVisibleTurnChange(turnIndex) {
        store.setVisibleTurnIndex(turnIndex);
      },
    },
    buildWebConfig(),
  );

  const unsubSettings = store.subscribeSettings(() => {
    if (disposed) return;
    syncTransformer();
    syncHeaderButtons();
    webBridge.updateConfig(buildWebConfig());
  });

  const unsubOutlineMount = store.subscribeOutlinePanelMount(() => {
    if (!disposed) {
      webBridge.updateConfig(buildWebConfig());
    }
  });

  const unsubOutlineSnapshot = store.subscribeOutlineSnapshot(() => {
    if (!disposed) {
      webBridge.updateConfig(buildWebConfig());
    }
  });

  let lastTheme = store.getTheme();
  const unsubUi = store.subscribeUi(() => {
    if (disposed) return;
    const nextTheme = store.getTheme();
    if (nextTheme === lastTheme) return;
    lastTheme = nextTheme;
    webBridge.updateConfig(buildWebConfig());
  });

  const unsubWorkspaces = store.subscribeWorkspaces(() => {
    if (!disposed) syncHeaderButtons();
  });

  void store.start().then(() => {
    if (!disposed) {
      syncTransformer();
      syncHeaderButtons();
      webBridge.updateConfig(buildWebConfig());
    }
  });

  return () => {
    disposed = true;
    unsubSettings();
    unsubOutlineMount();
    unsubOutlineSnapshot();
    unsubUi();
    unsubWorkspaces();
    unregisterTransformer();
    unregisterThinkingTransformer();
    webBridge.dispose();
    for (const reg of headerButtons.values()) {
      reg.remove();
    }
    headerButtons.clear();
    store.dispose();
    removeWorkspacePanel();
    removeSearchScreen();
    removeSidebarItem();
    removeSlashToc();
    removeSlashSearch();
    removeCmdSearch();
    removeKeybindingSearch();
    removeActionSearch();
    removeCmdToc();
    removeKeybindingToc();
    removeActionToc();
    removeCompactRenderer();
    removeSettingsScreen();
    removeComposerBridge();
  };
}
