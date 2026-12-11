import fs from "fs";
import os from "os";
import path from "path";
import { describe, expect, it } from "vitest";
import { hashSkillVersionDir, listVersionFiles, manifestKey } from "./agent-skills-hash.js";

describe("agent-skills-hash", () => {
  it("hashes deterministically and changes when content changes", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "skill-hash-"));
    try {
      fs.writeFileSync(path.join(dir, "SKILL.md"), "hello\n", "utf-8");
      fs.mkdirSync(path.join(dir, "refs"));
      fs.writeFileSync(path.join(dir, "refs", "a.md"), "a\n", "utf-8");
      const a = hashSkillVersionDir(dir);
      const b = hashSkillVersionDir(dir);
      expect(a).toBe(b);
      expect(listVersionFiles(dir)).toEqual(["SKILL.md", "refs/a.md"]);
      fs.writeFileSync(path.join(dir, "SKILL.md"), "hello!\n", "utf-8");
      expect(hashSkillVersionDir(dir)).not.toBe(a);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("builds manifest keys", () => {
    expect(manifestKey("writer-core", "v1.0")).toBe("writer-core@v1.0");
  });
});
