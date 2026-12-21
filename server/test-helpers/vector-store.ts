import fs from "fs";
import os from "os";
import path from "path";
import { vi } from "vitest";
import { __setVectorSearchTestDoubles } from "../vector-search";

const DIMS = 384;

function bucket(word: string): number {
  let h = 2166136261;
  for (let i = 0; i < word.length; i++) h = Math.imul(h ^ word.charCodeAt(i), 16777619);
  return (h >>> 0) % DIMS;
}

/**
 * Embedder double: bag-of-words hashed into 384 dims (plus a small bias so no vector is zero).
 * Texts that share words land closer in cosine space; records every batch.
 */
export function makeFakeEmbedder() {
  const calls: string[][] = [];
  const embedder = vi.fn(async (texts: string[]) => {
    calls.push(texts);
    return texts.map((t) => {
      const v = new Array(DIMS).fill(0.01);
      for (const w of t.toLowerCase().match(/[a-z0-9]+/g) ?? []) v[bucket(w)] += 1;
      const norm = Math.sqrt(v.reduce((s, x) => s + x * x, 0));
      return v.map((x) => x / norm);
    });
  });
  return { embedder, calls, embeddedCount: () => calls.reduce((n, c) => n + c.length, 0) };
}

/** Point vector-search at a fresh LanceDB dir under the OS temp folder. Call `cleanup` in afterEach. */
export function useTempVectorStore() {
  const dbPath = fs.mkdtempSync(path.join(os.tmpdir(), "lancedb-test-"));
  const emb = makeFakeEmbedder();
  __setVectorSearchTestDoubles({ dbPath, embedder: emb.embedder });
  return {
    dbPath,
    emb,
    cleanup() {
      __setVectorSearchTestDoubles(null);
      fs.rmSync(dbPath, { recursive: true, force: true });
    },
  };
}
