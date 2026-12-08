/**
 * Backup open work to cloud (durability plane) — boot hydrate + mutate hooks.
 */

import { getSiteContextMap } from "../site-manager";
import { child } from "../logger";
import {
  isSurviveRedeploysActive,
  isSurviveRedeploysEnabled,
  onDurabilityConfigChange,
  setSurviveRedeploys,
  getDurabilityConfig,
} from "./config";
import {
  markPlatformDurabilityHydrated,
  resetDurabilityGatesForModeOff,
  setPlatformHydratePromise,
  setSiteHydratePromise,
  getDurabilityStatus,
  awaitDurabilityReady,
  isSiteDurabilityHydrated,
} from "./ready";
import {
  hydrateProposalsFromGcs,
  scheduleProposalsHotFlush,
  restoreProposalHistoryMonth,
  listProposalArchiveMonths,
} from "./proposals";
import { hydrateLeadsFromGcs, scheduleLeadsHotFlush } from "./leads";

const log = child({ module: "durability" });

export {
  getDurabilityConfig,
  setSurviveRedeploys,
  isSurviveRedeploysEnabled,
  isSurviveRedeploysActive,
  getDurabilityStatus,
  awaitDurabilityReady,
  isSiteDurabilityHydrated,
  scheduleProposalsHotFlush,
  scheduleLeadsHotFlush,
  restoreProposalHistoryMonth,
  listProposalArchiveMonths,
};

function siteIds(): string[] {
  return Array.from(getSiteContextMap().values())
    .map((ctx) => ctx.contentRootName)
    .filter(Boolean);
}

function beginSiteDurabilityHydrate(site: string, work: () => Promise<void>): void {
  setSiteHydratePromise(site, work());
}

export async function bootDurabilityPlane(): Promise<void> {
  onDurabilityConfigChange((cfg) => {
    if (!cfg.surviveRedeploys) {
      resetDurabilityGatesForModeOff();
      return;
    }
    void runHydrateAll().catch((err) => log.error({ err }, "re-hydrate after enable failed"));
  });

  if (!isSurviveRedeploysActive()) {
    resetDurabilityGatesForModeOff();
    markPlatformDurabilityHydrated();
    log.info("Backup open work to cloud off — local-only durability");
    return;
  }

  await runHydrateAll();
}

async function runHydrateAll(): Promise<void> {
  const work = (async () => {
    // Platform auth blobs (staff sessions / MCP) load themselves; mark platform ready.
    markPlatformDurabilityHydrated();
    const sites = siteIds();
    await Promise.all(
      sites.map(async (site) => {
        beginSiteDurabilityHydrate(site, async () => {
          await hydrateProposalsFromGcs(site);
          await hydrateLeadsFromGcs(site);
        });
        await awaitDurabilityReady(site);
      }),
    );
  })();
  setPlatformHydratePromise(work);
  await work;
  log.info({ sites: siteIds().length }, "durability hydrate complete");
}

/** Call after proposal mutate. */
export function onProposalsMutated(site: string): void {
  scheduleProposalsHotFlush(site);
}

/** Call after lead outbox mutate. */
export function onLeadsMutated(site: string): void {
  scheduleLeadsHotFlush(site);
}
