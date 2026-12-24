import { CATALOGUE, STATUS } from '../world/catalogue.js';
import { capacityFactor } from '../world/buildings.js';
import { clamp, saturate, toward, safeDiv } from '../core/util.js';
import { transfer } from '../core/ledger.js';
import { staffingFactor } from './labour.js';

export function stepAgriculture(c) {
  const { t, v, world } = c;
  const a = v.agri; const cap = t.cap; const L = t.ledger;
  a.programmeSpend = t.spend.agri;
  a.farmland = cap.farmland ?? 0;
  a.jobs = cap.jobs.agriculture;
  a.storageCapacity = 14000 + (cap.foodStorage ?? 0);

  const temp = v.env.temperature;
  const demandWater = 2.1 + Math.max(0, temp - 24) * 0.14;
  const watered = safeDiv(a.irrigation, Math.max(1, a.farmland) * 5.2);
  a.soilMoisture = clamp(a.soilMoisture + v.env.rainfall * 1.25 + watered * 1.9 - demandWater * (0.25 + a.soilMoisture / 100), 0, 100);
  a.soilHealth = clamp(a.soilHealth - 0.012 - Math.max(0, v.env.pollution - 30) * 0.0006 + 0.05 * saturate(t.eff.agri, 6500) * ((100 - a.soilHealth) / 30), 5, 100);
  a.pestPressure = toward(a.pestPressure, clamp(8 + Math.max(0, temp - 27) * 1.4 + (world.shocks.pests ?? 0) * (1 - 0.45 * saturate(t.eff.agri, 6000)), 0, 100), 0.12);
  a.mechanisation = toward(a.mechanisation, clamp(10 + 0.3 * v.tech.level + 34 * saturate(t.eff.agri, 11000), 0, 95), 0.01);

  // Growth is potential times limiting factors, so any one shortage can hold the crop back.
  const wet = clamp(a.soilMoisture / 52, 0, 1);
  const moisture = Math.pow(wet + (1 - wet) * clamp(t.mod['agri.droughtResistance'], 0, 0.7), 0.85) * (a.soilMoisture > 92 ? 0.8 : 1);
  const heat = clamp(1 - Math.max(0, temp - 33) * 0.045 - Math.max(0, 14 - temp) * 0.04, 0.3, 1);
  const labour = staffingFactor(v, v.labour.farmers * (1 + a.mechanisation / 160), Math.max(1, a.jobs));
  const inputs = 0.86 + 0.0042 * a.subsidyRate + 0.12 * saturate(t.eff.agri, 5000);
  const soil = Math.pow(a.soilHealth / 70, 0.5);
  const common = Math.min(1.15, labour * inputs * soil * (1 - 0.0062 * a.pestPressure) * (1 + t.mod['agri.yield']) * (0.94 + 0.0015 * v.tech.level));
  const field = common * moisture * heat;
  const covered = common * (0.55 + 0.45 * t.s.farmPower);
  t.s.fieldFactor = field;

  let growth = 0; let potential = 0; let harvest = 0;
  for (const b of t.buildings) {
    const fx = CATALOGUE[b.type].effects;
    const per = fx.crops ?? fx.protectedCrops;
    if (!per || b.status !== STATUS.OPERATIONAL) continue;
    const cf = capacityFactor(b);
    const g = fx.crops ? field : covered;
    potential += per;
    growth += per * cf * g;
    b.output = per * cf * g;
    b.vigour = b.stage > 0 ? toward(b.vigour, g, 1 / Math.max(1, b.stage * a.cropCycleDays)) : g;
    b.stage += (1 / a.cropCycleDays) * clamp(0.6 + 0.4 * g, 0.5, 1.1);
    b.pending = (b.pending ?? 0) + per * cf * g;
    if (b.stage >= 1) { harvest += b.pending; b.pending = 0; b.stage = 0; }
  }
  a.potentialYield = potential; a.cropGrowth = growth; a.yieldFactor = safeDiv(growth, potential);
  a.harvest = harvest;
  a.foodStock += harvest;

  // Storage losses rise when stores overflow or cold storage loses power.
  const over = Math.max(0, a.foodStock - a.storageCapacity);
  a.spoilage = Math.min(a.foodStock, a.foodStock * a.spoilageRate * (1 + (1 - t.s.farmPower) * 2) * (1 - clamp((cap.foodSaving ?? 0) * 0.35, 0, 0.5)) + over * 0.06);
  a.foodStock -= a.spoilage;

  a.foodNeed = v.pop.total * a.needPerPerson;
  // Traders restock to 12 days of cover; the treasury pays to hold the strategic reserve above that.
  const cover = safeDiv(a.foodStock, a.foodNeed, 0);
  const move = (v.trade.logisticsIndex / 60) * (1 - 0.75 * (v.intl.supplyDisruption / 100)) * (0.7 + 0.6 * (v.trade.openness / 100));
  const importPrice = 31 * (v.intl.worldFood / 100) * (1 + v.fin.importTariff / 100) * (1 + t.mod['trade.importCost']);
  const limit = Math.max(0, a.foodNeed * 1.25 * move);
  const traders = clamp((12 - cover) * a.foodNeed * 0.22, 0, limit);
  const boughtT = transfer(L, 'firms', 'external', traders * importPrice / (1 + v.fin.importTariff / 100), 'food_import') / Math.max(0.01, importPrice / (1 + v.fin.importTariff / 100));
  const state = clamp((a.reserveTargetDays - Math.max(cover, 12)) * a.foodNeed * 0.12, 0, Math.max(0, limit - boughtT));
  const statePrice = importPrice / (1 + v.fin.importTariff / 100);
  const boughtS = transfer(L, 'treasury', 'external', state * statePrice, 'food_reserve', null, 'agriculture') / Math.max(0.01, statePrice);
  a.foodImports = boughtT + boughtS;
  a.foodStock += a.foodImports;
  t.s.foodImportValue = a.foodImports * statePrice;
  transfer(L, 'firms', 'treasury', boughtT * statePrice * (v.fin.importTariff / 100), 'tariff');

  // Surplus above 85% of storage is sold outside.
  const surplus = Math.max(0, a.foodStock - Math.max(a.storageCapacity * 0.85, a.foodNeed * a.reserveTargetDays * 1.1));
  a.foodExports = Math.min(surplus * 0.2, a.foodNeed * 0.8 * move);
  a.foodStock -= a.foodExports;
  t.s.foodExportValue = transfer(L, 'external', 'firms', a.foodExports * a.farmGatePrice * 0.92 * (v.intl.worldFood / 100), 'food_export');

  a.selfSufficiency = safeDiv(growth, a.foodNeed) * 100;
  a.farmGatePrice = a.foodPrice * 0.74;
  v.econ.gvaAgriculture = growth * a.farmGatePrice * (1 - a.inputCostShare);
  // Farm inputs are bought outside; the subsidy shifts part of the bill to the treasury.
  const inputsBill = growth * a.farmGatePrice * a.inputCostShare * 0.6;
  const subsidy = transfer(L, 'treasury', 'firms', inputsBill * (a.subsidyRate / 100), 'subsidy', null, 'agriculture');
  transfer(L, 'firms', 'external', inputsBill, 'farm_inputs');
  t.s.firmCosts += inputsBill - subsidy;
  return c;
}
