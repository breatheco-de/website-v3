# Private snapshot test checklist

Run this **before** submitting a snapshot to the DigitalOcean Vendor Portal. Full build steps: [packaging/digitalocean/README.md](../../packaging/digitalocean/README.md).

## Build

- [ ] `./scripts/build-release-tarball.sh` from `packaging/digitalocean`
- [ ] `packer init` + `packer build` with `DIGITALOCEAN_TOKEN` and `release_tarball`
- [ ] Packer finishes with snapshot name logged; `img_check` has no FAIL items

## Create Droplet from snapshot

- [ ] Create Droplet from the new snapshot (prefer 2 GB RAM for manual test)
- [ ] Wait for cloud-init (~1–2 minutes)
- [ ] SSH MOTD / first-login tip mentions Caxton and first admin

## Browser

- [ ] `http://IP/` shows Marketplace setup page (Become the first admin)
- [ ] `http://IP/en` shows starter landing (“Your site is live”)
- [ ] Staff bubble → Become the first admin seals setup
- [ ] After seal, `/` no longer shows the pending setup page
- [ ] `/health` returns healthy JSON with a boot id

## Secrets / non-effects

- [ ] `/opt/caxton/.env` was written on **this** Droplet (not copied from the image with real secrets)
- [ ] Turnstile test keys present; documented that real keys are required for production leads
- [ ] No GitHub token baked into the image

## Optional

- [ ] `setup-domain.sh` with a test domain obtains TLS and updates `SITE_URL`
- [ ] Soft reload / restart still serves `/en`
- [ ] `/opt/caxton/current` is a symlink into `releases/<ver>/`
- [ ] Settings → Server → **Update Caxton** card appears for stewards (flat layout shows rebuild message instead of Update)

When all required boxes pass, submit the snapshot in Vendor Portal and use [listing.md](listing.md) for copy.
