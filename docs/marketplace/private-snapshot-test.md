# Private snapshot test checklist

Run this **before** submitting a snapshot to the DigitalOcean Vendor Portal. Full build steps: [packaging/digitalocean/README.md](../../packaging/digitalocean/README.md).

## Build

- [ ] `./scripts/build-release-tarball.sh` from `packaging/digitalocean`
- [ ] `packer init` + `packer build` with `DIGITALOCEAN_TOKEN` and `release_tarball`
- [ ] Packer finishes with snapshot name logged; `img_check` has no FAIL items (droplet-agent purged in cleanup)

## Create Droplet from snapshot

- [ ] Create Droplet from the new snapshot (prefer 2 GB RAM for manual test)
- [ ] Wait for cloud-init (~1–2 minutes) — first-boot writes secrets, provisional `sites.yml` (IP → `site_default`), empty scaffold
- [ ] SSH MOTD / first-login tip mentions setup wizard, preview `/en`, optional DNS later

## Browser

- [ ] `http://IP/` shows Marketplace setup wizard (first admin + site name; IP OK as host)
- [ ] `http://IP/en` preview empty home (shared components only — not a branded starter)
- [ ] Complete mandatory fields **in the browser wizard** → seals setup (`incomplete: false`, `missing: []`)
- [ ] Immediately after seal, plain `GET /` (no query) is **not** still “Set up Caxton” — expect redirect to home (`X-Cache-Status: BYPASS` on `/`). A HIT of the old wizard is a fail (nginx must not microcache `/` / `/setup`).
- [ ] After wizard seal, land on `/en` with staff bubble **open** and signed in (session from bootstrap)
- [ ] Home hero does **not** say “finish setup” (points at editing / staff tools)
- [ ] Second browser (or cleared storage): continue-editing banner → Staff sign-in → bubble sign-in UI
- [ ] `/health` returns healthy JSON with a boot id

## Secrets / non-effects

- [ ] `/opt/caxton/.env` was written on **this** Droplet (not copied from the image with real secrets)
- [ ] Turnstile test keys present; documented that real keys are required for production leads
- [ ] No GitHub token baked into the image
- [ ] No `site_caxton-starter` customer content in the live tree

## Optional

- [ ] `setup-domain.sh` with a test domain obtains TLS and updates `SITE_URL`
- [ ] Soft reload / restart still serves `/en`
- [ ] `/opt/caxton/current` is a symlink into `releases/<ver>/`
- [ ] Settings → Server → **Update Caxton** card appears for stewards (flat layout shows rebuild message instead of Update)

When all required boxes pass, submit the snapshot in Vendor Portal and use [listing.md](listing.md) for copy.
