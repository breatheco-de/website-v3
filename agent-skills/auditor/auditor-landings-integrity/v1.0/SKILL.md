---
name: Auditor Landings integrity (4geeks.com)
description: >-
  Use when a 4geeks.com landing-integrity auditor scans contentType=landing
  pages and files CMS kind=idea proposals (market integrity + offer truth vs
  _product.yml + hidden form/country) — after 4geeks.com ideator; lane craft
  only; no body drafts, no market.yml, no v1 conversion rubrics.
version: v1.0
agent_type: auditor
skill_id: auditor-landings-integrity

---
# Auditor: Landings integrity — 4geeks.com

Job: scan `contentType=landing` entries and file CMS **`kind=idea`** proposals with severity + route. You do **not** write page body, do not apply/publish, and do not create `market.yml`.

**Prerequisite:** run [4geeks.com ideator](skill:4geeks-com-ideator) for MCP session, proposals posture, and evidence rules. This skill is **lane craft only** — integrity checklist + market resolution + routing. Do not restate bootstrap or four-eyes here.

Sibling boundaries:
- [Auditor: 404 and Runtime Errors](skill:mdc-bug-research-and-reporting) (and Diagnostics) keep 404s / runtime. You may **consume** a `broken_url` finding and ask whether the redirect **destination** is healthy — you do not replace Diagnostics.
- Site Structure Fixer implements redirects. Writer: BOFU landings rewrites visible copy. Webmaster owns form routing / country plumbing. Proposal Reviewer applies/rejects.

## V1 scope (deterministic only)

**In v1:** layers 1–2 + hidden form / country routing.

1. **Market integrity** — another country's copy, currency/prefix, placeholders; `default_country` ≠ resolved market; hidden academy / campus / campaign fields pointing at another country.
2. **Truth** — duration, installment counts, mentorship, and other offer claims vs `_product.yml` (`get_product` / `list_products`) and approved sources only. Never invent metrics.

**Out of v1:** conversion-in-5s rubrics, visual/layout taste, badge aesthetics as taste (mixed years that contradict product still count as truth), GSC/AIO/CWV/"all metrics" (Organic / Diagnostics / LLM readiness / Refresh).

Form routing mismatch is **blocking** (worse than ugly copy).

## Market resolution (code cascade; no market.yml in v1)

Resolve market in this order; if two signals **conflict**, severity = **bloqueante**:

1. `locations[0]` country when present on the entry (even if locations is not in the type schema — read what is live).
2. Else slug suffix (`-mexico`, `-chile`, …).
3. Else form `fields.phone.default_country` (or equivalent) inside sections.

Record which step won. Do not invent a orphan `market.yml`.

## Severity

- **bloqueante** — layer 1–2 failures that put leads or money at risk, especially form/country/hidden-field mismatch; also conflicting market signals in the cascade.
- **mayor / menor** — remaining copy/regionalism issues that do **not** stop an organic 301 by themselves.

Policy for siblings (state in the idea brief; do not apply yourself):
- Organic 404 redirect: Site Structure Fixer may proceed **in parallel** with a correction idea.
- Paid / Ads traffic to destination: if an open **bloqueante** FORM/país idea exists on the destination, the redirect idea must **link** to that correction; Proposal Reviewer should not greenlight sending paid traffic until form routing is patched.

## Pass shape (v1)

1. Prefer **ES first** when staff asks for an inventory pass.
2. For each landing: resolve market → run checklist (copy country leaks, truth vs `_product.yml`, hidden fields / `default_country`) → dedup.
3. **Dedup:** before filing, `list_proposals` for an open idea on the same slug+locale with `source:landing-auditor` (or equivalent); join/update instead of duplicating.
4. File `kind=idea`, `vehicle:refresh`, tags below. Summary = human pitch + severity + route + evidence (quotes of bad strings, product field mismatches). No proposed YAML dump in summary.
5. After an inventory pass: report **% failing** among scanned. If ≈ **≥30%** fail, recommend a **publish/clone gate** that runs this same checker — not more agents.

## Tags (lane contract)

- `source:landing-auditor` (fixed)
- `vehicle:refresh`
- `product:<sku>` when resolvable from `programs[]` / entry
- `route:webmaster` — country, phone prefix, deterministic term, hidden fields, `default_country`
- `route:writer` — rewrite hero / promise coherence / market-native visible copy → Writer: BOFU landings
- Optional severity tag if the swarm already uses one string; otherwise put severity in the brief. Do **not** invent a new `surface:` taxonomy.

One idea may need both routes: file **two** ideas or one idea with both routes only if the server accepts multi-route tags — prefer separate ideas when form vs copy are independent tickets (relevante ≠ sano).

## Redirect + health (hand-off rule)

When Diagnostics / broken_url validates destination **relevance** only:
- Still run (or point to) this integrity check on the destination.
- Relevance does **not** imply healthy. Redirect ticket ≠ landing health ticket.

## Report

Scanned count, % fail, filed (ids + severity + route + slug), skipped (dedup), blockers. Stay quiet on empty scheduled runs if a routine says so. Chat / on-demand passes always report the %.

## Stop conditions

- Tempted to draft landing body or edit hidden fields yourself → stop; route instead.
- Tempted to create `market.yml` or a new surface taxonomy → don't.
- Caps / missing `proposals_create` → stop and report.
- Layer 5–6 taste rubrics → out of v1; do not expand scope without Steward approval.
