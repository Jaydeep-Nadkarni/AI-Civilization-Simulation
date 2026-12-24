import { stochRound } from '../core/rng.js';
import { clamp, saturate, sum, toward } from '../core/util.js';

export const PUBLIC_JOBS = ['admin', 'police', 'military', 'emergency', 'teachers', 'doctors', 'nurses', 'engineers', 'scientists'];
export const PRIVATE_JOBS = ['farmers', 'construction', 'industrial', 'commercial', 'transport'];
const SKILLED = new Set(['teachers', 'doctors', 'nurses', 'engineers', 'scientists']);
/** Standard daily pay in INR at wage index 100. Officials are paid individually. */
export const PAY = { admin: 780, police: 760, military: 740, emergency: 720, teachers: 900, doctors: 2100, nurses: 880, engineers: 1150, scientists: 1400, farmers: 440, construction: 600, industrial: 640, commercial: 560, transport: 580 };

export const wageFor = (v, job) => {
  const scale = PUBLIC_JOBS.includes(job) ? v.labour.publicWageMultiplier : 1;
  return Math.max(v.labour.minimumWage, (PAY[job] * v.labour.wageIndex * scale) / 100);
};

/** Jobs each private sector wants filled, before the labour market constrains it. */
function privateDemand(c) {
  const { t, v } = c;
  const cap = t.cap;
  const mood = 0.8 + 0.4 * (v.econ.businessConfidence / 100);
  const wageDrag = Math.pow(Math.max(0.5, v.labour.realWage / 100) * (1 + Math.max(0, v.labour.minimumWage - 460) / 1400), -0.35);
  const cash = clamp(v.fin.firmCash / Math.max(1, t.s.wageBill * 12), 0.4, 1);
  const k = mood * wageDrag * cash * (1 + t.mod['labour.privateDemand']);
  const ind = clamp(t.s.plannedOutput / Math.max(1, v.ind.capacity), 0.15, 1);
  const com = clamp(v.trade.capacityUse / 96, 0.35, 1.02);
  const freight = clamp((v.transport.freightDemand / Math.max(1, t.s.freightFull)) * 1.5, 0.45, 1);
  return {
    farmers: cap.jobs.agriculture * clamp(k * 1.02, 0.3, 1),
    industrial: cap.jobs.industry * clamp(ind * k, 0.1, 1),
    commercial: cap.jobs.commerce * clamp(com * k, 0.2, 1),
    transport: cap.jobs.transport * clamp(freight * k, 0.3, 1),
    // Building crews are a limited trade: at most about a seventh of the workforce.
    construction: 10 + Math.min(v.infra.crewDemand * clamp(k, 0.5, 1), v.labour.force * 0.14),
  };
}

export function stepLabour(c) {
  const { t, v, u } = c;
  const l = v.labour; const p = v.pop;
  const working = p.age18to34 + p.age35to59;
  const wantPart = 64 + 4 * (l.realWage / 100 - 1) * 10 * 0.3 + 0.05 * v.edu.childcare + 0.09 * v.health.index + t.mod['labour.participation'];
  l.participation = toward(l.participation, clamp(wantPart, 40, 92), 0.02);
  l.force = Math.min(working, Math.round((working * l.participation) / 100));
  l.skilledShare = clamp(l.skilledShare, 0, 100);
  l.skilled = Math.round((l.force * l.skilledShare) / 100);

  l.officials = t.gov ? t.gov.positions.filter((x) => x.holder).length + t.gov.courts.reduce((s, x) => s + x.judges.length, 0) + (t.gov.legislature?.paidMembers ?? 0) : l.officials;

  const desired = { ...t.staff, ...privateDemand(c) };
  const jobs = [...PUBLIC_JOBS, ...PRIVATE_JOBS];

  // Departures: turnover everywhere, plus layoffs where staffing exceeds need.
  let left = 0;
  const unpaid = v.fin.fiscalStress > 60 ? (v.fin.fiscalStress - 60) / 4000 : 0;
  for (const j of jobs) {
    const gap = l[j] - desired[j];
    const isPublic = PUBLIC_JOBS.includes(j);
    const layoffs = gap > 0 ? stochRound(gap * (isPublic ? 0.12 : 0.07), u(`layoff-${j}`)) : 0;
    const quits = stochRound(l[j] * (l.turnover * (1 + Math.max(0, 0.95 - l.publicWageMultiplier) * (isPublic ? 8 : 0)) + (isPublic ? unpaid : 0) + (l.unrest > 60 ? 0.0004 : 0)), u(`quit-${j}`));
    const out = Math.min(l[j], layoffs + quits);
    l[j] -= out; left += out;
  }

  // Shrinking labour force: the shortfall is spread over occupations.
  let employed = l.officials + sum(jobs.map((j) => l[j]));
  while (employed > l.force) {
    let big = PRIVATE_JOBS[0];
    for (const j of jobs) if (l[j] > l[big]) big = j;
    if (l[big] <= 0) break;
    l[big] -= 1; employed -= 1; left += 1;
  }

  // Matching: vacancies draw on the unemployed; a frictional floor never matches.
  const help = 1 + 0.6 * saturate(t.eff.labour, 5000);
  const pool = Math.max(0, l.force - employed - Math.round(l.force * 0.022));
  const skilledInUse = PUBLIC_JOBS.reduce((s, j) => s + (SKILLED.has(j) ? l[j] : 0), 0) + Math.round(0.16 * sum(PRIVATE_JOBS.map((j) => l[j]))) + Math.round(l.officials * 0.6);
  let skilledFree = Math.max(0, l.skilled - skilledInUse);
  const want = {}; let totalWant = 0; let vacancies = 0; let shortage = 0;
  for (const j of jobs) {
    const gap = Math.max(0, desired[j] - l[j]);
    vacancies += gap;
    if (SKILLED.has(j) && gap > skilledFree) shortage += gap - skilledFree;
    const speed = l.hiringSpeed * help * (j === 'construction' ? 1.5 : 1) * (PUBLIC_JOBS.includes(j) ? clamp(l.publicWageMultiplier, 0.6, 1.3) : 1);
    want[j] = gap * speed + (gap >= 1 && PUBLIC_JOBS.includes(j) ? 0.12 : 0);
    totalWant += want[j];
  }
  const ration = totalWant > pool * 0.35 ? (pool * 0.35) / Math.max(1e-9, totalWant) : 1;
  let hired = 0; let remaining = pool;
  for (const j of jobs) {
    let n = Math.min(stochRound(want[j] * ration, u(`hire-${j}`)), Math.ceil(Math.max(0, desired[j] - l[j])), remaining);
    if (SKILLED.has(j)) { n = Math.min(n, skilledFree); skilledFree -= n; }
    l[j] += n; hired += n; remaining -= n;
  }

  l.hiresToday = hired; l.separationsToday = left;
  l.vacancies = Math.round(vacancies); l.skillShortage = Math.round(shortage);
  l.publicEmployees = l.officials + sum(PUBLIC_JOBS.map((j) => l[j]));
  l.privateEmployees = sum(PRIVATE_JOBS.map((j) => l[j]));
  l.employed = l.publicEmployees + l.privateEmployees;
  l.unemployed = Math.max(0, l.force - l.employed);
  l.employmentRate = l.force > 0 ? (l.employed / l.force) * 100 : 0;
  l.unemploymentRate = 100 - l.employmentRate;
  l.retired = p.age60plus;
  l.inactive = working - l.force;

  // Wages: Phillips curve plus expected inflation.
  const tight = l.naturalUnemployment - l.unemploymentRate;
  const yearly = clamp(l.phillipsSlope * tight, -5, 14) + 0.75 * v.econ.expectedInflation;
  l.wageIndex *= 1 + clamp(yearly, -8, 40) / 100 / 365;
  l.minimumWage = t.mod['labour.wageFloor'];
  l.realWage = (l.wageIndex / v.econ.cpi) * 100;

  l.safety = toward(l.safety, clamp(46 + 26 * saturate(t.eff.labour, 7000) + 0.12 * v.tech.level + t.mod['labour.safety'], 0, 100), 0.03);
  const grievance = 6 + Math.max(0, 97 - l.realWage) * 1.8 + Math.max(0, l.unemploymentRate - 9) * 1.6 + Math.max(0, v.social.gini - 38) * 0.9 + (v.fin.fiscalStress > 50 ? 15 : 0);
  l.unrest = toward(l.unrest, clamp(grievance, 0, 100), 0.04);
  return c;
}

/** Present, healthy share of a workforce. */
export const attendance = (v) => clamp(1 - v.labour.sickLeave / 100 - (v.labour.unrest > 55 ? (v.labour.unrest - 55) / 220 : 0), 0.15, 1);
/** Output response to staffing: diminishing returns below full strength. */
export const staffingFactor = (v, workers, jobs) => (jobs > 0 ? Math.pow(clamp((workers * attendance(v)) / jobs, 0, 1), v.econ.labourElasticity) : 0);
