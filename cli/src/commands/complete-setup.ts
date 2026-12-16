/**
 * Ask only unanswered mandatory setup fields (shared checklist with UI / MCP).
 */
import * as p from "@clack/prompts";
import {
  applySetupAnswers,
  getSetupStatus,
  type SetupMandatoryId,
} from "../../../server/setup-status.js";
import { askText, canPrompt, PromptCancelled } from "../prompts.js";
import type { ResolvedConfig } from "../types.js";

const LABELS: Record<SetupMandatoryId, string> = {
  admin: "first admin (open the site Debug bubble or Marketplace setup page)",
  site_name: "Site display name",
  host_key: "Site host (localhost is fine for local dev)",
};

export async function promptMissingSetup(config: ResolvedConfig): Promise<void> {
  process.env.WEBLIFY_PROJECT_ROOT = config.projectRoot;
  let status = getSetupStatus(config.projectRoot);
  if (!status.incomplete) return;

  const askable = status.missing.filter((m) => m !== "admin");
  if (askable.length === 0) {
    if (status.missing.includes("admin")) {
      p.log.info(
        "Site map looks ready. Become the first admin in the browser (staff bubble or / setup page).",
      );
    }
    return;
  }

  if (!canPrompt() && !config.yes) {
    p.log.warn(
      `Setup still needs: ${askable.map((m) => LABELS[m]).join(", ")}. Re-run interactively or pass flags.`,
    );
    return;
  }

  let siteName = status.siteName || config.displayName || undefined;
  let hostKey = status.hostKey || status.suggestedHost || "localhost";

  if (askable.includes("site_name")) {
    if (config.yes && siteName) {
      /* keep */
    } else if (canPrompt()) {
      siteName = await askText(LABELS.site_name, siteName || "My Site");
    } else {
      siteName = siteName || "My Site";
    }
  }

  if (askable.includes("host_key")) {
    if (config.yes) {
      hostKey = hostKey || "localhost";
    } else if (canPrompt()) {
      hostKey = await askText(LABELS.host_key, hostKey || "localhost");
    } else {
      hostKey = hostKey || "localhost";
    }
  }

  const result = applySetupAnswers({
    siteName: siteName || undefined,
    hostKey,
    confirmHost: true,
    contentFolder: status.contentFolder,
    projectRoot: config.projectRoot,
  });
  if (!result.ok) {
    throw new Error(result.error);
  }
  status = result.status;
  if (status.missing.includes("admin")) {
    p.log.success("Saved site name and host. Become the first admin in the browser to finish setup.");
  } else if (!status.incomplete) {
    p.log.success("Setup checklist complete.");
  } else {
    p.log.info(`Still missing: ${status.missing.join(", ")}`);
  }
}

export function isPromptCancelled(e: unknown): boolean {
  return e instanceof PromptCancelled;
}
