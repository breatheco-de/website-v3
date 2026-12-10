# Voice moves

Write as if a competent teammate is explaining the setup at a whiteboard. Not a spec. Not a recap blog.

## Register

- Verbs before architecture nouns. Run, file, decide, ship, reject, own, overlap, watch.
- `you` for the reader assembling the crew. `they` for the bots. Do not say "one" or "the user" unless you are naming a staff-tool step.
- Short sentence after a long one. The short one is the win, the rule, or the warning. Do not run four or more short sentences (under ~8 words) back to back — that reads as a bullet list wearing a period, not spoken register.
- Do not chain three or more clauses with semicolons to avoid writing a list. If a sentence needs semicolons to hold a sequence together, it is a list — write it as one, or split it into separate sentences.
- One idea per paragraph. If a paragraph names a cast, a loop, and a metric, split it.
- Plain job labels. "Proposal Reviewer decides the queue" beats "decide seats stay separate from create seats."

## Metaphor family

Pick one family from the fact list and stay inside it.

Worked family for the Grok Bot crew page: crew, lane, queue, file, decide, ship, eyes.

Do not also call the same thing a swarm, an orchestra, a layout, a box, and a capo crew.

If the source mixes families, keep the one that maps onto reader verbs and delete the rest.

## Cast cards

A role line is job + outcome + what they must not do, plus one concrete detail a stranger to the system couldn't guess from the job title alone (what it watches for, what it never invents, the one thing it flags). A card with no such detail is a title wearing a sentence — go back to the source and pull the detail out, or cut the row rather than pad it.

`Blog Writer — Turns accepted ideas into draft blog changes; does not push them live.`

Not

`Blog Writer — Turns accepted content ideas into blog edit proposals; does not apply them live`

and not a slug list (`copy_editor, content-editor, content_optimizer`).

If two cards say the same job, merge them in the prose even if the source listed both.

## Proof beat

Pattern: where + when + counts + what the counts mean.

`4Geeks already runs that crew on the website — and it works. … around mid-September the shared queue held 71 change requests with 51 finished, 16 rejected, and only 4 still open. That’s the win: real throughput without a backlog pile-up or bots approving their own edits.`

The last clause is the story. The numbers earn it. Do not leave the numbers without the clause.

## Failure scene

Overlap and self-approval are the two scenes this cluster already has evidence for. Write them as scenes the reader can picture, still without new facts.

`Two bots that both “own SEO,” both “write the blog,” or both “fix the homepage” will overwrite each other.`

`Zero rejects usually means nobody is watching for harm.`

Do not invent a named incident.

## Opportunity eye vs harm eye

When the source already has a four-eyes rule, keep the opposing-bias frame. It is the one story device that also encodes the constraint.

- Opportunity eye (proposer) — is this worth shipping?
- Harm eye (reviewer) — does it invent facts, break SEO, steal a lane, or go live with no trail?

Same goal, opposite pull. Do not turn them into mascots.

## Words to prefer / avoid

Prefer: crew, lane, job, queue, file, decide, ship, live, win, pile-up, stranger, steal the shape.

Avoid unless print-safe on the fact list: orchestrator, swarm, capo, layout, seats, YAML, `accepted_entry`, four-eyes, KPI, snapshot, profile names, staff UI internals.

Avoid ungrounded: "it works", "real throughput", "healthy", "seamless", or any intensifier repeated with nothing new attached the second time. If the claim is true, the fact list already has the number that proves it — put that number in the same sentence, or cut the intensifier.

ISO dates stay in the `Updated` line. In body prose, a human window ("around mid-September") is enough when the exact day is not the point.

## Rhythm tests

Read P1, P2, and each H2 opener aloud. Fail the pass if any of these are true:

- You cannot tell who owns the job after one sentence.
- A sentence has two hyphens of jargon in a row (`orchestrator-plus-specialists layout`).
- The first body H2 defines the same thing P1 just defined.
- A paragraph would only make sense to someone who already works in the CMS.
- Four or more sentences under ~8 words run in a row anywhere in the draft.
- A sentence uses two or more semicolons to string together what is really a list.
