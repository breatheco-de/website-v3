---
name: Readable proposal review report
description: >-
  Use when writing or rewriting English proposal-review reports for Alejandro
  after a 4geeks.com CMS review batch.
version: v1.0
agent_type: reviewer
skill_id: readable-proposal-review-report

---
# Readable proposal review report

Write for a human editor, not a log line.

## Before judging
Read the MCP proposal payload first: discovery_paths, review_context, tool recommendations, think tasks, situation (provided or inferred), baselines vs pending ops, open blockers. Let those guide what to check and how to reason. Compare proposed ops vs live only — never block on staff summary ≠ ops.

## Per-proposal shape
1. **Situation** — what this change is trying to do.
2. **Live vs proposed** — the concrete diffs that mattered.
3. **Decision and why** — applied / blocked / rejected / skipped, tied to situation + CMS guidance.
4. **Ask** — if blocked/rejected, what the author must fix.
Include proposal id and live public URL.

## Batch close
One-line tally. Skip telegram-only ID dumps.
