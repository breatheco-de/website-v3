<p align="center">
  <a href="https://github.com/breatheco-de/website-v3">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/assets/caxton-logo-dark.png">
      <img src="docs/assets/caxton-logo-light.png" alt="Caxton" width="360">
    </picture>
  </a>
</p>

<h3 align="center">The agentic CMS — own your website in the AI era.</h3>

<p align="center">
  Git-backed content · Schema-validated components · Web process + Sidequest worker<br>
  Your team edits in the admin UI. Your agents edit through MCP. Both land as commits.
</p>

<p align="center">
  <a href="https://github.com/breatheco-de/website-v3/actions/workflows/ci.yml"><img src="https://github.com/breatheco-de/website-v3/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-green.svg" alt="License: MIT"></a>
  <a href="https://nodejs.org"><img src="https://img.shields.io/badge/node-%3E%3D20-brightgreen" alt="Node >= 20"></a>
  <a href="https://www.typescriptlang.org/"><img src="https://img.shields.io/badge/TypeScript-strict-blue" alt="TypeScript strict"></a>
  <a href="https://vitest.dev"><img src="https://img.shields.io/badge/tests-vitest-yellow" alt="Tests: vitest"></a>
  <a href="CONTRIBUTING.md"><img src="https://img.shields.io/badge/PRs-welcome-brightgreen.svg" alt="PRs welcome"></a>
</p>

<p align="center">
  <a href="#quick-start">Quick start</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#agent-native-let-ai-run-your-website">MCP for agents</a> ·
  <a href="#deploy">Deploy</a> ·
  <a href="#documentation">Docs</a> ·
  <a href="#contributing">Contributing</a> ·
  <a href="#roadmap">Roadmap</a>
</p>

---

## Table of contents

- [What is Caxton?](#what-is-caxton)
- [Project status](#project-status)
- [Why Caxton?](#why-caxton)
- [Quick start](#quick-start)
- [How it works](#how-it-works)
- [Features](#features)
- [Agent-native: let AI run your website](#agent-native-let-ai-run-your-website)
  - [How the swarm works](#how-the-swarm-works)
  - [Set up the swarm](#set-up-the-swarm)
- [Authentication](#authentication)
- [Deploy](#deploy)
- [Documentation](#documentation)
- [Contributing](#contributing)
- [Roadmap](#roadmap)
- [FAQ](#faq)
- [Community and support](#community-and-support)
- [Security](#security)
- [License](#license)

## What is Caxton?

Caxton is a **self-hosted CMS** where your website lives in a Git repo you control, and both humans and AI agents edit it through the same schema-validated pipeline.

- **Content is YAML in Git.** Every edit is a commit you can review, diff and `git revert`.
- **Pages are built from versioned React components**, each with a Zod schema that drives validation, the admin UI and the AI tooling.
- **Staff use a visual admin UI. Agents use MCP.** Both hit the same validation, so an agent can't write anything a human couldn't.
- **It runs as a Node web process plus a Sidequest worker.** Embedded SQLite, no database server, no platform subscription — a modest VPS is enough.
- **Durability without a content database.** Pages rehydrate from Git; media from object storage when configured. A new VPS or wiped disk can come back — no Postgres required for the site.

The name comes from William Caxton, who brought the printing press to England. The idea is the same: **own the means of publishing.**

> **Dual write path:** The admin UI and MCP hit the **same validation** and both produce **Git commits**. There is no separate content database behind the editor.

> **Git + object storage as the durable plane:** Each release rehydrates `site_*` from your content GitHub (and media/sidecars from GCS when configured). Optional **Backup open work to cloud** restores open proposals, staff sessions, and MCP login after a host wipe — normal code updates that keep the data disk do not need it. Details: [docs/vps.md](docs/vps.md), [docs/runbooks/survive-redeploys.md](docs/runbooks/survive-redeploys.md).

## Project status

Caxton is in **early access**. The core CMS runs production sites with real traffic; the public API surface is still moving, so pin your version.

| Area | Status |
|---|---|
| YAML content model, Git sync, component registry | ✅ Shipped |
| Visual admin UI, SEO, media gallery, multi-site | ✅ Shipped |
| Page-level A/B experiments (YAML arms, sticky split) | ✅ Shipped |
| Proposal bus, four-eyes review, 8 seeded swarm roles | ✅ Shipped |
| MCP server, role connectors, write quotas | ✅ Shipped |
| Claim catalog / evidence banks, funnel + Optimize for ads | ✅ Shipped |
| `llms.txt` / GEO, first-admin + connection tokens | ✅ Shipped |
| VPS / generic Node deploy + Sidequest worker | ✅ Shipped |
| `npx caxton-cms` runtime + create-in-empty-folder | ✅ Shipped |
| DigitalOcean Marketplace 1-Click (Packer + private snapshot) | 🚧 In progress |
| Full decoupling from upstream branding and APIs | 🚧 In progress |
| Hosted demo | 📋 Planned |

## Why Caxton?

| If you use… | You eventually hit… |
|---|---|
| **Wix / Squarespace** | No custom logic, limited SEO control, no programmatic pages, and the bill grows per feature. |
| **WordPress** | Plugin roulette, a database server to babysit, and a security surface you didn't ask for. |
| **Contentful / Sanity** | Content in someone else's cloud and pricing that scales with your success. |
| **Next.js + MDX from scratch** | Total freedom, zero editor. Marketing files GitHub issues to fix a typo. |

Caxton is the fifth option: **own the repo, keep the editor, let agents help.**

| | Caxton | Wix Business | WordPress (managed) | Contentful |
|---|---|---|---|---|
| **Monthly cost** | ~$20–80 VPS (typical) | $36+ | $25–100+ | $300+ at scale |
| **Content in Git** | Yes | No | No | No |
| **Own the code** | Yes | No | Partly | No |
| **Custom components** | First-class | No | Plugin-dependent | Bring your own frontend |
| **AI agent editing** | Native (MCP) | No | No | API only |
| **Migrate away** | It's your repo | Painful | Possible | Export and rebuild |

**Built for:** developers who want a real CMS without a database cluster · vibecoders who want agents to edit through a typed interface instead of guessing at HTML · agencies running many client sites from one deployment · marketing teams whose engineers refuse to install WordPress.

Ops spend detail: [https://caxton.alesanchezr.com/staff/integrations-and-costs](https://caxton.alesanchezr.com/staff/integrations-and-costs).

## Quick start

**Requirements:** [Node.js](https://nodejs.org) 20+ and npm 10+. Nothing else — no Docker, no database.

**1. New site (empty folder)**

```bash
mkdir ~/my-site && cd ~/my-site
npx caxton-cms --name "My Site" --slug my-site --yes
```

**2. Existing checkout (contributors / VPS release tree)**

```bash
npm install
npm run dev
# or: npm run caxton
```

Open **http://localhost:5000**. You have a running site.

For index refresh and on-save validation after content edits, start the worker in a second terminal:

```bash
npm run sidequest
```

Logs are quiet by default. For full engine output: `DEBUG=true npm run dev` or `npx caxton-cms --debug`. See [cli/README.md](cli/README.md) for every flag, including `--agent local` to connect Cursor or Claude Code to your site.

**Production:** pin the engine and start with `npx caxton-cms@<version> --production` (requires `SITE_URL`). Run Sidequest as a separate unit. See **[Migrating from npm run build](https://caxton.alesanchezr.com/advanced/migrate-to-npx-caxton)**.

**Agentic (dev):** the CLI can mint a localhost MCP connection token (Cursor / Claude Code) or open a Cloudflare tunnel for cloud connectors. Use `--agentic-installation` / `--agent local|cloud`. Connection tokens are local-only — see [https://caxton.alesanchezr.com/advanced/connection-tokens](https://caxton.alesanchezr.com/advanced/connection-tokens).

### Next steps

- Every environment variable and production setting: **[INSTALL.md](INSTALL.md)**
- Running several domains from one deployment: [docs/multi-site.md](docs/multi-site.md)
- Going to production: [https://caxton.alesanchezr.com/advanced/migrate-to-npx-caxton](https://caxton.alesanchezr.com/advanced/migrate-to-npx-caxton) and [docs/vps.md](docs/vps.md)

## How it works

```mermaid
flowchart LR
    contentRepo[Content repo - YAML] -->|pull on boot| server[Caxton server - Express]
    server --> ssr[SSR - React + Vite]
    server --> sqlite[(SQLite - sessions, jobs)]
    server --> sidequest[Sidequest worker]
    staffUI[Admin UI] -->|validated writes| server
    mcpAgents[MCP agents] -->|validated writes| server
    server -->|commit| contentRepo
    ssr --> visitors[Visitors]
```

**1. Content is YAML in Git.** A page is a `meta` block plus a list of `sections`. Every write is validated, committed, and reviewable as a diff. Rollback is `git revert`. Content lives under `site_*/` folders, one per site, each synced to its own content repo (see [`sites.yml.example`](sites.yml.example)).

**2. Pages compose from a component registry.** Each component ships a Zod schema, example content, field editors and a screenshot, under `shared/component-registry/` or `site_*/component-registry/`. Define the schema once; the admin UI, validation and agent tools all use it.

**3. Every write is schema-gated.** The admin UI and the MCP server go through the same validation and both produce Git commits. There is no separate content database behind the editor.

**4. Write-and-return.** Staff and agents mutate and return; Sidequest owns index refresh, HTML rebuild, validation fan-out, and similar background work so tool latency stays write-bound.

```yaml
# site_example-com/pages/home/en.yml
meta:
  title: Learn to build with AI
  description: Hands-on programs for developers.
sections:
  - type: hero
    variant: single_column_image_full
    data:
      heading: Build things that matter
      cta: { label: Start free, url: /signup }
  - type: faq
    variant: default
    data:
      items:
        - { question: Is it free?, answer: The first module is. }
```

Engineering thesis (invariants, outbox, deploy gates): **[CAXTON_ENGINEERING.md](CAXTON_ENGINEERING.md)**.

## Features

| Area | What you get |
|---|---|
| **Content** | YAML entries, locales, drafts, variants, shared layouts, section binding |
| **Components** | Versioned registry, Zod schemas, live examples, generated field editors, behavioral contracts |
| **Editing** | Visual admin UI, section chrome (add / move / duplicate / delete), media picker, diff preview |
| **Experiments** | Page-level YAML A/B arms; 0% = draft, >0% = in the test; sticky visitor split; staff-only traffic allocate; promote to ship |
| **Governance** | Proposals with four-eyes review; eight seeded swarm roles; per-user MCP read/write; content-write quotas |
| **Facts and claims** | Site fact catalog (`variables.yml`), money-typed prices, evidence banks, fact-literal warnings on live selling pages |
| **Acquisition** | Funnel stages; 1 persona → 1 product; Optimize for ads; first-party visit ledger; paid / organic / leads tooling |
| **GEO / AI web** | Editable `llms.txt` prompt + regenerate; LLM vs human preview |
| **SEO** | Sitemaps, hreflang, canonical URLs, schema.org, redirect manager with conflict detection, DataForSEO keyword research |
| **Media** | DAM-lite: local or GCS storage, WebP/AVIF `srcset`, auto-tagging, usage tracking — [docs/media-storage.md](docs/media-storage.md) |
| **i18n** | Per-locale files, fallbacks, translated slugs, IP-based locale routing |
| **Search** | Semantic search via embedded LanceDB with local embeddings (optional; keyword fallback) |
| **Forms** | Lead capture with Cloudflare Turnstile, geo-conditional consent, form overrides, multi-sink CRM delivery |
| **AI** | Content adaptation, translation, brand-voice context, any OpenRouter-compatible model |
| **Agents** | 80+ capability-gated MCP tools, role connectors, mutate envelope, `bootstrap_agent` |
| **Analytics** | GTM and server-side GTM — [docs/gtm-analytics-setup.md](docs/gtm-analytics-setup.md) |
| **Ops** | Content validators, diagnostics jobs, transactional outbox → Sidequest, atomic VPS deploys, Git/GCS rehydrate on release, MCP stress harness |
| **Multi-site** | One deployment, many domains, one content repo each — [docs/multi-site.md](docs/multi-site.md) |

## Agent-native: let AI run your website

Caxton ships an **MCP server**, so Claude, Cursor or any MCP client can operate your site as a first-class user — not by guessing at HTML, but through the same schema-validated pipeline staff use.

```bash
npm run mcp
```

Agents get typed tools — `list_entries`, `update_fields`, `add_section`, `translate_entry`, `run_entry_diagnostics`, `test_redirect` and more. Every mutating tool returns structured `warnings`, `side_effects` and `next_actions`, so the agent knows what it did *not* do and what to call next. Call `bootstrap_agent` near the start of a run for playbook + recent changelog.

> "Translate the pricing page to Spanish, then check for redirect conflicts."

One prompt, and the result lands as a reviewable commit (or a proposal) in your content repo.

### How the swarm works

Caxton is built for a **content swarm** — specialized bots with pinned skills, not one freestyle assistant. You see them on **Agents → Org Chart**.

```text
                    Orchestrator
                         │
          ┌──────────────┼──────────────┐
          ▼              ▼              ▼
       Ideator         Writer        Reviewer
   (files ideas)   (writes drafts)  (reviews proposals)

              Also under the swarm
          ┌────────────┴────────────┐
          ▼                         ▼
       Auditor                   Webmaster
```

| Type | What it does |
|---|---|
| **Orchestrator** | Boss of Ideator / Writer / Reviewer — coordinates stalls, overlaps, digests; read-oriented by default |
| **Ideator** | Researches opportunities and files CMS **idea** proposals (lanes like current demand, future demand, refresh, AI visibility) |
| **Writer** | Turns approved ideas into page copy by funnel stage (TOFU / MOFU / BOFU) |
| **Reviewer** | Reviews proposals and produces readable review reports |
| **Auditor** | Audits landings / site integrity; files findings when needed |
| **Webmaster** | Site structure and technical SEO ops |
| **Evaluator** | Runs evals against swarm skills and reports pass/fail on **Agents → Evals** — does not write CMS content |

**Typical flow:** Ideator files an idea → staff (or Reviewer path) greenlights → Writer drafts on a private version → Reviewer / staff Apply → someone Promotes so visitors see it. Filing an idea or edits proposal does **not** change the live site.

Skills live in the engine pack under `agent-skills/<type>/…` (not in `site_*` content git). Each instance pins which playbooks it runs. MCP connectors (`/mcp/role/…`) are how a bot authenticates and which tools it may call — separate from the org-chart type.

Staff job-by-job flows: **[https://caxton.alesanchezr.com/staff/what-the-agent-swarm-can-do](https://caxton.alesanchezr.com/staff/what-the-agent-swarm-can-do)**.

### Set up the swarm

Staff path is **Agents → Org Chart → How to run the swarm**. That sheet walks the Grok **chief of staff** bootstrap: ensure one bot per catalog instance (create if missing, reuse if present), install skills, register wake-up hooks. The chief is **not** the Orchestrator.

**1. Open the how-to in Caxton**

Sign in as steward. Go to **Agents → Org Chart** and open **How to run the swarm**.

**2. Paste bootstrap orders into the chief of staff**

Mint a **skills-read** token into the standing orders (shown once), then paste those orders into the chief of staff bot — not into the Orchestrator. Do not rotate the token unless you mean to; a new secret breaks the chief (and Evaluator) until you paste it again.

**3. Tell the chief to install**

Paste `install the swarm` as a message to the same chief bot. It runs one idempotent loop: map catalog instances → ensure a Grok bot per `instance.id`, download skill bundles from `/api/agent-skills`, apply pins, register `swarm-*` wake-up hooks (`agent_skill_pins_changed`, and proposal events when bot URLs are known), and provision **eval-ingest** for the Evaluator (mint-if-missing + write `caxton-evals/.env` on the shared CoS/Evaluator host). When **Skill updates** shows on, the chief will re-pull after pin changes. You do not paste eval-ingest into the Evaluator by default — use **Agents → Evals** only to rotate or recover a lost secret.

**4. Let specialists work**

After skills are installed, Ideator / Writer / Reviewer (plus Auditor / Webmaster) run their lanes. The Orchestrator coordinates that content line. Each bot still needs its own MCP connector for CMS tools.

**Already have a swarm?** Re-pasting orders or `install the swarm` reuses existing bots, fills gaps, and refreshes skills and hooks — it does not wipe Ideator/Writer/Reviewer work or duplicate bots.

| Go deeper | Link |
|---|---|
| Org chart + how-to (in app) | **Agents → Org Chart** |
| Grok swarm setup (canonical) | [https://caxton.alesanchezr.com/advanced/install-the-swarm](https://caxton.alesanchezr.com/advanced/install-the-swarm) |
| Staff swarm guide | [https://caxton.alesanchezr.com/staff/what-the-agent-swarm-can-do](https://caxton.alesanchezr.com/staff/what-the-agent-swarm-can-do) |
| Skills HTTP API / bundles | [https://caxton.alesanchezr.com/advanced/agent-skills](https://caxton.alesanchezr.com/advanced/agent-skills) |
| MCP tools + envelopes | [mcp-server/README.md](mcp-server/README.md) |
| Local MCP / first-admin | [https://caxton.alesanchezr.com/advanced/connection-tokens](https://caxton.alesanchezr.com/advanced/connection-tokens) |

## Authentication

Staff sign-in is **GitHub OAuth** when a GitHub App is configured. For localhost and first boot, Caxton uses a **connection token** and an in-app **first-admin** claim — then seals so the mint path cannot stay open.

| | |
|---|---|
| **Production** | Prefer GitHub staff login on a public `SITE_URL` |
| **Local / first install** | Connection token + Become the first admin — [https://caxton.alesanchezr.com/advanced/connection-tokens](https://caxton.alesanchezr.com/advanced/connection-tokens) |
| **MCP** | Capability grants map to signed-in staff / role connectors; tokens are not long-term production identity |

## Deploy

Anywhere Node 20+ runs. No Docker required, no managed database to provision for content. Release disks are disposable: deploy pulls YAML from Git (and media from GCS when configured), so a wiped host can rehydrate without a content DB.

**Beachhead one-click:** DigitalOcean Marketplace 1-Click (Packer image). Build a private snapshot first, then submit to Vendor Portal — [docs/caxton/README.md](docs/caxton/README.md), [packaging/digitalocean/README.md](packaging/digitalocean/README.md). Deploy link after publish: `https://marketplace.digitalocean.com/apps/caxton?action=deploy`.

**Ship a Marketplace engine version** (not the Actions VPS path): from a clean `main`, `npm run release:caxton -- patch` (add `--push` to publish the `caxton-v*` tag). Details: [packaging/digitalocean/README.md](packaging/digitalocean/README.md#publishing-a-prebuilt-release). Droplet stewards then confirm **Update Caxton** in Settings → Server.

```bash
# Preferred: pin the engine
npx caxton-cms@<version> --production

# Or from a release tree
NODE_ENV=production npm run build
NODE_ENV=production npm start
```

Run **Sidequest** as a separate process/unit so saves stay fast while indexes and HTML catch up.

| Target | Notes |
|---|---|
| **DigitalOcean 1-Click** | Marketplace path — [https://caxton.alesanchezr.com/marketplace/getting-started](https://caxton.alesanchezr.com/marketplace/getting-started) |
| **VPS** | Reference deployment — [docs/vps.md](docs/vps.md) |
| **Docker** | Bring your own image; same `build` + `start` + Sidequest |
| **Any Node host** | Railway, Fly.io, a spare laptop — web + worker |

Cutover notes: [https://caxton.alesanchezr.com/advanced/migrate-to-npx-caxton](https://caxton.alesanchezr.com/advanced/migrate-to-npx-caxton).

## Documentation

| I want to… | Read |
|---|---|
| Understand the engineering thesis | [CAXTON_ENGINEERING.md](CAXTON_ENGINEERING.md) |
| Install and configure every option | [INSTALL.md](INSTALL.md) |
| Run several sites from one deployment | [docs/multi-site.md](docs/multi-site.md) |
| Deploy to a VPS | [docs/vps.md](docs/vps.md) |
| Survive a wiped disk / new VPS (optional open-work backup) | [docs/runbooks/survive-redeploys.md](docs/runbooks/survive-redeploys.md) |
| One-click on DigitalOcean | [https://caxton.alesanchezr.com/marketplace/getting-started](https://caxton.alesanchezr.com/marketplace/getting-started) |
| Cut a Marketplace engine release (`caxton-v*`) | [packaging/digitalocean/README.md](packaging/digitalocean/README.md#publishing-a-prebuilt-release) |
| Move production to the Caxton CLI | [https://caxton.alesanchezr.com/advanced/migrate-to-npx-caxton](https://caxton.alesanchezr.com/advanced/migrate-to-npx-caxton) |
| Caxton product docs (install, Grok Bot, staff, legal) | [Live](https://caxton.alesanchezr.com) · [mintlify-docs/](mintlify-docs/) (`npm run docs:caxton`) |
| Caxton terms / privacy (stubs → Mintlify) | [docs/caxton/](docs/caxton/) |
| Store media in Google Cloud Storage | [docs/media-storage.md](docs/media-storage.md) |
| Put the site behind a CDN | [docs/cloudflare-cdn-setup.md](docs/cloudflare-cdn-setup.md) |
| Wire up analytics | [docs/gtm-analytics-setup.md](docs/gtm-analytics-setup.md) |
| First-admin / connection tokens | [https://caxton.alesanchezr.com/advanced/connection-tokens](https://caxton.alesanchezr.com/advanced/connection-tokens) |
| Build a new section component | [shared/component-registry/README.md](shared/component-registry/README.md) |
| Connect an AI agent | [mcp-server/README.md](mcp-server/README.md) |
| Understand Ideator / Writer / Reviewer | [https://caxton.alesanchezr.com/staff/what-the-agent-swarm-can-do](https://caxton.alesanchezr.com/staff/what-the-agent-swarm-can-do) |
| Configure the Grok agent swarm | [https://caxton.alesanchezr.com/advanced/install-the-swarm](https://caxton.alesanchezr.com/advanced/install-the-swarm) |
| Skill packs and HTTP install | [https://caxton.alesanchezr.com/advanced/agent-skills](https://caxton.alesanchezr.com/advanced/agent-skills) |
| Ask the swarm for reports | [https://caxton.alesanchezr.com/staff/asking-caxton-for-reports](https://caxton.alesanchezr.com/staff/asking-caxton-for-reports) |
| Work on Caxton with a coding agent | [AGENTS.md](AGENTS.md) |
| Work in Grok Build / Claude Code cloud (real content) | [docs/cloud-agent-environments.md](docs/cloud-agent-environments.md) |

## Contributing

Contributions of every size are welcome — bug reports, docs fixes, new components, storage providers. Start with **[CONTRIBUTING.md](CONTRIBUTING.md)**; it covers setup, where things live and how PRs are reviewed.

Get a working checkout with test content in under a minute:

```bash
git clone https://github.com/breatheco-de/website-v3.git
cd website-v3
npm install
cp fixtures/ci/sites.fixture.yml sites.yml
cp -a fixtures/ci/content-4geeks-com site_4geeks-com
npm test
```

**Good first contributions**

- New section components in `shared/component-registry/`
- Starter templates (blog, docs, SaaS landing, portfolio)
- Storage providers (S3, Cloudflare R2, Azure Blob)
- Docs, tests, and anything labelled [`good first issue`](https://github.com/breatheco-de/website-v3/labels/good%20first%20issue)

## Roadmap

- [x] YAML content model with Git sync
- [x] Component registry with schema-driven editors
- [x] MCP server with capability grants and role connectors
- [x] Multi-site from a single deployment
- [x] Page-level A/B, proposals / swarm, acquisition + GEO surfaces
- [x] `npx caxton-cms` create / resume / `--production`
- [ ] Full decoupling from legacy upstream integrations
- [ ] DigitalOcean Marketplace listing live (`?action=deploy`)
- [ ] Starter templates (blog, docs, SaaS landing, portfolio)
- [ ] Plugin API for third-party components
- [ ] Hosted demo you can click through

Have an idea? [Open a feature request](https://github.com/breatheco-de/website-v3/issues/new/choose).

## FAQ

**Do I need a database?**
No database server for content. Pages live in Git (YAML on disk at runtime); sessions and background jobs use embedded SQLite ([`server/db.ts`](server/db.ts)), created on first boot. Durability is Git (+ GCS for media) — not a managed content DB.

**Do I need a second process?**
For content edits to finish correctly (indexes, HTML, validation), yes — run `npm run sidequest` locally and a Sidequest unit in production. Saves still succeed if the worker is briefly down; work catches up when it runs.

**Can non-technical people use it?**
Yes, that's what the admin UI is for. Publishing writes the YAML and commits it for them when Git sync is on.

**How do I add my own component?**
Create a folder in the component registry with a `schema.ts`, example YAML and a React component; the editor UI is generated from the schema. See [shared/component-registry/README.md](shared/component-registry/README.md).

**Is it production-ready?**
The core CMS runs production sites. The API surface is still moving — pin your version and read the release notes before upgrading.

## Community and support

- **Bugs and feature requests:** [GitHub Issues](https://github.com/breatheco-de/website-v3/issues/new/choose)
- **Questions:** open an issue with the `question` label
- **Contributing:** [CONTRIBUTING.md](CONTRIBUTING.md)

## Security

Please **do not** report security vulnerabilities in public issues. Use [GitHub Security Advisories](https://github.com/breatheco-de/website-v3/security/advisories/new) for private disclosure.

## License

Caxton is open source under the [MIT License](LICENSE).
