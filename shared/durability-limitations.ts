/**
 * Staff/agent-facing copy: what survives a disk wipe with Survive redeploys on vs off.
 * Keep plain English — shown on Cloud Sync and in gated errors.
 */

export type DurabilityLimitationRow = {
  capability: string;
  without_cloud: string;
  with_cloud: string;
};

export const DURABILITY_LIMITATION_ROWS: DurabilityLimitationRow[] = [
  {
    capability: "Public site + content from Git",
    without_cloud: "Works",
    with_cloud: "Works",
  },
  {
    capability: "Staff login after wipe/redeploy",
    without_cloud: "Must sign in again",
    with_cloud: "Stays signed in",
  },
  {
    capability: "MCP after wipe/redeploy",
    without_cloud: "Re-OAuth",
    with_cloud: "Stays connected",
  },
  {
    capability: "Open proposals after wipe",
    without_cloud: "Lost",
    with_cloud: "Survive",
  },
  {
    capability: "Lead CRM retry copies after wipe",
    without_cloud: "Lost",
    with_cloud: "Survive",
  },
  {
    capability: "Older closed proposal history",
    without_cloud: "Local only / gone",
    with_cloud: "Load by month from cloud",
  },
];

export const SURVIVE_REDEPLOY_OFF_SUMMARY =
  "Survive redeploys is off. Open proposals, undelivered lead recovery, staff sessions, and MCP OAuth only live on this machine until you turn it on in Cloud Sync.";

export const SURVIVE_REDEPLOY_BACKUP_BEHIND_SUMMARY =
  "Cloud backup is behind. A redeploy or disk wipe before catch-up can lose the latest proposals or undelivered lead retries on this machine.";

export const PROPOSAL_HOT_WINDOW_DAYS = 60;
