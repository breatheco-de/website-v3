/**
 * Proposal hot (60d + open) + monthly cold archives for Backup open work to cloud.
 */

import {
  PROPOSAL_HOT_WINDOW_DAYS,
} from "@shared/durability-limitations";
import {
  durabilityProposalsArchiveKey,
  durabilityProposalsArchivePrefix,
  durabilityProposalsHotKey,
} from "@shared/gcsKeys";
import {
  encryptedGcsListPrefix,
  encryptedGcsReadKey,
} from "../encrypted-blob-store";
import {
  exportAllProposals,
  type ProposalRecord,
} from "../content-proposals/service";
import { ensurePipelineDb } from "../pipeline-db/runner";
import { child } from "../logger";
import { isSurviveRedeploysActive } from "./config";
import { scheduleDurabilityUpload, nudgeDurabilityUploads } from "./upload-retry";
import {
  markSiteDurabilityHydrated,
  markSiteDurabilityHydrateFailed,
} from "./ready";
import { insertProposalRecords } from "./proposal-import";

const log = child({ module: "durability-proposals" });

const OPEN_STATUSES = new Set(["open", "partial"]);

export function isProposalInHotWindow(
  p: Pick<ProposalRecord, "status" | "closed_at" | "updated_at">,
  now: number = Date.now(),
): boolean {
  if (OPEN_STATUSES.has(p.status)) return true;
  const ts = p.closed_at ?? p.updated_at;
  if (typeof ts !== "number") return false;
  return ts >= now - PROPOSAL_HOT_WINDOW_DAYS * 86_400_000;
}

export function filterHotProposals(proposals: ProposalRecord[], now = Date.now()): ProposalRecord[] {
  return proposals.filter((p) => isProposalInHotWindow(p, now));
}

export function yearMonthFromTs(ts: number): string {
  const d = new Date(ts);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

export function scheduleProposalsHotFlush(site: string): void {
  if (!isSurviveRedeploysActive()) return;
  nudgeDurabilityUploads();
  const key = durabilityProposalsHotKey(site);
  scheduleDurabilityUpload(key, () => {
    const all = exportAllProposals(site);
    const hot = filterHotProposals(all);
    const aging = all.filter((p) => !isProposalInHotWindow(p) && !OPEN_STATUSES.has(p.status));
    // Fire-and-forget archive roll for aged closed rows (best effort inside getPayload is sync — schedule separately)
    if (aging.length) {
      void rollAgedProposalsToArchives(site, aging).catch((err) =>
        log.warn({ err, site }, "archive roll failed"),
      );
    }
    return JSON.stringify({
      version: 1,
      site,
      exported_at: Date.now(),
      proposals: hot,
    });
  });
}

async function rollAgedProposalsToArchives(site: string, aged: ProposalRecord[]): Promise<void> {
  const byMonth = new Map<string, ProposalRecord[]>();
  for (const p of aged) {
    const ts = p.closed_at ?? p.updated_at ?? Date.now();
    const ym = yearMonthFromTs(ts);
    const list = byMonth.get(ym) ?? [];
    list.push(p);
    byMonth.set(ym, list);
  }
  for (const [ym, rows] of Array.from(byMonth.entries())) {
    const key = durabilityProposalsArchiveKey(site, ym);
    let existing: ProposalRecord[] = [];
    const raw = await encryptedGcsReadKey(key);
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as { proposals?: ProposalRecord[] };
        if (Array.isArray(parsed.proposals)) existing = parsed.proposals;
      } catch {
        /* start fresh month blob */
      }
    }
    const byId = new Map(existing.map((p) => [p.id, p]));
    for (const p of rows) byId.set(p.id, p);
    const merged = Array.from(byId.values());
    scheduleDurabilityUpload(
      key,
      () =>
        JSON.stringify({
          version: 1,
          site,
          year_month: ym,
          exported_at: Date.now(),
          proposals: merged,
        }),
    );
  }
}

export async function hydrateProposalsFromGcs(site: string): Promise<void> {
  if (!isSurviveRedeploysActive()) {
    markSiteDurabilityHydrated(site);
    return;
  }
  try {
    ensurePipelineDb(site);
    const local = exportAllProposals(site);
    if (local.length > 0) {
      // Local disk kept — push hot set, do not clobber
      scheduleProposalsHotFlush(site);
      markSiteDurabilityHydrated(site);
      return;
    }
    const raw = await encryptedGcsReadKey(durabilityProposalsHotKey(site));
    if (!raw) {
      markSiteDurabilityHydrated(site);
      return;
    }
    const parsed = JSON.parse(raw) as { proposals?: ProposalRecord[] };
    const proposals = Array.isArray(parsed.proposals) ? parsed.proposals : [];
    const result = insertProposalRecords(site, proposals, {
      skipExisting: true,
      markRestored: false,
    });
    log.info({ site, imported: result.imported, skipped: result.skipped }, "hydrated proposals hot from GCS");
    markSiteDurabilityHydrated(site);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    log.error({ err, site }, "proposal hydrate failed");
    markSiteDurabilityHydrateFailed(site, msg);
  }
}

export type RestoreProposalHistoryResult = {
  imported: number;
  skipped: number;
  year_month: string;
  limitations_note: string;
};

export async function restoreProposalHistoryMonth(
  site: string,
  yearMonth: string,
  opts: { confirm: boolean },
): Promise<RestoreProposalHistoryResult> {
  if (!opts.confirm) {
    throw new Error("confirm_restore_proposal_history is required");
  }
  if (!/^\d{4}-\d{2}$/.test(yearMonth)) {
    throw new Error("year_month must be YYYY-MM");
  }
  if (!isSurviveRedeploysActive()) {
    throw new Error(
      "Backup open work to cloud is off — turn it on in Cloud Sync to load older history.",
    );
  }
  const key = durabilityProposalsArchiveKey(site, yearMonth);
  const raw = await encryptedGcsReadKey(key);
  if (!raw) {
    return {
      imported: 0,
      skipped: 0,
      year_month: yearMonth,
      limitations_note: "No archive for that month in cloud storage.",
    };
  }
  const parsed = JSON.parse(raw) as { proposals?: ProposalRecord[] };
  const proposals = (Array.isArray(parsed.proposals) ? parsed.proposals : []).filter(
    (p) => !OPEN_STATUSES.has(p.status),
  );
  const result = insertProposalRecords(site, proposals, {
    skipExisting: true,
    markRestored: true,
  });
  return {
    imported: result.imported,
    skipped: result.skipped,
    year_month: yearMonth,
    limitations_note:
      "Restored rows are browse-only history. They do not change live pages. Existing ids were skipped.",
  };
}

export async function listProposalArchiveMonths(site: string): Promise<string[]> {
  const prefix = durabilityProposalsArchivePrefix(site);
  const keys = await encryptedGcsListPrefix(prefix);
  const months: string[] = [];
  for (const k of keys) {
    const m = k.match(/archive-(\d{4}-\d{2})\.enc$/);
    if (m) months.push(m[1]);
  }
  return Array.from(new Set(months)).sort();
}
