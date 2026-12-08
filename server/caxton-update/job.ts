/**
 * Steward-triggered Caxton engine update: flush → download prebuilt → unpack →
 * spawn apply script (flip/restart/health/rollback/prune).
 */

import { spawn } from "child_process";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { flushUnpushedContent } from "../content-flush";
import {
  pauseContentWrites,
  resumeContentWrites,
  waitForContentWritesInFlight,
} from "../content-write-pause";
import { child } from "../logger";
import {
  downloadToFile,
  fetchLatestCaxtonRelease,
  getUpdateRepo,
  readRemoteText,
  type CaxtonReleaseInfo,
} from "./github-releases";
import { getCaxtonHome, inspectCaxtonLayout, readVersionFile } from "./layout";
import { readUpdateState, writeUpdateState } from "./state";

const log = child({ module: "caxton-update/job" });

let jobRunning = false;

export function isCaxtonUpdateJobRunning(): boolean {
  return jobRunning || readUpdateState().running === true;
}

function sha256File(filePath: string): string {
  const hash = crypto.createHash("sha256");
  hash.update(fs.readFileSync(filePath));
  return hash.digest("hex");
}

async function verifyChecksum(tarballPath: string, checksumUrl: string | null): Promise<void> {
  if (!checksumUrl) {
    log.warn("No checksum asset on release — skipping verify");
    return;
  }
  const text = await readRemoteText(checksumUrl);
  const expected = text.trim().split(/\s+/)[0]?.toLowerCase();
  if (!expected || expected.length < 32) throw new Error("Invalid checksum file from release");
  const actual = sha256File(tarballPath).toLowerCase();
  if (actual !== expected) throw new Error("Release tarball checksum mismatch");
}

export async function refreshLatestReleaseCheck(): Promise<{
  layout: ReturnType<typeof inspectCaxtonLayout>;
  state: ReturnType<typeof readUpdateState>;
}> {
  const home = getCaxtonHome();
  const layout = inspectCaxtonLayout(home);
  if (!layout.marketplace) {
    return { layout, state: readUpdateState(home) };
  }
  const result = await fetchLatestCaxtonRelease(getUpdateRepo());
  if (result.ok) {
    const state = writeUpdateState(
      {
        lastCheckedAt: new Date().toISOString(),
        lastCheckError: null,
        latestVersion: result.release.version,
        latestTarballUrl: result.release.tarballUrl,
        latestHtmlUrl: result.release.htmlUrl,
      },
      home,
    );
    return { layout, state };
  }
  // Keep lastCheckedAt as last *successful* check (R2-4a).
  const state = writeUpdateState(
    {
      lastCheckError: result.error,
    },
    home,
  );
  return { layout, state };
}

function spawnApplyScript(home: string, newVer: string, prevVer: string | null): void {
  const script = path.join(home, "marketplace", "apply-caxton-update.sh");
  if (!fs.existsSync(script)) {
    throw new Error(`Missing apply script at ${script}`);
  }
  const childProc = spawn("bash", [script, newVer, prevVer || "none"], {
    detached: true,
    stdio: "ignore",
    cwd: home,
  });
  childProc.unref();
}

/**
 * Background update job. Caller must have already authorized the steward.
 */
export async function startCaxtonUpdateJob(opts: {
  targetVersion?: string | null;
  author?: string | null;
}): Promise<{ ok: true } | { ok: false; error: string; status?: number }> {
  const home = getCaxtonHome();
  const layout = inspectCaxtonLayout(home);

  if (!layout.marketplace) {
    return { ok: false, error: "Caxton updates are only available on Marketplace Droplet installs.", status: 400 };
  }
  if (!layout.layoutSupported) {
    return {
      ok: false,
      error: "Rebuild from a new snapshot to enable updates (this install uses the old flat layout).",
      status: 400,
    };
  }
  if (jobRunning || readUpdateState(home).running) {
    return { ok: false, error: "An update is already running.", status: 409 };
  }

  jobRunning = true;
  writeUpdateState(
    {
      running: true,
      ok: null,
      phase: "checking",
      message: "Looking up the release…",
      targetVersion: opts.targetVersion ?? null,
      previousVersion: layout.runningVersion,
    },
    home,
  );

  // Run async so HTTP can return 202
  void (async () => {
    try {
      let release: CaxtonReleaseInfo;
      const latest = await fetchLatestCaxtonRelease(getUpdateRepo());
      if (!latest.ok) {
        throw new Error(latest.error);
      }
      release = latest.release;
      if (opts.targetVersion && opts.targetVersion !== release.version) {
        // For v1 we only support updating to latest prebuilt release
        throw new Error(`Only the latest release (${release.version}) can be installed right now.`);
      }
      if (layout.runningVersion && layout.runningVersion === release.version) {
        throw new Error(`Already running ${release.version}.`);
      }

      writeUpdateState(
        {
          phase: "flushing",
          message: "Saving your latest content edits to Git…",
          targetVersion: release.version,
          latestVersion: release.version,
          latestTarballUrl: release.tarballUrl,
          latestHtmlUrl: release.htmlUrl,
          lastCheckError: null,
          lastCheckedAt: new Date().toISOString(),
        },
        home,
      );

      pauseContentWrites(180);
      await waitForContentWritesInFlight();
      const flush = await flushUnpushedContent();
      if (!flush.ok) {
        const conflicts = flush.sites.flatMap((s) =>
          s.remaining.filter((r) => r.reason === "conflict").map((r) => r.file),
        );
        const detail =
          conflicts.length > 0
            ? `Resolve sync conflicts first: ${conflicts.slice(0, 5).join(", ")}`
            : "Some edits could not be pushed. Fix Sync, then try Update again.";
        throw new Error(detail);
      }

      writeUpdateState({ phase: "downloading", message: `Downloading Caxton ${release.version}…` }, home);
      const tmpDir = fs.mkdtempSync(path.join(home, "data", "caxton-update-"));
      const tarballPath = path.join(tmpDir, `caxton-release-${release.version}.tgz`);
      await downloadToFile(release.tarballUrl, tarballPath);
      await verifyChecksum(tarballPath, release.checksumUrl);

      writeUpdateState({ phase: "unpacking", message: `Unpacking ${release.version}…` }, home);
      const releaseDir = path.join(home, "releases", release.version);
      if (fs.existsSync(releaseDir)) {
        fs.rmSync(releaseDir, { recursive: true, force: true });
      }
      fs.mkdirSync(path.join(home, "releases"), { recursive: true });
      const extractDir = path.join(tmpDir, "extract");
      fs.mkdirSync(extractDir);
      await new Promise<void>((resolve, reject) => {
        const tar = spawn("tar", ["-xzf", tarballPath, "-C", extractDir], { stdio: "ignore" });
        tar.on("error", reject);
        tar.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`tar exit ${code}`))));
      });
      const staged = path.join(extractDir, "caxton");
      if (!fs.existsSync(path.join(staged, "dist", "index.js"))) {
        throw new Error("Release tarball missing dist/index.js (not a prebuilt Caxton release).");
      }
      fs.renameSync(staged, releaseDir);
      if (!readVersionFile(releaseDir)) {
        fs.writeFileSync(path.join(releaseDir, "CAXTON_VERSION"), release.version + "\n");
      }
      fs.rmSync(tmpDir, { recursive: true, force: true });

      writeUpdateState(
        {
          phase: "flipping",
          message: "Installing the new version and restarting…",
          targetVersion: release.version,
        },
        home,
      );
      // apply script owns flip/restart/health/rollback/prune; this process will die on restart
      spawnApplyScript(home, release.version, layout.runningVersion);
      log.info(
        { version: release.version, prev: layout.runningVersion, author: opts.author },
        "Caxton update apply script spawned",
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      log.error({ err }, "Caxton update failed");
      resumeContentWrites();
      writeUpdateState(
        {
          running: false,
          ok: false,
          phase: "failed",
          message,
        },
        home,
      );
      jobRunning = false;
    }
  })();

  return { ok: true };
}
