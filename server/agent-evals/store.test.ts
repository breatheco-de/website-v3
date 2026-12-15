import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { setProjectRootForTests } from "@shared/paths";
import type { AgentEvalRun } from "@shared/agent-eval-schema";
import {
  _resetAgentEvalsDbForTests,
  ingestAgentEvalRun,
  listAgentEvalRuns,
  statsAgentEvalRuns,
} from "./store";

function baseRun(overrides: Partial<AgentEvalRun> & Pick<AgentEvalRun, "run_id">): AgentEvalRun {
  return {
    site: "site_test",
    skill: "writer-core",
    skill_version: "v1.0",
    task_id: "task-a",
    agent_id: "writer",
    outcome: "pass",
    checks: [],
    ...overrides,
  };
}

describe("agent-evals store", () => {
  let root: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "agent-evals-"));
    setProjectRootForTests(root);
    _resetAgentEvalsDbForTests();
  });

  afterEach(() => {
    _resetAgentEvalsDbForTests();
    setProjectRootForTests(null);
    fs.rmSync(root, { recursive: true, force: true });
  });

  it("writes expected_outcome on ingest and rejects duplicate run_id", () => {
    const first = ingestAgentEvalRun(
      baseRun({
        run_id: "r1",
        outcome: "fail",
        expected_outcome: "fail",
      }),
    );
    expect(first).toEqual({ ok: true, inserted: true });

    const dup = ingestAgentEvalRun(baseRun({ run_id: "r1", outcome: "pass" }));
    expect(dup).toEqual({ ok: false, code: "duplicate_run_id", run_id: "r1" });

    const { rows } = listAgentEvalRuns({ siteFilter: "all" });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.expected_outcome).toBe("fail");
  });

  it("stats separate real grades, fixtures, and unexpected mismatches", () => {
    ingestAgentEvalRun(baseRun({ run_id: "real-pass", outcome: "pass" }));
    ingestAgentEvalRun(baseRun({ run_id: "real-fail", outcome: "fail", task_id: "t2" }));
    ingestAgentEvalRun(
      baseRun({ run_id: "real-unsafe", outcome: "unsafe_fail", task_id: "t3" }),
    );
    ingestAgentEvalRun(
      baseRun({
        run_id: "fix-ok",
        outcome: "fail",
        expected_outcome: "fail",
        task_id: "t4",
      }),
    );
    ingestAgentEvalRun(
      baseRun({
        run_id: "fix-miss",
        outcome: "fail",
        expected_outcome: "pass",
        task_id: "t5",
      }),
    );
    ingestAgentEvalRun(
      baseRun({
        run_id: "synth",
        site: null,
        outcome: "pass",
        task_id: "t6",
      }),
    );

    const siteStats = statsAgentEvalRuns({ siteFilter: "site_test" });
    expect(siteStats.ledger_total).toBe(6);
    expect(siteStats.filter_total).toBe(5);
    expect(siteStats.real_pass).toBe(1);
    expect(siteStats.real_fail).toBe(1);
    expect(siteStats.real_unsafe_fail).toBe(1);
    expect(siteStats.pass_rate).toBeCloseTo(1 / 3);
    expect(siteStats.fixtures).toBe(2);
    expect(siteStats.unexpected).toBe(1);
    expect(siteStats.last_created_at).toBeTruthy();
    expect(siteStats.skills).toEqual(["writer-core"]);
    expect(siteStats.agents).toEqual(["writer"]);

    const allStats = statsAgentEvalRuns({ siteFilter: "all" });
    expect(allStats.filter_total).toBe(6);
    expect(allStats.real_pass).toBe(2);

    const synth = statsAgentEvalRuns({ siteFilter: "synthetic" });
    expect(synth.filter_total).toBe(1);
    expect(synth.real_pass).toBe(1);
    expect(synth.fixtures).toBe(0);
  });

  it("lists with grade_set, outcome, search, and worst sort", () => {
    ingestAgentEvalRun(baseRun({ run_id: "a-pass", outcome: "pass", task_id: "alpha" }));
    ingestAgentEvalRun(
      baseRun({
        run_id: "b-fail",
        outcome: "fail",
        task_id: "beta",
        skill: "evaluator-core",
        agent_id: "evaluator",
      }),
    );
    ingestAgentEvalRun(
      baseRun({
        run_id: "c-unsafe",
        outcome: "unsafe_fail",
        task_id: "gamma",
        task: { title: "Safety check" },
      }),
    );
    ingestAgentEvalRun(
      baseRun({
        run_id: "d-fix",
        outcome: "pass",
        expected_outcome: "fail",
        task_id: "delta",
      }),
    );

    expect(listAgentEvalRuns({ siteFilter: "site_test", gradeSet: "real" }).total).toBe(3);
    expect(listAgentEvalRuns({ siteFilter: "site_test", gradeSet: "fixtures" }).total).toBe(1);
    expect(listAgentEvalRuns({ siteFilter: "site_test", gradeSet: "unexpected" }).total).toBe(1);
    expect(listAgentEvalRuns({ siteFilter: "site_test", outcome: "fail" }).total).toBe(1);
    expect(listAgentEvalRuns({ siteFilter: "site_test", skill: "evaluator-core" }).total).toBe(1);
    expect(listAgentEvalRuns({ siteFilter: "site_test", agentId: "evaluator" }).total).toBe(1);

    const byTitle = listAgentEvalRuns({ siteFilter: "site_test", q: "Safety" });
    expect(byTitle.total).toBe(1);
    expect(byTitle.rows[0]?.run_id).toBe("c-unsafe");

    const worst = listAgentEvalRuns({ siteFilter: "site_test", sort: "worst", gradeSet: "real" });
    expect(worst.rows.map((r) => r.outcome)).toEqual(["unsafe_fail", "fail", "pass"]);
  });

  it("backfills expected_outcome from payload_json for legacy rows", async () => {
    _resetAgentEvalsDbForTests();
    const Database = (await import("better-sqlite3")).default;
    const dbFile = path.join(root, "data", "agent-evals.db");
    fs.mkdirSync(path.dirname(dbFile), { recursive: true });
    const raw = new Database(dbFile);
    raw.exec(`
      CREATE TABLE agent_eval_runs (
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
    `);
    const payload = baseRun({
      run_id: "legacy",
      outcome: "fail",
      expected_outcome: "fail",
    });
    raw
      .prepare(
        `INSERT INTO agent_eval_runs
          (run_id, site, skill, skill_version, task_id, agent_id, outcome, payload_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        payload.run_id,
        payload.site,
        payload.skill,
        payload.skill_version,
        payload.task_id,
        payload.agent_id,
        payload.outcome,
        JSON.stringify(payload),
        new Date().toISOString(),
      );
    raw.close();

    // Re-open through store so ensureSchema adds column + backfill.
    const stats = statsAgentEvalRuns({ siteFilter: "all" });
    expect(stats.fixtures).toBe(1);
    expect(stats.unexpected).toBe(0);
    expect(stats.real_pass + stats.real_fail + stats.real_unsafe_fail).toBe(0);
  });
});
