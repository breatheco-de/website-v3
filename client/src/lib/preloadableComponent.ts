/**
 * Sync-if-cached lazy components for route pages.
 *
 * React.lazy always suspends for at least one microtask on first render, even
 * when the underlying module is already in the browser's module cache. Under a
 * `<Suspense fallback={null}>` that one tick blanks #root during hydration — the
 * page "blink". Awaiting a bare `import()` before hydrateRoot does NOT help,
 * because React.lazy tracks its own separate promise (the "two import promises"
 * problem): the preload and the lazy wrapper never share state.
 *
 * preloadableComponent fixes that: the component and its preload() read the SAME
 * resolved-module cache. Once preload() has resolved (awaited before
 * hydrateRoot), the component renders synchronously — no suspend, no blink.
 * Before it resolves it suspends on that same promise, so nothing double-loads.
 */
import { createElement, lazy } from "react";
import type { ComponentType, LazyExoticComponent } from "react";

// ── HMR-aware import retry (dev) ─────────────────────────────────────────────
// When the Vite HMR socket is down (server restarting), pause import retries
// until it reconnects rather than burning retries against a dead server.
let _hmrConnected = true;

function _waitForHmrReconnect(timeoutMs = 30_000): Promise<void> {
  return new Promise((resolve) => {
    if (_hmrConnected) {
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
    _hmrConnected = true;
  });
  window.addEventListener("vite:ws:disconnect" as keyof WindowEventMap, () => {
    _hmrConnected = false;
  });
  window.addEventListener("vite:beforeFullReload" as keyof WindowEventMap, () => {
    _hmrConnected = false;
  });
}

/** Wraps a dynamic-import factory with HMR-aware backoff retry. */
export function withImportRetry<T>(
  factory: () => Promise<T>,
  retries = 3,
  delay = 600,
): () => Promise<T> {
  return () => {
    const attempt = (n: number): Promise<T> =>
      factory().catch(async (err) => {
        if (n <= 0) throw err;
        if (!_hmrConnected) {
          await _waitForHmrReconnect();
        }
        const backoff = delay * (4 - n);
        await new Promise<void>((resolve) => setTimeout(resolve, backoff));
        return attempt(n - 1);
      });
    return attempt(retries);
  };
}

/** React.lazy + HMR-aware retry (unchanged behavior; for non-preloaded routes). */
export function lazyWithRetry<T extends ComponentType<any>>(
  factory: () => Promise<{ default: T }>,
): LazyExoticComponent<T> {
  return lazy(withImportRetry(factory));
}

type ModuleState<P> =
  | { status: "pending"; promise: Promise<void> }
  | { status: "resolved"; Component: ComponentType<P> }
  | { status: "rejected"; error: unknown };

export type PreloadableComponent<P> = ComponentType<P> & {
  /** Resolve (and cache) the module. Await before hydrateRoot to render sync. */
  preload: () => Promise<void>;
};

export function preloadableComponent<P extends object>(
  factory: () => Promise<{ default: ComponentType<P> }>,
): PreloadableComponent<P> {
  const load = withImportRetry(factory);
  let state: ModuleState<P> | null = null;

  const start = (): Promise<void> => {
    if (state?.status === "resolved") return Promise.resolve();
    if (state?.status === "pending") return state.promise;
    const promise = load().then(
      (mod) => {
        state = { status: "resolved", Component: mod.default };
      },
      (error) => {
        state = { status: "rejected", error };
        throw error;
      },
    );
    state = { status: "pending", promise };
    return promise;
  };

  const Component = ((props: P) => {
    if (state?.status === "resolved") {
      return createElement(state.Component, props);
    }
    if (state?.status === "rejected") {
      throw state.error;
    }
    // Pending or not started → suspend on the shared promise (never double-loads).
    throw start();
  }) as PreloadableComponent<P>;

  Component.preload = start;
  return Component;
}
