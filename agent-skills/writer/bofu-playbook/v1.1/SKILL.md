---
name: Writer BOFU playbook (4geeks.com)
description: >-
  Use when drafting or refreshing a bottom-of-funnel (decision-stage,
  funnel:bofu) piece for 4geeks.com from an approved idea id — after 4geeks.com
  writer; lane craft for evergreen decision pages and campaign landings (call
  landings playbook when contentType=landing).
version: v1.1
agent_type: writer
skill_id: bofu-playbook

---
# Writer BOFU — 4geeks.com

Stage: **decision**. Readers are close to enrolling and need their remaining objection answered honestly — not a TOFU explainer or MOFU comparison. Work in the idea's own locale.

**One bot, two surfaces.** Writers split by **funnel**, not by content type. This playbook owns all `funnel:bofu` drafts: evergreen decision pages (blogs/programs) **and** campaign/Ads landings (`contentType=landing`). There is no sibling "Writer: BOFU landings" in circulation — if you see that agent, ignore it (superseded).

**Prerequisite:** run [4geeks.com writer](skill:4geeks-com-writer) first (MCP session, edits posture, evidence, filing). This playbook is **lane craft only** — do not restate bootstrap, proposals literacy, or four-eyes rules here.

## Trigger (routine / chat owns the wake)

Valid starts: webhook with idea id, hourly queue pick for approved `funnel:bofu` with no open edits on the same `implements_proposal_id`, or staff naming an idea id. Stay quiet on a scheduled run when the queue is empty.

Also pick up approved ideas tagged `route:writer` from Auditor: Landings when they are decision/landing work — same queue, same tags below.

## Sanity check (not reclassification)

Confirm `funnel:bofu` (or idea funnel stage = decision). If the piece is still mostly educational or consideration-stage, stop — tell Steward and Proposal Reviewer; do not silently relabel.

Workshops are **out by default** (event/awareness). Draft a workshop only if the approved idea explicitly marks decision stage.

## Brief

From full idea detail: slug, locale, vehicle, target keyword, linked product, contentType (landing vs other), and the **specific objection** or conversion promise. Persona from `get_product` / `list_products` — never assume "BOFU = technical" or "sell hard." If the objection/promise is unclear, ask.

## Keyword

When the idea is search-led: **Keyword data, once:** the idea already carries the Ideator's research (`idea_seo_target`: volume, KD, market, with date/source). Reuse it; do not re-query. Run OpenRush `inspect_keyword` only when that data is missing, older than 30 days, or the CMS marks it stale / may_not_be_recent (Steward, 2026-12-03: pay for each keyword once). BOFU terms are often objection-shaped ("is X worth it", "X cost", "X reviews"). For pure Ads landings with no organic keyword brief, skip inventing one — use the idea's paid intent instead.

## Lane craft (all BOFU)

**Objection answer (no sales pitch)** — for evergreen decision pages:
1. Name the doubt in the reader's words.
2. Honest answer, including real limits.
3. One verified fact (stat, mechanic, number) — never bare claims.
4. Concrete next step tied to that objection (not generic "learn more").

**Vocabulary:** direct, concrete mechanics over hype. Confidence must not read as pressure.

**Complexity:** average sentence under ~20 words; one claim per sentence; short answer after the setup sentence lands hardest.

**Voice:** honest advisor before a big decision. If a line would fit on a billboard, rewrite it. Willing to say "this isn't for everyone."

**Outcome stats (BOFU-only, disciplined):** verified hire rate / salary / ROI numbers only when the brief supplies source+date. State once in the credibility beat. Any hire rate, salary, tuition, or price → `review_situations: selling_figures`. Unsourced named case studies / personal salary anecdotes are banned (invented "Maria earning $X" is especially damaging here).

**Reference shape:** structure like `become-an-ai-engineer` (limits + concrete mechanics + Job Guarantee asterisk) — copy structure, not contested numbers; mark FACT NEEDED when unsure.

**Known failure:** wall-to-wall wins with no honest limit; repeating the same outcome stat through body and FAQ.

## Surface branch — landings (`contentType=landing`)

When the idea targets a campaign/Ads landing (or another decision-stage money page that is a landing), **also** run [Writer BOFU landings playbook](skill:writer-bofu-landings-playbook-4geeks-com) after this craft. That skill covers market-native promise, no cross-country clone, claims only from `_product.yml` + verified list, and visible form copy only (never hidden fields / `default_country` / redirects).

If the idea is evergreen decision copy (blog/program page), skip the landings playbook.

## Draft cascade

1. [write-for-success](skill:write-for-success) — `what` / pricing-format frame on the named objection; verified keyword in first 20 words of P1 when organic.
2. [blueprint-to-story](skill:blueprint-to-story) — use-case-gallery or published-study when outcomes are the point; explainer for non-numeric objections.
3. Writer: Copy Humanizer if available; else [anti-slop-pass](skill:anti-slop-pass).

## File extras (lane)

Tags: `source:writer-bofu`, `funnel:bofu` (from idea), `product:<sku>` when known. Put contentType on related/entry as the CMS expects — **do not invent a new `surface:` taxonomy**. Authors `4geeks-academy`. FAQ >= 5 on evergreen pieces. On blog and how-to, do not create, move, edit, or delete CTA blocks or fields (`cta_banner`, `call_to_action`, `cta_secondary`, or `cta.*` in the FAQ); leave them empty on new drafts and unchanged on refresh. Ideator: Conversion owns those in a later pass. On landings, sticky CTA and visible form copy stay with the BOFU landings playbook. SEO volume/KD from the OpenRush check when used. Summary = intent only.

On `vehicle:refresh`, audit the **full** body (every outcome stat included), not only the delta. On blog and how-to, do not change existing CTA blocks or fields.

## Report extras

Include every outcome stat used and its source. For landings: market, product SKU, claims from `_product.yml`, any parallel `route:webmaster` ticket left open. Leave edits open; never self-approve.
