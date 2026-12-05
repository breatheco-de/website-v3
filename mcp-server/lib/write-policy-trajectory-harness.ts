/**
 * Test helpers for Layer-1 write-policy trajectories (catalog wrap + session).
 * Not used in production.
 */

import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { applyToolCatalogFilter } from "./tool-catalog.js";
import {
  clearAgentSessionsForTests,
  registerAgentSession,
} from "./agent-session-store.js";

export const TRAJ_SITE_DOMAIN = "traj.test";
export const TRAJ_SITE_FOLDER = "site_traj";
export const TRAJ_SESSION_ID = "a1b2c3d4-e5f6-7890-abcd-ef1234567890";
export const TRAJ_MODEL = "cursor/test-model";
export const TRAJ_USER = "alice";
export const TRAJ_CLIENT = "Cursor";
export const TRAJ_TOKEN = "tok-traj-alice";

const baseShape = {
  agent_session_id: z.string().optional(),
  site: z.string().optional(),
  contentType: z.string().optional(),
  slug: z.string().optional(),
  locale: z.string().optional(),
  variant: z.string().optional(),
};

export type Envelope = Record<string, unknown>;

export function parseEnvelope(result: unknown): Envelope {
  const text = (result as { content: Array<{ text: string }> }).content[0]!.text;
  return JSON.parse(text) as Envelope;
}

export type RegisteredTool = {
  name: string;
  /** Wrapped handler (catalog filter applied). */
  handler: (args: Record<string, unknown>) => Promise<unknown>;
  /** True when the inner body ran (past wrap gates). */
  bodyCalled: boolean;
  /** Set only when an agentic stub marks a successful write after the gate. */
  successMarker: boolean;
};

export type TrajectoryRegistry = {
  tools: Map<string, RegisteredTool>;
  call: (name: string, args?: Record<string, unknown>) => Promise<Envelope>;
  registerBody: (
    name: string,
    body: (ctx: {
      args: Record<string, unknown>;
      markSuccess: () => void;
    }) => Promise<unknown> | unknown,
  ) => void;
};

/**
 * Build a fake MCP server with catalog wrap (identity + write-off) and capturable handlers.
 */
export function createTrajectoryRegistry(opts: {
  mcpToken: string;
  requireIdentityOnMutate?: boolean;
}): TrajectoryRegistry {
  const tools = new Map<string, RegisteredTool>();
  const pendingBodies = new Map<
    string,
    (ctx: { args: Record<string, unknown>; markSuccess: () => void }) => Promise<unknown> | unknown
  >();

  const store = new Map<string, RegisteredTool>();
  type FakeToolFn = (
    name: string,
    desc: string,
    shape: unknown,
    h: (args: Record<string, unknown>) => Promise<unknown>,
  ) => unknown;
  const fake: { tool: FakeToolFn } = {
    tool: (name, _desc, _shape, h) => {
      const entry: RegisteredTool = {
        name,
        handler: h,
        bodyCalled: false,
        successMarker: false,
      };
      store.set(name, entry);
      tools.set(name, entry);
      return {};
    },
  };

  applyToolCatalogFilter(fake as unknown as McpServer, null, {
    requireIdentityOnMutate: opts.requireIdentityOnMutate !== false,
    mcpToken: opts.mcpToken,
  });

  function registerBody(
    name: string,
    body: (ctx: {
      args: Record<string, unknown>;
      markSuccess: () => void;
    }) => Promise<unknown> | unknown,
  ): void {
    pendingBodies.set(name, body);
    fake.tool(
      name,
      `trajectory stub ${name}`,
      baseShape,
      async (args: Record<string, unknown>) => {
        const entry = store.get(name)!;
        entry.bodyCalled = true;
        const markSuccess = () => {
          entry.successMarker = true;
        };
        const out = await pendingBodies.get(name)!({ args, markSuccess });
        if (out && typeof out === "object" && "content" in (out as object)) {
          return out;
        }
        return {
          content: [{ type: "text", text: JSON.stringify(out ?? { success: true }) }],
        };
      },
    );
  }

  return {
    tools,
    registerBody,
    call: async (name, args = {}) => {
      const entry = tools.get(name);
      if (!entry) throw new Error(`trajectory tool not registered: ${name}`);
      entry.bodyCalled = false;
      entry.successMarker = false;
      const result = await entry.handler(args);
      return parseEnvelope(result);
    },
  };
}

/** Reset session map and register a scoped in-memory session for trajectories. */
export function installTrajectorySession(roleId: string): string {
  clearAgentSessionsForTests();
  registerAgentSession({
    agentSessionId: TRAJ_SESSION_ID,
    model: TRAJ_MODEL,
    username: TRAJ_USER,
    role: roleId,
    client: TRAJ_CLIENT,
    site: TRAJ_SITE_FOLDER,
  });
  return TRAJ_SESSION_ID;
}

export function mutateArgs(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    agent_session_id: TRAJ_SESSION_ID,
    site: TRAJ_SITE_DOMAIN,
    contentType: "page",
    slug: "home",
    locale: "en",
    ...extra,
  };
}
