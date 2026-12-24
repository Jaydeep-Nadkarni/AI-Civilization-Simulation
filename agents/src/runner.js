import { Simulation, snapshot, townRecord, townMap, evaluateForecast, getParam, EVENTS } from '@fourtowns/engine';
import { openingOf } from './protocol/reference.js';
import { ModelController } from './controllers/llm.js';
import { RuleController, IdleController } from './controllers/rules.js';
import { validateProfile } from './providers/presets.js';

export const RUN_DEFAULTS = { interval: 7, decideOnShock: true, onQuota: 'pause' };

export function createController(town, spec, run, env) {
  if (spec.kind === 'rules') return new RuleController({ town, rules: spec.rules });
  if (spec.kind === 'idle') return new IdleController({ town });
  return new ModelController({ town, profile: validateProfile(spec.profile), run, env });
}
export class QuotaPause extends Error { constructor(town, message, retryAfterMs) { super(message); this.name = 'QuotaPause'; this.town = town; this.retryAfterMs = retryAfterMs; } }

/**
 * Drives one experiment: asks each controller, hands the answers to the engine and emits records.
 * It has no opinion about storage or display. All towns are asked on the same days, at the same time
 * and with the same schema, and none sees another's answer before the day is played.
 */
export class Runner {
  constructor({ config, controllers, options = {}, env = process.env, emit = () => {} }) {
    this.options = { ...RUN_DEFAULTS, ...options }; this.sim = new Simulation(config); this.emit = emit; this.env = env; this.specs = controllers; this.founded = false; this.last = {}; this.open = []; this.held = {};
    const first = Object.keys(this.sim.towns)[0]; const c = this.sim.config;
    this.run = { days: c.days, maxActions: c.maxActions, interval: this.options.interval, weights: c.weights, diplomacy: c.diplomacy, opening: openingOf(snapshot(this.sim, first)) };
    this.controllers = Object.fromEntries(Object.keys(this.sim.towns).map((id) => [id, createController(id, controllers[id], this.run, env)]));
  }

  async found(signal) {
    if (this.founded) return; const ids = Object.keys(this.sim.towns);
    const answers = await Promise.all(ids.map((id) => this.controllers[id].found(snapshot(this.sim, id), { signal })));
    ids.forEach((id, i) => { const a = answers[i]; if (a.status === 'fallback' && a.error === 'quota' && this.options.onQuota === 'pause') throw new QuotaPause(id, a.message, a.retryAfterMs); });
    ids.forEach((id, i) => { const a = answers[i]; const r = a.document ? this.sim.found(id, a.document) : null; this.emit('founding', { town: id, status: a.status, document: r?.doc ?? null, notes: r?.notes ?? [], rationale: a.rationale ?? '', error: a.error ?? null, message: a.message ?? null, calls: a.calls }); });
    this.founded = true;
    for (const id of ids) { this.emit('map', { town: id, map: townMap(this.sim.towns[id]) }); this.emit('day', { ...townRecord(this.sim, id), penalties: this.sim.scores[id].penalties }); }
  }

  due() {
    const { day, world } = this.sim; if (day % this.options.interval === 0) return true;
    // A new world event is a decision point for every town at once.
    return this.options.decideOnShock && world.active.some((e) => e.start === day && EVENTS[e.type]);
  }

  async step(signal) {
    const { sim } = this; if (sim.done) return null; if (!this.founded) await this.found(signal);
    const ids = Object.keys(sim.towns);
    let decisions = null;
    if (this.due()) {
      // Answers already given are kept if another town's provider is out of quota or the run is stopped.
      const missing = ids.filter((id) => !this.held[id]); const before = Object.fromEntries(missing.map((id) => [id, structuredClone(this.controllers[id].save())]));
      const done = await Promise.allSettled(missing.map((id) => this.controllers[id].decide(snapshot(sim, id), { previous: this.last[id] ?? null, signal })));
      let stop = null;
      missing.forEach((id, i) => {
        const a = done[i]; const quota = a.status === 'fulfilled' && a.value.error === 'quota' && this.options.onQuota === 'pause';
        if (a.status === 'fulfilled' && !quota) { this.held[id] = a.value; return; }
        this.controllers[id].load(before[id]); stop ??= quota ? new QuotaPause(id, a.value.message, a.value.retryAfterMs) : a.reason;
      });
      if (stop) throw stop;
      decisions = this.held; this.held = {};
    }
    const out = sim.step(decisions ?? {});
    for (const id of ids) {
      const d = decisions?.[id];
      if (d) { d.results = out[id].results ?? []; this.last[id] = d; for (const f of d.forecast ?? []) this.open.push({ town: id, decision: d.id, observed: d.observed, from: getParam(sim.towns[id].v, f.metric), ...f }); this.emit('decision', d); }
      this.emit('day', { ...townRecord(sim, id), penalties: sim.scores[id].penalties });
    }
    this.#checkForecasts();
    return { day: sim.day, done: sim.done };
  }

  #checkForecasts() {
    const { sim } = this; const keep = [];
    for (const f of this.open) { if (sim.day < f.observed + f.days) { keep.push(f); continue; } const t = sim.towns[f.town]; const r = evaluateForecast(f, f.observed, (id, day) => (day === f.observed ? f.from : getParam(t.v, id))); this.emit('forecast', { town: f.town, decision: f.decision, result: { metric: r.metric, direction: r.direction, days: r.days, from: r.from, to: r.to, actual: r.actual, hit: r.hit, checked: r.checked } }); }
    this.open = keep;
  }

  checkpoint() { return { sim: this.sim.checkpoint(), founded: this.founded, last: this.last, open: this.open, held: this.held, controllers: Object.fromEntries(Object.entries(this.controllers).map(([id, c]) => [id, c.save()])) }; }
  static restore({ state, controllers, options, env, emit }) {
    const r = new Runner({ config: state.sim.config, controllers, options, env, emit }); r.sim = Simulation.restore(state.sim); r.founded = state.founded; r.last = structuredClone(state.last); r.open = structuredClone(state.open); r.held = structuredClone(state.held ?? {}); for (const id in r.controllers) r.controllers[id].load(state.controllers[id]); return r;
  }
}
