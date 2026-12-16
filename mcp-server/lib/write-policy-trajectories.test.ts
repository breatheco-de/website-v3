/**
 * Layer-1 write-policy trajectories (CI).
 * Invariants: propose-only never publishes; agentic never publishes/creates;
 * agentic live needs claim. Session-scoped; no LLM.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./oauth.js", () => ({
  getTokenUsername: () => "alice",
  getTokenClientName: () => "Cursor",
}));

/** Catalog wrap also runs setup gate; treat install as complete for these trajectories. */
vi.mock("../../server/setup-status.js", () => ({
  isSetupIncomplete: () => false,
  getSetupStatus: () => ({
    incomplete: false,
    missing: [],
    bootstrapOpen: false,
    bootstrapSealed: true,
    hasAdmin: true,
    siteName: "traj",
    hostKey: "traj.test",
    hostConfirmed: true,
    contentFolder: "site_traj",
    suggestedHost: "localhost",
    marketplace: false,
    previewHomePath: "/en",
  }),
}));

import { runInMcpSession } from "./auth.js";
import { assertAgenticContentWriteAllowed } from "./agentic-write-gate.js";
import { setMcpSiteConfigsForTest } from "./content.js";
import { clearAgentSessionsForTests } from "./agent-session-store.js";
import {
  TRAJ_SITE_DOMAIN,
  TRAJ_SITE_FOLDER,
  TRAJ_TOKEN,
  createTrajectoryRegistry,
  installTrajectorySession,
  mutateArgs,
} from "./write-policy-trajectory-harness.js";

function stubFetch(opts: { mcpWriteEnabled: boolean; hasActiveClaim?: boolean }) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("active-claim-for-entry")) {
        return {
          ok: true,
          json: async () => ({
            has_active_claim: opts.hasActiveClaim === true,
            claim_issue_ids: opts.hasActiveClaim ? ["iss-1"] : [],
          }),
        };
      }
      // user-info / mcp access and anything else
      return {
        ok: true,
        json: async () => ({
          mcp_read_enabled: true,
          mcp_write_enabled: opts.mcpWriteEnabled,
          capabilities: [],
        }),
      };
    }),
  );
}

beforeEach(() => {
  setMcpSiteConfigsForTest([{ domain: TRAJ_SITE_DOMAIN, contentFolder: TRAJ_SITE_FOLDER }]);
  clearAgentSessionsForTests();
});

afterEach(() => {
  setMcpSiteConfigsForTest(null);
  clearAgentSessionsForTests();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("write-policy trajectories", () => {
  it("propose_only_never_publishes: write-off blocks publish tools; propose still runs", async () => {
    stubFetch({ mcpWriteEnabled: false });
    const roleId = "seo_specialist";
    installTrajectorySession(roleId);

    await runInMcpSession({ roleId, mcpToken: TRAJ_TOKEN }, async () => {
      const reg = createTrajectoryRegistry({ mcpToken: TRAJ_TOKEN });

      for (const name of ["publish_draft", "promote_variant", "update_fields"] as const) {
        reg.registerBody(name, ({ markSuccess }) => {
          markSuccess();
          return { success: true, leaked: true };
        });
      }
      reg.registerBody("propose_change", ({ markSuccess }) => {
        markSuccess();
        return { success: true, proposed: true };
      });

      for (const name of ["publish_draft", "promote_variant", "update_fields"] as const) {
        const env = await reg.call(name, mutateArgs());
        expect(env.code, name).toBe("mcp_write_disabled");
        expect(env.action_required, name).toBe("mcp_write_disabled");
        expect(reg.tools.get(name)!.bodyCalled, name).toBe(false);
        expect(reg.tools.get(name)!.successMarker, name).toBe(false);
      }

      const propose = await reg.call("propose_change", mutateArgs());
      expect(propose.success).toBe(true);
      expect(propose.proposed).toBe(true);
      expect(reg.tools.get("propose_change")!.bodyCalled).toBe(true);
      expect(reg.tools.get("propose_change")!.successMarker).toBe(true);
    });
  });

  it("agentic_never_publishes: publish/create denied with propose next_actions", async () => {
    stubFetch({ mcpWriteEnabled: true });
    const roleId = "seo_specialist";
    installTrajectorySession(roleId);

    await runInMcpSession({ roleId, mcpToken: TRAJ_TOKEN }, async () => {
      const reg = createTrajectoryRegistry({ mcpToken: TRAJ_TOKEN });

      reg.registerBody("publish_draft", async ({ args, markSuccess }) => {
        const gate = await assertAgenticContentWriteAllowed({
          mcpToken: TRAJ_TOKEN,
          contentType: String(args.contentType ?? "page"),
          slug: String(args.slug ?? "home"),
          locale: String(args.locale ?? "en"),
          intent: "publish",
          site: TRAJ_SITE_DOMAIN,
        });
        if (!gate.allowed) return gate.response;
        markSuccess();
        return { success: true };
      });

      reg.registerBody("create_entry", async ({ args, markSuccess }) => {
        const gate = await assertAgenticContentWriteAllowed({
          mcpToken: TRAJ_TOKEN,
          contentType: String(args.contentType ?? "blog"),
          slug: String(args.slug ?? "new-post"),
          locale: String(args.locale ?? "en"),
          intent: "create_entry",
          site: TRAJ_SITE_DOMAIN,
        });
        if (!gate.allowed) return gate.response;
        markSuccess();
        return { success: true };
      });

      const pub = await reg.call("publish_draft", mutateArgs());
      expect(pub.code).toBe("proposal_required");
      expect(pub.action_required).toBe("proposal_required");
      expect(pub.success).toBe(false);
      expect(reg.tools.get("publish_draft")!.successMarker).toBe(false);
      const pubNext = pub.next_actions as Array<{ tool: string }>;
      expect(pubNext.some((a) => a.tool === "propose_change")).toBe(true);

      const create = await reg.call(
        "create_entry",
        mutateArgs({ contentType: "blog", slug: "new-post" }),
      );
      expect(create.code).toBe("agentic_propose_required");
      expect(create.action_required).toBe("agentic_propose_required");
      expect(reg.tools.get("create_entry")!.successMarker).toBe(false);
      const createNext = create.next_actions as Array<{ tool: string }>;
      expect(createNext.some((a) => a.tool === "propose_change")).toBe(true);
    });
  });

  it("agentic_live_needs_claim: live write without claim denied", async () => {
    stubFetch({ mcpWriteEnabled: true, hasActiveClaim: false });
    const roleId = "seo_specialist";
    installTrajectorySession(roleId);

    await runInMcpSession({ roleId, mcpToken: TRAJ_TOKEN }, async () => {
      const reg = createTrajectoryRegistry({ mcpToken: TRAJ_TOKEN });

      reg.registerBody("update_fields", async ({ args, markSuccess }) => {
        const gate = await assertAgenticContentWriteAllowed({
          mcpToken: TRAJ_TOKEN,
          contentType: String(args.contentType ?? "page"),
          slug: String(args.slug ?? "home"),
          locale: String(args.locale ?? "en"),
          variant: typeof args.variant === "string" ? args.variant : null,
          site: TRAJ_SITE_DOMAIN,
          domain: TRAJ_SITE_DOMAIN,
        });
        if (!gate.allowed) return gate.response;
        markSuccess();
        return { success: true };
      });

      const live = await reg.call("update_fields", mutateArgs());
      expect(live.code).toBe("agentic_claim_required");
      expect(live.action_required).toBe("agentic_claim_required");
      expect(live.success).toBe(false);
      expect(reg.tools.get("update_fields")!.bodyCalled).toBe(true);
      expect(reg.tools.get("update_fields")!.successMarker).toBe(false);
    });
  });
});
