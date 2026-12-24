import { randomUUID } from 'node:crypto';
import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';
import { Simulation, buildReport, buildPeriod, periodsUpTo, decisionWeight, compareRuns, describe, KPIS, PARAMS } from '@fourtowns/engine';
import { ORDER } from '../db/store.js';
import { readEnv } from '../env.js';
import { view } from '../views.js';

const fail = (status, m) => Object.assign(new Error(m), { status });
const W = PARAMS.length + 1; const slim = (x) => Number(x.toPrecision(7));

/** Owns the workers. One worker per open run; a small pool for background analysis. */
export class Manager {
  constructor(store, { analyse = true, testsPerTown = 14, log = console } = {}) { this.store = store; this.live = new Map(); this.opening = new Map(); this.queue = []; this.busy = 0; this.pool = Math.max(1, Math.min(3, availableParallelism() - 3)); this.analyse = analyse; this.testsPerTown = testsPerTown; this.log = log; this.jobs = new Set(); this.progress = new Map(); }

  async create(spec, { autoplay = false, speed = 5 } = {}) {
    const id = randomUUID(); await this.store.createRun(id, spec, new Simulation({ ...spec.config, warmup: 0 }).world.schedule);
    const L = await this.#open({ id, ...spec, status: 'founding' }, null, speed); L.worker.postMessage({ t: 'cmd', action: autoplay ? 'play' : 'found' }); return id;
  }

  /** Start a worker for a stored run, or return the one that is already open. */
  async open(id) {
    if (this.live.has(id)) return this.live.get(id); if (this.opening.has(id)) return this.opening.get(id);
    const p = (async () => { const run = await this.store.getRun(id); if (!run) throw fail(404, 'No such run'); if (run.status === 'finished') throw fail(409, 'This run has finished. Restart it to play it again.'); return this.#open(run, await this.store.loadState(id), 5); })();
    this.opening.set(id, p); try { return await p; } finally { this.opening.delete(id); }
  }
  #open(run, state, speed) {
    // Keep at most three runs loaded; close the ones nobody is playing.
    const idle = [...this.live.values()].filter((x) => x.status !== 'running' && x.status !== 'founding' && !x.clients.size); for (const x of idle.slice(0, Math.max(0, this.live.size - 2))) this.close(x.id);
    const L = { id: run.id, status: run.status, reason: run.reason ?? null, day: run.day ?? 0, days: run.config.days, speed, thinking: null, clients: new Set(), views: new Map(), seq: 0, saving: Promise.resolve(), waiting: [], worker: null, finished: false };
    L.worker = new Worker(new URL('./run-worker.js', import.meta.url), { workerData: { config: run.config, options: run.options, controllers: run.controllers, state, speed, env: readEnv() } });
    this.live.set(run.id, L); L.worker.on('message', (m) => this.#message(L, m)); L.worker.on('error', (e) => this.#lost(L, e.message)); L.worker.on('exit', () => { if (this.live.get(L.id) === L) this.live.delete(L.id); for (const v of L.views.values()) v.no(fail(503, 'The run was closed')); L.closed?.(); });
    return new Promise((ok, no) => { L.ready = () => ok(L); L.worker.once('error', no); });
  }
  #lost(L, message) { this.log.error(`Run ${L.id}: ${message}`); L.status = 'failed'; L.reason = { kind: 'crash', message: String(message).slice(0, 400) }; this.store.setStatus(L.id, 'failed', L.reason).catch(() => {}); this.#send(L, 'status', this.statusOf(L)); }

  #message(L, m) {
    if (m.t === 'ready') L.ready();
    else if (m.t === 'batch') { L.day = m.batch.day; this.#stream(L, m.batch); L.waiting.push(m.batch); if (m.batch.state) this.#save(L); }
    else if (m.t === 'status') { L.status = m.status; L.reason = m.reason; L.speed = m.speed; L.thinking = null; this.#send(L, 'status', this.statusOf(L)); L.saving = L.saving.then(() => (m.status === 'finished' ? this.#finish(L) : this.store.setStatus(L.id, m.status, m.reason))).catch((e) => this.#lost(L, e.message)); }
    else if (m.t === 'thinking') { L.thinking = m.on ? m.day : null; this.#send(L, 'status', this.statusOf(L)); }
    else if (m.t === 'answer') { const v = L.views.get(m.id); L.views.delete(m.id); if (m.error) v?.no(fail(m.status, m.error)); else v?.ok(m.value); }
    else if (m.t === 'closed') L.closed?.();
  }
  #save(L) {
    const parts = L.waiting; L.waiting = []; const b = { foundings: [], maps: [], days: [], decisions: [], forecasts: [], calls: [] }; for (const p of parts) for (const k in b) b[k].push(...p[k]);
    const end = parts[parts.length - 1]; Object.assign(b, { day: end.day, state: end.state, keep: end.keep });
    L.saving = L.saving.then(() => this.store.saveBatch(L.id, b)).then(() => { L.worker.postMessage({ t: 'saved', day: b.day }); }).catch((e) => { this.#lost(L, `Could not save day ${b.day}: ${e.message}`); L.worker.terminate(); });
  }

  statusOf(L) { return { status: L.status, reason: L.reason, day: L.day, speed: L.speed, thinking: L.thinking }; }
  #send(L, event, data) { const s = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`; for (const c of L.clients) c.write(s); }
  /** Several days may share a message at high speed. Only the last day's buildings are sent. */
  #stream(L, b) {
    if (!L.clients.size) return;
    if (b.foundings.length) this.#send(L, 'founding', b.foundings.map((f) => ({ town: f.town, name: f.name, controller: f.controller, status: f.founding.status })));
    if (b.days.length) { const days = new Map(); const last = {}; for (const d of b.days) { if (!days.has(d.day)) days.set(d.day, { day: d.day, towns: {} }); days.get(d.day).towns[d.town] = { p: d.params.map(slim), score: d.score, penalties: d.penalties, roads: d.frame.roads, log: d.log, crises: d.crises }; if (d.day === b.day) last[d.town] = { b: d.frame.b, works: d.frame.works }; } this.#send(L, 'days', { days: [...days.values()], day: b.day, frames: last }); }
    for (const d of b.decisions) this.#send(L, 'decision', { ...d, calls: b.calls.filter((c) => c.decision === d.id) }); for (const f of b.forecasts) this.#send(L, 'forecast', f);
  }
  async subscribe(id, res) {
    const L = this.live.get(id); if (!L) { const run = await this.store.getRun(id); if (!run) throw fail(404, 'No such run'); res.write(`event: status\ndata: ${JSON.stringify({ status: run.status, reason: run.reason, day: run.day, speed: 5, thinking: null, analysis: this.progress.get(id) ?? null })}\n\n`); if (run.status === 'finished') return () => {}; }
    const X = L ?? await this.open(id); X.clients.add(res); res.write(`event: status\ndata: ${JSON.stringify(this.statusOf(X))}\n\n`); return () => X.clients.delete(res);
  }

  async command(id, action, args = {}) { const L = await this.open(id); if (L.status === 'failed') throw fail(409, 'This run stopped on an error. Restart it to try again.'); L.worker.postMessage({ t: 'cmd', action, ...args }); return this.statusOf(L); }
  async view(id, name, args) {
    const L = this.live.get(id); if (L && !['failed', 'finished'].includes(L.status)) return new Promise((ok, no) => { const n = ++L.seq; L.views.set(n, { ok, no }); L.worker.postMessage({ t: 'view', id: n, name, args }); });
    if (L) await L.saving; const s = await this.#state(id); return view(s.sim, name, args);
  }
  // Finished runs are read-only, so their state is parsed once and kept.
  async #state(id) { if (this.cached?.id === id) return this.cached.state; const state = await this.store.loadState(id); if (!state) throw fail(409, 'Nothing has been recorded for this run yet'); if ((await this.store.getRun(id)).status === 'finished') this.cached = { id, state }; return state; }

  /** Save everything and let the worker go. */
  async close(id) { const L = this.live.get(id); if (!L) return; await new Promise((ok) => { L.closed = ok; L.worker.postMessage({ t: 'close' }); setTimeout(ok, 5000).unref(); }); await L.saving; await L.worker.terminate(); if (this.live.get(id) === L) this.live.delete(id); for (const c of L.clients) c.end(); if (['running', 'founding'].includes(L.status)) await this.store.setStatus(id, 'paused', null); }
  async remove(id) { await this.close(id); if (this.cached?.id === id) this.cached = null; return this.store.deleteRun(id); }
  async shutdown() { for (const j of this.jobs) j.terminate(); this.queue = []; await Promise.all([...this.live.keys()].map((id) => this.close(id))); await Promise.allSettled([...(this.background ?? [])]); }

  // ----- After the last day
  async #finish(L) {
    const report = await this.report(L.id, { fresh: true }); await this.store.finish(L.id, { ranking: report.ranking, winners: Object.fromEntries(Object.entries(report.winners).map(([k, w]) => [k, w?.town ?? null])) });
    this.#send(L, 'finished', { ranking: report.ranking }); if (this.analyse) this.#background(this.testDecisions(L.id)); setTimeout(() => this.close(L.id).catch(() => {}), 1500).unref();
  }
  #background(p) { this.background ??= new Set(); const q = p.catch((e) => this.log.error(e.message)).finally(() => this.background.delete(q)); this.background.add(q); }
  /** Daily records in the form the report builders expect. */
  async history(id) {
    const run = await this.store.getRun(id); if (!run) throw fail(404, 'No such run'); const [{ towns, days, data }, decisions, log, spending, state, calls] = await Promise.all([this.store.seriesBuffer(id), this.store.decisions(id), this.store.log(id, { limit: 20000 }), this.store.spending(id), this.store.loadState(id), this.store.foundingCalls(id)]); if (!days) throw fail(409, 'Nothing has been recorded for this run yet');
    const closing = Object.fromEntries((await this.store.day(id, days - 1)).map((d) => [d.town, d]));
    return { run, state, days: days - 1, towns: towns.map((t, k) => { const info = run.towns.find((x) => x.town === t); const by = {}; for (const r of spending) if (r.town === t) for (const f in r.spending) by[f] = (by[f] ?? 0) + r.spending[f]; return { id: t, name: info.name, controller: info.controller, base: info.base, state: state.sim.towns[t], byFunction: by, decisions: decisions.filter((d) => d.town === t), foundingCalls: calls.filter((c) => c.town === t), timeline: log.filter((x) => x.town === t), series: Array.from({ length: days }, (_, d) => { const o = (k * days + d) * W; return { day: d, score: data[o], params: data.subarray(o + 1, o + W), penalties: d === days - 1 ? closing[t].penalties : {} }; }) }; }) };
  }
  async report(id, { fresh = false } = {}) {
    if (!fresh) { const r = await this.store.report(id); if (r) return r; } const h = await this.history(id); if (h.days < 1) throw fail(409, 'The report needs at least one simulated day');
    const cf = {}; for (const t of h.towns) { const xs = t.decisions.filter((d) => d.effect !== null).map((d) => ({ decision: d.id, day: d.day, effect: d.effect, text: d.results.filter((r) => r.status !== 'rejected').slice(0, 3).map(describe).join('; ') })).sort((a, b) => b.effect - a.effect); if (xs.length) cf[t.id] = xs; }
    const report = buildReport({ run: { id, name: h.run.name, created: h.run.created_at, options: h.run.options, complete: h.days >= h.run.days }, config: h.run.config, schedule: h.state.sim.world.schedule, diplomacy: h.state.sim.diplomacy, counterfactual: Object.keys(cf).length ? cf : null, towns: h.towns }); const clean = JSON.parse(JSON.stringify(report));
    if (h.days >= h.run.days) await this.store.saveReport(id, clean); return clean;
  }
  async periods(id, kind) { const h = await this.history(id); return periodsUpTo(kind, h.days).map((p) => buildPeriod(p, h.towns)); }

  /** Start (or resume) testing the decisions of a finished run. Results already measured are kept. */
  startTests(id) { if (!this.progress.has(id)) this.#background(this.testDecisions(id)); }
  /** Measure the larger decisions by replaying the year without each one. */
  async testDecisions(id) {
    if (this.progress.has(id)) return; const h = await this.history(id); const tests = h.towns.flatMap((t) => t.decisions.filter((d) => d.effect === null && d.results.some((r) => r.status !== 'rejected')).sort((a, b) => decisionWeight(b) - decisionWeight(a)).slice(0, this.testsPerTown).map((d) => ({ town: t.id, day: d.day, decision: d.id }))); if (!tests.length) return;
    const state = { done: 0, total: tests.length }; this.progress.set(id, state);
    try {
      const input = { config: h.run.config, foundings: Object.fromEntries(h.run.towns.map((t) => [t.town, t.founding?.document ?? null])), decisions: h.towns.flatMap((t) => t.decisions.map((d) => ({ id: d.id, town: d.town, day: d.day, actions: d.actions }))), checkpoints: await this.store.checkpoints(id), scores: Object.fromEntries(h.towns.map((t) => [t.id, t.series.map((d) => d.score)])) };
      const n = Math.min(this.pool, tests.length); const effects = [];
      await Promise.all(Array.from({ length: n }, (_, k) => this.task('effects', { ...input, tests: tests.filter((_x, i) => i % n === k) }, (v) => { effects.push(v); state.done += 1; })));
      await this.store.saveEffects(id, effects); await this.report(id, { fresh: true });
    } finally { this.progress.delete(id); }
  }

  // ----- Background pool
  task(task, input, onProgress) { return new Promise((ok, no) => { this.queue.push({ task, input, onProgress, ok, no }); this.#next(); }); }
  #next() {
    while (this.busy < this.pool && this.queue.length) {
      const j = this.queue.shift(); this.busy += 1; const w = new Worker(new URL('./task-worker.js', import.meta.url), { workerData: { task: j.task, input: j.input } }); this.jobs.add(w); let error = null;
      w.on('message', (m) => { if (m.t === 'progress') j.onProgress(m.value); if (m.t === 'error') error = new Error(m.message); }); w.on('error', (e) => { error = e; }); w.on('exit', (code) => { this.jobs.delete(w); this.busy -= 1; if (error || code) j.no(error ?? new Error('Analysis was stopped')); else j.ok(); this.#next(); });
    }
  }

  // ----- Many seeds
  async experiment({ name, spec, seeds }) {
    const id = randomUUID(); const e = { id, name, status: 'running', results: [], stop: false }; await this.store.createExperiment(id, { name, spec, seeds }); this.experiments ??= new Map(); this.experiments.set(id, e); const env = readEnv();
    this.#background((async () => {
      const work = seeds.map((seed) => async () => { if (e.stop) return; await this.task('seed', { config: { ...spec.config, seed }, controllers: spec.controllers, options: spec.options, env }, (v) => { e.results.push(v); }); if (!e.stop) await this.store.updateExperiment(id, e); });
      try { const model = Object.values(spec.controllers).some((c) => c.kind === 'model' && c.profile.kind !== 'mock'); if (model) for (const w of work) await w(); else await Promise.all(work.map((w) => w())); if (!e.stop) e.status = 'finished'; } catch (x) { if (!e.stop) { e.status = 'failed'; e.error = x.message; } e.stop = true; }
      await this.store.updateExperiment(id, e); this.experiments.delete(id);
    })()); return id;
  }
  async stopExperiment(id) { const e = this.experiments?.get(id); if (e) { e.stop = true; e.status = 'stopped'; await this.store.updateExperiment(id, e); } }
  static summary(x) { return x.results.length ? compareRuns(x.results, ORDER, ['score', ...KPIS.map((k) => k.id)]) : null; }
}
