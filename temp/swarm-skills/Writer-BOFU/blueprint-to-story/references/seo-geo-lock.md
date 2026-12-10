# SEO / GEO lock

This skill may rewrite sentences. It may not empty a slot the formula already filled.

Source of the slots: `write-for-success` opening rubric and draft contract. If a spec from `ideal-article-formula` exists, H1, meta, FAQ questions, and the approved fact list win over taste.

## Slots that must survive the pass

| Slot | Rule after rewrite |
|---|---|
| H1 | ~60 characters. `tool-demo` — verb the reader will do + tool + job (`Run a team…`). `published-study` — population + metric + window. `explainer` — tool + category + job. Prefer a job over a system noun. |
| Meta | ~155 characters. Same promise + contrast. Demo meta names the cast. Study meta names N and two findings. No table-of-contents voice. |
| P1 definition | Item + category + job finished before P1 ends. On a product page, tool name in the first 20 words. On a study page, the study + population in the first 20 words. |
| Contrast | Rejected nearby category still in P1–P2 (`pile of generalist bots`, not a new enemy). |
| Specifics | ≥ 2 approved non-subject facts still in P1–P2 (counts, product, date window, named site). |
| Constraint | Who it is for, or the file ≠ decide rule, still stated. |
| Answer-first | P1+P2 still copy-pasteable as a standalone answer. |
| No CTA in P1–P2 | Links and banners stay out of the citation unit. |
| FAQ questions | Keep the user / PAA questions. Rewrite only the answers, from facts. |
| Internal links | Keep the cluster links the source already named. |
| Freshness date | Keep `Updated YYYY-MM-DD` on its own line. In prose prefer "mid-September" over repeating the ISO stamp. |
| Fact fidelity | Every number, name, and claim traces to the fact list. Unknown stays `FACT NEEDED`. |

## What "answer-first" allows

AIO lifts a definition sentence, not a scene. You may put the rejected scene in the same paragraph as the definition. You may not delay the definition until P2 so a story can go first.

Allowed shape depends on post type (see [post-types.md](post-types.md)).

`tool-demo`

`Running a team of {item} with different roles means {job}. Unlike {rejected-category}, you {constraint + cast}.`

Then P2 is the live proof beat.

`published-study`

`We compared {N} {units} of {population}. The study shows {headline} and {second finding}. Unlike {rejected method}, we {method constraint}.`

Then P2 is source, cut, and the work the reader no longer has to do.

Disallowed shape

`On a Tuesday the swarm filed 71 proposals…` then a definition in paragraph three.

Vendor anecdote opens can rank on some `vs` queries. They are not answer-first. Do not use them when the page also targets AIO.

## Tables

Keep a table when the reader must scan a roster, a vs-grid, or a decision. Rewrite cell prose into one-line jobs. Drop columns that only make sense inside the CMS (`accepted_entry`, YAML, profile slugs).

Kill a table when it only reprints P2 counts. A proof sentence is the ranking-safe, reader-first form.

## Headings

H2s stay in the 5–9 band from the section recipe. Rename them toward jobs (`How 4Geeks runs the crew`) and away from ontology (`What a team-by-role setup is`). Do not add a "Our story" or "A day in the queue" H2 to smuggle narrative.
