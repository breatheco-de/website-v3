# Engineering thesis

How Caxton is engineered — for hiring managers and senior peers. Approximate figures are **at time of writing**. This is a system thesis (“we / Caxton”), not a personal ownership blurb.

---

## 1. Thesis

Caxton is an **agentic, Git-backed CMS**: staff and AI agents edit the same marketing site through one validation pipeline, and both land as commits in a content repository.

```mermaid
flowchart LR
  StaffUI[Staff_visual_UI]
  MCP[MCP_agents]
  Validate[Same_validation]
  Git[Content_Git_repo]
  Disk[site_star_YAML]
  StaffUI --> Validate
  MCP --> Validate
  Validate --> Disk
  Disk --> Git
```

**Invariants of the thesis:**

- **YAML is the source of truth** for pages, sections, menus, registries, and most site config. App SQLite holds sessions, jobs, leases, and pipeline state — not page content.
- **Dual write path** — admin UI and MCP share schemas, gates, and Git sync. There is no shadow content database behind the editor.
- **Sites are portable content packs** registered in `sites.yml`, synced from GitHub, optionally durable via GCS for media and sidecars.

**At a glance (at time of writing):** 80+ capability-gated MCP tools, eight seeded swarm roles, 100+ content validators, dozens of outbox event types and Sidequest jobs, ~800 automated test files, and a ~60-type section library — shipped as a Git-backed dual-write CMS on a single Node deploy (plus a dedicated Sidequest worker).

### Architecture claims worth evaluating

These are the intentional shapes of the system — more important than raw LOC:

1. **Dual write path** — staff UI and MCP hit the same validation and both land in Git; no shadow content DB behind the editor.
2. **Write-and-return swarm** — agents mutate and return; index/HTML/validation/notifies run on the outbox with coalesce and leases so multi-agent bursts stay write-bound.
3. **Four webhook contracts kept separate** — lead/CRM outbound ≠ content-type-filtered event subscriptions ≠ inbound GitHub sync ≠ MCP `side_effects` (agent education, not HTTP).
4. **Page-level A/B** — full YAML experiment arms, sticky hashed traffic splits, staff-only allocation, promote-to-ship; not in-app feature flags or section skins.
5. **DAM-lite media** — asset registry, hash dedupe, tag-driven WebP/AVIF srcset, auto-tag, usage integrity, async optimize.
6. **1 persona → 1 product** — audience ownership forced per SKU; no shared persona catalog across offers.
7. **Ephemeral disk + dual-plane durability** — disposable release trees rehydrated from content GitHub (YAML) and GCS (media + sidecars).

---

## 2. Stack

Vite + React (SSR), Express, Zod, Drizzle/SQLite, Sidequest job workers, Qdrant (optional semantic search), MCP SDK, sharp (images), atomic VPS releases. One Node web process plus a dedicated Sidequest worker in production.

---

## 3. Invariants

- **Entry-layer unify** — one load path for static and database-backed pages (`entry-layer` → delivery). Source guards keep “which file is canonical” honest.
- **Content / code split** — `site_*` folders are gitignored in the app repo and synced to content GitHub; the engine ships separately.
- **Multi-site** via `sites.yml` (domain → content folder, GitHub URL, inheritance, optional bucket).
- **Section wrapper owns vertical spacing** — components do not add outer `py-*` or paint `data.background` (enforced in CI / pre-commit).

---

## 4. Schema-driven section design system

Pages are composed of **versioned section components**, not free-form HTML in the CMS.

| Practice | Meaning |
|---|---|
| **Design-system registry** | Shared ∪ site `component-registry/<type>/vX.Y/` — Zod schema + `schema.yml` metadata + examples |
| **Living gallery** | Staff Component Gallery / showcase; agents use `list_components` / `get_component_schema` / `get_component_variant` |
| **Schema-driven authoring** | `field-editors.ts` → widgets (image, theme color IDs, CTA, forms…) |
| **Behavioral contracts** | Declared `behaviors:` — `ecommerce`, `schema_org`, `listing`, `conversion` |
| **Conversion-oriented composition** | Component insights → page recipes → render review |

**Three different “variant / version” words** (state once, reuse everywhere):

1. **Visual variant** — layout family inside a section (`variant: course`).
2. **Registry version** — semver folder `v1.0`.
3. **Page A/B arm** — experiment / draft file (`b.en.yml`) — see §6.

Adjacent (not behavior IDs): CTA tracking (`none` | `add_to_cart` | `click_begin_checkout`), micro-events, wipe-on-duplicate of conversion/ecommerce identity, layout traits (`self_padded`).

---

## 5. Staff visual authoring and page composer

Staff get a **visual CMS / in-context page composer** — not Word-like WYSIWYG.

- **Edit mode** opens the real page on `/private/preview/…` with section chrome (add / move / duplicate / delete).
- **Component picker** seeds new sections from registry examples.
- **Section editor** is form-over-preview (Props / Conversion / Ecommerce / Micro) plus a YAML escape hatch.
- **Create / duplicate** wizards seed starter YAML; composition continues in edit mode.
- **Draft-first gate** — first edit on live can force a variant draft; Versions UI handles promote / traffic (mechanics in §6).
- **Content Type manage** is a guided schema wizard (including Partial Override education: what you customize vs what stays from the DB).

**Ease of management:** high for day-to-day compose/duplicate when types and examples are rich. Cognitive load remains for shared templates, locales, and experiments — closer to Webflow/Contentful “sections + fields” than Google Docs.

---

## 6. Page-level A/B experimentation engine

Full-page **YAML experiment arms**, not in-app feature flags and not section skins.

| Piece | Practice |
|---|---|
| Control | Live `{locale}.yml` |
| Treatments | `{variant}.{locale}.yml` |
| Config | `versioning.yml` allocations per locale |
| Draft vs experiment | **0% = draft**; **>0% = in the test** (filename `draft` is irrelevant) |
| Traffic split | Remainder → Default; staff-only `content_allocate_traffic` |
| Sticky assignment | Hash `(userId, experimentKey)` → bucket 0–99; cookie `4g_versioning_v2` |
| Eligibility | Anonymous visitors in; staff / bots / `force_variant` preview out of exposure |
| Site gate | Settings → A/B setup + health check before raising traffic |
| Exposure | Server counts + client `experiment_exposure`; goals: leads / enroll / both / micro |
| Ship winner | Promote / publish; delete blocked while allocation > 0 |
| Shared layout | Experiment on the **template** (hits all attached) or detach first |

Agents can create/promote drafts; they **cannot allocate traffic**.

---

## 7. Content model and delivery

Umbrella: a **declarative content model** on a Git-backed headless platform. Keep these separate:

| Concept | Practice |
|---|---|
| **Content types** | `content-types.yml` — folders, URL patterns, `field_mapping`, editor types, strategy, `fill_intent`, Schema.org requirements |
| **Structured collections** | Private DBs under `db/{name}/` (YAML / API / CSV / remote); CT `database.slug` projects rows to pages |
| **Relations** | Pointer fields (slug → CT or DB), hydrated at delivery |
| **Presentation templates** | Shared-layout `template.{locale}.yml` vs entry-owned sections; page recipes = learned recommendations |
| **Cascade + tokens** | Deep-merge locale overlays; `{{ entry.* }}` / brand / global variables (distinct from claim-catalog “variables” in §13) |
| **Linked modules** | Section bindings sync content across pages; layout props stay local |
| **Semantic retrieval** | Optional Qdrant vector search on DB fields; keyword fallback |
| **Editorial freshness** | `published_at`, editorial `updated_at`, `seo.refresh_tier`, clusters / proposals — **not** an editorial calendar product |

Delivery: map / override / merge → `resolveDeep` → SSR. Post-write work rides the outbox (§10–§12).

---

## 8. Identity, sessions, and multi-agent orchestration

```mermaid
flowchart TB
  subgraph principals [Principals]
    Staff[Staff_human]
    Agent[Agent_role]
  end
  subgraph swarm [Hierarchical_swarm]
    Author[Author]
    Bus[Proposal_bus]
    Reviewer[Reviewer]
    Author --> Bus
    Bus --> Reviewer
  end
  Staff --> StaffSession[Staff_session]
  Agent --> AgentSession[Agent_session]
  Author --> AgentSession
  Reviewer --> AgentSession
```

| Practice | Meaning |
|---|---|
| **Dual-identity session isolation** | Staff cookies vs agent/MCP principals |
| **RBAC with human vs agentic principals** | Capability grants; production mutating tools require **role connectors** |
| **Persona-scoped tool surfaces** | Mitigate **tool overload / tool sprawl** — `tools/list` filtered by grants |
| **Hierarchical multi-agent system** | Author → proposal → Reviewer (**separation of duties** / four-eyes) |
| **Steered agent loop** | Soft **gates** (`actionRequired`), blockers, discovery paths |
| **Write-and-return** | Agents mutate and return; Sidequest owns rebuilds (§10–§12) — tool latency stays write-bound |

---

## 9. MCP response quality bar

Mutating tools return a structured envelope: `warnings`, `side_effects`, `next_actions` (and often `discovery_path`). Soft gates use `actionRequired` instead of opaque failures.

**MCP `side_effects` ≠ pipeline side effects** — the former educates the agent about blast radius; the latter is background job work. See [docs/blog/mcp-standards.md](docs/blog/mcp-standards.md) and `mcp-server/lib/respond.ts`.

---

## 10. Write fan-out, event webhooks, link graph

After a content write:

1. **Transactional outbox** — `emitEvent` (generation ≈ row id).
2. **Command/event fan-out** — dispatcher enqueues Sidequest jobs (index, HTML, validation, sitemap, OG, sync_state, …).
3. **Site link graph** — derived indexes via the same bus.
4. **Outbound event subscriptions** — `event-webhooks.yml` notifies Slack/Zapier/ops; **filter by content type** (and locale/author/…). Debounced buffers → delivery job. Content types do **not** define CRM hooks in YAML.

### Four “webhook” contracts (do not mash)

| Family | Role |
|---|---|
| Lead / CRM outbound | Visitor → CRM (§18) |
| Event subscriptions | CMS/proposal activity → integrations (here) |
| GitHub inbound | Repo push → content pull (§19) |
| MCP `side_effects` | Agent education — not HTTP |

Saves succeed even if the worker is down; correctness catches up when Sidequest runs.

---

## 11. Diagnostics and modular validators

**Policy-as-code for content**: pluggable validators (images, funnel completeness, forms, behaviors, …). **Persistent issue store** for staff awareness vs **ephemeral lint** on demand. Agents act as **issue workers** (diagnostics tools + fixers); staff see Diagnostics UI / system alerts. Distinct from process-stats (§21) and Sidequest health (§12).

---

## 12. Background job queue, debounce, coalesce, and leases

| Practice | Meaning |
|---|---|
| **Worker process isolation** | Web emits/enqueues/applies; Sidequest OS process runs CPU/RAM-heavy jobs |
| **Bounded concurrency / priority** | Named queues; hot HTML rebuild vs bulk |
| **Job coalescing** | `uniqueKey` (e.g. one index refresh per site) |
| **Debounce / max-wait** | Event-webhook buffers, on-save validation windows, delayed sync_state / cluster / link-index flushes |
| **Generation-aware apply** | Stale snapshots behind newer writes are dropped |
| **Resource leases with fencing tokens** | Multi-writer safety on shared `site_*` (e.g. binding propagation) |

This is deferred compute for a shared filesystem — **not** Kubernetes autoscaling.

---

## 13. Claim governance

**Canonical fact catalog** (`variables.yml`) with **tokenized references** in copy, plus an **evidence registry** (private DB banks that substantiate claims in proposals). Distinct from template `{{ entry.* }}` tokens (§7) and from design-system “tokens” (theme IDs).

---

## 14. Caching

Multi-layer ownership: HTML page cache (experiment-aware keys: `live` / variant / `__default`), content indexes, DB read-through caches, CDN optional. Under-test pages must not share one anonymous HTML blob across experiment arms.

---

## 15. Visitor localization and dual audiences

Geo / campus resolution, section visibility filters, and **LLM vs human HTML** audience variants where configured. Distinct from multi-site (`sites.yml`).

---

## 16. Ads-first surfaces and first-party measurement

Per–content-type **Optimize for ads** (`ads.optimize`):

- Early GTM on load; notice-region landing consent specialization (ask-regions unchanged).
- **First-party visit ledger** (`visits.db`) preferred for page-stats / MCP `page_detail` when the type is optimized — session rules ≠ GA4; no stitch across off-gaps.
- Optional own paid-visits overlay beside platform numbers — never sum lead sources.

**Sibling:** Meta/Google **paid-traffic reconciliation** (`get_paid_traffic`, UTM diagnostics) is a separate stack — named here, not expanded into a novel.

---

## 17. Funnel monitoring, journeys, and agent steering

| Concept | Practice |
|---|---|
| Stage taxonomy | awareness → consideration → decision → post-enrollment; money page = `decision` |
| Product × persona | `{ product, persona? }` or `"all"`; **1 persona → 1 product** |
| Funnel monitoring | Site + per–content-type enforcement; completeness validator + write gates |
| Conversion journeys | `get_product_funnel` / analytics per SKU (inventory lists ≠ journey lists) |
| Page objectives | **Derived from stage** (`STAGE_OBJECTIVES`) + site stage targets — not freeform per-URL purpose strings |
| Agent steering | `funnel_classification` proposals (persona → product → stage); humans/reviewers decide |

Analytics do **not** prove stage-to-stage path flow (`stage_flow` unimplemented).

---

## 18. Lead-capture conversion stack

| Practice | Meaning |
|---|---|
| **Conversion event taxonomy** | Closed `conversion_name` catalog |
| **Schema-driven forms** | `form-settings` (identity) vs `form-appearance` (chrome) |
| **Rule-based personalization** | `form_overrides` |
| **Multi-channel / geo-conditional consent** | Marketing mandatory; SMS/WhatsApp geo-filtered — ≠ cookie CMP |
| **Multi-sink delivery** | Turnstile → PII-free ledger → CRM webhook outbox → GTM |
| **Identity reset on clone** | Wipe conversion/ecommerce fields on duplicate |

≠ ecommerce CTA tracking; ≠ funnel stage tags; ≠ cookie banner.

---

## 19. Portable site packs and dual-plane durability

**Git-backed portable content packs** with **dual-plane durability**:

| Plane | Holds | Practice |
|---|---|---|
| **Content GitHub** | YAML / registries | Bidirectional sync, auto-commit, webhook pull, conflict gates (**GitHub Sync** UI) |
| **GCS** | Media + runtime sidecars | Object store for ephemeral disks (**Cloud Sync** UI = bucket health — not where you commit pages) |

**Ephemeral installs:** VPS releases get a fresh `site_*` from `content:pull`; media/sidecars from GCS; deploy flushes unpushed content first.

**Restore granularity (honest):** entry-folder / section git restore; template reattach; session undo; proposal revert; page A/B; component schema versions — **not** one continuous backup appliance with one-click site/component restore.

**Play:** scaffold + `sites.yml` = fast local playground; production still needs the Node/Caxton engine, secrets, and usually GitHub + GCS. Inheritance is a soft dependency on a parent pack.

---

## 20. Ops

Atomic symlink releases on VPS, content write-pause during deploy, CLI (`check:sites`, `content:pull`, `ensure:registry`). Sync/GCS/restore detail lives in §19.

---

## 21. Runtime performance telemetry

Process-stats: CPU / request windows / JSONL → SQLite for staff ops views. Distinct from agent audit, diagnostics issues, and Sidequest queue health.

---

## 22. Media asset registry and responsive image pipeline

**DAM-lite**: per-site `image-registry.json`, pluggable Local/GCS storage, SHA-256 dedupe, tag-driven rendition presets, sharp WebP/AVIF **srcset**, vision + heuristic auto-tag, usage scan / validators, `UniversalImage` delivery, async optimize on Sidequest. SVG skipped by the responsive pipeline. Cross-link GCS durability in §19.

---

## 23. Education layer

Product pattern: **staff** see short always-visible framing + optional **Read more (advanced)**; **agents** get dense `warnings` / `side_effects` / `next_actions` with paths and non-effects. This document is recruiter prose — not CMS microcopy.

---

## 24. Deliberate refusals

We intentionally do **not**:

- Put page content in an app database as SoT
- Give agents a second write path that skips validation
- Treat a folder of files as a DAM, a content model, or a backup appliance
- Call form-over-preview “Word WYSIWYG” or freeform canvas layout
- Ship in-app feature flags instead of page YAML experiments
- Let agents allocate A/B traffic or flip Optimize for ads
- Invent conversion names / CRM tags / shared multi-product personas
- Claim stage-to-stage funnel path proof from page aggregates
- Mash the four webhook contracts into one word
- Equate GitHub Sync with the Cloud Sync (GCS) page
- Autoscale workers like Kubernetes for shared-YAML safety (we use leases + coalesce instead)
- Keep heavy optimize/index work on the web request path

---

## 25. Hiring-manager lens

Start with the **at-a-glance** one-liner and **architecture claims** in §1 — then dig into:

1. **Content as data** with a dual human/agent write path into Git  
2. **Schema-driven design system** + behavioral section contracts  
3. **Multi-agent orchestration** with gates, proposals, and write-and-return efficiency  
4. **Outbox-driven correctness** (debounce, coalesce, generations, leases)  
5. **Acquisition stack** — funnel objectives, ads-first measurement, lead conversion, page experiments  
6. **Operational honesty** — ephemeral disks, dual-plane durability, named non-effects  

**Primary references:** this file, [README.md](README.md), [mcp-server/README.md](mcp-server/README.md), [docs/blog/mcp-standards.md](docs/blog/mcp-standards.md), [docs/vps.md](docs/vps.md), [docs/multi-site.md](docs/multi-site.md), [AGENTS.md](AGENTS.md).
