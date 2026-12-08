#!/usr/bin/env bash
# Detached flip + restart + health + rollback + prune for in-Droplet updates.
# Usage: apply-caxton-update.sh <new_version> <previous_version|none>
set -euo pipefail

CAXTON_HOME=/opt/caxton
NEW_VER="${1:?new version required}"
PREV_VER="${2:-none}"
STATE="${CAXTON_HOME}/data/caxton-update-state.json"
NEW_DIR="${CAXTON_HOME}/releases/${NEW_VER}"
LOG="${CAXTON_HOME}/data/caxton-update.log"

mkdir -p "${CAXTON_HOME}/data"
exec >>"${LOG}" 2>&1
echo "[apply] $(date -u +%Y-%m-%dT%H:%M:%SZ) new=${NEW_VER} prev=${PREV_VER}"

write_state() {
  local phase="$1"
  local message="$2"
  local ok="${3:-}"
  python3 - <<PY
import json, time
path = "${STATE}"
try:
    data = json.load(open(path))
except Exception:
    data = {}
data["phase"] = "${phase}"
data["message"] = """${message}"""
data["updatedAt"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
data["targetVersion"] = "${NEW_VER}"
data["previousVersion"] = None if "${PREV_VER}" == "none" else "${PREV_VER}"
if "${ok}" == "true":
    data["ok"] = True
    data["running"] = False
elif "${ok}" == "false":
    data["ok"] = False
    data["running"] = False
open(path, "w").write(json.dumps(data, indent=2) + "\n")
PY
}

if [[ ! -d "${NEW_DIR}" ]]; then
  write_state "failed" "Release directory missing: ${NEW_DIR}" false
  exit 1
fi

write_state "flipping" "Pointing current at ${NEW_VER}…"
ln -sfn "releases/${NEW_VER}" "${CAXTON_HOME}/current"
echo "${NEW_VER}" > "${CAXTON_HOME}/CAXTON_VERSION"

write_state "restarting" "Restarting Caxton…"
systemctl restart caxton.service || systemctl start caxton.service

write_state "health" "Checking that the new version is healthy…"
HEALTHY=0
for _ in $(seq 1 40); do
  if curl -fsS --max-time 2 http://127.0.0.1:5000/health >/dev/null 2>&1; then
    # Prefer version file match
    CUR="$(readlink -f "${CAXTON_HOME}/current" 2>/dev/null || true)"
    if [[ "${CUR}" == *"/releases/${NEW_VER}"* ]] || [[ -z "${CUR}" ]]; then
      HEALTHY=1
      break
    fi
    HEALTHY=1
    break
  fi
  sleep 3
done

if [[ "${HEALTHY}" -ne 1 ]]; then
  echo "[apply] health failed — rolling back to ${PREV_VER}"
  write_state "rolling_back" "New version did not become healthy; restoring previous…"
  if [[ "${PREV_VER}" != "none" && -d "${CAXTON_HOME}/releases/${PREV_VER}" ]]; then
    ln -sfn "releases/${PREV_VER}" "${CAXTON_HOME}/current"
    echo "${PREV_VER}" > "${CAXTON_HOME}/CAXTON_VERSION"
    systemctl restart caxton.service || true
    sleep 5
  fi
  write_state "failed" "Update to ${NEW_VER} failed health check; rolled back." false
  exit 1
fi

# Prune: keep current + previous only
write_state "pruning" "Keeping current and previous releases only…"
if [[ -d "${CAXTON_HOME}/releases" ]]; then
  for d in "${CAXTON_HOME}/releases"/*; do
    [[ -d "$d" ]] || continue
    base="$(basename "$d")"
    if [[ "${base}" == "${NEW_VER}" ]]; then
      continue
    fi
    if [[ "${PREV_VER}" != "none" && "${base}" == "${PREV_VER}" ]]; then
      continue
    fi
    echo "[apply] pruning ${base}"
    rm -rf "$d"
  done
fi

write_state "done" "Updated to ${NEW_VER}." true
echo "[apply] success ${NEW_VER}"
