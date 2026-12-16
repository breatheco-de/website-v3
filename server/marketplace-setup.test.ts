import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import type { Request, Response } from "express";
import { marketplaceSetupMiddleware, isMarketplaceInstall } from "./marketplace-setup";

vi.mock("./setup-status", async () => {
  const actual = await vi.importActual<typeof import("./setup-status")>("./setup-status");
  return {
    ...actual,
    isSetupIncomplete: vi.fn(() => true),
    getSetupStatus: vi.fn(() => ({
      incomplete: true,
      missing: ["admin", "site_name", "host_key"],
      bootstrapOpen: true,
      bootstrapSealed: false,
      hasAdmin: false,
      siteName: null,
      hostKey: null,
      hostConfirmed: false,
      contentFolder: "site_default",
      suggestedHost: "1.2.3.4",
      marketplace: true,
      previewHomePath: "/en",
    })),
  };
});

import { isSetupIncomplete } from "./setup-status";

function mockRes() {
  const res = {
    statusCode: 200,
    body: "",
    headers: {} as Record<string, string>,
    setHeader(name: string, value: string) {
      this.headers[name.toLowerCase()] = value;
      return this;
    },
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    type() {
      return this;
    },
    send(body: string) {
      this.body = body;
      return this;
    },
  };
  return res as unknown as Response & {
    statusCode: number;
    body: string;
    headers: Record<string, string>;
  };
}

describe("marketplace-setup", () => {
  const prev = process.env.CAXTON_MARKETPLACE;

  beforeEach(() => {
    process.env.CAXTON_MARKETPLACE = "1";
    vi.mocked(isSetupIncomplete).mockReturnValue(true);
  });

  afterEach(() => {
    if (prev === undefined) delete process.env.CAXTON_MARKETPLACE;
    else process.env.CAXTON_MARKETPLACE = prev;
  });

  it("detects marketplace install", () => {
    expect(isMarketplaceInstall()).toBe(true);
  });

  it("serves setup HTML on / while setup is incomplete", () => {
    const req = {
      method: "GET",
      path: "/",
      headers: { accept: "text/html", host: "1.2.3.4" },
    } as unknown as Request;
    const res = mockRes();
    const next = vi.fn();
    marketplaceSetupMiddleware(req, res, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain("Set up this Caxton");
    expect(res.body).toContain("Preview empty home");
    expect(res.body).toContain("/en");
    expect(res.body).toContain("/en?debug=true");
    expect(res.body).toContain("debug-bubble-open");
    expect(res.headers["cache-control"]).toMatch(/no-store/i);
  });

  it("passes through /en", () => {
    const req = {
      method: "GET",
      path: "/en",
      headers: { accept: "text/html" },
    } as unknown as Request;
    const res = mockRes();
    const next = vi.fn();
    marketplaceSetupMiddleware(req, res, next);
    expect(next).toHaveBeenCalled();
  });

  it("passes through when not marketplace", () => {
    delete process.env.CAXTON_MARKETPLACE;
    const req = {
      method: "GET",
      path: "/",
      headers: { accept: "text/html" },
    } as unknown as Request;
    const res = mockRes();
    const next = vi.fn();
    marketplaceSetupMiddleware(req, res, next);
    expect(next).toHaveBeenCalled();
  });
});
