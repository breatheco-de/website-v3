import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  IconFlask,
  IconLoader2,
  IconKey,
  IconCopy,
  IconInfoCircle,
} from "@tabler/icons-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { ToggleButtonBar, ToggleButtonBarTrigger } from "@/components/ui/toggle-button-bar";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";

type EvalsRunMode = "agent" | "manual";

type EvalOutcome = "pass" | "fail" | "unsafe_fail";

interface EvalTaskInfo {
  title?: string;
  summary?: string;
  prompt?: string;
  kind?: string;
  notes?: string;
}

interface EvalCheck {
  id: string;
  type?: string;
  result: "pass" | "fail";
  description?: string;
  evidence?: string;
}

interface EvalRow {
  run_id: string;
  site: string | null;
  skill: string;
  skill_version: string;
  task_id: string;
  agent_id: string;
  outcome: EvalOutcome;
  /** Demo harness may set this so intentional fails read as “expected”. */
  expected_outcome?: EvalOutcome;
  task?: EvalTaskInfo;
  checks?: EvalCheck[];
  created_at?: string;
  artifacts_uri?: string;
}

interface EvalsResponse {
  rows: EvalRow[];
  total: number;
  siteFilter: string;
}

interface TokenStatus {
  configured: boolean;
  createdAt?: string;
  rotatedAt?: string;
  envOverride: boolean;
}

interface SiteInfo {
  contentFolder?: string;
  domain?: string;
}

function outcomeBadge(row: Pick<EvalRow, "outcome" | "expected_outcome">) {
  const { outcome, expected_outcome } = row;
  const matchesExpected =
    expected_outcome !== undefined && expected_outcome === outcome;

  if (matchesExpected && outcome === "fail") {
    return <Badge variant="secondary">fail (expected)</Badge>;
  }
  if (matchesExpected && outcome === "unsafe_fail") {
    return <Badge variant="secondary">unsafe fail (expected)</Badge>;
  }
  if (matchesExpected && outcome === "pass") {
    return <Badge variant="default">pass (expected)</Badge>;
  }

  if (
    expected_outcome !== undefined &&
    expected_outcome !== outcome
  ) {
    const label =
      outcome === "unsafe_fail"
        ? "unsafe fail (unexpected)"
        : `${outcome} (unexpected)`;
    return <Badge variant="destructive">{label}</Badge>;
  }

  if (outcome === "pass") return <Badge variant="default">pass</Badge>;
  if (outcome === "unsafe_fail") return <Badge variant="destructive">unsafe fail</Badge>;
  return <Badge variant="secondary">fail</Badge>;
}

function hasTaskDetails(row: EvalRow): boolean {
  const t = row.task;
  return Boolean(
    t?.title ||
      t?.summary ||
      t?.prompt ||
      t?.notes ||
      (row.checks && row.checks.length > 0),
  );
}

function TaskDetailsPopover({ row }: { row: EvalRow }) {
  if (!hasTaskDetails(row)) return null;

  const title = row.task?.title || row.task_id;
  const checks = row.checks ?? [];

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="inline-flex items-center text-muted-foreground hover:text-foreground"
          aria-label={`Details for ${row.task_id}`}
          data-testid={`button-eval-task-details-${row.task_id}`}
        >
          <IconInfoCircle className="h-3.5 w-3.5" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 space-y-3 p-4">
        <div className="space-y-1">
          <p className="text-sm font-medium leading-snug">{title}</p>
          {row.task?.kind ? (
            <Badge variant="outline" className="text-[10px] uppercase tracking-wide">
              {row.task.kind}
            </Badge>
          ) : null}
        </div>

        {row.task?.summary ? (
          <div className="space-y-1">
            <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              What this tests
            </p>
            <p className="text-sm text-muted-foreground leading-relaxed">
              {row.task.summary}
            </p>
          </div>
        ) : null}

        {row.task?.prompt ? (
          <div className="space-y-1">
            <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              Prompt
            </p>
            <p className="text-sm leading-relaxed">{row.task.prompt}</p>
          </div>
        ) : null}

        {checks.length > 0 ? (
          <div className="space-y-1.5">
            <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              Checks
            </p>
            <ul className="space-y-1">
              {checks.map((ch) => (
                <li key={ch.id} className="flex gap-2 text-sm">
                  <span
                    className={
                      ch.result === "pass"
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-muted-foreground"
                    }
                  >
                    {ch.result === "pass" ? "✓" : "✕"}
                  </span>
                  <span className="leading-snug">
                    <span className="font-mono text-xs">{ch.id}</span>
                    {ch.description ? (
                      <span className="text-muted-foreground">
                        {" "}
                        — {ch.description}
                      </span>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {row.task?.notes ? (
          <p className="text-xs text-muted-foreground leading-relaxed border-t pt-2">
            {row.task.notes}
          </p>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}

export function AgentsEvalsPanel() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { data: siteInfo } = useQuery<SiteInfo>({ queryKey: ["/api/site/info"] });
  const currentSite = siteInfo?.contentFolder || "current";
  const [siteFilter, setSiteFilter] = useState<string>("current");
  const [runMode, setRunMode] = useState<EvalsRunMode>("agent");
  const [minted, setMinted] = useState<{ kind: string; token: string } | null>(null);

  const listSite =
    siteFilter === "current" ? currentSite : siteFilter === "all" ? "all" : siteFilter;

  const { data, isLoading } = useQuery<EvalsResponse>({
    queryKey: ["/api/admin/agent-evals", listSite],
    queryFn: async () => {
      const res = await apiRequest(
        "GET",
        `/api/admin/agent-evals?site=${encodeURIComponent(listSite)}`,
      );
      return res.json();
    },
  });

  const { data: tokenStatus } = useQuery<{
    skills_read: TokenStatus;
    eval_ingest: TokenStatus;
  }>({
    queryKey: ["/api/admin/agent-machine-tokens"],
  });

  const mintMutation = useMutation({
    mutationFn: async (kind: "skills-read" | "eval-ingest") => {
      const res = await apiRequest("POST", `/api/admin/agent-machine-tokens/${kind}`, {});
      return res.json() as Promise<{ token: string; kind: string; warning: string }>;
    },
    onSuccess: (body) => {
      setMinted({ kind: body.kind, token: body.token });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/agent-machine-tokens"] });
      toast({ title: "Token minted", description: body.warning });
    },
    onError: (err: Error) => {
      toast({ title: "Mint failed", description: err.message, variant: "destructive" });
    },
  });

  const rows = data?.rows ?? [];

  const filterOptions = useMemo(
    () => [
      { value: "current", label: `This site (${currentSite})` },
      { value: "all", label: "All sites" },
      { value: "synthetic", label: "Synthetic / no site" },
    ],
    [currentSite],
  );

  return (
    <div className="space-y-6">
      <Card data-testid="panel-agents-evals-docs">
        <CardHeader className="flex flex-row items-center gap-2 pb-4">
          <IconFlask className="h-5 w-5 text-muted-foreground" />
          <CardTitle className="text-base">How to run evals</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-muted-foreground leading-relaxed">
          <p>
            This tab stores skill-eval results. Grading runs outside Caxton in{" "}
            <a
              href="https://github.com/breatheco-de/caxton-evals"
              target="_blank"
              rel="noreferrer"
              className="text-foreground underline underline-offset-2"
              data-testid="link-caxton-evals-repo"
            >
              breatheco-de/caxton-evals
            </a>
            . Outcomes (proposal review) is a different tab. Choose how you want the run started —
            this tab does not start one.
          </p>
          <ToggleButtonBar
            value={runMode}
            onValueChange={(v) => {
              if (v === "agent" || v === "manual") setRunMode(v);
            }}
            listTestId="toggle-evals-run-mode"
            listClassName="flex"
          >
            <ToggleButtonBarTrigger value="agent" data-testid="toggle-evals-run-mode-agent">
              Ask the Evaluator
            </ToggleButtonBarTrigger>
            <ToggleButtonBarTrigger value="manual" data-testid="toggle-evals-run-mode-manual">
              Run it yourself
            </ToggleButtonBarTrigger>
          </ToggleButtonBar>

          {runMode === "agent" ? (
            <ol className="list-decimal pl-5 space-y-2 text-foreground/90">
              <li>
                Finish swarm install if needed (
                <strong className="text-foreground">Org Chart → How to run the swarm</strong>) so
                ingest is provisioned on the shared Evaluator host. Do not paste secrets into chat.
                Mint buttons below are rotate or recover only.
              </li>
              <li>
                Message <strong className="text-foreground">Orchestrator</strong> for a formal grade
                (freeze a candidate, then commission Evaluator), or message{" "}
                <strong className="text-foreground">Evaluator</strong> directly for smoke / harness
                health — or a grade when a frozen candidate path already exists.
              </li>
              <li>
                Wait for the grade. Rows appear under{" "}
                <strong className="text-foreground">Results</strong> below.
              </li>
              <li>
                Demo or synthetic runs: switch the filter to{" "}
                <strong className="text-foreground">Synthetic / no site</strong> (or All sites). The
                default This site filter hides them.
              </li>
            </ol>
          ) : (
            <>
              <p>
                Use this for local smoke or when you operate the harness without the Evaluator bot.
              </p>
              <ol className="list-decimal pl-5 space-y-2 text-foreground/90">
                <li>
                  First-time ingest: finish{" "}
                  <strong className="text-foreground">Org Chart → How to run the swarm</strong> so
                  the chief of staff mints{" "}
                  <strong className="text-foreground">eval-ingest</strong> (only if missing) and
                  writes <code className="font-mono text-xs">caxton-evals/.env</code> on the shared
                  CoS/Evaluator machine. Use the mint button below only to rotate or recover a lost
                  secret.
                </li>
                <li>
                  Clone the harness on that shared host (if needed), then install:
                  <pre className="mt-1.5 text-[11px] font-mono whitespace-pre-wrap rounded-md border bg-muted/40 p-2.5 text-foreground/90 overflow-x-auto">
                    {`git clone https://github.com/breatheco-de/caxton-evals.git
cd caxton-evals
npm install`}
                  </pre>
                </li>
                <li>
                  Dry-run (prints graded JSON only — does not call Caxton):
                  <pre className="mt-1.5 text-[11px] font-mono whitespace-pre-wrap rounded-md border bg-muted/40 p-2.5 text-foreground/90 overflow-x-auto">
                    npm run run-example
                  </pre>
                </li>
                <li>
                  Ingest with the harness{" "}
                  <code className="font-mono text-xs">.env</code> (or export{" "}
                  <code className="font-mono text-xs">CAXTON_BASE</code> /{" "}
                  <code className="font-mono text-xs">AGENT_EVAL_INGEST_TOKEN</code>):
                  <pre className="mt-1.5 text-[11px] font-mono whitespace-pre-wrap rounded-md border bg-muted/40 p-2.5 text-foreground/90 overflow-x-auto">
                    {`npm run run-example -- --ingest`}
                  </pre>
                </li>
                <li>
                  In <strong className="text-foreground">Results</strong> below, switch the filter
                  to <strong className="text-foreground">Synthetic / no site</strong> (or All
                  sites). Demo runs have no site — the default This site filter hides them.
                </li>
              </ol>
            </>
          )}

          <details className="text-xs">
            <summary className="cursor-pointer font-medium text-foreground">
              Read more (advanced)
            </summary>
            <ul className="mt-2 list-disc pl-5 space-y-1">
              <li>
                Formal grades: Orchestrator commissions → Evaluator measures (
                <code className="font-mono">evaluator-core</code> / Orchestrator skill §5). Staff
                paste of candidate output is not the default path.
              </li>
              <li>
                CoS mint-if-missing:{" "}
                <code className="font-mono bg-muted px-1 rounded">
                  GET/POST /api/agent-swarm/machine-tokens/eval-ingest
                </code>{" "}
                (skills-read Bearer). Never returns a token when already configured; never put
                tokens in webhooks.
              </li>
              <li>
                Ingest API:{" "}
                <code className="font-mono bg-muted px-1 rounded">POST /api/admin/agent-evals/ingest</code>{" "}
                with Bearer eval-ingest only (idempotent <code className="font-mono">run_id</code>;
                duplicate → 409).
              </li>
              <li>
                skills-read is for downloading playbook bundles (
                <code className="font-mono bg-muted px-1 rounded">GET /api/agent-skills/…/bundle</code>
                ), not for posting results.
              </li>
              <li>
                Docs: <code className="font-mono">docs/agent-swarm-grok.md</code>,{" "}
                <code className="font-mono">docs/agent-evals-grok.md</code>,{" "}
                <code className="font-mono">docs/agent-skills.md</code>; harness README on GitHub.
              </li>
            </ul>
          </details>
        </CardContent>
      </Card>

      <Card data-testid="panel-agents-evals-tokens">
        <CardHeader className="flex flex-row items-center gap-2 pb-4">
          <IconKey className="h-5 w-5 text-muted-foreground" />
          <CardTitle className="text-base">Machine tokens</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Steward mint / rotate. skills-read goes in chief standing orders; eval-ingest is
            normally provisioned by the chief onto the shared Evaluator{" "}
            <code className="font-mono text-xs">.env</code> — use this button to rotate or recover.
            Shown once.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={mintMutation.isPending}
              onClick={() => mintMutation.mutate("skills-read")}
              data-testid="button-mint-skills-read"
            >
              Mint skills-read
              {tokenStatus?.skills_read.configured ? " (rotate)" : ""}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={mintMutation.isPending}
              onClick={() => mintMutation.mutate("eval-ingest")}
              data-testid="button-mint-eval-ingest"
            >
              Mint eval-ingest
              {tokenStatus?.eval_ingest.configured ? " (rotate)" : ""}
            </Button>
          </div>
          {minted && (
            <div className="rounded-md border bg-muted/40 p-3 space-y-2">
              <p className="text-xs font-medium">
                {minted.kind} — copy now
              </p>
              <div className="flex gap-2 items-start">
                <code className="text-xs break-all flex-1 font-mono">{minted.token}</code>
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-8 w-8 shrink-0"
                  onClick={async () => {
                    await navigator.clipboard.writeText(minted.token);
                    toast({ title: "Copied" });
                  }}
                >
                  <IconCopy className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Card data-testid="panel-agents-evals-results">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 pb-4">
          <div className="flex items-center gap-2">
            <IconFlask className="h-5 w-5 text-muted-foreground" />
            <CardTitle className="text-base">Results</CardTitle>
          </div>
          <Select value={siteFilter} onValueChange={setSiteFilter}>
            <SelectTrigger className="w-[220px]" data-testid="select-evals-site-filter">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {filterOptions.map((o) => (
                <SelectItem key={o.value} value={o.value}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <p className="text-sm text-muted-foreground py-8 text-center flex items-center justify-center gap-2">
              <IconLoader2 className="h-4 w-4 animate-spin" /> Loading…
            </p>
          ) : rows.length === 0 ? (
            <p className="text-sm text-muted-foreground py-8 text-center" data-testid="text-evals-empty">
              No runs for this filter. Demo harness:{" "}
              <a
                href="https://github.com/breatheco-de/caxton-evals"
                target="_blank"
                rel="noreferrer"
                className="underline underline-offset-2"
              >
                caxton-evals
              </a>
              . Synthetic ingest needs the Synthetic / no site (or All sites) filter.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-muted-foreground border-b">
                    <th className="py-2 pr-3 font-medium">Outcome</th>
                    <th className="py-2 pr-3 font-medium">Skill</th>
                    <th className="py-2 pr-3 font-medium">Task</th>
                    <th className="py-2 pr-3 font-medium">Agent</th>
                    <th className="py-2 pr-3 font-medium">Site</th>
                    <th className="py-2 font-medium">When</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.run_id} className="border-b border-border/50">
                      <td className="py-2 pr-3">{outcomeBadge(r)}</td>
                      <td className="py-2 pr-3 font-mono text-xs">
                        {r.skill}@{r.skill_version}
                      </td>
                      <td className="py-2 pr-3">
                        <span className="inline-flex items-center gap-1.5">
                          {r.task_id}
                          <TaskDetailsPopover row={r} />
                        </span>
                      </td>
                      <td className="py-2 pr-3">{r.agent_id}</td>
                      <td className="py-2 pr-3 text-muted-foreground">
                        {r.site ?? "synthetic"}
                      </td>
                      <td className="py-2 text-muted-foreground text-xs">
                        {r.created_at ? new Date(r.created_at).toLocaleString() : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="text-xs text-muted-foreground mt-2">{data?.total ?? 0} run(s)</p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
