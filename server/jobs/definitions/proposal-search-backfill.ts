import { Job } from "sidequest";
import { child } from "../../logger";
import { markJobFinished, markJobStarted } from "../heartbeat";
import type { ProposalSearchBackfillPayload } from "../../vector-index-queue";

const log = child({ module: "job:proposal-search-backfill" });

export type ProposalSearchBackfillOutcome = {
  ok: boolean;
  skipped?: "invalid_payload";
  embedded?: number;
  unchanged?: number;
  deleted?: number;
  total?: number;
};

/**
 * Bring the site's similar-proposals table in line with every stored proposal.
 * Incremental (text_hash), so a re-run embeds nothing. Throws so Sidequest retries.
 */
export async function runProposalSearchBackfill(
  payload: ProposalSearchBackfillPayload,
): Promise<ProposalSearchBackfillOutcome> {
  if (!payload?.site) return { ok: false, skipped: "invalid_payload" };
  const { listProposalSearchItems, proposalCollection, PROPOSAL_SEARCH_FIELDS } = await import(
    "../../content-proposals/service"
  );
  const vector = await import("../../vector-search");
  const items = listProposalSearchItems(payload.site);
  const result = await vector.syncIndex(proposalCollection(payload.site), items, PROPOSAL_SEARCH_FIELDS);
  log.info({ site: payload.site, reason: payload.reason, ...result }, "[proposal-search] Backfill done");
  return {
    ok: true,
    embedded: result.embedded,
    unchanged: result.unchanged,
    deleted: result.deleted,
    total: result.total,
  };
}

export class ProposalSearchBackfillJob extends Job {
  async run(payload: ProposalSearchBackfillPayload): Promise<ProposalSearchBackfillOutcome> {
    markJobStarted("proposal_search_backfill");
    try {
      return await runProposalSearchBackfill(payload);
    } finally {
      markJobFinished("proposal_search_backfill");
    }
  }
}
