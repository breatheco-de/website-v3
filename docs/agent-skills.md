# Agent skills HTTP API

Skills live in the Caxton engine pack under `agent-skills/<type>/<skill>/vX.Y/` (Agent Skills format). They are **not** in `site_*` content git.

Distribution is **HTTP only** (curl / GET). There is no `npx caxton-cms skills` command.

## Auth

Every skills GET requires either:

- a logged-in **staff session** (cookie), or
- a shared swarm **skills-read** Bearer token (Steward mints once on Agents → Evals; optional env bootstrap `AGENT_SKILLS_READ_TOKEN`).

Playbooks are internal — not world-public. Never put the token in webhook payloads.

## Host

The API is **install / engine-scoped**. Any site hostname on the same deploy returns the same catalog and files. Document one canonical swarm base URL (e.g. your primary `SITE_URL`).

## Endpoints

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/api/agent-skills` | Catalog: types, instances, pins (`skillId`, `version`, `ready`) |
| GET | `/api/agent-skills/pins` | Thin pins-only payload for refresh checks |
| GET | `/api/agent-skills/:type/:skill/:version/SKILL.md` | Raw markdown |
| GET | `/api/agent-skills/:type/:skill/SKILL.md` | Same for **current pin** (omitted version) |
| GET | `/api/agent-skills/:type/:skill/:version/file?path=` | Safe relative file under that version dir |
| GET | `/api/agent-skills/:type/:skill/:version/bundle` | **Recommended** — `tar.gz` of the whole `vX.Y/` tree |

Published `vX.Y` folders stay fetchable for evals/replay after the pin moves. Day-to-day bots must **follow current pins**.

Versioned GETs send short private cache headers (`max-age=300`). Catalog/pins use a shorter cache. Rate limits apply; after a pin-change storm, **retry with backoff**.

## Bundle-first refresh (Grok / Coordinator)

1. Subscribe to event webhooks for `agent_skill_pins_changed` (or light-poll `/api/agent-skills/pins`).
2. On notify, `GET /api/agent-skills/pins` with the skills-read token.
3. For each changed pin, download the **bundle**:

```bash
export BASE="https://your-canonical-site.example"
export TOKEN="…"   # skills-read; never log or put in webhooks

curl -fsSL -H "Authorization: Bearer $TOKEN" \
  "$BASE/api/agent-skills/pins" -o pins.json

# Example one skill:
TYPE=writer SKILL=writer-core VER=v1.0
curl -fsSL -H "Authorization: Bearer $TOKEN" \
  "$BASE/api/agent-skills/$TYPE/$SKILL/$VER/bundle" \
  -o "/tmp/${SKILL}-${VER}.tar.gz"

mkdir -p "/tmp/apply-${SKILL}"
tar -xzf "/tmp/${SKILL}-${VER}.tar.gz" -C "/tmp/apply-${SKILL}"
# Atomic apply is the bot's job: write to temp → rename/swap into the live skill dir.
```

4. Single-file `SKILL.md` / `file?path=` GETs are for debugging only.
5. Optional Coordinator fan-out to other bots is **Grok-side only** — Caxton only serves bytes and emits the webhook.

## Pin-change webhook

Event type: `agent_skill_pins_changed`.

Payload includes skill id, old/new version (when known), pin list, and **URL path hints** for bundle / SKILL.md. **No secrets.**

Stewards can emit a notify after a release via `POST /api/admin/agent-skills/notify-pins-changed` (staff session, steward/user_admin).

On notify: curl pins → download bundle → apply atomically locally; backoff if rate-limited.

## Chief of staff — swarm webhook self-registration

The **skills-read** Bearer (same token as skill downloads / chief orders) may register wake-up hooks without a staff session:

| Method | Path |
|--------|------|
| GET | `/api/agent-swarm/event-webhooks` |
| PUT | `/api/agent-swarm/event-webhooks/:eventType/:hookId` |
| DELETE | `/api/agent-swarm/event-webhooks/:eventType/:hookId` |

**Allowlisted event types only:** `agent_skill_pins_changed`, `proposal_review_requested`, `proposal_created`.

**Hook ids** must match `swarm-*` (e.g. `swarm-cos-pins`). Staff hooks on the same events are never changed. Filters and throttle fields follow the same rules as the staff Webhooks UI.

Saves use the normal content auto-sync pipeline with author `agent` (same as other agent writes). Never put the Bearer token in webhook payloads.

## Registry

- Types / instances / pins: `shared/agent-types.ts`
- Disk trees: `agent-skills/`
- CI: `npm run check:agent-skills`
