import test from 'node:test';
import assert from 'node:assert/strict';
import { CATALOGUE, availableFunds } from '@fourtowns/engine';
import { footprintFree } from '@fourtowns/engine/world/siting.js';
import { damageBuilding } from '@fourtowns/engine/events/local.js';
import { one, run } from './helpers.js';

test('a clinic follows its whole life cycle', () => {
  const sim = one('alpha', { eventRate: 0 }); const t = sim.towns.alpha; const beds = t.v.health.beds; const opening = t.v.fin.treasury; const have = t.buildings.length;
  const [r] = run(sim, 1, { 1: [{ type: 'build', building: 'clinic', priority: 3, reason: 'More care' }] }); assert.equal(r.status, 'accepted'); const b = t.buildings.find((x) => x.id === r.buildings[0]); assert.equal(t.buildings.length, have + 1); assert.equal(b.status, 'approved'); assert.equal(b.cause.decision, 'alpha-1');
  const seen = new Set([b.status]); let last = 0; while (b.status !== 'operational' && sim.day < 200) { sim.step(); seen.add(b.status); assert.ok(b.progress >= last); last = b.progress; if (b.status === 'under_construction') assert.ok(sim.day > 1); }
  assert.deepEqual([...seen], ['approved', 'under_construction', 'operational']); assert.ok(b.completedDay - b.orderedDay >= CATALOGUE.clinic.days * 0.85, 'not instant'); assert.ok(b.paid > CATALOGUE.clinic.cost * 0.9); assert.ok(t.v.fin.treasury < opening - b.paid);
  sim.step(); assert.ok(t.v.health.beds > beds); assert.ok(t.staff.nurses > 6); const paid = b.upkeepPaid; sim.step(); assert.ok(b.upkeepPaid > paid, 'upkeep has started');
});
test('buildings never overlap and always come from the founding or an order', () => { const sim = one('alpha'); const t = sim.towns.alpha; run(sim, 300, { 2: [{ type: 'build', building: 'small_house', count: 4 }, { type: 'build', building: 'park', count: 2 }, { type: 'build_road', tiles: 8 }], 40: [{ type: 'build', building: 'farm', count: 2 }] }); const cells = new Set(); for (const b of t.buildings) { assert.ok(['initial', 'public', 'private'].includes(b.origin)); assert.ok(b.cause?.text); for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) { const k = `${x},${y}`; assert.ok(!cells.has(k), k); cells.add(k); } assert.equal(footprintFree(t.map, b.x, b.y, b.w, b.h), false); } });
test('spending is limited to money that is free', () => { const sim = one('alpha', { eventRate: 0 }); const t = sim.towns.alpha; const r = run(sim, 1, { 1: [{ type: 'build', building: 'railway' }, { type: 'build', building: 'manufacturing_plant', count: 3 }, { type: 'build', building: 'highrise', count: 2 }] }); assert.equal(r[0].status, 'accepted'); assert.ok(r.slice(1).some((x) => x.status === 'rejected' && x.code === 'reserve_floor')); assert.ok(availableFunds(t).free >= 0); });
test('a building limit is enforced', () => { const sim = one('alpha', { eventRate: 0 }); const r = run(sim, 2, { 1: [{ type: 'build', building: 'railway' }], 2: [{ type: 'build', building: 'railway' }] }); assert.equal(r[1].code, 'limit'); });
test('damage removes capacity until repair is ordered and paid', () => {
  const sim = one('alpha', { eventRate: 0 }); const t = sim.towns.alpha; run(sim, 2); const school = t.buildings.find((b) => b.type === 'school');
  damageBuilding({ t, v: t.v, day: 2, log: () => {} }, school, 0.4, 'Test storm'); assert.equal(school.status, 'damaged'); run(sim, 6); assert.equal(t.v.edu.capacity, 0); const due = school.repairDue; assert.ok(due > 0); run(sim, 60, { 7: [{ type: 'repair', target: 'all' }] }); assert.equal(school.status, 'operational'); assert.ok(school.repairPaid >= due * 0.99); assert.equal(t.v.edu.capacity, 150);
});
test('roads are laid tile by tile', () => { const sim = one('alpha', { eventRate: 0 }); const t = sim.towns.alpha; const before = t.roads.filter((r) => r.kind === 'street').length; run(sim, 60, { 1: [{ type: 'build_road', tiles: 10 }] }); assert.equal(t.roads.filter((r) => r.kind !== 'access').length, before + 10); assert.ok(new Set(t.roads.filter((r) => r.day > 0).map((r) => r.day)).size > 2); });
