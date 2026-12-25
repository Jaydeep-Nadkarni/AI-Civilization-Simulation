import { yearAgo } from '../sim/aggregate.js';
import { poisson } from '../core/rng.js';
import { clamp, pushWindow, sum, toward } from '../core/util.js';

export const COHORTS = ['age0to5', 'age6to17', 'age18to34', 'age35to59', 'age60plus'];
const SPAN = { age0to5: 6, age6to17: 12, age18to34: 17, age35to59: 25 };          // years spent in each cohort
const MORTALITY = { age0to5: 5.2, age6to17: 0.6, age18to34: 1.2, age35to59: 4.5, age60plus: 45 }; // per 1000 per year
const ARRIVAL_MIX = [0.07, 0.12, 0.54, 0.23, 0.04];
const EPIDEMIC_MIX = [0.05, 0.02, 0.06, 0.2, 0.67];

const total = (p) => p.age0to5 + p.age6to17 + p.age18to34 + p.age35to59 + p.age60plus;

/** Remove `n` people from cohorts by weight, never below zero. Returns how many actually left. */
export function removePeople(p, n, weights, u) {
  let done = 0;
  for (let i = 0; i < n; i++) {
    const w = COHORTS.map((c, j) => (p[c] > 0 ? weights[j] : 0));
    const s = sum(w);
    if (s <= 0) break;
    let r = u(i) * s;
    for (let j = 0; j < COHORTS.length; j++) { r -= w[j]; if (r < 0) { p[COHORTS[j]] -= 1; done += 1; break; } }
  }
  p.total = total(p);
  return done;
}

export function stepPopulation(c) {
  const { t, v, u } = c;
  const p = v.pop;

  p.birthRate = p.baseFertility * (0.75 + v.health.index / 220) * (1 - 0.3 * (v.housing.crowding / 100)) * (0.9 + v.social.happiness / 580);
  p.birthsToday = poisson((p.birthRate / 1000) * (p.total / 365), u('births'));

  // Expected deaths combine age, care, hunger and the epidemic.
  const care = Math.exp((55 - v.health.index) / 90) * p.baseMortality * (1 + Math.max(0, v.env.pollution - 25) / 200);
  const hunger = v.agri.foodSecurity < 35 ? 1 + ((35 - v.agri.foodSecurity) / 35) * 4 : 1;
  const treated = v.health.access / 100;
  const epidemic = (v.health.infected / v.health.recoveryDays) * v.health.caseFatality * (1 - 0.8 * treated) * Math.max(0.2, 1 - t.mod['health.treatment']);
  let deaths = 0; let expected = epidemic * 365;
  for (const k of COHORTS) {
    const m = (MORTALITY[k] / 1000) * care * hunger;
    expected += p[k] * m;
    const n = Math.min(p[k], poisson((p[k] * m) / 365, u(`death-${k}`)));
    p[k] -= n; deaths += n;
  }
  p.total = total(p);
  const crisis = removePeople(p, poisson(epidemic, u('death-epidemic')), EPIDEMIC_MIX, (i) => u('death-epidemic-who', i));
  deaths += crisis;
  p.excessDeaths += crisis + (hunger > 1.5 ? Math.round(deaths * (1 - 1 / hunger)) : 0);
  p.deathRate = p.total > 0 ? (expected / p.total) * 1000 : 0;
  p.deathsToday = deaths + (t.s.disasterDeaths ?? 0);
  t.s.disasterDeaths = 0;

  // Ageing moves whole people; fractions wait in a carry so no one is lost.
  for (let i = 0; i < 4; i++) {
    const k = COHORTS[i];
    t.s.ageing[i] += p[k] / SPAN[k] / 365;
    const n = Math.min(Math.floor(t.s.ageing[i]), p[k]);
    t.s.ageing[i] -= n;
    p[k] -= n; p[COHORTS[i + 1]] += n;
  }
  p.age0to5 += p.birthsToday;

  // Migration responds to jobs, income, quality of life, homes and safety.
  const incomePull = clamp(50 + 110 * (v.econ.householdIncome / Math.max(1, t.s.baseIncome || v.econ.householdIncome) - 1), 0, 100);
  const target = 0.3 * clamp(100 - v.labour.unemploymentRate * 5.5, 0, 100) + 0.25 * incomePull + 0.25 * v.social.happiness + 0.1 * clamp(v.housing.vacancyRate * 8, 0, 100) + 0.1 * v.gov.safety + t.mod['migration.attraction'];
  p.attraction = toward(p.attraction, clamp(target, 0, 100), 0.06);
  const pull = Math.exp(((p.attraction - 50) / 100) * p.migrationSensitivity);
  const base = (p.total * p.migrationBase) / 365;
  const wanted = base * pull * (0.2 + 1.6 * (p.immigrationOpenness / 100)) * (v.intl.migrationPressure / 100);
  const room = Math.max(0, v.housing.vacant * p.householdSize);
  p.immigrants = Math.min(poisson(wanted, u('arrivals')), Math.floor(room));
  for (let i = 0; i < p.immigrants; i++) {
    let r = u('arrival-age', i);
    let j = 0;
    while (j < 4 && r >= ARRIVAL_MIX[j]) { r -= ARRIVAL_MIX[j]; j += 1; }
    p[COHORTS[j]] += 1;
  }
  p.total = total(p);
  const leaving = poisson((base / pull) * (1 + v.gov.unrest / 200) * (t.s.outsideBoom ? 1 + t.s.outsideBoom : 1), u('departures'));
  p.emigrants = removePeople(p, leaving, ARRIVAL_MIX, (i) => u('departure-age', i));
  p.total = total(p);

  p.cumBirths += p.birthsToday; p.cumDeaths += p.deathsToday; p.cumImmigrants += p.immigrants; p.cumEmigrants += p.emigrants;
  pushWindow(t.s.migration, p.immigrants - p.emigrants, 30);
  p.netMigration30 = sum(t.s.migration);
  if (!c.warm) p.growth = (p.total / yearAgo((t.s.popYear ??= []), p.total, t.s.basePopulation) - 1) * 100;
  p.households = Math.ceil(p.total / p.householdSize);
  const working = p.age18to34 + p.age35to59;
  p.dependency = working > 0 ? ((p.total - working) / working) * 100 : 0;
  p.medianAge = medianAge(p);
  p.lifeExpectancy = clamp(58 + 0.24 * v.health.index - 0.05 * v.env.pollution, 20, 95);
  p.infantMortality = 27 * Math.exp((55 - v.health.index) / 45) * Math.exp((66 - v.water.quality) / 160);
  p.density = p.total / Math.max(1, v.infra.landDeveloped * 0.04);
  return c;
}

function medianAge(p) {
  const bounds = [0, 6, 18, 35, 60, 85];
  let need = p.total / 2;
  for (let i = 0; i < 5; i++) {
    const n = p[COHORTS[i]];
    if (need <= n && n > 0) return bounds[i] + (need / n) * (bounds[i + 1] - bounds[i]);
    need -= n;
  }
  return 0;
}
