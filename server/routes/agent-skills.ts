import type { Express, Request, Response } from "express";
import fs from "fs";
import path from "path";
import { spawn } from "child_process";
import { api } from "../rate-limit/api.js";
import { requireStaffSession } from "./_helpers";
import {
  buildPinsOnly,
  buildSkillsCatalog,
  resolveSafeSkillFile,
  resolveSkillVersionDir,
} from "../agent-skills/fs";
import {
  extractBearer,
  mintMachineToken,
  machineTokenStatus,
  verifyMachineToken,
} from "../agent-machine-tokens";
import {
  getCosEvalIngestStatus,
  mintCosEvalIngestIfMissing,
} from "../agent-swarm/machine-tokens-cos";
import { getAgentSkillMeta } from "@shared/agent-types";
import * as userStore from "../user-store";
import { emitAgentSkillPinsChanged } from "../agent-skills/emit-pins-changed";
import {
  draftBlockedForMachine,
  type SkillsReadVia,
} from "../agent-skills/ready-gate";
import { isSwarmWebhookHookId } from "@shared/cos-event-webhooks";
import {
  listEnabledHooksForType,
  loadEventWebhookConfigSafe,
} from "../events/event-webhooks";
import type { SiteContext } from "../site-manager";

type SkillsReadAuth = { ok: false } | { ok: true; via: SkillsReadVia };

async function resolveSkillsReadAuth(req: Request, res: Response): Promise<SkillsReadAuth> {
  const bearer = extractBearer(req);
  if (verifyMachineToken("skills_read", bearer)) return { ok: true, via: "skills_read" };
  const auth = await requireStaffSession(req, res);
  if (!auth.authorized) return { ok: false };
  return { ok: true, via: "staff" };
}

function sendDraftForbidden(res: Response, skillId: string): void {
  res.status(403).json({ error: "Skill not ready", skillId, ready: false });
}

function cacheHeaders(res: Response, immutable: boolean): void {
  if (immutable) {
    res.setHeader("Cache-Control", "private, max-age=300");
  } else {
    res.setHeader("Cache-Control", "private, max-age=60");
  }
}

export function registerAgentSkillsRoutes(app: Express): void {
  api.get(app, "/api/agent-skills", { rate: "publicRead" }, async (req, res) => {
    const auth = await resolveSkillsReadAuth(req, res);
    if (!auth.ok) {
      if (!res.headersSent) res.status(401).json({ error: "Authorization required" });
      return;
    }
    cacheHeaders(res, false);
    res.json(buildSkillsCatalog());
  });

  api.get(app, "/api/agent-skills/pins", { rate: "publicRead" }, async (req, res) => {
    const auth = await resolveSkillsReadAuth(req, res);
    if (!auth.ok) {
      if (!res.headersSent) res.status(401).json({ error: "Authorization required" });
      return;
    }
    cacheHeaders(res, false);
    res.json(buildPinsOnly());
  });

  api.get(
    app,
    "/api/agent-skills/:type/:skill/:version/SKILL.md",
    { rate: "publicRead" },
    async (req, res) => {
      const auth = await resolveSkillsReadAuth(req, res);
      if (!auth.ok) {
        if (!res.headersSent) res.status(401).json({ error: "Authorization required" });
        return;
      }
      const meta = getAgentSkillMeta(String(req.params.skill));
      if (draftBlockedForMachine(meta, auth.via)) {
        sendDraftForbidden(res, meta.skillId);
        return;
      }
      const resolved = resolveSkillVersionDir(
        String(req.params.type),
        String(req.params.skill),
        String(req.params.version),
      );
      if (!resolved) {
        res.status(404).json({ error: "Skill version not found" });
        return;
      }
      const skillMd = path.join(resolved.dir, "SKILL.md");
      if (!fs.existsSync(skillMd)) {
        res.status(404).json({ error: "SKILL.md missing" });
        return;
      }
      cacheHeaders(res, true);
      res.type("text/markdown; charset=utf-8");
      res.send(fs.readFileSync(skillMd, "utf-8"));
    },
  );

  // Pin alias without version segment: /api/agent-skills/:type/:skill/SKILL.md
  api.get(app, "/api/agent-skills/:type/:skill/SKILL.md", { rate: "publicRead" }, async (req, res) => {
    const auth = await resolveSkillsReadAuth(req, res);
    if (!auth.ok) {
      if (!res.headersSent) res.status(401).json({ error: "Authorization required" });
      return;
    }
    const meta = getAgentSkillMeta(String(req.params.skill));
    if (!meta || meta.type !== req.params.type) {
      res.status(404).json({ error: "Skill not found" });
      return;
    }
    if (draftBlockedForMachine(meta, auth.via)) {
      sendDraftForbidden(res, meta.skillId);
      return;
    }
    const resolved = resolveSkillVersionDir(meta.type, meta.skillId, meta.version);
    if (!resolved) {
      res.status(404).json({ error: "Skill version not found" });
      return;
    }
    const skillMd = path.join(resolved.dir, "SKILL.md");
    cacheHeaders(res, true);
    res.type("text/markdown; charset=utf-8");
    res.send(fs.readFileSync(skillMd, "utf-8"));
  });

  api.get(
    app,
    "/api/agent-skills/:type/:skill/:version/file",
    { rate: "publicRead" },
    async (req, res) => {
      const auth = await resolveSkillsReadAuth(req, res);
      if (!auth.ok) {
        if (!res.headersSent) res.status(401).json({ error: "Authorization required" });
        return;
      }
      const meta = getAgentSkillMeta(String(req.params.skill));
      if (draftBlockedForMachine(meta, auth.via)) {
        sendDraftForbidden(res, meta.skillId);
        return;
      }
      const resolved = resolveSkillVersionDir(
        String(req.params.type),
        String(req.params.skill),
        String(req.params.version),
      );
      if (!resolved) {
        res.status(404).json({ error: "Skill version not found" });
        return;
      }
      const rel = typeof req.query.path === "string" ? req.query.path : "";
      const full = resolveSafeSkillFile(resolved.dir, rel);
      if (!full) {
        res.status(404).json({ error: "File not found" });
        return;
      }
      cacheHeaders(res, true);
      res.sendFile(full);
    },
  );

  api.get(
    app,
    "/api/agent-skills/:type/:skill/:version/bundle",
    { rate: "publicRead" },
    async (req, res) => {
      const auth = await resolveSkillsReadAuth(req, res);
      if (!auth.ok) {
        if (!res.headersSent) res.status(401).json({ error: "Authorization required" });
        return;
      }
      const meta = getAgentSkillMeta(String(req.params.skill));
      if (draftBlockedForMachine(meta, auth.via)) {
        sendDraftForbidden(res, meta.skillId);
        return;
      }
      const resolved = resolveSkillVersionDir(
        String(req.params.type),
        String(req.params.skill),
        String(req.params.version),
      );
      if (!resolved) {
        res.status(404).json({ error: "Skill version not found" });
        return;
      }
      if (!fs.existsSync(path.join(resolved.dir, "SKILL.md"))) {
        res.status(404).json({ error: "Empty skill tree" });
        return;
      }
      cacheHeaders(res, true);
      res.setHeader("Content-Type", "application/gzip");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="${resolved.skillId}-${resolved.version}.tar.gz"`,
      );
      const child = spawn("tar", ["-czf", "-", "-C", resolved.dir, "."], {
        stdio: ["ignore", "pipe", "pipe"],
      });
      child.stdout.pipe(res);
      child.stderr.on("data", () => {});
      child.on("error", () => {
        if (!res.headersSent) res.status(500).json({ error: "Failed to create bundle" });
      });
      child.on("close", (code) => {
        if (code !== 0 && !res.writableEnded) res.end();
      });
    },
  );

  async function requireStewardOrUserAdmin(req: Request, res: Response): Promise<boolean> {
    const base = await requireStaffSession(req, res);
    if (!base.authorized) return false;
    if (!base.username) return true; // dev bypass
    const roles = userStore.getUser(base.username)?.roles ?? [];
    if (roles.includes("platform_steward") || roles.includes("user_admin")) return true;
    res.status(403).json({ error: "platform_steward or user_admin required" });
    return false;
  }

  api.get(app, "/api/admin/agent-machine-tokens", { rate: "staffWrite" }, async (req, res) => {
    if (!(await requireStewardOrUserAdmin(req, res))) return;
    res.json({
      skills_read: machineTokenStatus("skills_read"),
      eval_ingest: machineTokenStatus("eval_ingest"),
    });
  });

  api.post(app, "/api/admin/agent-machine-tokens/skills-read", { rate: "staffWrite" }, async (req, res) => {
    if (!(await requireStewardOrUserAdmin(req, res))) return;
    const minted = mintMachineToken("skills_read");
    res.json({
      token: minted.token,
      kind: "skills_read",
      createdAt: minted.createdAt,
      warning: "Copy now — the raw token is not stored and will not be shown again.",
    });
  });

  api.post(app, "/api/admin/agent-machine-tokens/eval-ingest", { rate: "staffWrite" }, async (req, res) => {
    if (!(await requireStewardOrUserAdmin(req, res))) return;
    const minted = mintMachineToken("eval_ingest");
    res.json({
      token: minted.token,
      kind: "eval_ingest",
      createdAt: minted.createdAt,
      warning: "Copy now — the raw token is not stored and will not be shown again.",
    });
  });

  /** Steward notify after a pin bump / release — payload never includes tokens. */
  api.post(app, "/api/admin/agent-skills/notify-pins-changed", { rate: "staffWrite" }, async (req, res) => {
    if (!(await requireStewardOrUserAdmin(req, res))) return;
    const site = res.locals.site as SiteContext | undefined;
    if (!site?.contentRoot) {
      res.status(500).json({ error: "Site context missing" });
      return;
    }
    const pinHooks = listEnabledHooksForType(
      loadEventWebhookConfigSafe(site.contentRoot),
      "agent_skill_pins_changed",
    );
    const hasSwarmPinHook = pinHooks.some((h) => isSwarmWebhookHookId(h.id));
    if (!hasSwarmPinHook) {
      res.status(409).json({
        ok: false,
        code: "no_webhook_subscription",
        error:
          "Broadcast skills only works when Skill updates are set up (chief listening). Nothing was sent — finish How to run the swarm, then try again.",
      });
      return;
    }
    const skillId = typeof req.body?.skillId === "string" ? req.body.skillId : undefined;
    const oldVersion = typeof req.body?.oldVersion === "string" ? req.body.oldVersion : undefined;
    const newVersion = typeof req.body?.newVersion === "string" ? req.body.newVersion : undefined;
    const event = emitAgentSkillPinsChanged({
      skillId,
      oldVersion,
      newVersion,
      site: site.contentRootName,
    });
    res.json({ ok: true, eventId: event.id, type: event.type });
  });

  function requireSkillsReadBearer(req: Request, res: Response): boolean {
    const bearer = extractBearer(req);
    if (!verifyMachineToken("skills_read", bearer)) {
      res.status(401).json({ error: "Valid skills-read Bearer token required" });
      return false;
    }
    return true;
  }

  /** Chief of staff: eval-ingest status (never the raw token). */
  api.get(
    app,
    "/api/agent-swarm/machine-tokens/eval-ingest",
    { rate: "staffWrite" },
    async (req, res) => {
      if (!requireSkillsReadBearer(req, res)) return;
      res.json(getCosEvalIngestStatus());
    },
  );

  /**
   * Chief of staff: mint eval-ingest only when missing.
   * Already configured (hash or env) → minted: false, no token. Staff UI keeps rotate.
   */
  api.post(
    app,
    "/api/agent-swarm/machine-tokens/eval-ingest",
    { rate: "staffWrite" },
    async (req, res) => {
      if (!requireSkillsReadBearer(req, res)) return;
      res.json(mintCosEvalIngestIfMissing());
    },
  );
}
