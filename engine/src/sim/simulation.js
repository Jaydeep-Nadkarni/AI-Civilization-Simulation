import { rand } from '../core/rng.js';
import { clone } from '../core/util.js';
import { dateOf, MAX_DAYS } from '../core/calendar.js';
import { ledgerSum, toPaise, transfer } from '../core/ledger.js';
import { PARAM_BY_ID, setParam } from '../registry/index.js';
import { aggregateCapacity, publicRoadTiles } from '../world/buildings.js';
import { createWorld, stepWorld, applyWorld } from '../events/world.js';
import { stepHazards, stepCrises } from '../events/local.js';
import { createDiplomacy, stepDiplomacy } from '../governance/diplomacy.js';
import { provisionalDocument, sanitiseFounding, establish } from '../governance/founding.js';
import { stepProcedure, stepJustice, succession } from '../governance/procedure.js';
import { stepInstitutions, stepSafety } from '../systems/institutions.js';
import { stepPopulation } from '../systems/population.js';
import { stepLabour } from '../systems/labour.js';
import { stepEnergy, stepWater } from '../systems/utilities.js';
import { stepAgriculture } from '../systems/agriculture.js';
import { stepProductivity, stepIndustry } from '../systems/industry.js';
import { stepDebt, stepSpending, stepFees, closeBooks, setDebtCeiling } from '../systems/fiscal.js';
import { stepMarkets, stepPrices } from '../systems/households.js';
import { stepConstruction, stepPrivateInvestment } from '../systems/construction.js';
import { stepHealth, stepEducation, stepEnvironment, stepHousing, stepTransport, stepTechnology, stepInfrastructure, stepDisaster } from '../systems/services.js';
import { stepSociety } from '../systems/society.js';
import { executeDecision } from '../actions/execute.js';
import { kpiValues, score, DEFAULT_WEIGHTS } from '../analytics/kpi.js';
import { createTown, OPENING, POPULATION } from './town.js';
import { aggregate, annotateBuildings, recordTrend } from './aggregate.js';
import { collectMods } from './mods.js';
import { checkTown, checkSim } from './invariants.js';

export const TOWNS = [
  { id: 'alpha', name: 'Alpha', variant: 0 }, { id: 'beta', name: 'Beta', variant: 1 }, { id: 'gamma', name: 'Gamma', variant: 2 }, { id: 'delta', name: 'Delta', variant: 3 },
];
export const DEFAULT_CONFIG = { seed: 'four-towns', days: MAX_DAYS, eventRate: 1, diplomacy: true, weights: DEFAULT_WEIGHTS, maxActions: 12, warmup: 30 };
export class InvariantError extends Error { constructor(day, list) { super(`Invariant violated on day ${day}: ${list.join('; ')}`); this.name = 'InvariantError'; this.day = day; this.list = list; } }

const START = { age0to5: 92, age6to17: 198, age18to34: 322, age35to59: 290, age60plus: 98 };

function context(sim, t, day, warm = false) {
  return {
    sim, t, v: t.v, day, seed: sim.config.seed, world: sim.world, warm,
    u: (label, index = 0) => rand(sim.config.seed, warm ? 'warmup' : 'town', day, label, index),
    bounds: (id) => PARAM_BY_ID.get(id),
    log: (category, text, data = {}, tone = 0) => { if (!warm) t.log.push({ day, category, text, data, tone }); },
  };
}

function beginDay(sim, t, day) {
  t.log = []; t.ledger.entries = []; t.ledger.totals = {}; t.ledger.byFunction = {};
  Object.assign(t.s, { firmRevenue: 0, firmCosts: 0, openingTreasury: t.ledger.bal.treasury, homeUtilities: 0, firmUtilities: 0, utilityMargin: 0, capitalLeak: 0, importedMaterials: 0, interTown: 0 });
  t.publicRoads = publicRoadTiles(t); t.cap = aggregateCapacity(t);
  applyWorld(sim.world, t.v);
}

function runDay(sim, t, day, { warm = false, decision = null } = {}) {
  const c = context(sim, t, day, warm);
  collectMods(sim, t, day);
  let results = null;
  if (decision) { results = executeDecision(c, decision, { maxActions: sim.config.maxActions }); t.cap = aggregateCapacity(t); }
  const due = t.queue.filter((q) => q.day <= day);
  if (due.length) { t.queue = t.queue.filter((q) => q.day > day); for (const q of due) { setParam(t.v, q.param, q.value); c.log('policy', `${q.label} takes effect: ${q.value.toLocaleString('en-IN')}`, { param: q.param, value: q.value, decision: q.decision }, 0); } }
  stepDebt(c); stepSpending(c);
  transfer(t.ledger, 'treasury', 'households', t.s.lawCost, 'programme', 'laws', 'administration');
  if (!warm) stepPopulation(c); 
  stepLabour(c); stepEnergy(c); stepWater(c); stepAgriculture(c); stepProductivity(c); stepIndustry(c);
  if (!warm) stepPrivateInvestment(c);
  stepConstruction(c); stepMarkets(c); stepFees(c); stepPrices(c);
  if (!warm) { stepHazards(c); stepCrises(c); }
  stepHealth(c); stepEducation(c); stepEnvironment(c); stepHousing(c); stepTransport(c); stepTechnology(c); stepInfrastructure(c); stepDisaster(c);
  stepSafety(c); stepJustice(c); stepProcedure(c);
  if (t.s.leaderFalls) { t.s.leaderFalls = false; if (t.gov.founded) succession(c, 'crisis'); }
  stepInstitutions(c); stepSociety(c);
  return { c, results };
}

function endDay(sim, t, c) {
  closeBooks(c); aggregate(c); annotateBuildings(t);
}

/** The simulation. State is plain JSON; everything here is a function of it, the seed and decisions. */
export class Simulation {
  constructor(config = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config, weights: { ...DEFAULT_WEIGHTS, ...(config.weights ?? {}) } };
    const { seed, eventRate, days } = this.config;
    this.day = 0; this.world = createWorld(seed, { eventRate, days });
    this.towns = Object.fromEntries((this.config.towns ?? TOWNS).map((d) => [d.id, createTown(d, seed)]));
    this.diplomacy = createDiplomacy(Object.keys(this.towns), this.config.diplomacy);
    this.base = {}; this.scores = {}; this.openingSum = {};
    this.#warmUp();
  }

  /**
   * Let flows settle under a provisional administration with no events, no births or deaths and no
   * private projects, then reset every stock that the experiment fixes to its opening value.
   */
  #warmUp() {
    const { seed, warmup } = this.config; const calm = createWorld(seed, { eventRate: 0 }); const live = this.world;
    this.world = calm;
    for (const t of Object.values(this.towns)) establish(context(this, t, 0, true), provisionalDocument(t.name), { provisional: true });
    for (let i = 0; i < warmup; i++) {
      // Warm-up weather is the climate normal for early January.
      Object.assign(calm.w, { temperature: 20.5, rainfall: 0.5, sunshine: 0.82, windSpeed: 4.2 });
      for (const t of Object.values(this.towns)) { beginDay(this, t, 0); const { c } = runDay(this, t, i - warmup, { warm: true }); endDay(this, t, c); }
    }
    this.world = live;
    for (const [id, t] of Object.entries(this.towns)) {
      const { v, s } = t;
      Object.assign(v.pop, START, { total: POPULATION, households: Math.ceil(POPULATION / v.pop.householdSize) });
      Object.assign(v.health, { infected: 0, immune: 0, susceptible: POPULATION }); Object.assign(v.water, { reservoir: 46000, groundwater: 70 });
      Object.assign(v.agri, { foodStock: 30000, soilMoisture: 55, soilHealth: 70 }); v.energy.fuelStock = 130000;
      for (const b of t.buildings) { b.condition = 80; b.upkeepPaid = 0; }
      const L = t.ledger; for (const a in OPENING) L.bal[a] = toPaise(OPENING[a]); L.entries = []; L.seq = 0; L.totals = {}; L.byFunction = {};
      Object.assign(v.fin, { treasury: OPENING.treasury, householdSavings: OPENING.households, firmCash: OPENING.firms, cumRevenue: 0, cumExpenditure: 0, cumCapital: 0, cumLeakage: 0, privateDebt: 0 });
      Object.assign(v.env, { cumCarbon: 0 }); Object.assign(v.disaster, { cumDamage: 0, crises: 0, crisisDays: 0 }); Object.assign(v.tech, { patents: 0 }); v.gov.caseBacklog = 12;
      Object.assign(s, { basket0: undefined, cpi: [100], gdpYear: [], popYear: [], caseAcc: 0, doneAcc: 0, migration: [], ageing: [0, 0, 0, 0] }); v.econ.cpi = 100; v.econ.inflation = 4; v.econ.expectedInflation = 4; v.econ.inflationMomentum = 4;
      v.labour.wageIndex = 100; v.labour.realWage = 100;
      v.econ.gdpReal = v.econ.gdpNominal; v.econ.gdpBase = v.econ.gdpNominal; v.econ.gdpGrowth = 0; v.econ.gdpPerCapita = v.econ.gdpNominal / POPULATION; s.baseIncome = v.econ.householdIncome;
      t.log = []; t.spatial = []; t.queue = []; t.trend = {}; recordTrend(t);
      this.openingSum[id] = ledgerSum(L); this.base[id] = kpiValues(v); this.scores[id] = score(v, this.base[id], this.config.weights);
    }
  }

  /** Establish a government on day 0. Returns the accepted document and every change made to it. */
  found(townId, document) {
    if (this.day !== 0) throw new Error('Governments are founded on day 0');
    const t = this.towns[townId]; const r = sanitiseFounding(document, t.name);
    if (!r.ok) return r;
    const c = context(this, t, 0); establish(c, r.doc); t.name = r.doc.name || t.name;
    setDebtCeiling(t); t.queue = []; c.log('constitution', `${r.doc.name} founded: ${r.doc.government_type}`, {}, 1);
    return r;
  }

  /** Advance one day. `decisions` maps town id to a decision made after the previous day closed. */
  step(decisions = {}) {
    if (this.done) throw new Error('The simulation has finished');
    const day = this.day + 1; const seed = this.config.seed; const out = {};
    stepWorld(this.world, seed, day);
    const list = Object.values(this.towns);
    for (const t of list) beginDay(this, t, day);
    if (this.diplomacy.enabled) stepDiplomacy(this, day);
    const ctx = {};
    for (const t of list) { const r = runDay(this, t, day, { decision: decisions[t.id] ?? null }); ctx[t.id] = r.c; out[t.id] = { results: r.results }; }
    // Books close after every town has acted, because agreements can move money between towns.
    const bad = [];
    for (const t of list) { endDay(this, t, ctx[t.id]); bad.push(...checkTown(t, this.openingSum[t.id])); this.scores[t.id] = score(t.v, this.base[t.id], this.config.weights, day); recordTrend(t); }
    bad.push(...checkSim(this));
    this.day = day;
    if (bad.length) throw new InvariantError(day, bad);
    return out;
  }

  get done() { return this.day >= this.config.days; }
  get date() { return dateOf(Math.max(1, this.day)); }

  /** Full state as plain JSON. Restoring it and replaying decisions reproduces the run exactly. */
  checkpoint() {
    return clone({ config: this.config, day: this.day, world: this.world, towns: this.towns, diplomacy: this.diplomacy, base: this.base, scores: this.scores, openingSum: this.openingSum });
  }
  static restore(state) { const sim = Object.create(Simulation.prototype); Object.assign(sim, clone(state)); return sim; }
}

/** Re-run a recorded history. `skip(day, town, decision)` leaves a decision out, for counterfactuals. */
export function replay({ config, foundings, decisions, until, from = null, skip = null, onDay = null }) {
  const sim = from ? Simulation.restore(from) : new Simulation(config);
  if (!from) for (const id in foundings) if (foundings[id]) sim.found(id, foundings[id]);
  const byDay = new Map(); for (const d of decisions) { if (!byDay.has(d.day)) byDay.set(d.day, {}); byDay.get(d.day)[d.town] = d; }
  while (sim.day < Math.min(until ?? sim.config.days, sim.config.days)) {
    const set = { ...(byDay.get(sim.day + 1) ?? {}) };
    if (skip) for (const id in set) if (skip(sim.day + 1, id, set[id])) delete set[id];
    const r = sim.step(set); onDay?.(sim, r);
  }
  return sim;
}
