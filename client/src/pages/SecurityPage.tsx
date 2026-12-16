import { useEffect, useRef, useState } from "react";
import {
  IconCheck,
  IconChevronDown,
  IconCode,
  IconLoader2,
  IconPlus,
  IconTrash,
  IconDeviceFloppy,
  IconShield,
  IconShieldCheck,
  IconUsers,
  IconPencil,
  IconX,
  IconUserPlus,
  IconUserCheck,
  IconAlertCircle,
  IconKey,
  IconInfoCircle,
  IconSparkles,
  IconRobot,
  IconLock,
} from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import { useLocation, useSearch } from "wouter";
import { Button } from "@/components/ui/button";
import { SettingsShell } from "@/components/settings/SettingsShell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { ContentTypeScopeBar } from "@/components/capabilities/ContentTypeScopeBar";
import { DatabaseScopeBar } from "@/components/capabilities/DatabaseScopeBar";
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
import { useToast } from "@/hooks/use-toast";
import { apiFetch, apiRequest, queryClient } from "@/lib/queryClient";
import { RestoreUserDialog, type RestorableUser } from "@/components/settings/RestoreUserDialog";
import { useDebugAuth, getDebugUserName } from "@/hooks/useDebugAuth";
import {
  CAPABILITY_REGISTRY,
  CONTENT_MUTATE_CAPABILITIES,
  getCapabilityScopeKind,
} from "@shared/capabilities";
import { cn } from "@/lib/utils";
import { AuthTab } from "@/components/settings/AuthTab";

type SecurityTab = "roles" | "users" | "auth" | "captcha";

const SECURITY_TABS: {
  id: SecurityTab;
  href: string;
  label: string;
  Icon: typeof IconShield;
  requiresManage: boolean;
}[] = [
  { id: "roles", href: "/private/security/roles", label: "Staff Roles", Icon: IconShield, requiresManage: true },
  { id: "users", href: "/private/security/users", label: "Staff Users", Icon: IconUsers, requiresManage: true },
  { id: "auth", href: "/private/security/auth", label: "Consumer Auth", Icon: IconUserCheck, requiresManage: false },
  { id: "captcha", href: "/private/security/captcha", label: "Captcha", Icon: IconShieldCheck, requiresManage: false },
];

function resolveSecurityTab(pathname: string): SecurityTab | null {
  if (pathname === "/private/security/roles") return "roles";
  if (pathname === "/private/security/users") return "users";
  if (pathname === "/private/security/auth") return "auth";
  if (pathname === "/private/security/captcha") return "captcha";
  return null;
}

const BUILT_IN_STAFF_ROLE_IDS = new Set([
  "user_admin",
  "platform_steward",
  "platform_ops",
  "metrics_viewer",
  "content_viewer",
  "ads_manager",
]);

function isBuiltInStaffRole(roleId: string): boolean {
  return BUILT_IN_STAFF_ROLE_IDS.has(roleId);
}

function capabilityLabel(name: string): string {
  return CAPABILITY_REGISTRY.find((c) => c.name === name)?.label ?? name;
}

interface CapabilityGrant {
  name: string;
  contentTypes?: string[] | "*";
  databases?: string[] | "*";
}

interface RoleDefinition {
  label: string;
  description?: string;
  capabilities: CapabilityGrant[];
  agentic?: boolean;
}

interface AdminRolesResponse {
  roles: Record<string, RoleDefinition>;
  builtInDescriptionOverrides: Record<string, string>;
}

/** Specific scope entries for a grant, or null when unscoped / all (`*`). */
function getGrantScopeItems(cap: CapabilityGrant): string[] | null {
  const scopeKind = getCapabilityScopeKind(cap.name);
  if (scopeKind === "none") return null;
  const raw = scopeKind === "databases" ? cap.databases : cap.contentTypes;
  if (raw === "*" || raw == null) return null;
  if (Array.isArray(raw)) return raw.length > 0 ? raw : null;
  return null;
}

function isGrantScopedToAll(cap: CapabilityGrant): boolean {
  const scopeKind = getCapabilityScopeKind(cap.name);
  if (scopeKind === "none") return false;
  const raw = scopeKind === "databases" ? cap.databases : cap.contentTypes;
  if (raw === "*" || raw == null) return true;
  if (Array.isArray(raw)) return raw.length === 0;
  return false;
}

/**
 * Capability chip: label only when unscoped/all; long scopes stay collapsed
 * under a +N control so popovers and role cards stay within bounds.
 */
function CapabilityGrantChip({
  cap,
  display,
  mono,
  testIdPrefix,
}: {
  cap: CapabilityGrant;
  display: string;
  mono?: boolean;
  testIdPrefix?: string;
}) {
  const scopeItems = getGrantScopeItems(cap);
  const showAll = isGrantScopedToAll(cap);
  const testId = testIdPrefix ? `${testIdPrefix}-${cap.name}` : undefined;

  if (!scopeItems) {
    return (
      <Badge
        variant="outline"
        className={cn("text-xs font-normal gap-1 max-w-full", mono && "font-mono")}
        data-testid={testId}
      >
        <span className="truncate">{display}</span>
        {showAll && (
          <span className="text-muted-foreground font-mono text-[10px] shrink-0">all</span>
        )}
      </Badge>
    );
  }

  return (
    <details
      className="group min-w-0 max-w-full open:basis-full"
      data-testid={testId}
    >
      <summary className="list-none cursor-pointer inline-flex max-w-full [&::-webkit-details-marker]:hidden">
        <Badge
          variant="outline"
          className={cn(
            "text-xs font-normal gap-1 max-w-full pointer-events-none",
            mono && "font-mono",
          )}
        >
          <span className="truncate">{display}</span>
          <span className="text-muted-foreground font-mono text-[10px] shrink-0">
            +{scopeItems.length}
          </span>
          <IconChevronDown className="h-3 w-3 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
        </Badge>
      </summary>
      <div className="mt-1 flex flex-wrap gap-1">
        {scopeItems.map((item) => (
          <Badge
            key={item}
            variant="secondary"
            className="text-[10px] font-mono font-normal max-w-full"
          >
            <span className="truncate">{item}</span>
          </Badge>
        ))}
      </div>
    </details>
  );
}

/** Compact marker for MCP swarm / agent roles — icon only; click explains. */
function AgentRoleMarker({ roleId }: { roleId: string }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="inline-flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/60 p-0.5 -m-0.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          aria-label="About agent roles"
          data-testid={`badge-agent-role-${roleId}`}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
        >
          <IconRobot className="h-3.5 w-3.5" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-64 space-y-1.5 text-xs text-muted-foreground leading-relaxed"
        onClick={(e) => e.stopPropagation()}
      >
        <p className="font-medium text-foreground text-sm">Agent role</p>
        <p>
          This is an agent role meant to be used in an agent swarm, with several agents collaborating.
        </p>
      </PopoverContent>
    </Popover>
  );
}

/** Clickable role chip: summary of caps/scopes + link to Staff Roles. */
function RoleSummaryBadge({
  roleId,
  rolesData,
}: {
  roleId: string;
  rolesData: Record<string, RoleDefinition> | undefined;
}) {
  const [, setLocation] = useLocation();
  const role = rolesData?.[roleId];
  const label = role?.label || roleId;
  const builtIn = isBuiltInStaffRole(roleId);

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Badge
          variant="secondary"
          className="text-xs gap-1 cursor-pointer"
          role="button"
          tabIndex={0}
          data-testid={`badge-role-summary-${roleId}`}
          aria-label={`Role summary: ${label}`}
        >
          {label}
          {role?.agentic && <AgentRoleMarker roleId={roleId} />}
        </Badge>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 space-y-3" data-testid={`popover-role-summary-${roleId}`}>
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="text-sm font-medium text-foreground">{label}</p>
            <code className="text-[11px] font-mono text-muted-foreground">{roleId}</code>
            {builtIn && (
              <Badge variant="outline" className="text-[10px] gap-1">
                <IconCode className="h-3 w-3" />
                managed by code
              </Badge>
            )}
          </div>
          {role?.description ? (
            <p className="text-xs text-muted-foreground leading-relaxed line-clamp-4">{role.description}</p>
          ) : !role ? (
            <p className="text-xs text-destructive">This role is not in the role list anymore.</p>
          ) : null}
        </div>

        <div className="space-y-1.5">
          <p className="text-xs font-medium text-foreground">Capabilities</p>
          {role && role.capabilities.length > 0 ? (
            <div className="flex flex-wrap gap-1">
              {role.capabilities.map((cap) => (
                <CapabilityGrantChip
                  key={cap.name}
                  cap={cap}
                  display={capabilityLabel(cap.name)}
                  testIdPrefix="chip-role-summary-cap"
                />
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              {role ? "No capabilities assigned" : "Capabilities unavailable"}
            </p>
          )}
        </div>

        <Button
          type="button"
          size="sm"
          variant="secondary"
          className="w-full gap-1.5"
          disabled={!role}
          onClick={() => setLocation(`/private/security/roles?role=${encodeURIComponent(roleId)}`)}
          data-testid={`button-edit-role-from-summary-${roleId}`}
        >
          <IconPencil className="h-3.5 w-3.5" />
          {builtIn ? "View role" : "Edit role"}
        </Button>
      </PopoverContent>
    </Popover>
  );
}

interface UserRecord {
  id?: string;
  username: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  lastLoginAt?: string;
  roles: string[];
  /** Missing ⇒ true (MCP overlay; CMS roles unchanged). */
  mcpReadEnabled?: boolean;
  mcpWriteEnabled?: boolean;
  deletedAt?: string;
  deletedBy?: string;
  /** Local connection-token bootstrap (dev only; not synced to production). */
  connectionTokenOwner?: boolean;
  /** Present when another active record matches this person (delete removes only this copy). */
  duplicate?: {
    survivor: { username: string; displayName: string };
    rolesLost: string[];
  };
}

function normalizeUserMcpAccess(user: UserRecord): { mcpReadEnabled: boolean; mcpWriteEnabled: boolean } {
  const mcpReadEnabled = user.mcpReadEnabled !== false;
  const mcpWriteEnabled = mcpReadEnabled && user.mcpWriteEnabled === true;
  return { mcpReadEnabled, mcpWriteEnabled };
}

interface PendingUserRecord {
  email: string;
  /** Absent on Previously Deleted sign-in attempts. */
  role?: string;
  createdAt: string;
  previouslyDeleted?: {
    username: string;
    staffId: string;
    deletedAt: string;
    deletedBy?: string;
  };
  lastAttemptAt?: string;
}

interface CapabilityFormState {
  enabled: boolean;
  /** Empty string = all content types (`*`). Used when scopeKind is content_types. */
  contentTypes: string;
  /** Empty string = all databases (`*`). Used when scopeKind is databases. */
  databases: string;
}

function emptyCapabilityFormState(): CapabilityFormState {
  return { enabled: false, contentTypes: "", databases: "" };
}

interface RoleFormState {
  id: string;
  label: string;
  description: string;
  capabilities: Record<string, CapabilityFormState>;
}

/** Slugify a role label into a valid role id (`^[a-z][a-z0-9_-]*$`). */
function slugifyRoleId(label: string): string {
  const raw = label
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "");
  if (!raw) return "";
  if (/^[a-z]/.test(raw)) return raw;
  return `r_${raw}`;
}

function isValidRoleIdFormat(id: string): boolean {
  return /^[a-z][a-z0-9_-]*$/.test(id);
}

const CONTENT_MUTATE_SET = new Set<string>(CONTENT_MUTATE_CAPABILITIES);
/** Global caps that should also auto-enable content_view (all types). */
const AUTO_VIEW_GLOBAL = new Set<string>(["edit_redirects"]);

function parseScopeList(raw: string): string[] {
  return raw.split(",").map((s) => s.trim()).filter(Boolean);
}

/** Empty string = all content types. */
function mergeContentTypeScopes(a: string, b: string): string {
  if (!a.trim() || !b.trim()) return "";
  return Array.from(new Set([...parseScopeList(a), ...parseScopeList(b)])).join(", ");
}

function withAutoContentView(
  caps: Record<string, CapabilityFormState>,
  changedName: string,
  nextState: CapabilityFormState,
): Record<string, CapabilityFormState> {
  const updated = { ...caps, [changedName]: nextState };
  if (!nextState.enabled) return updated;

  const isScopedMutate = CONTENT_MUTATE_SET.has(changedName);
  const isEditRedirects = AUTO_VIEW_GLOBAL.has(changedName);
  if (!isScopedMutate && !isEditRedirects) return updated;

  const view = updated.content_view ?? emptyCapabilityFormState();
  const incomingScope = isEditRedirects ? "" : nextState.contentTypes;
  updated.content_view = {
    enabled: true,
    contentTypes: view.enabled
      ? mergeContentTypeScopes(view.contentTypes, incomingScope)
      : incomingScope,
    databases: view.databases,
  };
  return updated;
}

function scopeFieldFromForm(raw: string): string[] | "*" {
  return raw.trim()
    ? (raw.split(",").map((s) => s.trim()).filter(Boolean) as string[])
    : ("*" as "*");
}

function capGrantsFromFormState(map: Record<string, CapabilityFormState>): CapabilityGrant[] {
  return Object.entries(map)
    .filter(([, v]) => v.enabled)
    .map(([name, v]) => {
      const scopeKind = getCapabilityScopeKind(name);
      if (scopeKind === "databases") {
        return { name, databases: scopeFieldFromForm(v.databases) };
      }
      if (scopeKind === "content_types") {
        return { name, contentTypes: scopeFieldFromForm(v.contentTypes) };
      }
      return { name };
    });
}

function capMapFromGrants(grants: CapabilityGrant[]): Record<string, CapabilityFormState> {
  const map: Record<string, CapabilityFormState> = {};
  for (const cap of grants) {
    map[cap.name] = {
      enabled: true,
      contentTypes: Array.isArray(cap.contentTypes) ? cap.contentTypes.join(", ") : "",
      databases: Array.isArray(cap.databases) ? cap.databases.join(", ") : "",
    };
  }
  return map;
}

function CapabilityFields({
  caps,
  onChange,
}: {
  caps: Record<string, CapabilityFormState>;
  onChange: (updated: Record<string, CapabilityFormState>) => void;
}) {
  let previousContentTypeScopedEnabled: string | null = null;

  return (
    <div className="space-y-2 pt-1">
      {CAPABILITY_REGISTRY.map((cap) => {
        const state = caps[cap.name] ?? emptyCapabilityFormState();
        const scopeKind = cap.scopeKind ?? getCapabilityScopeKind(cap.name);
        const isContentTypeScoped = scopeKind === "content_types";
        const isDatabaseScoped = scopeKind === "databases";
        const isScopeable = isContentTypeScoped || isDatabaseScoped;
        const syncFromName =
          isContentTypeScoped && state.enabled ? previousContentTypeScopedEnabled : null;
        if (isContentTypeScoped && state.enabled) {
          previousContentTypeScopedEnabled = cap.name;
        }

        return (
          <div key={cap.name} className="space-y-1">
            <div className="flex items-center gap-2">
              <Checkbox
                id={`cap-${cap.name}`}
                checked={state.enabled}
                onCheckedChange={(checked) =>
                  onChange(
                    withAutoContentView(caps, cap.name, { ...state, enabled: !!checked }),
                  )
                }
                data-testid={`checkbox-cap-${cap.name}`}
              />
              <div className="flex-1 min-w-0">
                <label htmlFor={`cap-${cap.name}`} className="text-xs cursor-pointer">
                  {cap.label}
                </label>
                <p className="text-xs text-muted-foreground leading-tight mt-0.5">
                  {cap.description}
                </p>
              </div>
              {isScopeable && (
                <span className="text-xs text-muted-foreground shrink-0">scopeable</span>
              )}
            </div>
            {isContentTypeScoped && state.enabled && (
              <div className="ml-6">
                <ContentTypeScopeBar
                  value={state.contentTypes}
                  onChange={(v) =>
                    onChange(
                      withAutoContentView(caps, cap.name, { ...state, contentTypes: v }),
                    )
                  }
                  sameAsValue={
                    syncFromName != null
                      ? (caps[syncFromName] ?? emptyCapabilityFormState()).contentTypes
                      : null
                  }
                  testId={`scope-ct-${cap.name}`}
                />
              </div>
            )}
            {isDatabaseScoped && state.enabled && (
              <div className="ml-6 space-y-1.5">
                <p className="text-xs text-muted-foreground">
                  Choose which private databases this role may change rows in. All covers every
                  current and future bank. Does not allow creating databases or rewriting their
                  settings.
                </p>
                <DatabaseScopeBar
                  value={state.databases}
                  onChange={(v) =>
                    onChange(
                      withAutoContentView(caps, cap.name, { ...state, databases: v }),
                    )
                  }
                  testId={`scope-db-${cap.name}`}
                />
                <details className="group">
                  <summary className="text-xs text-muted-foreground cursor-pointer hover:text-foreground list-none flex items-center gap-1">
                    <IconChevronDown className="h-3 w-3 transition-transform group-open:rotate-180" />
                    Read more (advanced)
                  </summary>
                  <div className="mt-1.5 text-xs text-muted-foreground space-y-1.5 pl-4 border-l border-border">
                    <p>
                      Saved as grant field{" "}
                      <code className="font-mono text-[11px]">databases</code> (
                      <code className="font-mono text-[11px]">*</code> or an array of slugs).
                    </p>
                    <p>
                      Distinct from{" "}
                      <code className="font-mono text-[11px]">databases_manage</code>, which
                      covers bank settings, create/patch config, and reindex — not row edits.
                    </p>
                    <p>
                      MCP row tools use this grant (
                      <code className="font-mono text-[11px]">list_database_items</code>,{" "}
                      <code className="font-mono text-[11px]">get_database_item</code>,{" "}
                      <code className="font-mono text-[11px]">add_database_item</code>,{" "}
                      <code className="font-mono text-[11px]">update_database_item</code>,{" "}
                      <code className="font-mono text-[11px]">delete_database_item</code>). Reads
                      may cover any bank; writes require the bank in scope.
                    </p>
                    <p>
                      Read-only browsing without row edits is{" "}
                      <code className="font-mono text-[11px]">databases_view</code> (View
                      databases): list and read any bank, no forced refresh from external
                      sources, and connection settings stay hidden.
                    </p>
                  </div>
                </details>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function RoleAgentDescriptionField({
  description,
  onDescriptionChange,
  onGenerateClick,
  generating,
  inputTestId,
  generateTestId,
  helperExtra,
}: {
  description: string;
  onDescriptionChange: (value: string) => void;
  onGenerateClick: () => void;
  generating: boolean;
  inputTestId: string;
  generateTestId: string;
  helperExtra?: string;
}) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-medium text-muted-foreground">Description for AI agents</label>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-7 w-7 shrink-0"
              disabled={generating}
              onClick={onGenerateClick}
              data-testid={generateTestId}
              aria-label="Generate description for AI agents"
            >
              {generating ? (
                <IconLoader2 className="h-4 w-4 animate-spin" />
              ) : (
                <IconSparkles className="h-4 w-4" />
              )}
            </Button>
          </TooltipTrigger>
          <TooltipContent side="top" className="max-w-xs text-center">
            Draft a short description agents use to pick this MCP connector over similar roles. You can edit before
            saving.
          </TooltipContent>
        </Tooltip>
      </div>
      <Input
        placeholder="SEO only: meta, clusters, redirects. Do not edit page sections or structure."
        value={description}
        onChange={(e) => onDescriptionChange(e.target.value)}
        data-testid={inputTestId}
      />
      <p className="text-xs text-muted-foreground">
        Required. Used for MCP connectors at{" "}
        <code className="font-mono text-[11px] bg-muted px-1 rounded">/mcp/role/…</code>. Agents read this to decide
        which connector to use{helperExtra ? ` — ${helperExtra}` : "."}
      </p>
    </div>
  );
}

function parseApiErrorMessage(message: string, fallback: string): string {
  const jsonMatch = message.match(/\{[\s\S]*\}/);
  if (!jsonMatch) return message || fallback;
  try {
    const parsed = JSON.parse(jsonMatch[0]) as { error?: string };
    return parsed.error?.trim() || message || fallback;
  } catch {
    return message || fallback;
  }
}

function RolesTab() {
  const { toast } = useToast();
  const { isValidated } = useDebugAuth();
  const [, setLocation] = useLocation();
  const searchString = useSearch();
  const { data: rolesResponse, isLoading } = useQuery<AdminRolesResponse>({
    queryKey: ["/api/admin/roles"],
    enabled: isValidated === true,
  });
  const rolesData = rolesResponse?.roles;
  const builtInDescriptionOverrides = rolesResponse?.builtInDescriptionOverrides ?? {};

  const [newRoleForm, setNewRoleForm] = useState<RoleFormState | null>(null);
  /** When true, label changes no longer overwrite the id (user edited id manually). */
  const [newRoleIdTouched, setNewRoleIdTouched] = useState(false);
  const [debouncedNewRoleId, setDebouncedNewRoleId] = useState("");
  const [editingRoleId, setEditingRoleId] = useState<string | null>(null);
  const [editRoleForm, setEditRoleForm] = useState<Omit<RoleFormState, "id"> | null>(null);
  const [deletingRoleId, setDeletingRoleId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [generatingRoleDescription, setGeneratingRoleDescription] = useState(false);
  const [confirmGenerateDescription, setConfirmGenerateDescription] = useState<{
    target: "new" | "edit" | "builtin";
    roleId?: string;
  } | null>(null);
  const [editingBuiltinDescRoleId, setEditingBuiltinDescRoleId] = useState<string | null>(null);
  const [builtinDescForm, setBuiltinDescForm] = useState("");
  const [expandedRoleIds, setExpandedRoleIds] = useState<Set<string>>(() => new Set());
  const focusedRoleFromUrl = useRef<string | null>(null);

  const roles = rolesData
    ? Object.entries(rolesData).filter(([, role]) => !role.agentic)
    : [];

  function setRoleExpanded(roleId: string, open: boolean) {
    setExpandedRoleIds((prev) => {
      const next = new Set(prev);
      if (open) next.add(roleId);
      else next.delete(roleId);
      return next;
    });
  }

  useEffect(() => {
    if (!rolesData) return;
    const roleId = new URLSearchParams(searchString).get("role")?.trim();
    if (!roleId || focusedRoleFromUrl.current === roleId) return;
    const role = rolesData[roleId];
    if (!role) return;
    focusedRoleFromUrl.current = roleId;
    setRoleExpanded(roleId, true);
    if (!isBuiltInStaffRole(roleId) && !role.agentic) {
      setEditingRoleId(roleId);
      setEditRoleForm({
        label: role.label,
        description: role.description || "",
        capabilities: capMapFromGrants(role.capabilities),
      });
      setEditingBuiltinDescRoleId(null);
      setBuiltinDescForm("");
      setNewRoleForm(null);
      setNewRoleIdTouched(false);
    }
    setLocation("/private/security/roles", { replace: true });
    requestAnimationFrame(() => {
      document
        .querySelector(`[data-testid="card-role-${roleId}"]`)
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }, [rolesData, searchString, setLocation]);
  useEffect(() => {
    if (!newRoleForm) {
      setDebouncedNewRoleId("");
      return;
    }
    const id = newRoleForm.id;
    const t = setTimeout(() => setDebouncedNewRoleId(id), 400);
    return () => clearTimeout(t);
  }, [newRoleForm?.id, newRoleForm]);

  const newRoleIdStatus: "empty" | "typing" | "invalid" | "taken" | "available" = (() => {
    if (!newRoleForm) return "empty";
    const id = newRoleForm.id.trim();
    if (!id) return "empty";
    if (id !== debouncedNewRoleId) return "typing";
    if (!isValidRoleIdFormat(id)) return "invalid";
    if (rolesData && id in rolesData) return "taken";
    return "available";
  })();

  function startNewRole() {
    setNewRoleForm({ id: "", label: "", description: "", capabilities: {} });
    setNewRoleIdTouched(false);
    setDebouncedNewRoleId("");
    setEditingRoleId(null);
    setEditRoleForm(null);
    setEditingBuiltinDescRoleId(null);
    setBuiltinDescForm("");
  }

  function startEditBuiltinDescription(roleId: string, role: RoleDefinition) {
    setEditingBuiltinDescRoleId(roleId);
    setBuiltinDescForm(role.description || "");
    setEditingRoleId(null);
    setEditRoleForm(null);
    setNewRoleForm(null);
    setNewRoleIdTouched(false);
  }

  async function saveBuiltinDescription() {
    if (!editingBuiltinDescRoleId) return;
    if (!builtinDescForm.trim()) {
      toast({
        title: "Description for AI agents is required",
        description:
          "Agents use this text to choose which MCP connector (/mcp/role/…) to use and what they should do.",
        variant: "destructive",
      });
      return;
    }
    setSaving(true);
    try {
      const res = await apiRequest(
        "PATCH",
        `/api/admin/roles/${editingBuiltinDescRoleId}/builtin-description`,
        { description: builtinDescForm.trim() },
      );
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to save description");
      }
      queryClient.invalidateQueries({ queryKey: ["/api/admin/roles"] });
      setEditingBuiltinDescRoleId(null);
      setBuiltinDescForm("");
      toast({ title: "MCP description saved" });
    } catch (err: any) {
      toast({
        title: "Failed to save description",
        description: parseApiErrorMessage(err?.message ?? "", "Failed to save description"),
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  }

  async function resetBuiltinDescription(roleId: string) {
    setSaving(true);
    try {
      const res = await apiRequest("PATCH", `/api/admin/roles/${roleId}/builtin-description`, {
        reset: true,
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to reset description");
      }
      const data = await res.json();
      queryClient.invalidateQueries({ queryKey: ["/api/admin/roles"] });
      if (editingBuiltinDescRoleId === roleId) {
        setBuiltinDescForm(typeof data.description === "string" ? data.description : "");
      }
      toast({ title: "Reset to code default" });
    } catch (err: any) {
      toast({
        title: "Failed to reset description",
        description: parseApiErrorMessage(err?.message ?? "", "Failed to reset description"),
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  }

  function startEditRole(roleId: string, role: RoleDefinition) {
    setEditingRoleId(roleId);
    setEditRoleForm({
      label: role.label,
      description: role.description || "",
      capabilities: capMapFromGrants(role.capabilities),
    });
    setNewRoleForm(null);
    setNewRoleIdTouched(false);
    setEditingBuiltinDescRoleId(null);
    setBuiltinDescForm("");
  }

  async function saveNewRole() {
    if (!newRoleForm) return;
    if (!newRoleForm.id || !newRoleForm.label) {
      toast({ title: "Required fields missing", description: "Role ID and label are required", variant: "destructive" });
      return;
    }
    if (!isValidRoleIdFormat(newRoleForm.id)) {
      toast({
        title: "Invalid role ID",
        description: "ID must start with a letter and use only lowercase letters, numbers, hyphens, or underscores.",
        variant: "destructive",
      });
      return;
    }
    if (rolesData && newRoleForm.id in rolesData) {
      toast({
        title: "Role ID already taken",
        description: `A role with id "${newRoleForm.id}" already exists. Choose a different id.`,
        variant: "destructive",
      });
      return;
    }
    if (!newRoleForm.description.trim()) {
      toast({
        title: "Description for AI agents is required",
        description:
          "Agents use this text to choose which MCP connector (/mcp/role/…) to use and what they should do.",
        variant: "destructive",
      });
      return;
    }
    setSaving(true);
    try {
      const res = await apiRequest("POST", "/api/admin/roles", {
        id: newRoleForm.id,
        label: newRoleForm.label,
        description: newRoleForm.description.trim(),
        capabilities: capGrantsFromFormState(newRoleForm.capabilities),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to save role");
      }
      queryClient.invalidateQueries({ queryKey: ["/api/admin/roles"] });
      setNewRoleForm(null);
      setNewRoleIdTouched(false);
      toast({ title: "Role created" });
    } catch (err: any) {
      toast({ title: "Failed to save role", description: err.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  }

  async function saveEditRole() {
    if (!editingRoleId || !editRoleForm) return;
    if (!editRoleForm.label) {
      toast({ title: "Label is required", variant: "destructive" });
      return;
    }
    if (!editRoleForm.description.trim()) {
      toast({
        title: "Description for AI agents is required",
        description:
          "Agents use this text to choose which MCP connector (/mcp/role/…) to use and what they should do.",
        variant: "destructive",
      });
      return;
    }
    setSaving(true);
    try {
      const res = await apiRequest("PUT", `/api/admin/roles/${editingRoleId}`, {
        label: editRoleForm.label,
        description: editRoleForm.description.trim(),
        capabilities: capGrantsFromFormState(editRoleForm.capabilities),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to update role");
      }
      queryClient.invalidateQueries({ queryKey: ["/api/admin/roles"] });
      setEditingRoleId(null);
      setEditRoleForm(null);
      toast({ title: "Role updated" });
    } catch (err: any) {
      toast({ title: "Failed to update role", description: err.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  }

  async function confirmDeleteRole(roleId: string) {
    try {
      const res = await apiRequest("DELETE", `/api/admin/roles/${roleId}`, undefined);
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to delete role");
      }
      queryClient.invalidateQueries({ queryKey: ["/api/admin/roles"] });
      setDeletingRoleId(null);
      toast({ title: "Role deleted" });
    } catch (err: any) {
      setDeletingRoleId(null);
      toast({ title: "Failed to delete role", description: err.message, variant: "destructive" });
    }
  }

  function requestGenerateRoleDescription(target: "new" | "edit", roleId?: string) {
    const form = target === "new" ? newRoleForm : editRoleForm;
    if (!form) return;

    const caps = capGrantsFromFormState(form.capabilities);
    if (caps.length === 0) {
      toast({
        title: "Select at least one capability first",
        variant: "destructive",
      });
      return;
    }

    if (form.description.trim()) {
      setConfirmGenerateDescription({ target, roleId });
      return;
    }

    void runGenerateRoleDescription(target, roleId);
  }

  function requestGenerateBuiltinDescription(roleId: string) {
    const role = rolesData?.[roleId];
    if (!role) return;
    if (builtinDescForm.trim()) {
      setConfirmGenerateDescription({ target: "builtin", roleId });
      return;
    }
    void runGenerateRoleDescription("builtin", roleId);
  }

  async function runGenerateRoleDescription(
    target: "new" | "edit" | "builtin",
    roleId?: string,
  ) {
    let label: string;
    let caps: CapabilityGrant[];

    if (target === "builtin") {
      const role = roleId ? rolesData?.[roleId] : undefined;
      if (!role || !roleId) return;
      label = role.label;
      caps = role.capabilities;
    } else {
      const form = target === "new" ? newRoleForm : editRoleForm;
      if (!form) return;
      caps = capGrantsFromFormState(form.capabilities);
      if (caps.length === 0) return;
      label = form.label.trim();
      if (!label) {
        toast({
          title: "Role label is required",
          description: "Enter a label before generating a description.",
          variant: "destructive",
        });
        return;
      }
    }

    setGeneratingRoleDescription(true);
    try {
      const res = await apiRequest("POST", "/api/ai/generate-role-description", {
        id:
          target === "edit"
            ? roleId
            : target === "builtin"
              ? roleId
              : newRoleForm?.id.trim()
                ? newRoleForm.id.trim()
                : undefined,
        label,
        capabilities: caps,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to generate description");
      }

      if (target === "new" && newRoleForm) {
        setNewRoleForm({ ...newRoleForm, description: data.description });
      } else if (target === "edit" && editRoleForm) {
        setEditRoleForm({ ...editRoleForm, description: data.description });
      } else if (target === "builtin") {
        setBuiltinDescForm(data.description);
      }
      toast({ title: "Description generated" });
    } catch (err: any) {
      toast({
        title: "Failed to generate description",
        description: parseApiErrorMessage(
          err?.message ?? "",
          "Failed to generate description",
        ),
        variant: "destructive",
      });
    } finally {
      setGeneratingRoleDescription(false);
      setConfirmGenerateDescription(null);
    }
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <IconLoader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <>
    <Card>
      <CardContent className="p-card-padding pt-6 space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">
          Define internal staff roles and assign capabilities to them. These are not related to website consumer users.
          MCP agents only see tools the caller&apos;s grants allow. Tick <span className="font-medium">View content</span> for YAML reads;
          enabling an edit cap auto-ticks view (you can uncheck it). After a role change, refresh the MCP server in Cursor.
        </p>
        <Button variant="outline" size="sm" onClick={startNewRole} data-testid="button-new-role">
          <IconPlus className="h-4 w-4 mr-1.5" />
          New role
        </Button>
      </div>

      {newRoleForm && (
        <Card data-testid="card-new-role">
          <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
            <CardTitle className="text-sm font-medium">New role</CardTitle>
            <Button variant="ghost" size="icon" onClick={() => setNewRoleForm(null)}>
              <IconX className="h-4 w-4" />
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground">Label</label>
                <Input
                  placeholder="Content Editor"
                  value={newRoleForm.label}
                  onChange={(e) => {
                    const label = e.target.value;
                    setNewRoleForm((prev) => {
                      if (!prev) return prev;
                      return {
                        ...prev,
                        label,
                        id: newRoleIdTouched ? prev.id : slugifyRoleId(label),
                      };
                    });
                  }}
                  data-testid="input-new-role-label"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground">ID</label>
                <div className="relative">
                  <Input
                    placeholder="content_editor"
                    value={newRoleForm.id}
                    onChange={(e) => {
                      setNewRoleIdTouched(true);
                      setNewRoleForm({
                        ...newRoleForm,
                        id: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ""),
                      });
                    }}
                    className="pr-9"
                    aria-invalid={
                      newRoleIdStatus === "taken" || newRoleIdStatus === "invalid"
                        ? true
                        : undefined
                    }
                    data-testid="input-new-role-id"
                  />
                  <span
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    data-testid="status-new-role-id"
                    aria-live="polite"
                  >
                    {newRoleIdStatus === "typing" && (
                      <IconLoader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                    )}
                    {newRoleIdStatus === "available" && (
                      <IconCheck className="h-4 w-4 text-status-online" />
                    )}
                    {(newRoleIdStatus === "taken" || newRoleIdStatus === "invalid") && (
                      <IconX className="h-4 w-4 text-destructive" />
                    )}
                  </span>
                </div>
                {newRoleIdStatus === "taken" && (
                  <p className="text-xs text-destructive">This role ID is already taken.</p>
                )}
                {newRoleIdStatus === "invalid" && (
                  <p className="text-xs text-destructive">
                    Must start with a letter; use lowercase letters, numbers, hyphens, or underscores.
                  </p>
                )}
              </div>
            </div>
            <RoleAgentDescriptionField
              description={newRoleForm.description}
              onDescriptionChange={(description) => setNewRoleForm({ ...newRoleForm, description })}
              onGenerateClick={() => requestGenerateRoleDescription("new")}
              generating={generatingRoleDescription}
              inputTestId="input-new-role-description"
              generateTestId="button-generate-role-description"
              helperExtra="say what this role should and should not do"
            />
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Capabilities</label>
              <p className="text-xs text-muted-foreground">
                Editors need View content for MCP reads. Ticking any content edit cap enables View content for the same types.
              </p>
              <CapabilityFields
                caps={newRoleForm.capabilities}
                onChange={(updated) => setNewRoleForm({ ...newRoleForm, capabilities: updated })}
              />
            </div>
            <div className="flex justify-end pt-1">
              <Button
                size="sm"
                onClick={saveNewRole}
                disabled={
                  saving ||
                  newRoleIdStatus === "taken" ||
                  newRoleIdStatus === "invalid" ||
                  newRoleIdStatus === "empty" ||
                  newRoleIdStatus === "typing"
                }
                data-testid="button-save-new-role"
              >
                {saving ? <IconLoader2 className="h-4 w-4 mr-1.5 animate-spin" /> : <IconDeviceFloppy className="h-4 w-4 mr-1.5" />}
                Save role
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="space-y-2">
        {roles.length === 0 && !newRoleForm && (
          <p className="text-sm text-muted-foreground text-center py-8">No roles defined yet.</p>
        )}
        {roles.map(([roleId, role]) => {
          const isBuiltIn = isBuiltInStaffRole(roleId);
          const isEditing = editingRoleId === roleId;
          const isEditingBuiltinDesc = editingBuiltinDescRoleId === roleId;
          const isDeleting = deletingRoleId === roleId;
          const hasCustomMcpDescription = Boolean(builtInDescriptionOverrides[roleId]);
          const isExpanded =
            expandedRoleIds.has(roleId) || isEditing || isEditingBuiltinDesc || isDeleting;
          return (
            <Collapsible
              key={roleId}
              open={isExpanded}
              onOpenChange={(open) => {
                if (isEditing || isEditingBuiltinDesc || isDeleting) return;
                setRoleExpanded(roleId, open);
              }}
            >
            <Card data-testid={`card-role-${roleId}`}>
              <CardHeader className="flex flex-row items-center justify-between gap-2 px-card-padding py-3 space-y-0">
                <CollapsibleTrigger asChild>
                  <button
                    type="button"
                    className="flex items-center gap-2 flex-1 min-w-0 text-left rounded-md hover:bg-muted/50 -ml-1 px-1 py-0.5 focus:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                    data-testid={`button-toggle-role-${roleId}`}
                  >
                    <IconChevronDown
                      className={cn(
                        "h-4 w-4 shrink-0 text-muted-foreground transition-transform",
                        isExpanded && "rotate-180",
                      )}
                    />
                    <code className="text-xs font-mono text-muted-foreground shrink-0">{roleId}</code>
                    {isEditing && editRoleForm ? (
                      <Input
                        value={editRoleForm.label}
                        onChange={(e) => setEditRoleForm({ ...editRoleForm, label: e.target.value })}
                        className="text-sm font-medium h-7"
                        data-testid={`input-edit-role-label-${roleId}`}
                        onClick={(e) => e.stopPropagation()}
                        onPointerDown={(e) => e.stopPropagation()}
                      />
                    ) : (
                      <span className="text-sm font-medium truncate">{role.label}</span>
                    )}
                    {isBuiltIn && (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Badge
                            variant="secondary"
                            className="text-xs shrink-0 cursor-default gap-1"
                            data-testid="badge-role-managed-by-code"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <IconCode className="h-3 w-3" />
                            managed by code
                          </Badge>
                        </TooltipTrigger>
                        <TooltipContent side="top" className="max-w-xs text-center">
                          Capabilities and labels sync from code on every server start. MCP descriptions can be customized
                          for agents without changing permissions.
                        </TooltipContent>
                      </Tooltip>
                    )}
                    {isBuiltIn && hasCustomMcpDescription && !isEditingBuiltinDesc && (
                      <Badge variant="outline" className="text-xs shrink-0" data-testid={`badge-custom-mcp-desc-${roleId}`}>
                        custom MCP description
                      </Badge>
                    )}
                  </button>
                </CollapsibleTrigger>
                <div className="flex items-center gap-1 shrink-0">
                  {isBuiltIn && !isEditingBuiltinDesc && !isDeleting && (
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => {
                        setRoleExpanded(roleId, true);
                        startEditBuiltinDescription(roleId, role);
                      }}
                      data-testid={`button-edit-builtin-desc-${roleId}`}
                      aria-label="Edit MCP description"
                    >
                      <IconSparkles className="h-4 w-4 text-muted-foreground" />
                    </Button>
                  )}
                  {!isBuiltIn && !isEditing && !isDeleting && (
                    <>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => {
                          setRoleExpanded(roleId, true);
                          startEditRole(roleId, role);
                        }}
                        data-testid={`button-edit-role-${roleId}`}
                      >
                        <IconPencil className="h-4 w-4 text-muted-foreground" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => {
                          setRoleExpanded(roleId, true);
                          setDeletingRoleId(roleId);
                        }}
                        data-testid={`button-delete-role-${roleId}`}
                      >
                        <IconTrash className="h-4 w-4 text-muted-foreground" />
                      </Button>
                    </>
                  )}
                  {isEditingBuiltinDesc && (
                    <>
                      <Button
                        size="sm"
                        onClick={saveBuiltinDescription}
                        disabled={saving}
                        data-testid={`button-save-builtin-desc-${roleId}`}
                      >
                        {saving ? <IconLoader2 className="h-4 w-4 animate-spin" /> : <IconCheck className="h-4 w-4" />}
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => {
                          setEditingBuiltinDescRoleId(null);
                          setBuiltinDescForm("");
                        }}
                        data-testid={`button-cancel-builtin-desc-${roleId}`}
                      >
                        <IconX className="h-4 w-4" />
                      </Button>
                    </>
                  )}
                  {isEditing && (
                    <>
                      <Button
                        size="sm"
                        onClick={saveEditRole}
                        disabled={saving}
                        data-testid={`button-save-edit-role-${roleId}`}
                      >
                        {saving ? <IconLoader2 className="h-4 w-4 animate-spin" /> : <IconCheck className="h-4 w-4" />}
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => { setEditingRoleId(null); setEditRoleForm(null); }}
                        data-testid={`button-cancel-edit-role-${roleId}`}
                      >
                        <IconX className="h-4 w-4" />
                      </Button>
                    </>
                  )}
                </div>
              </CardHeader>
              <CollapsibleContent>
              <CardContent className="pt-0">
                {isDeleting ? (
                  <div className="flex items-center gap-2 py-1">
                    <span className="text-sm text-muted-foreground flex-1">
                      Delete "{role.label}"? This cannot be undone.
                    </span>
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() => confirmDeleteRole(roleId)}
                      data-testid={`button-confirm-delete-role-${roleId}`}
                    >
                      Delete
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setDeletingRoleId(null)}
                      data-testid={`button-cancel-delete-role-${roleId}`}
                    >
                      Cancel
                    </Button>
                  </div>
                ) : isEditingBuiltinDesc ? (
                  <div className="space-y-3">
                    <RoleAgentDescriptionField
                      description={builtinDescForm}
                      onDescriptionChange={setBuiltinDescForm}
                      onGenerateClick={() => requestGenerateBuiltinDescription(roleId)}
                      generating={generatingRoleDescription}
                      inputTestId={`input-builtin-desc-${roleId}`}
                      generateTestId={`button-generate-builtin-desc-${roleId}`}
                      helperExtra="contrast this connector vs other built-in roles"
                    />
                    {hasCustomMcpDescription && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={saving}
                        onClick={() => void resetBuiltinDescription(roleId)}
                        data-testid={`button-reset-builtin-desc-${roleId}`}
                      >
                        Reset to code default
                      </Button>
                    )}
                  </div>
                ) : isEditing && editRoleForm ? (
                  <div className="space-y-3">
                    <RoleAgentDescriptionField
                      description={editRoleForm.description}
                      onDescriptionChange={(description) =>
                        setEditRoleForm({ ...editRoleForm, description })
                      }
                      onGenerateClick={() => requestGenerateRoleDescription("edit", roleId)}
                      generating={generatingRoleDescription}
                      inputTestId={`input-edit-role-desc-${roleId}`}
                      generateTestId={`button-generate-role-description-${roleId}`}
                    />
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-muted-foreground">Capabilities</label>
                      <p className="text-xs text-muted-foreground">
                        Editors need View content for MCP reads. Ticking any content edit cap enables View content for the same types.
                      </p>
                      <CapabilityFields
                        caps={editRoleForm.capabilities}
                        onChange={(updated) => setEditRoleForm({ ...editRoleForm, capabilities: updated })}
                      />
                    </div>
                  </div>
                ) : (
                  <>
                    {role.description ? (
                      <p className="text-xs text-muted-foreground mb-2">{role.description}</p>
                    ) : (
                      <p className="text-xs text-destructive mb-2">
                        Missing description for AI agents — edit this role before using /mcp/role/{roleId}.
                      </p>
                    )}
                    {isBuiltIn && !isEditingBuiltinDesc && (
                      <p className="text-[11px] text-muted-foreground mb-2">
                        Use the sparkle button to edit the MCP agent description. Capabilities cannot be changed here.
                      </p>
                    )}
                    {roleId === "user_admin" && (
                      <>
                        <p className="text-xs text-muted-foreground mb-2">
                          Manage who can access the CMS. Does not edit content, SEO, or server settings.
                        </p>
                        <details className="mb-2 group">
                          <summary className="text-xs text-muted-foreground cursor-pointer hover:text-foreground list-none flex items-center gap-1">
                            <IconChevronDown className="h-3 w-3 transition-transform group-open:rotate-180" />
                            Read more (advanced)
                          </summary>
                          <div className="mt-2 text-xs text-muted-foreground space-y-1.5 pl-4 border-l border-border">
                            <p>
                              Grants only <code className="font-mono">users_manage</code>. First login auto-assigns
                              this role when no user_admin exists. MCP connector: <code className="font-mono">/mcp/role/user_admin</code>.
                            </p>
                          </div>
                        </details>
                      </>
                    )}
                    {roleId === "platform_steward" && (
                      <>
                        <p className="text-xs text-muted-foreground mb-2">
                          Site health: diagnostics, runtime issues, redirects, SEO settings, A/B testing setup, content
                          type schema, and private database definitions. Can edit rows only in the press mentions
                          database; other databases need Edit database data.
                        </p>
                        <details className="mb-2 group">
                          <summary className="text-xs text-muted-foreground cursor-pointer hover:text-foreground list-none flex items-center gap-1">
                            <IconChevronDown className="h-3 w-3 transition-transform group-open:rotate-180" />
                            Read more (advanced)
                          </summary>
                          <div className="mt-2 text-xs text-muted-foreground space-y-1.5 pl-4 border-l border-border">
                            <p>
                              Private surfaces include Diagnostics, Runtime issues, Redirects, SEO settings tabs, Settings →
                              A/B testing (<code className="font-mono">ab_testing_settings</code>), Component insights,
                              Content Type manage, and Databases settings. MCP connector:{" "}
                              <code className="font-mono">/mcp/role/platform_steward</code> (
                              <code className="font-mono">update_content_type</code>,{" "}
                              <code className="font-mono">create_or_update_database</code>,{" "}
                              <code className="font-mono">reindex_database</code>, and item CRUD tools scoped to{" "}
                              <code className="font-mono">press_mentions</code> via{" "}
                              <code className="font-mono">databases_edit_data</code>).
                            </p>
                          </div>
                        </details>
                      </>
                    )}
                    {roleId === "platform_ops" && (
                      <>
                        <p className="text-xs text-muted-foreground mb-2">
                          Infrastructure: sites.yml, new sites, Sidequest restart and dashboard, plus process Error
                          Log triage (view and ignore noise).
                        </p>
                        <details className="mb-2 group">
                          <summary className="text-xs text-muted-foreground cursor-pointer hover:text-foreground list-none flex items-center gap-1">
                            <IconChevronDown className="h-3 w-3 transition-transform group-open:rotate-180" />
                            Read more (advanced)
                          </summary>
                          <div className="mt-2 text-xs text-muted-foreground space-y-1.5 pl-4 border-l border-border">
                            <p>
                              Grants <code className="font-mono">metrics_view</code>,{" "}
                              <code className="font-mono">errors_manage</code>,{" "}
                              <code className="font-mono">sites_manage</code>,{" "}
                              <code className="font-mono">worker_manage</code>, and{" "}
                              <code className="font-mono">migrations_run</code>. Prod Sidequest restart signals the
                              worker PID; the process supervisor (pm2) relaunches it (docs/vps.md). MCP:{" "}
                              <code className="font-mono">/mcp/role/platform_ops</code>.
                            </p>
                          </div>
                        </details>
                      </>
                    )}
                    {roleId === "content_viewer" && (
                      <>
                        <p className="text-xs text-muted-foreground mb-2">
                          MCP-only YAML reads (entries, type contracts, component schemas, playbooks). No writes,
                          no diagnostics jobs, no FAQ database.
                        </p>
                        <details className="mb-2 group">
                          <summary className="text-xs text-muted-foreground cursor-pointer hover:text-foreground list-none flex items-center gap-1">
                            <IconChevronDown className="h-3 w-3 transition-transform group-open:rotate-180" />
                            Read more (advanced)
                          </summary>
                          <div className="mt-2 text-xs text-muted-foreground space-y-1.5 pl-4 border-l border-border">
                            <p>
                              Grants only <code className="font-mono">content_view</code> (all content types).
                              MCP <code className="font-mono">tools/list</code> is filtered in production from this grant.
                            </p>
                            <p>
                              Does not include <code className="font-mono">seo_edit</code>,{" "}
                              <code className="font-mono">edit_redirects</code>, FAQ item CRUD,
                              or starting diagnostics jobs. After assigning this role, refresh the MCP server in Cursor.
                            </p>
                            <p>
                              Defined in <code className="font-mono">shared/capabilities.ts</code> and{" "}
                              <code className="font-mono">server/user-store.ts</code>. Catalog map:{" "}
                              <code className="font-mono">shared/mcp-tool-catalog.ts</code>.
                            </p>
                          </div>
                        </details>
                      </>
                    )}
                    {roleId === "metrics_viewer" && (
                      <details className="mb-2 group">
                        <summary className="text-xs text-muted-foreground cursor-pointer hover:text-foreground list-none flex items-center gap-1">
                          <IconChevronDown className="h-3 w-3 transition-transform group-open:rotate-180" />
                          Read more (advanced)
                        </summary>
                        <div className="mt-2 text-xs text-muted-foreground space-y-1.5 pl-4 border-l border-border">
                          <p>
                            Grants only <code className="font-mono">metrics_view</code> — read diagnostics,
                            component insights, error log, conversions, and tracking.
                          </p>
                          <p>
                            Does not allow starting diagnostics jobs, rebuilding insights, applying fixers,
                            or saving tracking/conversion settings.
                          </p>
                          <p>
                            Defined in <code className="font-mono">shared/capabilities.ts</code> and synced from{" "}
                            <code className="font-mono">server/user-store.ts</code> on every server start.
                          </p>
                        </div>
                      </details>
                    )}
                    {roleId === "ads_manager" && (
                      <>
                        <p className="text-xs text-muted-foreground mb-2">
                          For paid-ads staff: see ads diagnostics, manage ad connections and syncs, and fix ad
                          tracking in Meta. Cannot change cookie consent or edit site content.
                        </p>
                        <details className="mb-2 group">
                          <summary className="text-xs text-muted-foreground cursor-pointer hover:text-foreground list-none flex items-center gap-1">
                            <IconChevronDown className="h-3 w-3 transition-transform group-open:rotate-180" />
                            Read more (advanced)
                          </summary>
                          <div className="mt-2 text-xs text-muted-foreground space-y-1.5 pl-4 border-l border-border">
                            <p>
                              Grants <code className="font-mono">metrics_view</code>,{" "}
                              <code className="font-mono">content_view</code> (all types),{" "}
                              <code className="font-mono">ads_settings</code>,{" "}
                              <code className="font-mono">ads_edit</code>, and{" "}
                              <code className="font-mono">proposals_create</code>.
                            </p>
                            <p>
                              <code className="font-mono">ads_edit</code> powers the Fix via Meta button in
                              Diagnostics → Ads. It works from the staff UI only; MCP agents on{" "}
                              <code className="font-mono">/mcp/role/ads_manager</code> cannot edit live ads.
                            </p>
                            <p>
                              Does not include <code className="font-mono">consent_settings</code>, SEO, redirects, or
                              content writes. Defined in <code className="font-mono">shared/capabilities.ts</code> and{" "}
                              <code className="font-mono">server/user-store.ts</code>.
                            </p>
                          </div>
                        </details>
                      </>
                    )}
                    <div className="flex flex-wrap gap-1">
                      {role.capabilities.map((cap) => (
                        <CapabilityGrantChip
                          key={cap.name}
                          cap={cap}
                          display={cap.name}
                          mono
                          testIdPrefix={`chip-role-card-cap-${roleId}`}
                        />
                      ))}
                      {role.capabilities.length === 0 && (
                        <span className="text-xs text-muted-foreground">No capabilities assigned</span>
                      )}
                    </div>
                  </>
                )}
              </CardContent>
              </CollapsibleContent>
            </Card>
            </Collapsible>
          );
        })}
      </div>
      </CardContent>
      </Card>

      <AlertDialog
        open={!!confirmGenerateDescription}
        onOpenChange={(open) => !open && setConfirmGenerateDescription(null)}
      >
        <AlertDialogContent data-testid="dialog-replace-role-description">
          <AlertDialogHeader>
            <AlertDialogTitle>Replace description?</AlertDialogTitle>
            <AlertDialogDescription>
              Generated text will overwrite the current description. You can still edit before saving the role.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={generatingRoleDescription}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={generatingRoleDescription}
              onClick={(e) => {
                e.preventDefault();
                if (confirmGenerateDescription) {
                  void runGenerateRoleDescription(
                    confirmGenerateDescription.target,
                    confirmGenerateDescription.roleId,
                  );
                }
              }}
            >
              {generatingRoleDescription ? (
                <>
                  <IconLoader2 className="h-4 w-4 mr-2 animate-spin" />
                  Generating…
                </>
              ) : (
                "Replace"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function UsersTab() {
  const { toast } = useToast();
  const { isValidated } = useDebugAuth();
  const { data: users, isLoading: usersLoading } = useQuery<UserRecord[]>({
    queryKey: ["/api/admin/users"],
    enabled: isValidated === true,
  });
  const { data: pendingUsers, isLoading: pendingLoading } = useQuery<PendingUserRecord[]>({
    queryKey: ["/api/admin/pending-users"],
    enabled: isValidated === true,
  });
  const { data: deletedUsers } = useQuery<UserRecord[]>({
    queryKey: ["/api/admin/users/deleted"],
    enabled: isValidated === true,
  });
  const { data: rolesResponse } = useQuery<AdminRolesResponse>({
    queryKey: ["/api/admin/roles"],
    enabled: isValidated === true,
  });
  const rolesData = rolesResponse?.roles;

  const [editingUser, setEditingUser] = useState<string | null>(null);
  const [editingUsername, setEditingUsername] = useState<string>("");
  const [userRoles, setUserRoles] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const [showAddForm, setShowAddForm] = useState(false);
  const [newEmail, setNewEmail] = useState("");
  const [newRole, setNewRole] = useState("");
  const [addingSaving, setAddingSaving] = useState(false);

  const [deletingPendingEmail, setDeletingPendingEmail] = useState<string | null>(null);
  const [assigningEmail, setAssigningEmail] = useState<string | null>(null);
  const [assignTargetUsername, setAssignTargetUsername] = useState("");
  const [assignSaving, setAssignSaving] = useState(false);
  const [mcpAccessSaving, setMcpAccessSaving] = useState<string | null>(null);
  const [deletingUser, setDeletingUser] = useState<string | null>(null);
  const [deleteUserSaving, setDeleteUserSaving] = useState(false);
  const [restoreTarget, setRestoreTarget] = useState<{ user: RestorableUser; intro?: string } | null>(null);

  const allRoles = rolesData ? Object.entries(rolesData) : [];
  const allUsers = users ?? [];
  const archivedUsers = deletedUsers ?? [];

  function roleLabel(roleId: string): string {
    return rolesData?.[roleId]?.label ?? roleId;
  }

  async function handleDeleteUser(user: UserRecord) {
    setDeleteUserSaving(true);
    try {
      const res = await apiFetch(`/api/admin/users/${encodeURIComponent(user.username)}`, {
        method: "DELETE",
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "Failed to delete user");
      queryClient.invalidateQueries({ queryKey: ["/api/admin/users"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/users/deleted"] });
      setDeletingUser(null);
      const name = [user.firstName, user.lastName].filter(Boolean).join(" ") || user.username;
      if (body.agentsDisconnected === false) {
        toast({
          title: "User deleted",
          description:
            "Connected agents couldn't be disconnected right now. They can't do anything because the user has no access.",
        });
      } else if (body.mode === "duplicate_removed") {
        toast({
          title: "Duplicate removed",
          description: `${name} was removed. ${body.survivor?.displayName ?? "The other copy"} keeps its access.`,
        });
      } else {
        toast({ title: "User deleted", description: `${name} was removed and signed out.` });
      }
    } catch (err: any) {
      toast({ title: "Failed to delete user", description: err.message, variant: "destructive" });
    } finally {
      setDeleteUserSaving(false);
    }
  }

  function startEditRoles(user: UserRecord) {
    setEditingUser(user.username);
    setEditingUsername(user.username);
    setUserRoles([...user.roles]);
  }

  async function saveMcpAccess(
    username: string,
    flags: { mcpReadEnabled?: boolean; mcpWriteEnabled?: boolean },
  ) {
    setMcpAccessSaving(username);
    try {
      const res = await apiRequest("PUT", `/api/admin/users/${encodeURIComponent(username)}/mcp-access`, flags);
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to update MCP access");
      }
      queryClient.invalidateQueries({ queryKey: ["/api/admin/users"] });
      toast({ title: "MCP access updated" });
    } catch (err: any) {
      toast({ title: "Failed to update MCP access", description: err.message, variant: "destructive" });
    } finally {
      setMcpAccessSaving(null);
    }
  }

  async function saveUserRoles(originalUsername: string) {
    const trimmedUsername = editingUsername.trim();
    if (!trimmedUsername) {
      toast({ title: "Username cannot be empty", variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      let activeUsername = originalUsername;
      if (trimmedUsername !== originalUsername) {
        const renameRes = await apiRequest("PATCH", `/api/admin/users/${originalUsername}`, { username: trimmedUsername });
        if (!renameRes.ok) {
          const err = await renameRes.json();
          throw new Error(err.error || "Failed to rename user");
        }
        activeUsername = trimmedUsername;
      }
      const rolesRes = await apiRequest("PUT", `/api/admin/users/${activeUsername}/roles`, { roles: userRoles });
      if (!rolesRes.ok) {
        const err = await rolesRes.json();
        throw new Error(err.error || "Failed to update roles");
      }
      queryClient.invalidateQueries({ queryKey: ["/api/admin/users"] });
      setEditingUser(null);
      toast({ title: "User updated" });
    } catch (err: any) {
      toast({ title: "Failed to update user", description: err.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  }

  async function handleAddPendingUser() {
    if (!newEmail.trim() || !newRole) {
      toast({ title: "Email and role are required", variant: "destructive" });
      return;
    }
    setAddingSaving(true);
    try {
      const res = await apiFetch("/api/admin/pending-users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: newEmail.trim(), role: newRole }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        if (err.code === "user_previously_deleted" && err.user) {
          setRestoreTarget({
            user: err.user,
            intro: "This person previously existed. Restore their original account instead of adding them again.",
          });
          return;
        }
        if (err.code === "user_exists") {
          toast({ title: "Already a staff user", description: err.error, variant: "destructive" });
          return;
        }
        throw new Error(err.error || "Failed to add user");
      }
      queryClient.invalidateQueries({ queryKey: ["/api/admin/pending-users"] });
      setShowAddForm(false);
      setNewEmail("");
      setNewRole("");
      toast({ title: "User pre-registered", description: `${newEmail.trim()} will receive the role on next login.` });
    } catch (err: any) {
      toast({ title: "Failed to add user", description: err.message, variant: "destructive" });
    } finally {
      setAddingSaving(false);
    }
  }

  async function handleDeletePending(email: string) {
    try {
      const res = await apiRequest("DELETE", `/api/admin/pending-users/${encodeURIComponent(email)}`, undefined);
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to remove pending user");
      }
      queryClient.invalidateQueries({ queryKey: ["/api/admin/pending-users"] });
      setDeletingPendingEmail(null);
      toast({ title: "Pending user removed" });
    } catch (err: any) {
      setDeletingPendingEmail(null);
      toast({ title: "Failed to remove", description: err.message, variant: "destructive" });
    }
  }

  async function handleAssignPending() {
    if (!assigningEmail || !assignTargetUsername) return;
    setAssignSaving(true);
    try {
      const res = await apiRequest("POST", `/api/admin/pending-users/${encodeURIComponent(assigningEmail)}/assign`, { username: assignTargetUsername });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to assign");
      }
      queryClient.invalidateQueries({ queryKey: ["/api/admin/pending-users"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/users"] });
      setAssigningEmail(null);
      setAssignTargetUsername("");
      toast({ title: "Role assigned", description: `User "${assignTargetUsername}" has been granted the role.` });
    } catch (err: any) {
      toast({ title: "Failed to assign", description: err.message, variant: "destructive" });
    } finally {
      setAssignSaving(false);
    }
  }

  if (usersLoading || pendingLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <IconLoader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const pending = pendingUsers ?? [];

  return (
    <Card>
      <CardContent className="p-card-padding pt-6 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          Manage staff users and pre-register people by email before they log in. These are internal staff accounts only — they have no relation to your real web consumer users.
        </p>
        <Button variant="outline" size="sm" onClick={() => { setShowAddForm(true); setAssigningEmail(null); setDeletingPendingEmail(null); }} data-testid="button-add-user">
          <IconUserPlus className="h-4 w-4 mr-1.5" />
          Add User
        </Button>
      </div>

      {showAddForm && (
        <Card data-testid="card-add-pending-user">
          <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
            <CardTitle className="text-sm font-medium">Pre-register user</CardTitle>
            <Button variant="ghost" size="icon" onClick={() => setShowAddForm(false)}>
              <IconX className="h-4 w-4" />
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="rounded-md border bg-muted/50 px-3 py-2.5 text-xs text-muted-foreground space-y-1">
              <p><span className="font-medium text-foreground">No email will be sent.</span> The user receives no notification of this entry.</p>
              <p>Access is granted automatically when they log in via Breathecode and their account email matches the one entered here.</p>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Email address</label>
              <Input
                type="email"
                placeholder="user@example.com"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") handleAddPendingUser(); }}
                data-testid="input-pending-email"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Role</label>
              <select
                className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                value={newRole}
                onChange={(e) => setNewRole(e.target.value)}
                data-testid="select-pending-role"
              >
                <option value="">Select a role…</option>
                {allRoles.map(([roleId, role]) => (
                  <option key={roleId} value={roleId}>
                    {role.label}
                    {role.agentic ? " (Agent)" : ""}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex justify-end pt-1">
              <Button size="sm" onClick={handleAddPendingUser} disabled={addingSaving} data-testid="button-save-pending-user">
                {addingSaving ? <IconLoader2 className="h-4 w-4 mr-1.5 animate-spin" /> : <IconDeviceFloppy className="h-4 w-4 mr-1.5" />}
                Save
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {pending.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Pending</p>
          {pending.map((p) => {
            const isDeleting = deletingPendingEmail === p.email;
            const isAssigning = assigningEmail === p.email;
            if (p.previouslyDeleted) {
              const info = p.previouslyDeleted;
              const archived = archivedUsers.find((u) => u.username === info.username);
              const restorable: RestorableUser = {
                username: info.username,
                staffId: info.staffId,
                email: archived?.email ?? p.email,
                firstName: archived?.firstName,
                lastName: archived?.lastName,
                deletedAt: info.deletedAt,
                deletedBy: info.deletedBy,
              };
              return (
                <Card key={p.email} data-testid={`card-pending-${p.email}`}>
                  <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
                    <div className="space-y-0.5 flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-medium truncate">{p.email}</span>
                        <Popover>
                          <PopoverTrigger asChild>
                            <button
                              type="button"
                              className="shrink-0 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              data-testid={`badge-previously-deleted-${p.email}`}
                            >
                              <Badge
                                variant="outline"
                                className="text-[10px] gap-1 font-medium text-amber-700 dark:text-amber-400 border-amber-500/40 cursor-pointer"
                              >
                                <IconInfoCircle className="h-3 w-3" aria-hidden />
                                Previously Deleted User
                              </Badge>
                            </button>
                          </PopoverTrigger>
                          <PopoverContent align="start" className="w-80 text-xs text-muted-foreground leading-relaxed">
                            <p className="font-medium text-foreground text-sm mb-1.5">Previously deleted user</p>
                            <p>
                              Deleted on {new Date(info.deletedAt).toLocaleDateString()}
                              {info.deletedBy ? ` by ${info.deletedBy}` : ""}. They tried to sign in again
                              {p.lastAttemptAt ? ` (last tried ${new Date(p.lastAttemptAt).toLocaleString()})` : ""}{" "}
                              and can't access anything until you restore them and pick a role. Restoring brings
                              back their original account, so their history stays linked.
                            </p>
                          </PopoverContent>
                        </Popover>
                      </div>
                      {p.lastAttemptAt && (
                        <p className="text-xs text-muted-foreground">
                          Last tried {new Date(p.lastAttemptAt).toLocaleString()}
                        </p>
                      )}
                    </div>
                    {!isDeleting && (
                      <div className="flex items-center gap-1 shrink-0">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setRestoreTarget({ user: restorable })}
                          data-testid={`button-restore-pending-${p.email}`}
                        >
                          Restore
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          title="Dismiss"
                          onClick={() => { setDeletingPendingEmail(p.email); setAssigningEmail(null); }}
                          data-testid={`button-delete-pending-${p.email}`}
                        >
                          <IconX className="h-4 w-4 text-muted-foreground" />
                        </Button>
                      </div>
                    )}
                  </CardHeader>
                  {isDeleting && (
                    <CardContent className="pt-0">
                      <div className="flex items-center gap-2 py-1">
                        <span className="text-sm text-muted-foreground flex-1">
                          Dismiss? It comes back if they try to sign in again.
                        </span>
                        <Button size="sm" variant="destructive" onClick={() => handleDeletePending(p.email)} data-testid={`button-confirm-delete-pending-${p.email}`}>Dismiss</Button>
                        <Button size="sm" variant="ghost" onClick={() => setDeletingPendingEmail(null)} data-testid={`button-cancel-delete-pending-${p.email}`}>Cancel</Button>
                      </div>
                    </CardContent>
                  )}
                </Card>
              );
            }
            return (
              <Card key={p.email} data-testid={`card-pending-${p.email}`}>
                <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
                  <div className="space-y-0.5 flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-medium truncate">{p.email}</span>
                      <Badge variant="outline" className="text-xs shrink-0">Pending</Badge>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs text-muted-foreground">Role:</span>
                      {p.role && <RoleSummaryBadge roleId={p.role} rolesData={rolesData} />}
                    </div>
                  </div>
                  {!isDeleting && !isAssigning && (
                    <div className="flex items-center gap-1 shrink-0">
                      <Button
                        variant="ghost"
                        size="icon"
                        title="Assign to existing user"
                        onClick={() => { setAssigningEmail(p.email); setAssignTargetUsername(""); setDeletingPendingEmail(null); }}
                        data-testid={`button-assign-pending-${p.email}`}
                      >
                        <IconUserCheck className="h-4 w-4 text-muted-foreground" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => { setDeletingPendingEmail(p.email); setAssigningEmail(null); }}
                        data-testid={`button-delete-pending-${p.email}`}
                      >
                        <IconTrash className="h-4 w-4 text-muted-foreground" />
                      </Button>
                    </div>
                  )}
                </CardHeader>
                {(isDeleting || isAssigning) && (
                  <CardContent className="pt-0">
                    {isDeleting && (
                      <div className="flex items-center gap-2 py-1">
                        <span className="text-sm text-muted-foreground flex-1">Remove this pending entry?</span>
                        <Button size="sm" variant="destructive" onClick={() => handleDeletePending(p.email)} data-testid={`button-confirm-delete-pending-${p.email}`}>Remove</Button>
                        <Button size="sm" variant="ghost" onClick={() => setDeletingPendingEmail(null)} data-testid={`button-cancel-delete-pending-${p.email}`}>Cancel</Button>
                      </div>
                    )}
                    {isAssigning && (
                      <div className="space-y-2 py-1">
                        <p className="text-xs text-muted-foreground">Assign this pre-registration to an existing user, bypassing the email match.</p>
                        <div className="flex items-center gap-2">
                          <select
                            className="flex-1 rounded-md border bg-background px-3 py-2 text-sm"
                            value={assignTargetUsername}
                            onChange={(e) => setAssignTargetUsername(e.target.value)}
                            data-testid={`select-assign-user-${p.email}`}
                          >
                            <option value="">Select a user…</option>
                            {allUsers.map((u) => (
                              <option key={u.username} value={u.username}>
                                {[u.firstName, u.lastName].filter(Boolean).join(" ") || u.username} ({u.username})
                              </option>
                            ))}
                          </select>
                          <Button size="sm" onClick={handleAssignPending} disabled={!assignTargetUsername || assignSaving} data-testid={`button-confirm-assign-${p.email}`}>
                            {assignSaving ? <IconLoader2 className="h-4 w-4 animate-spin" /> : <IconCheck className="h-4 w-4" />}
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => setAssigningEmail(null)} data-testid={`button-cancel-assign-${p.email}`}>
                            <IconX className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    )}
                  </CardContent>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {allUsers.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center gap-1.5">
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
              Active Users
            </p>
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-6 w-6 shrink-0"
                  aria-label="About MCP access toggles"
                  data-testid="button-active-users-mcp-info"
                >
                  <IconInfoCircle className="h-3.5 w-3.5 text-muted-foreground" />
                </Button>
              </PopoverTrigger>
              <PopoverContent
                align="start"
                className="w-80 space-y-2 text-xs text-muted-foreground leading-relaxed"
              >
                <p className="font-medium text-foreground text-sm">MCP access on each user</p>
                <p>
                  MCP read lets agents look up and explain content. MCP write lets agents change
                  content directly (drafts and live). When write is off, agents may only file and
                  update proposals — someone with write on, or the Proposals screen, applies them.
                  These toggles do not change what the person can do in the CMS.
                </p>
                <details className="group">
                  <summary className="cursor-pointer text-xs text-muted-foreground hover:text-foreground list-none flex items-center gap-1">
                    Read more (advanced)
                    <IconChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" />
                  </summary>
                  <div className="pt-2 space-y-1.5">
                    <p>
                      Write-off keeps MCP propose-only capabilities:{" "}
                      <code className="font-mono text-[11px]">content_view</code>,{" "}
                      <code className="font-mono text-[11px]">metrics_view</code>,{" "}
                      <code className="font-mono text-[11px]">read_redirects</code>,{" "}
                      <code className="font-mono text-[11px]">proposals_create</code>. Direct edit
                      tools and <code className="font-mono text-[11px]">proposals_review</code>{" "}
                      (apply/reject) are stripped — including draft freestyle.
                    </p>
                    <p>
                      Enforced on MCP requests via the server secret; CMS login and roles are unchanged.
                      Missing read defaults on; missing write defaults off (freestyle is an allowlist).
                    </p>
                  </div>
                </details>
              </PopoverContent>
            </Popover>
          </div>
          {allUsers.map((user) => {
            const { mcpReadEnabled, mcpWriteEnabled } = normalizeUserMcpAccess(user);
            const mcpBusy = mcpAccessSaving === user.username;
            const assignedRoleIds =
              editingUser === user.username ? userRoles : user.roles;
            let hasHumanRole = false;
            let hasAgentRole = false;
            for (const roleId of assignedRoleIds) {
              const role = rolesData?.[roleId];
              if (!role) continue;
              if (role.agentic) hasAgentRole = true;
              else hasHumanRole = true;
            }
            const displayName = [user.firstName, user.lastName].filter(Boolean).join(" ");
            const emailNorm = user.email?.trim().toLowerCase() ?? "";
            const usernameIsEmail =
              Boolean(emailNorm) && user.username.toLowerCase() === emailNorm;
            const isSelf = user.username === getDebugUserName();
            return (
            <Card key={user.username} data-testid={`card-user-${user.username}`}>
              <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-medium">
                      {displayName || user.username}
                    </span>
                    {displayName && !usernameIsEmail && (
                      <code className="text-xs font-mono text-muted-foreground">{user.username}</code>
                    )}
                    {!hasHumanRole && (
                      <Badge
                        variant="outline"
                        className="text-[10px] gap-1 font-medium text-amber-700 dark:text-amber-400 border-amber-500/40"
                        data-testid={`badge-no-human-roles-${user.username}`}
                      >
                        <IconAlertCircle className="h-3 w-3" aria-hidden />
                        No human roles assigned
                      </Badge>
                    )}
                    {!hasAgentRole && (
                      <Badge
                        variant="outline"
                        className="text-[10px] gap-1 font-medium text-amber-700 dark:text-amber-400 border-amber-500/40"
                        data-testid={`badge-no-agent-roles-${user.username}`}
                      >
                        <IconAlertCircle className="h-3 w-3" aria-hidden />
                        No agent roles assigned
                      </Badge>
                    )}
                    {!mcpReadEnabled && (
                      <Badge variant="outline" className="text-xs" data-testid={`badge-mcp-off-${user.username}`}>
                        MCP off
                      </Badge>
                    )}
                    {mcpReadEnabled && !mcpWriteEnabled && (
                      <Badge variant="secondary" className="text-xs" data-testid={`badge-mcp-propose-only-${user.username}`}>
                        MCP propose only
                      </Badge>
                    )}
                    {user.connectionTokenOwner && (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Badge
                            variant="outline"
                            className="text-[10px] gap-1 font-medium text-sky-700 dark:text-sky-400 border-sky-500/40"
                            data-testid={`badge-local-bootstrap-${user.username}`}
                          >
                            <IconAlertCircle className="h-3 w-3" aria-hidden />
                            Local bootstrap
                          </Badge>
                        </TooltipTrigger>
                        <TooltipContent className="max-w-xs text-xs space-y-1.5">
                          <p>
                            This identity is for local connection-token sign-in only (`npx caxton-cms token`).
                            It is not synced to production. Grant Database Manager / Edit database data here when
                            you use that token — not on your Gmail staff card.
                          </p>
                          <p className="text-muted-foreground">
                            Advanced: `.local/connection-owner`, flag `connectionTokenOwner`, stripped from GCS.
                            Read more:{" "}
                            <a
                              href="https://caxton.alesanchezr.com/advanced/connection-tokens"
                              target="_blank"
                              rel="noreferrer"
                              className="underline underline-offset-2"
                            >
                              Connection tokens
                            </a>
                          </p>
                        </TooltipContent>
                      </Tooltip>
                    )}
                    {user.duplicate && (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Badge
                            variant="outline"
                            className="text-[10px] gap-1 font-medium text-amber-700 dark:text-amber-400 border-amber-500/40"
                            data-testid={`badge-duplicate-${user.username}`}
                          >
                            <IconAlertCircle className="h-3 w-3" aria-hidden />
                            Duplicate
                          </Badge>
                        </TooltipTrigger>
                        <TooltipContent className="max-w-xs text-xs">
                          Same person as {user.duplicate.survivor.displayName} ({user.duplicate.survivor.username}).
                          Deleting removes only this copy.
                        </TooltipContent>
                      </Tooltip>
                    )}
                  </div>
                  {user.email && !( !displayName && usernameIsEmail) && (
                    <p className="text-xs text-muted-foreground">{user.email}</p>
                  )}
                </div>
                {editingUser === user.username ? (
                  <div className="flex items-center gap-1">
                    <Button
                      size="sm"
                      onClick={() => saveUserRoles(user.username)}
                      disabled={saving}
                      data-testid={`button-save-user-roles-${user.username}`}
                    >
                      {saving ? <IconLoader2 className="h-4 w-4 animate-spin" /> : <IconCheck className="h-4 w-4" />}
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => setEditingUser(null)}
                      data-testid={`button-cancel-user-${user.username}`}
                    >
                      <IconX className="h-4 w-4" />
                    </Button>
                  </div>
                ) : (
                  <div className="flex items-center gap-1 shrink-0">
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => { startEditRoles(user); setDeletingUser(null); }}
                      data-testid={`button-edit-user-${user.username}`}
                    >
                      <IconPencil className="h-4 w-4 text-muted-foreground" />
                    </Button>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span tabIndex={isSelf ? 0 : -1}>
                          <Button
                            variant="ghost"
                            size="icon"
                            disabled={isSelf}
                            aria-label="Delete user"
                            onClick={() => { setDeletingUser(user.username); setEditingUser(null); }}
                            data-testid={`button-delete-user-${user.username}`}
                          >
                            <IconTrash className="h-4 w-4 text-muted-foreground" />
                          </Button>
                        </span>
                      </TooltipTrigger>
                      <TooltipContent className="text-xs">
                        {isSelf ? "You cannot delete your own account" : "Delete user"}
                      </TooltipContent>
                    </Tooltip>
                  </div>
                )}
              </CardHeader>
              <CardContent className="pt-0 space-y-3">
                {deletingUser === user.username && (
                  <div
                    className="flex flex-col gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-3"
                    data-testid={`confirm-delete-user-${user.username}`}
                  >
                    {user.duplicate ? (
                      <>
                        <p className="text-sm text-foreground">
                          This is a duplicate of {user.duplicate.survivor.displayName} (most recently used). Only this
                          copy is removed. Past work by this copy will show {user.duplicate.survivor.displayName}'s name.
                        </p>
                        {user.duplicate.rolesLost.length > 0 && (
                          <p className="text-xs text-amber-700 dark:text-amber-400 inline-flex items-start gap-1.5">
                            <IconAlertCircle className="h-3.5 w-3.5 mt-0.5 shrink-0" aria-hidden />
                            {user.duplicate.survivor.displayName} does not have:{" "}
                            {user.duplicate.rolesLost.map(roleLabel).join(", ")}. Add them first if they still need that
                            access.
                          </p>
                        )}
                      </>
                    ) : (
                      <p className="text-sm text-foreground">
                        Delete {displayName || user.username}? They're signed out and lose all roles right away. Their
                        GitHub connection and any connected agents are disconnected. Their name stays on past work. If
                        they sign in again, they'll show up under Pending.
                      </p>
                    )}
                    <div className="flex items-center justify-end gap-2">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setDeletingUser(null)}
                        disabled={deleteUserSaving}
                        data-testid={`button-cancel-delete-user-${user.username}`}
                      >
                        Cancel
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        onClick={() => handleDeleteUser(user)}
                        disabled={deleteUserSaving}
                        data-testid={`button-confirm-delete-user-${user.username}`}
                      >
                        {deleteUserSaving ? <IconLoader2 className="h-4 w-4 animate-spin" /> : <IconTrash className="h-4 w-4" />}
                        {user.duplicate ? "Remove duplicate" : "Delete"}
                      </Button>
                    </div>
                  </div>
                )}
                {editingUser === user.username ? (
                  <div className="flex flex-col gap-3">
                    <div className="flex flex-col gap-1">
                      <label className="text-xs font-medium text-muted-foreground" htmlFor={`username-input-${user.username}`}>
                        Username
                      </label>
                      <Input
                        id={`username-input-${user.username}`}
                        value={editingUsername}
                        onChange={(e) => setEditingUsername(e.target.value)}
                        disabled={user.username === getDebugUserName()}
                        placeholder="Username"
                        required
                        data-testid={`input-username-${user.username}`}
                      />
                      {user.username === getDebugUserName() && (
                        <p className="text-xs text-muted-foreground">Cannot rename your own account</p>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                    {allRoles.map(([roleId, role]) => (
                      <div key={roleId} className="flex items-center gap-2">
                        <Checkbox
                          id={`user-role-${user.username}-${roleId}`}
                          checked={userRoles.includes(roleId)}
                          onCheckedChange={(checked) =>
                            setUserRoles(checked
                              ? [...userRoles, roleId]
                              : userRoles.filter((r) => r !== roleId))
                          }
                          data-testid={`checkbox-user-role-${user.username}-${roleId}`}
                        />
                        <label
                          htmlFor={`user-role-${user.username}-${roleId}`}
                          className="text-xs cursor-pointer inline-flex items-center gap-1.5"
                        >
                          {role.label}
                          {role.agentic && <AgentRoleMarker roleId={roleId} />}
                        </label>
                      </div>
                    ))}
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-1">
                    {user.roles.length === 0 ? (
                      <span className="text-xs text-muted-foreground">No roles assigned</span>
                    ) : (
                      user.roles.map((roleId) => (
                        <RoleSummaryBadge key={roleId} roleId={roleId} rolesData={rolesData} />
                      ))
                    )}
                    {user.lastLoginAt && (
                      <span className="text-xs text-muted-foreground ml-auto">
                        Last login: {new Date(user.lastLoginAt).toLocaleDateString()}
                      </span>
                    )}
                  </div>
                )}
                <div className="flex flex-col gap-2 border-t pt-3">
                  <div className="flex items-center justify-between gap-3">
                    <label htmlFor={`mcp-read-${user.username}`} className="text-xs font-medium cursor-pointer inline-flex items-center gap-1.5">
                      Allow using MCP to
                      <Badge variant="secondary" className="text-[10px] px-1.5 py-0 font-semibold uppercase tracking-wide">
                        read
                      </Badge>
                      data
                    </label>
                    <Switch
                      id={`mcp-read-${user.username}`}
                      checked={mcpReadEnabled}
                      disabled={mcpBusy}
                      onCheckedChange={(checked) =>
                        saveMcpAccess(user.username, {
                          mcpReadEnabled: checked,
                          ...(checked ? {} : { mcpWriteEnabled: false }),
                        })
                      }
                      data-testid={`switch-mcp-read-${user.username}`}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <label
                      htmlFor={`mcp-write-${user.username}`}
                      className={`text-xs font-medium inline-flex items-center gap-1.5 ${mcpReadEnabled ? "cursor-pointer" : "text-muted-foreground"}`}
                    >
                      Allow using MCP to
                      <Badge variant="secondary" className="text-[10px] px-1.5 py-0 font-semibold uppercase tracking-wide">
                        write
                      </Badge>
                      data
                    </label>
                    <Switch
                      id={`mcp-write-${user.username}`}
                      checked={mcpWriteEnabled}
                      disabled={mcpBusy || !mcpReadEnabled}
                      onCheckedChange={(checked) =>
                        saveMcpAccess(user.username, { mcpWriteEnabled: checked })
                      }
                      data-testid={`switch-mcp-write-${user.username}`}
                    />
                  </div>
                </div>
              </CardContent>
            </Card>
            );
          })}
        </div>
      )}

      {archivedUsers.length > 0 && (
        <Collapsible className="space-y-2" data-testid="section-deleted-users">
          <CollapsibleTrigger asChild>
            <button
              type="button"
              className="group flex items-center gap-1.5 text-xs font-medium text-muted-foreground uppercase tracking-wide hover:text-foreground"
              data-testid="button-toggle-deleted-users"
            >
              <IconChevronDown className="h-3.5 w-3.5 -rotate-90 transition-transform group-data-[state=open]:rotate-0" />
              Deleted users ({archivedUsers.length})
            </button>
          </CollapsibleTrigger>
          <CollapsibleContent className="space-y-2">
            <p className="text-xs text-muted-foreground">
              People removed from staff. Their past activity keeps their name. Restore to give access again.
            </p>
            {archivedUsers.map((u) => {
              const name = [u.firstName, u.lastName].filter(Boolean).join(" ") || u.username;
              return (
                <Card key={u.username} className="bg-muted/20" data-testid={`card-deleted-user-${u.username}`}>
                  <CardHeader className="flex flex-row items-center justify-between gap-2 py-3">
                    <div className="space-y-0.5 min-w-0">
                      <span className="text-sm font-medium truncate block">{name}</span>
                      {u.email && <p className="text-xs text-muted-foreground truncate">{u.email}</p>}
                      {u.deletedAt && (
                        <p className="text-xs text-muted-foreground">
                          Deleted {new Date(u.deletedAt).toLocaleDateString()}
                          {u.deletedBy ? ` by ${u.deletedBy}` : ""}
                        </p>
                      )}
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      className="shrink-0"
                      onClick={() =>
                        setRestoreTarget({
                          user: {
                            username: u.username,
                            staffId: u.id,
                            email: u.email,
                            firstName: u.firstName,
                            lastName: u.lastName,
                            deletedAt: u.deletedAt,
                            deletedBy: u.deletedBy,
                          },
                        })
                      }
                      data-testid={`button-restore-deleted-${u.username}`}
                    >
                      Restore
                    </Button>
                  </CardHeader>
                </Card>
              );
            })}
          </CollapsibleContent>
        </Collapsible>
      )}

      {allUsers.length === 0 && pending.length === 0 && archivedUsers.length === 0 && (
        <div className="flex flex-col items-center justify-center py-12 gap-2 text-muted-foreground">
          <IconAlertCircle className="h-8 w-8" />
          <p className="text-sm">No users yet. Pre-register users above, or wait for someone to log in.</p>
        </div>
      )}
      <RestoreUserDialog
        user={restoreTarget?.user ?? null}
        intro={restoreTarget?.intro}
        open={restoreTarget !== null}
        onOpenChange={(open) => { if (!open) setRestoreTarget(null); }}
        onRestored={() => {
          setShowAddForm(false);
          setNewEmail("");
          setNewRole("");
        }}
      />
      </CardContent>
    </Card>
  );
}

function CaptchaTab() {
  const { data, isLoading } = useQuery<{ configured: boolean }>({
    queryKey: ["/api/turnstile/status"],
  });

  const configured = data?.configured ?? false;

  const verifySnippet = `// POST https://challenges.cloudflare.com/turnstile/v0/siteverify
// Request body (JSON):
{
  "secret": "<your-TURNSTILE_SECRET_KEY>",
  "response": "<token-from-lead-payload>"
}

// Success response:
{
  "success": true,
  "challenge_ts": "2024-01-01T00:00:00.000Z",
  "hostname": "yourdomain.com"
}

// Failure response:
{
  "success": false,
  "error-codes": ["invalid-input-response"]
}`;

  return (
    <div className="space-y-4">
      <Card data-testid="card-captcha-info">
        <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3 flex-wrap">
          <CardTitle className="text-sm font-medium flex items-center gap-2">
            <IconShieldCheck className="h-4 w-4 text-muted-foreground" />
            Cloudflare Turnstile
          </CardTitle>
          {isLoading ? (
            <IconLoader2 className="h-4 w-4 animate-spin text-muted-foreground" data-testid="spinner-turnstile-status" />
          ) : configured ? (
            <Badge variant="outline" className="gap-1.5 text-sm px-3 py-1 text-green-700 dark:text-green-400 border-green-500/40 bg-green-500/10" data-testid="badge-turnstile-configured">
              <IconCheck className="h-4 w-4" />
              Configured
            </Badge>
          ) : (
            <Badge variant="outline" className="text-xs gap-1 text-amber-600 border-amber-400" data-testid="badge-turnstile-not-configured">
              <IconAlertCircle className="h-3 w-3" />
              Not configured
            </Badge>
          )}
        </CardHeader>
        <CardContent className="space-y-6">

          <div className="space-y-2">
            <h3 className="text-sm font-medium flex items-center gap-1.5">
              <IconInfoCircle className="h-4 w-4 text-muted-foreground shrink-0" />
              How it works
            </h3>
            <p className="text-sm text-muted-foreground leading-relaxed">
              The Cloudflare Turnstile widget runs in the browser and presents an invisible challenge to the visitor.
              Once solved, Cloudflare issues a short-lived token. That token is included in the lead form payload and
              POSTed to <code className="font-mono bg-muted rounded px-1 py-0.5 text-xs">/api/turnstile/verify</code> on
              this server, which calls Cloudflare's <code className="font-mono bg-muted rounded px-1 py-0.5 text-xs">siteverify</code> API
              server-to-server. Only a successful response from Cloudflare allows the lead submission to proceed.
            </p>
          </div>

          <div className="space-y-2">
            <h3 className="text-sm font-medium flex items-center gap-1.5">
              <IconCode className="h-4 w-4 text-muted-foreground shrink-0" />
              Token sent to your backend
            </h3>
            <p className="text-sm text-muted-foreground leading-relaxed">
              When a lead is submitted, the Turnstile response token is included in the payload as{" "}
              <code className="font-mono bg-muted rounded px-1 py-0.5 text-xs">token</code>. External backends that
              receive webhook leads can independently re-verify it directly with Cloudflare using their own secret key:
            </p>
            <pre className="bg-muted rounded-md p-4 text-xs font-mono overflow-x-auto leading-relaxed" data-testid="pre-verify-snippet">
              <code>{verifySnippet}</code>
            </pre>
          </div>

          <div className="space-y-2">
            <h3 className="text-sm font-medium flex items-center gap-1.5">
              <IconKey className="h-4 w-4 text-muted-foreground shrink-0" />
              Environment variables
            </h3>
            <p className="text-sm text-muted-foreground leading-relaxed">
              Both keys are read from <code className="font-mono bg-muted rounded px-1 py-0.5 text-xs">process.env</code> on
              the Express server (<code className="font-mono bg-muted rounded px-1 py-0.5 text-xs">server/routes/forms.ts</code>).
            </p>
            <div className="rounded-md border overflow-hidden">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/50">
                    <th className="text-left px-3 py-2 text-xs font-medium text-muted-foreground">Variable</th>
                    <th className="text-left px-3 py-2 text-xs font-medium text-muted-foreground">Description</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-b">
                    <td className="px-3 py-2">
                      <code className="font-mono text-xs bg-muted rounded px-1 py-0.5">TURNSTILE_SITE_KEY</code>
                    </td>
                    <td className="px-3 py-2 text-xs text-muted-foreground">
                      Public key embedded in the frontend widget. Safe to expose to the browser.
                    </td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2">
                      <code className="font-mono text-xs bg-muted rounded px-1 py-0.5">TURNSTILE_SECRET_KEY</code>
                    </td>
                    <td className="px-3 py-2 text-xs text-muted-foreground">
                      Private key used for server-side verification. Never exposed to the browser.
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div className="space-y-2">
            <h3 className="text-sm font-medium flex items-center gap-1.5">
              <IconShieldCheck className="h-4 w-4 text-muted-foreground shrink-0" />
              How to obtain the keys
            </h3>
            <ol className="space-y-1.5 text-sm text-muted-foreground list-none">
              <li className="flex gap-2">
                <span className="shrink-0 font-medium text-foreground">1.</span>
                <span>Go to <code className="font-mono bg-muted rounded px-1 py-0.5 text-xs">dash.cloudflare.com</code> and navigate to <strong className="text-foreground font-medium">Turnstile</strong> in the sidebar.</span>
              </li>
              <li className="flex gap-2">
                <span className="shrink-0 font-medium text-foreground">2.</span>
                <span>Click <strong className="text-foreground font-medium">Add widget</strong>, enter a name and your domain, then click <strong className="text-foreground font-medium">Create</strong>.</span>
              </li>
              <li className="flex gap-2">
                <span className="shrink-0 font-medium text-foreground">3.</span>
                <span>Copy the <strong className="text-foreground font-medium">Site Key</strong> shown on the widget detail page.</span>
              </li>
              <li className="flex gap-2">
                <span className="shrink-0 font-medium text-foreground">4.</span>
                <span>Click <strong className="text-foreground font-medium">Secret Key</strong> to reveal and copy it.</span>
              </li>
              <li className="flex gap-2">
                <span className="shrink-0 font-medium text-foreground">5.</span>
                <span>Add both values as environment variables (GitHub deploy secrets or <code className="font-mono bg-muted rounded px-1 py-0.5 text-xs">.env</code>) named <code className="font-mono bg-muted rounded px-1 py-0.5 text-xs">TURNSTILE_SITE_KEY</code> and <code className="font-mono bg-muted rounded px-1 py-0.5 text-xs">TURNSTILE_SECRET_KEY</code>.</span>
              </li>
            </ol>
          </div>

        </CardContent>
      </Card>
    </div>
  );
}

export default function SecurityPage() {
  const { hasCapability } = useDebugAuth();
  const canManageUsers = hasCapability("users_manage");
  const [pathname, setLocation] = useLocation();
  const activeTab = resolveSecurityTab(pathname);

  useEffect(() => {
    if (pathname === "/private/security" || pathname === "/private/security/") {
      setLocation(canManageUsers ? "/private/security/roles" : "/private/security/captcha", { replace: true });
    }
  }, [pathname, canManageUsers, setLocation]);

  if (!activeTab) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <IconLoader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <SettingsShell
      section="security"
      icon={IconShield}
      title="Security"
      titleTestId="text-security-title"
      backTestId="button-back-security"
      description="Roles, users and security configuration"
      secondary={{
        value: activeTab,
        tabs: SECURITY_TABS.map(({ requiresManage, ...tab }) => ({
          ...tab,
          disabled: requiresManage && !canManageUsers,
        })),
        listTestId: "security-tablist",
        triggerTestId: (id) => `tab-${id}`,
      }}
    >
        <div role="tabpanel">
          {activeTab === "roles" && (
            canManageUsers ? (
              <RolesTab />
            ) : (
              <div className="flex flex-col items-center justify-center py-24 gap-3 text-muted-foreground" data-testid="div-security-access-denied">
                <IconLock className="h-10 w-10 opacity-40" />
                <p className="text-sm font-medium">Access denied</p>
                <p className="text-xs text-center max-w-xs">
                  You don't have permission to manage roles and users. Contact a user admin to request access.
                </p>
              </div>
            )
          )}

          {activeTab === "users" && (
            canManageUsers ? (
              <UsersTab />
            ) : (
              <div className="flex flex-col items-center justify-center py-24 gap-3 text-muted-foreground">
                <IconLock className="h-10 w-10 opacity-40" />
                <p className="text-sm font-medium">Access denied</p>
                <p className="text-xs text-center max-w-xs">
                  You don't have permission to manage roles and users. Contact a user admin to request access.
                </p>
              </div>
            )
          )}

          {activeTab === "auth" && <AuthTab />}

          {activeTab === "captcha" && <CaptchaTab />}
        </div>
    </SettingsShell>
  );
}
