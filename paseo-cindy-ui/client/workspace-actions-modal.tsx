import type { WorkspaceRef } from "@getpaseo/plugin/client";
import { Icon } from "@getpaseo/plugin/client/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ViewProps,
} from "react-native";
import type { CindyStrings } from "./i18n";
import { CINDY_COLORS, type CindySurfaceTokens } from "./palette";

const WEB_IGNORE_ATTR = (
  Platform.OS === "web" ? { dataSet: { tsIgnore: "1", pfdIgnore: "1" } } : {}
) as Pick<ViewProps, never>;

export interface CindyArchiveWarning {
  readonly message: string;
  readonly code?: string;
  readonly pluginName?: string;
}

export interface CindyArchiveResult {
  readonly ok: boolean;
  readonly warnings?: readonly CindyArchiveWarning[];
}

export interface CindyWorkspaceActionTarget {
  readonly ref: WorkspaceRef | null;
  readonly workspaceId: string;
  readonly agentId: string | null;
  readonly hostId: string;
  readonly projectKey: string;
  readonly title: string;
  readonly defaultName: string;
  readonly hasCustomTitle: boolean;
  readonly projectDisplayName: string;
  readonly directory: string | null;
  readonly kind: string;
  readonly isManagedDirectory?: boolean;
  readonly indicator: string;
  readonly pinned: boolean;
  readonly isArchived: boolean;
  readonly isEmptyWorkspace?: boolean;
  readonly modelLabel: string | null;
  readonly allowArchive?: boolean;
  readonly allowRestore?: boolean;
  readonly allowDelete?: boolean;
}

export interface CindyWorkspaceMenuCallbacks {
  readonly onTogglePin: (target: CindyWorkspaceActionTarget) => Promise<void> | void;
  readonly onRename: (target: CindyWorkspaceActionTarget, nextTitle: string | null) => Promise<boolean>;
  readonly onCopyTitle: (target: CindyWorkspaceActionTarget) => void;
  readonly onCopyPath: (target: CindyWorkspaceActionTarget) => void;
  readonly onArchive: (
    target: CindyWorkspaceActionTarget,
    options?: { readonly force?: boolean; readonly confirmedRunning?: boolean },
  ) => Promise<CindyArchiveResult>;
  readonly onRestore?: (target: CindyWorkspaceActionTarget) => Promise<boolean>;
  readonly onDelete: (target: CindyWorkspaceActionTarget) => Promise<boolean>;
}

export type CindyWorkspaceMenuMode =
  | "menu"
  | "rename"
  | "confirm-archive"
  | "confirm-delete";

interface CindyWorkspaceActionsModalProps {
  readonly target: CindyWorkspaceActionTarget | null;
  readonly initialMode: CindyWorkspaceMenuMode;
  readonly initialArchiveWarnings?: readonly CindyArchiveWarning[];
  readonly tokens: CindySurfaceTokens;
  readonly strings: CindyStrings;
  readonly callbacks: CindyWorkspaceMenuCallbacks;
  readonly onClose: () => void;
}

/**
 * Pure React Native fallback action modal used on iOS / Android (or when desktop anchor is unavailable).
 * Mirrors every action in the Web floating context menu with zero browser DOM usage.
 */
export function CindyWorkspaceActionsModal({
  target,
  initialMode,
  initialArchiveWarnings,
  tokens,
  strings,
  callbacks,
  onClose,
}: CindyWorkspaceActionsModalProps) {
  const [mode, setMode] = useState<CindyWorkspaceMenuMode>(initialMode);
  const [archiveWarnings, setArchiveWarnings] = useState<readonly CindyArchiveWarning[]>(
    initialArchiveWarnings ?? [],
  );
  const [draftTitle, setDraftTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [holdingDelete, setHoldingDelete] = useState(false);
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancelHoldDelete = useCallback(() => {
    if (holdTimerRef.current !== null) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    setHoldingDelete(false);
  }, []);

  useEffect(() => {
    if (!target) return;
    cancelHoldDelete();
    setMode(initialMode);
    setArchiveWarnings(initialArchiveWarnings ?? []);
    setDraftTitle(target.title);
    setBusy(false);
  }, [target, initialMode, initialArchiveWarnings, cancelHoldDelete]);

  useEffect(() => cancelHoldDelete, [cancelHoldDelete]);

  if (!target) return null;

  const subtitle = [
    target.projectDisplayName,
    target.modelLabel,
    target.isArchived ? strings.archivedBadge : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const deleteDesc = target.isEmptyWorkspace
    ? target.isManagedDirectory
      ? strings.confirmDeleteEmptyManagedDirDesc
      : strings.confirmDeleteEmptyWorkspaceDesc
    : target.isArchived
      ? target.isManagedDirectory
        ? strings.confirmDeleteArchivedManagedDirDesc
        : strings.confirmDeleteArchivedDesc
      : target.kind === "worktree"
        ? strings.confirmDeleteWorktreeDesc
        : target.isManagedDirectory
          ? strings.confirmDeleteManagedDirDesc
          : strings.confirmDeleteLocalDesc;

  const submitRename = async (resetToDefault: boolean) => {
    if (busy) return;
    setBusy(true);
    try {
      const trimmed = draftTitle.trim();
      const nextTitle = resetToDefault ? null : trimmed.length > 0 ? trimmed : null;
      const ok = await callbacks.onRename(target, nextTitle);
      if (ok) onClose();
    } finally {
      setBusy(false);
    }
  };

  const confirmArchive = async (force: boolean) => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await callbacks.onArchive(target, {
        force,
        confirmedRunning: !force && archiveWarnings.length === 0,
      });
      if (res.ok) {
        onClose();
        return;
      }
      if (res.warnings && res.warnings.length > 0) {
        setArchiveWarnings(res.warnings);
        setMode("confirm-archive");
      }
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = async () => {
    if (busy) return;
    cancelHoldDelete();
    setBusy(true);
    try {
      const ok = await callbacks.onDelete(target);
      if (ok) onClose();
    } finally {
      setBusy(false);
    }
  };

  const beginHoldDelete = () => {
    if (busy || holdTimerRef.current !== null) return;
    setHoldingDelete(true);
    holdTimerRef.current = setTimeout(() => {
      holdTimerRef.current = null;
      setHoldingDelete(false);
      void confirmDelete();
    }, 680);
  };

  const holdLabel = /[\u4e00-\u9fff]/.test(strings.confirmDeleteBtn)
    ? `按住${strings.confirmDeleteBtn}`
    : `Hold to ${strings.confirmDeleteBtn}`;

  const dangerHoverBg = tokens.dark ? "rgba(217, 31, 55, 0.18)" : "rgba(217, 31, 55, 0.08)";

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} {...WEB_IGNORE_ATTR}>
        <Pressable
          style={[
            styles.card,
            {
              backgroundColor: tokens.panelBg,
              borderColor: tokens.border,
            },
          ]}
          onPress={(e) => e.stopPropagation()}
          {...WEB_IGNORE_ATTR}
        >
          {mode === "menu" ? (
            <>
              <View style={styles.header}>
                <Text
                  numberOfLines={1}
                  style={[styles.headerTitle, { color: tokens.textEmphasis }]}
                >
                  {target.title}
                </Text>
                {subtitle ? (
                  <Text
                    numberOfLines={1}
                    style={[styles.headerSub, { color: tokens.textTertiary }]}
                  >
                    {subtitle}
                  </Text>
                ) : null}
              </View>

              <View style={[styles.sep, { backgroundColor: tokens.border }]} />

              {!target.isArchived && target.ref !== null ? (
                <>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      onClose();
                      void callbacks.onTogglePin(target);
                    }}
                    style={({ pressed }) => [
                      styles.menuRow,
                      pressed && { backgroundColor: tokens.hoverBg },
                    ]}
                  >
                    <Icon
                      name={target.pinned ? "PinOff" : "Pin"}
                      size={15}
                      color={tokens.textSecondary}
                    />
                    <Text style={[styles.menuRowText, { color: tokens.textPrimary }]}>
                      {target.pinned ? strings.actionUnpin : strings.actionPin}
                    </Text>
                  </Pressable>

                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setMode("rename")}
                    style={({ pressed }) => [
                      styles.menuRow,
                      pressed && { backgroundColor: tokens.hoverBg },
                    ]}
                  >
                    <Icon name="Pencil" size={15} color={tokens.textSecondary} />
                    <Text style={[styles.menuRowText, { color: tokens.textPrimary }]}>
                      {strings.actionRename}
                    </Text>
                  </Pressable>

                  <View style={[styles.sep, { backgroundColor: tokens.border }]} />
                </>
              ) : target.isArchived && callbacks.onRestore && target.allowRestore !== false ? (
                <>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      onClose();
                      void callbacks.onRestore?.(target);
                    }}
                    style={({ pressed }) => [
                      styles.menuRow,
                      pressed && { backgroundColor: tokens.hoverBg },
                    ]}
                  >
                    <Icon name="RotateCcw" size={15} color={tokens.textSecondary} />
                    <Text style={[styles.menuRowText, { color: tokens.textPrimary }]}>
                      {strings.actionRestore}
                    </Text>
                  </Pressable>

                  <View style={[styles.sep, { backgroundColor: tokens.border }]} />
                </>
              ) : null}

              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  onClose();
                  callbacks.onCopyTitle(target);
                }}
                style={({ pressed }) => [
                  styles.menuRow,
                  pressed && { backgroundColor: tokens.hoverBg },
                ]}
              >
                <Icon name="Copy" size={15} color={tokens.textSecondary} />
                <Text style={[styles.menuRowText, { color: tokens.textPrimary }]}>
                  {strings.actionCopyTitle}
                </Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  onClose();
                  callbacks.onCopyPath(target);
                }}
                style={({ pressed }) => [
                  styles.menuRow,
                  pressed && { backgroundColor: tokens.hoverBg },
                ]}
              >
                <Icon name="Folder" size={15} color={tokens.textSecondary} />
                <Text style={[styles.menuRowText, { color: tokens.textPrimary }]}>
                  {strings.actionCopyPath}
                </Text>
              </Pressable>

              {(!target.isArchived && target.allowArchive !== false) || target.allowDelete !== false ? (
                <View style={[styles.sep, { backgroundColor: tokens.border }]} />
              ) : null}

              {!target.isArchived && target.allowArchive !== false ? (
                <Pressable
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={() => {
                    if (
                      target.indicator === "running" ||
                      target.indicator === "waiting" ||
                      target.indicator === "needs_input"
                    ) {
                      setArchiveWarnings([]);
                      setMode("confirm-archive");
                      return;
                    }
                    void confirmArchive(false);
                  }}
                  style={({ pressed }) => [
                    styles.menuRow,
                    pressed && { backgroundColor: tokens.hoverBg },
                  ]}
                >
                  <Icon name="Archive" size={15} color={tokens.textSecondary} />
                  <Text style={[styles.menuRowText, { color: tokens.textPrimary }]}>
                    {strings.actionArchive}
                  </Text>
                </Pressable>
              ) : null}

              {target.allowDelete !== false ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setMode("confirm-delete")}
                  style={({ pressed }) => [
                    styles.menuRow,
                    pressed && { backgroundColor: dangerHoverBg },
                  ]}
                >
                  <Icon name="Trash2" size={15} color={CINDY_COLORS.statusError} />
                  <Text
                    style={[
                      styles.menuRowText,
                      styles.menuRowDangerText,
                      { color: CINDY_COLORS.statusError },
                    ]}
                  >
                    {strings.actionDelete}
                  </Text>
                </Pressable>
              ) : null}
            </>
          ) : mode === "rename" ? (
            <View style={styles.formBody}>
              <Text style={[styles.headerTitle, { color: tokens.textEmphasis }]}>
                {strings.actionRenameTitle}
              </Text>
              <TextInput
                value={draftTitle}
                onChangeText={setDraftTitle}
                placeholder={target.defaultName}
                placeholderTextColor={tokens.textTertiary}
                autoFocus
                onSubmitEditing={() => void submitRename(false)}
                style={[
                  styles.input,
                  {
                    color: tokens.textPrimary,
                    backgroundColor: tokens.cardBg,
                    borderColor: tokens.border,
                  },
                ]}
              />
              <View style={styles.btnRow}>
                {target.hasCustomTitle ? (
                  <Pressable
                    accessibilityRole="button"
                    disabled={busy}
                    onPress={() => void submitRename(true)}
                    style={[styles.btnOutline, { borderColor: tokens.border }]}
                  >
                    <Text style={[styles.btnText, { color: tokens.textSecondary }]}>
                      {strings.actionResetTitle}
                    </Text>
                  </Pressable>
                ) : null}
                <Pressable
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={() => setMode("menu")}
                  style={[styles.btnOutline, { borderColor: tokens.border }]}
                >
                  <Text style={[styles.btnText, { color: tokens.textPrimary }]}>
                    {strings.actionBack}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={() => void submitRename(false)}
                  style={[styles.btnSolid, { backgroundColor: tokens.ctaBg }]}
                >
                  <Text style={[styles.btnText, { color: tokens.ctaFg }]}>
                    {strings.actionSave}
                  </Text>
                </Pressable>
              </View>
            </View>
          ) : mode === "confirm-archive" ? (
            <View style={styles.formBody}>
              <Text style={[styles.headerTitle, { color: tokens.textEmphasis }]}>
                {archiveWarnings.length > 0
                  ? strings.confirmArchiveWarningsTitle
                  : strings.confirmArchiveTitle}
              </Text>
              <Text style={[styles.desc, { color: tokens.textSecondary }]}>
                {archiveWarnings.length > 0
                  ? strings.confirmArchiveWarningsDesc
                  : strings.confirmArchiveDesc}
              </Text>
              {archiveWarnings.length > 0 ? (
                <View style={styles.warningList}>
                  {archiveWarnings.map((w, idx) => (
                    <Text
                      key={`${w.code ?? "warn"}-${idx}`}
                      style={[
                        styles.warningItem,
                        {
                          color: tokens.textPrimary,
                          backgroundColor: tokens.cardBg,
                          borderColor: tokens.border,
                        },
                      ]}
                    >
                      {w.pluginName ? `[${w.pluginName}] ${w.message}` : `• ${w.message}`}
                    </Text>
                  ))}
                </View>
              ) : null}
              <View style={styles.btnRow}>
                <Pressable
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={onClose}
                  style={[styles.btnOutline, { borderColor: tokens.border }]}
                >
                  <Text style={[styles.btnText, { color: tokens.textPrimary }]}>
                    {strings.actionCancel}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={() => void confirmArchive(archiveWarnings.length > 0)}
                  style={[
                    styles.btnSolid,
                    {
                      backgroundColor:
                        archiveWarnings.length > 0
                          ? CINDY_COLORS.statusError
                          : CINDY_COLORS.thinkingOrange,
                    },
                  ]}
                >
                  <Text style={[styles.btnText, { color: "#FFFFFF" }]}>
                    {busy
                      ? strings.confirmArchivingBtn
                      : archiveWarnings.length > 0
                        ? strings.confirmForceArchiveBtn
                        : strings.confirmArchiveBtn}
                  </Text>
                </Pressable>
              </View>
            </View>
          ) : target.allowDelete !== false ? (
            <View style={styles.formBody}>
              <Text style={[styles.headerTitle, { color: tokens.textEmphasis }]}>
                {strings.confirmDeleteTitle}
              </Text>
              <Text
                numberOfLines={1}
                style={[styles.headerSub, { color: tokens.textTertiary }]}
              >
                {target.title}
              </Text>
              <Text style={[styles.desc, { color: tokens.textSecondary }]}>
                {deleteDesc}
              </Text>
              <View style={styles.btnRow}>
                <Pressable
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={onClose}
                  style={[styles.btnOutline, { borderColor: tokens.border }]}
                >
                  <Text style={[styles.btnText, { color: tokens.textPrimary }]}>
                    {strings.actionCancel}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={holdLabel}
                  disabled={busy}
                  onPressIn={beginHoldDelete}
                  onPressOut={cancelHoldDelete}
                  style={[
                    styles.btnSolid,
                    styles.holdDeleteBtn,
                    {
                      backgroundColor: CINDY_COLORS.statusError,
                      opacity: busy ? 0.75 : 1,
                      transform: [{ scale: holdingDelete ? 0.972 : 1 }],
                    },
                  ]}
                  {...(Platform.OS === "web"
                    ? ({
                        dataSet: {
                          cindyHoldBtn: "1",
                          ...(holdingDelete ? { cindyHolding: "1" } : {}),
                        },
                      } as Pick<ViewProps, never>)
                    : {})}
                >
                  {Platform.OS === "web" ? (
                    <View
                      pointerEvents="none"
                      style={[
                        styles.holdFillOverlay,
                        {
                          transform: [{ scaleX: holdingDelete ? 1 : 0 }],
                        },
                        ({
                          transformOrigin: "left center",
                          transition: holdingDelete
                            ? "transform 680ms linear"
                            : "transform 180ms ease-out",
                        } as unknown as Record<string, unknown>),
                      ]}
                    />
                  ) : null}
                  <Text style={[styles.btnText, { color: "#FFFFFF", zIndex: 1 }]}>
                    {busy ? strings.confirmDeletingBtn : holdLabel}
                  </Text>
                </Pressable>
              </View>
            </View>
          ) : null}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.36)",
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
  },
  card: {
    width: "100%",
    maxWidth: 320,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 8,
    gap: 2,
  },
  header: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    gap: 2,
  },
  headerTitle: {
    fontSize: 13.5,
    fontWeight: "600",
  },
  headerSub: {
    fontSize: 11.5,
  },
  sep: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 4,
    marginHorizontal: 6,
  },
  menuRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderRadius: 8,
  },
  menuRowText: {
    fontSize: 13,
    fontWeight: "500",
  },
  menuRowDangerText: {
    fontWeight: "600",
  },
  formBody: {
    padding: 8,
    gap: 10,
  },
  desc: {
    fontSize: 12,
    lineHeight: 17,
  },
  warningList: {
    gap: 5,
  },
  warningItem: {
    fontSize: 11.5,
    lineHeight: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 7,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
  },
  btnRow: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 8,
    marginTop: 2,
  },
  btnOutline: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  btnSolid: {
    borderRadius: 8,
    paddingHorizontal: 13,
    paddingVertical: 7,
  },
  holdDeleteBtn: {
    position: "relative",
    overflow: "hidden",
  },
  holdFillOverlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: "rgba(255, 255, 255, 0.24)",
  },
  btnText: {
    fontSize: 12.5,
    fontWeight: "600",
  },
});
