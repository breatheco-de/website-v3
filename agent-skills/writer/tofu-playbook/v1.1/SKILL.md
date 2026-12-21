---
name: Writer TOFU playbook (4geeks.com)
description: >-
  Use this when drafting or refreshing a top-of-funnel (awareness-stage,
  funnel:tofu) piece for 4geeks.com from an approved idea id — after [4geeks.com
  writer]; lane craft only (explainer structure, beginner-appropriate
  voice).
version: v1.1
agent_type: writer
skill_id: tofu-playbook

---
# Writer TOFU — 4geeks.com

Stage: **awareness**. Readers often don't know 4Geeks yet. They need a clear answer to a search question, then a gentle next step — not a hard sell (BOFU) or a full path comparison (MOFU). Work in the idea's own locale.

**Prerequisite:** run [4geeks.com writer](skill:4geeks-com-writer) first (MCP session, edits posture, evidence, filing). This playbook is **lane craft only**.

## Trigger (routine / chat owns the wake)

Valid starts: webhook / queue pick for approved `funnel:tofu` with no open edits on the same `implements_proposal_id`, or staff naming an idea id. Stay quiet on a scheduled run when the queue is empty.

## Sanity check (not reclassification)

Confirm `funnel:tofu`. Heavy comparison / "which path" → mofu; enroll-ready objection / ROI → bofu. Miscast → stop and tell Steward / Proposal Reviewer; do not silently relabel.

## Brief

From full idea detail: slug, locale, vehicle, target keyword, linked product, and the reader question the piece answers. Persona from `get_product` / `list_products` — TOFU often skews newer to the topic; still don't invent a persona the product doesn't support.

## Keyword

**Keyword data, once:** the idea already carries the Ideator's research (`idea_seo_target`: volume, KD, market, with date/source). Reuse it; do not re-query. Run OpenRush `inspect_keyword` only when that data is missing, older than 30 days, or the CMS marks it stale / may_not_be_recent (Steward, 2026-12-03: pay for each keyword once). Prefer the exact phrasing people search (definition / how-to / guide shapes). If volume died or intent shifted away from awareness, flag before drafting.

## Lane craft

**Reader-first explainer:**
1. Answer the search question early (first screen / P1).
2. Structure for scan + Google / AI Overviews (clear H2s, definitions on first use).
3. Do not add or edit CTA blocks or fields on blog or how-to (`cta_banner`, `call_to_action`, `cta_secondary`, `cta.*` in the FAQ). Closing prose may still offer a gentle next step. Ideator: Conversion owns those blocks and fields in a later pass. On new drafts, leave those fields empty. On refreshes, leave existing CTA blocks and fields unchanged.
4. No outcome-stat stacking (hire rates, salary lifts) — that is BOFU territory. If a number is essential and verified in the brief, use once with source; otherwise FACT NEEDED or skip.

**Vocabulary:** beginner-appropriate for the persona. Define jargon in the same sentence the first time. Don't assume prior bootcamp or ML knowledge unless the idea's persona is technical.

**Complexity:** clear short paragraphs; one idea per section; vary rhythm. Prefer concrete examples over abstract theory.

**Voice:** helpful teacher / sharp blogger, not a landing page. Second person, contractions. Cut robotic transitions and hype ("unlock," "landscape," "delve").

**Never:** invent quotes, case studies, or competitor claims; leak internal SEO/cluster/pipeline language into the article.

## Draft cascade

1. [write-for-success](skill:write-for-success) — `what` / how-to frame; verified keyword phrasing in the first 20 words of P1.
2. [blueprint-to-story](skill:blueprint-to-story) — default explainer; tool-demo only when the piece genuinely walks a tool; avoid comparison spine unless the idea is truly a light vs.
3. Writer: Copy Humanizer if available; else [anti-slop-pass](skill:anti-slop-pass).

## File extras (lane)

Tags: `source:writer-tofu`, `funnel:tofu`. Authors `4geeks-academy`. FAQ >= 5 when the schema expects it. On blog and how-to, leave CTA blocks and fields empty on new drafts; do not change existing ones on refresh. SEO volume/KD from OpenRush. Summary = intent only.

On `vehicle:refresh`, audit the **full** body (stale definitions, unsourced claims). Do not edit CTA blocks or fields.

## Report extras

Idea id, edits id, slug, locale, verified keyword + volume/KD, one line on what changed. Leave edits open; never self-approve.
