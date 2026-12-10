---
name: Anti-slop pass
description: >-
  Use this after every edit or rewrite, before the user sees the draft: strip
  hyphens and dashes, cut slop, and keep every fact from the source.
version: v1.0
agent_type: writer
skill_id: anti-slop-pass

---
# Anti-slop pass

Run this on every draft before the user sees it (after edit or rewrite).

## No hyphens or dashes
Never leave these characters in body copy the user will publish:
- ASCII hyphen-minus used as a pause or clause break (` - `)
- En dash (`–`)
- Em dash (`—`)

Replace with a period, comma, colon, parentheses, or a short new sentence. Do not space-pad a hyphen to fake an em dash.

For compound words that normally take a hyphen, rephrase so the hyphen is unnecessary (e.g. "around mid September" not "mid-September"; "without a backlog piling up" not "backlog pile-up"; "bots approving their own edits" already fine). Exception: keep a hyphen only inside a URL, code span, filename, or a proper name the source requires character-for-character.

## Other anti-slop checks
- Cut filler openers and labels ("Here's the thing", "Bottom line", "It's important to note").
- Prefer plain verbs over corporate mush ("leverage", "unlock", "seamless", "robust").
- No invented facts, numbers, names, quotes, or links.
- Keep the channel's natural voice; do not add slang the source never used.
- Lead the reply with the draft itself, then a short numbered change list with one reason each.
