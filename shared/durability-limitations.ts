/**
 * Staff/agent-facing copy: what survives a new server or empty disk with Survive redeploys on vs off.
 * Keep plain English — shown on Cloud Sync and in gated errors.
 *
 * Framing: a normal code deploy that keeps this server's data is fine either way.
 * Risk is machine replaced, disk wiped, or ephemeral host — not every redeploy.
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
  "Survive redeploys is off. Open proposals, undelivered lead recovery, staff sessions, and MCP OAuth only live on this machine. A normal code deploy is fine if this server keeps its data. Turn this on when the machine is replaced, the disk is wiped, or the host is ephemeral.";

export const SURVIVE_REDEPLOY_BACKUP_BEHIND_SUMMARY =
  "Cloud backup is behind. If this machine is replaced or the disk is emptied before catch-up, the latest proposals or undelivered lead retries on this machine can be lost.";

export const PROPOSAL_HOT_WINDOW_DAYS = 60;
