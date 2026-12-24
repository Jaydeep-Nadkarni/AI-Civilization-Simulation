import test from 'node:test';
import assert from 'node:assert/strict';
import { replay, PARAMS, PARAM_INDEX } from '@fourtowns/engine';
import { boot } from './helpers.js';

test('a run is played, stored, reported and reproducible from the database', async () => {
  const s = await boot(); try {
    const { status, body } = await s.call('POST', '/api/runs', { name: 'Test', config: { days: 90, seed: 'db' } }); assert.equal(status, 201); const id = body.id;
    let r = await s.until(id, (x) => x.status === 'paused'); assert.equal(r.day, 0); assert.equal(r.towns.length, 4); assert.ok(r.towns.every((t) => t.founding.status === 'ok' && t.map.tiles.length));
    await s.call('POST', `/api/runs/${id}/command`, { action: 'step' }); r = await s.until(id, (x) => x.day === 1 && x.status === 'paused');
    await s.call('POST', `/api/runs/${id}/command`, { action: 'month' }); r = await s.until(id, (x) => x.day >= 30 && x.status === 'paused'); assert.equal(r.day, 32, 'first of February');
    const g = (await s.call('GET', `/api/runs/${id}/view/government?town=beta`)).body; assert.equal(g.town, 'beta'); assert.ok(g.departments.length && g.constitution.version >= 1);
    await s.call('POST', `/api/runs/${id}/command`, { action: 'finish' }); r = await s.until(id, (x) => x.status === 'finished' && x.final); assert.equal(r.day, 90); assert.equal(r.final.ranking.length, 4);
    const bin = await s.call('GET', `/api/runs/${id}/series.bin`); const f = new Float32Array(bin.body); assert.equal(bin.headers.get('x-days'), '91'); assert.equal(f.length, 4 * 91 * (PARAMS.length + 1)); assert.equal(f[1 + PARAM_INDEX.get('fin.treasury')], 100000000);
    const state = await s.store.loadState(id); const row = await s.store.getRun(id); const decisions = await s.store.decisions(id); assert.ok(decisions.length >= 48);
    const again = replay({ config: row.config, foundings: Object.fromEntries(row.towns.map((t) => [t.town, t.founding.document])), decisions });
    // The database returns settings with its own key order, so compare the simulated content.
    const same = (x) => { const c = x.checkpoint ? x.checkpoint() : x; return JSON.stringify([c.day, c.towns, c.world, c.diplomacy.treaties, c.scores]); }; assert.equal(same(again), same(state.sim), 'replaying the stored decisions gives the stored state');
    const frames = (await s.call('GET', `/api/runs/${id}/frames?from=40&to=42`)).body; assert.deepEqual(Object.keys(frames), ['40', '41', '42']); assert.ok(frames[40].alpha.b.length > 90);
    const report = (await s.call('GET', `/api/runs/${id}/report`)).body; assert.equal(report.days, 90); assert.equal(report.startsIdentical, true); const months = (await s.call('GET', `/api/runs/${id}/periods/month`)).body; assert.equal(months.length, 3); assert.equal(months[0].to, 31); assert.equal((await s.call('GET', `/api/runs/${id}/periods/quarter`)).body[0].assessment.length, 4);
    const csv = await s.call('GET', `/api/runs/${id}/export/daily.csv?ids=fin.treasury,econ.gdpReal`); assert.match(csv.headers.get('content-disposition'), /attachment/); assert.equal(csv.body.trim().split('\r\n').length, 1 + 4 * 91); assert.match((await s.call('GET', `/api/runs/${id}/export/report.csv`)).body, /Final score/);
    const events = (await s.call('GET', `/api/runs/${id}/events`)).body; assert.ok(events.every((e) => e.start <= 90)); assert.equal((await s.call('POST', `/api/runs/${id}/command`, { action: 'play' })).status, 409);
    assert.equal((await s.call('DELETE', `/api/runs/${id}`)).status, 204); assert.equal((await s.call('GET', `/api/runs/${id}`)).status, 404); assert.equal((await s.db.query('select count(*)::int as n from town_days'))[0].n, 0);
  } finally { await s.close(); }
});
test('a run survives a server restart and ends the same', async () => {
  const a = await boot(); const spec = { config: { days: 60, seed: 'restart' } }; let b = null; try {
    const whole = (await a.call('POST', '/api/runs', spec)).body.id; await a.until(whole, (x) => x.status === 'paused'); await a.call('POST', `/api/runs/${whole}/command`, { action: 'finish' }); await a.until(whole, (x) => x.status === 'finished' && x.final);
    const id = (await a.call('POST', '/api/runs', { ...spec, autoplay: true, speed: 50 })).body.id; await a.until(id, (x) => x.day >= 12); await a.close(true);
    b = await boot({ db: a.db }); await b.store.recover(); const r = (await b.call('GET', `/api/runs/${id}`)).body; assert.equal(r.status, 'paused'); assert.ok(r.day >= 12 && r.day < 60, `day ${r.day}`); assert.equal((await b.db.query('select max(day) as d from town_days where run_id = $1', [id]))[0].d, r.day);
    await b.call('POST', `/api/runs/${id}/command`, { action: 'finish' }); await b.until(id, (x) => x.status === 'finished' && x.final);
    const [x, y] = [await b.store.loadState(whole), await b.store.loadState(id)]; assert.equal(JSON.stringify(y.sim), JSON.stringify(x.sim));
  } finally { await b?.close(); }
});
