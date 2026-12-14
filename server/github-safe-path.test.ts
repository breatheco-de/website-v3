import { describe, expect, it, vi, beforeEach } from "vitest";

vi.mock("./site-config", () => ({
  getSiteConfigs: vi.fn(() => [
    { domain: "example.com", contentFolder: "site_example", githubRepoUrl: "https://github.com/o/r" },
  ]),
  getDefaultContentFolder: () => "site_example",
  getDefaultContentRoot: () => "/tmp/site_example",
}));

import { pullSingleFile, commitSingleFile, getRemoteFileStatus } from "./github";
import { UnsafeContentPathError } from "./safe-content-path";

describe("github path guards", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("pullSingleFile refuses paths outside content folders", async () => {
    const result = await pullSingleFile("../../.env");
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/outside site content folders/i);
  });

  it("commitSingleFile refuses paths outside content folders", async () => {
    const result = await commitSingleFile({
      filePath: "/etc/passwd",
      message: "x",
    });
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/outside site content folders/i);
  });

  it("getRemoteFileStatus throws before reading unsafe paths", async () => {
    await expect(getRemoteFileStatus("../.env")).rejects.toBeInstanceOf(UnsafeContentPathError);
  });
});
