import test from 'node:test';
import assert from 'node:assert/strict';
import { EVENTS, Simulation, snapshot } from '@fourtowns/engine';
import { buildSchedule } from '@fourtowns/engine/events/world.js';
import { one, run } from './helpers.js';

test('the schedule is reproducible and differs by seed', () => { assert.deepEqual(buildSchedule('x'), buildSchedule('x')); assert.notDeepEqual(buildSchedule('x'), buildSchedule('y')); assert.equal(buildSchedule('x', 0).length, 0); });
test('events have the required attributes and include opportunities', () => { assert.ok(Object.keys(EVENTS).length >= 20); const all = Array.from({ length: 30 }, (_, i) => buildSchedule(`s${i}`)).flat(); for (const e of all) { assert.ok(e.severity > 0 && e.severity <= 1); assert.ok(e.end > e.start); assert.ok(EVENTS[e.type].domains.length); assert.ok(EVENTS[e.type].consequence); } assert.ok(new Set(all.map((e) => e.type)).size >= 20); assert.ok(all.some((e) => e.polarity === 'positive')); });
test('some events are caused by others', () => { const all = Array.from({ length: 40 }, (_, i) => buildSchedule(`c${i}`)).flat(); assert.ok(all.some((e) => e.cause)); });
test('all towns meet the same world on the same day', () => { const sim = new Simulation({ diplomacy: false }); const K = ['worldFood', 'worldFuel', 'worldMaterials', 'worldGoods', 'worldDemand', 'worldInterest', 'supplyDisruption', 'diseasePressure', 'externalThreat']; for (let i = 0; i < 200; i++) { sim.step(); const [a, ...rest] = Object.values(sim.towns); for (const t of rest) { for (const k of K) assert.equal(t.v.intl[k], a.v.intl[k]); assert.equal(t.v.env.rainfall, a.v.env.rainfall); } } });
test('drought lowers harvests and raises food prices', () => {
  // Same seed, with and without a drought written into the schedule.
  const mk = (on) => { const sim = one('alpha', { eventRate: 0, seed: 'dry' }); if (on) sim.world.schedule.push({ id: 'E1', type: 'drought', name: 'Drought', polarity: 'negative', start: 60, end: 130, severity: 0.9, cause: null }); return sim; };
  const a = mk(false); const b = mk(true); let ha = 0; let hb = 0; while (b.day < 150) { a.step(); b.step(); ha += a.towns.alpha.v.agri.harvest; hb += b.towns.alpha.v.agri.harvest; }
  const x = a.towns.alpha.v; const y = b.towns.alpha.v; assert.ok(hb < ha * 0.93, `harvest ${hb} vs ${ha}`); assert.ok(y.water.reservoirLevel < x.water.reservoirLevel); assert.ok(y.agri.foodPrice > x.agri.foodPrice);
});
test('no controller sees a future event beyond its own forecast', () => { const sim = one(); for (let i = 0; i < 300; i++) { sim.step(); const s = snapshot(sim, 'alpha'); for (const e of s.events) if (e.start > sim.day) { assert.equal(e.forecast, true); assert.equal(e.end, null); assert.ok(e.start - sim.day <= 14); } assert.ok(!JSON.stringify(s).includes('"schedule"')); } });
test('an opportunity must be bought and then takes time', () => { const sim = one('alpha', { eventRate: 0 }); sim.world.schedule.push({ id: 'E9', type: 'tech_breakthrough', name: 'Process technology breakthrough', polarity: 'positive', start: 5, end: 33, severity: 0.8, cause: null }); const type = Object.keys(EVENTS).find((k) => EVENTS[k].opportunity?.effects['ind.productivity']); sim.world.schedule.at(-1).type = type; const r = run(sim, 60, { 3: [{ type: 'pursue_opportunity', event_id: 'E9' }], 8: [{ type: 'pursue_opportunity', event_id: 'E9' }], 9: [{ type: 'pursue_opportunity', event_id: 'E9' }] }); assert.deepEqual(r.map((x) => x.code ?? x.status), ['not_found', 'accepted', 'duplicate']); assert.ok(sim.towns.alpha.mod['ind.productivity'] > 0.03); });
