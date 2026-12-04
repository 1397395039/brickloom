import { mkdir, readdir, readFile, rm } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { withFileLock, writeJsonAtomic } from './atomic-json.js';

export type BrickStorageDriver = 'json' | 'sqlite' | 'postgres';

export interface StorageRecord<T = unknown> {
  key: string;
  value: T;
  updatedAt: string;
}

export interface BrickStorageAdapter {
  readonly driver: BrickStorageDriver;
  get<T>(namespace: string, key: string, tenantId?: string): Promise<T | null>;
  set<T>(namespace: string, key: string, value: T, tenantId?: string): Promise<void>;
  delete(namespace: string, key: string, tenantId?: string): Promise<boolean>;
  list<T>(namespace: string, tenantId?: string): Promise<StorageRecord<T>[]>;
  close(): Promise<void>;
}

const currentDir = dirname(fileURLToPath(import.meta.url));
export const DEFAULT_DATA_ROOT = resolve(currentDir, '../../data');
const SAFE_SEGMENT_RE = /^[a-zA-Z0-9_-]{1,64}$/;

export function normalizeTenantId(raw?: string | null): string {
  const fallback = (process.env.BRICK_DEFAULT_TENANT || 'default').trim();
  const candidate = (raw ?? '').trim() || fallback || 'default';
  const cleaned = candidate.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
  return cleaned || 'default';
}

function assertSafeSegment(val: string, label: string): string {
  const clean = val.trim();
  if (!SAFE_SEGMENT_RE.test(clean)) {
    throw new Error(`非法存储 ${label}: "${val}"`);
  }
  return clean;
}

/**
 * Default zero-config atomic JSON file storage adapter with per-tenant directory isolation.
 */
export class JsonFileStorageAdapter implements BrickStorageAdapter {
  readonly driver: BrickStorageDriver = 'json';
  private readonly rootDir: string;

  constructor(rootDir = DEFAULT_DATA_ROOT) {
    this.rootDir = rootDir;
  }

  private resolveNamespaceDir(namespace: string, tenantId?: string): string {
    const safeNs = assertSafeSegment(namespace, 'namespace');
    const tenant = normalizeTenantId(tenantId);
    return resolve(this.rootDir, 'kv-store', tenant, safeNs);
  }

  private resolveRecordPath(namespace: string, key: string, tenantId?: string): string {
    const safeKey = assertSafeSegment(key, 'key');
    return resolve(this.resolveNamespaceDir(namespace, tenantId), `${safeKey}.json`);
  }

  async get<T>(namespace: string, key: string, tenantId?: string): Promise<T | null> {
    const filePath = this.resolveRecordPath(namespace, key, tenantId);
    try {
      const raw = await readFile(filePath, 'utf8');
      const parsed = JSON.parse(raw) as StorageRecord<T>;
      return parsed.value ?? null;
    } catch (err: any) {
      if (err?.code === 'ENOENT') return null;
      throw err;
    }
  }

  async set<T>(namespace: string, key: string, value: T, tenantId?: string): Promise<void> {
    const dir = this.resolveNamespaceDir(namespace, tenantId);
    const filePath = this.resolveRecordPath(namespace, key, tenantId);
    await withFileLock(filePath, async () => {
      await mkdir(dir, { recursive: true });
      const record: StorageRecord<T> = {
        key: assertSafeSegment(key, 'key'),
        value,
        updatedAt: new Date().toISOString(),
      };
      await writeJsonAtomic(filePath, record);
    });
  }

  async delete(namespace: string, key: string, tenantId?: string): Promise<boolean> {
    const filePath = this.resolveRecordPath(namespace, key, tenantId);
    try {
      await rm(filePath);
      return true;
    } catch (err: any) {
      if (err?.code === 'ENOENT') return false;
      throw err;
    }
  }

  async list<T>(namespace: string, tenantId?: string): Promise<StorageRecord<T>[]> {
    const dir = this.resolveNamespaceDir(namespace, tenantId);
    try {
      const entries = await readdir(dir, { withFileTypes: true });
      const results: StorageRecord<T>[] = [];
      for (const entry of entries) {
        if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
        try {
          const raw = await readFile(resolve(dir, entry.name), 'utf8');
          const parsed = JSON.parse(raw) as StorageRecord<T>;
          if (parsed && typeof parsed.key === 'string') {
            results.push(parsed);
          }
        } catch {
          // Skip malformed record file
        }
      }
      results.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      return results;
    } catch (err: any) {
      if (err?.code === 'ENOENT') return [];
      throw err;
    }
  }

  async close(): Promise<void> {
    // No persistent file handles to release
  }
}

interface SqliteStatementLike {
  get: (...params: any[]) => any;
  all: (...params: any[]) => any[];
  run: (...params: any[]) => { changes?: number };
}

interface SqliteDatabaseLike {
  exec: (sql: string) => void;
  prepare: (sql: string) => SqliteStatementLike;
  close: () => void;
}

/**
 * Multi-tenant SQLite adapter powered by Node.js built-in `node:sqlite` (`DatabaseSync`, Node >= 22.5)
 * with WAL journaling and tenant-scoped composite primary keys — zero native npm rebuilds required.
 */
export class SqliteStorageAdapter implements BrickStorageAdapter {
  readonly driver: BrickStorageDriver = 'sqlite';
  private readonly dbPath: string;
  private dbPromise: Promise<SqliteDatabaseLike> | null = null;

  constructor(dbPath = resolve(DEFAULT_DATA_ROOT, 'brickloom.sqlite')) {
    this.dbPath = dbPath;
  }

  private async ensureDb(): Promise<SqliteDatabaseLike> {
    if (this.dbPromise) return await this.dbPromise;
    this.dbPromise = (async () => {
      if (this.dbPath !== ':memory:') {
        await mkdir(dirname(this.dbPath), { recursive: true });
      }
      const modName = 'node:sqlite';
      const sqliteMod = (await import(modName)) as {
        DatabaseSync: new (location: string) => SqliteDatabaseLike;
      };
      const db = new sqliteMod.DatabaseSync(this.dbPath);
      db.exec(`
        PRAGMA journal_mode = WAL;
        PRAGMA synchronous = NORMAL;
        CREATE TABLE IF NOT EXISTS brick_kv_store (
          tenant_id TEXT NOT NULL,
          namespace TEXT NOT NULL,
          record_key TEXT NOT NULL,
          payload_json TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          PRIMARY KEY (tenant_id, namespace, record_key)
        );
        CREATE INDEX IF NOT EXISTS idx_brick_kv_tenant_ns
          ON brick_kv_store (tenant_id, namespace, updated_at DESC);
      `);
      return db;
    })();
    return await this.dbPromise;
  }

  async get<T>(namespace: string, key: string, tenantId?: string): Promise<T | null> {
    const db = await this.ensureDb();
    const row = db
      .prepare(
        `SELECT payload_json FROM brick_kv_store WHERE tenant_id = ? AND namespace = ? AND record_key = ?`,
      )
      .get(normalizeTenantId(tenantId), assertSafeSegment(namespace, 'namespace'), assertSafeSegment(key, 'key'));
    if (!row || typeof row.payload_json !== 'string') return null;
    return JSON.parse(row.payload_json) as T;
  }

  async set<T>(namespace: string, key: string, value: T, tenantId?: string): Promise<void> {
    const db = await this.ensureDb();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO brick_kv_store (tenant_id, namespace, record_key, payload_json, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(tenant_id, namespace, record_key)
       DO UPDATE SET payload_json = excluded.payload_json, updated_at = excluded.updated_at`,
    ).run(
      normalizeTenantId(tenantId),
      assertSafeSegment(namespace, 'namespace'),
      assertSafeSegment(key, 'key'),
      JSON.stringify(value),
      now,
    );
  }

  async delete(namespace: string, key: string, tenantId?: string): Promise<boolean> {
    const db = await this.ensureDb();
    const res = db
      .prepare(
        `DELETE FROM brick_kv_store WHERE tenant_id = ? AND namespace = ? AND record_key = ?`,
      )
      .run(normalizeTenantId(tenantId), assertSafeSegment(namespace, 'namespace'), assertSafeSegment(key, 'key'));
    return Number(res?.changes ?? 0) > 0;
  }

  async list<T>(namespace: string, tenantId?: string): Promise<StorageRecord<T>[]> {
    const db = await this.ensureDb();
    const rows = db
      .prepare(
        `SELECT record_key, payload_json, updated_at FROM brick_kv_store
         WHERE tenant_id = ? AND namespace = ?
         ORDER BY updated_at DESC`,
      )
      .all(normalizeTenantId(tenantId), assertSafeSegment(namespace, 'namespace'));
    return rows.map((row) => ({
      key: String(row.record_key),
      value: JSON.parse(String(row.payload_json)) as T,
      updatedAt: String(row.updated_at),
    }));
  }

  async close(): Promise<void> {
    if (!this.dbPromise) return;
    const db = await this.dbPromise;
    this.dbPromise = null;
    db.close();
  }
}

export interface PostgresQueryExecutor {
  query: (sql: string, params?: unknown[]) => Promise<{ rows: any[]; rowCount?: number | null }>;
  end?: () => Promise<void>;
}

/**
 * Pluggable PostgreSQL multi-tenant adapter:
 * Works with any `pg.Pool`-compatible client injected directly or resolved lazily from `pg` when
 * `BRICK_STORAGE_DRIVER=postgres` and `DATABASE_URL` are configured.
 */
export class PostgresStorageAdapter implements BrickStorageAdapter {
  readonly driver: BrickStorageDriver = 'postgres';
  private readonly connectionString: string;
  private clientPromise: Promise<PostgresQueryExecutor> | null = null;
  private initialized = false;

  constructor(options: { connectionString?: string; client?: PostgresQueryExecutor } = {}) {
    this.connectionString = options.connectionString ?? process.env.DATABASE_URL ?? '';
    if (options.client) {
      this.clientPromise = Promise.resolve(options.client);
    }
  }

  private async ensureClient(): Promise<PostgresQueryExecutor> {
    if (!this.clientPromise) {
      if (!this.connectionString) {
        throw new Error('启用 PostgreSQL 存储适配器需要配置 DATABASE_URL 环境变量');
      }
      this.clientPromise = (async () => {
        const pgModuleName = 'pg';
        const pgMod = (await import(pgModuleName)) as {
          Pool?: new (cfg: { connectionString: string }) => PostgresQueryExecutor;
          default?: { Pool?: new (cfg: { connectionString: string }) => PostgresQueryExecutor };
        };
        const PoolCtor = pgMod.Pool ?? pgMod.default?.Pool;
        if (!PoolCtor) {
          throw new Error('未找到可用的 pg.Pool，请先安装 pg 依赖（pnpm add pg）');
        }
        return new PoolCtor({ connectionString: this.connectionString });
      })();
    }
    const client = await this.clientPromise;
    if (!this.initialized) {
      await client.query(`
        CREATE TABLE IF NOT EXISTS brick_kv_store (
          tenant_id TEXT NOT NULL,
          namespace TEXT NOT NULL,
          record_key TEXT NOT NULL,
          payload_json JSONB NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (tenant_id, namespace, record_key)
        );
      `);
      this.initialized = true;
    }
    return client;
  }

  async get<T>(namespace: string, key: string, tenantId?: string): Promise<T | null> {
    const client = await this.ensureClient();
    const res = await client.query(
      `SELECT payload_json FROM brick_kv_store WHERE tenant_id = $1 AND namespace = $2 AND record_key = $3`,
      [normalizeTenantId(tenantId), assertSafeSegment(namespace, 'namespace'), assertSafeSegment(key, 'key')],
    );
    const row = res.rows[0];
    if (!row) return null;
    return typeof row.payload_json === 'string'
      ? (JSON.parse(row.payload_json) as T)
      : (row.payload_json as T);
  }

  async set<T>(namespace: string, key: string, value: T, tenantId?: string): Promise<void> {
    const client = await this.ensureClient();
    const now = new Date().toISOString();
    await client.query(
      `INSERT INTO brick_kv_store (tenant_id, namespace, record_key, payload_json, updated_at)
       VALUES ($1, $2, $3, $4::jsonb, $5)
       ON CONFLICT (tenant_id, namespace, record_key)
       DO UPDATE SET payload_json = EXCLUDED.payload_json, updated_at = EXCLUDED.updated_at`,
      [
        normalizeTenantId(tenantId),
        assertSafeSegment(namespace, 'namespace'),
        assertSafeSegment(key, 'key'),
        JSON.stringify(value),
        now,
      ],
    );
  }

  async delete(namespace: string, key: string, tenantId?: string): Promise<boolean> {
    const client = await this.ensureClient();
    const res = await client.query(
      `DELETE FROM brick_kv_store WHERE tenant_id = $1 AND namespace = $2 AND record_key = $3`,
      [normalizeTenantId(tenantId), assertSafeSegment(namespace, 'namespace'), assertSafeSegment(key, 'key')],
    );
    return Number(res.rowCount ?? 0) > 0;
  }

  async list<T>(namespace: string, tenantId?: string): Promise<StorageRecord<T>[]> {
    const client = await this.ensureClient();
    const res = await client.query(
      `SELECT record_key, payload_json, updated_at FROM brick_kv_store
       WHERE tenant_id = $1 AND namespace = $2
       ORDER BY updated_at DESC`,
      [normalizeTenantId(tenantId), assertSafeSegment(namespace, 'namespace')],
    );
    return res.rows.map((row) => ({
      key: String(row.record_key),
      value:
        typeof row.payload_json === 'string'
          ? (JSON.parse(row.payload_json) as T)
          : (row.payload_json as T),
      updatedAt: String(row.updated_at),
    }));
  }

  async close(): Promise<void> {
    if (!this.clientPromise) return;
    const client = await this.clientPromise;
    this.clientPromise = null;
    this.initialized = false;
    await client.end?.();
  }
}

let activeAdapter: BrickStorageAdapter | null = null;

export function createStorageAdapter(options?: {
  driver?: BrickStorageDriver;
  dataRoot?: string;
  sqlitePath?: string;
  databaseUrl?: string;
}): BrickStorageAdapter {
  const rawDriver = (options?.driver ?? process.env.BRICK_STORAGE_DRIVER ?? 'json')
    .trim()
    .toLowerCase();
  if (rawDriver === 'sqlite') {
    const dbPath =
      options?.sqlitePath ||
      process.env.BRICK_SQLITE_PATH ||
      resolve(options?.dataRoot ?? DEFAULT_DATA_ROOT, 'brickloom.sqlite');
    return new SqliteStorageAdapter(dbPath);
  }
  if (rawDriver === 'postgres' || rawDriver === 'postgresql') {
    return new PostgresStorageAdapter({
      connectionString: options?.databaseUrl ?? process.env.DATABASE_URL,
    });
  }
  return new JsonFileStorageAdapter(options?.dataRoot ?? DEFAULT_DATA_ROOT);
}

export function getStorageAdapter(): BrickStorageAdapter {
  if (!activeAdapter) {
    activeAdapter = createStorageAdapter();
  }
  return activeAdapter;
}

export function setStorageAdapter(adapter: BrickStorageAdapter | null): void {
  activeAdapter = adapter;
}

export function getStorageTelemetry() {
  const adapter = getStorageAdapter();
  return {
    driver: adapter.driver,
    defaultTenant: normalizeTenantId(),
    multiTenantHeader: 'X-Brick-Tenant',
    supportedDrivers: ['json', 'sqlite', 'postgres'] as const,
  };
}
