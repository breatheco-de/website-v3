import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import type { Request, Response } from "express";
import { marketplaceSetupMiddleware, isMarketplaceInstall } from "./marketplace-setup";

vi.mock("./bootstrap-seal", () => ({
  isBootstrapOpen: vi.fn(() => true),
}));

import { isBootstrapOpen } from "./bootstrap-seal";

function mockRes() {
  const res = {
    statusCode: 200,
    body: "",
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
  return res as unknown as Response & { statusCode: number; body: string };
}

describe("marketplace-setup", () => {
  const prev = process.env.CAXTON_MARKETPLACE;

  beforeEach(() => {
    process.env.CAXTON_MARKETPLACE = "1";
    vi.mocked(isBootstrapOpen).mockReturnValue(true);
  });

  afterEach(() => {
    if (prev === undefined) delete process.env.CAXTON_MARKETPLACE;
    else process.env.CAXTON_MARKETPLACE = prev;
  });

  it("detects marketplace install", () => {
    expect(isMarketplaceInstall()).toBe(true);
  });

  it("serves setup HTML on / while bootstrap is open", () => {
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
    expect(res.body).toContain("Become the first admin");
    expect(res.body).toContain("/en");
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
