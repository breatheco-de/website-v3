#!/usr/bin/env bash
# Build a source+lockfile tarball of the Caxton app for Packer (no node_modules, no site_*, no .git).
# Run from packaging/digitalocean or repo root.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
OUT_DIR="$(cd "$(dirname "$0")/.." && pwd)/dist"
OUT="${OUT_DIR}/caxton-release.tgz"

mkdir -p "${OUT_DIR}"

echo "[tarball] packing ${ROOT} → ${OUT}"
tar -C "${ROOT}" -czf "${OUT}" \
  --exclude='./node_modules' \
  --exclude='./.git' \
  --exclude='./site_*' \
  --exclude='./data' \
  --exclude='./.cache' \
  --exclude='./.local' \
  --exclude='./dist' \
  --exclude='./artifacts' \
  --exclude='./packaging/digitalocean/dist' \
  --exclude='./.env' \
  --exclude='./sites.yml' \
  --exclude='./coverage' \
  --exclude='**/.DS_Store' \
  .

ls -lh "${OUT}"
echo "[tarball] done: ${OUT}"
echo "Next: packer build -var \"release_tarball=${OUT}\" marketplace-image.pkr.hcl"
