import { connect } from "@lancedb/lancedb";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  __setVectorSearchTestDoubles,
  collectionExists,
  deleteCollection,
  getCollectionPointCount,
  getStatus,
  getUnavailableReason,
  isAvailable,
  listCollections,
  search,
  siteCollectionName,
  syncIndex,
  upsertItem,
  vectorItemKey,
} from "./vector-search";
import { useTempVectorStore } from "./test-helpers/vector-store";

const FIELDS = ["excerpt"];
const COLLECTION = "site_test__testimonials";

function testimonials(texts: string[]): Record<string, unknown>[] {
  return texts.map((t) => ({ locale: "en", excerpt: t }));
}

/** Read rows through a separate connection, like the web process reading the worker's writes. */
async function rowsFromOtherConnection(dbPath: string, table: string) {
  const conn = await connect(dbPath, { readConsistencyInterval: 0 });
  const t = await conn.openTable(table);
  const rows = await t.query().select(["id", "key", "slug", "locale", "status", "text_hash"]).toArray();
  t.close();
  conn.close();
  return rows as Array<Record<string, unknown>>;
}

describe("vectorItemKey", () => {
  it("uses slug, then id, then a content hash", () => {
    expect(vectorItemKey({ slug: "a", id: 2 }, FIELDS)).toBe("a");
    expect(vectorItemKey({ id: 7 }, FIELDS)).toBe("7");
    const k = vectorItemKey({ locale: "en", excerpt: "Great course" }, FIELDS);
    expect(k).toMatch(/^c:[0-9a-f]{40}$/);
    expect(vectorItemKey({ locale: "en", excerpt: "Great course" }, FIELDS)).toBe(k);
  });

  it("includes locale and collapses identical rows", () => {
    const en = vectorItemKey({ locale: "en", excerpt: "Same" }, FIELDS);
    const es = vectorItemKey({ locale: "es", excerpt: "Same" }, FIELDS);
    expect(en).not.toBe(es);
    expect(vectorItemKey({ locale: "en", excerpt: "Same" }, FIELDS)).toBe(en);
  });
});

describe("siteCollectionName", () => {
  it("uses the folder name of a content root", () => {
    expect(siteCollectionName("/srv/app/site_4geeks-com", "testimonials")).toBe("site_4geeks-com__testimonials");
    expect(siteCollectionName("site_4geeks-com", "faqs")).toBe("site_4geeks-com__faqs");
  });
});

describe("syncIndex", () => {
  let store: ReturnType<typeof useTempVectorStore>;

  beforeEach(() => {
    store = useTempVectorStore();
  });

  afterEach(() => {
    store.cleanup();
  });

  it("creates the table and embeds everything the first time", async () => {
    const res = await syncIndex(COLLECTION, testimonials(["a", "b", "c"]), FIELDS);
    expect(res).toMatchObject({ embedded: 3, unchanged: 0, deleted: 0, total: 3 });
    expect(await getCollectionPointCount(COLLECTION)).toBe(3);
  });

  it("skips unchanged rows", async () => {
    const items = testimonials(["a", "b", "c"]);
    await syncIndex(COLLECTION, items, FIELDS);
    const before = store.emb.embeddedCount();
    const res = await syncIndex(COLLECTION, items, FIELDS);
    expect(res).toMatchObject({ embedded: 0, unchanged: 3, deleted: 0 });
    expect(store.emb.embeddedCount()).toBe(before);
  });

  it("replaces exactly one row when a slugless row is edited", async () => {
    await syncIndex(COLLECTION, testimonials(["a", "b", "c"]), FIELDS);
    const res = await syncIndex(COLLECTION, testimonials(["a", "B edited", "c"]), FIELDS);
    expect(res).toMatchObject({ embedded: 1, unchanged: 2, deleted: 1, total: 3 });
    expect(await getCollectionPointCount(COLLECTION)).toBe(3);
  });

  it("updates a slugged row in place", async () => {
    await syncIndex(COLLECTION, [{ slug: "x", excerpt: "old" }], FIELDS);
    const res = await syncIndex(COLLECTION, [{ slug: "x", excerpt: "new" }], FIELDS);
    expect(res).toMatchObject({ embedded: 1, deleted: 0 });
    expect(await getCollectionPointCount(COLLECTION)).toBe(1);
  });

  it("deletes removed rows", async () => {
    await syncIndex(COLLECTION, testimonials(["a", "b", "c"]), FIELDS);
    const res = await syncIndex(COLLECTION, testimonials(["a", "c"]), FIELDS);
    expect(res).toMatchObject({ embedded: 0, deleted: 1, total: 2 });
    expect(await getCollectionPointCount(COLLECTION)).toBe(2);
  });

  it("deletes rows whose ids contain quotes", async () => {
    await syncIndex(COLLECTION, [{ slug: "o'brien", excerpt: "x" }, { slug: "plain", excerpt: "y" }], FIELDS);
    const res = await syncIndex(COLLECTION, [{ slug: "plain", excerpt: "y" }], FIELDS);
    expect(res.deleted).toBe(1);
    expect(await getCollectionPointCount(COLLECTION)).toBe(1);
  });

  it("embeds only the new row when one is inserted at the top of a slugless list", async () => {
    await syncIndex(COLLECTION, testimonials(["a", "b", "c", "d"]), FIELDS);
    const res = await syncIndex(COLLECTION, testimonials(["new", "a", "b", "c", "d"]), FIELDS);
    expect(res).toMatchObject({ embedded: 1, unchanged: 4, deleted: 0 });
  });

  it("re-embeds everything when the embedded fields change", async () => {
    const items = [
      { locale: "en", excerpt: "a", full_text: "aa" },
      { locale: "en", excerpt: "b", full_text: "bb" },
    ];
    await syncIndex(COLLECTION, items, ["excerpt"]);
    const res = await syncIndex(COLLECTION, items, ["excerpt", "full_text"]);
    expect(res.embedded).toBe(2);
  });

  it("drops the table first on rebuild", async () => {
    const items = testimonials(["a", "b"]);
    await syncIndex(COLLECTION, items, FIELDS);
    const res = await syncIndex(COLLECTION, items, FIELDS, { rebuild: true });
    expect(res).toMatchObject({ embedded: 2, unchanged: 0, deleted: 0 });
    expect(await getCollectionPointCount(COLLECTION)).toBe(2);
  });

  it("stores key, slug, locale, status and text_hash on each row", async () => {
    await syncIndex(COLLECTION, [{ slug: "s1", locale: "es", status: "draft", excerpt: "hola" }], FIELDS);
    const [row] = await rowsFromOtherConnection(store.dbPath, COLLECTION);
    expect(row).toMatchObject({ id: "s1", key: "s1", slug: "s1", locale: "es", status: "draft" });
    expect(row.text_hash).toMatch(/^[0-9a-f]{40}$/);
  });

  it("makes writes visible to a second connection immediately", async () => {
    await syncIndex(COLLECTION, testimonials(["a", "b"]), FIELDS);
    expect(await rowsFromOtherConnection(store.dbPath, COLLECTION)).toHaveLength(2);
    await syncIndex(COLLECTION, testimonials(["a", "b", "c"]), FIELDS);
    expect(await rowsFromOtherConnection(store.dbPath, COLLECTION)).toHaveLength(3);
  });

  it("keeps searches working while a sync compacts the table", async () => {
    await syncIndex(COLLECTION, testimonials(["career support", "mentors are great"]), FIELDS);
    const writes = Array.from({ length: 5 }, (_, i) =>
      syncIndex(COLLECTION, testimonials(["career support", "mentors are great", `extra ${i}`]), FIELDS),
    );
    const reads = Array.from({ length: 10 }, () => search(COLLECTION, "career", 5));
    const results = await Promise.all([...writes, ...reads]);
    for (const r of results.slice(writes.length) as Awaited<ReturnType<typeof search>>[]) {
      expect(r.missingCollection).toBe(false);
      expect(r.hits.length).toBeGreaterThan(0);
    }
  });
});

describe("search", () => {
  let store: ReturnType<typeof useTempVectorStore>;

  beforeEach(() => {
    store = useTempVectorStore();
  });

  afterEach(() => {
    store.cleanup();
  });

  it("reports a missing table instead of failing silently", async () => {
    expect(await search("site_test__nope", "hello", 10)).toEqual({ hits: [], missingCollection: true });
  });

  it("ranks the closest meaning first with a higher score", async () => {
    await syncIndex(
      COLLECTION,
      [
        { slug: "career", excerpt: "career support after graduation" },
        { slug: "mentors", excerpt: "mentors are great" },
      ],
      FIELDS,
    );
    const res = await search(COLLECTION, "career support", 10);
    expect(res.missingCollection).toBe(false);
    expect(res.hits[0]).toMatchObject({ slug: "career", key: "career" });
    expect(res.hits[0].score).toBeGreaterThan(res.hits[1].score);
    expect(res.hits[0].score).toBeLessThanOrEqual(1.0001);
  });

  it("filters by locale, including values with quotes", async () => {
    await syncIndex(
      COLLECTION,
      [
        { slug: "en1", locale: "en", excerpt: "hello" },
        { slug: "es1", locale: "es", excerpt: "hello" },
        { slug: "q1", locale: "x'y", excerpt: "hello" },
      ],
      FIELDS,
    );
    expect((await search(COLLECTION, "hello", 10, "es")).hits.map((h) => h.slug)).toEqual(["es1"]);
    expect((await search(COLLECTION, "hello", 10, "x'y")).hits.map((h) => h.slug)).toEqual(["q1"]);
  });

  it("sees a table dropped by another caller as missing", async () => {
    await syncIndex(COLLECTION, testimonials(["a"]), FIELDS);
    await search(COLLECTION, "a", 5);
    expect(await deleteCollection(COLLECTION)).toBe(true);
    expect((await search(COLLECTION, "a", 5)).missingCollection).toBe(true);
  });
});

describe("upsertItem", () => {
  let store: ReturnType<typeof useTempVectorStore>;

  beforeEach(() => {
    store = useTempVectorStore();
  });

  afterEach(() => {
    store.cleanup();
  });

  it("creates the table and replaces the row on a second write", async () => {
    await upsertItem("cms_proposals_site_test", { id: "p1", status: "open", excerpt: "first" }, FIELDS);
    await upsertItem("cms_proposals_site_test", { id: "p1", status: "applied", excerpt: "second" }, FIELDS);
    const rows = await rowsFromOtherConnection(store.dbPath, "cms_proposals_site_test");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: "p1", status: "applied" });
  });
});

describe("store status", () => {
  afterEach(() => {
    __setVectorSearchTestDoubles(null);
  });

  it("lists tables with row counts", async () => {
    const store = useTempVectorStore();
    try {
      await syncIndex(COLLECTION, testimonials(["a", "b"]), FIELDS);
      expect(await listCollections()).toEqual([COLLECTION]);
      expect(await collectionExists(COLLECTION)).toBe(true);
      const status = await getStatus();
      expect(status).toMatchObject({ available: true, storage_path: store.dbPath, vector_size: 384, error: null });
      expect(status.collections).toEqual([expect.objectContaining({ name: COLLECTION, rows: 2 })]);
    } finally {
      store.cleanup();
    }
  });

  it("reports a load failure, falls back quietly in search, and throws in sync", async () => {
    __setVectorSearchTestDoubles({ unavailable: "module_load" });
    expect(await isAvailable()).toBe(false);
    expect(getUnavailableReason()).toMatchObject({ reason: "module_load" });
    expect(await search(COLLECTION, "a", 5)).toEqual({ hits: [], missingCollection: false });
    await expect(syncIndex(COLLECTION, testimonials(["a"]), FIELDS)).rejects.toThrow(/module_load/);
    const status = await getStatus();
    expect(status).toMatchObject({ available: false, error_reason: "module_load", collections: [] });
  });
});
