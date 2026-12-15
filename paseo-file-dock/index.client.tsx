import type { PluginAgentSnapshot } from "@getpaseo/plugin";
import {
  useAgent,
  useAgents,
  useComposer,
  useComposers,
  type PluginButtonIconProps,
  type PluginButtonRegistration,
  type PluginClientContext,
  type PluginComposerItemProps,
} from "@getpaseo/plugin/client";
import { Icon, useToast } from "@getpaseo/plugin/client/ui";
import { useEffect, useRef, useState } from "react";
import {
  FILE_DOCK_PANEL_ID,
  FILE_DOCK_SETTINGS_ID,
  localFileAttachmentSource,
  retitleWorkspaceRpc,
  textQuoteAttachmentSource,
} from "./shared/contracts";
import { parseRetitleArgs } from "./shared/title-presets";
import { FileDockStore } from "./client/dock-store";
import { createCsvFilePanel, createHtmlFilePanel } from "./client/file-panels";
import { createPreviewPanel } from "./client/preview-panel";
import { createSettingsScreen } from "./client/settings-screen";
import { installFileDockWebBridge, type FileDockWebConfig } from "./client/web";

function fnv1aHash32(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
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
  const hash = fnv1aHash32(raw);
  return slug ? `${slug}-${hash}` : hash;
}

const ACTIVE_AGENTS_QUERY = {
  where: (a: PluginAgentSnapshot) => !a.background,
};

export default function contribute(client: PluginClientContext) {
  const store = new FileDockStore(client);

  function ActiveAgentSync({ agentId }: { agentId: string }) {
    const workspaceId = useAgent(agentId, (a) => a.workspaceId);
    useEffect(() => {
      store.markActiveAgent(agentId, workspaceId ?? null);
    }, [agentId, workspaceId]);
    return null;
  }

  // Invisible composer item bridge: keeps ToastApi, live composer, and active workspace/agent
  // synced even when the optional header button is hidden.
  function ComposerBridge(props: PluginComposerItemProps) {
    const composer = useComposer();
    const focusedComposers = useComposers({ focused: true });
    const agentRefs = useAgents(ACTIVE_AGENTS_QUERY);
    const toast = useToast();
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

    const propWorkspaceIdRef = useRef<string | null>(propWorkspaceId);
    propWorkspaceIdRef.current = propWorkspaceId;
    const propAgentIdRef = useRef<string | null>(propAgentId);
    propAgentIdRef.current = propAgentId;

    useEffect(() => store.registerToast(toast), [toast]);
    useEffect(
      () =>
        store.registerLiveComposer({
          getComposer: () => composerRef.current,
          getWorkspaceId: () => propWorkspaceIdRef.current,
          getAgentId: () => propAgentIdRef.current ?? matchedAgentIdRef.current,
        }),
      [],
    );
    useEffect(() => {
      if (propWorkspaceId) {
        store.markActiveWorkspace(propWorkspaceId);
      }
    }, [propWorkspaceId]);

    useEffect(() => {
      const currentComposer = composerRef.current;
      const target =
        focusedComposer ?? (composerContext === "agent" ? currentComposer : null);
      if (!target || target.context !== "agent") return;

      if (target === currentComposer && propAgentId) {
        lastMissedScanKeyRef.current = null;
        if (matchedAgentIdRef.current !== propAgentId) {
          matchedAgentIdRef.current = propAgentId;
          setMatchedAgentId(propAgentId);
        }
        return;
      }

      const prevId = matchedAgentIdRef.current;
      if (prevId) {
        const resolvedPrev = client.composers({ agentId: prevId });
        if (resolvedPrev.length > 0 && resolvedPrev[0] === target) {
          return;
        }
        lastMissedScanKeyRef.current = null;
      } else {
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

  function HeaderDockIcon(props: PluginButtonIconProps) {
    const activeAgentId = props.context === "agent" ? props.agentId : null;
    const activeWorkspaceId =
      props.context === "workspace" || props.context === "agent" ? props.workspaceId : null;

    useEffect(() => {
      if (activeAgentId && activeWorkspaceId) {
        store.markActiveAgent(activeAgentId, activeWorkspaceId);
      } else if (activeWorkspaceId) {
        store.markActiveWorkspace(activeWorkspaceId);
      }
    }, [props.context, activeWorkspaceId, activeAgentId]);

    return <Icon name="FolderOpen" size={props.size} color={props.color} />;
  }

  const initialStrings = store.getStrings();
  const PreviewPanel = createPreviewPanel(store);
  const HtmlFilePanel = createHtmlFilePanel(store);
  const CsvFilePanel = createCsvFilePanel(store);
  const SettingsScreen = createSettingsScreen(store);

  const removeBridge = client.addComposerItem({
    id: "file-dock-bridge",
    Component: ComposerBridge,
  });

  const removeAttachmentSource = client.addAttachmentSource(localFileAttachmentSource);
  const removeQuoteAttachmentSource = client.addAttachmentSource({
    ...textQuoteAttachmentSource,
    title: initialStrings.quoteSourceTitle,
  });

  const removeWorkspacePanel = client.addWorkspacePanel({
    id: FILE_DOCK_PANEL_ID,
    title: initialStrings.panelTitle,
    icon: "PanelRight",
    locations: ["explorer", "workspace"],
    minWidth: 320,
    Component: PreviewPanel,
  });

  const removeHtmlFilePanel = client.addFilePanel({
    id: "html-preview",
    title: "HTML Preview",
    icon: "Code",
    files: { extensions: ["html", "htm", "xhtml"] },
    minWidth: 360,
    Component: HtmlFilePanel,
  });

  const removeCsvFilePanel = client.addFilePanel({
    id: "csv-table",
    title: "Table Preview",
    icon: "Table",
    files: { extensions: ["csv", "tsv"] },
    minWidth: 360,
    Component: CsvFilePanel,
  });

  const removeOpenDockAction = client.addAction({
    id: "open-file-dock",
    title: initialStrings.cmdOpenPanel,
    icon: "PanelRight",
    context: "workspace",
    run({ workspace, workspaceLayout }) {
      store.markActiveWorkspace(workspace.id);
      const loc = store.getSettings().panelLocation;
      const placement = loc === "explorer" ? ({ type: "explorer" } as const) : ({ type: "focused" } as const);
      workspaceLayout.open({ panelId: FILE_DOCK_PANEL_ID }, { placement });
      if (placement.type === "explorer" && !workspaceLayout.get().explorer.visible) {
        workspaceLayout.explorer.show();
      }
    },
  });

  const removeOpenDockKeybinding = client.addKeybinding({
    action: "open-file-dock",
    combo: "Mod+Shift+U",
  });

  const removeCommand = client.addCommandCenterItem({
    id: "open-file-dock",
    action: "open-file-dock",
    keywords: ["file", "preview", "dock", "finder", "explorer", "文件", "预览", "访达"],
  });

  const runRetitle = async (input: {
    workspaceId: string;
    agentId?: string;
    rawArgs?: string;
  }) => {
    const strings = store.getStrings();
    const parsed = input.rawArgs ? parseRetitleArgs(input.rawArgs) : {};
    store.pushToast(strings.tsToastRetitling, "info");
    try {
      const res = await client.rpc(retitleWorkspaceRpc, {
        workspaceId: input.workspaceId,
        ...(input.agentId ? { agentId: input.agentId } : {}),
        ...(parsed.preset ? { preset: parsed.preset } : {}),
        ...(parsed.detail ? { detail: parsed.detail } : {}),
        ...(parsed.hint ? { hint: parsed.hint } : {}),
      });
      store.pushToast(strings.tsToastRetitled(res.title), "success");
    } catch (err) {
      store.pushToast(
        strings.tsToastRetitleFailed(err instanceof Error ? err.message : String(err)),
        "error",
      );
    }
  };

  const removeRetitleSlash = client.addSlashCommand({
    name: "retitle",
    description: initialStrings.tsSlashDescription,
    argumentHint: initialStrings.tsSlashArgHint,
    context: "agent",
    async onSubmit({ workspace, agent, args }) {
      await runRetitle({ workspaceId: workspace.id, agentId: agent.id, rawArgs: args });
    },
  });

  const removeRetitleCmd = client.addCommandCenterItem({
    id: "retitle-workspace",
    title: initialStrings.tsCmdRetitle,
    icon: "Sparkles",
    keywords: ["retitle", "rename", "title", "中文", "重命名", "标题"],
    context: "workspace",
    async onSelect({ workspace }) {
      await runRetitle({ workspaceId: workspace.id });
    },
  });

  const removeTitleSettingsCmd = client.addCommandCenterItem({
    id: "open-title-style-settings",
    title: initialStrings.tsCmdOpenSettings,
    icon: "Languages",
    keywords: ["title", "style", "preset", "中文", "命名", "风格", "标题"],
    context: "global",
    onSelect({ openSettings }) {
      store.setSettingsTab("title-style");
      openSettings(FILE_DOCK_SETTINGS_ID);
    },
  });

  const removeSettingsScreen = client.addSettingsScreen({
    id: FILE_DOCK_SETTINGS_ID,
    title: initialStrings.pluginTitle,
    icon: "PanelRight",
    Component: SettingsScreen,
  });

  // Dynamic workspace header buttons (also reliably track the currently visible workspaceId)
  const headerButtons = new Map<string, PluginButtonRegistration>();
  let disposed = false;

  const syncHeaderButtons = () => {
    if (disposed) return;
    const show = store.getSettings().showHeaderButton;
    const strings = store.getStrings();
    const workspaces = store.getAllWorkspaces();
    const activeIds = new Set(show ? workspaces.map((w) => w.id) : []);

    for (const [wsId, reg] of headerButtons.entries()) {
      if (!activeIds.has(wsId)) {
        reg.remove();
        headerButtons.delete(wsId);
      }
    }

    if (!show) return;

    for (const ws of workspaces) {
      const existing = headerButtons.get(ws.id);
      if (existing) {
        existing.update({ title: strings.headerButtonTitle });
        continue;
      }
      const btnId = `file-dock-${sanitizeButtonId(ws.id) || "ws"}`;
      const reg = client.addHeaderButton({
        id: btnId,
        workspaceId: ws.id,
        button: {
          title: strings.headerButtonTitle,
          icon: HeaderDockIcon,
          behavior: {
            kind: "action",
            onPress() {
              store.openPanelSurface(ws.id);
            },
          },
        },
      });
      headerButtons.set(ws.id, reg);
    }
  };

  const buildWebConfig = (): FileDockWebConfig => {
    const s = store.getSettings();
    return {
      beautifyFileChips: s.beautifyFileChips,
      fileChipStyle: s.fileChipStyle,
      detectInlineCodePaths: s.detectInlineCodePaths,
      clickAction: s.clickAction,
      dropMode: s.dropMode,
      externalFinderDrop: s.externalFinderDrop,
      selectionQuoteToolbar: s.selectionQuoteToolbar,
      selectionTranslateEnabled: s.selectionTranslateEnabled,
      tableEnhancementsEnabled: s.tableEnhancementsEnabled,
      imageLightboxEnabled: s.imageLightboxEnabled,
      quoteMode: s.quoteMode,
      hideExplorerFilesTab: s.hideExplorerFilesTab,
      hideExplorerChangesTab: s.hideExplorerChangesTab,
      inlineCopyEnabled: s.inlineCopyEnabled,
      inlineCopyScope: s.inlineCopyScope,
      inlineCopyPreserveLocalPaths: s.inlineCopyPreserveLocalPaths,
      inlineCopyShowToast: s.inlineCopyShowToast,
      strings: store.getStrings(),
    };
  };

  const webBridge = installFileDockWebBridge(
    {
      onPreview(target, locationHint) {
        void store.openFilePreview(target.rawPath, {
          lineStart: target.lineStart,
          lineEnd: target.lineEnd,
          locationHint,
        });
      },
      onReveal(target, locationHint) {
        void store.revealInFinder(target.rawPath, { locationHint });
      },
      onOpenExternal(target, locationHint) {
        void store.openExternal(target.rawPath, { locationHint });
      },
      onAttachToComposer(target, modeOverride, locationHint) {
        void store.addFileToComposer(target.rawPath, {
          modeOverride,
          lineStart: target.lineStart,
          lineEnd: target.lineEnd,
          locationHint,
        });
      },
      onCopyPath(target, mode, locationHint) {
        void store.copyPath(target.rawPath, mode, { locationHint });
      },
      onCopyInlineCode(text) {
        void store.copyInlineCode(text);
      },
      onQuoteSelection(text, fromPreviewPanel, locationHint) {
        void store.quoteSelectionToComposer(text, { fromPreviewPanel, locationHint });
      },
      onCopySelection(text) {
        void store.copySelectedText(text);
      },
      onTranslateSelection(text, targetLang) {
        return store.translateSelection(text, targetLang);
      },
      onNotify(message, variant) {
        store.pushToast(message, variant);
      },
      resolveQuoteFilePath(href, cardText) {
        return store.findRegisteredQuoteFilePath(href, cardText);
      },
      onEnsureDockInExplorer(workspaceId, locationHint) {
        try {
          return store.openPanelSurface(workspaceId, locationHint, "explorer");
        } catch {
          return false;
        }
      },
    },
    buildWebConfig(),
  );
  const unsubSessionChange = store.onActiveSessionChange(() => {
    webBridge.closeImageLightbox();
  });

  let lastSettings = store.getSettings();
  const unsubStore = store.subscribe(() => {
    if (disposed) return;
    const nextSettings = store.getSettings();
    if (nextSettings === lastSettings) return;
    lastSettings = nextSettings;
    webBridge.updateConfig(buildWebConfig());
    syncHeaderButtons();
  });

  const unsubWorkspaces = store.subscribeWorkspaces(() => {
    if (!disposed) syncHeaderButtons();
  });

  void store.start().then(() => {
    if (!disposed) {
      syncHeaderButtons();
      webBridge.syncExplorer();
    }
  });

  return () => {
    disposed = true;
    unsubSessionChange();
    unsubStore();
    unsubWorkspaces();
    webBridge.dispose();
    for (const reg of headerButtons.values()) {
      reg.remove();
    }
    headerButtons.clear();
    store.dispose();
    removeBridge();
    removeAttachmentSource();
    removeQuoteAttachmentSource();
    removeWorkspacePanel();
    removeHtmlFilePanel();
    removeCsvFilePanel();
    removeCommand();
    removeOpenDockKeybinding();
    removeOpenDockAction();
    removeRetitleSlash();
    removeRetitleCmd();
    removeTitleSettingsCmd();
    removeSettingsScreen();
  };
}
