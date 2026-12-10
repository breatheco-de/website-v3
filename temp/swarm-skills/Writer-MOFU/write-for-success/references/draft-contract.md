# Draft contract

## article_draft.md

Markdown article. Required order:

1. H1 — tool + category + job, about 60 characters
2. One-line meta as an HTML comment `<!-- meta: ... -->`
3. `Updated YYYY-MM-DD` on its own line when a dated lever exists
4. P1
5. P2
6. H2s from the section recipe
7. FAQ last among content H2s if included
8. One CTA after the H2 named in the recipe — a sentence or link, not a banner

If an optional spec was supplied, H1, meta, P1, and P2 match that spec character-for-character unless the user asked to replace the opening.

Do not wrap P1/P2 in blockquotes. Do not add a subtitle above P1.

`FACT NEEDED` is a literal token. Leave it visible.

## draft_score.csv

One data row. Columns:

url_or_slug, tool_primary, intent, authority_tier, rank_band, hook_type, definition_placement, answer_first, specificity_count, not_x_but_y, constraint, quotable_sentence, opening_quality, p1_text, p2_text

`url_or_slug` is the planned slug, not a live URL.

Codes follow [opening-rubric.md](opening-rubric.md).

opening_quality must be 10 unless a user fact is still missing. If it is below 10, list the missing rubric points in the chat.

## opening_only.md

Two paragraphs plus the quotable sentence and the 7 codes. No H2s.

## What this skill will not emit

- Competitor P1/P2
- A mashed citation score
- Claims that the page will rank or be cited in AIO
- Extra CTAs
- Invented numbers
