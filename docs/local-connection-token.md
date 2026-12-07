# Local connection token and first-admin bootstrap

The Caxton **connection token** (`wfy_…`) is a **shared secret** for staff Debug-bubble sign-in and MCP auth when GitHub staff login is not available (typical: `localhost`), and for **first-admin setup** on a new install.

It is **not** long-term production staff identity. After first-admin setup seals, prefer **GitHub staff login** for humans and agents.

## First-admin UI (new installs)

When the site has **no** `user_admin` and bootstrap is **not** sealed, opening the Debug bubble shows **Become the first admin**:

1. Choose a local username (or **Continue with existing token** / **Rotate** if you already ran the CLI).
2. You become admin; a staff session cookie is set.
3. The UI shows the `wfy_…` token **once** for optional MCP — copy it now; it is **not** recoverable from the UI later.
4. Setup **seals** (`.local/bootstrap-sealed`). Mint from the network is gone.

**GitHub** can also finish first-admin while bootstrap is open (same race: first success wins and seals). Losers see “Setup already finished.”

**First-writer wins** on a public URL — whoever finishes setup first owns the install. Finish setup before pointing DNS at a fresh box if that matters to you.

**Single-node:** the seal is local disk only. A wiped empty machine with no seal file is a **reinstall** (bootstrap open again), not a bypass of a live sealed site.

### Seal (irreversible from the UI)

| Fact | Behavior |
|---|---|
| Seal file | `.local/bootstrap-sealed` |
| After seal | No UI/network mint; GitHub will **not** auto-create a new admin if the admin list is empty. Local CLI `token` still mints/rotates (does not clear the seal) |
| Demoting the last admin | Does **not** reopen bootstrap (while at least one admin still exists) |
| Sealed + **zero** admins | Boot **heals**: deletes the seal and reopens first-admin claim (false seal / wiped staff list) |
| Token after UI success | Shredded from disk/env; session cookie remains — re-mint locally with `npx caxton-cms token` if you need MCP again |
| Break-glass | SSH only: delete seal + clear users (dangerous reinstall) — never a staff UI control |

Existing installs that already have an admin get a seal written on boot **after** the staff list loads (without shredding a local token), so removing the last admin cannot reopen public mint. A sealed install with a completely empty admin list is treated as a reinstall: boot clears the seal so first-admin claim works again.

## What CLI mint creates

1. `.local/connection-token` — the secret (`wfy_…`)
2. `.local/connection-owner` — the **chosen** local username you will sign in as
3. A staff user with `connectionTokenOwner: true` (Security badge: **Local bootstrap**)

Anyone who knows the token **is** that local user (owner role pack). Grant capabilities on **that** Security card — not on your Gmail / GitHub staff user.

## Mint / rotate (CLI)

Local development only (refused in production). Works whether or not bootstrap is sealed — rotating the token does **not** reopen first-admin UI:

```bash
# Interactive: asks for a local username
npx caxton-cms token

# Non-interactive
npx caxton-cms token --user my-local-dev
```

Username rules: `^[a-z][a-z0-9_-]*$` — not an email. This does **not** bind the token to a real person.

Stop Caxton before re-minting if it is running. Prefer the **in-app first-admin flow** on a new install so you do not leave the browser.

Agentic local/cloud start also requires an owner (same prompt or `--user`).

## Production and setup window

| Action | Behavior |
|---|---|
| First-admin UI while unsealed | Allowed (including production) until seal |
| Connection-token staff paste while bootstrap open | Allowed (setup window) |
| After seal / normal production | Connection-token staff paste denied |
| `caxton-cms token` in production | Refused |
| `caxton-cms token` when seal exists (local) | Allowed — rotates `.local/connection-token` only; seal stays |
| `WEBLIFY_ALLOW_CONNECTION_TOKEN_STAFF` in production | **Ignored**; if set → **process refuses to start** |
| GCS user-store sync | `connectionTokenOwner` users are **never** uploaded; stripped on download |

Stale `.local/connection-token` alone does **not** take the public site down — only the insecure allow-flag fails boot.

Use **GitHub staff login** on any public `SITE_URL` after setup. See INSTALL.md staff auth section.

## Legacy `weblify-local`

Older installs used a hardcoded username `weblify-local`. On the next interactive `token` run, Caxton offers to reuse that name or pick a new one (and migrate the store key). Prefer a name that is unique on your machine.

## Files (gitignored)

- `.local/connection-token`
- `.local/connection-owner`
- `.local/bootstrap-sealed`
- Local `.multisite-user-store.json` may contain the flagged user — still **not** pushed to GCS

Optional env (same meaning as the owner file): `WEBLIFY_CONNECTION_OWNER`.

## Related

- [cli/README.md](../cli/README.md) — token / agentic overview
- [INSTALL.md](../INSTALL.md) — env table (`WEBLIFY_ALLOW_CONNECTION_TOKEN_STAFF`)
