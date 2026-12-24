import test from 'node:test';
import assert from 'node:assert/strict';
import { Runner, Collector, QuotaPause, PRESETS } from '@fourtowns/agents';
import { fakeProvider, chat, profile, ENV } from './helpers.js';

const mock = (id, o = {}) => ({ kind: 'model', profile: { ...PRESETS.find((p) => p.id === `mock-${id}`), ...o } });
const FOUR = () => ({ alpha: mock('growth'), beta: mock('welfare'), gamma: mock('green'), delta: { kind: 'rules' } });
const start = (o = {}) => { const c = new Collector(); const r = new Runner({ config: { days: 60, ...o.config }, controllers: { ...FOUR(), ...o.controllers }, options: o.options, env: ENV, emit: c.emit }); return { r, c }; };
const finish = async (r) => { while (!r.sim.done) await r.step(); };

test('failed decisions are recorded as fallbacks and never replaced', async () => { const { r, c } = start({ controllers: { beta: mock('welfare', { failureRate: 1, retries: 0, repairAttempts: 0 }) } }); await finish(r); const t = c.towns.beta; assert.equal(t.founding.status, 'fallback'); assert.ok(t.decisions.length && t.decisions.every((d) => d.status === 'fallback' && d.actions.length === 0 && d.fallback)); const rep = c.report(r); assert.equal(rep.decisions.beta.fallbacks, t.decisions.length); assert.ok(rep.decisions.beta.failedCalls >= t.decisions.length); assert.equal(rep.decisions.alpha.fallbacks, 0); });
test('an invalid reply is repaired once, with the reason', async () => { let n = 0; const f = await fakeProvider((q) => { n += 1; if (q.body.messages[1].content.includes('found_government')) return chat({ government_type: 'Council', departments: [{ name: 'All', functions: ['health'] }] }); return n % 2 ? chat({ actions: [{ type: 'repair', target: 'all' }] }) : chat('I would rather not say'); }); try { const { r, c } = start({ config: { days: 3 }, controllers: { alpha: { kind: 'model', profile: profile(f.url) } } }); await finish(r); const d = c.towns.alpha.decisions[0]; const calls = d.calls; assert.equal(d.status, 'ok'); assert.equal(calls.length, 2); assert.equal(calls[0].error, 'invalid_output'); assert.equal(calls[1].purpose, 'decision_repair'); assert.match(f.seen.at(-1).body.messages[1].content, /could not be used: no JSON object/); } finally { await f.close(); } });
test('a used-up quota pauses the run, keeps the other answers and resumes', async () => {
  let open = false; const f = await fakeProvider((q) => (q.body.messages[1].content.includes('found_government') ? chat({ government_type: 'Council', departments: [{ name: 'All', functions: ['health'] }] }) : open ? chat({ actions: [] }) : { status: 429, body: 'Rate limit reached: tokens per day (TPD)' }));
  try { const { r, c } = start({ config: { days: 5, eventRate: 0 }, controllers: { alpha: { kind: 'model', profile: profile(f.url) } } }); await r.found(); await assert.rejects(r.step(), QuotaPause); assert.equal(r.sim.day, 0); assert.equal(Object.keys(r.held).sort().join(), 'beta,delta,gamma'); open = true; await finish(r); assert.equal(c.towns.beta.decisions.length, 1); assert.equal(c.towns.alpha.decisions[0].status, 'ok'); } finally { await f.close(); }
});
test('a reply the provider itself rejects as bad JSON is repaired, and a small budget is announced', async () => {
  let n = 0;
  const f = await fakeProvider((q) => {
    if (q.body.messages[1].content.includes('found_government')) return chat({ government_type: 'Council', departments: [{ name: 'All', functions: ['health'] }] });
    n += 1; return n === 1 ? { status: 400, body: { error: { message: "Failed to generate JSON. See 'failed_generation'", code: 'json_validate_failed' } } } : chat({ actions: [{ type: 'repair', target: 'all' }] });
  });
  try {
    const { r, c } = start({ config: { days: 3 }, controllers: { alpha: { kind: 'model', profile: profile(f.url, { maxOutputTokens: 1000 }) } } }); await finish(r); const d = c.towns.alpha.decisions[0];
    assert.equal(d.status, 'ok'); assert.deepEqual(d.calls.map((x) => x.error), ['invalid_output', null]); assert.equal(d.calls[1].purpose, 'decision_repair');
    assert.ok(f.seen.every((q) => q.body.messages[1].content.includes('cut off at 1000 tokens')));
  } finally { await f.close(); }
});
test('a request the provider calls too large is sent again, shorter', async () => {
  let n = 0; const f = await fakeProvider((q) => {
    if (q.body.messages[1].content.includes('found_government')) return chat({ government_type: 'Council', departments: [{ name: 'All', functions: ['health'] }] });
    n += 1; return n === 2 ? { status: 413, body: 'Request too large on input tokens per minute (ITPM): Limit 7000, Requested 7012' } : chat({ actions: [], observation_requests: ['agri', 'energy', 'infra'] });
  });
  try {
    const { r, c } = start({ config: { days: 10 }, controllers: { alpha: { kind: 'model', profile: profile(f.url) } } }); await finish(r); const d = c.towns.alpha.decisions[1];
    assert.equal(d.status, 'ok'); assert.deepEqual(d.calls.map((x) => x.error), ['too_large', null]);
    const asked = f.seen.map((q) => q.body.messages[1].content).filter((x) => x.startsWith('OBSERVATION')); assert.ok(asked[2].length < asked[1].length); assert.match(asked[2], /left_out_for_length/);
  } finally { await f.close(); }
});
