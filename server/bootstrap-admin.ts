/**
 * First-admin UI bootstrap (create / use_existing / rotate) under a shared lock with GitHub.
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

export type BootstrapMode = "create" | "use_existing" | "rotate";

export interface BootstrapStatus {
  open: boolean;
  hasExistingToken: boolean;
}

export function getBootstrapStatus(projectRoot: string = getProjectRoot()): BootstrapStatus {
  return {
    open: isBootstrapOpen(projectRoot),
    hasExistingToken: hasConnectionTokenOnDisk(projectRoot),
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
    }
  | { ok: false; code: string; error: string; status: number };

const MCP_HINT =
  "Copy this token now for MCP (Cursor / Claude). It will not be shown again after setup finishes. Later, prefer GitHub staff login for agents.";

export async function runUiBootstrap(opts: {
  mode: BootstrapMode;
  username?: string;
  projectRoot?: string;
}): Promise<BootstrapResult> {
  const projectRoot = opts.projectRoot ?? getProjectRoot();

  return withBootstrapLock(async () => {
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
          error: "Connection-token owner missing. Choose a username (create/rotate) or run `npx caxton-cms token --user <name>`.",
          status: 400,
        };
      }
      ensureConnectionTokenOwner();
      const session = await createStaffSession(owner);
      const token = existing;
      sealBootstrap("ui-bootstrap", projectRoot);
      return {
        ok: true,
        username: owner,
        token,
        sessionToken: session.token,
        expiresAt: session.expiresAt,
        mcpHint: MCP_HINT,
      };
    }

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
    const token = mintConnectionToken(projectRoot);
    ensureConnectionTokenOwner();
    const session = await createStaffSession(validated.username);
    sealBootstrap("ui-bootstrap", projectRoot);

    return {
      ok: true,
      username: validated.username,
      token,
      sessionToken: session.token,
      expiresAt: session.expiresAt,
      mcpHint: MCP_HINT,
    };
  });
}
