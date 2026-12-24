import { CATALOGUE, STATUS } from '../world/catalogue.js';
import { addBuilding, layRoad, setStatus } from '../world/buildings.js';
import { findSite } from '../world/siting.js';
import { clamp, safeDiv, saturate } from '../core/util.js';
import { transfer } from '../core/ledger.js';

const VALUE_ADDED = 0.4;
/** Share of crews that private builders can always hire. They pay wages too, so the state cannot employ every builder. */
export const PRIVATE_CREWS = 0.35;

/** Price of building something today, before corruption and overruns. */
export const quote = (v, cost, mods) => cost * (1 + v.infra.materialShare * (v.infra.materialsIndex / 100 - 1) + (1 - v.infra.materialShare) * (v.labour.wageIndex / 100 - 1)) * (1 + (mods?.['construction.cost'] ?? 0));

/**
 * Advance every project by the crews, materials and money available.
 * Public work is paid from the treasury as it is done; unpaid work does not progress.
 */
export function stepConstruction(c) {
  const { t, v, day, log } = c;
  const L = t.ledger; const inf = v.infra; const s = t.s;
  const active = t.buildings.filter((b) => b.status === STATUS.APPROVED || b.status === STATUS.BUILDING);
  const damaged = t.buildings.filter((b) => b.repairOrdered);
  let crew = Math.max(0, Math.round((v.labour.construction - 8) * (1 - v.labour.sickLeave / 100)));
  const wet = v.env.rainfall > 12 ? 0.55 : v.env.rainfall > 4 ? 0.85 : 1;
  const speed = wet * (0.86 + 0.24 * (v.gov.adminEfficiency / 100)) * (1 + 0.12 * saturate(t.eff.infra, 14000)) * (1 + t.mod['construction.speed']) * (1 - 0.45 * (v.intl.supplyDisruption / 100)) * (0.9 + 0.1 * (v.econ.tfp / 100));
  const mobilise = Math.round(2 + 6 * (1 - v.gov.adminEfficiency / 100));

  let work = 0; let publicPaid = 0; let privatePaid = 0; let demand = 0; let deployed = 0; let overrun = 0; let planned = 0; let leak = 0;
  s.importedMaterials = 0;
  const settle = (payer, value, fn, ref, category) => {
    const waste = payer === 'treasury' ? s.leakShare * 0.55 : 0;
    const bill = value * (1 + waste);
    if (payer === 'treasury') {
      const paid = transfer(L, 'treasury', 'firms', bill, category, ref, fn);
      leak += paid * (waste / (1 + waste));
      s.firmRevenue += paid;
      publicPaid += paid;
      return paid / (1 + waste);
    }
    privatePaid += value;
    return value;
  };
  const materialsOut = (value) => { const m = transfer(L, 'firms', 'external', value * inf.materialShare * inf.importedMaterialShare, 'building_materials'); s.importedMaterials += m; s.firmCosts += m; };

  // Repairs first, then road works, then buildings in order of priority.
  for (const b of damaged) {
    const today = Math.min(b.repairDue, Math.max(4000, CATALOGUE[b.type].cost * 0.025), crew * 2600) * speed;
    if (today <= 0) continue;
    const need = Math.ceil(today / 2600); crew = Math.max(0, crew - need); deployed += need; demand += need;
    const done = settle(b.owner === 'public' || b.repairOrdered === 'public' ? 'treasury' : 'firms', today, CATALOGUE[b.type].fn, `b${b.id}`, 'repair');
    materialsOut(done);
    b.repairDue = Math.max(0, b.repairDue - done); b.repairPaid += done; work += done;
    v.disaster.unrepaired = Math.max(0, v.disaster.unrepaired - done);
    if (b.repairDue < 1) { b.repairDue = 0; b.repairOrdered = null; b.condition = Math.max(b.condition, 82); setStatus(t, b, STATUS.OPERATIONAL, day, 'Repaired'); }
  }
  for (const w of t.works) {
    const left = 1 - w.progress;
    const full = w.labourDays / w.days; demand += Math.ceil(full);
    const n = Math.min(crew, Math.ceil(full)); crew -= n; deployed += n;
    const dp = Math.min(left, (n * speed) / w.labourDays, 1 / w.days);
    const value = quote(v, w.cost, t.mod) * dp;
    const done = value > 0 ? settle('treasury', value, 'transport', w.id, 'construction') : 0;
    materialsOut(done); work += done; w.paid += done; w.progress += value > 0 ? dp * (done / value) : 0;
    const due = Math.floor(w.tiles * w.progress + 1e-6);
    if (due > w.laid) w.laid += layRoad(t, due - w.laid, day, w.id);
    if (w.progress >= 0.9999) { w.done = true; inf.completed += 1; log('construction', `Road extension finished: ${w.laid} tiles`, { decision: w.decision, cause: w.cause }, 1); }
  }
  t.works = t.works.filter((w) => !w.done);

  const bestCrew = (b) => { const def = CATALOGUE[b.type]; return Math.max(1, Math.ceil((def.labourDays / def.days) * 1.15)); };
  const ready = (b) => b.status === STATUS.BUILDING || day - b.orderedDay >= mobilise;
  let held = Math.min(Math.round(crew * PRIVATE_CREWS), active.reduce((s, b) => s + (b.owner !== 'public' && ready(b) ? bestCrew(b) : 0), 0));
  // Public work first, by priority; private work then takes the held crews and any left over.
  active.sort((a, b) => (b.owner === 'public') - (a.owner === 'public') || (b.priority ?? 1) - (a.priority ?? 1) || a.id - b.id);
  let late = 0; let lateN = 0;
  for (const b of active) {
    const def = CATALOGUE[b.type];
    if (b.status === STATUS.APPROVED) {
      if (!ready(b)) continue;
      b.startedDay = day; setStatus(t, b, STATUS.BUILDING, day);
    }
    const best = bestCrew(b);
    demand += best;
    if (b.owner !== 'public') held = 0;
    const n = Math.min(crew - held, best); crew -= n; deployed += n; b.crew = n;
    if (n === 0) { late += 100; lateN += 1; continue; }
    const dp = Math.min(1 - b.progress, (n * speed) / def.labourDays, 1.15 / def.days);
    const value = quote(v, b.cost, t.mod) * dp;
    const done = settle(b.owner === 'public' ? 'treasury' : 'firms', value, def.fn, `b${b.id}`, 'construction');
    const share = value > 0 ? done / value : 0;
    materialsOut(done);
    if (b.owner !== 'public' && v.ind.incentiveRate > 0) {
      const aid = transfer(L, 'treasury', 'firms', done * (v.ind.incentiveRate / 100), 'subsidy', `b${b.id}`, 'industry');
      s.firmRevenue += aid;
    }
    work += done; b.paid += done; b.progress += dp * share; b.labourDone += n;
    overrun += done; planned += b.cost * dp * share;
    const expected = clamp((day - b.startedDay + 1) / def.days, 0, 1);
    late += Math.max(0, safeDiv(expected, Math.max(0.02, b.progress), 1) - 1) * 100; lateN += 1;
    if (b.progress >= 0.9999) {
      b.progress = 1; b.completedDay = day; b.crew = 0; b.condition = 100;
      setStatus(t, b, STATUS.OPERATIONAL, day, 'Completed');
      inf.completed += 1;
      if (def.effects.homes) v.housing.unitsCompleted += def.effects.homes;
      if (def.staff) for (const k in def.staff) t.staff[k] = (t.staff[k] ?? 0) + def.staff[k];
      if (b.owner === 'public' && !def.staff && ['power_station', 'water_works', 'waste_treatment', 'railway', 'solar_farm', 'wind_farm'].includes(b.type)) t.staff.engineers += 2;
      log('construction', `${def.name} opened`, { building: b.id, decision: b.cause?.decision ?? null, origin: b.origin }, 1);
    }
  }
  inf.workDone = work; inf.crew = deployed; inf.crewDemand = demand;
  inf.activeProjects = active.filter((b) => b.progress < 1).length + t.works.length;
  inf.projectDelay = lateN ? Math.min(400, late / lateN) : 0;
  inf.costOverrun = planned > 0 ? (overrun / planned - 1) * 100 + s.leakShare * 55 : 0;
  // Labour and builders' margin. The rest is materials, plant hire and outside services.
  v.econ.gvaConstruction = work * VALUE_ADDED;
  v.econ.publicInvestment = publicPaid; v.econ.privateInvestment = privatePaid;
  s.capitalLeak = leak;
  return c;
}

const PRIVATE_RULES = [
  // [type, wanted(v, t), reason]
  ['small_house', (v) => (v.housing.vacancyRate < 5.5 ? 1.1 : 0), (v) => `Home vacancy at ${v.housing.vacancyRate.toFixed(1)}%`],
  ['apartment', (v) => (v.housing.vacancyRate < 3.5 && v.housing.rent > 160 ? 0.8 : 0), (v) => `Home vacancy at ${v.housing.vacancyRate.toFixed(1)}%`],
  ['shop', (v) => (v.trade.capacityUse > 97 ? 0.9 : 0), (v) => `Shops at ${v.trade.capacityUse.toFixed(0)}% of capacity`],
  ['market', (v) => (v.trade.capacityUse > 106 ? 0.5 : 0), (v) => `Shops at ${v.trade.capacityUse.toFixed(0)}% of capacity`],
  ['office', (v) => (v.trade.capacityUse > 102 && v.econ.businessConfidence > 62 ? 0.5 : 0), (v) => `Business confidence at ${v.econ.businessConfidence.toFixed(0)}`],
  ['processing_facility', (v, t) => (t.s.plannedOutput > v.ind.capacity * 0.96 && v.econ.businessConfidence > 56 ? 0.6 : 0), () => 'Factory orders exceed capacity'],
  ['factory', (v, t) => (t.s.plannedOutput > v.ind.capacity * 1.0 && v.econ.businessConfidence > 63 ? 0.25 : 0), () => 'Factory orders exceed capacity'],
  ['crop_field', (v) => (v.agri.foodPrice / (v.econ.cpi / 100) > 49 ? 0.6 : 0), (v) => `Food price at INR ${v.agri.foodPrice.toFixed(0)}/kg`],
  ['warehouse', (v) => (v.transport.freightDemand > v.transport.freightCapacity * 0.97 ? 0.5 : 0), () => 'Freight demand exceeds capacity'],
];

/** Firms launch projects when demand, confidence, cash, credit and permits allow. */
export function stepPrivateInvestment(c) {
  const { t, v, u, day, log } = c;
  const f = v.fin;
  const pipeline = t.buildings.filter((b) => b.owner === 'private' && b.status !== STATUS.OPERATIONAL && b.status !== STATUS.DAMAGED);
  if (pipeline.length >= 4) return c;
  const large = pipeline.some((b) => b.cost > 4500000);
  const climate = v.econ.investmentPropensity * (v.housing.permitOpenness / 50) * Math.pow(v.econ.businessConfidence / 58, 2) * Math.pow(10 / f.creditRate, 0.9) * (1 + v.ind.incentiveRate / 22) * (0.4 + 0.6 * (v.intl.investorAppetite / 100)) * (1 + t.mod['invest.private']);
  for (let i = 0; i < PRIVATE_RULES.length; i++) {
    const [type, wanted, why] = PRIVATE_RULES[i];
    const w = wanted(v, t);
    if (w <= 0 || pipeline.some((b) => b.type === type && b.type !== 'small_house')) continue;
    if (u(`private-${type}`) > climate * w) continue;
    const def = CATALOGUE[type];
    if (large && def.cost > 4500000) continue;
    const cost = quote(v, def.cost, t.mod);
    if (f.firmCash < cost * 0.4 + t.s.wageBill * 14) continue;
    const site = findSite(t.map, type);
    if (!site) continue;
    const reason = why(v);
    const b = addBuilding(t, type, site, { origin: 'private', owner: 'private', day, cause: { kind: 'private_investment', text: `Private investors responded to demand. ${reason}.` } });
    const loan = transfer(t.ledger, 'external', 'firms', cost * 0.55, 'bank_loan', `b${b.id}`);
    f.privateDebt += loan;
    log('construction', `Private project approved: ${def.name}`, { building: b.id, reason }, 0);
    break;
  }
  return c;
}
