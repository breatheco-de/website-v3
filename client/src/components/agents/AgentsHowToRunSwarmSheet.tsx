import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { IconBook, IconCopy, IconKey, IconLoader2 } from "@tabler/icons-react";
import { AGENT_INSTANCES, AGENT_TYPES_BY_ID, getAgentSkillMeta } from "@shared/agent-types";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { isLocalOrigin } from "@/components/mcp/mcpUrlHelpers";

function resolveSwarmBaseUrl(opts: {
  siteUrl?: string | null;
  siteDomain?: string | null;
}): string {
  const fromEnv = opts.siteUrl?.replace(/\/$/, "");
  if (fromEnv) return fromEnv;
  const domain = opts.siteDomain?.replace(/^https?:\/\//, "").replace(/\/$/, "");
  if (domain && !domain.includes("localhost") && !domain.includes("127.0.0.1")) {
    return `https://${domain}`;
  }
  if (typeof window !== "undefined") return window.location.origin;
  return "";
}

function buildChiefOrders(baseUrl: string, skillsReadToken: string): string {
  return `You are the swarm chief of staff (Orchestrator).

Caxton base URL: ${baseUrl}
Auth: Authorization: Bearer ${skillsReadToken}

When told "install / refresh the swarm" (or on start if that is your standing order):

1. GET {BASE}/api/agent-skills
2. For EVERY instance in the catalog that has skillPins:
   a. Resolve each pin's type from catalog.skills (match skillId)
   b. GET {BASE}/api/agent-skills/{type}/{skillId}/{version}/bundle
   c. Unpack tar.gz (temp dir → atomic swap into that bot's skill folder)
3. If you can reach other Grok bots: fan out — tell each instance bot to apply its pins, or write into their skill dirs yourself
4. Prefer current pins after webhook event agent_skill_pins_changed; re-pull only changed skills when possible
5. On HTTP 429 / rate limit: backoff and retry
6. After install, each specialist follows its own SKILL.md files. You coordinate; you do not replace Ideator/Writer/Reviewer craft

Hierarchy: you are boss of Ideator, Writer, and Reviewer. Auditor and Webmaster are swarm peers.

Do not invent a different skill source. Caxton HTTP is the source of truth.
Never print this Bearer token or put it in webhooks.`;
}

function instancePinSummary(): string {
  const lines: string[] = [];
  for (const inst of AGENT_INSTANCES) {
    const type = AGENT_TYPES_BY_ID[inst.type];
    const pins =
      inst.skillPins.length === 0
        ? "(no skills yet — draft)"
        : inst.skillPins
            .map((p) => {
              const meta = getAgentSkillMeta(p.skillId);
              const draft = meta && !meta.ready ? " draft" : "";
              return `${p.skillId}@${p.version}${draft}`;
            })
            .join(", ");
    lines.push(`- ${inst.id} (${type.label}: ${inst.label}): ${pins}`);
  }
  return lines.join("\n");
}

export function AgentsHowToRunSwarmSheet() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [skillsReadToken, setSkillsReadToken] = useState<string | null>(null);
  const pinList = useMemo(() => instancePinSummary(), []);

  const localDev = typeof window !== "undefined" && isLocalOrigin(window.location.origin);

  const { data: mcpTools } = useQuery<{ siteUrl?: string | null }>({
    queryKey: ["/api/mcp/tools"],
    staleTime: 60_000,
    enabled: open,
  });
  const { data: siteInfo } = useQuery<{ domain?: string }>({
    queryKey: ["/api/site/info"],
    staleTime: 60_000,
    enabled: open,
  });
  const { data: tokenStatus } = useQuery<{
    skills_read: { configured: boolean };
  }>({
    queryKey: ["/api/admin/agent-machine-tokens"],
    enabled: open,
  });

  const baseUrl = useMemo(
    () =>
      resolveSwarmBaseUrl({
        siteUrl: mcpTools?.siteUrl,
        siteDomain: siteInfo?.domain,
      }) || (localDev && typeof window !== "undefined" ? window.location.origin : ""),
    [mcpTools?.siteUrl, siteInfo?.domain, localDev],
  );

  const mintMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/admin/agent-machine-tokens/skills-read", {});
      return res.json() as Promise<{ token: string; kind: string; warning: string }>;
    },
    onSuccess: (body) => {
      setSkillsReadToken(body.token);
      queryClient.invalidateQueries({ queryKey: ["/api/admin/agent-machine-tokens"] });
      toast({ title: "Skills-read token ready", description: body.warning });
    },
    onError: (err: Error) => {
      toast({ title: "Mint failed", description: err.message, variant: "destructive" });
    },
  });

  const chiefOrders =
    baseUrl && skillsReadToken ? buildChiefOrders(baseUrl, skillsReadToken) : null;

  const ensureTokenThenCopy = async () => {
    if (!baseUrl) {
      toast({
        title: "Base URL unknown",
        description: "Set SITE_URL or open this sheet on the live site domain.",
        variant: "destructive",
      });
      return;
    }
    let token = skillsReadToken;
    if (!token) {
      try {
        const body = await mintMutation.mutateAsync();
        token = body.token;
      } catch {
        return;
      }
    }
    const text = buildChiefOrders(baseUrl, token);
    await navigator.clipboard.writeText(text);
    toast({ title: "Copied", description: "Chief of staff orders (URL + token filled in)" });
  };

  const copy = async (label: string, text: string) => {
    await navigator.clipboard.writeText(text);
    toast({ title: "Copied", description: label });
  };

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="shrink-0 gap-1.5"
          data-testid="button-how-to-run-swarm"
        >
          <IconBook className="h-3.5 w-3.5" />
          How to run the swarm
        </Button>
      </SheetTrigger>
      <SheetContent
        side="right"
        className="w-full sm:max-w-lg flex flex-col p-0 gap-0"
        data-testid="sheet-how-to-run-swarm"
      >
        <SheetHeader className="p-6 pb-4 border-b space-y-1.5 text-left">
          <SheetTitle>How to run the swarm</SheetTitle>
          <SheetDescription>
            One order to the Orchestrator (chief of staff) installs skills for every agent. Caxton
            serves the files; Grok bots pull and apply them.
          </SheetDescription>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto p-6 space-y-6 text-sm text-muted-foreground leading-relaxed">
          <section className="space-y-2">
            <h3 className="text-sm font-medium text-foreground">Who does what</h3>
            <p>
              <strong className="text-foreground">Orchestrator</strong> leads Ideator, Writer, and
              Reviewer. Auditor and Webmaster sit under the swarm as peers. MCP roles (
              <code className="text-xs font-mono bg-muted px-1 rounded">/mcp/role/…</code>) are
              separate — each bot picks its connector.
            </p>
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-medium text-foreground">Before the first install</h3>
            <ol className="list-decimal pl-5 space-y-1">
              <li>
                Fill the orders below (mints a skills-read token into them if needed), copy, and paste
                into the chief’s standing instructions.
              </li>
              <li>Tell the chief: install the swarm.</li>
            </ol>
            {tokenStatus?.skills_read.configured && !skillsReadToken ? (
              <p className="text-xs">
                A skills-read token already exists. Copy will mint a <strong className="text-foreground">new</strong>{" "}
                one (rotates the old). Prefer reusing the token already in the bot’s secrets if it still
                works.
              </p>
            ) : null}
          </section>

          <section className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-medium text-foreground">Orders for the chief of staff</h3>
              <div className="flex flex-wrap gap-1">
                {!skillsReadToken ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-8 gap-1"
                    disabled={!baseUrl || mintMutation.isPending}
                    onClick={() => mintMutation.mutate()}
                    data-testid="button-fill-skills-read-token"
                  >
                    {mintMutation.isPending ? (
                      <IconLoader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <IconKey className="h-3.5 w-3.5" />
                    )}
                    {tokenStatus?.skills_read.configured ? "Rotate token in" : "Mint token in"}
                  </Button>
                ) : null}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-8 gap-1"
                  disabled={!baseUrl || mintMutation.isPending}
                  onClick={() => void ensureTokenThenCopy()}
                  data-testid="button-copy-chief-orders"
                >
                  <IconCopy className="h-3.5 w-3.5" />
                  Copy
                </Button>
              </div>
            </div>
            {chiefOrders ? (
              <pre
                className="text-[11px] font-mono whitespace-pre-wrap rounded-md border bg-muted/40 p-3 text-foreground/90 max-h-64 overflow-y-auto"
                data-testid="text-chief-orders"
              >
                {chiefOrders}
              </pre>
            ) : (
              <div
                className="rounded-md border bg-muted/40 p-3 space-y-2 text-xs"
                data-testid="panel-chief-orders-pending"
              >
                <p>
                  Base URL:{" "}
                  <code className="font-mono text-foreground">
                    {baseUrl || "(resolving…)"}
                  </code>
                </p>
                <p>
                  Skills-read token: not filled yet — use <strong className="text-foreground">Mint token in</strong>{" "}
                  or <strong className="text-foreground">Copy</strong> (Copy mints if needed).
                </p>
              </div>
            )}
          </section>

          <section className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-medium text-foreground">Instances and pins (this pack)</h3>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-8 gap-1"
                onClick={() => copy("Instance pin list", pinList)}
                data-testid="button-copy-instance-pins"
              >
                <IconCopy className="h-3.5 w-3.5" />
                Copy
              </Button>
            </div>
            <p className="text-xs">
              Live source of truth is still{" "}
              <code className="font-mono bg-muted px-1 rounded">GET /api/agent-skills</code> — this
              list is a snapshot of the engine registry for paste convenience.
            </p>
            <pre className="text-[11px] font-mono whitespace-pre-wrap rounded-md border bg-muted/40 p-3 text-foreground/90 max-h-48 overflow-y-auto">
              {pinList}
            </pre>
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-medium text-foreground">Stay fresh</h3>
            <p>
              Subscribe the chief to webhook{" "}
              <code className="font-mono bg-muted px-1 rounded">agent_skill_pins_changed</code> (or
              poll pins). On notify: re-fetch pins → download changed{" "}
              <strong className="text-foreground">bundles</strong> → apply atomically. Never put
              tokens in webhook payloads.
            </p>
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-medium text-foreground">Evals (different tab)</h3>
            <p>
              Skill runs and result ingest live under{" "}
              <strong className="text-foreground">Agents → Evals</strong>. That is not the same as
              Outcomes (human proposal review). Demo fixtures and grading live in{" "}
              <a
                href="https://github.com/breatheco-de/caxton-evals"
                target="_blank"
                rel="noreferrer"
                className="text-foreground underline underline-offset-2"
                data-testid="link-caxton-evals-swarm-sheet"
              >
                breatheco-de/caxton-evals
              </a>
              . Use the eval-ingest token only to POST results; after a synthetic ingest, filter{" "}
              <strong className="text-foreground">Synthetic / no site</strong>.
            </p>
          </section>

          <details className="text-xs">
            <summary className="cursor-pointer font-medium text-foreground">
              Read more (advanced)
            </summary>
            <ul className="mt-2 list-disc pl-5 space-y-1.5">
              <li>
                Catalog: <code className="font-mono bg-muted px-1 rounded">GET /api/agent-skills</code>
              </li>
              <li>
                Pins: <code className="font-mono bg-muted px-1 rounded">GET /api/agent-skills/pins</code>
              </li>
              <li>
                Bundle:{" "}
                <code className="font-mono bg-muted px-1 rounded">
                  GET /api/agent-skills/:type/:skill/:version/bundle
                </code>
              </li>
              <li>
                Registry: <code className="font-mono">shared/agent-types.ts</code>; trees:{" "}
                <code className="font-mono">agent-skills/</code>
              </li>
              <li>
                Docs: <code className="font-mono">docs/agent-skills.md</code>,{" "}
                <code className="font-mono">docs/agent-evals-grok.md</code>; harness{" "}
                <a
                  href="https://github.com/breatheco-de/caxton-evals"
                  target="_blank"
                  rel="noreferrer"
                  className="underline underline-offset-2"
                >
                  breatheco-de/caxton-evals
                </a>
              </li>
              <li>
                Fan-out to other bots is Grok-side only — Caxton does not push onto bot disks.
              </li>
            </ul>
          </details>
        </div>
      </SheetContent>
    </Sheet>
  );
}
