import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setJobState } from "./db-job-state";
import { __setVectorSearchTestDoubles, syncIndex } from "./vector-search";
import { reconcileVectorIndexes, type ProposalIndexDeps, type ReconcileSite } from "./vector-index-reconcile";
import { useTempVectorStore } from "./test-helpers/vector-store";

const FIELDS = ["excerpt"];

describe("reconcileVectorIndexes", () => {
  let store: ReturnType<typeof useTempVectorStore>;
  let contentRoot: string;
  let queueVectorIndex: ReturnType<typeof vi.fn>;
  let enqueueBackfill: ReturnType<typeof vi.fn>;
  let proposalCount: number;

  const site = (dbs: Array<{ name: string; enabled: boolean }>): ReconcileSite => ({
    contentRoot,
    database: {
      list: () =>
        dbs.map(({ name, enabled }) => ({
          name,
          config: { name, source: { type: "local" }, vector_search: { enabled, fields: FIELDS } },
        })) as never,
      queueVectorIndex,
    },
  });

  const deps = (): ProposalIndexDeps => ({
    collectionFor: (s) => `cms_proposals_${s}`,
    countProposals: () => proposalCount,
    enqueueBackfill,
  });

  beforeEach(() => {
    store = useTempVectorStore();
    contentRoot = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "reconcile-")), "site_test");
    fs.mkdirSync(contentRoot, { recursive: true });
    queueVectorIndex = vi.fn(async () => ({ queued: true }));
    enqueueBackfill = vi.fn(async () => ({ queued: true }));
    proposalCount = 0;
  });

  afterEach(() => {
    store.cleanup();
  });

  it("queues a sync for an enabled database with no table, and skips disabled ones", async () => {
    const res = await reconcileVectorIndexes(
      [site([{ name: "faqs", enabled: true }, { name: "off", enabled: false }])],
      "startup_reconcile",
      deps(),
    );
    expect(res).toEqual({ storeAvailable: true, queued: ["site_test__faqs"] });
    expect(queueVectorIndex).toHaveBeenCalledWith("faqs", "startup_reconcile");
  });

  it("leaves a complete, ready table alone", async () => {
    await syncIndex("site_test__faqs", [{ slug: "a", excerpt: "a" }], FIELDS);
    setJobState("faqs", "index", { status: "done", ready: true, collection: "site_test__faqs", total: 1 }, contentRoot);
    const res = await reconcileVectorIndexes([site([{ name: "faqs", enabled: true }])], "startup_reconcile", deps());
    expect(res.queued).toEqual([]);
  });

  it("queues the proposal backfill when the proposal table is missing or short", async () => {
    proposalCount = 2;
    await reconcileVectorIndexes([site([])], "startup_reconcile", deps());
    expect(enqueueBackfill).toHaveBeenCalledWith("site_test", "startup_reconcile");

    enqueueBackfill.mockClear();
    await syncIndex("cms_proposals_site_test", [{ id: "p1", excerpt: "one" }], FIELDS);
    await reconcileVectorIndexes([site([])], "startup_reconcile", deps());
    expect(enqueueBackfill).toHaveBeenCalledTimes(1);
  });

  it("skips the proposal backfill when there are no proposals or the table is full", async () => {
    await reconcileVectorIndexes([site([])], "startup_reconcile", deps());
    expect(enqueueBackfill).not.toHaveBeenCalled();

    proposalCount = 1;
    await syncIndex("cms_proposals_site_test", [{ id: "p1", excerpt: "one" }], FIELDS);
    await reconcileVectorIndexes([site([])], "startup_reconcile", deps());
    expect(enqueueBackfill).not.toHaveBeenCalled();
  });

  it("does nothing when the store is unavailable", async () => {
    __setVectorSearchTestDoubles({ unavailable: "module_load" });
    proposalCount = 3;
    const res = await reconcileVectorIndexes([site([{ name: "faqs", enabled: true }])], "startup_reconcile", deps());
    expect(res).toEqual({ storeAvailable: false, queued: [] });
    expect(queueVectorIndex).not.toHaveBeenCalled();
    expect(enqueueBackfill).not.toHaveBeenCalled();
  });
});
