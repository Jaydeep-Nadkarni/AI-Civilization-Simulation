import { clamp } from '../core/util.js';
import { FUNCTION_IDS } from '../core/functions.js';
import { SELECTION_IDS, appoint } from './people.js';

export const LAWMAKING = ['legislature', 'executive_decree', 'council', 'referendum'];
export const AMENDMENT = ['legislature', 'executive_decree', 'council', 'referendum'];
export const FRANCHISE = ['universal', 'limited', 'none'];
export const RIGHTS = ['expression', 'property', 'privacy', 'assembly', 'fairTrial', 'welfare'];
export const COURT_TYPES = ['supreme', 'constitutional', 'civil', 'criminal', 'administrative', 'general'];
export const SECTIONS = ['principles', 'government', 'executive', 'legislative', 'judicial', 'rights', 'responsibilities', 'property', 'taxation', 'economy', 'defence', 'emergency', 'succession', 'elections', 'amendment', 'regional', 'other'];

const text = (x, max, fallback = '') => (typeof x === 'string' && x.trim() ? x.replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : fallback);
export { text as cleanText };

/** Administration that runs a town until it has founded its own government. */
export function provisionalDocument(name) {
  return {
    name, government_type: 'Provisional administration', principles: ['Keep essential services running until a government is founded'],
    leadership: { title: 'Administrator', selection: 'merit_appointment', term_days: 365 },
    legislature: { name: '', seats: 0, selection: 'none', pass_threshold_pct: 50, paid: false },
    lawmaking: 'executive_decree', tax_authority: 'executive',
    amendment: { mechanism: 'executive_decree', threshold_pct: 50 },
    judiciary: { independence: 45, review: false, appointment: 'executive', courts: [{ name: 'Town Court', type: 'general', judges: 1 }] },
    rights: { expression: 50, property: 50, privacy: 50, assembly: 50, fairTrial: 50, welfare: 40 }, franchise: 'none',
    participation: { assemblies: false, petitions: true, referendums: false }, decentralisation: 10,
    emergency: { allowed: true, max_days: 30, needs_approval: false }, military: { allowed: false },
    fiscal: { debt_ceiling_pct: 60, max_income_tax_pct: 45, min_reserve: 0 }, clauses: [],
    departments: [
      { name: 'Treasury Office', functions: ['finance', 'administration', 'foreign', 'commerce', 'industry', 'employment'], head_title: 'Treasurer' },
      { name: 'Works Office', functions: ['infrastructure', 'energy', 'water', 'transport', 'housing', 'environment', 'disaster'], head_title: 'Works Officer' },
      { name: 'Services Office', functions: ['health', 'education', 'welfare', 'safety', 'agriculture', 'research', 'justice'], head_title: 'Services Officer' },
    ],
    positions: [], staffing: {},
  };
}

/**
 * Turn an untrusted founding document into a valid one. Every change made is reported, so the record
 * shows exactly what the author asked for and what the engine accepted.
 */
export function sanitiseFounding(raw, fallbackName) {
  const notes = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, notes: ['Founding document is not an object'] };
  const num = (x, lo, hi, d, label) => {
    const n = typeof x === 'string' ? Number(x) : x;
    if (typeof n !== 'number' || !Number.isFinite(n)) { if (x !== undefined) notes.push(`${label}: not a number, used ${d}`); return d; }
    const y = clamp(n, lo, hi);
    if (y !== n) notes.push(`${label}: ${n} limited to ${y}`);
    return y;
  };
  const pick = (x, list, d, label) => { if (list.includes(x)) return x; if (x !== undefined) notes.push(`${label}: "${String(x).slice(0, 40)}" not recognised, used ${d}`); return d; };
  const bool = (x, d) => (typeof x === 'boolean' ? x : d);
  const o = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});

  const type = text(raw.government_type, 80);
  if (!type) return { ok: false, notes: ['government_type is required'] };
  const lead = o(raw.leadership); const leg = o(raw.legislature); const jud = o(raw.judiciary); const am = o(raw.amendment); const em = o(raw.emergency); const fi = o(raw.fiscal); const pa = o(raw.participation);

  const seats = Math.round(num(leg.seats, 0, 31, 0, 'legislature.seats'));
  let lawmaking = pick(raw.lawmaking, LAWMAKING, seats > 0 ? 'legislature' : 'executive_decree', 'lawmaking');
  if (lawmaking === 'legislature' && seats === 0) { lawmaking = 'executive_decree'; notes.push('lawmaking: no legislature exists, used executive_decree'); }
  let amendMech = pick(am.mechanism, AMENDMENT, lawmaking, 'amendment.mechanism');
  if (amendMech === 'legislature' && seats === 0) { amendMech = 'executive_decree'; notes.push('amendment: no legislature exists, used executive_decree'); }
  let taxAuthority = pick(raw.tax_authority, ['executive', 'legislature'], seats > 0 ? 'legislature' : 'executive', 'tax_authority');
  if (taxAuthority === 'legislature' && seats === 0) { taxAuthority = 'executive'; notes.push('tax_authority: no legislature exists, used executive'); }

  const courts = (Array.isArray(jud.courts) ? jud.courts : []).slice(0, 6).map((x, i) => ({ name: text(o(x).name, 60, `Court ${i + 1}`), type: pick(o(x).type, COURT_TYPES, 'general', `court ${i + 1} type`), judges: Math.round(num(o(x).judges, 1, 9, 1, `court ${i + 1} judges`)) }));
  let judges = courts.reduce((s, x) => s + x.judges, 0);
  while (judges > 14) { const big = courts.reduce((a, b) => (b.judges > a.judges ? b : a)); big.judges -= 1; judges -= 1; }

  const taken = new Set();
  const departments = (Array.isArray(raw.departments) ? raw.departments : []).slice(0, 16).map((d, i) => {
    const fns = (Array.isArray(o(d).functions) ? d.functions : []).filter((f) => {
      if (!FUNCTION_IDS.includes(f)) { notes.push(`department ${i + 1}: unknown function "${String(f).slice(0, 30)}" ignored`); return false; }
      if (taken.has(f)) { notes.push(`department ${i + 1}: ${f} already assigned, ignored`); return false; }
      taken.add(f); return true;
    });
    return { name: text(o(d).name, 60, `Department ${i + 1}`), functions: fns, head_title: text(o(d).head_title, 50, 'Head'), salary: num(o(d).salary, 300, 6000, 1300, `department ${i + 1} salary`), selection: pick(o(d).selection, SELECTION_IDS, 'executive_appointment', `department ${i + 1} selection`) };
  }).filter((d, i) => { if (d.functions.length) return true; notes.push(`department ${i + 1} (${d.name}): no functions, not created`); return false; });
  if (!departments.length) return { ok: false, notes: [...notes, 'At least one department with valid functions is required'] };
  const missing = FUNCTION_IDS.filter((f) => !taken.has(f));
  if (!raw.military?.allowed) missing.splice(0, missing.length, ...missing.filter((id) => id !== 'defence'));
  if (missing.length) notes.push(`No department covers: ${missing.join(', ')}`);

  const positions = (Array.isArray(raw.positions) ? raw.positions : []).slice(0, 14).map((p, i) => ({
    title: text(o(p).title, 60, `Officer ${i + 1}`), role: pick(o(p).role, ['deputy', 'advisor', 'oversight', 'regional', 'coordination', 'spokesperson'], 'advisor', `position ${i + 1} role`),
    reports_to: text(o(p).reports_to, 60, ''), salary: num(o(p).salary, 300, 6000, 1100, `position ${i + 1} salary`), selection: pick(o(p).selection, SELECTION_IDS, 'executive_appointment', `position ${i + 1} selection`),
  }));
  const st = o(raw.staffing); const staffing = {};
  for (const [k, hi] of [['admin', 60], ['police', 60], ['military', 120], ['emergency', 40], ['scientists', 40], ['engineers', 60]]) if (st[k] !== undefined) staffing[k] = Math.round(num(st[k], 0, hi, 0, `staffing.${k}`));
  const militaryAllowed = bool(o(raw.military).allowed, false);
  if (staffing.military && !militaryAllowed) { delete staffing.military; notes.push('staffing.military ignored: the constitution does not allow a military'); }

  const doc = {
    name: text(raw.name, 60, fallbackName), government_type: type,
    principles: (Array.isArray(raw.principles) ? raw.principles : []).slice(0, 6).map((x) => text(x, 140)).filter(Boolean),
    leadership: { title: text(lead.title, 50, 'Leader'), selection: pick(lead.selection, SELECTION_IDS, 'merit_appointment', 'leadership.selection'), term_days: Math.round(num(lead.term_days, 0, 3650, 365, 'leadership.term_days')), salary: num(lead.salary, 300, 8000, 2000, 'leadership.salary') },
    legislature: { name: text(leg.name, 60, seats ? 'Assembly' : ''), seats, selection: pick(leg.selection, ['election', 'appointment', 'sortition', 'none'], seats ? 'election' : 'none', 'legislature.selection'), pass_threshold_pct: num(leg.pass_threshold_pct, 50, 90, 50, 'legislature.pass_threshold_pct'), paid: bool(leg.paid, false) },
    lawmaking, tax_authority: taxAuthority,
    amendment: { mechanism: amendMech, threshold_pct: num(am.threshold_pct, 50, 90, 66, 'amendment.threshold_pct') },
    judiciary: { independence: num(jud.independence, 0, 100, 50, 'judiciary.independence'), review: bool(jud.review, false), appointment: pick(jud.appointment, ['executive', 'legislature', 'merit_commission', 'election'], 'executive', 'judiciary.appointment'), courts },
    rights: Object.fromEntries(RIGHTS.map((r) => [r, num(o(raw.rights)[r] ?? (r === 'fairTrial' ? o(raw.rights).fair_trial : undefined), 0, 100, 50, `rights.${r}`)])),
    franchise: pick(raw.franchise, FRANCHISE, 'universal', 'franchise'),
    participation: { assemblies: bool(pa.assemblies, false), petitions: bool(pa.petitions, true), referendums: bool(pa.referendums, false) },
    decentralisation: num(raw.decentralisation, 0, 100, 25, 'decentralisation'),
    emergency: { allowed: bool(em.allowed, true), max_days: Math.round(num(em.max_days, 1, 120, 30, 'emergency.max_days')), needs_approval: bool(em.needs_approval, false) },
    military: { allowed: militaryAllowed },
    fiscal: { debt_ceiling_pct: num(fi.debt_ceiling_pct, 0, 60, 40, 'fiscal.debt_ceiling_pct'), max_income_tax_pct: num(fi.max_income_tax_pct, 0, 45, 45, 'fiscal.max_income_tax_pct'), min_reserve: num(fi.min_reserve, 0, 50000000, 0, 'fiscal.min_reserve') },
    clauses: (Array.isArray(raw.clauses) ? raw.clauses : []).slice(0, 14).map((x) => ({ section: pick(o(x).section, SECTIONS, 'other', 'clause section'), title: text(o(x).title, 80, 'Clause'), text: text(o(x).text, 400) })).filter((x) => x.text),
    departments, positions, staffing,
  };
  return { ok: true, doc, notes };
}

/** Build institutions from a valid document. */
export function establish(c, doc, { provisional = false } = {}) {
  const { t, day } = c;
  const old = t.gov;
  const g = {
    founded: !provisional, foundedDay: provisional ? null : day, personSeq: old?.personSeq ?? 0, seq: old?.seq ?? 1,
    name: doc.name, constitution: null, history: old?.history ?? [], positions: [], departments: [], courts: [], legislature: null, laws: old?.laws ?? [], bills: [], elections: old?.elections ?? [],
    cases: old?.cases ?? [], leaders: old?.founded ? old.leaders : [], emergency: null, fidelity: old?.fidelity ?? 70, continuity: provisional ? 0 : 9, nextElectionDay: null,
    stats: old?.stats ?? { passed: 0, rejected: 0, struck: 0, casesFiled: 0, casesResolved: 0, amendments: 0, turnout: [] },
  };
  t.gov = g;
  g.constitution = toConstitution(doc);
  const leaderPos = addPosition(c, { title: doc.leadership.title, role: 'leader', department: null, reportsTo: null, salary: doc.leadership.salary ?? 1500, selection: doc.leadership.selection });
  g.leaders.push({ name: leaderPos.holder.name, title: leaderPos.title, from: day, to: null, how: doc.leadership.selection });
  for (const p of doc.positions) if (p.role === 'deputy') addPosition(c, { ...p, department: null, reportsTo: leaderPos.id });
  for (const d of doc.departments) createDepartment(c, d, leaderPos.id);
  for (const p of doc.positions) {
    if (p.role === 'deputy') continue;
    const boss = g.positions.find((x) => x.title.toLowerCase() === p.reports_to.toLowerCase()) ?? leaderPos;
    addPosition(c, { ...p, department: boss.department, reportsTo: boss.id });
  }
  if (doc.legislature.seats > 0) g.legislature = { name: doc.legislature.name, seats: doc.legislature.seats, selection: doc.legislature.selection, paidMembers: doc.legislature.paid ? doc.legislature.seats : 0, salary: 420, factions: [], sessions: 0, coalition: [] };
  for (const x of doc.judiciary.courts) createCourt(c, x);
  for (const k in doc.staffing) t.staff[k] = doc.staffing[k];
  if (doc.leadership.term_days > 0) g.nextElectionDay = day + doc.leadership.term_days;
  if (g.legislature) seatLegislature(c, 55);
  if (!provisional) g.history.push({ version: 1, day, title: 'Constitution adopted', path: null, previous: null, next: null, reason: 'Founding', authority: 'Founding convention', approval: 'Founding convention' });
  return g;
}

function toConstitution(doc) {
  return {
    version: 1, name: doc.name, governmentType: doc.government_type, principles: doc.principles,
    leadership: { title: doc.leadership.title, selection: doc.leadership.selection, termDays: doc.leadership.term_days },
    legislature: { exists: doc.legislature.seats > 0, name: doc.legislature.name, seats: doc.legislature.seats, selection: doc.legislature.selection, passThreshold: doc.legislature.pass_threshold_pct },
    lawmaking: doc.lawmaking, taxAuthority: doc.tax_authority,
    amendment: { mechanism: doc.amendment.mechanism, threshold: doc.amendment.threshold_pct },
    judiciary: { independence: doc.judiciary.independence, review: doc.judiciary.review, appointment: doc.judiciary.appointment },
    rights: { ...doc.rights }, franchise: doc.franchise, participation: { ...doc.participation }, decentralisation: doc.decentralisation,
    emergency: { allowed: doc.emergency.allowed, maxDays: doc.emergency.max_days, needsApproval: doc.emergency.needs_approval },
    military: { allowed: doc.military.allowed }, fiscal: { debtCeilingPct: doc.fiscal.debt_ceiling_pct, maxIncomeTaxPct: doc.fiscal.max_income_tax_pct, minReserve: doc.fiscal.min_reserve },
    clauses: doc.clauses,
  };
}

export function addPosition(c, { title, role, department, reportsTo, salary, selection }) {
  const g = c.t.gov;
  const p = { id: `P${g.seq++}`, title, role, department, reportsTo, salary: Math.round(salary), selection, holder: null, created: c.day };
  p.holder = appoint(c, selection, salary, `${role}-${g.positions.length}`);
  g.positions.push(p);
  return p;
}

export function createDepartment(c, d, reportsTo) {
  const g = c.t.gov;
  const dep = { id: `D${g.seq++}`, name: d.name, functions: [...d.functions], created: c.day, headPosition: null };
  g.departments.push(dep);
  const head = addPosition(c, { title: d.head_title || 'Head', role: 'head', department: dep.id, reportsTo, salary: d.salary ?? 1300, selection: d.selection ?? 'executive_appointment' });
  dep.headPosition = head.id;
  return dep;
}

export function createCourt(c, { name, type, judges }) {
  const g = c.t.gov;
  const how = { executive: 'executive_appointment', legislature: 'legislative_election', merit_commission: 'merit_appointment', election: 'popular_election' }[g.constitution.judiciary.appointment];
  const court = { id: `C${g.seq++}`, name, type, salary: 1500, created: c.day, judges: [] };
  for (let i = 0; i < judges; i++) court.judges.push(appoint(c, how, 1500, `judge-${g.courts.length}-${i}`));
  g.courts.push(court);
  return court;
}

const FACTION_NAMES = { alpha: ['Civic Union', 'Growers League', 'Free Trade Bloc', 'Commons'], beta: ['People\'s Front', 'Garden Party', 'Merchants Guild', 'Workers List'], gamma: ['Charter Group', 'Mill Alliance', 'New Path', 'Elders'], delta: ['Municipal List', 'Ratepayers', 'Labour Ward', 'Rural Ward'] };

/** Fill seats. Elected chambers follow approval; appointed ones follow the leader; lots are neutral. */
export function seatLegislature(c, approval) {
  const { t, u } = c; const g = t.gov; const leg = g.legislature;
  const names = FACTION_NAMES[t.id] ?? FACTION_NAMES.delta;
  const lead = leg.selection === 'appointment' ? 0.72 : leg.selection === 'sortition' ? 0.4 : clamp(0.2 + approval / 170, 0.18, 0.62);
  const w = [lead, (1 - lead) * (0.3 + 0.25 * u('faction-b')), (1 - lead) * (0.2 + 0.25 * u('faction-c')), 0];
  w[3] = Math.max(0.02, 1 - w[0] - w[1] - w[2]);
  const raw = w.map((x) => x * leg.seats); const seats = raw.map(Math.floor);
  let left = leg.seats - seats.reduce((a, b) => a + b, 0);
  for (const i of raw.map((x, i2) => [x - Math.floor(x), i2]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).map((x) => x[1])) { if (left <= 0) break; seats[i] += 1; left -= 1; }
  leg.factions = names.map((name, i) => ({ name, seats: seats[i] })).filter((f) => f.seats > 0);
  // Government formation: the leader's faction adds partners until it holds a majority.
  const need = Math.floor(leg.seats / 2) + 1;
  const coalition = [names[0]]; let have = seats[0];
  for (const f of leg.factions.slice(1).sort((a, b) => b.seats - a.seats)) { if (have >= need) break; coalition.push(f.name); have += f.seats; }
  leg.coalition = coalition; leg.coalitionSeats = have;
  return leg;
}
