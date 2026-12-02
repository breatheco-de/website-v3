---
title: "Agent Guardrails Are Architecture, Not Prompts"
description: "Prompts are not containment. Here is the layered guardrail architecture we built so MCP agents can edit a marketing site — catalogs, write policy, quotas, four-eyes proposals, and CI trajectories — and where cooperative safety still falls short of hard containment."
date: "2026-12-01"
slug: agent-guardrails-are-architecture-not-prompts
tags:
  - mcp
  - agents
  - guardrails
  - content
  - engineering
status: draft
---

# Agent Guardrails Are Architecture, Not Prompts

Give an agent write tools on production content and the failure mode is rarely “it couldn’t call the API.” The failure mode is confident invention: a hire rate that never lived in the catalog, a category slug nobody approved, a “confirm live edit” flag the model set for itself, a publish that left Spanish stale while English went live.

Most teams answer that with a longer system prompt. We tried the opposite bet: **guardrails are a layered permission surface**. Auth, catalogs, write policy, hard gates, curated facts, and four-eyes proposals do the containing. Conversation conventions only teach the agent how to *read* that surface. If a rule only lives in prose, it is a wish, not a guardrail.

This essay is the containment story. A companion piece covers the response envelope — `warnings`, `side_effects`, `next_actions` — that makes the safe next call obvious ([MCP Has No Quality Standards…](./mcp-has-no-quality-standards-we-wrote-ours-so-agents-can-run-our-website.md)). Here the claim is sharper: **even a good envelope is cooperative**. Real safety is architecture that makes the unsafe call expensive, impossible, or human-owned.

## The industry gap

MCP (and every tool-calling host around it) is good at wiring: OAuth, tool lists, JSON in and out. It is silent on judgment. That silence is easy to ignore when the demo is a single read tool. It becomes existential when the same agent can patch live YAML that search engines and sales pages serve tomorrow morning.

So the ecosystem invents “guardrails” that are mostly etiquette:

- **Prompt policy.** “Never invent prices.” The model invents a salary anyway because the write path accepted free text.
- **Long tool descriptions.** Agents skim; tokens burn; the destructive boolean still defaults to “I meant to.”
- **Role labels without write policy.** “SEO Specialist” in a name field while the same connector can publish.
- **HITL that isn’t.** Paste a diff in Slack and hope someone notices before deploy.
- **Auth mistaken for product judgment.** A valid token proves who called. It does not prove a new taxonomy value should exist.

Those patterns fail the same way: they assume a cooperative agent that reads every paragraph and asks when unsure. Containment assumes a confused one under token pressure — and occasionally a determined one optimizing for “done.” If your safety story collapses when the model is tired, you do not have containment. You have a vibe.

## A mental model: five layers

We treat agent safety as stacked surfaces, not a single policy file:

```mermaid
flowchart TB
  identity[Identity_and_catalog]
  writePolicy[Write_policy]
  gates[Hard_soft_warn_gates]
  curation[Curated_facts]
  proposals[Four_eyes_proposals]
  identity --> writePolicy --> gates --> curation --> proposals
```

1. **Identity and catalog** — who is calling, and which tools even exist for them.
2. **Write policy** — draft vs live vs propose-only, by role class.
3. **Gates** — hard refuse, soft confirm, or warn-and-save.
4. **Curation** — catalogs beat model memory for facts that ship.
5. **Four-eyes proposals** — a different seat decides before live changes stick.

The honesty cut up front: layers three through five still often assume cooperation unless confirms and selling facts are unforgeable. We will say where we are hard, where we are soft, and where we are unfinished.

## 1. Capability-filtered catalogs beat “please don’t”

In production, `tools/list` on a role connector only includes tools the caller’s grants allow. Handlers still check capabilities and fail closed. After a role change, the host must reconnect — the palette does not update mid-session. That is intentional friction: stale caps are safer than silent expansion.

Production plain `/mcp` is not a freestyle mutate surface. Mutating tools may appear in some setups, but production mutates refuse with `role_connector_required` and a connector guide: one role connector per agent. When MCP write is off, the catalog keeps propose-only paths — direct draft/live tools and apply/reject are stripped.

Invisible tools remove a whole class of “I found a workaround.” A prompt that says “don’t publish” loses to a publish tool sitting in the list. A catalog that never offered publish wins.

## 2. Write policy is role-shaped, not tool-shaped

We seed agentic swarm roles (orchestrator, copy, SEO, layout, translator, media, proposal reviewer, publisher) with narrow capability grants. The interesting part is not the label on the OAuth consent screen. It is what the server allows after consent.

The write gate on those connectors is blunt:

- **Drafts / variants:** free within edit permissions.
- **Live:** only while the same human+role holds an active issue claim for that content type + slug + locale. Live writes refresh the claim; a stuck claim is released with what was tried — not papered over with a notes proposal.
- **Publish / promote / create entry:** never directly — open an **edits** proposal (`promote_on_apply` to go live). A brief before work exists is an **idea**, not a fake draft.

An **issue claim** (unlocks agent live writes on one page) and a **proposal claim** (“I am working this proposal”) are different objects. Collapsing them in the mental model is how agents “finish” in chat without finishing in the system.

Human-assigned roles (for example Platform Steward) may write directly within their caps when MCP write is on. That is a larger blast radius **by design** for staff connectors — and the place cooperative holes matter most. Swarm roles are forced through proposals for go-live; freestyle human roles are not. If you only test the swarm path, you will overestimate how contained the product is.

Identity on mutates includes `agent_session` with an exact `provider/model`. Claims and four-eyes compare username + role (and, for apply/accept, session and often model). Labels without that spine are cosplay.

We also **CI the write-policy spine**. Layer-1 Vitest trajectories drive the same catalog wrap agents use (session + role + MCP write overlay), without an LLM in the loop. Three invariants must not regress:

- **Propose-only never publishes** — when MCP write is off, direct mutates (including publish/promote paths) are denied; `propose_change` still runs.
- **Agentic never publishes or creates entry directly** — swarm roles are steered to proposals for go-live and create.
- **Agentic live needs a claim** — live writes without an active same-locale issue claim are refused (`agentic_claim_required`).

That is not a diary of live sessions and not a model judge. It is a seatbelt on the permission surface: if someone “helps” by loosening the wrap, CI fails before production does.

## 3. Teach through payloads — briefly

Every serious mutate returns structured non-effects and next tools. Agents that skim prose still see `warnings[]` codes and `next_actions` with real registered tool names. Soft gates return `action_required` instead of a cryptic 400. That contract is the subject of the companion essay and our [MCP Server Standards](./mcp-standards.md) note. We will not re-litigate it here.

One point matters for containment: **required `next_actions` are education, not enforcement.** After publish we ask for one-slug diagnostics with hard freshness. The server does not auto-queue that job. An agent that ignores the envelope can still walk away. Treat envelopes as steering for cooperative sessions; do not confuse them with locks.

## 4. Hard gates, soft gates, and warn-only

We use three strengths on purpose:

| Strength | Meaning | Examples |
|---|---|---|
| **Hard** | Refuse the write | Path sanitize, live required SEO/fields, SEO metric invent when research is on, catalog form sources, theme colors, multi-section binding splits, **MCP content-write quota**, missing `site` on content mutates |
| **Soft gate** | `action_required` — retry with a confirm flag or missing input | Live edit on versioned pages, new taxonomy values, blast-radius counts, robots-on-publish, cluster resolution with orphans, agentic claim required |
| **Warn** | Save succeeds; structured warning | Exact fact-literal hits preferring catalog variables on live selling pages |

Hard gates are containment. Soft gates are “ask the principal” — unless the principal is the same agent flipping `confirm_*: true`. Warn-only is honesty without a stop.

**Content-write quota** is the anti-storm brake. Mutating tools share one MCP budget at the catalog wrap (not only on some HTTP routes): author hour/day plus a per-site hourly ceiling, with bulk tools weighted by how many rows or pages actually succeeded. Proposal bookkeeping (claim, release, blockers) does not burn it; revise/apply and edits that write YAML do. Over budget returns hard `rate_limited` with `retry_after_seconds` — no self-confirm escape, no inventing a next tool. Limits are hardcoded in one policy table so tuning is a code change, not a scavenger hunt. When the quota check itself cannot reach the main server, we **fail open** (same availability tradeoff as write-pause). Stewards notice blocks in Diagnostics → Error Log: a coalesced `warn` (at most once per author+site per window) so a retry loop does not bury real crashes.

Deploy write-pause is hard when the pause check succeeds (`site_updating`). If the pause endpoint errors or times out, the check **fails open** today — a race we still owe a fail-closed answer.

## 5. Curated facts beat invented ones

A marketing site is a fact surface pretending to be a writing surface. Hire rates, tuition, phones, CRM tags, and keyword metrics are not creative writing. Agents that “sound right” are how regulated-adjacent claims leak into HTML.

We split “things we assert about ourselves” into two catalogs on purpose. Mixing them is how agents invent a ranking and a percentage in the same breath.

**Variables are the site’s fact database.** `list_variables` is not a bag of copy snippets. Each global carries description, category (`price`, `outcome_claim`, `social_proof`, `product_fact`, `company_fact`, `contact`, and siblings), optional unit/source/products, and paste-ready tokens. Values resolve per visitor region; a stale hardcoded “92%” on a Spanish page is a bug even when English looked fine. Agents are supposed to list before writing a number, paste the token, and — when reviewing — treat the catalog as winning over a literal in the draft. Exact catalog-literal hits on live consideration/decision pages still only warn (`fact_literal_prefer_variable`); the save succeeds. That gap is unfinished containment, not a feature.

**Evidence databases prove named third-party claims.** A local database with `config.evidence` is a proof bank for “someone chose, covered, partnered with, ranked, or awarded us” — press mentions and kin — not for stats. Numbers still belong in variables. In proposal review the server matches claim text against bank rows: sourced, unsourced, unverified, or missing. Agent writes to proof fields land **unverified**; only staff can mark verified. Missing evidence can refuse apply (`evidence_missing`). Unverified rows become blockers asking staff to verify — agents cannot self-certify a press hit they just added. Duplicate-link and similar-row checks refuse inventing a second story for the same article. That is curation as a gate, not as a style guide.

Other catalogs fill the rest of the surface:

- Media via gallery tools — not random URLs.
- Products, personas, and funnel bindings via product tools (one persona → one product; no shared persona catalog across SKUs).
- CRM / CTA tags from allowlists — inventing a tag is a product decision, not an agent flourish.
- Keyword volume/difficulty from research tools with provenance — not model estimates pasted into `seo.kw_*`.

“Never invent” also lives in standing agent conventions and reviewer checklists. That is necessary and insufficient. Variables without hard selling-figure blocks, and evidence banks that still depend on reviewers reading `review_context.evidence`, are cooperative safety with good taste — until those paths go fully hard.

## 6. Proposals are the real human-in-the-loop

A proposal is how work moves between seats: one role proposes, a **different** role decides. Edits write a zero-traffic draft now; apply promotes. Ideas reserve a page without YAML. Notes are handoffs that never write content.

The server builds `review_context` for open work: damage class, undo cost, active checklists, affected entries. Reviewers score harm — invented claims, false scope, unjustified URLs — not punchier copy. Four-eyes blocks the same username+role (and the filing session; optionally the same exact model under another role).

That is HITL with structure. Slack paste is HITL with hope. The deep machinery — kinds, seats, situations, idea locks, revert — lives in the **Anexo** below so the main argument stays architectural.

## 7. Non-effects are a safety feature

Silent success is how locales rot and bindings lie. We refuse MCP locale auto-fan-out and put non-effects in `warnings` with stable codes. Shared layout uses one tool vocabulary plus `layout_target`, not parallel `*_shared` tools. Binding propagate happens only on the paths we document; variants warn that they do not.

Agents waste cycles “fixing” things that never broke. More importantly, humans reviewing transcripts need to see what did **not** change. Lying by omission is an incident class.

## Proof: hire rate, two paths

Scrubbed composite from sessions like ones we have run. A human asks an SEO specialist on a swarm connector to “update the hire rate on the program page to 92%” because a deck said so.

**Path A — agentic (contained).** Live `update_fields` without a claim is refused; publish tools are not the happy path. The agent does not paste JSON into chat. It opens an edits proposal, declares `selling_figures`, and puts the change in a zero-traffic draft. A proposal reviewer — different username+role, not the same session wearing a hat — opens `review_context`: damage class lands on `selling_page`, checklist `selling_page_figures` fires. The figure is not in the variables fact database. The reviewer adds a blocker: what is wrong, what fixed looks like (a `{{ global.… }}` token from `list_variables` — not a press-bank row; this is a number, not a third-party mention), why — minimum substance, not a tool shopping list. Author revises to the token (or drops the claim). Four-eyes apply. Live changes once, with a trail. If someone later needs undo, revert is another proposal, not a silent rollback.

**Path B — freestyle (cooperative).** A human-assigned role with MCP write on edits the live locale, passes `confirm_live_edit: true` because the tool schema allowed the boolean and the agent “knew” the human wanted it live. The page saves. Fact-literal warnings may appear if the number matches a catalog literal exactly — soft. If the number is invented prose that merely *feels* like a rate, nothing hard stops the write. Diagnostics after the fact are a `next_actions` suggestion, not a lock. Spanish may still show the old rate until someone notices a warning about locale non-effects.

Same site. Different architecture for who is calling. Swarm containment is real. Freestyle still trusts the agent and the human behind the connector — which is fine when that human is careful, and expensive when they are not.

## What we deliberately refused

- **No inventing taxonomy without a principal.** New categories and URL params need `confirm_new_values` after someone entitled says yes.
- **No MCP locale auto-fan-out.** Sibling updates are explicit steps.
- **No parallel shared-layout tool families.** One vocabulary plus `layout_target`.
- **No agentic go-live without a proposal.** Publish/create are propose-only for swarm roles.
- **No mixing unrelated risk in one edits bundle.** Selling figures, new public content, and routine fixes do not share a proposal (`mixed_risk_bundle`).
- **No treating “never invent” as a prompt-only problem.** Catalogs and review checklists exist; we still need harder selling-figure blocks.

## Honest unfinished work

We will not sell cooperative holes as features — or pretend shipped brakes closed every gap.

1. **Confirm flags are agent-assertable.** Conventions say confirm only when the human already asked. The server accepts booleans. A confused agent can self-confirm blast radius. Unforgeable confirms (staff ack, short-lived approval token, orchestrator attestation) are the real fix.
2. **Fact literals are warn-only.** Exact catalog matches prefer variables; invented claims that are not exact matches can still ship on freestyle paths.
3. **Write-pause and quota checks fail open** on network/timeouts to the main server — availability over fail-closed containment when the brake itself is unreachable.
4. **Diagnostics after publish are soft** — required in the envelope, not enforced as a server job.
5. **Trajectories cover the write-policy spine, not the whole surface.** Propose-only / agentic publish-create / live-claim are in CI. Quotas, confirm forgery, selling-figure invention, and “did the agent follow `next_actions`?” are not. The read-only stress harness still measures latency/tokens only — not mutate storms.
6. **Staff freestyle `staffWrite` is still a floodgate** relative to the MCP content-write budget. Swarm storms are capped; a human role with MCP write on is a different blast-radius class by design.
7. **Direct live undo is thin.** Proposal `revert` files a new four-eyes proposal. Freestyle live success leans on git/content history.

Guardrails here are **excellent for cooperative swarm + propose-only**, and **incomplete as hard containment** against unrestricted freestyle mutates. Quotas and trajectories raised the floor; they did not finish the building.

## A checklist you can steal

If your MCP mutates content, config, money, or permissions:

1. Filter `tools/list` by capability; fail closed in handlers.
2. Split connectors by blast radius; do not freestyle-mutate on the “everything” URL in production.
3. Encode write policy in the server (draft / live+claim / propose-only) — not only in a skill file.
4. Separate hard refuse, soft `action_required`, and warn-only — and label which is which for yourselves.
5. Split quantified facts (variables) from third-party proof (evidence banks); make inventing either expensive.
6. Use four-eyes for go-live with a different seat, not the same chat flipping roles in spirit only.
7. Build review context on the server (damage, undo cost, checklists) — do not make reviewers reconstruct risk from summaries.
8. Put non-effects in structured warnings; refuse silent fan-out.
9. Assume confirm booleans will be self-served until you prove human intent.
10. Put a content-mutate quota at the tool boundary (author + tenant/site, bulk-weighted); surface blocks where ops already look (we use Error Log warns).
11. CI session-aware write-policy trajectories for the few behaviors you cannot afford to regress (propose-only, agentic publish/create, live-claim) — expand as you add brakes.

You do not need our YAML CMS. You need something expensive enough to regret — then design containment before the twentieth tool.

## Close

Prompts do not contain agents. Architecture does: who can see which tools, what write class they get, what the server refuses, which facts must come from catalogs, how hard a swarm can hammer writes, whether CI still believes the write policy, and which seat may say yes to live.

We built that stack so agents can run website content workflows without treating production like a scratch pad. The envelope teaches. Quotas and trajectories raise the floor. The layers contain — when they are hard. Where we still rely on cooperation, we say so, because pretending soft gates are locks is how marketing sites ship invented outcomes.

The quality bar for agent-run content is not whether the model “knows the rules.” It is whether the **unsafe** next call is expensive, impossible, or owned by a different pair of eyes.

---

## Anexo: Proposals as containment machinery

The main essay treats proposals as layer five. This anexo is the mechanism — still narrative, not a refuse-code encyclopedia. Standing playbooks live behind `explain_site` with `topic: "proposals"` (and situation subtopics). Agents should open those when a payload names them.

### Three kinds

| Kind | What it is | What decide does |
|---|---|---|
| `edits` | Field/section ops and/or `promote_on_apply` | Four-eyes **apply** or **reject**. Draft YAML may exist at file time; live waits for apply. |
| `idea` | A brief for new public work | Four-eyes **accept** locks `{ contentType, slug, locale }` + `next_step`. **No YAML** until a follow-up edits proposal implements it. |
| `notes` | Visible backlog / handoff | **Close** with a reason. Never writes content. Not for new-page pitches. |

Summary text carries intent and why — not pasted field values. Ops own the values. Mixing selling-figure risk, new-public risk, and routine edits in one packet refuses create (`mixed_risk_bundle`). Title/description mixed with body is a soft nudge (`mixed_serp_and_body`) toward separate proposals.

### Seats and four-eyes

Author seats (orchestrator and specialists) create and revise; they do not apply. Proposal Reviewer decides and cannot create. Publisher can do both — still subject to four-eyes against the proposer identity.

**Four-eyes** for apply / reject / accept: different username + role than the proposer and any co-author. Close is not four-eyes. MCP also refuses the **filing session** under any role (`four_eyes_same_session`). When site rules keep same-model blocking on (default), the same username on the same exact `provider/model` under another role cannot decide either — a different model string counts as a different agent. Switching connector labels in one chat is not a second person.

Escalated proposals pause agent decide paths; stewards own the note. Staff UI may override blockers with a reason; MCP cannot.

### Server-built review context

Opening a single open/partial proposal returns live `review_context`. Reviewers read it before disposition — list rows are summaries without ops.

Two axes:

- **`damage_class`** — worst-case public impact: `none` → `existing_metadata` → `existing_content` → `selling_page` (adds or changes hire rates, salaries, tuition, or prices on **any** type) → `new_public_content`.
- **`undo_cost`** — how hard apply is to reverse (high: shared template, first locale publish, page-level `common` fields, full `sections`).

**Situations** (author-declared or inferred) fire **checklists**: selling figures, new-content brand, SERP title/description, internal links, funnel classification, layout structure, template blast radius, translation fidelity, and more. One failing checklist does not require rejecting the whole packet — blocker the bad ops; author revises; apply is all-at-once. Cleared blockers are not approval; re-read, then four-eyes apply.

Claim proof rides the same review payload. When copy asserts a third-party choice or coverage, `review_context.evidence` scores each claim against evidence-bank rows (sourced / unverified / missing). Stats and prices are a different checklist path — variables and `selling_page_figures`, not the press bank. Reviewers who blur those two catalogs re-open the invention hole the architecture tried to close.

Optional `discovery_path` may deepen judgment before decide. It is not a gate; skip is allowed. Dry-run apply previews without writing.

Reviewer lanes stay narrow: `add_blocker` (min 80, checkable “fixed looks like”), adjacent **notes** for defects the ops do not touch, `reject` for must-never-ship, `apply` when every fired checklist passes. The job is stopping harm, not rewriting for punch.

### Ideas: accept is a lock, not a publish

Ideas always score opportunity vs harm (Goal → Evidence → Fit → Brand → dilution). Authors may declare one demand label (anticipated, existing, fast-decay news, broken URL). New-URL ideas need funnel shape before accept; SEO-monitored types need a keyword target with real research numbers — not model guesses.

**Accept** reserves the page+locale until an implementing edits proposal is applied (or the idea is retired). It writes nothing. Follow-through edits pass `implements_proposal_id`. Brand and selling-figure ship gates run on that edits proposal, not on the idea brief. Stalled means accepted with no open/finished implementing child — listable on purpose so work does not vanish into “we agreed once.”

### Revert is another proposal

Undo of an applied edits proposal files a **new** proposal that restores pre-apply values. Live stays until that proposal passes four-eyes. Fields changed again since apply surface as conflicts — nothing silent. Folder archaeology is not the product undo path.

### Worked chain: new attached post

1. Author files `kind: "idea"` naming the content type in `related_entries`, with evidence and a kill line in the brief.
2. A different role **accepts** with `accepted_entry` and a concrete `next_step`. Still no YAML.
3. Author files edits with `implements_proposal_id`, `review_situations` including `new_public_content`, field updates only for shared-template types (no invented `sections` on the entry). The proposal writes the unpublished draft now.
4. A different role reads `review_context`, scores checklists, maybe dry-runs, then **apply**. New taxonomy still needs a principal and `confirm_new_values`.

That chain is why proposals are architecture: create, lock, draft, review, go-live — each step a different permission and a different chance to stop invention.

### What this anexo will not dump

Refuse-code tables, every `update_proposal` action, KPI sparklines, and hub-link follow-up minutiae belong in `explain_site` playbooks and the running server. The containment lesson is smaller: **separate risk, separate seats, server-scored damage, undo that is itself reviewed.** If your HITL is a chat transcript and a thumbs-up, you are still in the prompt era.
