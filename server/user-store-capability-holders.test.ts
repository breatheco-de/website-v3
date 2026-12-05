import { beforeEach, describe, expect, it } from "vitest";
import {
  _setUsersStateForTests,
  countActiveUsersWithCapability,
  ensureAgenticSwarmRoles,
  getAllRoles,
  listUsersWithCapability,
  setRole,
  softDeleteUser,
  type UserRecord,
} from "./user-store";

function user(over: Partial<UserRecord> & { username: string }): UserRecord {
  return { id: over.username, roles: [], ...over };
}

describe("listUsersWithCapability", () => {
  beforeEach(() => {
    _setUsersStateForTests({
      users: {
        ana: user({
          username: "ana",
          firstName: "Ana",
          lastName: "Pérez",
          roles: ["layout_editor"],
        }),
        carlos: user({
          username: "carlos",
          firstName: "Carlos",
          roles: ["layout_editor"],
        }),
        seo: user({
          username: "seo",
          firstName: "Sam",
          roles: ["seo_specialist"],
        }),
        blogOnly: user({
          username: "blogOnly",
          firstName: "Blog",
          lastName: "Editor",
          roles: ["blog_struct"],
        }),
        gone: user({
          username: "gone",
          firstName: "Gone",
          roles: ["layout_editor"],
        }),
      },
    });
    const roles = getAllRoles();
    ensureAgenticSwarmRoles(roles);
    for (const [id, def] of Object.entries(roles)) {
      setRole(id, def);
    }
    setRole("blog_struct", {
      label: "Blog Structure",
      capabilities: [{ name: "content_edit_structure", contentTypes: ["blog"] }],
    });
    softDeleteUser("gone");
  });

  it("lists holders and roles for a starred structure grant", () => {
    const result = listUsersWithCapability("content_edit_structure");
    expect(result.capability).toBe("content_edit_structure");
    expect(result.holders.map((h) => h.username).sort()).toEqual(["ana", "blogOnly", "carlos"]);
    expect(result.holder_count).toBe(3);
    expect(result.holders.find((h) => h.username === "ana")?.displayName).toBe("Ana Pérez");
    expect(result.roles.some((r) => r.id === "layout_editor")).toBe(true);
    expect(result.roles.some((r) => r.id === "blog_struct")).toBe(true);
    expect(result.holders.some((h) => h.username === "gone")).toBe(false);
    expect(result.holders.some((h) => h.username === "seo")).toBe(false);
  });

  it("scopes holders to a content type", () => {
    const blog = listUsersWithCapability("content_edit_structure", { scope: "blog" });
    expect(blog.holders.map((h) => h.username).sort()).toEqual(["ana", "blogOnly", "carlos"]);

    const landing = listUsersWithCapability("content_edit_structure", { scope: "landing" });
    expect(landing.holders.map((h) => h.username).sort()).toEqual(["ana", "carlos"]);
    expect(landing.roles.some((r) => r.id === "blog_struct")).toBe(false);
  });

  it("excludes a username and feeds countActiveUsersWithCapability", () => {
    expect(listUsersWithCapability("content_edit_structure", { excludingUsername: "ana" }).holder_count).toBe(2);
    expect(countActiveUsersWithCapability("content_edit_structure")).toBe(3);
    expect(countActiveUsersWithCapability("content_edit_structure", "ana")).toBe(2);
  });

  it("returns empty holders when nobody has the cap", () => {
    const result = listUsersWithCapability("users_manage");
    expect(result.holders).toEqual([]);
    expect(result.holder_count).toBe(0);
    expect(result.roles.some((r) => r.id === "user_admin")).toBe(true);
  });
});
