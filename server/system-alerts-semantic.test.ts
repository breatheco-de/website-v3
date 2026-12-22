import { describe, expect, it } from "vitest";
import { collectSemanticSearchAlerts } from "./system-alerts";
import type { VectorStoreUnavailableReason } from "./vector-search";

const siteWith = (enabled: boolean) => ({
  database: { list: () => [{ config: { vector_search: { enabled, fields: ["excerpt"] } } }] },
});

const store = (available: boolean, reason?: VectorStoreUnavailableReason) => ({
  isAvailable: async () => available,
  getUnavailableReason: () => (reason ? { reason, error: "boom" } : null),
});

describe("collectSemanticSearchAlerts", () => {
  it("raises semantic_search_off with the cause when a vector-enabled database exists and the store is down", async () => {
    const alerts = await collectSemanticSearchAlerts([siteWith(true)], store(false, "storage_not_writable"));
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({
      code: "semantic_search_off",
      severity: "warning",
      actionHref: "/private/settings/ai/vector-db",
    });
    expect(alerts[0].message).toMatch(/Cause:/);
  });

  it("clears once the store loads again", async () => {
    expect(await collectSemanticSearchAlerts([siteWith(true)], store(true))).toEqual([]);
  });

  it("stays quiet when no database uses semantic search", async () => {
    expect(await collectSemanticSearchAlerts([siteWith(false)], store(false, "module_load"))).toEqual([]);
  });
});
