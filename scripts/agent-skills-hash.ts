/**
 * Stable content hash for an agent-skills version directory.
 * Sorted relative paths + file bytes → sha256 hex.
 */
import crypto from "crypto";
import fs from "fs";
import path from "path";

export function listVersionFiles(versionDir: string): string[] {
  const out: string[] = [];
  const walk = (dir: string, prefix: string) => {
    for (const name of fs.readdirSync(dir).sort()) {
      const full = path.join(dir, name);
      const rel = prefix ? `${prefix}/${name}` : name;
      const st = fs.statSync(full);
      if (st.isDirectory()) walk(full, rel);
      else out.push(rel.replace(/\\/g, "/"));
    }
  };
  if (fs.existsSync(versionDir)) walk(versionDir, "");
  return out.sort();
}

/** Deterministic sha256 of path list + each file's bytes. */
export function hashSkillVersionDir(versionDir: string): string {
  const hash = crypto.createHash("sha256");
  for (const rel of listVersionFiles(versionDir)) {
    hash.update(rel);
    hash.update("\0");
    hash.update(fs.readFileSync(path.join(versionDir, rel)));
    hash.update("\0");
  }
  return hash.digest("hex");
}

export type AgentSkillsManifest = {
  /** skillId@version → content sha256 */
  versions: Record<string, string>;
};

export function manifestKey(skillId: string, version: string): string {
  return `${skillId}@${version}`;
}

export function loadManifest(filePath: string): AgentSkillsManifest {
  if (!fs.existsSync(filePath)) return { versions: {} };
  try {
    const raw = JSON.parse(fs.readFileSync(filePath, "utf-8")) as AgentSkillsManifest;
    return { versions: raw.versions && typeof raw.versions === "object" ? raw.versions : {} };
  } catch {
    return { versions: {} };
  }
}
