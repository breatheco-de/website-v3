import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./user-store", () => ({
  needsBootstrapAdmin: vi.fn(),
}));

import * as userStore from "./user-store";
import {
  clearBootstrapSealIfNoAdmin,
  ensureBootstrapSealForExistingAdmins,
  isBootstrapOpen,
  isBootstrapSealed,
  sealBootstrap,
  withBootstrapLock,
} from "./bootstrap-seal";
import {
  hasConnectionTokenOnDisk,
  mintConnectionToken,
  readConnectionToken,
} from "@shared/connection-token";
import { setProjectRootForTests, resetPathCaches } from "@shared/paths";

describe("bootstrap-seal", () => {
  let tmp: string;

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "bootstrap-seal-"));
    setProjectRootForTests(tmp);
    vi.mocked(userStore.needsBootstrapAdmin).mockReturnValue(true);
  });

  afterEach(() => {
    resetPathCaches();
    setProjectRootForTests(null);
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it("is open when unsealed and no admin", () => {
    expect(isBootstrapSealed(tmp)).toBe(false);
    expect(isBootstrapOpen(tmp)).toBe(true);
  });

  it("seal writes file, shreds token, and closes bootstrap", () => {
    mintConnectionToken(tmp);
    expect(hasConnectionTokenOnDisk(tmp)).toBe(true);
    sealBootstrap("ui-bootstrap", tmp);
    expect(isBootstrapSealed(tmp)).toBe(true);
    expect(isBootstrapOpen(tmp)).toBe(false);
    expect(readConnectionToken(tmp)).toBeNull();
  });

  it("stays closed when sealed even if needsBootstrapAdmin", () => {
    sealBootstrap("test", tmp);
    vi.mocked(userStore.needsBootstrapAdmin).mockReturnValue(true);
    expect(isBootstrapOpen(tmp)).toBe(false);
  });

  it("ensureBootstrapSealForExistingAdmins seals without shredding token", () => {
    vi.mocked(userStore.needsBootstrapAdmin).mockReturnValue(false);
    const token = mintConnectionToken(tmp);
    ensureBootstrapSealForExistingAdmins(tmp);
    expect(isBootstrapSealed(tmp)).toBe(true);
    expect(readConnectionToken(tmp)).toBe(token);
  });

  it("clearBootstrapSealIfNoAdmin removes seal when there is no admin", () => {
    sealBootstrap("existing-admin", tmp);
    vi.mocked(userStore.needsBootstrapAdmin).mockReturnValue(true);
    expect(clearBootstrapSealIfNoAdmin(tmp)).toBe(true);
    expect(isBootstrapSealed(tmp)).toBe(false);
    expect(isBootstrapOpen(tmp)).toBe(true);
  });

  it("clearBootstrapSealIfNoAdmin keeps seal when an admin exists", () => {
    sealBootstrap("existing-admin", tmp);
    vi.mocked(userStore.needsBootstrapAdmin).mockReturnValue(false);
    expect(clearBootstrapSealIfNoAdmin(tmp)).toBe(false);
    expect(isBootstrapSealed(tmp)).toBe(true);
    expect(isBootstrapOpen(tmp)).toBe(false);
  });

  it("clearBootstrapSealIfNoAdmin is a no-op when unsealed", () => {
    vi.mocked(userStore.needsBootstrapAdmin).mockReturnValue(true);
    expect(clearBootstrapSealIfNoAdmin(tmp)).toBe(false);
    expect(isBootstrapSealed(tmp)).toBe(false);
  });

  it("withBootstrapLock serializes callers", async () => {
    const order: number[] = [];
    await Promise.all([
      withBootstrapLock(async () => {
        order.push(1);
        await new Promise((r) => setTimeout(r, 20));
        order.push(2);
      }),
      withBootstrapLock(async () => {
        order.push(3);
        order.push(4);
      }),
    ]);
    expect(order).toEqual([1, 2, 3, 4]);
  });
});
