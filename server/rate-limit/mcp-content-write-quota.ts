/**
 * MCP content-write quota: author hour/day + site hour, multi-unit check/consume.
 * Error Log warn coalesced once per author+site per hour window.
 */

import { child } from "../logger.js";
import { bucketKey, windowRetryAfterSec } from "./keys.js";
import { getDefaultRateLimitStore } from "./memory-store.js";
import { effectiveLimits } from "./policies.js";
import type { RateLimitStore, RateWindowScope } from "./types.js";

const log = child({ module: "mcp-content-write-quota" });

const POLICY = "mcpContentWrite" as const;
/** Coalesce Error Log to the author hour window (same as primary burst window). */
const ERRLOG_WINDOW_MS = 60 * 60 * 1000;

export type McpContentWriteQuotaBlock = {
  ok: false;
  code: "rate_limited";
  policy: typeof POLICY;
  scope: RateWindowScope;
  retry_after_seconds: number;
  limit: number;
  window_ms: number;
};

export type McpContentWriteQuotaOk = { ok: true };

export type McpContentWriteQuotaResult = McpContentWriteQuotaOk | McpContentWriteQuotaBlock;

function authorSubject(author: string): string {
  const a = author.trim() || "mcp";
  return a.startsWith("user:") ? a : `user:${a}`;
}

function siteSubject(site: string): string {
  return `site:${site.trim()}`;
}

function subjectForWindow(
  scope: RateWindowScope,
  author: string,
  site: string,
): string {
  if (scope === "global") return "global";
  if (scope === "site") return siteSubject(site);
  return authorSubject(author);
}

function errLogKey(author: string, site: string, nowMs: number): string {
  const windowStart = Math.floor(nowMs / ERRLOG_WINDOW_MS) * ERRLOG_WINDOW_MS;
  return `${POLICY}:errlog:${authorSubject(author)}:${siteSubject(site)}:${windowStart}`;
}

function maybeWarnErrorLog(
  store: RateLimitStore,
  opts: {
    author: string;
    site: string;
    tool?: string;
    units: number;
    scope: RateWindowScope;
    retry_after_seconds: number;
    limit: number;
    window_ms: number;
  },
  nowMs: number,
): void {
  const key = errLogKey(opts.author, opts.site, nowMs);
  if (store.getCount(key) > 0) return;
  store.increment(key, ERRLOG_WINDOW_MS);
  log.warn(
    {
      author: opts.author,
      site: opts.site,
      tool: opts.tool,
      units: opts.units,
      scope: opts.scope,
      retry_after_seconds: opts.retry_after_seconds,
      limit: opts.limit,
      window_ms: opts.window_ms,
    },
    "MCP content write rate limited",
  );
}

export function checkMcpContentWriteQuota(
  opts: { author: string; site: string; units: number; tool?: string },
  store: RateLimitStore = getDefaultRateLimitStore(),
  nowMs = Date.now(),
): McpContentWriteQuotaResult {
  const units = Math.max(1, Math.floor(opts.units));
  const site = opts.site.trim();
  if (!site) {
    throw new Error("checkMcpContentWriteQuota requires site");
  }
  const windows = effectiveLimits(POLICY);

  for (const w of windows) {
    const subject = subjectForWindow(w.scope, opts.author, site);
    const key = bucketKey(POLICY, w.scope, subject, w.windowMs, nowMs);
    const count = store.getCount(key);
    if (count + units > w.effectiveLimit) {
      const block: McpContentWriteQuotaBlock = {
        ok: false,
        code: "rate_limited",
        policy: POLICY,
        scope: w.scope,
        retry_after_seconds: windowRetryAfterSec(w.windowMs, nowMs),
        limit: w.effectiveLimit,
        window_ms: w.windowMs,
      };
      maybeWarnErrorLog(
        store,
        {
          author: opts.author,
          site,
          tool: opts.tool,
          units,
          scope: block.scope,
          retry_after_seconds: block.retry_after_seconds,
          limit: block.limit,
          window_ms: block.window_ms,
        },
        nowMs,
      );
      return block;
    }
  }
  return { ok: true };
}

export function consumeMcpContentWriteQuota(
  opts: { author: string; site: string; units: number },
  store: RateLimitStore = getDefaultRateLimitStore(),
  nowMs = Date.now(),
): void {
  const units = Math.max(0, Math.floor(opts.units));
  if (units === 0) return;
  const site = opts.site.trim();
  if (!site) {
    throw new Error("consumeMcpContentWriteQuota requires site");
  }
  const windows = effectiveLimits(POLICY);
  for (const w of windows) {
    const subject = subjectForWindow(w.scope, opts.author, site);
    const key = bucketKey(POLICY, w.scope, subject, w.windowMs, nowMs);
    store.incrementBy(key, w.windowMs, units);
  }
}
