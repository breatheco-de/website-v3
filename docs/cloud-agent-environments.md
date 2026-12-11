# Cloud agent environments (real site content)

How to run **Grok Build** Cloud Agents (formerly Cursor Cloud Agents) and **Claude Code** remote against an **exact replica** of site content — not the CI fixture stub.

## Why

`site_*` folders and `sites.yml` are **gitignored** in `website-v3`. Production content lives in Git (`breatheco-de/website-content-folders` and related remotes) and the live site list in GCS (`multisite-global/sites.yml`).

CI seeds [`fixtures/ci/`](../fixtures/ci/) so unit tests can run without private content. That stub is **not** enough for most content bugs (locale merge, registry drift, redirects, funnel fields, etc.). Cloud sessions need the real YAML tree.

## Layout

Cloud VMs should look like this:

```text
…/workspace/
  website-v3/                 ← app engine
  website-content-folders/    ← content Git clone (sibling)
```

From `website-v3`:

```bash
npm run cloud:content
```

That script ([`scripts/cloud-content-setup.sh`](../scripts/cloud-content-setup.sh)):

1. Finds the content clone at `../website-content-folders` or `$CONTENT_DIR`
2. Fetches Git and uses **latest `origin/main`** (or a pinned ref — see below)
3. Symlinks each `site_*` from the content clone into the app root
4. Installs `sites.yml` from the **content repo root** (cloud overwrites; see below)
5. Runs `npm ci` when needed, then `check:sites-yml`, `check:sites`, `ensure:registry`
6. Prints the **content SHA** and a pass/fail status

**How the content repo is chosen:** the cloud **environment** attaches/clones it. The empty app checkout cannot invent the URL. For 4Geeks, attach `breatheco-de/website-content-folders` (it holds `site_4geeks-com`, `site_4geeks-florida`, `site_business-4geeks`). Root `sites.yml` in that repo is the cloud copy of GCS.

### Useful knobs

| Knob | Meaning |
|------|---------|
| `CONTENT_DIR` | Absolute path to the content clone (default: `../website-content-folders`) |
| `CONTENT_REF` or `--ref <sha-or-branch>` | Pin content to a past commit / branch (default: `origin/main`) |
| `--reset` | Hard-reset the content clone to the ref, `git clean -fd`, and replace real `site_*` dirs with symlinks |
| `CAXTON_CLOUD_REMOTE=1` | Treat this run as cloud (overwrite `sites.yml`; same family as `CLAUDE_CODE_REMOTE` / `CURSOR_CLOUD`) |

Examples:

```bash
# Latest main
npm run cloud:content

# Exact content revision for a bug
npm run cloud:content -- --ref abcdef1

# Clean replica (discards local content-clone edits)
npm run cloud:content -- --reset
npm run cloud:content -- --reset --ref abcdef1
```

**Do not use `npm run content:pull`** when this sibling-clone layout is active — links already point at the content Git tree.

`cloud:content` also symlinks `website-content-folders/node_modules` → the app’s `node_modules` so Zod schemas under the content realpath resolve during `ensure:registry` / boot.

### `sites.yml` behaviour

- **Cloud remote** (`CLAUDE_CODE_REMOTE`, `CURSOR_CLOUD`, or `CAXTON_CLOUD_REMOTE` true/1): always copy content-repo `sites.yml` into the app (overwrite).
- **Otherwise:** copy only if the app file is missing; if it already exists, leave it and warn when it drifts from the content clone.

Real `site_*` directories (old pull/fixture) are **never** replaced unless you pass `--reset`.

### Setup failure policy

In cloud, a failed `cloud:content` must **stop** the session/Build (non-zero exit) so agents do not “fix” bugs on an empty tree. Local Claude without the remote flag does not run the hook.

---

## Grok Build (Cloud Agents; formerly Cursor Cloud)

Vendor UI: [Cloud environment setup](https://cursor.com/docs/cloud-agent/setup) (multi-repo environments).

### Create / edit the environment

1. Open the **Cloud Agents** dashboard → **Environments** → create or edit.
2. Connect GitHub if needed.
3. **Select both repositories** (this is what clones content — not autodetection from the app):
   - `breatheco-de/website-v3`
   - `breatheco-de/website-content-folders`
4. Point the environment’s **environment.json** at this repo’s [`.cursor/environment.json`](../.cursor/environment.json) (versioned Install script + `CAXTON_CLOUD_REMOTE=1`). If the dashboard asks you to paste Install instead, use the same command from that file.
5. Save and open the **Builds** tab. Confirm the Build is green before relying on the environment.
6. Team members need **read** access to the content repo (and **write** if agents will push content fixes).

### Versioned [`.cursor/environment.json`](../.cursor/environment.json)

Shipped in the app repo so the Install script stays in git:

- `install` — `export CAXTON_CLOUD_REMOTE=1`, then `npm ci && npm run cloud:content` (cds into `website-v3` when the workspace root is the multi-repo parent).
- `repositoryDependencies` — `github.com/breatheco-de/website-content-folders` so the agent’s git token can reach that repo.

`repositoryDependencies` grants **credentials**; it does **not** replace selecting the content repo in the environment’s repository list so it is cloned as a sibling. Keep both.

---

## Claude Code remote

1. Attach **both** repos to the org/remote environment so they sit as siblings (`website-v3` and `website-content-folders`).
2. [`.claude/settings.json`](../.claude/settings.json) **SessionStart** runs `npm run cloud:content` when `CLAUDE_CODE_REMOTE=true` (or `1`).
3. On failure the hook **exits non-zero** (hard fail) with the script’s fix text.
4. Local Claude Code (`CLAUDE_CODE_REMOTE` unset): the hook is a **no-op** (exit 0). Laptop `npm run dev` is unchanged.

---

## Day-to-day for agents

1. Confirm content is ready: status from the last `cloud:content`, or re-run it.
2. For “broken after content publish” bugs, pin the content SHA:  
   `npm run cloud:content -- --ref <sha>`
3. Reproduce and diagnose against the linked `site_*` tree.
4. **Choose where to PR** after diagnosis:
   - **Engine / Caxton** → PR on `website-v3` only. Never stage gitignored `site_*` or `sites.yml` into that PR.
   - **Content (YAML, registries, site copy)** → commit and push **inside** `../website-content-folders`, then report **`commitSha`**. This is the in-place form of Path B in [`.cursor/rules/site-content-github.mdc`](../.cursor/rules/site-content-github.mdc).
   - **Both** → two separate deliveries (app PR + content SHA), not one mixed app commit.
5. Content edits used only for reproduction can be discarded with `--reset`; they must not land in the Caxton PR.

---

## Ops notes

- **Content-repo root `sites.yml`** is dual-maintained with GCS `multisite-global/sites.yml`. When you add a site, update **both**. `cloud:content` warns if a `site_*` folder is missing from `sites.yml`.
- **Media / GCS objects** are out of scope for this setup (v1 = YAML + registries). Image/DAM bugs may still need GCS credentials separately.
- CI continues to use fixtures; this path is for cloud bug reproduction and full-stack checks on real content.

---

## Troubleshooting

| Symptom | Fix |
|---------|-----|
| `Content clone not found` | Attach/clone `website-content-folders` as a sibling, or set `CONTENT_DIR` |
| `Missing …/sites.yml` | Ensure content repo root has `sites.yml` (GCS copy); pull latest `main` |
| `exists as a real directory` | Pass `--reset` in cloud, or remove the real folder so a symlink can be created |
| Health check FAIL in cloud | Read the status block; fix clone/ref/`sites.yml`; re-run until PASS |
| Grok Build red | Open Builds logs; Install script must `cd website-v3 && npm ci && npm run cloud:content` with `CAXTON_CLOUD_REMOTE=1` |
| Wrong content for a bug | `npm run cloud:content -- --reset --ref <known-bad-sha>` |
| Accidentally used fixtures only | Do not copy `fixtures/ci` for cloud repro; use `cloud:content` |

## Related

- [`AGENTS.md`](../AGENTS.md) — short Cloud sessions pointer
- [`.cursor/rules/site-content-github.mdc`](../.cursor/rules/site-content-github.mdc) — content push Path A/B
- [`docs/multi-site.md`](multi-site.md) — `sites.yml` fields
- [`INSTALL.md`](../INSTALL.md) — local `content:pull` (not the cloud sibling layout)
