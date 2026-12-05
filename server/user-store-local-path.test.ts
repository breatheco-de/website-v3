import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { platformUserStoreLocalFilename } from "@shared/gcsKeys";
import { resetPathCaches, setProjectRootForTests } from "@shared/paths";
import { getUsersStateLocalPath } from "./user-store";

describe("user-store local path", () => {
  let tmp: string;
  let prevCwd: string;

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "user-store-path-"));
    prevCwd = process.cwd();
    setProjectRootForTests(tmp);
  });

  afterEach(() => {
    process.chdir(prevCwd);
    resetPathCaches();
    setProjectRootForTests(null);
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it("resolves under WEBLIFY_PROJECT_ROOT even when cwd differs", () => {
    const other = fs.mkdtempSync(path.join(os.tmpdir(), "user-store-cwd-"));
    try {
      // Simulate MCP / caxton: engine cwd ≠ site project root
      process.chdir(other);
      const local = getUsersStateLocalPath();
      expect(local).toBe(path.join(tmp, platformUserStoreLocalFilename()));
      expect(local.startsWith(other + path.sep)).toBe(false);
    } finally {
      process.chdir(prevCwd);
      fs.rmSync(other, { recursive: true, force: true });
    }
  });
});
