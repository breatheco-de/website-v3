/**
 * Staff-facing / MCP disclosure for "who can do this capability".
 * Always builds from listUsersWithCapability; redacts names unless names_allowed.
 */

import {
  ALL_CAPABILITIES,
  type CapabilityName,
  listUsersWithCapability,
  type CapabilityHolderPerson,
  type CapabilityHolderRole,
} from "./user-store";

export type StaffIntervenorsDisclosure = "roles_only" | "names_allowed";

export interface StaffIntervenorsPayload {
  /** Cap id(s), joined with `|` when OR'd. */
  capability: string;
  roles: CapabilityHolderRole[];
  holder_count: number;
  /** Present only for names_allowed. */
  holders?: CapabilityHolderPerson[];
  /** Plain English for warnings / staff_summary seeds. */
  ask_line: string;
  disclosure: StaffIntervenorsDisclosure;
}

function isCapabilityName(name: string): name is CapabilityName {
  return (ALL_CAPABILITIES as readonly string[]).includes(name);
}

function parseCapList(cap: string): CapabilityName[] {
  const parts = cap
    .split("|")
    .map((p) => p.trim())
    .filter(Boolean);
  const out: CapabilityName[] = [];
  for (const p of parts) {
    if (isCapabilityName(p)) out.push(p);
  }
  return out;
}

function roleLabels(roles: CapabilityHolderRole[]): string {
  if (roles.length === 0) return "a role that grants this capability";
  if (roles.length === 1) return `role ${roles[0].label}`;
  if (roles.length === 2) return `role ${roles[0].label} or ${roles[1].label}`;
  return `one of these roles: ${roles.map((r) => r.label).join(", ")}`;
}

function buildAskLine(
  mode: StaffIntervenorsDisclosure,
  roles: CapabilityHolderRole[],
  holders: CapabilityHolderPerson[],
  holderCount: number,
): string {
  if (holderCount === 0) {
    return `No active staff has this capability. A user admin must assign ${roleLabels(roles)}.`;
  }
  if (mode === "names_allowed" && holders.length > 0) {
    const names = holders.map((h) => h.displayName);
    const people =
      names.length === 1
        ? names[0]
        : names.length === 2
          ? `${names[0]} or ${names[1]}`
          : `${names.slice(0, -1).join(", ")}, or ${names[names.length - 1]}`;
    return `Ask ${people} (${roleLabels(roles)}).`;
  }
  const n = holderCount === 1 ? "1 person" : `${holderCount} people`;
  return `Ask someone with ${roleLabels(roles)} (${n}).`;
}

/**
 * Format intervenors for agent/staff payloads.
 * `cap` may be a single capability or OR list (`a|b`).
 */
export function formatStaffIntervenors(
  cap: string,
  opts?: {
    scope?: string;
    mode?: StaffIntervenorsDisclosure;
    excludingUsername?: string;
  },
): StaffIntervenorsPayload | null {
  const mode = opts?.mode ?? "roles_only";
  const caps = parseCapList(cap);
  if (caps.length === 0) return null;

  const roleMap = new Map<string, CapabilityHolderRole>();
  const holderMap = new Map<string, CapabilityHolderPerson>();

  for (const c of caps) {
    const listed = listUsersWithCapability(c, {
      scope: opts?.scope,
      excludingUsername: opts?.excludingUsername,
    });
    for (const r of listed.roles) roleMap.set(r.id, r);
    for (const h of listed.holders) holderMap.set(h.username, h);
  }

  const roles = Array.from(roleMap.values()).sort((a, b) => a.label.localeCompare(b.label));
  const holders = Array.from(holderMap.values()).sort((a, b) =>
    a.displayName.localeCompare(b.displayName),
  );
  const holder_count = holders.length;
  const capability = caps.join("|");
  const ask_line = buildAskLine(mode, roles, holders, holder_count);

  const payload: StaffIntervenorsPayload = {
    capability,
    roles,
    holder_count,
    ask_line,
    disclosure: mode,
  };
  if (mode === "names_allowed") {
    payload.holders = holders;
  }
  return payload;
}

/** Convenience for detach / attached-structure handoffs. */
export function structureEditIntervenors(contentType?: string): StaffIntervenorsPayload | null {
  return formatStaffIntervenors("content_edit_structure", {
    scope: contentType,
    mode: "names_allowed",
  });
}

/** Merge `staff_intervenors` onto error details for structure handoffs. */
export function withStructureIntervenors(
  details: Record<string, unknown> | undefined,
  contentType?: string,
): Record<string, unknown> {
  const intervenors = structureEditIntervenors(contentType);
  return {
    ...(details ?? {}),
    ...(intervenors ? { staff_intervenors: intervenors } : {}),
  };
}
