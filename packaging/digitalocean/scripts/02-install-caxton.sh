#!/usr/bin/env bash
# Install Caxton into atomic layout: /opt/caxton/releases/<ver> + current symlink.
# Durable: .env, data/, sites.yml, site_*, marketplace/ stay at /opt/caxton.
# Packer may upload a source tarball (build here) or a prebuilt caxton/ tree.
# Customer site content is NOT baked — first-boot writes provisional sites.yml + scaffold.
set -euo pipefail

CAXTON_HOME=/opt/caxton
VERSION="${CAXTON_VERSION:-1.0.0}"
VERSION="${VERSION#v}"
RELEASE_DIR="${CAXTON_HOME}/releases/${VERSION}"

mkdir -p "${CAXTON_HOME}/releases" "${CAXTON_HOME}/data" "${CAXTON_HOME}/.local" "${CAXTON_HOME}/.cache"

# Detect prebuilt (top-level caxton/) vs source tree tarball
TMP_EXTRACT="$(mktemp -d)"
tar -xzf /tmp/caxton-release.tgz -C "${TMP_EXTRACT}"
rm -f /tmp/caxton-release.tgz

if [[ -d "${TMP_EXTRACT}/caxton/dist" && -f "${TMP_EXTRACT}/caxton/package.json" ]]; then
  echo "[install] prebuilt release detected"
  mkdir -p "${RELEASE_DIR}"
  cp -a "${TMP_EXTRACT}/caxton/." "${RELEASE_DIR}/"
else
  echo "[install] source tarball — npm ci + build into release…"
  SRC="${TMP_EXTRACT}"
  if [[ ! -f "${SRC}/package.json" ]]; then
    SRC="$(find "${TMP_EXTRACT}" -mindepth 1 -maxdepth 1 -type d | head -1)"
  fi
  mkdir -p "${RELEASE_DIR}"
  cp -a "${SRC}/." "${RELEASE_DIR}/"
  cd "${RELEASE_DIR}"
  cat > "${CAXTON_HOME}/.env" <<EOF
NODE_ENV=production
PORT=5000
SITE_URL=http://127.0.0.1:5000
SESSION_SECRET=build-only-replaced-on-first-boot
MCP_SERVER_SECRET=build-only-replaced-on-first-boot
TURNSTILE_SITE_KEY=1x00000000000000000000AA
TURNSTILE_SECRET_KEY=1x0000000000000000000000000000000AA
CAXTON_MARKETPLACE=1
WEBLIFY_PROJECT_ROOT=${CAXTON_HOME}
WEBLIFY_PACKAGE_ROOT=${RELEASE_DIR}
EOF
  # Build-only stub (not customer content) so any tooling that touches cwd is happy.
  mkdir -p "${RELEASE_DIR}/site_default/pages/home" "${CAXTON_HOME}/site_default"
  printf '%s\n' 'localhost:' '  content_folder: site_default' > "${RELEASE_DIR}/sites.yml"
  printf '%s\n' 'localhost:' '  content_folder: site_default' > "${CAXTON_HOME}/sites.yml"

  if [[ ! -f /swapfile-caxton-build ]]; then
    fallocate -l 4G /swapfile-caxton-build || dd if=/dev/zero of=/swapfile-caxton-build bs=1M count=4096
    chmod 600 /swapfile-caxton-build
    mkswap /swapfile-caxton-build
    swapon /swapfile-caxton-build
  fi
  # Export roots so prebuild/check:sites-yml see the stub (not only .env on disk).
  export WEBLIFY_PROJECT_ROOT="${CAXTON_HOME}"
  export WEBLIFY_PACKAGE_ROOT="${RELEASE_DIR}"
  # Scripts ON — native addons (better-sqlite3) must compile.
  npm ci
  # Global --ignore-scripts skips prebuild only; customer sites.yml is first-boot.
  # (Do not use `npm run build --ignore-scripts` — that passes the flag to the script.)
  npm --ignore-scripts run build
  npm prune --omit=dev
  # dist/index.js statically imports vite.config (dev middleware path). ESM resolves
  # that import at load time even when NODE_ENV=production — keep the plugin after prune.
  npm install --no-save "@vitejs/plugin-react@^6.0.2"
  npm rebuild better-sqlite3
  swapoff /swapfile-caxton-build 2>/dev/null || true
  rm -f /swapfile-caxton-build
  # Drop build-only stubs from the release package (durable tree lives under CAXTON_HOME).
  rm -rf .git site_* data .cache .local .env sites.yml packaging artifacts coverage 2>/dev/null || true
fi
rm -rf "${TMP_EXTRACT}"

echo "${VERSION}" > "${RELEASE_DIR}/CAXTON_VERSION"
ln -sfn "releases/${VERSION}" "${CAXTON_HOME}/current"
echo "${VERSION}" > "${CAXTON_HOME}/CAXTON_VERSION"

# Do not leave Packer build stubs as the customer site — first-boot recreates provisional.
rm -rf "${CAXTON_HOME}/site_caxton-starter" "${CAXTON_HOME}/site_default" 2>/dev/null || true
rm -f "${CAXTON_HOME}/sites.yml" 2>/dev/null || true
rm -rf /tmp/caxton-starter 2>/dev/null || true

# .env template (first-boot fills secrets)
cat > "${CAXTON_HOME}/.env.marketplace-template" <<EOF
# Generated for DigitalOcean Marketplace 1-Click. First boot fills secrets + SITE_URL.
NODE_ENV=production
PORT=5000
TURNSTILE_SITE_KEY=1x00000000000000000000AA
TURNSTILE_SECRET_KEY=1x0000000000000000000000000000000AA
CAXTON_MARKETPLACE=1
WEBLIFY_PROJECT_ROOT=${CAXTON_HOME}
WEBLIFY_PACKAGE_ROOT=${CAXTON_HOME}/current
CAXTON_UPDATE_REPO=breatheco-de/website-v3
EOF
cp "${CAXTON_HOME}/.env.marketplace-template" "${CAXTON_HOME}/.env"

mkdir -p "${CAXTON_HOME}/marketplace"
if [[ -d /opt/caxton-bundle ]]; then
  cp -a /opt/caxton-bundle/. "${CAXTON_HOME}/marketplace/"
  rm -rf /opt/caxton-bundle
fi
chmod +x "${CAXTON_HOME}/marketplace/"*.sh 2>/dev/null || true

chown -R root:root "${CAXTON_HOME}"
echo "[install] Caxton ${VERSION} at ${RELEASE_DIR} (current → releases/${VERSION}); site scaffold deferred to first-boot"
