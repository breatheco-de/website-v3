/**
 * Undelivered lead outbox hot snapshot for Backup open work to cloud (includes payload_enc).
 */

import { durabilityLeadsHotKey } from "@shared/gcsKeys";
import { encryptedGcsReadKey } from "../encrypted-blob-store";
import { getSiteSqlite } from "../db";
import { ensurePipelineDb } from "../pipeline-db/runner";
import { child } from "../logger";
import { isSurviveRedeploysActive } from "./config";
import { scheduleDurabilityUpload, nudgeDurabilityUploads } from "./upload-retry";

const log = child({ module: "durability-leads" });

const RETRYABLE = new Set([
  "pending",
  "retrying",
  "needs_attention",
  "failed",
]);

type OutboxSnap = Record<string, unknown>;
type AttemptSnap = Record<string, unknown>;
type SubmissionSnap = Record<string, unknown>;

export function scheduleLeadsHotFlush(site: string): void {
  if (!isSurviveRedeploysActive()) return;
  nudgeDurabilityUploads();
  const key = durabilityLeadsHotKey(site);
  scheduleDurabilityUpload(key, () => JSON.stringify(buildLeadsHotSnapshot(site)));
}

export function buildLeadsHotSnapshot(site: string): {
  version: 1;
  site: string;
  exported_at: number;
  outbox: OutboxSnap[];
  attempts: AttemptSnap[];
  submissions: SubmissionSnap[];
} {
  ensurePipelineDb(site);
  const db = getSiteSqlite(site);
  const outbox = db
    .prepare(
      `SELECT * FROM lead_outbox
       WHERE pulled_from_production = 0
         AND payload_enc IS NOT NULL
         AND status IN ('pending','retrying','needs_attention','failed')`,
    )
    .all() as OutboxSnap[];
  const ids = outbox.map((r) => String(r.submission_id));
  let attempts: AttemptSnap[] = [];
  let submissions: SubmissionSnap[] = [];
  if (ids.length) {
    const placeholders = ids.map(() => "?").join(",");
    attempts = db
      .prepare(`SELECT * FROM lead_delivery_attempts WHERE submission_id IN (${placeholders})`)
      .all(...ids) as AttemptSnap[];
    submissions = db
      .prepare(`SELECT * FROM lead_submissions WHERE submission_id IN (${placeholders})`)
      .all(...ids) as SubmissionSnap[];
  }
  void RETRYABLE;
  return {
    version: 1,
    site,
    exported_at: Date.now(),
    outbox,
    attempts,
    submissions,
  };
}

export async function hydrateLeadsFromGcs(site: string): Promise<void> {
  if (!isSurviveRedeploysActive()) return;
  try {
    ensurePipelineDb(site);
    const db = getSiteSqlite(site);
    const existing = db
      .prepare(
        `SELECT COUNT(*) AS n FROM lead_outbox WHERE payload_enc IS NOT NULL AND status IN ('pending','retrying','needs_attention','failed')`,
      )
      .get() as { n: number };
    if ((existing?.n ?? 0) > 0) {
      scheduleLeadsHotFlush(site);
      return;
    }
    const raw = await encryptedGcsReadKey(durabilityLeadsHotKey(site));
    if (!raw) return;
    const snap = JSON.parse(raw) as {
      outbox?: OutboxSnap[];
      attempts?: AttemptSnap[];
      submissions?: SubmissionSnap[];
    };
    applyLeadsHotSnapshot(site, snap);
    // Clear leases after hydrate
    db.prepare(`UPDATE lead_outbox SET lease_until = NULL`).run();
    log.info({ site, outbox: snap.outbox?.length ?? 0 }, "hydrated leads hot from GCS");
  } catch (err) {
    log.error({ err, site }, "lead hydrate failed");
  }
}

export function applyLeadsHotSnapshot(
  site: string,
  snap: { outbox?: OutboxSnap[]; attempts?: AttemptSnap[]; submissions?: SubmissionSnap[] },
): number {
  ensurePipelineDb(site);
  const db = getSiteSqlite(site);
  let written = 0;
  db.transaction(() => {
    for (const s of snap.submissions ?? []) {
      if (typeof s.submission_id !== "string") continue;
      const cols = Object.keys(s);
      const placeholders = cols.map(() => "?").join(",");
      db.prepare(
        `INSERT OR IGNORE INTO lead_submissions (${cols.join(",")}) VALUES (${placeholders})`,
      ).run(...cols.map((c) => s[c] as string | number | null));
    }
    for (const r of snap.outbox ?? []) {
      if (typeof r.submission_id !== "string") continue;
      const row: Record<string, unknown> = { ...r, lease_until: null };
      const cols = Object.keys(row);
      const placeholders = cols.map(() => "?").join(",");
      const info = db
        .prepare(`INSERT OR IGNORE INTO lead_outbox (${cols.join(",")}) VALUES (${placeholders})`)
        .run(...cols.map((c) => (row[c] as string | number | null) ?? null));
      if (info.changes === 1) written += 1;
    }
    for (const a of snap.attempts ?? []) {
      if (typeof a.submission_id !== "string") continue;
      const cols = Object.keys(a).filter((c) => c !== "id");
      const placeholders = cols.map(() => "?").join(",");
      db.prepare(
        `INSERT INTO lead_delivery_attempts (${cols.join(",")}) VALUES (${placeholders})`,
      ).run(...cols.map((c) => a[c] as string | number | null));
    }
  })();
  return written;
}
