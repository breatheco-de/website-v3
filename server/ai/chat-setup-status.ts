/**
 * Pure builder for staff chat-bubble setup checklist (blockers + soft steps).
 */
import { resolveLLMApiKey } from "./LLMService";

export type ChatSetupStepId = "api_key" | "chat_model" | "identity" | "knowledge";
export type ChatSetupStepKind = "blocker" | "soft";

export type ChatSetupStep = {
  id: ChatSetupStepId;
  kind: ChatSetupStepKind;
  done: boolean;
  label: string;
  detail: string;
  href: string;
};

export type ChatSetupStatus = {
  ready: boolean;
  can_chat: boolean;
  steps: ChatSetupStep[];
};

export type ChatSetupStatusInput = {
  /** Env var name from llm.yml provider.api_key_env (default OPENROUTER_API_KEY). */
  apiKeyEnv?: string;
  /** Whether the named env var currently resolves to a key. */
  apiKeyConfigured: boolean;
  modelDefault: string;
  modelChat: string;
  agentName: string;
  promptRole: string;
  promptPersonality: string;
  promptInstructions: string;
  systemPrompt: string | null;
  customKnowledgeCount: number;
};

const HREF_AI_LLMS = "/private/settings/ai/llms";
const HREF_AI_KNOWLEDGE = "/private/ai-knowledge";
const HREF_AI_KNOWLEDGE_BLOCKS = "/private/ai-knowledge-blocks";

function nonEmpty(s: string | null | undefined): boolean {
  return typeof s === "string" && s.trim().length > 0;
}

export function buildChatSetupStatus(input: ChatSetupStatusInput): ChatSetupStatus {
  const apiKeyEnv = input.apiKeyEnv?.trim() || "OPENROUTER_API_KEY";
  const apiKeyDone = input.apiKeyConfigured;
  const chatModelDone = nonEmpty(input.modelChat) || nonEmpty(input.modelDefault);
  const identityDone =
    nonEmpty(input.agentName) &&
    (nonEmpty(input.promptRole) ||
      nonEmpty(input.promptPersonality) ||
      nonEmpty(input.promptInstructions));
  const knowledgeDone =
    nonEmpty(input.systemPrompt) || input.customKnowledgeCount > 0;

  const steps: ChatSetupStep[] = [
    {
      id: "api_key",
      kind: "blocker",
      done: apiKeyDone,
      label: "LLM API key",
      detail: apiKeyDone
        ? `${apiKeyEnv} is set on this server.`
        : `Set ${apiKeyEnv} in the server environment, then restart.`,
      href: HREF_AI_LLMS,
    },
    {
      id: "chat_model",
      kind: "blocker",
      done: chatModelDone,
      label: "Chat model",
      detail: chatModelDone
        ? "A default or chat model is selected."
        : "Pick a chat or default model in AI settings.",
      href: HREF_AI_LLMS,
    },
    {
      id: "identity",
      kind: "soft",
      done: identityDone,
      label: "Agent identity",
      detail: identityDone
        ? "Name and Identity Core are set."
        : "Set the agent name and at least one Identity Core field.",
      href: HREF_AI_KNOWLEDGE,
    },
    {
      id: "knowledge",
      kind: "soft",
      done: knowledgeDone,
      label: "Knowledge",
      detail: knowledgeDone
        ? "System prompt or knowledge blocks are present."
        : "Add knowledge blocks or save a system prompt.",
      href: knowledgeDone ? HREF_AI_KNOWLEDGE : HREF_AI_KNOWLEDGE_BLOCKS,
    },
  ];

  const can_chat = steps.filter((s) => s.kind === "blocker").every((s) => s.done);
  const ready = steps.every((s) => s.done);
  return { ready, can_chat, steps };
}

/** Resolve api_key_configured the same way AI Settings does. */
export function resolveApiKeyConfigured(apiKeyEnv: string): boolean {
  return Boolean(resolveLLMApiKey(apiKeyEnv || "OPENROUTER_API_KEY"));
}
