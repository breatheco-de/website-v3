# Caxton

The agentic CMS you run on your own server — edit on the page, talk to AI that can operate the site under the same rules as humans, keep content in Git.

## Deploy on DigitalOcean

**One-click (Marketplace)** — when the listing is live:

[Deploy to DigitalOcean](https://marketplace.digitalocean.com/apps/caxton?action=deploy)

Until the public listing is approved, build a **private snapshot** and create a Droplet from it:

See [packaging/digitalocean/README.md](../../packaging/digitalocean/README.md).

**Maintainers — ship a new Droplet engine:** `npm run release:caxton -- patch` (optional `--push`) from clean `main`. Full gates and fallback: [Publishing a prebuilt release](../../packaging/digitalocean/README.md#publishing-a-prebuilt-release). Stewards update via Settings → Server (not Actions Deploy to VPS).

## Docs

- [Getting started (Marketplace Droplet)](../marketplace/getting-started.md)
- [Vendor listing copy](../marketplace/listing.md)
- [Packer / private snapshot / release tags](../../packaging/digitalocean/README.md)
- [Terms](terms.md) · [Privacy](privacy.md) · [License (MIT)](../../LICENSE)

## Support

DigitalOcean does not support Caxton. Open an issue: https://github.com/breatheco-de/website-v3/issues
