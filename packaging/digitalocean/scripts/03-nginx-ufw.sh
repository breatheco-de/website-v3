#!/usr/bin/env bash
set -euo pipefail

ln -sfn /etc/nginx/sites-available/caxton /etc/nginx/sites-enabled/caxton
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl enable nginx

ufw default deny incoming
ufw default allow outgoing
ufw allow OpenSSH
ufw allow 'Nginx Full'
ufw --force enable
ufw status
