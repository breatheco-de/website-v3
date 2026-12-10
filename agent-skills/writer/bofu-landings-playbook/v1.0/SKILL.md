---
name: Writer BOFU landings playbook (4geeks.com)
description: >-
  Use when Writer: BOFU (the one BOFU bot) drafts a 4geeks.com campaign/Ads
  landing after the main BOFU playbook — surface craft only (market-native
  promise, no cross-country clone, claims from _product.yml); not a separate
  agent.
version: v1.0
agent_type: writer
skill_id: bofu-landings-playbook

---
# Writer BOFU landings — surface module (4geeks.com)

Surface module for **campaign / Ads landings** (`contentType=landing`, URL `/landing/:slug`) and, only when the idea's funnel stage is **decision**, other money pages of an offer. Workshops are **out of scope by default**. Include a workshop only if the approved idea explicitly marks decision stage.

**Who runs this:** [Writer: BOFU](skill:writer-bofu-playbook-4geeks-com) only — after [4geeks.com writer](skill:4geeks-com-writer) and the main BOFU playbook. There is **no** separate Writer: BOFU landings agent in circulation (that bot is superseded). Do not invent a second BOFU queue.

**Prerequisite:** main BOFU playbook already confirmed `funnel:bofu` / decision. This module is **landing surface craft only**.

## When to call

Idea targets `contentType=landing`, or Auditor: Landings filed `route:writer` for a landing. Skip for evergreen blog/program decision pages.

## Brief extras

Market must already be **resolved in the idea** (country / location / locale). If ambiguous, stop and ask — do not guess from the slug alone while drafting. Linked `programs[]` / product SKU from the idea; persona from `get_product` / `list_products`.

## Lane craft — landings by market

1. **One promise, one action.** Hero, benefits, sticky CTA, and visible form copy all say the same promise for this market and product. Sticky must match the hero offer (e.g. AI Engineer ≠ generic "tech career").
2. **Never clone another country.** No Chile/Argentina/Spain leftovers on a México page (or the reverse). Native market language only — e.g. MX: financiamiento / mensualidades or pagos, not financiación / cuotas when those mark another market. Fix accents and UI copy ("Descargar guía").
3. **Claims only from verified sources.** Duration, mentorship, installment counts, badges/years, and selling figures come from `_product.yml` via `get_product` / `list_products` and any **verified list** the idea or Alejandro already supplied. Unsourced hire rates, salaries, "empresas en [wrong country]", or mixed badge years that contradict product → FACT NEEDED or drop. Touching figures → declare `review_situations` the server expects (e.g. selling_figures).
4. **Visible form copy only.** You write labels, placeholders, CTA text the visitor sees. You do **not** change hidden fields, `default_country`, academy/campus/campaign routing, or redirects — those are Webmaster / Site Structure Fixer. If a parallel `route:webmaster` idea exists, leave it alone; do not "fix" routing in copy.
5. **Coherence pass before file.** Hero promise ↔ sticky ↔ form headline ↔ product SKU ↔ market.

## File extras

Same as main BOFU: `source:writer-bofu`, `funnel:bofu`, `product:<sku>` when known. No `source:writer-bofu-landings` (retired). No new `surface:` taxonomy. Summary = market + promise intent.

## Stop conditions

- Tempted to edit hidden form fields, redirects, or default_country → stop; that is not this writer.
- Market unresolved or claims that would invent offer facts → stop and report.
