# Worked pair — what the good draft actually did

This pair is a `tool-demo`. Do not copy its spine onto a `published-study`. For type rules see [post-types.md](post-types.md).

Source pair: `How to Run a Team of Grok Bots with Different Roles` (good) vs `How to Build a Grok Bot Team by Role` (bad). Same facts, same date, same roster, same 71 / 51 / 16 / 4. The good page is not more complete. It is more spoken, and it places proof where a reader can use it.

Use this file as the pattern library. Do not copy sentences onto a different topic.

## Title and meta

Good H1 names a job the reader will do (`Run a team… with different roles`).
Bad H1 names a build artifact (`Build a Grok Bot Team by Role`).

Good meta finishes the cast: one job each, a coordinator on top, a separate person who decides what goes live.
Bad meta lists the outline: orchestrator, specialists, how many bots, roles table.

Keep the good shape. Job in the H1. Cast + constraint in the meta. Not a sitemap.

## Opening

Good P1 = definition + rejected scene + cast + constraint, in that order, all before P1 ends.
Bad P1 = compound noun (`orchestrator-plus-specialists layout`) + rejected scene + "shared review gate."

Good P2 = "it already runs" + file ≠ decide + the four counts + the win clause.
Bad P2 = setup advice mixed with an ISO-dated CMS dump of the same four counts.

Both openings can score 10/10 on the rubric. Only the good one is a thing you would say to a teammate. That is the gap this skill closes.

## Section order

Good

1. How 4Geeks runs the crew (proof + roster + loop)
2. How many Grok Bots do you need? (steal the shape)
3. Keep roles from overlapping
4. Keep one shared truth
5. Opportunity eye vs harm eye
6. FAQ

Bad

1. What a team-by-role setup is (layers)
2. Split roles (roster with slugs)
3. How many bots
4. Source of truth (YAML kinds table)
5. Four-eyes
6. How 4Geeks runs it (KPI appendix)
7. FAQ

Move the working example before the abstract model. Put steal-the-shape next. Put the failure mode after the reader has a crew to protect. Keep FAQ last.

## Roster table

Good column: `What they actually do`.
Bad column: `One-line job` plus a footnote of slugs.

Good rows stay outside the CMS. Bad rows name `copy_editor, content-editor, content_optimizer, layout_editor` and "Personal capo bots."

When a roster table is required, write the good column. Hide implementation names unless the user marked them print-safe.

## Shared-truth section

Good lists three flavors in spoken English — Idea, Edits, Notes — each with a one-line purpose and a decide verb.

Bad adds a three-column table with `accepted_entry (no YAML)` and "Live YAML does not change until…"

The kinds are ranking-useful. The YAML is not. Keep the kinds. Drop the internals.

## Proof placement

Good spends the 71 / 51 / 16 / 4 once in P2 as a punchline, then once in the FAQ as a callback.
Bad spends them in P2, in a KPI table, in a by-kind breakdown, and in the FAQ.

One early punchline plus one FAQ callback is the cap.

## FAQ voice

Good answers are the rule in one or two sentences.
Bad answers add extra ontology (`Free live writes collapse the single source of truth`).

Match the good density. The FAQ is for PAA and skimmers, not a second body.

## What to steal from good, then push further

Already in good — steal these every time:

- Job-first H1
- Spoken P1 with the rejected pile in the same breath as the definition
- Proof as a win clause, not a dashboard
- File ≠ decide said in human words
- Roster in plain jobs
- Opportunity eye / harm eye as opposite pull
- "Steal the shape, not the full roster"

Push past good, still fact-safe:

- Walk one unit of work through the loop inside the "how it runs" H2 (file → decide → ship or reject) without inventing a ticket title.
- Give each H2 a one-line "you should now see" closer. Good already does this once; use it on every teaching H2.
- Cut any leftover process noun that survived (`change request` is fine; `proposal kinds` is optional; `four-eyes` is a reject).
- Do not reprint the four counts in a body table.
- Keep cluster links, but put them once at the bottom of the FAQ, not as a mid-page pillar recap and again at the end.

## Quick verdict template

When scoring a pair, write four lines:

1. Rubric — did both openings keep the five slots?
2. Register — which draft a teammate could read aloud?
3. Placement — is proof a punchline or an appendix?
4. Leak — which internals would only make sense to staff?

If (1) is a tie and (2)–(4) favor one draft, that draft is the story winner. Rewrite toward it, then apply the "push past good" list.
