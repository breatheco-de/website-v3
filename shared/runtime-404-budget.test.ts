import { describe, expect, it } from "vitest";
import {
  evaluateRuntime404Budget,
  parseRuntime404BudgetIgnoreRules,
  parseRuntime404BudgetIssues,
  RUNTIME_404_BUDGET_MIN_COUNT,
} from "./runtime-404-budget";
import { hydrateIgnoreRule } from "./runtime-issues-ignore";

const NOW = Date.UTC(2026, 11, 16, 12, 0, 0);

function hourKey(daysAgo: number): string {
  const d = new Date(NOW);
  d.setUTCDate(d.getUTCDate() - daysAgo);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}T12`;
}

function issue(opts: {
  path: string;
  count: number;
  daysAgo?: number;
  kind?: string;
}): {
  path: string;
  locale: string;
  count: number;
  lastSeen: number;
  kind: string;
  fingerprint: string;
  byHour: Record<string, { total: number }>;
} {
  const daysAgo = opts.daysAgo ?? 1;
  const key = hourKey(daysAgo);
  return {
    path: opts.path,
    locale: "en",
    count: opts.count,
    lastSeen: NOW - daysAgo * 86_400_000,
    kind: opts.kind ?? "http.not_found",
    fingerprint: `fp:${opts.path}`,
    byHour: { [key]: { total: opts.count } },
  };
}

describe("parseRuntime404BudgetIssues / ignore", () => {
  it("fails closed on missing or invalid state", () => {
    expect(() => parseRuntime404BudgetIssues(null)).toThrow(/Invalid runtime-issues state/);
    expect(() => parseRuntime404BudgetIssues({})).toThrow(/Invalid runtime-issues state/);
    expect(() => parseRuntime404BudgetIgnoreRules(null)).toThrow(/Invalid runtime-issues ignore/);
    expect(() => parseRuntime404BudgetIgnoreRules({ version: 1 })).toThrow(
      /Invalid runtime-issues ignore/,
    );
  });

  it("parses a valid empty snapshot", () => {
    expect(
      parseRuntime404BudgetIssues({ version: 1, updatedAt: NOW, issues: {} }),
    ).toEqual([]);
    expect(
      parseRuntime404BudgetIgnoreRules({ version: 1, updatedAt: NOW, rules: [] }),
    ).toEqual([]);
  });
});

describe("evaluateRuntime404Budget", () => {
  it("passes when ignored paths would otherwise fail", () => {
    const ignore = [
      hydrateIgnoreRule({ kind: "exact", path: "/en/noisy-404" }, NOW),
    ];
    const result = evaluateRuntime404Budget(
      [issue({ path: "/en/noisy-404", count: 50 })],
      ignore,
      { filters: { now: NOW } },
    );
    expect(result.offenders).toEqual([]);
    expect(result.ignoredDropped).toBe(1);
  });

  it("fails when a page path is at or over the threshold", () => {
    const result = evaluateRuntime404Budget(
      [
        issue({ path: "/en/broken", count: RUNTIME_404_BUDGET_MIN_COUNT }),
        issue({ path: "/en/ok-low", count: RUNTIME_404_BUDGET_MIN_COUNT - 1 }),
      ],
      [],
      { filters: { now: NOW } },
    );
    expect(result.offenders.map((o) => o.path)).toEqual(["/en/broken"]);
    expect(result.offenders[0]?.count).toBe(RUNTIME_404_BUDGET_MIN_COUNT);
  });

  it("drops asset paths under pages_only", () => {
    const result = evaluateRuntime404Budget(
      [issue({ path: "/favicon.ico", count: 99 })],
      [],
      { filters: { now: NOW } },
    );
    expect(result.offenders).toEqual([]);
  });

  it("ignores hits outside the 7-day window", () => {
    const result = evaluateRuntime404Budget(
      [issue({ path: "/en/old", count: 99, daysAgo: 20 })],
      [],
      { filters: { now: NOW } },
    );
    expect(result.offenders).toEqual([]);
  });
});
