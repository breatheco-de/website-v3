import { describe, expect, it } from "vitest";
import { ARTICLE_HTML_MARKER } from "@shared/reading-time";
import { isExactEntryMarkdownBinding } from "@/components/editing/markdownEntryBinding";
import {
  htmlToMarkdown,
  isHtmlHeavy,
  isNearEmptyMarkdown,
  sanitizeArticleHtml,
} from "./html-to-markdown";

/** Same gate as MarkdownEditorModal Convert button visibility. */
function shouldShowConvert(draft: string): boolean {
  return !isExactEntryMarkdownBinding(draft);
}

describe("isHtmlHeavy", () => {
  it("returns false for plain markdown", () => {
    expect(isHtmlHeavy("# Hello\n\nA paragraph with **bold**.")).toBe(false);
  });

  it("returns false for a single iframe embed", () => {
    expect(
      isHtmlHeavy(
        'Intro\n\n<iframe src="https://www.youtube.com/embed/abc"></iframe>\n\nOutro',
      ),
    ).toBe(false);
  });

  it("returns true for dense content HTML", () => {
    expect(
      isHtmlHeavy(
        "<h2>Title</h2><p>One</p><p>Two</p><ul><li>A</li><li>B</li></ul>",
      ),
    ).toBe(true);
  });

  it("returns true for WordPress block markers", () => {
    expect(isHtmlHeavy("<!-- wp:paragraph --><p>Hi</p><!-- /wp:paragraph -->")).toBe(
      true,
    );
  });

  it("returns true for server-enhanced article HTML marker", () => {
    expect(
      isHtmlHeavy(`${ARTICLE_HTML_MARKER}\n<h2>Title</h2><p>One</p><p>Two</p>`),
    ).toBe(true);
  });

  it("returns false for markdown plus one iframe after convert-like content", () => {
    expect(
      isHtmlHeavy(
        '## Title\n\nHello world.\n\n<iframe src="https://www.youtube.com/embed/abc"></iframe>',
      ),
    ).toBe(false);
  });
});

describe("shouldShowConvert (modal gate)", () => {
  it("shows for dense HTML bodies", () => {
    expect(
      shouldShowConvert("<h2>T</h2><p>a</p><p>b</p><p>c</p>"),
    ).toBe(true);
  });

  it("hides for exact entry bindings", () => {
    expect(shouldShowConvert("{{ entry.content }}")).toBe(false);
  });

  it("shows for plain markdown (staff can still opt in; confirm gates)", () => {
    expect(
      shouldShowConvert(
        '## Hi\n\n<iframe src="https://www.youtube.com/embed/x"></iframe>',
      ),
    ).toBe(true);
  });
});

describe("isNearEmptyMarkdown", () => {
  it("treats short stripped output as near-empty", () => {
    expect(isNearEmptyMarkdown("")).toBe(true);
    expect(isNearEmptyMarkdown("***")).toBe(true);
    expect(isNearEmptyMarkdown('<iframe src="https://x.test"></iframe>')).toBe(true);
  });

  it("accepts real prose", () => {
    expect(isNearEmptyMarkdown("## Hello world article")).toBe(false);
  });
});

describe("sanitizeArticleHtml", () => {
  it("strips script tags and marks strippedUnsafe", () => {
    const { html, strippedUnsafe } = sanitizeArticleHtml(
      '<p>Safe</p><script>alert(1)</script><p onclick="evil()">Click</p>',
    );
    expect(html).toContain("Safe");
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/onclick/i);
    expect(strippedUnsafe).toBe(true);
  });

  it("keeps allowed iframes", () => {
    const { html } = sanitizeArticleHtml(
      '<p>Watch</p><iframe src="https://www.youtube.com/embed/abc" title="v"></iframe>',
    );
    expect(html).toContain("<iframe");
    expect(html).toContain("youtube.com");
  });
});

describe("htmlToMarkdown", () => {
  it("converts headings, lists, and links", () => {
    const { markdown } = htmlToMarkdown(
      '<h2>Title</h2><p>Hello <a href="https://example.com">world</a></p><ul><li>One</li><li>Two</li></ul>',
    );
    expect(markdown).toContain("## Title");
    expect(markdown).toContain("[world](https://example.com)");
    expect(markdown).toMatch(/-\s+One/);
    expect(markdown).toMatch(/-\s+Two/);
  });

  it("strips scripts and keeps iframes", () => {
    const { markdown, strippedUnsafe } = htmlToMarkdown(
      '<p>Intro paragraph here</p><script>alert(1)</script><iframe src="https://www.youtube.com/embed/abc"></iframe><p>Outro paragraph here</p>',
    );
    expect(strippedUnsafe).toBe(true);
    expect(markdown).not.toMatch(/script/i);
    expect(markdown).toContain("<iframe");
    expect(markdown).toContain("Intro paragraph");
    expect(isNearEmptyMarkdown(markdown)).toBe(false);
  });

  it("preserves inline template placeholders as text when present", () => {
    const { markdown } = htmlToMarkdown(
      "<p>Hello {{ entry.name }} and more text here</p><p>Second paragraph</p>",
    );
    expect(markdown).toContain("{{ entry.name }}");
  });

  it("yields near-empty markdown for script-only input", () => {
    const { markdown } = htmlToMarkdown("<script>alert(1)</script>");
    expect(isNearEmptyMarkdown(markdown)).toBe(true);
  });

  it("strips the article HTML enhance marker before converting", () => {
    const { markdown } = htmlToMarkdown(
      `${ARTICLE_HTML_MARKER}\n<h2>Cached</h2><p>Body text here</p><p>More text</p>`,
    );
    expect(markdown).not.toContain("article-html");
    expect(markdown).toContain("## Cached");
    expect(markdown).toContain("Body text here");
  });
});
