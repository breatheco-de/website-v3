/**
 * Public page route components, as sync-if-cached preloadable components.
 *
 * These are the SAME component instances used by App.tsx routes AND warmed by
 * resolvePublicPageChunkLoads() before hydrateRoot. Because the route and its
 * preload share one resolved-module cache, an awaited preload makes the route
 * render synchronously during hydration — no React.lazy microtask suspend, no
 * blank #root (the page "blink").
 *
 * Non-public routes (PreviewFrame, PrivateRouter, Terms, Privacy) stay on plain
 * lazyWithRetry in App.tsx — they are rarer and not blink-sensitive paths.
 */
import { preloadableComponent } from "./preloadableComponent";

export const TemplatePageRoute = preloadableComponent(() => import("@/pages/page"));
export const ContentTypeDetailRoute = preloadableComponent(
  () => import("@/pages/ContentTypeDetail"),
);
export const DatabaseSinglePageRoute = preloadableComponent(
  () => import("@/pages/DatabaseSinglePage"),
);
