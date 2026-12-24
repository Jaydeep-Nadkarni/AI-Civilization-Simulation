import { mkdirSync } from 'node:fs';
import { MIGRATIONS } from './migrations.js';

/**
 * One small interface over two drivers. `query(sql, params)` returns rows; `tx(fn)` runs fn with a
 * query function inside one transaction. PostgreSQL when a URL is given, otherwise PGlite, which is
 * the same Postgres compiled to WebAssembly and stored in a folder.
 */
export async function openDatabase({ url = null, dir = null } = {}) {
  const db = url ? await openPostgres(url) : await openEmbedded(dir); await migrate(db); return db;
}
async function openPostgres(url) {
  const { default: pg } = await import('pg'); const pool = new pg.Pool({ connectionString: url, max: 8 }); pool.on('error', () => {}); await pool.query('select 1');
  return {
    kind: 'postgres', query: async (q, p) => (await pool.query(q, p)).rows,
    tx: async (fn) => { const c = await pool.connect(); try { await c.query('begin'); const r = await fn(async (q, p) => (await c.query(q, p)).rows); await c.query('commit'); return r; } catch (e) { await c.query('rollback').catch(() => {}); throw e; } finally { c.release(); } },
    exec: (q) => pool.query(q), close: () => pool.end(),
  };
}
async function openEmbedded(dir) {
  const { PGlite } = await import('@electric-sql/pglite'); if (dir) mkdirSync(dir, { recursive: true }); const pg = await PGlite.create(dir ? { dataDir: dir, relaxedDurability: true } : {});
  return { kind: 'pglite', query: async (q, p) => (await pg.query(q, p)).rows, tx: (fn) => pg.transaction((t) => fn(async (q, p) => (await t.query(q, p)).rows)), exec: (q) => pg.exec(q), close: () => pg.close() };
}
async function migrate(db) {
  await db.exec('create table if not exists schema_version (version int primary key, applied_at timestamptz not null default now())');
  const done = new Set((await db.query('select version from schema_version')).map((r) => Number(r.version)));
  for (const [i, sql] of MIGRATIONS.entries()) { if (done.has(i + 1)) continue; await db.tx(async (q) => { for (const s of sql.split(/;\s*\n/)) if (s.trim()) await q(s); await q('insert into schema_version (version) values ($1)', [i + 1]); }); }
}
