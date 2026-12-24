import { Router } from 'express';
import { runSpec, BadInput } from '../config.js';
import { Manager } from '../jobs/manager.js';

export function experimentRoutes({ store, manager }) {
  const r = Router(); const shape = (x) => { const L = manager.experiments?.get(x.id); const y = L ? { ...x, results: L.results, status: L.status } : x; return { ...y, summary: Manager.summary(y) }; };
  r.get('/', async (req, res) => { res.json((await store.listExperiments()).map(shape).map(({ results, spec, ...x }) => ({ ...x, done: results.length, controllers: spec.controllers, config: spec.config }))); });
  r.post('/', async (req, res) => {
    const { missingKeys, ...spec } = runSpec(req.body); if (missingKeys.length) throw new BadInput(`Set ${missingKeys.join(' and ')} in the project's .env file first`);
    const n = Number(req.body.count ?? 5); if (!Number.isInteger(n) || n < 2 || n > 30) throw new BadInput('Choose from 2 to 30 seeds'); const seeds = Array.from({ length: n }, (_, i) => `${spec.config.seed}-${i + 1}`.slice(0, 60));
    res.status(201).json({ id: await manager.experiment({ name: String(req.body.name ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 80) || `${n} seeds of "${spec.config.seed}"`, spec, seeds }) });
  });
  const get = async (id) => { const e = /^[0-9a-f-]{36}$/.test(id) ? await store.getExperiment(id) : null; if (!e) throw Object.assign(new Error('No such experiment'), { status: 404 }); return e; };
  r.get('/:id', async (req, res) => { res.json(shape(await get(req.params.id))); });
  r.post('/:id/stop', async (req, res) => { await get(req.params.id); await manager.stopExperiment(req.params.id); res.json({ ok: true }); });
  r.delete('/:id', async (req, res) => { await get(req.params.id); await manager.stopExperiment(req.params.id); await store.deleteExperiment(req.params.id); res.status(204).end(); });
  return r;
}
