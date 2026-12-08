# Caxton

**The agentic CMS — own your website in the AI era.**

Git-backed content. Schema-validated components. Web process + Sidequest worker.
Staff edit in the admin UI. Agents edit through MCP. Both land as commits.

[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![Node](https://img.shields.io/badge/node-%3E%3D20-brightgreen)](https://nodejs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-blue)](https://www.typescriptlang.org/)
[![Tests](https://img.shields.io/badge/tests-vitest-yellow)](https://vitest.dev)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)

[Quick start](#quick-start) · [Install](INSTALL.md) · [Architecture](#how-it-works) · [MCP for agents](#agent-native-let-ai-run-your-website) · [Deploy](#deploy) · [Roadmap](#roadmap) · [Contributing](CONTRIBUTING.md)

---

## Status: early access

Caxton is under active development. The core CMS is production-tested; some packaging and decoupling work is still in progress.

| Area | Status |
|---|---|
| YAML content model, Git sync, component registry | Shipped |
| Visual admin UI, SEO, media gallery, multi-site | Shipped |
| Page-level A/B experiments (YAML arms, sticky split) | Shipped |
| Proposal bus, four-eyes review, 8 seeded swarm roles | Shipped |
| MCP server, role connectors, write quotas | Shipped |
| Claim catalog / evidence banks, funnel + Optimize for ads | Shipped |
| `llms.txt` / GEO, first-admin + connection tokens | Shipped |
| VPS / generic Node deploy + Sidequest worker | Shipped |
| `npx caxton-cms` runtime + create-in-empty-folder | Shipped |
| DigitalOcean Marketplace 1-Click (Packer + private snapshot) | In progress |
| Full decoupling from upstream branding and APIs | In progress |
| Hosted demo | Planned |

---

## What is Caxton

Caxton is **the agentic CMS** — a self-hosted platform where your website lives in a Git repo you control, and both humans and AI agents edit it through the same schema-validated pipeline.

Your content is **YAML in Git**. Pages compose from **versioned React components** in `shared/component-registry/` and `site_*/component-registry/`. Staff use the visual admin UI. Agents use **MCP**. Production runs a Node web process plus a dedicated Sidequest worker on a modest VPS — no managed content database, no platform subscription.

> **Dual write path:** The admin UI and MCP hit the **same validation** and both produce **Git commits**. There is no separate content database behind the editor.

**Own the means of publishing.** Your pages live in Git. Your components are yours. Your agents edit the same YAML your team does — validated, committed, reviewable.

| The tool | The wall |
|---|---|
| **Wix / Squarespace** | Fine until you need custom logic, real SEO control, or hundreds of programmatic pages. Then you're stuck, and the bill grows per feature. |
| **WordPress** | Plugin roulette, a database server to babysit, and a security surface you did not ask for. |
| **Contentful / Sanity** | Great API, but content lives in someone else's cloud and pricing scales with your success. |
| **Next.js + MDX from scratch** | Total freedom, zero editor. Your marketing team files GitHub issues to fix a typo. |

Caxton is the fifth option: **own the press, own the repo, keep the editor.**

## Who this is for

- **Developers** who want a real CMS without operating a database cluster
- **Vibecoders** who want AI agents to build and edit their site through a typed, validated interface instead of guessing at HTML
- **Agencies** running many client sites — multi-site is built in; one deployment, one content repo per client
- **Marketing teams** who need a visual editor but whose engineers refuse to install WordPress
- **Anyone tired of $30/mo turning into $200/mo**

## Quick start

**Requirements:** Node 20+ and npm 10+. That's the whole list.

```bash
# New site (empty folder)
mkdir my-site && cd my-site
npx caxton-cms --name "My Site" --slug my-site --yes

# Existing checkout (contributors / VPS release tree)
npm install
npm run dev
# or: npm run caxton
```

Open **http://localhost:5000**. You have a running site.

For index refresh and on-save validation after content edits, start the worker in a second terminal:

```bash
npm run sidequest
```

Logs are quiet by default. For full engine output: `DEBUG=true npm run dev` or `npx caxton-cms --debug`.

**Production:** pin the engine and start with `npx caxton-cms@<version> --production` (requires `SITE_URL`). Run Sidequest as a separate unit. See **[Migrating from npm run build](docs/migrate-to-npx-caxton.md)**.

**Agentic (dev):** the CLI can mint a localhost MCP connection token (Cursor / Claude Code) or open a Cloudflare tunnel for cloud connectors. Use `--agentic-installation` / `--agent local|cloud`. Connection tokens are local-only — see [docs/local-connection-token.md](docs/local-connection-token.md).

Full setup, every environment variable, and production notes: **[INSTALL.md](INSTALL.md)**

## The cost argument

Caxton runs on a **web process + Sidequest worker**. No Postgres, no Redis, no container orchestration for content. Persistence for sessions and jobs is embedded SQLite on disk ([`server/db.ts`](server/db.ts)); public content is flat YAML.

| | Caxton | Wix Business | WordPress (managed) | Contentful |
|---|---|---|---|---|
| **Monthly cost** | ~$20–80 VPS (typical) | $36+ | $25–100+ | $300+ at scale |
| **Pages** | Unlimited | Tier-limited | Unlimited | Entry-limited |
| **Own the code** | Yes | No | Partly | No |
| **Content in Git** | Yes | No | No | No |
| **Custom components** | Yes, first-class | No | Plugin-dependent | Bring your own frontend |
| **AI agent editing** | Native (MCP) | No | No | API only |
| **Migrate away** | It's your repo | Painful | Possible | Export and rebuild |

You are trading a subscription for a droplet and a `git push`. Ops spend detail: [docs/staff/caxton-integrations-and-costs.md](docs/staff/caxton-integrations-and-costs.md).

## How it works

```mermaid
flowchart LR
    contentRepo[ContentRepo_YAML] -->|pullOnBoot| server[CaxtonServer_Express]
    server --> ssr[SSRReact_Vite]
    server --> sqlite[(SQLite_sessionsJobs)]
    server --> sidequest[Sidequest_worker]
    staffUI[StaffAdminUI] -->|validatedWrites| server
    mcpAgents[MCPAgents] -->|validatedWrites| server
    server -->|commit| contentRepo
    ssr --> visitors[Visitors]
```

Four ideas do the heavy lifting:

**1. Content is YAML in Git.** A page is a `meta` block plus an array of `sections`. Every write is validated, committed, and reviewable as a diff. Rollback is `git revert`. Content lives under `site_*/` (see [`sites.yml`](sites.yml.example)).

**2. Pages compose from a component registry.** Each component ships a Zod schema, example content, field editors, and a screenshot under `shared/component-registry/` or `site_*/component-registry/`. The schema drives the admin UI, validation, and AI tooling — you define it once.

**3. Editing is schema-gated, for humans and machines.** The admin UI and MCP server hit the same validation. An agent cannot write a section that a human could not have written.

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
| **Search** | Vector search via Qdrant with local embeddings (optional) |
| **Forms** | Lead capture with Cloudflare Turnstile, geo-conditional consent, form overrides, multi-sink CRM delivery |
| **AI** | Content adaptation, translation, brand-voice context, any OpenRouter-compatible model |
| **Agents** | 80+ capability-gated MCP tools, role connectors, mutate envelope, `bootstrap_agent` |
| **Ops** | Content validators, diagnostics jobs, transactional outbox → Sidequest, atomic VPS deploys, MCP stress harness |
| **Multi-site** | One deployment, many domains, one content repo each — [docs/multi-site.md](docs/multi-site.md) |

## Agent-native: let AI run your website

Caxton ships an **MCP server** so Claude, Cursor, or any MCP client can operate your site as a first-class user:

```bash
npm run mcp
```

**Hierarchical swarm, not a single freestyle bot.** Eight seeded roles (orchestrator, copy, SEO, layout, translator, media, proposal reviewer, publisher) enforce separation of duties: authors draft and file proposals; reviewers apply; publishers go live. Production mutating tools require **role connectors** (`/mcp/role/:roleId`). Per-user MCP read/write toggles and content-write quotas keep multi-agent bursts honest.

Every mutating tool returns structured **`warnings`**, **`side_effects`**, and **`next_actions`**, so the agent knows what it did *not* do (locale fan-out, binding propagation) and what to call next. Call `bootstrap_agent` near the start of a run for playbook + recent changelog.

> "Translate the pricing page to Spanish, then check for redirect conflicts."

That's one prompt, and the result lands as a reviewable commit (or a proposal) in your content repo.

- Tool reference: **[mcp-server/README.md](mcp-server/README.md)**
- Staff guide: **[docs/staff/what-the-agent-swarm-can-do.md](docs/staff/what-the-agent-swarm-can-do.md)**

## Authentication

Staff sign-in is **GitHub OAuth** when a GitHub App is configured. For localhost and first boot, Caxton uses a **connection token** and an in-app **first-admin** claim — then seals so the mint path cannot stay open.

| | |
|---|---|
| **Production** | Prefer GitHub staff login on a public `SITE_URL` |
| **Local / first install** | Connection token + Become the first admin — [docs/local-connection-token.md](docs/local-connection-token.md) |
| **MCP** | Capability grants map to signed-in staff / role connectors; tokens are not long-term production identity |

## Deploy

Anywhere Node 20+ runs. No Docker required, no managed database to provision for content.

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
| **DigitalOcean 1-Click** | Marketplace path — [docs/marketplace/getting-started.md](docs/marketplace/getting-started.md) |
| **VPS** | Reference deployment — [docs/vps.md](docs/vps.md) |
| **Docker** | Bring your own image; same `build` + `start` + Sidequest |
| **Any Node host** | Railway, Fly.io, a laptop — web + worker |

Cutover notes: [docs/migrate-to-npx-caxton.md](docs/migrate-to-npx-caxton.md).

## Docs by goal

| I want to… | Read |
|---|---|
| Understand the engineering thesis | [CAXTON_ENGINEERING.md](CAXTON_ENGINEERING.md) |
| Get it running locally | [INSTALL.md](INSTALL.md) |
| Understand multi-site setup | [docs/multi-site.md](docs/multi-site.md) |
| Deploy to a VPS | [docs/vps.md](docs/vps.md) |
| One-click on DigitalOcean | [docs/marketplace/getting-started.md](docs/marketplace/getting-started.md) |
| Cut a Marketplace engine release (`caxton-v*`) | [packaging/digitalocean/README.md](packaging/digitalocean/README.md#publishing-a-prebuilt-release) (`npm run release:caxton`) |
| Caxton product terms / privacy | [docs/caxton/](docs/caxton/) |
| Put media in Google Cloud Storage | [docs/media-storage.md](docs/media-storage.md) |
| Put the site behind a CDN (optional; not in use today) | [docs/cloudflare-cdn-setup.md](docs/cloudflare-cdn-setup.md) |
| Wire up analytics | [docs/gtm-analytics-setup.md](docs/gtm-analytics-setup.md) |
| First-admin / connection tokens | [docs/local-connection-token.md](docs/local-connection-token.md) |
| Add a new section component | [shared/component-registry/README.md](shared/component-registry/README.md) |
| Connect an AI agent | [mcp-server/README.md](mcp-server/README.md) |
| Ask the swarm for reports | [docs/staff/asking-caxton-for-reports.md](docs/staff/asking-caxton-for-reports.md) |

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

## FAQ

**Do I need a database?**
No database server. Public content is YAML on disk. Sessions and background jobs use embedded SQLite, created automatically on first boot.

**Do I need a second process?**
For content edits to finish correctly (indexes, HTML, validation), yes — run `npm run sidequest` locally and a Sidequest unit in production. Saves still succeed if the worker is briefly down; work catches up when it runs.

**Can non-technical people use it?**
Yes — that's the point of the admin UI. Publishing writes YAML and commits it for them when Git sync is enabled.

**How do I add my own component?**
Create a folder in the component registry with a `schema.ts`, an example YAML, and a React component. The editor UI is generated from your schema. See [shared/component-registry/README.md](shared/component-registry/README.md).

**Is this production-ready?**
The core CMS has been exercised on real traffic. The public API surface is still moving — pin your version and read the changelog before upgrading.

## Contributing

Issues and PRs welcome. Good first contributions: new components, starter templates, docs, storage providers (S3, R2, Azure).

```bash
npm install
npm test        # vitest
npm run check   # TypeScript
```

See **[CONTRIBUTING.md](CONTRIBUTING.md)**.

## License

MIT — see [LICENSE](LICENSE).
