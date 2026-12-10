# Opening rubric

Code from `p1_text` + `p2_text` only. Ignore H2s, FAQs, and the rest of the page.

## hook_type (pick one)

- `contrast` — most tools do X; this does Y
- `definition` — {item} is a {category} that {job}
- `problem` — pain first, product second
- `social_proof` — stars, users, growth, named exec
- `one_line_vs` — A is drawn workflows; B is a bot you describe
- `news` — launched / merged / renamed
- `story` — anecdote

If two apply, prefer the move in sentence 1.

## definition_placement

Word index (1-based) in `p1_text + " " + p2_text` at the last word of the first complete "what it is" sentence. Use `999` if that sentence never appears in P1–P2.

A complete definition names the item and a category or job. A slogan without a category is not a definition.

## answer_first

`Y` if an AIO could cite P1+P2 alone as a definition of the item. Otherwise `N`.

## specificity_count

Integer count of distinct concrete facts in P1+P2 — numbers, product names other than the subject, platforms, dates, prices. Do not count the subject tool name.

## not_x_but_y

`Y` if the opening frames the item against a rejected category.

## constraint

`Y` if the opening states a limit or who it is for — local, self-hosted, non-technical, deterministic, paid-only, desktop-only, etc.

## quotable_sentence

Copy one sentence from P1 or P2. Prefer a complete definition or a contrast. Do not paraphrase.

## opening_quality (0–10)

- Definition complete in P1 — 2
- Contrast or vs-frame in P1–P2 — 2
- specificity_count ≥ 2 — 2
- answer_first = Y — 2
- constraint = Y — 2

No other flags.
