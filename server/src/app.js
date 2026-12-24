import { existsSync } from 'node:fs';
import { join } from 'node:path';
import express from 'express';
import { DEFAULT_CONFIG, DEFAULT_WEIGHTS, TOWNS } from '@fourtowns/engine';
import { RUN_DEFAULTS, RULE_DEFAULTS } from '@fourtowns/agents';
import { ROOT } from './env.js';
import { publicProfiles } from './config.js';
import { runRoutes } from './routes/runs.js';
import { experimentRoutes } from './routes/experiments.js';

const LOCAL = ['localhost', '127.0.0.1', '[::1]'];
const hostOf = (s) => { try { return new URL(s.includes('://') ? s : `http://${s}`).hostname; } catch { return ''; } };

export function createApp({ store, manager, hosts = [], log = console }) {
  const app = express(); app.disable('x-powered-by'); const allowed = new Set([...LOCAL, ...hosts]);
  // The server has no login and can spend API credit, so it answers only to local names, and only
  // to pages it served itself. This stops other websites from driving it through the browser.
  app.use((req, res, next) => {
    if (!allowed.has(hostOf(req.headers.host ?? ''))) return res.status(403).json({ error: 'Unknown host' }); const origin = req.headers.origin; if (origin && !allowed.has(hostOf(origin))) return res.status(403).json({ error: 'Requests from other sites are not accepted' });
    if (!['GET', 'HEAD'].includes(req.method) && req.headers['content-length'] !== '0' && Number(req.headers['content-length'] ?? 0) > 0 && !req.is('application/json')) return res.status(415).json({ error: 'Send JSON' });
    if (!['GET', 'HEAD'].includes(req.method) && !origin && req.headers['sec-fetch-site'] && !['same-origin', 'none'].includes(req.headers['sec-fetch-site'])) return res.status(403).json({ error: 'Requests from other sites are not accepted' });
    res.setHeader('x-content-type-options', 'nosniff'); res.setHeader('referrer-policy', 'no-referrer'); res.setHeader('x-frame-options', 'SAMEORIGIN'); next();
  });
  app.use(express.json({ limit: '200kb' })); app.use('/api', (req, res, next) => { res.setHeader('cache-control', 'no-store'); next(); });
  app.get('/api/health', (req, res) => { res.json({ ok: true, database: store.db.kind, openRuns: manager.live.size }); });
  app.get('/api/meta', (req, res) => { const { weights, ...config } = DEFAULT_CONFIG; void weights; res.json({ towns: TOWNS, config, weights: DEFAULT_WEIGHTS, options: RUN_DEFAULTS, rules: RULE_DEFAULTS, profiles: publicProfiles(), database: store.db.kind }); });
  app.use('/api/runs', runRoutes({ store, manager })); app.use('/api/experiments', experimentRoutes({ store, manager }));
  app.use('/api', (req, res) => { res.status(404).json({ error: 'No such endpoint' }); });
  const dist = join(ROOT, 'web', 'dist'); if (existsSync(dist)) { app.use(express.static(dist, { maxAge: '1h', setHeaders: (res, f) => { if (f.endsWith('.html')) res.setHeader('cache-control', 'no-store'); } })); app.use((req, res) => { res.sendFile(join(dist, 'index.html')); }); }
  app.use((e, req, res, next) => { const status = e.status ?? 500; if (status >= 500) log.error(e); if (res.headersSent) return next(e); res.status(status).json({ error: status >= 500 ? 'Something went wrong on the server. See its log.' : e.message }); });
  return app;
}
