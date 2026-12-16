import fs from "fs";
import { isSingleAddressPattern } from "./locale-url-slug";
import { getDefaultContentFolder, getDefaultContentRoot } from "./site-config";
import path from "path";
import yaml from "js-yaml";
import { escapeObjectVars, unescapeYamlDump, CorruptedTemplateValueError } from "@shared/templateVars";
import { dumpContentYaml, loadContentYamlObject } from "./content-yaml";
import { typeUsesSharedTemplate } from "@shared/sharedLayoutPaths";
import { entryBagFieldPathFromVarName, getLegacySingleVarWriteError } from "@shared/entryTemplateVars";
import { getConsentKeyError } from "@shared/consentLegacyKeys";
import { deleteAtPath } from "@shared/object-path";
import { isCommonField } from "@shared/field-scope";
import { isSlug, SLUG_FORMAT_HINT } from "@shared/slug";
import {
  wipeSectionOnDuplicate,
  wipeDocumentSectionsOnDuplicate,
  type ClearedField,
} from "@shared/wipeOnDuplicate";
import { generateSectionId } from "./utils/generateSectionId";
import { loadAllFieldEditors } from "./component-registry";
import { validateDocIdentity } from "./validate-content-identity";
import { collectTouchedSectionIndexes } from "@shared/validateSectionIdentity";
import { validateFaqListingSections } from "@shared/validateFaqListing";
import {
  evaluateLiveEntrySeoAndRequiredFields,
  type LiveSeoGateFailure,
} from "./live-entry-seo-gate";
import {
  getEntryContentDir,
  isDraftEntry,
  isTemplateVersioningSlug,
  listLiveLocales,
} from "./draft-entry";
import { diagnoseMissingVariant } from "./versioning/missing-variant";
import { runInternalLinkGate } from "./internal-link-gate";
import { runConsentGate } from "./consent-gate";
import {
  adsAccountLocationBlockMessage,
  landingPathForEntry,
  runAdsAccountLocationGate,
} from "./ads-account-location-gate";
import {
  editTouchesFormLocation,
  formLocationBlockMessage,
  runFormLocationGate,
  type FormLocationIssue,
} from "./form-location-gate";
import type { BrokenInternalLink, InternalLinkWarning } from "@shared/internalLinkGate";
import {
  clampSchemaOrgSectionsLeading,
  isSchemaOrgSection,
  schemaOrgInsertIndex,
  getSchemaOrgType,
} from "@shared/schema-org-sections";
import {
  getWebsiteTemplateProperties,
  getOrganizationTemplateProperties,
} from "./schema-org";

function getDefaultContentRootName(): string {
  try {
    const { getDefaultSite } = require("./site-manager") as typeof import("./site-manager");
    return getDefaultSite().contentRootName;
  } catch {
    return getDefaultContentFolder();
  }
}

const safeYamlDump = (obj: unknown, opts?: yaml.DumpOptions): string => dumpContentYaml(obj, opts);
import type { EditOperation } from "@shared/schema";
import { normalizeLocale, getSupportedLocales, getDefaultLocale } from "./settings";
import { markFileAsModified } from "./sync-state";
import { emitClusterHubPathRewriteStarted, emitEntryDeleted } from "./content-events";
import { getContentWriteContext } from "./write-context";
import { buildEntryKey } from "../scripts/validation/shared/entryKey";
import { contentIndex, ContentIndex } from "./content-index";
import { entryRefFailureMessage, resolveEntryRef } from "./entry-ref";
import type { AdsOnUrlResult } from "@shared/url-removal";
import { deepMerge } from "./utils/deepMerge";
import { mergeSingleTemplate, extractVariableFields, TEMPLATE_EXPR_RE } from "./database-single-loader";
import { getDatabaseName, getLookupKey, getFieldMapping, isValidType, getAllTypes, getFolder, getContentTypeConfig, listExtraUrlPatternParams, detectUrlParamValueShape, formatUrlParamFieldValue, getRawUrlParamValue, type UrlParamValueShape } from "./content-types";
import { databaseManager, DatabaseManager } from "./database";
import { regenerateSectionIds } from "./utils/regenerateSectionIds";
import { canonicalSectionId, sectionIdCandidates, sectionMatchesId } from "./utils/sectionIdentity";
import {
  invalidSectionIndexMessage,
  isInvalidSectionIndexError,
  keepSectionAfterTypelessScrub,
  sectionIndexFromUpdateFieldPath,
  sectionSlotExists,
} from "@shared/sectionLeftovers";
import {
  fanOutStructuralOpsToSiblings,
  cleanSectionIdFromEntryOverlays,
  isAllowlistedSectionFieldPath,
} from "./shared-layout-sync";
import { extractSeoUpdatesFromOps } from "./seo-fields";
import { writeSeoFields, clusterHasPillarPathPointers } from "./seo-index";
import {
  validateTouchedJsonFieldsInDocument,
} from "./json-field-validate";
import { getTrackingSettings } from "./settings";
import {
  checkDeprecatedWrites,
  deprecatedErrorInfo,
  deprecatedStripPayload,
  findNewDeprecatedVarRefs,
  getDeprecatedFieldsForType,
  stripDeprecatedFromEntryFolder,
  stripDeprecatedKeys,
  updateFieldOpsToWrites,
  type DeprecatedFieldErrorInfo,
  type DeprecatedTemplateRef,
} from "./deprecated-field-guard";
import {
  DEPRECATED_FIELD_CODE,
  deprecatedFieldMessage,
  isNonEmptyFieldValue,
  listDeprecatedFields,
} from "@shared/deprecatedField";


function applySeoUpdatesAfterWrite<T extends { success: boolean; error?: string; errorCode?: string }>(
  result: T,
  seoUpdates: Record<string, unknown>,
  opts: {
    contentType: string;
    slug: string;
    locale: string;
    author?: string;
    contentRoot?: string;
    variant?: string;
    ci?: ContentIndex;
  },
): T | { success: false; error: string; errorCode?: string; statusCode?: number } {
  if (!result.success || Object.keys(seoUpdates).length === 0) return result;
  const seoResult = writeSeoFields({
    contentType: opts.contentType,
    slug: opts.slug,
    locale: opts.locale,
    updates: seoUpdates,
    author: opts.author,
    contentRoot: opts.contentRoot,
    variant: opts.variant,
    ci: opts.ci,
  });
  if (!seoResult.success) {
    return {
      success: false,
      error: seoResult.error,
      errorCode: seoResult.code,
      statusCode: seoResult.statusCode,
    };
  }
  return result;
}

type LinkGateBlocked = {
  success: false;
  error: string;
  errorCode: string;
  brokenInternalLinks: BrokenInternalLink[];
  linkWarnings?: InternalLinkWarning[];
};

/**
 * Internal-link gate for one page about to be written. Live pages check every link on the
 * page (not only the touched field); draft writes only collect warnings.
 */
function internalLinkGateForWrite(opts: {
  pageData: Record<string, unknown>;
  locale: string;
  contentRoot?: string;
  ci?: ContentIndex;
  pageIsDraft: boolean;
  intent?: "publish" | "save";
}): { blocked: LinkGateBlocked | null; linkWarnings: InternalLinkWarning[] } {
  const res = runInternalLinkGate({
    pageData: opts.pageData,
    locale: opts.locale,
    contentRoot: opts.contentRoot,
    ci: opts.ci,
    pageIsDraft: opts.pageIsDraft,
    intent: opts.intent ?? "save",
  });
  if (res.failure) {
    return {
      blocked: {
        success: false,
        error: res.failure.message,
        errorCode: res.failure.code,
        brokenInternalLinks: res.failure.broken_internal_links,
        ...(res.warnings.length > 0 ? { linkWarnings: res.warnings } : {}),
      },
      linkWarnings: res.warnings,
    };
  }
  return { blocked: null, linkWarnings: res.warnings };
}

/**
 * Section saves (live, draft, variant) only identity-check the section indexes
 * the operations touch, plus newly inserted sections (`skipIdentityIndexes`),
 * so problems in untouched sections never block an unrelated edit. An empty
 * set means no section was touched and nothing is checked. Reorder /
 * replace-all omit onlyValidateIndexes (full document).
 * Publish/promote never passes this (always full via validateYamlIdentity).
 */
export function identityValidateOptsForWrite(opts: {
  operations: EditOperation[];
  skipIdentityIndexes?: Set<number>;
  contentType: string;
  contentSlug: string;
}): {
  contentType: string;
  contentSlug: string;
  skipIdentityIndexes?: Set<number>;
  onlyValidateIndexes?: Set<number>;
} {
  const base = {
    contentType: opts.contentType,
    contentSlug: opts.contentSlug,
    skipIdentityIndexes: opts.skipIdentityIndexes,
  };
  const touched = collectTouchedSectionIndexes(opts.operations);
  if (!touched) return base;
  opts.skipIdentityIndexes?.forEach((idx) => touched.add(idx));
  return { ...base, onlyValidateIndexes: touched };
}

import {
  isEntryDetached,
  isSharedLayoutType,
  isTemplateVersioningSlug,
  rejectAttachedStructuralEdit,
  TEMPLATE_VERSIONING_SLUG,
} from "./shared-layout-entry";
import { abCheckPageLock } from "./ab-testing/state";
import {
  isTypeLayoutTarget,
  isSharedTemplateBasename,
  isReservedTemplateVariantSlug,
  resolveTemplateLocalePath,
  liveTemplateBasename,
  variantTemplateBasename,
} from "./shared-layout-paths";
import {
  applyEditorialUpdatedAtToData,
  type EditorialOp,
} from "./editorial-updated-at";
import {
  DEFAULT_DRAFT_VARIANT,
  usesDraftFirstCreate,
  buildDraftVersioning,
  writeVersioningFile,
  rejectLiveWriteIfDraft,
} from "./draft-entry";
import { recordDraftBase } from "./versioning/draft-base";
import { notifyVariantWritten } from "./versioning/draft-meta";

/** Create/duplicate: exactly one locale at a time (all content types). */
export const SINGLE_LOCALE_CREATE_ERROR =
  "Create exactly one locale at a time. Add translations later via translate_entry (draft.{locale}.yml) then promote or publish_draft.";

/** @deprecated Use SINGLE_LOCALE_CREATE_ERROR */
export const SHARED_LAYOUT_SINGLE_LOCALE_CREATE_ERROR = SINGLE_LOCALE_CREATE_ERROR;
import {
  RESERVED_PUBLISHED_AT_FIELD,
  clearPublishedAtFromCommon,
  ensurePublishedAtOnce,
  isPublishedAtEmpty,
} from "./published-at";
import { FIELD_OVERRIDES_KEY } from "./field-overrides";

function cloneYamlData(data: Record<string, unknown>): Record<string, unknown> {
  try {
    return structuredClone(data);
  } catch {
    return JSON.parse(JSON.stringify(data)) as Record<string, unknown>;
  }
}

function stampLocaleYamlBeforeWrite(opts: {
  data: Record<string, unknown>;
  previous: Record<string, unknown>;
  operations: EditOperation[];
  contentType: string;
  slug: string;
  locale?: string;
  filePath: string;
  contentRoot?: string;
  author?: string;
  ci?: ContentIndex;
}): void {
  applyEditorialUpdatedAtToData({
    data: opts.data,
    previous: opts.previous,
    operations: opts.operations as EditorialOp[],
    contentType: opts.contentType,
    slug: opts.slug,
    contentRoot: opts.contentRoot,
  });
}

/** After duplicate copy: never keep source published_at; stamp if the copy is immediately live. */
function applyPublishedAtAfterDuplicate(
  type: string,
  slug: string,
  draftFirst: boolean,
  author: string | undefined,
  contentRoot: string,
): void {
  clearPublishedAtFromCommon(type, slug, author, contentRoot);
  for (const loc of getSupportedLocales()) {
    const localePath = path.join(contentRoot, getFolder(type, contentRoot), slug, `${loc}.yml`);
    if (!fs.existsSync(localePath)) continue;
    try {
      const data = loadContentYamlObject(fs.readFileSync(localePath, "utf-8")) ?? {};
      const ovr = data[FIELD_OVERRIDES_KEY];
      if (ovr && typeof ovr === "object" && !Array.isArray(ovr) && RESERVED_PUBLISHED_AT_FIELD in (ovr as object)) {
        const nextOvr = { ...(ovr as Record<string, unknown>) };
        delete nextOvr[RESERVED_PUBLISHED_AT_FIELD];
        if (Object.keys(nextOvr).length === 0) delete data[FIELD_OVERRIDES_KEY];
        else data[FIELD_OVERRIDES_KEY] = nextOvr;
        fs.writeFileSync(localePath, dumpContentYaml(data, { lineWidth: 120, noRefs: true, sortKeys: false }, localePath), "utf-8");
        markFileAsModified(localePath, author, undefined, contentRoot);
      }
    } catch {
      /* ignore locale cleanup errors */
    }
  }
  if (!draftFirst) {
    ensurePublishedAtOnce(type, slug, { author, contentRoot });
  }
}
import { getOrCreateStaffUserId, getUser } from "./user-store";
import {
  refreshSitemapEntry,
  refreshSitemapEntriesForContentKey,
  invalidateSitemapEntry,
  invalidateSitemapEntriesByContentKey,
} from "./sitemap";
import { clearRedirectCache } from "./redirects";
import { clearSsrSchemaCache } from "./ssr-schema";
import { child } from "./logger";
const log = child({ module: "content-editor" });



interface ContentEditRequest {
  contentType: string;
  slug: string;
  locale: string;
  operations: EditOperation[];
  variant?: string;
  version?: number;
  author?: string;
  contentRoot?: string;
  database?: DatabaseManager;
  ci?: ContentIndex;
  /** When true, skip sibling-locale shared-layout fan-out (MCP agents sync via next_actions). */
  skipSharedLayoutFanOut?: boolean;
  /** Force write layer for shared-layout types: type_template → template.{locale}.yml; entry → per-entry overlay. */
  layoutTarget?: "entry" | "type_single" | "type_template";
  /**
   * When true, skip entry-preview capture enqueue after save.
   * Only set by the bulk-meta endpoint (default false elsewhere).
   */
  skipPreviewCapture?: boolean;
}

function getValueAtPath(obj: Record<string, unknown>, pathStr: string): unknown {
  const parts = pathStr.replace(/\[(\d+)\]/g, ".$1").split(".");
  let current: unknown = obj;
  
  for (const part of parts) {
    if (current === null || current === undefined) return undefined;
    if (typeof current !== "object") return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  
  return current;
}

/** Persist path updates; identity fields keep YAML `null` (opt-out) instead of deleting the key. */
/**
 * When replacing the whole `meta` object, keep existing `redirects` unless the
 * payload explicitly includes a `redirects` key (even `[]` = intentional clear).
 */
export function mergeMetaPreservingRedirects(
  existingMeta: unknown,
  incoming: unknown,
): Record<string, unknown> {
  const next =
    incoming !== null && typeof incoming === "object" && !Array.isArray(incoming)
      ? { ...(incoming as Record<string, unknown>) }
      : {};
  if (Object.prototype.hasOwnProperty.call(next, "redirects")) {
    return next;
  }
  const prev =
    existingMeta !== null && typeof existingMeta === "object" && !Array.isArray(existingMeta)
      ? (existingMeta as Record<string, unknown>)
      : null;
  if (prev && Array.isArray(prev.redirects)) {
    next.redirects = [...prev.redirects];
  }
  return next;
}

export function setValueAtPath(obj: Record<string, unknown>, pathStr: string, value: unknown): void {
  const parts = pathStr.replace(/\[(\d+)\]/g, ".$1").split(".");
  let current: Record<string, unknown> = obj;
  
  for (let i = 0; i < parts.length - 1; i++) {
    const part = parts[i];
    if (current[part] === undefined) {
      // Create intermediate object or array
      const nextPart = parts[i + 1];
      current[part] = /^\d+$/.test(nextPart) ? [] : {};
    }
    current = current[part] as Record<string, unknown>;
  }
  
  const lastPart = parts[parts.length - 1];
  // undefined deletes the key (e.g. `_label`). null is persisted for identity
  // opt-out: conversion_name / ecommerce_products / *.conversion_name / *.ecommerce_products
  const persistNull =
    value === null &&
    (lastPart === "conversion_name" ||
      lastPart === "ecommerce_products" ||
      pathStr.endsWith(".conversion_name") ||
      pathStr.endsWith(".ecommerce_products") ||
      pathStr === "conversion_name" ||
      pathStr === "ecommerce_products");
  if (value === undefined || (value === null && !persistNull)) {
    delete current[lastPart];
  } else if (pathStr === "meta") {
    current[lastPart] = mergeMetaPreservingRedirects(current[lastPart], value);
  } else {
    current[lastPart] = value;
  }
}

/** True if any string leaf in the object still contains `{{ ... }}`. */
function templateObjectHasExpressions(value: unknown): boolean {
  if (typeof value === "string") return TEMPLATE_EXPR_RE.test(value);
  if (Array.isArray(value)) return value.some(templateObjectHasExpressions);
  if (value !== null && typeof value === "object") {
    return Object.values(value as Record<string, unknown>).some(templateObjectHasExpressions);
  }
  return false;
}

/**
 * Listing `item_template` uses `{{ single.* }}` for each row. Delivery used to
 * bake page-level values into it; if a client still sends a wiped template,
 * keep the authored expressions from the existing section.
 */
function preserveListingItemTemplate(
  sectionToSave: Record<string, unknown>,
  existingSection: Record<string, unknown> | undefined,
): void {
  if (!existingSection) return;

  const existingRoot = existingSection.item_template;
  const incomingRoot = sectionToSave.item_template;
  if (
    templateObjectHasExpressions(existingRoot) &&
    incomingRoot !== undefined &&
    !templateObjectHasExpressions(incomingRoot)
  ) {
    sectionToSave.item_template = existingRoot;
  }

  const existingDyn = existingSection.dynamic_entries as Record<string, unknown> | undefined;
  const incomingDyn = sectionToSave.dynamic_entries as Record<string, unknown> | undefined;
  if (!existingDyn || !incomingDyn) return;

  const existingTpl = existingDyn.item_template;
  const incomingTpl = incomingDyn.item_template;
  if (
    templateObjectHasExpressions(existingTpl) &&
    incomingTpl !== undefined &&
    !templateObjectHasExpressions(incomingTpl)
  ) {
    incomingDyn.item_template = existingTpl;
  }
}

function applyOperation(
  content: Record<string, unknown>,
  operation: EditOperation,
  opts?: { contentRoot?: string; locale?: string },
): { clearedFields?: ClearedField[]; insertedSectionIndex?: number } {
  const result: { clearedFields?: ClearedField[]; insertedSectionIndex?: number } = {};
  switch (operation.action) {
    case "update_field": {
      const sectionIdx = sectionIndexFromUpdateFieldPath(operation.path);
      if (sectionIdx !== null && !sectionSlotExists(content, sectionIdx)) {
        throw new Error(invalidSectionIndexMessage(sectionIdx));
      }
      setValueAtPath(content, operation.path, operation.value);
      break;
    }
    
    case "reorder_sections": {
      const sections = content.sections as unknown[];
      if (!Array.isArray(sections)) throw new Error("sections is not an array");
      if (operation.from < 0 || operation.from >= sections.length) throw new Error("Invalid from index");
      if (operation.to < 0 || operation.to >= sections.length) throw new Error("Invalid to index");
      
      const [moved] = sections.splice(operation.from, 1);
      sections.splice(operation.to, 0, moved);
      content.sections = clampSchemaOrgSectionsLeading(sections);
      break;
    }
    
    case "add_item": {
      let arr = getValueAtPath(content, operation.path) as unknown[];
      if (!Array.isArray(arr)) {
        if (operation.path === "sections") {
          (content as Record<string, unknown>).sections = [];
          arr = (content as Record<string, unknown>).sections as unknown[];
        } else {
          throw new Error(`Path ${operation.path} is not an array`);
        }
      }
      
      let insertedIndex: number;
      let itemToInsert = operation.item;
      if (operation.path === "sections" && itemToInsert && typeof itemToInsert === "object") {
        const raw = itemToInsert as Record<string, unknown>;
        const sectionType = String(raw.type ?? "");
        const editors =
          loadAllFieldEditors(opts?.contentRoot)[sectionType] ?? {};
        const { section: wiped, cleared } = wipeSectionOnDuplicate(raw, editors);
        wiped.section_id = generateSectionId((wiped.type as string) || "section");
        if (!wiped.paddingY) {
          wiped.paddingY = { desktop: "sm" };
        }
        // Prefill WebSite / Organization properties from site schema-org.yml when missing.
        if (isSchemaOrgSection(wiped)) {
          const schemaType = getSchemaOrgType(wiped);
          const props = wiped.properties;
          const missingProps =
            props == null ||
            (typeof props === "object" &&
              !Array.isArray(props) &&
              Object.keys(props as Record<string, unknown>).length === 0);
          if (missingProps && (schemaType === "WebSite" || schemaType === "Organization")) {
            const locale = opts?.locale || "en";
            const contentRoot = opts?.contentRoot || getDefaultContentRoot();
            const template =
              schemaType === "WebSite"
                ? getWebsiteTemplateProperties(locale, contentRoot)
                : getOrganizationTemplateProperties(locale, contentRoot);
            if (template) {
              wiped.properties = { ...template };
            }
          }
        }
        itemToInsert = wiped;
        if (cleared.length > 0) {
          result.clearedFields = cleared.map((path) => ({
            sectionType,
            path,
            sectionIndex: operation.index !== undefined && operation.index >= 0
              ? operation.index
              : arr.length,
          }));
        }
      }
      if (operation.path === "sections" && isSchemaOrgSection(itemToInsert)) {
        const insertAt = schemaOrgInsertIndex(arr);
        arr.splice(insertAt, 0, itemToInsert);
        insertedIndex = insertAt;
        content.sections = clampSchemaOrgSectionsLeading(arr);
      } else if (operation.index !== undefined && operation.index >= 0 && operation.index <= arr.length) {
        arr.splice(operation.index, 0, itemToInsert);
        insertedIndex = operation.index;
      } else {
        arr.push(itemToInsert);
        insertedIndex = arr.length - 1;
      }
      if (operation.path === "sections" && !isSchemaOrgSection(itemToInsert)) {
        content.sections = clampSchemaOrgSectionsLeading(arr as unknown[]);
        insertedIndex = (content.sections as unknown[]).indexOf(itemToInsert);
        if (insertedIndex < 0) insertedIndex = arr.length - 1;
      }
      if (operation.path === "sections") {
        result.insertedSectionIndex = insertedIndex!;
        if (result.clearedFields) {
          result.clearedFields = result.clearedFields.map((c) => ({
            ...c,
            sectionIndex: insertedIndex!,
          }));
        }
      }
      break;
    }
    
    case "remove_item": {
      const arr = getValueAtPath(content, operation.path) as unknown[];
      if (!Array.isArray(arr)) throw new Error(`Path ${operation.path} is not an array`);
      if (operation.index < 0 || operation.index >= arr.length) throw new Error("Invalid index");
      
      arr.splice(operation.index, 1);
      break;
    }
    
    case "update_section": {
      const sections = content.sections as unknown[];
      if (!Array.isArray(sections)) throw new Error("sections is not an array");
      if (operation.index < 0 || operation.index >= sections.length) throw new Error("Invalid section index");
      
      const sectionToSave = operation.section as Record<string, unknown>;
      if (sectionToSave && typeof sectionToSave === "object" && sectionToSave.dynamic_entries) {
        delete sectionToSave.items;
        delete sectionToSave._dynamic_meta;
      }
      if (sectionToSave && typeof sectionToSave === "object") {
        delete sectionToSave._imageSizes;
      }
      const existingSection = sections[operation.index] as Record<string, unknown>;
      if (sectionToSave && typeof sectionToSave === "object") {
        preserveListingItemTemplate(sectionToSave, existingSection);
      }
      const existingId = existingSection?.section_id;
      // Preserve _insertAfterSectionId: this controls where per-entry sections appear
      // in the merged view. If the client doesn't echo it back, losing it causes the
      // section to fall to the end of the page on the next load.
      const existingInsertAfter = existingSection?._insertAfterSectionId;
      sections[operation.index] = sectionToSave;
      if (existingId && !sectionToSave.section_id) {
        (sections[operation.index] as Record<string, unknown>).section_id = existingId;
      }
      if (existingInsertAfter !== undefined && sectionToSave._insertAfterSectionId === undefined) {
        (sections[operation.index] as Record<string, unknown>)._insertAfterSectionId = existingInsertAfter;
      }
      break;
    }
    
    case "replace_all_sections": {
      if (!Array.isArray(operation.sections)) throw new Error("sections must be an array");
      content.sections = (operation.sections as Record<string, unknown>[]).map((sec) => {
        if (sec && typeof sec === "object" && sec.dynamic_entries) {
          const { items: _items, _dynamic_meta: _meta, ...authored } = sec;
          delete (authored as Record<string, unknown>)._imageSizes;
          if (!authored.section_id) authored.section_id = generateSectionId((authored.type as string) || "section");
          return authored;
        }
        if (sec && typeof sec === "object") delete sec._imageSizes;
        if (!sec.section_id) sec.section_id = generateSectionId((sec.type as string) || "section");
        return sec;
      });
      break;
    }
    default: {
      // An unknown action name used to fall through here doing nothing while
      // editContent still reported success - a caller sending a dead name
      // like "add_section" (the MCP tool translates it to add_item before
      // the wire; a raw API caller may not know that) got a green light and
      // an untouched file. Refusing loudly is the only honest answer.
      throw new Error(
        `Unknown edit operation action "${(operation as { action?: string }).action}" - ` +
          `supported: update_field, reorder_sections, add_item, remove_item, update_section, replace_all_sections`,
      );
    }
  }
  return result;
}


/**
 * The page as it would look after `operations`, applied to a copy of the
 * merged view (the indices callers send). Null when an operation cannot
 * apply — the real edit reports that error itself.
 */
export function simulateEditOperations(
  content: Record<string, unknown>,
  operations: EditOperation[],
  opts?: { contentRoot?: string; locale?: string },
): Record<string, unknown> | null {
  const draft = cloneYamlData(content);
  try {
    for (const op of operations) applyOperation(draft, op, opts);
    return draft;
  } catch {
    return null;
  }
}

/** CT editor + optional DB editor (DB first, CT overrides). */
function resolveEditorHintsForJsonValidation(
  contentType: string,
  contentRoot?: string,
): Record<string, { type?: string; schema?: unknown }> {
  const ct = getContentTypeConfig(contentType, contentRoot);
  let editor: Record<string, { type?: string; schema?: unknown }> = {
    ...(ct?.editor || {}),
  };
  const dbSlug = ct?.database?.slug;
  if (dbSlug && databaseManager.exists(dbSlug)) {
    try {
      const dbConfig = databaseManager.get(dbSlug) as {
        editor?: Record<string, { type?: string; schema?: unknown }>;
      };
      editor = { ...(dbConfig.editor || {}), ...editor };
    } catch {
      /* ignore missing DB editor */
    }
  }
  return editor;
}

function jsonSemanticsForContentRoot(contentRoot?: string) {
  const tracking = getTrackingSettings(contentRoot);
  return {
    conversionNames: tracking.conversion_events.map((e) => e.name),
    crmTags: tracking.leads_expected_tags ?? [],
  };
}

function enforceTouchedJsonFieldSchemas(opts: {
  data: Record<string, unknown>;
  touchedPaths: string[];
  contentType: string;
  contentRoot?: string;
}): { ok: true } | { ok: false; error: string } {
  const editor = resolveEditorHintsForJsonValidation(opts.contentType, opts.contentRoot);
  const result = validateTouchedJsonFieldsInDocument(
    opts.data,
    opts.touchedPaths,
    editor,
    jsonSemanticsForContentRoot(opts.contentRoot),
  );
  if (!result.ok) {
    const first = result.failures[0];
    return {
      ok: false,
      error: first
        ? `Invalid json field "${first.field}": ${first.error}`
        : "Invalid json field(s)",
    };
  }
  for (const [k, v] of Object.entries(result.fields)) {
    opts.data[k] = v;
  }
  return { ok: true };
}

/**
 * Live language files never gain or change a top-level `funnel:` (page-level, `_common.yml` only).
 * A legacy copy the save leaves as-is does not block unrelated edits.
 */
export function liveLocaleFunnelWriteError(
  previous: Record<string, unknown> | null | undefined,
  next: Record<string, unknown>,
): string | null {
  if (JSON.stringify(previous?.funnel ?? null) === JSON.stringify(next.funnel ?? null)) return null;
  if (next.funnel === undefined || next.funnel === null) return null;
  return "funnel is page-level and lives in _common.yml, not in a language file. Set it in the Funnel tab, with funnel.* field updates, or stage it in a draft (publishing moves it to _common.yml).";
}

export async function editContent(request: ContentEditRequest): Promise<{
  success: boolean;
  error?: string;
  /** Structured live-gate code when SEO/required fields block the write. */
  errorCode?: string;
  missingFields?: string[];
  warning?: string;
  updatedSections?: unknown[];
  clearedFields?: ClearedField[];
  /** Set when errorCode === "deprecated_field". */
  deprecated?: DeprecatedFieldErrorInfo;
  /** New `{{ entry.X }}` references to deprecated fields (warning only). */
  deprecatedTemplateRefs?: DeprecatedTemplateRef[];
  /** Set when errorCode === "broken_internal_links". */
  brokenInternalLinks?: BrokenInternalLink[];
  /** Non-blocking internal-link findings (redirects, draft targets, not-yet-enforced). */
  linkWarnings?: InternalLinkWarning[];
  /** Form location problems that did not block this save (drafts, untouched forms). */
  formLocationWarnings?: FormLocationIssue[];
  /** Set when a form location error blocked the save. */
  formLocationIssues?: FormLocationIssue[];
}> {
  const { contentType, slug, locale: rawLocale, operations: requestOperations, variant, version, contentRoot } = request;
  // Use per-site ContentIndex when provided (avoids resolving files against default site)
  const ci = request.ci ?? contentIndex;
  
  // Normalize locale to prevent es-ES, en-US etc from causing file lookup failures
  const locale = normalizeLocale(rawLocale);

  const lock = abCheckPageLock(contentType, slug, contentRoot ?? ci.contentRoot);
  if (lock) return { success: false, error: lock.error, errorCode: lock.code };
  
  // Validate that version is not provided without a variant
  const hasVariant = variant !== undefined && variant !== null && variant !== "";
  const hasValidVersion = version !== undefined && version !== null && Number.isFinite(version);
  if (hasValidVersion && !hasVariant) {
    return { success: false, error: "version cannot be provided without variant" };
  }

  const draftWriteGate = rejectLiveWriteIfDraft({
    contentType,
    slug,
    locale,
    variant: hasVariant ? variant : undefined,
    contentRoot,
  });
  if (!draftWriteGate.ok) {
    return { success: false, error: draftWriteGate.error };
  }

  const seoExtract = extractSeoUpdatesFromOps(
    requestOperations as Array<{ action?: string; path?: string; value?: unknown }>,
  );
  if (seoExtract.commonSeo) {
    return {
      success: false,
      error:
        "Unknown seo.* field. Known: seo.main_keyword, seo.kw_monthly_volume, seo.kw_difficulty, seo.pillar_path, seo.is_pillar. seo.* always writes the locale file (not _common.yml).",
    };
  }
  const seoUpdates = seoExtract.seoUpdates;
  const operations =
    Object.keys(seoUpdates).length > 0 ? (seoExtract.rest as typeof requestOperations) : requestOperations;
  if (Object.keys(seoUpdates).length > 0 && operations.length === 0) {
    const seoResult = writeSeoFields({
      contentType,
      slug,
      locale,
      updates: seoUpdates,
      author: request.author,
      contentRoot,
      variant: hasVariant ? variant : undefined,
      ci,
    });
    if (!seoResult.success) {
      return { success: false, error: seoResult.error, errorCode: seoResult.code };
    }
    return { success: true, updatedSections: [] };
  }

  for (const op of operations) {
    if (op.action === "update_field" && op.path === "slug") {
      if (!hasVariant) {
        return {
          success: false,
          error:
            "Locale URL slug cannot be changed via update_field. Use POST /api/content/rename-slug instead.",
        };
      }
      // Drafts stage this language's own slug; URL ownership is checked at publish.
      if (typeof op.value !== "string" || !isSlug(op.value.trim())) {
        return {
          success: false,
          error: "Invalid slug format. Use lowercase letters, numbers, and hyphens only.",
          errorCode: "invalid_locale_slug",
        };
      }
    }
    if (
      op.action === "update_field" &&
      typeof op.path === "string" &&
      (op.path === "funnel" || op.path.startsWith("funnel."))
    ) {
      return {
        success: false,
        error:
          "funnel.* must write _common.yml via the Funnel API or applyFieldUpdates — not editContent (locale YAML).",
      };
    }
  }

  const deprecatedGate = checkDeprecatedWrites({
    contentType,
    slug,
    contentRoot,
    updates: updateFieldOpsToWrites(operations),
  });
  if (!deprecatedGate.ok) {
    return {
      success: false,
      error: deprecatedGate.error,
      errorCode: deprecatedGate.code,
      deprecated: deprecatedErrorInfo(deprecatedGate),
    };
  }
  
  try {
    // Attached shared-layout: reject entry structural overlays and layout/menu writes
    const attachedStructuralErr = rejectAttachedStructuralEdit(contentType, slug, contentRoot);
    if (attachedStructuralErr) {
      const hasTopologySectionOps = operations.some((op) => {
        if (
          op.action === "add_section" ||
          op.action === "remove_section" ||
          op.action === "reorder_sections" ||
          op.action === "duplicate_section" ||
          op.action === "replace_all_sections"
        ) {
          return true;
        }
        if (
          (op.action === "add_item" || op.action === "remove_item") &&
          (op as { path?: string }).path === "sections"
        ) {
          return true;
        }
        return false;
      });
      // Topology changes must target the type shell — never the attached overlay.
      if (hasTopologySectionOps && !isTypeLayoutTarget(request.layoutTarget)) {
        return { success: false, error: attachedStructuralErr };
      }
      const hasSectionOps = operations.some((op) => {
        if (
          op.action === "add_section" ||
          op.action === "remove_section" ||
          op.action === "reorder_sections" ||
          op.action === "duplicate_section" ||
          op.action === "update_section" ||
          op.action === "replace_all_sections" ||
          op.action === "add_item" ||
          op.action === "remove_item"
        ) {
          return true;
        }
        if (op.action === "update_field") {
          const p = (op as { path?: string }).path || "";
          return p === "layout" || p.startsWith("layout.") || p.startsWith("sections");
        }
        return false;
      });
      if (request.layoutTarget === "entry" && hasSectionOps) {
        return { success: false, error: attachedStructuralErr };
      }
      // Always reject layout field updates on attached entries (even without layoutTarget)
      const hasLayoutWrite = operations.some(
        (op) =>
          op.action === "update_field" &&
          (((op as { path?: string }).path || "") === "layout" ||
            ((op as { path?: string }).path || "").startsWith("layout.")),
      );
      if (hasLayoutWrite && !isTypeLayoutTarget(request.layoutTarget)) {
        return { success: false, error: attachedStructuralErr };
      }
    }

    // Forced type shell: load/write shared template.{locale}.yml (or legacy single.*) / variant
    if (isTypeLayoutTarget(request.layoutTarget)) {
      const folder = getFolder(contentType);
      const rootPath = contentRoot
        ? (path.isAbsolute(contentRoot) ? contentRoot : path.join(process.cwd(), contentRoot))
        : path.join(process.cwd(), getDefaultContentRootName());
      const typeDir = path.join(rootPath, folder);
      const templateFilePath = resolveTemplateLocalePath(typeDir, locale, {
        variant: hasVariant ? variant : undefined,
        fallbackLocale: "",
      });
      if (!fs.existsSync(templateFilePath)) {
        if (hasVariant && variant) {
          const gone = diagnoseMissingVariant({
            contentType,
            // Template shells live at the type root (versioning slug), not the entry folder.
            slug: TEMPLATE_VERSIONING_SLUG,
            locale,
            variant,
            contentRoot,
          });
          return { success: false, error: gone.error, errorCode: gone.code };
        }
        return {
          success: false,
          error: `Shared template not found: ${folder}/${liveTemplateBasename(locale)}`,
        };
      }
      const rawTemplate = fs.readFileSync(templateFilePath, "utf-8");
      const templateLocaleData = (ci.safeYamlLoad(rawTemplate) as Record<string, unknown>) || {};
      return applySeoUpdatesAfterWrite(
        handleSharedTemplateEdit({
        contentType,
        slug,
        locale,
        operations,
        localeData: templateLocaleData,
        filePath: templateFilePath,
        author: request.author,
        contentRoot,
        database: request.database,
        ci,
        // Draft template variants must not fan out onto live sibling shells
        skipSharedLayoutFanOut: hasVariant || request.skipSharedLayoutFanOut,
      }),
        seoUpdates,
        {
          contentType,
          slug,
          locale,
          author: request.author,
          contentRoot,
          variant: hasVariant ? variant : undefined,
          ci,
        },
      );
    }

    const { data: localeData, filePath, error: loadError, isSharedTemplate } = ci.loadLocaleData(contentType, slug, locale, variant, version);
    if (!localeData || loadError) {
      if (hasVariant && variant) {
        const gone = diagnoseMissingVariant({
          contentType,
          slug,
          locale,
          variant,
          contentRoot,
        });
        return { success: false, error: gone.error, errorCode: gone.code };
      }
      return { success: false, error: loadError || `Content file not found` };
    }

    // For DB-backed single pages the localeData points at the shared template.
    // We must NOT write variable-field changes back to that shared file — instead
    // we patch only the specific entry in the database file cache.
    // layoutTarget "entry" forces per-entry overlay writes even when load hit the template.
    if (isSharedTemplate && request.layoutTarget !== "entry") {
      // Top-level field ops (e.g. "meta", "schema") must NEVER touch the shared
      // template — they belong in the per-entry locale file for this slug.
      // Create it if it doesn't exist yet.
      const allTopLevelFields = operations.length > 0 && operations.every(
        op => op.action === "update_field" && !op.path.startsWith("sections.")
      );
      if (allTopLevelFields) {
        return applySeoUpdatesAfterWrite(
          writeTopLevelFieldsToPerEntryFile({ contentType, slug, locale, operations, author: request.author, contentRoot }),
          seoUpdates,
          {
            contentType,
            slug,
            locale,
            author: request.author,
            contentRoot,
            variant: hasVariant ? variant : undefined,
            ci,
          },
        );
      }
      return applySeoUpdatesAfterWrite(
        handleSharedTemplateEdit({
          contentType,
          slug,
          locale,
          operations,
          localeData,
          filePath,
          author: request.author,
          contentRoot,
          database: request.database,
          ci,
          skipSharedLayoutFanOut: request.skipSharedLayoutFanOut,
        }),
        seoUpdates,
        {
          contentType,
          slug,
          locale,
          author: request.author,
          contentRoot,
          variant: hasVariant ? variant : undefined,
          ci,
        },
      );
    }

    // layoutTarget "entry" while load resolved to shared template: create/write per-entry file
    if (isSharedTemplate && request.layoutTarget === "entry") {
      const blocked = rejectAttachedStructuralEdit(contentType, slug, contentRoot);
      if (blocked) {
        const hasStructural = operations.some((op) => {
          if (op.action === "update_field") {
            const p = (op as { path?: string }).path || "";
            return !p || p.startsWith("sections") || p === "layout" || p.startsWith("layout.");
          }
          return op.action !== "update_field";
        });
        // Data-only top-level fields still allowed
        const allTopLevelDataFields = operations.length > 0 && operations.every(
          (op) =>
            op.action === "update_field" &&
            !((op as { path?: string }).path || "").startsWith("sections") &&
            ((op as { path?: string }).path || "") !== "layout" &&
            !((op as { path?: string }).path || "").startsWith("layout."),
        );
        if (!allTopLevelDataFields) {
          return { success: false, error: blocked };
        }
      }
      const allTopLevelFields = operations.length > 0 && operations.every(
        op => op.action === "update_field" && !op.path.startsWith("sections.")
      );
      if (allTopLevelFields) {
        return applySeoUpdatesAfterWrite(
          writeTopLevelFieldsToPerEntryFile({ contentType, slug, locale, operations, author: request.author, contentRoot }),
          seoUpdates,
          {
            contentType,
            slug,
            locale,
            author: request.author,
            contentRoot,
            variant: hasVariant ? variant : undefined,
            ci,
          },
        );
      }
      // Section ops on entry overlay — writeTopLevel style for sections via per-entry path
      return applySeoUpdatesAfterWrite(
        writeEntryOverlayOps({
          contentType,
          slug,
          locale,
          operations,
          author: request.author,
          contentRoot,
          ci,
        }),
        seoUpdates,
        {
          contentType,
          slug,
          locale,
          author: request.author,
          contentRoot,
          variant: hasVariant ? variant : undefined,
          ci,
        },
      );
    }

    // For attached shared-template entries that have their own per-entry file
    // (isSharedTemplate=false), the client sends indices relative to the fully
    // merged view (template + per-entry). This applies to DB-backed types AND
    // static types with single_template: true — both use mergeSingleTemplate.
    // Translate update_section / sections.N.* update_field indices from the merged
    // view to the per-entry local indices before applying, so we write to the
    // correct section. Template-owned sections (including layout keys like
    // maxWidth / paddingX from the X Spacing popover) must be forwarded to
    // template.{locale}.yml — otherwise Apply writes ignored stubs into the entry
    // file (attached merges use dataOnly and drop entry sections).
    // Detached entries own full structure (entry-only indices); never remap or
    // forward ops to template.{locale}.yml.
    const usesSharedTemplate =
      !isEntryDetached(contentType, slug, contentRoot) &&
      typeUsesSharedTemplate(getContentTypeConfig(contentType, contentRoot));
    let resolvedOperations = operations;
    let forwardedTemplateOps = false;
    /** True when stub scrub removed overlay section leftovers (worth rewriting entry YAML). */
    let entryOverlayScrubDirty = false;
    const needsSharedSectionRemap =
      usesSharedTemplate &&
      operations.some(
        (op) =>
          op.action === "update_section" ||
          (op.action === "update_field" &&
            typeof (op as { path?: string }).path === "string" &&
            /^sections\.\d+\./.test((op as { path: string }).path)),
      );
    if (needsSharedSectionRemap) {
      const mergedTemplate = mergeSingleTemplate(contentType, locale, slug, undefined, contentRoot);
      const mergedSections = Array.isArray(mergedTemplate?.sections)
        ? (mergedTemplate!.sections as Record<string, unknown>[])
        : [];

      if (mergedSections.length > 0) {
        const localSections = Array.isArray(localeData.sections)
          ? (localeData.sections as Record<string, unknown>[])
          : [];

        const translated: EditOperation[] = [];
        const templateOps: EditOperation[] = [];
        for (const op of operations) {
          if (op.action === "update_section") {
            // Resolve the section identity from the merged view.
            const mergedSection = mergedSections[op.index] as Record<string, unknown> | undefined;
            const sectionCandidates = sectionIdCandidates(mergedSection);

            // Try to find it by identity in the per-entry local file (either field).
            const localIdx = sectionCandidates.length > 0
              ? localSections.findIndex(
                  s => sectionCandidates.some(c => sectionMatchesId(s as Record<string, unknown>, c))
                )
              : -1;

            if (localIdx === -1) {
              // Section lives in the shared template — collect it for a separate
              // write to template.{locale}.yml via handleSharedTemplateEdit.
              templateOps.push(op);
              continue;
            }

            translated.push({ ...op, index: localIdx });
            continue;
          }

          if (op.action === "update_field") {
            const fieldPathFull = (op as { path?: string }).path || "";
            const m = fieldPathFull.match(/^sections\.(\d+)\.(.+)$/);
            if (!m) {
              translated.push(op);
              continue;
            }
            const mergedIdx = parseInt(m[1], 10);
            const fieldPath = m[2];
            const mergedSection = mergedSections[mergedIdx] as Record<string, unknown> | undefined;
            const sectionCandidates = sectionIdCandidates(mergedSection);
            const localIdx = sectionCandidates.length > 0
              ? localSections.findIndex(
                  s => sectionCandidates.some(c => sectionMatchesId(s as Record<string, unknown>, c))
                )
              : -1;

            // Per-entry-only sections stay on the entry file. Everything else in the
            // attached merged view is template-owned — including layout keys from the
            // X Spacing popover — and must hit template.{locale}.yml.
            if (mergedSection?._perEntrySource) {
              translated.push({
                ...op,
                path: `sections.${localIdx >= 0 ? localIdx : mergedIdx}.${fieldPath}`,
              } as EditOperation);
              continue;
            }

            templateOps.push(op);
            continue;
          }

          translated.push(op);
        }
        resolvedOperations = translated;

        // Forward any template-owned ops to the shared template file.
        if (templateOps.length > 0) {
          // The per-entry file is at 4geeks-com/{type}/{slug}/{locale}.yml
          // Two levels up is 4geeks-com/{type}/ where template.{locale}.yml lives.
          const templateFilePath = resolveTemplateLocalePath(
            path.dirname(path.dirname(filePath)),
            locale,
            { fallbackLocale: "" },
          );
          if (fs.existsSync(templateFilePath)) {
            const rawTemplate = fs.readFileSync(templateFilePath, "utf-8");
            const templateLocaleData = (ci.safeYamlLoad(rawTemplate) as Record<string, unknown>) || {};
            const templateSections = Array.isArray(templateLocaleData.sections)
              ? (templateLocaleData.sections as Record<string, unknown>[])
              : [];

            // Remap merged-view indices to on-disk template indices by section id.
            const remappedTemplateOps: EditOperation[] = templateOps.map((op) => {
              if (op.action === "update_section") {
                const mergedSection = mergedSections[op.index] as Record<string, unknown> | undefined;
                const candidates = sectionIdCandidates(mergedSection);
                const tplIdx = candidates.length > 0
                  ? templateSections.findIndex((s) =>
                      candidates.some((c) => sectionMatchesId(s, c)),
                    )
                  : -1;
                return tplIdx >= 0 ? ({ ...op, index: tplIdx } as EditOperation) : op;
              }
              if (op.action === "update_field") {
                const fieldPathFull = (op as { path?: string }).path || "";
                const m = fieldPathFull.match(/^sections\.(\d+)\.(.+)$/);
                if (!m) return op;
                const mergedSection = mergedSections[parseInt(m[1], 10)] as
                  | Record<string, unknown>
                  | undefined;
                const candidates = sectionIdCandidates(mergedSection);
                const tplIdx = candidates.length > 0
                  ? templateSections.findIndex((s) =>
                      candidates.some((c) => sectionMatchesId(s, c)),
                    )
                  : -1;
                if (tplIdx < 0) return op;
                return {
                  ...op,
                  path: `sections.${tplIdx}.${m[2]}`,
                } as EditOperation;
              }
              return op;
            });

            const templateResult = handleSharedTemplateEdit({
              contentType,
              slug,
              locale,
              operations: remappedTemplateOps,
              localeData: templateLocaleData,
              filePath: templateFilePath,
              author: request.author,
              contentRoot,
              database: request.database,
              ci,
              skipSharedLayoutFanOut: request.skipSharedLayoutFanOut,
            });
            if (!templateResult.success) {
              return { success: false, error: templateResult.error };
            }
            forwardedTemplateOps = true;

            // Drop identity-less stubs previously written into the entry overlay.
            if (Array.isArray(localeData.sections)) {
              const beforeScrub = localeData.sections as unknown[];
              const afterScrub = beforeScrub.filter((s) =>
                keepSectionAfterTypelessScrub(s, false),
              );
              if (afterScrub.length !== beforeScrub.length) {
                entryOverlayScrubDirty = true;
              }
              localeData.sections = afterScrub;
            }
          }
        }
      }
    }

    // Layout-only Apply (e.g. X Spacing maxWidth) on attached entries: all ops were
    // written to template.{locale}.yml. Persist stub scrub on the entry only when
    // leftovers were actually removed (avoid empty writes / false redirects events).
    if (forwardedTemplateOps && resolvedOperations.length === 0) {
      if (entryOverlayScrubDirty && Array.isArray(localeData.sections)) {
        const scrubbedYaml = safeYamlDump(localeData, {
          lineWidth: -1,
          noRefs: true,
          quotingType: '"',
          forceQuotes: false,
        });
        fs.writeFileSync(filePath, scrubbedYaml, "utf-8");
        markFileAsModified(filePath, request.author, undefined, contentRoot);
      }
      const mergedAfter = mergeSingleTemplate(contentType, locale, slug, undefined, contentRoot);
      return {
        success: true,
        updatedSections: Array.isArray(mergedAfter?.sections)
          ? (mergedAfter!.sections as unknown[])
          : [],
      };
    }

    // Handle reorder_sections for shared-template per-entry pages (DB-backed or
    // static single_template types). The client sends merged-view indices. We must
    // translate them appropriately:
    //   • Both template sections   → forward reorder to the shared template file; swap
    //                                _insertAfterSectionId anchors in the per-entry data.
    //   • Both per-entry sections  → translate merged indices to local per-entry indices
    //                                and apply the reorder directly to localeData.
    //   • Boundary (mixed)         → explicit error; moving across template/per-entry
    //                                boundary is not supported.
    if (usesSharedTemplate && resolvedOperations.some(op => op.action === "reorder_sections")) {
      const mergedView = mergeSingleTemplate(contentType, locale, slug, undefined, contentRoot);
      const mergedSections = Array.isArray(mergedView?.sections)
        ? (mergedView!.sections as Record<string, unknown>[])
        : [];

      // Helper: canonical section identity (section_id, legacy id fallback) as string|null
      const getSectionId = (s: Record<string, unknown>): string | null =>
        canonicalSectionId(s) ?? null;

      const opsToRemove = new Set<number>();

      for (let opIdx = 0; opIdx < resolvedOperations.length; opIdx++) {
        const op = resolvedOperations[opIdx];
        if (op.action !== "reorder_sections") continue;

        const fromIdx = (op as { from: number }).from;
        const toIdx = (op as { to: number }).to;
        const fromSection = mergedSections[fromIdx] as Record<string, unknown> | undefined;
        const toSection = mergedSections[toIdx] as Record<string, unknown> | undefined;

        if (!fromSection || !toSection) {
          throw new Error(`Invalid section indices for reorder: from=${fromIdx} to=${toIdx} (merged view has ${mergedSections.length} sections)`);
        }

        const fromIsPerEntry = !!fromSection._perEntrySource;
        const toIsPerEntry = !!toSection._perEntrySource;

        if (!fromIsPerEntry && !toIsPerEntry) {
          // Both are template sections: forward reorder to shared template file
          const templateFilePath = resolveTemplateLocalePath(
            path.dirname(path.dirname(filePath)),
            locale,
            { fallbackLocale: "" },
          );

          if (!fs.existsSync(templateFilePath)) {
            throw new Error(`Shared template file not found: ${templateFilePath}`);
          }

          const rawTemplate = fs.readFileSync(templateFilePath, "utf-8");
          const templateData = (contentIndex.safeYamlLoad(rawTemplate) as Record<string, unknown>) || {};
          const previousTemplateData = cloneYamlData(templateData);
          const templateSections = Array.isArray(templateData.sections)
            ? (templateData.sections as Record<string, unknown>[])
            : [];

          const fromId = getSectionId(fromSection);
          const toId = getSectionId(toSection);

          // Resolve template-file indices by section identity (avoids merged-vs-template
          // index divergence). Match either identity field on the template side.
          const tplFrom = fromId ? templateSections.findIndex(s => sectionMatchesId(s, fromId)) : -1;
          const tplTo = toId ? templateSections.findIndex(s => sectionMatchesId(s, toId)) : -1;

          if (tplFrom === -1 || tplTo === -1) {
            throw new Error(`Could not find template sections by ID (from="${fromId}", to="${toId}") — sections may lack identity fields`);
          }

          const [moved] = templateSections.splice(tplFrom, 1);
          templateSections.splice(tplTo, 0, moved);
          templateData.sections = templateSections;

          stampLocaleYamlBeforeWrite({
            data: templateData,
            previous: previousTemplateData,
            operations: [{ action: "reorder_sections", from: tplFrom, to: tplTo } as EditOperation],
            contentType,
            slug,
            locale,
            filePath: templateFilePath,
            contentRoot,
            author: request.author,
            ci: contentIndex,
          });
          const updatedYaml = safeYamlDump(templateData, {
            lineWidth: -1,
            noRefs: true,
            quotingType: '"',
            forceQuotes: false,
          });
          fs.writeFileSync(templateFilePath, updatedYaml, "utf-8");
          markFileAsModified(templateFilePath, request.author, undefined, contentRoot);

          // Swap _insertAfterSectionId anchors that pointed to either moved section,
          // so per-entry sections keep their intended visual position relative to
          // neighbours. Anchors may have been written against either identity field,
          // so match all candidates; rewrite to the canonical id.
          if (fromId && toId) {
            const fromCandidates = sectionIdCandidates(fromSection);
            const toCandidates = sectionIdCandidates(toSection);
            const localSections = Array.isArray(localeData.sections)
              ? (localeData.sections as Record<string, unknown>[])
              : [];
            for (const s of localSections) {
              const anchor = s._insertAfterSectionId;
              if (typeof anchor !== "string") continue;
              if (fromCandidates.includes(anchor)) s._insertAfterSectionId = toId;
              else if (toCandidates.includes(anchor)) s._insertAfterSectionId = fromId;
            }
          }

          // Remove the reorder op so it is NOT applied to the per-entry file array
          opsToRemove.add(opIdx);

        } else if (fromIsPerEntry && toIsPerEntry) {
          // Both are per-entry sections: find their local indices in the per-entry file
          const localSections = Array.isArray(localeData.sections)
            ? (localeData.sections as Record<string, unknown>[])
            : [];
          const fromId = getSectionId(fromSection);
          const toId = getSectionId(toSection);
          const localFrom = fromId ? localSections.findIndex(s => sectionMatchesId(s, fromId)) : -1;
          const localTo = toId ? localSections.findIndex(s => sectionMatchesId(s, toId)) : -1;

          if (localFrom === -1 || localTo === -1) {
            throw new Error(`Per-entry sections not found in local file (from="${fromId}", to="${toId}")`);
          }

          // Apply the reorder directly to localeData (written to per-entry file at end of editContent)
          const [moved] = localSections.splice(localFrom, 1);
          localSections.splice(localTo, 0, moved);

          // Remove from resolvedOperations to prevent double-apply via applyOperation
          opsToRemove.add(opIdx);

        } else {
          // Boundary move: one template section + one per-entry section.
          // We handle this by updating _insertAfterSectionId on the per-entry section
          // so it appears in the new visual position within this entry's merged view.
          // The shared template file is NOT modified — this only affects this entry.
          const localSections = Array.isArray(localeData.sections)
            ? (localeData.sections as Record<string, unknown>[])
            : [];

          let perEntrySectionId: string | null;
          let newAnchorId: string | null;

          if (fromIsPerEntry) {
            // Per-entry section moving past a template section
            perEntrySectionId = getSectionId(fromSection);
            if (fromIdx < toIdx) {
              // Moving DOWN: anchor becomes the template section it moved past
              newAnchorId = getSectionId(toSection);
            } else {
              // Moving UP: anchor becomes the section that will be just before the new slot
              newAnchorId = toIdx > 0 ? getSectionId(mergedSections[toIdx - 1]) : null;
            }
          } else {
            // Template section moving past a per-entry section.
            // Only the per-entry section's anchor changes (template file unchanged).
            perEntrySectionId = getSectionId(toSection);
            if (fromIdx < toIdx) {
              // Template moving DOWN past per-entry: per-entry shifts up to fromIdx
              newAnchorId = fromIdx > 0 ? getSectionId(mergedSections[fromIdx - 1]) : null;
            } else {
              // Template moving UP past per-entry: per-entry shifts down to fromIdx
              newAnchorId = getSectionId(fromSection);
            }
          }

          if (!perEntrySectionId) {
            throw new Error("Cannot resolve per-entry section ID for boundary reorder");
          }

          const localSection = localSections.find(s => sectionMatchesId(s, perEntrySectionId));
          if (!localSection) {
            throw new Error(`Per-entry section "${perEntrySectionId}" not found in local per-entry file`);
          }

          localSection._insertAfterSectionId = newAnchorId;
          opsToRemove.add(opIdx);
        }
      }

      if (opsToRemove.size > 0) {
        resolvedOperations = resolvedOperations.filter((_, i) => !opsToRemove.has(i));
      }
    }

    // Apply all operations to the locale data (this is what gets saved)
    const previousLocaleData = cloneYamlData(localeData);
    const clearedFields: ClearedField[] = [];
    const skipIdentityValidationIndexes = new Set<number>();
    for (const operation of resolvedOperations) {
      const opResult = applyOperation(localeData, operation, { contentRoot, locale });
      if (opResult.clearedFields?.length) {
        clearedFields.push(...opResult.clearedFields);
      }
      if (typeof opResult.insertedSectionIndex === "number") {
        // Newly duplicated sections may be invalid until staff re-sets conversion/ecommerce.
        // Allow the duplicate write itself; later saves scope to touched sections;
        // publish still validates the full document.
        skipIdentityValidationIndexes.add(opResult.insertedSectionIndex);
      }
    }

    // Strip null/non-object entries, then typeless leftovers on files that own
    // full structure. Attached overlays keep identity patches (`section_id` / `_remove`).
    if (Array.isArray(localeData.sections)) {
      const ownsFullStructure =
        isSharedTemplateBasename(path.basename(filePath)) ||
        isEntryDetached(contentType, slug, contentRoot) ||
        !isSharedLayoutType(contentType, contentRoot);
      localeData.sections = (localeData.sections as unknown[]).filter((s) =>
        keepSectionAfterTypelessScrub(s, ownsFullStructure),
      );
    }

    // Validate conversion / CTA / product-scope identity before writing to disk.
    // Only touched sections (live, draft, variant); publish/promote always full
    // (versioning routes).
    if (Array.isArray(localeData.sections)) {
      const identityErr = validateDocIdentity(
        localeData,
        identityValidateOptsForWrite({
          operations: resolvedOperations,
          skipIdentityIndexes: skipIdentityValidationIndexes,
          contentType,
          contentSlug: slug,
        }),
      );
      if (identityErr) {
        return { success: false, error: identityErr };
      }
      const faqListingErr = validateFaqListingSections(localeData);
      if (faqListingErr) {
        return { success: false, error: faqListingErr };
      }
    }

    // Reject obsolete consent keys before writing to disk.
    const consentErr = getConsentKeyError(localeData);
    if (consentErr) {
      return { success: false, error: consentErr };
    }

    const legacySingleErr = getLegacySingleVarWriteError(localeData);
    if (legacySingleErr) {
      return { success: false, error: legacySingleErr, errorCode: "legacy_single_template_var" };
    }


    const jsonSchemaGate = enforceTouchedJsonFieldSchemas({
      data: localeData,
      touchedPaths: touchedPathsFromOperations(resolvedOperations),
      contentType,
      contentRoot,
    });
    if (!jsonSchemaGate.ok) {
      return { success: false, error: jsonSchemaGate.error };
    }

    // Live locale writes: require resolved meta + editor.required fields.
    // Draft variant files and shared template.*.yml (legacy single.*) edits skip this gate.
    const writingSharedTemplate = isSharedTemplateBasename(path.basename(filePath));
    const writingLiveLocale = !hasVariant && !writingSharedTemplate;
    const funnelErr = writingLiveLocale ? liveLocaleFunnelWriteError(previousLocaleData, localeData) : null;
    if (funnelErr) return { success: false, error: funnelErr, errorCode: "funnel_in_language_file" };
    let linkWarnings: InternalLinkWarning[] = [];
    let formLocationWarnings: FormLocationIssue[] = [];
    if (writingLiveLocale) {
      const commonForGate = ci.loadCommonData(contentType, slug) || {};
      const mergedForGate = deepMerge(commonForGate, localeData) as Record<
        string,
        unknown
      >;
      const gateTouchedPaths = touchedPathsFromOperations(resolvedOperations);
      const gateIntent = liveSeoGateIntentFromOperations(resolvedOperations);
      const seoGateErr = evaluateLiveEntrySeoAndRequiredFields({
        contentType,
        slug,
        locale,
        pageData: mergedForGate,
        contentRoot,
        mode: gateIntent === "publish" ? "publish" : "live_update",
        intent: gateIntent,
        touchedPaths: gateTouchedPaths,
        isDraftWrite: false,
      });
      if (seoGateErr) {
        return {
          success: false,
          error: seoGateErr.message,
          errorCode: seoGateErr.code,
          missingFields: seoGateErr.missing_fields,
        };
      }
      const linkGate = internalLinkGateForWrite({
        pageData: mergedForGate,
        locale,
        contentRoot,
        ci,
        pageIsDraft: false,
        intent: gateIntent === "publish" ? "publish" : "save",
      });
      if (linkGate.blocked) return linkGate.blocked;
      linkWarnings = linkGate.linkWarnings;
      if (gateIntent === "publish") {
        const consentGate = runConsentGate({ pageData: mergedForGate, contentRoot });
        if (consentGate.failure) {
          return {
            success: false,
            error: consentGate.failure.message,
            errorCode: consentGate.failure.code,
          };
        }
      }
      const locationGate = runFormLocationGate({ pageData: mergedForGate, contentType, contentRoot });
      const blocksLocation =
        locationGate.errors.length > 0 &&
        (gateIntent === "publish" ||
          editTouchesFormLocation(locationGate, {
            paths: gateTouchedPaths,
            sectionIndexes: collectTouchedSectionIndexes(resolvedOperations as never),
          }));
      if (blocksLocation) {
        return {
          success: false,
          error: formLocationBlockMessage(locationGate.errors),
          errorCode: locationGate.errors[0]!.code,
          formLocationIssues: locationGate.errors,
        };
      }
      formLocationWarnings = [...locationGate.errors, ...locationGate.warnings];
      {
        const landingPath = landingPathForEntry(contentType, slug, contentRoot);
        if (landingPath) {
          const adsGate = runAdsAccountLocationGate({ landingPath, contentType, contentRoot });
          if (adsGate.errors.length > 0 && gateIntent === "publish") {
            return {
              success: false,
              error: adsAccountLocationBlockMessage(adsGate.errors),
              errorCode: adsGate.errors[0]!.code,
            };
          }
          for (const w of [...adsGate.errors, ...adsGate.warnings]) {
            formLocationWarnings.push({
              code: w.code,
              message: w.message,
              property_path: w.property_path,
              fix_field_path: w.fix_field_path,
            });
          }
        }
      }
    } else if (hasVariant && !writingSharedTemplate) {
      const commonForGate = ci.loadCommonData(contentType, slug) || {};
      const draftPage = deepMerge(commonForGate, localeData) as Record<string, unknown>;
      linkWarnings = internalLinkGateForWrite({
        pageData: draftPage,
        locale,
        contentRoot,
        ci,
        pageIsDraft: true,
      }).linkWarnings;
      const locationGate = runFormLocationGate({ pageData: draftPage, contentType, contentRoot });
      formLocationWarnings = [...locationGate.errors, ...locationGate.warnings];
      {
        const landingPath = landingPathForEntry(contentType, slug, contentRoot);
        if (landingPath) {
          const adsGate = runAdsAccountLocationGate({ landingPath, contentType, contentRoot });
          for (const w of [...adsGate.errors, ...adsGate.warnings]) {
            formLocationWarnings.push({
              code: w.code,
              message: w.message,
              property_path: w.property_path,
              fix_field_path: w.fix_field_path,
            });
          }
        }
      }
    }

    // Write locale data back to file (without _common.yml content)
    stampLocaleYamlBeforeWrite({
      data: localeData,
      previous: previousLocaleData,
      operations: resolvedOperations,
      contentType,
      slug,
      locale,
      filePath,
      contentRoot,
      author: request.author,
      ci,
    });
    const updatedYaml = safeYamlDump(localeData, {
      lineWidth: -1, // Don't wrap lines
      noRefs: true,
      quotingType: '"',
      forceQuotes: false,
    });
    
    fs.writeFileSync(filePath, updatedYaml, "utf-8");
    if (variant) notifyVariantWritten(filePath, { author: request.author, contentRoot });

    if (Object.keys(seoUpdates).length === 0) {
      markFileAsModified(filePath, request.author, undefined, contentRoot);
    }

    if (Object.keys(seoUpdates).length > 0) {
      const seoResult = writeSeoFields({
        contentType,
        slug,
        locale,
        updates: seoUpdates,
        author: request.author,
        contentRoot,
        variant: hasVariant ? variant : undefined,
        ci,
      });
      if (!seoResult.success) {
        return { success: false, error: seoResult.error, errorCode: seoResult.code };
      }
    }
    
    // Note: GitHub commits are now handled manually via /api/github/commit endpoint
    // Changes are saved locally and users commit when ready
    
    const commonData = ci.loadCommonData(contentType, slug);
    const mergedContent = commonData
      ? deepMerge(commonData, localeData)
      : localeData;
    const updatedSections = (mergedContent.sections as unknown[]) || [];

    // Live locale only: enqueue entry-preview capture when needed (Cloudflare queue).
    // Bulk-meta sets skipPreviewCapture to avoid N preview jobs for SEO-only writes.
    if (!hasVariant && !request.skipPreviewCapture) {
      void scheduleEntryPreviewCaptureAfterSave({
        contentType,
        slug,
        locale,
        contentRoot,
        entry: mergedContent as Record<string, unknown>,
      });
    }

    const deprecatedTemplateRefs = findNewDeprecatedVarRefs(
      previousLocaleData.sections,
      localeData.sections,
      getDeprecatedFieldsForType(contentType, contentRoot),
    );

    return {
      success: true,
      updatedSections,
      ...(clearedFields.length > 0 ? { clearedFields } : {}),
      ...(deprecatedTemplateRefs.length > 0 ? { deprecatedTemplateRefs } : {}),
      ...(linkWarnings.length > 0 ? { linkWarnings } : {}),
      ...(formLocationWarnings.length > 0 ? { formLocationWarnings } : {}),
    };
  } catch (error) {
    log.error({ err: error }, "Content edit error:");
    if (error instanceof CorruptedTemplateValueError) {
      return { success: false, error: error.message, errorCode: error.code };
    }
    return { success: false, error: error instanceof Error ? error.message : "Unknown error" };
  }
}

async function scheduleEntryPreviewCaptureAfterSave(opts: {
  contentType: string;
  slug: string;
  locale: string;
  contentRoot?: string;
  entry: Record<string, unknown>;
}): Promise<void> {
  try {
    const { getSiteContextMap } = await import("./site-manager");
    const { maybeEnqueueAfterEntrySave } = await import("./entry-preview-capture-queue");
    const root = opts.contentRoot
      ? path.isAbsolute(opts.contentRoot)
        ? opts.contentRoot
        : path.join(process.cwd(), opts.contentRoot)
      : null;
    let site = null as import("./site-manager").SiteContext | null;
    for (const ctx of getSiteContextMap().values()) {
      if (root && path.resolve(ctx.contentRoot) === path.resolve(root)) {
        site = ctx;
        break;
      }
      if (!root) {
        site = ctx;
        break;
      }
    }
    if (!site) return;
    await maybeEnqueueAfterEntrySave(site, {
      contentType: opts.contentType,
      slug: opts.slug,
      locale: opts.locale,
      entry: opts.entry,
    });
  } catch (err) {
    log.warn(
      { err: err instanceof Error ? err.message : String(err), ...opts },
      "[editContent] entry-preview enqueue after save failed",
    );
  }
}

/**
 * Returns true for operations that structurally change the sections array
 * on the shared template file (add, remove, reorder, or full section swap).
 */
function isStructuralOp(op: EditOperation): boolean {
  if (op.action === "add_item" && op.path === "sections") return true;
  if (op.action === "remove_item" && op.path === "sections") return true;
  if (op.action === "update_section" && (op as { structural?: boolean }).structural === true) return true;
  if (op.action === "reorder_sections") return true;
  return false;
}

/**
 * Keep only clearedTemplatePaths that are real on-disk bindings and actually
 * absent on the incoming section (ignore stale / invalid client entries).
 */
export function sanitizeClearedTemplatePaths(
  requested: string[] | undefined,
  newSection: Record<string, unknown>,
  originalTemplateSection: Record<string, unknown>,
): string[] {
  if (!requested?.length) return [];
  const varFields = extractVariableFields(originalTemplateSection);
  const allowed: string[] = [];
  for (const path of requested) {
    if (!path || !(path in varFields)) continue;
    if (getValueAtPath(newSection, path) !== undefined) continue;
    allowed.push(path);
  }
  return allowed;
}

/**
 * Keep only unboundTemplatePaths that were real bindings and are now static strings
 * (present, no `{{ … }}` in the value).
 */
export function sanitizeUnboundTemplatePaths(
  requested: string[] | undefined,
  newSection: Record<string, unknown>,
  originalTemplateSection: Record<string, unknown>,
): string[] {
  if (!requested?.length) return [];
  const varFields = extractVariableFields(originalTemplateSection);
  const allowed: string[] = [];
  for (const path of requested) {
    if (!path || !(path in varFields)) continue;
    const incoming = getValueAtPath(newSection, path);
    if (incoming === undefined) continue;
    if (typeof incoming !== "string") continue;
    if (TEMPLATE_EXPR_RE.test(incoming)) continue;
    allowed.push(path);
  }
  return allowed;
}

/**
 * Re-bind one field value to its template expression without dropping surrounding
 * literal text (e.g. `"{{ single.title }} test"` stays intact).
 *
 * - Already contains `{{ … }}` → keep the whole string.
 * - Optional `resolved` (delivery value): equality → expression; prefix → expression + suffix.
 * - Otherwise → expression (prevents baking resolved literals into the template).
 */
export function restoreTemplateFieldValue(
  incoming: unknown,
  templateExpr: string,
  resolved?: string,
): unknown {
  if (typeof incoming !== "string") return templateExpr;
  if (TEMPLATE_EXPR_RE.test(incoming)) return incoming;
  if (typeof resolved === "string" && resolved.length > 0) {
    if (incoming === resolved) return templateExpr;
    if (incoming.startsWith(resolved)) {
      return `${templateExpr}${incoming.slice(resolved.length)}`;
    }
  }
  return templateExpr;
}

/**
 * Restores `{{ single.* }}` / `{{ global.* }}` placeholder expressions from the
 * original template section into new section data, preserving any literal text
 * around expressions. Paths in skipPaths (staff-approved clears) stay absent.
 *
 * `resolvedByPath` (optional): delivery-resolved values per dot-path so
 * `"Title test"` can become `"{{ single.title }} test"` when Title was the bind.
 */
export function restoreTemplatePlaceholders(
  newSection: Record<string, unknown>,
  originalTemplateSection: Record<string, unknown>,
  skipPaths?: Iterable<string>,
  resolvedByPath?: Record<string, string>,
  unboundPaths?: Iterable<string>,
): Record<string, unknown> {
  const varFields = extractVariableFields(originalTemplateSection);
  if (Object.keys(varFields).length === 0) return newSection;

  const skip = skipPaths ? new Set(skipPaths) : null;
  const unbound = unboundPaths ? new Set(unboundPaths) : null;
  const result = JSON.parse(JSON.stringify(newSection)) as Record<string, unknown>;
  for (const [dotPath, templateExpr] of Object.entries(varFields)) {
    if (skip?.has(dotPath)) continue;
    if (unbound?.has(dotPath)) continue;
    const incoming = getValueAtPath(result, dotPath);
    if (incoming === undefined) {
      setValueAtPath(result, dotPath, templateExpr);
      continue;
    }
    setValueAtPath(
      result,
      dotPath,
      restoreTemplateFieldValue(incoming, templateExpr, resolvedByPath?.[dotPath]),
    );
  }
  return result;
}

/**
 * Writes structural section changes (add/remove/swap) directly to the shared
 * `template.{locale}.yml` template file, preserving all `{{ }}` placeholder
 * expressions. Uses safe YAML load/dump to avoid template variable corruption.
 * For shared-layout types, fans out allowlisted topology/layout to sibling singles.
 */
function writeStructuralChangesToTemplate(opts: {
  operations: EditOperation[];
  filePath: string;
  localeData: Record<string, unknown>;
  author?: string;
  contentRoot?: string;
  contentType?: string;
  contentSlug?: string;
  locale?: string;
  requesterId?: string;
  ci?: ContentIndex;
  skipSharedLayoutFanOut?: boolean;
}): {
  success: boolean;
  error?: string;
  warning?: string;
  updatedSections?: unknown[];
  clearedFields?: ClearedField[];
} {
  const { operations, filePath, localeData, author, contentRoot, contentType, contentSlug, requesterId } = opts;
  const ci = opts.ci ?? contentIndex;

  try {
    const raw = fs.readFileSync(filePath, "utf-8");
    const templateData = (ci.safeYamlLoad(raw) as Record<string, unknown>) || {};
    const sectionsBefore = Array.isArray(templateData.sections)
      ? [...(templateData.sections as Record<string, unknown>[])]
      : [];
    const previousTemplateData = cloneYamlData(templateData);
    const clearedFields: ClearedField[] = [];

    // Annotate remove ops with sectionId for sibling fan-out
    const annotatedOps: EditOperation[] = operations.map((op) => {
      if (op.action === "remove_item" && op.path === "sections" && typeof op.index === "number") {
        const id = canonicalSectionId(sectionsBefore[op.index]);
        return id ? ({ ...op, sectionId: id } as EditOperation & { sectionId: string }) : op;
      }
      return op;
    });

    for (const op of annotatedOps) {
      // Always restore {{ single.* }} / {{ global.* }} from the on-disk template when
      // writing update_section — not only structural swaps. Code/Props saves omit
      // structural:true and previously could bake resolved HTML into template.*.yml.
      if (op.action === "update_section") {
        const templateSections = Array.isArray(templateData.sections)
          ? (templateData.sections as Record<string, unknown>[])
          : [];
        const originalTemplateSection = templateSections[op.index] as Record<string, unknown> | undefined;
        let newSectionData = op.section as Record<string, unknown>;
        if (originalTemplateSection) {
          const skipPaths = sanitizeClearedTemplatePaths(
            op.clearedTemplatePaths,
            newSectionData,
            originalTemplateSection,
          );
          const unboundPaths = sanitizeUnboundTemplatePaths(
            op.unboundTemplatePaths,
            newSectionData,
            originalTemplateSection,
          );
          newSectionData = restoreTemplatePlaceholders(
            newSectionData,
            originalTemplateSection,
            skipPaths,
            undefined,
            unboundPaths,
          );
        }
        const opResult = applyOperation(templateData, { ...op, section: newSectionData } as EditOperation, {
          contentRoot,
          locale: opts.locale,
        });
        if (opResult.clearedFields?.length) clearedFields.push(...opResult.clearedFields);
      } else {
        const opResult = applyOperation(templateData, op, { contentRoot, locale: opts.locale });
        if (opResult.clearedFields?.length) clearedFields.push(...opResult.clearedFields);
      }
    }

    // Strip null/non-object entries and typeless leftovers (template owns full structure)
    if (Array.isArray(templateData.sections)) {
      templateData.sections = (templateData.sections as unknown[]).filter((s) =>
        keepSectionAfterTypelessScrub(s, true),
      );
    }

    // Reject obsolete consent keys before writing to disk.
    const consentErrStructural = getConsentKeyError(templateData);
    if (consentErrStructural) {
      return { success: false, error: consentErrStructural };
    }
    const legacySingleStructural = getLegacySingleVarWriteError(templateData);
    if (legacySingleStructural) {
      return { success: false, error: legacySingleStructural, errorCode: "legacy_single_template_var" };
    }

    const skipIdentityIndexes = new Set<number>();
    for (const op of annotatedOps) {
      if (op.action === "add_item" && op.path === "sections") {
        const idx =
          typeof op.index === "number" && op.index >= 0
            ? op.index
            : Array.isArray(templateData.sections)
              ? (templateData.sections as unknown[]).length - 1
              : -1;
        if (idx >= 0) skipIdentityIndexes.add(idx);
      }
    }
    if (contentType && Array.isArray(templateData.sections)) {
      const identityErr = validateDocIdentity(
        templateData,
        identityValidateOptsForWrite({
          operations: annotatedOps,
          skipIdentityIndexes,
          contentType,
          contentSlug: contentSlug || contentType,
        }),
      );
      if (identityErr) {
        return { success: false, error: identityErr };
      }
      const faqListingErr = validateFaqListingSections(templateData);
      if (faqListingErr) {
        return { success: false, error: faqListingErr };
      }
    }

    if (contentType && contentSlug) {
      stampLocaleYamlBeforeWrite({
        data: templateData,
        previous: previousTemplateData,
        operations: annotatedOps,
        contentType,
        slug: contentSlug,
        locale: opts.locale,
        filePath,
        contentRoot,
        author,
        ci,
      });
    }
    const updatedYaml = safeYamlDump(templateData, {
      lineWidth: -1,
      noRefs: true,
      quotingType: '"',
      forceQuotes: false,
    });
    fs.writeFileSync(filePath, updatedYaml, "utf-8");
    markFileAsModified(filePath, author, undefined, contentRoot);

    let warning: string | undefined;

    // Fan-out to sibling locale singles for shared-layout types
    const localeFromPath =
      opts.locale ||
      (() => {
        const m = /single\.([a-z]{2}(?:-[a-z]+)?)\.yml$/i.exec(path.basename(filePath));
        return m ? m[1] : null;
      })();
    const typeConfig = contentType ? getContentTypeConfig(contentType, contentRoot) : null;
    const isSharedLayout = typeUsesSharedTemplate(typeConfig);

    if (isSharedLayout && contentType && localeFromPath && !opts.skipSharedLayoutFanOut) {
      const templateDir = path.dirname(filePath);
      const sourceSections = Array.isArray(templateData.sections)
        ? (templateData.sections as Record<string, unknown>[])
        : [];
      const fan = fanOutStructuralOpsToSiblings({
        templateDir,
        sourceLocale: localeFromPath,
        sourceSections,
        operations: annotatedOps as unknown as Array<Record<string, unknown>>,
        safeYamlLoad: (r) => ci.safeYamlLoad(r),
        dumpYaml: (d) =>
          safeYamlDump(d, { lineWidth: -1, noRefs: true, quotingType: '"', forceQuotes: false }),
        requesterId,
        onSiblingWritten: (siblingPath) => {
          markFileAsModified(siblingPath, author, undefined, contentRoot);
        },
        cleanEntryOverlaysForSectionIds: (ids) => {
          cleanSectionIdFromEntryOverlays(
            templateDir,
            ids,
            (r) => ci.safeYamlLoad(r),
            (d) =>
              safeYamlDump(d, { lineWidth: -1, noRefs: true, quotingType: '"', forceQuotes: false }),
            (p) => markFileAsModified(p, author, undefined, contentRoot),
          );
        },
      });
      if (fan.failed.length > 0) {
        return {
          success: false,
          error: `Source locale updated but sibling fan-out failed for: ${fan.failed
            .map((f) => `${f.locale} (${f.error})`)
            .join("; ")}. Succeeded: ${fan.succeeded.join(", ") || "none"}`,
        };
      }
      if (fan.manualVariantWarning) {
        warning =
          "type/version/variant changes are not auto-replicated to sibling locales. Update each locale's single template manually.";
      }
    }

    // Apply to localeData in-memory for immediate client-side update
    for (const op of operations) {
      try { applyOperation(localeData, op); } catch {}
    }

    const updatedSections = (localeData.sections as unknown[]) || [];
    return {
      success: true,
      updatedSections,
      warning,
      ...(clearedFields.length > 0 ? { clearedFields } : {}),
    };
  } catch (err) {
    log.error({ err: err }, "[editContent] Structural template write error:");
    return { success: false, error: err instanceof Error ? err.message : "Unknown error" };
  }
}

/**
 * Writes top-level field ops (e.g. `meta`) to a DB-backed entry's per-entry locale
 * file (`{slug}/en.yml`), creating it and its parent directory if absent.
 * Called when `editContent` detects all ops are top-level update_field while the
 * loaded file is the shared template — those fields must never touch the template.
 */
function writeTopLevelFieldsToPerEntryFile(opts: {
  contentType: string;
  slug: string;
  locale: string;
  operations: EditOperation[];
  author?: string;
  contentRoot?: string;
}): {
  success: boolean;
  error?: string;
  errorCode?: string;
  missingFields?: string[];
  brokenInternalLinks?: BrokenInternalLink[];
  linkWarnings?: InternalLinkWarning[];
} {
  const { contentType, slug, locale, operations, author } = opts;
  const rawRoot = opts.contentRoot ?? getDefaultContentRootName();
  const rootPath = path.isAbsolute(rawRoot) ? rawRoot : path.join(process.cwd(), rawRoot);
  try {
    const perEntryDir = path.join(rootPath, getFolder(contentType), slug);
    const perEntryPath = path.join(perEntryDir, `${locale}.yml`);

    if (!fs.existsSync(perEntryDir)) {
      fs.mkdirSync(perEntryDir, { recursive: true });
    }

    let entryData: Record<string, unknown> = {};
    if (fs.existsSync(perEntryPath)) {
      const raw = fs.readFileSync(perEntryPath, "utf-8");
      entryData = loadContentYamlObject(raw) ?? {};
    }

    const previousEntryData = cloneYamlData(entryData);
    for (const op of operations) {
      if (op.value === null || op.value === undefined) {
        delete entryData[op.path as string];
      } else {
        setValueAtPath(entryData, op.path as string, op.value);
      }
    }

    // Reject obsolete consent keys before writing to disk.
    const consentErrEntry = getConsentKeyError(entryData);
    if (consentErrEntry) {
      return { success: false, error: consentErrEntry };
    }
    const legacySingleEntry = getLegacySingleVarWriteError(entryData);
    if (legacySingleEntry) {
      return { success: false, error: legacySingleEntry, errorCode: "legacy_single_template_var" };
    }

    const jsonSchemaGate = enforceTouchedJsonFieldSchemas({
      data: entryData,
      touchedPaths: touchedPathsFromOperations(operations),
      contentType,
      contentRoot: opts.contentRoot,
    });
    if (!jsonSchemaGate.ok) {
      return { success: false, error: jsonSchemaGate.error };
    }

    const ciGate = contentIndex;
    const commonForGate = ciGate.loadCommonData(contentType, slug) || {};
    const mergedForGate = deepMerge(commonForGate, entryData) as Record<string, unknown>;
    const gateTouchedPaths = touchedPathsFromOperations(operations);
    const seoGateErr = evaluateLiveEntrySeoAndRequiredFields({
      contentType,
      slug,
      locale,
      pageData: mergedForGate,
      contentRoot: opts.contentRoot,
      mode: "live_update",
      intent: "micro",
      touchedPaths: gateTouchedPaths,
      isDraftWrite: false,
    });
    if (seoGateErr) {
      return {
        success: false,
        error: seoGateErr.message,
        errorCode: seoGateErr.code,
        missingFields: seoGateErr.missing_fields,
      };
    }
    const linkGate = internalLinkGateForWrite({
      pageData: mergedForGate,
      locale,
      contentRoot: opts.contentRoot,
      ci: ciGate,
      pageIsDraft: isDraftEntry(contentType, slug, opts.contentRoot),
    });
    if (linkGate.blocked) return linkGate.blocked;

    stampLocaleYamlBeforeWrite({
      data: entryData,
      previous: previousEntryData,
      operations,
      contentType,
      slug,
      locale,
      filePath: perEntryPath,
      contentRoot: opts.contentRoot,
      author,
    });
    const dumped = safeYamlDump(entryData, { lineWidth: -1, noRefs: true });
    fs.writeFileSync(perEntryPath, dumped, "utf-8");
    markFileAsModified(perEntryPath, author, undefined, opts.contentRoot);
    return {
      success: true,
      ...(linkGate.linkWarnings.length > 0 ? { linkWarnings: linkGate.linkWarnings } : {}),
    };
  } catch (err) {
    log.error({ err: err }, "[writeTopLevelFieldsToPerEntryFile] Error:");
    return { success: false, error: err instanceof Error ? err.message : "Unknown error" };
  }
}

/**
 * Apply arbitrary edit ops to a per-entry locale overlay (create file if needed).
 * Used when layoutTarget is "entry" and load resolved to the shared template.
 */
function writeEntryOverlayOps(opts: {
  contentType: string;
  slug: string;
  locale: string;
  operations: EditOperation[];
  author?: string;
  contentRoot?: string;
  ci?: ContentIndex;
}): {
  success: boolean;
  error?: string;
  errorCode?: string;
  updatedSections?: unknown[];
  brokenInternalLinks?: BrokenInternalLink[];
  linkWarnings?: InternalLinkWarning[];
} {
  const { contentType, slug, locale, operations, author } = opts;
  const ci = opts.ci ?? contentIndex;
  const rawRoot = opts.contentRoot ?? getDefaultContentRootName();
  const rootPath = path.isAbsolute(rawRoot) ? rawRoot : path.join(process.cwd(), rawRoot);
  try {
    const perEntryDir = path.join(rootPath, getFolder(contentType), slug);
    const perEntryPath = path.join(perEntryDir, `${locale}.yml`);
    if (!fs.existsSync(perEntryDir)) {
      fs.mkdirSync(perEntryDir, { recursive: true });
    }
    let entryData: Record<string, unknown> = {};
    if (fs.existsSync(perEntryPath)) {
      const raw = fs.readFileSync(perEntryPath, "utf-8");
      entryData = (ci.safeYamlLoad(raw) as Record<string, unknown>) || {};
    }
    const previousEntryData = cloneYamlData(entryData);
    for (const op of operations) {
      applyOperation(entryData, op, { contentRoot: opts.contentRoot, locale });
    }
    if (Array.isArray(entryData.sections)) {
      entryData.sections = (entryData.sections as unknown[]).filter((s) =>
        keepSectionAfterTypelessScrub(s, false),
      );
    }
    const consentErr = getConsentKeyError(entryData);
    if (consentErr) return { success: false, error: consentErr };
    const legacySinglePerEntry = getLegacySingleVarWriteError(entryData);
    if (legacySinglePerEntry) {
      return { success: false, error: legacySinglePerEntry, errorCode: "legacy_single_template_var" };
    }
    const linkGate = internalLinkGateForWrite({
      pageData: deepMerge(ci.loadCommonData(contentType, slug) || {}, entryData) as Record<string, unknown>,
      locale,
      contentRoot: opts.contentRoot,
      ci,
      pageIsDraft: isDraftEntry(contentType, slug, opts.contentRoot),
    });
    if (linkGate.blocked) return linkGate.blocked;
    stampLocaleYamlBeforeWrite({
      data: entryData,
      previous: previousEntryData,
      operations,
      contentType,
      slug,
      locale,
      filePath: perEntryPath,
      contentRoot: opts.contentRoot,
      author,
      ci,
    });
    fs.writeFileSync(
      perEntryPath,
      safeYamlDump(entryData, { lineWidth: -1, noRefs: true, quotingType: '"', forceQuotes: false }),
      "utf-8",
    );
    markFileAsModified(perEntryPath, author, undefined, opts.contentRoot);
    return {
      success: true,
      updatedSections: Array.isArray(entryData.sections) ? (entryData.sections as unknown[]) : [],
      ...(linkGate.linkWarnings.length > 0 ? { linkWarnings: linkGate.linkWarnings } : {}),
    };
  } catch (err) {
    log.error({ err }, "[writeEntryOverlayOps] Error:");
    return { success: false, error: err instanceof Error ? err.message : "Unknown error" };
  }
}

/**
 * Handles section/field saves for DB-backed single-page templates (e.g. blog posts,
 * programs). Instead of writing to the shared `single.en.yml` template, we identify
 * which changed fields are template variable expressions (`{{ single.X | ... }}`),
 * extract the target DB field name `X`, and patch only that entry's row in the
 * database file cache. The shared template YAML is never touched unless a structural
 * operation (add/remove section, swap variant) is explicitly requested.
 */
function handleSharedTemplateEdit(opts: {
  contentType: string;
  slug: string;
  locale: string;
  operations: EditOperation[];
  localeData: Record<string, unknown>;
  filePath: string;
  author?: string;
  contentRoot?: string;
  database?: DatabaseManager;
  ci?: ContentIndex;
  requesterId?: string;
  skipSharedLayoutFanOut?: boolean;
}): {
  success: boolean;
  error?: string;
  warning?: string;
  updatedSections?: unknown[];
  clearedFields?: ClearedField[];
} {
  const { contentType, slug, locale, operations, localeData, filePath, author, contentRoot } = opts;
  const ci = opts.ci ?? contentIndex;
  const db = opts.database ?? databaseManager;

  // Resolve staff id for _label.requester when available
  let requesterId = opts.requesterId;
  if (!requesterId && author) {
    try {
      requesterId = getOrCreateStaffUserId(author) ?? undefined;
      if (!requesterId) {
        const u = getUser(author);
        if (u?.id) requesterId = u.id;
      }
    } catch { /* optional */ }
  }

  // update_section ops always write directly to the shared template YAML.
  // This function is only reached when the user explicitly chose "Update shared
  // template" (or when the per-entry translation layer routed a template-owned
  // section here). DB field patching applies only to update_field ops.
  const structuralOps = operations.filter(
    op => isStructuralOp(op) || op.action === "update_section",
  );
  if (structuralOps.length > 0) {
    // Only pure structural + structural update_section go through fan-out path;
    // non-structural update_section still writes template but fan-out only layout keys.
    return writeStructuralChangesToTemplate({
      operations: structuralOps,
      filePath,
      localeData,
      author,
      contentRoot,
      contentType,
      contentSlug: slug,
      locale,
      requesterId,
      ci,
      skipSharedLayoutFanOut: opts.skipSharedLayoutFanOut,
    });
  }

  const dbName = getDatabaseName(contentType);
  const lookupKey = getLookupKey(contentType) || "slug";
  const fieldMapping = getFieldMapping(contentType);

  // Load the raw template to read the original `{{ }}` expressions
  const template = mergeSingleTemplate(contentType, locale, undefined, undefined, contentRoot);
  const templateSections = Array.isArray(template?.sections)
    ? (template!.sections as Record<string, unknown>[])
    : [];

  // Pre-compute variable fields for each template section (index → fieldPath → expr)
  const sectionVarFields: Record<number, Record<string, string>> = {};
  for (let i = 0; i < templateSections.length; i++) {
    const vf = extractVariableFields(templateSections[i]);
    if (Object.keys(vf).length > 0) sectionVarFields[i] = vf;
  }

  // Collect DB field updates from all operations
  const dbUpdates: Record<string, unknown> = {};

  for (const operation of operations) {
    if (operation.action === "update_section") {
      const varFields = sectionVarFields[operation.index] ?? {};
      const newSection = (operation.section ?? {}) as Record<string, unknown>;
      for (const [fieldPath, templateExpr] of Object.entries(varFields)) {
        const newValue = getValueAtPath(newSection, fieldPath);
        if (
          newValue !== undefined &&
          newValue !== templateExpr &&
          typeof newValue === "string" &&
          !TEMPLATE_EXPR_RE.test(newValue)
        ) {
          const templateKey = parseTemplateKey(templateExpr);
          if (templateKey) dbUpdates[templateKey] = newValue;
        }
      }
    } else if (operation.action === "update_field") {
      // Handle paths like "sections.2.image" or "sections.2.background.src"
      const m = operation.path.match(/^sections\.(\d+)\.(.+)$/);
      if (m) {
        const sectionIdx = parseInt(m[1], 10);
        const fieldPath = m[2];
        const varFields = sectionVarFields[sectionIdx] ?? {};
        const templateExpr = varFields[fieldPath];
        if (
          templateExpr !== undefined &&
          operation.value !== undefined &&
          operation.value !== templateExpr &&
          typeof operation.value === "string" &&
          !TEMPLATE_EXPR_RE.test(operation.value)
        ) {
          const templateKey = parseTemplateKey(templateExpr);
          if (templateKey) dbUpdates[templateKey] = operation.value;
        }
      }
    }
  }

  if (Object.keys(dbUpdates).length > 0 && dbName) {
    const patched = db.patchDbEntry(dbName, lookupKey, slug, dbUpdates, fieldMapping, author, contentRoot);
    if (!patched) {
      log.warn(`[editContent] patchDbEntry found no matching entry for ${dbName}/${slug}`);
    }
  }

  // Also write non-DB-variable field changes (e.g. paddingY, showOn, background) and
  // section-level saves (update_section) to the shared template YAML file, while
  // restoring any {{ single.* }} placeholder expressions that the client may have
  // stripped or replaced with resolved values.
  try {
    const raw = fs.readFileSync(filePath, "utf-8");
    const templateData = (ci.safeYamlLoad(raw) as Record<string, unknown>) || {};
    const previousTemplateData = cloneYamlData(templateData);

    let templateDirty = false;

    for (const operation of operations) {
      if (operation.action === "update_section") {
        // Write the whole section to the template, but restore placeholder expressions first.
        const templateSections2 = Array.isArray(templateData.sections)
          ? (templateData.sections as Record<string, unknown>[])
          : [];
        const originalTemplateSection = templateSections2[operation.index] as Record<string, unknown> | undefined;
        let newSectionData = (operation.section ?? {}) as Record<string, unknown>;
        if (originalTemplateSection) {
          const skipPaths = sanitizeClearedTemplatePaths(
            operation.clearedTemplatePaths,
            newSectionData,
            originalTemplateSection,
          );
          const unboundPaths = sanitizeUnboundTemplatePaths(
            operation.unboundTemplatePaths,
            newSectionData,
            originalTemplateSection,
          );
          newSectionData = restoreTemplatePlaceholders(
            newSectionData,
            originalTemplateSection,
            skipPaths,
            undefined,
            unboundPaths,
          );
        }
        applyOperation(templateData, { ...operation, section: newSectionData } as EditOperation);
        templateDirty = true;
      } else if (operation.action === "update_field") {
        // Only write to the template if this path is NOT a template-variable field
        // (template-variable fields are persisted to the DB instead).
        const m = operation.path.match(/^sections\.(\d+)\.(.+)$/);
        if (m) {
          const sectionIdx = parseInt(m[1], 10);
          const fieldPath = m[2];
          const varFields = sectionVarFields[sectionIdx] ?? {};
          if (!varFields[fieldPath]) {
            // Not a DB-mapped variable field → write directly to the template file.
            applyOperation(templateData, operation);
            templateDirty = true;
          }
        } else {
          // Top-level (non-section-field) path → write to template.
          applyOperation(templateData, operation);
          templateDirty = true;
        }
      }
    }

    if (templateDirty) {
      // Reject obsolete consent keys before writing to disk.
      const consentErrTemplate = getConsentKeyError(templateData);
      if (consentErrTemplate) {
        return { success: false, error: consentErrTemplate };
      }
      const legacySingleTemplate = getLegacySingleVarWriteError(templateData);
      if (legacySingleTemplate) {
        return { success: false, error: legacySingleTemplate, errorCode: "legacy_single_template_var" };
      }

      stampLocaleYamlBeforeWrite({
        data: templateData,
        previous: previousTemplateData,
        operations,
        contentType,
        slug,
        locale,
        filePath,
        contentRoot,
        author,
        ci,
      });
      const updatedYaml = safeYamlDump(templateData, {
        lineWidth: -1,
        noRefs: true,
        quotingType: '"',
        forceQuotes: false,
      });
      fs.writeFileSync(filePath, updatedYaml, "utf-8");
      markFileAsModified(filePath, author, undefined, contentRoot);

      // Fan out allowlisted layout field updates to sibling singles
      const typeConfig = getContentTypeConfig(contentType, contentRoot);
      const isSharedLayout = typeUsesSharedTemplate(typeConfig);
      const layoutOps = operations.filter((op) => {
        if (op.action !== "update_field") return false;
        const m = String(op.path).match(/^sections\.\d+\.(.+)$/);
        if (!m) return false;
        const { isAllowlistedSectionFieldPath: isLayoutPath } = {
          isAllowlistedSectionFieldPath,
        };
        return isLayoutPath(m[1]);
      });
      if (isSharedLayout && layoutOps.length > 0 && !opts.skipSharedLayoutFanOut) {
        const sourceSections = Array.isArray(templateData.sections)
          ? (templateData.sections as Record<string, unknown>[])
          : [];
        const fan = fanOutStructuralOpsToSiblings({
          templateDir: path.dirname(filePath),
          sourceLocale: locale,
          sourceSections,
          operations: layoutOps as unknown as Array<Record<string, unknown>>,
          safeYamlLoad: (r) => ci.safeYamlLoad(r),
          dumpYaml: (d) =>
            safeYamlDump(d, { lineWidth: -1, noRefs: true, quotingType: '"', forceQuotes: false }),
          requesterId,
          onSiblingWritten: (siblingPath) => {
            markFileAsModified(siblingPath, author, undefined, contentRoot);
          },
        });
        if (fan.failed.length > 0) {
          return {
            success: false,
            error: `Layout updated but sibling fan-out failed for: ${fan.failed
              .map((f) => `${f.locale} (${f.error})`)
              .join("; ")}`,
          };
        }
      }
    }
  } catch (err) {
    if (isInvalidSectionIndexError(err)) {
      return { success: false, error: err instanceof Error ? err.message : String(err) };
    }
    log.error("[editContent] Failed to write non-DB field changes to shared template:", err instanceof Error ? err.message : err);
  }

  // Apply operations to localeData in-memory so the returned sections reflect
  // what the client expects to see immediately (the resolved new values).
  for (const operation of operations) {
    try {
      applyOperation(localeData, operation);
    } catch (err) {
      log.warn("[editContent] Skipping invalid operation on shared template:", operation.action, err instanceof Error ? err.message : err);
    }
  }

  const updatedSections = (localeData.sections as unknown[]) || [];
  return { success: true, updatedSections };
}

/**
 * Parses the template variable name from an expression like `{{ entry.thumbnail | default.jpg }}`
 * (or legacy `{{ single.thumbnail | … }}`).
 * Returns the field key after `entry.` / `single.`, or null if not an entry-bag variable.
 */
function parseTemplateKey(expr: string): string | null {
  const inner = expr.replace(/^\{\{/, "").replace(/\}\}$/, "").trim();
  const varName = inner.split("|")[0].trim();
  return entryBagFieldPathFromVarName(varName);
}

interface CommonEditRequest {
  contentType: string;
  slug: string;
  operations: Array<{ action: "update_field"; path: string; value: unknown }>;
  author?: string;
  ci?: ContentIndex;
  contentRootName?: string;
}

/** Dot paths from update_field operations (for micro validation scope). */
export function touchedPathsFromOperations(
  operations: Array<{ action: string; path?: string }>,
): string[] {
  const paths: string[] = [];
  for (const op of operations) {
    if (op.action === "update_field" && typeof op.path === "string" && op.path) {
      paths.push(op.path);
    }
  }
  return paths;
}

/**
 * Full section replace is treated like publish for the live SEO gate.
 * Structural micro ops (add_item, etc.) keep intent "micro" (empty paths → skip).
 */
export function liveSeoGateIntentFromOperations(
  operations: Array<{ action: string }>,
): "publish" | "micro" {
  return operations.some((op) => op.action === "replace_all_sections")
    ? "publish"
    : "micro";
}

/** Locales whose merged YAML (common + locale) must pass the live SEO gate after _common edits. */
export function getCommonEditGateLocales(
  contentType: string,
  slug: string,
  contentRootName?: string,
): string[] {
  const contentDir = getEntryContentDir(contentType, slug, contentRootName);
  const templateMode = isTemplateVersioningSlug(slug);
  const liveLocales = listLiveLocales(contentDir, templateMode);
  return liveLocales.length > 0 ? liveLocales : [getDefaultLocale()];
}

/** Run live SEO gate for _common.yml writes against each live locale file. */
export function evaluateCommonContentLiveGate(opts: {
  contentType: string;
  slug: string;
  commonData: Record<string, unknown>;
  ci: ContentIndex;
  contentRootName?: string;
  touchedPaths?: string[];
  /** Default micro (scoped). Pass publish for full locale checks. */
  intent?: "publish" | "micro";
}): LiveSeoGateFailure | null {
  const {
    contentType,
    slug,
    commonData,
    ci,
    contentRootName,
    touchedPaths = [],
    intent = "micro",
  } = opts;
  for (const gateLocale of getCommonEditGateLocales(contentType, slug, contentRootName)) {
    const localeLoaded = ci.loadLocaleData(contentType, slug, gateLocale);
    const localeDataForGate =
      (localeLoaded.data as Record<string, unknown> | null) || {};
    const mergedForGate = deepMerge(commonData, localeDataForGate) as Record<
      string,
      unknown
    >;
    const seoGateErr = evaluateLiveEntrySeoAndRequiredFields({
      contentType,
      slug,
      locale: gateLocale,
      pageData: mergedForGate,
      contentRoot: contentRootName,
      mode: intent === "publish" ? "publish" : "live_update",
      intent,
      touchedPaths,
    });
    if (seoGateErr) return seoGateErr;
  }
  return null;
}

/** Internal-link gate for _common.yml writes: each live locale page (common + locale) is checked. */
function evaluateCommonContentLinkGate(opts: {
  contentType: string;
  slug: string;
  commonData: Record<string, unknown>;
  ci: ContentIndex;
  contentRootName?: string;
}): { blocked: LinkGateBlocked | null; linkWarnings: InternalLinkWarning[] } {
  const { contentType, slug, commonData, ci, contentRootName } = opts;
  const pageIsDraft = isDraftEntry(contentType, slug, contentRootName);
  const linkWarnings: InternalLinkWarning[] = [];
  for (const gateLocale of getCommonEditGateLocales(contentType, slug, contentRootName)) {
    const localeLoaded = ci.loadLocaleData(contentType, slug, gateLocale);
    const localeData = (localeLoaded.data as Record<string, unknown> | null) || {};
    const gate = internalLinkGateForWrite({
      pageData: deepMerge(commonData, localeData) as Record<string, unknown>,
      locale: gateLocale,
      contentRoot: contentRootName,
      ci,
      pageIsDraft,
    });
    if (gate.blocked) return gate;
    linkWarnings.push(...gate.linkWarnings);
  }
  return { blocked: null, linkWarnings };
}

export function editCommonContent(request: CommonEditRequest): {
  success: boolean;
  error?: string;
  errorCode?: string;
  missingFields?: string[];
  deprecated?: DeprecatedFieldErrorInfo;
  brokenInternalLinks?: BrokenInternalLink[];
  linkWarnings?: InternalLinkWarning[];
  formLocationWarnings?: FormLocationIssue[];
  formLocationIssues?: FormLocationIssue[];
} {
  const { contentType, slug, operations, author } = request;
  const ci = request.ci ?? contentIndex;
  const contentRootName = request.contentRootName;

  const lock = abCheckPageLock(contentType, slug, contentRootName ?? ci.contentRoot);
  if (lock) return { success: false, error: lock.error, errorCode: lock.code };

  const deprecatedGate = checkDeprecatedWrites({
    contentType,
    slug,
    contentRoot: contentRootName,
    updates: updateFieldOpsToWrites(operations),
  });
  if (!deprecatedGate.ok) {
    return {
      success: false,
      error: deprecatedGate.error,
      errorCode: deprecatedGate.code,
      deprecated: deprecatedErrorInfo(deprecatedGate),
    };
  }

  try {
    const commonPath = ci.getCommonFilePath(contentType, slug);
    if (!fs.existsSync(commonPath)) {
      fs.mkdirSync(path.dirname(commonPath), { recursive: true });
      fs.writeFileSync(commonPath, "{}\n", "utf-8");
    }

    const raw = fs.readFileSync(commonPath, "utf-8");
    const commonData = loadContentYamlObject(raw) ?? {};

    for (const op of operations) {
      if (op.action !== "update_field") {
        return { success: false, error: `Unsupported operation: ${op.action}` };
      }
      const p = op.path || "";
      if (p === "seo" || p.startsWith("seo.")) {
        return {
          success: false,
          error: "seo.* must live on the locale YAML file, not _common.yml.",
        };
      }
      if (op.path === RESERVED_PUBLISHED_AT_FIELD || op.path.startsWith(`${RESERVED_PUBLISHED_AT_FIELD}.`)) {
        if (op.value === undefined || isPublishedAtEmpty(op.value)) {
          return {
            success: false,
            error: "published_at cannot be cleared; set a non-empty datetime to backdate.",
          };
        }
      }
      if (op.value === undefined || op.value === null) {
        deleteAtPath(commonData, op.path);
      } else {
        setValueAtPath(commonData, op.path, op.value);
      }
    }

    const jsonSchemaGate = enforceTouchedJsonFieldSchemas({
      data: commonData,
      touchedPaths: touchedPathsFromOperations(operations),
      contentType,
      contentRoot: contentRootName,
    });
    if (!jsonSchemaGate.ok) {
      return { success: false, error: jsonSchemaGate.error };
    }

    const seoGateErr = evaluateCommonContentLiveGate({
      contentType,
      slug,
      commonData,
      ci,
      contentRootName,
      touchedPaths: touchedPathsFromOperations(operations),
    });
    if (seoGateErr) {
      return {
        success: false,
        error: seoGateErr.message,
        errorCode: seoGateErr.code,
        missingFields: seoGateErr.missing_fields,
      };
    }
    const linkGate = evaluateCommonContentLinkGate({
      contentType,
      slug,
      commonData,
      ci,
      contentRootName,
    });
    if (linkGate.blocked) return linkGate.blocked;

    // Page Locations field: wrong names and forms left without a location block when it is the field edited.
    const formLocationWarnings: FormLocationIssue[] = [];
    const commonTouched = touchedPathsFromOperations(operations);
    for (const gateLocale of getCommonEditGateLocales(contentType, slug, contentRootName)) {
      const localeData = (ci.loadLocaleData(contentType, slug, gateLocale).data as Record<string, unknown> | null) || {};
      const merged = deepMerge(commonData, localeData) as Record<string, unknown>;
      const gate = runFormLocationGate({ pageData: merged, contentType, contentRoot: contentRootName });
      if (gate.errors.length > 0 && editTouchesFormLocation(gate, { paths: commonTouched, sectionIndexes: new Set() })) {
        return {
          success: false,
          error: formLocationBlockMessage(gate.errors),
          errorCode: gate.errors[0]!.code,
          formLocationIssues: gate.errors,
        };
      }
      for (const issue of [...gate.errors, ...gate.warnings]) {
        if (!formLocationWarnings.some((w) => w.code === issue.code && w.property_path === issue.property_path)) {
          formLocationWarnings.push(issue);
        }
      }
    }

    {
      const landingPath = landingPathForEntry(contentType, slug, contentRootName);
      if (landingPath) {
        const adsGate = runAdsAccountLocationGate({
          landingPath,
          contentType,
          contentRoot: contentRootName,
        });
        // Common edits can go live immediately — block when multi-account ads are live.
        if (adsGate.errors.length > 0) {
          return {
            success: false,
            error: adsAccountLocationBlockMessage(adsGate.errors),
            errorCode: adsGate.errors[0]!.code,
          };
        }
        for (const w of adsGate.warnings) {
          if (!formLocationWarnings.some((x) => x.code === w.code && x.property_path === w.property_path)) {
            formLocationWarnings.push({
              code: w.code,
              message: w.message,
              property_path: w.property_path,
              fix_field_path: w.fix_field_path,
            });
          }
        }
      }
    }

    const updatedYaml = safeYamlDump(commonData, {
      lineWidth: -1,
      noRefs: true,
      quotingType: '"',
      forceQuotes: false,
    });

    fs.writeFileSync(commonPath, updatedYaml, "utf-8");
    markFileAsModified(commonPath, author, undefined, contentRootName);

    return {
      success: true,
      ...(linkGate.linkWarnings.length > 0 ? { linkWarnings: linkGate.linkWarnings } : {}),
      ...(formLocationWarnings.length > 0 ? { formLocationWarnings } : {}),
    };
  } catch (error) {
    log.error({ err: error }, "Common content edit error:");
    return { success: false, error: error instanceof Error ? error.message : "Unknown error" };
  }
}

export function getContentForEdit(
  contentType: string,
  slug: string,
  rawLocale: string,
  variant?: string,
  version?: number,
  ci?: ContentIndex
): { content: Record<string, unknown> | null; error?: string } {
  const locale = normalizeLocale(rawLocale);
  const index = ci ?? contentIndex;
  
  const hasVariant = variant !== undefined && variant !== null && variant !== "";
  const hasValidVersion = version !== undefined && version !== null && Number.isFinite(version);
  if (hasValidVersion && !hasVariant) {
    return { content: null, error: "version cannot be provided without variant" };
  }
  
  try {
    const { data: localeData, error: loadError } = index.loadLocaleData(contentType, slug, locale, variant, version);
    if (!localeData || loadError) {
      return { content: null, error: loadError || `Content file not found` };
    }

    const { _draft: _draftMeta, ...localeContent } = localeData;
    const commonData = index.loadCommonData(contentType, slug);
    const content = commonData
      ? deepMerge(commonData, localeContent)
      : localeContent;

    return { content };
  } catch (error) {
    log.error({ err: error }, "Error reading content:");
    return { content: null, error: error instanceof Error ? error.message : "Unknown error" };
  }
}

// ─── Content lifecycle helpers ────────────────────────────────────────────────

function coerceToOriginalType(newValue: string, originalValue: unknown): unknown {
  if (typeof originalValue === "number") {
    const n = Number(newValue);
    return Number.isNaN(n) ? newValue : n;
  }
  if (typeof originalValue === "boolean") return newValue === "true";
  if (
    originalValue != null &&
    typeof originalValue === "object" &&
    !Array.isArray(originalValue) &&
    "slug" in (originalValue as object)
  ) {
    return { slug: newValue };
  }
  return newValue;
}

function coerceStringValue(value: string): unknown {
  if (/^-?\d+(\.\d+)?$/.test(value)) return Number(value);
  if (value === "true") return true;
  if (value === "false") return false;
  return value;
}

function formatValidationError(type: string, raw: string): string {
  try {
    const match = raw.match(/(\[[\s\S]*\])/);
    if (match) {
      const issues = JSON.parse(match[1]) as Array<{ path: string[]; message: string }>;
      return `Cannot save ${type}: ${issues.map(i => `"${i.path.join(".")}" ${i.message}`).join("; ")}`;
    }
  } catch {}
  return `Cannot save ${type}: ${raw}`;
}

function inferUrlParamShapes(
  type: string,
  params: string[],
  contentRootName?: string,
): Record<string, UrlParamValueShape> {
  const shapes: Record<string, UrlParamValueShape> = {};
  for (const param of params) shapes[param] = "string";
  if (params.length === 0) return shapes;

  const mapping = getFieldMapping(type, contentRootName);
  const votes: Record<string, { object_slug: number; string: number }> = {};
  for (const param of params) votes[param] = { object_slug: 0, string: 0 };

  const slugs = contentIndex.listContentSlugs(type as import("./content-index").ContentType);
  for (const slug of slugs.slice(0, 50)) {
    const locales = contentIndex.getAvailableLocalesOrVariants(
      type as import("./content-index").ContentType,
      slug,
    );
    const entryLocale = locales.find((l) => !l.startsWith("_") && !l.includes(".")) ?? locales[0];
    if (!entryLocale) continue;
    const { data } = contentIndex.loadMergedContent(type, slug, entryLocale);
    if (!data) continue;
    const record = data as Record<string, unknown>;
    for (const param of params) {
      const raw = getRawUrlParamValue(record, param, mapping);
      if (raw === undefined || raw === null) continue;
      votes[param][detectUrlParamValueShape(raw)] += 1;
    }
  }

  for (const param of params) {
    // Blog (and peers): `:category` is always a plain string URL slug — never `{ slug }`.
    if (param === "category") {
      shapes[param] = "string";
      continue;
    }
    shapes[param] =
      votes[param].object_slug > votes[param].string ? "object_slug" : "string";
  }
  return shapes;
}

function normalizeUrlParamInput(value: unknown): string | null {
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed || null;
}

function invalidateContentCaches(contentType?: string): void {
  if (contentType) contentIndex.invalidateCommonFields(contentType);
  clearSsrSchemaCache();
}

type ContentLifecycleResult<T extends Record<string, unknown>> =
  | { success: true; data: T }
  | {
      success: false;
      statusCode: number;
      error: string;
      code?: string;
      deprecated?: DeprecatedFieldErrorInfo;
      details?: Record<string, unknown>;
    };

// ─── renameContentSlug ────────────────────────────────────────────────────────

export interface RenameContentSlugInput {
  contentType: string;
  folderSlug: string;
  locale: string;
  newSlug: string;
  createRedirect?: boolean;
  /** When true (MCP), entries >= 24h old must pass createRedirect: true. */
  enforceRedirectPolicy?: boolean;
  author?: string;
  contentRootName?: string;
  /** Per-site index; same pattern as editContent (`request.ci ?? contentIndex`). */
  ci?: ContentIndex;
}

export type CheckSlugRenameInput = Pick<
  RenameContentSlugInput,
  "contentType" | "folderSlug" | "locale" | "newSlug" | "ci"
>;

export type CheckSlugRenameFailure = {
  ok: false;
  statusCode: number;
  code: string;
  error: string;
  conflictUrl?: string;
  redirectTo?: string;
  redirectSource?: string;
};

export type CheckSlugRenameSuccess = {
  ok: true;
  newUrl: string;
  oldUrl: string;
  localeSlug: string;
  /** New URL is one of this entry's own `meta.redirects` (renaming back to an older slug). */
  ownRedirectHit: boolean;
  contentFolder: string;
  resolvedFolderSlug: string;
  folderPath: string;
  effectiveLocale: string;
  localeFile: string;
  localeFilePath: string;
  parsed: Record<string, unknown>;
  commonData: Record<string, unknown>;
  currentSlug: string;
};

/**
 * Read-only checks shared by the live slug-availability check and `renameContentSlug`:
 * format, reserved slugs, entry/locale file, URL ownership, index readiness, redirect conflicts.
 */
export async function checkSlugRename(
  input: CheckSlugRenameInput,
): Promise<CheckSlugRenameSuccess | CheckSlugRenameFailure> {
  const { contentType, folderSlug, locale, newSlug } = input;
  const ci = input.ci ?? contentIndex;

  if (!contentType || !folderSlug || !locale || !newSlug) {
    return { ok: false, statusCode: 400, code: "missing_fields", error: "Missing required fields: contentType, folderSlug, locale, newSlug" };
  }
  if (!isValidType(contentType)) {
    return { ok: false, statusCode: 400, code: "invalid_type", error: `Invalid type. Must be one of: ${getAllTypes().join(", ")}` };
  }
  const {
    assertLocaleUrlAvailable,
    assertNoRedirectConflict,
    redirectPathsFromMeta,
    resolveCurrentLocaleUrl,
    validateLocaleUrlSlugFormat,
  } = await import("./locale-url-slug.js");
  const formatErr = validateLocaleUrlSlugFormat(newSlug);
  if (formatErr) {
    return { ok: false, statusCode: 400, code: "invalid_slug", error: formatErr };
  }
  if (isReservedTemplateVariantSlug(newSlug)) {
    return {
      ok: false,
      statusCode: 400,
      code: "reserved_slug",
      error: 'Slug "template" and "single" are reserved for the shared-layout shell and cannot be used as entry slugs.',
    };
  }

  const contentFolder = ci.getFolderName(contentType);
  const page = resolveEntryRef(ci, { contentType, ref: folderSlug });
  if (!page.ok && page.reason === "ambiguous") {
    return { ok: false, statusCode: 409, code: "ambiguous_slug", error: entryRefFailureMessage(contentType, folderSlug, page) };
  }
  const resolvedFolderSlug = page.ok ? page.entryId : ci.resolveBaseSlug(folderSlug, contentType);
  const folderPath = ci.getContentFolderPath(contentType, resolvedFolderSlug);
  if (!fs.existsSync(folderPath)) {
    return { ok: false, statusCode: 404, code: "entry_not_found", error: `Content folder not found: ${folderSlug} (resolved: ${resolvedFolderSlug})` };
  }
  const newSlugOwner = resolveEntryRef(ci, { contentType, ref: newSlug });
  if (newSlugOwner.ok && newSlugOwner.entryId !== resolvedFolderSlug) {
    return {
      ok: false,
      statusCode: 409,
      code: "slug_already_owned_by_other_entry",
      error: `"${newSlug}" is already an address (or another spelling of one) of page "${newSlugOwner.entryId}".`,
    };
  }

  // The requested language's own file; `_common.yml` `locale` is ignored legacy.
  const effectiveLocale = locale;

  const localeFile = [`${effectiveLocale}.yml`, `${effectiveLocale}.yaml`].find(
    (f) => fs.existsSync(path.join(folderPath, f)),
  );
  if (!localeFile) {
    return { ok: false, statusCode: 404, code: "locale_not_found", error: `Locale file not found: ${effectiveLocale}` };
  }

  const { singleAddressConflictResult } = await import("./locale-url-slug.js");
  const sharedAddress = singleAddressConflictResult({
    ci,
    contentType,
    folderSlug: resolvedFolderSlug,
    locale: effectiveLocale,
    newSlug,
  });
  if (!sharedAddress.ok) {
    return { ok: false, statusCode: 409, code: sharedAddress.code, error: sharedAddress.error };
  }

  const localeFilePath = path.join(folderPath, localeFile);
  const raw = fs.readFileSync(localeFilePath, "utf-8");
  const parsed = ci.safeYamlLoad(raw) as Record<string, unknown> | null;
  if (!parsed) return { ok: false, statusCode: 500, code: "parse_failed", error: "Failed to parse locale file" };

  const currentSlug = (parsed.slug as string) || folderSlug;
  if (currentSlug === newSlug) {
    return { ok: false, statusCode: 400, code: "same_slug", error: "New slug is the same as current slug" };
  }

  const commonData = ci.loadCommonData(contentType, resolvedFolderSlug) || {};

  const mergedForUrl = { ...commonData, ...parsed, slug: newSlug };
  const urlCheck = assertLocaleUrlAvailable({
    contentType,
    entryIdentity: resolvedFolderSlug,
    locale: effectiveLocale,
    mergedPageData: mergedForUrl,
    ci,
  });
  if (!urlCheck.ok) {
    return {
      ok: false,
      statusCode: urlCheck.statusCode,
      code: urlCheck.code,
      error: urlCheck.error,
      ...(urlCheck.url ? { conflictUrl: urlCheck.url } : {}),
    };
  }

  if (!ci.isSlowPhaseReady()) {
    return {
      ok: false,
      statusCode: 503,
      code: "index_warming",
      error: "index_warming: site content is still loading, so redirects cannot be checked yet. Try again in a moment.",
    };
  }

  const redirectCheck = assertNoRedirectConflict({
    url: urlCheck.url,
    redirects: ci.getRedirects(),
    ownRedirectPaths: [...redirectPathsFromMeta(parsed), ...redirectPathsFromMeta(commonData)],
  });
  if (!redirectCheck.ok) {
    return {
      ok: false,
      statusCode: redirectCheck.statusCode,
      code: redirectCheck.code,
      error: redirectCheck.error,
      conflictUrl: redirectCheck.conflictUrl,
      redirectTo: redirectCheck.redirectTo,
      redirectSource: redirectCheck.redirectSource,
    };
  }

  const oldUrl = resolveCurrentLocaleUrl({
    contentType,
    entryIdentity: resolvedFolderSlug,
    locale: effectiveLocale,
    parsed: { ...parsed, slug: currentSlug },
    commonData,
    ci,
  });

  return {
    ok: true,
    newUrl: urlCheck.url,
    oldUrl,
    localeSlug: urlCheck.localeSlug,
    ownRedirectHit: redirectCheck.ownRedirectHit,
    contentFolder,
    resolvedFolderSlug,
    folderPath,
    effectiveLocale,
    localeFile,
    localeFilePath,
    parsed,
    commonData,
    currentSlug,
  };
}

export async function renameContentSlug(
  input: RenameContentSlugInput,
): Promise<ContentLifecycleResult<{
  success: boolean; folderSlug: string; oldSlug: string; newSlug: string;
  oldUrl: string; newUrl: string; locale: string; redirectCreated: boolean; routed: boolean;
  clusterRewireQueued: boolean; ads_on_old_url: AdsOnUrlResult;
}>> {
  const { contentType, newSlug, createRedirect = false, enforceRedirectPolicy = false, author } = input;
  const ci = input.ci ?? contentIndex;
  const rootName = input.contentRootName ?? ci.contentRootName ?? getDefaultContentRootName();
  let clusterRewireQueued = false;

  const lock = abCheckPageLock(contentType, input.folderSlug, rootName);
  if (lock) return { success: false, statusCode: 403, code: lock.code, error: lock.error };

  const check = await checkSlugRename(input);
  if (!check.ok) {
    const { ok: _ok, statusCode, code, error, ...details } = check;
    return {
      success: false,
      statusCode,
      code,
      error,
      ...(Object.keys(details).length > 0 ? { details } : {}),
    };
  }

  const {
    assertCreateRedirectIfRequired,
    entryAgeHours,
    readPublishedAtFromCommon,
    removeRedirectPathFromMeta,
  } = await import("./locale-url-slug.js");

  const {
    contentFolder,
    resolvedFolderSlug,
    folderPath,
    effectiveLocale,
    localeFile,
    localeFilePath,
    parsed,
    commonData,
    currentSlug,
    oldUrl,
    newUrl,
  } = check;

  const redirectGate = assertCreateRedirectIfRequired({
    ageHours: entryAgeHours(readPublishedAtFromCommon(commonData)),
    createRedirect: !!createRedirect,
    isLiveSlugChange: true,
    enforceRedirectPolicy,
  });
  if (!redirectGate.ok) {
    return { success: false, statusCode: redirectGate.statusCode, code: redirectGate.code, error: redirectGate.error };
  }

  const { adsForSitePath } = await import("./url-removal-check.js");
  const { adFacts, adsByPlatformLabel } = await import("@shared/url-removal");
  const adsOnOldUrl = adsForSitePath(oldUrl, ci);
  if (adsOnOldUrl.live.length > 0 && !createRedirect) {
    return {
      success: false,
      statusCode: 409,
      code: "live_ads_point_to_old_url",
      error:
        `${adsOnOldUrl.live.length} live ad(s) (${adsByPlatformLabel(adsOnOldUrl.live)}) send people to ${oldUrl}. ` +
        "Rename with a redirect so they keep working, or pause / move the ads first and refresh ad data.",
      details: { old_url: oldUrl, ads: adFacts(adsOnOldUrl.live), paused_ads: adFacts(adsOnOldUrl.paused) },
    };
  }

  if (check.ownRedirectHit) {
    removeRedirectPathFromMeta(parsed, newUrl);
    const commonFile = ["_common.yml", "_common.yaml"].find((f) => fs.existsSync(path.join(folderPath, f)));
    if (commonFile) {
      const commonPath = path.join(folderPath, commonFile);
      const commonDoc = ci.safeYamlLoad(fs.readFileSync(commonPath, "utf-8")) as Record<string, unknown> | null;
      if (commonDoc && removeRedirectPathFromMeta(commonDoc, newUrl)) {
        fs.writeFileSync(commonPath, safeYamlDump(commonDoc, { lineWidth: -1, noRefs: true }), "utf-8");
        markFileAsModified(`${rootName}/${contentFolder}/${resolvedFolderSlug}/${commonFile}`, author);
      }
    }
  }

  parsed.slug = newSlug;

  if (createRedirect) {
    const meta = (parsed.meta || {}) as Record<string, unknown>;
    const redirects = Array.isArray(meta.redirects) ? [...meta.redirects] : [];
    if (!redirects.includes(oldUrl)) redirects.push(oldUrl);
    meta.redirects = redirects;
    parsed.meta = meta;
  }

  const updated = safeYamlDump(parsed, { lineWidth: -1, noRefs: true });
  fs.writeFileSync(localeFilePath, updated, "utf-8");
  markFileAsModified(`${rootName}/${contentFolder}/${resolvedFolderSlug}/${localeFile}`, author);
  ci.refresh({ syncSlow: !!createRedirect || check.ownRedirectHit });
  const routed = ci.resolveUrl(newUrl)?.slug === resolvedFolderSlug;
  refreshSitemapEntry(contentType, resolvedFolderSlug, effectiveLocale);
  clearRedirectCache();
  invalidateContentCaches(contentType);

  if (
    oldUrl !== newUrl &&
    clusterHasPillarPathPointers({
      contentRoot: rootName,
      oldPath: oldUrl,
      hubContentType: contentType,
      hubSlug: resolvedFolderSlug,
      hubLocale: effectiveLocale,
    })
  ) {
    emitClusterHubPathRewriteStarted({
      site: rootName,
      contentType,
      slug: resolvedFolderSlug,
      locale: effectiveLocale,
      oldUrl,
      newUrl,
      author,
    });
    clusterRewireQueued = true;
  }

  return {
    success: true,
    data: {
      success: true, folderSlug: resolvedFolderSlug, oldSlug: currentSlug,
      newSlug, oldUrl, newUrl, locale: effectiveLocale, redirectCreated: !!createRedirect, routed,
      clusterRewireQueued,
      ads_on_old_url: adsOnOldUrl,
    },
  };
}

// ─── deleteContentEntry ───────────────────────────────────────────────────────

function localeFromLocaleFilename(filename: string): string | null {
  const base = filename.replace(/\.ya?ml$/i, "");
  if (base === "_common") return null;
  const liveM = /^(?:template|single)\.([a-z]{2}(?:-[a-zA-Z]+)?)$/i.exec(base);
  if (liveM) return liveM[1];
  const varM = /^(?:template|single)\.([a-z0-9-]+)\.([a-z]{2}(?:-[a-zA-Z]+)?)$/i.exec(base);
  if (varM) return varM[2];
  if (base.includes(".")) return base.split(".").pop() || null;
  return base;
}

function collectEntryKeysInFolder(
  contentType: string,
  slug: string,
  folderPath: string,
  onlyLocales?: string[],
): string[] {
  if (!fs.existsSync(folderPath)) return [];
  const localeFilter = onlyLocales?.length ? new Set(onlyLocales) : null;
  const keys: string[] = [];
  for (const file of fs.readdirSync(folderPath)) {
    if (!file.endsWith(".yml") && !file.endsWith(".yaml")) continue;
    if (file.startsWith("_")) continue;
    const locale = localeFromLocaleFilename(file);
    if (!locale || locale.includes(".")) continue;
    if (localeFilter && !localeFilter.has(locale)) continue;
    keys.push(buildEntryKey(contentType, slug, locale));
  }
  return keys;
}

/** Drop one folder from the indexes that serve requests, after it is gone from disk. */
async function upsertRemovedFolder(relFile: string): Promise<void> {
  const seen = new Set<ContentIndex>();
  const apply = (ci: ContentIndex) => {
    if (seen.has(ci)) return;
    seen.add(ci);
    try {
      ci.upsertEntry(relFile);
    } catch {
      /* non-fatal */
    }
  };
  let matched = false;
  try {
    const { getSiteContextMap } = await import("./site-manager");
    for (const ctx of getSiteContextMap().values()) {
      if (!relFile.startsWith(`${ctx.contentRootName}/`)) continue;
      matched = true;
      apply(ctx.contentIndex);
    }
  } catch {
    /* non-fatal */
  }
  if (!matched && relFile.startsWith(`${contentIndex.contentRootName}/`)) {
    apply(contentIndex);
  }
}

function emitEntryDeletedPipelineEvent(opts: {
  rootName: string;
  type: string;
  slug: string;
  author?: string;
  entryKeys: string[];
  deletedPaths: string[];
  folderRemoved: boolean;
  localesRemoved?: string[];
}): void {
  if (opts.entryKeys.length === 0 && opts.deletedPaths.length === 0) return;
  try {
    const writeCtx = getContentWriteContext();
    emitEntryDeleted({
      site: opts.rootName,
      contentType: opts.type,
      slug: opts.slug,
      locale: opts.localesRemoved?.length === 1 ? opts.localesRemoved[0] : undefined,
      entryKeys: opts.entryKeys,
      deletedPaths: opts.deletedPaths,
      folderRemoved: opts.folderRemoved,
      localesRemoved: opts.localesRemoved,
      author: opts.author,
      actor: writeCtx?.actor ?? (opts.author ? { type: "ui" } : { type: "system", source: "content-delete" }),
      agent_session_id: writeCtx?.agentSessionId,
      report: writeCtx?.report,
    });
  } catch {
    /* non-fatal */
  }
}

export interface DeleteContentEntryInput {
  type: string;
  slug: string;
  author?: string;
  localesToDelete?: string[];
  contentRootName?: string;
  /** Send visitors of each deleted locale's URL (and its old addresses) to this entry, same locale. */
  redirectTo?: { contentType: string; slug: string } | null;
  /** Agents deleting a page live 24h or more without `redirectTo` must say why (min 10 chars). */
  noRedirectReason?: string;
  callerIsAgent?: boolean;
  ci?: ContentIndex;
}

export const NO_REDIRECT_REASON_MIN = 10;

type DeleteRedirectAdded = { from: string; to_type: string; to_slug: string; locale: string; file: string };

/**
 * Before deleting: add each deleted locale's URL (plus that locale's own old addresses) to the
 * destination entry's `meta.redirects` in the same locale. All-or-nothing: nothing is written
 * when a locale is missing on the destination or an address already redirects elsewhere.
 */
async function addDeleteRedirectsToDestination(opts: {
  ci: ContentIndex;
  rootName: string;
  author?: string;
  deletedType: string;
  deletedSlug: string;
  deletedFolderPath: string;
  urlsByLocale: Array<{ locale: string; url: string }>;
  redirectTo: { contentType: string; slug: string };
}): Promise<
  | { ok: true; added: DeleteRedirectAdded[] }
  | { ok: false; statusCode: number; code: string; error: string; details?: Record<string, unknown> }
> {
  const { ci, rootName, author } = opts;
  const redirectTo = { ...opts.redirectTo, contentType: ci.normalizeType(opts.redirectTo.contentType) };
  const { assertNoRedirectConflict, redirectPathsFromMeta, normalizeRedirectPath } = await import("./locale-url-slug.js");
  if (!isValidType(redirectTo.contentType)) {
    return { ok: false, statusCode: 400, code: "redirect_destination_invalid", error: `Invalid destination type: ${redirectTo.contentType}` };
  }
  const destRef = resolveEntryRef(ci, { contentType: redirectTo.contentType, ref: redirectTo.slug });
  const destSlug = destRef.ok ? destRef.entryId : ci.resolveBaseSlug(redirectTo.slug, redirectTo.contentType);
  const destFolder = ci.getContentFolderPath(redirectTo.contentType, destSlug);
  if (!fs.existsSync(destFolder)) {
    return { ok: false, statusCode: 404, code: "redirect_destination_not_found", error: `Destination page not found: ${redirectTo.contentType}/${redirectTo.slug}` };
  }
  if (path.resolve(destFolder) === path.resolve(opts.deletedFolderPath)) {
    return { ok: false, statusCode: 400, code: "redirect_destination_is_deleted_page", error: "Pick a different page to send visitors to (not the one being deleted)." };
  }

  const deletedCommon = (ci.loadCommonData(opts.deletedType as never, opts.deletedSlug) ?? {}) as Record<string, unknown>;
  const ownPaths = new Set(redirectPathsFromMeta(deletedCommon));
  const plan: Array<{ locale: string; file: string; paths: string[] }> = [];
  const missing: string[] = [];
  for (const { locale, url } of opts.urlsByLocale) {
    const file = [`${locale}.yml`, `${locale}.yaml`].find((f) => fs.existsSync(path.join(destFolder, f)));
    if (!file) {
      missing.push(locale);
      continue;
    }
    const deletedLocaleFile = [`${locale}.yml`, `${locale}.yaml`].map((f) => path.join(opts.deletedFolderPath, f)).find((f) => fs.existsSync(f));
    const deletedDoc = deletedLocaleFile ? (ci.safeYamlLoad(fs.readFileSync(deletedLocaleFile, "utf-8")) ?? {}) : {};
    const oldPaths = redirectPathsFromMeta(deletedDoc);
    for (const p of oldPaths) ownPaths.add(p);
    plan.push({ locale, file, paths: Array.from(new Set([normalizeRedirectPath(url), ...oldPaths])) });
  }
  if (missing.length > 0) {
    return {
      ok: false,
      statusCode: 400,
      code: "redirect_destination_missing_locale",
      error: `The destination page has no ${missing.join(", ")} version, so visitors of those URLs can't be sent there. Pick another page or delete only the other locales.`,
      details: { missing_locales: missing },
    };
  }
  const redirects = ci.getRedirects();
  for (const step of plan) {
    for (const p of step.paths) {
      const conflict = assertNoRedirectConflict({ url: p, redirects, ownRedirectPaths: Array.from(ownPaths) });
      if (!conflict.ok) {
        return { ok: false, statusCode: conflict.statusCode, code: conflict.code, error: conflict.error, details: { conflictUrl: conflict.conflictUrl, redirectTo: conflict.redirectTo } };
      }
    }
  }

  const added: DeleteRedirectAdded[] = [];
  const destTypeFolder = getFolder(redirectTo.contentType);
  for (const step of plan) {
    const filePath = path.join(destFolder, step.file);
    const doc = (ci.safeYamlLoad(fs.readFileSync(filePath, "utf-8")) ?? {}) as Record<string, unknown>;
    const meta = (doc.meta && typeof doc.meta === "object" ? doc.meta : {}) as Record<string, unknown>;
    const list = Array.isArray(meta.redirects) ? [...meta.redirects] : [];
    const existing = new Set(redirectPathsFromMeta({ meta: { redirects: list } }));
    let changed = false;
    for (const p of step.paths) {
      if (existing.has(p)) continue;
      list.push(p);
      existing.add(p);
      changed = true;
      added.push({ from: p, to_type: redirectTo.contentType, to_slug: destSlug, locale: step.locale, file: `${rootName}/${destTypeFolder}/${destSlug}/${step.file}` });
    }
    if (!changed) continue;
    meta.redirects = list;
    doc.meta = meta;
    fs.writeFileSync(filePath, safeYamlDump(doc, { lineWidth: -1, noRefs: true }), "utf-8");
    markFileAsModified(`${rootName}/${destTypeFolder}/${destSlug}/${step.file}`, author);
  }
  return { ok: true, added };
}

export async function deleteContentEntry(
  input: DeleteContentEntryInput,
): Promise<ContentLifecycleResult<{
  success: boolean; message: string; deletedFiles?: string[]; folderRemoved?: boolean;
  redirects_added?: DeleteRedirectAdded[]; ads_on_url?: Record<string, unknown>; no_redirect_reason?: string;
}>> {
  const { type, slug, author, localesToDelete = [] } = input;
  const rootName = input.contentRootName ?? getDefaultContentRootName();

  if (!type || !slug) {
    return { success: false, statusCode: 400, error: "Missing required fields: type, slug" };
  }
  if (!isValidType(type)) {
    return { success: false, statusCode: 400, error: `Invalid type. Must be one of: ${getAllTypes().join(", ")}` };
  }
  if (/[/\\]|\.\./.test(slug) || slug.startsWith(".")) {
    return { success: false, statusCode: 400, error: "Invalid slug format" };
  }

  const lock = abCheckPageLock(type, slug, rootName);
  if (lock) return { success: false, statusCode: 403, code: lock.code, error: lock.error };

  try {
    const { isProtectedContentSlug } = await import("./relation-delete");
    if (isProtectedContentSlug(type, slug)) {
      return {
        success: false,
        statusCode: 403,
        error: `Entry "${slug}" is a protected system entry and cannot be deleted`,
      };
    }
  } catch {
    /* ignore */
  }

  const typeFolder = getFolder(type);
  const resolvedSlug = contentIndex.resolveBaseSlug(slug, typeFolder);
  const folderPath = path.join(process.cwd(), rootName, typeFolder, resolvedSlug);

  if (!fs.existsSync(folderPath)) {
    return { success: false, statusCode: 404, error: `Content "${slug}" of type "${type}" not found` };
  }

  const realPath = fs.realpathSync(path.resolve(folderPath));
  const allowedBase = fs.realpathSync(path.join(process.cwd(), rootName, typeFolder));
  if (!realPath.startsWith(allowedBase + path.sep)) {
    return { success: false, statusCode: 400, error: "Invalid path" };
  }

  const ci = input.ci ?? contentIndex;
  const { assessUrlRemoval, liveAdsOf, pausedAdsOf } = await import("./url-removal-check.js");
  const { adFacts } = await import("@shared/url-removal");
  const removal = await assessUrlRemoval({ contentType: type, slug: resolvedSlug, locales: localesToDelete, action: "delete", ci });
  const urlsByLocale = removal.locales.flatMap((l) => (l.url ? [{ locale: l.locale, url: l.url }] : []));
  const liveAds = liveAdsOf(removal);
  const adsSummary = {
    live: adFacts(liveAds),
    paused: adFacts(pausedAdsOf(removal)),
    checked: removal.ads_checked,
    urls: urlsByLocale,
  };
  const reason = (input.noRedirectReason ?? "").trim();
  if (
    input.callerIsAgent &&
    !input.redirectTo &&
    removal.locales.some((l) => l.redirect_required_for_agents) &&
    reason.length < NO_REDIRECT_REASON_MIN
  ) {
    return {
      success: false,
      statusCode: 400,
      code: "redirect_destination_required",
      error:
        `"${type}/${resolvedSlug}" has been live 24 hours or more. Pass redirect_to (a page to send its visitors to) ` +
        `or no_redirect_reason (at least ${NO_REDIRECT_REASON_MIN} characters) to delete it.`,
      details: { urls: urlsByLocale, age_hours: removal.locales[0]?.age_hours ?? null, ads: adsSummary },
    };
  }
  let redirectsAdded: DeleteRedirectAdded[] = [];
  if (input.redirectTo && urlsByLocale.length > 0) {
    const r = await addDeleteRedirectsToDestination({
      ci,
      rootName,
      author,
      deletedType: type,
      deletedSlug: resolvedSlug,
      deletedFolderPath: folderPath,
      urlsByLocale,
      redirectTo: input.redirectTo,
    });
    if (!r.ok) return { success: false, statusCode: r.statusCode, code: r.code, error: r.error, ...(r.details ? { details: r.details } : {}) };
    redirectsAdded = r.added;
    if (redirectsAdded.length > 0) clearRedirectCache();
  }
  const deleteExtras = {
    redirects_added: redirectsAdded,
    ads_on_url: adsSummary,
    ...(reason && !input.redirectTo ? { no_redirect_reason: reason } : {}),
  };

  if (localesToDelete.length > 0) {
    const deletedFiles: string[] = [];
    const deletedPaths: string[] = [];
    const removedLocales: string[] = [];
    for (const locale of localesToDelete) {
      const localeFile = path.join(folderPath, `${locale}.yml`);
      if (fs.existsSync(localeFile)) {
        const relPath = `${rootName}/${typeFolder}/${resolvedSlug}/${locale}.yml`;
        fs.unlinkSync(localeFile);
        deletedFiles.push(`${locale}.yml`);
        deletedPaths.push(relPath);
        removedLocales.push(locale);
        markFileAsModified(relPath, author);
      }
    }

    const remainingFiles = fs.readdirSync(folderPath).filter((f) => f.endsWith(".yml") && !f.startsWith("_"));
    const folderRemoved = remainingFiles.length === 0;

    if (folderRemoved) {
      const allFiles = fs.existsSync(folderPath) ? fs.readdirSync(folderPath) : [];
      for (const file of allFiles) {
        markFileAsModified(`${rootName}/${typeFolder}/${resolvedSlug}/${file}`, author);
      }
      fs.rmSync(folderPath, { recursive: true, force: true });
      await upsertRemovedFolder(`${rootName}/${typeFolder}/${resolvedSlug}/en.yml`);
      log.info(`[Content] Deleted ${type}/${slug} (all locales removed, folder cleaned up)`);
      try {
        const { removeSlugFromAllDependants } = await import("./utils/sectionAnchors");
        removeSlugFromAllDependants(type, resolvedSlug);
      } catch { /* non-fatal */ }
    } else {
      log.info(`[Content] Deleted ${deletedFiles.join(", ")} from ${type}/${slug} (${remainingFiles.length} locale(s) remaining)`);
    }

    if (remainingFiles.length === 0) {
      invalidateSitemapEntriesByContentKey(`${type}:${resolvedSlug}`);
    } else {
      for (const deletedFile of deletedFiles) {
        invalidateSitemapEntry(`${type}:${resolvedSlug}:${deletedFile.replace(/\.ya?ml$/, "")}`);
      }
    }
    contentIndex.refresh();
    invalidateContentCaches(type);

    const entryKeys = removedLocales.map((loc) => buildEntryKey(type, resolvedSlug, loc));

    emitEntryDeletedPipelineEvent({
      rootName,
      type,
      slug: resolvedSlug,
      author,
      entryKeys,
      deletedPaths,
      folderRemoved,
      localesRemoved: removedLocales,
    });

    try {
      const { removeSeoIndexEntries, seoEntryId } = await import("./seo-index");
      removeSeoIndexEntries({
        contentRoot: rootName,
        entryIds: removedLocales.map((loc) => seoEntryId(type, resolvedSlug, loc)),
        author,
      });
    } catch {
      /* non-fatal */
    }

    return {
      success: true,
      data: {
        success: true,
        message: folderRemoved
          ? `Successfully deleted ${type}/${slug}`
          : `Deleted ${deletedFiles.join(", ")} from ${type}/${slug}`,
        deletedFiles,
        folderRemoved,
        ...deleteExtras,
      },
    };
  }

  // Full folder delete
  const entryKeysBeforeDelete = collectEntryKeysInFolder(type, resolvedSlug, folderPath);
  const deletedPaths = fs
    .readdirSync(folderPath)
    .map((file) => `${rootName}/${typeFolder}/${resolvedSlug}/${file}`);
  for (const file of fs.readdirSync(folderPath)) {
    markFileAsModified(`${rootName}/${typeFolder}/${resolvedSlug}/${file}`, author);
  }
  fs.rmSync(folderPath, { recursive: true, force: true });
  await upsertRemovedFolder(`${rootName}/${typeFolder}/${resolvedSlug}/en.yml`);
  log.info(`[Content] Deleted ${type}/${slug}`);
  invalidateSitemapEntriesByContentKey(`${type}:${resolvedSlug}`);
  contentIndex.refresh();
  invalidateContentCaches(type);

  try {
    const { removeSlugFromAllDependants } = await import("./utils/sectionAnchors");
    removeSlugFromAllDependants(type, resolvedSlug);
  } catch { /* non-fatal */ }

  emitEntryDeletedPipelineEvent({
    rootName,
    type,
    slug: resolvedSlug,
    author,
    entryKeys: entryKeysBeforeDelete,
    deletedPaths,
    folderRemoved: true,
  });

  return { success: true, data: { success: true, message: `Successfully deleted ${type}/${slug}`, ...deleteExtras } };
}

// ─── createContentEntry ───────────────────────────────────────────────────────

export interface CreateContentEntryInput {
  type: string;
  slugEn?: string | null;
  slugEs?: string | null;
  title: string;
  sourceUrl?: string;
  /** Prefer when duplicating a draft (not in ContentIndex / no public URL). */
  sourceSlug?: string;
  sourceType?: string;
  changeContentType?: boolean;
  skipLocales?: string[];
  uniqueFieldValues?: Record<string, string | boolean>;
  /** locale → param → value for URL pattern params (e.g. :category), which may differ per locale */
  urlParamValues?: Record<string, Record<string, string>>;
  localeTitles?: Record<string, string>;
  author?: string;
  contentRootName?: string;
}

export async function createContentEntry(
  input: CreateContentEntryInput,
): Promise<ContentLifecycleResult<Record<string, unknown>>> {
  const {
    type, title, sourceUrl, sourceSlug, sourceType,
    changeContentType = false,
    skipLocales = [], uniqueFieldValues = {}, urlParamValues = {}, localeTitles = {}, author,
  } = input;
  const rootName = input.contentRootName ?? getDefaultContentRootName();
  const contentRootAbs = path.join(process.cwd(), rootName);
  const isFreshCreate = !sourceUrl && !sourceSlug;

  if (!type || !title) {
    return { success: false, statusCode: 400, error: "Missing required fields: type, title" };
  }
  if (!isValidType(type, contentRootAbs)) {
    return {
      success: false,
      statusCode: 400,
      error: `Invalid type. Must be one of: ${getAllTypes(contentRootAbs).join(", ")}`,
    };
  }

  const typeConfigForParams = getContentTypeConfig(type, contentRootAbs);
  const deprecatedForType = listDeprecatedFields(typeConfigForParams?.editor);
  if (isFreshCreate) {
    for (const [key, value] of Object.entries(uniqueFieldValues)) {
      const cfg = deprecatedForType[key];
      if (!cfg || !isNonEmptyFieldValue(value)) continue;
      return {
        success: false,
        statusCode: 400,
        code: DEPRECATED_FIELD_CODE,
        error: deprecatedFieldMessage(key, cfg),
        deprecated: { field: key, replaced_by: cfg.replaced_by, reason: cfg.reason ?? null, field_path: key },
      };
    }
  }
  const urlParams = listExtraUrlPatternParams(typeConfigForParams?.url_pattern);
  const urlParamShapes = inferUrlParamShapes(type, urlParams, rootName);

  const draftFirst = usesDraftFirstCreate(type, contentRootAbs);
  const sharedLayout = isSharedLayoutType(type, contentRootAbs);

  const activeUrlLocales = getSupportedLocales().filter(l => !skipLocales.includes(l));
  if (activeUrlLocales.length !== 1) {
    return {
      success: false,
      statusCode: 400,
      error: SINGLE_LOCALE_CREATE_ERROR,
    };
  }

  const urlParamValueForLocale = (param: string, loc: string): string | null =>
    normalizeUrlParamInput(urlParamValues[loc]?.[param]) ??
    normalizeUrlParamInput(uniqueFieldValues[param]);

  // URL pattern params are always written on locale YAML (never _common.yml).
  const perLocaleUrlParams: string[] = [];
  for (const param of urlParams) {
    if (activeUrlLocales.some((l) => urlParamValueForLocale(param, l))) {
      perLocaleUrlParams.push(param);
    }
  }

  if (isFreshCreate && urlParams.length > 0) {
    const missing: string[] = [];
    for (const param of urlParams) {
      for (const loc of activeUrlLocales) {
        if (!urlParamValueForLocale(param, loc)) missing.push(`${param} (${loc})`);
      }
    }
    if (missing.length > 0) {
      return {
        success: false,
        statusCode: 400,
        error: `Missing required URL fields: ${missing.join(", ")}`,
      };
    }
  }

  const skipEn = skipLocales.includes("en");
  const skipEs = skipLocales.includes("es");
  const enSlug = skipEn ? null : (input.slugEn || null);
  const esSlug = skipEs ? null : (input.slugEs || null);

  if (!enSlug && !esSlug) {
    return { success: false, statusCode: 400, error: "At least one locale slug must be provided" };
  }
  if (enSlug && !isSlug(enSlug)) {
    return { success: false, statusCode: 400, error: `Invalid English slug format. ${SLUG_FORMAT_HINT}` };
  }
  if (esSlug && !isSlug(esSlug)) {
    return { success: false, statusCode: 400, error: `Invalid Spanish slug format. ${SLUG_FORMAT_HINT}` };
  }
  if (
    (enSlug && isReservedTemplateVariantSlug(enSlug)) ||
    (esSlug && isReservedTemplateVariantSlug(esSlug))
  ) {
    return {
      success: false,
      statusCode: 400,
      error: 'Slug "template" and "single" are reserved for the shared-layout shell and cannot be used as entry slugs.',
    };
  }

  const folderSlug = (enSlug || esSlug)!;
  const existingTypeSlugs = contentIndex.listContentSlugs(type);
  if (existingTypeSlugs.includes(folderSlug)) {
    return { success: false, statusCode: 409, error: `A ${type} with slug "${folderSlug}" already exists` };
  }
  // Creation never resolves: a new slug that is another spelling of an existing page's ID or address is refused.
  let siteIndex: ContentIndex = contentIndex;
  try {
    const { getSiteContextMap } = await import("./site-manager");
    for (const ctx of getSiteContextMap().values()) {
      if (path.resolve(ctx.contentRoot) === path.resolve(contentRootAbs)) siteIndex = ctx.contentIndex;
    }
  } catch {}
  for (const candidate of [enSlug, esSlug]) {
    if (!candidate) continue;
    const owner = resolveEntryRef(siteIndex, { contentType: type, ref: candidate });
    if (owner.ok) {
      return {
        success: false,
        statusCode: 409,
        code: "slug_already_owned_by_other_entry",
        error: `"${candidate}" is already an address (or another spelling of one) of ${type} page "${owner.entryId}".`,
      };
    }
  }

  const folderPath = path.join(process.cwd(), rootName, getFolder(type), folderSlug);
  if (fs.existsSync(folderPath)) {
    return { success: false, statusCode: 409, error: `A ${type} with slug "${folderSlug}" already exists` };
  }

  fs.mkdirSync(folderPath, { recursive: true });
  const draftVariant = DEFAULT_DRAFT_VARIANT;
  const relFolder = `${rootName}/${getFolder(type)}/${folderSlug}`;

  const writeDraftVersioning = (locales: string[]) => {
    const data = buildDraftVersioning(locales, draftVariant);
    writeVersioningFile(
      folderPath,
      data,
      `${relFolder}/versioning.yml`,
      author,
      contentRootAbs,
    );
    for (const loc of locales) {
      recordDraftBase(
        { contentType: type, slug: folderSlug, locale: loc, variant: draftVariant, contentRoot: contentRootAbs },
        { author },
      );
    }
  };

  const draftSuccessData = (extra: Record<string, unknown> = {}) => ({
    success: true,
    slugEn: enSlug,
    slugEs: esSlug,
    type,
    directory: relFolder,
    status: "draft" as const,
    draftVariant,
    previewPath: `/private/preview/${type}/${folderSlug}?variant=${draftVariant}&locale=${enSlug ? "en" : "es"}`,
    ...extra,
  });

  if (sourceUrl || sourceSlug) {
    try {
      let foundSourceFolder = "";
      let resolved: ReturnType<typeof contentIndex.resolveUrl> = null;
      let resolvedSourceType = sourceType || type;

      if (sourceSlug) {
        const srcType = sourceType || type;
        const srcFolder = getFolder(srcType);
        const candidate = path.join(process.cwd(), rootName, srcFolder, sourceSlug);
        if (fs.existsSync(candidate)) {
          foundSourceFolder = candidate;
          resolvedSourceType = srcType;
        }
      } else if (sourceUrl) {
        const sourceUrlObj = new URL(sourceUrl);
        const sourcePath = sourceUrlObj.pathname;
        // Draft sitemap rows use /private/preview/:type/:slug — not a public URL pattern.
        const previewMatch = sourcePath.match(/^\/private\/preview\/([^/]+)\/([^/]+)\/?$/);
        if (previewMatch) {
          const previewType = sourceType || previewMatch[1];
          const previewSlug = previewMatch[2];
          const srcFolder = getFolder(previewType);
          const candidate = path.join(process.cwd(), rootName, srcFolder, previewSlug);
          if (fs.existsSync(candidate)) {
            foundSourceFolder = candidate;
            resolvedSourceType = previewType;
          }
        } else {
          resolved = contentIndex.resolveUrl(sourcePath);
          foundSourceFolder = resolved ? path.join(process.cwd(), resolved.entry.directory) : "";
          if (resolved) resolvedSourceType = resolved.contentType;
        }
      }

      if (foundSourceFolder) {
        // Cross-type duplication
        if (changeContentType && resolvedSourceType !== type) {
          const result = contentIndex.duplicateWithTypeChange({
            sourceDir: foundSourceFolder,
            sourceType: resolvedSourceType,
            targetType: type,
            targetDir: folderPath,
            newSlugs: { en: enSlug || undefined, es: esSlug || undefined },
            title: title || folderSlug,
            skipLocales,
            localeTitles,
          });
          for (const file of result.copiedFiles) {
            markFileAsModified(`${rootName}/${getFolder(type)}/${folderSlug}/${file}`, author);
          }
          const crossTypeStripInfo = deprecatedStripPayload(
            stripDeprecatedFromEntryFolder(folderPath, typeConfigForParams?.editor),
            deprecatedForType,
          );

          if (draftFirst) {
            // Convert live locale files → draft.{locale}.yml
            const draftLocales: string[] = [];
            for (const loc of getSupportedLocales().filter((l) => !skipLocales.includes(l))) {
              const livePath = path.join(folderPath, `${loc}.yml`);
              if (!fs.existsSync(livePath)) continue;
              const draftPath = path.join(folderPath, `${draftVariant}.${loc}.yml`);
              fs.renameSync(livePath, draftPath);
              markFileAsModified(`${relFolder}/${draftVariant}.${loc}.yml`, author);
              draftLocales.push(loc);
            }
            // Also rename any existing draft.* copied from a draft source
            for (const f of fs.readdirSync(folderPath)) {
              if (f === "versioning.yml") {
                fs.unlinkSync(path.join(folderPath, f));
                continue;
              }
              const stem = f.replace(/\.ya?ml$/, "");
              if (/^[a-z0-9-]+\.[a-z]{2}(?:-[a-z]{2})?$/.test(stem) && !stem.startsWith(`${draftVariant}.`)) {
                // Keep as additional drafts if from draft source with other variants — for cross-type, drop extras
                fs.unlinkSync(path.join(folderPath, f));
              }
            }
            // If source was already draft-only, files may already be draft.*
            if (draftLocales.length === 0) {
              for (const loc of getSupportedLocales().filter((l) => !skipLocales.includes(l))) {
                const dp = path.join(folderPath, `${draftVariant}.${loc}.yml`);
                if (fs.existsSync(dp)) draftLocales.push(loc);
              }
            }
            writeDraftVersioning(draftLocales);
            applyPublishedAtAfterDuplicate(type, folderSlug, true, author, contentRootAbs);
            contentIndex.refresh();
            invalidateContentCaches(type);
            return {
              success: true,
              data: draftSuccessData({
                duplicatedFrom: sourceUrl || `${resolvedSourceType}/${sourceSlug}`,
                typeChanged: true,
                conversion: {
                  from: resolvedSourceType,
                  to: type,
                  copiedFiles: result.copiedFiles,
                  strippedFields: result.strippedFields,
                  replacedVars: result.replacedVars,
                },
                ...(result.clearedFields.length > 0 ? { clearedFields: result.clearedFields } : {}),
                ...crossTypeStripInfo,
              }),
            };
          }

          applyPublishedAtAfterDuplicate(type, folderSlug, false, author, contentRootAbs);
          refreshSitemapEntriesForContentKey(type, folderSlug, getSupportedLocales().filter(l => !skipLocales.includes(l)));
          contentIndex.refresh();
          invalidateContentCaches(type);

          const localesToValidate1 = getSupportedLocales().filter(
            l => !skipLocales.includes(l) && fs.existsSync(path.join(folderPath, `${l}.yml`))
          );
          for (const locale of localesToValidate1) {
            const { error: validationError } = contentIndex.loadMergedContent(type, folderSlug, locale);
            if (validationError) {
              fs.rmSync(folderPath, { recursive: true, force: true });
              contentIndex.refresh();
              return { success: false, statusCode: 400, error: formatValidationError(type, validationError) };
            }
          }
          return {
            success: true,
            data: {
              success: true, slugEn: enSlug, slugEs: esSlug, type,
              directory: `${rootName}/${getFolder(type)}/${folderSlug}`,
              duplicatedFrom: sourceUrl || `${resolvedSourceType}/${sourceSlug}`, typeChanged: true,
              conversion: { from: resolvedSourceType, to: type, copiedFiles: result.copiedFiles, strippedFields: result.strippedFields, replacedVars: result.replacedVars },
              ...(result.clearedFields.length > 0 ? { clearedFields: result.clearedFields } : {}),
              ...crossTypeStripInfo,
            },
          };
        }

        // Same-type duplication
        const strippedDeprecated = new Set<string>();
        const sourceFiles = fs.readdirSync(foundSourceFolder);
        const parsedDupFiles: Array<{ file: string; parsed: Record<string, unknown> }> = [];
        const sourceLocaleFiles = new Set(
          sourceFiles.filter(f => f.endsWith(".yml") || f.endsWith(".yaml")).map(f => f.replace(/\.ya?ml$/, ""))
        );
        // Prefer live locale stems; fall back to draft.<locale> for draft sources
        const liveLocaleStems = new Set(
          [...sourceLocaleFiles].filter((s) => /^[a-z]{2}(-[a-z]{2})?$/.test(s)),
        );
        const draftLocaleFromFiles = new Map<string, string>(); // locale -> filename stem like draft.en
        for (const stem of sourceLocaleFiles) {
          const m = stem.match(/^([a-z0-9-]+)\.([a-z]{2}(?:-[a-z]{2})?)$/);
          if (m) draftLocaleFromFiles.set(m[2], stem);
        }

        for (const file of sourceFiles) {
          const fileLocale = file.replace(/\.yml$/, "");
          if (fileLocale !== "_common" && skipLocales.includes(fileLocale)) continue;
          if (!file.endsWith(".yml") && !file.endsWith(".yaml")) continue;

          // Draft-first: only copy _common + live locale files OR primary draft files
          if (draftFirst) {
            if (file === "versioning.yml" || file === "versioning.yaml") continue;
            const stem = file.replace(/\.ya?ml$/, "");
            const isLiveLocale = /^[a-z]{2}(-[a-z]{2})?$/.test(stem);
            const isCommon = file === "_common.yml" || file === "_common.yaml";
            const isPrimaryDraft = stem.startsWith(`${draftVariant}.`) ||
              (liveLocaleStems.size === 0 && /^[a-z0-9-]+\.[a-z]{2}(?:-[a-z]{2})?$/.test(stem));
            // When source is published: copy live only. When source is draft: copy draft.* files (one set).
            if (!isCommon && !isLiveLocale && !(liveLocaleStems.size === 0 && isPrimaryDraft && stem.startsWith(`${draftVariant}.`))) {
              // If no "draft." but other variants exist on draft source, copy first variant only via synthesis below
              if (!(liveLocaleStems.size === 0 && draftLocaleFromFiles.size > 0 && [...draftLocaleFromFiles.values()].includes(stem) && stem.split(".")[0] === (draftLocaleFromFiles.get(stem.split(".")[1] || "") || "").split(".")[0])) {
                // Simpler: if no live locales, copy only files matching DEFAULT draft variant or the first variant slug consistently
                if (liveLocaleStems.size === 0) {
                  const firstVariant = [...draftLocaleFromFiles.values()][0]?.split(".")[0];
                  if (!stem.startsWith(`${firstVariant}.`)) continue;
                } else {
                  continue;
                }
              }
            }
            if (!isCommon && !isLiveLocale && liveLocaleStems.size > 0) continue;
          }

          const rawContent = fs.readFileSync(path.join(foundSourceFolder, file), "utf8");

          const isContentFile =
            file === "_common.yml" || file === "_common.yaml" ||
            /^[a-z]{2,5}\.ya?ml$/.test(file) ||
            /^.+\.[a-z]{2,5}\.ya?ml$/.test(file);

          if (!isContentFile) {
            if (draftFirst) continue;
            fs.writeFileSync(path.join(folderPath, file), rawContent);
            markFileAsModified(`${rootName}/${getFolder(type)}/${folderSlug}/${file}`, author);
            continue;
          }

          const parsed = contentIndex.safeYamlLoad(rawContent) as Record<string, unknown> | null;
          if (!parsed) {
            fs.writeFileSync(path.join(folderPath, file), rawContent);
            markFileAsModified(`${rootName}/${getFolder(type)}/${folderSlug}/${file}`, author);
            continue;
          }

          delete parsed.redirects;
          if (parsed.meta && typeof parsed.meta === "object") {
            delete (parsed.meta as Record<string, unknown>).redirects;
          }

          const stem = file.replace(/\.ya?ml$/, "");
          const localeFromDraft = stem.match(/^[a-z0-9-]+\.([a-z]{2}(?:-[a-z]{2})?)$/)?.[1];
          const effectiveLocale = localeFromDraft || (file === "es.yml" ? "es" : file === "en.yml" ? "en" : fileLocale);

          const outFile = draftFirst && (file === "en.yml" || file === "es.yml" || /^[a-z]{2}(-[a-z]{2})?\.ya?ml$/.test(file) || localeFromDraft)
            ? `${draftVariant}.${effectiveLocale}.yml`
            : file;

          if (effectiveLocale === "es") {
            parsed.slug = esSlug || folderSlug;
          } else {
            parsed.slug = enSlug || folderSlug;
          }

          if (file === "_common.yml") {
            parsed.title = title;
            delete parsed.funnel;
            // Language comes from the language file; `locale` here is ignored legacy.
            if (isSingleAddressPattern(typeConfigForParams?.url_pattern)) delete parsed.locale;
            for (const [fieldName, newValue] of Object.entries(uniqueFieldValues)) {
              if (fieldName === "slug" || fieldName === "title") continue;
              parsed[fieldName] = coerceToOriginalType(String(newValue), parsed[fieldName]);
            }
            // URL pattern params must not live on _common.yml
            for (const param of urlParams) {
              delete parsed[param];
            }
            // Duplicates never keep source go-live date
            delete parsed[RESERVED_PUBLISHED_AT_FIELD];
            if (!draftFirst) {
              parsed[RESERVED_PUBLISHED_AT_FIELD] = new Date().toISOString();
            }
          } else if (
            file === "en.yml" || file === "es.yml" ||
            (draftFirst && (/^[a-z]{2}(-[a-z]{2})?\.ya?ml$/.test(file) || localeFromDraft))
          ) {
            // Funnel is page-level (`_common.yml`), and duplicates start without one.
            delete parsed.funnel;
            const locTitle = localeTitles[effectiveLocale] || title;
            parsed.title = locTitle;
            if (locTitle) {
              if (!parsed.meta || typeof parsed.meta !== "object") parsed.meta = {};
              (parsed.meta as Record<string, unknown>).page_title = locTitle;
            }
            for (const param of perLocaleUrlParams) {
              const v = urlParamValueForLocale(param, effectiveLocale);
              if (v) {
                const existing = parsed[param];
                parsed[param] = existing !== undefined
                  ? coerceToOriginalType(v, existing)
                  : formatUrlParamFieldValue(v, urlParamShapes[param] ?? "string");
              }
            }
            // Drop locale override of reserved go-live date (canonical is _common.yml)
            const ovr = parsed[FIELD_OVERRIDES_KEY];
            if (ovr && typeof ovr === "object" && !Array.isArray(ovr)) {
              const nextOvr = { ...(ovr as Record<string, unknown>) };
              delete nextOvr[RESERVED_PUBLISHED_AT_FIELD];
              if (Object.keys(nextOvr).length === 0) delete parsed[FIELD_OVERRIDES_KEY];
              else parsed[FIELD_OVERRIDES_KEY] = nextOvr;
            }
          }
          for (const f of stripDeprecatedKeys(parsed, typeConfigForParams?.editor)) {
            strippedDeprecated.add(f);
          }
          parsedDupFiles.push({ file: outFile, parsed });
        }

        // Synthesize missing locale files from the source (never for shared-layout —
        // those must stay single-locale at create/duplicate).
        if (!sharedLayout) {
          const supportedLocs = getSupportedLocales();
          const existingSourceLocale =
            supportedLocs.find(l => liveLocaleStems.has(l)) ||
            supportedLocs.find(l => draftLocaleFromFiles.has(l));
          if (existingSourceLocale) {
            for (const loc of supportedLocs) {
              if (skipLocales.includes(loc) || liveLocaleStems.has(loc) || (draftFirst && draftLocaleFromFiles.has(loc) && liveLocaleStems.size === 0)) {
                if (skipLocales.includes(loc)) continue;
                if (liveLocaleStems.has(loc)) continue;
                if (draftFirst && draftLocaleFromFiles.has(loc) && liveLocaleStems.size === 0) continue;
              }
              if (skipLocales.includes(loc)) continue;
              if (liveLocaleStems.has(loc)) continue;
              // Already have draft for this locale from copy
              if (parsedDupFiles.some((f) => f.file === `${draftVariant}.${loc}.yml` || f.file === `${loc}.yml`)) continue;

              const srcFile = liveLocaleStems.has(existingSourceLocale)
                ? `${existingSourceLocale}.yml`
                : `${draftLocaleFromFiles.get(existingSourceLocale)}.yml`;
              const srcRaw = fs.readFileSync(path.join(foundSourceFolder, srcFile), "utf8");
              const cloned = contentIndex.safeYamlLoad(srcRaw) as Record<string, unknown> | null;
              if (!cloned) continue;
              delete cloned.redirects;
              if (cloned.meta && typeof cloned.meta === "object") {
                delete (cloned.meta as Record<string, unknown>).redirects;
              }
              cloned.slug = loc === "es" ? (esSlug || folderSlug) : (enSlug || folderSlug);
              cloned.locale = loc;
              const clonedTitle = localeTitles[loc] || title;
              cloned.title = clonedTitle;
              if (clonedTitle) {
                if (!cloned.meta || typeof cloned.meta !== "object") cloned.meta = {};
                (cloned.meta as Record<string, unknown>).page_title = clonedTitle;
              }
              for (const param of perLocaleUrlParams) {
                const v = urlParamValueForLocale(param, loc);
                if (v) {
                  const existing = cloned[param];
                  cloned[param] = existing !== undefined
                    ? coerceToOriginalType(v, existing)
                    : formatUrlParamFieldValue(v, urlParamShapes[param] ?? "string");
                }
              }
              const synthFile = draftFirst ? `${draftVariant}.${loc}.yml` : `${loc}.yml`;
              for (const f of stripDeprecatedKeys(cloned, typeConfigForParams?.editor)) {
                strippedDeprecated.add(f);
              }
              parsedDupFiles.push({ file: synthFile, parsed: cloned });
            }
          }
        }

        const fieldEditorsByType = loadAllFieldEditors(rootName);
        const clearedFields: ClearedField[] = [];
        for (const { file, parsed } of parsedDupFiles) {
          clearedFields.push(
            ...wipeDocumentSectionsOnDuplicate(parsed, fieldEditorsByType, { file }),
          );
        }

        const { objs: regeneratedDup } = regenerateSectionIds(parsedDupFiles.map(f => f.parsed));
        const draftLocalesWritten: string[] = [];
        for (let i = 0; i < parsedDupFiles.length; i++) {
          const { file } = parsedDupFiles[i];
          const content = safeYamlDump(regeneratedDup[i], { lineWidth: 120, noRefs: true, sortKeys: false });
          fs.writeFileSync(path.join(folderPath, file), content);
          markFileAsModified(`${rootName}/${getFolder(type)}/${folderSlug}/${file}`, author);
          const dm = file.match(new RegExp(`^${draftVariant}\\.([a-z]{2}(?:-[a-z]{2})?)\\.ya?ml$`));
          if (dm) draftLocalesWritten.push(dm[1]);
        }

        const deprecatedStripInfo = deprecatedStripPayload(strippedDeprecated, deprecatedForType);

        if (draftFirst) {
          writeDraftVersioning(draftLocalesWritten.length > 0
            ? draftLocalesWritten
            : getSupportedLocales().filter((l) => !skipLocales.includes(l)));
          contentIndex.refresh();
          invalidateContentCaches(type);
          return {
            success: true,
            data: draftSuccessData({
              duplicatedFrom: sourceUrl || `${resolvedSourceType}/${sourceSlug}`,
              ...(clearedFields.length > 0 ? { clearedFields } : {}),
              ...deprecatedStripInfo,
            }),
          };
        }

        refreshSitemapEntriesForContentKey(type, folderSlug, getSupportedLocales().filter(l => !skipLocales.includes(l)));
        contentIndex.refresh();
        invalidateContentCaches(type);

        const localesToValidate2 = getSupportedLocales().filter(
          l => !skipLocales.includes(l) && fs.existsSync(path.join(folderPath, `${l}.yml`))
        );
        for (const locale of localesToValidate2) {
          const { error: validationError } = contentIndex.loadMergedContent(type, folderSlug, locale);
          if (validationError) {
            fs.rmSync(folderPath, { recursive: true, force: true });
            contentIndex.refresh();
            return { success: false, statusCode: 400, error: formatValidationError(type, validationError) };
          }
        }

        return {
          success: true,
          data: {
            success: true, slugEn: enSlug, slugEs: esSlug, type,
            directory: `${rootName}/${getFolder(type)}/${folderSlug}`,
            duplicatedFrom: sourceUrl || `${resolvedSourceType}/${sourceSlug}`,
            ...(clearedFields.length > 0 ? { clearedFields } : {}),
            ...deprecatedStripInfo,
          },
        };
      }
    } catch (dupError) {
      log.error({ err: dupError }, "Error duplicating content:");
      // Fall through to fresh create
    }
  }

  // Fresh create from field_mapping
  const typeConfig = typeConfigForParams;
  const fieldMappingRaw = typeConfig?.field_mapping ?? {};
  const fieldKeys = Object.keys(fieldMappingRaw).filter(k => !k.startsWith("_"));
  // Page-level fields (fieldScope "common") seed _common.yml; everything else seeds
  // each locale file so _common.yml never carries locale-scoped fields.
  const commonObj: Record<string, unknown> = {};
  const localeSeed: Record<string, unknown> = {};
  for (const key of fieldKeys) {
    if (key === "slug" || key === "title" || key === "locale") continue;
    if (deprecatedForType[key]) continue;
    if (key === RESERVED_PUBLISHED_AT_FIELD) {
      // Draft-first: omit until publish/promote. Live create: stamp now.
      if (!draftFirst) commonObj[key] = new Date().toISOString();
      continue;
    }
    if (urlParams.includes(key)) continue; // URL pattern params: per-locale below
    const ufv = uniqueFieldValues[key];
    const value =
      ufv !== undefined ? (typeof ufv === "boolean" ? ufv : coerceStringValue(ufv as string)) : "";
    if (isCommonField(key, { urlParams })) commonObj[key] = value;
    else localeSeed[key] = value;
  }
  const commonYml = yaml.dump(commonObj, { lineWidth: 120, noRefs: true, sortKeys: false });

  const makeLocaleObj = (slug: string, loc: string) => {
    const obj: Record<string, unknown> = { slug, ...localeSeed, sections: [] };
    if (fieldKeys.includes("locale")) obj.locale = loc;
    const localeTitle = localeTitles[loc];
    const effectiveTitle = localeTitle || title;
    if (effectiveTitle && (fieldKeys.includes("title") || localeTitle)) obj.title = effectiveTitle;
    if (effectiveTitle) obj.meta = { page_title: effectiveTitle };
    // Locale-specific URL params (e.g. category slug that differs per language)
    for (const param of perLocaleUrlParams) {
      const v = urlParamValueForLocale(param, loc);
      if (v) obj[param] = formatUrlParamFieldValue(v, urlParamShapes[param] ?? "string");
    }
    return obj;
  };
  const enYml = yaml.dump(makeLocaleObj(enSlug || folderSlug, "en"), { lineWidth: 120, noRefs: true, sortKeys: false });
  const esYml = yaml.dump(makeLocaleObj(esSlug || folderSlug, "es"), { lineWidth: 120, noRefs: true, sortKeys: false });

  const createdFiles: string[] = [];
  if (!fs.existsSync(path.join(folderPath, "_common.yml"))) {
    fs.writeFileSync(path.join(folderPath, "_common.yml"), commonYml);
    createdFiles.push("_common.yml");
    markFileAsModified(`${relFolder}/_common.yml`, author);
  }

  const freshDraftLocales: string[] = [];
  if (draftFirst) {
    if (!skipEn) {
      const f = `${draftVariant}.en.yml`;
      fs.writeFileSync(path.join(folderPath, f), enYml);
      createdFiles.push(f);
      markFileAsModified(`${relFolder}/${f}`, author);
      freshDraftLocales.push("en");
    }
    if (!skipEs) {
      const f = `${draftVariant}.es.yml`;
      fs.writeFileSync(path.join(folderPath, f), esYml);
      createdFiles.push(f);
      markFileAsModified(`${relFolder}/${f}`, author);
      freshDraftLocales.push("es");
    }
    writeDraftVersioning(freshDraftLocales);
    contentIndex.refresh();
    invalidateContentCaches(type);
    return {
      success: true,
      data: draftSuccessData({ files: createdFiles, skippedLocales: skipLocales.length > 0 ? skipLocales : undefined }),
    };
  }

  if (!skipEn && !fs.existsSync(path.join(folderPath, "en.yml"))) {
    fs.writeFileSync(path.join(folderPath, "en.yml"), enYml);
    createdFiles.push("en.yml");
    markFileAsModified(`${relFolder}/en.yml`, author);
  }
  if (!skipEs && !fs.existsSync(path.join(folderPath, "es.yml"))) {
    fs.writeFileSync(path.join(folderPath, "es.yml"), esYml);
    createdFiles.push("es.yml");
    markFileAsModified(`${relFolder}/es.yml`, author);
  }

  refreshSitemapEntriesForContentKey(type, folderSlug, getSupportedLocales().filter(l => !skipLocales.includes(l)));
  contentIndex.refresh();
  invalidateContentCaches(type);

  const localesToValidate3 = getSupportedLocales().filter(l => !skipLocales.includes(l));
  for (const locale of localesToValidate3) {
    const { error: validationError } = contentIndex.loadMergedContent(type, folderSlug, locale);
    if (validationError) {
      fs.rmSync(folderPath, { recursive: true, force: true });
      contentIndex.refresh();
      return { success: false, statusCode: 400, error: formatValidationError(type, validationError) };
    }
  }

  return {
    success: true,
    data: {
      success: true, slugEn: enSlug, slugEs: esSlug, type,
      directory: `${rootName}/${getFolder(type)}/${folderSlug}`,
      files: createdFiles,
      skippedLocales: skipLocales.length > 0 ? skipLocales : undefined,
    },
  };
}
