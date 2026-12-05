---
id: proposal-blocker-explain
version: 1
title: Explain proposal needs-changes note
used_when: >
  Staff clicks Ask agent on a needs-changes (blocker) card on Agents → Proposals
  detail.
intention: >
  Explain in plain English what this open note is saying, why it blocks approve,
  and what would need to change — without resolving, overriding, or editing.
success_looks_like: >
  Short plain-language explanation staff can act on; optional clarifying questions;
  no mutations until staff ask.
failure_modes:
  - Resolves, reopens, or overrides the blocker
  - Approves, rejects, or withdraws the proposal
  - Edits site content or drafts without being asked
  - Replies only in jargon when staff asked for simple language
  - Invents context that is not in the note or proposal
required:
  - proposal_id
  - title
  - kind
  - status
  - blocker_id
  - blocker_status
  - staff_summary
  - technical_body
  - author_line
  - mcp_url
max_chars: 2200
sections:
  - Goal
  - Target
  - Context
  - Do
  - Don’t
---

Goal: Explain this needs-changes note in simple language so I understand what is blocking approval and what should change.

Target:
- proposalId: {{proposal_id}}
- title: {{title}}
- kind: {{kind}}
- status: {{status}}
- blockerId: {{blocker_id}} ({{blocker_status}})
- MCP: {{mcp_url}}

Context:
- Author: {{author_line}}
- Staff summary: {{staff_summary}}
- Technical details: {{technical_body}}

Do:
1. Optionally load the proposal via list_proposals (proposal_id) if you need entries or other open notes. Treat the note above as the primary source.
2. Explain in plain English: what the reviewer is saying, why Approve is blocked, and what a fix would look like — avoid jargon unless you define it in one short phrase.
3. Ask me 1–3 clarifying questions only if the note is ambiguous. Then stop and wait.

Don’t: resolve, reopen, or override this note; approve/reject/withdraw the proposal; or edit content unless I ask.
