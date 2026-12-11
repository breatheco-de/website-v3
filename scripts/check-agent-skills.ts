/**
 * CI: every AGENT_SKILLS pin resolves on disk; frontmatter keys + version match;
 * registry instance pins lockstep; content hashes vs agent-skills/manifest.json
 * (ready → fail on drift; draft → warn only).
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import {
  AGENT_SKILLS,
  agentSkillDir,
  validateAgentSkillPins,
} from "../shared/agent-types.js";
import {
  hashSkillVersionDir,
  loadManifest,
  manifestKey,
} from "./agent-skills-hash.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const manifestPath = path.join(root, "agent-skills", "manifest.json");
const errors: string[] = [];
const warnings: string[] = [];

for (const e of validateAgentSkillPins()) errors.push(e);

const manifest = loadManifest(manifestPath);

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
  const versionMatch = fm.match(/^version:\s*(\S+)/m);
  const fmVersion = versionMatch?.[1];
  if (fmVersion && fmVersion !== skill.version) {
    errors.push(
      `${skill.skillId}: frontmatter version ${fmVersion} != catalog/folder ${skill.version}`,
    );
  }

  const key = manifestKey(skill.skillId, skill.version);
  const actual = hashSkillVersionDir(dir);
  const expected = manifest.versions[key];
  if (!expected) {
    if (skill.ready) {
      errors.push(
        `${key}: missing manifest hash (ready skills must be recorded in agent-skills/manifest.json)`,
      );
    } else {
      warnings.push(
        `${key}: missing manifest hash (draft — refresh manifest when iterating; ready will freeze it)`,
      );
    }
  } else if (expected !== actual) {
    if (skill.ready) {
      errors.push(
        `${key}: content drift (ready versions are immutable). Copy to a new vX.Y, leave this tree unchanged, bump catalog + instance pins, add a new manifest entry.`,
      );
    } else {
      warnings.push(
        `${key}: content changed under draft version (allowed). Refresh agent-skills/manifest.json; flipping ready freezes this hash.`,
      );
    }
  }
}

// Historical version folders that already have a manifest entry must stay frozen
for (const skill of AGENT_SKILLS) {
  const skillRoot = path.join(root, "agent-skills", skill.type, skill.skillId);
  if (!fs.existsSync(skillRoot)) continue;
  for (const name of fs.readdirSync(skillRoot)) {
    const full = path.join(skillRoot, name);
    if (!fs.statSync(full).isDirectory()) continue;
    if (!/^v\d+\.\d+/.test(name)) continue;
    if (name === skill.version) continue; // already checked above
    const key = manifestKey(skill.skillId, name);
    const expected = manifest.versions[key];
    if (!expected) continue;
    const actual = hashSkillVersionDir(full);
    if (actual !== expected) {
      errors.push(
        `${key}: historical version content drift (immutable once recorded in manifest)`,
      );
    }
  }
}

if (warnings.length) {
  console.warn("[check-agent-skills] WARNINGS");
  for (const w of warnings) console.warn(` - ${w}`);
}

if (errors.length) {
  console.error("[check-agent-skills] FAILED");
  for (const e of errors) console.error(` - ${e}`);
  process.exit(1);
}
console.log(`[check-agent-skills] OK (${AGENT_SKILLS.length} skills)`);
