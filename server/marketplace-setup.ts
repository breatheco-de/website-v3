/**
 * DigitalOcean Marketplace first-run: pending setup page while bootstrap is open.
 * Enabled when CAXTON_MARKETPLACE=1 (set by the 1-Click first-boot script).
 */

import type { Express, Request, Response, NextFunction } from "express";
import { api } from "./rate-limit/api";
import { isBootstrapOpen } from "./bootstrap-seal";

export function isMarketplaceInstall(): boolean {
  return process.env.CAXTON_MARKETPLACE?.trim() === "1";
}

function wantsHtml(req: Request): boolean {
  const accept = req.headers.accept || "";
  return accept.includes("text/html") || accept === "*/*" || accept === "";
}

function setupHtml(siteUrl: string): string {
  const safe = siteUrl.replace(/"/g, "");
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Set up Caxton</title>
  <style>
    :root { color-scheme: dark; }
    body { margin: 0; font-family: ui-sans-serif, system-ui, sans-serif; background: #0b0f14; color: #e8eef5; }
    main { max-width: 36rem; margin: 0 auto; padding: 3rem 1.25rem; }
    h1 { font-size: 1.5rem; margin: 0 0 0.75rem; }
    p { line-height: 1.5; color: #a8b3c0; margin: 0 0 1rem; }
    ol { color: #a8b3c0; line-height: 1.6; padding-left: 1.25rem; }
    a { color: #7dd3fc; }
    .card { border: 1px solid #243041; border-radius: 0.75rem; padding: 1.25rem; background: #121820; }
    .muted { font-size: 0.85rem; color: #7a8796; margin-top: 1.5rem; }
  </style>
</head>
<body>
  <main>
    <div class="card">
      <h1>This Droplet is your Caxton</h1>
      <p>Become the first admin, then connect your domain and GitHub. Your pages live in Git; this server runs the app.</p>
      <ol>
        <li>Open the staff bubble on the page (bottom corner) and choose <strong>Become the first admin</strong>.</li>
        <li>Visit your starter landing at <a href="/en">/en</a> to confirm the site is live.</li>
        <li>When ready, point DNS here and run <code>sudo /opt/caxton/marketplace/setup-domain.sh your.domain.com</code>.</li>
      </ol>
      <p><a href="/en">View starter page</a> · Site URL: <code>${safe}</code></p>
    </div>
    <p class="muted">DigitalOcean does not support Caxton. Support: GitHub issues for the Caxton repository. Advanced details (env paths, Backup open work to cloud) are in the staff bubble under Read more.</p>
  </main>
</body>
</html>`;
}

/**
 * Serve a plain setup page on `/` and `/setup` while bootstrap is open on Marketplace installs.
 * Starter content remains available at `/en` so day-one visits still prove the install.
 */
export function marketplaceSetupMiddleware(req: Request, res: Response, next: NextFunction): void {
  if (!isMarketplaceInstall()) return next();
  if (req.method !== "GET" && req.method !== "HEAD") return next();
  if (!wantsHtml(req)) return next();

  const path = req.path;
  if (path !== "/" && path !== "/setup") return next();
  if (!isBootstrapOpen()) return next();

  const siteUrl = (process.env.SITE_URL || "").replace(/\/$/, "") || `http://${req.headers.host || "localhost"}`;
  res.status(200).type("html").send(setupHtml(siteUrl));
}

export function registerMarketplaceSetupRoutes(app: Express): void {
  api.get(app, "/api/public/marketplace-setup", { rate: "publicRead" }, (_req, res) => {
    res.json({
      marketplace: isMarketplaceInstall(),
      bootstrapOpen: isBootstrapOpen(),
      siteUrl: process.env.SITE_URL || null,
    });
  });
}
