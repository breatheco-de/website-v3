
import fs from "fs";
import { getProjectRoot } from "@shared/paths";
import { getDefaultContentRoot, getDefaultContentFolder } from "./site-config";
import path from "path";
import yaml from "js-yaml";
import type { ZodSchema } from "zod";
import { escapeTemplateVars, unescapeObjectVars } from "../shared/templateVars";
import { dumpContentYaml } from "./content-yaml";
import { deepMerge } from "./utils/deepMerge";
import { regenerateSectionIds } from "./utils/regenerateSectionIds";
import { normalizeUrlPattern, getAllConfigs, getFieldMapping, resolveUrlPatternWithMapping, getFullFieldMapping, getFieldMappingDefaults, extractUrlPatternParams, getContentTypeConfig, getHreflangsSource, resolveHreflangsFromRecord } from "./content-types";
import { databaseManager, type DatabaseManager } from "./database";
import { typeUsesSharedTemplate } from "../shared/sharedLayoutPaths";
import { findEntryItem, findEntryPresence, itemLocales, loadItemsForType } from "./entry-layer";
import { applyPerEntryLayer } from "./section-merge";
import { applySectionLayoutDefaults } from "./section-layout-defaults";
import { invalidateStaticListingCache } from "./static-listing-cache";
import { loadYamlWithTemplateVars } from "./yaml-parse-cache";
import { isEntryDetached } from "./shared-layout-entry";
import { isEmptyDetachedLocaleEntry } from "./empty-locale";
import { isReservedContentSlug } from "../shared/safe-href";
import { slugKey } from "../shared/slug";
import {
  findBestSingleMirrorSource,
  buildMirroredLocaleSingle,
  listAllSinglePaths,
} from "./shared-layout-sync";
import {
  COMMON_TEMPLATE_BASENAME,
  LEGACY_COMMON_SINGLE_BASENAME,
  isSharedTemplateBasename,
  legacyLiveSingleBasename,
  liveTemplateBasename,
  resolveCommonTemplatePath,
  resolveTemplateLocalePath,
} from "./shared-layout-paths";
import { child } from "./logger";
import {
  wipeDocumentSectionsOnDuplicate,
  type ClearedField,
} from "../shared/wipeOnDuplicate";
import { loadAllFieldEditors } from "./component-registry";
const log = child({ module: "content-index" });

/** Extract `{{ name }}` / `{{ ns.field | fallback }}` token names (supports dotted namespaces). */
export function extractTemplateVariableNames(rawContent: string): string[] {
  const regex = /\{\{\s*([a-zA-Z_][a-zA-Z0-9_.]*)\s*(?:\|[^}]*)?\}\}/g;
  const names: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = regex.exec(rawContent)) !== null) {
    names.push(match[1]);
  }
  return names;
}/** Backward-compat: resolves from CONTENT_FOLDER env var or falls back to the canonical content folder name. */
export const MARKETING_CONTENT_PATH = getDefaultContentRoot();

function stripNullValues<T>(obj: T): T {
  if (obj === null) {
    return undefined as unknown as T;
  }
  if (Array.isArray(obj)) {
    return obj
      .map(item => stripNullValues(item))
      .filter(item => item !== undefined) as unknown as T;
  }
  if (typeof obj === "object" && obj !== null) {
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(obj)) {
      if (value !== null) {
        result[key] = stripNullValues(value);
      }
    }
    return result as T;
  }
  return obj;
}

export type ContentType = string;

export interface LoadContentOptions<T> {
  contentType: ContentType;
  slug: string;
  schema?: ZodSchema<T>;
  localeOrVariant: string;
  requireCommon?: boolean;
}

export type LoadContentResult<T> =
  | { success: true; data: T }
  | { success: false; error: string };

export interface ContentTypeConfig {
  directory: string;
  url_pattern: Record<string, string>;
  database?: {
    slug: string;
    field_mapping?: Record<string, string | { source: string; default: string }>;
    indexes?: string[];
  };
}

/** `slug:` values declared in the entry's files. Missing on snapshots built before this field existed. */
export interface EntryDeclaredSlugs {
  common?: string;
  locales?: Record<string, string>;
}

export interface ContentEntry {
  /** Page ID: the entry folder name, verbatim. */
  slug: string;
  contentType: string;
  directory: string;
  files: string[];
  locales: string[];
  title?: string;
  slugs?: EntryDeclaredSlugs;
}

/** One way to name a page: its ID, its `_common.yml` slug, or a language's slug. */
export interface SlugAlias {
  entryId: string;
  kind: "id" | "common_slug" | "locale_slug";
  value: string;
  locale?: string;
}

const LIVE_LOCALE_STEM = /^[a-z]{2}(-[a-z]{2})?$/;
const DECLARED_SLUG_RE = /^slug:\s+["']?([^\s"'\n#]+)["']?/m;

export interface FindOptions {
  contentType?: string;
}

export interface RedirectEntry {
  from: string;
  to: string | Record<string, string>;
  type: string;
  source: string;
  status: number;
  priority?: "before" | "fallback";
}

function redirectEntrySignature(entry: RedirectEntry): string {
  const to = typeof entry.to === "string" ? entry.to : JSON.stringify(entry.to);
  return `${entry.from}\0${to}\0${entry.type}\0${entry.status}\0${entry.priority ?? "before"}\0${entry.source}`;
}

function redirectEntriesEqual(a: RedirectEntry[], b: RedirectEntry[]): boolean {
  if (a.length !== b.length) return false;
  const sa = a.map(redirectEntrySignature).sort();
  const sb = b.map(redirectEntrySignature).sort();
  return sa.every((v, i) => v === sb[i]);
}

export interface SeoEntry {
  slug: string;
  contentType: string;
  intent?: string;
  pillar?: string;
  focusFeatures?: string[];
  file: string;
}

type ByUrlEntry = {
  contentType: string;
  slug: string;
  entry: ContentEntry;
  params: Record<string, string>;
  patternLocale: string;
  /** Missing means database, so older snapshots keep the previous resolve behavior. */
  source?: "yaml" | "database";
};

export interface CommonFieldInfo {
  common: string[];
  partial: { key: string; count: number; total: number }[];
}

export class ContentIndex {
  private entries: ContentEntry[] = [];
  private bySlug: Map<string, ContentEntry[]> = new Map();
  private byPath: Map<string, ContentEntry> = new Map();
  private imageUsage: Map<string, Set<string>> = new Map();
  private variableUsage: Map<string, Set<string>> = new Map();
  private redirectEntries: RedirectEntry[] = [];
  private localeSlugMap: Map<string, string> = new Map();
  private contentTypeConfigs: Record<string, ContentTypeConfig> = {};
  private commonFieldsCache: Map<string, CommonFieldInfo> = new Map();
  private menuUsage: Map<string, { contentType: string; slug: string; source: string; position: "top" | "bottom" }[]> = new Map();
  private seoIndex: Map<string, SeoEntry> = new Map();
  private clusterIndex: Map<string, string[]> = new Map();
  private byUrl: Map<string, ByUrlEntry> = new Map();
  /** `${contentType}:${slug}` → locale → public path. Built with `byUrl` at scan time. */
  private alternateByKey: Map<string, Record<string, string>> = new Map();
  private dbIndexedTypes: Set<string> = new Set();
  /** type → slugKey → aliases. Derived from `entries`; rebuilt lazily after any entry change. */
  private slugKeyIndex: Map<string, Map<string, SlugAlias[]>> | null = null;
  /** True between queueing a background index refresh and applying its snapshot. */
  private refreshPending = false;
  private initialized = false;
  private slowPhaseReady = false;
  /** Debounce timer for coalescing background slow scans. */
  private slowScanTimer: ReturnType<typeof setTimeout> | null = null;
  private slowScanRunning = false;
  private slowScanQueued = false;
  /**
   * When set, image/variable/menu/SEO extractors write into these maps instead of
   * the live ones so scanSlow can swap atomically (same idea as redirectEntries).
   */
  private slowScratch: {
    imageUsage: Map<string, Set<string>>;
    variableUsage: Map<string, Set<string>>;
    menuUsage: Map<string, { contentType: string; slug: string; source: string; position: "top" | "bottom" }[]>;
    seoIndex: Map<string, SeoEntry>;
  } | null = null;
  private static readonly SLOW_SCAN_DEBOUNCE_MS = 250;

  /** Absolute path to the content root folder (e.g. /home/user/project/content). */
  readonly contentRoot: string;
  /** Relative path from project root (e.g. "content" or "site_example-com"). */
  readonly contentRootName: string;
  private readonly database: DatabaseManager;

  constructor(contentFolder?: string, database?: DatabaseManager) {
    const folder = contentFolder || getDefaultContentFolder();
    const projectRoot = getProjectRoot();
    this.contentRoot = path.isAbsolute(folder) ? folder : path.join(projectRoot, folder);
    this.contentRootName = path.relative(projectRoot, this.contentRoot);
    this.database = database ?? databaseManager;
  }

  /** Site DatabaseManager bound to this index (for ActiveSiteCtx / diagnostics worker). */
  getDatabase(): DatabaseManager {
    return this.database;
  }

  /** @deprecated Use `new ContentIndex(contentFolder?)` directly. */
  static getInstance(): ContentIndex {
    return new ContentIndex();
  }

  private loadContentTypes(): Record<string, ContentTypeConfig> {
    const configPath = path.join(this.contentRoot, "content-types.yml");
    if (!fs.existsSync(configPath)) {
      log.warn("[ContentIndex] content-types.yml not found, using empty config");
      return {};
    }
    try {
      const raw = fs.readFileSync(configPath, "utf-8");
      const parsed = this.safeYamlLoad(raw) as Record<string, any> | null;
      if (!parsed) return {};
      for (const config of Object.values(parsed)) {
        if (config?.url_pattern) {
          config.url_pattern = normalizeUrlPattern(config.url_pattern);
        }
      }
      return parsed as Record<string, ContentTypeConfig>;
    } catch (err) {
      log.error({ err: err }, "[ContentIndex] Failed to read content-types.yml:");
      return {};
    }
  }

  /**
   * Re-read `content-types.yml`. The web process only scans at boot; worker
   * snapshots and single-folder upserts reuse these configs to build URLs.
   */
  reloadContentTypeConfigs(): void {
    this.contentTypeConfigs = this.loadContentTypes();
  }

  buildUrl(contentType: string, locale: string, slug: string, params?: Record<string, string>): string {
    if (slug == null || isReservedContentSlug(String(slug))) {
      return "";
    }

    const normalized = this.normalizeType(contentType);
    const config = this.contentTypeConfigs[normalized];
    if (!config?.url_pattern) {
      return `/${locale}/${slug}`;
    }

    let url = config.url_pattern[locale] || config.url_pattern["default"] || `/${locale}/${slug}`;
    if (params) {
      for (const [key, value] of Object.entries(params)) {
        const safe =
          value == null || isReservedContentSlug(String(value)) ? "" : String(value);
        url = url.replace(`:${key}`, safe);
      }
    }
    const unresolved: string[] = [];
    url = url.replace(/:([a-zA-Z_]+)/g, (_m, paramName) => {
      if (paramName === "slug") return slug;
      unresolved.push(paramName);
      return "";
    });
    if (unresolved.length > 0) {
      log.warn(
        `[ContentIndex] buildUrl(${normalized}, ${locale}, ${slug}): unresolved URL pattern variable(s) ${unresolved.map((p) => `:${p}`).join(", ")} — pass them via params`,
      );
      url = url.replace(/\/\/+/g, "/");
    }
    return url;
  }

  getContentTypes(): string[] {
    this.ensureInitialized();
    return Object.keys(this.contentTypeConfigs);
  }

  getContentTypeConfig(contentType: string): ContentTypeConfig | undefined {
    this.ensureInitialized();
    const normalized = this.normalizeType(contentType);
    return this.contentTypeConfigs[normalized];
  }

  normalizeType(typeOrFolder: string): string {
    const config = this.contentTypeConfigs[typeOrFolder];
    if (config) return typeOrFolder;
    for (const [type, cfg] of Object.entries(this.contentTypeConfigs)) {
      if (cfg.directory === typeOrFolder) return type;
    }
    return typeOrFolder;
  }

  getFolderName(type: string): string {
    const config = this.contentTypeConfigs[type];
    if (config?.directory) return config.directory;
    for (const [, cfg] of Object.entries(this.contentTypeConfigs)) {
      if (cfg.directory === type) return type;
    }
    return type;
  }

  /**
   * Phase 1 — fast scan: builds the URL/slug index needed to serve page requests.
   * Avoids full YAML parsing; uses lightweight regex for slug/title extraction.
   * Completes before the server begins listening so the first request is never delayed.
   */
  scanFast(): void {
    const baseDir = this.contentRoot;
    this.contentTypeConfigs = this.loadContentTypes();
    const contentTypes = Object.keys(this.contentTypeConfigs);

    this.entries = [];
    this.bySlug = new Map();
    this.byPath = new Map();
    // Keep previous slow-phase maps (image/variable/menu/SEO/redirects) +
    // slowPhaseReady until scanSlow swaps in a fresh set — avoids empty
    // admin/API windows during async reindexing after content edits.
    this.localeSlugMap = new Map();
    this.slugKeyIndex = null;
    this.commonFieldsCache = new Map();
    this.byUrl = new Map();
    this.alternateByKey = new Map();
    this.dbIndexedTypes = new Set();

    for (const contentType of contentTypes) {
      const diskFolder = this.contentTypeConfigs[contentType]?.directory || contentType;
      const typeDir = path.join(baseDir, diskFolder);
      if (!fs.existsSync(typeDir)) continue;

      const folders = fs.readdirSync(typeDir, { withFileTypes: true })
        .filter(d => d.isDirectory())
        .map(d => d.name);

      for (const folderName of folders) {
        const folderPath = path.join(typeDir, folderName);
        const relFolder = `${this.contentRootName}/${diskFolder}/${folderName}`;
        const files = fs.readdirSync(folderPath)
          .filter(f => f.endsWith(".yml") || f.endsWith(".yaml"));

        if (files.length === 0) continue;

        const slug = this.extractSlug(folderPath, folderName, files);
        const locales = this.extractLocales(files, contentType);

        // Skip directories that have no locale files — they cannot be rendered as pages.
        // e.g. a folder that only has _ecommerce.yml is not a valid content entry.
        // The ecommerce scanner reads files directly from disk so it is unaffected.
        if (locales.length === 0) continue;

        // Lightweight title extraction via regex — avoids full YAML parse at startup
        let title: string | undefined;
        for (const candidate of ["_common.yml", "_common.yaml", "en.yml", "en.yaml"]) {
          if (files.includes(candidate)) {
            try {
              const raw = fs.readFileSync(path.join(folderPath, candidate), "utf-8");
              const m = raw.match(/^(?:title|name):\s+["']?([^"'\n#]+)["']?/m);
              if (m) title = m[1].trim();
            } catch {}
            break;
          }
        }

        const declared = this.readDeclaredSlugs(folderPath, files);
        this.rememberDeclaredSlugs(contentType, slug, declared);

        const entry: ContentEntry = {
          slug,
          contentType,
          directory: relFolder,
          files,
          locales,
          title,
          slugs: declared,
        };

        this.entries.push(entry);
        const existing = this.bySlug.get(slug) || [];
        existing.push(entry);
        this.bySlug.set(slug, existing);
        this.byPath.set(relFolder, entry);
      }
    }

    this.autoCreateSingleTemplates(baseDir);

    // URL index for database pages (last good copy of each type's source items)
    for (const contentType of Object.keys(this.contentTypeConfigs)) {
      const config = this.contentTypeConfigs[contentType];
      if (!config?.url_pattern) continue;
      const typeItems = loadItemsForType(this, contentType);
      if (!typeItems || typeItems.items.length === 0) continue;
      try {
        const fieldMapping = getFullFieldMapping(contentType, this.contentRoot);
        const defaults = getFieldMappingDefaults(contentType, this.contentRoot);
        const templateEntry: ContentEntry = {
          slug: contentType,
          contentType,
          directory: `${this.contentRootName}/${config.directory || contentType}`,
          files: [],
          locales: [],
        };
        for (const item of typeItems.items) {
          const itemSlug = String(item.slug || "");
          if (!itemSlug) continue;
          for (const locale of itemLocales(item, contentType, this.contentRoot)) {
            const localeKey = config.url_pattern[locale] ? locale : "default";
            const pattern = config.url_pattern[localeKey];
            if (!pattern) continue;
            const url = resolveUrlPatternWithMapping(pattern, item, locale, fieldMapping, defaults);
            if (!url) continue;
            const params = this.extractUrlParams(pattern, url) || {};
            this.rememberPublicUrl(
              url,
              { contentType, slug: itemSlug, entry: templateEntry, params, patternLocale: localeKey, source: "database" },
              locale,
            );
          }
        }
        this.dbIndexedTypes.add(contentType);
      } catch {}
    }

    this.initialized = true;
    for (const entry of this.entries) {
      this.indexYamlEntryUrls(entry);
    }
    this.attachHreflangAlternates();
    log.info(`[ContentIndex] Fast scan: ${this.entries.length} YAML entries, ${this.byUrl.size} public URLs in lookup (image/variable/redirect/SEO deferred to background)`);
  }

  /**
   * Phase 2 — slow scan: indexes image refs, variable refs, redirects, SEO, and menus.
   * Builds into temporary structures and atomically swaps when complete so
   * live traffic keeps the previous snapshot until the new one is ready.
   */
  scanSlow(): void {
    const baseDir = this.contentRoot;
    const nextRedirects: RedirectEntry[] = [];
    this.slowScratch = {
      imageUsage: new Map(),
      variableUsage: new Map(),
      menuUsage: new Map(),
      seoIndex: new Map(),
    };

    try {
    for (const entry of this.entries) {
      const folderPath = path.join(process.cwd(), entry.directory);
      const folderName = path.basename(entry.directory);
      for (const file of entry.files) {
        const filePath = path.join(folderPath, file);
        const relFilePath = `${entry.directory}/${file}`;
        try {
          const raw = fs.readFileSync(filePath, "utf-8");
          this.extractVariableReferences(raw, relFilePath);
          const parsed = this.safeYamlLoad(raw);
          this.extractImageReferences(parsed, relFilePath);
          this.extractMenuReferences(parsed, entry.contentType, folderName, file);
          const locale = file.replace(/\.(yml|yaml)$/, "");
          if (locale !== "_common" && !locale.startsWith("_")) {
            this.extractSeoData(parsed, entry.slug, entry.contentType, relFilePath);
          }
          if (parsed) {
            const baseName = file.replace(/\.(yml|yaml)$/i, "");
            const isLiveLocale = /^[a-z]{2}(-[a-z]{2})?$/i.test(baseName);
            const variantLocaleMatch = !isLiveLocale
              ? baseName.match(/(?:^|\.)([a-z]{2}(?:-[a-z]{2})?)$/i)
              : null;
            const isVariantLayer =
              !isLiveLocale &&
              (Boolean(variantLocaleMatch) ||
                /^(?:template|single)\.[a-z0-9-]+\./i.test(baseName) ||
                /^[a-z0-9-]+\.[a-z]{2}/i.test(baseName));
            if (isVariantLayer) {
              // Draft / variant redirects take effect only when the variant is published.
            } else if (isLiveLocale || baseName === "_common") {
              const localeSlugForRedirect =
                parsed.slug && typeof parsed.slug === "string" ? parsed.slug : entry.slug;
              this.extractRedirects(
                parsed,
                entry.slug,
                baseName,
                entry.contentType,
                relFilePath,
                localeSlugForRedirect,
                nextRedirects,
              );
            }
          }
          // Refine localeSlugMap with accurate YAML-parsed values
          if (parsed?.slug && typeof parsed.slug === "string") {
            const localeSlug = parsed.slug;
            if (localeSlug !== entry.slug) {
              this.localeSlugMap.set(`${localeSlug}:${entry.contentType}`, entry.slug);
            }
          }
        } catch {}
      }
    }

    this.scanSchemaOrgVariableReferences(baseDir);
    this.scanCustomRedirects(baseDir, nextRedirects);
    this.warnMissingSlugMappings();

    const changed = !redirectEntriesEqual(this.redirectEntries, nextRedirects);
    this.redirectEntries = nextRedirects;
    if (this.slowScratch) {
      this.imageUsage = this.slowScratch.imageUsage;
      this.variableUsage = this.slowScratch.variableUsage;
      this.menuUsage = this.slowScratch.menuUsage;
      this.seoIndex = this.slowScratch.seoIndex;
      this.slowScratch = null;
    }
    this.slowPhaseReady = true;

    if (changed) {
      this.clearLiveRedirectCache();
    }

    log.info(`[ContentIndex] Slow scan complete: ${this.imageUsage.size} image refs, ${this.variableUsage.size} variable refs, ${this.menuUsage.size} menu refs, ${this.redirectEntries.length} redirects, ${this.seoIndex.size} SEO entries${changed ? " (redirect cache cleared)" : " (redirects unchanged)"}`);
    } catch (err) {
      this.slowScratch = null;
      throw err;
    }
  }

  /**
   * Schedule a debounced background slow scan. Repeated calls coalesce into one
   * run; if another request arrives while a scan is running, one follow-up runs.
   */
  startSlowScanAsync(debounceMs: number = ContentIndex.SLOW_SCAN_DEBOUNCE_MS): void {
    this.slowScanQueued = true;
    if (this.slowScanTimer) clearTimeout(this.slowScanTimer);
    this.slowScanTimer = setTimeout(() => {
      this.slowScanTimer = null;
      this.runSlowScanSerialized();
    }, debounceMs);
  }

  private cancelPendingSlowScan(): void {
    if (this.slowScanTimer) {
      clearTimeout(this.slowScanTimer);
      this.slowScanTimer = null;
    }
    this.slowScanQueued = false;
  }

  private runSlowScanSerialized(): void {
    if (this.slowScanRunning) {
      this.slowScanQueued = true;
      return;
    }
    this.slowScanQueued = false;
    this.slowScanRunning = true;
    setImmediate(() => {
      try {
        this.scanSlow();
      } catch (err) {
        log.error({ err: err }, "[ContentIndex] Error during background slow scan:");
      } finally {
        this.slowScanRunning = false;
        if (this.slowScanQueued) {
          this.runSlowScanSerialized();
        }
      }
    });
  }

  /** Invalidate middleware redirect maps after a successful redirect-set swap. */
  private clearLiveRedirectCache(): void {
    // Dynamic import avoids a circular dependency with redirects.ts (ESM; no require).
    void import("./redirects")
      .then(({ clearRedirectCache }) => {
        clearRedirectCache();
      })
      .catch((err) => {
        log.warn({ err }, "[ContentIndex] Failed to clear live redirect cache:");
      });
  }

  /** Returns true once the slow phase (image/variable/redirect/SEO indexing) has completed. */
  isSlowPhaseReady(): boolean {
    return this.slowPhaseReady;
  }

  /**
   * Full synchronous scan (fast + slow phases in sequence).
   * Used for explicit re-scans triggered by content edits.
   */
  scan(): void {
    this.cancelPendingSlowScan();
    this.scanFast();
    this.slowScanRunning = true;
    try {
      this.scanSlow();
    } finally {
      this.slowScanRunning = false;
      if (this.slowScanQueued) {
        this.startSlowScanAsync(0);
      }
    }
    // Re-emit a unified log for callers that expect the original combined message
    log.info(`[ContentIndex] Scanned ${this.entries.length} content entries, ${this.imageUsage.size} image references tracked, ${this.variableUsage.size} variable references tracked, ${this.menuUsage.size} menu references tracked, ${this.redirectEntries.length} redirects, ${this.seoIndex.size} seo entries tracked`);
  }

  safeYamlLoad(raw: string): Record<string, unknown> | null {
    const parsed = loadYamlWithTemplateVars(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return parsed as Record<string, unknown>;
  }

  private addImageRef(ref: string, filePath: string): void {
    if (!ref || typeof ref !== "string") return;
    const map = this.slowScratch?.imageUsage ?? this.imageUsage;
    const existing = map.get(ref);
    if (existing) {
      existing.add(filePath);
    } else {
      map.set(ref, new Set([filePath]));
    }
  }

  private addVariableRef(varName: string, filePath: string): void {
    if (!varName || typeof varName !== "string") return;
    const map = this.slowScratch?.variableUsage ?? this.variableUsage;
    const existing = map.get(varName);
    if (existing) {
      existing.add(filePath);
    } else {
      map.set(varName, new Set([filePath]));
    }
  }

  private extractVariableReferences(rawContent: string, filePath: string): void {
    for (const name of extractTemplateVariableNames(rawContent)) {
      this.addVariableRef(name, filePath);
    }
  }

  /** Index `{{ }}` tokens in site-root schema-org.yml (Organization / Website). */
  private scanSchemaOrgVariableReferences(baseDir: string): void {
    const schemaPath = path.join(baseDir, "schema-org.yml");
    if (!fs.existsSync(schemaPath)) return;
    try {
      const raw = fs.readFileSync(schemaPath, "utf-8");
      this.extractVariableReferences(raw, `${this.contentRootName}/schema-org.yml`);
    } catch (err) {
      log.warn({ err }, "[ContentIndex] Failed to scan schema-org.yml variable refs");
    }
  }

  private addMenuRef(menuId: string, contentType: string, slug: string, source: string, position: "top" | "bottom"): void {
    if (!menuId || typeof menuId !== "string") return;
    const map = this.slowScratch?.menuUsage ?? this.menuUsage;
    const existing = map.get(menuId) || [];
    existing.push({ contentType, slug, source, position });
    map.set(menuId, existing);
  }

  private extractMenuReferences(parsed: Record<string, unknown> | null, contentType: string, slug: string, fileName: string): void {
    if (!parsed) return;
    const layout = parsed.layout as { menu?: { top?: string | null; bottom?: string | null } } | undefined;
    if (!layout?.menu) return;
    if (layout.menu.top && typeof layout.menu.top === "string") {
      this.addMenuRef(layout.menu.top, contentType, slug, fileName, "top");
    }
    if (layout.menu.bottom && typeof layout.menu.bottom === "string") {
      this.addMenuRef(layout.menu.bottom, contentType, slug, fileName, "bottom");
    }
  }

  getMenuUsageByMenuId(menuId: string): { contentType: string; slug: string; source: string; position: "top" | "bottom" }[] {
    this.ensureInitialized();
    return this.menuUsage.get(menuId) || [];
  }

  getAllMenuUsage(): Map<string, { contentType: string; slug: string; source: string; position: "top" | "bottom" }[]> {
    this.ensureInitialized();
    return this.menuUsage;
  }

  private extractSeoData(parsed: Record<string, unknown> | null, slug: string, contentType: string, filePath: string): void {
    if (!parsed) return;
    const seo = parsed.seo as Record<string, unknown> | undefined;
    if (!seo || typeof seo !== "object") return;

    const intent = typeof seo.intent === "string" ? seo.intent : undefined;
    const pillarPath =
      (typeof seo.pillar_path === "string" && seo.pillar_path) ||
      (typeof seo.pillar === "string" && seo.pillar) ||
      undefined;
    const focusFeatures = Array.isArray(seo.focus_features)
      ? (seo.focus_features as unknown[]).filter((f): f is string => typeof f === "string")
      : undefined;

    const key = `${slug}:${contentType}`;
    const seoMap = this.slowScratch?.seoIndex ?? this.seoIndex;
    const existing = seoMap.get(key);
    const entry: SeoEntry = {
      slug,
      contentType,
      intent: intent ?? existing?.intent,
      pillar: pillarPath ?? existing?.pillar,
      focusFeatures: focusFeatures ?? existing?.focusFeatures,
      file: filePath,
    };
    seoMap.set(key, entry);
  }

  getSeoEntry(slug: string, contentType: string): SeoEntry | undefined {
    this.ensureInitialized();
    return this.seoIndex.get(`${slug}:${contentType}`);
  }

  getCluster(pillarUrl: string): string[] {
    try {
      const { getClusterFromIndex } = require("./seo-index") as typeof import("./seo-index");
      const cluster = getClusterFromIndex(pillarUrl);
      if (cluster) return cluster.members;
    } catch {
      /* YAML clusterIndex is not the live API */
    }
    this.ensureInitialized();
    return this.clusterIndex.get(pillarUrl) || [];
  }

  getAllSeoEntries(): SeoEntry[] {
    this.ensureInitialized();
    return Array.from(this.seoIndex.values());
  }

  private extractImageReferences(obj: unknown, filePath: string): void {
    if (!obj || typeof obj !== "object") return;

    if (Array.isArray(obj)) {
      for (const item of obj) {
        this.extractImageReferences(item, filePath);
      }
      return;
    }

    const record = obj as Record<string, unknown>;
    for (const [key, value] of Object.entries(record)) {
      if (typeof value === "string" && value.trim()) {
        if (key === "image_id") {
          this.addImageRef(value, filePath);
        } else if (
          (key === "image" || key === "src" || key === "background_image" || key === "logo" || key === "icon_image") &&
          (value.startsWith("/attached_assets/") || (() => { try { const { getSiteConfigs } = require('./site-config') as typeof import('./site-config'); return getSiteConfigs().some((s: import('./site-config').SiteConfig) => value.startsWith(`/${s.contentFolder}/images/`)); } catch { return value.startsWith(`/${this.contentRootName}/images/`); } })() || value.startsWith("http://") || value.startsWith("https://"))
        ) {
          this.addImageRef(value, filePath);
        }
      } else if (typeof value === "object" && value !== null) {
        this.extractImageReferences(value, filePath);
      }
    }
  }

  /**
   * Resolves extra url_pattern variables (e.g. :category) from the merged
   * entry data so URLs match what the sitemap/router emit.
   */
  private resolveUrlPatternParamsForEntry(
    contentType: string,
    slug: string,
    locale: string,
  ): Record<string, string> | undefined {
    const config = this.contentTypeConfigs[this.normalizeType(contentType)];
    const pattern = config?.url_pattern?.[locale] || config?.url_pattern?.["default"];
    if (!pattern || !/:(?!slug\b|locale\b)[a-zA-Z_]+/.test(pattern)) return undefined;
    const fieldMapping = getFullFieldMapping(contentType, this.contentRoot);
    const defaults = getFieldMappingDefaults(contentType, this.contentRoot);
    const item = findEntryItem(this, this.normalizeType(contentType), slug, locale);
    if (item) {
      const fromItem = extractUrlPatternParams(pattern, item, fieldMapping, defaults);
      if (fromItem.missing.length === 0) return fromItem.params;
    }
    try {
      const { data } = this.loadMergedContent(contentType, slug, locale);
      if (data) {
        const extracted = extractUrlPatternParams(pattern, data, fieldMapping, defaults);
        if (extracted.missing.length === 0) return extracted.params;
        // Locale YAML may fail or omit URL params that live on _common.yml
        // (e.g. blog category). Fill gaps from common without dropping known params.
        const fromCommon = this.readUrlPatternParamsFromCommon(
          contentType,
          slug,
          pattern,
          fieldMapping,
          defaults,
        );
        if (fromCommon) {
          return { ...fromCommon, ...extracted.params };
        }
        if (Object.keys(extracted.params).length > 0) return extracted.params;
      } else {
        // Merged load failed (often unparseable locale YAML) — still try _common.yml.
        return this.readUrlPatternParamsFromCommon(
          contentType,
          slug,
          pattern,
          fieldMapping,
          defaults,
        );
      }
    } catch {}
    return undefined;
  }

  /** URL-pattern extras (e.g. category) often live only on entry `_common.yml`. */
  private readUrlPatternParamsFromCommon(
    contentType: string,
    slug: string,
    pattern: string,
    fieldMapping: ReturnType<typeof getFullFieldMapping>,
    defaults: ReturnType<typeof getFieldMappingDefaults>,
  ): Record<string, string> | undefined {
    try {
      const contentFolder = this.getContentFolderPath(contentType, slug);
      const commonPath = path.join(contentFolder, "_common.yml");
      if (!fs.existsSync(commonPath)) return undefined;
      const commonData = this.safeYamlLoad(fs.readFileSync(commonPath, "utf-8"));
      if (!commonData) return undefined;
      const extracted = extractUrlPatternParams(pattern, commonData, fieldMapping, defaults);
      return Object.keys(extracted.params).length > 0 ? extracted.params : undefined;
    } catch {
      return undefined;
    }
  }

  private buildLocaleUrlsInternal(slug: string, contentType: string): Record<string, string> {
    return this.getAlternateUrls(slug, contentType);
  }

  private getCanonicalUrl(contentType: string, slug: string, locale: string): string {
    return this.buildUrl(
      contentType,
      locale,
      slug,
      this.resolveUrlPatternParamsForEntry(contentType, slug, locale),
    );
  }

  /**
   * Locale → URL path for a content entry (YAML folder or DB `_hreflangs` cluster).
   * Alias kept for callers; prefer getAlternateUrls for new code.
   */
  getLocaleUrls(
    slug: string,
    contentType: string,
    options?: { includeEmptyLocales?: boolean },
  ): Record<string, string> {
    return this.getAlternateUrls(slug, contentType, options);
  }

  /**
   * Unified alternate URL resolver.
   * - YAML: folder locales + optional per-file slug override
   * - DB: `_hreflangs` locale→slug map on the mapped item (lookup by current URL slug)
   * By default skips empty detached locales (public). Pass includeEmptyLocales for admin.
   */
  /**
   * Record one public URL. YAML does not replace a database URL already stored
   * at the same path. `publicLocale` is the en/es key callers look up.
   */
  private rememberPublicUrl(url: string, value: ByUrlEntry, publicLocale: string): void {
    if (!url) return;
    const prev = this.byUrl.get(url);
    if (prev && prev.source !== "yaml" && value.source === "yaml") return;
    this.byUrl.set(url, value);
    const key = `${value.contentType}:${value.slug}`;
    const urls = this.alternateByKey.get(key) ?? {};
    urls[publicLocale] = url;
    this.alternateByKey.set(key, urls);
  }

  private forgetYamlUrls(contentType: string, slug: string): void {
    const key = `${contentType}:${slug}`;
    for (const [url, val] of [...this.byUrl]) {
      if (val.source === "yaml" && val.contentType === contentType && val.slug === slug) {
        this.byUrl.delete(url);
      }
    }
    const urls = this.alternateByKey.get(key);
    if (!urls) return;
    for (const [locale, url] of Object.entries(urls)) {
      const row = this.byUrl.get(url);
      if (!row) delete urls[locale];
    }
    if (Object.keys(urls).length === 0) this.alternateByKey.delete(key);
  }

  /**
   * Live languages of an entry whose public slug is `urlSlug`, sorted by code. On a
   * one-address type (/landing/:slug) that is the language the address serves; more
   * than one is a slug conflict (first by code is served until it is fixed).
   */
  private localesWithSlug(entry: ContentEntry, urlSlug: string): string[] {
    return entry.locales.filter((loc) => this.localeSlugFromFile(entry, loc) === urlSlug).sort();
  }

  /** Public slug for one language: the language's own slug, else the `_common.yml` slug, else the page ID. */
  private localeSlugFromFile(entry: ContentEntry, locale: string): string {
    const declared = entry.slugs?.locales?.[locale];
    if (declared) return declared;
    if (!entry.slugs) {
      const basePath = path.join(process.cwd(), entry.directory);
      const fromFile = this.declaredSlugInFolder(basePath, locale);
      if (fromFile) return fromFile;
      return this.declaredSlugInFolder(basePath, "_common") || entry.slug;
    }
    return entry.slugs.common || entry.slug;
  }

  /** Regex read of `slug:` in `{stem}.yml` / `.yaml` (no full YAML parse). */
  private declaredSlugInFolder(folderPath: string, stem: string): string | undefined {
    for (const candidate of [`${stem}.yml`, `${stem}.yaml`]) {
      const filePath = path.join(folderPath, candidate);
      if (!fs.existsSync(filePath)) continue;
      try {
        const m = fs.readFileSync(filePath, "utf-8").match(DECLARED_SLUG_RE);
        if (m) return m[1].trim();
      } catch {
        /* fall through */
      }
      break;
    }
    return undefined;
  }

  /** Build this entry's public URLs once. Extra pattern params (category) are read here, not per request. */
  private indexYamlEntryUrls(entry: ContentEntry): void {
    const config = this.contentTypeConfigs[entry.contentType];
    if (!config?.url_pattern) return;
    this.forgetYamlUrls(entry.contentType, entry.slug);
    for (const locale of entry.locales) {
      try {
        const localeSlug = this.localeSlugFromFile(entry, locale);
        const params = this.resolveUrlPatternParamsForEntry(entry.contentType, entry.slug, locale) || {};
        const url = this.buildUrl(entry.contentType, locale, localeSlug, params);
        this.rememberPublicUrl(
          url,
          {
            contentType: entry.contentType,
            slug: entry.slug,
            entry,
            params,
            patternLocale: locale,
            source: "yaml",
          },
          locale,
        );
      } catch {
        /* one bad entry must not drop the rest of the index */
      }
    }
  }

  /** Point each database slug at the public URLs of its hreflang siblings. */
  private attachHreflangAlternates(): void {
    const types = new Set<string>(this.dbIndexedTypes);
    for (const val of this.byUrl.values()) {
      if (val.source !== "yaml") types.add(val.contentType);
    }
    for (const contentType of types) {
      if (!getHreflangsSource(contentType, this.contentRoot)) continue;
      const typeItems = loadItemsForType(this, contentType);
      if (!typeItems) continue;
      for (const item of typeItems.items) {
        const itemSlug = String(item.slug ?? "");
        if (!itemSlug) continue;
        const map = resolveHreflangsFromRecord(item, contentType, this.contentRoot);
        if (!map) continue;
        const urls: Record<string, string> = {};
        for (const [locale, localeSlug] of Object.entries(map)) {
          const url = this.alternateByKey.get(`${contentType}:${localeSlug}`)?.[locale];
          if (url) urls[locale] = url;
        }
        if (Object.keys(urls).length > 0) {
          this.alternateByKey.set(`${contentType}:${itemSlug}`, urls);
        }
      }
    }
  }

  private indexedAlternateUrls(slug: string, contentType: string): Record<string, string> | null {
    const direct = this.alternateByKey.get(`${contentType}:${slug}`);
    if (direct && Object.keys(direct).length > 0) return { ...direct };
    const baseSlug = this.resolveBaseSlug(slug, contentType);
    if (baseSlug === slug) return null;
    const viaBase = this.alternateByKey.get(`${contentType}:${baseSlug}`);
    if (viaBase && Object.keys(viaBase).length > 0) return { ...viaBase };
    return null;
  }

  getAlternateUrls(
    slug: string,
    contentType: string,
    options?: { includeEmptyLocales?: boolean },
  ): Record<string, string> {
    this.ensureInitialized();
    const normalized = this.normalizeType(contentType);
    const includeEmpty = options?.includeEmptyLocales === true;
    const indexed = this.indexedAlternateUrls(slug, normalized);
    if (indexed) {
      const baseSlug = this.resolveBaseSlug(slug, normalized);
      return includeEmpty
        ? indexed
        : this.filterEmptyDetachedAlternateUrls(baseSlug, normalized, indexed);
    }

    const dbUrls = getHreflangsSource(normalized, this.contentRoot)
      ? this.getAlternateUrlsFromDatabase(slug, normalized)
      : this.getAlternateUrlsFromPresence(slug, normalized);
    if (dbUrls !== null) {
      return includeEmpty
        ? dbUrls
        : this.filterEmptyDetachedAlternateUrls(slug, normalized, dbUrls);
    }

    // YAML: map per-locale URL slug → folder slug when needed
    const baseSlug = this.resolveBaseSlug(slug, normalized);
    const urls = this.getAlternateUrlsFromYaml(baseSlug, normalized);
    return includeEmpty
      ? urls
      : this.filterEmptyDetachedAlternateUrls(baseSlug, normalized, urls);
  }

  private filterEmptyDetachedAlternateUrls(
    slug: string,
    contentType: string,
    urls: Record<string, string>,
  ): Record<string, string> {
    if (!isEntryDetached(contentType, slug, this.contentRoot)) return urls;
    const out: Record<string, string> = {};
    for (const [locale, url] of Object.entries(urls)) {
      if (
        isEmptyDetachedLocaleEntry({
          contentType,
          slug,
          locale,
          contentRoot: this.contentRoot,
          ci: this,
        })
      ) {
        continue;
      }
      out[locale] = url;
    }
    return out;
  }

  /** Returns null if the slug is not a DB item (caller may fall through to YAML). */
  private getAlternateUrlsFromDatabase(
    slug: string,
    contentType: string,
  ): Record<string, string> | null {
    const config = this.contentTypeConfigs[contentType];
    const items = loadItemsForType(this, contentType)?.items;
    if (!items || items.length === 0) return null;

    const item = items.find((i) => String(i.slug ?? "") === slug);
    if (!item) return null;

    const map = resolveHreflangsFromRecord(item, contentType, this.contentRoot);
    if (!map || Object.keys(map).length === 0) return {};

    const patternLocales = new Set(
      Object.keys(config.url_pattern || {})
        .filter((k) => k !== "default")
        .map((k) => (k === "default" ? "en" : k)),
    );
    if (patternLocales.size === 0) patternLocales.add("en");

    const knownSlugs = new Set(items.map((i) => String(i.slug ?? "")).filter(Boolean));
    const urls: Record<string, string> = {};

    for (const [locale, localeSlug] of Object.entries(map)) {
      if (!patternLocales.has(locale)) continue;
      if (!knownSlugs.has(localeSlug)) continue;
      const pattern = config.url_pattern?.[locale] || config.url_pattern?.["default"];
      if (!pattern) continue;
      // Prefer pattern params from the target item when available
      const targetItem = items.find((i) => String(i.slug ?? "") === localeSlug) || item;
      const fieldMapping = getFullFieldMapping(contentType, this.contentRoot);
      const defaults = getFieldMappingDefaults(contentType, this.contentRoot);
      const url = resolveUrlPatternWithMapping(pattern, targetItem, locale, fieldMapping, defaults);
      if (url) urls[locale] = url;
    }

    return urls;
  }

  /** Database pages without a translations field: one URL per language the item is a page in. */
  private getAlternateUrlsFromPresence(slug: string, contentType: string): Record<string, string> | null {
    if (!loadItemsForType(this, contentType)) return null;
    const presence = findEntryPresence(this, contentType, slug);
    if (!presence) return null;
    const urls: Record<string, string> = {};
    for (const [locale, localeSlug] of Object.entries(presence.localeSlugs)) {
      urls[locale] = this.getCanonicalUrl(contentType, localeSlug, locale);
    }
    return urls;
  }

  private getAlternateUrlsFromYaml(slug: string, contentType: string): Record<string, string> {
    const entries = this.findBySlug(slug, { contentType });
    if (entries.length === 0) return {};

    const entry = entries[0];
    const basePath = path.join(process.cwd(), entry.directory);
    const urls: Record<string, string> = {};

    for (const locale of entry.locales) {
      if (locale.startsWith("_") || locale.includes(".")) continue;

      let localeSlug = slug;
      const candidates = [`${locale}.yml`, `${locale}.yaml`];
      for (const candidate of candidates) {
        const filePath = path.join(basePath, candidate);
        if (fs.existsSync(filePath)) {
          try {
            const raw = fs.readFileSync(filePath, "utf-8");
            const parsed = this.safeYamlLoad(raw);
            if (parsed?.slug && typeof parsed.slug === "string") {
              localeSlug = parsed.slug;
            }
          } catch {}
          break;
        }
      }

      urls[locale] = this.buildUrl(
        contentType,
        locale,
        localeSlug,
        this.resolveUrlPatternParamsForEntry(contentType, slug, locale),
      );
    }

    return urls;
  }

  private extractRedirects(
    parsed: Record<string, unknown>,
    slug: string,
    locale: string,
    contentType: string,
    filePath: string,
    localeSlug?: string,
    into: RedirectEntry[] = this.redirectEntries,
  ): void {
    const meta = parsed.meta as Record<string, unknown> | undefined;
    const redirects = meta?.redirects as unknown[] | undefined;
    if (!Array.isArray(redirects)) return;

    const isCommon = locale === "_common";
    const typeLabel = isCommon ? `${contentType}-common` : contentType;

    let targetTo: string | Record<string, string>;
    if (isCommon) {
      targetTo = this.buildLocaleUrlsInternal(slug, contentType);
      if (Object.keys(targetTo).length === 0) {
        targetTo = this.getCanonicalUrl(contentType, slug, "en");
      }
    } else {
      const effectiveSlug = localeSlug || slug;
      targetTo = this.getCanonicalUrl(contentType, effectiveSlug, locale);
    }

    for (const redirect of redirects) {
      let rawPath: string;
      let status = 301;

      if (typeof redirect === "string") {
        rawPath = redirect;
      } else if (typeof redirect === "object" && redirect !== null && "path" in redirect) {
        const obj = redirect as { path: string; status?: number };
        rawPath = obj.path;
        if (obj.status && [301, 302].includes(obj.status)) {
          status = obj.status;
        }
      } else {
        continue;
      }

      let normalized = rawPath.startsWith("/") ? rawPath : `/${rawPath}`;
      normalized = normalized.toLowerCase();
      if (normalized.length > 1 && normalized.endsWith("/")) {
        normalized = normalized.slice(0, -1);
      }
      into.push({
        from: normalized,
        to: targetTo,
        type: typeLabel,
        source: filePath,
        status,
      });
    }
  }

  private scanCustomRedirects(baseDir: string, into: RedirectEntry[] = this.redirectEntries): void {
    const customFile = path.join(baseDir, "custom-redirects.yml");
    if (!fs.existsSync(customFile)) return;

    try {
      const raw = fs.readFileSync(customFile, "utf-8");
      const parsed = this.safeYamlLoad(raw) as { redirects?: unknown[] } | null;
      if (!parsed || !Array.isArray(parsed.redirects)) return;

      for (const entry of parsed.redirects) {
        if (typeof entry !== "object" || entry === null || !("from" in entry) || !("to" in entry)) continue;
        const obj = entry as { from: string; to: string | Record<string, string>; status?: number; priority?: string };

        let normalizedFrom = obj.from.startsWith("/") ? obj.from : `/${obj.from}`;
        normalizedFrom = normalizedFrom.toLowerCase();
        if (normalizedFrom.length > 1 && normalizedFrom.endsWith("/")) {
          normalizedFrom = normalizedFrom.slice(0, -1);
        }

        const status = obj.status && [301, 302].includes(obj.status) ? obj.status : 301;
        const priority = obj.priority === "fallback" ? "fallback" : "before";

        into.push({
          from: normalizedFrom,
          to: obj.to,
          type: "custom",
          source: `${this.contentRootName}/custom-redirects.yml`,
          status,
          priority,
        });
      }
    } catch (err) {
      log.error({ err: err }, "[ContentIndex] Failed to read custom-redirects.yml:");
    }
  }

  private warnMissingSlugMappings(): void {
    try {
      const configs = getAllConfigs();
      for (const [typeName, config] of Object.entries(configs)) {
        if (config.database && !config.field_mapping?._slug) {
          log.warn(`[ContentIndex] WARNING: Database-backed content type "${typeName}" is missing _slug in field_mapping. This is required for URL resolution.`);
        }
        if (config.database && !config.field_mapping?._locale) {
          log.warn(`[ContentIndex] WARNING: Database-backed content type "${typeName}" is missing _locale in field_mapping. This is required for locale resolution.`);
        }
        if (
          config.database &&
          !config.field_mapping?._hreflangs &&
          config.url_pattern &&
          Object.keys(config.url_pattern).filter((k) => k !== "default").length >= 2
        ) {
          log.warn(
            `[ContentIndex] WARNING: Database-backed content type "${typeName}" has multi-locale url_pattern but no _hreflangs in field_mapping. Alternate URLs / hreflang may be incorrect when slugs differ per locale.`,
          );
        }
      }
    } catch {}
  }

  /**
   * Ensure shared-layout types have `template.{locale}.yml` (+ `_common.template.yml`).
   * Never writes legacy `single.*` / `_common.single.yml`. When both naming conventions
   * exist and the legacy file is an empty stub, delete the legacy duplicate.
   */
  private autoCreateSingleTemplates(baseDir: string): void {
    const yamlDump = (data: unknown) =>
      yaml.dump(data, { lineWidth: -1, noRefs: true, quotingType: '"', forceQuotes: false });

    for (const [contentType, config] of Object.entries(this.contentTypeConfigs)) {
      const isSharedLayout = typeUsesSharedTemplate(config);
      if (!isSharedLayout) continue;

      const folder = config.directory || contentType;
      const typeDir = path.join(baseDir, folder);

      if (!fs.existsSync(typeDir)) {
        fs.mkdirSync(typeDir, { recursive: true });
        log.info(`[ContentIndex] Auto-created folder: ${this.contentRootName}/${folder}/`);
      }

      this.scrubEmptyLegacyShellStubs(typeDir, folder);

      const commonPath = resolveCommonTemplatePath(typeDir, { forWrite: true });
      if (!fs.existsSync(resolveCommonTemplatePath(typeDir))) {
        fs.writeFileSync(
          commonPath,
          "# Layout defaults for shared-layout templates (no sections — structure lives in template.{locale}.yml)\n",
        );
        log.info(`[ContentIndex] Auto-created: ${this.contentRootName}/${folder}/${COMMON_TEMPLATE_BASENAME}`);
      }

      const locales = Object.keys(config.url_pattern || {}).filter((k) => k !== "default");
      if (locales.length === 0) locales.push("en");

      const mirrorSource = findBestSingleMirrorSource(typeDir, (raw) => this.safeYamlLoad(raw));

      for (const locale of locales) {
        // forWrite always targets template.{locale}.yml — never single.*
        const writePath = resolveTemplateLocalePath(typeDir, locale, {
          forWrite: true,
          fallbackLocale: "",
        });
        if (path.basename(writePath) !== liveTemplateBasename(locale)) {
          log.warn(
            `[ContentIndex] Refusing non-template write path for ${folder}/${locale}: ${path.basename(writePath)}`,
          );
          continue;
        }
        const existingPath = resolveTemplateLocalePath(typeDir, locale, { fallbackLocale: "" });
        const exists = fs.existsSync(existingPath);

        if (exists) {
          try {
            const existing = this.safeYamlLoad(fs.readFileSync(existingPath, "utf-8"));
            const sections = Array.isArray(existing?.sections) ? existing.sections : [];
            if (sections.length === 0 && mirrorSource && mirrorSource.locale !== locale) {
              const mirrored = buildMirroredLocaleSingle(mirrorSource.data);
              if (existing?.meta) mirrored.meta = existing.meta;
              // Repair into canonical template.* even if the empty stub was legacy single.*
              fs.writeFileSync(writePath, yamlDump(mirrored) + "\n", "utf-8");
              if (path.resolve(existingPath) !== path.resolve(writePath) && fs.existsSync(existingPath)) {
                try {
                  fs.unlinkSync(existingPath);
                } catch { /* non-fatal */ }
              }
              log.info(
                `[ContentIndex] Repaired empty template stub from ${mirrorSource.locale}: ${this.contentRootName}/${folder}/${liveTemplateBasename(locale)}`,
              );
            }
          } catch (err) {
            log.warn(`[ContentIndex] Could not inspect ${path.basename(existingPath)}:`, err instanceof Error ? err.message : err);
          }
          continue;
        }

        if (mirrorSource) {
          const mirrored = buildMirroredLocaleSingle(mirrorSource.data);
          fs.writeFileSync(writePath, yamlDump(mirrored) + "\n", "utf-8");
          log.info(
            `[ContentIndex] Auto-created template (mirrored from ${mirrorSource.locale}): ${this.contentRootName}/${folder}/${liveTemplateBasename(locale)}`,
          );
        } else {
          const template = [
            "meta:",
            '  page_title: "{{ entry.title }}"',
            '  description: "{{ entry.description }}"',
            "sections: []",
            "",
          ].join("\n");
          fs.writeFileSync(writePath, template);
          log.info(`[ContentIndex] Auto-created empty template: ${this.contentRootName}/${folder}/${liveTemplateBasename(locale)}`);
        }
      }

      for (const { locale, filePath } of listAllSinglePaths(typeDir)) {
        if (locales.includes(locale)) continue;
        try {
          const existing = this.safeYamlLoad(fs.readFileSync(filePath, "utf-8"));
          const sections = Array.isArray(existing?.sections) ? existing.sections : [];
          if (sections.length === 0 && mirrorSource && mirrorSource.locale !== locale) {
            const mirrored = buildMirroredLocaleSingle(mirrorSource.data);
            if (existing?.meta) mirrored.meta = existing.meta;
            const writePath = resolveTemplateLocalePath(typeDir, locale, {
              forWrite: true,
              fallbackLocale: "",
            });
            fs.writeFileSync(writePath, yamlDump(mirrored) + "\n", "utf-8");
            if (path.resolve(filePath) !== path.resolve(writePath) && fs.existsSync(filePath)) {
              try {
                fs.unlinkSync(filePath);
              } catch { /* non-fatal */ }
            }
            log.info(`[ContentIndex] Repaired extra empty ${liveTemplateBasename(locale)} from ${mirrorSource.locale}`);
          }
        } catch { /* non-fatal */ }
      }
    }
  }

  /**
   * Drop empty legacy `single.*` / `_common.single.yml` when the canonical `template.*`
   * counterpart already exists. Prevents stale workers / dual-naming from cluttering sync.
   */
  private scrubEmptyLegacyShellStubs(typeDir: string, folder: string): void {
    const templateCommon = path.join(typeDir, COMMON_TEMPLATE_BASENAME);
    const legacyCommon = path.join(typeDir, LEGACY_COMMON_SINGLE_BASENAME);
    if (fs.existsSync(templateCommon) && fs.existsSync(legacyCommon)) {
      try {
        fs.unlinkSync(legacyCommon);
        log.info(
          `[ContentIndex] Removed redundant ${LEGACY_COMMON_SINGLE_BASENAME} (canonical ${COMMON_TEMPLATE_BASENAME} present): ${this.contentRootName}/${folder}/`,
        );
      } catch (err) {
        log.warn(
          `[ContentIndex] Could not remove ${LEGACY_COMMON_SINGLE_BASENAME}:`,
          err instanceof Error ? err.message : err,
        );
      }
    }

    if (!fs.existsSync(typeDir)) return;
    for (const name of fs.readdirSync(typeDir)) {
      const liveM = /^single\.([a-z]{2}(?:-[a-zA-Z]+)?)\.ya?ml$/i.exec(name);
      if (!liveM) continue;
      const locale = liveM[1];
      const legacyPath = path.join(typeDir, name);
      const canonical = path.join(typeDir, liveTemplateBasename(locale));
      if (!fs.existsSync(canonical)) continue;
      try {
        const data = this.safeYamlLoad(fs.readFileSync(legacyPath, "utf-8"));
        const sections = Array.isArray(data?.sections) ? data.sections : [];
        if (sections.length > 0) continue; // keep non-empty legacy until migrated
        fs.unlinkSync(legacyPath);
        log.info(
          `[ContentIndex] Removed empty legacy ${legacyLiveSingleBasename(locale)} (canonical ${liveTemplateBasename(locale)} present): ${this.contentRootName}/${folder}/`,
        );
      } catch (err) {
        log.warn(
          `[ContentIndex] Could not scrub ${name}:`,
          err instanceof Error ? err.message : err,
        );
      }
    }
  }

  private extractSlug(_folderPath: string, folderName: string, _files: string[]): string {
    return folderName;
  }

  private extractTitle(folderPath: string, files: string[], _contentType: string): string | undefined {
    const candidates = ["_common.yml", "_common.yaml", "en.yml", "en.yaml"];
    for (const candidate of candidates) {
      if (files.includes(candidate)) {
        try {
          const content = fs.readFileSync(path.join(folderPath, candidate), "utf-8");
          const parsed = this.safeYamlLoad(content);
          if (parsed?.title && typeof parsed.title === "string") {
            return parsed.title;
          }
          if (parsed?.name && typeof parsed.name === "string") {
            return parsed.name;
          }
        } catch {}
      }
    }
    return undefined;
  }

  private extractLocales(files: string[], _contentType: string): string[] {
    return files
      .map(f => f.replace(/\.(yml|yaml)$/, ""))
      .filter(name => /^[a-z]{2}(-[a-z]{2})?$/.test(name));
  }

  private ensureInitialized(): void {
    if (!this.initialized) {
      this.scanFast();
      // Slow maps (redirects, images, variables, menus, SEO) are built on Sidequest.
      this.enqueueIndexRefresh();
    }
  }

  findBySlug(slug: string, opts?: FindOptions): ContentEntry[] {
    this.ensureInitialized();
    const matches = this.bySlug.get(slug) || [];
    if (opts?.contentType) {
      const normalized = this.normalizeType(opts.contentType);
      return matches.filter(e => e.contentType === normalized);
    }
    return matches;
  }

  findByPath(folderPath: string): ContentEntry | undefined {
    this.ensureInitialized();
    return this.byPath.get(folderPath);
  }

  findByType(contentType: string): ContentEntry[] {
    this.ensureInitialized();
    const normalized = this.normalizeType(contentType);
    return this.entries.filter(e => e.contentType === normalized);
  }

  listAll(): ContentEntry[] {
    this.ensureInitialized();
    return [...this.entries];
  }

  getFileContent(slug: string, locale: string, opts?: FindOptions): { content: string; filePath: string } | null {
    const matches = this.findBySlug(slug, opts);
    if (matches.length === 0) return null;

    for (const entry of matches) {
      const basePath = path.join(process.cwd(), entry.directory);
      const candidates = [
        `${locale}.yml`,
        `${locale}.yaml`,
      ];
      candidates.push("_common.yml", "_common.yaml");
      for (const candidate of candidates) {
        const filePath = path.join(basePath, candidate);
        if (fs.existsSync(filePath)) {
          return {
            content: fs.readFileSync(filePath, "utf-8"),
            filePath: `${entry.directory}/${candidate}`,
          };
        }
      }
    }
    return null;
  }

  getAllFiles(slug: string, opts?: FindOptions): { filePath: string; content: string }[] {
    const matches = this.findBySlug(slug, opts);
    const results: { filePath: string; content: string }[] = [];

    for (const entry of matches) {
      const basePath = path.join(process.cwd(), entry.directory);
      for (const file of entry.files) {
        const fullPath = path.join(basePath, file);
        try {
          results.push({
            filePath: `${entry.directory}/${file}`,
            content: fs.readFileSync(fullPath, "utf-8"),
          });
        } catch {}
      }
    }
    return results;
  }

  /** Exact lookup: page ID, else a declared language or `_common.yml` slug. Spelling variants go through `resolveEntryRef`. */
  resolveBaseSlug(slug: string, contentType: string): string {
    this.ensureInitialized();
    const normalized = this.normalizeType(contentType);
    if (this.bySlug.has(slug) && this.bySlug.get(slug)?.some(e => e.contentType === normalized)) return slug;
    return this.localeSlugMap.get(`${slug}:${normalized}`) || slug;
  }

  /** Every alias (ID, `_common.yml` slug, language slug) whose `slugKey` equals the ref's key. */
  findSlugAliases(contentType: string, ref: string): SlugAlias[] {
    this.ensureInitialized();
    const key = slugKey(ref);
    if (!key) return [];
    const byKey = this.getSlugKeyIndex().get(this.normalizeType(contentType));
    return byKey?.get(key)?.map((a) => ({ ...a })) ?? [];
  }

  /** Declared slugs for an indexed entry (undefined when not indexed or from an older snapshot). */
  getDeclaredSlugs(contentType: string, entryId: string): EntryDeclaredSlugs | undefined {
    const entry = this.findBySlug(entryId, { contentType })[0];
    return entry?.slugs ? structuredClone(entry.slugs) : undefined;
  }

  /**
   * Keys shared by more than one page of the same type. `resolvesTo` is set when exactly one of them
   * owns the key as its page ID (that page wins lookups; the others' slug is shadowed).
   */
  getSlugKeyCollisions(
    contentType?: string,
  ): { contentType: string; key: string; entryIds: string[]; resolvesTo?: string }[] {
    this.ensureInitialized();
    const out: { contentType: string; key: string; entryIds: string[]; resolvesTo?: string }[] = [];
    const wanted = contentType ? this.normalizeType(contentType) : null;
    for (const [type, byKey] of this.getSlugKeyIndex()) {
      if (wanted && type !== wanted) continue;
      for (const [key, aliases] of byKey) {
        const ids = [...new Set(aliases.map((a) => a.entryId))];
        if (ids.length < 2) continue;
        const idOwners = [...new Set(aliases.filter((a) => a.kind === "id").map((a) => a.entryId))];
        out.push({
          contentType: type,
          key,
          entryIds: ids.sort(),
          ...(idOwners.length === 1 ? { resolvesTo: idOwners[0] } : {}),
        });
      }
    }
    return out.sort((a, b) => a.key.localeCompare(b.key));
  }

  /** True while a queued background refresh has not been applied yet, or before the first full build. */
  isRefreshPending(): boolean {
    return this.refreshPending || !this.slowPhaseReady;
  }

  private readDeclaredSlugs(folderPath: string, files: string[]): EntryDeclaredSlugs {
    const out: EntryDeclaredSlugs = {};
    for (const file of files) {
      const stem = file.replace(/\.(yml|yaml)$/, "");
      const isCommon = stem === "_common";
      if (!isCommon && !LIVE_LOCALE_STEM.test(stem)) continue;
      try {
        const m = fs.readFileSync(path.join(folderPath, file), "utf-8").match(DECLARED_SLUG_RE);
        if (!m) continue;
        const value = m[1].trim();
        if (isCommon) out.common = value;
        else (out.locales ??= {})[stem] = value;
      } catch {}
    }
    return out;
  }

  /** Language slugs win over the `_common.yml` slug for the same exact address. */
  private rememberDeclaredSlugs(contentType: string, entryId: string, declared: EntryDeclaredSlugs): void {
    this.slugKeyIndex = null;
    for (const localeSlug of Object.values(declared.locales ?? {})) {
      if (localeSlug !== entryId) this.localeSlugMap.set(`${localeSlug}:${contentType}`, entryId);
    }
    const common = declared.common;
    if (common && common !== entryId && !this.localeSlugMap.has(`${common}:${contentType}`)) {
      this.localeSlugMap.set(`${common}:${contentType}`, entryId);
    }
  }

  private getSlugKeyIndex(): Map<string, Map<string, SlugAlias[]>> {
    if (this.slugKeyIndex) return this.slugKeyIndex;
    const index = new Map<string, Map<string, SlugAlias[]>>();
    const add = (contentType: string, alias: SlugAlias) => {
      const key = slugKey(alias.value);
      if (!key) return;
      let byKey = index.get(contentType);
      if (!byKey) index.set(contentType, (byKey = new Map()));
      const list = byKey.get(key) ?? [];
      const dup = list.some(
        (a) => a.entryId === alias.entryId && a.kind === alias.kind && a.value === alias.value && a.locale === alias.locale,
      );
      if (!dup) list.push(alias);
      byKey.set(key, list);
    };
    const withDeclared = new Set<string>();
    for (const e of this.entries) {
      add(e.contentType, { entryId: e.slug, kind: "id", value: e.slug });
      if (!e.slugs) continue;
      withDeclared.add(`${e.contentType}:${e.slug}`);
      if (e.slugs.common) add(e.contentType, { entryId: e.slug, kind: "common_slug", value: e.slugs.common });
      for (const [locale, value] of Object.entries(e.slugs.locales ?? {})) {
        add(e.contentType, { entryId: e.slug, kind: "locale_slug", value, locale });
      }
    }
    // Snapshots built before declared slugs existed: aliases without a known language.
    for (const [mapKey, entryId] of this.localeSlugMap) {
      const sep = mapKey.lastIndexOf(":");
      if (sep < 0) continue;
      const contentType = mapKey.slice(sep + 1);
      if (withDeclared.has(`${contentType}:${entryId}`)) continue;
      add(contentType, { entryId, kind: "locale_slug", value: mapKey.slice(0, sep) });
    }
    this.slugKeyIndex = index;
    return index;
  }

  /** Language whose public slug is `urlSlug` (also when it equals the folder name); first by code on a conflict. */
  resolveLocaleFromUrlSlug(urlSlug: string, contentType: string): string | undefined {
    this.ensureInitialized();
    const folderSlug = this.resolveBaseSlug(urlSlug, contentType);
    const available = [...this.getAvailableLocalesOrVariants(contentType as ContentType, folderSlug)].sort();
    return available.find((loc) => this.getLocaleSlug(folderSlug, contentType, loc) === urlSlug);
  }

  /** Public slug for one language: the language's own slug, else the `_common.yml` slug, else the page ID. */
  getLocaleSlug(baseSlug: string, contentType: string, locale: string): string {
    this.ensureInitialized();
    try {
      const normalized = this.normalizeType(contentType);
      const folderPath = this.getContentFolderPath(normalized, baseSlug);
      const localeFile = path.join(folderPath, `${locale}.yml`);
      if (fs.existsSync(localeFile)) {
        const raw = fs.readFileSync(localeFile, "utf-8");
        const parsed = this.safeYamlLoad(raw);
        if (parsed?.slug && typeof parsed.slug === "string") {
          return parsed.slug;
        }
      }
      // Database types resolve to the type folder; only an entry folder's `_common.yml` names the page.
      if (path.basename(folderPath) === this.resolveBaseSlug(baseSlug, normalized)) {
        const common = this.declaredSlugInFolder(folderPath, "_common");
        if (common) return common;
      }
    } catch {}
    return baseSlug;
  }

  getImageUsage(imageId: string, imageSrc?: string, srcsetUrls?: string[]): string[] {
    const { mediaGallery } = require("./media-gallery");
    return mediaGallery.getUsage(imageId, imageSrc, srcsetUrls);
  }

  getVariableUsage(variableName: string): string[] {
    this.ensureInitialized();
    const refs = this.variableUsage.get(variableName);
    return refs ? Array.from(refs) : [];
  }

  /** Per-variable file reference counts (for dashboard list without N+1). */
  getVariableUsageSummary(): Record<string, number> {
    this.ensureInitialized();
    const counts: Record<string, number> = {};
    for (const [name, files] of this.variableUsage) {
      counts[name] = files.size;
    }
    return counts;
  }

  getRedirects(): RedirectEntry[] {
    this.ensureInitialized();
    // Prefer a previous complete snapshot over an empty list during rebuild.
    // Only return [] on cold start before the first successful slow scan.
    if (!this.slowPhaseReady) return [];
    return [...this.redirectEntries];
  }

  /**
   * Re-read custom-redirects.yml from disk into redirectEntries.
   * If the slow phase is not ready yet, returns the redirects already in memory
   * and enqueues the Sidequest index job. Once ready, always uses the cheap
   * custom-only path (even when there are zero content redirects).
   */
  refreshCustomRedirects(): RedirectEntry[] {
    this.ensureInitialized();

    if (!this.slowPhaseReady) {
      this.enqueueIndexRefresh();
      return [...this.redirectEntries];
    }

    const next: RedirectEntry[] = this.redirectEntries.filter((e) => e.type !== "custom");
    this.scanCustomRedirects(this.contentRoot, next);
    const changed = !redirectEntriesEqual(this.redirectEntries, next);
    this.redirectEntries = next;
    if (changed) {
      this.clearLiveRedirectCache();
    }
    return [...this.redirectEntries];
  }

  /**
   * After a redirect YAML write: update redirectEntries without a full sync scan.
   * Full `scan()` blocks the event loop for seconds on large sites (proxy 502s).
   *
   * - `custom-redirects.yml` → cheap re-read of that file
   * - page `meta.redirects` → re-extract redirects from that one source file
   * - unknown / not-ready → enqueue the Sidequest index job (no site parse on this process)
   */
  refreshAfterRedirectWrite(writtenPath?: string): void {
    this.ensureInitialized();
    const source = this.normalizeWrittenRedirectPath(writtenPath);
    if (!source || /(?:^|\/)custom-redirects\.ya?ml$/i.test(source)) {
      this.refreshCustomRedirects();
      return;
    }
    if (!this.refreshRedirectsFromContentSource(source)) {
      this.enqueueIndexRefresh();
    }
  }

  private normalizeWrittenRedirectPath(writtenPath?: string): string | null {
    if (!writtenPath?.trim()) return null;
    let rel = writtenPath.trim().replace(/\\/g, "/");
    if (path.isAbsolute(rel)) {
      rel = path.relative(process.cwd(), rel).replace(/\\/g, "/");
    }
    if (
      this.contentRootName &&
      !rel.startsWith(`${this.contentRootName}/`) &&
      rel !== this.contentRootName
    ) {
      const prefixed = `${this.contentRootName}/${rel}`.replace(/\/{2,}/g, "/");
      if (
        fs.existsSync(path.join(process.cwd(), prefixed)) ||
        !fs.existsSync(path.join(process.cwd(), rel))
      ) {
        rel = prefixed;
      }
    }
    return rel;
  }

  /**
   * Replace redirectEntries contributed by one content YAML source.
   * Returns false when a safe targeted update is not possible.
   */
  private refreshRedirectsFromContentSource(sourceRel: string): boolean {
    if (!this.slowPhaseReady) return false;

    const absPath = path.join(process.cwd(), sourceRel);
    const dir = path.dirname(sourceRel).replace(/\\/g, "/");
    const entry = this.byPath.get(dir);

    if (!fs.existsSync(absPath)) {
      const next = this.redirectEntries.filter((e) => e.source !== sourceRel);
      const changed = !redirectEntriesEqual(this.redirectEntries, next);
      this.redirectEntries = next;
      if (changed) this.clearLiveRedirectCache();
      return true;
    }

    if (!entry) return false;

    let parsed: Record<string, unknown> | null = null;
    try {
      parsed = this.safeYamlLoad(fs.readFileSync(absPath, "utf-8"));
    } catch {
      return false;
    }

    const fileName = path.basename(sourceRel);
    const baseName = fileName.replace(/\.(yml|yaml)$/i, "");
    const next: RedirectEntry[] = this.redirectEntries.filter((e) => e.source !== sourceRel);

    if (parsed) {
      const isLiveLocale = /^[a-z]{2}(-[a-z]{2})?$/i.test(baseName);
      const variantLocaleMatch = !isLiveLocale
        ? baseName.match(/(?:^|\.)([a-z]{2}(?:-[a-z]{2})?)$/i)
        : null;
      const isVariantLayer =
        !isLiveLocale &&
        (Boolean(variantLocaleMatch) ||
          /^(?:template|single)\.[a-z0-9-]+\./i.test(baseName) ||
          /^[a-z0-9-]+\.[a-z]{2}/i.test(baseName));

      if (isVariantLayer) {
        // Draft / variant redirects take effect only when the variant is published.
      } else if (isLiveLocale || baseName === "_common") {
        const localeSlugForRedirect =
          parsed.slug && typeof parsed.slug === "string" ? parsed.slug : entry.slug;
        this.extractRedirects(
          parsed,
          entry.slug,
          baseName,
          entry.contentType,
          sourceRel,
          localeSlugForRedirect,
          next,
        );
      }
    }

    const changed = !redirectEntriesEqual(this.redirectEntries, next);
    this.redirectEntries = next;
    if (changed) this.clearLiveRedirectCache();
    return true;
  }

  getAllValidUrls(): Set<string> {
    this.ensureInitialized();
    const urls = new Set<string>();
    for (const entry of this.entries) {
      for (const locale of entry.locales) {
        if (locale.startsWith("_") || locale.includes(".")) continue;
        const localeUrls = this.getLocaleUrls(entry.slug, entry.contentType);
        for (const url of Object.values(localeUrls)) {
          urls.add(url);
        }
        break;
      }
    }
    return urls;
  }

  private extractUrlParams(pattern: string, url: string): Record<string, string> | null {
    const paramNames: string[] = [];
    const regexStr = "^" + pattern.replace(/:([a-zA-Z_]+)/g, (_m, name) => {
      paramNames.push(name);
      return "([^/]+)";
    }) + "$";
    const match = url.match(new RegExp(regexStr));
    if (!match) return null;
    const params: Record<string, string> = {};
    for (let i = 0; i < paramNames.length; i++) {
      params[paramNames[i]] = match[i + 1];
    }
    return params;
  }

  private getLastParamValue(params: Record<string, string>, pattern: string): string {
    const paramNames = (pattern.match(/:([a-zA-Z_]+)/g) || []).map(p => p.slice(1));
    if (paramNames.length === 0) return "";
    return params[paramNames[paramNames.length - 1]] || "";
  }

  parseContentUrl(url: string): { contentType: string; slug: string; locale: string; params?: Record<string, string> } | null {
    this.ensureInitialized();
    const qIndex = url.indexOf("?");
    const hashIndex = url.indexOf("#");
    const cleanUrl = url.slice(0, qIndex >= 0 ? qIndex : hashIndex >= 0 ? hashIndex : undefined).split("#")[0];
    const query = qIndex >= 0 ? url.slice(qIndex + 1, hashIndex >= 0 ? hashIndex : undefined) : "";
    const queryLocale = query ? new URLSearchParams(query).get("locale") : null;

    const allTypes = Object.keys(this.contentTypeConfigs);
    const allFolders = allTypes.map(t => this.contentTypeConfigs[t]?.directory || t);
    const combined = allTypes.concat(allFolders);
    const allAccepted = combined.filter((v, i) => combined.indexOf(v) === i);
    const previewRegex = new RegExp(`^\\/private\\/preview\\/(${allAccepted.join("|")})\\/([^/?]+)`);
    const previewMatch = cleanUrl.match(previewRegex);
    if (previewMatch) {
      return {
        contentType: this.normalizeType(previewMatch[1]),
        slug: previewMatch[2],
        locale: queryLocale || "en",
      };
    }

    for (const [contentType, config] of Object.entries(this.contentTypeConfigs)) {
      if (!config?.url_pattern) continue;
      for (const [locale, pattern] of Object.entries(config.url_pattern)) {
        const params = this.extractUrlParams(pattern, cleanUrl);
        if (params) {
          const slug = this.getLastParamValue(params, pattern);
          const effectiveLocale = locale === "default" ? "en" : locale;
          return { contentType, slug, locale: effectiveLocale, params };
        }

        if (locale !== "default") {
          const strippedPattern = pattern.replace(/^\/(en|es)\//, "/");
          if (strippedPattern !== pattern) {
            const strippedParams = this.extractUrlParams(strippedPattern, cleanUrl);
            if (strippedParams) {
              const slug = this.getLastParamValue(strippedParams, strippedPattern);
              return { contentType, slug, locale, params: strippedParams };
            }
          }
        }
      }
    }

    // Fallback: handle regional locale URLs like /es-mx/slug or /es-mx/programas-de-carrera/slug
    // by stripping the regional locale prefix and matching the remainder against locale-stripped patterns.
    const regionalLocalePrefix = cleanUrl.match(/^\/([a-z]{2}-[a-z]{2})(\/.*)?$/);
    if (regionalLocalePrefix) {
      const regionalLocale = regionalLocalePrefix[1]; // e.g. "es-mx"
      const urlRemainder = regionalLocalePrefix[2] || "/"; // e.g. "/mi-pagina"

      // Try matching the remainder against all content type patterns with locale prefix stripped
      for (const [contentType2, config2] of Object.entries(this.contentTypeConfigs)) {
        if (!config2?.url_pattern) continue;
        for (const [, pattern2] of Object.entries(config2.url_pattern)) {
          // Strip the leading locale segment from the pattern (e.g. /en/ or /es/ or /es-mx/)
          const strippedPattern = pattern2.replace(/^\/[a-z]{2}(?:-[a-z]{2})?\//, "/");
          if (strippedPattern === pattern2) continue; // pattern had no locale prefix to strip
          const params = this.extractUrlParams(strippedPattern, urlRemainder);
          if (params) {
            const slug = this.getLastParamValue(params, strippedPattern);
            return { contentType: contentType2, slug, locale: regionalLocale, params };
          }
        }
      }

      // Simple fallback: treat as a page with the first path segment as slug
      const simpleMatch = urlRemainder.match(/^\/([^/]+)\/?$/);
      if (simpleMatch) {
        return { contentType: "page", slug: simpleMatch[1], locale: regionalLocale };
      }
    }

    const bareMatch = cleanUrl.match(/^\/([^/]+)$/);
    if (bareMatch) {
      return { contentType: "page", slug: bareMatch[1], locale: "en" };
    }

    return null;
  }

  /**
   * `patternLocale` is the url_pattern key that matched ("default" for one-address
   * types like /landing/:slug). `fileLocale` is the language of the file that owns the
   * matched address on those types — the language the page is served in.
   */
  resolveUrl(url: string): { contentType: string; slug: string; entry: ContentEntry; fromDatabase?: boolean; params?: Record<string, string>; patternLocale?: string; fileLocale?: string } | null {
    this.ensureInitialized();
    const cleanUrl = url.split("?")[0].split("#")[0];
    const urlSlug = cleanUrl.split("/").filter(Boolean).pop() ?? "";

    // Exact public URL from the scan. YAML hits are not database pages.
    const indexed = this.byUrl.get(cleanUrl);
    if (indexed) {
      // The index keeps the file locale (alternates need it); callers expect the
      // pattern key, so a single-address type (/landing/:slug) reports "default".
      const urlPattern = this.contentTypeConfigs[indexed.contentType]?.url_pattern;
      const singleAddress = !!(urlPattern && !urlPattern[indexed.patternLocale] && urlPattern["default"]);
      const fileLocale = singleAddress
        ? (indexed.source === "yaml" ? this.localesWithSlug(indexed.entry, urlSlug)[0] : undefined) ?? indexed.patternLocale
        : undefined;
      return {
        contentType: indexed.contentType,
        slug: indexed.slug,
        entry: indexed.entry,
        fromDatabase: indexed.source === "yaml" ? undefined : true,
        params: indexed.params,
        patternLocale: singleAddress ? "default" : indexed.patternLocale,
        ...(fileLocale ? { fileLocale } : {}),
      };
    }

    for (const [contentType, config] of Object.entries(this.contentTypeConfigs)) {
      if (!config?.url_pattern) continue;
      for (const [localeKey, pattern] of Object.entries(config.url_pattern)) {
        const params = this.extractUrlParams(pattern, cleanUrl);
        if (params) {
          const slug = this.getLastParamValue(params, pattern);

          // DB-backed: if indexed (cache was loaded), exact URL check already failed above → 404
          // If not indexed (empty/missing cache), fall back to fromDatabase for resilience
          if (config.database?.slug) {
            if (this.dbIndexedTypes.has(contentType)) return null;
            return {
              contentType,
              slug,
              entry: { slug, contentType, directory: `${this.contentRootName}/${config.directory}`, files: [], locales: [] },
              fromDatabase: true,
              params,
              patternLocale: localeKey,
            };
          }

          const found = this.findBySlug(slug, { contentType });
          if (found.length > 0) {
            const patternLocale = localeKey === "default" ? "en" : localeKey;
            // A spelling variant of the official address (e.g. a mixed-case folder name) is not a
            // second live URL; the fallback redirect sends it to the official address.
            const official = found[0].locales.includes(patternLocale)
              ? this.localeSlugFromFile(found[0], patternLocale)
              : slug;
            if (official !== slug && slugKey(official) === slugKey(slug)) continue;
            const expectedParams = this.resolveUrlPatternParamsForEntry(contentType, found[0].slug, patternLocale);
            if (expectedParams) {
              const mismatch = Object.entries(expectedParams).some(
                ([k, v]) => params[k] !== undefined && params[k] !== v,
              );
              if (mismatch) continue;
            }
            const fileLocale = localeKey === "default" ? this.localesWithSlug(found[0], slug)[0] : undefined;
            return { contentType, slug, entry: found[0], params, patternLocale: localeKey, ...(fileLocale ? { fileLocale } : {}) };
          }

          const resolvedSlug = this.resolveBaseSlug(slug, contentType);
          if (resolvedSlug !== slug) {
            const foundResolved = this.findBySlug(resolvedSlug, { contentType });
            if (foundResolved.length > 0) {
              const patternLocale = localeKey === "default" ? "en" : localeKey;
              const expectedParams = this.resolveUrlPatternParamsForEntry(
                contentType,
                foundResolved[0].slug,
                patternLocale,
              );
              if (expectedParams) {
                const mismatch = Object.entries(expectedParams).some(
                  ([k, v]) => params[k] !== undefined && params[k] !== v,
                );
                if (mismatch) continue;
              }
              const fileLocale = localeKey === "default" ? this.localesWithSlug(foundResolved[0], slug)[0] : undefined;
              return {
                contentType,
                slug: resolvedSlug,
                entry: foundResolved[0],
                params,
                patternLocale: localeKey,
                ...(fileLocale ? { fileLocale } : {}),
              };
            }
          }

          return null;
        }
      }
    }

    // Fallback: handle regional locale URLs like /es-mx/slug or /es-mx/programas-de-carrera/slug
    const regionalPrefix2 = cleanUrl.match(/^\/([a-z]{2}-[a-z]{2})(\/.*)?$/);
    if (regionalPrefix2) {
      const urlRemainder2 = regionalPrefix2[2] || "/";
      for (const [contentType2, config2] of Object.entries(this.contentTypeConfigs)) {
        if (!config2?.url_pattern) continue;
        for (const [localeKey2, pattern2] of Object.entries(config2.url_pattern)) {
          const strippedPattern2 = pattern2.replace(/^\/[a-z]{2}(?:-[a-z]{2})?\//, "/");
          if (strippedPattern2 === pattern2) continue;
          const params2 = this.extractUrlParams(strippedPattern2, urlRemainder2);
          if (params2) {
            const slug2 = this.getLastParamValue(params2, strippedPattern2);
            const found2 = this.findBySlug(slug2, { contentType: contentType2 });
            if (found2.length > 0) return { contentType: contentType2, slug: slug2, entry: found2[0], params: params2, patternLocale: localeKey2 };
          }
        }
      }
    }

    return null;
  }

  resolveListingUrl(url: string): { contentType: string; locale: string } | null {
    this.ensureInitialized();
    const cleanUrl = url.split("?")[0].split("#")[0].replace(/\/$/, "");

    for (const [contentType, config] of Object.entries(this.contentTypeConfigs)) {
      if (!config?.url_pattern || !config?.database?.slug) continue;
      for (const [localeKey, pattern] of Object.entries(config.url_pattern)) {
        const staticPrefix = pattern.replace(/\/:[^/]+.*$/, "");
        if (staticPrefix && cleanUrl === staticPrefix) {
          return { contentType, locale: localeKey === "default" ? "en" : localeKey };
        }
      }
    }
    return null;
  }

  isKnownUrl(url: string): boolean {
    const result = this.resolveUrl(url) !== null;
    if (url.includes("/blog/") && !url.startsWith("/api/")) {
      log.info(`[ContentIndex] isKnownUrl(${url}) = ${result} (byUrl.size=${this.byUrl.size})`);
    }
    return result;
  }

  /**
   * Ask Sidequest to rebuild the full index. Does not walk or parse the site
   * on this process. `syncSlow` is accepted so existing callers compile; the
   * request returns as soon as the job is queued (one live job per site).
   * Does not rebuild public HTML.
   */
  refresh(_opts?: { syncSlow?: boolean }): void {
    this.reloadContentTypeConfigs();
    this.getDatabase().clearMappedMemo();
    this.enqueueIndexRefresh();
    invalidateStaticListingCache(undefined, this.contentRoot);
  }

  /**
   * Queue IndexRefreshJob for this site. Coalesces with any index_refresh
   * already waiting or running. Only the Express web process enqueues
   * (`WEBLIFY_PROCESS=web`); MCP, Sidequest, diagnostics, prebuild, and other
   * entrypoints no-op. Also no-op under vitest so unit tests do not open the
   * Sidequest database; callers spy on this method to assert the enqueue.
   */
  enqueueIndexRefresh(): void {
    if (process.env.VITEST || process.env.WEBLIFY_PROCESS !== "web") {
      return;
    }
    this.refreshPending = true;
    const site = this.contentRootName;
    const contentRoot = this.contentRoot;
    void import("./jobs/queue")
      .then(async ({ enqueueJob }) => {
        let generation = 0;
        try {
          const { getLatestWriteGeneration } = await import("./events/event-store");
          generation = getLatestWriteGeneration(site);
        } catch (err) {
          log.warn({ err, site }, "[ContentIndex] write generation unavailable; enqueueing index refresh at 0");
        }
        await enqueueJob(
          "index_refresh",
          { site, contentRoot, generation },
          { uniqueKey: `index:${site}`, uniqueWithArgs: false },
        );
      })
      .catch((err) => {
        log.warn({ err, site }, "[ContentIndex] Failed to enqueue index refresh");
      });
  }

  getStats(): { total: number; byType: Record<string, number> } {
    this.ensureInitialized();
    const byType: Record<string, number> = {};
    for (const entry of this.entries) {
      byType[entry.contentType] = (byType[entry.contentType] || 0) + 1;
    }
    return { total: this.entries.length, byType };
  }

  getKnownUrlCount(): number {
    this.ensureInitialized();
    return this.byUrl.size;
  }

  isDatabaseBacked(contentType: string): boolean {
    const config = this.getContentTypeConfig(contentType);
    return !!config?.database?.slug;
  }

  getContentFolderPath(contentType: string, slug: string): string {
    const folder = this.getFolderName(contentType);
    const resolved = this.resolveBaseSlug(slug, contentType);
    const slugDir = path.join(this.contentRoot, folder, resolved);
    if (fs.existsSync(slugDir)) return slugDir;
    if (this.isDatabaseBacked(contentType)) {
      return path.join(this.contentRoot, folder);
    }
    return slugDir;
  }

  getCommonFilePath(contentType: string, slug: string): string {
    const folder = this.getContentFolderPath(contentType, slug);
    return path.join(folder, "_common.yml");
  }

  getContentFilePath(
    contentType: string,
    slug: string,
    locale: string,
    variant?: string,
    version?: number
  ): string {
    // For DB-backed types, getContentFolderPath falls back to the type root when
    // the per-entry directory doesn't exist yet. That makes perSlugPath resolve to
    // `{typeRoot}/{locale}.yml` (e.g. `blog/en.yml`) — a path that must never be
    // treated as a valid per-entry file. Derive the slug dir directly instead.
    if (this.isDatabaseBacked(contentType)) {
      const typeRoot = path.join(this.contentRoot, this.getFolderName(contentType));
      const resolved = this.resolveBaseSlug(slug, contentType);
      const slugDir = path.join(typeRoot, resolved);

      if (variant && variant !== "default") {
        return path.join(slugDir, `${variant}.${locale}.yml`);
      }

      const perSlugPath = path.join(slugDir, `${locale}.yml`);
      if (fs.existsSync(perSlugPath)) return perSlugPath;

      const singlePath = resolveTemplateLocalePath(typeRoot, locale, { fallbackLocale: "" });
      if (fs.existsSync(singlePath)) return singlePath;

      return perSlugPath;
    }

    const folder = this.getContentFolderPath(contentType, slug);

    if (variant && variant !== "default") {
      return path.join(folder, `${variant}.${locale}.yml`);
    }

    const perSlugPath = path.join(folder, `${locale}.yml`);
    if (fs.existsSync(perSlugPath)) return perSlugPath;

    return perSlugPath;
  }

  loadLocaleData(
    contentType: string,
    slug: string,
    locale: string,
    variant?: string,
    version?: number
  ): { data: Record<string, unknown> | null; filePath: string; error?: string; isSharedTemplate?: boolean } {
    try {
      const filePath = this.getContentFilePath(contentType, slug, locale, variant, version);
      if (!fs.existsSync(filePath)) {
        return { data: null, filePath, error: `Content file not found: ${filePath}` };
      }
      const raw = fs.readFileSync(filePath, "utf-8");
      const data = this.safeYamlLoad(raw) as Record<string, unknown>;
      const isSharedTemplate = isSharedTemplateBasename(path.basename(filePath));
      return { data, filePath, isSharedTemplate };
    } catch (error) {
      return { data: null, filePath: "", error: `Error loading locale data: ${error}` };
    }
  }

  loadCommonData(contentType: ContentType, slug: string): Record<string, unknown> | null {
    const resolved = this.resolveBaseSlug(slug, contentType);
    let commonPath = path.join(this.contentRoot, this.getFolderName(contentType), resolved, "_common.yml");

    if (!fs.existsSync(commonPath) && this.isDatabaseBacked(contentType)) {
      commonPath = resolveCommonTemplatePath(
        path.join(this.contentRoot, this.getFolderName(contentType)),
      );
    }

    if (!fs.existsSync(commonPath)) {
      return null;
    }

    try {
      const content = fs.readFileSync(commonPath, "utf8");
      return this.safeYamlLoad(content) as Record<string, unknown>;
    } catch (error) {
      log.error({ err: error }, `Error loading common data for ${contentType}/${slug}:`);
      return null;
    }
  }

  /**
   * Language a matched address is served in: the URL pattern's locale; on one-address
   * types (/landing/:slug) the language of the file that owns the address (`fileLocale`
   * from resolveUrl), else the only language file, else the first by code, else en.
   * `_common.yml` `locale` is ignored legacy and never read.
   */
  servedLocale(contentType: string, slug: string, patternLocale?: string, fileLocale?: string): string {
    if (patternLocale && patternLocale !== "default") return patternLocale;
    if (fileLocale) return fileLocale;
    const locales = [...(this.findBySlug(slug, { contentType })[0]?.locales ?? [])].sort();
    return locales[0] ?? "en";
  }

  /** {@link servedLocale} for a resolveUrl() result. */
  localeForResolved(resolved: { contentType: string; slug: string; patternLocale?: string; fileLocale?: string }): string {
    return this.servedLocale(resolved.contentType, resolved.slug, resolved.patternLocale, resolved.fileLocale);
  }

  loadMergedContent(
    contentType: string,
    slug: string,
    locale: string,
    variant?: string,
    version?: number
  ): { data: Record<string, unknown> | null; filePath: string; error?: string; isSharedTemplate?: boolean } {
    try {
      const filePath = this.getContentFilePath(contentType, slug, locale, variant, version);
      if (!fs.existsSync(filePath)) {
        return { data: null, filePath, error: `Content file not found: ${filePath}` };
      }

      const folder = this.getFolderName(contentType);
      const resolvedSlug = this.resolveBaseSlug(slug, contentType);
      const singleCommonPath = resolveCommonTemplatePath(path.join(this.contentRoot, folder));
      const typeCommonPath = path.join(this.contentRoot, folder, "_common.yml");
      const useSingleTemplate =
        !!getContentTypeConfig(contentType, this.contentRoot)?.single_template &&
        !isEntryDetached(contentType, resolvedSlug, this.contentRoot);

      let baseData: Record<string, unknown> = {};
      if (fs.existsSync(singleCommonPath)) {
        const singleCommonContent = fs.readFileSync(singleCommonPath, "utf-8");
        baseData = (this.safeYamlLoad(singleCommonContent) as Record<string, unknown>) || {};
      }

      const contentFolder = this.getContentFolderPath(contentType, slug);
      const commonPath = path.join(contentFolder, "_common.yml");
      const raw = fs.readFileSync(filePath, "utf-8");
      const loadedLocale = this.safeYamlLoad(raw) as Record<string, unknown>;
      // `_draft` is system metadata of variant files — never page content.
      const localeData =
        loadedLocale && "_draft" in loadedLocale
          ? (({ _draft: _omit, ...rest }) => rest)(loadedLocale)
          : loadedLocale;

      let merged: Record<string, unknown>;
      if (useSingleTemplate) {
        if (fs.existsSync(typeCommonPath)) {
          const typeCommon = this.safeYamlLoad(fs.readFileSync(typeCommonPath, "utf-8")) as Record<string, unknown> | null;
          if (typeCommon) {
            baseData = Object.keys(baseData).length > 0 ? deepMerge(baseData, typeCommon) : typeCommon;
          }
        }
        let singleLocalePath = resolveTemplateLocalePath(path.join(this.contentRoot, folder), locale, {
          fallbackLocale: "en",
        });
        // Database item without an entry folder: the resolved file is the template itself.
        const fileIsTemplate = path.resolve(singleLocalePath) === path.resolve(filePath);
        if (fs.existsSync(singleLocalePath) && !fileIsTemplate) {
          const singleLocale = this.safeYamlLoad(fs.readFileSync(singleLocalePath, "utf-8")) as Record<string, unknown> | null;
          if (singleLocale) {
            baseData = Object.keys(baseData).length > 0 ? deepMerge(baseData, singleLocale) : singleLocale;
          }
        }
        if (fileIsTemplate) {
          merged = localeData
            ? Object.keys(baseData).length > 0
              ? deepMerge(baseData, localeData)
              : { ...localeData }
            : { ...baseData };
        } else {
          merged = { ...baseData };
          const dataOnly = true; // attached path only — detached uses classic merge above
          if (fs.existsSync(commonPath)) {
            const commonData = this.safeYamlLoad(fs.readFileSync(commonPath, "utf-8")) as Record<string, unknown> | null;
            if (commonData) merged = applyPerEntryLayer(merged, commonData, undefined, undefined, dataOnly);
          }
          if (localeData) merged = applyPerEntryLayer(merged, localeData, undefined, undefined, dataOnly);
        }
      } else {
        if (fs.existsSync(commonPath)) {
          const commonContent = fs.readFileSync(commonPath, "utf-8");
          const commonData = this.safeYamlLoad(commonContent) as Record<string, unknown>;
          baseData = Object.keys(baseData).length > 0
            ? deepMerge(baseData, commonData)
            : commonData;
        }
        merged = Object.keys(baseData).length > 0
          ? deepMerge(baseData, localeData)
          : localeData;
      }

      const isSharedTemplate = useSingleTemplate || isSharedTemplateBasename(path.basename(filePath));
      return { data: merged, filePath, isSharedTemplate };
    } catch (error) {
      return { data: null, filePath: "", error: `Error loading merged content: ${error}` };
    }
  }

  loadContent<T>(options: LoadContentOptions<T>): LoadContentResult<T> {
    const { contentType, slug, schema, localeOrVariant, requireCommon = false } = options;

    try {
      const folder = this.getFolderName(contentType);
      let resolvedSlug = slug;
      const initialDir = path.join(this.contentRoot, folder, slug);
      if (!fs.existsSync(initialDir)) {
        resolvedSlug = this.resolveBaseSlug(slug, contentType);
      }

      const contentDir = path.join(this.contentRoot, folder, resolvedSlug);
      const commonPath = path.join(contentDir, "_common.yml");
      const contentPath = path.join(contentDir, `${localeOrVariant}.yml`);

      if (!fs.existsSync(contentPath)) {
        return { success: false, error: `Content file not found: ${contentPath}` };
      }

      if (requireCommon && !fs.existsSync(commonPath)) {
        return { success: false, error: `Required _common.yml not found: ${commonPath}` };
      }

      const singleCommonPath = resolveCommonTemplatePath(path.join(this.contentRoot, folder));
      const typeCommonPath = path.join(this.contentRoot, folder, "_common.yml");
      const useSingleTemplate =
        !!getContentTypeConfig(contentType, this.contentRoot)?.single_template &&
        !isEntryDetached(contentType, resolvedSlug, this.contentRoot);

      let baseData: Record<string, unknown> = {};
      if (fs.existsSync(singleCommonPath)) {
        const singleCommonContent = fs.readFileSync(singleCommonPath, "utf-8");
        baseData = (this.safeYamlLoad(singleCommonContent) as Record<string, unknown>) || {};
      }

      let cleanedData: Record<string, unknown>;

      if (useSingleTemplate) {
        // Shared-template mode: mirror DB mergeSingleTemplate base layers, then
        // id-patch entry _common.yml + locale (instead of replacing sections arrays).
        if (fs.existsSync(typeCommonPath)) {
          const typeCommon = this.safeYamlLoad(fs.readFileSync(typeCommonPath, "utf-8")) as Record<string, unknown> | null;
          if (typeCommon) {
            baseData = Object.keys(baseData).length > 0 ? deepMerge(baseData, typeCommon) : typeCommon;
          }
        }
        let singleLocalePath = resolveTemplateLocalePath(
          path.join(this.contentRoot, folder),
          localeOrVariant,
          { fallbackLocale: "en" },
        );
        if (fs.existsSync(singleLocalePath)) {
          const singleLocale = this.safeYamlLoad(fs.readFileSync(singleLocalePath, "utf-8")) as Record<string, unknown> | null;
          if (singleLocale) {
            baseData = Object.keys(baseData).length > 0 ? deepMerge(baseData, singleLocale) : singleLocale;
          }
        }

        let merged: Record<string, unknown> = { ...baseData };
        const dataOnly = true;
        if (fs.existsSync(commonPath)) {
          const commonData = this.safeYamlLoad(fs.readFileSync(commonPath, "utf8")) as Record<string, unknown> | null;
          if (commonData) merged = applyPerEntryLayer(merged, commonData, undefined, undefined, dataOnly);
        }
        const contentData = this.safeYamlLoad(fs.readFileSync(contentPath, "utf8")) as Record<string, unknown> | null;
        if (contentData) merged = applyPerEntryLayer(merged, contentData, undefined, undefined, dataOnly);
        cleanedData = stripNullValues(applySectionLayoutDefaults(merged));
      } else {
        if (fs.existsSync(commonPath)) {
          const commonContent = fs.readFileSync(commonPath, "utf8");
          const commonData = this.safeYamlLoad(commonContent) as Record<string, unknown>;
          baseData = Object.keys(baseData).length > 0
            ? deepMerge(baseData, commonData)
            : commonData;
        }

        const contentContent = fs.readFileSync(contentPath, "utf8");
        const contentData = this.safeYamlLoad(contentContent) as Record<string, unknown>;

        const mergedData = deepMerge(baseData, contentData);
        cleanedData = stripNullValues(applySectionLayoutDefaults(mergedData));
      }

      if (schema) {
        const result = schema.safeParse(cleanedData);
        if (!result.success) {
          return {
            success: false,
            error: `Invalid YAML structure for ${contentType}/${slug}/${localeOrVariant}: ${result.error.message}`
          };
        }
        return { success: true, data: result.data };
      }

      return { success: true, data: cleanedData as T };
    } catch (error) {
      return {
        success: false,
        error: `Error loading ${contentType}/${slug}/${localeOrVariant}: ${error}`
      };
    }
  }

  listContentSlugs(contentType: ContentType): string[] {
    this.ensureInitialized();
    const contentDir = path.join(this.contentRoot, this.getFolderName(contentType));

    if (!fs.existsSync(contentDir)) {
      return [];
    }

    try {
      const entries = fs.readdirSync(contentDir, { withFileTypes: true });
      return entries
        .filter(entry => entry.isDirectory())
        .map(entry => entry.name);
    } catch (error) {
      log.error({ err: error }, `Error listing ${contentType}:`);
      return [];
    }
  }

  getAvailableLocalesOrVariants(contentType: ContentType, slug: string): string[] {
    this.ensureInitialized();
    const contentDir = path.join(this.contentRoot, this.getFolderName(contentType), slug);

    if (!fs.existsSync(contentDir)) {
      return [];
    }

    try {
      const files = fs.readdirSync(contentDir);
      return files
        .filter(f => {
          if (!f.endsWith(".yml") || f.startsWith("_")) return false;
          if (f === "versioning.yml") return false;
          const stem = f.slice(0, -4);
          return !stem.includes(".");
        })
        .map(f => f.replace(".yml", ""));
    } catch (error) {
      log.error({ err: error }, `Error getting locales for ${contentType}/${slug}:`);
      return [];
    }
  }

  private collectDotPaths(obj: unknown, prefix: string, maxDepth: number, depth: number = 0): string[] {
    if (depth >= maxDepth || obj == null || typeof obj !== "object" || Array.isArray(obj)) {
      return [];
    }
    const paths: string[] = [];
    for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
      if (key.startsWith("_")) continue;
      const dotPath = prefix ? `${prefix}.${key}` : key;
      if (typeof value === "string" && (value.includes("{{") || value.startsWith("function:"))) continue;
      paths.push(dotPath);
      if (value != null && typeof value === "object" && !Array.isArray(value)) {
        paths.push(...this.collectDotPaths(value, dotPath, maxDepth, depth + 1));
      }
    }
    return paths;
  }

  private computeCommonFields(contentType: string): CommonFieldInfo {
    const slugs = this.listContentSlugs(contentType as ContentType);
    if (slugs.length === 0) {
      return { common: [], partial: [] };
    }

    const keyCounts = new Map<string, number>();
    let total = 0;

    for (const slug of slugs) {
      const locales = this.getAvailableLocalesOrVariants(contentType as ContentType, slug);
      const locale = locales.includes("en") ? "en" : locales[0];
      if (!locale) continue;

      const { data } = this.loadMergedContent(contentType, slug, locale);
      if (!data) continue;

      total++;
      const paths = this.collectDotPaths(data, "", 2);
      for (const p of paths) {
        keyCounts.set(p, (keyCounts.get(p) || 0) + 1);
      }
    }

    const common: string[] = [];
    const partial: { key: string; count: number; total: number }[] = [];

    for (const [key, count] of keyCounts) {
      if (count === total) {
        common.push(key);
      } else {
        partial.push({ key, count, total });
      }
    }

    common.sort();
    partial.sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));

    return { common, partial };
  }

  getCommonFields(contentType: string): CommonFieldInfo {
    this.ensureInitialized();
    const normalized = this.normalizeType(contentType);
    let cached = this.commonFieldsCache.get(normalized);
    if (!cached) {
      cached = this.computeCommonFields(normalized);
      this.commonFieldsCache.set(normalized, cached);
    }
    return cached;
  }

  invalidateCommonFields(contentType: string): void {
    const normalized = this.normalizeType(contentType);
    this.commonFieldsCache.delete(normalized);
    invalidateStaticListingCache(normalized, this.contentRoot);
  }

  duplicateWithTypeChange(opts: {
    sourceDir: string;
    sourceType: string;
    targetType: string;
    targetDir: string;
    newSlugs: { en?: string; es?: string };
    title: string;
    skipLocales: string[];
    localeTitles?: Record<string, string>;
  }): {
    copiedFiles: string[];
    strippedFields: string[];
    replacedVars: number;
    clearedFields: ClearedField[];
  } {
    this.ensureInitialized();

    const { sourceDir, sourceType, targetType, targetDir, newSlugs, title, skipLocales, localeTitles } = opts;

    const sourceFieldMapping = getFieldMapping(sourceType) || {};
    const targetFieldMapping = getFieldMapping(targetType) || {};

    const sourceKeys = Object.keys(sourceFieldMapping);
    const targetKeySet: Record<string, boolean> = {};
    for (const k of Object.keys(targetFieldMapping)) targetKeySet[k] = true;
    const universalKeys: Record<string, boolean> = { slug: true, title: true };
    const keysToStrip = sourceKeys.filter(k => !targetKeySet[k] && !universalKeys[k]);

    const sourceSlug = path.basename(sourceDir);
    const mergedByLocale: Record<string, Record<string, unknown>> = {};
    const locales = ["en", "es"];
    for (const locale of locales) {
      if (skipLocales.includes(locale)) continue;
      const { data } = this.loadMergedContent(sourceType, sourceSlug, locale);
      if (data) {
        mergedByLocale[locale] = data;
      }
    }

    if (!fs.existsSync(targetDir)) {
      fs.mkdirSync(targetDir, { recursive: true });
    }

    const copiedFiles: string[] = [];
    const strippedFields: string[] = [...keysToStrip];
    const clearedFields: ClearedField[] = [];
    let replacedVars = 0;

    const absSourceDir = path.isAbsolute(sourceDir) ? sourceDir : path.join(process.cwd(), sourceDir);
    if (!fs.existsSync(absSourceDir)) {
      return { copiedFiles, strippedFields, replacedVars, clearedFields };
    }

    const sourceFiles = fs.readdirSync(absSourceDir).filter(f => f.endsWith(".yml") || f.endsWith(".yaml"));

    // First pass: parse all files, strip IDs, apply slug/title — collect for regeneration
    const parsedFiles: Array<{ file: string; parsed: Record<string, unknown> }> = [];

    for (const file of sourceFiles) {
      if (
        file === COMMON_TEMPLATE_BASENAME ||
        file === LEGACY_COMMON_SINGLE_BASENAME ||
        isSharedTemplateBasename(file)
      ) continue;

      const fileLocale = file.replace(/\.(yml|yaml)$/, "");
      if (fileLocale !== "_common" && skipLocales.includes(fileLocale)) continue;

      const sourceFilePath = path.join(absSourceDir, file);
      let raw = fs.readFileSync(sourceFilePath, "utf-8");

      const locale = fileLocale === "_common" ? "en" : fileLocale;
      const mergedData = mergedByLocale[locale] || mergedByLocale["en"] || {};

      const varResult = this.replaceTemplateVars(raw, mergedData, sourceFieldMapping);
      raw = varResult.content;
      replacedVars += varResult.count;

      const parsed = this.safeYamlLoad(raw);
      if (parsed) {
        for (const key of keysToStrip) {
          delete parsed[key];
        }

        delete parsed.redirects;
        if (parsed.meta && typeof parsed.meta === "object") {
          delete (parsed.meta as Record<string, unknown>).redirects;
        }

        this.stripSectionIds(parsed);

        if (fileLocale === "_common") {
          parsed.slug = Object.values(newSlugs).find(Boolean) || path.basename(targetDir);
          parsed.title = title;
          delete parsed.funnel;
          for (const targetKey of Object.keys(targetFieldMapping)) {
            if (!parsed[targetKey] && !sourceKeys.includes(targetKey)) {
              if (targetKey === "locale") {
                const activeLocales = locales.filter(l => !skipLocales.includes(l));
                parsed.locale = activeLocales[0] || "en";
              }
            }
          }
        } else if (newSlugs[fileLocale as keyof typeof newSlugs]) {
          parsed.slug = newSlugs[fileLocale as keyof typeof newSlugs];
          parsed.title = localeTitles?.[fileLocale] ?? title;
        }

        parsedFiles.push({ file, parsed });
      }
    }

    const fieldEditorsByType = loadAllFieldEditors();
    for (const { file, parsed } of parsedFiles) {
      clearedFields.push(
        ...wipeDocumentSectionsOnDuplicate(parsed, fieldEditorsByType, { file }),
      );
    }

    const allParsed = parsedFiles.map(f => f.parsed);
    const { objs: regenerated } = regenerateSectionIds(allParsed);

    const absTargetDir = path.isAbsolute(targetDir) ? targetDir : path.join(process.cwd(), targetDir);
    if (!fs.existsSync(absTargetDir)) {
      fs.mkdirSync(absTargetDir, { recursive: true });
    }
    for (let i = 0; i < parsedFiles.length; i++) {
      const { file } = parsedFiles[i];
      const outputPath = path.join(absTargetDir, file);
      fs.writeFileSync(
        outputPath,
        dumpContentYaml(regenerated[i], { lineWidth: 120, noRefs: true, sortKeys: false }, outputPath),
        "utf-8",
      );
      copiedFiles.push(file);
    }

    return { copiedFiles, strippedFields, replacedVars, clearedFields };
  }

  private replaceTemplateVars(
    content: string,
    mergedData: Record<string, unknown>,
    fieldMapping: Record<string, string>
  ): { content: string; count: number } {
    let count = 0;

    const dynamicEntriesRegex = /dynamic_entries\s*:[\s\S]*?item_template\s*:[\s\S]*?(?=\n\S|\n\s*-\s+type\s*:|\s*$)/g;
    const dynamicRanges: { start: number; end: number }[] = [];
    let dynMatch: RegExpExecArray | null;
    while ((dynMatch = dynamicEntriesRegex.exec(content)) !== null) {
      dynamicRanges.push({ start: dynMatch.index, end: dynMatch.index + dynMatch[0].length });
    }

    const isInDynamicRange = (pos: number): boolean => {
      for (const range of dynamicRanges) {
        if (pos >= range.start && pos < range.end) return true;
      }
      return false;
    };

    const singleVarRegex = /\{\{\s*single\.([a-zA-Z_][a-zA-Z0-9_]*)\s*(?:\|\s*([^}]*))?\s*\}\}/g;
    let result = "";
    let lastIndex = 0;
    let varMatch: RegExpExecArray | null;

    while ((varMatch = singleVarRegex.exec(content)) !== null) {
      if (isInDynamicRange(varMatch.index)) continue;

      const fieldName = varMatch[1];
      const fallback = varMatch[2]?.trim();

      let replacement: string | undefined;
      if (fallback !== undefined && fallback !== "") {
        replacement = fallback;
      } else {
        const mappedKey = fieldMapping[fieldName] || fieldName;
        const value = this.extractDotPathValue(mergedData, mappedKey);
        if (value !== undefined && value !== null) {
          replacement = String(value);
        }
      }

      if (replacement !== undefined) {
        result += content.slice(lastIndex, varMatch.index) + replacement;
        lastIndex = varMatch.index + varMatch[0].length;
        count++;
      }
    }

    result += content.slice(lastIndex);
    return { content: result, count };
  }

  private extractDotPathValue(obj: Record<string, unknown>, dotPath: string): unknown {
    const parts = dotPath.split(".");
    let current: unknown = obj;
    for (const part of parts) {
      if (current == null || typeof current !== "object") return undefined;
      current = (current as Record<string, unknown>)[part];
    }
    return current;
  }

  removeAllVariantSectionsFromPages(
    componentType: string,
    variantName: string,
    dryRun = false
  ): Array<{
    contentType: string;
    slug: string;
    locale: string;
    filePath: string;
    removedCount: number;
    removedSectionIds: string[];
  }> {
    this.ensureInitialized();

    const normalizeV = (v: string) => v.toLowerCase().replace(/[-_\s]/g, "");
    const normalizedTarget = normalizeV(variantName);

    const results: Array<{
      contentType: string;
      slug: string;
      locale: string;
      filePath: string;
      removedCount: number;
      removedSectionIds: string[];
    }> = [];

    if (dryRun) {
      // For impact preview: use loadMergedContent per locale so inherited _common.yml
      // sections are reported under real page paths (/en/slug, /es/slug) not /_common/slug
      for (const entry of this.entries) {
        for (const locale of entry.locales) {
          const { data } = this.loadMergedContent(entry.contentType, entry.slug, locale);
          if (!data || !Array.isArray(data.sections)) continue;
          const sections = data.sections as Record<string, unknown>[];
          const matching = sections.filter((s) => {
            const sType = s.type as string | undefined;
            const sVariant = s.variant as string | undefined;
            return sType === componentType && sVariant && normalizeV(sVariant) === normalizedTarget;
          });
          if (matching.length === 0) continue;
          results.push({
            contentType: entry.contentType,
            slug: entry.slug,
            locale,
            filePath: `${entry.directory}/${locale}.yml`,
            removedCount: matching.length,
            removedSectionIds: matching.map((s) => (s.section_id as string) || "").filter(Boolean),
          });
        }
      }
      return results;
    }

    // Actual deletion: scan and modify underlying files directly
    // (locale files + _common.yml, since _common is not in entry.locales)
    const processFile = (absFilePath: string, entryContentType: string, slug: string) => {
      if (!fs.existsSync(absFilePath)) return;
      try {
        const raw = fs.readFileSync(absFilePath, "utf-8");
        const { escaped, map } = escapeTemplateVars(raw);
        const parsed = yaml.load(escaped) as Record<string, unknown>;
        if (!parsed || !Array.isArray(parsed.sections)) return;

        const sections = parsed.sections as Record<string, unknown>[];
        const removedIds: string[] = [];
        const kept: Record<string, unknown>[] = [];

        for (const section of sections) {
          const sType = section.type as string | undefined;
          const sVariant = section.variant as string | undefined;
          if (sType === componentType && sVariant && normalizeV(sVariant) === normalizedTarget) {
            removedIds.push((section.section_id as string) || "");
          } else {
            kept.push(section);
          }
        }

        if (removedIds.length === 0) return;

        results.push({
          contentType: entryContentType,
          slug,
          locale: path.basename(absFilePath).replace(/\.(yml|yaml)$/, ""),
          filePath: absFilePath,
          removedCount: removedIds.length,
          removedSectionIds: removedIds.filter(Boolean),
        });

        parsed.sections = kept;
        fs.writeFileSync(
          absFilePath,
          dumpContentYaml(parsed, { lineWidth: 120, noRefs: true, sortKeys: false }, absFilePath),
          "utf-8",
        );
      } catch (e) {
        log.error({ err: e }, `Error processing ${absFilePath}:`);
      }
    };

    for (const entry of this.entries) {
      const entryDir = path.join(process.cwd(), entry.directory);
      for (const locale of entry.locales) {
        processFile(path.join(entryDir, `${locale}.yml`), entry.contentType, entry.slug);
      }
      processFile(path.join(entryDir, "_common.yml"), entry.contentType, entry.slug);
    }

    return results;
  }

  private stripSectionIds(parsed: Record<string, unknown>): void {
    const sections = parsed.sections;
    if (Array.isArray(sections)) {
      for (const section of sections) {
        if (section && typeof section === "object") {
          delete (section as Record<string, unknown>).section_id;
        }
      }
    }
  }

  /** Export entries array for snapshot serialization. */
  exportSnapshotEntries(): ContentEntry[] {
    return structuredClone(this.entries);
  }

  exportSnapshot(generation: number): import("./content-index-snapshot").IndexSnapshot {
    const bySlug: Record<string, ContentEntry[]> = {};
    for (const [k, v] of this.bySlug) bySlug[k] = structuredClone(v);
    const byPath: Record<string, ContentEntry> = {};
    for (const [k, v] of this.byPath) byPath[k] = structuredClone(v);
    const byUrl: Record<string, unknown> = {};
    for (const [k, v] of this.byUrl) byUrl[k] = structuredClone(v);
    const alternateByKey: Record<string, Record<string, string>> = {};
    for (const [k, v] of this.alternateByKey) alternateByKey[k] = { ...v };
    const localeSlugMap: Record<string, string> = {};
    for (const [k, v] of this.localeSlugMap) localeSlugMap[k] = v;
    const imageUsage: Record<string, string[]> = {};
    for (const [k, v] of this.imageUsage) imageUsage[k] = [...v];
    const variableUsage: Record<string, string[]> = {};
    for (const [k, v] of this.variableUsage) variableUsage[k] = [...v];
    const menuUsage: Record<string, unknown[]> = {};
    for (const [k, v] of this.menuUsage) menuUsage[k] = structuredClone(v);
    const seoIndex: Record<string, unknown> = {};
    for (const [k, v] of this.seoIndex) seoIndex[k] = structuredClone(v);
    return {
      generation,
      site: this.contentRootName,
      entries: this.exportSnapshotEntries(),
      bySlug,
      byPath,
      byUrl,
      alternateByKey,
      localeSlugMap,
      imageUsage,
      variableUsage,
      menuUsage,
      seoIndex,
      redirectEntries: structuredClone(this.redirectEntries),
      slowPhaseReady: this.slowPhaseReady,
    };
  }

  /**
   * Atomically swap index maps from a worker-built snapshot.
   * Rejects stale snapshots when latestWriteGeneration > snapshot.generation.
   */
  applySnapshot(
    snapshot: import("./content-index-snapshot").IndexSnapshot,
    latestWriteGeneration: number,
  ): boolean {
    if (latestWriteGeneration > snapshot.generation) return false;
    this.reloadContentTypeConfigs();
    this.slugKeyIndex = null;
    this.refreshPending = false;
    this.entries = structuredClone(snapshot.entries);
    this.bySlug = new Map(Object.entries(snapshot.bySlug));
    this.byPath = new Map(Object.entries(snapshot.byPath));
    this.initialized = true;
    this.byUrl = new Map(
      Object.entries(snapshot.byUrl) as [string, ByUrlEntry][],
    );
    if (snapshot.alternateByKey) {
      this.alternateByKey = new Map(
        Object.entries(snapshot.alternateByKey).map(([key, urls]) => [key, { ...urls }]),
      );
    } else {
      this.alternateByKey = new Map();
      for (const [url, val] of this.byUrl) {
        const locale = val.patternLocale === "default" ? "en" : val.patternLocale;
        const key = `${val.contentType}:${val.slug}`;
        const urls = this.alternateByKey.get(key) ?? {};
        urls[locale] = url;
        this.alternateByKey.set(key, urls);
      }
    }
    this.localeSlugMap = new Map(Object.entries(snapshot.localeSlugMap));
    this.imageUsage = new Map(
      Object.entries(snapshot.imageUsage).map(([k, v]) => [k, new Set(v)]),
    );
    this.variableUsage = new Map(
      Object.entries(snapshot.variableUsage).map(([k, v]) => [k, new Set(v)]),
    );
    this.menuUsage = new Map(
      Object.entries(snapshot.menuUsage) as [
        string,
        { contentType: string; slug: string; source: string; position: "top" | "bottom" }[],
      ][],
    );
    this.seoIndex = new Map(
      Object.entries(snapshot.seoIndex) as [string, SeoEntry][],
    );
    this.redirectEntries = structuredClone(snapshot.redirectEntries);
    this.slowPhaseReady = snapshot.slowPhaseReady;
    this.clearLiveRedirectCache();
    return true;
  }

  /** Drop locale-slug keys that already point at this folder and content type. */
  private forgetLocaleSlugs(contentType: string, folderSlug: string): void {
    for (const [key, value] of this.localeSlugMap) {
      const sep = key.lastIndexOf(":");
      if (sep < 0) continue;
      if (value === folderSlug && key.slice(sep + 1) === contentType) {
        this.localeSlugMap.delete(key);
      }
    }
  }

  /**
   * Re-index a single entry folder after a save (one-folder fast scan, no site scan).
   * If the folder is gone, the previous URLs and locale slugs for it are removed.
   */
  upsertEntry(filePath: string): void {
    this.ensureInitialized();
    const abs = path.isAbsolute(filePath) ? filePath : path.join(process.cwd(), filePath);
    const rel = path.relative(process.cwd(), abs).replace(/\\/g, "/");
    const dirRel = path.dirname(rel).replace(/\\/g, "/");
    const folderName = path.basename(dirRel);

    // Remove prior entry for this directory
    this.slugKeyIndex = null;
    this.entries = this.entries.filter((e) => e.directory !== dirRel);
    for (const [slug, list] of [...this.bySlug]) {
      const filtered = list.filter((e) => e.directory !== dirRel);
      if (filtered.length === 0) this.bySlug.delete(slug);
      else this.bySlug.set(slug, filtered);
    }
    this.byPath.delete(dirRel);
    for (const [url, val] of [...this.byUrl]) {
      if (val.entry?.directory === dirRel) {
        this.byUrl.delete(url);
        this.alternateByKey.delete(`${val.contentType}:${val.slug}`);
      }
    }

    const parts = dirRel.split("/");
    if (parts.length < 3) return;
    const contentType = this.normalizeType(parts[parts.length - 2]!);
    this.forgetLocaleSlugs(contentType, folderName);
    const folderPath = path.join(process.cwd(), dirRel);
    if (!fs.existsSync(folderPath)) return;

    const files = fs.readdirSync(folderPath).filter((f) => f.endsWith(".yml") || f.endsWith(".yaml"));
    if (files.length === 0) return;

    const slug = this.extractSlug(folderPath, folderName, files);
    const locales = this.extractLocales(files, contentType);
    if (locales.length === 0) return;

    let title: string | undefined;
    for (const candidate of ["_common.yml", "_common.yaml", "en.yml", "en.yaml"]) {
      if (files.includes(candidate)) {
        try {
          const raw = fs.readFileSync(path.join(folderPath, candidate), "utf-8");
          const m = raw.match(/^(?:title|name):\s+["']?([^"'\n#]+)["']?/m);
          if (m) title = m[1].trim();
        } catch {}
        break;
      }
    }

    const declared = this.readDeclaredSlugs(folderPath, files);
    this.rememberDeclaredSlugs(contentType, slug, declared);

    const entry: ContentEntry = { slug, contentType, directory: dirRel, files, locales, title, slugs: declared };
    this.entries.push(entry);
    const existing = this.bySlug.get(slug) || [];
    existing.push(entry);
    this.bySlug.set(slug, existing);
    this.byPath.set(dirRel, entry);

    this.indexYamlEntryUrls(entry);
  }
}

export { stripNullValues };

/**
 * Default singleton instance — used by code that hasn't migrated to per-site
 * routing yet. Reads contentRoot from CONTENT_FOLDER env var (default: "4geeks-com").
 */
export const contentIndex = new ContentIndex();
