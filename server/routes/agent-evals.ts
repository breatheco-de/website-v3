import type { Express } from "express";
import { api } from "../rate-limit/api.js";
import { requireStaffSession } from "./_helpers";
import { agentEvalIngestBodySchema, type AgentEvalRun } from "@shared/agent-eval-schema";
import {
  ingestAgentEvalRun,
  listAgentEvalRuns,
  statsAgentEvalRuns,
  type EvalGradeSet,
  type EvalOutcomeFilter,
  type EvalSort,
} from "../agent-evals/store";
import { extractBearer, verifyMachineToken } from "../agent-machine-tokens";
import { getDefaultContentFolder } from "../site-config";

function parseOutcome(raw: unknown): EvalOutcomeFilter | undefined {
  if (raw === "pass" || raw === "fail" || raw === "unsafe_fail") return raw;
  return undefined;
}

function parseGradeSet(raw: unknown): EvalGradeSet | undefined {
  if (raw === "all" || raw === "real" || raw === "fixtures" || raw === "unexpected") return raw;
  return undefined;
}

function parseSort(raw: unknown): EvalSort | undefined {
  if (raw === "newest" || raw === "worst") return raw;
  return undefined;
}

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

    const outcomeRaw = typeof req.query.outcome === "string" ? req.query.outcome : undefined;
    const outcome = parseOutcome(outcomeRaw);
    if (outcomeRaw && !outcome) {
      res.status(400).json({ error: "outcome must be pass, fail, or unsafe_fail" });
      return;
    }

    const gradeSetRaw = typeof req.query.grade_set === "string" ? req.query.grade_set : undefined;
    const gradeSet = parseGradeSet(gradeSetRaw);
    if (gradeSetRaw && !gradeSet) {
      res.status(400).json({ error: "grade_set must be all, real, fixtures, or unexpected" });
      return;
    }

    const sortRaw = typeof req.query.sort === "string" ? req.query.sort : undefined;
    const sort = parseSort(sortRaw);
    if (sortRaw && !sort) {
      res.status(400).json({ error: "sort must be newest or worst" });
      return;
    }

    const q = typeof req.query.q === "string" ? req.query.q : undefined;
    const skill = typeof req.query.skill === "string" && req.query.skill ? req.query.skill : undefined;
    const agentId =
      typeof req.query.agent_id === "string" && req.query.agent_id
        ? req.query.agent_id
        : undefined;

    const limit = Number(req.query.limit);
    const offset = Number(req.query.offset);
    const listOpts = {
      siteFilter,
      limit: Number.isFinite(limit) ? limit : 50,
      offset: Number.isFinite(offset) ? offset : 0,
      q,
      outcome,
      gradeSet: gradeSet && gradeSet !== "all" ? gradeSet : undefined,
      skill,
      agentId,
      sort,
    };

    const { rows, total } = listAgentEvalRuns(listOpts);
    const stats = statsAgentEvalRuns({ siteFilter });
    res.json({ rows, total, siteFilter, stats });
  });
}
