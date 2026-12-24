import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { Simulation, replay } from '@fourtowns/engine';

const SCRIPT = { 1: [{ type: 'build', building: 'clinic' }, { type: 'adjust_tax', tax: 'business', rate: 15 }], 30: [{ type: 'propose_law', instrument: 'property_rights', name: 'Title Act' }, { type: 'build', building: 'apartment', count: 2 }], 90: [{ type: 'repair' }, { type: 'set_staffing', job: 'police', count: 9 }], 180: [{ type: 'set_budget', function: 'research', per_day: 4000 }, { type: 'build', building: 'solar_farm' }] };
const DOC = { government_type: 'Council', lawmaking: 'council', legislature: { name: 'C', seats: 7, selection: 'election' }, departments: [{ name: 'One', functions: ['health', 'education', 'finance', 'administration', 'infrastructure'] }] };
const hash = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex');
const give = (sim, a) => (a ? Object.fromEntries(Object.keys(sim.towns).map((id) => [id, { id: `d-${sim.day + 1}`, town: id, day: sim.day + 1, actions: a }])) : {});
function go() {
  const sim = new Simulation({ seed: 'repeat' }); const log = []; let mid = null; const foundings = {};
  for (const id in sim.towns) { sim.found(id, DOC); foundings[id] = DOC; }
  while (!sim.done) { const d = give(sim, SCRIPT[sim.day + 1]); log.push(...Object.values(d)); sim.step(d); if (sim.day === 150) mid = JSON.parse(JSON.stringify(sim.checkpoint())); }
  return { config: sim.config, log, mid, foundings, score: sim.scores.alpha.total, hash: hash(sim.checkpoint()) };
}

test('a run is reproduced from its decision log', () => { const a = go(); assert.equal(hash(replay({ config: a.config, foundings: a.foundings, decisions: a.log }).checkpoint()), a.hash); });
test('a run resumes from a checkpoint, and a skipped decision changes the outcome', () => {
  const a = go(); assert.equal(hash(replay({ config: a.config, foundings: a.foundings, decisions: a.log, from: a.mid }).checkpoint()), a.hash);
  assert.notEqual(replay({ config: a.config, foundings: a.foundings, decisions: a.log, skip: (day, town) => town === 'alpha' && day === 1 }).scores.alpha.total, a.score);
});
