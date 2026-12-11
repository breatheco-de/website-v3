import { describe, expect, it } from "vitest";
import { draftBlockedForMachine } from "./ready-gate.js";
import type { AgentSkillMeta } from "@shared/agent-types";

const draft: AgentSkillMeta = {
  skillId: "daily-content-agent-report",
  type: "orchestrator",
  label: "report",
  version: "v1.0",
  ready: false,
};

const ready: AgentSkillMeta = {
  skillId: "writer-core",
  type: "writer",
  label: "writer",
  version: "v1.0",
  ready: true,
};

describe("draftBlockedForMachine", () => {
  it("blocks draft for skills_read Bearer", () => {
    expect(draftBlockedForMachine(draft, "skills_read")).toBe(true);
  });

  it("allows draft for staff", () => {
    expect(draftBlockedForMachine(draft, "staff")).toBe(false);
  });

  it("allows ready for Bearer", () => {
    expect(draftBlockedForMachine(ready, "skills_read")).toBe(false);
  });

  it("allows missing meta", () => {
    expect(draftBlockedForMachine(undefined, "skills_read")).toBe(false);
  });
});
