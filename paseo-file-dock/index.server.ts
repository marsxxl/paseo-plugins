import type { PluginHandlerContext, PluginServerContext } from "@getpaseo/plugin/server";
import {
  createQuotePreviewRpc,
  DEFAULT_FILE_DOCK_SETTINGS,
  fileDockSettings,
  inspectAndReadFileRpc,
  listInstalledEditorsRpc,
  listTitleModelsRpc,
  openExternalRpc,
  resolvePathRpc,
  retitleWorkspaceRpc,
  revealInFileManagerRpc,
  searchAttachmentsRpc,
  searchQuotesRpc,
  titleStyleSettings,
  translateSelectionRpc,
  translateSelectionStreamSub,
  translationSecretRpc,
  type FileDockSettingsValues,
} from "./shared/contracts";
import { FileService } from "./server/file-service";
import { LocalPreviewServer } from "./server/preview-server";
import {
  clearTranslationApiKey,
  hasTranslationApiKey,
  resetTranslatorState,
  saveTranslationApiKey,
  translateSelectionStream,
  translateSelectionText,
} from "./server/selection-translator";
import {
  activateTitleNamer,
  listSafeTitleModelGroups,
  nameWorkspace,
  pruneArchivedWorkspace,
  resetTitleNamerState,
  retitleWorkspace,
} from "./server/title-namer";

export default function contribute(server: PluginServerContext) {
  activateTitleNamer();
  const dockSettingsStore = server.registerSettings(fileDockSettings);
  const titleSettingsStore = server.registerSettings(titleStyleSettings);

  let projectRootsCache: { expiresAt: number; roots: readonly string[] } | null = null;
  const readDockSettings = async (): Promise<FileDockSettingsValues> => {
    try {
      const state = await dockSettingsStore.read();
      if (state.status === "ready") return state.values;
    } catch {
      // Fallback to defaults.
    }
    return DEFAULT_FILE_DOCK_SETTINGS;
  };

  type PaseoApi = PluginHandlerContext["paseo"];

  const getRegisteredProjectRoots = async (
    paseo: PaseoApi | undefined,
  ): Promise<readonly string[]> => {
    const now = Date.now();
    if (projectRootsCache && projectRootsCache.expiresAt > now) {
      return projectRootsCache.roots;
    }
    if (!paseo) return [];
    const rootSet = new Set<string>();
    const [projectsResult, workspacesResult] = await Promise.allSettled([
      paseo.projects?.list ? paseo.projects.list() : Promise.resolve(null),
      paseo.workspaces?.list ? paseo.workspaces.list({ page: { limit: 100 } }) : Promise.resolve(null),
    ]);
    if (projectsResult.status === "fulfilled" && projectsResult.value?.projects) {
      for (const project of projectsResult.value.projects) {
        const root = project.projectRootPath?.trim() ?? "";
        if (root) rootSet.add(root);
      }
    }
    if (workspacesResult.status === "fulfilled" && workspacesResult.value?.entries) {
      for (const ws of workspacesResult.value.entries) {
        const wsRecord = ws as {
          workspaceDirectory?: string | null;
          archivingAt?: string | null;
          archivedAt?: string | null;
        };
        if (wsRecord.archivingAt || wsRecord.archivedAt) continue;
        const dir = wsRecord.workspaceDirectory?.trim() ?? "";
        if (dir) rootSet.add(dir);
      }
    }
    const roots = Array.from(rootSet);
    projectRootsCache = { expiresAt: now + 10_000, roots };
    return roots;
  };

  let latestPaseoRef: PaseoApi | undefined;
  const previewServer = new LocalPreviewServer();
  const fileService = new FileService(previewServer, {
    getProjectRoots: () => getRegisteredProjectRoots(latestPaseoRef),
  });

  server.handle(resolvePathRpc, async (input, { paseo }) => {
    latestPaseoRef = paseo;
    return await fileService.resolvePath(input);
  });

  server.handle(inspectAndReadFileRpc, async (input, { paseo }) => {
    latestPaseoRef = paseo;
    return await fileService.inspectAndRead(input);
  });

  server.handle(revealInFileManagerRpc, async (input, { paseo }) => {
    latestPaseoRef = paseo;
    return await fileService.revealInFileManager(input);
  });

  server.handle(openExternalRpc, async (input, { paseo }) => {
    latestPaseoRef = paseo;
    const settings = await readDockSettings();
    return await fileService.openExternal({
      ...input,
      editorApp: input.editorApp ?? settings.preferredEditor,
    });
  });

  server.handle(listInstalledEditorsRpc, async (input) => {
    return { editors: fileService.listInstalledEditors(input.forceRefresh === true) };
  });

  server.handle(translationSecretRpc, async (input) => {
    if (input.action === "set") {
      const hasKey = await saveTranslationApiKey(input.apiKey ?? "");
      return { hasKey };
    }
    if (input.action === "clear") {
      const hasKey = await clearTranslationApiKey();
      return { hasKey };
    }
    return { hasKey: await hasTranslationApiKey() };
  });

  server.handle(translateSelectionRpc, async (input) => {
    const settings = await readDockSettings();
    return await translateSelectionText(input, {
      mode: settings.translationMode,
      endpoint: settings.translationEndpoint,
      model: settings.translationModel,
    });
  });

  server.handle(translateSelectionStreamSub, async (input, { push, signal }) => {
    const settings = await readDockSettings();
    let pushChain = Promise.resolve();
    await translateSelectionStream(
      input,
      {
        mode: settings.translationMode,
        endpoint: settings.translationEndpoint,
        model: settings.translationModel,
      },
      (event) => {
        const payload =
          event.kind === "delta"
            ? ({
                kind: "delta" as const,
                translated: event.translated,
                sourceLang: event.sourceLang,
                targetLang: event.targetLang,
                ...(event.provider ? { provider: event.provider } : {}),
              })
            : ({
                kind: "done" as const,
                ok: event.ok ?? false,
                translated: event.translated,
                sourceLang: event.sourceLang,
                targetLang: event.targetLang,
                ...(event.provider ? { provider: event.provider } : {}),
                ...(event.truncated ? { truncated: event.truncated } : {}),
                ...(event.error ? { error: event.error } : {}),
              });
        pushChain = pushChain.then(() => push(payload)).catch(() => undefined);
      },
      signal,
    );
    await pushChain;
  });

  server.handle(listTitleModelsRpc, async (_input, { paseo }) => {
    return await listSafeTitleModelGroups(paseo);
  });

  server.handle(searchAttachmentsRpc, async (input) => {
    return await fileService.searchAttachments(input.query);
  });

  server.handle(createQuotePreviewRpc, async (input) => {
    const record = await previewServer.registerQuotePreview(input);
    return {
      quoteId: record.quoteId,
      previewUrl: record.previewUrl,
      filePath: record.filePath,
    };
  });

  server.handle(searchQuotesRpc, async ({ query }) => {
    const items = previewServer.listRecentQuotes(query).map((q) => ({
      id: `pfd-quote:${q.quoteId}`,
      identifier: q.sourceLabel
        ? `${q.sourceLabel} · ${q.lineCount}${q.locale === "zh" ? "行" : "L"}`
        : `${q.lineCount}${q.locale === "zh" ? "行" : "L"} · ${q.charCount}${q.locale === "zh" ? "字" : "c"}`,
      title: q.title,
      subtitle: q.subtitle,
      url: q.previewUrl,
      text: q.sourceLabel
        ? `Quoted excerpt from ${q.sourceLabel}:\n${q.text}`
        : `Quoted excerpt from conversation:\n${q.text}`,
      resourceType: "quote",
    }));
    return { items };
  });

  const removeCreatedHook = server.addHook("agent.create.after", async ({ agent }, { paseo }) => {
    void nameWorkspace(paseo, titleSettingsStore, agent, Date.now());
  });

  const removeArchivedHook = server.addHook("workspace.archive.after", async ({ workspace }) => {
    if (workspace?.id) {
      pruneArchivedWorkspace(workspace.id);
    }
    projectRootsCache = null;
  });

  server.handle(retitleWorkspaceRpc, async (input, { paseo }) => {
    return await retitleWorkspace(paseo, titleSettingsStore, input);
  });

  return async () => {
    removeCreatedHook();
    removeArchivedHook();
    resetTitleNamerState();
    resetTranslatorState();
    fileService.dispose();
    projectRootsCache = null;
    await previewServer.dispose();
  };
}
