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

## Survive redeploys

Off by default. Turn on **Survive redeploys** in Cloud Sync before moving to a wiped or ephemeral host. Normal updates that keep the data disk do not require it.

## Support

- Docs: this folder and [packaging/digitalocean/README.md](../../packaging/digitalocean/README.md)
- Issues: https://github.com/breatheco-de/website-v3/issues
- License: [MIT](../../LICENSE) — see also [docs/caxton/terms.md](../caxton/terms.md) and [docs/caxton/privacy.md](../caxton/privacy.md)
