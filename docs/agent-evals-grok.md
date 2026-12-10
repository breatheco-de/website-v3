# Agent skill evals (Grok harness)

Caxton stores and displays eval results. Fixtures, grading, and the demo runner live in the public harness repo:

**[breatheco-de/caxton-evals](https://github.com/breatheco-de/caxton-evals)**

Clone that repo (outside this engine, or under the ignored path `/caxton-evals/` at the repo root). Do not commit harness files into website-v3.

## Outcomes ≠ Evals

| Surface | Meaning |
|---------|---------|
| **Outcomes** | Human retro on closed CMS proposals |
| **Evals** | Skill runs from an external harness (demo/smoke today; richer suites later) |

## Clone / run example

```bash
git clone https://github.com/breatheco-de/caxton-evals.git
cd caxton-evals
npm install
npm run run-example          # dry-run: prints graded JSON only
# export CAXTON_BASE=… AGENT_EVAL_INGEST_TOKEN=…
# npm run run-example -- --ingest
```

Demo tasks use `site: null`. After ingest, open **Agents → Evals** and switch the filter to **Synthetic / no site** (or **All sites**). The default **This site** filter hides those rows. See the harness README for layout and `skill_version` rules.

## Storage

- Install-wide SQLite: `data/agent-evals.db`
- Each row includes `site` (`string | null`). Use the content folder when the run used that site’s data; `null` for synthetic fixtures.
- UI default filter = current site; “all sites” and “synthetic” available.

## Auth (two machine secrets)

Steward mints on **Agents → Evals** (show once):

1. **skills-read** — `GET /api/agent-skills/…` (download playbooks)
2. **eval-ingest** — `POST /api/admin/agent-evals/ingest` only

Env bootstrap (optional): `AGENT_SKILLS_READ_TOKEN`, `AGENT_EVAL_INGEST_TOKEN`.

Never send either token over event webhooks.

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
2. Coordinator runs candidate bots against fixtures (synthetic today; site-scoped later).
3. Grader / reporter POSTs results with eval-ingest token, including `site` when applicable (`null` for synthetic).
4. Staff view results on Agents → Evals (view only); use the Synthetic filter for demo ingest.

Optional Coordinator fan-out of skill refreshes to other bots is Grok-only.
