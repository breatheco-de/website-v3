/**
 * Install-wide agent eval ledger (data/agent-evals.db).
 */
import fs from "fs";
import path from "path";
import Database from "better-sqlite3";
import { getProjectRoot } from "@shared/paths";
import type { AgentEvalRun } from "@shared/agent-eval-schema";

let db: Database.Database | null = null;

function dbPath(): string {
  return path.join(getProjectRoot(), "data", "agent-evals.db");
}

export function getAgentEvalsDb(): Database.Database {
  if (db) return db;
  const p = dbPath();
  fs.mkdirSync(path.dirname(p), { recursive: true });
  db = new Database(p);
  db.exec(`
    CREATE TABLE IF NOT EXISTS agent_eval_runs (
      run_id TEXT PRIMARY KEY NOT NULL,
      site TEXT,
      skill TEXT NOT NULL,
      skill_version TEXT NOT NULL,
      task_id TEXT NOT NULL,
      agent_id TEXT NOT NULL,
      outcome TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_agent_eval_site ON agent_eval_runs(site);
    CREATE INDEX IF NOT EXISTS idx_agent_eval_created ON agent_eval_runs(created_at DESC);
  `);
  return db;
}

export type IngestResult =
  | { ok: true; inserted: true }
  | { ok: false; code: "duplicate_run_id"; run_id: string };

export function ingestAgentEvalRun(run: AgentEvalRun): IngestResult {
  const d = getAgentEvalsDb();
  const existing = d.prepare(`SELECT run_id FROM agent_eval_runs WHERE run_id = ?`).get(run.run_id);
  if (existing) {
    return { ok: false, code: "duplicate_run_id", run_id: run.run_id };
  }
  const createdAt = new Date().toISOString();
  d.prepare(
    `INSERT INTO agent_eval_runs
      (run_id, site, skill, skill_version, task_id, agent_id, outcome, payload_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    run.run_id,
    run.site,
    run.skill,
    run.skill_version,
    run.task_id,
    run.agent_id,
    run.outcome,
    JSON.stringify(run),
    createdAt,
  );
  return { ok: true, inserted: true };
}

export interface ListAgentEvalsOpts {
  site?: string | null;
  /** "all" | "synthetic" | specific site id; default current */
  siteFilter?: "all" | "synthetic" | string;
  limit?: number;
  offset?: number;
}

export function listAgentEvalRuns(opts: ListAgentEvalsOpts = {}): {
  rows: Array<AgentEvalRun & { created_at: string }>;
  total: number;
} {
  const d = getAgentEvalsDb();
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 200);
  const offset = Math.max(opts.offset ?? 0, 0);

  let where = "";
  const params: unknown[] = [];
  const filter = opts.siteFilter ?? opts.site;
  if (filter === "synthetic") {
    where = "WHERE site IS NULL";
  } else if (filter && filter !== "all") {
    where = "WHERE site = ?";
    params.push(filter);
  }

  const total = (
    d.prepare(`SELECT COUNT(*) AS c FROM agent_eval_runs ${where}`).get(...params) as { c: number }
  ).c;

  const rows = d
    .prepare(
      `SELECT payload_json, created_at FROM agent_eval_runs ${where}
       ORDER BY created_at DESC LIMIT ? OFFSET ?`,
    )
    .all(...params, limit, offset) as Array<{ payload_json: string; created_at: string }>;

  return {
    total,
    rows: rows.map((r) => ({
      ...(JSON.parse(r.payload_json) as AgentEvalRun),
      created_at: r.created_at,
    })),
  };
}

/** Test helper */
export function _resetAgentEvalsDbForTests(): void {
  if (db) {
    db.close();
    db = null;
  }
}
