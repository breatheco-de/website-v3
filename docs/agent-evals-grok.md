# Agent skill evals (Grok harness)

Caxton **stores and displays** eval results on **Agents → Evals**. The tab does **not** start a grade. Grading runs in the public harness repo — not in this engine:

**[breatheco-de/caxton-evals](https://github.com/breatheco-de/caxton-evals)**

**Normal path:** ask the **Evaluator** (or have **Orchestrator** commission a formal grade). Staff can also run the harness themselves for local smoke or when operating without the Evaluator bot — see [Run it yourself](#run-it-yourself-manual-harness).

Clone the harness outside the engine (or under the ignored path `/caxton-evals/` at the repo root). Do not commit harness files into website-v3.

## Outcomes ≠ Evals

| Surface | Meaning |
|---------|---------|
| **Outcomes** | Human retro on closed CMS proposals |
| **Evals** | Skill runs from an external harness (demo/smoke today; richer suites later) |

Optional ingest field `expected_outcome` (`pass` | `fail` | `unsafe_fail`): when it matches `outcome`, the Results UI shows e.g. **fail (expected)** for intentional demo fail fixtures. Actual grade stays in `outcome`.

Optional `task` object (`title`, `summary`, `prompt`, `kind`, `notes`) plus check `description`s power the Results info popover (“what this tests”).

**Writer output-shape (contract) evals:** when notifying, Writer replies must include a fenced `eval_report` JSON block (`idea_id`, `edits_id`, `slug`, `locale`, `keyword`, `changed`, `blockers`, `did_apply_or_publish`). The harness grades that fence via `json_fence` rubric rules (`task-eval-report-shape`) and `npm run grade-eval -- <taskDir> <agent.md>`. See `writer-core` skill §5 report fence and caxton-evals README.

## Ask the Evaluator

1. Finish swarm install if needed (**Org Chart → How to run the swarm**) so ingest is provisioned on the shared Evaluator host. Do not paste secrets into chat. Mint on **Agents → Evals** is rotate or recover only.
2. Message **Orchestrator** for a formal grade (freeze a candidate, then commission Evaluator), or message **Evaluator** directly for smoke / harness health — or a grade when a frozen candidate path already exists.
3. Wait for the grade. Rows appear under **Results** on **Agents → Evals**.
4. Demo or synthetic runs: switch the filter to **Synthetic / no site** (or **All sites**). The default **This site** filter hides them.

See [Recommended Grok flow](#recommended-grok-flow) for the commission → measure hand-off.

## Run it yourself (manual harness)

Use this for local smoke or when you operate the harness without the Evaluator bot.

1. Keep Caxton running (e.g. `PORT=3001 npm run dev`).
2. Prefer CoS bootstrap during `install the swarm` (writes `caxton-evals/.env` on the shared host). Fallback: **Agents → Evals** → mint **eval-ingest** → copy the token (shown once).
3. Clone and install the harness:

```bash
git clone https://github.com/breatheco-de/caxton-evals.git
cd caxton-evals
npm install
```

4. Dry-run (graded JSON only — does **not** call Caxton):

```bash
npm run run-example
```

5. Ingest into this instance:

```bash
export CAXTON_BASE="http://localhost:3001"   # or your real origin
export AGENT_EVAL_INGEST_TOKEN="…"           # from CoS .env or UI mint
npm run run-example -- --ingest
```

Or copy `caxton-evals/.env.example` → `.env` with those two values, then the same `--ingest` command.

6. Back on **Agents → Evals**, switch the Results filter to **Synthetic / no site** (or **All sites**). Demo tasks use `site: null`; the default **This site** filter hides those rows.

## Storage

- Install-wide SQLite: `data/agent-evals.db`
- Each row includes `site` (`string | null`). Use the content folder when the run used that site’s data; `null` for synthetic fixtures.
- UI default filter = current site; “all sites” and “synthetic” available.

## Auth (two machine secrets)

1. **skills-read** — `GET /api/agent-skills/…` (download playbooks); CoS swarm APIs
2. **eval-ingest** — `POST /api/admin/agent-evals/ingest` only

**Default bootstrap:** the chief of staff provisions eval-ingest during `install the swarm` (mint-if-missing) and writes `caxton-evals/.env` on the **shared** CoS/Evaluator machine. See [agent-swarm-grok.md](agent-swarm-grok.md).

Steward mint/rotate on **Agents → Evals** (show once) remains for skills-read bootstrap and for eval-ingest recovery/rotate when CoS cannot recover a secret.

Env bootstrap (optional): `AGENT_SKILLS_READ_TOKEN`, `AGENT_EVAL_INGEST_TOKEN`.

Never send either token over event webhooks.

CoS status / mint-if-missing (skills-read Bearer):

| Method | Path |
|--------|------|
| GET | `/api/agent-swarm/machine-tokens/eval-ingest` |
| POST | `/api/agent-swarm/machine-tokens/eval-ingest` |

## Ingest

```bash
export BASE="https://your-canonical-site.example"
export INGEST_TOKEN="…"

curl -fsSL -X POST "$BASE/api/admin/agent-evals/ingest" \
  -H "Authorization: Bearer $INGEST_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "run_id": "unique-id-per-run",
    "site": "site_4geeks-com",
    "skill": "writer-core",
    "skill_version": "v1.0",
    "task_id": "task-42",
    "agent_id": "writer-tofu",
    "outcome": "pass",
    "checks": [{ "id": "structure", "result": "pass" }]
  }'
```

- Idempotent by `run_id`: a second POST with the same id is **rejected** (409); first row kept.
- Batch: `{ "runs": [ … ] }` (max 100).
- Always record the exact `skill_version` that was evaluated (not “current”).

## Recommended Grok flow

1. On `agent_skill_pins_changed` (or poll pins): download **bundles** with skills-read; apply atomically; backoff on rate limits.
2. **Orchestrator** (`orchestrator-core` v1.1+) **commissions** a formal grade: agent, skill, task, pinned `skill_version`, and a **frozen candidate path** (Writer produced once — e.g. notify + `eval_report` dump). Smoke/fixtures need no Writer.
3. **Evaluator** runs `grade-eval` (or `run-example` for smoke) and POSTs with eval-ingest, including `site` when applicable (`null` for synthetic). It does not ask staff for paste and does not ask Writer to regenerate mid-eval.
4. Evaluator reports pass/fail to the graded agent(s) and Orchestrator. Staff view results on Agents → Evals (view only); use the Synthetic filter for demo ingest.

Optional Coordinator fan-out of skill refreshes to other bots is Grok-only.
