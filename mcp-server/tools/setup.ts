import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { applySetupAnswers, getSetupStatus } from "../../server/setup-status.js";
import { isBootstrapSealed, sealBootstrap } from "../../server/bootstrap-seal.js";
import { ok, fail } from "../lib/respond.js";
import { setupStatusPayload } from "../lib/setup-gate.js";

export function registerSetupTools(mcp: McpServer): void {
  mcp.tool(
    "apply_site_setup",
    "Apply WordPress-style install answers (site name + host key). " +
      "Ask the human first — never invent a public domain; localhost or Droplet IP is fine. " +
      "Does not create the first admin (use the UI / staff bootstrap for that). " +
      "When admin already exists and site fields are complete, seals bootstrap. " +
      "Allowed while setup is incomplete (other content mutates are blocked).",
    {
      siteName: z.string().optional().describe("Display / brand name from the human"),
      hostKey: z
        .string()
        .optional()
        .describe("sites.yml host key: localhost, Droplet IP, or real domain from the human"),
      confirmHost: z
        .boolean()
        .optional()
        .describe("When true without hostKey, confirm suggested/current host"),
    },
    async ({ siteName, hostKey, confirmHost }) => {
      try {
        const applied = applySetupAnswers({
          siteName,
          hostKey,
          confirmHost: confirmHost === true,
          sealIfComplete: false,
        });
        if (!applied.ok) {
          return fail(applied.error, { code: applied.code, tool: "apply_site_setup" });
        }
        const status = getSetupStatus();
        let sealed = false;
        if (!status.incomplete && !isBootstrapSealed()) {
          sealBootstrap("ui-bootstrap");
          sealed = true;
        } else if (!status.incomplete) {
          sealed = isBootstrapSealed();
        }
        return ok(
          {
            tool: "apply_site_setup",
            sealed,
            setup: setupStatusPayload(),
            message: status.incomplete
              ? `Saved. Still missing: ${status.missing.join(", ")}. Ask the human or finish admin in the UI.`
              : sealed
                ? "Setup complete and sealed."
                : "Setup checklist complete.",
          },
          {
            warnings: status.missing.includes("admin")
              ? [
                  {
                    code: "admin_still_required",
                    message:
                      "First admin is still missing — human must finish Become the first admin in the UI (or staff bootstrap).",
                  },
                ]
              : [],
            next_actions: status.incomplete
              ? status.missing.includes("admin")
                ? []
                : [
                    {
                      tool: "apply_site_setup",
                      reason: "Re-call after the human answers remaining fields.",
                      priority: "recommended",
                    },
                  ]
              : [],
          },
        );
      } catch (e) {
        return fail(e instanceof Error ? e.message : String(e), { tool: "apply_site_setup" });
      }
    },
  );
}
