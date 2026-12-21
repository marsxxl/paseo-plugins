import type { PluginAgentSnapshot } from "@getpaseo/plugin";
import {
  type AgentRef,
  type PluginHostProps,
  type PluginScreenProps,
  useAgent,
  useAgents,
} from "@getpaseo/plugin/client";
import { copyText, Icon, Modal, ScrollView, TextInput, useToast } from "@getpaseo/plugin/client/ui";
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  ActivityIndicator,
  type LayoutChangeEvent,
  Pressable,
  Text,
  View,
} from "react-native";
import {
  BACKGROUND_PRESETS,
  type BackgroundPresetId,
  type BackgroundPresetMeta,
  type CardTheme,
  copyImageLocalRpc,
  MAX_SHARE_IMAGE_HEIGHT_PX,
  MODE_DEFAULT_PADDING,
  MODE_DEFAULT_WIDTH,
  type RenderShareImageInput,
  renderShareImageRpc,
  saveImageLocalRpc,
  type ShareMessage,
  type ShareMode,
} from "../shared/contracts";
import { buildConversationMarkdown } from "../shared/conversation-markdown";
import { truncateCodePoints } from "../shared/text-utils";
import { makeSafeDownloadFilename, parsePngShareMeta } from "./binary";
import { LiveCardPreview } from "./live-card-preview";
import {
  FluidSegmentedControl,
  getOpticalCardStyle,
  getOpticalPillShadow,
  getOpticalStudioWellStyle,
  isDarkHostTheme,
  webStyle,
} from "./optical-ui";
import { PaddingSlider } from "./padding-slider";
import type { ShareAgentHint, ShareModalStore, WorkspaceAgentSummary } from "./share-store";
import {
  type ClientConversationSnapshot,
  fetchConversationDirect,
} from "./timeline-client";
import {
  getLatestChatTurnKey,
  getMessageTurnKey,
  resolveTargetTurnIndex,
  selectMessageIdsForTurnKey,
  shouldLoadOlderHistoryForTarget,
  type TurnTargetHint,
} from "./turn-matcher";
import {
  copyPngPromiseInBrowser,
  downloadPngBytesInBrowser,
  ensureShareMotionStyles,
  isElementVisibleInDom,
  isLocalLoopbackWebHost,
  isWebPlatform,
  scheduleAfterPaint,
  type ShareToastVariant,
  showCenterWebToast,
} from "./web";

const WEB_PRESERVE_ROOT_PROPS: Record<string, unknown> = isWebPlatform()
  ? { dataSet: { tsIgnore: "1", pfdIgnore: "1" } }
  : {};

type SelectionPreset = "targetTurn" | "lastAssistant" | "lastTurn" | "assistantOnly" | "all";

function formatShortTime(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function selectMessageIdsByPreset(
  messages: readonly ShareMessage[],
  preset: SelectionPreset,
  includeReasoning: boolean,
  includeTools: boolean,
): Set<string> {
  const allowed = messages.filter((m) => {
    if (m.role === "reasoning" && !includeReasoning) return false;
    if (m.role === "tool" && !includeTools) return false;
    return true;
  });

  if (allowed.length === 0) return new Set();

  if (preset === "all") {
    return new Set(allowed.map((m) => m.id));
  }

  if (preset === "assistantOnly") {
    const ai = allowed.filter((m) => m.role === "assistant");
    return new Set((ai.length > 0 ? ai : allowed).map((m) => m.id));
  }

  if (preset === "lastAssistant") {
    for (let i = allowed.length - 1; i >= 0; i -= 1) {
      if (allowed[i].role === "assistant") {
        return new Set([allowed[i].id]);
      }
    }
    return new Set([allowed[allowed.length - 1].id]);
  }

  const latestTurnKey = getLatestChatTurnKey(allowed);
  if (latestTurnKey) {
    const turnItems = allowed.filter((m) => getMessageTurnKey(m) === latestTurnKey);
    if (turnItems.length > 0) {
      return new Set(turnItems.map((m) => m.id));
    }
  }
  const maxTurn = allowed.reduce((acc, m) => Math.max(acc, m.turnIndex), 0);
  const turnItems = allowed.filter((m) => m.turnIndex === maxTurn);
  return new Set((turnItems.length > 0 ? turnItems : [allowed[allowed.length - 1]]).map((m) => m.id));
}

function estimateExportHeightPx(messages: readonly ShareMessage[], mode: ShareMode): number {
  const charsPerLine = mode === "conversation" ? 28 : 54;
  let est = 260;
  for (const msg of messages) {
    const text = msg.text;
    let explicitBreaks = 0;
    for (let i = 0; i < text.length; i += 1) {
      if (text.charCodeAt(i) === 10) explicitBreaks += 1;
    }
    const wrappedLines = Math.ceil(text.length / charsPerLine);
    const lines = Math.max(1, explicitBreaks + Math.ceil(wrappedLines * 0.72));
    est += 44 + lines * 26;
    if (msg.todoItems && msg.todoItems.length > 0) {
      est += 48 + msg.todoItems.length * 24;
    }
  }
  return est;
}

function roleBadgeLabel(role: ShareMessage["role"]): string {
  switch (role) {
    case "user":
      return "你";
    case "assistant":
      return "AI";
    case "reasoning":
      return "思考";
    case "tool":
      return "工具";
  }
}

function BackgroundSwatch({
  preset,
  selected,
  theme,
  onPress,
}: {
  preset: BackgroundPresetMeta;
  selected: boolean;
  theme: PluginHostProps["theme"];
  onPress: () => void;
}) {
  const isNone = preset.id === "none";
  const dark = isDarkHostTheme(theme);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`背景 ${preset.labelZh}`}
      style={({ pressed }) => [
        {
          width: 30,
          height: 30,
          borderRadius: 9,
          padding: 2,
          borderWidth: selected ? 1.5 : 1,
          borderColor: selected ? theme.colors.accent : theme.colors.border,
          alignItems: "center",
          justifyContent: "center",
          transform: [{ scale: pressed ? 0.93 : 1 }],
        },
        selected
          ? webStyle({
              boxShadow: dark
                ? "0 0 0 3px rgba(96, 165, 250, 0.22)"
                : "0 0 0 3px rgba(37, 99, 235, 0.14)",
              cursor: "pointer",
              transition: "transform 130ms ease, box-shadow 150ms ease",
            })
          : webStyle({
              cursor: "pointer",
              transition: "transform 130ms ease, box-shadow 150ms ease",
            }),
      ]}
    >
      <View
        style={{
          width: "100%",
          height: "100%",
          borderRadius: 6,
          overflow: "hidden",
          backgroundColor: isNone ? theme.colors.surface0 : preset.swatchPrimary,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {isNone ? (
          <View
            style={{
              width: 24,
              height: 1.8,
              backgroundColor: theme.colors.foregroundMuted,
              transform: [{ rotate: "-45deg" }],
              opacity: 0.7,
            }}
          />
        ) : (
          <>
            <View
              style={{
                position: "absolute",
                top: -4,
                right: -4,
                width: 18,
                height: 18,
                borderRadius: 9,
                backgroundColor: preset.swatchSecondary,
                opacity: 0.85,
              }}
            />
            {preset.swatchAccent ? (
              <View
                style={{
                  position: "absolute",
                  bottom: -6,
                  left: -4,
                  width: 16,
                  height: 16,
                  borderRadius: 8,
                  backgroundColor: preset.swatchAccent,
                  opacity: 0.65,
                }}
              />
            ) : null}
          </>
        )}
        {selected && !isNone ? (
          <Icon
            name="Check"
            size={13}
            color={preset.isDarkBackdrop ? "#ffffff" : "#111827"}
          />
        ) : null}
      </View>
    </Pressable>
  );
}

function SmallChip({
  label,
  active,
  disabled,
  theme,
  onPress,
}: {
  label: string;
  active?: boolean;
  disabled?: boolean;
  theme: PluginHostProps["theme"];
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      style={{
        paddingHorizontal: 9,
        paddingVertical: 4,
        borderRadius: 7,
        backgroundColor: active ? theme.colors.accent : theme.colors.surface1,
        borderWidth: 1,
        borderColor: active ? theme.colors.accent : theme.colors.border,
        opacity: disabled ? 0.55 : 1,
      }}
    >
      <Text
        style={{
          fontSize: 11.5,
          fontWeight: "500",
          color: active ? theme.colors.accentForeground : theme.colors.foreground,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const WorkspaceAgentRefChip = memo(function WorkspaceAgentRefChip({
  agentRef,
  index,
  active,
  theme,
  onSelect,
}: {
  agentRef: AgentRef;
  index: number;
  active: boolean;
  theme: PluginHostProps["theme"];
  onSelect: (id: string, hint: ShareAgentHint) => void;
}) {
  const agent = useAgent(agentRef);
  const label = truncateCodePoints(
    agent?.title?.trim() || agent?.model || agent?.provider || `对话 ${index + 1}`,
    18,
  );
  return (
    <SmallChip
      label={label}
      active={active}
      theme={theme}
      onPress={() =>
        onSelect(agentRef.id, {
          title: agent?.title ?? null,
          provider: agent?.provider ?? null,
          model: agent?.model ?? null,
        })
      }
    />
  );
});

const WorkspaceAgentSwitcher = memo(function WorkspaceAgentSwitcher({
  workspaceId,
  activeAgentId,
  fallbackAgents,
  theme,
  onSelectAgent,
}: {
  workspaceId: string | null;
  activeAgentId: string;
  fallbackAgents: readonly WorkspaceAgentSummary[];
  theme: PluginHostProps["theme"];
  onSelectAgent: (id: string, hint: ShareAgentHint) => void;
}) {
  const query = useMemo(
    () =>
      workspaceId
        ? {
            where: (a: PluginAgentSnapshot) => !a.background && a.workspaceId === workspaceId,
            orderBy: ["lastActivityAt", "desc"] as const,
          }
        : { where: () => false },
    [workspaceId],
  );
  const liveAgentRefs = useAgents(query);

  if (liveAgentRefs.length > 1) {
    return (
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Text style={{ fontSize: 11.5, color: theme.colors.foregroundMuted, flexShrink: 0 }}>
          切换对话：
        </Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ flexGrow: 0, flexShrink: 1 }}
          contentContainerStyle={{ flexDirection: "row", alignItems: "center", gap: 6 }}
        >
          {liveAgentRefs.map((ref, idx) => (
            <WorkspaceAgentRefChip
              key={ref.id}
              agentRef={ref}
              index={idx}
              active={ref.id === activeAgentId}
              theme={theme}
              onSelect={onSelectAgent}
            />
          ))}
        </ScrollView>
      </View>
    );
  }

  if (fallbackAgents.length <= 1) {
    return null;
  }

  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      <Text style={{ fontSize: 11.5, color: theme.colors.foregroundMuted, flexShrink: 0 }}>
        切换对话：
      </Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ flexGrow: 0, flexShrink: 1 }}
        contentContainerStyle={{ flexDirection: "row", alignItems: "center", gap: 6 }}
      >
        {fallbackAgents.map((ag, idx) => {
          const label = truncateCodePoints(
            ag.title?.trim() || ag.model || ag.provider || `对话 ${idx + 1}`,
            18,
          );
          return (
            <SmallChip
              key={ag.id}
              label={label}
              active={ag.id === activeAgentId}
              theme={theme}
              onPress={() =>
                onSelectAgent(ag.id, {
                  title: ag.title,
                  provider: ag.provider,
                  model: ag.model,
                })
              }
            />
          );
        })}
      </ScrollView>
    </View>
  );
});

const MessagePickerList = memo(function MessagePickerList({
  visibleMessages,
  selectedIds,
  theme,
  onToggleMessageId,
}: {
  visibleMessages: readonly ShareMessage[];
  selectedIds: ReadonlySet<string>;
  theme: PluginHostProps["theme"];
  onToggleMessageId: (id: string) => void;
}) {
  return (
    <ScrollView
      style={{ maxHeight: 170 }}
      contentContainerStyle={{ gap: 6 }}
      showsVerticalScrollIndicator
    >
      {visibleMessages.map((msg) => {
        const checked = selectedIds.has(msg.id);
        const timeStr = formatShortTime(msg.timestamp);
        return (
          <Pressable
            key={msg.id}
            onPress={() => onToggleMessageId(msg.id)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked }}
            style={{
              flexDirection: "row",
              alignItems: "flex-start",
              gap: 8,
              paddingHorizontal: 10,
              paddingVertical: 7,
              borderRadius: 8,
              backgroundColor: checked ? theme.colors.surface0 : "transparent",
              borderWidth: 1,
              borderColor: checked ? theme.colors.accent : theme.colors.border,
            }}
          >
            <View
              style={{
                width: 16,
                height: 16,
                marginTop: 2,
                borderRadius: 4,
                borderWidth: 1.5,
                borderColor: checked ? theme.colors.accent : theme.colors.border,
                backgroundColor: checked ? theme.colors.accent : "transparent",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {checked ? (
                <Icon name="Check" size={11} color={theme.colors.accentForeground} />
              ) : null}
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Text
                  style={{
                    fontSize: 11,
                    fontWeight: "700",
                    color:
                      msg.role === "assistant"
                        ? theme.colors.accent
                        : theme.colors.foregroundMuted,
                  }}
                >
                  {roleBadgeLabel(msg.role)}
                </Text>
                {timeStr ? (
                  <Text style={{ fontSize: 11, color: theme.colors.foregroundMuted }}>
                    {timeStr}
                  </Text>
                ) : null}
              </View>
              <Text
                numberOfLines={2}
                style={{
                  fontSize: 12.5,
                  lineHeight: 17,
                  color: theme.colors.foreground,
                }}
              >
                {msg.preview}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </ScrollView>
  );
});

function ShareModalBody({
  agentId,
  workspaceId,
  hint,
  targetTurn,
  requestSeq,
  store,
  theme,
  layout,
  rootElementId,
  onDone,
}: {
  agentId: string;
  workspaceId: string | null;
  hint: ShareAgentHint | null;
  targetTurn?: TurnTargetHint | null;
  requestSeq: number;
  store: ShareModalStore;
  theme: PluginHostProps["theme"];
  layout: PluginHostProps["layout"];
  rootElementId?: string;
  onDone?: () => void;
}) {
  const toast = useToast();
  const notifyToast = useCallback(
    (message: string, variant: ShareToastVariant = "info") => {
      if (showCenterWebToast(message, { variant, theme })) {
        return;
      }
      if (variant === "error") {
        toast.error(message);
      } else {
        toast.show(message, { variant });
      }
    },
    [theme, toast],
  );
  const defaults = store.getSettings();

  const [activeAgentId, setActiveAgentId] = useState(agentId);
  const [activeHint, setActiveHint] = useState<ShareAgentHint | null>(hint);
  const [switchedAtSeq, setSwitchedAtSeq] = useState<number | null>(null);
  const [resolvedTargetTurnKey, setResolvedTargetTurnKey] = useState<string | null>(null);
  const resolvedTargetTurnKeyRef = useRef<string | null>(null);
  resolvedTargetTurnKeyRef.current = resolvedTargetTurnKey;
  const resolvedTargetAnchorIdsRef = useRef<readonly string[]>([]);
  const fallbackWorkspaceAgents = useMemo(
    () => store.getAgentsForWorkspace(workspaceId),
    [store, workspaceId, requestSeq],
  );

  const effectiveTargetTurn =
    switchedAtSeq === requestSeq || activeAgentId !== agentId ? null : (targetTurn ?? null);

  const hintTitle = hint?.title ?? null;
  const hintProvider = hint?.provider ?? null;
  const hintModel = hint?.model ?? null;

  useEffect(() => {
    setActiveAgentId(agentId);
    setActiveHint((prev) => {
      if (hintTitle === null && hintProvider === null && hintModel === null) {
        return prev === null ? prev : null;
      }
      if (
        prev &&
        (prev.title ?? null) === hintTitle &&
        (prev.provider ?? null) === hintProvider &&
        (prev.model ?? null) === hintModel
      ) {
        return prev;
      }
      return { title: hintTitle, provider: hintProvider, model: hintModel };
    });
  }, [agentId, hintTitle, hintProvider, hintModel, requestSeq]);

  const activeHintTitle = activeHint?.title ?? null;
  const activeHintProvider = activeHint?.provider ?? null;
  const activeHintModel = activeHint?.model ?? null;

  const [loadingConversation, setLoadingConversation] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [conversationError, setConversationError] = useState<string | null>(null);
  const [conversation, setConversation] = useState<ClientConversationSnapshot | null>(null);

  const [cardTitle, setCardTitle] = useState(hint?.title ?? "");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [activePreset, setActivePreset] = useState<SelectionPreset | null>(
    defaults.defaultMode === "conversation" ? "lastTurn" : "lastAssistant",
  );
  const [pickerExpanded, setPickerExpanded] = useState(false);

  const [mode, setMode] = useState<ShareMode>(defaults.defaultMode);
  const [cardTheme, setCardTheme] = useState<CardTheme>(defaults.defaultTheme);
  const [background, setBackground] = useState<BackgroundPresetId>(defaults.defaultBackground);
  const [padding, setPadding] = useState<number>(() =>
    defaults.defaultMode === "conversation" &&
    defaults.defaultPadding === MODE_DEFAULT_PADDING.post
      ? MODE_DEFAULT_PADDING.conversation
      : defaults.defaultPadding,
  );
  const [scale, setScale] = useState<number>(defaults.defaultScale);
  const [maskPaths, setMaskPaths] = useState<boolean>(defaults.defaultMaskPaths);
  const [showMetaFooter, setShowMetaFooter] = useState<boolean>(defaults.defaultShowMetaFooter);
  const [includeReasoning, setIncludeReasoning] = useState(false);
  const [includeTools, setIncludeTools] = useState(false);

  const [copying, setCopying] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [mdCopied, setMdCopied] = useState(false);
  const [copyDone, setCopyDone] = useState(false);
  const [exportDone, setExportDone] = useState(false);
  const [sheenSlot, setSheenSlot] = useState<"" | "a" | "b">("");
  const doneTimersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());

  const scheduleModalTimer = useCallback((fn: () => void, ms: number) => {
    const t = setTimeout(() => {
      doneTimersRef.current.delete(t);
      if (mountedRef.current) fn();
    }, ms);
    doneTimersRef.current.add(t);
    return t;
  }, []);

  useEffect(() => {
    if (isWebPlatform()) ensureShareMotionStyles();
    return () => {
      for (const t of doneTimersRef.current) clearTimeout(t);
      doneTimersRef.current.clear();
    };
  }, []);
  const [truncationNotice, setTruncationNotice] = useState<{
    measuredHeight: number;
    maxHeight: number;
  } | null>(null);
  const [previewViewportWidth, setPreviewViewportWidth] = useState(520);

  const mountedRef = useRef(true);
  const activeAgentIdRef = useRef(activeAgentId);
  activeAgentIdRef.current = activeAgentId;
  const includeReasoningRef = useRef(includeReasoning);
  includeReasoningRef.current = includeReasoning;
  const includeToolsRef = useRef(includeTools);
  includeToolsRef.current = includeTools;
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const conversationRef = useRef(conversation);
  conversationRef.current = conversation;
  const busyRef = useRef(false);
  const loadGenRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  /** Caches the rendered export PNG bytes per config key so repeated Copy/Export is 0ms. */
  const exportCacheRef = useRef<{ key: string; bytes: Uint8Array } | null>(null);

  // Reset style controls only when opening a new modal session (`requestSeq` changes),
  // preserving the user's chosen style when switching agents inside the same modal.
  useEffect(() => {
    const latestDefaults = store.getSettings();
    modeRef.current = latestDefaults.defaultMode;
    setMode(latestDefaults.defaultMode);
    setCardTheme(latestDefaults.defaultTheme);
    setBackground(latestDefaults.defaultBackground);
    setPadding(
      latestDefaults.defaultMode === "conversation" &&
        latestDefaults.defaultPadding === MODE_DEFAULT_PADDING.post
        ? MODE_DEFAULT_PADDING.conversation
        : latestDefaults.defaultPadding,
    );
    setScale(latestDefaults.defaultScale);
    setMaskPaths(latestDefaults.defaultMaskPaths);
    setShowMetaFooter(latestDefaults.defaultShowMetaFooter);
    setIncludeReasoning(false);
    setIncludeTools(false);
    setPickerExpanded(false);
    setTruncationNotice(null);
    setCopyDone(false);
    setExportDone(false);
    setMdCopied(false);
    setSheenSlot("");
  }, [requestSeq, store]);

  // Load recent conversation directly over client WebSocket (skipping subprocess hop!).
  // When opened from a specific turn footer, resolves that exact turn (loading older history
  // automatically if needed) and selects that turn's user prompt + assistant reply.
  useEffect(() => {
    let canceled = false;
    loadGenRef.current += 1;
    const initialPreset: SelectionPreset =
      modeRef.current === "conversation" ? "lastTurn" : "lastAssistant";

    setActivePreset(effectiveTargetTurn ? "targetTurn" : initialPreset);
    setResolvedTargetTurnKey(null);
    resolvedTargetAnchorIdsRef.current = [];
    setCardTitle(activeHintTitle ?? "");
    setLoadingConversation(true);
    setLoadingOlder(false);
    setConversationError(null);
    setTruncationNotice(null);
    exportCacheRef.current = null;

    void (async () => {
      let data = await fetchConversationDirect(store.client, activeAgentId, {
        loadAll: false,
        fallbackTitle: activeHintTitle,
        fallbackProvider: activeHintProvider,
        fallbackModel: activeHintModel,
      });
      if (canceled) return;

      let matchedTurnKey: string | null = null;
      if (effectiveTargetTurn) {
        let match = resolveTargetTurnIndex(data.messages, effectiveTargetTurn, {
          hasOlder: data.hasOlder,
        });
        if (shouldLoadOlderHistoryForTarget(match, effectiveTargetTurn, data.hasOlder)) {
          data = await fetchConversationDirect(store.client, activeAgentId, {
            loadAll: true,
            existing: data,
            stopWhen: ({ messages, hasOlder }) => {
              const candidate = resolveTargetTurnIndex(messages, effectiveTargetTurn, { hasOlder });
              return !shouldLoadOlderHistoryForTarget(candidate, effectiveTargetTurn, hasOlder);
            },
            fallbackTitle: activeHintTitle,
            fallbackProvider: activeHintProvider,
            fallbackModel: activeHintModel,
          });
          if (canceled) return;
          match = resolveTargetTurnIndex(data.messages, effectiveTargetTurn, {
            hasOlder: data.hasOlder,
          });
        }
        matchedTurnKey = match ? match.turnKey : null;
      }

      setConversation(data);
      setCardTitle(data.title);

      if (matchedTurnKey !== null) {
        const turnIds = selectMessageIdsForTurnKey(
          data.messages,
          matchedTurnKey,
          includeReasoningRef.current,
          includeToolsRef.current,
        );
        if (turnIds.size > 0) {
          const latestKey = getLatestChatTurnKey(data.messages);
          resolvedTargetAnchorIdsRef.current = [...turnIds];
          setResolvedTargetTurnKey(matchedTurnKey);
          setActivePreset(matchedTurnKey === latestKey ? "lastTurn" : "targetTurn");
          setSelectedIds(turnIds);
          setLoadingConversation(false);
          return;
        }
      }

      resolvedTargetAnchorIdsRef.current = [];
      setResolvedTargetTurnKey(null);
      setActivePreset(initialPreset);
      setSelectedIds(
        selectMessageIdsByPreset(
          data.messages,
          initialPreset,
          includeReasoningRef.current,
          includeToolsRef.current,
        ),
      );
      setLoadingConversation(false);
    })().catch((err) => {
      if (canceled) return;
      setConversationError(err instanceof Error ? err.message : String(err));
      setLoadingConversation(false);
    });

    return () => {
      canceled = true;
      loadGenRef.current += 1;
    };
  }, [
    activeAgentId,
    requestSeq,
    store,
    activeHintTitle,
    activeHintProvider,
    activeHintModel,
    effectiveTargetTurn,
  ]);

  const loadFullHistory = useCallback(
    async (selectAfter?: SelectionPreset) => {
      const currentConv = conversationRef.current;
      if (loadingOlder || !currentConv?.hasOlder) return;
      const targetAgent = activeAgentIdRef.current;
      const gen = ++loadGenRef.current;
      setLoadingOlder(true);
      try {
        const full = await fetchConversationDirect(store.client, targetAgent, {
          loadAll: true,
          existing: currentConv,
          fallbackTitle: activeHintTitle,
          fallbackProvider: activeHintProvider,
          fallbackModel: activeHintModel,
        });
        if (
          !mountedRef.current ||
          activeAgentIdRef.current !== targetAgent ||
          loadGenRef.current !== gen
        ) {
          return;
        }

        // Preserve stable target turn identity even after older turns are prepended.
        const currentTargetKey = resolvedTargetTurnKeyRef.current;
        if (currentTargetKey) {
          const stillExists = full.messages.some(
            (m) => getMessageTurnKey(m) === currentTargetKey,
          );
          if (!stillExists && resolvedTargetAnchorIdsRef.current.length > 0) {
            const anchorSet = new Set(resolvedTargetAnchorIdsRef.current);
            const relocated = full.messages.find((m) => anchorSet.has(m.id));
            if (relocated) {
              setResolvedTargetTurnKey(getMessageTurnKey(relocated));
            }
          }
        }

        setConversation(full);
        if (selectAfter) {
          setActivePreset(selectAfter);
          setSelectedIds(
            selectMessageIdsByPreset(
              full.messages,
              selectAfter,
              includeReasoningRef.current,
              includeToolsRef.current,
            ),
          );
        }
      } catch (err) {
        if (
          mountedRef.current &&
          activeAgentIdRef.current === targetAgent &&
          loadGenRef.current === gen
        ) {
          notifyToast(err instanceof Error ? err.message : "加载历史消息失败", "error");
        }
      } finally {
        if (
          mountedRef.current &&
          activeAgentIdRef.current === targetAgent &&
          loadGenRef.current === gen
        ) {
          setLoadingOlder(false);
        }
      }
    },
    [loadingOlder, store, activeHintTitle, activeHintProvider, activeHintModel, notifyToast],
  );

  const visibleMessages = useMemo(() => {
    if (!conversation) return [];
    return conversation.messages.filter((m) => {
      if (m.role === "reasoning" && !includeReasoning) return false;
      if (m.role === "tool" && !includeTools) return false;
      return true;
    });
  }, [conversation, includeReasoning, includeTools]);

  const selectedMessages = useMemo(() => {
    return visibleMessages.filter((m) => selectedIds.has(m.id));
  }, [visibleMessages, selectedIds]);

  const latestChatTurnKey = useMemo(
    () => (conversation ? getLatestChatTurnKey(conversation.messages) : null),
    [conversation],
  );

  // Memoized only when message selection changes — never recomputed on slider drag or title typing.
  const selectionSignature = useMemo(
    () => selectedMessages.map((m) => m.id).join("\0"),
    [selectedMessages],
  );

  const estimatedExportHeight = useMemo(
    () => estimateExportHeightPx(selectedMessages, mode),
    [selectedMessages, mode],
  );
  const estimatedLikelyTruncated = estimatedExportHeight > MAX_SHARE_IMAGE_HEIGHT_PX * 0.95;

  // Clear previous post-export truncation warning whenever selection or layout mode changes.
  useEffect(() => {
    setTruncationNotice(null);
  }, [selectionSignature, mode, activeAgentId]);

  const exportStateRef = useRef({
    conversation,
    selectedMessages,
    selectionSignature,
    cardTitle,
    mode,
    cardTheme,
    background,
    padding,
    scale,
    maskPaths,
    showMetaFooter,
  });
  exportStateRef.current = {
    conversation,
    selectedMessages,
    selectionSignature,
    cardTitle,
    mode,
    cardTheme,
    background,
    padding,
    scale,
    maskPaths,
    showMetaFooter,
  };

  /**
   * Constructs the export RPC payload & fast string cache key strictly on demand
   * when clicking Copy/Export — eliminating per-frame allocations & JSON.stringify
   * during padding slider drag or title typing.
   */
  const buildCurrentExportPayload = useCallback((): {
    input: RenderShareImageInput;
    key: string;
    titleForFile: string;
  } | null => {
    const s = exportStateRef.current;
    if (!s.conversation || s.selectedMessages.length === 0) return null;
    const exportWidth = MODE_DEFAULT_WIDTH[s.mode];
    const safePadding = Number.isFinite(s.padding)
      ? Math.max(0, Math.min(120, Math.round(s.padding)))
      : 56;
    const input: RenderShareImageInput = {
      title: s.cardTitle,
      provider: s.conversation.provider,
      model: s.conversation.model,
      messages: s.selectedMessages.map((m) => ({
        role: m.role,
        text: m.text,
        timestamp: m.timestamp,
        ...(m.todoItems && m.todoItems.length > 0 ? { todoItems: m.todoItems } : {}),
      })),
      mode: s.mode,
      theme: s.cardTheme,
      background: s.background,
      padding: safePadding,
      width: exportWidth,
      scale: s.scale,
      maskPaths: s.maskPaths,
      showMetaFooter: s.showMetaFooter,
    };
    const key = [
      s.conversation.agentId,
      s.selectionSignature,
      s.cardTitle,
      s.mode,
      s.cardTheme,
      s.background,
      safePadding,
      exportWidth,
      s.scale,
      s.maskPaths ? 1 : 0,
      s.showMetaFooter ? 1 : 0,
    ].join("\x1f");
    return {
      input,
      key,
      titleForFile: s.cardTitle || s.conversation.title || "paseo-share",
    };
  }, []);

  const handleModeSwitch = useCallback((nextMode: ShareMode) => {
    setMode(nextMode);
    // Match Lody's fixed-template rule: switching chat/post resets padding to that size's balanced default
    setPadding(MODE_DEFAULT_PADDING[nextMode]);
    if (isWebPlatform()) {
      setSheenSlot((prev) => (prev === "a" ? "b" : "a"));
    }
  }, []);

  const handleSelectWorkspaceAgent = useCallback(
    (nextAgentId: string, nextHint: ShareAgentHint) => {
      if (nextAgentId === activeAgentIdRef.current) return;
      setSwitchedAtSeq(requestSeq);
      setActiveAgentId(nextAgentId);
      setActiveHint(nextHint);
    },
    [requestSeq],
  );

  const applyPreset = useCallback(
    (preset: SelectionPreset) => {
      if (!conversation) return;
      if (preset === "targetTurn") {
        if (!resolvedTargetTurnKey) return;
        setActivePreset("targetTurn");
        setSelectedIds(
          selectMessageIdsForTurnKey(
            conversation.messages,
            resolvedTargetTurnKey,
            includeReasoning,
            includeTools,
          ),
        );
        return;
      }
      if ((preset === "all" || preset === "assistantOnly") && conversation.hasOlder) {
        void loadFullHistory(preset);
        return;
      }
      setActivePreset(preset);
      setSelectedIds(
        selectMessageIdsByPreset(conversation.messages, preset, includeReasoning, includeTools),
      );
    },
    [conversation, includeReasoning, includeTools, loadFullHistory, resolvedTargetTurnKey],
  );

  const toggleMessageId = useCallback((id: string) => {
    setActivePreset(null);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }, []);

  const handleToggleExtraRole = useCallback(
    (role: "tool" | "reasoning") => {
      const nextEnabled = role === "tool" ? !includeTools : !includeReasoning;
      if (role === "tool") {
        setIncludeTools(nextEnabled);
      } else {
        setIncludeReasoning(nextEnabled);
      }
      if (!conversation) return;

      setSelectedIds((prev) => {
        const next = new Set(prev);
        if (!nextEnabled) {
          for (const msg of conversation.messages) {
            if (msg.role === role) next.delete(msg.id);
          }
          return next;
        }
        if (activePreset === "all") {
          for (const msg of conversation.messages) {
            if (msg.role === role) next.add(msg.id);
          }
          return next;
        }
        const selectedTurnKeys = new Set<string>();
        for (const msg of conversation.messages) {
          if (prev.has(msg.id)) {
            selectedTurnKeys.add(getMessageTurnKey(msg));
          }
        }
        for (const msg of conversation.messages) {
          if (
            msg.role === role &&
            (selectedTurnKeys.size === 0 || selectedTurnKeys.has(getMessageTurnKey(msg)))
          ) {
            next.add(msg.id);
          }
        }
        return next;
      });
    },
    [conversation, includeTools, includeReasoning, activePreset],
  );

  const renderExportPngForPayload = useCallback(
    async (payload: { input: RenderShareImageInput; key: string }): Promise<Uint8Array> => {
      if (exportCacheRef.current && exportCacheRef.current.key === payload.key) {
        return exportCacheRef.current.bytes;
      }
      const bytes = await store.client.rpc(renderShareImageRpc, payload.input);
      exportCacheRef.current = { key: payload.key, bytes };
      return bytes;
    },
    [store],
  );

  const handleCopyMarkdown = useCallback(async () => {
    const s = exportStateRef.current;
    if (!s.conversation || s.selectedMessages.length === 0) return;
    try {
      const res = buildConversationMarkdown({
        title: s.cardTitle || s.conversation.title,
        provider: s.conversation.provider,
        model: s.conversation.model,
        messages: s.selectedMessages,
        maskPaths: s.maskPaths,
      });
      await copyText(res.markdown);
      setMdCopied(true);
      scheduleModalTimer(() => setMdCopied(false), 1400);
      notifyToast(`已复制 Markdown（${res.turnCount} 轮）`, "success");
    } catch (err) {
      notifyToast(err instanceof Error ? err.message : "复制 Markdown 失败", "error");
    }
  }, [scheduleModalTimer, notifyToast]);

  const busy = copying || exporting;

  const handleCopyImage = useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    let startedState = false;
    try {
      const payload = buildCurrentExportPayload();
      if (!payload) return;

      const seqAtClick = requestSeq;
      const targetAgentAtClick = activeAgentIdRef.current;
      const genAtClick = loadGenRef.current;

      // Start browser clipboard write SYNCHRONOUSLY before any await or state update
      // so Safari / Chrome / Electron / Windows preserve the click user-activation gesture.
      const cachedBytes =
        exportCacheRef.current?.key === payload.key ? exportCacheRef.current.bytes : null;
      const webCopyPromise = isWebPlatform()
        ? copyPngPromiseInBrowser(() => renderExportPngForPayload(payload), cachedBytes)
        : null;

      startedState = true;
      setCopying(true);
      if (webCopyPromise) {
        const webRes = await webCopyPromise;
        if (webRes.renderError) {
          throw webRes.renderError;
        }
        if (webRes.bytes) {
          exportCacheRef.current = { key: payload.key, bytes: webRes.bytes };
        }
        if (webRes.copied) {
          const meta = webRes.bytes ? parsePngShareMeta(webRes.bytes) : null;
          if (meta?.truncated) {
            if (mountedRef.current) {
              setTruncationNotice({
                measuredHeight: meta.measuredHeight,
                maxHeight: meta.maxHeight,
              });
            }
            notifyToast(
              `已复制图片，但高度超出上限（约 ${meta.measuredHeight.toLocaleString()}px > ${meta.maxHeight.toLocaleString()}px），底部已截断`,
              "info",
            );
            return;
          }
          notifyToast("已复制高清图片到剪贴板", "success");
          if (mountedRef.current) {
            setCopyDone(true);
            scheduleModalTimer(() => setCopyDone(false), 1200);
          }
          if (
            mountedRef.current &&
            activeAgentIdRef.current === targetAgentAtClick &&
            loadGenRef.current === genAtClick
          ) {
            scheduleModalTimer(() => {
              if (
                activeAgentIdRef.current === targetAgentAtClick &&
                loadGenRef.current === genAtClick
              ) {
                onDone ? onDone() : store.close(seqAtClick);
              }
            }, 260);
          }
          return;
        }
      }

      if (isWebPlatform() && !isLocalLoopbackWebHost()) {
        if (mountedRef.current) {
          notifyToast("远程网页访问受浏览器剪贴板限制，请改用「导出 PNG」", "error");
        }
        return;
      }

      const fallback = await store.client.rpc(copyImageLocalRpc, payload.input);
      if (fallback.copied) {
        if (fallback.truncated) {
          const measured = fallback.measuredHeight ?? MAX_SHARE_IMAGE_HEIGHT_PX;
          const maxH = fallback.maxHeight ?? MAX_SHARE_IMAGE_HEIGHT_PX;
          if (mountedRef.current) {
            setTruncationNotice({ measuredHeight: measured, maxHeight: maxH });
          }
          notifyToast(
            `已复制图片，但高度超出上限（约 ${measured.toLocaleString()}px > ${maxH.toLocaleString()}px），底部已截断`,
            "info",
          );
          return;
        }
        notifyToast("已复制高清图片到系统剪贴板", "success");
        if (mountedRef.current) {
          setCopyDone(true);
          scheduleModalTimer(() => setCopyDone(false), 1200);
        }
        if (
          mountedRef.current &&
          activeAgentIdRef.current === targetAgentAtClick &&
          loadGenRef.current === genAtClick
        ) {
          scheduleModalTimer(() => {
            if (
              activeAgentIdRef.current === targetAgentAtClick &&
              loadGenRef.current === genAtClick
            ) {
              onDone ? onDone() : store.close(seqAtClick);
            }
          }, 260);
        }
        return;
      }

      if (mountedRef.current) {
        notifyToast(fallback.error ?? "当前环境不支持直接复制图片，请点击「导出 PNG」", "error");
      }
    } catch (err) {
      if (mountedRef.current) {
        notifyToast(err instanceof Error ? err.message : "复制图片失败", "error");
      }
    } finally {
      busyRef.current = false;
      if (startedState && mountedRef.current) setCopying(false);
    }
  }, [buildCurrentExportPayload, renderExportPngForPayload, requestSeq, store, notifyToast, onDone]);

  const handleExportPng = useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    let startedState = false;
    try {
      const payload = buildCurrentExportPayload();
      if (!payload) return;

      const seqAtClick = requestSeq;
      const targetAgentAtClick = activeAgentIdRef.current;
      const genAtClick = loadGenRef.current;
      startedState = true;
      setExporting(true);
      const filename = makeSafeDownloadFilename(payload.titleForFile);
      if (isWebPlatform()) {
        const bytes = await renderExportPngForPayload(payload);
        const ok = downloadPngBytesInBrowser(bytes, filename);
        if (ok) {
          const meta = parsePngShareMeta(bytes);
          if (meta?.truncated) {
            if (mountedRef.current) {
              setTruncationNotice({
                measuredHeight: meta.measuredHeight,
                maxHeight: meta.maxHeight,
              });
            }
            notifyToast(
              `已导出 ${filename}，但高度超出上限（约 ${meta.measuredHeight.toLocaleString()}px > ${meta.maxHeight.toLocaleString()}px），底部已截断`,
              "info",
            );
            return;
          }
          notifyToast(`已导出 ${filename}`, "success");
          if (mountedRef.current) {
            setExportDone(true);
            setSheenSlot((prev) => (prev === "a" ? "b" : "a"));
            scheduleModalTimer(() => setExportDone(false), 1200);
          }
          if (
            mountedRef.current &&
            activeAgentIdRef.current === targetAgentAtClick &&
            loadGenRef.current === genAtClick
          ) {
            scheduleModalTimer(() => {
              if (
                activeAgentIdRef.current === targetAgentAtClick &&
                loadGenRef.current === genAtClick
              ) {
                onDone ? onDone() : store.close(seqAtClick);
              }
            }, 300);
          }
          return;
        }
      }

      const saved = await store.client.rpc(saveImageLocalRpc, {
        ...payload.input,
        filename: payload.titleForFile,
      });
      if (saved.truncated) {
        const measured = saved.measuredHeight ?? MAX_SHARE_IMAGE_HEIGHT_PX;
        const maxH = saved.maxHeight ?? MAX_SHARE_IMAGE_HEIGHT_PX;
        if (mountedRef.current) {
          setTruncationNotice({ measuredHeight: measured, maxHeight: maxH });
        }
        notifyToast(
          `已保存到 ${saved.savedPath}，但高度超出上限（约 ${measured.toLocaleString()}px > ${maxH.toLocaleString()}px），底部已截断`,
          "info",
        );
        return;
      }
      notifyToast(`已保存到 ${saved.savedPath}`, "success");
      if (mountedRef.current) {
        setExportDone(true);
        setSheenSlot((prev) => (prev === "a" ? "b" : "a"));
        scheduleModalTimer(() => setExportDone(false), 1200);
      }
      if (
        mountedRef.current &&
        activeAgentIdRef.current === targetAgentAtClick &&
        loadGenRef.current === genAtClick
      ) {
        scheduleModalTimer(() => {
          if (
            activeAgentIdRef.current === targetAgentAtClick &&
            loadGenRef.current === genAtClick
          ) {
            onDone ? onDone() : store.close(seqAtClick);
          }
        }, 300);
      }
    } catch (err) {
      if (mountedRef.current) {
        notifyToast(err instanceof Error ? err.message : "导出 PNG 失败", "error");
      }
    } finally {
      busyRef.current = false;
      if (startedState && mountedRef.current) setExporting(false);
    }
  }, [buildCurrentExportPayload, renderExportPngForPayload, requestSeq, store, notifyToast, onDone]);

  const handlePreviewLayout = useCallback((event: LayoutChangeEvent) => {
    const w = event.nativeEvent.layout.width;
    if (w > 120) {
      setPreviewViewportWidth(w);
    }
  }, []);

  const actionsDisabled = loadingConversation || selectedMessages.length === 0;

  return (
    <View
      nativeID={rootElementId}
      testID={isWebPlatform() ? "theme-studio-preserve" : undefined}
      {...WEB_PRESERVE_ROOT_PROPS}
      style={{ flex: 1, minHeight: 0, gap: 12 }}
    >
      {/* On-demand Multi-Agent Switcher reading Paseo's live workspace client state */}
      <WorkspaceAgentSwitcher
        workspaceId={workspaceId}
        activeAgentId={activeAgentId}
        fallbackAgents={fallbackWorkspaceAgents}
        theme={theme}
        onSelectAgent={handleSelectWorkspaceAgent}
      />

      {/* Top Bar */}
      <View
        style={{
          flexDirection: layout.compact ? "column" : "row",
          alignItems: layout.compact ? "flex-start" : "center",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text style={{ fontSize: 12.5, color: theme.colors.foregroundMuted }}>
            PNG 图片
          </Text>
          <View
            style={{
              width: 3,
              height: 3,
              borderRadius: 2,
              backgroundColor: theme.colors.border,
            }}
          />
          <Text style={{ fontSize: 12.5, color: theme.colors.foregroundMuted }}>
            {loadingConversation
              ? "读取对话中…"
              : `已选 ${selectedMessages.length}/${visibleMessages.length} 条${conversation?.hasOlder ? "+" : ""}`}
          </Text>
        </View>

        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
          {resolvedTargetTurnKey !== null &&
          latestChatTurnKey !== null &&
          resolvedTargetTurnKey !== latestChatTurnKey ? (
            <SmallChip
              label="当前这轮"
              active={activePreset === "targetTurn"}
              disabled={loadingConversation}
              theme={theme}
              onPress={() => applyPreset("targetTurn")}
            />
          ) : null}
          <SmallChip
            label="最后一条"
            active={activePreset === "lastAssistant"}
            disabled={loadingConversation}
            theme={theme}
            onPress={() => applyPreset("lastAssistant")}
          />
          <SmallChip
            label="最后一轮"
            active={activePreset === "lastTurn"}
            disabled={loadingConversation}
            theme={theme}
            onPress={() => applyPreset("lastTurn")}
          />
          <SmallChip
            label="仅 AI"
            active={activePreset === "assistantOnly"}
            disabled={loadingConversation}
            theme={theme}
            onPress={() => applyPreset("assistantOnly")}
          />
          <SmallChip
            label={loadingOlder ? "加载中…" : "全选"}
            active={activePreset === "all"}
            disabled={loadingConversation || loadingOlder}
            theme={theme}
            onPress={() => applyPreset("all")}
          />
          <Pressable
            onPress={() => setPickerExpanded((v) => !v)}
            disabled={loadingConversation}
            accessibilityRole="button"
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
              paddingHorizontal: 9,
              paddingVertical: 4,
              borderRadius: 7,
              backgroundColor: pickerExpanded ? theme.colors.surface2 : theme.colors.surface1,
              borderWidth: 1,
              borderColor: theme.colors.border,
              opacity: loadingConversation ? 0.55 : 1,
            }}
          >
            <Text style={{ fontSize: 11.5, fontWeight: "600", color: theme.colors.foreground }}>
              挑选与选项
            </Text>
            <Icon
              name={pickerExpanded ? "ChevronUp" : "ChevronDown"}
              size={13}
              color={theme.colors.foregroundMuted}
            />
          </Pressable>
        </View>
      </View>

      {/* Collapsible Message Picker & Extra Options */}
      {pickerExpanded && conversation ? (
        <View
          style={[
            getOpticalCardStyle(theme, 12),
            {
              padding: 12,
              gap: 10,
            },
          ]}
        >
          <View style={{ gap: 6 }}>
            <Text style={{ fontSize: 11.5, fontWeight: "600", color: theme.colors.foregroundMuted }}>
              卡片标题（留空则隐藏标题）
            </Text>
            <TextInput
              value={cardTitle}
              onChangeText={setCardTitle}
              placeholder="输入分享卡片标题"
              placeholderTextColor={theme.colors.foregroundMuted}
              style={{
                backgroundColor: theme.colors.surface0,
                borderWidth: 1,
                borderColor: theme.colors.border,
                borderRadius: 8,
                paddingHorizontal: 10,
                paddingVertical: 7,
                fontSize: 13,
                color: theme.colors.foreground,
              }}
            />
          </View>

          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            <SmallChip
              label={maskPaths ? "✓ 路径脱敏" : "路径脱敏"}
              active={maskPaths}
              theme={theme}
              onPress={() => setMaskPaths((v) => !v)}
            />
            <SmallChip
              label={showMetaFooter ? "✓ 底部署名" : "底部署名"}
              active={showMetaFooter}
              theme={theme}
              onPress={() => setShowMetaFooter((v) => !v)}
            />
            <SmallChip
              label={includeTools ? "✓ 含工具摘要" : "含工具摘要"}
              active={includeTools}
              theme={theme}
              onPress={() => handleToggleExtraRole("tool")}
            />
            <SmallChip
              label={includeReasoning ? "✓ 含思考过程" : "含思考过程"}
              active={includeReasoning}
              theme={theme}
              onPress={() => handleToggleExtraRole("reasoning")}
            />
            <SmallChip
              label={`${scale}x 清晰度`}
              theme={theme}
              onPress={() => setScale((s) => (s === 2 ? 3 : s === 3 ? 1 : 2))}
            />
            {conversation.hasOlder ? (
              <SmallChip
                label={loadingOlder ? "加载更早消息中…" : "加载更早消息"}
                disabled={loadingOlder}
                theme={theme}
                onPress={() => void loadFullHistory()}
              />
            ) : null}
          </View>

          <MessagePickerList
            visibleMessages={visibleMessages}
            selectedIds={selectedIds}
            theme={theme}
            onToggleMessageId={toggleMessageId}
          />
        </View>
      ) : null}

      {/* Long-image > 15,800px truncation warning banner (exact post-export or proactive estimate) */}
      {truncationNotice ? (
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            paddingHorizontal: 11,
            paddingVertical: 8,
            borderRadius: 9,
            backgroundColor: theme.colors.surface1,
            borderWidth: 1,
            borderColor: theme.colors.statusWarning,
          }}
        >
          <Icon name="AlertTriangle" size={14} color={theme.colors.statusWarning} />
          <Text style={{ flex: 1, fontSize: 12, lineHeight: 17, color: theme.colors.foreground }}>
            导出长图高度约 {truncationNotice.measuredHeight.toLocaleString()}px，已超过浏览器单图上限{" "}
            {truncationNotice.maxHeight.toLocaleString()}px，底部内容被截断。建议减少勾选条数、切换宽版「帖子」模式或点击「复制为 Markdown」。
          </Text>
        </View>
      ) : !loadingConversation && estimatedLikelyTruncated ? (
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 7,
            paddingHorizontal: 10,
            paddingVertical: 6,
            borderRadius: 8,
            backgroundColor: theme.colors.surface1,
            borderWidth: 1,
            borderColor: theme.colors.border,
          }}
        >
          <Icon name="Info" size={13} color={theme.colors.statusWarning} />
          <Text style={{ flex: 1, fontSize: 11.5, lineHeight: 16, color: theme.colors.foregroundMuted }}>
            当前选中内容较长，导出 PNG 可能超过浏览器 {MAX_SHARE_IMAGE_HEIGHT_PX.toLocaleString()}px 高度上限而被截断；超长对话建议分段勾选或复制为 Markdown。
          </Text>
        </View>
      ) : null}

      {/* Center Live 0ms Preview Viewport — V5 Recessed Dot-Matrix Studio Well */}
      <View
        onLayout={handlePreviewLayout}
        style={[
          getOpticalStudioWellStyle(theme),
          {
            flex: 1,
            minHeight: layout.compact ? 200 : 260,
            overflow: "hidden",
          },
        ]}
      >
        {loadingConversation ? (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 10 }}>
            <ActivityIndicator size="small" color={theme.colors.accent} />
            <Text style={{ fontSize: 12.5, color: theme.colors.foregroundMuted }}>
              正在读取最近对话…
            </Text>
          </View>
        ) : conversationError || !conversation ? (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 10 }}>
            <Icon name="AlertCircle" size={22} color={theme.colors.statusDanger} />
            <Text style={{ fontSize: 13, color: theme.colors.foreground, textAlign: "center" }}>
              {conversationError ?? "无法加载对话记录"}
            </Text>
          </View>
        ) : conversation.messages.length === 0 ? (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 8 }}>
            <Icon name="MessageSquare" size={22} color={theme.colors.foregroundMuted} />
            <Text style={{ fontSize: 13, color: theme.colors.foregroundMuted }}>
              当前对话暂无可分享的消息内容
            </Text>
          </View>
        ) : selectedMessages.length === 0 ? (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 8 }}>
            <Icon name="ListChecks" size={22} color={theme.colors.foregroundMuted} />
            <Text style={{ fontSize: 13, color: theme.colors.foregroundMuted }}>
              请至少勾选一条消息以预览分享卡片
            </Text>
          </View>
        ) : (
          <ScrollView
            style={{ flex: 1, minHeight: 0 }}
            contentContainerStyle={{
              alignItems: "center",
              padding: 12,
            }}
            showsVerticalScrollIndicator
          >
            <LiveCardPreview
              title={cardTitle}
              provider={conversation.provider}
              model={conversation.model}
              messages={selectedMessages}
              mode={mode}
              cardTheme={cardTheme}
              background={background}
              padding={padding}
              maskPaths={maskPaths}
              showMetaFooter={showMetaFooter}
              viewportWidth={previewViewportWidth}
            />
          </ScrollView>
        )}

        {background === "none" && selectedMessages.length > 0 ? (
          <View
            style={{
              position: "absolute",
              bottom: 10,
              left: 10,
              paddingHorizontal: 8,
              paddingVertical: 3,
              borderRadius: 6,
              backgroundColor: theme.colors.surface0,
              borderWidth: 1,
              borderColor: theme.colors.border,
            }}
          >
            <Text style={{ fontSize: 11, color: theme.colors.foregroundMuted }}>透明背景 PNG</Text>
          </View>
        ) : null}
      </View>

      {/* Bottom Controls: Lody Control Layout */}
      <View style={{ gap: 11, paddingTop: 2 }}>
        <View
          style={{
            flexDirection: layout.compact ? "column" : "row",
            alignItems: layout.compact ? "stretch" : "center",
            gap: layout.compact ? 10 : 18,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Text style={{ fontSize: 12.5, color: theme.colors.foregroundMuted }}>分享到</Text>
            <FluidSegmentedControl<ShareMode>
              theme={theme}
              value={mode}
              onChange={handleModeSwitch}
              options={[
                { value: "conversation", label: "对话" },
                { value: "post", label: "帖子" },
              ]}
            />
          </View>

          <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Text selectable={false} style={{ fontSize: 12.5, color: theme.colors.foregroundMuted, userSelect: "none" }}>
              留白
            </Text>
            <PaddingSlider
              value={padding}
              min={0}
              max={96}
              step={4}
              theme={theme}
              onChange={setPadding}
            />
          </View>
        </View>

        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
            {BACKGROUND_PRESETS.map((preset) => (
              <BackgroundSwatch
                key={preset.id}
                preset={preset}
                selected={background === preset.id}
                theme={theme}
                onPress={() => setBackground(preset.id)}
              />
            ))}
          </View>

          <FluidSegmentedControl<CardTheme>
            theme={theme}
            value={cardTheme}
            onChange={setCardTheme}
            options={[
              { value: "light", label: "浅色" },
              { value: "dark", label: "深色" },
            ]}
          />
        </View>

        <View
          style={{
            flexDirection: layout.compact ? "column" : "row",
            alignItems: layout.compact ? "stretch" : "center",
            justifyContent: "space-between",
            gap: 10,
            paddingTop: 6,
            borderTopWidth: 1,
            borderTopColor: theme.colors.border,
          }}
        >
          <Pressable
            onPress={() => void handleCopyMarkdown()}
            disabled={loadingConversation || selectedMessages.length === 0}
            accessibilityRole="button"
            {...(isWebPlatform() ? ({ dataSet: { psiTactile: "1" } } as Record<string, unknown>) : {})}
            style={[
              {
                flexDirection: "row",
                alignItems: "center",
                gap: 5,
                opacity: loadingConversation || selectedMessages.length === 0 ? 0.5 : 1,
              },
              webStyle({ cursor: "pointer", transition: "transform 110ms ease, color 140ms ease" }),
            ]}
          >
            <Icon
              name={mdCopied ? "Check" : "FileText"}
              size={13}
              color={mdCopied ? theme.colors.statusSuccess : theme.colors.foregroundMuted}
            />
            <Text
              style={{
                fontSize: 12,
                fontWeight: mdCopied ? "600" : "400",
                color: mdCopied ? theme.colors.statusSuccess : theme.colors.foregroundMuted,
              }}
            >
              {mdCopied ? "已复制 Markdown" : "复制为 Markdown"}
            </Text>
          </Pressable>

          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "flex-end",
              gap: 8,
            }}
          >
            <Pressable
              onPress={() => void handleCopyImage()}
              disabled={actionsDisabled || busy}
              accessibilityRole="button"
              {...(isWebPlatform()
                ? ({ dataSet: { psiTactile: "1" } } as Record<string, unknown>)
                : {})}
              style={[
                {
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                  paddingHorizontal: 14,
                  paddingVertical: 9,
                  borderRadius: 10,
                  backgroundColor: theme.colors.surface0,
                  borderWidth: 1,
                  borderColor: copyDone ? theme.colors.statusSuccess : theme.colors.border,
                  opacity: actionsDisabled || busy ? 0.55 : 1,
                },
                getOpticalPillShadow(theme),
                webStyle({
                  cursor: actionsDisabled || busy ? "not-allowed" : "pointer",
                  transition: "transform 120ms cubic-bezier(0.22, 1, 0.36, 1), border-color 160ms ease",
                }),
              ]}
            >
              {copying ? (
                isWebPlatform() ? (
                  <View
                    {...({ dataSet: { psiSpin: "1" } } as Record<string, unknown>)}
                    style={{
                      width: 13,
                      height: 13,
                      borderRadius: 7,
                      borderWidth: 1.8,
                      borderColor: theme.colors.border,
                      borderTopColor: theme.colors.foreground,
                    }}
                  />
                ) : (
                  <ActivityIndicator size="small" color={theme.colors.foreground} />
                )
              ) : (
                <Icon
                  name={copyDone ? "Check" : "Copy"}
                  size={14}
                  color={copyDone ? theme.colors.statusSuccess : theme.colors.foreground}
                />
              )}
              <Text
                style={{
                  fontSize: 13,
                  fontWeight: "600",
                  color: copyDone ? theme.colors.statusSuccess : theme.colors.foreground,
                }}
              >
                {copying ? "生成中…" : copyDone ? "已复制" : "复制图片"}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => void handleExportPng()}
              disabled={actionsDisabled || busy}
              accessibilityRole="button"
              {...(isWebPlatform()
                ? ({
                    dataSet: {
                      psiTactile: "1",
                      ...(sheenSlot ? { psiSheen: sheenSlot } : {}),
                    },
                  } as Record<string, unknown>)
                : {})}
              style={[
                {
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                  paddingHorizontal: 15,
                  paddingVertical: 9,
                  borderRadius: 10,
                  backgroundColor: exportDone ? theme.colors.statusSuccess : theme.colors.foreground,
                  opacity: actionsDisabled || busy ? 0.55 : 1,
                },
                webStyle({
                  boxShadow:
                    "0 2px 8px rgba(15, 23, 42, 0.18), inset 0 1px 0 rgba(255, 255, 255, 0.16)",
                  cursor: actionsDisabled || busy ? "not-allowed" : "pointer",
                  transition:
                    "transform 120ms cubic-bezier(0.22, 1, 0.36, 1), background-color 180ms ease",
                }),
              ]}
            >
              {exporting ? (
                isWebPlatform() ? (
                  <View
                    {...({ dataSet: { psiSpin: "1" } } as Record<string, unknown>)}
                    style={{
                      width: 13,
                      height: 13,
                      borderRadius: 7,
                      borderWidth: 1.8,
                      borderColor: "rgba(255, 255, 255, 0.28)",
                      borderTopColor: theme.colors.surface0,
                    }}
                  />
                ) : (
                  <ActivityIndicator size="small" color={theme.colors.surface0} />
                )
              ) : (
                <Icon
                  name={exportDone ? "Check" : "Download"}
                  size={14}
                  color={exportDone ? "#FFFFFF" : theme.colors.surface0}
                />
              )}
              <Text
                style={{
                  fontSize: 13,
                  fontWeight: "600",
                  color: exportDone ? "#FFFFFF" : theme.colors.surface0,
                }}
              >
                {exporting ? "导出中…" : exportDone ? "已导出" : "导出 PNG"}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </View>
  );
}

function ModalVisibleConfirmer({
  requestSeq,
  hostId,
  elementId,
  store,
}: {
  requestSeq: number;
  hostId: symbol;
  elementId: string;
  store: ShareModalStore;
}) {
  useEffect(() => {
    if (!isWebPlatform()) {
      store.confirmModalRendered(requestSeq, hostId, null);
      return;
    }
    let settled = false;
    const tryConfirm = () => {
      if (settled) return;
      if (isElementVisibleInDom(elementId)) {
        settled = true;
        store.confirmModalRendered(requestSeq, hostId, elementId);
      }
    };
    const cancelPaint = scheduleAfterPaint(tryConfirm);
    const retry1 = setTimeout(tryConfirm, 140);
    const retry2 = setTimeout(tryConfirm, 300);
    return () => {
      settled = true;
      cancelPaint();
      clearTimeout(retry1);
      clearTimeout(retry2);
    };
  }, [requestSeq, hostId, elementId, store]);

  return null;
}

export const ShareModalHost = memo(function ShareModalHost({
  store,
  theme,
  layout,
  hostId: providedHostId,
  hostAgentId,
  hostWorkspaceId,
  persistent,
  visible,
}: {
  store: ShareModalStore;
  theme: PluginHostProps["theme"];
  layout: PluginHostProps["layout"];
  hostId?: symbol;
  hostAgentId?: string | null;
  hostWorkspaceId?: string | null;
  persistent?: boolean;
  visible?: boolean;
}) {
  const toast = useToast();
  const hostIdRef = useRef<symbol | null>(providedHostId ?? null);
  if (hostIdRef.current === null) {
    hostIdRef.current = Symbol("share-modal-host");
  }
  const hostId = providedHostId ?? hostIdRef.current;
  const latestContextRef = useRef({
    agentId: hostAgentId ?? null,
    workspaceId: hostWorkspaceId ?? null,
  });
  latestContextRef.current = {
    agentId: hostAgentId ?? null,
    workspaceId: hostWorkspaceId ?? null,
  };

  useEffect(() => {
    store.updateTheme(theme);
  }, [store, theme]);

  useEffect(
    () =>
      store.registerHost(hostId, {
        agentId: latestContextRef.current.agentId,
        workspaceId: latestContextRef.current.workspaceId,
        persistent,
        visible,
      }),
    [store, hostId, persistent, visible],
  );

  useEffect(() => {
    store.updateHostContext(hostId, {
      agentId: hostAgentId ?? null,
      workspaceId: hostWorkspaceId ?? null,
    });
  }, [store, hostId, hostAgentId, hostWorkspaceId]);

  const getHostSnap = useCallback(() => store.getHostSnapshot(hostId), [store, hostId]);
  const snapshot = useSyncExternalStore(store.subscribe, getHostSnap);
  const isPrimary = snapshot.primaryHostId === hostId;

  // Ensure <Modal> always commits with open=false before transitioning to open=true
  // even when primaryHostId switches from an inactive workspace host on the same click,
  // and returns null when closed so hidden `addComposerPillItem` hosts render zero DOM nodes.
  const wantModal = isPrimary && snapshot.open;
  const [modalMounted, setModalMounted] = useState(false);
  useEffect(() => {
    if (!wantModal) {
      setModalMounted(false);
      return;
    }
    if (!modalMounted) {
      setModalMounted(true);
    }
  }, [wantModal, modalMounted]);

  const effectiveOpen = wantModal && modalMounted;
  const modalBodyElementId = `psi-share-modal-body-${snapshot.requestSeq}`;

  // Relay toasts triggered outside React surfaces (header menu, slash commands, Command Center).
  useEffect(() => {
    const pending = snapshot.pendingToast;
    if (!isPrimary || !pending) return;
    if (pending.variant === "error") {
      toast.error(pending.message);
    } else {
      toast.show(pending.message, { variant: pending.variant });
    }
    store.consumeToast(pending.id);
  }, [isPrimary, snapshot.pendingToast, toast, store]);

  if (!wantModal && !modalMounted) {
    return null;
  }

  return (
    <Modal
      title="分享为图片"
      icon={<Icon name="Image" size={16} color={theme.colors.foreground} />}
      open={effectiveOpen}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          store.close(snapshot.requestSeq);
        }
      }}
    >
      <Modal.Content
        scrollable={false}
        contentContainerStyle={{
          padding: layout.compact ? 14 : 18,
          gap: 12,
        }}
      >
        {effectiveOpen && snapshot.agentId ? (
          <>
            <ModalVisibleConfirmer
              requestSeq={snapshot.requestSeq}
              hostId={hostId}
              elementId={modalBodyElementId}
              store={store}
            />
            <ShareModalBody
              agentId={snapshot.agentId}
              workspaceId={snapshot.workspaceId}
              hint={snapshot.hint}
              targetTurn={snapshot.targetTurn}
              requestSeq={snapshot.requestSeq}
              store={store}
              theme={theme}
              layout={layout}
              rootElementId={modalBodyElementId}
            />
          </>
        ) : null}
      </Modal.Content>
    </Modal>
  );
});

/**
 * Fallback full-screen surface used automatically when no Modal host is mounted
 * (e.g. mobile or narrow window where header buttons collapse into an overflow menu).
 */
export function createFallbackShareScreen(store: ShareModalStore) {
  return function ShareImageFallbackScreen({ params, theme, layout }: PluginScreenProps) {
    const agentId = params.agentId ?? "";
    const workspaceId = params.workspaceId ?? null;
    const fallbackTargetTurn = agentId ? store.getFallbackTargetTurn(agentId) : null;
    const paramsKey = useMemo(
      () =>
        Object.keys(params)
          .sort()
          .map((k) => `${k}=${params[k] ?? ""}`)
          .join("\0"),
      [params],
    );
    const [requestSeq, setRequestSeq] = useState(1);
    const prevNavKeyRef = useRef({
      paramsKey,
      agentId,
      targetTurn: fallbackTargetTurn,
    });
    useEffect(() => {
      const prev = prevNavKeyRef.current;
      if (
        prev.paramsKey !== paramsKey ||
        prev.agentId !== agentId ||
        prev.targetTurn !== fallbackTargetTurn
      ) {
        prevNavKeyRef.current = { paramsKey, agentId, targetTurn: fallbackTargetTurn };
        setRequestSeq((seq) => seq + 1);
      }
    }, [paramsKey, agentId, fallbackTargetTurn]);

    if (!agentId) {
      return (
        <View
          testID={isWebPlatform() ? "theme-studio-preserve" : undefined}
          {...WEB_PRESERVE_ROOT_PROPS}
          style={{
            flex: 1,
            padding: 24,
            backgroundColor: theme.colors.surface0,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text style={{ fontSize: 13.5, color: theme.colors.foregroundMuted }}>
            请点击任意对话下方的分享图标，或输入 /share-image 打开此页面
          </Text>
        </View>
      );
    }

    return (
      <View
        testID={isWebPlatform() ? "theme-studio-preserve" : undefined}
        {...WEB_PRESERVE_ROOT_PROPS}
        style={{
          flex: 1,
          minHeight: 0,
          padding: layout.compact ? 14 : 24,
          backgroundColor: theme.colors.surface0,
          alignItems: "center",
        }}
      >
        <View
          style={{
            flex: 1,
            minHeight: 0,
            width: "100%",
            maxWidth: layout.compact ? undefined : 780,
          }}
        >
          <ShareModalBody
            agentId={agentId}
            workspaceId={workspaceId}
            hint={null}
            targetTurn={fallbackTargetTurn}
            requestSeq={requestSeq}
            store={store}
            theme={theme}
            layout={layout}
            onDone={() => undefined}
          />
        </View>
      </View>
    );
  };
}
