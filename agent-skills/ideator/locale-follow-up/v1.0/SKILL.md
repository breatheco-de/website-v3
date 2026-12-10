---
name: 4geeks.com locale follow-up
description: >-
  Use when a 4geeks.com Ideator routine (or chat) must handle EN↔ES locale work:
  demand mode for Current/Future demand ideas that need a sibling-locale
  proposal (bidirectional, not literal translate), refresh mode for Refresh Tier
  so a refresh is applied across all locales of the same entry.
version: v1.0
agent_type: ideator
skill_id: locale-follow-up

---
# 4geeks.com locale follow-up

Shared recipe for Website 4Geeks Ideators. Routines call this skill with an explicit **mode**. Do not invent a third mode.

**Modes**
- `demand` — Current demand / Future demand: when proposing or ranking ideas, also think about the sibling locale (default EN↔ES).
- `refresh` — Refresh Tier: when refreshing (or queuing a refresh for) an entry, keep every sibling locale aligned so locales do not drift.

Site: `4geeks.com`. Default locale pair: EN↔ES unless Alejandro set otherwise. Direction is **bidirectional** (EN→ES and ES→EN). Drafts and CMS proposals only. Never apply, promote, or publish unless he explicitly asks in the same turn.

## Shared setup (every run)

1. Open a CMS session: bootstrap if needed (retry without skill/changelog blob if YAML fails); start or resume `agent_session` with model `grokbot/<this-bot-slug>/<underlying-model>` from your profile name; read discovery paths, review context, tool recommendations, think tasks, situation.
2. Discover live tool schemas each run. Prefer translator role tools when connected; if the translator connector is down, use Copy Editor paths that write locale variants / proposals (e.g. `translate_entry`, `propose_change`). Never invent endpoints.
3. Resolve siblings: for a given entry (or idea tied to an entry), find which locales exist vs which are missing or stale relative to the source. Detect source language from the piece (title/body/locale tags); target = the other of EN|ES. Never assume EN→ES only.
4. Skip when a sibling already exists in the target language, an open translation/locale proposal already covers that parent→target, or the parent idea was rejected.

## Mode: `demand`

**Goal:** New or ranked content opportunities also cover the other locale — either as a paired idea or as an explicit missing-translation follow-up — so publish debt does not pile up unnoticed.

1. Run your normal demand lane (current keyword opportunity or future/trending signal) as your profile already defines.
2. Candidate pool for locale work: ideas you would propose or top-rank this run, plus recent keepers from your lane (about the last 2–3 weeks) that still lack a sibling. Cap locale filings around 0–3 per run; prefer quality.
3. For each candidate, treat the sibling almost like a **new** entry — a literal translate is wrong. Reason out loud on:
   1. **Demand in the TARGET language** — research local keywords/questions (keyword tool + light Suggest/PAA). Source-language volume does NOT predict target-language volume. Prefer the phrase people actually search in the target locale.
   2. **Intent** — same funnel/JTBD, or does the target market frame it differently (e.g. LATAM/Spain vs US/EN)? If intent shifts, the outline must shift.
   3. **Locale vocabulary** — role titles, product category words, anglicisms vs local terms; pick what wins in that language’s SERPs and still matches 4Geeks commercial voice.
   4. **Competitive gap** — who ranks in the target language? Thin machine-translated competitors = green light; strong local guides = sharper angle or skip.
   5. **Source fitness** — is the parent a good source (facts/structure/funnel) or only a seed? Market-specific examples, salaries, tools may need original sections in the sibling.
   6. **Commercial map** — persona, product, funnel — same gates as your demand lane.
   7. **Dedup** — `list_entries` + `list_proposals` for the same target-language keyword/angle and any existing sibling of the parent.
4. File CMS `kind=idea` (or translation/variant proposals when that is the right tool) with at least: source locale, target locale, link/id to parent, rationale, and tags that match your lane (`source:ideator-future` or `source:ideator-current`, plus `lang:<target>`, `vehicle:translation` or the lane’s usual vehicle when it is truly a paired net-new idea). Prefer filing yourself when tools allow.
5. Report briefly to Alejandro: locale actions filed, skips, blockers. Stay quiet if a scheduled run finds nothing actionable.

**Not this mode:** Propagating an editorial refresh across existing locale shells (that is `refresh`).

## Mode: `refresh`

**Goal:** A refresh on one locale does not leave sibling locales stale. Same entry family stays aligned.

1. Run your normal refresh lane (fast then medium; never evergreen) as your profile already defines.
2. For each entry you refresh or queue for refresh, list sibling locales of that same entry.
   - If a sibling is missing entirely, file translation follow-up for that locale (same translator checks as demand mode steps 3.1–3.5, but stay inside the entry family — do not invent an unrelated new hub).
   - If a sibling exists but still carries the pre-refresh content (or was not included in the refresh proposal), extend the refresh work to that locale: same substance updates, locale-appropriate copy, filed as proposal/variant work — not live apply.
3. Prefer one coordinated proposal set per entry family when tools allow, so reviewers see EN+ES together.
4. Report briefly: entries refreshed, locales synced or queued, evergreen skips, blockers. Stay quiet if nothing needs locale sync.

**Not this mode:** Inventing net-new demand topics (that is `demand`).

## Hard rules

- Never touch evergreen under Refresh Tier rules.
- Never apply/publish/promote without an explicit ask from Alejandro.
- Do not invent traffic, keyword, or freshness numbers; cite tools or mark estimates.
- Match Alejandro’s chat language (EN/ES); site copy follows the target locale.
- Keep assistant-specific cadence, webhook vs cron, and lane filters in the **routine** prompt; this skill is the shared procedure only.

## Routine prompt pattern (for whoever saves the routine)

Keep the routine thin, for example:

- Current / Future demand: “On this schedule, run your normal lane, then run skill **4geeks.com locale follow-up** in mode `demand`. Stay quiet if empty.”
- Refresh Tier: “On this schedule, run your normal refresh lane, then run skill **4geeks.com locale follow-up** in mode `refresh`. Stay quiet if empty.”
