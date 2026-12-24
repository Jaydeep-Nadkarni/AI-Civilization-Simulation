import { gzipSync, gunzipSync } from 'node:zlib';
import { PARAMS } from '@fourtowns/engine';

const pack = (x) => gzipSync(typeof x === 'string' ? x : JSON.stringify(x), { level: 1 }).toString('base64');
const unpack = (b) => JSON.parse(gunzipSync(b).toString('utf8'));
const WIDTH = PARAMS.length;
const json = (x) => JSON.stringify(x ?? null);
/** Insert many rows in one statement: the rows travel as one JSON parameter. */
const bulk = (q, table, cols, types, rows, values = null, tail = '') => (rows.length ? q(`insert into ${table} (${cols.join(', ')}) select ${values ?? cols.map((c) => `r.${c}`).join(', ')} from jsonb_to_recordset($1::jsonb) as r(${cols.map((c, i) => `${c} ${types[i]}`).join(', ')}) ${tail}`, [JSON.stringify(rows)]) : null);

/** Every read and write of run data. Routes and jobs contain no SQL. */
export class Store {
  constructor(db) { this.db = db; }

  createRun(id, spec, schedule) {
    return this.db.tx(async (q) => {
      await q('insert into runs (id, name, seed, days, status, config, options, controllers) values ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8::jsonb)', [id, spec.name, spec.config.seed, spec.config.days, 'founding', json(spec.config), json(spec.options), json(spec.controllers)]);
      await bulk(q, 'world_events', ['run_id', 'id', 'type', 'name', 'polarity', 'start_day', 'end_day', 'severity', 'cause'], ['text', 'text', 'text', 'text', 'text', 'int', 'int', 'real', 'text'], schedule.map((e) => ({ run_id: id, id: e.id, type: e.type, name: e.name, polarity: e.polarity, start_day: e.start, end_day: e.end, severity: e.severity, cause: e.cause })));
    });
  }
  listRuns() { return this.db.query('select r.id, r.name, r.seed, r.days, r.day, r.status, r.reason, r.final, r.options, r.created_at, r.finished_at, r.config->\'eventRate\' as event_rate, (select jsonb_object_agg(t.town, jsonb_build_object(\'name\', t.name, \'label\', t.controller->>\'label\', \'kind\', t.controller->>\'kind\')) from towns t where t.run_id = r.id) as towns from runs r order by r.created_at desc limit 200'); }
  async getRun(id) { const [r] = await this.db.query('select * from runs where id = $1', [id]); if (!r) return null; r.towns = await this.db.query('select town, name, controller, founding, map, base from towns where run_id = $1 order by town', [id]); r.towns.sort((a, b) => ORDER.indexOf(a.town) - ORDER.indexOf(b.town)); return r; }
  setStatus(id, status, reason = null) { return this.db.query('update runs set status = $2, reason = $3::jsonb, updated_at = now() where id = $1', [id, status, json(reason)]); }
  rename(id, name) { return this.db.query('update runs set name = $2, updated_at = now() where id = $1 returning id', [id, name]); }
  deleteRun(id) { return this.db.query('delete from runs where id = $1 returning id', [id]); }
  /** Runs that were being played when the server stopped are waiting at their last saved day. */
  recover() { return this.db.query("update runs set status = 'paused', reason = '{\"kind\":\"restart\",\"message\":\"The server restarted. Press play to continue.\"}'::jsonb where status in ('running', 'founding') returning id"); }

  /**
   * Write a batch of days and the state that follows them in one transaction. The stored state is
   * always exactly the state after the last stored day, so a run can resume from any crash.
   */
  saveBatch(id, b) {
    return this.db.tx(async (q) => {
      for (const f of b.foundings) await q('insert into towns (run_id, town, name, controller, founding) values ($1,$2,$3,$4::jsonb,$5::jsonb) on conflict (run_id, town) do update set name = excluded.name, controller = excluded.controller, founding = excluded.founding', [id, f.town, f.name, json(f.controller), json(f.founding)]);
      for (const m of b.maps) await q('update towns set map = $3::jsonb, base = $4::jsonb where run_id = $1 and town = $2', [id, m.town, json(m.map), json(m.base)]);
      await bulk(q, 'town_days', ['run_id', 'town', 'day', 'score', 'params', 'penalties', 'crises', 'flows', 'spending', 'frame'], ['text', 'text', 'int', 'real', 'real[]', 'jsonb', 'jsonb', 'jsonb', 'jsonb', 'text'], b.days.map((d) => ({ run_id: id, town: d.town, day: d.day, score: d.score, params: d.params, penalties: d.penalties, crises: d.crises, flows: d.totals, spending: d.byFunction, frame: pack(d.frame) })), "r.run_id, r.town, r.day, r.score, r.params, r.penalties, r.crises, r.flows, r.spending, decode(r.frame, 'base64')");
      await bulk(q, 'town_roads', ['run_id', 'town', 'day', 'tile', 'access'], ['text', 'text', 'int', 'int', 'boolean'], b.days.flatMap((d) => d.frame.roads.map(([k, a]) => ({ run_id: id, town: d.town, day: d.day, tile: k, access: !!a }))), null, 'on conflict do nothing');
      await bulk(q, 'town_log', ['run_id', 'town', 'day', 'category', 'text', 'tone', 'data'], ['text', 'text', 'int', 'text', 'text', 'int', 'jsonb'], b.days.flatMap((d) => d.log.map((x) => ({ run_id: id, town: d.town, day: x.day, category: x.category, text: x.text, tone: x.tone ?? 0, data: x.data ?? {} }))));
      await bulk(q, 'decisions', ['run_id', 'id', 'town', 'day', 'observed', 'status', 'score_then', 'analysis', 'goals', 'risk', 'forecast', 'requests', 'memory', 'rules', 'notes', 'error', 'message'], ['text', 'text', 'text', 'int', 'int', 'text', 'real', 'text', 'jsonb', 'jsonb', 'jsonb', 'jsonb', 'text', 'jsonb', 'jsonb', 'text', 'text'], b.decisions.map((d) => ({ run_id: id, id: d.id, town: d.town, day: d.day, observed: d.observed, status: d.status, score_then: d.scoreThen, analysis: d.analysis ?? '', goals: d.goals ?? [], risk: d.risk ?? null, forecast: d.forecast ?? [], requests: d.requests ?? [], memory: d.memory ?? null, rules: d.rules ?? null, notes: d.notes ?? [], error: d.error ?? null, message: d.message ?? null })));
      await bulk(q, 'actions', ['run_id', 'decision_id', 'idx', 'type', 'submitted', 'params', 'reason', 'status', 'code', 'message', 'cost', 'result'], ['text', 'text', 'int', 'text', 'jsonb', 'jsonb', 'text', 'text', 'text', 'text', 'float8', 'jsonb'], b.decisions.flatMap((d) => (d.results ?? []).map((r, i) => ({ run_id: id, decision_id: d.id, idx: i, type: String(r.type ?? 'unknown').slice(0, 60), submitted: d.actions[r.i ?? i] ?? null, params: r.params ?? null, reason: r.reason ?? '', status: r.status, code: r.code ?? null, message: r.message ?? null, cost: r.cost ?? null, result: r }))));
      await bulk(q, 'llm_calls', ['run_id', 'town', 'decision_id', 'purpose', 'provider', 'model', 'served', 'ok', 'error', 'message', 'input_tokens', 'output_tokens', 'cached_tokens', 'cost', 'latency_ms', 'at'], ['text', 'text', 'text', 'text', 'text', 'text', 'text', 'boolean', 'text', 'text', 'int', 'int', 'int', 'float8', 'int', 'timestamptz'], b.calls.map((c) => ({ run_id: id, town: c.town, decision_id: c.decision, purpose: c.purpose, provider: c.provider, model: c.model, served: c.served ?? null, ok: c.ok, error: c.error, message: c.message, input_tokens: c.inputTokens, output_tokens: c.outputTokens, cached_tokens: c.cachedTokens, cost: c.cost, latency_ms: c.latencyMs, at: new Date(c.at).toISOString() })));
      for (const f of b.forecasts) await q('update decisions set forecast_results = forecast_results || $3::jsonb where run_id = $1 and id = $2', [id, f.decision, json([f.result])]);
      if (b.state) {
        const s = Buffer.from(b.state).toString('base64');
        await q("insert into run_state (run_id, day, state) values ($1, $2, decode($3, 'base64')) on conflict (run_id) do update set day = excluded.day, state = excluded.state", [id, b.day, s]);
        if (b.keep) await q("insert into checkpoints (run_id, day, state) values ($1, $2, decode($3, 'base64')) on conflict do nothing", [id, b.day, s]);
      }
      await q('update runs set day = $2, updated_at = now() where id = $1', [id, b.day]);
    });
  }
  async loadState(id) { const [r] = await this.db.query('select day, state from run_state where run_id = $1', [id]); return r ? unpack(r.state) : null; }
  async checkpoints(id) { return (await this.db.query('select day, state from checkpoints where run_id = $1 order by day', [id])).map((r) => ({ day: r.day, state: unpack(r.state).sim })); }
  finish(id, final) { return this.db.query("update runs set status = 'finished', reason = null, final = $2::jsonb, finished_at = now(), updated_at = now() where id = $1", [id, json(final)]); }

  /** All daily values as Float32: for each town, for each day, [score, ...parameters]. */
  async seriesBuffer(id, from = 0) {
    const rows = await this.db.query('select town, day, score, array_send(params) as p from town_days where run_id = $1 and day >= $2 order by day', [id, from]);
    const towns = ORDER.filter((t) => rows.some((r) => r.town === t)); const days = towns.length ? rows.length / towns.length : 0; const out = new Float32Array(towns.length * days * (WIDTH + 1));
    for (const r of rows) {
      const v = new DataView(r.p.buffer, r.p.byteOffset, r.p.byteLength); let o = (towns.indexOf(r.town) * days + (r.day - from)) * (WIDTH + 1); out[o++] = r.score;
      // array_send: ndim, flags, element type, length, lower bound, then (byte length, value) pairs.
      const n = v.getInt32(12); for (let i = 0, at = 20; i < n; i++, at += 8) out[o + i] = v.getFloat32(at + 4);
    }
    return { towns, days, data: out };
  }
  async frames(id, from, to) { return (await this.db.query('select day, town, frame, crises from town_days where run_id = $1 and day between $2 and $3 order by day', [id, from, to])).map((r) => ({ day: r.day, town: r.town, frame: unpack(r.frame), crises: r.crises })); }
  async day(id, day) { return this.db.query('select town, score, penalties, crises, flows, spending from town_days where run_id = $1 and day = $2', [id, day]); }
  async spending(id) { return this.db.query('select town, day, spending, flows from town_days where run_id = $1 and day > 0 order by day', [id]); }
  roads(id) { return this.db.query('select town, tile, access, day from town_roads where run_id = $1 order by day, tile', [id]); }
  events(id, day = 9999) { return this.db.query('select id, type, name, polarity, start_day as start, end_day as "end", severity, cause from world_events where run_id = $1 and start_day <= $2 order by start_day', [id, day]); }
  log(id, { town = null, from = 0, to = 9999, categories = null, limit = 3000 } = {}) { return this.db.query('select town, day, category, text, tone, data from town_log where run_id = $1 and day between $2 and $3 and ($4::text is null or town = $4) and ($5::text is null or category = any(string_to_array($5, \',\'))) order by day, id limit $6', [id, from, to, town, categories?.join(',') ?? null, limit]); }
  async decisions(id, { town = null, from = 0, decision = null } = {}) {
    const p = [id, town, from, decision]; const rows = await this.db.query('select * from decisions where run_id = $1 and ($2::text is null or town = $2) and day >= $3 and ($4::text is null or id = $4) order by day', p);
    const acts = await this.db.query('select a.decision_id, a.submitted, a.result from actions a join decisions d on d.run_id = a.run_id and d.id = a.decision_id where a.run_id = $1 and ($2::text is null or d.town = $2) and d.day >= $3 and ($4::text is null or d.id = $4) order by a.decision_id, a.idx', p);
    const calls = await this.db.query('select c.* from llm_calls c where c.run_id = $1 and ($2::text is null or c.town = $2) and c.decision_id is not null and ($4::text is null or c.decision_id = $4) and $3::int is not null order by c.id', p);
    const map = new Map(rows.map((r) => [r.id, { id: r.id, town: r.town, day: r.day, observed: r.observed, status: r.status, scoreThen: r.score_then, analysis: r.analysis, goals: r.goals, risk: r.risk, forecast: r.forecast, forecastResults: r.forecast_results, requests: r.requests, memory: r.memory, rules: r.rules, notes: r.notes, error: r.error, message: r.message, effect: r.effect, actions: [], results: [], calls: [] }]));
    for (const a of acts) { const d = map.get(a.decision_id); d.actions.push(a.submitted); d.results.push(a.result); } for (const c of calls) map.get(c.decision_id)?.calls.push(callView(c)); return [...map.values()];
  }
  async foundingCalls(id) { return (await this.db.query("select * from llm_calls where run_id = $1 and decision_id is null order by id", [id])).map(callView); }
  saveEffects(id, effects) { return this.db.tx(async (q) => { for (const e of effects) await q('update decisions set effect = $3 where run_id = $1 and id = $2', [id, e.decision, e.effect]); }); }
  saveReport(id, report) { return this.db.query('insert into reports (run_id, report) values ($1, $2::jsonb) on conflict (run_id) do update set report = excluded.report, created_at = now()', [id, json(report)]); }
  async report(id) { return (await this.db.query('select report from reports where run_id = $1', [id]))[0]?.report ?? null; }

  createExperiment(id, e) { return this.db.query('insert into experiments (id, name, status, spec, seeds) values ($1,$2,$3,$4::jsonb,$5::jsonb)', [id, e.name, 'running', json(e.spec), json(e.seeds)]); }
  updateExperiment(id, e) { return this.db.query('update experiments set status = $2, results = $3::jsonb, error = $4, finished_at = case when $2 = \'running\' then null else now() end where id = $1', [id, e.status, json(e.results), e.error ?? null]); }
  listExperiments() { return this.db.query('select id, name, status, seeds, results, error, spec, created_at, finished_at from experiments order by created_at desc limit 50'); }
  async getExperiment(id) { return (await this.db.query('select * from experiments where id = $1', [id]))[0] ?? null; }
  deleteExperiment(id) { return this.db.query('delete from experiments where id = $1 returning id', [id]); }
  recoverExperiments() { return this.db.query("update experiments set status = 'stopped', error = 'The server restarted before this finished', finished_at = now() where status = 'running'"); }
}
export const ORDER = ['alpha', 'beta', 'gamma', 'delta'];
const callView = (c) => ({ town: c.town, decision: c.decision_id, purpose: c.purpose, provider: c.provider, model: c.model, served: c.served, ok: c.ok, error: c.error, message: c.message, inputTokens: c.input_tokens, outputTokens: c.output_tokens, cachedTokens: c.cached_tokens, cost: c.cost, latencyMs: c.latency_ms, at: c.at });
