/**
 * Web-process check that every vector-enabled database has a complete,
 * site-scoped vector table. Only enqueues; the Sidequest worker embeds.
 */
import path from "path";
import type { DatabaseManager } from "./database";
import { getJobState } from "./db-job-state";
import { child } from "./logger";
import type { EnqueueVectorIndexResult, VectorIndexReason } from "./vector-index-queue";

const log = child({ module: "vector-index-reconcile" });

export type ReconcileSite = {
  contentRoot: string;
  /** Proposal site id; defaults to the content root folder name. */
  site?: string;
  database: Pick<DatabaseManager, "list" | "queueVectorIndex">;
};

export type ProposalIndexDeps = {
  collectionFor: (site: string) => string;
  countProposals: (site: string) => number;
  enqueueBackfill: (site: string, reason: VectorIndexReason) => Promise<EnqueueVectorIndexResult>;
};

export type ReconcileResult = {
  storeAvailable: boolean;
  queued: string[];
};

async function defaultProposalDeps(): Promise<ProposalIndexDeps> {
  const [{ countProposalsForSearch, proposalCollection }, { enqueueProposalSearchBackfill }] = await Promise.all([
    import("./content-proposals/service"),
    import("./vector-index-queue"),
  ]);
  return {
    collectionFor: proposalCollection,
    countProposals: countProposalsForSearch,
    enqueueBackfill: enqueueProposalSearchBackfill,
  };
}

export async function reconcileVectorIndexes(
  sites: ReconcileSite[],
  reason: VectorIndexReason,
  proposalDeps?: ProposalIndexDeps,
): Promise<ReconcileResult> {
  const vector = await import("./vector-search");
  if (!(await vector.isAvailable())) return { storeAvailable: false, queued: [] };

  const queued: string[] = [];
  const proposals = proposalDeps ?? (await defaultProposalDeps());
  for (const site of sites) {
    // The similar-proposals table is only written one proposal at a time on save;
    // rebuild it when it holds fewer rows than the site has proposals (switch, wiped disk).
    const proposalSite = site.site ?? path.basename(site.contentRoot);
    const proposalTable = proposals.collectionFor(proposalSite);
    try {
      const total = proposals.countProposals(proposalSite);
      const rows = total > 0 ? await vector.getCollectionPointCount(proposalTable) : null;
      if (total > 0 && (rows ?? 0) < total) {
        const res = await proposals.enqueueBackfill(proposalSite, reason);
        if (res.queued) queued.push(proposalTable);
      }
    } catch (err) {
      log.warn({ err, site: proposalSite }, "[vector-index] Reconcile could not check the proposal index");
    }

    for (const { name, config } of site.database.list()) {
      const vs = config.vector_search;
      if (!vs?.enabled || !Array.isArray(vs.fields) || vs.fields.length === 0) continue;
      const collection = vector.siteCollectionName(site.contentRoot, name);
      const state = getJobState(name, site.contentRoot).index;
      let rows: number | null;
      try {
        rows = await vector.getCollectionPointCount(collection);
      } catch (err) {
        log.warn({ err, collection }, "[vector-index] Reconcile could not read table");
        return { storeAvailable: false, queued };
      }
      const stale =
        rows === null ||
        !state.ready ||
        state.collection !== collection ||
        (typeof state.total === "number" && rows !== state.total);
      if (!stale) continue;
      const res = await site.database.queueVectorIndex(name, reason);
      if (res.queued) queued.push(collection);
    }
  }
  if (queued.length > 0) log.info({ reason, queued }, "[vector-index] Reconcile queued syncs");
  return { storeAvailable: true, queued };
}

let started = false;

/**
 * Run once after warmup. The store is embedded, so there is nothing to wait for;
 * a load failure stays visible through the semantic_search_off system alert.
 */
export function startVectorIndexReconcile(getSites: () => ReconcileSite[]): void {
  if (started) return;
  started = true;
  reconcileVectorIndexes(getSites(), "startup_reconcile")
    .then((res) => {
      if (!res.storeAvailable) log.warn("[vector-index] Vector store unavailable at startup — search stays keyword-only");
    })
    .catch((err) => log.warn({ err }, "[vector-index] Reconcile failed"));
}
