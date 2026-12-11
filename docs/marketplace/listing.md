# DigitalOcean Marketplace — listing copy (Caxton)

Use this when filling Vendor Portal listing fields. Say clearly that **DigitalOcean does not build or support Caxton**.

## Summary

Caxton is an agentic, Git-backed CMS you run on your own Droplet. Edit pages in place; AI agents use the same validation. Content stays in Git.

## Description (long)

Caxton is a self-hosted marketing CMS: YAML pages in Git, visual staff editing on the live page, and MCP agents that write through the same gates. This 1-Click Droplet installs a pinned Caxton engine with nginx and a WordPress-style setup wizard (first admin, site name, host — the Droplet IP is fine until DNS is ready).

**After create**

1. Open the Droplet IP in a browser — finish setup on `/` (or via CLI / MCP).
2. Optional: preview the empty home at `/en` before sealing.
3. Edit pages once you are admin.
4. Optionally attach a domain (`setup-domain.sh`) and connect GitHub for content sync.

**Not included / non-effects**

- DigitalOcean does not support Caxton software.
- Updating the Droplet image is separate from publishing page content (content sync is GitHub).
- Turnstile uses Cloudflare test keys until you add your own.
- Backup open work to cloud (optional durability for open proposals, sessions, MCP login) is off by default.

## Software included (examples)

| Name | Version | License |
|---|---|---|
| Ubuntu Linux | 24.04 | — |
| Node.js | 24.x | — |
| nginx | distro | — |
| Caxton CMS | (pin at submit) | MIT |

## Links

- Website / product: https://github.com/breatheco-de/website-v3/blob/main/docs/caxton/README.md
- Getting started: https://github.com/breatheco-de/website-v3/blob/main/docs/marketplace/getting-started.md
- Support URL: https://github.com/breatheco-de/website-v3/issues
- License: https://github.com/breatheco-de/website-v3/blob/main/LICENSE
- Terms: https://github.com/breatheco-de/website-v3/blob/main/docs/caxton/terms.md
- Privacy: https://github.com/breatheco-de/website-v3/blob/main/docs/caxton/privacy.md

## Deploy link (after publish)

`https://marketplace.digitalocean.com/apps/caxton?action=deploy`

## Minimum Droplet

- Packer build uses a larger temporary Droplet; customer minimum stays the usual Marketplace plan floor.
- Recommend **2 GB RAM** for comfortable production use.
