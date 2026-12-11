#!/usr/bin/env bash
# Link real site_* content from a sibling website-content-folders clone for cloud agents.
# See docs/cloud-agent-environments.md
set -euo pipefail

RESET=0
REF_ARG=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --reset) RESET=1; shift ;;
    --ref)
      if [[ $# -lt 2 ]]; then
        echo "error: --ref requires a commit SHA or branch" >&2
        exit 1
      fi
      REF_ARG="$2"
      shift 2
      ;;
    -h|--help)
      cat <<'EOF'
Usage: npm run cloud:content [-- --reset] [-- --ref <sha-or-branch>]

Symlink site_* from a sibling content clone and install sites.yml.
Default content dir: ../website-content-folders (or $CONTENT_DIR)
Default ref: origin/main (or $CONTENT_REF / --ref)

Cloud remote (CLAUDE_CODE_REMOTE=true, CURSOR_CLOUD=true|1, or CAXTON_CLOUD_REMOTE=true|1):
  overwrites app sites.yml from the content clone; setup failures are fatal.

EOF
      exit 0
      ;;
    *)
      echo "error: unknown argument: $1 (try --help)" >&2
      exit 1
      ;;
  esac
done

APP_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$APP_ROOT"

is_cloud_remote() {
  local v
  v="${CLAUDE_CODE_REMOTE:-}"
  [[ "$v" == "true" || "$v" == "1" ]] && return 0
  v="${CURSOR_CLOUD:-}"
  [[ "$v" == "true" || "$v" == "1" ]] && return 0
  v="${CAXTON_CLOUD_REMOTE:-}"
  [[ "$v" == "true" || "$v" == "1" ]] && return 0
  return 1
}

CONTENT_DIR="${CONTENT_DIR:-}"
if [[ -z "$CONTENT_DIR" ]]; then
  CONTENT_DIR="$(cd "$APP_ROOT/.." && pwd)/website-content-folders"
fi
# Normalize to absolute
if [[ ! -d "$CONTENT_DIR" ]]; then
  # try relative to app parent without resolving missing path
  :
fi
if [[ -d "$CONTENT_DIR" ]]; then
  CONTENT_DIR="$(cd "$CONTENT_DIR" && pwd)"
fi

REF="${REF_ARG:-${CONTENT_REF:-origin/main}}"

HEALTH_OK=1
WARNINGS=()
LINKED_SITES=()
BLOCKED_SITES=()

warn() { WARNINGS+=("$1"); echo "warning: $1" >&2; }
fail() { echo "error: $1" >&2; exit 1; }

if [[ ! -d "$CONTENT_DIR/.git" ]]; then
  fail "Content clone not found at ${CONTENT_DIR}.
Fix: attach/clone breatheco-de/website-content-folders next to this repo (sibling folder website-content-folders), or set CONTENT_DIR to that checkout.
See docs/cloud-agent-environments.md"
fi

echo "== cloud:content =="
echo "app:     $APP_ROOT"
echo "content: $CONTENT_DIR"
echo "ref:     $REF"
echo "reset:   $RESET"
echo "cloud:   $(is_cloud_remote && echo yes || echo no)"

# --- git sync content clone ---
(
  cd "$CONTENT_DIR"
  git fetch --quiet origin || warn "git fetch origin failed; using existing refs"
  if [[ $RESET -eq 1 ]]; then
    # Resolve ref to a commit; accept origin/main, main, or raw SHA
    TARGET="$REF"
    if git rev-parse --verify -q "$REF" >/dev/null; then
      TARGET="$(git rev-parse "$REF")"
    elif git rev-parse --verify -q "origin/${REF#origin/}" >/dev/null; then
      TARGET="$(git rev-parse "origin/${REF#origin/}")"
    else
      fail "Cannot resolve content ref '$REF' in $CONTENT_DIR"
    fi
    git reset --hard "$TARGET"
    git clean -fd
  else
    if [[ -n "$(git status --porcelain 2>/dev/null)" ]]; then
      warn "Content clone has local changes; keeping them (pass --reset for a clean replica at $REF)"
    else
      # Fast-forward when possible
      if [[ "$REF" == "origin/main" ]] || [[ "$REF" == "main" ]]; then
        if git merge-base --is-ancestor HEAD origin/main 2>/dev/null; then
          git merge --ff-only origin/main >/dev/null 2>&1 || warn "Could not fast-forward to origin/main"
        fi
      else
        if git rev-parse --verify -q "$REF" >/dev/null; then
          git checkout --quiet "$REF" 2>/dev/null || warn "Could not checkout $REF (dirty or missing); staying on $(git rev-parse --short HEAD)"
        fi
      fi
    fi
  fi
)

CONTENT_SHA="$(cd "$CONTENT_DIR" && git rev-parse HEAD)"
CONTENT_SHA_SHORT="$(cd "$CONTENT_DIR" && git rev-parse --short HEAD)"
echo "content SHA: $CONTENT_SHA ($CONTENT_SHA_SHORT)"

# --- symlink site_* ---
shopt -s nullglob
SITE_DIRS=("$CONTENT_DIR"/site_*)
if [[ ${#SITE_DIRS[@]} -eq 0 ]]; then
  fail "No site_* folders in $CONTENT_DIR"
fi

for src in "${SITE_DIRS[@]}"; do
  [[ -d "$src" ]] || continue
  name="$(basename "$src")"
  dest="$APP_ROOT/$name"
  if [[ -L "$dest" ]]; then
    rm -f "$dest"
    ln -s "$src" "$dest"
    LINKED_SITES+=("$name")
  elif [[ -e "$dest" ]]; then
    if [[ $RESET -eq 1 ]]; then
      rm -rf "$dest"
      ln -s "$src" "$dest"
      LINKED_SITES+=("$name")
    else
      warn "$name exists as a real directory (not a symlink). Leaving it alone; pass --reset to replace with a symlink to the content clone."
      BLOCKED_SITES+=("$name")
      HEALTH_OK=0
    fi
  else
    ln -s "$src" "$dest"
    LINKED_SITES+=("$name")
  fi
  # check:sites requires these; empty images/ is often untracked in content Git
  if [[ -L "$APP_ROOT/$name" ]]; then
    for req in images menus pages; do
      if [[ ! -d "$src/$req" ]]; then
        mkdir -p "$src/$req"
        if [[ "$req" == "images" && ! -f "$src/images/.gitkeep" ]]; then
          touch "$src/images/.gitkeep"
        fi
        warn "Created missing $name/$req (required scaffold)"
      fi
    done
  fi
done

# Site schemas under the content clone resolve deps by walking up from the realpath.
# Point the content clone at the app's node_modules so `import "zod"` works without
# NODE_OPTIONS=--preserve-symlinks (which breaks npm/tsx).
if [[ -d "$APP_ROOT/node_modules" ]]; then
  ln -sfn "$APP_ROOT/node_modules" "$CONTENT_DIR/node_modules"
fi

# --- sites.yml ---
SRC_SITES="$CONTENT_DIR/sites.yml"
DEST_SITES="$APP_ROOT/sites.yml"
if [[ ! -f "$SRC_SITES" ]]; then
  fail "Missing $SRC_SITES.
Fix: add sites.yml to the content repo root (copy of GCS multisite-global/sites.yml). See docs/cloud-agent-environments.md"
fi

if is_cloud_remote; then
  cp "$SRC_SITES" "$DEST_SITES"
  echo "sites.yml: copied from content clone (cloud overwrite)"
elif [[ ! -f "$DEST_SITES" ]]; then
  cp "$SRC_SITES" "$DEST_SITES"
  echo "sites.yml: installed (was missing)"
else
  if ! cmp -s "$SRC_SITES" "$DEST_SITES"; then
    warn "App sites.yml differs from content clone; left existing file alone (cloud remote would overwrite)."
  else
    echo "sites.yml: already present and matches content clone"
  fi
fi

# Warn if content has site_* not listed in sites.yml
while IFS= read -r name; do
  [[ -z "$name" ]] && continue
  if ! grep -E "^[[:space:]]*content_folder:[[:space:]]*${name}[[:space:]]*$" "$SRC_SITES" >/dev/null; then
    warn "Content has $name but sites.yml does not list that content_folder"
  fi
done < <(for src in "${SITE_DIRS[@]}"; do [[ -d "$src" ]] && basename "$src"; done)

# --- npm ci if needed ---
need_ci=0
if [[ ! -d "$APP_ROOT/node_modules" ]]; then
  need_ci=1
elif [[ -f "$APP_ROOT/package-lock.json" ]] && [[ "$APP_ROOT/package-lock.json" -nt "$APP_ROOT/node_modules" ]]; then
  need_ci=1
fi
if [[ $need_ci -eq 1 ]]; then
  echo "Running npm ci (node_modules missing or older than package-lock.json)…"
  npm ci
else
  echo "npm ci: skipped (node_modules up to date)"
fi

# --- health checks ---
run_check() {
  local label="$1"
  shift
  echo "check: $label"
  if "$@"; then
    echo "  ok: $label"
  else
    echo "  FAIL: $label" >&2
    HEALTH_OK=0
  fi
}

run_check "sites-yml" npm run check:sites-yml
run_check "sites" npm run check:sites
run_check "ensure:registry" npm run ensure:registry

echo ""
echo "======== cloud:content status ========"
echo "content SHA:  $CONTENT_SHA"
echo "content ref:  $REF"
echo "linked:       ${LINKED_SITES[*]:-(none)}"
if [[ ${#BLOCKED_SITES[@]} -gt 0 ]]; then
  echo "blocked dirs: ${BLOCKED_SITES[*]}"
fi
if [[ ${#WARNINGS[@]} -gt 0 ]]; then
  echo "warnings:     ${#WARNINGS[@]}"
  for w in "${WARNINGS[@]}"; do echo "  - $w"; done
fi
if [[ $HEALTH_OK -eq 1 ]]; then
  echo "health:       PASS"
  echo "======================================"
  exit 0
fi
echo "health:       FAIL"
echo "======================================"
if is_cloud_remote; then
  fail "cloud:content health checks failed. Fix the warnings above, ensure the content clone is attached, then re-run: npm run cloud:content [-- --reset]"
fi
exit 1
