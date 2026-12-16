import { describe, expect, it } from "vitest";
import { applyBlogBreadcrumbToSections, buildBlogBreadcrumbItems } from "./blog-breadcrumb";

describe("buildBlogBreadcrumbItems", () => {
  it("builds Home > Blog > category (taxonomy URL; trail UI unlinks last)", () => {
    expect(buildBlogBreadcrumbItems({ locale: "en", category: "ai-engineer" })).toEqual([
      { label: "Home", url: "/en" },
      { label: "Blog", url: "/en/blog" },
      { label: "Ai Engineer", url: "/en/blog/ai-engineer" },
    ]);
  });

  it("uses Inicio for Spanish", () => {
    const items = buildBlogBreadcrumbItems({ locale: "es", category: "herramientas-ia" });
    expect(items[0]).toEqual({ label: "Inicio", url: "/es" });
    expect(items[2]?.label).toBe("Herramientas Ia");
    expect(items[2]?.url).toBe("/es/blog/herramientas-ia");
  });
});

describe("applyBlogBreadcrumbToSections", () => {
  it("rewrites blog breadcrumb items and ignores hand-authored trails", () => {
    const sections = [
      {
        type: "breadcrumb",
        items: [
          { label: "Home", url: "/en/home" },
          { label: "Career Programs", url: "/en/program-comparison" },
          { label: "AI Engineering" },
        ],
      },
      { type: "hero", title: "X" },
    ];
    expect(
      applyBlogBreadcrumbToSections(sections, {
        contentType: "blog",
        locale: "en",
        category: "ai-engineer",
      }),
    ).toBe(true);
    expect(sections[0]!.items).toEqual([
      { label: "Home", url: "/en" },
      { label: "Blog", url: "/en/blog" },
      { label: "Ai Engineer", url: "/en/blog/ai-engineer" },
    ]);
  });

  it("does nothing for non-blog types", () => {
    const sections = [{ type: "breadcrumb", items: [{ label: "Keep" }] }];
    expect(
      applyBlogBreadcrumbToSections(sections, {
        contentType: "landing",
        locale: "en",
        category: "ai-engineer",
      }),
    ).toBe(false);
    expect(sections[0]!.items).toEqual([{ label: "Keep" }]);
  });
});
