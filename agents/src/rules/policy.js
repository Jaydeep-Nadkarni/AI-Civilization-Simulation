import { CATALOGUE, lawTitle } from '@fourtowns/engine';
import { RULE_DEFAULTS } from './config.js';

// The baseline controller: ordered rules over the same snapshot the models are briefed from.
// Every rule that fires is logged with the figures that made it fire, whether or not it could act.

const n = (x, d = 0) => Number(x).toFixed(d);
const R = (id, cooldown, test, act) => ({ id, cooldown, test, act });

/** Plans within one decision: tracks money already used and refuses what cannot be finished in time. */
class Plan {
  constructor(s, k) {
    this.s = s; this.k = k; this.actions = []; this.forecast = [];
    const late = s.daysLeft < 90; this.free = s.funds.free - Math.max(0, k.reserve - s.funds.floor) - (late ? 0 : k.crisisReserve);
    this.projects = s.projects.filter((p) => p.owner === 'public').length; this.budget = Math.max(0, this.free) * (late ? 0.5 : k.spendShare);
    this.coming = {}; for (const p of s.projects) this.coming[p.type] = (this.coming[p.type] ?? 0) + 1;
  }
  add(type, fields, reason) { if (this.actions.length >= 12) return false; this.actions.push({ type, ...fields, reason }); return true; }
  /** Capacity already on its way from projects under construction. */
  pipeline(effect) { return Object.entries(this.coming).reduce((a, [t, c]) => a + (CATALOGUE[t].effects[effect] ?? 0) * c, 0); }
  build(type, count, reason, { urgent = false, forecast = null } = {}) {
    const def = CATALOGUE[type]; const price = this.s.prices[type]; const have = (this.s.buildings[type] ?? 0) + (this.coming[type] ?? 0);
    if (this.s.daysLeft < def.days + this.k.finishMargin) return 'too late in the run to pay back';
    if (!urgent && tight(this.s, this.k)) return 'held: running costs exceed income';
    if (def.max && have >= def.max) return 'limit reached';
    if (this.projects >= this.k.maxProjects + (urgent ? 2 : 0)) return 'project limit';
    if (!urgent && this.projects > 1 && this.s.v.infra.crewDemand > this.s.v.infra.crew * this.k.crewStretch + 4) return 'building crews are fully stretched';
    let c = count; const purse = urgent ? Math.max(0, this.s.funds.free - this.k.reserve * 0.4) : Math.min(this.budget, Math.max(0, this.free));
    while (c > 0 && c * price > purse) c -= 1;
    if (!c) return 'held: reserve comes first';
    if (!this.add('build', { building: type, count: c, priority: urgent ? 3 : 2 }, reason)) return 'action limit';
    this.projects += c; this.free -= c * price; this.budget -= c * price; this.coming[type] = (this.coming[type] ?? 0) + c;
    for (const [job, x] of Object.entries(def.staff ?? {})) this.staff(job, (this.staffed?.[job] ?? this.s.staff[job]) + x * c, `Staff for the new ${def.name.toLowerCase()}`);
    if (forecast) this.forecast.push(forecast);
    return null;
  }
  staff(job, count, reason) { this.staffed ??= {}; this.staffed[job] = count; const old = this.actions.find((a) => a.type === 'set_staffing' && a.job === job); if (old) { old.count = count; return true; } return this.add('set_staffing', { job, count }, reason); }
  budgetTo(fn, perDay, reason) { const now = this.s.budgets[fn]; if (perDay > now && tight(this.s, this.k) && fn !== 'health') return 'held: running costs exceed income'; const y = Math.round(perDay / 100) * 100; if (Math.abs(y - now) < Math.max(200, now * 0.08)) return 'already close'; return this.add('set_budget', { function: fn, per_day: y }, reason) ? null : 'action limit'; }
  policy(policy, value, reason) { return this.add('set_policy', { policy, value }, reason) ? null : 'action limit'; }
}
/** Days until the running deficit empties the treasury. */
const cashDays = (s) => (s.v.fin.structuralBalance < 0 ? s.funds.treasury / -s.v.fin.structuralBalance : Infinity);
const tight = (s, k) => cashDays(s) < Math.min(s.daysLeft, k.cashDays);
const CUTTABLE = (s) => Object.entries(s.budgets).filter(([fn, x]) => x > 1200 && !['health', 'water', 'energy'].includes(fn)).sort((a, b) => b[1] - a[1]);
const lever = (s, param) => { const q = s.pending.filter((x) => x.param === param).at(-1); if (q) return q.value; const [d, x] = param.split('.'); return s.v[d][x]; };
const change = (s, id, days) => { const xs = s.trend[id]; return xs?.length > days ? xs.at(-1) - xs.at(-1 - days) : 0; };

export const RULES = [
  // 1. Keep what exists running
  R('repair_damage', 0, (v, k, s) => { const d = s.damaged.filter((x) => x.owner === 'public' && !x.ordered); return d.length && `${d.length} public buildings damaged, repairs INR ${n(d.reduce((a, x) => a + x.due, 0))}`; }, (p) => { p.add('repair', { target: 'all' }, 'Restore damaged public buildings'); }),
  R('crisis_relief', 6, (v, k, s) => { const c = s.crises.find((x) => x.severity - x.relief * x.severity > 0.2 && x.relief < 0.6 && !['corruption_scandal'].includes(x.kind)); return c && { why: `${c.name}, severity ${n(c.severity, 2)}`, c }; }, (p, m) => { const amount = Math.round(Math.min(1200000, 220000 + 900000 * m.c.severity) * Math.min(1, Math.max(0.15, p.s.funds.free / 20000000))); if (p.s.funds.treasury < amount * 6) return 'treasury too low'; p.add('emergency_response', { crisis_id: m.c.id, amount }, `Relief for ${m.c.name.toLowerCase()}`); }),
  R('epidemic', 20, (v) => v.health.infected / v.pop.total > 0.012 && `${n(v.health.infected)} infected, reproduction ${n(v.health.reproduction, 2)}`, (p) => { p.add('allocate_budget', { function: 'health', amount: 300000 }, 'Outbreak response'); if (lever(p.s, 'health.preventiveShare') < 55) p.policy('preventive_health_share', 55, 'Vaccination and prevention during the outbreak'); p.forecast.push({ metric: 'health.infected', direction: 'down', days: 45 }); }),
  R('epidemic_over', 30, (v, k, s) => v.health.infected / v.pop.total < 0.004 && lever(s, 'health.preventiveShare') > 45 && 'Outbreak has passed', (p) => { p.policy('preventive_health_share', 38, 'Return to normal balance of care'); }),
  // 2. Money
  R('deficit', 21, (v, k, s) => (v.fin.structuralBalance < -k.deficitTolerance || tight(s, k)) && `Running balance INR ${n(v.fin.structuralBalance)} a day`, (p) => {
    const { s } = p; const v = s.v; const extra = cashDays(s) < 240 ? p.k.crisisTaxExtra : 0; const k = { ...p.k, consumptionTaxMax: p.k.consumptionTaxMax + extra, incomeTaxMax: p.k.incomeTaxMax + extra, businessTaxMax: p.k.businessTaxMax + extra }; const inc = lever(s, 'fin.incomeTaxRate'); const con = lever(s, 'fin.consumptionTaxRate'); const bus = lever(s, 'fin.businessTaxRate');
    if (con < k.consumptionTaxMax && v.econ.inflation < 7) p.add('adjust_tax', { tax: 'consumption', rate: Math.min(k.consumptionTaxMax, con + 1.5) }, 'Close part of the running deficit'); else if (inc < k.incomeTaxMax) p.add('adjust_tax', { tax: 'income', rate: Math.min(k.incomeTaxMax, inc + 1.5) }, 'Close part of the running deficit'); else if (bus < k.businessTaxMax) p.add('adjust_tax', { tax: 'business', rate: Math.min(k.businessTaxMax, bus + 2) }, 'Close part of the running deficit'); else return 'taxes at their set maximum';
    p.forecast.push({ metric: 'fin.structuralBalance', direction: 'up', days: 21 });
  }),
  R('restraint', 21, (v, k, s) => tight(s, k) && `Cash covers the running deficit for ${n(cashDays(s))} days`, (p) => {
    const cut = cashDays(p.s) < 200 ? 0.75 : 0.87; const list = CUTTABLE(p.s).slice(0, 4); if (!list.length) return 'budgets already at their floor';
    for (const [fn, x] of list) p.budgetTo(fn, Math.max(1000, x * cut), 'Bring running costs back within income');
    p.forecast.push({ metric: 'fin.structuralBalance', direction: 'up', days: 30 });
  }),
  R('surplus', 28, (v, k, s) => v.fin.structuralBalance > 12000 && s.funds.free > 40000000 && `Surplus of INR ${n(v.fin.structuralBalance)} a day`, (p) => { const inc = lever(p.s, 'fin.incomeTaxRate'); if (inc > 8) p.add('adjust_tax', { tax: 'income', rate: inc - 1.5 }, 'Return part of the surplus to households'); }),
  R('repay_debt', 14, (v, k, s) => v.fin.debt > 0 && s.funds.free > k.reserve * 1.5 && `Debt of INR ${n(v.fin.debt)} with spare cash`, (p) => { p.add('repay_debt', { amount: Math.min(p.s.v.fin.debt, p.s.funds.free - p.k.reserve) }, 'Clear costly debt'); }),
  R('cash_shortage', 30, (v, k, s) => v.fin.runwayDays < 60 && s.funds.treasury < 8000000 && v.fin.debtToGdp < k.debtLimitPct && `Cash for ${n(v.fin.runwayDays)} days`, (p) => { p.add('borrow', { amount: Math.max(100000, Math.min(p.s.v.fin.debtCeiling, 8000000)), term_days: 365 }, 'Bridge a cash shortage'); }),
  // 3. Essential services
  R('health_access', 25, (v, k) => v.health.access < k.healthAccess && `Health access ${n(v.health.access)}, ${n(v.health.untreated)} untreated a day`, (p) => { const { v } = p.s; const short = v.health.patients - v.health.beds - p.pipeline('beds'); if (v.health.staffing < 92) { p.staff('nurses', p.s.staff.nurses + 1, 'Clinic is short of staff'); } if (short > 0) return p.build('clinic', short > 40 ? 2 : 1, 'More patients than treatment capacity', { urgent: true, forecast: { metric: 'health.access', direction: 'up', days: 70 } }); }),
  R('medicine', 21, (v, k) => v.health.medicineStock < k.medicineDays && `${n(v.health.medicineStock)} days of medicine`, (p) => p.budgetTo('health', Math.min(11000, p.s.budgets.health + 1800), 'Rebuild medicine stock')),
  R('school_places', 60, (v, k, s) => v.edu.pupils > v.edu.capacity * k.pupilLoad && `${n(v.edu.pupils)} pupils for ${n(v.edu.capacity)} places`, (p) => (p.pipeline('pupils') ? 'school already under way' : p.build('school', 1, 'Too few school places', { forecast: { metric: 'edu.index', direction: 'up', days: 110 } }))),
  R('food', 30, (v, k) => (v.agri.foodCover < k.foodCover || v.agri.foodSecurity < k.foodSecurity) && `${n(v.agri.foodCover, 1)} days of food, security ${n(v.agri.foodSecurity)}`, (p) => { if (lever(p.s, 'agri.reserveTargetDays') < 25) p.policy('food_reserve_days', 25, 'Hold a larger food reserve'); p.budgetTo('agriculture', Math.min(6500, p.s.budgets.agriculture + 1500), 'Support growers'); if (p.s.v.agri.yieldFactor < 0.62) return p.build('irrigation_system', 1, 'Crops are short of water'); return p.build('greenhouse', 1, 'Protected food production'); }),
  R('power', 30, (v, k) => (v.energy.reserveMargin < k.reserveMargin || v.energy.reliability < 97) && `Reserve margin ${n(v.energy.reserveMargin)}%, reliability ${n(v.energy.reliability)}%`, (p) => { const coming = p.pipeline('solar') + p.pipeline('wind') + p.pipeline('gridImport'); if (coming > 2500) return 'capacity already under way'; if (p.s.v.energy.reliability < 90) p.policy('energy_conservation', 25, 'Cut demand until supply recovers'); return p.build((p.s.buildings.solar_farm ?? 0) > (p.s.buildings.wind_farm ?? 0) ? 'wind_farm' : 'solar_farm', 1, 'Too little spare generating capacity', { urgent: p.s.v.energy.reliability < 95, forecast: { metric: 'energy.reserveMargin', direction: 'up', days: 75 } }); }),
  R('power_normal', 30, (v, k, s) => lever(s, 'energy.conservation') > 0 && v.energy.reliability > 98 && v.energy.reserveMargin > 6 && 'Power supply has recovered', (p) => { p.policy('energy_conservation', 0, 'Lift conservation orders'); }),
  R('water', 25, (v, k) => (v.water.supplyRatio < 0.97 || v.water.reservoirLevel < k.reservoirLevel) && `Reservoir ${n(v.water.reservoirLevel)}%, supply ${n(v.water.supplyRatio * 100)}%`, (p) => { const v = p.s.v; if (v.water.reservoirLevel < 22 && lever(p.s, 'water.rationing') < 20) p.policy('water_rationing', 20, 'Stretch the remaining water'); if (v.water.supplyRatio < 0.97 && v.water.reservoirLevel > 25) return p.build('water_works', 1, 'Treatment capacity is short', { urgent: true }); if (p.pipeline('waterStorage')) return 'reservoir under way'; return p.build('reservoir', 1, 'Store more water before the dry season'); }),
  R('water_normal', 15, (v, k, s) => lever(s, 'water.rationing') > 0 && v.water.reservoirLevel > 38 && 'Reservoir has recovered', (p) => { p.policy('water_rationing', 0, 'End rationing'); }),
  // 4. Opportunities and neighbours
  R('opportunity', 0, (v, k, s) => s.opportunities.length && { why: s.opportunities.map((o) => o.name).join(', '), list: s.opportunities }, (p, m) => { let held = null; for (const o of m.list) { if (p.s.daysLeft < o.delay + 60) { held = 'too late to pay back'; continue; } if (o.cost > Math.max(0, p.s.funds.free - p.k.reserve * 0.6)) { held = 'held: reserve comes first'; continue; } p.add('pursue_opportunity', { event_id: o.id }, `${o.name} pays back within the run`); p.free -= o.cost; } return held; }),
  R('answer_proposals', 0, (v, k, s) => s.diplomacy?.proposals.length && { why: `${s.diplomacy.proposals.length} open proposals`, list: s.diplomacy.proposals }, (p, m) => { for (const q of m.list.slice(0, 3)) { const fair = ['trade', 'technology', 'immigration', 'environment', 'non_aggression'].includes(q.type) && p.s.diplomacy.relations[q.from] >= 35; const food = q.type === 'resource' && q.terms.seller !== p.s.town && q.terms.price_per_kg < p.s.v.agri.foodPrice * 0.92 && q.terms.kg_per_day < 250; p.add('respond_proposal', { proposal_id: q.id, accept: fair || food }, fair || food ? 'Terms help both towns' : 'Terms do not meet the acceptance rule'); } }),
  R('seek_treaties', 30, (v, k, s) => { if (!s.diplomacy) return false; const t = ['trade', 'technology'].flatMap((type) => s.others.map((o) => ({ type, to: o.id }))).find((x) => !s.diplomacy.treaties.some((y) => y.type === x.type && y.with === x.to) && !s.diplomacy.sent.some((y) => y.type === x.type && y.to === x.to) && s.diplomacy.relations[x.to] >= 45); return t && { why: `No ${t.type} treaty with ${t.to}`, t }; }, (p, m) => { p.add('propose_treaty', { to: m.t.to, treaty: m.t.type, days: 270, message: 'Mutual benefit on standard terms.' }, 'Lower trade costs for both towns'); }),
  // 5. Capacity that limits growth
  R('homes', 30, (v, k) => v.housing.vacancyRate < k.vacancyRate && `${n(v.housing.vacancyRate, 1)}% of homes vacant`, (p) => { if (lever(p.s, 'housing.permitOpenness') < 75) p.policy('permit_openness', 75, 'Let private builders add homes'); if (p.pipeline('homes') > 24) return 'homes already under way'; return p.build('apartment', p.s.v.housing.vacancyRate < 1.5 ? 2 : 1, 'Homes are running out', { urgent: p.s.v.housing.vacancyRate < 1.5, forecast: { metric: 'housing.vacancyRate', direction: 'up', days: 80 } }); }),
  R('freight', 40, (v, k) => v.transport.freightDemand > v.transport.freightCapacity * k.freightUse && `Freight ${n(v.transport.freightDemand)} of ${n(v.transport.freightCapacity)}`, (p) => (p.pipeline('freight') > 8 ? 'capacity under way' : p.build('industrial_warehouse', 1, 'Freight capacity limits output'))),
  R('services', 30, (v, k) => v.trade.capacityUse > k.servicesUse && `Shops at ${n(v.trade.capacityUse)}% of capacity`, (p) => (p.pipeline('services') > 12000 ? 'capacity under way' : p.build('market', 1, 'Shops cannot serve demand', { forecast: { metric: 'trade.capacityUse', direction: 'down', days: 55 } }))),
  R('industry', 35, (v, k) => v.labour.unemploymentRate > k.unemployment && v.energy.reserveMargin > 3 && v.ind.utilisation > 85 && `Unemployment ${n(v.labour.unemploymentRate, 1)}%, factories at ${n(v.ind.utilisation)}%`, (p) => (p.pipeline('goods') > 150 ? 'capacity under way' : p.build(p.budget > p.s.prices.factory * 1.05 ? 'factory' : 'processing_facility', 1, 'Spare labour can make exports', { forecast: { metric: 'econ.gdpReal', direction: 'up', days: 110 } }))),
  R('growth_capital', 45, (v, k, s) => s.funds.free > 45000000 && s.daysLeft > 150 && `INR ${n(s.funds.free)} idle`, (p) => { if (p.s.v.energy.reserveMargin < 12 && !p.pipeline('solar')) return p.build('solar_farm', 1, 'Power for further growth'); if (!p.pipeline('business')) return p.build('office', 1, 'Services for outside customers', { forecast: { metric: 'econ.gdpReal', direction: 'up', days: 110 } }); return p.build('processing_facility', 1, 'Add processing capacity'); }),
  R('skills', 45, (v, k, s) => (v.labour.skillShortage > 0 || v.edu.teacherGap > 5) && s.daysLeft > 130 && `${n(v.labour.skillShortage)} skilled posts unfilled`, (p) => { p.add('start_training', { places: 25 }, 'Train people for skilled posts'); if (p.s.daysLeft > 150) p.add('propose_law', { instrument: 'skilled_visas', name: 'Skilled Residency Ordinance', strength: 0.6 }, 'Bring in scarce skills'); }),
  // 6. Quality of life and upkeep
  R('waste', 60, (v, k) => v.env.wasteTreated < k.wasteTreated && `${n(v.env.wasteTreated)}% of waste treated`, (p) => (p.pipeline('waste') ? 'plant under way' : p.build('recycling_centre', 1, 'Untreated waste is rising'))),
  R('pollution', 40, (v, k) => v.env.pollution > k.pollution && `Pollution ${n(v.env.pollution)}`, (p) => { const r = lever(p.s, 'env.regulation'); if (r < 45) p.policy('environmental_regulation', Math.min(45, r + 10), 'Bring emissions down'); return p.build('forest_reserve', 1, 'Absorb emissions'); }),
  R('greenery', 75, (v) => v.env.greenSpace < 14 && `Green space ${n(v.env.greenSpace)}`, (p) => p.build('park', 2, 'More open space')),
  R('upkeep', 30, (v, k) => (v.infra.condition < k.infraCondition || v.infra.backlog > 100000) && `Public buildings at ${n(v.infra.condition)}%`, (p) => p.budgetTo('infrastructure', Math.min(11000, p.s.budgets.infrastructure + 2000), 'Maintenance is falling behind')),
  R('roads', 40, (v, k) => v.transport.roadCondition < k.roadCondition && `Roads at ${n(v.transport.roadCondition)}%`, (p) => p.budgetTo('transport', Math.min(6000, p.s.budgets.transport + 1200), 'Resurface worn roads')),
  R('crime', 40, (v, k) => v.gov.crimeRate > k.crimeRate && `Crime ${n(v.gov.crimeRate)} per 1,000`, (p) => { p.staff('police', p.s.staff.police + 2, 'Crime is above the threshold'); }),
  R('preparedness', 60, (v, k) => v.disaster.preparedness < k.preparedness && `Preparedness ${n(v.disaster.preparedness)}`, (p) => p.budgetTo('disaster', Math.min(3200, p.s.budgets.disaster + 800), 'Prepare for storms and floods')),
  // 7. Government
  R('administration', 40, (v, k) => v.gov.adminEfficiency < k.adminEfficiency && `Administrative efficiency ${n(v.gov.adminEfficiency)}`, (p) => { if (p.s.staff.admin < p.s.v.gov.adminNeed) p.staff('admin', Math.min(p.s.staff.admin + 2, Math.ceil(p.s.v.gov.adminNeed)), 'Administration is overloaded'); else return p.budgetTo('administration', Math.min(3600, p.s.budgets.administration + 600), 'Better systems for the administration'); }),
  R('weak_official', 45, (v, k, s) => { const w = s.government.positions.filter((q) => q.role === 'head' && q.ability < 42 && s.day - q.since >= 30)[0]; return w && { why: `${w.title} has ability ${w.ability}`, w }; }, (p, m) => { p.add('replace_official', { position: m.w.title }, 'Below the ability threshold'); }),
  R('corruption', 45, (v, k, s) => v.gov.corruption > k.corruption && lever(s, 'gov.auditIntensity') < 60 && `Corruption ${n(v.gov.corruption)}`, (p) => { p.policy('audit_intensity', Math.min(60, lever(p.s, 'gov.auditIntensity') + 15), 'Reduce leakage'); p.forecast.push({ metric: 'gov.corruption', direction: 'down', days: 45 }); }),
  R('poverty', 45, (v, k, s) => !tight(s, k) && v.social.povertyRate > 16 && `Poverty ${n(v.social.povertyRate, 1)}%`, (p) => { const b = lever(p.s, 'social.welfareBenefit'); if (b < 95) p.policy('welfare_benefit', b + 15, 'Raise the poorest incomes'); }),
  R('inflation', 25, (v, k, s) => v.econ.inflation > 7.5 && (lever(s, 'fin.creditRate') < 15 || lever(s, 'fin.importTariff') > 3) && `Inflation ${n(v.econ.inflation, 1)}%`, (p) => { if (lever(p.s, 'fin.creditRate') < 15) p.policy('credit_rate', Math.min(15, lever(p.s, 'fin.creditRate') + 1.5), 'Cool demand'); if (lever(p.s, 'fin.importTariff') > 3) p.add('adjust_tax', { tax: 'import_tariff', rate: 3 }, 'Cheaper imports'); }),
  R('slack', 40, (v, k, s) => v.econ.inflation < 4 && lever(s, 'fin.creditRate') > 7.5 && `Inflation ${n(v.econ.inflation, 1)}%`, (p) => { p.policy('credit_rate', lever(p.s, 'fin.creditRate') - 1, 'Support investment while prices are calm'); }),
  R('legislative_programme', 0, (v, k, s, st) => { if (s.day < 3 || s.day - (st.lawDay ?? -99) < k.lawEveryDays || s.daysLeft < 30) return false; const next = k.laws.find((id) => !s.government.laws.some((l) => l.instrument === id) && !s.government.bills.some((b) => b.instrument === id) && !(st.lawsTried ?? []).includes(id)); return next && { why: `Next in the programme: ${next.replace(/_/g, ' ')}`, next }; }, (p, m, st) => { st.lawDay = p.s.day; st.lawsTried = [...(st.lawsTried ?? []), m.next]; p.add('propose_law', { instrument: m.next, name: lawTitle(m.next, 'Ordinance'), strength: 0.6 }, 'Standing legislative programme'); }),
];

export const newRuleState = () => ({ last: {}, lawsTried: [] });

/** Evaluate all rules in order. Returns the decision and a full log of what fired. */
export function decideByRules(s, st, overrides = {}) {
  const k = { ...RULE_DEFAULTS, ...overrides }; const plan = new Plan(s, k); const log = [];
  for (const r of RULES) {
    const hit = r.test(s.v, k, s, st); if (!hit) continue;
    const why = typeof hit === 'string' ? hit : hit.why; const since = s.day - (st.last[r.id] ?? -999);
    if (since < r.cooldown) { log.push({ rule: r.id, why, acted: false, held: `acted ${since} days ago` }); continue; }
    const before = plan.actions.length; const held = r.act(plan, hit, st) ?? null; const acted = plan.actions.length > before;
    if (acted) st.last[r.id] = s.day;
    log.push({ rule: r.id, why, acted, held: acted ? null : held ?? 'no action needed' });
  }
  const top = log.filter((l) => l.acted).slice(0, 4);
  return { actions: plan.actions, forecast: plan.forecast.slice(0, 4), rules: log, analysis: top.length ? top.map((l) => l.why).join('; ') : 'All thresholds are met or already being dealt with.', goals: top.map((l) => l.rule.replace(/_/g, ' ')), risk: s.warnings[0] ? { level: ['low', 'low', 'medium', 'high'][s.warnings[0].level], primary: s.warnings[0].text } : { level: 'low', primary: 'none' } };
}
