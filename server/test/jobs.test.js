import test from 'node:test';
import assert from 'node:assert/strict';
import { boot } from './helpers.js';

test('decisions are tested by replay after a run', async () => { const s = await boot({ analyse: true, testsPerTown: 2 }); try { const id = (await s.call('POST', '/api/runs', { config: { days: 60 } })).body.id; await s.until(id, (x) => x.status === 'paused'); await s.call('POST', `/api/runs/${id}/command`, { action: 'finish' }); await s.until(id, (x) => x.status === 'finished' && x.final); await Promise.allSettled([...s.manager.background]); const tested = (await s.store.decisions(id)).filter((d) => d.effect !== null); assert.equal(tested.length, 8); assert.ok(tested.some((d) => Math.abs(d.effect) > 0.01)); const rep = (await s.call('GET', `/api/runs/${id}/report`)).body; assert.equal(rep.counterfactual.towns.alpha.tested, 2); assert.ok(rep.answers.every((a) => a.town)); } finally { await s.close(); } });
test('an experiment compares controllers over several seeds', async () => { const s = await boot(); try { const id = (await s.call('POST', '/api/experiments', { count: 3, config: { days: 30, seed: 'x' } })).body.id; await Promise.allSettled([...s.manager.background]); const e = (await s.call('GET', `/api/experiments/${id}`)).body; assert.equal(e.status, 'finished'); assert.equal(e.results.length, 3); assert.equal(e.summary.runs, 3); assert.ok(e.summary.summary.alpha.score.ci95); assert.equal(Object.values(e.summary.wins).reduce((a, b) => a + b, 0), 3); } finally { await s.close(); } });
test('decision tests can be started again for a finished run, and only then', async () => {
  const s = await boot({ testsPerTown: 1 });
  try {
    const id = (await s.call('POST', '/api/runs', { config: { days: 30 } })).body.id; await s.until(id, (x) => x.status === 'paused');
    assert.equal((await s.call('POST', `/api/runs/${id}/analysis`)).status, 400, 'an unfinished run has nothing to test');
    await s.call('POST', `/api/runs/${id}/command`, { action: 'finish' }); await s.until(id, (x) => x.status === 'finished');
    assert.equal((await s.call('GET', `/api/runs/${id}/report`)).body.counterfactual, null);
    assert.equal((await s.call('POST', `/api/runs/${id}/analysis`)).status, 202);
    let tested = null; for (let i = 0; i < 300 && !tested; i++) { tested = (await s.call('GET', `/api/runs/${id}/report`)).body.counterfactual; if (!tested) await new Promise((ok) => setTimeout(ok, 100)); }
    assert.ok(tested, 'the results reach the report'); assert.ok(Object.values(tested.towns).some((t) => t.tested > 0));
  } finally { await s.close(); }
});
