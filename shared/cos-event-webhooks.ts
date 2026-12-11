/**
 * Chief of staff (skills-read Bearer) may only upsert/delete swarm-owned
 * hooks on these event types. Staff UI uses the same list for markers.
 */

export const COS_EVENT_WEBHOOK_ALLOWLIST = [
  "agent_skill_pins_changed",
  "proposal_review_requested",
  "proposal_created",
] as const;

export type CosEventWebhookType = (typeof COS_EVENT_WEBHOOK_ALLOWLIST)[number];

/** Hook ids CoS may create/update/delete — staff hooks stay untouched. */
export const SWARM_WEBHOOK_HOOK_ID_RE = /^swarm-[a-z0-9][a-z0-9_-]{0,55}$/;

export function isCosEventWebhookType(type: string): type is CosEventWebhookType {
  return (COS_EVENT_WEBHOOK_ALLOWLIST as readonly string[]).includes(type);
}

export function isSwarmWebhookHookId(id: string): boolean {
  return SWARM_WEBHOOK_HOOK_ID_RE.test(id.trim());
}
