import { randomUUID } from "crypto";
import type { Express, Request, Response } from "express";
import { createServer, type Server } from "http";
import { storage } from "../storage";
import { geoGet, geoSet } from "../geo-cache";
import { getQueueStats, enqueueOptimization, getPendingOptimizations, getFailedEntries, retryFailedImages, resetOptimizeSession, getOptimizeSession, enqueueExternalImage } from "../image-registry";
import { getAllQueueState } from "../image-queue-state";


import * as fs from "fs";
import * as path from "path";
import * as yaml from "js-yaml";
import { execSync as _execSync, execFile } from "child_process";
import {
  versioningUpdateSchema,
  type CareerProgram,
  type LandingPage,
  type LocationPage,
  type TemplatePage,
} from "@shared/schema";
import {
  getSitemap,
  clearSitemapCache,
  getSitemapCacheStatus,
  getSitemapUrls,
  invalidateSitemapEntry,
  invalidateSitemapEntriesByContentKey,
  refreshSitemapEntry,
  refreshSitemapEntriesForContentKey,
} from "../sitemap";
import { markFileAsModified } from "../sync-state";
import { resetSiteConfigs, getDefaultContentFolder, getDefaultContentRoot, getSiteConfigs } from "../site-config";
import { resetSiteContextMap, getSiteInfo, readDevSiteFile, writeDevSiteFile } from "../site-manager";
import {
  BOOT_ID,
  BOOT_TIME,
  getLastSoftReload,
  performSoftReload,
  triggerGracefulShutdown,
  isShutdownHandlerRegistered,
} from "../server-control";
import { resolveProcessStatsDetailRequest, resolveProcessStatsRequest, resolveRouteSeriesRequest } from "../process-stats";
import { deepMerge } from "../utils/deepMerge";
import { regenerateSectionIds } from "../utils/regenerateSectionIds";
import { databaseManager, DatabaseManager } from "../database";
import { collectSystemAlerts, recheckDatabaseHealth, recheckDecisionModel } from "../system-alerts";
import { listEvents, listEventAuthors, clearAllEvents, listAgentSessions, getAgentSessionDetail, emitEvent, getLatestWriteGeneration, getOldestUnpublishedAgeMs, getUnpublishedCount, getUnpublishedEvents, findOpenAgentSession, resolveUsableAgentSession } from "../events/event-store";
import { singleAttribution, EVENT_TYPES, type EventType } from "../events/types";
import { isExactAgentModel, issueAgentSessionId, normalizeMcpClientName, sessionConflictPayload } from "../../shared/agent-identity";
import { seedDemoPipelineEvents } from "../events/seed-demo";
import {
  expandKindIdsToTypes,
  parseActorIds,
  parseAgentFilter,
  parseAuthorFilter,
  parseEntryFilterKeys,
  parseKindIds,
} from "@shared/event-log-filters";
import { listActiveLeases } from "../leases";
import { getLastAppliedSnapshot } from "../jobs/applier";
import { getEngineStatus } from "../jobs/queue";
import {
  deriveInFlight,
  derivePipelineOverallStatus,
  parseBindingLeaseResource,
} from "../pipeline-status";

function getDB(res: import("express").Response): DatabaseManager {
  return (res.locals.site as import("../site-manager").SiteContext)?.database ?? databaseManager;
}
import {
  redirectMiddleware,
  clearRedirectCache,
  testRedirect,
  inspectRedirect,
  getFreshRedirectEntries,
  isRegexPattern,
} from "../redirects";
import { insertCustomRedirect, moveCustomRedirect } from "../custom-redirects-yml";
import { scheduleRedirectsValidation } from "../services/onSaveValidation";
import { getValidationCacheService } from "../services/validationCacheService";
import {
  getSchema,
  getMergedSchemas,
  getAvailableSchemaKeys,
  clearSchemaCache,
  getOrganizationTwitterHandle,
  getOrganizationSameAsUrl,
  getWebsiteDefaultSocialImage,
  updateWebsiteDefaultSocialImage,
  updateOrganizationTwitterHandle,
  updateOrganizationSameAsUrl,
  updateOrganizationLogo,
  updateOrganizationName,
  getSchemaOrgEditorPayload,
  updateSchemaOrgEditorPayload,
  getSchemaOrgYaml,
  putSchemaOrgYaml,
} from "../schema-org";
import { scheduleHotHtmlRebuild } from "../html-rebuild";
import { getVariableManager } from "../variable-manager";
import {
  getRegistryOverview,
  getComponentInfo,
  listVersions,
  loadSchema,
  loadExamples,
  createNewVersion,
  getExampleFilePath,
  saveExample,
  createExample,
  loadAllFieldEditors,
  applyComponentSectionDefaults,
  applyComponentImageSizes,
  getVariantByExample,
  getVariantExamples,
  deleteExample,
  deleteVariant,
} from "../component-registry";
import {
  editContent,
  editCommonContent,
  getContentForEdit,
  createContentEntry,
  deleteContentEntry,
  renameContentSlug,
} from "../content-editor";
import { bindingManager } from "../bindings";
import {
  escapeTemplateVars,
  escapeObjectVars,
  unescapeObjectVars,
  unescapeYamlDump,
} from "@shared/templateVars";
import {
  getVersioningManager,
  readUserId,
  getVersioningCookie,
  setVersioningCookie,
  buildUserContext,
} from "../versioning";
import { mediaGallery } from "../media-gallery";
import { media } from "../media";
import multer from "multer";
import { contentIndex, type ContentType } from "../content-index";
import { readInsightsFile, suggestNext as suggestNextComponent, getComponentUsageData, getInsightsStatus, requestInsightsRebuild, getUsageSummary } from "../component-insights";
import { validateFieldSource, validateFieldMapping, extractByDotPath } from "../../scripts/validation/shared/fieldMappingValidator";
import {
  getFolder,
  getType,
  isValidType,
  getAllTypes,
  getAllFolders,
  getAllConfigs,
  getDatabaseName,
  getFieldMapping,
  getLookupKey,
  getLocaleKey,
  getLocaleDefault,
  getIndexes,
  hasDatabaseSingle,
  getContentTypeConfig,
  updateContentTypeConfig,
  addContentType,
  getDatabaseConfig,
  getLabel,
  normalizeUrlPattern,
  getLocaleSource,
  resolveContentTypeUrl,
  getLayout,
  resolveLayout,
  listAvailableMenus,
  getDirectory,
} from "../content-types";
import { resolveFieldValue, applyTransformIfNeeded } from "../transform";
import { resolveSingleVars } from "../single-resolver";
import {
  normalizeLocale,
  getSupportedLocales,
  getDefaultLocale,
  getLocaleEntries,
  updateLocaleSettings,
  getHomePage,
  getOptimizationSettings,
  updateOptimizationSettings,
} from "../settings";
import { variableManager } from "../variable-manager";
import { getValidationService } from "../../scripts/validation/service";
import { getCanonicalUrl, normalizeUrl } from "../../scripts/validation/shared/canonicalUrls";
import {
  isNonLocalFilesystemSrc,
  buildRegistrySrcToIdMap,
  resolveRegistryReference,
} from "../../scripts/validation/shared/imageRegistrySrc";
import type { ProgressEvent } from "../../scripts/validation/fixers/types";
import { gcs } from "../gcs";
import {
} from "@shared/gcsKeys";
import { aggregateImageQueuePending, collectGcsSyncInventory } from "../gcs-sync-inventory";
import { runGcsConnectionTest } from "../gcs-connection-test";
import { isImageQueueBusy } from "../image-queue-worker";
import { z } from "zod";
import { publicPageHead } from "../public-page-schema";
import {
  generateSsrSchemaHtml,
  generateDatabaseSsrHtml,
  generateListingSsrHtml,
  clearSsrSchemaCache,
  loadRawYaml,
  resolveFaqItems,
  buildFaqPageSchema,
  resolvePageRobots,
  type FaqSection,
} from "../ssr-schema";
import {
  fetchMarkdownContent,
  clearMarkdownCache,
  clearMarkdownCacheByUrl,
} from "../markdown";
import { resolveDynamicEntries } from "../dynamic-entries";
import { queryEntries } from "../query-entries";
import { getBaseUrl } from "../hreflang";
import * as userManager from "../user-manager";
import * as userStore from "../user-store";
import type { CapabilityName } from "../user-store";
import { allowedToolNames } from "@shared/mcp-tool-catalog";


import {

  BREATHECODE_HOST,
  extractToken,
  requireCapability,
  requireRedirectReadAccess,
  requireRedirectWriteAccess,
  requireStaffSession,
  requireMutatingStaff,
  safeYamlLoad,
  safeYamlDump,
  resolveVariantAssignment,
  invalidateContentCaches,
  createValidationFixRun,
  appendValidationRunLog,
  applyFixerProgress,
  resolveFixerPipeline,
  validationRuns,
  validationRunOrder,
  MAX_VALIDATION_RUNS,
  MAX_RUN_LOG_ENTRIES,
  careerProgramsListingSchema,
  loadCareerProgramsListing,
  applyMetaFallback,
  injectCanonicalIfMissing,
  loadCareerProgram,
  listCareerPrograms,
  loadLandingPage,
  listLandingPages,
  loadLocationPage,
  listLocationPages,
  loadTemplatePage,
  buildSingleEntryFromContent,
  listTemplatePages,
  detectLanguageFromRequest,
  ValidationFixRunState,
  ValidationFixRunLogEntry,
  FixerItemStatus,
  isMcpLoopbackRequest,
  requireIssueReport,
  resolveAgentSessionId,
  resolveEventActor,
} from "./_helpers";
import { child } from "../logger";
import { countErrorLogMatchingRules, purgeErrorLogMatchingRules, sqlite } from "../db";
import { errorLogFingerprint } from "../utils/error-log-fingerprint";
import {
  addErrorLogIgnoreRules,
  listErrorLogIgnoreRules,
  removeErrorLogIgnoreRules,
} from "../error-log-ignore-store";
import {
  errorLogIgnoreRuleInputSchema,
  validateErrorLogIgnoreRuleInput,
  type ErrorLogIgnoreRuleInput,
} from "@shared/error-log-ignore";
import { resolveDestinationLocale, writeRedirectOnDestinationPage } from "../redirect-destination";
import {
  addDraftRedirect,
  removeDraftRedirect,
  type DraftRedirectResult,
  type DraftRedirectTarget,
} from "../redirect-draft";
import { checkSimpleRedirectFrom, redirectsPageUrl } from "../redirect-simple-check";
import { authorizeLiveRedirectWrite, relToContentRoot } from "../redirect-page-scope";
import { listInboundRedirects, parseRemovedEntry, removeInboundRedirects } from "../removed-item-redirect";
import { findEntryPresence } from "../entry-layer";
import { api } from "../rate-limit/api.js";
const log = child({ module: "routes/admin" });

/** Returns the per-site ContentIndex for this request, falling back to the global singleton in single-site mode. */
function getCI(res: Response): typeof contentIndex {
  return (res.locals.site as any)?.contentIndex ?? contentIndex;
}

function getContentRoot(res: Response): string {
  return (res.locals.site as any)?.contentRoot ?? getDefaultContentRoot();
}

function getContentRootName(res: Response): string {
  return (res.locals.site as any)?.contentRootName ?? (getDefaultContentFolder());
}

function getValidationCache(res: Response) {
  return (res.locals.site as any)?.validationCache ?? getValidationCacheService();
}

/**
 * Add or remove one of a page's own old addresses on its draft (0% traffic).
 * Needs Edit page SEO for the page's type; nothing changes live until publish.
 */
async function handleDraftRedirect(req: Request, res: Response, action: "add" | "delete"): Promise<void> {
  const body = req.body ?? {};
  const contentType = typeof body.content_type === "string" ? body.content_type.trim() : "";
  const auth = await requireCapability(req, res, "seo_edit", contentType || undefined);
  if (!auth.authorized) return;
  try {
    if (!body.from || typeof body.from !== "string") {
      res.status(400).json({ code: "missing_from", error: "'from' is required" });
      return;
    }
    const target: DraftRedirectTarget = {
      contentType,
      slug: typeof body.slug === "string" ? body.slug.trim() : "",
      variant: String(body.variant).trim(),
      locale: typeof body.locale === "string" ? body.locale.trim() : "",
    };
    const authorName = typeof body.author === "string" ? body.author : undefined;
    const ci = getCI(res);
    const onWrite = (abs: string) => markFileAsModified(abs, authorName, undefined, getContentRoot(res));
    let result: DraftRedirectResult;
    if (action === "add") {
      const allowedHosts = [req.get("host") ?? ""];
      try {
        if (process.env.SITE_URL) allowedHosts.push(new URL(process.env.SITE_URL).host);
      } catch {}
      result = addDraftRedirect({
        ci,
        target,
        from: body.from,
        statusCode: body.status === 302 ? 302 : 301,
        allowedHosts,
        onWrite,
      });
    } else {
      result = removeDraftRedirect({ ci, target, from: body.from, onWrite });
    }
    if (!result.ok) {
      res.status(result.status).json({ code: result.code, error: result.error, ...(result.details ?? {}) });
      return;
    }
    res.json({
      success: true,
      draft: true,
      from: result.from,
      file: result.file,
      ...(result.alreadyAbsent ? { alreadyAbsent: true } : {}),
      message:
        action === "add"
          ? `Old address ${result.from} added to the draft (${result.file}). It takes effect when the draft is published.`
          : result.alreadyAbsent
            ? `Old address ${result.from} was not on the draft (${result.file}).`
            : `Old address ${result.from} removed from the draft (${result.file}). Live is unchanged until publish.`,
    });
  } catch (err) {
    log.error({ err }, "[Debug] Failed to change draft redirect:");
    res.status(500).json({ error: "Failed to change draft redirect" });
  }
}

function afterRedirectWrite(res: Response, filePath?: string): void {
  // Cheap redirect-index update — never call sync scan() here (blocks event loop → 502).
  getCI(res).refreshAfterRedirectWrite(filePath);
  clearRedirectCache();
  scheduleRedirectsValidation({
    contentRoot: getContentRoot(res),
    contentRootName: getContentRootName(res),
    ci: getCI(res),
    cache: getValidationCache(res),
    filePath,
    redirectsChanged: true,
  });
}

/** Append a redirect rule to custom-redirects.yml (used for custom dests and DB-backed pages). */
function appendCustomRedirect(opts: {
  contentRoot: string;
  contentRootName: string;
  from: string;
  to: string | Record<string, string>;
  statusCode: number;
  priority: "before" | "fallback";
  authorName?: string;
  beforeFrom?: string;
}): { ok: true; file: string } | { ok: false; status: number; error: string; code?: string } {
  return insertCustomRedirect(opts);
}

/** Return the per-site ConversationStore for the current request, falling back to the default singleton. */
async function getConversationStore(res: Response) {
  const site = (res.locals.site as import("../site-manager").SiteContext | undefined);
  if (site?.conversationStore) return site.conversationStore;
  const { conversationStore } = await import("../ai/ConversationStore");
  return conversationStore;
}

/** Load llm.yml from the per-site content root for this request. Falls back gracefully when not present. */
function loadSiteLLMConfig(res: Response): Record<string, unknown> {
  try {
    const llmPath = path.join(getContentRoot(res), "llm.yml");
    if (fs.existsSync(llmPath)) {
      const raw = yaml.load(fs.readFileSync(llmPath, "utf-8"));
      if (raw && typeof raw === "object") return raw as Record<string, unknown>;
    }
  } catch { /* ignore */ }
  return {};
}

function parseErrorLogContext(raw: string | null): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return { raw };
  }
}

export function registerAdminRoutes(app: Express): void {
  const readChart = async (req: import("express").Request, res: import("express").Response) => {
    const auth = await requireCapability(req, res, "metrics_view");
    if (!auth.authorized) return;
    try {
      const result = resolveProcessStatsRequest({
        process: req.query.process,
        starting_at: req.query.starting_at,
        ending_at: req.query.ending_at,
        kind: req.query.kind,
        method: req.query.method,
        route: req.query.route,
      }, undefined, req.body);
      if (!result.ok) {
        res.status(400).json({ error: result.error });
        return;
      }
      res.json(result.stats);
    } catch (err) {
      log.error({ err }, "Failed to read process stats");
      res.status(500).json({ error: "Failed to read process stats" });
    }
  };
  app.get("/api/admin/process-stats", readChart);
  app.post("/api/admin/process-stats", readChart);

  app.get("/api/admin/process-stats/route", async (req, res) => {
    const auth = await requireCapability(req, res, "metrics_view");
    if (!auth.authorized) return;
    try {
      const result = resolveRouteSeriesRequest({
        process: req.query.process,
        kind: req.query.kind,
        route: req.query.route,
        method: req.query.method,
        starting_at: req.query.starting_at,
        ending_at: req.query.ending_at,
      });
      if (!result.ok) {
        res.status(400).json({ error: result.error });
        return;
      }
      res.json(result.stats);
    } catch (err) {
      log.error({ err }, "Failed to read a process-stats route");
      res.status(500).json({ error: "Failed to read route statistics" });
    }
  });

  api.get(app, "/api/admin/process-stats/detail", { rate: "staffWrite" }, async (req, res) => {
    const auth = await requireCapability(req, res, "metrics_view");
    if (!auth.authorized) return;
    try {
      const result = resolveProcessStatsDetailRequest({
        process: req.query.process,
        starting_at: req.query.starting_at,
        ending_at: req.query.ending_at,
      });
      if (!result.ok) {
        res.status(400).json({ error: result.error });
        return;
      }
      const wantLogs = req.query.logs === "1";
      if (!wantLogs) {
        res.json(result.stats);
        return;
      }
      const cutoff = Date.now() - 48 * 60 * 60 * 1000;
      const from = result.stats.startingAt;
      const to = result.stats.endingAt;
      let logsCoverage: "full" | "partial" | "none" = "full";
      let logsSince: number | undefined;
      if (to < cutoff) {
        logsCoverage = "none";
      } else if (from < cutoff) {
        logsCoverage = "partial";
        logsSince = cutoff;
      }
      const logFrom = Math.max(from, cutoff);
      const rows = logsCoverage === "none"
        ? []
        : sqlite.prepare(
          `SELECT id, ts, level, module, message, err_name
           FROM error_log
           WHERE ts >= ? AND ts <= ?
           ORDER BY ts DESC, id DESC`,
        ).all(logFrom, to) as Array<{
          id: number;
          ts: number;
          level: string;
          module: string;
          message: string;
          err_name: string | null;
        }>;
      type UniqueIssue = {
        fingerprint: string;
        module: string;
        level: "error" | "warn";
        message: string;
        err_name: string | null;
        count: number;
        lastTs: number;
        lastId: number;
        sampleTs: number[];
      };
      const byFingerprint = new Map<string, UniqueIssue>();
      for (const row of rows) {
        const level: "error" | "warn" = row.level === "error" ? "error" : "warn";
        const fingerprint = `${level}|${errorLogFingerprint(row.module, row.message)}`;
        const existing = byFingerprint.get(fingerprint);
        if (existing) {
          existing.count += 1;
          if (existing.sampleTs.length < 3) existing.sampleTs.push(row.ts);
        } else {
          byFingerprint.set(fingerprint, {
            fingerprint,
            module: row.module,
            level,
            message: row.message,
            err_name: row.err_name,
            count: 1,
            lastTs: row.ts,
            lastId: row.id,
            sampleTs: [row.ts],
          });
        }
      }
      res.json({
        ...result.stats,
        logs: [...byFingerprint.values()],
        logsCoverage,
        ...(logsSince != null ? { logsSince } : {}),
      });
    } catch (err) {
      log.error({ err }, "Failed to read process stats detail");
      res.status(500).json({ error: "Failed to read process stats detail" });
    }
  });

  // GCS bucket status — migrationRequired flag + bucket name
  app.get("/api/admin/gcs-status", async (_req, res) => {
    const diagnostics = await gcs.checkArchitecture();
    res.json({
      migrationRequired: gcs.migrationRequired,
      bucketName: gcs.getBucketName() || null,
      available: gcs.available,
      diagnostics,
    });
  });

  app.get("/api/admin/gcs-sync-status", async (req, res) => {
    const detail = req.query.detail === "1" || req.query.detail === "true";
    const diagnostics = detail ? await gcs.checkArchitecture() : undefined;
    const syncStatus = gcs.buildSyncStatus({
      imageQueuePending: aggregateImageQueuePending(),
      imageQueueBusy: isImageQueueBusy(),
      checkError: diagnostics?.checkError,
    });

    if (!detail) {
      res.json(syncStatus);
      return;
    }

    res.json({
      ...syncStatus,
      diagnostics,
    });
  });

  app.get("/api/admin/gcs-sync-inventory", async (_req, res) => {
    const rows = await collectGcsSyncInventory();
    res.json({ rows });
  });

  app.post("/api/admin/gcs-recheck-migration", async (req, res) => {
    const auth = await requireMutatingStaff(req, res);
    if (!auth.authorized) return;

    const diagnostics = await gcs.checkArchitecture();
    res.json({
      migrationRequired: gcs.migrationRequired,
      bucketName: gcs.getBucketName() || null,
      available: gcs.available,
      diagnostics,
      message: gcs.migrationRequired
        ? "Migration still required — new per-site layout not detected in bucket."
        : "Migration check passed — GCS writes are allowed.",
    });
  });

  app.post("/api/admin/gcs-connection-test", async (req, res) => {
    const auth = await requireStaffSession(req, res);
    if (!auth.authorized) return;

    try {
      const result = await runGcsConnectionTest();
      res.json(result);
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : "GCS connection test failed",
      });
    }
  });

  api.get(app, "/api/admin/durability", { rate: "staffWrite" }, async (req, res) => {
    const auth = await requireStaffSession(req, res);
    if (!auth.authorized) return;
    const {
      getDurabilityConfig,
      getDurabilityStatus,
      isSurviveRedeploysActive,
    } = await import("../durability");
    const { isEncryptedGcsAvailable } = await import("../encrypted-blob-store");
    const site = typeof req.query.site === "string" ? req.query.site : undefined;
    res.json({
      config: getDurabilityConfig(),
      status: getDurabilityStatus(site),
      gcs_ready: isEncryptedGcsAvailable(),
      active: isSurviveRedeploysActive(),
    });
  });

  api.put(app, "/api/admin/durability", { rate: "staffWrite" }, async (req, res) => {
    const auth = await requireMutatingStaff(req, res);
    if (!auth.authorized) return;
    const enabled = req.body?.surviveRedeploys === true;
    try {
      const { setSurviveRedeploys, getDurabilityStatus } = await import("../durability");
      const config = setSurviveRedeploys(enabled);
      res.json({
        config,
        status: getDurabilityStatus(),
      });
    } catch (error) {
      const { getDurabilityStatus } = await import("../durability");
      res.status(400).json({
        error: error instanceof Error ? error.message : "Could not update Backup open work to cloud",
        status: getDurabilityStatus(),
      });
    }
  });

  api.get(app, "/api/admin/durability/proposal-archives", { rate: "staffWrite" }, async (req, res) => {
    const auth = await requireStaffSession(req, res);
    if (!auth.authorized) return;
    const site = typeof req.query.site === "string" ? req.query.site : "";
    if (!site) {
      res.status(400).json({ error: "site query required" });
      return;
    }
    const { listProposalArchiveMonths, getDurabilityStatus, isSurviveRedeploysActive } =
      await import("../durability");
    if (!isSurviveRedeploysActive()) {
      res.status(400).json({
        error: "Backup open work to cloud is off",
        status: getDurabilityStatus(site),
      });
      return;
    }
    const months = await listProposalArchiveMonths(site);
    res.json({ site, months });
  });

  api.post(app, "/api/admin/durability/restore-proposal-history", { rate: "staffWrite" }, async (req, res) => {
    const auth = await requireMutatingStaff(req, res);
    if (!auth.authorized) return;
    const site = typeof req.body?.site === "string" ? req.body.site : "";
    const yearMonth = typeof req.body?.year_month === "string" ? req.body.year_month : "";
    const confirm = req.body?.confirm === true || req.body?.confirm_restore_proposal_history === true;
    if (!site || !yearMonth) {
      res.status(400).json({ error: "site and year_month required" });
      return;
    }
    try {
      const { restoreProposalHistoryMonth, getDurabilityStatus } = await import("../durability");
      const result = await restoreProposalHistoryMonth(site, yearMonth, { confirm });
      res.json({ ...result, status: getDurabilityStatus(site) });
    } catch (error) {
      const { getDurabilityStatus } = await import("../durability");
      res.status(400).json({
        error: error instanceof Error ? error.message : "Restore failed",
        status: getDurabilityStatus(site),
      });
    }
  });

  app.get("/api/admin/sites-yml", async (req, res) => {
    const auth = await requireStaffSession(req, res);
    if (!auth.authorized) return;

    try {
      const { readSitesYmlLocal } = await import("../sites-yml-store");
      const content = readSitesYmlLocal();
      res.json({
        exists: content !== null,
        content,
      });
    } catch (err) {
      log.error({ err }, "[SiteManager] Failed to read sites.yml:");
      res.status(500).json({
        exists: false,
        content: null,
        error: err instanceof Error ? err.message : "Failed to read sites.yml",
      });
    }
  });

  app.put("/api/admin/sites-yml", async (req, res) => {
    const auth = await requireCapability(req, res, "sites_manage");
    if (!auth.authorized) return;

    try {
      const { content } = req.body as { content?: string };
      if (typeof content !== "string") {
        return res.status(400).json({ error: "content is required" });
      }

      const { validateSitesYmlContent, resetSiteConfigs, getSiteConfigs } = await import("../site-config");
      const { saveSitesYml } = await import("../sites-yml-store");
      const { resetSiteContextMap } = await import("../site-manager");

      // Validate before writing so a bad edit cannot brick the local registry.
      validateSitesYmlContent(content);
      saveSitesYml(content);
      resetSiteConfigs();
      resetSiteContextMap();

      const { getSiteContextMap, getDefaultSite } = await import("../site-manager");
      const staleSite = res.locals.site;
      if (staleSite) {
        const freshCtx = getSiteContextMap().get(staleSite.config.domain) ?? getDefaultSite();
        res.locals.site = { ...freshCtx, isDevOverride: staleSite.isDevOverride ?? false };
      }

      const sites = getSiteConfigs().map(({ domain, contentFolder, githubRepoUrl }) => ({
        domain,
        contentFolder,
        githubRepoUrl,
      }));
      const siteInfo = getSiteInfo(req, res);

      res.json({
        success: true,
        sites,
        siteInfo,
        message: "sites.yml saved.",
      });
    } catch (err) {
      log.error({ err }, "[SiteManager] Failed to save sites.yml:");
      res.status(400).json({
        success: false,
        error: err instanceof Error ? err.message : "Failed to save sites.yml",
      });
    }
  });

  app.post("/api/admin/gcs-reupload-sites-yml", async (req, res) => {
    const auth = await requireStaffSession(req, res);
    if (!auth.authorized) return;

    try {
      const { reuploadSitesYmlToBucket } = await import("../sites-yml-store");
      const result = await reuploadSitesYmlToBucket();
      if (!result.success) {
        return res.status(400).json({
          ...result,
          message: result.reason ?? "Could not upload site registry.",
        });
      }
      res.json({
        ...result,
        message: `Uploaded site registry to ${result.gcsKey}.`,
      });
    } catch (err) {
      log.error({ err }, "[SiteManager] Failed to re-upload sites.yml to GCS:");
      res.status(500).json({
        success: false,
        uploaded: false,
        message: err instanceof Error ? err.message : "Failed to upload site registry.",
      });
    }
  });

  app.post("/api/admin/gcs-sync-artifact/upload", async (req, res) => {
    const auth = await requireStaffSession(req, res);
    if (!auth.authorized) return;

    try {
      const { kind, siteFolder } = req.body as { kind?: string; siteFolder?: string | null };
      const {
        isSyncArtifactKind,
        uploadSyncArtifact,
      } = await import("../gcs-sync-artifacts");
      if (!kind || !isSyncArtifactKind(kind)) {
        return res.status(400).json({
          success: false,
          message: "Invalid or missing artifact kind.",
        });
      }
      const result = await uploadSyncArtifact(kind, siteFolder ?? null);
      if (!result.success) {
        return res.status(400).json(result);
      }
      res.json(result);
    } catch (err) {
      log.error({ err }, "[CloudSync] Failed to upload sync artifact:");
      res.status(500).json({
        success: false,
        message: err instanceof Error ? err.message : "Failed to upload sync artifact.",
      });
    }
  });

  app.post("/api/admin/gcs-sync-artifact/download", async (req, res) => {
    const auth = await requireStaffSession(req, res);
    if (!auth.authorized) return;

    try {
      const { kind, siteFolder } = req.body as { kind?: string; siteFolder?: string | null };
      const {
        isSyncArtifactKind,
        downloadSyncArtifact,
      } = await import("../gcs-sync-artifacts");
      if (!kind || !isSyncArtifactKind(kind)) {
        return res.status(400).json({
          success: false,
          message: "Invalid or missing artifact kind.",
        });
      }
      const result = await downloadSyncArtifact(kind, siteFolder ?? null);
      if (!result.success) {
        return res.status(400).json(result);
      }
      res.json(result);
    } catch (err) {
      log.error({ err }, "[CloudSync] Failed to download sync artifact:");
      res.status(500).json({
        success: false,
        message: err instanceof Error ? err.message : "Failed to download sync artifact.",
      });
    }
  });

  app.get("/api/admin/gcs-sync-artifact/content", async (req, res) => {
    const auth = await requireStaffSession(req, res);
    if (!auth.authorized) return;

    try {
      const kind = typeof req.query.kind === "string" ? req.query.kind : "";
      const siteFolder =
        typeof req.query.siteFolder === "string" && req.query.siteFolder.length > 0
          ? req.query.siteFolder
          : null;
      const {
        isSyncArtifactKind,
        readSyncArtifactContent,
      } = await import("../gcs-sync-artifacts");
      if (!kind || !isSyncArtifactKind(kind)) {
        return res.status(400).json({
          success: false,
          exists: false,
          path: "",
          content: null,
          error: "Invalid or missing artifact kind.",
        });
      }
      const result = readSyncArtifactContent(kind, siteFolder);
      if (!result.success) {
        return res.status(400).json(result);
      }
      res.json(result);
    } catch (err) {
      log.error({ err }, "[CloudSync] Failed to read sync artifact content:");
      res.status(500).json({
        success: false,
        exists: false,
        path: "",
        content: null,
        error: err instanceof Error ? err.message : "Failed to read sync artifact.",
      });
    }
  });

  app.get("/api/admin/system-alerts", async (req, res) => {
    const auth = await requireCapability(req, res, "metrics_view");
    if (!auth.authorized) return;
    await gcs.checkArchitecture();
    res.json({ alerts: await collectSystemAlerts() });
  });

  api.get(app, "/api/admin/entry-activity-count", { rate: "staffWrite" }, async (req, res) => {
    const auth = await requireStaffSession(req, res);
    if (!auth.authorized) return;

    const site = (req.query.site as string) || res.locals.site?.contentRootName;
    if (!site) {
      res.status(400).json({ error: "Missing site" });
      return;
    }
    const entry =
      typeof req.query.entry === "string" && req.query.entry.trim()
        ? req.query.entry.trim()
        : "";
    if (!entry) {
      res.status(400).json({ error: "Missing entry" });
      return;
    }
    const { ENTRY_ACTIVITY_WINDOW_DAYS } = await import("@shared/event-log-filters");
    const { countEntryActivityWrites } = await import("../seo-cluster-metrics");
    const counts = countEntryActivityWrites({ site });
    let openProposals: import("../content-proposals").PendingProposalForPage[] = [];
    const slash = entry.indexOf("/");
    if (slash > 0 && slash < entry.length - 1) {
      try {
        const { listPendingProposalsForPage } = await import("../content-proposals");
        openProposals = listPendingProposalsForPage(
          site,
          entry.slice(0, slash),
          entry.slice(slash + 1),
          getContentRoot(res),
        );
      } catch {
        /* proposals DB unavailable: the button falls back to the write count */
      }
    }
    res.json({
      entryKey: entry,
      writeCount: counts.get(entry) ?? 0,
      windowDays: ENTRY_ACTIVITY_WINDOW_DAYS,
      openProposals,
    });
  });

  app.get("/api/admin/events", async (req, res) => {
    const auth = await requireStaffSession(req, res);
    if (!auth.authorized) return;

    const site = (req.query.site as string) || res.locals.site?.contentRootName;
    if (!site) {
      res.status(400).json({ error: "Missing site" });
      return;
    }
    const typeRaw = typeof req.query.type === "string" ? req.query.type.trim() : "";
    const type =
      typeRaw && (EVENT_TYPES as readonly string[]).includes(typeRaw)
        ? (typeRaw as EventType)
        : undefined;
    const kinds = parseKindIds(
      typeof req.query.kind === "string" ? req.query.kind : undefined,
    );
    const types = type ? undefined : expandKindIdsToTypes(kinds);
    const actors = parseActorIds(
      typeof req.query.actor === "string" ? req.query.actor : undefined,
    );
    const agent = parseAgentFilter(
      typeof req.query.agent === "string" ? req.query.agent : undefined,
    );
    const author = parseAuthorFilter(
      typeof req.query.author === "string" ? req.query.author : undefined,
    );
    const sinceRaw = req.query.since != null ? Number(req.query.since) : NaN;
    const since = Number.isFinite(sinceRaw) ? sinceRaw : undefined;
    const untilRaw = req.query.until != null ? Number(req.query.until) : NaN;
    const until = Number.isFinite(untilRaw) ? untilRaw : undefined;
    const cause = req.query.cause as string | undefined;
    const before = req.query.before ? Number(req.query.before) : undefined;
    const triggeredBy = req.query.triggeredBy ? Number(req.query.triggeredBy) : undefined;
    const agentSessionId =
      typeof req.query.agentSessionId === "string" && req.query.agentSessionId.trim()
        ? req.query.agentSessionId.trim()
        : undefined;
    const unscopedOnly = req.query.unscoped === "1" || req.query.unscoped === "true";
    const limit = req.query.limit ? Number(req.query.limit) : 50;
    const entries = parseEntryFilterKeys(
      typeof req.query.entry === "string" ? req.query.entry : undefined,
    );

    const events = listEvents({
      site,
      type,
      types: types && types.length > 0 ? types : undefined,
      actors: actors.length > 0 ? actors : undefined,
      agent: agent ?? undefined,
      author: author ?? undefined,
      entries: entries.length > 0 ? entries : undefined,
      since,
      until,
      cause,
      before,
      triggeredBy,
      agentSessionId,
      unscopedOnly: !agentSessionId && unscopedOnly,
      limit,
    });
    res.json({
      events,
      unpublishedTotal: getUnpublishedCount(site),
      education:
        "This log is the diary of site changes and agent runs. Filters live in the page link. Selecting a session shows a short summary built from those events.",
    });
  });

  api.get(app, "/api/admin/events/authors", { rate: "staffWrite" }, async (req, res) => {
    const auth = await requireStaffSession(req, res);
    if (!auth.authorized) return;

    const site = (req.query.site as string) || res.locals.site?.contentRootName;
    if (!site) {
      res.status(400).json({ error: "Missing site" });
      return;
    }
    const authors = listEventAuthors(site);
    res.json({ authors });
  });

  app.get("/api/admin/agent-sessions", async (req, res) => {
    const auth = await requireStaffSession(req, res);
    if (!auth.authorized) return;
    const site = (req.query.site as string) || res.locals.site?.contentRootName;
    if (!site) {
      res.status(400).json({ error: "Missing site" });
      return;
    }
    const since = req.query.since ? Number(req.query.since) : undefined;
    const limit = req.query.limit ? Number(req.query.limit) : 20;
    const sessions = listAgentSessions(site, { since, limit });
    res.json({ sessions });
  });

  app.get("/api/admin/agent-sessions/:agentSessionId", async (req, res) => {
    const auth = await requireStaffSession(req, res);
    if (!auth.authorized) return;
    const site = (req.query.site as string) || res.locals.site?.contentRootName;
    if (!site) {
      res.status(400).json({ error: "Missing site" });
      return;
    }
    const agentSessionId = String(req.params.agentSessionId || "").trim();
    if (!agentSessionId) {
      res.status(400).json({ error: "Missing agentSessionId" });
      return;
    }
    const detail = getAgentSessionDetail(site, agentSessionId);
    if (!detail) {
      res.status(404).json({ error: "Session not found" });
      return;
    }
    res.json(detail);
  });

  /** MCP loopback: emit agent_session_* audit events; start conflict / resolve usable. */
  app.post("/api/admin/agent-sessions/checkpoint", async (req, res) => {
    if (!isMcpLoopbackRequest(req)) {
      res.status(403).json({ error: "MCP loopback only" });
      return;
    }
    const site =
      (typeof req.body?.site === "string" && req.body.site) ||
      res.locals.site?.contentRootName;
    if (!site) {
      res.status(400).json({ error: "Missing site" });
      return;
    }
    const action = req.body?.action as string | undefined;
    if (
      action !== "start" &&
      action !== "note" &&
      action !== "summarize" &&
      action !== "resolve"
    ) {
      res.status(400).json({ error: "action must be start | note | summarize | resolve" });
      return;
    }
    const author =
      (typeof req.headers["x-mcp-author"] === "string" && req.headers["x-mcp-author"]) ||
      "mcp";
    const roleHeader =
      typeof req.headers["x-mcp-role"] === "string" ? req.headers["x-mcp-role"].trim() : "";
    const client = normalizeMcpClientName(
      typeof req.headers["x-mcp-client"] === "string" ? req.headers["x-mcp-client"] : undefined,
    );

    if (action === "resolve") {
      const agent_session_id =
        (typeof req.body?.agent_session_id === "string" && req.body.agent_session_id.trim()) ||
        resolveAgentSessionId(req);
      if (!agent_session_id) {
        return res.status(400).json({
          error: "agent_session_id required for resolve",
          code: "session_required",
          usable: false,
        });
      }
      if (!roleHeader) {
        return res.status(400).json({
          error: "x-mcp-role required for resolve",
          code: "role_connector_required",
          usable: false,
        });
      }
      const resolved = resolveUsableAgentSession({
        site,
        agentSessionId: agent_session_id,
        author,
        role: roleHeader,
        client,
      });
      if (!resolved.ok) {
        return res.status(404).json({
          error: resolved.message,
          code: resolved.code,
          usable: false,
          action_required: "start",
        });
      }
      return res.json({
        success: true,
        action: "resolve",
        usable: true,
        agent_session_id: resolved.agent_session_id,
        model: resolved.model,
        author: resolved.author,
        role: resolved.role,
        client: resolved.client,
        label: resolved.label ?? null,
        last_activity_at: resolved.last_activity_at,
      });
    }

    const actor = resolveEventActor(req, { model: req.body?.model });

    if (action === "start") {
      const resume = req.body?.resume === true;
      const forceNew = req.body?.force_new === true;
      if (resume && forceNew) {
        return res.status(400).json({
          error: "Pass resume:true or force_new:true, not both",
          code: "invalid_start_flags",
        });
      }

      if (!roleHeader) {
        return res.status(400).json({
          error: "x-mcp-role required to start an agent session",
          code: "role_connector_required",
        });
      }

      const open = findOpenAgentSession({
        site,
        author,
        role: roleHeader,
        client,
      });

      if (open && resume) {
        const frozenModel = open.model;
        if (!frozenModel || !isExactAgentModel(frozenModel)) {
          return res.status(409).json({
            error: "Open session has no exact model — use force_new with a report",
            code: "session_conflict",
            action_required: "session_conflict",
            ...sessionConflictPayload(open),
          });
        }
        return res.json({
          success: true,
          action: "start",
          resumed: true,
          agent_session_id: open.agent_session_id,
          model: frozenModel,
          label: open.label ?? null,
          event_id: null,
        });
      }

      if (open && !forceNew) {
        const payload = sessionConflictPayload(open);
        return res.status(409).json({
          error: payload.message,
          ...payload,
        });
      }

      if (open && forceNew) {
        const parsed = requireIssueReport(req.body?.report);
        if (!parsed.ok) {
          return res.status(400).json({ error: parsed.error, code: parsed.code });
        }
        emitEvent({
          site,
          type: "agent_session_abandoned",
          agent_session_id: open.agent_session_id,
          attribution: singleAttribution(author, actor),
          payload: { report: parsed.report },
        });
      }

      const modelRaw = req.body?.model;
      if (!isExactAgentModel(modelRaw)) {
        return res.status(400).json({
          error:
            'Exact model required on start (provider/model), e.g. "claude/sonnet-4.5" or "xai/grok-4"',
          code: "exact_model_required",
          action_required: "exact_model_required",
        });
      }
      const model = String(modelRaw).trim();
      const actorWithModel = resolveEventActor(req, { model });

      const { agent_session_id, warnings } = issueAgentSessionId(req.body?.agent_session_id, randomUUID);
      const label =
        typeof req.body?.label === "string" && req.body.label.trim()
          ? req.body.label.trim().slice(0, 200)
          : undefined;
      const event = emitEvent({
        site,
        type: "agent_session_started",
        agent_session_id,
        attribution: singleAttribution(author, actorWithModel),
        payload: { ...(label ? { label } : {}) },
      });
      return res.json({
        success: true,
        action: "start",
        resumed: false,
        agent_session_id,
        model,
        event_id: event.id,
        abandoned_session_id: open && forceNew ? open.agent_session_id : null,
        warnings,
      });
    }

    const agent_session_id =
      (typeof req.body?.agent_session_id === "string" && req.body.agent_session_id.trim()) ||
      resolveAgentSessionId(req);
    if (!agent_session_id) {
      return res.status(400).json({
        error: "agent_session_id required for note/summarize",
        code: "session_required",
      });
    }
    if (!roleHeader) {
      return res.status(400).json({
        error: "x-mcp-role required",
        code: "role_connector_required",
      });
    }
    const usable = resolveUsableAgentSession({
      site,
      agentSessionId: agent_session_id,
      author,
      role: roleHeader,
      client,
    });
    if (!usable.ok) {
      return res.status(404).json({
        error: usable.message,
        code: usable.code,
        action_required: "start",
      });
    }
    const parsed = requireIssueReport(req.body?.report);
    if (!parsed.ok) {
      return res.status(400).json({ error: parsed.error, code: parsed.code });
    }
    const type = action === "note" ? "agent_session_note" : "agent_session_summarized";
    const event = emitEvent({
      site,
      type,
      agent_session_id,
      attribution: singleAttribution(author, actor),
      payload: { report: parsed.report },
    });
    return res.json({
      success: true,
      action,
      agent_session_id,
      event_id: event.id,
    });
  });

  app.delete("/api/admin/events", async (req, res) => {
    const auth = await requireStaffSession(req, res);
    if (!auth.authorized) return;

    const site = (req.query.site as string) || res.locals.site?.contentRootName;
    if (!site) {
      res.status(400).json({ error: "Missing site" });
      return;
    }

    const deleted = clearAllEvents(site);
    res.json({ success: true, deleted });
  });

  /** Dev-only: insert fake timeline events (published; does not wake outbox jobs). */
  app.post("/api/admin/events/seed-demo", async (req, res) => {
    if (process.env.NODE_ENV === "production") {
      res.status(403).json({
        error: "dev_only",
        message: "Demo event seeding is only available in development.",
      });
      return;
    }

    const auth = await requireStaffSession(req, res);
    if (!auth.authorized) return;

    const site =
      (typeof req.body?.site === "string" && req.body.site) ||
      (req.query.site as string) ||
      res.locals.site?.contentRootName;
    if (!site) {
      res.status(400).json({ error: "Missing site" });
      return;
    }

    const mode = req.body?.mode === "live" ? "live" : "batch";
    const liveTick =
      typeof req.body?.tick === "number" && Number.isFinite(req.body.tick)
        ? Math.max(0, Math.floor(req.body.tick))
        : 0;

    const result = seedDemoPipelineEvents(site, mode, liveTick);
    res.json({
      success: true,
      mode: result.mode,
      inserted: result.events.length,
      ids: result.events.map((e) => e.id),
      education:
        "Demo rows are marked published with cause demo-seed so the outbox dispatcher is not woken. Safe for timeline / list UI testing only.",
    });
  });

  /** Dev-only: replace local event log with production history (never uploads). */
  app.post("/api/admin/events/pull-production", async (req, res) => {
    if (process.env.NODE_ENV === "production") {
      res.status(403).json({
        error: "dev_only",
        message: "Pulling production event history is only available in development.",
      });
      return;
    }

    const auth = await requireStaffSession(req, res);
    if (!auth.authorized) return;

    const site =
      (typeof req.body?.site === "string" && req.body.site) ||
      (req.query.site as string) ||
      res.locals.site?.contentRootName;
    if (!site) {
      res.status(400).json({ error: "Missing site" });
      return;
    }

    const productionOrigin =
      typeof req.body?.productionOrigin === "string" ? req.body.productionOrigin : undefined;

    try {
      const { pullProductionEvents } = await import("../events/pull-production");
      // Never forward the local GitHub session — production token comes from
      // in-memory paste or PRODUCTION_STAFF_TOKEN via fetchProductionAdmin.
      const result = await pullProductionEvents(site, productionOrigin);
      if (!result.success) {
        if (result.code === "production_staff_token_required") {
          res.status(401).json({
            error: result.reason ?? result.error ?? "Production staff token required",
            code: result.code,
            productionOrigin: result.productionOrigin,
            envVar: result.envVar,
            success: false,
            pulled: false,
            imported: 0,
          });
          return;
        }
        res.status(400).json({
          error: result.reason ?? "Failed to pull production event history",
          ...result,
        });
        return;
      }
      res.json({
        ...result,
        education:
          "Replaced the local event log with production rows (newest pages up to 5,000). All rows are marked published so Sidequest is not woken. Does not upload anything to production.",
      });
    } catch (err) {
      log.error({ err, site }, "Failed to pull production event history");
      res.status(500).json({ error: "Failed to pull production event history" });
    }
  });

  /** Dev-only: store a production staff token in process memory for HTTP pulls. */
  api.post(app, "/api/dev/production-staff-token", { rate: "staffWrite" }, async (req, res) => {
    if (process.env.NODE_ENV === "production") {
      res.status(403).json({
        error: "dev_only",
        message: "Setting a production staff token is only available in development.",
      });
      return;
    }

    const auth = await requireStaffSession(req, res);
    if (!auth.authorized) return;

    const token = typeof req.body?.token === "string" ? req.body.token.trim() : "";
    if (!token) {
      res.status(400).json({ error: "token is required" });
      return;
    }

    const { setProductionStaffToken, PRODUCTION_STAFF_TOKEN_ENV } = await import(
      "../dev-production-fetch"
    );
    setProductionStaffToken(token);
    res.json({
      success: true,
      envVar: PRODUCTION_STAFF_TOKEN_ENV,
      education:
        "Token is kept in this local server process until restart. Set PRODUCTION_STAFF_TOKEN in .env to avoid pasting after every restart. Does not write .env automatically.",
    });
  });

  app.get("/api/admin/pipeline/status", async (req, res) => {
    const auth = await requireStaffSession(req, res);
    if (!auth.authorized) return;

    const site = (req.query.site as string) || res.locals.site?.contentRootName;
    if (!site) {
      res.status(400).json({ error: "Missing site" });
      return;
    }

    const engine = await getEngineStatus();
    const currentGeneration = getLatestWriteGeneration(site);
    const lastApplied = getLastAppliedSnapshot(site);
    const lastAppliedGeneration = lastApplied?.generation ?? 0;
    const behindBy = Math.max(0, currentGeneration - lastAppliedGeneration);
    const oldestAgeMs = getOldestUnpublishedAgeMs(site);
    const unpublishedCount = getUnpublishedCount(site);
    const pendingEvents = getUnpublishedEvents(site, 20);

    const recentEvents = listEvents({ site, limit: 200 });
    const inFlight = deriveInFlight(recentEvents, lastAppliedGeneration);

    const activeLeases = listActiveLeases(site).map((lease) => {
      const parsed = parseBindingLeaseResource(lease.resource);
      const groupId = parsed?.groupId;
      const locale = parsed?.locale ?? "en";
      const group = groupId ? bindingManager.getGroupById(groupId) : undefined;
      return {
        resource: lease.resource,
        groupId,
        locale,
        holder: lease.holder,
        expiresAt: lease.expiresAt,
        members: group?.members ?? [],
        groupName: group?.name,
      };
    });

    const recentFailures = listEvents({ site, type: "job_failed", limit: 10 });

    const status = derivePipelineOverallStatus({
      oldestUnpublishedAgeMs: oldestAgeMs,
      engineStatus: engine.status,
      behindBy,
    });

    res.json({
      engine,
      outbox: {
        unpublishedCount,
        oldestAgeMs,
        currentGeneration,
        pending: pendingEvents,
      },
      index: {
        lastAppliedGeneration,
        lastAppliedAt: lastApplied?.appliedAt ?? null,
        behindBy,
      },
      inFlight,
      leases: activeLeases,
      recentFailures,
      status,
    });
  });

  app.post("/api/admin/database-recheck", async (req, res) => {
    const auth = await requireMutatingStaff(req, res);
    if (!auth.authorized) return;

    const { database, site } = req.body as { database?: string; site?: string };
    if (!database) {
      res.status(400).json({ error: "Missing 'database' in request body" });
      return;
    }

    const result = await recheckDatabaseHealth(database, site);
    if (!result.found) {
      res.status(404).json(result);
      return;
    }
    res.json({ ...result, alerts: await collectSystemAlerts() });
  });

  api.post(app, "/api/admin/decision-model-recheck", { rate: "staffWrite" }, async (req, res) => {
    const auth = await requireMutatingStaff(req, res);
    if (!auth.authorized) return;
    const result = await recheckDecisionModel(getContentRoot(res));
    res.json({ ...result, alerts: await collectSystemAlerts() });
  });

  // ─── Server controls (staff-only) ─────────────────────────────────────────
  // Richer status than /health, for the Settings → Server tab status card.
  app.get("/api/admin/server/status", async (req, res) => {
    const auth = await requireStaffSession(req, res);
    if (!auth.authorized) return;

    const lastReload = getLastSoftReload();
    const mem = process.memoryUsage();
    res.json({
      status: "ok",
      bootId: BOOT_ID,
      bootTime: BOOT_TIME,
      uptime: process.uptime(),
      env: process.env.NODE_ENV ?? "development",
      nodeVersion: process.version,
      pid: process.pid,
      lastSoftReloadAt: lastReload.at,
      lastSoftReloadId: lastReload.id,
      restartAvailable: isShutdownHandlerRegistered(),
      memory: {
        rssMb: Math.round(mem.rss / 1024 / 1024),
        heapUsedMb: Math.round(mem.heapUsed / 1024 / 1024),
        heapTotalMb: Math.round(mem.heapTotal / 1024 / 1024),
      },
    });
  });

  // Soft reload — re-hydrate derived in-memory state without killing the
  // process. Reports per-step results so a partial failure is visible.
  app.post("/api/admin/server/soft-reload", async (req, res) => {
    const auth = await requireStaffSession(req, res);
    if (!auth.authorized) return;

    try {
      const result = await performSoftReload();
      res.json(result);
    } catch (err) {
      // performSoftReload isolates step failures, but guard the outer call too.
      const message = err instanceof Error ? err.message : String(err);
      log.error({ err }, "[Admin] Soft reload failed unexpectedly");
      res.status(500).json({ success: false, error: message, steps: [] });
    }
  });

  // Hard restart — gracefully exit the process so the platform supervisor
  // relaunches it. The response is flushed first, then shutdown fires on a
  // short delay so the client receives the acknowledgement.
  app.post("/api/admin/server/hard-restart", async (req, res) => {
    const auth = await requireStaffSession(req, res);
    if (!auth.authorized) return;

    if (!isShutdownHandlerRegistered()) {
      res.status(503).json({ error: "Hard restart is unavailable (shutdown handler not registered)." });
      return;
    }

    res.json({ ok: true, bootId: BOOT_ID, message: "Restart initiated" });

    // Delay so the response fully flushes before we begin tearing down.
    setTimeout(() => {
      triggerGracefulShutdown("ADMIN_HARD_RESTART");
    }, 250);
  });

  // ─── Caxton in-Droplet engine update (Marketplace / private Packer) ────────
  async function requireCaxtonUpdateSteward(req: Request, res: Response) {
    const auth = await requireStaffSession(req, res);
    if (!auth.authorized) return auth;
    const isDevelopment = process.env.NODE_ENV !== "production";
    const enforceCapsInDev = process.env.ENFORCE_CAPS_IN_DEV === "1";
    if (isDevelopment && !enforceCapsInDev) return auth;
    const username = auth.username;
    if (!username) {
      res.status(403).json({ error: "Only stewards can update Caxton." });
      return { ...auth, authorized: false as const };
    }
    const roles = userStore.getUserRoles(username);
    if (!roles.includes("user_admin") && !roles.includes("platform_steward")) {
      res.status(403).json({ error: "Only stewards can update Caxton." });
      return { ...auth, authorized: false as const };
    }
    return auth;
  }

  api.get(app, "/api/admin/server/caxton-update", { rate: "staffWrite" }, async (req, res) => {
    const auth = await requireCaxtonUpdateSteward(req, res);
    if (!auth.authorized) return;
    const { refreshLatestReleaseCheck, readUpdateState, isMarketplaceInstall } =
      await import("../caxton-update");
    if (!isMarketplaceInstall()) {
      res.json({
        marketplace: false,
        layoutSupported: false,
        runningVersion: null,
        latestVersion: null,
        updateAvailable: false,
        checkError: null,
        lastCheckedAt: null,
        state: readUpdateState(),
        rebuildSnapshotMessage: null,
      });
      return;
    }
    const { layout: layoutAfter, state } = await refreshLatestReleaseCheck();
    const updateAvailable = Boolean(
      layoutAfter.layoutSupported &&
        state.latestVersion &&
        !state.lastCheckError &&
        state.latestVersion !== layoutAfter.runningVersion,
    );
    res.json({
      marketplace: true,
      layoutSupported: layoutAfter.layoutSupported,
      runningVersion: layoutAfter.runningVersion,
      previousVersion: layoutAfter.previousVersion,
      latestVersion: state.latestVersion,
      latestHtmlUrl: state.latestHtmlUrl,
      updateAvailable,
      checkError: state.lastCheckError,
      lastCheckedAt: state.lastCheckedAt,
      state,
      rebuildSnapshotMessage: layoutAfter.layoutSupported
        ? null
        : "Rebuild from a new snapshot to enable updates. This install uses the old flat layout.",
    });
  });

  api.get(app, "/api/admin/server/caxton-update/status", { rate: "staffWrite" }, async (req, res) => {
    const auth = await requireCaxtonUpdateSteward(req, res);
    if (!auth.authorized) return;
    const { readUpdateState, inspectCaxtonLayout } = await import("../caxton-update");
    res.json({ state: readUpdateState(), layout: inspectCaxtonLayout() });
  });

  api.post(app, "/api/admin/server/caxton-update", { rate: "staffWrite" }, async (req, res) => {
    const auth = await requireCaxtonUpdateSteward(req, res);
    if (!auth.authorized) return;
    const { startCaxtonUpdateJob } = await import("../caxton-update");
    const target =
      typeof req.body?.version === "string" && req.body.version.trim()
        ? req.body.version.trim()
        : null;
    const result = await startCaxtonUpdateJob({ targetVersion: target, author: auth.username });
    if (!result.ok) {
      res.status(result.status ?? 400).json({ ok: false, error: result.error });
      return;
    }
    res.status(202).json({ ok: true, message: "Update started" });
  });
  // ──────────────────────────────────────────────────────────────────────────

  // Clear sitemap cache (requires token validation)
  app.post("/api/debug/clear-sitemap-cache", async (req, res) => {
    try {
      const auth = await requireCapability(req, res, "seo_settings");
      if (!auth.authorized) return;

      const result = clearSitemapCache();
      res.json(result);
    } catch (error) {
      log.error({ err: error }, "Error clearing sitemap cache:");
      res.status(500).json({ error: "Failed to clear cache" });
    }
  });

  // Clear page-level cache for a specific URL
  app.post("/api/debug/clear-page-cache", async (req, res) => {
    try {
      const authHeader = req.headers.authorization;
      const token = authHeader?.replace("Token ", "");
      const isDevelopment = process.env.NODE_ENV !== "production";

      if (!isDevelopment && !token) {
        res.status(401).json({ error: "Authorization required" });
        return;
      }

      if (!isDevelopment && token) {
        const response = await fetch(
          `${BREATHECODE_HOST}/v1/auth/user/me/capability/webmaster`,
          {
            method: "GET",
            headers: {
              Authorization: `Token ${token}`,
              Academy: "4",
            },
          },
        );
        if (response.status !== 200) {
          res.status(403).json({ error: "Invalid or unauthorized token" });
          return;
        }
      }

      const { url } = req.body as { url?: string };
      if (!url) {
        res.status(400).json({ error: "Missing 'url' in request body" });
        return;
      }

      let urlPath: string;
      try {
        urlPath = new URL(url).pathname;
      } catch {
        urlPath = url;
      }

      // Use content index URL parsing for reliable type+slug resolution
      let resolved = getCI(res).parseContentUrl(urlPath);

      // Fall back to home page for root/locale-only paths like /, /en, /es
      if (!resolved) {
        const LOCALE_ONLY = new Set(["/", "/en", "/es", "/en/", "/es/"]);
        const isLocaleOnly = LOCALE_ONLY.has(urlPath) || /^\/[a-z]{2}\/?$/.test(urlPath);
        if (isLocaleOnly) {
          const homePage = getHomePage();
          if (homePage?.type && homePage?.slug) {
            resolved = { contentType: homePage.type, slug: homePage.slug, locale: "en" };
          }
        }
      }

      if (resolved) {
        invalidateContentCaches(resolved.contentType);
        if (resolved.slug) {
          clearMarkdownCache(resolved.slug);
        }
      }

      res.json({ success: true, message: `Cache refreshed for ${urlPath}` });
    } catch (error) {
      log.error({ err: error }, "Error clearing page cache:");
      res.status(500).json({ error: "Failed to clear page cache" });
    }
  });

  // Get active redirects (for debug tools)
  app.get("/api/debug/redirects", async (req, res) => {
    const auth = await requireCapability(req, res, "read_redirects");
    if (!auth.authorized) return;
    const ci = getCI(res);
    const siteEntries = getFreshRedirectEntries(ci);
    const redirects = siteEntries.map((e) => ({
      from: e.from,
      to: e.to,
      type: e.type || "redirect",
      status: e.status || 301,
      source: e.source || ci.contentRoot,
      priority: e.priority,
    }));
    res.json({ count: redirects.length, redirects });
  });

  app.get("/api/debug/redirects/yml", async (req, res) => {
    const auth = await requireCapability(req, res, "read_redirects");
    if (!auth.authorized) return;
    try {
      const relativePath = `${getContentRootName(res)}/custom-redirects.yml`;
      const customFilePath = path.join(getContentRoot(res), "custom-redirects.yml");
      if (!fs.existsSync(customFilePath)) {
        res.json({ exists: false, path: relativePath, content: null });
        return;
      }
      const content = fs.readFileSync(customFilePath, "utf-8");
      res.json({ exists: true, path: relativePath, content });
    } catch (err) {
      log.error({ err }, "[Redirects] Failed to read custom-redirects.yml:");
      res.status(500).json({
        exists: false,
        path: `${getContentRootName(res)}/custom-redirects.yml`,
        content: null,
        error: err instanceof Error ? err.message : "Failed to read custom-redirects.yml",
      });
    }
  });

  app.put("/api/debug/redirects/yml", async (req, res) => {
    const auth = await requireCapability(req, res, "edit_redirects");
    if (!auth.authorized) return;
    try {
      const { content, author } = req.body as {
        content?: string;
        author?: string;
      };
      if (typeof content !== "string") {
        res.status(400).json({ error: "content is required" });
        return;
      }

      let parsed: unknown;
      try {
        parsed = safeYamlLoad(content);
      } catch (err) {
        res.status(400).json({
          error: `Invalid YAML: ${err instanceof Error ? err.message : String(err)}`,
        });
        return;
      }

      if (parsed == null || typeof parsed !== "object" || Array.isArray(parsed)) {
        res.status(400).json({ error: "custom-redirects.yml must be a YAML object with a redirects array" });
        return;
      }

      const root = parsed as Record<string, unknown>;
      if (!Array.isArray(root.redirects)) {
        res.status(400).json({ error: "custom-redirects.yml must have a redirects array" });
        return;
      }

      const seenFrom = new Set<string>();
      for (let i = 0; i < root.redirects.length; i++) {
        const entry = root.redirects[i];
        if (entry == null || typeof entry !== "object" || Array.isArray(entry)) {
          res.status(400).json({ error: `Redirect at index ${i} must be an object` });
          return;
        }
        const item = entry as Record<string, unknown>;
        if (typeof item.from !== "string" || !item.from.trim()) {
          res.status(400).json({ error: `Redirect at index ${i} requires a non-empty string "from"` });
          return;
        }
        if (typeof item.to !== "string" || !item.to.trim()) {
          res.status(400).json({ error: `Redirect at index ${i} requires a non-empty string "to"` });
          return;
        }
        if (item.status !== undefined && item.status !== 301 && item.status !== 302) {
          res.status(400).json({ error: `Redirect at index ${i}: status must be 301 or 302` });
          return;
        }
        if (
          item.priority !== undefined &&
          item.priority !== "before" &&
          item.priority !== "fallback"
        ) {
          res.status(400).json({
            error: `Redirect at index ${i}: priority must be "before" or "fallback"`,
          });
          return;
        }
        const normalizedFrom = item.from.toLowerCase();
        if (seenFrom.has(normalizedFrom)) {
          res.status(400).json({
            error: `Duplicate redirect "from" value: ${item.from}`,
          });
          return;
        }
        seenFrom.add(normalizedFrom);
      }

      const relativePath = `${getContentRootName(res)}/custom-redirects.yml`;
      const customFilePath = path.join(getContentRoot(res), "custom-redirects.yml");
      const authorName = author && typeof author === "string" ? author : undefined;

      fs.writeFileSync(customFilePath, content, "utf-8");
      markFileAsModified(customFilePath, authorName, undefined, getContentRoot(res));

      getCI(res).refreshAfterRedirectWrite(relativePath);
      clearRedirectCache();

      res.json({ success: true, path: relativePath });
    } catch (err) {
      log.error({ err }, "[Redirects] Failed to write custom-redirects.yml:");
      res.status(500).json({
        error: err instanceof Error ? err.message : "Failed to write custom-redirects.yml",
      });
    }
  });

  app.get("/api/locale-urls", (req, res) => {
    try {
      const url = req.query.url as string;
      if (!url) {
        res.status(400).json({ error: "Missing 'url' query parameter" });
        return;
      }

      const parsed = getCI(res).parseContentUrl(url);
      if (!parsed) {
        res
          .status(400)
          .json({ error: "Could not determine content type from URL" });
        return;
      }

      const urls = getCI(res).getAlternateUrls(parsed.slug, parsed.contentType);
      res.json({ urls, contentType: parsed.contentType, slug: parsed.slug });
    } catch (err) {
      log.error({ err: err }, "[API] Failed to resolve locale URLs:");
      res.status(500).json({ error: "Failed to resolve locale URLs" });
    }
  });

  app.get("/api/debug/redirects/locale-urls", async (req, res) => {
    const auth = await requireRedirectReadAccess(req, res);
    if (!auth.authorized) return;
    try {
      const url = req.query.url as string;
      if (!url) {
        res.status(400).json({ error: "Missing 'url' query parameter" });
        return;
      }

      const parsed = getCI(res).parseContentUrl(url);
      if (!parsed) {
        res
          .status(400)
          .json({ error: "Could not determine content type from URL" });
        return;
      }

      const urls = getCI(res).getAlternateUrls(parsed.slug, parsed.contentType);
      res.json({ urls, contentType: parsed.contentType, slug: parsed.slug });
    } catch (err) {
      log.error({ err: err }, "[Debug] Failed to resolve locale URLs:");
      res.status(500).json({ error: "Failed to resolve locale URLs" });
    }
  });

  // Add a new redirect (for debug tools)
  app.post("/api/debug/redirects", async (req, res) => {
    if (typeof req.body?.variant === "string" && req.body.variant.trim()) {
      await handleDraftRedirect(req, res, "add");
      return;
    }
    const auth = await requireRedirectWriteAccess(req, res);
    if (!auth.authorized) return;
    try {
      const scopeHosts = [req.get("host") ?? ""];
      try {
        if (process.env.SITE_URL) scopeHosts.push(new URL(process.env.SITE_URL).host);
      } catch {}
      const pageScope = authorizeLiveRedirectWrite({
        ci: getCI(res),
        action: "add",
        hasGlobal: auth.hasGlobal,
        canEditPage: auth.canEditPage,
        body: req.body ?? {},
        allowedHosts: scopeHosts,
      });
      if (!pageScope.ok) {
        const { ok: _ok, status, ...body } = pageScope;
        res.status(status).json(body);
        return;
      }
      const pageOnly = pageScope.mode === "page";

      const {
        from,
        to,
        allLanguages,
        status: redirectStatus,
        isCustomDestination,
        priority: redirectPriority,
        author,
      } = req.body;
      const authorName = author && typeof author === "string" ? author : undefined;
      const statusCode =
        redirectStatus && [301, 302].includes(redirectStatus)
          ? redirectStatus
          : 301;
      const priority = redirectPriority === "fallback" ? "fallback" : "before";

      if (!from || !to) {
        res
          .status(400)
          .json({ error: "Both 'from' and 'to' fields are required" });
        return;
      }

      let normalizedFrom = (from as string).startsWith("/")
        ? (from as string)
        : `/${from}`;
      normalizedFrom = normalizedFrom.toLowerCase();
      if (normalizedFrom.length > 1 && normalizedFrom.endsWith("/")) {
        normalizedFrom = normalizedFrom.slice(0, -1);
      }

      const destUrl = to as string;
      const localeHint =
        typeof req.body.locale === "string" && req.body.locale.trim() ? req.body.locale.trim().toLowerCase() : null;

      if (pageOnly && pageScope.normalizedFrom) {
        normalizedFrom = pageScope.normalizedFrom;
      } else if (req.body.simple === true) {
        if (isCustomDestination || req.body.before_from || req.body.removed_entry) {
          res.status(400).json({
            code: "simple_redirect_options",
            error: "Simple redirects only take from, to and allLanguages.",
          });
          return;
        }
        const ciSimple = getCI(res);
        const allowedHosts = [req.get("host") ?? ""];
        try {
          if (process.env.SITE_URL) allowedHosts.push(new URL(process.env.SITE_URL).host);
        } catch {}
        const parsedSimpleDest = ciSimple.parseContentUrl(destUrl);
        const check = checkSimpleRedirectFrom({
          from: from as string,
          destUrl,
          locale: parsedSimpleDest
            ? resolveDestinationLocale(ciSimple, parsedSimpleDest, destUrl, localeHint)
            : getDefaultLocale(),
          ci: ciSimple,
          allowedHosts,
        });
        if (!check.ok) {
          res.status(409).json({
            error: check.message,
            code: check.code,
            ...(check.conflict_source ? { conflict_source: check.conflict_source } : {}),
            ...(check.conflict_from ? { conflict_from: check.conflict_from } : {}),
            ...(check.conflict_to ? { conflict_to: check.conflict_to } : {}),
            redirects_page_url: redirectsPageUrl(check.normalizedFrom ?? String(from)),
          });
          return;
        }
        normalizedFrom = check.normalizedFrom;
      }

      const beforeFrom =
        typeof req.body.before_from === "string" && req.body.before_from.trim()
          ? (req.body.before_from as string).trim()
          : undefined;

      const ci = getCI(res);
      if (beforeFrom && !isCustomDestination) {
        const parsedDest = ci.parseContentUrl(destUrl);
        if (parsedDest && findEntryPresence(ci, parsedDest.contentType, parsedDest.slug)) {
          res.status(400).json({
            code: "before_from_page_yaml",
            error:
              "before_from is only valid for custom-redirects.yml. Page meta.redirects cannot be reordered with move/before_from.",
          });
          return;
        }
      }

      type WriteOutcome =
        | { ok: true; file: string; created: string[]; skippedLocales: string[] }
        | { ok: false; status: number; body: Record<string, unknown> };
      const writeOne = (fromPath: string, code: number, allLangs: boolean, before?: string): WriteOutcome => {
        const toCustom = (): WriteOutcome => {
          const written = appendCustomRedirect({
            contentRoot: getContentRoot(res),
            contentRootName: getContentRootName(res),
            from: fromPath,
            to: destUrl,
            statusCode: code,
            priority,
            authorName,
            beforeFrom: before,
          });
          return written.ok
            ? { ok: true, file: written.file, created: [], skippedLocales: [] }
            : { ok: false, status: written.status, body: { error: written.error, code: written.code } };
        };
        if (isCustomDestination) return toCustom();
        if (before) {
          return ci.isKnownUrl(destUrl)
            ? toCustom()
            : { ok: false, status: 404, body: { error: `No page found at ${destUrl}` } };
        }
        const onPage = writeRedirectOnDestinationPage({
          ci,
          destUrl,
          from: fromPath,
          statusCode: code,
          allLanguages: allLangs,
          locale: localeHint,
          onWrite: (abs) => markFileAsModified(abs, authorName, undefined, getContentRoot(res)),
        });
        if (onPage.kind === "error") {
          return { ok: false, status: onPage.status, body: { error: onPage.error, ...(onPage.code ? { code: onPage.code } : {}) } };
        }
        if (onPage.kind === "page") {
          return { ok: true, file: onPage.files[0], created: onPage.created, skippedLocales: onPage.skippedLocales };
        }
        if (pageOnly) {
          return { ok: false, status: 403, body: { code: "page_scope_refused", reason: "not_a_page", error: "The destination is not a page on this site." } };
        }
        // Not a page on this site (listing without an entry, other known URL): site-wide list.
        if (!ci.isKnownUrl(destUrl)) {
          return { ok: false, status: 404, body: { error: `No page found at ${destUrl}` } };
        }
        return toCustom();
      };

      const removed = parseRemovedEntry(req.body.removed_entry);
      const inbound = removed
        ? listInboundRedirects(ci, removed.contentType, removed.slug, removed.locale).filter(
            (r) => r.from.toLowerCase() !== normalizedFrom,
          )
        : [];

      const main = writeOne(normalizedFrom, statusCode, !!allLanguages, beforeFrom);
      if (!main.ok) {
        res.status(main.status).json(main.body);
        return;
      }

      const created = [...main.created];
      const moved: { from: string; source: string; file: string }[] = [];
      const notMoved: { from: string; source: string; error: string }[] = [];
      for (const r of inbound) {
        const out = writeOne(r.from.toLowerCase(), r.status, false);
        if (out.ok) {
          moved.push({ from: r.from, source: r.source, file: out.file });
          created.push(...out.created);
        } else {
          notMoved.push({ from: r.from, source: r.source, error: String(out.body.error ?? "write failed") });
        }
      }
      if (removed && moved.length > 0) {
        const changed = removeInboundRedirects(
          ci,
          removed.contentType,
          removed.slug,
          removed.locale,
          moved.map((m) => m.from),
        );
        for (const abs of changed) markFileAsModified(abs, authorName, undefined, getContentRoot(res));
      }

      if (created.length > 0 || moved.length > 0) ci.refresh();
      afterRedirectWrite(res, main.file);

      const warnings: Record<string, unknown>[] = [];
      if (main.skippedLocales.length > 0) {
        warnings.push({
          code: "redirect_languages_skipped",
          message: `Skipped ${main.skippedLocales.join(", ")}: the destination page does not exist in those languages.`,
          locales: main.skippedLocales,
        });
      }
      if (notMoved.length > 0) {
        warnings.push({
          code: "inbound_redirects_not_moved",
          message: `${notMoved.length} old address(es) stayed on the removed page; see not_moved.`,
        });
      }
      res.json({
        success: true,
        message: `Redirect added: ${normalizedFrom} -> ${destUrl}`,
        from: normalizedFrom,
        file: main.file,
        ...(created.length > 0 ? { created } : {}),
        ...(removed ? { moved_inbound: moved, ...(notMoved.length > 0 ? { not_moved: notMoved } : {}) } : {}),
        ...(warnings.length > 0 ? { warnings } : {}),
      });
    } catch (err) {
      log.error({ err: err }, "[Debug] Failed to add redirect:");
      res.status(500).json({ error: "Failed to add redirect" });
    }
  });

  // Delete a redirect (for debug tools)
  app.delete("/api/debug/redirects", async (req, res) => {
    if (typeof req.body?.variant === "string" && req.body.variant.trim()) {
      await handleDraftRedirect(req, res, "delete");
      return;
    }
    const auth = await requireRedirectWriteAccess(req, res);
    if (!auth.authorized) return;
    try {
      const { from, source, author } = req.body;
      const authorName = author && typeof author === "string" ? author : undefined;

      if (!from || !source) {
        res
          .status(400)
          .json({ error: "Both 'from' and 'source' fields are required" });
        return;
      }

      let normalizedFrom = (from as string).startsWith("/")
        ? (from as string)
        : `/${from}`;
      normalizedFrom = normalizedFrom.toLowerCase();
      if (normalizedFrom.length > 1 && normalizedFrom.endsWith("/")) {
        normalizedFrom = normalizedFrom.slice(0, -1);
      }

      // Accept cwd-relative site_* paths, display paths relative to content root,
      // or legacy roots (marketing-content/, 4geeks-com/, content/) remapped to
      // the active site folder — never nest marketing-content under site_*.
      const marketingDir = path.resolve(getContentRoot(res));
      const contentRootName = path.basename(marketingDir);
      const LEGACY_CONTENT_ROOTS = new Set([
        "marketing-content",
        "4geeks-com",
        "content",
      ]);
      let sourceFile = String(source).replace(/\\/g, "/");
      const firstSeg = sourceFile.split("/").filter(Boolean)[0] ?? "";
      if (
        firstSeg &&
        (LEGACY_CONTENT_ROOTS.has(firstSeg) ||
          (/^site_[^/]+$/.test(firstSeg) && firstSeg !== contentRootName))
      ) {
        const rest = sourceFile.split("/").filter(Boolean).slice(1).join("/");
        sourceFile = rest ? `${contentRootName}/${rest}` : contentRootName;
      }
      // Collapse site_*/marketing-content/... from a prior bad join
      {
        const parts = sourceFile.split("/").filter(Boolean);
        if (
          parts[0] === contentRootName &&
          parts[1] &&
          LEGACY_CONTENT_ROOTS.has(parts[1])
        ) {
          sourceFile = [contentRootName, ...parts.slice(2)].join("/");
        }
      }

      let resolvedSource = path.resolve(process.cwd(), sourceFile);
      if (
        !resolvedSource.startsWith(marketingDir + path.sep) &&
        resolvedSource !== marketingDir
      ) {
        // Only treat as site-relative when it does not already look like a
        // different top-level content root (handled above).
        const underRoot = path.resolve(marketingDir, sourceFile);
        if (
          underRoot.startsWith(marketingDir + path.sep) &&
          underRoot !== marketingDir
        ) {
          sourceFile = path
            .relative(process.cwd(), underRoot)
            .split(path.sep)
            .join("/");
          resolvedSource = underRoot;
        }
      }
      if (
        !resolvedSource.startsWith(marketingDir + path.sep) &&
        resolvedSource !== marketingDir
      ) {
        res.status(400).json({ error: "Invalid source file path" });
        return;
      }
      if (!sourceFile.endsWith(".yml") && !sourceFile.endsWith(".yaml")) {
        res.status(400).json({ error: "Invalid source file type" });
        return;
      }

      const pageScope = authorizeLiveRedirectWrite({
        ci: getCI(res),
        action: "delete",
        hasGlobal: auth.hasGlobal,
        canEditPage: auth.canEditPage,
        sourceRelToContentRoot: relToContentRoot(marketingDir, resolvedSource),
      });
      if (!pageScope.ok) {
        const { ok: _ok, status, ...body } = pageScope;
        res.status(status).json(body);
        return;
      }

      if (req.body?.confirmAdsImpact !== true) {
        const { adsForSitePath } = await import("../url-removal-check");
        const { adFacts, adsByPlatformLabel } = await import("@shared/url-removal");
        const ads = adsForSitePath(normalizedFrom, getCI(res));
        if (ads.live.length > 0) {
          res.status(409).json({
            error:
              `${ads.live.length} live ad(s) (${adsByPlatformLabel(ads.live)}) still use ${normalizedFrom}. ` +
              "Removing the redirect sends them to a missing page. Confirm to remove it anyway, or update the ads first.",
            code: "redirect_used_by_live_ads",
            from: normalizedFrom,
            ads: adFacts(ads.live),
            paused_ads: adFacts(ads.paused),
          });
          return;
        }
      }

      if (
        sourceFile === `${contentRootName}/custom-redirects.yml` ||
        sourceFile === "custom-redirects.yml"
      ) {
        const customFilePath = path.join(
          getContentRoot(res),
          "custom-redirects.yml",
        );

        if (!fs.existsSync(customFilePath)) {
          res.status(404).json({ error: "Custom redirects file not found" });
          return;
        }

        const raw = fs.readFileSync(customFilePath, "utf-8");
        const loaded = safeYamlLoad(raw) as {
          redirects?: Array<{ from: string; to: string; status?: number }>;
        } | null;

        if (!loaded || !Array.isArray(loaded.redirects)) {
          // Idempotent: no redirects list means the rule is already gone.
          afterRedirectWrite(res, sourceFile);
          res.json({
            success: true,
            alreadyAbsent: true,
            message: `Custom redirect "${normalizedFrom}" was already absent`,
          });
          return;
        }

        const originalLength = loaded.redirects.length;
        loaded.redirects = loaded.redirects.filter((r) => {
          let rFrom = r.from?.startsWith("/") ? r.from : `/${r.from}`;
          rFrom = rFrom.toLowerCase();
          if (rFrom.length > 1 && rFrom.endsWith("/"))
            rFrom = rFrom.slice(0, -1);
          return rFrom !== normalizedFrom;
        });

        if (loaded.redirects.length === originalLength) {
          afterRedirectWrite(res, sourceFile);
          res.json({
            success: true,
            alreadyAbsent: true,
            message: `Custom redirect "${normalizedFrom}" was already absent`,
          });
          return;
        }

        const yamlContent = safeYamlDump(loaded, {
          lineWidth: -1,
          noRefs: true,
        });
        fs.writeFileSync(customFilePath, yamlContent, "utf-8");
        markFileAsModified(customFilePath, authorName, undefined, getContentRoot(res));

        afterRedirectWrite(res, sourceFile);

        res.json({
          success: true,
          message: `Custom redirect "${normalizedFrom}" deleted`,
        });
        return;
      }

      const filePath = path.join(process.cwd(), sourceFile);

      if (!fs.existsSync(filePath)) {
        res
          .status(404)
          .json({ error: `Source file "${sourceFile}" not found` });
        return;
      }

      const raw = fs.readFileSync(filePath, "utf-8");
      const parsed = (safeYamlLoad(raw) as Record<string, unknown>) || {};

      const meta = parsed.meta as Record<string, unknown> | undefined;
      if (!meta || !Array.isArray(meta.redirects)) {
        // Idempotent: empty/missing redirects means the rule is already gone.
        afterRedirectWrite(res, sourceFile);
        res.json({
          success: true,
          alreadyAbsent: true,
          message: `Redirect "${normalizedFrom}" was already absent from "${sourceFile}"`,
        });
        return;
      }

      const redirects = meta.redirects as unknown[];
      const originalLength = redirects.length;

      const getRedirectPath = (r: unknown): string => {
        if (typeof r === "string") {
          let p = r.startsWith("/") ? r : `/${r}`;
          p = p.toLowerCase();
          if (p.length > 1 && p.endsWith("/")) p = p.slice(0, -1);
          return p;
        }
        if (typeof r === "object" && r !== null && "path" in r) {
          let p = (r as { path: string }).path;
          p = p.startsWith("/") ? p : `/${p}`;
          p = p.toLowerCase();
          if (p.length > 1 && p.endsWith("/")) p = p.slice(0, -1);
          return p;
        }
        return "";
      };

      meta.redirects = redirects.filter(
        (r) => getRedirectPath(r) !== normalizedFrom,
      );

      if ((meta.redirects as unknown[]).length === originalLength) {
        afterRedirectWrite(res, sourceFile);
        res.json({
          success: true,
          alreadyAbsent: true,
          message: `Redirect "${normalizedFrom}" was already absent from "${sourceFile}"`,
        });
        return;
      }

      const yamlContent = safeYamlDump(parsed, { lineWidth: -1, noRefs: true });
      fs.writeFileSync(filePath, yamlContent, "utf-8");
      markFileAsModified(filePath, authorName, undefined, getContentRoot(res));

      afterRedirectWrite(res, sourceFile);

      res.json({
        success: true,
        message: `Redirect "${normalizedFrom}" deleted from "${sourceFile}"`,
      });
    } catch (err) {
      log.error({ err: err }, "[Debug] Failed to delete redirect:");
      res.status(500).json({ error: "Failed to delete redirect" });
    }
  });

  app.patch("/api/debug/redirects/reorder", async (req, res) => {
    const auth = await requireCapability(req, res, "edit_redirects");
    if (!auth.authorized) return;
    try {
      const { redirects, author } = req.body;
      const authorName = author && typeof author === "string" ? author : undefined;

      if (!Array.isArray(redirects)) {
        res.status(400).json({
          error: "'redirects' must be an array of {from, to, status?} entries",
        });
        return;
      }

      for (const entry of redirects) {
        if (!entry || typeof entry !== "object" || !entry.from || !entry.to) {
          res
            .status(400)
            .json({ error: "Each redirect must have 'from' and 'to' fields" });
          return;
        }
      }

      const customFilePath = path.join(
        getContentRoot(res),
        "custom-redirects.yml",
      );

      const newEntries = redirects.map(
        (r: {
          from: string;
          to: string;
          status?: number;
          priority?: string;
        }) => {
          const entry: {
            from: string;
            to: string;
            status?: number;
            priority?: string;
          } = { from: r.from, to: r.to };
          if (r.status && r.status !== 301) entry.status = r.status;
          if (r.priority === "fallback") entry.priority = "fallback";
          return entry;
        },
      );

      const yamlContent = safeYamlDump(
        { redirects: newEntries },
        { lineWidth: -1, noRefs: true },
      );
      fs.writeFileSync(customFilePath, yamlContent, "utf-8");
      markFileAsModified(customFilePath, authorName, undefined, getContentRoot(res));

      getCI(res).refreshAfterRedirectWrite(
        `${getContentRootName(res)}/custom-redirects.yml`,
      );
      clearRedirectCache();

      res.json({
        success: true,
        message: `Custom redirects reordered (${newEntries.length} entries)`,
      });
    } catch (err) {
      log.error({ err: err }, "[Debug] Failed to reorder redirects:");
      res.status(500).json({ error: "Failed to reorder redirects" });
    }
  });

  app.patch("/api/debug/redirects/move", async (req, res) => {
    const auth = await requireCapability(req, res, "edit_redirects");
    if (!auth.authorized) return;
    try {
      const { from, before_from: beforeFrom, author } = req.body;
      const authorName = author && typeof author === "string" ? author : undefined;

      if (!from || typeof from !== "string" || !beforeFrom || typeof beforeFrom !== "string") {
        res.status(400).json({
          error: "Both 'from' and 'before_from' are required to move a custom redirect",
        });
        return;
      }

      const moved = moveCustomRedirect({
        contentRoot: getContentRoot(res),
        contentRootName: getContentRootName(res),
        from,
        beforeFrom,
        authorName,
      });
      if (!moved.ok) {
        res.status(moved.status).json({ error: moved.error, code: moved.code });
        return;
      }

      afterRedirectWrite(res, moved.file);

      res.json({
        success: true,
        message: `Moved "${from}" immediately above "${beforeFrom}"`,
        file: moved.file,
        index: moved.index,
      });
    } catch (err) {
      log.error({ err: err }, "[Debug] Failed to move redirect:");
      res.status(500).json({ error: "Failed to move redirect" });
    }
  });

  app.get("/api/debug/redirects/test", async (req, res) => {
    const auth = await requireRedirectReadAccess(req, res);
    if (!auth.authorized) return;
    const url = req.query.url as string;
    if (!url) {
      res.status(400).json({ error: "Missing 'url' query parameter" });
      return;
    }
    const locale = (req.query.locale as string) || getDefaultLocale();
    const ci = getCI(res);
    const result = testRedirect(url, locale, ci);
    const { enrichRedirectDestinationExists, makeQuerySlugExists } = await import(
      "../runtime-issues-probe"
    );
    const enriched = await enrichRedirectDestinationExists(
      result,
      ci,
      makeQuerySlugExists({
        ci,
        db: getDB(res),
        contentRoot: getContentRoot(res),
      }),
    );
    const inspect = inspectRedirect(url, locale, ci, enriched);
    res.json({
      ...enriched,
      winner: inspect.winner,
      conflicts: inspect.conflicts,
      fixes: inspect.fixes,
      live_content: inspect.live_content,
    });
  });

  // Update a custom regex redirect's from/to (inline editor)
  app.patch("/api/debug/redirects", async (req, res) => {
    const auth = await requireCapability(req, res, "edit_redirects");
    if (!auth.authorized) return;
    try {
      const { from, newFrom, newTo, author } = req.body;
      const authorName = author && typeof author === "string" ? author : undefined;

      if (!from || typeof from !== "string") {
        res.status(400).json({ error: "'from' is required" });
        return;
      }

      const hasNewFrom = typeof newFrom === "string" && newFrom.trim().length > 0;
      const hasNewTo = typeof newTo === "string" && newTo.trim().length > 0;
      if (!hasNewFrom && !hasNewTo) {
        res.status(400).json({ error: "Provide 'newFrom' and/or 'newTo'" });
        return;
      }

      if (!isRegexPattern(from)) {
        res.status(400).json({
          error: "Inline edit is only supported for custom regex redirects",
        });
        return;
      }

      const customFilePath = path.join(
        getContentRoot(res),
        "custom-redirects.yml",
      );

      if (!fs.existsSync(customFilePath)) {
        res.status(404).json({ error: "custom-redirects.yml not found" });
        return;
      }

      const raw = fs.readFileSync(customFilePath, "utf-8");
      const parsed = yaml.load(raw) as { redirects?: any[] } | null;
      const entries = parsed?.redirects || [];

      const entry = entries.find((r: any) => r.from === from);
      if (!entry) {
        res
          .status(404)
          .json({ error: `Redirect "${from}" not found in custom-redirects.yml` });
        return;
      }

      if (hasNewFrom) {
        const trimmedFrom = (newFrom as string).trim();
        if (!isRegexPattern(trimmedFrom)) {
          res.status(400).json({
            error: "Updated 'from' must remain a regex pattern",
          });
          return;
        }
        try {
          new RegExp(`^${trimmedFrom}$`, "i");
        } catch {
          res.status(400).json({ error: "Updated 'from' is not a valid regular expression" });
          return;
        }
        if (
          trimmedFrom !== from &&
          entries.some((r: any) => r.from === trimmedFrom)
        ) {
          res.status(409).json({
            error: `Redirect "${trimmedFrom}" already exists in custom-redirects.yml`,
          });
          return;
        }
        entry.from = trimmedFrom;
      }

      if (hasNewTo) {
        entry.to = (newTo as string).trim();
      }

      const yamlContent = safeYamlDump(
        { redirects: entries },
        { lineWidth: -1, noRefs: true },
      );
      fs.writeFileSync(customFilePath, yamlContent, "utf-8");
      markFileAsModified(customFilePath, authorName, undefined, getContentRoot(res));

      // Keep live middleware + debug tester in sync with disk (cheap custom re-read)
      getCI(res).refreshAfterRedirectWrite(
        `${getContentRootName(res)}/custom-redirects.yml`,
      );
      clearRedirectCache();

      res.json({
        success: true,
        from: entry.from,
        to: entry.to,
        message: `Custom redirect updated: ${entry.from} -> ${entry.to}`,
        file: `${getContentRootName(res)}/custom-redirects.yml`,
      });
    } catch (err) {
      log.error({ err: err }, "[Debug] Failed to update redirect:");
      res.status(500).json({ error: "Failed to update redirect" });
    }
  });

  app.patch("/api/debug/redirects/priority", async (req, res) => {
    const auth = await requireCapability(req, res, "edit_redirects");
    if (!auth.authorized) return;
    try {
      const { from, priority, author } = req.body;
      const authorName = author && typeof author === "string" ? author : undefined;

      if (!from || typeof from !== "string") {
        res.status(400).json({ error: "'from' is required" });
        return;
      }

      if (priority !== "before" && priority !== "fallback") {
        res
          .status(400)
          .json({ error: "'priority' must be 'before' or 'fallback'" });
        return;
      }

      const customFilePath = path.join(
        getContentRoot(res),
        "custom-redirects.yml",
      );

      if (!fs.existsSync(customFilePath)) {
        res.status(404).json({ error: "custom-redirects.yml not found" });
        return;
      }

      const raw = fs.readFileSync(customFilePath, "utf-8");
      const parsed = yaml.load(raw) as { redirects?: any[] } | null;
      const entries = parsed?.redirects || [];

      const entry = entries.find((r: any) => r.from === from);
      if (!entry) {
        res
          .status(404)
          .json({ error: "Redirect not found in custom-redirects.yml" });
        return;
      }

      if (priority === "fallback") {
        entry.priority = "fallback";
      } else {
        delete entry.priority;
      }

      const yamlContent = safeYamlDump(
        { redirects: entries },
        { lineWidth: -1, noRefs: true },
      );
      fs.writeFileSync(customFilePath, yamlContent, "utf-8");
      markFileAsModified(customFilePath, authorName, undefined, getContentRoot(res));

      getCI(res).refreshAfterRedirectWrite(
        `${getContentRootName(res)}/custom-redirects.yml`,
      );
      clearRedirectCache();

      res.json({
        success: true,
        priority: priority === "fallback" ? "fallback" : "before",
      });
    } catch (err) {
      log.error({ err: err }, "[Debug] Failed to update redirect priority:");
      res.status(500).json({ error: "Failed to update redirect priority" });
    }
  });

  // Clear redirect cache (for debug tools) — cheap custom refresh, full index on Sidequest
  app.post("/api/debug/clear-redirect-cache", async (req, res) => {
    const auth = await requireCapability(req, res, "edit_redirects");
    if (!auth.authorized) return;
    try {
      const ci = getCI(res);
      ci.refreshCustomRedirects();
      ci.enqueueIndexRefresh();
    } catch (err) {
      log.warn({ err }, "[Debug] ContentIndex rescan failed during clear-redirect-cache");
    }
    clearRedirectCache();
    res.json({
      success: true,
      message:
        "Redirect cache cleared. A full content-index rebuild was queued and will apply in a few seconds. This request does not wait for it.",
    });
  });

  app.get("/api/admin/brand-settings", async (req, res) => {
    const auth = await requireCapability(req, res, "seo_settings");
    if (!auth.authorized) return;
    try {
      const schemaPath = path.join(getContentRoot(res), "schema-org.yml");
      let sameAs: string[] = [];
      if (fs.existsSync(schemaPath)) {
        try {
          const raw = fs.readFileSync(schemaPath, "utf-8");
          const parsed = yaml.load(raw) as Record<string, unknown>;
          const org = parsed?.organization as Record<string, unknown> | undefined;
          if (Array.isArray(org?.same_as)) sameAs = org.same_as as string[];
        } catch {}
      }

      const knownDomains = ["twitter.com/", "x.com/", "linkedin.com/", "facebook.com/", "youtube.com/", "instagram.com/", "github.com/"];
      const unknownSameAs = sameAs.filter(
        (u) => typeof u === "string" && !knownDomains.some((d) => u.includes(d))
      );

      const cr = getContentRoot(res);
      const brand = getVariableManager(cr).getBrandSettings();
      const mg = (res.locals.site as { mediaGallery?: typeof mediaGallery } | undefined)?.mediaGallery ?? mediaGallery;
      // Only return real URLs — bare registry IDs when lookup fails are not usable srcs
      // and blocked live-preview fallback to the light logo.
      const resolveLogoSrc = (idOrUrl: string): string => {
        const raw = idOrUrl.trim();
        if (!raw) return "";
        if (raw.startsWith("http://") || raw.startsWith("https://") || raw.startsWith("/") || raw.startsWith("data:")) {
          return raw;
        }
        return mg.getImage(raw)?.src ?? "";
      };
      const logoSrc = brand.logo ? resolveLogoSrc(brand.logo) : "";
      const logoDarkSrc = brand.logo_dark ? resolveLogoSrc(brand.logo_dark) : "";

      res.json({
        title: brand.title,
        logo: brand.logo,
        logo_dark: brand.logo_dark,
        logo_src: logoSrc,
        logo_dark_src: logoDarkSrc,
        default_social_image: getWebsiteDefaultSocialImage(cr) ?? "",
        twitter_handle: getOrganizationTwitterHandle(cr) ?? "",
        linkedin: getOrganizationSameAsUrl("linkedin", cr) ?? "",
        facebook: getOrganizationSameAsUrl("facebook", cr) ?? "",
        youtube: getOrganizationSameAsUrl("youtube", cr) ?? "",
        instagram: getOrganizationSameAsUrl("instagram", cr) ?? "",
        github: getOrganizationSameAsUrl("github", cr) ?? "",
        unknown_same_as: unknownSameAs,
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message || String(err) });
    }
  });

  app.put("/api/admin/brand-settings", async (req, res) => {
    const auth = await requireCapability(req, res, "seo_settings");
    if (!auth.authorized) return;
    try {
      const {
        default_social_image,
        twitter_handle,
        linkedin,
        facebook,
        youtube,
        instagram,
        github,
        title,
        logo,
        logo_dark,
      } = req.body;

      const cr = getContentRoot(res);
      const vm = getVariableManager(cr);
      const mg = (res.locals.site as { mediaGallery?: typeof mediaGallery } | undefined)?.mediaGallery ?? mediaGallery;

      if (title !== undefined) {
        if (typeof title !== "string") {
          res.status(400).json({ error: "title must be a string" });
          return;
        }
        const trimmedTitle = title.trim();
        vm.updateBrandSetting("title", trimmedTitle);
        if (trimmedTitle) updateOrganizationName(trimmedTitle);
      }

      if (logo !== undefined) {
        if (typeof logo !== "string") {
          res.status(400).json({ error: "logo must be a string" });
          return;
        }
        const trimmedLogo = logo.trim();
        vm.updateBrandSetting("logo", trimmedLogo);
        if (trimmedLogo) {
          const img = mg.getImage(trimmedLogo);
          const src = img?.src ?? (trimmedLogo.startsWith("http") || trimmedLogo.startsWith("/") ? trimmedLogo : "");
          if (src) updateOrganizationLogo(src);
        }
      }

      if (logo_dark !== undefined) {
        if (typeof logo_dark !== "string") {
          res.status(400).json({ error: "logo_dark must be a string" });
          return;
        }
        vm.updateBrandSetting("logo_dark", logo_dark.trim());
      }

      if (default_social_image !== undefined) {
        if (typeof default_social_image !== "string") {
          res.status(400).json({ error: "default_social_image must be a string" });
          return;
        }
        updateWebsiteDefaultSocialImage(default_social_image.trim());
      }

      if (twitter_handle !== undefined) {
        if (typeof twitter_handle !== "string") {
          res.status(400).json({ error: "twitter_handle must be a string" });
          return;
        }
        updateOrganizationTwitterHandle(twitter_handle.trim());
      }

      const SOCIAL_DOMAINS: Record<string, string> = {
        linkedin: "linkedin.com",
        facebook: "facebook.com",
        youtube: "youtube.com",
        instagram: "instagram.com",
        github: "github.com",
      };

      for (const [platform, value] of [
        ["linkedin", linkedin],
        ["facebook", facebook],
        ["youtube", youtube],
        ["instagram", instagram],
        ["github", github],
      ] as [string, unknown][]) {
        if (value !== undefined) {
          if (typeof value !== "string") {
            res.status(400).json({ error: `${platform} must be a string` });
            return;
          }
          const trimmed = value.trim();
          if (trimmed) {
            let parsed: URL;
            try {
              parsed = new URL(trimmed);
            } catch {
              res.status(400).json({ error: `${platform}: not a valid URL` });
              return;
            }
            if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
              res.status(400).json({ error: `${platform}: URL must start with https://` });
              return;
            }
            const expectedDomain = SOCIAL_DOMAINS[platform];
            if (expectedDomain && !parsed.hostname.endsWith(expectedDomain)) {
              res.status(400).json({ error: `${platform}: URL does not appear to belong to ${expectedDomain}` });
              return;
            }
          }
          updateOrganizationSameAsUrl(platform, trimmed);
        }
      }

      clearSsrSchemaCache();
      const brand = vm.getBrandSettings();
      const resolveLogoSrc = (idOrUrl: string): string => {
        const raw = idOrUrl.trim();
        if (!raw) return "";
        if (raw.startsWith("http://") || raw.startsWith("https://") || raw.startsWith("/") || raw.startsWith("data:")) {
          return raw;
        }
        return mg.getImage(raw)?.src ?? "";
      };
      const logoSrc = brand.logo ? resolveLogoSrc(brand.logo) : "";
      const logoDarkSrc = brand.logo_dark ? resolveLogoSrc(brand.logo_dark) : "";
      res.json({
        success: true,
        title: brand.title,
        logo: brand.logo,
        logo_dark: brand.logo_dark,
        logo_src: logoSrc,
        logo_dark_src: logoDarkSrc,
        default_social_image: getWebsiteDefaultSocialImage(cr) ?? "",
        twitter_handle: getOrganizationTwitterHandle(cr) ?? "",
        linkedin: getOrganizationSameAsUrl("linkedin", cr) ?? "",
        facebook: getOrganizationSameAsUrl("facebook", cr) ?? "",
        youtube: getOrganizationSameAsUrl("youtube", cr) ?? "",
        instagram: getOrganizationSameAsUrl("instagram", cr) ?? "",
        github: getOrganizationSameAsUrl("github", cr) ?? "",
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message || String(err) });
    }
  });

  app.get("/api/admin/schema-org", async (req, res) => {
    const auth = await requireCapability(req, res, "seo_settings");
    if (!auth.authorized) return;
    try {
      const cr = getContentRoot(res);
      res.json(getSchemaOrgEditorPayload(cr));
    } catch (err: any) {
      res.status(500).json({ error: err.message || String(err) });
    }
  });

  app.put("/api/admin/schema-org", async (req, res) => {
    const auth = await requireCapability(req, res, "seo_settings");
    if (!auth.authorized) return;
    try {
      const cr = getContentRoot(res);
      const { organization, website } = req.body ?? {};
      const updated = updateSchemaOrgEditorPayload({ organization, website }, cr);
      markFileAsModified("schema-org.yml", undefined, undefined, cr);
      clearSsrSchemaCache();
      scheduleHotHtmlRebuild("schema-org", { siteIds: [getContentRootName(res)] });
      getCI(res).startSlowScanAsync(0);
      res.json({ success: true, ...updated });
    } catch (err: any) {
      res.status(400).json({ error: err.message || String(err) });
    }
  });

  app.get("/api/admin/schema-org/yml", async (req, res) => {
    const auth = await requireCapability(req, res, "seo_settings");
    if (!auth.authorized) return;
    try {
      const cr = getContentRoot(res);
      const file = getSchemaOrgYaml(cr);
      const relativePath = path.relative(process.cwd(), file.path) || file.path;
      res.json({
        exists: file.exists,
        path: relativePath,
        content: file.content,
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message || String(err) });
    }
  });

  app.put("/api/admin/schema-org/yml", async (req, res) => {
    const auth = await requireCapability(req, res, "seo_settings");
    if (!auth.authorized) return;
    try {
      const cr = getContentRoot(res);
      const content = req.body?.content;
      if (typeof content !== "string") {
        res.status(400).json({ error: "content must be a string" });
        return;
      }
      const saved = putSchemaOrgYaml(content, cr);
      markFileAsModified("schema-org.yml", undefined, undefined, cr);
      clearSsrSchemaCache();
      scheduleHotHtmlRebuild("schema-org", { siteIds: [getContentRootName(res)] });
      getCI(res).startSlowScanAsync(0);
      const relativePath = path.relative(process.cwd(), saved.path) || saved.path;
      res.json({ success: true, path: relativePath, content: saved.content });
    } catch (err: any) {
      res.status(400).json({ error: err.message || String(err) });
    }
  });

  app.get("/api/admin/ai/tool-definitions", async (req, res) => {
    try {
      const auth = await requireAdminAuth(req, res);
      if (!auth.authorized) return;

      const { TOOL_DEFINITIONS } = await import("../ai/tools/index");
      const definitions = TOOL_DEFINITIONS.map(t => ({
        name: t.function.name,
        description: t.function.description,
        parameters: t.function.parameters,
      }));
      res.json({ tools: definitions });
    } catch (err) {
      log.error({ err: err }, "[AI Tool Definitions] Error:");
      res.status(500).json({ error: "Failed to load tool definitions" });
    }
  });

  app.get("/api/admin/ai/question-tags", async (req, res) => {
    try {
      const auth = await requireAdminAuth(req, res);
      if (!auth.authorized) return;

      const llmConfig = loadSiteLLMConfig(res);
      res.json({ question_tags: llmConfig.question_tags || [] });
    } catch (err) {
      log.error({ err: err }, "[AI Question Tags] Error:");
      res.status(500).json({ error: "Failed to load question tags" });
    }
  });

  // ============================================
  // Vector DB (embedded LanceDB) / semantic search status
  // ============================================

  api.get(app, "/api/admin/vector-db/status", { rate: "staffWrite" }, async (req, res) => {
    try {
      const auth = await requireAdminAuth(req, res);
      if (!auth.authorized) return;

      const { getStatus, siteCollectionName } = await import("../vector-search");
      const { getAllJobStates, displayIndexStatus } = await import("../db-job-state");
      const { countProposalsForSearch, proposalCollection } = await import("../content-proposals/service");
      const status = await getStatus();
      const rowsByCollection = new Map(status.collections.map((c) => [c.name, c.rows]));
      const contentRoot = getContentRoot(res);
      const jobStates = getAllJobStates(contentRoot);
      const dbm = getDB(res);
      const workerRunning = (await getEngineStatus()).status === "running";
      const inUse = new Set<string>();
      const knownSiteCollections = new Set<string>();

      const databases = dbm.list().map(({ name, config }) => {
        const vs = config.vector_search;
        const fields = Array.isArray(vs?.fields) ? vs.fields : [];
        const semanticEnabled = Boolean(vs?.enabled && fields.length > 0);
        const rawIndex = jobStates[name]?.index ?? { status: "idle" as const };
        const index = { ...rawIndex, status: displayIndexStatus(rawIndex, workerRunning) };
        const collection = siteCollectionName(contentRoot, name);
        knownSiteCollections.add(collection);
        const ready = rawIndex.ready === true && rawIndex.collection === collection;
        if (semanticEnabled) inUse.add(collection);
        return {
          name,
          label: config.name || name,
          semantic_enabled: semanticEnabled,
          fields,
          collection,
          ready,
          collection_rows: rowsByCollection.has(collection)
            ? (rowsByCollection.get(collection) as number)
            : null,
          index,
        };
      });
      // Tables of this site's databases that nothing searches (vector search turned off).
      const unusedCollections = status.collections
        .map((c) => c.name)
        .filter((n) => knownSiteCollections.has(n) && !inUse.has(n));

      const proposalSite = getContentRootName(res);
      const proposalTable = proposalCollection(proposalSite);
      let proposalCount: number | null = null;
      try {
        proposalCount = countProposalsForSearch(proposalSite);
      } catch (err) {
        log.warn({ err }, "[Vector DB Status GET] Could not count proposals");
      }

      res.json({
        worker_running: workerRunning,
        unused_collections: unusedCollections,
        available: status.available,
        storage_path: status.storage_path,
        embedding_model: status.embedding_model,
        vector_size: status.vector_size,
        distance: status.distance,
        error: status.error,
        error_reason: status.error_reason,
        embedder_loaded: status.embedder_loaded,
        collections: status.collections,
        databases,
        proposal_index: {
          collection: proposalTable,
          rows: rowsByCollection.has(proposalTable) ? (rowsByCollection.get(proposalTable) as number) : null,
          proposals: proposalCount,
        },
      });
    } catch (err) {
      log.error({ err }, "[Vector DB Status GET] Error:");
      res.status(500).json({ error: "Failed to load vector DB status" });
    }
  });

  api.post(app, "/api/admin/vector-db/test", { rate: "staffWrite" }, async (req, res) => {
    try {
      const auth = await requireAdminAuth(req, res);
      if (!auth.authorized) return;

      const { getStatus } = await import("../vector-search");
      const status = await getStatus();
      const payload = {
        ok: status.available,
        storage_path: status.storage_path,
        tables_count: status.collections.length,
        error: status.error || undefined,
        error_reason: status.error_reason || undefined,
      };
      if (!status.available) {
        return res.status(400).json(payload);
      }
      res.json(payload);
    } catch (err) {
      log.error({ err }, "[Vector DB Test POST] Error:");
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : "Failed to check the vector store",
      });
    }
  });

  api.post(app, "/api/admin/vector-db/rebuild/:name", { rate: "staffWrite" }, async (req, res) => {
    try {
      const auth = await requireAdminAuth(req, res);
      if (!auth.authorized) return;

      const name = req.params.name;
      const dbm = getDB(res);
      if (!dbm.exists(name)) {
        return res.status(404).json({ error: `Database "${name}" not found` });
      }
      const vs = dbm.get(name).vector_search;
      if (!vs?.enabled || !vs.fields?.length) {
        return res.status(400).json({ error: "Semantic search is not enabled for this database" });
      }
      const result = await dbm.queueVectorIndex(name, "rebuild", { rebuild: true });
      res.json({
        success: true,
        queued: result.queued || result.deduped === true,
        ...(result.deduped ? { already_queued: true } : {}),
      });
    } catch (err) {
      log.error({ err }, "[Vector DB Rebuild POST] Error:");
      res.status(500).json({ error: err instanceof Error ? err.message : "Failed to queue rebuild" });
    }
  });

  // ============================================
  // AI Admin Routes (users_manage capability required)
  // ============================================

  let openRouterModelsCache: {
    fetchedAt: number;
    models: Array<{
      id: string;
      name: string;
      context_length?: number;
      pricing?: { prompt?: string; completion?: string };
    }>;
  } | null = null;
  const OPENROUTER_MODELS_CACHE_MS = 10 * 60 * 1000;

  app.get("/api/admin/ai/settings", async (req, res) => {
    try {
      const auth = await requireAdminAuth(req, res);
      if (!auth.authorized) return;

      const llmConfig = loadSiteLLMConfig(res);
      const provider =
        typeof llmConfig.provider === "object" && llmConfig.provider !== null
          ? (llmConfig.provider as Record<string, string>)
          : {};
      const apiKeyEnv = provider.api_key_env || "OPENROUTER_API_KEY";
      const baseUrlEnv = provider.base_url_env || "OPENROUTER_BASE_URL";

      const { resolveLLMApiKey, resolveLLMBaseURL } = await import("../ai/LLMService");
      const modelObj =
        typeof llmConfig.model === "object" && llmConfig.model !== null
          ? (llmConfig.model as Record<string, string>)
          : null;
      const modelDefault = modelObj
        ? modelObj.default || ""
        : typeof llmConfig.model === "string"
          ? llmConfig.model
          : "";

      res.json({
        model_default: modelDefault,
        model_chat: modelObj?.chat || "",
        model_vision: modelObj?.vision || "",
        model_decision: modelObj?.decision || "",
        provider: {
          api_key_env: apiKeyEnv,
          base_url_env: baseUrlEnv,
          base_url: resolveLLMBaseURL(baseUrlEnv) || null,
          api_key_configured: Boolean(resolveLLMApiKey(apiKeyEnv)),
        },
      });
    } catch (err) {
      log.error({ err }, "[AI Settings GET] Error:");
      res.status(500).json({ error: "Failed to load AI settings" });
    }
  });

  app.patch("/api/admin/ai/settings", async (req, res) => {
    try {
      const auth = await requireAdminAuth(req, res);
      if (!auth.authorized) return;

      const {
        model_default: modelDefault,
        model_chat: modelChat,
        model_vision: modelVision,
        model_decision: modelDecision,
      } = req.body || {};

      if (modelDefault !== undefined && (typeof modelDefault !== "string" || !modelDefault.trim())) {
        return res.status(400).json({ error: "model_default cannot be empty" });
      }
      if (modelChat !== undefined && typeof modelChat !== "string") {
        return res.status(400).json({ error: "model_chat must be a string" });
      }
      if (modelVision !== undefined && typeof modelVision !== "string") {
        return res.status(400).json({ error: "model_vision must be a string" });
      }
      if (modelDecision !== undefined && typeof modelDecision !== "string") {
        return res.status(400).json({ error: "model_decision must be a string" });
      }
      if (
        modelDefault === undefined &&
        modelChat === undefined &&
        modelVision === undefined &&
        modelDecision === undefined
      ) {
        return res.status(400).json({
          error: "At least one of model_default, model_chat, model_vision, model_decision is required",
        });
      }

      const { isAllowedDecisionModel } = await import("../ai/LLMService");
      if (
        typeof modelDecision === "string" &&
        modelDecision.trim() &&
        !isAllowedDecisionModel(modelDecision.trim())
      ) {
        return res.status(400).json({
          error:
            "model_decision must be empty, ~typesafe/jev-latest, or typesafe/jev-1.13",
        });
      }

      const llmPath = path.join(getContentRoot(res), "llm.yml");
      const llmConfig = loadSiteLLMConfig(res);
      const mutableConfig: Record<string, unknown> = { ...llmConfig };
      const existing =
        typeof mutableConfig.model === "object" && mutableConfig.model !== null
          ? (mutableConfig.model as Record<string, string>)
          : { default: typeof mutableConfig.model === "string" ? mutableConfig.model : "" };
      const modelObj: Record<string, string> = { ...existing };
      if (typeof modelDefault === "string") modelObj.default = modelDefault.trim();
      if (typeof modelChat === "string") {
        const trimmed = modelChat.trim();
        if (trimmed) modelObj.chat = trimmed;
        else delete modelObj.chat;
      }
      if (typeof modelVision === "string") {
        const trimmed = modelVision.trim();
        if (trimmed) modelObj.vision = trimmed;
        else delete modelObj.vision;
      }
      if (typeof modelDecision === "string") {
        const trimmed = modelDecision.trim();
        if (trimmed) modelObj.decision = trimmed;
        else delete modelObj.decision;
      }
      mutableConfig.model = modelObj;

      fs.writeFileSync(llmPath, yaml.dump(mutableConfig, { lineWidth: -1 }), "utf-8");

      try {
        markFileAsModified(llmPath, undefined, undefined, getContentRoot(res));
      } catch (markErr) {
        log.warn({ err: markErr }, "[AI Settings PATCH] Could not mark llm.yml modified (non-fatal)");
      }

      try {
        const { reloadLLMConfig } = await import("../ai/LLMService");
        reloadLLMConfig();
      } catch (reloadErr) {
        log.warn({ err: reloadErr }, "[AI Settings PATCH] LLM reload failed (non-fatal)");
      }

      try {
        const { reloadDecisionClient } = await import("../ai/decisions");
        reloadDecisionClient();
      } catch (reloadErr) {
        log.warn({ err: reloadErr }, "[AI Settings PATCH] Decision client reload failed (non-fatal)");
      }

      try {
        const { getAgentService } = await import("../ai/AgentService");
        getAgentService().reload();
      } catch (reloadErr) {
        log.warn({ err: reloadErr }, "[AI Settings PATCH] Agent reload failed (non-fatal)");
      }

      res.json({
        success: true,
        model_default: modelObj.default || "",
        model_chat: modelObj.chat || "",
        model_vision: modelObj.vision || "",
        model_decision: modelObj.decision || "",
      });
    } catch (err) {
      log.error({ err }, "[AI Settings PATCH] Error:");
      res.status(500).json({ error: "Failed to update AI settings" });
    }
  });

  app.get("/api/admin/ai/openrouter/models", async (req, res) => {
    try {
      const auth = await requireAdminAuth(req, res);
      if (!auth.authorized) return;

      if (
        openRouterModelsCache &&
        Date.now() - openRouterModelsCache.fetchedAt < OPENROUTER_MODELS_CACHE_MS
      ) {
        return res.json({ models: openRouterModelsCache.models });
      }

      const llmConfig = loadSiteLLMConfig(res);
      const provider =
        typeof llmConfig.provider === "object" && llmConfig.provider !== null
          ? (llmConfig.provider as Record<string, string>)
          : {};
      const apiKeyEnv = provider.api_key_env || "OPENROUTER_API_KEY";
      const baseUrlEnv = provider.base_url_env || "OPENROUTER_BASE_URL";

      const { resolveLLMApiKey, resolveLLMBaseURL } = await import("../ai/LLMService");
      const apiKey = resolveLLMApiKey(apiKeyEnv);
      const baseURL = resolveLLMBaseURL(baseUrlEnv) || "https://openrouter.ai/api/v1";

      if (!apiKey) {
        return res.status(503).json({
          error: `API key not configured. Set ${apiKeyEnv} in environment.`,
          models: [],
        });
      }

      const modelsUrl = `${baseURL.replace(/\/$/, "")}/models`;
      const orRes = await fetch(modelsUrl, {
        headers: {
          Authorization: `Bearer ${apiKey}`,
          Accept: "application/json",
        },
      });

      if (!orRes.ok) {
        const body = await orRes.text().catch(() => "");
        log.error({ status: orRes.status, body: body.slice(0, 500) }, "[OpenRouter models] fetch failed");
        return res.status(502).json({ error: `OpenRouter models request failed (${orRes.status})`, models: [] });
      }

      const payload = (await orRes.json()) as {
        data?: Array<{
          id?: string;
          name?: string;
          context_length?: number;
          architecture?: { output_modalities?: string[] };
          pricing?: { prompt?: string; completion?: string };
        }>;
      };

      const models = (payload.data || [])
        .filter((m) => {
          if (!m.id) return false;
          const outputs = m.architecture?.output_modalities;
          if (!outputs || outputs.length === 0) return true;
          return outputs.includes("text");
        })
        .map((m) => ({
          id: m.id as string,
          name: m.name || (m.id as string),
          context_length: typeof m.context_length === "number" ? m.context_length : undefined,
          pricing:
            m.pricing && (m.pricing.prompt != null || m.pricing.completion != null)
              ? {
                  prompt: m.pricing.prompt,
                  completion: m.pricing.completion,
                }
              : undefined,
        }))
        .sort((a, b) => a.id.localeCompare(b.id));

      openRouterModelsCache = { fetchedAt: Date.now(), models };
      res.json({ models });
    } catch (err) {
      log.error({ err }, "[OpenRouter models] Error:");
      res.status(500).json({ error: "Failed to fetch OpenRouter models", models: [] });
    }
  });

  /** Live OpenRouter probe — lists models; does not persist settings or spend completion tokens. */
  api.post(app, "/api/admin/ai/openrouter/test", { rate: "staffWrite" }, async (req, res) => {
    try {
      const auth = await requireAdminAuth(req, res);
      if (!auth.authorized) return;

      const llmConfig = loadSiteLLMConfig(res);
      const provider =
        typeof llmConfig.provider === "object" && llmConfig.provider !== null
          ? (llmConfig.provider as Record<string, string>)
          : {};
      const apiKeyEnv = provider.api_key_env || "OPENROUTER_API_KEY";
      const baseUrlEnv = provider.base_url_env || "OPENROUTER_BASE_URL";

      const { resolveLLMApiKey, resolveLLMBaseURL } = await import("../ai/LLMService");
      const apiKey = resolveLLMApiKey(apiKeyEnv);
      const baseURL = resolveLLMBaseURL(baseUrlEnv) || "https://openrouter.ai/api/v1";

      if (!apiKey) {
        return res.status(400).json({
          ok: false,
          error: `API key not configured. Set ${apiKeyEnv} in environment.`,
          api_key_env: apiKeyEnv,
          base_url: baseURL,
        });
      }

      const modelsUrl = `${baseURL.replace(/\/$/, "")}/models`;
      const orRes = await fetch(modelsUrl, {
        headers: {
          Authorization: `Bearer ${apiKey}`,
          Accept: "application/json",
        },
      });

      if (!orRes.ok) {
        const body = await orRes.text().catch(() => "");
        log.error({ status: orRes.status, body: body.slice(0, 500) }, "[OpenRouter test] fetch failed");
        return res.status(400).json({
          ok: false,
          error: `OpenRouter request failed (${orRes.status})`,
          base_url: baseURL,
        });
      }

      const payload = (await orRes.json()) as { data?: unknown[] };
      const modelsCount = Array.isArray(payload.data) ? payload.data.length : 0;

      // Refresh models cache from a successful probe so the pickers stay current.
      openRouterModelsCache = null;

      const contentRoot = getContentRoot(res);
      const modelObj =
        typeof llmConfig.model === "object" && llmConfig.model !== null
          ? (llmConfig.model as Record<string, string>)
          : null;
      const { probeDecisionModel } = await import("../ai/decisions");
      const decisionProbe = await probeDecisionModel({
        apiKeyEnv,
        baseUrlEnv,
        contentRoot,
        model: modelObj?.decision?.trim() || undefined,
      });
      const { recordDecisionOutcome } = await import("../ai/decisions/health");
      recordDecisionOutcome(
        getContentRootName(res),
        decisionProbe.ok
          ? { status: "ok", model: decisionProbe.model }
          : { status: "unavailable", reason: "error", message: decisionProbe.error },
      );

      if (!decisionProbe.ok) {
        return res.status(400).json({
          ok: false,
          error: `OpenRouter models OK (${modelsCount} listed), but decision model failed: ${decisionProbe.error}`,
          models_count: modelsCount,
          base_url: baseURL,
          api_key_env: apiKeyEnv,
          decision_model: decisionProbe.model,
          decision_ok: false,
        });
      }

      res.json({
        ok: true,
        models_count: modelsCount,
        base_url: baseURL,
        api_key_env: apiKeyEnv,
        decision_ok: true,
        decision_model: decisionProbe.model,
      });
    } catch (err) {
      log.error({ err }, "[OpenRouter test] Error:");
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : "Failed to test OpenRouter connection",
      });
    }
  });

  app.get("/api/admin/ai/llm-yml", async (req, res) => {
    try {
      const auth = await requireAdminAuth(req, res);
      if (!auth.authorized) return;

      const contentRoot = getContentRoot(res);
      const contentFolder = getContentRootName(res);
      const llmPath = path.join(contentRoot, "llm.yml");
      const relativePath = `${contentFolder}/llm.yml`;

      if (!fs.existsSync(llmPath)) {
        return res.json({ exists: false, path: relativePath, content: "", error: "llm.yml not found" });
      }

      res.json({
        exists: true,
        path: relativePath,
        content: fs.readFileSync(llmPath, "utf-8"),
      });
    } catch (err) {
      log.error({ err }, "[AI llm.yml GET] Error:");
      res.status(500).json({ error: "Failed to read llm.yml" });
    }
  });

  app.put("/api/admin/ai/llm-yml", async (req, res) => {
    try {
      const auth = await requireAdminAuth(req, res);
      if (!auth.authorized) return;

      const { content, author: requestAuthor } = req.body || {};
      if (typeof content !== "string") {
        return res.status(400).json({ error: "content is required" });
      }

      let parsed: unknown;
      try {
        parsed = safeYamlLoad(content);
      } catch (parseErr) {
        return res.status(400).json({
          error: parseErr instanceof Error ? parseErr.message : "Invalid YAML",
        });
      }
      if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
        return res.status(400).json({ error: "llm.yml must be a YAML object" });
      }

      const contentRoot = getContentRoot(res);
      const contentFolder = getContentRootName(res);
      const llmPath = path.join(contentRoot, "llm.yml");
      fs.writeFileSync(llmPath, content, "utf-8");

      const authorName =
        typeof requestAuthor === "string" && requestAuthor.trim() ? requestAuthor.trim() : undefined;
      try {
        markFileAsModified(llmPath, authorName, undefined, contentRoot);
      } catch (markErr) {
        log.warn({ err: markErr }, "[AI llm.yml PUT] Could not mark llm.yml modified (non-fatal)");
      }

      try {
        const { reloadLLMConfig } = await import("../ai/LLMService");
        reloadLLMConfig();
      } catch (reloadErr) {
        log.warn({ err: reloadErr }, "[AI llm.yml PUT] LLM reload failed (non-fatal)");
      }

      try {
        const { reloadDecisionClient } = await import("../ai/decisions");
        reloadDecisionClient();
      } catch (reloadErr) {
        log.warn({ err: reloadErr }, "[AI llm.yml PUT] Decision client reload failed (non-fatal)");
      }

      try {
        const { getAgentService } = await import("../ai/AgentService");
        getAgentService().reload();
      } catch (reloadErr) {
        log.warn({ err: reloadErr }, "[AI llm.yml PUT] Agent reload failed (non-fatal)");
      }

      res.json({ success: true, path: `${contentFolder}/llm.yml` });
    } catch (err) {
      log.error({ err }, "[AI llm.yml PUT] Error:");
      res.status(500).json({ error: err instanceof Error ? err.message : "Failed to save llm.yml" });
    }
  });

  api.get(app, "/api/admin/ai/chat-setup", { rate: "staffWrite" }, async (req, res) => {
    try {
      const auth = await requireAdminAuth(req, res);
      if (!auth.authorized) return;

      const conversationStore = await getConversationStore(res);
      const knowledge = await conversationStore.getAllKnowledge();
      const llmConfig = loadSiteLLMConfig(res);

      const provider =
        typeof llmConfig.provider === "object" && llmConfig.provider !== null
          ? (llmConfig.provider as Record<string, string>)
          : {};
      const apiKeyEnv = provider.api_key_env || "OPENROUTER_API_KEY";
      const { resolveApiKeyConfigured, buildChatSetupStatus } = await import("../ai/chat-setup-status");

      const modelObj =
        typeof llmConfig.model === "object" && llmConfig.model !== null
          ? (llmConfig.model as Record<string, string>)
          : null;
      const modelDefault = modelObj
        ? modelObj.default || ""
        : typeof llmConfig.model === "string"
          ? llmConfig.model
          : "";
      const modelChat = modelObj?.chat || "";

      const chatBubble =
        typeof llmConfig.chat_bubble === "object" && llmConfig.chat_bubble !== null
          ? (llmConfig.chat_bubble as Record<string, unknown>)
          : {};
      const agentName =
        typeof chatBubble.agent_name === "string" ? chatBubble.agent_name : "";

      const customKnowledge = knowledge.custom_knowledge;
      const customKnowledgeCount = Array.isArray(customKnowledge) ? customKnowledge.length : 0;

      const status = buildChatSetupStatus({
        apiKeyEnv,
        apiKeyConfigured: resolveApiKeyConfigured(apiKeyEnv),
        modelDefault,
        modelChat,
        agentName,
        promptRole:
          (typeof knowledge.prompt_role === "string" ? knowledge.prompt_role : "") ||
          (typeof llmConfig.prompt_role === "string" ? llmConfig.prompt_role : ""),
        promptPersonality:
          (typeof knowledge.prompt_personality === "string" ? knowledge.prompt_personality : "") ||
          (typeof llmConfig.prompt_personality === "string" ? llmConfig.prompt_personality : ""),
        promptInstructions:
          (typeof knowledge.prompt_instructions === "string" ? knowledge.prompt_instructions : "") ||
          (typeof llmConfig.prompt_instructions === "string" ? llmConfig.prompt_instructions : ""),
        systemPrompt:
          typeof knowledge.system_prompt === "string" ? knowledge.system_prompt : null,
        customKnowledgeCount,
      });

      res.json(status);
    } catch (err) {
      log.error({ err }, "[AI chat-setup GET] Error:");
      res.status(500).json({ error: "Failed to load chat setup status" });
    }
  });

  app.get("/api/admin/ai/knowledge", async (req, res) => {
    try {
      const auth = await requireAdminAuth(req, res);
      if (!auth.authorized) return;

      const conversationStore = await getConversationStore(res);
      const knowledge = await conversationStore.getAllKnowledge();

      const llmConfig = loadSiteLLMConfig(res);

      const modelDefault = typeof llmConfig.model === "object" ? (llmConfig.model as Record<string, string>)?.default || "" : (llmConfig.model as string) || "";
      const modelChat = typeof llmConfig.model === "object" ? llmConfig.model?.chat || "" : "";

      res.json({
        system_prompt: knowledge.system_prompt || null,
        prompt_role: knowledge.prompt_role || llmConfig.prompt_role || "",
        prompt_personality: knowledge.prompt_personality || llmConfig.prompt_personality || "",
        prompt_instructions: knowledge.prompt_instructions || llmConfig.prompt_instructions || "",
        prompt_fallback: knowledge.prompt_fallback || llmConfig.prompt_fallback || "",
        custom_knowledge: knowledge.custom_knowledge || [],
        pinned_qa: knowledge.pinned_qa || [],
        agent_tools: llmConfig.agent_tools || [],
        chat_bubble: llmConfig.chat_bubble || {},
        question_tags: llmConfig.question_tags || [],
        empty_conversation_grace_minutes: llmConfig.empty_conversation_grace_minutes ?? 15,
        model_default: modelDefault,
        model_chat: modelChat,
      });
    } catch (err) {
      log.error({ err: err }, "[AI Knowledge GET] Error:");
      res.status(500).json({ error: "Failed to load knowledge" });
    }
  });

  app.post("/api/admin/ai/knowledge", async (req, res) => {
    try {
      const auth = await requireAdminAuth(req, res);
      if (!auth.authorized) return;

      const conversationStore = await getConversationStore(res);
      const { key, value, updated_by } = req.body || {};

      if (!key || value === undefined) {
        return res.status(400).json({ error: "key and value are required" });
      }

      await conversationStore.setKnowledge(key, value, updated_by);
      res.json({ success: true });
    } catch (err) {
      log.error({ err: err }, "[AI Knowledge POST] Error:");
      res.status(500).json({ error: "Failed to save knowledge" });
    }
  });

  app.patch("/api/admin/ai/knowledge", async (req, res) => {
    try {
      const auth = await requireAdminAuth(req, res);
      if (!auth.authorized) return;

      const conversationStore = await getConversationStore(res);
      const updates = req.body || {};
      const llmConfigKeys = new Set([
        "updated_by",
        "agent_tools",
        "chat_bubble",
        "empty_conversation_grace_minutes",
        "model_default",
        "model_chat",
      ]);

      for (const [key, value] of Object.entries(updates)) {
        if (llmConfigKeys.has(key)) continue;
        await conversationStore.setKnowledge(key, value, updates.updated_by);
      }

      if (updates.empty_conversation_grace_minutes !== undefined) {
        const raw = Number(updates.empty_conversation_grace_minutes);
        if (!Number.isFinite(raw) || !Number.isInteger(raw) || raw < 1) {
          return res.status(400).json({ error: "empty_conversation_grace_minutes must be a positive integer" });
        }
        updates.empty_conversation_grace_minutes = raw;
      }

      const hasLlmUpdates = updates.agent_tools || updates.chat_bubble || updates.empty_conversation_grace_minutes !== undefined || updates.model_default !== undefined || updates.model_chat !== undefined;
      if (hasLlmUpdates) {
        const llmPath = path.join(getContentRoot(res), "llm.yml");
        const llmConfig = loadSiteLLMConfig(res);
        const mutableConfig: Record<string, unknown> = { ...llmConfig };
        if (updates.agent_tools) mutableConfig.agent_tools = updates.agent_tools;
        if (updates.chat_bubble) {
          const existingBubble =
            typeof mutableConfig.chat_bubble === "object" && mutableConfig.chat_bubble !== null
              ? (mutableConfig.chat_bubble as Record<string, unknown>)
              : {};
          mutableConfig.chat_bubble = { ...existingBubble, ...(updates.chat_bubble as Record<string, unknown>) };
        }
        if (updates.empty_conversation_grace_minutes !== undefined) mutableConfig.empty_conversation_grace_minutes = updates.empty_conversation_grace_minutes;
        if (updates.model_default !== undefined || updates.model_chat !== undefined) {
          const existing = typeof mutableConfig.model === "object" && mutableConfig.model !== null
            ? mutableConfig.model as Record<string, string>
            : { default: typeof mutableConfig.model === "string" ? mutableConfig.model : "" };
          const modelObj: Record<string, string> = { ...existing };
          if (updates.model_default !== undefined) modelObj.default = updates.model_default;
          if (updates.model_chat !== undefined) modelObj.chat = updates.model_chat;
          if (!modelObj.chat) delete modelObj.chat;
          mutableConfig.model = modelObj;
        }
        fs.writeFileSync(llmPath, yaml.dump(mutableConfig, { lineWidth: -1 }), "utf-8");

        try {
          const { markFileAsModified } = await import("../sync-state");
          markFileAsModified(llmPath, undefined, undefined, getContentRoot(res));
        } catch (markErr) {
          log.warn({ err: markErr }, "[AI Knowledge PATCH] Could not mark llm.yml modified (non-fatal)");
        }

        try {
          const { getAgentService } = await import("../ai/AgentService");
          getAgentService().reload();
        } catch (reloadErr) {
          log.warn({ err: reloadErr }, "[AI Knowledge PATCH] Agent reload failed (non-fatal)");
        }
      }

      res.json({ success: true });
    } catch (err) {
      log.error({ err: err }, "[AI Knowledge PATCH] Error:");
      res.status(500).json({ error: "Failed to update knowledge" });
    }
  });

  app.get("/api/admin/ai/conversations", async (req, res) => {
    try {
      const auth = await requireAdminAuth(req, res);
      if (!auth.authorized) return;

      const conversationStore = await getConversationStore(res);
      const filters = {
        page: Number(req.query.page) || 1,
        limit: Number(req.query.limit) || 20,
        dateFrom: req.query.dateFrom as string | undefined,
        dateTo: req.query.dateTo as string | undefined,
        pageUrl: req.query.pageUrl as string | undefined,
        featureTag: req.query.featureTag as string | undefined,
        questionTag: req.query.questionTag as string | undefined,
        rating: req.query.rating as string | undefined,
      };

      const result = await conversationStore.listConversations(filters);
      res.json(result);
    } catch (err) {
      log.error({ err: err }, "[AI Conversations GET] Error:");
      res.status(500).json({ error: "Failed to load conversations" });
    }
  });

  app.patch("/api/admin/ai/conversations/:id/messages/:msgId", async (req, res) => {
    try {
      const auth = await requireAdminAuth(req, res);
      if (!auth.authorized) return;

      let raterName = "admin";
      if (auth.token) {
        try {
          const meResponse = await fetch(
            `${BREATHECODE_HOST}/v1/auth/user/me`,
            { method: "GET", headers: { Authorization: `Token ${auth.token}` } }
          );
          if (meResponse.ok) {
            const meData = await meResponse.json() as Record<string, string>;
            raterName = meData.first_name || meData.email || "admin";
          }
        } catch {}
      }

      const conversationStore = await getConversationStore(res);
      const { rating, override_content } = req.body || {};

      let msg = null;
      if (rating) {
        msg = await conversationStore.rateMessage(req.params.msgId, rating, raterName);
      }
      if (override_content !== undefined) {
        msg = await conversationStore.overrideMessage(req.params.msgId, override_content, raterName);
      }

      if (!msg) {
        return res.status(404).json({ error: "Message not found" });
      }

      res.json(msg);
    } catch (err) {
      log.error({ err: err }, "[AI Message PATCH] Error:");
      res.status(500).json({ error: "Failed to update message" });
    }
  });

  app.post("/api/admin/ai/conversations/cluster", async (req, res) => {
    try {
      const auth = await requireAdminAuth(req, res);
      if (!auth.authorized) return;

      const { getAgentService } = await import("../ai/AgentService");
      const conversationStore = await getConversationStore(res);

      const recentMessages = await conversationStore.getRecentUserMessages(200);

      const llmConfig = loadSiteLLMConfig(res);
      const tags = llmConfig.question_tags || [];

      const agent = getAgentService();
      const clusters = await agent.clusterQuestions(recentMessages, tags);

      res.json({ clusters, total_questions: recentMessages.length });
    } catch (err) {
      log.error({ err: err }, "[AI Cluster] Error:");
      res.status(500).json({ error: "Failed to cluster questions" });
    }
  });

  app.post("/api/admin/ai/knowledge/preview", async (req, res) => {
    try {
      const auth = await requireAdminAuth(req, res);
      if (!auth.authorized) return;

      const { getAgentService } = await import("../ai/AgentService");
      const { contentCompiler } = await import("../ai/ContentCompiler");

      const { question, url, content_type, content_slug, locale } = req.body || {};

      if (!question) {
        return res.status(400).json({ error: "question is required" });
      }

      let derivedContentType = content_type || null;
      let derivedContentSlug = content_slug || null;
      let derivedLocale = locale || "en";

      if (url && !content_type && !content_slug) {
        const programEnMatch = (url as string).match(/\/en\/career-programs\/([^/?#]+)/);
        const programEsMatch = (url as string).match(/\/es\/programas-de-carrera\/([^/?#]+)/);
        const locationEnMatch = (url as string).match(/\/en\/location\/([^/?#]+)/);
        const locationEsMatch = (url as string).match(/\/es\/ubicacion\/([^/?#]+)/);
        const localeMatch = (url as string).match(/\/(en|es)\//);

        if (programEnMatch) { derivedContentType = "program"; derivedContentSlug = programEnMatch[1]; derivedLocale = "en"; }
        else if (programEsMatch) { derivedContentType = "program"; derivedContentSlug = programEsMatch[1]; derivedLocale = "es"; }
        else if (locationEnMatch) { derivedContentType = "location"; derivedContentSlug = locationEnMatch[1]; derivedLocale = "en"; }
        else if (locationEsMatch) { derivedContentType = "location"; derivedContentSlug = locationEsMatch[1]; derivedLocale = "es"; }
        else if (localeMatch) { derivedLocale = localeMatch[1]; }
      }

      const compiled = contentCompiler.compile(derivedContentType, derivedContentSlug, derivedLocale);

      const agent = getAgentService();
      const response = await agent.processMessage(
        "preview-" + Date.now(),
        question,
        derivedContentType,
        derivedContentSlug,
        derivedLocale
      );

      res.json({
        context: compiled,
        response: response.content,
        question_tag: response.questionTag,
      });
    } catch (err) {
      log.error({ err: err }, "[AI Preview] Error:");
      res.status(500).json({ error: "Failed to generate preview" });
    }
  });

  // ============================================================
  // Component Co-occurrence & Ordering Insights
  // ============================================================
  app.post("/api/private/component-insights/rebuild", async (req, res) => {
    const auth = await requireMutatingStaff(req, res);
    if (!auth.authorized) return;
    try {
      const data = await requestInsightsRebuild();
      res.json(data);
    } catch (err) {
      log.error({ err: err }, "[ComponentInsights] Rebuild failed:");
      res.status(500).json({ error: "Rebuild failed", details: err instanceof Error ? err.message : String(err) });
    }
  });

  app.get("/api/private/component-insights/status", async (req, res) => {
    const auth = await requireCapability(req, res, "metrics_view");
    if (!auth.authorized) return;
    try {
      res.json(getInsightsStatus());
    } catch (err) {
      res.status(500).json({ error: "Failed to read insights status", details: err instanceof Error ? err.message : String(err) });
    }
  });

  app.get("/api/private/component-insights/summary/:type", async (req, res) => {
    const auth = await requireCapability(req, res, "metrics_view");
    if (!auth.authorized) return;
    try {
      const summary = getUsageSummary(req.params.type);
      res.json(summary);
    } catch (err) {
      res.status(500).json({ error: "Failed to get usage summary", details: err instanceof Error ? err.message : String(err) });
    }
  });

  app.get("/api/private/component-insights", async (req, res) => {
    const auth = await requireCapability(req, res, "metrics_view");
    if (!auth.authorized) return;
    try {
      // Status getter kicks a lazy rebuild when cache is missing/outdated.
      const st = getInsightsStatus();
      const data = readInsightsFile();
      if (!data) {
        return res.status(404).json({
          error: "Insights not yet generated or cache format is outdated. Rebuild started.",
          rebuilding: true,
          status: st,
        });
      }
      res.json(data);
    } catch (err) {
      res.status(500).json({ error: "Failed to read insights", details: err instanceof Error ? err.message : String(err) });
    }
  });

  app.get("/api/private/component-insights/suggest", async (req, res) => {
    const auth = await requireCapability(req, res, "metrics_view");
    if (!auth.authorized) return;
    try {
      const after = typeof req.query.after === "string" ? req.query.after : "";
      const intent = typeof req.query.intent === "string" && req.query.intent !== "__global__" ? req.query.intent : undefined;
      const rankBy = req.query.rankBy === "pmi" ? "pmi" : "frequency";

      if (!after) {
        // No preceding section — derive starting suggestions from topSequences
        const data = readInsightsFile();
        if (!data) return res.json([]);

        const FALLBACK_MIN = 3;
        const cluster =
          intent && data.byIntent[intent] && data.byIntent[intent].pageCount >= FALLBACK_MIN
            ? data.byIntent[intent]
            : data.global;

        const startCountMap = new Map<string, number>();
        for (const seq of cluster.topSequences) {
          if (seq.sequence.length > 0) {
            const first = seq.sequence[0];
            startCountMap.set(first, (startCountMap.get(first) ?? 0) + seq.count);
          }
        }

        const total = Array.from(startCountMap.values()).reduce((s, v) => s + v, 0) || 1;
        const results = Array.from(startCountMap.entries())
          .sort((a, b) => b[1] - a[1])
          .slice(0, 8)
          .map(([type, count]) => ({
            from: "__start__",
            to: type,
            count,
            frequency: Math.round((count / total) * 1000) / 1000,
            pmi: 0,
            distance: 1,
          }));

        return res.json(results);
      }

      const suggestions = suggestNextComponent(after, intent, rankBy);
      res.json(suggestions);
    } catch (err) {
      res.status(500).json({ error: "Failed to get suggestions", details: err instanceof Error ? err.message : String(err) });
    }
  });

  app.get("/api/private/component-insights/component/:type", async (req, res) => {
    const auth = await requireCapability(req, res, "metrics_view");
    if (!auth.authorized) return;
    try {
      const componentType = req.params.type;
      const intent = typeof req.query.intent === "string" && req.query.intent ? req.query.intent : undefined;
      const contentType = typeof req.query.contentType === "string" && req.query.contentType ? req.query.contentType : undefined;

      if (!intent && !contentType) {
        const data = readInsightsFile() ?? runComponentInsightsScan();
        const configs = getAllConfigs();
        const availableContentTypes = Object.entries(configs)
          .filter(([, cfg]) => !(cfg as Record<string, unknown>).database)
          .map(([ct]) => ct);
        return res.status(400).json({
          error: "Either 'intent' or 'contentType' query param is required for scoped results.",
          availableIntents: data.meta.intents,
          availableContentTypes,
        });
      }

      const result = getComponentUsageData(componentType, { intent, contentType });
      const { buildVariantPairings, weighLayouts } = await import("../design/page-recipe");
      const insights = readInsightsFile();
      const layouts = insights
        ? weighLayouts(insights.pages, { ...(intent ? { intent } : {}), ...(contentType ? { contentType } : {}) })
        : [];
      const variantPairings = buildVariantPairings(layouts, 500).filter(
        (p) => p.from.startsWith(`${componentType}:`) || p.to.startsWith(`${componentType}:`),
      );
      res.json({
        ...result,
        suggest_next: suggestNextComponent(componentType, intent, "frequency")
          .slice(0, 5)
          .map((p) => ({ type: p.to, frequency: p.frequency, pmi: p.pmi })),
        variant_pairings: {
          after: variantPairings.filter((p) => p.from.startsWith(`${componentType}:`)).slice(0, 8),
          before: variantPairings.filter((p) => p.to.startsWith(`${componentType}:`)).slice(0, 8),
        },
      });
    } catch (err) {
      log.error({ err: err }, "[ComponentInsights] Component usage failed:");
      res.status(500).json({ error: "Failed to get component usage", details: err instanceof Error ? err.message : String(err) });
    }
  });

  // Layout approval ("Approve layout as design reference") — staff only, never agents.
  app.get("/api/private/component-insights/layout-approval", async (req, res) => {
    const contentType = typeof req.query.contentType === "string" ? req.query.contentType : "";
    const slug = typeof req.query.slug === "string" ? req.query.slug : "";
    if (!contentType || !slug) return res.status(400).json({ error: "contentType and slug are required" });
    const auth = await requireCapability(req, res, "content_view", contentType);
    if (!auth.authorized) return;
    try {
      const { getEntryLayoutApproval } = await import("../design/layout-approval-service");
      const result = getEntryLayoutApproval(contentType, slug);
      if (!result) return res.status(404).json({ error: "No live layout for this entry" });
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: "Failed to read layout approval", details: err instanceof Error ? err.message : String(err) });
    }
  });

  app.get("/api/private/component-insights/recipe", async (req, res) => {
    const auth = await requireCapability(req, res, "content_view");
    if (!auth.authorized) return;
    const str = (k: string) => (typeof req.query[k] === "string" && (req.query[k] as string).trim() ? (req.query[k] as string).trim() : undefined);
    try {
      const { getPageRecipe } = await import("../design/recipe-service");
      const contentType = str("contentType");
      const intent = str("intent");
      const stage = str("stage");
      const locale = str("locale");
      const slug = str("slug");
      res.json(
        getPageRecipe({
          ...(contentType ? { contentType } : {}),
          ...(intent ? { intent } : {}),
          ...(stage ? { stage } : {}),
          ...(locale ? { locale } : {}),
          ...(slug ? { slug } : {}),
        }),
      );
    } catch (err) {
      res.status(500).json({ error: "Failed to build recipe", details: err instanceof Error ? err.message : String(err) });
    }
  });

  app.get("/api/private/component-insights/rules", async (req, res) => {
    const auth = await requireCapability(req, res, "metrics_view");
    if (!auth.authorized) return;
    try {
      const { currentLearnedRules } = await import("../design/recipe-service");
      const { RULE_MIN_APPROVED_PAGES, RULE_MIN_AGREEMENT } = await import("../design/page-recipe");
      res.json({
        rules: currentLearnedRules(),
        thresholds: { approved_pages: RULE_MIN_APPROVED_PAGES, agreement: RULE_MIN_AGREEMENT },
      });
    } catch (err) {
      res.status(500).json({ error: "Failed to read rules", details: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post("/api/private/component-insights/rules/:id/pin", async (req, res) => {
    if (typeof req.headers["x-mcp-author"] === "string") {
      return res.status(403).json({ error: "Rule pins are a staff decision; agents cannot pin or disable rules." });
    }
    const auth = await requireMutatingStaff(req, res);
    if (!auth.authorized) return;
    const status = req.body?.status;
    if (status !== "pinned" && status !== "disabled" && status !== null) {
      return res.status(400).json({ error: "status must be 'pinned', 'disabled', or null (follow the data)" });
    }
    try {
      const { RULE_DEFS, writeDesignRulePin } = await import("../design/page-recipe");
      if (!RULE_DEFS.some((d) => d.id === req.params.id)) return res.status(404).json({ error: "Unknown rule" });
      const root = getDefaultContentRoot();
      const rootAbs = path.isAbsolute(root) ? root : path.join(process.cwd(), root);
      const author = auth.author || "staff";
      const file = writeDesignRulePin(
        rootAbs,
        req.params.id,
        status ? { status, by: author, ...(typeof req.body?.note === "string" ? { note: req.body.note.slice(0, 300) } : {}) } : null,
      );
      markFileAsModified(file, author, undefined, root);
      const { currentLearnedRules } = await import("../design/recipe-service");
      res.json({ rules: currentLearnedRules(), file: path.relative(process.cwd(), file) });
    } catch (err) {
      res.status(500).json({ error: "Failed to save pin", details: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post("/api/private/component-insights/layout-approval", async (req, res) => {
    if (typeof req.headers["x-mcp-author"] === "string") {
      return res.status(403).json({ error: "Layout approvals are a staff decision; agents cannot approve layouts." });
    }
    const contentType = typeof req.body?.contentType === "string" ? req.body.contentType : "";
    const slug = typeof req.body?.slug === "string" ? req.body.slug : "";
    const status = req.body?.status;
    if (!contentType || !slug) return res.status(400).json({ error: "contentType and slug are required" });
    if (status !== "approved" && status !== "rejected" && status !== null) {
      return res.status(400).json({ error: "status must be 'approved', 'rejected', or null (clear)" });
    }
    const auth = await requireCapability(req, res, "content_edit_structure", contentType);
    if (!auth.authorized) return;
    try {
      const { setEntryLayoutApproval } = await import("../design/layout-approval-service");
      const out = setEntryLayoutApproval({ contentType, slug, status, by: auth.author || "staff" });
      if (!out.ok) return res.status(out.status).json({ error: out.error });
      res.json(out.result);
    } catch (err) {
      res.status(500).json({ error: "Failed to save layout approval", details: err instanceof Error ? err.message : String(err) });
    }
  });

  app.use(async (req, res, next) => {
    const url = req.originalUrl || req.url;
    if (
      url.startsWith("/api/") ||
      url.startsWith("/attached_assets/") ||
      (() => { try { const { getSiteContextMap } = require("../site-manager") as typeof import("../site-manager"); return [...getSiteContextMap().values()].some(s => url.startsWith(`/${s.contentRootName}/`)); } catch { return url.startsWith(`/${getDefaultContentFolder()}/`); } })() ||
      /\.\w+$/.test(url)
    ) {
      return next();
    }

    const head = await publicPageHead(url, getCI(res), getDB(res), getContentRoot(res));
    const schemaHtml = head.schemaHtml;
    const contentRoot = getContentRoot(res);
    const { applyXRobotsTag } = await import("../settings");
    applyXRobotsTag(res, contentRoot, head.robotsDirective);

    if (schemaHtml) {
      req.ssrSchemaHtml = schemaHtml;
    }

    next();
  });


  // ─── Admin: Roles & Users API ─────────────────────────────────────────────
  async function requireAdminAuth(
    req: Request,
    res: Response
  ): Promise<{ authorized: boolean; token?: string }> {
    const result = await requireCapability(req, res, "users_manage");
    return { authorized: result.authorized, token: result.token ?? undefined };
  }

  // ─── Admin: Roles API ────────────────────────────────────────────────────────

  app.get("/api/admin/roles", async (req, res) => {
    const auth = await requireCapability(req, res, "users_manage");
    if (!auth.authorized) return;
    res.json({
      roles: userStore.getAllRoles(),
      builtInDescriptionOverrides: userStore.getBuiltInDescriptionOverrides(),
    });
  });

  app.patch("/api/admin/roles/:roleId/builtin-description", async (req, res) => {
    try {
      const auth = await requireCapability(req, res, "users_manage");
      if (!auth.authorized) return;
      const { roleId } = req.params;
      if (!userStore.isBuiltInRole(roleId)) {
        res.status(400).json({ error: `Role "${roleId}" is not a built-in role` });
        return;
      }

      const reset = req.body?.reset === true;
      if (reset) {
        const result = userStore.clearBuiltInRoleDescription(roleId);
        if (!result.ok) {
          res.status(400).json({ error: result.error });
          return;
        }
        const codeDef = userStore.getBuiltInRoleCodeDefinition(roleId);
        res.json({
          ok: true,
          description: codeDef?.description ?? "",
          builtInDescriptionOverrides: userStore.getBuiltInDescriptionOverrides(),
        });
        return;
      }

      const description = typeof req.body?.description === "string" ? req.body.description : "";
      const result = userStore.setBuiltInRoleDescription(roleId, description);
      if (!result.ok) {
        res.status(400).json({ error: result.error });
        return;
      }
      res.json({
        ok: true,
        description: description.trim(),
        builtInDescriptionOverrides: userStore.getBuiltInDescriptionOverrides(),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to update built-in role description";
      log.error({ err, method: req.method, url: req.originalUrl }, "Failed to update built-in role description");
      res.status(500).json({ error: message });
    }
  });

  function validateRoleCapabilities(
    capabilities: unknown,
    res: Response,
  ): { ok: boolean; error?: string; valid?: import("../user-store").CapabilityGrant[] } {
    if (!Array.isArray(capabilities)) {
      return { ok: false, error: "capabilities must be an array" };
    }
    const knownContentTypes = getCI(res).getContentTypes();
    const knownDatabases = getDB(res).list().map((d) => d.name);
    const valid: import("../user-store").CapabilityGrant[] = [];
    for (const cap of capabilities) {
      if (!cap || typeof cap.name !== "string") {
        return { ok: false, error: "Each capability must have a 'name' string field" };
      }
      if (!userStore.ALL_CAPABILITIES.includes(cap.name as import("../user-store").CapabilityName)) {
        return { ok: false, error: `Unknown capability: ${cap.name}` };
      }

      const scopeKind = userStore.getCapabilityScopeKind(cap.name);
      const ct = cap.contentTypes;
      const dbs = cap.databases;

      if (scopeKind === "databases") {
        if (ct !== undefined) {
          return {
            ok: false,
            error: `contentTypes is not allowed on database-scoped capability '${cap.name}' (use databases)`,
          };
        }
        if (dbs !== undefined && dbs !== "*") {
          if (!Array.isArray(dbs)) {
            return { ok: false, error: `databases for '${cap.name}' must be "*" or an array of database slugs` };
          }
          if (knownDatabases.length > 0) {
            const unknownDbs = dbs.filter(
              (t: unknown) => typeof t === "string" && !knownDatabases.includes(t),
            );
            if (unknownDbs.length > 0) {
              return { ok: false, error: `Unknown database(s) in '${cap.name}': ${unknownDbs.join(", ")}` };
            }
          }
        }
        valid.push({
          name: cap.name as import("../user-store").CapabilityName,
          databases: dbs ?? undefined,
        });
        continue;
      }

      if (dbs !== undefined) {
        return {
          ok: false,
          error: `databases is not allowed on capability '${cap.name}' (scopeKind: ${scopeKind})`,
        };
      }

      // Validate contentTypes if provided (must be "*", undefined, or an array of known content type IDs)
      if (ct !== undefined && ct !== "*") {
        if (!Array.isArray(ct)) {
          return { ok: false, error: `contentTypes for '${cap.name}' must be "*" or an array of content type IDs` };
        }
        if (knownContentTypes.length > 0) {
          const unknownTypes = ct.filter((t: unknown) => typeof t === "string" && !knownContentTypes.includes(t));
          if (unknownTypes.length > 0) {
            return { ok: false, error: `Unknown content type(s) in '${cap.name}': ${unknownTypes.join(", ")}` };
          }
        }
      }
      valid.push({ name: cap.name as import("../user-store").CapabilityName, contentTypes: ct ?? undefined });
    }
    return { ok: true, valid };
  }

  app.post("/api/admin/roles", async (req, res) => {
    try {
      const auth = await requireCapability(req, res, "users_manage");
      if (!auth.authorized) return;
      const { id, label, description, capabilities, agentic } = req.body;
      if (!id || !label || !Array.isArray(capabilities)) {
        res.status(400).json({ error: "Missing required fields: id, label, capabilities" });
        return;
      }
      if (!/^[a-z][a-z0-9_-]*$/.test(id)) {
        res.status(400).json({ error: "Role id must be lowercase letters, numbers, hyphens, or underscores" });
        return;
      }
      if (userStore.getRole(id)) {
        res.status(400).json({ error: `Role id "${id}" is already taken` });
        return;
      }
      const desc = typeof description === "string" ? description.trim() : "";
      if (!desc) {
        res.status(400).json({
          error:
            "Description for AI agents is required. Agents use it to choose which MCP connector (/mcp/role/…) to use and what they should do.",
        });
        return;
      }
      const capCheck = validateRoleCapabilities(capabilities, res);
      if (!capCheck.ok) {
        res.status(400).json({ error: capCheck.error });
        return;
      }
      userStore.setRole(id, {
        label,
        description: desc,
        capabilities: capCheck.valid!,
        ...(agentic === true ? { agentic: true } : {}),
      });
      res.json({ ok: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to create role";
      log.error({ err, method: req.method, url: req.originalUrl }, "Failed to create role");
      res.status(500).json({ error: message });
    }
  });

  app.put("/api/admin/roles/:roleId", async (req, res) => {
    try {
      const auth = await requireCapability(req, res, "users_manage");
      if (!auth.authorized) return;
      const { roleId } = req.params;
      if (userStore.isBuiltInRole(roleId)) {
        res.status(400).json({
          error: `The built-in ${roleId} role is managed in code and cannot be updated from the admin UI.`,
        });
        return;
      }
      if (userStore.isAgenticSwarmRoleId(roleId)) {
        res.status(400).json({
          error: `The agentic swarm role ${roleId} is managed in code and cannot be updated from the admin UI.`,
        });
        return;
      }
      const { label, description, capabilities, agentic } = req.body;
      if (!label || !Array.isArray(capabilities)) {
        res.status(400).json({ error: "Missing required fields: label, capabilities" });
        return;
      }
      const desc = typeof description === "string" ? description.trim() : "";
      if (!desc) {
        res.status(400).json({
          error:
            "Description for AI agents is required. Agents use it to choose which MCP connector (/mcp/role/…) to use and what they should do.",
        });
        return;
      }
      const capCheck = validateRoleCapabilities(capabilities, res);
      if (!capCheck.ok) {
        res.status(400).json({ error: capCheck.error });
        return;
      }
      // create-or-update semantics: PUT creates if not exists, updates if exists
      const existing = userStore.getRole(roleId);
      const keepAgentic =
        agentic === true || (agentic !== false && existing?.agentic === true);
      userStore.setRole(roleId, {
        label,
        description: desc,
        capabilities: capCheck.valid!,
        ...(keepAgentic ? { agentic: true } : {}),
      });
      res.json({ ok: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to update role";
      log.error({ err, method: req.method, url: req.originalUrl }, "Failed to update role");
      res.status(500).json({ error: message });
    }
  });

  app.delete("/api/admin/roles/:roleId", async (req, res) => {
    const auth = await requireCapability(req, res, "users_manage");
    if (!auth.authorized) return;
    const result = userStore.deleteRole(req.params.roleId);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ ok: true });
  });

  // ─── Admin: Users API ────────────────────────────────────────────────────────

  app.get("/api/admin/users", async (req, res) => {
    const auth = await requireCapability(req, res, "users_manage");
    if (!auth.authorized) return;
    const { getDuplicatePreview } = await import("../staff-user-deletion");
    res.json(
      userStore.getActiveUsers().map((u) => {
        const duplicate = getDuplicatePreview(u.username);
        return duplicate ? { ...u, duplicate } : u;
      }),
    );
  });

  api.get(app, "/api/admin/users/deleted", { rate: "staffWrite" }, async (req, res) => {
    const auth = await requireCapability(req, res, "users_manage");
    if (!auth.authorized) return;
    res.json(userStore.getDeletedUsers());
  });

  api.post(app, "/api/admin/users/:username/restore", { rate: "staffWrite" }, async (req, res) => {
    const auth = await requireCapability(req, res, "users_manage");
    if (!auth.authorized) return;
    const { roles } = req.body ?? {};
    if (!Array.isArray(roles) || roles.length === 0 || roles.some((r) => typeof r !== "string")) {
      res.status(400).json({ error: "Pick at least one role" });
      return;
    }
    const result = userStore.restoreUser(req.params.username, roles);
    if (!result.ok) {
      res.status(result.error === "User not found" ? 404 : 400).json({ error: result.error });
      return;
    }
    res.json({ ok: true, user: result.user });
  });

  app.put("/api/admin/users/:username/roles", async (req, res) => {
    const auth = await requireCapability(req, res, "users_manage");
    if (!auth.authorized) return;
    const { username } = req.params;
    if (userStore.getUser(username)?.deletedAt) {
      res.status(409).json({ error: "This user is deleted. Restore them first." });
      return;
    }
    const { roles } = req.body;
    if (!Array.isArray(roles)) {
      res.status(400).json({ error: "roles must be an array of role ids" });
      return;
    }
    const allRoles = userStore.getAllRoles();
    const invalid = roles.filter((r: string) => !allRoles[r]);
    if (invalid.length > 0) {
      res.status(400).json({ error: `Unknown role(s): ${invalid.join(", ")}` });
      return;
    }
    userStore.assignRoles(username, roles);
    if (roles.length === 0) {
      const { revokeAllStaffSessions } = await import("../staff-session");
      await revokeAllStaffSessions(username);
    }
    res.json({ ok: true });
  });

  app.patch("/api/admin/users/:username", async (req, res) => {
    const auth = await requireCapability(req, res, "users_manage");
    if (!auth.authorized) return;
    const { username } = req.params;
    const { username: newUsername } = req.body;
    if (!newUsername || typeof newUsername !== "string" || !newUsername.trim()) {
      res.status(400).json({ error: "username is required" });
      return;
    }
    const trimmed = newUsername.trim();
    if (trimmed === username) {
      res.status(400).json({ error: "New username is the same as the current username" });
      return;
    }
    if (auth.username && auth.username === username) {
      res.status(403).json({ error: "You cannot rename your own account" });
      return;
    }
    const result = userStore.renameUser(username, trimmed);
    if (!result.ok) {
      res.status(409).json({ error: result.error });
      return;
    }
    const { rekeyStaffSessions } = await import("../staff-session");
    const { rekeyUserGitHubToken } = await import("../github-user-tokens");
    await rekeyStaffSessions(username, trimmed);
    await rekeyUserGitHubToken(username, trimmed);
    res.json({ ok: true });
  });

  /** MCP-only read/write access overlay (does not change CMS roles). */
  app.put("/api/admin/users/:username/mcp-access", async (req, res) => {
    const auth = await requireCapability(req, res, "users_manage");
    if (!auth.authorized) return;
    const { username } = req.params;
    if (userStore.getUser(username)?.deletedAt) {
      res.status(409).json({ error: "This user is deleted. Restore them first." });
      return;
    }
    const { mcpReadEnabled, mcpWriteEnabled } = req.body ?? {};
    if (mcpReadEnabled !== undefined && typeof mcpReadEnabled !== "boolean") {
      res.status(400).json({ error: "mcpReadEnabled must be a boolean" });
      return;
    }
    if (mcpWriteEnabled !== undefined && typeof mcpWriteEnabled !== "boolean") {
      res.status(400).json({ error: "mcpWriteEnabled must be a boolean" });
      return;
    }
    if (mcpReadEnabled === undefined && mcpWriteEnabled === undefined) {
      res.status(400).json({ error: "Provide mcpReadEnabled and/or mcpWriteEnabled" });
      return;
    }
    const result = userStore.setMcpAccess(username, { mcpReadEnabled, mcpWriteEnabled });
    if (!result.ok) {
      res.status(404).json({ error: result.error });
      return;
    }
    res.json({ ok: true, ...result.access });
  });

  app.delete("/api/admin/users/:username", async (req, res) => {
    const auth = await requireCapability(req, res, "users_manage");
    if (!auth.authorized) return;
    const { deleteStaffUser } = await import("../staff-user-deletion");
    const result = await deleteStaffUser({
      username: req.params.username,
      actorUsername: auth.username,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json(result);
  });

  app.get("/api/admin/pending-users", async (req, res) => {
    const auth = await requireCapability(req, res, "users_manage");
    if (!auth.authorized) return;
    res.json(userStore.getPendingUsers());
  });

  app.post("/api/admin/pending-users", async (req, res) => {
    const auth = await requireCapability(req, res, "users_manage");
    if (!auth.authorized) return;
    const { email, role } = req.body;
    if (!email || !role) {
      res.status(400).json({ error: "email and role are required" });
      return;
    }
    const result = userStore.addPendingUser(email, role);
    if (!result.ok) {
      if (result.code === "user_exists") {
        res.status(409).json({
          code: result.code,
          error: result.error,
          username: result.user.username,
          displayName: userStore.formatStaffDisplayName(result.user),
        });
        return;
      }
      if (result.code === "user_previously_deleted") {
        const u = result.user;
        res.status(409).json({
          code: result.code,
          error: result.error,
          user: {
            username: u.username,
            staffId: u.id,
            email: u.email,
            firstName: u.firstName,
            lastName: u.lastName,
            deletedAt: u.deletedAt,
            deletedBy: u.deletedBy,
          },
        });
        return;
      }
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ ok: true });
  });

  app.delete("/api/admin/pending-users/:email", async (req, res) => {
    const auth = await requireCapability(req, res, "users_manage");
    if (!auth.authorized) return;
    const email = decodeURIComponent(req.params.email);
    const result = userStore.removePendingUser(email);
    if (!result.ok) {
      res.status(404).json({ error: result.error });
      return;
    }
    res.json({ ok: true });
  });

  app.post("/api/admin/pending-users/:email/assign", async (req, res) => {
    const auth = await requireCapability(req, res, "users_manage");
    if (!auth.authorized) return;
    const email = decodeURIComponent(req.params.email);
    const { username } = req.body;
    if (!username) {
      res.status(400).json({ error: "username is required" });
      return;
    }
    const result = userStore.assignPendingToUser(email, username);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ ok: true });
  });

  app.get("/api/mcp/tools", async (_req, res) => {
    // Always 200 so the admin UI can show readiness alerts even when MCP is down.
    const siteUrl = (process.env.SITE_URL || "").replace(/\/$/, "") || null;
    const mcpServerSecretConfigured = !!(
      process.env.MCP_SERVER_SECRET ||
      process.env.MCP_API_KEY
    );
    const readiness = {
      siteUrlConfigured: !!siteUrl,
      mcpServerSecretConfigured,
      mcpReachable: false,
    };

    /** Role → tools/list visibility (same map as production MCP catalog filter). */
    const roles = Object.entries(userStore.getAllRoles())
      .map(([id, role]) => ({
        id,
        label: role.label,
        description: role.description ?? "",
        allowedTools: allowedToolNames(role.capabilities ?? []),
        agentic: role.agentic === true,
      }))
      .sort((a, b) => a.label.localeCompare(b.label));

    try {
      const mcpPort = process.env.MCP_PORT || "3001";
      const response = await fetch(`http://localhost:${mcpPort}/tools`);
      if (!response.ok) {
        res.json({
          tools: [],
          roles,
          error: "MCP server unavailable",
          siteUrl,
          readiness: { ...readiness, mcpReachable: false },
        });
        return;
      }
      const data = await response.json();
      res.json({
        ...data,
        roles,
        siteUrl,
        readiness: { ...readiness, mcpReachable: true },
      });
    } catch {
      res.json({
        tools: [],
        roles,
        error: "MCP server unavailable",
        siteUrl,
        readiness: { ...readiness, mcpReachable: false },
      });
    }
  });

  // Error & Warning Log dashboard endpoint
  app.get("/api/admin/error-log", async (req, res) => {
    const auth = await requireCapability(req, res, "metrics_view");
    if (!auth.authorized) return;

    const levelParam = (req.query.level as string | undefined);
    const validLevel = levelParam === "error" || levelParam === "warn" ? levelParam : null;

    const cutoff = Date.now() - 48 * 60 * 60 * 1000;

    try {
      const levelFilter = validLevel ? " AND level = ?" : "";
      const args = validLevel ? [cutoff, validLevel] : [cutoff];

      const totals = sqlite.prepare(
        `SELECT
           SUM(CASE WHEN level = 'error' THEN 1 ELSE 0 END) AS totalErrors,
           SUM(CASE WHEN level = 'warn' THEN 1 ELSE 0 END) AS totalWarnings
         FROM error_log WHERE ts >= ?`
      ).get(cutoff) as { totalErrors: number; totalWarnings: number };

      // Newest first: the first row seen per fingerprint is the latest occurrence.
      const issueRows = sqlite.prepare(
        `SELECT id, level, module, message, err_name, ts
         FROM error_log
         WHERE ts >= ?${levelFilter}
         ORDER BY ts DESC, id DESC`
      ).all(...args) as Array<{
        id: number;
        level: string;
        module: string;
        message: string;
        err_name: string | null;
        ts: number;
      }>;

      type UniqueIssue = {
        fingerprint: string;
        module: string;
        level: "error" | "warn";
        message: string;
        err_name: string | null;
        count: number;
        lastTs: number;
        lastId: number;
        sampleTs: number[];
      };

      const ERROR_LOG_SAMPLE_TS_MAX = 3;
      const byFingerprint = new Map<string, UniqueIssue>();
      for (const row of issueRows) {
        const level: "error" | "warn" = row.level === "error" ? "error" : "warn";
        const fp = `${level}|${errorLogFingerprint(row.module, row.message)}`;
        const existing = byFingerprint.get(fp);
        if (existing) {
          existing.count += 1;
          if (existing.sampleTs.length < ERROR_LOG_SAMPLE_TS_MAX) {
            existing.sampleTs.push(row.ts);
          }
        } else {
          byFingerprint.set(fp, {
            fingerprint: fp,
            module: row.module,
            level,
            message: row.message,
            err_name: row.err_name,
            count: 1,
            lastTs: row.ts,
            lastId: row.id,
            sampleTs: [row.ts],
          });
        }
      }

      const uniqueIssues = Array.from(byFingerprint.values())
        .sort((a, b) => {
          if (a.level !== b.level) return a.level === "error" ? -1 : 1;
          if (b.count !== a.count) return b.count - a.count;
          return b.lastTs - a.lastTs;
        })
        .slice(0, 50);

      const topIssueRow = sqlite.prepare(
        `SELECT err_name, COUNT(*) AS cnt
         FROM error_log
         WHERE ts >= ? AND err_name IS NOT NULL${levelFilter}
         GROUP BY err_name
         ORDER BY cnt DESC
         LIMIT 1`
      ).get(...args) as { err_name: string; cnt: number } | undefined;

      const recent = sqlite.prepare(
        `SELECT id, ts, level, module, message, err_name
         FROM error_log
         WHERE ts >= ?${levelFilter}
         ORDER BY ts DESC
         LIMIT 100`
      ).all(...args) as Array<{
        id: number;
        ts: number;
        level: string;
        module: string;
        message: string;
        err_name: string | null;
      }>;

      res.json({
        totalErrors: totals?.totalErrors ?? 0,
        totalWarnings: totals?.totalWarnings ?? 0,
        uniqueIssues,
        topIssue: topIssueRow?.err_name ?? null,
        recent,
        ignored: listErrorLogIgnoreRules(),
      });
    } catch (err) {
      log.error({ err }, "Failed to query error_log:");
      res.status(500).json({ error: "Failed to query error log" });
    }
  });

  // Must be registered before /api/admin/error-log/:id or "export"/"ignore" are parsed as ids.
  api.post(app, "/api/admin/error-log/preview-ignore", { rate: "staffWrite" }, async (req, res) => {
    const auth = await requireCapability(req, res, "errors_manage");
    if (!auth.authorized) return;

    try {
      const rawRules = Array.isArray(req.body?.rules) ? req.body.rules : [req.body?.rule ?? req.body];
      const rules: ErrorLogIgnoreRuleInput[] = [];
      for (const raw of rawRules) {
        const parsed = errorLogIgnoreRuleInputSchema.safeParse(raw);
        if (!parsed.success) {
          return res.status(400).json({ error: "Invalid ignore rule", details: parsed.error.flatten() });
        }
        const validated = validateErrorLogIgnoreRuleInput(parsed.data);
        if (!validated) {
          return res.status(400).json({ error: "Invalid ignore rule" });
        }
        rules.push(parsed.data);
      }
      const matchCount = countErrorLogMatchingRules(rules);
      res.json({ matchCount });
    } catch (err) {
      log.error({ err }, "Failed to preview error-log ignore");
      res.status(500).json({ error: "Failed to preview ignore rule" });
    }
  });

  api.post(app, "/api/admin/error-log/ignore", { rate: "staffWrite" }, async (req, res) => {
    const auth = await requireCapability(req, res, "errors_manage");
    if (!auth.authorized) return;

    try {
      const rawRules = Array.isArray(req.body?.rules) ? req.body.rules : [req.body?.rule ?? req.body];
      const inputs: ErrorLogIgnoreRuleInput[] = [];
      for (const raw of rawRules) {
        const parsed = errorLogIgnoreRuleInputSchema.safeParse(raw);
        if (!parsed.success) {
          return res.status(400).json({ error: "Invalid ignore rule", details: parsed.error.flatten() });
        }
        if (!validateErrorLogIgnoreRuleInput(parsed.data)) {
          return res.status(400).json({ error: "Invalid ignore rule" });
        }
        inputs.push(parsed.data);
      }
      if (!inputs.length) {
        return res.status(400).json({ error: "At least one ignore rule is required" });
      }
      const validated = inputs
        .map((input) => validateErrorLogIgnoreRuleInput(input))
        .filter((r): r is NonNullable<typeof r> => r != null);
      const { ignored, added } = addErrorLogIgnoreRules(inputs);
      const removed = purgeErrorLogMatchingRules(validated);
      res.json({ ignored, added: added.length, removed });
    } catch (err) {
      log.error({ err }, "Failed to add error-log ignore rule");
      const message = err instanceof Error ? err.message : "Failed to ignore";
      res.status(400).json({ error: message });
    }
  });

  api.post(app, "/api/admin/error-log/unignore", { rate: "staffWrite" }, async (req, res) => {
    const auth = await requireCapability(req, res, "errors_manage");
    if (!auth.authorized) return;

    try {
      const ids = Array.isArray(req.body?.ids)
        ? req.body.ids.filter((id: unknown): id is string => typeof id === "string" && id.trim().length > 0)
        : typeof req.body?.id === "string"
          ? [req.body.id]
          : [];
      if (!ids.length) {
        return res.status(400).json({ error: "Ignore rule id is required" });
      }
      const { ignored } = removeErrorLogIgnoreRules(ids);
      res.json({ ignored });
    } catch (err) {
      log.error({ err }, "Failed to remove error-log ignore rule");
      res.status(500).json({ error: "Failed to unignore" });
    }
  });

  api.get(app, "/api/admin/error-log/export", { rate: "staffWrite" }, async (req, res) => {
    const auth = await requireCapability(req, res, "metrics_view");
    if (!auth.authorized) return;

    const windowHours = 48;
    const cutoff = Date.now() - windowHours * 60 * 60 * 1000;

    try {
      const rows = sqlite.prepare(
        `SELECT id, ts, level, module, message, err_name, err_stack, context
         FROM error_log WHERE ts >= ?
         ORDER BY id ASC`
      ).all(cutoff) as Array<{
        id: number;
        ts: number;
        level: string;
        module: string;
        message: string;
        err_name: string | null;
        err_stack: string | null;
        context: string | null;
      }>;

      const exported = rows.map((row) => ({
        id: row.id,
        ts: row.ts,
        level: row.level === "error" ? "error" : "warn",
        module: row.module,
        message: row.message,
        err_name: row.err_name,
        err_stack: row.err_stack,
        context: parseErrorLogContext(row.context),
      }));

      res.json({ rows: exported, total: exported.length, windowHours });
    } catch (err) {
      log.error({ err }, "Failed to export error_log");
      res.status(500).json({ error: "Failed to export error log" });
    }
  });

  // Dev-only: fetch production's error log (last 48h) for a local JSON download. Never writes locally.
  api.post(app, "/api/admin/error-log/pull-production", { rate: "staffWrite" }, async (req, res) => {
    if (process.env.NODE_ENV === "production") {
      res.status(403).json({
        error: "dev_only",
        message: "Downloading the production error log is only available in development.",
      });
      return;
    }

    const auth = await requireCapability(req, res, "metrics_view");
    if (!auth.authorized) return;

    const site =
      (typeof req.body?.site === "string" && req.body.site) ||
      getContentRootName(res);
    const productionOrigin =
      typeof req.body?.productionOrigin === "string" ? req.body.productionOrigin : undefined;

    try {
      const { fetchProductionErrorLog } = await import("../error-log/pull-production");
      const result = await fetchProductionErrorLog(site, productionOrigin);
      if (!result.success) {
        if (result.code === "production_staff_token_required") {
          res.status(401).json({
            error: result.reason ?? result.error ?? "Production staff token required",
            code: result.code,
            productionOrigin: result.productionOrigin,
            envVar: result.envVar,
            success: false,
          });
          return;
        }
        res.status(400).json({
          error: result.reason ?? "Failed to download production error log",
          ...result,
        });
        return;
      }
      res.json({
        ...result,
        education:
          "Production error log snapshot (last 48h). Local log was not changed. Nothing was uploaded to production.",
      });
    } catch (err) {
      log.error({ err, site }, "Failed to download production error log");
      res.status(500).json({ error: "Failed to download production error log" });
    }
  });

  // Single error_log row with stack + sanitized context (Error Log expanded row)
  api.get(app, "/api/admin/error-log/:id", { rate: "staffWrite" }, async (req, res) => {
    const auth = await requireCapability(req, res, "metrics_view");
    if (!auth.authorized) return;

    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "id must be a positive integer" });
      return;
    }

    try {
      const row = sqlite.prepare(
        `SELECT id, ts, level, module, message, err_name, err_stack, context
         FROM error_log WHERE id = ?`
      ).get(id) as
        | {
            id: number;
            ts: number;
            level: string;
            module: string;
            message: string;
            err_name: string | null;
            err_stack: string | null;
            context: string | null;
          }
        | undefined;

      if (!row) {
        res.status(404).json({ error: "Error log entry not found (it may have been pruned after 48 hours)" });
        return;
      }

      res.json({
        id: row.id,
        ts: row.ts,
        level: row.level === "error" ? "error" : "warn",
        module: row.module,
        message: row.message,
        err_name: row.err_name,
        err_stack: row.err_stack,
        context: parseErrorLogContext(row.context),
      });
    } catch (err) {
      log.error({ err, id }, "Failed to query error_log entry");
      res.status(500).json({ error: "Failed to query error log entry" });
    }
  });

  app.get("/api/admin/runtime-issues/referrers", async (req, res) => {
    const auth = await requireCapability(req, res, "metrics_view");
    if (!auth.authorized) return;

    try {
      const pathParam = String(req.query.path || "");
      if (!pathParam) {
        res.status(400).json({ error: "path query param is required" });
        return;
      }
      const { getReferrersForTargetPath, loadLinkIndex } = await import("../link-index");
      const site = (res.locals as { site?: { contentRoot?: string } }).site;
      const result = getReferrersForTargetPath(pathParam, site?.contentRoot, { limit: 50 });
      const linkIndex = loadLinkIndex(site?.contentRoot);
      res.json({
        path: pathParam,
        count: result.count,
        entryKeys: result.referrers.map((r) => r.entryKey),
        referrers: result.referrers,
        linkIndexUpdatedAt: linkIndex.updated_at ?? result.updatedAt,
      });
    } catch (err) {
      log.error({ err }, "Failed to list runtime issue referrers:");
      res.status(500).json({ error: "Failed to list referrers" });
    }
  });

  app.get("/api/admin/runtime-issues", async (req, res) => {
    const auth = await requireCapability(req, res, "metrics_view");
    if (!auth.authorized) return;

    try {
      const { listRuntimeIssues } = await import("../runtime-issues-store");
      const {
        loadLinkIndex,
        invertLinkIndex,
        normalizeReferrerTargetPath,
      } = await import("../link-index");
      const site = (res.locals as { site?: { contentRootName?: string; contentRoot?: string } }).site;
      const siteName = site?.contentRootName || "default";
      const data = listRuntimeIssues(siteName, {
        contentRoot: site?.contentRoot,
      });
      const linkIndex = loadLinkIndex(site?.contentRoot);
      const inverted = invertLinkIndex(linkIndex.outbound);
      const issues = data.issues.map((issue) => ({
        ...issue,
        cmsReferrerCount: (inverted.get(normalizeReferrerTargetPath(issue.path)) ?? []).length,
      }));
      res.json({
        ...data,
        issues,
        linkIndexUpdatedAt: linkIndex.updated_at ?? null,
      });
    } catch (err) {
      log.error({ err }, "Failed to list runtime issues:");
      res.status(500).json({ error: "Failed to list runtime issues" });
    }
  });

  app.post("/api/admin/runtime-issues/reset", async (req, res) => {
    const auth = await requireCapability(req, res, "metrics_view");
    if (!auth.authorized) return;

    try {
      const { resetAndUploadRuntimeIssues } = await import("../runtime-issues-store");
      const site = (res.locals as { site?: { contentRootName?: string; contentRoot?: string } }).site;
      const siteName = site?.contentRootName || "default";
      const result = await resetAndUploadRuntimeIssues(siteName, site?.contentRoot);
      res.json({
        success: result.success,
        uploaded: result.uploaded,
        gcsKey: result.gcsKey,
        reason: result.reason,
      });
    } catch (err) {
      log.error({ err }, "Failed to reset runtime issues:");
      res.status(500).json({ error: "Failed to reset runtime issues" });
    }
  });

  app.post("/api/admin/runtime-issues/pull-production", async (req, res) => {
    const auth = await requireCapability(req, res, "metrics_view");
    if (!auth.authorized) return;

    try {
      const { pullRuntimeIssuesFromGcs } = await import("../runtime-issues-store");
      const site = (res.locals as { site?: { contentRootName?: string; contentRoot?: string } }).site;
      const siteName = site?.contentRootName || "default";
      const result = await pullRuntimeIssuesFromGcs(siteName, site?.contentRoot);
      if (!result.success) {
        res.status(400).json({
          error: result.reason ?? "Failed to pull production runtime issues",
          success: false,
          pulled: false,
          gcsKey: result.gcsKey,
          issueCount: result.issueCount,
          reason: result.reason,
        });
        return;
      }
      res.json(result);
    } catch (err) {
      log.error({ err }, "Failed to pull production runtime issues:");
      res.status(500).json({ error: "Failed to pull production runtime issues" });
    }
  });

  app.post("/api/admin/runtime-issues/probe", async (req, res) => {
    const auth = await requireCapability(req, res, "metrics_view");
    if (!auth.authorized) return;

    const fingerprint = typeof req.body?.fingerprint === "string" ? req.body.fingerprint.trim() : "";
    if (!fingerprint) {
      res.status(400).json({ error: "fingerprint is required" });
      return;
    }

    try {
      const site = (res.locals as { site?: { contentRootName?: string; contentRoot?: string } }).site;
      const siteName = site?.contentRootName || "default";
      const { getRuntimeIssue, saveIssueProbe } = await import("../runtime-issues-store");
      const issue = getRuntimeIssue(siteName, fingerprint, site?.contentRoot);
      if (!issue) {
        res.status(404).json({ error: "Runtime issue not found" });
        return;
      }
      const ci = getCI(res);
      const {
        probeRuntimePath,
        makeQuerySlugExists,
        requestOrigin,
      } = await import("../runtime-issues-probe");
      const probe = await probeRuntimePath({
        path: issue.path,
        locale: issue.locale,
        origin: requestOrigin(req),
        ci,
        querySlugExists: makeQuerySlugExists({
          ci,
          db: getDB(res),
          contentRoot: getContentRoot(res),
        }),
      });
      const saved = saveIssueProbe(siteName, fingerprint, probe, site?.contentRoot);
      res.json({ issue: saved });
    } catch (err) {
      log.error({ err }, "Failed to probe runtime issue:");
      res.status(500).json({ error: "Failed to probe runtime issue" });
    }
  });

  app.post("/api/admin/runtime-issues/probe-bulk", async (req, res) => {
    const auth = await requireCapability(req, res, "metrics_view");
    if (!auth.authorized) return;

    const raw = req.body?.fingerprints;
    if (!Array.isArray(raw)) {
      res.status(400).json({ error: "fingerprints must be an array" });
      return;
    }
    const fingerprints = Array.from(
      new Set(raw.filter((f): f is string => typeof f === "string" && f.trim().length > 0).map((f) => f.trim())),
    );

    try {
      const site = (res.locals as { site?: { contentRootName?: string; contentRoot?: string } }).site;
      const siteName = site?.contentRootName || "default";
      const { getRuntimeIssue, saveIssueProbe } = await import("../runtime-issues-store");
      const {
        probeRuntimePath,
        makeQuerySlugExists,
        requestOrigin,
      } = await import("../runtime-issues-probe");
      const ci = getCI(res);
      const querySlugExists = makeQuerySlugExists({
        ci,
        db: getDB(res),
        contentRoot: getContentRoot(res),
      });
      const origin = requestOrigin(req);
      const concurrency = 3;
      const updated: typeof fingerprints = [];
      const failed: Array<{ fingerprint: string; error: string }> = [];
      let cursor = 0;

      async function worker() {
        while (cursor < fingerprints.length) {
          const index = cursor;
          cursor += 1;
          const fingerprint = fingerprints[index];
          const issue = getRuntimeIssue(siteName, fingerprint, site?.contentRoot);
          if (!issue) {
            failed.push({ fingerprint, error: "not found" });
            continue;
          }
          try {
            const probe = await probeRuntimePath({
              path: issue.path,
              locale: issue.locale,
              origin,
              ci,
              querySlugExists,
            });
            const saved = saveIssueProbe(siteName, fingerprint, probe, site?.contentRoot);
            if (saved) updated.push(fingerprint);
            else failed.push({ fingerprint, error: "save failed" });
          } catch (err) {
            failed.push({
              fingerprint,
              error: err instanceof Error ? err.message : "probe failed",
            });
          }
        }
      }

      await Promise.all(
        Array.from({ length: Math.min(concurrency, Math.max(fingerprints.length, 1)) }, () => worker()),
      );
      res.json({ updated, failed });
    } catch (err) {
      log.error({ err }, "Failed to bulk-probe runtime issues:");
      res.status(500).json({ error: "Failed to bulk-probe runtime issues" });
    }
  });

  app.post("/api/admin/runtime-issues/drop-scrapers", async (req, res) => {
    const auth = await requireCapability(req, res, "metrics_view");
    if (!auth.authorized) return;

    const enabled = req.body?.enabled;
    if (typeof enabled !== "boolean") {
      res.status(400).json({ error: "enabled must be a boolean" });
      return;
    }

    try {
      const { setDropScrapers } = await import("../runtime-issues-store");
      const site = (res.locals as { site?: { contentRootName?: string; contentRoot?: string } }).site;
      const siteName = site?.contentRootName || "default";
      const result = setDropScrapers(siteName, enabled, site?.contentRoot);
      res.json(result);
    } catch (err) {
      log.error({ err }, "Failed to update dropScrapers:");
      res.status(500).json({ error: "Failed to update hide scrapers" });
    }
  });

  app.post("/api/admin/runtime-issues/ignore", async (req, res) => {
    const auth = await requireCapability(req, res, "seo_settings");
    if (!auth.authorized) return;

    const raw = req.body?.rules;
    if (!Array.isArray(raw) || raw.length === 0) {
      res.status(400).json({ error: "rules must be a non-empty array" });
      return;
    }
    const { ignoreRuleInputSchema } = await import("@shared/runtime-issues-ignore");
    const rules = raw
      .map((row) => {
        const parsed = ignoreRuleInputSchema.safeParse(row);
        return parsed.success ? parsed.data : null;
      })
      .filter((row): row is NonNullable<typeof row> => Boolean(row));
    if (!rules.length) {
      res.status(400).json({ error: "rules must include at least one valid template" });
      return;
    }
    const seedRaw = req.body?.seedPaths;
    const seedPaths = Array.isArray(seedRaw)
      ? seedRaw.filter((p): p is string => typeof p === "string" && p.trim().length > 0)
      : undefined;
    const purgeRaw = req.body?.purgeFingerprints;
    const purgeFingerprints = Array.isArray(purgeRaw)
      ? Array.from(
          new Set(
            purgeRaw.filter((fp): fp is string => typeof fp === "string" && fp.trim().length > 0),
          ),
        )
      : undefined;

    try {
      const { addIgnoreRules } = await import("../runtime-issues-store");
      const site = (res.locals as { site?: { contentRootName?: string; contentRoot?: string } }).site;
      const siteName = site?.contentRootName || "default";
      const result = addIgnoreRules(siteName, rules, {
        contentRoot: site?.contentRoot,
        seedPaths,
        purgeFingerprints,
      });
      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to add ignore rules";
      if (message.startsWith("Invalid ignore") || message.startsWith("Ignore rule does not match")) {
        res.status(400).json({ error: message });
        return;
      }
      log.error({ err }, "Failed to add ignore rules:");
      res.status(500).json({ error: "Failed to add ignore rules" });
    }
  });

  app.post("/api/admin/runtime-issues/unignore", async (req, res) => {
    const auth = await requireCapability(req, res, "seo_settings");
    if (!auth.authorized) return;

    const raw = req.body?.ids;
    if (!Array.isArray(raw) || raw.length === 0) {
      res.status(400).json({ error: "ids must be a non-empty array" });
      return;
    }
    const ids = Array.from(
      new Set(raw.filter((id): id is string => typeof id === "string" && id.trim().length > 0).map((id) => id.trim())),
    );
    if (!ids.length) {
      res.status(400).json({ error: "ids must include at least one string" });
      return;
    }

    try {
      const { removeIgnoreRules } = await import("../runtime-issues-store");
      const site = (res.locals as { site?: { contentRootName?: string; contentRoot?: string } }).site;
      const siteName = site?.contentRootName || "default";
      const result = removeIgnoreRules(siteName, ids, site?.contentRoot);
      res.json(result);
    } catch (err) {
      log.error({ err }, "Failed to remove ignore rules:");
      res.status(500).json({ error: "Failed to remove ignore rules" });
    }
  });

  app.post("/api/admin/runtime-issues/purge", async (req, res) => {
    const auth = await requireCapability(req, res, "seo_settings");
    if (!auth.authorized) return;

    const mode = req.body?.mode;
    const fingerprintsRaw = req.body?.fingerprints;

    try {
      const site = (res.locals as { site?: { contentRootName?: string; contentRoot?: string } }).site;
      const siteName = site?.contentRootName || "default";
      const contentRoot = site?.contentRoot;

      if (mode === "matching_ignore_rules") {
        const { purgeIssuesMatchingIgnoreRules } = await import("../runtime-issues-store");
        const result = purgeIssuesMatchingIgnoreRules(siteName, contentRoot);
        res.json(result);
        return;
      }

      if (!Array.isArray(fingerprintsRaw) || fingerprintsRaw.length === 0) {
        res.status(400).json({
          error: 'Provide fingerprints (string[]) or mode: "matching_ignore_rules"',
        });
        return;
      }
      const fingerprints = Array.from(
        new Set(
          fingerprintsRaw.filter(
            (fp): fp is string => typeof fp === "string" && fp.trim().length > 0,
          ),
        ),
      );
      if (!fingerprints.length) {
        res.status(400).json({ error: "fingerprints must include at least one string" });
        return;
      }

      const { deleteRuntimeIssuesByFingerprints } = await import("../runtime-issues-store");
      const result = deleteRuntimeIssuesByFingerprints(siteName, fingerprints, contentRoot);
      res.json(result);
    } catch (err) {
      log.error({ err }, "Failed to purge runtime issues:");
      res.status(500).json({ error: "Failed to purge runtime issues" });
    }
  });

  // ============================================================
  // Site Manager — create new site scaffold
  // ============================================================
  app.post("/api/admin/sites/create", async (req, res) => {
    try {
      const auth = await requireCapability(req, res, "sites_manage");
      if (!auth.authorized) return;

      const { name, domain, githubRepoUrl, includeSampleContent, inheritComponentsFrom, fallbackContentFolder } =
        req.body as {
          name?: string;
          domain?: string;
          githubRepoUrl?: string;
          includeSampleContent?: boolean;
          /** Empty string = own registry (no inherit). Omit = default to first site folder. */
          inheritComponentsFrom?: string | null;
          fallbackContentFolder?: string | null;
        };

      if (!name || typeof name !== "string") {
        return res.status(400).json({ error: "Missing required field: name" });
      }
      if (!domain || typeof domain !== "string") {
        return res.status(400).json({ error: "Missing required field: domain" });
      }

      // Validate name: only lowercase alphanumeric + hyphens, no path traversal
      if (!/^[a-z0-9][a-z0-9-]*$/.test(name)) {
        return res.status(400).json({ error: "Folder name must be lowercase alphanumeric with hyphens only (e.g. my-site)" });
      }
      if (name.length > 64) {
        return res.status(400).json({ error: "Folder name too long (max 64 chars)" });
      }

      const folderName = `site_${name}`;
      const folderPath = path.join(process.cwd(), folderName);

      if (fs.existsSync(folderPath)) {
        return res.status(409).json({ error: `Folder "${folderName}" already exists` });
      }

      const { ensureSiteScaffold } = await import("../site-scaffold");
      const { getDefaultContentFolder } = await import("../site-config");
      const defaultFolder = getDefaultContentFolder();

      // Default inherit + image fallback to the default site; empty string clears inherit.
      const inheritFolder =
        inheritComponentsFrom === "" || inheritComponentsFrom === null
          ? undefined
          : (typeof inheritComponentsFrom === "string" && inheritComponentsFrom.trim()) ||
            defaultFolder;
      const fallbackFolder =
        fallbackContentFolder === "" || fallbackContentFolder === null
          ? undefined
          : (typeof fallbackContentFolder === "string" && fallbackContentFolder.trim()) ||
            inheritFolder ||
            defaultFolder;

      ensureSiteScaffold({
        contentFolder: folderName,
        displayName: name,
        includeSampleContent: includeSampleContent !== false,
      });

      // Append to sites.yml and persist to GCS (production)
      const { readSitesYmlLocal, saveSitesYml } = await import("../sites-yml-store");
      let sitesContent = readSitesYmlLocal() ?? "";
      if (sitesContent && !sitesContent.endsWith("\n")) sitesContent += "\n";
      let newEntry = `${domain}:\n  content_folder: ${folderName}\n`;
      if (githubRepoUrl) newEntry += `  github_repo_url: ${githubRepoUrl}\n`;
      if (inheritFolder) newEntry += `  inherit_components_from: ${inheritFolder}\n`;
      if (fallbackFolder) newEntry += `  fallback_content_folder: ${fallbackFolder}\n`;
      sitesContent += newEntry;
      saveSitesYml(sitesContent);
      resetSiteConfigs();
      resetSiteContextMap();

      log.info(`[SiteManager] Created new site scaffold: ${folderName} for domain ${domain}`);

      const githubSeed = githubRepoUrl?.trim()
        ? await (async () => {
            const { seedNewSiteToGitHub } = await import("../github");
            return seedNewSiteToGitHub({
              contentRoot: folderName,
              repoUrl: githubRepoUrl.trim(),
            });
          })()
        : {
            attempted: false,
            success: false,
            committed: [] as string[],
            skipped: [] as string[],
            errors: [] as string[],
            commitSha: null,
          };

      if (githubSeed.attempted) {
        if (githubSeed.success) {
          log.info(
            `[SiteManager] GitHub seed succeeded for ${folderName}: ${githubSeed.committed.length} file(s) committed (${githubSeed.commitSha?.slice(0, 7) ?? "?"})`,
          );
        } else {
          log.warn(
            { githubSeed },
            `[SiteManager] GitHub seed failed for ${folderName} — site created locally`,
          );
        }
      }

      res.json({ folderName, created: true, githubSeed });
    } catch (err) {
      log.error({ err }, "[SiteManager] Failed to create site:");
      res.status(500).json({ error: err instanceof Error ? err.message : "Failed to create site" });
    }
  });

  app.patch("/api/admin/sites/domain", async (req, res) => {
    try {
      const auth = await requireCapability(req, res, "sites_manage");
      if (!auth.authorized) return;

      const { currentDomain, newDomain } = req.body as {
        currentDomain?: string;
        newDomain?: string;
      };

      if (!currentDomain || typeof currentDomain !== "string") {
        return res.status(400).json({ error: "Missing required field: currentDomain" });
      }
      if (!newDomain || typeof newDomain !== "string") {
        return res.status(400).json({ error: "Missing required field: newDomain" });
      }

      const from = currentDomain.trim().toLowerCase();
      const to = newDomain.trim().toLowerCase();

      if (!from || !to) {
        return res.status(400).json({ error: "Domain cannot be empty" });
      }
      if (from === to) {
        return res.status(400).json({ error: "New domain must be different from the current domain" });
      }
      if (!/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/.test(to) || to.length > 253) {
        return res.status(400).json({ error: "Invalid domain format" });
      }

      const { renameSiteDomain } = await import("../sites-yml-store");
      const { getSiteContextMap, getDefaultSite } = await import("../site-manager");
      const staleSite = res.locals.site;

      renameSiteDomain(from, to);
      resetSiteConfigs();
      resetSiteContextMap();

      if (process.env.NODE_ENV !== "production") {
        const devOverride = readDevSiteFile();
        if (devOverride === from || staleSite?.config.domain === from) {
          writeDevSiteFile(to);
        }
      }

      if (staleSite?.config.domain === from) {
        const freshCtx = getSiteContextMap().get(to) ?? getDefaultSite();
        res.locals.site = { ...freshCtx, isDevOverride: staleSite.isDevOverride ?? false };
      }

      const sites = getSiteConfigs().map(({ domain, contentFolder, githubRepoUrl }) => ({
        domain,
        contentFolder,
        githubRepoUrl,
      }));
      const siteInfo = getSiteInfo(req, res);

      log.info(`[SiteManager] Renamed site domain: ${from} → ${to}`);

      res.json({
        success: true,
        sites,
        siteInfo,
        previousDomain: from,
        message: `Domain updated from ${from} to ${to}.`,
      });
    } catch (err) {
      log.error({ err }, "[SiteManager] Failed to rename site domain:");
      res.status(500).json({
        success: false,
        error: err instanceof Error ? err.message : "Failed to rename site domain",
      });
    }
  });

  app.post("/api/admin/sites/refresh-config", async (req, res) => {
    try {
      const auth = await requireCapability(req, res, "sites_manage");
      if (!auth.authorized) return;

      const { refreshSitesYmlConfig } = await import("../sites-yml-store");
      const source = await refreshSitesYmlConfig();
      const sites = getSiteConfigs().map(({ domain, contentFolder, githubRepoUrl }) => ({
        domain,
        contentFolder,
        githubRepoUrl,
      }));

      // res.locals.site was resolved before the refresh reset the context map;
      // re-resolve it against the freshly built map so siteInfo is not stale.
      const { getSiteContextMap, getDefaultSite } = await import("../site-manager");
      const staleSite = res.locals.site;
      if (staleSite) {
        const freshCtx = getSiteContextMap().get(staleSite.config.domain) ?? getDefaultSite();
        res.locals.site = { ...freshCtx, isDevOverride: staleSite.isDevOverride ?? false };
      }
      const siteInfo = getSiteInfo(req, res);

      res.json({
        success: true,
        source,
        sites,
        siteInfo,
        message:
          source === "gcs"
            ? "Site registry refreshed from GCS."
            : "Site registry reloaded from local sites.yml.",
      });
    } catch (err) {
      log.error({ err }, "[SiteManager] Failed to refresh site registry:");
      res.status(500).json({
        success: false,
        error: err instanceof Error ? err.message : "Failed to refresh site registry.",
      });
    }
  });

}
