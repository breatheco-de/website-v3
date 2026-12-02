/**
 * Units for MCP content-write quota: pre-check size vs post-success charge.
 */

import { MCP_CONTENT_WRITE_PROPOSAL_ACTIONS } from "../../shared/agent-identity.js";

const MAX_ATTR_SLUGS = 50;
const MAX_DB_ROWS = 40;

function asArray(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}

/** Whether this tool call should enter the content-write quota path at all. */
export function shouldChargeContentWriteQuota(
  tool: string,
  args?: Record<string, unknown>,
): boolean {
  if (tool === "propose_change") {
    const kind = typeof args?.kind === "string" ? args.kind.trim() : "";
    if (kind === "idea" || kind === "notes") return false;
    const entries = asArray(args?.entries);
    if (entries.length > 0) return true;
    if (args?.promote_on_apply === true) return true;
    // Default propose_change without kind/entries is notes-like — skip.
    if (!kind && entries.length === 0) return false;
    return true;
  }
  if (tool === "update_proposal") {
    const action = typeof args?.action === "string" ? args.action.trim() : "";
    if (!MCP_CONTENT_WRITE_PROPOSAL_ACTIONS.has(action)) return false;
    if (action === "apply" && args?.dry_run === true) return false;
    return true;
  }
  return true;
}

/** Requested weight before the handler runs (may refuse bulk that cannot fit). */
export function unitsForContentWritePreCheck(
  tool: string,
  args?: Record<string, unknown>,
): number {
  if (tool === "update_entry_attributes") {
    const slugs = asArray(args?.slugs);
    return Math.max(1, Math.min(slugs.length || 1, MAX_ATTR_SLUGS));
  }
  if (tool === "add_database_items") {
    const items = asArray(args?.items);
    return Math.max(1, Math.min(items.length || 1, MAX_DB_ROWS));
  }
  if (tool === "update_database_items") {
    const updates = asArray(args?.updates);
    return Math.max(1, Math.min(updates.length || 1, MAX_DB_ROWS));
  }
  return 1;
}

/**
 * Units to consume after a billable result. Prefer succeeded row/slug counts;
 * else fall back to pre-check units.
 */
export function unitsForContentWriteConsume(
  tool: string,
  _args: Record<string, unknown> | undefined,
  payload: Record<string, unknown>,
  preCheckUnits: number,
): number {
  if (tool === "update_entry_attributes") {
    const results = asArray(payload.results);
    if (results.length > 0) {
      const ok = results.filter((r) => r && typeof r === "object" && (r as { ok?: boolean }).ok === true);
      return Math.max(0, ok.length);
    }
  }

  if (tool === "add_database_items" || tool === "update_database_items") {
    const wrote = payload.wrote_count;
    if (typeof wrote === "number" && Number.isFinite(wrote)) {
      return Math.max(0, Math.floor(wrote));
    }
    const results = asArray(payload.results);
    if (results.length > 0) {
      const ok = results.filter((r) => {
        if (!r || typeof r !== "object") return false;
        const row = r as Record<string, unknown>;
        if (row.ok === false || row.success === false) return false;
        if (row.status === "failed" || row.status === "aborted") return false;
        return row.ok === true || row.success === true || !row.error;
      });
      return Math.max(0, ok.length);
    }
  }

  return preCheckUnits;
}

/** Parse MCP tool text JSON. */
export function parseMcpToolPayload(result: unknown): Record<string, unknown> | null {
  if (!result || typeof result !== "object") return null;
  const content = (result as { content?: unknown }).content;
  if (!Array.isArray(content) || !content[0] || typeof content[0] !== "object") return null;
  const text = (content[0] as { text?: unknown }).text;
  if (typeof text !== "string") return null;
  try {
    const parsed = JSON.parse(text) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

/**
 * Whether the result should burn quota, and how many units.
 * Full success, or partial bulk attribute updates with some ok rows.
 */
export function consumeUnitsFromToolResult(
  tool: string,
  args: Record<string, unknown> | undefined,
  result: unknown,
  preCheckUnits: number,
): number | null {
  const payload = parseMcpToolPayload(result);
  if (!payload) return null;

  if (payload.success === true) {
    const n = unitsForContentWriteConsume(tool, args, payload, preCheckUnits);
    return n > 0 ? n : null;
  }

  // Partial bulk entry attrs: action_required with some r.ok
  if (
    tool === "update_entry_attributes" &&
    payload.action_required === "review_bulk_entry_attr_results"
  ) {
    const n = unitsForContentWriteConsume(tool, args, payload, preCheckUnits);
    return n > 0 ? n : null;
  }

  return null;
}
