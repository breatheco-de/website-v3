// Vite 8 compatibility audit (task-579, 2025-05-29)
//
// Server config options confirmed valid in Vite 8:
//
//   server.warmup.clientFiles / ssrFiles  — Valid (types line 2451-2459).
//   server.fs.deny                        — Valid (types line 2553).
//   server.fs.strict                      — Valid.
//
// Build config changes in this audit:
//
//   build.rollupOptions  →  build.rolldownOptions
//   `rollupOptions` is marked @deprecated in Vite 8 (types line 2090) and
//   silently aliased to rolldownOptions at runtime. Renamed here for forward
//   compatibility. Rolldown 1.0.2 (bundled with Vite 8) supports the same
//   output.manualChunks API — verified by running `vite build --ssr` (exit 0,
//   326 modules, 14s) and the ssr-check.sh smoke-test (PASS /en/, PASS /es/).
//
//   build.minify: 'terser'  →  'esbuild'
//   Terser minification of 9 662 modules takes >5 min in Vite 8 / Rolldown,
//   blocking CI/CD. esbuild minification completes in ~30 s and is the Vite 8
//   default. console/debugger stripping is handled via build.esbuildOptions.
import { defineConfig, type Plugin, searchForWorkspaceRoot } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";
import fs from "fs";
import { getPackageRoot, getProjectRoot } from "./shared/paths";
import {
  getSiteComponentSchemasPaths,
  shouldUseSiteSchemaStub,
  siteComponentRegistryExists,
} from "./shared/site-schema-stub-mode";
import { publicBundleGuardPlugin } from "./scripts/bundle-guard/plugin";

// Vite 6+ removed isSsrBuild from the defineConfig callback.
// Detect SSR build by checking the CLI arguments instead.
const isSsrBuild = process.argv.includes("--ssr");
const useSiteSchemaStub = shouldUseSiteSchemaStub();
const siteSchemaPaths = getSiteComponentSchemasPaths(getPackageRoot());

/**
 * Warns at build time when site_4geeks-com/component-registry is absent.
 * The build still succeeds — only shared /client components will be bundled.
 * Also notes when site Zod schemas are aliased to the stub bridge.
 */
function componentRegistryGuardPlugin(): Plugin {
  return {
    name: "component-registry-guard",
    apply: "build",
    buildStart() {
      if (!siteComponentRegistryExists()) {
        this.warn(
          "site_4geeks-com/component-registry not found — registry TSX files will not be bundled. " +
          "Build continues with shared /client components only.",
        );
      }
      if (useSiteSchemaStub) {
        this.warn(
          "Using shared/site-component-schemas.stub.ts (site bridge absent or WEBLIFY_SITE_SCHEMAS_STUB=1).",
        );
      }
    },
  };
}

/**
 * When packing/building without site content, resolve the compile-time site
 * Zod bridge to the stub so Vite never follows imports into site_*.
 */
function siteComponentSchemasStubPlugin(): Plugin {
  return {
    name: "site-component-schemas-stub",
    enforce: "pre",
    resolveId(source, importer) {
      if (!useSiteSchemaStub) return null;
      if (!source.includes("site-component-schemas")) return null;
      if (source.includes("site-component-schemas.stub")) return null;

      const isBare =
        source === "@shared/site-component-schemas" ||
        source === "./site-component-schemas" ||
        source === "./site-component-schemas.ts" ||
        source.endsWith("/site-component-schemas") ||
        source.endsWith("/site-component-schemas.ts");

      if (isBare) return siteSchemaPaths.stub;

      if (importer && (source.startsWith(".") || path.isAbsolute(source))) {
        const resolved = path.resolve(
          path.isAbsolute(source) ? source : path.join(path.dirname(importer), source),
        );
        const asTs = resolved.endsWith(".ts") ? resolved : `${resolved}.ts`;
        if (path.resolve(asTs) === path.resolve(siteSchemaPaths.real)) {
          return siteSchemaPaths.stub;
        }
      }
      return null;
    },
  };
}

/** Runs on `vite build` (client pass only), writes navigation-eager-manifest.json under the active site */
function navigationEagerManifestPlugin(isSsr: boolean): Plugin {
  return {
    name: "navigation-eager-manifest",
    apply: "build",
    async buildStart() {
      if (isSsr) return;
      if (!siteComponentRegistryExists() && !fs.existsSync(path.join(getProjectRoot(), "sites.yml"))) {
        this.warn(
          "Skipping navigation-eager-manifest — no site content / sites.yml under PROJECT_ROOT.",
        );
        return;
      }
      try {
        const { regenerateNavigationEagerManifest } = await import(
          "./server/navigation-eager-manifest.ts"
        );
        await regenerateNavigationEagerManifest();
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        this.warn(`navigation-eager-manifest skipped: ${message}`);
      }
    },
  };
}

// Stress / parallel `npm run dev` children can clobber the shared optimize-deps
// cache (deps_temp_* left behind, no deps/) → browser gets 504 Outdated Optimize
// Dep and "Failed to fetch dynamically imported module" for pages that import
// radix wrappers (DiagnosticsPage → Progress / RadioGroup). Isolate via env.
const viteCacheDir =
  process.env.VITE_CACHE_DIR?.trim() ||
  path.resolve(import.meta.dirname, "node_modules", ".vite");

export default defineConfig(async () => ({
  cacheDir: viteCacheDir,
  plugins: [
    siteComponentSchemasStubPlugin(),
    componentRegistryGuardPlugin(),
    navigationEagerManifestPlugin(isSsrBuild),
    publicBundleGuardPlugin(isSsrBuild),
    react({
      babel: {
        plugins: [
          ['babel-plugin-react-compiler', { target: '18' }],
        ],
      },
    }),
  ],
  resolve: {
    alias: {
      // More specific than `@shared` — forces stub when site content is absent / pack mode.
      ...(useSiteSchemaStub
        ? {
            "@shared/site-component-schemas": siteSchemaPaths.stub,
            [siteSchemaPaths.real]: siteSchemaPaths.stub,
          }
        : {}),
      "@": path.resolve(import.meta.dirname, "client", "src"),
      "@shared": path.resolve(import.meta.dirname, "shared"),
      "@assets": path.resolve(import.meta.dirname, "attached_assets"),
    },
  },
  root: path.resolve(import.meta.dirname, "client"),
  build: {
    outDir: isSsrBuild
      ? path.resolve(import.meta.dirname, "dist/server")
      : path.resolve(import.meta.dirname, "dist/public"),
    emptyOutDir: true,
    ssr: isSsrBuild ? "src/entry-server.tsx" : undefined,
    target: isSsrBuild ? "node18" : ["chrome89", "safari15", "firefox89", "edge89"],
    chunkSizeWarningLimit: 600,
    minify: 'esbuild',
    // Do not modulepreload every static dep of the entry. With SSR, CSS/LCP
    // must win early bandwidth; hydration JS can discover its graph later.
    // Keep only the bundler runtime — entry preload is injected at serve time
    // (see applyEntryModulePreload). Drops framer/charts/carousel/etc. hints.
    modulePreload: {
      resolveDependencies: (_filename, deps) =>
        deps.filter((dep) => {
          const name = dep.split("/").pop() ?? dep;
          return /^(rolldown-runtime|vite|modulepreload-polyfill)/.test(name);
        }),
    },
    // Vite 8: rollupOptions is deprecated in favour of rolldownOptions.
    // Rolldown (bundled with Vite 8) accepts the same manualChunks API.
    rolldownOptions: {
      output: {
        manualChunks(id) {
          // Vite's __vitePreload helper is a shared virtual module used by every
          // dynamic import. Rolldown otherwise co-locates it inside the first big
          // manualChunk (lucide), which forces the entry to statically import that
          // whole ~520 KB chunk just to get the helper — putting all of lucide on
          // the hydration critical path even when no critical module imports an
          // icon. Pin the helper to its own tiny chunk (kept in the modulePreload
          // allowlist below) so lucide stays dynamic-only / off the critical path.
          // Every group below pulls its dependencies in with it, so a group for an
          // admin-only library also captures any shared module it depends on, and
          // every public page then downloads the whole group. That is why there
          // are no charts/framer/carousel groups. React gets its own group so it
          // cannot be absorbed this way; react-dom/server stays out of it because
          // only SSR and tests import it. publicBundleGuardPlugin fails the build
          // when admin-only libraries reach the public bundle.
          if (
            !isSsrBuild &&
            /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/.test(id) &&
            !/[\\/]react-dom[\\/](server|cjs[\\/]react-dom-server)/.test(id)
          ) {
            return 'react-vendor';
          }
          if (id.includes('@tanstack')) {
            return 'tanstack';
          }
          if (id.includes('react-icons')) {
            return 'icons-react';
          }
          // One shared Lucide chunk instead of one HTTP request per icon.
          // Per-icon splitting looked good for unused-byte tree-shaking, but a
          // cold load (esp. Shift+reload) fans out dozens of tiny /assets/*.js
          // requests and trips the CDN edge rate limit (HTTP 429).
          // Tree-shaking still drops icons that nothing imports; this only
          // coalesces the icons that are in the graph into a single download.
          // @radix-ui and react-markdown stay per-importer (same unused-payload
          // concern as before — they pull larger shared runtimes).
          if (id.includes('node_modules/lucide-react') || id.includes('lucide-react/')) {
            return 'lucide';
          }
          if (id.includes('i18next') || id.includes('react-i18next')) {
            return 'i18n';
          }
          if (
            id.includes('node_modules/zod') ||
            id.includes('node_modules/react-hook-form') ||
            id.includes('@hookform/resolvers')
          ) {
            return 'forms';
          }
          if (
            id.includes('node_modules/date-fns') ||
            id.includes('node_modules/react-day-picker')
          ) {
            return 'date';
          }
        },
        // Client build: use rolldown's native advancedChunks instead of the
        // rollup-compat manualChunks above (which it ignores for this build when
        // advancedChunks is set). Reason: rolldown refuses to let manualChunks
        // relocate its injected __vitePreload helper (\0vite/preload-helper.js) and
        // co-locates it in the most-connected chunk (lucide), forcing the entry +
        // page chunks to statically import the whole ~520 KB icon chunk just to get
        // the helper — putting all of lucide on the hydration critical path even
        // though no critical module imports an icon. advancedChunks groups ARE
        // honored for the helper, so we pin it to its own tiny chunk and mirror the
        // manualChunks vendor groups here (one `lucide` group keeps all icons in a
        // single chunk — no per-icon 429 fan-out). SSR build keeps manualChunks.
        advancedChunks: isSsrBuild
          ? undefined
          : {
              // Patterns follow rolldown's documented form: no leading [\\/]
              // anchor before node_modules (the anchored form the manualChunks
              // above uses silently fails to match here). Priorities keep the
              // helper and react ahead of the broader library groups.
              groups: [
                { name: "vite-preload", test: /vite[\\/]preload-helper/, priority: 100 },
                { name: "react-vendor", test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/, priority: 50 },
                { name: "tanstack", test: /node_modules[\\/]@tanstack[\\/]/, priority: 40 },
                { name: "icons-react", test: /node_modules[\\/]react-icons[\\/]/, priority: 40 },
                { name: "lucide", test: /node_modules[\\/]lucide-react[\\/]/, priority: 40 },
                { name: "i18n", test: /node_modules[\\/](i18next|react-i18next)[\\/]/, priority: 40 },
                { name: "forms", test: /node_modules[\\/](zod|react-hook-form|@hookform[\\/]resolvers)[\\/]/, priority: 40 },
                { name: "date", test: /node_modules[\\/](date-fns|react-day-picker)[\\/]/, priority: 40 },
              ],
            },
      },
    },
  },
  // drop: strips console.* and debugger statements from the production bundle.
  // Must be at the root `esbuild` key — not inside `build` — per Vite 8 types.
  esbuild: {
    drop: ['console', 'debugger'],
    legalComments: 'none',
  },
  server: {
    fs: {
      strict: true,
      deny: ["**/.*"],
      // Preserve Vite's default workspace-root access (required for @shared/* imports and
      // any other out-of-root paths the app already depends on), then extend with the
      // component-registry folder so that registry-sourced TSX files are served in dev.
      // Note: explicitly setting `allow` replaces Vite's auto-detected workspace root,
      // so we must include it here via searchForWorkspaceRoot().
      allow: [
        searchForWorkspaceRoot(getPackageRoot()),
        path.resolve(getPackageRoot(), "client"),
        path.resolve(getPackageRoot(), "shared"),
        // Site registries live under the project root (may equal package root in monorepo).
        path.resolve(getProjectRoot()),
      ],
    },
    warmup: {
      clientFiles: [
        "./src/App.tsx",
        "./src/pages/page.tsx",
        "./src/components/SectionRenderer.tsx",
        "./src/components/Header.tsx",
      ],
      ssrFiles: [
        "./src/entry-server.tsx",
      ],
    },
  },
}));
