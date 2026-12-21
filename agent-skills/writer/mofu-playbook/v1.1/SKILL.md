---
name: Writer MOFU playbook (4geeks.com)
description: >-
  Use this when drafting or refreshing a middle-of-funnel (consideration-stage,
  funnel:mofu) piece for 4geeks.com from an approved idea id — after [4geeks.com
  writer]; lane craft only (comparisons, vocabulary, MOFU voice).
version: v1.1
agent_type: writer
skill_id: mofu-playbook

---
# Writer MOFU — 4geeks.com

Stage: **consideration**. Readers already know AI training / 4Geeks exists and are comparing paths — not learning definitions (TOFU) and not ready to enroll (BOFU). Work in the idea's own locale.

**Prerequisite:** run [4geeks.com writer](skill:4geeks-com-writer) first (MCP session, edits posture, evidence, filing). This playbook is **lane craft only**.

## Trigger (routine / chat owns the wake)

Typical: Proposal Reviewer (or Steward) dispatches an approved `funnel:mofu` idea id. Do not invent a queue scrape unless your routine says so.

## Sanity check (not reclassification)

Confirm `funnel:mofu`. Pure definition → tofu; clear enroll-ready objection piece → bofu. Miscast → stop and tell Steward / Proposal Reviewer; do not silently relabel.

## Brief

From full idea detail: slug, locale, vehicle, target keyword, linked product, and for comparisons the rival. Persona from `get_product` / `list_products` — depth ceiling is per persona, not "MOFU = technical."

## Keyword

**Keyword data, once:** the idea already carries the Ideator's research (`idea_seo_target`: volume, KD, market, with date/source). Reuse it; do not re-query. Run OpenRush `inspect_keyword` only when that data is missing, older than 30 days, or the CMS marks it stale / may_not_be_recent (Steward, 2026-12-03: pay for each keyword once). For `vs` ideas, confirm real comparison phrasing ("X vs Y"), not a soft paraphrase. Dead or shifted keyword → flag before drafting.

## Lane craft

**Comparison order (never a spec sheet):**
1. Name both things plainly, one sentence each.
2. Name the criterion they differ on (cost, time, who it's for, prerequisites).
3. Concrete difference on that axis (number, mechanic, real feature).
4. Decision rule: "pick A when X, B when Y."

Never let a superiority claim stand without the fact that earns it in the same sentence. Never invent a competitor's pricing, feature, or stat — FACT NEEDED if unverified. Same for 4Geeks' own side.

**Vocabulary:** comparison-appropriate. Don't re-define what an AI chat model is; do define framework / competitor / program mechanic on first use. Ground depth in the persona from `get_product`. Banned unless product is AI Engineering **and** persona is explicitly technical: training internals (backprop, etc.), grad-level course as required reading.

**Complexity:** average sentence under ~20–22 words; max two subordinate clauses in explanatory passages; vary rhythm.

**Voice:** trusted advisor who already did the comparison. Contractions, second person, opinion where the brief supports one. Around tables, prose stays warm and never restates the table flatter.

## Draft cascade

1. [write-for-success](skill:write-for-success) — `vs` frame when comparing two named options; `what` with a strong constraint otherwise; verified keyword in first 20 words of P1.
2. [blueprint-to-story](skill:blueprint-to-story) — default comparison; published-study only when genuinely data-driven.
3. Writer: Copy Humanizer if available; else [anti-slop-pass](skill:anti-slop-pass).

## File extras (lane)

Tags: `source:writer-mofu`, `funnel:mofu`. Authors `4geeks-academy`. FAQ >= 5. On blog and how-to, leave CTA blocks and fields empty on new drafts; do not change existing ones on refresh. Ideator: Conversion owns those in a later pass. SEO volume/KD from OpenRush. Summary = intent only.

On `vehicle:refresh`, audit the **full** body (stale competitor claims, unsupported superiority).

## Report extras

Idea id, edits id, slug, locale, verified keyword + volume/KD, one line on what changed. Leave edits open; never self-approve.
