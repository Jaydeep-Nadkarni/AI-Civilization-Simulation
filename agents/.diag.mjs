import { Runner, PRESETS } from './src/index.js';
const p = (id) => ({ kind: 'model', profile: PRESETS.find((x) => x.id === id) }); const [seed, town, from, to, step] = process.argv.slice(2);
const r = new Runner({ config: { seed, days: 3650 }, controllers: { alpha: p('mock-growth'), beta: p('mock-welfare'), gamma: p('mock-green'), delta: { kind: 'rules' } } });
let acc = {}, n = 0;
while (r.sim.day < +to) { await r.step(); const t = r.sim.towns[town]; const f = t.v.fin; n++;
  for (const [k, x] of Object.entries(f)) if (/^(rev|exp)[A-Z]/.test(k)) acc[k] = (acc[k] ?? 0) + x;
  if (r.sim.day % +step === 0) { if (r.sim.day >= +from) { const v = t.v; console.log(`d${r.sim.day} tre ${(f.treasury/1e5).toFixed(0)}L firm ${(f.firmCash/1e5).toFixed(0)}L hh ${(f.householdSavings/1e5).toFixed(0)}L pop ${v.pop.total} un ${v.labour.unemploymentRate.toFixed(0)} rate ${f.interestRate} staff ${Object.values(v.labour).length} food ${v.agri.foodSecurity.toFixed(0)} pow ${v.energy.reliability.toFixed(0)} ev ${r.sim.world.active.map((e) => e.type)}`); console.log('   ' + Object.entries(acc).map(([k, x]) => [k, Math.round(x / n / 1000)]).filter((x) => x[1]).map((x) => x.join(' ')).join(', ')); } acc = {}; n = 0; } }
