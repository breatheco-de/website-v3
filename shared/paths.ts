/**
 * PACKAGE_ROOT = Weblify engine (server, client, shared, dist).
 * PROJECT_ROOT = site project (sites.yml, site_*, .env, data, .cache, .local).
 *
 * When developing or deploying a full monorepo/release checkout, both resolve
 * to the same directory (cwd). When running as `npx caxton-cms`, PACKAGE_ROOT is
 * the installed package and PROJECT_ROOT is the user's cwd.
 */

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

let cachedPackageRoot: string | null = null;
let cachedProjectRoot: string | null = null;

/**
 * Absolute path to the Weblify engine install / monorepo root.
 * Override with WEBLIFY_PACKAGE_ROOT.
 */
export function getPackageRoot(): string {
  if (process.env.WEBLIFY_PACKAGE_ROOT?.trim()) {
    return path.resolve(process.env.WEBLIFY_PACKAGE_ROOT.trim());
  }
  if (cachedPackageRoot) return cachedPackageRoot;
  // This file lives at <package>/shared/paths.ts
  cachedPackageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  return cachedPackageRoot;
}

/**
 * Absolute path to the site project (sites.yml, site_*, data, …).
 * Override with WEBLIFY_PROJECT_ROOT; default process.cwd().
 */
export function getProjectRoot(): string {
  if (process.env.WEBLIFY_PROJECT_ROOT?.trim()) {
    return path.resolve(process.env.WEBLIFY_PROJECT_ROOT.trim());
  }
  if (cachedProjectRoot) return cachedProjectRoot;
  cachedProjectRoot = process.cwd();
  return cachedProjectRoot;
}

/** Test helper / CLI: reset caches after chdir. */
export function resetPathCaches(): void {
  cachedPackageRoot = null;
  cachedProjectRoot = null;
}

export function setProjectRootForTests(root: string | null): void {
  cachedProjectRoot = root ? path.resolve(root) : null;
}

export function projectPath(...segments: string[]): string {
  return path.join(getProjectRoot(), ...segments);
}

/**
 * Site folder name relative to PROJECT_ROOT (e.g. `site_4geeks-com`).
 * Use this instead of `path.relative(process.cwd(), contentRoot)` — on VPS
 * deploys cwd is the realpath release while content lives under the `current`
 * symlink, and mixing them yields a broken `../../current/site_…` path.
 */
export function toContentRootName(contentRoot: string): string {
  const abs = path.isAbsolute(contentRoot)
    ? contentRoot
    : path.join(getProjectRoot(), contentRoot);
  const rel = path.relative(getProjectRoot(), abs);
  if (!rel || rel === ".") return path.basename(abs);
  // Escape-hatch when cwd realpath ≠ current symlink (migrations UI used to pass this as MIGRATION_SITE).
  if (rel.startsWith("..") || path.isAbsolute(rel)) return path.basename(abs);
  return rel.split(path.sep).join("/");
}

/** Match MIGRATION_SITE / currentSite to a registered site folder (tolerates legacy `../../current/site_*`). */
export function sameContentRootName(a: string, b: string): boolean {
  const norm = (s: string) => path.basename(String(s || "").replace(/\\/g, "/").replace(/\/+$/, ""));
  return Boolean(norm(a)) && norm(a) === norm(b);
}

export function packagePath(...segments: string[]): string {
  return path.join(getPackageRoot(), ...segments);
}

export function isProductionMode(argv: string[] = process.argv): boolean {
  if (process.env.NODE_ENV === "production") return true;
  if (process.env.WEBLIFY_MODE?.trim().toLowerCase() === "production") return true;
  if (argv.includes("--production")) return true;
  return false;
}

export function projectHasSitesYml(root: string = getProjectRoot()): boolean {
  return fs.existsSync(path.join(root, "sites.yml"));
}
