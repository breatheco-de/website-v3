import { beforeEach, describe, expect, it } from "vitest";
import {
  _setUsersStateForTests,
  ensureAgenticSwarmRoles,
  getAllRoles,
  setRole,
  type UserRecord,
} from "./user-store";
import { formatStaffIntervenors, structureEditIntervenors } from "./staff-intervenors";

function user(over: Partial<UserRecord> & { username: string }): UserRecord {
  return { id: over.username, roles: [], ...over };
}

describe("formatStaffIntervenors", () => {
  beforeEach(() => {
    _setUsersStateForTests({
      users: {
        ana: user({
          username: "ana",
          firstName: "Ana",
          lastName: "Pérez",
          roles: ["layout_editor"],
        }),
      },
    });
    const roles = getAllRoles();
    ensureAgenticSwarmRoles(roles);
    for (const [id, def] of Object.entries(roles)) setRole(id, def);
  });

  it("roles_only omits holders and still counts people", () => {
    const payload = formatStaffIntervenors("content_edit_structure", { mode: "roles_only" });
    expect(payload).toBeTruthy();
    expect(payload!.disclosure).toBe("roles_only");
    expect(payload!.holders).toBeUndefined();
    expect(payload!.holder_count).toBe(1);
    expect(payload!.ask_line).toMatch(/Ask someone with role Layout Editor \(1 person\)/);
    expect(payload!.ask_line).not.toMatch(/Ana/);
  });

  it("names_allowed includes people for staff handoffs", () => {
    const payload = structureEditIntervenors();
    expect(payload!.disclosure).toBe("names_allowed");
    expect(payload!.holders).toEqual([{ username: "ana", displayName: "Ana Pérez" }]);
    expect(payload!.ask_line).toContain("Ana Pérez");
  });

  it("unions OR capabilities without inventing names in roles_only", () => {
    const payload = formatStaffIntervenors("content_edit_structure|seo_edit", {
      mode: "roles_only",
    });
    expect(payload!.capability).toBe("content_edit_structure|seo_edit");
    expect(payload!.holders).toBeUndefined();
    expect(payload!.roles.some((r) => r.id === "layout_editor")).toBe(true);
  });

  it("zero holders points at user admin", () => {
    _setUsersStateForTests({ users: {} });
    const roles = getAllRoles();
    ensureAgenticSwarmRoles(roles);
    for (const [id, def] of Object.entries(roles)) setRole(id, def);
    const payload = formatStaffIntervenors("content_edit_structure", { mode: "names_allowed" });
    expect(payload!.holder_count).toBe(0);
    expect(payload!.ask_line).toMatch(/No active staff/);
    expect(payload!.ask_line).toMatch(/user admin/i);
  });
});
