/**
 * Detect Marketplace / private Droplet atomic layout (/opt/caxton/current → releases/<ver>).
 */

import fs from "fs";
import path from "path";
import { getProjectRoot } from "@shared/paths";

export const DEFAULT_CAXTON_HOME = "/opt/caxton";

export function isMarketplaceInstall(): boolean {
  return process.env.CAXTON_MARKETPLACE?.trim() === "1";
}

/** Prefer explicit home; else project root when marketplace. */
export function getCaxtonHome(): string {
  const env = process.env.CAXTON_HOME?.trim();
  if (env) return path.resolve(env);
  if (isMarketplaceInstall()) return DEFAULT_CAXTON_HOME;
  return getProjectRoot();
}

export type CaxtonLayoutInfo = {
  marketplace: boolean;
  /** True when current symlink exists under caxton home (update-capable). */
  layoutSupported: boolean;
  caxtonHome: string;
  currentPath: string | null;
  runningVersion: string | null;
  previousVersion: string | null;
  releaseDirs: string[];
};

export function readVersionFile(dir: string): string | null {
  try {
    const p = path.join(dir, "CAXTON_VERSION");
    if (!fs.existsSync(p)) return null;
    const v = fs.readFileSync(p, "utf-8").trim();
    return v || null;
  } catch {
    return null;
  }
}

export function inspectCaxtonLayout(home: string = getCaxtonHome()): CaxtonLayoutInfo {
  const marketplace = isMarketplaceInstall();
  const currentLink = path.join(home, "current");
  let layoutSupported = false;
  let currentPath: string | null = null;
  let runningVersion: string | null = null;
  let previousVersion: string | null = null;
  const releaseDirs: string[] = [];

  try {
    if (fs.existsSync(currentLink)) {
      const st = fs.lstatSync(currentLink);
      if (st.isSymbolicLink() || st.isDirectory()) {
        layoutSupported = st.isSymbolicLink();
        currentPath = fs.realpathSync(currentLink);
        runningVersion =
          readVersionFile(currentPath) ||
          readVersionFile(home) ||
          path.basename(currentPath);
      }
    }
  } catch {
    layoutSupported = false;
  }

  const releasesRoot = path.join(home, "releases");
  try {
    if (fs.existsSync(releasesRoot)) {
      for (const name of fs.readdirSync(releasesRoot)) {
        const full = path.join(releasesRoot, name);
        if (fs.statSync(full).isDirectory()) releaseDirs.push(name);
      }
      releaseDirs.sort();
      if (runningVersion) {
        const others = releaseDirs.filter((v) => v !== runningVersion);
        previousVersion = others.length ? others[others.length - 1]! : null;
      }
    }
  } catch {
    /* ignore */
  }

  // Flat marketplace install: env set but no current symlink
  if (marketplace && !layoutSupported) {
    runningVersion = readVersionFile(home) || runningVersion;
  }

  return {
    marketplace,
    layoutSupported: marketplace && layoutSupported,
    caxtonHome: home,
    currentPath,
    runningVersion,
    previousVersion,
    releaseDirs,
  };
}
