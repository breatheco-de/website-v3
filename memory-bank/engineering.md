# Engineering Overview

**Caxton** — an agentic, Git-backed CMS where staff and AI agents share one validation pipeline and both land as commits.

This document is the short impress-mode stub for recruiters and senior engineers. The full system thesis lives in [CAXTON_ENGINEERING.md](../CAXTON_ENGINEERING.md). Product / GTM context: [product.md](product.md).

---

## 1. Architectural thesis

Page content is **YAML in Git**, not rows in a managed content database. The admin UI and MCP hit the **same schemas, gates, and Git sync** (dual write path). Sites are portable content packs (`sites.yml` → `site_*`), with optional GCS for media and sidecars.

Bold choices: write-and-return agent swarm with outbox coalesce/leases; 1 persona → 1 product ownership on sellable offers; schema-driven section registry; atomic VPS releases with content flush and health rollback.

---

## 2. System at a glance

| Layer | Responsibility |
|-------|----------------|
| `client/` | Vite + React SSR, in-context staff editing |
| `server/` | Express API, validation, Git sync, jobs, auth |
| `mcp-server/` | Capability-gated MCP tools for agents |
| `shared/` | Schemas, locale, product audience types, registries |
| `cli/` → `dist/cli.js` | `caxton-cms` create / resume / production entry |
| Content GitHub | `site_*` YAML (gitignored in the app repo) |

**Tooling:** TypeScript, Vitest, Drizzle/SQLite, Sidequest workers, embedded LanceDB vector search (in-process, no sidecar), Husky + PR CI + MCP stress harness, DigitalOcean VPS deploy.

**Edge / origin HTML cache:** Origin is the DigitalOcean droplet (Nginx → Node). Nginx can microcache public HTML GET/HEAD for 60s (bypass login cookies `4g_tok` / `4g_staff`; never `/api/`, `/preview-frame`, `/health`). Optional Cloudflare Proxied DNS caches HTML at the edge with **Respect origin** `Cache-Control` (same exclusions); deploy may purge the zone when `CLOUDFLARE_ZONE_ID` + token are set. See [`docs/cloudflare-cdn-setup.md`](../docs/cloudflare-cdn-setup.md).

---

## 3. Principles & patterns

- **Schema-driven content** — Zod + `schema.yml`; section wrapper owns spacing/background.
- **Fail-closed mutates** — capability gates, propose/approve paths, confirm envelopes for blast radius.
- **Dual-plane durability** — ephemeral release disk; content Git + GCS as durable planes. Opt-in **Backup open work to cloud** syncs open proposals / sessions / MCP login for new VPS or wiped disk (not needed for normal updates that keep the data disk).
- **Ports for integrations** — GA4, GTM, Ads, Search Console, and peers as configured sources of truth for staff and agents—not one-off briefing docs.

---

## 4. How product goals are enforced

- Staff edit on the live page; agents mutate via MCP with the same validators.
- Swarm roles are propose-heavy; publish/apply stays four-eyes where policy says so.
- Formal skill evals: Orchestrator (`orchestrator-core` v1.1+) commissions a frozen candidate; Evaluator (`evaluator-core` v1.2+) runs `caxton-evals` only (no mid-eval Writer regenerate; no staff paste default); results land on Agents → Evals.
- Product audience on site offers is product-owned (see [product.md](product.md) for **Caxton-the-CMS** GTM personas—separate from site program personas).

---

## 5. Reliability, security, operability

Staff sessions and MCP tokens are capability-scoped. Secrets stay in env / host config—not in content YAML. Production prefers pinned `caxton-cms@x.y.z` (or release `dist/cli.js`), not unpinned `@latest`.

---

## 6. What this stack signals

- Dual write path is a real architecture, not a slogan.
- Agents are first-class operators with contracts, not paste-HTML helpers.
- Content ownership (Git) and cheap single-Node ops are intentional.
- Marketing integrations are part of the runtime context, not an afterthought plugin zoo.
- Release gates treat CI green and content publish as separate planes.

---

## Further reading

| Doc | Audience |
|-----|----------|
| [product.md](product.md) | PM / GTM / Caxton buyer personas |
| [CAXTON_ENGINEERING.md](../CAXTON_ENGINEERING.md) | Full engineering thesis |
| [README.md](../README.md) | Public product overview |
| [docs/vps.md](../docs/vps.md) | Production deploy |
