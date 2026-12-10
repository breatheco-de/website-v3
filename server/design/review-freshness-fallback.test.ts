/**
 * Gate + real getReviewRecord (no mock): empty index + completed job on disk → fresh.
 * Mirrors the Reyes production failure (job exists, index miss).
 */
import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../layout-owner", () => ({ layoutInfoForEntry: () => ({ layout_owner: "entry" }) }));
vi.mock("../component-registry", () => ({ applyComponentSectionDefaults: () => {} }));
vi.mock("../cloudflare-browser", () => ({
  cloudflareBrowserConfigError: () => null,
  captureFullPageWebp: vi.fn(),
  fetchRenderedHtml: vi.fn(),
}));

import { evaluateRenderReviewGate } from "./review-freshness";
import { deliveredFingerprint } from "./fingerprint";
import { setRenderReviewDirForTests, type RenderReviewJob } from "./render-review";

describe("evaluateRenderReviewGate job fallback", () => {
  let tmp: string;
  const draft = [{ type: "hero", variant: "split" }, { type: "faq", background: "muted" }];
  const fingerprint = deliveredFingerprint(draft);

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rr-gate-"));
    setRenderReviewDirForTests(tmp);
  });

  afterEach(() => {
    setRenderReviewDirForTests(null);
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it("passes when a completed job matches the draft fingerprint even if the index is empty", () => {
    const jobId = "bde229741703e1d9cee26ea8";
    const job: RenderReviewJob = {
      id: jobId,
      site: "legacy-wrong-site-key",
      status: "completed",
      created_at: "2026-12-09T20:00:00.000Z",
      finished_at: "2026-12-09T20:01:00.000Z",
      source: {
        source: "entry",
        contentType: "landing",
        slug: "ia-para-profesionales-propositos-reyes-es",
        locale: "es",
        variant: "draft",
      },
      viewports: ["desktop", "mobile"],
      fingerprint,
      findings: [],
    };
    const dir = path.join(tmp, jobId);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "job.json"), JSON.stringify(job));

    const before = evaluateRenderReviewGate({
      callerIsMcp: true,
      templateMode: false,
      contentType: "landing",
      slug: "ia-para-profesionales-propositos-reyes-es",
      locale: "es",
      variantSlug: "draft",
      site: "site_4geeks-com",
      contentRoot: "/tmp/site_4geeks-com",
      draftSections: draft,
      liveSections: null,
    });
    expect(before.status).toBe("fresh");
    if (before.status === "fresh") {
      expect(before.review.job_id).toBe(jobId);
      expect(before.review.fingerprint).toBe(fingerprint);
    }

    const index = JSON.parse(fs.readFileSync(path.join(tmp, "index.json"), "utf8")) as Record<string, { job_id: string }>;
    expect(index["site_4geeks-com|landing|ia-para-profesionales-propositos-reyes-es|es|draft"]?.job_id).toBe(jobId);
  });

  it("still requires a review when the index and job dirs are empty", () => {
    const r = evaluateRenderReviewGate({
      callerIsMcp: true,
      templateMode: false,
      contentType: "landing",
      slug: "ia-para-profesionales-propositos-reyes-es",
      locale: "es",
      variantSlug: "draft",
      site: "site_4geeks-com",
      contentRoot: "/tmp/site_4geeks-com",
      draftSections: draft,
      liveSections: null,
    });
    expect(r.status).toBe("required");
    expect(r.status === "required" && r.reason).toBe("never_reviewed");
  });
});
