import { clamp, saturate, toward, safeDiv, sum } from '../core/util.js';
import { transfer } from '../core/ledger.js';
import { PRIVATE_JOBS, wageFor, staffingFactor } from './labour.js';

/** Wages, consumption, private profit, taxes on all three. */
export function stepMarkets(c) {
  const { t, v } = c;
  const L = t.ledger; const s = t.s; const f = v.fin; const e = v.econ; const tr = v.trade;
  const comply = f.taxCompliance / 100;
  tr.programmeSpend = t.spend.trade;

  // Private pay
  let wages = 0;
  for (const j of PRIVATE_JOBS) wages += transfer(L, 'firms', 'households', v.labour[j] * wageFor(v, j), 'private_wages', j);
  s.wageBill = Math.max(1, wages); s.firmCosts += wages;
  const publicPay = s.publicWages;
  v.labour.avgWage = safeDiv(wages + publicPay, v.labour.employed);
  const wageTax = transfer(L, 'households', 'treasury', (wages + publicPay) * (f.incomeTaxRate / 100) * comply, 'income_tax', 'wages');

  v.intl.remittances = v.pop.total * v.intl.remittanceRate * (0.6 + 0.4 * (v.intl.worldDemand / 100));
  transfer(L, 'external', 'households', v.intl.remittances, 'remittances');

  const income = wages + s.householdFromState - wageTax + v.intl.remittances + s.dividends;
  e.disposableIncome = income;
  s.income14 = toward(s.income14 || income, income, 1 / 14);

  // Consumption function: subsistence, income, wealth, confidence.
  const mood = 0.88 + 0.24 * (e.consumerConfidence / 100);
  const credit = 1 + (10 - f.creditRate) * 0.006;
  const floor = e.subsistence * v.pop.total * (e.cpi / 100);
  const plan = Math.max(floor, e.mpc * mood * credit * s.income14 + e.wealthEffect * f.householdSavings);
  const afford = Math.max(0, L.bal.households / 100 + s.homeUtilities);
  const spend = Math.min(plan, afford);

  // Food first: quantity falls with price and with real income.
  const a = v.agri;
  const real = s.income14 / Math.max(1, v.pop.total) / (e.cpi / 100);
  const appetite = clamp(1.04 * Math.pow((a.foodPrice / 46) / (e.cpi / 100), -0.16) * Math.pow(clamp(real / 280, 0.2, 2), 0.1), 0.35, 1.1);
  const foodQty = Math.min(a.foodNeed * appetite, a.foodStock, (spend * 0.62) / a.foodPrice);
  a.foodStock -= foodQty; a.foodConsumed = foodQty;
  const vat = f.consumptionTaxRate / 100;
  const foodBill = transfer(L, 'households', 'firms', foodQty * a.foodPrice, 'food');
  const foodTax = transfer(L, 'firms', 'treasury', foodBill * (vat / 2) / (1 + vat / 2) * comply, 'consumption_tax');

  const rest = Math.max(0, spend - foodBill - s.homeUtilities);
  const goodsBudget = rest * 0.4; const serviceBudget = rest * 0.6;

  // Goods: the local share depends on openness, tariffs and relative price.
  const g = v.ind;
  g.goodsDemand = goodsBudget / g.goodsPrice;
  const abroad = 560 * (v.intl.worldGoods / 100) * (1 + f.importTariff / 100) * (1 + t.mod['trade.importCost']) * (1 + 0.35 * (v.intl.supplyDisruption / 100));
  const share = clamp(0.62 - 0.0032 * (tr.openness - 55) + 0.55 * (abroad / g.goodsPrice - 0.93), 0.12, 0.95);
  g.goodsSold = Math.min(g.goodsDemand * share, g.goodsStock);
  g.goodsStock -= g.goodsSold;
  const goodsBill = transfer(L, 'households', 'firms', g.goodsSold * g.goodsPrice, 'goods');
  const importedBill = transfer(L, 'households', 'firms', Math.max(0, goodsBudget - goodsBill), 'imported_goods');
  const landed = importedBill / (1 + tr.retailMarkup * 0.6) / (1 + f.importTariff / 100);
  tr.smuggling = landed * clamp((f.importTariff - 8) / 90 + v.gov.corruption / 700, 0, 0.5);
  tr.goodsImports = transfer(L, 'firms', 'external', landed, 'goods_import');
  const duty = transfer(L, 'firms', 'treasury', (landed - tr.smuggling) * (f.importTariff / 100), 'tariff');

  // Services
  const full = (t.cap.services ?? 0);
  const staff = staffingFactor(v, v.labour.commercial, Math.max(1, t.cap.jobs.commerce));
  const quality = (e.tfp / 100) * (1 + t.mod['commerce.productivity']) * (0.94 + 0.12 * (v.tech.digitalisation / 50)) * (0.5 + 0.5 * s.commercePower) * (1 + 0.08 * saturate(t.eff.trade, 5000)) * (1 - (s.cyberHit ?? 0));
  tr.jobs = t.cap.jobs.commerce;
  tr.servicesCapacity = full * staff * quality * (tr.servicePrice / 100);
  tr.servicesDemand = serviceBudget;
  tr.capacityUse = safeDiv(tr.servicesDemand, full * quality * (tr.servicePrice / 100)) * 100;
  tr.servicesSales = transfer(L, 'households', 'firms', Math.min(tr.servicesDemand, tr.servicesCapacity), 'services');
  tr.businessServices = transfer(L, 'external', 'firms', (t.cap.business ?? 0) * staff * quality * (0.45 + 0.55 * (v.intl.worldDemand / 100)) * (0.7 + 0.3 * (e.businessConfidence / 58)) * (tr.servicePrice / 100), 'business_services');
  const taxed = goodsBill + importedBill + tr.servicesSales;
  const salesTax = transfer(L, 'firms', 'treasury', (taxed * vat / (1 + vat)) * comply, 'consumption_tax');
  tr.retailMargin = (foodBill * 0.2 + goodsBill * 0.1 + importedBill * 0.15);

  e.consumption = foodBill + goodsBill + importedBill + tr.servicesSales + s.homeUtilities;
  e.savingsRate = income > 0 ? (1 - e.consumption / income) * 100 : 0;
  e.gvaCommerce = (tr.servicesSales / (1 + vat)) * 0.74 + tr.businessServices * 0.72 + tr.retailMargin;

  // Freight and passenger income is paid inside the business sector and by residents.
  s.firmRevenue += foodBill + goodsBill + importedBill + tr.servicesSales + tr.businessServices;
  s.firmCosts += foodTax + salesTax + duty + tr.goodsImports + s.foodImportValue + s.firmUtilities;
  const upkeep = t.cap.upkeepPrivate * (e.cpi / 100);
  s.firmCosts += transfer(L, 'firms', 'external', upkeep * 0.35, 'parts');
  const green = transfer(L, 'firms', 'external', v.env.complianceCost, 'compliance');
  s.firmCosts += green;

  // Credit, outside capital, profit, tax, dividends
  const interest = transfer(L, 'firms', 'external', f.privateDebt * (f.creditRate / 100 / 365), 'bank_interest');
  const principal = transfer(L, 'firms', 'external', f.privateDebt / 1600, 'bank_repayment');
  f.privateDebt = Math.max(0, f.privateDebt - principal);
  s.firmCosts += interest;
  v.intl.foreignInvestment = transfer(L, 'external', 'firms', 5200 * Math.pow(v.intl.investorAppetite / 100, 1.2) * Math.pow(e.businessConfidence / 58, 2) * (0.5 + v.intl.reputation / 100) * (0.6 + 0.8 * (tr.openness / 110)) * (1 + 0.5 * saturate(t.eff.intl, 4000)), 'foreign_investment');
  const profit = s.firmRevenue - s.firmCosts;
  v.ind.operatingProfit = profit;
  const businessTax = transfer(L, 'firms', 'treasury', Math.max(0, profit) * (f.businessTaxRate / 100) * comply, 'business_tax');
  const net = Math.max(0, profit - businessTax);
  const cushion = clamp(L.bal.firms / 100 / Math.max(1, s.wageBill * 45), 0, 1.4);
  const dividends = transfer(L, 'firms', 'households', net * e.profitPayout * cushion, 'dividends');
  const dividendTax = transfer(L, 'households', 'treasury', dividends * (f.incomeTaxRate / 100) * comply, 'income_tax', 'dividends');
  s.dividends = dividends - dividendTax;
  s.dividends14 = toward(s.dividends14 ?? s.dividends, s.dividends, 1 / 14);
  v.social.ownershipShare = safeDiv(s.dividends, income) * 100;

  tr.exports = g.exportRevenue + s.foodExportValue + tr.businessServices;
  tr.imports = tr.goodsImports + s.foodImportValue + g.materialCost + v.energy.fuelCost + (s.importedMaterials ?? 0);
  tr.balance = tr.exports - tr.imports;
  tr.firms = t.cap.firms;
  tr.marketAccess = clamp(0.35 * tr.openness + 0.35 * tr.logisticsIndex + 0.3 * Math.min(100, v.intl.tradeAccess * 0.6), 0, 100);
  e.gvaUtilities = Math.max(0, s.utilityMargin);
  return c;
}

/** Prices, expectations and confidence. */
export function stepPrices(c) {
  const { t, v, day } = c;
  const e = v.econ; const a = v.agri; const f = v.fin;

  a.foodCover = safeDiv(a.foodStock, a.foodNeed, 0);
  const scarcity = Math.pow(clamp(16 / Math.max(1.2, a.foodCover), 0.55, 6), 0.32);
  const parity = 0.55 * (e.cpi / 100) + 0.45 * (v.intl.worldFood / 100) * (1 + f.importTariff / 250);
  let food = 45.5 * scarcity * parity * (1 + f.consumptionTaxRate / 220) * (1 + (60 - v.trade.logisticsIndex) / 420);
  food *= 1 - 0.3 * t.mod['price.foodCap'];
  a.foodPrice *= 1 + clamp((food / a.foodPrice - 1) * 0.07, -0.03, 0.045);

  const g = v.ind;
  const cover = safeDiv(g.goodsStock, Math.max(1, v.trade.exportDemand + g.goodsDemand * 0.6), 8);
  const goods = g.unitCost * (1 + g.markup) * Math.pow(clamp(8 / Math.max(1, cover), 0.6, 2.2), 0.14);
  const goodsAnchor = 0.7 * goods + 0.3 * 640 * (v.intl.worldGoods / 100);
  g.goodsPrice *= 1 + clamp((goodsAnchor / g.goodsPrice - 1) * 0.03, -0.012, 0.018);

  e.outputGap = clamp(v.trade.capacityUse / 92 - 1, -0.6, 0.8);
  const service = v.labour.wageIndex * 0.8 + 20 * (e.cpi / 100) ;
  const push = service * (1 + 0.16 * e.outputGap) * (1 + (f.consumptionTaxRate - 9) / 130);
  v.trade.servicePrice *= 1 + clamp((push / v.trade.servicePrice - 1) * 0.025, -0.006, 0.01);

  const h = v.housing;
  const pull = h.rentSpeed * ((h.targetVacancy - h.vacancyRate) / 100) * 2.2 + 0.00006 + 0.0002 * (v.econ.expectedInflation - 4) / 10;
  h.rent *= 1 + clamp(pull * (pull > 0 ? 1 - 0.85 * t.mod['housing.rentCap'] : 1), -0.002, 0.003);
  h.priceIndex = toward(h.priceIndex, 100 * (h.rent / 165) * Math.pow(10 / f.creditRate, 0.25), 0.02);

  const basket = 0.3 * (a.foodPrice / 46) + 0.2 * (g.goodsPrice / 640) + 0.27 * (v.trade.servicePrice / 100) + 0.14 * (h.rent / 165) + 0.09 * (0.8 * (v.energy.tariff / 7) + 0.2 * (v.water.tariff / 22));
  t.s.basket0 ??= basket;
  e.cpi = (basket / t.s.basket0) * 100;
  // CPI history starts a year before founding with an assumed 4% annual rise.
  const past = t.s.cpi;
  past.push(e.cpi);
  const back = (n) => { const i = past.length - 1 - n; return i >= 0 ? past[i] : 100 * Math.pow(1.04, (i + 0) / 365); };
  e.inflation = (e.cpi / back(365) - 1) * 100;
  const month = Math.pow(e.cpi / back(30), 365 / 30) - 1;
  e.inflationMomentum = clamp(month * 100, -90, 400);
  e.expectedInflation = clamp(toward(e.expectedInflation, 0.55 * 4 + 0.25 * clamp(e.inflation, -10, 60) + 0.2 * clamp(e.inflationMomentum, -20, 60), 0.02), -10, 60);

  // Confidence
  const l = v.labour;
  const bizTarget = 58 - 0.62 * (f.businessTaxRate - 18) - 0.35 * (f.incomeTaxRate - 9) * 0.4 - 0.9 * Math.max(0, Math.abs(e.inflation - 4) - 2) + 0.3 * (v.gov.stability - 60) + 26 * e.outputGap + 0.22 * (v.trade.logisticsIndex - 60) - 0.9 * (f.creditRate - 10) - 0.1 * (v.env.regulation - 25) - 0.12 * v.gov.corruption + 3.6 - 0.35 * (100 - v.energy.reliability) + 0.12 * (v.intl.worldDemand - 100) - 0.12 * v.gov.crimeRate / 3 + 1.3 + t.mod['confidence.business'];
  e.businessConfidence = toward(e.businessConfidence, clamp(bizTarget, 0, 100), e.confidenceSpeed);
  const conTarget = 60 - 1.5 * (l.unemploymentRate - 8) - 0.8 * Math.max(0, e.inflation - 5) + 0.35 * (v.social.happiness - 58) + 0.25 * (l.realWage - 100) - 0.12 * v.disaster.threat + t.mod['confidence.consumer'];
  e.consumerConfidence = toward(e.consumerConfidence, clamp(conTarget, 0, 100), e.confidenceSpeed);
  v.infra.materialsIndex = toward(v.infra.materialsIndex, v.intl.worldMaterials * (0.55 + 0.45 * (e.cpi / 100)) * (1 + 0.5 * (v.intl.supplyDisruption / 100)), 0.08);
  void day; void sum;
  return c;
}
