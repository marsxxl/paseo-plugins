import type { PluginTheme } from "@getpaseo/plugin";
import {
  openExternalUrl,
  type PluginScreenProps,
  type PluginSidebarItemProps,
  useRpc,
} from "@getpaseo/plugin/client";
import {
  copyText,
  Icon,
  ScrollView,
  SidebarRow,
  TextInput,
  useToast,
} from "@getpaseo/plugin/client/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Platform, Pressable, Text, View, type ViewProps } from "react-native";
import {
  deleteBookmarkRpc,
  GLOBAL_SEARCH_SCREEN_ID,
  listBookmarksRpc,
  searchHistoryRpc,
  upsertBookmarkRpc,
  type BookmarkItem,
  type ChatProviderFilter,
  type ChatRoleFilter,
  type SearchHit,
} from "../shared/contracts";
import { formatShortTimestamp, type NavigatorCopy } from "./i18n";
import {
  FluidSegmentedControl,
  getOpticalCardStyle,
  getOpticalWellStyle,
  isDarkHostTheme,
  VendorMicroBadge,
  webStyle,
} from "./optical-ui";
import {
  type ChatNavigatorStore,
  useCenterToast,
} from "./store";
import { buildTurnAnchorKey, normalizeAnchorText } from "./timeline-turns";
import { ensureNavigatorMotionStyles } from "./web";

function buildHitBookmarkMeta(hit: SearchHit): {
  agentId: string;
  promptText: string;
  replySnippet: string;
  turnTimestamp?: string;
  anchorKey: string;
} {
  const promptText =
    hit.role === "user" ? hit.fullExcerpt : hit.promptContext || hit.sessionTitle;
  const replySnippet = hit.role === "assistant" ? hit.fullExcerpt : "";
  const turnTimestamp = hit.role === "user" ? hit.timestamp : undefined;
  const anchorKey = buildTurnAnchorKey({
    timestamp: turnTimestamp,
    promptText,
  });
  const agentId = hit.paseoAgentId ?? `external:${hit.provider}:${hit.sessionId}`;
  return { agentId, promptText, replySnippet, turnTimestamp, anchorKey };
}

const WEB_TS_IGNORE_PROPS = (
  Platform.OS === "web" ? { dataSet: { tsIgnore: "1" } } : {}
) as Partial<ViewProps>;

function providerAccent(provider: string, theme: PluginTheme): string {
  switch (provider.trim().toLowerCase()) {
    case "claude":
      return theme.colors.statusWarning;
    case "codex":
      return theme.colors.statusSuccess;
    case "antigravity":
      return theme.colors.accent;
    default:
      return theme.colors.foreground;
  }
}

const HighlightedSnippet = memo(function HighlightedSnippet({
  snippet,
  matchStart,
  matchLength,
  theme,
}: {
  snippet: string;
  matchStart: number;
  matchLength: number;
  theme: PluginTheme;
}) {
  if (matchLength <= 0 || matchStart < 0 || matchStart >= snippet.length) {
    return (
      <Text style={{ fontSize: 13, lineHeight: 19, color: theme.colors.foreground }}>
        {snippet}
      </Text>
    );
  }
  const before = snippet.slice(0, matchStart);
  const match = snippet.slice(matchStart, matchStart + matchLength);
  const after = snippet.slice(matchStart + matchLength);
  const dark = isDarkHostTheme(theme);

  return (
    <Text style={{ fontSize: 13, lineHeight: 19, color: theme.colors.foreground }}>
      {before}
      <Text
        style={{
          fontWeight: "700",
          color: dark ? "#FDE68A" : "#713F12",
          backgroundColor: dark
            ? "rgba(251, 191, 36, 0.24)"
            : "rgba(250, 204, 21, 0.36)",
          borderRadius: 3,
        }}
      >
        {match}
      </Text>
      {after}
    </Text>
  );
});

const HitCopyButton = memo(function HitCopyButton({
  hit,
  theme,
  label,
  onCopy,
}: {
  hit: SearchHit;
  theme: PluginTheme;
  label: string;
  onCopy: (hit: SearchHit) => void;
}) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, []);

  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => {
        onCopy(hit);
        setCopied(true);
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => {
          timerRef.current = null;
          setCopied(false);
        }, 1250);
      }}
      style={[
        {
          position: "relative",
          flexDirection: "row",
          alignItems: "center",
          gap: 4,
          paddingHorizontal: 9,
          paddingVertical: 5,
          borderRadius: 7,
          borderWidth: 1,
          borderColor: copied ? theme.colors.statusSuccess : theme.colors.border,
          backgroundColor: theme.colors.surface2,
        },
        webStyle({ cursor: "pointer", transition: "border-color 150ms ease, transform 110ms ease" }),
      ]}
    >
      {Platform.OS === "web" && copied ? (
        <View
          pointerEvents="none"
          {...({ dataSet: { pcnCopyRing: "1" } } as Partial<ViewProps>)}
          style={{
            position: "absolute",
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            borderRadius: 7,
            borderWidth: 1.5,
            borderColor: theme.colors.statusSuccess,
          }}
        />
      ) : null}
      <View
        {...(Platform.OS === "web" && copied
          ? ({ dataSet: { pcnCopyCheck: "1" } } as Partial<ViewProps>)
          : {})}
      >
        <Icon
          name={copied ? "Check" : "Copy"}
          size={12}
          color={copied ? theme.colors.statusSuccess : theme.colors.foreground}
        />
      </View>
      <Text
        style={{
          fontSize: 12,
          color: copied ? theme.colors.statusSuccess : theme.colors.foreground,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
});

const SearchHitRow = memo(function SearchHitRow({
  hit,
  hostId,
  isExpanded,
  isBookmarked,
  canOpenAgent,
  theme,
  copy,
  onToggleExpand,
  onCopy,
  onBookmark,
  onOpenAgent,
}: {
  hit: SearchHit;
  hostId?: string;
  isExpanded: boolean;
  isBookmarked: boolean;
  canOpenAgent: boolean;
  theme: PluginTheme;
  copy: NavigatorCopy;
  onToggleExpand: (id: string) => void;
  onCopy: (hit: SearchHit) => void;
  onBookmark: (hit: SearchHit) => void;
  onOpenAgent: (agentId: string) => void;
}) {
  const pColor = providerAccent(hit.provider, theme);

  return (
    <View
      style={[
        getOpticalCardStyle(theme, { radius: 12 }),
        {
          padding: 12,
          gap: 8,
        },
      ]}
    >
      {/* Header Metadata Row */}
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 6,
            flex: 1,
          }}
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 5,
            }}
          >
            <VendorMicroBadge provider={hit.provider} hostId={hostId} theme={theme} />
            <Text style={{ fontSize: 11, fontWeight: "600", color: pColor }}>
              {copy.providerLabel(hit.provider)}
            </Text>
          </View>

          <View
            style={{
              paddingHorizontal: 6,
              paddingVertical: 2,
              borderRadius: 6,
              backgroundColor: theme.colors.surface2,
            }}
          >
            <Text
              style={{
                fontSize: 10,
                fontWeight: "600",
                color: theme.colors.foregroundMuted,
              }}
            >
              {hit.role === "user" ? copy.roleUser : copy.roleAssistant}
            </Text>
          </View>

          <Text
            numberOfLines={1}
            style={{
              fontSize: 12,
              fontWeight: "600",
              color: theme.colors.foreground,
              flexShrink: 1,
            }}
          >
            {hit.workspaceName} · {hit.sessionTitle}
          </Text>

          <Text style={{ fontSize: 11, color: theme.colors.foregroundMuted }}>
            {copy.turnLabel(hit.turnIndex)}
          </Text>
        </View>

        <Text style={{ fontSize: 11, color: theme.colors.foregroundMuted }}>
          {formatShortTimestamp(hit.timestamp)}
        </Text>
      </View>

      {/* Highlighted Context Snippet */}
      <View
        style={[
          {
            padding: 10,
            borderRadius: 9,
            backgroundColor: theme.colors.surface0,
            borderWidth: 1,
            borderColor: theme.colors.border,
          },
          getOpticalWellStyle(theme),
        ]}
      >
        {isExpanded ? (
          <Text
            selectable
            style={{
              fontSize: 13,
              lineHeight: 19,
              color: theme.colors.foreground,
            }}
          >
            {hit.fullExcerpt}
          </Text>
        ) : (
          <HighlightedSnippet
            snippet={hit.snippet}
            matchStart={hit.matchStart}
            matchLength={hit.matchLength}
            theme={theme}
          />
        )}
      </View>

      {/* Action Buttons Row */}
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        {hit.fullExcerpt.length > hit.snippet.length ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => onToggleExpand(hit.id)}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
              paddingVertical: 4,
            }}
          >
            <Icon
              name={isExpanded ? "ChevronDown" : "ChevronRight"}
              size={13}
              color={theme.colors.foregroundMuted}
            />
            <Text style={{ fontSize: 12, color: theme.colors.foregroundMuted }}>
              {isExpanded ? copy.collapseExcerpt : copy.expandExcerpt}
            </Text>
          </Pressable>
        ) : (
          <View />
        )}

        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <HitCopyButton hit={hit} theme={theme} label={copy.copyHitButton} onCopy={onCopy} />

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={isBookmarked ? copy.unstarTurn : copy.bookmarkHitButton}
            onPress={() => onBookmark(hit)}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
              paddingHorizontal: 9,
              paddingVertical: 5,
              borderRadius: 7,
              borderWidth: 1,
              borderColor: isBookmarked ? theme.colors.statusWarning : theme.colors.border,
              backgroundColor: theme.colors.surface2,
            }}
          >
            <Icon
              name="Star"
              size={12}
              color={isBookmarked ? theme.colors.statusWarning : theme.colors.foreground}
            />
            <Text
              style={{
                fontSize: 12,
                color: isBookmarked ? theme.colors.statusWarning : theme.colors.foreground,
              }}
            >
              {isBookmarked ? copy.unstarTurn : copy.bookmarkHitButton}
            </Text>
          </Pressable>

          {canOpenAgent && hit.paseoAgentId ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => onOpenAgent(hit.paseoAgentId!)}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 4,
                paddingHorizontal: 10,
                paddingVertical: 5,
                borderRadius: 7,
                backgroundColor: theme.colors.accent,
              }}
            >
              <Icon
                name="ExternalLink"
                size={12}
                color={theme.colors.accentForeground}
              />
              <Text
                style={{
                  fontSize: 12,
                  fontWeight: "600",
                  color: theme.colors.accentForeground,
                }}
              >
                {copy.openAgentButton}
              </Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    </View>
  );
});

export function createGlobalSearchSidebarItem(store: ChatNavigatorStore) {
  return function GlobalSearchSidebarItem({
    currentScreen,
    openScreen,
    theme,
  }: PluginSidebarItemProps) {
    const toast = useToast();
    const subscribeSettings = useCallback(
      (onChange: () => void) => store.subscribeSettings(onChange),
      [],
    );
    const getSettings = useCallback(() => store.getSettings(), []);
    useSyncExternalStore(subscribeSettings, getSettings);
    const copy = store.getCopy();

    useEffect(() => {
      store.registerTheme(theme);
    }, [theme]);

    useEffect(() => store.registerToast(toast), [toast]);

    return (
      <SidebarRow
        icon="TextSearch"
        label={copy.sidebarSearchTitle}
        active={currentScreen?.screenId === GLOBAL_SEARCH_SCREEN_ID}
        onPress={() => openScreen({ screenId: GLOBAL_SEARCH_SCREEN_ID })}
      />
    );
  };
}

export function createGlobalSearchScreen(store: ChatNavigatorStore) {
  return function GlobalSearchScreen({
    host,
    theme,
    layout,
    params,
    navigation,
  }: PluginScreenProps) {
    const toast = useCenterToast(theme);
    const queryClient = useQueryClient();
    const runSearch = useRpc(searchHistoryRpc);
    const listBookmarks = useRpc(listBookmarksRpc);
    const upsertBookmark = useRpc(upsertBookmarkRpc);
    const deleteBookmark = useRpc(deleteBookmarkRpc);

    useEffect(() => {
      store.registerTheme(theme);
    }, [theme]);

    useEffect(() => store.registerToast(toast), [toast]);

    useEffect(
      () =>
        store.subscribeBookmarks(() => {
          void queryClient.invalidateQueries({ queryKey: ["chat-navigator-bookmarks"] });
        }),
      [queryClient],
    );

    const subscribeSettings = useCallback(
      (onChange: () => void) => store.subscribeSettings(onChange),
      [],
    );
    const getSettings = useCallback(() => store.getSettings(), []);
    const settings = useSyncExternalStore(subscribeSettings, getSettings);
    const copy = store.getCopy();

    const initialQ = typeof params.q === "string" ? params.q : "";
    const [inputText, setInputText] = useState(initialQ);
    const [debouncedQuery, setDebouncedQuery] = useState(initialQ.trim());
    const [isRegex, setIsRegex] = useState(false);
    const [provider, setProvider] = useState<ChatProviderFilter>("all");
    const [role, setRole] = useState<ChatRoleFilter>("all");
    const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

    useEffect(() => {
      setExpandedIds({});
    }, [debouncedQuery]);

    const allBookmarksQueryKey = useMemo(() => ["chat-navigator-bookmarks", "all"] as const, []);
    const allBookmarksQuery = useQuery({
      queryKey: allBookmarksQueryKey,
      queryFn: () => listBookmarks({}),
      staleTime: 10_000,
    });

    useEffect(() => {
      if (typeof params.q === "string" && params.q.trim()) {
        setInputText(params.q);
        setDebouncedQuery(params.q.trim());
      }
    }, [params.q]);

    useEffect(() => {
      const trimmed = inputText.trim();
      const timer = setTimeout(() => {
        setDebouncedQuery(trimmed);
      }, 280);
      return () => clearTimeout(timer);
    }, [inputText]);

    const searchQuery = useQuery({
      queryKey: [
        "chat-navigator-global-search",
        debouncedQuery,
        isRegex,
        provider,
        role,
        settings.maxSearchResults,
        settings.searchSourcePaseo,
        settings.searchSourceClaude,
        settings.searchSourceCodex,
        settings.searchSourceAntigravity,
      ],
      enabled: debouncedQuery.length > 0,
      staleTime: 15_000,
      queryFn: () =>
        runSearch({
          query: debouncedQuery,
          isRegex,
          provider,
          role,
          limit: settings.maxSearchResults,
        }),
    });

    useEffect(() => {
      if (Platform.OS === "web") ensureNavigatorMotionStyles();
    }, []);

    const bookmarkByHitId = useMemo(() => {
      const map = new Map<string, BookmarkItem>();
      const hits = searchQuery.data?.hits;
      const bookmarks = allBookmarksQuery.data?.bookmarks;
      if (!hits || hits.length === 0 || !bookmarks || bookmarks.length === 0) {
        return map;
      }
      const byAgentAnchor = new Map<string, BookmarkItem>();
      const byAgent = new Map<string, BookmarkItem[]>();
      for (const bm of bookmarks) {
        if (bm.anchorKey) {
          byAgentAnchor.set(`${bm.agentId}::${bm.anchorKey}`, bm);
          if (bm.paseoAgentId && bm.paseoAgentId !== bm.agentId) {
            byAgentAnchor.set(`${bm.paseoAgentId}::${bm.anchorKey}`, bm);
          }
        }
        const list = byAgent.get(bm.agentId);
        if (list) {
          list.push(bm);
        } else {
          byAgent.set(bm.agentId, [bm]);
        }
        if (bm.paseoAgentId && bm.paseoAgentId !== bm.agentId) {
          const pList = byAgent.get(bm.paseoAgentId);
          if (pList) {
            pList.push(bm);
          } else {
            byAgent.set(bm.paseoAgentId, [bm]);
          }
        }
      }
      for (const hit of hits) {
        const meta = buildHitBookmarkMeta(hit);
        let found = byAgentAnchor.get(`${meta.agentId}::${meta.anchorKey}`);
        if (!found) {
          const candidates = byAgent.get(meta.agentId);
          if (candidates) {
            const normPrompt = normalizeAnchorText(meta.promptText);
            found = candidates.find(
              (bm) =>
                (bm.turnIndex === hit.turnIndex &&
                  normPrompt.length > 0 &&
                  normalizeAnchorText(bm.promptText) === normPrompt) ||
                (meta.turnTimestamp &&
                  bm.turnTimestamp === meta.turnTimestamp &&
                  normPrompt.length > 0 &&
                  normalizeAnchorText(bm.promptText) === normPrompt),
            );
          }
        }
        if (found) {
          map.set(hit.id, found);
        }
      }
      return map;
    }, [searchQuery.data?.hits, allBookmarksQuery.data?.bookmarks]);

    const bookmarkByHitIdRef = useRef(bookmarkByHitId);
    bookmarkByHitIdRef.current = bookmarkByHitId;

    const bookmarkMutation = useMutation({
      mutationFn: async (hit: SearchHit) => {
        const existing = bookmarkByHitIdRef.current.get(hit.id);
        if (existing) {
          await deleteBookmark({ id: existing.id });
          return { removed: true as const, removedId: existing.id };
        }
        const meta = buildHitBookmarkMeta(hit);
        const res = await upsertBookmark({
          agentId: meta.agentId,
          ...(hit.paseoAgentId ? { paseoAgentId: hit.paseoAgentId } : {}),
          workspaceId: hit.paseoWorkspaceId ?? "",
          workspaceName: hit.workspaceName || copy.providerLabel(hit.provider),
          turnIndex: hit.turnIndex,
          anchorKey: meta.anchorKey,
          ...(meta.turnTimestamp ? { turnTimestamp: meta.turnTimestamp } : {}),
          promptText: meta.promptText,
          replySnippet: meta.replySnippet,
          tags: [hit.provider],
          provider: hit.provider,
        });
        return { removed: false as const, bookmark: res.bookmark };
      },
      onSuccess(res) {
        queryClient.setQueryData<{ bookmarks: BookmarkItem[] }>(allBookmarksQueryKey, (prev) => {
          const list = prev?.bookmarks ?? [];
          if (res.removed) {
            return { bookmarks: list.filter((b) => b.id !== res.removedId) };
          }
          const filtered = list.filter((b) => b.id !== res.bookmark.id);
          return { bookmarks: [res.bookmark, ...filtered] };
        });
        store.notifyBookmarksChanged();
        void queryClient.invalidateQueries({ queryKey: ["chat-navigator-bookmarks"] });
        toast.show(res.removed ? copy.toastBookmarkRemoved : copy.toastBookmarked, {
          variant: "success",
          durationMs: 2000,
        });
      },
      onError() {
        toast.error(copy.toastBookmarkFailed);
      },
    });

    const bookmarkMutateRef = useRef(bookmarkMutation.mutate);
    bookmarkMutateRef.current = bookmarkMutation.mutate;

    const handleBookmarkHit = useCallback((hit: SearchHit) => {
      bookmarkMutateRef.current(hit);
    }, []);

    const providerOptions: readonly { id: ChatProviderFilter; label: string }[] = useMemo(
      () => [
        { id: "all", label: copy.providerAll },
        { id: "paseo", label: copy.providerLabel("paseo") },
        { id: "claude", label: copy.providerLabel("claude") },
        { id: "codex", label: copy.providerLabel("codex") },
        { id: "antigravity", label: copy.providerLabel("antigravity") },
      ],
      [copy],
    );

    const roleOptions: readonly { id: ChatRoleFilter; label: string }[] = useMemo(
      () => [
        { id: "all", label: copy.roleAll },
        { id: "user", label: copy.roleUser },
        { id: "assistant", label: copy.roleAssistant },
      ],
      [copy],
    );

    const handleCopyHit = useCallback(
      (hit: SearchHit) => {
        void copyText(hit.fullExcerpt || hit.snippet)
          .then(() => {
            toast.show(copy.toastCopied, { variant: "success", durationMs: 1800 });
          })
          .catch(() => {
            toast.error(copy.toastCopyFailed);
          });
      },
      [copy, toast],
    );

    const toggleExpand = useCallback((id: string) => {
      setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
    }, []);

    const hostId = host?.id;
    const handleOpenAgent = useCallback(
      (agentId: string) => {
        if (navigation?.openAgent) {
          navigation.openAgent({
            agentId,
            ...(navigation.supportsFocusHost ? { focusHost: true } : {}),
          });
        } else if (typeof openExternalUrl === "function" && hostId) {
          void openExternalUrl(
            `paseo://h/${encodeURIComponent(hostId)}/agent/${encodeURIComponent(agentId)}`,
          ).catch(() => {
            // Host declined deep link.
          });
        }
      },
      [hostId, navigation],
    );

    const hasOpenAgent = Boolean(
      navigation?.openAgent || (typeof openExternalUrl === "function" && hostId),
    );

    const handleSubmitSearch = () => {
      const nextQuery = inputText.trim();
      if (!nextQuery) {
        setDebouncedQuery("");
        return;
      }
      if (nextQuery !== debouncedQuery) {
        setDebouncedQuery(nextQuery);
      } else {
        void searchQuery.refetch();
      }
    };

    const data = searchQuery.data;
    const pad = layout.compact ? 14 : 24;

    return (
      <View {...WEB_TS_IGNORE_PROPS} style={{ flex: 1, backgroundColor: theme.colors.surface0 }}>
        {/* Sticky Search Header */}
        <View
          style={{
            paddingHorizontal: pad,
            paddingTop: layout.compact ? 12 : 18,
            paddingBottom: 12,
            borderBottomWidth: 1,
            borderBottomColor: theme.colors.border,
            backgroundColor: theme.colors.surface0,
            gap: 10,
          }}
        >
          {/* Search Input Row */}
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
            }}
          >
            <View
              style={[
                getOpticalCardStyle(theme, { radius: 11 }),
                {
                  flex: 1,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 8,
                  paddingHorizontal: 12,
                  height: 40,
                },
              ]}
            >
              <Icon name="Search" size={16} color={theme.colors.foregroundMuted} />
              <TextInput
                value={inputText}
                onChangeText={setInputText}
                onSubmitEditing={handleSubmitSearch}
                placeholder={copy.searchPlaceholder}
                placeholderTextColor={theme.colors.foregroundMuted}
                returnKeyType="search"
                autoCorrect={false}
                style={{
                  flex: 1,
                  fontSize: 14,
                  color: theme.colors.foreground,
                  paddingVertical: 0,
                }}
              />
              {inputText.length > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Clear"
                  onPress={() => {
                    setInputText("");
                    setDebouncedQuery("");
                  }}
                  style={{ padding: 4 }}
                >
                  <Icon name="X" size={14} color={theme.colors.foregroundMuted} />
                </Pressable>
              ) : null}
            </View>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={copy.regexToggle}
              onPress={() => setIsRegex((v) => !v)}
              style={{
                height: 40,
                paddingHorizontal: 12,
                borderRadius: 10,
                borderWidth: 1,
                borderColor: isRegex ? theme.colors.accent : theme.colors.border,
                backgroundColor: isRegex ? theme.colors.accent : theme.colors.surface1,
                flexDirection: "row",
                alignItems: "center",
                gap: 4,
              }}
            >
              <Text
                style={{
                  fontSize: 12,
                  fontWeight: "700",
                  color: isRegex ? theme.colors.accentForeground : theme.colors.foreground,
                }}
              >
                .*
              </Text>
              {!layout.compact ? (
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: "600",
                    color: isRegex ? theme.colors.accentForeground : theme.colors.foreground,
                  }}
                >
                  {copy.regexToggle}
                </Text>
              ) : null}
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={copy.searchButton}
              onPress={handleSubmitSearch}
              style={{
                height: 40,
                paddingHorizontal: 14,
                borderRadius: 10,
                backgroundColor: theme.colors.accent,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text
                style={{
                  fontSize: 13,
                  fontWeight: "600",
                  color: theme.colors.accentForeground,
                }}
              >
                {copy.searchButton}
              </Text>
            </Pressable>
          </View>

          {/* Filter Chips Row */}
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
            }}
          >
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {providerOptions.map((opt) => {
                const active = provider === opt.id;
                return (
                  <Pressable
                    key={opt.id}
                    accessibilityRole="button"
                    onPress={() => setProvider(opt.id)}
                    style={[
                      {
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 5,
                        paddingHorizontal: 10,
                        paddingVertical: 4.5,
                        borderRadius: 999,
                        borderWidth: 1,
                        borderColor: active ? theme.colors.accent : theme.colors.border,
                        backgroundColor: active ? theme.colors.accent : theme.colors.surface1,
                      },
                      webStyle({ cursor: "pointer" }),
                    ]}
                  >
                    {opt.id !== "all" && !active ? (
                      <VendorMicroBadge provider={opt.id} hostId={hostId} theme={theme} />
                    ) : null}
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: active ? "700" : "500",
                        color: active ? theme.colors.accentForeground : theme.colors.foreground,
                      }}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <FluidSegmentedControl<ChatRoleFilter>
              theme={theme}
              size="sm"
              value={role}
              onChange={setRole}
              options={roleOptions.map((o) => ({ value: o.id, label: o.label }))}
            />
          </View>

          {/* Status & Stats Row */}
          {debouncedQuery.length > 0 ? (
            <View
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
              }}
            >
              {searchQuery.isFetching ? (
                <Text style={{ fontSize: 12, color: theme.colors.foregroundMuted }}>
                  {copy.loadingTimeline}
                </Text>
              ) : data?.error ? (
                <Text style={{ fontSize: 12, color: theme.colors.statusDanger }}>
                  {data.error}
                </Text>
              ) : data ? (
                <Text style={{ fontSize: 12, color: theme.colors.foregroundMuted }}>
                  {copy.searchStats(
                    data.hits.length,
                    data.scannedSessions,
                    data.durationMs,
                    data.truncated,
                  )}
                </Text>
              ) : null}

              {data && !data.error ? (
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                  {data.sourceStats
                    .filter((s) => s.enabled && s.filesScanned > 0)
                    .map((s) => (
                      <Text
                        key={s.provider}
                        style={{ fontSize: 11, color: theme.colors.foregroundMuted }}
                      >
                        {copy.providerLabel(s.provider)}: {s.hitsFound}/{s.filesScanned}
                      </Text>
                    ))}
                </View>
              ) : null}
            </View>
          ) : null}
        </View>

        {/* Results Body */}
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{
            padding: pad,
            gap: 10,
          }}
        >
          {debouncedQuery.length === 0 ? (
            <View
              style={{
                alignItems: "center",
                justifyContent: "center",
                paddingVertical: 56,
                paddingHorizontal: 20,
                gap: 10,
              }}
            >
              <View
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 12,
                  backgroundColor: theme.colors.surface1,
                  borderWidth: 1,
                  borderColor: theme.colors.border,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Icon name="Search" size={22} color={theme.colors.accent} />
              </View>
              <Text
                style={{
                  fontSize: 16,
                  fontWeight: "700",
                  color: theme.colors.foreground,
                  textAlign: "center",
                }}
              >
                {copy.searchIdleTitle}
              </Text>
              <Text
                style={{
                  fontSize: 13,
                  lineHeight: 20,
                  color: theme.colors.foregroundMuted,
                  textAlign: "center",
                  maxWidth: 520,
                }}
              >
                {copy.searchIdleHint}
              </Text>
            </View>
          ) : searchQuery.isFetching && !data ? (
            <View style={{ gap: 10 }}>
              {[0, 1, 2].map((idx) => (
                <View
                  key={idx}
                  {...(Platform.OS === "web"
                    ? ({ dataSet: { pcnSkel: "1" } } as Partial<ViewProps>)
                    : {})}
                  style={[
                    getOpticalCardStyle(theme, { radius: 12 }),
                    { padding: 14, gap: 9 },
                  ]}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <View
                      style={{
                        width: 58,
                        height: 16,
                        borderRadius: 5,
                        backgroundColor: theme.colors.surface2,
                      }}
                    />
                    <View
                      style={{
                        width: `${52 + idx * 11}%`,
                        height: 14,
                        borderRadius: 5,
                        backgroundColor: theme.colors.surface2,
                      }}
                    />
                  </View>
                  <View
                    style={{
                      width: "92%",
                      height: 12,
                      borderRadius: 4,
                      backgroundColor: theme.colors.surface2,
                    }}
                  />
                  <View
                    style={{
                      width: `${68 - idx * 8}%`,
                      height: 12,
                      borderRadius: 4,
                      backgroundColor: theme.colors.surface2,
                    }}
                  />
                </View>
              ))}
            </View>
          ) : searchQuery.isError ? (
            <View
              style={{
                padding: 14,
                borderRadius: 10,
                borderWidth: 1,
                borderColor: theme.colors.statusDanger,
                backgroundColor: theme.colors.surface1,
              }}
            >
              <Text style={{ fontSize: 13, color: theme.colors.statusDanger }}>
                {searchQuery.error instanceof Error
                  ? searchQuery.error.message
                  : String(searchQuery.error)}
              </Text>
            </View>
          ) : data && !data.error && data.hits.length === 0 ? (
            <View
              style={{
                alignItems: "center",
                paddingVertical: 48,
                gap: 8,
              }}
            >
              <Icon name="Compass" size={24} color={theme.colors.foregroundMuted} />
              <Text style={{ fontSize: 15, fontWeight: "600", color: theme.colors.foreground }}>
                {copy.searchNoResults}
              </Text>
              <Text
                style={{
                  fontSize: 12,
                  color: theme.colors.foregroundMuted,
                  textAlign: "center",
                  maxWidth: 440,
                }}
              >
                {copy.searchNoResultsHint}
              </Text>
            </View>
          ) : (
            (data?.hits ?? []).map((hit) => (
              <SearchHitRow
                key={hit.id}
                hit={hit}
                hostId={hostId}
                isExpanded={Boolean(expandedIds[hit.id])}
                isBookmarked={bookmarkByHitId.has(hit.id)}
                canOpenAgent={Boolean(hit.paseoAgentId && hasOpenAgent)}
                theme={theme}
                copy={copy}
                onToggleExpand={toggleExpand}
                onCopy={handleCopyHit}
                onBookmark={handleBookmarkHit}
                onOpenAgent={handleOpenAgent}
              />
            ))
          )}
        </ScrollView>
      </View>
    );
  };
}
