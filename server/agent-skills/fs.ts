/**
 * Resolve agent-skills paths from the engine package root.
 */
import fs from "fs";
import path from "path";
import { getPackageRoot } from "@shared/paths";
import {
  AGENT_SKILLS,
  AGENT_TYPES_BY_ID,
  AGENT_INSTANCES,
  agentSkillDir,
  getAgentSkillMeta,
  resolveSkillPinVersion,
  type AgentTypeId,
} from "@shared/agent-types";

export function agentSkillsRoot(): string {
  return path.join(getPackageRoot(), "agent-skills");
}

export function resolveSkillVersionDir(
  type: string,
  skillId: string,
  version?: string,
): { dir: string; type: AgentTypeId; skillId: string; version: string } | null {
  const meta = getAgentSkillMeta(skillId);
  if (!meta) return null;
  if (type !== meta.type) return null;
  const resolved = resolveSkillPinVersion(skillId, version);
  if (!resolved) return null;
  const dir = path.join(getPackageRoot(), agentSkillDir(meta.type, skillId, resolved));
  if (!fs.existsSync(dir)) return null;
  return { dir, type: meta.type, skillId, version: resolved };
}

/** Safe join under skill version dir; rejects .. and absolute escapes. */
export function resolveSafeSkillFile(versionDir: string, relativePath: string): string | null {
  const cleaned = relativePath.replace(/^\/+/, "").replace(/\\/g, "/");
  if (!cleaned || cleaned.includes("\0") || cleaned.split("/").includes("..")) return null;
  const full = path.resolve(versionDir, cleaned);
  const root = path.resolve(versionDir);
  if (full !== root && !full.startsWith(root + path.sep)) return null;
  if (!fs.existsSync(full) || !fs.statSync(full).isFile()) return null;
  return full;
}

export function listSkillFiles(versionDir: string): string[] {
  const out: string[] = [];
  const walk = (dir: string, prefix: string) => {
    for (const name of fs.readdirSync(dir)) {
      const full = path.join(dir, name);
      const rel = prefix ? `${prefix}/${name}` : name;
      const st = fs.statSync(full);
      if (st.isDirectory()) walk(full, rel);
      else out.push(rel.replace(/\\/g, "/"));
    }
  };
  walk(versionDir, "");
  return out.sort();
}

export function buildSkillsCatalog() {
  return {
    types: AGENT_TYPE_IDS_SAFE(),
    instances: AGENT_INSTANCES.map((i) => ({
      id: i.id,
      type: i.type,
      label: i.label,
      skillPins: i.skillPins,
    })),
    skills: AGENT_SKILLS.map((s) => ({
      skillId: s.skillId,
      type: s.type,
      label: s.label,
      version: s.version,
      ready: s.ready,
    })),
    pins: AGENT_SKILLS.map((s) => ({
      skillId: s.skillId,
      type: s.type,
      version: s.version,
      ready: s.ready,
    })),
  };
}

function AGENT_TYPE_IDS_SAFE() {
  return Object.values(AGENT_TYPES_BY_ID).map((t) => ({
    id: t.id,
    label: t.label,
    description: t.description,
    group: t.group,
  }));
}

export function buildPinsOnly() {
  return {
    pins: AGENT_SKILLS.map((s) => ({
      skillId: s.skillId,
      type: s.type,
      version: s.version,
      ready: s.ready,
    })),
  };
}
