import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  DRAFT_ALREADY_LIVE_CODE,
  DRAFT_ALREADY_LIVE_STAFF_MESSAGE,
  DRAFT_MISSING_CODE,
  DRAFT_MISSING_STAFF_MESSAGE,
} from "@shared/missing-variant";
import { resetRegistry } from "../content-types";
import { diagnoseMissingVariant } from "./missing-variant";

const ORIGINAL_CWD = process.cwd();
let tempDir: string;
let contentRoot: string;

beforeEach(() => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "missing-variant-"));
  contentRoot = path.join(tempDir, "site_test");
  fs.mkdirSync(path.join(contentRoot, "blog", "post-a"), { recursive: true });
  fs.writeFileSync(
    path.join(contentRoot, "content-types.yml"),
    `blog:
  directory: blog
  single_template: true
  field_mapping:
    title: title
    _slug: slug
    _locale: locale
  url_pattern:
    en: /en/blog/:slug
    es: /es/blog/:slug
`,
    "utf-8",
  );
  process.chdir(tempDir);
  resetRegistry(contentRoot);
});

afterEach(() => {
  process.chdir(ORIGINAL_CWD);
  resetRegistry(contentRoot);
  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe("diagnoseMissingVariant", () => {
  it("reports draft_already_live when the live locale file exists", () => {
    fs.writeFileSync(
      path.join(contentRoot, "blog", "post-a", "en.yml"),
      "slug: post-a\nsections: []\n",
      "utf-8",
    );
    const d = diagnoseMissingVariant({
      contentType: "blog",
      slug: "post-a",
      locale: "en",
      variant: "draft",
      contentRoot,
    });
    expect(d.code).toBe(DRAFT_ALREADY_LIVE_CODE);
    expect(d.liveExists).toBe(true);
    expect(d.error).toBe(DRAFT_ALREADY_LIVE_STAFF_MESSAGE);
    expect(d.details).toEqual({ variant: "draft", locale: "en", live_exists: true });
  });

  it("reports draft_missing when neither draft nor live exists", () => {
    const d = diagnoseMissingVariant({
      contentType: "blog",
      slug: "post-a",
      locale: "en",
      variant: "draft",
      contentRoot,
    });
    expect(d.code).toBe(DRAFT_MISSING_CODE);
    expect(d.liveExists).toBe(false);
    expect(d.error).toBe(DRAFT_MISSING_STAFF_MESSAGE);
  });
});
