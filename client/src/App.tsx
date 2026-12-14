import { Switch, Route } from "wouter";
import { queryClient as defaultQueryClient } from "./lib/queryClient";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { Suspense, useState, useEffect } from "react";
import NotFound from "@/pages/not-found";
import { SessionProvider } from "@/contexts/SessionContext";
import { EditModeWrapper } from "@/components/editing/EditModeWrapper";
import { LlmCrawlerPreview } from "@/components/editing/LlmCrawlerPreview";
import { DebugAuthProvider, useDebugAuth } from "@/hooks/useDebugAuth";
import { ImagePickerProvider } from "@/contexts/ImagePickerContext";
import { usePageTracking } from "@/hooks/usePageTracking";
import { ThemeBackgroundVars } from "@/components/ThemeBackgroundVars";
import type { ContentTypeApiItem } from "@/hooks/useContentTypes";
import {
  buildContentTypeRoutes,
  REGIONAL_LOCALE_RE,
} from "@/lib/content-type-routes";
import { ensureEcommerceProductLookup } from "@/lib/ecommerceProductMap";
import { lazyWithRetry } from "@/lib/preloadableComponent";
import {
  ContentTypeDetailRoute,
  TemplatePageRoute,
  DatabaseSinglePageRoute,
} from "@/lib/publicPageChunks";
// Radix Tooltip.Provider is context-only (no DOM, lightweight). Importing it
// statically avoids the Fragment→Provider swap that DeferredTooltipProvider did
// after mount, which remounted the whole app subtree. The heavy parts
// (TooltipContent/popper) live in @/components/ui/tooltip and still load lazily
// only where a tooltip is actually rendered.
import { Provider as TooltipProvider } from "@radix-ui/react-tooltip";
import "./i18n";

// Public page routes: sync-if-cached preloadable components (shared with
// resolvePublicPageChunkLoads) so an awaited preload renders them synchronously
// during hydration — no React.lazy suspend, no page blink. See publicPageChunks.
const ContentTypeDetail = ContentTypeDetailRoute;
const TemplatePage = TemplatePageRoute;
const DatabaseSinglePage = DatabaseSinglePageRoute;

const PreviewFrame = lazyWithRetry(() => import("@/pages/PreviewFrame"));
const PrivateRouter = lazyWithRetry(() => import("@/pages/PrivateRouter"));
// Admin/editor-only UI — deferred into separate chunks so regular visitors
// never download them as part of the initial bundle. They are already
// client-only (inside <ClientOnly>) so no SSR preload is needed.
const DebugBubble = lazyWithRetry(() =>
  import("@/components/DebugBubble").then((m) => ({ default: m.DebugBubble })),
);
const MarketplaceOwnerBanner = lazyWithRetry(() =>
  import("@/components/MarketplaceOwnerBanner").then((m) => ({
    default: m.MarketplaceOwnerBanner,
  })),
);
const ChatWidget = lazyWithRetry(() =>
  import("@/components/ChatWidget").then((m) => ({ default: m.ChatWidget })),
);
const VariableModalHost = lazyWithRetry(() =>
  import("@/components/editing/VariableHighlight").then((m) => ({ default: m.VariableModalHost })),
);
const OverlayRuntime = lazyWithRetry(() =>
  import("@/components/overlays/OverlayRuntime").then((m) => ({ default: m.OverlayRuntime })),
);
const ConsentBanner = lazyWithRetry(() =>
  import("@/components/ConsentBanner").then((m) => ({ default: m.ConsentBanner })),
);
const BootstrapModal = lazyWithRetry(() =>
  import("@/components/BootstrapModal").then((m) => ({ default: m.BootstrapModal })),
);
const ProductionStaffTokenModalHost = lazyWithRetry(() =>
  import("@/components/ProductionStaffTokenModalHost").then((m) => ({
    default: m.ProductionStaffTokenModalHost,
  })),
);

// DebugBubbleGate: lazy-load only when debug mode is on (URL, dismiss flag,
// DEV, or non-expired staff token via useDebugAuth). Regular visitors never
// download the DebugBubble chunk.
function DebugBubbleGate() {
  const { isDebugMode } = useDebugAuth();
  if (!isDebugMode) return null;
  return <Suspense fallback={null}><DebugBubble /></Suspense>;
}

// Editor-only hosts (variable modals). Regular visitors must not download these
// chunks on cold load — they contributed to /assets 429 fan-out on production.
function VariableModalHostGate() {
  const { canEdit, hasToken, isValidated, isDebugMode } = useDebugAuth();
  if (!canEdit && !isDebugMode && !(hasToken && isValidated)) return null;
  return <Suspense fallback={null}><VariableModalHost /></Suspense>;
}

function LoadingFallback() {
  return (
    <div className="min-h-screen bg-background flex items-center justify-center">
      <div className="text-center">
        <div
          className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-solid border-current border-r-transparent align-[-0.125em] motion-reduce:animate-[spin_1.5s_linear_infinite]"
          role="status"
        >
          <span className="!absolute !-m-px !h-px !w-px !overflow-hidden !whitespace-nowrap !border-0 !p-0 ![clip:rect(0,0,0,0)]">
            Loading...
          </span>
        </div>
      </div>
    </div>
  );
}

function useContentTypeRoutes() {
  const { data: contentTypes, isLoading } = useQuery<ContentTypeApiItem[]>({
    queryKey: ["/api/content-types"],
    staleTime: Infinity,
  });

  return { routes: buildContentTypeRoutes(contentTypes), isLoading };
}

function Router() {
  const { routes, isLoading } = useContentTypeRoutes();

  return (
    <Suspense fallback={null}>
      <Switch>
        <Route path="/">{() => <TemplatePage />}</Route>
        <Route path="/en/">{() => <TemplatePage />}</Route>
        <Route path="/es/">{() => <TemplatePage />}</Route>
        <Route path="/preview-frame" component={PreviewFrame} />
        <Route path="/private/*" component={PrivateRouter} />
        {routes.map((r) => {
          const key = `${r.path}-${r.type}-${r.locale}-${r.isListingPrefix ? "listing" : r.kind}`;
          return (
            <Route key={key} path={r.path}>
              {(params: { locale?: string; slug?: string }) => {
                if (r.regional && !REGIONAL_LOCALE_RE.test(params.locale || "")) {
                  return <NotFound />;
                }
                if (r.kind === "template") {
                  return <TemplatePage />;
                }
                if (r.kind === "database-single") {
                  return <DatabaseSinglePage contentType={r.type} />;
                }
                return (
                  <ContentTypeDetail
                    type={r.type}
                    slug={params.slug || ""}
                    locale={r.regional ? params.locale || "" : r.locale}
                    urlPattern={r.urlPattern}
                  />
                );
              }}
            </Route>
          );
        })}
        {isLoading ? (
          <Route>{() => <LoadingFallback />}</Route>
        ) : (
          <Route component={NotFound} />
        )}
      </Switch>
    </Suspense>
  );
}

function PageTracker() {
  usePageTracking();
  return null;
}

function EcommerceBootstrap() {
  useEffect(() => {
    void ensureEcommerceProductLookup();
  }, []);
  return null;
}

function ClientOnly({ children }: { children: React.ReactNode }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;
  return <>{children}</>;
}

/** Mount children after hydration idle so their chunks don't compete with INP/TBT. */
function IdleMounted({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let cancelled = false;
    const enable = () => {
      if (!cancelled) setReady(true);
    };
    if (typeof requestIdleCallback !== "undefined") {
      const id = requestIdleCallback(enable, { timeout: 1500 });
      return () => {
        cancelled = true;
        cancelIdleCallback(id);
      };
    }
    const t = setTimeout(enable, 200);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, []);
  if (!ready) return null;
  return <>{children}</>;
}

interface AppProps {
  ssrQueryClient?: QueryClient;
}

function App({ ssrQueryClient }: AppProps = {}) {
  const client = ssrQueryClient || defaultQueryClient;

  // Safety-net: Radix UI sometimes leaves pointer-events:none on document.body
  // after a dialog closes (race between close animation and react-remove-scroll
  // cleanup). The primary fix is in dialog.tsx's onCloseAutoFocus, but this
  // MutationObserver catches any remaining edge-cases (e.g. programmatic closes
  // where onCloseAutoFocus never fires).
  useEffect(() => {
    const observer = new MutationObserver(() => {
      if (document.body.style.pointerEvents === "none") {
        const hasOpenDialog = document.querySelector(
          '[role="dialog"][data-state="open"]'
        );
        if (!hasOpenDialog) {
          document.body.style.removeProperty("pointer-events");
        }
      }
    });
    observer.observe(document.body, { attributes: true, attributeFilter: ["style"] });
    return () => observer.disconnect();
  }, []);

  return (
    <QueryClientProvider client={client}>
      <SessionProvider>
        <DebugAuthProvider>
        <TooltipProvider>
          <EditModeWrapper>
            <LlmCrawlerPreview>
            <ImagePickerProvider>
            <PageTracker />
            <EcommerceBootstrap />
            <Router />
            <ClientOnly>
              <ThemeBackgroundVars />
              <Toaster />
              {import.meta.env.DEV ? (
                <Suspense fallback={null}>
                  <ProductionStaffTokenModalHost />
                </Suspense>
              ) : null}
              <Suspense fallback={null}>
                <MarketplaceOwnerBanner />
              </Suspense>
              <IdleMounted>
                <Suspense fallback={null}><ChatWidget /></Suspense>
                <DebugBubbleGate />
                <VariableModalHostGate />
                <Suspense fallback={null}><OverlayRuntime /></Suspense>
                <Suspense fallback={null}><BootstrapModal /></Suspense>
                <Suspense fallback={null}><ConsentBanner /></Suspense>
              </IdleMounted>
            </ClientOnly>
            </ImagePickerProvider>
            </LlmCrawlerPreview>
          </EditModeWrapper>
        </TooltipProvider>
        </DebugAuthProvider>
      </SessionProvider>
    </QueryClientProvider>
  );
}

export default App;
