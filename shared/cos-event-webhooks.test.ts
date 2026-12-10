import { describe, expect, it } from "vitest";
import {
  COS_EVENT_WEBHOOK_ALLOWLIST,
  isCosEventWebhookType,
  isSwarmWebhookHookId,
} from "./cos-event-webhooks";

describe("cos-event-webhooks", () => {
  it("allowlists the three CoS bootstrap event types", () => {
    expect(COS_EVENT_WEBHOOK_ALLOWLIST).toEqual([
      "agent_skill_pins_changed",
      "proposal_review_requested",
      "proposal_created",
    ]);
    expect(isCosEventWebhookType("agent_skill_pins_changed")).toBe(true);
    expect(isCosEventWebhookType("proposal_review_requested")).toBe(true);
    expect(isCosEventWebhookType("proposal_created")).toBe(true);
    expect(isCosEventWebhookType("proposal_revised")).toBe(false);
    expect(isCosEventWebhookType("lead_delivery_failed")).toBe(false);
  });

  it("accepts swarm- hook ids and rejects staff-style ids", () => {
    expect(isSwarmWebhookHookId("swarm-cos-pins")).toBe(true);
    expect(isSwarmWebhookHookId("swarm-reviewer-ask")).toBe(true);
    expect(isSwarmWebhookHookId("swarm-a")).toBe(true);
    expect(isSwarmWebhookHookId("hook-1")).toBe(false);
    expect(isSwarmWebhookHookId("swarm-")).toBe(false);
    expect(isSwarmWebhookHookId("Swarm-cos")).toBe(false);
    expect(isSwarmWebhookHookId("swarm_cos")).toBe(false);
  });
});
