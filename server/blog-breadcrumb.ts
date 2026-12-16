/**
 * Blog posts ignore hand-authored breadcrumb items and use Home → Blog → category.
 * Last crumb stays unlinked (matches BreadcrumbTrail).
 */

export type BlogBreadcrumbItem = {
  label: string;
  url?: string;
};

function humanizeCategory(slug: string): string {
  return slug
    .split("-")
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

function homeAndBlogLabels(locale: string): { home: string; blog: string } {
  const lang = locale.toLowerCase().split("-")[0] || "en";
  if (lang === "es") return { home: "Inicio", blog: "Blog" };
  return { home: "Home", blog: "Blog" };
}

/** Canonical blog trail for a post in `locale` with YAML `category`. */
export function buildBlogBreadcrumbItems(opts: {
  locale: string;
  category: string;
}): BlogBreadcrumbItem[] {
  const locale = opts.locale.toLowerCase();
  const category = opts.category.trim();
  if (!category) return [];
  const { home, blog } = homeAndBlogLabels(locale);
  // Last crumb stays unlinked in BreadcrumbTrail; URL still feeds JSON-LD.
  return [
    { label: home, url: `/${locale}` },
    { label: blog, url: `/${locale}/blog` },
    { label: humanizeCategory(category), url: `/${locale}/blog/${category}` },
  ];
}

/**
 * Replace items on every breadcrumb section when this is a blog page with a category.
 * Returns true when at least one section was rewritten.
 */
export function applyBlogBreadcrumbToSections(
  sections: Array<Record<string, unknown>> | undefined,
  opts: { contentType: string; locale: string; category: unknown },
): boolean {
  if (opts.contentType !== "blog") return false;
  const category = typeof opts.category === "string" ? opts.category.trim() : "";
  if (!category || !Array.isArray(sections)) return false;

  const items = buildBlogBreadcrumbItems({ locale: opts.locale, category });
  if (items.length === 0) return false;

  let changed = false;
  for (const section of sections) {
    if (!section || String(section.type ?? "") !== "breadcrumb") continue;
    section.items = items.map((i) => ({ ...i }));
    changed = true;
  }
  return changed;
}
