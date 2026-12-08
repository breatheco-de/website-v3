#!/usr/bin/env bash
# Production entrypoint: pm2-runtime supervises web + MCP + Sidequest + Qdrant.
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

# Durable dirs live on PROJECT_ROOT (Marketplace: /opt/caxton)
QDRANT_BIN="${PROJECT_ROOT}/.local/bin/qdrant"
QDRANT_VERSION="v1.13.4"
STORAGE_DIR="${PROJECT_ROOT}/.cache/qdrant-storage"
MODEL_CACHE_DIR="${PROJECT_ROOT}/.cache/xenova-models"

mkdir -p "${PROJECT_ROOT}/.local/bin" "${STORAGE_DIR}" "${MODEL_CACHE_DIR}" "${PROJECT_ROOT}/data"

if [[ ! -f "${QDRANT_BIN}" ]]; then
  echo "[start] Downloading Qdrant ${QDRANT_VERSION}..."
  TMP_DIR=$(mktemp -d)
  curl -fsSL -o "${TMP_DIR}/qdrant.tar.gz" \
    "https://github.com/qdrant/qdrant/releases/download/${QDRANT_VERSION}/qdrant-x86_64-unknown-linux-musl.tar.gz" \
    && tar -xzf "${TMP_DIR}/qdrant.tar.gz" -C "${TMP_DIR}" \
    && mv "${TMP_DIR}/qdrant" "${QDRANT_BIN}" \
    && chmod +x "${QDRANT_BIN}" \
    || echo "[start] Qdrant download failed — semantic search will be unavailable" >&2
  rm -rf "${TMP_DIR}"
fi

if [[ -f dist/mcp-server.js ]]; then
  echo "[start] MCP artifact present — pm2 will supervise mcp"
else
  echo "[start] dist/mcp-server.js not found — pm2 will skip mcp" >&2
fi

export PM2_HOME="${PM2_HOME:-$PROJECT_ROOT/data/.pm2}"
mkdir -p "${PM2_HOME}"

echo "[start] Starting pm2-runtime (web + sidequest + optional mcp/qdrant) package=${PACKAGE_ROOT} project=${PROJECT_ROOT}"
exec npx pm2-runtime start ecosystem.config.cjs
