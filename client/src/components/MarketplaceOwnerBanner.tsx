/**
 * Marketplace installs: after setup is sealed, owners who open the site without
 * a staff session need a visible path into the Debug bubble sign-in UI.
 * Dismissible so public visitors are not stuck with it forever.
 */

import { useEffect, useState } from "react";
import { useDebugAuth } from "@/hooks/useDebugAuth";
import { OPEN_STORAGE_KEY } from "@/components/DebugBubble/types";
import { Button } from "@/components/ui/button";

const DISMISS_KEY = "marketplace-owner-banner-dismissed";

type SetupStatusApi = {
  marketplace?: boolean;
  incomplete?: boolean;
};

export function MarketplaceOwnerBanner() {
  const { isValidated, hasToken, isLoading, isDebugMode } = useDebugAuth();
  const [eligible, setEligible] = useState(false);
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(DISMISS_KEY) === "true";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch("/api/public/setup-status", { credentials: "same-origin" });
        if (!res.ok) return;
        const data = (await res.json()) as SetupStatusApi;
        if (!cancelled) {
          setEligible(data.marketplace === true && data.incomplete === false);
        }
      } catch {
        /* ignore */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const signedIn = isValidated === true && hasToken;
  if (isLoading || dismissed || !eligible || signedIn) return null;

  const goSignIn = () => {
    try {
      sessionStorage.setItem(OPEN_STORAGE_KEY, "true");
      localStorage.setItem("debug_mode", "true");
      localStorage.removeItem("debug_ui_dismissed");
    } catch {
      /* ignore */
    }
    const url = new URL(window.location.href);
    url.searchParams.set("debug", "true");
    window.location.assign(url.toString());
  };

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, "true");
    } catch {
      /* ignore */
    }
    setDismissed(true);
  };

  return (
    <div
      className="fixed bottom-0 inset-x-0 z-[60] border-t border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80 px-4 py-3 shadow-lg"
      data-testid="marketplace-owner-banner"
      role="region"
      aria-label="Staff sign-in"
    >
      <div className="mx-auto flex max-w-3xl flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-foreground">
          {isDebugMode
            ? "Sign in with staff tools to edit this site."
            : "You are the site owner — sign in to edit."}
        </p>
        <div className="flex shrink-0 items-center gap-2">
          <Button size="sm" onClick={goSignIn} data-testid="button-marketplace-owner-signin">
            Staff sign-in
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={dismiss}
            data-testid="button-marketplace-owner-dismiss"
          >
            Dismiss
          </Button>
        </div>
      </div>
    </div>
  );
}
