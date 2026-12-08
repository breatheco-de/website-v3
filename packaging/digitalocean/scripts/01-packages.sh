#!/usr/bin/env bash
# Base OS packages for Caxton Marketplace image.
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive

apt-get -qqy update
apt-get -qqy -o Dpkg::Options::="--force-confdef" -o Dpkg::Options::="--force-confold" full-upgrade
apt-get -qqy -o Dpkg::Options::="--force-confdef" -o Dpkg::Options::="--force-confold" install \
  ca-certificates curl gnupg nginx ufw software-properties-common \
  build-essential python3 git jq openssl

# Node 24.x (matches production floor guidance)
if ! command -v node >/dev/null 2>&1; then
  curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
  apt-get -qqy install nodejs
fi

node -v
npm -v
apt-get -qqy clean
