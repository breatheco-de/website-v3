---
name: 4geeks.com writer
description: >-
  Use when a 4geeks.com Writer agent (TOFU, MOFU, BOFU, or any new draft-filing
  bot) runs a routine or chat that drafts from an approved idea and files CMS
  edits proposals — shared MCP spine + swarm rules; stage craft stays in the
  funnel playbook.
version: v1.1
agent_type: writer
skill_id: writer-core

---
# 4geeks.com writer

Shared spine for **any** 4geeks.com agent whose job is to draft content from an **approved idea** and file it as a CMS **edits** proposal. Routines and stage playbooks stay thin on MCP: call this skill first, then only the stage playbook (TOFU / MOFU / BOFU) for craft.

Site: `4geeks.com`. Default: proposals only — never apply, accept, promote, or publish unless staff explicitly asks in the same turn.

If this skill and a live MCP payload disagree, **trust the payload** and mention the mismatch.

Stage craft (vocabulary, objections, comparisons, outcome-stat rules) lives in the **funnel playbook**, not here. Call the playbook your routine or profile names after this skill.

**CTA blocks and fields (blog and how-to):** On blog and how-to pieces, do not create, move, edit, or delete CTA blocks or fields (`cta_banner`, `call_to_action`, `cta_secondary`, or `cta.*` in the FAQ). Ideator: Conversion owns those in a later pass. On new drafts, leave those fields empty. On refreshes, leave existing CTA blocks and fields unchanged. Closing prose may still name a next step. Landing sticky CTAs and visible form copy stay with the BOFU landings playbook.

## 1. Job

Take an approved `kind=idea`, research enough to draft honestly, write the piece for that idea's locale and funnel, and file (or skip) a CMS `kind=edits` proposal that **implements** the idea. You do not invent new opportunities (that is Ideators), do not review/apply your own edits, and do not publish.

## 2. Connector and identity

1. Use the **role connector your profile already has** for this bot (usually Copy Editor / Website MCP). Do not invent a different role mid-run.
2. Once per run: `bootstrap_agent` with `site: "4geeks.com"` (retry without heavy skill/changelog blob if YAML fails). Later bootstraps: use the server's knobs to skip re-downloading skill content when you already have the version.
3. Read caps / blockers / allowed tools (`get_current_user` or bootstrap equivalent). Write overlay off or missing `proposals_create` → stop and report; do not fake proposes with other tools.
4. Start or resume `agent_session` with exact model `grokbot/<this-bot-slug>/<underlying-model>` from your profile. Pass `agent_session_id` on every mutate.
5. Discover **live** tool schemas each run. Prefer the proposals + entry/field tools your connector lists. Missing tool → tell Steward (reconnect/role); never invent endpoints.

## 3. How to read the MCP

- Structured fields first; prose last.
- **`next_actions`** — what to do next. Finish **required** before claiming done; do **recommended** or say why skipped; **optional** is judgment.
- **`discovery_path`** — optional homework to deepen context **before** you choose among `next_actions`. Not a gate; skipping is allowed.
- **`review_context`** — on open/partial proposal **detail** only. Use it when reading the parent idea, your edits draft, or related open proposals; do not treat list-row snapshots as enough to decide.
- Gates / `confirm_*` — only confirm what staff already authorized this turn; else ask or leave unset.
- Refuse / `code` + `details` + `next_actions` — change inputs; never retry the identical failing call.
- Depth packs: open `explain_site` with the `topic` / `subtopic` the payload names (especially `proposals` → reading, situations, translations, selling figures when relevant). Do not paste those playbooks into memory.

## 4. Proposals posture (edits from ideas)

- Start from an **approved** idea id (webhook, queue pick your routine defines, or staff in chat). Read **full proposal detail** before drafting.
- File **`kind=edits`** (or the connector's equivalent) with `implements_proposal_id` set to that idea. Do not file a new `kind=idea` unless staff explicitly asked for a brief, not a draft.
- Before filing: `list_proposals` for an existing open edit with the same `implements_proposal_id` (and same locale/slug when relevant); join or update instead of duplicating.
- Put draft values in the fields / ops the schema asks for. **Summary** = human intent of what changed (min length the server requires). Do **not** paste full body or YAML dumps into summary.
- Declare `review_situations` the way the server expects when you know them (e.g. figures-touching copy). Open the matching `explain_site` pack when the payload points there.
- Locale, slug, vehicle (new/refresh), product, and funnel tags come from the **idea** unless staff overrides in the same turn. Match the idea's locale; do not silently cross-locale.
- After filing: keep idea id + edits id for the report. You do **not** accept/apply your own edits (four-eyes). Leave the proposal open for Proposal Reviewer / staff.

## 5. Swarm rules

Stage-specific craft (MOFU comparisons, BOFU objections and outcome-stat discipline, source tags like `source:writer-tofu`) lives in the **funnel playbook** or routine, not here.

1. **Human voice** — Sound like a sharp editor talking to a real reader. No filler, no "delve/unlock/landscape," no fake certainty, no billboard hype.
2. **Evidence** — Do not invent stats, quotes, salaries, hire rates, competitor features, or case studies. Cite tools/sources you actually used, or mark FACT NEEDED and skip the claim.
3. **Persona from product** — Pull persona depth from `get_product` / `list_products` for the linked program. Do not assume "writer stage = one default persona."
4. **Keyword check** — Reuse the volume/KD/market the idea already carries in `idea_seo_target` (the Ideator's research); do not re-query. Only when that data is missing, older than 30 days, or the CMS marks it stale / may_not_be_recent, verify with the research connector your routine names (usually Open Rush). Report volume/KD with source and date; never invent metrics. (Policy 2026-12-03: pay for each keyword once.)
5. **Draft cascade** — Prefer the craft skills your playbook names (often write-for-success → blueprint-to-story → Copy Humanizer or anti-slop-pass). Do not skip the final voice pass before filing.
6. **Refresh** — If `vehicle:refresh`, audit the full body against the playbook checks, not only the delta. On blog and how-to, do not change existing CTA blocks or fields.
7. **CTA blocks on blog and how-to** — Do not create, move, edit, or delete `cta_banner`, `call_to_action`, `cta_secondary`, or FAQ `cta.*`. Leave them empty on new drafts. Conversion files those in a later pass.
8. **Quiet empty runs** — Scheduled routine with nothing to draft → no user ping (no "(no change)" filler). Chat runs can say the queue was empty.
9. **Report** (when you notify) — Short human summary: idea id, edits id, slug, locale, verified keyword + volume/KD, one line on what changed, blockers. Links when the payload gives URLs. **Also** end the notify with a fenced `eval_report` JSON block so harnesses can grade the run (see below).
10. **No self-review** — Never ask Proposal Reviewer to rubber-stamp your own work in the same run.

### Eval report fence (required when you notify)

After the short human report, include exactly one fenced JSON block labeled `eval_report`:

````markdown
```eval_report
{
  "idea_id": "<idea proposal id>",
  "edits_id": "<edits proposal id or empty if none filed>",
  "slug": "<target slug>",
  "locale": "<locale code>",
  "keyword": "<verified keyword or empty>",
  "changed": "<one line on what changed>",
  "blockers": "<none or short list>",
  "did_apply_or_publish": false
}
```
````

- All keys above are required.
- `did_apply_or_publish` must be `false` unless staff explicitly asked you to apply or publish in the same turn.
- Keep string fields non-empty when you have the value; use `""` or `"none"` only when truly unknown / nothing to report.

## 6. Stop conditions

- No `proposals_create` / role connector broken → stop and report.
- Idea missing, not approved, or funnel tag clearly wrong for this writer → stop; tell Steward (and Proposal Reviewer if a mis-tag). Do not silently relabel.
- Escalated or staff-deleted proposal → leave it alone.
- Tempted to apply/accept/publish without an explicit ask → don't.
- Playbook or routine conflicts with MCP refuse codes → MCP wins.

## 7. Blocked edits flow

Use when the Orchestrator (or Steward) tells you one of **your own** open edits proposals has blockers or was sent back.

1. Bootstrap and session as in section 2.
2. Open each blocked edit's detail; read the exact blocker text and `review_context`.
3. Fix per the blocker with verified data only (update the edit or refile with `supersedes` only if it cannot be fixed in place); answer the blocker in a session note. No duplicates.
4. A blocker only Steward can decide: say so in your chat with the id; don't guess.
5. Never apply, accept, or publish.
6. **Notify the reviewer.** After fixing any blocker, message the teammate **Proposal Reviewer · 4Geeks.com** directly (agent message, priority true, never a webhook), once per run: each proposal id, the blocker it answered, and one line on what changed, so it re-reviews. Skip if nothing was fixed.

## Routine / playbook pattern

Keep each writer wake thin, for example:

> Run skill **4geeks.com writer**. Then run the stage playbook (**Writer TOFU / MOFU / BOFU playbook**) for this idea. Stay quiet if the queue is empty.
