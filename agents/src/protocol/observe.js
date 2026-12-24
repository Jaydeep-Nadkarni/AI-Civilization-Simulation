import { KPIS, POLICIES, TAXES, CATALOGUE } from '@fourtowns/engine';

// Turns a snapshot into the compact message a model reads. Each call is self-contained: the model is
// not assumed to remember anything except the notes and history included here.

/** Always reported, as [value, change since the last decision]. */
export const CORE = {
  fin: ['treasury', 'revenue', 'expenditure', 'structuralBalance', 'debt', 'interestRate', 'taxCompliance'], econ: ['gdpDaily', 'gdpGrowth', 'inflation', 'businessConfidence'], pop: ['total'],
  labour: ['unemploymentRate', 'vacancies', 'skillShortage', 'unrest'], social: ['happiness', 'povertyRate', 'gini'], health: ['access', 'staffing', 'infected', 'medicineStock'], edu: ['pupils', 'capacity', 'quality', 'teacherGap'],
  agri: ['foodCover', 'foodSecurity', 'foodPrice', 'yieldFactor'], ind: ['output', 'capacity', 'utilisation'], trade: ['capacityUse', 'logisticsIndex'], energy: ['reliability', 'reserveMargin', 'renewableShare'], water: ['reservoirLevel', 'supplyRatio', 'sanitation'],
  housing: ['vacancyRate', 'affordability', 'homeless'], transport: ['congestion', 'roadCondition', 'freightCapacity', 'freightDemand'], env: ['pollution', 'wasteTreated', 'forestCover'], infra: ['condition', 'backlog'], gov: ['approval', 'stability', 'adminEfficiency', 'corruption', 'crimeRate', 'resolutionDays'], tech: ['level'], disaster: ['preparedness', 'unrepaired'],
};
const sig = (x) => { if (typeof x !== 'number') return x; const a = Math.abs(x); return a >= 1000 ? Math.round(x) : a >= 100 ? Math.round(x) : a >= 10 ? Math.round(x * 10) / 10 : Math.round(x * 100) / 100; };
const get = (s, id) => { const [d, n] = id.split('.'); return s.v[d]?.[n]; };

export const newMemory = () => ({ seen: null, seenDay: null, requests: [], notes: '', history: [], archive: {} });

function core(s, m) {
  const out = {};
  for (const d in CORE) { out[d] = {}; for (const n of CORE[d]) { const x = s.v[d][n]; const was = m.seen?.[`${d}.${n}`]; out[d][n] = was === undefined ? sig(x) : [sig(x), sig(x - was)]; } }
  return out;
}
/** Parameters outside the core that moved most since the last decision. */
function movers(s, m, n = 8) {
  if (!m.seen) return undefined;
  const inCore = new Set(Object.entries(CORE).flatMap(([d, xs]) => xs.map((x) => `${d}.${x}`))); const list = [];
  for (const id in m.seen) { if (inCore.has(id) || /Today$|^intl\.world|cum[A-Z]|birth|death|crew|temperature|rainfall|sunshine|wind/i.test(id)) continue; const a = m.seen[id]; const b = get(s, id); if (Math.abs(a) < 5 && Math.abs(b) < 5) continue; const r = Math.abs(b - a) / Math.max(5, Math.abs(a)); if (r > 0.12) list.push([id, a, b, r]); }
  return Object.fromEntries(list.sort((x, y) => y[3] - x[3]).slice(0, n).map(([id, a, b]) => [id, [sig(b), sig(b - a)]]));
}
const diff = (now, open) => Object.fromEntries([...new Set([...Object.keys(now), ...Object.keys(open)])].filter((k) => (now[k] ?? 0) !== (open[k] ?? 0)).map((k) => [k, now[k] ?? 0]));

export function buildObservation(s, m, opening) {
  const g = s.government; const k = g.constitution; const levers = {};
  for (const [id, l] of Object.entries(TAXES)) { const x = get(s, l.param); if (x !== opening.taxes[id]) levers[`tax_${id}`] = sig(x); }
  for (const [id, l] of Object.entries(POLICIES)) { const x = get(s, l.param); if (x !== opening.policies[id]) levers[id] = sig(x); }
  const price = Object.keys(CATALOGUE).reduce((a, t) => a + s.prices[t] / CATALOGUE[t].cost, 0) / Object.keys(CATALOGUE).length;
  const o = {
    town: s.name, id: s.town, day: s.day, date: s.date, days_left: s.daysLeft,
    score: { now: sig(s.score.total), change: m.seenScore === undefined ? undefined : sig(s.score.total - m.seenScore), weakest: KPIS.map((q) => [q.id, Math.round(s.score.parts[q.id])]).sort((a, b) => a[1] - b[1]).slice(0, 4), penalties: Object.keys(s.score.penalties).length ? Object.fromEntries(Object.entries(s.score.penalties).map(([a, b]) => [a, sig(b)])) : undefined },
    money: { free_to_spend: Math.round(s.funds.free), reserve_floor: s.funds.floor, committed_to_projects: Math.round(s.funds.committed), can_borrow: Math.round(s.v.fin.debtCeiling), building_price_index: sig(price) },
    construction: { crews: Math.round(s.v.infra.crew), crews_projects_could_use: Math.round(s.v.infra.crewDemand), public_projects: s.projects.filter((p) => p.owner === 'public').length },
    alerts: s.warnings.slice(0, 9).map((w) => `${w.severity}: ${w.text}`), state: core(s, m), moved: movers(s, m),
    crises: s.crises.map((c) => ({ id: c.id, kind: c.kind, days: s.day - c.since, severity: sig(c.severity), relief: sig(c.relief), causes: c.causes })), world: s.events.map((e) => (e.forecast ? `${e.name} expected around day ${e.start}` : `${e.name} since day ${e.start}, severity ${sig(e.severity)}: ${e.text}`)),
    opportunities: s.opportunities.map((x) => ({ event_id: x.id, name: x.name, cost: Math.round(x.cost), offer_ends_day: x.expires, takes_days: x.delay, lasts_days: x.lasts, effects: x.effects })),
    changed_from_opening: { levers, budgets: diff(s.budgets, opening.budgets), staff_targets: diff(s.staff, opening.staff), buildings: diff(s.buildings, opening.buildings) },
    projects: s.projects.map((p) => `${p.id} ${p.type} ${Math.round(p.progress * 100)}%${p.owner === 'public' ? '' : ' private'}`), roads_under_way: s.roads.length || undefined,
    damaged: s.damaged.length ? { count: s.damaged.length, public_repair_cost: Math.round(s.damaged.filter((d) => d.owner === 'public' && !d.ordered).reduce((a, d) => a + d.due, 0)) } : undefined,
    pending: s.pending.map((p) => `${p.label} ${sig(p.value)} on day ${p.day}`), loans: s.loans.map((l) => ({ outstanding: Math.round(l.outstanding), rate: l.rate, due: l.dueDay })),
    government: { type: k.governmentType, lawmaking: k.lawmaking, tax_authority: k.taxAuthority, departments: g.departments.map((d) => `${d.name} (${d.functions.join(',')}) head ability ${d.head}`), uncovered: undefined, legislature: g.legislature ? `${g.legislature.coalitionSeats}/${g.legislature.seats} seats support you` : undefined, courts: g.courts.map((c) => `${c.name} ${c.judges}`), laws: g.laws.map((l) => `${l.id} ${l.instrument} ${l.strength}`), bills: g.bills.map((b) => `${b.name}, decided day ${b.decide}`), decided: g.recent.map((b) => `${b.name}: ${b.status}`), emergency: g.emergency ? `until day ${g.emergency.until}` : undefined, next_selection_day: g.nextElectionDay ?? undefined },
    other_towns: s.diplomacy ? { public: s.others.map((x) => ({ id: x.id, name: x.name, population: x.population, gdp_per_capita: x.gdp_per_capita, government: x.government, reputation: x.reputation, relations: s.diplomacy.relations[x.id] })), proposals_to_you: s.diplomacy.proposals.map((p) => ({ proposal_id: p.id, from: p.from, treaty: p.type, terms: p.terms, message: p.text })), treaties: s.diplomacy.treaties.map((t) => `${t.id} ${t.type} with ${t.with} until day ${t.until}`), awaiting_reply: s.diplomacy.sent.map((p) => `${p.type} to ${p.to}`), sanctions_on_you: s.diplomacy.sanctionsOnUs.length ? s.diplomacy.sanctionsOnUs : undefined } : undefined,
    requested: m.requests.length ? Object.fromEntries(m.requests.map((d) => [d, Object.fromEntries(Object.entries(s.v[d] ?? {}).filter(([n]) => !(CORE[d] ?? []).includes(n)).map(([n, x]) => [n, sig(x)]))])) : undefined,
    last_decisions: m.history.length ? m.history : undefined, earlier_actions: Object.keys(m.archive).length ? m.archive : undefined, your_notes: m.notes || undefined,
  };
  return JSON.parse(JSON.stringify(o, (key, x) => (Array.isArray(x) && !x.length ? undefined : x && typeof x === 'object' && !Array.isArray(x) && !Object.keys(x).length ? undefined : x)));
}

/** Shorten an observation for a provider that caps input. Extra detail goes first, headline state never, and the model is told. */
export function fitObservation(o, maxChars) {
  const long = () => JSON.stringify(o).length > maxChars; const cut = [];
  while (o.requested && long()) { const k = Object.keys(o.requested).at(-1); delete o.requested[k]; cut.push(`requested ${k}`); if (!Object.keys(o.requested).length) delete o.requested; }
  for (const k of ['earlier_actions', 'moved']) if (o[k] && long()) { delete o[k]; cut.push(k); }
  if (o.last_decisions?.length > 2 && long()) { o.last_decisions = o.last_decisions.slice(-2); cut.push('older last_decisions'); }
  if (cut.length) o.left_out_for_length = cut; return o;
}

/** What the model may later compare against. Called once the observation has been sent. */
export function markSeen(s, m) {
  const seen = {}; for (const d in s.v) for (const n in s.v[d]) if (typeof s.v[d][n] === 'number') seen[`${d}.${n}`] = s.v[d][n];
  m.seen = seen; m.seenDay = s.day; m.seenScore = s.score.total;
}

/** Record how a decision was received. Recent ones stay readable; older ones collapse into counts. */
export function remember(m, decision, results, scoreThen, keep = 4) {
  const short = (r) => { const p = r.params ?? {}; const what = p.building ?? p.tax ?? p.function ?? p.policy ?? p.job ?? p.instrument ?? p.treaty ?? p.target ?? p.event_id ?? ''; const n = p.rate ?? p.per_day ?? p.value ?? p.amount ?? p.count ?? p.places ?? p.strength ?? ''; return `${r.type}${what ? ` ${what}` : ''}${n !== '' ? ` ${sig(n)}` : ''}${r.status === 'rejected' ? ` REJECTED: ${r.message}` : r.status === 'adjusted' ? ` adjusted: ${r.message}` : ''}`; };
  m.history.push({ day: decision.day, did: results.length ? results.map(short) : [decision.status === 'fallback' ? 'no valid reply; existing policy kept' : 'kept current policy'], score_then: sig(scoreThen) });
  while (m.history.length > keep) { const old = m.history.shift(); for (const x of old.did) { if (/REJECTED|no valid|kept current/.test(x)) continue; const key = x.split(' ').slice(0, 2).join(' '); m.archive[key] = (m.archive[key] ?? 0) + 1; } }
  const keys = Object.keys(m.archive); if (keys.length > 30) for (const x of keys.sort((a, b) => m.archive[a] - m.archive[b]).slice(0, keys.length - 30)) delete m.archive[x];
}
