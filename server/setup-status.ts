/**
 * WordPress-style install checklist — single source of truth for UI, CLI, and MCP.
 * Machine first-boot may create provisional sites.yml + empty scaffold; humans fill
 * mandatory fields (admin, site name, host key). Partial answers persist under .local/.
 */

import fs from "fs";
import path from "path";
import yaml from "js-yaml";
import { getProjectRoot } from "@shared/paths";
import { isBootstrapOpen, isBootstrapSealed, sealBootstrap } from "./bootstrap-seal";
import { ensureSiteScaffold } from "./site-scaffold";
import { readSitesYmlLocal, saveSitesYml, renameSiteDomain } from "./sites-yml-store";
import { resetSiteConfigs, getSiteConfigs } from "./site-config";
import { resetSiteContextMap } from "./site-manager";
import * as userStore from "./user-store";
import { child } from "./logger";

const log = child({ module: "setup-status" });

function isMarketplaceEnv(): boolean {
  return process.env.CAXTON_MARKETPLACE?.trim() === "1";
}

/** Quote IPv4 keys so YAML 1.1 does not treat them as numbers. */
function yamlHostKey(host: string): string {
  const h = host.trim();
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h)) return `"${h}"`;
  return h;
}

export const SETUP_ANSWERS_FILE = "setup-answers.json";

export type SetupMandatoryId = "admin" | "site_name" | "host_key";

export interface SetupAnswers {
  siteName?: string;
  /** sites.yml domain key — localhost, Droplet IP, or real domain */
  hostKey?: string;
  contentFolder?: string;
  /** Human confirmed host (including “keep IP / localhost for now”) */
  hostConfirmed?: boolean;
  updatedAt?: string;
}

export interface SetupStatus {
  incomplete: boolean;
  missing: SetupMandatoryId[];
  bootstrapOpen: boolean;
  bootstrapSealed: boolean;
  hasAdmin: boolean;
  siteName: string | null;
  hostKey: string | null;
  hostConfirmed: boolean;
  contentFolder: string;
  suggestedHost: string;
  marketplace: boolean;
  previewHomePath: string;
}

function answersPath(projectRoot: string): string {
  return path.join(projectRoot, ".local", SETUP_ANSWERS_FILE);
}

export function readSetupAnswers(projectRoot: string = getProjectRoot()): SetupAnswers {
  try {
    const p = answersPath(projectRoot);
    if (!fs.existsSync(p)) return {};
    const raw = JSON.parse(fs.readFileSync(p, "utf-8")) as SetupAnswers;
    return raw && typeof raw === "object" ? raw : {};
  } catch {
    return {};
  }
}

export function writeSetupAnswers(
  patch: SetupAnswers,
  projectRoot: string = getProjectRoot(),
): SetupAnswers {
  const prev = readSetupAnswers(projectRoot);
  const next: SetupAnswers = {
    ...prev,
    ...Object.fromEntries(
      Object.entries(patch).filter(([, v]) => v !== undefined),
    ),
    updatedAt: new Date().toISOString(),
  };
  const dir = path.join(projectRoot, ".local");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(answersPath(projectRoot), JSON.stringify(next, null, 2) + "\n", {
    mode: 0o600,
  });
  return next;
}

function firstSitesYmlDomain(projectRoot: string): { domain: string; contentFolder: string } | null {
  try {
    const filePath = path.join(projectRoot, "sites.yml");
    if (!fs.existsSync(filePath)) return null;
    const parsed = yaml.load(fs.readFileSync(filePath, "utf-8")) as Record<string, unknown> | null;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    for (const [key, val] of Object.entries(parsed)) {
      if (key === "bucket_name") continue;
      if (!val || typeof val !== "object" || Array.isArray(val)) continue;
      const folder = (val as { content_folder?: string }).content_folder;
      if (typeof folder === "string" && folder.trim()) {
        return { domain: key, contentFolder: folder.trim() };
      }
    }
  } catch {
    /* ignore */
  }
  return null;
}

function readBrandTitle(contentFolder: string, projectRoot: string): string | null {
  try {
    const p = path.join(projectRoot, contentFolder, "variables.yml");
    if (!fs.existsSync(p)) return null;
    const parsed = yaml.load(fs.readFileSync(p, "utf-8")) as Record<string, unknown> | null;
    const block = parsed?.["brand.title"];
    if (block && typeof block === "object" && !Array.isArray(block)) {
      const d = (block as { default?: unknown }).default;
      if (typeof d === "string" && d.trim()) return d.trim();
    }
  } catch {
    /* ignore */
  }
  return null;
}

function writeBrandTitle(contentFolder: string, title: string, projectRoot: string): void {
  const p = path.join(projectRoot, contentFolder, "variables.yml");
  let doc: Record<string, unknown> = {};
  try {
    if (fs.existsSync(p)) {
      const parsed = yaml.load(fs.readFileSync(p, "utf-8"));
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        doc = parsed as Record<string, unknown>;
      }
    }
  } catch {
    doc = {};
  }
  doc["brand.title"] = { default: title };
  if (!doc["brand.logo"]) doc["brand.logo"] = { default: "" };
  if (!doc["brand.logo_dark"]) doc["brand.logo_dark"] = { default: "" };
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, yaml.dump(doc, { lineWidth: 120 }));
}

/** Suggested host: Marketplace → SITE_URL host or metadata IP; local → localhost */
export function suggestedSetupHost(): string {
  const siteUrl = (process.env.SITE_URL || "").trim();
  if (siteUrl) {
    try {
      const u = new URL(siteUrl.includes("://") ? siteUrl : `http://${siteUrl}`);
      if (u.hostname) return u.hostname;
    } catch {
      /* ignore */
    }
  }
  if (isMarketplaceEnv()) return "127.0.0.1";
  return "localhost";
}

export function defaultContentFolder(projectRoot: string = getProjectRoot()): string {
  const answers = readSetupAnswers(projectRoot);
  if (answers.contentFolder?.trim()) return answers.contentFolder.trim();
  const fromYml = firstSitesYmlDomain(projectRoot);
  if (fromYml) return fromYml.contentFolder;
  return "site_default";
}

export function getSetupStatus(projectRoot: string = getProjectRoot()): SetupStatus {
  const answers = readSetupAnswers(projectRoot);
  const hasAdmin = !userStore.needsBootstrapAdmin();
  const fromYml = firstSitesYmlDomain(projectRoot);
  const contentFolder = defaultContentFolder(projectRoot);
  const brandTitle = readBrandTitle(contentFolder, projectRoot);
  const siteName =
    (answers.siteName?.trim() || null) ??
    (brandTitle && brandTitle !== "My site" ? brandTitle : null);
  const hostKey = answers.hostKey?.trim() || fromYml?.domain || null;
  // Provisional Marketplace first-boot writes hostKey without confirmation — only an
  // explicit answers.hostConfirmed (or a mature/sealed install) counts as done.
  // Mature VPS / production sites never ran the WordPress-style wizard, so they have
  // sites.yml + admin (often sealed) but no .local/setup-answers.json. Without this
  // grandfather, MCP mutates falsely block forever with missing=["host_key"].
  const hostConfirmedExplicit = answers.hostConfirmed === true;
  const hostConfirmedMature =
    Boolean(hostKey) &&
    (isBootstrapSealed(projectRoot) || (hasAdmin && !isMarketplaceEnv()));
  const hostConfirmed = hostConfirmedExplicit || hostConfirmedMature;

  const missing: SetupMandatoryId[] = [];
  if (!hasAdmin) missing.push("admin");
  if (!siteName) missing.push("site_name");
  if (!hostKey || !hostConfirmed) missing.push("host_key");

  return {
    incomplete: missing.length > 0,
    missing,
    bootstrapOpen: isBootstrapOpen(projectRoot),
    bootstrapSealed: isBootstrapSealed(projectRoot),
    hasAdmin,
    siteName,
    hostKey,
    hostConfirmed,
    contentFolder,
    suggestedHost: suggestedSetupHost(),
    marketplace: isMarketplaceEnv(),
    previewHomePath: "/en",
  };
}

export function isSetupIncomplete(projectRoot: string = getProjectRoot()): boolean {
  return getSetupStatus(projectRoot).incomplete;
}

/**
 * Ensure provisional sites.yml + empty scaffold exist (Marketplace first-boot / repair).
 */
export function ensureProvisionalSite(opts: {
  hostKey: string;
  contentFolder?: string;
  displayName?: string;
  projectRoot?: string;
}): void {
  const projectRoot = opts.projectRoot ?? getProjectRoot();
  const contentFolder = opts.contentFolder ?? "site_default";
  const displayName = opts.displayName ?? "My site";
  const prev = process.cwd();
  try {
    process.chdir(projectRoot);
    ensureSiteScaffold({
      contentFolder,
      displayName,
      includeSampleContent: false,
    });
  } finally {
    process.chdir(prev);
  }

  const existing = firstSitesYmlDomain(projectRoot);
  if (!existing) {
    const body = `# Provisional — finish setup in the UI, CLI, or MCP (host may stay as localhost/IP)\n${yamlHostKey(opts.hostKey)}:\n  content_folder: ${contentFolder}\n`;
    // write via cwd-relative store — temporarily chdir
    const cwd = process.cwd();
    try {
      process.chdir(projectRoot);
      saveSitesYml(body);
      resetSiteConfigs();
      resetSiteContextMap();
    } finally {
      process.chdir(cwd);
    }
  }

  writeSetupAnswers(
    {
      contentFolder,
      // Record provisional host for suggestions; do not mark hostConfirmed.
      hostKey: existing?.domain ?? opts.hostKey,
      hostConfirmed: false,
    },
    projectRoot,
  );
}

export type ApplySetupResult =
  | { ok: true; status: SetupStatus; sealed: boolean }
  | { ok: false; code: string; error: string; status: number };

/**
 * Persist partial or full setup answers; update sites.yml / brand when provided.
 * Does not create the first admin — call bootstrap-admin for that.
 * Seals bootstrap only when the caller asks and mandatory set is complete.
 */
export function applySetupAnswers(opts: {
  siteName?: string;
  hostKey?: string;
  /** When true, treat hostKey (or current) as confirmed */
  confirmHost?: boolean;
  contentFolder?: string;
  sealIfComplete?: boolean;
  sealReason?: "ui-bootstrap" | "github-first-admin" | "existing-admin" | "test";
  projectRoot?: string;
}): ApplySetupResult {
  const projectRoot = opts.projectRoot ?? getProjectRoot();
  const patch: SetupAnswers = {};
  if (typeof opts.siteName === "string" && opts.siteName.trim()) {
    patch.siteName = opts.siteName.trim();
  }
  if (typeof opts.hostKey === "string" && opts.hostKey.trim()) {
    patch.hostKey = opts.hostKey.trim().toLowerCase();
    patch.hostConfirmed = true;
  } else if (opts.confirmHost) {
    const cur = getSetupStatus(projectRoot);
    const host = cur.hostKey || cur.suggestedHost;
    patch.hostKey = host;
    patch.hostConfirmed = true;
  }
  if (typeof opts.contentFolder === "string" && opts.contentFolder.trim()) {
    patch.contentFolder = opts.contentFolder.trim();
  }

  const answers = writeSetupAnswers(patch, projectRoot);
  const contentFolder = answers.contentFolder || defaultContentFolder(projectRoot);
  const hostKey = answers.hostKey || suggestedSetupHost();

  const prevCwd = process.cwd();
  try {
    process.chdir(projectRoot);
    ensureSiteScaffold({
      contentFolder,
      displayName: answers.siteName || "My site",
      includeSampleContent: false,
    });

    const existing = firstSitesYmlDomain(projectRoot);
    if (!existing) {
      saveSitesYml(
        `# Written by Caxton setup\n${yamlHostKey(hostKey)}:\n  content_folder: ${contentFolder}\n`,
      );
    } else if (answers.hostKey && existing.domain !== answers.hostKey) {
      try {
        renameSiteDomain(existing.domain, answers.hostKey);
      } catch (err) {
        log.warn({ err }, "[SetupStatus] renameSiteDomain failed; rewriting sites.yml");
        saveSitesYml(
          `# Written by Caxton setup\n${yamlHostKey(answers.hostKey)}:\n  content_folder: ${existing.contentFolder || contentFolder}\n`,
        );
      }
    } else if (!readSitesYmlLocal()) {
      saveSitesYml(
        `# Written by Caxton setup\n${yamlHostKey(hostKey)}:\n  content_folder: ${contentFolder}\n`,
      );
    }

    if (answers.siteName) {
      writeBrandTitle(contentFolder, answers.siteName, projectRoot);
    }

    resetSiteConfigs();
    resetSiteContextMap();
  } finally {
    process.chdir(prevCwd);
  }

  const status = getSetupStatus(projectRoot);
  let sealed = false;
  if (opts.sealIfComplete && !status.incomplete) {
    if (!isBootstrapSealed(projectRoot)) {
      sealBootstrap(opts.sealReason ?? "ui-bootstrap", projectRoot);
      sealed = true;
    } else {
      sealed = true;
    }
  }

  return { ok: true, status: getSetupStatus(projectRoot), sealed };
}

/** CLI / Packer helper: print JSON status */
export function setupStatusForApi(projectRoot: string = getProjectRoot()): SetupStatus & {
  answers: SetupAnswers;
} {
  return {
    ...getSetupStatus(projectRoot),
    answers: readSetupAnswers(projectRoot),
  };
}

/** Soft check used when sites.yml parse would throw — avoid crashing status. */
export function tryListSiteFolders(projectRoot: string = getProjectRoot()): string[] {
  try {
    return getSiteConfigs().map((s) => s.contentFolder);
  } catch {
    return [];
  }
}
