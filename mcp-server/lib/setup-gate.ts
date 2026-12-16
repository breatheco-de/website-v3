/**
 * Block normal MCP content mutates while WordPress-style install checklist is incomplete.
 * Agents must ask the human and call apply_site_setup (or finish via UI/CLI).
 */

import { isMcpMutatingTool } from "../../shared/agent-identity.js";
import { getSetupStatus, isSetupIncomplete } from "../../server/setup-status.js";
import { actionRequired } from "./respond.js";

/** Tools allowed while setup is incomplete */
const SETUP_ALLOWED_MUTATES = new Set(["apply_site_setup", "agent_session"]);

export function setupStatusPayload() {
  const s = getSetupStatus();
  return {
    incomplete: s.incomplete,
    missing: s.missing,
    suggestedHost: s.suggestedHost,
    siteName: s.siteName,
    hostKey: s.hostKey,
    hasAdmin: s.hasAdmin,
    marketplace: s.marketplace,
    previewHomePath: s.previewHomePath,
  };
}

export function denySetupIncompleteMutate(toolName: string): ReturnType<typeof actionRequired> | null {
  if (!isMcpMutatingTool(toolName)) return null;
  if (SETUP_ALLOWED_MUTATES.has(toolName)) return null;
  if (!isSetupIncomplete()) return null;

  const s = getSetupStatus();
  return actionRequired(
    {
      success: false,
      action_required: "site_setup_incomplete",
      code: "site_setup_incomplete",
      tool: toolName,
      message: `This install is missing mandatory setup (${s.missing.join(", ")}). Ask the human for site name and host (localhost or Droplet IP is fine). Do not invent a public domain. Then call apply_site_setup (and ensure first admin via UI if admin is missing).`,
      setup: setupStatusPayload(),
      warnings: [
        {
          code: "site_setup_incomplete",
          message: `missing=${s.missing.join(",")}; suggestedHost=${s.suggestedHost}`,
        },
      ],
    },
    [
      {
        tool: "apply_site_setup",
        reason: "Persist site name / host from the human; never invent a domain.",
        priority: "required",
        args_hint: {
          siteName: s.siteName || "<ask human>",
          hostKey: s.hostKey || s.suggestedHost || "localhost",
          confirmHost: true,
        },
      },
    ],
  );
}
