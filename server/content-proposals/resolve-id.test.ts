import { describe, expect, it } from "vitest";
import {
  canPrefixResolveProposalId,
  isFullProposalUuid,
  normalizeProposalIdQuery,
  PROPOSAL_ID_PREFIX_MIN,
} from "./resolve-id";

describe("proposal id resolve helpers", () => {
  it("normalizes trim + lowercase", () => {
    expect(normalizeProposalIdQuery("  D6EC25D2  ")).toBe("d6ec25d2");
  });

  it("detects full UUIDs", () => {
    expect(isFullProposalUuid("d6ec25d2-a551-42e9-b032-8ab63bc0ede2")).toBe(true);
    expect(isFullProposalUuid("d6ec25d2")).toBe(false);
  });

  it("allows short hex prefixes of at least 8 chars, not full UUIDs", () => {
    expect(PROPOSAL_ID_PREFIX_MIN).toBe(8);
    expect(canPrefixResolveProposalId("d6ec25d2")).toBe(true);
    expect(canPrefixResolveProposalId("d6ec25d2-a551")).toBe(true);
    expect(canPrefixResolveProposalId("D6EC25D2")).toBe(true);
    expect(canPrefixResolveProposalId("d6ec25")).toBe(false);
    expect(canPrefixResolveProposalId("d6ec25d2-a551-42e9-b032-8ab63bc0ede2")).toBe(false);
    expect(canPrefixResolveProposalId("not-a-uuid!!")).toBe(false);
  });
});
