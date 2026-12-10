/**
 * Validation Cache Service (v5)
 *
 * Unified issue store: issues map + indexes (byEntry, byScope, …).
 * Persists to <contentRoot>/validation-cache.json and GCS in production.
 */

import * as fs from "fs";
import { toContentRootName } from "@shared/paths";
import { getDefaultContentRoot } from "../site-config";
import * as path from "path";
import type {
  ContentFile,
  DatabaseCacheEntry,
  EntryRunMeta,
  ExternalLinkIssueDetails,
  PageCacheEntry,
  StoredValidationIssue,
  ValidationCacheFile,
  ValidationCacheFileV5,
  ValidationCacheIndexes,
  ValidationIssue,
  ValidationIssueActor,
  ValidationIssueAttempt,
  ValidationIssueClaim,
  ValidationIssueCompletion,
  ValidatorResult,
} from "../../scripts/validation/shared/types";
import type { ValidationScope } from "../../scripts/validation/shared/runClass";
import { issuePathMatches } from "../../shared/normalizeIssuePath";
import {
  getValidatorRunClass,
  isCrossEntryValidator,
  isDatabaseValidator,
  isEntryLocalValidator,
  isMediaValidator,
} from "../../scripts/validation/shared/runClass";
import {
  buildEntryKey,
  entryKeyFromContentFile,
  isLegacySyntheticEntryKey,
  parseEntryKey,
} from "../../scripts/validation/shared/entryKey";
import { getCanonicalUrl } from "../../scripts/validation/shared/canonicalUrls";
import { isIssueCodeCodingAgentOnly } from "../../scripts/validation/shared/issueCodeRegistry";
import { siteSyncGcsKey, SYNC_FILENAMES, validationCacheReadKeys } from "@shared/gcsKeys";
import {
  formatAgentActorLine,
  isStaffUiActor,
  sameAgentIdentity,
} from "@shared/agent-identity";
import { gcs } from "../gcs";
import { getSiteContextMap } from "../site-manager";
import { child } from "../logger";
import {
  issueToStored,
  pageEntryFromStored,
} from "./validationCacheMerge";
import { emitValidationIssueWorkflowEvent, resolveSiteForIssue } from "../validation-events";
import { resolveValidationIssueMaxAttempts } from "../ai/validationIssuesConfig";
import type { ResolvedIssuesArchiveService } from "./resolvedIssuesArchiveService";
import { STAFF_DEFAULT_REPORT } from "./resolvedIssuesArchiveService";

const log = child({ module: "validationCacheService" });

const IS_PRODUCTION = process.env.NODE_ENV === "production";
const CACHE_VERSION = 5;
/** Soft claim TTL — same author can refresh; others wait for expiry or release. */
export const CLAIM_TTL_MS = 30 * 60 * 1000;

export function claimToApiRow(claim: ValidationIssueClaim): {
  by: string;
  at: string;
  expiresAt: string;
  actor?: ValidationIssueActor;
  report?: string;
} {
  return {
    by: claim.claimedBy,
    at: claim.claimedAt,
    expiresAt: claim.expiresAt,
    ...(claim.actor ? { actor: claim.actor } : {}),
    ...(claim.report ? { report: claim.report } : {}),
  };
}

export function completionToApiRow(completion: ValidationIssueCompletion): {
  by: string;
  at: string;
  actor?: ValidationIssueActor;
  report?: string;
} {
  return {
    by: completion.completedBy,
    at: completion.completedAt,
    ...(completion.actor ? { actor: completion.actor } : {}),
    ...(completion.report ? { report: completion.report } : {}),
  };
}

export function attemptToApiRow(attempt: ValidationIssueAttempt): ValidationIssueAttempt {
  return { ...attempt };
}

export type CacheIssueUpdateAction = "claim" | "release" | "complete" | "uncomplete";

function emptyIndexes(): ValidationCacheIndexes {
  return {
    byEntry: {},
    byScope: {},
    byMedia: {},
    byDatabase: {},
    byRedirect: {},
    byAds: {},
    byUrl: {},
  };
}

function emptyCache(): ValidationCacheFileV5 {
  return {
    meta: { version: 5, lastFullRunAt: null, lastSiteWideRunAt: null },
    issues: {},
    indexes: emptyIndexes(),
    runMeta: { byEntry: {}, byScope: {} },
    completions: {},
    claims: {},
    attempts: {},
    databases: {},
  };
}

function rebuildIndexes(
  issues: Record<string, StoredValidationIssue>,
  byUrl: Record<string, string> = {},
): ValidationCacheIndexes {
  const indexes = emptyIndexes();
  indexes.byUrl = { ...byUrl };

  for (const issue of Object.values(issues)) {
    const push = (bag: Record<string, string[]>, key: string) => {
      if (!bag[key]) bag[key] = [];
      if (!bag[key]!.includes(issue.id)) bag[key]!.push(issue.id);
    };
    const pushScope = (scope: ValidationScope) => {
      if (!indexes.byScope[scope]) indexes.byScope[scope] = [];
      if (!indexes.byScope[scope]!.includes(issue.id)) indexes.byScope[scope]!.push(issue.id);
    };

    for (const scope of issue.scopes) pushScope(scope);
    for (const t of issue.targets) {
      if (t.type === "entry") {
        push(indexes.byEntry, t.entryKey);
        if (t.url) indexes.byUrl[t.url] = t.entryKey;
      } else if (t.type === "media") {
        push(indexes.byMedia, t.imageId);
      } else if (t.type === "database") {
        push(indexes.byDatabase, t.dbSlug);
      } else if (t.type === "redirect") {
        push(indexes.byRedirect, t.from);
      } else if (t.type === "ads") {
        push(indexes.byAds!, `${t.platform}:${t.level}:${t.id ?? "none"}`);
      }
    }
    if (issue.ads) {
      for (const adId of issue.ads.affected_ads) push(indexes.byAds!, `${issue.ads.platform}:ad:${adId}`);
    }
  }
  return indexes;
}

function migratePagesToV4(
  pages: Record<string, PageCacheEntry>,
): Record<string, PageCacheEntry> {
  const out: typeof pages = {};
  for (const [url, entry] of Object.entries(pages ?? {})) {
    out[url] = {
      ...entry,
      lastFullRunAt: entry.lastFullRunAt ?? entry.lastRunAt,
    };
  }
  return out;
}

/**
 * v4 page rows used synthetic `legacy__…` entry keys that cannot be completed.
 * Do not carry them forward — preserve DB health + run timestamps only.
 * The next diagnostics run recreates real issues under type/slug/locale keys.
 */
function migrateV4ToV5(v4: {
  meta: { lastFullRunAt: string | null; version: number };
  pages: Record<string, PageCacheEntry>;
  databases?: Record<string, DatabaseCacheEntry>;
}): ValidationCacheFileV5 {
  void v4.pages;
  log.info(
    "[ValidationCache] v4→v5: discarding per-URL page issues (synthetic legacy keys); databases kept",
  );
  return {
    meta: {
      version: 5,
      lastFullRunAt: v4.meta?.lastFullRunAt ?? null,
      lastSiteWideRunAt: v4.meta?.lastFullRunAt ?? null,
    },
    issues: {},
    indexes: emptyIndexes(),
    runMeta: { byEntry: {}, byScope: {} },
    completions: {},
    claims: {},
    attempts: {},
    databases: v4.databases ?? {},
  };
}

/** True when an issue is a v4→v5 migration orphan (uncompletable synthetic key or validator tag). */
export function isMigrationOrphanIssue(issue: StoredValidationIssue): boolean {
  if (issue.validator === "legacy") return true;
  return issue.targets.some(
    (t) => t.type === "entry" && isLegacySyntheticEntryKey(t.entryKey),
  );
}

/**
 * Finish v4→v5: drop migration orphans from a cache file.
 * Policy: always drop (real validators recreate under real ids on the next run if still valid).
 */
export function stripMigrationOrphans(
  data: ValidationCacheFileV5,
): { data: ValidationCacheFileV5; removed: number } {
  const toDelete = Object.values(data.issues ?? {}).filter(isMigrationOrphanIssue);
  if (toDelete.length === 0) return { data, removed: 0 };

  const issues = { ...(data.issues ?? {}) };
  const completions = { ...(data.completions ?? {}) };
  const claims = { ...(data.claims ?? {}) };
  const attempts = { ...(data.attempts ?? {}) };
  for (const issue of toDelete) {
    delete issues[issue.id];
    delete completions[issue.id];
    delete claims[issue.id];
    delete attempts[issue.id];
  }

  const prevByUrl = data.indexes?.byUrl ?? {};
  const byUrl: Record<string, string> = {};
  for (const [url, ek] of Object.entries(prevByUrl)) {
    if (!isLegacySyntheticEntryKey(ek)) byUrl[url] = ek;
  }

  const byEntryIn: Record<string, EntryRunMeta> = {
    ...(data.runMeta?.byEntry ?? {}),
  };
  const byEntry: Record<string, EntryRunMeta> = {};
  for (const [ek, meta] of Object.entries(byEntryIn)) {
    if (isLegacySyntheticEntryKey(ek)) continue;
    if (meta?.byValidator?.legacy) {
      const { legacy: _drop, ...rest } = meta.byValidator;
      byEntry[ek] = { ...meta, byValidator: rest };
    } else {
      byEntry[ek] = meta;
    }
  }

  const byScopeIn = { ...(data.runMeta?.byScope ?? {}) };
  const byScope: typeof byScopeIn = {};
  for (const [scope, meta] of Object.entries(byScopeIn)) {
    if (!meta) continue;
    if (meta.byValidator?.legacy) {
      const { legacy: _drop, ...rest } = meta.byValidator;
      byScope[scope] = { ...meta, byValidator: rest };
    } else {
      byScope[scope] = meta;
    }
  }

  return {
    removed: toDelete.length,
    data: {
      ...data,
      issues,
      indexes: rebuildIndexes(issues, byUrl),
      runMeta: { byEntry, byScope },
      completions,
      claims,
      attempts,
    },
  };
}

function migrateCache(parsed: ValidationCacheFile): ValidationCacheFileV5 {
  const version = parsed.meta?.version ?? 0;
  let next: ValidationCacheFileV5;
  if (version >= 5 && "issues" in parsed && (parsed as ValidationCacheFileV5).issues) {
    const v5 = parsed as ValidationCacheFileV5;
    next = {
      ...v5,
      meta: {
        version: 5,
        lastFullRunAt: v5.meta.lastFullRunAt ?? null,
        lastSiteWideRunAt: v5.meta.lastSiteWideRunAt ?? v5.meta.lastFullRunAt ?? null,
      },
      indexes: v5.indexes ?? rebuildIndexes(v5.issues, v5.indexes?.byUrl ?? {}),
      runMeta: v5.runMeta ?? { byEntry: {}, byScope: {} },
      completions: v5.completions ?? {},
      claims: v5.claims ?? {},
      attempts: v5.attempts ?? {},
      databases: v5.databases ?? {},
    };
  } else if (version === 4 || version === 3 || version === 2) {
    log.info(`[ValidationCache] Migrating v${version} cache to v5`);
    const pages = migratePagesToV4(
      (parsed as { pages: Record<string, PageCacheEntry> }).pages,
    );
    next = migrateV4ToV5({
      meta: {
        lastFullRunAt: parsed.meta?.lastFullRunAt ?? null,
        version: 4,
      },
      pages,
      databases: (parsed as { databases?: Record<string, DatabaseCacheEntry> }).databases,
    });
  } else {
    log.info("[ValidationCache] Stale cache version — discarding and starting fresh");
    next = emptyCache();
  }

  const stripped = stripMigrationOrphans(next);
  if (stripped.removed > 0) {
    log.info(
      `[ValidationCache] Finished migration: dropped ${stripped.removed} orphan issue(s) (validator:legacy or legacy__ entry keys)`,
    );
  }
  return stripped.data;
}

function readFromDisk(cacheFile: string): ValidationCacheFileV5 {
  try {
    if (fs.existsSync(cacheFile)) {
      const raw = fs.readFileSync(cacheFile, "utf-8");
      const parsed = JSON.parse(raw) as ValidationCacheFile;
      if (parsed && typeof parsed === "object") {
        return migrateCache(parsed);
      }
    }
  } catch (err) {
    log.warn({ err }, "Failed to read validation-cache.json, starting fresh");
  }
  return emptyCache();
}

function issueScopesForValidatorName(name: string): ValidationScope[] {
  if (name === "redirects") return ["redirects", "site"];
  if (name === "sitemap") return ["sitemap", "site"];
  if (isMediaValidator(name)) return ["media", "site"];
  return ["site"];
}

export type AdsRemovalResolution = "verified_gone" | "resource_gone" | "rule_retired";

const ADS_RESOLUTION_REPORT: Record<AdsRemovalResolution, string> = {
  verified_gone: "Ads diagnostics checked again and the problem was gone.",
  resource_gone: "No longer applies: the ad, ad set or campaign was deleted in the ad platform.",
  rule_retired: "No longer checked: this Ads check was removed.",
};

export type AdsCacheChanges = {
  upserts: StoredValidationIssue[];
  /** Drop the pending overlay (verification failed / early fail); attempt recorded when given. */
  reopen: Array<{ id: string; attempt?: { by: string; report?: string } }>;
  removals: Array<{ id: string; resolution: AdsRemovalResolution; resolvedBy: string }>;
  /** Superseded by a group issue — removed without an archive row. */
  drops: string[];
  /** Stamp `runMeta.byScope.ads` (full Runs / Re-checks). */
  runAt?: string;
  validators?: string[];
};

export type ApplyValidatorResultsOptions = {
  contentFiles: ContentFile[];
  entryKeys?: string[];
  markSiteWide?: boolean;
  /** Content types whose pages were not loaded this run (empty database cache); their issues are kept as-is. */
  skippedContentTypes?: string[];
};

function issueOnlyTargetsSkippedTypes(
  issue: StoredValidationIssue,
  skippedTypes: Set<string>,
): boolean {
  if (skippedTypes.size === 0) return false;
  const entryTargets = issue.targets.filter((t) => t.type === "entry");
  if (entryTargets.length === 0) return false;
  return entryTargets.every((t) => {
    const parsed = parseEntryKey(t.entryKey);
    return parsed != null && skippedTypes.has(parsed.contentType);
  });
}

export class ValidationCacheService {
  private issues: Record<string, StoredValidationIssue> = {};
  private indexes: ValidationCacheIndexes = emptyIndexes();
  private runMetaByEntry: Record<string, EntryRunMeta> = {};
  private runMetaByScope: Partial<
    Record<ValidationScope, { lastRunAt: string; byValidator: Record<string, string>; dirty?: boolean }>
  > = {};
  private completions: Record<string, ValidationIssueCompletion> = {};
  private claims: Record<string, ValidationIssueClaim> = {};
  private attempts: Record<string, ValidationIssueAttempt[]> = {};
  private dbMap: Map<string, DatabaseCacheEntry> = new Map();
  private lastFullRunAt: string | null = null;
  private lastSiteWideRunAt: string | null = null;
  private writeQueue: Promise<void> = Promise.resolve();
  private cacheFile: string;
  private contentRoot: string;
  private contentFolder: string;
  /** When true, flush writes local file only (diagnostics worker; parent owns GCS). */
  private skipGcsUpload = false;
  private archive: ResolvedIssuesArchiveService | null;

  constructor(contentRoot: string, archive: ResolvedIssuesArchiveService | null = null) {
    this.contentRoot = contentRoot;
    this.archive = archive;
    this.cacheFile = path.join(contentRoot, "validation-cache.json");
    this.contentFolder = toContentRootName(contentRoot);
    this.loadFromDisk();
    if (this.archive) {
      void this.archive.migrateFromCompletionsOverlay(this).catch((err) => {
        log.warn({ err }, "[ValidationCache] Archive completions migration failed");
      });
    }
  }

  /** Site folder name (e.g. site_4geeks-com) for admin events. */
  getSiteFolder(): string {
    return this.contentFolder;
  }

  setSkipGcsUpload(skip: boolean): void {
    this.skipGcsUpload = skip;
  }

  /** Re-read validation-cache.json into memory (e.g. after worker flush). */
  reloadFromDisk(): void {
    this.loadFromDisk();
  }

  private gcsKey(): string {
    return siteSyncGcsKey(this.contentFolder, SYNC_FILENAMES.validationCache);
  }

  private applyLoadedData(data: ValidationCacheFileV5): void {
    this.lastFullRunAt = data.meta?.lastFullRunAt ?? null;
    this.lastSiteWideRunAt = data.meta?.lastSiteWideRunAt ?? null;
    this.issues = { ...(data.issues ?? {}) };
    this.indexes = data.indexes ?? rebuildIndexes(this.issues);
    this.runMetaByEntry = { ...(data.runMeta?.byEntry ?? {}) };
    this.runMetaByScope = { ...(data.runMeta?.byScope ?? {}) };
    this.completions = { ...(data.completions ?? {}) };
    this.claims = { ...(data.claims ?? {}) };
    this.attempts = { ...(data.attempts ?? {}) };
    this.dbMap = new Map(Object.entries(data.databases ?? {}));
    this.gcOrphanOverlays();
  }

  private dropCompletions(ids: Iterable<string>): void {
    for (const id of ids) {
      delete this.completions[id];
    }
  }

  private dropClaims(ids: Iterable<string>): void {
    for (const id of ids) {
      delete this.claims[id];
    }
  }

  private dropAttempts(ids: Iterable<string>): void {
    for (const id of ids) {
      delete this.attempts[id];
    }
  }

  private maxAttemptsCap(): number {
    return resolveValidationIssueMaxAttempts(this.contentRoot);
  }

  private recordAttempt(issueId: string, attempt: ValidationIssueAttempt): void {
    const prev = this.attempts[issueId] ?? [];
    this.attempts[issueId] = [attempt, ...prev].slice(0, this.maxAttemptsCap());
  }

  private emitReleasedEvent(
    issueId: string,
    attempt: ValidationIssueAttempt,
    agent_session_id?: string,
  ): void {
    const issue = this.issues[issueId];
    if (!issue) return;
    const site = resolveSiteForIssue(issue, this.contentFolder) ?? this.contentFolder;
    if (!site?.startsWith("site_")) return;
    emitValidationIssueWorkflowEvent({
      type: "validation_issue_released",
      site,
      issue,
      author: attempt.by,
      actor: attempt.actor,
      agent_session_id,
      attempt,
    });
  }

  /** Expire claim → record ttl_expired attempt (+ optional event), then delete claim. */
  private expireClaim(
    issueId: string,
    claim: ValidationIssueClaim,
    opts?: { emit?: boolean },
  ): void {
    const existing = this.attempts[issueId] ?? [];
    const already =
      existing[0]?.reason === "ttl_expired" &&
      existing[0]?.claimedAt === claim.claimedAt &&
      existing[0]?.claimedBy === claim.claimedBy;
    if (!already) {
      const attempt: ValidationIssueAttempt = {
        by: claim.claimedBy,
        claimedBy: claim.claimedBy,
        at: new Date().toISOString(),
        reason: "ttl_expired",
        ...(claim.actor ? { actor: claim.actor } : {}),
        claimedAt: claim.claimedAt,
        ...(claim.report ? { claimReport: claim.report } : {}),
      };
      this.recordAttempt(issueId, attempt);
      if (opts?.emit !== false) {
        this.emitReleasedEvent(issueId, attempt);
      }
    }
    delete this.claims[issueId];
  }

  /** Drop overlay records whose issue id is gone, and expired claims. */
  private gcOrphanOverlays(opts?: { emitTtl?: boolean }): void {
    for (const id of Object.keys(this.completions)) {
      if (!this.issues[id]) delete this.completions[id];
    }
    for (const id of Object.keys(this.attempts)) {
      if (!this.issues[id]) delete this.attempts[id];
    }
    const now = Date.now();
    for (const [id, claim] of Object.entries(this.claims)) {
      if (!this.issues[id]) {
        delete this.claims[id];
        continue;
      }
      if (new Date(claim.expiresAt).getTime() <= now) {
        // On disk load, record without re-emitting; live GC/getActiveClaim emits.
        this.expireClaim(id, claim, { emit: opts?.emitTtl === true });
      }
    }
  }

  isIssueCompleted(issueId: string): boolean {
    return Boolean(this.completions[issueId]);
  }

  getCompletion(issueId: string): ValidationIssueCompletion | undefined {
    return this.completions[issueId];
  }

  getCompletions(): Record<string, ValidationIssueCompletion> {
    return { ...this.completions };
  }

  getAttempts(issueId: string): ValidationIssueAttempt[] {
    return [...(this.attempts[issueId] ?? [])];
  }

  /**
   * Record a refused complete (issue still open after revalidation) for forensics.
   * Does not soft-complete or clear the claim.
   */
  recordCompleteRejectedAttempt(
    issueId: string,
    args: {
      by: string;
      claimedBy?: string;
      actor?: ValidationIssueActor;
      report?: string;
      claimedAt?: string;
      claimReport?: string;
      agent_session_id?: string;
    },
  ): ValidationIssueAttempt {
    const attempt: ValidationIssueAttempt = {
      by: args.by,
      claimedBy: args.claimedBy,
      at: new Date().toISOString(),
      reason: "complete_rejected_still_open",
      ...(args.actor ? { actor: args.actor } : {}),
      ...(args.report ? { report: args.report } : {}),
      ...(args.claimedAt ? { claimedAt: args.claimedAt } : {}),
      ...(args.claimReport ? { claimReport: args.claimReport } : {}),
      ...(args.agent_session_id ? { agent_session_id: args.agent_session_id } : {}),
    };
    this.recordAttempt(issueId, attempt);
    return attempt;
  }

  getIssueById(issueId: string): StoredValidationIssue | undefined {
    return this.issues[issueId];
  }

  /** Active (non-expired) claim, or undefined. Expired rows are recorded + GC'd. */
  getActiveClaim(issueId: string, nowMs: number = Date.now()): ValidationIssueClaim | undefined {
    const claim = this.claims[issueId];
    if (!claim) return undefined;
    if (new Date(claim.expiresAt).getTime() <= nowMs) {
      this.expireClaim(issueId, claim);
      return undefined;
    }
    return claim;
  }

  isClaimActive(issueId: string, nowMs: number = Date.now()): boolean {
    return Boolean(this.getActiveClaim(issueId, nowMs));
  }

  /**
   * Locale-strict: true when `author` holds at least one non-expired claim on an
   * issue indexed under the live entry key for contentType/slug/locale.
   */
  authorHasActiveClaimOnEntry(opts: {
    author: string;
    contentType: string;
    slug: string;
    locale: string;
    actor?: ValidationIssueActor | null;
    nowMs?: number;
  }): { has_active_claim: boolean; claim_issue_ids: string[] } {
    const author = opts.author.trim();
    if (!author || !opts.contentType?.trim() || !opts.slug?.trim() || !opts.locale?.trim()) {
      return { has_active_claim: false, claim_issue_ids: [] };
    }
    const entryKey = buildEntryKey(opts.contentType, opts.slug, opts.locale);
    const nowMs = opts.nowMs ?? Date.now();
    const claim_issue_ids: string[] = [];
    for (const issue of this.getIssuesByEntryKey(entryKey)) {
      const claim = this.getActiveClaim(issue.id, nowMs);
      if (
        claim &&
        sameAgentIdentity(claim.claimedBy, claim.actor, author, opts.actor ?? null)
      ) {
        claim_issue_ids.push(issue.id);
      }
    }
    return { has_active_claim: claim_issue_ids.length > 0, claim_issue_ids };
  }

  /**
   * Extend TTL for this author's active claims on the live entry key.
   * Returns how many claim rows were refreshed.
   */
  async refreshClaimsForEntry(opts: {
    author: string;
    contentType: string;
    slug: string;
    locale: string;
    actor?: ValidationIssueActor | null;
    nowMs?: number;
  }): Promise<{ refreshed: number; claim_issue_ids: string[] }> {
    const author = opts.author.trim();
    if (!author || !opts.contentType?.trim() || !opts.slug?.trim() || !opts.locale?.trim()) {
      return { refreshed: 0, claim_issue_ids: [] };
    }
    const entryKey = buildEntryKey(opts.contentType, opts.slug, opts.locale);
    const nowMs = opts.nowMs ?? Date.now();
    const claim_issue_ids: string[] = [];
    for (const issue of this.getIssuesByEntryKey(entryKey)) {
      const claim = this.getActiveClaim(issue.id, nowMs);
      if (
        !claim ||
        !sameAgentIdentity(claim.claimedBy, claim.actor, author, opts.actor ?? null)
      ) {
        continue;
      }
      this.claims[issue.id] = {
        ...claim,
        expiresAt: new Date(nowMs + CLAIM_TTL_MS).toISOString(),
      };
      claim_issue_ids.push(issue.id);
    }
    if (claim_issue_ids.length > 0) {
      await this.flush();
    }
    return { refreshed: claim_issue_ids.length, claim_issue_ids };
  }

  private buildClaim(
    claimedBy: string,
    actor?: ValidationIssueActor,
    report?: string,
    nowMs: number = Date.now(),
  ): ValidationIssueClaim {
    return {
      claimedBy,
      claimedAt: new Date(nowMs).toISOString(),
      expiresAt: new Date(nowMs + CLAIM_TTL_MS).toISOString(),
      ...(actor ? { actor } : {}),
      ...(report ? { report } : {}),
    };
  }

  /**
   * Soft-complete: hide from open lists/counts until the next cache write resurfaces the id.
   * Also clears any active claim on the issue.
   */
  async completeIssue(
    issueId: string,
    completedBy: string,
    actor?: ValidationIssueActor,
    report?: string,
  ): Promise<{ ok: true; completion: ValidationIssueCompletion } | { ok: false; error: string }> {
    if (!this.issues[issueId]) {
      return { ok: false, error: `Unknown issue id: ${issueId}` };
    }
    const completion: ValidationIssueCompletion = {
      completedBy,
      completedAt: new Date().toISOString(),
      ...(actor ? { actor } : {}),
      ...(report ? { report } : {}),
    };
    this.completions[issueId] = completion;
    delete this.claims[issueId];
    if (this.archive) {
      const issue = this.issues[issueId];
      if (issue) {
        const archiveReport =
          report ?? (actor?.type !== "mcp" ? STAFF_DEFAULT_REPORT : undefined);
        void this.archive
          .appendResolved(issue, {
            resolvedBy: completedBy,
            actor,
            report: archiveReport,
            resolution: "soft_complete",
          })
          .catch((err) => {
            log.warn({ err, issueId }, "[ValidationCache] Archive soft-complete failed");
          });
      }
    }
    await this.flush();
    return { ok: true, completion };
  }

  async uncompleteIssue(
    issueId: string,
  ): Promise<{ ok: true } | { ok: false; error: string }> {
    if (!this.completions[issueId]) {
      if (!this.issues[issueId]) {
        return { ok: false, error: `Unknown issue id: ${issueId}` };
      }
      return { ok: true };
    }
    delete this.completions[issueId];
    if (this.archive) {
      void this.archive.markReopened(issueId).catch((err) => {
        log.warn({ err, issueId }, "[ValidationCache] Archive markReopened failed");
      });
    }
    await this.flush();
    return { ok: true };
  }

  async claimIssue(
    issueId: string,
    claimedBy: string,
    actor?: ValidationIssueActor,
    report?: string,
  ): Promise<
    | { ok: true; claim: ValidationIssueClaim }
    | { ok: false; error: string; code?: string; claimedBy?: string }
  > {
    const issue = this.issues[issueId];
    if (!issue) {
      return { ok: false, error: `Unknown issue id: ${issueId}` };
    }
    if (isIssueCodeCodingAgentOnly(issue.validator, issue.code)) {
      return {
        ok: false,
        error:
          `Issue ${issue.code} requires a coding agent or staff (filesystem/content repo). ` +
          `MCP agents must not claim it — leave for Diagnostics / Cursor coding agent.`,
        code: "issue_coding_agent_only",
      };
    }
    const existing = this.getActiveClaim(issueId);
    if (
      existing &&
      !sameAgentIdentity(existing.claimedBy, existing.actor, claimedBy, actor ?? null)
    ) {
      const holder = formatAgentActorLine(existing.claimedBy, existing.actor);
      return {
        ok: false,
        error: `Issue already claimed by ${holder} until ${existing.expiresAt}`,
        code: "issue_already_claimed",
        claimedBy: existing.claimedBy,
      };
    }
    const claimReport =
      report ??
      (existing &&
      sameAgentIdentity(existing.claimedBy, existing.actor, claimedBy, actor ?? null)
        ? existing.report
        : undefined);
    const claim = this.buildClaim(claimedBy, actor, claimReport);
    this.claims[issueId] = claim;
    await this.flush();
    return { ok: true, claim };
  }

  /**
   * Release a claim. `force` allows staff to clear another author's claim.
   * With an active claim, `report` is required and an attempt is recorded.
   * With no active claim: idempotent success, no new attempt.
   */
  async releaseIssue(
    issueId: string,
    author: string,
    options?: {
      force?: boolean;
      report?: string;
      actor?: ValidationIssueActor;
      agent_session_id?: string;
    },
  ): Promise<
    | { ok: true; attempt: ValidationIssueAttempt | null }
    | { ok: false; error: string; code?: string }
  > {
    if (!this.issues[issueId] && !this.claims[issueId]) {
      return { ok: false, error: `Unknown issue id: ${issueId}` };
    }
    const existing = this.getActiveClaim(issueId);
    if (!existing) {
      delete this.claims[issueId];
      await this.flush();
      return { ok: true, attempt: null };
    }
    const ownsClaim = sameAgentIdentity(
      existing.claimedBy,
      existing.actor,
      author,
      options?.actor ?? null,
    );
    const uiOverride = isStaffUiActor(options?.actor) || options?.force === true;
    if (!ownsClaim && !uiOverride) {
      const holder = formatAgentActorLine(existing.claimedBy, existing.actor);
      return {
        ok: false,
        error: `Claimed by ${holder}; only that agent role or staff UI can release`,
        code: "claim_not_owned",
      };
    }
    const report = options?.report?.trim();
    if (!report || report.length < 80) {
      return {
        ok: false,
        error: "release requires report (min 80 characters): what you tried and why you are stopping",
        code: "report_required",
      };
    }
    const attempt: ValidationIssueAttempt = {
      by: author,
      claimedBy: existing.claimedBy,
      at: new Date().toISOString(),
      reason: "released",
      report,
      claimedAt: existing.claimedAt,
      ...(existing.report ? { claimReport: existing.report } : {}),
      ...(options?.actor ? { actor: options.actor } : existing.actor ? { actor: existing.actor } : {}),
      ...(options?.agent_session_id ? { agent_session_id: options.agent_session_id } : {}),
    };
    this.recordAttempt(issueId, attempt);
    delete this.claims[issueId];
    this.emitReleasedEvent(issueId, attempt, options?.agent_session_id);
    await this.flush();
    return { ok: true, attempt };
  }

  async updateIssue(
    issueId: string,
    action: CacheIssueUpdateAction,
    author: string,
    options?: {
      staffForceRelease?: boolean;
      actor?: ValidationIssueActor;
      report?: string;
      agent_session_id?: string;
    },
  ): Promise<
    | {
        ok: true;
        action: CacheIssueUpdateAction;
        completed?: { by: string; at: string; actor?: ValidationIssueActor; report?: string } | null;
        claimed?: {
          by: string;
          at: string;
          expiresAt: string;
          actor?: ValidationIssueActor;
          report?: string;
        } | null;
        attempt?: ValidationIssueAttempt | null;
      }
    | { ok: false; error: string; code?: string; status?: number; claimedBy?: string }
  > {
    const actor = options?.actor;
    const report = options?.report;
    switch (action) {
      case "claim": {
        const r = await this.claimIssue(issueId, author, actor, report);
        if (!r.ok) {
          return {
            ok: false,
            error: r.error,
            code: r.code,
            status:
              r.code === "issue_already_claimed"
                ? 409
                : r.code === "issue_coding_agent_only"
                  ? 400
                  : 404,
            claimedBy: r.claimedBy,
          };
        }
        return {
          ok: true,
          action,
          claimed: claimToApiRow(r.claim),
          completed: null,
        };
      }
      case "release": {
        const r = await this.releaseIssue(issueId, author, {
          force: options?.staffForceRelease === true,
          report,
          actor,
          agent_session_id: options?.agent_session_id,
        });
        if (!r.ok) {
          return {
            ok: false,
            error: r.error,
            code: r.code,
            status:
              r.code === "claim_not_owned" ? 403 : r.code === "report_required" ? 400 : 404,
          };
        }
        return { ok: true, action, claimed: null, attempt: r.attempt };
      }
      case "complete": {
        const r = await this.completeIssue(issueId, author, actor, report);
        if (!r.ok) return { ok: false, error: r.error, status: 404 };
        return {
          ok: true,
          action,
          completed: completionToApiRow(r.completion),
          claimed: null,
        };
      }
      case "uncomplete": {
        const r = await this.uncompleteIssue(issueId);
        if (!r.ok) return { ok: false, error: r.error, status: 404 };
        const claim = this.getActiveClaim(issueId);
        return {
          ok: true,
          action,
          completed: null,
          claimed: claim ? claimToApiRow(claim) : null,
        };
      }
      default:
        return { ok: false, error: `Unknown action: ${action}`, status: 400 };
    }
  }

  /** Issues for an entry that are not soft-completed (open work queue / counts). */
  getOpenIssuesByEntryKey(entryKey: string): StoredValidationIssue[] {
    return this.getIssuesByEntryKey(entryKey).filter((i) => !this.completions[i.id]);
  }

  private loadFromDisk(): void {
    const data = readFromDisk(this.cacheFile);
    this.applyLoadedData(data);
    log.info(
      `[ValidationCache] Loaded ${Object.keys(this.issues).length} issues, ${this.dbMap.size} database entries from disk`,
    );
  }

  async loadFromBucket(): Promise<void> {
    if (!IS_PRODUCTION || !gcs.available) {
      if (!IS_PRODUCTION) {
        log.info("[ValidationCache] Development mode, using local file only");
      }
      return;
    }

    try {
      const result = await gcs.downloadFirstExisting(validationCacheReadKeys(this.contentFolder));
      if (!result) {
        log.info("[ValidationCache] No cache found in bucket, using local file");
        return;
      }

      const parsed = JSON.parse(result.data.toString("utf-8")) as ValidationCacheFile;
      if (!parsed || typeof parsed !== "object") {
        log.warn("[ValidationCache] Invalid cache in bucket, keeping local file");
        return;
      }

      this.applyLoadedData(migrateCache(parsed));
      this.writeLocalFile();
      log.info(`[ValidationCache] Loaded ${Object.keys(this.issues).length} issues from GCS`);
    } catch (err) {
      log.error({ err }, "[ValidationCache] Error loading from bucket:");
    }
  }

  /**
   * Dev-only: overwrite local validation-cache.json with the production GCS copy.
   * Never uploads. Production hosts already load from the bucket on boot.
   */
  async pullFromBucket(): Promise<{
    success: boolean;
    pulled: boolean;
    gcsKey: string;
    issueCount: number;
    reason?: string;
  }> {
    const gcsKey = this.gcsKey();
    const currentCount = () => Object.keys(this.issues).length;

    if (IS_PRODUCTION) {
      return {
        success: false,
        pulled: false,
        gcsKey,
        issueCount: currentCount(),
        reason:
          "Pull production is only available in development. This host already uses the production validation cache.",
      };
    }

    if (!gcs.available) {
      gcs.initBootstrapFromEnv();
    }
    if (!gcs.available) {
      return {
        success: false,
        pulled: false,
        gcsKey,
        issueCount: currentCount(),
        reason: "GCS is unavailable — missing GCS_BUCKET_NAME or credentials.",
      };
    }

    try {
      const result = await gcs.downloadFirstExisting(validationCacheReadKeys(this.contentFolder));
      if (!result) {
        return {
          success: false,
          pulled: false,
          gcsKey,
          issueCount: currentCount(),
          reason: "No validation-cache.json found in GCS.",
        };
      }

      const parsed = JSON.parse(result.data.toString("utf-8")) as ValidationCacheFile;
      if (!parsed || typeof parsed !== "object") {
        return {
          success: false,
          pulled: false,
          gcsKey: result.key,
          issueCount: currentCount(),
          reason: "GCS validation-cache.json is invalid.",
        };
      }

      this.applyLoadedData(migrateCache(parsed));
      this.writeLocalFile();
      const issueCount = Object.keys(this.issues).length;
      log.info(
        { gcsKey: result.key, issueCount },
        "[ValidationCache] Pulled production cache from GCS (local only; no upload)",
      );
      return { success: true, pulled: true, gcsKey: result.key, issueCount };
    } catch (err) {
      log.error({ err }, "[ValidationCache] Failed to pull from GCS:");
      return {
        success: false,
        pulled: false,
        gcsKey,
        issueCount: currentCount(),
        reason: err instanceof Error ? err.message : "Failed to pull validation cache from GCS.",
      };
    }
  }

  resolveEntryKeyFromUrl(url: string): string | undefined {
    return this.indexes.byUrl[url];
  }

  registerUrl(url: string, entryKey: string): void {
    this.indexes.byUrl[url] = entryKey;
  }

  getIssuesByEntryKey(entryKey: string): StoredValidationIssue[] {
    const ids = this.indexes.byEntry[entryKey] ?? [];
    return ids.map((id) => this.issues[id]).filter(Boolean) as StoredValidationIssue[];
  }

  getIssuesByScope(scope: ValidationScope): StoredValidationIssue[] {
    const ids = this.indexes.byScope[scope] ?? [];
    return ids.map((id) => this.issues[id]).filter(Boolean) as StoredValidationIssue[];
  }

  getAllIssues(): StoredValidationIssue[] {
    return Object.values(this.issues);
  }

  getRunMetaForEntry(entryKey: string): EntryRunMeta | undefined {
    return this.runMetaByEntry[entryKey];
  }

  markEntryDirty(entryKey: string): void {
    const existing = this.runMetaByEntry[entryKey] ?? {
      lastRunAt: new Date().toISOString(),
      byValidator: {},
    };
    this.runMetaByEntry[entryKey] = { ...existing, dirty: true };
  }

  /** Remove all issues and run-meta for an entry key (e.g. unpublish / delete variant). */
  clearEntryKey(entryKey: string): void {
    const ids = [...(this.indexes.byEntry[entryKey] ?? [])];
    this.dropCompletions(ids);
    this.dropClaims(ids);
    this.dropAttempts(ids);
    for (const id of ids) {
      delete this.issues[id];
    }
    delete this.indexes.byEntry[entryKey];
    delete this.runMetaByEntry[entryKey];
    this.indexes = rebuildIndexes(this.issues, this.indexes.byUrl);
  }

  markScopeDirty(scope: ValidationScope): void {
    const existing = this.runMetaByScope[scope] ?? {
      lastRunAt: new Date().toISOString(),
      byValidator: {},
    };
    this.runMetaByScope[scope] = { ...existing, dirty: true };
  }

  /** Ads diagnostics issues (scope `ads`), including pending-verification ones. */
  getAdsIssues(): StoredValidationIssue[] {
    return this.getIssuesByScope("ads");
  }

  /** Issue ids indexed under an Ads ladder key (`meta:campaign:123`, `meta:ad:456`). */
  getAdsIssueIdsByKey(key: string): string[] {
    return [...(this.indexes.byAds?.[key] ?? [])];
  }

  getAdsRunAt(): string | null {
    return this.runMetaByScope.ads?.lastRunAt ?? null;
  }

  /**
   * Single write path for Ads diagnostics results (web process only). Upserts keep any
   * pending-verification overlay unless the id is listed in `reopen`; removals are archived with
   * their resolution; `drops` disappear silently (merged into a group issue).
   */
  applyAdsChanges(changes: AdsCacheChanges): void {
    const archived: Record<AdsRemovalResolution, StoredValidationIssue[]> = {
      verified_gone: [],
      resource_gone: [],
      rule_retired: [],
    };
    const resolvedBy: Record<AdsRemovalResolution, string> = {
      verified_gone: "ads-diagnostics",
      resource_gone: "ads-diagnostics",
      rule_retired: "ads-diagnostics",
    };
    const forget = (id: string) => {
      delete this.issues[id];
      delete this.completions[id];
      delete this.claims[id];
      delete this.attempts[id];
    };
    for (const r of changes.removals) {
      const issue = this.issues[r.id];
      if (!issue) continue;
      archived[r.resolution].push(issue);
      resolvedBy[r.resolution] = r.resolvedBy;
      forget(r.id);
    }
    for (const id of changes.drops) forget(id);
    for (const r of changes.reopen) {
      if (!this.issues[r.id]) continue;
      const prior = this.completions[r.id];
      delete this.completions[r.id];
      if (r.attempt) {
        this.recordCompleteRejectedAttempt(r.id, {
          by: r.attempt.by,
          ...(r.attempt.report ? { report: r.attempt.report } : {}),
          ...(prior?.actor ? { actor: prior.actor } : {}),
        });
      }
      if (this.archive) {
        void this.archive.markReopened(r.id).catch((err) => {
          log.warn({ err, issueId: r.id }, "[ValidationCache] Archive reopen failed");
        });
      }
    }
    for (const row of changes.upserts) {
      const isNew = !this.issues[row.id];
      this.issues[row.id] = row;
      if (isNew && this.archive) this.archive.onOpenIssueInserted(row.id);
    }
    if (changes.runAt) {
      const prev = this.runMetaByScope.ads ?? { lastRunAt: changes.runAt, byValidator: {} };
      const byValidator = { ...prev.byValidator };
      for (const v of changes.validators ?? []) byValidator[v] = changes.runAt;
      this.runMetaByScope.ads = { lastRunAt: changes.runAt, byValidator, dirty: false };
    }
    this.indexes = rebuildIndexes(this.issues, this.indexes.byUrl);
    if (this.archive) {
      for (const [resolution, issues] of Object.entries(archived) as Array<[AdsRemovalResolution, StoredValidationIssue[]]>) {
        if (issues.length === 0) continue;
        void this.archive
          .appendResolvedBatch(issues, { resolvedBy: resolvedBy[resolution], resolution, report: ADS_RESOLUTION_REPORT[resolution] })
          .catch((err) => log.warn({ err, resolution }, "[ValidationCache] Ads archive failed"));
      }
    }
  }

  /** Mark fixed → pending verification (not resolved; no archive row until verified). */
  setAdsPending(issueId: string, completion: ValidationIssueCompletion): boolean {
    const issue = this.issues[issueId];
    if (!issue?.ads) return false;
    this.completions[issueId] = completion;
    delete this.claims[issueId];
    this.issues[issueId] = { ...issue, ads: { ...issue.ads, last_action_at: completion.completedAt } };
    return true;
  }

  /** Undo a mark fixed → open again immediately. */
  clearAdsPending(issueId: string, atIso: string): boolean {
    const issue = this.issues[issueId];
    if (!issue?.ads) return false;
    delete this.completions[issueId];
    this.issues[issueId] = { ...issue, ads: { ...issue.ads, last_action_at: atIso } };
    return true;
  }

  applyValidatorResults(
    validators: ValidatorResult[],
    options: ApplyValidatorResultsOptions,
  ): void {
    const nowIso = new Date().toISOString();
    const contentFiles = options.contentFiles;
    const entryKeySet =
      options.entryKeys && options.entryKeys.length > 0
        ? new Set(options.entryKeys)
        : null;
    const skippedTypes = new Set(options.skippedContentTypes ?? []);

    for (const file of contentFiles) {
      // Shared public URLs: only live (non-variant) rows own byUrl → entryKey.
      if (file.variant) continue;
      const ek = entryKeyFromContentFile(file);
      const url = getCanonicalUrl(file);
      this.indexes.byUrl[url] = ek;
    }

    for (const v of validators) {
      const runClass = getValidatorRunClass(v.name);
      this.clearValidatorSlice(v.name, runClass, entryKeySet, skippedTypes);

      const stampedErrors = v.errors.map((i) => ({
        ...i,
        validator: v.name,
        category: i.category ?? v.category,
      }));
      const stampedWarnings = v.warnings.map((i) => ({
        ...i,
        validator: v.name,
        category: i.category ?? v.category,
      }));

      for (const raw of [...stampedErrors, ...stampedWarnings]) {
        const stored = issueToStored(raw, v.name, nowIso, contentFiles);
        const priorCompletion = this.completions[stored.id];
        if (priorCompletion) {
          const priorIssue = this.issues[stored.id];
          emitValidationIssueWorkflowEvent({
            type: "validation_issue_reopened",
            site: this.contentFolder,
            issue: priorIssue ?? stored,
            author: priorCompletion.completedBy,
            priorCompletion,
          });
          if (this.archive) {
            void this.archive.markReopened(stored.id).catch((err) => {
              log.warn({ err, issueId: stored.id }, "[ValidationCache] Archive reopen failed");
            });
          }
        }
        // Fresh write resurfaces: clear soft-complete for this id.
        delete this.completions[stored.id];
        this.issues[stored.id] = stored;
        if (this.archive) {
          this.archive.onOpenIssueInserted(stored.id);
        }
      }

      if (isEntryLocalValidator(v.name) && entryKeySet) {
        for (const ek of entryKeySet) {
          const prev = this.runMetaByEntry[ek] ?? { lastRunAt: nowIso, byValidator: {} };
          this.runMetaByEntry[ek] = {
            lastRunAt: nowIso,
            byValidator: { ...prev.byValidator, [v.name]: nowIso },
            dirty: false,
          };
        }
      } else if (isCrossEntryValidator(v.name) || isMediaValidator(v.name)) {
        for (const issue of Object.values(this.issues)) {
          if (issue.validator !== v.name) continue;
          if (issueOnlyTargetsSkippedTypes(issue, skippedTypes)) continue;
          for (const t of issue.targets) {
            if (t.type !== "entry") continue;
            const prev = this.runMetaByEntry[t.entryKey] ?? {
              lastRunAt: nowIso,
              byValidator: {},
            };
            this.runMetaByEntry[t.entryKey] = {
              lastRunAt: nowIso,
              byValidator: { ...prev.byValidator, [v.name]: nowIso },
              dirty: false,
            };
          }
        }
        for (const scope of issueScopesForValidatorName(v.name)) {
          const prev = this.runMetaByScope[scope] ?? {
            lastRunAt: nowIso,
            byValidator: {},
          };
          this.runMetaByScope[scope] = {
            lastRunAt: nowIso,
            byValidator: { ...prev.byValidator, [v.name]: nowIso },
            dirty: false,
          };
        }
      } else if (isDatabaseValidator(v.name)) {
        const prev = this.runMetaByScope.database ?? {
          lastRunAt: nowIso,
          byValidator: {},
        };
        this.runMetaByScope.database = {
          lastRunAt: nowIso,
          byValidator: { ...prev.byValidator, [v.name]: nowIso },
          dirty: false,
        };
      }

      if (isEntryLocalValidator(v.name) && !entryKeySet) {
        for (const file of contentFiles) {
          const ek = entryKeyFromContentFile(file);
          const prev = this.runMetaByEntry[ek] ?? { lastRunAt: nowIso, byValidator: {} };
          this.runMetaByEntry[ek] = {
            lastRunAt: nowIso,
            byValidator: { ...prev.byValidator, [v.name]: nowIso },
            dirty: false,
          };
        }
      }
    }

    this.indexes = rebuildIndexes(this.issues, this.indexes.byUrl);
    this.gcOrphanOverlays({ emitTtl: true });
    this.lastFullRunAt = nowIso;
    if (options.markSiteWide) {
      this.lastSiteWideRunAt = nowIso;
    }
  }

  private clearValidatorSlice(
    validatorName: string,
    runClass: ReturnType<typeof getValidatorRunClass>,
    entryKeySet: Set<string> | null,
    skippedTypes: Set<string>,
  ): void {
    const toDelete: string[] = [];
    for (const [id, issue] of Object.entries(this.issues)) {
      if (issue.validator !== validatorName) continue;
      if (issueOnlyTargetsSkippedTypes(issue, skippedTypes)) continue;

      if (runClass === "cross-entry" || runClass === "media" || runClass === "database") {
        toDelete.push(id);
        continue;
      }

      if (!entryKeySet) {
        toDelete.push(id);
        continue;
      }
      const touches = issue.targets.some(
        (t) => t.type === "entry" && entryKeySet.has(t.entryKey),
      );
      const isFileOnlyTarget =
        issue.targets.length > 0 && issue.targets.every((t) => t.type === "file");
      // section-variants re-scans shared templates (single.*.yml) on every partial run;
      // file-only cached rows must be cleared even when entryKeySet is scoped to one URL.
      if (
        touches ||
        issue.targets.length === 0 ||
        (validatorName === "section-variants" && isFileOnlyTarget)
      ) {
        toDelete.push(id);
      }
    }
    // Completions for deleted ids are cleared in the rewrite loop (reopen event) or gcOrphanOverlays.
    for (const id of toDelete) delete this.issues[id];
  }

  getByUrl(url: string): PageCacheEntry | undefined {
    const entryKey = this.indexes.byUrl[url];
    if (!entryKey) {
      const legacyKey = `legacy${url.replace(/\//g, "__")}`;
      const legacyIssues = this.getOpenIssuesByEntryKey(legacyKey);
      if (legacyIssues.length === 0 && !this.runMetaByEntry[legacyKey]) return undefined;
      return pageEntryFromStored(legacyIssues, this.runMetaByEntry[legacyKey]);
    }
    const issues = this.getOpenIssuesByEntryKey(entryKey);
    const meta = this.runMetaByEntry[entryKey];
    if (issues.length === 0 && !meta) return undefined;
    return pageEntryFromStored(issues, {
      lastRunAt: meta?.lastRunAt,
      lastFullRunAt: meta?.lastRunAt,
    });
  }

  getByEntryKey(entryKey: string): PageCacheEntry | undefined {
    const issues = this.getOpenIssuesByEntryKey(entryKey);
    const meta = this.runMetaByEntry[entryKey];
    if (issues.length === 0 && !meta) return undefined;
    return pageEntryFromStored(issues, {
      lastRunAt: meta?.lastRunAt,
      lastFullRunAt: meta?.lastRunAt,
    });
  }

  setByUrl(url: string, entry: PageCacheEntry): void {
    const entryKey = this.indexes.byUrl[url];
    if (!entryKey || isLegacySyntheticEntryKey(entryKey)) {
      log.warn(
        { url, entryKey },
        "[ValidationCache] setByUrl skipped — no real type/slug/locale entry key for URL (refusing synthetic legacy keys)",
      );
      return;
    }

    const existingIds = [...(this.indexes.byEntry[entryKey] ?? [])];
    this.dropCompletions(existingIds);
    this.dropClaims(existingIds);
    this.dropAttempts(existingIds);
    for (const id of existingIds) delete this.issues[id];

    const nowIso = entry.lastRunAt || new Date().toISOString();
    const byValidator: Record<string, string> = {};

    const add = (raw: ValidationIssue, severity: "error" | "warning") => {
      if (!raw.validator) {
        log.warn(
          { url, code: raw.code },
          "[ValidationCache] setByUrl skipped issue without validator name",
        );
        return;
      }
      const validator = raw.validator;
      const stored = issueToStored(
        { ...raw, type: severity, validator },
        validator,
        nowIso,
        [],
        [{ type: "entry", entryKey, url, file: raw.file }],
      );
      this.issues[stored.id] = stored;
      byValidator[validator] = nowIso;
    };
    for (const e of entry.errors) add(e, "error");
    for (const w of entry.warnings) add(w, "warning");

    this.runMetaByEntry[entryKey] = {
      lastRunAt: nowIso,
      byValidator,
      dirty: false,
    };
    this.indexes = rebuildIndexes(this.issues, this.indexes.byUrl);
  }

  getAll(): Map<string, PageCacheEntry> {
    const map = new Map<string, PageCacheEntry>();
    for (const [url, entryKey] of Object.entries(this.indexes.byUrl)) {
      const entry = this.getByEntryKey(entryKey);
      if (entry) map.set(url, entry);
    }
    return map;
  }

  getAllByEntryKey(): Map<string, PageCacheEntry> {
    const map = new Map<string, PageCacheEntry>();
    const keys = new Set([
      ...Object.keys(this.indexes.byEntry),
      ...Object.keys(this.runMetaByEntry),
    ]);
    for (const ek of keys) {
      const entry = this.getByEntryKey(ek);
      if (entry) map.set(ek, entry);
    }
    return map;
  }

  getByDatabase(name: string): DatabaseCacheEntry | undefined {
    return this.dbMap.get(name);
  }

  setByDatabase(name: string, entry: DatabaseCacheEntry): void {
    this.dbMap.set(name, entry);
  }

  getAllDatabases(): Map<string, DatabaseCacheEntry> {
    return this.dbMap;
  }

  markFullRunAt(ts: string): void {
    this.lastFullRunAt = ts;
  }

  /** Stamp used by Global Health "last site-wide run" (Refresh / Hard refresh). */
  markSiteWideRunAt(ts: string): void {
    this.lastSiteWideRunAt = ts;
  }

  getLastFullRunAt(): string | null {
    return this.lastFullRunAt;
  }

  getLastSiteWideRunAt(): string | null {
    return this.lastSiteWideRunAt;
  }

  /** Remove all cached issues for a specific URL+code pair and flush to disk. */
  async dismissIssuesByUrlAndCode(url: string, code: string): Promise<number> {
    const toDelete = Object.values(this.issues).filter(
      (issue) => issue.code === code && issue.targets?.some((t) => t.type === "entry" && t.url === url),
    );
    this.dropCompletions(toDelete.map((i) => i.id));
    this.dropClaims(toDelete.map((i) => i.id));
    this.dropAttempts(toDelete.map((i) => i.id));
    for (const issue of toDelete) delete this.issues[issue.id];
    if (toDelete.length > 0) {
      this.indexes = rebuildIndexes(this.issues, this.indexes.byUrl);
      await this.flush();
      log.info(`[ValidationCache] Dismissed ${toDelete.length} issue(s) for url=${url} code=${code}`);
    }
    return toDelete.length;
  }

  async dismissIssuesByFileAndCode(file: string, code: string): Promise<number> {
    const toDelete = Object.values(this.issues).filter(
      (issue) => issue.code === code && issue.file === file,
    );
    this.dropCompletions(toDelete.map((i) => i.id));
    this.dropClaims(toDelete.map((i) => i.id));
    this.dropAttempts(toDelete.map((i) => i.id));
    for (const issue of toDelete) delete this.issues[issue.id];
    if (toDelete.length > 0) {
      this.indexes = rebuildIndexes(this.issues, this.indexes.byUrl);
      await this.flush();
      log.info(`[ValidationCache] Dismissed ${toDelete.length} issue(s) for file=${file} code=${code}`);
    }
    return toDelete.length;
  }

  /** Wipe all stored issues, indexes, run meta, and database health entries; flush to disk. */
  async clearAll(): Promise<void> {
    this.issues = {};
    this.indexes = emptyIndexes();
    this.runMetaByEntry = {};
    this.runMetaByScope = {};
    this.completions = {};
    this.claims = {};
    this.attempts = {};
    this.dbMap = new Map();
    this.lastFullRunAt = null;
    this.lastSiteWideRunAt = null;
    await this.flush();
    log.info("[ValidationCache] Cleared all issues and run metadata");
  }

  /**
   * Drop v4→v5 migration orphans (`validator: "legacy"` or synthetic `legacy__` entry keys).
   * Load/flush already finish the migration; this forces an immediate persist for staff UI.
   */
  async purgeLegacyIssues(): Promise<{ removed: number }> {
    const removed = this.dropMigrationOrphansInMemory();
    if (removed > 0) {
      await this.flush();
      log.info(`[ValidationCache] Purged ${removed} migration orphan issue(s)`);
    }
    return { removed };
  }

  /** Apply stripMigrationOrphans to in-memory state. Returns how many issues were removed. */
  private dropMigrationOrphansInMemory(): number {
    const { data, removed } = stripMigrationOrphans({
      meta: {
        version: CACHE_VERSION,
        lastFullRunAt: this.lastFullRunAt,
        lastSiteWideRunAt: this.lastSiteWideRunAt,
      },
      issues: this.issues,
      indexes: this.indexes,
      runMeta: { byEntry: this.runMetaByEntry, byScope: this.runMetaByScope },
      completions: this.completions,
      claims: this.claims,
      attempts: this.attempts,
      databases: Object.fromEntries(this.dbMap.entries()),
    });
    if (removed === 0) return 0;
    this.issues = data.issues;
    this.indexes = data.indexes;
    this.runMetaByEntry = data.runMeta?.byEntry ?? {};
    this.runMetaByScope = data.runMeta?.byScope ?? {};
    this.completions = data.completions ?? {};
    this.claims = data.claims ?? {};
    this.attempts = data.attempts ?? {};
    return removed;
  }

  flush(): Promise<void> {
    this.writeQueue = this.writeQueue.then(() => this.doFlush()).catch((err) => {
      log.error({ err }, "[ValidationCache] Flush error");
    });
    return this.writeQueue;
  }

  private buildCacheFile(): ValidationCacheFileV5 {
    const pages: Record<string, PageCacheEntry> = {};
    for (const [url] of Object.entries(this.indexes.byUrl)) {
      const entry = this.getByUrl(url);
      if (entry) pages[url] = entry;
    }

    return {
      meta: {
        version: CACHE_VERSION,
        lastFullRunAt: this.lastFullRunAt,
        lastSiteWideRunAt: this.lastSiteWideRunAt,
      },
      issues: this.issues,
      indexes: this.indexes,
      runMeta: {
        byEntry: this.runMetaByEntry,
        byScope: this.runMetaByScope,
      },
      completions: this.completions,
      claims: this.claims,
      attempts: this.attempts,
      pages,
      databases: Object.fromEntries(this.dbMap.entries()),
    };
  }

  private writeLocalFile(): void {
    const data = this.buildCacheFile();
    fs.writeFileSync(this.cacheFile, JSON.stringify(data, null, 2) + "\n", "utf-8");
  }

  private saveToBucket(): void {
    if (!IS_PRODUCTION || !gcs.available) return;
    const content = JSON.stringify(this.buildCacheFile(), null, 2) + "\n";
    gcs.debouncedUpload(this.gcsKey(), Buffer.from(content, "utf-8"), "application/json", 30_000);
  }

  private async doFlush(): Promise<void> {
    try {
      // Never republish migration orphans (stale replica / pre-deploy memory).
      const dropped = this.dropMigrationOrphansInMemory();
      if (dropped > 0) {
        log.info(
          `[ValidationCache] Flush dropped ${dropped} migration orphan(s) before persist`,
        );
      }
      this.writeLocalFile();
      log.info(
        `[ValidationCache] Flushed ${Object.keys(this.issues).length} issues, ${this.dbMap.size} database entries to disk`,
      );
    } catch (err) {
      log.error({ err }, "[ValidationCache] Failed to write cache file");
      return;
    }
    if (!this.skipGcsUpload) {
      this.saveToBucket();
    }
  }

  async shutdown(): Promise<void> {
    try {
      this.writeLocalFile();
    } catch (err) {
      log.error({ err }, "[ValidationCache] Failed to write cache file on shutdown");
      return;
    }
    if (!IS_PRODUCTION || !gcs.available) return;
    await gcs.flushPending();
    try {
      const content = JSON.stringify(this.buildCacheFile(), null, 2) + "\n";
      await gcs.upload(this.gcsKey(), Buffer.from(content, "utf-8"), "application/json");
    } catch (err) {
      log.error({ err }, "[ValidationCache] Error saving to bucket on shutdown");
    }
  }

  /** Force-upload validation cache to GCS immediately. Admin Cloud Sync. */
  async forceUploadToBucket(): Promise<{
    success: boolean;
    uploaded: boolean;
    gcsKey: string;
    reason?: string;
  }> {
    const gcsKey = this.gcsKey();
    if (!IS_PRODUCTION) {
      return {
        success: false,
        uploaded: false,
        gcsKey,
        reason: "GCS sync only runs in production (NODE_ENV=production).",
      };
    }
    if (!gcs.available) {
      gcs.initBootstrapFromEnv();
    }
    if (!gcs.available) {
      return {
        success: false,
        uploaded: false,
        gcsKey,
        reason: "GCS is unavailable — missing GCS_BUCKET_NAME or credentials.",
      };
    }
    if (!fs.existsSync(this.cacheFile) && Object.keys(this.issues).length === 0) {
      return {
        success: false,
        uploaded: false,
        gcsKey,
        reason: "No local validation-cache file found to upload.",
      };
    }
    this.writeLocalFile();
    const content = JSON.stringify(this.buildCacheFile(), null, 2) + "\n";
    await gcs.upload(gcsKey, Buffer.from(content, "utf-8"), "application/json");
    log.info("[ValidationCache] Re-uploaded cache to GCS via admin action");
    return { success: true, uploaded: true, gcsKey };
  }

  getLocalPath(): string {
    return this.cacheFile;
  }

  getGcsObjectKey(): string {
    return this.gcsKey();
  }
}

export type CacheIssueListRow = {
  id: string;
  url: string;
  entryKey?: string;
  severity: "error" | "warning";
  code: string;
  message: string;
  validator?: string;
  category?: string;
  lastFullRunAt?: string;
  suggestion?: string;
  file?: string;
  externalLink?: ExternalLinkIssueDetails;
  completed?: { by: string; at: string; actor?: ValidationIssueActor; report?: string };
  claimed?: { by: string; at: string; expiresAt: string; actor?: ValidationIssueActor; report?: string };
  attempts?: ValidationIssueAttempt[];
};

export type CacheIssueFacets = {
  validator: string[];
  category: string[];
  code: string[];
  severity: Array<"error" | "warning">;
};

export type ListCacheIssuesFilters = {
  entryKey?: string;
  url?: string;
  scope?: ValidationScope;
  redirect?: string;
  media?: string;
  database?: string;
  file?: string;
  /** Single validator (backward compat). */
  validator?: string;
  /** OR match on validator names. */
  validators?: string[];
  /** Single category (backward compat). */
  category?: string;
  /** OR match on issue.category. */
  categories?: string[];
  code?: string;
  severity?: "error" | "warning";
  search?: string;
  /** Fuzzy page URL/path filter (Global Health). */
  urlPath?: string;
  /** Open issues with prior release/TTL attempts only. */
  priorAttempts?: boolean;
  /** When true, include soft-completed issues (default: open only). */
  includeCompleted?: boolean;
};

export type CacheIssuesTotals = {
  open: number;
  filtered: number;
  errors: number;
  warnings: number;
  uniqueUrls: number;
  /** Open-issue totals before list filters (for KPI bar). */
  openErrors: number;
  openWarnings: number;
  openUniqueUrls: number;
  /** Open issues tagged validator legacy (migration orphans). */
  legacy: number;
};

export type CacheIssuesListResult = {
  issues: CacheIssueListRow[];
  facets: CacheIssueFacets;
  facetsAll: CacheIssueFacets;
  totals: CacheIssuesTotals;
};

function uniqueSorted(values: Iterable<string>): string[] {
  return [...new Set(values)].filter(Boolean).sort((a, b) => a.localeCompare(b));
}

export function buildCacheIssueFacets(rows: CacheIssueListRow[]): CacheIssueFacets {
  const severities = new Set<"error" | "warning">();
  for (const r of rows) {
    if (r.severity === "error" || r.severity === "warning") severities.add(r.severity);
  }
  return {
    validator: uniqueSorted(rows.map((r) => r.validator ?? "")),
    category: uniqueSorted(rows.map((r) => r.category ?? "")),
    code: uniqueSorted(rows.map((r) => r.code)),
    severity: (["error", "warning"] as const).filter((s) => severities.has(s)),
  };
}

function buildCacheIssueRowsFromIssues(
  cache: ValidationCacheService,
  issues: StoredValidationIssue[],
): CacheIssueListRow[] {
  const out: CacheIssueListRow[] = [];

  for (const issue of issues) {
    if (issue.severity === "info") continue;
    const completion = cache.getCompletion(issue.id);
    const completed = completion ? completionToApiRow(completion) : undefined;
    const claim = cache.getActiveClaim(issue.id);
    const claimed = claim ? claimToApiRow(claim) : undefined;
    const attemptList = cache.getAttempts(issue.id);
    const attempts = attemptList.length > 0 ? attemptList.map(attemptToApiRow) : undefined;
    const entryTargets = issue.targets.filter((t) => t.type === "entry") as Array<{
      type: "entry";
      entryKey: string;
      url?: string;
    }>;
    if (entryTargets.length === 0) {
      out.push({
        id: issue.id,
        url: "",
        severity: issue.severity,
        code: issue.code,
        message: issue.message,
        validator: issue.validator,
        category: issue.category,
        lastFullRunAt: issue.lastRunAt,
        suggestion: issue.suggestion,
        file: issue.file,
        ...(issue.staleSourceAgeMs != null ? { staleSourceAgeMs: issue.staleSourceAgeMs } : {}),
        ...(issue.staleSourceDatabase ? { staleSourceDatabase: issue.staleSourceDatabase } : {}),
        ...(issue.redirectSuggestion ? { redirectSuggestion: issue.redirectSuggestion } : {}),
        ...(issue.externalLink ? { externalLink: issue.externalLink } : {}),
        completed,
        claimed,
        attempts,
      });
      continue;
    }
    for (const t of entryTargets) {
      out.push({
        id: issue.id,
        url: t.url ?? "",
        entryKey: t.entryKey,
        severity: issue.severity,
        code: issue.code,
        message: issue.message,
        validator: issue.validator,
        category: issue.category,
        lastFullRunAt: issue.lastRunAt,
        suggestion: issue.suggestion,
        file: issue.file,
        ...(issue.staleSourceAgeMs != null ? { staleSourceAgeMs: issue.staleSourceAgeMs } : {}),
        ...(issue.staleSourceDatabase ? { staleSourceDatabase: issue.staleSourceDatabase } : {}),
        ...(issue.redirectSuggestion ? { redirectSuggestion: issue.redirectSuggestion } : {}),
        ...(issue.externalLink ? { externalLink: issue.externalLink } : {}),
        completed,
        claimed,
        attempts,
      });
    }
  }
  return out;
}

/** One or more list rows for a single issue id (multi-entry targets expand). */
export function getCacheIssueListRowsById(
  cache: ValidationCacheService,
  issueId: string,
): CacheIssueListRow[] {
  const id = issueId.trim();
  if (!id) return [];
  const issue = cache.getIssueById(id);
  if (!issue) return [];
  return buildCacheIssueRowsFromIssues(cache, [issue]);
}

function computeCacheIssuesTotals(rows: CacheIssueListRow[]): CacheIssuesTotals {
  const urls = new Set<string>();
  let errors = 0;
  let warnings = 0;
  let legacy = 0;
  for (const r of rows) {
    if (r.severity === "error") errors += 1;
    else if (r.severity === "warning") warnings += 1;
    if (r.validator === "legacy") legacy += 1;
    if (r.url) urls.add(r.url);
  }
  return {
    open: rows.length,
    filtered: rows.length,
    errors,
    warnings,
    uniqueUrls: urls.size,
    openErrors: errors,
    openWarnings: warnings,
    openUniqueUrls: urls.size,
    legacy,
  };
}

export function applyCacheIssueRowFilters(
  rows: CacheIssueListRow[],
  filters?: ListCacheIssuesFilters,
): CacheIssueListRow[] {
  if (!filters) return rows;
  let out = rows;

  if (filters.severity) {
    out = out.filter((r) => r.severity === filters.severity);
  }

  const validatorSet =
    filters.validators && filters.validators.length > 0
      ? new Set(filters.validators)
      : filters.validator
        ? new Set([filters.validator])
        : null;
  if (validatorSet) {
    out = out.filter((r) => validatorSet.has(r.validator || "unknown"));
  }

  const categorySet =
    filters.categories && filters.categories.length > 0
      ? new Set(filters.categories)
      : filters.category
        ? new Set([filters.category])
        : null;
  if (categorySet) {
    out = out.filter((r) => categorySet.has(r.category || "unknown"));
  }

  if (filters.code) {
    out = out.filter((r) => r.code === filters.code);
  }

  if (filters.search?.trim()) {
    const q = filters.search.trim().toLowerCase();
    out = out.filter((r) => {
      const hay = [r.message, r.code, r.url, r.validator, r.category]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }

  if (filters.urlPath?.trim()) {
    const want = filters.urlPath.trim();
    out = out.filter((r) => issuePathMatches(want, r.url || ""));
  }

  if (filters.priorAttempts) {
    out = out.filter((r) => !r.completed && r.attempts && r.attempts.length > 0);
  }

  return out;
}

export function listCacheIssuesFromStore(
  cache: ValidationCacheService,
  filters?: ListCacheIssuesFilters,
): CacheIssuesListResult {
  let issues = cache.getAllIssues();

  if (filters?.entryKey) {
    issues = cache.getIssuesByEntryKey(filters.entryKey);
  } else if (filters?.url) {
    const ek = cache.resolveEntryKeyFromUrl(filters.url);
    issues = ek ? cache.getIssuesByEntryKey(ek) : [];
  } else if (filters?.scope) {
    issues = cache.getIssuesByScope(filters.scope);
  } else if (filters?.redirect) {
    issues = cache
      .getAllIssues()
      .filter((i) =>
        i.targets.some((t) => t.type === "redirect" && t.from === filters.redirect),
      );
  } else if (filters?.media) {
    issues = cache
      .getAllIssues()
      .filter((i) =>
        i.targets.some((t) => t.type === "media" && t.imageId === filters.media),
      );
  } else if (filters?.database) {
    issues = cache
      .getAllIssues()
      .filter((i) =>
        i.targets.some((t) => t.type === "database" && t.dbSlug === filters.database),
      );
  } else if (filters?.file) {
    issues = cache.getAllIssues().filter((i) => i.file === filters.file);
  }
  // Ads issues live on Diagnostics → Ads (own verify model); only an explicit `scope: "ads"` lists them here.
  if (filters?.scope !== "ads") issues = issues.filter((i) => !i.scopes.includes("ads"));

  if (!filters?.includeCompleted) {
    issues = issues.filter((i) => !cache.isIssueCompleted(i.id));
  }

  const baseRows = buildCacheIssueRowsFromIssues(cache, issues);
  const facetsAll = buildCacheIssueFacets(baseRows);
  const openTotals = computeCacheIssuesTotals(baseRows);

  const filteredRows = applyCacheIssueRowFilters(baseRows, filters);
  const facets = buildCacheIssueFacets(filteredRows);
  const filteredTotals = computeCacheIssuesTotals(filteredRows);

  return {
    issues: filteredRows,
    facets,
    facetsAll,
    totals: {
      open: openTotals.open,
      filtered: filteredTotals.filtered,
      errors: filteredTotals.errors,
      warnings: filteredTotals.warnings,
      uniqueUrls: filteredTotals.uniqueUrls,
      openErrors: openTotals.openErrors,
      openWarnings: openTotals.openWarnings,
      openUniqueUrls: openTotals.openUniqueUrls,
      legacy: openTotals.legacy,
    },
  };
}

let _defaultInstance: ValidationCacheService | null = null;

export function getValidationCacheService(): ValidationCacheService {
  if (!_defaultInstance) {
    const contentRoot = getDefaultContentRoot();
    _defaultInstance = new ValidationCacheService(contentRoot);
  }
  return _defaultInstance;
}

export async function loadValidationCachesFromBucket(): Promise<void> {
  await Promise.all(
    [...getSiteContextMap().values()].map((ctx) => ctx.validationCache.loadFromBucket()),
  );
}

export async function shutdownValidationCaches(): Promise<void> {
  await Promise.all(
    [...getSiteContextMap().values()].map((ctx) => ctx.validationCache.shutdown()),
  );
}
