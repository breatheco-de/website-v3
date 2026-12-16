#!/usr/bin/env bash
# Atomic deploy: build into releases/<sha>, link persistent runtime data, flip current.
#
# Sites (site_*): real dirs in the release (not symlinked from persistent/ — avoids
# Dirent.isDirectory() false on per-child symlinks that broke the commit queue).
# Blocking content:pull runs before flip so the tree is not empty at cutover.
# .bootstrap-complete is cleared so boot hash-diff realigns (catches content pushes
# that landed during npm ci/build).
#
# site_* ownership: website-deployer:website-runtime with setgid + group write so the
# app (website-runtime) can write site_*/.cache and deploy can still rm -rf old
# releases. Host: usermod -aG website-runtime website-deployer; website.service
# (and sidequest) should set UMask=0002.
#
# Deploy lock lives in this script (not the Actions SSH observer) so cancel-in-progress
# cannot drop the lock while work continues. Abort flag (.deploy-state/<sha>.abort) is
# checked before npm ci and before flip; post-flip abort is ignored.
#
# Before npm ci, restart the live Sidequest worker (pm2 app "sidequest"). It comes
# back immediately, without the heap it accumulated. The public web process stays up.
#
# Never rm -rf the live release (current); same-SHA redeploy → releases/<sha>.rebuild-<pid>.
# Required env: DEPLOY_SHA (full git commit).
# Optional: WEBSITE_RUNTIME_B64 (packed _WEBSITE_ secrets; empty → reuse prior .env).
# Optional: SKIP_CONTENT_FLUSH=1 (deploy even with unpushed server content; copies saved to
#   persistent/unpushed-content/<release>/). See "Content check" below and docs/vps.md.
# Optional: SKIP_RENDER_GATE=1 (go live even when the page render check fails; it still reports).
# Optional: DEPLOY_RUN_URL (Actions run link stored in version.json + render check result).
set -euo pipefail

APP_ROOT=/opt/website-v3
KEEP_RELEASES=5
HEALTH_TRIES=60
HEALTH_SLEEP=2
STATE_DIR="$APP_ROOT/.deploy-state"
LOCK_DIR="/tmp/website-v3-deploy.lock"
LOCK_WAIT_SECONDS=10
LOCK_TIMEOUT_SECONDS=900
LOCK_STALE_SECONDS=1800

: "${DEPLOY_SHA:?DEPLOY_SHA is required}"

if [[ ! "$DEPLOY_SHA" =~ ^[0-9a-f]{7,40}$ ]]; then
  echo "ERROR: DEPLOY_SHA must be a git commit hash (got: $DEPLOY_SHA)" >&2
  exit 1
fi

# Directory name under releases/ (usually $DEPLOY_SHA; may be $DEPLOY_SHA.rebuild-<pid>
# when that SHA is already live — we never rm -rf the tree current points at).
RELEASE_NAME="$DEPLOY_SHA"
RELEASE="$APP_ROOT/releases/$RELEASE_NAME"
PERSISTENT="$APP_ROOT/persistent"
CURRENT_LINK="$APP_ROOT/current"
ABORT_FLAG="$STATE_DIR/${DEPLOY_SHA}.abort"

mkdir -p "$APP_ROOT/releases" "$PERSISTENT" "$STATE_DIR"

# Resolved path of the live release, or empty if current is missing/broken.
live_release_path() {
  if [[ -L "$CURRENT_LINK" ]]; then
    readlink -f "$CURRENT_LINK" 2>/dev/null || true
  elif [[ -d "$CURRENT_LINK" ]]; then
    readlink -f "$CURRENT_LINK" 2>/dev/null || true
  else
    echo ""
  fi
}

# Abort if path is the live tree. Call before any rm -rf of a release dir.
assert_not_live_release() {
  local path="$1"
  local live
  live="$(live_release_path)"
  [[ -n "$live" && -e "$path" ]] || return 0
  if [[ "$(readlink -f "$path")" == "$live" ]]; then
    echo "ERROR: refusing to remove live release: $path (current → $live)" >&2
    exit 1
  fi
}

# content_folder values from sites.yml (site_* only).
list_sites_yml_folders() {
  local yml="$1"
  [[ -f "$yml" ]] || return 0
  python3 - "$yml" <<'PY'
import sys
from pathlib import Path
try:
    import yaml
except ImportError:
    yaml = None
text = Path(sys.argv[1]).read_text(encoding="utf-8")
folders = set()
if yaml is not None:
    data = yaml.safe_load(text) or {}
    if isinstance(data, dict):
        for key, val in data.items():
            if key in ("bucket_name",) or not isinstance(val, dict):
                continue
            cf = val.get("content_folder")
            if isinstance(cf, str) and cf.startswith("site_"):
                folders.add(cf)
else:
    import re
    for m in re.finditer(r"content_folder:\s*(\S+)", text):
        cf = m.group(1).strip().strip("\"'")
        if cf.startswith("site_"):
            folders.add(cf)
for cf in sorted(folders):
    print(cf)
PY
}

abort_requested() {
  [[ -f "$ABORT_FLAG" ]]
}

# Pre-flip only: discard this release and exit 0 (current untouched).
handle_abort() {
  echo "[deploy] abort requested for $DEPLOY_SHA — discarding release, current intact" >&2
  if [[ -n "${RELEASE:-}" && -d "$RELEASE" ]]; then
    assert_not_live_release "$RELEASE"
    chmod -R u+w "$RELEASE" 2>/dev/null || true
    rm -rf "$RELEASE"
  fi
  rm -f "$ABORT_FLAG"
  exit 0
}

lock_is_stale() {
  local pid_file="$LOCK_DIR/pid"
  if [[ -f "$pid_file" ]]; then
    local pid
    pid="$(cat "$pid_file" 2>/dev/null || true)"
    if [[ -n "${pid:-}" ]] && kill -0 "$pid" 2>/dev/null; then
      return 1
    fi
    return 0
  fi
  local age
  age="$(( $(date +%s) - $(stat -c %Y "$LOCK_DIR" 2>/dev/null || echo 0) ))"
  [[ "$age" -ge "$LOCK_STALE_SECONDS" ]]
}

release_lock() {
  rm -rf "$LOCK_DIR"
}

acquire_lock() {
  local waited=0
  while ! mkdir "$LOCK_DIR" 2>/dev/null; do
    if [[ -f "$LOCK_DIR/sha" ]]; then
      local running_sha
      running_sha="$(cat "$LOCK_DIR/sha" 2>/dev/null || true)"
      if [[ -n "$running_sha" && "$running_sha" != "$DEPLOY_SHA" ]]; then
        mkdir -p "$STATE_DIR"
        touch "$STATE_DIR/${running_sha}.abort"
        echo "[deploy-lock] marked abort for $running_sha (superseded by $DEPLOY_SHA)"
      fi
    fi
    if lock_is_stale; then
      echo "[deploy-lock] removing stale lock (dead pid or aged lock)"
      rm -rf "$LOCK_DIR"
      continue
    fi
    if [[ "$waited" -ge "$LOCK_TIMEOUT_SECONDS" ]]; then
      echo "[deploy-lock] another deploy is still running after ${LOCK_TIMEOUT_SECONDS}s" >&2
      exit 1
    fi
    echo "[deploy-lock] another deploy is running; waiting ${LOCK_WAIT_SECONDS}s"
    sleep "$LOCK_WAIT_SECONDS"
    waited=$((waited + LOCK_WAIT_SECONDS))
  done
  # Own the lock dir first, clear stale abort for this SHA, then publish pid+sha.
  # Clearing before writing sha avoids wiping an abort another waiter just set for us;
  # not clearing before acquire avoids a same-SHA re-entry deleting another run's abort.
  echo $$ > "$LOCK_DIR/pid"
  rm -f "$ABORT_FLAG"
  echo "$DEPLOY_SHA" > "$LOCK_DIR/sha"
  trap release_lock EXIT
  echo "[deploy-lock] acquired for $DEPLOY_SHA (pid $$)"
}

acquire_lock

# Refuse to build on a Node release with known security holes (Oct 2026: Brotli RCE,
# TLS hostname bypass). Runs before any release work, so the live site is untouched.
# Raise these floors when Node ships the next security release.
require_patched_node() {
  local version
  if ! version="$(node -p 'process.versions.node' 2>/dev/null)"; then
    echo "ERROR: node not found on PATH" >&2
    exit 1
  fi
  if ! node -e '
    const floors = { 22: [22, 23, 4], 24: [24, 22, 1], 26: [26, 12, 1] };
    const cur = process.versions.node.split(".").map(Number);
    const floor = floors[cur[0]];
    if (!floor) process.exit(1);
    for (let i = 0; i < 3; i++) {
      if (cur[i] > floor[i]) process.exit(0);
      if (cur[i] < floor[i]) process.exit(1);
    }
  '; then
    echo "ERROR: Node $version on this server is unpatched or unsupported." >&2
    echo "ERROR: Install Node 24.22.1+ (or 22.23.4+ / 26.12.1+), then redeploy. See docs/vps.md (Node runtime)." >&2
    exit 1
  fi
  echo "[deploy] node $version OK"
}

require_patched_node

echo "[deploy] fetching $DEPLOY_SHA"
git -C "$APP_ROOT" fetch --prune origin "$DEPLOY_SHA"

LIVE_RELEASE="$(live_release_path)"
# Never wipe the tree that serves traffic. Same-SHA redeploy builds into a sibling.
if [[ -n "$LIVE_RELEASE" && -e "$RELEASE" && "$(readlink -f "$RELEASE")" == "$LIVE_RELEASE" ]]; then
  RELEASE_NAME="${DEPLOY_SHA}.rebuild-$$"
  RELEASE="$APP_ROOT/releases/$RELEASE_NAME"
  echo "[deploy] $DEPLOY_SHA is live at $LIVE_RELEASE — will not rm it"
  echo "[deploy] building into $RELEASE instead"
fi

if [[ -e "$RELEASE" ]]; then
  assert_not_live_release "$RELEASE"
  echo "[deploy] removing incomplete/previous tree at $RELEASE"
  chmod -R u+w "$RELEASE" 2>/dev/null || true
  rm -rf "$RELEASE"
fi

mkdir -p "$RELEASE"
echo "[deploy] extracting tree into $RELEASE"
git -C "$APP_ROOT" archive "$DEPLOY_SHA" | tar -x -C "$RELEASE"

link_persistent() {
  local name="$1"
  local target="$PERSISTENT/$name"
  local link="$RELEASE/$name"

  if [[ ! -e "$target" && ! -L "$target" ]]; then
    case "$name" in
      .cache|.local|data|snapshots)
        mkdir -p "$target"
        ;;
      .qdrant-initialized)
        : >"$target"
        ;;
      .multisite-user-store.json)
        echo '{}' >"$target"
        ;;
      sites.yml)
        echo "ERROR: $target missing — copy or restore sites.yml into persistent/" >&2
        exit 1
        ;;
      *)
        echo "ERROR: missing persistent path $target" >&2
        exit 1
        ;;
    esac
  fi

  ln -sfn "../../persistent/$name" "$link"
}

# Real empty site_* dirs; content:pull fills them before flip.
ensure_release_site_dirs() {
  local folder
  local -A seen=()

  echo "[deploy] ensuring real site_* dirs in release"
  while IFS= read -r folder; do
    [[ -n "$folder" ]] || continue
    [[ -n "${seen[$folder]:-}" ]] && continue
    seen[$folder]=1
    mkdir -p "$RELEASE/$folder"
    echo "[deploy] site dir ready: $RELEASE/$folder"
  done < <(list_sites_yml_folders "$PERSISTENT/sites.yml")

  if [[ ${#seen[@]} -eq 0 ]]; then
    echo "ERROR: no site_* content_folder entries in $PERSISTENT/sites.yml" >&2
    exit 1
  fi
}

# Align site_* with .env/.git pattern: deployer owns, runtime group can write.
# Requires website-deployer ∈ website-runtime (chgrp) and UMask=0002 on the units.
fix_site_dirs_group_access() {
  local folder
  local target
  local runtime_group=website-runtime

  if ! getent group "$runtime_group" >/dev/null 2>&1; then
    echo "[deploy] WARNING: group $runtime_group missing — skip site_* group fix" >&2
    return 0
  fi

  echo "[deploy] setting site_* group $runtime_group (setgid + group write)"
  while IFS= read -r folder; do
    [[ -n "$folder" ]] || continue
    target="$RELEASE/$folder"
    [[ -d "$target" ]] || continue
    if ! chgrp -R "$runtime_group" "$target" 2>/dev/null; then
      echo "[deploy] WARNING: chgrp $runtime_group failed on $target (is website-deployer in that group?)" >&2
      continue
    fi
    # Group rwx on dirs + setgid so runtime-created children keep the group.
    find "$target" -type d -exec chmod 2775 {} + 2>/dev/null || true
    find "$target" -type f -exec chmod g+rw {} + 2>/dev/null || true
  done < <(list_sites_yml_folders "$PERSISTENT/sites.yml")
}

# Drop bootstrap flags so the next boot hash-diff realigns (content pushes during build).
clear_bootstrap_complete_flags() {
  local folder
  echo "[deploy] clearing .bootstrap-complete so boot re-aligns content"
  while IFS= read -r folder; do
    [[ -n "$folder" ]] || continue
    rm -f "$RELEASE/$folder/.bootstrap-complete"
  done < <(list_sites_yml_folders "$PERSISTENT/sites.yml")

  # Leftover hybrid layout under persistent/
  shopt -s nullglob
  for flag in "$PERSISTENT"/site_*/.bootstrap-complete; do
    rm -f "$flag"
    echo "[deploy] removed $flag"
  done
  shopt -u nullglob
}

echo "[deploy] linking persistent paths"
for name in sites.yml data .cache .local .multisite-user-store.json .qdrant-initialized snapshots; do
  link_persistent "$name"
done

# Ephemeral MCP section demos (hash-gated previews). Wipe on every redeploy so
# links die with the release flip; .cache itself is persistent across releases.
echo "[deploy] wiping component section demos"
rm -rf "$PERSISTENT/.cache/component-section-demos"
mkdir -p "$PERSISTENT/.cache/component-section-demos"
rm -rf "$PERSISTENT/.cache/page-demos"
mkdir -p "$PERSISTENT/.cache/page-demos"

ensure_release_site_dirs

# Bump version.json in the release only (not committed to git). Read the live
# current release so repeated deploys increment correctly; fall back to the
# archived tree from this commit.
bump_release_version() {
  local dest="$RELEASE/version.json"
  local prior=""
  if [[ -e "$CURRENT_LINK/version.json" ]]; then
    prior="$CURRENT_LINK/version.json"
  elif [[ -e "$dest" ]]; then
    prior="$dest"
  fi
  PRIOR_VERSION_JSON="$prior" DEST_VERSION_JSON="$dest" python3 <<'PY'
import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

prior_path = (os.environ.get("PRIOR_VERSION_JSON") or "").strip()
dest_path = Path(os.environ["DEST_VERSION_JSON"])

data = {"version": "1.0.0"}
if prior_path:
    try:
        data = json.loads(Path(prior_path).read_text(encoding="utf-8"))
    except Exception as exc:
        print(f"[deploy] WARNING: could not read {prior_path}: {exc}", flush=True)

version = str(data.get("version") or "1.0.0")
parts = version.split(".")
if len(parts) != 3:
    print(f"[deploy] WARNING: unexpected version format '{version}', skipping bump", flush=True)
    sys.exit(0)

try:
    parts[2] = str(int(parts[2]) + 1)
except ValueError:
    print(f"[deploy] WARNING: non-numeric patch in '{version}', skipping bump", flush=True)
    sys.exit(0)

new_version = ".".join(parts)
deployed_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
payload = {"version": new_version, "deployedAt": deployed_at}
actions_url = (os.environ.get("DEPLOY_RUN_URL") or "").strip()
if actions_url:
    payload["actionsUrl"] = actions_url
dest_path.write_text(json.dumps(payload) + "\n", encoding="utf-8")
print(
    f"[deploy] version bumped: {version} → {new_version} (deployedAt={deployed_at}"
    + (f", actionsUrl={actions_url}" if actions_url else "")
    + ")",
    flush=True,
)
PY
}

bump_release_version

copy_prior_env() {
  local dest="$1"
  echo "[deploy] reusing prior .env"
  if [[ -e "$CURRENT_LINK/.env" ]]; then
    cp -a "$CURRENT_LINK/.env" "$dest"
  elif [[ -e "$APP_ROOT/.env" ]]; then
    cp -a "$APP_ROOT/.env" "$dest"
  else
    echo "ERROR: no WEBSITE_RUNTIME_B64 keys and no prior .env to copy" >&2
    exit 1
  fi
}

# Vault mode: GitHub sent non-secret build vars in the clear (WEBSITE_VARS_B64) and
# the secrets as age ciphertext (WEBSITE_SECRETS_ENC). The deployer only ever handles
# ciphertext for the secrets; the dedicated website-decrypt account decrypts .env.age at
# service start into /run/website/env. No plaintext .env is written in this mode.
write_env_vault() {
  local build_dest="$RELEASE/.env.build"
  local age_dest="$RELEASE/.env.age"
  WEBSITE_VARS_B64="${WEBSITE_VARS_B64:-}" BUILD_DEST="$build_dest" python3 <<'PY'
import base64, json, os, re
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
print(f"[deploy] wrote {len(data)} build var(s) to .env.build: {', '.join(sorted(data)) or '(none)'}")
PY

  # Decode the base64 wrapper to the armored age ciphertext. The age private key lives only
  # in the website-decrypt account, so this ciphertext is useless to anyone else. It is made
  # world-readable (0644) on purpose: it is non-sensitive (encrypted), and this lets the
  # website-decrypt service read it at boot regardless of group — the real secret is the key,
  # not the ciphertext. The DECRYPTED output (/run/website/env) is what we lock down.
  if [[ -n "${WEBSITE_SECRETS_ENC:-}" ]]; then
    printf '%s' "$WEBSITE_SECRETS_ENC" | base64 -d > "$age_dest"
    chmod 644 "$age_dest"
    echo "[deploy] wrote encrypted secrets to .env.age ($(wc -c < "$age_dest") bytes)"
  else
    echo "[deploy] WARNING: vault mode but WEBSITE_SECRETS_ENC is empty; no .env.age written" >&2
  fi
}

write_env() {
  # Vault mode is active only when GitHub packed the split blobs (AGE_RECIPIENT set).
  if [[ -n "${WEBSITE_VARS_B64:-}" || -n "${WEBSITE_SECRETS_ENC:-}" ]]; then
    write_env_vault
    return
  fi
  local dest="$RELEASE/.env"
  local b64="${WEBSITE_RUNTIME_B64:-}"
  if [[ -z "$b64" ]]; then
    copy_prior_env "$dest"
    return
  fi
  # Non-empty b64 may still decode to {} (no _WEBSITE_ keys packed).
  if ! WEBSITE_RUNTIME_B64="$b64" DEST_ENV="$dest" CURRENT_LINK="$CURRENT_LINK" APP_ROOT="$APP_ROOT" python3 <<'PY'
import base64
import grp
import json
import os
import re
import sys
from pathlib import Path

dest = Path(os.environ["DEST_ENV"])
raw = (os.environ.get("WEBSITE_RUNTIME_B64") or "").strip()
data = json.loads(base64.b64decode(raw)) if raw else {}
if not data:
    sys.exit(2)

current_link = Path(os.environ.get("CURRENT_LINK") or "")
app_root = Path(os.environ.get("APP_ROOT") or "")

def parse_env_line(line: str) -> tuple[str, str] | None:
    line = line.strip()
    if not line or line.startswith("#"):
        return None
    m = re.match(r"^([A-Za-z_][A-Za-z0-9_]*)=(.*)$", line)
    if not m:
        return None
    key, val = m.group(1), m.group(2)
    if len(val) >= 2 and val[0] == val[-1] and val[0] in ("'", '"'):
        val = val[1:-1]
    return key, val

def load_prior_env() -> dict[str, str]:
    merged: dict[str, str] = {}
    for candidate in (current_link / ".env", app_root / ".env"):
        if not candidate.is_file():
            continue
        try:
            text = candidate.read_text(encoding="utf-8")
        except OSError:
            continue
        for line in text.splitlines():
            parsed = parse_env_line(line)
            if parsed:
                merged[parsed[0]] = parsed[1]
        if merged:
            break
    return merged

def bash_assign(name, value):
    return name + "=" + "'" + value.replace("'", "'\"'\"'") + "'"

prior = load_prior_env()
packed_count = len(data)
merged = dict(prior)
merged.update(data)

text = "\n".join(bash_assign(k, merged[k]) for k in sorted(merged)) + "\n"
tmp = dest.with_name(".env.tmp")
tmp.write_text(text, encoding="utf-8")
try:
    runtime_gid = grp.getgrnam("website-runtime").gr_gid
    os.chown(tmp, -1, runtime_gid)
except KeyError:
    print("[deploy] website-runtime group not found; keeping current group")
os.chmod(tmp, 0o640)
os.replace(tmp, dest)
print(
    f"[deploy] merged {packed_count} packed key(s) over prior .env "
    f"({len(merged)} total keys): {', '.join(sorted(data))}"
)
PY
  then
    local rc=$?
    if [[ "$rc" -eq 2 ]]; then
      copy_prior_env "$dest"
    else
      exit "$rc"
    fi
  fi
}

write_env

# --- Content check -------------------------------------------------------------
# The new release gets a fresh content pull, so anything saved on the live server but
# not yet on GitHub would be lost at the flip. Ask the live server to push it first
# (check 1 before npm ci, check 2 right before the flip with staff/agent writes paused).
# If the live server does not answer, read the live tree's sync state from disk instead.
# Anything left stops the deploy unless SKIP_CONTENT_FLUSH=1 (copies saved first).
CONTENT_DISK_CHECK_PENDING=0
CONTENT_WRITES_PAUSED=0

env_value() {
  local file="$1" key="$2"
  [[ -r "$file" ]] || return 0
  ENV_FILE="$file" ENV_KEY="$key" python3 <<'PY'
import os, re
key = os.environ["ENV_KEY"]
with open(os.environ["ENV_FILE"], encoding="utf-8") as fh:
    for line in fh:
        m = re.match(r"^([A-Za-z_][A-Za-z0-9_]*)=(.*)$", line.strip())
        if not m or m.group(1) != key:
            continue
        val = m.group(2)
        if len(val) >= 2 and val[0] == val[-1] and val[0] in ("'", '"'):
            val = val[1:-1].replace("'\"'\"'", "'")
        print(val)
        break
PY
}

skip_content_flush() {
  [[ "${SKIP_CONTENT_FLUSH:-}" == "1" || "${SKIP_CONTENT_FLUSH:-}" == "true" ]]
}

live_server_url() {
  local live="$1" port
  port="$(env_value "$live/.env" PORT)"
  echo "http://127.0.0.1:${port:-5000}"
}

# Print CONTENT_UNPUSHED lines and the plain-English stop message. Exit 0 when nothing is left.
report_unpushed_content() {
  local phase="$1" json_file="$2" source="$3"
  PHASE="$phase" SOURCE="$source" python3 - "$json_file" <<'PY'
import json, os, sys
phase, source = os.environ["PHASE"], os.environ["SOURCE"]
try:
    data = json.load(open(sys.argv[1], encoding="utf-8"))
except Exception as exc:
    print(f"[deploy] content check ({phase}): unreadable answer ({exc})")
    sys.exit(1)
left = []
for s in data.get("sites", []):
    site = s.get("site", "?")
    if s.get("baseline_missing"):
        print(f"[deploy] WARNING: {site} has no recorded sync base; unpushed changes cannot be detected there")
    svc = s.get("pushed_with_service_account") or []
    if s.get("pushed"):
        extra = f" ({len(svc)} with the service account: author had no GitHub connection)" if svc else ""
        print(f"[deploy] content check ({phase}): {site} pushed {s['pushed']} file(s){extra}")
    for item in s.get("remaining", s.get("files", [])):
        reason = item.get("reason") or ("live_server_down" if source == "disk" else "unknown")
        left.append((site, item, reason))
for site, item, reason in left:
    print(
        f"CONTENT_UNPUSHED site={site} file={item.get('file')} author={item.get('author') or '-'} "
        f"kind={item.get('kind', '-')} reason={reason}"
        + (f" error={item['error']}" if item.get("error") else "")
    )
if not left:
    print(f"[deploy] content check ({phase}): nothing left to push")
    sys.exit(0)
print("")
print(f"[deploy] {len(left)} content change(s) on the server are not on GitHub yet. The deploy stopped so they are not lost.")
hints = set()
for _site, item, reason in left:
    author = str(item.get("author") or "")
    if author.startswith("migration:"):
        hints.add(f"- Left by {author}: re-run that migration from Settings > General > Migrations; it pushes its own leftovers.")
    elif reason == "conflict":
        hints.add("- conflict: GitHub also changed that file. Resolve it in Sync (Debug bubble > GitHub sync), then redeploy.")
    elif reason == "auto_commit_disabled":
        hints.add("- auto_commit_disabled: auto-sync is off on the server (GITHUB_AUTO_COMMIT_ENABLED), so nothing could be pushed.")
    elif reason == "live_server_down":
        hints.add("- live_server_down: the site did not answer, so nothing could be pushed. Start it and redeploy, or push from Sync.")
    else:
        hints.add("- push_failed: see error= above; fix it (or push from Sync), then redeploy.")
for h in sorted(hints):
    print(h)
print("- Emergency: rerun the 'Deploy to VPS' workflow with 'Skip content check'. The files above are copied to persistent/unpushed-content/<deploy>/ first.")
sys.exit(1)
PY
}

# Read-only fallback when the live server does not answer. Needs this release's node_modules.
content_disk_check() {
  local phase="$1" live out rc
  live="$(live_release_path)"
  [[ -n "$live" ]] || return 0
  out="$(mktemp)"
  if ! (cd "$live" && "$RELEASE/node_modules/.bin/tsx" --tsconfig "$RELEASE/tsconfig.json" \
      "$RELEASE/scripts/content-pending.ts") >"$out" 2>"$out.err"; then
    echo "[deploy] content check ($phase): disk check could not run: $(tail -n 3 "$out.err")" >&2
    echo '{"sites":[{"site":"(all)","files":[{"file":"(disk check failed)","kind":"-"}]}]}' >"$out"
  fi
  rc=0
  report_unpushed_content "$phase" "$out" disk || rc=$?
  rm -f "$out" "$out.err"
  return "$rc"
}

backup_unpushed_content() {
  local live dest
  live="$(live_release_path)"
  dest="$PERSISTENT/unpushed-content/$RELEASE_NAME"
  mkdir -p "$dest"
  if (cd "$live" && "$RELEASE/node_modules/.bin/tsx" --tsconfig "$RELEASE/tsconfig.json" \
      "$RELEASE/scripts/content-pending.ts" --backup "$dest") >/dev/null; then
    echo "[deploy] SKIP_CONTENT_FLUSH: copies of unpushed content saved to $dest (see manifest.json)"
  else
    echo "[deploy] WARNING: SKIP_CONTENT_FLUSH backup failed; files remain in $live until that release is pruned" >&2
  fi
}

resume_live_writes() {
  local live secret
  [[ "$CONTENT_WRITES_PAUSED" == "1" ]] || return 0
  live="$(live_release_path)"
  secret="${DEPLOY_FLUSH_TOKEN:-$(env_value "$live/.env" SESSION_SECRET)}"
  curl -sS -m 20 -X POST -H "Authorization: Bearer $secret" \
    "$(live_server_url "$live")/api/internal/content/resume-writes" >/dev/null 2>&1 || true
  CONTENT_WRITES_PAUSED=0
  echo "[deploy] staff and agent saves resumed on the live site"
}

# Unpushed content was found: stop (resuming writes first), or with the override continue.
# Backups need node_modules, so before npm ci the override only defers to check 2.
content_left_behind() {
  local phase="$1"
  if skip_content_flush; then
    if [[ -x "$RELEASE/node_modules/.bin/tsx" ]]; then
      backup_unpushed_content
    else
      echo "[deploy] SKIP_CONTENT_FLUSH: continuing; copies are saved at the pre-flip check"
    fi
    return 0
  fi
  resume_live_writes
  echo "ERROR: deploy stopped at content check ($phase): unpushed content on the server (see above)" >&2
  exit 1
}

# phase: pre-build | pre-flip. pause: true pauses staff/agent writes on the live site first.
content_flush_check() {
  local phase="$1" pause="$2" live secret out code rc
  live="$(live_release_path)"
  if [[ -z "$live" ]]; then
    echo "[deploy] content check ($phase): no live release, nothing to protect"
    return 0
  fi
  secret="${DEPLOY_FLUSH_TOKEN:-$(env_value "$live/.env" SESSION_SECRET)}"
  out="$(mktemp)"
  code="$(curl -sS -m 300 -o "$out" -w '%{http_code}' -X POST \
    -H 'Content-Type: application/json' -H "Authorization: Bearer $secret" \
    --data "{\"deploy_sha\":\"$DEPLOY_SHA\",\"pause_writes\":$pause}" \
    "$(live_server_url "$live")/api/internal/content/flush" 2>/dev/null || true)"
  if [[ "$code" != "200" ]]; then
    rm -f "$out"
    echo "[deploy] content check ($phase): live site did not answer the flush (HTTP ${code:-none}); checking its files on disk"
    if [[ -x "$RELEASE/node_modules/.bin/tsx" ]]; then
      content_disk_check "$phase" || content_left_behind "$phase"
    else
      CONTENT_DISK_CHECK_PENDING=1
    fi
    return 0
  fi
  [[ "$pause" == "true" ]] && CONTENT_WRITES_PAUSED=1
  rc=0
  report_unpushed_content "$phase" "$out" flush || rc=$?
  rm -f "$out"
  [[ "$rc" -eq 0 ]] || content_left_behind "$phase"
}

# Free the heap Sidequest has accumulated. pm2 relaunches the worker; web stays up.
# Uses the live release's pm2 — this release has no node_modules until npm ci.
restart_sidequest_for_install() {
  local live pm2_home pm2_bin old_pid
  live="$(live_release_path)"
  if [[ -z "$live" ]]; then
    echo "[deploy] no live release — skip Sidequest restart"
    return 0
  fi
  pm2_home="$live/data/.pm2"
  pm2_bin="$live/node_modules/.bin/pm2"
  if [[ ! -S "$pm2_home/rpc.sock" || ! -x "$pm2_bin" ]]; then
    echo "[deploy] Sidequest supervisor not reachable — skip restart before npm ci"
    return 0
  fi
  old_pid=""
  if [[ -f "$live/data/sidequest.pid" ]]; then
    old_pid="$(tr -d '[:space:]' < "$live/data/sidequest.pid" || true)"
  fi
  echo "[deploy] restarting Sidequest before npm ci (pid ${old_pid:-unknown})"
  if ! PM2_HOME="$pm2_home" "$pm2_bin" restart sidequest; then
    echo "[deploy] WARNING: Sidequest restart failed — continuing with npm ci" >&2
    return 0
  fi
  echo "[deploy] Sidequest is back; starting install"
}

abort_requested && handle_abort

echo "[deploy] content check (pre-build): pushing unpushed content on the live site"
content_flush_check pre-build false

restart_sidequest_for_install

echo "[deploy] building in $RELEASE"
cd "$RELEASE"
unset NODE_ENV
npm ci --include=dev
ln -sfn "$(pwd)/shared" node_modules/@shared
# The build/prerender below needs only a small, mostly non-secret slice of .env — NOT the
# full secret surface. Verified consumers: vite (VITE_* ), prerender/sitemap (SITE_URL),
# content:pull (GITHUB_TOKEN), logging (LOG_LEVEL), the Turnstile gate, and an optional
# internal-API notify (SESSION_SECRET, skipped gracefully if absent). The content DB is
# local SQLite/YAML (no DATABASE_URL). So we export an explicit allowlist instead of
# `source .env`, keeping high-value runtime secrets (API keys, email, payments, MCP, DB
# creds) out of the build environment. This is also a prerequisite for encrypting the
# runtime .env later: the build must not depend on secrets that will no longer be present
# in plaintext. GITHUB_TOKEN stays here until content:pull moves to CI; SESSION_SECRET
# stays until a dedicated deploy token replaces it on the internal endpoints.
if [[ -f "$RELEASE/.env.build" ]]; then
  # Vault mode: non-secret build config comes from .env.build (GitHub variables, plaintext).
  # Runtime secrets are in .env.age (encrypted) and are NOT read here. The only secret the
  # build genuinely needs is GITHUB_TOKEN (content:pull) — a scoped content-repo credential,
  # not a high-value runtime secret — which GitHub passes in the clear to this deploy step.
  set -a
  # shellcheck disable=SC1091
  source "$RELEASE/.env.build"
  set +a
  # GITHUB_TOKEN already exported into the environment by the deploy step (build-time only).
  if [[ -z "${TURNSTILE_SITE_KEY:-}" ]]; then
    echo "ERROR: TURNSTILE_SITE_KEY is required (from .env.build)." >&2
    exit 1
  fi
else
  # Legacy mode: explicit allowlist from the plaintext .env. Keeps high-value runtime secrets
  # (API keys, email, payments, MCP, DB creds) out of the build environment. GITHUB_TOKEN and
  # SESSION_SECRET stay here only until the vault (.env.build/.env.age) is activated.
  for __k in VITE_BREATHECODE_HOST VITE_CACHE_DIR SITE_URL LOG_LEVEL GITHUB_TOKEN \
             TURNSTILE_SITE_KEY TURNSTILE_SECRET_KEY SESSION_SECRET; do
    __v="$(env_value .env "$__k")"
    [[ -n "$__v" ]] && export "$__k=$__v"
  done
  unset __k __v
  if [[ -z "${TURNSTILE_SITE_KEY:-}" || -z "${TURNSTILE_SECRET_KEY:-}" ]]; then
    echo "ERROR: TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY are required." >&2
    exit 1
  fi
fi

if [[ "$CONTENT_DISK_CHECK_PENDING" == "1" ]]; then
  content_disk_check pre-build || content_left_behind pre-build
fi

echo "[deploy] pulling content (blocking, pre-flip)"
npm run content:pull -- --required
fix_site_dirs_group_access

echo "[deploy] compiling"
npm run build

abort_requested && handle_abort

echo "[deploy] validating pipeline SQLite migrations (dry-run)"
npm run ensure:pipeline-db -- --dry-run
abort_requested && handle_abort

echo "[deploy] prebuilding public HTML (before traffic flip)"
# Also the page render check: exits 1 (current untouched) when a content type with 5+
# pages renders over 10% empty, unless SKIP_RENDER_GATE=1. RENDER_GATE lines → Actions summary.
NODE_ENV=production node dist/prebuild-html-cache.js
abort_requested && handle_abort

# Intentionally clear flags after pull wrote them — boot hash-diff catches newer content.
clear_bootstrap_complete_flags

# Pause staff/agent saves until the new release runs; lift it if we exit before the flip.
trap 'resume_live_writes; release_lock' EXIT
echo "[deploy] content check (pre-flip): pausing saves and pushing what is left"
content_flush_check pre-flip true

PREV_TARGET=""
if [[ -L "$CURRENT_LINK" || -d "$CURRENT_LINK" ]]; then
  PREV_TARGET="$(readlink -f "$CURRENT_LINK" || true)"
fi

echo "[deploy] pointing current -> releases/$RELEASE_NAME"
ln -sfn "releases/$RELEASE_NAME" "$CURRENT_LINK"

restart_website() {
  if systemctl cat website.service >/dev/null 2>/dev/null; then
    # pm2-runtime under website.service supervises web + MCP + Sidequest + Qdrant
    sudo systemctl restart website
  else
    echo "[deploy] website.service not installed — skip restart"
  fi
}

restart_website
# The paused process is gone; the new one (or a rolled-back one) starts unpaused.
CONTENT_WRITES_PAUSED=0

rollback() {
  echo "[deploy] health failed — rolling back current" >&2
  if [[ -n "$PREV_TARGET" && -d "$PREV_TARGET" ]]; then
    ln -sfn "releases/$(basename "$PREV_TARGET")" "$CURRENT_LINK"
    restart_website
  else
    echo "[deploy] no previous release to restore" >&2
  fi
  # Drop failed sibling build (never the rolled-back live tree).
  if [[ -d "$RELEASE" && "$RELEASE" != "$PREV_TARGET" ]]; then
    assert_not_live_release "$RELEASE"
    echo "[deploy] removing failed build $RELEASE" >&2
    chmod -R u+w "$RELEASE" 2>/dev/null || true
    if ! rm -rf "$RELEASE"; then
      echo "[deploy] WARNING: could not fully remove $RELEASE (runtime-owned site_*/.cache?)" >&2
    fi
  fi
}

echo "[deploy] waiting for health"
ok=0
for _ in $(seq 1 "$HEALTH_TRIES"); do
  if curl -fsS http://127.0.0.1:5000/health >/dev/null; then
    curl -fsS http://127.0.0.1:5000/health || true
    echo
    ok=1
    break
  fi
  sleep "$HEALTH_SLEEP"
done

if [[ "$ok" -ne 1 ]]; then
  rollback
  echo "ERROR: app did not become healthy within $((HEALTH_TRIES * HEALTH_SLEEP))s" >&2
  exit 1
fi

# Optional Cloudflare edge purge (HTML CDN). Never fails the deploy.
# Needs CLOUDFLARE_ZONE_ID + CLOUDFLARE_API_TOKEN with Zone → Cache Purge.
# Token may be the same env used for Browser Rendering; grant purge on it when CF is enabled.
if [[ -n "${CLOUDFLARE_ZONE_ID:-}" && -n "${CLOUDFLARE_API_TOKEN:-}" ]]; then
  echo "[deploy] purging Cloudflare cache (zone ${CLOUDFLARE_ZONE_ID})"
  if ! curl -fsS -X POST \
    "https://api.cloudflare.com/client/v4/zones/${CLOUDFLARE_ZONE_ID}/purge_cache" \
    -H "Authorization: Bearer ${CLOUDFLARE_API_TOKEN}" \
    -H "Content-Type: application/json" \
    --data '{"purge_everything":true}' >/dev/null; then
    echo "[deploy] WARNING: Cloudflare purge failed (release stays live)" >&2
  fi
else
  echo "[deploy] skip Cloudflare purge (CLOUDFLARE_ZONE_ID / CLOUDFLARE_API_TOKEN unset)"
fi

echo "[deploy] pruning old releases (keep active + $KEEP_RELEASES others)"
ACTIVE="$(live_release_path)"
# shellcheck disable=SC2012
mapfile -t ALL_RELEASES < <(ls -1dt "$APP_ROOT"/releases/*/ 2>/dev/null | sed 's:/*$::' || true)
others=0
for dir in "${ALL_RELEASES[@]:-}"; do
  [[ -n "$dir" ]] || continue
  if [[ -n "$ACTIVE" && "$dir" == "$ACTIVE" ]]; then
    continue
  fi
  others=$((others + 1))
  if [[ "$others" -gt "$KEEP_RELEASES" ]]; then
    assert_not_live_release "$dir"
    echo "[deploy] removing $dir"
    chmod -R u+w "$dir" 2>/dev/null || true
    # Non-fatal: flip already succeeded. Old trees may still have runtime-owned
    # site_*/.cache from before setgid/UMask=0002.
    if ! rm -rf "$dir"; then
      echo "[deploy] WARNING: could not fully remove $dir (check site_*/.cache ownership)" >&2
    fi
  fi
done

echo "[deploy] pruning .deploy-state older than 7 days"
find "$STATE_DIR" -maxdepth 1 \( -name '*.log' -o -name '*.done' -o -name '*.abort' \) \
  -mtime +7 -type f -delete 2>/dev/null || true

WD="$(systemctl show -p WorkingDirectory --value website.service 2>/dev/null || true)"
if [[ -n "$WD" && "$WD" != "$CURRENT_LINK" && "$WD" != "$CURRENT_LINK/" ]]; then
  echo "[deploy] WARNING: website.service WorkingDirectory is '$WD'" >&2
  echo "[deploy] WARNING: set it to $CURRENT_LINK (and EnvironmentFile=$CURRENT_LINK/.env) so restarts use this release." >&2
fi

rm -f "$ABORT_FLAG"

# A/B check: re-verify page tests through the public URL. Never fails the deploy;
# results land in the log (AB_CHECK lines → Actions summary), the Health tab, and system alerts.
echo "[deploy] A/B check (sites with A/B testing set up)"
sleep 20
AB_JSON="$(curl -sS --max-time 420 -X POST -H 'Content-Type: application/json' \
  -d "{\"deploy_sha\":\"${DEPLOY_SHA}\"}" \
  http://127.0.0.1:5000/api/internal/ab-testing/check-all 2>/dev/null || true)"
if [[ -n "$AB_JSON" ]]; then
  printf '%s' "$AB_JSON" | node -e '
    let s = "";
    process.stdin.on("data", (d) => (s += d));
    process.stdin.on("end", () => {
      try {
        const j = JSON.parse(s);
        for (const l of j.lines || []) console.log(l);
        if (j.error) console.log("AB_CHECK site=- result=inconclusive summary=\"" + j.error + "\"");
      } catch {
        console.log("AB_CHECK site=- result=inconclusive summary=\"unreadable response\"");
      }
    });
  ' || true
else
  echo "AB_CHECK site=- result=inconclusive summary=\"check hook did not respond\""
fi

echo "[deploy] done $DEPLOY_SHA (current → releases/$RELEASE_NAME)"
