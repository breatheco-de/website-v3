# Florida-only academy edge redirect

Operator checklist for `4geeksacademy.com` / `www.4geeksacademy.com` (not `fl.`).

## Policy

- **Florida** (`ip.src.region_code eq "FL"`): stay on academy origin for **non-blog / non-how-to** paths.
- **Blog and how-to** (all visitors, including FL): leave for **4geeks.com** (same path). Florida CMS fallback catch-alls in `site_4geeks-florida/custom-redirects.yml` send `/en/blog/…`, `/es/blog/…`, `/en/how-to/…`, etc. to `https://4geeks.com…`. Do **not** re-add exact rules that soft-land those URLs on academy `/en/home` or `/es/inicio`. Secondary remaps (wrong category, aliases) live on **4geeks.com** CMS.
- **Everyone else** (and search bots): leave for **4geeks.com**.
- Non‑FL path maps live in **Cloudflare only** — do not hardcode in the Vite/Express app.
- Status: **302** at cutover; flip to **301** after 2–3 days of validation (see below).

## Cloudflare wiring (live)

Zone: `4geeksacademy.com`.

Bulk Redirect Lists are **not** available on the Free plan for this zone.

**Intended edge policy (do not send live pages to locale home):**

1. **Single Redirect Rule** — apex + www, region ≠ FL (plus search bots) → `concat("https://4geeks.com", http.request.uri.path)`, **302**, preserve query.  
   So `/en/location/miami-usa` stays Miami on 4geeks.com — **not** `/en/home`.
   **Exclude** `/private*`, `/assets*`, and `/api*` — staff UI, static assets, and same-origin APIs (e.g. `/api/staff/session/exchange`) must stay on academy; geo-redirecting `/api` caused auth redirect loops.
2. **Best-page remaps** for legacy paths that 404 or land wrong on same-path live in `site_4geeks-com/custom-redirects.yml` (locations, programs, contact, GeekFORCE, etc.). Home only when the legacy URL *is* a homepage alias (`/us/index`).

If the ruleset still has separate “unmapped → `/en/home` / `/es/inicio`” rules, replace them with the path-preserve rule above (API token needs Rulesets **Edit**; read-only tokens return 403 on PUT).

Reference CSV (Bulk-compatible if the zone upgrades): [`florida-geo-bulk-redirects.csv`](./florida-geo-bulk-redirects.csv).

Re-verify with `curl -sI -A 'Mozilla/5.0'` (expect final **200** on the best page; one hop OK).

## Florida dead URLs (academy CMS)

Floridians who hit a dead **non-blog / non-how-to** academy path must **not** be forced to 4geeks.com. Redirects live in `site_4geeks-florida/custom-redirects.yml` → a **live academy** page or locale home (`/en/home`, `/es/inicio`, `/en/contact-us`, `/en/the-academy`, `/en/upcoming-dates`, `/en/financials`, `/en/location/miami-usa`, `/en/programs/…`).

Blog and how-to dead paths on academy path-preserve to 4geeks.com; fix wrong landings in `site_4geeks-com/custom-redirects.yml` or the post’s `meta.redirects`.

Push those YAML changes to the content GitHub repo and record `commitSha`.

## Validate, then flip 302 → 301

After ~2–3 days:

1. From a **non‑FL** IP: inventory path → 4geeks.com same path; random path → locale home; query string preserved.
2. From a **FL** IP (or VPN): apex/www serve academy; dead inventory paths hit academy CMS redirects (not 404).
3. Confirm search-bot UA still leaves for 4geeks.com (ranking intent).
4. In Cloudflare Redirect Rules, change status **302 → 301** on the three rules above.

## Actionable 404 budget (CI)

- Script: `npm run check:runtime-404-budget` (GCS runtime-issues + ignore; `pages_only`; 7-day window; fail if any path count ≥ 5).
- Sites: `site_4geeks-com` and `site_4geeks-florida` (4geeks.com + academy Florida content root).
- Scheduled workflow: `.github/workflows/runtime-404-budget.yml` (daily + dispatch) — always hard fail.
- Deploy: `.github/workflows/deploy-vps.yml` runs the same check; workflow_dispatch input **Ignore 404s** skips it for emergency ship while the backlog is red.
- GitHub Actions secrets: `_WEBSITE_GCS_CREDENTIALS_JSON` (required), optional `_WEBSITE_GCS_BUCKET_NAME` / `_WEBSITE_GCS_PROJECT_ID`.
- Staff remediation: fix redirect/link, or add a Diagnostics → Runtime issues ignore rule if the 404 is acceptable.

## Explicitly out of scope

4geeks.com PHP/`_next/image`/test pages/old jobs posts, payment-component link, below top-50 paths, scanners, `business.4geeks.com`, `fl.` hostname geo.
