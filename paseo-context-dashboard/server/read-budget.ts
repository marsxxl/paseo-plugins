/**
 * Bounded concurrent read budget for on-demand JSONL log inspection.
 * Caps total simultaneous in-flight log bytes (64 MiB) and concurrency (4)
 * so heavy sessions never spike Paseo Daemon memory or stall concurrent chat turns.
 */
const MIB = 1024 * 1024;
const DEFAULT_MAX_BYTES = 64 * MIB;
const DEFAULT_MAX_READS = 4;

interface Waiter {
  bytes: number;
  start: () => void;
}

export class ReadBudget {
  private readonly waiting: Waiter[] = [];
  private active = 0;
  private used = 0;

  constructor(
    private readonly maxBytes = DEFAULT_MAX_BYTES,
    private readonly maxReads = DEFAULT_MAX_READS,
  ) {}

  async run<T>(estimatedBytes: number, task: () => Promise<T>): Promise<T> {
    const reserved = this.clampBytes(estimatedBytes);
    if (this.active >= this.maxReads || (this.active > 0 && this.used + reserved > this.maxBytes)) {
      await new Promise<void>((resolve) => {
        this.waiting.push({ bytes: reserved, start: resolve });
      });
    } else {
      this.active += 1;
      this.used += reserved;
    }

    try {
      return await task();
    } finally {
      this.active = Math.max(0, this.active - 1);
      this.used = Math.max(0, this.used - reserved);
      this.drain();
    }
  }

  private clampBytes(bytes: number): number {
    if (!Number.isFinite(bytes) || bytes <= 0) return MIB;
    return Math.min(this.maxBytes, Math.max(1, Math.round(bytes)));
  }

  private drain(): void {
    while (this.waiting.length > 0 && this.active < this.maxReads) {
      const next = this.waiting[0]!;
      if (this.active > 0 && this.used + next.bytes > this.maxBytes) break;
      this.waiting.shift();
      this.active += 1;
      this.used += next.bytes;
      next.start();
    }
  }
}

export const inspectorReadBudget = new ReadBudget();
