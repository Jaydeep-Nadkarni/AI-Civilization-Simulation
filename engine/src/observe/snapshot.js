import { PARAMS, getParam } from '../registry/index.js';
import { dateOf } from '../core/calendar.js';
import { sum } from '../core/util.js';
import { CATALOGUE, STATUS } from '../world/catalogue.js';
import { EVENTS } from '../events/catalogue.js';
import { visibleEvents } from '../events/world.js';
import { availableFunds, opportunityCost } from '../actions/execute.js';
import { publicProfile } from '../governance/diplomacy.js';
import { BUDGETED } from '../core/functions.js';
import { quote } from '../systems/construction.js';
import { warnings } from './warnings.js';

/**
 * Everything one government may know at the end of a day. All controllers, model or rules, read this
 * and nothing else. It holds no structural coefficients, no future events beyond the town's own
 * forecast, and nothing about other towns except their public profile.
 */
export function snapshot(sim, townId) {
  const t = sim.towns[townId]; const { v, gov: g } = t; const day = sim.day; const D = sim.diplomacy;
  const obs = {}; for (const p of PARAMS) if (p.observable) (obs[p.domain] ??= {})[p.name] = v[p.domain][p.name];
  const count = {}; for (const b of t.buildings) if (b.status === STATUS.OPERATIONAL) count[b.type] = (count[b.type] ?? 0) + 1;
  const price = {}; for (const k in CATALOGUE) price[k] = Math.round(quote(v, CATALOGUE[k].cost, t.mod));
  const mine = (x) => x.a === townId || x.b === townId;
  return structuredClone({
    town: townId, name: t.name, day, days: sim.config.days, date: dateOf(Math.max(1, day)).label, daysLeft: sim.config.days - day,
    v: obs, trend: t.trend, base: sim.base[townId], score: sim.scores[townId], funds: availableFunds(t), warnings: warnings(v),
    budgets: Object.fromEntries(BUDGETED.map((f) => [f.id, getParam(v, f.budget)])), allocations: Object.fromEntries(Object.entries(t.funds).filter(([, f]) => f.left > 0).map(([k, f]) => [k, Math.round(f.left)])),
    staff: t.staff, loans: t.loans, pending: t.queue.map((q) => ({ day: q.day, param: q.param, value: q.value, label: q.label })),
    buildings: count, prices: price,
    projects: t.buildings.filter((b) => b.status === STATUS.APPROVED || b.status === STATUS.BUILDING).map((b) => ({ id: b.id, type: b.type, owner: b.owner, progress: b.progress, cost: b.cost, paid: b.paid, ordered: b.orderedDay })),
    roads: t.works.map((w) => ({ id: w.id, tiles: w.tiles, progress: w.progress })),
    damaged: t.buildings.filter((b) => b.repairDue > 0).map((b) => ({ id: b.id, type: b.type, owner: b.owner, out: b.status === STATUS.DAMAGED, due: Math.round(b.repairDue), ordered: !!b.repairOrdered })),
    crises: t.crises.map((x) => ({ id: x.id, kind: x.kind, name: x.name, since: x.since, severity: x.severity, relief: x.relief, causes: x.causes })),
    events: visibleEvents(sim.world, v, day).filter((e) => !EVENTS[e.type].opportunity || e.start <= day).map((e) => ({ id: e.id, type: e.type, name: e.name, start: e.start, end: e.start <= day ? e.end : null, severity: e.severity, forecast: e.start > day, polarity: e.polarity, text: EVENTS[e.type].consequence, domains: EVENTS[e.type].domains })),
    opportunities: sim.world.active.filter((e) => EVENTS[e.type].opportunity && e.end > day && !t.opportunities.some((o) => o.event === e.id)).map((e) => ({ id: e.id, name: e.name, cost: opportunityCost(e), expires: e.end, delay: EVENTS[e.type].opportunity.delay, lasts: EVENTS[e.type].opportunity.lasts, effects: EVENTS[e.type].opportunity.effects })),
    taken: t.opportunities.map((o) => ({ name: o.name, start: o.start, until: o.until })),
    government: {
      founded: g.founded, constitution: g.constitution, departments: g.departments.map((d) => ({ name: d.name, functions: d.functions, head: g.positions.find((p) => p.id === d.headPosition)?.holder?.ability ?? null })),
      positions: g.positions.map((p) => ({ title: p.title, role: p.role, holder: p.holder?.name, ability: p.holder?.ability, integrity: p.holder?.integrity, salary: p.salary, since: p.holder?.since })), courts: g.courts.map((k) => ({ name: k.name, type: k.type, judges: k.judges.length })),
      legislature: g.legislature ? { name: g.legislature.name, seats: g.legislature.seats, coalition: g.legislature.coalition, coalitionSeats: g.legislature.coalitionSeats } : null, emergency: g.emergency, nextElectionDay: g.nextElectionDay,
      laws: g.laws.filter((l) => l.status === 'in_force').map((l) => ({ id: l.id, name: l.name, instrument: l.instrument, strength: l.strength, expires: l.expires })), bills: g.bills.filter((b) => b.status === 'pending').map((b) => ({ id: b.id, name: b.name, kind: b.kind, instrument: b.instrument, decide: b.decide, mechanism: b.mechanism })),
      recent: g.bills.filter((b) => b.status !== 'pending' && day - b.decided <= 10).map((b) => ({ name: b.name, status: b.status })),
    },
    others: D.enabled ? Object.values(sim.towns).filter((x) => x.id !== townId).map(publicProfile) : [],
    diplomacy: D.enabled ? { relations: Object.fromEntries(Object.entries(D.relations).filter(([k]) => k.split('|').includes(townId)).map(([k, x]) => [k.split('|').find((q) => q !== townId), Math.round(x)])), treaties: D.treaties.filter((x) => x.status === 'active' && mine(x)).map(({ id, type, a, b, until, terms }) => ({ id, type, with: a === townId ? b : a, until, terms })), proposals: D.proposals.filter((p) => p.status === 'open' && p.to === townId).map(({ id, from, type, terms, text, expires }) => ({ id, from, type, terms, text, expires })), sent: D.proposals.filter((p) => p.status === 'open' && p.from === townId).map(({ id, to, type }) => ({ id, to, type })), sanctionsOnUs: D.sanctions.filter((s) => s.to === townId).map((s) => s.from), sanctionsByUs: D.sanctions.filter((s) => s.from === townId).map((s) => s.to) } : null,
    news: t.log.filter((l) => ['world', 'crisis', 'disaster', 'political', 'judicial', 'legislation', 'fiscal'].includes(l.category)).slice(0, 14).map((l) => l.text),
    spendTotal: Math.round(sum(Object.values(t.spend))),
  });
}
