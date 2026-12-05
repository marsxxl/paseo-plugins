import type { PluginServerContext } from "@getpaseo/plugin/server";
import {
  createQuotePreviewRpc,
  fileDockSettings,
  inspectAndReadFileRpc,
  openExternalRpc,
  resolvePathRpc,
  retitleWorkspaceRpc,
  revealInFileManagerRpc,
  searchAttachmentsRpc,
  searchQuotesRpc,
  titleStyleSettings,
  translateSelectionRpc,
} from "./shared/contracts";
import { FileService } from "./server/file-service";
import { LocalPreviewServer } from "./server/preview-server";
import { resetTranslatorState, translateSelectionText } from "./server/selection-translator";
import {
  activateTitleNamer,
  nameWorkspace,
  resetTitleNamerState,
  retitleWorkspace,
} from "./server/title-namer";

export default function contribute(server: PluginServerContext) {
  activateTitleNamer();
  server.registerSettings(fileDockSettings);
  const titleSettingsStore = server.registerSettings(titleStyleSettings);

  const previewServer = new LocalPreviewServer();
  const fileService = new FileService(previewServer);

  server.handle(resolvePathRpc, async (input) => {
    return await fileService.resolvePath(input);
  });

  server.handle(inspectAndReadFileRpc, async (input) => {
    return await fileService.inspectAndRead(input);
  });

  server.handle(revealInFileManagerRpc, async (input) => {
    return await fileService.revealInFileManager(input);
  });

  server.handle(openExternalRpc, async (input) => {
    return await fileService.openExternal(input);
  });

  server.handle(translateSelectionRpc, async (input) => {
    return await translateSelectionText(input);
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

  server.handle(retitleWorkspaceRpc, async (input, { paseo }) => {
    return await retitleWorkspace(paseo, titleSettingsStore, input);
  });

  return async () => {
    removeCreatedHook();
    resetTitleNamerState();
    resetTranslatorState();
    await previewServer.dispose();
  };
}
