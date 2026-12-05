/** Editorial content-change window for the manage-page update timeline. */
export const CONTENT_UPDATE_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;

export type ContentUpdateKind = "published" | "updated";

export type ContentUpdateTimelineItem = {
  id: string;
  slug: string;
  title: string;
  updatedAtMs: number;
  publishedAtMs: number | null;
  kind: ContentUpdateKind;
  urls: Record<string, string>;
};

export type ContentUpdateTimelineSource = {
  slug: string;
  title?: string | null;
  updated_at?: unknown;
  published_at?: unknown;
  urls?: Record<string, string> | null;
};

type TimelineDraft = Omit<ContentUpdateTimelineItem, "kind">;

export function parseUpdatedAtMs(value: unknown): number | null {
  if (value == null || value === "") return null;
  const ms = Date.parse(String(value));
  return Number.isNaN(ms) ? null : ms;
}

function localDayKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

/**
 * Same local calendar day (or identical stamp) with a known publish time → published;
 * missing publish or a later day → updated.
 */
export function classifyContentUpdateKind(
  updatedAtMs: number,
  publishedAtMs: number | null,
): ContentUpdateKind {
  if (publishedAtMs == null) return "updated";
  if (updatedAtMs === publishedAtMs) return "published";
  return localDayKey(updatedAtMs) === localDayKey(publishedAtMs) ? "published" : "updated";
}

function preferEarlierPublished(
  current: number | null,
  candidate: number | null,
): number | null {
  if (candidate == null) return current;
  if (current == null) return candidate;
  return candidate < current ? candidate : current;
}

/**
 * Union static + DB rows by slug (static URLs win; fill missing locale URLs from DB).
 * Keep the newer `updated_at`, earlier non-null `published_at`, drop missing/unparseable
 * timestamps and rows outside the window.
 */
export function buildContentUpdateTimelineItems(
  staticEntries: ContentUpdateTimelineSource[],
  dbEntries: ContentUpdateTimelineSource[],
  options?: { nowMs?: number; windowMs?: number },
): ContentUpdateTimelineItem[] {
  const now = options?.nowMs ?? Date.now();
  const windowMs = options?.windowMs ?? CONTENT_UPDATE_WINDOW_MS;
  const cutoff = now - windowMs;
  const bySlug = new Map<string, TimelineDraft>();

  for (const e of staticEntries) {
    const slug = String(e.slug || "").trim();
    if (!slug) continue;
    const ms = parseUpdatedAtMs(e.updated_at);
    if (ms == null) continue;
    const title = String(e.title || "").trim() || slug;
    bySlug.set(slug, {
      id: slug,
      slug,
      title,
      updatedAtMs: ms,
      publishedAtMs: parseUpdatedAtMs(e.published_at),
      urls: { ...(e.urls || {}) },
    });
  }

  for (const e of dbEntries) {
    const slug = String(e.slug || "").trim();
    if (!slug) continue;
    const ms = parseUpdatedAtMs(e.updated_at);
    if (ms == null) continue;
    const title = String(e.title || "").trim() || slug;
    const urls = { ...(e.urls || {}) };
    const publishedAtMs = parseUpdatedAtMs(e.published_at);
    const existing = bySlug.get(slug);
    if (!existing) {
      bySlug.set(slug, {
        id: slug,
        slug,
        title,
        updatedAtMs: ms,
        publishedAtMs,
        urls,
      });
      continue;
    }
    if (ms > existing.updatedAtMs) existing.updatedAtMs = ms;
    existing.publishedAtMs = preferEarlierPublished(existing.publishedAtMs, publishedAtMs);
    if (existing.title === existing.slug && title !== slug) existing.title = title;
    for (const [loc, url] of Object.entries(urls)) {
      if (url && !existing.urls[loc]) existing.urls[loc] = url;
    }
  }

  return [...bySlug.values()]
    .filter((item) => item.updatedAtMs >= cutoff && item.updatedAtMs <= now)
    .sort((a, b) => a.updatedAtMs - b.updatedAtMs)
    .map((item) => ({
      ...item,
      kind: classifyContentUpdateKind(item.updatedAtMs, item.publishedAtMs),
    }));
}
