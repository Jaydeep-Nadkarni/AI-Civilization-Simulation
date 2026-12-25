import { clamp, safeDiv, toward, sum } from '../core/util.js';
import { transfer, summariseDay, toINR } from '../core/ledger.js';
import { getParam, setParam } from '../registry/index.js';
import { BUDGETED } from '../core/functions.js';
import { CATALOGUE, STATUS } from '../world/catalogue.js';
import { PUBLIC_JOBS, wageFor } from './labour.js';

/** Salary bill of leaders, judges and paid legislators. */
export const officialsBill = (t) => (t.gov ? sum(t.gov.positions.filter((p) => p.holder).map((p) => p.salary)) + sum(t.gov.courts.map((x) => x.judges.length * x.salary)) + (t.gov.legislature?.paidMembers ?? 0) * (t.gov.legislature?.salary ?? 0) : 0);

/** Interest and maturities. Lenders are paid first. */
export function stepDebt(c) {
  const { t, v, day, log } = c;
  const f = v.fin; const L = t.ledger;
  for (const loan of t.loans) {
    const due = loan.outstanding * (loan.rate / 100 / 365);
    const paid = transfer(L, 'treasury', 'external', due, 'interest', loan.id, 'finance');
    loan.interestPaid += paid;
    if (paid < due * 0.99) { loan.arrears += due - paid; f.creditRating = Math.max(0, f.creditRating - 0.8); }
    if (day >= loan.dueDay) {
      const got = transfer(L, 'treasury', 'external', loan.outstanding + loan.arrears, 'loan_repayment', loan.id);
      const principal = Math.min(loan.outstanding, got);
      loan.outstanding -= principal; loan.arrears = Math.max(0, loan.arrears - (got - principal));
      if (loan.outstanding > 1) {
        loan.dueDay = day + 90; loan.rate += 3; loan.defaults += 1;
        f.creditRating = Math.max(0, f.creditRating - 18);
        log('fiscal', 'Loan rolled over after missed maturity', { loan: loan.id, outstanding: Math.round(loan.outstanding) }, -1);
      }
    }
  }
  t.loans = t.loans.filter((x) => x.outstanding > 1 || x.arrears > 1);
  f.debt = sum(t.loans.map((x) => x.outstanding));
  f.avgDebtRate = f.debt > 0 ? sum(t.loans.map((x) => x.outstanding * x.rate)) / f.debt : 0;
  return c;
}

/** Public pay, upkeep, welfare and programmes, in that order of priority. */
export function stepSpending(c) {
  const { t, v } = c;
  const f = v.fin; const L = t.ledger; const s = t.s;
  let owed = 0; let paidTotal = 0;
  // Money for today's power is set aside first: customers pay for it the same day, and without it a town
  // short of cash would lose its economy as well.
  const held = Math.min(s.fuelNeed ?? 0, f.treasury * 0.6);
  const pay = (to, amount, cat, ref, fn) => { owed += amount; const p = transfer(L, 'treasury', to, Math.min(amount, Math.max(0, toINR(L.bal.treasury) - held)), cat, ref, fn); paidTotal += p; return p; };

  // Wages
  const byJob = { admin: 'administration', police: 'safety', military: 'defence', emergency: 'safety', teachers: 'education', doctors: 'health', nurses: 'health', engineers: 'infrastructure', scientists: 'research' };
  let wages = 0;
  for (const j of PUBLIC_JOBS) wages += pay('households', v.labour[j] * wageFor(v, j), 'public_wages', j, byJob[j]);
  wages += pay('households', officialsBill(t) * (v.labour.wageIndex / 100), 'public_wages', 'officials', 'administration');
  s.publicWages = wages;

  // Running public facilities day to day is contracted to local firms, whose staff are already counted.
  s.firmRevenue += pay('firms', t.cap.publicJobs * 400 * (v.labour.wageIndex / 100), 'facility_upkeep', 'operations', 'infrastructure');

  // Upkeep: 60% local contractors, 40% bought-in parts. Shortfalls become backlog.
  const need = t.cap.upkeepPublic * (v.econ.cpi / 100);
  v.infra.maintenanceNeed = need;
  let upkeep = 0;
  for (const b of t.buildings) {
    if (b.owner !== 'public' || b.status !== STATUS.OPERATIONAL) continue;
    const def = CATALOGUE[b.type];
    const cost = def.upkeep * (v.econ.cpi / 100);
    const p = pay('firms', cost, 'facility_upkeep', `b${b.id}`, def.fn);
    b.upkeepPaid += p; upkeep += p;
  }
  transfer(L, 'firms', 'external', upkeep * 0.4, 'parts');
  s.firmRevenue += upkeep * 0.6;
  s.upkeepRatio = safeDiv(upkeep, need, 1);

  // Welfare
  const eligible = v.labour.unemployed + v.pop.age60plus * clamp(v.social.povertyRate / 45, 0.1, 0.7);
  const leak = (v.gov.corruption / 100) * v.gov.leakageRate * (1 - 0.5 * (v.gov.auditIntensity / 100));
  s.leakShare = leak;
  v.social.welfareSpend = pay('households', eligible * v.social.welfareBenefit, 'welfare', null, 'welfare');
  s.welfareReach = safeDiv(v.social.welfareSpend, eligible * v.social.welfareBenefit, 1);
  const tuition = pay('households', v.edu.pupils * v.edu.tuitionCost * (v.edu.tuitionSupport / 100), 'subsidy', 'tuition', 'education');
  const rents = pay('households', v.housing.occupied * 0.25 * v.housing.rent * (v.housing.rentSupport / 100), 'subsidy', 'rent', 'housing');
  const fares = pay('firms', v.pop.total * (v.transport.transitCoverage / 100) * 9 * (v.transport.fareSupport / 100), 'subsidy', 'fares', 'transport');
  s.firmRevenue += fares;
  s.transfers = v.social.welfareSpend + tuition + rents;
  const audits = pay('households', v.gov.auditIntensity * 28 + v.gov.openRecords * 8, 'programme', 'audit', 'finance');

  // Programmes: recurring budget plus the daily slice of one-off allocations.
  let leakage = 0;
  t.spend = {}; t.eff = {};
  let earmarked = 0;
  for (const fn of BUDGETED) {
    const fund = t.funds[fn.id];
    let slice = 0;
    if (fund && fund.left > 0) { slice = Math.min(fund.left, fund.perDay); }
    const plan = getParam(v, fn.budget) + slice;
    const home = pay('households', plan * 0.5, 'programme', fn.id, fn.id);
    const firm = pay('firms', plan * 0.22, 'programme', fn.id, fn.id);
    const ext = pay('external', plan * 0.28, 'programme', fn.id, fn.id);
    const got = home + firm + ext;
    s.firmRevenue += firm;
    if (fund) { fund.left = Math.max(0, fund.left - Math.max(0, got - getParam(v, fn.budget))); if (got < plan * 0.5) fund.left = Math.max(0, fund.left); earmarked += fund.left; }
    const lost = got * leak;
    leakage += lost;
    t.spend[fn.key] = got;
    // Delivered service depends on who runs the function and how well.
    t.eff[fn.key] = (got - lost) * (t.impl[fn.id] ?? 0.7) / 0.75;
    setParam(v, fn.spend, got);
  }
  f.earmarked = earmarked;
  s.leakToday = leakage;
  s.obligations = owed; s.unpaid = owed - paidTotal;
  s.householdFromState = wages + s.transfers + audits;
  v.econ.gvaPublic = wages * (0.75 + 0.45 * (v.gov.adminEfficiency / 100));
  return c;
}

/** Property tax, public rents, fees and licences. */
export function stepFees(c) {
  const { t, v } = c;
  const L = t.ledger; const f = v.fin;
  const comply = clamp(f.taxCompliance / 100, 0, 1);
  const base = v.housing.propertyValue * (f.propertyTaxRate / 100 / 365) * comply;
  transfer(L, 'households', 'treasury', base * 0.55, 'property_tax');
  const firmPart = transfer(L, 'firms', 'treasury', base * 0.45, 'property_tax');
  t.s.firmCosts += firmPart;
  const publicOccupied = Math.min(t.cap.homesPublic, v.housing.occupied);
  transfer(L, 'households', 'treasury', publicOccupied * v.housing.rent * 0.6, 'public_rent');
  const licences = v.trade.firms * 85 * (1 + t.mod['fiscal.fees']);
  const fines = v.gov.casesResolved * 900;
  t.s.firmCosts += transfer(L, 'firms', 'treasury', licences, 'fees');
  transfer(L, 'households', 'treasury', fines, 'fees');
  return c;
}

/** Close the day: classify postings, reconcile the treasury, update ratios. */
export function closeBooks(c) {
  const { t, v } = c;
  const f = v.fin; const L = t.ledger;
  const d = summariseDay(L);
  for (const k in d.flows) f[k] = d.flows[k];
  f.revenue = d.revenue; f.expenditure = d.expenditure; f.balance = d.revenue - d.expenditure;
  f.borrowedToday = d.borrowed; f.repaidToday = d.repaid;
  t.s.reconcile = L.bal.treasury - t.s.openingTreasury - d.netPaise;
  f.treasury = toINR(L.bal.treasury); f.householdSavings = toINR(L.bal.households); f.firmCash = toINR(L.bal.firms);
  f.leakage = t.s.leakToday + (t.s.capitalLeak ?? 0);
  f.cumRevenue += f.revenue; f.cumExpenditure += f.expenditure; f.cumCapital += f.expCapital; f.cumLeakage += f.leakage;
  f.debt = sum(t.loans.map((x) => x.outstanding));
  f.committed = sum(t.buildings.filter((b) => b.owner === 'public' && (b.status === STATUS.APPROVED || b.status === STATUS.BUILDING)).map((b) => Math.max(0, b.cost - b.paid))) + sum(t.works.map((w) => Math.max(0, w.cost - w.paid)));

  const win = t.s.fiscalWin;
  win.push([f.revenue, f.expenditure - f.expCapital, f.revIncomeTax + f.revBusinessTax + f.revConsumptionTax + f.revPropertyTax + f.revTariffs, f.expenditure]);
  if (win.length > 30) win.shift();
  const avg = (i) => sum(win.map((x) => x[i])) / win.length;
  f.structuralBalance = avg(0) - avg(1);
  const gdpDay = Math.max(1, v.econ.gdpNominal / 365);
  f.taxBurden = (avg(2) / gdpDay) * 100;
  f.debtToGdp = (f.debt / Math.max(1, v.econ.gdpNominal)) * 100;
  f.debtService = safeDiv(f.expInterest, avg(0)) * 100;
  f.runwayDays = Math.min(9999, f.treasury / Math.max(1, avg(1)));
  const short = safeDiv(t.s.unpaid, t.s.obligations);
  f.fiscalStress = toward(f.fiscalStress, clamp(short * 160 + Math.max(0, 30 - f.runwayDays) * 1.6, 0, 100), 0.15);

  // Compliance falls faster as the combined burden rises: a Laffer curve in effect.
  const load = 0.9 * f.incomeTaxRate + 0.7 * f.businessTaxRate + 1.0 * f.consumptionTaxRate + 5 * f.propertyTaxRate;
  const target = 97 - f.lafferSlope * Math.max(0, load - 12) * (0.35 + load / 90) - 0.12 * v.gov.corruption + 0.1 * (v.gov.trust - 50) + 0.12 * (v.gov.adminEfficiency - 55) + t.mod['fiscal.compliance'];
  f.taxCompliance = toward(f.taxCompliance, clamp(target, 25, 98), 0.05);

  const rating = 82 - 0.75 * f.debtToGdp - Math.max(0, 60 - f.runwayDays) * 0.55 + clamp(f.structuralBalance / 8000, -14, 10) + 0.18 * (v.gov.stability - 55) - f.debtService * 0.25;
  f.creditRating = toward(f.creditRating, clamp(rating, 0, 100), 0.03);
  f.interestRate = clamp(v.intl.worldInterest + (100 - f.creditRating) * 0.075 + Math.max(0, f.debtToGdp - 25) * 0.11, 1, 60);
  setDebtCeiling(t);
  return c;
}

/** What may still be borrowed: the tighter of the lenders' limit and the constitution's. */
export function setDebtCeiling(t) {
  const f = t.v.fin; const limitPct = Math.min(f.maxDebtToGdp, t.gov?.constitution?.fiscal.debtCeilingPct ?? f.maxDebtToGdp);
  f.debtCeiling = Math.max(0, (limitPct / 100) * t.v.econ.gdpNominal - f.debt) * clamp(f.creditRating / 45, 0, 1);
}
