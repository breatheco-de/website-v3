import { describe, expect, it } from "vitest";
import { assertSafeContentRelativePath } from "./github";

const ROOT = "site_4geeks-com";

describe("assertSafeContentRelativePath", () => {
  it("accepts paths under the content root", () => {
    const r = assertSafeContentRelativePath(`${ROOT}/landings/foo/en.yml`, ROOT);
    expect(r).toEqual({ ok: true, normalized: `${ROOT}/landings/foo/en.yml` });
  });

  it("rejects missing / non-string paths", () => {
    expect(assertSafeContentRelativePath("", ROOT).ok).toBe(false);
    expect(assertSafeContentRelativePath(null, ROOT).ok).toBe(false);
  });

  it("rejects path traversal and absolute paths", () => {
    expect(assertSafeContentRelativePath(`${ROOT}/../../etc/passwd`, ROOT).ok).toBe(false);
    expect(assertSafeContentRelativePath("../../../../../../etc/passwd", ROOT).ok).toBe(false);
    expect(assertSafeContentRelativePath("/etc/passwd", ROOT).ok).toBe(false);
    expect(assertSafeContentRelativePath(`${ROOT}/../../../opt/caxton/.env`, ROOT).ok).toBe(false);
  });

  it("rejects paths outside the site content folder", () => {
    expect(assertSafeContentRelativePath("package.json", ROOT).ok).toBe(false);
    expect(assertSafeContentRelativePath("site_other/landings/x/en.yml", ROOT).ok).toBe(false);
    expect(assertSafeContentRelativePath(".env", ROOT).ok).toBe(false);
  });
});
