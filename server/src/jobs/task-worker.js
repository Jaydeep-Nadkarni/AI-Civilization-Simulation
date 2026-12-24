import { parentPort, workerData } from 'node:worker_threads';
import { replay, finalScore, KPIS, getParam } from '@fourtowns/engine';
import { Runner, Collector } from '@fourtowns/agents';

// Short jobs that need a core of their own: testing decisions by replay, and experiment seeds.
const TASKS = {
  /** Re-run the year without one decision. The effect is what the final score loses. */
  async effects({ config, foundings, decisions, checkpoints, scores, tests }) {
    const actual = Object.fromEntries(Object.entries(scores).map(([id, s]) => [id, finalScore(s.slice(1))]));
    for (const x of tests) {
      const from = [...checkpoints].reverse().find((c) => c.day < x.day)?.state ?? null; const s = scores[x.town].slice(1, (from?.day ?? 0) + 1);
      replay({ config, foundings, decisions, from, skip: (day, town) => town === x.town && day === x.day, onDay: (sim) => s.push(sim.scores[x.town].total) });
      parentPort.postMessage({ t: 'progress', value: { decision: x.decision, town: x.town, day: x.day, effect: actual[x.town] - finalScore(s) } });
    }
  },
  async seed({ config, controllers, options, env }) {
    const c = new Collector(); const runner = new Runner({ config, controllers, options, env, emit: c.emit }); while (!runner.sim.done) await runner.step();
    const report = c.report(runner); const towns = Object.fromEntries(Object.values(runner.sim.towns).map((t) => [t.id, { score: report.towns.find((x) => x.id === t.id).final, kpis: Object.fromEntries(KPIS.map((k) => [k.id, getParam(t.v, k.param)])), fallbacks: report.decisions[t.id].fallbacks, rejected: report.decisions[t.id].rejected, tokens: report.decisions[t.id].inputTokens + report.decisions[t.id].outputTokens, cost: report.decisions[t.id].cost }]));
    parentPort.postMessage({ t: 'progress', value: { seed: config.seed, results: towns, winner: report.ranking[0].id, events: report.events.length } });
  },
};
try { await TASKS[workerData.task](workerData.input); parentPort.postMessage({ t: 'done' }); } catch (e) { parentPort.postMessage({ t: 'error', message: String(e.message).slice(0, 500) }); }
