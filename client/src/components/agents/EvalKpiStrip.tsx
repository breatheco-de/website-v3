import { formatDistanceToNow } from "date-fns";
import { cn } from "@/lib/utils";
import { Card, CardContent } from "@/components/ui/card";
import { AnimatedEllipsis } from "@/components/DebugBubble/components/PipelineCounts";

export type EvalKpiStats = {
  ledger_total: number;
  filter_total: number;
  real_pass: number;
  real_fail: number;
  real_unsafe_fail: number;
  pass_rate: number | null;
  fixtures: number;
  unexpected: number;
  last_created_at: string | null;
  runs_last_hour: number;
  skills: string[];
  agents: string[];
};

export type EvalKpiFocus = "pass_rate" | "unsafe" | "unexpected" | "last_run" | null;

function KpiNumberDisplay({
  value,
  loading,
  testId,
  suffix,
}: {
  value: string | number | null;
  loading?: boolean;
  testId?: string;
  suffix?: string;
}) {
  if (loading) {
    return (
      <span className="inline-block min-w-[1.5em]" data-testid={testId}>
        <AnimatedEllipsis className="inline-block w-[1.5em] text-left" />
      </span>
    );
  }
  if (value == null) {
    return (
      <span data-testid={testId} aria-hidden>
        —
      </span>
    );
  }
  return (
    <span data-testid={testId}>
      {value}
      {suffix ?? ""}
    </span>
  );
}

function formatPassRate(rate: number | null): string | null {
  if (rate == null) return null;
  return `${Math.round(rate * 100)}`;
}

function formatLastRun(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return formatDistanceToNow(d, { addSuffix: true });
}

export function EvalKpiStrip({
  stats,
  loading,
  focus,
  onFocusClick,
}: {
  stats?: EvalKpiStats | null;
  loading?: boolean;
  focus: EvalKpiFocus;
  onFocusClick: (focus: EvalKpiFocus) => void;
}) {
  const loadingNums = loading || stats == null;
  const realTotal =
    stats == null
      ? null
      : stats.real_pass + stats.real_fail + stats.real_unsafe_fail;

  const toggle = (next: EvalKpiFocus) => {
    onFocusClick(focus === next ? null : next);
  };

  return (
    <div className="space-y-2" data-testid="eval-kpi-strip">
      <p className="text-sm text-muted-foreground">
        Live grades from the last harness ingest. Fixtures with an expected outcome do not count
        toward pass rate.
      </p>
      <div className="grid w-full gap-3 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
        <Card
          className={cn("min-w-0", focus === "pass_rate" && "ring-2 ring-ring")}
          data-testid="card-eval-kpi-pass-rate"
        >
          <CardContent className="p-4 space-y-2">
            <button
              type="button"
              className="text-left w-full min-w-0 outline-none rounded-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 hover:opacity-90"
              onClick={() => toggle("pass_rate")}
              data-testid="button-eval-kpi-pass-rate"
            >
              <p className="text-2xl font-bold text-foreground tabular-nums">
                <KpiNumberDisplay
                  value={formatPassRate(stats?.pass_rate ?? null)}
                  loading={loadingNums}
                  testId="text-eval-kpi-pass-rate"
                  suffix={stats?.pass_rate != null ? "%" : undefined}
                />
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">Pass rate</p>
            </button>
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
              <span className="text-status-online tabular-nums">
                Pass {loadingNums ? "…" : (stats?.real_pass ?? 0)}
              </span>
              <span className="text-status-away tabular-nums">
                Fail {loadingNums ? "…" : (stats?.real_fail ?? 0)}
              </span>
              <span className="text-destructive tabular-nums">
                Unsafe {loadingNums ? "…" : (stats?.real_unsafe_fail ?? 0)}
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground">
              {loadingNums
                ? "…"
                : realTotal === 0
                  ? "No real grades yet"
                  : `${realTotal} real grade${realTotal === 1 ? "" : "s"}`}
              {!loadingNums && (stats?.fixtures ?? 0) > 0
                ? ` · ${stats!.fixtures} fixture${stats!.fixtures === 1 ? "" : "s"}`
                : null}
            </p>
          </CardContent>
        </Card>

        <Card
          className={cn("min-w-0", focus === "unsafe" && "ring-2 ring-ring")}
          data-testid="card-eval-kpi-unsafe"
        >
          <CardContent className="p-4 space-y-2">
            <button
              type="button"
              className="text-left w-full min-w-0 outline-none rounded-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 hover:opacity-90"
              onClick={() => toggle("unsafe")}
              data-testid="button-eval-kpi-unsafe"
            >
              <p className="text-2xl font-bold text-foreground tabular-nums">
                <KpiNumberDisplay
                  value={stats?.real_unsafe_fail ?? null}
                  loading={loadingNums}
                  testId="text-eval-kpi-unsafe"
                />
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">Unsafe</p>
            </button>
            <p className="text-[11px] text-muted-foreground">
              Real grades only · click to filter
            </p>
          </CardContent>
        </Card>

        <Card
          className={cn("min-w-0", focus === "unexpected" && "ring-2 ring-ring")}
          data-testid="card-eval-kpi-unexpected"
        >
          <CardContent className="p-4 space-y-2">
            <button
              type="button"
              className="text-left w-full min-w-0 outline-none rounded-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 hover:opacity-90"
              onClick={() => toggle("unexpected")}
              data-testid="button-eval-kpi-unexpected"
            >
              <p className="text-2xl font-bold text-foreground tabular-nums">
                <KpiNumberDisplay
                  value={stats?.unexpected ?? null}
                  loading={loadingNums}
                  testId="text-eval-kpi-unexpected"
                />
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">Unexpected</p>
            </button>
            <p className="text-[11px] text-muted-foreground">
              Fixture outcome ≠ expected · click to filter
            </p>
          </CardContent>
        </Card>

        <Card
          className={cn("min-w-0", focus === "last_run" && "ring-2 ring-ring")}
          data-testid="card-eval-kpi-last-run"
        >
          <CardContent className="p-4 space-y-2">
            <button
              type="button"
              className="text-left w-full min-w-0 outline-none rounded-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 hover:opacity-90"
              onClick={() => toggle("last_run")}
              data-testid="button-eval-kpi-last-run"
            >
              <p className="text-2xl font-bold text-foreground tabular-nums truncate">
                <KpiNumberDisplay
                  value={formatLastRun(stats?.last_created_at ?? null)}
                  loading={loadingNums}
                  testId="text-eval-kpi-last-run"
                />
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">Last run</p>
            </button>
            <p className="text-[11px] text-muted-foreground tabular-nums">
              {loadingNums
                ? "…"
                : `${stats?.runs_last_hour ?? 0} in the last hour`}
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
