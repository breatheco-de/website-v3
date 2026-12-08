# Cloudflare in front of the DigitalOcean origin

The app still runs on the **DigitalOcean droplet** (Nginx → Node SSR). Cloudflare is an optional **edge proxy + cache** in front of that origin. DigitalOcean does not provide a global HTML CDN for Droplets; Spaces CDN is for object storage only.

Default today: DNS can still point straight at the droplet (see [`vps.md`](vps.md)). When you enable Cloudflare (Proxied DNS), traffic becomes:

`Visitor → Cloudflare PoP → Nginx on the droplet → Node :5000`

Origin HTML already sends `Cache-Control: public, max-age=60, stale-while-revalidate=300` for shareable pages, and `private` for A/B and ads-first pages (consent / variant must not be shared). See `server/html-page-cache.ts`.

Nginx on the image also runs a **60s HTML microcache** (`packaging/digitalocean/files/etc/nginx/…`). That helps origin reuse; Cloudflare helps **TTFB near the visitor**. They stack: edge HIT skips the droplet; edge MISS can still HIT nginx microcache.

## What is cached vs not

| Traffic | Edge / nginx shared cache |
|---------|---------------------------|
| Public HTML GET/HEAD without login cookies | Yes (respect origin `Cache-Control`) |
| Requests with `4g_tok` or `4g_staff` | No (bypass) |
| `/api/`, `/preview-frame`, `/health` | No |
| Responses with `Cache-Control: private` / `no-store` | No (Respect origin) |
| `/assets/` with `immutable` | Long browser/edge TTL from origin headers; do not rewrite those rules |

Public cookies (`4g_consent`, `4g_user_id`, `4g_ctx`, …) **must not** bypass cache, or real visitors almost never HIT.

## Prerequisites

- Domain you control; Cloudflare account (Free is enough for this path)
- Droplet public IP (see [`vps.md`](vps.md))
- Origin already has TLS (Let’s Encrypt) before switching to **Full (strict)**

## 1. Add the domain and point DNS at the droplet

1. [dash.cloudflare.com](https://dash.cloudflare.com) → **Add a Site** → Free plan.
2. Import DNS records; at the registrar, set Cloudflare’s nameservers.
3. `A` / `AAAA` for `@` (and `www` if used) → droplet IP, **Proxied** (orange cloud).
4. SSL/TLS mode: **Full (strict)**.

## 2. Cache Rule (Respect origin)

**Rules → Cache Rules → Create rule.**

**When** (all of):

- Hostname equals your site (e.g. `4geeks.com`; add `www` if needed)
- URI Path does not start with `/api/`
- URI Path is not `/preview-frame`
- URI Path is not `/health`
- Cookie does not contain `4g_tok`
- Cookie does not contain `4g_staff`

**Then:**

- Cache eligibility: **Eligible for cache**
- Edge TTL: **Respect origin**
- Browser TTL: **Respect origin**

Do **not** override Edge TTL to a fixed 30s. Do **not** rely on legacy Page Rules for this.

Leave **Auto Minify** (especially HTML) and **Polish** off unless you have a separate reason — they can rewrite markup and are not required for this cache path. The app already serves WebP variants where configured.

## 3. Nginx `real_ip` (required when Proxied)

With Cloudflare on, Nginx otherwise sees PoP IPs. Rate limits, fail2ban, and IP→country lookup need the visitor.

1. Copy the packaging example and fill current Cloudflare IP ranges from [https://www.cloudflare.com/ips/](https://www.cloudflare.com/ips/):

   `packaging/digitalocean/files/etc/nginx/conf.d/cloudflare-real-ip.conf.example`

2. On the droplet:

   ```bash
   # After editing ranges into cloudflare-real-ip.conf
   sudo nginx -t && sudo systemctl reload nginx
   ```

3. Keep ranges updated periodically (Cloudflare publishes IPv4/IPv6 lists).

## 4. Origin HTML microcache (ops)

Marketplace / Caxton image files:

- `packaging/digitalocean/files/etc/nginx/conf.d/html-microcache.conf` — `proxy_cache_path` + cookie/method maps
- `packaging/digitalocean/files/etc/nginx/sites-available/caxton` — uncached `/api/`, `/preview-frame`, `/health`; cached `location /`

One-time on a host that did not bake the dir:

```bash
sudo mkdir -p /var/cache/nginx/html_micro
sudo chown www-data:www-data /var/cache/nginx/html_micro
sudo nginx -t && sudo systemctl reload nginx
```

Production 4geeks may use a certbot-managed server block instead of the packaging `caxton` file: copy the same location/cache directives into that block; keep any existing `/assets/` immutable location unchanged.

### Verify nginx microcache

```bash
curl -sI "https://YOUR_DOMAIN/" | egrep -i 'x-cache-status|cache-control'
curl -sI "https://YOUR_DOMAIN/" | egrep -i 'x-cache-status|cache-control'
# Second response: X-Cache-Status: HIT (MISS or UPDATING on the first)

curl -sI "https://YOUR_DOMAIN/" -H 'Cookie: 4g_tok=x' | grep -i x-cache-status
# Expect: BYPASS
```

If Cloudflare is already Proxied, you may need to hit the origin IP with `Host` / resolve override, or temporarily check from the droplet against `127.0.0.1:80`, to see `X-Cache-Status` without an edge HIT masking it.

## 5. Verify Cloudflare edge cache

After DNS is Proxied and the Cache Rule is on:

```bash
curl -sI "https://YOUR_DOMAIN/" | egrep -i 'cf-cache-status|cache-control|age'
curl -sI "https://YOUR_DOMAIN/" | egrep -i 'cf-cache-status|cache-control|age'
# Second response: cf-cache-status: HIT (DYNAMIC / BYPASS if the rule or cookies exclude the request)
```

## 6. Purge on deploy

`scripts/deploy.sh` calls Cloudflare **Purge Everything** after the app is healthy when both are set on the host / release `.env`:

- `CLOUDFLARE_ZONE_ID` — Zone Overview → Zone ID
- `CLOUDFLARE_API_TOKEN` — needs **Zone → Cache Purge** (same env name as Browser Rendering; grant purge on that token or use a token that includes both)

If either is unset, deploy logs a skip and continues. Purge failure is a **WARNING** only; the release stay flipped.

Manual: Cloudflare dashboard → Caching → **Purge Everything** (or purge by URL/prefix).

## Risks

| Risk | Mitigation |
|------|------------|
| Personalized HTML (A/B, ads-first) | Origin `private`; Respect origin |
| Logged-in / staff HTML shared | Bypass on `4g_tok` / `4g_staff` |
| Forms / APIs | `/api/` excluded; POST not cached |
| Stale HTML after deploy | Deploy purge; otherwise ~60s origin max-age |
| Wrong client IP / jail bans PoPs | `real_ip` + Cloudflare ranges |
| Bypass on any Cookie | Do not — public cookies are normal |

## Settings checklist

| Setting | Value |
|---------|--------|
| DNS | Proxied to droplet |
| SSL/TLS | Full (strict) |
| Cache Rule | Eligible + Respect origin; path/cookie exclusions above |
| Auto Minify / Polish | Off (default for this setup) |
| Deploy env | `CLOUDFLARE_ZONE_ID` + token with Cache Purge |
| Nginx | Microcache + optional `cloudflare-real-ip.conf` |
