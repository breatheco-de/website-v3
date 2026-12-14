import { describe, expect, it, vi } from "vitest";
import {
  ALREADY_SUBSCRIBED_SLUGS,
  checkFreePlanReady,
  grantFreePlanViaBag,
  isFreeEligiblePlan,
} from "./grant-free-plan";

describe("isFreeEligiblePlan", () => {
  it("accepts FREE and TRIAL types", () => {
    expect(isFreeEligiblePlan({ type: "FREE" })).toBe(true);
    expect(isFreeEligiblePlan({ type: "TRIAL" })).toBe(true);
    expect(isFreeEligiblePlan({ type: "trial" })).toBe(true);
  });

  it("accepts zero-priced plans without FREE type", () => {
    expect(
      isFreeEligiblePlan({
        type: "PAID",
        price_per_month: 0,
        price_per_quarter: 0,
        price_per_half: 0,
        price_per_year: 0,
      }),
    ).toBe(true);
  });

  it("rejects paid plans", () => {
    expect(
      isFreeEligiblePlan({
        type: "PAID",
        price_per_month: 20,
        price_per_quarter: 0,
        price_per_half: 0,
        price_per_year: 0,
      }),
    ).toBe(false);
  });
});

describe("grantFreePlanViaBag", () => {
  const host = "https://bc.example.com";
  const token = "tok_abc";
  const planSlug = "4geeks-basic-subscription";

  function mockFetchSequence(
    responses: Array<{ ok: boolean; status: number; body: unknown }>,
  ) {
    const fetchFn = vi.fn(async () => {
      const next = responses.shift();
      if (!next) throw new Error("unexpected fetch");
      return {
        ok: next.ok,
        status: next.status,
        text: async () => JSON.stringify(next.body),
      } as Response;
    });
    return fetchFn;
  }

  it("runs plan → checking → pay for a free plan", async () => {
    const fetchFn = mockFetchSequence([
      { ok: true, status: 200, body: { slug: planSlug, type: "FREE" } },
      { ok: true, status: 200, body: { type: "PREVIEW", token: "bag_tok" } },
      { ok: true, status: 201, body: { status: "FULFILLED", id: 99 } },
    ]);

    const result = await grantFreePlanViaBag({
      host,
      token,
      planSlug,
      deps: { fetchFn },
    });

    expect(result).toEqual({
      ok: true,
      invoice: { status: "FULFILLED", id: 99 },
    });
    expect(fetchFn).toHaveBeenCalledTimes(3);

    const [planUrl, planInit] = fetchFn.mock.calls[0];
    expect(String(planUrl)).toBe(
      `https://bc.example.com/v2/payments/plan/${planSlug}`,
    );
    expect(planInit?.method).toBe("GET");
    expect((planInit?.headers as Record<string, string>).Authorization).toBe(
      `Token ${token}`,
    );

    const [checkingUrl, checkingInit] = fetchFn.mock.calls[1];
    expect(String(checkingUrl)).toBe("https://bc.example.com/v2/payments/checking");
    expect(checkingInit?.method).toBe("PUT");
    expect(JSON.parse(String(checkingInit?.body))).toEqual({
      type: "PREVIEW",
      plans: [planSlug],
    });

    const [payUrl, payInit] = fetchFn.mock.calls[2];
    expect(String(payUrl)).toBe("https://bc.example.com/v2/payments/pay");
    expect(payInit?.method).toBe("POST");
    expect(JSON.parse(String(payInit?.body))).toEqual({
      type: "PREVIEW",
      token: "bag_tok",
    });
  });

  it("refuses non-free plans before checking", async () => {
    const fetchFn = mockFetchSequence([
      {
        ok: true,
        status: 200,
        body: { slug: "paid-plan", type: "PAID", price_per_month: 99 },
      },
    ]);

    const result = await grantFreePlanViaBag({
      host,
      token,
      planSlug: "paid-plan",
      deps: { fetchFn },
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe(400);
      expect(result.error).toMatch(/not free/i);
    }
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("treats plan-already-bought on pay as success", async () => {
    const fetchFn = mockFetchSequence([
      { ok: true, status: 200, body: { slug: planSlug, type: "FREE" } },
      { ok: true, status: 200, body: { type: "PREVIEW", token: "bag_tok" } },
      {
        ok: false,
        status: 400,
        body: { slug: "plan-already-bought", detail: "already" },
      },
    ]);

    const result = await grantFreePlanViaBag({
      host,
      token,
      planSlug,
      deps: { fetchFn },
    });

    expect(result).toEqual({ ok: true, already_subscribed: true });
    expect(ALREADY_SUBSCRIBED_SLUGS.has("plan-already-bought")).toBe(true);
  });

  it("returns 401 when token is empty", async () => {
    const result = await grantFreePlanViaBag({
      host,
      token: "  ",
      planSlug,
    });
    expect(result).toEqual({ ok: false, error: "Token is required", status: 401 });
  });
});

describe("checkFreePlanReady", () => {
  const host = "https://bc.example.com";
  const token = "tok_abc";
  const planSlug = "4geeks-basic-subscription";

  it("is ready when ai-compilation item is tied to the plan subscription", async () => {
    const fetchFn = vi.fn(async (url: string) => {
      if (String(url).includes("/me/subscription")) {
        return {
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({
              subscriptions: [{ id: 42, status: "ACTIVE", plans: [{ slug: planSlug }] }],
              plan_financings: [],
            }),
        } as Response;
      }
      expect(String(url)).toContain("service_slug=ai-compilation");
      return {
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({
            voids: [
              {
                slug: "ai-compilation",
                balance: { unit: -1 },
                id: 1,
                items: [
                  {
                    id: 9,
                    how_many: -1,
                    subscription: 42,
                    plan_financing: null,
                    standalone_invoice: null,
                  },
                ],
              },
            ],
          }),
      } as Response;
    });

    const result = await checkFreePlanReady({
      host,
      token,
      planSlug,
      deps: { fetchFn },
    });
    expect(result).toEqual({
      ready: true,
      has_plan: true,
      has_service: true,
      service: "ai-compilation",
    });
  });

  it("is not ready when consumable belongs to another subscription", async () => {
    const fetchFn = vi.fn(async (url: string) => {
      if (String(url).includes("/me/subscription")) {
        return {
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({
              subscriptions: [{ id: 42, status: "ACTIVE", plans: [{ slug: planSlug }] }],
              plan_financings: [],
            }),
        } as Response;
      }
      return {
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({
            voids: [
              {
                slug: "ai-compilation",
                balance: { unit: 5 },
                id: 1,
                items: [
                  {
                    id: 9,
                    how_many: 5,
                    subscription: 99,
                    plan_financing: null,
                    standalone_invoice: null,
                  },
                ],
              },
            ],
          }),
      } as Response;
    });

    const result = await checkFreePlanReady({
      host,
      token,
      planSlug,
      deps: { fetchFn },
    });
    expect(result).toEqual({
      ready: false,
      has_plan: true,
      has_service: false,
      service: "ai-compilation",
    });
  });
});
