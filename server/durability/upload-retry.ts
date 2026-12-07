/**
 * Bounded GCS encrypted upload retry after local write succeeded.
 * 2s → 10s → 30s → 2m → 10m (~6 attempts / ~15m), then quiet periodic + on next write.
 */

import { encryptedGcsWriteKey } from "../encrypted-blob-store";
import { child } from "../logger";

const log = child({ module: "durability-upload" });

const BACKOFF_MS = [2_000, 10_000, 30_000, 120_000, 600_000, 600_000] as const;
const QUIET_PERIODIC_MS = 20 * 60_000;

type Pending = {
  getPayload: () => string;
  attempt: number;
  timer: ReturnType<typeof setTimeout> | null;
  exhausted: boolean;
};

const pending = new Map<string, Pending>();
const behindKeys = new Set<string>();
let quietTimer: ReturnType<typeof setInterval> | null = null;

export function isDurabilityBackupBehind(): boolean {
  return behindKeys.size > 0;
}

export function getDurabilityBackupBehindKeys(): string[] {
  return Array.from(behindKeys);
}

function ensureQuietTimer(): void {
  if (quietTimer) return;
  quietTimer = setInterval(() => {
    for (const [key, p] of Array.from(pending.entries())) {
      if (!p.exhausted) continue;
      void tryUpload(key, true);
    }
  }, QUIET_PERIODIC_MS);
  if (typeof quietTimer === "object" && "unref" in quietTimer) {
    quietTimer.unref?.();
  }
}

async function tryUpload(gcsKey: string, fromQuietOrWrite: boolean): Promise<boolean> {
  const p = pending.get(gcsKey);
  if (!p) return true;
  try {
    const plaintext = p.getPayload();
    await encryptedGcsWriteKey(gcsKey, plaintext);
    if (p.timer) clearTimeout(p.timer);
    pending.delete(gcsKey);
    behindKeys.delete(gcsKey);
    log.info({ gcsKey }, "durability upload ok");
    return true;
  } catch (err) {
    log.warn({ err, gcsKey, attempt: p.attempt }, "durability upload failed");
    behindKeys.add(gcsKey);
    if (fromQuietOrWrite && p.exhausted) {
      // Single quiet/next-write retry; stay exhausted
      return false;
    }
    if (p.attempt >= BACKOFF_MS.length) {
      p.exhausted = true;
      ensureQuietTimer();
      return false;
    }
    const delay = BACKOFF_MS[p.attempt] ?? 600_000;
    p.attempt += 1;
    if (p.timer) clearTimeout(p.timer);
    p.timer = setTimeout(() => {
      void tryUpload(gcsKey, false);
    }, delay);
    return false;
  }
}

/** Schedule encrypted upload with debounce-like immediate first attempt after 2s. */
export function scheduleDurabilityUpload(gcsKey: string, getPayload: () => string): void {
  const existing = pending.get(gcsKey);
  if (existing) {
    existing.getPayload = getPayload;
    if (existing.exhausted) {
      void tryUpload(gcsKey, true);
    }
    return;
  }
  const p: Pending = {
    getPayload,
    attempt: 0,
    timer: null,
    exhausted: false,
  };
  pending.set(gcsKey, p);
  behindKeys.add(gcsKey);
  p.timer = setTimeout(() => {
    void tryUpload(gcsKey, false);
  }, BACKOFF_MS[0]);
}

/** Kick another try for all behind keys (call after local mutate). */
export function nudgeDurabilityUploads(): void {
  for (const key of Array.from(behindKeys)) {
    void tryUpload(key, true);
  }
}

/** Test helper. */
export function _resetDurabilityUploadForTests(): void {
  for (const p of Array.from(pending.values())) {
    if (p.timer) clearTimeout(p.timer);
  }
  pending.clear();
  behindKeys.clear();
  if (quietTimer) {
    clearInterval(quietTimer);
    quietTimer = null;
  }
}
