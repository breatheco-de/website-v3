# Grok agent swarm setup (Caxton)

Official written guide for configuring the **Grok** agent swarm against Caxton. The interactive walkthrough is **Agents → Org Chart → How to run the swarm**. This file is the durable docs source of truth.

Job-by-job staff flows (what specialists can change on the site): [staff/what-the-agent-swarm-can-do.md](staff/what-the-agent-swarm-can-do.md).

## Roles (do not mix)

| Role | What it is |
|------|------------|
| **Chief of staff (CoS)** | First Grok bot. Bootstrap only: ensure one bot per catalog instance, install/refresh skills, register `swarm-*` wake-up hooks, provision **eval-ingest** for the Evaluator on the shared host. **Not** the Orchestrator. |
| **Orchestrator** | Catalog instance that coordinates Ideator / Writer / Reviewer after skills are in place. |
| **Specialists** | Writer, Ideator, Reviewer, Auditor, Webmaster, Evaluator — each has its own pins and lane work. |

MCP roles (`/mcp/role/…`) are separate from this bootstrap. Skill install is not MCP auth.

## Staff bootstrap (summary)

1. Sign in as steward. Open **Agents → Org Chart → How to run the swarm**.
2. Mint a **skills-read** token into the standing orders (shown once) and paste those orders into the **chief of staff** bot — not the Orchestrator. Rotating skills-read without pasting the new secret breaks the chief (and anything that still used the old token).
3. Paste `install the swarm` into the same chief bot. It runs one idempotent loop: map catalog instances → ensure a Grok bot per `instance.id` → download ready skill bundles → register `swarm-*` hooks → provision eval-ingest for the Evaluator (see below).
4. When **Skill updates** is on, the chief is listening for `agent_skill_pins_changed`. After shipping new skill versions with the engine, use **Broadcast skills** (or the steward notify API) so bots re-pull.

Already have a swarm? Re-pasting orders or `install the swarm` reuses bots, fills gaps, and refreshes skills/hooks — it does not wipe specialist work or duplicate bots.

## Two machine secrets

| Token | Purpose | Who usually holds it |
|-------|---------|----------------------|
| **skills-read** | Download skill catalogs/bundles; CoS swarm webhook APIs; CoS eval-ingest mint-if-missing | Chief of staff (standing orders) |
| **eval-ingest** | `POST /api/admin/agent-evals/ingest` only | Evaluator harness (`caxton-evals/.env`) |

Staff can mint/rotate both on **Agents → Evals**. Env bootstrap (optional): `AGENT_SKILLS_READ_TOKEN`, `AGENT_EVAL_INGEST_TOKEN`.

**Never** put either token in webhook payloads or event bodies.

## Eval-ingest via the chief of staff

CoS and Evaluator share the **same computer** in the default setup.

During `install the swarm` / refresh, after hooks are registered, the chief:

1. `GET /api/agent-swarm/machine-tokens/eval-ingest` — status only (`configured`, `envOverride`, …). **Never** the raw token.
2. `POST /api/agent-swarm/machine-tokens/eval-ingest` — **mint-if-missing** (same skills-read Bearer):
   - `minted: true` → token shown once. CoS writes `caxton-evals/.env` on the shared host:

     ```bash
     CAXTON_BASE=https://your-canonical-site.example
     AGENT_EVAL_INGEST_TOKEN=…
     ```

   - `minted: false` + already configured → does **not** remint. If `.env` already has the secret, skip. If `.env` is missing, CoS cannot recover the prior secret — staff mint/rotate on Agents → Evals (or set the host env) and re-run.
   - `envOverride: true` → do not mint; align `.env` with the host env secret or ask staff.
3. Same-host note for Evaluator: ingest ready; run smoke / `--ingest` when grading.

Staff rotate of eval-ingest stays on **Agents → Evals**. The CoS API never rotates.

## CoS HTTP (skills-read Bearer)

Wake-up hooks (allowlisted events only; hook ids `swarm-*`):

| Method | Path |
|--------|------|
| GET | `/api/agent-swarm/event-webhooks` |
| PUT | `/api/agent-swarm/event-webhooks/:eventType/:hookId` |
| DELETE | `/api/agent-swarm/event-webhooks/:eventType/:hookId` |

Allowlisted event types: `agent_skill_pins_changed`, `proposal_review_requested`, `proposal_created`. Details: [agent-skills.md](agent-skills.md).

Eval-ingest status / mint-if-missing:

| Method | Path |
|--------|------|
| GET | `/api/agent-swarm/machine-tokens/eval-ingest` |
| POST | `/api/agent-swarm/machine-tokens/eval-ingest` |

## Related

| Topic | Doc |
|-------|-----|
| Skills HTTP API / pins / bundles | [agent-skills.md](agent-skills.md) |
| Eval harness + ingest API | [agent-evals-grok.md](agent-evals-grok.md) |
| Staff job flows | [staff/what-the-agent-swarm-can-do.md](staff/what-the-agent-swarm-can-do.md) |
| Harness repo | [breatheco-de/caxton-evals](https://github.com/breatheco-de/caxton-evals) |
| Registry / pins in code | `shared/agent-types.ts`, trees under `agent-skills/` |
