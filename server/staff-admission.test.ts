import { describe, expect, it, vi, beforeEach } from "vitest";

vi.mock("./user-store", () => ({
  needsBootstrapAdmin: vi.fn(),
  findUserByIdentity: vi.fn(),
  findUsersByEmails: vi.fn(),
  peekPendingUsersForEmails: vi.fn(),
  claimPendingUser: vi.fn(),
  attachIdentity: vi.fn(),
  createAdmittedUser: vi.fn(),
  assignRoles: vi.fn(),
  getUserRoles: vi.fn(),
  hasAnyRole: vi.fn(),
  getOrCreateStaffUserId: vi.fn(),
  getUser: vi.fn(),
  renameUser: vi.fn(),
  restoreUser: vi.fn(),
  recordDeletedUserSignInAttempt: vi.fn(),
}));

vi.mock("./bootstrap-seal", () => ({
  isBootstrapOpen: vi.fn(),
}));

vi.mock("./staff-session", () => ({
  rekeyStaffSessions: vi.fn(),
}));

vi.mock("./github-user-tokens", () => ({
  rekeyUserGitHubToken: vi.fn(),
}));

import * as userStore from "./user-store";
import { isBootstrapOpen } from "./bootstrap-seal";
import { admitStaff } from "./staff-admission";
import type { AuthIdentity } from "./staff-auth/types";

const identity = (over: Partial<AuthIdentity> = {}): AuthIdentity => ({
  provider: "github",
  providerUserId: "42",
  handle: "alice",
  displayName: "Alice Example",
  verifiedEmails: ["alice@example.com"],
  primaryEmail: "alice@example.com",
  ...over,
});

describe("admitStaff", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(userStore.getOrCreateStaffUserId).mockReturnValue("alice");
    vi.mocked(userStore.hasAnyRole).mockReturnValue(true);
    vi.mocked(userStore.getUserRoles).mockReturnValue(["content_viewer"]);
    vi.mocked(userStore.renameUser).mockReturnValue({ ok: true });
  });

  it("denies when there is no verified email", () => {
    const result = admitStaff(identity({ verifiedEmails: [], primaryEmail: undefined }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("auth_email_unverified");
  });

  it("denies unknown users when not bootstrapping", () => {
    vi.mocked(isBootstrapOpen).mockReturnValue(false);
    vi.mocked(userStore.needsBootstrapAdmin).mockReturnValue(false);
    vi.mocked(userStore.findUserByIdentity).mockReturnValue(null);
    vi.mocked(userStore.findUsersByEmails).mockReturnValue([]);
    vi.mocked(userStore.peekPendingUsersForEmails).mockReturnValue([]);
    const result = admitStaff(identity());
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("staff_not_pre_registered");
  });

  it("bootstraps first admin", () => {
    vi.mocked(isBootstrapOpen).mockReturnValue(true);
    vi.mocked(userStore.needsBootstrapAdmin).mockReturnValue(true);
    vi.mocked(userStore.findUserByIdentity).mockReturnValue(null);
    vi.mocked(userStore.findUsersByEmails).mockReturnValue([]);
    vi.mocked(userStore.peekPendingUsersForEmails).mockReturnValue([]);
    vi.mocked(userStore.createAdmittedUser).mockReturnValue({
      id: "alice",
      username: "alice",
      roles: ["user_admin"],
    } as any);
    const result = admitStaff(identity());
    expect(result.ok).toBe(true);
    expect(userStore.createAdmittedUser).toHaveBeenCalledWith(
      expect.objectContaining({ roles: ["user_admin"], username: "alice" }),
    );
  });

  it("refuses first-admin when seal is present even with empty admin list", () => {
    vi.mocked(isBootstrapOpen).mockReturnValue(false);
    vi.mocked(userStore.needsBootstrapAdmin).mockReturnValue(true);
    vi.mocked(userStore.findUserByIdentity).mockReturnValue(null);
    vi.mocked(userStore.findUsersByEmails).mockReturnValue([]);
    vi.mocked(userStore.peekPendingUsersForEmails).mockReturnValue([]);
    const result = admitStaff(identity());
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("bootstrap_sealed");
  });

  it("claims a unique pending invite", () => {
    vi.mocked(isBootstrapOpen).mockReturnValue(false);
    vi.mocked(userStore.needsBootstrapAdmin).mockReturnValue(false);
    vi.mocked(userStore.findUserByIdentity).mockReturnValue(null);
    vi.mocked(userStore.findUsersByEmails).mockReturnValue([]);
    vi.mocked(userStore.peekPendingUsersForEmails).mockReturnValue([
      { email: "alice@example.com", role: "platform_ops", createdAt: "2020-01-01" },
    ]);
    vi.mocked(userStore.claimPendingUser).mockReturnValue("platform_ops");
    vi.mocked(userStore.createAdmittedUser).mockReturnValue({
      id: "alice",
      username: "alice",
      roles: ["platform_ops"],
    } as any);
    const result = admitStaff(identity());
    expect(result.ok).toBe(true);
    expect(userStore.claimPendingUser).toHaveBeenCalledWith("alice@example.com");
  });

  it("denies ambiguous matches across two users", () => {
    vi.mocked(isBootstrapOpen).mockReturnValue(false);
    vi.mocked(userStore.needsBootstrapAdmin).mockReturnValue(false);
    vi.mocked(userStore.findUserByIdentity).mockReturnValue(null);
    vi.mocked(userStore.findUsersByEmails).mockReturnValue([
      { key: "a", user: { id: "a", username: "a", email: "alice@example.com", roles: ["content_viewer"] } as any },
      { key: "b", user: { id: "b", username: "b", email: "alice@example.com", roles: ["content_viewer"] } as any },
    ]);
    vi.mocked(userStore.peekPendingUsersForEmails).mockReturnValue([]);
    const result = admitStaff(identity());
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("staff_identity_ambiguous");
  });

  it("denies when matched user has no roles", () => {
    vi.mocked(isBootstrapOpen).mockReturnValue(false);
    vi.mocked(userStore.needsBootstrapAdmin).mockReturnValue(false);
    vi.mocked(userStore.findUserByIdentity).mockReturnValue({
      key: "alice",
      user: { id: "alice", username: "alice", email: "alice@example.com", roles: [] } as any,
    });
    vi.mocked(userStore.findUsersByEmails).mockReturnValue([]);
    vi.mocked(userStore.peekPendingUsersForEmails).mockReturnValue([]);
    vi.mocked(userStore.hasAnyRole).mockReturnValue(false);
    const result = admitStaff(identity());
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("staff_no_role");
  });

  it("refuses a soft-deleted user and records a Previously Deleted pending entry", () => {
    vi.mocked(isBootstrapOpen).mockReturnValue(false);
    vi.mocked(userStore.needsBootstrapAdmin).mockReturnValue(false);
    vi.mocked(userStore.findUserByIdentity).mockReturnValue({
      key: "alice",
      user: {
        id: "alice",
        username: "alice",
        email: "alice@example.com",
        roles: [],
        deletedAt: "2026-01-01T00:00:00.000Z",
      } as any,
    });
    vi.mocked(userStore.findUsersByEmails).mockReturnValue([]);
    vi.mocked(userStore.peekPendingUsersForEmails).mockReturnValue([]);
    const result = admitStaff(identity());
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("staff_previously_deleted");
    expect(userStore.recordDeletedUserSignInAttempt).toHaveBeenCalledWith("alice", "alice@example.com");
    expect(userStore.attachIdentity).not.toHaveBeenCalled();
  });

  it("admits through the active record when a deleted copy also matches", () => {
    vi.mocked(isBootstrapOpen).mockReturnValue(false);
    vi.mocked(userStore.needsBootstrapAdmin).mockReturnValue(false);
    vi.mocked(userStore.findUserByIdentity).mockReturnValue(null);
    vi.mocked(userStore.findUsersByEmails).mockReturnValue([
      { key: "old", user: { id: "old", username: "old", email: "alice@example.com", roles: [], deletedAt: "2026-01-01" } as any },
      { key: "alice", user: { id: "alice", username: "alice", email: "alice@example.com", roles: ["content_viewer"] } as any },
    ]);
    vi.mocked(userStore.peekPendingUsersForEmails).mockReturnValue([]);
    const result = admitStaff(identity());
    expect(result.ok).toBe(true);
    expect(userStore.recordDeletedUserSignInAttempt).not.toHaveBeenCalled();
  });

  it("ignores role-less Previously Deleted pending entries when claiming invites", () => {
    vi.mocked(isBootstrapOpen).mockReturnValue(false);
    vi.mocked(userStore.needsBootstrapAdmin).mockReturnValue(false);
    vi.mocked(userStore.findUserByIdentity).mockReturnValue(null);
    vi.mocked(userStore.findUsersByEmails).mockReturnValue([]);
    vi.mocked(userStore.peekPendingUsersForEmails).mockReturnValue([
      { email: "alice@example.com", createdAt: "2020-01-01", previouslyDeleted: { username: "x", staffId: "x", deletedAt: "2020" } },
    ]);
    const result = admitStaff(identity());
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("staff_not_pre_registered");
    expect(userStore.claimPendingUser).not.toHaveBeenCalled();
  });
});
