import { describe, expect, it } from "vitest";
import {
  countArticleSections,
  isFirstArticleOnSharedTemplate,
  parseArticleLayoutMode,
  proposalIntroducesFirstArticle,
} from "./article-layout-mode-gate";

describe("article-layout-mode-gate", () => {
  it("counts article sections only", () => {
    expect(
      countArticleSections([
        { type: "hero" },
        { type: "article" },
        { type: "promotion" },
        { type: "article" },
      ]),
    ).toBe(2);
    expect(countArticleSections([])).toBe(0);
    expect(countArticleSections(null)).toBe(0);
  });

  it("detects first article on shared template", () => {
    expect(
      isFirstArticleOnSharedTemplate({
        layoutTarget: "type_template",
        slug: "template",
        existingSections: [{ type: "hero" }],
        newSectionType: "article",
      }),
    ).toBe(true);
    expect(
      isFirstArticleOnSharedTemplate({
        layoutTarget: "type_template",
        slug: "template",
        existingSections: [{ type: "article" }],
        newSectionType: "article",
      }),
    ).toBe(false);
    expect(
      isFirstArticleOnSharedTemplate({
        layoutTarget: "entry",
        slug: "my-post",
        existingSections: [],
        newSectionType: "article",
      }),
    ).toBe(false);
  });

  it("detects proposal introducing first article", () => {
    expect(
      proposalIntroducesFirstArticle({
        isSharedTemplate: true,
        liveSections: [{ type: "hero" }],
        proposedSections: [{ type: "hero" }, { type: "article", content: "{{ entry.content }}" }],
      }),
    ).toBe(true);
    expect(
      proposalIntroducesFirstArticle({
        isSharedTemplate: true,
        liveSections: [{ type: "article" }],
        proposedSections: [{ type: "article" }, { type: "article" }],
      }),
    ).toBe(false);
  });

  it("parses mode", () => {
    expect(parseArticleLayoutMode("normal")).toBe("normal");
    expect(parseArticleLayoutMode("split")).toBe("split");
    expect(parseArticleLayoutMode("other")).toBeUndefined();
  });
});
