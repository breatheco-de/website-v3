# Runbook: Survive redeploys (optional durability)

Optional cloud sync so **open proposals**, **undelivered lead recovery**, **staff sessions**, and **MCP OAuth** survive a disk wipe or ephemeral redeploy. **Off by default** (zero setup).

## Enable

1. Configure GCS (`GCS_BUCKET_NAME` / `sites.yml` `bucket_name`) and `MCP_TOKEN_ENCRYPTION_KEY` (64 hex).
2. Cloud Sync → **Survive redeploys** → On.
3. Test connection; confirm `mcp-auth/` and (after use) `durability/` samples.

Without the switch, the CMS still works locally; wipe/redeploy means re-login, re-OAuth, and loss of open proposals / lead retry copies on that machine. The limitations table on Cloud Sync (and gated errors) spells this out.

## Blobs

| Prefix | Contents |
|--------|----------|
| `mcp-auth/staff-sessions.enc` | Staff sessions |
| `mcp-auth/clients.enc`, `tokens.enc`, `bc-cache.enc` | MCP OAuth |
| `durability/proposals/<site>/hot.enc` | Open/partial + closed within 60 days |
| `durability/proposals/<site>/archive-YYYY-MM.enc` | Older closed history |
| `durability/leads/<site>/hot.enc` | Undelivered outbox (encrypted payloads) |

Lead payloads also use `LEAD_OUTBOX_ENCRYPTION_KEY` inside the blob.

## Upload retry

After a local write, cloud upload retries: 2s → 10s → 30s → 2m → 10m (~15 minutes), then quiet periodic + on next write. “Backup behind” means a redeploy before catch-up can lose that work.

## Older proposal history

UI: Proposals → **Load older history** (month + confirm).  
MCP: `restore_proposal_history` with `confirm_restore_proposal_history: true`.  
Restored rows are browse-only; existing ids are skipped.

## Related

- [mcp-oauth-persistence.md](mcp-oauth-persistence.md)
- [docs/vps.md](../vps.md)
