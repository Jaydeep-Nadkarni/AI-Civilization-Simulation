import { rand, randNormal } from '../core/rng.js';
import { clamp, lerp, toward, pushWindow, sum } from '../core/util.js';
import { dateOf, YEAR_DAYS } from '../core/calendar.js';
import { EVENTS, EVENT_TYPES } from './catalogue.js';

// Monthly climate normals for a monsoon town: mean temperature (C), mean rain (mm/day), chance of rain.
const TEMP = [20, 23, 28, 32, 34, 31, 28.5, 28, 28, 27, 24, 21];
const RAIN = [0.5, 0.6, 0.9, 1.2, 2.4, 6.6, 10.5, 9.6, 6.8, 3.0, 1.0, 0.5];
const WET = [0.06, 0.07, 0.09, 0.11, 0.18, 0.42, 0.62, 0.6, 0.45, 0.22, 0.09, 0.06];
const seasonal = (table, day) => { const { month, dayOfMonth } = dateOf(day); const f = (dayOfMonth - 15) / 30; const m = month - 1; const o = (m + (f < 0 ? 11 : 1)) % 12; return lerp(table[m], table[o], Math.abs(f)); };
export const normalRain = (day) => seasonal(RAIN, day);

const MARKETS = ['food', 'fuel', 'materials', 'goods', 'demand', 'investor'];
const VOL = { food: 0.55, fuel: 0.85, materials: 0.55, goods: 0.25, demand: 0.45, investor: 0.9 };

/** Draw the events of every year up front from the seed. Decisions cannot influence them. */
export function buildSchedule(seed, eventRate = 1, days = YEAR_DAYS) {
  const out = []; let id = 1;
  const r = (label, i = 0) => rand(seed, 'schedule', 0, label, i);
  const place = (type, start, severity, cause) => {
    const def = EVENTS[type]; const k = id++;
    const length = Math.round(lerp(def.duration[0], def.duration[1], r('length', k)));
    const e = { id: `E${k}`, type, name: def.name, polarity: def.polarity, start, end: start + length, severity: Math.round(severity * 100) / 100, cause, announced: false };
    out.push(e);
    def.follows.forEach(([next, p, lo, hi, share], i) => {
      if (r('follow', k * 10 + i) > p * (0.55 + 0.6 * severity)) return;
      const at = start + Math.round(lerp(lo, hi, r('follow-lag', k * 10 + i)));
      if (at < days - 5 && out.length < 60 * Math.ceil(days / YEAR_DAYS)) place(next, at, clamp(severity * share * (0.85 + 0.35 * r('follow-sev', k * 10 + i)), 0.25, 1), e.id);
    });
    return e;
  };
  for (let from = 0, y = 0; from < days; from += YEAR_DAYS, y += 1) EVENT_TYPES.forEach((type) => {
    const left = Math.min(YEAR_DAYS, days - from); if (y && left < 30) return; const key = (label) => (y ? `${label}-y${y + 1}` : label);
    const def = EVENTS[type]; const rate = def.rate * eventRate;
    // At most two of a kind per year; the first 12 days of a run stay quiet so every government can form.
    const count = (r(key(`count-${type}`)) < 1 - Math.exp(-rate) ? 1 : 0) + (r(key(`second-${type}`)) < (1 - Math.exp(-rate)) * 0.25 ? 1 : 0);
    for (let i = 0; i < count; i++) {
      const [lo, hi] = def.season ?? [y ? 1 : 13, left - 20];
      const start = from + Math.round(lerp(Math.max(y ? 1 : 13, lo), Math.min(left - 8, hi), r(key(`day-${type}`), i)));
      const severity = lerp(def.severity[0], def.severity[1], r(key(`severity-${type}`), i) ** 1.15);
      if (out.some((e) => e.type === type && Math.abs(e.start - start) < 45)) continue;
      place(type, start, severity, null);
    }
  });
  return out.sort((a, b) => a.start - b.start || a.id.localeCompare(b.id));
}

export function createWorld(seed, { eventRate = 1, days = YEAR_DAYS } = {}) {
  return {
    day: 0, schedule: buildSchedule(seed, eventRate, days), active: [],
    m: { food: 100, fuel: 100, materials: 100, goods: 100, demand: 100, investor: 100, interest: 7, disruption: 0, disease: 5, migration: 100, tech: 0, threat: 5 },
    w: { temperature: 20, rainfall: 0, sunshine: 0.8, windSpeed: 4, wet: false, tempNoise: 0 }, rain45: [], droughtIndex: 10, shocks: {},
  };
}

/** Share of full strength: events ramp in over a few days and fade out at the end. */
const strength = (e, day) => { const len = e.end - e.start; const ramp = Math.min(6, len / 3); return clamp(Math.min((day - e.start + 1) / ramp, (e.end - day + 1) / ramp), 0, 1); };

export function stepWorld(world, seed, day) {
  world.day = day;
  const n = (label) => randNormal(seed, 'world', day, label); const u = (label) => rand(seed, 'world', day, label);
  world.active = world.schedule.filter((e) => day >= e.start && day <= e.end).map((e) => ({ ...e, strength: strength(e, day) }));
  const shocks = {}; const push = {};
  for (const e of world.active) {
    const def = EVENTS[e.type]; const k = e.severity * e.strength;
    for (const key in def.shock) shocks[key] = Math.max(shocks[key] ?? 0, def.shock[key] * k);
    for (const key in def.market) push[key] = (push[key] ?? 0) + def.market[key] * k;
  }
  if (shocks.gridOutage) shocks.gridOutage = clamp(shocks.gridOutage, 0, 0.95);
  world.shocks = shocks;

  // Weather
  const w = world.w;
  w.tempNoise = 0.72 * w.tempNoise + 1.35 * n('temp');
  const p = clamp(seasonal(WET, day) * (w.wet ? 1.35 : 0.82) * (1 - 0.85 * (shocks.dry ?? 0)) * (1 + 0.5 * (shocks.wet ?? 0)) + 0.9 * (shocks.deluge ?? 0) + 0.7 * (shocks.wind ?? 0), 0, 0.98);
  w.wet = u('wet') < p;
  const usual = seasonal(RAIN, day) / Math.max(0.03, seasonal(WET, day));
  let rain = w.wet ? -Math.log(1 - Math.min(0.995, u('rain'))) * usual * (1 - 0.6 * (shocks.dry ?? 0)) * (1 + 0.25 * (shocks.wet ?? 0)) : 0;
  rain = Math.min(95, rain) + (shocks.deluge ?? 0) * 58 * (0.6 + 0.6 * u('deluge')) + (shocks.wind ?? 0) * 16;
  w.rainfall = Math.round(rain * 10) / 10;
  w.temperature = Math.round((seasonal(TEMP, day) + w.tempNoise + 6.5 * (shocks.heat ?? 0) + 2 * (shocks.dry ?? 0) - (w.wet ? 1.8 : 0)) * 10) / 10;
  w.sunshine = Math.round(clamp((w.wet ? 0.36 : 0.86) - Math.min(0.25, rain / 120) + 0.06 * n('sun'), 0.04, 1) * 100) / 100;
  w.windSpeed = Math.round(clamp(4.2 + 1.5 * n('wind') + (w.wet ? 1.2 : 0) + 17 * (shocks.wind ?? 0), 0.2, 45) * 10) / 10;
  pushWindow(world.rain45, w.rainfall, 45);
  let expected = 0; for (let i = 0; i < world.rain45.length; i++) expected += seasonal(RAIN, Math.max(1, day - i));
  const shortfall = 1 - (sum(world.rain45) + 14) / (expected + 14);
  world.droughtIndex = toward(world.droughtIndex, clamp(12 + 105 * shortfall, 0, 100), 0.08);

  // Outside markets: mean-reverting, pushed by events
  const m = world.m;
  for (const k of MARKETS) m[k] = clamp(toward(m[k], 100 + (push[k] ?? 0), k === 'food' || k === 'fuel' ? 0.07 : 0.05) + VOL[k] * n(k), 25, 400);
  m.interest = clamp(toward(m.interest, 7 + (push.interest ?? 0), 0.03) + 0.015 * n('interest'), 2, 20);
  m.disruption = toward(m.disruption, clamp(push.disruption ?? 0, 0, 100), 0.35);
  m.disease = toward(m.disease, clamp(5 + (push.disease ?? 0), 0, 100), 0.3);
  m.migration = toward(m.migration, 100 + (push.migration ?? 0), 0.2);
  m.tech = toward(m.tech, clamp(push.tech ?? 0, 0, 100), 0.15);
  m.threat = toward(m.threat, clamp(5 + (shocks.threat ?? 0), 0, 100), 0.3);
  return world;
}

/** Copy shared conditions into a town's own parameters. */
export function applyWorld(world, v) {
  const { m, w } = world;
  Object.assign(v.intl, { worldFood: m.food, worldFuel: m.fuel, worldMaterials: m.materials, worldGoods: m.goods, worldDemand: m.demand, worldInterest: m.interest, supplyDisruption: m.disruption, diseasePressure: m.disease, migrationPressure: m.migration, investorAppetite: m.investor, techOpportunity: m.tech, externalThreat: m.threat });
  Object.assign(v.env, { temperature: w.temperature, rainfall: w.rainfall, sunshine: w.sunshine, windSpeed: w.windSpeed, droughtIndex: world.droughtIndex });
}

/** Events a town can see: those under way, and those its early warning system has picked up. */
export function visibleEvents(world, v, day) {
  const reach = Math.floor(1 + v.disaster.earlyWarning / 14);
  return world.schedule.filter((e) => day <= e.end && (e.start <= day || (EVENTS[e.type].lead > 0 && e.start - day <= Math.min(reach, EVENTS[e.type].lead + 2))));
}
