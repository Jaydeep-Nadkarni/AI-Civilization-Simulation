import { clamp, toward, sum, round } from '../core/util.js';
import { poisson } from '../core/rng.js';
import { transfer } from '../core/ledger.js';
import { CATALOGUE, STATUS } from '../world/catalogue.js';
import { setStatus } from '../world/buildings.js';
import { removePeople } from '../systems/population.js';
import { EVENTS } from './catalogue.js';

const EVERYONE = [0.1, 0.1, 0.25, 0.25, 0.3];

/** Damage one building. Returns the value lost. */
export function damageBuilding(c, b, share, cause) {
  const { t, v, day, log } = c;
  const def = CATALOGUE[b.type];
  const s = clamp(share, 0.02, 0.95); const value = def.cost * s;
  b.condition = Math.max(5, b.condition - s * 100);
  b.repairDue = round((b.repairDue ?? 0) + value * v.disaster.repairPremium);
  b.damageCause = cause; b.damagedDay = day;
  if (s > 0.12 || b.condition < 45) setStatus(t, b, STATUS.DAMAGED, day, cause);
  // Owners of private buildings order their own repairs; public ones wait for a decision.
  if (b.owner === 'private') b.repairOrdered = 'private';
  v.disaster.damageToday += value; v.disaster.cumDamage += value; v.disaster.unrepaired += value * v.disaster.repairPremium;
  log('disaster', `${def.name} damaged (${Math.round(s * 100)}%)`, { building: b.id, cause, value: Math.round(value) }, -1);
  return value;
}

/** Physical side of shared events. Same hazard for all towns; harm depends on exposure and protection. */
export function stepHazards(c) {
  const { t, v, u, day, world, log } = c;
  const d = v.disaster; d.damageToday = 0;
  t.s.cyberHit = toward(t.s.cyberHit ?? 0, 0, 0.35); t.s.outsideBoom = world.shocks.outsideBoom ?? 0;
  for (const e of world.active) {
    const def = EVENTS[e.type];
    if (e.start === day) {
      if (def.polarity === 'negative') d.crises += 1;
      log('world', `${e.name} begins`, { event: e.id, severity: e.severity, until: e.end, cause: e.cause }, def.polarity === 'negative' ? -1 : def.polarity === 'positive' ? 1 : 0);
    }
    const h = def.hazard;
    if (!h) continue;
    const force = e.severity * e.strength;
    const guard = { flood: 0.5 * d.floodDefence + 0.3 * d.buildingResilience + 0.2 * d.responseCapacity, storm: 0.65 * d.buildingResilience + 0.35 * d.responseCapacity, heat: 0.4 * v.health.index + 0.6 * d.preparedness, raid: 0.8 * v.gov.security + 0.2 * d.responseCapacity, cyber: v.tech.cyberSecurity }[h.kind] / 100;
    if (h.kind === 'cyber') { t.s.cyberHit = Math.max(t.s.cyberHit, force * 0.5 * (1 - guard)); continue; }
    if (h.damage > 0) {
      const exposed = t.buildings.filter((b) => b.status === STATUS.OPERATIONAL && h.targets.includes(CATALOGUE[b.type].category));
      const raw = h.damage * d.damageScale * force;
      const hits = Math.min(6, poisson(exposed.length * raw * (d.exposure / 45) * (1 - 0.82 * guard), u(`hits-${e.type}`)));
      d.mitigated += sum(exposed.map((b) => CATALOGUE[b.type].cost)) * raw * (d.exposure / 45) * 0.82 * guard * 0.16;
      const order = exposed.map((b) => [u(`target-${e.type}`, b.id) + b.condition / 260, b]).sort((a, b) => a[0] - b[0] || a[1].id - b[1].id);
      for (let i = 0; i < hits; i++) damageBuilding(c, order[i][1], force * (0.12 + 0.4 * u(`harm-${e.type}`, i)) * (1.15 - 0.6 * guard), e.name);
      if (h.kind === 'storm' || h.kind === 'flood') { v.energy.gridCondition = Math.max(5, v.energy.gridCondition - 3.4 * force * (1 - guard)); v.transport.roadCondition = Math.max(5, v.transport.roadCondition - 1.8 * force * (1 - guard)); }
    }
    const hurt = poisson(h.injuries * force * (1 - 0.7 * guard) * (v.pop.total / 1000), u(`hurt-${e.type}`));
    t.s.disasterInjuries += hurt;
    const lost = poisson(h.deaths * force * (1 - 0.8 * guard) * (v.pop.total / 1000), u(`lost-${e.type}`));
    if (lost) { const n = removePeople(v.pop, lost, EVERYONE, (i) => u(`who-${e.type}`, i)); t.s.disasterDeaths += n; v.pop.excessDeaths += n; log('disaster', `${n} ${n === 1 ? 'death' : 'deaths'} in the ${e.name.toLowerCase()}`, { event: e.id }, -1); }
  }
  d.activeEvents = world.active.length + t.crises.length;
  const harmful = world.active.filter((e) => EVENTS[e.type].polarity === 'negative').map((e) => e.severity * e.strength * 62);
  const local = t.crises.map((x) => x.severity * 48);
  const all = [...harmful, ...local].sort((a, b) => b - a);
  d.threat = toward(d.threat, clamp((all[0] ?? 0) + 0.35 * sum(all.slice(1)), 0, 100) * (1.12 - 0.0045 * d.preparedness), 0.3);
  return c;
}

const K = (kind, name, domains, o) => ({ kind, name, domains, min: 8, cooldown: 40, effects: () => ({}), ...o });
/**
 * Local crises arise from a town's own condition. `risk` is a daily probability, `why` states the
 * conditions that produced it, `over` decides when it has passed.
 */
export const CRISES = [
  K('crop_failure', 'Crop failure', ['agriculture'], { risk: (v, t) => (v.agri.yieldFactor < 0.42 ? 0.1 : 0), over: (v) => v.agri.yieldFactor > 0.6, severity: (v) => 1 - v.agri.yieldFactor, why: (v) => [`Crops growing at ${(v.agri.yieldFactor * 100).toFixed(0)}% of potential`, v.agri.soilMoisture < 35 ? `Soil moisture at ${v.agri.soilMoisture.toFixed(0)}` : `Pest pressure at ${v.agri.pestPressure.toFixed(0)}`], effects: (s) => ({ 'confidence.business': -5 * s }) }),
  K('food_shortage', 'Food shortage', ['agriculture', 'health'], { risk: (v) => (v.agri.foodCover < 3.5 || v.agri.foodSecurity < 32 ? 0.35 : 0), over: (v) => v.agri.foodCover > 6 && v.agri.foodSecurity > 42, severity: (v) => clamp(1 - v.agri.foodSecurity / 60, 0.3, 1), why: (v) => [`${v.agri.foodCover.toFixed(1)} days of food left`, `Food at INR ${v.agri.foodPrice.toFixed(0)}/kg`], effects: (s) => ({ 'gov.unrest': 14 * s, 'gov.approval': -9 * s, 'labour.participation': -3 * s }) }),
  K('epidemic', 'Epidemic', ['health', 'labour'], { risk: (v) => (v.health.infected / v.pop.total > 0.045 ? 0.5 : 0), over: (v) => v.health.infected / v.pop.total < 0.015, severity: (v) => clamp((v.health.infected / v.pop.total) * 5, 0.25, 1), why: (v) => [`${v.health.infected} people infected`, `Sanitation index ${v.water.sanitation.toFixed(0)}, prevention ${v.health.prevention.toFixed(0)}`], effects: (s) => ({ 'confidence.consumer': -10 * s, 'commerce.productivity': -0.08 * s, 'migration.attraction': -8 * s }) }),
  K('water_crisis', 'Water crisis', ['water', 'health'], { risk: (v) => (v.water.supplyRatio < 0.86 || v.water.reservoirLevel < 9 ? 0.3 : 0), over: (v) => v.water.supplyRatio > 0.95 && v.water.reservoirLevel > 16, severity: (v) => clamp(1.3 - v.water.supplyRatio, 0.3, 1), why: (v) => [`Reservoir at ${v.water.reservoirLevel.toFixed(0)}%`, `${(v.water.supplyRatio * 100).toFixed(0)}% of demand met`], effects: (s) => ({ 'gov.unrest': 9 * s, 'migration.attraction': -9 * s }) }),
  K('blackouts', 'Rolling blackouts', ['energy', 'industry'], { min: 5, risk: (v) => (v.energy.reliability < 88 ? 0.3 : 0), over: (v) => v.energy.reliability > 95, severity: (v) => clamp((100 - v.energy.reliability) / 40, 0.2, 1), why: (v) => [`${v.energy.reliability.toFixed(0)}% of power demand met`, `Reserve margin ${v.energy.reserveMargin.toFixed(0)}%`], effects: (s) => ({ 'confidence.business': -9 * s, 'gov.approval': -4 * s }) }),
  K('industrial_accident', 'Industrial accident', ['industry', 'health'], { min: 6, cooldown: 60, risk: (v) => (v.ind.accidentRisk / 100) * 0.055, over: () => true, severity: () => 0.5, why: (v) => [`Accident risk index ${v.ind.accidentRisk.toFixed(0)}`, `Workplace safety ${v.labour.safety.toFixed(0)}`], effects: (s) => ({ 'confidence.business': -3 * s }), start: (c) => { strike(c, (b) => CATALOGUE[b.type].category === 'industrial', 'Industrial accident', 0.12, 0.42); c.t.s.disasterInjuries += 3 + Math.floor(c.u('accident-hurt') * 7); } }),
  K('infrastructure_failure', 'Infrastructure failure', ['infrastructure'], { min: 5, cooldown: 25, risk: (v, t) => { const w = weakest(t); return w && w.condition < 52 ? (52 - w.condition) * 0.0016 : 0; }, over: () => true, severity: () => 0.45, why: (v, t) => { const w = weakest(t); return [w ? `${CATALOGUE[w.type].name} at ${w.condition.toFixed(0)}% condition` : 'Worn facilities', `Maintenance backlog INR ${Math.round(v.infra.backlog).toLocaleString('en-IN')}`]; }, effects: () => ({}), start: (c) => { const w = weakest(c.t); if (w) damageBuilding(c, w, 0.2 + 0.25 * c.u('failure'), 'Failed through lack of maintenance'); } }),
  K('building_fire', 'Building fire', ['infrastructure', 'safety'], { min: 3, cooldown: 30, risk: (v) => 0.0042 * (1 + Math.max(0, v.env.temperature - 28) * 0.09) * (v.gov.emergencyResponse / 14), over: () => true, severity: () => 0.35, why: (v) => [`Emergency crews take ${v.gov.emergencyResponse.toFixed(0)} minutes`, `Temperature ${v.env.temperature.toFixed(0)} C`], effects: () => ({}), start: (c) => strike(c, (b) => ['residential', 'commercial', 'industrial'].includes(CATALOGUE[b.type].category), 'Fire', 0.08, clamp(0.16 + c.v.gov.emergencyResponse / 60, 0.1, 0.8)) }),
  K('strike', 'Strike', ['labour', 'industry'], { min: 5, cooldown: 55, risk: (v) => (v.labour.unrest > 42 ? (v.labour.unrest - 42) * 0.0016 : 0), over: (v) => v.labour.unrest < 40, max: 14, severity: (v) => clamp(v.labour.unrest / 90, 0.3, 1), why: (v) => [`Labour unrest ${v.labour.unrest.toFixed(0)}`, `Real wage index ${v.labour.realWage.toFixed(0)}`], effects: (s) => ({ 'ind.productivity': -0.3 * s, 'commerce.productivity': -0.1 * s, 'confidence.business': -7 * s }) }),
  K('crime_wave', 'Crime wave', ['safety'], { min: 12, risk: (v) => (v.gov.crimeRate > 62 ? 0.06 : 0), over: (v) => v.gov.crimeRate < 48, severity: (v) => clamp(v.gov.crimeRate / 140, 0.3, 1), why: (v) => [`${v.gov.crimeRate.toFixed(0)} crimes per 1,000 a year`, `Police coverage ${v.gov.policeCoverage.toFixed(0)}%`], effects: (s) => ({ 'confidence.business': -6 * s, 'migration.attraction': -7 * s, 'gov.approval': -4 * s }) }),
  K('housing_crisis', 'Housing shortage', ['housing'], { min: 15, risk: (v) => (v.housing.homeless / Math.max(1, v.pop.households) > 0.02 ? 0.12 : 0), over: (v) => v.housing.homeless === 0, severity: (v) => clamp((v.housing.homeless / v.pop.households) * 8, 0.25, 1), why: (v) => [`${v.housing.homeless} households without a home`, `Rent index ${v.housing.priceIndex.toFixed(0)}`], effects: (s) => ({ 'gov.approval': -6 * s, 'social.cohesion': -5 * s }) }),
  K('fiscal_crisis', 'Fiscal crisis', ['finance', 'governance'], { min: 15, risk: (v) => (v.fin.fiscalStress > 45 ? 0.2 : 0), over: (v) => v.fin.fiscalStress < 20, severity: (v) => clamp(v.fin.fiscalStress / 80, 0.4, 1), why: (v) => [`${v.fin.runwayDays.toFixed(0)} days of spending in the treasury`, `Running balance INR ${Math.round(v.fin.structuralBalance).toLocaleString('en-IN')} a day`], effects: (s) => ({ 'confidence.business': -14 * s, 'gov.approval': -10 * s, 'gov.trust': -8 * s }) }),
  K('corruption_scandal', 'Corruption scandal', ['governance'], { min: 12, cooldown: 80, risk: (v) => (v.gov.corruption > 30 ? (v.gov.corruption - 30) * 0.00055 * (0.5 + v.gov.transparency / 80) : 0), over: () => true, severity: (v) => clamp(v.gov.corruption / 70, 0.3, 1), why: (v) => [`Corruption index ${v.gov.corruption.toFixed(0)}`, `Audit intensity ${v.gov.auditIntensity.toFixed(0)}`], effects: (s) => ({ 'gov.trust': -10 * s, 'gov.approval': -8 * s }) }),
  K('political_crisis', 'Political crisis', ['governance'], { min: 10, cooldown: 90, risk: (v) => (v.gov.stability < 36 ? (36 - v.gov.stability) * 0.004 : 0), over: (v) => v.gov.stability > 42, max: 45, severity: (v) => clamp(1 - v.gov.stability / 60, 0.4, 1), why: (v) => [`Stability ${v.gov.stability.toFixed(0)}`, `Approval ${v.gov.approval.toFixed(0)}, unrest ${v.gov.unrest.toFixed(0)}`], effects: (s) => ({ 'confidence.business': -9 * s, 'gov.efficiency': -8 * s }), start: (c) => { c.t.s.leaderFalls = true; } }),
];
const BY_KIND = Object.fromEntries(CRISES.map((x) => [x.kind, x]));
export const CRISIS_INFO = Object.fromEntries(CRISES.map((x) => [x.kind, { name: x.name, domains: x.domains }]));

function weakest(t) {
  let w = null;
  for (const b of t.buildings) if (b.owner === 'public' && b.status === STATUS.OPERATIONAL && !CATALOGUE[b.type].linear && (!w || b.condition < w.condition)) w = b;
  return w;
}
function strike(c, filter, cause, lo, hi) {
  const pool = c.t.buildings.filter((b) => b.status === STATUS.OPERATIONAL && filter(b));
  if (pool.length) damageBuilding(c, pool[Math.floor(c.u(`pick-${cause}`) * pool.length)], lo + (hi - lo) * c.u(`size-${cause}`), cause);
}

export function stepCrises(c) {
  const { t, v, u, day, log } = c;
  for (const x of t.crises) {
    const def = BY_KIND[x.kind];
    // Relief shortens a crisis by lowering its severity; otherwise it follows conditions.
    x.severity = clamp(toward(x.severity, def.severity(v, t) * (1 - x.relief), 0.2), 0.05, 1);
    const age = day - x.since;
    if ((age >= def.min * (1 - 0.6 * x.relief) && def.over(v, t)) || (def.max && age > def.max)) {
      x.ended = day; log('crisis', `${x.name} ends after ${age} days`, { crisis: x.id }, 1); t.crisisLog.find((y) => y.id === x.id).ended = day;
    }
  }
  t.crises = t.crises.filter((x) => !x.ended);
  for (const def of CRISES) {
    if (t.crises.some((x) => x.kind === def.kind) || day < (t.s.cool[def.kind] ?? 0)) continue;
    if (day < 6 || u(`crisis-${def.kind}`) >= def.risk(v, t)) continue;
    const x = { id: `X${t.s.crisisSeq++}`, kind: def.kind, name: def.name, since: day, severity: round(clamp(def.severity(v, t), 0.1, 1), 2), relief: 0, spent: 0, causes: def.why(v, t), ended: null };
    t.crises.push(x); t.crisisLog.push({ ...x }); t.s.cool[def.kind] = day + def.cooldown; v.disaster.crises += 1;
    log('crisis', `${def.name}`, { crisis: x.id, causes: x.causes }, -1);
    def.start?.(c);
  }
  return c;
}

/** Emergency relief: money buys down severity, with diminishing returns set by response capacity. */
export function giveRelief(c, crisis, amount, decision) {
  const { t, v } = c;
  const home = transfer(t.ledger, 'treasury', 'households', amount * 0.55, 'relief', crisis.id, 'disaster');
  const firm = transfer(t.ledger, 'treasury', 'firms', amount * 0.45, 'relief', crisis.id, 'disaster');
  const paid = home + firm; t.s.firmRevenue += firm;
  crisis.spent += paid; crisis.decision = decision;
  crisis.relief = clamp(1 - Math.exp(-(crisis.spent / (900 * v.pop.total)) * (0.5 + v.disaster.responseCapacity / 80)), 0, 0.85);
  v.disaster.reliefFund += paid;
  return paid;
}

/** Modifier effects of the crises in progress. */
export function crisisMods(t, add) { for (const x of t.crises) { const fx = BY_KIND[x.kind].effects(x.severity); for (const k in fx) add(k, fx[k]); } }
