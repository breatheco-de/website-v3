export const EVENT_TYPES = [
  "entry_locale_saved",
  "entry_common_saved",
  "entry_redirects_changed",
  "entry_seo_changed",
  "entry_deleted",
  "site_redirects_changed",
  "registry_file_saved",
  "site_bulk_synced",
  "entry_locale_promoted",
  "entry_locale_unpublished",
  "theme_changed",
  "variables_changed",
  "menu_changed",
  "tag_manager_changed",
  "database_row_changed",
  "database_refreshed",
  "content_type_changed",
  "shared_template_saved",
  "index_snapshot_ready",
  "seo_index_ready",
  "validation_results_ready",
  "validation_issue_claimed",
  "validation_issue_completed",
  "validation_issue_reopened",
  "validation_issue_released",
  "binding_propagation_started",
  "binding_propagation_done",
  "cluster_hub_path_rewrite_started",
  "cluster_hub_path_rewrite_done",
  "evidence_archive_done",
  "job_failed",
  "ai_image_gc_completed",
  "agent_session_started",
  "agent_session_note",
  "agent_session_summarized",
  "agent_session_abandoned",
  "proposal_created",
  "proposal_applied_progress",
  "proposal_finished",
  "proposal_acknowledged",
  "proposal_closed",
  "proposal_rejected",
  "proposal_withdrawn",
  "proposal_retired",
  "proposal_unretired",
  "proposal_revised",
  "proposal_escalated",
  "proposal_deescalated",
  "proposal_outcome_reviewed",
  "proposal_outcome_lesson_set",
  "proposal_review_situations_set",
  "proposal_idea_funnel_set",
  "proposal_idea_seo_target_set",
  "proposal_reverted",
  "proposal_stale_flagged",
  "proposal_closed_abandoned_stale",
  "proposal_blocked_flagged",
  "proposal_closed_abandoned_blocked",
  "proposal_needs_author",
  "proposal_applies_after_set",
  "proposal_predecessor_closed",
  "proposal_dependent_overdue",
  "proposal_blocker_added",
  "proposal_blocker_resolved",
  "proposal_blocker_reopened",
  "proposal_review_requested",
  "proposal_migrated_v1",
  "draft_rebuilt",
  "draft_unlinked",
  "draft_orphan_cleaned",
  "draft_cleanup_flagged",
  "draft_cleanup_flag_cleared",
  "draft_cleanup_deleted",
  "proposal_co_author_edit",
  "proposal_deleted",
  "lead_delivery_failed",
  "agent_skill_pins_changed",
] as const;

export type EventType = (typeof EVENT_TYPES)[number];

export type EventOutboxRole = "dispatch" | "audit";

export type EventTypeMeta = {
  /** Outbox: dispatcher must enqueue Sidequest work before marking published. */
  outbox: EventOutboxRole;
  /** Bumps latest write generation (index lag). */
  affectsWriteGeneration: boolean;
};

/** Single source of truth for event roles (outbox stall, write generation, dispatcher). */
export const EVENT_TYPE_META: Record<EventType, EventTypeMeta> = {
  entry_locale_saved: { outbox: "dispatch", affectsWriteGeneration: true },
  entry_common_saved: { outbox: "dispatch", affectsWriteGeneration: true },
  entry_redirects_changed: { outbox: "dispatch", affectsWriteGeneration: true },
  entry_seo_changed: { outbox: "dispatch", affectsWriteGeneration: true },
  entry_deleted: { outbox: "dispatch", affectsWriteGeneration: true },
  site_redirects_changed: { outbox: "dispatch", affectsWriteGeneration: true },
  registry_file_saved: { outbox: "dispatch", affectsWriteGeneration: true },
  site_bulk_synced: { outbox: "dispatch", affectsWriteGeneration: true },
  entry_locale_promoted: { outbox: "dispatch", affectsWriteGeneration: true },
  entry_locale_unpublished: { outbox: "dispatch", affectsWriteGeneration: true },
  theme_changed: { outbox: "dispatch", affectsWriteGeneration: false },
  variables_changed: { outbox: "dispatch", affectsWriteGeneration: false },
  menu_changed: { outbox: "dispatch", affectsWriteGeneration: false },
  tag_manager_changed: { outbox: "dispatch", affectsWriteGeneration: false },
  database_row_changed: { outbox: "dispatch", affectsWriteGeneration: false },
  database_refreshed: { outbox: "dispatch", affectsWriteGeneration: false },
  content_type_changed: { outbox: "dispatch", affectsWriteGeneration: false },
  shared_template_saved: { outbox: "dispatch", affectsWriteGeneration: false },
  binding_propagation_started: { outbox: "dispatch", affectsWriteGeneration: false },
  cluster_hub_path_rewrite_started: { outbox: "dispatch", affectsWriteGeneration: false },
  index_snapshot_ready: { outbox: "audit", affectsWriteGeneration: false },
  seo_index_ready: { outbox: "audit", affectsWriteGeneration: false },
  validation_results_ready: { outbox: "audit", affectsWriteGeneration: false },
  validation_issue_claimed: { outbox: "audit", affectsWriteGeneration: false },
  validation_issue_completed: { outbox: "audit", affectsWriteGeneration: false },
  validation_issue_reopened: { outbox: "audit", affectsWriteGeneration: false },
  validation_issue_released: { outbox: "audit", affectsWriteGeneration: false },
  binding_propagation_done: { outbox: "audit", affectsWriteGeneration: false },
  cluster_hub_path_rewrite_done: { outbox: "audit", affectsWriteGeneration: false },
  evidence_archive_done: { outbox: "audit", affectsWriteGeneration: false },
  job_failed: { outbox: "audit", affectsWriteGeneration: false },
  ai_image_gc_completed: { outbox: "audit", affectsWriteGeneration: false },
  agent_session_started: { outbox: "audit", affectsWriteGeneration: false },
  agent_session_note: { outbox: "audit", affectsWriteGeneration: false },
  agent_session_summarized: { outbox: "audit", affectsWriteGeneration: false },
  agent_session_abandoned: { outbox: "audit", affectsWriteGeneration: false },
  proposal_created: { outbox: "audit", affectsWriteGeneration: false },
  proposal_applied_progress: { outbox: "audit", affectsWriteGeneration: false },
  proposal_finished: { outbox: "audit", affectsWriteGeneration: false },
  proposal_acknowledged: { outbox: "audit", affectsWriteGeneration: false },
  proposal_closed: { outbox: "audit", affectsWriteGeneration: false },
  proposal_rejected: { outbox: "audit", affectsWriteGeneration: false },
  proposal_withdrawn: { outbox: "audit", affectsWriteGeneration: false },
  proposal_retired: { outbox: "audit", affectsWriteGeneration: false },
  proposal_unretired: { outbox: "audit", affectsWriteGeneration: false },
  proposal_revised: { outbox: "audit", affectsWriteGeneration: false },
  proposal_escalated: { outbox: "audit", affectsWriteGeneration: false },
  proposal_deescalated: { outbox: "audit", affectsWriteGeneration: false },
  proposal_outcome_reviewed: { outbox: "audit", affectsWriteGeneration: false },
  proposal_outcome_lesson_set: { outbox: "audit", affectsWriteGeneration: false },
  proposal_review_situations_set: { outbox: "audit", affectsWriteGeneration: false },
  proposal_idea_funnel_set: { outbox: "audit", affectsWriteGeneration: false },
  proposal_idea_seo_target_set: { outbox: "audit", affectsWriteGeneration: false },
  proposal_reverted: { outbox: "audit", affectsWriteGeneration: false },
  proposal_stale_flagged: { outbox: "audit", affectsWriteGeneration: false },
  proposal_closed_abandoned_stale: { outbox: "audit", affectsWriteGeneration: false },
  proposal_blocked_flagged: { outbox: "audit", affectsWriteGeneration: false },
  proposal_closed_abandoned_blocked: { outbox: "audit", affectsWriteGeneration: false },
  proposal_needs_author: { outbox: "audit", affectsWriteGeneration: false },
  proposal_applies_after_set: { outbox: "audit", affectsWriteGeneration: false },
  proposal_predecessor_closed: { outbox: "audit", affectsWriteGeneration: false },
  proposal_dependent_overdue: { outbox: "audit", affectsWriteGeneration: false },
  proposal_blocker_added: { outbox: "audit", affectsWriteGeneration: false },
  proposal_blocker_resolved: { outbox: "audit", affectsWriteGeneration: false },
  proposal_blocker_reopened: { outbox: "audit", affectsWriteGeneration: false },
  proposal_review_requested: { outbox: "audit", affectsWriteGeneration: false },
  proposal_migrated_v1: { outbox: "audit", affectsWriteGeneration: false },
  draft_rebuilt: { outbox: "audit", affectsWriteGeneration: false },
  draft_unlinked: { outbox: "audit", affectsWriteGeneration: false },
  draft_orphan_cleaned: { outbox: "audit", affectsWriteGeneration: false },
  draft_cleanup_flagged: { outbox: "audit", affectsWriteGeneration: false },
  draft_cleanup_flag_cleared: { outbox: "audit", affectsWriteGeneration: false },
  draft_cleanup_deleted: { outbox: "audit", affectsWriteGeneration: false },
  proposal_co_author_edit: { outbox: "audit", affectsWriteGeneration: false },
  proposal_deleted: { outbox: "audit", affectsWriteGeneration: false },
  lead_delivery_failed: { outbox: "audit", affectsWriteGeneration: false },
  agent_skill_pins_changed: { outbox: "audit", affectsWriteGeneration: false },
};

export function isOutboxDispatchable(type: EventType): boolean {
  return EVENT_TYPE_META[type].outbox === "dispatch";
}

/** Events the outbox dispatcher enqueues to Sidequest. */
export const OUTBOX_DISPATCHABLE_EVENT_TYPES = EVENT_TYPES.filter(
  (t) => EVENT_TYPE_META[t].outbox === "dispatch",
) as readonly EventType[];

/** Events that change on-disk content and may require a background index refresh. */
export const INDEX_WRITE_EVENT_TYPES = EVENT_TYPES.filter(
  (t) => EVENT_TYPE_META[t].affectsWriteGeneration,
) as readonly EventType[];

export type IndexWriteEventType = Extract<
  EventType,
  | "entry_locale_saved"
  | "entry_common_saved"
  | "entry_redirects_changed"
  | "entry_seo_changed"
  | "entry_deleted"
  | "site_redirects_changed"
  | "registry_file_saved"
  | "site_bulk_synced"
  | "entry_locale_promoted"
  | "entry_locale_unpublished"
>;

/** Event types counted as content writes for agent session rollups. */
export const AGENT_SESSION_WRITE_EVENT_TYPES: readonly EventType[] = [
  "entry_locale_saved",
  "entry_common_saved",
  "entry_redirects_changed",
  "entry_seo_changed",
  "entry_deleted",
  "site_redirects_changed",
  "registry_file_saved",
  "site_bulk_synced",
  "entry_locale_promoted",
  "entry_locale_unpublished",
];

export type EventResource = {
  path?: string;
  contentType?: string;
  slug?: string;
  locale?: string;
  layer?: string;
  groupId?: string;
};

export type EventActor =
  | { type: "ui" }
  | { type: "mcp"; client?: string; model?: string; role?: string }
  | { type: "system"; source: string };

export type EventAttribution = {
  author?: string;
  actor?: EventActor;
};

export type ContentEvent = {
  id: number;
  type: EventType;
  site: string;
  resource: EventResource;
  attribution: EventAttribution[];
  cause?: string;
  payload: Record<string, unknown>;
  triggeredByEventId?: number;
  triggeredByEventIds?: number[];
  agent_session_id?: string;
  published: boolean;
  created_at: number;
};

export type EmitEventOpts = {
  site: string;
  type: EventType;
  resource?: EventResource;
  attribution?: EventAttribution[];
  cause?: string;
  payload?: Record<string, unknown>;
  triggeredByEventId?: number;
  triggeredByEventIds?: number[];
  agent_session_id?: string;
};

export function singleAttribution(author?: string, actor?: EventActor): EventAttribution[] {
  if (!author && !actor) return [];
  return [{ ...(author ? { author } : {}), ...(actor ? { actor } : {}) }];
}

/** Attribution for Sidequest job follow-ups (executor = system; cause stays on triggeredBy*). */
export function systemJobAttribution(source: string): EventAttribution[] {
  return singleAttribution(undefined, { type: "system", source });
}

/** Job event types whose stored attribution must be the system executor, not parent writers. */
export const SYSTEM_JOB_FOLLOW_UP_TYPES = [
  "index_snapshot_ready",
  "validation_results_ready",
  "binding_propagation_done",
  "cluster_hub_path_rewrite_done",
] as const;

export type SystemJobFollowUpType = (typeof SYSTEM_JOB_FOLLOW_UP_TYPES)[number];

export function systemJobSourceForType(type: SystemJobFollowUpType): string {
  if (type === "index_snapshot_ready") return "index-refresh";
  if (type === "validation_results_ready") return "on-save-validation";
  if (type === "cluster_hub_path_rewrite_done") return "cluster-hub-path-rewrite";
  return "binding-propagation";
}

function attributionKey(entry: EventAttribution): string {
  const actor = entry.actor;
  if (!actor) return `:${entry.author ?? ""}`;
  if (actor.type === "ui") return `${entry.author ?? ""}:ui`;
  if (actor.type === "mcp") return `${entry.author ?? ""}:mcp:${actor.client ?? ""}:${actor.model ?? ""}`;
  return `${entry.author ?? ""}:system:${actor.source}`;
}

/** Union attribution arrays, deduping by author + actor identity. */
export function unionAttribution(...groups: EventAttribution[][]): EventAttribution[] {
  const seen = new Set<string>();
  const out: EventAttribution[] = [];
  for (const group of groups) {
    for (const entry of group) {
      const key = attributionKey(entry);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(entry);
    }
  }
  return out;
}

export function primaryAuthor(event: Pick<ContentEvent, "attribution">): string | undefined {
  return event.attribution[0]?.author;
}
