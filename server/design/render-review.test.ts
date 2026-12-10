import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { resetPathCaches, setProjectRootForTests } from "@shared/paths";
import {
  cwdRelativeContentRootName,
  extractMeasurementsJson,
  filterFindingsByTraits,
  getReviewRecord,
  healReviewIndexFromJob,
  resolveRenderReviewSiteId,
  reviewKey,
  setRenderReviewDirForTests,
  writeReviewRecord,
  type RenderReviewJob,
  type ReviewRecord,
} from "./render-review";

describe("render review helpers", () => {
  it("extracts the measurement JSON from rendered HTML", () => {
    const html = `<html><body><script type="application/json" id="__page_measurements__">{"version":1,"findings":[{"code":"multiple_h1"}],"note":"\\u003cb>"}</script></body></html>`;
    const parsed = extractMeasurementsJson(html);
    expect(parsed?.version).toBe(1);
    expect(parsed?.note).toBe("<b>");
    expect(extractMeasurementsJson("<html></html>")).toBeNull();
  });

  it("drops findings explained by layout traits", () => {
    const findings = [
      { code: "empty_section", severity: "warning" as const, section_path: "sections[0]", message: "x" },
      { code: "color_edge_without_padding", severity: "error" as const, section_path: "sections[1]", message: "x" },
      { code: "heading_order", severity: "warning" as const, section_path: "sections[1]", message: "x" },
      { code: "color_edge_without_padding", severity: "error" as const, section_path: "sections[2]", message: "x" },
      { code: "multiple_h1", severity: "error" as const, section_path: null, message: "x" },
    ];
    const traits = new Map([
      [0, { flow: "out" as const, self_padded: false }],
      [1, { flow: "in" as const, self_padded: true }],
      [2, { flow: "in" as const, self_padded: false }],
    ]);
    const { kept, dropped } = filterFindingsByTraits(findings, traits as never);
    expect(dropped).toBe(2);
    expect(kept.map((f) => `${f.code}@${f.section_path}`)).toEqual([
      "heading_order@sections[1]",
      "color_edge_without_padding@sections[2]",
      "multiple_h1@null",
    ]);
  });

  it("keys reviews per site, entry, locale and variant; demos are not indexed", () => {
    expect(reviewKey("site_a", { source: "entry", contentType: "landing", slug: "x", locale: "en", variant: "draft" })).toBe(
      "site_a|landing|x|en|draft",
    );
    expect(reviewKey("site_a", { source: "entry", contentType: "landing", slug: "x", locale: "es" })).toBe("site_a|landing|x|es|");
    expect(reviewKey("site_a", { source: "demo", hash: "a".repeat(32) })).toBeNull();
  });
});

describe("render review index + job fallback", () => {
  let tmp: string;
  const source = {
    source: "entry" as const,
    contentType: "landing",
    slug: "ia-para-profesionales-propositos-reyes-es",
    locale: "es",
    variant: "draft",
  };
  const fingerprint = "952818bc2e3be149";

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "render-review-"));
    setRenderReviewDirForTests(tmp);
  });

  afterEach(() => {
    setRenderReviewDirForTests(null);
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  function writeJob(partial: Partial<RenderReviewJob> & { id: string }): void {
    const job: RenderReviewJob = {
      site: "wrong-site-key",
      status: "completed",
      created_at: "2026-12-09T20:00:00.000Z",
      finished_at: "2026-12-09T20:01:00.000Z",
      source,
      viewports: ["desktop", "mobile"],
      fingerprint,
      findings: [],
      ...partial,
    };
    const dir = path.join(tmp, job.id);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "job.json"), JSON.stringify(job, null, 2));
  }

  it("writeReviewRecord keeps both keys across sequential upserts (atomic rename)", () => {
    const a: ReviewRecord = {
      fingerprint: "aaaaaaaaaaaaaaaa",
      reviewed_at: "2026-12-09T20:00:00.000Z",
      job_id: "a".repeat(24),
      errors: 0,
      warnings: 0,
    };
    const b: ReviewRecord = {
      fingerprint: "bbbbbbbbbbbbbbbb",
      reviewed_at: "2026-12-09T21:00:00.000Z",
      job_id: "b".repeat(24),
      errors: 0,
      warnings: 1,
    };
    writeReviewRecord("site_a", { ...source, slug: "page-a" }, a);
    writeReviewRecord("site_a", { ...source, slug: "page-b" }, b);
    const index = JSON.parse(fs.readFileSync(path.join(tmp, "index.json"), "utf8")) as Record<string, ReviewRecord>;
    expect(index["site_a|landing|page-a|es|draft"]).toEqual(a);
    expect(index["site_a|landing|page-b|es|draft"]).toEqual(b);
  });

  it("getReviewRecord falls back to a completed job.json and repairs the index under the canonical site", () => {
    const jobId = "bde229741703e1d9cee26ea8";
    writeJob({ id: jobId });
    expect(fs.existsSync(path.join(tmp, "index.json"))).toBe(false);

    const rec = getReviewRecord("site_4geeks-com", source, fingerprint);
    expect(rec).toMatchObject({ fingerprint, job_id: jobId, errors: 0 });
    const index = JSON.parse(fs.readFileSync(path.join(tmp, "index.json"), "utf8")) as Record<string, ReviewRecord>;
    expect(index["site_4geeks-com|landing|ia-para-profesionales-propositos-reyes-es|es|draft"]?.job_id).toBe(jobId);
  });

  it("getReviewRecord prefers a matching job over a stale index fingerprint", () => {
    writeReviewRecord("site_a", source, {
      fingerprint: "stale_fingerprint_",
      reviewed_at: "2026-12-01T00:00:00.000Z",
      job_id: "c".repeat(24),
      errors: 0,
      warnings: 0,
    });
    const jobId = "d".repeat(24);
    writeJob({ id: jobId, finished_at: "2026-12-09T22:00:00.000Z" });
    const rec = getReviewRecord("site_a", source, fingerprint);
    expect(rec?.fingerprint).toBe(fingerprint);
    expect(rec?.job_id).toBe(jobId);
  });

  it("healReviewIndexFromJob upserts under the canonical site id", () => {
    const jobId = "e".repeat(24);
    writeJob({ id: jobId });
    const job = JSON.parse(fs.readFileSync(path.join(tmp, jobId, "job.json"), "utf8")) as RenderReviewJob;
    healReviewIndexFromJob("site_4geeks-com", job);
    const index = JSON.parse(fs.readFileSync(path.join(tmp, "index.json"), "utf8")) as Record<string, ReviewRecord>;
    expect(index["site_4geeks-com|landing|ia-para-profesionales-propositos-reyes-es|es|draft"]?.job_id).toBe(jobId);
  });

  it("returns never_reviewed when no index and no matching job", () => {
    expect(getReviewRecord("site_a", source, fingerprint)).toBeNull();
  });
});

describe("resolveRenderReviewSiteId vs cwd", () => {
  let projectRoot: string;
  let otherCwd: string;
  let prevCwd: string;
  let contentRoot: string;

  beforeEach(() => {
    projectRoot = fs.mkdtempSync(path.join(os.tmpdir(), "rr-project-"));
    otherCwd = fs.mkdtempSync(path.join(os.tmpdir(), "rr-cwd-"));
    contentRoot = path.join(projectRoot, "site_4geeks-com");
    fs.mkdirSync(contentRoot, { recursive: true });
    prevCwd = process.cwd();
    setProjectRootForTests(projectRoot);
  });

  afterEach(() => {
    process.chdir(prevCwd);
    resetPathCaches();
    setProjectRootForTests(null);
    fs.rmSync(projectRoot, { recursive: true, force: true });
    fs.rmSync(otherCwd, { recursive: true, force: true });
  });

  it("matches SiteContext contentRootName even when process.cwd() ≠ getProjectRoot()", () => {
    process.chdir(otherCwd);
    const canonical = "site_4geeks-com";
    const siteId = resolveRenderReviewSiteId({
      contentRootName: canonical,
      contentRoot,
    });
    expect(siteId).toBe(canonical);

    const withoutCtx = resolveRenderReviewSiteId({ contentRoot });
    expect(withoutCtx).toBe(canonical);

    // Trap: cwd-relative diverges — using it for the index would break the gate.
    const cwdRelative = cwdRelativeContentRootName(contentRoot);
    expect(cwdRelative).not.toBe(canonical);
    expect(path.normalize(cwdRelative)).not.toBe(canonical);

    const writeKey = reviewKey(siteId, {
      source: "entry",
      contentType: "landing",
      slug: "x",
      locale: "es",
      variant: "draft",
    });
    const gateKey = reviewKey(canonical, {
      source: "entry",
      contentType: "landing",
      slug: "x",
      locale: "es",
      variant: "draft",
    });
    expect(writeKey).toBe(gateKey);
    expect(reviewKey(cwdRelative, {
      source: "entry",
      contentType: "landing",
      slug: "x",
      locale: "es",
      variant: "draft",
    })).not.toBe(gateKey);
  });
});
