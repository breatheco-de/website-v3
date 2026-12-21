# Semantic search (embedded LanceDB)

Private databases can search by meaning, not only exact keywords. Vectors live in an embedded LanceDB store on local disk (no separate service, port, or Docker container) and are produced by a local embedding model.

## Stack

| Piece | Detail |
|---|---|
| Vector store | `@lancedb/lancedb`, embedded in the Node process. Dir `LANCEDB_PATH` (default `.cache/lancedb`, relative to the project root `WEBLIFY_PROJECT_ROOT`). Local disk only; never GCS. |
| Embeddings | Local `Xenova/all-MiniLM-L6-v2` (384-d, cosine) — **not** OpenRouter |
| Search helper | `server/database-search.ts` — shared by dashboard, FAQ `dynamic_entries.search`, future callers |
| Vector runtime | `server/vector-search.ts` (`syncIndex`, `upsertItem`, `search`, `vectorItemKey`, `getStatus`) |
| Index job | Sidequest `vector_index_sync` on queue `vector_index` (concurrency 1) — `server/jobs/definitions/vector-index-sync.ts` |
| Proposal backfill | Sidequest `proposal_search_backfill` on the same queue — `server/jobs/definitions/proposal-search-backfill.ts` |
| Enqueue | `server/vector-index-queue.ts` (`enqueueVectorIndexSync`, `enqueueProposalSearchBackfill`; web + worker only) |
| Job state | `server/db-job-state.ts` → `{contentRoot}/.db-job-state.json` (shared by web and worker; merge on write) |

**Cross-process:** the worker writes, web reads. Connections open with `readConsistencyInterval: 0`, so every web read sees the worker's latest commit with no restart.

## Indexing (incremental, in the worker)

- **Table name:** `<contentFolder>__<dbName>` (e.g. `site_4geeks-com__testimonials`). No legacy bare-name tables.
- **Row key:** `slug`, else `id`, else `c:` + sha1(locale + embedded text). Row `id` = key. Two identical rows (same locale + text) share one row.
- **Columns:** `id`, `vector` (384 × float32), `key`, `slug`, `locale`, `status`, `text_hash`.
- **Diff:** `text_hash` = sha1(model + fields + text). Only new/changed rows are embedded (batches of 32) and upserted (`mergeInsert` on `id`); rows no longer present are deleted. A model or `fields` change re-embeds everything in place. Drop-and-recreate only on admin rebuild.
- **Compaction:** after a sync that changed rows, the table is optimized and versions older than 10 minutes are pruned. Concurrent compactions conflict harmlessly (the next write retries).
- **Re-check:** after a pass the job compares the database copy's `fetched_at`; if it changed mid-run it runs again (max 3 passes).
- **Failures:** the job throws; Sidequest retries 5 attempts with exponential backoff (~2, 4, 8, 16 min). Final failure → index state `error`.
- **Worker down:** jobs wait in the queue; status shows `waiting_worker`. The web process never embeds a whole database.
- **Rebuild from scratch:** admin UI only (`POST /api/admin/vector-db/rebuild/:name`); sets `ready:false` → keyword matching until done. Not exposed via MCP.
- **Missing dir:** a wiped or new `.cache/lancedb` is rebuilt by startup reconcile; keyword matching serves meanwhile.

## Similar proposals index

Table `cms_proposals_<site>` (rows = content proposals: title, summary, rationale, tags, search text; `status` column). Written one proposal at a time on save (`upsertItem`, best effort). Startup reconcile queues `proposal_search_backfill` when the table holds fewer rows than the site has proposals (first boot after the switch, wiped disk). The backfill is incremental, so re-runs embed nothing.

## Triggers (all enqueue only)

| Trigger | Where |
|---|---|
| Fresh fetch of a vector-enabled database (TTL refresh, edits, content pull) | `DatabaseManager.fetchItems` |
| `vector_search` enabled or `fields` changed (UI or `create_or_update_database`) | `DatabaseManager.update` |
| Re-index button / `reindex_database` | `POST /api/databases/:name/reindex` |
| Startup (once): table missing, not ready, or row count ≠ last total; proposal table short | `server/vector-index-reconcile.ts` |
| Search finds no ready table or a missing one | `searchDatabaseItems` |

Turning vector search off keeps the table (Vector DB page labels it "Not in use"). Deleting a database deletes its table.

## Shared helper + cache

`searchDatabaseItems(dbName, q, { locale, limit })`:

- **Normalize query:** trim, lower-case, collapse whitespace before cache key.
- **Ceiling:** always search/cache at limit **100**; callers slice.
- **Lookup:** L1 memory → L2 GCS (`{contentFolder}/db-search-cache/{dbName}/{hash}.json`) → live vector/keyword → write-through L1+GCS when `semantic: true`.
- **Do not cache** keyword fallback (`semantic: false`).
- **Invalidate:** a sync that changed rows clears the GCS prefix and stamps index `changedAt`; each process drops L1 entries (and ignores GCS entries) written before `changedAt`. Unchanged syncs clear nothing. TTL ~7 days.
- **Table choice:** ready site-scoped table → else keyword fallback (`semantic_index_empty`) plus an enqueue. A partially built table is never searched.
- **Scores:** cosine similarity = 1 − cosine distance; higher = closer meaning.
- **Locale filter:** applied in the vector query (`locale = '…'`, quotes escaped) and again after resolving rows.
- **Dev without GCS:** memory-only.

FAQ sections store `dynamic_entries.search`. Resolve path: search ∩ permanent_filters → filter-only backfill to section limit → hardcoded first. Sync `resolveFaqItems` (JSON-LD) reads L1 only; cold → keyword.

## Search HTTP

`GET /api/databases/:name/search?q=…`

- Healthy semantic path: `{ items, count, semantic: true, scores }`
- Fallback: `{ semantic: false, fallback_reason, fallback_message }`
  - `vector_store_unavailable` — the embedded store failed to load (native module missing, storage dir not writable, or open failed)
  - `semantic_index_empty` — enabled but no usable index yet

Job status includes `search_cache.memoryEntries` (polled). GCS object count: `GET /api/databases/:name/search-cache-stats?includeGcs=1` (on demand only).

Non-effects: embeddings do not use `OPENROUTER_API_KEY`; keyword fallback still works when the store is off; FAQ Topics/Locations are **not** vector filters (intersect after search); vectors are never uploaded to GCS.

## When the store is off

If any database has `vector_search` enabled and the store cannot load, the persistent system alert `semantic_search_off` (warning, links to `/private/settings/ai/vector-db`) shows with the cause, and the Vector DB tab shows a red banner. It clears on its own once the store loads. Search keeps working with exact keywords. Prebuilt Droplet releases fail at build time if LanceDB's `linux-x64-gnu` native binary is missing.

## Config

Per-database YAML/config:

```yaml
vector_search:
  enabled: true
  fields: [title, description]  # fields concatenated into the embedded text
```

Staff enable fields under Private Databases → Settings → Field Mappings (this queues the first sync). Re-index via `POST /api/databases/:name/reindex` or Settings → AI → Vector DB.

## Staff / ops

| What | Where |
|---|---|
| Health UI | `/private/settings/ai/vector-db` (old `/private/settings/ai/qdrant` redirects) |
| Status API | `GET /api/admin/vector-db/status` (admin auth) — storage path, error + reason, tables (rows, bytes), per-DB index jobs, proposal index |
| Check API | `POST /api/admin/vector-db/test` — opens the store and lists tables |
| FAQ Props | Sparkles popover → `dynamic_entries.search` |
| Item CRUD (MCP) | `explain_site` topic `local_databases` — reindex after bank writes |
| Definition patches | `create_or_update_database` patches that enable/change `vector_search` auto-queue the sync (warning `vector_index_auto_queued`); no `reindex_database` needed |

**VPS:** no vector process. The store lives in `.cache/lancedb` under the project root; `.cache` is a persistent symlink across releases. Old Qdrant files (`.local/bin/qdrant`, `.cache/qdrant-storage`) are kept for one release so a rollback finds its vectors.

Locally the index job needs the worker: `npm run sidequest`.

## When to call this topic

Call `explain_site` with `semantic_search` before changing vector indexing, database search fallbacks/cache, FAQ section search, the similar-proposals index, LanceDB wiring, or the AI Settings Vector DB page. After local DB item CRUD, see `local_databases` and call `reindex_database` when needed (definition patches auto-queue).
