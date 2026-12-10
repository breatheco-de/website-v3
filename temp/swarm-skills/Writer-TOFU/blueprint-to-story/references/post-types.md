# Post types

Search intent (`what` / `how-to` / `vs`) is not the same as post type. Intent decides which slots the formula must fill. Post type decides what the reader must believe in the first 12 seconds, and which spine you write after that.

Pick one type before you touch voice. If two types fit, pick the credibility engine the page actually has facts for. Do not fake a study when you only have one in-house queue. Do not fake a demo when you only have a spreadsheet.

## How to classify

Ask two questions:

1. What must the reader believe before they keep going?
2. What approved fact can carry that belief?

| If the answer is | Type |
|---|---|
| This already runs, here is the crew, steal the shape | `tool-demo` |
| We did the grind, here is the finding, here is how we built it | `published-study` |
| This thing is X, not Y, for this constraint | `explainer` |
| Pick A when / pick B when | `comparison` |
| Here are the jobs people hire it for | `use-case-gallery` |
| This shipped / changed on this date | `news` |

The worked GOOD/BAD pair is `tool-demo`. A “software developer salaries” page that opens on 4,000 compared jobs is `published-study`.

## `tool-demo` (micro-tutorial with a live proof)

**Reader promise:** I can copy this setup.
**Credibility engine:** a named operation that already ships work. Not a hypothetical, not “imagine a team.”
**P1 job:** name the method + reject the nearby failure + name the cast/constraint.
**P2 job:** the live proof beat, then why the reader should keep reading the steps.
**Spine:** job → rejected scene → live proof → loop (one unit of work) → steal the shape → failure mode → decide rule.
**You-address:** yes. The reader is assembling the thing.
**Proof placement:** one in-house result early. “4Geeks already runs that crew… 71 / 51 / 16 / 4. That’s the win.”
**Do not:** open on architecture layers, CMS internals, or a KPI appendix. Do not write "we studied N teams." You did not. Do not describe the loop only in the passive voice ("a specialist files it, a different role decides") when the fact list has a concrete unit of work you could walk step by step instead — walk it.

H1 shape: verb the reader will do + tool + role/job.
Meta shape: cast + the file ≠ decide constraint, not a table of contents.

## `published-study`

**Reader promise:** someone already did the expensive counting; here is what to do with it.
**Credibility engine:** scale + method + headline finding in that order, all from the fact list.
**P1 job:** declarative result. What was compared, what the study is, the headline the page will show.
**P2 job:** how it was built (source, cut, window) and the time it saves the reader. Why this cut, not a scrape of job boards with no method.
**Spine:** headline finding → corpus and method → why this cut is useful → the tables the reader came for → limits of the study → how to use the numbers.
**You-address:** light. “You can make X with these skills” is allowed when the table supports it. Do not pretend the reader is running the study.
**Proof placement:** the N (jobs, rows, postings) is the opening specific, not a buried methodology H2.
**Do not:** start with a tool-demo crew scene. Do not invent a day-in-the-life of a developer. Do not hide method until the footer. Do not dress a 40-row spreadsheet as “we compared 4,000” unless 4,000 is on the fact list.

H1 shape: population + metric + window (`Software developer salaries in the US, 2026`).
Meta shape: N compared + the two findings the page will show.
Opening frame (fill only with approved facts):

`We compared {N} {units} of {population}. The study shows {headline finding} and {second finding}. Unlike {rejected method}, we {method constraint}.`

That still hits definition (this is a study of X), contrast (not a scraped listicle / not unofficial averages), two specifics (N + window or source), constraint (what the cut includes), answer-first (P1+P2 is the abstract).

## `explainer` (`what is`)

**Credibility engine:** a clean category noun plus a constraint the page can defend.
**Spine:** definition (already in P1) → how it actually runs → what it is not → jobs → pricing shape → who should start.
**Do not:** open on “we already run this on our site” unless that specific is on the fact list and the query is not a pure definition query. AIO still lifts the definition sentence, not the demo.

## `comparison`

**Credibility engine:** two constraints the reader can use to pick.
**Spine:** head-to-head table → one H2 per axis → pick A when / pick B when.
**Do not:** a tool-demo walkthrough of your own stack unless the page is “how we migrated,” which is a different type.

## `use-case-gallery`

**Credibility engine:** each card is job + trigger + outcome. No fake case studies.
**Spine:** who this is for → 4–6 jobs → when not to use it.

## `news`

**Credibility engine:** the date and what changed.
**Spine:** what shipped → who it affects → what to do now → links to the durable explainer.
**Do not:** stretch a changelog into a tutorial or a study.

## Shared bans across types

- Do not switch types mid-draft to make the page “more story.”
- Do not borrow the other type’s credibility engine. A demo without a live queue is a tutorial with no proof. A study without N and a method is an opinion piece.
- The five opening slots still fill. Only the *contents* of those slots change with type.
- Still no invented N, quotes, or scenes.
