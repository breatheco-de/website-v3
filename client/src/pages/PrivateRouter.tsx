import { Switch, Route, useLocation, useParams, useSearch } from "wouter";
import { lazy, Suspense, useEffect, type ReactNode } from "react";
import NotFound from "@/pages/not-found";
import { getDebugToken, useDebugAuth } from "@/hooks/useDebugAuth";
import { resolvePrivatePageAccess } from "@/lib/private-page-access";
import { AB_TESTING_CARD_IDS, AB_TESTING_HREF } from "@/lib/settings-tab";

const ComponentShowcase = lazy(() => import("@/pages/ComponentShowcase"));
const ComponentGallery = lazy(() => import("@/pages/ComponentGallery"));
const ComponentPreview = lazy(() => import("@/pages/ComponentPreview"));
const ComponentSectionDemoPage = lazy(() => import("@/pages/ComponentSectionDemoPage"));
const EntryPreviewFrame = lazy(() => import("@/pages/EntryPreviewFrame"));
const PagePreviewPage = lazy(() => import("@/pages/PagePreviewPage"));
const MediaGallery = lazy(() => import("@/pages/MediaGallery"));
const MenuEditor = lazy(() => import("@/pages/MenuEditor"));
const MoleculesShowcase = lazy(() => import("@/pages/MoleculesShowcase"));
const PrivatePreview = lazy(() => import("@/pages/PrivatePreview"));
const DiagnosticsPage = lazy(() => import("@/pages/DiagnosticsPage"));
const PrivateRedirects = lazy(() => import("@/pages/PrivateRedirects"));
const ContentTypeManagePage = lazy(() => import("@/pages/ContentTypeManagePage"));
const SyncLogPage = lazy(() => import("@/pages/SyncLogPage"));
const CloudSyncPage = lazy(() => import("@/pages/CloudSyncPage"));
const PrivateDatabases = lazy(() => import("@/pages/PrivateDatabases"));
const SettingsPage = lazy(() => import("@/pages/SettingsPage"));
const SeoGeoSettingsPage = lazy(() => import("@/pages/SeoGeoSettingsPage"));
const AdsSettingsPage = lazy(() => import("@/pages/AdsSettingsPage"));
const AIKnowledge = lazy(() => import("@/pages/AIKnowledge"));
const AIConversations = lazy(() => import("@/pages/AIConversations"));
const AIKnowledgeBlocks = lazy(() => import("@/pages/AIKnowledgeBlocks"));
const AISettingsPage = lazy(() => import("@/pages/AISettingsPage"));
const ThemeEditor = lazy(() => import("@/pages/ThemeEditor"));
const TrackingPage = lazy(() => import("@/pages/TrackingPage"));
const SecurityPage = lazy(() => import("@/pages/SecurityPage"));
const ComponentInsightsPage = lazy(() => import("@/pages/ComponentInsightsPage"));
const StoreProductsPage = lazy(() => import("@/pages/StoreProductsPage"));
const StoreEcommercePage = lazy(() => import("@/pages/StoreEcommercePage"));
const StoreProductDetailPage = lazy(() => import("@/pages/StoreProductDetailPage"));
const ConversionsPage = lazy(() => import("@/pages/ConversionsPage"));
const LeadsPage = lazy(() => import("@/pages/LeadsPage"));
const McpServerPage = lazy(() => import("@/pages/McpServerPage"));
const AgentsOrgChartPage = lazy(() => import("@/pages/AgentsOrgChartPage"));
const ErrorLogPage = lazy(() => import("@/pages/ErrorLogPage"));
const PerformancePage = lazy(() => import("@/pages/PerformancePage"));
const BackgroundPipelinePage = lazy(() => import("@/pages/BackgroundPipelinePage"));
const PrivateOverlays = lazy(() => import("@/pages/PrivateOverlays"));
const VariablesPage = lazy(() => import("@/pages/VariablesPage"));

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

function SyncLogRedirect() {
  const search = typeof window !== "undefined" ? window.location.search : "";
  if (typeof window !== "undefined") {
    window.location.replace(`/private/repository-sync${search}`);
  }
  return null;
}

function BlogManageRedirect() {
  const search = typeof window !== "undefined" ? window.location.search : "";
  if (typeof window !== "undefined") {
    window.location.replace(`/private/type/blog${search}`);
  }
  return null;
}

function SeoGeoRedirect() {
  if (typeof window !== "undefined") {
    window.location.replace("/private/diagnostics/seo");
  }
  return null;
}

function LlmsTxtSettingsRedirect() {
  const [, setLocation] = useLocation();
  useEffect(() => {
    setLocation("/private/settings/seo/llms-txt", { replace: true });
  }, [setLocation]);
  return (
    <div className="min-h-screen bg-background flex items-center justify-center">
      <div className="text-muted-foreground text-sm">Redirecting…</div>
    </div>
  );
}

function VectorDbSettingsRedirect() {
  const [, setLocation] = useLocation();
  useEffect(() => {
    setLocation("/private/settings/ai/vector-db", { replace: true });
  }, [setLocation]);
  return (
    <div className="min-h-screen bg-background flex items-center justify-center">
      <div className="text-muted-foreground text-sm">Redirecting…</div>
    </div>
  );
}

function AgentsRedirect() {
  if (typeof window !== "undefined") {
    window.location.replace("/private/agents/orgchart");
  }
  return null;
}

function WebhooksRedirect() {
  const params = useParams<{ tab?: string }>();
  const search = useSearch();
  if (typeof window !== "undefined") {
    if (params.tab === "logs") {
      const qs = search.replace(/^\?/, "");
      window.location.replace(qs ? `/private/agents/webhook-logs?${qs}` : "/private/agents/webhook-logs");
    } else {
      window.location.replace("/private/agents/webhooks");
    }
  }
  return null;
}

function ServerLogsRedirect() {
  const search = useSearch();
  if (typeof window !== "undefined") {
    const qs = search.replace(/^\?/, "");
    window.location.replace(qs ? `/private/server/error-log?${qs}` : "/private/server/error-log");
  }
  return null;
}

function AbTestingSettingsRedirect() {
  const params = useParams<{ tab?: string }>();
  if (typeof window !== "undefined") {
    const card = (AB_TESTING_CARD_IDS as readonly string[]).includes(`ab-${params.tab}`) ? `#ab-${params.tab}` : "";
    window.location.replace(`${AB_TESTING_HREF}${card}`);
  }
  return null;
}

function ProposalsRedirect() {
  const params = useParams<{ id?: string }>();
  if (typeof window !== "undefined") {
    const target = params.id
      ? `/private/agents/proposals/${params.id}`
      : "/private/agents/proposals";
    window.location.replace(target);
  }
  return null;
}

function PrivateStaffGate({ children }: { children: ReactNode }) {
  const [pathname] = useLocation();
  const { isLoading, isValidated, hasToken } = useDebugAuth();
  const access = resolvePrivatePageAccess({
    pathname,
    isLoading,
    isValidated,
    hasToken,
    hasCachedStaffSession: !!getDebugToken(),
  });
  if (access === "deny") return <NotFound />;
  if (access === "pending") return <LoadingFallback />;
  return <>{children}</>;
}

export default function PrivateRouter() {
  return (
    <PrivateStaffGate>
      <Suspense fallback={<LoadingFallback />}>
        <Switch>
          <Route path="/private/component" component={ComponentGallery} />
          <Route path="/private/component-showcase" component={ComponentShowcase} />
          <Route path="/private/component-showcase/:componentType" component={ComponentShowcase} />
          <Route path="/private/component-showcase/:componentType/preview" component={ComponentPreview} />
          <Route path="/private/demo/:hash" component={ComponentSectionDemoPage} />
          <Route path="/private/entry-preview-frame/:contentType/:slug" component={EntryPreviewFrame} />
          <Route path="/private/page-preview" component={PagePreviewPage} />
          <Route path="/private/blog" component={BlogManageRedirect} />
          <Route path="/private/type/:contentType" component={ContentTypeManagePage} />
          <Route path="/private/databases" component={PrivateDatabases} />
          <Route path="/private/databases/:name" component={PrivateDatabases} />
          <Route path="/private/diagnostics/seo/organic" component={DiagnosticsPage} />
          <Route path="/private/diagnostics/seo-geo" component={SeoGeoRedirect} />
          <Route path="/private/diagnostics/ads/:platform" component={DiagnosticsPage} />
          <Route path="/private/diagnostics/:tab" component={DiagnosticsPage} />
          <Route path="/private/diagnostics" component={DiagnosticsPage} />
          <Route path="/private/redirects" component={PrivateRedirects} />
          <Route path="/private/variables" component={VariablesPage} />
          <Route path="/private/media-gallery" component={MediaGallery} />
          <Route path="/private/menu-editor/:menuName" component={MenuEditor} />
          <Route path="/private/molecules-showcase" component={MoleculesShowcase} />
          <Route path="/private/preview/:contentType/:slug" component={PrivatePreview} />
          <Route path="/private/ai-knowledge" component={AIKnowledge} />
          <Route path="/private/ai-knowledge-blocks" component={AIKnowledgeBlocks} />
          <Route path="/private/ai-conversations" component={AIConversations} />
          <Route path="/private/settings/ai/llms" component={AISettingsPage} />
          <Route path="/private/settings/ai/vector-db" component={AISettingsPage} />
          <Route path="/private/settings/ai/qdrant" component={VectorDbSettingsRedirect} />
          <Route path="/private/settings/ai/prompts" component={AISettingsPage} />
          <Route path="/private/settings/ai" component={AISettingsPage} />
          <Route path="/private/settings/seo/og" component={SeoGeoSettingsPage} />
          <Route path="/private/settings/seo/schema" component={SeoGeoSettingsPage} />
          <Route path="/private/settings/seo/llms-txt" component={SeoGeoSettingsPage} />
          <Route path="/private/settings/seo/search-console" component={SeoGeoSettingsPage} />
          <Route path="/private/settings/seo/indexnow" component={SeoGeoSettingsPage} />
          <Route path="/private/settings/seo/openrush" component={SeoGeoSettingsPage} />
          <Route path="/private/settings/seo/dataforseo" component={SeoGeoSettingsPage} />
          <Route path="/private/settings/seo" component={SeoGeoSettingsPage} />
          <Route path="/private/settings/ads/meta" component={AdsSettingsPage} />
          <Route path="/private/settings/ads/google" component={AdsSettingsPage} />
          <Route path="/private/settings/ads/targets" component={AdsSettingsPage} />
          <Route path="/private/settings/ads" component={AdsSettingsPage} />
          <Route path="/private/settings/ab-testing/:tab" component={AbTestingSettingsRedirect} />
          <Route path="/private/settings/ab-testing" component={AbTestingSettingsRedirect} />
          <Route path="/private/settings/locales" component={SettingsPage} />
          <Route path="/private/settings/migrations" component={SettingsPage} />
          <Route path="/private/settings/brand" component={SettingsPage} />
          <Route path="/private/settings/robots" component={SettingsPage} />
          <Route path="/private/settings/llms-txt" component={LlmsTxtSettingsRedirect} />
          <Route path="/private/settings/legal" component={SettingsPage} />
          <Route path="/private/settings/session" component={SettingsPage} />
          <Route path="/private/settings/server" component={SettingsPage} />
          <Route path="/private/settings" component={SettingsPage} />
          <Route path="/private/sync-log" component={SyncLogRedirect} />
          <Route path="/private/repository-sync" component={SyncLogPage} />
          <Route path="/private/cloud-sync" component={CloudSyncPage} />
          <Route path="/private/theme-editor" component={ThemeEditor} />
          <Route path="/private/component-insights" component={ComponentInsightsPage} />
          <Route path="/private/store/products" component={StoreProductsPage} />
          <Route path="/private/store/ecommerce" component={StoreEcommercePage} />
          <Route path="/private/store/product/:slug" component={StoreProductDetailPage} />
          <Route path="/private/store/conversions" component={ConversionsPage} />
          <Route path="/private/store/leads" component={LeadsPage} />
          <Route path="/private/tracking/ab-testing" component={TrackingPage} />
          <Route path="/private/tracking/sgtm" component={TrackingPage} />
          <Route path="/private/tracking/ipn" component={TrackingPage} />
          <Route path="/private/tracking/ga4" component={TrackingPage} />
          <Route path="/private/tracking/bigquery" component={TrackingPage} />
          <Route path="/private/tracking" component={TrackingPage} />
          <Route path="/private/security/roles" component={SecurityPage} />
          <Route path="/private/security/users" component={SecurityPage} />
          <Route path="/private/security/auth" component={SecurityPage} />
          <Route path="/private/security/captcha" component={SecurityPage} />
          <Route path="/private/security" component={SecurityPage} />
          <Route path="/private/mcp-server/connection" component={McpServerPage} />
          <Route path="/private/mcp-server/tools" component={McpServerPage} />
          <Route path="/private/mcp-server" component={McpServerPage} />
          <Route path="/private/agents/orgchart" component={AgentsOrgChartPage} />
          <Route path="/private/agents/rules" component={AgentsOrgChartPage} />
          <Route path="/private/agents/outcomes" component={AgentsOrgChartPage} />
          <Route path="/private/agents/evals" component={AgentsOrgChartPage} />
          <Route path="/private/agents/webhooks" component={AgentsOrgChartPage} />
          <Route path="/private/agents/webhook-logs" component={AgentsOrgChartPage} />
          <Route path="/private/agents/proposals/:id" component={AgentsOrgChartPage} />
          <Route path="/private/agents/proposals" component={AgentsOrgChartPage} />
          <Route path="/private/agents" component={AgentsRedirect} />
          <Route path="/private/server/error-log" component={ErrorLogPage} />
          <Route path="/private/server/performance" component={PerformancePage} />
          <Route path="/private/server" component={ServerLogsRedirect} />
          <Route path="/private/error-log" component={ServerLogsRedirect} />
          <Route path="/private/background-pipeline" component={BackgroundPipelinePage} />
          <Route path="/private/webhooks/:tab" component={WebhooksRedirect} />
          <Route path="/private/webhooks" component={WebhooksRedirect} />
          <Route path="/private/proposals/:id" component={ProposalsRedirect} />
          <Route path="/private/proposals" component={ProposalsRedirect} />
          <Route path="/private/overlays" component={PrivateOverlays} />
          <Route component={NotFound} />
        </Switch>
      </Suspense>
    </PrivateStaffGate>
  );
}
