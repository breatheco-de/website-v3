import { describe, expect, it, vi, beforeEach } from "vitest";

vi.mock("./site-config", () => ({
  getSiteConfigs: vi.fn(() => [
    { domain: "example.com", contentFolder: "site_example" },
    { domain: "other.com", contentFolder: "site_other" },
  ]),
}));

import {
  assertSafeContentPath,
  isSafeContentPath,
  UnsafeContentPathError,
} from "./safe-content-path";

describe("isSafeContentPath", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("allows paths under a configured content folder", () => {
    expect(isSafeContentPath("site_example/pages/home/en.yml")).toBe(true);
    expect(isSafeContentPath("site_other/landings/promo/es.yml")).toBe(true);
  });

  it("rejects traversal, absolute, empty, and null-byte paths", () => {
    expect(isSafeContentPath("../.env")).toBe(false);
    expect(isSafeContentPath("../../../../../../etc/passwd")).toBe(false);
    expect(isSafeContentPath("site_example/../../.env")).toBe(false);
    expect(isSafeContentPath("/etc/passwd")).toBe(false);
    expect(isSafeContentPath("")).toBe(false);
    expect(isSafeContentPath("site_example/foo\0.yml")).toBe(false);
  });

  it("rejects paths outside any configured content folder", () => {
    expect(isSafeContentPath("package.json")).toBe(false);
    expect(isSafeContentPath("site_unknown/pages/home/en.yml")).toBe(false);
    expect(isSafeContentPath(".env")).toBe(false);
  });

  it("assertSafeContentPath throws UnsafeContentPathError", () => {
    expect(() => assertSafeContentPath("../.env")).toThrow(UnsafeContentPathError);
    expect(() => assertSafeContentPath("site_example/pages/home/en.yml")).not.toThrow();
  });
});
