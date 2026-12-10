import type { Express, Request, Response } from "express";
import { api } from "../rate-limit/api.js";
import { requireStaffSession } from "./_helpers";
import { agentEvalIngestBodySchema, type AgentEvalRun } from "@shared/agent-eval-schema";
import { ingestAgentEvalRun, listAgentEvalRuns } from "../agent-evals/store";
import { extractBearer, verifyMachineToken } from "../agent-machine-tokens";
import { getDefaultContentFolder } from "../site-config";

export function registerAgentEvalsRoutes(app: Express): void {
  api.post(app, "/api/admin/agent-evals/ingest", { rate: "staffWrite" }, async (req, res) => {
    const bearer = extractBearer(req);
    if (!verifyMachineToken("eval_ingest", bearer)) {
      res.status(401).json({ error: "Valid eval ingest token required" });
      return;
    }
    const parsed = agentEvalIngestBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid body", details: parsed.error.flatten() });
      return;
    }
    const runs: AgentEvalRun[] =
      "runs" in parsed.data ? parsed.data.runs : [parsed.data];

    const inserted: string[] = [];
    const duplicates: string[] = [];
    for (const run of runs) {
      const result = ingestAgentEvalRun(run);
      if (result.ok) inserted.push(run.run_id);
      else duplicates.push(run.run_id);
    }

    if (duplicates.length && !inserted.length) {
      res.status(409).json({
        error: "duplicate_run_id",
        run_ids: duplicates,
        message: "Each run_id may only be ingested once",
      });
      return;
    }

    res.status(inserted.length ? 201 : 200).json({
      ok: true,
      inserted,
      duplicates,
    });
  });

  api.get(app, "/api/admin/agent-evals", { rate: "staffWrite" }, async (req, res) => {
    const auth = await requireStaffSession(req, res);
    if (!auth.authorized) return;

    const siteFilterRaw = typeof req.query.site === "string" ? req.query.site : "current";
    let siteFilter: "all" | "synthetic" | string = siteFilterRaw;
    if (siteFilterRaw === "current") {
      siteFilter = getDefaultContentFolder() || "all";
    }

    const limit = Number(req.query.limit);
    const offset = Number(req.query.offset);
    const { rows, total } = listAgentEvalRuns({
      siteFilter,
      limit: Number.isFinite(limit) ? limit : 50,
      offset: Number.isFinite(offset) ? offset : 0,
    });
    res.json({ rows, total, siteFilter });
  });
}
