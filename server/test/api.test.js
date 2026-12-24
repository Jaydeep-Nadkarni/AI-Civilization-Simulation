import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { runSpec } from '../src/config.js';
import { boot } from './helpers.js';

test('settings are checked before a run is created', () => {
  const ok = runSpec({}); assert.equal(ok.config.days, 365); assert.equal(ok.controllers.delta.kind, 'rules'); assert.equal(ok.missingKeys.length, 0);
  for (const b of [{ config: { days: 5000 } }, { config: { days: 1.5 } }, { config: { seed: '<script>' } }, { config: { weights: { gdp: -1 } } }, { config: { weights: { magic: 1 } } }, { options: { interval: 0 } }, { controllers: { delta: { kind: 'model', profile: 'mock-green' } } }, { controllers: { alpha: { kind: 'model', profile: 'nope' } } }, { controllers: { alpha: { kind: 'model', profile: 'mock-green', settings: { temperature: 5 } } } }, { controllers: { delta: { kind: 'rules', rules: { nope: 1 } } } }, { controllers: { alpha: { kind: 'shell' } } }]) assert.throws(() => runSpec(b), (e) => e.status === 400, JSON.stringify(b));
  // A caller cannot redirect a key to another address, because endpoints come only from the config file.
  const p = runSpec({ controllers: { alpha: { kind: 'model', profile: { id: 'groq-gpt-oss-20b', endpoint: 'https://evil.example', keyEnv: 'OPENAI_API_KEY' }, settings: { endpoint: 'https://evil.example' } } } }).controllers.alpha.profile; assert.equal(p.endpoint, 'https://api.groq.com/openai/v1'); assert.equal(p.keyEnv, 'GROQ_API_KEY');
});
test('the API refuses other sites, other hosts and bad input, and shows no secrets', async () => {
  const s = await boot(); try {
    assert.equal((await s.call('GET', '/api/health')).body.ok, true); assert.equal((await s.call('POST', '/api/runs', {}, { origin: 'https://evil.example' })).status, 403);
    const host = await new Promise((ok) => { http.get(`${s.base}/api/health`, { headers: { host: 'evil.example' } }, (r) => { r.resume(); ok(r.statusCode); }); }); assert.equal(host, 403);
    assert.equal((await fetch(`${s.base}/api/runs`, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: '{}' })).status, 415);
    for (const [m, p, b, code] of [['GET', '/api/runs/nope', null, 404], ['GET', '/api/runs/00000000-0000-0000-0000-000000000000', null, 404], ['GET', '/api/nothing', null, 404], ['POST', '/api/runs', { config: { days: 0 } }, 400]]) { const r = await s.call(m, p, b); assert.equal(r.status, code, p); assert.ok(r.body.error); }
    process.env.GROQ_API_KEY = 'gsk_test_value_for_this_check'; const meta = await s.call('GET', '/api/meta'); delete process.env.GROQ_API_KEY; assert.ok(!JSON.stringify(meta.body).includes('gsk_test_value')); assert.ok(meta.body.profiles.find((p) => p.id === 'groq-gpt-oss-120b').ready);
  } finally { await s.close(); }
});
test('days are streamed as they happen, and speed and pause are obeyed', async () => {
  const s = await boot(); try {
    const id = (await s.call('POST', '/api/runs', { config: { days: 40 } })).body.id; await s.until(id, (x) => x.status === 'paused'); const c = new AbortController(); const res = await fetch(`${s.base}/api/runs/${id}/stream`, { signal: c.signal }); let text = ''; const reading = (async () => { const d = new TextDecoder(); for await (const x of res.body) text += d.decode(x, { stream: true }); })().catch(() => {});
    await s.call('POST', `/api/runs/${id}/command`, { action: 'speed', speed: 50 }); await s.call('POST', `/api/runs/${id}/command`, { action: 'play' }); await s.until(id, (x) => x.day >= 10); await s.call('POST', `/api/runs/${id}/command`, { action: 'pause' }); const r = await s.until(id, (x) => x.status === 'paused'); await new Promise((ok) => setTimeout(ok, 300)); assert.equal((await s.call('GET', `/api/runs/${id}`)).body.day, r.day, 'nothing moves while paused'); assert.ok(r.day < 40);
    const days = text.split('\n\n').filter((x) => x.startsWith('event: days')).flatMap((x) => JSON.parse(x.split('\ndata: ')[1]).days.map((d) => d.day)); assert.deepEqual(days, Array.from({ length: r.day }, (_, i) => i + 1), 'every day arrives once, in order'); assert.ok(text.includes('event: decision')); c.abort(); await reading;
    assert.equal((await s.call('POST', `/api/runs/${id}/command`, { action: 'speed', speed: 7 })).status, 400);
  } finally { await s.close(); }
});
