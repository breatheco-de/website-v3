/**
 * Gate live entry writes: required SEO meta + editor.required fields.
 */

import { getContentTypeConfig } from "./content-types";
import { resolveEntryMeta } from "./resolve-entry-meta";
import {
  validateRequiredMeta,
  validateRequiredMetaKeys,
  formatMetaValidationErrors,
} from "@shared/validateRequiredMeta";
import {
  validateRequiredFields,
  validateRequiredFieldsForKeys,
  formatRequiredFieldErrors,
  listRequiredEditorFields,
  type ValidateRequiredFieldsMode,
} from "@shared/validateRequiredFields";
import {
  LIVE_REQUIRED_FIELDS_CODE,
  circularRequiredFieldsHint,
  type LiveRequiredFieldsCode,
} from "@shared/liveSeoGate";
import {
  resolveMicroValidationFlags,
  shouldSkipLiveGate,
  type ValidationIntent,
} from "@shared/validationScope";
import { isDraftEntry } from "./draft-entry";
import { isEntryDetached, isSharedLayoutType } from "./shared-layout-entry";
import { mergeSingleTemplate } from "./database-single-loader";
import { deepMerge } from "./utils/deepMerge";
import { isEmptyDetachedLocale } from "@shared/isEmptyLocaleContent";
import { getFolder } from "./content-types";
import { getDefaultContentRoot } from "./site-config";
import path from "path";
import fs from "fs";
import { contentIndex } from "./content-index";
import { entryItemLayer } from "./entry-layer";
import { formatSchemaOrgCompanionGateError } from "./schema-org-requirements";
import {
  SCHEMA_ORG_PAGE_URL_MISMATCH_CODE,
  findSchemaOrgPageUrlGateMismatches,
  formatSchemaOrgPageUrlGateError,
} from "./schema-org-page-url-gate";
import type { SchemaOrgPageUrlMismatch } from "@shared/schema-org-page-url";
import {
  validateFormFieldSources,
  formatFormFieldSourceErrors,
} from "@shared/validateFormFieldSources";
import { getTrackingSettings } from "./settings";

export type LiveSeoGateOptions = {
  contentType: string;
  slug: string;
  locale: string;
  /** Merged or locale+common data about to be persisted / published. */
  pageData: Record<string, unknown>;
  contentRoot?: string;
  mode?: ValidateRequiredFieldsMode;
  /** publish = full gate; micro = scoped by touchedPaths. Default micro. */
  intent?: ValidationIntent;
  /** Dot paths being written (meta.robots, locations, title, …). */
  touchedPaths?: string[];
  /**
   * When true, skip the gate (draft-only writes).
   * If omitted, uses isDraftEntry() when no live locales exist.
   */
  isDraftWrite?: boolean;
  /**
   * Draft/variant slug when promoting a DB-backed overlay. Lets the gate apply that
   * variant's `field_overrides` on top of the cached source item (same as delivery).
   */
  variant?: string;
};

export type LiveSeoGateFailure = {
  message: string;
  code:
    | LiveRequiredFieldsCode
    | "empty_detached_locale"
    | "empty_page"
    | "schema_org_companion"
    | typeof SCHEMA_ORG_PAGE_URL_MISMATCH_CODE;
  /** Field paths that must be set together (meta.* and/or editor.required keys). */
  missing_fields?: string[];
  /** Page-type schema_org sections whose typed url / @id names another page. */
  schema_org_page_url_mismatches?: SchemaOrgPageUrlMismatch[];
};

/**
 * Structured live SEO + required-field evaluation.
 * Prefer this when callers need missing_fields for agent guidance.
 */
export function evaluateLiveEntrySeoAndRequiredFields(
  opts: LiveSeoGateOptions,
): LiveSeoGateFailure | null {
  const {
    contentType,
    slug,
    locale,
    pageData,
    contentRoot,
    mode = "live_update",
    intent = "micro",
    touchedPaths = [],
  } = opts;

  if (opts.isDraftWrite === true) return null;
  if (
    opts.isDraftWrite !== false &&
    isDraftEntry(contentType, slug, contentRoot)
  ) {
    return null;
  }

  if (shouldSkipLiveGate(intent, touchedPaths)) {
    return null;
  }

  const config = getContentTypeConfig(contentType, contentRoot);
  const editor = config?.editor as
    | Record<string, { required?: boolean | "attached"; type?: string; schema?: Record<string, unknown> }>
    | undefined;
  const shared = isSharedLayoutType(contentType, contentRoot);
  const detached = isEntryDetached(contentType, slug, contentRoot);
  const requiredOpts = {
    isSharedLayout: shared,
    isDetached: detached,
  };
  const requiredEditorKeys = listRequiredEditorFields(editor, requiredOpts);
  const flags = resolveMicroValidationFlags({
    intent,
    touchedPaths,
    requiredEditorKeys,
  });

  // Attached shared-layout: meta often lives only on template.{locale}.yml as {{ entry.* }}.
  let pageForResolve = pageData;
  if (shared && !detached) {
    const template = mergeSingleTemplate(
      contentType,
      locale,
      slug,
      undefined,
      contentRoot,
    );
    if (template) {
      pageForResolve = deepMerge(template, pageData) as Record<string, unknown>;
    }
  }

  // DB-backed pages (exercises, workshops, …): required fields and {{ entry.* }} meta live on
  // the cached source item, not on an empty draft overlay. Hydrate like delivery — do not
  // require those values to be copied into the YAML (that would freeze overrides).
  let dbSingleEntry: Record<string, unknown> | undefined;
  if (config?.database?.slug) {
    try {
      const root = contentRoot ?? getDefaultContentRoot();
      const layer = entryItemLayer(
        {
          contentRoot: root,
          getDatabase: () => contentIndex.getDatabase(),
        },
        contentType,
        slug,
        locale,
        undefined,
        opts.variant,
      );
      if (layer) {
        pageForResolve = deepMerge(pageForResolve, layer.fields) as Record<string, unknown>;
        dbSingleEntry = layer.singleEntry;
      }
    } catch {
      /* missing cache / harness without DB — gate falls through on pageData alone */
    }
  }

  // Site globals in meta (e.g. hiring rate) must resolve before the leftover-{{ }} gate.
  const {
    singleEntry,
    resolvedPage,
    meta: metaForGate,
  } = resolveEntryMeta({
    contentType,
    slug,
    locale,
    pageData: pageForResolve,
    contentRoot,
    ...(dbSingleEntry ? { singleEntry: dbSingleEntry } : {}),
  });

  let conversionNames: string[] = [];
  let crmTags: string[] = [];
  try {
    const tracking = getTrackingSettings(contentRoot);
    conversionNames = (tracking.conversion_events || [])
      .map((e) => (typeof e === "string" ? e : (e as { name?: string })?.name))
      .filter((n): n is string => typeof n === "string" && n.trim().length > 0);
    crmTags = Array.isArray(tracking.leads_expected_tags)
      ? tracking.leads_expected_tags.filter((t): t is string => typeof t === "string")
      : [];
  } catch {
    /* settings may be unavailable in some test harnesses */
  }

  const fieldOpts = {
    ...requiredOpts,
    conversionNames,
    crmTags,
  };

  const metaResult =
    flags.runFull || flags.metaKeys === null
      ? validateRequiredMeta(metaForGate)
      : validateRequiredMetaKeys(metaForGate, flags.metaKeys);

  const fieldResult =
    flags.runFull || flags.bodyKeys === null
      ? validateRequiredFields(
          editor,
          { ...singleEntry, ...resolvedPage },
          mode,
          fieldOpts,
        )
      : validateRequiredFieldsForKeys(
          editor,
          { ...singleEntry, ...resolvedPage },
          flags.bodyKeys,
          mode,
          fieldOpts,
        );

  const missing_fields: string[] = [];
  if (!metaResult.ok) {
    for (const e of metaResult.errors) missing_fields.push(e.field);
  }
  if (!fieldResult.ok) {
    for (const e of fieldResult.errors) missing_fields.push(e.field);
  }

  if (missing_fields.length > 0) {
    const parts: string[] = [];
    const metaErr = formatMetaValidationErrors(metaResult);
    if (metaErr) parts.push(metaErr);
    const fieldErr = formatRequiredFieldErrors(fieldResult);
    if (fieldErr) parts.push(fieldErr);
    const hint = circularRequiredFieldsHint(missing_fields);
    if (hint) parts.push(hint);
    return {
      message: parts.join(" "),
      code: LIVE_REQUIRED_FIELDS_CODE,
      missing_fields,
    };
  }

  const emptyLocaleErr = flags.runEmptyDetached
    ? assertNotEmptyDetachedLocale({
        contentType,
        slug,
        locale,
        pageData: resolvedPage,
        contentRoot,
      })
    : null;
  if (emptyLocaleErr) {
    return {
      message: emptyLocaleErr,
      code: emptyLocaleErr.startsWith("EMPTY_PAGE") ? "empty_page" : "empty_detached_locale",
    };
  }

  const companionErr = flags.runSchemaOrgCompanion
    ? formatSchemaOrgCompanionGateError({
        sections: resolvedPage.sections,
        contentType,
        slug,
        locale,
        contentRoot,
      })
    : null;
  if (companionErr) {
    return { message: companionErr, code: "schema_org_companion" };
  }

  if (flags.runSchemaOrgCompanion) {
    const pageUrlMismatches = findSchemaOrgPageUrlGateMismatches({
      sections: resolvedPage.sections,
      contentType,
      slug,
      locale,
      pageData: resolvedPage,
      canonicalUrl: metaForGate?.canonical_url,
      contentRoot,
    });
    const pageUrlErr = formatSchemaOrgPageUrlGateError(pageUrlMismatches);
    if (pageUrlErr) {
      return {
        message: pageUrlErr,
        code: SCHEMA_ORG_PAGE_URL_MISMATCH_CODE,
        schema_org_page_url_mismatches: pageUrlMismatches,
      };
    }
  }

  const formSourceIssues = flags.runFormSources
    ? validateFormFieldSources({
        singleEntry: { ...singleEntry, ...resolvedPage },
        editor: editor as Record<string, { type?: string }> | undefined,
        sections: Array.isArray(resolvedPage.sections)
          ? resolvedPage.sections
          : [],
        mode: "publish",
      })
    : [];
  const formSourceErr = flags.runFormSources
    ? formatFormFieldSourceErrors(formSourceIssues)
    : null;
  if (formSourceErr) {
    return {
      message: formSourceErr,
      code: LIVE_REQUIRED_FIELDS_CODE,
      missing_fields: formSourceIssues
        .filter((i) => i.severity === "error" && i.relationField)
        .map((i) => i.relationField!),
    };
  }

  return null;
}

/**
 * Validate live SEO meta + required editor fields on merged page data.
 * Returns an error string suitable for API 400, or null if OK / skipped.
 */
export function assertLiveEntrySeoAndRequiredFields(
  opts: LiveSeoGateOptions,
): string | null {
  return evaluateLiveEntrySeoAndRequiredFields(opts)?.message ?? null;
}

/** File type whose entries own their sections (no shared template, not database-backed). */
export function isSectionBuiltFileType(contentType: string, contentRoot?: string): boolean {
  if (!getContentTypeConfig(contentType, contentRoot)) return false;
  return !isSharedLayoutType(contentType, contentRoot);
}

/**
 * Block publishing / live writes of empty locales on pages that own their sections:
 * detached shared-layout entries and section-built file types (downloadable, landing, …).
 */
export function assertNotEmptyDetachedLocale(opts: {
  contentType: string;
  slug: string;
  locale: string;
  pageData?: Record<string, unknown> | null;
  contentRoot?: string;
}): string | null {
  const contentRoot = opts.contentRoot ?? getDefaultContentRoot();
  const detached = isEntryDetached(opts.contentType, opts.slug, contentRoot);
  if (!detached && !isSectionBuiltFileType(opts.contentType, contentRoot)) return null;

  let merged = opts.pageData;
  if (!merged) {
    try {
      merged =
        (contentIndex.loadMergedContent(opts.contentType, opts.slug, opts.locale)
          .data as Record<string, unknown> | null) ?? null;
    } catch {
      merged = null;
    }
  }

  if (!isEmptyDetachedLocale({ detached: true, merged })) return null;

  const folder = getFolder(opts.contentType, contentRoot);
  const filePath = path.join(folder, opts.slug, `${opts.locale}.yml`);
  const abs = path.join(contentRoot, filePath);
  const exists = fs.existsSync(abs);

  if (!detached) {
    return (
      `EMPTY_PAGE: ${opts.contentType}/${opts.slug} (${opts.locale}) has no sections and no content` +
      (exists ? ` (${filePath}).` : ".") +
      " This page type owns its layout: add a non-empty sections list before publishing."
    );
  }
  return (
    `EMPTY_LOCALE: detached locale "${opts.locale}" has no sections and no content` +
    (exists ? ` (${filePath}).` : ".") +
    " Translate the draft or remove the stub before publishing."
  );
}
