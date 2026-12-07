import type { PluginServerContext } from "@getpaseo/plugin/server";
import {
  chatNavigatorSettings,
  DEFAULT_CHAT_NAVIGATOR_SETTINGS,
  deleteBookmarkRpc,
  listBookmarksRpc,
  searchHistoryRpc,
  updateBookmarkRpc,
  upsertBookmarkRpc,
  type ChatNavigatorSettingsValues,
} from "./shared/contracts";
import { BookmarksService } from "./server/bookmarks-service";
import type { SearchService } from "./server/search-service";

export default function contribute(server: PluginServerContext) {
  const settingsHandle = server.registerSettings(chatNavigatorSettings);
  const bookmarksService = new BookmarksService();
  let searchService: SearchService | null = null;
  let searchServiceLoading: Promise<SearchService> | null = null;
  let disposed = false;

  const getSearchService = async (): Promise<SearchService> => {
    if (disposed) {
      throw new Error("Plugin disposed");
    }
    if (searchService) return searchService;
    if (!searchServiceLoading) {
      searchServiceLoading = import("./server/search-service")
        .then(({ SearchService: SearchServiceCtor }) => {
          const instance = new SearchServiceCtor();
          if (disposed) {
            instance.dispose();
            throw new Error("Plugin disposed");
          }
          searchService = instance;
          return instance;
        })
        .catch((err) => {
          searchServiceLoading = null;
          throw err;
        });
    }
    return searchServiceLoading;
  };

  let currentSettings: ChatNavigatorSettingsValues = DEFAULT_CHAT_NAVIGATOR_SETTINGS;
  let hasLiveSettingsUpdate = false;

  const settingsReady = settingsHandle
    .read()
    .then((state) => {
      if (!hasLiveSettingsUpdate && state.status === "ready") {
        currentSettings = state.values;
      }
    })
    .catch(() => {
      // Keep default settings if unreadable.
    });

  const unsubSettings = settingsHandle.subscribe((state) => {
    if (state.status === "ready") {
      hasLiveSettingsUpdate = true;
      currentSettings = state.values;
    }
  });

  server.handle(listBookmarksRpc, async (input) => bookmarksService.list(input));
  server.handle(upsertBookmarkRpc, async (input) => bookmarksService.upsert(input));
  server.handle(updateBookmarkRpc, async (input) => bookmarksService.update(input));
  server.handle(deleteBookmarkRpc, async (input) => bookmarksService.delete(input));

  server.handle(searchHistoryRpc, async (input, { paseo }) => {
    const [, svc] = await Promise.all([settingsReady, getSearchService()]);
    return svc.search(input, paseo, currentSettings);
  });

  return () => {
    disposed = true;
    unsubSettings();
    searchService?.dispose();
    searchService = null;
    searchServiceLoading = null;
  };
}
