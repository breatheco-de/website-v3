/**
 * Backup open work to cloud (staff label) — master switch; local JSON under data/ (works before GCS).
 * Optional mirror to GCS when encrypted store is available.
 */

import fs from "fs";
import path from "path";
import { durabilityConfigGcsKey } from "@shared/gcsKeys";
import { gcs } from "../gcs";
import { isEncryptedGcsAvailable } from "../encrypted-blob-store";
import { child } from "../logger";

const log = child({ module: "durability-config" });

export type DurabilityConfig = {
  surviveRedeploys: boolean;
  updatedAt: number;
};

const DEFAULT: DurabilityConfig = { surviveRedeploys: false, updatedAt: 0 };

let cached: DurabilityConfig | null = null;
let listeners: Array<(cfg: DurabilityConfig) => void> = [];

function localPath(): string {
  return path.join(process.cwd(), "data", "durability-config.json");
}

export function getDurabilityConfig(): DurabilityConfig {
  if (cached) return cached;
  try {
    const p = localPath();
    if (!fs.existsSync(p)) {
      cached = { ...DEFAULT };
      return cached;
    }
    const raw = JSON.parse(fs.readFileSync(p, "utf-8")) as Partial<DurabilityConfig>;
    cached = {
      surviveRedeploys: raw.surviveRedeploys === true,
      updatedAt: typeof raw.updatedAt === "number" ? raw.updatedAt : 0,
    };
    return cached;
  } catch (err) {
    log.warn({ err }, "failed to read durability-config.json — default off");
    cached = { ...DEFAULT };
    return cached;
  }
}

export function isSurviveRedeploysEnabled(): boolean {
  return getDurabilityConfig().surviveRedeploys === true;
}

/** True when the switch is on and encrypted GCS can actually sync. */
export function isSurviveRedeploysActive(): boolean {
  return isSurviveRedeploysEnabled() && isEncryptedGcsAvailable();
}

export function onDurabilityConfigChange(fn: (cfg: DurabilityConfig) => void): () => void {
  listeners.push(fn);
  return () => {
    listeners = listeners.filter((l) => l !== fn);
  };
}

function notify(cfg: DurabilityConfig): void {
  for (const fn of listeners) {
    try {
      fn(cfg);
    } catch (err) {
      log.warn({ err }, "durability config listener failed");
    }
  }
}

export function setSurviveRedeploys(enabled: boolean): DurabilityConfig {
  if (enabled && !isEncryptedGcsAvailable()) {
    throw new Error(
      "Backup open work to cloud needs a GCS bucket and MCP_TOKEN_ENCRYPTION_KEY (64 hex chars) before it can turn on.",
    );
  }
  const cfg: DurabilityConfig = {
    surviveRedeploys: enabled,
    updatedAt: Date.now(),
  };
  const p = localPath();
  const dir = path.dirname(p);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(p, JSON.stringify(cfg, null, 2), "utf-8");
  cached = cfg;
  notify(cfg);
  if (isEncryptedGcsAvailable()) {
    try {
      void gcs.debouncedUpload(
        durabilityConfigGcsKey(),
        Buffer.from(JSON.stringify(cfg, null, 2), "utf-8"),
        "application/json",
      );
    } catch (err) {
      log.warn({ err }, "failed to mirror durability-config to GCS");
    }
  }
  return cfg;
}

/** Test helper. */
export function _resetDurabilityConfigForTests(cfg?: DurabilityConfig): void {
  cached = cfg ? { ...cfg } : null;
}
