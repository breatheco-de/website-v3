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

  1. Finish setup in the browser (first admin + site name).
     You can keep this IP as the site address until DNS is ready.
     After seal, staff tools open on /en so you can edit.
  2. Optional: preview the empty home at /en before finishing
  3. When ready, point DNS here and run:
       sudo /opt/caxton/marketplace/setup-domain.sh your.domain.com

  Or finish setup from CLI / MCP using the same checklist
  (npx caxton-cms / bootstrap_agent), then open the site and use
  Staff sign-in if the banner appears.

  DigitalOcean does not support Caxton. Support:
  https://github.com/breatheco-de/website-v3/issues

========================================================================

EOF
