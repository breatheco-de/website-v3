import "dotenv/config";
import express, { type Request, Response, NextFunction } from "express";
import { acceptsDeployHookToken } from "./deploy-hook-auth";
import { registerRoutes, startBackgroundSync } from "./routes/index";
import { setupVite, serveStatic, log } from "./vite";
import { registerDevViteForHubRender } from "./render-hub-html";
import type { ViteDevServer } from "vite";
import { fallbackRedirectMiddleware, mergeQueryIntoTarget } from "./redirects";
import { privateHtmlAuthMiddleware } from "./private-html-auth";
import { initialDataMiddleware } from "./initial-data-middleware";
import compression from "compression";
import cookieParser from "cookie-parser";
import path from "path";
import fs from "fs";
import { getPackageRoot } from "@shared/paths";
import { isWeblifyDebug } from "../shared/debug";
import { setAutoCommitCallback, addFileModifiedListener } from "./sync-state";
import { queueFileChange } from "./auto-commit";
import { contentIndex } from "./content-index";
import { siteResolutionMiddleware, buildSiteContextMap, getSiteContextMap } from "./site-manager";
import { loadSitesYmlFromBucket } from "./sites-yml-store";
import { scanProductContent as scanEcommerceContent, startProductWatcher as startEcommerceWatcher } from "./product/product-index";
import { loadUsersStateFromBucket } from "./user-store";
import { loadErrorLogIgnoreFromBucket } from "./error-log-ignore-store";
import {
  loadAllRuntimeIssuesFromBucket,
  shutdownRuntimeIssues,
} from "./runtime-issues-store";
import { loadFormStateFromBucket, updateFormStateForFile } from "./form-state";
import { loadValidationCachesFromBucket, shutdownValidationCaches } from "./services/validationCacheService";
import { loadResolvedArchivesFromBucket } from "./services/resolvedIssuesArchiveService";
import { loadGscInspectionStoresFromBucket } from "./gsc-url-inspection";
import { emitEntryEventsFromFileChange } from "./content-events";
import { startEventPruneTimer, wipeAllSiteEventStores } from "./events/event-store";
import { startPublicUrlChangesPruneTimer } from "./public-url-changes/store";
import { startEventDispatcher } from "./events/dispatcher";
import { startEventWebhookDueScan } from "./events/event-webhooks";
import { registerAllJobs } from "./jobs/register";
import { configureJobQueue } from "./jobs/queue";
import { ensurePipelineDbForSites } from "./pipeline-db/runner";
import { ensureVisitsDbForSites } from "./analytics/first-party/visits-db";
import { warnIfLiveServerMisconfigured } from "./live-server";
import { markInterruptedOnBoot } from "./data-migrations/ledger";
import { startJobApplier, stopJobApplier } from "./jobs/applier";
import { startEngineWatchdog } from "./jobs/engine-watchdog";
import { scheduleSectionVariantsRefreshForFile } from "./registrySchemaValidationRefresh";
import { flushAllPendingSyncStateWrites } from "./sync-state";
import { gcs } from "./gcs";
import { getVersioningManager } from "./versioning/VersioningManager";
import { clearSitemapCache } from "./sitemap";
import http from "http";
import { registerSgtmProxy } from "./sgtm-proxy";
import { IPN_MOUNT_PATH, registerIpnProxy } from "./ipn-proxy";
import { getOptimizationSettings } from "./settings";
import { BOOT_ID, BOOT_TIME, getLastSoftReload, registerShutdownHandler } from "./server-control";
import { beginRequest, endRequest, flushTick, noteApi, resolveApiRoute, startTick } from "./process-stats";
import logger from "./logger";
import { applyServerTiming, markTiming, startServerTiming } from "./server-timing";
import { assertConnectionTokenStaffNotEnabledInProduction } from "./weblify-connection-token";

// Only this process may enqueue ContentIndex index_refresh (see enqueueIndexRefresh).
process.env.WEBLIFY_PROCESS = "web";
// Note: gcs.initFromEnv() is called by media.initFromEnv() in routes.ts,
// which happens before sync-state needs it.

try {
  assertConnectionTokenStaffNotEnabledInProduction();
} catch (err) {
  logger.fatal({ err }, "[FATAL] connection-token staff misconfiguration");
  process.exit(1);
}

// ─── Process-level crash guards ─────────────────────────────────────────────
// Registered before any async work so no early failure goes unlogged.
process.on("uncaughtException", (err) => {
  logger.fatal({ err }, "[FATAL] uncaught exception");
  process.exit(1);
});

process.on("unhandledRejection", (reason) => {
  const err = reason instanceof Error ? reason : new Error(String(reason));
  logger.fatal({ err }, "[FATAL] unhandled rejection");
  process.exit(1);
});
// ─────────────────────────────────────────────────────────────────────────────

const app = express();

app.use((_req: Request, res: Response, next: NextFunction) => {
  startServerTiming(res);
  next();
});

app.use(cookieParser());

// Trailing slash 301 redirect — must run before route handlers so search engines
// never see duplicate content at both /path/ and /path.
app.use((req: Request, res: Response, next: NextFunction) => {
  const p = req.path;
  if (
    p.length > 1 &&
    p.endsWith('/') &&
    !p.startsWith('/api/') &&
    !p.startsWith('/attached_assets/') &&
    !Array.from(getSiteContextMap().values()).some(ctx => p.startsWith(`/${ctx.contentRootName}/`)) &&
    !p.startsWith('/@') &&
    !p.startsWith('/mcp') &&
    !p.startsWith('/oauth') &&
    !p.startsWith('/.well-known')
  ) {
    // Exempt sGTM / IPN proxy paths from trailing-slash redirect so the proxy
    // middleware receives the request with the trailing slash intact.
    const { tagmanager } = getOptimizationSettings();
    const sgtmPath = tagmanager.sgtm_proxy_path;
    if (sgtmPath && p.startsWith(sgtmPath.endsWith("/") ? sgtmPath : sgtmPath + "/")) {
      return next();
    }
    if (p.startsWith(IPN_MOUNT_PATH)) {
      return next();
    }
    return res.redirect(301, mergeQueryIntoTarget(p.slice(0, -1), req.originalUrl));
  }
  next();
});

// Legacy bare-path redirects — permanent 301s to locale-prefixed equivalents
const _legacyPageRedirects: Record<string, string> = {
  "/terms-conditions":      "/en/terms-conditions",
  "/terminos-condiciones":  "/es/terms-conditions",
  "/privacy-policy":        "/en/privacy-policy",
  "/politica-privacidad":   "/es/privacy-policy",
};
app.use((req: Request, res: Response, next: NextFunction) => {
  const target = _legacyPageRedirects[req.path];
  if (target) {
    return res.redirect(301, mergeQueryIntoTarget(target, req.originalUrl));
  }
  next();
});

app.use('/attached_assets', express.static(path.join(getPackageRoot(), 'attached_assets')));

// Dynamic per-site image serving — serves each site's images at /<contentRootName>/images/
// Handlers are cached after first build to avoid recreating on every request.
const _imageHandlers = new Map<string, ReturnType<typeof express.static>>();
app.use((req: Request, res: Response, next: NextFunction) => {
  const sites = getSiteContextMap();
  for (const ctx of sites.values()) {
    const prefix = `/${ctx.contentRootName}/images`;
    if (req.path === prefix || req.path.startsWith(`${prefix}/`)) {
      if (!_imageHandlers.has(ctx.contentRoot)) {
        _imageHandlers.set(ctx.contentRoot, express.static(path.join(ctx.contentRoot, 'images')));
      }
      const handler = _imageHandlers.get(ctx.contentRoot)!;
      const savedUrl = req.url;
      req.url = req.url.slice(prefix.length) || '/';
      return handler(req, res, () => {
        req.url = savedUrl;
        next();
      });
    }
  }
  next();
});

// Proxy /__mockup/ to the mockup sandbox dev server (port 23636)
// Only active in development — not included in production builds.
// Using pathFilter (not app.use mount) so the full /__mockup/... path is
// preserved when forwarded to the sandbox (mount strips the prefix).
if (process.env.NODE_ENV !== 'production') {
  const { createProxyMiddleware } = await import('http-proxy-middleware');
  app.use(createProxyMiddleware({
    pathFilter: '/__mockup',
    target: 'http://localhost:23636',
    changeOrigin: true,
    ws: true,
  }));
}


app.use(compression({
  filter: (req, res) => {
    if (req.headers['x-no-compression']) {
      return false;
    }
    if (res.getHeader("Content-Encoding")) {
      return false;
    }
    if (req.path === '/api/github/site-archive' || req.path === '/api/github/pending-changes/zip') {
      return false;
    }
    return compression.filter(req, res);
  },
  level: 6,
}));

app.use((req, res, next) => {
  const ext = req.path.split('.').pop();
  if (['js', 'css', 'woff2', 'woff', 'ttf', 'png', 'jpg', 'jpeg', 'webp', 'svg', 'ico'].includes(ext || '')) {
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  } else if (req.path.endsWith('.html') || req.path === '/') {
    // In dev mode: no-store prevents the browser from caching the SSR HTML.
    // This is critical for the site switcher — without it, location.reload()
    // sends a conditional GET and the browser may get a 304 and serve the old
    // site's HTML (e.g. 4geeks.com) even after the server file override has
    // been updated to fl.4geeks.com.
    if (process.env.NODE_ENV !== 'production') {
      res.setHeader('Cache-Control', 'no-store');
    } else {
      res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    }
  }
  next();
});

declare module 'http' {
  interface IncomingMessage {
    rawBody: unknown
  }
}

/** MCP/OAuth are proxied as raw streams — do not parse (Express default 100kb would 413 large tool uploads). */
function isMcpProxyPath(pathname: string): boolean {
  return (
    pathname === "/mcp"
    || pathname.startsWith("/mcp/")
    || pathname === "/oauth"
    || pathname.startsWith("/oauth/")
    || pathname === "/.well-known/oauth-authorization-server"
    || pathname === "/.well-known/oauth-protected-resource"
    || pathname.startsWith("/.well-known/oauth-protected-resource/")
  );
}

const jsonBodyParser = express.json({
  verify: (req, _res, buf) => {
    req.rawBody = buf;
  },
});
const urlencodedBodyParser = express.urlencoded({
  extended: false,
  verify: (req, _res, buf) => {
    // Capture raw bytes for IPN / webhook / proxy consumers that need the original payload
    if (!req.rawBody) req.rawBody = buf;
  },
});
app.use((req, res, next) => {
  if (isMcpProxyPath(req.path)) return next();
  return jsonBodyParser(req, res, next);
});
app.use((req, res, next) => {
  if (isMcpProxyPath(req.path)) return next();
  return urlencodedBodyParser(req, res, next);
});

/** Cap JSON bodies in API request logs — full payloads (events feed, variables, redirects) flood dev stdout. */
const API_LOG_BODY_MAX_CHARS = 280;

function formatApiResponseForLog(path: string, body: Record<string, unknown>): string {
  if (path === "/api/admin/events" && Array.isArray(body.events)) {
    return JSON.stringify({
      events: body.events.length,
      unpublishedTotal: body.unpublishedTotal,
    });
  }
  if (path === "/api/admin/pipeline/status") {
    const outbox = body.outbox as Record<string, unknown> | undefined;
    const index = body.index as Record<string, unknown> | undefined;
    return JSON.stringify({
      status: body.status,
      unpublishedCount: outbox?.unpublishedCount,
      behindBy: index?.behindBy,
    });
  }
  const raw = JSON.stringify(body);
  if (raw.length <= API_LOG_BODY_MAX_CHARS) return raw;
  return `${raw.slice(0, API_LOG_BODY_MAX_CHARS)}… (${raw.length} chars)`;
}

/** Express routes of this process, except the MCP/OAuth proxy and the /apply redirect. */
function shouldTrackRoute(req: Request): boolean {
  if (!req.route) return false;
  const path = req.path || "";
  if (path === "/apply" || path.startsWith("/apply/")) return false;
  if (isMcpProxyPath(path)) return false;
  return true;
}

app.use((req, res, next) => {
  const start = Date.now();
  const path = req.path;
  beginRequest(req);
  let capturedJsonResponse: Record<string, any> | undefined = undefined;

  const originalResJson = res.json;
  res.json = function (bodyJson, ...args) {
    capturedJsonResponse = bodyJson;
    return originalResJson.apply(res, [bodyJson, ...args]);
  };

  let settled = false;
  const settle = () => {
    if (settled) return;
    settled = true;
    endRequest(req);
  };

  res.on("finish", () => {
    const duration = Date.now() - start;
    settle();
    if (shouldTrackRoute(req)) {
      noteApi(req.method, resolveApiRoute(req), duration, res.statusCode);
    }
    if (path.startsWith("/api")) {
      let logLine = `${req.method} ${path} ${res.statusCode} in ${duration}ms`;
      // 304 + polling endpoints: status line only (body unchanged / not useful in logs).
      if (capturedJsonResponse && res.statusCode !== 304) {
        logLine += ` :: ${formatApiResponseForLog(path, capturedJsonResponse)}`;
      }

      log(logLine);
      if (duration >= 1000) {
        logger.warn(
          {
            method: req.method,
            path,
            status: res.statusCode,
            ms: duration,
          },
          "slow API response",
        );
      }
    }
  });
  res.on("close", settle);

  next();
});

(async () => {
  setAutoCommitCallback(queueFileChange);
  log('[AutoCommit] Auto-commit callback registered');

  // ─── Health endpoint ──────────────────────────────────────────────────────────
  // Registered first — before all other routes — so health-checks always get an
  // immediate 200 even while SSR / DB warmup is still in progress.
  //
  // Deployment health checks hit "/" (not /health). During post-deploy warmup,
  // SSR of "/" can fail or be very slow, causing the platform to report the
  // deployment as unreachable. Until warmup completes, answer "/" with an
  // instant lightweight 200 page (production only) that auto-refreshes.
  let warmupComplete = process.env.NODE_ENV !== "production";
  app.get("/", (_req, res, next) => {
    if (warmupComplete) return next();
    res
      .status(200)
      .set("Cache-Control", "no-store")
      .set("Content-Type", "text/html; charset=utf-8")
      .send(
        `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="refresh" content="3"><title>Starting…</title></head><body style="font-family:system-ui;display:flex;align-items:center;justify-content:center;height:100vh;margin:0"><p>Starting up — this page will refresh automatically.</p></body></html>`,
      );
  });
  app.get("/health", (_req, res) => {
    const lastReload = getLastSoftReload();
    res.json({
      status: "ok",
      uptime: process.uptime(),
      env: process.env.NODE_ENV ?? "development",
      bootId: BOOT_ID,
      bootTime: BOOT_TIME,
      lastSoftReloadAt: lastReload.at,
      lastSoftReloadId: lastReload.id,
    });
  });
  // ─────────────────────────────────────────────────────────────────────────────

  // ─── MCP server proxy ────────────────────────────────────────────────────────
  // Port 3001 is firewalled. Proxy MCP and OAuth traffic through port 5000 so
  // the server is reachable without publishing. Set PUBLIC_URL to the base URL
  // of this server (no port suffix) so OAuth metadata advertises correct URLs.
  const MCP_PORT = process.env.MCP_PORT || "3001";

  function pipeToMcp(req: Request, res: Response) {
    // Body parsers skip MCP proxy paths so the request stream is intact here.
    const firstHeaderValue = (v: string | string[] | undefined) =>
      (Array.isArray(v) ? v[0] : v)?.split(",")[0]?.trim() || undefined;
    const forwardedHost = firstHeaderValue(req.headers["x-forwarded-host"]) ?? req.get("host");
    const forwardedProto = firstHeaderValue(req.headers["x-forwarded-proto"]) ?? req.protocol;
    const headers: http.OutgoingHttpHeaders = {
      ...req.headers,
      host: `127.0.0.1:${MCP_PORT}`,
      ...(forwardedHost ? { "x-forwarded-host": forwardedHost } : {}),
      "x-forwarded-proto": forwardedProto,
    };
    delete headers["connection"];

    const options: http.RequestOptions = {
      hostname: "127.0.0.1",
      port: MCP_PORT,
      path: req.originalUrl,
      method: req.method,
      headers,
    };

    const proxy = http.request(options, (mcpRes) => {
      res.writeHead(mcpRes.statusCode ?? 502, mcpRes.headers);
      mcpRes.pipe(res, { end: true });
    });
    proxy.on("error", (err) => {
      log(`[MCP proxy] error: ${err.message}`);
      if (!res.headersSent) res.status(502).json({ error: "MCP server unavailable" });
    });

    req.pipe(proxy, { end: true });
  }

  app.all("/mcp", pipeToMcp as any);
  app.all("/mcp/*", pipeToMcp as any);
  app.all("/oauth/*", pipeToMcp as any);
  app.all("/.well-known/oauth-authorization-server", pipeToMcp as any);
  app.all("/.well-known/oauth-protected-resource", pipeToMcp as any);
  app.all("/.well-known/oauth-protected-resource/*", pipeToMcp as any);
  // ─────────────────────────────────────────────────────────────────────────────

  // sGTM + IPN proxies — registered early so they fire before static file handlers
  registerSgtmProxy(app);
  registerIpnProxy(app);

  // Load site registry from GCS (production) before building site contexts
  await loadSitesYmlFromBucket();

  // Build site context map before routes so siteResolutionMiddleware has data
  await buildSiteContextMap();

  // Shared vs site registry types must not collide
  const { assertNoRegistryCollisionsForAllSites } = await import("../shared/registry-resolve");
  const { getSiteConfigs } = await import("./site-config");
  assertNoRegistryCollisionsForAllSites(
    getSiteConfigs().map((s) => ({
      contentFolder: s.contentFolder,
      inheritComponentsFrom: s.inheritComponentsFrom,
    })),
  );

  // Shared components only use base palette IDs; warn when a site's own theme drops one.
  try {
    const { sitesMissingBasePalette } = await import("./design/shared-base-palette");
    for (const row of sitesMissingBasePalette()) {
      logger.warn(
        { contentFolder: row.contentFolder, missing: row.missing },
        `[theme] ${row.contentFolder}/theme.json lacks shared base palette IDs: ${row.missing.join(", ")} — shared components using them will fall back to default colors`,
      );
    }
  } catch (err) {
    logger.warn({ err }, "[theme] base palette check failed");
  }

  app.use(siteResolutionMiddleware);

  const { contentWritePauseMiddleware } = await import("./content-write-pause");
  app.use(contentWritePauseMiddleware);

  const {
    marketplaceSetupMiddleware,
    registerMarketplaceSetupRoutes,
  } = await import("./marketplace-setup");
  registerMarketplaceSetupRoutes(app);
  app.use(marketplaceSetupMiddleware);

  const server = await registerRoutes(app);

  // Fallback redirects: only fire for URLs that would otherwise 404
  // Registered before Vite's catch-all so they can intercept unknown routes
  app.use(fallbackRedirectMiddleware);

  // /private document GETs require a staff session cookie (or OAuth return / embeds)
  app.use(privateHtmlAuthMiddleware);

  // Sidequest calls this after it writes HTML files. Loopback + session secret only.
  app.post("/api/internal/html-cache/adopt", async (req, res) => {
    const addr = req.socket.remoteAddress || "";
    const loopback = addr === "127.0.0.1" || addr === "::1" || addr === "::ffff:127.0.0.1";
    const header = typeof req.headers.authorization === "string" ? req.headers.authorization : "";
    const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
    if (!loopback || !acceptsDeployHookToken(token)) {
      res.status(403).json({ ok: false });
      return;
    }
    const body = req.body as { keys?: unknown; dropKeys?: unknown } | undefined;
    const keys = Array.isArray(body?.keys)
      ? body.keys.filter((key): key is string => typeof key === "string")
      : [];
    const dropKeys = Array.isArray(body?.dropKeys)
      ? body.dropKeys.filter((key): key is string => typeof key === "string")
      : [];
    const { adoptHtmlCacheKeys, invalidateHtmlPageCacheKey } = await import("./html-page-cache");
    for (const key of dropKeys) invalidateHtmlPageCacheKey(key);
    res.json({ ok: true, adopted: adoptHtmlCacheKeys(keys), dropped: dropKeys.length });
  });

  // Sidequest marked content dirty; requeue into this process's auto-commit memory queue.
  app.post("/api/internal/content/requeue-dirties", async (req, res) => {
    const addr = req.socket.remoteAddress || "";
    const loopback = addr === "127.0.0.1" || addr === "::1" || addr === "::ffff:127.0.0.1";
    const header = typeof req.headers.authorization === "string" ? req.headers.authorization : "";
    const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
    if (!loopback || !acceptsDeployHookToken(token)) {
      res.status(403).json({ ok: false });
      return;
    }
    const body = req.body as { files?: unknown; author?: unknown } | undefined;
    const files = Array.isArray(body?.files)
      ? body.files.filter((f): f is string => typeof f === "string" && f.length > 0)
      : [];
    const author = typeof body?.author === "string" && body.author.trim() ? body.author.trim() : "agent";
    const { requeueTrackedLocalDirties } = await import("./auto-commit");
    requeueTrackedLocalDirties(files.map((filePath) => ({ filePath, author })));
    res.json({ ok: true, requeued: files.length });
  });

  // Serve cached anonymous HTML before initial-data resolution / SSR work.
  // Only active in production — development always re-renders for HMR accuracy.
  if (app.get("env") !== "development") {
    const {
      buildHtmlCacheKey,
      canonicalHtmlCachePath,
      getCachedHtml,
      isEditDocumentRequest,
      shouldBypassHtmlCache,
      htmlDocumentCacheControlFor,
      logHtmlRender,
      pickCachedEncoding,
      getBootedHtmlBody,
      rehydrateHtmlPageCache,
    } = await import("./html-page-cache");
    const { urlBakesStoredPageQuery } = await import("./initial-data-middleware");
    const rehydrated = rehydrateHtmlPageCache();
    logger.info(
      {
        files: rehydrated.files,
        loaded: rehydrated.loaded,
        skippedForSpace: rehydrated.skippedForSpace,
        usedMb: Math.round(rehydrated.usedBytes / (1024 * 1024)),
        budgetMb: Math.round(rehydrated.budgetBytes / (1024 * 1024)),
      },
      `HTML cache loaded ${rehydrated.loaded} of ${rehydrated.files} pages, ` +
        `${Math.round(rehydrated.usedBytes / (1024 * 1024))} of ${Math.round(rehydrated.budgetBytes / (1024 * 1024))}MB`,
    );
    const { resolveHtmlVariantKey } = await import("./html-variant-key");
    const { injectPageBoot, needsPageBoot, pageBootKey, resolvePageBootForResponse } = await import("./ads/ads-first");
    app.use(async (req, res, next) => {
      if (req.path.startsWith("/api/") || req.path.startsWith("/private/")) {
        return next();
      }
      const ext = req.path.split(".").pop();
      if (
        ext &&
        ["js", "css", "woff2", "woff", "png", "jpg", "jpeg", "webp", "svg", "ico", "json", "map"].includes(ext)
      ) {
        return next();
      }
      if (shouldBypassHtmlCache(req) || isEditDocumentRequest(req.originalUrl || req.url)) return next();
      markTiming(res, "pre");

      const site = (res.locals as any).site;
      const contentRoot = site?.contentRoot as string | undefined;
      const { maybeHardDenyLlmRequest } = await import("./crawl-control");
      if (maybeHardDenyLlmRequest(req, res, contentRoot)) return;
      const siteId =
        site?.contentRootName || site?.contentRoot || site?.domain || "default";
      const cleanUrl = (req.originalUrl || req.url || "/")
        .split("?")[0]
        .split("#")[0];
      const cachePath = canonicalHtmlCachePath(cleanUrl, site?.contentIndex);
      const { prepareLlmHtmlRequest, renderAudienceLlmMiss, sendCachedHtmlPage, LLM_HTML_CACHE_CONTROL } = await import("./llm-html-request");
      const { applyXRobotsTagFromHtml } = await import("./settings");
      const llmHit = prepareLlmHtmlRequest(req, res, siteId, cachePath, contentRoot);
      if (res.headersSent) return;
      const baked = urlBakesStoredPageQuery(req.originalUrl || req.url || "/", site?.contentIndex);
      if (llmHit && !baked) {
        logHtmlRender({ url: cleanUrl, ms: 0, cache: "HIT" });
        markTiming(res, "lookup");
        applyServerTiming(res);
        sendCachedHtmlPage(req, res, llmHit, LLM_HTML_CACHE_CONTROL, contentRoot);
        return;
      }
      if ((res.locals as { htmlVariantKey?: string }).htmlVariantKey === "live" && !baked) {
        const startedLlm = performance.now();
        if (await renderAudienceLlmMiss(req, res, site, cachePath)) {
          logHtmlRender({ url: cleanUrl, ms: Math.round(performance.now() - startedLlm), cache: "MISS" });
          return;
        }
      }
      if (!(res.locals as { htmlVariantKey?: string }).htmlVariantKey) {
        const variantKey = resolveHtmlVariantKey(req, res);
        (res.locals as any).htmlVariantKey = variantKey;
      }
      const variantKey = (res.locals as any).htmlVariantKey || "live";
      const cacheKey = buildHtmlCacheKey(siteId, cachePath, variantKey);
      const started = performance.now();
      const cached = getCachedHtml(cacheKey);
      markTiming(res, "lookup");
      if (!cached) return next();
      if (urlBakesStoredPageQuery(req.originalUrl || req.url || "/", site?.contentIndex)) {
        return next();
      }

      let encoding = pickCachedEncoding(req.headers["accept-encoding"]);
      let body: Buffer | string;
      if (needsPageBoot(res)) {
        const cfg = resolvePageBootForResponse(req, res);
        const booted = encoding === "identity"
          ? null
          : getBootedHtmlBody(
              cacheKey,
              { key: pageBootKey(cfg), token: cfg.t, inject: (html) => injectPageBoot(html, cfg) },
              encoding,
            );
        if (booted) {
          body = booted;
        } else {
          encoding = "identity";
          body = injectPageBoot(cached.html, cfg);
        }
      } else {
        body = encoding === "br" ? cached.br : encoding === "gzip" ? cached.gzip : cached.html;
      }
      markTiming(res, "boot");
      logHtmlRender({
        url: cleanUrl,
        ms: Math.round(performance.now() - started),
        cache: "HIT",
      });
      if (encoding !== "identity") {
        req.headers["x-no-compression"] = "1";
      }
      res.status(cached.status);
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.setHeader("Cache-Control", htmlDocumentCacheControlFor(res));
      res.setHeader("X-HTML-Cache", "HIT");
      res.setHeader("Vary", "Accept-Encoding");
      if (encoding !== "identity") res.setHeader("Content-Encoding", encoding);
      applyXRobotsTagFromHtml(res, cached.html, contentRoot);
      applyServerTiming(res);
      res.send(body);
    });
  }

  app.use(initialDataMiddleware);

  // importantly only setup vite in development and after
  // setting up all the other routes so the catch-all route
  // doesn't interfere with the other routes
  let devVite: ViteDevServer | null = null;
  if (app.get("env") === "development") {
    devVite = await setupVite(app, server);
    registerDevViteForHubRender(devVite);
  } else {
    serveStatic(app);
  }

  // ─── Global error handler ────────────────────────────────────────────────────
  // Registered after all middleware (including Vite/static) so it catches errors
  // from every route and middleware. No re-throw — a single response is enough;
  // re-throwing was crashing the process via uncaughtException.
  app.use((err: any, req: Request, res: Response, _next: NextFunction) => {
    const status = err.status || err.statusCode || 500;
    const message = err.message || "Internal Server Error";

    logger.error(
      { err, method: req.method, url: req.originalUrl, status },
      "unhandled route error"
    );

    if (!res.headersSent) {
      res.status(status).json({ message });
    }
  });
  // ─────────────────────────────────────────────────────────────────────────────

  // Run the fast content-index scan synchronously before the server begins
  // listening so the first request is never blocked by the initial scan.
  // Redirects, images, variables, menus, and SEO are filled by IndexRefreshJob
  // after databases warm up (see the listen callback).
  for (const ctx of getSiteContextMap().values()) {
    ctx.contentIndex.scanFast();
  }

  // Scan ecommerce YAML files and start the file watcher so plan/product data is
  // always available at request time with zero filesystem I/O.
  scanEcommerceContent();
  startEcommerceWatcher();

  await loadGscInspectionStoresFromBucket(
    [...getSiteContextMap().values()].map((ctx) => ctx.contentRootName),
  ).catch((err) => {
    logger.error({ err, worker: "GscInspection" }, "failed to load Search Console inspection cache from GCS");
  });

  // ALWAYS serve the app on the port specified in the environment variable PORT
  // Other ports are firewalled. Default to 5000 if not specified.
  // this serves both the API and the client.
  // It is the only port that is not firewalled.
  // VPS: bind loopback only (Nginx proxies).
  startTick({ processName: "web", processStartId: BOOT_ID, ingest: true });

  const port = parseInt(process.env.PORT || '5000', 10);
  server.listen({
    port,
    host: "127.0.0.1",
    // SO_REUSEPORT is supported on Linux but throws ENOTSUP on macOS.
    ...(process.platform === "linux" && { reusePort: true }),
  }, () => {
    log(`serving on port ${port}`);

    // ─── Periodic memory usage logging ───────────────────────────────────────
    const memLogger = logger.child({ module: "memory" });
    setInterval(() => {
      const mem = process.memoryUsage();
      const heapUsedMb = Math.round(mem.heapUsed / 1024 / 1024);
      const heapTotalMb = Math.round(mem.heapTotal / 1024 / 1024);
      const rssMb = Math.round(mem.rss / 1024 / 1024);
      const heapRatio = mem.heapUsed / mem.heapTotal;
      const logFn = heapRatio > 0.80 ? memLogger.warn.bind(memLogger) : memLogger.info.bind(memLogger);
      logFn({ heapUsedMb, heapTotalMb, rssMb }, `high memory usage: heap ${heapUsedMb}/${heapTotalMb} MB (${Math.round(heapRatio * 100)}% used), rss ${rssMb} MB`);
    }, 5 * 60 * 1000).unref();
    // ─────────────────────────────────────────────────────────────────────────

    // All deferred background tasks fire here — server is already ready to handle requests.
    startEventWebhookDueScan();
    void import("./durability")
      .then(({ bootDurabilityPlane }) => bootDurabilityPlane())
      .catch((err) => logger.warn({ err }, "failed to boot durability plane"));
    void import("./ads/lead-outbox")
      .then(({ startLeadOutboxScan }) => startLeadOutboxScan())
      .catch((err) => logger.warn({ err }, "failed to start lead outbox scan"));
    void import("./jobs/definitions/proposal-maintenance")
      .then(({ scheduleProposalMaintenance }) => scheduleProposalMaintenance())
      .catch((err) => logger.warn({ err }, "failed to schedule proposal maintenance jobs"));
    Promise.all([...getSiteContextMap().values()].map((ctx) => ctx.database.warmup()))
      .then(async () => {
        for (const ctx of getSiteContextMap().values()) {
          ctx.contentIndex.scanFast();
          ctx.contentIndex.enqueueIndexRefresh();
        }
        clearSitemapCache();

        await loadValidationCachesFromBucket().catch((err) => {
          logger.error({ err, worker: "ValidationCache" }, "failed to load validation caches from GCS");
        });
        await loadResolvedArchivesFromBucket().catch((err) => {
          logger.error({ err, worker: "ResolvedArchive" }, "failed to load resolved archives from GCS");
        });

        const { loadLinkIndexesFromBucket } = await import("./link-index");
        await loadLinkIndexesFromBucket(
          [...getSiteContextMap().values()].map((ctx) => ({ contentRoot: ctx.contentRoot })),
        ).catch((err) => {
          logger.error({ err, worker: "LinkIndex" }, "failed to load link indexes from GCS");
        });

        const { loadLinkStatusFromBucket } = await import("./link-check/status-store");
        await loadLinkStatusFromBucket(
          [...getSiteContextMap().values()].map((ctx) => ({ contentRoot: ctx.contentRoot })),
        ).catch((err) => {
          logger.error({ err, worker: "LinkStatus" }, "failed to load external link statuses from GCS");
        });

        const { loadRelationIndexesFromBucket } = await import("./relation-index");
        await loadRelationIndexesFromBucket(
          [...getSiteContextMap().values()].map((ctx) => ({ contentRoot: ctx.contentRoot })),
        ).catch((err) => {
          logger.error({ err, worker: "RelationIndex" }, "failed to load relation indexes from GCS");
        });

        const { ValidationService } = await import("../scripts/validation/service");
        const { applyValidationRunToCache } = await import("./services/validationCachePostProcess");
        for (const ctx of getSiteContextMap().values()) {
          try {
            const service = new ValidationService();
            const context = await service.buildContext({
              contentRoot: ctx.contentRoot,
              ci: ctx.contentIndex,
            });
            const result = await service.runValidators({ validators: ["database-health"] });
            await applyValidationRunToCache(ctx.validationCache, result, context);
          } catch (err) {
            logger.error({ err, site: ctx.contentRootName }, "database-health startup run error");
          }
        }
      })
      .catch((err) => {
        logger.error({ err, worker: "DatabaseManager" }, "warmup error");
        for (const ctx of getSiteContextMap().values()) {
          ctx.contentIndex.enqueueIndexRefresh();
        }
      })
      .finally(() => {
        warmupComplete = true;
        log("warmup complete — serving full SSR on /");
        import("./vector-index-reconcile")
          .then(({ startVectorIndexReconcile }) =>
            startVectorIndexReconcile(() =>
              [...getSiteContextMap().values()].map((ctx) => ({
                contentRoot: ctx.contentRoot,
                site: ctx.contentRootName,
                database: ctx.database,
              })),
            ),
          )
          .catch((err) => {
            logger.warn({ err, worker: "VectorIndex" }, "failed to start vector index reconcile");
          });
        // Low-priority: component insights rebuild (after warmup; does not block listen)
        import("./component-insights")
          .then(({ runStartupInsightsRebuild }) => runStartupInsightsRebuild())
          .catch((err) => {
            logger.error({ err, worker: "ComponentInsights" }, "startup rebuild failed");
          });
      });
    startBackgroundSync().catch((err) => {
      logger.error({ err, worker: "SyncState" }, "failed to start background sync");
    });
    loadUsersStateFromBucket()
      .then(async () => {
        const {
          clearBootstrapSealIfNoAdmin,
          ensureBootstrapSealForExistingAdmins,
        } = await import("./bootstrap-seal");
        // Heal false seals (sealed + no admin) before sealing installs that already have admins.
        clearBootstrapSealIfNoAdmin();
        ensureBootstrapSealForExistingAdmins();
      })
      .catch((err) => {
        logger.error({ err, worker: "UserStore" }, "failed to load users state");
      });
    loadErrorLogIgnoreFromBucket().catch((err) => {
      logger.error({ err, worker: "ErrorLogIgnore" }, "failed to load error log ignore rules");
    });
    loadAllRuntimeIssuesFromBucket(
      [...getSiteContextMap().values()].map((ctx) => ({
        site: ctx.contentRootName,
        contentRoot: ctx.contentRoot,
      })),
    ).catch((err) => {
      logger.error({ err, worker: "RuntimeIssues" }, "failed to load runtime issues");
    });
    loadFormStateFromBucket().catch((err) => {
      logger.error({ err, worker: "FormState" }, "failed to load form state");
    });
    registerAllJobs();
    const siteNames = [...getSiteContextMap().values()].map((c) => c.contentRootName);
    void import("./media-impressions")
      .then(({ configureImpressionFlush }) => {
        configureImpressionFlush((contentRootName) => {
          for (const ctx of getSiteContextMap().values()) {
            if (ctx.contentRootName === contentRootName) return ctx.mediaGallery;
          }
          return null;
        });
      })
      .catch((err) => {
        if (isWeblifyDebug()) {
          logger.warn({ err }, "[impressions] failed to configure flush");
        } else {
          console.warn("Media impression tracking unavailable.");
        }
      });
    try {
      ensurePipelineDbForSites(siteNames);
    } catch (err) {
      logger.error({ err, worker: "PipelineDb" }, "failed to apply pipeline SQLite migrations");
      process.exit(1);
    }
    try {
      ensureVisitsDbForSites(siteNames);
    } catch (err) {
      logger.error({ err, worker: "VisitsDb" }, "failed to migrate visits.db");
    }
    warnIfLiveServerMisconfigured();
    markInterruptedOnBoot(siteNames);
    if (process.env.NODE_ENV !== "production") {
      const wiped = wipeAllSiteEventStores(siteNames);
      if (wiped > 0) {
        logger.info({ wiped, sites: siteNames.length }, "[Events] Dev boot wiped site event logs");
      }
    }
    // Configure Sidequest for enqueue only — engine runs in a dedicated worker
    // (`npm run sidequest` / website-sidequest.service). Never Sidequest.start() here.
    void configureJobQueue().catch((err) => {
      if (isWeblifyDebug()) {
        logger.error({ err, worker: "JobQueue" }, "failed to configure job queue for enqueue");
      } else {
        console.warn("Background jobs unavailable.");
      }
    });
    startEventDispatcher();
    // Restart bridge: in-memory capture queue is empty — re-queue dirty/missing OG jobs.
    void import("./entry-preview-lifecycle")
      .then(({ requeueDirtyEntryPreviewsOnBoot }) => requeueDirtyEntryPreviewsOnBoot())
      .catch((err) => {
        logger.warn({ err }, "[entry-preview] boot re-queue failed");
      });
    startJobApplier();
    startEngineWatchdog();
    startEventPruneTimer(siteNames);
    startPublicUrlChangesPruneTimer(siteNames);
    /** Previous YAML bodies for redirects_changed gating (in-process seed). */
    const lastYamlContentByPath = new Map<string, string>();
    addFileModifiedListener((evt) => {
      const {
        filePath,
        author,
        actor,
        contentChanged,
        content,
        agentSessionId,
        report,
        why,
        highlights,
        simple_changes,
      } = evt;
      scheduleSectionVariantsRefreshForFile(filePath);
      if (filePath.endsWith(".yml") || filePath.endsWith(".yaml")) {
        for (const ctx of getSiteContextMap().values()) {
          if (!filePath.startsWith(ctx.contentRootName + "/")) continue;
          const abs = path.isAbsolute(filePath)
            ? filePath
            : path.join(process.cwd(), filePath);
          const fileExists = fs.existsSync(abs);
          try {
            ctx.contentIndex.upsertEntry(filePath);
          } catch {
            /* non-fatal */
          }
          if (!fileExists) {
            break;
          }
          const resolvedActor =
            actor ?? (author ? { type: "ui" as const } : { type: "system" as const, source: "content-pipeline" });
          emitEntryEventsFromFileChange({
            filePath,
            resolveFolderType: (folder) => {
              const type = ctx.contentIndex.normalizeType(folder);
              return ctx.contentIndex.getContentTypeConfig(type) ? type : null;
            },
            prevRaw: lastYamlContentByPath.get(filePath),
            nextRaw:
              typeof content === "string"
                ? content
                : (() => {
                    try {
                      return fs.readFileSync(abs, "utf-8");
                    } catch {
                      return "";
                    }
                  })(),
            author,
            actor: resolvedActor,
            agent_session_id: agentSessionId,
            report,
            why,
            highlights,
            simple_changes,
          });
          if (contentChanged) {
            const next =
              typeof content === "string"
                ? content
                : (() => {
                    try {
                      return fs.readFileSync(abs, "utf-8");
                    } catch {
                      return "";
                    }
                  })();
            lastYamlContentByPath.set(filePath, next);
          }
          break;
        }
      }
      if (filePath.endsWith(".yml") || filePath.endsWith(".yaml")) {
        updateFormStateForFile(filePath);
      }
      if (filePath.endsWith(".yml") || filePath.endsWith(".yaml")) {
        import("./component-insights")
          .then(({ markInsightsDirty }) => markInsightsDirty(filePath))
          .catch(() => {});
      }
    });
  });

  let isShuttingDown = false;

  async function gracefulShutdown(signal: string): Promise<void> {
    if (isShuttingDown) return;
    isShuttingDown = true;

    try {
      flushTick();
    } catch (err) {
      logger.warn({ err }, "[Shutdown] process stats flush failed");
    }
    try {
      const { flushAllVisits } = await import("./analytics/first-party/ingest");
      flushAllVisits();
    } catch (err) {
      logger.warn({ err }, "[Shutdown] visit counts flush failed");
    }

    logger.info({ signal }, "[Shutdown] flushing pending GCS uploads…");
    try {
      flushAllPendingSyncStateWrites();
      const { isAutoCommitEnabled, flushPendingChanges } = await import("./auto-commit");
      if (isAutoCommitEnabled()) {
        logger.info("[Shutdown] flushing pending auto-commit…");
        const flushResult = await flushPendingChanges();
        if (!flushResult.success) {
          logger.warn({ error: flushResult.error }, "[Shutdown] auto-commit flush failed");
        }
      }
      stopJobApplier();
      await getVersioningManager().shutdown();
      await shutdownValidationCaches();
      await shutdownRuntimeIssues();
      await gcs.flushPending();
    } catch (err) {
      logger.error({ err }, "[Shutdown] error during graceful shutdown");
    }

    if (devVite) {
      try {
        logger.info("[Shutdown] closing Vite dev server…");
        await devVite.close();
      } catch (err) {
        logger.error({ err }, "[Shutdown] error closing Vite dev server");
      }
      devVite = null;
    }

    // Drop open keep-alive / HMR connections so server.close() can finish.
    server.closeAllConnections?.();

    server.close(() => {
      logger.info("[Shutdown] HTTP server closed.");
      process.exit(0);
    });
    // Force exit after 10 s if server.close() still hangs
    setTimeout(() => {
      logger.error("[Shutdown] forced exit after timeout.");
      process.exit(1);
    }, 10_000).unref();
  }

  process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
  process.on("SIGINT", () => gracefulShutdown("SIGINT"));

  // Expose graceful shutdown so the staff-gated hard-restart admin route can
  // trigger it (same code path as SIGTERM, preserving the 10s force-exit safety).
  registerShutdownHandler(gracefulShutdown);
})();
