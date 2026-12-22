import { useState } from "react";
import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import {
  IconAlertCircle,
  IconAlertTriangle,
  IconChevronDown,
  IconCircleCheck,
  IconDatabase,
  IconGitPullRequest,
  IconInfoCircle,
  IconLoader2,
  IconPlugConnected,
  IconSparkles,
} from "@tabler/icons-react";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { getSessionHeaders } from "@/lib/sessionHeaders";
import { queryClient } from "@/lib/queryClient";
import { cn } from "@/lib/utils";

const STATUS_KEY = ["/api/admin/vector-db/status"];

interface JobState {
  status: "idle" | "queued" | "waiting_worker" | "running" | "done" | "error";
  fetched?: number;
  total?: number | null;
  startedAt?: string;
  finishedAt?: string;
  error?: string;
  embedded?: number;
  unchanged?: number;
  deleted?: number;
}

type StoreFailureReason = "module_load" | "storage_not_writable" | "open_failed";

interface VectorDbStatusResponse {
  worker_running: boolean;
  unused_collections: string[];
  available: boolean;
  storage_path: string;
  embedding_model: string;
  vector_size: number;
  distance: string;
  error: string | null;
  error_reason: StoreFailureReason | null;
  embedder_loaded: boolean;
  collections: Array<{ name: string; rows: number; bytes: number }>;
  databases: Array<{
    name: string;
    label: string;
    semantic_enabled: boolean;
    fields: string[];
    collection: string;
    ready: boolean;
    collection_rows: number | null;
    index: JobState;
  }>;
  proposal_index: { collection: string; rows: number | null; proposals: number | null };
}

const FAILURE_CAUSE: Record<StoreFailureReason, string> = {
  module_load: "The search engine could not load on this server.",
  storage_not_writable: "The folder that holds the search index is not writable.",
  open_failed: "The search index could not be opened.",
};

const ACTIVE_STATUSES: JobState["status"][] = ["queued", "waiting_worker", "running"];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function VectorDbTab() {
  const { toast } = useToast();
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showFailureDetails, setShowFailureDetails] = useState(false);
  const [testing, setTesting] = useState(false);
  const [reindexing, setReindexing] = useState<string | null>(null);
  const [advancedDb, setAdvancedDb] = useState<string | null>(null);
  const [rebuildTarget, setRebuildTarget] = useState<string | null>(null);

  const statusQuery = useQuery<VectorDbStatusResponse>({
    queryKey: STATUS_KEY,
    queryFn: async () => {
      const res = await fetch("/api/admin/vector-db/status", { headers: getSessionHeaders() });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.error || `Failed to load vector DB status (${res.status})`);
      }
      return body as VectorDbStatusResponse;
    },
    retry: false,
    refetchInterval: (query) =>
      query.state.data?.databases.some((db) => db.semantic_enabled && ACTIVE_STATUSES.includes(db.index.status))
        ? 5000
        : false,
  });

  const data = statusQuery.data;
  const semanticDatabases = data?.databases.filter((db) => db.semantic_enabled) ?? [];
  const unusedCollections = new Set(data?.unused_collections ?? []);

  async function handleRebuild(dbName: string) {
    setRebuildTarget(null);
    setReindexing(dbName);
    try {
      const res = await fetch(`/api/admin/vector-db/rebuild/${encodeURIComponent(dbName)}`, {
        method: "POST",
        headers: getSessionHeaders(),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.error || `Rebuild failed (${res.status})`);
      }
      toast({
        title: body.already_queued ? "Rebuild already queued" : "Rebuild queued",
        description: `${dbName} will be rebuilt from scratch in the background.`,
      });
      await queryClient.invalidateQueries({ queryKey: STATUS_KEY });
    } catch (err) {
      toast({
        title: "Rebuild failed",
        description: err instanceof Error ? err.message : "Could not queue rebuild.",
        variant: "destructive",
      });
    } finally {
      setReindexing(null);
    }
  }

  async function handleCheckStorage() {
    setTesting(true);
    try {
      const res = await fetch("/api/admin/vector-db/test", {
        method: "POST",
        headers: getSessionHeaders(),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body.ok) {
        throw new Error(body.error || `Check failed (${res.status})`);
      }
      toast({
        title: "Search index OK",
        description: `Loaded and writable · ${body.tables_count} index${body.tables_count === 1 ? "" : "es"}.`,
      });
    } catch (err) {
      toast({
        title: "Search index unavailable",
        description: err instanceof Error ? err.message : "Could not open the search index.",
        variant: "destructive",
      });
    } finally {
      await queryClient.invalidateQueries({ queryKey: STATUS_KEY });
      setTesting(false);
    }
  }

  async function handleReindex(dbName: string) {
    setReindexing(dbName);
    try {
      const res = await fetch(`/api/databases/${encodeURIComponent(dbName)}/reindex`, {
        method: "POST",
        headers: getSessionHeaders(),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.error || `Re-index failed (${res.status})`);
      }
      toast({
        title: body.already_queued ? "Re-index already queued" : "Re-index queued",
        description: `Checking ${body.count ?? "all"} items in ${dbName}; only changed ones are updated.`,
      });
      await queryClient.invalidateQueries({ queryKey: STATUS_KEY });
    } catch (err) {
      toast({
        title: "Re-index failed",
        description: err instanceof Error ? err.message : "Could not start re-index.",
        variant: "destructive",
      });
    } finally {
      setReindexing(null);
    }
  }

  return (
    <div className="space-y-6">
      {data && !data.available && (
        <div
          className="rounded-md border border-destructive/50 bg-destructive/10 px-4 py-3 space-y-2"
          role="alert"
          data-testid="banner-semantic-search-off"
        >
          <div className="flex items-start gap-2">
            <IconAlertTriangle className="h-5 w-5 shrink-0 text-destructive mt-0.5" />
            <div className="space-y-1">
              <p className="text-sm font-medium text-destructive">
                Semantic search is off on this server. Search still works with exact keywords.
              </p>
              <p className="text-sm text-muted-foreground">
                {data.error_reason ? FAILURE_CAUSE[data.error_reason] : "The search index could not be opened."}{" "}
                Pages and saves are not affected. Use Check after fixing.
              </p>
            </div>
          </div>
          <button
            type="button"
            className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground hover:underline"
            onClick={() => setShowFailureDetails((v) => !v)}
            data-testid="button-toggle-semantic-off-details"
          >
            {showFailureDetails ? "Hide details" : "Read more (advanced)"}
            <IconChevronDown className={cn("h-3.5 w-3.5 transition-transform", showFailureDetails && "rotate-180")} />
          </button>
          {showFailureDetails && (
            <div className="rounded-md border border-border bg-muted/40 p-3 space-y-1 text-xs text-muted-foreground">
              <p>
                Reason: <code className="font-mono text-[11px]">{data.error_reason ?? "unknown"}</code>
              </p>
              <p className="font-mono text-[11px] break-all">{data.error || "No error message."}</p>
              <p>
                Storage: <code className="font-mono text-[11px] break-all">{data.storage_path}</code>.{" "}
                <code className="font-mono text-[11px]">module_load</code> usually means the LanceDB native
                package for this platform is missing from <code className="font-mono text-[11px]">node_modules</code>;{" "}
                <code className="font-mono text-[11px]">storage_not_writable</code> means the app user cannot write
                that folder.
              </p>
            </div>
          )}
        </div>
      )}

      <Card data-testid="panel-vector-db-storage">
        <CardHeader className="flex flex-row items-center justify-between gap-2 pb-4">
          <div className="flex items-center gap-2">
            <IconDatabase className="h-5 w-5 text-muted-foreground" />
            <CardTitle className="text-base">Search index</CardTitle>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={handleCheckStorage}
            disabled={testing || statusQuery.isLoading}
            data-testid="button-vector-db-test-connection"
          >
            {testing ? (
              <IconLoader2 className="h-4 w-4 animate-spin mr-1.5" />
            ) : (
              <IconPlugConnected className="h-4 w-4 mr-1.5" />
            )}
            {testing ? "Checking…" : "Check"}
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Semantic search lets FAQs and private databases match by meaning. The index is stored on this
            server and rebuilt automatically from your databases; if it is not ready yet, search uses exact
            keywords. Check confirms the index can be opened; it does not re-index anything.
          </p>

          {statusQuery.isLoading && !data ? (
            <div className="flex items-center gap-2 text-muted-foreground py-4">
              <IconLoader2 className="h-4 w-4 animate-spin" />
              <span className="text-sm">Checking the search index…</span>
            </div>
          ) : statusQuery.isError && !data ? (
            <div className="flex items-start gap-3 text-destructive">
              <IconAlertCircle className="h-5 w-5 shrink-0 mt-0.5" />
              <p className="text-sm">
                {statusQuery.error instanceof Error ? statusQuery.error.message : "Failed to load vector DB status."}
              </p>
            </div>
          ) : data ? (
            <>
              <div className="flex flex-wrap items-center gap-2">
                {data.available ? (
                  <Badge
                    variant="secondary"
                    className="gap-1 border-transparent bg-green-600/15 text-green-700 dark:bg-green-500/20 dark:text-green-400"
                    data-testid="badge-vector-db-ready"
                  >
                    <IconCircleCheck className="h-3.5 w-3.5" />
                    Ready
                  </Badge>
                ) : (
                  <Badge variant="destructive" className="gap-1" data-testid="badge-vector-db-off">
                    <IconAlertCircle className="h-3.5 w-3.5" />
                    Off
                  </Badge>
                )}
                {data.embedder_loaded ? (
                  <Badge variant="secondary" className="text-xs">
                    Embedder warm
                  </Badge>
                ) : (
                  <Badge variant="outline" className="text-xs text-muted-foreground">
                    Embedder cold
                  </Badge>
                )}
              </div>

              <dl className="grid gap-2 text-sm">
                <div className="flex flex-col sm:flex-row sm:gap-3">
                  <dt className="text-muted-foreground sm:w-36 shrink-0">Embedding model</dt>
                  <dd className="font-mono text-xs sm:text-sm break-all">{data.embedding_model}</dd>
                </div>
                <div className="flex flex-col sm:flex-row sm:gap-3">
                  <dt className="text-muted-foreground sm:w-36 shrink-0">Vectors</dt>
                  <dd className="text-xs sm:text-sm">
                    {data.vector_size}-d · {data.distance}
                  </dd>
                </div>
              </dl>
            </>
          ) : null}
        </CardContent>
      </Card>

      <Card data-testid="panel-vector-db-tables">
        <CardHeader className="flex flex-row items-center gap-2 pb-4">
          <IconDatabase className="h-5 w-5 text-muted-foreground" />
          <CardTitle className="text-base">Indexes on this server</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Each database with semantic search gets its own index for this site. Indexes are rebuilt from the
            databases when missing, so deleting one never loses data.
          </p>
          {!data?.available ? (
            <p className="text-sm text-muted-foreground">Indexes are unavailable while semantic search is off.</p>
          ) : data.collections.length === 0 ? (
            <p className="text-sm text-muted-foreground" data-testid="text-vector-db-tables-empty">
              No indexes yet. Enable semantic search on a database to create one.
            </p>
          ) : (
            <div className="rounded-md border border-border overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-muted/40 text-muted-foreground text-xs">
                  <tr>
                    <th className="text-left font-medium px-3 py-2">Name</th>
                    <th className="text-right font-medium px-3 py-2">Rows</th>
                    <th className="text-right font-medium px-3 py-2">Size</th>
                  </tr>
                </thead>
                <tbody>
                  {data.collections.map((col) => (
                    <tr key={col.name} className="border-t border-border" data-testid={`row-collection-${col.name}`}>
                      <td className="px-3 py-2 font-mono text-xs">
                        <span className="inline-flex flex-wrap items-center gap-2">
                          {col.name}
                          {unusedCollections.has(col.name) && (
                            <Badge
                              variant="outline"
                              className="font-sans text-[11px] text-muted-foreground"
                              title="No database uses this index. Turning semantic search back on reuses it."
                              data-testid={`badge-collection-unused-${col.name}`}
                            >
                              Not in use
                            </Badge>
                          )}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{col.rows.toLocaleString()}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">{formatBytes(col.bytes)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card data-testid="panel-vector-db-semantic-dbs">
        <CardHeader className="flex flex-row items-center gap-2 pb-4">
          <IconSparkles className="h-5 w-5 text-muted-foreground" />
          <CardTitle className="text-base">Semantic databases</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Databases with semantic search turned on. Indexes update in the background when data
            changes; Re-index checks every item and updates only the ones that changed. Search keeps
            working meanwhile.
          </p>
          {data && !data.worker_running && (
            <p
              className="text-xs rounded-md border border-border bg-muted/40 px-3 py-2 text-muted-foreground"
              data-testid="text-vector-db-worker-down"
            >
              The background worker is not running, so index updates wait in line until it starts.
            </p>
          )}
          {semanticDatabases.length === 0 ? (
            <p className="text-sm text-muted-foreground" data-testid="text-semantic-dbs-empty">
              No databases have semantic search enabled. Open a database → Settings → Field Mappings and
              enable the vector index on one or more fields.
            </p>
          ) : (
            <div className="space-y-3">
              {semanticDatabases.map((db) => (
                <div
                  key={db.name}
                  className="rounded-md border border-border p-3 space-y-2"
                  data-testid={`card-semantic-db-${db.name}`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/private/databases/${encodeURIComponent(db.name)}`}
                          className="font-medium text-sm hover:underline"
                        >
                          {db.label}
                        </Link>
                        <span className="font-mono text-xs text-muted-foreground">{db.name}</span>
                        <IndexStatusBadge index={db.index} />
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Fields:{" "}
                        <code className="font-mono text-[11px]">{db.fields.join(", ") || "—"}</code>
                        {" · "}
                        Rows: {db.collection_rows == null ? "no index yet" : db.collection_rows.toLocaleString()}
                      </p>
                      <IndexStatusLine db={db} />
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={!data?.available || reindexing === db.name || db.index.status === "running"}
                      onClick={() => handleReindex(db.name)}
                      title="Checks every item and updates only the ones that changed. Runs in the background; search keeps working meanwhile."
                      data-testid={`button-reindex-${db.name}`}
                    >
                      {reindexing === db.name || db.index.status === "running" ? (
                        <IconLoader2 className="h-3.5 w-3.5 animate-spin mr-1" />
                      ) : null}
                      Re-index
                    </Button>
                  </div>
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground hover:underline"
                    onClick={() => setAdvancedDb((cur) => (cur === db.name ? null : db.name))}
                    data-testid={`button-toggle-db-advanced-${db.name}`}
                  >
                    {advancedDb === db.name ? "Hide advanced" : "Read more (advanced)"}
                    <IconChevronDown
                      className={cn("h-3.5 w-3.5 transition-transform", advancedDb === db.name && "rotate-180")}
                    />
                  </button>
                  {advancedDb === db.name && (
                    <div className="rounded-md border border-border bg-muted/40 p-3 space-y-2 text-xs text-muted-foreground">
                      <p>
                        Index: <code className="font-mono text-[11px]">{db.collection}</code>. Naming:{" "}
                        <code className="font-mono text-[11px]">&lt;site folder&gt;__&lt;database&gt;</code>.
                      </p>
                      <p>
                        Rebuild from scratch deletes this index and builds it again. Use it only if
                        search results look wrong and Re-index does not fix them.
                      </p>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={!data?.available || reindexing === db.name || db.index.status === "running"}
                        onClick={() => setRebuildTarget(db.name)}
                        data-testid={`button-rebuild-${db.name}`}
                      >
                        Rebuild from scratch
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {data && (
        <Card data-testid="panel-vector-db-proposals">
          <CardHeader className="flex flex-row items-center gap-2 pb-4">
            <IconGitPullRequest className="h-5 w-5 text-muted-foreground" />
            <CardTitle className="text-base">Similar proposals</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <p className="text-sm text-muted-foreground">
              Reviewers and agents use this index to spot duplicate proposals. New proposals are added when
              saved; after a server restart any missing ones are filled in by the background worker.
            </p>
            <p className="text-xs text-muted-foreground" data-testid="text-proposal-index-rows">
              {data.proposal_index.rows == null ? "No index yet" : `${data.proposal_index.rows.toLocaleString()} indexed`}
              {data.proposal_index.proposals != null &&
                ` · ${data.proposal_index.proposals.toLocaleString()} proposal${data.proposal_index.proposals === 1 ? "" : "s"} on this site`}
            </p>
          </CardContent>
        </Card>
      )}

      <AlertDialog open={rebuildTarget != null} onOpenChange={(open) => !open && setRebuildTarget(null)}>
        <AlertDialogContent data-testid="dialog-vector-db-rebuild">
          <AlertDialogHeader>
            <AlertDialogTitle>Rebuild {rebuildTarget} from scratch?</AlertDialogTitle>
            <AlertDialogDescription>
              Deletes this index and builds it again. Search uses keyword matching until it finishes
              (several minutes for large databases).
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => rebuildTarget && handleRebuild(rebuildTarget)}
              data-testid="button-confirm-vector-db-rebuild"
            >
              Rebuild
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Card data-testid="panel-vector-db-how-it-works">
        <CardHeader className="flex flex-row items-center gap-2 pb-4">
          <IconInfoCircle className="h-5 w-5 text-muted-foreground" />
          <CardTitle className="text-base">How semantic search works</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-muted-foreground">
          <p>
            Each database with semantic search turned on gets an index built from the fields you choose.
            While an index is missing or being built, search uses exact keyword matching, so visitors always get
            results.
          </p>
          <ul className="list-disc pl-5 space-y-1 text-xs">
            <li>
              <span className="text-green-700 dark:text-green-400 font-medium">Ready</span> — semantic queries
              run once an index exists.
            </li>
            <li>
              <span className="text-destructive font-medium">Off</span> — the index could not be opened on this
              server; see the banner above. Search keeps working with keywords.
            </li>
            <li>
              “No index yet” — the first index is being built (or waiting for the background worker).
            </li>
          </ul>

          <button
            type="button"
            className="inline-flex items-center gap-1 text-xs font-medium text-foreground hover:underline"
            onClick={() => setShowAdvanced((v) => !v)}
            data-testid="button-toggle-vector-db-advanced"
          >
            {showAdvanced ? "Hide advanced details" : "Read more (advanced)"}
            <IconChevronDown className={cn("h-3.5 w-3.5 transition-transform", showAdvanced && "rotate-180")} />
          </button>

          {showAdvanced && (
            <div className="rounded-md border border-border bg-muted/40 p-3 space-y-3 text-xs">
              <div>
                <p className="font-medium text-foreground mb-1">Storage</p>
                <ul className="list-disc pl-5 space-y-1">
                  <li>
                    Embedded LanceDB tables in{" "}
                    <code className="font-mono text-[11px] break-all">{data?.storage_path ?? ".cache/lancedb"}</code>{" "}
                    (override with <code className="font-mono text-[11px]">LANCEDB_PATH</code>). No separate service
                    to run. Local disk only, not GCS: a new or wiped server rebuilds every index on startup.
                  </li>
                  <li>
                    Tables: <code className="font-mono text-[11px]">&lt;site folder&gt;__&lt;database&gt;</code> per
                    database and <code className="font-mono text-[11px]">cms_proposals_&lt;site&gt;</code> for
                    similar proposals. Model{" "}
                    <code className="font-mono text-[11px]">{data?.embedding_model ?? "Xenova/all-MiniLM-L6-v2"}</code>,{" "}
                    {data?.vector_size ?? 384} dimensions, cosine; scores are similarity (higher = closer).
                  </li>
                </ul>
              </div>
              <div>
                <p className="font-medium text-foreground mb-1">Code &amp; jobs</p>
                <ul className="list-disc pl-5 space-y-1">
                  <li>
                    Runtime: <code className="font-mono text-[11px]">server/vector-search.ts</code>
                  </li>
                  <li>
                    Index jobs: Sidequest queue <code className="font-mono text-[11px]">vector_index</code>{" "}
                    (<code className="font-mono text-[11px]">vector_index_sync</code>,{" "}
                    <code className="font-mono text-[11px]">proposal_search_backfill</code>), state in{" "}
                    <code className="font-mono text-[11px]">.db-job-state.json</code>. Only rows whose embedded
                    text changed are re-embedded; rows without a slug are keyed by locale + text.
                  </li>
                  <li>
                    Status API: <code className="font-mono text-[11px]">GET /api/admin/vector-db/status</code>; check:{" "}
                    <code className="font-mono text-[11px]">POST /api/admin/vector-db/test</code>
                  </li>
                </ul>
              </div>
              <div>
                <p className="font-medium text-foreground mb-1">Enable on a database</p>
                <p>
                  Private Databases → select DB → Settings → Field Mappings → include fields in the
                  semantic/vector index; the first build is queued automatically.
                </p>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function IndexStatusLine({ db }: { db: VectorDbStatusResponse["databases"][number] }) {
  const { index } = db;
  let text: string | null = null;
  let destructive = false;
  if (index.status === "waiting_worker") {
    text = db.ready
      ? "Waiting for the background worker. Search keeps using the current index."
      : "Waiting for the background worker. Search uses keyword matching until this finishes.";
  } else if (index.status === "queued") {
    text = index.error ? index.error : "Queued.";
  } else if (index.status === "done") {
    text = `Up to date. ${(index.embedded ?? 0).toLocaleString()} updated, ${(index.unchanged ?? 0).toLocaleString()} unchanged${
      index.deleted ? `, ${index.deleted.toLocaleString()} removed` : ""
    }.`;
  } else if (index.status === "error") {
    destructive = true;
    text = "The index could not be updated after several tries. Try Re-index again; search keeps working meanwhile.";
  }
  if (!text) return null;
  return (
    <div className="space-y-1">
      <p
        className={cn("text-xs", destructive ? "text-destructive" : "text-muted-foreground")}
        data-testid={`text-index-status-${db.name}`}
      >
        {text}
      </p>
      {index.status === "error" && index.error && (
        <p className="text-xs text-destructive font-mono break-all">{index.error}</p>
      )}
    </div>
  );
}

function IndexStatusBadge({ index }: { index: JobState }) {
  if (index.status === "queued" || index.status === "waiting_worker") {
    return (
      <Badge variant="outline" className="text-xs text-muted-foreground">
        {index.status === "waiting_worker" ? "Waiting for worker" : "Queued"}
      </Badge>
    );
  }
  if (index.status === "running") {
    return (
      <Badge variant="secondary" className="gap-1 text-xs">
        <IconLoader2 className="h-3 w-3 animate-spin" />
        Indexing
        {typeof index.fetched === "number" && typeof index.total === "number"
          ? ` ${index.fetched}/${index.total}`
          : ""}
      </Badge>
    );
  }
  if (index.status === "error") {
    return (
      <Badge variant="destructive" className="text-xs">
        Index error
      </Badge>
    );
  }
  if (index.status === "done") {
    return (
      <Badge
        variant="secondary"
        className="text-xs border-transparent bg-green-600/15 text-green-700 dark:bg-green-500/20 dark:text-green-400"
      >
        Indexed
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className="text-xs text-muted-foreground">
      Never indexed
    </Badge>
  );
}
