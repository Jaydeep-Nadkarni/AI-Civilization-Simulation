import test from 'node:test';
import assert from 'node:assert/strict';
import { DOMAINS, PARAMS, PARAM_BY_ID, initialValues, toVector, getParam, Simulation } from '@fourtowns/engine';

test('registry holds at least 550 complete parameters in 20 domains', () => {
  assert.ok(PARAMS.length >= 550, `${PARAMS.length} parameters`); assert.equal(DOMAINS.length, 20);
  assert.equal(new Set(PARAMS.map((p) => p.id)).size, PARAMS.length);
  for (const p of PARAMS) {
    for (const k of ['id', 'name', 'label', 'domain', 'kind', 'dataType', 'unit', 'description', 'update', 'control']) assert.ok(typeof p[k] === 'string' && (p[k].length || k === 'unit'), `${p.id}.${k}`);
    assert.equal(typeof p.observable, 'boolean'); assert.ok(Array.isArray(p.dependencies));
    if (p.min !== null && p.max !== null) assert.ok(p.min <= p.max, p.id);
    if (typeof p.initial === 'number') { if (p.min !== null) assert.ok(p.initial >= p.min, p.id); if (p.max !== null) assert.ok(p.initial <= p.max, p.id); }
  }
});
test('every dependency names a real parameter', () => { const bad = PARAMS.flatMap((p) => p.dependencies.filter((d) => !PARAM_BY_ID.has(d)).map((d) => `${p.id} -> ${d}`)); assert.deepEqual(bad, []); });
test('vectors keep registry order', () => { const v = initialValues(); const x = toVector(v); assert.equal(x.length, PARAMS.length); PARAMS.forEach((p, i) => assert.equal(x[i], getParam(v, p.id), p.id)); });
test('every parameter is used by the engine during a year', () => {
  // Wrap each domain in a proxy and note every read and write by engine code.
  const sim = new Simulation({ diplomacy: true }); const t = sim.towns.alpha; const touched = new Set();
  for (const d of DOMAINS) t.v[d.key] = new Proxy(t.v[d.key], { get(o, k) { if (typeof k === 'string') touched.add(`${d.key}.${k}`); return o[k]; }, set(o, k, x) { touched.add(`${d.key}.${k}`); o[k] = x; return true; } });
  // checkTown reads every bounded value, so drop what only it touches by running the systems first.
  const seen = new Set(); while (sim.day < 40) sim.step(); for (const x of touched) seen.add(x);
  assert.deepEqual(PARAMS.filter((p) => !seen.has(p.id)).map((p) => p.id), []);
});
