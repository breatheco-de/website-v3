#!/usr/bin/env bash
# Build a fully prebuilt Caxton release tarball for in-Droplet updates (and optional Packer).
# Includes dist/ + production node_modules — Droplet only unpacks (no npm ci / build).
#
# Usage (from repo root or packaging/digitalocean):
#   ./scripts/build-prebuilt-release.sh [version]
# Env:
#   CAXTON_VERSION — default: package.json version or argument
#   SKIP_BUILD=1   — skip npm ci/build/prune (use existing dist + node_modules)
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
OUT_DIR="$(cd "$(dirname "$0")/.." && pwd)/dist"
VERSION="${1:-${CAXTON_VERSION:-}}"
if [[ -z "${VERSION}" ]]; then
  VERSION="$(node -p "require('${ROOT}/package.json').version")"
fi
# Strip leading v
VERSION="${VERSION#v}"

STAGE="$(mktemp -d)"
OUT="${OUT_DIR}/caxton-release-${VERSION}.tgz"
SUM="${OUT_DIR}/caxton-release-${VERSION}.tgz.sha256"

cleanup() { rm -rf "${STAGE}"; }
trap cleanup EXIT

mkdir -p "${OUT_DIR}"
cd "${ROOT}"

if [[ "${SKIP_BUILD:-}" != "1" ]]; then
  echo "[prebuilt] npm ci…"
  npm ci
  echo "[prebuilt] npm run build…"
  npm run build
  echo "[prebuilt] npm prune --omit=dev…"
  npm prune --omit=dev
fi

if [[ ! -f dist/index.js ]]; then
  echo "ERROR: dist/index.js missing — run a full build first" >&2
  exit 1
fi

# Droplets are linux-x64-gnu and only unpack node_modules, so LanceDB's native binary for that
# platform must be in this tree; otherwise semantic search is off on every install.
if [[ ! -d node_modules/@lancedb/lancedb-linux-x64-gnu ]]; then
  echo "ERROR: node_modules/@lancedb/lancedb-linux-x64-gnu missing — build on linux x64 (glibc)" >&2
  exit 1
fi
node -e "require('@lancedb/lancedb')" || {
  echo "ERROR: @lancedb/lancedb failed to load from this node_modules" >&2
  exit 1
}

echo "[prebuilt] staging ${VERSION}…"
mkdir -p "${STAGE}/caxton"
# Runtime tree (prebuilt)
cp -a dist "${STAGE}/caxton/"
cp -a node_modules "${STAGE}/caxton/"
cp package.json package-lock.json ecosystem.config.cjs "${STAGE}/caxton/"
mkdir -p "${STAGE}/caxton/scripts"
cp scripts/start-production.sh "${STAGE}/caxton/scripts/"
# Shared assets / schemas some runtime paths still resolve
cp -a shared "${STAGE}/caxton/"
cp -a attached_assets "${STAGE}/caxton/" 2>/dev/null || mkdir -p "${STAGE}/caxton/attached_assets"
echo "${VERSION}" > "${STAGE}/caxton/CAXTON_VERSION"

tar -C "${STAGE}" -czf "${OUT}" caxton
( cd "${OUT_DIR}" && shasum -a 256 "caxton-release-${VERSION}.tgz" > "caxton-release-${VERSION}.tgz.sha256" )

ls -lh "${OUT}" "${SUM}"
echo "[prebuilt] done: ${OUT}"
echo "Publish to GitHub Release tag caxton-v${VERSION} with these two assets."
