/**
 * Detect HTML-heavy article bodies and convert them to Markdown (sanitize first).
 */
import { unified } from "unified";
import rehypeParse from "rehype-parse";
import rehypeSanitize from "rehype-sanitize";
import rehypeStringify from "rehype-stringify";
import TurndownService from "turndown";
import { gfm } from "turndown-plugin-gfm";
import { ARTICLE_HTML_MARKER } from "@shared/reading-time";
import { articleSanitizeSchema } from "@shared/article-sanitize-schema";

/** Content block tags that indicate legacy HTML bodies (not embeds alone). */
const CONTENT_TAG_RE =
  /<\/?(?:p|h[1-6]|div|ul|ol|li|table|thead|tbody|tr|td|th|br|blockquote)(?:\s[^>]*)?\/?>/gi;

const WP_MARKER_RE = /<!--\s*wp:/i;

/** Minimum content tags before we treat the body as HTML-heavy. */
const HTML_HEAVY_TAG_THRESHOLD = 3;

/** Markdown shorter than this (after trim) is treated as a failed convert. */
const NEAR_EMPTY_MARKDOWN_CHARS = 8;

/**
 * Heuristic for “this draft looks like an HTML body” (legacy paste, WP blocks).
 * Used to emphasize Convert — the button itself stays available whenever the
 * draft is editable Markdown (not an exact `{{ entry.* }}` binding).
 */
export function isHtmlHeavy(text: string): boolean {
  if (typeof text !== "string" || !text.trim()) return false;
  // Server-enhanced article HTML is exactly the case staff may need to convert
  // back to Markdown for editing.
  if (text.startsWith(ARTICLE_HTML_MARKER)) return true;
  if (WP_MARKER_RE.test(text)) return true;
  const matches = text.match(CONTENT_TAG_RE);
  return (matches?.length ?? 0) >= HTML_HEAVY_TAG_THRESHOLD;
}

/** Strip the enhance-cache marker so Turndown sees real HTML. */
export function stripArticleHtmlMarker(text: string): string {
  if (typeof text !== "string" || !text.startsWith(ARTICLE_HTML_MARKER)) return text;
  return text.slice(ARTICLE_HTML_MARKER.length).replace(/^\s*\n?/, "");
}

export function isNearEmptyMarkdown(markdown: string): boolean {
  const stripped = markdown
    .replace(/<[^>]+>/g, " ")
    .replace(/[#>*_`~\-\[\]()!|]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return stripped.length < NEAR_EMPTY_MARKDOWN_CHARS;
}

function countDangerousMarkers(html: string): number {
  let n = 0;
  if (/<script\b/i.test(html)) n += 1;
  if (/\son[a-z]+\s*=/i.test(html)) n += 1;
  if (/javascript\s*:/i.test(html)) n += 1;
  if (/<iframe\b[^>]*\bsrc\s*=\s*["']?\s*javascript:/i.test(html)) n += 1;
  if (/<object\b|<embed\b|<link\b[^>]*rel\s*=\s*["']?import/i.test(html)) n += 1;
  return n;
}

export function sanitizeArticleHtml(html: string): { html: string; strippedUnsafe: boolean } {
  const beforeDanger = countDangerousMarkers(html);
  const file = unified()
    .use(rehypeParse, { fragment: true })
    .use(rehypeSanitize, articleSanitizeSchema as Parameters<typeof rehypeSanitize>[0])
    .use(rehypeStringify)
    .processSync(html);
  const out = String(file);
  const afterDanger = countDangerousMarkers(out);
  return {
    html: out,
    strippedUnsafe: beforeDanger > 0 && afterDanger < beforeDanger,
  };
}

function createTurndown(): TurndownService {
  const service = new TurndownService({
    headingStyle: "atx",
    codeBlockStyle: "fenced",
    bulletListMarker: "-",
    emDelimiter: "*",
    strongDelimiter: "**",
  });
  service.use(gfm);
  // Keep allowed embeds as HTML islands (article sanitize already filtered them).
  service.keep(["iframe", "video", "source"]);
  return service;
}

export type HtmlToMarkdownResult = {
  markdown: string;
  strippedUnsafe: boolean;
};

/**
 * Sanitize then convert HTML to Markdown. Throws on processor failure.
 * Caller should treat near-empty markdown as a soft failure (do not replace draft).
 */
export function htmlToMarkdown(html: string): HtmlToMarkdownResult {
  const withoutMarker = stripArticleHtmlMarker(html);
  const { html: safe, strippedUnsafe } = sanitizeArticleHtml(withoutMarker);
  const markdown = createTurndown().turndown(safe).trim();
  return { markdown, strippedUnsafe };
}
