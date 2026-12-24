import { clamp, count, formatINR, lowerFirst, round, sum, withArticle } from '../core/util.js';
import { transfer, toINR } from '../core/ledger.js';
import { getParam } from '../registry/index.js';
import { FUNCTION_BY_ID, FUNCTIONS } from '../core/functions.js';
import { buildingText, CATALOGUE, STATUS } from '../world/catalogue.js';
import { addBuilding, removeBuilding, setStatus } from '../world/buildings.js';
import { findSite, findRoadExtension } from '../world/siting.js';
import { quote } from '../systems/construction.js';
import { EVENTS } from '../events/catalogue.js';
import { giveRelief } from '../events/local.js';
import { INSTRUMENTS } from '../governance/instruments.js';
import { AMENDABLE, submit, conflictOf, readPath, startEmergency } from '../governance/procedure.js';
import { addPosition, createDepartment, createCourt, cleanText } from '../governance/founding.js';
import { appoint } from '../governance/people.js';
import * as Dip from '../governance/diplomacy.js';
import { parseAction } from './schema.js';
import { TAXES, POLICIES } from './levers.js';

const no = (code, message) => ({ status: 'rejected', code, message });
const ok = (o = {}) => ({ status: 'accepted', ...o });
const inr = (x) => `INR ${Math.round(x).toLocaleString('en-IN')}`;

/** Money not already spoken for: treasury less reserve floor, allocations and project commitments. */
export function availableFunds(t) {
  const f = t.v.fin;
  const floor = Math.max(f.reserveTarget, t.gov.constitution.fiscal.minReserve);
  const committed = sum(t.buildings.filter((b) => b.owner === 'public' && (b.status === STATUS.APPROVED || b.status === STATUS.BUILDING)).map((b) => Math.max(0, b.cost - b.paid))) + sum(t.works.map((w) => Math.max(0, w.cost - w.paid)));
  const pledged = sum(Object.values(t.funds).map((x) => x.left));
  return { treasury: toINR(t.ledger.bal.treasury), floor, committed, pledged, free: toINR(t.ledger.bal.treasury) - floor - committed - pledged };
}
function afford(t, cost) {
  const a = availableFunds(t);
  if (cost <= a.free) return null;
  if (cost > a.treasury) return no('insufficient_funds', `Costs ${inr(cost)}; treasury holds ${inr(a.treasury)}`);
  return no('reserve_floor', `Costs ${inr(cost)}; only ${inr(Math.max(0, a.free))} is free after the reserve floor (${inr(a.floor)}), projects (${inr(a.committed)}) and allocations (${inr(a.pledged)})`);
}
const findByName = (list, key, name) => list.find((x) => x.id === name) ?? list.find((x) => x[key].toLowerCase() === String(name).toLowerCase());

/** Move a lever by at most its step limit; returns the value that will apply. */
function stepLimit(t, lever, value) {
  const now = t.queue.filter((q) => q.param === lever.param).at(-1)?.value ?? getParam(t.v, lever.param);
  const y = round(clamp(value, now - lever.maxStep, now + lever.maxStep), 3);
  return { now, value: y, cut: Math.abs(y - value) > 1e-6 };
}

const H = {
  adjust_tax(c, a) {
    const { t } = c; const lever = TAXES[a.tax]; const k = t.gov.constitution;
    if (a.tax === 'income' && a.rate > k.fiscal.maxIncomeTaxPct) return no('constitution', `The constitution caps income tax at ${k.fiscal.maxIncomeTaxPct}%`);
    if (t.gov.bills.some((b) => b.status === 'pending' && b.kind === 'tax' && b.param === lever.param)) return no('already_pending', `${lever.name} change is already before the taxing authority`);
    const s = stepLimit(t, lever, a.rate);
    if (Math.abs(s.value - s.now) < 1e-6) return no('no_effect', `${lever.name} is already ${s.now}%`);
    const bill = submit(c, { kind: 'tax', name: `${lever.name} to ${s.value}%`, tax: a.tax, param: lever.param, value: s.value, previous: s.now, decision: a.decision, reason: a.reason });
    return { status: s.cut ? 'adjusted' : 'accepted', code: s.cut ? 'step_limit' : undefined, message: s.cut ? `Limited to ${s.value}% (at most ${lever.maxStep} points per decision)` : undefined, ref: bill.id, effective: bill.decide + 3, route: bill.mechanism };
  },
  set_budget(c, a) {
    const { t, day } = c; const fn = FUNCTION_BY_ID[a.function]; const now = getParam(t.v, fn.budget);
    if (fn.id === 'defence' && a.per_day > 0 && !t.gov.constitution.military.allowed) return no('constitution', 'The constitution does not allow armed forces');
    if (Math.abs(now - a.per_day) < 1) return no('no_effect', `${fn.name} budget is already ${inr(now)} a day`);
    if (a.per_day > now) { const r = afford(t, (a.per_day - now) * 30); if (r) return r; }
    t.queue.push({ day: day + 1, param: fn.budget, value: round(a.per_day), decision: a.decision, label: `${fn.name} budget` });
    return ok({ effective: day + 1, daily: a.per_day - now });
  },
  allocate_budget(c, a) {
    const { t, v, day } = c; const fn = FUNCTION_BY_ID[a.function];
    if (fn.id === 'defence' && !t.gov.constitution.military.allowed) return no('constitution', 'The constitution does not allow armed forces');
    const r = afford(t, a.amount); if (r) return r;
    const f = (t.funds[fn.id] ??= { left: 0, perDay: 0 });
    f.left += a.amount; f.perDay = f.left / v.fin.disbursementDays; f.decision = a.decision;
    return ok({ cost: a.amount, effective: day });
  },
  borrow(c, a) {
    const { t, v, day } = c;
    if (a.amount > v.fin.debtCeiling) return no('debt_ceiling', `At most ${inr(v.fin.debtCeiling)} can be borrowed now (constitutional and lender limits)`);
    const loan = { id: `N${t.s.loanSeq++}`, principal: a.amount, outstanding: a.amount, rate: round(v.fin.interestRate + (a.term_days > 365 ? 0.6 : 0), 2), termDays: a.term_days, day, dueDay: day + a.term_days, arrears: 0, interestPaid: 0, defaults: 0, decision: a.decision };
    t.loans.push(loan); transfer(t.ledger, 'external', 'treasury', a.amount, 'loan', loan.id);
    v.fin.debt += a.amount; v.fin.debtCeiling = Math.max(0, v.fin.debtCeiling - a.amount);
    return ok({ ref: loan.id, message: `${loan.rate}% a year, due day ${loan.dueDay}` });
  },
  repay_debt(c, a) {
    const { t } = c; if (!t.loans.length) return no('no_effect', 'There is no debt');
    let left = Math.min(a.amount, toINR(t.ledger.bal.treasury) - t.gov.constitution.fiscal.minReserve); let paid = 0;
    if (left <= 0) return no('insufficient_funds', 'Nothing is left above the constitutional reserve');
    for (const loan of [...t.loans].sort((x, y) => y.rate - x.rate)) { const p = transfer(t.ledger, 'treasury', 'external', Math.min(left, loan.outstanding), 'loan_repayment', loan.id); loan.outstanding -= p; left -= p; paid += p; if (left <= 0) break; }
    return ok({ cost: paid });
  },
  set_policy(c, a) {
    const { t, day } = c; const lever = POLICIES[a.policy]; const spec = c.bounds(lever.param);
    if (a.value < spec.min || a.value > spec.max) return no('invalid_field', `${lever.name} must be between ${spec.min} and ${spec.max}`);
    const s = stepLimit(t, lever, a.value);
    if (Math.abs(s.value - s.now) < 1e-6) return no('no_effect', `${lever.name} is already ${s.now}`);
    t.queue.push({ day: day + lever.delay, param: lever.param, value: s.value, decision: a.decision, label: lever.name });
    return { status: s.cut ? 'adjusted' : 'accepted', code: s.cut ? 'step_limit' : undefined, message: s.cut ? `Limited to ${s.value} (at most ${lever.maxStep} per decision)` : undefined, effective: day + lever.delay };
  },
  build(c, a) {
    const { t, v, day } = c; const def = CATALOGUE[a.building];
    if (def.requires === 'military' && !t.gov.constitution.military.allowed) return no('constitution', 'The constitution does not allow armed forces');
    const have = t.buildings.filter((b) => b.type === a.building).length;
    if (def.max && have + a.count > def.max) return no('limit', `At most ${def.max} ${def.name.toLowerCase()} per town; ${have} exist`);
    const running = t.buildings.filter((b) => b.owner === 'public' && (b.status === STATUS.APPROVED || b.status === STATUS.BUILDING)).length;
    if (running + a.count > v.infra.maxProjects) return no('limit', `At most ${v.infra.maxProjects} public projects at once; ${running} are under way`);
    const each = quote(v, def.cost, t.mod); const r = afford(t, each * a.count); if (r) return r;
    const ids = [];
    for (let i = 0; i < a.count; i++) {
      const site = findSite(t.map, a.building, a.district ?? null);
      if (!site) break;
      const b = addBuilding(t, a.building, site, { origin: 'public', owner: 'public', day, cause: { kind: 'decision', text: a.reason || 'Ordered by the government', decision: a.decision } });
      b.priority = a.priority; ids.push(b.id);
    }
    if (!ids.length) return no('no_land', `No site with road access for ${def.name.toLowerCase()}${a.district ? ` in ${a.district}` : ''}`);
    const need = def.staff ? Object.entries(def.staff).map(([k, n]) => `${n * ids.length} ${k}`).join(', ') : null;
    return { status: ids.length < a.count ? 'adjusted' : 'accepted', code: ids.length < a.count ? 'no_land' : undefined, cost: each * ids.length, buildings: ids, effective: day + def.days, message: [ids.length < a.count ? `Only ${ids.length} of ${a.count} sites found` : null, need ? `Will need ${need} on opening` : null].filter(Boolean).join('. ') || undefined };
  },
  build_road(c, a) {
    const { t, v, day } = c; const def = CATALOGUE.road; const cost = quote(v, def.cost, t.mod) * a.tiles; const r = afford(t, cost); if (r) return r;
    if (t.works.length >= 4) return no('limit', 'At most 4 road projects at once');
    if (findRoadExtension(t.map, Math.min(a.tiles, 6)).length === 0) return no('no_land', 'No free land next to the street network');
    const w = { id: `W${t.s.workSeq++}`, cost: def.cost * a.tiles, paid: 0, progress: 0, labourDays: def.labourDays * a.tiles, days: Math.max(def.days, Math.round(a.tiles * 0.9 + 6)), tiles: a.tiles, laid: 0, decision: a.decision, cause: a.reason ?? null, started: day };
    t.works.push(w);
    return ok({ cost, ref: w.id, effective: day + w.days });
  },
  repair(c, a) {
    const { t, day } = c; const essential = new Set(['health', 'energy', 'water', 'safety']);
    const fits = (b) => { const d = CATALOGUE[b.type]; return a.target === 'essential' ? essential.has(d.fn) : a.target === 'housing' ? d.category === 'residential' : a.target === 'infrastructure' ? d.category === 'infrastructure' : a.target === 'public' ? d.category === 'public' : true; };
    const list = t.buildings.filter((b) => b.owner === 'public' && !b.repairOrdered && fits(b) && (b.repairDue > 0 || (b.status === STATUS.OPERATIONAL && b.condition < 60)));
    if (!list.length) return no('no_effect', 'Nothing in that group needs repair');
    const price = (b) => (b.repairDue > 0 ? b.repairDue : CATALOGUE[b.type].cost * ((82 - b.condition) / 100) * 0.55);
    list.sort((x, y) => (essential.has(CATALOGUE[y.type].fn) - essential.has(CATALOGUE[x.type].fn)) || x.condition - y.condition || x.id - y.id);
    const cap = Math.min(a.max_cost ?? Infinity, Math.max(0, toINR(t.ledger.bal.treasury) - t.gov.constitution.fiscal.minReserve)); let cost = 0; const ids = [];
    for (const b of list) { const p = price(b); if (cost + p > cap) continue; if (!(b.repairDue > 0)) { b.repairDue = p; t.v.disaster.unrepaired += p; } b.repairOrdered = 'public'; b.repairDecision = a.decision; cost += p; ids.push(b.id); }
    return ids.length ? ok({ cost, buildings: ids, effective: day }) : no('insufficient_funds', 'The money allowed does not cover any single repair');
  },
  demolish(c, a) {
    const { t, day } = c; const b = t.buildings.find((x) => x.id === a.building_id);
    if (!b) return no('not_found', `No building ${a.building_id}`);
    if (b.owner !== 'public') return no('authority', 'Private property cannot be demolished by order');
    if (b.type === 'government_building' && t.buildings.filter((x) => x.type === b.type).length === 1) return no('prerequisite', 'The only seat of government cannot be demolished');
    const cost = b.cost * 0.06; const r = afford(t, cost); if (r) return r;
    const paid = transfer(t.ledger, 'treasury', 'firms', cost, 'construction', `b${b.id}`, 'infrastructure'); t.s.firmRevenue += paid;
    t.v.disaster.unrepaired = Math.max(0, t.v.disaster.unrepaired - (b.repairDue ?? 0));
    removeBuilding(t, b, day, a.reason ?? 'Demolished by order'); return ok({ cost: paid });
  },
  cancel_project(c, a) {
    const { t, day } = c; const b = t.buildings.find((x) => x.id === a.building_id && x.owner === 'public' && (x.status === STATUS.APPROVED || x.status === STATUS.BUILDING));
    if (!b) return no('not_found', `No unfinished public project ${a.building_id}`);
    setStatus(t, b, STATUS.ABANDONED, day, 'Cancelled'); removeBuilding(t, b, day, 'Project cancelled');
    return ok({ message: `${inr(b.paid)} already spent is lost` });
  },
  set_staffing(c, a) {
    const { t, day } = c;
    if (a.job === 'military' && a.count > 0 && !t.gov.constitution.military.allowed) return no('constitution', 'The constitution does not allow armed forces');
    const now = t.staff[a.job] ?? 0; if (now === a.count) return no('no_effect', `Target is already ${now}`);
    t.staff[a.job] = a.count; return ok({ effective: day, message: `Target ${now} to ${a.count}` });
  },
  set_public_wage(c, a) { const { t, day } = c; const lever = { param: 'labour.publicWageMultiplier', maxStep: 0.15 }; const s = stepLimit(t, lever, a.multiplier); if (Math.abs(s.value - s.now) < 1e-6) return no('no_effect', 'No change'); t.queue.push({ day: day + 3, param: lever.param, value: s.value, decision: a.decision, label: 'Public pay' }); return { status: s.cut ? 'adjusted' : 'accepted', code: s.cut ? 'step_limit' : undefined, message: s.cut ? `Limited to ${s.value}` : undefined, effective: day + 3 }; },
  start_training(c, a) { const { t, day } = c; if (t.v.labour.trainingPlaces === a.places) return no('no_effect', `Already ${a.places} places`); t.queue.push({ day: day + 4, param: 'labour.trainingPlaces', value: a.places, decision: a.decision, label: 'Training places' }); return ok({ effective: day + 4 }); },
  pursue_opportunity(c, a) {
    const { t, day, world } = c; const e = world.active.find((x) => x.id === a.event_id); const offer = e && EVENTS[e.type].opportunity;
    if (!offer) return no('not_found', `No open opportunity ${a.event_id}`);
    if (t.opportunities.some((x) => x.event === e.id)) return no('duplicate', 'Already taken up');
    const cost = opportunityCost(e); const r = afford(t, cost); if (r) return r;
    const p1 = transfer(t.ledger, 'treasury', 'external', cost * 0.6, 'opportunity', e.id, 'research'); const p2 = transfer(t.ledger, 'treasury', 'firms', cost * 0.4, 'opportunity', e.id, 'research'); t.s.firmRevenue += p2;
    const scale = 0.6 + 0.6 * e.severity; const effects = Object.fromEntries(Object.entries(offer.effects).map(([k, x]) => [k, x * scale]));
    t.opportunities.push({ event: e.id, type: e.type, name: e.name, taken: day, start: day + offer.delay, until: day + offer.delay + offer.lasts, effects, cost: p1 + p2, decision: a.decision });
    return ok({ cost: p1 + p2, effective: day + offer.delay, name: e.name });
  },
  emergency_response(c, a) {
    const { t } = c; const x = t.crises.find((y) => y.id === a.crisis_id); if (!x) return no('not_found', `No current crisis ${a.crisis_id}`);
    if (toINR(t.ledger.bal.treasury) - a.amount < t.gov.constitution.fiscal.minReserve) return no('insufficient_funds', 'Not enough money above the constitutional reserve');
    const paid = giveRelief(c, x, a.amount, a.decision); return ok({ cost: paid, message: `Relief now offsets ${Math.round(x.relief * 100)}% of the crisis` });
  },
  declare_emergency(c, a) {
    const { t, day } = c; const k = t.gov.constitution.emergency;
    if (!k.allowed) return no('constitution', 'The constitution has no emergency powers');
    if (t.gov.emergency) return no('duplicate', 'An emergency is already in force');
    if (a.days > k.maxDays) return no('constitution', `Emergencies are limited to ${k.maxDays} days`);
    if (k.needsApproval && t.gov.legislature) { const bill = submit(c, { kind: 'emergency', name: 'Emergency powers', days: a.days, reason: a.purpose, decision: a.decision }); return ok({ ref: bill.id, effective: bill.decide }); }
    startEmergency(c, { days: a.days, reason: a.purpose, decision: a.decision }); return ok({ effective: day });
  },
  end_emergency(c) { const g = c.t.gov; if (!g.emergency) return no('no_effect', 'No emergency is in force'); g.emergency = null; g.fidelity = Math.min(100, g.fidelity + 2); return ok(); },
  propose_law(c, a) {
    const { t } = c; const g = t.gov; const inst = INSTRUMENTS[a.instrument];
    if (g.laws.some((l) => l.status === 'in_force' && l.instrument === a.instrument)) return no('duplicate', 'A law with this instrument is in force; use amend_law');
    if (g.bills.some((b) => b.status === 'pending' && b.instrument === a.instrument)) return no('already_pending', 'A bill with this instrument is pending');
    if (g.bills.filter((b) => b.status === 'pending').length >= 6) return no('limit', 'Six bills are already pending');
    const x = conflictOf(g, inst, a.strength); if (x > 40) return no('constitution', 'Conflicts with rights the constitution protects; lower the strength or amend the constitution');
    const bill = submit(c, { kind: 'law', name: a.name, description: a.description ?? inst.name, instrument: a.instrument, strength: round(a.strength, 2), sunset: a.sunset_days, decision: a.decision, reason: a.reason });
    return ok({ ref: bill.id, effective: bill.decide + 4, route: bill.mechanism, message: x > 8 ? 'May be challenged in court as unconstitutional' : undefined });
  },
  amend_law(c, a) { const g = c.t.gov; const law = findByName(g.laws.filter((l) => l.status === 'in_force'), 'name', a.law_id); if (!law) return no('not_found', `No law ${a.law_id} in force`); if (Math.abs(law.strength - a.strength) < 0.01) return no('no_effect', 'Strength is unchanged'); if (conflictOf(g, INSTRUMENTS[law.instrument], a.strength) > 40) return no('constitution', 'Conflicts with protected rights'); const bill = submit(c, { kind: 'law_change', name: `Amend ${law.name}`, law: law.id, instrument: law.instrument, strength: round(a.strength, 2), decision: a.decision, reason: a.reason }); return ok({ ref: bill.id, effective: bill.decide, route: bill.mechanism }); },
  repeal_law(c, a) { const g = c.t.gov; const law = findByName(g.laws.filter((l) => l.status === 'in_force'), 'name', a.law_id); if (!law) return no('not_found', `No law ${a.law_id} in force`); if (g.bills.some((b) => b.status === 'pending' && b.law === law.id)) return no('already_pending', 'A bill on this law is pending'); const bill = submit(c, { kind: 'repeal', name: `Repeal ${law.name}`, law: law.id, instrument: law.instrument, decision: a.decision, reason: a.reason }); return ok({ ref: bill.id, effective: bill.decide, route: bill.mechanism }); },
  amend_constitution(c, a) {
    const { t } = c; const g = t.gov; const spec = AMENDABLE[a.provision]; let x = a.value;
    if (spec.type === 'number') { x = Number(x); if (!Number.isFinite(x) || x < spec.min || x > spec.max) return no('invalid_field', `${a.provision} must be between ${spec.min} and ${spec.max}`); if (a.provision === 'legislature.seats' || a.provision.endsWith('days')) x = Math.round(x); } else if (spec.type === 'boolean') { if (typeof x !== 'boolean') return no('invalid_field', `${a.provision} must be true or false`); } else if (spec.type === 'enum') { if (!spec.values.includes(x)) return no('invalid_field', `${a.provision} must be one of ${spec.values.join(', ')}`); } else { x = cleanText(x, 80); if (!x) return no('invalid_field', `${a.provision} is empty`); }
    if (readPath(g.constitution, spec.path) === x) return no('no_effect', 'The constitution already says so');
    if (['lawmaking', 'amendment.mechanism', 'tax_authority'].includes(a.provision) && x === 'legislature' && !g.legislature) return no('prerequisite', 'There is no legislature');
    if (g.bills.some((b) => b.status === 'pending' && b.kind === 'amendment')) return no('already_pending', 'Another amendment is pending');
    const bill = submit(c, { kind: 'amendment', name: a.title, path: a.provision, value: x, decision: a.decision, reason: a.reason });
    return ok({ ref: bill.id, effective: bill.decide, route: bill.mechanism });
  },
  create_department(c, a) {
    const g = c.t.gov; if (g.departments.length >= 16) return no('limit', 'At most 16 departments'); if (findByName(g.departments, 'name', a.name)) return no('duplicate', `${a.name} already exists`);
    for (const d of g.departments) d.functions = d.functions.filter((f) => !a.functions.includes(f));
    const boss = g.positions.find((p) => p.role === 'leader').id; const d = createDepartment(c, { name: a.name, functions: a.functions, head_title: a.head_title, salary: a.salary, selection: a.selection }, boss);
    tidy(c); g.continuity += 2; return ok({ ref: d.id });
  },
  modify_department(c, a) { const g = c.t.gov; const d = findByName(g.departments, 'name', a.department); if (!d) return no('not_found', `No department ${a.department}`); if (!a.new_name && !a.functions) return no('no_effect', 'Nothing to change'); if (a.new_name) d.name = a.new_name; if (a.functions) { for (const x of g.departments) if (x !== d) x.functions = x.functions.filter((f) => !a.functions.includes(f)); d.functions = a.functions; g.continuity += 1.5; tidy(c); } return ok({ ref: d.id }); },
  merge_departments(c, a) { const g = c.t.gov; const x = findByName(g.departments, 'name', a.from); const y = findByName(g.departments, 'name', a.into); if (!x || !y || x === y) return no('not_found', 'Both departments must exist and differ'); y.functions = [...new Set([...y.functions, ...x.functions])]; dropDepartment(g, x); g.continuity += 3; return ok({ ref: y.id }); },
  dissolve_department(c, a) { const g = c.t.gov; const d = findByName(g.departments, 'name', a.department); if (!d) return no('not_found', `No department ${a.department}`); if (g.departments.length === 1) return no('prerequisite', 'A government needs at least one department'); dropDepartment(g, d); g.continuity += 3; return ok({ message: `Without an owner: ${d.functions.join(', ')}` }); },
  create_position(c, a) { const g = c.t.gov; if (g.positions.length >= 32) return no('limit', 'At most 32 offices'); if (findByName(g.positions, 'title', a.title)) return no('duplicate', `${a.title} already exists`); const boss = a.reports_to ? findByName(g.positions, 'title', a.reports_to) : g.positions.find((p) => p.role === 'leader'); if (!boss) return no('not_found', `No office ${a.reports_to}`); const p = addPosition(c, { title: a.title, role: a.role, department: boss.department, reportsTo: boss.id, salary: a.salary, selection: a.selection }); return ok({ ref: p.id, message: `${p.holder.name} appointed` }); },
  abolish_position(c, a) { const g = c.t.gov; const p = findByName(g.positions, 'title', a.position); if (!p) return no('not_found', `No office ${a.position}`); if (p.role === 'leader' || p.role === 'head') return no('prerequisite', 'Leaders and department heads cannot be abolished this way'); dropPosition(g, p); return ok(); },
  replace_official(c, a) { const g = c.t.gov; const p = findByName(g.positions, 'title', a.position); if (!p) return no('not_found', `No office ${a.position}`); if (p.role === 'leader') return no('authority', 'The leader is chosen by the constitutional method'); if (c.day - p.holder.since < 30) return no('cooldown', `${p.holder.name} has served fewer than 30 days`); const was = p.holder.name; p.holder = appoint(c, p.selection, p.salary, `replace-${p.role}-${g.positions.indexOf(p)}`); g.continuity += 1; return ok({ ref: p.id, message: `${was} replaced by ${p.holder.name}` }); },
  create_court(c, a) { const g = c.t.gov; if (g.courts.length >= 6) return no('limit', 'At most 6 courts'); if (findByName(g.courts, 'name', a.name)) return no('duplicate', `${a.name} already exists`); const k = createCourt(c, { name: a.name, type: a.court_type, judges: a.judges }); return ok({ ref: k.id }); },
  set_judges(c, a) { const g = c.t.gov; const k = findByName(g.courts, 'name', a.court); if (!k) return no('not_found', `No court ${a.court}`); if (a.judges === k.judges.length) return no('no_effect', 'No change'); if (a.judges === 0) { g.courts = g.courts.filter((x) => x !== k); return ok({ message: `${k.name} closed` }); } if (a.judges < k.judges.length) k.judges.length = a.judges; else { const extra = createCourt(c, { name: k.name, type: k.type, judges: a.judges - k.judges.length }); g.courts = g.courts.filter((x) => x !== extra); k.judges.push(...extra.judges); } return ok({ ref: k.id }); },
  propose_treaty(c, a) {
    const { sim, t, day } = c; const D = sim.diplomacy; const r = partner(c, a.to); if (r.status) return r;
    const pair = Dip.pairKey(t.id, r.id);
    if (D.treaties.some((x) => x.status === 'active' && x.type === a.treaty && Dip.pairKey(x.a, x.b) === pair)) return no('duplicate', 'That treaty is already active');
    if (D.proposals.some((x) => x.status === 'open' && x.type === a.treaty && Dip.pairKey(x.from, x.to) === pair)) return no('already_pending', 'A proposal of that kind is open');
    const terms = { days: a.days };
    if (a.treaty === 'resource') { if (!a.kg_per_day || !a.price_per_kg) return no('invalid_field', 'A resource contract needs kg_per_day and price_per_kg'); const seller = a.seller ? partyId(sim, a.seller) : t.id; if (![t.id, r.id].includes(seller)) return no('invalid_field', 'seller must be one of the two towns'); Object.assign(terms, { kg_per_day: a.kg_per_day, price_per_kg: a.price_per_kg, seller }); }
    if (a.treaty === 'investment') { if (!a.amount || a.rate_pct === undefined) return no('invalid_field', 'An investment agreement needs amount and rate_pct'); const investor = a.investor ? partyId(sim, a.investor) : t.id; if (![t.id, r.id].includes(investor)) return no('invalid_field', 'investor must be one of the two towns'); if (investor === t.id) { const x = afford(t, a.amount); if (x) return x; } Object.assign(terms, { amount: a.amount, rate_pct: a.rate_pct, investor }); }
    if (a.treaty === 'defence' && !t.gov.constitution.military.allowed) return no('constitution', 'A defence pact needs armed forces');
    const p = Dip.propose(sim, t.id, r.id, a.treaty, terms, a.message ?? '', day, a.decision); return ok({ ref: p.id, other: sim.towns[r.id].name });
  },
  respond_proposal(c, a) {
    const { sim, t, day } = c; const p = sim.diplomacy.proposals.find((x) => x.id === a.proposal_id && x.to === t.id && x.status === 'open');
    if (!p) return no('not_found', `No open proposal ${a.proposal_id} addressed to you`);
    if (a.accept && p.type === 'investment' && p.terms.investor === t.id) { const r = afford(t, p.terms.amount); if (r) return r; }
    if (a.accept && p.type === 'defence' && !t.gov.constitution.military.allowed) return no('constitution', 'A defence pact needs armed forces');
    Dip.respond(sim, t.id, p.id, a.accept, day, a.decision); return ok({ ref: p.id, treaty: p.type, other: sim.towns[p.from].name });
  },
  end_treaty(c, a) { const { sim, t, day } = c; const x = sim.diplomacy.treaties.find((q) => q.id === a.treaty_id && q.status === 'active' && (q.a === t.id || q.b === t.id)); if (!x) return no('not_found', `No active treaty ${a.treaty_id}`); if (x.type === 'investment' && x.terms.investor !== t.id) return no('authority', 'A borrower cannot cancel a loan'); Dip.endTreaty(sim, x, day, 'withdrawn', t.id); return ok(); },
  send_aid(c, a) { const { sim, t, day } = c; const r = partner(c, a.to); if (r.status) return r; const x = afford(t, a.amount); if (x) return x; return ok({ cost: Dip.sendAid(sim, t.id, r.id, a.amount, day) }); },
  impose_sanction(c, a) { const { sim, t, day } = c; const r = partner(c, a.on); if (r.status) return r; return Dip.setSanction(sim, t.id, r.id, true, a.reason, day) ? ok() : no('duplicate', 'Already sanctioned'); },
  lift_sanction(c, a) { const { sim, t, day } = c; const r = partner(c, a.on); if (r.status) return r; return Dip.setSanction(sim, t.id, r.id, false, '', day) ? ok() : no('no_effect', 'No sanction to lift'); },
  raise_dispute(c, a) { const { sim, t, day } = c; const r = partner(c, a.with); if (r.status) return r; if (sim.diplomacy.disputes.some((q) => q.status === 'open' && q.from === t.id && q.to === r.id)) return no('duplicate', 'A dispute is already open'); return ok({ ref: Dip.raiseDispute(sim, t.id, r.id, a.subject, day).id }); },
};

export const opportunityCost = (e) => Math.round(EVENTS[e.type].opportunity.cost * (0.7 + 0.6 * e.severity));
const partyId = (sim, name) => (sim.towns[name] ? name : Object.values(sim.towns).find((x) => x.name.toLowerCase() === String(name).toLowerCase())?.id);
function partner(c, name) { if (!c.sim.diplomacy.enabled) return no('disabled', 'Diplomacy is switched off for this run'); const id = partyId(c.sim, name); if (!id || id === c.t.id) return no('not_found', `No other town called ${name}`); return { id }; }
function dropPosition(g, p) { for (const x of g.positions) if (x.reportsTo === p.id) x.reportsTo = p.reportsTo; g.positions = g.positions.filter((x) => x !== p); }
function dropDepartment(g, d) { const head = g.positions.find((p) => p.id === d.headPosition); for (const p of g.positions) if (p.department === d.id) p.department = null; if (head) dropPosition(g, head); g.departments = g.departments.filter((x) => x !== d); }
/** Departments left with no functions close, unless it is the last one. */
function tidy(c) { const g = c.t.gov; for (const d of [...g.departments]) if (!d.functions.length && g.departments.length > 1) dropDepartment(g, d); }

/**
 * Validate and carry out one decision. Nothing is skipped quietly: every requested action gets a
 * result with a status, and rejections carry a code and the reason.
 */
export function executeDecision(c, decision, { maxActions = 12 } = {}) {
  const { t, day, log } = c; const results = [];
  const list = Array.isArray(decision.actions) ? decision.actions : [];
  list.forEach((raw, i) => {
    const base = { i, type: typeof raw?.type === 'string' ? raw.type.slice(0, 40) : 'unknown' };
    if (i >= maxActions) { results.push({ ...base, ...no('action_limit', `Only the first ${maxActions} actions of a decision are considered`) }); return; }
    const p = parseAction(raw);
    if (!p.ok) { results.push({ ...base, status: 'rejected', code: p.code, message: p.message, field: p.field }); return; }
    p.action.decision = decision.id; p.action.reason ??= decision.objective;
    const r = H[p.action.type](c, p.action);
    const { decision: _d, reason, type: _t, ...params } = p.action; void _d; void _t;
    results.push({ ...base, params, reason, ...r });
  });
  for (const r of results) if (r.status !== 'rejected') log('decision', describe(r), { decision: decision.id, action: r.type, ref: r.ref ?? null, buildings: r.buildings }, 0);
  void FUNCTIONS; void day; void t;
  return results;
}

const STAFF = { admin: ['administrator'], police: ['police officer'], military: ['soldier'], emergency: ['emergency responder'], teachers: ['teacher'], doctors: ['doctor'], nurses: ['nurse'], engineers: ['engineer'], scientists: ['scientist'] };
const treatyText = (id) => withArticle(Dip.TREATIES[id].name.toLowerCase());

/** One plain sentence for an action, used by the timeline, the inspector and the report. */
export function describe(r) {
  const p = r.params ?? {}; const money = (n) => formatINR(n); const who = r.other ?? p.to ?? p.on ?? p.with;
  switch (r.type) {
    case 'adjust_tax': return `Proposed ${TAXES[p.tax].name.toLowerCase()} of ${p.rate}%`;
    case 'set_budget': return `${FUNCTION_BY_ID[p.function].name} budget set to ${money(p.per_day)} a day`;
    case 'allocate_budget': return `Gave ${FUNCTION_BY_ID[p.function].name.toLowerCase()} ${money(p.amount)} extra`;
    case 'borrow': return `Borrowed ${money(p.amount)} for ${p.term_days} days`;
    case 'repay_debt': return `Repaid ${money(r.cost ?? p.amount)} of debt`;
    case 'set_policy': return `${POLICIES[p.policy].name} set to ${p.value.toLocaleString('en-IN')}`;
    case 'build': return `Ordered ${p.count > 1 ? buildingText(p.building, p.count) : /s$|housing$/.test(buildingText(p.building)) ? buildingText(p.building) : withArticle(buildingText(p.building))}`;
    case 'build_road': return `Ordered ${p.tiles * 20} m of road`;
    case 'repair': return `Ordered repairs to ${count(r.buildings?.length ?? 0, 'building')}`;
    case 'demolish': return 'Ordered a demolition';
    case 'cancel_project': return 'Cancelled a building project';
    case 'set_staffing': return `Staff target set to ${count(p.count, ...STAFF[p.job])}`;
    case 'set_public_wage': return `Public pay set to ${Math.round(p.multiplier * 100)}% of standard`;
    case 'start_training': return `Opened ${count(p.places, 'training place')}`;
    case 'pursue_opportunity': return r.name ? `Took up an opportunity: ${lowerFirst(r.name)}` : 'Took up an outside opportunity';
    case 'emergency_response': return `Sent ${money(p.amount)} of emergency relief`;
    case 'declare_emergency': return `Declared an emergency for ${count(p.days, 'day')}`;
    case 'end_emergency': return 'Ended the emergency';
    case 'propose_law': return `Proposed a law: ${p.name}`;
    case 'amend_law': return 'Proposed a change to a law';
    case 'repeal_law': return 'Proposed repealing a law';
    case 'amend_constitution': return `Proposed an amendment: ${p.title}`;
    case 'create_department': return `Created a department: ${p.name}`;
    case 'modify_department': return `Reorganised ${p.department}`;
    case 'merge_departments': return `Merged ${p.from} into ${p.into}`;
    case 'dissolve_department': return `Dissolved ${p.department}`;
    case 'create_position': return `Created an office: ${p.title}`;
    case 'abolish_position': return `Abolished an office: ${p.position}`;
    case 'replace_official': return `Replaced the ${p.position}`;
    case 'create_court': return `Created a court: ${p.name}`;
    case 'set_judges': return p.judges ? `${p.court} set to ${count(p.judges, 'judge')}` : `Closed ${p.court}`;
    case 'propose_treaty': return `Offered ${who} ${treatyText(p.treaty)}`;
    case 'respond_proposal': return `${p.accept ? 'Accepted' : 'Declined'} ${r.treaty ? `${treatyText(r.treaty)} with ${who}` : 'a proposal'}`;
    case 'end_treaty': return 'Left a treaty early';
    case 'send_aid': return `Sent ${money(r.cost ?? p.amount)} of aid to ${who}`;
    case 'impose_sanction': return `Imposed sanctions on ${who}`;
    case 'lift_sanction': return `Lifted sanctions on ${who}`;
    case 'raise_dispute': return `Raised a dispute with ${who}`;
    default: return r.type.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
  }
}
