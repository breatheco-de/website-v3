import { describe, expect, it } from "vitest";
import { filterHotProposals, isProposalInHotWindow, yearMonthFromTs } from "./proposals";
import { PROPOSAL_HOT_WINDOW_DAYS } from "@shared/durability-limitations";

describe("proposal hot window", () => {
  const now = Date.UTC(2026, 5, 15);

  it("keeps open/partial any age", () => {
    expect(
      isProposalInHotWindow(
        { status: "open", closed_at: null, updated_at: now - 400 * 86_400_000 },
        now,
      ),
    ).toBe(true);
    expect(
      isProposalInHotWindow(
        { status: "partial", closed_at: null, updated_at: 1 },
        now,
      ),
    ).toBe(true);
  });

  it("keeps closed within 60 days", () => {
    expect(
      isProposalInHotWindow(
        {
          status: "finished",
          closed_at: now - (PROPOSAL_HOT_WINDOW_DAYS - 1) * 86_400_000,
          updated_at: now,
        },
        now,
      ),
    ).toBe(true);
  });

  it("drops closed older than 60 days", () => {
    expect(
      isProposalInHotWindow(
        {
          status: "finished",
          closed_at: now - (PROPOSAL_HOT_WINDOW_DAYS + 1) * 86_400_000,
          updated_at: now - (PROPOSAL_HOT_WINDOW_DAYS + 1) * 86_400_000,
        },
        now,
      ),
    ).toBe(false);
  });

  it("filters hot set", () => {
    const hot = filterHotProposals(
      [
        { status: "open", closed_at: null, updated_at: 1 },
        {
          status: "rejected",
          closed_at: now - 90 * 86_400_000,
          updated_at: now - 90 * 86_400_000,
        },
      ] as never[],
      now,
    );
    expect(hot).toHaveLength(1);
    expect(hot[0].status).toBe("open");
  });

  it("formats year-month UTC", () => {
    expect(yearMonthFromTs(Date.UTC(2025, 0, 5))).toBe("2025-01");
  });
});
