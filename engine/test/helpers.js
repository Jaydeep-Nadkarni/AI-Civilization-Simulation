import { Simulation } from '@fourtowns/engine';

export const one = (id = 'alpha', o = {}) => new Simulation({ diplomacy: false, towns: [{ id, name: id, variant: 0 }], ...o });
/** Run to `until`, giving `script[day]` actions to every listed town. */
export function run(sim, until, script = {}) {
  const results = [];
  while (sim.day < until) { const a = script[sim.day + 1]; const r = sim.step(a ? Object.fromEntries(Object.keys(sim.towns).map((id) => [id, { id: `${id}-${sim.day + 1}`, actions: a }])) : {}); for (const id in r) if (r[id].results) results.push(...r[id].results); }
  return results;
}
/** Two copies of the same town, one of which acts. */
export function compare(until, script, o = {}) {
  const a = one('alpha', o); const b = one('alpha', o); run(a, until); const results = run(b, until, script);
  return { idle: a.towns.alpha.v, acted: b.towns.alpha.v, results, a, b };
}
