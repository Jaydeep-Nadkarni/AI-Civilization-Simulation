#!/usr/bin/env node
// Runs a full simulation in the terminal, without the server. Example:
//   npm run simulate -- --seed monsoon --interval 7 --out data/reports
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { Runner, Collector, PRESETS } from '@fourtowns/agents';
import { formatINR, reportCSV } from '@fourtowns/engine';

try { process.loadEnvFile(fileURLToPath(new URL('../.env', import.meta.url))); } catch { /* no .env: scripted controllers need no keys */ }
const args = {}; for (let i = 2; i < process.argv.length; i++) { const a = process.argv[i]; if (a.startsWith('--')) args[a.slice(2)] = process.argv[i + 1]?.startsWith('--') || process.argv[i + 1] === undefined ? true : process.argv[++i]; }
if (args.help) { console.log('Options: --seed text  --days 365  --interval 7  --events 1  --alpha/--beta/--gamma/--delta <preset id|rules|idle>  --out folder\nPresets:', PRESETS.map((p) => p.id).join(', ')); process.exit(0); }
const spec = (x) => { if (x === 'rules' || x === 'idle') return { kind: x }; const p = PRESETS.find((q) => q.id === x); if (!p) { console.error(`Unknown controller "${x}". Use --help to list them.`); process.exit(1); } return { kind: 'model', profile: p }; };
const controllers = { alpha: spec(args.alpha ?? 'mock-growth'), beta: spec(args.beta ?? 'mock-welfare'), gamma: spec(args.gamma ?? 'mock-green'), delta: spec(args.delta ?? 'rules') };
const collect = new Collector(); const runner = new Runner({ config: { seed: String(args.seed ?? 'four-towns'), days: Number(args.days ?? 365), eventRate: Number(args.events ?? 1), diplomacy: args.diplomacy !== 'off' }, controllers, options: { interval: Number(args.interval ?? 7) }, emit: collect.emit });
const t0 = performance.now(); while (!runner.sim.done) { const r = await runner.step(); if (r.day % 91 === 0) console.log(`day ${r.day}: ${Object.values(runner.sim.towns).map((t) => `${t.name} ${runner.sim.scores[t.id].total.toFixed(1)}`).join('  ')}`); }
const ms = performance.now() - t0; const r = collect.report(runner);
console.log(`\n${r.days} days in ${(ms / 1000).toFixed(1)} s, seed "${r.seed}"\n`);
for (const x of r.ranking) { const f = r.decisions[x.id]; const v = runner.sim.towns[x.id].v; console.log(`${x.rank}. ${x.name.padEnd(7)} ${String(x.score).padEnd(6)} ${x.controller.padEnd(32)} GDP ${v.econ.gdpGrowth.toFixed(1)}%  treasury ${formatINR(v.fin.treasury)}  ${f.actions} actions, ${f.rejected} rejected, ${f.fallbacks} fallbacks, ${f.inputTokens + f.outputTokens} tokens`); }
console.log(); for (const a of r.answers) console.log(`${a.question} ${a.name ?? a.note}`);
if (args.out) { const dir = String(args.out); mkdirSync(dir, { recursive: true }); const base = join(dir, `report-${r.seed.replace(/[^\w-]/g, '_')}`); writeFileSync(`${base}.json`, JSON.stringify(r, null, 2)); writeFileSync(`${base}.csv`, reportCSV(r)); console.log(`\nSaved ${base}.json and .csv`); }
