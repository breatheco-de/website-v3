import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./user-store", () => ({
  needsBootstrapAdmin: vi.fn(() => true),
}));

import * as userStore from "./user-store";
import {
  applySetupAnswers,
  ensureProvisionalSite,
  getSetupStatus,
  writeSetupAnswers,
} from "./setup-status";

describe("setup-status", () => {
  let tmp: string;

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "caxton-setup-"));
    process.env.WEBLIFY_PROJECT_ROOT = tmp;
    vi.mocked(userStore.needsBootstrapAdmin).mockReturnValue(true);
  });

  afterEach(() => {
    delete process.env.WEBLIFY_PROJECT_ROOT;
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it("lists all mandatory missing on empty project", () => {
    const s = getSetupStatus(tmp);
    expect(s.incomplete).toBe(true);
    expect(s.missing).toEqual(["admin", "site_name", "host_key"]);
  });

  it("ensureProvisionalSite writes sites.yml and scaffold", () => {
    ensureProvisionalSite({ hostKey: "10.0.0.1", projectRoot: tmp });
    expect(fs.existsSync(path.join(tmp, "sites.yml"))).toBe(true);
    expect(fs.existsSync(path.join(tmp, "site_default", "pages", "home", "en.yml"))).toBe(true);
    const s = getSetupStatus(tmp);
    expect(s.contentFolder).toBe("site_default");
    // host not confirmed until human accepts
    expect(s.missing).toContain("host_key");
  });

  it("applySetupAnswers confirms host and site name; still needs admin", () => {
    ensureProvisionalSite({ hostKey: "localhost", projectRoot: tmp });
    const r = applySetupAnswers({
      siteName: "Acme",
      hostKey: "localhost",
      projectRoot: tmp,
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.status.missing).toEqual(["admin"]);
    expect(r.status.siteName).toBe("Acme");
    expect(r.status.hostConfirmed).toBe(true);
  });

  it("partial answers persist", () => {
    writeSetupAnswers({ siteName: "Partial Co" }, tmp);
    const s = getSetupStatus(tmp);
    expect(s.siteName).toBe("Partial Co");
    expect(s.missing).toContain("admin");
    expect(s.missing).toContain("host_key");
  });
});
