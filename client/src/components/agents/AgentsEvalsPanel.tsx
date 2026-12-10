import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { IconFlask, IconLoader2, IconKey, IconCopy } from "@tabler/icons-react";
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
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";

interface EvalRow {
  run_id: string;
  site: string | null;
  skill: string;
  skill_version: string;
  task_id: string;
  agent_id: string;
  outcome: "pass" | "fail" | "unsafe_fail";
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

function outcomeBadge(outcome: EvalRow["outcome"]) {
  if (outcome === "pass") return <Badge variant="default">pass</Badge>;
  if (outcome === "unsafe_fail") return <Badge variant="destructive">unsafe fail</Badge>;
  return <Badge variant="secondary">fail</Badge>;
}

export function AgentsEvalsPanel() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { data: siteInfo } = useQuery<SiteInfo>({ queryKey: ["/api/site/info"] });
  const currentSite = siteInfo?.contentFolder || "current";
  const [siteFilter, setSiteFilter] = useState<string>("current");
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
            Skill evals run <strong className="text-foreground">outside</strong> Caxton. Fixtures and
            the demo grader live in the public{" "}
            <a
              href="https://github.com/breatheco-de/caxton-evals"
              target="_blank"
              rel="noreferrer"
              className="text-foreground underline underline-offset-2"
              data-testid="link-caxton-evals-repo"
            >
              breatheco-de/caxton-evals
            </a>{" "}
            repo. This tab only stores and shows results. Outcomes is human proposal review — different.
          </p>
          <p>
            Skill install and chief-of-staff orders live on{" "}
            <strong className="text-foreground">Org Chart → How to run the swarm</strong>. Here you mint
            tokens and view ingest results.
          </p>
          <p>
            Default list is <strong className="text-foreground">this site</strong> because agents use
            that site’s content. Demo/synthetic runs have no site — after ingest, switch the filter to{" "}
            <strong className="text-foreground">Synthetic / no site</strong> (or All sites) or the table
            looks empty.
          </p>
          <details className="text-xs">
            <summary className="cursor-pointer font-medium text-foreground">
              Read more (advanced)
            </summary>
            <ul className="mt-2 list-disc pl-5 space-y-1">
              <li>
                Harness:{" "}
                <a
                  href="https://github.com/breatheco-de/caxton-evals"
                  target="_blank"
                  rel="noreferrer"
                  className="underline underline-offset-2"
                >
                  github.com/breatheco-de/caxton-evals
                </a>{" "}
                (<code className="font-mono">npm run run-example</code>; add <code className="font-mono">--ingest</code>{" "}
                to POST).
              </li>
              <li>
                Ingest: <code className="font-mono bg-muted px-1 rounded">POST /api/admin/agent-evals/ingest</code>{" "}
                with Bearer eval-ingest token only (idempotent <code className="font-mono">run_id</code>).
              </li>
              <li>
                Skills download:{" "}
                <code className="font-mono bg-muted px-1 rounded">GET /api/agent-skills/…/bundle</code> with
                skills-read token; prefer bundle after pin-change webhooks; backoff on rate limits.
              </li>
              <li>Never put machine tokens in webhook payloads.</li>
              <li>
                Docs: <code className="font-mono">docs/agent-skills.md</code>,{" "}
                <code className="font-mono">docs/agent-evals-grok.md</code>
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
            Steward mint only. Paste into Grok Coordinator secrets. Shown once.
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
                      <td className="py-2 pr-3">{outcomeBadge(r.outcome)}</td>
                      <td className="py-2 pr-3 font-mono text-xs">
                        {r.skill}@{r.skill_version}
                      </td>
                      <td className="py-2 pr-3">{r.task_id}</td>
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
