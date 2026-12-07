/**
 * Insert proposal snapshots for durability hydrate / cold restore.
 * Does not fire webhooks. Preserves ids. Optionally skips existing ids.
 */

import type Database from "better-sqlite3";
import { getSiteSqlite } from "../db";
import { ensurePipelineDb } from "../pipeline-db/runner";
import type { ProposalRecord } from "../content-proposals/service";

function makeEntryKey(contentType: string, slug: string): string {
  return `${contentType}/${slug}`;
}

function blockerActorColumn(actor: unknown): string | null {
  if (!actor || typeof actor !== "object") return null;
  try {
    return JSON.stringify(actor);
  } catch {
    return null;
  }
}

export type InsertProposalRecordsResult = {
  imported: number;
  skipped: number;
};

export function insertProposalRecords(
  site: string,
  proposals: ProposalRecord[],
  opts: { skipExisting: boolean; markRestored: boolean },
): InsertProposalRecordsResult {
  ensurePipelineDb(site);
  const db = getSiteSqlite(site);

  const restoredCol = (
    db.prepare(`PRAGMA table_info(content_proposals)`).all() as Array<{ name: string }>
  ).some((c) => c.name === "restored_from_archive");

  const existingIds = new Set(
    (db.prepare(`SELECT id FROM content_proposals WHERE site = ?`).all(site) as Array<{ id: string }>).map(
      (r) => r.id,
    ),
  );

  const insertProposal = restoredCol
    ? db.prepare(
        `INSERT INTO content_proposals (
      id, site, fingerprint, status, kind, category, title, summary, rationale,
      documentation_json, related_issue_ids_json, proposer_username, proposer_actor_json,
      created_at, updated_at, claim_json, tags_json, search_text,
      created_agent_session_id, promote_on_apply, no_auto_retry,
      close_reason, close_note, closed_by, closed_at, related_entries_json,
      review_context_snapshot_json, supersedes_proposal_id, replaced_by_proposal_id,
      escalated, escalated_at, escalated_by, escalated_note, decision_debug_json,
      review_situations_json, accepted_entry_json, implements_proposal_id,
      author_content_at, reviewer_action_at, idea_funnel_json,
      outcome_review, outcome_review_note, outcome_review_expected, outcome_review_at,
      outcome_review_by, outcome_review_history_json, outcome_lesson_captured_at,
      outcome_lesson_captured_by, outcome_lesson_note,
      reviewer_action_by, reviewer_action_by_actor_json,
      system_version, co_authors_json, all_or_nothing, reverts_proposal_id,
      stale_since, stale_flagged_at, idea_seo_target_json, seo_target_override_json,
      blocked_flagged_at, applies_after_proposal_id, dependent_overdue_flagged_at,
      url_slug_override_json, review_requested_at, restored_from_archive
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      )
    : db.prepare(
        `INSERT INTO content_proposals (
      id, site, fingerprint, status, kind, category, title, summary, rationale,
      documentation_json, related_issue_ids_json, proposer_username, proposer_actor_json,
      created_at, updated_at, claim_json, tags_json, search_text,
      created_agent_session_id, promote_on_apply, no_auto_retry,
      close_reason, close_note, closed_by, closed_at, related_entries_json,
      review_context_snapshot_json, supersedes_proposal_id, replaced_by_proposal_id,
      escalated, escalated_at, escalated_by, escalated_note, decision_debug_json,
      review_situations_json, accepted_entry_json, implements_proposal_id,
      author_content_at, reviewer_action_at, idea_funnel_json,
      outcome_review, outcome_review_note, outcome_review_expected, outcome_review_at,
      outcome_review_by, outcome_review_history_json, outcome_lesson_captured_at,
      outcome_lesson_captured_by, outcome_lesson_note,
      reviewer_action_by, reviewer_action_by_actor_json,
      system_version, co_authors_json, all_or_nothing, reverts_proposal_id,
      stale_since, stale_flagged_at, idea_seo_target_json, seo_target_override_json,
      blocked_flagged_at, applies_after_proposal_id, dependent_overdue_flagged_at,
      url_slug_override_json, review_requested_at
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      );

  const insertEntry = db.prepare(
    `INSERT INTO content_proposal_entries (
      id, proposal_id, entry_key, locale, variant, status, ops_json, baseline_context_json,
      last_error, applied_at, applied_by, variant_fingerprint,
      created_draft, derived_ops_json, published_diff_json, pre_apply_snapshot_json
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  );
  const insertBlocker = db.prepare(
    `INSERT INTO content_proposal_blockers (
      id, proposal_id, kind, body, staff_summary, status, author, created_at, resolved_at, resolved_by,
      resolve_note, agent_session_id, author_actor_json, resolved_by_actor_json
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  );

  let imported = 0;
  let skipped = 0;

  const run = db.transaction((rows: ProposalRecord[]) => {
    for (const p of rows) {
      if (opts.skipExisting && existingIds.has(p.id)) {
        skipped += 1;
        continue;
      }
      const baseArgs = [
        p.id,
        site,
        p.fingerprint,
        p.status,
        p.kind,
        p.category,
        p.title,
        p.summary,
        p.rationale,
        JSON.stringify(p.documentation ?? {}),
        JSON.stringify(p.related_issue_ids ?? []),
        p.proposer_username,
        JSON.stringify(p.proposer_actor ?? {}),
        p.created_at,
        p.updated_at,
        p.claim ? JSON.stringify(p.claim) : null,
        JSON.stringify(p.tags ?? []),
        p.search_text ?? "",
        p.created_agent_session_id ?? null,
        p.promote_on_apply ? 1 : 0,
        p.no_auto_retry ? 1 : 0,
        p.close_reason ?? null,
        p.close_note ?? null,
        p.closed_by ?? null,
        p.closed_at ?? null,
        JSON.stringify(p.related_entries ?? []),
        p.review_context_snapshot ? JSON.stringify(p.review_context_snapshot) : null,
        p.supersedes_proposal_id ?? null,
        p.replaced_by_proposal_id ?? null,
        p.escalated ? 1 : 0,
        p.escalated_at ?? null,
        p.escalated_by ?? null,
        p.escalated_note ?? null,
        p.decision_debug ? JSON.stringify(p.decision_debug) : null,
        JSON.stringify(p.review_situations ?? []),
        p.accepted_entry ? JSON.stringify(p.accepted_entry) : null,
        p.implements_proposal_id ?? null,
        p.author_content_at ?? null,
        p.reviewer_action_at ?? null,
        p.idea_funnel ? JSON.stringify(p.idea_funnel) : null,
        p.outcome_review ?? null,
        p.outcome_review_note ?? null,
        p.outcome_review_expected ?? null,
        p.outcome_review_at ?? null,
        p.outcome_review_by ?? null,
        JSON.stringify(p.outcome_review_history ?? []),
        p.outcome_lesson_captured_at ?? null,
        p.outcome_lesson_captured_by ?? null,
        p.outcome_lesson_note ?? null,
        p.reviewer_action_by ?? null,
        p.reviewer_action_by ? JSON.stringify(p.reviewer_action_by_actor ?? {}) : null,
        p.system_version ?? null,
        JSON.stringify(p.co_authors ?? []),
        p.all_or_nothing ? 1 : 0,
        p.reverts_proposal_id ?? null,
        p.stale_since ?? null,
        p.stale_flagged_at ?? null,
        p.idea_seo_target ? JSON.stringify(p.idea_seo_target) : null,
        p.seo_target_override ? JSON.stringify(p.seo_target_override) : null,
        p.blocked_flagged_at ?? null,
        p.applies_after_proposal_id ?? null,
        p.dependent_overdue_flagged_at ?? null,
        p.url_slug_override ? JSON.stringify(p.url_slug_override) : null,
        p.review_requested_at ?? null,
      ];
      if (restoredCol) {
        insertProposal.run(...baseArgs, opts.markRestored ? 1 : 0);
      } else {
        insertProposal.run(...baseArgs);
      }
      existingIds.add(p.id);
      for (const e of p.entries ?? []) {
        insertEntry.run(
          e.id,
          p.id,
          e.entry_key || makeEntryKey(e.contentType, e.slug),
          e.locale,
          e.variant ?? null,
          e.status,
          JSON.stringify((p.system_version ? e.requested_ops : undefined) ?? e.ops ?? []),
          JSON.stringify(e.baseline_context ?? { values: {} }),
          e.last_error ?? null,
          e.applied_at ?? null,
          e.applied_by ?? null,
          e.variant_fingerprint ?? null,
          e.created_draft ? 1 : 0,
          null,
          e.published_diff ? JSON.stringify(e.published_diff) : null,
          e.pre_apply_snapshot ? JSON.stringify(e.pre_apply_snapshot) : null,
        );
      }
      for (const b of p.blockers ?? []) {
        insertBlocker.run(
          b.id,
          p.id,
          b.kind || "blocker",
          b.body,
          b.staff_summary ?? null,
          b.status,
          b.author,
          b.created_at,
          b.resolved_at ?? null,
          b.resolved_by ?? null,
          b.resolve_note ?? null,
          b.agent_session_id ?? null,
          blockerActorColumn(b.author_actor),
          blockerActorColumn(b.resolved_by_actor),
        );
      }
      imported += 1;
    }
  });

  run(proposals);
  return { imported, skipped };
}

export function isProposalRestoredFromArchive(site: string, proposalId: string): boolean {
  ensurePipelineDb(site);
  const db = getSiteSqlite(site);
  const cols = db.prepare(`PRAGMA table_info(content_proposals)`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === "restored_from_archive")) return false;
  const row = db
    .prepare(`SELECT restored_from_archive FROM content_proposals WHERE id = ?`)
    .get(proposalId) as { restored_from_archive: number } | undefined;
  return Boolean(row?.restored_from_archive);
}

/** Clear leases is N/A for proposals — exported for symmetry tests. */
export function _unusedDb(db: Database.Database): Database.Database {
  return db;
}
