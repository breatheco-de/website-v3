#!/usr/bin/env bash
# Install Caxton into atomic layout: /opt/caxton/releases/<ver> + current symlink.
# Durable: .env, data/, sites.yml, site_*, marketplace/ stay at /opt/caxton.
# Packer may upload a source tarball (build here) or a prebuilt caxton/ tree.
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
  # Source dump may be repo root contents
  SRC="${TMP_EXTRACT}"
  if [[ ! -f "${SRC}/package.json" ]]; then
    # single top-level folder
    SRC="$(find "${TMP_EXTRACT}" -mindepth 1 -maxdepth 1 -type d | head -1)"
  fi
  mkdir -p "${RELEASE_DIR}"
  cp -a "${SRC}/." "${RELEASE_DIR}/"
  cd "${RELEASE_DIR}"
  # Temp env so tooling that reads dotenv does not crash during image build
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
  npm ci
  npm run build
  npm prune --omit=dev
  # Drop build-only cruft from release
  rm -rf .git site_* data .cache .local .env sites.yml packaging artifacts coverage 2>/dev/null || true
fi
rm -rf "${TMP_EXTRACT}"

echo "${VERSION}" > "${RELEASE_DIR}/CAXTON_VERSION"
ln -sfn "releases/${VERSION}" "${CAXTON_HOME}/current"
echo "${VERSION}" > "${CAXTON_HOME}/CAXTON_VERSION"

# Starter content (durable)
if [[ -d /tmp/caxton-starter ]]; then
  cp -a /tmp/caxton-starter/sites.yml "${CAXTON_HOME}/sites.yml"
  mkdir -p "${CAXTON_HOME}/site_caxton-starter"
  cp -a /tmp/caxton-starter/site_caxton-starter/. "${CAXTON_HOME}/site_caxton-starter/"
  rm -rf /tmp/caxton-starter
fi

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

# Helper scripts (durable)
mkdir -p "${CAXTON_HOME}/marketplace"
if [[ -d /opt/caxton-bundle ]]; then
  cp -a /opt/caxton-bundle/. "${CAXTON_HOME}/marketplace/"
  rm -rf /opt/caxton-bundle
fi
chmod +x "${CAXTON_HOME}/marketplace/"*.sh 2>/dev/null || true

chown -R root:root "${CAXTON_HOME}"
echo "[install] Caxton ${VERSION} at ${RELEASE_DIR} (current → releases/${VERSION})"
