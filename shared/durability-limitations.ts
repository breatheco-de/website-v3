/**
 * Staff/agent-facing copy: what survives a new server or empty disk when
 * "Backup open work to cloud" is on vs off.
 *
 * Framing: a normal code deploy that keeps this server's data is fine either way.
 * Risk is machine replaced, disk wiped, or ephemeral host — not every redeploy.
 */

export type DurabilityLimitationRow = {
  capability: string;
  without_cloud: string;
  with_cloud: string;
};

/** Staff-facing feature name (Cloud Sync card, toasts, docs). */
export const OPEN_WORK_CLOUD_BACKUP_LABEL = "Backup open work to cloud";

export const DURABILITY_LIMITATION_ROWS: DurabilityLimitationRow[] = [
  {
    capability: "Public site + content from Git",
    without_cloud: "Works",
    with_cloud: "Works",
  },
  {
    capability: "Staff login after new server or empty disk",
    without_cloud: "Must sign in again",
    with_cloud: "Stays signed in",
  },
  {
    capability: "MCP after new server or empty disk",
    without_cloud: "Re-OAuth",
    with_cloud: "Stays connected",
  },
  {
    capability: "Open proposals after new server or empty disk",
    without_cloud: "Lost",
    with_cloud: "Survive",
  },
  {
    capability: "Lead CRM retry copies after new server or empty disk",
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
  `${OPEN_WORK_CLOUD_BACKUP_LABEL} is off. Open proposals, undelivered lead recovery, staff sessions, and MCP login only live on this machine. Benefit when on: those items come back after a new VPS, wiped disk, or ephemeral host. A normal update that keeps this server's data does not need it.`;

export const SURVIVE_REDEPLOY_BACKUP_BEHIND_SUMMARY =
  "Cloud backup is behind. If this machine is replaced or the disk is emptied before catch-up, the latest proposals or undelivered lead retries on this machine can be lost.";

export const PROPOSAL_HOT_WINDOW_DAYS = 60;
