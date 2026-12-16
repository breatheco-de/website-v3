/**
 * First-admin setup while bootstrap is open — create / use existing / rotate.
 */

import { useCallback, useState } from "react";
import { Check, Copy, Github, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { ActivateGitHubLoginModal } from "./ActivateGitHubLoginModal";
import { OPEN_STORAGE_KEY } from "../types";

export type FirstAdminSetupPanelProps = {
  hasExistingToken: boolean;
  githubAvailable: boolean;
  siteUrl: string | null;
  callbackUrl: string | null;
  startGitHubLogin?: () => Promise<void>;
  isLoading: boolean;
  authError?: string | null;
  /** After success: apply session (sessionToken) so Debug auth unlocks. */
  onSessionReady: (sessionToken: string) => void | Promise<void>;
};

type SuccessState = {
  username: string;
  token: string;
  mcpHint: string;
  sessionToken: string;
};

export function FirstAdminSetupPanel(props: FirstAdminSetupPanelProps) {
  const [username, setUsername] = useState("");
  const [siteName, setSiteName] = useState("");
  const [hostKey, setHostKey] = useState(() => {
    try {
      return window.location.hostname || "localhost";
    } catch {
      return "localhost";
    }
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<SuccessState | null>(null);
  const [tokenCopied, setTokenCopied] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [activateOpen, setActivateOpen] = useState(false);

  const runBootstrap = useCallback(
    async (mode: "create" | "use_existing" | "rotate") => {
      setBusy(true);
      setError(null);
      try {
        const body: {
          mode: string;
          username?: string;
          siteName?: string;
          hostKey?: string;
          confirmHost?: boolean;
        } = { mode, confirmHost: true };
        if (mode === "create" || mode === "rotate") {
          body.username = username.trim();
        }
        if (siteName.trim()) body.siteName = siteName.trim();
        if (hostKey.trim()) body.hostKey = hostKey.trim();
        const res = await fetch("/api/staff/auth/bootstrap", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify(body),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok) {
          setError(
            typeof data.error === "string"
              ? data.error
              : res.status === 409
                ? "Setup already finished."
                : "Could not finish setup.",
          );
          return;
        }
        if (data.sealed === false && data.setup?.incomplete) {
          setError(
            "Saved partial setup. Add site name and address (localhost or this host is fine), then submit again.",
          );
          if (data.sessionToken) {
            void props.onSessionReady(data.sessionToken);
          }
          return;
        }
        setSuccess({
          username: data.username,
          token: data.token,
          mcpHint: data.mcpHint || "",
          sessionToken: data.sessionToken,
        });
      } catch {
        setError("Could not finish setup. Check the network and try again.");
      } finally {
        setBusy(false);
      }
    },
    [username, siteName, hostKey, props],
  );

  const copyToken = useCallback(async (token: string) => {
    try {
      await navigator.clipboard.writeText(token);
      setTokenCopied(true);
      setTimeout(() => setTokenCopied(false), 1500);
    } catch {
      setTokenCopied(false);
    }
  }, []);

  if (success) {
    return (
      <div className="space-y-3" data-testid="first-admin-setup-success">
        <h3 className="font-semibold text-sm">You are the first admin</h3>
        <p className="text-xs text-muted-foreground">
          Signed in as <span className="font-mono text-foreground">{success.username}</span>.
          Copy the connection token now if you want MCP agents — it will not be shown again.
        </p>
        <div className="flex items-center gap-1 rounded-md border bg-muted/50 pl-2 pr-1 py-1">
          <code
            className="flex-1 min-w-0 text-xs font-mono break-all"
            data-testid="text-bootstrap-token"
          >
            {success.token}
          </code>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="h-6 w-6 shrink-0"
            onClick={() => void copyToken(success.token)}
            aria-label={tokenCopied ? "Copied" : "Copy token"}
            data-testid="button-copy-bootstrap-token"
          >
            {tokenCopied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          </Button>
        </div>
        {success.mcpHint ? (
          <p className="text-xs text-muted-foreground">{success.mcpHint}</p>
        ) : null}
        <Button
          size="sm"
          className="w-full"
          onClick={() => {
            void (async () => {
              try {
                sessionStorage.setItem(OPEN_STORAGE_KEY, "true");
              } catch {
                /* ignore */
              }
              await props.onSessionReady(success.sessionToken);
              window.location.assign("/en?debug=true");
            })();
          }}
          data-testid="button-bootstrap-continue"
        >
          Continue to staff tools
        </Button>
      </div>
    );
  }

  const canSubmitSite = Boolean(siteName.trim() && hostKey.trim());

  return (
    <div className="space-y-3" data-testid="first-admin-setup-panel">
      <h3 className="font-semibold text-sm">Become the first admin</h3>
      <p className="text-xs text-muted-foreground">
        Finish setup to own the install. Site address can stay localhost or this host until you have
        a real domain. GitHub and TLS come later.
      </p>

      {(error || props.authError) && (
        <p className="text-xs text-destructive" data-testid="text-bootstrap-error">
          {error || props.authError}
        </p>
      )}

      <div className="flex flex-col gap-2">
        <input
          type="text"
          placeholder="Site name"
          value={siteName}
          onChange={(e) => setSiteName(e.target.value)}
          className="w-full px-3 py-1.5 text-sm rounded-md border bg-background focus:outline-none focus:ring-1 focus:ring-ring"
          data-testid="input-bootstrap-site-name"
          autoComplete="organization"
        />
        <input
          type="text"
          placeholder="Host (localhost or domain)"
          value={hostKey}
          onChange={(e) => setHostKey(e.target.value)}
          className="w-full px-3 py-1.5 text-sm rounded-md border bg-background focus:outline-none focus:ring-1 focus:ring-ring"
          data-testid="input-bootstrap-host-key"
          autoComplete="off"
        />
      </div>

      {props.hasExistingToken ? (
        <div className="flex flex-col gap-2">
          <Button
            size="sm"
            disabled={busy || props.isLoading || !canSubmitSite}
            onClick={() => void runBootstrap("use_existing")}
            data-testid="button-bootstrap-use-existing"
          >
            {busy ? <RefreshCw className="h-4 w-4 animate-spin mr-1" /> : null}
            Continue with existing token
          </Button>
          <div className="flex gap-2">
            <input
              type="text"
              placeholder="local-username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="flex-1 px-3 py-1.5 text-sm rounded-md border bg-background focus:outline-none focus:ring-1 focus:ring-ring"
              data-testid="input-bootstrap-username"
              autoComplete="off"
            />
            <Button
              size="sm"
              variant="secondary"
              disabled={busy || !username.trim() || !canSubmitSite}
              onClick={() => void runBootstrap("rotate")}
              data-testid="button-bootstrap-rotate"
            >
              Rotate
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Rotate mints a new secret and invalidates the old one.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <input
            type="text"
            placeholder="local-username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            className="w-full px-3 py-1.5 text-sm rounded-md border bg-background focus:outline-none focus:ring-1 focus:ring-ring"
            data-testid="input-bootstrap-username"
            autoComplete="off"
          />
          <Button
            size="sm"
            disabled={busy || !username.trim() || !canSubmitSite}
            onClick={() => void runBootstrap("create")}
            data-testid="button-bootstrap-create"
          >
            {busy ? <RefreshCw className="h-4 w-4 animate-spin mr-1" /> : null}
            Finish setup
          </Button>
        </div>
      )}

      {props.githubAvailable ? (
        <div className="pt-1 border-t space-y-2">
          <p className="text-xs text-muted-foreground">Or finish setup with GitHub instead:</p>
          <Button
            size="sm"
            variant="secondary"
            className="w-full"
            onClick={() => void props.startGitHubLogin?.()}
            disabled={props.isLoading || busy}
            data-testid="button-github-login-bootstrap"
          >
            <Github className="h-4 w-4 mr-1" />
            Log in with GitHub
          </Button>
        </div>
      ) : import.meta.env.DEV ? null : (
        <button
          type="button"
          className="text-xs text-foreground underline-offset-2 hover:underline"
          onClick={() => setActivateOpen(true)}
          data-testid="button-how-to-activate-github-bootstrap"
        >
          How to activate GitHub sign-in
        </button>
      )}

      <div className="rounded-md border border-border/60 bg-muted/30 px-2.5 py-2 space-y-1.5">
        <p className="text-xs font-medium text-foreground">After setup</p>
        <ul className="text-xs text-muted-foreground list-disc pl-4 space-y-1">
          <li>Open /en and edit the empty home in place.</li>
          <li>Point DNS here when ready, then run the domain script for HTTPS.</li>
          <li>Connect GitHub so pages stay portable in Git.</li>
        </ul>
      </div>

      <Collapsible open={advancedOpen} onOpenChange={setAdvancedOpen}>
        <CollapsibleTrigger
          className="text-xs text-muted-foreground underline-offset-2 hover:underline"
          data-testid="button-bootstrap-advanced"
        >
          Read more (advanced)
        </CollapsibleTrigger>
        <CollapsibleContent className="mt-2 text-xs text-muted-foreground space-y-1.5 leading-relaxed">
          <p>
            On a public URL, the first person to finish setup owns the install (first-writer wins).
          </p>
          <p>
            After success, setup is sealed on this server and cannot reopen from the UI. Losing the
            connection token is fine — keep your staff session; use GitHub later for agents.
          </p>
          <p>
            Marketplace Droplets set <span className="font-mono">SITE_URL</span>,{" "}
            <span className="font-mono">SESSION_SECRET</span>, and{" "}
            <span className="font-mono">MCP_SERVER_SECRET</span> on first boot under{" "}
            <span className="font-mono">/opt/caxton/.env</span>. Turnstile uses Cloudflare test keys
            until you replace them. Domain TLS:{" "}
            <span className="font-mono">/opt/caxton/marketplace/setup-domain.sh</span>.
          </p>
          <p>
            Backup open work to cloud (Cloud Sync) is off by default — turn it on before a new VPS,
            wipe, or ephemeral host so open proposals, sessions, and MCP login come back. A wiped
            empty machine is a reinstall, not a bypass.
          </p>
          <p>Single-server installs only.</p>
        </CollapsibleContent>
      </Collapsible>

      <ActivateGitHubLoginModal
        open={activateOpen}
        onOpenChange={setActivateOpen}
        siteUrl={props.siteUrl}
        callbackUrl={props.callbackUrl}
      />
    </div>
  );
}
