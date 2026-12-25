import { clamp, mean, pushWindow, safeDiv, sum } from '../core/util.js';
import { YEAR_DAYS } from '../core/calendar.js';
import { CATALOGUE, STATUS } from '../world/catalogue.js';

const SECTORS = ['gvaAgriculture', 'gvaIndustry', 'gvaCommerce', 'gvaConstruction', 'gvaPublic', 'gvaUtilities', 'gvaHousing', 'gvaTransport'];

/** The value a year earlier, or the founding value during the first year. Keeps one year of history. */
export function yearAgo(window, today, founding) { const past = window.length >= YEAR_DAYS ? window[0] : founding; pushWindow(window, Math.round(today), YEAR_DAYS); return Math.max(1, past); }

/** GDP, income and the two composite indices, from the day's flows. */
export function aggregate(c) {
  const { t, v } = c; const e = v.econ; const f = v.fin;
  const parts = SECTORS.map((k) => Math.max(0, e[k]));
  e.gdpDaily = sum(SECTORS.map((k) => e[k]));
  pushWindow(t.s.gdpWin, e.gdpDaily, 30); pushWindow(t.s.incomeWin, e.disposableIncome / Math.max(1, v.pop.households), 30);
  e.gdpNominal = mean(t.s.gdpWin) * 365; e.gdpReal = e.gdpNominal / (e.cpi / 100);
  if (e.gdpBase > 0) e.gdpGrowth = (e.gdpReal / yearAgo((t.s.gdpYear ??= []), e.gdpReal, e.gdpBase) - 1) * 100;
  e.gdpPerCapita = e.gdpReal / Math.max(1, v.pop.total);
  e.householdIncome = (mean(t.s.incomeWin) * 365) / (e.cpi / 100);
  const total = Math.max(1, sum(parts)); const hhi = sum(parts.map((x) => (x / total) ** 2)); const floor = 1 / SECTORS.length;
  e.diversification = clamp((1 - (hhi - floor) / (1 - floor)) * 100, 0, 100);
  e.resilience = clamp(
    0.2 * clamp(f.runwayDays / 3.65, 0, 100) + 0.12 * clamp(100 - 2.2 * f.debtToGdp, 0, 100) + 0.16 * clamp(v.agri.foodCover * 3.2, 0, 100) + 0.12 * clamp(50 + v.energy.reserveMargin * 1.7, 0, 100)
    + 0.12 * v.water.sustainability + 0.12 * e.diversification + 0.16 * v.disaster.preparedness, 0, 100);
  v.labour.productivity = safeDiv(e.gdpDaily, v.labour.employed);
  v.intl.interTown = t.s.interTown;
  return c;
}

/** Indicators whose recent path is kept in state, so any controller can be shown a trend. */
export const TRENDED = ['econ.gdpDaily', 'econ.gdpReal', 'econ.gdpGrowth', 'econ.gdpPerCapita', 'econ.householdIncome', 'econ.inflation', 'econ.cpi', 'econ.businessConfidence', 'econ.resilience', 'fin.treasury', 'fin.structuralBalance', 'fin.debt', 'fin.creditRating', 'pop.total', 'pop.growth', 'labour.employmentRate', 'labour.unemploymentRate', 'labour.unrest', 'agri.foodCover', 'agri.foodSecurity', 'agri.foodPrice', 'agri.yieldFactor', 'ind.output', 'infra.index', 'infra.condition', 'infra.backlog', 'health.index', 'health.access', 'health.infected', 'health.medicineStock', 'edu.index', 'edu.quality', 'energy.reliability', 'energy.reserveMargin', 'env.index', 'env.pollution', 'trade.balance', 'trade.logisticsIndex', 'trade.capacityUse', 'housing.vacancyRate', 'housing.affordability', 'gov.approval', 'gov.trust', 'gov.stability', 'gov.corruption', 'gov.adminEfficiency', 'gov.crimeRate', 'gov.caseBacklog', 'tech.level', 'transport.congestion', 'transport.roadCondition', 'water.reservoirLevel', 'water.supplyRatio', 'water.sanitation', 'disaster.preparedness', 'social.happiness', 'social.povertyRate', 'social.gini', 'intl.relations'];
export function recordTrend(t) { for (const id of TRENDED) { const [d, n] = id.split('.'); pushWindow((t.trend[id] ??= []), Math.round(t.v[d][n] * 1000) / 1000, 31); } }

/** Spread the day's headcounts over buildings, for the map and the inspector. */
export function annotateBuildings(t) {
  const { v, cap } = t; const l = v.labour;
  const fill = { agriculture: safeDiv(l.farmers, cap.jobs.agriculture), industry: safeDiv(l.industrial, cap.jobs.industry), commerce: safeDiv(l.commercial, cap.jobs.commerce), transport: safeDiv(l.transport, cap.jobs.transport) };
  const staff = { doctors: safeDiv(l.doctors, cap.staff.doctors), nurses: safeDiv(l.nurses, cap.staff.nurses), teachers: safeDiv(l.teachers, cap.staff.teachers), scientists: safeDiv(l.scientists, cap.staff.scientists) };
  const full = safeDiv(v.housing.occupied, v.housing.units, 0);
  for (const b of t.buildings) {
    if (b.status !== STATUS.OPERATIONAL) { b.workers = b.status === STATUS.BUILDING ? b.crew : 0; b.occupants = 0; if (b.status !== STATUS.OPERATIONAL) b.output = 0; continue; }
    const d = CATALOGUE[b.type];
    let n = d.jobs * (d.fn in fill ? Math.min(1, fill[d.fn]) : 1);
    if (d.staff) for (const k in d.staff) n += d.staff[k] * Math.min(1.5, staff[k] ?? 0);
    if (d.effects.policePosts) n += safeDiv(l.police * d.effects.policePosts, cap.policePosts); if (d.effects.firePosts) n += safeDiv(l.emergency * d.effects.firePosts, cap.firePosts);
    if (d.effects.offices) n += safeDiv((l.admin + l.officials) * d.effects.offices, cap.offices); if (d.effects.barracks) n += safeDiv(l.military * d.effects.barracks, cap.barracks);
    b.workers = Math.round(n); b.occupants = d.effects.homes ? Math.round(d.effects.homes * full * v.pop.householdSize) : d.effects.pupils ? Math.round(safeDiv(v.edu.pupils * d.effects.pupils, v.edu.capacity)) : d.effects.beds ? Math.round(safeDiv(Math.min(v.health.patients, v.health.beds) * d.effects.beds, v.health.beds)) : 0;
    if (d.effects.goods) b.output = safeDiv(v.ind.output * d.effects.goods, v.ind.capacity); else if (d.effects.services) b.output = safeDiv(v.trade.servicesSales * d.effects.services, cap.services);
    else if (d.effects.thermal) b.output = safeDiv(v.energy.thermalOutput * d.effects.thermal, cap.thermal); else if (d.effects.solar) b.output = d.effects.solar * (0.25 + 0.95 * v.env.sunshine); else if (d.effects.wind) b.output = d.effects.wind * clamp(v.env.windSpeed / 5.2, 0, 1.7);
  }
}
