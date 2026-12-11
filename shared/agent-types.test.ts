import { describe, expect, it } from "vitest";
import {
  AGENT_INSTANCES,
  AGENT_SKILLS,
  AGENT_TYPE_IDS,
  collectPinValidationErrors,
  getAgentSkillMeta,
  resolveSkillPinVersion,
  validateAgentSkillPins,
  type AgentInstanceDef,
  type AgentSkillMeta,
} from "./agent-types.js";

describe("agent-types registry", () => {
  it("has seven types", () => {
    expect(AGENT_TYPE_IDS).toHaveLength(7);
  });

  it("instance pins validate", () => {
    expect(validateAgentSkillPins()).toEqual([]);
  });

  it("rejects instance pin version that drifts from catalog", () => {
    const skills: AgentSkillMeta[] = [
      {
        skillId: "writer-core",
        type: "writer",
        label: "writer",
        version: "v1.1",
        ready: true,
      },
    ];
    const instances: AgentInstanceDef[] = [
      {
        id: "writer-tofu",
        type: "writer",
        label: "TOFU",
        skillPins: [{ skillId: "writer-core", version: "v1.0" }],
      },
    ];
    const errs = collectPinValidationErrors(instances, skills);
    expect(errs.some((e) => e.includes("lockstep"))).toBe(true);
  });

  it("resolves pin version", () => {
    expect(resolveSkillPinVersion("tofu-playbook")).toBe("v1.0");
    expect(resolveSkillPinVersion("tofu-playbook", "v1.0")).toBe("v1.0");
    expect(resolveSkillPinVersion("nope")).toBeNull();
  });

  it("writers share core skills", () => {
    const tofu = AGENT_INSTANCES.find((i) => i.id === "writer-tofu")!;
    expect(tofu.skillPins.map((p) => p.skillId)).toContain("writer-core");
    expect(getAgentSkillMeta("writer-core")?.ready).toBe(true);
  });

  it("marks unconfirmed skills not ready", () => {
    expect(getAgentSkillMeta("daily-content-agent-report")?.ready).toBe(false);
    expect(getAgentSkillMeta("readable-proposal-review-report")?.ready).toBe(false);
  });

  it("has unique skill ids", () => {
    const ids = AGENT_SKILLS.map((s) => s.skillId);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
