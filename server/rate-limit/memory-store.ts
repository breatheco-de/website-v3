import type { RateLimitStore } from "./types.js";

type Bucket = { count: number; expiresAt: number };

/**
 * In-memory fixed-window store. Counters are per Node process and lost on restart.
 */
export class MemoryRateLimitStore implements RateLimitStore {
  private buckets = new Map<string, Bucket>();
  private pruneTimer: ReturnType<typeof setInterval> | null = null;

  constructor(opts?: { pruneIntervalMs?: number }) {
    const interval = opts?.pruneIntervalMs ?? 60_000;
    this.pruneTimer = setInterval(() => this.prune(), interval);
    if (this.pruneTimer.unref) this.pruneTimer.unref();
  }

  getCount(key: string): number {
    const bucket = this.buckets.get(key);
    if (!bucket) return 0;
    if (bucket.expiresAt <= Date.now()) {
      this.buckets.delete(key);
      return 0;
    }
    return bucket.count;
  }

  increment(key: string, windowMs: number): number {
    return this.incrementBy(key, windowMs, 1);
  }

  incrementBy(key: string, windowMs: number, n: number): number {
    const add = Math.max(0, Math.floor(n));
    if (add === 0) return this.getCount(key);
    const now = Date.now();
    const existing = this.buckets.get(key);
    if (!existing || existing.expiresAt <= now) {
      const next = { count: add, expiresAt: now + windowMs };
      this.buckets.set(key, next);
      return add;
    }
    existing.count += add;
    return existing.count;
  }

  reset(): void {
    this.buckets.clear();
  }

  private prune(): void {
    const now = Date.now();
    for (const [key, bucket] of this.buckets) {
      if (bucket.expiresAt <= now) this.buckets.delete(key);
    }
  }

  destroy(): void {
    if (this.pruneTimer) clearInterval(this.pruneTimer);
    this.pruneTimer = null;
    this.buckets.clear();
  }
}

let defaultStore: MemoryRateLimitStore | null = null;

export function getDefaultRateLimitStore(): MemoryRateLimitStore {
  if (!defaultStore) defaultStore = new MemoryRateLimitStore();
  return defaultStore;
}

/** @internal tests */
export function resetDefaultRateLimitStore(): void {
  defaultStore?.reset();
}
