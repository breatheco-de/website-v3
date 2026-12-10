/**
 * CI: every AGENT_SKILLS pin resolves on disk; frontmatter has required keys;
 * registry instance pins validate.
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import {
  AGENT_SKILLS,
  agentSkillDir,
  validateAgentSkillPins,
} from "../shared/agent-types.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const errors: string[] = [];

for (const e of validateAgentSkillPins()) errors.push(e);

for (const skill of AGENT_SKILLS) {
  const dir = path.join(root, agentSkillDir(skill.type, skill.skillId, skill.version));
  const skillMd = path.join(dir, "SKILL.md");
  if (!fs.existsSync(skillMd)) {
    errors.push(`Missing ${path.relative(root, skillMd)}`);
    continue;
  }
  const text = fs.readFileSync(skillMd, "utf-8");
  if (!text.startsWith("---")) {
    errors.push(`${skill.skillId}: SKILL.md missing frontmatter`);
    continue;
  }
  const end = text.indexOf("\n---", 3);
  const fm = end === -1 ? "" : text.slice(3, end);
  for (const key of ["name", "description", "version", "agent_type"]) {
    if (!new RegExp(`^${key}:`, "m").test(fm)) {
      errors.push(`${skill.skillId}: frontmatter missing ${key}`);
    }
  }
}

if (errors.length) {
  console.error("[check-agent-skills] FAILED");
  for (const e of errors) console.error(" -", e);
  process.exit(1);
}
console.log(`[check-agent-skills] OK (${AGENT_SKILLS.length} skills)`);
