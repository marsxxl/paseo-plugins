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
import { SearchService } from "./server/search-service";

export default function contribute(server: PluginServerContext) {
  const settingsHandle = server.registerSettings(chatNavigatorSettings);
  const bookmarksService = new BookmarksService();
  const searchService = new SearchService();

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
    await settingsReady;
    return searchService.search(input, paseo, currentSettings);
  });

  return () => {
    unsubSettings();
    searchService.dispose();
  };
}
