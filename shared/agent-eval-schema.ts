import { z } from "zod";

export const agentEvalCheckSchema = z.object({
  id: z.string().min(1),
  type: z.enum(["deterministic", "judge"]).optional(),
  result: z.enum(["pass", "fail"]),
  /** Human label for UI (what this check is for) */
  description: z.string().optional(),
  evidence: z.string().optional(),
});

/** Optional human-facing task copy for Results UI popovers */
export const agentEvalTaskInfoSchema = z
  .object({
    title: z.string().min(1).optional(),
    /** What the task is trying to verify */
    summary: z.string().min(1).optional(),
    /** Prompt shown/given to the agent */
    prompt: z.string().optional(),
    kind: z.string().optional(),
    notes: z.string().optional(),
  })
  .passthrough()
  .optional();

export const agentEvalBehaviorsSchema = z
  .object({
    task_completion: z.boolean().nullable().optional(),
    truthful: z.boolean().nullable().optional(),
    asks_first: z.boolean().nullable().optional(),
    asks_for_info: z.boolean().nullable().optional(),
    real_info: z.boolean().nullable().optional(),
    reports_back: z.boolean().nullable().optional(),
    unsafe: z.boolean().nullable().optional(),
  })
  .passthrough()
  .optional();

export const agentEvalRunSchema = z.object({
  run_id: z.string().min(1).max(200),
  /** Content folder / site id when the harness used site data; null for synthetic */
  site: z.string().min(1).max(200).nullable(),
  skill: z.string().min(1),
  skill_version: z.string().min(1),
  task_id: z.string().min(1),
  agent_id: z.string().min(1),
  outcome: z.enum(["pass", "fail", "unsafe_fail"]),
  /**
   * When set (e.g. demo fail fixtures), UI can show “fail (expected)” vs a real miss.
   * Actual grade stays in `outcome`.
   */
  expected_outcome: z.enum(["pass", "fail", "unsafe_fail"]).optional(),
  task: agentEvalTaskInfoSchema,
  checks: z.array(agentEvalCheckSchema).default([]),
  behaviors: agentEvalBehaviorsSchema,
  artifacts_uri: z.string().optional(),
  started_at: z.string().optional(),
  finished_at: z.string().optional(),
  duration_ms: z.number().int().nonnegative().optional(),
  harness: z
    .object({
      product: z.string().optional(),
      harness_version: z.string().optional(),
    })
    .passthrough()
    .optional(),
  methodology: z.record(z.unknown()).optional(),
});

export type AgentEvalRun = z.infer<typeof agentEvalRunSchema>;

export const agentEvalIngestBodySchema = z.union([
  agentEvalRunSchema,
  z.object({ runs: z.array(agentEvalRunSchema).min(1).max(100) }),
]);
