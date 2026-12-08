# Getting started — Caxton on DigitalOcean

DigitalOcean hosts the Droplet. **DigitalOcean does not support Caxton** — use [GitHub Issues](https://github.com/breatheco-de/website-v3/issues) for Caxton help.

## Deploy

1. Create a Droplet from the **Caxton** Marketplace 1-Click (or from your private test snapshot).
2. Wait a minute for first boot (secrets + service start).
3. Open `http://YOUR_DROPLET_IP/` in a browser.

## Become the first admin

1. Open the staff bubble on the page.
2. Choose **Become the first admin** and pick a local username.
3. Copy the one-time connection token if you want MCP agents later (it will not be shown again).
4. Continue to staff tools.

Your starter landing is at `/en`. Edit it in place once you are admin.

## Domain and HTTPS (optional)

1. Point the domain’s **A** record at the Droplet IP.
2. SSH in and run:

```bash
sudo /opt/caxton/marketplace/setup-domain.sh your.domain.com
```

3. Update `sites.yml` so the site key matches your domain (Site Manager or edit `/opt/caxton/sites.yml`), then soft-reload or restart Caxton if needed.

## GitHub content sync

Connect GitHub from staff sync tools so pages commit to a content repo you own. Content stays portable in Git; the Droplet runs the engine.

## Turnstile (lead forms)

The image ships Cloudflare **test** Turnstile keys so the process can start. Replace `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` in `/opt/caxton/.env` with your real keys before relying on lead forms, then `sudo systemctl restart caxton`.

## Backup open work to cloud

Off by default. Turn on **Backup open work to cloud** in Cloud Sync before a new VPS, wipe, or ephemeral host so open proposals, lead retries, staff sessions, and MCP login come back. Normal updates that keep the data disk do not require it.

## Update Caxton (engine)

Content publish (pages in Git) is separate from engine updates.

1. Sign in as a steward (admin / platform steward).
2. Open **Settings → Server**.
3. The **Update Caxton** card shows running vs latest. Confirm when an update is available.

The Droplet downloads a **fully prebuilt** release from GitHub (no `npm` build on the server), swaps `/opt/caxton/current`, restarts, and rolls back if health fails. Unpushed content is flushed first; sync conflicts block the update. Visitors keep the current site until a brief restart.

If the card says rebuild from a new snapshot, this Droplet used an older flat layout — create a Droplet from a current Packer image to enable updates. If check fails, the button stays disabled; retry later.

Do **not** use GitHub Actions “Deploy to VPS” for Marketplace Droplets — that path is for the Actions-based VPS tree.

## Support

- Docs: this folder and [packaging/digitalocean/README.md](../../packaging/digitalocean/README.md)
- Issues: https://github.com/breatheco-de/website-v3/issues
- License: [MIT](../../LICENSE) — see also [docs/caxton/terms.md](../caxton/terms.md) and [docs/caxton/privacy.md](../caxton/privacy.md)
