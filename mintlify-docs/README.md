# Caxton docs (Mintlify)

Canonical **customer-facing** Caxton documentation. Source of truth for install, Grok Bot, staff guides, Advanced operator pages, and product legal pages.

| Audience | Top tab |
|---|---|
| Site owners / marketers | **Docs** |
| Stewards / operators / staff | **Advanced** |

**Canonical:** https://caxton.alesanchezr.com  
**Also:** https://caxton-alesanchezr.mintlify.site (Mintlify default host)

## Local preview

From the engine repo root:

```bash
npm run docs:caxton
```

Or from this folder:

```bash
npm install
npm run dev
```

Validate:

```bash
npm run validate
```

## Mintlify Cloud

- Custom domain: `caxton.alesanchezr.com` (CNAME → `cname.mintlify.builders`)
- Git source: `breatheco-de/website-v3` branch `main`, content directory `mintlify-docs`
- After editing here, commit/push `main` so Cloud redeploys

DigitalOcean does not support Caxton. Product support: [GitHub Issues](https://github.com/breatheco-de/website-v3/issues).

## Editing rules

See `.cursor/rules/caxton-mintlify-docs.mdc` and `.cursor/rules/caxton-product-docs-sync.mdc` in the engine repo.
