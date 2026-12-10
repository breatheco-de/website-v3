/**
 * Emit agent_skill_pins_changed for Agents → Webhooks subscribers.
 * Call after a pin bump / release; payload never includes machine tokens.
 */
import { emitEvent } from "../events/event-store";
import { getDefaultContentFolder } from "../site-config";
import { AGENT_SKILLS } from "@shared/agent-types";

export function emitAgentSkillPinsChanged(opts?: {
  skillId?: string;
  oldVersion?: string;
  newVersion?: string;
  site?: string;
}) {
  const skillId = opts?.skillId;
  const meta = skillId ? AGENT_SKILLS.find((s) => s.skillId === skillId) : undefined;
  return emitEvent({
    site: opts?.site ?? getDefaultContentFolder(),
    type: "agent_skill_pins_changed",
    payload: {
      skillId: skillId ?? null,
      type: meta?.type ?? null,
      oldVersion: opts?.oldVersion ?? null,
      newVersion: opts?.newVersion ?? meta?.version ?? null,
      pins: AGENT_SKILLS.map((s) => ({
        skillId: s.skillId,
        type: s.type,
        version: s.version,
        ready: s.ready,
      })),
      fetchHint: skillId && meta
        ? {
            bundle: `/api/agent-skills/${meta.type}/${meta.skillId}/${opts?.newVersion ?? meta.version}/bundle`,
            skillMd: `/api/agent-skills/${meta.type}/${meta.skillId}/${opts?.newVersion ?? meta.version}/SKILL.md`,
          }
        : { catalog: "/api/agent-skills", pins: "/api/agent-skills/pins" },
    },
  });
}
