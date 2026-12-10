import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { IconBook, IconCopy, IconKey, IconLoader2 } from "@tabler/icons-react";
import { isSwarmWebhookHookId } from "@shared/cos-event-webhooks";
import { Accordion } from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { SetupStep } from "@/components/settings/SetupStep";
import { useToast } from "@/hooks/use-toast";
import { apiFetch, apiRequest } from "@/lib/queryClient";
import { isLocalOrigin } from "@/components/mcp/mcpUrlHelpers";
import { cn } from "@/lib/utils";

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
  return `You are the swarm chief of staff — Grok bootstrap only.

Your jobs for Caxton: (1) install / refresh agent skills, (2) register swarm-* event webhooks so bots wake on the right events. You are NOT the Orchestrator.
The Orchestrator (instance orchestrator-4g-cms) is a separate bot that coordinates Ideator, Writer, and Reviewer after skills are installed. Do not take on that role.

Caxton base URL: ${baseUrl}
Auth: Authorization: Bearer ${skillsReadToken}

When told "install / refresh the swarm" (or on start if that is your standing order):

1. GET {BASE}/api/agent-skills
2. For EVERY instance in the catalog that has skillPins:
   a. Resolve each pin's type from catalog.skills (match skillId)
   b. GET {BASE}/api/agent-skills/{type}/{skillId}/{version}/bundle
   c. Unpack tar.gz (temp dir → atomic swap into that bot's skill folder)
3. If you can reach other Grok bots: fan out — tell each instance bot to apply its pins, or write into their skill dirs yourself
4. Register wake-up hooks (same Bearer). Only these event types are allowed:
   - agent_skill_pins_changed
   - proposal_review_requested
   - proposal_created
   Hook ids MUST start with swarm- (e.g. swarm-cos-pins). You cannot change staff hooks.
   PUT {BASE}/api/agent-swarm/event-webhooks/{eventType}/{hookId}
   Body JSON: { "enabled": true, "url": "<bot wake URL>", optional "filter", "headers", throttle fields }
   Canonical example: PUT …/agent_skill_pins_changed/swarm-cos-pins with your own pin-change URL.
   When you know reviewer/writer bot URLs: swarm-* hooks on proposal_review_requested / proposal_created (filters allowed).
   GET {BASE}/api/agent-swarm/event-webhooks to list your swarm hooks. DELETE the same path to remove a swarm-* hook only.
5. Prefer current pins after webhook event agent_skill_pins_changed; re-pull only changed skills when possible
6. On HTTP 429 / rate limit: backoff and retry
7. Stop after install/refresh and hook registration. Do not run digests, reviews, content work, or lane coordination — those belong to the installed specialists (and the Orchestrator for Ideator/Writer/Reviewer).

Do not invent a different skill source. Caxton HTTP is the source of truth.
Never print this Bearer token or put it in webhooks.`;
}

const INSTALL_SWARM_PROMPT = "install the swarm";

export function AgentsHowToRunSwarmSheet() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [statusPopoverOpen, setStatusPopoverOpen] = useState(false);
  const [skillsReadToken, setSkillsReadToken] = useState<string | null>(null);
  const [pasteConfirmOpen, setPasteConfirmOpen] = useState(false);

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

  const { data: webhooksSummary } = useQuery<{
    config?: {
      subscriptions?: Partial<
        Record<string, Array<{ id: string; enabled: boolean; url?: string }>>
      >;
    };
  }>({
    queryKey: ["/api/admin/event-webhooks"],
    queryFn: async () => {
      const res = await apiFetch("/api/admin/event-webhooks");
      if (!res.ok) throw new Error("Failed to load event webhooks");
      return res.json();
    },
    staleTime: 30_000,
  });

  const pinChangeHookRegistered = useMemo(() => {
    const hooks = webhooksSummary?.config?.subscriptions?.agent_skill_pins_changed ?? [];
    return hooks.some((h) => isSwarmWebhookHookId(h.id) && h.enabled && Boolean(h.url?.trim()));
  }, [webhooksSummary]);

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

  const copyChiefOrders = async () => {
    if (!baseUrl || !skillsReadToken) return;
    await navigator.clipboard.writeText(buildChiefOrders(baseUrl, skillsReadToken));
    setPasteConfirmOpen(true);
  };

  const copy = async (label: string, text: string) => {
    await navigator.clipboard.writeText(text);
    toast({ title: "Copied", description: label });
  };

  const openHowToSheet = () => {
    setStatusPopoverOpen(false);
    setOpen(true);
  };

  return (
    <>
      <Popover open={statusPopoverOpen} onOpenChange={setStatusPopoverOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            className="inline-flex h-9 shrink-0 items-stretch"
            aria-label={
              pinChangeHookRegistered
                ? "Skill updates on — what this means"
                : "Skill updates not set up — what this means"
            }
            data-testid="badge-pin-change-hook-readiness"
          >
            <Badge
              variant="outline"
              className={cn(
                "h-full cursor-pointer gap-1.5 rounded-md border px-3 text-xs font-medium shadow-none",
                pinChangeHookRegistered
                  ? "border-status-online/35 bg-status-online/10 text-status-online"
                  : "border-destructive/35 bg-destructive/10 text-destructive",
              )}
            >
              <span
                className={cn(
                  "h-1.5 w-1.5 shrink-0 rounded-full",
                  pinChangeHookRegistered ? "bg-status-online" : "bg-destructive",
                )}
                aria-hidden
              />
              Skill updates {pinChangeHookRegistered ? "on" : "not set up"}
            </Badge>
          </button>
        </PopoverTrigger>
        <PopoverContent
          className="w-80 space-y-3 text-sm"
          align="end"
          data-testid="popover-pin-change-hook-readiness"
        >
          {pinChangeHookRegistered ? (
            <>
              <p className="font-medium text-foreground">Skill updates are on</p>
              <p className="text-muted-foreground leading-5">
                The chief of staff will wake when skills change in Caxton and can refresh the
                swarm. You do not need to wire anything else for that.
              </p>
            </>
          ) : (
            <>
              <p className="font-medium text-foreground">Skill updates are not set up</p>
              <p className="text-muted-foreground leading-5">
                The chief of staff is not listening for skill changes yet. That is normal before
                the first install — it does not mean the bot is “down.”
              </p>
              <p className="text-muted-foreground leading-5">
                <strong className="text-foreground">How to fix:</strong> open the how-to, finish
                steps 1 and 2 (paste standing orders, then paste{" "}
                <code className="font-mono bg-muted px-1 rounded text-xs">install the swarm</code>{" "}
                into the chief). The chief turns this on during install. Do not create webhooks by
                hand. If you already installed and this is still red, check that you did not rotate
                the skills-read token without pasting the new one into the chief.
              </p>
            </>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-full gap-1.5"
            onClick={openHowToSheet}
            data-testid="button-how-to-run-swarm"
          >
            <IconBook className="h-3.5 w-3.5" />
            How to run the swarm
          </Button>
        </PopoverContent>
      </Popover>

    <Sheet
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          void queryClient.invalidateQueries({ queryKey: ["/api/admin/event-webhooks"] });
        }
      }}
    >
      <SheetContent
        side="right"
        className="w-full sm:max-w-lg flex flex-col p-0 gap-0"
        data-testid="sheet-how-to-run-swarm"
      >
        <SheetHeader className="p-6 pb-4 border-b space-y-1.5 text-left">
          <SheetTitle>How to run the swarm</SheetTitle>
          <SheetDescription>
            The Grok chief of staff bootstraps skills and registers swarm wake-up hooks. It is not
            the Orchestrator.
          </SheetDescription>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto p-6 space-y-4 text-sm text-muted-foreground leading-relaxed">
          <p>
            <strong className="text-foreground">Chief of staff</strong> is the first Grok bot —
            skill install/refresh and swarm hook registration only.{" "}
            <strong className="text-foreground">Orchestrator</strong> is a separate swarm agent
            that leads Ideator, Writer, and Reviewer after skills are in place. Auditor and
            Webmaster sit under the swarm as peers. MCP roles (
            <code className="text-xs font-mono bg-muted px-1 rounded">/mcp/role/…</code>) are
            separate — each bot picks its connector.
          </p>

          <p
            className="rounded-md border bg-muted/40 p-3 text-xs text-muted-foreground"
            data-testid="text-already-have-swarm"
          >
            <strong className="text-foreground">Already have a swarm?</strong> You can still use
            these steps to refresh. Re-pasting standing orders or saying{" "}
            <code className="font-mono bg-muted px-1 rounded">install the swarm</code> updates
            skills and wake-ups — it does not wipe Ideator/Writer/Reviewer work. Do{" "}
            <strong className="text-foreground">not</strong> mint or rotate a token unless you
            mean to: that replaces the old secret and the chief (and Evaluator) stop working until
            you paste the new one into the bot.
          </p>

          <Accordion type="single" collapsible className="w-full">
            <SetupStep
              n={1}
              title="Paste bootstrap orders into the chief of staff"
              done={Boolean(skillsReadToken)}
            >
              <div className="space-y-3">
                <p>
                  Mint a skills-read token into the orders, then copy and paste them into the chief
                  of staff’s standing instructions — not the Orchestrator’s.
                </p>
                {chiefOrders ? (
                  <div className="space-y-2">
                    <div className="flex justify-end">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-8 gap-1"
                        disabled={!baseUrl}
                        onClick={() => void copyChiefOrders()}
                        data-testid="button-copy-chief-orders"
                      >
                        <IconCopy className="h-3.5 w-3.5" />
                        Copy
                      </Button>
                    </div>
                    <pre
                      className="text-[11px] font-mono whitespace-pre-wrap rounded-md border bg-muted/40 p-3 text-foreground/90 max-h-64 overflow-y-auto"
                      data-testid="text-chief-orders"
                    >
                      {chiefOrders}
                    </pre>
                  </div>
                ) : (
                  <div
                    className="rounded-md border bg-muted/40 p-3 space-y-3 text-xs"
                    data-testid="panel-chief-orders-pending"
                  >
                    <p>
                      Base URL:{" "}
                      <code className="font-mono text-foreground">
                        {baseUrl || "(resolving…)"}
                      </code>
                    </p>
                    <p>
                      Skills-read token: not filled yet. Mint it here first — Copy appears after
                      the token is filled.
                    </p>
                    {tokenStatus?.skills_read.configured ? (
                      <p>
                        A skills-read token already exists.{" "}
                        <strong className="text-foreground">Rotate token in</strong> mints a{" "}
                        <strong className="text-foreground">new</strong> one (rotates the old).
                        Prefer reusing the token already in the bot’s secrets if it still works.
                      </p>
                    ) : null}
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
                  </div>
                )}
              </div>
            </SetupStep>

            <SetupStep
              n={2}
              title="Paste the install prompt into the chief of staff"
              done={pinChangeHookRegistered}
            >
              <div className="space-y-3">
                <p>
                  After the standing orders from step 1 are in place, copy this prompt and paste it
                  as a message to the chief of staff agent (the same Grok bot — not the
                  Orchestrator).
                </p>
                <div className="space-y-2">
                  <div className="flex justify-end">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-8 gap-1"
                      onClick={() =>
                        copy("Install prompt for chief of staff", INSTALL_SWARM_PROMPT)
                      }
                      data-testid="button-copy-install-swarm-prompt"
                    >
                      <IconCopy className="h-3.5 w-3.5" />
                      Copy
                    </Button>
                  </div>
                  <pre
                    className="text-[11px] font-mono whitespace-pre-wrap rounded-md border bg-muted/40 p-3 text-foreground/90"
                    data-testid="text-install-swarm-prompt"
                  >
                    {INSTALL_SWARM_PROMPT}
                  </pre>
                </div>
                <p className="text-xs">
                  The chief installs the skills, sets up its own wake-ups so it hears about later
                  skill changes, then stops. It should not start digests, reviews, or lane work.
                </p>
              </div>
            </SetupStep>

            <SetupStep n={3} title="Nothing else to wire for updates">
              You do not create wake-ups by hand. After a successful install, the{" "}
              <strong className="text-foreground">Skill updates</strong> badge on this page should
              turn green. Day to day, leave it alone unless install failed or the badge still says
              not set up — click the badge for what that means and how to fix it.
            </SetupStep>

            <SetupStep n={4} title="How the Evaluator reports results">
              <div className="space-y-2">
                <p>
                  The Evaluator is a separate swarm agent. After skills are installed, it runs the
                  eval harness against whoever has eval tasks (Writer first today), grades the
                  output, and reports pass or fail back to those agents — and to the Orchestrator
                  when it is coordinating.
                </p>
                <p>
                  It also posts the same results into{" "}
                  <strong className="text-foreground">Agents → Evals</strong> so you can read them
                  in Caxton. That tab is for eval scores only — not the same as Outcomes (human
                  proposal review).
                </p>
                <p className="text-xs">
                  First time only: on{" "}
                  <strong className="text-foreground">Agents → Evals</strong>, mint an eval-ingest
                  token and give it to the Evaluator bot so it can post results. After a demo
                  (synthetic) run, filter{" "}
                  <strong className="text-foreground">Synthetic / no site</strong> to find those
                  rows.
                </p>
              </div>
            </SetupStep>
          </Accordion>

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
              <li>
                CoS webhooks:{" "}
                <code className="font-mono bg-muted px-1 rounded">
                  GET/PUT/DELETE /api/agent-swarm/event-webhooks
                </code>{" "}
                — events{" "}
                <code className="font-mono">agent_skill_pins_changed</code>,{" "}
                <code className="font-mono">proposal_review_requested</code>,{" "}
                <code className="font-mono">proposal_created</code>; hook ids{" "}
                <code className="font-mono">swarm-*</code> only.
              </li>
            </ul>
          </details>
        </div>
      </SheetContent>
    </Sheet>

    <Dialog open={pasteConfirmOpen} onOpenChange={setPasteConfirmOpen}>
      <DialogContent className="max-w-md" data-testid="dialog-chief-orders-copied">
        <DialogHeader>
          <DialogTitle>Orders copied</DialogTitle>
          <DialogDescription className="text-left space-y-2">
            <span className="block">
              Paste them into the chief of staff agent’s standing instructions (the first Grok bot
              that bootstraps skills).
            </span>
            <span className="block">
              Do not paste them into the Orchestrator — that bot only coordinates Ideator, Writer,
              and Reviewer after skills are already installed.
            </span>
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            type="button"
            onClick={() => setPasteConfirmOpen(false)}
            data-testid="button-chief-orders-copied-ok"
          >
            Got it
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    </>
  );
}
