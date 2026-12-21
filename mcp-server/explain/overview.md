# Site Architecture Overview

This is a content-driven marketing platform built with React (Vite/TypeScript) on the frontend and Express on the backend. All public-facing pages are authored in YAML files stored in that site's content folder from `sites.yml` (`content_folder`, e.g. `site_example-com/`) and rendered dynamically by a `SectionRenderer` component. Pass `site` (domain) on `explain_site` so live catalogs below resolve from the right folder.

## Core concepts

- **Content types** — defined in `{content_folder}/content-types.yml`. Each type has a directory, URL pattern, and optional field mappings. **DB-backed** means `database.slug` is set — **list/read/update** via MCP the same as static types (`list_entries`, field tools); **create/delete** of those identities is blocked (`create_via: null`). **Shared-layout** means `single_template: true` and/or DB — shell lives in `template.{locale}.yml` (legacy `single.{locale}.yml` still loads). Example: `blog` is static YAML + `single_template` (not DB-backed).
- **Sections** — every page is a list of section objects. Each section has a `type` that maps to a React component registered in `SectionRenderer`. Sections are authored in YAML and never in code.
- **i18n** — pages exist in one or more locales. Each locale has its own YAML file (`en.yml`, `es.yml`). Shared fields live in `_common.yml` and are deep-merged at read time.
- **Image registry** — all images are referenced by ID from `{content_folder}/image-registry.json`. Raw paths are never hardcoded in components.
- **Routing** — URL patterns are defined per content type in `content-types.yml`. English pages use `/en/` and Spanish pages use `/es/` prefixes.
- **MCP mutating tools** — success payloads always include `warnings` + `next_actions` (see `mcp-server/lib/respond.ts`). Shared-layout sibling locale sync is agent-driven via `next_actions`, not server fan-out; section bindings propagate on live single-section edits. YAML/component/explain **reads** require `content_view`; the caller’s `tools/list` is filtered to their grants in production.

## Active content types

<!-- @dynamic:content_types -->
<!-- /dynamic -->

## Active locales

<!-- @dynamic:active_locales -->
<!-- /dynamic -->

## Products and audience

Locale-agnostic offer + personas (avatar = buyer depth) live on each product’s `_product.yml`. For “what we sell / who for,” call **`list_products`** then **`get_product`** on a slug. Journey pages → topic `funnel` / `get_product_funnel`; journey metrics → `get_product_funnel_analytics`. Site-wide GA4 → topic `analytics` / `get_analytics_report` (`metrics_view`). Changing offer/personas → **`create_or_update_product`** (`confirm: true`, needs `content_edit_structure`). Make sellable / remove / pause → same tool with `purchasable` / `actively_selling` (needs `product_manage`). Removed products omitted from `list_products` unless `include_removed: true`.

<!-- @dynamic:products -->
<!-- /dynamic -->

## Available topics

| Topic | When to use |
|---|---|
| `overview` | This file — start here for a general map of the codebase |
| `content_system` | How YAML content files are structured, merged, and loaded safely |
| `routing` | URL patterns, locale prefixes, `?cache=false` HTML cache bypass |
| `images` | How images are registered, referenced, and rendered |
| `sections` | Section components, registry, in-page CTA hashes (`#section_id` modal/scroll, `inline#`, `#top`/`#bottom`) |
| `semantic_search` | Embedded LanceDB, local embeddings, database `vector_search`, keyword fallback |
| `local_databases` | Local YAML private DBs; MCP item CRUD; global index; FAQ database (`frequently_asked_questions`) |
| `component-behaviors` | behaviors ids, CTA `tracking`, conversion_events catalog, CRM tags allowlist |
| `seo` | meta gates, locale `seo:`, clustering inventory, GSC/Bing, organic traffic, SEO diagnostics |
| `funnel` | `funnel.stage` / products, money pages (`decision`), `list_entries` filters, inventory vs journey |
| `product` | What we sell / who for: `list_products`, `get_product`, `create_or_update_product` (audience + sellable under `product_manage`); journey tools |
| `ecommerce` | Alias of topic `product` (legacy name) |
| `shared-layout` | `single_template` / DB shared shell; create_entry playbook; blog as example |
| `relation-fields` | Relation editor, authors hubs, listing vs hydrate, delete reassign |
| `lead-forms` | Catalog `source` (`content_type` / `database` / `related_field`), required `value_path`/`label_path`, required `query` on ecommerce catalogs, `purchasable` vs `actively_selling` |
| `redirects` | CMS 301/302: two stores, first-match, `test_redirect` (`read_redirects` or `edit_page_redirects`) + `update_redirect` (`edit_redirects` live; `edit_page_redirects` for one exact old address on a live page of that type; `variant` + `seo_edit` for a draft's own old addresses) |
| `proposals` | **Hub** — omit `subtopic` for index; playbooks: `overview`, `reading`, `situations`, `internal-links`, `serp-title-description`, `funnel-classification`, `idea-opportunity-harm`, `existing-demand`, `broken-url`, `translations` |
| `analytics` | GA4 BigQuery `get_analytics_report`; vs GSC (`get_organic_traffic`) and journey (`get_product_funnel_analytics`) |
| `ads` | Paid traffic `get_paid_traffic`: Meta spend, paid landing pages, lead credit, consent limits, ad tracking diagnostics |
| `design` | Designing a page: `get_page_recipe` → `get_component_variant` → `create_page_demo` → `review_page_render`; theme IDs, layout traits, learned rules, render-review publish gate |

Legacy flat proposal topics (`reading-proposals`, `review-situations`, `*-proposals`) still resolve as aliases with a deprecation warning — prefer `topic: "proposals"` + `subtopic`.

**Metrics Viewer:** use `get_validation_issues` for open/resolved KPI stats (and scoped rows with `set`), `get_organic_traffic` for measured GSC clicks, `get_or_refresh_seo_research` for planning keyword/SERP research (not GSC), `get_analytics_report` for GA4 behavioral reports, and `get_paid_traffic` for ad spend / paid landing pages / ad tracking issues (topic `ads`). Content agents keep `run_entry_diagnostics` to refresh/fix issues; SEO agents with `seo_edit` also see organic + research tools. Journey page KPIs use `get_product_funnel_analytics` (`content_view`).

**Before making any structural change to this codebase, call `explain_site` with the relevant topic.**
