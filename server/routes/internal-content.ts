/**
 * Loopback deploy hooks: push unpushed content before a release switch, and pause staff/agent
 * writes for the last seconds of a deploy. Called by scripts/deploy.sh on the VPS.
 */

import type { Express, Request, Response } from "express";
import { api } from "../rate-limit/api.js";
import { flushUnpushedContent } from "../content-flush";
import {
  DEFAULT_PAUSE_SECONDS,
  contentWritesInFlight,
  isContentWritePaused,
  pauseContentWrites,
  pauseRemainingSeconds,
  resumeContentWrites,
  waitForContentWritesInFlight,
} from "../content-write-pause";
import { child } from "../logger";
import { acceptsDeployHookToken } from "../deploy-hook-auth";
import { contentIndex, type ContentIndex } from "../content-index";
import { resolveEntryRefAcrossTypes } from "../entry-ref";
import {
  checkMcpContentWriteQuota,
  consumeMcpContentWriteQuota,
} from "../rate-limit/mcp-content-write-quota.js";

const log = child({ module: "routes/internal-content" });
const MAX_PAUSE_SECONDS = 600;

function isLoopback(req: Request): boolean {
  const addr = req.socket?.remoteAddress ?? "";
  const loop = addr === "127.0.0.1" || addr === "::1" || addr === "::ffff:127.0.0.1";
  const forwarded =
    !!req.headers["x-forwarded-for"] ||
    !!req.headers["x-real-ip"] ||
    !!req.headers["cf-connecting-ip"] ||
    !!req.headers.forwarded;
  return loop && !forwarded;
}

function bearer(req: Request): string {
  const header = typeof req.headers.authorization === "string" ? req.headers.authorization : "";
  return header.startsWith("Bearer ") ? header.slice(7).trim() : "";
}

/** Loopback + the dedicated deploy token or SESSION_SECRET fallback (deploy script). */
export function isDeployHookRequest(req: Request): boolean {
  return isLoopback(req) && acceptsDeployHookToken(bearer(req));
}

/** Loopback + a deploy/MCP token (read-only pause state). */
function isPauseReadRequest(req: Request): boolean {
  if (!isLoopback(req)) return false;
  const token = bearer(req);
  if (!token) return false;
  if (acceptsDeployHookToken(token)) return true;
  const mcp = process.env.MCP_SERVER_SECRET || process.env.MCP_API_KEY || "";
  return !!mcp && token === mcp;
}

let flushRunning = false;

export function registerInternalContentRoutes(app: Express): void {
  api.post(
    app,
    "/api/internal/content/flush",
    { rate: "exempt", reason: "loopback deploy hook" },
    async (req: Request, res: Response) => {
      if (!isDeployHookRequest(req)) {
        res.status(403).json({ ok: false, error: "loopback deploy hook only" });
        return;
      }
      if (flushRunning) {
        res.status(409).json({ ok: false, error: "A content flush is already running" });
        return;
      }
      flushRunning = true;
      const deploySha = typeof req.body?.deploy_sha === "string" ? req.body.deploy_sha.slice(0, 64) : null;
      const pause = req.body?.pause_writes === true;
      try {
        let stillWriting = 0;
        if (pause) {
          const seconds = Math.min(
            MAX_PAUSE_SECONDS,
            Number.isFinite(req.body?.pause_seconds) ? Math.max(1, Number(req.body.pause_seconds)) : DEFAULT_PAUSE_SECONDS,
          );
          pauseContentWrites(seconds);
          stillWriting = await waitForContentWritesInFlight();
        }
        const report = await flushUnpushedContent();
        log.info(
          { deploySha, pause, ok: report.ok, sites: report.sites.map((s) => ({ site: s.site, pushed: s.pushed, remaining: s.remaining.length })) },
          "[deploy] content flush",
        );
        res.json({
          ...report,
          paused: isContentWritePaused(),
          ...(stillWriting ? { writes_still_running: stillWriting } : {}),
        });
      } catch (err) {
        log.error({ err, deploySha }, "[deploy] content flush failed");
        res.status(500).json({ ok: false, error: err instanceof Error ? err.message : String(err), paused: isContentWritePaused() });
      } finally {
        flushRunning = false;
      }
    },
  );

  api.post(
    app,
    "/api/internal/content/resume-writes",
    { rate: "exempt", reason: "loopback deploy hook" },
    async (req: Request, res: Response) => {
      if (!isDeployHookRequest(req)) {
        res.status(403).json({ ok: false, error: "loopback deploy hook only" });
        return;
      }
      resumeContentWrites();
      res.json({ ok: true, paused: false });
    },
  );

  api.get(
    app,
    "/api/internal/content/resolve-entry",
    { rate: "exempt", reason: "loopback slug lookup for MCP tools (live content index)" },
    async (req: Request, res: Response) => {
      if (!isPauseReadRequest(req)) {
        res.status(403).json({ ok: false, error: "loopback only" });
        return;
      }
      const ci = ((res.locals.site as { contentIndex?: typeof contentIndex } | undefined)?.contentIndex ??
        contentIndex) as ContentIndex;
      const ref = typeof req.query.ref === "string" ? req.query.ref : "";
      const contentType = typeof req.query.contentType === "string" ? req.query.contentType.trim() : "";
      const locale = typeof req.query.locale === "string" ? req.query.locale : undefined;
      const localeExplicit = req.query.locale_explicit === "1" || req.query.locale_explicit === "true";
      res.json(resolveEntryRefAcrossTypes(ci, { contentType: contentType || null, ref, locale, localeExplicit }));
    },
  );

  api.get(
    app,
    "/api/internal/content/write-pause",
    { rate: "exempt", reason: "loopback pause state for MCP file writers" },
    async (req: Request, res: Response) => {
      if (!isPauseReadRequest(req)) {
        res.status(403).json({ ok: false, error: "loopback only" });
        return;
      }
      res.json({
        paused: isContentWritePaused(),
        retry_after_seconds: pauseRemainingSeconds(),
        in_flight: contentWritesInFlight(),
      });
    },
  );

  api.post(
    app,
    "/api/internal/mcp/content-write-quota",
    { rate: "exempt", reason: "loopback MCP content-write quota check/consume" },
    async (req: Request, res: Response) => {
      if (!isPauseReadRequest(req)) {
        res.status(403).json({ ok: false, error: "loopback only" });
        return;
      }
      const action = req.body?.action === "consume" ? "consume" : req.body?.action === "check" ? "check" : null;
      if (!action) {
        res.status(400).json({ ok: false, error: "action must be check or consume" });
        return;
      }
      const unitsRaw = Number(req.body?.units);
      const units = Number.isFinite(unitsRaw) ? Math.max(0, Math.floor(unitsRaw)) : 0;
      const site =
        (typeof req.body?.site === "string" && req.body.site.trim()) ||
        (typeof req.headers["x-mcp-site"] === "string" && req.headers["x-mcp-site"].trim()) ||
        "";
      if (!site) {
        res.status(400).json({ ok: false, error: "site is required" });
        return;
      }
      const authorHeader = req.headers["x-mcp-author"];
      const author =
        typeof authorHeader === "string" && authorHeader.trim() ? authorHeader.trim() : "mcp";
      const tool = typeof req.body?.tool === "string" ? req.body.tool.trim() : undefined;

      if (action === "check") {
        const checkUnits = Math.max(1, units || 1);
        const result = checkMcpContentWriteQuota({ author, site, units: checkUnits, tool });
        if (!result.ok) {
          res.json(result);
          return;
        }
        res.json({ ok: true });
        return;
      }

      consumeMcpContentWriteQuota({ author, site, units: Math.max(0, units) });
      res.json({ ok: true });
    },
  );
}
