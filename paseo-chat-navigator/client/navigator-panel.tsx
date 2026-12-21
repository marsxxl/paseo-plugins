import type { PluginTheme } from "@getpaseo/plugin";
import {
  type AgentRef,
  openExternalUrl,
  type PluginWorkspacePanelProps,
  useAgent,
  useAgents,
  usePaseo,
  useRpc,
  useWorkspace,
} from "@getpaseo/plugin/client";
import {
  copyText,
  Icon,
  Loading,
  ScrollView,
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
  listBookmarksRpc,
  updateBookmarkRpc,
  upsertBookmarkRpc,
  type BookmarkItem,
} from "../shared/contracts";
import { formatShortTimestamp, type NavigatorCopy } from "./i18n";
import {
  FluidSegmentedControl,
  getOpticalCardStyle,
  isDarkHostTheme,
  stripPreviewMarkdown,
  webStyle,
} from "./optical-ui";
import { useCenterToast, type ChatNavigatorStore, type NavigatorTab } from "./store";
import {
  applyTimelineStreamItem,
  compactTimelineEntries,
  matchBookmarksToTurns,
  parseTimelineTurns,
  type ConversationTurn,
  type TimelineEntryLike,
} from "./timeline-turns";
import { ensureNavigatorMotionStyles, scrollChatToBoundary, scrollToTurnInChat } from "./web";

function makeScrollProgressRingSvg(progress: number, accent: string, track: string): { svg: string } {
  const clamped = Math.max(0, Math.min(1, progress));
  const r = 5.4;
  const c = 2 * Math.PI * r;
  const offset = (c * (1 - clamped)).toFixed(2);
  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 14 14" fill="none"><circle cx="7" cy="7" r="${r}" stroke="${track}" stroke-width="1.5"/><circle cx="7" cy="7" r="${r}" stroke="${accent}" stroke-width="1.5" stroke-linecap="round" stroke-dasharray="${c.toFixed(2)}" stroke-dashoffset="${offset}" transform="rotate(-90 7 7)"/></svg>`,
  };
}

type PaseoClientApi = ReturnType<typeof usePaseo>;
type AgentTimelineHandle = ReturnType<PaseoClientApi["agents"]["ref"]>["timeline"];
type PaseoAgentTimelineRefetchOptions = NonNullable<
  Parameters<AgentTimelineHandle["refetch"]>[0]
>;
type PaseoAgentTimelineEvent = Parameters<Parameters<AgentTimelineHandle["subscribe"]>[0]>[0];
type TimelineCursor = NonNullable<PaseoAgentTimelineRefetchOptions["cursor"]>;
type TimerRef = ReturnType<typeof setTimeout> | null;
type NullableText = string | null;
type TagText = string;
type StreamItemPayload = Parameters<typeof applyTimelineStreamItem>[1];

const RECOVERY_REFETCH_DEBOUNCE_MS = 260;
const STREAM_BATCH_FLUSH_MS = 140;
const MAX_PANEL_ENTRIES = 1500;

function capPanelEntries(entries: TimelineEntryLike[]): {
  entries: TimelineEntryLike[];
  truncated: boolean;
} {
  if (entries.length <= MAX_PANEL_ENTRIES) {
    return { entries, truncated: false };
  }
  return {
    entries: entries.slice(entries.length - MAX_PANEL_ENTRIES),
    truncated: true,
  };
}

// Prevent paseo-theme-studio zhUiPatch from mutating outline/bookmark user titles on web
const WEB_TS_IGNORE_PROPS: Partial<ViewProps> =
  Platform.OS === "web"
    ? ({ dataSet: { tsIgnore: "1" } } as unknown as Partial<ViewProps>)
    : {};

function mergeTailTimelineEntries(
  prev: readonly TimelineEntryLike[],
  incoming: readonly TimelineEntryLike[],
): TimelineEntryLike[] {
  if (prev.length === 0) return [...incoming];
  if (incoming.length === 0) return [...prev];
  let minIncomingSeq = incoming[0].seqStart;
  for (let i = 1; i < incoming.length; i += 1) {
    if (incoming[i].seqStart < minIncomingSeq) {
      minIncomingSeq = incoming[i].seqStart;
    }
  }
  const bySeq = new Map<number, TimelineEntryLike>();
  for (const entry of prev) {
    if (entry.seqStart < minIncomingSeq) {
      bySeq.set(entry.seqStart, entry);
    }
  }
  for (const entry of incoming) {
    bySeq.set(entry.seqStart, entry);
  }
  return [...bySeq.values()].sort((a, b) => a.seqStart - b.seqStart);
}

function getJumpablePaseoAgentId(bm: BookmarkItem): string | null {
  if (bm.paseoAgentId) return bm.paseoAgentId;
  if (!bm.agentId || bm.agentId.startsWith("external:")) return null;
  if (bm.workspaceId.length > 0) return bm.agentId;
  return null;
}

const BOOKMARKS_PAGE_SIZE = 80;
const ANTIGRAVITY_PROVIDER_RE = /antigravity|\bagy\b|(?:^|[_/-])agy(?:$|[_/-])/i;

function isAntigravityProvider(provider: string | null | undefined): boolean {
  return typeof provider === "string" && ANTIGRAVITY_PROVIDER_RE.test(provider);
}

const AgentPickerChip = memo(function AgentPickerChip({
  agentRef,
  selected,
  onSelect,
  theme,
  copy,
}: {
  agentRef: AgentRef;
  selected: boolean;
  onSelect: (id: string) => void;
  theme: PluginTheme;
  copy: NavigatorCopy;
}) {
  const info = useAgent(agentRef, (a) => {
    const waitingCount =
      typeof a.backgroundWork?.count === "number" && Number.isFinite(a.backgroundWork.count)
        ? Math.max(0, Math.floor(a.backgroundWork.count))
        : 0;
    return {
      title: a.title,
      provider: a.provider,
      status: a.status,
      waitingCount,
      attentionReason: a.attentionReason ?? null,
    };
  });
  const label = info?.title || info?.provider || agentRef.id.slice(0, 8);
  const running = info?.status === "running" || info?.status === "initializing";
  const waiting =
    !running &&
    info?.status !== "error" &&
    ((info?.waitingCount ?? 0) > 0 || info?.attentionReason === "permission");

  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => onSelect(agentRef.id)}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 5,
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderRadius: 7,
        borderWidth: 1,
        borderColor: selected ? theme.colors.accent : theme.colors.border,
        backgroundColor: selected ? theme.colors.surface2 : theme.colors.surface1,
        maxWidth: 195,
      }}
    >
      <View
        style={{
          width: 6,
          height: 6,
          borderRadius: 3,
          backgroundColor: running
            ? theme.colors.statusSuccess
            : info?.status === "error"
              ? theme.colors.statusDanger
              : waiting
                ? theme.colors.statusWarning
                : theme.colors.foregroundMuted,
        }}
      />
      <Text
        numberOfLines={1}
        style={{
          fontSize: 11,
          fontWeight: selected ? "700" : "500",
          color: selected ? theme.colors.accent : theme.colors.foreground,
          flexShrink: 1,
        }}
      >
        {label}
      </Text>
      {waiting ? (
        <Text
          numberOfLines={1}
          style={{
            fontSize: 9,
            fontWeight: "600",
            color: theme.colors.statusWarning,
          }}
        >
          {copy.waitingBadge}
        </Text>
      ) : null}
    </Pressable>
  );
});

const OutlineTurnRow = memo(function OutlineTurnRow({
  turn,
  isCurrentViewport,
  isStarred,
  theme,
  copy,
  onJump,
  onToggleStar,
  onCopyPrompt,
  onRowLayout,
}: {
  turn: ConversationTurn;
  isCurrentViewport: boolean;
  isStarred: boolean;
  theme: PluginTheme;
  copy: NavigatorCopy;
  onJump: (turn: ConversationTurn) => void;
  onToggleStar: (turn: ConversationTurn) => void;
  onCopyPrompt: (text: string) => void;
  onRowLayout?: (turnIndex: number, y: number, height: number) => void;
}) {
  const dark = isDarkHostTheme(theme);
  const [copiedJustNow, setCopiedJustNow] = useState(false);
  const copyTimerRef = useRef<TimerRef>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
      }
    };
  }, []);

  const cleanSnippet = turn.assistantSnippet ? stripPreviewMarkdown(turn.assistantSnippet) : "";
  return (
    <View
      style={{ position: "relative" }}
      onLayout={(e) => {
        if (onRowLayout) {
          onRowLayout(turn.turnIndex, e.nativeEvent.layout.y, e.nativeEvent.layout.height);
        }
      }}
    >
      {/* Precision timeline rail node aligned with row top */}
      <View
        pointerEvents="none"
        style={[
          {
            position: "absolute",
            left: -14,
            top: 15,
            width: 8.5,
            height: 8.5,
            borderRadius: 99,
            backgroundColor: isCurrentViewport ? theme.colors.accent : theme.colors.surface0,
            borderWidth: 1.8,
            borderColor: isCurrentViewport ? theme.colors.accent : theme.colors.border,
            zIndex: 2,
          },
          isCurrentViewport
            ? webStyle({
                boxShadow: dark
                  ? "0 0 0 3.5px rgba(96, 165, 250, 0.22)"
                  : "0 0 0 3.5px rgba(37, 99, 235, 0.14)",
              })
            : undefined,
        ]}
      />
      <View
        style={[
          getOpticalCardStyle(theme, { radius: 11, active: isCurrentViewport }),
          {
            overflow: "hidden",
            ...(isCurrentViewport
              ? {
                  backgroundColor: dark
                    ? "rgba(96, 165, 250, 0.08)"
                    : "rgba(37, 99, 235, 0.045)",
                }
              : {}),
          },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          onPress={() => onJump(turn)}
          style={({ pressed }) => [
            {
              padding: 10,
              gap: 5,
              backgroundColor: pressed ? theme.colors.surface2 : "transparent",
            },
            webStyle({ cursor: "pointer" }),
          ]}
        >
          {/* Top Row: #N + Title + Quick Actions */}
          <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 6 }}>
            <View
              style={{
                paddingHorizontal: 6,
                paddingVertical: 2,
                borderRadius: 5.5,
                backgroundColor: isCurrentViewport
                  ? theme.colors.accent
                  : theme.colors.surface2,
              }}
            >
              <Text
                style={{
                  fontSize: 10,
                  fontWeight: "700",
                  color: isCurrentViewport
                    ? theme.colors.accentForeground
                    : theme.colors.foregroundMuted,
                  fontVariant: ["tabular-nums"],
                }}
              >
                #{turn.turnIndex}
              </Text>
            </View>

            <Text
              numberOfLines={2}
              style={{
                flex: 1,
                fontSize: 12,
                fontWeight: "600",
                lineHeight: 17,
                color: theme.colors.foreground,
              }}
            >
              {turn.promptTitle}
            </Text>

            <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={isStarred ? copy.unstarTurn : copy.starTurn}
                onPress={(ev) => {
                  ev.stopPropagation?.();
                  onToggleStar(turn);
                }}
                style={{ padding: 4, borderRadius: 5 }}
              >
                <Icon
                  name="Star"
                  size={13.5}
                  color={isStarred ? theme.colors.statusWarning : theme.colors.foregroundMuted}
                />
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel={copy.copyPrompt}
                onPress={(ev) => {
                  ev.stopPropagation?.();
                  onCopyPrompt(turn.promptText || turn.promptTitle);
                  setCopiedJustNow(true);
                  if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
                  copyTimerRef.current = setTimeout(() => {
                    copyTimerRef.current = null;
                    setCopiedJustNow(false);
                  }, 1250);
                }}
                style={{ padding: 4, borderRadius: 5, position: "relative" }}
              >
                {Platform.OS === "web" && copiedJustNow ? (
                  <View
                    pointerEvents="none"
                    {...({ dataSet: { pcnCopyRing: "1" } } as Partial<ViewProps>)}
                    style={{
                      position: "absolute",
                      top: 0,
                      right: 0,
                      bottom: 0,
                      left: 0,
                      borderRadius: 5,
                      borderWidth: 1.5,
                      borderColor: theme.colors.statusSuccess,
                    }}
                  />
                ) : null}
                <View
                  {...(Platform.OS === "web" && copiedJustNow
                    ? ({ dataSet: { pcnCopyCheck: "1" } } as Partial<ViewProps>)
                    : {})}
                >
                  <Icon
                    name={copiedJustNow ? "Check" : "Copy"}
                    size={12}
                    color={copiedJustNow ? theme.colors.statusSuccess : theme.colors.foregroundMuted}
                  />
                </View>
              </Pressable>
            </View>
          </View>

          {/* Assistant Reply Snippet (Markdown markers stripped for crisp readability) */}
          {cleanSnippet ? (
            <Text
              numberOfLines={2}
              style={{
                fontSize: 11,
                lineHeight: 16,
                color: theme.colors.foregroundMuted,
              }}
            >
              {cleanSnippet}
            </Text>
          ) : null}

          {/* Borderless Tinted Metadata Pills */}
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              alignItems: "center",
              gap: 6,
              marginTop: 2,
            }}
          >
            {turn.timestamp ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
                <Icon name="Clock" size={10} color={theme.colors.foregroundMuted} />
                <Text
                  style={{
                    fontSize: 10,
                    color: theme.colors.foregroundMuted,
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  {formatShortTimestamp(turn.timestamp)}
                </Text>
              </View>
            ) : null}

            {turn.toolCallCount > 0 ? (
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 3,
                  paddingHorizontal: 6,
                  paddingVertical: 1.5,
                  borderRadius: 5,
                  backgroundColor: theme.colors.surface2,
                }}
              >
                <Icon name="Wrench" size={9.5} color={theme.colors.foregroundMuted} />
                <Text
                  style={{
                    fontSize: 10,
                    fontWeight: "500",
                    color: theme.colors.foregroundMuted,
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  {copy.toolCallsCount(turn.toolCallCount)}
                </Text>
              </View>
            ) : null}

            {turn.hasError ? (
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 3,
                  paddingHorizontal: 6,
                  paddingVertical: 1.5,
                  borderRadius: 5,
                  backgroundColor: dark
                    ? "rgba(248, 113, 113, 0.14)"
                    : "rgba(220, 38, 38, 0.10)",
                }}
              >
                <Icon name="AlertCircle" size={9.5} color={theme.colors.statusDanger} />
                <Text
                  style={{
                    fontSize: 10,
                    fontWeight: "600",
                    color: theme.colors.statusDanger,
                  }}
                >
                  {copy.errorBadge}
                </Text>
              </View>
            ) : null}

            {turn.isRunning ? (
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 3.5,
                  paddingHorizontal: 6,
                  paddingVertical: 1.5,
                  borderRadius: 5,
                  backgroundColor: dark
                    ? "rgba(52, 211, 153, 0.14)"
                    : "rgba(14, 159, 110, 0.10)",
                }}
              >
                <View
                  style={{
                    width: 5,
                    height: 5,
                    borderRadius: 3,
                    backgroundColor: theme.colors.statusSuccess,
                  }}
                />
                <Text
                  style={{
                    fontSize: 10,
                    fontWeight: "600",
                    color: theme.colors.statusSuccess,
                  }}
                >
                  {copy.runningBadge}
                </Text>
              </View>
            ) : null}
          </View>
        </Pressable>
      </View>
    </View>
  );
});

function OutlineTabView({
  agentId,
  workspaceId,
  workspaceName,
  isImplicitFallback,
  onExplicitSelect,
  theme,
  copy,
  store,
  onTurnCountChange,
}: {
  agentId: string;
  workspaceId: string;
  workspaceName: string;
  isImplicitFallback: boolean;
  onExplicitSelect?: () => void;
  theme: PluginTheme;
  copy: NavigatorCopy;
  store: ChatNavigatorStore;
  onTurnCountChange?: (count: number) => void;
}) {
  const paseo = usePaseo();
  const toast = useCenterToast(theme);
  const queryClient = useQueryClient();
  const listBookmarks = useRpc(listBookmarksRpc);
  const upsertBookmark = useRpc(upsertBookmarkRpc);
  const deleteBookmark = useRpc(deleteBookmarkRpc);

  const agentInfo = useAgent(agentId, (a) => ({
    status: a.status,
    provider: a.provider,
  }));

  // Rule #1 Antigravity Safety Guard: when Explorer Navigator is open on a non-chat tab
  // (e.g. terminal/file tab) and `agentId` is an implicit workspace fallback, never auto-trigger
  // `timeline.refetch()` on an idle Antigravity agent until the user selects it or focuses its tab.
  const isIdleAntigravityDeferred = Boolean(
    isImplicitFallback &&
      (!agentInfo ||
        (isAntigravityProvider(agentInfo.provider) &&
          agentInfo.status !== "running" &&
          agentInfo.status !== "initializing")),
  );

  const subscribeFilterSeed = useCallback(
    (onChange: () => void) => store.subscribeOutlineFilterSeed(onChange),
    [store],
  );
  const getFilterSeedSeq = useCallback(() => store.getOutlineFilterSeedSeq(), [store]);
  const filterSeedSeq = useSyncExternalStore(subscribeFilterSeed, getFilterSeedSeq);

  const subscribeVisibleTurn = useCallback(
    (onChange: () => void) => store.subscribeVisibleTurn(onChange),
    [store],
  );
  const getVisibleTurn = useCallback(() => store.getVisibleTurnIndex(), [store]);
  const visibleTurnIndex = useSyncExternalStore(subscribeVisibleTurn, getVisibleTurn);

  const [timelineState, setTimelineState] = useState<{
    entries: TimelineEntryLike[];
    truncatedByCap: boolean;
  }>({ entries: [], truncatedByCap: false });
  const { entries, truncatedByCap } = timelineState;
  const [startCursor, setStartCursor] = useState<TimelineCursor | null>(null);
  const [hasOlder, setHasOlder] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [filterText, setFilterText] = useState(() => store.consumeOutlineFilterSeed());

  const mountedRef = useRef(true);
  const entriesCountRef = useRef(0);
  entriesCountRef.current = entries.length;
  const recoveryTimerRef = useRef<TimerRef>(null);
  const pendingRecoveryReplaceRef = useRef(false);
  const streamFlushTimerRef = useRef<TimerRef>(null);
  const streamBatchRef = useRef<StreamItemPayload[]>([]);
  const inFlightStreamQueueRef = useRef<StreamItemPayload[]>([]);
  const fetchingRef = useRef(false);
  const pendingRefetchRef = useRef(false);
  const pendingReplaceRef = useRef(false);
  const requestSeqRef = useRef(0);
  const historyEpochRef = useRef(0);
  const timelineEpochRef = useRef<string | null>(null);
  const maxSeenSeqRef = useRef(-1);
  const seenSeqsRef = useRef<Set<number>>(new Set());
  const prevTurnsRef = useRef<ConversationTurn[]>([]);
  const hasLoadedOlderRef = useRef(false);
  const rowRectsRef = useRef<Map<number, { y: number; height: number }>>(new Map());
  const visibleTurnIndexRef = useRef<number | null>(visibleTurnIndex);
  visibleTurnIndexRef.current = visibleTurnIndex;
  const [beaconRect, setBeaconRect] = useState<{ y: number; height: number } | null>(null);

  useEffect(() => {
    if (Platform.OS === "web") ensureNavigatorMotionStyles();
  }, []);

  const handleTurnRowLayout = useCallback((turnIndex: number, y: number, height: number) => {
    if (Platform.OS !== "web") return;
    const prev = rowRectsRef.current.get(turnIndex);
    if (prev && Math.abs(prev.y - y) <= 0.5 && Math.abs(prev.height - height) <= 0.5) {
      return;
    }
    const next = { y, height };
    rowRectsRef.current.set(turnIndex, next);
    if (visibleTurnIndexRef.current === turnIndex) {
      setBeaconRect(next);
    }
  }, []);

  useEffect(() => {
    if (Platform.OS !== "web") return;
    rowRectsRef.current.clear();
    setBeaconRect(null);
  }, [agentId, filterText]);

  useEffect(() => {
    if (Platform.OS !== "web") return;
    if (visibleTurnIndex === null) {
      setBeaconRect(null);
      return;
    }
    const hit = rowRectsRef.current.get(visibleTurnIndex);
    setBeaconRect(hit ?? null);
  }, [visibleTurnIndex, filterText]);

  // Track mounted outline panel so web bridge can pause completely when both sticky bar and outline are off
  useEffect(() => store.registerOutlinePanelMount(), [store]);

  // Invalidate bookmarks in-place when modified from another surface (e.g. Global Search) without key-change flicker
  useEffect(
    () =>
      store.subscribeBookmarks(() => {
        void queryClient.invalidateQueries({ queryKey: ["chat-navigator-bookmarks"] });
      }),
    [queryClient, store],
  );

  // Pick up filter seeds passed via /toc command arguments only when a new seed is emitted
  useEffect(() => {
    const seed = store.consumeOutlineFilterSeed();
    if (seed) {
      setFilterText(seed);
    }
  }, [filterSeedSeq, store]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      requestSeqRef.current += 1;
      historyEpochRef.current += 1;
      if (recoveryTimerRef.current) {
        clearTimeout(recoveryTimerRef.current);
        recoveryTimerRef.current = null;
      }
      if (streamFlushTimerRef.current) {
        clearTimeout(streamFlushTimerRef.current);
        streamFlushTimerRef.current = null;
      }
    };
  }, []);

  const flushStreamBatch = useCallback(() => {
    if (streamFlushTimerRef.current) {
      clearTimeout(streamFlushTimerRef.current);
      streamFlushTimerRef.current = null;
    }
    const batch = streamBatchRef.current;
    if (batch.length === 0) return;
    streamBatchRef.current = [];
    setTimelineState((prev) => {
      let next = prev.entries;
      for (let i = 0; i < batch.length; i += 1) {
        next = applyTimelineStreamItem(next, batch[i]);
      }
      if (next === prev.entries) return prev;
      const capped = capPanelEntries(next);
      return {
        entries: capped.entries,
        truncatedByCap: prev.truncatedByCap || capped.truncated,
      };
    });
  }, []);

  const fetchLatestTimeline = useCallback(
    async (options?: { silent?: boolean; replace?: boolean }) => {
      const silent = options?.silent ?? false;
      const replace = options?.replace ?? !silent;

      if (fetchingRef.current) {
        pendingRefetchRef.current = true;
        if (replace) {
          pendingReplaceRef.current = true;
        }
        return;
      }

      fetchingRef.current = true;
      const reqSeq = ++requestSeqRef.current;
      if (streamFlushTimerRef.current) {
        clearTimeout(streamFlushTimerRef.current);
        streamFlushTimerRef.current = null;
      }
      if (replace) {
        inFlightStreamQueueRef.current = [];
        streamBatchRef.current = [];
      } else if (streamBatchRef.current.length > 0) {
        // Drain pending buffered items into the in-flight queue before refetch starts so
        // stale buffered items cannot flush over the fresh tail merge (items <= maxFetchedSeq are filtered out).
        inFlightStreamQueueRef.current.push(...streamBatchRef.current);
        streamBatchRef.current = [];
      }
      if (!silent) setLoading(true);
      try {
        const payload = await paseo.agents.ref(agentId).timeline.refetch({
          direction: "tail",
          limit: 300,
          wholeTurns: true,
        });
        if (!mountedRef.current || reqSeq !== requestSeqRef.current) return;

        const payloadEpoch = payload.epoch ?? payload.startCursor?.epoch ?? null;
        if (payloadEpoch) {
          timelineEpochRef.current = payloadEpoch;
        }

        const buffered = inFlightStreamQueueRef.current;
        inFlightStreamQueueRef.current = [];
        let maxFetchedSeq = -1;
        for (const e of payload.entries) {
          const end = e.seqEnd ?? e.seqStart;
          if (end > maxFetchedSeq) maxFetchedSeq = end;
        }
        if (replace) {
          maxSeenSeqRef.current = maxFetchedSeq;
        } else if (maxFetchedSeq > maxSeenSeqRef.current) {
          maxSeenSeqRef.current = maxFetchedSeq;
        }

        const compactFetched = compactTimelineEntries(payload.entries);
        const applyBuffered = (
          base: TimelineEntryLike[],
        ): { entries: TimelineEntryLike[]; truncated: boolean } => {
          let next = base;
          for (const evt of buffered) {
            if (typeof evt.seq === "number" && evt.seq <= maxFetchedSeq) continue;
            if (typeof evt.seq === "number" && evt.seq > maxSeenSeqRef.current) {
              maxSeenSeqRef.current = evt.seq;
            }
            next = applyTimelineStreamItem(next, evt);
          }
          return capPanelEntries(next);
        };

        if (replace) {
          historyEpochRef.current += 1;
          hasLoadedOlderRef.current = false;
          const nextResult = applyBuffered(compactFetched);
          setTimelineState({
            entries: nextResult.entries,
            truncatedByCap: nextResult.truncated,
          });
          setStartCursor(payload.startCursor);
          setHasOlder(payload.hasOlder);
        } else {
          setTimelineState((prev) => {
            const nextResult = applyBuffered(
              mergeTailTimelineEntries(prev.entries, compactFetched),
            );
            return {
              entries: nextResult.entries,
              truncatedByCap: prev.truncatedByCap || nextResult.truncated,
            };
          });
          if (!hasLoadedOlderRef.current) {
            setStartCursor(payload.startCursor);
            setHasOlder(payload.hasOlder);
          }
        }
      } catch {
        inFlightStreamQueueRef.current = [];
        // Keep last loaded entries if refetch temporarily fails
      } finally {
        fetchingRef.current = false;
        if (mountedRef.current && reqSeq === requestSeqRef.current) {
          setLoading(false);
          if (pendingRefetchRef.current) {
            const shouldReplace = pendingReplaceRef.current;
            pendingRefetchRef.current = false;
            pendingReplaceRef.current = false;
            void fetchLatestTimeline({ silent: true, replace: shouldReplace });
          }
        }
      }
    },
    [agentId, paseo],
  );

  const loadOlderPages = useCallback(async () => {
    if (!hasOlder || !startCursor || loadingOlder || entriesCountRef.current >= MAX_PANEL_ENTRIES) {
      return;
    }
    const epoch = historyEpochRef.current;
    setLoadingOlder(true);
    try {
      const payload = await paseo.agents.ref(agentId).timeline.refetch({
        direction: "before",
        cursor: startCursor,
        limit: 250,
        wholeTurns: true,
      });
      if (!mountedRef.current || epoch !== historyEpochRef.current) return;
      hasLoadedOlderRef.current = true;
      const compactOlder = compactTimelineEntries(payload.entries);
      setTimelineState((prev) => {
        const budget = Math.max(0, MAX_PANEL_ENTRIES - prev.entries.length);
        const seenSeq = new Set(prev.entries.map((e) => e.seqStart));
        const older = compactOlder.filter((e) => !seenSeq.has(e.seqStart));
        if (budget === 0) {
          return older.length > 0 && !prev.truncatedByCap
            ? { entries: prev.entries, truncatedByCap: true }
            : prev;
        }
        const hitCap = older.length > budget;
        const keptOlder = hitCap ? older.slice(older.length - budget) : older;
        return {
          entries: [...keptOlder, ...prev.entries].sort((a, b) => a.seqStart - b.seqStart),
          truncatedByCap: prev.truncatedByCap || hitCap,
        };
      });
      setStartCursor(payload.startCursor);
      setHasOlder(payload.hasOlder);
    } catch {
      // Ignore transient pagination failure
    } finally {
      if (mountedRef.current && epoch === historyEpochRef.current) {
        setLoadingOlder(false);
      }
    }
  }, [agentId, hasOlder, loadingOlder, paseo, startCursor]);

  const scheduleRecoveryRefetch = useCallback(
    (replace: boolean) => {
      if (replace) {
        pendingRecoveryReplaceRef.current = true;
      }
      if (recoveryTimerRef.current) {
        return;
      }
      recoveryTimerRef.current = setTimeout(() => {
        recoveryTimerRef.current = null;
        const shouldReplace = pendingRecoveryReplaceRef.current;
        pendingRecoveryReplaceRef.current = false;
        void fetchLatestTimeline({ silent: true, replace: shouldReplace });
      }, RECOVERY_REFETCH_DEBOUNCE_MS);
    },
    [fetchLatestTimeline],
  );

  // Initial load + incremental live timeline subscription (zero periodic polling during streaming)
  useEffect(() => {
    requestSeqRef.current += 1;
    historyEpochRef.current += 1;
    timelineEpochRef.current = null;
    maxSeenSeqRef.current = -1;
    seenSeqsRef.current.clear();
    rowRectsRef.current.clear();
    setBeaconRect(null);
    hasLoadedOlderRef.current = false;
    pendingRefetchRef.current = false;
    pendingReplaceRef.current = false;
    pendingRecoveryReplaceRef.current = false;
    streamBatchRef.current = [];
    inFlightStreamQueueRef.current = [];
    setTimelineState({ entries: [], truncatedByCap: false });
    setStartCursor(null);
    setHasOlder(false);

    if (isIdleAntigravityDeferred) {
      setLoading(false);
      return;
    }

    const invalidateForRewindOrReplace = (nextEpoch?: string | null) => {
      if (nextEpoch) {
        timelineEpochRef.current = nextEpoch;
      }
      maxSeenSeqRef.current = -1;
      seenSeqsRef.current.clear();
      rowRectsRef.current.clear();
      setBeaconRect(null);
      prevTurnsRef.current = [];
      streamBatchRef.current = [];
      inFlightStreamQueueRef.current = [];
      store.clearOutlineSnapshot(agentId);
      store.setVisibleTurnIndex(null);
      scheduleRecoveryRefetch(true);
    };

    const sub = paseo.agents.ref(agentId).timeline.subscribe((event: PaseoAgentTimelineEvent) => {
      if (!mountedRef.current) return;

      const rawEvent = event.event as { type?: string; epoch?: string };
      if (rawEvent.type === "replacement" || rawEvent.type === "rewind") {
        invalidateForRewindOrReplace(
          typeof rawEvent.epoch === "string" ? rawEvent.epoch : null,
        );
        return;
      }

      if (event.event.type === "subscription_restored") {
        scheduleRecoveryRefetch(false);
        return;
      }

      if (event.event.type === "error") {
        return;
      }

      if (!("timestamp" in event)) {
        return;
      }

      if (event.epoch && timelineEpochRef.current && event.epoch !== timelineEpochRef.current) {
        invalidateForRewindOrReplace(event.epoch);
        return;
      }

      if (typeof event.seq === "number") {
        // Ignore already-seen seq updates/re-deliveries (e.g. tool status patch or reconnect replay);
        // true rewinds arrive via `replacement`/`rewind` or a new `epoch`.
        if (maxSeenSeqRef.current >= 0 && event.seq < maxSeenSeqRef.current) {
          if (!seenSeqsRef.current.has(event.seq)) {
            seenSeqsRef.current.add(event.seq);
          }
        } else {
          if (event.seq > maxSeenSeqRef.current) {
            maxSeenSeqRef.current = event.seq;
          }
          seenSeqsRef.current.add(event.seq);
          if (seenSeqsRef.current.size > 1200) {
            seenSeqsRef.current.clear();
            seenSeqsRef.current.add(maxSeenSeqRef.current);
          }
        }
      }

      let incoming: StreamItemPayload | null = null;
      if (event.event.type === "timeline") {
        incoming = {
          item: event.event.item,
          timestamp: event.timestamp,
          seq: event.seq,
          turnId: event.event.turnId,
        };
      } else if (event.event.type === "turn_failed") {
        incoming = {
          item: { type: "error", message: event.event.error },
          timestamp: event.timestamp,
          seq: event.seq,
          turnId: event.event.turnId,
        };
      }

      if (!incoming) return;

      if (fetchingRef.current) {
        inFlightStreamQueueRef.current.push(incoming);
        return;
      }

      const immediate =
        incoming.item.type === "user_message" ||
        incoming.item.type === "error" ||
        (incoming.item.type === "tool_call" && incoming.item.agentMessage?.event === "message");
      streamBatchRef.current.push(incoming);
      if (immediate) {
        flushStreamBatch();
      } else if (!streamFlushTimerRef.current) {
        streamFlushTimerRef.current = setTimeout(() => {
          flushStreamBatch();
        }, STREAM_BATCH_FLUSH_MS);
      }
    });

    // Guard against unhandled rejection when subscription establishment fails.
    sub.ready?.catch(() => {});

    void fetchLatestTimeline({ silent: false, replace: true });

    return () => {
      requestSeqRef.current += 1;
      historyEpochRef.current += 1;
      streamBatchRef.current = [];
      inFlightStreamQueueRef.current = [];
      try {
        sub();
      } catch {
        // Ignore double unsubscribe
      }
      if (recoveryTimerRef.current) {
        clearTimeout(recoveryTimerRef.current);
        recoveryTimerRef.current = null;
      }
      if (streamFlushTimerRef.current) {
        clearTimeout(streamFlushTimerRef.current);
        streamFlushTimerRef.current = null;
      }
    };
  }, [
    agentId,
    fetchLatestTimeline,
    flushStreamBatch,
    isIdleAntigravityDeferred,
    paseo,
    scheduleRecoveryRefetch,
    store,
  ]);

  const bookmarksQueryKey = useMemo(
    () => ["chat-navigator-bookmarks", "agent", agentId] as const,
    [agentId],
  );

  const agentBookmarksQuery = useQuery({
    queryKey: bookmarksQueryKey,
    queryFn: () => listBookmarks({ agentId }),
    staleTime: 10_000,
  });

  const isRunning = agentInfo?.status === "running" || agentInfo?.status === "initializing";
  const allTurns = useMemo(() => {
    const next = parseTimelineTurns(entries, isRunning, prevTurnsRef.current);
    prevTurnsRef.current = next;
    return next;
  }, [entries, isRunning]);

  const bookmarkByAnchorKey = useMemo(
    () => matchBookmarksToTurns(agentBookmarksQuery.data?.bookmarks ?? [], allTurns),
    [agentBookmarksQuery.data, allTurns],
  );

  const bookmarkByAnchorKeyRef = useRef(bookmarkByAnchorKey);
  bookmarkByAnchorKeyRef.current = bookmarkByAnchorKey;

  const allTurnsLengthRef = useRef(allTurns.length);
  allTurnsLengthRef.current = allTurns.length;
  const hasOlderHistory = hasOlder || truncatedByCap;
  const hasOlderHistoryRef = useRef(hasOlderHistory);
  hasOlderHistoryRef.current = hasOlderHistory;

  useEffect(() => {
    if (isIdleAntigravityDeferred && allTurns.length === 0) return;
    const hints = allTurns.map((t) => {
      const cleaned = t.promptText.replace(/\s+/g, " ").trim();
      return {
        turnIndex: t.turnIndex,
        matchKey: cleaned.toLowerCase().slice(0, 72),
        ...(t.userMessageId ? { userMessageId: t.userMessageId } : {}),
        ...(t.clientMessageId ? { clientMessageId: t.clientMessageId } : {}),
        ...(cleaned ? { promptPreview: cleaned.slice(0, 120) } : {}),
        ...(t.timestamp ? { timestamp: t.timestamp } : {}),
      };
    });
    store.setOutlineSnapshot(agentId, allTurns.length, hasOlderHistory, hints);
  }, [agentId, allTurns, hasOlderHistory, isIdleAntigravityDeferred, store]);

  useEffect(() => {
    onTurnCountChange?.(allTurns.length);
  }, [allTurns.length, onTurnCountChange]);

  const toggleStarMutation = useMutation({
    mutationFn: async (turn: ConversationTurn) => {
      const existing = bookmarkByAnchorKeyRef.current.get(turn.anchorKey);
      if (existing) {
        await deleteBookmark({ id: existing.id });
        return { removed: true as const, removedId: existing.id };
      }
      const res = await upsertBookmark({
        agentId,
        paseoAgentId: agentId,
        workspaceId,
        workspaceName,
        turnIndex: turn.turnIndex,
        anchorKey: turn.anchorKey,
        ...(turn.turnId ? { turnId: turn.turnId } : {}),
        ...(turn.userMessageId ? { userMessageId: turn.userMessageId } : {}),
        turnSeqStart: turn.seqStart,
        ...(turn.timestamp ? { turnTimestamp: turn.timestamp } : {}),
        promptText: turn.promptText,
        replySnippet: turn.assistantSnippet || turn.assistantFullText.slice(0, 300),
        provider: agentInfo?.provider,
      });
      return { removed: false as const, bookmark: res.bookmark };
    },
    onSuccess(res) {
      queryClient.setQueryData<{ bookmarks: BookmarkItem[] }>(bookmarksQueryKey, (prev) => {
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
        durationMs: 1800,
      });
    },
    onError() {
      toast.error(copy.toastBookmarkFailed);
    },
  });

  const toggleStarMutateRef = useRef(toggleStarMutation.mutate);
  toggleStarMutateRef.current = toggleStarMutation.mutate;

  const handleToggleStar = useCallback((turn: ConversationTurn) => {
    toggleStarMutateRef.current(turn);
  }, []);

  const filteredTurns = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return allTurns;
    return allTurns.filter((t) => {
      const idxStr = `#${t.turnIndex}`;
      const assistantText = t.assistantFullText || t.assistantSnippet;
      return (
        idxStr.includes(q) ||
        String(t.turnIndex) === q ||
        t.promptText.toLowerCase().includes(q) ||
        t.promptTitle.toLowerCase().includes(q) ||
        assistantText.toLowerCase().includes(q)
      );
    });
  }, [allTurns, filterText]);

  const isBeaconVisibleInFiltered = useMemo(
    () =>
      visibleTurnIndex !== null &&
      filteredTurns.some((t) => t.turnIndex === visibleTurnIndex),
    [filteredTurns, visibleTurnIndex],
  );

  const handleJumpToTurn = useCallback(
    (turn: ConversationTurn) => {
      const result = scrollToTurnInChat({
        turnIndex: turn.turnIndex,
        totalTurns: allTurnsLengthRef.current,
        hasOlder: hasOlderHistoryRef.current,
        userMessageId: turn.userMessageId,
        clientMessageId: turn.clientMessageId,
        promptText: turn.promptText,
        turnTimestamp: turn.timestamp,
        outlineSnapshot: store.getOutlineSnapshot(agentId),
        accentColor: theme.colors.accent,
        onSeekResult: (seekResult) => {
          if (seekResult === "not_found") {
            toast.show(copy.toastScrollNotFound, { variant: "warning", durationMs: 2600 });
          }
        },
      });
      if (result === "unsupported") {
        toast.show(copy.toastWebOnlyScroll, { variant: "info", durationMs: 2200 });
      } else if (result === "not_found") {
        toast.show(copy.toastScrollNotFound, { variant: "warning", durationMs: 2600 });
      }
    },
    [agentId, copy, store, theme.colors.accent, toast],
  );

  const handleCopyPrompt = useCallback(
    (text: string) => {
      void copyText(text)
        .then(() => {
          toast.show(copy.toastCopied, { variant: "success", durationMs: 1600 });
        })
        .catch(() => {
          toast.error(copy.toastCopyFailed);
        });
    },
    [copy, toast],
  );

  return (
    <View style={{ flex: 1 }}>
      {/* Filter & Quick Jump Controls */}
      <View
        style={{
          paddingHorizontal: 10,
          paddingTop: 8,
          paddingBottom: 8,
          gap: 7,
          borderBottomWidth: 1,
          borderBottomColor: theme.colors.border,
        }}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            paddingHorizontal: 8,
            height: 32,
            borderRadius: 8,
            borderWidth: 1,
            borderColor: theme.colors.border,
            backgroundColor: theme.colors.surface1,
          }}
        >
          <Icon name="Filter" size={13} color={theme.colors.foregroundMuted} />
          <TextInput
            value={filterText}
            onChangeText={setFilterText}
            placeholder={copy.filterOutlinePlaceholder}
            placeholderTextColor={theme.colors.foregroundMuted}
            style={{
              flex: 1,
              fontSize: 12,
              color: theme.colors.foreground,
              paddingVertical: 0,
            }}
          />
          {filterText.length > 0 ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => setFilterText("")}
              style={{ padding: 2 }}
            >
              <Icon name="X" size={13} color={theme.colors.foregroundMuted} />
            </Pressable>
          ) : null}
        </View>

        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 6,
          }}
        >
          <Text style={{ fontSize: 11, color: theme.colors.foregroundMuted }}>
            {copy.turnsSummary(filteredTurns.length, allTurns.length)}
          </Text>

          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={copy.jumpToTop}
              onPress={() => {
                const res = scrollChatToBoundary("top");
                if (res === "unsupported") {
                  toast.show(copy.toastWebOnlyScroll, { variant: "info", durationMs: 1800 });
                } else if (res === "not_found") {
                  toast.show(copy.toastNoActiveChatScroll, { variant: "warning", durationMs: 2200 });
                }
              }}
              {...(Platform.OS === "web"
                ? ({ dataSet: { pcnJumpBtn: "1" } } as Partial<ViewProps>)
                : {})}
              style={[
                {
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 4,
                  paddingHorizontal: 7,
                  paddingVertical: 4,
                  borderRadius: 6,
                  borderWidth: 1,
                  borderColor: theme.colors.border,
                  backgroundColor: theme.colors.surface1,
                },
                webStyle({ cursor: "pointer", transition: "transform 120ms ease, border-color 140ms ease" }),
              ]}
            >
              <View
                style={{
                  width: 14,
                  height: 14,
                  alignItems: "center",
                  justifyContent: "center",
                  position: "relative",
                }}
              >
                {allTurns.length > 1 && visibleTurnIndex !== null ? (
                  <View pointerEvents="none" style={{ position: "absolute", inset: 0 }}>
                    <Icon
                      icon={makeScrollProgressRingSvg(
                        (visibleTurnIndex - 1) / Math.max(1, allTurns.length - 1),
                        theme.colors.accent,
                        theme.colors.border,
                      )}
                      size={14}
                    />
                  </View>
                ) : null}
                <View
                  {...(Platform.OS === "web"
                    ? ({ dataSet: { pcnJumpArrow: "up" } } as Partial<ViewProps>)
                    : {})}
                >
                  <Icon
                    name={allTurns.length > 1 && visibleTurnIndex !== null ? "ArrowUp" : "ArrowUpToLine"}
                    size={allTurns.length > 1 && visibleTurnIndex !== null ? 8.5 : 11}
                    color={
                      allTurns.length > 1 && visibleTurnIndex !== null
                        ? theme.colors.accent
                        : theme.colors.foregroundMuted
                    }
                  />
                </View>
              </View>
              <Text style={{ fontSize: 11, color: theme.colors.foreground }}>
                {copy.jumpToTop}
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={copy.jumpToLatest}
              onPress={() => {
                const res = scrollChatToBoundary("bottom");
                if (res === "unsupported") {
                  toast.show(copy.toastWebOnlyScroll, { variant: "info", durationMs: 1800 });
                } else if (res === "not_found") {
                  toast.show(copy.toastNoActiveChatScroll, { variant: "warning", durationMs: 2200 });
                }
              }}
              {...(Platform.OS === "web"
                ? ({ dataSet: { pcnJumpBtn: "1" } } as Partial<ViewProps>)
                : {})}
              style={[
                {
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 3,
                  paddingHorizontal: 7,
                  paddingVertical: 4,
                  borderRadius: 6,
                  borderWidth: 1,
                  borderColor: theme.colors.border,
                  backgroundColor: theme.colors.surface1,
                },
                webStyle({ cursor: "pointer", transition: "transform 120ms ease, border-color 140ms ease" }),
              ]}
            >
              <View
                {...(Platform.OS === "web"
                  ? ({ dataSet: { pcnJumpArrow: "down" } } as Partial<ViewProps>)
                  : {})}
              >
                <Icon name="ArrowDownToLine" size={11} color={theme.colors.foregroundMuted} />
              </View>
              <Text style={{ fontSize: 11, color: theme.colors.foreground }}>
                {copy.jumpToLatest}
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={copy.refreshLabel}
              onPress={() => void fetchLatestTimeline({ silent: false, replace: false })}
              style={{
                padding: 5,
                borderRadius: 6,
                borderWidth: 1,
                borderColor: theme.colors.border,
                backgroundColor: theme.colors.surface1,
              }}
            >
              <Icon name="RefreshCw" size={12} color={theme.colors.foregroundMuted} />
            </Pressable>
          </View>
        </View>
      </View>

      {/* Turn List */}
      {isIdleAntigravityDeferred && entries.length === 0 ? (
        <View
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            padding: 20,
            gap: 10,
          }}
        >
          <Icon name="ListTree" size={22} color={theme.colors.foregroundMuted} />
          <Text
            style={{
              fontSize: 13,
              fontWeight: "600",
              color: theme.colors.foreground,
              textAlign: "center",
            }}
          >
            {copy.idleAntigravityOutlineTitle}
          </Text>
          <Text
            style={{
              fontSize: 12,
              lineHeight: 18,
              color: theme.colors.foregroundMuted,
              textAlign: "center",
            }}
          >
            {copy.idleAntigravityOutlineHint}
          </Text>
          {onExplicitSelect ? (
            <Pressable
              accessibilityRole="button"
              onPress={onExplicitSelect}
              style={[
                {
                  marginTop: 4,
                  paddingHorizontal: 14,
                  paddingVertical: 7,
                  borderRadius: 8,
                  backgroundColor: theme.colors.accent,
                },
                webStyle({ cursor: "pointer" }),
              ]}
            >
              <Text
                style={{
                  fontSize: 12,
                  fontWeight: "600",
                  color: theme.colors.accentForeground,
                }}
              >
                {copy.loadOutlineAction}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : loading && entries.length === 0 ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 8 }}>
          <Loading />
        </View>
      ) : (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{
            padding: 10,
            gap: 8,
          }}
        >
          {hasOlder && entries.length < MAX_PANEL_ENTRIES ? (
            <Pressable
              accessibilityRole="button"
              disabled={loadingOlder}
              onPress={() => void loadOlderPages()}
              style={{
                paddingVertical: 7,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: theme.colors.border,
                backgroundColor: theme.colors.surface1,
                alignItems: "center",
              }}
            >
              <Text style={{ fontSize: 12, fontWeight: "600", color: theme.colors.accent }}>
                {loadingOlder ? copy.loadingOlderTurns : copy.loadOlderTurns}
              </Text>
            </Pressable>
          ) : (hasOlder || truncatedByCap) && entries.length >= MAX_PANEL_ENTRIES ? (
            <View
              style={{
                paddingVertical: 6,
                paddingHorizontal: 10,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: theme.colors.border,
                backgroundColor: theme.colors.surface1,
                alignItems: "center",
              }}
            >
              <Text
                style={{
                  fontSize: 11,
                  color: theme.colors.foregroundMuted,
                  textAlign: "center",
                }}
              >
                {copy.olderTurnsCapped(MAX_PANEL_ENTRIES)}
              </Text>
            </View>
          ) : null}

          {filteredTurns.length === 0 ? (
            <View style={{ alignItems: "center", paddingVertical: 32, gap: 6 }}>
              <Icon name="ListTree" size={20} color={theme.colors.foregroundMuted} />
              <Text
                style={{
                  fontSize: 12,
                  color: theme.colors.foregroundMuted,
                  textAlign: "center",
                }}
              >
                {allTurns.length === 0 ? copy.emptyOutline : copy.emptyOutlineFiltered}
              </Text>
            </View>
          ) : (
            <View style={{ position: "relative", paddingLeft: 18, gap: 8.5 }}>
              {/* Vertical hairline timeline rail + shared gliding active beacon */}
              <View
                pointerEvents="none"
                style={{
                  position: "absolute",
                  left: 7.5,
                  top: 16,
                  bottom: 18,
                  width: 1.5,
                  backgroundColor: theme.colors.border,
                  borderRadius: 1,
                }}
              />
              {Platform.OS === "web" && beaconRect && isBeaconVisibleInFiltered ? (
                <View
                  pointerEvents="none"
                  {...({ dataSet: { pcnTocRail: "1" } } as Partial<ViewProps>)}
                  style={[
                    {
                      position: "absolute",
                      left: 7,
                      top: 0,
                      width: 2.5,
                      height: Math.max(22, beaconRect.height - 14),
                      borderRadius: 99,
                      backgroundColor: theme.colors.accent,
                      zIndex: 1,
                    },
                    webStyle({
                      transform: `translate3d(0, ${Math.round(beaconRect.y + 7)}px, 0)`,
                    }),
                  ]}
                />
              ) : null}
              {filteredTurns.map((turn) => (
                <OutlineTurnRow
                  key={turn.anchorKey}
                  turn={turn}
                  isCurrentViewport={visibleTurnIndex === turn.turnIndex}
                  isStarred={bookmarkByAnchorKey.has(turn.anchorKey)}
                  theme={theme}
                  copy={copy}
                  onJump={handleJumpToTurn}
                  onToggleStar={handleToggleStar}
                  onCopyPrompt={handleCopyPrompt}
                  onRowLayout={handleTurnRowLayout}
                />
              ))}
            </View>
          )}
        </ScrollView>
      )}
    </View>
  );
}

const BookmarkRow = memo(function BookmarkRow({
  bm,
  isEditing,
  canJump,
  theme,
  copy,
  onJump,
  onCopy,
  onToggleEdit,
  onCancelEdit,
  onCommitEdit,
  onDelete,
}: {
  bm: BookmarkItem;
  isEditing: boolean;
  canJump: boolean;
  theme: PluginTheme;
  copy: NavigatorCopy;
  onJump: (bm: BookmarkItem) => void;
  onCopy: (bm: BookmarkItem) => void;
  onToggleEdit: (bmId: string) => void;
  onCancelEdit: () => void;
  onCommitEdit: (id: string, note: string, tags: string[]) => void;
  onDelete: (id: string) => void;
}) {
  const [draftNote, setDraftNote] = useState(bm.note);
  const [draftTags, setDraftTags] = useState(() => bm.tags.join(", "));
  const wasEditingRef = useRef(false);
  const latestBmRef = useRef(bm);
  latestBmRef.current = bm;

  useEffect(() => {
    if (isEditing && !wasEditingRef.current) {
      setDraftNote(latestBmRef.current.note);
      setDraftTags(latestBmRef.current.tags.join(", "));
    }
    wasEditingRef.current = isEditing;
  }, [isEditing]);

  const handleSave = () => {
    const tags = draftTags
      .split(/[,，]/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    onCommitEdit(bm.id, draftNote, tags);
  };

  return (
    <View
      style={{
        borderRadius: 10,
        borderWidth: 1,
        borderColor: theme.colors.border,
        backgroundColor: theme.colors.surface1,
        padding: 10,
        gap: 6,
      }}
    >
      {/* Header: workspace + turn + timestamp */}
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 6,
        }}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 5,
            flex: 1,
          }}
        >
          <Icon name="Star" size={12} color={theme.colors.statusWarning} />
          <Text
            numberOfLines={1}
            style={{
              fontSize: 11,
              fontWeight: "700",
              color: theme.colors.foreground,
              flexShrink: 1,
            }}
          >
            {bm.workspaceName}
          </Text>
          {bm.turnIndex > 0 ? (
            <Text style={{ fontSize: 10, color: theme.colors.foregroundMuted }}>
              #{bm.turnIndex}
            </Text>
          ) : null}
        </View>
        <Text style={{ fontSize: 10, color: theme.colors.foregroundMuted }}>
          {formatShortTimestamp(bm.createdAt)}
        </Text>
      </View>

      {/* Prompt & Reply Preview */}
      <Text
        numberOfLines={3}
        style={{
          fontSize: 12,
          fontWeight: "600",
          lineHeight: 17,
          color: theme.colors.foreground,
        }}
      >
        {bm.promptText}
      </Text>

      {bm.replySnippet ? (
        <Text
          numberOfLines={2}
          style={{
            fontSize: 11,
            lineHeight: 16,
            color: theme.colors.foregroundMuted,
          }}
        >
          {bm.replySnippet}
        </Text>
      ) : null}

      {/* Note & Tags Display OR Inline Editor */}
      {isEditing ? (
        <View
          style={{
            gap: 6,
            padding: 8,
            borderRadius: 8,
            backgroundColor: theme.colors.surface0,
            borderWidth: 1,
            borderColor: theme.colors.border,
          }}
        >
          <Text style={{ fontSize: 10, fontWeight: "700", color: theme.colors.foregroundMuted }}>
            {copy.noteLabel}
          </Text>
          <TextInput
            value={draftNote}
            onChangeText={setDraftNote}
            placeholder={copy.notePlaceholder}
            placeholderTextColor={theme.colors.foregroundMuted}
            multiline
            style={{
              minHeight: 46,
              fontSize: 12,
              color: theme.colors.foreground,
              padding: 6,
              borderRadius: 6,
              borderWidth: 1,
              borderColor: theme.colors.border,
              backgroundColor: theme.colors.surface1,
            }}
          />
          <Text style={{ fontSize: 10, fontWeight: "700", color: theme.colors.foregroundMuted }}>
            {copy.tagsLabel}
          </Text>
          <TextInput
            value={draftTags}
            onChangeText={setDraftTags}
            placeholder={copy.tagsPlaceholder}
            placeholderTextColor={theme.colors.foregroundMuted}
            style={{
              height: 30,
              fontSize: 12,
              color: theme.colors.foreground,
              paddingHorizontal: 6,
              borderRadius: 6,
              borderWidth: 1,
              borderColor: theme.colors.border,
              backgroundColor: theme.colors.surface1,
            }}
          />
          <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 6 }}>
            <Pressable
              accessibilityRole="button"
              onPress={onCancelEdit}
              style={{
                paddingHorizontal: 10,
                paddingVertical: 5,
                borderRadius: 6,
                borderWidth: 1,
                borderColor: theme.colors.border,
                backgroundColor: theme.colors.surface1,
              }}
            >
              <Text style={{ fontSize: 11, color: theme.colors.foreground }}>
                {copy.cancelLabel}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={handleSave}
              style={{
                paddingHorizontal: 10,
                paddingVertical: 5,
                borderRadius: 6,
                backgroundColor: theme.colors.accent,
              }}
            >
              <Text
                style={{
                  fontSize: 11,
                  fontWeight: "600",
                  color: theme.colors.accentForeground,
                }}
              >
                {copy.saveLabel}
              </Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <>
          {bm.note ? (
            <View
              style={{
                paddingHorizontal: 8,
                paddingVertical: 5,
                borderRadius: 6,
                backgroundColor: theme.colors.surface0,
                borderLeftWidth: 2,
                borderLeftColor: theme.colors.accent,
              }}
            >
              <Text style={{ fontSize: 11, lineHeight: 16, color: theme.colors.foreground }}>
                {bm.note}
              </Text>
            </View>
          ) : null}

          {bm.tags.length > 0 ? (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}>
              {bm.tags.map((tag) => (
                <View
                  key={tag}
                  style={{
                    paddingHorizontal: 6,
                    paddingVertical: 2,
                    borderRadius: 999,
                    backgroundColor: theme.colors.surface2,
                  }}
                >
                  <Text style={{ fontSize: 10, color: theme.colors.foregroundMuted }}>
                    #{tag}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}
        </>
      )}

      {/* Actions Footer */}
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          marginTop: 2,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          {canJump ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => onJump(bm)}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 4,
                paddingHorizontal: 8,
                paddingVertical: 4,
                borderRadius: 6,
                backgroundColor: theme.colors.accent,
              }}
            >
              <Icon
                name="ExternalLink"
                size={11}
                color={theme.colors.accentForeground}
              />
              <Text
                style={{
                  fontSize: 11,
                  fontWeight: "600",
                  color: theme.colors.accentForeground,
                }}
              >
                {copy.jumpToChat}
              </Text>
            </Pressable>
          ) : null}

          <Pressable
            accessibilityRole="button"
            onPress={() => onCopy(bm)}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 3,
              paddingHorizontal: 7,
              paddingVertical: 4,
              borderRadius: 6,
              borderWidth: 1,
              borderColor: theme.colors.border,
              backgroundColor: theme.colors.surface2,
            }}
          >
            <Icon name="Copy" size={11} color={theme.colors.foreground} />
            <Text style={{ fontSize: 11, color: theme.colors.foreground }}>
              {copy.copyHitButton}
            </Text>
          </Pressable>
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={copy.editBookmark}
            onPress={() => onToggleEdit(bm.id)}
            style={{ padding: 5, borderRadius: 6 }}
          >
            <Icon name="Pencil" size={12} color={theme.colors.foregroundMuted} />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={copy.deleteLabel}
            onPress={() => onDelete(bm.id)}
            style={{ padding: 5, borderRadius: 6 }}
          >
            <Icon name="Trash2" size={12} color={theme.colors.statusDanger} />
          </Pressable>
        </View>
      </View>
    </View>
  );
});

function BookmarksTabView({
  currentAgentId,
  hostId,
  theme,
  copy,
  store,
  navigation,
  onBookmarkCountChange,
}: {
  currentAgentId: string | null;
  hostId?: string;
  theme: PluginTheme;
  copy: NavigatorCopy;
  store: ChatNavigatorStore;
  navigation: PluginWorkspacePanelProps["navigation"];
  onBookmarkCountChange?: (count: number) => void;
}) {
  const toast = useCenterToast(theme);
  const queryClient = useQueryClient();
  const listBookmarks = useRpc(listBookmarksRpc);
  const updateBookmark = useRpc(updateBookmarkRpc);
  const deleteBookmark = useRpc(deleteBookmarkRpc);

  const [scope, setScope] = useState<"current" | "all">(currentAgentId ? "current" : "all");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedTag, setSelectedTag] = useState<NullableText>(null);
  const [editingId, setEditingId] = useState<NullableText>(null);

  const effectiveScope = scope === "current" && !currentAgentId ? "all" : scope;

  const queryKey = useMemo(
    () =>
      [
        "chat-navigator-bookmarks",
        effectiveScope,
        effectiveScope === "current" ? currentAgentId : "all",
      ] as const,
    [currentAgentId, effectiveScope],
  );

  // Sync cross-surface bookmark updates in-place (no key bump / no loading spinner flash)
  useEffect(
    () =>
      store.subscribeBookmarks(() => {
        void queryClient.invalidateQueries({ queryKey: ["chat-navigator-bookmarks"] });
      }),
    [queryClient, store],
  );

  const query = useQuery({
    queryKey,
    queryFn: () =>
      listBookmarks(
        effectiveScope === "current" && currentAgentId ? { agentId: currentAgentId } : {},
      ),
    staleTime: 8_000,
  });

  const updateMutation = useMutation({
    mutationFn: async (input: { id: string; note: string; tags: string[] }) =>
      updateBookmark(input),
    onSuccess(res) {
      setEditingId(null);
      if (res.bookmark) {
        const updatedBm = res.bookmark;
        queryClient.setQueryData<{ bookmarks: BookmarkItem[] }>(queryKey, (prev) =>
          prev
            ? {
                bookmarks: prev.bookmarks.map((item) =>
                  item.id === updatedBm.id ? updatedBm : item,
                ),
              }
            : prev,
        );
      }
      store.notifyBookmarksChanged();
      void queryClient.invalidateQueries({ queryKey: ["chat-navigator-bookmarks"] });
      toast.show(copy.toastBookmarkSaved, { variant: "success", durationMs: 1800 });
    },
    onError() {
      toast.error(copy.toastBookmarkFailed);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => deleteBookmark({ id }),
    onSuccess(_res, deletedId) {
      setEditingId((prev) => (prev === deletedId ? null : prev));
      queryClient.setQueryData<{ bookmarks: BookmarkItem[] }>(queryKey, (prev) =>
        prev
          ? { bookmarks: prev.bookmarks.filter((item) => item.id !== deletedId) }
          : prev,
      );
      store.notifyBookmarksChanged();
      void queryClient.invalidateQueries({ queryKey: ["chat-navigator-bookmarks"] });
      toast.show(copy.toastBookmarkDeleted, { variant: "info", durationMs: 1800 });
    },
    onError() {
      toast.error(copy.toastBookmarkFailed);
    },
  });

  const updateMutateRef = useRef(updateMutation.mutate);
  updateMutateRef.current = updateMutation.mutate;
  const deleteMutateRef = useRef(deleteMutation.mutate);
  deleteMutateRef.current = deleteMutation.mutate;

  const bookmarks = query.data?.bookmarks ?? [];

  useEffect(() => {
    onBookmarkCountChange?.(bookmarks.length);
  }, [bookmarks.length, onBookmarkCountChange]);

  const allTags = useMemo(() => {
    const tagSet = new Set<TagText>();
    for (const bm of bookmarks) {
      for (const tag of bm.tags) {
        if (tag.trim()) tagSet.add(tag.trim());
      }
    }
    return [...tagSet].sort((a, b) => a.localeCompare(b));
  }, [bookmarks]);

  const filteredBookmarks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return bookmarks.filter((bm) => {
      if (selectedTag && !bm.tags.includes(selectedTag)) return false;
      if (!q) return true;
      return (
        bm.promptText.toLowerCase().includes(q) ||
        bm.replySnippet.toLowerCase().includes(q) ||
        bm.note.toLowerCase().includes(q) ||
        bm.workspaceName.toLowerCase().includes(q) ||
        bm.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [bookmarks, searchQuery, selectedTag]);

  const [visibleCount, setVisibleCount] = useState(BOOKMARKS_PAGE_SIZE);
  useEffect(() => {
    setVisibleCount(BOOKMARKS_PAGE_SIZE);
  }, [effectiveScope, searchQuery, selectedTag, currentAgentId]);

  const visibleBookmarks = useMemo(
    () => filteredBookmarks.slice(0, visibleCount),
    [filteredBookmarks, visibleCount],
  );
  const remainingBookmarksCount = Math.max(0, filteredBookmarks.length - visibleBookmarks.length);

  const handleToggleEdit = useCallback((bmId: string) => {
    setEditingId((prev) => (prev === bmId ? null : bmId));
  }, []);

  const handleCancelEdit = useCallback(() => {
    setEditingId(null);
  }, []);

  const handleCommitEdit = useCallback((id: string, note: string, tags: string[]) => {
    updateMutateRef.current({ id, note, tags });
  }, []);

  const handleDelete = useCallback((id: string) => {
    deleteMutateRef.current(id);
  }, []);

  const handleJump = useCallback(
    (bm: BookmarkItem) => {
      const targetAgentId = getJumpablePaseoAgentId(bm);
      if (!targetAgentId) return;
      if (targetAgentId === currentAgentId && (bm.promptText.trim().length > 0 || bm.turnIndex > 0)) {
        const outlineMeta = store.getOutlineMeta(targetAgentId);
        const outlineSnapshot = store.getOutlineSnapshot(targetAgentId);
        const shouldWarnOnMiss =
          !navigation?.openAgent || store.getLastActiveAgentId() === targetAgentId;
        const res = scrollToTurnInChat({
          turnIndex: bm.turnIndex,
          totalTurns: outlineSnapshot?.totalTurns ?? outlineMeta.totalTurns,
          hasOlder: outlineSnapshot?.hasOlder ?? outlineMeta.hasOlder,
          userMessageId: bm.userMessageId,
          promptText: bm.promptText,
          turnTimestamp: bm.turnTimestamp,
          outlineSnapshot,
          accentColor: theme.colors.accent,
          onSeekResult: (seekResult) => {
            if (seekResult === "not_found" && shouldWarnOnMiss) {
              toast.show(copy.toastScrollNotFound, { variant: "warning", durationMs: 2600 });
            }
          },
        });
        if (res === "scrolled" || res === "seeking") return;
        if (res === "unsupported") {
          toast.show(copy.toastWebOnlyScroll, { variant: "info", durationMs: 2200 });
          return;
        }
        if (res === "not_found" && shouldWarnOnMiss) {
          toast.show(copy.toastScrollNotFound, { variant: "warning", durationMs: 2600 });
          return;
        }
      }
      if (navigation?.openAgent) {
        navigation.openAgent({
          agentId: targetAgentId,
          ...(navigation.supportsFocusHost ? { focusHost: true } : {}),
        });
      } else if (typeof openExternalUrl === "function" && hostId) {
        void openExternalUrl(
          `paseo://h/${encodeURIComponent(hostId)}/agent/${encodeURIComponent(targetAgentId)}`,
        ).catch(() => {
          // Host declined deep link.
        });
      }
    },
    [copy, currentAgentId, hostId, navigation, store, theme.colors.accent, toast],
  );

  const handleCopy = useCallback(
    (bm: BookmarkItem) => {
      const combined = bm.replySnippet
        ? `${bm.promptText}\n\n---\n${bm.replySnippet}`
        : bm.promptText;
      void copyText(combined)
        .then(() => {
          toast.show(copy.toastCopied, { variant: "success", durationMs: 1600 });
        })
        .catch(() => {
          toast.error(copy.toastCopyFailed);
        });
    },
    [copy, toast],
  );

  const hasOpenAgent = Boolean(
    navigation?.openAgent || (typeof openExternalUrl === "function" && hostId),
  );

  return (
    <View style={{ flex: 1 }}>
      {/* Scope Switch & Search */}
      <View
        style={{
          paddingHorizontal: 10,
          paddingTop: 8,
          paddingBottom: 8,
          gap: 7,
          borderBottomWidth: 1,
          borderBottomColor: theme.colors.border,
        }}
      >
        <View style={{ flexDirection: "row", gap: 6 }}>
          <Pressable
            accessibilityRole="button"
            disabled={!currentAgentId}
            onPress={() => setScope("current")}
            style={{
              flex: 1,
              paddingVertical: 5,
              borderRadius: 7,
              borderWidth: 1,
              borderColor:
                effectiveScope === "current" ? theme.colors.accent : theme.colors.border,
              backgroundColor:
                effectiveScope === "current" ? theme.colors.accent : theme.colors.surface1,
              alignItems: "center",
              opacity: currentAgentId ? 1 : 0.45,
            }}
          >
            <Text
              style={{
                fontSize: 11,
                fontWeight: "600",
                color:
                  effectiveScope === "current"
                    ? theme.colors.accentForeground
                    : theme.colors.foreground,
              }}
            >
              {copy.scopeCurrentChat}
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            onPress={() => setScope("all")}
            style={{
              flex: 1,
              paddingVertical: 5,
              borderRadius: 7,
              borderWidth: 1,
              borderColor: effectiveScope === "all" ? theme.colors.accent : theme.colors.border,
              backgroundColor:
                effectiveScope === "all" ? theme.colors.accent : theme.colors.surface1,
              alignItems: "center",
            }}
          >
            <Text
              style={{
                fontSize: 11,
                fontWeight: "600",
                color:
                  effectiveScope === "all"
                    ? theme.colors.accentForeground
                    : theme.colors.foreground,
              }}
            >
              {copy.scopeAllBookmarks}
            </Text>
          </Pressable>
        </View>

        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            paddingHorizontal: 8,
            height: 32,
            borderRadius: 8,
            borderWidth: 1,
            borderColor: theme.colors.border,
            backgroundColor: theme.colors.surface1,
          }}
        >
          <Icon name="Search" size={13} color={theme.colors.foregroundMuted} />
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder={copy.filterBookmarksPlaceholder}
            placeholderTextColor={theme.colors.foregroundMuted}
            style={{
              flex: 1,
              fontSize: 12,
              color: theme.colors.foreground,
              paddingVertical: 0,
            }}
          />
          {searchQuery.length > 0 ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => setSearchQuery("")}
              style={{ padding: 2 }}
            >
              <Icon name="X" size={13} color={theme.colors.foregroundMuted} />
            </Pressable>
          ) : null}
        </View>

        {allTags.length > 0 ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5 }}>
            <Pressable
              accessibilityRole="button"
              onPress={() => setSelectedTag(null)}
              style={{
                paddingHorizontal: 7,
                paddingVertical: 3,
                borderRadius: 999,
                borderWidth: 1,
                borderColor: selectedTag === null ? theme.colors.accent : theme.colors.border,
                backgroundColor:
                  selectedTag === null ? theme.colors.surface2 : theme.colors.surface1,
              }}
            >
              <Text
                style={{
                  fontSize: 10,
                  fontWeight: "600",
                  color:
                    selectedTag === null ? theme.colors.accent : theme.colors.foregroundMuted,
                }}
              >
                {copy.allTagsLabel}
              </Text>
            </Pressable>
            {allTags.map((tag) => {
              const active = selectedTag === tag;
              return (
                <Pressable
                  key={tag}
                  accessibilityRole="button"
                  onPress={() => setSelectedTag(active ? null : tag)}
                  style={{
                    paddingHorizontal: 7,
                    paddingVertical: 3,
                    borderRadius: 999,
                    borderWidth: 1,
                    borderColor: active ? theme.colors.accent : theme.colors.border,
                    backgroundColor: active ? theme.colors.surface2 : theme.colors.surface1,
                  }}
                >
                  <Text
                    style={{
                      fontSize: 10,
                      fontWeight: "600",
                      color: active ? theme.colors.accent : theme.colors.foregroundMuted,
                    }}
                  >
                    #{tag}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}
      </View>

      {/* Bookmarks List */}
      {query.isLoading && !query.data ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <Loading />
        </View>
      ) : (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{
            padding: 10,
            gap: 8,
          }}
        >
          {filteredBookmarks.length === 0 ? (
            <View style={{ alignItems: "center", paddingVertical: 32, gap: 6, paddingHorizontal: 12 }}>
              <Icon name="Bookmark" size={20} color={theme.colors.foregroundMuted} />
              <Text
                style={{
                  fontSize: 12,
                  lineHeight: 18,
                  color: theme.colors.foregroundMuted,
                  textAlign: "center",
                }}
              >
                {effectiveScope === "current"
                  ? copy.emptyBookmarksCurrent
                  : copy.emptyBookmarksAll}
              </Text>
            </View>
          ) : (
            <>
              {visibleBookmarks.map((bm) => (
                <BookmarkRow
                  key={bm.id}
                  bm={bm}
                  isEditing={editingId === bm.id}
                  canJump={Boolean(hasOpenAgent && getJumpablePaseoAgentId(bm))}
                  theme={theme}
                  copy={copy}
                  onJump={handleJump}
                  onCopy={handleCopy}
                  onToggleEdit={handleToggleEdit}
                  onCancelEdit={handleCancelEdit}
                  onCommitEdit={handleCommitEdit}
                  onDelete={handleDelete}
                />
              ))}
              {remainingBookmarksCount > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setVisibleCount((c) => c + BOOKMARKS_PAGE_SIZE)}
                  style={{
                    paddingVertical: 8,
                    paddingHorizontal: 12,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor: theme.colors.border,
                    backgroundColor: theme.colors.surface1,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Text
                    style={{
                      fontSize: 11,
                      fontWeight: "600",
                      color: theme.colors.accent,
                    }}
                  >
                    {copy.showMoreBookmarks(remainingBookmarksCount)}
                  </Text>
                </Pressable>
              ) : null}
            </>
          )}
        </ScrollView>
      )}
    </View>
  );
}

export function createNavigatorPanel(store: ChatNavigatorStore) {
  return function NavigatorPanel({
    host,
    workspaceId,
    theme,
    navigation,
    tab,
  }: PluginWorkspacePanelProps) {
    const toast = useToast();
    const { setTitle } = tab;
    const [outlineCount, setOutlineCount] = useState(0);
    const [bookmarksCount, setBookmarksCount] = useState(0);

    useEffect(() => {
      store.registerTheme(theme);
    }, [theme]);

    useEffect(() => store.registerToast(toast), [toast]);

    useEffect(() => {
      store.markActiveWorkspace(workspaceId);
    }, [workspaceId]);

    const subscribeSettings = useCallback(
      (onChange: () => void) => store.subscribeSettings(onChange),
      [],
    );
    const getSettings = useCallback(() => store.getSettings(), []);
    useSyncExternalStore(subscribeSettings, getSettings);

    const subscribeUi = useCallback((onChange: () => void) => store.subscribeUi(onChange), []);
    const getUiRev = useCallback(() => store.getUiRevision(), []);
    useSyncExternalStore(subscribeUi, getUiRev);

    const copy = store.getCopy();
    const workspaceName =
      useWorkspace(workspaceId, (ws) => ws.title || ws.name) ?? "Workspace";

    const workspaceAgents = useAgents({
      where: (a) => {
        const archivedAt = (a as typeof a & { archivedAt?: string | null }).archivedAt;
        return a.workspaceId === workspaceId && !a.background && !archivedAt;
      },
      orderBy: ["lastActivityAt", "desc"],
    });

    const preferredTab = store.getPreferredTab();
    const [activeTab, setActiveTab] = useState<NavigatorTab>(preferredTab);
    const [manualAgentId, setManualAgentId] = useState<NullableText>(null);

    useEffect(() => {
      setActiveTab(preferredTab);
    }, [preferredTab]);

    const storeActiveAgentId = store.getActiveAgentForWorkspace(workspaceId);
    const prevStoreActiveAgentIdRef = useRef<string | null>(storeActiveAgentId);

    // Clear manual picker override whenever switching workspaces or switching active agent tabs.
    useEffect(() => {
      setManualAgentId(null);
      prevStoreActiveAgentIdRef.current = store.getActiveAgentForWorkspace(workspaceId);
    }, [workspaceId]);

    useEffect(() => {
      const prev = prevStoreActiveAgentIdRef.current;
      prevStoreActiveAgentIdRef.current = storeActiveAgentId;
      if (storeActiveAgentId && storeActiveAgentId !== prev && storeActiveAgentId !== manualAgentId) {
        setManualAgentId(null);
      }
    }, [storeActiveAgentId, manualAgentId]);

    const selectedAgentId = useMemo(() => {
      const ids = new Set(workspaceAgents.map((ref) => ref.id));
      if (manualAgentId && ids.has(manualAgentId)) return manualAgentId;
      if (storeActiveAgentId && ids.has(storeActiveAgentId)) return storeActiveAgentId;
      return workspaceAgents[0]?.id ?? storeActiveAgentId ?? null;
    }, [manualAgentId, storeActiveAgentId, workspaceAgents]);

    const isImplicitFallback = useMemo(() => {
      if (!selectedAgentId) return false;
      const ids = new Set(workspaceAgents.map((ref) => ref.id));
      if (manualAgentId && ids.has(manualAgentId)) return false;
      if (storeActiveAgentId && (ids.has(storeActiveAgentId) || selectedAgentId === storeActiveAgentId)) {
        return false;
      }
      return true;
    }, [manualAgentId, selectedAgentId, storeActiveAgentId, workspaceAgents]);

    // Preserve cached outlineSnapshot across Outline <-> Bookmarks tab switches;
    // only clear when switching agents or unmounting the whole NavigatorPanel.
    const prevSelectedAgentIdRef = useRef<string | null>(selectedAgentId);
    useEffect(() => {
      const prev = prevSelectedAgentIdRef.current;
      prevSelectedAgentIdRef.current = selectedAgentId;
      if (prev && prev !== selectedAgentId) {
        store.clearOutlineSnapshot(prev);
      }
    }, [selectedAgentId]);

    useEffect(() => {
      return () => {
        const current = prevSelectedAgentIdRef.current;
        if (current) {
          store.clearOutlineSnapshot(current);
        }
      };
    }, []);

    const handleSelectTab = (tab: NavigatorTab) => {
      setActiveTab(tab);
      store.setPreferredTab(tab);
    };

    const handleSelectAgent = useCallback(
      (id: string) => {
        setManualAgentId(id);
        store.markActiveAgent(id, workspaceId);
      },
      [workspaceId],
    );

    const activeCount =
      activeTab === "outline" ? (selectedAgentId ? outlineCount : 0) : bookmarksCount;

    useEffect(() => {
      if (activeCount > 0) {
        setTitle(`${copy.panelTitle} (${activeCount})`);
      } else {
        setTitle(null);
      }
    }, [activeCount, copy.panelTitle, setTitle]);

    return (
      <View {...WEB_TS_IGNORE_PROPS} style={{ flex: 1, backgroundColor: theme.colors.surface0 }}>
        {/* V5 Compact Fluid Spring Segmented Tab Bar */}
        <View
          style={{
            paddingHorizontal: 10,
            paddingVertical: 8,
            borderBottomWidth: 1,
            borderBottomColor: theme.colors.border,
            backgroundColor: theme.colors.surface0,
          }}
        >
          <FluidSegmentedControl<NavigatorTab>
            theme={theme}
            fullWidth
            size="sm"
            value={activeTab}
            onChange={handleSelectTab}
            options={[
              { value: "outline", icon: "ListTree", label: copy.tabOutline },
              {
                value: "bookmarks",
                icon: "Star",
                label:
                  bookmarksCount > 0 ? `${copy.tabBookmarks} (${bookmarksCount})` : copy.tabBookmarks,
              },
            ]}
          />
        </View>

        {/* Agent Switcher Strip (when workspace has multiple agents) */}
        {activeTab === "outline" && workspaceAgents.length > 1 ? (
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              alignItems: "center",
              gap: 5,
              paddingHorizontal: 10,
              paddingVertical: 7,
              borderBottomWidth: 1,
              borderBottomColor: theme.colors.border,
              backgroundColor: theme.colors.surface0,
            }}
          >
            {workspaceAgents.map((ref) => (
              <AgentPickerChip
                key={ref.id}
                agentRef={ref}
                selected={ref.id === selectedAgentId}
                onSelect={handleSelectAgent}
                theme={theme}
                copy={copy}
              />
            ))}
          </View>
        ) : null}

        {/* Active Tab Content */}
        {activeTab === "outline" ? (
          selectedAgentId ? (
            <OutlineTabView
              key={selectedAgentId}
              agentId={selectedAgentId}
              workspaceId={workspaceId}
              workspaceName={workspaceName}
              isImplicitFallback={isImplicitFallback}
              onExplicitSelect={() => handleSelectAgent(selectedAgentId)}
              theme={theme}
              copy={copy}
              store={store}
              onTurnCountChange={setOutlineCount}
            />
          ) : (
            <View
              style={{
                flex: 1,
                alignItems: "center",
                justifyContent: "center",
                padding: 20,
                gap: 8,
              }}
            >
              <Icon name="ListTree" size={24} color={theme.colors.foregroundMuted} />
              <Text
                style={{
                  fontSize: 13,
                  fontWeight: "600",
                  color: theme.colors.foreground,
                  textAlign: "center",
                }}
              >
                {copy.noAgentInWorkspace}
              </Text>
              <Text
                style={{
                  fontSize: 12,
                  lineHeight: 18,
                  color: theme.colors.foregroundMuted,
                  textAlign: "center",
                }}
              >
                {copy.noAgentHint}
              </Text>
            </View>
          )
        ) : (
          <BookmarksTabView
            currentAgentId={selectedAgentId}
            hostId={host?.id}
            theme={theme}
            copy={copy}
            store={store}
            navigation={navigation}
            onBookmarkCountChange={setBookmarksCount}
          />
        )}
      </View>
    );
  };
}
