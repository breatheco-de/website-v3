---
name: blueprint-to-story
description: >-
  Use when converting an SEO or GEO adequate article blueprint into
  reader-friendly copy matched to post type (tool-demo, published-study,
  explainer, comparison). Triggers include blueprint to story, humanize the
  draft, reader friendly copy, storytelling without sacrificing SEO, voice pass,
  GOOD vs BAD copy, tool demonstration vs salary study, and story pass after
  write-for-success.
version: v1.0
agent_type: writer
skill_id: blueprint-to-story

---
# Blueprint to Story

Last writer in the ranking chain. `write-for-success` (and an optional `ideal-article-formula` spec) produce a page that can be cited. This skill makes that page readable without undoing the citation unit.

Do not research. Do not invent facts, prices, counts, quotes, or case studies. Do not move definition, contrast, or the two specifics out of P1–P2.

Read [references/post-types.md](references/post-types.md) first, then [references/seo-geo-lock.md](references/seo-geo-lock.md), [references/voice-moves.md](references/voice-moves.md), and [references/good-vs-bad.md](references/good-vs-bad.md). Copy [assets/story_pass.template.md](assets/story_pass.template.md) when you need a written score.

## When this runs

Collect (ask if missing):

1. **Source draft** — the SEO/GEO-adequate article (spec+draft, `article_draft.md`, or a pasted blueprint).
2. **Fact list** — every number, date, product, role name, and link already approved. Nothing else may appear.
3. **Post type** — `tool-demo` / `published-study` / `explainer` / `comparison` / `use-case-gallery` / `news`. If unset, classify from [references/post-types.md](references/post-types.md) and say which type you picked.
4. **Mode** — `story-pass` (default, rewrite the draft) or `compare` (score two drafts and say why one reads better).
5. **Output dir** — default `/home/workdir/artifacts/blueprint-to-story/<run-id>/`.

If the source fails the opening rubric (definition not finished in P1, tool name missing from the first 20 words, fewer than two approved specifics, CTA in P1–P2), stop and send it back to `write-for-success`. Do not "fix SEO" here by adding facts.

## Process

### 1. Lock the citation unit

Copy P1, P2, H1, meta, FAQ questions, and every approved specific into a scratch list. Those slots stay filled. You may rewrite the sentences. You may not drop a slot.

P1–P2 must still score 10/10 on the write-for-success opening rubric after the story pass. See [references/seo-geo-lock.md](references/seo-geo-lock.md).

### 2. Pick the spine for that type

Do not reuse the tool-demo spine on a study, or the study spine on a tutorial. Map the source onto the spine in [references/post-types.md](references/post-types.md). Do not add a new H2 just to hold the spine.

`tool-demo` (the worked Grok Bot crew page): job → rejected scene → live proof → loop → steal the shape → failure mode → decide rule. Loop is not optional set-dressing: it is one approved unit of work walked step by step (idea → draft → review → ship or reject), not a description of the loop in the passive voice. A sentence like "a specialist files it, a different role decides" describes the loop without walking it — that does not satisfy this beat. If the fact list has no walkable example, mark the beat `FACT NEEDED` in `story_pass.md` rather than papering over it with a generic sentence.

`published-study` (salary / labor / corpus pages): headline finding → corpus and method → why this cut → the tables → limits → how to use the numbers.

If a section is only architecture ("three layers", "KPI snapshot", "kind × status matrix") on a demo, fold it into the matching beat. If a study hides N and method behind a narrative scene, pull both into P1–P2.

### 3. Rewrite in the spoken register

Apply the moves in [references/voice-moves.md](references/voice-moves.md). Hard swaps from the worked pair:

| Cut | Keep |
|---|---|
| orchestrator, swarm, capo, layout, seats | coordinator, crew, team, job, lane |
| CMS proposals, live YAML, accepted_entry | change requests, shared queue, what goes live |
| four-eyes, username + role | a different person decides |
| 2026-09-17 snapshot, Light KPIs | around mid-September, the queue held |
| profile slugs (copy_editor) | plain job names |
| an orchestrator-plus-specialists layout | each bot owns one clear job |

One metaphor family per page. On the worked pair the family is crew / lane / queue / file / decide / ship / eyes. Do not mix that with orchestra, swarm, and architecture in the same draft.

### 4. Place the credibility beat in P2

The beat changes with type. The rule does not: one early sentence that names the win, then stop repeating it.

- `tool-demo` — a live operation. “4Geeks already runs that crew… 71 change requests, 51 finished, 16 rejected, 4 open. That’s the win.” This is why the reader follows the rest of the tutorial.
- `published-study` — scale + method + payoff. “We compared 4,000 job posts. These are the skills that show up most, and what those skills pay.” The N is the specific. The method sentence is the constraint. The finding is the definition of the page.

Never reprint the same four counts in P2, a body table, and the FAQ unless a later section is a *different cut* of the data.

### 5. Teach, then check

Each H2 does four things, in order:

1. Name the job of the section in the H2 itself (`How 4Geeks runs the crew`, not `What a team-by-role setup is`).
2. One short scene or rule in verbs.
3. The table or list only if the reader must scan a roster or a decision.
4. A "you should now see" or "steal this" closer — one sentence.

Do not open a body H2 by restating the P1 definition. Do not close one by restating it either — a closer states a decision rule or points at what comes next, never a list-back of what the section just said (`"That's the pattern: named roles, one queue..."` fails this — it just re-lists the section). No two closers in the same draft may open with the same template (`That's the X:` twice is a reject) — vary the sentence shape every time.

### 6. Story upgrades that stay fact-safe

Use only facts already on the list. Pick the upgrade list that matches the type.

`tool-demo`

Required — checked in §7, these are not style taste:

- Walk one approved unit of work through the loop (idea → draft → review → ship or reject) inside the "how it runs" H2. No invented ticket titles. Naming the roles who do each step is not the same as walking the step — walk one thing through all four stages.
- Put the working example before the abstract roster.

Also apply:

- Give the two review biases names and opposite pull (opportunity eye vs harm eye).
- Address `you`. The reader is assembling a crew.
- End by pointing at the next owned article, not a second definition.

`published-study`

- Put N, window, and population in P1. Put source and cut rules in P2.
- One sentence on the work the reader no longer has to do (“compared 4,000 posts so you do not have to”).
- Headline finding before any chart that needs a scroll.
- A limits paragraph (what the corpus is not). That is honesty, not a hedge essay.
- Do not cast researchers as heroes and do not invent a candidate named Maria.

Banned on every type: invented anecdotes, fake names, simulated Slack threads, padded FAQs, extra CTAs in P1–P2, slogans that drop the category noun, borrowing the other type’s proof.

### 7. Self-check (reject the pass if any is true)

- Opening_quality dropped below the source score.
- A specific in P1–P2 was not on the fact list.
- Tool name left the first 20 words of P1.
- Internal implementation leaked (YAML, slugs, staff-only UI names) unless the user marked those as print-safe.
- A table restates P2 counts with no new cut.
- Two bots or two sections still share a lane.
- CTA landed in P1–P2.
- You added a story H2 that clones a competitor outline or breaks the 5–9 H2 cap.
- `tool-demo` and the "how it runs" H2 never walks one approved unit of work through idea → draft → review → ship or reject — it only describes the loop in general terms.
- A closer restates the content of its own section, or two closers in the draft open with the same template.
- A cast card names a job with no concrete detail a stranger couldn't guess, or drops the "must not" half.
- Four or more sentences in a row run under ~8 words each, or a paragraph strings three or more clauses together with semicolons standing in for a list.
- A generic intensifier ("it works", "real throughput", "healthy") shows up with no specific from the fact list in the same sentence to earn it.

## Compare mode

When the user hands two drafts (as in the worked GOOD vs BAD pair):

1. Score both openings with the five rubric points.
2. Tag each body section as spine beat, architecture dump, proof, or leak.
3. Write a short verdict using the language in [references/good-vs-bad.md](references/good-vs-bad.md).
4. Produce one story-pass draft that keeps every GOOD lock and applies the upgrades in §6.

## Outputs

| File | Required |
|---|---|
| `article_draft.md` | yes for `story-pass` |
| `story_pass.md` | yes — what changed and what was locked |
| `compare.md` | only for `compare` |

Do not claim the new draft will rank or get an AIO citation. The job is readability on top of a page that already qualifies.
