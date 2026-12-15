import crypto from "node:crypto";
import { constants as fsConstants } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { RpcInput } from "@getpaseo/plugin";
import {
  BookmarkItemSchema,
  type BookmarkItem,
  type deleteBookmarkRpc,
  type listBookmarksRpc,
  type updateBookmarkRpc,
  type upsertBookmarkRpc,
} from "../shared/contracts";

const MAX_PROMPT_CHARS = 4000;
const MAX_REPLY_CHARS = 1600;
const MAX_NOTE_CHARS = 2000;
const MAX_TAGS = 20;
const MAX_BOOKMARKS = 2_000;

type DiskReadState =
  | { kind: "missing"; items: BookmarkItem[] }
  | {
      kind: "ok";
      items: BookmarkItem[];
      mtimeMs: number;
      size: number;
      hadInvalidEntries: boolean;
    }
  | { kind: "corrupt"; reason: string; mtimeMs: number; size: number };

function getBookmarksFilePath(): string {
  const paseoHome = process.env.PASEO_HOME?.trim() || path.join(os.homedir(), ".paseo");
  return path.join(
    paseoHome,
    "plugin-data",
    "paseo-chat-navigator",
    "bookmarks.json",
  );
}

function normalizeTags(raw: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const tag of raw) {
    const clean = tag.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(clean.slice(0, 48));
    if (result.length >= MAX_TAGS) break;
  }
  return result;
}

function clip(text: string, maxLen: number): string {
  const trimmed = text.trim();
  return trimmed.length <= maxLen ? trimmed : trimmed.slice(0, maxLen);
}

function normalizePromptText(text: string): string {
  return text.replace(/\s+/g, " ").trim().toLowerCase();
}

function promptsRoughlyMatch(a: string, b: string): boolean {
  const na = normalizePromptText(a);
  const nb = normalizePromptText(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  const minLen = Math.min(na.length, nb.length);
  return minLen >= 24 && (na.startsWith(nb) || nb.startsWith(na));
}

function hasStableAnchor(bm: BookmarkItem): boolean {
  return Boolean(
    bm.anchorKey ||
      bm.userMessageId ||
      bm.turnId ||
      bm.turnSeqStart !== undefined ||
      bm.turnTimestamp,
  );
}

function findMatchingBookmarkIndex(
  all: readonly BookmarkItem[],
  input: RpcInput<typeof upsertBookmarkRpc>,
  nextPrompt: string,
): number {
  if (input.id) {
    return all.findIndex((b) => b.id === input.id);
  }
  if (!input.agentId) {
    return -1;
  }

  if (input.anchorKey) {
    const idx = all.findIndex(
      (b) => b.agentId === input.agentId && b.anchorKey === input.anchorKey,
    );
    if (idx >= 0) return idx;
  }

  if (input.userMessageId) {
    const idx = all.findIndex(
      (b) => b.agentId === input.agentId && b.userMessageId === input.userMessageId,
    );
    if (idx >= 0) return idx;
  }

  if (input.turnId) {
    const idx = all.findIndex(
      (b) => b.agentId === input.agentId && b.turnId === input.turnId,
    );
    if (idx >= 0) return idx;
  }

  if (input.turnSeqStart !== undefined) {
    const idx = all.findIndex(
      (b) =>
        b.agentId === input.agentId &&
        b.turnSeqStart === input.turnSeqStart &&
        (!nextPrompt || promptsRoughlyMatch(b.promptText, nextPrompt)),
    );
    if (idx >= 0) return idx;
  }

  if (input.turnTimestamp) {
    const idx = all.findIndex(
      (b) =>
        b.agentId === input.agentId &&
        b.turnTimestamp === input.turnTimestamp &&
        (!nextPrompt || promptsRoughlyMatch(b.promptText, nextPrompt)),
    );
    if (idx >= 0) return idx;
  }

  // Upgrade legacy bookmarks saved before stable anchors were introduced,
  // matching strictly by prompt content (never by turnIndex alone when prompt differs).
  if (nextPrompt) {
    let fallbackIdx = -1;
    for (let i = 0; i < all.length; i += 1) {
      const b = all[i];
      if (b.agentId !== input.agentId || hasStableAnchor(b)) continue;
      if (!promptsRoughlyMatch(b.promptText, nextPrompt)) continue;
      if (b.turnIndex === input.turnIndex) {
        return i;
      }
      if (fallbackIdx < 0) {
        fallbackIdx = i;
      }
    }
    if (fallbackIdx >= 0) return fallbackIdx;
  } else if (input.turnIndex > 0) {
    return all.findIndex(
      (b) =>
        b.agentId === input.agentId &&
        !hasStableAnchor(b) &&
        b.promptText.trim().length === 0 &&
        b.turnIndex === input.turnIndex,
    );
  }

  return -1;
}

export class BookmarksService {
  private writeQueue: Promise<void> = Promise.resolve();
  private cache: BookmarkItem[] | null = null;
  private cacheMtimeMs = 0;
  private cacheSize = 0;
  private cacheHadInvalidEntries = false;
  private lastBackedUpSignature: string | null = null;
  private lastBackupPath: string | null = null;

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.writeQueue.then(task, task);
    this.writeQueue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  private async backupCorruptFile(
    filePath: string,
    mtimeMs: number,
    size: number,
  ): Promise<string> {
    const signature = `${mtimeMs}:${size}`;
    if (this.lastBackedUpSignature === signature && this.lastBackupPath) {
      const exists = await fs
        .stat(this.lastBackupPath)
        .then(() => true)
        .catch(() => false);
      if (exists) {
        return this.lastBackupPath;
      }
    }

    const dir = path.dirname(filePath);
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const primaryBackup = path.join(dir, `bookmarks.corrupt.${stamp}.json`);
    try {
      await fs.copyFile(filePath, primaryBackup, fsConstants.COPYFILE_EXCL);
      this.lastBackedUpSignature = signature;
      this.lastBackupPath = primaryBackup;
      return primaryBackup;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException | undefined)?.code;
      if (code === "EEXIST") {
        const uniqueBackup = path.join(
          dir,
          `bookmarks.corrupt.${stamp}.${crypto.randomUUID().slice(0, 8)}.json`,
        );
        await fs.copyFile(filePath, uniqueBackup, fsConstants.COPYFILE_EXCL);
        this.lastBackedUpSignature = signature;
        this.lastBackupPath = uniqueBackup;
        return uniqueBackup;
      }
      throw new Error(
        `Refusing to overwrite corrupted bookmarks.json because backup failed: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }
  }

  private async readDiskState(): Promise<DiskReadState> {
    const filePath = getBookmarksFilePath();
    let stat;
    try {
      stat = await fs.stat(filePath);
    } catch (err) {
      const code = (err as NodeJS.ErrnoException | undefined)?.code;
      if (code === "ENOENT") {
        this.cache = [];
        this.cacheMtimeMs = 0;
        this.cacheSize = 0;
        this.cacheHadInvalidEntries = false;
        return { kind: "missing", items: [] };
      }
      throw err;
    }

    if (
      this.cache !== null &&
      !this.cacheHadInvalidEntries &&
      stat.mtimeMs === this.cacheMtimeMs &&
      stat.size === this.cacheSize
    ) {
      return {
        kind: "ok",
        items: this.cache,
        mtimeMs: stat.mtimeMs,
        size: stat.size,
        hadInvalidEntries: false,
      };
    }

    const raw = await fs.readFile(filePath, "utf8");
    if (raw.trim().length === 0) {
      return {
        kind: "corrupt",
        reason: "bookmarks.json is empty or truncated",
        mtimeMs: stat.mtimeMs,
        size: stat.size,
      };
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return {
        kind: "corrupt",
        reason: "bookmarks.json contains invalid JSON",
        mtimeMs: stat.mtimeMs,
        size: stat.size,
      };
    }

    if (!Array.isArray(parsed)) {
      return {
        kind: "corrupt",
        reason: "bookmarks.json root value is not an array",
        mtimeMs: stat.mtimeMs,
        size: stat.size,
      };
    }

    const items: BookmarkItem[] = [];
    let invalidCount = 0;
    for (const entry of parsed) {
      const valid = BookmarkItemSchema.safeParse(entry);
      if (valid.success) {
        items.push(valid.data);
      } else {
        invalidCount += 1;
      }
    }

    if (parsed.length > 0 && items.length === 0) {
      return {
        kind: "corrupt",
        reason: "all entries in bookmarks.json failed schema validation",
        mtimeMs: stat.mtimeMs,
        size: stat.size,
      };
    }

    items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    this.cache = items;
    this.cacheMtimeMs = stat.mtimeMs;
    this.cacheSize = stat.size;
    this.cacheHadInvalidEntries = invalidCount > 0;
    return {
      kind: "ok",
      items,
      mtimeMs: stat.mtimeMs,
      size: stat.size,
      hadInvalidEntries: invalidCount > 0,
    };
  }

  private async writeAll(items: BookmarkItem[]): Promise<void> {
    const filePath = getBookmarksFilePath();
    const dir = path.dirname(filePath);
    await fs.mkdir(dir, { recursive: true });
    const sorted = [...items].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const tmpPath = `${filePath}.tmp.${process.pid}.${crypto.randomUUID()}`;
    try {
      await fs.writeFile(tmpPath, JSON.stringify(sorted, null, 2), "utf8");
      await fs.rename(tmpPath, filePath);
    } catch (err) {
      await fs.unlink(tmpPath).catch(() => {});
      throw err;
    }
    const stat = await fs.stat(filePath).catch(() => null);
    this.cache = sorted;
    this.cacheMtimeMs = stat?.mtimeMs ?? Date.now();
    this.cacheSize = stat?.size ?? 0;
    this.cacheHadInvalidEntries = false;
  }

  async list(input: RpcInput<typeof listBookmarksRpc>): Promise<{ bookmarks: BookmarkItem[] }> {
    return this.enqueue(async () => {
      let all: BookmarkItem[];
      try {
        const state = await this.readDiskState();
        if (state.kind === "corrupt") {
          // Never overwrite or poison cache on read; keep last known good cache if any.
          all = this.cache ?? [];
        } else {
          all = state.items;
        }
      } catch {
        all = this.cache ?? [];
      }

      const filtered = all.filter((item) => {
        if (input.agentId && item.agentId !== input.agentId) return false;
        if (input.workspaceId && item.workspaceId !== input.workspaceId) return false;
        return true;
      });
      return { bookmarks: filtered };
    });
  }

  async upsert(
    input: RpcInput<typeof upsertBookmarkRpc>,
  ): Promise<{ bookmark: BookmarkItem; created: boolean }> {
    return this.enqueue(async () => {
      const filePath = getBookmarksFilePath();
      const state = await this.readDiskState();
      let all: BookmarkItem[];
      if (state.kind === "corrupt") {
        // Preserve the corrupted file verbatim before starting a clean bookmarks.json.
        await this.backupCorruptFile(filePath, state.mtimeMs, state.size);
        all = [];
      } else {
        if (state.kind === "ok" && state.hadInvalidEntries) {
          await this.backupCorruptFile(filePath, state.mtimeMs, state.size);
        }
        all = state.items;
      }

      const nextPrompt = clip(input.promptText, MAX_PROMPT_CHARS);
      const nextReply = clip(input.replySnippet ?? "", MAX_REPLY_CHARS);
      const nextNote = clip(input.note ?? "", MAX_NOTE_CHARS);
      const nextTags = normalizeTags(input.tags ?? []);

      const existingIndex = findMatchingBookmarkIndex(all, input, nextPrompt);

      if (existingIndex >= 0) {
        const prev = all[existingIndex];
        const nextPaseoAgentId = input.paseoAgentId ?? prev.paseoAgentId;
        const nextAnchorKey = input.anchorKey ?? prev.anchorKey;
        const nextTurnId = input.turnId ?? prev.turnId;
        const nextUserMessageId = input.userMessageId ?? prev.userMessageId;
        const nextTurnSeqStart = input.turnSeqStart ?? prev.turnSeqStart;
        const nextTurnTimestamp = input.turnTimestamp ?? prev.turnTimestamp;
        const updated: BookmarkItem = {
          ...prev,
          ...(nextPaseoAgentId ? { paseoAgentId: nextPaseoAgentId } : {}),
          workspaceId: input.workspaceId || prev.workspaceId,
          workspaceName: input.workspaceName || prev.workspaceName,
          turnIndex: input.turnIndex > 0 ? input.turnIndex : prev.turnIndex,
          ...(nextAnchorKey ? { anchorKey: nextAnchorKey } : {}),
          ...(nextTurnId ? { turnId: nextTurnId } : {}),
          ...(nextUserMessageId ? { userMessageId: nextUserMessageId } : {}),
          ...(nextTurnSeqStart !== undefined ? { turnSeqStart: nextTurnSeqStart } : {}),
          ...(nextTurnTimestamp ? { turnTimestamp: nextTurnTimestamp } : {}),
          promptText: nextPrompt || prev.promptText,
          replySnippet: nextReply || prev.replySnippet,
          note: input.note !== undefined ? nextNote : prev.note,
          tags: input.tags !== undefined ? nextTags : prev.tags,
          ...(input.provider ? { provider: input.provider } : {}),
        };
        const nextList = [...all];
        nextList[existingIndex] = updated;
        await this.writeAll(nextList);
        return { bookmark: updated, created: false };
      }

      const createdItem: BookmarkItem = {
        id: input.id ?? crypto.randomUUID(),
        agentId: input.agentId,
        ...(input.paseoAgentId ? { paseoAgentId: input.paseoAgentId } : {}),
        workspaceId: input.workspaceId,
        workspaceName: input.workspaceName,
        turnIndex: input.turnIndex,
        ...(input.anchorKey ? { anchorKey: input.anchorKey } : {}),
        ...(input.turnId ? { turnId: input.turnId } : {}),
        ...(input.userMessageId ? { userMessageId: input.userMessageId } : {}),
        ...(input.turnSeqStart !== undefined ? { turnSeqStart: input.turnSeqStart } : {}),
        ...(input.turnTimestamp ? { turnTimestamp: input.turnTimestamp } : {}),
        promptText: nextPrompt,
        replySnippet: nextReply,
        note: nextNote,
        tags: nextTags,
        createdAt: new Date().toISOString(),
        ...(input.provider ? { provider: input.provider } : {}),
      };
      const nextList = [createdItem, ...all];
      if (nextList.length > MAX_BOOKMARKS) {
        nextList.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        nextList.length = MAX_BOOKMARKS;
      }
      await this.writeAll(nextList);
      return { bookmark: createdItem, created: true };
    });
  }

  async update(
    input: RpcInput<typeof updateBookmarkRpc>,
  ): Promise<{ bookmark: BookmarkItem | null }> {
    return this.enqueue(async () => {
      const filePath = getBookmarksFilePath();
      const state = await this.readDiskState();
      if (state.kind === "corrupt") {
        const backupPath = await this.backupCorruptFile(filePath, state.mtimeMs, state.size);
        throw new Error(
          `bookmarks.json is corrupted (${state.reason}); backed up to ${path.basename(backupPath)} and blocked overwrite`,
        );
      }
      if (state.kind === "ok" && state.hadInvalidEntries) {
        await this.backupCorruptFile(filePath, state.mtimeMs, state.size);
      }
      const all = state.items;
      const idx = all.findIndex((b) => b.id === input.id);
      if (idx < 0) return { bookmark: null };
      const updated: BookmarkItem = {
        ...all[idx],
        note: clip(input.note, MAX_NOTE_CHARS),
        tags: normalizeTags(input.tags),
      };
      const nextList = [...all];
      nextList[idx] = updated;
      await this.writeAll(nextList);
      return { bookmark: updated };
    });
  }

  async delete(input: RpcInput<typeof deleteBookmarkRpc>): Promise<{ deleted: boolean }> {
    return this.enqueue(async () => {
      const filePath = getBookmarksFilePath();
      const state = await this.readDiskState();
      if (state.kind === "corrupt") {
        const backupPath = await this.backupCorruptFile(filePath, state.mtimeMs, state.size);
        throw new Error(
          `bookmarks.json is corrupted (${state.reason}); backed up to ${path.basename(backupPath)} and blocked overwrite`,
        );
      }
      if (state.kind === "ok" && state.hadInvalidEntries) {
        await this.backupCorruptFile(filePath, state.mtimeMs, state.size);
      }
      const all = state.items;
      const nextList = all.filter((b) => b.id !== input.id);
      if (nextList.length === all.length) {
        return { deleted: false };
      }
      await this.writeAll(nextList);
      return { deleted: true };
    });
  }
}
