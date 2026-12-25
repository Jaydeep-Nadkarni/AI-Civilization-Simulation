import { clamp, saturate, toward, safeDiv } from '../core/util.js';
import { transfer } from '../core/ledger.js';

export function stepEnergy(c) {
  const { t, v, world } = c;
  const e = v.energy; const cap = t.cap; const L = t.ledger;
  e.programmeSpend = t.spend.energy;
  e.gridCondition = clamp(e.gridCondition - 0.05 + 0.075 * saturate(t.eff.energy, 2600) * ((100 - e.gridCondition) / 28) + 0.02 * ((v.infra.condition - 60) / 40), 5, 100);
  e.losses = clamp(24 - 0.18 * e.gridCondition, 4, 45);
  e.efficiency = toward(e.efficiency, clamp(1 + (v.tech.level - 40) / 260 + 0.12 * saturate(t.eff.energy, 14000), 0.7, 1.6), 0.02);

  const price = Math.pow(e.tariff / 7, e.priceElasticity);
  const saving = (1 - 0.32 * (e.conservation / 100)) * (1 + t.mod['energy.demand']) / e.efficiency;
  const cooling = 1 + Math.max(0, v.env.temperature - 29) * 0.028;
  e.demandHousehold = v.pop.total * e.perCapitaUse * price * saving * cooling * (0.8 + 0.2 * (v.econ.householdIncome / Math.max(1, t.s.baseIncome || v.econ.householdIncome)));
  e.demandIndustry = t.s.plannedOutput * v.ind.energyPerUnit * saving * (1 + v.ind.automation / 400);
  e.demandCommerce = v.trade.jobs * 7.5 * price * saving * cooling;
  e.demandPublic = (cap.energy * 0.62 + v.water.served * 0.9 + v.transport.roadLength * 26) * saving;
  e.demandAgri = (v.agri.irrigation * 0.9 + v.agri.foodStock * 0.004 + (cap.crops ?? 0) * 0.06) * saving;
  e.demand = e.demandHousehold + e.demandIndustry + e.demandCommerce + e.demandPublic + e.demandAgri;
  const need = e.demand / (1 - e.losses / 100);

  // Dispatch: renewables, then fuelled plant, then imported power.
  const operators = clamp(0.55 + 0.45 * safeDiv(v.labour.engineers, 6 + (cap.operational ?? 0) * 0.02, 1), 0.55, 1);
  const boost = 1 + t.mod['energy.renewable'];
  e.renewableCapacity = ((cap.solar ?? 0) + (cap.wind ?? 0)) * boost;
  e.thermalCapacity = (cap.thermal ?? 0) * operators;
  e.renewableOutput = Math.min(need, ((cap.solar ?? 0) * (0.25 + 0.95 * v.env.sunshine) + (cap.wind ?? 0) * clamp(v.env.windSpeed / 5.2, 0, 1.7)) * boost);
  e.fuelPrice = 3.5 * (v.intl.worldFuel / 100);
  const fuelTarget = Math.max(e.fuelReserveDays, 1) * Math.min(need, e.thermalCapacity);
  const deliverable = 0.25 * fuelTarget * (1 - 0.8 * (v.intl.supplyDisruption / 100));
  const purchase = clamp(fuelTarget - e.fuelStock, 0, deliverable);
  const paidFuel = transfer(L, 'treasury', 'external', purchase * e.fuelPrice, 'fuel', null, 'energy');
  e.fuelStock += e.fuelPrice > 0 ? paidFuel / e.fuelPrice : 0;
  e.thermalOutput = Math.min(need - e.renewableOutput, e.thermalCapacity, e.fuelStock);
  e.fuelStock -= e.thermalOutput;
  const importLimit = (e.gridLimit + (cap.gridImport ?? 0) * 0.35) * (1 - (world.shocks.gridOutage ?? 0));
  const gridPrice = e.gridPrice * (0.5 + 0.5 * (v.intl.worldFuel / 100));
  const wantImport = clamp(need - e.renewableOutput - e.thermalOutput, 0, importLimit);
  const paidGrid = transfer(L, 'treasury', 'external', wantImport * gridPrice, 'fuel', null, 'energy');
  e.gridImport = paidGrid / gridPrice;
  t.s.fuelNeed = Math.min(Math.max(0, need - e.renewableOutput), e.thermalCapacity) * e.fuelPrice + wantImport * gridPrice;

  const supplied = (e.renewableOutput + e.thermalOutput + e.gridImport) * (1 - e.losses / 100);
  e.served = Math.min(e.demand, supplied);
  e.shortage = Math.max(0, e.demand - e.served);
  // Rationing order: industry, commerce, farms, homes, essential services last.
  let short = e.shortage;
  const cut = (d) => { const x = Math.min(short, d); short -= x; return d > 0 ? 1 - x / d : 1; };
  e.industryRatio = cut(e.demandIndustry);
  t.s.commercePower = cut(e.demandCommerce);
  t.s.farmPower = cut(e.demandAgri);
  const home = cut(e.demandHousehold);
  t.s.publicPower = cut(e.demandPublic);
  e.blackoutHours = 24 * (1 - home) + (e.shortage > 0 ? 0.6 : 0) + (100 - e.gridCondition) * 0.004;
  e.reliability = toward(e.reliability, safeDiv(e.served, e.demand, 1) * 100, 0.15);
  e.reserveMargin = (safeDiv(e.renewableOutput + Math.min(e.thermalCapacity, e.fuelStock + e.thermalOutput) + importLimit, need, 1) - 1) * 100;
  e.renewableShare = safeDiv(e.renewableOutput, e.renewableOutput + e.thermalOutput + e.gridImport) * 100;
  e.coverage = clamp((safeDiv((cap.gridNetwork ?? 0) * 1.25 + 8, Math.max(1, cap.operational)) * 100) * (0.6 + 0.4 * (e.gridCondition / 100)), 20, 100);
  e.fuelCost = paidFuel + paidGrid;
  const burn = e.thermalOutput * e.fuelPrice + paidGrid;
  e.generationCost = safeDiv(burn, e.served);

  // Bills. Public use is internal and not billed.
  const homeBill = e.demandHousehold * home * e.tariff;
  const firmBill = (e.demandIndustry * e.industryRatio + e.demandCommerce * t.s.commercePower + e.demandAgri * t.s.farmPower) * e.tariff;
  t.s.homeUtilities = transfer(L, 'households', 'treasury', homeBill, 'utility_bill', null);
  t.s.firmUtilities = transfer(L, 'firms', 'treasury', firmBill, 'utility_bill', null);
  t.s.utilityMargin = e.served * e.tariff - burn;
  return c;
}

export function stepWater(c) {
  const { t, v, world } = c;
  const w = v.water; const cap = t.cap; const L = t.ledger;
  w.programmeSpend = t.spend.water;
  w.leaks = clamp(w.leaks + 0.012 - 0.05 * saturate(t.eff.water, 5200) * (w.leaks / 18), 4, 60);
  w.reservoirCapacity = 60000 + (cap.waterStorage ?? 0);
  w.inflow = v.env.rainfall * (w.catchment + (cap.catchment ?? 0)) * (1 + v.env.forestCover / 400);
  w.evaporation = w.reservoir * 0.00042 * clamp(1 + (v.env.temperature - 25) / 25, 0.4, 2);
  w.reservoir = clamp(w.reservoir + w.inflow - w.evaporation, 0, w.reservoirCapacity);

  const save = (1 - w.rationing / 100) * (1 + t.mod['water.demand']);
  const price = Math.pow(Math.max(1, w.tariff) / 22, -0.18);
  w.demand = (v.pop.total * w.perCapitaUse * price + t.s.plannedOutput * 0.16 + v.trade.jobs * 0.12 + (cap.operational ?? 0) * 0.12) * save * (1 + Math.max(0, v.env.temperature - 30) * 0.015);
  w.treatmentCapacity = (cap.waterTreatment ?? 0) * clamp(0.5 + 0.5 * t.s.publicPower, 0.5, 1);
  const draw = Math.min(w.demand, w.treatmentCapacity) / (1 - w.leaks / 100);
  // Groundwater carries part of the load; pumping falls as the aquifer drops.
  w.groundwaterUse = Math.min(draw * 0.6, w.groundwaterLimit * (w.groundwater / 100));
  const surface = Math.min(draw - w.groundwaterUse, w.reservoir);
  w.reservoir -= surface;
  w.served = (w.groundwaterUse + surface) * (1 - w.leaks / 100);
  w.supplyRatio = clamp(safeDiv(w.served, w.demand, 1), 0, 1);
  w.groundwater = clamp(w.groundwater + 0.05 + v.env.rainfall * 0.022 - w.groundwaterUse * 0.00115, 0, 100);

  // Irrigation takes what is left above a protected minimum.
  v.agri.irrigationCapacity = 90 + (cap.irrigation ?? 0);
  const dry = clamp((62 - v.agri.soilMoisture) / 30, 0, 1);
  const spare = Math.max(0, w.reservoir - w.reservoirCapacity * 0.12);
  v.agri.irrigation = Math.min(v.agri.irrigationCapacity * dry * (1 - w.rationing / 100) * t.s.farmPower, spare * 0.02);
  w.reservoir -= v.agri.irrigation;

  w.reservoirLevel = (w.reservoir / w.reservoirCapacity) * 100;
  w.daysOfWater = Math.min(9999, w.reservoir / Math.max(1, surface + v.agri.irrigation));
  w.coverage = clamp(safeDiv((cap.waterNetwork ?? 0) * 0.78 + 20 * saturate(t.eff.water, 9000), Math.max(1, cap.operational)) * 100, 15, 100);
  w.sewageCapacity = cap.sewage ?? 0;
  const sewageRatio = clamp(safeDiv(w.sewageCapacity, w.served * 0.8, 0), 0, 1);
  w.quality = toward(w.quality, clamp(38 + 24 * w.supplyRatio + 18 * saturate(t.eff.water, 4500) + 10 * sewageRatio - 0.28 * v.env.pollution + 0.06 * v.tech.level, 0, 100), 0.04);
  w.sanitation = toward(w.sanitation, clamp(22 + 34 * sewageRatio + 22 * saturate(t.eff.water, 5200) + 18 * w.supplyRatio - 0.12 * v.env.wasteUntreated / 6, 0, 100), 0.03);
  w.sustainability = clamp(0.4 * w.reservoirLevel + 0.4 * w.groundwater + 20 * (1 - w.leaks / 40), 0, 100);

  const homes = clamp(safeDiv(v.pop.total * w.perCapitaUse * price * save, w.demand, 1), 0, 1);
  t.s.homeUtilities += transfer(L, 'households', 'treasury', w.served * homes * w.tariff, 'utility_bill', null);
  t.s.firmUtilities += transfer(L, 'firms', 'treasury', w.served * (1 - homes) * w.tariff, 'utility_bill', null);
  t.s.utilityMargin += w.served * w.tariff;
  void world;
  return c;
}
