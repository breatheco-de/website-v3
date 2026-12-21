import type { Connection, Table } from "@lancedb/lancedb";
import { getProjectRoot } from "@shared/paths";
import { createHash } from "crypto";
import fs from "fs";
import path from "path";
import { child } from "./logger";
const log = child({ module: "vector-search" });

/** Relative to the durable project root (WEBLIFY_PROJECT_ROOT), not the engine package cwd. */
const DEFAULT_LANCEDB_PATH = ".cache/lancedb";
const VECTOR_SIZE = 384;
const EMBEDDING_MODEL = "Xenova/all-MiniLM-L6-v2";
const BATCH_SIZE = 32;
const DELETE_CHUNK = 500;
/** Single-row upserts (proposal index) between compactions of one table. */
const UPSERTS_PER_OPTIMIZE = 50;
/** Versions newer than this survive optimize so in-flight reads in another process keep their files. */
const VERSION_RETENTION_MS = 10 * 60_000;

const AVAILABILITY_TTL_MS = 30_000;

export type VectorStoreUnavailableReason = "module_load" | "storage_not_writable" | "open_failed";

type LanceModule = typeof import("@lancedb/lancedb");
type ArrowModule = typeof import("apache-arrow");

let _dbPath = process.env.LANCEDB_PATH || DEFAULT_LANCEDB_PATH;
let _connection: Promise<{ lance: LanceModule; conn: Connection }> | null = null;
let _schema: unknown = null;
const _tables = new Map<string, Table>();
const _upsertsSinceOptimize = new Map<string, number>();

let _embedder: ((texts: string[]) => Promise<number[][]>) | null = null;
let _embedderLoading: Promise<void> | null = null;
let _available: boolean | null = null;
let _availabilityCheckedAt = 0;
let _unavailable: { reason: VectorStoreUnavailableReason; error: string } | null = null;
let _simulatedFailure: VectorStoreUnavailableReason | null = null;
const missingWarned = new Set<string>();

class VectorStoreUnavailableError extends Error {
  constructor(
    readonly reason: VectorStoreUnavailableReason,
    message: string,
  ) {
    super(message);
  }
}

function resetConnection(): void {
  _tables.forEach((t) => {
    try {
      t.close();
    } catch {
      /* already closed */
    }
  });
  _tables.clear();
  _upsertsSinceOptimize.clear();
  _connection = null;
}

/** Test hook: point the store at a temp dir, swap the embedder, or simulate a load failure. */
export function __setVectorSearchTestDoubles(doubles: {
  dbPath?: string;
  embedder?: (texts: string[]) => Promise<number[][]>;
  unavailable?: VectorStoreUnavailableReason;
} | null): void {
  resetConnection();
  _dbPath = doubles?.dbPath ?? (process.env.LANCEDB_PATH || DEFAULT_LANCEDB_PATH);
  _embedder = doubles?.embedder ?? null;
  _embedderLoading = null;
  _available = null;
  _availabilityCheckedAt = 0;
  _unavailable = null;
  _simulatedFailure = doubles?.unavailable ?? null;
  missingWarned.clear();
}

async function getEmbedder(): Promise<(texts: string[]) => Promise<number[][]>> {
  if (_embedder) return _embedder;

  if (!_embedderLoading) {
    _embedderLoading = (async () => {
      const { pipeline, env } = await import("@xenova/transformers");
      env.allowLocalModels = false;
      env.cacheDir = ".cache/xenova-models";
      const pipe = await pipeline("feature-extraction", EMBEDDING_MODEL);

      _embedder = async (texts: string[]): Promise<number[][]> => {
        const output = await pipe(texts, { pooling: "mean", normalize: true });
        const data: number[][] = [];
        const dims = output.dims;
        const batchSize = dims[0];
        const vecSize = dims[dims.length - 1];
        for (let i = 0; i < batchSize; i++) {
          data.push(Array.from(output.data.slice(i * vecSize, (i + 1) * vecSize) as Float32Array));
        }
        return data;
      };

      log.info(`[vector-search] Local embedding model "${EMBEDDING_MODEL}" loaded`);
    })();
  }

  await _embedderLoading;
  return _embedder!;
}

function absoluteDbPath(): string {
  return path.resolve(getProjectRoot(), _dbPath);
}

async function getConnection(): Promise<{ lance: LanceModule; conn: Connection }> {
  if (_simulatedFailure) {
    throw new VectorStoreUnavailableError(_simulatedFailure, `Simulated ${_simulatedFailure}`);
  }
  if (!_connection) {
    _connection = (async () => {
      let lance: LanceModule;
      try {
        lance = await import("@lancedb/lancedb");
      } catch (err) {
        throw new VectorStoreUnavailableError("module_load", err instanceof Error ? err.message : String(err));
      }
      const dir = absoluteDbPath();
      try {
        fs.mkdirSync(dir, { recursive: true });
        fs.accessSync(dir, fs.constants.W_OK);
      } catch (err) {
        throw new VectorStoreUnavailableError(
          "storage_not_writable",
          `${dir}: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
      try {
        const conn = await lance.connect(dir, { readConsistencyInterval: 0 });
        return { lance, conn };
      } catch (err) {
        throw new VectorStoreUnavailableError("open_failed", err instanceof Error ? err.message : String(err));
      }
    })();
    _connection.catch(() => {
      _connection = null;
    });
  }
  return _connection;
}

async function getSchema(): Promise<unknown> {
  if (_schema) return _schema;
  const arrow: ArrowModule = await import("apache-arrow");
  _schema = new arrow.Schema([
    new arrow.Field("id", new arrow.Utf8(), false),
    new arrow.Field(
      "vector",
      new arrow.FixedSizeList(VECTOR_SIZE, new arrow.Field("item", new arrow.Float32(), true)),
      false,
    ),
    new arrow.Field("key", new arrow.Utf8(), true),
    new arrow.Field("slug", new arrow.Utf8(), true),
    new arrow.Field("locale", new arrow.Utf8(), true),
    new arrow.Field("status", new arrow.Utf8(), true),
    new arrow.Field("text_hash", new arrow.Utf8(), true),
  ]);
  return _schema;
}

function setAvailability(next: boolean, failure?: { reason: VectorStoreUnavailableReason; error: string }): void {
  const changed = _available !== next;
  _available = next;
  _availabilityCheckedAt = Date.now();
  _unavailable = next ? null : failure ?? _unavailable;
  if (changed && !next && _unavailable) {
    log.error(_unavailable, "[vector-search] Vector store unavailable — search falls back to keywords");
  }
}

function failureOf(err: unknown): { reason: VectorStoreUnavailableReason; error: string } {
  if (err instanceof VectorStoreUnavailableError) return { reason: err.reason, error: err.message };
  return { reason: "open_failed", error: err instanceof Error ? err.message : String(err) };
}

export async function isAvailable(): Promise<boolean> {
  const now = Date.now();
  if (_available !== null && now - _availabilityCheckedAt < AVAILABILITY_TTL_MS) {
    return _available;
  }
  try {
    await getConnection();
    setAvailability(true);
  } catch (err) {
    setAvailability(false, failureOf(err));
  }
  return _available as boolean;
}

/** Why the store is unavailable (null while it is healthy or never checked). */
export function getUnavailableReason(): { reason: VectorStoreUnavailableReason; error: string } | null {
  return _available === false ? _unavailable : null;
}

function resetAvailabilityCache(): void {
  _availabilityCheckedAt = 0;
}

export interface VectorSearchCollectionStatus {
  name: string;
  rows: number;
  bytes: number;
}

export interface VectorSearchStatus {
  available: boolean;
  storage_path: string;
  embedding_model: string;
  vector_size: number;
  distance: "Cosine";
  error: string | null;
  error_reason: VectorStoreUnavailableReason | null;
  collections: VectorSearchCollectionStatus[];
  embedder_loaded: boolean;
}

/** Fresh health check for the admin UI — bypasses the availability TTL cache. */
export async function getStatus(): Promise<VectorSearchStatus> {
  resetAvailabilityCache();
  const base: Omit<VectorSearchStatus, "available" | "error" | "error_reason" | "collections"> = {
    storage_path: absoluteDbPath(),
    embedding_model: EMBEDDING_MODEL,
    vector_size: VECTOR_SIZE,
    distance: "Cosine",
    embedder_loaded: _embedder !== null,
  };

  try {
    const { conn } = await getConnection();
    const names = await conn.tableNames();
    const collections: VectorSearchCollectionStatus[] = [];
    for (const name of names) {
      try {
        const stats = await (await openTable(name)).stats();
        collections.push({ name, rows: stats.numRows, bytes: stats.totalBytes });
      } catch {
        collections.push({ name, rows: 0, bytes: 0 });
      }
    }
    setAvailability(true);
    return { ...base, available: true, error: null, error_reason: null, collections };
  } catch (err) {
    const failure = failureOf(err);
    setAvailability(false, failure);
    return { ...base, available: false, error: failure.error, error_reason: failure.reason, collections: [] };
  }
}

/** Site-scoped table name: `<contentFolder>__<dbName>`. Accepts a folder name or a content root path. */
export function siteCollectionName(contentFolderOrRoot: string, dbName: string): string {
  const folder = path.basename(contentFolderOrRoot).replace(/[^A-Za-z0-9_-]+/g, "-");
  return `${folder}__${dbName}`;
}

function isMissingTableError(err: unknown): boolean {
  const text = err instanceof Error ? err.message : String(err);
  return /was not found|not found|does not exist/i.test(text);
}

async function openTable(name: string): Promise<Table> {
  const cached = _tables.get(name);
  if (cached?.isOpen()) return cached;
  const { conn } = await getConnection();
  const table = await conn.openTable(name);
  _tables.set(name, table);
  return table;
}

/** Open the table, or null when it does not exist. Throws when the store is unavailable. */
async function openTableIfExists(name: string): Promise<Table | null> {
  try {
    return await openTable(name);
  } catch (err) {
    if (err instanceof VectorStoreUnavailableError) throw err;
    if (isMissingTableError(err)) {
      _tables.delete(name);
      return null;
    }
    throw err;
  }
}

async function ensureTable(name: string): Promise<Table> {
  const existing = await openTableIfExists(name);
  if (existing) return existing;
  const { conn } = await getConnection();
  const table = await conn.createEmptyTable(name, (await getSchema()) as never, { mode: "create", existOk: true });
  _tables.set(name, table);
  log.info(`[vector-search] Created table "${name}" (size=${VECTOR_SIZE})`);
  return table;
}

export async function collectionExists(name: string): Promise<boolean> {
  return (await openTableIfExists(name)) !== null;
}

/** Row count, or null when the table does not exist. Throws when the store is unavailable. */
export async function getCollectionPointCount(name: string): Promise<number | null> {
  const table = await openTableIfExists(name);
  if (!table) return null;
  try {
    return await table.countRows();
  } catch (err) {
    if (isMissingTableError(err)) {
      _tables.delete(name);
      return null;
    }
    throw err;
  }
}

export async function listCollections(): Promise<string[]> {
  const { conn } = await getConnection();
  return conn.tableNames();
}

async function dropTable(name: string): Promise<void> {
  const { conn } = await getConnection();
  const cached = _tables.get(name);
  _tables.delete(name);
  _upsertsSinceOptimize.delete(name);
  try {
    cached?.close();
  } catch {
    /* already closed */
  }
  await conn.dropTable(name);
}

/** Best effort — never throws. */
export async function deleteCollection(name: string): Promise<boolean> {
  try {
    if (!(await collectionExists(name))) return false;
    await dropTable(name);
    log.info(`[vector-search] Deleted table "${name}"`);
    return true;
  } catch (err) {
    log.warn({ err, name }, "[vector-search] deleteCollection failed");
    return false;
  }
}

function buildText(item: Record<string, unknown>, fields: string[]): string {
  return fields
    .map((f) => {
      const val = item[f];
      if (val === null || val === undefined) return "";
      if (typeof val === "object") return JSON.stringify(val);
      return String(val);
    })
    .filter(Boolean)
    .join(" ");
}

function itemLocale(item: Record<string, unknown>): string | null {
  if (typeof item.locale === "string") return item.locale;
  if (typeof item.language === "string") return item.language;
  if (typeof item.lang === "string") return item.lang;
  return null;
}

function sha1(text: string): string {
  return createHash("sha1").update(text).digest("hex");
}

/**
 * Stable identity for a database row in the vector index: `slug`, else `id`,
 * else `c:` + hash of locale and embedded text (rows without a slug, e.g. testimonials).
 */
export function vectorItemKey(item: Record<string, unknown>, fields: string[]): string {
  const raw = item.slug ?? item.id;
  if (raw !== undefined && raw !== null && String(raw) !== "") return String(raw);
  return `c:${sha1(`${itemLocale(item) ?? ""}\n${buildText(item, fields)}`)}`;
}

function textHash(text: string, fields: string[]): string {
  return sha1(`${EMBEDDING_MODEL}\n${fields.join(",")}\n${text}`);
}

async function generateEmbeddings(texts: string[]): Promise<number[][]> {
  const embed = await getEmbedder();
  return embed(texts);
}

function sqlString(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

type Row = {
  id: string;
  vector: number[];
  key: string;
  slug: string;
  locale: string | null;
  status: string | null;
  text_hash: string;
};

function toRow(key: string, hash: string, item: Record<string, unknown>, vector: number[]): Row {
  return {
    id: key,
    vector,
    key,
    slug: String(item.slug ?? item.id ?? ""),
    locale: itemLocale(item),
    status: typeof item.status === "string" ? item.status : null,
    text_hash: hash,
  };
}

async function upsertRows(table: Table, rows: Row[]): Promise<void> {
  const { lance } = await getConnection();
  const data = lance.makeArrowTable(rows, { schema: (await getSchema()) as never });
  await table.mergeInsert("id").whenMatchedUpdateAll().whenNotMatchedInsertAll().execute(data);
}

async function optimizeTable(name: string, table: Table): Promise<void> {
  try {
    await table.optimize({ cleanupOlderThan: new Date(Date.now() - VERSION_RETENTION_MS) });
    _upsertsSinceOptimize.set(name, 0);
  } catch (err) {
    // Another writer compacting the same table at once wins; the next write retries.
    const conflict = /commit conflict/i.test(err instanceof Error ? err.message : String(err));
    if (conflict) log.debug({ name }, "[vector-search] optimize skipped (concurrent compaction)");
    else log.warn({ err, name }, "[vector-search] optimize failed");
  }
}

export interface SyncIndexResult {
  collection: string;
  embedded: number;
  unchanged: number;
  deleted: number;
  total: number;
}

export interface SyncIndexOptions {
  /** Drop the table first and embed every item. */
  rebuild?: boolean;
  onProgress?: (embedded: number, toEmbed: number) => void;
}

/**
 * Bring table `collection` in line with `items`: embed only new or changed rows
 * (by text_hash), delete rows that are gone. Throws when the store is unavailable.
 */
export async function syncIndex(
  collection: string,
  items: Record<string, unknown>[],
  fields: string[],
  opts: SyncIndexOptions = {},
): Promise<SyncIndexResult> {
  if (opts.rebuild && (await collectionExists(collection))) await dropTable(collection);
  const table = await ensureTable(collection);

  const desired = new Map<string, { key: string; hash: string; text: string; item: Record<string, unknown> }>();
  for (const item of items) {
    const key = vectorItemKey(item, fields);
    if (desired.has(key)) continue;
    const text = buildText(item, fields);
    desired.set(key, { key, hash: textHash(text, fields), text, item });
  }

  const existing = new Map<string, unknown>();
  if (!opts.rebuild) {
    const rows = (await table.query().select(["id", "text_hash"]).toArray()) as Array<{ id: string; text_hash: unknown }>;
    for (const r of rows) existing.set(String(r.id), r.text_hash);
  }

  const toEmbed = Array.from(desired.values()).filter((d) => existing.get(d.key) !== d.hash);
  const toDelete = Array.from(existing.keys()).filter((id) => !desired.has(id));

  let embedded = 0;
  for (let start = 0; start < toEmbed.length; start += BATCH_SIZE) {
    const batch = toEmbed.slice(start, start + BATCH_SIZE);
    const vectors = await generateEmbeddings(batch.map((d) => d.text));
    await upsertRows(table, batch.map((d, i) => toRow(d.key, d.hash, d.item, vectors[i])));
    embedded += batch.length;
    opts.onProgress?.(embedded, toEmbed.length);
  }

  for (let start = 0; start < toDelete.length; start += DELETE_CHUNK) {
    const chunk = toDelete.slice(start, start + DELETE_CHUNK);
    await table.delete(`id IN (${chunk.map(sqlString).join(", ")})`);
  }

  if (embedded + toDelete.length > 0) await optimizeTable(collection, table);

  const result: SyncIndexResult = {
    collection,
    embedded,
    unchanged: desired.size - toEmbed.length,
    deleted: toDelete.length,
    total: desired.size,
  };
  log.info(result, `[vector-search] Synced "${collection}"`);
  return result;
}

/** Index one row now (proposal similarity index). Best effort — never throws. */
export async function upsertItem(
  collection: string,
  item: Record<string, unknown>,
  fields: string[],
): Promise<void> {
  if (!(await isAvailable())) return;
  try {
    const table = await ensureTable(collection);
    const key = vectorItemKey(item, fields);
    const text = buildText(item, fields);
    const [vector] = await generateEmbeddings([text]);
    await upsertRows(table, [toRow(key, textHash(text, fields), item, vector)]);
    const writes = (_upsertsSinceOptimize.get(collection) ?? 0) + 1;
    _upsertsSinceOptimize.set(collection, writes);
    if (writes >= UPSERTS_PER_OPTIMIZE) await optimizeTable(collection, table);
  } catch (err) {
    log.warn({ err, collection }, "[vector-search] upsertItem failed");
    resetAvailabilityCache();
  }
}

export interface SearchResult {
  slug: string;
  /** Cosine similarity (1 - cosine distance); higher = closer meaning. */
  score: number;
  /** Row key (see vectorItemKey). */
  key?: string;
}

export interface VectorSearchResponse {
  hits: SearchResult[];
  /** The store answered but the table does not exist. */
  missingCollection: boolean;
}

export async function search(
  collection: string,
  query: string,
  limit = 20,
  localeFilter?: string
): Promise<VectorSearchResponse> {
  if (!(await isAvailable())) {
    return { hits: [], missingCollection: false };
  }

  try {
    const table = await openTableIfExists(collection);
    if (!table) {
      if (!missingWarned.has(collection)) {
        missingWarned.add(collection);
        log.warn({ collection }, `[vector-search] Table "${collection}" does not exist yet`);
      }
      return { hits: [], missingCollection: true };
    }

    const [queryEmbedding] = await generateEmbeddings([query]);
    let q = table.vectorSearch(queryEmbedding).distanceType("cosine").select(["key", "slug", "_distance"]).limit(limit);
    if (localeFilter) q = q.where(`locale = ${sqlString(localeFilter)}`);
    const rows = (await q.toArray()) as Array<{ key?: string; slug?: string; _distance?: number }>;
    missingWarned.delete(collection);

    return {
      missingCollection: false,
      hits: rows.map((r) => ({
        slug: String(r.slug ?? r.key ?? ""),
        score: 1 - Number(r._distance ?? 1),
        key: typeof r.key === "string" ? r.key : undefined,
      })),
    };
  } catch (err) {
    if (!(err instanceof VectorStoreUnavailableError) && isMissingTableError(err)) {
      _tables.delete(collection);
      return { hits: [], missingCollection: true };
    }
    log.error({ err }, `[vector-search] Search failed for "${collection}":`);
    resetAvailabilityCache();
    return { hits: [], missingCollection: false };
  }
}
