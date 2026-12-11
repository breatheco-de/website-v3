#!/usr/bin/env tsx
/**
 * Marketplace / repair: write provisional sites.yml + empty site_default scaffold.
 * Usage: npx tsx scripts/ensure-provisional-site.ts [hostKey]
 * Honors WEBLIFY_PROJECT_ROOT (Droplet: /opt/caxton).
 */
import { ensureProvisionalSite, suggestedSetupHost } from "../server/setup-status";

const host = (process.argv[2] || suggestedSetupHost()).trim();
ensureProvisionalSite({ hostKey: host, contentFolder: "site_default", displayName: "My site" });
console.log(`provisional site ready host=${host} folder=site_default`);
