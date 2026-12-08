#!/usr/bin/env bash
# Thin wrapper: vendor DigitalOcean Marketplace cleanup script at build time.
set -euo pipefail

TMP=$(mktemp)
curl -fsSL -o "${TMP}" \
  https://raw.githubusercontent.com/digitalocean/marketplace-partners/master/scripts/90-cleanup.sh
chmod +x "${TMP}"
bash "${TMP}"
rm -f "${TMP}"
