import { clamp, saturate, toward, safeDiv } from '../core/util.js';
import { normalCdf, inverseNormal } from '../core/rng.js';
import { PRIVATE_JOBS, PUBLIC_JOBS, wageFor } from './labour.js';

/**
 * Income distribution. Residents belong to groups defined by the main earner's occupation; income
 * within a group is lognormal. Poverty and quintiles come from the resulting mixture.
 */
export function incomeDistribution(v, t) {
  const l = v.labour; const f = v.fin;
  const N = Math.max(1, v.pop.total);
  const netTax = 1 - (f.incomeTaxRate / 100) * (f.taxCompliance / 100);
  const prog = clamp(t.mod['fiscal.progressive'], 0, 1);
  const spread = N / Math.max(1, l.employed + l.unemployed * 0.9);      // residents supported per labour-force member
  const extra = v.intl.remittances / N;
  const groups = [];
  const avg = Math.max(1, l.avgWage);
  for (const j of [...PUBLIC_JOBS, ...PRIVATE_JOBS]) {
    if (l[j] <= 0) continue;
    const w = wageFor(v, j);
    const relief = prog * 0.09 * clamp(avg / w - 0.9, -0.8, 1);
    groups.push({ n: l[j] * spread, inc: (w * clamp(netTax + relief, 0.3, 1)) / spread + extra });
  }
  if (l.officials > 0) groups.push({ n: l.officials * spread, inc: (1500 * (l.wageIndex / 100) * netTax) / spread + extra });
  const support = (v.social.welfareBenefit * t.s.welfareReach + 78 * (v.econ.cpi / 100)) / 1.0;
  if (l.unemployed > 0) groups.push({ n: l.unemployed * spread * 0.9, inc: support / spread * 1.25 + extra + 46 * (v.econ.cpi / 100) });
  // Owners of firms, a fixed 7% of residents, receive most distributed profit. Two weeks are averaged:
  // one large invoice paid today does not make a town unequal today.
  const owned = t.s.dividends14 ?? t.s.dividends;
  const owners = N * 0.07;
  const scale = (N - owners) / Math.max(1, groups.reduce((s, g) => s + g.n, 0));
  for (const g of groups) { g.n *= scale; g.inc += (owned * 0.25) / N; }
  groups.push({ n: owners, inc: avg * 0.55 + (owned * 0.75) / Math.max(1, owners) });

  const sd = v.social.incomeDispersion;
  for (const g of groups) g.mu = Math.log(Math.max(1, g.inc)) - (sd * sd) / 2;
  const total = groups.reduce((s, g) => s + g.n, 0);
  const below = (x) => groups.reduce((s, g) => s + g.n * normalCdf((Math.log(x) - g.mu) / sd), 0) / total;
  const incomeBelow = (x) => groups.reduce((s, g) => s + g.n * g.inc * normalCdf((Math.log(x) - g.mu) / sd - sd), 0);
  const grand = groups.reduce((s, g) => s + g.n * g.inc, 0);
  const quantile = (q) => { let lo = 1; let hi = 40000; for (let i = 0; i < 26; i++) { const m = Math.sqrt(lo * hi); if (below(m) < q) lo = m; else hi = m; } return Math.sqrt(lo * hi); };
  const cuts = [0.2, 0.4, 0.6, 0.8].map(quantile);
  const cum = [...cuts.map(incomeBelow), grand];
  const fifth = cum.map((x, i) => (x - (i ? cum[i - 1] : 0)) / (total * 0.2));
  // Gini from the Lorenz curve at the quintiles, with the usual grouped-data correction.
  let area = 0; let prev = 0;
  for (const x of cum) { area += (prev + x / grand) * 0.1; prev = x / grand; }
  const gini = clamp((1 - 2 * area) * 1.06, 0, 1) * 100;
  return { below, fifth, gini };
}

export function stepSociety(c) {
  const { t, v } = c;
  const s = v.social; const l = v.labour; const e = v.econ; const g = v.gov;
  s.programmeSpend = t.spend.social;
  s.povertyLine = s.basicNeeds * (e.cpi / 100);
  const dist = incomeDistribution(v, t);
  const relief = 1 - 0.22 * saturate(t.eff.social, 9000) - 0.0022 * v.housing.rentSupport - 0.0006 * v.edu.tuitionSupport;
  s.povertyRate = clamp(dist.below(s.povertyLine) * 100 * relief + safeDiv(v.pop.displaced, v.pop.total) * 40, 0, 100);
  s.gini = dist.gini;
  [s.incomeQ1, s.incomeQ2, s.incomeQ3, s.incomeQ4, s.incomeQ5] = dist.fifth;

  const base = t.s.baseIncome || e.householdIncome || 1;
  const N = v.pop.total;
  s.incomeSatisfaction = clamp(58 + 85 * (e.householdIncome / base - 1) - 1.6 * (l.unemploymentRate - 9) - 1.1 * Math.max(0, e.inflation - 5) - 0.3 * (s.povertyRate - 18), 0, 100);
  s.healthSatisfaction = clamp(0.55 * v.health.index + 0.45 * v.health.wellness, 0, 100);
  s.safetySatisfaction = clamp(g.safety - 0.35 * v.disaster.threat, 0, 100);
  s.housingSatisfaction = clamp(74 - 0.7 * v.housing.crowding - 0.7 * Math.max(0, v.housing.affordability - 14) - 5 * v.energy.blackoutHours + 0.16 * (v.housing.quality - 60) - 0.18 * v.energy.conservation - 0.3 * v.water.rationing - 0.1 * v.transport.congestion, 0, 100);
  s.environmentSatisfaction = clamp(0.45 * v.env.airQuality + 0.25 * v.env.greenSpace + 0.3 * v.water.quality, 0, 100);
  s.freedomSatisfaction = clamp(0.3 * g.participation + 0.3 * g.trust + 0.22 * t.s.rights + 0.18 * (100 - g.corruption), 0, 100);
  s.foodSatisfaction = v.agri.foodSecurity;
  const taxPain = 0.22 * Math.max(0, v.fin.taxBurden - 14);
  const goal = 0.25 * s.incomeSatisfaction + 0.16 * s.healthSatisfaction + 0.14 * s.safetySatisfaction + 0.13 * s.housingSatisfaction + 0.1 * s.environmentSatisfaction + 0.1 * s.freedomSatisfaction + 0.12 * s.foodSatisfaction - taxPain;
  s.happiness = toward(s.happiness, clamp(goal, 0, 100), s.happinessSpeed);
  s.cohesion = toward(s.cohesion, clamp(78 - 0.55 * s.gini + 0.25 * (g.trust - 50) + 14 * saturate(t.eff.social, 7000) - Math.max(0, v.pop.netMigration30 / Math.max(1, N) * 100 - 2) * 2 - 0.1 * g.crimeRate + t.mod['social.cohesion'], 0, 100), 0.015);
  s.mobility = toward(s.mobility, clamp(0.45 * v.edu.index + 0.35 * (100 - s.gini) - 0.8 * l.unemploymentRate + 2.4 * v.edu.adultLearning, 0, 100), 0.03);
  s.serviceQuality = clamp(0.22 * v.health.index + 0.2 * v.edu.index + 0.18 * g.safety + 0.14 * v.energy.reliability + 0.12 * v.water.quality + 0.14 * g.adminEfficiency, 0, 100);

  const a = v.agri;
  const adequacy = clamp(safeDiv(a.foodConsumed, a.foodNeed, 0), 0, 1.05);
  const afford = safeDiv(a.foodPrice * a.needPerPerson, Math.max(1, s.incomeQ2), 1);
  a.foodSecurity = toward(a.foodSecurity, clamp(100 * Math.pow(adequacy, 2.2) - Math.max(0, 8 - a.foodCover) * 4.5 - Math.max(0, afford - 0.3) * 90 - 0.12 * s.povertyRate, 0, 100), 0.1);
  return c;
}
