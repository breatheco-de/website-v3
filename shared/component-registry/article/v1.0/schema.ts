/**
 * Article Component Schemas - v1.0
 *
 * Variants:
 * - default: Full-width article with optional top or side table of contents
 *
 * Body: Markdown; fenced ```mermaid blocks render via geekchart (optional
 * fence meta speed=/duration=). Fenced ```youtube blocks are click-to-play
 * (optional poster=https://…). Bad fences stay as code.
 *
 * Split pages: 2+ article sections always continue one piece. TOC on/off =
 * first article's show_toc; reading time + meta only on the first (combined
 * bodies); mobile/top TOC only on the first; desktop side TOC may still appear
 * on later parts. toc_group is legacy/internal, not a share choice.
 */
import { z } from "zod";

export const articleSectionSchema = z.object({
  type: z.literal("article"),
  variant: z.enum(["default"]).optional(),
  content: z
    .string()
    .describe(
      "Markdown body. Fenced ```mermaid blocks render via geekchart (optional fence meta: speed=, duration=). Fenced ```youtube blocks embed YouTube as click-to-play (optional poster=https://…; default hqdefault). Bad fences stay as code; they do not break the page.",
    ),
  show_toc: z
    .boolean()
    .optional()
    .describe(
      "Show the auto-generated table of contents. On pages with 2+ articles, only the first article's show_toc controls the shared TOC; later values are non-effects.",
    ),
  toc_position: z
    .enum(["top", "side"])
    .optional()
    .describe(
      "Position of the table of contents: top (above content) or side (sticky sidebar). On split pages, mobile/top TOC renders only on the first article; desktop side TOC may still appear on later parts.",
    ),
  toc_group: z
    .string()
    .optional()
    .describe(
      "Legacy/internal id for heading stability. Not a share decision — 2+ articles on a page always continue one piece regardless.",
    ),
  show_reading_time: z
    .boolean()
    .optional()
    .describe(
      "Show estimated reading time on the first article (default true). On split pages, minutes combine all article bodies; later articles never show meta/reading time.",
    ),
  show_authors: z
    .boolean()
    .optional()
    .describe(
      "Show author byline in the article meta row (default true). Keep authors mapped for schema.org even when false (e.g. blog posts that show authors in Blog Hero).",
    ),
  show_updated_at: z
    .boolean()
    .optional()
    .describe(
      "Show last-updated date in the article meta row (default true). dateModified JSON-LD still comes from the entry, not this flag.",
    ),
  tags: z.array(z.string()).optional().describe("Optional tag chips in the article meta row"),
  category: z.string().optional().describe("Optional category chip in the article meta row"),
  category_url: z.string().optional().describe("Optional link for the category chip"),
  /**
   * Hydrated author objects (from `{{ entry.authors }}`) or legacy strings.
   * Byline joins names in array order (index 0 = primary).
   */
  authors: z
    .array(
      z.union([
        z.string(),
        z
          .object({
            name: z.string().optional(),
            slug: z.string().optional(),
            url: z.string().optional(),
            first_name: z.string().optional(),
            last_name: z.string().optional(),
          })
          .passthrough(),
      ]),
    )
    .optional()
    .describe(
      "Author byline entries. Map explicitly: authors: '{{ entry.authors }}'. Pointers hydrate on page/SSR.",
    ),
  updated_at: z
    .string()
    .optional()
    .describe(
      "Editorial last-modified (same clock as manage Updated / sitemap lastmod / dateModified). Map: updated_at: '{{ entry.updated_at }}'. Hidden when empty or unparseable.",
    ),
  section_id: z.string().optional().describe("Stable section id (also used as heading-id prefix on split pages)"),
});

export type ArticleSection = z.infer<typeof articleSectionSchema>;
