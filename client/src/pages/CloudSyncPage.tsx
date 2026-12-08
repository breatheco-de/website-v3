import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Cloud,
  Copy,
  Info,
  Loader2,
  RefreshCw,
  Stethoscope,
  XCircle,
} from "lucide-react";
import { Link } from "wouter";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PrivateHistoryBackButton } from "@/components/private/PrivateHistoryBackButton";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ToggleButtonBar, ToggleButtonBarTrigger } from "@/components/ui/toggle-button-bar";
import { cn } from "@/lib/utils";
import { getSessionHeaders } from "@/lib/sessionHeaders";
import { useSystemAlerts } from "@/hooks/useSystemAlerts";
import { useFormatSitePath } from "@/hooks/useFormatSitePath";
import {
  inventoryStatusLabel,
  inventoryCategoryDescription,
  useGcsSyncInventory,
  useGcsSyncStatus,
  type GcsConnectionCheck,
  type GcsConnectionTestResponse,
  type GcsKeyProbe,
  type SyncInventoryRow,
  type SyncInventoryStatus,
} from "@/hooks/useGcsSyncStatus";
import SyncArtifactMenu from "@/components/cloud-sync/SyncArtifactMenu";
import PlaneCard from "@/components/cloud-sync/PlaneCard";
import {
  computeAllPlanes,
  mediaInventoryRows,
  platformInventoryRows,
  sidecarInventoryRows,
  type DurabilityPlaneInput,
  type PlaneId,
} from "@/lib/cloudSyncPlanes";
import {
  DURABILITY_LIMITATION_ROWS,
  OPEN_WORK_CLOUD_BACKUP_LABEL,
  SURVIVE_REDEPLOY_OFF_SUMMARY,
} from "@shared/durability-limitations";
import { useToast } from "@/hooks/use-toast";

interface SiteRegistryEntry {
  domain: string;
  contentFolder: string;
  githubRepoUrl?: string;
}

type DurabilityApiResponse = {
  config: { surviveRedeploys: boolean; updatedAt: number };
  status: {
    survive_redeploys: boolean;
    active: boolean;
    hydrated: boolean;
    backup_behind: boolean;
    summary: string | null;
    limitations: Array<{ capability: string; without_cloud: string; with_cloud: string }>;
  };
  gcs_ready: boolean;
  active: boolean;
};

function formatInventoryLocalPath(
  localPath: string | null,
  siteFolder: string | null,
  formatSitePath: (filePath: string) => string,
): string {
  if (!localPath) return "—";
  const relative = formatSitePath(localPath);
  if (!siteFolder) return relative;
  const normalized = relative.replace(/^\/+/, "");
  return normalized ? `${siteFolder}/${normalized}` : siteFolder;
}

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

function CopyableMonoText({
  text,
  testId,
}: {
  text: string | null | undefined;
  testId: string;
}) {
  const [copied, setCopied] = useState(false);
  const display = text ?? "—";
  const canCopy = Boolean(text);

  function handleCopy() {
    if (!text) return;
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  return (
    <div className="flex items-center gap-1.5 min-w-0">
      <button
        type="button"
        onClick={handleCopy}
        disabled={!canCopy}
        className={cn(
          "text-sm font-mono truncate text-left min-w-0 flex-1",
          canCopy && "cursor-pointer hover:text-foreground transition-colors",
          !canCopy && "cursor-default",
        )}
        title={canCopy ? (copied ? "Copied!" : text ?? undefined) : undefined}
        data-testid={testId}
      >
        {display}
      </button>
      {canCopy && (
        <button
          type="button"
          onClick={handleCopy}
          className={cn(
            "shrink-0 inline-flex items-center justify-center h-5 w-5 rounded-sm",
            "text-muted-foreground hover:text-foreground transition-colors",
            "focus:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          )}
          title={copied ? "Copied!" : "Copy to clipboard"}
          aria-label="Copy to clipboard"
          data-testid={`${testId}-copy`}
        >
          {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
        </button>
      )}
    </div>
  );
}

function InlineInfoPopover({
  testId,
  children,
}: {
  testId?: string;
  children: React.ReactNode;
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            "inline-flex items-center justify-center h-4 w-4 rounded-sm shrink-0",
            "text-muted-foreground hover:text-foreground transition-colors",
            "focus:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          )}
          aria-label="More information"
          data-testid={testId}
        >
          <Info className="h-3.5 w-3.5" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-80 text-sm text-muted-foreground space-y-2" side="top" align="start">
        {children}
      </PopoverContent>
    </Popover>
  );
}

function inventoryBadgeVariant(status: SyncInventoryStatus): "default" | "secondary" | "destructive" | "outline" {
  switch (status) {
    case "synced":
      return "default";
    case "pending":
      return "secondary";
    case "blocked":
      return "destructive";
    case "missing":
      return "outline";
    default:
      return "outline";
  }
}

function ClickableStatusBadge({
  badge,
  testId,
  title,
  children,
}: {
  badge: React.ReactNode;
  testId?: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            "inline-flex rounded-md focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2",
            "cursor-pointer",
          )}
          data-testid={testId}
        >
          {badge}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-80 text-sm" side="left" align="start">
        <p className="font-medium mb-2">{title}</p>
        <div className="text-muted-foreground text-xs leading-relaxed space-y-2">{children}</div>
      </PopoverContent>
    </Popover>
  );
}

function ConnectionCheckRow({ check }: { check: GcsConnectionCheck }) {
  const Icon =
    check.status === "ok"
      ? Check
      : check.status === "warn"
        ? AlertTriangle
        : check.status === "error"
          ? XCircle
          : Info;

  const iconClass =
    check.status === "ok"
      ? "text-status-online"
      : check.status === "warn"
        ? "text-amber-600 dark:text-amber-400"
        : check.status === "error"
          ? "text-destructive"
          : "text-muted-foreground";

  return (
    <div
      className="flex gap-2.5 py-2 border-b border-border last:border-0"
      data-testid={`connection-check-${check.id}`}
    >
      <Icon className={cn("h-4 w-4 shrink-0 mt-0.5", iconClass)} />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">{check.label}</p>
        <p className="text-xs text-muted-foreground">{check.summary}</p>
        {check.detail && (
          <p
            className={cn(
              "text-xs mt-1 break-all",
              check.status === "error" ? "text-destructive font-mono" : "text-muted-foreground",
            )}
          >
            {check.detail}
          </p>
        )}
      </div>
    </div>
  );
}

function ProbeStatusBadge({ probe, testId }: { probe: GcsKeyProbe; testId?: string }) {
  const label =
    probe.status === "found" ? "Found" : probe.status === "legacy" ? "Legacy" : "Missing";
  const badge = (
    <Badge
      variant={
        probe.status === "found" ? "default" : probe.status === "legacy" ? "secondary" : "outline"
      }
      className="text-[10px]"
    >
      {label}
    </Badge>
  );

  if (probe.status === "found") {
    return (
      <ClickableStatusBadge badge={badge} testId={testId ?? "badge-probe-found"} title="Found">
        <p>
          This object exists in GCS at the canonical multisite key. No migration action needed for
          this file.
        </p>
        <p>
          Key: <span className="font-mono break-all">{probe.foundKey ?? probe.expectedKey}</span>
        </p>
      </ClickableStatusBadge>
    );
  }

  if (probe.status === "legacy") {
    return (
      <ClickableStatusBadge badge={badge} testId={testId ?? "badge-probe-legacy"} title="Legacy">
        <p>
          This object exists in GCS but under an older prefix. The app can still read it via legacy
          fallback keys.
        </p>
        <p>
          Found at: <span className="font-mono break-all">{probe.foundKey}</span>
        </p>
        <p>
          Expected: <span className="font-mono break-all">{probe.expectedKey}</span>
        </p>
      </ClickableStatusBadge>
    );
  }

  return (
    <ClickableStatusBadge badge={badge} testId={testId ?? "badge-probe-missing"} title="Missing">
      <p>
        No object was found at the expected multisite key or any known legacy fallback in the bucket.
      </p>
      <p>
        Expected: <span className="font-mono break-all">{probe.expectedKey}</span>
      </p>
    </ClickableStatusBadge>
  );
}

function KeySampleList({ keys, empty = "—" }: { keys: string[]; empty?: string }) {
  if (!keys.length) {
    return <p className="font-mono text-xs text-muted-foreground">{empty}</p>;
  }
  return (
    <ul className="font-mono text-xs space-y-0.5">
      {keys.map((k) => (
        <li key={k} className="truncate" title={k}>
          {k}
        </li>
      ))}
    </ul>
  );
}

function InventoryStatusBadge({
  status,
  isProduction,
  testId,
}: {
  status: SyncInventoryStatus;
  isProduction?: boolean;
  testId?: string;
}) {
  const badge = (
    <Badge variant={inventoryBadgeVariant(status)} className="text-xs">
      {inventoryStatusLabel(status)}
    </Badge>
  );

  switch (status) {
    case "synced":
      return (
        <ClickableStatusBadge badge={badge} testId={testId ?? "badge-inventory-synced"} title="Synced">
          <p>
            This item was found in Google Cloud Storage. The timestamp reflects the object&apos;s last
            update time in the bucket.
          </p>
        </ClickableStatusBadge>
      );
    case "pending":
      return (
        <ClickableStatusBadge badge={badge} testId={testId ?? "badge-inventory-pending"} title="Pending">
          <p>
            This item is queued for upload from this instance — either a debounced write is in
            progress or an image/job pipeline is still processing.
          </p>
        </ClickableStatusBadge>
      );
    case "blocked":
      return (
        <ClickableStatusBadge badge={badge} testId={testId ?? "badge-inventory-blocked"} title="Blocked">
          <p>
            GCS writes are blocked because the bucket still uses the old flat layout and migration
            has not completed.
          </p>
        </ClickableStatusBadge>
      );
    case "missing":
      return (
        <ClickableStatusBadge badge={badge} testId={testId ?? "badge-inventory-missing"} title="Missing">
          <p>
            This item was not found locally or in GCS. It may not have been created yet, or the
            path may be misconfigured.
          </p>
        </ClickableStatusBadge>
      );
    case "local_only":
      return (
        <ClickableStatusBadge badge={badge} testId={testId ?? "badge-local-only-info"} title="Local only">
          <p>
            This item exists on this machine&apos;s filesystem but has not been found in Google Cloud
            Storage.
          </p>
          <p>
            {isProduction
              ? "In production, this usually means the file has not been uploaded to the bucket yet."
              : "In local development, this is expected — GCS sync is not compared unless you are in production with GCS configured."}
          </p>
        </ClickableStatusBadge>
      );
    default:
      return badge;
  }
}

function OldLayoutPendingDeletionWarning({
  hasNewLayout,
  testId,
  compact,
}: {
  hasNewLayout: boolean;
  testId?: string;
  compact?: boolean;
}) {
  return (
    <div
      className={cn(
        "rounded-md border border-amber-200 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-950/20 flex gap-2.5",
        compact ? "p-2.5" : "p-3",
      )}
      data-testid={testId}
      role="alert"
    >
      <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400 mt-0.5" />
      <div className="text-xs leading-relaxed space-y-1.5">
        <p className="font-medium text-foreground">Legacy objects pending deletion</p>
        <p className="text-muted-foreground">
          Objects under the legacy prefixes (flat{" "}
          <span className="font-mono">media/</span>,{" "}
          <span className="font-mono">sync/{"{site}/"}</span>, etc.) are still present
          {hasNewLayout
            ? " alongside the new multisite keys. "
            : ". "}
          Remove them with{" "}
          <span className="font-mono">scripts/admin/migrate-gcs-multisite.ts --execute --delete-source</span>
          {" "}after confirming the new layout looks correct.
        </p>
        {!compact && (
          <p className="text-muted-foreground">
            Deletion cannot be undone without bucket versioning.
          </p>
        )}
      </div>
    </div>
  );
}

function InventoryRowsTable({
  rows,
  isProduction,
  formatSitePath,
  loading,
}: {
  rows: SyncInventoryRow[];
  isProduction?: boolean;
  formatSitePath: (filePath: string) => string;
  loading?: boolean;
}) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Category</TableHead>
          <TableHead>Local vs Cloud Paths</TableHead>
          <TableHead>Status</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {loading ? (
          <TableRow>
            <TableCell colSpan={3} className="text-center text-muted-foreground py-8">
              <Loader2 className="h-5 w-5 animate-spin inline-block" />
            </TableCell>
          </TableRow>
        ) : rows.length ? (
          rows.map((row) => {
            const categoryHelp = inventoryCategoryDescription(row.label);
            return (
              <TableRow key={row.id} data-testid={`inventory-row-${row.id}`}>
                <TableCell className="align-top">
                  <div className="flex items-center gap-1">
                    <span className="text-sm font-medium">{row.label}</span>
                    {categoryHelp && (
                      <InlineInfoPopover testId={`info-inventory-${row.id}`}>
                        <p className="text-xs leading-relaxed">{categoryHelp}</p>
                      </InlineInfoPopover>
                    )}
                  </div>
                  {row.siteFolder && (
                    <p className="text-xs text-muted-foreground font-mono mt-0.5">{row.siteFolder}</p>
                  )}
                </TableCell>
                <TableCell className="align-top">
                  <div className="space-y-1 text-xs font-mono text-muted-foreground">
                    <p className="truncate" title={row.gcsKey}>
                      <span className="text-muted-foreground/70">GCS </span>
                      {row.gcsKey}
                    </p>
                    <p
                      className="truncate"
                      title={formatInventoryLocalPath(row.localPath, row.siteFolder, formatSitePath)}
                    >
                      <span className="text-muted-foreground/70">Local </span>
                      {formatInventoryLocalPath(row.localPath, row.siteFolder, formatSitePath)}
                    </p>
                  </div>
                </TableCell>
                <TableCell className="align-top">
                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5">
                      <InventoryStatusBadge
                        status={row.status}
                        isProduction={isProduction}
                        testId={`badge-inventory-${row.id}`}
                      />
                      {row.artifactKind && (
                        <SyncArtifactMenu
                          kind={row.artifactKind}
                          siteFolder={row.siteFolder}
                          label={row.label}
                        />
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground whitespace-nowrap">
                      {row.status === "pending" ? (
                        "—"
                      ) : (
                        <>
                          {formatDate(row.lastSyncedAt)}
                          {row.lastSyncedSource && (
                            <span className="ml-1 opacity-70">({row.lastSyncedSource})</span>
                          )}
                        </>
                      )}
                    </p>
                  </div>
                </TableCell>
              </TableRow>
            );
          })
        ) : (
          <TableRow>
            <TableCell colSpan={3} className="text-center text-muted-foreground py-6 text-sm">
              No items for this filter
            </TableCell>
          </TableRow>
        )}
      </TableBody>
    </Table>
  );
}

function SurvivePlaneDrill({
  data,
  isLoading,
  mcpAuthSamples,
  durabilitySamples,
}: {
  data: DurabilityApiResponse | undefined;
  isLoading: boolean;
  mcpAuthSamples: string[];
  durabilitySamples: string[];
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [saving, setSaving] = useState(false);
  const [limitationsOpen, setLimitationsOpen] = useState(false);

  const enabled = data?.config.surviveRedeploys === true;
  const gcsReady = data?.gcs_ready === true;

  const onToggle = async (next: boolean) => {
    if (next && !gcsReady) {
      setLimitationsOpen(true);
      toast({
        title: "Cloud storage required",
        description: `${OPEN_WORK_CLOUD_BACKUP_LABEL} needs a GCS bucket and MCP_TOKEN_ENCRYPTION_KEY before it can turn on. See the limitations below.`,
        variant: "destructive",
      });
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/admin/durability", {
        method: "PUT",
        headers: { ...getSessionHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({ surviveRedeploys: next }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setLimitationsOpen(true);
        toast({
          title: `Could not update ${OPEN_WORK_CLOUD_BACKUP_LABEL}`,
          description: typeof body.error === "string" ? body.error : "Check cloud configuration.",
          variant: "destructive",
        });
        return;
      }
      await queryClient.invalidateQueries({ queryKey: ["/api/admin/durability"] });
      toast({
        title: next ? `${OPEN_WORK_CLOUD_BACKUP_LABEL}: on` : `${OPEN_WORK_CLOUD_BACKUP_LABEL}: off`,
        description: next
          ? "Open proposals, lead recovery, staff sessions, and MCP login will sync to the cloud — so they come back after a new VPS or wiped disk."
          : "Those items only live on this machine until you turn it back on.",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3" data-testid="survive-plane-drill">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground max-w-xl">
          {enabled
            ? "Open proposals, undelivered lead recovery, staff sessions, and MCP login sync to encrypted cloud storage — so they come back after a new VPS or wiped disk."
            : SURVIVE_REDEPLOY_OFF_SUMMARY}
        </p>
        <div className="flex items-center gap-2 shrink-0">
          {isLoading ? (
            <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
          ) : (
            <>
              <span className="text-xs text-muted-foreground">{enabled ? "On" : "Off"}</span>
              <Switch
                checked={enabled}
                disabled={saving}
                onCheckedChange={(v) => void onToggle(v)}
                data-testid="switch-survive-redeploys"
              />
            </>
          )}
        </div>
      </div>

      {data?.status.backup_behind && (
        <p className="text-sm text-amber-700 dark:text-amber-400" data-testid="text-backup-behind">
          {data.status.summary ||
            "Cloud backup is behind. If this machine is replaced or the disk is emptied before catch-up, the latest open work can be lost."}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => setLimitationsOpen(true)}
          data-testid="button-survive-limitations"
        >
          What survives / what does not
        </Button>
      </div>

      <Collapsible>
        <CollapsibleTrigger className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
          <ChevronDown className="h-3.5 w-3.5" />
          Read more (advanced)
        </CollapsibleTrigger>
        <CollapsibleContent className="mt-2 text-xs text-muted-foreground space-y-2 leading-relaxed">
          <p>
            Uses encrypted blobs under <span className="font-mono">mcp-auth/</span> (sessions, MCP) and{" "}
            <span className="font-mono">durability/</span> (proposals hot + monthly archives, leads hot).
            Needs <span className="font-mono">GCS_BUCKET_NAME</span> and{" "}
            <span className="font-mono">MCP_TOKEN_ENCRYPTION_KEY</span> (64 hex). Closed proposal history
            older than 60 days stays in monthly archives until you load a month from Proposals.
          </p>
          {mcpAuthSamples.length > 0 && (
            <div>
              <p className="font-medium text-foreground mb-1">MCP auth samples</p>
              <KeySampleList keys={mcpAuthSamples} />
            </div>
          )}
          {durabilitySamples.length > 0 && (
            <div>
              <p className="font-medium text-foreground mb-1">Durability samples</p>
              <KeySampleList keys={durabilitySamples} />
            </div>
          )}
        </CollapsibleContent>
      </Collapsible>

      <Dialog open={limitationsOpen} onOpenChange={setLimitationsOpen}>
        <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto" data-testid="dialog-survive-limitations">
          <DialogHeader>
            <DialogTitle>{OPEN_WORK_CLOUD_BACKUP_LABEL} — limitations</DialogTitle>
            <DialogDescription>
              {!gcsReady && enabled === false
                ? "Turn this on only after cloud storage and the encryption key are configured."
                : "Compare only on this machine vs also in cloud. Benefit when on: open work survives a new VPS or empty disk — not required for a normal code update that keeps this disk."}
            </DialogDescription>
          </DialogHeader>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Capability</TableHead>
                <TableHead>Only on this machine</TableHead>
                <TableHead>Also in cloud</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(data?.status.limitations ?? DURABILITY_LIMITATION_ROWS).map((row) => (
                <TableRow key={row.capability}>
                  <TableCell className="text-sm">{row.capability}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">{row.without_cloud}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">{row.with_cloud}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <DialogFooter>
            <Button variant="outline" onClick={() => setLimitationsOpen(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function CloudSyncPage() {
  const queryClient = useQueryClient();
  const { data: status, isLoading, isFetching, refetch, dataUpdatedAt: statusUpdatedAt } = useGcsSyncStatus({
    detail: true,
    refetchInterval: 10_000,
  });
  const {
    data: inventory,
    isLoading: inventoryLoading,
    isFetching: inventoryFetching,
    dataUpdatedAt: inventoryUpdatedAt,
  } = useGcsSyncInventory();
  const { data: durabilityData, isLoading: durabilityLoading } = useQuery<DurabilityApiResponse>({
    queryKey: ["/api/admin/durability"],
    queryFn: async () => {
      const res = await fetch("/api/admin/durability", { headers: getSessionHeaders() });
      if (!res.ok) throw new Error("Failed to load durability settings");
      return res.json();
    },
  });
  const { data: sites } = useQuery<SiteRegistryEntry[]>({
    queryKey: ["/api/sites"],
    staleTime: 30_000,
  });
  const { recheckGcsMigration, recheckingGcs, recheckMessage } = useSystemAlerts();
  const formatSitePath = useFormatSitePath();
  const [siteFilter, setSiteFilter] = useState<string>("all");
  const [showDiagnosticsAdvanced, setShowDiagnosticsAdvanced] = useState(false);
  const [connectionTestOpen, setConnectionTestOpen] = useState(false);
  const [connectionTestResult, setConnectionTestResult] = useState<GcsConnectionTestResponse | null>(null);
  const [connectionTestError, setConnectionTestError] = useState<string | null>(null);
  const [testingConnection, setTestingConnection] = useState(false);
  const [showConnectionTestAdvanced, setShowConnectionTestAdvanced] = useState(false);
  const [planeOpen, setPlaneOpen] = useState<Partial<Record<PlaneId, boolean>>>({});
  const [planesInitialized, setPlanesInitialized] = useState(false);

  const diagnostics = status?.diagnostics;
  const rows = inventory?.rows ?? [];
  const isRefreshing = isFetching || inventoryFetching;

  const durabilityInput: DurabilityPlaneInput = durabilityData
    ? {
        surviveRedeploys: durabilityData.config.surviveRedeploys === true,
        active: durabilityData.active === true,
        hydrated: durabilityData.status.hydrated === true,
        backup_behind: durabilityData.status.backup_behind === true,
        summary: durabilityData.status.summary,
        gcs_ready: durabilityData.gcs_ready === true,
      }
    : null;

  const planes = useMemo(
    () =>
      computeAllPlanes({
        status,
        rows,
        siteFilter,
        durability: durabilityInput,
      }),
    // durabilityInput fields are primitives from durabilityData
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [status, rows, siteFilter, durabilityData],
  );

  useEffect(() => {
    if (planesInitialized) return;
    if (isLoading || inventoryLoading || durabilityLoading) return;
    const next: Partial<Record<PlaneId, boolean>> = {};
    for (const p of planes) {
      if (p.needsAttention) next[p.id] = true;
    }
    setPlaneOpen(next);
    setPlanesInitialized(true);
  }, [planes, planesInitialized, isLoading, inventoryLoading, durabilityLoading]);

  const domainByContentFolder = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of sites ?? []) {
      if (s.contentFolder) map.set(s.contentFolder, s.domain);
    }
    return map;
  }, [sites]);

  const inventorySiteFolders = useMemo(() => {
    const folders = new Set<string>();
    for (const row of rows) {
      if (row.siteFolder) folders.add(row.siteFolder);
    }
    return [...folders].sort();
  }, [rows]);

  const mediaRows = useMemo(() => mediaInventoryRows(rows, siteFilter), [rows, siteFilter]);
  const sidecarRows = useMemo(() => sidecarInventoryRows(rows, siteFilter), [rows, siteFilter]);
  const platformRows = useMemo(() => platformInventoryRows(rows), [rows]);
  const pendingKeys = status?.pendingUploadKeys ?? [];

  const lastRefreshedAt = Math.max(statusUpdatedAt || 0, inventoryUpdatedAt || 0);

  const handleRefresh = () => {
    void refetch();
    void queryClient.invalidateQueries({ queryKey: ["/api/admin/gcs-sync-inventory"] });
    void queryClient.invalidateQueries({ queryKey: ["/api/admin/durability"] });
  };

  const handleTestConnection = async () => {
    setTestingConnection(true);
    setConnectionTestError(null);
    try {
      const res = await fetch("/api/admin/gcs-connection-test", {
        method: "POST",
        headers: getSessionHeaders(),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(typeof body.error === "string" ? body.error : "Connection test failed");
      }
      const result = (await res.json()) as GcsConnectionTestResponse;
      setConnectionTestResult(result);
      setConnectionTestOpen(true);
      void queryClient.invalidateQueries({ queryKey: ["/api/admin/gcs-sync-status", "detail"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/admin/gcs-sync-inventory"] });
    } catch (err) {
      setConnectionTestError(err instanceof Error ? err.message : "Connection test failed");
      setConnectionTestOpen(true);
    } finally {
      setTestingConnection(false);
    }
  };

  const setOpen = (id: PlaneId, open: boolean) => {
    setPlaneOpen((prev) => ({ ...prev, [id]: open }));
  };

  const connectionPlane = planes.find((p) => p.id === "connection")!;
  const mediaPlane = planes.find((p) => p.id === "media")!;
  const sidecarsPlane = planes.find((p) => p.id === "sidecars")!;
  const platformPlane = planes.find((p) => p.id === "platform")!;
  const survivePlane = planes.find((p) => p.id === "survive")!;

  return (
    <div className="min-h-screen bg-background p-6 space-y-6 max-w-6xl mx-auto">
      <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto] gap-4 items-start">
        <div className="flex items-start gap-3 min-w-0">
          <PrivateHistoryBackButton
            fallbackHref="/"
            data-testid="button-back-from-cloud-sync"
            className="shrink-0"
            iconClassName="h-4 w-4"
          />
          <div className="min-w-0">
            <h1 className="text-2xl font-bold flex items-center gap-2" data-testid="text-cloud-sync-title">
              <Cloud className="h-6 w-6 text-muted-foreground shrink-0" />
              Cloud Sync
            </h1>
            <p className="text-sm text-muted-foreground mt-0.5 max-w-2xl" data-testid="text-cloud-sync-subtitle">
              Google Cloud health for media and runtime state that must survive hosts — not where you
              publish YAML pages. Use{" "}
              <Link href="/private/repository-sync" className="underline underline-offset-2 hover:text-foreground">
                Repository Sync
              </Link>{" "}
              for content commits.
            </p>
          </div>
        </div>
        <div className="flex flex-col items-start sm:items-end gap-1 shrink-0 sm:justify-self-end">
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              onClick={handleRefresh}
              disabled={isRefreshing || testingConnection}
              data-testid="button-refresh-cloud-sync"
            >
              <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
              Refresh
            </Button>
            <Button
              variant="outline"
              onClick={() => void handleTestConnection()}
              disabled={isRefreshing || testingConnection}
              data-testid="button-test-gcs-connection"
            >
              {testingConnection ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              ) : (
                <Stethoscope className="h-4 w-4 mr-2" />
              )}
              {testingConnection ? "Testing…" : "Test connection"}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground" data-testid="text-last-refresh">
            {isRefreshing
              ? "Refreshing…"
              : lastRefreshedAt > 0
                ? `Last refreshed ${formatDate(new Date(lastRefreshedAt).toISOString())}`
                : "Not refreshed yet"}
          </p>
        </div>
      </div>

      {status?.migrationRequired && (
        <Card className="border-amber-200 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-950/20" data-testid="banner-gcs-migration">
          <CardContent className="pt-6">
            <p className="text-sm text-foreground font-medium">GCS migration required</p>
            <p className="text-sm text-muted-foreground mt-1">
              Bucket uses the old flat layout. GCS writes are blocked until migration completes. Run{" "}
              <span className="font-mono text-xs">
                npx tsx scripts/admin/migrate-gcs-multisite.ts --to-bucket=&lt;bucket&gt; --execute
              </span>
              .
            </p>
            <div className="flex flex-wrap items-center gap-2 mt-3">
              <Button
                variant="outline"
                size="sm"
                onClick={() => void recheckGcsMigration()}
                disabled={recheckingGcs}
                data-testid="button-recheck-gcs-migration"
              >
                {recheckingGcs ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5 mr-1" />
                )}
                Re-check migration
              </Button>
              {recheckMessage && (
                <span className="text-xs text-muted-foreground">{recheckMessage}</span>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {(inventorySiteFolders.length > 0 || rows.some((r) => !r.siteFolder)) && (
        <div className="flex flex-wrap items-center gap-2" data-testid="cloud-sync-site-filter">
          <span className="text-xs text-muted-foreground uppercase tracking-wide shrink-0">Site</span>
          <ToggleButtonBar
            value={siteFilter}
            onValueChange={(v) => v && setSiteFilter(v)}
            listTestId="inventory-site-filter"
          >
            <ToggleButtonBarTrigger value="all">All</ToggleButtonBarTrigger>
            {rows.some((r) => !r.siteFolder) && (
              <ToggleButtonBarTrigger value="platform">Global (All sites)</ToggleButtonBarTrigger>
            )}
            {inventorySiteFolders.map((folder) => {
              const domain = domainByContentFolder.get(folder);
              return (
                <ToggleButtonBarTrigger
                  key={folder}
                  value={folder}
                  title={domain ? `${domain} (${folder})` : folder}
                >
                  <span className="font-mono">{domain ?? folder}</span>
                </ToggleButtonBarTrigger>
              );
            })}
          </ToggleButtonBar>
          <p className="text-xs text-muted-foreground w-full sm:w-auto">
            Filter applies to Media and Site sidecars. Platform and Survive stay global.
          </p>
        </div>
      )}

      <div className="space-y-4">
        <PlaneCard
          plane={connectionPlane}
          open={planeOpen.connection === true}
          onOpenChange={(o) => setOpen("connection", o)}
        >
          <div className="space-y-3 text-sm">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <p className="text-xs text-muted-foreground uppercase tracking-wide mb-1">Bucket</p>
                <CopyableMonoText text={status?.bucketName} testId="text-bucket-name" />
                <p className="text-xs text-muted-foreground mt-1">
                  Set <span className="font-mono">bucket_name</span> in sites.yml or{" "}
                  <span className="font-mono">GCS_BUCKET_NAME</span>. Restart after changing.
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground uppercase tracking-wide mb-1">Environment</p>
                <p>{status?.isProduction ? "Production" : "Development"}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground uppercase tracking-wide mb-1">Pending uploads</p>
                <p className="text-lg font-semibold tabular-nums" data-testid="text-pending-uploads">
                  {status?.pendingUploads ?? 0}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground uppercase tracking-wide mb-1">Image queue</p>
                <p className="text-lg font-semibold tabular-nums" data-testid="text-image-queue-pending">
                  {status?.imageQueuePending ?? 0}
                </p>
                {status?.imageQueueBusy && (
                  <p className="text-xs text-muted-foreground">Processing now…</p>
                )}
              </div>
            </div>
            {pendingKeys.length > 0 && (
              <div>
                <p className="text-xs text-muted-foreground uppercase tracking-wide mb-1">Pending keys</p>
                <ul className="space-y-1">
                  {pendingKeys.map((key) => (
                    <li key={key} className="font-mono text-xs text-muted-foreground truncate">
                      {key}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <p className="text-xs text-muted-foreground">
              Use <span className="font-medium text-foreground">Test connection</span> in the header to
              probe credentials and platform objects.
            </p>
          </div>
        </PlaneCard>

        <PlaneCard
          plane={mediaPlane}
          open={planeOpen.media === true}
          onOpenChange={(o) => setOpen("media", o)}
        >
          <InventoryRowsTable
            rows={mediaRows}
            isProduction={status?.isProduction}
            formatSitePath={formatSitePath}
            loading={inventoryLoading}
          />
        </PlaneCard>

        <PlaneCard
          plane={sidecarsPlane}
          open={planeOpen.sidecars === true}
          onOpenChange={(o) => setOpen("sidecars", o)}
        >
          <p className="text-xs text-muted-foreground mb-2">
            Single-file rows show a ⋮ menu: View, Download from GCS, or Upload to GCS (production).
            Last-write-wins.
          </p>
          <InventoryRowsTable
            rows={sidecarRows}
            isProduction={status?.isProduction}
            formatSitePath={formatSitePath}
            loading={inventoryLoading}
          />
        </PlaneCard>

        <PlaneCard
          plane={platformPlane}
          open={planeOpen.platform === true}
          onOpenChange={(o) => setOpen("platform", o)}
        >
          <InventoryRowsTable
            rows={platformRows}
            isProduction={status?.isProduction}
            formatSitePath={formatSitePath}
            loading={inventoryLoading}
          />
        </PlaneCard>

        <PlaneCard
          plane={survivePlane}
          open={planeOpen.survive === true}
          onOpenChange={(o) => setOpen("survive", o)}
        >
          <SurvivePlaneDrill
            data={durabilityData}
            isLoading={durabilityLoading}
            mcpAuthSamples={diagnostics?.platform?.mcpAuthSamples ?? []}
            durabilitySamples={diagnostics?.platform?.durabilitySamples ?? []}
          />
        </PlaneCard>
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Diagnostics</CardTitle>
          <CardDescription>
            Bucket layout probes and key samples for engineers. Not required for day-to-day sync health.
          </CardDescription>
          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-0 text-xs w-fit"
            onClick={() => setShowDiagnosticsAdvanced((v) => !v)}
            data-testid="button-diagnostics-read-more"
          >
            {showDiagnosticsAdvanced ? "Hide advanced" : "Read more (advanced)"}
          </Button>
        </CardHeader>
        {showDiagnosticsAdvanced && diagnostics && (
          <CardContent className="space-y-3 text-sm" data-testid="diagnostics-advanced">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-muted-foreground text-xs uppercase tracking-wide mb-1">Old layout</p>
                {diagnostics.hasOldLayout ? (
                  <p className="flex items-center gap-1.5 text-amber-700 dark:text-amber-400 font-medium">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    Detected
                  </p>
                ) : (
                  <p>Not detected</p>
                )}
              </div>
              <div>
                <p className="text-muted-foreground text-xs uppercase tracking-wide mb-1">New layout</p>
                <p>{diagnostics.hasNewLayout ? "Detected" : "Not detected"}</p>
              </div>
              <div>
                <p className="text-muted-foreground text-xs uppercase tracking-wide mb-1">Media segment</p>
                <p className="font-mono">{diagnostics.mediaSegment}</p>
              </div>
              <div>
                <p className="text-muted-foreground text-xs uppercase tracking-wide mb-1">Environment</p>
                <p>{status?.isProduction ? "Production" : "Development"}</p>
              </div>
            </div>
            {diagnostics.hasOldLayout && (
              <OldLayoutPendingDeletionWarning
                hasNewLayout={diagnostics.hasNewLayout}
                testId="bucket-architecture-old-layout-warning"
                compact
              />
            )}
            {diagnostics.checkError && (
              <p className="text-destructive text-xs">{diagnostics.checkError}</p>
            )}

            {diagnostics.platform && (
              <div className="space-y-2 border-t pt-3">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Platform (multisite)
                </p>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="text-xs">Sync file</TableHead>
                      <TableHead className="text-xs">Expected key</TableHead>
                      <TableHead className="text-xs">Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {[diagnostics.platform.sitesYml, diagnostics.platform.userStore].map((probe) => (
                      <TableRow key={probe.expectedKey}>
                        <TableCell className="text-xs py-2">{probe.label}</TableCell>
                        <TableCell className="font-mono text-xs py-2 max-w-[240px] truncate" title={probe.foundKey ?? probe.expectedKey}>
                          {probe.foundKey ?? probe.expectedKey}
                        </TableCell>
                        <TableCell className="py-2">
                          <ProbeStatusBadge
                            probe={probe}
                            testId={`badge-probe-platform-${probe.label.replace(/\s+/g, "-").toLowerCase()}`}
                          />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}

            {diagnostics.sites?.map((site) => (
              <div key={site.siteFolder} className="space-y-2 border-t pt-3">
                <Badge variant="outline" className="text-[10px] font-mono font-normal">
                  {site.siteFolder}
                </Badge>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="text-xs">Sync file</TableHead>
                      <TableHead className="text-xs">Expected key</TableHead>
                      <TableHead className="text-xs">Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {site.syncFiles.map((probe) => (
                      <TableRow key={probe.expectedKey}>
                        <TableCell className="text-xs py-2">{probe.label}</TableCell>
                        <TableCell className="font-mono text-xs py-2 max-w-[240px] truncate" title={probe.expectedKey}>
                          {probe.expectedKey}
                        </TableCell>
                        <TableCell className="py-2">
                          <ProbeStatusBadge probe={probe} testId={`badge-probe-${site.siteFolder}-${probe.label}`} />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div>
                    <p className="text-muted-foreground text-xs mb-1">Media samples</p>
                    <KeySampleList keys={site.mediaSamples} empty="No media objects" />
                  </div>
                  <div>
                    <p className="text-muted-foreground text-xs mb-1">Conversation samples</p>
                    <KeySampleList keys={site.conversationSamples} empty="No snapshots" />
                  </div>
                  <div>
                    <p className="text-muted-foreground text-xs mb-1">Lighthouse samples</p>
                    <KeySampleList keys={site.lighthouseSamples} empty="No reports" />
                  </div>
                </div>
                {site.legacySyncSamples.length > 0 && (
                  <p className="text-xs text-amber-600 dark:text-amber-400">
                    Legacy sync prefix still has {site.legacySyncSamples.length} object(s) under{" "}
                    <span className="font-mono">sync/{site.siteFolder}/</span>
                  </p>
                )}
              </div>
            ))}

            <ul className="list-disc pl-5 space-y-1 text-xs text-muted-foreground pt-2">
              <li>
                <code>server/gcs-sync-inventory.ts</code> — inventory rows
              </li>
              <li>
                <code>shared/gcsKeys.ts</code> — canonical local filenames and GCS keys
              </li>
              <li>
                <code>server/gcs-connection-test.ts</code> — probe runner
              </li>
            </ul>
          </CardContent>
        )}
        {showDiagnosticsAdvanced && !diagnostics && (
          <CardContent>
            <p className="text-sm text-muted-foreground">
              {isLoading ? "Loading diagnostics…" : "No architecture diagnostics available."}
            </p>
          </CardContent>
        )}
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Related tools</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Link href="/private/media-gallery">
            <Button variant="outline" size="sm" data-testid="link-media-gallery">
              Media Gallery
            </Button>
          </Link>
          <Link href="/private/repository-sync">
            <Button variant="outline" size="sm" data-testid="link-repository-sync">
              Repository Sync
            </Button>
          </Link>
        </CardContent>
      </Card>

      <Dialog open={connectionTestOpen} onOpenChange={setConnectionTestOpen}>
        <DialogContent className="max-w-md" data-testid="dialog-gcs-connection-test">
          <DialogHeader>
            <DialogTitle>GCS connection test</DialogTitle>
            <DialogDescription className="text-xs leading-relaxed pt-1">
              <span className="font-medium text-foreground">Refresh</span> reloads cached status and
              inventory.{" "}
              <span className="font-medium text-foreground">Test connection</span> actively probes GCS
              credentials, bucket API, architecture, and platform objects.
            </DialogDescription>
          </DialogHeader>

          {connectionTestError ? (
            <p className="text-sm text-destructive">{connectionTestError}</p>
          ) : connectionTestResult ? (
            <div className="space-y-1">
              <p className="text-xs text-muted-foreground">
                Tested {formatDate(connectionTestResult.testedAt)} — overall{" "}
                <span
                  className={cn(
                    "font-medium",
                    connectionTestResult.overall === "ok" && "text-status-online",
                    connectionTestResult.overall === "warn" && "text-amber-600 dark:text-amber-400",
                    connectionTestResult.overall === "error" && "text-destructive",
                  )}
                >
                  {connectionTestResult.overall}
                </span>
              </p>
              <div className="rounded-md border border-border px-3">
                {connectionTestResult.checks.map((check) => (
                  <ConnectionCheckRow key={check.id} check={check} />
                ))}
              </div>
            </div>
          ) : null}

          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-0 text-xs"
            onClick={() => setShowConnectionTestAdvanced((v) => !v)}
            data-testid="button-connection-test-read-more"
          >
            {showConnectionTestAdvanced ? "Hide advanced" : "Read more (advanced)"}
          </Button>
          {showConnectionTestAdvanced && (
            <ul className="list-disc pl-5 space-y-1 text-xs text-muted-foreground">
              <li>
                <code>server/gcs-connection-test.ts</code> — probe runner
              </li>
              <li>
                <code>server/gcs.ts</code> — <code>checkArchitecture()</code>
              </li>
              <li>
                <code>client/src/pages/CloudSyncPage.tsx</code> — status badge + test UI
              </li>
            </ul>
          )}

          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setConnectionTestOpen(false)}>
              Close
            </Button>
            <Button
              onClick={() => {
                handleRefresh();
                setConnectionTestOpen(false);
              }}
              data-testid="button-connection-test-refresh"
            >
              Refresh status
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
