#!/usr/bin/env bash
# Tag a Caxton Droplet engine release (caxton-vX.Y.Z). Bumps package.json, commits, tags;
# pushes only with --push (triggers .github/workflows/caxton-release.yml).
#
# Usage:
#   npm run release:caxton                 # interactive bump prompt
#   npm run release:caxton -- patch
#   npm run release:caxton -- minor --push
#   npm run release:caxton -- 1.2.3 --dry-run
#   npm run release:caxton -- patch --push --yes
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "${ROOT}"

usage() {
  cat <<'EOF'
Usage: npm run release:caxton -- [patch|minor|major|X.Y.Z] [--dry-run] [--yes] [--push]

If the bump is omitted, the script asks interactively (unless stdin is not a TTY).
Gates: on main, clean tree, not behind origin/main, tag does not exist.
CI: warns if not green; never blocks.
Without --push: commit + tag locally only (prints push commands).
EOF
}

BUMP=""
DRY_RUN=0
YES=0
DO_PUSH=0

for arg in "$@"; do
  case "${arg}" in
    --dry-run) DRY_RUN=1 ;;
    --yes|-y) YES=1 ;;
    --push) DO_PUSH=1 ;;
    -h|--help)
      usage
      exit 0
      ;;
    -*)
      echo "Unknown flag: ${arg}" >&2
      usage >&2
      exit 1
      ;;
    *)
      if [[ -n "${BUMP}" ]]; then
        echo "Unexpected argument: ${arg}" >&2
        usage >&2
        exit 1
      fi
      BUMP="${arg}"
      ;;
  esac
done

CURRENT="$(node -p "require('./package.json').version")"
if [[ ! "${CURRENT}" =~ ^[0-9]+\.[0-9]+\.[0-9]+([.-].*)?$ ]]; then
  echo "Invalid package.json version: ${CURRENT}" >&2
  exit 1
fi

bump_semver() {
  local ver="$1" kind="$2"
  local major minor patch
  if [[ "${ver}" =~ ^([0-9]+)\.([0-9]+)\.([0-9]+) ]]; then
    major="${BASH_REMATCH[1]}"
    minor="${BASH_REMATCH[2]}"
    patch="${BASH_REMATCH[3]}"
  else
    echo "Cannot parse version: ${ver}" >&2
    exit 1
  fi
  case "${kind}" in
    major) echo "$((major + 1)).0.0" ;;
    minor) echo "${major}.$((minor + 1)).0" ;;
    patch) echo "${major}.${minor}.$((patch + 1))" ;;
    *)
      echo "Unknown bump: ${kind}" >&2
      exit 1
      ;;
  esac
}

ask_bump() {
  local patch_v minor_v major_v choice
  patch_v="$(bump_semver "${CURRENT}" patch)"
  minor_v="$(bump_semver "${CURRENT}" minor)"
  major_v="$(bump_semver "${CURRENT}" major)"
  # Menu on stderr so only the chosen bump is captured on stdout
  echo "Current version: ${CURRENT}" >&2
  echo "Bump type?" >&2
  echo "  1) patch → ${patch_v}" >&2
  echo "  2) minor → ${minor_v}" >&2
  echo "  3) major → ${major_v}" >&2
  echo "  4) exact version (e.g. 1.2.3)" >&2
  read -r -p "Choose [1-4] (default 1): " choice
  case "${choice:-1}" in
    1|patch) echo "patch" ;;
    2|minor) echo "minor" ;;
    3|major) echo "major" ;;
    4|exact)
      local exact
      read -r -p "Exact version: " exact
      if [[ -z "${exact}" ]]; then
        echo "No version entered." >&2
        exit 1
      fi
      echo "${exact}"
      ;;
    *)
      # Allow typing patch/minor/major/X.Y.Z directly at the prompt
      echo "${choice}"
      ;;
  esac
}

if [[ -z "${BUMP}" ]]; then
  if [[ ! -t 0 ]]; then
    echo "Bump required when not interactive (patch|minor|major|X.Y.Z)." >&2
    usage >&2
    exit 1
  fi
  BUMP="$(ask_bump)"
fi

case "${BUMP}" in
  patch|minor|major)
    NEXT="$(bump_semver "${CURRENT}" "${BUMP}")"
    ;;
  *)
    NEXT="${BUMP#v}"
    if [[ ! "${NEXT}" =~ ^[0-9]+\.[0-9]+\.[0-9]+([.-].*)?$ ]]; then
      echo "Invalid version: ${BUMP} (use patch|minor|major or X.Y.Z)" >&2
      exit 1
    fi
    if [[ "${NEXT}" == "${CURRENT}" ]]; then
      echo "Version ${NEXT} is already in package.json — choose a higher bump." >&2
      exit 1
    fi
    ;;
esac

TAG="caxton-v${NEXT}"

echo "[release] current=${CURRENT} → next=${NEXT} tag=${TAG}"

# ── Gates ────────────────────────────────────────────────────────────────────
BRANCH="$(git rev-parse --abbrev-ref HEAD)"
if [[ "${BRANCH}" != "main" ]]; then
  echo "ERROR: Must be on main (currently ${BRANCH})." >&2
  exit 1
fi

if [[ -n "$(git status --porcelain)" ]]; then
  echo "ERROR: Working tree is not clean." >&2
  git status --short >&2
  exit 1
fi

echo "[release] fetching origin/main…"
git fetch origin main

LOCAL="$(git rev-parse HEAD)"
REMOTE="$(git rev-parse origin/main)"
if ! git merge-base --is-ancestor "${REMOTE}" "${LOCAL}"; then
  echo "ERROR: Local main is behind origin/main. Pull/rebase first." >&2
  exit 1
fi

if git rev-parse -q --verify "refs/tags/${TAG}" >/dev/null; then
  echo "ERROR: Tag ${TAG} already exists locally." >&2
  exit 1
fi

if git ls-remote --tags origin "refs/tags/${TAG}" | grep -q .; then
  echo "ERROR: Tag ${TAG} already exists on origin." >&2
  exit 1
fi

# ── CI warn (3C) ─────────────────────────────────────────────────────────────
warn_ci() {
  if ! command -v gh >/dev/null 2>&1; then
    echo "[release] WARN: gh not found — skipping CI check."
    return
  fi
  local conclusion=""
  conclusion="$(
    gh run list --branch main --workflow CI --limit 1 --json conclusion,headSha,status,databaseId \
      --jq '.[0] // empty | "\(.status)|\(.conclusion // "")|\(.headSha // "")"' 2>/dev/null || true
  )"
  if [[ -z "${conclusion}" ]]; then
    echo "[release] WARN: No CI run found for main — continuing."
    return
  fi
  local status run_conclusion head_sha
  IFS='|' read -r status run_conclusion head_sha <<<"${conclusion}"
  if [[ "${status}" != "completed" ]]; then
    echo "[release] WARN: Latest CI on main is still ${status} (HEAD check is advisory)."
    return
  fi
  if [[ "${run_conclusion}" != "success" ]]; then
    echo "[release] WARN: Latest CI on main concluded ${run_conclusion} (not blocking)."
    return
  fi
  if [[ -n "${head_sha}" && "${head_sha}" != "${LOCAL}" ]]; then
    echo "[release] WARN: Latest green CI is for ${head_sha:0:7}, local HEAD is ${LOCAL:0:7}."
    return
  fi
  echo "[release] CI: latest main run is green."
}
warn_ci

# ── Confirm ──────────────────────────────────────────────────────────────────
if [[ "${DRY_RUN}" -eq 1 ]]; then
  echo "[release] DRY RUN — would set package.json to ${NEXT}, commit, tag ${TAG}${DO_PUSH:+, push origin main + ${TAG}}"
  exit 0
fi

if [[ "${YES}" -ne 1 ]]; then
  read -r -p "Release ${TAG}? [y/N] " answer
  case "${answer}" in
    y|Y|yes|YES) ;;
    *)
      echo "Aborted."
      exit 1
      ;;
  esac
fi

# ── Bump + commit + tag ──────────────────────────────────────────────────────
node -e "
const fs = require('fs');
const p = 'package.json';
const j = JSON.parse(fs.readFileSync(p, 'utf8'));
j.version = process.argv[1];
fs.writeFileSync(p, JSON.stringify(j, null, 2) + '\n');
" "${NEXT}"

git add package.json
git commit -m "$(cat <<EOF
release: ${TAG}

EOF
)"
git tag "${TAG}"

echo "[release] committed and tagged ${TAG}"

if [[ "${DO_PUSH}" -eq 1 ]]; then
  echo "[release] pushing main and ${TAG}…"
  git push origin main
  git push origin "${TAG}"
  echo "[release] done — watch Caxton prebuilt release workflow for ${TAG}"
else
  echo "[release] local only. When ready:"
  echo "  git push origin main"
  echo "  git push origin ${TAG}"
fi
