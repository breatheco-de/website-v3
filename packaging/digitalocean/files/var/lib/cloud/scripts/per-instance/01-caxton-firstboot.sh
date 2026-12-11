#!/usr/bin/env bash
# Runs once per Droplet created from this image. Generates secrets; provisional site; enables Caxton.
set -euo pipefail

CAXTON_HOME=/opt/caxton
ENV_FILE="${CAXTON_HOME}/.env"
MARKER=/var/lib/cloud/instance/caxton-firstboot-done

if [[ -f "${MARKER}" ]]; then
  exit 0
fi

rand_secret() {
  openssl rand -base64 32 | tr -d '\n=/' | head -c 43
}

# Public IPv4 (metadata) for SITE_URL until the owner sets a domain
PUBLIC_IP=$(curl -fsS --max-time 5 http://169.254.169.254/metadata/v1/interfaces/public/0/ipv4/address 2>/dev/null || true)
if [[ -z "${PUBLIC_IP}" ]]; then
  PUBLIC_IP=$(hostname -I 2>/dev/null | awk '{print $1}')
fi
SITE_URL="http://${PUBLIC_IP:-127.0.0.1}"

SESSION_SECRET="$(rand_secret)"
MCP_SERVER_SECRET="$(rand_secret)"

cat > "${ENV_FILE}" <<EOF
# Written by Caxton Marketplace first-boot ($(date -u +%Y-%m-%dT%H:%M:%SZ))
NODE_ENV=production
PORT=5000
SITE_URL=${SITE_URL}
SESSION_SECRET=${SESSION_SECRET}
MCP_SERVER_SECRET=${MCP_SERVER_SECRET}
# Cloudflare Turnstile always-pass test keys — replace with your own for production leads
TURNSTILE_SITE_KEY=1x00000000000000000000AA
TURNSTILE_SECRET_KEY=1x0000000000000000000000000000000AA
CAXTON_MARKETPLACE=1
WEBLIFY_PROJECT_ROOT=${CAXTON_HOME}
WEBLIFY_PACKAGE_ROOT=${CAXTON_HOME}/current
CAXTON_UPDATE_REPO=breatheco-de/website-v3
EOF
chmod 600 "${ENV_FILE}"

mkdir -p "${CAXTON_HOME}/data" "${CAXTON_HOME}/.local" "${CAXTON_HOME}/.cache"
if [[ ! -e "${CAXTON_HOME}/current" ]]; then
  echo "[caxton-firstboot] WARNING: ${CAXTON_HOME}/current missing — flat install; in-app Update disabled"
fi

# Provisional sites.yml + empty scaffold (WordPress-style; wizard finishes mandatory fields)
if [[ -d "${CAXTON_HOME}/current" ]]; then
  export WEBLIFY_PROJECT_ROOT="${CAXTON_HOME}"
  export WEBLIFY_PACKAGE_ROOT="${CAXTON_HOME}/current"
  # Load nvm-less node from PATH (NodeSource install)
  if [[ -x "${CAXTON_HOME}/current/node_modules/.bin/tsx" ]]; then
    (
      cd "${CAXTON_HOME}/current"
      env WEBLIFY_PROJECT_ROOT="${CAXTON_HOME}" \
        ./node_modules/.bin/tsx scripts/ensure-provisional-site.ts "${PUBLIC_IP:-127.0.0.1}" \
        || node --import tsx scripts/ensure-provisional-site.ts "${PUBLIC_IP:-127.0.0.1}" \
        || true
    )
  fi
  if [[ ! -f "${CAXTON_HOME}/sites.yml" ]]; then
    # Bash fallback if tsx unavailable
    mkdir -p "${CAXTON_HOME}/site_default/pages/home" "${CAXTON_HOME}/site_default/menus" "${CAXTON_HOME}/site_default/images"
    cat > "${CAXTON_HOME}/sites.yml" <<YML
# Provisional — finish setup in the browser (or CLI / MCP)
"${PUBLIC_IP:-127.0.0.1}":
  content_folder: site_default
YML
    cat > "${CAXTON_HOME}/site_default/settings.yml" <<'YML'
i18n:
  defaultLocale: en
  locales:
    - en
home_page:
  type: page
  slug: home
YML
    cat > "${CAXTON_HOME}/site_default/content-types.yml" <<'YML'
page:
  directory: pages
  field_mapping:
    title: title
    _slug: slug
    _locale: locale
  url_pattern:
    en: /en/:slug
YML
    echo '{"images":[],"presets":[]}' > "${CAXTON_HOME}/site_default/image-registry.json"
    printf 'redirects: []\n' > "${CAXTON_HOME}/site_default/custom-redirects.yml"
    cat > "${CAXTON_HOME}/site_default/variables.yml" <<'YML'
brand.title:
  default: "My site"
brand.logo:
  default: ""
brand.logo_dark:
  default: ""
YML
    touch "${CAXTON_HOME}/site_default/images/.gitkeep"
    cat > "${CAXTON_HOME}/site_default/pages/home/_common.yml" <<'YML'
slug: home
title: "Welcome"
published_at: "2020-01-01T00:00:00.000Z"
YML
    cat > "${CAXTON_HOME}/site_default/pages/home/en.yml" <<'YML'
slug: home
meta:
  page_title: "Welcome"
  description: "Empty Caxton site — finish setup to name it."
  redirects:
    - /en/home
sections:
  - type: hero
    version: "1.0"
    variant: singleColumn
    title: "Your site is ready"
    subtitle: "Finish setup in the staff tools or the setup page, then edit this page."
YML
  fi
fi

systemctl daemon-reload
systemctl enable caxton.service
systemctl restart caxton.service || systemctl start caxton.service

for _ in 1 2 3 4 5 6 7 8 9 10; do
  if curl -fsS --max-time 2 http://127.0.0.1:5000/health >/dev/null 2>&1; then
    break
  fi
  sleep 3
done

mkdir -p "$(dirname "${MARKER}")"
touch "${MARKER}"
echo "[caxton-firstboot] SITE_URL=${SITE_URL} — open in a browser to finish setup (admin + site name)"
