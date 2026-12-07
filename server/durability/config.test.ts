import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("durability config", () => {
  let tmp: string;
  let cwd: string;

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "durability-cfg-"));
    cwd = process.cwd();
    process.chdir(tmp);
    fs.mkdirSync(path.join(tmp, "data"), { recursive: true });
    vi.resetModules();
  });

  afterEach(() => {
    process.chdir(cwd);
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it("defaults to off", async () => {
    const { getDurabilityConfig, isSurviveRedeploysEnabled } = await import("./config");
    expect(isSurviveRedeploysEnabled()).toBe(false);
    expect(getDurabilityConfig().surviveRedeploys).toBe(false);
  });

  it("refuses enable without encrypted GCS", async () => {
    const { setSurviveRedeploys } = await import("./config");
    expect(() => setSurviveRedeploys(true)).toThrow(/GCS bucket|MCP_TOKEN_ENCRYPTION_KEY/i);
  });

  it("persists off to data/durability-config.json", async () => {
    const { setSurviveRedeploys, getDurabilityConfig, _resetDurabilityConfigForTests } =
      await import("./config");
    _resetDurabilityConfigForTests();
    const cfg = setSurviveRedeploys(false);
    expect(cfg.surviveRedeploys).toBe(false);
    const raw = JSON.parse(
      fs.readFileSync(path.join(tmp, "data", "durability-config.json"), "utf-8"),
    );
    expect(raw.surviveRedeploys).toBe(false);
    _resetDurabilityConfigForTests();
    expect(getDurabilityConfig().surviveRedeploys).toBe(false);
  });
});
