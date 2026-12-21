#!/usr/bin/env bash
# Production entrypoint: pm2-runtime supervises web + MCP + Sidequest.
# Semantic search is embedded (LanceDB under PROJECT_ROOT/.cache/lancedb), no extra process.
# systemd: website.service / caxton.service ExecStart=…/scripts/start-production.sh
#
# PACKAGE_ROOT = engine tree (dist, ecosystem) — defaults to this script's parent.
# PROJECT_ROOT = durable site data (data, .cache, .local) — WEBLIFY_PROJECT_ROOT or PACKAGE_ROOT.
set -euo pipefail

PACKAGE_ROOT="${WEBLIFY_PACKAGE_ROOT:-}"
if [[ -z "${PACKAGE_ROOT}" ]]; then
  PACKAGE_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
fi
PACKAGE_ROOT="$(cd "${PACKAGE_ROOT}" && pwd)"
PROJECT_ROOT="${WEBLIFY_PROJECT_ROOT:-${PACKAGE_ROOT}}"
PROJECT_ROOT="$(cd "${PROJECT_ROOT}" && pwd)"

export WEBLIFY_PACKAGE_ROOT="${PACKAGE_ROOT}"
export WEBLIFY_PROJECT_ROOT="${PROJECT_ROOT}"

cd "${PACKAGE_ROOT}"

export NODE_ENV="${NODE_ENV:-production}"

if [[ -z "${TURNSTILE_SITE_KEY:-}" ]]; then
  echo "ERROR: TURNSTILE_SITE_KEY is required in production. Set it and restart." >&2
  exit 1
fi
if [[ -z "${TURNSTILE_SECRET_KEY:-}" ]]; then
  echo "ERROR: TURNSTILE_SECRET_KEY is required in production. Set it and restart." >&2
  exit 1
fi

if [[ ! -f dist/index.js ]]; then
  echo "ERROR: dist/index.js not found. Run npm run build first." >&2
  exit 1
fi
if [[ ! -f dist/sidequest-worker.js ]]; then
  echo "ERROR: dist/sidequest-worker.js not found. Run npm run build first." >&2
  exit 1
fi
if [[ ! -f dist/sidequest.jobs.js ]]; then
  echo "ERROR: dist/sidequest.jobs.js not found. Run npm run build first." >&2
  exit 1
fi
if [[ ! -f ecosystem.config.cjs ]]; then
  echo "ERROR: ecosystem.config.cjs not found." >&2
  exit 1
fi

# Durable dirs live on PROJECT_ROOT (Marketplace: /opt/caxton).
# A previous release's .local/bin/qdrant and .cache/qdrant-storage are left in place on purpose:
# rolling back to that release finds its vectors. A follow-up release removes them.
MODEL_CACHE_DIR="${PROJECT_ROOT}/.cache/xenova-models"
VECTOR_DIR="${PROJECT_ROOT}/.cache/lancedb"

mkdir -p "${PROJECT_ROOT}/.local/bin" "${MODEL_CACHE_DIR}" "${VECTOR_DIR}" "${PROJECT_ROOT}/data"

if [[ -f dist/mcp-server.js ]]; then
  echo "[start] MCP artifact present — pm2 will supervise mcp"
else
  echo "[start] dist/mcp-server.js not found — pm2 will skip mcp" >&2
fi

export PM2_HOME="${PM2_HOME:-$PROJECT_ROOT/data/.pm2}"
mkdir -p "${PM2_HOME}"

echo "[start] Starting pm2-runtime (web + sidequest + optional mcp) package=${PACKAGE_ROOT} project=${PROJECT_ROOT}"
exec npx pm2-runtime start ecosystem.config.cjs
