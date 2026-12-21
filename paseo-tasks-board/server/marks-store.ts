import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import {
  isSafeRecordKey,
  ReadMarksMapSchema,
  TASKS_PLUGIN_ID,
  type ReadMarksMap,
} from "../shared/contracts";

const MAX_MARKS = 800;

function createEmptyMarks(): ReadMarksMap {
  return Object.create(null) as ReadMarksMap;
}

function cloneToNullProtoMarks(source: ReadMarksMap): ReadMarksMap {
  const out = createEmptyMarks();
  for (const key of Object.keys(source)) {
    if (isSafeRecordKey(key) && Object.hasOwn(source, key)) {
      out[key] = source[key];
    }
  }
  return out;
}

function toPlainMarks(source: ReadMarksMap): ReadMarksMap {
  const out: ReadMarksMap = {};
  for (const key of Object.keys(source)) {
    if (isSafeRecordKey(key) && Object.hasOwn(source, key)) {
      Object.defineProperty(out, key, {
        value: source[key],
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
  }
  return out;
}

function hasUnsafeOwnKeys(value: unknown): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return Object.keys(value as Record<string, unknown>).some((key) => !isSafeRecordKey(key));
}

function expandHomePrefix(rawPath: string): string {
  const trimmed = rawPath.trim();
  if (trimmed === "~") return homedir();
  if (trimmed.startsWith("~/") || trimmed.startsWith("~\\")) {
    return join(homedir(), trimmed.slice(2));
  }
  return trimmed;
}

function resolveMarksFilePath(): string {
  const rawHome = process.env.PASEO_HOME?.trim();
  const paseoHome = rawHome ? expandHomePrefix(rawHome) : join(homedir(), ".paseo");
  return join(paseoHome, "plugin-data", TASKS_PLUGIN_ID, "marks.json");
}

function getErrorCode(err: unknown): string | undefined {
  if (err && typeof err === "object" && "code" in err) {
    const code = (err as { code?: unknown }).code;
    if (typeof code === "string") return code;
  }
  return undefined;
}

export interface SetMarkResult {
  readonly ok: boolean;
  readonly marks: ReadMarksMap;
  readonly error: string | null;
}

export class MarksStore {
  private readonly filePath = resolveMarksFilePath();
  private marks: ReadMarksMap = createEmptyMarks();
  private loadPromise: Promise<void> | null = null;
  private opChain: Promise<void> = Promise.resolve();

  private ensureLoaded(): Promise<void> {
    if (!this.loadPromise) {
      const load = (async () => {
        let raw: string;
        try {
          raw = await readFile(this.filePath, "utf8");
        } catch (err) {
          if (getErrorCode(err) === "ENOENT") {
            this.marks = createEmptyMarks();
            return;
          }
          throw err;
        }

        let parsedJson: unknown;
        try {
          parsedJson = JSON.parse(raw);
        } catch (parseErr) {
          await this.backupCorruptedFile(parseErr);
          this.marks = createEmptyMarks();
          return;
        }

        if (hasUnsafeOwnKeys(parsedJson)) {
          await this.backupCorruptedFile(new Error("Unsafe key in marks.json"));
          this.marks = createEmptyMarks();
          return;
        }

        const parsed = ReadMarksMapSchema.safeParse(parsedJson);
        if (!parsed.success) {
          await this.backupCorruptedFile(new Error("Corrupted marks.json schema"));
          this.marks = createEmptyMarks();
          return;
        }

        this.marks = cloneToNullProtoMarks(parsed.data);
      })().catch((err) => {
        // Clear loadPromise on failure so subsequent calls can retry instead of caching a rejected load.
        if (this.loadPromise === load) {
          this.loadPromise = null;
        }
        throw err;
      });
      this.loadPromise = load;
    }
    return this.loadPromise;
  }

  private async backupCorruptedFile(cause: unknown): Promise<void> {
    const backupPath = `${this.filePath}.corrupt.${Date.now()}.bak`;
    try {
      await rename(this.filePath, backupPath);
    } catch {
      const reason = cause instanceof Error ? cause.message : String(cause);
      throw new Error(`Refusing to overwrite corrupted marks file (backup failed): ${reason}`);
    }
  }

  private prune(): void {
    const entries = Object.entries(this.marks).filter(([key]) => isSafeRecordKey(key));
    if (entries.length <= MAX_MARKS) return;
    entries.sort((a, b) => b[1].updatedAt - a[1].updatedAt);
    const next = createEmptyMarks();
    for (const [key, entry] of entries.slice(0, MAX_MARKS)) {
      next[key] = entry;
    }
    this.marks = next;
  }

  private async persistNow(): Promise<void> {
    const payload = JSON.stringify(this.marks, null, 2);
    const tmpPath = `${this.filePath}.${process.pid}.${randomUUID()}.tmp`;
    try {
      await mkdir(dirname(this.filePath), { recursive: true });
      await writeFile(tmpPath, payload, "utf8");
      await rename(tmpPath, this.filePath);
    } catch (err) {
      await unlink(tmpPath).catch(() => undefined);
      throw err;
    }
  }

  async list(): Promise<ReadMarksMap> {
    await this.opChain;
    await this.ensureLoaded();
    return toPlainMarks(this.marks);
  }

  setMark(
    agentId: string,
    kind: "read" | "unread" | "clear",
    activityAt: string,
  ): Promise<SetMarkResult> {
    if (!isSafeRecordKey(agentId)) {
      return Promise.resolve({
        ok: false,
        marks: toPlainMarks(this.marks),
        error: "Invalid agent ID",
      });
    }
    const run = this.opChain.then(async (): Promise<SetMarkResult> => {
      try {
        await this.ensureLoaded();
      } catch (err) {
        return {
          ok: false,
          marks: toPlainMarks(this.marks),
          error: err instanceof Error ? err.message : String(err),
        };
      }

      const prevMarks = cloneToNullProtoMarks(this.marks);
      if (kind === "clear") {
        delete this.marks[agentId];
      } else {
        this.marks[agentId] = {
          kind,
          activityAt,
          updatedAt: Date.now(),
        };
        this.prune();
      }

      try {
        await this.persistNow();
        return { ok: true, marks: toPlainMarks(this.marks), error: null };
      } catch (err) {
        // Roll back in-memory state when disk persistence fails so memory matches disk.
        this.marks = prevMarks;
        return {
          ok: false,
          marks: toPlainMarks(this.marks),
          error: err instanceof Error ? err.message : String(err),
        };
      }
    });
    // Keep opChain alive even if an unexpected error occurs.
    this.opChain = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }
}
