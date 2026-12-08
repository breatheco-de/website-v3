#!/usr/bin/env bash
# Install Caxton from the Packer-uploaded release tarball into /opt/caxton.
# No customer secrets are written here — first-boot generates them per Droplet.
set -euo pipefail

CAXTON_HOME=/opt/caxton
mkdir -p "${CAXTON_HOME}"
tar -xzf /tmp/caxton-release.tgz -C "${CAXTON_HOME}"
rm -f /tmp/caxton-release.tgz

cd "${CAXTON_HOME}"

# Starter content pack (sites.yml + site_caxton-starter)
if [[ -d /tmp/caxton-starter ]]; then
  cp -a /tmp/caxton-starter/sites.yml "${CAXTON_HOME}/sites.yml"
  mkdir -p "${CAXTON_HOME}/site_caxton-starter"
  cp -a /tmp/caxton-starter/site_caxton-starter/. "${CAXTON_HOME}/site_caxton-starter/"
  rm -rf /tmp/caxton-starter
fi

# Template .env (first-boot fills secrets + SITE_URL). Never bake real secrets.
cat > "${CAXTON_HOME}/.env.marketplace-template" <<'EOF'
# Generated for DigitalOcean Marketplace 1-Click. First boot fills secrets + SITE_URL.
NODE_ENV=production
PORT=5000
# Cloudflare Turnstile always-pass test keys until you add your own in .env
TURNSTILE_SITE_KEY=1x00000000000000000000AA
TURNSTILE_SECRET_KEY=1x0000000000000000000000000000000AA
CAXTON_MARKETPLACE=1
EOF

# Placeholder .env so systemd EnvironmentFile exists before first boot (service stays disabled until then)
cp "${CAXTON_HOME}/.env.marketplace-template" "${CAXTON_HOME}/.env"
# Temporary secrets so npm scripts / build tooling that read env do not crash; replaced on first boot
echo "SESSION_SECRET=build-only-replaced-on-first-boot" >> "${CAXTON_HOME}/.env"
echo "MCP_SERVER_SECRET=build-only-replaced-on-first-boot" >> "${CAXTON_HOME}/.env"
echo "SITE_URL=http://127.0.0.1:5000" >> "${CAXTON_HOME}/.env"

echo "[install] npm ci (includes build tooling)…"
npm ci
echo "[install] npm run build…"
npm run build

# Drop build-only secrets from the image; first-boot rewrites .env
cp "${CAXTON_HOME}/.env.marketplace-template" "${CAXTON_HOME}/.env"

# Helper scripts from the Packer file provisioner
mkdir -p /opt/caxton/marketplace
if [[ -d /opt/caxton-bundle ]]; then
  cp -a /opt/caxton-bundle/. /opt/caxton/marketplace/
  rm -rf /opt/caxton-bundle
fi
chmod +x /opt/caxton/marketplace/*.sh 2>/dev/null || true

# Record version for MOTD / listing
echo "${CAXTON_VERSION:-unknown}" > /opt/caxton/CAXTON_VERSION
chown -R root:root "${CAXTON_HOME}"

echo "[install] Caxton installed at ${CAXTON_HOME}"
