import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "fs";
import path from "path";
import os from "os";
import { markFileAsModified } from "../sync-state";
import {
  EVENT_WEBHOOK_DEBOUNCE_DEFAULT_MS,
  EVENT_WEBHOOK_MAX_WAIT_DEFAULT_MS,
  loadEventWebhookConfig,
  saveEventWebhookConfig,
  type EventWebhookHook,
} from "../events/event-webhooks";
import {
  COS_WEBHOOK_AUTHOR,
  deleteCosSwarmEventWebhook,
  listCosSwarmEventWebhooks,
  upsertCosSwarmEventWebhook,
} from "./event-webhooks-cos";

vi.mock("../sync-state", () => ({
  markFileAsModified: vi.fn(),
}));

vi.mock("../jobs/queue", () => ({
  enqueueJob: vi.fn(async () => ({ queued: true })),
}));

function staffHook(id: string): EventWebhookHook {
  return {
    id,
    enabled: true,
    url: "https://staff.example/hook",
    method: "POST",
    debounce_ms: EVENT_WEBHOOK_DEBOUNCE_DEFAULT_MS,
    max_wait_ms: EVENT_WEBHOOK_MAX_WAIT_DEFAULT_MS,
    max_events_per_call: 50,
  };
}

describe("event-webhooks-cos", () => {
  let contentRoot: string;
  const siteName = "site_cos_webhook_test";

  beforeEach(() => {
    contentRoot = fs.mkdtempSync(path.join(os.tmpdir(), "cos-webhooks-"));
    vi.mocked(markFileAsModified).mockClear();
  });

  afterEach(() => {
    fs.rmSync(contentRoot, { recursive: true, force: true });
  });

  it("upserts a swarm hook and marks dirty with author agent", () => {
    const result = upsertCosSwarmEventWebhook({
      contentRoot,
      eventType: "agent_skill_pins_changed",
      hookId: "swarm-cos-pins",
      body: { enabled: true, url: "https://cos.example/pins" },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.hook?.id).toBe("swarm-cos-pins");
    expect(result.subscriptions.agent_skill_pins_changed?.[0]?.url).toBe(
      "https://cos.example/pins",
    );
    expect(markFileAsModified).toHaveBeenCalledWith(
      "event-webhooks.yml",
      COS_WEBHOOK_AUTHOR,
      undefined,
      contentRoot,
    );
  });

  it("allows filters on proposal_created", () => {
    const result = upsertCosSwarmEventWebhook({
      contentRoot,
      eventType: "proposal_created",
      hookId: "swarm-writer-tofu",
      body: {
        enabled: true,
        url: "https://writer.example/wake",
        filter: { kinds: ["idea"] },
      },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) {
      expect(result.error).toBeUndefined();
      return;
    }
    expect(result.hook?.filter?.kinds).toEqual(["idea"]);
  });

  it("refuses non-allowlisted event types", () => {
    const result = upsertCosSwarmEventWebhook({
      contentRoot,
      eventType: "proposal_revised",
      hookId: "swarm-x",
      body: { enabled: true, url: "https://x.example" },
    });
    expect(result).toEqual(
      expect.objectContaining({ ok: false, status: 403 }),
    );
    expect(markFileAsModified).not.toHaveBeenCalled();
  });

  it("refuses non-swarm hook ids", () => {
    const result = upsertCosSwarmEventWebhook({
      contentRoot,
      eventType: "proposal_review_requested",
      hookId: "hook-1",
      body: { enabled: true, url: "https://x.example" },
    });
    expect(result).toEqual(
      expect.objectContaining({ ok: false, status: 403 }),
    );
  });

  it("does not remove staff hooks when upserting or listing swarm hooks", () => {
    saveEventWebhookConfig(contentRoot, {
      version: 1,
      subscriptions: {
        proposal_created: [staffHook("human-review")],
      },
    });

    const upserted = upsertCosSwarmEventWebhook({
      contentRoot,
      eventType: "proposal_created",
      hookId: "swarm-reviewer-ask",
      body: { enabled: true, url: "https://reviewer.example" },
    });
    expect(upserted.ok).toBe(true);

    const onDisk = loadEventWebhookConfig(contentRoot);
    expect(onDisk.subscriptions.proposal_created?.map((h) => h.id).sort()).toEqual([
      "human-review",
      "swarm-reviewer-ask",
    ]);

    const listed = listCosSwarmEventWebhooks(contentRoot);
    expect(listed.subscriptions.proposal_created?.map((h) => h.id)).toEqual([
      "swarm-reviewer-ask",
    ]);
  });

  it("deletes only swarm hooks and refuses staff hook ids", () => {
    saveEventWebhookConfig(contentRoot, {
      version: 1,
      subscriptions: {
        agent_skill_pins_changed: [
          staffHook("human-pins"),
          {
            ...staffHook("swarm-cos-pins"),
            url: "https://cos.example/pins",
          },
        ],
      },
    });

    const refuse = deleteCosSwarmEventWebhook({
      contentRoot,
      contentRootName: siteName,
      eventType: "agent_skill_pins_changed",
      hookId: "human-pins",
    });
    expect(refuse).toEqual(expect.objectContaining({ ok: false, status: 403 }));

    const deleted = deleteCosSwarmEventWebhook({
      contentRoot,
      contentRootName: siteName,
      eventType: "agent_skill_pins_changed",
      hookId: "swarm-cos-pins",
    });
    expect(deleted.ok).toBe(true);
    const onDisk = loadEventWebhookConfig(contentRoot);
    expect(onDisk.subscriptions.agent_skill_pins_changed?.map((h) => h.id)).toEqual([
      "human-pins",
    ]);
    expect(markFileAsModified).toHaveBeenCalledWith(
      "event-webhooks.yml",
      COS_WEBHOOK_AUTHOR,
      undefined,
      contentRoot,
    );
  });
});
