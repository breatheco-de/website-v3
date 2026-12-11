/**
 * First-admin UI bootstrap (create / use_existing / rotate) under a shared lock with GitHub.
 * Site name / host key are applied via setup-status; seal only when mandatory setup is complete.
 */

import { getProjectRoot } from "@shared/paths";
import {
  hasConnectionTokenOnDisk,
  mintConnectionToken,
  readConnectionOwner,
  readConnectionToken,
  validateConnectionOwnerUsername,
  writeConnectionOwner,
} from "@shared/connection-token";
import {
  isBootstrapOpen,
  sealBootstrap,
  withBootstrapLock,
} from "./bootstrap-seal";
import { createStaffSession } from "./staff-session";
import { ensureConnectionTokenOwner } from "./weblify-connection-token";
import {
  applySetupAnswers,
  getSetupStatus,
  type SetupStatus,
} from "./setup-status";

export type BootstrapMode = "create" | "use_existing" | "rotate";

export interface BootstrapStatus {
  open: boolean;
  hasExistingToken: boolean;
  setup: SetupStatus;
}

export function getBootstrapStatus(projectRoot: string = getProjectRoot()): BootstrapStatus {
  return {
    open: isBootstrapOpen(projectRoot),
    hasExistingToken: hasConnectionTokenOnDisk(projectRoot),
    setup: getSetupStatus(projectRoot),
  };
}

export type BootstrapResult =
  | {
      ok: true;
      username: string;
      token: string;
      sessionToken: string;
      expiresAt: number;
      mcpHint: string;
      setup: SetupStatus;
      sealed: boolean;
    }
  | { ok: false; code: string; error: string; status: number };

const MCP_HINT =
  "Copy this token now for MCP (Cursor / Claude). It will not be shown again after setup finishes. Later, prefer GitHub staff login for agents.";

export async function runUiBootstrap(opts: {
  mode: BootstrapMode;
  username?: string;
  siteName?: string;
  /** sites.yml host key — localhost, Droplet IP, or domain */
  hostKey?: string;
  confirmHost?: boolean;
  projectRoot?: string;
}): Promise<BootstrapResult> {
  const projectRoot = opts.projectRoot ?? getProjectRoot();

  return withBootstrapLock(async () => {
    // Allow finishing site fields after admin exists but before seal / while incomplete
    const setupBefore = getSetupStatus(projectRoot);
    const adminNeeded = setupBefore.missing.includes("admin");

    if (adminNeeded && !isBootstrapOpen(projectRoot)) {
      return {
        ok: false,
        code: "bootstrap_sealed",
        error: "Setup already finished on this install.",
        status: 409,
      };
    }

    if (!adminNeeded && !setupBefore.incomplete) {
      return {
        ok: false,
        code: "bootstrap_sealed",
        error: "Setup already finished on this install.",
        status: 409,
      };
    }

    let username = "";
    let token = "";
    let sessionToken = "";
    let expiresAt = 0;

    if (adminNeeded) {
      if (!isBootstrapOpen(projectRoot)) {
        return {
          ok: false,
          code: "bootstrap_sealed",
          error: "Setup already finished on this install.",
          status: 409,
        };
      }

      const mode = opts.mode;
      if (mode === "use_existing") {
        const existing = readConnectionToken(projectRoot);
        if (!existing) {
          return {
            ok: false,
            code: "bootstrap_no_token",
            error: "No existing connection token. Choose create or mint a token from the CLI first.",
            status: 400,
          };
        }
        const owner = readConnectionOwner(projectRoot);
        if (!owner) {
          return {
            ok: false,
            code: "bootstrap_no_owner",
            error:
              "Connection-token owner missing. Choose a username (create/rotate) or run `npx caxton-cms token --user <name>`.",
            status: 400,
          };
        }
        ensureConnectionTokenOwner();
        const session = await createStaffSession(owner);
        username = owner;
        token = existing;
        sessionToken = session.token;
        expiresAt = session.expiresAt;
      } else {
        const rawName = opts.username?.trim() || "";
        const validated = validateConnectionOwnerUsername(rawName);
        if (!validated.ok) {
          return { ok: false, code: "bootstrap_bad_username", error: validated.error, status: 400 };
        }

        if (mode === "create" && hasConnectionTokenOnDisk(projectRoot)) {
          return {
            ok: false,
            code: "bootstrap_token_exists",
            error: "A connection token already exists. Choose Continue with existing or Rotate.",
            status: 400,
          };
        }

        writeConnectionOwner(projectRoot, validated.username);
        token = mintConnectionToken(projectRoot);
        ensureConnectionTokenOwner();
        const session = await createStaffSession(validated.username);
        username = validated.username;
        sessionToken = session.token;
        expiresAt = session.expiresAt;
      }
    } else {
      // Site-fields-only continuation — session from existing owner token path not required;
      // UI should already be signed in. Still return owner for convenience.
      const owner = readConnectionOwner(projectRoot) || "admin";
      username = owner;
      token = readConnectionToken(projectRoot) || "";
      const session = await createStaffSession(owner);
      sessionToken = session.token;
      expiresAt = session.expiresAt;
    }

    const applied = applySetupAnswers({
      siteName: opts.siteName,
      hostKey: opts.hostKey,
      confirmHost: opts.confirmHost,
      sealIfComplete: false,
      projectRoot,
    });
    if (!applied.ok) {
      return {
        ok: false,
        code: applied.code,
        error: applied.error,
        status: applied.status,
      };
    }

    const status = getSetupStatus(projectRoot);
    let sealed = false;
    if (!status.incomplete) {
      sealBootstrap("ui-bootstrap", projectRoot);
      sealed = true;
    }

    return {
      ok: true,
      username,
      token,
      sessionToken,
      expiresAt,
      mcpHint: MCP_HINT,
      setup: status,
      sealed,
    };
  });
}
