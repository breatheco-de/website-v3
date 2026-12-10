/**
 * Chief of staff (skills-read Bearer) swarm webhook upsert/delete/list.
 * Staff hooks untouched; only swarm-* on CoS allowlisted event types.
 */
import {
  COS_EVENT_WEBHOOK_ALLOWLIST,
  isCosEventWebhookType,
  isSwarmWebhookHookId,
  type CosEventWebhookType,
} from "@shared/cos-event-webhooks";
import { markFileAsModified } from "../sync-state";
import {
  EVENT_WEBHOOK_FILE,
  clearHookBuffer,
  findHook,
  loadEventWebhookConfigSafe,
  parseEventWebhookHook,
  saveEventWebhookConfig,
  type EventWebhookAllowlistedType,
  type EventWebhookConfig,
  type EventWebhookHook,
} from "../events/event-webhooks";

export const COS_WEBHOOK_AUTHOR = "agent";

export type CosWebhookResult =
  | { ok: true; hook?: EventWebhookHook; dropped_pending_count?: number; subscriptions: EventWebhookConfig["subscriptions"] }
  | { ok: false; status: number; error: string };

export function swarmSubscriptionsOnly(config: EventWebhookConfig): EventWebhookConfig["subscriptions"] {
  const out: EventWebhookConfig["subscriptions"] = {};
  for (const type of COS_EVENT_WEBHOOK_ALLOWLIST) {
    const hooks = (config.subscriptions[type] ?? []).filter((h) => isSwarmWebhookHookId(h.id));
    if (hooks.length > 0) out[type] = hooks;
  }
  return out;
}

function upsertSwarmHookInConfig(
  before: EventWebhookConfig,
  eventType: EventWebhookAllowlistedType,
  hook: EventWebhookHook,
): EventWebhookConfig {
  const next: EventWebhookConfig = {
    version: 1,
    subscriptions: { ...before.subscriptions },
  };
  const list = [...(next.subscriptions[eventType] ?? [])];
  const idx = list.findIndex((h) => h.id === hook.id);
  if (idx >= 0) list[idx] = hook;
  else list.push(hook);
  next.subscriptions[eventType] = list;
  return next;
}

export function listCosSwarmEventWebhooks(contentRoot: string): {
  agent_configurable_event_types: readonly CosEventWebhookType[];
  subscriptions: EventWebhookConfig["subscriptions"];
  file: string;
} {
  const config = loadEventWebhookConfigSafe(contentRoot);
  return {
    agent_configurable_event_types: COS_EVENT_WEBHOOK_ALLOWLIST,
    subscriptions: swarmSubscriptionsOnly(config),
    file: EVENT_WEBHOOK_FILE,
  };
}

export function upsertCosSwarmEventWebhook(opts: {
  contentRoot: string;
  eventType: string;
  hookId: string;
  body: Record<string, unknown>;
}): CosWebhookResult {
  const { contentRoot, eventType, hookId, body } = opts;

  if (!isCosEventWebhookType(eventType)) {
    return {
      ok: false,
      status: 403,
      error: `Event type not allowed for chief of staff. Allowed: ${COS_EVENT_WEBHOOK_ALLOWLIST.join(", ")}`,
    };
  }
  if (!isSwarmWebhookHookId(hookId)) {
    return {
      ok: false,
      status: 403,
      error: "Hook id must match swarm-* (e.g. swarm-cos-pins). Staff hooks cannot be changed.",
    };
  }

  let hook: EventWebhookHook;
  try {
    hook = parseEventWebhookHook(
      {
        ...body,
        id: hookId,
        method: "POST",
      },
      eventType,
    );
  } catch (err) {
    return { ok: false, status: 400, error: err instanceof Error ? err.message : String(err) };
  }

  if (hook.id !== hookId) {
    return { ok: false, status: 400, error: "Hook id in body must match path" };
  }

  const before = loadEventWebhookConfigSafe(contentRoot);
  const existing = findHook(before, eventType, hookId);
  if (existing && !isSwarmWebhookHookId(existing.id)) {
    return { ok: false, status: 403, error: "Cannot overwrite a non-swarm hook" };
  }

  const next = upsertSwarmHookInConfig(before, eventType as EventWebhookAllowlistedType, hook);
  saveEventWebhookConfig(contentRoot, next);
  markFileAsModified(EVENT_WEBHOOK_FILE, COS_WEBHOOK_AUTHOR, undefined, contentRoot);

  return {
    ok: true,
    hook,
    subscriptions: swarmSubscriptionsOnly(loadEventWebhookConfigSafe(contentRoot)),
  };
}

export function deleteCosSwarmEventWebhook(opts: {
  contentRoot: string;
  contentRootName: string;
  eventType: string;
  hookId: string;
}): CosWebhookResult {
  const { contentRoot, contentRootName, eventType, hookId } = opts;

  if (!isCosEventWebhookType(eventType)) {
    return {
      ok: false,
      status: 403,
      error: `Event type not allowed for chief of staff. Allowed: ${COS_EVENT_WEBHOOK_ALLOWLIST.join(", ")}`,
    };
  }
  if (!isSwarmWebhookHookId(hookId)) {
    return {
      ok: false,
      status: 403,
      error: "Only swarm-* hooks can be deleted by the chief of staff",
    };
  }

  const before = loadEventWebhookConfigSafe(contentRoot);
  const hook = findHook(before, eventType, hookId);
  if (!hook) {
    return { ok: false, status: 404, error: "Hook not found" };
  }
  if (!isSwarmWebhookHookId(hook.id)) {
    return { ok: false, status: 403, error: "Cannot delete a non-swarm hook" };
  }

  const dropped = clearHookBuffer(contentRootName, eventType, hookId);
  const next: EventWebhookConfig = {
    version: 1,
    subscriptions: { ...before.subscriptions },
  };
  const list = [...(next.subscriptions[eventType as EventWebhookAllowlistedType] ?? [])].filter(
    (h) => h.id !== hookId,
  );
  if (list.length === 0) {
    delete next.subscriptions[eventType as EventWebhookAllowlistedType];
  } else {
    next.subscriptions[eventType as EventWebhookAllowlistedType] = list;
  }

  saveEventWebhookConfig(contentRoot, next);
  markFileAsModified(EVENT_WEBHOOK_FILE, COS_WEBHOOK_AUTHOR, undefined, contentRoot);

  return {
    ok: true,
    dropped_pending_count: dropped,
    subscriptions: swarmSubscriptionsOnly(loadEventWebhookConfigSafe(contentRoot)),
  };
}
