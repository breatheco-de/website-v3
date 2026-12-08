#!/usr/bin/env bash
# Printed once on first SSH login after Marketplace deploy.
set -euo pipefail

IP=$(curl -fsS --max-time 3 http://169.254.169.254/metadata/v1/interfaces/public/0/ipv4/address 2>/dev/null || hostname -I | awk '{print $1}')
VER=$(cat /opt/caxton/CAXTON_VERSION 2>/dev/null || echo unknown)

cat <<EOF

========================================================================
  Caxton ${VER} is installed on this Droplet.
========================================================================

  Open:  http://${IP:-YOUR_IP}

  1. Click the staff bubble → Become the first admin
  2. Visit /en for your starter landing page
  3. When ready, point DNS here and run:
       sudo /opt/caxton/marketplace/setup-domain.sh your.domain.com

  DigitalOcean does not support Caxton. Support:
  https://github.com/breatheco-de/website-v3/issues

========================================================================

EOF
