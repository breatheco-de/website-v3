import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getCollectionPointCount } from "../../vector-search";
import { useTempVectorStore } from "../../test-helpers/vector-store";

const proposals = vi.hoisted(() => ({ items: [] as Record<string, unknown>[] }));

vi.mock("../../content-proposals/service", () => ({
  PROPOSAL_SEARCH_FIELDS: ["title", "summary"],
  proposalCollection: (site: string) => `cms_proposals_${site}`,
  listProposalSearchItems: () => proposals.items,
}));

import { runProposalSearchBackfill } from "./proposal-search-backfill";

describe("runProposalSearchBackfill", () => {
  let store: ReturnType<typeof useTempVectorStore>;

  beforeEach(() => {
    store = useTempVectorStore();
    proposals.items = [
      { id: "p1", status: "open", title: "Fix hero copy", summary: "Shorter headline" },
      { id: "p2", status: "applied", title: "Add FAQ", summary: "Pricing question" },
    ];
  });

  afterEach(() => {
    store.cleanup();
  });

  it("indexes every proposal, then embeds nothing on a second run", async () => {
    const first = await runProposalSearchBackfill({ site: "site_test", reason: "startup_reconcile" });
    expect(first).toMatchObject({ ok: true, embedded: 2, total: 2 });
    expect(await getCollectionPointCount("cms_proposals_site_test")).toBe(2);

    const before = store.emb.embeddedCount();
    const second = await runProposalSearchBackfill({ site: "site_test", reason: "startup_reconcile" });
    expect(second).toMatchObject({ ok: true, embedded: 0, unchanged: 2, deleted: 0 });
    expect(store.emb.embeddedCount()).toBe(before);
  });

  it("removes rows for proposals that no longer exist", async () => {
    await runProposalSearchBackfill({ site: "site_test", reason: "startup_reconcile" });
    proposals.items = proposals.items.slice(0, 1);
    const res = await runProposalSearchBackfill({ site: "site_test", reason: "startup_reconcile" });
    expect(res.deleted).toBe(1);
    expect(await getCollectionPointCount("cms_proposals_site_test")).toBe(1);
  });

  it("skips a payload without a site", async () => {
    expect(await runProposalSearchBackfill({} as never)).toEqual({ ok: false, skipped: "invalid_payload" });
  });
});
