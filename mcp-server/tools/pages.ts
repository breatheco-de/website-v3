import fs from "fs";
import path from "path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  getDirectory,
  loadContentTypes,
  isDbBacked,
  isSharedLayoutConfig,
  resolveContentType,
  entryLocales,
  entryNotFoundNote,
  staleSourceWarning,
  translateSourceItemGate,
  loadPage,
  loadVariantPage,
  safeLoad,
  safeDump,
  setValueAtPath,
  resolveSiteContext,
  listMcpSites,
} from "../lib/content.js";
import { assertSafeSegment, assertSafeLocale, assertWithinBase } from "../lib/sanitize.js";
import { abTestingWarnings } from "../lib/ab-testing-warnings.js";
import { notifyMcpContentWrite } from "../lib/content-write-notify.js";
import { missingLocaleFail } from "../lib/missing-locale.js";
import { writePausedResult } from "../lib/write-pause.js";
import { checkCap, denyResponse, denyWriteSuggestPropose, denyUnlessContentView, denyUnlessContentViewOrSeo } from "../lib/auth.js";
import {
  assertAgenticContentWriteAllowed,
  refreshAgenticClaimAfterLiveWrite,
} from "../lib/agentic-write-gate.js";
import {
  grantsCanMutateMetrics,
  hasCapAnyScope,
  visibleContentTypes,
  type CatalogGrant,
} from "../lib/tool-catalog.js";
import { mcpValidatorsFromCategories } from "../lib/diagnostics-categories.js";
import {
  buildDiagnosticsIssueQueue,
  cacheIssueRowsToQueueInput,
  diagnosticsIssuePageNextAction,
  diagnosticsIssueQueueFields,
  flattenIssuesBySlug,
  type DiagnosticsIssueQueueOptions,
  type DiagnosticsIssueQueueResult,
} from "../lib/diagnostics-issue-queue.js";
import { getTokenUsername, getTokenClientName } from "../lib/oauth.js";
import { buildLoopbackHeaders } from "../lib/loopback.js";
import {
  dropAgentSession,
  registerAgentSession,
} from "../lib/agent-session-store.js";
import { getActiveMcpToken, getActiveRoleId } from "../lib/auth.js";
import {
  isExactAgentModel,
  isServerAgentSessionId,
  normalizeMcpClientName,
} from "../../shared/agent-identity.js";
import {
  AGENT_HIGHLIGHTS_DESC,
  AGENT_REPORT_ISSUE_COMPLETE_EXAMPLE,
  AGENT_REPORT_ISSUE_DESC,
  AGENT_REPORT_MUTATE_DESC,
  AGENT_REPORT_SESSION_DESC,
  AGENT_WHY_DESC,
} from "../lib/agent-report.js";
import { buildEditorSystemHints } from "../../shared/editorSystemHints.js";
import { FILL_INTENT_GOAL_PRESET_OPTIONS } from "../../shared/fillIntent.js";
import {
  parseContentTypeStrategy,
} from "../../shared/contentTypeStrategy.js";
import { runContentTypeFieldPatch } from "../lib/content-type-field-mcp.js";
import {
  deprecatedFieldFail,
  deprecatedFieldsPresent,
  deprecatedTemplateRefWarnings,
  isDeprecatedFieldInfo,
} from "../lib/deprecated-field-mcp.js";
import { textLimitWarnings, textLimitsExceededResult } from "../lib/text-limits-mcp.js";
import { factLiteralWarnings } from "../lib/fact-literals-mcp.js";
import { consentRequiredResult } from "../lib/consent-gate-mcp.js";
import { CONSENT_REQUIRED_CODE } from "../../shared/formConsentCheck.js";
import {
  brokenInternalLinksResult,
  formLocationMcpWarnings,
  internalLinkWarnings,
  isBrokenInternalLinksError,
} from "../lib/internal-links-mcp.js";
import { TEXT_LIMITS_EXCEEDED_CODE } from "../../shared/component-text-limits.js";
import { THEME_COLORS_CODE } from "../../shared/theme-palette.js";
import { RENDER_REVIEW_REQUIRED_CODE, renderReviewRequiredResult } from "../lib/render-review-mcp.js";
import { createEntryDiscoveryPath, designLoopNextActions } from "../lib/design-guidance.js";
import { themeColorsRequiredResult } from "../lib/theme-colors-mcp.js";
import {
  DEPRECATED_FIELD_CODE,
  deprecatedSystemHint,
  listDeprecatedFields,
  isNonEmptyFieldValue,
} from "../../shared/deprecatedField.js";
import type { ContentTypeEditorHint } from "../../server/content-types.js";
import { promoteWarnings, promoteFailureNextActions, ROBOTS_CHANGE_ON_PUBLISH_CODE, robotsChangeOnPublishResult, VARIANT_WARNINGS, actionRequired, diagnosticsAfterGoLiveNextAction, diagnosticsJobNextActions, overrideMasksSourceWarning, type McpTextResult, type McpWarning, type NextAction, type McpSideEffect } from "../lib/respond.js";
import { touchesMetaRedirects } from "../lib/redirect-update.js";
import { deleteVariantPreflight, scheduledCleanupWarning, variantRowFields, type VariantInfoPayload } from "../lib/variant-info-mcp.js";
import {
  isSignupFieldMapError,
  signupFieldMapActionRequired,
} from "../lib/signup-field-map-hints.js";
import { diagnosticsNotFoundResult } from "../lib/diagnostics-not-found.js";
import {
  ok,
  fail,
  confirmLiveEditGate,
  resolveLayoutTargetGate,
  LAYOUT_TARGET_DESC,
  variantWarningsIfNeeded,
  wrotePayload,
  sharedStructuralEnvelope,
  mutateReportZodFields,
  requiredAgentSessionIdField,
  requireMutateWhyHighlights,
  type LayoutTarget,
} from "../lib/page-tool-helpers.js";
import {
  composeAgentReportDisplay,
  evaluateReportHeuristics,
  sanitizeHighlights,
  sanitizeWhy,
} from "../../shared/agent-report-structured.js";
import {
  SEO_INCLUDE_IN_CLUSTERING,
  deriveIncludeInClustering,
  expandSeoClusterToggle,
  isSeoIncludeInClusteringPath,
} from "../lib/seo-cluster-toggle.js";
import { enrichIssueCatalogFields } from "../lib/issue-code-enrichment.js";
import { clusterResolutionConfirmRequired } from "../lib/cluster-resolution-gate.js";
import { seoResearchWriteGate } from "../lib/seo-research-gate.js";
import {
  buildKeywordMetricsResearchNextAction,
  isWeakKeywordMetricsForResearch,
} from "../lib/entry-seo-research-hints.js";
import { isSeoMonitoringEnabled } from "../../server/seo-monitoring.js";
import { mappedFieldsStorageFor } from "../../server/mapped-fields-storage.js";
import {
  buildAvailableFieldsCatalog,
  filterFieldsByRequest,
  findUnknownFields,
  needsSelectFieldsGate,
  selectFieldsGatePayload,
  selectFieldsRetryAction,
  fieldNameFromRow,
} from "../lib/get-entry-fields-catalog.js";
import type { SeoBlock } from "../../server/seo-fields.js";
import {
  pathForLayoutTarget,
  versioningApiSlug,
  needsTemplateVariantConfirm,
  sharedTemplateBlastSideEffect,
  SHARED_TEMPLATE_HTML_CACHE_WARNING,
  ADD_SECTION_NO_BINDING_FANOUT,
  REMOVE_SECTION_NO_BINDING_FANOUT,
  REPLACE_NO_BINDING_FANOUT,
  REORDER_NO_BINDING_FANOUT,
  CREATE_ENTRY_SHARED_LAYOUT_WARNING,
} from "../lib/shared-layout.js";
import {
  isTemplateVersioningSlug,
  variantTemplateBasename,
  TEMPLATE_VERSIONING_SLUG,
  LAYOUT_TARGET_TYPE_TEMPLATE,
} from "@shared/sharedLayoutPaths";
import {
  assessSlugLocaleMatch,
  SLUG_LOCALE_MISMATCH_CODE,
  slugLocaleMismatchWarningMessage,
} from "@shared/slug-locale-heuristic";
import {
  hintsAfterAddArticle,
  hintsAfterReplaceSections,
  prepareArticleAddStamp,
} from "../lib/article-hints.js";
import {
  articleLayoutModeRequiredResult,
  isFirstArticleOnSharedTemplate,
  parseArticleLayoutMode,
} from "../lib/article-layout-mode-gate.js";
import { applySplitReadingLayoutRecipe } from "../../server/split-reading-layout-recipe.js";
import {
  hintsAfterAddModal,
  hintsAfterReplaceModals,
} from "../lib/modal-hints.js";
import {
  SITE_PARAM_DESC,
  MULTI_SITE_TOOL_BLURB,
  siteFailResult,
  safeTopLevelFieldsForConfig,
  listExtraUrlPatternParams,
  observeParamValues,
  observeParamValuesByLocale,
  collectProposedUrlParamValues,
  collectProposedUrlParamValuesByLocale,
  validateUrlParamPeerValues,
  extractParamSlug,
  missingRequiredFields,
  getEditorConfig,
  editorRequiredModes,
  bodyModelForConfig,
  createViaForConfig,
  templateVarsNoteForBodyModel,
} from "../lib/entry-helpers.js";
import {
  resolveTranslateMode,
  splitTranslateContent,
  filterAllowedFields,
  buildTranslateLocaleData,
  draftMissingRequiredWarnings,
  listLiveLocaleFiles,
  validateTranslateVariantSlug,
  readVariantAllocation,
  variantAllowsTranslateMerge,
  TRANSLATE_DEFAULT_VARIANT,
} from "../lib/translate-entry.js";
import { applyPurchasableToRecord, ecommerceManager, PURCHASABLE_FIELD } from "../../server/ecommerce/ecommerce-manager.js";
import { FUNNEL_STAGES } from "@shared/funnel";
import { adsOnUrlWarnings, type AdsOnUrlPayload } from "../lib/ads-on-url-mcp.js";
import { COMMON_META_KEYS, isCommonField } from "@shared/field-scope";
import {
  applyFunnelFieldUpdates,
  isFunnelFieldPath,
  readFunnelBlockFromFile,
  stripFunnelFromAllLocaleYamls,
  type FunnelFieldUpdate,
} from "../../server/funnel-fields.js";
import { applyFieldUpdates } from "../../server/field-write-router.js";
import { assertFunnelAudienceGates } from "../../server/product/funnel-audience-gates.js";
import {
  assertFunnelFilterConflict,
  hasAnyFunnelFilter,
} from "../lib/list-entries-funnel.js";
import {
  clampListLimit,
  clampListPage,
  collectTypeStats,
  createDefaultFetchItems,
  resolveEntryList,
} from "../lib/list-entries-resolve.js";
import {
  getSeoFieldDef,
  isKnownSeoFieldPath,
  SEO_REFRESH_TIERS,
  SEO_YAML_KEY,
  resolveEntryUpdatedAtDetail,
} from "../../server/content-types.js";
import {
  applyEditorialUpdatedAtToData,
  operationsFromLocalePayload,
} from "../../server/editorial-updated-at.js";
import { getSeoIndexEntry, loadSeoIndex, SEO_INDEX_FILENAME } from "../../server/seo-index.js";
import { buildSearchEnginesPagePayload } from "../../server/search-engines-page.js";
import { assertSeoWriteLayerAllowed } from "../../server/seo-write-layer.js";
import {
  collectFormSourceHitsFromNode,
  collectFormSourceHitsFromUpdates,
  formSourceWriteGate,
} from "../lib/catalog-form-source-gate.js";

const MAIN_SERVER_PORT = process.env.PORT || "5000";
// Internal credential for loopback calls to capability-gated main-server endpoints.
// Must match the value used in server/routes/_helpers.ts trusted-internal bypass.
export const MCP_SERVER_SECRET = process.env.MCP_SERVER_SECRET || process.env.MCP_API_KEY || "";

const UPDATED_AT_STAMP_WARNING: McpWarning = {
  code: "updated_at_stamp",
  message:
    "title / meta.page_title / meta.description / section copy or images bump locale updated_at to now (overwrites a manual backdate). seo.*, meta.robots, redirects, og_image, priority, and change_frequency do not. Explicit updated_at-only saves do not bump. Variant save does not change live sitemap lastmod until promote.",
};

/** Soft advisory when a public URL slug looks like the wrong language (EN/ES function words). */
function pushSlugLocaleMismatchWarning(
  warnings: McpWarning[],
  publicSlug: string,
  locale: string,
  next_actions?: NextAction[],
  fixHint?: { contentType: string; folderSlug: string; site?: string },
): void {
  const result = assessSlugLocaleMatch(publicSlug, locale);
  if (result.ok) return;
  warnings.push({
    code: SLUG_LOCALE_MISMATCH_CODE,
    message: slugLocaleMismatchWarningMessage(publicSlug, result),
  });
  if (next_actions && fixHint) {
    next_actions.push({
      tool: "update_fields",
      priority: "optional",
      reason: "Set a locale-fitting public URL slug if the mismatch was unintentional.",
      args_hint: {
        contentType: fixHint.contentType,
        slug: fixHint.folderSlug,
        locale,
        updates: [{ field_path: "slug", value: "…" }],
        ...(fixHint.site ? { site: fixHint.site } : {}),
      },
    });
  }
}

function resolvedUpdatedAtFields(
  contentType: string,
  slug: string,
  locale: string,
  contentRoot: string,
  record?: Record<string, unknown> | null,
): { updated_at: string | null; updated_at_source: "yaml" | "published_at" | null } {
  const { iso, source } = resolveEntryUpdatedAtDetail({
    contentType,
    slug,
    locale,
    record,
    contentRoot,
  });
  return { updated_at: iso, updated_at_source: source };
}

/** Page-level WebSite/Organization schema_org overrides — site schema-org.yml is unchanged. */
function schemaOrgPageOverrideWarnings(section: Record<string, unknown> | null | undefined): McpWarning[] {
  if (!section || String(section.type ?? "") !== "schema_org") return [];
  const t = String(section.schema_type ?? "");
  if (t === "WebSite") {
    return [
      {
        code: "schema_org_website_page_override",
        message:
          "Page-level schema_org WebSite section: properties were/are prefilled from site schema-org.yml but edits apply only to this page's JSON-LD. schema-org.yml is not modified.",
      },
    ];
  }
  if (t === "Organization") {
    return [
      {
        code: "schema_org_organization_page_override",
        message:
          "Page-level schema_org Organization section: properties were/are prefilled from site schema-org.yml but edits apply only to this page's JSON-LD. schema-org.yml is not modified.",
      },
    ];
  }
  return [];
}

function schemaOrgOverrideWarningsFromFieldUpdates(
  fields: Record<string, unknown>,
  existingSections?: Array<Record<string, unknown>>,
): McpWarning[] {
  const warnings: McpWarning[] = [];
  const seen = new Set<string>();
  for (const [pathKey, value] of Object.entries(fields)) {
    const m = /^sections\.(\d+)\.(schema_type|type)$/.exec(pathKey);
    if (m && pathKey.endsWith("schema_type")) {
      const t = String(value ?? "");
      if (t === "WebSite" || t === "Organization") {
        const code =
          t === "WebSite"
            ? "schema_org_website_page_override"
            : "schema_org_organization_page_override";
        if (!seen.has(code)) {
          seen.add(code);
          warnings.push(...schemaOrgPageOverrideWarnings({ type: "schema_org", schema_type: t }));
        }
      }
    }
    const secMatch = /^sections\.(\d+)(?:\.|$)/.exec(pathKey);
    if (secMatch && existingSections) {
      const idx = Number(secMatch[1]);
      const sec = existingSections[idx];
      for (const w of schemaOrgPageOverrideWarnings(sec)) {
        if (!seen.has(w.code)) {
          seen.add(w.code);
          warnings.push(w);
        }
      }
    }
  }
  return warnings;
}

/**
 * Build the Authorization + author headers for loopback calls to the main
 * server's capability-gated endpoints (e.g. /api/content/edit-sections).
 * Always sets x-mcp-author when MCP_SERVER_SECRET is set so the main server
 * skips shared-layout locale fan-out (agent owns sibling sync via next_actions).
 */
function internalHeaders(
  mcpToken?: string,
  opts?: { agentSessionId?: string; omitJsonContentType?: boolean; site?: string; model?: string },
): Record<string, string> {
  return buildLoopbackHeaders(mcpToken, opts);
}

/** Agentic draft/live/publish gate. Returns deny response or whether to refresh claim after success. */
async function runAgenticWriteGate(opts: {
  mcpToken?: string;
  contentType: string;
  slug: string;
  locale: string;
  variant?: string | null;
  intent?: "draft" | "live" | "publish" | "create_entry";
  domain?: string;
  site?: string;
}): Promise<{ deny: McpTextResult } | { shouldRefreshClaim: boolean }> {
  const gate = await assertAgenticContentWriteAllowed(opts);
  if (!gate.allowed) return { deny: gate.response };
  return { shouldRefreshClaim: gate.shouldRefreshClaim };
}

/**
 * Checks for a remote conflict before writing fields to a file.
 * Reads the file, applies the field entries, computes intended content,
 * then checks for remote conflicts. Returns a conflict error or null if safe to proceed.
 */
async function getConflictError(
  filePath: string,
  relativePath: string,
  fieldEntries: Array<[string, unknown]>,
  intendedChangeLabel: Record<string, unknown>,
  domain?: string,
  mcpToken?: string,
): Promise<McpTextResult | null> {
  const currentData = (fs.existsSync(filePath) ? safeLoad(fs.readFileSync(filePath, "utf-8")) : null) || {};
  for (const [fp, val] of fieldEntries) {
    setValueAtPath(currentData, fp, val);
  }
  const intendedContent = safeDump(currentData);
  const conflictCheck = await checkRemoteConflict(relativePath, domain, mcpToken);
  if (conflictCheck.conflict) {
    return conflictError({
      relativePath,
      remoteContent: conflictCheck.remoteContent,
      intendedContent,
      intendedChange: intendedChangeLabel,
    });
  }
  return null;
}

/**
 * Call the main server's /api/content/edit-sections endpoint.
 * Returns { error } on failure or { data } on success (may include boundUpdates).
 */
async function callEditSectionsApi(
  params: {
    contentType: string;
    slug: string;
    locale: string;
    variant?: string;
    operations: Record<string, unknown>[];
    layoutTarget?: "entry" | "type_single" | "type_template";
    report?: string;
    why?: string;
    highlights?: string[];
    agent_session_id?: string;
    seo_optout_reason?: string;
  },
  mcpToken?: string,
  domain?: string,
): Promise<{ error: McpTextResult } | { data: Record<string, unknown> }> {
  try {
    const url = `http://127.0.0.1:${MAIN_SERVER_PORT}/api/content/edit-sections`;
    const res = await fetch(url, {
      method: "POST",
      headers: internalHeaders(mcpToken, { agentSessionId: params.agent_session_id, site: domain }),
      body: JSON.stringify({
        contentType: params.contentType,
        slug: params.slug,
        locale: params.locale,
        operations: params.operations,
        ...(params.variant ? { variant: params.variant } : {}),
        ...(params.layoutTarget ? { layoutTarget: params.layoutTarget } : {}),
        ...(params.report ? { report: params.report } : {}),
        ...(params.why ? { why: params.why } : {}),
        ...(params.highlights?.length ? { highlights: params.highlights } : {}),
        ...(params.seo_optout_reason ? { seo_optout_reason: params.seo_optout_reason } : {}),
      }),
    });
    const data = await res.json() as Record<string, unknown>;
    if (!res.ok) {
      const errMsg = (data.error as string) || `Server error: ${res.status}`;
      if (data.code === "seo_optout_idea_born") {
        return {
          error: fail(errMsg, {
            code: "seo_optout_idea_born",
            details: data.details ?? {},
            warnings: [
              {
                code: "seo_optout_idea_born",
                message:
                  "Idea-born pages stay clustered. Agents may set seo.pillar_path: null (or include_in_clustering: false) only when the origin idea is fast_decay_news or broken_url AND seo_optout_reason (min 40 chars) is passed. Staff can still turn monitoring off in the UI.",
              },
            ],
            next_actions: [
              {
                tool: "list_seo_clusters",
                reason: "Find a live hub in this locale for the page instead of opting out.",
                priority: "recommended",
              },
              {
                tool: "update_fields",
                reason: "Fix the cluster: seo.pillar_path to a live same-locale hub, or seo.is_pillar: true.",
                priority: "recommended",
                args_hint: { slug: params.slug, locale: params.locale, contentType: params.contentType },
              },
            ],
          }),
        };
      }
      if (data.code === "report_quality" || data.code === "report_required" || data.code === "report_too_short") {
        return {
          error: actionRequired(
            {
              success: false,
              action_required: "report_quality",
              code: String(data.code),
              message: errMsg,
              missing: Array.isArray(data.missing) ? data.missing : [errMsg],
            },
            [],
          ),
        };
      }
      if (data.code === DEPRECATED_FIELD_CODE && isDeprecatedFieldInfo(data.deprecated)) {
        return {
          error: deprecatedFieldFail(errMsg, data.deprecated, {
            slug: params.slug,
            contentType: params.contentType,
            locale: params.locale,
            variant: params.variant,
          }),
        };
      }
      if (data.code === "form_location_missing" || data.code === "form_location_unknown") {
        const issues = Array.isArray(data.form_location_issues)
          ? (data.form_location_issues as Array<{ property_path?: string; fix_field_path?: string; message?: string }>)
          : [];
        return {
          error: fail(errMsg, {
            code: String(data.code),
            details: { form_location_issues: issues },
            warnings: [
              {
                code: "form_location_order",
                message:
                  "Lead form location: the form's fields.location (default = one, allowed = several), then the page Locations field (_common.yml), then detection only when the content type allows it. Location values are location slugs (list_entries contentType location).",
              },
            ],
            next_actions: [
              ...issues.slice(0, 3).map((i) => ({
                tool: "update_fields",
                reason: `Fix ${i.property_path ?? "the form location"}: ${i.message ?? ""}`.trim(),
                priority: "required" as const,
                args_hint: {
                  slug: params.slug,
                  locale: params.locale,
                  contentType: params.contentType,
                  updates: [{ field_path: i.fix_field_path ?? "", value: "<location-slug or list>" }],
                },
              })),
              {
                tool: "get_content_type_info",
                reason: "Read form_location (page field and whether detection is allowed)",
                priority: "optional" as const,
                args_hint: { contentType: params.contentType },
              },
            ],
          }),
        };
      }
      if (data.code === "draft_already_live" || data.code === "draft_missing") {
        const live = data.code === "draft_already_live";
        return {
          error: fail(errMsg, {
            code: String(data.code),
            details: {
              variant: params.variant ?? null,
              locale: params.locale,
              live_exists: live,
            },
            warnings: [
              {
                code: String(data.code),
                message: live
                  ? "The draft/variant file is gone and this locale is live — usually published or discarded while you still held the variant. Nothing was written. Do not retry the same variant."
                  : "The draft/variant file is gone and this locale is not live. Nothing was written. Do not retry the same variant.",
              },
            ],
            next_actions: live
              ? [
                  {
                    tool: "get_entry_content",
                    reason: "Read the live locale (omit variant) before editing further.",
                    priority: "required" as const,
                    args_hint: {
                      slug: params.slug,
                      locale: params.locale,
                      contentType: params.contentType,
                    },
                  },
                  {
                    tool: "update_fields",
                    reason:
                      "If more edits are needed, write the live page (omit variant; confirm_live_edit when versioning requires it) or create a fresh draft first.",
                    priority: "recommended" as const,
                    args_hint: {
                      slug: params.slug,
                      locale: params.locale,
                      contentType: params.contentType,
                    },
                  },
                ]
              : [
                  {
                    tool: "list_variants",
                    reason: "See whether any draft/variant remains for this entry.",
                    priority: "required" as const,
                    args_hint: {
                      slug: params.slug,
                      contentType: params.contentType,
                    },
                  },
                ],
          }),
        };
      }
      if (/Section index \d+ does not exist/.test(errMsg)) {
        return {
          error: fail(errMsg, {
            warnings: [
              {
                code: "section_index_no_create",
                message:
                  "Does not create sections[] slots or overlay patches. Reload indexes, or edit the template (template.{locale}.yml) with layout_target type_template. Overlay merge: server/section-merge.ts.",
              },
            ],
            next_actions: [
              {
                tool: "get_entry_content",
                reason: "Reload current sections[] indexes before retrying update_fields.",
                priority: "required",
                args_hint: {
                  slug: params.slug,
                  locale: params.locale,
                  contentType: params.contentType,
                },
              },
            ],
          }),
        };
      }
      // Product-scope / ecommerce validation — guide agents to exact property paths
      if (
        /ecommerce_products|programs\[\]\.id|ecommerce scope|purchasable product/i.test(errMsg)
      ) {
        const pathMatch = errMsg.match(/sections\[\d+\]\.data\.[^\s]+|programs\[\]\.id|ecommerce_products/);
        return {
          error: actionRequired(
            {
              success: false,
              action_required: "fix_ecommerce_product_scope",
              message: errMsg,
              property_path: pathMatch?.[0] ?? "ecommerce_products",
              details: {
                allowed:
                  'ecommerce_products: string[] | "all", or programs[].id, or inherit on program entry',
              },
            },
            [
              {
                tool: "explain_site",
                reason: "Read ecommerce product scope + funnel property paths",
                args_hint: { topic: "ecommerce" },
                priority: "required",
              },
              {
                tool: "get_component_schema",
                reason: "Confirm field-editor binds for this section type",
                priority: "recommended",
              },
              {
                tool: "update_fields",
                reason: "Set the cited property_path (e.g. sections[N].data.ecommerce_products or programs[].id)",
                priority: "required",
              },
            ],
          ),
        };
      }
      if (isSignupFieldMapError(errMsg)) {
        return {
          error: signupFieldMapActionRequired(errMsg, {
            slug: params.slug,
            locale: params.locale,
            contentType: params.contentType,
          }),
        };
      }
      const { editApiErrorResult } = await import("../lib/live-required-fields.js");
      return {
        error: editApiErrorResult(errMsg, data, {
          slug: params.slug,
          locale: params.locale,
          contentType: params.contentType,
        }),
      };
    }
    return { data };
  } catch (e) {
    return { error: fail(`Failed to call edit-sections API: ${(e as Error).message}`) };
  }
}

function appendSharedTemplateHtmlCacheWarning(
  warnings: McpWarning[],
  data: Record<string, unknown>,
  layoutTarget?: "entry" | "type_single" | "type_template",
): void {
  if (
    typeof data.shared_template_html_cache === "string" ||
    (layoutTarget === "type_single" || layoutTarget === "type_template")
  ) {
    if (!warnings.some((w) => w.code === SHARED_TEMPLATE_HTML_CACHE_WARNING.code)) {
      warnings.push(SHARED_TEMPLATE_HTML_CACHE_WARNING);
    }
  }
}

/**
 * Call the main server's /api/content/edit-common endpoint.
 * Returns an error response on failure, or null on success.
 */
async function callEditCommonApi(
  params: {
    contentType: string;
    slug: string;
    operations: Record<string, unknown>[];
    report?: string;
    why?: string;
    highlights?: string[];
    agent_session_id?: string;
  },
  mcpToken?: string,
  domain?: string
): Promise<McpTextResult | null> {
  try {
    const url = `http://127.0.0.1:${MAIN_SERVER_PORT}/api/content/edit-common`;
    const res = await fetch(url, {
      method: "POST",
      headers: internalHeaders(mcpToken, { agentSessionId: params.agent_session_id, site: domain }),
      body: JSON.stringify({
        contentType: params.contentType,
        slug: params.slug,
        operations: params.operations,
        ...(params.report ? { report: params.report } : {}),
        ...(params.why ? { why: params.why } : {}),
        ...(params.highlights?.length ? { highlights: params.highlights } : {}),
      }),
    });
    const data = await res.json() as Record<string, unknown>;
    if (!res.ok) {
      const errMsg = (data.error as string) || `Server error: ${res.status}`;
      if (data.code === "report_quality" || data.code === "report_required" || data.code === "report_too_short") {
        return actionRequired(
          {
            success: false,
            action_required: "report_quality",
            code: String(data.code),
            message: errMsg,
            missing: Array.isArray(data.missing) ? data.missing : [errMsg],
          },
          [],
        );
      }
      if (data.code === DEPRECATED_FIELD_CODE && isDeprecatedFieldInfo(data.deprecated)) {
        return deprecatedFieldFail(errMsg, data.deprecated, {
          slug: params.slug,
          contentType: params.contentType,
        });
      }
      const { editApiErrorResult } = await import("../lib/live-required-fields.js");
      return editApiErrorResult(errMsg, data, {
        slug: params.slug,
        contentType: params.contentType,
      });
    }
    return null;
  } catch (e) {
    return fail(`Failed to call edit-common API: ${(e as Error).message}`);
  }
}

/**
 * Call the main server's /api/content/refresh-cache endpoint to flush
 * the in-memory content index after a direct FS write.
 * Side effect: also clears the sitemap cache. Does not refetch remote databases;
 * known URLs rebuild from the current SQLite snapshot only.
 */
async function callRefreshCacheApi(
  contentType?: string,
  domain?: string,
): Promise<{ ok: boolean; knownUrlCount?: number; error?: string }> {
  try {
    const url = `http://127.0.0.1:${MAIN_SERVER_PORT}/api/content/refresh-cache`;
    const res = await fetch(url, {
      method: "POST",
      headers: internalHeaders(undefined, { site: domain }),
      body: JSON.stringify(contentType ? { contentType } : {}),
    });
    const data = await res.json() as { knownUrlCount?: number; error?: string };
    if (!res.ok) {
      return { ok: false, error: data.error || `HTTP ${res.status}` };
    }
    return { ok: true, knownUrlCount: data.knownUrlCount };
  } catch {
    return { ok: false, error: "refresh-cache request failed" };
  }
}

async function callRenameSlugApi(
  params: {
    contentType: string;
    folderSlug: string;
    locale: string;
    newSlug: string;
    createRedirect?: boolean;
    enforceRedirectPolicy?: boolean;
  },
  mcpToken?: string,
  domain?: string,
): Promise<{ ok: true; data: Record<string, unknown> } | { ok: false; error: McpTextResult }> {
  try {
    const url = `http://127.0.0.1:${MAIN_SERVER_PORT}/api/content/rename-slug`;
    const res = await fetch(url, {
      method: "POST",
      headers: internalHeaders(mcpToken, { site: domain }),
      body: JSON.stringify(params),
    });
    const data = await res.json() as Record<string, unknown>;
    if (!res.ok) {
      const { error, ...details } = data;
      if (data.code === "live_ads_point_to_old_url") {
        return {
          ok: false,
          error: actionRequired(
            {
              success: false,
              action_required: "create_redirect_required",
              code: "live_ads_point_to_old_url",
              message: (error as string) || "Live ads point to the old URL; rename only with a redirect.",
              old_url: data.old_url,
              ads: data.ads ?? [],
              paused_ads: data.paused_ads ?? [],
              warnings: [
                {
                  code: "live_ads_point_to_old_url",
                  message:
                    "Nothing was written. Renaming without a redirect would send paid traffic to a missing page. There is no override: rename with create_redirect: true, or staff pause/move the ads in Meta/Google first.",
                },
              ],
            },
            [
              {
                tool: "update_fields",
                priority: "required",
                reason: "Retry the live slug rename with a redirect so the ads keep working.",
                args_hint: {
                  contentType: params.contentType,
                  slug: params.folderSlug,
                  locale: params.locale,
                  confirm_live_edit: true,
                  create_redirect: true,
                  updates: [{ field_path: "slug", value: params.newSlug }],
                },
              },
            ],
          ),
        };
      }
      return {
        ok: false,
        error: fail(
          (error as string) || `Server error: ${res.status}`,
          Object.keys(details).length > 0 ? details : undefined,
        ),
      };
    }
    return { ok: true, data };
  } catch (e) {
    return { ok: false, error: fail(`Failed to call rename-slug API: ${(e as Error).message}`) };
  }
}

/** MCP GitHub: local YAML is already written; missing commitSha is not a write failure. */
const GITHUB_COMMIT_TOOL_BLURB =
  "GitHub: local YAML is written first; push is queued for auto-commit (or one batched commit if auto-commit is off). " +
  "Missing commitSha is not a write failure — do not retry this mutate.";

/**
 * Queue (or batch-commit) files via POST /api/github/commit { queue: true, files }.
 * One request per tool call — never parallel Contents API PUTs (GitHub 409).
 */
async function callCommitFilesApi(
  files: string[],
  message: string,
  mcpToken?: string,
  domain?: string
): Promise<{ commitSha?: string; queued?: boolean; warning?: string; connectRequired?: boolean }> {
  if (files.length === 0) return {};
  try {
    const url = `http://127.0.0.1:${MAIN_SERVER_PORT}/api/github/commit`;
    const author = mcpToken ? getTokenUsername(mcpToken) : undefined;
    const res = await fetch(url, {
      method: "POST",
      headers: internalHeaders(mcpToken, { site: domain }),
      body: JSON.stringify({
        queue: true,
        files,
        message,
        ...(author ? { author } : {}),
      }),
    });
    const data = (await res.json()) as Record<string, unknown>;
    if (res.status === 403 || data.code === "github_connect_required") {
      return {
        connectRequired: true,
        warning:
          (data.error as string) ||
          "GitHub Connect required for production commits. Staff must Connect GitHub in DebugBubble first.",
      };
    }
    if (res.status === 202 || data.queued) {
      return { queued: true };
    }
    if (res.ok && (data.success || data.commitHash)) {
      return { commitSha: (data.commitHash || data.commitSha) as string | undefined };
    }
    return { warning: `File written to disk but GitHub commit failed: ${(data.error as string) || `HTTP ${res.status}`}` };
  } catch (e) {
    return { warning: `File written to disk but GitHub commit failed: ${(e as Error).message}` };
  }
}

function githubCommitWarning(result: {
  queued?: boolean;
  warning?: string;
  connectRequired?: boolean;
}): McpWarning | undefined {
  if (result.connectRequired) {
    return {
      code: "github_connect_required",
      message:
        result.warning ||
        "Production commits need GitHub Connect by this BreatheCode user (DebugBubble → Connect). Connect does not replace env GITHUB_TOKEN used for pulls. Status: GET /api/github/user-connection.",
    };
  }
  if (result.queued) {
    return {
      code: "github_commit_queued",
      message:
        "Local YAML is written. GitHub push is queued for auto-commit (not on GitHub yet). " +
        "Missing commitSha is not a write failure — do not retry this mutate.",
    };
  }
  if (result.warning) {
    return { code: "github_commit_failed", message: result.warning };
  }
  return undefined;
}

/**
 * Check whether a file has a remote conflict before writing it.
 * Returns conflict info (including remote content) if a conflict is detected,
 * or null if it's safe to proceed.
 */
async function checkRemoteConflict(
  filePath: string,
  domain?: string,
  mcpToken?: string,
): Promise<{ conflict: true; remoteContent: string } | { conflict: false }> {
  try {
    const url = `http://127.0.0.1:${MAIN_SERVER_PORT}/api/github/file-status?file=${encodeURIComponent(filePath)}`;
    const res = await fetch(url, {
      headers: internalHeaders(mcpToken, { site: domain, omitJsonContentType: true }),
    });
    if (!res.ok) return { conflict: false };
    const data = await res.json() as {
      hasConflict?: boolean;
      remoteContent?: string;
    };
    if (data.hasConflict && typeof data.remoteContent === "string") {
      return { conflict: true, remoteContent: data.remoteContent };
    }
    return { conflict: false };
  } catch {
    return { conflict: false };
  }
}

/** Build a structured conflict error including both remote and intended content. */
function conflictError(opts: {
  relativePath: string;
  remoteContent: string;
  intendedContent: string;
  intendedChange?: Record<string, unknown>;
}): McpTextResult {
  return {
    content: [{
      type: "text",
      text: JSON.stringify({
        error: "conflict",
        message:
          `Remote conflict detected on ${opts.relativePath}. ` +
          "The remote has been modified since the last pull. " +
          "Merge remoteContent with intendedContent and retry.",
        conflictedFile: opts.relativePath,
        remoteContent: opts.remoteContent,
        intendedContent: opts.intendedContent,
        ...(opts.intendedChange ? { intendedChange: opts.intendedChange } : {}),
      }, null, 2),
    }],
    isError: true,
  };
}

// ── Validation cache reader ──────────────────────────────────────────────────

const VALIDATION_CACHE_PATH = path.join(
  process.cwd(), "4geeks-com", "validation-cache.json"
);


interface ValidationIssueActorRef {
  type: "ui" | "mcp";
  client?: string;
  model?: string;
}

interface MappedValidationIssue {
  id?: string;
  code: string;
  message: string;
  severity: "error" | "warning";
  category: string;
  validator?: string;
  file?: string;
  suggestion?: string;
  help?: { title: string; summary?: string; incomplete?: boolean };
  next_actions?: Array<{ tool: string; reason: string; priority?: string }>;
  staff_context?: string;
  completedBy?: string;
  completedAt?: string;
  completedActor?: ValidationIssueActorRef;
  completedReport?: string;
  claimedBy?: string;
  claimedAt?: string;
  expiresAt?: string;
  claimedActor?: ValidationIssueActorRef;
  claimReport?: string;
  prior_attempts?: Array<{
    by: string;
    claimedBy?: string;
    at: string;
    reason: "released" | "ttl_expired" | "complete_rejected_still_open";
    report?: string;
    claimedAt?: string;
    claimReport?: string;
    actor?: ValidationIssueActorRef;
  }>;
}

type CachedValidationIssuesSplit = {
  open: MappedValidationIssue[];
  claimed: MappedValidationIssue[];
  completed: MappedValidationIssue[];
  validation_pending: boolean;
};

/**
 * Read cached validation issues for a page URL from validation-cache.json.
 * Soft-completed → completed; active claims by others → claimed;
 * open work queue → open (includes own claims when viewerAuthor matches).
 */
function getCachedValidationIssues(
  url: string,
  categoryFilter?: string[],
  contentPath?: string,
  viewerAuthor?: string,
): CachedValidationIssuesSplit {
  const empty: CachedValidationIssuesSplit = {
    open: [],
    claimed: [],
    completed: [],
    validation_pending: false,
  };
  const cachePath = contentPath
    ? path.join(contentPath, "validation-cache.json")
    : VALIDATION_CACHE_PATH;
  try {
    if (!fs.existsSync(cachePath)) return empty;
    const raw = fs.readFileSync(cachePath, "utf-8");
    const cache = JSON.parse(raw) as {
      pages?: Record<string, {
        errors: Array<{ type?: string; code: string; message: string; category?: string; file?: string; suggestion?: string; validator?: string }>;
        warnings: Array<{ type?: string; code: string; message: string; category?: string; file?: string; suggestion?: string; validator?: string }>;
      }>;
      issues?: Record<string, {
        code: string;
        severity: string;
        message: string;
        category?: string;
        file?: string;
        suggestion?: string;
        validator?: string;
      }>;
      indexes?: { byUrl?: Record<string, string>; byEntry?: Record<string, string[]> };
      runMeta?: { byEntry?: Record<string, { dirty?: boolean }> };
      completions?: Record<string, { completedBy: string; completedAt: string; actor?: ValidationIssueActorRef; report?: string }>;
      claims?: Record<string, { claimedBy: string; claimedAt: string; expiresAt: string; actor?: ValidationIssueActorRef; report?: string }>;
      attempts?: Record<
        string,
        Array<{
          by: string;
          claimedBy?: string;
          at: string;
          reason: "released" | "ttl_expired" | "complete_rejected_still_open";
          report?: string;
          claimedAt?: string;
          claimReport?: string;
          actor?: ValidationIssueActorRef;
        }>
      >;
    };

    const completions = cache.completions ?? {};
    const claims = cache.claims ?? {};
    const attemptsMap = cache.attempts ?? {};
    const now = Date.now();
    let validation_pending = false;
    let all: MappedValidationIssue[] = [];
    if (cache.issues && cache.indexes) {
      const entryKey = cache.indexes.byUrl?.[url];
      validation_pending = Boolean(entryKey && cache.runMeta?.byEntry?.[entryKey]?.dirty);
      const ids = entryKey ? cache.indexes.byEntry?.[entryKey] ?? [] : [];
      for (const id of ids) {
        const issue = cache.issues[id];
        if (!issue || issue.severity === "info") continue;
        const completion = completions[id];
        const claim = claims[id];
        const claimActive =
          claim && new Date(claim.expiresAt).getTime() > now ? claim : undefined;
        const priorAttempts = attemptsMap[id];
        const enriched = enrichIssueCatalogFields({
          validator: issue.validator,
          code: issue.code,
          instanceSuggestion: issue.suggestion,
          contentRoot: contentPath,
        });
        all.push({
          id,
          code: issue.code,
          message: issue.message,
          severity: issue.severity === "error" ? "error" : "warning",
          category: issue.category ?? "other",
          ...(issue.validator ? { validator: issue.validator } : {}),
          ...(issue.file ? { file: issue.file } : {}),
          ...(enriched.suggestion ? { suggestion: enriched.suggestion } : {}),
          ...(enriched.help ? { help: enriched.help } : {}),
          ...(enriched.next_actions?.length ? { next_actions: enriched.next_actions } : {}),
          ...(enriched.staff_context ? { staff_context: enriched.staff_context } : {}),
          ...(completion
            ? {
                completedBy: completion.completedBy,
                completedAt: completion.completedAt,
                ...(completion.actor ? { completedActor: completion.actor } : {}),
                ...(completion.report ? { completedReport: completion.report } : {}),
              }
            : {}),
          ...(claimActive
            ? {
                claimedBy: claimActive.claimedBy,
                claimedAt: claimActive.claimedAt,
                expiresAt: claimActive.expiresAt,
                ...(claimActive.actor ? { claimedActor: claimActive.actor } : {}),
                ...(claimActive.report ? { claimReport: claimActive.report } : {}),
              }
            : {}),
          ...(priorAttempts && priorAttempts.length > 0
            ? { prior_attempts: priorAttempts }
            : {}),
        });
      }
    } else {
      const entry = cache.pages?.[url];
      if (!entry) return empty;
      all = [
        ...(entry.errors ?? []).map(e => {
          const enriched = enrichIssueCatalogFields({
            validator: e.validator,
            code: e.code,
            instanceSuggestion: e.suggestion,
            contentRoot: contentPath,
          });
          return {
            code: e.code,
            message: e.message,
            severity: "error" as const,
            category: e.category ?? "other",
            ...(e.validator ? { validator: e.validator } : {}),
            ...(e.file ? { file: e.file } : {}),
            ...(enriched.suggestion ? { suggestion: enriched.suggestion } : {}),
            ...(enriched.help ? { help: enriched.help } : {}),
            ...(enriched.next_actions?.length ? { next_actions: enriched.next_actions } : {}),
            ...(enriched.staff_context ? { staff_context: enriched.staff_context } : {}),
          };
        }),
        ...(entry.warnings ?? []).map(w => {
          const enriched = enrichIssueCatalogFields({
            validator: w.validator,
            code: w.code,
            instanceSuggestion: w.suggestion,
            contentRoot: contentPath,
          });
          return {
            code: w.code,
            message: w.message,
            severity: "warning" as const,
            category: w.category ?? "other",
            ...(w.validator ? { validator: w.validator } : {}),
            ...(w.file ? { file: w.file } : {}),
            ...(enriched.suggestion ? { suggestion: enriched.suggestion } : {}),
            ...(enriched.help ? { help: enriched.help } : {}),
            ...(enriched.next_actions?.length ? { next_actions: enriched.next_actions } : {}),
            ...(enriched.staff_context ? { staff_context: enriched.staff_context } : {}),
          };
        }),
      ];
    }

    if (categoryFilter && categoryFilter.length > 0) {
      const catSet = new Set(categoryFilter);
      all = all.filter(i => catSet.has(i.category));
    }

    const open: MappedValidationIssue[] = [];
    const claimed: MappedValidationIssue[] = [];
    const completed: MappedValidationIssue[] = [];
    for (const issue of all) {
      if (issue.completedBy) {
        completed.push(issue);
        continue;
      }
      if (issue.claimedBy && issue.claimedBy !== viewerAuthor) {
        claimed.push(issue);
        continue;
      }
      open.push(issue);
    }
    return { open, claimed, completed, validation_pending };
  } catch {
    return empty;
  }
}

function mcpViewerAuthor(mcpToken?: string): string | undefined {
  if (!mcpToken) return undefined;
  return getTokenUsername(mcpToken) || undefined;
}

/** Author string for content_file_written events (username when known, else "mcp"). */
function mcpWriteAuthor(mcpToken?: string): string {
  return getTokenUsername(mcpToken ?? "") || "mcp";
}

const diagnosticsIssueListParams = {
  open_issues_limit: z
    .number()
    .optional()
    .describe(
      "Max rows to return in the selected diagnostics work-queue page (default 50, max 50). Paginates the issue list only — not job history.",
    ),
  open_issues_offset: z
    .number()
    .optional()
    .describe(
      "Offset into the ranked work-queue list (default 0). Use open_issues_next_offset from a prior response to fetch the next page.",
    ),
  issue_status: z
    .enum(["open", "claimed", "completed", "all"])
    .optional()
    .describe(
      "Work-queue membership filter (default open). open = incomplete + unclaimed, or claimed by you; claimed = other-author claims only; completed = soft-completed only; all = three sibling arrays (open_issues + claimed_issues + completed_issues) with status on every row. Soft-completed and other-author claims never occupy default open_issues slots.",
    ),
  severity: z
    .enum(["error", "warning"])
    .optional()
    .describe("Filter the diagnostics work queue by severity."),
  category: z.string().optional().describe("Filter the diagnostics work queue by a single category (e.g. seo)."),
  codes: z
    .array(z.string())
    .optional()
    .describe("Filter the diagnostics work queue to these issue codes."),
};

type DiagnosticsIssueListArgs = {
  open_issues_limit?: number;
  open_issues_offset?: number;
  issue_status?: "open" | "claimed" | "completed" | "all";
  severity?: "error" | "warning";
  category?: string;
  codes?: string[];
};

async function fetchCacheIssueRowsForQueue(
  domain: string | undefined,
  filters: { severity?: string; category?: string; code?: string; includeCompleted?: boolean },
): Promise<{ rows: ReturnType<typeof cacheIssueRowsToQueueInput>; ok: boolean }> {
  const params = new URLSearchParams();
  if (filters.severity) params.set("severity", filters.severity);
  if (filters.category) params.set("category", filters.category);
  if (filters.code) params.set("code", filters.code);
  if (filters.includeCompleted) params.set("includeCompleted", "true");
  const qs = params.toString() ? `?${params.toString()}` : "";
  try {
    const res = await fetch(
      `http://127.0.0.1:${MAIN_SERVER_PORT}/api/validation/cache-issues${qs}`,
      { headers: internalHeaders(undefined, { site: domain }) },
    );
    if (!res.ok) return { rows: [], ok: false };
    const data = (await res.json()) as { issues?: unknown[] };
    if (!Array.isArray(data.issues)) return { rows: [], ok: false };
    return {
      rows: cacheIssueRowsToQueueInput(
        data.issues as Parameters<typeof cacheIssueRowsToQueueInput>[0],
      ),
      ok: true,
    };
  } catch {
    return { rows: [], ok: false };
  }
}

function urlsFromIssuesBySlug(issuesBySlug: unknown): string[] {
  if (!issuesBySlug || typeof issuesBySlug !== "object") return [];
  const urls: string[] = [];
  for (const list of Object.values(issuesBySlug as Record<string, unknown>)) {
    if (!Array.isArray(list)) continue;
    for (const issue of list) {
      const u = (issue as { url?: string })?.url;
      if (typeof u === "string" && u) urls.push(u);
    }
  }
  return urls;
}

async function resolveDiagnosticsIssueQueue(opts: {
  domain?: string;
  issueList: DiagnosticsIssueListArgs;
  slugs?: string[];
  categories?: string[];
  /** Prefer these URLs when mid-run partial (intersect with cache rows). */
  partialUrls?: string[];
  /** Fallback when cache-issues fetch fails. */
  issuesBySlugFallback?: unknown;
  /** MCP caller author — own claims stay in open_issues. */
  viewerAuthor?: string;
}): Promise<{
  queue: DiagnosticsIssueQueueResult;
  warnings: McpWarning[];
}> {
  const codeFilter =
    opts.issueList.codes && opts.issueList.codes.length === 1
      ? opts.issueList.codes[0]
      : undefined;
  const categoryFilter =
    opts.issueList.category ??
    (opts.categories?.length === 1 ? opts.categories[0] : undefined);
  const issueStatus = opts.issueList.issue_status ?? "open";
  const includeCompleted = issueStatus === "completed" || issueStatus === "all";
  const fetched = await fetchCacheIssueRowsForQueue(opts.domain, {
    severity: opts.issueList.severity,
    category: categoryFilter,
    code: codeFilter,
    includeCompleted,
  });

  let rows = fetched.rows;
  const warnings: McpWarning[] = [];

  if (!fetched.ok) {
    rows = flattenIssuesBySlug(
      (opts.issuesBySlugFallback && typeof opts.issuesBySlugFallback === "object"
        ? opts.issuesBySlugFallback
        : {}) as Parameters<typeof flattenIssuesBySlug>[0],
    );
    warnings.push({
      code: "issues_missing_ids",
      message:
        "Could not load validation-cache issue ids (cache-issues). open_issues[] have no id — use get_entry_seo for claimable ids on a chosen slug.",
    });
  }

  const queueOpts: DiagnosticsIssueQueueOptions = {
    open_issues_limit: opts.issueList.open_issues_limit,
    open_issues_offset: opts.issueList.open_issues_offset,
    issue_status: issueStatus,
    viewerAuthor: opts.viewerAuthor,
    severity: opts.issueList.severity,
    category: opts.issueList.category,
    categories: opts.categories,
    codes: opts.issueList.codes,
    slugs: opts.slugs,
    urls: opts.partialUrls,
  };
  if (opts.domain) {
    const site = resolveSiteContext(opts.domain);
    if (site.ok) queueOpts.contentRoot = site.contentPath;
  } else {
    const site = resolveSiteContext(undefined);
    if (site.ok) queueOpts.contentRoot = site.contentPath;
  }
  const queue = buildDiagnosticsIssueQueue(rows, queueOpts);
  return { queue, warnings };
}

export function registerPageTools(
  mcp: McpServer,
  _mcpAuthor?: string,
  mcpToken?: string,
  grants?: CatalogGrant[],
): void {
  // list_sites
  mcp.tool(
    "list_sites",
    "List configured site domains and content folders from sites.yml. " +
    "Call this first in multi-site setups, then pass site (domain) on every other tool. " +
    MULTI_SITE_TOOL_BLURB,
    {},
    async () => {
      try {
        const sites = listMcpSites();
        return {
          content: [{
            type: "text",
            text: JSON.stringify({
              count: sites.length,
              sites,
              hint: sites.length > 1
                ? "Pass site with one of these domains on subsequent tool calls."
                : "Only one site configured; site parameter is optional.",
            }, null, 2),
          }],
        };
      } catch (e) {
        return fail((e as Error).message);
      }
    }
  );


  // agent_session — start/note/summarize (pipeline audit events)
  mcp.tool(
    "agent_session",
    "Prefer bootstrap_agent once per MCP run before start (Claude.ai / Grok / any connector). " +
    "Required on role connectors (/mcp/role/…); optional on non-production plain /mcp (helps staff event trails). " +
    "start requires exact model (provider/model, e.g. claude/sonnet-4.5); if an open session exists for this username+role+client+site, retry with resume:true or force_new:true + report. " +
    "start returns agent_session_id (server-issued; do not pass one on start — any id you pass is ignored with warning start_ignores_agent_session_id; name a batch with label) — required on every mutating tool. " +
    "note/summarize require agent_session_id + report (min 80 chars). " +
    "summarize closes the run for the staff banner (last summarize wins). " +
    "Reports are staff-readable: for copy you set, list plain values (Title: …); no JSON/YAML dumps. " +
    "After writes, follow agent conventions from bootstrap_agent (skill.content) for human-facing replies. " +
    "Does not write YAML. Prefer write/issue report for per-change notes; use summarize once at end.",
    {
      action: z.enum(["start", "note", "summarize"]).describe("start | note | summarize"),
      agent_session_id: z
        .string()
        .optional()
        .describe("Omit on start. Required for note/summarize: the agent_session_id returned by start."),
      label: z
        .string()
        .optional()
        .describe("Optional short label on start (e.g. Fix blog SEO batch). Use it to name a batch of work."),
      report: z
        .string()
        .optional()
        .describe(AGENT_REPORT_SESSION_DESC + " Required for note/summarize and for force_new on start."),
      site: z.string().optional().describe(SITE_PARAM_DESC),
      model: z
        .string()
        .optional()
        .describe("Required on start: exact provider/model (e.g. claude/sonnet-4.5). Ignored on resume (frozen)."),
      resume: z
        .boolean()
        .optional()
        .describe("On start: continue the open session for this username+role+client+site (same model)."),
      force_new: z
        .boolean()
        .optional()
        .describe("On start: abandon the open session (requires report) and start fresh with model."),
    },
    async ({ action, agent_session_id, label, report, site, model, resume, force_new }) => {
      const siteResult = resolveSiteContext(site);
      if (!siteResult.ok) return siteFailResult(siteResult.error);
      const { domain } = siteResult;
      try {
        const url = `http://127.0.0.1:${MAIN_SERVER_PORT}/api/admin/agent-sessions/checkpoint`;
        const res = await fetch(url, {
          method: "POST",
          headers: internalHeaders(mcpToken, {
            agentSessionId: action === "start" ? undefined : agent_session_id,
            site: domain,
            ...(model && isExactAgentModel(model) ? { model } : {}),
          }),
          body: JSON.stringify({
            action,
            site: siteResult.contentFolder,
            ...(agent_session_id ? { agent_session_id } : {}),
            ...(label ? { label } : {}),
            ...(report ? { report } : {}),
            ...(model ? { model } : {}),
            ...(resume === true ? { resume: true } : {}),
            ...(force_new === true ? { force_new: true } : {}),
          }),
        });
        const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
        if (!res.ok) {
          const code = typeof data.code === "string" ? data.code : "agent_session_failed";
          if (data.action_required === "session_conflict" || code === "session_conflict") {
            return actionRequired(
              {
                success: false,
                action_required: "session_conflict",
                code: "session_conflict",
                message: String(data.message ?? data.error ?? "Open session conflict"),
                agent_session_id: data.agent_session_id,
                model: data.model,
                label: data.label,
                last_activity_at: data.last_activity_at,
              },
              [
                {
                  tool: "agent_session",
                  priority: "required",
                  reason: "Retry with resume:true to continue, or force_new:true + report to abandon.",
                  args_hint: {
                    action: "start",
                    resume: true,
                    agent_session_id: data.agent_session_id,
                  },
                },
              ],
            );
          }
          if (code === "exact_model_required" || data.action_required === "exact_model_required") {
            return actionRequired(
              {
                success: false,
                action_required: "exact_model_required",
                code: "exact_model_required",
                message: String(data.error ?? "Exact model required on start"),
              },
              [
                {
                  tool: "agent_session",
                  priority: "required",
                  reason: "Pass model as provider/model (e.g. claude/sonnet-4.5).",
                  args_hint: { action: "start", model: "provider/model" },
                },
              ],
            );
          }
          if (code === "session_unknown" || data.action_required === "start") {
            return actionRequired(
              {
                success: false,
                action_required: "start",
                code: "session_unknown",
                message: String(data.error ?? "Unknown agent_session_id — call start first"),
              },
              [
                {
                  tool: "agent_session",
                  reason: "Start a session, then retry note/summarize with the returned agent_session_id.",
                  priority: "required",
                  args_hint: { action: "start", model: "provider/model" },
                },
              ],
            );
          }
          if (code === "report_required" || code === "report_too_short") {
            return actionRequired(
              {
                success: false,
                action_required: "report_required",
                code,
                message: String(data.error ?? "report required (min 80 characters)"),
              },
              [],
            );
          }
          return fail(String(data.error ?? `agent_session failed (${res.status})`), { code });
        }
        const sid =
          action === "start"
            ? typeof data.agent_session_id === "string"
              ? data.agent_session_id.trim()
              : ""
            : String(data.agent_session_id ?? agent_session_id ?? "");
        if (action === "start" && !isServerAgentSessionId(sid)) {
          return fail("agent_session start did not return a server-issued agent_session_id — retry start", {
            code: "agent_session_failed",
          });
        }
        const serverWarnings = Array.isArray(data.warnings)
          ? (data.warnings as Array<{ code?: unknown; message?: unknown }>)
              .filter((w) => typeof w?.code === "string" && typeof w?.message === "string")
              .map((w) => ({ code: String(w.code), message: String(w.message) }))
          : [];
        const sessionModel =
          (typeof data.model === "string" && data.model.trim()) ||
          (model && isExactAgentModel(model) ? model.trim() : "");
        if (action === "start" && sid && sessionModel) {
          const abandoned =
            typeof data.abandoned_session_id === "string"
              ? data.abandoned_session_id.trim()
              : "";
          if (abandoned) dropAgentSession(abandoned);
          registerAgentSession({
            agentSessionId: sid,
            model: sessionModel,
            username: getTokenUsername(mcpToken ?? "") || "mcp",
            role: getActiveRoleId()?.trim() || "",
            client: normalizeMcpClientName(getTokenClientName(mcpToken ?? "")),
            site: siteResult.contentFolder,
          });
        }
        if (action === "summarize" && sid) {
          dropAgentSession(sid);
        }
        return ok(
          {
            action,
            agent_session_id: sid,
            model: sessionModel || null,
            resumed: data.resumed === true,
            event_id: data.event_id ?? null,
            message:
              action === "start"
                ? data.resumed === true
                  ? "Session resumed. Pass agent_session_id on mutating tools; call summarize when done."
                  : "Session started. Prefer bootstrap_agent once per MCP run before start if you have not already. Pass agent_session_id on mutating tools; call summarize when done. Follow bootstrap conventions (skill.content) for human-facing replies."
                : action === "summarize"
                  ? "Session summarized for staff banner."
                  : "Session note recorded.",
          },
          {
            warnings: serverWarnings,
            side_effects: [
              {
                kind: "pipeline_event",
                summary:
                  action === "start" && data.resumed === true
                    ? "Resumed existing agent session (no new start event)"
                    : `Emitted agent_session_${action === "start" ? "started" : action === "note" ? "note" : "summarized"}`,
              },
            ],
            next_actions:
              action === "start"
                ? [
                    {
                      tool: "update_fields",
                      reason: "Pass agent_session_id on content mutates.",
                      priority: "recommended",
                      args_hint: { agent_session_id: sid },
                    },
                  ]
                : [],
          },
        );
      } catch (e) {
        return fail((e as Error).message);
      }
    },
  );


  // list_entries
  mcp.tool(
    "list_entries",
    "Unified entry inventory for every content type (static YAML and catalog/DB-sourced alike — cache + overrides resolve the same way site cards do). " +
    "Without contentType: returns per-type counts (type_stats) plus next_actions to narrow — does not dump a combined entry feed. " +
    "With contentType: paginated one row per page: entry_id (page ID = folder; stable), slug (default-language address), locale_slugs { locale: address }, locales, urls. " +
    "Every entry tool accepts entry_id or any locale_slugs value (any spelling); a language's slug serves that language. " +
    "Optional detail:true adds safe non-body scalars (never full content/readme). " +
    "Optional filters (AND, entry mode): locale (strict — slug must have that locale), slugs, search, " +
    "funnel_stage / funnel_product / is_money_page (overlay _common.yml funnel; missing file = untagged). " +
    "refresh_tier (fast|medium|evergreen|unset) filters via seo-index inventory only — pages with a YAML tier but no keyword/cluster signal are omitted; zero matches returns an empty list (not the unfiltered catalog). " +
    "is_money_page + conflicting funnel_stage fails. Funnel-filtered rows include funnel + is_money_page + stage_missing. " +
    "Create/delete of catalog-sourced identities still blocked — see get_content_type_info create_via. " +
    MULTI_SITE_TOOL_BLURB + " Requires content_view.",
    {
      contentType: z.string().optional().describe("Restrict to one content type for entry rows, e.g. 'program', 'blog', or 'interactive-exercise'. Omit for type_stats."),
      locale: z.string().optional().describe("Only return entries that have this locale available, e.g. 'en' or 'es'"),
      slugs: z.array(z.string()).optional().describe("Restrict to these pages: page IDs or any language's address, any spelling"),
      search: z.string().optional().describe("Substring match against the page ID, every language's address (any spelling) and title"),
      page: z.number().int().positive().optional().describe("Entry-mode page (default 1)"),
      limit: z.number().int().positive().max(200).optional().describe("Entry-mode page size (default 50, max 200)"),
      detail: z
        .boolean()
        .optional()
        .describe("When true, include extra non-body scalars (category, tags, …). Default lean."),
      funnel_stage: z
        .enum(FUNNEL_STAGES as unknown as [string, ...string[]])
        .optional()
        .describe("Exact match on overlay _common.yml funnel.stage"),
      funnel_product: z
        .string()
        .optional()
        .describe("Page effective funnel.products includes this SKU (or all); program pages always include self"),
      is_money_page: z
        .boolean()
        .optional()
        .describe("true = funnel.stage is decision (BOFU money pages); false = not decision (includes untagged)"),
      refresh_tier: z
        .enum(["fast", "medium", "evergreen", "unset"])
        .optional()
        .describe(
          "Filter by seo-index refresh_tier (fact-staleness). unset = inventory row with missing/null tier. Zero matches → empty list (does not fall back to unfiltered). Not GSC traffic decay.",
        ),
      site: z.string().optional().describe(SITE_PARAM_DESC),
    },
    async ({
      contentType,
      locale,
      slugs,
      search,
      page: pageRaw,
      limit: limitRaw,
      detail,
      funnel_stage: funnelStage,
      funnel_product: funnelProduct,
      is_money_page: isMoneyPage,
      refresh_tier: refreshTierFilter,
      site,
    }) => {
      const viewDenied = await denyUnlessContentView(mcpToken, contentType, grants);
      if (viewDenied) return viewDenied;
      const siteResult = resolveSiteContext(site);
      if (!siteResult.ok) {
        return siteFailResult(siteResult.error, "list_entries", {
          contentType,
          locale,
          slugs,
          search,
          funnel_stage: funnelStage,
          funnel_product: funnelProduct,
          is_money_page: isMoneyPage,
        });
      }
      const { contentPath, contentFolder, domain } = siteResult;
      const funnelFilters = {
        funnel_stage: funnelStage,
        funnel_product: funnelProduct,
        is_money_page: isMoneyPage,
      };
      const useFunnel = hasAnyFunnelFilter(funnelFilters);
      if (useFunnel) {
        const conflict = assertFunnelFilterConflict(funnelFilters);
        if (!conflict.ok) {
          return fail(conflict.error, { code: conflict.code });
        }
      }

      const configs = loadContentTypes(contentPath);
      const allowedTypes = grants ? visibleContentTypes(grants) : null;
      const allTypeNames = Object.keys(configs).sort();
      const visibleTypeNames = allowedTypes
        ? allTypeNames.filter((t) => allowedTypes.has(t))
        : allTypeNames;

      const fetchItems = createDefaultFetchItems(MAIN_SERVER_PORT, internalHeaders(mcpToken, { site: domain }));

      // Stats mode — no contentType
      if (!contentType) {
        const { types, failed_types, total_entries } = await collectTypeStats({
          contentTypes: visibleTypeNames,
          domain,
          fetchItems,
        });
        const warnings: McpWarning[] = [
          {
            code: "list_entries_type_stats",
            message:
              "No contentType: returning per-type counts only. Pass contentType (and optional locale/search/funnel filters) to list entry rows.",
          },
        ];
        const next_actions: NextAction[] = [
          {
            tool: "list_entries",
            args_hint: {
              contentType: types[0]?.contentType ?? visibleTypeNames[0] ?? "blog",
              locale: locale ?? "en",
            },
            reason: "List paginated entries for one content type",
          },
        ];
        if (failed_types.length > 0) {
          warnings.push({
            code: "catalog_partial_failure",
            message: `Failed to load counts for ${failed_types.length} type(s): ${failed_types
              .map((f) => f.contentType)
              .join(", ")}. Other types are included. Retry list_entries with that contentType.`,
          });
          for (const f of failed_types.slice(0, 5)) {
            next_actions.push({
              tool: "list_entries",
              args_hint: { contentType: f.contentType },
              reason: `Retry inventory for failed type ${f.contentType}`,
            });
          }
        }
        if (useFunnel) {
          warnings.push({
            code: "funnel_needs_content_type",
            message:
              "Funnel filters apply in entry mode only. Pass contentType to filter by funnel.stage / money page / product.",
          });
        }
        return ok(
          {
            message: `list_entries type_stats (${types.length} type(s), ${total_entries} listing row(s)${failed_types.length ? `, ${failed_types.length} failed` : ""})`,
            mode: "type_stats",
            types,
            total_entries,
            ...(failed_types.length ? { failed_types } : {}),
          },
          { warnings, next_actions },
        );
      }

      if (!configs[contentType]) {
        return fail(
          `Unknown contentType '${contentType}'. Known: ${visibleTypeNames.join(", ") || allTypeNames.join(", ")}`,
        );
      }
      if (allowedTypes && !allowedTypes.has(contentType)) {
        return denyResponse("content_view", contentType);
      }

      const page = clampListPage(pageRaw);
      const limit = clampListLimit(limitRaw);

      const warnings: McpWarning[] = [
        {
          code: "listing_vs_page_overrides",
          message:
            "List rows match site card resolve (cache + DB overrides). Page-only field_overrides are not applied here — use get_entry_fields for effective page fields.",
        },
      ];
      const next_actions: NextAction[] = [];

      let effectiveSlugs = slugs;
      if (refreshTierFilter) {
        try {
          const index = loadSeoIndex(contentPath);
          const matchedSlugs = new Set<string>();
          for (const row of Object.values(index.entries)) {
            if (row.content_type !== contentType) continue;
            if (locale && row.locale !== locale) continue;
            const tier = row.refresh_tier ?? null;
            const ok =
              refreshTierFilter === "unset" ? tier == null : tier === refreshTierFilter;
            if (ok) matchedSlugs.add(row.slug);
          }
          if (slugs?.length) {
            effectiveSlugs = slugs.filter((s) => matchedSlugs.has(s));
          } else {
            effectiveSlugs = [...matchedSlugs];
          }
          warnings.push({
            code: "refresh_tier_inventory_only",
            message:
              "refresh_tier filter uses seo-index only. Pages with a YAML tier but no keyword/cluster signal are omitted until they are in inventory.",
          });
        } catch {
          warnings.push({
            code: "seo_index_unavailable",
            message:
              "seo-index.json could not be loaded — refresh_tier filter returned no rows. Rebuild the SEO index and retry.",
          });
          effectiveSlugs = [];
        }
      }

      const resolved = await resolveEntryList({
        contentType,
        domain,
        contentPath,
        contentFolder,
        locale,
        slugs: effectiveSlugs,
        search,
        funnelFilters: useFunnel ? funnelFilters : undefined,
        page,
        limit,
        detail: !!detail,
        fetchItems,
      });
      if (!resolved.ok) {
        return fail(resolved.error, { code: "catalog_unreachable" });
      }

      if (useFunnel) {
        warnings.push(
          {
            code: "money_page_is_decision",
            message:
              "is_money_page / money inventory means funnel.stage === \"decision\" (BOFU). No separate YAML money_page field.",
          },
          {
            code: "inventory_vs_product_journey",
            message:
              "list_entries money/stage inventory uses overlay _common.yml tags. get_product_funnel always pins the product page as the decision step even when untagged. See explain_site topic funnel.",
          },
        );
        next_actions.push({
          tool: "explain_site",
          args_hint: { topic: "funnel" },
          reason: "Stage / money-page inventory vs product journey semantics",
        });
      }
      if (resolved.has_more) {
        next_actions.push({
          tool: "list_entries",
          args_hint: {
            contentType,
            locale,
            page: resolved.page + 1,
            limit: resolved.limit,
            ...(detail ? { detail: true } : {}),
            ...(search ? { search } : {}),
            ...(funnelStage ? { funnel_stage: funnelStage } : {}),
            ...(funnelProduct ? { funnel_product: funnelProduct } : {}),
            ...(isMoneyPage !== undefined ? { is_money_page: isMoneyPage } : {}),
            ...(refreshTierFilter ? { refresh_tier: refreshTierFilter } : {}),
          },
          reason: "Fetch next page of entries",
        });
      }

      return ok(
        {
          message: `list_entries entries for ${contentType} (${resolved.count} of ${resolved.total})`,
          mode: "entries",
          layout_owner: isSharedLayoutConfig(configs[contentType]) ? "shared_template" : "entry",
          layout_owner_note:
            "Type default only. Detached rows of shared_template types own their sections (entry) — confirm per entry with get_entry_content.",
          count: resolved.count,
          total: resolved.total,
          page: resolved.page,
          limit: resolved.limit,
          has_more: resolved.has_more,
          entries: resolved.entries,
        },
        { warnings, next_actions },
      );
    },
  );

  mcp.tool(
    "refresh_content_index",
    "Rebuild in-memory URL routing and related caches from disk after content writes. " +
    "Use when a write succeeded on disk but a new URL is still not resolving. " +
    MULTI_SITE_TOOL_BLURB,
    {
      contentType: z.string().optional().describe("Optional content type hint for refresh scope."),
      site: z.string().optional().describe(SITE_PARAM_DESC),
    },
    async ({ contentType, site }) => {
      const siteResult = resolveSiteContext(site);
      if (!siteResult.ok) return siteFailResult(siteResult.error, "refresh_content_index", { contentType });
      const refresh = await callRefreshCacheApi(contentType, siteResult.domain);
      if (!refresh.ok) {
        return fail(`Failed to refresh content index: ${refresh.error || "unknown error"}`);
      }
      return ok({
        success: true,
        message: "Content index refreshed.",
        ...(refresh.knownUrlCount !== undefined ? { known_url_count: refresh.knownUrlCount } : {}),
      });
    },
  );

  // ── Shared resolution helper used by get_entry_content and get_entry_seo ──────

  type PagePayload = {
    contentType: string;
    slug: string;
    locale: string;
    locales: string[];
    urls?: Record<string, string>;
    data: Record<string, unknown>;
    /** The entry's source item came from a database copy this old (ms). */
    staleSourceAgeMs?: number;
  };

  type PagePayloadError = { content: [{ type: "text"; text: string }]; isError: true };

  function resolvePagePayload(tool: string, slug: string, locale: string, contentType: string | undefined, contentPath: string): PagePayload | PagePayloadError {
    try {
      assertSafeSegment(slug, "slug");
      assertSafeLocale(locale);
      if (contentType) assertSafeSegment(contentType, "contentType");
    } catch (e) {
      return { content: [{ type: "text", text: (e as Error).message }], isError: true };
    }
    const resolved = resolveContentType(slug, contentType, contentPath);
    if (!resolved) {
      return { content: [{ type: "text", text: `Page not found for slug '${slug}'${contentType ? ` (contentType: ${contentType})` : ""}.${entryNotFoundNote(contentType, contentPath)}` }], isError: true };
    }
    const result = loadPage(resolved.contentType, slug, locale, contentPath);
    if (!result) {
      return missingLocaleFail({
        tool,
        mode: "read",
        contentType: resolved.contentType,
        slug,
        locale,
        contentPath,
        note: entryNotFoundNote(resolved.contentType, contentPath),
      }) as PagePayloadError;
    }

    const pageDir = path.join(contentPath, getDirectory(resolved.contentType, resolved.config), slug);
    const locales = entryLocales(resolved.contentType, slug, contentPath);

    const urlPattern = resolved.config.url_pattern;
    let urls: Record<string, string> | undefined;
    if (urlPattern) {
      const localeSlugByLocale: Record<string, string> = {};
      for (const l of locales) {
        for (const ext of ["yml", "yaml"]) {
          const localeFile = path.join(pageDir, `${l}.${ext}`);
          if (!fs.existsSync(localeFile)) continue;
          try {
            const parsed = safeLoad(fs.readFileSync(localeFile, "utf-8"));
            const candidate = parsed?.slug;
            if (typeof candidate === "string" && candidate.trim()) {
              localeSlugByLocale[l] = candidate.trim();
            }
          } catch {
            // Keep folder slug fallback for malformed locale files.
          }
          break;
        }
      }
      const resolvedUrls: Record<string, string> = {};
      for (const l of locales) {
        const pattern = urlPattern[l] || urlPattern["default"];
        if (!pattern) continue;
        resolvedUrls[l] = pattern.replace(":slug", localeSlugByLocale[l] || slug);
      }
      if (Object.keys(resolvedUrls).length > 0) urls = resolvedUrls;
    }

    return {
      contentType: resolved.contentType,
      slug,
      locale,
      locales,
      ...(urls ? { urls } : {}),
      data: result.data as Record<string, unknown>,
      ...(result.staleSourceAgeMs !== undefined ? { staleSourceAgeMs: result.staleSourceAgeMs } : {}),
    };
  }

  // get_entry_content
  mcp.tool(
    "get_entry_content",
    "Get the merged content of a page (sections, title, and all other top-level YAML keys) without the meta/SEO block. " +
    "Also returns locales (all available locale codes for this page), urls (per-locale resolved paths), and " +
    "validation_issues (open cached validation issues — incomplete and unclaimed, or claimed by you; each with id, code, message, severity, category; may include prior_attempts from earlier releases/TTL). " +
    "claimed_issues (active claims by other authors). " +
    "completed_issues (soft-completed for audit; use update_issue). " +
    "validation_pending (true when an on-save revalidation is still debouncing after a recent write — open lists may lag). " +
    "validation_issues, claimed_issues, and completed_issues are always present (empty arrays if none). " +
    "deprecated_fields_present lists retired fields that still hold a value here ({ field, replaced_by }; [] if none) — keep them, but write new values to replaced_by. " +
    "layout_owner: shared_template (sections come from template.{locale}.yml; edit fields only) or entry (this entry owns its sections); detached: true / is_shared_template: true explain why. " +
    "Merges _common.yml with the locale file. contentType is optional — omit it and the server will auto-detect it from the slug. " +
    "Use get_entry_seo to fetch only the SEO/meta fields. Requires content_view. " +
    "Supply 'variant' to read a draft variant file ({variantSlug}.{locale}.yml) instead of the live locale file.",
    {
      slug: z.string().describe("Page ID (entry_id) or any of its slugs, e.g. 'home' or 'array-vacio-javascript'. A language's slug serves that language unless locale is passed."),
      locale: z.string().default("en").describe("Locale code, e.g. 'en' or 'es'"),
      contentType: z.string().optional().describe("Content type hint (e.g. 'page', 'program'). Omit to auto-detect from slug."),
      variant: z.string().optional().describe("Variant slug to read (e.g. 'draft-v2'). When provided, reads {variantSlug}.{locale}.yml instead of the live locale file."),
      site: z.string().optional().describe(SITE_PARAM_DESC),
    },
    async ({ slug, locale, contentType, variant, site }) => {
      const siteResult = resolveSiteContext(site);
      if (!siteResult.ok) return siteFailResult(siteResult.error);
      const { contentPath } = siteResult;
      try {
        assertSafeSegment(slug, "slug");
        assertSafeLocale(locale);
        if (contentType) assertSafeSegment(contentType, "contentType");
        if (variant) assertSafeSegment(variant, "variant");
      } catch (e) {
        return { content: [{ type: "text", text: (e as Error).message }], isError: true };
      }

      if (variant) {
        const resolved = resolveContentType(slug, contentType, contentPath);
        if (!resolved) {
          return { content: [{ type: "text", text: `Page not found for slug '${slug}'${contentType ? ` (contentType: ${contentType})` : ""}` }], isError: true };
        }
        const viewDenied = await denyUnlessContentView(mcpToken, resolved.contentType, grants);
        if (viewDenied) return viewDenied;
        const result = loadVariantPage(resolved.contentType, slug, locale, variant, contentPath);
        if (!result) {
          return { content: [{ type: "text", text: `Variant '${variant}' not found for page '${slug}' locale '${locale}' (file: ${variant}.${locale}.yml)` }], isError: true };
        }
        const { meta: _meta, ...dataWithoutMeta } = result.data;
        const merged = { ...dataWithoutMeta } as Record<string, unknown>;
        applyPurchasableToRecord(merged, resolved.contentType, slug);
        const deprecated_fields_present = deprecatedFieldsPresent(resolved.config, merged);
        const { layoutInfoForEntry } = await import("../../server/layout-owner.js");
        const layout = layoutInfoForEntry(resolved.contentType, slug, contentPath);
        return { content: [{ type: "text", text: JSON.stringify({ contentType: resolved.contentType, slug, locale, variant, ...layout, ...merged, deprecated_fields_present, validation_issues: [], claimed_issues: [], completed_issues: [], validation_pending: false }, null, 2) }] };
      }

      const payload = resolvePagePayload("get_entry_content", slug, locale, contentType, contentPath);
      if ("isError" in payload) return payload;
      const viewDeniedLive = await denyUnlessContentView(mcpToken, payload.contentType, grants);
      if (viewDeniedLive) return viewDeniedLive;

      const { meta: _meta, ...dataWithoutMeta } = payload.data;
      const merged = { ...dataWithoutMeta } as Record<string, unknown>;
      applyPurchasableToRecord(merged, payload.contentType, payload.slug);
      const envelope = { contentType: payload.contentType, slug: payload.slug, locale: payload.locale, locales: payload.locales, ...(payload.urls ? { urls: payload.urls } : {}) };

      // Inject cached validation issues (open / claimed-by-others / completed)
      const pageUrl = payload.urls?.[locale];
      const split = pageUrl
        ? getCachedValidationIssues(
            pageUrl,
            undefined,
            contentPath,
            _mcpAuthor || mcpViewerAuthor(mcpToken),
          )
        : { open: [], claimed: [], completed: [], validation_pending: false };

      const liveConfig = loadContentTypes(contentPath)[payload.contentType];
      const deprecated_fields_present = deprecatedFieldsPresent(liveConfig, merged);
      const { layoutInfoForEntry } = await import("../../server/layout-owner.js");
      const layout = layoutInfoForEntry(payload.contentType, payload.slug, contentPath);
      const warnings = payload.staleSourceAgeMs !== undefined ? [staleSourceWarning(payload.staleSourceAgeMs)] : [];
      return { content: [{ type: "text", text: JSON.stringify({ ...envelope, ...layout, ...merged, deprecated_fields_present, validation_issues: split.open, claimed_issues: split.claimed, completed_issues: split.completed, validation_pending: split.validation_pending, ...(warnings.length ? { warnings } : {}) }, null, 2) }] };
    }
  );

  // get_entry_seo
  mcp.tool(
    "get_entry_seo",
    "Get the SEO/meta block plus structured-data preview for a page, with the identifying envelope (contentType, slug, locale, locales, urls). " +
    "Returns meta, seo (locale seo.main_keyword / kw_monthly_volume / kw_difficulty / pillar_path / is_pillar / refresh_tier), " +
    "keyword_metrics (resolved research cache over YAML when SEO research is on; source / may_not_be_recent / stale / fetched_at / notes); " +
    "when research is on and metrics are weak/stale/missing, may include next_actions → get_or_refresh_seo_research action keyword_metrics, " +
    "include_in_clustering (derived: false only when seo.pillar_path is explicit null), " +
    "index (live seo-index.json topic-cluster inventory row including refresh_tier — NOT search-engine indexing; omitted for variants), " +
    "optional search_engines when include_search_engines:true (cached Google Search Console + Bing stub; read-only, does not refresh cache or call live APIs), " +
    "validation_issues (open cached SEO-category issues), " +
    "claimed_issues (SEO issues claimed by others), " +
    "completed_issues (soft-completed SEO issues), and a rich schema_org block: " +
    "resolved JSON-LD documents + sources (same pipeline as SSR section contributors + Organization dual-emit), " +
    "content-type requirements / hero companion gaps. " +
    "Use this to inspect what Google gets — not for editing schema_org YAML (use get_entry_content / section tools). " +
    "Hub inventory: list_seo_clusters / list_seo_cluster_entries / get_seo_cluster. " +
    "Toggle clustering via update_fields seo.include_in_clustering (MCP-only; requires type seo_monitoring.enabled). " +
    "Do not expect a derived JSON-LD dump on get_entry_content. Requires content_view or seo_edit. " +
    "Supply 'variant' to read a draft/experiment file ({variantSlug}.{locale}.yml). " +
    "Cluster SEO writes are allowed only on live or draft when the entry has no live locales yet — A/B variants are read-only for seo:. " +
    "Variants skip search_engines (live URLs only); re-call without variant to read engine status.",
    {
      slug: z.string().describe("Page ID (entry_id) or any of its slugs, e.g. 'home' or 'array-vacio-javascript'. A language's slug serves that language unless locale is passed."),
      locale: z.string().default("en").describe("Locale code, e.g. 'en' or 'es'"),
      contentType: z.string().optional().describe("Content type hint (e.g. 'page', 'program'). Omit to auto-detect from slug."),
      variant: z.string().optional().describe("Variant slug to read (e.g. 'draft-v2'). When provided, reads {variantSlug}.{locale}.yml instead of the live locale file."),
      include_search_engines: z
        .boolean()
        .optional()
        .default(false)
        .describe(
          "If true (live reads only), attach search_engines.{google,bing} from cached inspection data. " +
            "index remains seo-index cluster inventory. Does not call Google/Bing APIs or refresh the cache. " +
            "Ignored for variants (warning search_engines_skipped_variant).",
        ),
      site: z.string().optional().describe(SITE_PARAM_DESC),
    },
    async ({ slug, locale, contentType, variant, include_search_engines, site }) => {
      const siteResult = resolveSiteContext(site);
      if (!siteResult.ok) return siteFailResult(siteResult.error);
      const { contentPath, contentFolder, domain } = siteResult;
      try {
        assertSafeSegment(slug, "slug");
        assertSafeLocale(locale);
        if (contentType) assertSafeSegment(contentType, "contentType");
        if (variant) assertSafeSegment(variant, "variant");
      } catch (e) {
        return { content: [{ type: "text", text: (e as Error).message }], isError: true };
      }

      async function buildSchemaOrgBlock(
        ct: string,
        pageSlug: string,
        pageLocale: string,
        data: Record<string, unknown>,
      ): Promise<Record<string, unknown>> {
        const { collectSectionSchemasDetailed } = await import("../../server/schema-components/index.js");
        const {
          getSchemaOrgRequirementGaps,
          validateHeroCourseCompanions,
          getContentTypeSchemaOrgRequirements,
        } = await import("../../server/schema-org-requirements.js");
        const { getBaseUrl } = await import("../../server/hreflang.js");
        const sections = Array.isArray(data.sections)
          ? (data.sections as Array<Record<string, unknown>>)
          : [];
        const meta = (data.meta && typeof data.meta === "object" ? data.meta : {}) as Record<string, unknown>;
        const detailed = collectSectionSchemasDetailed(sections, {
          locale: pageLocale,
          contentRoot: contentPath,
          baseUrl: getBaseUrl(),
          contentType: ct,
          pageUrl: undefined,
          title: typeof data.title === "string" ? data.title : typeof data.name === "string" ? data.name : undefined,
          description:
            typeof meta.description === "string"
              ? meta.description
              : typeof data.description === "string"
                ? data.description
                : undefined,
        });
        const ctGaps = getSchemaOrgRequirementGaps(sections, ct, contentPath, { slug: pageSlug });
        const heroGaps = validateHeroCourseCompanions(sections, {
          contentType: ct,
          slug: pageSlug,
          locale: pageLocale,
        });
        const requirements = getContentTypeSchemaOrgRequirements(ct, contentPath);
        return {
          documents: detailed.documents,
          preview: detailed.preview,
          sources: detailed.preview.map((p) => p.source),
          requirements,
          companion_gaps: [...ctGaps, ...heroGaps],
          requirements_ok: ctGaps.length === 0,
          hero_course_companion_ok: heroGaps.length === 0,
        };
      }

      if (variant) {
        const resolved = resolveContentType(slug, contentType, contentPath);
        if (!resolved) {
          return { content: [{ type: "text", text: `Page not found for slug '${slug}'${contentType ? ` (contentType: ${contentType})` : ""}` }], isError: true };
        }
        const seoDenied = await denyUnlessContentViewOrSeo(mcpToken, resolved.contentType, grants);
        if (seoDenied) return seoDenied;
        const result = loadVariantPage(resolved.contentType, slug, locale, variant, contentPath);
        if (!result) {
          return { content: [{ type: "text", text: `Variant '${variant}' not found for page '${slug}' locale '${locale}' (file: ${variant}.${locale}.yml)` }], isError: true };
        }
        const schema_org = await buildSchemaOrgBlock(
          resolved.contentType,
          slug,
          locale,
          result.data as Record<string, unknown>,
        );
        const warnings: Array<{ code: string; message: string }> = [
          {
            code: "seo_variant_layer_read_only",
            message:
              "Cluster SEO cannot be written on this layer. Edit live (omit variant) or draft only when the entry has no live locales yet. Leftover variant seo: is not in seo-index.json.",
          },
          {
            code: "variant_updated_at_not_live",
            message: "Variant updated_at does not change live sitemap lastmod until promote.",
          },
        ];
        if (include_search_engines) {
          warnings.push({
            code: "search_engines_skipped_variant",
            message:
              "Search engine status applies to live URLs only; re-call get_entry_seo without variant and include_search_engines:true.",
          });
        }
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(
                {
                  contentType: resolved.contentType,
                  slug,
                  locale,
                  variant,
                  meta: result.data.meta,
                  seo: result.data.seo || {},
                  include_in_clustering: deriveIncludeInClustering(result.data.seo),
                  index: null,
                  schema_org,
                  validation_issues: [],
                  claimed_issues: [],
                  completed_issues: [],
                  ...resolvedUpdatedAtFields(
                    resolved.contentType,
                    slug,
                    locale,
                    contentPath,
                    result.data as Record<string, unknown>,
                  ),
                  warnings,
                },
                null,
                2,
              ),
            },
          ],
        };
      }

      const payload = resolvePagePayload("get_entry_seo", slug, locale, contentType, contentPath);
      if ("isError" in payload) return payload;
      const seoDeniedLive = await denyUnlessContentViewOrSeo(mcpToken, payload.contentType, grants);
      if (seoDeniedLive) return seoDeniedLive;

      // Inject cached SEO-only validation issues for this page's URL
      const pageUrl = payload.urls?.[locale];
      const split = pageUrl
        ? getCachedValidationIssues(
            pageUrl,
            ["seo"],
            contentPath,
            _mcpAuthor || mcpViewerAuthor(mcpToken),
          )
        : { open: [], claimed: [], completed: [], validation_pending: false };

      const schema_org = await buildSchemaOrgBlock(
        payload.contentType,
        payload.slug,
        payload.locale,
        payload.data,
      );

      const seoBlock =
        payload.data.seo && typeof payload.data.seo === "object" && !Array.isArray(payload.data.seo)
          ? (payload.data.seo as Record<string, unknown>)
          : {};
      const mainKw =
        typeof seoBlock.main_keyword === "string" && seoBlock.main_keyword.trim()
          ? seoBlock.main_keyword.trim()
          : null;
      const { resolveKeywordMetrics } = await import("../../server/openrush-keyword-cache.js");
      const keyword_metrics = resolveKeywordMetrics({
        keyword: mainKw,
        contentRoot: contentPath,
        contentFolder,
        locale: payload.locale,
        yamlVolume: seoBlock.kw_monthly_volume,
        yamlDifficulty: seoBlock.kw_difficulty,
      });

      const seoPayload: Record<string, unknown> = {
        contentType: payload.contentType,
        slug: payload.slug,
        locale: payload.locale,
        locales: payload.locales,
        ...(payload.urls ? { urls: payload.urls } : {}),
        meta: payload.data.meta,
        seo: payload.data.seo || {},
        keyword_metrics,
        include_in_clustering: deriveIncludeInClustering(payload.data.seo),
        index: getSeoIndexEntry(payload.contentType, payload.slug, payload.locale, contentPath) || null,
        schema_org,
        validation_issues: split.open,
        claimed_issues: split.claimed,
        completed_issues: split.completed,
        validation_pending: split.validation_pending,
        ...resolvedUpdatedAtFields(
          payload.contentType,
          payload.slug,
          payload.locale,
          contentPath,
          payload.data,
        ),
      };

      const kmWarnings: Array<{ code: string; message: string }> = [];
      if (payload.staleSourceAgeMs !== undefined) kmWarnings.push(staleSourceWarning(payload.staleSourceAgeMs));
      if (keyword_metrics.source === "yaml_fallback") {
        kmWarnings.push({
          code: "keyword_metrics_yaml_fallback",
          message:
            "keyword_metrics uses YAML seo.kw_* fallback (may not be recent). SEO research cache wins when configured and present. Prefer get_or_refresh_seo_research action keyword_metrics (does not write YAML).",
        });
      }
      if (keyword_metrics.notes) {
        kmWarnings.push({
          code: "keyword_metrics_notes",
          message: keyword_metrics.notes,
        });
      }

      const next_actions: NextAction[] = [];
      if (isWeakKeywordMetricsForResearch(mainKw, keyword_metrics)) {
        next_actions.push(
          buildKeywordMetricsResearchNextAction({
            contentType: payload.contentType,
            slug: payload.slug,
            locale: payload.locale,
            ...(site ? { site } : {}),
          }),
        );
      }

      if (include_search_engines) {
        const engines = buildSearchEnginesPagePayload({
          contentRoot: contentPath,
          contentFolder,
          domain,
          requestedUrl: pageUrl,
          contentType: payload.contentType,
          slug: payload.slug,
          locale: payload.locale,
        });
        seoPayload.search_engines = engines.search_engines;
        seoPayload.warnings = [...kmWarnings, ...engines.warnings];
      } else if (kmWarnings.length) {
        seoPayload.warnings = kmWarnings;
      }
      if (next_actions.length) seoPayload.next_actions = next_actions;

      return { content: [{ type: "text", text: JSON.stringify(seoPayload, null, 2) }] };
    }
  );

  // update_issue
  mcp.tool(
    "update_issue",
    "Claim, release, verify-complete, or reopen a validation issue by stable issue_id from get_entry_content / get_entry_seo. " +
    "Actions: claim (30m TTL, refresh if you already own it; fails if another author holds an active claim), " +
    "release (drop your claim or staff release — requires report min 80 when an active claim exists; idempotent no-op if already unclaimed), " +
    "complete (re-validates the entry — or seo-duplicates for DUPLICATE_* — then soft-completes only if the issue_id is gone; " +
    "also lists auto_completed_ids for sibling issues on that entry cleared by the same revalidation; refuses with complete_rejected_still_open + prior_attempts if still failing), " +
    "uncomplete (reopen), " +
    "mark_link_ok (EXTERNAL_LINK_GONE / EXTERNAL_LINK_UNREACHABLE only: record that the URL works for visitors — applies to every page using that URL; requires report min 40 chars with your evidence; use only when you verified the link opens the cited content). " +
    "MCP-only: claim requires report (why you are taking this issue + what you plan to change; min 80 chars; optional when refreshing your own claim). " +
    "complete requires why + highlights (goal + biggest deltas; not JSON/YAML dumps). " +
    "release requires report when releasing an active claim (what you tried + why stopping; stored as prior_attempts for the next agent). " +
    "Read prior_attempts on validation_issues before reclaiming. " +
    "Example claim: \"SEO title empty on blog/foo/en — will set meta.page_title from H1 and re-check.\" " +
    AGENT_REPORT_ISSUE_COMPLETE_EXAMPLE + " " +
    "Example release: \"Tried updating meta.page_title; validator still fails because sitemap entry missing — need redirects change.\" " +
    "Does NOT push YAML/GitHub. The first complete waits up to 25 seconds. " +
    "If the check finishes, this call archives or refuses. If it is still running, poll get_diagnostics_job, " +
    "then call complete again with job_id to archive or refuse. " +
    "A later validator cache write that rewrites the same id clears complete but keeps an active claim and prior_attempts; may emit validation_issue_reopened in admin events. " +
    "Requires content_edit_text or seo_edit. Pass issue_id only (no update-by-code). Optional model (best-effort, self-reported).",
    {
      issue_id: z.string().describe("Stable issue id from validation_issues[].id"),
      action: z
        .enum(["claim", "release", "complete", "uncomplete", "mark_link_ok"])
        .describe("claim | release | complete | uncomplete | mark_link_ok (EXTERNAL_LINK_GONE / EXTERNAL_LINK_UNREACHABLE only)"),
      site: z.string().optional().describe(SITE_PARAM_DESC),
      model: z
        .string()
        .optional()
        .describe("Optional LLM model name (best-effort; stored in actor.model on claim/complete/release)"),
      report: z
        .string()
        .optional()
        .describe(AGENT_REPORT_ISSUE_DESC),
      why: z.string().optional().describe(AGENT_WHY_DESC + " Required for complete."),
      highlights: z.array(z.string()).optional().describe(AGENT_HIGHLIGHTS_DESC + " Required for complete."),
      agent_session_id: z
        .string()
        .describe("Required. From agent_session start — groups claim/complete/release under the same run."),
      job_id: z
        .string()
        .optional()
        .describe("After get_diagnostics_job reports completed, when the first complete timed out. That call archives or refuses. Omit on the first call."),
    },
    async ({ issue_id, action, site, model, report, why, highlights, agent_session_id, job_id }) => {
      const canMutate =
        !mcpToken ||
        !grants ||
        hasCapAnyScope(grants, "content_edit_text") ||
        hasCapAnyScope(grants, "seo_edit");
      if (mcpToken && grants && !canMutate) {
        return denyResponse("content_edit_text|seo_edit");
      }
      const siteResult = resolveSiteContext(site);
      if (!siteResult.ok) return siteFailResult(siteResult.error);
      const { domain } = siteResult;

      let trimmedReport = typeof report === "string" ? report.trim() : "";
      if (action === "mark_link_ok") {
        if (trimmedReport.length < 40) {
          return actionRequired(
            {
              success: false,
              action_required: "report_required",
              code: trimmedReport ? "report_too_short" : "report_required",
              message:
                "mark_link_ok requires report (min 40 chars): the evidence that the link works for visitors (e.g. what you opened and what it showed).",
            },
            [],
          );
        }
        const q = domain ? `?__site=${encodeURIComponent(domain)}` : "";
        const res = await fetch(`http://127.0.0.1:${MAIN_SERVER_PORT}/api/validation/link-status/verify-ok${q}`, {
          method: "POST",
          headers: internalHeaders(mcpToken, { agentSessionId: agent_session_id }),
          body: JSON.stringify({ issueId: issue_id, reason: trimmedReport }),
        }).catch((err: unknown) => err as Error);
        if (res instanceof Error) return fail(`mark_link_ok failed: ${res.message}`, { code: "mark_link_ok_failed" });
        const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
        if (!res.ok) {
          return fail(String(data.error ?? `mark_link_ok failed (${res.status})`), {
            code: typeof data.code === "string" ? data.code : "mark_link_ok_failed",
            status: res.status,
          });
        }
        const entryKeys = Array.isArray(data.entry_keys) ? (data.entry_keys as string[]) : [];
        return ok(
          {
            issue_id,
            action,
            url: data.url,
            entry_keys: entryKeys,
            cleared_issue_ids: data.cleared_issue_ids ?? [],
            verified_ok: (data.record as { verified_ok?: unknown } | null)?.verified_ok ?? null,
          },
          {
            side_effects: [
              {
                kind: "link_status_verified_ok",
                summary: `Marked ${String(data.url)} as working for ${entryKeys.length} entr${entryKeys.length === 1 ? "y" : "ies"}; re-ran external-links for them`,
                paths: [`${siteResult.contentFolder}/link-status.json`],
              },
            ],
            warnings: [
              {
                code: "applies_to_all_pages_using_url",
                message:
                  "Applies site-wide to this URL: no page using it is flagged for EXTERNAL_LINK_GONE / EXTERNAL_LINK_UNREACHABLE until the mark is removed (staff: Diagnostics or DELETE /api/validation/link-status/verify-ok).",
              },
              {
                code: "mark_dropped_when_unused",
                message:
                  "The mark is dropped when no live page uses the URL any more (site-wide diagnostics prune), so a link removed and added back later is checked again.",
              },
              {
                code: "no_content_change",
                message: "Does not edit YAML or push GitHub; only link-status.json and this environment's validation cache.",
              },
            ],
            next_actions: [],
          },
        );
      }
      if (action === "complete") {
        const whyS = sanitizeWhy(why);
        const hl = sanitizeHighlights(highlights);
        const verdict = evaluateReportHeuristics({
          why: whyS,
          highlights: hl,
          mode: "complete",
        });
        if (verdict.status === "fail" || !whyS) {
          return actionRequired(
            {
              success: false,
              action_required: "report_quality",
              code: !whyS ? "report_required" : "report_quality",
              message: (verdict.status === "fail" ? verdict.missing : ["Provide why for complete."]).join(" "),
              missing: verdict.status === "fail" ? verdict.missing : ["Provide why for complete."],
            },
            [],
          );
        }
        trimmedReport = composeAgentReportDisplay({ why: whyS, highlights: hl });
      } else if (action === "release") {
        if (trimmedReport.length > 0 && trimmedReport.length < 80) {
          return actionRequired(
            {
              success: false,
              action_required: "report_required",
              code: "report_too_short",
              message: "release report must be at least 80 characters when provided.",
            },
            [],
          );
        }
      } else if (action === "claim" && trimmedReport.length > 0 && trimmedReport.length < 80) {
        return actionRequired(
          {
            success: false,
            action_required: "report_required",
            code: "report_too_short",
            message: "claim report must be at least 80 characters when provided.",
          },
          [],
        );
      }
      try {
        const res = await fetch(
          `http://127.0.0.1:${MAIN_SERVER_PORT}/api/validation/cache-issues/update`,
          {
            method: "POST",
            headers: internalHeaders(mcpToken, { agentSessionId: agent_session_id, site: domain }),
            body: JSON.stringify({
              issueId: issue_id,
              action,
              ...(model ? { model } : {}),
              ...(trimmedReport ? { report: trimmedReport } : {}),
              ...(action === "complete" && why ? { why } : {}),
              ...(action === "complete" && highlights ? { highlights } : {}),
              ...(action === "complete" && job_id ? { job_id } : {}),
            }),
          },
        );
        const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
        if (
          action === "complete" &&
          (data.status === "queued" || data.status === "running" || data.status === "busy")
        ) {
          return ok(
            {
              status: data.status,
              job_id: data.job_id,
              retry_after_seconds: data.retry_after_seconds,
              code: data.code,
              message: data.status === "busy"
                ? "Site-wide diagnostics is already running. The issue was not archived."
                : "The check is still running after 25 seconds. The issue was not archived. Poll get_diagnostics_job, then complete again with job_id.",
            },
            {
              warnings: [
                {
                  code: "issue_not_archived",
                  message:
                    "This complete did not archive the issue. It does not save traffic. Poll get_diagnostics_job; when status is completed, call update_issue complete with that job_id.",
                },
              ],
              next_actions: diagnosticsJobNextActions({
                body: {
                  status: String(data.status),
                  job_id: typeof data.job_id === "string" ? data.job_id : undefined,
                },
                site,
              }),
            },
          );
        }
        if (!res.ok) {
          const code = typeof data.code === "string" ? data.code : "update_issue_failed";
          if (code === "report_required" || code === "report_too_short" || code === "report_quality") {
            return actionRequired(
              {
                success: false,
                action_required: code === "report_quality" ? "report_quality" : "report_required",
                code,
                message: String(
                  data.error ??
                    "report required for MCP claim/complete/release (min 80 characters when releasing an active claim)",
                ),
                ...(Array.isArray(data.missing) ? { missing: data.missing } : {}),
              },
              [],
            );
          }
          if (code === "issue_coding_agent_only") {
            return actionRequired(
              {
                success: false,
                action_required: "issue_coding_agent_only",
                code: "issue_coding_agent_only",
                message: String(
                  data.error ??
                    "This issue requires a coding agent or staff (filesystem). Do not claim via MCP.",
                ),
                issue_id,
              },
              [],
            );
          }
          return fail(String(data.error ?? `update_issue failed (${res.status})`), {
            code,
            status: res.status,
            claimedBy: data.claimedBy,
          });
        }
        const warnings = [
          {
            code: "overlay_env_local",
            message:
              "Updates this environment's validation-cache claims/completions/attempts only — does not push YAML, sync GitHub, or update other environments.",
          },
          {
            code: "complete_revalidates",
            message:
              "A complete that finishes within 25 seconds archives or refuses in this call. If it is still running, poll get_diagnostics_job, then complete again with job_id. That second call archives or refuses. Duplicate title/description uses the site-wide child and can be busy.",
          },
          {
            code: "claim_ttl_30m",
            message:
              "Claims expire after 30 minutes (records ttl_expired prior_attempt). Same author can re-claim to refresh.",
          },
          {
            code: "mcp_report_required",
            message:
              "MCP claim (first), complete, and release (active claim) require report (min 80 chars). Release stores prior_attempts for the next agent.",
          },
          {
            code: "actor_client_from_oauth",
            message:
              "actor.client comes from the MCP OAuth client registry (not overridable). actor.model is best-effort when you pass model.",
          },
          {
            code: "validation_issue_events",
            message:
              "claim/complete/release emit validation_issue_* admin events. TTL expiry also emits validation_issue_released.",
          },
        ];
        return ok(
          {
            issue_id,
            action,
            report: trimmedReport || null,
            completed: data.completed ?? null,
            claimed: data.claimed ?? null,
            attempt: data.attempt ?? null,
            auto_completed_ids: data.auto_completed_ids ?? [],
            message: `Issue ${action} applied.`,
          },
          {
            warnings,
            side_effects: [
              {
                kind: "validation_cache_overlay",
                summary: `update_issue ${action} for ${issue_id} in validation-cache.json`,
              },
            ],
            next_actions: action === "release"
              ? [
                  {
                    tool: "propose_change",
                    reason: "If you could not finish the issue, leave a notes or edits proposal linked to this issue_id so the next person can apply it.",
                    priority: "recommended",
                    args_hint: { related_issue_ids: [issue_id] },
                  },
                ]
              : [],
          },
        );
      } catch (e) {
        return fail(`Failed to update issue: ${(e as Error).message}`);
      }
    },
  );

  // regenerate_entry_previews
  mcp.tool(
    "regenerate_entry_previews",
    "Queue Cloudflare Browser Run captures for entry-preview / OG (social) images. " +
    "Requires locales (non-empty). Optional slugs scopes to those entries. " +
    "mode: missing (needs capture), all (force dirty+regen), failed (retry failures). " +
    "overwrite:true replaces hand-picked meta.og_image; default false skips hand-picked social. " +
    "Cover (_image) is never written. On success: WebP under images/entry-previews/ + live YAML meta.og_image " +
    "(DB types: WebP only; og filled at render). Variants never captured. " +
    "Pipeline also auto-enqueues on live save/promote when social is missing/dirty. " +
    "Does not commit/push content GitHub by itself (AutoCommitQueue when enabled). " +
    "Cloudflare creds: host env only. Does not edit Brand or schema-org.yml. Requires content_edit_media.",
    {
      content_type: z.string().describe("Content type with preview: config, e.g. 'blog'"),
      locales: z.array(z.string()).min(1).describe("Required live locales to capture (e.g. ['en','es']). No implicit all/primary."),
      mode: z.enum(["missing", "all", "failed"]).default("missing"),
      overwrite: z
        .boolean()
        .optional()
        .describe("When true, replace hand-picked meta.og_image. Default false. Does not touch cover/_image."),
      slugs: z.array(z.string()).optional().describe("Optional entry slugs to regenerate; omit for all in those locales"),
      ...requiredAgentSessionIdField,
      site: z.string().optional().describe(SITE_PARAM_DESC),
    },
    async ({ content_type, locales, mode, overwrite, slugs, agent_session_id, site }) => {
      if (mcpToken && !(await checkCap(mcpToken, "content_edit_media"))) {
        return denyResponse("content_edit_media");
      }
      const siteResult = resolveSiteContext(site);
      if (!siteResult.ok) return siteFailResult(siteResult.error);
      const { domain } = siteResult;
      try {
        assertSafeSegment(content_type, "content_type");
        for (const loc of locales) assertSafeLocale(loc);
        if (slugs) for (const s of slugs) assertSafeSegment(s, "slug");
      } catch (e) {
        return fail((e as Error).message);
      }
      const forceOverwrite = overwrite === true;
      try {
        const res = await fetch(
          `http://127.0.0.1:${MAIN_SERVER_PORT}/api/content-types/${encodeURIComponent(content_type)}/entry-previews/enqueue`,
          {
            method: "POST",
            headers: { ...internalHeaders(mcpToken, { agentSessionId: agent_session_id, site: domain }), "Content-Type": "application/json" },
            body: JSON.stringify({
              locales,
              mode: mode ?? "missing",
              overwrite: forceOverwrite,
              slugs: slugs && slugs.length > 0 ? slugs : undefined,
            }),
          },
        );
        const data = (await res.json()) as Record<string, unknown>;
        if (!res.ok) {
          return fail(String(data.error ?? data.message ?? `enqueue failed (${res.status})`), {
            code: data.code,
            ...data,
          });
        }

        const omitted = Array.isArray(data.omittedLocales)
          ? (data.omittedLocales as string[])
          : [];
        const warnings: McpWarning[] = [];
        if (omitted.length > 0) {
          warnings.push({
            code: "locales_not_regenerated",
            message: `These entry locales exist but were not in locales[] and will not be regenerated: ${omitted.join(", ")}`,
          });
        }
        if (forceOverwrite) {
          warnings.push({
            code: "og_overwrite",
            message:
              "overwrite/mode=all replaces meta.og_image including hand-picked social URLs. Cover (_image) is not modified.",
          });
        } else {
          warnings.push({
            code: "hand_picked_og_skipped",
            message:
              "Entries with a distinct hand-picked meta.og_image are skipped. Pass overwrite:true or mode:all to replace them. Cover (_image) never blocks or receives OG.",
          });
        }
        warnings.push({
          code: "no_content_github_push",
          message:
            "YAML meta.og_image is markFileAsModified + AutoCommitQueue when GITHUB_SYNC_ENABLED and GITHUB_AUTO_COMMIT_ENABLED; WebPs are gitignored under images/entry-previews/.",
        });
        warnings.push({
          code: "variants_skipped",
          message: "Draft/variant YAML files are never captured or written.",
        });
        warnings.push({
          code: "cover_image_non_effect",
          message: "_image / entry.image (cover) is never written by this tool.",
        });
        warnings.push({
          code: "creds_env_only",
          message:
            "Capture uses host env CLOUDFLARE_* / ENTRY_PREVIEW_CAPTURE_SECRET (else SESSION_SECRET). This tool does not write those credentials, settings.yml, Brand, or schema-org.yml.",
        });

        const enqueued = Array.isArray(data.enqueued) ? (data.enqueued as string[]) : [];
        return ok(
          {
            content_type,
            mode: mode ?? "missing",
            locales,
            slugs: slugs ?? null,
            enqueued_count: enqueued.length,
            enqueued,
            skipped: data.skipped ?? [],
            omitted_locales: omitted,
            queue: data.queue ?? null,
            message: `Queued ${enqueued.length} entry-preview capture job(s).`,
          },
          {
            warnings,
            side_effects: [
              {
                kind: "queue_entry_preview_capture",
                summary: `Cloudflare Browser Run jobs for ${content_type} (${enqueued.length} keys)`,
              },
              {
                kind: "write_entry_preview_webp",
                summary:
                  "On success: images/entry-previews/{type}/{slug}/{locale}/{width}.webp (+ .meta.json)",
              },
              {
                kind: "write_locale_meta_og_image",
                summary:
                  "On success (non-editorial): live {locale}.yml meta.og_image with ?t= cache-bust",
              },
            ],
            next_actions: [
              {
                tool: "run_entry_diagnostics",
                reason: "After jobs finish, hard-refresh SEO diagnostics to confirm MISSING_OG_IMAGE cleared",
                args_hint: {
                  freshness: "hard",
                  confirm: true,
                  ...(slugs && slugs.length ? { slugs } : {}),
                  categories: ["seo"],
                  ...(site ? { site } : {}),
                },
                priority: "recommended",
              },
            ],
          },
        );
      } catch (e) {
        return fail(`Failed to enqueue entry previews: ${(e as Error).message}`);
      }
    },
  );

  // run_entry_diagnostics (cached | async job — always fork for recompute, including 1 slug)
  mcp.tool(
    "run_entry_diagnostics",
    "Start or read page diagnostics against the unified validation-cache issue store. " +
    "Does NOT wait for validators: returns 'cached', 'needs_confirm' (full-site — re-call with confirm:true), or 'queued'/'running' with job_id. " +
    "When queued/running (any scope including exactly one slug): wait retry_after_seconds then call get_diagnostics_job — do NOT re-call this tool to poll. " +
    "On cached: returns open_issues[] (default 50, errors first, diversified by code) — an open work queue. Soft-completed and other-author claims are excluded unless issue_status is completed, claimed, or all. Bulk/unscoped open_issues[] is still not authoritative for live failures; prefer one-slug scoped jobs then poll. Paginate with open_issues_offset/open_issues_limit. " +
    "MCP: categories (e.g. ['seo']) narrow which validators RUN when validators are omitted (staff Diagnostics scope chips are view-only and unchanged). " +
    "content_view/seo_edit may READ cached or needs_confirm responses; only a metrics-mutating staff cap may start a job. " +
    "Slug-scoped hard/max_age that would recompute do NOT require confirm:true. Full-site / unscoped jobs still need confirm:true. " +
    "Same-scope reuse of an in-flight async job and pure 'cached' responses skip confirm. " +
    "freshness 'max_age' (default) recomputes only URLs whose lastFullRunAt is older than max_age_seconds (default 86400); " +
    "'hard' forces a recompute. Optional slugs scopes the run to entry-local validators only (never cross-entry like redirects/seo-duplicates — avoids false all-clear). " +
    "side_effects: recompute jobs always fork a worker (including single-slug) so the public web process is not blocked. " +
    "non_effects: entry/slug runs do not refresh redirects/slug-conflicts/sitemap/seo-duplicates; fixing meta does not clear REDIRECT_CONFLICT or DUPLICATE_TITLE; " +
    "does not change staff Diagnostics HTTP payloads. Empty issues without lastFullRunAt means cache_miss, not clean. After edits prefer freshness 'hard' + one slug then poll get_diagnostics_job. " +
    "In-app / MCP content writes debounce entry-local validation for 1 minute; redirect-config changes queue redirects separately. " +
    "When get_entry_* returns validation_pending:true, cache may lag until that debounce settles. " +
    "External links: on the live server, recompute jobs first re-check due external URLs (site-wide: up to 300 new or >7-day-old; one slug + hard: that page's URLs now) into link-status.json; " +
    "EXTERNAL_LINK_GONE / EXTERNAL_LINK_UNREACHABLE need two dead results ≥3 days apart (explain_site seo). Cached responses include external_link_coverage.",
    {
      slugs: z.array(z.string()).optional().describe("Optional page slugs to scope. Any slug count that needs a recompute starts an async job (poll get_diagnostics_job). Omit for site-wide (needs confirm:true)."),
      categories: z
        .array(z.string())
        .optional()
        .describe(
          "MCP: narrows which validators run (e.g. ['seo']) and filters returned issues. Staff UI scope chips do not use this meaning.",
        ),
      freshness: z.enum(["hard", "max_age"]).optional().describe("max_age (default) uses lastFullRunAt; hard always recomputes."),
      max_age_seconds: z.number().optional().describe("TTL for max_age freshness (default 86400). Ignored when freshness is hard."),
      confirm: z.boolean().optional().describe("Required only for full-site / unscoped jobs after needs_confirm. Slug-scoped starts skip confirm. Requires metrics-mutating cap to start any job."),
      ...requiredAgentSessionIdField,
      site: z.string().optional().describe(SITE_PARAM_DESC),
      ...diagnosticsIssueListParams,
    },
    async ({
      slugs,
      categories,
      freshness,
      max_age_seconds,
      confirm,
      agent_session_id,
      site,
      open_issues_limit,
      open_issues_offset,
      issue_status,
      severity,
      category,
      codes,
    }) => {
      void agent_session_id;
      const issueList: DiagnosticsIssueListArgs = {
        open_issues_limit,
        open_issues_offset,
        issue_status,
        severity,
        category,
        codes,
      };
      const canReadDiag =
        !mcpToken ||
        !grants ||
        hasCapAnyScope(grants, "content_view") ||
        hasCapAnyScope(grants, "seo_edit") ||
        grantsCanMutateMetrics(grants);
      if (mcpToken && grants && !canReadDiag) {
        return denyResponse("content_view|seo_edit");
      }
      const canStartJob = !mcpToken || !grants || grantsCanMutateMetrics(grants);
      if (confirm === true && !canStartJob) {
        return fail(
          "confirm: true starts a diagnostics job and requires a metrics-mutating staff capability. " +
            "You may call without confirm to read cached issues or receive needs_confirm.",
          {
            code: "diagnostics_trigger_forbidden",
            action_required: "metrics_mutate_to_run_diagnostics",
          },
        );
      }
      const siteResult = resolveSiteContext(site);
      if (!siteResult.ok) return siteFailResult(siteResult.error);
      const { domain } = siteResult;
      const validators = mcpValidatorsFromCategories(categories);
      const requestBody = {
        slugs: slugs && slugs.length > 0 ? slugs : undefined,
        categories,
        ...(validators ? { validators } : {}),
        freshness: freshness ?? "max_age",
        max_age_seconds: max_age_seconds ?? 86400,
        ...(confirm === true ? { confirm: true } : {}),
      };
      const retryArgsHint = {
        ...(slugs && slugs.length ? { slugs } : {}),
        ...(categories ? { categories } : {}),
        freshness: freshness ?? "max_age",
        ...(max_age_seconds != null ? { max_age_seconds } : {}),
        confirm: true,
        ...(site ? { site } : {}),
        ...(open_issues_limit != null ? { open_issues_limit } : {}),
        ...(open_issues_offset != null ? { open_issues_offset } : {}),
        ...(severity ? { severity } : {}),
        ...(category ? { category } : {}),
        ...(codes?.length ? { codes } : {}),
      };
      const scopedArgsHint = {
        ...(slugs && slugs.length ? { slugs } : {}),
        ...(categories ? { categories } : {}),
        freshness: freshness ?? "max_age",
        ...(max_age_seconds != null ? { max_age_seconds } : {}),
        ...(site ? { site } : {}),
        ...(open_issues_limit != null ? { open_issues_limit } : {}),
        ...(severity ? { severity } : {}),
        ...(category ? { category } : {}),
        ...(codes?.length ? { codes } : {}),
      };
      try {
        const res = await fetch(
          `http://127.0.0.1:${MAIN_SERVER_PORT}/api/validation/diagnostics-jobs`,
          {
            method: "POST",
            headers: internalHeaders(undefined, { site: domain }),
            body: JSON.stringify(requestBody),
          },
        );
        const data = await res.json() as Record<string, unknown>;

        if (res.status === 409 || data.status === "busy") {
          const retry = Number(data.retry_after_seconds ?? 5);
          const jobId = String(data.job_id ?? "");
          return ok(
            {
              status: "busy",
              code: "diagnostics_busy",
              job_id: jobId,
              retry_after_seconds: retry,
              message: String(data.message ?? "Another diagnostics job is running for this site."),
            },
            {
              warnings: [{
                code: "diagnostics_busy",
                message: "A different diagnostics job is already running. Poll that job_id or wait retry_after_seconds then retry.",
              }],
              next_actions: jobId
                ? [{
                    tool: "get_diagnostics_job",
                    reason: "Poll the in-flight job until completed",
                    args_hint: { job_id: jobId, ...(site ? { site } : {}) },
                    priority: "required",
                  }]
                : [],
            },
          );
        }

        if (!res.ok) {
          const notFound = diagnosticsNotFoundResult(data, { slugs, site });
          if (notFound) return notFound;
          return fail(String(data.message ?? data.error ?? `diagnostics-jobs failed (${res.status})`), data);
        }

        if (data.status === "needs_confirm") {
          const confirmNext = canStartJob
            ? [{
                tool: "run_entry_diagnostics" as const,
                reason: "Retry with confirm: true after reviewing last full site-wide duration",
                args_hint: retryArgsHint,
                priority: "required" as const,
              }]
            : [{
                tool: "get_entry_seo" as const,
                reason: "Read cached SEO validation_issues without starting a job (metrics mutate required to confirm)",
                args_hint: {
                  ...(slugs?.[0] ? { slug: slugs[0] } : {}),
                  ...(site ? { site } : {}),
                },
                priority: "recommended" as const,
              }];
          return actionRequired(
            {
              success: false,
              action_required: "confirm_run_diagnostics",
              code: "confirm_run_diagnostics",
              message: canStartJob
                ? String(data.message ?? "Set confirm: true to start diagnostics.")
                : String(
                    data.message ??
                      "Diagnostics cache is stale or missing. A metrics-mutating role must re-call with confirm: true to start a job.",
                  ),
              scoped: data.scoped === true,
              last_site_wide_run_at: data.last_site_wide_run_at ?? null,
              last_site_wide_run_ago: data.last_site_wide_run_ago ?? "never",
              last_site_wide_duration_ms: data.last_site_wide_duration_ms ?? null,
              last_site_wide_duration_human: data.last_site_wide_duration_human ?? null,
              last_site_wide_url_count: data.last_site_wide_url_count ?? null,
              can_start_job: canStartJob,
              ...(canStartJob
                ? {}
                : {
                    warnings: [{
                      code: "diagnostics_trigger_forbidden",
                      message:
                        "You can read diagnostics cache but cannot start a job. Ask a metrics-capable user/agent to run with confirm: true.",
                    }],
                  }),
            },
            confirmNext,
          );
        }

        if (data.status === "cached") {
          const cacheMisses = Array.isArray(data.cacheMisses) ? data.cacheMisses as string[] : [];
          const { queue, warnings: queueWarnings } = await resolveDiagnosticsIssueQueue({
            domain,
            issueList,
            slugs: slugs && slugs.length ? slugs : undefined,
            categories,
            issuesBySlugFallback: data.issuesBySlug,
            viewerAuthor: mcpViewerAuthor(mcpToken),
          });
          const pageNext = diagnosticsIssuePageNextAction({
            tool: "run_entry_diagnostics",
            args_hint: scopedArgsHint,
            open_issues_next_offset: queue.open_issues_next_offset,
          });
          const next_actions: NextAction[] = pageNext ? [pageNext] : [];
          if (queueWarnings.some((w) => w.code === "issues_missing_ids") && queue.open_issues[0]?.slug) {
            next_actions.push({
              tool: "get_entry_seo",
              reason: "Load claimable validation_issues[].id for a chosen slug",
              args_hint: { slug: queue.open_issues[0].slug, ...(site ? { site } : {}) },
              priority: "recommended",
            });
          }
          if (queue.open_issues_truncated) {
            queueWarnings.push({
              code: "open_issues_truncated",
              message:
                "open_issues[] is a ranked page of the open work queue (default 50). Soft-completed and other-author claims are excluded unless issue_status is completed, claimed, or all. Use open_issues_offset/open_issues_next_offset to page; full set remains in validation-cache / staff Diagnostics.",
            });
          }
          const coverageRes = await fetch(
            `http://127.0.0.1:${MAIN_SERVER_PORT}/api/validation/link-status/coverage${domain ? `?__site=${encodeURIComponent(domain)}` : ""}`,
            { headers: internalHeaders(mcpToken, { agentSessionId: agent_session_id }) },
          ).catch(() => null);
          const coverageBody = coverageRes?.ok
            ? ((await coverageRes.json().catch(() => null)) as { external_links?: unknown } | null)
            : null;
          return ok(
            {
              status: "cached",
              ...diagnosticsIssueQueueFields(queue),
              lastFullRunAtBySlug: data.lastFullRunAtBySlug ?? {},
              ...(coverageBody?.external_links ? { external_link_coverage: coverageBody.external_links } : {}),
              cache_misses: cacheMisses,
              message: cacheMisses.length
                ? "Returned cache work queue; some slugs have no lastFullRunAt (cache_miss — not necessarily clean)."
                : "Returned fresh-enough cached diagnostics work queue (lastFullRunAt within max_age).",
            },
            { warnings: queueWarnings, next_actions },
          );
        }

        const jobId = String(data.job_id ?? "");
        const retry = Number(data.retry_after_seconds ?? 5);
        const reused = data.reused === true;
        return ok(
          {
            status: data.status ?? "queued",
            job_id: jobId,
            retry_after_seconds: retry,
            scope: data.scope,
            message: "Diagnostics started in the background. Do not wait on this call for results.",
          },
          {
            warnings: [
              {
                code: "diagnostics_async",
                message: "This call did not return validation issues. Poll get_diagnostics_job after retry_after_seconds.",
              },
              ...(reused
                ? [{
                    code: "diagnostics_job_reused",
                    message: "Returned an existing in-flight job with the same scope (exact dedupe).",
                  }]
                : []),
            ],
            side_effects: [{
              kind: "diagnostics_job",
              summary: `Background job ${jobId} will write validation-cache.json when completed.`,
            }],
            next_actions: diagnosticsJobNextActions({
              body: {
                status: typeof data.status === "string" ? data.status : "queued",
                job_id: jobId,
              },
              site,
              issueList: {
                ...(open_issues_limit != null ? { open_issues_limit } : {}),
                ...(severity ? { severity } : {}),
                ...(category ? { category } : {}),
                ...(codes?.length ? { codes } : {}),
              },
            }),
          },
        );
      } catch (e) {
        return fail(`Failed to start diagnostics: ${(e as Error).message}`);
      }
    }
  );

  mcp.tool(
    "get_diagnostics_job",
    "Poll an async diagnostics job started by run_entry_diagnostics. " +
    "If status is queued/running: wait retry_after_seconds then call this tool again with the same job_id. " +
    "While running, may return a partial open_issues work queue (only URLs flushed since job started). " +
    "Do not call run_entry_diagnostics to poll. Terminal: completed (open_issues[] work queue + cache_updated after worker finishes), failed, or not_found. " +
    "open_issues[] defaults to 50 (errors first, diversified by code) — open work queue; soft-completed and other-author claims are excluded unless issue_status is completed, claimed, or all (same filter as run_entry_diagnostics). " +
    "Use open_issues_offset/open_issues_limit to page the issue list only. " +
    "Does not return a full site issuesBySlug dump — staff Diagnostics / validation-cache still have the full set. " +
    "Disk validation-cache is authoritative after completed. Requires a mutating staff cap (not metrics_view/content_view only).",
    {
      job_id: z.string().describe("Job id from run_entry_diagnostics"),
      site: z.string().optional().describe(SITE_PARAM_DESC),
      ...diagnosticsIssueListParams,
    },
    async ({ job_id, site, open_issues_limit, open_issues_offset, issue_status, severity, category, codes }) => {
      const issueList: DiagnosticsIssueListArgs = {
        open_issues_limit,
        open_issues_offset,
        issue_status,
        severity,
        category,
        codes,
      };
      if (mcpToken && grants && !grantsCanMutateMetrics(grants)) {
        return denyResponse("metrics_mutate");
      }
      const siteResult = resolveSiteContext(site);
      if (!siteResult.ok) return siteFailResult(siteResult.error);
      const { domain } = siteResult;
      const issueArgsHint = {
        job_id,
        ...(site ? { site } : {}),
        ...(open_issues_limit != null ? { open_issues_limit } : {}),
        ...(severity ? { severity } : {}),
        ...(category ? { category } : {}),
        ...(codes?.length ? { codes } : {}),
      };
      try {
        const res = await fetch(
          `http://127.0.0.1:${MAIN_SERVER_PORT}/api/validation/diagnostics-jobs/${encodeURIComponent(job_id)}`,
          { headers: internalHeaders(undefined, { site: domain }) },
        );
        const data = await res.json() as Record<string, unknown>;

        if (res.status === 404 || data.status === "not_found") {
          return ok(
            {
              status: "not_found",
              code: "diagnostics_job_lost",
              job_id,
              message: String(data.message ?? "Job lost or expired."),
            },
            {
              warnings: [{
                code: "diagnostics_job_lost",
                message: "Job expired, evicted, or lost on restart. Call run_entry_diagnostics again — do not keep polling this job_id.",
              }],
              next_actions: [{
                tool: "run_entry_diagnostics",
                reason: "Start a new diagnostics job",
                args_hint: { freshness: "hard", confirm: true, ...(site ? { site } : {}) },
                priority: "recommended",
              }],
            },
          );
        }

        if (!res.ok) {
          return fail(String(data.message ?? data.error ?? `get job failed (${res.status})`), data);
        }

        const status = String(data.status ?? "");
        const scope = data.scope as { slugs?: string[] } | undefined;
        const scopeSlugs = Array.isArray(scope?.slugs) && scope!.slugs!.length > 0
          ? scope!.slugs
          : undefined;

        if (status === "queued" || status === "running") {
          const retry = Number(data.retry_after_seconds ?? 5);
          const issuesBySlug = data.issuesBySlug ?? {};
          const hasPartial =
            data.partial === true ||
            (issuesBySlug && typeof issuesBySlug === "object" && Object.keys(issuesBySlug as object).length > 0);
          const partialUrls = hasPartial ? urlsFromIssuesBySlug(issuesBySlug) : [];
          const { queue, warnings: queueWarnings } = await resolveDiagnosticsIssueQueue({
            domain,
            issueList,
            slugs: scopeSlugs,
            partialUrls: partialUrls.length > 0 ? partialUrls : undefined,
            issuesBySlugFallback: issuesBySlug,
            viewerAuthor: mcpViewerAuthor(mcpToken),
          });
          const next_actions: NextAction[] = [{
            tool: "get_diagnostics_job",
            reason: "Continue polling",
            args_hint: { ...issueArgsHint, ...(open_issues_offset != null ? { open_issues_offset } : {}) },
            priority: "required",
          }];
          const pageNext = diagnosticsIssuePageNextAction({
            tool: "get_diagnostics_job",
            args_hint: issueArgsHint,
            open_issues_next_offset: queue.open_issues_next_offset,
          });
          if (pageNext) next_actions.push(pageNext);
          return ok(
            {
              status,
              job_id,
              processed: data.processed,
              total: data.total,
              retry_after_seconds: retry,
              scope: data.scope,
              ...diagnosticsIssueQueueFields(queue),
              partial: data.partial === true,
              message: data.message,
            },
            {
              warnings: [
                {
                  code: "diagnostics_async",
                  message: "Job still running. Wait retry_after_seconds then call get_diagnostics_job again.",
                },
                ...(hasPartial
                  ? [{
                      code: "partial_results_job_still_running",
                      message:
                        "open_issues work queue only includes URLs flushed since this job started. Unvisited URLs are omitted until completed.",
                    }]
                  : []),
                ...queueWarnings,
              ],
              next_actions,
            },
          );
        }

        if (status === "failed") {
          return ok(
            {
              status: "failed",
              job_id,
              error: data.error,
              message: String(data.error ?? "Diagnostics job failed"),
            },
            {
              warnings: [{ code: "diagnostics_failed", message: String(data.error ?? "Job failed") }],
              next_actions: [{
                tool: "run_entry_diagnostics",
                reason: "Start a new diagnostics job after failure",
                args_hint: { freshness: "hard", confirm: true, ...(site ? { site } : {}) },
                priority: "optional",
              }],
            },
          );
        }

        const { queue, warnings: queueWarnings } = await resolveDiagnosticsIssueQueue({
          domain,
          issueList,
          slugs: scopeSlugs,
          issuesBySlugFallback: data.issuesBySlug,
          viewerAuthor: mcpViewerAuthor(mcpToken),
          });
        const next_actions: NextAction[] = diagnosticsJobNextActions({
          body: {
            status: "completed",
            job_id,
            purpose: data.purpose as { type?: string; issueId?: string } | undefined,
          },
          site,
        });
        const pageNext = diagnosticsIssuePageNextAction({
          tool: "get_diagnostics_job",
          args_hint: issueArgsHint,
          open_issues_next_offset: queue.open_issues_next_offset,
        });
        if (pageNext) next_actions.push(pageNext);
        if (queueWarnings.some((w) => w.code === "issues_missing_ids") && queue.open_issues[0]?.slug) {
          next_actions.push({
            tool: "get_entry_seo",
            reason: "Load claimable validation_issues[].id for a chosen slug",
            args_hint: { slug: queue.open_issues[0].slug, ...(site ? { site } : {}) },
            priority: "recommended",
          });
        }
        if (queue.open_issues_truncated) {
          queueWarnings.push({
            code: "open_issues_truncated",
            message:
              "open_issues[] is a ranked page of the open work queue (default 50). Soft-completed and other-author claims are excluded unless issue_status is completed, claimed, or all. Use open_issues_offset/open_issues_next_offset to page; full set remains in validation-cache / staff Diagnostics.",
          });
        }
        return ok(
          {
            status: "completed",
            job_id,
            cache_updated: data.cache_updated === true,
            ...diagnosticsIssueQueueFields(queue),
            summary: data.summary,
            scope: data.scope,
          },
          { warnings: queueWarnings, next_actions },
        );
      } catch (e) {
        return fail(`Failed to get diagnostics job: ${(e as Error).message}`);
      }
    }
  );

  // ── Shared helpers for the new split tools ──────────────────────────────────

  // Safe top-level paths are resolved per content-type via safeTopLevelFieldsForConfig (editor.type).

  const META_COMMON_FIELDS = new Set<string>(COMMON_META_KEYS);
  const META_LOCALE_FIELDS = new Set([
    "page_title", "description", "og_image", "og_type",
    "og_url", "og_locale", "canonical_url",
    "robots", "priority", "change_frequency",
  ]);
  const ALL_KNOWN_META_FIELDS = new Set([...META_COMMON_FIELDS, ...META_LOCALE_FIELDS]);

  const layoutTargetSchema = z
    .enum(["auto", "entry", "type_single", "type_template"])
    .optional()
    .default("auto")
    .describe(LAYOUT_TARGET_DESC);
  const confirmLayoutTargetSchema = z
    .boolean()
    .optional()
    .describe('Set true after choosing layout_target "entry" or "type_template" when confirm_layout_target was required.');

  function bindingPropagateSideEffects(boundUpdates: unknown): McpSideEffect[] | undefined {
    if (!Array.isArray(boundUpdates) || boundUpdates.length === 0) return undefined;
    return [{
      kind: "binding_propagate",
      summary: `Server propagated bound section updates to ${boundUpdates.length} sibling file(s): ${boundUpdates.join(", ")}`,
    }];
  }

  // update_fields — single entry; meta + body + at most one section index
  mcp.tool(
    "update_fields",
    "The only single-entry field write tool. Apply one or more field updates to one page/locale. " +
    "Each updates[] item is set-mode (value) or reset-mode (reset:true, no value/meta_target). " +
    "reset:true clears the override via the field-reset API (inherit lower layer). " +
    "updates length 1 = single-field edit. May mix meta.*, safe top-level body fields, and fields under ONE sections.N.* index. " +
    "Rejects two or more distinct section indexes (split into separate calls so bindings can propagate). " +
    "sections.N.* patches an existing slot only — missing index fails (reload, or edit template.{locale}.yml with layout_target type_template). Does not create overlay patches or grow sections[]. " +
    "field_path routing: sections.* and safe top-level → locale; seo.main_keyword|seo.kw_monthly_volume|seo.kw_difficulty|seo.pillar_path|seo.is_pillar|seo.refresh_tier → locale seo: (never _common.yml, no meta_target); " +
    "SEO writes on live {locale}.yml or any draft (variant at 0% traffic); experiments (traffic > 0) fail with seo_variant_forbidden. Promote applies the draft's seo: over live; " +
    "seo.include_in_clustering (MCP-only boolean, never YAML) expands to pillar_path/is_pillar — requires content-type seo_monitoring.enabled; " +
    "seo.refresh_tier is fast|medium|evergreen (fact-staleness); cannot clear (null/reset forbidden) — omit to leave unchanged; pick help via get_entry_fields fill_intent or explain_site topic seo; " +
    "research writes: if any of main_keyword|kw_monthly_volume|kw_difficulty is in updates, omitted metrics are forced to null (pass both integers to keep them); " +
    "kw_monthly_volume ≥ 0 integer; kw_difficulty 0–100 integer; not GSC. " +
    "B+B1: when OpenRush is configured, writing kw_* is rejected (seo_research_use_openrush) — call get_or_refresh_seo_research action keyword_metrics (cache only, no YAML). " +
    "When OpenRush is off, kw_* sets require seo_research_source: staff_provided|external:<name> (guesses rejected). " +
    "live seo.main_keyword must be unique site-wide (exact after trim; self may re-save); conflict → seo_keyword_taken; missing seo-index.json → seo_index_unavailable (hard block); " +
    "on=true needs non-empty seo.pillar_path or seo.is_pillar:true after merge; on=false → pillar_path:null + is_pillar:false; " +
    "raw seo.pillar_path:null still opts out (warns). While ORPHAN_PAGE / PARTIALLY_SET_CLUSTER is open, " +
    "becoming a hub (is_pillar) or opting out requires confirm_cluster_resolution: true (joining a hub does not). " +
    "Page-level fields (fixed system rule, fieldScope: funnel.*, published_at, detached, authors) → _common.yml (all languages; warning); " +
    "everything else (incl. meta.robots|priority|change_frequency, which are per language, and unknown meta.*) → locale. meta_target is ignored (warning).\n\n" +
    "Live gate: live writes need meta.page_title + meta.description; editor.required cannot be cleared on live. Drafts exempt.\n" +
    "CIRCULAR TRAP: if both meta.description and body description are empty, set BOTH in this one updates[] call.\n\n" +
    "funnel.stage / funnel.products (and funnel / reset:true) write page _common.yml journey membership. " +
    "Requires content_edit_structure. Path-touched merge; gate fail before any other writes → nothing applied. " +
    "locale/variant do not scope funnel (warning). Multi-slug meta/funnel: update_entry_attributes. Not for section topology.\n" +
    "updated_at: title / meta.page_title / meta.description / section copy or images stamp now on the layer file; seo.* / robots / redirects / og_image / funnel do not; variants do not move live lastmod until promote.\n\n" +
    MULTI_SITE_TOOL_BLURB + "\n\n" +
    "IMPORTANT — versioning: ask before live edit when versioning.yml exists; pass confirm_live_edit: true or variant.\n\n" +
    "Account gate (Require Signup): is_signup:true must satisfy auth.signup.field_map when allow_signup is not false. " +
    "Required form.* map rows need fields.<name>.required:true. Typical free plan: hidden fields.plan with " +
    "default \"{{ global.default_free_signup_plan | 4geeks-basic-subscription }}\". " +
    "Signup/login GTM names are tracking.signup_event_name / login_event_name (aliases after rename) — not hardcoded. " +
    "conversion_name is always required (name or null/Off); gate does not waive it. Prefer signup/login event as conversion_name when that is the goal; if it equals the auth event, tracking fires once from auth. " +
    "Gate is form-level. Call explain_site topic lead-forms. Failures return action_required: fix_signup_field_map.",
    {
      slug: z.string().describe("Page slug"),
      locale: z.string().default("en").describe("Locale code, e.g. 'en' or 'es'"),
      updates: z.array(z.object({
        field_path: z.string().describe(
          "Dot path: sections.0.title, meta.description, seo.main_keyword, funnel.stage, funnel.products, title, …",
        ),
        value: z.unknown().optional().describe("New value (required unless reset:true)"),
        reset: z.boolean().optional().describe(
          "When true, clear this field (inherit lower layer). Do not send value or meta_target on this item.",
        ),
        meta_target: z.enum(["locale", "common"]).optional().describe(
          "Deprecated and ignored: page-level vs locale is a fixed system rule (fieldScope).",
        ),
      })).min(1).describe("Field updates (min 1). At most one distinct sections.N index. Each item is set (value) or reset (reset:true)."),
      contentType: z.string().optional().describe("Content type hint. Omit to auto-detect."),
      variant: z.string().optional().describe("Variant slug to write locale fields to."),
      confirm_live_edit: z.boolean().optional().describe("Confirm live overwrite when versioning.yml exists and variant is omitted."),
      layout_target: layoutTargetSchema,
      confirm_layout_target: confirmLayoutTargetSchema,
      confirm_new_values: z.boolean().optional().describe(
        "Set true after principal approval when setting category (or other URL param) to a slug not yet used by peers of this locale.",
      ),
      confirm_cluster_resolution: z.boolean().optional().describe(
        "Required when becoming a pillar (seo.is_pillar:true) or opting out of clustering while ORPHAN_PAGE / PARTIALLY_SET_CLUSTER is still open. Prefer joining a hub with seo.pillar_path instead.",
      ),
      seo_optout_reason: z.string().optional().describe(
        "Idea-born pages only: why this page leaves every cluster (min 40 chars). Allowed only when the origin idea is fast_decay_news or broken_url; otherwise seo_optout_idea_born.",
      ),
      seo_research_source: z
        .string()
        .optional()
        .describe(
          "Required when setting seo.kw_monthly_volume and/or seo.kw_difficulty while OpenRush is off: staff_provided or external:<tool_name>. " +
            "Rejected when OpenRush is on (use get_or_refresh_seo_research action keyword_metrics). Rejected: openrush, estimated, model, empty.",
        ),
      create_redirect: z.boolean().optional().describe(
        "When renaming live slug (field_path slug): required if published_at is >= 24h ago, or when live ads (Meta/Google) still use the old URL (refused with live_ads_point_to_old_url, no override). Adds old URL to meta.redirects.",
      ),
      why: z.string().describe(AGENT_WHY_DESC),
      highlights: z.array(z.string()).optional().describe(AGENT_HIGHLIGHTS_DESC),
      agent_session_id: z
        .string()
        .describe("Required. From agent_session start — groups this write for staff monitoring."),
      site: z.string().optional().describe(SITE_PARAM_DESC),
    },
    async ({ slug, locale, updates: inputUpdates, contentType, variant, confirm_live_edit, layout_target, confirm_layout_target, confirm_new_values, confirm_cluster_resolution, seo_optout_reason, seo_research_source, create_redirect, why, highlights, agent_session_id, site }) => {
      const siteResult = resolveSiteContext(site);
      if (!siteResult.ok) return siteFailResult(siteResult.error);
      const { contentPath, contentFolder, domain } = siteResult;
      const fieldUpdatesForReport = inputUpdates.map((u) => ({
        field_path: u.field_path,
        value: u.value,
        reset: u.reset,
      }));
      const reportCheck = requireMutateWhyHighlights(why, highlights, {
        mode: "mutate_with_updates",
        updates: fieldUpdatesForReport,
      });
      if (!reportCheck.ok) return reportCheck.result;
      const { why: whyText, highlights: highlightList } = reportCheck;
      try {
        assertSafeSegment(slug, "slug");
        assertSafeLocale(locale);
        if (contentType) assertSafeSegment(contentType, "contentType");
        if (variant) assertSafeSegment(variant, "variant");
      } catch (e) {
        return fail((e as Error).message);
      }

      if (inputUpdates.some(touchesMetaRedirects)) {
        return fail(
          "meta.redirects (the page's old addresses) cannot be written with update_fields. Use update_redirect: live (edit_redirects) or variant for a draft (seo_edit).",
          {
            code: "meta_redirects_use_update_redirect",
            field_paths: inputUpdates.filter(touchesMetaRedirects).map((u) => u.field_path),
            next_actions: [
              {
                tool: "update_redirect",
                priority: "required",
                reason: "One old address per call; pass variant + content_type + slug + locale to stage it on a draft.",
                args_hint: {
                  action: "add",
                  ...(variant
                    ? { variant, content_type: contentType, slug, locale }
                    : {}),
                  ...(site ? { site } : {}),
                },
              },
            ],
          },
        );
      }

      let updates = inputUpdates;
      const clusterToggleWarnings: McpWarning[] = [];

      const pathCounts = new Map<string, number>();
      for (const u of updates) {
        pathCounts.set(u.field_path, (pathCounts.get(u.field_path) || 0) + 1);
      }
      const dupPaths = [...pathCounts.entries()].filter(([, n]) => n > 1).map(([p]) => p);
      if (dupPaths.length > 0) {
        return fail(`Duplicate field_path(s) in updates[]: ${dupPaths.join(", ")}`);
      }

      const sectionIndexes = new Set<number>();
      for (const u of updates) {
        const m = u.field_path.match(/^sections\.(\d+)(?:\.|$)/);
        if (m) sectionIndexes.add(parseInt(m[1], 10));
      }
      if (sectionIndexes.size > 1) {
        const indexes = [...sectionIndexes].sort((a, b) => a - b);
        return actionRequired(
          {
            success: false,
            action_required: "split_section_updates",
            message:
              `updates[] touches multiple section indexes [${indexes.join(", ")}]. ` +
              `Call update_fields once per section so live binding propagate can run.`,
            section_indexes: indexes,
          },
          indexes.map((idx) => ({
            tool: "update_fields",
            priority: "required" as const,
            reason: `Apply fields for sections.${idx} only (plus any meta/body in that same call).`,
            args_hint: {
              slug,
              locale,
              contentType,
              confirm_live_edit: true,
              updates: updates.filter((u) => {
                const m = u.field_path.match(/^sections\.(\d+)(?:\.|$)/);
                return !m || parseInt(m[1], 10) === idx;
              }),
            },
          })),
        );
      }

      const resolved = resolveContentType(slug, contentType, contentPath, { allowSharedLayout: true });
      if (!resolved) {
        return fail(`Page not found for slug '${slug}'${contentType ? ` (contentType: ${contentType})` : ""}`);
      }

      const urlParams = listExtraUrlPatternParams(resolved.config.url_pattern);
      for (const param of urlParams) {
        const paramUpdate = updates.find((u) => u.field_path === param);
        if (!paramUpdate) continue;
        const paramValue = extractParamSlug(paramUpdate.value);
        if (!paramValue) continue;
        const peerGate = validateUrlParamPeerValues(
          contentPath,
          resolved.contentType,
          resolved.config,
          { [locale]: { [param]: paramValue } },
          confirm_new_values,
        );
        if (peerGate) {
          return actionRequired(
            {
              success: false,
              action_required: "confirm_new_url_param_value",
              code: "confirm_new_url_param_value",
              message:
                `New value '${paramValue}' for URL param '${param}' (${locale}) is not used by any ${locale} peer. ` +
                `Observed: [${peerGate.observed_values.slice(0, 40).join(", ")}]. ` +
                "Get principal approval, then retry with confirm_new_values: true or pick an observed slug.",
              ...peerGate,
              contentType: resolved.contentType,
              slug,
            },
            [
              {
                tool: "update_fields",
                reason: "Retry with confirm_new_values: true or an observed URL param value",
                args_hint: { slug, locale, contentType: resolved.contentType, updates: inputUpdates, confirm_new_values: true, site },
                priority: "required",
              },
              {
                tool: "get_content_type_info",
                reason: `Inspect observed_values_by_locale.${param}`,
                args_hint: { contentType: resolved.contentType, site },
                priority: "recommended",
              },
            ],
          );
        }
      }

      const safeTop = safeTopLevelFieldsForConfig(resolved.config);
      const isSeoPath = (p: string) =>
        isKnownSeoFieldPath(p) ||
        p === `${SEO_YAML_KEY}.pillar` ||
        isSeoIncludeInClusteringPath(p);
      const funnelUpdates = updates.filter((u) => isFunnelFieldPath(u.field_path));
      const nonFunnelUpdates = updates.filter((u) => !isFunnelFieldPath(u.field_path));
      for (const u of updates) {
        const p = u.field_path;
        if (
          p.startsWith("sections.") ||
          p.startsWith("meta.") ||
          isSeoPath(p) ||
          isFunnelFieldPath(p) ||
          safeTop.has(p)
        ) {
          continue;
        }
        return fail(
          `Disallowed field_path '${p}'. Must start with 'sections.', 'meta.', 'funnel.stage|funnel.products', 'seo.main_keyword|seo.kw_monthly_volume|seo.kw_difficulty|seo.pillar_path|seo.is_pillar|seo.refresh_tier|seo.include_in_clustering', or be one of: ${[...safeTop].join(", ")}.`,
        );
      }

      const seoTouching = updates.some((u) => isSeoPath(u.field_path));
      if (seoTouching) {
        const layerGate = assertSeoWriteLayerAllowed({
          contentType: resolved.contentType,
          slug,
          locale,
          variant,
          contentRoot: contentPath,
        });
        if (!layerGate.ok) {
          const siteHint = site ? { site } : {};
          const next_actions: NextAction[] = [
            {
              tool: "update_fields",
              priority: "required",
              reason:
                "Edit cluster SEO on live (omit variant) or on a draft at 0% traffic — experiments (traffic > 0) cannot change seo:.",
              args_hint: {
                slug,
                contentType: resolved.contentType,
                locale,
                ...siteHint,
                updates: inputUpdates.map((u) =>
                  u.reset === true
                    ? { field_path: u.field_path, reset: true }
                    : { field_path: u.field_path, value: u.value },
                ),
              },
            },
          ];
          return fail(layerGate.error, { code: layerGate.code, next_actions });
        }
      }

      for (const u of updates) {
        if (u.reset === true) {
          if (u.value !== undefined || u.meta_target !== undefined) {
            return fail(
              `Reset item for '${u.field_path}' must not include value or meta_target (reset:true clears the field).`,
            );
          }
        } else if (u.value === undefined) {
          return fail(`value is required for '${u.field_path}' unless reset:true`);
        }
      }

      const resetUpdates = nonFunnelUpdates.filter((u) => u.reset === true);
      const setUpdates = nonFunnelUpdates.filter((u) => u.reset !== true);

      const liveSlugUpdate = !variant
        ? setUpdates.find((u) => u.field_path === "slug" && typeof u.value === "string")
        : undefined;
      if (mcpToken) {
        const needsSeo = nonFunnelUpdates.some((u) => u.field_path.startsWith("meta.") || isSeoPath(u.field_path));
        const needsContent = nonFunnelUpdates.some(
          (u) => !u.field_path.startsWith("meta.") && !isSeoPath(u.field_path),
        );
        const needsFunnelStructure = funnelUpdates.length > 0;
        if (needsSeo && !(await checkCap(mcpToken, "seo_edit", resolved.contentType))) {
          return denyWriteSuggestPropose("seo_edit", resolved.contentType);
        }
        if (needsContent && !(await checkCap(mcpToken, "content_edit_text", resolved.contentType))) {
          return denyWriteSuggestPropose("content_edit_text", resolved.contentType);
        }
        if (
          (liveSlugUpdate || needsFunnelStructure) &&
          !(await checkCap(mcpToken, "content_edit_structure", resolved.contentType))
        ) {
          return denyResponse("content_edit_structure", resolved.contentType);
        }
      }

      // Atomic funnel gate: validate merge before any YAML writes in this call.
      let funnelValidated = false;
      if (funnelUpdates.length > 0) {
        const commonPath = path.join(
          contentPath,
          getDirectory(resolved.contentType, resolved.config),
          slug,
          "_common.yml",
        );
        const currentFunnel = readFunnelBlockFromFile(commonPath);
        const fieldUpdates: FunnelFieldUpdate[] = funnelUpdates.map((u) => ({
          field_path: u.field_path,
          value: u.value,
          reset: u.reset === true,
        }));
        const merged = applyFunnelFieldUpdates(currentFunnel, fieldUpdates);
        if (!merged.ok) {
          return actionRequired(
            {
              success: false,
              action_required: merged.code,
              code: merged.code,
              message: merged.error,
              details: merged.details,
            },
            [
              {
                tool: "get_product_funnel",
                reason: "Inspect journey membership before retrying funnel writes",
                args_hint: { slug, site },
                priority: "recommended",
              },
            ],
          );
        }
        const gates = assertFunnelAudienceGates(merged.coerced, {
          contentType: resolved.contentType,
          contentSlug: slug,
          contentRoot: contentPath,
        });
        if (!gates.ok) {
          return actionRequired(
            {
              success: false,
              action_required: gates.code,
              code: gates.code,
              message: gates.error,
              details: gates.details,
            },
            [
              {
                tool: "get_product",
                reason: "Fix product audience / personas, then retry funnel bindings",
                args_hint: { slug: (gates.details as { product?: string } | undefined)?.product, site },
                priority: "required",
              },
              {
                tool: "get_product_funnel",
                reason: "Re-read journey after audience fix",
                args_hint: { slug, site },
                priority: "recommended",
              },
            ],
          );
        }
        funnelValidated = true;
      }

      const agenticGate = await runAgenticWriteGate({
        mcpToken,
        contentType: resolved.contentType,
        slug,
        locale,
        variant,
        domain,
        site,
      });
      if ("deny" in agenticGate) return agenticGate.deny;

      const liveGate = confirmLiveEditGate({
        tool: "update_fields",
        slug,
        contentType: resolved.contentType,
        locale,
        contentPath,
        variant,
        confirm_live_edit,
        extraArgsHint: { updates: inputUpdates, layout_target, confirm_layout_target },
      });
      if (liveGate) return liveGate;

      if (resetUpdates.length > 0) {
        const ct = resolved.contentType;
        const resetResults: Array<{
          field_path: string;
          noop: boolean;
          path?: string;
          storage?: string;
        }> = [];
        for (const u of resetUpdates) {
          try {
            const url = `http://127.0.0.1:${MAIN_SERVER_PORT}/api/content-types/${encodeURIComponent(ct)}/field-reset/${encodeURIComponent(slug)}`;
            const res = await fetch(url, {
              method: "POST",
              headers: internalHeaders(mcpToken, { site: domain }),
              body: JSON.stringify({ field: u.field_path, locale, variant: variant || undefined }),
            });
            const data = await res.json() as {
              error?: string;
              noop?: boolean;
              path?: string;
              storage?: string;
            };
            if (!res.ok) {
              return fail(data.error || `field-reset failed for '${u.field_path}': ${res.status}`);
            }
            resetResults.push({
              field_path: u.field_path,
              noop: !!data.noop,
              ...(data.path ? { path: data.path } : {}),
              ...(data.storage ? { storage: data.storage } : {}),
            });
          } catch (e) {
            return fail(`field-reset failed for '${u.field_path}': ${(e as Error).message}`);
          }
        }

        if (setUpdates.length === 0 && !funnelValidated) {
          const hasSeo = resetUpdates.some(
            (u) => u.field_path.startsWith("meta.") || isSeoPath(u.field_path),
          );
          const hasContent = resetUpdates.some(
            (u) => !u.field_path.startsWith("meta.") && !isSeoPath(u.field_path),
          );
          const next_actions: NextAction[] = [];
          if (hasContent) {
            const resetFieldPaths = resetUpdates
              .filter((u) => !u.field_path.startsWith("meta.") && !isSeoPath(u.field_path))
              .map((u) => u.field_path);
            next_actions.push({
              tool: "get_entry_fields",
              reason: "Confirm provenance after reset",
              args_hint: {
                slug,
                contentType: ct,
                locale,
                fields: resetFieldPaths,
                ...(variant ? { variant } : {}),
                ...(site ? { site } : {}),
              },
              priority: "recommended",
            });
          }
          if (hasSeo) {
            next_actions.push({
              tool: "get_entry_seo",
              reason: "Confirm SEO/meta after reset",
              args_hint: {
                slug,
                contentType: ct,
                locale,
                ...(variant ? { variant } : {}),
                ...(site ? { site } : {}),
              },
              priority: "recommended",
            });
          }
          if (agenticGate.shouldRefreshClaim) {
            await refreshAgenticClaimAfterLiveWrite({
              mcpToken,
              contentType: ct,
              slug,
              locale,
              domain,
            });
          }
          return ok(
            {
              message: `Reset ${resetResults.length} field(s) on ${ct}/${slug}`,
              resets: resetResults,
            },
            { warnings: [], next_actions },
          );
        }

        updates = setUpdates;
      } else {
        updates = setUpdates;
      }

      const touchesSections = updates.some((u) => u.field_path.startsWith("sections."));
      const layoutGate = resolveLayoutTargetGate({
        tool: "update_fields",
        contentType: resolved.contentType,
        config: resolved.config,
        slug,
        locale,
        layout_target: layout_target as LayoutTarget | undefined,
        confirm_layout_target,
        requireConfirmWhenAuto: touchesSections,
      });
      if ("gate" in layoutGate) return layoutGate.gate;
      const layoutTarget = layoutGate.target;

      const pathInfo = pathForLayoutTarget({
        contentPath,
        contentType: resolved.contentType,
        config: resolved.config,
        slug,
        locale,
        layoutTarget,
        variant,
      });
      try { assertWithinBase(pathInfo.filePath, contentPath); } catch (e) {
        return fail((e as Error).message);
      }

      const currentDoc = fs.existsSync(pathInfo.filePath)
        ? safeLoad(fs.readFileSync(pathInfo.filePath, "utf-8")) || {}
        : {};
      const currentSeo =
        currentDoc.seo && typeof currentDoc.seo === "object" && !Array.isArray(currentDoc.seo)
          ? (currentDoc.seo as SeoBlock)
          : {};

      const expanded = expandSeoClusterToggle({
        contentType: resolved.contentType,
        contentRoot: contentPath,
        updates: updates.map((u) => ({
          field_path: u.field_path,
          value: u.value as unknown,
          ...(u.meta_target ? { meta_target: u.meta_target } : {}),
        })),
        currentSeo,
        slug,
        locale,
        site,
        variant,
      });
      if (!expanded.ok) {
        if (expanded.kind === "action_required") {
          return actionRequired(
            {
              success: false,
              action_required: expanded.action_required,
              code: expanded.code,
              message: expanded.message,
              ...(expanded.details ?? {}),
            },
            expanded.next_actions,
          );
        }
        return fail(expanded.message, { code: expanded.code, ...(expanded.details ?? {}) });
      }
      updates = expanded.updates;
      clusterToggleWarnings.push(...expanded.warnings);

      const clusterGate = clusterResolutionConfirmRequired({
        contentPath,
        contentType: resolved.contentType,
        slug,
        locale,
        updates: updates.map((u) => ({
          field_path: u.field_path,
          value: u.value as unknown,
          ...(u.meta_target ? { meta_target: u.meta_target } : {}),
        })),
        confirm_cluster_resolution,
        site,
      });
      if (clusterGate.blocked) {
        return actionRequired(
          {
            success: false,
            action_required: clusterGate.code,
            code: clusterGate.code,
            message: clusterGate.message,
            ...clusterGate.details,
          },
          clusterGate.next_actions,
        );
      }

      const researchGate = seoResearchWriteGate({
        contentRoot: contentPath,
        updates: updates.map((u) => ({
          field_path: u.field_path,
          value: u.value as unknown,
          reset: u.reset,
        })),
        seo_research_source,
        slug,
        locale,
        contentType: resolved.contentType,
        site,
      });
      if (!researchGate.ok) {
        return actionRequired(
          {
            success: false,
            action_required: researchGate.code,
            code: researchGate.code,
            message: researchGate.message,
            ...researchGate.details,
          },
          researchGate.next_actions,
        );
      }
      if (researchGate.source) {
        clusterToggleWarnings.push({
          code: "seo_research_source_recorded",
          message: `seo_research_source=${researchGate.source} for YAML kw_* write (OpenRush off). Cite this source in why/highlights for staff.`,
        });
      }

      const refreshTierPickActions: NextAction[] = [
        {
          tool: "get_entry_fields",
          priority: "recommended",
          reason: "Read seo.refresh_tier fill_intent / constraints to pick fast|medium|evergreen.",
          args_hint: {
            slug,
            locale,
            contentType: resolved.contentType,
            fields: ["seo.refresh_tier"],
            ...(variant ? { variant } : {}),
            ...(site ? { site } : {}),
          },
        },
        {
          tool: "explain_site",
          priority: "recommended",
          reason: "Full refresh_tier decision tree (not GSC traffic decay).",
          args_hint: { topic: "seo", ...(site ? { site } : {}) },
        },
      ];
      for (const u of updates) {
        if (u.field_path !== "seo.refresh_tier") continue;
        if (u.reset === true || u.value === null || u.value === "") {
          return actionRequired(
            {
              success: false,
              action_required: "pick_refresh_tier",
              code: "seo_refresh_tier_clear_forbidden",
              message:
                "seo.refresh_tier cannot be cleared. Pick fast, medium, or evergreen (omit the field to leave unchanged).",
            },
            refreshTierPickActions,
          );
        }
        if (typeof u.value !== "string" || !(SEO_REFRESH_TIERS as readonly string[]).includes(u.value)) {
          return actionRequired(
            {
              success: false,
              action_required: "pick_refresh_tier",
              code: "seo_refresh_tier_invalid",
              message: "seo.refresh_tier must be fast, medium, or evergreen.",
            },
            refreshTierPickActions,
          );
        }
      }

      if (updates.length === 0) {
        return ok(
          {
            message:
              `No disk write: ${SEO_INCLUDE_IN_CLUSTERING} on with existing cluster membership ` +
              `(${resolved.contentType}/${slug}). Virtual field is never persisted.`,
            include_in_clustering: true,
          },
          {
            warnings: [
              ...clusterToggleWarnings,
              {
                code: "seo_include_in_clustering_noop",
                message:
                  "seo.include_in_clustering is MCP-only (not written to YAML). Membership already satisfied; no seo.* change.",
              },
            ],
            next_actions: [
              {
                tool: "get_entry_seo",
                priority: "optional",
                reason: "Confirm include_in_clustering and locale seo:.",
                args_hint: {
                  slug,
                  locale,
                  contentType: resolved.contentType,
                  ...(variant ? { variant } : {}),
                  ...(site ? { site } : {}),
                },
              },
            ],
          },
        );
      }

      const catalogGate = formSourceWriteGate(
        collectFormSourceHitsFromUpdates(updates, currentDoc),
        {
          tool: "update_fields",
          site,
          contentType: resolved.contentType,
          slug,
          retryArgs: {
            slug,
            locale,
            contentType: resolved.contentType,
            updates: inputUpdates,
            confirm_live_edit,
            variant,
            layout_target,
            confirm_layout_target,
            site,
          },
        },
      );
      if (catalogGate) return catalogGate;

      const commonFilePath = path.join(contentPath, getDirectory(resolved.contentType, resolved.config), slug, "_common.yml");

      const localeEntries: Array<[string, unknown]> = [];
      const commonEntries: Array<[string, unknown]> = [];
      const slugRenameValue = !variant
        ? updates.find((u) => u.field_path === "slug" && typeof u.value === "string")?.value as string | undefined
        : undefined;
      const formLocationPageField =
        (resolved.config as { forms?: { location?: { entry_field?: string } } } | undefined)?.forms?.location
          ?.entry_field ?? null;
      const formLocationNextActions: NextAction[] = [];
      const scopeOpts = formLocationPageField ? { commonKeys: [formLocationPageField] } : undefined;
      for (const { field_path, value } of updates) {
        if (field_path === "slug" && slugRenameValue !== undefined) {
          continue;
        }
        if (!field_path.startsWith("sections.") && isCommonField(field_path, scopeOpts)) {
          commonEntries.push([field_path, value]);
        } else {
          localeEntries.push([field_path, value]);
        }
      }

      const localeRelPath = `${contentFolder}/${pathInfo.relativeHint}`;
      const ctDir = getDirectory(resolved.contentType, resolved.config);
      const commonRelPath = `${contentFolder}/${ctDir}/${slug}/_common.yml`;

      if (localeEntries.length > 0 && !fs.existsSync(pathInfo.filePath)) {
        if (!variant && layoutTarget === "entry") {
          return missingLocaleFail({ tool: "update_fields", mode: "write", contentType: resolved.contentType, slug, locale, contentPath });
        }
        return fail(`File not found: ${pathInfo.relativeHint}`);
      }

      if (localeEntries.length > 0) {
        const conflictErr = await getConflictError(
          pathInfo.filePath,
          localeRelPath,
          localeEntries,
          { updates: localeEntries.map(([p, v]) => ({ field_path: p, value: v })) },
          domain,
          mcpToken,
        );
        if (conflictErr) return conflictErr;
      }
      if (commonEntries.length > 0) {
        const conflictErr = await getConflictError(
          commonFilePath,
          commonRelPath,
          commonEntries,
          { updates: commonEntries.map(([p, v]) => ({ field_path: p, value: v })) },
          domain,
          mcpToken,
        );
        if (conflictErr) return conflictErr;
      }

      const results: string[] = [];
      let boundUpdates: unknown;
      const warnings: McpWarning[] = [
        ...variantWarningsIfNeeded(variant),
        ...clusterToggleWarnings,
      ];
      let renameResult: Record<string, unknown> | null = null;
      if (touchesSections) {
        warnings.push({
          code: "section_index_no_create",
          message:
            "sections.N.* patches an existing slot only (this file or template.{locale}.yml). Missing index fails — reload get_entry_fields or use layout_target type_template. Does not create overlay patches. Merge: server/section-merge.ts.",
        });
      }
      if (commonEntries.length > 0) {
        warnings.push({
          code: "common_fields_all_languages",
          message: `${commonEntries.map(([p]) => p).join(", ")} ${commonEntries.length === 1 ? "is a" : "are"} page-level field (fieldScope common): written to ${commonRelPath} and changes every language.`,
        });
      }
      if (variant && commonEntries.length > 0) {
        warnings.push({
          code: "common_meta_ignores_variant",
          message:
            "Page-level fields write _common.yml and ignore variant. To stage them for review, use proposals_create (the draft carries them until publish).",
        });
      }
      if (updates.some((u) => u.meta_target !== undefined)) {
        warnings.push({
          code: "meta_target_ignored",
          message: "meta_target is ignored: page-level vs locale is a fixed system rule (fieldScope).",
        });
      }

      // Funnel writes live _common.yml first (journey kept if later locale writes fail).
      if (funnelValidated) {
        const funnelResult = await applyFieldUpdates({
          contentType: resolved.contentType,
          slug,
          locale,
          variant,
          updates: funnelUpdates.map((u) => ({
            field_path: u.field_path,
            value: u.value,
            reset: u.reset === true,
          })),
          author: "agent",
          contentRoot: contentPath,
          skipSharedLayoutFanOut: true,
        });
        if (!funnelResult.ok) {
          return actionRequired(
            {
              success: false,
              action_required: funnelResult.code,
              code: funnelResult.code,
              message: funnelResult.error,
              details: funnelResult.details,
            },
            [
              {
                tool: "update_fields",
                priority: "required",
                reason: "Retry funnel paths only",
                args_hint: {
                  slug,
                  locale,
                  contentType: resolved.contentType,
                  confirm_live_edit: true,
                  updates: funnelUpdates.map((u) =>
                    u.reset === true
                      ? { field_path: u.field_path, reset: true }
                      : { field_path: u.field_path, value: u.value },
                  ),
                },
              },
            ],
          );
        }
        for (const rel of funnelResult.wrote) {
          if (rel.includes("/") || rel.endsWith(".yml") || rel.endsWith(".yaml")) {
            notifyMcpContentWrite(rel, undefined, { agent_session_id });
          }
        }
        results.push(`funnel → _common.yml`);
        for (const w of funnelResult.warnings) {
          if (!warnings.some((x) => x.code === w.code && x.message === w.message)) {
            warnings.push({ code: w.code, message: w.message });
          }
        }
      }

      if (localeEntries.length > 0) {
        const ops = localeEntries.map(([p, v]) => ({ action: "update_field", path: p, value: v }));
        const apiResult = await callEditSectionsApi(
          {
            contentType: resolved.contentType,
            slug,
            locale,
            variant,
            layoutTarget,
            operations: ops,
            why: whyText,
            highlights: highlightList,
            agent_session_id,
            ...(seo_optout_reason ? { seo_optout_reason } : {}),
          },
          mcpToken,
          domain,
        );
        if ("error" in apiResult) return apiResult.error;
        boundUpdates = apiResult.data.boundUpdates;
        appendSharedTemplateHtmlCacheWarning(warnings, apiResult.data, layoutTarget);
        warnings.push(...deprecatedTemplateRefWarnings(apiResult.data.deprecated_template_refs));
        warnings.push(...textLimitWarnings(apiResult.data.text_limit_warnings));
        warnings.push(...factLiteralWarnings(apiResult.data.fact_literal_warnings));
        warnings.push(...internalLinkWarnings(apiResult.data.link_warnings));
        warnings.push(...formLocationMcpWarnings(apiResult.data.form_location_warnings));
        results.push(`${localeEntries.length} field(s) → ${pathInfo.relativeHint}`);
        const touchedFormLocation = localeEntries.some(([p]) => /\.fields\.location(\.|$)/.test(p));
        if (touchedFormLocation && formLocationPageField) {
          warnings.push({
            code: "form_location_override",
            message:
              `This page type has a page-wide Locations field (${formLocationPageField} in _common.yml). ` +
              `fields.location on a form overrides it for this form, in this language file only (${pathInfo.relativeHint}). ` +
              `Set ${formLocationPageField} via update_fields unless this form must differ; repeat per language if it must.`,
          });
          formLocationNextActions.push({
            tool: "update_fields",
            priority: "recommended",
            reason: `Set the page-wide ${formLocationPageField} instead of a per-form override (unless this form must differ)`,
            args_hint: {
              slug,
              locale,
              contentType: resolved.contentType,
              updates: [{ field_path: formLocationPageField, value: ["<location-slug>"] }],
            },
          });
        }
      }

      if (commonEntries.length > 0) {
        const ops = commonEntries.map(([p, v]) => ({ action: "update_field", path: p, value: v }));
        const apiErr = await callEditCommonApi(
          {
            contentType: resolved.contentType,
            slug,
            operations: ops,
            why: whyText,
            highlights: highlightList,
            agent_session_id,
          },
          mcpToken,
          domain,
        );
        if (apiErr) {
          if (localeEntries.length > 0) {
            return actionRequired(
              {
                success: false,
                action_required: "retry_common_meta",
                message:
                  "Locale fields were written but _common.yml update failed. " +
                  "Re-call update_fields with only the common meta paths.",
                wrote: results,
                common_error: apiErr,
              },
              [{
                tool: "update_fields",
                priority: "required",
                reason: "Retry common-meta paths only.",
                args_hint: {
                  slug,
                  locale,
                  contentType: resolved.contentType,
                  confirm_live_edit: true,
                  updates: commonEntries.map(([field_path, value]) => ({ field_path, value })),
                },
              }],
            );
          }
          return apiErr;
        }
        results.push(`${commonEntries.length} field(s) → _common.yml`);
      }

      if (slugRenameValue !== undefined) {
        const renamed = await callRenameSlugApi(
          {
            contentType: resolved.contentType,
            folderSlug: slug,
            locale,
            newSlug: slugRenameValue,
            createRedirect: !!create_redirect,
            enforceRedirectPolicy: true,
          },
          mcpToken,
          domain,
        );
        if (!renamed.ok) {
          if (results.length > 0) {
            return actionRequired(
              {
                success: false,
                action_required: "retry_slug_rename",
                message:
                  "Some fields were written but live slug rename failed. " +
                  "Retry update_fields with only field_path 'slug'.",
                wrote: results,
                slug_error: renamed.error,
              },
              [{
                tool: "update_fields",
                priority: "required",
                reason: "Retry slug rename only on the live locale.",
                args_hint: {
                  slug,
                  locale,
                  contentType: resolved.contentType,
                  confirm_live_edit: true,
                  updates: [{ field_path: "slug", value: slugRenameValue }],
                },
              }],
            );
          }
          return renamed.error;
        }
        renameResult = renamed.data;
        results.push(`slug rename → ${String(renamed.data.newSlug || slugRenameValue)}`);
        pushSlugLocaleMismatchWarning(
          warnings,
          String(renamed.data.newSlug || slugRenameValue),
          locale,
        );
        warnings.push(
          ...adsOnUrlWarnings(renamed.data.ads_on_old_url as AdsOnUrlPayload | undefined, "rename", {
            url: typeof renamed.data.oldUrl === "string" ? renamed.data.oldUrl : null,
            redirected: renamed.data.redirectCreated === true,
          }),
        );
      }

      if (results.length === 0) {
        return fail(
          "No operations applied: nothing was written (no locale, _common.yml, funnel, or slug-rename ops left after routing). " +
            "Check field_path.",
          { code: "no_operations_applied" },
        );
      }

      const side_effects: McpSideEffect[] = [...(bindingPropagateSideEffects(boundUpdates) || [])];
      const next_actions: NextAction[] = [...formLocationNextActions];
      warnings.push(UPDATED_AT_STAMP_WARNING);
      if (localeEntries.length > 0) {
        side_effects.push({
          kind: "locale_yaml",
          summary: `Wrote ${pathInfo.relativeHint}; whitelist content changes stamp updated_at on that layer.`,
        });
      }
      const seoWrote = updates.some((u) => isSeoPath(u.field_path));
      if (seoWrote) {
        side_effects.push({
          kind: "locale_yaml",
          summary: `Wrote seo.* on ${pathInfo.relativeHint} (locale only; not _common.yml).`,
        });
        if (!variant) {
          side_effects.push({
            kind: "seo_index",
            summary: `Patched ${contentFolder}/${SEO_INDEX_FILENAME} after disk write (same author as YAML).`,
          });
        }
        warnings.push({
          code: "seo_non_effects",
          message:
            "Does not change meta.redirects, in-body links, sitemap priority, GCS sync/, or auto-commit internals. Duplicate is_pillar flags are not stripped.",
        });
        const researchTouched = updates.some((u) => {
          const p = u.field_path;
          return (
            p === "seo.main_keyword" ||
            p === "seo.kw_monthly_volume" ||
            p === "seo.kw_difficulty"
          );
        });
        if (researchTouched) {
          const hasVol = updates.some((u) => u.field_path === "seo.kw_monthly_volume");
          const hasDiff = updates.some((u) => u.field_path === "seo.kw_difficulty");
          if (!hasVol || !hasDiff) {
            warnings.push({
              code: "seo_research_partial_clear",
              message:
                "Research write omitted kw_monthly_volume and/or kw_difficulty — omitted metrics were set to null. Pass both integers (or explicit null) with main_keyword when you intend to keep estimates. These are planning estimates, not GSC traffic.",
            });
          } else {
            warnings.push({
              code: "seo_research_not_gsc",
              message:
                "seo.kw_monthly_volume / seo.kw_difficulty are research metrics for main_keyword (not live GSC). " +
                "When OpenRush is on, prefer get_or_refresh_seo_research action keyword_metrics (cache) over YAML.",
            });
          }
        }
        warnings.push({
          code: "seo_diagnostics_cache_may_lag",
          message:
            "seo-index / list_seo_cluster_* inventory updates immediately. validation_issues / diagnostics cache may lag until a metrics-capable agent runs run_entry_diagnostics with confirm:true.",
        });
        if (variant) {
          warnings.push({
            code: "draft_seo_not_indexed_until_publish",
            message:
              "Draft SEO is on disk only until publish_draft; seo-index.json updates on first go-live (not on A/B promote over live).",
          });
        }
        next_actions.push({
          tool: "get_entry_seo",
          priority: "recommended",
          reason: "Confirm locale seo: plus the live index row.",
          args_hint: { slug, locale, contentType: resolved.contentType, ...(variant ? { variant } : {}) },
        });
        next_actions.push({
          tool: "list_seo_cluster_entries",
          priority: "optional",
          reason: "Re-check cluster bucket membership after this write",
          args_hint: { bucket: "clustered", q: slug, ...(site ? { site } : {}) },
        });
        next_actions.push({
          tool: "run_entry_diagnostics",
          priority: "optional",
          reason: "Refresh SEO diagnostics (categories seo) when you can confirm a job",
          args_hint: {
            slugs: [slug],
            categories: ["seo"],
            freshness: "hard",
            confirm: true,
            ...(site ? { site } : {}),
          },
        });
      }
      if (slugRenameValue !== undefined) {
        warnings.push({
          code: "slug_rename_non_effects",
          message:
            "Slug rename updates locale URL routing only. It does not rename the entry folder. Body/HTML links are not rewritten.",
        });
        if (!create_redirect) {
          warnings.push({
            code: "slug_rename_redirect_hint",
            message:
              "Pass create_redirect: true (or use update_redirect) if the previous URL should 301 to the new URL.",
          });
        }
        side_effects.push({
          kind: "locale_yaml",
          summary: `Renamed live slug in ${pathInfo.relativeHint}.`,
        });
        if (renameResult?.clusterRewireQueued) {
          side_effects.push({
            kind: "pipeline_event",
            summary:
              "Queued cluster_hub_path_rewrite — spokes whose seo.pillar_path still equals the old URL will be updated asynchronously.",
          });
          next_actions.push({
            tool: "list_seo_cluster_entries",
            priority: "optional",
            reason: "After a short wait, confirm spokes rejoined the hub under the new URL.",
            args_hint: { bucket: "clustered", q: slug, ...(site ? { site } : {}) },
          });
        } else {
          warnings.push({
            code: "slug_rename_no_cluster_rewire",
            message:
              "No cluster path rewrite was queued (no seo-index entries still pointed at the old URL).",
          });
        }
      }

      if (renameResult && renameResult.routed === false) {
        return actionRequired(
          {
            success: false,
            action_required: "refresh_content_index",
            message:
              "Slug was written but the new URL is not routable yet. Refresh the content index and verify routing.",
            ...(renameResult.oldUrl ? { old_url: renameResult.oldUrl } : {}),
            ...(renameResult.newUrl ? { new_url: renameResult.newUrl } : {}),
            locale,
            routed: false,
          },
          [{
            tool: "refresh_content_index",
            priority: "required",
            reason: "Rebuild URL routing after slug rename.",
            args_hint: { contentType: resolved.contentType, ...(site ? { site } : {}) },
          }],
        );
      }

      if (agenticGate.shouldRefreshClaim) {
        await refreshAgenticClaimAfterLiveWrite({
          mcpToken,
          contentType: resolved.contentType,
          slug,
          locale,
          domain,
        });
      }

      return ok(
        {
          message: `Applied ${inputUpdates.length} update(s) to ${resolved.contentType}/${slug}: ${results.join("; ")}`,
          ...(renameResult?.oldUrl ? { old_url: renameResult.oldUrl } : {}),
          ...(renameResult?.newUrl ? { new_url: renameResult.newUrl } : {}),
          ...(renameResult?.locale ? { locale: renameResult.locale } : {}),
          ...(renameResult?.routed !== undefined ? { routed: renameResult.routed } : {}),
          ...(Array.isArray(boundUpdates) && boundUpdates.length > 0 ? { bound_updates: boundUpdates } : {}),
          ...wrotePayload({
            layer: pathInfo.layer,
            contentType: resolved.contentType,
            path: pathInfo.relativeHint,
            locale,
            slug,
          }),
        },
        { warnings, next_actions, side_effects: side_effects.length ? side_effects : undefined },
      );
    }
  );

  // update_entry_attributes — multi-entry safe attrs (meta.* + funnel.*) bulk
  mcp.tool(
    "update_entry_attributes",
    "Apply the SAME safe entry-attribute updates to many slugs (token saver). " +
    "Allowlist: meta.* and funnel.stage|funnel.products (optional reset:true on funnel paths). " +
    "Rejects sections/body — use update_fields for one page when editing template/layout. " +
    "BREAKING: replaces update_meta_fields (removed; reconnect MCP).\n\n" +
    "Funnel requires content_edit_structure; meta requires seo_edit; mix needs both. " +
    "Path-touched funnel merge; if funnel fails gates for a slug, that slug gets neither meta nor funnel. " +
    "Other slugs continue (207 partial). locale/variant ignored for funnel (warning).\n\n" +
    "Server coalesces flush once after the batch; skips entry-preview capture. " +
    "Max 50 unique slugs. contentType required.\n\n" +
    MULTI_SITE_TOOL_BLURB + "\n\n" +
    "IMPORTANT — versioning: pass confirm_live_edit: true when any slug has versioning.yml and you intend live edits.",
    {
      slugs: z.array(z.string()).min(1).max(50).describe("Entry slugs to update (unique, max 50)"),
      locale: z.string().default("en").describe("Shared locale for meta paths (ignored for funnel)"),
      updates: z.array(z.object({
        field_path: z.string().describe("meta.* or funnel.stage|funnel.products"),
        value: z.unknown().optional().describe("New value (required unless reset:true on funnel)"),
        reset: z.boolean().optional().describe("Clear funnel path only (not supported for meta in bulk)"),
        meta_target: z.enum(["locale", "common"]).optional().describe("Deprecated and ignored: routing is the fixed fieldScope rule"),
      })).min(1).describe("Attribute updates applied identically to every slug"),
      contentType: z.string().describe("Content type for all slugs (required; cross-type batches are rejected)"),
      variant: z.string().optional().describe("Optional variant for locale-routed meta (ignored for funnel/common)"),
      confirm_live_edit: z.boolean().optional().describe("Confirm live overwrite for versioned slugs"),
      site: z.string().optional().describe(SITE_PARAM_DESC),
    },
    async ({ slugs, locale, updates, contentType, variant, confirm_live_edit, site }) => {
      const siteResult = resolveSiteContext(site);
      if (!siteResult.ok) return siteFailResult(siteResult.error);
      const { domain } = siteResult;
      try {
        assertSafeLocale(locale);
        assertSafeSegment(contentType, "contentType");
        if (variant) assertSafeSegment(variant, "variant");
        for (const s of slugs) assertSafeSegment(s, "slug");
      } catch (e) {
        return fail((e as Error).message);
      }

      const seen = new Set<string>();
      for (const s of slugs) {
        if (seen.has(s)) return fail(`Duplicate slug in slugs[]: ${s}`);
        seen.add(s);
      }

      const hasFunnel = updates.some((u) => isFunnelFieldPath(u.field_path));
      const hasMeta = updates.some((u) => {
        const p = u.field_path.startsWith("meta.") ? u.field_path : u.field_path;
        return p.startsWith("meta.") || (!isFunnelFieldPath(p) && !p.startsWith("sections."));
      });
      if (updates.some(touchesMetaRedirects)) {
        return fail(
          "meta.redirects (old addresses) cannot be bulk-written. Use update_redirect, one address per call.",
          {
            code: "meta_redirects_use_update_redirect",
            field_paths: updates.filter(touchesMetaRedirects).map((u) => u.field_path),
            next_actions: [
              {
                tool: "update_redirect",
                priority: "required",
                reason: "Live: edit_redirects. Draft: pass variant + content_type + slug + locale (seo_edit).",
                args_hint: { action: "add", ...(site ? { site } : {}) },
              },
            ],
          },
        );
      }
      for (const u of updates) {
        const p = u.field_path;
        if (p.startsWith("sections.") || (!p.startsWith("meta.") && !isFunnelFieldPath(p) && !ALL_KNOWN_META_FIELDS.has(p))) {
          return fail(
            `Disallowed bulk path '${p}'. Only meta.* and funnel.stage|funnel.products. Use update_fields for body/sections.`,
          );
        }
        if (isFunnelFieldPath(p)) {
          if (u.reset !== true && u.value === undefined) {
            return fail(`value is required for '${p}' unless reset:true`);
          }
        } else if (u.reset === true) {
          return fail(`reset:true is not supported for meta.* in bulk ('${p}')`);
        } else if (u.value === undefined) {
          return fail(`value is required for '${p}'`);
        }
      }

      if (mcpToken) {
        if (hasMeta && !(await checkCap(mcpToken, "seo_edit", contentType))) {
          return denyResponse("seo_edit", contentType);
        }
        if (hasFunnel && !(await checkCap(mcpToken, "content_edit_structure", contentType))) {
          return denyResponse("content_edit_structure", contentType);
        }
      }

      let refreshAnyClaim = false;
      for (const s of slugs) {
        const agenticGate = await runAgenticWriteGate({
          mcpToken,
          contentType,
          slug: s,
          locale,
          variant,
          domain,
          site,
        });
        if ("deny" in agenticGate) return agenticGate.deny;
        if (agenticGate.shouldRefreshClaim) refreshAnyClaim = true;
      }

      try {
        const url = `http://127.0.0.1:${MAIN_SERVER_PORT}/api/content/bulk-update-entry-attributes`;
        const res = await fetch(url, {
          method: "POST",
          headers: internalHeaders(mcpToken, { site: domain }),
          body: JSON.stringify({
            slugs,
            locale,
            updates: updates.map((u) => ({
              field_path:
                isFunnelFieldPath(u.field_path) || u.field_path.startsWith("meta.")
                  ? u.field_path
                  : `meta.${u.field_path}`,
              ...(u.reset === true ? { reset: true } : { value: u.value }),
              ...(u.meta_target ? { meta_target: u.meta_target } : {}),
            })),
            contentType,
            ...(variant ? { variant } : {}),
            ...(confirm_live_edit ? { confirm_live_edit: true } : {}),
          }),
        });
        const data = await res.json() as Record<string, unknown>;
        if (!res.ok && res.status !== 207) {
          return fail((data.error as string) || `Server error: ${res.status}`);
        }

        const results = (data.results as Array<Record<string, unknown>>) || [];
        if (refreshAnyClaim) {
          for (const r of results) {
            if (r.ok && typeof r.slug === "string") {
              await refreshAgenticClaimAfterLiveWrite({
                mcpToken,
                contentType,
                slug: r.slug,
                locale,
                domain,
              });
            }
          }
        }
        const warnings: McpWarning[] = [
          {
            code: "bulk_entry_attr_coalesced_flush",
            message:
              data.flushed
                ? "Cache, sitemap, CI refresh, and redirect cache were flushed once after the batch (not per slug)."
                : "No successful writes — post-write flush was skipped.",
          },
          {
            code: "bulk_entry_attr_no_preview_capture",
            message: "Entry preview capture was skipped for this attribute bulk update.",
          },
          UPDATED_AT_STAMP_WARNING,
        ];
        for (const w of (data.warnings as string[]) || []) {
          if (w.includes("common_meta_ignores_variant")) {
            warnings.push({ code: "common_meta_ignores_variant", message: w });
          }
          if (w.includes("funnel_locale_agnostic")) {
            warnings.push({ code: "funnel_locale_agnostic", message: w });
          }
          if (w.includes("tracking_values_too_long")) {
            warnings.push({ code: "tracking_values_too_long", message: w });
          }
        }

        const next_actions: NextAction[] = [];
        for (const r of results) {
          if (r.ok) continue;
          if (r.action_required === "fix_live_required_fields" || r.code === "live_required_fields") {
            next_actions.push({
              tool: "update_fields",
              priority: "required",
              reason: `Slug '${r.slug}' hit live-required/circular trap — set meta + body fields together.`,
              args_hint: {
                slug: r.slug,
                locale,
                contentType: r.contentType,
                confirm_live_edit: true,
                updates: ((r.missing_fields as string[]) || ["meta.description", "description"]).map(
                  (field_path) => ({ field_path, value: `<non-empty value for ${field_path}>` }),
                ),
              },
            });
          } else if (r.action_required === "confirm_live_edit" || r.code === "confirm_live_edit") {
            next_actions.push({
              tool: "update_entry_attributes",
              priority: "required",
              reason: `Re-call with confirm_live_edit: true for versioned slug '${r.slug}' (or pass variant).`,
              args_hint: { slugs: [r.slug], locale, updates, confirm_live_edit: true, contentType },
            });
          } else if (
            typeof r.code === "string" &&
            (r.code.startsWith("missing_") || r.code === "unknown_persona" || r.code === "invalid_stage")
          ) {
            next_actions.push({
              tool: "get_product_funnel",
              priority: "recommended",
              reason: `Inspect funnel failure on '${r.slug}'`,
              args_hint: { slug: r.slug, site },
            });
          }
        }

        const okCount = results.filter((r) => r.ok).length;
        if (okCount === results.length) {
          return ok(
            {
              message: `Updated attributes on ${okCount} slug(s)`,
              results,
              flushed: data.flushed,
              funnel_touched: data.funnel_touched,
              side_effects_detail: data.side_effects,
            },
            { warnings, next_actions: [] },
          );
        }
        return actionRequired(
          {
            success: false,
            action_required: "review_bulk_entry_attr_results",
            message: `Bulk entry-attributes partial success: ${okCount}/${results.length} slug(s) updated`,
            results,
            flushed: data.flushed,
            funnel_touched: data.funnel_touched,
            side_effects_detail: data.side_effects,
            warnings,
          },
          next_actions,
        );
      } catch (e) {
        return fail(`Failed to call bulk-update-entry-attributes API: ${(e as Error).message}`);
      }
    }
  );

  // update_entry_field — DB override OR CT mapped fields (one level per call)
  mcp.tool(
    "update_entry_field",
    "Set or reset one mapping field at exactly one level. " +
    "Set-mode: pass value. Reset-mode: reset:true (no value) clears the override via field-reset (inherit lower layer). " +
    "Precedence: ct_override > db_override > original (DB types). " +
    "level=content_type → PUT .../field-overrides (URL name is historical): " +
    "static types write a top-level root key on the layer YAML file; DB-backed types write the field_overrides bag. " +
    "Optional variant targets {variant}.{locale}.yml (must exist; missing file fails — no live fallback). " +
    "All-draft entries without variant auto-resolve to draft.{locale}.yml when no live file exists. " +
    "level=database → db/{dbSlug}/overrides.json (listings + pages; all locales). " +
    "Never both levels in one call. Inspect with get_entry_fields first. Not for SEO meta.* / seo.* (use update_fields).",
    {
      slug: z.string().describe("Entry slug"),
      contentType: z.string().optional().describe("Content type hint. Omit to auto-detect."),
      field: z.string().describe("Mapping field name, e.g. 'title' or 'author_name'"),
      value: z.unknown().optional().describe("New value (required unless reset:true)"),
      reset: z.boolean().optional().describe(
        "When true, clear this field (inherit lower layer). Do not send value.",
      ),
      level: z.enum(["database", "content_type"]).describe(
        "database = overrides.json. content_type = mapped field on locale/variant YAML (static: root key; DB: field_overrides bag)."
      ),
      locale: z.string().default("en").describe("Locale for content_type level (ignored for database level)"),
      variant: z
        .string()
        .optional()
        .describe(
          "Optional variant slug (e.g. draft, lumi-version). Writes {variant}.{locale}.yml when set; file must exist.",
        ),
      site: z.string().optional().describe(SITE_PARAM_DESC),
    },
    async ({ slug, contentType, field, value, reset, level, locale, variant, site }) => {
      const siteResult = resolveSiteContext(site);
      if (!siteResult.ok) return siteFailResult(siteResult.error);
      const { domain } = siteResult;
      try {
        assertSafeSegment(slug, "slug");
        assertSafeLocale(locale);
        if (contentType) assertSafeSegment(contentType, "contentType");
        assertSafeSegment(field, "field");
        if (variant) assertSafeSegment(variant, "variant");
      } catch (e) {
        return fail((e as Error).message);
      }

      const resolved = resolveContentType(slug, contentType, siteResult.contentPath, { allowSharedLayout: true });
      if (!resolved) {
        return fail(`Page not found for slug '${slug}'${contentType ? ` (contentType: ${contentType})` : ""}`);
      }
      if (field === PURCHASABLE_FIELD) {
        return fail(
          "purchasable is a computed system field (from _product.yml). Do not write it. Edit the sidecar via staff Store / create_or_update_product (audience) or list_products.",
        );
      }
      if (isKnownSeoFieldPath(field) || field === `${SEO_YAML_KEY}.pillar`) {
        return fail(
          `SEO field '${field}' is not supported by update_entry_field. Use update_fields with value or reset:true.`,
        );
      }
      if (reset === true) {
        if (value !== undefined) {
          return fail("reset:true must not include value");
        }
      } else if (value === undefined) {
        return fail("value is required unless reset:true");
      }
      if (mcpToken && !(await checkCap(mcpToken, "content_edit_text", resolved.contentType))) {
        return denyWriteSuggestPropose("content_edit_text", resolved.contentType);
      }

      const agenticGate = await runAgenticWriteGate({
        mcpToken,
        contentType: resolved.contentType,
        slug,
        locale,
        variant,
        domain,
        site,
      });
      if ("deny" in agenticGate) return agenticGate.deny;
      if (agenticGate.shouldRefreshClaim) {
        await refreshAgenticClaimAfterLiveWrite({
          mcpToken,
          contentType: resolved.contentType,
          slug,
          locale,
          domain,
        });
      }

      const ct = resolved.contentType;
      const ctDir = getDirectory(ct, resolved.config);
      const dbSlug = resolved.config.database?.slug as string | undefined;
      const defaultStorage = mappedFieldsStorageFor(ct, siteResult.contentPath);
      const getHint = {
        tool: "get_entry_fields",
        reason: "Re-check provenance after write",
        args_hint: {
          slug,
          contentType: ct,
          locale,
          fields: [field],
          ...(variant ? { variant } : {}),
        },
        priority: "recommended" as const,
      };

      try {
        if (reset === true) {
          const layerFile = variant ? `${variant}.${locale}.yml` : `${locale}.yml`;
          const dbPath = `db/${dbSlug || "<database>"}/overrides.json`;
          const ctPath = `${ctDir}/${slug}/${layerFile}`;
          const url = `http://127.0.0.1:${MAIN_SERVER_PORT}/api/content-types/${encodeURIComponent(ct)}/field-reset/${encodeURIComponent(slug)}`;
          const res = await fetch(url, {
            method: "POST",
            headers: internalHeaders(mcpToken, { site: domain }),
            body: JSON.stringify({ field, locale, variant: variant || undefined }),
          });
          const data = await res.json() as {
            error?: string;
            storage?: string;
            path?: string;
            noop?: boolean;
            message?: string;
          };
          if (!res.ok) return fail(data.error || `Server error: ${res.status}`);
          const writtenPath = data.path || ctPath;
          const storage = data.storage || defaultStorage;
          const resetNextActions = [{ ...getHint, reason: "Confirm provenance is original after reset" }];
          const payload = {
            message: data.noop
              ? `No-op reset for ${ct}/${slug}.${field} (key not on this layer)`
              : `Reset ${ct}/${slug}.${field} on ${writtenPath}`,
            storage,
            path: writtenPath,
            noop: !!data.noop,
          };
          if (storage === "root_key") {
            return ok(payload, {
              warnings: [
                {
                  code: data.noop ? "static_reset_noop" : "static_reset_layer_only",
                  message: data.noop
                    ? `Key absent on ${writtenPath}; reset does not rewrite _common.yml.`
                    : `Deleted root key on ${writtenPath} only. Does not touch _common.yml.`,
                },
              ],
              side_effects: data.noop
                ? [{ kind: "other", summary: `storage=${storage}; noop` }]
                : [
                    { kind: "wrote_file", summary: `${writtenPath}#${field}` },
                    { kind: "other", summary: `storage=${storage}` },
                  ],
              next_actions: resetNextActions,
            });
          }
          return ok(payload, {
            warnings: [
              {
                code: "reset_clears_both_layers",
                message: `Cleared DB override (${dbPath}) and CT field_overrides on ${writtenPath} for this field. Baseline restored.`,
              },
            ],
            side_effects: [
              { kind: "wrote_file", summary: dbPath },
              { kind: "wrote_file", summary: `${writtenPath}#field_overrides` },
              { kind: "cache", summary: "Database item cache / listings may refresh for this slug" },
              { kind: "other", summary: `storage=${storage}` },
            ],
            next_actions: resetNextActions,
          });
        }

        if (level === "database") {
          const relPath = `db/${dbSlug || "<database>"}/overrides.json`;
          const url = `http://127.0.0.1:${MAIN_SERVER_PORT}/api/content-types/${encodeURIComponent(ct)}/db-overrides/${encodeURIComponent(slug)}`;
          const res = await fetch(url, {
            method: "PUT",
            headers: internalHeaders(mcpToken, { site: domain }),
            body: JSON.stringify({ fields: { [field]: value } }),
          });
          const data = await res.json() as { error?: string };
          if (!res.ok) return fail(data.error || `Server error: ${res.status}`);
          return ok(
            {
              message: `Database override set for ${ct}/${slug}.${field} → ${relPath}`,
              storage: "db_override",
              path: relPath,
            },
            {
              warnings: [
                {
                  code: "db_override_affects_listings",
                  message: `Wrote ${relPath}. Affects listings, dropdowns, and pages; shared across locales. Does not write field_overrides YAML.`,
                },
                overrideMasksSourceWarning(field, relPath),
              ],
              side_effects: [
                { kind: "wrote_file", summary: relPath },
                { kind: "cache", summary: "Database item cache / listings may refresh for this slug" },
              ],
              next_actions: [getHint],
            },
          );
        }

        const layerFile = variant ? `${variant}.${locale}.yml` : `${locale}.yml`;
        const relPathFallback = `${ctDir}/${slug}/${layerFile}`;
        const url = `http://127.0.0.1:${MAIN_SERVER_PORT}/api/content-types/${encodeURIComponent(ct)}/field-overrides/${encodeURIComponent(slug)}`;
        const res = await fetch(url, {
          method: "PUT",
          headers: internalHeaders(mcpToken, { site: domain }),
          body: JSON.stringify({
            locale,
            variant: variant || undefined,
            fields: { [field]: value },
          }),
        });
        const data = await res.json() as {
          error?: string;
          storage?: "root_key" | "field_overrides";
          path?: string;
          isVariantLayer?: boolean;
          code?: string;
          deprecated?: unknown;
        };
        if (!res.ok) {
          if (data.code === DEPRECATED_FIELD_CODE && isDeprecatedFieldInfo(data.deprecated)) {
            return deprecatedFieldFail(data.error || `Field "${field}" is deprecated`, data.deprecated, {
              slug,
              contentType: ct,
              locale,
              variant,
            });
          }
          return fail(data.error || `Server error: ${res.status}`, {
            ...(data.code ? { code: data.code } : {}),
            warnings:
              data.code === "seo_keyword_taken" ||
              data.code === "seo_index_unavailable" ||
              data.code === "seo_refresh_tier_clear_forbidden" ||
              data.code === "seo_refresh_tier_invalid"
                ? [
                    {
                      code: data.code,
                      message:
                        data.code === "seo_keyword_taken"
                          ? "Live seo.main_keyword must be unique across the whole site (exact after trim). Current entry may keep its own keyword. Drafts/variants not checked. No YAML write."
                          : data.code === "seo_index_unavailable"
                            ? "seo-index.json missing/invalid — uniqueness cannot be verified. Rebuild cluster index, then retry. No YAML write."
                            : data.code === "seo_refresh_tier_clear_forbidden"
                              ? "seo.refresh_tier cannot be cleared — pick fast|medium|evergreen. Omit the field to leave unchanged."
                              : "seo.refresh_tier must be fast, medium, or evergreen.",
                    },
                  ]
                : [],
            side_effects: [],
            next_actions:
              data.code === "seo_keyword_taken" || data.code === "seo_index_unavailable"
                ? [
                    {
                      tool: "get_entry_seo",
                      priority: "recommended",
                      reason: "Confirm current main_keyword before retrying.",
                      args_hint: {
                        slug,
                        locale,
                        contentType: ct,
                        ...(variant ? { variant } : {}),
                      },
                    },
                  ]
                : data.code === "seo_refresh_tier_clear_forbidden" ||
                    data.code === "seo_refresh_tier_invalid"
                  ? [
                      {
                        tool: "get_entry_fields",
                        priority: "recommended",
                        reason: "Read seo.refresh_tier fill_intent to pick a tier.",
                        args_hint: {
                          slug,
                          locale,
                          contentType: ct,
                          fields: ["seo.refresh_tier"],
                          ...(variant ? { variant } : {}),
                        },
                      },
                      {
                        tool: "explain_site",
                        priority: "recommended",
                        reason: "Full refresh_tier decision tree.",
                        args_hint: { topic: "seo" },
                      },
                    ]
                  : [],
          });
        }
        const storage = data.storage || defaultStorage;
        const writtenPath = data.path || relPathFallback;
        const isPublishedAt = field === "published_at";
        return ok(
          {
            message: isPublishedAt
              ? `published_at set for ${ct}/${slug} on _common.yml (static) or DB override`
              : storage === "root_key"
                ? `Static root key set for ${ct}/${slug}.${field} → ${writtenPath}`
                : `Content-type field_overrides set for ${ct}/${slug}.${field} → ${writtenPath}`,
            storage,
            path: writtenPath,
          },
          {
            warnings: isPublishedAt
              ? [
                  {
                    code: "published_at_common",
                    message:
                      "Static published_at writes _common.yml (listings sort from there). Locale published_at cleared. Cannot clear to empty. Paths: server/published-at.ts, writeMappedFields.",
                  },
                ]
              : [
                  {
                    code: storage === "root_key" ? "static_root_key" : "ct_override_page_only",
                    message:
                      storage === "root_key"
                        ? `Wrote root key on ${writtenPath} (API still named field-overrides; no field_overrides bag on static).`
                        : `Wrote field_overrides on ${writtenPath}. Page/YAML only; does not change database listings.`,
                  },
                  {
                    code: "ct_override_locale_only",
                    message: data.isVariantLayer
                      ? `Variant layer only (${writtenPath}); published ${locale}.yml unchanged until promote.`
                      : `Locale ${locale} only; sibling locales unchanged. Live file only (not _common.yml) except published_at.`,
                  },
                  ...(storage === "field_overrides"
                    ? [overrideMasksSourceWarning(field, `field_overrides on ${writtenPath}`)]
                    : []),
                ],
            side_effects: [
              {
                kind: "wrote_file",
                summary: isPublishedAt
                  ? `${ctDir}/${slug}/_common.yml#published_at`
                  : `${writtenPath}#${storage === "root_key" ? field : `field_overrides.${field}`}`,
              },
              {
                kind: "other",
                summary: `storage=${storage}`,
              },
            ],
            next_actions: [getHint],
          },
        );
      } catch (e) {
        return fail((e as Error).message);
      }
    },
  );

  mcp.tool(
    "get_entry_fields",
    "Inspect mapping fields with effective value and provenance " +
    "(original | db_override | ct_override | entry_default). entry_default = the page's own YAML value (no override), not a type fallback. " +
    "YAML-backed rows add stored_in (locale_file | draft_file | page_common | type_template | not_set) + stored_in_path = the file the shown value comes from; " +
    "also_in[] = other files holding a shadowed copy (locale_file + page_common for a page-level field = legacy copy publish drops → display_values_change); " +
    "publishes_to: page_common = page-level field (funnel, authors, published_at, detached) staged in a draft → applies to all languages on publish. " +
    "Requires non-empty fields: string[] of field paths (e.g. title, seo.refresh_tier). " +
    "Omit fields or pass [] → action_required select_fields with available_fields names only (no values). " +
    "Unknown names reject the whole call (catalog + unknown_fields). " +
    "seo.include_in_clustering is MCP-only (never YAML); listed in the catalog; returned only when explicitly requested. " +
    "Large bodies (e.g. content) return full value when selected. " +
    "Optional variant reads {variant}.{locale}.yml. Use before update_fields / update_entry_field. Requires content_view.",
    {
      slug: z.string(),
      contentType: z.string().optional(),
      locale: z.string().default("en"),
      fields: z
        .array(z.string().min(1))
        .optional()
        .describe(
          "Required for values: non-empty list of field paths. Omit or [] to list available_fields names only.",
        ),
      variant: z
        .string()
        .optional()
        .describe("Optional variant slug to inspect that layer file instead of live {locale}.yml"),
      site: z.string().optional().describe(SITE_PARAM_DESC),
    },
    async ({ slug, contentType, locale, fields, variant, site }) => {
      const siteResult = resolveSiteContext(site);
      if (!siteResult.ok) return siteFailResult(siteResult.error);
      const { domain } = siteResult;
      try {
        if (variant) assertSafeSegment(variant, "variant");
      } catch (e) {
        return fail((e as Error).message);
      }
      const resolved = resolveContentType(slug, contentType, siteResult.contentPath, { allowSharedLayout: true });
      if (!resolved) {
        return fail(`Page not found for slug '${slug}'`);
      }
      const fieldsDenied = await denyUnlessContentView(mcpToken, resolved.contentType, grants);
      if (fieldsDenied) return fieldsDenied;

      const configs = loadContentTypes(siteResult.contentPath);
      const cfg = configs[resolved.contentType];
      if (!cfg) {
        return fail(`Content type '${resolved.contentType}' not found`);
      }
      const catalog = buildAvailableFieldsCatalog({
        contentType: resolved.contentType,
        config: cfg,
        contentRoot: siteResult.contentPath,
      });
      const exampleField =
        catalog.find((r) => r.field === "title")?.field ??
        catalog.find((r) => r.writable !== false)?.field ??
        catalog[0]?.field ??
        "title";
      const gateNext = [
        selectFieldsRetryAction({
          slug,
          contentType: resolved.contentType,
          locale,
          variant,
          site: site ?? domain,
          exampleField,
        }),
      ];

      if (needsSelectFieldsGate(fields)) {
        return actionRequired(
          selectFieldsGatePayload({
            contentType: resolved.contentType,
            slug,
            locale,
            variant,
            site: site ?? domain,
            catalog,
          }),
          gateNext,
        );
      }

      const requested = fields as string[];
      const unknown = findUnknownFields(requested, catalog);
      if (unknown.length) {
        return actionRequired(
          selectFieldsGatePayload({
            contentType: resolved.contentType,
            slug,
            locale,
            variant,
            site: site ?? domain,
            catalog,
            unknown_fields: unknown,
          }),
          gateNext,
        );
      }

      const requestedSet = new Set(requested);
      const q = new URLSearchParams({ locale });
      if (variant) q.set("variant", variant);
      try {
        const url = `http://127.0.0.1:${MAIN_SERVER_PORT}/api/content-types/${encodeURIComponent(resolved.contentType)}/field-provenance/${encodeURIComponent(slug)}?${q}`;
        const res = await fetch(url, { headers: internalHeaders(mcpToken, { site: domain }) });
        const data = await res.json();
        if (!res.ok) return fail((data as { error?: string }).error || `Server error: ${res.status}`);

        const payload = data as {
          fields?: Array<Record<string, unknown>>;
          [key: string]: unknown;
        };
        let fieldsOut = Array.isArray(payload.fields) ? [...payload.fields] : [];
        const typeMonitored = isSeoMonitoringEnabled(resolved.contentType, siteResult.contentPath);
        const ed = getEditorConfig(cfg);

        try {
          fieldsOut = fieldsOut.map((f) => {
            const name = fieldNameFromRow(f);
            if (!name || !requestedSet.has(name)) return f;
            if (name.startsWith("seo.")) {
              const def = getSeoFieldDef(name);
              return {
                ...f,
                ...(def?.fill_intent ? { fill_intent: def.fill_intent } : {}),
                system_hints: def?.system_hints ?? [
                  "Locale YAML seo: for writes (writeSeoFields). Never _common.yml.",
                ],
              };
            }
            if (name === PURCHASABLE_FIELD || f.source === "system") {
              return {
                ...f,
                writable: false,
                system_hints: [
                  "Computed from _product.yml (slug is in the product index).",
                  "Do not write via update_fields / update_entry_field. Edit _product.yml via staff Store or get_product / create_or_update_product.",
                  "Lead-form catalogs filter with source.query purchasable=true — not actively_selling.",
                ],
              };
            }
            const hint = ed?.[name];
            const system_hints = buildEditorSystemHints(name, hint as Parameters<typeof buildEditorSystemHints>[1]);
            const fill_intent =
              hint && typeof hint === "object" && "fill_intent" in hint
                ? (hint as { fill_intent?: unknown }).fill_intent ?? null
                : null;
            if (!system_hints && fill_intent == null) return f;
            return {
              ...f,
              ...(system_hints ? { system_hints } : {}),
              ...(fill_intent != null ? { fill_intent } : {}),
            };
          });

          // Virtual clustering row only when explicitly requested.
          if (requestedSet.has(SEO_INCLUDE_IN_CLUSTERING)) {
            const localeSeo = (() => {
              if (variant) {
                const v = loadVariantPage(
                  resolved.contentType,
                  slug,
                  locale,
                  variant,
                  siteResult.contentPath,
                );
                return v?.data?.seo;
              }
              const live = loadPage(resolved.contentType, slug, locale, siteResult.contentPath);
              return live?.data?.seo;
            })();
            const includeInClustering = deriveIncludeInClustering(localeSeo);
            fieldsOut = [
              {
                field: SEO_INCLUDE_IN_CLUSTERING,
                effective: includeInClustering,
                writable: typeMonitored,
                source: "system",
                system_hints: [
                  "MCP-only virtual boolean (mirrors staff Include in SEO clustering). Never written to YAML.",
                  typeMonitored
                    ? "Writable via update_fields. false → pillar_path:null + is_pillar:false. true requires pillar_path or is_pillar after merge."
                    : "Not writable: content type seo_monitoring.enabled is off. Raw seo.* fields still allowed.",
                  "Does not change content-types.yml seo_monitoring; does not create a YAML key.",
                ],
              },
              ...fieldsOut.filter((f) => fieldNameFromRow(f) !== SEO_INCLUDE_IN_CLUSTERING),
            ];
          }

          const filtered = filterFieldsByRequest(fieldsOut, requested);
          const relation_fields = Object.entries(ed || {})
            .filter(
              ([field, h]) =>
                requestedSet.has(field) && h && (h as { type?: string }).type === "relation",
            )
            .map(([field, hint]) => ({
              field,
              system_hints: buildEditorSystemHints(field, hint as Parameters<typeof buildEditorSystemHints>[1]) ?? [],
            }));
          const deprecatedRequested = Object.entries(
            listDeprecatedFields(ed as Record<string, { deprecated?: unknown }> | undefined),
          ).filter(([field]) => requestedSet.has(field));
          const deprecatedWarnings: McpWarning[] = deprecatedRequested.map(([field, cfg]) => ({
            code: "deprecated_field",
            message:
              deprecatedSystemHint(field, cfg) +
              " Row deprecated_locked=true means this entry has no stored value and writes are rejected; clearing is allowed.",
          }));
          return ok(
            {
              message: `Fields for ${resolved.contentType}/${slug} (${locale}${variant ? `, variant=${variant}` : ""})`,
              ...payload,
              fields: filtered,
              relation_fields,
              ...resolvedUpdatedAtFields(
                resolved.contentType,
                slug,
                locale,
                siteResult.contentPath,
              ),
            },
            { warnings: deprecatedWarnings, next_actions: [] },
          );
        } catch {
          const filtered = filterFieldsByRequest(
            Array.isArray(payload.fields) ? payload.fields : [],
            requested,
          );
          return ok(
            {
              message: `Fields for ${resolved.contentType}/${slug} (${locale}${variant ? `, variant=${variant}` : ""})`,
              ...payload,
              fields: filtered,
              ...resolvedUpdatedAtFields(
                resolved.contentType,
                slug,
                locale,
                siteResult.contentPath,
              ),
            },
            { warnings: [], next_actions: [] },
          );
        }
      } catch (e) {
        return fail((e as Error).message);
      }
    },
  );

  // list_variants
  mcp.tool(
    "list_variants",
    "List extra versions (drafts/A-B variants) for a page: slug, traffic allocation, locale. " +
    "Live-only pages have no versioning.yml: hasVersioning is false, variants is [], live_locales lists published locales — that is not unpublished. " +
    "versioning.yml is created by create_variant, not by hand; extra versions start at 0% traffic. " +
    "unregistered_variants lists variant files versioning.yml is missing (no traffic until staff register them). " +
    "started_at gives each locale's test run date. " +
    "test_goal (per locale with a running test): leads | enrollment_clicks | both | micro_actions — what decides the winner; enrollment clicks = add_to_cart / click_begin_checkout (intent, not purchases); micro_actions = curated micro-events (section clicks / file video), never summed into leads/enroll; staff-only to change. " +
    "Each variant row also has created_at, updated_at, age_state (new | active | stale | unknown; stale = created and last edited more than 30 days ago), " +
    "verdict (cannot_delete | check_first | probably_safe) with reasons[{code,message}], behind_live, changes_vs_live (null when no live file) and sibling_locales (same slug in other languages; delete is per locale). " +
    "cleanup {tier, flagged_at, deletes_at} is set when the daily abandoned-draft cleanup will delete the draft (warning draft_scheduled_for_cleanup); any content edit resets it. " +
    "Warnings cover page tests: ab_testing_not_setup, ab_check_failing, " +
    "variant_assignment_sticky (visitors keep their version; allocation is staff-only), split_mismatch (results unreliable). " +
    "Use before create_variant or editing an existing draft. Requires content_view.",
    {
      contentType: z.string().describe("Content type, e.g. 'program', 'page', 'landing'"),
      slug: z.string().describe("Page slug"),
      site: z.string().optional().describe(SITE_PARAM_DESC),
    },
    async ({ contentType, slug, site }) => {
      const viewDenied = await denyUnlessContentView(mcpToken, contentType, grants);
      if (viewDenied) return viewDenied;
      const siteResult = resolveSiteContext(site);
      if (!siteResult.ok) return siteFailResult(siteResult.error);
      const { domain, contentPath } = siteResult;
      try {
        assertSafeSegment(contentType, "contentType");
        assertSafeSegment(slug, "slug");
      } catch (e) {
        return fail((e as Error).message);
      }

      try {
        const versioningSlug = versioningApiSlug(contentType, slug, contentPath);
        const url = `http://127.0.0.1:${MAIN_SERVER_PORT}/api/versioning/${encodeURIComponent(contentType)}/${encodeURIComponent(versioningSlug)}?include=variant_info`;
        const res = await fetch(url, { headers: internalHeaders(mcpToken, { site: domain }) });
        const data = await res.json() as Record<string, unknown>;
        if (!res.ok) {
          return fail((data.error as string) || `Server error: ${res.status}`);
        }
        const variantInfo = (data.variantInfo as Record<string, Record<string, VariantInfoPayload>> | undefined) ?? {};
        const liveByLocale = (data.liveByLocale as Record<string, boolean> | undefined) ?? {};
        const live_locales = Object.entries(liveByLocale)
          .filter(([, isLive]) => isLive)
          .map(([loc]) => loc);
        const hasLiveDefault = data.hasLiveDefault === true;
        const unregistered_variants =
          (data.unregisteredVariants as Array<{ locale: string; slug: string; fileName: string }> | undefined) ?? [];
        const unregisteredWarnings = unregistered_variants.length
          ? [
              {
                code: "unregistered_variant_files",
                message:
                  `${unregistered_variants.length} variant file(s) exist but versioning.yml does not list them: ` +
                  unregistered_variants.map((v) => `${contentType}/${versioningSlug}/${v.fileName}`).join(", ") +
                  ". They get no traffic and cannot be promoted or allocated until listed. Staff fix: Versions panel → Add to versions (0%), " +
                  "or the register-unlisted-variants validation fixer. Live content does not change. Do not create a variant with the same slug (409).",
              },
            ]
          : [];
        if (!data.hasVersioningFile || !data.versioning) {
          const unpublished = !hasLiveDefault;
          return ok(
            {
              message: unpublished
                ? "No extra versions and no live locale (unpublished)."
                : "Live-only: no extra versions. Visitors see live_locales.",
              contentType,
              slug,
              versioningSlug,
              hasVersioning: false,
              hasLiveDefault,
              live_locales,
              variants: [],
              unregistered_variants,
            },
            {
              warnings: [...unregisteredWarnings, ...(unpublished
                ? [
                    {
                      code: "unpublished",
                      message: "No live locale and no versioning.yml. ContentIndex skips it (public 404 / no sitemap). create_variant seeds a draft; publish_draft to go live.",
                    },
                    {
                      code: "versioning_yml_on_create",
                      message: "versioning.yml is created by create_variant, not by hand.",
                    },
                  ]
                : [
                    {
                      code: "live_only",
                      message: "hasVersioning false means no extra versions, not unpublished. Live locales exist in live_locales.",
                    },
                    {
                      code: "versioning_yml_on_create",
                      message: "versioning.yml is created by create_variant, not by hand.",
                    },
                    {
                      code: "zero_traffic_on_create",
                      message: "Extra versions start at 0% traffic. Live YAML is unchanged until promote_variant.",
                    },
                  ])],
              next_actions: [],
            },
          );
        }
        const versioning = data.versioning as Record<
          string,
          { variants?: Array<{ slug: string; allocation: number }>; started_at?: string }
        >;
        const variants = Object.entries(versioning).flatMap(([locale, localeData]) =>
          (localeData.variants || []).map(v => ({
            locale,
            slug: v.slug,
            allocation: v.allocation,
            ...(variantRowFields(variantInfo[locale]?.[v.slug]) ?? {}),
          }))
        );
        const inUse = variants.filter((v) => "verdict" in v && v.verdict === "check_first");
        const behind = variants.filter((v) => "behind_live" in v && v.behind_live === true);
        const cleanupWarning = scheduledCleanupWarning(variants);
        const verdictWarnings: McpWarning[] = [
          ...(cleanupWarning ? [cleanupWarning] : []),
          ...(inUse.length
            ? [{
                code: "variants_in_use",
                message:
                  `${inUse.map((v) => `${v.slug}.${v.locale}`).join(", ")}: verdict check_first (see reasons). ` +
                  "delete_variant stops with confirm_variant_in_use for these; an open proposal (proposal_open) can't be overridden.",
              }]
            : []),
          ...(behind.length
            ? [{
                code: "variants_behind_live",
                message:
                  `${behind.map((v) => `${v.slug}.${v.locale}`).join(", ")}: live changed since the variant was made; promoting it would undo those live changes.`,
              }]
            : []),
        ];
        const started_at = Object.fromEntries(
          Object.entries(versioning)
            .filter(([, localeData]) => typeof localeData.started_at === "string")
            .map(([locale, localeData]) => [locale, localeData.started_at as string]),
        );
        const test_goal = data.test_goals as Record<string, string> | undefined;
        const abWarnings = abTestingWarnings({
          versioning,
          ab_testing: data.ab_testing as { set_up?: boolean; latest_check_ok?: boolean } | undefined,
          split_health: data.split_health as Parameters<typeof abTestingWarnings>[0]["split_health"],
        });
        return ok(
          {
            message: `Found ${variants.length} extra version(s).`,
            contentType,
            slug,
            hasVersioning: true,
            hasLiveDefault,
            live_locales,
            variants,
            ...(Object.keys(started_at).length ? { started_at } : {}),
            ...(test_goal && Object.keys(test_goal).length ? { test_goal } : {}),
            unregistered_variants,
          },
          { warnings: [...unregisteredWarnings, ...abWarnings, ...verdictWarnings], next_actions: [] },
        );
      } catch (e) {
        return fail(`Failed to list variants: ${(e as Error).message}`);
      }
    }
  );

  // create_variant
  mcp.tool(
    "create_variant",
    "Create a new draft/variant for a page by copying the live locale file (or an existing draft when unpublished) " +
    "to {variantSlug}.{locale}.yml and registering it in versioning.yml at 0% traffic allocation. " +
    "Works on unpublished draft entries (copies from an existing draft). " +
    "Returns the new variant slug. Edit with variant: <variantSlug>. " +
    "For unpublished entries use publish_draft to go live (all locales); for live pages use promote_variant (one locale). " +
    "Attached shared-layout entry slugs remap to the type template (unless detached or entry-level drafts exist); " +
    "that remap requires principal (human/orchestrator) approval then confirm_template_variant: true. " +
    "For per-entry title/content/field refreshes use propose_change or update_fields on the entry — not create_variant. " +
    "Prefer declarative variantSlug values describing what differs from live/promoted (not reserved names like template).",
    {
      contentType: z.string().describe("Content type, e.g. 'program', 'page', 'landing'"),
      slug: z.string().describe("Page slug (or template/single for the shared shell)"),
      variantSlug: z
        .string()
        .describe(
          "Slug for the new variant, e.g. 'ab-hero-short' or 'bls-may-2025'. Lowercase letters, numbers, and hyphens only. Prefer names that describe what differs from live.",
        ),
      locale: z.string().default("en").describe("Locale to copy, e.g. 'en' or 'es'"),
      sourceVariant: z.string().optional().describe("When page is unpublished, optional draft slug to copy from (defaults to 'draft' or first available)."),
      confirm_template_variant: z
        .boolean()
        .optional()
        .describe(
          "Required when an attached entry slug remaps to the shared template. Set true only after human/orchestrator approval for intentional shared-shell A/B. Do not self-confirm.",
        ),
      ...requiredAgentSessionIdField,
      site: z.string().optional().describe(SITE_PARAM_DESC),
    },
    async ({
      contentType,
      slug,
      variantSlug,
      locale,
      sourceVariant,
      confirm_template_variant,
      agent_session_id,
      site,
    }) => {
      const siteResult = resolveSiteContext(site);
      if (!siteResult.ok) return siteFailResult(siteResult.error);
      const { domain, contentPath } = siteResult;
      try {
        assertSafeSegment(contentType, "contentType");
        assertSafeSegment(slug, "slug");
        assertSafeSegment(variantSlug, "variantSlug");
        assertSafeLocale(locale);
        if (sourceVariant) assertSafeSegment(sourceVariant, "sourceVariant");
      } catch (e) {
        return fail((e as Error).message);
      }

      if (mcpToken) {
        if (!await checkCap(mcpToken, "content_create_variant", contentType)) {
          return denyResponse("content_create_variant", contentType);
        }
      }

      try {
        const versioningSlug = versioningApiSlug(contentType, slug, contentPath);
        const templateMode = isTemplateVersioningSlug(versioningSlug);
        const filePreview = templateMode
          ? variantTemplateBasename(variantSlug, locale)
          : `${variantSlug}.${locale}.yml`;

        if (
          needsTemplateVariantConfirm({
            requestedSlug: slug,
            versioningSlug,
            confirmed: confirm_template_variant === true,
          })
        ) {
          return actionRequired(
            {
              success: false,
              action_required: "confirm_template_variant",
              code: "confirm_template_variant",
              message:
                `Creating a variant for attached entry "${slug}" remaps to the shared ${contentType} shell — ` +
                `file ${filePreview}, not a draft under this article. That draft affects all attached entries. ` +
                `For title, content, or other per-entry field updates, use propose_change or update_fields on this entry instead. ` +
                `Only after human or orchestrator approval for intentional shared-shell A/B, re-call with confirm_template_variant: true ` +
                `(do not self-confirm). Prefer a declarative variantSlug describing what differs from live.`,
              details: {
                requested_slug: slug,
                versioning_slug: versioningSlug,
                variantSlug,
                locale,
                file_preview: filePreview,
              },
              warnings: [
                {
                  code: "shared_template_remap",
                  message:
                    "No per-entry draft file is created while attached. Entry field refreshes must not use create_variant.",
                },
              ],
            },
            [
              {
                tool: "propose_change",
                priority: "recommended",
                reason:
                  "Propose per-entry field updates (title, content, SEO, etc.) without shared-template pollution.",
                args_hint: { contentType, slug, locale },
              },
              {
                tool: "update_fields",
                priority: "optional",
                reason: "Direct entry overlay edit when MCP writes are enabled.",
                args_hint: {
                  contentType,
                  slug,
                  locale,
                  layout_target: "entry",
                },
              },
              {
                tool: "create_variant",
                priority: "optional",
                reason:
                  "Only after principal approval: create intentional shared-shell A/B with a declarative variantSlug.",
                args_hint: {
                  contentType,
                  slug,
                  locale,
                  variantSlug,
                  confirm_template_variant: true,
                  ...(sourceVariant ? { sourceVariant } : {}),
                  ...(site ? { site } : {}),
                },
              },
            ],
          );
        }

        const url = `http://127.0.0.1:${MAIN_SERVER_PORT}/api/versioning/${encodeURIComponent(contentType)}/${encodeURIComponent(versioningSlug)}`;
        const res = await fetch(url, {
          method: "POST",
          headers: internalHeaders(mcpToken, { agentSessionId: agent_session_id, site: domain }),
          body: JSON.stringify({ variantSlug, locale, ...(sourceVariant ? { sourceVariant } : {}) }),
        });
        const data = await res.json() as Record<string, unknown>;
        if (!res.ok) {
          const errMsg = (data.error as string) || `Server error: ${res.status}`;
          if (/already exists/i.test(errMsg)) {
            const shellSlug = templateMode ? TEMPLATE_VERSIONING_SLUG : slug;
            return actionRequired(
              {
                success: false,
                action_required: "variant_already_exists",
                code: "variant_already_exists",
                message:
                  `${errMsg}. Reuse that draft, pick a new declarative variantSlug, or delete the leftover ` +
                  `(delete_variant requires its own confirms). Do not auto-delete.`,
                details: {
                  requested_slug: slug,
                  versioning_slug: versioningSlug,
                  variantSlug,
                  locale,
                  file_preview: filePreview,
                  templateMode,
                },
                warnings: [],
              },
              [
                {
                  tool: "list_variants",
                  priority: "recommended",
                  reason: "Inspect the existing variant on this versioning target before editing.",
                  args_hint: { contentType, slug: shellSlug, ...(site ? { site } : {}) },
                },
                {
                  tool: "update_fields",
                  priority: "recommended",
                  reason: "Edit the existing draft; use shell identity when templateMode.",
                  args_hint: {
                    contentType,
                    slug: shellSlug,
                    locale,
                    variant: variantSlug,
                    ...(templateMode ? { layout_target: LAYOUT_TARGET_TYPE_TEMPLATE } : {}),
                  },
                },
                {
                  tool: "create_variant",
                  priority: "optional",
                  reason: "Create under a new declarative variantSlug if this name is taken.",
                  args_hint: {
                    contentType,
                    slug,
                    locale,
                    variantSlug: `${variantSlug}-v2`,
                    ...(needsTemplateVariantConfirm({
                      requestedSlug: slug,
                      versioningSlug,
                      confirmed: false,
                    })
                      ? { confirm_template_variant: true }
                      : {}),
                    ...(sourceVariant ? { sourceVariant } : {}),
                    ...(site ? { site } : {}),
                  },
                },
                {
                  tool: "delete_variant",
                  priority: "optional",
                  reason:
                    "Discard the leftover shared draft only with principal approval (confirm + confirm_template_delete when on template).",
                  args_hint: {
                    contentType,
                    slug: shellSlug,
                    locale,
                    variantSlug,
                    confirm: true,
                    ...(templateMode ? { confirm_template_delete: true } : {}),
                    ...(site ? { site } : {}),
                  },
                },
              ],
            );
          }
          return fail(errMsg);
        }

        const createdVariant = (data.variantSlug as string) ?? variantSlug;
        if (templateMode) {
          return ok(
            {
              variantSlug: createdVariant,
              locale: data.locale,
              filePath: data.filePath,
              versioningSlug,
              templateMode: true,
              requested_slug: slug,
              seededFromDraft: data.seededFromDraft === true,
            },
            {
              warnings: [
                ...VARIANT_WARNINGS,
                {
                  code: "shared_template_variant",
                  message:
                    `Draft lives on the shared shell (${filePreview}), not under entry "${slug}". ` +
                    `Do not propose_change / get_entry_content with the article slug + this variant — that yields entry_not_found. ` +
                    `Edit with slug template (or layout_target type_template) and variant set.`,
                },
              ],
              side_effects: [{
                kind: "variant_isolated",
                summary:
                  `Created shared-shell draft ${filePreview} (all attached entries); live template.*.yml unchanged. Not an entry draft for "${slug}".`,
                paths: typeof data.filePath === "string" ? [data.filePath] : undefined,
              }],
              next_actions: [{
                tool: "update_fields",
                priority: "recommended",
                reason:
                  "Edit the shared-shell draft with layout_target type_template and variant set; live shell unchanged until promote.",
                args_hint: {
                  contentType,
                  slug: TEMPLATE_VERSIONING_SLUG,
                  locale,
                  variant: createdVariant,
                  layout_target: LAYOUT_TARGET_TYPE_TEMPLATE,
                },
              }],
            },
          );
        }

        return ok(
          {
            variantSlug: createdVariant,
            locale: data.locale,
            filePath: data.filePath,
            versioningSlug,
            templateMode: false,
            seededFromDraft: data.seededFromDraft === true,
          },
          {
            warnings: [...VARIANT_WARNINGS],
            side_effects: [{
              kind: "variant_isolated",
              summary: data.seededFromDraft
                ? "Created additional draft from existing draft; still unpublished"
                : "Created draft only; live locale YAML unchanged",
            }],
            next_actions: [{
              tool: "update_fields",
              priority: "recommended",
              reason: "Edit the draft with variant set; live bindings/shared-layout will not run until publish/promote + live edits.",
              args_hint: {
                contentType,
                slug,
                locale,
                variant: createdVariant,
              },
            }],
          },
        );
      } catch (e) {
        return fail(`Failed to create variant: ${(e as Error).message}`);
      }
    }
  );

  // publish_draft — all-or-nothing publish for unpublished entries
  mcp.tool(
    "publish_draft",
    "Publish an unpublished draft entry: promotes the given variantSlug to live {locale}.yml for EVERY remaining draft locale that has that file (all-or-nothing). " +
    "After this, the page is public and enters the sitemap. Other drafts become normal variants at 0%. " +
    "Fails if the entry already has a live locale (use promote_variant instead) or if some draft locales lack the variantSlug. " +
    "Also fails when resolved meta.page_title / meta.description are empty, when editor.required fields " +
    "(e.g. blog title + description) are empty, or when a detached locale would go live empty (EMPTY_LOCALE: no sections and no content). " +
    "Confirm with the user before calling — this makes the page live. " +
    "Page-level fields in the draft (funnel, published_at, authors, detached) move to _common.yml (all languages); null on those fields deletes them. meta.robots/priority/change_frequency are per language. " +
    "Rejections: proposal_required (swarm roles), draft_in_proposal (draft under an open proposal — apply that proposal instead), translation_source_changed, " +
    "draft_base_stale / draft_base_unknown (retry with confirm_overwrite_newer_live only after the user agrees), " +
    "display_values_change (a live locale file still holds a legacy page-level copy that publish drops; details.fields before → after; confirm_display_change after the user agrees), " +
    "render_review_required (entry-owned page layout never reviewed or restructured since — run review_page_render on the draft first). " +
    "On success, next_actions requires run_entry_diagnostics (hard + one slug → job_id; poll get_diagnostics_job).",
    {
      contentType: z.string().describe("Content type, e.g. 'program', 'page', 'landing'"),
      slug: z.string().describe("Page slug"),
      variantSlug: z.string().default("draft").describe("Draft variant to publish, e.g. 'draft'"),
      confirm_overwrite_newer_live: z
        .boolean()
        .optional()
        .describe("After draft_base_stale / draft_base_unknown: publish the draft as-is, discarding live changes made after it was created (ask the user first)."),
      confirm_source_changed: z
        .boolean()
        .optional()
        .describe("Publish translations whose source locale changed after translating (ask the user first)."),
      confirm_display_change: z
        .boolean()
        .optional()
        .describe("After display_values_change: publish even though a language will show the _common.yml value instead of its legacy locale copy (ask the user first)."),
      report: z
        .string()
        .describe(AGENT_REPORT_MUTATE_DESC),
      agent_session_id: z
        .string()
        .describe("Required. From agent_session start."),
      site: z.string().optional().describe(SITE_PARAM_DESC),
    },
    async ({ contentType, slug, variantSlug, confirm_overwrite_newer_live, confirm_source_changed, confirm_display_change, report, agent_session_id, site }) => {
      const siteResult = resolveSiteContext(site);
      if (!siteResult.ok) return siteFailResult(siteResult.error);

      const trimmedReport = typeof report === "string" ? report.trim() : "";
      if (trimmedReport.length < 80) {
        return actionRequired(
          {
            success: false,
            action_required: "report_required",
            code: trimmedReport ? "report_too_short" : "report_required",
            message: "report required (min 80 characters).",
          },
          [],
        );
      }
      const { domain } = siteResult;
      try {
        assertSafeSegment(contentType, "contentType");
        assertSafeSegment(slug, "slug");
        assertSafeSegment(variantSlug, "variantSlug");
      } catch (e) {
        return fail((e as Error).message);
      }

      if (mcpToken) {
        if (!await checkCap(mcpToken, "content_promote_variant", contentType)) {
          return denyResponse("content_promote_variant", contentType);
        }
      }

      {
        const agenticGate = await runAgenticWriteGate({
          mcpToken,
          contentType,
          slug,
          locale: "en",
          intent: "publish",
          domain,
          site,
        });
        if ("deny" in agenticGate) return agenticGate.deny;
      }

      try {
        // Entry slug as-is (same as promote_variant) — do not remap attached entries to "single".
        const versioningSlug = slug;
        const url = `http://127.0.0.1:${MAIN_SERVER_PORT}/api/versioning/${encodeURIComponent(contentType)}/${encodeURIComponent(versioningSlug)}/publish`;
        const res = await fetch(url, {
          method: "POST",
          headers: internalHeaders(mcpToken, { agentSessionId: agent_session_id, site: domain }),
          body: JSON.stringify({
            variantSlug,
            report: trimmedReport,
            ...(confirm_overwrite_newer_live ? { confirm_overwrite_newer_live: true } : {}),
            ...(confirm_source_changed ? { confirm_source_changed: true } : {}),
            ...(confirm_display_change ? { confirm_display_change: true } : {}),
          }),
        });
        const data = await res.json() as Record<string, unknown>;
        if (!res.ok) {
          const errMsg = (data.error as string) || `Server error: ${res.status}`;
          const isEmpty = /EMPTY_LOCALE/i.test(errMsg);
          const serverCode = typeof data.code === "string" ? data.code : undefined;
          const details = (data.details as Record<string, unknown> | undefined) ?? undefined;
          if (serverCode === TEXT_LIMITS_EXCEEDED_CODE) {
            return textLimitsExceededResult(errMsg, data, {
              slug,
              contentType,
              locale: typeof data.locale === "string" ? data.locale : undefined,
              variant: variantSlug,
              publish: true,
            });
          }
          if (isBrokenInternalLinksError(serverCode)) {
            return brokenInternalLinksResult(errMsg, data, {
              slug,
              contentType,
              locale: typeof data.locale === "string" ? data.locale : undefined,
              variant: variantSlug,
              publish: true,
            });
          }
          if (serverCode === CONSENT_REQUIRED_CODE) {
            return consentRequiredResult(errMsg, data, {
              slug,
              contentType,
              locale: typeof data.locale === "string" ? data.locale : undefined,
              variant: variantSlug,
              retryTool: "publish_draft",
            });
          }
          if (serverCode === THEME_COLORS_CODE) {
            return themeColorsRequiredResult(errMsg, data, {
              slug,
              contentType,
              locale: typeof data.locale === "string" ? data.locale : undefined,
              variant: variantSlug,
              publish: true,
            });
          }
          if (serverCode === RENDER_REVIEW_REQUIRED_CODE) {
            return renderReviewRequiredResult(errMsg, data, {
              retryTool: "publish_draft",
              contentType,
              slug,
              locale: typeof data.locale === "string" ? data.locale : undefined,
              variantSlug,
              site,
            });
          }
          return fail(errMsg, {
            code: isEmpty ? "EMPTY_LOCALE" : serverCode,
            contentType,
            slug,
            variantSlug,
            ...(data.locale ? { locale: data.locale } : {}),
            ...(details ? { details } : {}),
            next_actions: isEmpty
              ? [{
                  tool: "get_entry_content",
                  reason: "Edit the draft until it has sections or content, then retry publish_draft",
                  args_hint: { slug, contentType, variant: variantSlug },
                  priority: "required",
                }]
              : promoteFailureNextActions({
                  code: serverCode,
                  details,
                  retryTool: "publish_draft",
                  contentType,
                  slug,
                  locale: typeof data.locale === "string" ? data.locale : undefined,
                  variantSlug,
                  site,
                }),
          });
        }
        const serverWarnings = Array.isArray(data.warnings)
          ? (data.warnings as Array<{ locale?: string; code: string; message: string }>)
              .filter((w) => w.code !== "fact_literal_prefer_variable")
              .map((w) => ({
                code: w.code,
                message: w.locale ? `[${w.locale}] ${w.message}` : w.message,
              }))
          : [];
        return ok(
          {
            published: true,
            variantSlug,
            locales: data.locales,
            contentType,
            slug,
          },
          {
            warnings: [
              ...serverWarnings,
              ...factLiteralWarnings(data.fact_literal_warnings),
{
                code: "page_now_live",
                message: "Page is live for the listed locales and will appear in the sitemap. Confirm with the user before publishing in the future.",
              },
              {
                code: "published_at_stamp",
                message:
                  "If published_at was missing/empty, server stamped ISO now on _common.yml once (ensurePublishedAtOnce). Non-empty dates are not overwritten. Not tied to YAML status.",
              },
            ],
            side_effects: [{
              kind: "publish_all_locales",
              summary: `Promoted ${variantSlug} to live locale files; remaining drafts are variants at 0%; may stamp published_at on _common.yml`,
            }],
            next_actions: [diagnosticsAfterGoLiveNextAction(slug, site)],
          },
        );
      } catch (e) {
        return fail(`Failed to publish draft: ${(e as Error).message}`);
      }
    }
  );

  // promote_variant
  mcp.tool(
    "promote_variant",
    "Promote a variant to become the live version for ONE locale: overwrites the default locale file with the variant's content, " +
    "removes the variant from versioning.yml (deletes versioning.yml when it empties), and deletes the variant file. " +
    "A draft seo: block replaces live seo:; drafts without seo: keep live seo:. " +
    "Page-level fields (funnel, published_at, authors, detached) move to _common.yml (all languages); null on those fields deletes them. meta.robots/priority/change_frequency are per language. " +
    "If live changed after the draft was created, non-overlapping edits are rebuilt on top of live (warning draft_rebuilt); overlaps fail with draft_base_stale (details.conflicting_fields) — " +
    "retry with confirm_overwrite_newer_live only after the user agrees to discard those live changes. draft_base_unknown = draft has no recorded base (same confirm). " +
    "Other rejections: proposal_required (swarm roles), draft_in_proposal (apply that proposal instead), translation_source_changed (confirm_source_changed), attached_draft_structure, " +
    "display_values_change (live locale file holds a legacy page-level copy that publish drops; details.fields before → after; confirm_display_change after the user agrees), " +
    "render_review_required (entry-owned layout changed vs live with no matching review_page_render), " +
    "robots_change_on_publish (effective meta.robots would change for this locale; details.live_robots vs draft_robots; ask the user, retry with robots_on_publish keep_live | use_draft). " +
    "dry_run: true runs every check and returns published_diff without writing. " +
    "For attached shared-layout entries, pass the entry slug (not \"single\") to promote entry drafts from translate_entry " +
    "({variantSlug}.{locale}.yml under the entry folder). Pass slug \"single\" only to promote a type-root template variant. " +
    "For unpublished draft entries (no live locales), use publish_draft instead (all-or-nothing across locales). " +
    "Fails when resolved meta.page_title / meta.description are empty, editor.required fields are empty, " +
    "or the promoted detached locale would be empty (EMPTY_LOCALE: no sections and no content). " +
    "This is a destructive operation — the previous live content will be replaced. Confirm with the user before calling. " +
    "On success, next_actions requires run_entry_diagnostics (hard + one slug → job_id; poll get_diagnostics_job).",
    {
      contentType: z.string().describe("Content type, e.g. 'program', 'page', 'landing'"),
      slug: z.string().describe("Page slug"),
      variantSlug: z.string().describe("Slug of the variant to promote, e.g. 'draft-v2'"),
      locale: z.string().default("en").describe("Locale of the variant to promote, e.g. 'en' or 'es'"),
      confirm_overwrite_newer_live: z
        .boolean()
        .optional()
        .describe("Publish even though live changed after the draft was created (discards those live edits). Ask the user first."),
      confirm_source_changed: z
        .boolean()
        .optional()
        .describe("Publish a translation whose source locale changed after translating. Ask the user first."),
      confirm_display_change: z
        .boolean()
        .optional()
        .describe("After display_values_change: publish even though this language will show the _common.yml value instead of its legacy locale copy. Ask the user first."),
      dry_run: z.boolean().optional().describe("Run every check and return published_diff without writing."),
      seo_standalone_reason: z
        .string()
        .optional()
        .describe(
          "New language on an SEO-monitored page whose draft sets seo.pillar_path: null: why it stays out of every cluster (min 40 chars). Idea-born pages also need a fast_decay_news/broken_url origin idea.",
        ),
      robots_on_publish: z
        .enum(["keep_live", "use_draft"])
        .optional()
        .describe(
          "After robots_change_on_publish: keep_live publishes the draft but keeps this language's live meta.robots; use_draft publishes the draft's. Ask the user first.",
        ),
      report: z
        .string()
        .describe(AGENT_REPORT_MUTATE_DESC),
      agent_session_id: z
        .string()
        .describe("Required. From agent_session start."),
      site: z.string().optional().describe(SITE_PARAM_DESC),
    },
    async ({
      contentType,
      slug,
      variantSlug,
      locale,
      confirm_overwrite_newer_live,
      confirm_source_changed,
      confirm_display_change,
      dry_run,
      seo_standalone_reason,
      robots_on_publish,
      report,
      agent_session_id,
      site,
    }) => {
      const siteResult = resolveSiteContext(site);
      if (!siteResult.ok) return siteFailResult(siteResult.error);

      const trimmedReport = typeof report === "string" ? report.trim() : "";
      if (trimmedReport.length < 80) {
        return actionRequired(
          {
            success: false,
            action_required: "report_required",
            code: trimmedReport ? "report_too_short" : "report_required",
            message: "report required (min 80 characters).",
          },
          [],
        );
      }
      const { contentPath, domain } = siteResult;
      try {
        assertSafeSegment(contentType, "contentType");
        assertSafeSegment(slug, "slug");
        assertSafeSegment(variantSlug, "variantSlug");
        assertSafeLocale(locale);
      } catch (e) {
        return fail((e as Error).message);
      }

      if (mcpToken) {
        if (!await checkCap(mcpToken, "content_promote_variant", contentType)) {
          return denyResponse("content_promote_variant", contentType);
        }
      }

      {
        const agenticGate = await runAgenticWriteGate({
          mcpToken,
          contentType,
          slug,
          locale,
          intent: "publish",
          domain,
          site,
        });
        if ("deny" in agenticGate) return agenticGate.deny;
      }

      const configs = loadContentTypes(contentPath);
      const config = configs[contentType];
      const sharedLayout = config ? isSharedLayoutConfig(config) : false;

      try {
        // Entry slug as-is: attached translate drafts live under the entry folder.
        // Use slug "single" only for type-root template variants.
        const versioningSlug = slug;
        const url = `http://127.0.0.1:${MAIN_SERVER_PORT}/api/versioning/${encodeURIComponent(contentType)}/${encodeURIComponent(versioningSlug)}/${encodeURIComponent(locale)}/promote/${encodeURIComponent(variantSlug)}`;
        const res = await fetch(url, {
          method: "POST",
          headers: internalHeaders(mcpToken, { agentSessionId: agent_session_id, site: domain }),
          body: JSON.stringify({
            report: trimmedReport,
            ...(confirm_overwrite_newer_live ? { confirm_overwrite_newer_live: true } : {}),
            ...(confirm_source_changed ? { confirm_source_changed: true } : {}),
            ...(confirm_display_change ? { confirm_display_change: true } : {}),
            ...(dry_run ? { dry_run: true } : {}),
            ...(seo_standalone_reason ? { seo_standalone_reason } : {}),
            ...(robots_on_publish ? { robots_on_publish } : {}),
          }),
        });
        const data = await res.json() as Record<string, unknown>;
        if (!res.ok) {
          const errMsg = (data.error as string) || `Server error: ${res.status}`;
          const isEmpty = /EMPTY_LOCALE/i.test(errMsg);
          const serverCode = typeof data.code === "string" ? data.code : undefined;
          const details = (data.details as Record<string, unknown> | undefined) ?? undefined;
          if (serverCode === "locale_seo_target_required") {
            return fail(errMsg, {
              code: serverCode,
              details: details ?? {},
              warnings: [
                {
                  code: "locale_seo_target_required",
                  message:
                    "Each language of an SEO-monitored page needs its own seo.main_keyword plus a live hub in the same language (seo.pillar_path) or seo.is_pillar: true, set on the draft. Standalone (pillar_path: null) needs seo_standalone_reason; idea-born pages only for news/broken-URL ideas.",
                },
              ],
              next_actions: [
                {
                  tool: "get_or_refresh_seo_research",
                  reason: `Pick the ${locale} keyword for this language.`,
                  priority: "recommended",
                },
                {
                  tool: "list_seo_clusters",
                  reason: `Find a live ${locale} hub.`,
                  priority: "recommended",
                },
                {
                  tool: "update_fields",
                  reason: "Set seo.main_keyword and seo.pillar_path (or seo.is_pillar) on the draft, then retry promote_variant.",
                  priority: "required",
                  args_hint: { slug, locale, contentType, variant: variantSlug },
                },
              ],
            });
          }
          if (serverCode === "locale_url_slug_required") {
            return actionRequired(
              {
                success: false,
                action_required: "set_locale_url_slug",
                code: serverCode,
                message: errMsg,
                details: { ...(details ?? {}), property_path: "slug" },
                warnings: [
                  {
                    code: "locale_url_slug_required",
                    message:
                      `New language of a live page: without its own slug: in ${locale}.yml the URL reuses the folder name "${slug}" (picked for another language). ` +
                      "The folder name stays the page ID; other languages' addresses do not change. Same word allowed only for a name that works in every language. Uniqueness is checked at publish.",
                  },
                ],
              },
              [
                {
                  tool: "update_fields",
                  reason: `Set this language's own address on the draft (field_path slug, a word in ${locale}), then retry promote_variant.`,
                  priority: "required",
                  args_hint: {
                    slug,
                    locale,
                    contentType,
                    variant: variantSlug,
                    updates: [{ field_path: "slug", value: `<address-in-${locale}>` }],
                  },
                },
              ],
            );
          }
          if (serverCode === "locale_url_slug_conflict") {
            return actionRequired(
              {
                success: false,
                action_required: "set_locale_url_slug",
                code: serverCode,
                message: errMsg,
                details: { ...(details ?? {}), property_path: "slug", file: `${locale}.yml` },
                warnings: [
                  {
                    code: "locale_url_slug_conflict",
                    message:
                      "One address for every language (e.g. /landing/:slug): each language needs a slug no other language of this page uses, or only one of them can ever be shown. " +
                      "Nothing was published; the live page and other languages are unchanged.",
                  },
                ],
              },
              [
                {
                  tool: "update_fields",
                  reason: `Give the ${locale} draft its own address (field_path slug, a word in ${locale} not used by another language), then retry promote_variant.`,
                  priority: "required",
                  args_hint: {
                    slug,
                    locale,
                    contentType,
                    variant: variantSlug,
                    updates: [{ field_path: "slug", value: `<address-in-${locale}>` }],
                  },
                },
              ],
            );
          }
          if (serverCode === TEXT_LIMITS_EXCEEDED_CODE) {
            return textLimitsExceededResult(errMsg, data, {
              slug,
              contentType,
              locale,
              variant: variantSlug,
              publish: true,
            });
          }
          if (isBrokenInternalLinksError(serverCode)) {
            return brokenInternalLinksResult(errMsg, data, {
              slug,
              contentType,
              locale,
              variant: variantSlug,
              publish: true,
            });
          }
          if (serverCode === CONSENT_REQUIRED_CODE) {
            return consentRequiredResult(errMsg, data, {
              slug,
              contentType,
              locale,
              variant: variantSlug,
              retryTool: "promote_variant",
            });
          }
          if (serverCode === THEME_COLORS_CODE) {
            return themeColorsRequiredResult(errMsg, data, {
              slug,
              contentType,
              locale,
              variant: variantSlug,
              publish: true,
            });
          }
          if (serverCode === RENDER_REVIEW_REQUIRED_CODE) {
            return renderReviewRequiredResult(errMsg, data, {
              retryTool: "promote_variant",
              contentType,
              slug,
              locale,
              variantSlug,
              site,
            });
          }
          if (serverCode === ROBOTS_CHANGE_ON_PUBLISH_CODE) {
            return robotsChangeOnPublishResult(errMsg, data, {
              retryTool: "promote_variant",
              contentType,
              slug,
              locale,
              variantSlug,
              site,
            });
          }
          return fail(errMsg, {
            code: isEmpty ? "EMPTY_LOCALE" : serverCode,
            contentType,
            slug,
            locale,
            variantSlug,
            ...(details ? { details } : {}),
            ...(data.traffic_siblings ? { traffic_siblings: data.traffic_siblings } : {}),
            next_actions: isEmpty
              ? [{
                  tool: "get_entry_content",
                  reason: "Edit the draft until it has sections or content, then retry promote_variant",
                  args_hint: { slug, contentType, locale, variant: variantSlug },
                  priority: "required",
                }]
              : promoteFailureNextActions({
                  code: serverCode,
                  details,
                  retryTool: "promote_variant",
                  contentType,
                  slug,
                  locale,
                  variantSlug,
                  site,
                }),
          });
        }
        if (data.dry_run === true) {
          const dryWarns: McpWarning[] = Array.isArray(data.warnings)
            ? (data.warnings as McpWarning[]).filter((w) => w.code !== "fact_literal_prefer_variable")
            : [];
          dryWarns.push(...factLiteralWarnings(data.fact_literal_warnings));
          return ok(
            {
              dry_run: true,
              message: `Dry run: '${variantSlug}' can be promoted for ${contentType}/${slug} (${locale}). Nothing was written.`,
              published_diff: data.published_diff ?? [],
              ...(data.rebuilt ? { rebuilt: data.rebuilt } : {}),
            },
            {
              warnings: dryWarns,
              next_actions: [],
            },
          );
        }
        const next_actions: NextAction[] = sharedLayout
          ? [{
              tool: "get_entry_content",
              priority: "recommended",
              reason: "Shared-layout promote does not sync sibling singles — re-read live content and reconcile structure if needed.",
              args_hint: { contentType, slug, locale },
            }]
          : [];
        next_actions.push(diagnosticsAfterGoLiveNextAction(slug, site));
        {
          const promoteWarns = promoteWarnings(sharedLayout);
          if (Array.isArray(data.warnings)) {
            promoteWarns.push(
              ...(data.warnings as McpWarning[]).filter((w) => w.code !== "fact_literal_prefer_variable"),
            );
          }
          promoteWarns.push(...factLiteralWarnings(data.fact_literal_warnings));
          return ok(
            {
              message: `Variant '${variantSlug}' promoted to live for ${contentType}/${slug} (${locale})`,
              published_diff: data.published_diff ?? [],
              versioning_deleted: data.versioning_deleted === true,
              ...(data.rebuilt ? { rebuilt: data.rebuilt } : {}),
            },
            { warnings: promoteWarns, next_actions },
          );
        }
      } catch (e) {
        return fail(`Failed to promote variant: ${(e as Error).message}`);
      }
    }
  );

  mcp.tool(
    "delete_variant",
    "Discard a draft/A-B variant: permanently deletes {variantSlug}.{locale}.yml and removes it from versioning.yml. " +
    "Does not change live {locale}.yml on a published entry. " +
    "Deleting the last draft file on an unpublished entry removes the whole entry folder (entryDeleted). " +
    "Per-locale only — deleting en does not delete the same variantSlug on es. " +
    "Blocked when the variant has traffic allocated (VARIANT_HAS_TRAFFIC); staff must remove allocation first. " +
    "Shared-layout template variants (versioning slug template/single) require confirm_template_delete: true. " +
    "When the variant file is already gone but versioning.yml still lists the slug, pass cleanup_orphan: true. " +
    "Preflight reads the variant verdict (same as list_variants rows): linked to an open proposal → fail variant_open_proposal (no override; withdraw/reject the proposal or staff unlink it). " +
    "Other in-use reasons (created/edited within 30 days, running or recently ended test, unverified proposal, changes not on live, last draft of an unpublished page, unknown test history) → action_required confirm_variant_in_use; " +
    "tell the user the reasons, then re-call with confirm_variant_in_use: true. Overridden reasons are returned in warnings and saved with your report. " +
    "Confirm with the user before calling. Requires confirm: true and report (min 80 chars). Cap: content_delete_variant.",
    {
      contentType: z.string().describe("Content type, e.g. 'program', 'page', 'landing'"),
      slug: z.string().describe("Page slug"),
      variantSlug: z.string().describe("Slug of the variant to delete, e.g. 'draft-v2'"),
      locale: z.string().default("en").describe("Locale of the variant file to delete, e.g. 'en' or 'es'"),
      confirm: z.boolean().describe("Must be true to perform delete."),
      report: z.string().describe(AGENT_REPORT_MUTATE_DESC),
      confirm_variant_in_use: z
        .boolean()
        .optional()
        .describe(
          "Set only after the user confirmed deleting a variant whose verdict is check_first (reasons from the confirm_variant_in_use response or list_variants). Does not override an open proposal or traffic.",
        ),
      confirm_template_delete: z
        .boolean()
        .optional()
        .describe(
          "Required when versioning resolves to the shared template (slug template/single). Confirms blast radius on all attached entries.",
        ),
      cleanup_orphan: z
        .boolean()
        .optional()
        .describe(
          "When true, remove a versioning.yml row even if the variant YAML file is already missing on disk.",
        ),
      agent_session_id: z
        .string()
        .describe("Required. From agent_session start."),
      site: z.string().optional().describe(SITE_PARAM_DESC),
    },
    async ({
      contentType,
      slug,
      variantSlug,
      locale,
      confirm,
      report,
      confirm_variant_in_use,
      confirm_template_delete,
      cleanup_orphan,
      agent_session_id,
      site,
    }) => {
      const siteResult = resolveSiteContext(site);
      if (!siteResult.ok) return siteFailResult(siteResult.error);

      if (confirm !== true) {
        return actionRequired(
          {
            success: false,
            action_required: "confirm_required",
            code: "confirm_required",
            message: "confirm: true is required to delete a variant.",
          },
          [],
        );
      }

      const trimmedReport = typeof report === "string" ? report.trim() : "";
      if (trimmedReport.length < 80) {
        return actionRequired(
          {
            success: false,
            action_required: "report_required",
            code: trimmedReport ? "report_too_short" : "report_required",
            message: "report required (min 80 characters).",
          },
          [],
        );
      }

      const { domain, contentPath } = siteResult;
      try {
        assertSafeSegment(contentType, "contentType");
        assertSafeSegment(slug, "slug");
        assertSafeSegment(variantSlug, "variantSlug");
        assertSafeLocale(locale);
      } catch (e) {
        return fail((e as Error).message);
      }

      if (mcpToken) {
        if (!await checkCap(mcpToken, "content_delete_variant", contentType)) {
          return denyResponse("content_delete_variant", contentType);
        }
      }

      const versioningSlug = versioningApiSlug(contentType, slug, contentPath);
      const templateMode = isTemplateVersioningSlug(versioningSlug);
      if (templateMode && confirm_template_delete !== true) {
        return actionRequired(
          {
            success: false,
            action_required: "confirm_template_delete",
            code: "confirm_template_delete",
            message:
              "Deleting a shared-layout template variant affects every attached entry. Re-call with confirm_template_delete: true after user confirmation.",
            contentType,
            slug,
            versioningSlug,
            warnings: [
              {
                code: "shared_layout_template_delete",
                message:
                  "This delete targets the type template shell (template/single), not one entry. Live template locale files are unchanged; only the named template variant file is removed.",
              },
            ],
          },
          [],
        );
      }

      const variantBase =
        `http://127.0.0.1:${MAIN_SERVER_PORT}/api/versioning/${encodeURIComponent(contentType)}/` +
        `${encodeURIComponent(versioningSlug)}/${encodeURIComponent(locale)}/${encodeURIComponent(variantSlug)}`;

      let variantInfo: VariantInfoPayload | null = null;
      let variantInfoUnavailable = false;
      try {
        const infoRes = await fetch(`${variantBase}/info`, {
          headers: internalHeaders(mcpToken, { agentSessionId: agent_session_id, site: domain }),
        });
        if (infoRes.ok) variantInfo = (await infoRes.json()) as VariantInfoPayload;
        else if (infoRes.status !== 404) variantInfoUnavailable = true;
      } catch {
        variantInfoUnavailable = true;
      }
      const preflight = deleteVariantPreflight(variantInfo, confirm_variant_in_use === true);
      if (preflight.kind === "blocked_open_proposal") {
        return fail(
          "This variant belongs to an open proposal, so agents can't delete it (confirm_variant_in_use does not override this).",
          {
            code: "variant_open_proposal",
            contentType,
            slug,
            locale,
            variantSlug,
            reasons: preflight.reasons,
            warnings: [
              {
                code: "variant_open_proposal",
                message:
                  "Someone is reviewing this draft. The proposer withdraws or a reviewer rejects the proposal (update_proposal), or staff unlink it in the Versions panel; only then can it be deleted. Live content is unchanged.",
              },
            ],
            next_actions: [],
          },
        );
      }
      if (preflight.kind === "confirm_required") {
        return actionRequired(
          {
            success: false,
            action_required: "confirm_variant_in_use",
            code: "confirm_variant_in_use",
            message:
              "This variant may still be in use. Tell the user these reasons; if they still want it deleted, re-call delete_variant with confirm_variant_in_use: true.",
            contentType,
            slug,
            locale,
            variantSlug,
            verdict: variantInfo?.health.verdict,
            reasons: preflight.reasons,
            warnings: [
              {
                code: "per_locale_delete",
                message: `Deletes only ${variantSlug}.${locale}.yml. Same-slug variants in other languages stay (sibling_locales in list_variants). Live ${locale}.yml is not modified.`,
              },
            ],
          },
          [],
        );
      }

      try {
        const q = new URLSearchParams();
        if (cleanup_orphan === true) q.set("cleanup_orphan", "true");
        const qs = q.toString();
        const url = variantBase + (qs ? `?${qs}` : "");
        const overriddenCodes = preflight.kind === "proceed" ? preflight.overridden.map((r) => r.code) : [];
        const res = await fetch(url, {
          method: "DELETE",
          headers: internalHeaders(mcpToken, { agentSessionId: agent_session_id, site: domain }),
          body: JSON.stringify({ report: trimmedReport, overridden_reasons: overriddenCodes }),
        });
        const data = await res.json() as Record<string, unknown>;
        if (!res.ok) {
          const code = data.code as string | undefined;
          const errMsg = (data.error as string) || `Server error: ${res.status}`;
          if (code === "VARIANT_HAS_TRAFFIC") {
            return fail(errMsg, {
              code,
              contentType,
              slug,
              locale,
              variantSlug,
              allocation: data.allocation,
              warnings: [{
                code: "variant_has_traffic",
                message:
                  "Variant has traffic allocated and cannot be deleted. A staff member must remove the allocation in Versioning before retrying.",
              }],
              next_actions: [],
            });
          }
          if (code === "draft_in_proposal") {
            const details = data.details as Record<string, unknown> | undefined;
            return fail(errMsg, {
              code,
              contentType,
              slug,
              locale,
              variantSlug,
              ...(details ? { details } : {}),
              next_actions: [{
                tool: "update_proposal",
                priority: "required",
                reason:
                  "This draft belongs to an open proposal. Withdraw (proposer) or reject (reviewer) that proposal instead of deleting the draft directly.",
                args_hint: { proposal_id: details?.proposal_id, ...(site ? { site } : {}) },
              }],
            });
          }
          const next_actions: NextAction[] =
            res.status === 404 && cleanup_orphan !== true
              ? [{
                  tool: "delete_variant",
                  reason: "Variant file missing — if versioning.yml still lists this slug, re-call with cleanup_orphan: true",
                  args_hint: {
                    contentType,
                    slug,
                    variantSlug,
                    locale,
                    confirm: true,
                    cleanup_orphan: true,
                    site,
                  },
                  priority: "recommended",
                }]
              : [];
          return fail(errMsg, { code, contentType, slug, locale, variantSlug, next_actions });
        }

        const entryDeleted = data.entryDeleted === true;
        const orphanCleaned = data.orphanCleaned === true;
        const versioning = data.versioning as Record<string, { variants?: Array<{ slug: string }> }> | undefined;
        const warnings: McpWarning[] = [
          {
            code: "live_unchanged",
            message: entryDeleted
              ? "Unpublished entry folder was removed."
              : "Live locale YAML was not modified by this delete.",
          },
        ];
        if (entryDeleted) {
          warnings.push({
            code: "entry_deleted",
            message: "Last draft variant deleted; the unpublished entry folder was removed entirely.",
          });
        }
        if (templateMode) {
          warnings.push({
            code: "shared_layout_template_delete",
            message:
              "Deleted a template variant file. Attached entries still inherit the live template shell; sibling entries were not auto-updated.",
          });
        }
        if (preflight.kind === "proceed" && preflight.overridden.length > 0) {
          warnings.push({
            code: "variant_in_use_overridden",
            message:
              `Deleted despite: ${preflight.overridden.map((r) => `${r.code} (${r.message})`).join("; ")}. ` +
              "These reasons were saved with your report on the delete event.",
          });
        }
        if (variantInfoUnavailable) {
          warnings.push({
            code: "variant_info_unavailable",
            message: "Could not read the variant's age/activity before deleting, so no in-use check ran.",
          });
        }
        const apiWarnings = data.warnings as Array<{ code?: string; message?: string; proposal_id?: string }> | undefined;
        if (Array.isArray(apiWarnings)) {
          for (const w of apiWarnings) {
            if (w?.code && w?.message) {
              warnings.push({
                code: w.code,
                message: w.message,
              });
            }
          }
        } else if (Array.isArray(data.open_proposals) && (data.open_proposals as unknown[]).length > 0) {
          warnings.push({
            code: "open_proposal_references_variant",
            message:
              "One or more open proposals still reference this variant. Apply may fail with context_stale until those proposals are withdrawn or rejected.",
          });
        }
        if (versioning) {
          const siblingLocales: string[] = [];
          for (const [loc, locData] of Object.entries(versioning)) {
            if (loc === locale) continue;
            if (locData?.variants?.some((v) => v.slug === variantSlug)) {
              siblingLocales.push(loc);
            }
          }
          if (siblingLocales.length > 0) {
            warnings.push({
              code: "sibling_locale_variant_remains",
              message:
                `Variant "${variantSlug}" still exists for locale(s): ${siblingLocales.join(", ")}. ` +
                "publish_draft requires that variant on all remaining draft locales.",
            });
          }
        }

        const configs = loadContentTypes(contentPath);
        const config = configs[contentType];
        const typeDir = config ? getDirectory(contentType, config) : contentType;
        const variantRelPath = templateMode
          ? `${typeDir}/${variantTemplateBasename(variantSlug, locale)}`
          : `${typeDir}/${slug}/${variantSlug}.${locale}.yml`;

        const side_effects: McpSideEffect[] = [{
          kind: orphanCleaned ? "orphan_cleaned" : "variant_deleted",
          summary: orphanCleaned
            ? "Removed orphan variant row from versioning.yml"
            : `Deleted variant file ${variantSlug}.${locale}.yml`,
          paths: [variantRelPath],
        }];
const next_actions: NextAction[] = entryDeleted
          ? []
          : [{
              tool: "list_variants",
              priority: "recommended",
              reason: "Confirm remaining variants and traffic after delete.",
              args_hint: { contentType, slug, site },
            }];

        return ok(
          {
            variantSlug,
            locale,
            contentType,
            slug,
            versioningSlug,
            entryDeleted,
            orphanCleaned,
            hasVersioningFile: data.hasVersioningFile,
          },
          { warnings, side_effects, next_actions },
        );
      } catch (e) {
        return fail(`Failed to delete variant: ${(e as Error).message}`);
      }
    },
  );

  mcp.tool(
    "convert_to_draft",
    "Unpublish ONE live locale: rename {locale}.yml to draft.{locale}.yml and register it in versioning.yml at 0% traffic. " +
    "Inverse of promote_variant (not of publish_draft). Other live locales stay public. Extra variants are unchanged. published_at is not cleared. " +
    "Blocked on the shared template (slug \"single\" or attached shared-layout) — detach the entry first, then retry on the entry slug. " +
    "Confirm with the user before calling. Cap: content_promote_variant.",
    {
      contentType: z.string().describe("Content type, e.g. 'program', 'page', 'landing'"),
      slug: z.string().describe("Page slug (not \"single\")"),
      locale: z.string().default("en").describe("Live locale to convert, e.g. 'en' or 'es'"),
      site: z.string().optional().describe(SITE_PARAM_DESC),
    },
    async ({ contentType, slug, locale, site }) => {
      const siteResult = resolveSiteContext(site);
      if (!siteResult.ok) return siteFailResult(siteResult.error);
      const { contentPath, domain } = siteResult;
      try {
        assertSafeSegment(contentType, "contentType");
        assertSafeSegment(slug, "slug");
        assertSafeLocale(locale);
      } catch (e) {
        return fail((e as Error).message);
      }

      if (mcpToken) {
        if (!await checkCap(mcpToken, "content_promote_variant", contentType)) {
          return denyResponse("content_promote_variant", contentType);
        }
      }

      {
        const agenticGate = await runAgenticWriteGate({
          mcpToken,
          contentType,
          slug,
          locale,
          intent: "publish",
          domain,
          site,
        });
        if ("deny" in agenticGate) return agenticGate.deny;
      }

      const configs = loadContentTypes(contentPath);
      const config = configs[contentType];
      const sharedLayout = config ? isSharedLayoutConfig(config) : false;
      const { isEntryDetached } = await import("../../server/shared-layout-entry.js");
      const detached = sharedLayout && slug !== "single" && slug !== "template"
        ? isEntryDetached(contentType, slug, contentPath)
        : false;
      const templateBlocked = (slug === "single" || slug === "template") || (sharedLayout && !detached);

      if (templateBlocked) {
        const next_actions: NextAction[] = (slug === "single" || slug === "template")
          ? []
          : [
              {
                tool: "set_entry_attachment",
                priority: "required",
                reason: "Detach this entry so it owns its own live locale files, then retry convert_to_draft on the entry slug.",
                args_hint: { contentType, slug, action: "detach", confirm: true, ...(site ? { site } : {}) },
              },
              {
                tool: "convert_to_draft",
                priority: "recommended",
                reason: "After detach, convert this entry's live locale (not the shared template).",
                args_hint: { contentType, slug, locale, ...(site ? { site } : {}) },
              },
            ];
        return fail(
          "Convert to draft is blocked on the shared template. Detach this entry first, then convert this entry only. Do not convert slug \"single\".",
          {
            code: "template_blocked",
            contentType,
            slug,
            locale,
            warnings: [{
              code: "template_blast_radius",
              message: "Converting template.{locale}.yml would unpublish that template locale for every attached entry. This tool does not convert the shared template.",
            }],
            next_actions,
          },
        );
      }

      try {
        const url = `http://127.0.0.1:${MAIN_SERVER_PORT}/api/versioning/${encodeURIComponent(contentType)}/${encodeURIComponent(slug)}/${encodeURIComponent(locale)}/convert-to-draft`;
        const res = await fetch(url, { method: "POST", headers: internalHeaders(mcpToken, { site: domain }) });
        const data = await res.json() as Record<string, unknown>;
        if (!res.ok) {
          return fail((data.error as string) || `Server error: ${res.status}`, {
            contentType,
            slug,
            locale,
            ...(data.code ? { code: data.code } : {}),
            next_actions: [],
          });
        }

        const adsOnUrl = data.ads_on_url as (AdsOnUrlPayload & { url?: string | null }) | undefined;
        const lastLiveLocale = data.lastLiveLocale === true;
        const liveRelPath = (data.liveRelPath as string) || `${contentType}/${slug}/${locale}.yml`;
        const draftRelPath = (data.draftRelPath as string) || `${contentType}/${slug}/draft.${locale}.yml`;
        const versioningRelPath = (data.versioningRelPath as string) || `${contentType}/${slug}/versioning.yml`;

        return ok(
          {
            message: lastLiveLocale
              ? `Converted live ${locale} to draft. Entry is unpublished (no live locales).`
              : `Converted live ${locale} to draft. Other live locales unchanged.`,
            contentType,
            slug,
            locale,
            variantSlug: data.variantSlug || "draft",
            lastLiveLocale,
            liveRelPath,
            draftRelPath,
            versioningRelPath,
            ...(adsOnUrl ? { ads_on_url: adsOnUrl } : {}),
          },
          {
            warnings: [
              ...adsOnUrlWarnings(adsOnUrl, "unpublish", { url: adsOnUrl?.url ?? null }),
              {
                code: "locale_unpublished",
                message: `This locale 404s publicly and is not in the sitemap until publish_draft. Live file was renamed (${liveRelPath} → ${draftRelPath}), not deleted.`,
              },
              {
                code: "other_locales_unchanged",
                message: "Other live locales were not converted.",
              },
              {
                code: "extra_variants_unchanged",
                message: "Existing extra versions keep their files and allocations.",
              },
              {
                code: "published_at_kept",
                message: "published_at is not cleared.",
              },
            ],
            side_effects: [
              {
                kind: "live_renamed_to_draft",
                summary: `Renamed ${liveRelPath} → ${draftRelPath}; registered draft at 0% in ${versioningRelPath}`,
              },
            ],
            next_actions: lastLiveLocale
              ? [{
                  tool: "publish_draft",
                  priority: "optional",
                  reason: "Entry has no live locale. Publish draft.{locale}.yml when ready to go live again (confirm with the user).",
                  args_hint: { contentType, slug, variantSlug: data.variantSlug || "draft", ...(site ? { site } : {}) },
                }]
              : [{
                  tool: "list_variants",
                  priority: "optional",
                  reason: "Re-read live_locales and variants after converting this locale.",
                  args_hint: { contentType, slug, ...(site ? { site } : {}) },
                }],
          },
        );
      } catch (e) {
        return fail(`Failed to convert to draft: ${(e as Error).message}`);
      }
    },
  );

  // create_entry
  mcp.tool(
    "create_entry",
    "Create a brand-new YAML-driven content entry (any non-DB content type, including single_template types such as blog). " +
    "Every type (shared-layout included) creates an unpublished DRAFT: " +
    "writes _common.yml + draft.{locale}.yml + versioning.yml (0% allocation). " +
    "Edit with variant: 'draft', then call publish_draft (needs content_promote_variant). Confirm with the principal before publishing.\n" +
    "All content types: exactly ONE locale per create (multi-locale create is rejected). Add translations via translate_entry.\n" +
    "Shared-layout / single_template drafts carry fields only: " +
    "put body/fields on the locale (title, description, content, … per field_mapping); sections must be [] — shell comes from template.{locale}.yml. " +
    "Call explain_site topic shared-layout and/or get_content_type_info before creating shared-layout entries. " +
    "Section-built (entry-owned) pages such as landings: call get_page_recipe first to pick sections, then review_page_render on the draft before publish_draft (explain_site topic design). " +
    MULTI_SITE_TOOL_BLURB + "\n\n" +
    "locales map: locale → { meta?, sections?, …field_mapping keys }. Exactly one locale key.\n" +
    "URL pattern params (from url_pattern, e.g. :category) must be on the locale object — never _common.yml. " +
    "Use observed_values_by_locale from get_content_type_info to pick a peer slug for that language.\n" +
    "New URL-param/select values not seen on same-locale peers require confirm_new_values: true after principal approval.\n\n" +
    "Possible errors: unknown/DB-backed contentType, slug exists, single_locale_create, missing editor.required fields, sections on shared-layout create, unconfirmed new param values.\n" +
    GITHUB_COMMIT_TOOL_BLURB,
    {
      contentType: z.string().describe("Content type from content-types.yml without database.slug, e.g. 'blog', 'program', 'page', 'landing'."),
      slug: z.string().describe("URL-safe slug for the new entry. Must not already exist for this content type."),
      common: z.record(z.unknown()).describe(
        "Fields written to _common.yml (locale-independent). Do NOT put URL pattern params here — use the locale object.",
      ),
      locales: z.record(z.record(z.unknown())).describe(
        "Map of locale → locale YAML fields. Include meta, optional sections, and field_mapping keys (title, description, content, …). " +
        "Exactly one locale key. Shared-layout: sections must be [] or omitted.",
      ),
      confirm_new_values: z.boolean().optional().describe(
        "Set true only after the principal (human or orchestrator/reviewer) approved inventing a new URL-param/select value not in observed peers.",
      ),
      report: z
        .string()
        .describe(AGENT_REPORT_MUTATE_DESC),
      agent_session_id: z
        .string()
        .describe("Required. From agent_session start."),
      site: z.string().optional().describe(SITE_PARAM_DESC),
    },
    async ({ contentType, slug, common, locales, confirm_new_values, report, agent_session_id, site }) => {
      const siteResult = resolveSiteContext(site);
      if (!siteResult.ok) {
        return siteFailResult(siteResult.error, "create_entry", { contentType, slug, common, locales, confirm_new_values });
      }
      const trimmedReport = typeof report === "string" ? report.trim() : "";
      if (trimmedReport.length < 80) {
        return actionRequired(
          {
            success: false,
            action_required: "report_required",
            code: trimmedReport ? "report_too_short" : "report_required",
            message: "report required (min 80 characters).",
          },
          [],
        );
      }
      const { contentPath, contentFolder, domain } = siteResult;
      try {
        assertSafeSegment(slug, "slug");
        assertSafeSegment(contentType, "contentType");
      } catch (e) {
        return fail((e as Error).message);
      }
      if (slug === "single" || slug === "template") {
        return fail(
          'Slug "template" and "single" are reserved for the shared-layout shell and cannot be used as entry slugs.',
        );
      }

      const localeKeys = Object.keys(locales);
      if (localeKeys.length === 0) {
        return fail("'locales' must contain at least one locale.");
      }
      try {
        for (const loc of localeKeys) assertSafeLocale(loc);
      } catch (e) {
        return fail((e as Error).message);
      }

      const configs = loadContentTypes(contentPath);
      const config = configs[contentType];
      if (!config) {
        const known = Object.keys(configs).filter(k => !isDbBacked(configs[k])).join(", ");
        return fail(`Unknown contentType '${contentType}'. Known non-DB types: ${known}`);
      }
      if (isDbBacked(config)) {
        return fail(
          `Content type '${contentType}' is database-backed (database.slug set) and cannot be created via create_entry. ` +
          `Use get_content_type_info for create_via (remains null for DB-backed types). ` +
          `A new private bank is create_or_update_database — that still does not create catalog identities.`,
        );
      }

      if (mcpToken) {
        if (!await checkCap(mcpToken, "content_create_entry", contentType)) {
          return denyResponse("content_create_entry", contentType);
        }
      }

      {
        const primaryLocale =
          Object.keys(locales).find((l) => l === "en") || Object.keys(locales)[0] || "en";
        const agenticGate = await runAgenticWriteGate({
          mcpToken,
          contentType,
          slug,
          locale: primaryLocale,
          intent: "create_entry",
          domain,
          site,
        });
        if ("deny" in agenticGate) return agenticGate.deny;
      }

      const sharedLayoutCreate = isSharedLayoutConfig(config) || !!config.single_template;
      if (localeKeys.length !== 1) {
        return actionRequired(
          {
            success: false,
            action_required: "single_locale_create",
            code: "single_locale_create",
            message:
              "Create exactly one locale at a time. Add translations later via translate_entry (draft.{locale}.yml) then promote or publish_draft.",
            contentType,
            slug,
            locales_provided: localeKeys,
          },
          [
            {
              tool: "create_entry",
              reason: "Retry with exactly one key in locales (e.g. only en or only es)",
              args_hint: { contentType, slug, common, locales: { [localeKeys[0]]: locales[localeKeys[0]] }, site },
              priority: "required",
            },
          ],
        );
      }

      {
        const deprecatedFields = listDeprecatedFields(config.editor as Record<string, { deprecated?: unknown }> | undefined);
        const onlyLocale = localeKeys[0];
        const sources: Array<[string, Record<string, unknown>]> = [
          ["common", (common ?? {}) as Record<string, unknown>],
          [`locales.${onlyLocale}`, (locales[onlyLocale] ?? {}) as Record<string, unknown>],
        ];
        for (const [prefix, bag] of sources) {
          for (const [field, cfg] of Object.entries(deprecatedFields)) {
            if (!isNonEmptyFieldValue(bag[field])) continue;
            return deprecatedFieldFail(
              cfg.replaced_by
                ? `Field "${field}" is deprecated — new entries cannot set it. Put the value in "${cfg.replaced_by}" instead.`
                : `Field "${field}" is deprecated with no replacement — new entries cannot set it. Remove it from the payload.`,
              { field, replaced_by: cfg.replaced_by, reason: cfg.reason ?? null, field_path: `${prefix}.${field}` },
              { slug, contentType, locale: onlyLocale, variant: "draft" },
              [
                {
                  tool: "create_entry",
                  priority: "required",
                  reason: cfg.replaced_by
                    ? `Retry without "${field}"; move its value to "${cfg.replaced_by}".`
                    : `Retry without "${field}".`,
                  args_hint: {
                    contentType,
                    slug,
                    remove_key: `${prefix}.${field}`,
                    ...(cfg.replaced_by ? { set_key: `${prefix}.${cfg.replaced_by}` } : {}),
                    ...(site ? { site } : {}),
                  },
                },
              ],
            );
          }
        }
      }

      // Normalize locale payloads: sections default [], strip known keys for field merge
      const normalizedLocales: Record<string, {
        meta?: Record<string, unknown>;
        sections: Record<string, unknown>[];
        fields: Record<string, unknown>;
      }> = {};
      for (const [loc, raw] of Object.entries(locales)) {
        const { meta, sections, slug: _s, ...rest } = raw as Record<string, unknown>;
        const sectionArr = Array.isArray(sections) ? sections as Record<string, unknown>[] : [];
        if (sharedLayoutCreate && sectionArr.length > 0) {
          return actionRequired(
            {
              success: false,
              action_required: "shared_layout_sections_must_be_empty",
              code: "shared_layout_sections_must_be_empty",
              message:
                "Shared-layout create must use sections: [] (or omit sections). " +
                "The shell comes from template.{locale}.yml. Put body in locale fields (e.g. content). " +
                "Overlays after create use section tools with layout_target.",
              contentType,
              slug,
              locale: loc,
            },
            [
              {
                tool: "create_entry",
                reason: "Retry with sections: [] and field_mapping keys on the locale object",
                args_hint: {
                  contentType,
                  slug,
                  common,
                  site,
                  locales: {
                    [loc]: { ...rest, ...(meta ? { meta } : {}), sections: [] },
                  },
                },
                priority: "required",
              },
              {
                tool: "get_content_type_info",
                reason: "Inspect field_mapping / body_model for this content type",
                args_hint: { contentType, site },
                priority: "recommended",
              },
            ],
          );
        }
        const missing = missingRequiredFields(config, common as Record<string, unknown>, rest);
        if (sharedLayoutCreate && missing.length > 0) {
          return actionRequired(
            {
              success: false,
              action_required: "missing_required_fields",
              code: "missing_required_fields",
              message:
                `Missing editor.required fields for shared-layout create: ${missing.join(", ")}. ` +
                "Supply them on the locale object (or common when appropriate).",
              missing,
              contentType,
              slug,
            },
            [
              {
                tool: "get_content_type_info",
                reason: "See editor.required and field_mapping",
                args_hint: { contentType, site },
                priority: "required",
              },
              {
                tool: "create_entry",
                reason: "Retry with required fields populated",
                args_hint: { contentType, slug, common, site, locales },
                priority: "required",
              },
            ],
          );
        }
        normalizedLocales[loc] = {
          meta: meta && typeof meta === "object" ? meta as Record<string, unknown> : undefined,
          sections: sharedLayoutCreate ? [] : sectionArr,
          fields: rest,
        };
      }

      // URL pattern params must live on locale YAML only
      const urlParams = listExtraUrlPatternParams(config.url_pattern);
      const commonRecord = { ...(common as Record<string, unknown>) };
      const urlParamsOnCommon: string[] = [];
      for (const param of urlParams) {
        if (extractParamSlug(commonRecord[param])) urlParamsOnCommon.push(param);
        delete commonRecord[param];
      }
      if (urlParamsOnCommon.length > 0) {
        const missingOnLocale = urlParamsOnCommon.filter((param) =>
          !Object.entries(normalizedLocales).some(([, v]) => extractParamSlug(v.fields[param])),
        );
        if (missingOnLocale.length > 0) {
          return actionRequired(
            {
              success: false,
              action_required: "locale_only_url_param_on_common",
              code: "locale_only_url_param_on_common",
              message:
                `URL pattern param(s) [${missingOnLocale.join(", ")}] must be on the locale object, not _common.yml. ` +
                "Put each param on locales.{locale} and retry.",
              params: missingOnLocale,
              contentType,
              slug,
            },
            [
              {
                tool: "get_content_type_info",
                reason: "Inspect observed_values_by_locale for this content type",
                args_hint: { contentType, site },
                priority: "required",
              },
              {
                tool: "create_entry",
                reason: "Retry with URL pattern params on the locale object (not common)",
                args_hint: { contentType, slug, common: commonRecord, locales, site },
                priority: "required",
              },
            ],
          );
        }
      }

      const proposedByLocale = collectProposedUrlParamValuesByLocale(
        commonRecord,
        Object.fromEntries(
          Object.entries(normalizedLocales).map(([k, v]) => [k, { ...v.fields, ...(v.meta || {}) }]),
        ),
        urlParams,
      );
      const peerGate = validateUrlParamPeerValues(
        contentPath,
        contentType,
        config,
        proposedByLocale,
        confirm_new_values,
      );
      if (peerGate) {
        const { param, locale, proposed_value, observed_values } = peerGate;
        return actionRequired(
          {
            success: false,
            action_required: "confirm_new_url_param_value",
            code: "confirm_new_url_param_value",
            message:
              `New value '${proposed_value}' for '${param}' (${locale}) is not used by any ${locale} peer. ` +
              `Observed for ${locale}: [${observed_values.slice(0, 40).join(", ")}${observed_values.length > 40 ? ", …" : ""}]. ` +
              "Do not invent values silently. Get explicit approval from the principal " +
              "(human in the chat or a reviewer/orchestrator agent), then re-call with confirm_new_values: true " +
              "or pick an observed value for that locale.",
            param,
            locale,
            proposed_value,
            observed_values,
            observed_values_by_locale: observeParamValuesByLocale(contentPath, contentType, config, param),
            contentType,
            slug,
          },
          [
            {
              tool: "create_entry",
              reason: "After principal approval, retry with confirm_new_values: true (or change to an observed value)",
              args_hint: {
                contentType,
                slug,
                common: commonRecord,
                locales,
                site,
                confirm_new_values: true,
              },
              priority: "required",
            },
            {
              tool: "get_content_type_info",
              reason: "Inspect observed_values_by_locale",
              args_hint: { contentType, site },
              priority: "recommended",
            },
          ],
        );
      }

      const ctDir = getDirectory(contentType, config);
      const pageDir = path.join(contentPath, ctDir, slug);
      try { assertWithinBase(pageDir, contentPath); } catch (e) {
        return fail((e as Error).message);
      }
      if (fs.existsSync(pageDir)) {
        return fail(`Entry '${slug}' already exists for contentType '${contentType}'.`);
      }

      if (commonRecord.seo !== undefined) {
        return fail("seo: must live on locale payloads, not common.", {
          code: "seo_on_common",
        });
      }

      // Every YAML type (shared-layout included) starts as an unpublished draft.
      const draftFirst = true;
      const draftVariant = "draft";
      const localesWithSeo = Object.entries(normalizedLocales).filter(
        ([, v]) => v.fields && typeof (v.fields as Record<string, unknown>).seo === "object",
      );

      {
        const { evaluatePageThemeColors, summarizeThemeViolations, themeViolationDetails } = await import(
          "../../server/design/theme-gate.js"
        );
        const { loadSiteTheme } = await import("../../server/theme-config.js");
        const theme = loadSiteTheme(contentPath);
        for (const [loc, localeContent] of Object.entries(normalizedLocales)) {
          const violations = evaluatePageThemeColors({ sections: localeContent.sections }, { theme });
          if (violations.length > 0) {
            return themeColorsRequiredResult(
              `[${loc}] Use theme IDs for colors: ${summarizeThemeViolations(violations)}. Nothing was written.`,
              { details: themeViolationDetails(violations, theme) },
              { slug, locale: loc, contentType },
            );
          }
        }
      }

      const pausedCreate = await writePausedResult("create_entry");
      if (pausedCreate) return pausedCreate;

      fs.mkdirSync(pageDir, { recursive: true });

      const commonData: Record<string, unknown> = { slug, ...commonRecord };
      fs.writeFileSync(path.join(pageDir, "_common.yml"), safeDump(commonData), "utf-8");
      notifyMcpContentWrite(path.join(pageDir, "_common.yml"), mcpWriteAuthor(mcpToken), { agent_session_id, report: trimmedReport });

      const createdLocales: string[] = [];
      const createdFiles: string[] = ["_common.yml"];
      for (const [loc, localeContent] of Object.entries(normalizedLocales)) {
        const localeData: Record<string, unknown> = {
          slug,
          ...localeContent.fields,
          sections: localeContent.sections,
          ...(localeContent.meta && Object.keys(localeContent.meta).length > 0 ? { meta: localeContent.meta } : {}),
        };
        applyEditorialUpdatedAtToData({
          data: localeData,
          previous: {},
          operations: operationsFromLocalePayload(localeData),
          contentType,
          slug,
          contentRoot: contentPath,
        });
        const fileName = draftFirst ? `${draftVariant}.${loc}.yml` : `${loc}.yml`;
        fs.writeFileSync(path.join(pageDir, fileName), safeDump(localeData), "utf-8");
        notifyMcpContentWrite(path.join(pageDir, fileName), mcpWriteAuthor(mcpToken), { agent_session_id, report: trimmedReport });
        createdLocales.push(loc);
        createdFiles.push(fileName);
      }

      if (draftFirst) {
        const versioning: Record<string, { variants: Array<{ slug: string; allocation: number }> }> = {};
        for (const loc of createdLocales) {
          versioning[loc] = { variants: [{ slug: draftVariant, allocation: 0 }] };
        }
        fs.writeFileSync(path.join(pageDir, "versioning.yml"), safeDump(versioning), "utf-8");
        createdFiles.push("versioning.yml");
        const { recordDraftBase } = await import("../../server/versioning/draft-base.js");
        for (const loc of createdLocales) {
          recordDraftBase(
            { contentType, slug, locale: loc, variant: draftVariant, contentRoot: contentPath },
            { author: mcpWriteAuthor(mcpToken), skipMark: true },
          );
        }
      }

      const relPaths = createdFiles.map((f) => `${contentFolder}/${ctDir}/${slug}/${f}`);
      const commitMsg = draftFirst
        ? `Create draft entry ${contentType}/${slug}`
        : `Create entry ${contentType}/${slug}`;
      const commitResult = await callCommitFilesApi(relPaths, commitMsg, mcpToken, domain);
      let refreshResult = await callRefreshCacheApi(contentType, domain);
      if (!refreshResult.ok) {
        refreshResult = await callRefreshCacheApi(contentType, domain);
      }

      const warnings: McpWarning[] = [];
const ghWarning = githubCommitWarning(commitResult);
      if (ghWarning) warnings.push(ghWarning);
      const side_effects: McpSideEffect[] = [];
      const next_actions: NextAction[] = [];
      const primaryLocale = createdLocales[0] ?? "en";
      const siteHint = site ? { site } : {};

      if (draftFirst) {
        warnings.push({
          code: "draft_unpublished",
          message: "Entry is an unpublished draft (no live locale files). Not in sitemap; public URL 404s until publish_draft.",
        });
        warnings.push({
          code: "published_at_omitted",
          message:
            "published_at omitted on draft create (missing OK). Stamped once on publish_draft / first promote — not recomputed; cannot clear to empty.",
        });
        if (localesWithSeo.length > 0) {
          warnings.push({
            code: "draft_seo_not_indexed_until_publish",
            message:
              "Draft SEO is on disk only until publish_draft; seo-index.json updates on first go-live.",
          });
        }
        side_effects.push({
          kind: "draft_created",
          summary: `Wrote ${draftVariant}.{locale}.yml + versioning.yml; live {locale}.yml not created`,
          paths: relPaths,
        });
        next_actions.push({
          tool: "update_fields",
          priority: "recommended",
          reason: "Edit draft fields with variant set before publishing.",
          args_hint: { contentType, slug, locale: primaryLocale, variant: draftVariant, ...siteHint },
        });
        next_actions.push({
          tool: "publish_draft",
          priority: "optional",
          reason: "When ready, publish all remaining draft locales at once (confirm with the principal first).",
          args_hint: { contentType, slug, variantSlug: draftVariant, ...siteHint },
        });
        if (sharedLayoutCreate) {
          warnings.push({
            code: "attached_draft_fields_only",
            message:
              `Created ${draftVariant}.${primaryLocale}.yml only (fields over template.${primaryLocale}.yml). ` +
              "Attached drafts carry fields only — no sections/layout, no traffic allocation. " +
              "Add translations later with translate_entry. Use set_entry_attachment only when this entry needs a custom shell.",
          });
        }
      }
      const funnelRaw = (commonRecord as Record<string, unknown>).funnel;
      const createStage =
        funnelRaw && typeof funnelRaw === "object" && typeof (funnelRaw as Record<string, unknown>).stage === "string"
          ? ((funnelRaw as Record<string, unknown>).stage as string)
          : undefined;
      const designTarget = {
        contentType,
        slug,
        locale: primaryLocale,
        variant: draftVariant,
        ...(site ? { site } : {}),
        ...(createStage ? { stage: createStage } : {}),
      };
      if (!sharedLayoutCreate) {
        next_actions.splice(next_actions.length - 1, 0, ...designLoopNextActions(designTarget));
      }
      if (!refreshResult.ok) {
        warnings.push({
          code: "index_refresh_failed",
          message:
            `Entry files were written, but URL routing refresh failed: ${refreshResult.error || "unknown error"}. ` +
            "Run refresh_content_index before validating the public URL. " +
            "After the index is fresh, append ?cache=false for an anonymous SSR HTML cache bypass " +
            "(production ~5 min LRU only — does not refresh ContentIndex/DBs). See explain_site topic routing.",
        });
        next_actions.push({
          tool: "refresh_content_index",
          priority: "required",
          reason: "Rebuild content index after create_entry.",
          args_hint: { contentType, ...siteHint },
        });
      }

      pushSlugLocaleMismatchWarning(warnings, slug, primaryLocale, next_actions, {
        contentType,
        folderSlug: slug,
        site,
      });

      try {
        const { evaluatePageTextLimitsForSite } = await import("../../server/text-limits.js");
        const cache = new Map();
        for (const [loc, localeContent] of Object.entries(normalizedLocales)) {
          const violations = evaluatePageTextLimitsForSite(
            { sections: localeContent.sections },
            { contentRoot: contentPath, cache },
          );
          for (const w of textLimitWarnings(violations)) {
            warnings.push({ code: w.code, message: `[${loc}] ${w.message}` });
          }
        }
      } catch {
        /* text limits are advisory on create */
      }

      const title =
        (normalizedLocales[primaryLocale]?.fields?.title as string | undefined) ||
        (typeof common.title === "string" ? common.title : undefined);

      return ok(
        {
          slug,
          contentType,
          directory: `${contentFolder}/${ctDir}/${slug}`,
          locales: createdLocales,
          status: draftFirst ? "draft" : "published",
          ...(draftFirst ? { draftVariant, previewPath: `/private/preview/${contentType}/${slug}?variant=${draftVariant}&locale=${primaryLocale}` } : {}),
          ...(title ? { title } : {}),
          ...(commitResult.queued ? { queued: true } : {}),
          ...(commitResult.commitSha
            ? { commitSha: commitResult.commitSha, commitShas: [commitResult.commitSha] }
            : {}),
          ...(refreshResult.knownUrlCount !== undefined ? { known_url_count: refreshResult.knownUrlCount } : {}),
          ...(!sharedLayoutCreate ? { layout_owner: "entry", discovery_path: createEntryDiscoveryPath(designTarget) } : {}),
        },
        { warnings, next_actions, ...(side_effects.length > 0 ? { side_effects } : {}) },
      );
    }
  );

  // add_section
  mcp.tool(
    "add_section",
    "Add a new section to a page. Inserts at the given index (or appends if omitted). Section must include a 'type' field matching a component type. contentType is optional — omit it and the server will auto-detect it from the slug. " +
    "Building a new layout: call get_page_recipe first to pick type/variant/background/spacing; background must be a theme ID.\n\n" +
    "IMPORTANT — first article on shared template (slug template / layout_target type_template with zero articles): " +
    "pass article_layout_mode \"normal\" (one article) or \"split\" (recipe: article → primary promotion CTA → continued article → secondary CTA + ensures content_continued / call_to_action / cta_secondary). " +
    "Omitting mode → action_required article_layout_mode_required. Later article adds do not re-ask. See explain_site topic shared-layout.\n\n" +
    "IMPORTANT — article / split pages: 2+ article sections on a page ALWAYS continue one piece (no share choice). " +
    "Put the lead article first. show_toc on the first article only controls the shared TOC; later show_toc / meta are non-effects for chrome. " +
    "Reading time (on-page and OG) combines all article bodies and shows on the first only; mobile/top TOC only on the first; desktop side TOC may still appear on later parts. " +
    "toc_group is optional/legacy — not a decision knob. Response may include article_split_always_share / article_lead_* warnings. " +
    "See get_component_variant → article_split_toc_group or explain_site topic 'sections'.\n\n" +
    "IMPORTANT — modal sections: type: modal must have section_id so CTAs can open it with url: \"#that-id\". " +
    "Response may include modal_missing_section_id. See explain_site topic 'sections'.\n\n" +
    "IMPORTANT — versioning safety: If the page has active variants (a versioning.yml exists), " +
    "you MUST ask the user before calling this tool: " +
    "'Do you want to edit the live version directly, or create a new draft variant first?' " +
    "To edit the live version directly pass confirm_live_edit: true. " +
    "To edit a variant, call create_variant first and pass the returned slug as the 'variant' parameter here.\n\n" +
    "Account gate: is_signup + allow_signup / field_map — see lead-forms. Failures → fix_signup_field_map.",
    {
      slug: z.string().describe("Page slug"),
      locale: z.string().default("en").describe("Locale code"),
      section: z.record(z.unknown()).describe("Section object with at minimum a 'type' field"),
      index: z.number().int().optional().describe("Position to insert (0-based). Omit to append."),
      contentType: z.string().optional().describe("Content type hint (e.g. 'page', 'program'). Omit to auto-detect from slug."),
      variant: z.string().optional().describe("Variant slug to write to (e.g. 'draft-v2'). Writes to {variantSlug}.{locale}.yml instead of the live locale file."),
      confirm_live_edit: z.boolean().optional().describe("Set to true to confirm you want to overwrite the live locale file directly when a versioning.yml exists. Required when no 'variant' is supplied and the page has active variants."),
      layout_target: layoutTargetSchema,
      confirm_layout_target: confirmLayoutTargetSchema,
      article_layout_mode: z
        .enum(["normal", "split"])
        .optional()
        .describe(
          'Required when adding the first article on a shared template. "normal" = one article; "split" = run split reading layout recipe (fields + CTA sequence).',
        ),
      ...mutateReportZodFields,
      site: z.string().optional().describe(SITE_PARAM_DESC),
    },
    async ({ contentType, slug, locale, section, index, variant, confirm_live_edit, layout_target, confirm_layout_target, article_layout_mode, why, highlights, agent_session_id, site }) => {
      const siteResult = resolveSiteContext(site);
      if (!siteResult.ok) return siteFailResult(siteResult.error);
      const reportCheck = requireMutateWhyHighlights(why, highlights, { mode: "mutate_structural" });
      if (!reportCheck.ok) return reportCheck.result;
      const { why: whyText, highlights: highlightList } = reportCheck;
      const trimmedReport = composeAgentReportDisplay({ why: whyText, highlights: highlightList });
      const { contentPath, domain } = siteResult;
      if (!MCP_SERVER_SECRET) {
        return fail("add_section is unavailable: MCP_SERVER_SECRET is not configured. Set MCP_SERVER_SECRET in your environment before using section-editing tools.");
      }
      try {
        assertSafeSegment(slug, "slug");
        assertSafeLocale(locale);
        if (contentType) assertSafeSegment(contentType, "contentType");
        if (variant) assertSafeSegment(variant, "variant");
      } catch (e) {
        return fail((e as Error).message);
      }
      const resolved = resolveContentType(slug, contentType, contentPath, { allowSharedLayout: true });
      if (!resolved) {
        return fail(`Page not found for slug '${slug}'${contentType ? ` (contentType: ${contentType})` : ""}`);
      }

      if (mcpToken) {
        if (!await checkCap(mcpToken, "content_edit_structure", resolved.contentType)) {
          return denyResponse("content_edit_structure", resolved.contentType);
        }
      }

      const agenticGate = await runAgenticWriteGate({
        mcpToken,
        contentType: resolved.contentType,
        slug,
        locale,
        variant,
        domain,
        site,
      });
      if ("deny" in agenticGate) return agenticGate.deny;
      if (agenticGate.shouldRefreshClaim) {
        await refreshAgenticClaimAfterLiveWrite({
          mcpToken,
          contentType: resolved.contentType,
          slug,
          locale,
          domain,
        });
      }

      const liveGate = confirmLiveEditGate({
        tool: "add_section",
        slug,
        contentType: resolved.contentType,
        locale,
        contentPath,
        variant,
        confirm_live_edit,
        extraArgsHint: {
          section,
          index,
          layout_target,
          confirm_layout_target,
          ...(article_layout_mode ? { article_layout_mode } : {}),
        },
      });
      if (liveGate) return liveGate;

      const layoutGate = resolveLayoutTargetGate({
        tool: "add_section",
        contentType: resolved.contentType,
        config: resolved.config,
        slug,
        locale,
        layout_target: layout_target as LayoutTarget | undefined,
        confirm_layout_target,
        requireConfirmWhenAuto: true,
      });
      if ("gate" in layoutGate) return layoutGate.gate;
      const layoutTarget = layoutGate.target;

      const pathInfo = pathForLayoutTarget({
        contentPath,
        contentType: resolved.contentType,
        config: resolved.config,
        slug,
        locale,
        layoutTarget,
        variant,
      });

      // Snapshot sections before write (for article split hints / auto-stamp).
      let existingSections: Array<Record<string, unknown>> = [];
      if (fs.existsSync(pathInfo.filePath)) {
        const before = safeLoad(fs.readFileSync(pathInfo.filePath, "utf-8")) || {};
        if (Array.isArray(before.sections)) {
          existingSections = before.sections as Array<Record<string, unknown>>;
        }
      }

      let sectionToAdd = section as Record<string, unknown>;
      const firstArticleOnTemplate = isFirstArticleOnSharedTemplate({
        layoutTarget,
        slug,
        existingSections,
        newSectionType: sectionToAdd.type,
      });
      const layoutMode = parseArticleLayoutMode(article_layout_mode);
      if (firstArticleOnTemplate && !layoutMode) {
        return articleLayoutModeRequiredResult({
          tool: "add_section",
          contentType: resolved.contentType,
          slug,
          locale,
          site,
          retryArgsBase: {
            section: sectionToAdd,
            index,
            confirm_live_edit,
            variant,
            layout_target,
            confirm_layout_target,
            why: whyText,
            highlights: highlightList,
            agent_session_id,
          },
        });
      }

      if (firstArticleOnTemplate && layoutMode === "split") {
        const recipe = applySplitReadingLayoutRecipe({
          contentType: resolved.contentType,
          contentRoot: contentPath,
          confirm: true,
          locales: [locale],
          mode: "insert",
          insertIndex: index,
          author: "mcp-agent",
        });
        if (!recipe.ok) {
          return fail(recipe.error, { code: recipe.code, preview: recipe.preview });
        }
        const warnings: McpWarning[] = [
          {
            code: "split_reading_layout_applied",
            message:
              "Split reading layout applied on the shared template: fields ensured (content_continued, call_to_action, cta_secondary) and section sequence stamped. " +
              "Entry bodies were not bulk-rewritten. Detached entries unchanged. Fill offers via get_entry_fields intents. " +
              "Proposal apply for other template edits still needs confirm_affected_entries.",
          },
        ];
        const env = sharedStructuralEnvelope({
          tool: "add_section",
          contentType: resolved.contentType,
          config: resolved.config,
          contentPath,
          sourceLocale: locale,
          relativePath: pathInfo.relativeHint,
          argsHintBase: {
            article_layout_mode: "split",
            confirm_live_edit: true,
            layout_target: "type_template",
            confirm_layout_target: true,
          },
          reasonPrefix: "Split reading layout was applied on the shared template.",
        });
        return ok(
          {
            message: `Split reading layout applied for ${resolved.contentType} (${locale})`,
            article_layout_mode: "split",
            fields_added: recipe.fields_added,
            fields_already_present: recipe.fields_already_present,
            paths: recipe.paths,
            ...wrotePayload({
              layer: pathInfo.layer,
              contentType: resolved.contentType,
              path: pathInfo.relativeHint,
              locale,
              slug,
            }),
          },
          {
            warnings,
            next_actions: env.next_actions,
            side_effects: [
              ...env.side_effects,
              ...recipe.side_effects.map((s) => ({
                kind: s.kind,
                summary: `Wrote ${s.paths.join(", ")}`,
                paths: s.paths,
              })),
            ],
          },
        );
      }

      const stamp = prepareArticleAddStamp({
        existingSections,
        newSection: sectionToAdd,
        insertIndex: index,
      });
      const operations: Array<Record<string, unknown>> = [];
      if (stamp) {
        sectionToAdd = stamp.section;
        operations.push(...stamp.siblingOps);
      }
      const addOp: Record<string, unknown> = {
        action: "add_item",
        path: "sections",
        item: sectionToAdd,
      };
      if (index !== undefined) {
        addOp.index = index;
      }
      operations.push(addOp);

      const catalogGate = formSourceWriteGate(
        collectFormSourceHitsFromNode(sectionToAdd, "section"),
        {
          tool: "add_section",
          site,
          contentType: resolved.contentType,
          slug,
          retryArgs: {
            slug,
            locale,
            contentType: resolved.contentType,
            section: sectionToAdd,
            index,
            confirm_live_edit,
            variant,
            layout_target,
            confirm_layout_target,
            ...(layoutMode ? { article_layout_mode: layoutMode } : {}),
            why: whyText,
            highlights: highlightList,
            report: trimmedReport,
            agent_session_id,
            site,
          },
        },
      );
      if (catalogGate) return catalogGate;

      const apiResult = await callEditSectionsApi(
        {
          contentType: resolved.contentType,
          slug,
          locale,
          variant,
          layoutTarget,
          operations,
          why: whyText,
          highlights: highlightList,
          report: trimmedReport,
          agent_session_id,
        },
        mcpToken,
        domain,
      );
      if ("error" in apiResult) return apiResult.error;

      const warnings: McpWarning[] = [
        ADD_SECTION_NO_BINDING_FANOUT,
        ...variantWarningsIfNeeded(variant),
        ...schemaOrgPageOverrideWarnings(sectionToAdd),
        ...deprecatedTemplateRefWarnings(apiResult.data.deprecated_template_refs),
        ...textLimitWarnings(apiResult.data.text_limit_warnings),
        ...factLiteralWarnings(apiResult.data.fact_literal_warnings),
        ...internalLinkWarnings(apiResult.data.link_warnings),
      ];
appendSharedTemplateHtmlCacheWarning(warnings, apiResult.data, layoutTarget);
      let side_effects: McpSideEffect[] | undefined;
      let next_actions: NextAction[] = [];
      if (pathInfo.layer === "type_template") {
        const env = sharedStructuralEnvelope({
          tool: "add_section",
          contentType: resolved.contentType,
          config: resolved.config,
          contentPath,
          sourceLocale: locale,
          relativePath: pathInfo.relativeHint,
          argsHintBase: { section: sectionToAdd, index, confirm_live_edit: true },
          reasonPrefix: "Shared layout section was added.",
        });
        side_effects = env.side_effects;
        next_actions = env.next_actions;
      }

      // Non-effect: page WebSite/Organization does not write schema-org.yml
      const overrideType = String(sectionToAdd.schema_type ?? "");
      if (
        String(sectionToAdd.type ?? "") === "schema_org" &&
        (overrideType === "WebSite" || overrideType === "Organization")
      ) {
        side_effects = [
          ...(side_effects ?? []),
          {
            kind: "schema_org_page_section",
            summary: `Wrote page-local schema_org ${overrideType} to ${pathInfo.relativeHint}; site schema-org.yml unchanged.`,
          },
        ];
      }

      if (stamp) {
        warnings.push({
          code: "article_split_auto_stamped",
          message:
            "Page already had article(s); stamped toc_group and ensured show_toc on the first article. " +
            "Articles always continue one piece — TOC/reading time chrome follows the lead article only.",
        });
        side_effects = [
          ...(side_effects ?? []),
          {
            kind: "article_split_auto_stamp",
            summary:
              `Auto-stamped toc_group on sibling articles and show_toc on the first article in ${pathInfo.relativeHint}.`,
          },
        ];
      }

      const articleHints = hintsAfterAddArticle({
        existingSections,
        newSection: sectionToAdd,
        insertIndex: index,
        slug,
        locale,
      });
      warnings.push(...articleHints.warnings);
      // Stamp already applied — drop redundant update_fields next_actions.
      next_actions = [
        ...next_actions,
        ...articleHints.next_actions.filter((a) => a.tool !== "update_fields"),
      ];

      const modalHints = hintsAfterAddModal({
        newSection: sectionToAdd,
        insertIndex: index,
        existingSectionCount: existingSections.length,
        slug,
        locale,
      });
      warnings.push(...modalHints.warnings);
      next_actions = [...next_actions, ...modalHints.next_actions];
      if (pathInfo.layer !== "type_template") {
        next_actions.push(
          ...designLoopNextActions(
            { contentType: resolved.contentType, slug, locale, ...(variant ? { variant } : {}), ...(site ? { site } : {}) },
            { includeRecipe: existingSections.length < 3 },
          ),
        );
      }

      return ok(
        {
          message: `Section of type '${sectionToAdd.type as string}' added to ${pathInfo.relativeHint}`,
          ...wrotePayload({
            layer: pathInfo.layer,
            contentType: resolved.contentType,
            path: pathInfo.relativeHint,
            locale,
            slug,
          }),
        },
        { warnings, next_actions, side_effects },
      );
    }
  );

  // remove_section
  mcp.tool(
    "remove_section",
    "Remove a section from a page by its index. contentType is optional — omit it and the server will auto-detect it from the slug.\n\n" +
    "IMPORTANT — versioning safety: If the page has active variants (a versioning.yml exists), " +
    "you MUST ask the user before calling this tool: " +
    "'Do you want to edit the live version directly, or create a new draft variant first?' " +
    "To edit the live version directly pass confirm_live_edit: true. " +
    "To edit a variant, call create_variant first and pass the returned slug as the 'variant' parameter here.",
    {
      slug: z.string().describe("Page slug"),
      locale: z.string().default("en").describe("Locale code"),
      index: z.number().int().describe("0-based index of the section to remove"),
      contentType: z.string().optional().describe("Content type hint (e.g. 'page', 'program'). Omit to auto-detect from slug."),
      variant: z.string().optional().describe("Variant slug to write to (e.g. 'draft-v2'). Writes to {variantSlug}.{locale}.yml instead of the live locale file."),
      confirm_live_edit: z.boolean().optional().describe("Set to true to confirm you want to overwrite the live locale file directly when a versioning.yml exists. Required when no 'variant' is supplied and the page has active variants."),
      layout_target: layoutTargetSchema,
      confirm_layout_target: confirmLayoutTargetSchema,
      ...mutateReportZodFields,
      site: z.string().optional().describe(SITE_PARAM_DESC),
    },
    async ({ contentType, slug, locale, index, variant, confirm_live_edit, layout_target, confirm_layout_target, why, highlights, agent_session_id, site }) => {
      const siteResult = resolveSiteContext(site);
      if (!siteResult.ok) return siteFailResult(siteResult.error);
      const reportCheck = requireMutateWhyHighlights(why, highlights, { mode: "mutate_structural" });
      if (!reportCheck.ok) return reportCheck.result;
      const { why: whyText, highlights: highlightList } = reportCheck;
      const trimmedReport = composeAgentReportDisplay({ why: whyText, highlights: highlightList });
      const { contentPath, contentFolder, domain } = siteResult;
      try {
        assertSafeSegment(slug, "slug");
        assertSafeLocale(locale);
        if (contentType) assertSafeSegment(contentType, "contentType");
        if (variant) assertSafeSegment(variant, "variant");
      } catch (e) {
        return fail((e as Error).message);
      }
      const resolved = resolveContentType(slug, contentType, contentPath, { allowSharedLayout: true });
      if (!resolved) {
        return fail(`Page not found for slug '${slug}'${contentType ? ` (contentType: ${contentType})` : ""}`);
      }

      if (mcpToken) {
        if (!await checkCap(mcpToken, "content_edit_structure", resolved.contentType)) {
          return denyResponse("content_edit_structure", resolved.contentType);
        }
      }

      const agenticGate = await runAgenticWriteGate({
        mcpToken,
        contentType: resolved.contentType,
        slug,
        locale,
        variant,
        domain,
        site,
      });
      if ("deny" in agenticGate) return agenticGate.deny;
      if (agenticGate.shouldRefreshClaim) {
        await refreshAgenticClaimAfterLiveWrite({
          mcpToken,
          contentType: resolved.contentType,
          slug,
          locale,
          domain,
        });
      }

      const liveGate = confirmLiveEditGate({
        tool: "remove_section",
        slug,
        contentType: resolved.contentType,
        locale,
        contentPath,
        variant,
        confirm_live_edit,
        extraArgsHint: { index, layout_target, confirm_layout_target },
      });
      if (liveGate) return liveGate;

      const layoutGate = resolveLayoutTargetGate({
        tool: "remove_section",
        contentType: resolved.contentType,
        config: resolved.config,
        slug,
        locale,
        layout_target: layout_target as LayoutTarget | undefined,
        confirm_layout_target,
        requireConfirmWhenAuto: true,
      });
      if ("gate" in layoutGate) return layoutGate.gate;
      const layoutTarget = layoutGate.target;

      const pathInfo = pathForLayoutTarget({
        contentPath,
        contentType: resolved.contentType,
        config: resolved.config,
        slug,
        locale,
        layoutTarget,
        variant,
      });
      try { assertWithinBase(pathInfo.filePath, contentPath); } catch (e) {
        return fail((e as Error).message);
      }
      if (!fs.existsSync(pathInfo.filePath)) {
        if (!variant && layoutTarget === "entry") {
          return missingLocaleFail({ tool: "remove_section", mode: "write", contentType: resolved.contentType, slug, locale, contentPath });
        }
        return fail(`Locale file not found: ${pathInfo.relativeHint}`);
      }

      const localeData = safeLoad(fs.readFileSync(pathInfo.filePath, "utf-8")) || {};
      if (!Array.isArray(localeData.sections)) {
        return fail("Page has no sections array.");
      }
      const sections = localeData.sections as unknown[];
      if (index < 0 || index >= sections.length) {
        return fail(`Index ${index} out of range (0–${sections.length - 1}).`);
      }
      const removed = sections.splice(index, 1)[0] as Record<string, unknown>;
      const intendedContent = safeDump(localeData);

      const relativePath = `${contentFolder}/${pathInfo.relativeHint}`;
      const conflictCheck = await checkRemoteConflict(relativePath, domain, mcpToken);
      if (conflictCheck.conflict) {
        return conflictError({
          relativePath,
          remoteContent: conflictCheck.remoteContent,
          intendedContent,
          intendedChange: { action: "remove_section", index, removedType: removed?.type ?? "unknown" },
        });
      }

      const apiResult = await callEditSectionsApi(
        {
          contentType: resolved.contentType,
          slug,
          locale,
          variant,
          layoutTarget,
          operations: [{ action: "remove_item", path: "sections", index }],
          why: whyText,
          highlights: highlightList,
          report: trimmedReport,
          agent_session_id,
        },
        mcpToken,
        domain,
      );
      if ("error" in apiResult) return apiResult.error;

      const warnings: McpWarning[] = [REMOVE_SECTION_NO_BINDING_FANOUT, ...variantWarningsIfNeeded(variant)];
appendSharedTemplateHtmlCacheWarning(warnings, apiResult.data, layoutTarget);
      let side_effects: McpSideEffect[] | undefined;
      let next_actions: NextAction[] = [];
      if (pathInfo.layer === "type_template") {
        const env = sharedStructuralEnvelope({
          tool: "remove_section",
          contentType: resolved.contentType,
          config: resolved.config,
          contentPath,
          sourceLocale: locale,
          relativePath: pathInfo.relativeHint,
          argsHintBase: { index, confirm_live_edit: true },
          reasonPrefix: "Shared layout section was removed.",
        });
        side_effects = env.side_effects;
        next_actions = env.next_actions;
      } else {
        next_actions = [{
          tool: "get_section_bindings",
          priority: "recommended",
          reason: "Inspect whether the removed section was bound; siblings keep the section until you remove it there.",
          args_hint: { contentType: resolved.contentType, slug, sectionIndex: index, locale },
        }];
      }

      return ok(
        {
          message: `Removed section at index ${index} (type: ${removed?.type ?? "unknown"}) from ${pathInfo.relativeHint}`,
          ...wrotePayload({
            layer: pathInfo.layer,
            contentType: resolved.contentType,
            path: pathInfo.relativeHint,
            locale,
            slug,
          }),
        },
        { warnings, next_actions, side_effects },
      );
    }
  );

  // reorder_sections
  mcp.tool(
    "reorder_sections",
    "Reorder sections by supplying a new order as an array of current indices. E.g. [2, 0, 1] moves the third section to the front. contentType is optional — omit it and the server will auto-detect it from the slug.\n\n" +
    "IMPORTANT — versioning safety: If the page has active variants (a versioning.yml exists), " +
    "you MUST ask the user before calling this tool: " +
    "'Do you want to edit the live version directly, or create a new draft variant first?' " +
    "To edit the live version directly pass confirm_live_edit: true. " +
    "To edit a variant, call create_variant first and pass the returned slug as the 'variant' parameter here.",
    {
      slug: z.string().describe("Page slug"),
      locale: z.string().default("en").describe("Locale code"),
      order: z.array(z.number().int()).describe("Array of current section indices in desired order — must be a permutation with no repeats"),
      contentType: z.string().optional().describe("Content type hint (e.g. 'page', 'program'). Omit to auto-detect from slug."),
      variant: z.string().optional().describe("Variant slug to write to (e.g. 'draft-v2'). Writes to {variantSlug}.{locale}.yml instead of the live locale file."),
      confirm_live_edit: z.boolean().optional().describe("Set to true to confirm you want to overwrite the live locale file directly when a versioning.yml exists. Required when no 'variant' is supplied and the page has active variants."),
      layout_target: layoutTargetSchema,
      confirm_layout_target: confirmLayoutTargetSchema,
      ...mutateReportZodFields,
      site: z.string().optional().describe(SITE_PARAM_DESC),
    },
    async ({ contentType, slug, locale, order, variant, confirm_live_edit, layout_target, confirm_layout_target, why, highlights, agent_session_id, site }) => {
      const siteResult = resolveSiteContext(site);
      if (!siteResult.ok) return siteFailResult(siteResult.error);
      const reportCheck = requireMutateWhyHighlights(why, highlights, { mode: "mutate_structural" });
      if (!reportCheck.ok) return reportCheck.result;
      const { why: whyText, highlights: highlightList } = reportCheck;
      const trimmedReport = composeAgentReportDisplay({ why: whyText, highlights: highlightList });
      const { contentPath, contentFolder, domain } = siteResult;
      try {
        assertSafeSegment(slug, "slug");
        assertSafeLocale(locale);
        if (contentType) assertSafeSegment(contentType, "contentType");
        if (variant) assertSafeSegment(variant, "variant");
      } catch (e) {
        return fail((e as Error).message);
      }
      const resolved = resolveContentType(slug, contentType, contentPath, { allowSharedLayout: true });
      if (!resolved) {
        return fail(`Page not found for slug '${slug}'${contentType ? ` (contentType: ${contentType})` : ""}`);
      }

      if (mcpToken) {
        if (!await checkCap(mcpToken, "content_edit_structure", resolved.contentType)) {
          return denyResponse("content_edit_structure", resolved.contentType);
        }
      }

      const agenticGate = await runAgenticWriteGate({
        mcpToken,
        contentType: resolved.contentType,
        slug,
        locale,
        variant,
        domain,
        site,
      });
      if ("deny" in agenticGate) return agenticGate.deny;
      if (agenticGate.shouldRefreshClaim) {
        await refreshAgenticClaimAfterLiveWrite({
          mcpToken,
          contentType: resolved.contentType,
          slug,
          locale,
          domain,
        });
      }

      const liveGate = confirmLiveEditGate({
        tool: "reorder_sections",
        slug,
        contentType: resolved.contentType,
        locale,
        contentPath,
        variant,
        confirm_live_edit,
        extraArgsHint: { order, layout_target, confirm_layout_target },
      });
      if (liveGate) return liveGate;

      const layoutGate = resolveLayoutTargetGate({
        tool: "reorder_sections",
        contentType: resolved.contentType,
        config: resolved.config,
        slug,
        locale,
        layout_target: layout_target as LayoutTarget | undefined,
        confirm_layout_target,
        requireConfirmWhenAuto: true,
      });
      if ("gate" in layoutGate) return layoutGate.gate;
      const layoutTarget = layoutGate.target;

      const pathInfo = pathForLayoutTarget({
        contentPath,
        contentType: resolved.contentType,
        config: resolved.config,
        slug,
        locale,
        layoutTarget,
        variant,
      });
      try { assertWithinBase(pathInfo.filePath, contentPath); } catch (e) {
        return fail((e as Error).message);
      }
      if (!fs.existsSync(pathInfo.filePath)) {
        if (!variant && layoutTarget === "entry") {
          return missingLocaleFail({ tool: "reorder_sections", mode: "write", contentType: resolved.contentType, slug, locale, contentPath });
        }
        return fail(`Locale file not found: ${pathInfo.relativeHint}`);
      }

      const localeData = safeLoad(fs.readFileSync(pathInfo.filePath, "utf-8")) || {};
      if (!Array.isArray(localeData.sections)) {
        return fail("Page has no sections array.");
      }
      const sections = localeData.sections as unknown[];
      const n = sections.length;
      const seen = new Set<number>();
      const isPermutation = order.length === n && order.every(i => {
        if (i < 0 || i >= n || seen.has(i)) return false;
        seen.add(i);
        return true;
      });
      if (!isPermutation) {
        return fail(`Order must be a permutation of [0..${n - 1}] with no repeats. Got: [${order.join(", ")}]`);
      }
      const reorderedSections = order.map(i => sections[i]);
      const intendedContent = safeDump({ ...localeData, sections: reorderedSections });

      const relativePath = `${contentFolder}/${pathInfo.relativeHint}`;
      const conflictCheck = await checkRemoteConflict(relativePath, domain, mcpToken);
      if (conflictCheck.conflict) {
        return conflictError({
          relativePath,
          remoteContent: conflictCheck.remoteContent,
          intendedContent,
          intendedChange: { action: "reorder_sections", order },
        });
      }

      const apiResult = await callEditSectionsApi(
        {
          contentType: resolved.contentType,
          slug,
          locale,
          variant,
          layoutTarget,
          operations: [{ action: "replace_all_sections", sections: reorderedSections }],
          why: whyText,
          highlights: highlightList,
          report: trimmedReport,
          agent_session_id,
        },
        mcpToken,
        domain,
      );
      if ("error" in apiResult) return apiResult.error;

      const warnings: McpWarning[] = [REORDER_NO_BINDING_FANOUT, ...variantWarningsIfNeeded(variant)];
appendSharedTemplateHtmlCacheWarning(warnings, apiResult.data, layoutTarget);
      let side_effects: McpSideEffect[] | undefined;
      let next_actions: NextAction[] = [];
      if (pathInfo.layer === "type_template") {
        const env = sharedStructuralEnvelope({
          tool: "reorder_sections",
          contentType: resolved.contentType,
          config: resolved.config,
          contentPath,
          sourceLocale: locale,
          relativePath: pathInfo.relativeHint,
          argsHintBase: { order, confirm_live_edit: true },
          reasonPrefix: "Shared layout section order changed.",
        });
        side_effects = env.side_effects;
        next_actions = env.next_actions;
      }

      return ok(
        {
          message: `Sections reordered in ${pathInfo.relativeHint}`,
          ...wrotePayload({
            layer: pathInfo.layer,
            contentType: resolved.contentType,
            path: pathInfo.relativeHint,
            locale,
            slug,
          }),
        },
        { warnings, next_actions, side_effects },
      );
    }
  );

  // replace_entry_sections
  mcp.tool(
    "replace_entry_sections",
    "Atomically replace ALL sections in a page's locale file in one call — the high-throughput " +
    "alternative to calling update_fields N times. " +
    "Optionally also replaces the meta block in the same call. " +
    "The caller supplies the complete new sections array; the server replaces the existing array atomically. " +
    "Accepts the same variant and confirm_live_edit versioning guards as update_fields. " +
    "contentType is optional — omit it and the server will auto-detect from slug. " +
    "Designing a new layout: get_page_recipe first; afterwards review_page_render (agents need a fresh review to publish a restructured page).\n\n" +
    "What the caller must supply: a complete sections array (every section, in order). " +
    "What the server handles: path-sanitisation, conflict detection, atomic write via edit-sections API, " +
    "cache refresh, and Git mark-modified.\n\n" +
    "Possible errors: page/locale not found, path traversal detected, remote conflict " +
    "(returns remoteContent + intendedContent for manual merge), permission denied.\n\n" +
    "IMPORTANT — modal sections: any type: modal without section_id yields modal_missing_section_id " +
    "(CTAs need url: \"#that-id\"). See explain_site topic 'sections'.\n\n" +
    "IMPORTANT — versioning safety: If the page has active variants (a versioning.yml exists), " +
    "you MUST ask the user before calling this tool: " +
    "'Do you want to edit the live version directly, or create a new draft variant first?' " +
    "To edit the live version directly pass confirm_live_edit: true. " +
    "To edit a variant, call create_variant first and pass the returned slug as the 'variant' parameter here.\n\n" +
    "Account gate: is_signup + allow_signup / field_map — see lead-forms. Failures → fix_signup_field_map.",
    {
      slug: z.string().describe("Page slug"),
      locale: z.string().default("en").describe("Locale code, e.g. 'en' or 'es'"),
      sections: z.array(z.record(z.unknown())).describe("Complete new sections array. Replaces the entire existing sections array atomically. Every section must include a 'type' field."),
      meta: z.record(z.unknown()).optional().describe("Optional meta fields to update at the same time. Each key is shallow-merged into the existing meta object (e.g. { page_title: '...', description: '...' })."),
      contentType: z.string().optional().describe("Content type hint (e.g. 'page', 'program'). Omit to auto-detect from slug."),
      variant: z.string().optional().describe("Variant slug to write to (e.g. 'draft-v2'). Writes to {variantSlug}.{locale}.yml instead of the live locale file."),
      confirm_live_edit: z.boolean().optional().describe("Set to true to confirm you want to overwrite the live locale file directly when a versioning.yml exists. Required when no 'variant' is supplied and the page has active variants."),
      layout_target: layoutTargetSchema,
      confirm_layout_target: confirmLayoutTargetSchema,
      ...mutateReportZodFields,
      site: z.string().optional().describe(SITE_PARAM_DESC),
    },
    async ({ slug, locale, sections, meta, contentType, variant, confirm_live_edit, layout_target, confirm_layout_target, why, highlights, agent_session_id, site }) => {
      const siteResult = resolveSiteContext(site);
      if (!siteResult.ok) return siteFailResult(siteResult.error);
      const reportCheck = requireMutateWhyHighlights(why, highlights, { mode: "mutate_structural" });
      if (!reportCheck.ok) return reportCheck.result;
      const { why: whyText, highlights: highlightList } = reportCheck;
      const trimmedReport = composeAgentReportDisplay({ why: whyText, highlights: highlightList });
      const { contentPath, contentFolder, domain } = siteResult;
      try {
        assertSafeSegment(slug, "slug");
        assertSafeLocale(locale);
        if (contentType) assertSafeSegment(contentType, "contentType");
        if (variant) assertSafeSegment(variant, "variant");
      } catch (e) {
        return fail((e as Error).message);
      }

      const resolved = resolveContentType(slug, contentType, contentPath, { allowSharedLayout: true });
      if (!resolved) {
        return fail(`Page not found for slug '${slug}'${contentType ? ` (contentType: ${contentType})` : ""}`);
      }

      if (mcpToken) {
        if (!await checkCap(mcpToken, "content_edit_structure", resolved.contentType)) {
          return denyResponse("content_edit_structure", resolved.contentType);
        }
      }

      const agenticGate = await runAgenticWriteGate({
        mcpToken,
        contentType: resolved.contentType,
        slug,
        locale,
        variant,
        domain,
        site,
      });
      if ("deny" in agenticGate) return agenticGate.deny;
      if (agenticGate.shouldRefreshClaim) {
        await refreshAgenticClaimAfterLiveWrite({
          mcpToken,
          contentType: resolved.contentType,
          slug,
          locale,
          domain,
        });
      }

      const liveGate = confirmLiveEditGate({
        tool: "replace_entry_sections",
        slug,
        contentType: resolved.contentType,
        locale,
        contentPath,
        variant,
        confirm_live_edit,
        extraArgsHint: { sections, meta, layout_target, confirm_layout_target },
      });
      if (liveGate) return liveGate;

      const layoutGate = resolveLayoutTargetGate({
        tool: "replace_entry_sections",
        contentType: resolved.contentType,
        config: resolved.config,
        slug,
        locale,
        layout_target: layout_target as LayoutTarget | undefined,
        confirm_layout_target,
        requireConfirmWhenAuto: true,
      });
      if ("gate" in layoutGate) return layoutGate.gate;
      const layoutTarget = layoutGate.target;

      const pathInfo = pathForLayoutTarget({
        contentPath,
        contentType: resolved.contentType,
        config: resolved.config,
        slug,
        locale,
        layoutTarget,
        variant,
      });
      try { assertWithinBase(pathInfo.filePath, contentPath); } catch (e) {
        return fail((e as Error).message);
      }
      if (!fs.existsSync(pathInfo.filePath)) {
        if (!variant && layoutTarget === "entry") {
          return missingLocaleFail({ tool: "replace_entry_sections", mode: "write", contentType: resolved.contentType, slug, locale, contentPath });
        }
        return fail(`File not found: ${pathInfo.relativeHint}`);
      }

      const relativePath = `${contentFolder}/${pathInfo.relativeHint}`;

      const currentData = safeLoad(fs.readFileSync(pathInfo.filePath, "utf-8")) || {};
      currentData.sections = sections;
      if (meta) {
        const existingMeta = (typeof currentData.meta === "object" && currentData.meta !== null && !Array.isArray(currentData.meta))
          ? currentData.meta as Record<string, unknown>
          : {};
        currentData.meta = { ...existingMeta, ...meta };
      }
      const intendedContent = safeDump(currentData);
      const conflictCheck = await checkRemoteConflict(relativePath, domain, mcpToken);
      if (conflictCheck.conflict) {
        return conflictError({
          relativePath,
          remoteContent: conflictCheck.remoteContent,
          intendedContent,
          intendedChange: { action: "replace_entry_sections", sectionsCount: sections.length, ...(meta ? { meta } : {}) },
        });
      }

      const operations: Record<string, unknown>[] = [{ action: "replace_all_sections", sections }];
      if (meta) {
        for (const [k, v] of Object.entries(meta)) {
          operations.push({ action: "update_field", path: `meta.${k}`, value: v });
        }
      }

      const apiResult = await callEditSectionsApi(
        {
          contentType: resolved.contentType,
          slug,
          locale,
          variant,
          layoutTarget,
          operations,
          why: whyText,
          highlights: highlightList,
          report: trimmedReport,
          agent_session_id,
        },
        mcpToken,
        domain,
      );
      if ("error" in apiResult) return apiResult.error;

      const warnings: McpWarning[] = [
        REPLACE_NO_BINDING_FANOUT,
        UPDATED_AT_STAMP_WARNING,
        ...variantWarningsIfNeeded(variant),
        ...deprecatedTemplateRefWarnings(apiResult.data.deprecated_template_refs),
        ...textLimitWarnings(apiResult.data.text_limit_warnings),
        ...factLiteralWarnings(apiResult.data.fact_literal_warnings),
        ...internalLinkWarnings(apiResult.data.link_warnings),
      ];
appendSharedTemplateHtmlCacheWarning(warnings, apiResult.data, layoutTarget);
      let side_effects: McpSideEffect[] | undefined;
      let next_actions: NextAction[] = [];
      if (pathInfo.layer === "type_template") {
        const env = sharedStructuralEnvelope({
          tool: "replace_entry_sections",
          contentType: resolved.contentType,
          config: resolved.config,
          contentPath,
          sourceLocale: locale,
          relativePath: pathInfo.relativeHint,
          argsHintBase: { sections, meta, confirm_live_edit: true },
          reasonPrefix: "Shared layout sections were fully replaced.",
        });
        side_effects = env.side_effects;
        next_actions = env.next_actions;
      } else {
        next_actions = [{
          tool: "get_section_bindings",
          priority: "optional",
          reason: "Full replace does not sync bindings — inspect groups if bound section_ids may be stale.",
          args_hint: { contentType: resolved.contentType, slug, sectionIndex: 0, locale },
        }];
      }

      const articleHints = hintsAfterReplaceSections({
        sections: sections as Array<Record<string, unknown>>,
        slug,
        locale,
      });
      warnings.push(...articleHints.warnings);
      next_actions = [...next_actions, ...articleHints.next_actions];

      const modalHints = hintsAfterReplaceModals({
        sections: sections as Array<Record<string, unknown>>,
        slug,
        locale,
      });
      warnings.push(...modalHints.warnings);
      next_actions = [...next_actions, ...modalHints.next_actions];
      if (pathInfo.layer !== "type_template") {
        next_actions.push(
          ...designLoopNextActions(
            { contentType: resolved.contentType, slug, locale, ...(variant ? { variant } : {}), ...(site ? { site } : {}) },
            { includeRecipe: false },
          ),
        );
      }

      const stampEffect: McpSideEffect = {
        kind: "locale_yaml",
        summary: `Wrote ${pathInfo.relativeHint}; section copy/images stamp updated_at (layout-only replace does not).`,
      };
      side_effects = [...(side_effects || []), stampEffect];

      const parts: string[] = [`sections (${sections.length} item${sections.length !== 1 ? "s" : ""})`];
      if (meta) parts.push(`meta (${Object.keys(meta).length} field${Object.keys(meta).length !== 1 ? "s" : ""})`);
      return ok(
        {
          message: `Replaced ${parts.join(" and ")} in ${pathInfo.relativeHint}`,
          ...wrotePayload({
            layer: pathInfo.layer,
            contentType: resolved.contentType,
            path: pathInfo.relativeHint,
            locale,
            slug,
          }),
        },
        { warnings, next_actions, side_effects },
      );
    }
  );

  // translate_entry
  mcp.tool(
    "translate_entry",
    "Write translated content for a target locale onto a non-public variant. Does NOT perform AI translation — supply the translated payload.\n\n" +
    "Never writes live {locale}.yml. Always writes {variant}.{locale}.yml (default variant: draft).\n\n" +
    "Modes (from entry state, not a detach flag):\n" +
    "- attached shared-layout: locale field_mapping keys + optional meta; sections omit or []. Shell stays on template.{locale}.yml.\n" +
    "- detached shared-layout or classic page: non-empty sections for new/full shell (fields optional); fields-only merges preserve existing sections.\n" +
    "Pass variant to choose the layer, or create_variant: true to create a missing named layer (needs content_create_variant). " +
    "Default draft layer is created automatically when missing.\n" +
    "Merge into an existing variant only when that variant has 0% traffic (or is unregistered). Allocation > 0 → refuse.\n" +
    "Optional url_slug sets this locale's public URL segment on the variant (validated at promote/publish). Do not pass content.slug or content.url.\n" +
    "Custom shell ownership: set_entry_attachment (not this tool). Tiny live field tweaks: update_fields (not this tool).\n" +
    "Go live with promote_variant or publish_draft / propose_change promote_on_apply (confirm with the user first).\n" +
    GITHUB_COMMIT_TOOL_BLURB,
    {
      slug: z.string().describe("Page slug of the page to translate"),
      contentType: z.string().optional().describe("Content type hint (e.g. 'page', 'program', 'authors'). Omit to auto-detect from slug."),
      source_locale: z.string().describe("The locale code of the existing source file used for validation, e.g. 'en'"),
      target_locale: z.string().describe("The locale code to write the translated content to, e.g. 'es' or 'fr'"),
      content: z.record(z.unknown()).describe(
        "Translated payload. Attached: field keys (bio, title, content, …) + optional meta; sections [] or omit. " +
        "Detached/classic: sections[] for shell translate; or fields-only to merge into an existing variant (preserves sections). " +
        "Do not include slug or url — use top-level url_slug.",
      ),
      variant: z.string().optional().describe(
        `Variant layer to write ({variant}.{target_locale}.yml). Default "${TRANSLATE_DEFAULT_VARIANT}". Cannot be live, template, or single.`,
      ),
      create_variant: z.boolean().optional().describe(
        "When true and the variant file is missing for the target locale, create it (seed from live when live exists) and register at 0% traffic. " +
        `Required for non-default variant names; default "${TRANSLATE_DEFAULT_VARIANT}" is auto-created when missing. Needs content_create_variant.`,
      ),
      url_slug: z.string().optional().describe(
        "Public URL slug for the target locale (kebab-case). Stored on the variant; uniqueness is validated at promote/publish. " +
          "Required in practice on one-address types (landings, /landing/:slug): every language needs a slug no other language of the page uses, " +
          "else action_required set_locale_url_slug (locale_url_slug_conflict) and nothing is written.",
      ),
      site: z.string().optional().describe(SITE_PARAM_DESC),
      confirm_new_values: z.boolean().optional().describe(
        "Set true after principal approval when category uses a slug not yet seen on target-locale peers.",
      ),
      ...requiredAgentSessionIdField,
    },
    async ({
      slug,
      contentType,
      source_locale,
      target_locale,
      content,
      variant: variantArg,
      create_variant: createVariantFlag,
      url_slug,
      site,
      confirm_new_values,
      agent_session_id,
    }) => {
      void agent_session_id;
      const siteResult = resolveSiteContext(site);
      if (!siteResult.ok) return siteFailResult(siteResult.error);
      const { contentPath, contentFolder, domain } = siteResult;
      try {
        assertSafeSegment(slug, "slug");
        assertSafeLocale(source_locale);
        assertSafeLocale(target_locale);
        if (contentType) assertSafeSegment(contentType, "contentType");
      } catch (e) {
        return fail((e as Error).message);
      }

      if (source_locale === target_locale) {
        return fail(`source_locale and target_locale must be different (both are '${source_locale}').`);
      }

      const resolved = resolveContentType(slug, contentType, contentPath);
      if (!resolved) {
        return fail(`Page not found for slug '${slug}'${contentType ? ` (contentType: ${contentType})` : ""}.${entryNotFoundNote(contentType, contentPath)}`);
      }

      if (mcpToken) {
        if (!await checkCap(mcpToken, "content_edit_text", resolved.contentType)) {
          return denyWriteSuggestPropose("content_edit_text", resolved.contentType);
        }
      }

      const itemGate = translateSourceItemGate(resolved.contentType, slug, target_locale, contentPath, site);
      if (itemGate) return fail(itemGate.message, itemGate.details);

      const variantCheck = validateTranslateVariantSlug(
        typeof variantArg === "string" && variantArg.trim()
          ? variantArg
          : TRANSLATE_DEFAULT_VARIANT,
      );
      if (!variantCheck.ok) {
        return fail(variantCheck.message, { code: variantCheck.code });
      }
      const variantSlug = variantCheck.variant;
      const isDefaultDraftVariant = variantSlug === TRANSLATE_DEFAULT_VARIANT;

      const { isEntryDetached, isSharedLayoutType } = await import("../../server/shared-layout-entry.js");
      const {
        convertEmptyLiveLocaleToDraft,
        ensureDraftVariantInVersioning,
      } = await import("../../server/convert-empty-locale-to-draft.js");
      const { isEmptyDetachedLocaleEntry } = await import("../../server/empty-locale.js");
      const { isEmptyLocaleContent } = await import("../../shared/isEmptyLocaleContent.js");
      const { contentIndex } = await import("../../server/content-index.js");
      const {
        isSingleAddressPattern,
        resolveLocaleUrlSlug,
        validateLocaleUrlSlugFormat,
      } = await import("../../server/locale-url-slug.js");

      const sharedLayout = isSharedLayoutType(resolved.contentType, contentPath);
      const detached = isEntryDetached(resolved.contentType, slug, contentPath);
      const mode = resolveTranslateMode({ sharedLayout, detached });

      const split = splitTranslateContent(content as Record<string, unknown>);
      if (split.reservedUrlKeys.length > 0) {
        return fail(
          `Do not pass ${split.reservedUrlKeys.join(" or ")} in content. Use top-level url_slug instead.`,
          { code: "use_url_slug_instead", keys: split.reservedUrlKeys },
        );
      }
      if (url_slug !== undefined) {
        const formatErr = validateLocaleUrlSlugFormat(url_slug.trim());
        if (formatErr) return fail(formatErr, { code: "invalid_url_slug" });
      }
      const { allowed: allowedFields, rejected } = filterAllowedFields(split.fields, resolved.config);

      if (mode === "attached_fields" && Array.isArray(split.sections) && split.sections.length > 0) {
        const siteHint = site ? { site } : {};
        return actionRequired(
          {
            success: false,
            action_required: "shared_layout_sections_must_be_empty",
            code: "shared_layout_sections_must_be_empty",
            message:
              "Attached shared-layout translate must use sections: [] (or omit sections). " +
              "Put translated body in locale fields. For a custom per-entry shell, call set_entry_attachment " +
              'with action: "detach" and confirm: true, then retry translate_entry with sections.',
            contentType: resolved.contentType,
            slug,
            mode,
          },
          [
            {
              tool: "translate_entry",
              reason: "Retry with field_mapping keys and sections: [] (or omit sections)",
              args_hint: {
                slug,
                contentType: resolved.contentType,
                source_locale,
                target_locale,
                variant: variantSlug,
                content: { ...allowedFields, ...(split.meta ? { meta: split.meta } : {}), sections: [] },
                ...siteHint,
              },
              priority: "required",
            },
            {
              tool: "set_entry_attachment",
              reason: "Only if this entry needs a custom shell — then retry translate_entry with sections",
              args_hint: {
                contentType: resolved.contentType,
                slug,
                action: "detach",
                confirm: true,
                ...siteHint,
              },
              priority: "optional",
            },
          ],
        );
      }

      const ctDir = getDirectory(resolved.contentType, resolved.config);
      const dir = path.join(contentPath, ctDir, slug);

      const sourceFilePath = path.join(dir, `${source_locale}.yml`);
      try { assertWithinBase(sourceFilePath, contentPath); } catch (e) {
        return fail((e as Error).message);
      }
      if (!fs.existsSync(sourceFilePath)) {
        const draftSource = path.join(dir, `draft.${source_locale}.yml`);
        if (!fs.existsSync(draftSource)) {
          return fail(`Source locale '${source_locale}' not found for page '${slug}'`);
        }
      }

      const liveTargetPath = path.join(dir, `${target_locale}.yml`);
      const targetFileName = `${variantSlug}.${target_locale}.yml`;
      const targetFilePath = path.join(dir, targetFileName);
      try { assertWithinBase(targetFilePath, contentPath); } catch (e) {
        return fail((e as Error).message);
      }

      let reason = "variant_locale_write";
      let autoConverted = false;
      let seededFromLive = false;

      const liveExists = fs.existsSync(liveTargetPath);
      let liveNonEmpty = false;
      if (liveExists) {
        if (
          isEmptyDetachedLocaleEntry({
            contentType: resolved.contentType,
            slug,
            locale: target_locale,
            contentRoot: contentPath,
            ci: contentIndex,
          })
        ) {
          liveNonEmpty = false;
        } else {
          try {
            const mergedLive = contentIndex.loadMergedContent(resolved.contentType, slug, target_locale);
            liveNonEmpty = !isEmptyLocaleContent((mergedLive?.data ?? {}) as Record<string, unknown>);
          } catch {
            liveNonEmpty = true;
          }
        }
      }

      if (!liveNonEmpty && liveExists) {
        const converted = convertEmptyLiveLocaleToDraft({
          contentType: resolved.contentType,
          slug,
          locale: target_locale,
          contentRoot: contentPath,
          ci: contentIndex,
          author: "mcp-translate_entry",
          variantSlug,
        });
        autoConverted = !!converted;
        reason = converted ? "empty_live_converted_to_variant" : "new_locale_starts_as_variant";
      } else if (!liveExists) {
        reason = "new_locale_starts_as_variant";
      } else {
        reason = "variant_over_existing_live";
      }

      {
        const agenticGate = await runAgenticWriteGate({
          mcpToken,
          contentType: resolved.contentType,
          slug,
          locale: target_locale,
          variant: variantSlug,
          intent: "draft",
          domain,
          site,
        });
        if ("deny" in agenticGate) return agenticGate.deny;
        if (agenticGate.shouldRefreshClaim) {
          await refreshAgenticClaimAfterLiveWrite({
            mcpToken,
            contentType: resolved.contentType,
            slug,
            locale: target_locale,
            domain,
          });
        }
      }

      const targetRelPath = `${contentFolder}/${ctDir}/${slug}/${targetFileName}`;
      const versioningRelPath = `${contentFolder}/${ctDir}/${slug}/versioning.yml`;
      const versioningPath = path.join(dir, "versioning.yml");

      let versioningData: Record<string, { variants?: Array<{ slug: string; allocation: number }> }> | null = null;
      if (fs.existsSync(versioningPath)) {
        try {
          const parsed = safeLoad(fs.readFileSync(versioningPath, "utf-8"));
          if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
            versioningData = parsed as Record<
              string,
              { variants?: Array<{ slug: string; allocation: number }> }
            >;
          }
        } catch {
          versioningData = null;
        }
      }

      const siteHint = site ? { site } : {};
      const fileExistedAtStart = fs.existsSync(targetFilePath);

      if (!fileExistedAtStart) {
        const mayAutoCreate = isDefaultDraftVariant || createVariantFlag === true;
        if (!mayAutoCreate) {
          return actionRequired(
            {
              success: false,
              action_required: "variant_missing",
              code: "variant_missing",
              message:
                `Variant file ${targetFileName} does not exist for ${resolved.contentType}/${slug}. ` +
                "Pass create_variant: true to create it (needs content_create_variant), or pick an existing 0%-traffic variant.",
              contentType: resolved.contentType,
              slug,
              locale: target_locale,
              variant: variantSlug,
            },
            [
              {
                tool: "translate_entry",
                reason: "Retry with create_variant: true to seed this variant from live (if any) then merge the translation",
                args_hint: {
                  slug,
                  contentType: resolved.contentType,
                  source_locale,
                  target_locale,
                  variant: variantSlug,
                  create_variant: true,
                  content,
                  ...(url_slug !== undefined ? { url_slug } : {}),
                  ...siteHint,
                },
                priority: "required",
              },
              {
                tool: "create_variant",
                reason: "Or create the variant first, then retry translate_entry",
                args_hint: {
                  contentType: resolved.contentType,
                  slug,
                  locale: target_locale,
                  variantSlug,
                  ...siteHint,
                },
                priority: "optional",
              },
            ],
          );
        }

        // Non-default variant create needs content_create_variant (no silent fallback to draft).
        if (!isDefaultDraftVariant) {
          if (mcpToken && !(await checkCap(mcpToken, "content_create_variant", resolved.contentType))) {
            return denyResponse("content_create_variant", resolved.contentType);
          }
        }

        if (liveNonEmpty && liveExists) {
          fs.copyFileSync(liveTargetPath, targetFilePath);
          seededFromLive = true;
          reason = "seeded_variant_from_live";
        }
      } else {
        const allocation = readVariantAllocation(versioningData, target_locale, variantSlug);
        if (!variantAllowsTranslateMerge(allocation)) {
          return actionRequired(
            {
              success: false,
              action_required: "variant_has_traffic",
              code: "variant_has_traffic",
              message:
                `Variant "${variantSlug}" for ${target_locale} has ${allocation}% traffic. ` +
                "translate_entry will not overwrite an experiment that is serving visitors. " +
                "Use another variant, set this variant to 0% traffic, or create a new variant.",
              contentType: resolved.contentType,
              slug,
              locale: target_locale,
              variant: variantSlug,
              allocation,
            },
            [
              {
                tool: "translate_entry",
                reason: "Write to a different 0%-traffic variant (create_variant: true if it does not exist yet)",
                args_hint: {
                  slug,
                  contentType: resolved.contentType,
                  source_locale,
                  target_locale,
                  variant: `${variantSlug}-translation`,
                  create_variant: true,
                  content,
                  ...siteHint,
                },
                priority: "required",
              },
              {
                tool: "list_variants",
                reason: "Inspect allocations for this entry",
                args_hint: { contentType: resolved.contentType, slug, ...siteHint },
                priority: "recommended",
              },
            ],
          );
        }
      }

      const existing = fs.existsSync(targetFilePath)
        ? (safeLoad(fs.readFileSync(targetFilePath, "utf-8")) as Record<string, unknown> | null)
        : null;
      const mergeIntoExisting = !!existing;

      const existingLocaleSlug =
        existing && typeof existing.slug === "string" ? existing.slug : null;

      const localeUrlSlug = resolveLocaleUrlSlug({
        urlSlug: url_slug,
        existingSlug: mergeIntoExisting ? existingLocaleSlug : null,
        entryIdentity: slug,
      });

      // One address for every language (/landing/:slug): this language needs a slug no
      // other live language uses, or both share one address and only one can be shown.
      if (isSingleAddressPattern(resolved.config.url_pattern)) {
        const commonPath = path.join(dir, "_common.yml");
        const commonData = fs.existsSync(commonPath)
          ? ((safeLoad(fs.readFileSync(commonPath, "utf-8")) as Record<string, unknown> | null) ?? {})
          : {};
        const commonSlug = typeof commonData.slug === "string" && commonData.slug.trim() ? commonData.slug.trim() : slug;
        const sharedWith = fs
          .readdirSync(dir)
          .filter((f) => /^[a-z]{2}(-[a-z]{2})?\.ya?ml$/.test(f) && f.replace(/\.ya?ml$/, "") !== target_locale)
          .filter((f) => {
            const data = safeLoad(fs.readFileSync(path.join(dir, f), "utf-8")) as Record<string, unknown> | null;
            const own = typeof data?.slug === "string" && data.slug.trim() ? data.slug.trim() : commonSlug;
            return own === localeUrlSlug;
          })
          .map((f) => f.replace(/\.ya?ml$/, ""));
        if (sharedWith.length > 0) {
          const address = (resolved.config.url_pattern?.default ?? "").replace(":slug", localeUrlSlug);
          return actionRequired(
            {
              success: false,
              action_required: "set_locale_url_slug",
              code: "locale_url_slug_conflict",
              message:
                `${address} is already the ${sharedWith.join(", ")} address of this page. One address for every language: ` +
                `the ${target_locale} translation needs its own url_slug. Nothing was written.`,
              details: {
                address,
                locales: [target_locale, ...sharedWith].sort(),
                property_path: "slug",
                file: `${ctDir}/${slug}/${target_locale}.yml`,
              },
              warnings: [
                {
                  code: "locale_url_slug_conflict",
                  message:
                    "Pass url_slug (a word in the target language, not used by another language of this page). The folder name stays the page ID; other languages' addresses do not change.",
                },
              ],
            },
            [
              {
                tool: "translate_entry",
                reason: `Retry with url_slug: the ${target_locale} address word.`,
                priority: "required",
                args_hint: { slug, contentType: resolved.contentType, target_locale, url_slug: `<address-in-${target_locale}>`, ...siteHint },
              },
            ],
          );
        }
      }

      const built = buildTranslateLocaleData({
        mode,
        localeUrlSlug,
        targetLocale: target_locale,
        meta: split.meta,
        sections: split.sections,
        allowedFields,
        existing,
        writeAsDraft: true,
        mergeIntoExisting,
      });
      if (!built.ok) {
        return fail(built.message, { code: built.code, mode, path: `${ctDir}/${slug}/${targetFileName}` });
      }
      const localeData = built.localeData;

      const urlParams = listExtraUrlPatternParams(resolved.config.url_pattern);
      for (const param of urlParams) {
        const paramValue = extractParamSlug(localeData[param]);
        if (paramValue) {
          const peerGate = validateUrlParamPeerValues(
            contentPath,
            resolved.contentType,
            resolved.config,
            { [target_locale]: { [param]: paramValue } },
            confirm_new_values,
          );
          if (peerGate) {
            return actionRequired(
              {
                success: false,
                action_required: "confirm_new_url_param_value",
                code: "confirm_new_url_param_value",
                message:
                  `URL param '${param}' value '${paramValue}' for ${target_locale} is not used by any ${target_locale} peer. ` +
                  "Pick an observed slug for the target locale or get principal approval.",
                ...peerGate,
                contentType: resolved.contentType,
                slug,
              },
              [
                {
                  tool: "translate_entry",
                  reason: "Retry with confirm_new_values: true or a peer URL param for the target locale",
                  args_hint: {
                    slug,
                    contentType: resolved.contentType,
                    source_locale,
                    target_locale,
                    variant: variantSlug,
                    content,
                    confirm_new_values: true,
                    site,
                  },
                  priority: "required",
                },
                {
                  tool: "get_content_type_info",
                  reason: `Inspect observed_values_by_locale.${param}`,
                  args_hint: { contentType: resolved.contentType, site },
                  priority: "recommended",
                },
              ],
            );
          }
        } else if (!mergeIntoExisting) {
          return actionRequired(
            {
              success: false,
              action_required: "missing_url_param_on_translate",
              code: "missing_url_param_on_translate",
              message:
                `Translate to ${target_locale} requires URL param '${param}' on the locale payload. ` +
                "Pick one from observed_values_by_locale for the target locale.",
              param,
              contentType: resolved.contentType,
              slug,
              target_locale,
            },
            [
              {
                tool: "get_content_type_info",
                reason: `Inspect observed_values_by_locale.${param}`,
                args_hint: { contentType: resolved.contentType, site },
                priority: "required",
              },
              {
                tool: "translate_entry",
                reason: `Retry with ${param} on content for the target locale`,
                args_hint: {
                  slug,
                  contentType: resolved.contentType,
                  source_locale,
                  target_locale,
                  variant: variantSlug,
                  content: { ...content, [param]: "…" },
                  site,
                },
                priority: "required",
              },
            ],
          );
        }
      }

      applyEditorialUpdatedAtToData({
        data: localeData,
        previous: existing && typeof existing === "object" ? (existing as Record<string, unknown>) : {},
        operations: operationsFromLocalePayload(localeData),
        contentType: resolved.contentType,
        slug,
        contentRoot: contentPath,
      });
      const intendedContent = safeDump(localeData);

      const commonPath = path.join(dir, "_common.yml");
      const common = fs.existsSync(commonPath)
        ? ((safeLoad(fs.readFileSync(commonPath, "utf-8")) as Record<string, unknown> | null) ?? {})
        : {};

      const warnings: McpWarning[] = [];
      if (rejected.length > 0) {
        warnings.push({
          code: "translate_fields_rejected",
          message: `Ignored disallowed field keys (not in editor/field_mapping safe set): ${rejected.join(", ")}.`,
        });
      }
      if (url_slug !== undefined) {
        warnings.push({
          code: "url_slug_on_draft",
          message:
            `Variant locale slug set to "${localeUrlSlug}". URL uniqueness is validated at promote/publish, not on variant write.`,
        });
      }
      pushSlugLocaleMismatchWarning(warnings, localeUrlSlug, target_locale);
      try {
        const { evaluatePageTextLimitsForSite } = await import("../../server/text-limits.js");
        const merged = { ...common, ...localeData } as Record<string, unknown>;
        warnings.push(
          ...textLimitWarnings(evaluatePageTextLimitsForSite(merged, { contentRoot: contentPath })),
        );
      } catch {
        /* text limits are advisory on translate */
      }
      {
        const missing = draftMissingRequiredWarnings(resolved.config, common, localeData);
        if (missing.length > 0) {
          warnings.push({
            code: "draft_missing_required_fields",
            message:
              `Variant is missing editor.required fields (ok until promote): ${missing.join(", ")}. ` +
              "Values on _common.yml count toward required.",
          });
        }
      }

      if (fs.existsSync(targetFilePath)) {
        const conflictCheck = await checkRemoteConflict(targetRelPath, domain, mcpToken);
        if (conflictCheck.conflict) {
          return conflictError({
            relativePath: targetRelPath,
            remoteContent: conflictCheck.remoteContent,
            intendedContent,
            intendedChange: {
              action: "translate_entry",
              source_locale,
              target_locale,
              mode,
              variant: variantSlug,
            },
          });
        }
      }

      const pausedTranslate = await writePausedResult("translate_entry");
      if (pausedTranslate) return pausedTranslate;

      const isNew = !fileExistedAtStart;
      fs.writeFileSync(targetFilePath, intendedContent, "utf-8");
      const writeEventId = notifyMcpContentWrite(targetFilePath, mcpWriteAuthor(mcpToken));
      void writeEventId;

      ensureDraftVariantInVersioning({
        contentType: resolved.contentType,
        slug,
        locale: target_locale,
        contentRoot: contentPath,
        author: "mcp-translate_entry",
        variantSlug,
      });

      {
        const { recordDraftBase, recordTranslationSource } = await import("../../server/versioning/draft-base.js");
        const draftRef = { contentType: resolved.contentType, slug, locale: target_locale, variant: variantSlug, contentRoot: contentPath };
        if (isNew) recordDraftBase(draftRef, { author: mcpWriteAuthor(mcpToken), skipMark: true });
        if (recordTranslationSource(draftRef, source_locale, { author: mcpWriteAuthor(mcpToken), skipMark: true })) {
          warnings.push({
            code: "translation_source_recorded",
            message: `Recorded ${source_locale} as the translation source. If live ${source_locale}.yml changes before publish, promote/publish returns translation_source_changed and proposals go context_stale.`,
          });
        }
      }

      const commitPaths = [targetRelPath, versioningRelPath];
      const commitMsg = `Draft translate ${resolved.contentType}/${slug} → ${variantSlug}.${target_locale}`;
      const [commitResult] = await Promise.all([
        callCommitFilesApi(commitPaths, commitMsg, mcpToken, domain),
        callRefreshCacheApi(resolved.contentType, domain),
      ]);

      const ghWarning = githubCommitWarning(commitResult);
      if (ghWarning) warnings.push(ghWarning);
      if (mode === "attached_fields") {
        warnings.push({
          code: "attached_shell_unchanged",
          message:
            "Entry remains attached. Shell still comes from template.{locale}.yml; this write did not bake or detach.",
        });
      }
      warnings.push({
        code: "translation_not_public",
        message:
          `${targetFileName} is not in listings/sitemap/hreflang until promote_variant or publish_draft. ` +
          `Did not modify live ${target_locale}.yml.`,
      });
      if (mode === "detached_sections") {
        warnings.push({
          code: "empty_locale_blocked_on_promote",
          message: "Promote/publish fails if the detached locale would still be empty (no sections and no content).",
        });
      }
      if (autoConverted) {
        warnings.push({
          code: "empty_live_auto_converted",
          message: `Empty live ${target_locale}.yml was moved to ${targetFileName} before writing the translation.`,
        });
      }
      if (seededFromLive) {
        warnings.push({
          code: "variant_seeded_from_live",
          message:
            `Created ${targetFileName} by copying live ${target_locale}.yml, then applied the translation merge. Live file unchanged.`,
        });
      }
      if (built.merge) {
        warnings.push({
          code: "locale_merged",
          message: `Merged into existing ${targetFileName}; unrelated keys and preserved sections were kept where applicable.`,
        });
      }

      const next_actions: NextAction[] = [
        {
          tool: "get_entry_content",
          reason: "Inspect the variant translation",
          args_hint: {
            slug,
            contentType: resolved.contentType,
            locale: target_locale,
            variant: variantSlug,
            ...siteHint,
          },
          priority: "recommended",
        },
        {
          tool: "run_entry_diagnostics",
          reason: "Validate before going live (one slug → job_id; poll get_diagnostics_job)",
          args_hint: { slugs: [slug], freshness: "hard", confirm: true, ...siteHint },
          priority: "recommended",
        },
        {
          tool: "promote_variant",
          reason:
            "Make this locale live when ready (confirm with user). Use publish_draft if the entry has no live locales yet. " +
            "Agentic roles: prefer propose_change with promote_on_apply.",
          args_hint: {
            contentType: resolved.contentType,
            slug,
            locale: target_locale,
            variantSlug,
            ...siteHint,
          },
          priority: "optional",
        },
      ];

      if (!assessSlugLocaleMatch(localeUrlSlug, target_locale).ok) {
        next_actions.push({
          tool: "update_fields",
          priority: "optional",
          reason: "Set a locale-fitting public URL slug on this variant if the mismatch was unintentional.",
          args_hint: {
            contentType: resolved.contentType,
            slug,
            locale: target_locale,
            variant: variantSlug,
            updates: [{ field_path: "slug", value: "…" }],
            ...siteHint,
          },
        });
      }

      const sectionsArr = Array.isArray(localeData.sections) ? localeData.sections : [];
      return ok(
        {
          message: `Draft translation ${isNew ? "created" : "updated"} at ${resolved.contentType}/${slug}/${targetFileName}`,
          slug,
          locale_url_slug: localeUrlSlug,
          contentType: resolved.contentType,
          source_locale,
          target_locale,
          variant: variantSlug,
          mode,
          created: isNew,
          live: false,
          layer: "draft_locale",
          reason,
          merge: built.merge,
          sectionsCount: sectionsArr.length,
          metaKeys: localeData.meta && typeof localeData.meta === "object"
            ? Object.keys(localeData.meta as object)
            : [],
          ...(commitResult.queued ? { queued: true } : {}),
          ...(commitResult.commitSha ? { commitSha: commitResult.commitSha } : {}),
          ...wrotePayload({
            layer: "variant",
            contentType: resolved.contentType,
            path: `${ctDir}/${slug}/${targetFileName}`,
            locale: target_locale,
            slug,
          }),
        },
        {
          warnings,
          next_actions,
          side_effects: [{
            kind: "wrote_draft_locale",
            summary:
              `Wrote ${targetFileName} + versioning 0%; did not modify live ${target_locale}.yml`,
            paths: [`${ctDir}/${slug}/${targetFileName}`, `${ctDir}/${slug}/versioning.yml`],
          }],
        },
      );
    }
  );

  // set_entry_attachment — detach / reattach shared-layout shell ownership
  mcp.tool(
    "set_entry_attachment",
    "Change whether a shared-layout entry owns its page shell.\n\n" +
    'action "detach": bake template.{locale}.yml into every existing live {locale}.yml and set detached: true. ' +
    "Does not invent missing sibling locales. Not required for field translation (use translate_entry while attached) " +
    "or local section overlays (layout_target: entry).\n\n" +
    'action "reattach": strip entry sections/layout, clear detached, delete entry versioning/variants (lossy). ' +
    "Field data kept.\n\n" +
    "confirm omitted or false → preview only (action_required). confirm: true → execute. Cap: content_edit_structure.\n" +
    GITHUB_COMMIT_TOOL_BLURB,
    {
      contentType: z.string().describe("Shared-layout content type, e.g. 'blog' or 'authors'"),
      slug: z.string().describe("Entry slug"),
      action: z.enum(["detach", "reattach"]).describe('detach = bake shell onto entry; reattach = return to shared single template'),
      confirm: z.boolean().optional().describe("Must be true to execute; omit or false returns a confirm_* preview"),
      locale: z.string().optional().describe("Locale for reattach loss preview (default en)"),
      ...requiredAgentSessionIdField,
      site: z.string().optional().describe(SITE_PARAM_DESC),
    },
    async ({ contentType, slug, action, confirm, locale, agent_session_id, site }) => {
      void agent_session_id;
      const siteResult = resolveSiteContext(site);
      if (!siteResult.ok) {
        return siteFailResult(siteResult.error, "set_entry_attachment", {
          contentType, slug, action, confirm, locale,
        });
      }
      const { contentPath, contentFolder, domain } = siteResult;
      const previewLocale = locale || "en";
      try {
        assertSafeSegment(contentType, "contentType");
        assertSafeSegment(slug, "slug");
        assertSafeLocale(previewLocale);
      } catch (e) {
        return fail((e as Error).message);
      }

      if (mcpToken) {
        if (!await checkCap(mcpToken, "content_edit_structure", contentType)) {
          return denyResponse("content_edit_structure", contentType);
        }
      }

      {
        const agenticGate = await runAgenticWriteGate({
          mcpToken,
          contentType,
          slug,
          locale: previewLocale,
          intent: "live",
          domain,
          site,
        });
        if ("deny" in agenticGate) return agenticGate.deny;
        if (agenticGate.shouldRefreshClaim) {
          await refreshAgenticClaimAfterLiveWrite({
            mcpToken,
            contentType,
            slug,
            locale: previewLocale,
            domain,
          });
        }
      }

      const { isEntryDetached, isSharedLayoutType } = await import("../../server/shared-layout-entry.js");
      const {
        detachEntry,
        reattachEntry,
        getReattachSectionLossPreview,
        ReattachRequiredFieldsError,
      } = await import("../../server/shared-layout-detach.js");

      if (!isSharedLayoutType(contentType, contentPath)) {
        return fail(
          `Content type "${contentType}" is not a shared-layout type. set_entry_attachment only applies to single_template / DB shared-layout types.`,
          { code: "not_shared_layout", contentType, slug },
        );
      }

      const configs = loadContentTypes(contentPath);
      const config = configs[contentType];
      if (!config) return fail(`Unknown contentType '${contentType}'`);
      const ctDir = getDirectory(contentType, config);
      const entryDir = path.join(contentPath, ctDir, slug);
      const siteHint = site ? { site } : {};
      const author = mcpToken ? getTokenUsername(mcpToken) : "mcp-set_entry_attachment";

      if (action === "detach") {
        if (isEntryDetached(contentType, slug, contentPath)) {
          return fail(`Entry "${slug}" is already detached.`, {
            code: "already_detached",
            contentType,
            slug,
          });
        }
        const liveLocales = listLiveLocaleFiles(entryDir, (p) => fs.readdirSync(p));
        if (liveLocales.length === 0) {
          return fail(
            `Cannot detach "${slug}": no live locale files found. Create a locale file first, then detach.`,
            { code: "no_live_locales", contentType, slug },
          );
        }

        if (confirm !== true) {
          return actionRequired(
            {
              success: false,
              action_required: "confirm_detach",
              code: "confirm_detach",
              message:
                `Detach will bake template.{locale}.yml into these live locale files: ${liveLocales.join(", ")}. ` +
                "Sets detached: true on _common.yml. Does not invent missing locales. " +
                "Not needed for field translation (translate_entry while attached) or layout_target: entry overlays.",
              contentType,
              slug,
              locales_to_bake: liveLocales,
              warnings: [
                {
                  code: "detach_no_invent_locales",
                  message: "Only existing live {locale}.yml files are baked; missing siblings are not created.",
                },
                {
                  code: "detach_not_for_field_translate",
                  message: "Use translate_entry with locale fields while attached for translations; detach only for a custom shell.",
                },
              ],
            },
            [
              {
                tool: "set_entry_attachment",
                reason: "Re-call with confirm: true to execute detach",
                args_hint: { contentType, slug, action: "detach", confirm: true, ...siteHint },
                priority: "required",
              },
            ],
          );
        }

        try {
          const result = detachEntry({
            contentType,
            slug,
            contentRoot: contentPath,
            author,
            // 9C: always all live locales — do not pass a subset
          });
          const relPaths = result.filesWritten.map((abs) => {
            const normalized = abs.replace(/\\/g, "/");
            const idx = normalized.indexOf(`${contentFolder}/`);
            if (idx >= 0) return normalized.slice(idx);
            // fallback: contentFolder/ctDir/slug/file
            return `${contentFolder}/${path.relative(contentPath, abs).replace(/\\/g, "/")}`;
          });
          const commitMsg = `Detach ${contentType}/${slug} from shared layout`;
          const [commitResult] = await Promise.all([
            callCommitFilesApi(relPaths, commitMsg, mcpToken, domain),
            callRefreshCacheApi(contentType, domain),
          ]);
          const warnings: McpWarning[] = [
            {
              code: "detach_no_invent_locales",
              message: "Only existing live locales were baked; missing siblings were not created.",
            },
            {
              code: "detach_shell_owned",
              message:
                "Entry now owns its shell. Shared template.* changes no longer apply. " +
                "translate_entry uses detached_sections mode. Section overlays previously used layout_target: entry — prefer entry-owned section tools now.",
            },
          ];
          const ghWarning = githubCommitWarning(commitResult);
          if (ghWarning) warnings.push(ghWarning);
          return ok(
            {
              message: `Detached ${contentType}/${slug}`,
              contentType,
              slug,
              action: "detach",
              detached: true,
              locales: result.locales,
              paths: relPaths,
              ...(commitResult.queued ? { queued: true } : {}),
              ...(commitResult.commitSha
                ? { commitSha: commitResult.commitSha, commitShas: [commitResult.commitSha] }
                : {}),
            },
            {
              warnings,
              next_actions: [
                {
                  tool: "get_entry_content",
                  reason: "Inspect baked sections on a live locale",
                  args_hint: {
                    contentType,
                    slug,
                    locale: result.locales[0] || "en",
                    ...siteHint,
                  },
                  priority: "recommended",
                },
              ],
              side_effects: [
                {
                  kind: "detached_entry",
                  summary: `Set detached: true; baked locales: ${result.locales.join(", ")}`,
                },
              ],
            },
          );
        } catch (e) {
          return fail((e as Error).message, { code: "detach_failed", contentType, slug });
        }
      }

      // reattach
      if (!isEntryDetached(contentType, slug, contentPath)) {
        return fail(`Entry "${slug}" is not detached.`, {
          code: "not_detached",
          contentType,
          slug,
        });
      }

      const preview = getReattachSectionLossPreview({
        contentType,
        slug,
        locale: previewLocale,
        contentRoot: contentPath,
      });

      if (confirm !== true) {
        return actionRequired(
          {
            success: false,
            action_required: "confirm_reattach",
            code: "confirm_reattach",
            message:
              "Reattach strips entry sections/layout, clears detached, and deletes entry versioning.yml + variant files " +
              "(including draft.{locale}.yml). Field/mapping data on locale and _common is kept. Shell returns to template.{locale}.yml.",
            contentType,
            slug,
            locale: previewLocale,
            sectionsThatWillBeLost: preview.sectionsThatWillBeLost,
            variantsThatWillBeLost: preview.variantsThatWillBeLost,
            hasLayoutOverride: preview.hasLayoutOverride,
            warnings: [
              {
                code: "reattach_lossy_structure",
                message:
                  "Custom sections, layout overrides, and draft/variant files listed in the preview will be permanently removed.",
              },
            ],
          },
          [
            {
              tool: "set_entry_attachment",
              reason: "Re-call with confirm: true after reviewing loss preview",
              args_hint: {
                contentType,
                slug,
                action: "reattach",
                confirm: true,
                locale: previewLocale,
                ...siteHint,
              },
              priority: "required",
            },
          ],
        );
      }

      try {
        const result = reattachEntry({
          contentType,
          slug,
          contentRoot: contentPath,
          author,
          confirm: true,
        });
        const relPaths = result.filesModified.map((abs) => {
          const normalized = abs.replace(/\\/g, "/");
          const idx = normalized.indexOf(`${contentFolder}/`);
          if (idx >= 0) return normalized.slice(idx);
          return `${contentFolder}/${path.relative(contentPath, abs).replace(/\\/g, "/")}`;
        });
        const commitMsg = `Reattach ${contentType}/${slug} to shared layout`;
        const [commitResult] = await Promise.all([
          callCommitFilesApi(relPaths, commitMsg, mcpToken, domain),
          callRefreshCacheApi(contentType, domain),
        ]);
        const warnings: McpWarning[] = [
          {
            code: "reattach_shell_shared",
            message:
              "Entry is attached again. Shell comes from template.{locale}.yml. translate_entry uses attached_fields mode.",
          },
        ];
        if (result.hadTrafficVariants) {
          warnings.push({
            code: "reattach_had_traffic_variants",
            message: "Entry had traffic-allocated variants that were removed on reattach.",
          });
        }
        const ghWarning = githubCommitWarning(commitResult);
        if (ghWarning) warnings.push(ghWarning);
        return ok(
          {
            message: `Reattached ${contentType}/${slug}`,
            contentType,
            slug,
            action: "reattach",
            detached: false,
            hadTrafficVariants: result.hadTrafficVariants,
            paths: relPaths,
            ...(commitResult.queued ? { queued: true } : {}),
            ...(commitResult.commitSha
              ? { commitSha: commitResult.commitSha, commitShas: [commitResult.commitSha] }
              : {}),
          },
          {
            warnings,
            next_actions: [
              {
                tool: "get_entry_content",
                reason: "Confirm fields remain and shell comes from shared single",
                args_hint: { contentType, slug, locale: previewLocale, ...siteHint },
                priority: "recommended",
              },
            ],
            side_effects: [
              {
                kind: "reattached_entry",
                summary: "Cleared detached; stripped structure; removed entry versioning/variants",
              },
            ],
          },
        );
      } catch (e) {
        if (e instanceof ReattachRequiredFieldsError) {
          const missing = e.missing_fields;
          const locales = Object.keys(e.per_locale).filter(
            (loc) => (e.per_locale[loc] || []).length > 0,
          );
          return actionRequired(
            {
              success: false,
              action_required: "fix_reattach_required_fields",
              code: e.code,
              message: e.message,
              contentType,
              slug,
              missing_fields: missing,
              per_locale: e.per_locale,
              warnings: [
                {
                  code: "reattach_does_not_seed_fields",
                  message:
                    "Reattach does not invent call_to_action / faq_entries / content from detached sections. Set Fields on each live locale first.",
                },
              ],
            },
            [
              {
                tool: "update_fields",
                reason:
                  "Fill attached-required fields on each failing live locale (see missing_fields), then retry set_entry_attachment",
                args_hint: {
                  contentType,
                  slug,
                  locale: locales[0] || previewLocale,
                  confirm_live_edit: true,
                  updates: missing
                    .map((m) => {
                      const parts = m.split(".");
                      const locale = parts[0];
                      const fieldPath = parts.slice(1).join(".");
                      const topField = fieldPath.split(".")[0] || fieldPath;
                      return {
                        field_path: topField,
                        value: `<non-empty schema-valid value for ${fieldPath} on locale ${locale}>`,
                      };
                    })
                    .filter(
                      (u, i, arr) =>
                        arr.findIndex((x) => x.field_path === u.field_path) === i,
                    ),
                  ...siteHint,
                },
                priority: "required" as const,
              },
              {
                tool: "set_entry_attachment",
                reason: "Retry reattach after Fields are filled",
                args_hint: {
                  contentType,
                  slug,
                  action: "reattach",
                  confirm: true,
                  locale: previewLocale,
                  ...siteHint,
                },
                priority: "required" as const,
              },
            ],
          );
        }
        return fail((e as Error).message, { code: "reattach_failed", contentType, slug });
      }
    },
  );

  mcp.tool(
    "get_section_bindings",
    "Read-only: look up the section-binding group for a section by contentType, slug, and sectionIndex. " +
    "Returns { group: null } when the section is not bound, or the enriched binding group with members. " +
    "Use after structural edits or update_fields when you need membership context. " +
    "Does not mutate content — binding content sync happens on live update_fields (single-section). Requires content_view.",
    {
      contentType: z.string().describe("Content type, e.g. 'page' or 'program'"),
      slug: z.string().describe("Page slug"),
      sectionIndex: z.number().int().describe("0-based section index on the page"),
      locale: z.string().default("en").describe("Locale code, e.g. 'en' or 'es'"),
      site: z.string().optional().describe(SITE_PARAM_DESC),
    },
    async ({ contentType, slug, sectionIndex, locale, site }) => {
      const viewDenied = await denyUnlessContentView(mcpToken, contentType, grants);
      if (viewDenied) return viewDenied;
      const siteResult = resolveSiteContext(site);
      if (!siteResult.ok) return siteFailResult(siteResult.error);
      const { domain } = siteResult;
      try {
        assertSafeSegment(contentType, "contentType");
        assertSafeSegment(slug, "slug");
        assertSafeLocale(locale);
      } catch (e) {
        return fail((e as Error).message);
      }

      try {
        const params = new URLSearchParams({
          contentType,
          slug,
          sectionIndex: String(sectionIndex),
          locale,
        });
        const url = `http://127.0.0.1:${MAIN_SERVER_PORT}/api/bindings/section?${params}`;
        const res = await fetch(url, { headers: internalHeaders(mcpToken, { site: domain }) });
        const data = await res.json() as Record<string, unknown>;
        if (!res.ok) {
          return fail((data.error as string) || `Server error: ${res.status}`);
        }
        return ok(
          { contentType, slug, sectionIndex, locale, ...data },
          { warnings: [], next_actions: [] },
        );
      } catch (e) {
        return fail(`Failed to fetch section bindings: ${(e as Error).message}`);
      }
    }
  );

  // delete_entries — bulk YAML entry delete with relation cascade (authors → blog.authors)
  mcp.tool(
    "delete_entries",
    "Best-effort bulk delete of static content-type entries. Without confirm:true returns preview " +
    "(dependents, needs_reassignment, blocked protected slugs). For authors, removing the last " +
    "pointer from blog.authors requires reassignments (map blogSlug → authorSlug[]); defaults to " +
    "4geeks-academy. Deleted URLs 404 unless redirect_to is set. Preview lists ads (Meta/Google) per slug " +
    "(preview.ads_by_slug) and slugs live 24h or more (preview.redirect_required_slugs): those need redirect_to / " +
    "redirect_to_by_slug or no_redirect_reason, else redirect_destination_required (nothing deleted). " +
    MULTI_SITE_TOOL_BLURB,
    {
      contentType: z.string().describe("Content type key, e.g. authors"),
      slugs: z.array(z.string()).min(1).describe("Entry slugs to delete"),
      confirm: z.boolean().optional().describe("Must be true to perform delete"),
      reassignments: z
        .record(z.array(z.string()))
        .optional()
        .describe("When last author would be cleared: blogSlug → replacement author slug[]"),
      redirect_to: z
        .object({ content_type: z.string().optional(), slug: z.string() })
        .optional()
        .describe(
          "Page to send visitors of every deleted slug to. Each deleted locale's URL (and that locale's own meta.redirects) is added to the destination's same-locale file meta.redirects; refused (nothing deleted) when the destination lacks a locale (redirect_destination_missing_locale) or an address already redirects elsewhere (redirect_conflict). content_type defaults to contentType.",
        ),
      redirect_to_by_slug: z
        .record(z.object({ content_type: z.string().optional(), slug: z.string() }))
        .optional()
        .describe("Per-slug destination (overrides redirect_to for that slug)."),
      no_redirect_reason: z
        .string()
        .optional()
        .describe("Why pages live 24h or more get no redirect (min 10 chars). Use only when no page fits; their URLs will 404."),
      report: z
        .string()
        .describe(AGENT_REPORT_MUTATE_DESC),
      agent_session_id: z
        .string()
        .describe("Required. From agent_session start."),
      site: z.string().optional().describe(SITE_PARAM_DESC),
    },
    async ({ contentType, slugs, confirm, reassignments, redirect_to, redirect_to_by_slug, no_redirect_reason, report, agent_session_id, site }) => {
      const trimmedReport = typeof report === "string" ? report.trim() : "";
      const toServerDest = (d: { content_type?: string; slug: string }) => ({ contentType: d.content_type || contentType, slug: d.slug });
      const redirectBody = {
        ...(redirect_to ? { redirectTo: toServerDest(redirect_to) } : {}),
        ...(redirect_to_by_slug
          ? { redirectToBySlug: Object.fromEntries(Object.entries(redirect_to_by_slug).map(([s, d]) => [s, toServerDest(d)])) }
          : {}),
        ...(no_redirect_reason ? { noRedirectReason: no_redirect_reason } : {}),
      };

      const siteResult = resolveSiteContext(site);
      if (!siteResult.ok) {
        return siteFailResult(siteResult.error, "delete_entries", { contentType, slugs });
      }
      const { domain } = siteResult;
      if (!mcpToken || !(await checkCap(mcpToken, "content_delete_entry", contentType))) {
        return denyResponse("content_delete_entry", contentType);
      }
      for (const s of slugs) {
        const agenticGate = await runAgenticWriteGate({
          mcpToken,
          contentType,
          slug: s,
          locale: "en",
          intent: "live",
          domain,
          site,
        });
        if ("deny" in agenticGate) return agenticGate.deny;
      }
      try {
        const url = `http://127.0.0.1:${MAIN_SERVER_PORT}/api/content/delete-entries`;
        if (confirm === true) {
          const trimmedReport = typeof report === "string" ? report.trim() : "";
          if (trimmedReport.length < 80) {
            return actionRequired(
              {
                success: false,
                action_required: "report_required",
                code: trimmedReport ? "report_too_short" : "report_required",
                message: "report required (min 80 characters) when confirm:true.",
              },
              [],
            );
          }
        }
        const trimmedReport = typeof report === "string" ? report.trim() : "";
        const res = await fetch(url, {
          method: "POST",
          headers: internalHeaders(mcpToken, { agentSessionId: agent_session_id, site: domain }),
          body: JSON.stringify({
            contentType,
            slugs,
            confirm: confirm === true,
            reassignments,
            ...redirectBody,
            ...(trimmedReport ? { report: trimmedReport } : {}),
          }),
        });
        const data = (await res.json()) as Record<string, unknown>;
        if (!res.ok) {
          if (data.code === "redirect_destination_required") {
            const needSlugs = Array.isArray(data.slugs) ? (data.slugs as string[]) : slugs;
            return actionRequired(
              {
                success: false,
                action_required: "redirect_destination_required",
                code: "redirect_destination_required",
                message: (data.error as string) || "Pages live 24h or more need a destination or a reason.",
                slugs: needSlugs,
                ads_by_slug: data.ads_by_slug,
                warnings: [
                  {
                    code: "redirect_destination_required",
                    message:
                      "Nothing was deleted. Prefer redirect_to (a live page on this site that covers the same intent, same locales) so visitors and ads keep landing somewhere; no_redirect_reason (min 10 chars) only when no page fits.",
                  },
                ],
              },
              [
                {
                  tool: "delete_entries",
                  priority: "required",
                  reason: "Re-call with a destination page for these slugs.",
                  args_hint: { contentType, slugs, confirm: true, redirect_to: { slug: "<destination-slug>" }, site },
                },
                {
                  tool: "delete_entries",
                  priority: "optional",
                  reason: "Only if no page fits: delete with an explicit reason (URLs will 404).",
                  args_hint: { contentType, slugs, confirm: true, no_redirect_reason: "<why no destination fits>", site },
                },
              ],
            );
          }
          return fail((data.error as string) || `delete_entries failed: ${res.status}`, {
            details: data,
          });
        }
        const adsBySlug = ((data.preview as Record<string, unknown> | undefined)?.ads_by_slug ?? {}) as Record<
          string,
          AdsOnUrlPayload & { urls?: string[] }
        >;
        const adsWarningsFor = (redirectedSlugs: Set<string>) =>
          Object.entries(adsBySlug).flatMap(([s, a]) =>
            adsOnUrlWarnings(a, "delete", { url: a.urls?.[0] ?? s, redirected: redirectedSlugs.has(s) }).map((w) => ({
              ...w,
              message: `${s}: ${w.message}`,
            })),
          );
        if (confirm !== true) {
          const previewObj = data.preview as Record<string, unknown> | undefined;
          const linkBySlug = previewObj?.link_preview_by_slug as
            | Record<
                string,
                {
                  referrers?: Array<{ entryKey: string }>;
                  suggestions?: string[];
                  indexUpdatedAt?: string | null;
                }
              >
            | undefined;
          const referrersFlat: Array<{ slug: string; entryKey: string }> = [];
          const suggestions: string[] = [];
          if (linkBySlug) {
            for (const [slug, lp] of Object.entries(linkBySlug)) {
              for (const ref of lp.referrers ?? []) {
                referrersFlat.push({ slug, entryKey: ref.entryKey });
              }
              for (const s of lp.suggestions ?? []) {
                if (!suggestions.includes(s)) suggestions.push(s);
              }
            }
          }
          return actionRequired(
            {
              success: false,
              action_required: "confirm_delete",
              message: (data.message as string) || "Pass confirm:true to delete",
              preview: data.preview,
              referrers: referrersFlat,
              suggestions,
              tool: "delete_entries",
              warnings: [
                ...(referrersFlat.length > 0
                  ? [
                      {
                        code: "delete_referrer_links",
                        message: `${referrersFlat.length} CMS entry link(s) may break after delete — update sources or add redirects.`,
                      },
                    ]
                  : []),
                ...adsWarningsFor(new Set()),
              ],
            },
            [
              {
                tool: "delete_entries",
                reason: "Re-call with confirm:true and reassignments if needed",
                args_hint: {
                  contentType,
                  slugs,
                  confirm: true,
                  reassignments: reassignments ?? undefined,
                  site,
                },
                priority: "required",
              },
              {
                tool: "explain_site",
                reason: "Relation + authors delete contract",
                args_hint: { topic: "relation-fields" },
                priority: "recommended",
              },
              ...(referrersFlat.length > 0
                ? [
                    {
                      tool: "run_entry_diagnostics" as const,
                      reason: "Refresh link index after fixing survivor hrefs",
                      args_hint: { scope: "site", validators: ["site-link-index"] },
                      priority: "recommended" as const,
                    },
                  ]
                : []),
            ],
          );
        }
        return ok(
          {
            success: true,
            results: data.results,
            blocked: data.blocked,
            preview: data.preview,
          },
          {
            warnings: [
              {
                code: "best_effort_bulk",
                message: "Best-effort bulk: check results[] per slug.",
              },
              ...adsWarningsFor(
                new Set(
                  (Array.isArray(data.results) ? (data.results as Array<{ slug: string; redirects_added?: unknown[] }>) : [])
                    .filter((r) => (r.redirects_added?.length ?? 0) > 0)
                    .map((r) => r.slug),
                ),
              ),
              {
                code: "listing_vs_page",
                message:
                  "Listings keep author pointers as slug[]; page/SSR hydrate via resolve-relations.",
              },
              {
                code: "protected_default_author",
                message: "Protected default author (4geeks-academy) is never deleted.",
              },
              ...(contentType === "authors"
                ? [
                    {
                      code: "blog_authors_cascade",
                      message:
                        "blog.authors arrays updated on _common.yml; empty posts reassigned (default 4geeks-academy).",
                    },
                  ]
                : [
                    {
                      code: "no_author_cascade",
                      message: "No author cascade for this content type.",
                    },
                  ]),
            ],
            side_effects: [
              {
                kind: "delete_entry_folder",
                summary: redirect_to || redirect_to_by_slug
                  ? `${contentType}/<slug>/ removed; its URLs redirect to the destination (see results[].redirects_added)`
                  : `${contentType}/<slug>/ removed; URL 404s`,
              },
              ...((Array.isArray(data.results) ? (data.results as Array<{ redirects_added?: Array<{ file?: string }> }>) : [])
                .flatMap((r) => r.redirects_added ?? [])
                .some((a) => a.file)
                ? [
                    {
                      kind: "redirects_added_to_destination",
                      summary: "Old URLs appended to the destination's same-locale meta.redirects",
                      paths: Array.from(
                        new Set(
                          (data.results as Array<{ redirects_added?: Array<{ file?: string }> }>)
                            .flatMap((r) => r.redirects_added ?? [])
                            .map((a) => a.file!)
                            .filter(Boolean),
                        ),
                      ),
                    },
                  ]
                : []),
              ...(contentType === "authors"
                ? [
                    {
                      kind: "cascade_blog_authors",
                      summary: "blog/<slug>/_common.yml authors: slug[] updated / reassigned",
                    },
                  ]
                : []),
            ],
            next_actions: [],
          },
        );
      } catch (e) {
        return fail(`delete_entries failed: ${(e as Error).message}`);
      }
    },
  );

  // get_content_type_info
  mcp.tool(
    "get_content_type_info",
    "Describe a content type from content-types.yml: db_backed vs single_template, field_mapping, editor, " +
    "url_pattern, strategy, extra URL params, observed peer values for those params, create_via, layout_owner (type default), body_model, " +
    "and schema_org_requirements with coverage { present, missing_slugs } when declared. " +
    "For editor.type json fields, read editor.<field>.schema (JSON Schema) before writing values via " +
    "update_fields — schema is required and returned again on validation failure. " +
    "Call this before create_entry when unsure how a type works. Requires content_view. " +
    "When coverage shows missing_slugs, fix per entry: run_entry_diagnostics then add_section with a filled leading schema_org " +
    "(ensure_content_type_schema_org is migration/bulk seed only — shells still need real properties). " +
    "When strategy is missing while required fields exist, call update_content_type. " +
    MULTI_SITE_TOOL_BLURB,
    {
      contentType: z.string().describe("Content type key, e.g. 'blog', 'program', 'page', 'lesson'"),
      site: z.string().optional().describe(SITE_PARAM_DESC),
    },
    async ({ contentType, site }) => {
      const viewDenied = await denyUnlessContentView(mcpToken, contentType, grants);
      if (viewDenied) return viewDenied;
      const siteResult = resolveSiteContext(site);
      if (!siteResult.ok) return siteFailResult(siteResult.error, "get_content_type_info", { contentType });
      const { contentPath, domain } = siteResult;
      try {
        assertSafeSegment(contentType, "contentType");
      } catch (e) {
        return fail((e as Error).message);
      }
      const configs = loadContentTypes(contentPath);
      const config = configs[contentType];
      if (!config) {
        return fail(`Unknown contentType '${contentType}'. Known: ${Object.keys(configs).join(", ")}`);
      }
      const urlParams = listExtraUrlPatternParams(config.url_pattern);
      const observed: Record<string, string[]> = {};
      const observedByLocale: Record<string, Record<string, string[]>> = {};
      for (const param of urlParams) {
        observedByLocale[param] = observeParamValuesByLocale(contentPath, contentType, config, param);
        observed[param] = [...new Set(Object.values(observedByLocale[param]).flat())].sort();
      }
      const editor = getEditorConfig(config);
      const relation_fields = Object.entries(editor || {})
        .filter(([, hint]) => hint && (hint as { type?: string }).type === "relation")
        .map(([field, hint]) => {
          const h = hint as {
            source?: string;
            value?: string;
            label?: string;
            multiple?: boolean;
            required?: boolean | "attached";
            description?: string;
            type?: string;
          };
          const system_hints = buildEditorSystemHints(field, h as Parameters<typeof buildEditorSystemHints>[1]);
          return {
            field,
            source: h.source || null,
            value: h.value || "slug",
            label: h.label || "name",
            multiple: !!h.multiple,
            required: h.required === true || h.required === "attached" ? h.required : false,
            description: h.description || null,
            fill_intent: (hint as { fill_intent?: unknown }).fill_intent ?? null,
            system_hints: system_hints ?? [],
            storage_note:
              "Static types: relation values write to _common.yml. Pointers only (string|string[]); never Person JSON.",
            resolve_note:
              "Listings keep pointers; page/SSR hydrate via server/resolve-relations.ts",
          };
        });
      const createVia = createViaForConfig(config);
      const next_actions: NextAction[] = [];
      if (createVia === "create_entry" && isSharedLayoutConfig(config) && !isDbBacked(config)) {
        next_actions.push({
          tool: "propose_change",
          reason:
            "New attached post: file kind idea with related_entries (slug required; the folder need not exist). After accept, field edits with implements_proposal_id, review_situations [\"new_public_content\"], and no variant. Apply creates the files and does not change the shared template.",
          args_hint: {
            kind: "idea",
            related_entries: [{ contentType, slug: "new-slug", locale: "en" }],
            site,
          },
          priority: "recommended",
        });
        next_actions.push({
          tool: "create_entry",
          reason:
            "Staff/live path only. Writes the post immediately. Not available on specialist connectors — prefer the idea, then field edits.",
          args_hint: { contentType, site },
          priority: "optional",
        });
      } else if (createVia === "create_entry") {
        next_actions.push({
          tool: "create_entry",
          reason: "Create a new entry of this type (pass site in multi-site)",
          args_hint: { contentType, site },
          priority: "optional",
        });
      }
      if (isSharedLayoutConfig(config)) {
        next_actions.push({
          tool: "explain_site",
          reason: "Read shared-layout playbook",
          args_hint: { topic: "shared-layout" },
          priority: "recommended",
        });
      }

      const requiredModes = editorRequiredModes(config);
      const hasRequiredField = Object.values(requiredModes).some(
        (m) => m === true || m === "attached",
      );
      const strategyRaw = (config as { strategy?: unknown }).strategy ?? null;
      const strategyParsed = parseContentTypeStrategy(strategyRaw);
      const strategy_valid = strategyParsed !== null;
      if (hasRequiredField && !strategy_valid) {
        next_actions.push({
          tool: "update_content_type",
          reason:
            "Type has required fields but strategy is missing/invalid — set strategy.purpose before editing required fields",
          args_hint: { contentType, site, strategy: { purpose: "…" } },
          priority: "required",
        });
      }

      next_actions.push({
        tool: "update_content_type",
        reason:
          "Add/update/remove one schema field via field_action (preview then confirm:true). Requires content_types_manage.",
        args_hint: { contentType, site, field_action: "add", field_key: "…" },
        priority: "optional",
      });

      const schema_org_requirements = Array.isArray(
        (config as { schema_org_requirements?: Array<{ schema_type: string }> }).schema_org_requirements,
      )
        ? (config as { schema_org_requirements: Array<{ schema_type: string }> }).schema_org_requirements
        : [];

      let schema_org_coverage: Array<Record<string, unknown>> = [];
      if (schema_org_requirements.length > 0) {
        try {
          const res = await fetch(
            `http://127.0.0.1:${MAIN_SERVER_PORT}/api/content-types/${encodeURIComponent(contentType)}/schema-org-coverage`,
          );
          if (res.ok) {
            const data = (await res.json()) as { coverage?: Array<Record<string, unknown>> };
            schema_org_coverage = Array.isArray(data.coverage) ? data.coverage : [];
          }
        } catch {
          // Fall back to local helper when main server is down
          try {
            const { getSchemaOrgRequirementCoverage } = await import(
              "../../server/schema-org-requirements.js"
            );
            schema_org_coverage = schema_org_requirements.map((r) =>
              getSchemaOrgRequirementCoverage(contentType, r.schema_type, contentPath),
            );
          } catch {
            schema_org_coverage = [];
          }
        }
        const missing = schema_org_coverage.flatMap((c) =>
          Array.isArray(c.missing_slugs) ? (c.missing_slugs as string[]) : [],
        );
        if (missing.length > 0) {
          next_actions.push({
            tool: "run_entry_diagnostics",
            reason:
              "Confirm SCHEMA_ORG_CONTENT_TYPE_REQUIREMENT on missing_slugs, then add_section with a filled leading schema_org per entry. " +
              "ensure_content_type_schema_org is migration/bulk seed only.",
            args_hint: {
              contentType,
              slug: missing[0],
              site,
            },
            priority: "recommended",
          });
        }
      }

      return {
        content: [{
          type: "text",
          text: JSON.stringify({
            contentType,
            directory: getDirectory(contentType, config),
            db_backed: isDbBacked(config),
            single_template: !!config.single_template,
            shared_layout: isSharedLayoutConfig(config),
            url_pattern: config.url_pattern ?? null,
            url_params: urlParams,
            field_mapping: config.field_mapping ?? null,
            editor,
            editor_required_modes: editorRequiredModes(config),
            strategy: strategyParsed,
            strategy_valid,
            strategy_note:
              "Type-level purpose/constraints for staff/agents. Context only for field fill_intent — does not replace per-field briefs. " +
              "Any editor.required true|attached requires a valid strategy (non-empty purpose). " +
              "Clear rejected while required fields remain (code: missing_strategy). " +
              "Not insights_intent. Patch via update_content_type (strategy-only call, separate from field_action).",
            ads_optimized: config.ads?.optimize === true,
            ads_optimized_note:
              "Staff-only toggle (content type dashboard → Optimize for ads; content-types.yml ads.optimize). update_content_type does not set it. " +
              "When true, pages of this type: load Tag Manager on page open; count as consented on landing in notice countries (ask countries unchanged); " +
              "use the site's own anonymous visit counts (data/<site>/visits.db, no cookies) for page stats and get_analytics_report page_detail instead of GA4. " +
              "Does not change page content, the Ads report, or Google Ads / Meta conversions.",
            form_location: (config as { forms?: { location?: { entry_field?: string; autodetect?: boolean } } }).forms?.location
              ? {
                  entry_field:
                    (config as { forms?: { location?: { entry_field?: string } } }).forms!.location!.entry_field ?? null,
                  autodetect:
                    (config as { forms?: { location?: { autodetect?: boolean } } }).forms!.location!.autodetect !== false,
                }
              : null,
            form_location_note:
              "Staff-only (content type dashboard → Form location; content-types.yml forms.location). update_content_type does not set it. " +
              "Lead form location order: the form's fields.location (default = one location, allowed = several; visible = visitor picks), " +
              "then the page field entry_field (relation to location, page-level → _common.yml), then visitor detection only when autodetect is true. " +
              "autodetect false: saves touching a form or the page field, and publish/promote, fail with code form_location_missing until the form or page sets a location. " +
              "Wrong slugs fail with form_location_unknown. Prefer update_fields on the page field; set fields.location on a form only when that form must differ (per language file).",
            field_patch_note:
              "Schema fields: MCP update_content_type with field_action add|update|remove (one field per call). " +
              "Preview (omit confirm) then confirm:true after principal approval. " +
              "Static add defaults identity mapping; DB add requires field_mapping. " +
              "remove blocked while field is in indexes or unique_fields. " +
              "Does not backfill entry values — use update_fields after add.",
            fill_intent_goal_presets: FILL_INTENT_GOAL_PRESET_OPTIONS.map((o) => ({
              value: o.value,
              title: o.title,
              description: o.description,
            })),
            fill_intent_note:
              "Every editor.required true|attached field must have fill_intent { goal (open string), purpose, constraints? }. " +
              "Presets are suggestions only (use value as goal; title/description are staff/agent hints); custom goals allowed. " +
              "Read purpose before update_fields on required fields. Prefer fill_intent.purpose over editor.*.description " +
              "(Description is no longer edited in Field Settings and is cleared on Apply; legacy keys may remain until then). " +
              "Content type must also have strategy.purpose (see strategy / update_content_type).",
            relation_fields,
            deprecated_fields: Object.entries(
              listDeprecatedFields(editor as Record<string, { deprecated?: unknown }> | undefined),
            ).map(([field, cfg]) => ({
              field,
              replaced_by: cfg.replaced_by,
              reason: cfg.reason ?? null,
              since: cfg.since ?? null,
            })),
            deprecated_fields_note:
              "Do not write deprecated fields on new entries — use replaced_by (null = no replacement; leave empty). " +
              "Entries whose live _common.yml / {locale}.yml already store a value keep it and may edit it; others fail with code deprecated_field. " +
              "Clearing is always allowed. field_mapping defaults still render; DB-backed column values are never blocked (only field_overrides). " +
              "Avoid new {{ entry.<field> }} / {{ single.<field> }} refs (warning deprecated_template_ref).",
            protected_slugs: (config as { protected_slugs?: string[] }).protected_slugs ?? [],
            indexes: config.indexes ?? [],
            observed_values: observed,
            observed_values_by_locale: observedByLocale,
            observed_values_note:
              "For URL pattern params, use observed_values_by_locale — pick a slug from the target locale list, not the flat union.",
            create_via: createVia,
            create_via_note:
              createVia && isSharedLayoutConfig(config) && !isDbBacked(config)
                ? "Specialist agents: propose_change kind idea, then field edits with implements_proposal_id and no variant (the proposal creates the draft). create_entry creates an unpublished draft (one locale) and is not on specialist connectors."
                : createVia && !isSharedLayoutConfig(config)
                  ? "layout_owner entry — specialists: idea → accept → propose_change with implements_proposal_id, no variant, and one full sections update (new page or new language; registry-checked). Use create_entry (YAML) only when not on a specialist connector."
                : createVia
                  ? "Use create_entry (YAML). Shared-layout: one locale, sections []."
                  : "Database-backed — create_entry cannot create rows; use DB/admin path.",
            ...(createVia && isSharedLayoutConfig(config) && !isDbBacked(config)
              ? {
                  warnings: [
                    {
                      code: "create_entry_specialists_use_proposals",
                      message:
                        "create_entry creates this attached post as an unpublished draft (draft.{locale}.yml, copy fields only) and is not on specialist connectors. Specialists: accepted idea, then propose_change field edits with no variant.",
                    },
                  ],
                }
              : {}),
            layout_owner: isSharedLayoutConfig(config) ? "shared_template" : "entry",
            layout_owner_note:
              "Type default. Per entry: detached entries of shared_template types report entry (get_entry_content). Wins over body_model. " +
              "shared_template = drafts carry fields only (layout in template.{locale}.yml; slug template edits it for every attached entry). " +
              "entry = the entry owns its sections (a new page or language needs one full sections update). Database-backed is creatability, not layout.",
            body_model: bodyModelForConfig(config),
            template_vars_note: templateVarsNoteForBodyModel(bodyModelForConfig(config)),
            ecommerce: ecommerceManager.contentTypeHasEcommerce(contentType)
              ? {
                  enabled: true,
                  system_fields: [PURCHASABLE_FIELD],
                  description:
                    "This type has at least one product in the product index (sidecar _product.yml with purchasable: true). Catalog lead forms should set source.query to purchasable=true unless this is a non-purchasable program page (use source.related_field or query slug=<this>). Confirm subsets with the user. purchasable is computed — do not write it. actively_selling on _product.yml pauses the store; it is not the form filter. source.value_path and source.label_path are required; do not guess them.",
                }
              : {
                  enabled: false,
                  system_fields: [] as string[],
                },
            schema_org_requirements,
            coverage: schema_org_coverage[0]
              ? {
                  schema_type: schema_org_coverage[0].schema_type,
                  present: schema_org_coverage[0].present,
                  total: schema_org_coverage[0].total,
                  missing_slugs: schema_org_coverage[0].missing_slugs,
                }
              : schema_org_requirements.length === 0
                ? null
                : { present: 0, missing_slugs: [], total: 0 },
            coverage_by_schema_type: schema_org_coverage.map((c) => ({
              schema_type: c.schema_type,
              present: c.present,
              total: c.total,
              missing_slugs: c.missing_slugs,
            })),
            next_actions,
          }, null, 2),
        }],
      };
    }
  );

  const fillIntentSchema = z.object({
    goal: z.string(),
    purpose: z.string(),
    constraints: z.array(z.string()).optional(),
  });

  const editorHintSchema = z.object({
    type: z.string().optional(),
    options: z
      .array(z.union([z.string(), z.object({ value: z.string(), label: z.string() })]))
      .optional(),
    populate_options: z.boolean().optional(),
    allow_custom_values: z.boolean().optional(),
    split_comma_values: z.boolean().optional(),
    cache_images: z.boolean().optional(),
    description: z.string().optional(),
    required: z.union([z.boolean(), z.literal("attached")]).optional(),
    fill_intent: fillIntentSchema.optional(),
    schema: z.record(z.unknown()).optional(),
    source: z.string().optional(),
    value: z.string().optional(),
    label: z.string().optional(),
    multiple: z.boolean().optional(),
    deprecated: z
      .union([
        z.object({
          replaced_by: z.string().nullable().optional(),
          reason: z.string().optional(),
          since: z.string().optional(),
        }),
        z.null(),
      ])
      .optional()
      .describe(
        "Retire this field: { replaced_by: '<field>'|null, reason? }. null on update removes deprecation. " +
          "Cannot combine with required. Old entries keep their value; new entries cannot set it.",
      ),
  });

  const fieldMappingEntrySchema = z.union([
    z.string(),
    z.object({
      source: z.string(),
      default: z.union([z.string(), z.null()]),
    }),
  ]);

  // update_content_type — strategy, one field, or shared-layout enable/disable
  mcp.tool(
    "update_content_type",
    "Patch content-types.yml for one content type via the main server config API.\n\n" +
    "Modes (one per call — do not combine):\n" +
    "• strategy — { purpose, constraints? } or null to clear.\n" +
    "• field_action add|update|remove — one schema field at a time (GET-merge-PUT; sibling fields preserved).\n" +
    "• single_template true|false — enable/disable shared layout. Enabling requires template_mode " +
    "keep_existing|from_entry; from_entry needs template_entry_source_slug (and template_entry_source_locale " +
    "when that entry folder has multiple live locales). Replacing a usable template.*.yml needs confirm:true " +
    "(omit confirm first for action_required preview). Writes canonical template.{locale}.yml.\n\n" +
    "Field patches: omit confirm or confirm:false → preview (action_required: confirm_field_change). " +
    "confirm:true → execute (fresh read before write). Preview-first recommended for human approval; confirm:true without preview is allowed.\n\n" +
    "Static types: add defaults identity mapping { source: field_key, default: null }. DB-backed: field_mapping required on add.\n" +
    "Relation editor requires source (content type or database slug); CT/DB name collisions rejected.\n" +
    "required true|attached needs fill_intent + valid type strategy (separate strategy call first).\n" +
    "remove blocked while field_key is in indexes or unique_fields — clear in Content Type manage first.\n" +
    "Deprecate: field_action update + editor.deprecated { replaced_by|null, reason? } (required must be off); " +
    "editor.deprecated null restores. Remove/deprecate blocked while another deprecated field names field_key as replaced_by.\n" +
    "Does not edit entry YAML (except when from_entry bootstraps template.*.yml), run backfill, or schema_org ensure. " +
    "Requires content_types_manage. Call get_content_type_info first. " +
    MULTI_SITE_TOOL_BLURB,
    {
      contentType: z.string().describe("Content type key, e.g. 'blog', 'program', 'location'"),
      strategy: z
        .union([
          z.object({
            purpose: z.string().describe("Non-empty type-level purpose brief"),
            constraints: z.array(z.string()).optional().describe("Optional constraint strings"),
          }),
          z.null(),
        ])
        .optional()
        .describe(
          "Set strategy object, or null to clear. Omit to leave unchanged. Mutually exclusive with field_action / single_template.",
        ),
      field_action: z
        .enum(["add", "update", "remove"])
        .optional()
        .describe("Patch one field on field_mapping/editor. Mutually exclusive with strategy / single_template."),
      field_key: z
        .string()
        .optional()
        .describe("Schema field name, e.g. related_author. Required when field_action is set."),
      field_mapping: fieldMappingEntrySchema
        .optional()
        .describe("Mapping entry for this field only (add/update). DB-backed add requires this."),
      editor: editorHintSchema
        .optional()
        .describe("Editor hint for this field only (add/update). Partial merge on update."),
      single_template: z
        .boolean()
        .optional()
        .describe(
          "Enable (true) or disable (false) shared layout. Mutually exclusive with strategy / field_action.",
        ),
      template_mode: z
        .enum(["keep_existing", "from_entry"])
        .optional()
        .describe(
          "Required when single_template:true enables shared layout. keep_existing needs a usable template.*.yml; from_entry needs template_entry_source_slug.",
        ),
      template_entry_source_slug: z
        .string()
        .optional()
        .describe("Entry folder slug whose sections seed template.{locale}.yml when template_mode is from_entry."),
      template_entry_source_locale: z
        .string()
        .optional()
        .describe(
          "Required when the source entry has more than one live locale file. Omitted when only one locale exists.",
        ),
      shared_layout_base_locale: z
        .string()
        .optional()
        .describe("Locale used to align sibling template shells (default: source locale or en)."),
      confirm: z
        .boolean()
        .optional()
        .describe(
          "Field patches and template replace: false/omit → preview; true → execute. Strategy patches ignore confirm.",
        ),
      ...requiredAgentSessionIdField,
      site: z.string().optional().describe(SITE_PARAM_DESC),
    },
    async ({
      contentType,
      strategy,
      field_action,
      field_key,
      field_mapping,
      editor,
      single_template,
      template_mode,
      template_entry_source_slug,
      template_entry_source_locale,
      shared_layout_base_locale,
      confirm,
      agent_session_id,
      site,
    }) => {
      void agent_session_id;
      const siteResult = resolveSiteContext(site);
      if (!siteResult.ok) {
        return siteFailResult(siteResult.error, "update_content_type", { contentType });
      }
      const { domain, contentPath } = siteResult;
      try {
        assertSafeSegment(contentType, "contentType");
      } catch (e) {
        return fail((e as Error).message);
      }
      if (mcpToken && !(await checkCap(mcpToken, "content_types_manage"))) {
        return denyResponse("content_types_manage");
      }

      const hasStrategy = strategy !== undefined;
      const hasFieldPatch = field_action !== undefined;
      const hasSharedToggle = single_template !== undefined;
      const modeCount = [hasStrategy, hasFieldPatch, hasSharedToggle].filter(Boolean).length;

      if (modeCount > 1) {
        return fail(
          "Provide exactly one of: strategy, field_action, or single_template in one call.",
          { code: "ambiguous_patch" },
        );
      }
      if (modeCount === 0) {
        return fail(
          "No patch keys provided. Use strategy, field_action + field_key, or single_template.",
          { allowlisted: ["strategy", "field_action", "single_template"], code: "empty_patch" },
        );
      }

      if (hasFieldPatch) {
        if (!field_action) {
          return fail("field_action is required.", { code: "invalid_field_action" });
        }
        return runContentTypeFieldPatch({
          contentType,
          field_action,
          field_key: field_key ?? "",
          field_mapping: field_mapping as import("../lib/content-type-field-patch.js").FieldMappingEntry | undefined,
          editor: editor as ContentTypeEditorHint | undefined,
          confirm,
          site,
          contentPath,
          mcpToken,
          mainServerPort: MAIN_SERVER_PORT,
          internalHeaders: (token) => internalHeaders(token, { site: domain }),
        });
      }
      const ymlPath = `${path.basename(contentPath)}/content-types.yml`;

      if (hasSharedToggle) {
        const body: Record<string, unknown> = { single_template: !!single_template };
        if (single_template === true) {
          if (template_mode) body.template_mode = template_mode;
          if (template_entry_source_slug) {
            body.template_entry_source_slug = template_entry_source_slug;
          }
          if (template_entry_source_locale) {
            body.template_entry_source_locale = template_entry_source_locale;
          }
          if (shared_layout_base_locale) {
            body.shared_layout_base_locale = shared_layout_base_locale;
          }
          if (confirm === true) body.confirm = true;
        }
        try {
          const res = await fetch(
            `http://127.0.0.1:${MAIN_SERVER_PORT}/api/content-types/${encodeURIComponent(contentType)}/config`,
            {
              method: "PUT",
              headers: { ...internalHeaders(mcpToken, { site: domain }), "Content-Type": "application/json" },
              body: JSON.stringify(body),
            },
          );
          const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
          if (!res.ok) {
            if (data.code === "confirm_template_replace" && data.preview) {
              return actionRequired(
                {
                  action_required: "confirm_template_replace",
                  message: String(
                    data.error ?? "Confirm replacing the existing usable shared template.",
                  ),
                  contentType,
                  preview: data.preview,
                },
                [
                  {
                    tool: "update_content_type",
                    reason: "Re-call with the same args and confirm: true after principal approval",
                    args_hint: {
                      contentType,
                      single_template: true,
                      template_mode: template_mode ?? "from_entry",
                      template_entry_source_slug,
                      template_entry_source_locale,
                      shared_layout_base_locale,
                      confirm: true,
                      site,
                    },
                    priority: "required",
                  },
                ],
              );
            }
            if (data.code === "template_entry_source_locale_required") {
              return actionRequired(
                {
                  action_required: "template_entry_source_locale_required",
                  message: String(data.error ?? "Pass template_entry_source_locale."),
                  contentType,
                  locales: data.locales,
                },
                [
                  {
                    tool: "update_content_type",
                    reason: "Re-call with template_entry_source_locale set to one of locales",
                    args_hint: {
                      contentType,
                      single_template: true,
                      template_mode: template_mode ?? "from_entry",
                      template_entry_source_slug,
                      template_entry_source_locale: Array.isArray(data.locales)
                        ? data.locales[0]
                        : undefined,
                      site,
                    },
                    priority: "required",
                  },
                ],
              );
            }
            return fail(String(data.error ?? data.message ?? `update failed (${res.status})`), {
              code: data.code,
              ...data,
            });
          }

          const enable = data.shared_layout_enable as
            | {
                template_mode?: string;
                written_paths?: string[];
                source_slug?: string;
                source_locale?: string;
              }
            | undefined;
          const written = Array.isArray(enable?.written_paths) ? enable!.written_paths! : [];
          const warnings: McpWarning[] = [
            {
              code: "attached_sections_ignored",
              message:
                "Attached entries ignore their YAML sections; structure comes from template.{locale}.yml.",
            },
            {
              code: "sibling_copy_may_need_edit",
              message:
                "Sibling locale shells may still need copy work after structural align (needs-edit labels).",
            },
            {
              code: "legacy_single_read_fallback",
              message:
                "Legacy single.*.yml on disk is read-only fallback; new writes use template.*.yml.",
            },
          ];
          if (data.bindingsDissolved) {
            warnings.push({
              code: "bindings_dissolved",
              message: "Section bindings for this content type were removed (incompatible with shared layout).",
            });
          }

          return ok(
            {
              message:
                single_template === false
                  ? `Disabled shared layout on content type '${contentType}'`
                  : `Enabled shared layout on content type '${contentType}' (${enable?.template_mode ?? template_mode ?? "unknown"})`,
              contentType,
              single_template: !!single_template,
              shared_layout_enable: enable ?? null,
              patched: ["single_template"],
            },
            {
              warnings,
              side_effects: [
                {
                  kind: "content_types_yml",
                  summary: `Updated single_template on ${ymlPath}`,
                  paths: [ymlPath],
                },
                ...(written.length
                  ? [
                      {
                        kind: "shared_template_bootstrap",
                        summary: "Wrote or aligned shared template shells",
                        paths: written,
                      } satisfies McpSideEffect,
                    ]
                  : []),
              ],
              next_actions: [
                {
                  tool: "get_content_type_info",
                  reason: "Confirm single_template / create_via after enable",
                  args_hint: { contentType, site },
                  priority: "recommended",
                },
              ],
            },
          );
        } catch (e) {
          return fail(`Failed to update content type: ${(e as Error).message}`);
        }
      }

      const body: Record<string, unknown> = {};
      if (strategy === null) {
        body.strategy = null;
      } else {
        const parsed = parseContentTypeStrategy(strategy);
        if (!parsed) {
          return fail(
            "strategy requires a non-empty purpose string (constraints optional).",
            { code: "missing_strategy" },
          );
        }
        body.strategy = parsed;
      }

      try {
        const res = await fetch(
          `http://127.0.0.1:${MAIN_SERVER_PORT}/api/content-types/${encodeURIComponent(contentType)}/config`,
          {
            method: "PUT",
            headers: { ...internalHeaders(mcpToken, { site: domain }), "Content-Type": "application/json" },
            body: JSON.stringify(body),
          },
        );
        const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
        if (!res.ok) {
          return fail(String(data.error ?? data.message ?? `update failed (${res.status})`), {
            code: data.code,
            ...data,
          });
        }

        const cleared = strategy === null;
        return ok(
          {
            message: cleared
              ? `Cleared strategy on content type '${contentType}'`
              : `Updated strategy on content type '${contentType}'`,
            contentType,
            strategy: cleared ? null : body.strategy,
            patched: ["strategy"],
          },
          {
            warnings: [
              {
                code: "type_config_only",
                message:
                  "Writes content-types.yml strategy only. Does not change entries, fill_intent, insights_intent, or SEO monitoring.",
              },
              {
                code: "no_entry_fanout",
                message: "Does not update entry YAML or field values.",
              },
              {
                code: "no_schema_org_ensure",
                message:
                  "Does not attach schema_org companions. Use ensure_content_type_schema_org for entry seeding.",
              },
            ],
            side_effects: [
              {
                kind: "content_types_yml",
                summary: cleared
                  ? `Cleared strategy on ${ymlPath}`
                  : `Updated strategy on ${ymlPath}`,
                paths: [ymlPath],
              },
            ],
            next_actions: [
              {
                tool: "get_content_type_info",
                reason: "Confirm strategy after write",
                args_hint: { contentType, site },
                priority: "recommended",
              },
            ],
          },
        );
      } catch (e) {
        return fail(`Failed to update content type: ${(e as Error).message}`);
      }
    },
  );

  // ensure_content_type_schema_org
  mcp.tool(
    "ensure_content_type_schema_org",
    "Migration/bulk seed only: insert a leading schema_org section for schema_type on entries missing it " +
    "(e.g. location → LocalBusiness from catalog / miami-usa|madrid-spain). " +
    "Prefer run_entry_diagnostics + add_section with filled properties for day-to-day gaps. " +
    "Non-LocalBusiness seeds are often empty shells — still fill properties afterward (get_entry_seo). " +
    "Call get_content_type_info first for coverage. Requires seo_settings. " +
    MULTI_SITE_TOOL_BLURB,
    {
      contentType: z.string().describe("Content type key, e.g. 'location'"),
      schema_type: z.string().describe("Required schema.org type, e.g. 'LocalBusiness'"),
      dry_run: z.boolean().optional().describe("When true, report what would be added without writing"),
      slugs: z.array(z.string()).optional().describe("Optional subset of entry slugs; omit for all missing"),
      ...requiredAgentSessionIdField,
      site: z.string().optional().describe(SITE_PARAM_DESC),
    },
    async ({ contentType, schema_type, dry_run, slugs, agent_session_id, site }) => {
      const siteResult = resolveSiteContext(site);
      if (!siteResult.ok) return siteFailResult(siteResult.error, "ensure_content_type_schema_org", {
        contentType,
        schema_type,
      });
      const { domain } = siteResult;
      try {
        assertSafeSegment(contentType, "contentType");
        if (slugs) for (const s of slugs) assertSafeSegment(s, "slug");
      } catch (e) {
        return fail((e as Error).message);
      }
      if (mcpToken && !(await checkCap(mcpToken, "seo_settings"))) {
        return denyResponse("seo_settings");
      }
      try {
        const res = await fetch(
          `http://127.0.0.1:${MAIN_SERVER_PORT}/api/content-types/${encodeURIComponent(contentType)}/schema-org-ensure`,
          {
            method: "POST",
            headers: { ...internalHeaders(mcpToken, { agentSessionId: agent_session_id, site: domain }), "Content-Type": "application/json" },
            body: JSON.stringify({
              schema_type,
              dry_run: !!dry_run,
              slugs: slugs && slugs.length > 0 ? slugs : undefined,
            }),
          },
        );
        const data = (await res.json()) as Record<string, unknown>;
        if (!res.ok) {
          return fail(String(data.error ?? data.message ?? `ensure failed (${res.status})`), data);
        }

        const results = Array.isArray(data.results) ? (data.results as Array<Record<string, unknown>>) : [];
        const writtenPaths = results.flatMap((r) =>
          Array.isArray(r.files) ? (r.files as string[]) : [],
        );
        const warnings: McpWarning[] = [
          {
            code: "no_binding_topology_fanout",
            message:
              "Ensured schema_org sections are written only to the listed entry locale YAML paths. No section-binding topology fan-out.",
          },
          {
            code: "no_schema_org_yml_write",
            message: "Site schema-org.yml is not modified by this tool.",
          },
          {
            code: "seed_not_filled_properties",
            message:
              "Bulk seed does not guarantee valid JSON-LD field completeness. Prefer per-entry filled schema_org via add_section; " +
              "after ensure, inspect get_entry_seo and fill properties (non-LocalBusiness shells are often empty).",
          },
        ];
        if (dry_run) {
          warnings.push({
            code: "dry_run",
            message: "dry_run was true — no files were written.",
          });
        }

        return ok(
          {
            message: `Ensured schema_org ${schema_type} on content type '${contentType}' (added=${data.added ?? 0}, already_present=${data.already_present ?? 0}, errors=${data.errors ?? 0})`,
            contentType,
            schema_type,
            added: data.added ?? 0,
            already_present: data.already_present ?? 0,
            errors: data.errors ?? 0,
            results,
          },
          {
            warnings,
            side_effects: writtenPaths.length
              ? [
                  {
                    kind: "schema_org_ensure",
                    summary: `Wrote leading schema_org ${schema_type} on ${writtenPaths.length} file(s): ${writtenPaths.slice(0, 8).join(", ")}${writtenPaths.length > 8 ? "…" : ""}`,
                  },
                ]
              : [],
            next_actions: [
              {
                tool: "get_content_type_info",
                reason: "Re-check schema_org_requirements coverage after ensure",
                args_hint: { contentType, site },
                priority: "recommended",
              },
              {
                tool: "get_entry_seo",
                reason: "Verify resolved JSON-LD and fill seeded properties on a sample missing/added entry",
                args_hint: {
                  contentType,
                  slug: Array.isArray(slugs) && slugs[0] ? slugs[0] : undefined,
                  site,
                },
                priority: "recommended",
              },
            ],
          },
        );
      } catch (e) {
        return fail(`Failed to ensure schema_org: ${(e as Error).message}`);
      }
    }
  );

  // list_entry_seo
  mcp.tool(
    "list_entry_seo",
    "Return SEO-relevant fields (meta, title, schema, url, and seo-index keyword chips + refresh_tier) for content entries. " +
    "Works for YAML and DB-backed types via the main server seo-entries API. " +
    "main_keyword / kw_monthly_volume / kw_difficulty / refresh_tier come from the live seo-index (YAML-backed index values), not OpenRush effective metrics — use get_or_refresh_seo_research or the SEO modal for OpenRush. " +
    "Sections/body content are never returned. " +
    "IMPORTANT: Omitting slugs does NOT dump the full type — returns a minimal sample (default 5; limit 1–20). " +
    "Pass slugs for full meta on those entries. Prefer get_entry_seo for one slug; get_content_type_info for type contract. Requires content_view or seo_edit. " +
    MULTI_SITE_TOOL_BLURB,
    {
      contentType: z.string().optional().describe("Restrict to one content type, e.g. 'blog' or 'program'"),
      locale: z.string().optional().describe("Restrict to one locale, e.g. 'en' or 'es'"),
      slugs: z.array(z.string()).optional().describe("Specific slugs — required for full meta payloads"),
      limit: z.number().int().min(1).max(20).optional().describe("Sample size when slugs omitted (default 5, max 20). Does not unlock full meta."),
      site: z.string().optional().describe(SITE_PARAM_DESC),
    },
    async ({ contentType, locale, slugs, limit, site }) => {
      const seoDenied = await denyUnlessContentViewOrSeo(mcpToken, contentType, grants);
      if (seoDenied) return seoDenied;
      const siteResult = resolveSiteContext(site);
      if (!siteResult.ok) {
        return siteFailResult(siteResult.error, "list_entry_seo", { contentType, locale, slugs, limit });
      }
      const { contentPath, domain } = siteResult;
      try {
        const configs = loadContentTypes(contentPath);
        const results: Array<Record<string, unknown>> = [];

        const allowedTypes = grants ? visibleContentTypes(grants, { unionSeoEdit: true }) : null;
        let typesToQuery = contentType
          ? (configs[contentType] ? [contentType] : [])
          : Object.keys(configs);
        if (allowedTypes) {
          typesToQuery = typesToQuery.filter((ct) => allowedTypes.has(ct));
        }

        await Promise.all(typesToQuery.map(async (ct) => {
          try {
            const params = new URLSearchParams();
            if (locale) params.set("locale", locale);
            const url = `http://127.0.0.1:${MAIN_SERVER_PORT}/api/content-types/${encodeURIComponent(ct)}/seo-entries?${params}`;
            const res = await fetch(url);
            if (!res.ok) {
              results.push({ contentType: ct, error: `seo-entries returned ${res.status}` });
              return;
            }
            const body = await res.json() as {
              source: string;
              cache_missing?: boolean;
              cache_age_hours: number | null;
              entries: Array<{
                slug: unknown; contentType: string; locale: string;
                url: string | null; title: unknown;
                meta: Record<string, unknown>; schema: unknown;
              }>;
            };
            if (body.cache_missing) {
              results.push({ contentType: ct, cache_missing: true });
              return;
            }
            for (const entry of body.entries) {
              if (slugs && !slugs.includes(String(entry.slug))) continue;
              results.push({
                ...entry,
                ...(body.source === "db" ? { cache_age_hours: body.cache_age_hours } : {}),
              });
            }
          } catch (err) {
            results.push({ contentType: ct, error: `Failed to reach seo-entries: ${err}` });
          }
        }));

        results.sort((a, b) => {
          const ct = String(a.contentType ?? "").localeCompare(String(b.contentType ?? ""));
          if (ct !== 0) return ct;
          const sl = String(a.slug ?? "").localeCompare(String(b.slug ?? ""));
          if (sl !== 0) return sl;
          return String(a.locale ?? "").localeCompare(String(b.locale ?? ""));
        });

        const wantsFull = Array.isArray(slugs) && slugs.length > 0;
        if (wantsFull) {
          return {
            content: [{
              type: "text",
              text: JSON.stringify({ truncated: false, count: results.length, entries: results }, null, 2),
            }],
          };
        }

        const sampleSize = limit ?? 5;
        const approx = results.length;
        const sample = results.slice(0, sampleSize).map((e) => ({
          slug: e.slug,
          contentType: e.contentType,
          locale: e.locale,
          title: e.title ?? null,
          url: e.url ?? null,
        }));
        const siteHint = site ? { site } : {};
        return {
          content: [{
            type: "text",
            text: JSON.stringify({
              truncated: true,
              approx_count: approx,
              returned: sample.length,
              fields: "minimal",
              message:
                "Unfiltered list_entry_seo returns a minimal sample only. Pass slugs for full meta; " +
                "use get_entry_seo for one entry; get_content_type_info for the type contract.",
              entries: sample,
              warnings: [{
                code: "list_seo_unfiltered_sample",
                message: `Full meta omitted. Did not return all ${approx} matching entries.`,
              }],
              next_actions: [
                {
                  tool: "get_content_type_info",
                  priority: "recommended",
                  reason: "Inspect field_mapping / shared-layout flags instead of dumping SEO",
                  args_hint: { contentType: contentType || "blog", ...siteHint },
                },
                {
                  tool: "list_entries",
                  priority: "recommended",
                  reason: "Find peers with search, then list_entry_seo with those slugs",
                  args_hint: { contentType, locale, search: "", ...siteHint },
                },
                {
                  tool: "get_entry_seo",
                  priority: "optional",
                  reason: "Full SEO for one known slug",
                  args_hint: { slug: sample[0]?.slug, locale: locale || "en", ...siteHint },
                },
              ],
            }, null, 2),
          }],
        };
      } catch (err) {
        return { content: [{ type: "text", text: String(err) }], isError: true };
      }
    }
  );
}
