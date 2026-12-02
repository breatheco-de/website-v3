import { describe, expect, it } from "vitest";
import {
  consumeUnitsFromToolResult,
  shouldChargeContentWriteQuota,
  unitsForContentWritePreCheck,
} from "./content-write-units.js";

function textResult(payload: Record<string, unknown>) {
  return {
    content: [{ type: "text", text: JSON.stringify(payload) }],
  };
}

describe("shouldChargeContentWriteQuota", () => {
  it("skips idea and notes proposals", () => {
    expect(shouldChargeContentWriteQuota("propose_change", { kind: "idea" })).toBe(false);
    expect(shouldChargeContentWriteQuota("propose_change", { kind: "notes" })).toBe(false);
  });

  it("charges edits proposals with entries", () => {
    expect(
      shouldChargeContentWriteQuota("propose_change", {
        entries: [{ contentType: "page", slug: "home", locale: "en" }],
      }),
    ).toBe(true);
  });

  it("skips claim/release; charges revise_entries and apply", () => {
    expect(shouldChargeContentWriteQuota("update_proposal", { action: "claim" })).toBe(false);
    expect(shouldChargeContentWriteQuota("update_proposal", { action: "release" })).toBe(false);
    expect(shouldChargeContentWriteQuota("update_proposal", { action: "add_blocker" })).toBe(false);
    expect(shouldChargeContentWriteQuota("update_proposal", { action: "revise_entries" })).toBe(true);
    expect(shouldChargeContentWriteQuota("update_proposal", { action: "apply" })).toBe(true);
    expect(
      shouldChargeContentWriteQuota("update_proposal", { action: "apply", dry_run: true }),
    ).toBe(false);
  });
});

describe("unitsForContentWritePreCheck", () => {
  it("weights bulk tools", () => {
    expect(unitsForContentWritePreCheck("update_fields", {})).toBe(1);
    expect(
      unitsForContentWritePreCheck("update_entry_attributes", { slugs: ["a", "b", "c"] }),
    ).toBe(3);
    expect(
      unitsForContentWritePreCheck("add_database_items", { items: [{}, {}] }),
    ).toBe(2);
  });
});

describe("consumeUnitsFromToolResult", () => {
  it("charges ok slug count on full success", () => {
    const n = consumeUnitsFromToolResult(
      "update_entry_attributes",
      { slugs: ["a", "b"] },
      textResult({
        success: true,
        results: [{ slug: "a", ok: true }, { slug: "b", ok: true }],
      }),
      2,
    );
    expect(n).toBe(2);
  });

  it("charges only succeeded rows on partial bulk", () => {
    const n = consumeUnitsFromToolResult(
      "update_entry_attributes",
      { slugs: ["a", "b", "c"] },
      textResult({
        success: false,
        action_required: "review_bulk_entry_attr_results",
        results: [
          { slug: "a", ok: true },
          { slug: "b", ok: false },
          { slug: "c", ok: true },
        ],
      }),
      3,
    );
    expect(n).toBe(2);
  });

  it("uses wrote_count for database bulk", () => {
    const n = consumeUnitsFromToolResult(
      "add_database_items",
      { items: [{}, {}, {}] },
      textResult({ success: true, wrote_count: 2, results: [] }),
      3,
    );
    expect(n).toBe(2);
  });

  it("does not charge hard failures", () => {
    expect(
      consumeUnitsFromToolResult(
        "update_fields",
        {},
        textResult({ success: false, code: "live_required_fields" }),
        1,
      ),
    ).toBeNull();
  });
});
