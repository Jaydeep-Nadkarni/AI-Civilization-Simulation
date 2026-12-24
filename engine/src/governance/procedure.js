import { clamp } from '../core/util.js';
import { transfer } from '../core/ledger.js';
import { INSTRUMENTS } from './instruments.js';
import { appoint, SELECTION_IDS } from './people.js';
import { seatLegislature, RIGHTS, LAWMAKING, FRANCHISE, addPosition } from './founding.js';

// Institutional process. Nothing here changes a law, a tax or the constitution without going
// through the mechanism that the civilization's own constitution prescribes.

/** Days a proposal takes under each mechanism. */
export function procedureDays(t, mechanism) {
  const seats = t.gov.legislature?.seats ?? 0;
  return { executive_decree: 1, council: 4, legislature: 5 + Math.round(seats * 0.3), referendum: 16 }[mechanism];
}

/** Parts of the constitution that may be amended, with their type and range. */
export const AMENDABLE = {
  government_type: { path: ['governmentType'], type: 'text' }, 'leadership.title': { path: ['leadership', 'title'], type: 'text' },
  'leadership.selection': { path: ['leadership', 'selection'], type: 'enum', values: SELECTION_IDS }, 'leadership.term_days': { path: ['leadership', 'termDays'], type: 'number', min: 0, max: 3650 },
  lawmaking: { path: ['lawmaking'], type: 'enum', values: LAWMAKING }, tax_authority: { path: ['taxAuthority'], type: 'enum', values: ['executive', 'legislature'] },
  'legislature.seats': { path: ['legislature', 'seats'], type: 'number', min: 0, max: 31 }, 'legislature.selection': { path: ['legislature', 'selection'], type: 'enum', values: ['election', 'appointment', 'sortition'] }, 'legislature.pass_threshold_pct': { path: ['legislature', 'passThreshold'], type: 'number', min: 50, max: 90 },
  'amendment.mechanism': { path: ['amendment', 'mechanism'], type: 'enum', values: LAWMAKING }, 'amendment.threshold_pct': { path: ['amendment', 'threshold'], type: 'number', min: 50, max: 90 },
  'judiciary.independence': { path: ['judiciary', 'independence'], type: 'number', min: 0, max: 100 }, 'judiciary.review': { path: ['judiciary', 'review'], type: 'boolean' },
  ...Object.fromEntries(RIGHTS.map((r) => [`rights.${r}`, { path: ['rights', r], type: 'number', min: 0, max: 100 }])),
  franchise: { path: ['franchise'], type: 'enum', values: FRANCHISE }, 'participation.assemblies': { path: ['participation', 'assemblies'], type: 'boolean' }, 'participation.referendums': { path: ['participation', 'referendums'], type: 'boolean' },
  decentralisation: { path: ['decentralisation'], type: 'number', min: 0, max: 100 }, 'emergency.allowed': { path: ['emergency', 'allowed'], type: 'boolean' }, 'emergency.max_days': { path: ['emergency', 'maxDays'], type: 'number', min: 1, max: 120 },
  'military.allowed': { path: ['military', 'allowed'], type: 'boolean' }, 'fiscal.debt_ceiling_pct': { path: ['fiscal', 'debtCeilingPct'], type: 'number', min: 0, max: 60 }, 'fiscal.max_income_tax_pct': { path: ['fiscal', 'maxIncomeTaxPct'], type: 'number', min: 0, max: 45 }, 'fiscal.min_reserve': { path: ['fiscal', 'minReserve'], type: 'number', min: 0, max: 50000000 },
};
export const readPath = (o, path) => path.reduce((x, k) => x?.[k], o);

export function submit(c, proposal) {
  const { t, day, log } = c; const g = t.gov;
  const mechanism = proposal.kind === 'amendment' ? g.constitution.amendment.mechanism : proposal.kind === 'tax' ? (g.constitution.taxAuthority === 'legislature' ? 'legislature' : 'executive_decree') : g.constitution.lawmaking;
  const bill = { id: `B${g.seq++}`, proposed: day, mechanism, decide: day + procedureDays(t, mechanism), status: 'pending', votes: null, ...proposal };
  g.bills.push(bill);
  if (mechanism === 'referendum') transfer(t.ledger, 'treasury', 'households', t.v.pop.total * 28, 'election', bill.id, 'administration');
  log('legislation', `${bill.kind === 'amendment' ? 'Amendment' : 'Bill'} submitted: ${bill.name}`, { bill: bill.id, mechanism, decision: bill.decision }, 0);
  return bill;
}

function publicSupport(v, bill) {
  let s = 50 + (v.gov.approval - 50) * 0.35;
  if (bill.kind === 'law' || bill.kind === 'law_change') s += clamp(INSTRUMENTS[bill.instrument]?.support(v) ?? 0, -30, 30);
  if (bill.kind === 'repeal') s -= clamp(INSTRUMENTS[bill.instrument]?.support(v) ?? 0, -30, 30);
  if (bill.kind === 'tax') s += clamp((bill.previous - bill.value) * 3.2, -30, 20) + (v.fin.structuralBalance < 0 ? 6 : 0);
  return clamp(s, 4, 96);
}

function decide(c, bill) {
  const { t, v, u } = c; const g = t.gov;
  const support = publicSupport(v, bill);
  const noise = (u(`vote-${bill.kind}-${bill.instrument ?? bill.path ?? bill.tax ?? ''}`) - 0.5) * 0.16;
  const threshold = (bill.kind === 'amendment' ? g.constitution.amendment.threshold : bill.mechanism === 'legislature' ? g.constitution.legislature.passThreshold : 50) / 100;
  if (bill.mechanism === 'executive_decree') return { passed: true, share: 1, support };
  if (bill.mechanism === 'legislature' && g.legislature) {
    const seats = g.legislature.seats; const gov = g.legislature.coalitionSeats / seats;
    const share = clamp(gov * (0.84 + 0.12 * (support / 100)) + (1 - gov) * (0.05 + 0.62 * (support / 100)) + noise, 0, 1);
    const yes = Math.round(share * seats);
    g.legislature.sessions += 1;
    return { passed: threshold > 0.5 ? yes / seats >= threshold : yes > seats / 2, share: yes / seats, yes, no: seats - yes, support };
  }
  const share = clamp(bill.mechanism === 'council' ? 0.38 + support / 200 + noise : support / 100 + noise, 0, 1);
  if (bill.mechanism === 'referendum') { const turnout = clamp(0.35 + v.gov.participation / 170, 0.2, 0.9); g.stats.turnout.push(Math.round(turnout * 100)); return { passed: share >= threshold, share, support, turnout: Math.round(turnout * 100) }; }
  return { passed: share >= threshold, share, support };
}

function applyBill(c, bill, result) {
  const { t, v, day, log } = c; const g = t.gov;
  const authority = { executive_decree: g.constitution.leadership.title, council: 'Council', legislature: g.legislature?.name ?? 'Legislature', referendum: 'Referendum' }[bill.mechanism];
  const approval = bill.mechanism === 'executive_decree' ? 'Decree' : `${Math.round(result.share * 100)}% in favour`;
  if (bill.kind === 'law') {
    const inst = INSTRUMENTS[bill.instrument];
    g.laws.push({ id: `L${g.seq++}`, name: bill.name, description: bill.description, category: inst.category, instrument: bill.instrument, strength: bill.strength, status: 'in_force', enacted: day, effective: day + 4, expires: bill.sunset ? day + bill.sunset : null, jurisdiction: 'All districts', enforcer: enforcerFor(g, inst.category), penalty: inst.category === 'public_safety' ? 'Fine or detention' : 'Fine or loss of licence', authority, approval, decision: bill.decision, reason: bill.reason, history: [{ day, event: 'Enacted', detail: approval }], conflict: conflictOf(g, inst, bill.strength) });
  } else if (bill.kind === 'law_change' || bill.kind === 'repeal') {
    const law = g.laws.find((x) => x.id === bill.law);
    if (law && law.status === 'in_force') {
      if (bill.kind === 'repeal') { law.status = 'repealed'; law.ended = day; law.history.push({ day, event: 'Repealed', detail: approval }); } else { law.history.push({ day, event: 'Amended', detail: `Strength ${law.strength} to ${bill.strength}` }); law.strength = bill.strength; }
    }
  } else if (bill.kind === 'tax') {
    t.queue.push({ day: day + 3, param: bill.param, value: bill.value, decision: bill.decision, label: bill.name });
  } else if (bill.kind === 'amendment') {
    const spec = AMENDABLE[bill.path]; const path = spec.path;
    const parent = path.slice(0, -1).reduce((x, k) => x[k], g.constitution); const key = path[path.length - 1];
    const previous = parent[key]; parent[key] = bill.value;
    g.constitution.version += 1; g.stats.amendments += 1;
    g.history.push({ version: g.constitution.version, day, title: bill.name, path: bill.path, previous, next: bill.value, reason: bill.reason, authority, approval, decision: bill.decision });
    enactStructure(c, bill.path);
    log('constitution', `Constitution amended: ${bill.name}`, { path: bill.path, previous, next: bill.value, decision: bill.decision }, 0);
  } else if (bill.kind === 'emergency') startEmergency(c, bill);
  void v;
}

/** Bring institutions into line with an amended constitution. */
function enactStructure(c, path) {
  const { t, day } = c; const g = t.gov; const k = g.constitution;
  if (path === 'legislature.seats' || path === 'legislature.selection') {
    if (k.legislature.seats > 0) {
      k.legislature.exists = true;
      if (!k.legislature.name) k.legislature.name = 'Assembly';
      if (!['election', 'appointment', 'sortition'].includes(k.legislature.selection)) k.legislature.selection = 'election';
      g.legislature = { name: k.legislature.name, paidMembers: 0, salary: 420, factions: [], sessions: g.legislature?.sessions ?? 0, coalition: [], ...(g.legislature ?? {}), seats: k.legislature.seats, selection: k.legislature.selection };
      if (g.legislature.paidMembers) g.legislature.paidMembers = k.legislature.seats;
      seatLegislature(c, t.v.gov.approval);
    } else {
      g.legislature = null; k.legislature.exists = false;
      for (const part of [['lawmaking'], ['amendment', 'mechanism']]) if (readPath(k, part) === 'legislature') { if (part.length === 1) k.lawmaking = 'council'; else k.amendment.mechanism = 'council'; }
      if (k.taxAuthority === 'legislature') k.taxAuthority = 'executive';
    }
    g.continuity = Math.max(g.continuity, 8);
  }
  if (path === 'leadership.title') g.positions.find((p) => p.role === 'leader').title = k.leadership.title;
  if (path === 'leadership.term_days') g.nextElectionDay = k.leadership.termDays > 0 ? day + k.leadership.termDays : null;
  if (path === 'military.allowed' && !k.military.allowed) t.staff.military = 0;
}

const enforcerFor = (g, category) => {
  const want = { public_safety: 'safety', taxation: 'finance', education: 'education', healthcare: 'health', environment: 'environment', trade: 'commerce', business: 'commerce', employment: 'employment', property: 'housing', immigration: 'foreign', infrastructure: 'infrastructure', technology: 'research', public_administration: 'administration' }[category];
  return g.departments.find((d) => d.functions.includes(want))?.name ?? 'Police';
};
/** How strongly a law cuts into protected rights: 0 none, 100 total. */
export const conflictOf = (g, inst, strength) => Math.max(0, ...Object.entries(inst.rights).map(([r, x]) => x * strength + g.constitution.rights[r] - 100));

export function startEmergency(c, { days, reason, decision }) {
  const { t, day, log } = c; const g = t.gov;
  g.emergency = { since: day, until: day + days, reason, decision };
  log('political', 'State of emergency declared', { until: day + days, reason, decision }, -1);
}

export function stepProcedure(c) {
  const { t, v, day, log } = c; const g = t.gov;
  for (const bill of g.bills) {
    if (bill.status !== 'pending' || day < bill.decide) continue;
    const r = decide(c, bill);
    bill.status = r.passed ? 'passed' : 'rejected'; bill.decided = day; bill.votes = r;
    if (r.passed) { g.stats.passed += 1; applyBill(c, bill, r); } else g.stats.rejected += 1;
    if (bill.mechanism === 'executive_decree' && r.support < 42) g.fidelity = Math.max(0, g.fidelity - 1.2 * (v.gov.participation / 50));
    log('legislation', `${bill.name}: ${r.passed ? 'passed' : 'rejected'}`, { bill: bill.id, share: Math.round(r.share * 100), support: Math.round(r.support), mechanism: bill.mechanism, decision: bill.decision }, r.passed ? 1 : -1);
  }
  if (g.bills.length > 160) g.bills.splice(0, g.bills.length - 160);
  for (const law of g.laws) if (law.status === 'in_force' && law.expires && day >= law.expires) { law.status = 'expired'; law.ended = day; law.history.push({ day, event: 'Expired', detail: 'Sunset clause' }); }
  if (g.emergency && day >= g.emergency.until) { log('political', 'State of emergency ends', {}, 0); g.emergency = null; }
  if (g.emergency) g.fidelity = Math.max(0, g.fidelity - 0.06);
  g.fidelity = Math.min(100, g.fidelity + 0.08);
  if (g.continuity > 0) g.continuity -= 0.45;
  if (g.nextElectionDay && day >= g.nextElectionDay) succession(c);
  return c;
}

/** Leadership change at the end of a term, by whatever method the constitution sets. */
export function succession(c, reason = 'term') {
  const { t, v, u, day, log } = c; const g = t.gov; const k = g.constitution;
  const pos = g.positions.find((p) => p.role === 'leader'); const old = pos.holder; const how = k.leadership.selection;
  const record = { day, method: how, reason, candidates: [], turnout: null, winner: null, changed: false };
  const elected = how === 'popular_election' || how === 'legislative_election';
  if (elected) {
    const rivals = 1 + Math.floor(u('rivals') * 3);
    const base = how === 'popular_election' ? v.gov.approval : 0.4 * v.gov.approval + 60 * ((g.legislature?.coalitionSeats ?? 1) / (g.legislature?.seats ?? 2));
    const incumbent = clamp(base * 0.92 + (u('campaign') - 0.5) * 18, 5, 92);
    record.candidates.push({ name: old.name, share: incumbent, incumbent: true });
    const rest = 100 - incumbent; const w = Array.from({ length: rivals }, (_, i) => 0.4 + u('rival-share', i));
    const sw = w.reduce((a, b) => a + b, 0);
    for (let i = 0; i < rivals; i++) { const person = appoint(c, how, pos.salary, `candidate-${i}`); record.candidates.push({ name: person.name, share: (rest * w[i]) / sw, incumbent: false, person }); }
    if (how === 'popular_election') {
      const eligible = { universal: 1, limited: 0.45, none: 0.1 }[k.franchise];
      record.turnout = Math.round(clamp(38 + v.gov.participation * 0.42 + v.social.cohesion * 0.12, 15, 95));
      record.eligible = Math.round((v.pop.total - v.pop.age0to5 - v.pop.age6to17) * eligible);
      record.cost = Math.round(transfer(t.ledger, 'treasury', 'households', record.eligible * 45 + 20000, 'election', 'leadership', 'administration'));
      g.stats.turnout.push(record.turnout);
    }
    record.candidates.sort((a, b) => b.share - a.share);
    const win = record.candidates[0];
    record.winner = win.name; record.changed = !win.incumbent;
    if (record.changed) pos.holder = win.person;
    record.candidates = record.candidates.map(({ person, ...x }) => ({ ...x, share: Math.round(x.share * 10) / 10 }));
    if (g.legislature && g.legislature.selection === 'election') { seatLegislature(c, v.gov.approval); record.coalition = g.legislature.coalition; }
  } else if (how === 'hereditary' && reason === 'term') { record.winner = old.name; } else {
    pos.holder = appoint(c, how, pos.salary, 'successor'); record.winner = pos.holder.name; record.changed = true;
    if (g.legislature && g.legislature.selection !== 'election') seatLegislature(c, v.gov.approval);
  }
  if (record.changed) {
    const last = g.leaders[g.leaders.length - 1]; if (last) last.to = day;
    g.leaders.push({ name: pos.holder.name, title: pos.title, from: day, to: null, how });
    g.continuity = 12;
  }
  g.elections.push(record);
  g.nextElectionDay = k.leadership.termDays > 0 ? day + k.leadership.termDays : null;
  g.fidelity = Math.min(100, g.fidelity + 3);
  log('political', record.changed ? `${pos.title} ${record.winner} takes office` : `${pos.title} ${record.winner} returns to office`, { method: how, turnout: record.turnout, reason }, 0);
  return record;
}

/** Courts: load, capacity, notable cases, and review of laws against the constitution. */
export function stepJustice(c) {
  const { t, v, u, day, log } = c; const g = t.gov; const x = v.gov;
  const judges = g.courts.reduce((s, k) => s + k.judges.length, 0);
  x.judges = judges;
  x.casesFiled = x.crimes * 0.45 * (x.clearance / 45) + (v.econ.gdpDaily / 1e6) * 0.55 + v.trade.firms * 0.0035 + x.corruption * 0.0012;
  t.s.caseAcc += x.casesFiled;
  const filed = Math.floor(t.s.caseAcc); t.s.caseAcc -= filed; g.stats.casesFiled += filed;
  const rooms = clamp(0.6 + 0.4 * ((t.cap.courtrooms ?? 0) / Math.max(1, judges)), 0.6, 1);
  const skill = judges ? g.courts.flatMap((k) => k.judges).reduce((s, j) => s + j.ability, 0) / judges / 55 : 0;
  const capacity = judges * x.casesPerJudge * rooms * (0.7 + 0.3 * skill) * (0.6 + 0.4 * (x.adminEfficiency / 60)) * (1 + t.mod['justice.capacity']);
  const done = Math.min(x.caseBacklog + filed, capacity);
  t.s.doneAcc += done; const resolved = Math.min(Math.floor(t.s.doneAcc), x.caseBacklog + filed); t.s.doneAcc -= resolved;
  x.casesResolved = resolved; x.caseBacklog = Math.max(0, x.caseBacklog + filed - resolved); g.stats.casesResolved += resolved;
  x.resolutionDays = capacity > 0 ? 6 + x.caseBacklog / capacity : 365;
  x.courtEfficiency += (clamp(judges === 0 ? 8 : 92 - x.resolutionDays * 0.75, 0, 100) - x.courtEfficiency) * 0.06;

  // Notable cases move through stages at a pace set by the backlog.
  for (const law of g.laws) {
    if (law.status !== 'in_force' || law.reviewed || law.conflict <= 8 || !g.constitution.judiciary.review || judges === 0) continue;
    law.reviewed = true;
    openCase(c, 'constitutional', `Review of ${law.name}`, 'Residents', g.name, { law: law.id, weight: law.conflict });
  }
  if (u('notable') < 0.035 + x.corruption / 2600 && judges > 0) {
    const kinds = [['civil', 'Contract dispute between traders', 'Trader', 'Supplier'], ['criminal', 'Organised theft trial', 'Public prosecutor', 'Accused group'], ['administrative', 'Appeal against a permit refusal', 'Builder', 'Permit office'], ['property', 'Boundary dispute over farmland', 'Farmer', 'Neighbour']];
    if (x.corruption > 26 && u('graft') < x.corruption / 110) openCase(c, 'corruption', 'Misuse of public funds', 'Public prosecutor', 'Department official', { weight: x.corruption });
    else { const k = kinds[Math.floor(u('case-kind') * kinds.length)]; openCase(c, k[0], k[1], k[2], k[3], { weight: 30 }); }
  }
  for (const k of g.cases) {
    if (k.stage === 'closed' || day < k.next) continue;
    const pace = Math.max(3, Math.round(x.resolutionDays / 3.2));
    const order = ['registered', 'review', 'evidence', 'verdict', 'appeal', 'enforcement', 'closed'];
    if (k.stage === 'evidence') {
      const indep = x.judicialIndependence / 100;
      const p = k.type === 'constitutional' ? clamp((k.weight / 60) * (0.35 + indep), 0.05, 0.95) : k.type === 'corruption' ? clamp(0.25 + 0.6 * indep, 0, 0.95) : 0.55;
      k.verdict = u(`verdict-${k.type}`) < p ? 'upheld' : 'dismissed';
    }
    let to = order[order.indexOf(k.stage) + 1];
    if (to === 'appeal' && u('appeal') > 0.3) to = 'enforcement';
    k.stage = to; k.history.push({ day, stage: to }); k.next = day + pace;
    if (to === 'enforcement') enforceVerdict(c, k);
    if (to === 'closed') k.closed = day;
  }
  if (g.cases.length > 60) g.cases = g.cases.filter((k) => k.stage !== 'closed').concat(g.cases.filter((k) => k.stage === 'closed').slice(-40));
  void log;
  return c;
}

function openCase(c, type, title, plaintiff, defendant, extra) {
  const { t, day } = c; const g = t.gov;
  const court = g.courts.find((k) => (type === 'constitutional' ? ['constitutional', 'supreme'].includes(k.type) : k.type === type)) ?? g.courts[0];
  g.cases.push({ id: `K${g.seq++}`, type, title, plaintiff, defendant, court: court.name, filed: day, stage: 'registered', next: day + 3, verdict: null, history: [{ day, stage: 'registered' }], ...extra });
}

function enforceVerdict(c, k) {
  const { t, day, log } = c; const g = t.gov;
  if (k.verdict !== 'upheld') return;
  if (k.type === 'constitutional') {
    const law = g.laws.find((x) => x.id === k.law);
    if (law?.status === 'in_force') { law.status = 'struck_down'; law.ended = day; law.history.push({ day, event: 'Struck down', detail: k.court }); g.stats.struck += 1; log('judicial', `${k.court} strikes down ${law.name}`, { law: law.id }, -1); }
  } else if (k.type === 'corruption') {
    const officers = g.positions.filter((p) => p.role !== 'leader' && p.holder).sort((a, b) => a.holder.integrity - b.holder.integrity);
    const p = officers[0];
    if (p) { log('judicial', `${p.title} ${p.holder.name} removed after a corruption conviction`, {}, -1); p.holder = appoint(c, p.selection, p.salary, `replacement-${p.role}`); t.s.graftShock = -4; }
  }
}
export { addPosition };
