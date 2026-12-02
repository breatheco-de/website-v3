import { describe, expect, it, beforeEach, vi } from "vitest";
import { MemoryRateLimitStore } from "./memory-store.js";
import {
  MCP_CONTENT_WRITE_AUTHOR_PER_DAY,
  MCP_CONTENT_WRITE_AUTHOR_PER_HOUR,
  MCP_CONTENT_WRITE_SITE_PER_HOUR,
  getPolicyConfig,
} from "./policies.js";
import {
  checkMcpContentWriteQuota,
  consumeMcpContentWriteQuota,
} from "./mcp-content-write-quota.js";

vi.mock("../logger.js", () => {
  const warn = vi.fn();
  return {
    child: () => ({ warn, info: vi.fn(), error: vi.fn(), debug: vi.fn() }),
    default: { warn, child: () => ({ warn }) },
  };
});

import { child } from "../logger.js";

describe("mcpContentWrite policy constants", () => {
  it("centralizes limits in getPolicyConfig", () => {
    const cfg = getPolicyConfig("mcpContentWrite");
    const hour = cfg.windows.find((w) => w.scope === "identity" && w.windowMs === 3_600_000);
    const day = cfg.windows.find((w) => w.scope === "identity" && w.windowMs === 86_400_000);
    const site = cfg.windows.find((w) => w.scope === "site");
    expect(hour?.limit).toBe(MCP_CONTENT_WRITE_AUTHOR_PER_HOUR);
    expect(day?.limit).toBe(MCP_CONTENT_WRITE_AUTHOR_PER_DAY);
    expect(site?.limit).toBe(MCP_CONTENT_WRITE_SITE_PER_HOUR);
  });
});

describe("checkMcpContentWriteQuota / consume", () => {
  let store: MemoryRateLimitStore;
  const warn = child({ module: "x" }).warn as ReturnType<typeof vi.fn>;

  beforeEach(() => {
    store = new MemoryRateLimitStore({ pruneIntervalMs: 60_000 });
    warn.mockClear();
  });

  it("allows then consumes multi-unit", () => {
    const check = checkMcpContentWriteQuota(
      { author: "a@ex.com", site: "ex.com", units: 5 },
      store,
    );
    expect(check.ok).toBe(true);
    consumeMcpContentWriteQuota({ author: "a@ex.com", site: "ex.com", units: 5 }, store);
    const again = checkMcpContentWriteQuota(
      { author: "a@ex.com", site: "ex.com", units: 1 },
      store,
    );
    expect(again.ok).toBe(true);
  });

  it("blocks when author hour would exceed and warns once per window", () => {
    // Force tiny limit by consuming almost full effective limit via many units
    // Use production-sized limit: fill to limit-1 then ask for 2
    const limit = getPolicyConfig("mcpContentWrite").windows.find(
      (w) => w.scope === "identity" && w.windowMs === 3_600_000,
    )!.limit;
    // effectiveLimits may 10× in non-prod — use check with huge units against empty store
    const huge = checkMcpContentWriteQuota(
      { author: "burst@ex.com", site: "ex.com", units: limit * 20, tool: "update_fields" },
      store,
    );
    expect(huge.ok).toBe(false);
    if (!huge.ok) {
      expect(huge.code).toBe("rate_limited");
      expect(huge.retry_after_seconds).toBeGreaterThan(0);
    }
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]?.[1]).toBe("MCP content write rate limited");

    const again = checkMcpContentWriteQuota(
      { author: "burst@ex.com", site: "ex.com", units: limit * 20, tool: "update_fields" },
      store,
    );
    expect(again.ok).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("requires site", () => {
    expect(() =>
      checkMcpContentWriteQuota({ author: "a", site: "  ", units: 1 }, store),
    ).toThrow(/site/);
  });
});
