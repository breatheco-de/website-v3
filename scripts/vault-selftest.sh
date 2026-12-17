#!/usr/bin/env bash
# vault-selftest.sh — prove the vault delivers the SAME runtime env the app already runs with,
# WITHOUT starting the app and WITHOUT ever exposing a secret value.
#
# What it does (all on the box, as root):
#   1. Writes the REAL vault pair (.env.build + .env.age) from the CI-packed blobs, using the
#      shared scripts/vault-write-env.sh (same code path as the real deploy).
#   2. Decrypts .env.age with the box age key via the REAL website-decrypt-env script.
#   3. Uses `systemd-run … /usr/bin/env` to capture the env systemd WOULD hand the app in
#      vault mode (EnvironmentFile=.env.build + decrypted) vs legacy mode (EnvironmentFile=.env),
#      plus a baseline run (no EnvironmentFile) to identify systemd-injected keys.
#   4. Compares the two, in-process, by sha256(value). Emits ONLY key names and a verdict.
#
# PRIVACY: raw env dumps live in a root-only 0700 scratch dir, are never printed, and are
# shredded on exit. Only KEY NAMES and "same/different" ever reach stdout. No value, no hash
# of a real value, is printed.
#
# Requires: root (systemd-run, read the age key + the live .env). Inputs via env:
#   WEBSITE_VARS_B64, WEBSITE_SECRETS_ENC   (the CI-packed vault blobs)
# Optional overrides: WEBSITE_CURRENT_DIR (default /opt/website-v3/current),
#   WEBSITE_AGE_KEY (default /etc/caxton/age.key).
#
# This touches NOTHING live: no `current` symlink, no website.service, no /run/website.
set -euo pipefail

if [[ "${EUID:-$(id -u)}" -ne 0 ]]; then
  echo "vault-selftest: must run as root (systemd-run + key/.env access)" >&2
  exit 2
fi

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CURRENT="${WEBSITE_CURRENT_DIR:-/opt/website-v3/current}"
AGE_KEY="${WEBSITE_AGE_KEY:-/etc/caxton/age.key}"
LEGACY_ENV="$CURRENT/.env"

for req in "$HERE/vault-write-env.sh" /usr/local/bin/website-decrypt-env "$AGE_KEY" "$LEGACY_ENV"; do
  [[ -e "$req" ]] || { echo "vault-selftest: missing prerequisite: $req" >&2; exit 2; }
done
command -v systemd-run >/dev/null || { echo "vault-selftest: systemd-run not found" >&2; exit 2; }

WORK="$(mktemp -d /root/vault-selftest.XXXXXX)"
chmod 700 "$WORK"
cleanup() {
  [[ -n "${WORK:-}" && -d "$WORK" ]] || return 0
  find "$WORK" -type f -exec shred -u {} + 2>/dev/null || true
  rm -rf "$WORK"
}
trap cleanup EXIT

echo "[vault-selftest] 1/4 writing real vault pair from CI blobs (shared code path)"
"$HERE/vault-write-env.sh" "$WORK"

if [[ ! -f "$WORK/.env.age" ]]; then
  echo "[vault-selftest] FATAL: no .env.age was produced (WEBSITE_SECRETS_ENC empty?)." >&2
  exit 3
fi

echo "[vault-selftest] 2/4 decrypting with the box age key (real website-decrypt-env)"
WEBSITE_CURRENT_DIR="$WORK" WEBSITE_RUNTIME_ENV_DIR="$WORK/run" WEBSITE_AGE_KEY="$AGE_KEY" \
  /usr/local/bin/website-decrypt-env >/dev/null
DEC="$WORK/run/env"
[[ -f "$DEC" ]] || { echo "[vault-selftest] FATAL: decrypt produced no env file" >&2; exit 3; }

echo "[vault-selftest] 3/4 capturing systemd-parsed env (vault vs legacy vs baseline)"
sd_env_dump() { # $1 = outfile ; rest = extra systemd-run -p args
  local out="$1"; shift
  systemd-run --quiet --pipe --wait --collect "$@" /usr/bin/env -0 >"$out" 2>/dev/null
  chmod 600 "$out"
}
sd_env_dump "$WORK/dump.base"
sd_env_dump "$WORK/dump.vault" -p "EnvironmentFile=-$WORK/.env.build" -p "EnvironmentFile=$DEC"
sd_env_dump "$WORK/dump.legacy" -p "EnvironmentFile=$LEGACY_ENV"

echo "[vault-selftest] 4/4 comparing by sha256(value) — names only"
BASE="$WORK/dump.base" VAULT="$WORK/dump.vault" LEGACY="$WORK/dump.legacy" python3 <<'PY'
import hashlib, os

def load(path):
    with open(path, "rb") as fh:
        blob = fh.read()
    out = {}
    for rec in blob.split(b"\0"):
        if not rec:
            continue
        k, _, v = rec.partition(b"=")
        out[k.decode("utf-8", "replace")] = hashlib.sha256(v).hexdigest()
    return out

base = load(os.environ["BASE"])
vault = load(os.environ["VAULT"])
legacy = load(os.environ["LEGACY"])

injected = set(base)                       # systemd/exec-injected keys (PATH, INVOCATION_ID, …)
app_keys = (set(vault) | set(legacy)) - injected

missing = sorted(k for k in app_keys if k in legacy and k not in vault)   # in legacy, lost in vault
extra   = sorted(k for k in app_keys if k in vault and k not in legacy)   # appeared only in vault
differ  = sorted(k for k in app_keys if k in vault and k in legacy and vault[k] != legacy[k])

print(f"APP_KEYS_COMPARED={len(app_keys)}")
if not missing and not extra and not differ:
    print("RESULT=IDENTICAL  (vault delivers exactly the legacy runtime env)")
else:
    print("RESULT=DIFFERENCES")
    if missing: print("MISSING_IN_VAULT: " + " ".join(missing))
    if extra:   print("EXTRA_IN_VAULT: " + " ".join(extra))
    if differ:  print("VALUE_DIFFERS: " + " ".join(differ))
PY

echo "[vault-selftest] done — scratch shredded on exit; app never started, nothing live touched."
