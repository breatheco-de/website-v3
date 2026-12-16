import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { IconBook, IconCopy, IconKey, IconLoader2, IconBell } from "@tabler/icons-react";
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

Desired state comes from Caxton, not from memory:
- Caxton base URL: ${baseUrl}
- Auth: Authorization: Bearer ${skillsReadToken}
- Source of truth: GET {BASE}/api/agent-skills → instances[] (id, type, label, skillPins)

You are NOT the Orchestrator (instance orchestrator-4g-cms) and you do NOT run Ideator / Writer / Reviewer / Auditor / Webmaster / Evaluator lane work.
Your only jobs: (1) ensure one Grok bot per catalog instance, (2) install / refresh pinned skills on those bots, (3) register swarm-* wake-up hooks, (4) provision eval-ingest for the Evaluator on this shared machine.

When told "install the swarm" / "refresh the swarm" (or on start if that is your standing order), run ONE idempotent loop — same path whether bots are missing or already present:

A. Inventory
   1. GET {BASE}/api/agent-skills
   2. List Grok bots you can see (names / ids / wake URLs you already manage)
   3. Map instance.id → bot (match stable name = instance.id, or an explicit mapping you already stored)
   You (chief of staff) are outside the catalog — do not create a second CoS from this loop.

B. Ensure bots (create-if-absent, reuse-if-present)
   For EVERY instance in the catalog that has skillPins:
   - If a bot already maps to instance.id: keep it. Do not duplicate.
   - If none: create a Grok bot whose stable key/name is instance.id (display name may be instance.label; type hint = instance.type).
   - Do not invent bots beyond the catalog.
   - Do not delete bots that are not in the catalog unless staff explicitly asked.
   - If create fails for an instance: continue others, report which instance.id failed.

C. Install / refresh skills
   For EVERY ensured instance:
   a. Resolve each pin from catalog.skills (match skillId) — use type + version from the catalog row
   b. Skip pins where catalog.skills[].ready is false (draft). Report them as skipped; do not download.
      Bearer GETs for draft bundles return 403 Skill not ready.
   c. For each ready pin: GET {BASE}/api/agent-skills/{type}/{skillId}/{version}/bundle
   d. Unpack tar.gz (temp dir → atomic swap into that bot's skill folder)
   Prefer re-pulling only changed ready pins when you already know prior versions.

D. Register wake-up hooks (same Bearer). Allowed event types only:
   - agent_skill_pins_changed
   - proposal_review_requested
   - proposal_created
   Hook ids MUST start with swarm- (e.g. swarm-cos-pins). You cannot change staff hooks.
   PUT {BASE}/api/agent-swarm/event-webhooks/{eventType}/{hookId}
   Body JSON: { "enabled": true, "url": "<bot wake URL>", optional "filter", "headers", throttle fields }
   Always register your own pin-change hook: PUT …/agent_skill_pins_changed/swarm-cos-pins with your CoS wake URL.
   When specialist bot wake URLs are known: swarm-* hooks on proposal_review_requested / proposal_created (filters allowed).
   GET {BASE}/api/agent-swarm/event-webhooks to list. DELETE the same path to remove a swarm-* hook only.

E. Provision eval-ingest (shared CoS + Evaluator machine)
   CoS and Evaluator share this host. After hooks are registered:
   1. GET {BASE}/api/agent-swarm/machine-tokens/eval-ingest (status only — never a raw token)
   2. POST {BASE}/api/agent-swarm/machine-tokens/eval-ingest (mint-if-missing; same Bearer)
      - minted: true → response includes token once. Write (or create) caxton-evals/.env next to this host's harness checkout with:
        CAXTON_BASE={BASE}
        AGENT_EVAL_INGEST_TOKEN=<token>
        Do not paste the token into chat logs or webhooks.
      - minted: false + configured: true → do not remint. If caxton-evals/.env already has AGENT_EVAL_INGEST_TOKEN, skip. If .env is missing, you cannot recover the prior secret — tell staff to mint/rotate on Agents → Evals (or set AGENT_EVAL_INGEST_TOKEN in the host env) and re-run.
      - envOverride: true → do not mint; ensure .env matches the host env secret staff already set, or ask staff.
   3. Same-host note for Evaluator: "eval-ingest ready; harness .env written; run smoke / --ingest when grading."
   Staff rotate of eval-ingest stays on Agents → Evals — you never rotate via this API.

F. Done criteria (greenfield and refresh alike)
   - Every catalog instance with skillPins has exactly one mapped bot
   - That bot has every ready pin applied; draft pins are listed as skipped (not a failure)
   - swarm-cos-pins (or equivalent) is enabled for agent_skill_pins_changed
   - Evaluator harness .env is present when ingest was minted or already configured on disk
   Then STOP. Do not run digests, reviews, content work, or lane coordination.

Rules:
- Prefer ensure over recreate. Re-running this prompt must be safe.
- After webhook event agent_skill_pins_changed: prefer current ready pins; re-pull only changed skills when possible.
- On HTTP 429 / rate limit: backoff and retry.
- Do not invent a different skill source. Caxton HTTP is the source of truth.
- Never print this Bearer token or put machine tokens in webhooks.
- MCP connectors (/mcp/role/…) are separate from this loop — skill install is not MCP auth.`;
}

const INSTALL_SWARM_PROMPT = "install the swarm";

export function AgentsHowToRunSwarmSheet() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [statusPopoverOpen, setStatusPopoverOpen] = useState(false);
  const [skillsReadToken, setSkillsReadToken] = useState<string | null>(null);
  const [pasteConfirmOpen, setPasteConfirmOpen] = useState(false);
  const [broadcastConfirmOpen, setBroadcastConfirmOpen] = useState(false);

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

  const {
    data: webhooksSummary,
    isLoading: webhooksLoading,
    isFetching: webhooksFetching,
    isError: webhooksError,
  } = useQuery<{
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
    staleTime: 15_000,
  });

  const pinChangeHookRegistered = useMemo(() => {
    const hooks = webhooksSummary?.config?.subscriptions?.agent_skill_pins_changed ?? [];
    return hooks.some((h) => isSwarmWebhookHookId(h.id) && h.enabled && Boolean(h.url?.trim()));
  }, [webhooksSummary]);

  const broadcastCheckingSubs =
    broadcastConfirmOpen &&
    (webhooksLoading || webhooksFetching) &&
    webhooksSummary == null &&
    !webhooksError;
  const broadcastBlocked = broadcastConfirmOpen && (webhooksError || !pinChangeHookRegistered);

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

  const notifyPinsMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/admin/agent-skills/notify-pins-changed", {});
      return res.json() as Promise<{ ok: boolean; eventId: string; type: string }>;
    },
    onSuccess: (body) => {
      setBroadcastConfirmOpen(false);
      toast({
        title: "Skills broadcast",
        description: `Emitted ${body.type}. The chief should wake and refresh ready skill pins.`,
      });
    },
    onError: (err: Error) => {
      const msg = err.message;
      if (msg.includes("no_webhook_subscription")) {
        void queryClient.invalidateQueries({ queryKey: ["/api/admin/event-webhooks"] });
        setBroadcastConfirmOpen(true);
        return;
      }
      toast({
        title: "Broadcast failed",
        description: msg,
        variant: "destructive",
      });
    },
  });

  const openBroadcastDialog = () => {
    setBroadcastConfirmOpen(true);
    void queryClient.invalidateQueries({ queryKey: ["/api/admin/event-webhooks"] });
  };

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
      <div className="flex flex-wrap items-center gap-2">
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
                  The chief of staff will wake when you broadcast after a skill deploy and can
                  refresh the swarm. Deploy does not broadcast by itself — use Broadcast skills.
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
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="h-9 gap-1.5"
          disabled={notifyPinsMutation.isPending}
          onClick={openBroadcastDialog}
          title="After deploying new skill versions, tell the chief to re-pull ready pins. Does not change live site content."
          data-testid="button-broadcast-skills"
        >
          {notifyPinsMutation.isPending ? (
            <IconLoader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <IconBell className="h-3.5 w-3.5" />
          )}
          Broadcast skills
        </Button>
      </div>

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
            The Grok chief of staff ensures one bot per org-chart instance (creates missing,
            reuses existing), installs skills, and registers swarm wake-up hooks. It is not the
            Orchestrator.
          </SheetDescription>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto p-6 space-y-4 text-sm text-muted-foreground leading-relaxed">
          <p>
            <strong className="text-foreground">Chief of staff</strong> is the first Grok bot —
            ensure bots for every catalog instance, install/refresh skills, and register swarm
            hooks. Same loop whether bots are missing or already there.{" "}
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
            <code className="font-mono bg-muted px-1 rounded">install the swarm</code> reuses
            existing bots, fills any gaps, and refreshes skills and wake-ups — it does not wipe
            Ideator/Writer/Reviewer work or duplicate bots. Do{" "}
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
                  of staff’s standing instructions — not the Orchestrator’s. Those orders tell the
                  chief to ensure bots from the catalog, then install skills.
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
                  The chief creates any missing catalog bots, reuses ones that already match an
                  instance id, installs skills, sets up its own wake-ups so it hears about later
                  skill changes, provisions eval-ingest for the Evaluator on this shared host, then
                  stops. It should not start digests, reviews, or lane work.
                </p>
              </div>
            </SetupStep>

            <SetupStep n={3} title="After a skill deploy, click Broadcast skills">
              <div className="space-y-2">
                <p>
                  You do not create wake-ups by hand. After a successful install, the{" "}
                  <strong className="text-foreground">Skill updates</strong> badge should turn green.
                  Broadcast stays blocked until that badge is on — nothing is sent if the chief is
                  not listening.
                </p>
                <p>
                  Redeploying the site ships new skill versions, but the chief does not wake
                  automatically. Use{" "}
                  <strong className="text-foreground">Broadcast skills</strong> (next to the badge) so
                  listening bots re-pull <em>ready</em> pins. Draft skills stay on the org chart for
                  staff preview and are not installed until marked ready.
                </p>
              </div>
            </SetupStep>

            <SetupStep n={4} title="How the Evaluator reports results">
              <div className="space-y-2">
                <p>
                  The Evaluator is a separate swarm agent on the{" "}
                  <strong className="text-foreground">same machine</strong> as the chief of staff.
                  After skills are installed, it runs the eval harness against whoever has eval
                  tasks (Writer first today), grades the output, and reports pass or fail back to
                  those agents — and to the Orchestrator when it is coordinating.
                </p>
                <p>
                  It also posts the same results into{" "}
                  <strong className="text-foreground">Agents → Evals</strong> so you can read them
                  in Caxton. That tab is for eval scores only — not the same as Outcomes (human
                  proposal review).
                </p>
                <p>
                  First-time ingest setup is the chief’s job during{" "}
                  <code className="font-mono bg-muted px-1 rounded text-xs">install the swarm</code>
                  : it mints an <strong className="text-foreground">eval-ingest</strong> token only
                  if none exists yet, writes{" "}
                  <code className="font-mono bg-muted px-1 rounded text-xs">caxton-evals/.env</code>{" "}
                  on the shared host, and tells the Evaluator that ingest is ready. You do not paste
                  eval-ingest into the Evaluator yourself.
                </p>
                <p className="text-xs">
                  Mint or rotate on <strong className="text-foreground">Agents → Evals</strong> only
                  when the chief cannot recover a secret (lost{" "}
                  <code className="font-mono">.env</code>, rotate, or env override). After a demo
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
                Official setup guide:{" "}
                <a
                  href="https://caxton.alesanchezr.com/advanced/install-the-swarm"
                  target="_blank"
                  rel="noreferrer"
                  className="underline underline-offset-2"
                >
                  Install the swarm
                </a>
                . Also{" "}
                <a
                  href="https://caxton.alesanchezr.com/advanced/agent-skills"
                  target="_blank"
                  rel="noreferrer"
                  className="underline underline-offset-2"
                >
                  Agent skills API
                </a>
                ,{" "}
                <a
                  href="https://caxton.alesanchezr.com/advanced/evals-and-skills"
                  target="_blank"
                  rel="noreferrer"
                  className="underline underline-offset-2"
                >
                  Evals and skills
                </a>
                ; harness{" "}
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
                Creating/listing Grok bots and writing skill dirs is Grok-side only — Caxton serves
                the catalog and bundles; it does not push onto bot disks.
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
              <li>
                CoS eval-ingest (mint-if-missing):{" "}
                <code className="font-mono bg-muted px-1 rounded">
                  GET/POST /api/agent-swarm/machine-tokens/eval-ingest
                </code>{" "}
                — skills-read Bearer; never returns a token when already configured; never put
                tokens in webhooks. Staff rotate stays on Agents → Evals.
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
              that ensures the roster and installs skills).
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

    <Dialog open={broadcastConfirmOpen} onOpenChange={setBroadcastConfirmOpen}>
      <DialogContent className="max-w-md" data-testid="dialog-broadcast-skills">
        {broadcastCheckingSubs ? (
          <>
            <DialogHeader>
              <DialogTitle>Broadcast skills</DialogTitle>
              <DialogDescription className="text-left">
                Checking whether the chief is listening for skill updates…
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setBroadcastConfirmOpen(false)}
                data-testid="button-broadcast-skills-cancel"
              >
                Cancel
              </Button>
            </DialogFooter>
          </>
        ) : broadcastBlocked ? (
          <>
            <DialogHeader>
              <DialogTitle>Cannot broadcast yet</DialogTitle>
              <DialogDescription className="text-left space-y-2">
                <span className="block">
                  Skill updates are not set up — the chief of staff is not listening for skill
                  changes yet. Broadcast skills needs that wake-up before anything is sent.
                </span>
                <span className="block">
                  Open How to run the swarm and finish install (paste standing orders, then{" "}
                  <code className="font-mono bg-muted px-1 rounded text-xs">install the swarm</code>
                  ). The chief turns Skill updates on during install. Do not create webhooks by
                  hand. Nothing was sent.
                </span>
              </DialogDescription>
            </DialogHeader>
            <DialogFooter className="gap-2 sm:gap-0">
              <Button
                type="button"
                variant="outline"
                onClick={() => setBroadcastConfirmOpen(false)}
                data-testid="button-dismiss-broadcast-skills-no-webhook"
              >
                Not now
              </Button>
              <Button
                type="button"
                onClick={() => {
                  setBroadcastConfirmOpen(false);
                  openHowToSheet();
                }}
                data-testid="button-configure-broadcast-skills-howto"
              >
                <IconBook className="h-3.5 w-3.5" />
                How to run the swarm
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Broadcast skills?</DialogTitle>
              <DialogDescription className="text-left space-y-2">
                <span className="block">
                  Confirming wakes the chief of staff (and any bots listening for skill updates) so
                  they re-pull <em>ready</em> skill pins after a deploy.
                </span>
                <span className="block">
                  This does not change live site content, publish pages, or install draft skills.
                </span>
              </DialogDescription>
            </DialogHeader>
            <DialogFooter className="gap-2 sm:gap-0">
              <Button
                type="button"
                variant="outline"
                disabled={notifyPinsMutation.isPending}
                onClick={() => setBroadcastConfirmOpen(false)}
                data-testid="button-broadcast-skills-cancel"
              >
                Cancel
              </Button>
              <Button
                type="button"
                disabled={notifyPinsMutation.isPending}
                onClick={() => notifyPinsMutation.mutate()}
                data-testid="button-broadcast-skills-confirm"
              >
                {notifyPinsMutation.isPending ? (
                  <IconLoader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <IconBell className="h-3.5 w-3.5" />
                )}
                Broadcast skills
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
    </>
  );
}
