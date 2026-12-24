import test from 'node:test';
import assert from 'node:assert/strict';
import { Runner, Collector, PRESETS } from '@fourtowns/agents';
import { reportCSV, KPIS } from '@fourtowns/engine';
import { ENV } from './helpers.js';

const mock = (id, o = {}) => ({ kind: 'model', profile: { ...PRESETS.find((p) => p.id === `mock-${id}`), ...o } });
const FOUR = () => ({ alpha: mock('growth'), beta: mock('welfare'), gamma: mock('green'), delta: { kind: 'rules' } });
const start = (o = {}) => { const c = new Collector(); const r = new Runner({ config: { days: 60, ...o.config }, controllers: { ...FOUR(), ...o.controllers }, options: o.options, env: ENV, emit: c.emit }); return { r, c }; };
const finish = async (r) => { while (!r.sim.done) await r.step(); };

test('a saved run continues exactly as it would have', async () => { const a = start(); while (a.r.sim.day < 30) await a.r.step(); const state = JSON.parse(JSON.stringify(a.r.checkpoint())); await finish(a.r); const b = Runner.restore({ state, controllers: FOUR(), env: ENV, emit: () => {} }); await finish(b); assert.equal(JSON.stringify(b.sim.checkpoint()), JSON.stringify(a.r.sim.checkpoint())); });
test('the yearly report is complete and exports', async () => {
  const { r, c } = start({ config: { days: 365 } }); await finish(r); const rep = c.report(r); assert.equal(rep.days, 365); assert.equal(rep.ranking.length, 4); assert.deepEqual(rep.ranking.map((x) => x.rank), [1, 2, 3, 4]); assert.ok(rep.ranking.every((x, i, xs) => !i || xs[i - 1].score >= x.score));
  for (const id of ['alpha', 'beta', 'gamma', 'delta']) { assert.ok(rep.explanations[id].length >= 4); assert.ok(rep.civilisations[id].laws.length > 0); }
  const text = JSON.stringify(rep); assert.ok(!text.includes('NaN') && !text.includes('undefined')); const csv = reportCSV(rep); for (const k of KPIS) assert.ok(csv.includes(k.name), k.name); assert.ok(c.towns.alpha.series.length === 366);
});
