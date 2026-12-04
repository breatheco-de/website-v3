/**
 * Shared public/private page chunk loaders for SSR preload, client hydrate, and React.lazy.
 *
 * Magenta Suspense diagnostic proved the white flash is Router <Suspense> suspending on
 * React.lazy page chunks. Preload in main.tsx used a *different* import() promise than
 * lazy(), so hydrateRoot still suspended for a frame (or longer in Vite dev).
 *
 * Rule: preload and lazy MUST share the same Promise instance, marked with React's
 * thenable shape (`status: "fulfilled"`, `value`) after resolve. Never wrap that
 * promise in `.then`/`.catch`/async before handing it to lazy() — that creates a new
 * thenable and reintroduces the flash.
 */
import { createElement, type ComponentType } from "react";

type ModuleDefault<T> = { default: T };
type PageModule = ModuleDefault<ComponentType<any>>;

type FulfilledThenable<T> = Promise<T> & { status: "fulfilled"; value: T };
type RejectedThenable = Promise<never> & { status: "rejected"; reason: unknown };

let hmrConnected = true;

function waitForHmrReconnect(timeoutMs = 30_000): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window === "undefined" || hmrConnected) {
      resolve();
      return;
    }
    let timer: ReturnType<typeof setTimeout>;
    const onConnect = () => {
      clearTimeout(timer);
      window.removeEventListener("vite:ws:connect" as keyof WindowEventMap, onConnect);
      resolve();
    };
    window.addEventListener("vite:ws:connect" as keyof WindowEventMap, onConnect);
    timer = setTimeout(() => {
      window.removeEventListener("vite:ws:connect" as keyof WindowEventMap, onConnect);
      resolve();
    }, timeoutMs);
  });
}

if (typeof window !== "undefined") {
  window.addEventListener("vite:ws:connect" as keyof WindowEventMap, () => {
    hmrConnected = true;
  });
  window.addEventListener("vite:ws:disconnect" as keyof WindowEventMap, () => {
    hmrConnected = false;
  });
  window.addEventListener("vite:beforeFullReload" as keyof WindowEventMap, () => {
    hmrConnected = false;
  });
}

/** Tag a promise so React.lazy can unwrap it synchronously after preload await. */
function trackReactThenable<T>(promise: Promise<T>): Promise<T> {
  const tracked = promise as Promise<T> & { status?: string };
  if (tracked.status === "fulfilled" || tracked.status === "rejected") {
    return promise;
  }
  promise.then(
    (value) => {
      const ok = promise as FulfilledThenable<T>;
      ok.status = "fulfilled";
      ok.value = value;
    },
    (reason) => {
      const bad = promise as RejectedThenable;
      bad.status = "rejected";
      bad.reason = reason;
    },
  );
  return promise;
}

const cache = new Map<string, Promise<PageModule>>();

/**
 * Synchronously-readable resolved modules, populated when a cached import
 * settles. `preloadableComponent` reads this so that, once main.tsx (hydrate)
 * or entry-server (SSR) has awaited the chunk, the matching page renders
 * WITHOUT throwing to Suspense — which is what removes the white flash.
 *
 * React.lazy cannot do this: its initializer only flips to Resolved inside a
 * `.then` microtask, so it ALWAYS suspends for at least one tick on first
 * mount. The `status`/`value` tag that `trackReactThenable` sets is read by the
 * `use()` hook / RSC, never by React.lazy — which is why the earlier
 * shared-promise fix could not eliminate the flash.
 */
const resolvedModules = new Map<string, PageModule>();

async function importWithRetry(
  factory: () => Promise<PageModule>,
  retries = 3,
  delayMs = 600,
): Promise<PageModule> {
  let lastErr: unknown;
  for (let left = retries; left >= 0; left--) {
    try {
      return await factory();
    } catch (err) {
      lastErr = err;
      if (left <= 0) break;
      if (typeof window !== "undefined" && !hmrConnected) {
        await waitForHmrReconnect();
      }
      const backoff = delayMs * (4 - left);
      await new Promise<void>((resolve) => setTimeout(resolve, backoff));
    }
  }
  throw lastErr;
}

/**
 * Canonical cached promise (same reference for preload + React.lazy).
 * Must NOT wrap in an async function / .then before returning to lazy().
 */
function cachedPageImport(key: string, factory: () => Promise<PageModule>): Promise<PageModule> {
  let pending = cache.get(key);
  if (!pending) {
    pending = trackReactThenable(importWithRetry(factory));
    cache.set(key, pending);
    pending.then(
      (mod) => {
        resolvedModules.set(key, mod);
      },
      () => {
        if (cache.get(key) === pending) cache.delete(key);
      },
    );
  }
  return pending;
}

/** Stable keys shared between each loader and its preloadable route component. */
const PAGE_KEYS = {
  template: "template-page",
  contentTypeDetail: "content-type-detail",
  databaseSingle: "database-single",
  previewFrame: "preview-frame",
  privateRouter: "private-router",
  terms: "terms-page",
  privacy: "privacy-page",
} as const;

export function loadTemplatePageChunk(): Promise<PageModule> {
  return cachedPageImport(PAGE_KEYS.template, () => import("@/pages/page"));
}

export function loadContentTypeDetailChunk(): Promise<PageModule> {
  return cachedPageImport(PAGE_KEYS.contentTypeDetail, () => import("@/pages/ContentTypeDetail"));
}

export function loadDatabaseSinglePageChunk(): Promise<PageModule> {
  return cachedPageImport(PAGE_KEYS.databaseSingle, () => import("@/pages/DatabaseSinglePage"));
}

export function loadPreviewFrameChunk(): Promise<PageModule> {
  return cachedPageImport(PAGE_KEYS.previewFrame, () => import("@/pages/PreviewFrame"));
}

export function loadPrivateRouterChunk(): Promise<PageModule> {
  return cachedPageImport(PAGE_KEYS.privateRouter, () => import("@/pages/PrivateRouter"));
}

export function loadTermsPageChunk(): Promise<PageModule> {
  return cachedPageImport(PAGE_KEYS.terms, () => import("@/pages/TermsPage"));
}

export function loadPrivacyPageChunk(): Promise<PageModule> {
  return cachedPageImport(PAGE_KEYS.privacy, () => import("@/pages/PrivacyPage"));
}

/**
 * Build a route component that renders the chunk SYNCHRONOUSLY when it is
 * already cached (no Suspense throw), and otherwise suspends via the shared
 * promise for client-side navigation to a not-yet-loaded route.
 *
 * Use this instead of React.lazy for any page on the SSR hydration path:
 * entry-server and main.tsx await the chunk before renderToPipeableStream /
 * hydrateRoot, so the module is already in `resolvedModules` on the first
 * render → no suspension → no white flash on hard refresh.
 */
export function preloadableComponent(
  key: string,
  load: () => Promise<PageModule>,
): ComponentType<any> {
  function PreloadableRoute(props: Record<string, unknown>) {
    const mod = resolvedModules.get(key);
    if (mod) return createElement(mod.default, props);
    // Not cached yet (first client-side navigation to this route): suspend on
    // the shared promise. React attaches its own .then to re-render on resolve.
    throw load();
  }
  PreloadableRoute.displayName = `Preloadable(${key})`;
  return PreloadableRoute;
}

export const TemplatePageRoute = preloadableComponent(
  PAGE_KEYS.template,
  loadTemplatePageChunk,
);
export const ContentTypeDetailRoute = preloadableComponent(
  PAGE_KEYS.contentTypeDetail,
  loadContentTypeDetailChunk,
);
export const DatabaseSinglePageRoute = preloadableComponent(
  PAGE_KEYS.databaseSingle,
  loadDatabaseSinglePageChunk,
);
export const PreviewFrameRoute = preloadableComponent(
  PAGE_KEYS.previewFrame,
  loadPreviewFrameChunk,
);
export const PrivateRouterRoute = preloadableComponent(
  PAGE_KEYS.privateRouter,
  loadPrivateRouterChunk,
);
