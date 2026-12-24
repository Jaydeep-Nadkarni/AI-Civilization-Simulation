import { Router } from 'express';
import { reportCSV, seriesCSV, PARAM_BY_ID, TOWNS } from '@fourtowns/engine';
import { runSpec, BadInput } from '../config.js';

const ids = new Set(TOWNS.map((t) => t.id)); const int = (x, lo, hi, d) => { if (x === undefined) return d; const n = Number(x); if (!Number.isInteger(n) || n < lo || n > hi) throw new BadInput(`Expected a whole number from ${lo} to ${hi}`); return n; };
const town = (x, optional = false) => { if (x === undefined && optional) return null; if (!ids.has(x)) throw new BadInput('Unknown town'); return x; };
const missing = () => Object.assign(new Error('No such run'), { status: 404 }); const file = (res, name, type) => { res.setHeader('content-type', type); res.setHeader('content-disposition', `attachment; filename="${name.replace(/[^\w.-]+/g, '_')}"`); };

export function runRoutes({ store, manager }) {
  const r = Router();
  // A read waits for days already handed over for saving, so it never sees less than the stream did.
  r.param('id', async (req, res, next, id) => { if (!/^[0-9a-f-]{36}$/.test(id)) return next(missing()); if (req.method === 'GET') await manager.live.get(id)?.saving; next(); });
  const get = async (id) => { const run = await store.getRun(id); if (!run) throw missing(); return run; };

  r.get('/', async (req, res) => { const rows = await store.listRuns(); res.json(rows.map((x) => { const L = manager.live.get(x.id); return L ? { ...x, status: L.status, day: L.day } : x; })); });
  r.post('/', async (req, res) => { const { missingKeys, ...spec } = runSpec(req.body); if (missingKeys.length && !req.body.force) throw new BadInput(`Set ${missingKeys.join(' and ')} in the project's .env file first`); res.status(201).json({ id: await manager.create(spec, { autoplay: !!req.body.autoplay, speed: [1, 5, 10, 50].includes(req.body.speed) ? req.body.speed : 5 }) }); });
  r.get('/:id', async (req, res) => { const run = await get(req.params.id); const L = manager.live.get(run.id); res.json({ ...run, ...(L ? manager.statusOf(L) : { speed: 5, thinking: null }), analysis: manager.progress.get(run.id) ?? null }); });
  r.patch('/:id', async (req, res) => { const name = String(req.body?.name ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 80); if (!name) throw new BadInput('A name is needed'); if (!(await store.rename(req.params.id, name)).length) throw missing(); res.json({ name }); });
  r.delete('/:id', async (req, res) => { if (!(await manager.remove(req.params.id)).length) throw missing(); res.status(204).end(); });
  /** The same settings from day 0, as a new run. The original is kept. */
  r.post('/:id/restart', async (req, res) => { const run = await get(req.params.id); res.status(201).json({ id: await manager.create({ name: run.name.replace(/( \(again\))*$/, ' (again)'), config: run.config, options: run.options, controllers: run.controllers }, { autoplay: !!req.body?.autoplay }) }); });
  r.post('/:id/command', async (req, res) => { const { action, speed } = req.body ?? {}; if (!['play', 'pause', 'step', 'month', 'finish', 'speed'].includes(action)) throw new BadInput('Unknown command'); if (action === 'speed' && ![1, 5, 10, 50].includes(speed)) throw new BadInput('Speed must be 1, 5, 10 or 50'); res.json(await manager.command(req.params.id, action, { speed })); });
  r.get('/:id/stream', async (req, res) => {
    await get(req.params.id); res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive', 'x-accel-buffering': 'no' }); res.write('retry: 2000\n\n');
    const beat = setInterval(() => res.write(': beat\n\n'), 15000); let leave = () => {}; let gone = false; req.on('close', () => { gone = true; clearInterval(beat); leave(); });
    try { leave = await manager.subscribe(req.params.id, res); if (gone) leave(); } catch (e) { res.write(`event: problem\ndata: ${JSON.stringify({ message: e.message })}\n\n`); }
  });

  r.get('/:id/series.bin', async (req, res) => { const s = await store.seriesBuffer(req.params.id, int(req.query.from, 0, 365, 0)); res.setHeader('content-type', 'application/octet-stream'); res.setHeader('x-towns', s.towns.join(',')); res.setHeader('x-days', String(s.days)); res.end(Buffer.from(s.data.buffer)); });
  r.get('/:id/frames', async (req, res) => { const from = int(req.query.from, 0, 365, 0); const to = int(req.query.to, 0, 365, from); if (to - from > 60) throw new BadInput('At most 61 days at a time'); const days = {}; for (const f of await store.frames(req.params.id, from, to)) (days[f.day] ??= {})[f.town] = { b: f.frame.b, works: f.frame.works, crises: f.crises }; res.json(days); });
  r.get('/:id/roads', async (req, res) => { const out = {}; for (const x of await store.roads(req.params.id)) (out[x.town] ??= []).push([x.tile, x.access ? 1 : 0, x.day]); res.json(out); });
  r.get('/:id/day/:day', async (req, res) => { const rows = await store.day(req.params.id, int(req.params.day, 0, 365)); if (!rows.length) throw Object.assign(new Error('That day has not been simulated'), { status: 404 }); res.json(Object.fromEntries(rows.map(({ town: t, ...x }) => [t, x]))); });
  r.get('/:id/spending', async (req, res) => { const out = {}; for (const x of await store.spending(req.params.id)) (out[x.town] ??= []).push({ day: x.day, byFunction: x.spending, flows: x.flows }); res.json(out); });
  r.get('/:id/decisions', async (req, res) => { res.json(await store.decisions(req.params.id, { town: town(req.query.town, true), from: int(req.query.from, 0, 365, 0) })); });
  r.get('/:id/calls/founding', async (req, res) => { res.json(await store.foundingCalls(req.params.id)); });
  r.get('/:id/log', async (req, res) => { const categories = req.query.categories ? String(req.query.categories).split(',').filter((c) => /^[a-z_]{2,20}$/.test(c)) : null; res.json(await store.log(req.params.id, { town: town(req.query.town, true), from: int(req.query.from, 0, 365, 0), to: int(req.query.to, 0, 365, 365), categories, limit: int(req.query.limit, 1, 20000, 4000) })); });
  r.get('/:id/events', async (req, res) => { const run = await get(req.params.id); const day = manager.live.get(run.id)?.day ?? run.day; res.json(await store.events(run.id, day)); });
  r.get('/:id/view/:name', async (req, res) => { res.json(await manager.view(req.params.id, req.params.name, { town: req.query.town, building: req.query.building })); });

  r.post('/:id/analysis', async (req, res) => { const run = await get(req.params.id); if (run.status !== 'finished') throw new BadInput('Decisions can be tested once the year is complete'); manager.startTests(run.id); res.status(202).json({ ok: true }); });
  r.get('/:id/report', async (req, res) => { res.json(await manager.report(req.params.id)); });
  r.get('/:id/periods/:kind', async (req, res) => { if (!['week', 'month', 'quarter'].includes(req.params.kind)) throw new BadInput('Unknown period'); res.json(await manager.periods(req.params.id, req.params.kind)); });
  r.get('/:id/export/:file', async (req, res) => {
    const run = await get(req.params.id); const base = `four-towns-${run.seed}-day${run.day}`;
    if (req.params.file === 'report.json') { file(res, `${base}-report.json`, 'application/json'); return res.end(JSON.stringify(await manager.report(run.id), null, 2)); }
    if (req.params.file === 'report.csv') { file(res, `${base}-report.csv`, 'text/csv; charset=utf-8'); return res.end(`\ufeff${reportCSV(await manager.report(run.id))}`); }
    if (req.params.file === 'daily.csv') { const want = req.query.ids ? String(req.query.ids).split(',').filter((x) => PARAM_BY_ID.has(x)) : null; const h = await manager.history(run.id); file(res, `${base}-daily.csv`, 'text/csv; charset=utf-8'); return res.end(seriesCSV(h.towns, want?.length ? want : null)); }
    if (req.params.file === 'decisions.json') { file(res, `${base}-decisions.json`, 'application/json'); return res.end(JSON.stringify({ run: { id: run.id, name: run.name, config: run.config, options: run.options }, towns: run.towns.map((t) => ({ town: t.town, name: t.name, controller: t.controller, founding: t.founding })), decisions: await store.decisions(run.id) }, null, 2)); }
    throw Object.assign(new Error('No such export'), { status: 404 });
  });
  return r;
}
