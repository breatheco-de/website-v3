import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./staff-session", () => ({
  createStaffSession: vi.fn(async (username: string) => ({
    token: `session-for-${username}`,
    username,
    createdAt: Date.now(),
    expiresAt: Date.now() + 60_000,
  })),
}));

import { resetPathCaches, setProjectRootForTests } from "@shared/paths";
import {
  hasConnectionTokenOnDisk,
  mintConnectionToken,
  writeConnectionOwner,
} from "@shared/connection-token";
import { isBootstrapSealed } from "./bootstrap-seal";
import { getBootstrapStatus, runUiBootstrap } from "./bootstrap-admin";
import { _setUsersStateForTests, needsBootstrapAdmin } from "./user-store";

describe("runUiBootstrap", () => {
  let tmp: string;

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "bootstrap-admin-"));
    setProjectRootForTests(tmp);
    _setUsersStateForTests({ users: {} });
    expect(needsBootstrapAdmin()).toBe(true);
  });

  afterEach(() => {
    resetPathCaches();
    setProjectRootForTests(null);
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it("reports open with no admin", () => {
    const status = getBootstrapStatus(tmp);
    expect(status.open).toBe(true);
    expect(status.hasExistingToken).toBe(false);
  });

  it("create mints, seals, and returns token once", async () => {
    const result = await runUiBootstrap({
      mode: "create",
      username: "siteowner",
      projectRoot: tmp,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.username).toBe("siteowner");
    expect(result.token.startsWith("wfy_")).toBe(true);
    expect(isBootstrapSealed(tmp)).toBe(true);
    expect(hasConnectionTokenOnDisk(tmp)).toBe(false);
    expect(needsBootstrapAdmin()).toBe(false);

    const second = await runUiBootstrap({
      mode: "create",
      username: "other",
      projectRoot: tmp,
    });
    expect(second.ok).toBe(false);
    if (!second.ok) expect(second.code).toBe("bootstrap_sealed");
  });

  it("refuses create when token already exists", async () => {
    writeConnectionOwner(tmp, "devbob");
    mintConnectionToken(tmp);
    const result = await runUiBootstrap({
      mode: "create",
      username: "devbob",
      projectRoot: tmp,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("bootstrap_token_exists");
  });

  it("use_existing finishes setup", async () => {
    writeConnectionOwner(tmp, "devbob");
    mintConnectionToken(tmp);
    expect(getBootstrapStatus(tmp).hasExistingToken).toBe(true);

    const used = await runUiBootstrap({
      mode: "use_existing",
      projectRoot: tmp,
    });
    expect(used.ok).toBe(true);
    expect(isBootstrapSealed(tmp)).toBe(true);
    expect(needsBootstrapAdmin()).toBe(false);
  });
});
