/**
 * Steward-minted machine tokens for swarm bots:
 * - skills-read: GET agent-skills API
 * - eval-ingest: POST agent-evals ingest
 *
 * Raw token shown once; only SHA-256 hash persisted under data/.
 */
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { getProjectRoot } from "@shared/paths";

export type MachineTokenKind = "skills_read" | "eval_ingest";

interface TokenRecord {
  hash: string;
  createdAt: string;
  rotatedAt?: string;
}

interface TokenFile {
  skills_read?: TokenRecord;
  eval_ingest?: TokenRecord;
}

const FILE = "agent-machine-tokens.json";

function filePath(): string {
  return path.join(getProjectRoot(), "data", FILE);
}

function load(): TokenFile {
  const p = filePath();
  if (!fs.existsSync(p)) return {};
  try {
    return JSON.parse(fs.readFileSync(p, "utf-8")) as TokenFile;
  } catch {
    return {};
  }
}

function save(data: TokenFile): void {
  const dir = path.dirname(filePath());
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(filePath(), JSON.stringify(data, null, 2) + "\n", "utf-8");
}

function hashToken(raw: string): string {
  return crypto.createHash("sha256").update(raw, "utf8").digest("hex");
}

function envOverride(kind: MachineTokenKind): string | undefined {
  if (kind === "skills_read") return process.env.AGENT_SKILLS_READ_TOKEN?.trim() || undefined;
  return process.env.AGENT_EVAL_INGEST_TOKEN?.trim() || undefined;
}

export function verifyMachineToken(kind: MachineTokenKind, raw: string | undefined | null): boolean {
  if (!raw) return false;
  const env = envOverride(kind);
  if (env && timingSafeEqualString(raw, env)) return true;
  const rec = load()[kind];
  if (!rec?.hash) return false;
  return timingSafeEqualString(hashToken(raw), rec.hash);
}

function timingSafeEqualString(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

/** Mint or rotate; returns raw token (show once). */
export function mintMachineToken(kind: MachineTokenKind): { token: string; createdAt: string } {
  const raw = crypto.randomBytes(32).toString("hex");
  const now = new Date().toISOString();
  const data = load();
  const prev = data[kind];
  data[kind] = {
    hash: hashToken(raw),
    createdAt: prev?.createdAt ?? now,
    rotatedAt: prev ? now : undefined,
  };
  save(data);
  return { token: raw, createdAt: now };
}

export function machineTokenStatus(kind: MachineTokenKind): {
  configured: boolean;
  createdAt?: string;
  rotatedAt?: string;
  envOverride: boolean;
} {
  const env = Boolean(envOverride(kind));
  const rec = load()[kind];
  return {
    configured: env || Boolean(rec?.hash),
    createdAt: rec?.createdAt,
    rotatedAt: rec?.rotatedAt,
    envOverride: env,
  };
}

export function extractBearer(req: { headers: { authorization?: string } }): string | null {
  const h = req.headers.authorization || "";
  if (h.startsWith("Bearer ")) return h.slice(7).trim() || null;
  return null;
}
