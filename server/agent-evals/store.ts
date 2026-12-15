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

function tableHasColumn(d: Database.Database, table: string, column: string): boolean {
  const cols = d.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  return cols.some((c) => c.name === column);
}

function ensureSchema(d: Database.Database): void {
  d.exec(`
    CREATE TABLE IF NOT EXISTS agent_eval_runs (
      run_id TEXT PRIMARY KEY NOT NULL,
      site TEXT,
      skill TEXT NOT NULL,
      skill_version TEXT NOT NULL,
      task_id TEXT NOT NULL,
      agent_id TEXT NOT NULL,
      outcome TEXT NOT NULL,
      expected_outcome TEXT,
      payload_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_agent_eval_site ON agent_eval_runs(site);
    CREATE INDEX IF NOT EXISTS idx_agent_eval_created ON agent_eval_runs(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_agent_eval_skill ON agent_eval_runs(skill);
    CREATE INDEX IF NOT EXISTS idx_agent_eval_agent ON agent_eval_runs(agent_id);
    CREATE INDEX IF NOT EXISTS idx_agent_eval_outcome ON agent_eval_runs(outcome);
  `);

  if (!tableHasColumn(d, "agent_eval_runs", "expected_outcome")) {
    d.exec(`ALTER TABLE agent_eval_runs ADD COLUMN expected_outcome TEXT`);
  }

  // One-time backfill from payload JSON for rows ingested before the column existed.
  d.prepare(
    `UPDATE agent_eval_runs
     SET expected_outcome = json_extract(payload_json, '$.expected_outcome')
     WHERE expected_outcome IS NULL
       AND json_extract(payload_json, '$.expected_outcome') IS NOT NULL`,
  ).run();
}

export function getAgentEvalsDb(): Database.Database {
  if (db) return db;
  const p = dbPath();
  fs.mkdirSync(path.dirname(p), { recursive: true });
  db = new Database(p);
  ensureSchema(db);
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
      (run_id, site, skill, skill_version, task_id, agent_id, outcome, expected_outcome, payload_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    run.run_id,
    run.site,
    run.skill,
    run.skill_version,
    run.task_id,
    run.agent_id,
    run.outcome,
    run.expected_outcome ?? null,
    JSON.stringify(run),
    createdAt,
  );
  return { ok: true, inserted: true };
}

export type EvalGradeSet = "all" | "real" | "fixtures" | "unexpected";
export type EvalOutcomeFilter = "pass" | "fail" | "unsafe_fail";
export type EvalSort = "newest" | "worst";

export interface ListAgentEvalsOpts {
  site?: string | null;
  /** "all" | "synthetic" | specific site id; default current */
  siteFilter?: "all" | "synthetic" | string;
  limit?: number;
  offset?: number;
  q?: string;
  outcome?: EvalOutcomeFilter;
  gradeSet?: EvalGradeSet;
  skill?: string;
  agentId?: string;
  sort?: EvalSort;
}

export interface AgentEvalStats {
  ledger_total: number;
  filter_total: number;
  real_pass: number;
  real_fail: number;
  real_unsafe_fail: number;
  /** null when there are no real grades in the site/scope filters (ignoring list search). */
  pass_rate: number | null;
  fixtures: number;
  unexpected: number;
  last_created_at: string | null;
  runs_last_hour: number;
  skills: string[];
  agents: string[];
}

type WhereBuilt = { sql: string; params: unknown[] };

function siteWhere(siteFilter: string | undefined | null): WhereBuilt {
  if (siteFilter === "synthetic") {
    return { sql: "site IS NULL", params: [] };
  }
  if (siteFilter && siteFilter !== "all") {
    return { sql: "site = ?", params: [siteFilter] };
  }
  return { sql: "1=1", params: [] };
}

function gradeSetSql(gradeSet: EvalGradeSet | undefined): string {
  if (gradeSet === "real") return "expected_outcome IS NULL";
  if (gradeSet === "fixtures") return "expected_outcome IS NOT NULL";
  if (gradeSet === "unexpected") {
    return "expected_outcome IS NOT NULL AND outcome != expected_outcome";
  }
  return "1=1";
}

/** Shared list/stats scope: site + outcome + gradeSet + skill + agent. Search is list-only. */
function buildScopeWhere(opts: {
  siteFilter?: string | null;
  outcome?: EvalOutcomeFilter;
  gradeSet?: EvalGradeSet;
  skill?: string;
  agentId?: string;
}): WhereBuilt {
  const parts: string[] = [];
  const params: unknown[] = [];

  const site = siteWhere(opts.siteFilter);
  parts.push(site.sql);
  params.push(...site.params);

  if (opts.outcome) {
    parts.push("outcome = ?");
    params.push(opts.outcome);
  }

  parts.push(gradeSetSql(opts.gradeSet ?? "all"));

  if (opts.skill) {
    parts.push("skill = ?");
    params.push(opts.skill);
  }
  if (opts.agentId) {
    parts.push("agent_id = ?");
    params.push(opts.agentId);
  }

  return { sql: parts.join(" AND "), params };
}

function escapeLike(raw: string): string {
  return raw.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
}

function buildSearchWhereEscaped(q: string | undefined): WhereBuilt {
  const trimmed = q?.trim();
  if (!trimmed) return { sql: "1=1", params: [] };
  const like = `%${escapeLike(trimmed)}%`;
  return {
    sql: `(
      run_id LIKE ? ESCAPE '\\'
      OR task_id LIKE ? ESCAPE '\\'
      OR skill LIKE ? ESCAPE '\\'
      OR agent_id LIKE ? ESCAPE '\\'
      OR IFNULL(json_extract(payload_json, '$.task.title'), '') LIKE ? ESCAPE '\\'
    )`,
    params: [like, like, like, like, like],
  };
}

function orderBySql(sort: EvalSort | undefined): string {
  if (sort === "worst") {
    return `ORDER BY
      CASE outcome
        WHEN 'unsafe_fail' THEN 0
        WHEN 'fail' THEN 1
        ELSE 2
      END ASC,
      created_at DESC`;
  }
  return "ORDER BY created_at DESC";
}

export function listAgentEvalRuns(opts: ListAgentEvalsOpts = {}): {
  rows: Array<AgentEvalRun & { created_at: string }>;
  total: number;
} {
  const d = getAgentEvalsDb();
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 200);
  const offset = Math.max(opts.offset ?? 0, 0);

  const scope = buildScopeWhere({
    siteFilter: opts.siteFilter ?? opts.site,
    outcome: opts.outcome,
    gradeSet: opts.gradeSet,
    skill: opts.skill,
    agentId: opts.agentId,
  });
  const search = buildSearchWhereEscaped(opts.q);
  const where = `WHERE (${scope.sql}) AND (${search.sql})`;
  const params = [...scope.params, ...search.params];

  const total = (
    d.prepare(`SELECT COUNT(*) AS c FROM agent_eval_runs ${where}`).get(...params) as { c: number }
  ).c;

  const rows = d
    .prepare(
      `SELECT payload_json, created_at FROM agent_eval_runs ${where}
       ${orderBySql(opts.sort)}
       LIMIT ? OFFSET ?`,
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

/** Site-scoped live KPIs (ignores list search / outcome / grade chips so the strip stays stable). */
export function statsAgentEvalRuns(opts: {
  siteFilter?: "all" | "synthetic" | string;
} = {}): AgentEvalStats {
  const d = getAgentEvalsDb();

  const ledger_total = (
    d.prepare(`SELECT COUNT(*) AS c FROM agent_eval_runs`).get() as { c: number }
  ).c;

  // Facets + last-run / hour counts use site scope only (not outcome/grade/skill/agent list filters),
  // so dropdowns stay useful. KPI counts use the same site scope as the strip; list filters for
  // outcome/grade/skill/agent narrow the table but KPIs stay site-scoped for harness health.
  const siteOnly = buildScopeWhere({ siteFilter: opts.siteFilter });

  const filter_total = (
    d
      .prepare(`SELECT COUNT(*) AS c FROM agent_eval_runs WHERE ${siteOnly.sql}`)
      .get(...siteOnly.params) as { c: number }
  ).c;

  const outcomeRow = d
    .prepare(
      `SELECT
        SUM(CASE WHEN expected_outcome IS NULL AND outcome = 'pass' THEN 1 ELSE 0 END) AS real_pass,
        SUM(CASE WHEN expected_outcome IS NULL AND outcome = 'fail' THEN 1 ELSE 0 END) AS real_fail,
        SUM(CASE WHEN expected_outcome IS NULL AND outcome = 'unsafe_fail' THEN 1 ELSE 0 END) AS real_unsafe_fail,
        SUM(CASE WHEN expected_outcome IS NOT NULL THEN 1 ELSE 0 END) AS fixtures,
        SUM(CASE WHEN expected_outcome IS NOT NULL AND outcome != expected_outcome THEN 1 ELSE 0 END) AS unexpected
       FROM agent_eval_runs
       WHERE ${siteOnly.sql}`,
    )
    .get(...siteOnly.params) as {
    real_pass: number | null;
    real_fail: number | null;
    real_unsafe_fail: number | null;
    fixtures: number | null;
    unexpected: number | null;
  };

  const real_pass = Number(outcomeRow.real_pass ?? 0);
  const real_fail = Number(outcomeRow.real_fail ?? 0);
  const real_unsafe_fail = Number(outcomeRow.real_unsafe_fail ?? 0);
  const realTotal = real_pass + real_fail + real_unsafe_fail;
  const pass_rate = realTotal === 0 ? null : real_pass / realTotal;

  const lastRow = d
    .prepare(
      `SELECT MAX(created_at) AS last_created_at FROM agent_eval_runs WHERE ${siteOnly.sql}`,
    )
    .get(...siteOnly.params) as { last_created_at: string | null };

  const hourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const runs_last_hour = (
    d
      .prepare(
        `SELECT COUNT(*) AS c FROM agent_eval_runs WHERE ${siteOnly.sql} AND created_at >= ?`,
      )
      .get(...siteOnly.params, hourAgo) as { c: number }
  ).c;

  const skills = (
    d
      .prepare(
        `SELECT DISTINCT skill FROM agent_eval_runs WHERE ${siteOnly.sql} ORDER BY skill ASC`,
      )
      .all(...siteOnly.params) as Array<{ skill: string }>
  ).map((r) => r.skill);

  const agents = (
    d
      .prepare(
        `SELECT DISTINCT agent_id FROM agent_eval_runs WHERE ${siteOnly.sql} ORDER BY agent_id ASC`,
      )
      .all(...siteOnly.params) as Array<{ agent_id: string }>
  ).map((r) => r.agent_id);

  return {
    ledger_total,
    filter_total,
    real_pass,
    real_fail,
    real_unsafe_fail,
    pass_rate,
    fixtures: Number(outcomeRow.fixtures ?? 0),
    unexpected: Number(outcomeRow.unexpected ?? 0),
    last_created_at: lastRow.last_created_at ?? null,
    runs_last_hour,
    skills,
    agents,
  };
}

/** Test helper */
export function _resetAgentEvalsDbForTests(): void {
  if (db) {
    db.close();
    db = null;
  }
}
