#!/usr/bin/env bash
set -euo pipefail

chmod +x /etc/update-motd.d/99-caxton
chmod +x /var/lib/cloud/scripts/per-instance/01-caxton-firstboot.sh

# First-login hint (runs once, then restores default bashrc)
if ! grep -q caxton-first-login /root/.bashrc 2>/dev/null; then
  cat >> /root/.bashrc <<'EOF'

# Caxton Marketplace first-login tip (removed after first run)
if [[ -x /opt/caxton/marketplace/first-login.sh ]]; then
  /opt/caxton/marketplace/first-login.sh && cp -f /etc/skel/.bashrc /root/.bashrc
fi
EOF
fi

echo "[motd] Caxton MOTD and first-boot scripts ready"
