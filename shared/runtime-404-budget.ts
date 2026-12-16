/**
 * Pure actionable-404 budget filter (CI + unit tests).
 * Ignore rules are the allowlist; pages_only + 7-day window + min count gate the fail.
 */

import {
  applyRuntimeIssueView,
  type RuntimeIssueFilterRow,
  type RuntimeIssueFilters,
} from "./runtime-issues-list-filters";
import {
  ignoreStateSchema,
  pathMatchesAnyIgnoreRule,
  type IgnoreRule,
} from "./runtime-issues-ignore";
import { runtimeIssuesStateSchema } from "./runtime-issues";

export const RUNTIME_404_BUDGET_KIND = "http.not_found";
export const RUNTIME_404_BUDGET_WINDOW_DAYS = 7 as const;
export const RUNTIME_404_BUDGET_MIN_COUNT = 5;

export const RUNTIME_404_BUDGET_DEFAULT_SITES = [
  "site_4geeks-com",
  "site_4geeks-florida",
] as const;

export type Runtime404BudgetIssue = RuntimeIssueFilterRow & {
  kind?: string;
  fingerprint?: string;
};

export type Runtime404BudgetOffender = {
  path: string;
  locale: string;
  count: number;
  count30: number;
  lastSeen: number;
  fingerprint?: string;
};

export type Runtime404BudgetResult = {
  offenders: Runtime404BudgetOffender[];
  considered: number;
  ignoredDropped: number;
};

export function buildRuntime404BudgetFilters(
  overrides?: Partial<RuntimeIssueFilters>,
): RuntimeIssueFilters {
  return {
    pathQuery: "",
    referrerQuery: "",
    locale: "__all__",
    device: "__all__",
    pagesOnly: true,
    queryParamsOnly: false,
    windowDays: RUNTIME_404_BUDGET_WINDOW_DAYS,
    tz: "UTC",
    source: "__all__",
    ...overrides,
  };
}

/** Fail closed: unreadable / invalid state JSON must throw. */
export function parseRuntime404BudgetIssues(raw: unknown): Runtime404BudgetIssue[] {
  const parsed = runtimeIssuesStateSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(`Invalid runtime-issues state: ${parsed.error.message}`);
  }
  return Object.values(parsed.data.issues);
}

/** Fail closed: unreadable / invalid ignore JSON must throw. */
export function parseRuntime404BudgetIgnoreRules(raw: unknown): IgnoreRule[] {
  const parsed = ignoreStateSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(`Invalid runtime-issues ignore state: ${parsed.error.message}`);
  }
  return parsed.data.rules;
}

/**
 * Returns page 404s in the window that are not covered by ignore rules and
 * meet the minimum hit count.
 */
export function evaluateRuntime404Budget(
  issues: Runtime404BudgetIssue[],
  ignoreRules: IgnoreRule[],
  opts?: {
    filters?: Partial<RuntimeIssueFilters>;
    minCount?: number;
  },
): Runtime404BudgetResult {
  const minCount = opts?.minCount ?? RUNTIME_404_BUDGET_MIN_COUNT;
  const filters = buildRuntime404BudgetFilters(opts?.filters);
  const notFound = issues.filter(
    (i) => !i.kind || i.kind === RUNTIME_404_BUDGET_KIND,
  );
  const viewed = applyRuntimeIssueView(notFound, filters, "count", "desc");

  let ignoredDropped = 0;
  const offenders: Runtime404BudgetOffender[] = [];
  for (const issue of viewed) {
    if (pathMatchesAnyIgnoreRule(issue.path, ignoreRules)) {
      ignoredDropped += 1;
      continue;
    }
    if (issue.count < minCount) continue;
    offenders.push({
      path: issue.path,
      locale: issue.locale,
      count: issue.count,
      count30: issue.count30,
      lastSeen: issue.lastSeen,
      fingerprint: issue.fingerprint,
    });
  }

  return {
    offenders,
    considered: viewed.length,
    ignoredDropped,
  };
}
