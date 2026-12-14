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
  has_service: boolean;
  service: string;
};

function planAccessIds(
  json: unknown,
  planSlug: string,
): { has_plan: boolean; subscriptionIds: Set<number>; financingIds: Set<number> } {
  const subscriptionIds = new Set<number>();
  const financingIds = new Set<number>();
  if (!json || typeof json !== "object" || !planSlug) {
    return { has_plan: false, subscriptionIds, financingIds };
  }

  const collect = (rows: unknown, into: Set<number>) => {
    if (!Array.isArray(rows)) return;
    for (const row of rows) {
      if (!row || typeof row !== "object") continue;
      const status = String((row as { status?: unknown }).status ?? "").toUpperCase();
      if (status && INACTIVE_SUB_STATUSES.has(status)) continue;
      const plans = (row as { plans?: unknown }).plans;
      if (!Array.isArray(plans)) continue;
      const matches = plans.some(
        (p) => p && typeof p === "object" && (p as { slug?: unknown }).slug === planSlug,
      );
      if (!matches) continue;
      const id = (row as { id?: unknown }).id;
      if (typeof id === "number") into.add(id);
    }
  };

  collect((json as { subscriptions?: unknown }).subscriptions, subscriptionIds);
  collect((json as { plan_financings?: unknown }).plan_financings, financingIds);
  return {
    has_plan: subscriptionIds.size > 0 || financingIds.size > 0,
    subscriptionIds,
    financingIds,
  };
}

/** True when ai-compilation (etc.) has a usable item tied to the free plan's sub/financing. */
function consumableFromPlan(
  json: unknown,
  serviceSlug: string,
  subscriptionIds: Set<number>,
  financingIds: Set<number>,
): boolean {
  if (!json || typeof json !== "object") return false;
  const voids = (json as { voids?: unknown }).voids;
  if (!Array.isArray(voids)) return false;
  for (const v of voids) {
    if (!v || typeof v !== "object") continue;
    if ((v as { slug?: unknown }).slug !== serviceSlug) continue;
    const items = (v as { items?: unknown }).items;
    if (!Array.isArray(items)) continue;
    for (const item of items) {
      if (!item || typeof item !== "object") continue;
      const howMany = (item as { how_many?: unknown }).how_many;
      if (typeof howMany !== "number" || (howMany <= 0 && howMany !== -1)) continue;
      const subId = (item as { subscription?: unknown }).subscription;
      if (typeof subId === "number" && subscriptionIds.has(subId)) return true;
      const finId = (item as { plan_financing?: unknown }).plan_financing;
      if (typeof finId === "number" && financingIds.has(finId)) return true;
    }
  }
  return false;
}

/** Ready when the free plan is live and grants a usable ai-compilation consumable. */
export async function checkFreePlanReady(opts: {
  host: string;
  token: string;
  planSlug: string;
  serviceSlug?: string;
  acceptLanguage?: string;
  deps?: GrantFreePlanDeps;
}): Promise<PlanReadyResult> {
  const fetchFn = opts.deps?.fetchFn ?? fetch;
  const base = paymentsBase(opts.host);
  const planSlug = opts.planSlug.trim();
  const serviceSlug = (opts.serviceSlug || "ai-compilation").trim() || "ai-compilation";
  const headers: Record<string, string> = {
    Authorization: `Token ${opts.token}`,
    Accept: "application/json",
  };
  if (opts.acceptLanguage) headers["Accept-Language"] = opts.acceptLanguage;

  const [subRes, consRes] = await Promise.all([
    fetchFn(`${base}/me/subscription?only_valid=true`, { method: "GET", headers }),
    fetchFn(
      `${base}/me/service/consumable?service_slug=${encodeURIComponent(serviceSlug)}`,
      { method: "GET", headers },
    ),
  ]);

  const subJson = subRes.ok ? await readJson(subRes) : null;
  const consJson = consRes.ok ? await readJson(consRes) : null;
  const { has_plan, subscriptionIds, financingIds } = planAccessIds(subJson, planSlug);
  const has_service = consumableFromPlan(consJson, serviceSlug, subscriptionIds, financingIds);
  return { ready: has_plan && has_service, has_plan, has_service, service: serviceSlug };
}

export async function waitForFreePlanReady(opts: {
  host: string;
  token: string;
  planSlug: string;
  serviceSlug?: string;
  acceptLanguage?: string;
  maxAttempts?: number;
  intervalMs?: number;
  deps?: GrantFreePlanDeps;
}): Promise<PlanReadyResult & { attempts: number }> {
  const maxAttempts = opts.maxAttempts ?? 20;
  const intervalMs = opts.intervalMs ?? 1000;
  let last: PlanReadyResult = {
    ready: false,
    has_plan: false,
    has_service: false,
    service: (opts.serviceSlug || "ai-compilation").trim() || "ai-compilation",
  };
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    last = await checkFreePlanReady(opts);
    if (last.ready) return { ...last, attempts: attempt };
    if (attempt < maxAttempts) {
      await new Promise((r) => setTimeout(r, intervalMs));
    }
  }
  return { ...last, attempts: maxAttempts };
}
