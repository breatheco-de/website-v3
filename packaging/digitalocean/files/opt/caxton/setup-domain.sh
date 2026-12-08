#!/usr/bin/env bash
# Optional: attach a domain + Let's Encrypt, update SITE_URL, reload nginx/caxton.
# Usage: sudo /opt/caxton/marketplace/setup-domain.sh example.com
set -euo pipefail

DOMAIN="${1:-}"
if [[ -z "${DOMAIN}" ]]; then
  echo "Usage: $0 <domain>" >&2
  exit 1
fi

if [[ $EUID -ne 0 ]]; then
  echo "Run as root (sudo)." >&2
  exit 1
fi

apt-get -qqy update
apt-get -qqy install certbot python3-certbot-nginx

# Update nginx server_name
CONF=/etc/nginx/sites-available/caxton
sed -i "s/server_name _;/server_name ${DOMAIN};/" "${CONF}"
nginx -t
systemctl reload nginx

certbot --nginx -d "${DOMAIN}" --non-interactive --agree-tos --register-unsafely-without-email || {
  echo "Certbot failed — check DNS A record for ${DOMAIN} points at this Droplet, then retry." >&2
  exit 1
}

ENV_FILE=/opt/caxton/.env
if grep -q '^SITE_URL=' "${ENV_FILE}"; then
  sed -i "s|^SITE_URL=.*|SITE_URL=https://${DOMAIN}|" "${ENV_FILE}"
else
  echo "SITE_URL=https://${DOMAIN}" >> "${ENV_FILE}"
fi

systemctl restart caxton.service
echo "Done. Open https://${DOMAIN} and finish first-admin if you have not already."
