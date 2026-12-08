#!/usr/bin/env bash
set -euo pipefail

systemctl daemon-reload
# Do not enable/start during image build — first-boot enables after secrets exist.
systemctl disable caxton.service 2>/dev/null || true
echo "[systemd] caxton.service installed (enabled on first boot)"
