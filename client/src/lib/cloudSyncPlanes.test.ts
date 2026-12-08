import { describe, expect, it } from "vitest";
import {
  computeConnectionPlane,
  computeMediaPlane,
  computeSurvivePlane,
  inventoryRowToPlaneStatus,
  planeNeedsAttention,
  planeStatusLabel,
} from "./cloudSyncPlanes";
import type { GcsSyncStatusDetail, SyncInventoryRow } from "@/hooks/useGcsSyncStatus";

function baseStatus(over: Partial<GcsSyncStatusDetail> = {}): GcsSyncStatusDetail {
  return {
    available: true,
    bucketName: "test-bucket",
    status: "active",
    pendingUploads: 0,
    pendingUploadKeys: [],
    imageQueuePending: 0,
    imageQueueBusy: false,
    migrationRequired: false,
    isProduction: true,
    ...over,
  };
}

function mediaRow(over: Partial<SyncInventoryRow> = {}): SyncInventoryRow {
  return {
    id: "media-site",
    label: "Media",
    siteFolder: "site_a",
    gcsKey: "site_a/media/*",
    localPath: "/tmp/images",
    status: "synced",
    lastSyncedAt: null,
    lastSyncedSource: "gcs",
    ...over,
  };
}

describe("cloudSyncPlanes", () => {
  it("maps local_only to expected in non-production", () => {
    expect(inventoryRowToPlaneStatus("local_only", false)).toBe("local_only_expected");
    expect(inventoryRowToPlaneStatus("local_only", true)).toBe("behind");
    expect(planeStatusLabel("local_only_expected")).toBe("Local only (expected)");
    expect(planeNeedsAttention("local_only_expected")).toBe(false);
  });

  it("connection plane: blocked on migration", () => {
    const plane = computeConnectionPlane(baseStatus({ migrationRequired: true, status: "migration_required" }));
    expect(plane.status).toBe("blocked");
    expect(plane.needsAttention).toBe(true);
  });

  it("connection plane: local_only_expected in local_dev", () => {
    const plane = computeConnectionPlane(baseStatus({ status: "local_dev", isProduction: false }));
    expect(plane.status).toBe("local_only_expected");
    expect(plane.needsAttention).toBe(false);
  });

  it("media plane: catching up when image queue pending", () => {
    const plane = computeMediaPlane(
      baseStatus({ imageQueuePending: 3 }),
      [mediaRow()],
      "all",
    );
    expect(plane.status).toBe("catching_up");
  });

  it("survive plane: off needs soft attention", () => {
    const plane = computeSurvivePlane({
      surviveRedeploys: false,
      active: false,
      hydrated: true,
      backup_behind: false,
      summary: null,
      gcs_ready: true,
    });
    expect(plane.title).toBe("Backup open work to cloud");
    expect(plane.status).toBe("off");
    expect(plane.needsAttention).toBe(true);
  });

  it("survive plane: behind when backup lagging", () => {
    const plane = computeSurvivePlane({
      surviveRedeploys: true,
      active: true,
      hydrated: true,
      backup_behind: true,
      summary: "Cloud backup is behind.",
      gcs_ready: true,
    });
    expect(plane.status).toBe("behind");
    expect(plane.summary).toContain("behind");
  });

  it("survive plane: ok when on hydrated and caught up", () => {
    const plane = computeSurvivePlane({
      surviveRedeploys: true,
      active: true,
      hydrated: true,
      backup_behind: false,
      summary: null,
      gcs_ready: true,
    });
    expect(plane.status).toBe("ok");
    expect(plane.needsAttention).toBe(false);
  });
});
