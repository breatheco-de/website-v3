/**
 * Irreversible first-admin bootstrap seal (local disk, single-node).
 * After seal, network mint / GitHub auto-admin must not reopen without break-glass.
 */

import fs from "fs";
import path from "path";
import { getProjectRoot } from "@shared/paths";
import { shredConnectionToken } from "@shared/connection-token";
import { child } from "./logger";
import * as userStore from "./user-store";

const log = child({ module: "bootstrap-seal" });

export const BOOTSTRAP_SEAL_FILE = "bootstrap-sealed";

export type BootstrapSealReason =
  | "ui-bootstrap"
  | "github-first-admin"
  | "existing-admin"
  | "test";

function sealPath(projectRoot: string = getProjectRoot()): string {
  return path.join(projectRoot, ".local", BOOTSTRAP_SEAL_FILE);
}

export function isBootstrapSealed(projectRoot: string = getProjectRoot()): boolean {
  try {
    return fs.existsSync(sealPath(projectRoot));
  } catch {
    return false;
  }
}

/**
 * Bootstrap mint / first-admin auto-admit is open only when there is no seal
 * and no user_admin yet.
 */
export function isBootstrapOpen(projectRoot: string = getProjectRoot()): boolean {
  if (isBootstrapSealed(projectRoot)) return false;
  return userStore.needsBootstrapAdmin();
}

function writeSealFile(
  reason: BootstrapSealReason,
  projectRoot: string,
): void {
  const dir = path.join(projectRoot, ".local");
  fs.mkdirSync(dir, { recursive: true });
  const body = `${new Date().toISOString()}\nreason=${reason}\n`;
  fs.writeFileSync(sealPath(projectRoot), body, { mode: 0o600 });
}

/** Write seal and shred connection-token material (UI / GitHub first-admin success). */
export function sealBootstrap(
  reason: BootstrapSealReason,
  projectRoot: string = getProjectRoot(),
): void {
  writeSealFile(reason, projectRoot);
  shredConnectionToken(projectRoot);
}

/**
 * Heal sealed-but-empty installs (false seal from wrong staff path, wiped users).
 * Returns true when a seal file was removed.
 */
export function clearBootstrapSealIfNoAdmin(
  projectRoot: string = getProjectRoot(),
): boolean {
  if (!isBootstrapSealed(projectRoot)) return false;
  if (!userStore.needsBootstrapAdmin()) return false;
  try {
    fs.unlinkSync(sealPath(projectRoot));
    log.warn(
      { projectRoot },
      "Removed bootstrap seal: sealed install has no user_admin (reopening first-admin claim)",
    );
    return true;
  } catch (err) {
    log.warn({ err, projectRoot }, "Failed to clear bootstrap seal for empty admin list");
    return false;
  }
}

/**
 * Existing installs already have an admin but no seal file — write seal so
 * deleting the last admin cannot reopen public mint. Does not shred an
 * existing local connection token (dev MCP).
 */
export function ensureBootstrapSealForExistingAdmins(
  projectRoot: string = getProjectRoot(),
): void {
  if (isBootstrapSealed(projectRoot)) return;
  if (userStore.needsBootstrapAdmin()) return;
  writeSealFile("existing-admin", projectRoot);
}

let lock: Promise<void> = Promise.resolve();

/** Serialize UI mint and GitHub first-admin so only one path can seal. */
export async function withBootstrapLock<T>(fn: () => Promise<T> | T): Promise<T> {
  let release!: () => void;
  const prev = lock;
  lock = new Promise<void>((r) => {
    release = r;
  });
  await prev;
  try {
    return await fn();
  } finally {
    release();
  }
}
