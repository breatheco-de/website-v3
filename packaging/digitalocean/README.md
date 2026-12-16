# Caxton — DigitalOcean Marketplace 1-Click

Private-first Packer image for Caxton. Prove with a snapshot Droplet before Vendor Portal submit.

## Prerequisites

- [Packer](https://developer.hashicorp.com/packer/install) 1.8.7+
- DigitalOcean API token with write access (`DIGITALOCEAN_TOKEN`)
- Enough DO quota for a temporary build Droplet (default `s-4vcpu-8gb` for Packer npm build)

## Build a private snapshot

From the **app repo root**:

```bash
cd packaging/digitalocean
./scripts/build-release-tarball.sh
packer init config.pkr.hcl
packer build -var "release_tarball=$(pwd)/dist/caxton-release.tgz" marketplace-image.pkr.hcl
```

Packer creates a Droplet, installs Caxton, runs DO `cleanup` + `img_check`, then snapshots and destroys the build Droplet.

**Note:** The builder size (`s-4vcpu-8gb`, 160 GB disk) sets the snapshot’s **minimum disk**. Smoke/test Droplets must use a plan with ≥ that disk (e.g. `s-2vcpu-8gb-160gb-intel`). Prefer a prebuilt release tarball later if you need smaller customer min disks.

## Private test checklist (before Vendor Portal)

1. In DigitalOcean → **Images → Snapshots**, create a Droplet from the new snapshot (2 GB preferred for production).
2. Wait ~1–2 minutes for cloud-init first-boot (secrets + provisional `sites.yml` / empty `site_default` + `systemctl start caxton`).
3. Open `http://DROPLET_IP/` — setup wizard (first admin + site name; IP OK as host).
4. Open `http://DROPLET_IP/en` — empty home preview (no branded starter).
5. Finish mandatory setup (UI / CLI / MCP) → seal; `/` then serves the normal site.
6. `curl -fsS http://DROPLET_IP/health` returns OK / boot id.
7. Optional: point a test domain, run `sudo /opt/caxton/marketplace/setup-domain.sh your.test`.
8. Confirm **no secrets** were baked into the snapshot (`.env` is written on first boot only) and `img_check` had no droplet-agent FAIL.

## Marketplace submit

1. Apply as vendor: https://marketplace.digitalocean.com/vendors
2. When the private checklist passes, submit the snapshot in Vendor Portal.
3. Listing copy: [docs/marketplace/listing.md](../../docs/marketplace/listing.md)
4. Deploy link (after publish): `https://marketplace.digitalocean.com/apps/caxton?action=deploy`

## Layout (atomic)

```text
/opt/caxton/
  current -> releases/<version>/
  releases/<version>/     # prebuilt app (dist, node_modules, …)
  .env, data/, sites.yml, site_*/   # durable (not inside a release)
  marketplace/            # setup-domain, apply-caxton-update, …
```

systemd `WorkingDirectory` / `ExecStart` use `/opt/caxton/current/...`. Flat early images without `current` cannot use in-app Update — rebuild from a new snapshot.

## Engine updates (confirm-to-update)

Stewards only (`user_admin` / platform steward). Settings → **Server** → **Update Caxton**:

1. Polls public GitHub Releases (`CAXTON_UPDATE_REPO`, default `breatheco-de/website-v3`) for tag `caxton-vX.Y.Z`.
2. Steward confirms; staff/agent writes pause; unpushed content is flushed (conflicts **block** — no emergency skip).
3. Downloads fully prebuilt `caxton-release-X.Y.Z.tgz` (+ checksum), unpacks into `releases/<ver>/`, flips `current`, restarts, health-checks, rolls back on failure, prunes older than previous.

Public HTML keeps the old process until the restart blip. Pages stay in Git; this is not a content publish. No silent auto-updates.

### Publishing a prebuilt release

Preferred (from a clean `main`, not behind `origin/main`):

```bash
npm run release:caxton                   # asks patch/minor/major/exact, then commit + tag
npm run release:caxton -- patch          # bump, commit, tag caxton-vX.Y.Z locally
npm run release:caxton -- minor --push   # also push main + tag (triggers workflow)
npm run release:caxton -- 1.2.3 --dry-run
```

Gates: on `main`, clean tree, tag free; CI non-green is a warning only. Workflow still fails if tag ≠ `package.json`.

Manual fallback:

```bash
# Bump package.json version first — CI fails if tag ≠ package.json
# From app repo root — or push tag caxton-vX.Y.Z (workflow .github/workflows/caxton-release.yml)
packaging/digitalocean/scripts/build-prebuilt-release.sh 1.2.3
# Attach packaging/digitalocean/dist/caxton-release-1.2.3.tgz (+ .sha256) to GitHub Release caxton-v1.2.3
```

Packer image builds may still use `./scripts/build-release-tarball.sh` (source tree → npm ci/build on the build Droplet). Prefer a prebuilt tarball for faster Packer runs when available.

## What is in the image vs after create

| In snapshot | First boot / first admin |
|---|---|
| Ubuntu 24.04, Node 24, nginx, ufw | `SITE_URL`, `SESSION_SECRET`, `MCP_SERVER_SECRET` |
| Atomic Caxton under `/opt/caxton/releases/…` + `current` | Turnstile test keys (replace for real leads) |
| No customer `sites.yml` / site content | Provisional IP → `site_default` empty scaffold |
| Bootstrap open (no seal) | Mandatory: first admin + site name + host (IP OK); seal via UI/CLI/MCP |

DigitalOcean does not support Caxton — see [https://caxton.alesanchezr.com/marketplace/getting-started](https://caxton.alesanchezr.com/marketplace/getting-started).
