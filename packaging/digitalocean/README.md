# Caxton — DigitalOcean Marketplace 1-Click

Private-first Packer image for Caxton. Prove with a snapshot Droplet before Vendor Portal submit.

## Prerequisites

- [Packer](https://developer.hashicorp.com/packer/install) 1.8.7+
- DigitalOcean API token with write access (`DIGITALOCEAN_TOKEN`)
- Enough DO quota for a temporary build Droplet (default `s-1vcpu-1gb`)

## Build a private snapshot

From the **app repo root**:

```bash
cd packaging/digitalocean
./scripts/build-release-tarball.sh
packer init config.pkr.hcl
packer build -var "release_tarball=$(pwd)/dist/caxton-release.tgz" marketplace-image.pkr.hcl
```

Packer creates a Droplet, installs Caxton, runs DO `cleanup` + `img_check`, then snapshots and destroys the build Droplet.

## Private test checklist (before Vendor Portal)

1. In DigitalOcean → **Images → Snapshots**, create a Droplet from the new snapshot (1 GB+ RAM recommended for first boot build leftovers; 2 GB preferred in production).
2. Wait ~1–2 minutes for cloud-init first-boot (secrets + `systemctl start caxton`).
3. Open `http://DROPLET_IP/` — setup page (“Become the first admin”).
4. Open `http://DROPLET_IP/en` — starter landing loads.
5. Staff bubble → Become the first admin → seal succeeds; `/` then serves the normal site.
6. `curl -fsS http://DROPLET_IP/health` returns OK / boot id.
7. Optional: point a test domain, run `sudo /opt/caxton/marketplace/setup-domain.sh your.test`.
8. Confirm **no secrets** were baked into the snapshot (`.env` is written on first boot only).

## Marketplace submit

1. Apply as vendor: https://marketplace.digitalocean.com/vendors
2. When the private checklist passes, submit the snapshot in Vendor Portal.
3. Listing copy: [docs/marketplace/listing.md](../../docs/marketplace/listing.md)
4. Deploy link (after publish): `https://marketplace.digitalocean.com/apps/caxton?action=deploy`

## What is in the image vs after create

| In snapshot | First boot / first admin |
|---|---|
| Ubuntu 24.04, Node 24, nginx, ufw | `SITE_URL`, `SESSION_SECRET`, `MCP_SERVER_SECRET` |
| Built Caxton under `/opt/caxton` | Turnstile test keys (replace for real leads) |
| Starter `sites.yml` + `site_caxton-starter` | Domain TLS via `setup-domain.sh` |
| Bootstrap open (no seal) | First-admin seal in the staff UI |

DigitalOcean does not support Caxton — see [docs/marketplace/getting-started.md](../../docs/marketplace/getting-started.md).
