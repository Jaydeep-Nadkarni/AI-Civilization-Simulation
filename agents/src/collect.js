import { buildReport } from '@fourtowns/engine';

/** Gathers a run's records in memory and builds its report. Used by the CLI, experiments and tests. */
export class Collector {
  constructor() { this.towns = {}; this.sinks = { founding: (x) => { this.#t(x.town).founding = x; }, map: (x) => { this.#t(x.town).map = x.map; }, day: (x) => { const t = this.#t(x.town); t.series.push({ day: x.day, params: x.params, score: x.score, penalties: x.penalties }); t.timeline.push(...x.log); for (const k in x.byFunction) t.byFunction[k] = (t.byFunction[k] ?? 0) + x.byFunction[k]; if (this.frames) t.frames.push(x.frame); }, decision: (x) => { this.#t(x.town).decisions.push(x); }, forecast: (x) => { const d = this.#t(x.town).decisions.find((y) => y.id === x.decision); if (d) (d.forecastResults ??= []).push(x.result); } }; this.frames = false; }
  #t(id) { return (this.towns[id] ??= { series: [], timeline: [], decisions: [], byFunction: {}, frames: [], founding: null, map: null }); }
  emit = (kind, x) => this.sinks[kind]?.(x);
  report(runner, { run = null, counterfactual = null } = {}) {
    const { sim } = runner;
    return buildReport({ run, config: sim.config, schedule: sim.world.schedule, diplomacy: sim.diplomacy, counterfactual, towns: Object.keys(sim.towns).map((id) => { const t = this.towns[id]; const c = runner.controllers[id]; return { id, name: sim.towns[id].name, controller: { kind: c.kind, label: c.label, model: c.profile?.model ?? null, provider: c.profile?.provider ?? null }, base: sim.base[id], state: sim.towns[id], series: t.series, decisions: t.decisions, foundingCalls: t.founding?.calls ?? [], timeline: t.timeline, byFunction: t.byFunction }; }) });
  }
}
