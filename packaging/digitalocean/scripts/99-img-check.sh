#!/usr/bin/env bash
# Thin wrapper: vendor DigitalOcean Marketplace img_check at build time.
set -euo pipefail

TMP=$(mktemp)
curl -fsSL -o "${TMP}" \
  https://raw.githubusercontent.com/digitalocean/marketplace-partners/master/scripts/99-img-check.sh
chmod +x "${TMP}"
bash "${TMP}"
rm -f "${TMP}"
