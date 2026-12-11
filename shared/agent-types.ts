/**
 * Code-seeded agent types + instances + skill pins (engine pack).
 * Skills live under agent-skills/<type>/<skill>/vX.Y/ — not site_*.
 * MCP roles stay in agentic-swarm-roles.ts; no hard role↔type link.
 */

export const AGENT_TYPE_IDS = [
  "ideator",
  "writer",
  "reviewer",
  "orchestrator",
  "auditor",
  "webmaster",
  "evaluator",
] as const;

export type AgentTypeId = (typeof AGENT_TYPE_IDS)[number];

export interface AgentSkillPin {
  skillId: string;
  /** Semver folder under agent-skills/<type>/<skillId>/ */
  version: string;
}

export interface AgentTypeDef {
  id: AgentTypeId;
  label: string;
  description: string;
  /** Org-chart cluster label */
  group: string;
}

export interface AgentInstanceDef {
  id: string;
  type: AgentTypeId;
  label: string;
  /** Pins relative to this instance's type folder (and shared type skills). */
  skillPins: AgentSkillPin[];
}

export interface AgentSkillMeta {
  /** Matches folder name under agent-skills/<type>/ */
  skillId: string;
  type: AgentTypeId;
  /** Display name */
  label: string;
  /** Current pin version folder */
  version: string;
  /** false → draft / not confirmed badge */
  ready: boolean;
}

export const AGENT_TYPES_BY_ID: Record<AgentTypeId, AgentTypeDef> = {
  ideator: {
    id: "ideator",
    label: "Ideator",
    description: "Researches opportunities and files CMS idea proposals.",
    group: "Ideators",
  },
  writer: {
    id: "writer",
    label: "Writer",
    description: "Drafts and refreshes page copy from approved ideas by funnel stage.",
    group: "Writers",
  },
  reviewer: {
    id: "reviewer",
    label: "Reviewer",
    description: "Reviews proposals and produces readable review reports.",
    group: "Review & Publishing",
  },
  orchestrator: {
    id: "orchestrator",
    label: "Orchestrator",
    description:
      "Boss of Ideator, Writer, and Reviewer — coordinates stalls, overlaps, digests; read-only by default.",
    group: "Orchestration",
  },
  auditor: {
    id: "auditor",
    label: "Auditor",
    description: "Audits landings and site integrity; files findings as proposals when needed.",
    group: "Auditors",
  },
  webmaster: {
    id: "webmaster",
    label: "Webmaster",
    description: "Site structure and technical SEO ops (skills TBD).",
    group: "Site Structure & SEO",
  },
  evaluator: {
    id: "evaluator",
    label: "Evaluator",
    description:
      "Runs caxton-evals for any swarm agent that has tasks (Writer first; more skills later), ingests to Agents → Evals, reports pass/fail. Does not write CMS content.",
    group: "Evals",
  },
};

/** Canonical skill catalog (one folder each under agent-skills/). */
export const AGENT_SKILLS: readonly AgentSkillMeta[] = [
  {
    skillId: "writer-core",
    type: "writer",
    label: "4geeks.com writer",
    version: "v1.0",
    ready: true,
  },
  {
    skillId: "write-for-success",
    type: "writer",
    label: "write-for-success",
    version: "v1.0",
    ready: true,
  },
  {
    skillId: "blueprint-to-story",
    type: "writer",
    label: "blueprint-to-story",
    version: "v1.0",
    ready: true,
  },
  {
    skillId: "anti-slop-pass",
    type: "writer",
    label: "anti-slop-pass",
    version: "v1.0",
    ready: true,
  },
  {
    skillId: "tofu-playbook",
    type: "writer",
    label: "Writer TOFU playbook",
    version: "v1.0",
    ready: true,
  },
  {
    skillId: "mofu-playbook",
    type: "writer",
    label: "Writer MOFU playbook",
    version: "v1.0",
    ready: true,
  },
  {
    skillId: "bofu-playbook",
    type: "writer",
    label: "Writer BOFU playbook",
    version: "v1.0",
    ready: true,
  },
  {
    skillId: "bofu-landings-playbook",
    type: "writer",
    label: "Writer BOFU landings playbook",
    version: "v1.0",
    ready: true,
  },
  {
    skillId: "ideator-core",
    type: "ideator",
    label: "4geeks.com ideator",
    version: "v1.0",
    ready: true,
  },
  {
    skillId: "locale-follow-up",
    type: "ideator",
    label: "4geeks.com locale follow-up",
    version: "v1.0",
    ready: true,
  },
  {
    skillId: "orchestrator-core",
    type: "orchestrator",
    label: "4geeks.com orchestrator",
    version: "v1.1",
    ready: true,
  },
  {
    skillId: "daily-content-agent-report",
    type: "orchestrator",
    label: "daily-content-agent-report",
    version: "v1.0",
    ready: false,
  },
  {
    skillId: "readable-proposal-review-report",
    type: "reviewer",
    label: "Readable proposal review report",
    version: "v1.0",
    ready: false,
  },
  {
    skillId: "auditor-landings-integrity",
    type: "auditor",
    label: "Auditor landings integrity",
    version: "v1.0",
    ready: true,
  },
  {
    skillId: "evaluator-core",
    type: "evaluator",
    label: "4geeks.com evaluator",
    version: "v1.2",
    ready: true,
  },
] as const;

const WRITER_SHARED: AgentSkillPin[] = [
  { skillId: "writer-core", version: "v1.0" },
  { skillId: "write-for-success", version: "v1.0" },
  { skillId: "blueprint-to-story", version: "v1.0" },
  { skillId: "anti-slop-pass", version: "v1.0" },
];

const IDEATOR_SHARED: AgentSkillPin[] = [
  { skillId: "ideator-core", version: "v1.0" },
  { skillId: "locale-follow-up", version: "v1.0" },
];

export const AGENT_INSTANCES: readonly AgentInstanceDef[] = [
  {
    id: "writer-tofu",
    type: "writer",
    label: "Writer: TOFU",
    skillPins: [...WRITER_SHARED, { skillId: "tofu-playbook", version: "v1.0" }],
  },
  {
    id: "writer-mofu",
    type: "writer",
    label: "Writer: MOFU",
    skillPins: [...WRITER_SHARED, { skillId: "mofu-playbook", version: "v1.0" }],
  },
  {
    id: "writer-bofu",
    type: "writer",
    label: "Writer: BOFU",
    skillPins: [
      ...WRITER_SHARED,
      { skillId: "bofu-playbook", version: "v1.0" },
      { skillId: "bofu-landings-playbook", version: "v1.0" },
    ],
  },
  {
    id: "ideator-current-demand",
    type: "ideator",
    label: "Current demand",
    skillPins: [...IDEATOR_SHARED],
  },
  {
    id: "ideator-future-demand",
    type: "ideator",
    label: "Future demand",
    skillPins: [...IDEATOR_SHARED],
  },
  {
    id: "ideator-refresh-tier",
    type: "ideator",
    label: "Refresh Tier",
    skillPins: [...IDEATOR_SHARED],
  },
  {
    id: "ideator-ai-visibility",
    type: "ideator",
    label: "AI visibility",
    skillPins: [...IDEATOR_SHARED],
  },
  {
    id: "ideator-llm-readiness",
    type: "ideator",
    label: "LLM readiness",
    skillPins: [...IDEATOR_SHARED],
  },
  {
    id: "orchestrator-4g-cms",
    type: "orchestrator",
    label: "4G CMS",
    skillPins: [
      { skillId: "orchestrator-core", version: "v1.1" },
      { skillId: "daily-content-agent-report", version: "v1.0" },
    ],
  },
  {
    id: "reviewer-proposal",
    type: "reviewer",
    label: "Proposal Reviewer",
    skillPins: [{ skillId: "readable-proposal-review-report", version: "v1.0" }],
  },
  {
    id: "auditor-landings",
    type: "auditor",
    label: "Auditor: Landings",
    skillPins: [{ skillId: "auditor-landings-integrity", version: "v1.0" }],
  },
  {
    id: "webmaster",
    type: "webmaster",
    label: "Webmaster",
    skillPins: [],
  },
  {
    id: "evaluator-caxton",
    type: "evaluator",
    label: "Evaluator: Caxton",
    skillPins: [{ skillId: "evaluator-core", version: "v1.2" }],
  },
] as const;

export function getAgentSkillMeta(skillId: string): AgentSkillMeta | undefined {
  return AGENT_SKILLS.find((s) => s.skillId === skillId);
}

export function getAgentInstance(id: string): AgentInstanceDef | undefined {
  return AGENT_INSTANCES.find((i) => i.id === id);
}

/** Relative path from package root: agent-skills/<type>/<skillId>/<version> */
export function agentSkillDir(type: AgentTypeId, skillId: string, version: string): string {
  return `agent-skills/${type}/${skillId}/${version}`;
}

export function resolveSkillPinVersion(skillId: string, version?: string): string | null {
  const meta = getAgentSkillMeta(skillId);
  if (!meta) return null;
  if (!version || version === "current" || version === "pin") return meta.version;
  return version;
}

/**
 * Validate instance pins against a skill catalog: known id, matching type,
 * and lockstep version (pin.version === catalog version).
 */
export function collectPinValidationErrors(
  instances: readonly AgentInstanceDef[],
  skills: readonly AgentSkillMeta[],
): string[] {
  const errors: string[] = [];
  const byId = new Map(skills.map((s) => [s.skillId, s]));
  for (const inst of instances) {
    for (const pin of inst.skillPins) {
      const meta = byId.get(pin.skillId);
      if (!meta) {
        errors.push(`Instance ${inst.id} pins unknown skill ${pin.skillId}`);
        continue;
      }
      if (meta.type !== inst.type) {
        errors.push(
          `Instance ${inst.id} (type ${inst.type}) pins ${pin.skillId} typed as ${meta.type}`,
        );
      }
      if (pin.version !== meta.version) {
        errors.push(
          `Instance ${inst.id} pins ${pin.skillId}@${pin.version} but catalog is ${meta.version} (lockstep required)`,
        );
      }
    }
  }
  return errors;
}

/** Validate every instance pin exists in AGENT_SKILLS with matching type and version. */
export function validateAgentSkillPins(): string[] {
  return collectPinValidationErrors(AGENT_INSTANCES, AGENT_SKILLS);
}
