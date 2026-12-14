/**
 * Path traversal guard for GitHub sync helpers that join user-supplied paths
 * under process.cwd() (file-status, pull-file, commit-file).
 */
import * as path from "path";
import { getSiteConfigs } from "./site-config";

function posixRel(filePath: string): string {
  return filePath.replace(/\\/g, "/");
}

function contentFolderAbs(contentFolder: string): string {
  return path.isAbsolute(contentFolder)
    ? path.resolve(contentFolder)
    : path.resolve(process.cwd(), contentFolder);
}

/**
 * True when filePath is a relative path that resolves under at least one
 * configured sites.yml contentFolder.
 */
export function isSafeContentPath(filePath: string): boolean {
  if (typeof filePath !== "string" || !filePath.trim()) return false;
  if (filePath.includes("\0")) return false;
  if (path.isAbsolute(filePath)) return false;

  const normalized = posixRel(path.normalize(filePath));
  if (!normalized || normalized === "." || normalized.includes("\0")) return false;
  if (normalized.split("/").includes("..")) return false;
  if (normalized.startsWith("../") || normalized === "..") return false;

  const resolved = path.resolve(process.cwd(), normalized);
  for (const site of getSiteConfigs()) {
    const folder = posixRel(
      path.isAbsolute(site.contentFolder)
        ? path.relative(process.cwd(), site.contentFolder) || site.contentFolder
        : site.contentFolder,
    ).replace(/\/$/, "");
    if (!folder) continue;
    if (normalized !== folder && !normalized.startsWith(`${folder}/`)) continue;

    const root = contentFolderAbs(site.contentFolder);
    if (resolved === root || resolved.startsWith(root + path.sep)) return true;
  }
  return false;
}

export class UnsafeContentPathError extends Error {
  readonly statusCode = 403;
  constructor(message = "Access denied: path is outside site content folders") {
    super(message);
    this.name = "UnsafeContentPathError";
  }
}

export function assertSafeContentPath(filePath: string): void {
  if (!isSafeContentPath(filePath)) {
    throw new UnsafeContentPathError();
  }
}
