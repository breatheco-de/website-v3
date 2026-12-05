import { describe, expect, it } from "vitest";
import {
  buildContentUpdateTimelineItems,
  classifyContentUpdateKind,
  CONTENT_UPDATE_WINDOW_MS,
  parseUpdatedAtMs,
} from "./buildContentUpdateTimelineItems";

describe("parseUpdatedAtMs", () => {
  it("parses ISO strings and rejects empty", () => {
    expect(parseUpdatedAtMs("2024-06-01T12:00:00.000Z")).toBe(
      Date.parse("2024-06-01T12:00:00.000Z"),
    );
    expect(parseUpdatedAtMs(null)).toBeNull();
    expect(parseUpdatedAtMs("")).toBeNull();
    expect(parseUpdatedAtMs("not-a-date")).toBeNull();
  });
});

describe("classifyContentUpdateKind", () => {
  it("returns published when timestamps are identical", () => {
    const ms = new Date(2024, 7, 18, 10, 0, 0).getTime();
    expect(classifyContentUpdateKind(ms, ms)).toBe("published");
  });

  it("returns published when both fall on the same local calendar day", () => {
    const published = new Date(2024, 7, 18, 8, 0, 0).getTime();
    const updated = new Date(2024, 7, 18, 22, 0, 0).getTime();
    expect(classifyContentUpdateKind(updated, published)).toBe("published");
  });

  it("returns updated when publish is on an earlier local day", () => {
    const published = new Date(2024, 7, 10, 10, 0, 0).getTime();
    const updated = new Date(2024, 7, 18, 10, 0, 0).getTime();
    expect(classifyContentUpdateKind(updated, published)).toBe("updated");
  });

  it("returns updated when published_at is missing", () => {
    const updated = new Date(2024, 7, 18, 10, 0, 0).getTime();
    expect(classifyContentUpdateKind(updated, null)).toBe("updated");
  });
});

describe("buildContentUpdateTimelineItems", () => {
  const now = Date.parse("2024-08-20T12:00:00.000Z");

  it("filters to the last 14 days and sorts by updated_at", () => {
    const items = buildContentUpdateTimelineItems(
      [
        {
          slug: "old",
          title: "Old",
          updated_at: "2024-07-01T12:00:00.000Z",
          urls: { en: "/en/old" },
        },
        {
          slug: "recent-a",
          title: "Recent A",
          updated_at: "2024-08-18T10:00:00.000Z",
          published_at: "2024-08-18T10:00:00.000Z",
          urls: { en: "/en/a" },
        },
        {
          slug: "recent-b",
          title: "Recent B",
          updated_at: "2024-08-10T10:00:00.000Z",
          urls: { en: "/en/b" },
        },
      ],
      [],
      { nowMs: now, windowMs: CONTENT_UPDATE_WINDOW_MS },
    );
    expect(items.map((i) => i.slug)).toEqual(["recent-b", "recent-a"]);
    expect(items.find((i) => i.slug === "recent-a")?.kind).toBe("published");
    expect(items.find((i) => i.slug === "recent-b")?.kind).toBe("updated");
  });

  it("unions by slug with static URLs winning and newer updated_at", () => {
    const items = buildContentUpdateTimelineItems(
      [
        {
          slug: "shared",
          title: "Static Title",
          updated_at: "2024-08-15T10:00:00.000Z",
          published_at: "2024-08-10T10:00:00.000Z",
          urls: { en: "/en/static", es: "/es/static" },
        },
      ],
      [
        {
          slug: "shared",
          title: "DB Title",
          updated_at: "2024-08-19T10:00:00.000Z",
          published_at: "2024-08-12T10:00:00.000Z",
          urls: { en: "/en/db", pt: "/pt/db" },
        },
        {
          slug: "db-only",
          title: "DB Only",
          updated_at: "2024-08-16T10:00:00.000Z",
          urls: { en: "/en/db-only" },
        },
      ],
      { nowMs: now },
    );

    expect(items).toHaveLength(2);
    const shared = items.find((i) => i.slug === "shared")!;
    expect(shared.title).toBe("Static Title");
    expect(shared.updatedAtMs).toBe(Date.parse("2024-08-19T10:00:00.000Z"));
    expect(shared.publishedAtMs).toBe(Date.parse("2024-08-10T10:00:00.000Z"));
    expect(shared.kind).toBe("updated");
    expect(shared.urls).toEqual({
      en: "/en/static",
      es: "/es/static",
      pt: "/pt/db",
    });
    expect(items.find((i) => i.slug === "db-only")?.urls).toEqual({
      en: "/en/db-only",
    });
  });

  it("marks same-day publish as published and missing publish as updated", () => {
    const sameDayUpdated = new Date(2024, 7, 18, 18, 0, 0).toISOString();
    const sameDayPublished = new Date(2024, 7, 18, 9, 0, 0).toISOString();
    const noPubUpdated = new Date(2024, 7, 17, 10, 0, 0).toISOString();
    const items = buildContentUpdateTimelineItems(
      [
        {
          slug: "fresh",
          title: "Fresh",
          updated_at: sameDayUpdated,
          published_at: sameDayPublished,
          urls: { en: "/en/fresh" },
        },
        {
          slug: "no-pub",
          title: "No Pub",
          updated_at: noPubUpdated,
          urls: { en: "/en/no-pub" },
        },
      ],
      [],
      { nowMs: now },
    );
    expect(items.find((i) => i.slug === "fresh")?.kind).toBe("published");
    expect(items.find((i) => i.slug === "no-pub")?.kind).toBe("updated");
  });

  it("drops rows without parseable updated_at", () => {
    const items = buildContentUpdateTimelineItems(
      [{ slug: "x", title: "X", updated_at: null, urls: { en: "/x" } }],
      [{ slug: "y", title: "Y", urls: { en: "/y" } }],
      { nowMs: now },
    );
    expect(items).toEqual([]);
  });
});
