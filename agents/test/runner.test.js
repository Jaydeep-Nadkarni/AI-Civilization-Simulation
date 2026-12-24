import test from 'node:test';
import assert from 'node:assert/strict';
import { Runner, Collector, PRESETS, ruleFounding, newRuleState, decideByRules } from '@fourtowns/agents';
import { Simulation, snapshot, sanitiseFounding } from '@fourtowns/engine';
import { ENV } from './helpers.js';

const mock = (id, o = {}) => ({ kind: 'model', profile: { ...PRESETS.find((p) => p.id === `mock-${id}`), ...o } });
const FOUR = () => ({ alpha: mock('growth'), beta: mock('welfare'), gamma: mock('green'), delta: { kind: 'rules' } });
const start = (o = {}) => { const c = new Collector(); const r = new Runner({ config: { days: 60, ...o.config }, controllers: { ...FOUR(), ...o.controllers }, options: o.options, env: ENV, emit: c.emit }); return { r, c }; };
const finish = async (r) => { while (!r.sim.done) await r.step(); };

test('the rule-based town never calls a model and explains each rule', async () => { const { r, c } = start(); await finish(r); const t = c.towns.delta; assert.equal(t.decisions.flatMap((d) => d.calls).length, 0); assert.equal(t.founding.calls.length, 0); assert.ok(t.decisions.some((d) => d.rules.some((x) => x.acted))); for (const d of t.decisions) for (const x of d.rules) assert.ok(x.rule && x.why); });
test('the rules are deterministic and their founding is valid', () => { const sim = new Simulation(); const s = snapshot(sim, 'delta'); assert.deepEqual(decideByRules(s, newRuleState(), {}), decideByRules(s, newRuleState(), {})); const f = sanitiseFounding(ruleFounding('Delta'), 'Delta'); assert.ok(f.ok); assert.deepEqual(f.notes, []); });
test('scripted foundings pass without corrections', async () => { const { r, c } = start(); await r.found(); for (const id of ['alpha', 'beta', 'gamma', 'delta']) { assert.equal(c.towns[id].founding.status, 'ok'); assert.deepEqual(c.towns[id].founding.notes, [], id); } });
test('all towns decide on the same days', async () => { const { r, c } = start(); await finish(r); const days = Object.values(c.towns).map((t) => t.decisions.map((d) => d.day)); assert.deepEqual(days[1], days[0]); assert.deepEqual(days[3], days[0]); assert.ok(days[0].length >= 9); });
