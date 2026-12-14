/**
 * DigitalOcean Marketplace first-run: setup wizard while mandatory checklist incomplete.
 * Enabled when CAXTON_MARKETPLACE=1 (set by the 1-Click first-boot script).
 */

import type { Express, Request, Response, NextFunction } from "express";
import { api } from "./rate-limit/api";
import { getSetupStatus, isSetupIncomplete, type SetupStatus } from "./setup-status";

export function isMarketplaceInstall(): boolean {
  return process.env.CAXTON_MARKETPLACE?.trim() === "1";
}

function wantsHtml(req: Request): boolean {
  const accept = req.headers.accept || "";
  return accept.includes("text/html") || accept === "*/*" || accept === "";
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function setupHtml(siteUrl: string, setup: SetupStatus): string {
  const safe = escapeHtml(siteUrl.replace(/"/g, ""));
  const suggested = escapeHtml(setup.suggestedHost);
  const siteNameVal = escapeHtml(setup.siteName || "");
  const hostVal = escapeHtml(setup.hostKey || setup.suggestedHost);
  const needAdmin = setup.missing.includes("admin");
  const preview = escapeHtml(setup.previewHomePath || "/en");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Set up Caxton</title>
  <style>
    :root { color-scheme: dark; }
    body { margin: 0; font-family: ui-sans-serif, system-ui, sans-serif; background: #0b0f14; color: #e8eef5; }
    main { max-width: 28rem; margin: 0 auto; padding: 3rem 1.25rem; }
    h1 { font-size: 1.5rem; margin: 0 0 0.75rem; }
    p { line-height: 1.5; color: #a8b3c0; margin: 0 0 1rem; }
    label { display: block; font-size: 0.85rem; color: #a8b3c0; margin: 0.75rem 0 0.35rem; }
    input, select { width: 100%; box-sizing: border-box; padding: 0.55rem 0.65rem; border-radius: 0.5rem;
      border: 1px solid #243041; background: #0b0f14; color: #e8eef5; }
    button { margin-top: 1.25rem; width: 100%; padding: 0.65rem 1rem; border-radius: 0.5rem; border: 0;
      background: #38bdf8; color: #0b0f14; font-weight: 600; cursor: pointer; }
    button:disabled { opacity: 0.5; cursor: wait; }
    a { color: #7dd3fc; }
    .card { border: 1px solid #243041; border-radius: 0.75rem; padding: 1.25rem; background: #121820; }
    .muted { font-size: 0.85rem; color: #7a8796; margin-top: 1.5rem; }
    .err { color: #fca5a5; font-size: 0.9rem; margin-top: 0.75rem; display: none; }
    .ok { color: #86efac; font-size: 0.9rem; margin-top: 0.75rem; display: none; }
    .token { word-break: break-all; font-family: ui-monospace, monospace; font-size: 0.75rem;
      background: #0b0f14; padding: 0.5rem; border-radius: 0.35rem; margin-top: 0.5rem; display: none; }
  </style>
</head>
<body>
  <main>
    <div class="card">
      <h1>Set up this Caxton</h1>
      <p>Become the first admin and name the site. You can keep this Droplet IP until DNS is ready. GitHub and TLS come later.</p>
      <form id="setup-form">
        ${
          needAdmin
            ? `<label for="username">Admin username</label>
        <input id="username" name="username" autocomplete="username" required minlength="2" placeholder="you" />`
            : `<p class="muted">Admin already created — finish the site name and address.</p>`
        }
        <label for="siteName">Site name</label>
        <input id="siteName" name="siteName" required value="${siteNameVal}" placeholder="My company" />
        <label for="hostKey">Site address (host)</label>
        <input id="hostKey" name="hostKey" required value="${hostVal}" placeholder="${suggested}" />
        <p class="muted">Use your domain when ready, or keep <code>${suggested}</code> for now.</p>
        <button type="submit" id="submit">Finish setup</button>
        <p class="err" id="err"></p>
        <p class="ok" id="ok"></p>
        <p class="token" id="token"></p>
      </form>
      <p style="margin-top:1.25rem"><a href="${preview}">Preview empty home</a> · Site URL: <code>${safe}</code></p>
    </div>
    <p class="muted">DigitalOcean does not support Caxton. Only the Droplet owner should complete this. Support: GitHub issues for the Caxton repository.</p>
  </main>
  <script>
    const form = document.getElementById("setup-form");
    const err = document.getElementById("err");
    const ok = document.getElementById("ok");
    const tokenEl = document.getElementById("token");
    const btn = document.getElementById("submit");
    const needAdmin = ${needAdmin ? "true" : "false"};
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      err.style.display = "none";
      ok.style.display = "none";
      tokenEl.style.display = "none";
      btn.disabled = true;
      const siteName = document.getElementById("siteName").value.trim();
      const hostKey = document.getElementById("hostKey").value.trim();
      const body = { mode: needAdmin ? "create" : "create", siteName, hostKey, confirmHost: true };
      if (needAdmin) body.username = document.getElementById("username").value.trim();
      try {
        const res = await fetch("/api/staff/auth/bootstrap", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify(body),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok) {
          err.textContent = data.error || "Could not finish setup.";
          err.style.display = "block";
          btn.disabled = false;
          return;
        }
        if (data.sealed) {
          ok.textContent = "Setup complete. Opening staff tools…";
          ok.style.display = "block";
          if (data.token) {
            tokenEl.textContent = "Connection token (copy once for MCP): " + data.token;
            tokenEl.style.display = "block";
          }
          // Hand off to DebugBubble: localStorage token + ?debug=true + auto-open panel.
          try {
            if (data.sessionToken) {
              var expiryMs = data.expiresAt
                ? Number(data.expiresAt)
                : (Date.now() + 7 * 24 * 60 * 60 * 1000);
              localStorage.setItem("debug_token", data.sessionToken);
              localStorage.setItem("debug_validated", "true");
              localStorage.setItem("debug_validated_expiry", String(expiryMs));
              if (data.username) localStorage.setItem("debug_username", data.username);
              localStorage.setItem("debug_mode", "true");
              localStorage.removeItem("debug_ui_dismissed");
            }
            sessionStorage.setItem("debug-bubble-open", "true");
          } catch (storeErr) {}
          setTimeout(function () {
            location.href = "/en?debug=true";
          }, data.token ? 4000 : 800);
        } else {
          ok.textContent = "Saved. Answer any remaining fields, then submit again.";
          ok.style.display = "block";
          btn.disabled = false;
          location.reload();
        }
      } catch (x) {
        err.textContent = "Network error. Try again.";
        err.style.display = "block";
        btn.disabled = false;
      }
    });
  </script>
</body>
</html>`;
}

/**
 * Serve setup wizard on `/` and `/setup` while mandatory setup is incomplete on Marketplace.
 */
export function marketplaceSetupMiddleware(req: Request, res: Response, next: NextFunction): void {
  if (!isMarketplaceInstall()) return next();
  if (req.method !== "GET" && req.method !== "HEAD") return next();
  if (!wantsHtml(req)) return next();

  const path = req.path;
  if (path !== "/" && path !== "/setup") return next();
  if (!isSetupIncomplete()) return next();

  const siteUrl =
    (process.env.SITE_URL || "").replace(/\/$/, "") || `http://${req.headers.host || "localhost"}`;
  // Never let nginx HTML microcache keep the wizard after seal (proxy_cache_valid 200).
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
  res.setHeader("Pragma", "no-cache");
  res.status(200).type("html").send(setupHtml(siteUrl, getSetupStatus()));
}

export function registerMarketplaceSetupRoutes(app: Express): void {
  api.get(app, "/api/public/marketplace-setup", { rate: "publicRead" }, (_req, res) => {
    const setup = getSetupStatus();
    res.json({
      marketplace: isMarketplaceInstall(),
      bootstrapOpen: setup.bootstrapOpen,
      setupIncomplete: setup.incomplete,
      missing: setup.missing,
      siteUrl: process.env.SITE_URL || null,
      suggestedHost: setup.suggestedHost,
      previewHomePath: setup.previewHomePath,
    });
  });
}
