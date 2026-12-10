---
name: write-for-success
description: >-
  Use when writing or rewriting a page so the opening and structure match the
  baked-in success formula for Google US/EN and Google AI Overviews. Triggers
  include write for success, write the ideal article, apply opening formula, P1
  P2 10/10, spec+draft, draft from spec, and rewrite this article to rank. Does
  not need a research run to start.
version: v1.0
agent_type: writer
skill_id: write-for-success

---
# Write for Success

Standalone writer. The formula is in this skill. Do not stop for a missing spec or research folder.

`winning-article-research` refreshes the formula when the SERP moves. `ideal-article-formula` is an optional blueprint. Neither is required at write time.

Source of the baked-in frames — 2026-09-17 AI-agent cluster, Google US/EN + Google AIO, 22 coded openings. Valid cells were `what` (n=7 high / page_1) and `vs` (n=6 all / page_1). Other intents use the same opening rubric plus the section recipes; they are not claimed as statistically valid cells.

Read [references/formula.md](references/formula.md), [references/opening-rubric.md](references/opening-rubric.md), [references/section-recipes.md](references/section-recipes.md), [references/draft-contract.md](references/draft-contract.md). Copy [assets/article_draft.template.md](assets/article_draft.template.md).

## Before starting

Collect (ask if missing):

1. **Target** — product or topic, one intent (`what` / `vs` / `how-to` / `alternatives` / `use-cases` / `pricing`), rival if `vs`.
2. **Authority tier** — `high` / `mid` / `low`. Default `low`.
3. **Facts we can print** — category noun, job-to-be-done, constraint (local, self-hosted, paid, non-technical, …), at least two specifics (platform, price, date, previous name, billing unit). Do not invent the rest.
4. **Mode** — `draft` (default), `opening-only`, or `rewrite` (user pasted a draft).
5. **Optional spec path** — if present, use its title, H2 map, FAQ questions, and P1/P2. If absent, generate those from this skill.
6. **Output dir** — default `/home/workdir/artifacts/write-for-success/<run-id>/`.

## Process

### 1. Pick the frame

From [references/formula.md](references/formula.md):

- `what` — `{Item} is a {category} that {job}. Unlike {rejected-category}, it {constraint}. Name {specific-1} and {specific-2}.` Definition-first. Contrast still lands in P1. Low/mid sites do not use an IBM one-liner with no constraint.
- `vs` — `{A} is a {category-A} for {who-A}; {B} is a {category-B} for {who-B}. Pick {A} when {constraint-A}, {B} when {constraint-B}.`
- any other intent — same five-point opening as `what`, then the matching section recipe. Say in the draft notes that the body recipe is extrapolated.

If a spec exists and its frame conflicts with the rubric, the rubric wins.

If a newer `formula_patterns.csv` is passed and its matching cell is valid (`n ≥ 5`, not `insufficient`), prefer that cell's `opening_frame`. Otherwise keep the baked-in frames.

### 2. Write P1 and P2

Original sentences. Fill only user facts. Hit all five rubric points in [references/opening-rubric.md](references/opening-rubric.md). Tool name in the first 20 words of P1. No CTA. No competitor sentence.

Score immediately. If opening_quality is below 10 and the missing points were available from the fact list, rewrite before the body. If a fact is missing, ship with an honest score and `FACT NEEDED` in the body — never pad P1–P2 with invented numbers.

Quotable sentence = one sentence copied from our P1 or P2.

### 3. Write the page

5–9 H2s from [references/section-recipes.md](references/section-recipes.md). Do not clone a competitor outline.

- Title ~60 characters — tool + category + job
- Meta ~155 characters
- One CTA after the mechanism or comparison H2, never in P1–P2
- FAQ only from user-supplied PAA or obvious intent questions; answers from facts only
- Date the freshness lever (price, version, integration count)
- Unknown values stay `FACT NEEDED`

### 4. Self-check (reject if any is true)

- Definition finishes after P1
- Tool name missing from the first 20 words of P1
- A specific in P1–P2 was not on the fact list
- CTA in P1–P2
- Authority is `low` and the opening is a high-tier slogan with no constraint
- Any number, star count, or quote you cannot point to the user or an optional spec

### 5. Rewrite mode

1. Extract the pasted P1+P2 and code them
2. Show the 7 fields and opening_quality
3. Rewrite only what fails the rubric and the section recipe
4. Keep true body facts; do not improve them with invented specifics

## Outputs

| File | Required |
|---|---|
| `article_draft.md` | yes except `opening-only` |
| `draft_score.csv` | yes |
| `opening_only.md` | only if `opening-only` |

## Hard rules

- No SERP calls unless the user asked to refresh the formula via `winning-article-research`.
- No invented prices, stars, traffic, or quotes.
- Do not claim the draft will rank or get an AIO citation.
- One target page per run.
- Label evidence as Google US/EN + Google AIO, never cited by LLMs globally.
