import { once } from 'node:events';
import { openDatabase } from '../src/db/index.js';
import { Store } from '../src/db/store.js';
import { Manager } from '../src/jobs/manager.js';
import { createApp } from '../src/app.js';

const quiet = { error: () => {}, log: () => {} };
export async function boot(o = {}) {
  const db = o.db ?? await openDatabase({ url: process.env.TEST_DATABASE_URL || null }); const store = new Store(db); const manager = new Manager(store, { analyse: false, log: quiet, ...o }); const server = createApp({ store, manager, log: quiet }).listen(0, '127.0.0.1'); await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`; const call = async (method, path, body, headers = {}) => { const r = await fetch(base + path, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined }); const type = r.headers.get('content-type') ?? ''; return { status: r.status, headers: r.headers, body: type.includes('json') ? await r.json() : type.includes('octet') ? await r.arrayBuffer() : await r.text() }; };
  const until = async (id, test, ms = 60000) => { const end = Date.now() + ms; for (;;) { const r = (await call('GET', `/api/runs/${id}`)).body; if (test(r)) return r; if (Date.now() > end) throw new Error(`Timed out: ${r.status} day ${r.day} ${JSON.stringify(r.reason)}`); await new Promise((ok) => setTimeout(ok, 40)); } };
  return { db, store, manager, base, call, until, close: async (keepDb = false) => { server.closeAllConnections(); server.close(); await manager.shutdown(); if (!keepDb) await db.close(); } };
}
