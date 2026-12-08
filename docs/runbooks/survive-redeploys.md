# Runbook: Backup open work to cloud (optional durability)

Optional cloud sync so **open proposals**, **undelivered lead recovery**, **staff sessions**, and **MCP login** come back after a **new VPS, wiped disk, or ephemeral host**. Staff label in Cloud Sync: **Backup open work to cloud**. **Off by default** (zero setup).

A **normal code update** that keeps this server’s data disk is fine with this off — those items stay on the machine. Turn it on when local disk does **not** come back.

## Enable

1. Configure GCS (`GCS_BUCKET_NAME` / `sites.yml` `bucket_name`) and `MCP_TOKEN_ENCRYPTION_KEY` (64 hex).
2. Cloud Sync → **Backup open work to cloud** → On.
3. Test connection; confirm `mcp-auth/` and (after use) `durability/` samples.

Without the switch, the CMS still works locally. After a wipe, ephemeral host, or new machine: re-login, re-OAuth, and open proposals / lead retry copies on that box are lost. The limitations table on Cloud Sync (and gated errors) spells this out.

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

After a local write, cloud upload retries: 2s → 10s → 30s → 2m → 10m (~15 minutes), then quiet periodic + on next write. “Backup behind” means a **new server or empty disk** before catch-up can lose that work — not every code deploy.

## Older proposal history

UI: Proposals → **Load older history** (month + confirm).  
MCP: `restore_proposal_history` with `confirm_restore_proposal_history: true`.  
Restored rows are browse-only; existing ids are skipped.

## Related

- [mcp-oauth-persistence.md](mcp-oauth-persistence.md)
- [docs/vps.md](../vps.md)
