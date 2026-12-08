import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, describe, expect, it } from "vitest";
import { applySplitReadingLayoutRecipe } from "./split-reading-layout-recipe";

function makeTempSite(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "split-recipe-"));
  const site = path.join(root, "site_test");
  fs.mkdirSync(path.join(site, "blog"), { recursive: true });
  fs.writeFileSync(
    path.join(site, "content-types.yml"),
    `blog:
  directory: blog
  single_template: true
  url_pattern: /:locale/blog/:slug
  field_mapping:
    content:
      source: content
    call_to_action:
      source: call_to_action
  editor:
    content:
      type: markdown
    call_to_action:
      type: json
`,
    "utf-8",
  );
  fs.writeFileSync(
    path.join(site, "blog", "template.en.yml"),
    `sections:
  - type: hero
    variant: blogHero
    title: "{{ entry.title }}"
  - type: article
    content: "{{ entry.content }}"
  - type: cta_banner
    variant: form
    title: "{{ entry.call_to_action.title }}"
  - type: faq
    title: FAQ
    hardcoded_entries: "{{ entry.faq_entries }}"
`,
    "utf-8",
  );
  return site;
}

describe("applySplitReadingLayoutRecipe", () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const d of dirs) {
      fs.rmSync(d, { recursive: true, force: true });
    }
    dirs.length = 0;
  });

  it("upgrades template and is idempotent on second confirm", () => {
    const site = makeTempSite();
    dirs.push(path.dirname(site));

    const first = applySplitReadingLayoutRecipe({
      contentType: "blog",
      contentRoot: site,
      confirm: true,
      mode: "upgrade",
      locales: ["en"],
      author: "test",
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.fields_added).toEqual(expect.arrayContaining(["content_continued", "cta_secondary"]));

    const tpl = fs.readFileSync(path.join(site, "blog", "template.en.yml"), "utf-8");
    expect(tpl).toContain("article-split-main");
    expect(tpl).toContain("cta-split-primary");
    expect(tpl).toContain("article-split-continued");
    expect(tpl).toContain("cta-split-secondary");
    expect(tpl).toContain('variant: promotion');
    expect((tpl.match(/type: article/g) || []).length).toBe(2);

    const second = applySplitReadingLayoutRecipe({
      contentType: "blog",
      contentRoot: site,
      confirm: true,
      mode: "upgrade",
      locales: ["en"],
      author: "test",
    });
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.fields_added).toEqual([]);
    const tpl2 = fs.readFileSync(path.join(site, "blog", "template.en.yml"), "utf-8");
    expect((tpl2.match(/article-split-main/g) || []).length).toBe(1);
    expect((tpl2.match(/cta-split-primary/g) || []).length).toBe(1);
  });

  it("preview does not write", () => {
    const site = makeTempSite();
    dirs.push(path.dirname(site));
    const before = fs.readFileSync(path.join(site, "blog", "template.en.yml"), "utf-8");
    const preview = applySplitReadingLayoutRecipe({
      contentType: "blog",
      contentRoot: site,
      confirm: false,
      mode: "upgrade",
      locales: ["en"],
    });
    expect(preview.ok).toBe(true);
    if (!preview.ok) return;
    expect(preview.preview).toBe(true);
    expect(fs.readFileSync(path.join(site, "blog", "template.en.yml"), "utf-8")).toBe(before);
  });
});
