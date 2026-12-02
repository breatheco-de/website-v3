/**
 * MCP client for main-server content-write quota (check / consume).
 * Fail-open on network errors (match write-pause).
 */

import { getTokenUsername } from "./oauth.js";
import { getActiveMcpToken } from "./auth.js";
import { fail, type McpTextResult } from "./respond.js";

const MAIN_SERVER_PORT = process.env.PORT || "5000";
const MCP_SERVER_SECRET = process.env.MCP_SERVER_SECRET || process.env.MCP_API_KEY || "";

type QuotaBlockBody = {
  ok?: boolean;
  code?: string;
  retry_after_seconds?: number;
  scope?: string;
  limit?: number;
  window_ms?: number;
  policy?: string;
};

function authorName(): string {
  const token = getActiveMcpToken();
  const username = token ? getTokenUsername(token) : undefined;
  return username?.trim() || "mcp";
}

async function postQuota(
  body: Record<string, unknown>,
  site: string,
): Promise<{ ok: true; data: QuotaBlockBody } | { ok: false; failOpen: true } | { ok: false; block: QuotaBlockBody }> {
  try {
    const res = await fetch(`http://127.0.0.1:${MAIN_SERVER_PORT}/api/internal/mcp/content-write-quota`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(MCP_SERVER_SECRET ? { Authorization: `Bearer ${MCP_SERVER_SECRET}` } : {}),
        "x-mcp-author": authorName(),
        "x-mcp-site": site,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return { ok: false, failOpen: true };
    const data = (await res.json()) as QuotaBlockBody;
    if (data.ok === false || data.code === "rate_limited") {
      return { ok: false, block: data };
    }
    return { ok: true, data };
  } catch {
    return { ok: false, failOpen: true };
  }
}

/** null = allowed (or fail-open); McpTextResult = blocked. */
export async function checkContentWriteQuota(opts: {
  tool: string;
  site: string;
  units: number;
}): Promise<McpTextResult | null> {
  const result = await postQuota(
    {
      action: "check",
      units: Math.max(1, opts.units),
      site: opts.site,
      tool: opts.tool,
    },
    opts.site,
  );
  if ("failOpen" in result && result.failOpen) return null;
  if (result.ok) return null;
  const block = result.block;
  const retry = typeof block.retry_after_seconds === "number" ? block.retry_after_seconds : 60;
  return fail(
    `Content-write quota exceeded. Nothing was written; retry after retry_after_seconds (${retry}s).`,
    {
      code: "rate_limited",
      policy: block.policy ?? "mcpContentWrite",
      scope: block.scope,
      retry_after_seconds: retry,
      limit: block.limit,
      window_ms: block.window_ms,
      tool: opts.tool,
      warnings: [],
      next_actions: [],
    },
  );
}

/** Fire-and-forget consume; ignore failures (fail-open). */
export async function consumeContentWriteQuota(opts: {
  site: string;
  units: number;
}): Promise<void> {
  if (opts.units <= 0) return;
  await postQuota(
    {
      action: "consume",
      units: opts.units,
      site: opts.site,
    },
    opts.site,
  );
}
