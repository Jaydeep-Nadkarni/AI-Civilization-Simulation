import { join, resolve } from 'node:path';
import { openDatabase } from './db/index.js';
import { Store } from './db/store.js';
import { Manager } from './jobs/manager.js';
import { createApp } from './app.js';
import { ROOT, readEnv } from './env.js';

const env = readEnv(); const port = Number(env.PORT ?? 4310); const host = env.HOST ?? '127.0.0.1';
const db = await openDatabase({ url: env.DATABASE_URL || null, dir: join(resolve(ROOT, env.DATA_DIR ?? 'data'), 'pg') }).catch((e) => { console.error(`Could not open the database: ${e.message}`); process.exit(1); });
const store = new Store(db); await store.recover(); await store.recoverExperiments(); const manager = new Manager(store);
const server = createApp({ store, manager, hosts: (env.ALLOWED_HOSTS ?? '').split(',').filter(Boolean) }).listen(port, host, (e) => { if (e) { console.error(`Could not listen on ${host}:${port}: ${e.message}`); process.exit(1); } console.log(`Four Towns server on http://${host === '0.0.0.0' ? 'localhost' : host}:${port} (${db.kind})`); });
let closing = false; const stop = async () => { if (closing) return; closing = true; console.log('Saving and closing'); server.close(); server.closeAllConnections?.(); await Promise.race([manager.shutdown(), new Promise((ok) => setTimeout(ok, 8000))]); await db.close(); process.exit(0); };
process.on('SIGINT', stop); process.on('SIGTERM', stop); process.on('message', (m) => { if (m === 'shutdown') stop(); });
