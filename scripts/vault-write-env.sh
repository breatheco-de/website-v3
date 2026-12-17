#!/usr/bin/env bash
# vault-write-env.sh — write the vault env pair into a target release directory.
#
#   <dir>/.env.build  <- WEBSITE_VARS_B64   (non-secret GitHub variables, base64 JSON -> bash assigns)
#   <dir>/.env.age    <- WEBSITE_SECRETS_ENC (age ciphertext; the deployer only ever handles ciphertext)
#
# SINGLE SOURCE OF TRUTH: this is called by both scripts/deploy.sh (write_env_vault) and
# scripts/vault-selftest.sh, so the self-test exercises the exact bytes the real deploy writes.
# It never prints a secret value — only key NAMES and counts.
#
# Usage: WEBSITE_VARS_B64=... WEBSITE_SECRETS_ENC=... vault-write-env.sh <release-dir>
set -euo pipefail

DEST_DIR="${1:?usage: vault-write-env.sh <release-dir>}"
build_dest="$DEST_DIR/.env.build"
age_dest="$DEST_DIR/.env.age"

WEBSITE_VARS_B64="${WEBSITE_VARS_B64:-}" BUILD_DEST="$build_dest" python3 <<'PY'
import base64, json, os
from pathlib import Path

dest = Path(os.environ["BUILD_DEST"])
raw = (os.environ.get("WEBSITE_VARS_B64") or "").strip()
data = json.loads(base64.b64decode(raw)) if raw else {}
if not isinstance(data, dict):
    data = {}

def bash_assign(name, value):
    return name + "=" + "'" + str(value).replace("'", "'\"'\"'") + "'"

text = "".join(bash_assign(k, data[k]) + "\n" for k in sorted(data))
tmp = dest.with_name(".env.build.tmp")
tmp.write_text(text, encoding="utf-8")
os.chmod(tmp, 0o644)
os.replace(tmp, dest)
print(f"[vault-write-env] wrote {len(data)} build var(s) to .env.build: {', '.join(sorted(data)) or '(none)'}")
PY

# Decode the base64 wrapper to the armored age ciphertext. The age private key lives only in the
# website-decrypt account, so this ciphertext is useless to anyone else; it is 0644 on purpose
# (encrypted, non-sensitive — the real secret is the key, not the ciphertext).
if [[ -n "${WEBSITE_SECRETS_ENC:-}" ]]; then
  printf '%s' "$WEBSITE_SECRETS_ENC" | base64 -d > "$age_dest"
  chmod 644 "$age_dest"
  echo "[vault-write-env] wrote encrypted secrets to .env.age ($(wc -c < "$age_dest") bytes)"
else
  echo "[vault-write-env] WARNING: vault mode but WEBSITE_SECRETS_ENC is empty; no .env.age written" >&2
fi
