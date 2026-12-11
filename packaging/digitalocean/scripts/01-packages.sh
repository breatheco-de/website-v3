#!/usr/bin/env bash
# Base OS packages for Caxton Marketplace image.
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive

apt-get -qqy update
apt-get -qqy -o Dpkg::Options::="--force-confdef" -o Dpkg::Options::="--force-confold" full-upgrade

# Packer may already have dropped conf.d/html-microcache.conf; nginx's postinst
# runs `nginx -t` and needs this path before the package can finish configuring.
mkdir -p /var/cache/nginx/html_micro

apt-get -qqy -o Dpkg::Options::="--force-confdef" -o Dpkg::Options::="--force-confold" install \
  ca-certificates curl gnupg nginx ufw software-properties-common \
  build-essential python3 git jq openssl

# www-data exists after nginx; match 03-nginx-ufw ownership early.
chown www-data:www-data /var/cache/nginx/html_micro || true

# Node 24.x (matches production floor guidance)
if ! command -v node >/dev/null 2>&1; then
  curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
  apt-get -qqy install nodejs
fi

node -v
npm -v
apt-get -qqy clean
