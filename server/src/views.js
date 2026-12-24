import { CATALOGUE, CRISIS_INFO, EVENTS, warnings, mainChallenge } from '@fourtowns/engine';

// Read-only projections of a saved simulation state. They run on the live state inside a run's
// worker, or on the stored state of a run that is not playing.
const live = (state, town) => { const t = state.towns[town]; if (!t) throw Object.assign(new Error('Unknown town'), { status: 404 }); return t; };

export const VIEWS = {
  /** The whole apparatus of government for one town. */
  government(state, { town }) {
    const t = live(state, town); const g = t.gov; const v = t.v; const c = g.constitution;
    return {
      town, day: state.day, name: g.name, founded: g.founded, constitution: c, history: g.history, positions: g.positions, departments: g.departments.map((d) => ({ ...d, head: g.positions.find((p) => p.id === d.headPosition) ?? null, spending: d.functions.reduce((a, f) => a + (t.ledger.byFunction[f] ?? 0) / 100, 0), delivery: d.functions.length ? d.functions.reduce((a, f) => a + (t.impl[f] ?? 0), 0) / d.functions.length : 0 })), courts: g.courts, legislature: g.legislature, laws: g.laws, bills: g.bills.slice(-60), elections: g.elections, cases: g.cases.slice(-40), leaders: g.leaders, emergency: g.emergency, nextElectionDay: g.nextElectionDay, stats: g.stats, staff: t.staff,
      staffing: { admin: v.labour.adminStaff ?? null, police: v.labour.police, military: v.labour.military, emergency: v.labour.emergency ?? null },
    };
  },
  diplomacy(state) { const d = state.diplomacy; return { enabled: d.enabled, day: state.day, relations: d.relations, treaties: d.treaties, proposals: d.proposals.slice(-60), sanctions: d.sanctions, disputes: d.disputes, log: d.log.slice(-120) }; },
  /** One building with its money, crew and the decision that caused it. */
  building(state, { town, building }) {
    const t = live(state, town); const b = t.buildings.find((x) => x.id === Number(building)); if (!b) throw Object.assign(new Error('That building no longer exists'), { status: 404 });
    const def = CATALOGUE[b.type];
    return { ...b, day: state.day, name: def.name, category: def.category, description: def.description ?? null, effects: def.effects, staff: def.staff ?? null, jobs: def.jobs ?? 0, upkeepPerDay: def.upkeep, buildDays: def.days, listCost: def.cost, energy: def.energy, life: def.life, function: def.fn ?? null, events: t.spatial.filter((e) => e.id === b.id && !['road'].includes(e.kind)).slice(-12) };
  },
  /** What an observer should know first about each town. */
  overview(state) {
    return Object.fromEntries(Object.values(state.towns).map((t) => { const list = warnings(t.v); return [t.id, {
      name: t.name, challenge: mainChallenge(t.v, t.crises), warnings: list, crises: t.crises.map((x) => ({ id: x.id, name: x.name, kind: x.kind, since: x.since, severity: x.severity, relief: x.relief, causes: x.causes, help: CRISIS_INFO[x.kind]?.description ?? null })), crisisLog: t.crisisLog, opportunities: t.opportunities, loans: t.loans, pending: t.queue.map((q) => ({ day: q.day, label: q.label, value: q.value, param: q.param })),
      projects: t.buildings.filter((b) => ['proposed', 'approved', 'under_construction'].includes(b.status)).map((b) => ({ id: b.id, type: b.type, name: CATALOGUE[b.type].name, owner: b.owner, status: b.status, progress: b.progress, cost: b.cost, paid: b.paid, crew: b.crew, orderedDay: b.orderedDay, district: b.district, cause: b.cause })), works: t.works, budgets: t.spend, staff: t.staff, score: state.scores[t.id],
      buildings: count(t.buildings, 'type'), statuses: count(t.buildings, 'status'), districts: count(t.buildings, 'district'), demolished: t.spatial.filter((e) => e.kind === 'demolished').length,
    }]; }));
  },
  /** World conditions and events that observers may see: announced or begun, never the future. */
  world(state) { const w = state.world; return { day: state.day, weather: w.w, market: w.m, drought: w.droughtIndex, active: w.active.map((e) => ({ ...e, text: EVENTS[e.type].consequence, recovery: EVENTS[e.type].recovery })), announced: w.schedule.filter((e) => e.announced && e.start > state.day).map((e) => ({ id: e.id, type: e.type, name: e.name, start: e.start, polarity: e.polarity })) }; },
};
const count = (xs, k) => { const o = {}; for (const x of xs) o[x[k]] = (o[x[k]] ?? 0) + 1; return o; };
export const view = (state, name, args = {}) => { if (!Object.hasOwn(VIEWS, name)) throw Object.assign(new Error('Unknown view'), { status: 404 }); return VIEWS[name](state, args); };
