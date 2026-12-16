#!/usr/bin/env npx tsx
/**
 * Actionable 404 budget gate (scheduled + deploy).
 * Loads production GCS runtime-issues + ignore snapshots; fail closed on load errors.
 *
 * Env:
 *   GCS_BUCKET_NAME (or sites.yml bucket_name)
 *   GCS_CREDENTIALS_JSON or GCS_KEY_FILENAME
 *   RUNTIME_404_BUDGET_SITES — comma list (default site_4geeks-com,site_4geeks-florida)
 */

import { config as loadDotenv } from "dotenv";
loadDotenv({ quiet: true });

import {
  evaluateRuntime404Budget,
  parseRuntime404BudgetIgnoreRules,
  parseRuntime404BudgetIssues,
  RUNTIME_404_BUDGET_DEFAULT_SITES,
  RUNTIME_404_BUDGET_MIN_COUNT,
  RUNTIME_404_BUDGET_WINDOW_DAYS,
} from "../../shared/runtime-404-budget";
import {
  runtimeIssuesIgnoreReadKeys,
  runtimeIssuesStateReadKeys,
} from "../../shared/gcsKeys";
import { gcs } from "../../server/gcs";

function siteList(): string[] {
  const fromEnv = process.env.RUNTIME_404_BUDGET_SITES?.trim();
  if (fromEnv) {
    return fromEnv
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [...RUNTIME_404_BUDGET_DEFAULT_SITES];
}

async function loadJson(keys: string[], label: string): Promise<unknown> {
  const hit = await gcs.downloadFirstExisting(keys);
  if (!hit) {
    throw new Error(`Missing GCS object for ${label} (tried: ${keys.join(", ")})`);
  }
  try {
    return JSON.parse(hit.data.toString("utf8"));
  } catch (err) {
    throw new Error(
      `Unreadable JSON for ${label} at ${hit.key}: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}

async function checkSite(site: string): Promise<{
  site: string;
  offenders: Array<{ path: string; count: number; locale: string }>;
  considered: number;
  ignoredDropped: number;
}> {
  const stateRaw = await loadJson(runtimeIssuesStateReadKeys(site), `${site} runtime-issues-state`);
  const ignoreRaw = await loadJson(
    runtimeIssuesIgnoreReadKeys(site),
    `${site} runtime-issues-ignore`,
  );
  const issues = parseRuntime404BudgetIssues(stateRaw);
  const ignoreRules = parseRuntime404BudgetIgnoreRules(ignoreRaw);
  const result = evaluateRuntime404Budget(issues, ignoreRules);
  return {
    site,
    offenders: result.offenders.map((o) => ({
      path: o.path,
      count: o.count,
      locale: o.locale,
    })),
    considered: result.considered,
    ignoredDropped: result.ignoredDropped,
  };
}

async function main(): Promise<void> {
  gcs.initFromEnv();
  if (!gcs.available) {
    console.error(
      "GCS unavailable — set GCS_BUCKET_NAME (or sites.yml bucket_name) and GCS_CREDENTIALS_JSON / GCS_KEY_FILENAME",
    );
    process.exit(1);
  }

  const sites = siteList();
  console.log(
    `Runtime 404 budget: sites=${sites.join(",")} window=${RUNTIME_404_BUDGET_WINDOW_DAYS}d minCount=${RUNTIME_404_BUDGET_MIN_COUNT} pages_only=true`,
  );

  let failed = false;
  for (const site of sites) {
    try {
      const row = await checkSite(site);
      console.log(
        `[${site}] considered=${row.considered} ignored=${row.ignoredDropped} offenders=${row.offenders.length}`,
      );
      if (row.offenders.length) {
        failed = true;
        for (const o of row.offenders.slice(0, 50)) {
          console.error(`  FAIL ${site} ${o.path} count=${o.count} locale=${o.locale}`);
        }
        if (row.offenders.length > 50) {
          console.error(`  … ${row.offenders.length - 50} more`);
        }
      }
    } catch (err) {
      failed = true;
      console.error(
        `[${site}] load error (fail closed): ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  if (failed) {
    console.error(
      "Runtime 404 budget failed. Fix redirects/links or add Diagnostics ignore rules; deploy can use Ignore 404s only for emergencies.",
    );
    process.exit(1);
  }
  console.log("Runtime 404 budget OK");
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
