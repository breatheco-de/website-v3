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
import { getSetupStatus } from "./setup-status";
import { _setUsersStateForTests, needsBootstrapAdmin } from "./user-store";

describe("runUiBootstrap", () => {
  let tmp: string;

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "bootstrap-admin-"));
    setProjectRootForTests(tmp);
    _setUsersStateForTests({ users: {} });
    delete process.env.WEBLIFY_CONNECTION_TOKEN;
    delete process.env.WEBLIFY_CONNECTION_OWNER;
    expect(needsBootstrapAdmin()).toBe(true);
  });

  afterEach(() => {
    resetPathCaches();
    setProjectRootForTests(null);
    delete process.env.WEBLIFY_CONNECTION_TOKEN;
    delete process.env.WEBLIFY_CONNECTION_OWNER;
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it("reports open with no admin and incomplete setup", () => {
    const status = getBootstrapStatus(tmp);
    expect(status.open).toBe(true);
    expect(status.hasExistingToken).toBe(false);
    expect(status.setup.incomplete).toBe(true);
  });

  it("create without site fields does not seal", async () => {
    const result = await runUiBootstrap({
      mode: "create",
      username: "siteowner",
      projectRoot: tmp,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.sealed).toBe(false);
    expect(isBootstrapSealed(tmp)).toBe(false);
    expect(needsBootstrapAdmin()).toBe(false);
    expect(getSetupStatus(tmp).missing).toContain("site_name");
  });

  it("create with site name and host seals", async () => {
    const result = await runUiBootstrap({
      mode: "create",
      username: "siteowner",
      siteName: "Acme",
      hostKey: "localhost",
      projectRoot: tmp,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.username).toBe("siteowner");
    expect(result.token.startsWith("wfy_")).toBe(true);
    expect(result.sealed).toBe(true);
    expect(isBootstrapSealed(tmp)).toBe(true);
    expect(hasConnectionTokenOnDisk(tmp)).toBe(false);
    expect(needsBootstrapAdmin()).toBe(false);

    const second = await runUiBootstrap({
      mode: "create",
      username: "other",
      siteName: "Other",
      hostKey: "localhost",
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

  it("use_existing with site fields finishes setup", async () => {
    writeConnectionOwner(tmp, "devbob");
    mintConnectionToken(tmp);
    expect(getBootstrapStatus(tmp).hasExistingToken).toBe(true);

    const used = await runUiBootstrap({
      mode: "use_existing",
      siteName: "Dev Site",
      hostKey: "localhost",
      projectRoot: tmp,
    });
    expect(used.ok).toBe(true);
    expect(isBootstrapSealed(tmp)).toBe(true);
    expect(needsBootstrapAdmin()).toBe(false);
  });
});
