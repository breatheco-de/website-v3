import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "fs";
import path from "path";
import os from "os";

const tmpRoots: string[] = [];

vi.mock("@shared/paths", async () => {
  const actual = await vi.importActual<typeof import("@shared/paths")>("@shared/paths");
  return {
    ...actual,
    getProjectRoot: () => {
      const root = tmpRoots[tmpRoots.length - 1];
      if (!root) throw new Error("test project root not set");
      return root;
    },
  };
});

describe("machine-tokens-cos", () => {
  let root: string;
  const prevEnv = process.env.AGENT_EVAL_INGEST_TOKEN;

  beforeEach(async () => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "cos-eval-ingest-"));
    tmpRoots.push(root);
    fs.mkdirSync(path.join(root, "data"), { recursive: true });
    delete process.env.AGENT_EVAL_INGEST_TOKEN;
    vi.resetModules();
  });

  afterEach(() => {
    if (prevEnv === undefined) delete process.env.AGENT_EVAL_INGEST_TOKEN;
    else process.env.AGENT_EVAL_INGEST_TOKEN = prevEnv;
    const r = tmpRoots.pop();
    if (r) fs.rmSync(r, { recursive: true, force: true });
  });

  async function load() {
    return import("./machine-tokens-cos");
  }

  it("mints once and returns the raw token", async () => {
    const { mintCosEvalIngestIfMissing, getCosEvalIngestStatus } = await load();
    const first = mintCosEvalIngestIfMissing();
    expect(first.ok).toBe(true);
    expect(first.minted).toBe(true);
    if (!first.minted) return;
    expect(first.token).toMatch(/^[a-f0-9]{64}$/);
    expect(first.kind).toBe("eval_ingest");
    expect(first.warning).toMatch(/not stored/i);
    expect(getCosEvalIngestStatus().configured).toBe(true);
  });

  it("second mint does not remint or return a secret", async () => {
    const { mintCosEvalIngestIfMissing } = await load();
    const first = mintCosEvalIngestIfMissing();
    expect(first.minted).toBe(true);
    if (!first.minted) return;
    const token = first.token;

    const second = mintCosEvalIngestIfMissing();
    expect(second).toEqual({
      ok: true,
      minted: false,
      configured: true,
      createdAt: first.createdAt,
      rotatedAt: undefined,
      envOverride: false,
    });
    expect("token" in second).toBe(false);

    const third = mintCosEvalIngestIfMissing();
    expect(third.minted).toBe(false);
    // Hash file still verifies the original mint (no rotate)
    const { verifyMachineToken } = await import("../agent-machine-tokens");
    expect(verifyMachineToken("eval_ingest", token)).toBe(true);
  });

  it("GET-style status never includes a token", async () => {
    const { mintCosEvalIngestIfMissing, getCosEvalIngestStatus } = await load();
    mintCosEvalIngestIfMissing();
    const status = getCosEvalIngestStatus();
    expect(status.configured).toBe(true);
    expect(status).not.toHaveProperty("token");
  });

  it("env override is configured without minting and never returns a secret", async () => {
    process.env.AGENT_EVAL_INGEST_TOKEN = "env-secret-for-tests-only-not-real";
    const { mintCosEvalIngestIfMissing, getCosEvalIngestStatus } = await load();
    const status = getCosEvalIngestStatus();
    expect(status.configured).toBe(true);
    expect(status.envOverride).toBe(true);
    expect(status).not.toHaveProperty("token");

    const result = mintCosEvalIngestIfMissing();
    expect(result.minted).toBe(false);
    expect(result.envOverride).toBe(true);
    expect("token" in result).toBe(false);
  });
});
