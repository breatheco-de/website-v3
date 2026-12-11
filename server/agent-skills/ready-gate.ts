/**
 * Draft skills (ready: false) are staff-preview only — swarm Bearer cannot download.
 */
import type { AgentSkillMeta } from "@shared/agent-types";

export type SkillsReadVia = "skills_read" | "staff";

export function draftBlockedForMachine(
  meta: AgentSkillMeta | undefined | null,
  via: SkillsReadVia,
): meta is AgentSkillMeta {
  return Boolean(meta && meta.ready === false && via === "skills_read");
}
