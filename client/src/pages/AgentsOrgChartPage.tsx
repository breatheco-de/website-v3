import { useEffect, useState, type ComponentType } from "react";
import { useLocation, useParams, useSearch } from "wouter";
import { useQuery } from "@tanstack/react-query";
import {
  Bot,
  ChevronDown,
  ClipboardCheck,
  FlaskConical,
  Globe2,
  Lightbulb,
  Network,
  PenLine,
  Share2,
  ShieldCheck,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import {
  IconClipboardList,
  IconFlask,
  IconInfoCircle,
  IconLoader2,
  IconScale,
  IconSearch,
  IconThumbUp,
  IconWebhook,
} from "@tabler/icons-react";
import {
  AGENT_INSTANCES,
  AGENT_TYPE_IDS,
  AGENT_TYPES_BY_ID,
  getAgentSkillMeta,
  type AgentTypeId,
} from "@shared/agent-types";
import { Button } from "@/components/ui/button";
import { PrivateHistoryBackButton } from "@/components/private/PrivateHistoryBackButton";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { apiFetch } from "@/lib/queryClient";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { ToggleButtonBar, ToggleButtonBarTrigger } from "@/components/ui/toggle-button-bar";
import { AgentIcon } from "@/components/pipeline/AgentIcon";
import { formatAgentLabel, type AgentId } from "@/components/pipeline/agentIcons";
import {
  AGENTS_PROPOSALS_BASE,
  ProposalDetailPanel,
  ProposalListPanel,
} from "@/pages/ProposalsPage";
import { AgentsRulesPanel } from "@/pages/AgentsRulesPanel";
import { AgentsOutcomesPanel } from "@/components/agents/AgentsOutcomesPanel";
import { AgentsEvalsPanel } from "@/components/agents/AgentsEvalsPanel";
import { AgentsHowToRunSwarmSheet } from "@/components/agents/AgentsHowToRunSwarmSheet";
import { EventWebhooksPanel } from "@/components/pipeline/EventWebhooksDialog";
import {
  AGENTS_EVALS_HREF,
  AGENTS_OUTCOMES_BASE,
  AGENTS_WEBHOOKS_HREF,
  resolveAgentsTab,
  type AgentsTab,
} from "@/lib/agents-tab";

const AGENTS_TABS: {
  id: AgentsTab;
  href: string;
  label: string;
  Icon: ComponentType<{ className?: string }>;
}[] = [
  { id: "orgchart", href: "/private/agents/orgchart", label: "Org Chart", Icon: Bot },
  { id: "proposals", href: AGENTS_PROPOSALS_BASE, label: "Proposals", Icon: IconClipboardList },
  { id: "outcomes", href: AGENTS_OUTCOMES_BASE, label: "Outcomes", Icon: IconThumbUp },
  { id: "evals", href: AGENTS_EVALS_HREF, label: "Evals", Icon: IconFlask },
  { id: "rules", href: "/private/agents/rules", label: "Rules", Icon: IconScale },
  { id: "webhooks", href: AGENTS_WEBHOOKS_HREF, label: "Webhooks", Icon: IconWebhook },
];

/** Logos that cycle on the Swarm Orchestrator strip. */
const ORCHESTRATOR_LOGO_CYCLE: AgentId[] = [
  "claude",
  "grok",
  "chatgpt",
  "gemini",
  "perplexity",
  "mistral",
  "copilot",
  "codex",
];

const LOGO_INTERVAL_MS = 2200;

type SkillPreviewTarget = {
  skillId: string;
  type: AgentTypeId;
  version: string;
};

/** Content-line reports: orchestrator is boss of ideator, writer, reviewer. */
const ORCHESTRATOR_REPORTS: readonly AgentTypeId[] = ["ideator", "writer", "reviewer"];
/** Peer types under the swarm (not under orchestrator). */
const SWARM_PEERS: readonly AgentTypeId[] = ["auditor", "webmaster", "evaluator"];

const AGENT_TYPE_ICONS: Record<AgentTypeId, LucideIcon> = {
  ideator: Lightbulb,
  writer: PenLine,
  reviewer: ClipboardCheck,
  orchestrator: Network,
  auditor: ShieldCheck,
  webmaster: Globe2,
  evaluator: FlaskConical,
};

/** Theme tokens — one tint per type so the org chart reads at a glance. */
const AGENT_TYPE_ICON_TONE: Record<AgentTypeId, string> = {
  ideator: "border-chart-4/35 bg-chart-4/15 text-chart-4",
  writer: "border-chart-1/35 bg-chart-1/15 text-chart-1",
  reviewer: "border-chart-2/35 bg-chart-2/15 text-chart-2",
  orchestrator: "border-primary/35 bg-primary/15 text-primary",
  auditor: "border-chart-5/35 bg-chart-5/15 text-chart-5",
  webmaster: "border-chart-3/35 bg-chart-3/15 text-chart-3",
  evaluator: "border-status-online/35 bg-status-online/15 text-status-online",
};

function typeMatchesQuery(typeId: AgentTypeId, q: string): boolean {
  if (!q) return true;
  const type = AGENT_TYPES_BY_ID[typeId];
  const instances = AGENT_INSTANCES.filter((i) => i.type === typeId);
  return (
    type.label.toLowerCase().includes(q) ||
    typeId.includes(q) ||
    instances.some((inst) => {
      const hay = [inst.id, inst.label, ...inst.skillPins.map((p) => p.skillId)]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    })
  );
}

function TypeColumn({
  typeId,
  open,
  onOpenChange,
  onPreviewSkill,
  highlight,
  accent,
}: {
  typeId: AgentTypeId;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPreviewSkill: (target: SkillPreviewTarget) => void;
  highlight?: string;
  /** Highlight orchestrator as the boss node */
  accent?: boolean;
}) {
  const q = (highlight ?? "").trim().toLowerCase();
  const type = AGENT_TYPES_BY_ID[typeId];
  const instances = AGENT_INSTANCES.filter((i) => i.type === typeId);
  const typeMatch = typeMatchesQuery(typeId, q);
  const TypeIcon = AGENT_TYPE_ICONS[typeId];

  return (
    <Collapsible
      open={open}
      onOpenChange={onOpenChange}
      className={`flex flex-col gap-2 ${typeMatch ? "" : "opacity-40"}`}
      data-testid={`orgchart-type-${typeId}`}
    >
      <CollapsibleTrigger asChild>
        <button
          type="button"
          className={`w-full rounded-md border px-2.5 py-2 text-left transition-colors ${
            accent
              ? "border-primary/40 bg-primary/10 hover:bg-primary/15"
              : "border-border bg-muted/50 hover:bg-muted/80"
          }`}
          data-testid={`button-toggle-type-${typeId}`}
        >
          <div className="flex items-center gap-2">
            <ChevronDown
              className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${
                open ? "rotate-0" : "-rotate-90"
              }`}
            />
            <span
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md border ${AGENT_TYPE_ICON_TONE[typeId]}`}
              aria-hidden
            >
              <TypeIcon className="h-4 w-4" strokeWidth={1.75} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-foreground">{type.label}</p>
              <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
                {accent
                  ? `Boss of Ideator, Writer, Reviewer · ${instances.length} instance${
                      instances.length === 1 ? "" : "s"
                    }`
                  : `${type.group} · ${instances.length} instance${instances.length === 1 ? "" : "s"}`}
              </p>
            </div>
          </div>
        </button>
      </CollapsibleTrigger>
      <CollapsibleContent className="space-y-2">
        <div className="mx-auto h-3 w-px bg-border" aria-hidden />
        <div className="flex flex-col gap-2">
          {instances.length === 0 ? (
            <p className="text-center text-xs text-muted-foreground">No instances</p>
          ) : (
            instances.map((inst) => {
              const draftEmpty = inst.skillPins.length === 0;
              const instHay = [inst.id, inst.label, ...inst.skillPins.map((p) => p.skillId)]
                .join(" ")
                .toLowerCase();
              const instMatch = !q || instHay.includes(q) || type.label.toLowerCase().includes(q);
              return (
                <div
                  key={inst.id}
                  className={`rounded-md border bg-background p-2.5 space-y-2 ${
                    instMatch ? "border-border" : "border-border/30 opacity-35"
                  }`}
                  data-testid={`orgchart-instance-${inst.id}`}
                >
                  <div className="flex items-start justify-between gap-1.5">
                    <p className="flex min-w-0 items-start gap-1.5 text-xs font-medium leading-snug text-foreground">
                      <Bot className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
                      <span className="min-w-0">{inst.label}</span>
                    </p>
                    {draftEmpty ? (
                      <Badge variant="outline" className="shrink-0 text-[10px] px-1 py-0">
                        draft
                      </Badge>
                    ) : null}
                  </div>
                  {inst.skillPins.length === 0 ? (
                    <p className="text-[10px] text-muted-foreground">No skills yet</p>
                  ) : (
                    <ul className="flex flex-col gap-1">
                      {inst.skillPins.map((pin) => {
                        const meta = getAgentSkillMeta(pin.skillId);
                        const ready = meta?.ready !== false;
                        const sharedBy = AGENT_INSTANCES.filter((other) =>
                          other.skillPins.some((p) => p.skillId === pin.skillId),
                        );
                        const sharedCount = sharedBy.length;
                        const isShared = sharedCount > 1;
                        return (
                          <li key={`${inst.id}-${pin.skillId}`}>
                            <div
                              className={`flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px] leading-tight ${
                                ready
                                  ? "border-border/80 text-muted-foreground"
                                  : "border-dashed border-amber-500/50 text-amber-700 dark:text-amber-400"
                              }`}
                            >
                              <button
                                type="button"
                                className="flex min-w-0 flex-1 items-center gap-1 text-left hover:text-foreground"
                                onClick={() =>
                                  onPreviewSkill({
                                    skillId: pin.skillId,
                                    type: inst.type,
                                    version: pin.version,
                                  })
                                }
                                title={`${pin.skillId}@${pin.version}${ready ? "" : " (draft)"}`}
                                data-testid={`button-orgchart-skill-${pin.skillId}`}
                              >
                                <Sparkles className="h-3 w-3 shrink-0 opacity-70" aria-hidden />
                                <span className="min-w-0 truncate">
                                  {pin.skillId}@{pin.version}
                                  {!ready ? " · draft" : ""}
                                </span>
                              </button>
                              {isShared ? (
                                <Popover>
                                  <PopoverTrigger asChild>
                                    <button
                                      type="button"
                                      className="shrink-0 rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground"
                                      aria-label={`Shared by ${sharedCount} agents`}
                                      data-testid={`button-orgchart-skill-shared-${pin.skillId}`}
                                      onClick={(e) => e.stopPropagation()}
                                    >
                                      <Share2 className="h-3 w-3 opacity-70" aria-hidden />
                                    </button>
                                  </PopoverTrigger>
                                  <PopoverContent
                                    align="end"
                                    className="w-56 space-y-2 p-3"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <p className="text-xs font-medium text-foreground">
                                      Shared by {sharedCount} agents
                                    </p>
                                    <ul className="space-y-1">
                                      {sharedBy.map((agent) => (
                                        <li
                                          key={agent.id}
                                          className="flex items-center gap-1.5 text-xs text-muted-foreground"
                                        >
                                          <Bot className="h-3 w-3 shrink-0" aria-hidden />
                                          <span className="min-w-0 truncate">{agent.label}</span>
                                        </li>
                                      ))}
                                    </ul>
                                  </PopoverContent>
                                </Popover>
                              ) : null}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              );
            })
          )}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}

/** Hierarchy: Swarm → Orchestrator → Ideator / Writer / Reviewer; Auditor & Webmaster peer the orchestrator. */
function TypesOrgChart({
  onPreviewSkill,
  highlight,
}: {
  onPreviewSkill: (target: SkillPreviewTarget) => void;
  highlight?: string;
}) {
  const q = (highlight ?? "").trim().toLowerCase();
  const [openTypes, setOpenTypes] = useState<Partial<Record<AgentTypeId, boolean>>>({});

  useEffect(() => {
    if (!q) return;
    const next: Partial<Record<AgentTypeId, boolean>> = {};
    for (const typeId of AGENT_TYPE_IDS) {
      if (typeMatchesQuery(typeId, q)) next[typeId] = true;
    }
    // Opening a report also opens the boss so context is visible
    if (
      ORCHESTRATOR_REPORTS.some((id) => typeMatchesQuery(id, q)) ||
      typeMatchesQuery("orchestrator", q)
    ) {
      next.orchestrator = true;
    }
    setOpenTypes((prev) => ({ ...prev, ...next }));
  }, [q]);

  const setOpen = (typeId: AgentTypeId) => (next: boolean) =>
    setOpenTypes((prev) => ({ ...prev, [typeId]: next }));

  return (
    <div className="space-y-3" data-testid="agents-types-orgchart">
      <div className="mx-auto w-full max-w-md">
        <TypeColumn
          typeId="orchestrator"
          open={openTypes.orchestrator === true}
          onOpenChange={setOpen("orchestrator")}
          onPreviewSkill={onPreviewSkill}
          highlight={highlight}
          accent
        />
      </div>

      <div className="mx-auto h-4 w-px bg-border" aria-hidden />
      <p className="text-center text-[11px] text-muted-foreground">Reports to Orchestrator</p>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {ORCHESTRATOR_REPORTS.map((typeId) => (
          <TypeColumn
            key={typeId}
            typeId={typeId}
            open={openTypes[typeId] === true}
            onOpenChange={setOpen(typeId)}
            onPreviewSkill={onPreviewSkill}
            highlight={highlight}
          />
        ))}
      </div>

      <div className="mx-auto h-4 w-px bg-border" aria-hidden />
      <p className="text-center text-[11px] text-muted-foreground">Also under the swarm</p>
      <div className="mx-auto grid w-full max-w-2xl grid-cols-1 gap-4 sm:grid-cols-2">
        {SWARM_PEERS.map((typeId) => (
          <TypeColumn
            key={typeId}
            typeId={typeId}
            open={openTypes[typeId] === true}
            onOpenChange={setOpen(typeId)}
            onPreviewSkill={onPreviewSkill}
            highlight={highlight}
          />
        ))}
      </div>
    </div>
  );
}

function AgentsProposalsInfoPopover() {
  const [advanced, setAdvanced] = useState(false);

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7 shrink-0"
          aria-label="How proposals work"
          data-testid="button-agents-proposals-info"
        >
          <IconInfoCircle className="h-4 w-4 text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-[min(24rem,calc(100vw-2rem))] max-h-[min(28rem,70vh)] overflow-y-auto space-y-2 text-sm text-muted-foreground leading-relaxed"
      >
        <p className="font-medium text-foreground">How proposals work</p>
        <p>
          Suggested entry changes wait for Approve or Reject (preview drafts first). Handoff notes stay
          open when an agent hits a wall — leave them open as a reminder, or Close with a reason (that
          does not change the live site). Needs changes mean not ready to approve — use that for polish;
          Reject only when the idea must not ship.
        </p>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-auto px-0 text-xs text-muted-foreground"
          data-testid="button-agents-proposals-info-advanced"
          onClick={() => setAdvanced((v) => !v)}
        >
          {advanced ? "Hide advanced" : "Read more (advanced)"}
        </Button>
        {advanced ? (
          <div
            className="space-y-1 text-xs text-muted-foreground"
            data-testid="panel-agents-proposals-info-advanced"
          >
            <p>
              Stored in per-site SQLite (data/&lt;site&gt;/app.db). Exact fingerprint blocks clones;
              similar open proposals need confirm_distinct. One open proposal per draft variant.
            </p>
            <p>
              Notes default to no auto-retry on linked issues. Close reasons: wont_fix, fixed_elsewhere,
              tracked_elsewhere, other. Apply/Reject are four-eyes; Close is not. MCP must claim before
              clearing no_auto_retry.
            </p>
            <p>Issue panels only list proposals linked to that issue. This page lists everything.</p>
          </div>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}

function SwarmOrchestratorLogos() {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => {
      setIndex((i) => (i + 1) % ORCHESTRATOR_LOGO_CYCLE.length);
    }, LOGO_INTERVAL_MS);
    return () => window.clearInterval(t);
  }, []);
  const agentId = ORCHESTRATOR_LOGO_CYCLE[index]!;
  return (
    <div
      className="flex flex-wrap items-center gap-x-4 gap-y-2"
      data-testid="swarm-orchestrator-logos"
    >
      <div className="flex min-w-0 items-center gap-3">
        <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-muted">
          <AgentIcon agentId={agentId} size="lg" className="h-7 w-7 transition-opacity duration-300" />
        </div>
        <p className="min-w-0 text-xs text-muted-foreground">{formatAgentLabel(agentId)}</p>
      </div>
      <p className="min-w-0 flex-1 text-xs leading-relaxed text-muted-foreground">
        Run the swarm in any persistent agent app you already use — ChatGPT, Claude, Claude Code, Grok,
        Grok bot, and most other popular labs.
      </p>
    </div>
  );
}

function SkillPreviewDialog({
  skillId,
  type,
  version,
  open,
  onOpenChange,
}: {
  skillId: string;
  type: AgentTypeId;
  version: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { data, isLoading, error } = useQuery<{ markdown: string } | string>({
    queryKey: ["/api/agent-skills", type, skillId, version, "SKILL.md"],
    queryFn: async () => {
      // Production requireStaffSession reads Authorization/X-Debug-Token — cookies alone are not enough.
      const res = await apiFetch(
        `/api/agent-skills/${encodeURIComponent(type)}/${encodeURIComponent(skillId)}/${encodeURIComponent(version)}/SKILL.md`,
        { credentials: "include" },
      );
      if (!res.ok) throw new Error(await res.text());
      return res.text();
    },
    enabled: open,
  });

  const markdown = typeof data === "string" ? data : "";
  const sharedBy = AGENT_INSTANCES.filter((inst) =>
    inst.skillPins.some((pin) => pin.skillId === skillId),
  );
  const sharedCount = sharedBy.length;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[85vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle className="font-mono text-sm">
            {skillId}@{version}
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            {sharedCount === 0
              ? "No agents share this skill yet."
              : sharedCount === 1
                ? "1 agent shares this skill."
                : `${sharedCount} agents share this skill.`}
          </DialogDescription>
        </DialogHeader>
        <div className="overflow-y-auto flex-1 min-h-0 rounded-md border bg-muted/30 p-4">
          {isLoading ? (
            <p className="text-sm text-muted-foreground flex items-center gap-2">
              <IconLoader2 className="h-4 w-4 animate-spin" /> Loading…
            </p>
          ) : error ? (
            <p className="text-sm text-destructive">{(error as Error).message}</p>
          ) : (
            <pre className="text-xs whitespace-pre-wrap font-mono leading-relaxed">{markdown}</pre>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function OrgChartPanel() {
  const [skillQuery, setSkillQuery] = useState("");
  const [preview, setPreview] = useState<SkillPreviewTarget | null>(null);

  return (
    <div className="space-y-6">
      <Card data-testid="panel-agents-orgchart">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 pb-4">
          <div className="flex items-center gap-2">
            <Bot className="h-5 w-5 text-muted-foreground" />
            <CardTitle className="text-base">Agent types &amp; skills</CardTitle>
          </div>
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto sm:justify-end">
            <AgentsHowToRunSwarmSheet />
            <div className="relative w-full sm:w-64">
              <IconSearch className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
              <Input
                placeholder="Filter types or skills…"
                value={skillQuery}
                onChange={(e) => setSkillQuery(e.target.value)}
                className="pl-8"
                data-testid="input-search-agent-skills"
              />
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground leading-relaxed">
              Orchestrator sits above Ideator, Writer, and Reviewer. Auditor and Webmaster sit under the
              swarm as peers. Expand a type for instances and pinned skills — click a skill to preview
              (logged-in only). MCP roles are separate. Draft skills show here for staff but the swarm
              does not download them until they are marked ready; after a skill deploy use Notify
              swarm.
            </p>
            <SwarmOrchestratorLogos />
          </div>
          <TypesOrgChart highlight={skillQuery} onPreviewSkill={setPreview} />
        </CardContent>
      </Card>

      {preview ? (
        <SkillPreviewDialog
          skillId={preview.skillId}
          type={preview.type}
          version={preview.version}
          open={!!preview}
          onOpenChange={(open) => {
            if (!open) setPreview(null);
          }}
        />
      ) : null}
    </div>
  );
}

export default function AgentsOrgChartPage() {
  const [pathname, setLocation] = useLocation();
  const search = useSearch();
  const params = useParams<{ id?: string }>();
  const activeTab = resolveAgentsTab(pathname, search);
  const { data: siteInfo } = useQuery<{ domain: string }>({ queryKey: ["/api/site/info"] });
  const siteLabel = siteInfo?.domain === "4geeks.com" ? "4Geeks.com" : siteInfo?.domain;

  useEffect(() => {
    if (pathname === "/private/agents" || pathname === "/private/agents/") {
      setLocation("/private/agents/orgchart");
    }
  }, [pathname, setLocation]);

  if (!activeTab) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <IconLoader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="max-w-7xl mx-auto px-4 pt-8 pb-24 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3 mb-6">
          <div className="flex items-start gap-4 min-w-0 flex-1">
            <PrivateHistoryBackButton data-testid="button-agents-back" />
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2">
                <Bot className="h-5 w-5 text-muted-foreground" />
                <h1 className="text-2xl font-semibold tracking-tight" data-testid="text-agents-title">
                  Agent Swarm
                </h1>
                {activeTab === "orgchart" ? (
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 shrink-0"
                        aria-label="Read more (advanced)"
                        data-testid="button-agents-advanced-info"
                      >
                        <IconInfoCircle className="h-4 w-4 text-muted-foreground" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent
                      align="start"
                      className="w-80 space-y-2 text-xs text-muted-foreground leading-relaxed"
                    >
                      <p className="font-medium text-foreground text-sm">Read more (advanced)</p>
                      <p>
                        Registry:{" "}
                        <code className="font-mono bg-muted px-1 rounded">shared/agent-types.ts</code>.
                        Skill trees:{" "}
                        <code className="font-mono bg-muted px-1 rounded">
                          agent-skills/&lt;type&gt;/&lt;skill&gt;/vX.Y/
                        </code>
                        .
                      </p>
                      <p>
                        Bots download via{" "}
                        <code className="font-mono bg-muted px-1 rounded">GET /api/agent-skills/…/bundle</code>{" "}
                        with a shared skills-read token (Steward mints on Evals). Pin changes emit{" "}
                        <code className="font-mono bg-muted px-1 rounded">agent_skill_pins_changed</code>{" "}
                        — never tokens in webhook payloads.
                      </p>
                      <p>
                        MCP RBAC roles stay in{" "}
                        <code className="font-mono bg-muted px-1 rounded">
                          shared/agentic-swarm-roles.ts
                        </code>
                        ; there is no hard type↔role link.
                      </p>
                    </PopoverContent>
                  </Popover>
                ) : activeTab === "evals" ? (
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 shrink-0"
                        aria-label="Read more (advanced)"
                        data-testid="button-agents-evals-advanced-info"
                      >
                        <IconInfoCircle className="h-4 w-4 text-muted-foreground" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent
                      align="start"
                      className="w-80 space-y-2 text-xs text-muted-foreground leading-relaxed"
                    >
                      <p className="font-medium text-foreground text-sm">Read more (advanced)</p>
                      <p>
                        Ingest{" "}
                        <code className="font-mono bg-muted px-1 rounded">
                          POST /api/admin/agent-evals/ingest
                        </code>{" "}
                        with eval-ingest Bearer only; duplicate{" "}
                        <code className="font-mono">run_id</code> → 409. Ledger:{" "}
                        <code className="font-mono bg-muted px-1 rounded">data/agent-evals.db</code>.
                      </p>
                      <p>
                        Two machine secrets: skills-read (GET skills) and eval-ingest (POST results).
                        Rows carry <code className="font-mono">site</code> and exact{" "}
                        <code className="font-mono">skill_version</code>.
                      </p>
                    </PopoverContent>
                  </Popover>
                ) : activeTab === "outcomes" ? (
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 shrink-0"
                        aria-label="Read more (advanced)"
                        data-testid="button-agents-outcomes-advanced-info"
                      >
                        <IconInfoCircle className="h-4 w-4 text-muted-foreground" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent
                      align="start"
                      className="w-80 space-y-2 text-xs text-muted-foreground leading-relaxed"
                    >
                      <p className="font-medium text-foreground text-sm">Read more (advanced)</p>
                      <p>
                        The verdict is stored on the proposal with a history of earlier verdicts. Only a
                        Platform Steward can set, change or clear it, from the proposal page.
                      </p>
                      <p>
                        Not reviewed means finished, rejected or withdrawn with no verdict yet. Proposals
                        the system closed on its own (drafts out of date with no activity, the legacy
                        migration) are left out unless someone reviews them.
                      </p>
                      <p>
                        Agents read the same counts in{" "}
                        <code className="font-mono bg-muted px-1 rounded">list_proposals</code> (
                        <code className="font-mono bg-muted px-1 rounded">stats.by_outcome</code>) but
                        cannot set verdicts.
                      </p>
                    </PopoverContent>
                  </Popover>
                ) : activeTab === "rules" ? (
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 shrink-0"
                        aria-label="Read more (advanced)"
                        data-testid="button-agents-rules-advanced-info"
                      >
                        <IconInfoCircle className="h-4 w-4 text-muted-foreground" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent
                      align="start"
                      className="w-80 space-y-2 text-xs text-muted-foreground leading-relaxed"
                    >
                      <p className="font-medium text-foreground text-sm">Read more (advanced)</p>
                      <p>
                        Policy is stored per site in{" "}
                        <code className="font-mono bg-muted px-1 rounded">settings.yml</code> under{" "}
                        <code className="font-mono bg-muted px-1 rounded">proposals:</code>. Only a
                        Platform Steward can save.
                      </p>
                      <p>
                        Who may file or decide is still Security → Roles (
                        <code className="font-mono bg-muted px-1 rounded">proposals_create</code> /{" "}
                        <code className="font-mono bg-muted px-1 rounded">proposals_review</code>
                        ).
                      </p>
                    </PopoverContent>
                  </Popover>
                ) : activeTab === "webhooks" || activeTab === "webhook-logs" ? (
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 shrink-0"
                        aria-label="Read more (advanced)"
                        data-testid="button-agents-webhooks-advanced-info"
                      >
                        <IconInfoCircle className="h-4 w-4 text-muted-foreground" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent
                      align="start"
                      className="w-80 space-y-2 text-xs text-muted-foreground leading-relaxed"
                    >
                      <p className="font-medium text-foreground text-sm">Read more (advanced)</p>
                      <p>
                        Hook config is saved with site content (GitHub) in{" "}
                        <code className="font-mono bg-muted px-1 rounded">event-webhooks.yml</code>.
                      </p>
                      <p>
                        Call history and waiting events stay on this server (site SQLite); history is kept
                        for 48 hours.
                      </p>
                    </PopoverContent>
                  </Popover>
                ) : (
                  <AgentsProposalsInfoPopover />
                )}
              </div>
              <p className="text-sm text-muted-foreground">
                {activeTab === "orgchart" ? (
                  <>
                    Orchestrator leads Ideator, Writer, and Reviewer. Expand a type; click a skill to
                    preview. MCP roles are chosen separately on{" "}
                    <code className="text-xs font-mono bg-muted px-1 rounded">/mcp/role/…</code>.
                  </>
                ) : activeTab === "evals" ? (
                  <>
                    Blinded skill-run results from outside Caxton
                    {siteLabel ? ` (default: ${siteLabel})` : ""}. Outcomes is human proposal review —
                    different.
                  </>
                ) : activeTab === "outcomes" ? (
                  <>
                    How closed proposals{siteLabel ? ` on ${siteLabel}` : ""} turned out, and which still
                    need a verdict.
                  </>
                ) : activeTab === "rules" ? (
                  <>
                    Site policy for withdraw, four-eyes, holds, and claims — not who has which role.
                  </>
                ) : activeTab === "webhooks" ? (
                  <>
                    Notify outside URLs when proposal events fire — every event or every N (max 50).
                    Turning a hook off or changing its URL drops its waiting events. Does not change
                    proposals.
                  </>
                ) : activeTab === "webhook-logs" ? (
                  <>Calls sent to your webhook URLs in the last 48 hours, and whether they worked.</>
                ) : (
                  <>Review and apply agent-suggested entry changes or handoff notes.</>
                )}
              </p>
            </div>
          </div>

          <ToggleButtonBar
            className="shrink-0"
            value={activeTab === "webhook-logs" ? "webhooks" : activeTab}
            onValueChange={(id) => {
              const tab = AGENTS_TABS.find((t) => t.id === id);
              if (!tab) return;
              setLocation(tab.href);
            }}
            listTestId="agents-tablist"
            listClassName="flex"
          >
            {AGENTS_TABS.map(({ id, label, Icon }) => (
              <ToggleButtonBarTrigger
                key={id}
                value={id}
                data-testid={`tab-${id}`}
                className="gap-1.5"
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </ToggleButtonBarTrigger>
            ))}
          </ToggleButtonBar>
        </div>

        <div role="tabpanel">
          {activeTab === "orgchart" && <OrgChartPanel />}
          {activeTab === "proposals" &&
            (params.id ? <ProposalDetailPanel id={params.id} /> : <ProposalListPanel />)}
          {activeTab === "outcomes" &&
            (params.id ? <ProposalDetailPanel id={params.id} /> : <AgentsOutcomesPanel />)}
          {activeTab === "evals" && <AgentsEvalsPanel />}
          {activeTab === "rules" && <AgentsRulesPanel />}
          {activeTab === "webhooks" && <EventWebhooksPanel tab="hooks" />}
          {activeTab === "webhook-logs" && <EventWebhooksPanel tab="logs" />}
        </div>
      </div>
    </div>
  );
}
