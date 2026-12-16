# Caxton CLI

Thin orchestrator for create / resume / agentic install. CMS logic stays in `server/`, `mcp-server/`, and `shared/`.

## Local link

From the monorepo root (PACKAGE_ROOT = PROJECT_ROOT):

```bash
npm run caxton
# or
npx tsx cli/src/index.ts
```

After `npm run build`, the published entry is `dist/cli.js` (`bin`: `caxton-cms`). From the repo root, `npm link` then run `caxton-cms` from any folder.

Dev start uses `cwd` = your site folder (`WEBLIFY_PROJECT_ROOT`) and passes the engine `tsconfig.json` so `@shared/*` aliases still resolve when the site is not the monorepo (npm link / npx from another directory).

**Site path:** default is cwd. To point at another folder without `cd`:

```bash
WEBLIFY_PROJECT_ROOT=/path/to/my-site npx caxton-cms
```

See `.env.example` and [INSTALL.md](../INSTALL.md) (Caxton CLI / package paths). There is no `--path` flag.

**Existing `site_*` without `sites.yml`:** Caxton detects content folders and registers **localhost** by default (no public domain required). Rename later in Site Manager. Non-interactive:

```bash
# one site_* folder → localhost
caxton-cms --yes
# several — pick one for localhost
caxton-cms --yes --slug my-site
```

**Incomplete install checklist:** the same mandatory fields as Marketplace (first admin, site name, host) are shared across UI, CLI, and MCP. `caxton-cms` only prompts for what is still missing; `--yes` / name-host flags fill the rest. Never invent a public domain for local first run.

**Quiet by default.** After start you get plain-English steps for the agent you chose. Full engine / Vite logs:

```bash
DEBUG=true npm run caxton
# or
npx caxton-cms --debug
```

**Interactive prompts** use arrow keys (yes/no, Local vs Cloud). `NO_COLOR=1` disables ANSI. Non-TTY / `--yes` / flags skip menus.

## Flags

See `npx caxton-cms --help`.

## Agentic (dev only)

You pick an agent first; then Caxton prints **only** that agent’s instructions:

- **Local (Cursor / Claude Code):** site URL (`http://127.0.0.1:<port>`), `…/mcp`, and a connection secret. Caxton starts the MCP process for you.
- **Cloud (Claude.ai / ChatGPT):** opens a Cloudflare quick tunnel, starts MCP with `SITE_URL` / `MCP_PUBLIC_URL` set to **that** tunnel origin (so OAuth matches the rotating hostname), prints the connector URL **and** connection token (paste both in the wizard). If the public link fails, falls back to Local instructions.

After the agent successfully connects (first MCP `initialize`), Caxton prints a tip to start chatting (e.g. “Help me configure my site”).

**New install:** finish mandatory setup (site name + localhost host + first admin) via Debug bubble, CLI prompts, or MCP `apply_site_setup`. Seal waits until the mandatory set is complete; the connection token is shown once for optional MCP.

**Dev mint:** `npx caxton-cms token` (or `token --user <name>`; project folder; Caxton stopped). Refused in production only — sealed installs can still rotate the local token (does not reopen UI bootstrap). Same token unlocks staff sign-in and MCP for the local bootstrap user. See [https://caxton.alesanchezr.com/advanced/connection-tokens](https://caxton.alesanchezr.com/advanced/connection-tokens).

New projects default to `PORT=5050` (macOS AirPlay often owns `:5000`). Always open `http://127.0.0.1:<port>` — not `localhost` — when testing on a Mac.

Do not put trycloudflare URLs into `.env` — they change every restart; Caxton sets them for the MCP session only.

## Production

`caxton-cms --production` wraps `scripts/start-production.sh` when present. Pin the package version in deploys. See [https://caxton.alesanchezr.com/advanced/migrate-to-npx-caxton](https://caxton.alesanchezr.com/advanced/migrate-to-npx-caxton).
