# Component behavioral patterns

See [docs/component-behaviors.md](../../docs/component-behaviors.md) for the full catalog.

Agents: when adding tracking, SSR schema contributors, `dynamic_entries`, or `form-settings`, declare matching `behaviors` on that component's `schema.yml`.

## Listing (`list_cards` tag filters)

- `user_filters` with `component_renderer: tags`: chips = distinct tokens from that property on resolved items.
- Arrays always explode; CSV only if CT/DB field editor `split_comma_values: true` (server injects onto the filter; source of truth is Editor Type → “Treat comma-separated strings as multiple values”).
- Match: case-insensitive contains (any token).
- `item_template` need not map the filter field — `resolveDynamicEntries` copies missing `user_filters` properties from the raw entry.
- Paths: `shared/editor-field-values.ts`, `server/dynamic-entries.ts`, `client/.../ListCardsDefault.tsx`.
- Non-effect: no reusable CT tag catalog / facets API for public listings.

## Wipe on duplicate (derived)

Page/section duplicate clears identity fields — no `reset_on_duplicate` schema key:

- Any `conversion_name` under the section (incl. routes)
- Whole `ecommerce_products`
- CTA `tracking` on `cta-tracking` binds (delete key → save fails until set)

Not wiped: `programs[].id`, automations/tags/webhook, copy/layout.

Adding `form-settings` / `cta-tracking` / `ecommerce-products` **implies** wipe-on-duplicate. Ordinary props stay. Staff/API responses may include `clearedFields`.

**Identity gates (missing ≠ off):** wipe deletes keys. Save/publish/promote fail until re-decided. Opt-out: `conversion_name: null`, `ecommerce_products: null`, CTA `tracking: none`. Valid on: known conversion name; product slug list / `"all"` / `programs[].id` / program inherit; non-`none` CTA + purchasable product. **Exception:** nested `form-settings` object entirely absent (CTA-only) → no conversion_name required; lead tracking belongs on the submitting form (e.g. modal).

## CTA tracking (exact paths)

CTA intent uses required `tracking` on CTA objects at **`cta-tracking` or `cta-picker:tracking` field-editor paths** — not URL sniffing.

Examples:

- `hero` course: `signup_card.cta_button.tracking` (bind `course:signup_card.cta_button`)
- `enrollment_selector`: `programs[].summary.cta.tracking`, `programs[].plans[].summary.cta.tracking`
- `ai_flex_path`: `cta.buttons[]` and `simplified:courses[].cta_buttons[]` (bind `cta-picker:tracking`)

Values: `none` | `add_to_cart` | `click_begin_checkout`.

## Micro-conversions (`micro-events.ts`)

Optional file next to `field-editors.ts`. Curates leftover **existing** action events for the staff Micro tab / page-stats secondary / A/B goal `micro_actions` — not Forms conversion names, not Ecommerce funnel events.

- No file → no Micro tab (unless YouTube warning / broken-map warning).
- Shape: `export const microEvents = { "*": [{ event, source, label? }], … }` with `event` ∈ `cta_click` | `video_start` | `video_complete`, `source` ∈ `section-tracking` | `universal-video` | `track`.
- Does **not** invent Tag Manager events. Drift tests reject forbidden names.
- A/B: pick test goal `micro_actions` (OR-per-visit style); never summed into leads or enrollment.

## Ecommerce product scope + funnels

For product scope (`ecommerce_products`, `programs[].id`, inherit) and per-SKU journey tools, call **`explain_site` topic `ecommerce`**.

For page `funnel.stage` / money-page inventory (`list_entries`), call **`explain_site` topic `funnel`**.

## Lead conversion names (closed list)

`conversion_name` on lead forms / embedded `form:` / blog `call_to_action.conversion_name` **must** match a name from `{content_folder}/settings.yml` → `tracking.conversion_events` (folder from `sites.yml`; pass `site` on this tool). Validators reject unknown names.

**Agents:**

1. Call this topic and read the **Intent** blocks (`when_to_use` / `when_not_to_use`) below.
2. Match the **current section’s visitor CTA proposition** (submit label, form card title, success url/message, visible fields, page offer) — not SEO alone.
3. Duplicate wipe is intentional: **never** restore `conversion_name` from the source page, a sibling locale, or a pre-wipe value.
4. If intent is ambiguous → ask a human. Never invent event names.

<!-- @dynamic:conversion_events -->
<!-- /dynamic -->

Default tags on each event are CRM-oriented defaults applied when the form omits `tags`. Prefer omitting entry/`form.tags` when those defaults already fit.

## CRM tags allowlist (do not invent)

Form / blog `call_to_action.tags` is an optional CRM tag string (comma-separated). Values must come from `tracking.leads_expected_tags` (CRM-agnostic; maintained in Leads → Expected CRM tags).

**Agents:**

1. Call this topic before writing tags.
2. Only use tags from the list below (or omit `tags`).
3. If unsure which tag, or the list is empty / tag missing → **ask a human and stop**. **Never invent** tags.

<!-- @dynamic:crm_tags -->
<!-- /dynamic -->

## Post-submit success

- `success.message` — inline thank-you (stay on page)
- `success.url` — **optional**; when set, navigates via internal nav after a successful submit (`#section_id` opens modals). May include `?token={{ visitor.token }}`.
- `success.reload_entry_fields: true` — invalidate the entry page query after success (non-blocking) so entry fields refresh for overrides.
- Default webhook delivery is **strict** (await upstream; failure → form error). `webhook.fail_silently: true` is fire-and-forget.
- `webhook.headers` — outbound headers (e.g. `Authorization: "Token {{ visitor.token }}"`). Replaces `use_visitor_token` / `auth_header`.

## Blog / shared-template primary + secondary CTAs

Split reading layout (shared template) uses two **promotion** `cta_banner` slots:

- **Primary** — entry field `call_to_action`, after the main article body. Prefer promotion shape: `title` / `subtitle` / `eyebrow` / `offer_kind` / `target_slug` / `cta_buttons[]` with full URLs. Offer ladder: interactive-exercise → workshop → downloadable → product info (`funnel.products` / `list_products`). Legacy **form-shaped** values (`conversion_name`, `tags`, `program`, `success`) still soft-read into promotion buttons at render until rewritten — same conversion + CRM tag rules as above when writing form shape.
- **Secondary** — entry field `cta_secondary`, after optional `content_continued`. Promotion shape only; leave empty to hide. Prefer a different `target_slug` than primary when a second offer fits.

Empty continued body / empty secondary CTA hide on the public page (no blank gaps). Non-effects: does not change the shared shell structure by itself — only entry field values; detached layouts untouched. First-article activation (normal vs split): `explain_site` topic `shared-layout`.

