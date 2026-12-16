# Florida-only academy edge redirect

Operator checklist for `4geeksacademy.com` / `www.4geeksacademy.com` (not `fl.`).

## Policy

- **Florida** (`ip.src.region_code eq "FL"`): stay on academy origin.
- **Everyone else** (and search bots): leave for **4geeks.com**.
- Non‑FL path maps live in **Cloudflare only** — do not hardcode in the Vite/Express app.
- Status: **302** at cutover; flip to **301** after 2–3 days of validation (see below).

## Cloudflare wiring (live)

Zone: `4geeksacademy.com`.

Bulk Redirect Lists are **not** available on the Free plan for this zone. The locked inventory is implemented as a **Single Redirect Rules** ruleset ordered as:

1. **Inventory preserve** — apex + www, region ≠ FL (plus search bots), path in the high-hit list → `https://4geeks.com` + same path, **302**, preserve query.
2. **ES locale home** — apex + www, region ≠ FL, path starts with `/es` → `https://4geeks.com/es/inicio`.
3. **EN locale home** — apex + www, region ≠ FL → `https://4geeks.com/en/home`.

Reference CSV (Bulk-compatible if the zone upgrades): [`florida-geo-bulk-redirects.csv`](./florida-geo-bulk-redirects.csv).

Re-verify destinations with `curl -sI -A 'Mozilla/5.0'` before changing rules (expect final **200**; one hop to a canonical path is OK).

## Florida dead URLs (academy CMS)

Floridians who hit a dead academy path must **not** be forced to 4geeks.com. Redirects live in `site_4geeks-florida/custom-redirects.yml` → a **live academy** page or locale home (`/en/home`, `/es/inicio`, `/en/contact-us`, `/en/the-academy`, `/en/upcoming-dates`, `/en/financials`, `/en/location/miami-usa`, `/en/programs/…`).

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
