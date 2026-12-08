import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  IconServer,
  IconLoader2,
  IconCheck,
  IconAlertCircle,
  IconRefresh,
  IconReload,
  IconPower,
  IconDownload,
  IconChevronDown,
} from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { apiRequest } from "@/lib/queryClient";
import { useHardRestart } from "@/hooks/useHardRestart";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

interface ServerStatus {
  status: string;
  bootId: string;
  bootTime: number;
  uptime: number;
  env: string;
  nodeVersion: string;
  pid: number;
  lastSoftReloadAt: string | null;
  lastSoftReloadId: string | null;
  restartAvailable: boolean;
  memory: { rssMb: number; heapUsedMb: number; heapTotalMb: number };
}

interface SoftReloadStep {
  step: string;
  ok: boolean;
  error?: string;
}

interface SoftReloadResult {
  success: boolean;
  steps: SoftReloadStep[];
  reloadedAt?: string;
  reloadId?: string;
  error?: string;
}

interface CaxtonUpdateState {
  running: boolean;
  ok: boolean | null;
  phase: string;
  message: string;
  targetVersion: string | null;
  previousVersion: string | null;
  updatedAt: string | null;
  lastCheckedAt: string | null;
  lastCheckError: string | null;
  latestVersion: string | null;
  latestTarballUrl: string | null;
  latestHtmlUrl: string | null;
}

interface CaxtonUpdateInfo {
  marketplace: boolean;
  layoutSupported: boolean;
  runningVersion: string | null;
  previousVersion?: string | null;
  latestVersion: string | null;
  latestHtmlUrl?: string | null;
  updateAvailable: boolean;
  checkError: string | null;
  lastCheckedAt: string | null;
  state: CaxtonUpdateState;
  rebuildSnapshotMessage: string | null;
}

function formatUptime(seconds: number): string {
  const s = Math.floor(seconds);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const parts: string[] = [];
  if (d) parts.push(`${d}d`);
  if (h) parts.push(`${h}h`);
  if (m) parts.push(`${m}m`);
  parts.push(`${s % 60}s`);
  return parts.join(" ");
}

function StatusRow({ label, value, mono = false }: { label: string; value: React.ReactNode; mono?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2 border-b last:border-b-0">
      <span className="text-xs text-muted-foreground shrink-0">{label}</span>
      <span className={`text-xs text-foreground text-right break-all ${mono ? "font-mono" : ""}`}>{value}</span>
    </div>
  );
}

function UpdateCaxtonCard({
  info,
  onRefresh,
  isRefreshing,
}: {
  info: CaxtonUpdateInfo;
  onRefresh: () => void;
  isRefreshing: boolean;
}) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);

  const state = info.state;
  const inProgress = Boolean(state.running) || ["flipping", "restarting", "health", "pruning"].includes(state.phase);
  const checkFailed = Boolean(info.checkError);
  const flatLayout = !info.layoutSupported;

  async function startUpdate() {
    setStarting(true);
    setStartError(null);
    try {
      await apiRequest("POST", "/api/admin/server/caxton-update", {
        version: info.latestVersion,
      });
      onRefresh();
    } catch (err: any) {
      setStartError(err?.message || String(err));
    } finally {
      setStarting(false);
      setConfirmOpen(false);
    }
  }

  return (
    <Card data-testid="card-caxton-update">
      <CardHeader className="flex flex-row items-center justify-between gap-2 pb-4">
        <div className="flex items-center gap-2">
          <IconDownload className="h-5 w-5 text-muted-foreground" />
          <CardTitle className="text-base">Update Caxton</CardTitle>
        </div>
        <Button
          variant="ghost"
          size="icon"
          onClick={() => onRefresh()}
          disabled={isRefreshing || inProgress}
          title="Check for updates"
          data-testid="button-refresh-caxton-update"
        >
          <IconRefresh className={`h-4 w-4 text-muted-foreground ${isRefreshing ? "animate-spin" : ""}`} />
        </Button>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-xs text-muted-foreground">
          Installs a new Caxton on this server. Your pages stay in Git; visitors keep seeing the current site until the
          update finishes.
        </p>

        <div className="rounded-md border px-3 py-1">
          <StatusRow label="Running" value={info.runningVersion || "—"} mono />
          <StatusRow label="Latest" value={info.latestVersion || "—"} mono />
        </div>

        {flatLayout ? (
          <p className="text-xs text-muted-foreground" data-testid="text-caxton-update-flat">
            {info.rebuildSnapshotMessage ||
              "Rebuild from a new snapshot to enable updates. This install uses the old flat layout."}
          </p>
        ) : (
          <>
            {checkFailed && (
              <div
                className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
                data-testid="text-caxton-update-check-error"
              >
                <IconAlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <div>
                  <p>Couldn’t check for updates.</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    {info.lastCheckedAt
                      ? `Last successful check: ${new Date(info.lastCheckedAt).toLocaleString()}.`
                      : "No successful check yet."}
                  </p>
                  {info.checkError && <p className="text-xs font-mono mt-1 break-all">{info.checkError}</p>}
                </div>
              </div>
            )}
            {info.updateAvailable ? (
              <Button
                size="sm"
                onClick={() => setConfirmOpen(true)}
                disabled={inProgress || starting || checkFailed}
                data-testid="button-caxton-update"
              >
                {starting || inProgress ? (
                  <IconLoader2 className="h-4 w-4 mr-1.5 animate-spin" />
                ) : (
                  <IconDownload className="h-4 w-4 mr-1.5" />
                )}
                Update to {info.latestVersion}
              </Button>
            ) : checkFailed ? (
              <Button size="sm" disabled data-testid="button-caxton-update">
                <IconDownload className="h-4 w-4 mr-1.5" />
                Update Caxton
              </Button>
            ) : (
              <div className="flex items-center gap-2 text-sm text-foreground" data-testid="text-caxton-update-current">
                <IconCheck className="h-4 w-4 text-green-500" />
                You’re on the latest Caxton.
              </div>
            )}
          </>
        )}

        {(inProgress || state.phase === "done" || state.phase === "failed" || state.message) &&
          state.phase !== "idle" && (
            <div
              className={`flex items-start gap-2 rounded-md border px-3 py-2 text-sm ${
                state.phase === "done"
                  ? "border-green-500/30 bg-green-500/5 text-foreground"
                  : state.phase === "failed"
                    ? "border-destructive/30 bg-destructive/5 text-destructive"
                    : "border-border bg-muted/40 text-foreground"
              }`}
              data-testid="status-caxton-update"
            >
              {inProgress && <IconLoader2 className="h-4 w-4 animate-spin shrink-0 mt-0.5" />}
              {state.phase === "done" && <IconCheck className="h-4 w-4 text-green-500 shrink-0 mt-0.5" />}
              {state.phase === "failed" && <IconAlertCircle className="h-4 w-4 shrink-0 mt-0.5" />}
              <p>{state.message || `Phase: ${state.phase}`}</p>
            </div>
          )}

        {startError && (
          <p className="text-xs text-destructive" data-testid="text-caxton-update-start-error">
            {startError}
          </p>
        )}

        <Collapsible open={advancedOpen} onOpenChange={setAdvancedOpen}>
          <CollapsibleTrigger asChild>
            <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" data-testid="button-caxton-update-advanced">
              Read more (advanced)
              <IconChevronDown className={`h-3.5 w-3.5 ml-1 transition-transform ${advancedOpen ? "rotate-180" : ""}`} />
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent className="pt-2 space-y-1 text-xs text-muted-foreground font-mono">
            <p>Release: {state.latestHtmlUrl || info.latestHtmlUrl || "—"}</p>
            <p>Tarball: {state.latestTarballUrl || "—"}</p>
            <p>Layout: {info.layoutSupported ? "releases/ + current symlink" : "flat (unsupported)"}</p>
            <p>Prune: keep current + previous only</p>
            <p>Flush: blocks on Git sync conflicts (no emergency skip)</p>
            <p>Backup open work to cloud: unchanged by this update</p>
          </CollapsibleContent>
        </Collapsible>
      </CardContent>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Update Caxton{info.runningVersion && info.latestVersion ? ` ${info.runningVersion} → ${info.latestVersion}` : ""}?
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-sm text-muted-foreground">
                <p>
                  This installs a new Caxton engine on this Droplet, then restarts the service. Visitors keep the current
                  site until that brief restart.
                </p>
                <p>Does not change: your pages in Git, media, or Backup open work to cloud.</p>
                <p>Staff and agent edits pause until the update finishes. Sync conflicts block the update.</p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="button-cancel-caxton-update">Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => void startUpdate()} data-testid="button-confirm-caxton-update">
              Update Caxton
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}

export function ServerTab() {
  const {
    data: status,
    isLoading,
    isError,
    refetch,
    isRefetching,
  } = useQuery<ServerStatus>({
    queryKey: ["/api/admin/server/status"],
    refetchInterval: 15000,
  });

  const {
    data: caxtonUpdate,
    refetch: refetchCaxtonUpdate,
    isRefetching: isCaxtonRefetching,
    isFetching: isCaxtonFetching,
  } = useQuery<CaxtonUpdateInfo>({
    queryKey: ["/api/admin/server/caxton-update"],
    refetchInterval: (q) => (q.state.data?.state?.running ? 2000 : 60_000),
    retry: false,
  });

  const [reloadRunning, setReloadRunning] = useState(false);
  const [reloadResult, setReloadResult] = useState<SoftReloadResult | null>(null);

  const { phase, message, start, reset } = useHardRestart();
  const [confirmOpen, setConfirmOpen] = useState(false);

  async function runSoftReload() {
    setReloadRunning(true);
    setReloadResult(null);
    try {
      const res = await apiRequest("POST", "/api/admin/server/soft-reload");
      const result = (await res.json()) as SoftReloadResult;
      setReloadResult(result);
      refetch();
    } catch (err: any) {
      setReloadResult({
        success: false,
        steps: [],
        error: err?.message || String(err),
      });
    } finally {
      setReloadRunning(false);
    }
  }

  const restartInProgress = phase === "restarting";
  const isMarketplace = caxtonUpdate?.marketplace === true;

  return (
    <div className="space-y-4">
      {/* Status card */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2 pb-4">
          <div className="flex items-center gap-2">
            <IconServer className="h-5 w-5 text-muted-foreground" />
            <CardTitle className="text-base">Server Status</CardTitle>
          </div>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => refetch()}
            disabled={isRefetching}
            title="Refresh status"
            data-testid="button-refresh-server-status"
          >
            <IconRefresh className={`h-4 w-4 text-muted-foreground ${isRefetching ? "animate-spin" : ""}`} />
          </Button>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="flex items-center justify-center py-8">
              <IconLoader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          ) : isError || !status ? (
            <div className="flex items-center gap-2 text-sm text-destructive py-4" data-testid="text-server-status-error">
              <IconAlertCircle className="h-4 w-4" />
              Server is not responding.
            </div>
          ) : (
            <div className="rounded-md border px-3 py-1" data-testid="card-server-status">
              <div className="flex items-center justify-between gap-4 py-2 border-b">
                <span className="text-xs text-muted-foreground">Status</span>
                <Badge variant="secondary" className="gap-1 text-green-600">
                  <IconCheck className="h-3 w-3" /> Up
                </Badge>
              </div>
              <StatusRow label="Uptime" value={formatUptime(status.uptime)} />
              <StatusRow label="Environment" value={status.env} mono />
              <StatusRow label="Node" value={status.nodeVersion} mono />
              <StatusRow label="Boot ID" value={status.bootId} mono />
              <StatusRow label="Memory (RSS)" value={`${status.memory.rssMb} MB`} />
              <StatusRow
                label="Last soft reload"
                value={status.lastSoftReloadAt ? new Date(status.lastSoftReloadAt).toLocaleString() : "—"}
              />
              <p className="text-xs text-muted-foreground pt-3 border-t">
                {isMarketplace
                  ? "Engine updates: Settings → Server → Update Caxton (confirm). Pages stay in Git; this is not a content publish."
                  : (
                    <>
                      Deploy status: GitHub → Actions → <strong>Deploy to VPS</strong> (job log for the
                      commit). A new Boot ID and low uptime here confirm a successful restart after deploy.
                    </>
                  )}
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      {isMarketplace && caxtonUpdate && (
        <UpdateCaxtonCard
          info={caxtonUpdate}
          onRefresh={() => void refetchCaxtonUpdate()}
          isRefreshing={isCaxtonRefetching || isCaxtonFetching}
        />
      )}

      {/* Soft reload */}
      <Card>
        <CardHeader className="flex flex-row items-center gap-2 pb-4">
          <IconReload className="h-5 w-5 text-muted-foreground" />
          <CardTitle className="text-base">Soft Reload</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-xs text-muted-foreground">
            Re-hydrates all derived in-memory state (site config, content indexes, ecommerce data, image registry,
            validation caches) without killing the process. Zero downtime — the site keeps serving traffic. Use this to
            fix stale or wrong data.
          </p>
          <Button
            size="sm"
            onClick={runSoftReload}
            disabled={reloadRunning}
            data-testid="button-soft-reload"
          >
            {reloadRunning ? (
              <IconLoader2 className="h-4 w-4 mr-1.5 animate-spin" />
            ) : (
              <IconReload className="h-4 w-4 mr-1.5" />
            )}
            Soft reload
          </Button>

          {reloadResult && (
            <div className="space-y-2" data-testid="result-soft-reload">
              <div className="flex items-center gap-2 text-sm">
                {reloadResult.success ? (
                  <>
                    <IconCheck className="h-4 w-4 text-green-500" />
                    <span className="text-foreground">Reload completed successfully.</span>
                  </>
                ) : (
                  <>
                    <IconAlertCircle className="h-4 w-4 text-destructive" />
                    <span className="text-destructive">Reload completed with errors.</span>
                  </>
                )}
              </div>
              {reloadResult.error && (
                <pre className="text-xs font-mono rounded-md border border-destructive/30 bg-destructive/5 text-destructive px-3 py-2 whitespace-pre-wrap">
                  {reloadResult.error}
                </pre>
              )}
              {reloadResult.steps.length > 0 && (
                <div className="rounded-md border divide-y">
                  {reloadResult.steps.map((s) => (
                    <div key={s.step} className="flex items-start gap-2 px-3 py-2" data-testid={`reload-step-${s.step}`}>
                      {s.ok ? (
                        <IconCheck className="h-4 w-4 text-green-500 shrink-0 mt-0.5" />
                      ) : (
                        <IconAlertCircle className="h-4 w-4 text-destructive shrink-0 mt-0.5" />
                      )}
                      <div className="flex-1 min-w-0">
                        <p className="text-xs text-foreground">{s.step}</p>
                        {s.error && <p className="text-xs text-destructive font-mono break-all">{s.error}</p>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Hard restart */}
      <Card className="border-destructive/30">
        <CardHeader className="flex flex-row items-center gap-2 pb-4">
          <IconPower className="h-5 w-5 text-destructive" />
          <CardTitle className="text-base">Hard Restart</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-xs text-muted-foreground">
            Gracefully exits the process so the platform relaunches it. Fixes problems that live in the process itself
            (memory leaks, wedged connections, stale code). Carries <span className="text-foreground">brief downtime</span>{" "}
            and a small boot-failure risk — use only when a soft reload isn&apos;t enough.
          </p>

          <Button
            size="sm"
            variant="destructive"
            onClick={() => setConfirmOpen(true)}
            disabled={restartInProgress || (status && !status.restartAvailable) || false}
            data-testid="button-hard-restart"
          >
            {restartInProgress ? (
              <IconLoader2 className="h-4 w-4 mr-1.5 animate-spin" />
            ) : (
              <IconPower className="h-4 w-4 mr-1.5" />
            )}
            Hard restart
          </Button>

          {status && !status.restartAvailable && (
            <p className="text-xs text-muted-foreground">Restart is currently unavailable on this server.</p>
          )}

          {phase !== "idle" && (
            <div
              className={`flex items-start gap-2 rounded-md border px-3 py-2 text-sm ${
                phase === "online"
                  ? "border-green-500/30 bg-green-500/5 text-foreground"
                  : phase === "failed"
                    ? "border-destructive/30 bg-destructive/5 text-destructive"
                    : "border-border bg-muted/40 text-foreground"
              }`}
              data-testid="status-hard-restart"
            >
              {phase === "restarting" && <IconLoader2 className="h-4 w-4 animate-spin shrink-0 mt-0.5" />}
              {phase === "online" && <IconCheck className="h-4 w-4 text-green-500 shrink-0 mt-0.5" />}
              {phase === "failed" && <IconAlertCircle className="h-4 w-4 shrink-0 mt-0.5" />}
              <div className="flex-1">
                <p>{message}</p>
                {phase === "online" && (
                  <Button variant="ghost" size="sm" className="mt-1 h-7 px-2" onClick={reset} data-testid="button-restart-dismiss">
                    Dismiss
                  </Button>
                )}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Hard restart the server?</AlertDialogTitle>
            <AlertDialogDescription>
              This gracefully exits and relaunches the process. The site will be briefly unavailable while it comes back
              online. If it does not recover, you will need to roll back or redeploy from the platform. Continue?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="button-cancel-hard-restart">Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => start()}
              data-testid="button-confirm-hard-restart"
            >
              Restart server
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
