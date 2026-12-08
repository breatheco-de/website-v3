/**
 * Client-side rollups: inventory + GCS status + durability → five Cloud Sync planes.
 */

import type {
  GcsSyncStatusDetail,
  SyncInventoryRow,
  SyncInventoryStatus,
} from "@/hooks/useGcsSyncStatus";
import { OPEN_WORK_CLOUD_BACKUP_LABEL } from "@shared/durability-limitations";

export type PlaneId = "connection" | "media" | "sidecars" | "platform" | "survive";

/** Glance status chips — Local only (expected) is not failure styling. */
export type PlaneStatus =
  | "ok"
  | "catching_up"
  | "behind"
  | "off"
  | "blocked"
  | "local_only_expected"
  | "unavailable"
  | "error";

export type DurabilityPlaneInput = {
  surviveRedeploys: boolean;
  active: boolean;
  hydrated: boolean;
  backup_behind: boolean;
  summary: string | null;
  gcs_ready: boolean;
} | null;

export type CloudSyncPlane = {
  id: PlaneId;
  title: string;
  blurb: string;
  status: PlaneStatus;
  summary: string;
  /** When true, card Review section should start expanded. */
  needsAttention: boolean;
};

export const SIDECAR_LABELS = new Set([
  "Sync state",
  "Sync log",
  "Versioning state",
  "Form registry",
  "Validation cache",
  "Search Console inspection",
  "Runtime issues",
  "Runtime ignore rules",
  "Lighthouse reports",
  "AI conversation snapshots",
]);

export const PLATFORM_LABELS = new Set([
  "Site registry (sites.yml)",
  "User/auth store",
]);

const MEDIA_LABEL = "Media";

/** Severity for worst-of rollups (higher = worse). */
const PLANE_STATUS_RANK: Record<PlaneStatus, number> = {
  ok: 0,
  local_only_expected: 1,
  off: 2,
  catching_up: 3,
  behind: 4,
  blocked: 5,
  unavailable: 6,
  error: 7,
};

export function planeStatusLabel(status: PlaneStatus): string {
  switch (status) {
    case "ok":
      return "OK";
    case "catching_up":
      return "Catching up";
    case "behind":
      return "Behind";
    case "off":
      return "Off";
    case "blocked":
      return "Blocked";
    case "local_only_expected":
      return "Local only (expected)";
    case "unavailable":
      return "Unavailable";
    case "error":
      return "Error";
    default:
      return status;
  }
}

export function planeNeedsAttention(status: PlaneStatus): boolean {
  return (
    status === "catching_up" ||
    status === "behind" ||
    status === "blocked" ||
    status === "unavailable" ||
    status === "error" ||
    status === "off"
  );
}

function worseStatus(a: PlaneStatus, b: PlaneStatus): PlaneStatus {
  return PLANE_STATUS_RANK[a] >= PLANE_STATUS_RANK[b] ? a : b;
}

/**
 * Map a single inventory row into a plane status.
 * In non-production, local_only → local_only_expected (not failure).
 */
export function inventoryRowToPlaneStatus(
  status: SyncInventoryStatus,
  isProduction: boolean,
): PlaneStatus {
  switch (status) {
    case "synced":
      return "ok";
    case "pending":
      return "catching_up";
    case "blocked":
      return "blocked";
    case "missing":
      return isProduction ? "behind" : "local_only_expected";
    case "local_only":
      return isProduction ? "behind" : "local_only_expected";
    default:
      return "error";
  }
}

function rollupInventoryStatuses(
  rows: SyncInventoryRow[],
  isProduction: boolean,
): { status: PlaneStatus; summary: string } {
  if (rows.length === 0) {
    return {
      status: isProduction ? "unavailable" : "local_only_expected",
      summary: isProduction ? "No inventory rows for this plane." : "Nothing to compare in development.",
    };
  }

  let worst: PlaneStatus = "ok";
  let pending = 0;
  let behind = 0;
  let blocked = 0;
  let localExpected = 0;
  let ok = 0;

  for (const row of rows) {
    const s = inventoryRowToPlaneStatus(row.status, isProduction);
    worst = worseStatus(worst, s);
    if (s === "ok") ok += 1;
    else if (s === "catching_up") pending += 1;
    else if (s === "behind") behind += 1;
    else if (s === "blocked") blocked += 1;
    else if (s === "local_only_expected") localExpected += 1;
  }

  if (worst === "ok") {
    return { status: "ok", summary: `${ok} item${ok === 1 ? "" : "s"} in sync.` };
  }
  if (worst === "blocked") {
    return {
      status: "blocked",
      summary: `${blocked} item${blocked === 1 ? "" : "s"} blocked until GCS migration finishes.`,
    };
  }
  if (worst === "catching_up") {
    return {
      status: "catching_up",
      summary: `${pending} upload${pending === 1 ? "" : "s"} still in progress.`,
    };
  }
  if (worst === "behind") {
    return {
      status: "behind",
      summary: `${behind} item${behind === 1 ? "" : "s"} local-only or missing in the cloud.`,
    };
  }
  if (worst === "local_only_expected") {
    return {
      status: "local_only_expected",
      summary: `${localExpected} local item${localExpected === 1 ? "" : "s"} — cloud compare skipped in development.`,
    };
  }
  return { status: worst, summary: "Check details below." };
}

function filterBySite(rows: SyncInventoryRow[], siteFilter: string): SyncInventoryRow[] {
  if (siteFilter === "all") return rows;
  if (siteFilter === "platform") return rows.filter((r) => !r.siteFolder);
  return rows.filter((r) => r.siteFolder === siteFilter);
}

export function computeConnectionPlane(status: GcsSyncStatusDetail | undefined): CloudSyncPlane {
  const title = "Connection";
  const blurb = "Bucket credentials, layout, and uploads in flight.";

  if (!status) {
    return {
      id: "connection",
      title,
      blurb,
      status: "catching_up",
      summary: "Loading cloud status…",
      needsAttention: false,
    };
  }

  if (status.migrationRequired || status.status === "migration_required") {
    return {
      id: "connection",
      title,
      blurb,
      status: "blocked",
      summary: "GCS writes blocked until multisite migration completes.",
      needsAttention: true,
    };
  }

  if (status.status === "error") {
    return {
      id: "connection",
      title,
      blurb,
      status: "error",
      summary: status.diagnostics?.checkError ?? "Could not verify the bucket.",
      needsAttention: true,
    };
  }

  if (status.status === "unavailable" || !status.available) {
    return {
      id: "connection",
      title,
      blurb,
      status: "unavailable",
      summary: "No bucket name or GCS credentials configured.",
      needsAttention: true,
    };
  }

  if (status.status === "local_dev") {
    const pending = status.pendingUploads;
    return {
      id: "connection",
      title,
      blurb,
      status: "local_only_expected",
      summary: status.bucketName
        ? `Local development — bucket ${status.bucketName} configured; sync not enforced.${pending ? ` ${pending} pending upload(s).` : ""}`
        : "Local development — cloud sync is not enforced.",
      needsAttention: false,
    };
  }

  if (status.status === "syncing" || status.pendingUploads > 0) {
    return {
      id: "connection",
      title,
      blurb,
      status: "catching_up",
      summary: `${status.pendingUploads} pending upload${status.pendingUploads === 1 ? "" : "s"}${
        status.bucketName ? ` · ${status.bucketName}` : ""
      }.`,
      needsAttention: true,
    };
  }

  return {
    id: "connection",
    title,
    blurb,
    status: "ok",
    summary: status.bucketName
      ? `Connected to ${status.bucketName}.`
      : "GCS connected and idle.",
    needsAttention: false,
  };
}

export function computeMediaPlane(
  status: GcsSyncStatusDetail | undefined,
  rows: SyncInventoryRow[],
  siteFilter: string,
): CloudSyncPlane {
  const title = "Media";
  const blurb = "Site images and the image processing queue.";
  const isProduction = status?.isProduction === true;
  // Site filter applies to media; "platform" is global-only so show all media rows.
  const scoped =
    siteFilter === "platform"
      ? rows.filter((r) => r.label === MEDIA_LABEL)
      : filterBySite(
          rows.filter((r) => r.label === MEDIA_LABEL),
          siteFilter,
        );

  const queue = status?.imageQueuePending ?? 0;
  const busy = status?.imageQueueBusy === true;
  const rollup = rollupInventoryStatuses(scoped, isProduction);

  if (status?.migrationRequired) {
    return {
      id: "media",
      title,
      blurb,
      status: "blocked",
      summary: "Media uploads blocked until GCS migration completes.",
      needsAttention: true,
    };
  }

  if (queue > 0 || busy) {
    return {
      id: "media",
      title,
      blurb,
      status: "catching_up",
      summary: busy
        ? `Processing images… ${queue} in queue.`
        : `${queue} image${queue === 1 ? "" : "s"} waiting in the queue.`,
      needsAttention: true,
    };
  }

  const okSummary =
    scoped.length === 0
      ? "No media rows for this filter · image queue clear."
      : `${scoped.length} media row${scoped.length === 1 ? "" : "s"} · image queue clear.`;

  return {
    id: "media",
    title,
    blurb,
    status: rollup.status,
    summary: rollup.status === "ok" && queue === 0 ? okSummary : rollup.summary,
    needsAttention: planeNeedsAttention(rollup.status),
  };
}

export function computeSidecarsPlane(
  status: GcsSyncStatusDetail | undefined,
  rows: SyncInventoryRow[],
  siteFilter: string,
): CloudSyncPlane {
  const title = "Site sidecars";
  const blurb = "Sync state, validation, forms, runtime signals, and related files.";
  const isProduction = status?.isProduction === true;
  const sidecarRows = filterBySite(
    rows.filter((r) => SIDECAR_LABELS.has(r.label)),
    siteFilter === "platform" ? "all" : siteFilter,
  );

  if (status?.migrationRequired) {
    return {
      id: "sidecars",
      title,
      blurb,
      status: "blocked",
      summary: "Sidecar writes blocked until GCS migration completes.",
      needsAttention: true,
    };
  }

  const rollup = rollupInventoryStatuses(sidecarRows, isProduction);
  return {
    id: "sidecars",
    title,
    blurb,
    status: rollup.status,
    summary: rollup.summary,
    needsAttention: planeNeedsAttention(rollup.status),
  };
}

export function computePlatformPlane(
  status: GcsSyncStatusDetail | undefined,
  rows: SyncInventoryRow[],
): CloudSyncPlane {
  const title = "Platform";
  const blurb = "Global sites.yml and user/auth store shared across sites.";
  const isProduction = status?.isProduction === true;
  const platformRows = rows.filter((r) => PLATFORM_LABELS.has(r.label));

  if (status?.migrationRequired) {
    return {
      id: "platform",
      title,
      blurb,
      status: "blocked",
      summary: "Platform uploads blocked until GCS migration completes.",
      needsAttention: true,
    };
  }

  const rollup = rollupInventoryStatuses(platformRows, isProduction);
  return {
    id: "platform",
    title,
    blurb,
    status: rollup.status,
    summary: rollup.summary,
    needsAttention: planeNeedsAttention(rollup.status),
  };
}

export function computeSurvivePlane(durability: DurabilityPlaneInput): CloudSyncPlane {
  const title = OPEN_WORK_CLOUD_BACKUP_LABEL;
  const blurb =
    "Keeps open proposals, lead retries, staff sessions, and MCP login safe if you replace this VPS or wipe the disk.";

  if (!durability) {
    return {
      id: "survive",
      title,
      blurb,
      status: "catching_up",
      summary: "Loading open-work backup…",
      needsAttention: false,
    };
  }

  if (!durability.surviveRedeploys) {
    return {
      id: "survive",
      title,
      blurb,
      status: "off",
      summary:
        "Off (default). Those items only live on this machine — turn on before a new VPS, wipe, or ephemeral host.",
      needsAttention: true,
    };
  }

  if (!durability.gcs_ready || !durability.active) {
    return {
      id: "survive",
      title,
      blurb,
      status: "unavailable",
      summary: "On, but cloud storage or encryption key is not ready.",
      needsAttention: true,
    };
  }

  if (durability.backup_behind) {
    return {
      id: "survive",
      title,
      blurb,
      status: "behind",
      summary:
        durability.summary ??
        "Cloud backup is behind — empty disk before catch-up can lose the latest open work.",
      needsAttention: true,
    };
  }

  if (!durability.hydrated) {
    return {
      id: "survive",
      title,
      blurb,
      status: "catching_up",
      summary: durability.summary ?? "Restoring open work from cloud storage…",
      needsAttention: true,
    };
  }

  return {
    id: "survive",
    title,
    blurb,
    status: "ok",
    summary:
      "On — open proposals, lead retries, sessions, and MCP login are encrypted in the cloud for a new VPS or wiped disk.",
    needsAttention: false,
  };
}

export function computeAllPlanes(input: {
  status: GcsSyncStatusDetail | undefined;
  rows: SyncInventoryRow[];
  siteFilter: string;
  durability: DurabilityPlaneInput;
}): CloudSyncPlane[] {
  return [
    computeConnectionPlane(input.status),
    computeMediaPlane(input.status, input.rows, input.siteFilter),
    computeSidecarsPlane(input.status, input.rows, input.siteFilter),
    computePlatformPlane(input.status, input.rows),
    computeSurvivePlane(input.durability),
  ];
}

export function mediaInventoryRows(
  rows: SyncInventoryRow[],
  siteFilter: string,
): SyncInventoryRow[] {
  const media = rows.filter((r) => r.label === MEDIA_LABEL);
  if (siteFilter === "all" || siteFilter === "platform") return media;
  return media.filter((r) => r.siteFolder === siteFilter);
}

export function sidecarInventoryRows(
  rows: SyncInventoryRow[],
  siteFilter: string,
): SyncInventoryRow[] {
  const sidecars = rows.filter((r) => SIDECAR_LABELS.has(r.label));
  if (siteFilter === "all") return sidecars;
  if (siteFilter === "platform") return [];
  return sidecars.filter((r) => r.siteFolder === siteFilter);
}

export function platformInventoryRows(rows: SyncInventoryRow[]): SyncInventoryRow[] {
  return rows.filter((r) => PLATFORM_LABELS.has(r.label));
}

export function pendingUploadRows(rows: SyncInventoryRow[]): SyncInventoryRow[] {
  return rows.filter((r) => r.label === "Pending upload" || r.status === "pending");
}
