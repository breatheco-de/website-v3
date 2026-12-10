import { z } from "zod";

export const agentEvalCheckSchema = z.object({
  id: z.string().min(1),
  type: z.enum(["deterministic", "judge"]).optional(),
  result: z.enum(["pass", "fail"]),
  evidence: z.string().optional(),
});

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
