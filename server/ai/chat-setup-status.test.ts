import { describe, expect, it } from "vitest";
import { buildChatSetupStatus } from "./chat-setup-status";

const base = {
  apiKeyEnv: "OPENROUTER_API_KEY",
  apiKeyConfigured: false,
  modelDefault: "",
  modelChat: "",
  agentName: "",
  promptRole: "",
  promptPersonality: "",
  promptInstructions: "",
  systemPrompt: null as string | null,
  customKnowledgeCount: 0,
};

function byId(status: ReturnType<typeof buildChatSetupStatus>, id: string) {
  return status.steps.find((s) => s.id === id)!;
}

describe("buildChatSetupStatus", () => {
  it("marks api_key and chat_model missing when empty", () => {
    const status = buildChatSetupStatus(base);
    expect(status.can_chat).toBe(false);
    expect(status.ready).toBe(false);
    expect(byId(status, "api_key").done).toBe(false);
    expect(byId(status, "chat_model").done).toBe(false);
    expect(byId(status, "identity").done).toBe(false);
    expect(byId(status, "knowledge").done).toBe(false);
    expect(byId(status, "api_key").detail).toContain("OPENROUTER_API_KEY");
  });

  it("allows chat when only blockers are done", () => {
    const status = buildChatSetupStatus({
      ...base,
      apiKeyConfigured: true,
      modelDefault: "openai/gpt-4o-mini",
    });
    expect(status.can_chat).toBe(true);
    expect(status.ready).toBe(false);
    expect(byId(status, "api_key").done).toBe(true);
    expect(byId(status, "chat_model").done).toBe(true);
    expect(byId(status, "identity").done).toBe(false);
    expect(byId(status, "knowledge").done).toBe(false);
  });

  it("treats model.chat alone as enough for chat_model", () => {
    const status = buildChatSetupStatus({
      ...base,
      apiKeyConfigured: true,
      modelChat: "openai/gpt-4o",
    });
    expect(byId(status, "chat_model").done).toBe(true);
    expect(status.can_chat).toBe(true);
  });

  it("requires agent name and at least one identity prompt field", () => {
    const nameOnly = buildChatSetupStatus({
      ...base,
      apiKeyConfigured: true,
      modelDefault: "x",
      agentName: "Ada",
    });
    expect(byId(nameOnly, "identity").done).toBe(false);

    const withRole = buildChatSetupStatus({
      ...base,
      apiKeyConfigured: true,
      modelDefault: "x",
      agentName: "Ada",
      promptRole: "Admissions helper",
    });
    expect(byId(withRole, "identity").done).toBe(true);
    expect(withRole.ready).toBe(false);
  });

  it("counts system prompt or knowledge blocks for knowledge", () => {
    const viaPrompt = buildChatSetupStatus({
      ...base,
      apiKeyConfigured: true,
      modelDefault: "x",
      agentName: "Ada",
      promptRole: "Role",
      systemPrompt: "You are helpful.",
    });
    expect(byId(viaPrompt, "knowledge").done).toBe(true);
    expect(viaPrompt.ready).toBe(true);

    const viaBlocks = buildChatSetupStatus({
      ...base,
      apiKeyConfigured: true,
      modelDefault: "x",
      agentName: "Ada",
      promptPersonality: "Warm",
      customKnowledgeCount: 2,
    });
    expect(byId(viaBlocks, "knowledge").done).toBe(true);
    expect(viaBlocks.ready).toBe(true);
  });

  it("is fully ready only when every step is done", () => {
    const status = buildChatSetupStatus({
      ...base,
      apiKeyConfigured: true,
      modelChat: "openai/gpt-4o-mini",
      agentName: "Ada",
      promptInstructions: "Be accurate.",
      customKnowledgeCount: 1,
    });
    expect(status.ready).toBe(true);
    expect(status.can_chat).toBe(true);
    expect(status.steps.every((s) => s.done)).toBe(true);
  });
});
