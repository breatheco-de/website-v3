import fs from "fs";
import path from "path";
import { getCaxtonHome } from "./layout";

export type CaxtonUpdatePhase =
  | "idle"
  | "checking"
  | "flushing"
  | "downloading"
  | "unpacking"
  | "flipping"
  | "restarting"
  | "health"
  | "pruning"
  | "rolling_back"
  | "done"
  | "failed";

export type CaxtonUpdateState = {
  running: boolean;
  ok: boolean | null;
  phase: CaxtonUpdatePhase;
  message: string;
  targetVersion: string | null;
  previousVersion: string | null;
  updatedAt: string | null;
  lastCheckedAt: string | null;
  lastCheckError: string | null;
  latestVersion: string | null;
  latestTarballUrl: string | null;
  latestHtmlUrl: string | null;
};

const DEFAULT_STATE: CaxtonUpdateState = {
  running: false,
  ok: null,
  phase: "idle",
  message: "",
  targetVersion: null,
  previousVersion: null,
  updatedAt: null,
  lastCheckedAt: null,
  lastCheckError: null,
  latestVersion: null,
  latestTarballUrl: null,
  latestHtmlUrl: null,
};

export function statePath(home: string = getCaxtonHome()): string {
  return path.join(home, "data", "caxton-update-state.json");
}

export function readUpdateState(home: string = getCaxtonHome()): CaxtonUpdateState {
  try {
    const p = statePath(home);
    if (!fs.existsSync(p)) return { ...DEFAULT_STATE };
    const raw = JSON.parse(fs.readFileSync(p, "utf-8")) as Partial<CaxtonUpdateState>;
    return { ...DEFAULT_STATE, ...raw };
  } catch {
    return { ...DEFAULT_STATE };
  }
}

export function writeUpdateState(
  patch: Partial<CaxtonUpdateState>,
  home: string = getCaxtonHome(),
): CaxtonUpdateState {
  const dir = path.join(home, "data");
  fs.mkdirSync(dir, { recursive: true });
  const next: CaxtonUpdateState = {
    ...readUpdateState(home),
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  fs.writeFileSync(statePath(home), JSON.stringify(next, null, 2) + "\n");
  return next;
}
