// Problems a competent civil service would report. Plain thresholds on observable parameters; every
// controller receives the same list, so no town is better briefed than another.
import { formatINR } from '../core/util.js';

const W = (id, domain, level, test, text, params) => ({ id, domain, level, test, text, params });
const n = (x, d = 0) => x.toFixed(d);
const many = (x, one, more = `${one}s`) => `${n(x)} ${n(x) === '1' ? one : more}`;
const RULES = [
  W('runway', 'fin', (v) => (v.fin.runwayDays < 45 ? 3 : 2), (v) => v.fin.runwayDays < 120, (v) => `Treasury covers ${many(v.fin.runwayDays, 'day')} of running costs`, ['fin.treasury', 'fin.structuralBalance']),
  W('deficit', 'fin', () => 1, (v) => v.fin.structuralBalance < -40000, (v) => `Spending exceeds income by ${formatINR(-v.fin.structuralBalance)} a day`, ['fin.structuralBalance', 'fin.revenue', 'fin.expenditure']),
  W('debt', 'fin', () => 2, (v) => v.fin.debtToGdp > 28, (v) => `Debt at ${n(v.fin.debtToGdp)}% of GDP`, ['fin.debt', 'fin.debtToGdp', 'fin.interestRate']),
  W('compliance', 'fin', () => 1, (v) => v.fin.taxCompliance < 74, (v) => `Only ${n(v.fin.taxCompliance)}% of tax due is collected`, ['fin.taxCompliance']),
  W('inflation', 'econ', (v) => (v.econ.inflation > 14 ? 3 : 2), (v) => v.econ.inflation > 8 || v.econ.inflationMomentum > 18, (v) => `Prices up ${n(v.econ.inflation, 1)}% on a year ago, ${v.econ.inflationMomentum > v.econ.inflation + 2 ? 'and rising faster now' : v.econ.inflationMomentum < 0 ? 'but falling now' : v.econ.inflationMomentum < v.econ.inflation - 2 ? 'but rising more slowly now' : 'and still rising at that pace'}`, ['econ.inflation', 'econ.inflationMomentum']),
  W('confidence', 'econ', () => 1, (v) => v.econ.businessConfidence < 44, (v) => `Business confidence is low (${n(v.econ.businessConfidence)})`, ['econ.businessConfidence']),
  W('unemployment', 'labour', (v) => (v.labour.unemploymentRate > 18 ? 3 : 2), (v) => v.labour.unemploymentRate > 11.5, (v) => `Unemployment at ${n(v.labour.unemploymentRate, 1)}%`, ['labour.unemploymentRate', 'labour.vacancies']),
  W('skills', 'labour', () => 1, (v) => v.labour.skillShortage > 2, (v) => `${many(v.labour.skillShortage, 'skilled post')} cannot be filled`, ['labour.skillShortage', 'labour.skilled']),
  W('labour_unrest', 'labour', () => 2, (v) => v.labour.unrest > 38, (v) => `Labour unrest at ${n(v.labour.unrest)}`, ['labour.unrest', 'labour.realWage']),
  W('food', 'agri', (v) => (v.agri.foodCover < 4 || v.agri.foodSecurity < 40 ? 3 : 2), (v) => v.agri.foodCover < 8 || v.agri.foodSecurity < 58, (v) => `${n(v.agri.foodCover, 1)} days of food in store, food security ${n(v.agri.foodSecurity)}`, ['agri.foodCover', 'agri.foodSecurity', 'agri.foodPrice']),
  W('crops', 'agri', () => 1, (v) => v.agri.yieldFactor < 0.58, (v) => `Crops growing at ${n(v.agri.yieldFactor * 100)}% of potential`, ['agri.yieldFactor', 'agri.soilMoisture', 'agri.pestPressure']),
  W('power', 'energy', (v) => (v.energy.reliability < 90 ? 3 : 2), (v) => v.energy.reliability < 96 || v.energy.reserveMargin < 2, (v) => `Power: ${n(v.energy.reliability)}% of demand met, reserve margin ${n(v.energy.reserveMargin)}%`, ['energy.reliability', 'energy.reserveMargin', 'energy.demand']),
  W('water', 'water', (v) => (v.water.supplyRatio < 0.85 ? 3 : 2), (v) => v.water.supplyRatio < 0.96 || v.water.reservoirLevel < 28, (v) => `Reservoir at ${n(v.water.reservoirLevel)}%, ${n(v.water.supplyRatio * 100)}% of demand met`, ['water.reservoirLevel', 'water.supplyRatio']),
  W('health_access', 'health', (v) => (v.health.access < 38 ? 3 : 2), (v) => v.health.access < 58, (v) => `${many(v.health.untreated, 'patient a day goes', 'patients a day go')} untreated; ${n(v.health.medicineStock)} days of medicine`, ['health.access', 'health.staffing', 'health.medicineStock']),
  W('epidemic', 'health', (v) => (v.health.infected / v.pop.total > 0.05 ? 3 : 2), (v) => v.health.infected / v.pop.total > 0.015, (v) => `${many(v.health.infected, 'person is', 'people are')} infected, reproduction number ${n(v.health.reproduction, 2)}`, ['health.infected', 'health.reproduction']),
  W('schools', 'edu', () => 1, (v) => v.edu.pupils > v.edu.capacity * 1.05 || v.edu.teacherGap > 20, (v) => `${n(v.edu.pupils)} pupils for ${n(v.edu.capacity)} places, teacher gap ${n(v.edu.teacherGap)}%`, ['edu.capacity', 'edu.pupils', 'edu.teacherGap']),
  W('homes', 'housing', (v) => (v.housing.homeless > 5 ? 3 : 1), (v) => v.housing.vacancyRate < 2 || v.housing.homeless > 0, (v) => (v.housing.homeless > 0 ? `${many(v.housing.homeless, 'household has no home', 'households have no home')}` : `Only ${many(v.housing.vacant, 'home is', 'homes are')} vacant`), ['housing.vacancyRate', 'housing.homeless', 'housing.rent']),
  W('damage', 'infra', (v) => (v.infra.damaged > 4 ? 3 : 2), (v) => v.infra.damaged > 0 || v.disaster.unrepaired > 400000, (v) => `${many(v.infra.damaged, 'building')} out of service; ${formatINR(v.disaster.unrepaired)} of repairs outstanding`, ['infra.damaged', 'disaster.unrepaired']),
  W('upkeep', 'infra', () => 1, (v) => v.infra.condition < 66 || v.infra.backlog > 300000, (v) => `Public buildings at ${n(v.infra.condition)}% condition`, ['infra.condition', 'infra.backlog']),
  W('roads', 'transport', () => 1, (v) => v.transport.congestion > 45 || v.transport.roadCondition < 52, (v) => `Congestion ${n(v.transport.congestion)}, road condition ${n(v.transport.roadCondition)}`, ['transport.congestion', 'transport.roadCondition']),
  W('freight', 'trade', () => 1, (v) => v.trade.logisticsIndex < 46, (v) => `Logistics index ${n(v.trade.logisticsIndex)}`, ['trade.logisticsIndex', 'transport.freightCapacity', 'transport.freightDemand']),
  W('shops', 'trade', () => 1, (v) => v.trade.capacityUse > 104, (v) => `Services at ${n(v.trade.capacityUse)}% of capacity`, ['trade.capacityUse']),
  W('pollution', 'env', () => 1, (v) => v.env.pollution > 38 || v.env.wasteTreated < 45, (v) => `Pollution ${n(v.env.pollution)}, ${n(v.env.wasteTreated)}% of waste treated`, ['env.pollution', 'env.wasteTreated']),
  W('crime', 'gov', () => 2, (v) => v.gov.crimeRate > 48, (v) => `Crime at ${n(v.gov.crimeRate)} per 1,000 a year`, ['gov.crimeRate', 'gov.policeCoverage']),
  W('admin', 'gov', () => 1, (v) => v.gov.adminEfficiency < 45, (v) => `Administrative efficiency ${n(v.gov.adminEfficiency)}; ${v.labour.admin} staff for a load of ${n(v.gov.adminNeed)}`, ['gov.adminEfficiency', 'gov.adminNeed']),
  W('corruption', 'gov', () => 1, (v) => v.gov.corruption > 44, (v) => `Corruption index ${n(v.gov.corruption)}`, ['gov.corruption', 'gov.auditIntensity']),
  W('approval', 'gov', (v) => (v.gov.approval < 30 ? 3 : 2), (v) => v.gov.approval < 42 || v.gov.unrest > 34, (v) => `Approval ${n(v.gov.approval)}, unrest ${n(v.gov.unrest)}`, ['gov.approval', 'gov.unrest', 'gov.stability']),
  W('courts', 'gov', () => 1, (v) => v.gov.resolutionDays > 90, (v) => `Court cases take ${n(v.gov.resolutionDays)} days`, ['gov.caseBacklog', 'gov.resolutionDays', 'gov.judges']),
  W('poverty', 'social', () => 2, (v) => v.social.povertyRate > 23, (v) => `Poverty at ${n(v.social.povertyRate, 1)}%`, ['social.povertyRate', 'social.gini']),
];
const LEVEL = ['', 'watch', 'serious', 'critical'];

export function warnings(v) {
  return RULES.filter((r) => r.test(v)).map((r) => { const k = r.level(v); return { id: r.id, domain: r.domain, level: k, severity: LEVEL[k], text: r.text(v), params: r.params }; }).sort((a, b) => b.level - a.level);
}
/** One line for a town card. */
export function mainChallenge(v, crises = []) {
  if (crises.length) { const c = [...crises].sort((a, b) => b.severity - a.severity)[0]; return { text: c.name, detail: c.causes?.[0] ?? '', level: 3 }; }
  const w = warnings(v)[0]; return w ? { text: w.text, detail: '', level: w.level } : { text: 'No urgent problem', detail: '', level: 0 };
}
