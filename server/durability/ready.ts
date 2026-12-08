/**
 * Hydrate gate when Backup open work to cloud is on.
 */

import {
  DURABILITY_LIMITATION_ROWS,
  SURVIVE_REDEPLOY_BACKUP_BEHIND_SUMMARY,
  SURVIVE_REDEPLOY_OFF_SUMMARY,
  type DurabilityLimitationRow,
} from "@shared/durability-limitations";
import { isSurviveRedeploysActive, isSurviveRedeploysEnabled } from "./config";
import { isDurabilityBackupBehind } from "./upload-retry";

type SiteGate = {
  hydrated: boolean;
  promise: Promise<void> | null;
  error: string | null;
};

const platform: SiteGate = { hydrated: false, promise: null, error: null };
const bySite = new Map<string, SiteGate>();

function siteGate(site: string): SiteGate {
  let g = bySite.get(site);
  if (!g) {
    g = { hydrated: false, promise: null, error: null };
    bySite.set(site, g);
  }
  return g;
}

export type DurabilityStatusPayload = {
  survive_redeploys: boolean;
  active: boolean;
  hydrated: boolean;
  backup_behind: boolean;
  limitations: DurabilityLimitationRow[];
  summary: string | null;
  error: string | null;
};

export function getDurabilityStatus(site?: string): DurabilityStatusPayload {
  const enabled = isSurviveRedeploysEnabled();
  const active = isSurviveRedeploysActive();
  const gate = site ? siteGate(site) : platform;
  const behind = isDurabilityBackupBehind();
  let summary: string | null = null;
  if (!enabled) summary = SURVIVE_REDEPLOY_OFF_SUMMARY;
  else if (behind) summary = SURVIVE_REDEPLOY_BACKUP_BEHIND_SUMMARY;
  else if (active && !gate.hydrated) summary = "Restoring open work from cloud storage…";
  else if (gate.error) summary = gate.error;

  const allSitesHydrated =
    !active ||
    (platform.hydrated &&
      (bySite.size === 0 || Array.from(bySite.values()).every((g) => g.hydrated)));

  return {
    survive_redeploys: enabled,
    active,
    hydrated: site ? !active || gate.hydrated : allSitesHydrated,
    backup_behind: behind,
    limitations: DURABILITY_LIMITATION_ROWS,
    summary,
    error: gate.error,
  };
}

export function markPlatformDurabilityHydrated(): void {
  platform.hydrated = true;
  platform.error = null;
}

export function markSiteDurabilityHydrated(site: string): void {
  const g = siteGate(site);
  g.hydrated = true;
  g.error = null;
}

export function markSiteDurabilityHydrateFailed(site: string, message: string): void {
  const g = siteGate(site);
  // Allow local writes after hydrate error; status still surfaces the failure.
  g.hydrated = true;
  g.error = message;
}

export function isSiteDurabilityHydrated(site: string): boolean {
  if (!isSurviveRedeploysActive()) return true;
  return siteGate(site).hydrated;
}

export function isPlatformDurabilityHydrated(): boolean {
  if (!isSurviveRedeploysActive()) return true;
  return platform.hydrated;
}

export async function awaitDurabilityReady(site?: string): Promise<void> {
  if (!isSurviveRedeploysActive()) return;
  if (site) {
    const g = siteGate(site);
    if (g.hydrated) return;
    if (g.promise) await g.promise;
    return;
  }
  if (platform.hydrated) return;
  if (platform.promise) await platform.promise;
}

export function setSiteHydratePromise(site: string, promise: Promise<void>): void {
  const g = siteGate(site);
  g.hydrated = false;
  g.error = null;
  g.promise = promise.finally(() => {
    g.promise = null;
  });
}

export function setPlatformHydratePromise(promise: Promise<void>): void {
  platform.hydrated = false;
  platform.error = null;
  platform.promise = promise.finally(() => {
    platform.promise = null;
  });
}

/** When mode turns off, treat as ready. */
export function resetDurabilityGatesForModeOff(): void {
  platform.hydrated = true;
  platform.error = null;
  for (const g of Array.from(bySite.values())) {
    g.hydrated = true;
    g.error = null;
  }
}

export function _resetDurabilityReadyForTests(): void {
  platform.hydrated = false;
  platform.promise = null;
  platform.error = null;
  bySite.clear();
}
