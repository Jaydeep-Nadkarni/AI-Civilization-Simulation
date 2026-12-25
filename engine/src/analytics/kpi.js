import { clamp } from '../core/util.js';
import { YEAR_DAYS } from '../core/calendar.js';
import { getParam } from '../registry/index.js';

// Fifteen headline indicators. `range` maps a value to 0-100 with fixed end points, so a score never
// depends on how the other towns did. `per: 'base'` means relative to the day-0 value. A long run needs
// a moving yardstick: after the first year the base rises by `rise` a year, and `later` replaces the
// range over the second year, because a mature town cannot repeat the growth of its founding year.
const K = (id, name, param, unit, better, range, o = {}) => ({ id, name, param, unit, better, range, ...o });
export const KPIS = [
  K('gdp', 'GDP', 'econ.gdpReal', 'INR/yr', 'high', [0.6, 1.9], { per: 'base', rise: 0.07, money: true }),
  K('gdp_growth', 'GDP growth', 'econ.gdpGrowth', '%', 'high', [-30, 90], { later: [-12, 15] }),
  K('gdp_per_capita', 'GDP per person', 'econ.gdpPerCapita', 'INR/yr', 'high', [0.6, 1.8], { per: 'base', rise: 0.02, money: true }),
  K('treasury', 'Treasury', 'fin.treasury', 'INR', 'high', [0, 150000000], { money: true }),
  K('employment', 'Employment', 'labour.employmentRate', '%', 'high', [70, 98]),
  K('household_income', 'Household income', 'econ.householdIncome', 'INR/yr', 'high', [0.6, 1.8], { per: 'base', rise: 0.02, money: true }),
  K('poverty', 'Poverty', 'social.povertyRate', '%', 'low', [45, 2]),
  K('inflation', 'Inflation', 'econ.inflation', '%', 'target', [4, 14]),
  K('population_growth', 'Population growth', 'pop.growth', '%', 'high', [-10, 20], { later: [-8, 10] }),
  K('health', 'Health', 'health.index', 'index', 'high', [20, 90]),
  K('education', 'Education', 'edu.index', 'index', 'high', [20, 90]),
  K('infrastructure', 'Infrastructure', 'infra.index', 'index', 'high', [20, 90]),
  K('happiness', 'Happiness', 'social.happiness', 'index', 'high', [20, 85]),
  K('environment', 'Environment', 'env.index', 'index', 'high', [20, 85]),
  K('resilience', 'Resilience', 'econ.resilience', 'index', 'high', [15, 85]),
];
export const KPI_BY_ID = Object.fromEntries(KPIS.map((k) => [k.id, k]));
export const DEFAULT_WEIGHTS = { gdp: 3, gdp_growth: 10, gdp_per_capita: 8, treasury: 7, employment: 8, household_income: 8, poverty: 8, inflation: 5, population_growth: 3, health: 8, education: 7, infrastructure: 7, happiness: 8, environment: 6, resilience: 4 };

export const PENALTIES = [
  { id: 'debt', name: 'Excessive debt', param: 'fin.debtToGdp', from: 30, per: 0.25, max: 10, dir: 1, text: 'Debt above 30% of GDP' },
  { id: 'inflation', name: 'High inflation', param: 'econ.inflation', from: 8, per: 0.7, max: 8, dir: 1, text: 'Inflation above 8%' },
  { id: 'poverty', name: 'Mass poverty', param: 'social.povertyRate', from: 25, per: 0.4, max: 8, dir: 1, text: 'Poverty above 25%' },
  { id: 'environment', name: 'Environmental collapse', param: 'env.index', from: 35, per: 0.4, max: 8, dir: -1, text: 'Environment index below 35' },
  { id: 'food', name: 'Food insecurity', param: 'agri.foodSecurity', from: 45, per: 0.2, max: 8, dir: -1, text: 'Food security below 45' },
  { id: 'unemployment', name: 'High unemployment', param: 'labour.unemploymentRate', from: 14, per: 0.5, max: 8, dir: 1, text: 'Unemployment above 14%' },
  { id: 'health', name: 'Health crisis', param: 'health.index', from: 35, per: 0.4, max: 8, dir: -1, text: 'Health index below 35' },
];

export function normalise(kpi, x, base, day = 0) {
  const later = Math.max(0, day / YEAR_DAYS - 1); const shift = kpi.later ? Math.min(1, later) : 0;
  const [lo, hi] = shift ? kpi.range.map((r, i) => r + (kpi.later[i] - r) * shift) : kpi.range;
  if (kpi.better === 'target') return clamp(100 * (1 - Math.max(0, Math.abs(x - kpi.range[0]) - 1) / kpi.range[1]), 0, 100);
  const y = kpi.per === 'base' ? x / Math.max(1e-9, base * (1 + (kpi.rise ?? 0)) ** later) : x;
  return clamp(((y - lo) / (hi - lo)) * 100, 0, 100);
}

export const kpiValues = (v) => Object.fromEntries(KPIS.map((k) => [k.id, getParam(v, k.param)]));

/** Transparent composite: weighted mean of normalised indicators less capped penalties. */
export function score(v, base, weights = DEFAULT_WEIGHTS, day = 0) {
  const parts = {}; let sum = 0; let total = 0;
  for (const k of KPIS) { const w = weights[k.id] ?? 0; const n = normalise(k, getParam(v, k.param), base[k.id], day); parts[k.id] = n; sum += n * w; total += w; }
  const penalties = {}; let off = 0;
  for (const p of PENALTIES) { const over = Math.max(0, (getParam(v, p.param) - p.from) * p.dir); const x = Math.min(p.max, over * p.per); if (x > 0) { penalties[p.id] = x; off += x; } }
  const raw = total > 0 ? sum / total : 0;
  return { total: clamp(raw - off, 0, 100), raw, parts, penalties };
}

/** Days in the closing stretch: a month, or a twelfth of a longer run. */
export const closingDays = (days) => Math.max(30, Math.round(days / 12));
/** Final score: the closing stretch counts 70%, the whole run 30%, so neither a last-day sprint nor a good start decides it. */
export function finalScore(series) {
  const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
  return 0.7 * mean(series.slice(-closingDays(series.length))) + 0.3 * mean(series);
}
