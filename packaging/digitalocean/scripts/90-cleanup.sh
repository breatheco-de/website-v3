#!/usr/bin/env bash
# Thin wrapper: vendor DigitalOcean Marketplace cleanup + purge droplet-agent (img_check).
set -euo pipefail

TMP=$(mktemp)
curl -fsSL -o "${TMP}" \
  https://raw.githubusercontent.com/digitalocean/marketplace-partners/master/scripts/90-cleanup.sh
chmod +x "${TMP}"
bash "${TMP}"
rm -f "${TMP}"

# Marketplace img_check fails if droplet-agent /opt/digitalocean remains after Packer.
export DEBIAN_FRONTEND=noninteractive
apt-get -qqy purge droplet-agent 2>/dev/null || true
apt-get -qqy autoremove --purge 2>/dev/null || true
rm -rf /opt/digitalocean /etc/digitalocean 2>/dev/null || true

echo "[cleanup] droplet-agent purged (if present)"
