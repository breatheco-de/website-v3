/**
 * Post-signup free-plan grant via Breathecode bag checkout (checking → pay).
 * Mirrors the app's handleSubscribeToPlan for FREE/TRIAL plans only.
 */

export const ALREADY_SUBSCRIBED_SLUGS = new Set([
  "plan-already-bought",
  "free-trial-already-bought",
  "user-already-has-valid-subscription",
]);

export type GrantFreePlanResult =
  | { ok: true; already_subscribed?: boolean; invoice?: unknown }
  | { ok: false; error: string; status?: number; details?: unknown; slug?: string };

export type GrantFreePlanDeps = {
  fetchFn?: typeof fetch;
};

function paymentsBase(host: string): string {
  return `${host.replace(/\/$/, "")}/v2/payments`;
}

function extractErrorSlug(json: unknown): string | undefined {
  if (!json || typeof json !== "object") return undefined;
  const slug = (json as { slug?: unknown }).slug;
  return typeof slug === "string" && slug ? slug : undefined;
}

async function readJson(res: Response): Promise<unknown> {
  const text = await res.text();
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return { raw: text };
  }
}

/** True when the plan can be fulfilled with the free/trial pay payload (no card). */
export function isFreeEligiblePlan(plan: Record<string, unknown> | null | undefined): boolean {
  if (!plan) return false;
  const type = typeof plan.type === "string" ? plan.type.toUpperCase() : "";
  if (type === "FREE" || type === "TRIAL") return true;

  const prices = [
    plan.price_per_month,
    plan.price_per_quarter,
    plan.price_per_half,
    plan.price_per_year,
  ];
  const numeric = prices
    .map((p) => (typeof p === "number" ? p : typeof p === "string" ? Number(p) : NaN))
    .filter((n) => Number.isFinite(n));
  return numeric.length > 0 && numeric.every((n) => n === 0);
}

/**
 * GET plan → PUT checking (PREVIEW) → POST pay (free payload).
 * Treats already-subscribed BC errors as success.
 */
export async function grantFreePlanViaBag(opts: {
  host: string;
  token: string;
  planSlug: string;
  countryCode?: string;
  acceptLanguage?: string;
  deps?: GrantFreePlanDeps;
}): Promise<GrantFreePlanResult> {
  const fetchFn = opts.deps?.fetchFn ?? fetch;
  const base = paymentsBase(opts.host);
  const planSlug = opts.planSlug.trim();
  if (!planSlug) {
    return { ok: false, error: "Plan slug is required", status: 400 };
  }
  if (!opts.token.trim()) {
    return { ok: false, error: "Token is required", status: 401 };
  }

  const headers: Record<string, string> = {
    Authorization: `Token ${opts.token}`,
    Accept: "application/json",
    "Content-Type": "application/json",
  };
  if (opts.acceptLanguage) {
    headers["Accept-Language"] = opts.acceptLanguage;
  }

  const qs = opts.countryCode
    ? `?${new URLSearchParams({ country_code: opts.countryCode }).toString()}`
    : "";

  const planRes = await fetchFn(`${base}/plan/${encodeURIComponent(planSlug)}${qs}`, {
    method: "GET",
    headers,
  });
  const planJson = await readJson(planRes);
  if (!planRes.ok) {
    const slug = extractErrorSlug(planJson);
    if (slug && ALREADY_SUBSCRIBED_SLUGS.has(slug)) {
      return { ok: true, already_subscribed: true };
    }
    return {
      ok: false,
      error: "Failed to load plan",
      status: planRes.status,
      details: planJson,
      slug,
    };
  }

  const plan = planJson as Record<string, unknown>;
  if (!isFreeEligiblePlan(plan)) {
    return {
      ok: false,
      error: "Plan is not free; refusing to run bag pay from grant-free-plan",
      status: 400,
      details: { plan_slug: planSlug, type: plan.type },
    };
  }

  const checkingRes = await fetchFn(`${base}/checking${qs}`, {
    method: "PUT",
    headers,
    body: JSON.stringify({ type: "PREVIEW", plans: [planSlug] }),
  });
  const checkingJson = await readJson(checkingRes);
  if (!checkingRes.ok) {
    const slug = extractErrorSlug(checkingJson);
    if (slug && ALREADY_SUBSCRIBED_SLUGS.has(slug)) {
      return { ok: true, already_subscribed: true };
    }
    return {
      ok: false,
      error: "Checking failed",
      status: checkingRes.status,
      details: checkingJson,
      slug,
    };
  }

  const bag = checkingJson as { type?: string; token?: string };
  const bagType = typeof bag.type === "string" ? bag.type : "PREVIEW";
  const bagToken = typeof bag.token === "string" ? bag.token : "";
  if (!bagToken) {
    return {
      ok: false,
      error: "Checking succeeded but no bag token was returned",
      status: 502,
      details: checkingJson,
    };
  }

  const payRes = await fetchFn(`${base}/pay${qs}`, {
    method: "POST",
    headers,
    body: JSON.stringify({ type: bagType, token: bagToken }),
  });
  const payJson = await readJson(payRes);
  if (!payRes.ok) {
    const slug = extractErrorSlug(payJson);
    if (slug && ALREADY_SUBSCRIBED_SLUGS.has(slug)) {
      return { ok: true, already_subscribed: true };
    }
    return {
      ok: false,
      error: "Pay failed",
      status: payRes.status,
      details: payJson,
      slug,
    };
  }

  return { ok: true, invoice: payJson };
}

const INACTIVE_SUB_STATUSES = new Set([
  "CANCELLED",
  "DEPRECATED",
  "EXPIRED",
  "ERROR",
]);

export type PlanReadyResult = {
  ready: boolean;
  has_plan: boolean;
};

function subscriptionHasPlan(json: unknown, planSlug: string): boolean {
  if (!json || typeof json !== "object") return false;
  const subs = (json as { subscriptions?: unknown }).subscriptions;
  if (!Array.isArray(subs)) return false;
  for (const sub of subs) {
    if (!sub || typeof sub !== "object") continue;
    const status = String((sub as { status?: unknown }).status ?? "").toUpperCase();
    if (status && INACTIVE_SUB_STATUSES.has(status)) continue;
    const plans = (sub as { plans?: unknown }).plans;
    if (!Array.isArray(plans)) continue;
    for (const p of plans) {
      if (!p || typeof p !== "object") continue;
      const slug = (p as { slug?: unknown }).slug;
      if (typeof slug === "string" && slug === planSlug) return true;
    }
  }
  return false;
}

/** One-shot readiness: valid subscription that includes the free plan (consumables come after). */
export async function checkFreePlanReady(opts: {
  host: string;
  token: string;
  planSlug: string;
  acceptLanguage?: string;
  deps?: GrantFreePlanDeps;
}): Promise<PlanReadyResult> {
  const fetchFn = opts.deps?.fetchFn ?? fetch;
  const base = paymentsBase(opts.host);
  const planSlug = opts.planSlug.trim();
  const headers: Record<string, string> = {
    Authorization: `Token ${opts.token}`,
    Accept: "application/json",
  };
  if (opts.acceptLanguage) headers["Accept-Language"] = opts.acceptLanguage;

  const subRes = await fetchFn(`${base}/me/subscription?only_valid=true`, {
    method: "GET",
    headers,
  });
  const subJson = subRes.ok ? await readJson(subRes) : null;
  const has_plan = planSlug ? subscriptionHasPlan(subJson, planSlug) : false;
  return { ready: has_plan, has_plan };
}

export async function waitForFreePlanReady(opts: {
  host: string;
  token: string;
  planSlug: string;
  acceptLanguage?: string;
  maxAttempts?: number;
  intervalMs?: number;
  deps?: GrantFreePlanDeps;
}): Promise<PlanReadyResult & { attempts: number }> {
  const maxAttempts = opts.maxAttempts ?? 10;
  const intervalMs = opts.intervalMs ?? 2000;
  let last: PlanReadyResult = { ready: false, has_plan: false };
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    last = await checkFreePlanReady(opts);
    if (last.ready) return { ...last, attempts: attempt };
    if (attempt < maxAttempts) {
      await new Promise((r) => setTimeout(r, intervalMs));
    }
  }
  return { ...last, attempts: maxAttempts };
}
