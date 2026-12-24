import { clamp, saturate, toward, safeDiv } from '../core/util.js';
import { transfer } from '../core/ledger.js';
import { staffingFactor } from './labour.js';

/** Economy-wide productivity: Cobb-Douglas in four foundations, 100 at founding conditions. */
export function stepProductivity(c) {
  const { v } = c; const e = v.econ;
  const ratio = (x, ref) => Math.max(0.05, x / ref);
  e.tfp = 100 * Math.pow(ratio(v.infra.index, 60), e.infraElasticity) * Math.pow(ratio(v.labour.skilledShare, 26), e.skillElasticity) * Math.pow(ratio(v.health.index, 58), e.healthElasticity) * Math.pow(ratio(v.tech.level, 40), e.techElasticity);
  return c;
}

export function stepIndustry(c) {
  const { t, v } = c;
  const i = v.ind; const cap = t.cap; const L = t.ledger;
  i.programmeSpend = t.spend.ind;
  i.capacity = cap.goods ?? 0;
  i.jobs = cap.jobs.industry;
  i.automation = toward(i.automation, clamp(4 + 0.34 * v.tech.level + 24 * saturate(t.eff.ind, 9000), 0, 90), 0.008);
  i.equipment = clamp(i.equipment - 0.03 + 0.045 * (v.econ.businessConfidence / 58) * clamp(v.fin.firmCash / 1.2e7, 0, 1.4) * ((100 - i.equipment) / 26), 10, 100);
  i.defects = clamp(9 - 0.09 * v.labour.skilledShare - 0.05 * v.tech.level - 2 * saturate(t.eff.ind, 6000) + (100 - i.equipment) * 0.03, 0.5, 40);

  // Raw materials arrive as fast as logistics allow.
  const arriving = clamp((20 + 0.1 * (cap.materials ?? 0) - i.materialStock) * 0.25, 0, 2.2) * (v.trade.logisticsIndex / 60) * (1 - 0.9 * (v.intl.supplyDisruption / 100));
  const full = i.capacity * (v.econ.tfp / 100) * (1 + t.mod['ind.productivity']) * (1 + i.automation / 500) * (0.75 + 0.25 * (i.equipment / 74)) * (0.96 + 0.08 * saturate(t.eff.ind, 5000));
  const labour = staffingFactor(v, v.labour.industrial * (1 + i.automation / 300), Math.max(1, i.jobs));
  const supply = Math.min(full * labour * Math.pow(v.energy.industryRatio, 0.95) * Math.pow(v.water.supplyRatio, 0.35), t.s.plannedOutput * 1.05);
  const byMaterials = clamp(i.materialStock / 3, 0, 1);
  i.output = supply * byMaterials * (1 - i.defects / 100);
  i.materialStock = clamp(i.materialStock + arriving - (i.capacity > 0 ? (supply * byMaterials) / Math.max(1, i.capacity) : 0), 0, 90);
  i.goodsStock += i.output;
  i.utilisation = safeDiv(supply * byMaterials, i.capacity) * 100;

  const unitMaterial = i.materialPerUnit * (v.intl.worldMaterials / 100) * (1 + t.mod['trade.importCost']);
  i.materialCost = supply * byMaterials * unitMaterial;
  transfer(L, 'firms', 'external', i.materialCost, 'raw_materials');
  t.s.firmCosts += i.materialCost;
  const wage = safeDiv(v.labour.industrial * 640 * (v.labour.wageIndex / 100), Math.max(1, i.output));
  i.unitCost = toward(i.unitCost || 480, unitMaterial + clamp(wage, 0, 900) + i.energyPerUnit * v.energy.tariff, 0.1);
  v.econ.gvaIndustry = Math.max(0, i.output * i.goodsPrice - i.materialCost - v.energy.demandIndustry * v.energy.industryRatio * v.energy.tariff);
  i.accidentRisk = clamp(9 * Math.exp((55 - v.labour.safety) / 38) * Math.exp((74 - i.equipment) / 60) * (0.5 + i.utilisation / 150) * Math.sqrt(Math.max(0, i.jobs) / 100), 0, 100);

  // Exports: constant-elasticity demand, limited by stock on hand and freight.
  const relative = i.goodsPrice / (640 * (v.intl.worldGoods / 100));
  v.trade.exportDemand = v.trade.exportBase * Math.pow(Math.max(0.3, relative), v.trade.exportElasticity) * (v.intl.worldDemand / 100) * (v.intl.tradeAccess / 100) * (0.55 + 0.9 * (v.trade.openness / 110)) * (1 + v.trade.exportSupport / 45 + 0.16 * saturate(t.eff.trade, 6000)) * (1 + t.mod['trade.export']) * Math.pow(Math.max(0.1, v.trade.logisticsIndex / 60), 0.5);
  const keep = i.capacity * 1.5;
  i.goodsExported = Math.min(v.trade.exportDemand * (1 - 0.6 * (v.intl.supplyDisruption / 100)), Math.max(0, i.goodsStock - keep) * 0.5);
  i.goodsStock -= i.goodsExported;
  i.exportRevenue = transfer(L, 'external', 'firms', i.goodsExported * i.goodsPrice, 'goods_export');
  const support = transfer(L, 'treasury', 'firms', i.exportRevenue * (v.trade.exportSupport / 100), 'subsidy', null, 'commerce');
  t.s.firmRevenue += i.exportRevenue + support + t.s.foodExportValue;

  // Plan tomorrow: expected sales plus a correction toward eight days of stock.
  const sales = v.trade.exportDemand + i.goodsSold;
  const targetStock = sales * 8;
  t.s.plannedOutput = clamp(toward(t.s.plannedOutput, sales + (targetStock - i.goodsStock) * 0.06, 0.15), i.capacity * 0.08, Math.max(1, full));
  return c;
}
