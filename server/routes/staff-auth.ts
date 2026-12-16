import type { Express } from "express";
import { child } from "../logger";
import { getAuthConnector, getAuthConnectors } from "../staff-auth/registry";
import { extractToken, requireStaffSession } from "./_helpers";
import {
  consumeSessionExchangeCode,
  createStaffSession,
  revokeAllStaffSessions,
  revokeStaffSession,
} from "../staff-session";
import {
  resolveOwnedStaffSession,
  staffSessionJson,
} from "../staff-session-resolve";
import {
  clearStaffSessionCookie,
  mintStaffSessionCookie,
} from "../staff-session-cookie";
import { getStaffGitHubLoginStatus } from "../staff-github-login";
import { getSiteConfigs } from "../site-config";
import { getAllUsers } from "../user-store";
import { getBootstrapStatus, runUiBootstrap } from "../bootstrap-admin";
import { setupStatusForApi } from "../setup-status";
import { api } from "../rate-limit/api";

const log = child({ module: "routes/staff-auth" });

/** Exact hostname match against sites.yml domains + aliases (multi-site OAuth return). */
export function isConfiguredSiteHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!host) return false;
  try {
    for (const config of getSiteConfigs()) {
      if (config.domain.toLowerCase() === host) return true;
      for (const alias of config.aliases ?? []) {
        if (alias.toLowerCase() === host) return true;
      }
    }
  } catch {
    /* sites.yml missing / invalid — ignore; SITE_URL / MCP still apply */
  }
  return false;
}

export function sanitizeReturnTo(raw: unknown): string {
  if (typeof raw !== "string" || !raw.trim()) return "/";
  const value = raw.trim();
  if (value.startsWith("/") && !value.startsWith("//")) return value;
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return "/";
    const allowedOrigins = new Set<string>();
    const site = process.env.SITE_URL?.replace(/\/$/, "");
    if (site) {
      try {
        allowedOrigins.add(new URL(site).origin);
      } catch {
        /* ignore */
      }
    }
    const mcpPort = process.env.MCP_PORT || "3001";
    allowedOrigins.add(`http://127.0.0.1:${mcpPort}`);
    allowedOrigins.add(`http://localhost:${mcpPort}`);
    const mcpPublic = process.env.MCP_PUBLIC_URL?.replace(/\/$/, "");
    if (mcpPublic) {
      try {
        allowedOrigins.add(new URL(mcpPublic).origin);
      } catch {
        /* ignore */
      }
    }
    if (allowedOrigins.has(url.origin) || isConfiguredSiteHost(url.hostname)) {
      return url.toString();
    }
  } catch {
    /* ignore */
  }
  return "/";
}

/**
 * Merge query params onto a staff-login return URL without dropping existing
 * search (e.g. MCP `/oauth/staff-return?nonce=…` must keep `nonce`).
 */
export function appendQueryToReturnTo(
  returnTo: string | undefined,
  params: Record<string, string | undefined>,
): string {
  const destRaw = (returnTo || "/").trim() || "/";
  const isAbsolute = /^https?:\/\//i.test(destRaw);
  let url: URL;
  if (isAbsolute) {
    try {
      url = new URL(destRaw);
    } catch {
      url = new URL("http://_return.invalid/");
    }
  } else if (destRaw.startsWith("/") && !destRaw.startsWith("//")) {
    url = new URL(destRaw, "http://_return.invalid");
  } else {
    url = new URL("http://_return.invalid/");
  }

  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") {
      url.searchParams.set(key, value);
    }
  }

  if (isAbsolute) {
    return url.toString();
  }
  return `${url.pathname}${url.search}${url.hash}`;
}

export function registerStaffAuthRoutes(app: Express): void {
  app.get("/api/staff/auth/connectors", (_req, res) => {
    const github = getStaffGitHubLoginStatus();
    const bootstrap = getBootstrapStatus();
    res.json({
      connectors: getAuthConnectors(),
      /** False on empty installs — MCP OAuth should offer token only (no GitHub yet). */
      hasStaffUsers: getAllUsers().length > 0,
      githubLoginAvailable: github.available,
      siteUrl: github.siteUrl,
      callbackUrl: github.callbackUrl,
      siteUrlLookSuspicious: github.siteUrlLookSuspicious,
      connectionTokenStaffAllowed: github.connectionTokenStaffAllowed,
      bootstrapOpen: bootstrap.open,
      hasExistingToken: bootstrap.hasExistingToken,
      education: {
        summary: bootstrap.open
          ? "This install has no admin yet. Become the first admin here (or sign in with GitHub). The first person to finish setup owns the install."
          : "Staff sign-in uses an allowed login provider (GitHub today). Only pre-registered people (or the first admin on an empty install) get access. You need a verified email on that provider.",
        advanced: [
          "GitHub Connect on the sync chip is for content commits, not for signing in.",
          bootstrap.open
            ? "First-writer wins on a public URL. After setup, bootstrap cannot reopen from the UI. Copy the connection token once for MCP if you need agents now — it is not shown again."
            : github.connectionTokenStaffAllowed
              ? "Paste a Weblify connection token (wfy_…) from the CLI, or a staff session token from another signed-in browser — not a GitHub or Breathecode token."
              : "Paste a staff session token from another signed-in browser — not a GitHub, Breathecode, or Caxton connection token (connection tokens are local-dev only and disabled when GitHub login is active or in production).",
        ],
      },
    });
  });

  api.get(
    app,
    "/api/staff/auth/bootstrap-status",
    { rate: "publicRead" },
    (_req, res) => {
      res.json(getBootstrapStatus());
    },
  );

  api.get(app, "/api/public/setup-status", { rate: "publicRead" }, (_req, res) => {
    res.json(setupStatusForApi());
  });

  api.post(app, "/api/staff/auth/bootstrap", { rate: "auth" }, async (req, res) => {
    const modeRaw = typeof req.body?.mode === "string" ? req.body.mode.trim() : "";
    const mode =
      modeRaw === "use_existing" || modeRaw === "rotate" || modeRaw === "create"
        ? modeRaw
        : null;
    if (!mode) {
      res.status(400).json({
        error: "mode must be create, use_existing, or rotate",
        code: "bootstrap_bad_mode",
      });
      return;
    }
    const username = typeof req.body?.username === "string" ? req.body.username : undefined;
    const siteName = typeof req.body?.siteName === "string" ? req.body.siteName : undefined;
    const hostKey =
      typeof req.body?.hostKey === "string"
        ? req.body.hostKey
        : typeof req.body?.domain === "string"
          ? req.body.domain
          : undefined;
    const confirmHost = req.body?.confirmHost === true;
    try {
      const result = await runUiBootstrap({
        mode,
        username,
        siteName,
        hostKey,
        confirmHost,
      });
      if (!result.ok) {
        res.status(result.status).json({
          error: result.error,
          code: result.code,
        });
        return;
      }
      mintStaffSessionCookie(res, result.sessionToken, {
        expiresAt: result.expiresAt,
      });
      res.json({
        ok: true,
        username: result.username,
        token: result.token,
        sessionToken: result.sessionToken,
        expiresAt: result.expiresAt,
        mcpHint: result.mcpHint,
        setup: result.setup,
        sealed: result.sealed,
      });
    } catch (error) {
      log.error({ err: error }, "UI bootstrap failed");
      res.status(500).json({ error: "Failed to finish first-admin setup" });
    }
  });

  app.get("/api/staff/oauth/:provider/start", async (req, res) => {
    try {
      const provider = String(req.params.provider || "");
      const connector = getAuthConnector(provider);
      if (!connector) {
        res.status(404).json({ error: `Unknown auth provider '${provider}'` });
        return;
      }
      if (!connector.isConfigured()) {
        res.status(503).json({
          error: "This login provider is not configured.",
          code: "auth_provider_not_configured",
        });
        return;
      }
      if (provider !== "github") {
        res.status(404).json({ error: `Unknown auth provider '${provider}'` });
        return;
      }

      const { createOAuthState, getOAuthAuthorizeUrl } = await import(
        "../github-user-tokens"
      );
      const returnTo = sanitizeReturnTo(req.query.return_to);
      const state = createOAuthState({ purpose: "login", returnTo });
      const url = getOAuthAuthorizeUrl(state);

      const wantsJson =
        req.query.format === "json" ||
        (typeof req.headers.accept === "string" &&
          req.headers.accept.includes("application/json"));
      if (wantsJson) {
        res.json({ url });
        return;
      }
      res.redirect(url);
    } catch (error) {
      log.error({ err: error }, "Staff OAuth start failed");
      res.status(500).json({ error: "Failed to start login" });
    }
  });

  app.post("/api/staff/session/exchange", async (req, res) => {
    const code = typeof req.body?.code === "string" ? req.body.code : "";
    if (!code) {
      res.status(400).json({ valid: false, error: "code is required" });
      return;
    }
    const token = consumeSessionExchangeCode(code);
    if (!token) {
      res.status(401).json({
        valid: false,
        code: "session_invalid",
        error: "This sign-in code expired. Try logging in again.",
      });
      return;
    }
    const resolved = await resolveOwnedStaffSession(token);
    if (!resolved) {
      res.status(401).json({
        valid: false,
        code: "session_invalid",
        error: "Your session is no longer valid. Please log in again.",
      });
      return;
    }
    mintStaffSessionCookie(res, resolved.token, { expiresAt: resolved.expiresAt });
    res.json({ ...staffSessionJson(resolved), token: resolved.token });
  });

  app.post("/api/staff/session/validate", async (req, res) => {
    const token = typeof req.body?.token === "string" ? req.body.token.trim() : "";
    if (!token) {
      res.status(400).json({ valid: false, error: "Token required" });
      return;
    }
    const resolved = await resolveOwnedStaffSession(token);
    if (!resolved) {
      clearStaffSessionCookie(res);
      const github = getStaffGitHubLoginStatus();
      const error = github.connectionTokenStaffAllowed
        ? "That is not a valid staff session or Weblify connection token. Use the token from your Weblify terminal, or log in with GitHub when it is available."
        : github.available
          ? "That is not a valid staff session. Log in with GitHub first, then paste the session token. Caxton connection tokens are local-dev only (off when GitHub login is active or in production)."
          : "That is not a valid staff session. Log in with GitHub first, then paste the session token.";
      res.json({
        valid: false,
        capabilities: [],
        code: "session_invalid",
        error,
      });
      return;
    }
    mintStaffSessionCookie(res, resolved.token, { expiresAt: resolved.expiresAt });
    res.json(staffSessionJson(resolved));
  });

  app.get("/api/staff/session/me", async (req, res) => {
    const token = extractToken(req);
    const resolved = await resolveOwnedStaffSession(token);
    if (!resolved) {
      clearStaffSessionCookie(res);
      res.status(401).json({
        valid: false,
        code: "session_invalid",
        error: "Your session has expired. Please log in again.",
      });
      return;
    }
    mintStaffSessionCookie(res, resolved.token, { expiresAt: resolved.expiresAt });
    res.json(staffSessionJson(resolved));
  });

  app.post("/api/staff/session/logout", async (req, res) => {
    const token = extractToken(req) || (typeof req.body?.token === "string" ? req.body.token : "");
    if (token) await revokeStaffSession(token);
    clearStaffSessionCookie(res);
    res.json({ ok: true });
  });

  app.post("/api/staff/session/logout-all", async (req, res) => {
    const auth = await requireStaffSession(req, res);
    if (!auth.authorized) return;
    if (!auth.username) {
      res.status(400).json({ error: "No username on session" });
      return;
    }
    await revokeAllStaffSessions(auth.username);
    clearStaffSessionCookie(res);
    res.json({ ok: true });
  });
}

export async function completeGitHubLogin(opts: {
  accessToken: string;
  refreshToken?: string;
  expiresIn: number;
  identity: import("../staff-auth/types").AuthIdentity;
}): Promise<
  | { ok: true; username: string; sessionToken: string; writeWarning?: string }
  | { ok: false; code: string; error: string }
> {
  const { admitStaff } = await import("../staff-admission");
  const { isBootstrapOpen, sealBootstrap, withBootstrapLock } = await import(
    "../bootstrap-seal"
  );

  return withBootstrapLock(async () => {
    const openBefore = isBootstrapOpen();
    const admitted = admitStaff(opts.identity);
    if (!admitted.ok) return admitted;

    const session = await createStaffSession(admitted.username);
    const { setUserGitHubToken, verifyContentRepoWriteAccess } = await import(
      "../github-user-tokens"
    );
    await setUserGitHubToken(admitted.username, {
      accessToken: opts.accessToken,
      refreshToken: opts.refreshToken,
      githubLogin: opts.identity.handle || admitted.username,
      githubName: opts.identity.displayName,
      githubEmail: opts.identity.primaryEmail,
      expiresAt: Date.now() + opts.expiresIn * 1000,
      connectedAt: new Date().toISOString(),
    });

    let writeWarning: string | undefined;
    const writeCheck = await verifyContentRepoWriteAccess(opts.accessToken);
    if (!writeCheck.ok) {
      writeWarning = writeCheck.error;
    }

    if (openBefore) {
      sealBootstrap("github-first-admin");
    }

    return {
      ok: true,
      username: admitted.username,
      sessionToken: session.token,
      writeWarning,
    };
  });
}
