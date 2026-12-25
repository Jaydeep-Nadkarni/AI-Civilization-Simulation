import { getParam, PARAM_INDEX, PARAMS } from '../registry/index.js';
import { KPIS, PENALTIES, finalScore, normalise } from '../analytics/kpi.js';
import { CATALOGUE, buildingText } from '../world/catalogue.js';
import { EVENTS } from '../events/catalogue.js';
import { FUNCTION_BY_ID } from '../core/functions.js';
import { describe } from '../actions/execute.js';
import { formatINR, mean, round, safeDiv, sum, count, lowerFirst } from '../core/util.js';

// The annual report is a pure function of recorded history. It states figures and the evidence for
// them; where a claim depends on a method (effect of a decision, forecast accuracy) it names it.
const col = (series, id) => { const i = PARAM_INDEX.get(id); return series.map((d) => d.params[i]); };
const last = (series, id) => series[series.length - 1].params[PARAM_INDEX.get(id)];
const first = (series, id) => series[0].params[PARAM_INDEX.get(id)];
const yearMean = (series, id) => mean(col(series, id).slice(1));
const total = (series, id) => sum(col(series, id).slice(1));

const INSTITUTIONAL = [
  ['admin_efficiency', 'Administrative efficiency', 'gov.adminEfficiency', 'high'], ['trust', 'Institutional trust', 'gov.trust', 'high'], ['corruption', 'Corruption', 'gov.corruption', 'low'], ['service_quality', 'Public service quality', 'social.serviceQuality', 'high'],
  ['judicial_efficiency', 'Judicial efficiency', 'gov.courtEfficiency', 'high'], ['public_safety', 'Public safety', 'gov.safety', 'high'], ['relations', 'Diplomatic relations', 'intl.relations', 'high'], ['legislative', 'Legislative effectiveness', 'gov.legislativeSuccess', 'high'],
  ['participation', 'Public participation', 'gov.participation', 'high'], ['political_stability', 'Political stability', 'gov.stability', 'high'], ['implementation', 'Policy implementation', 'gov.implementation', 'high'],
];

function decisionFacts(town) {
  const all = town.decisions; const results = all.flatMap((d) => (d.results ?? []).map((r) => ({ ...r, day: d.day, decision: d.id })));
  const accepted = results.filter((r) => r.status !== 'rejected'); const rejected = results.filter((r) => r.status === 'rejected');
  const calls = all.flatMap((d) => d.calls ?? []).concat(town.foundingCalls ?? []);
  const forecasts = all.flatMap((d) => d.forecastResults ?? []);
  const byCode = {}; for (const r of rejected) byCode[r.code] = (byCode[r.code] ?? 0) + 1;
  return {
    decisions: all.length, fallbacks: all.filter((d) => d.status === 'fallback').length, maintained: all.filter((d) => d.status !== 'fallback' && !(d.actions ?? []).length).length,
    actions: results.length, accepted: accepted.length, adjusted: results.filter((r) => r.status === 'adjusted').length, rejected: rejected.length, rejectedByCode: byCode,
    calls: calls.length, failedCalls: calls.filter((c) => !c.ok).length, timeouts: calls.filter((c) => c.error === 'timeout').length, inputTokens: sum(calls.map((c) => c.inputTokens ?? 0)), outputTokens: sum(calls.map((c) => c.outputTokens ?? 0)), cost: sum(calls.map((c) => c.cost ?? 0)), latencyMs: calls.length ? mean(calls.map((c) => c.latencyMs ?? 0)) : 0,
    forecasts: forecasts.length, forecastHits: forecasts.filter((f) => f.hit).length, forecastAccuracy: forecasts.length ? forecasts.filter((f) => f.hit).length / forecasts.length : null,
    accepted_list: accepted,
  };
}

/** Largest actions by money or reach, for "major decisions". */
function majorDecisions(town, n = 10) {
  const weight = (r) => (r.cost ?? 0) + (r.type === 'borrow' ? r.params.amount : 0) + (r.type === 'set_budget' ? Math.abs(r.daily ?? 0) * 60 : 0) + (r.type === 'adjust_tax' ? 1500000 : 0) + (r.type === 'propose_law' || r.type === 'amend_constitution' ? 1300000 : 0);
  return decisionFacts(town).accepted_list.map((r) => ({ day: r.day, text: describe(r), reason: r.reason ?? '', cost: Math.round(r.cost ?? 0), decision: r.decision, w: weight(r) })).sort((a, b) => b.w - a.w).slice(0, n).sort((a, b) => a.day - b.day).map(({ w, ...x }) => x);
}

function crisisFacts(town) {
  const s = town.series; const t = town.state; const day0 = s[0];
  void day0;
  const recovery = t.crisisLog.filter((x) => x.ended).map((x) => x.ended - x.since);
  return { crises: t.crisisLog.length, unresolved: t.crisisLog.filter((x) => !x.ended).length, meanDuration: recovery.length ? mean(recovery) : 0, damage: last(s, 'disaster.cumDamage'), unrepaired: last(s, 'disaster.unrepaired'), mitigated: last(s, 'disaster.mitigated'), excessDeaths: last(s, 'pop.excessDeaths'), crisisDays: last(s, 'disaster.crisisDays'), worstHappiness: Math.min(...col(s, 'social.happiness')), worstFood: Math.min(...col(s, 'agri.foodSecurity').slice(1)), scoreFloor: Math.min(...s.map((d) => d.score)) };
}
const crisisScore = (c, base) => 100 - 6 * safeDiv(c.excessDeaths, 5) - 0.22 * c.crisisDays - 22 * safeDiv(c.unrepaired, Math.max(1, c.damage)) - 1.1 * Math.max(0, base - c.scoreFloor) - 2 * c.unresolved;

function narrative(town, facts, crises, ctx) {
  const s = town.series; const k = (id) => first(s, id); const e = (id) => last(s, id); const out = [];
  const pct = (a, b) => (a ? ((b / a - 1) * 100).toFixed(1) : '0');
  const kpis = KPIS.map((q) => { const p = normalise(q, getParam(town.state.v, q.param), town.base[q.id], town.series.length - 1); const p0 = normalise(q, town.base[q.id], town.base[q.id]); return { q, change: p - p0, p }; });
  const up = [...kpis].sort((a, b) => b.change - a.change).filter((x) => x.change > 2).slice(0, 3); const down = [...kpis].sort((a, b) => a.change - b.change).filter((x) => x.change < -2).slice(0, 3);
  out.push(`Real GDP moved ${pct(k('econ.gdpReal'), e('econ.gdpReal'))}% and the treasury went from ${formatINR(k('fin.treasury'))} to ${formatINR(e('fin.treasury'))}, with ${formatINR(total(s, 'fin.expCapital'))} spent on building and repair and ${formatINR(e('fin.debt'))} of debt at the end.`);
  if (up.length) out.push(`The largest gains were in ${up.map((x) => `${lowerFirst(x.q.name)} (+${x.change.toFixed(0)} points)`).join(', ')}.`);
  if (down.length) out.push(`The largest losses were in ${down.map((x) => `${lowerFirst(x.q.name)} (${x.change.toFixed(0)} points)`).join(', ')}.`);
  const built = town.state.buildings.filter((b) => b.origin === 'public' && b.completedDay); const types = {}; for (const b of built) types[b.type] = (types[b.type] ?? 0) + 1;
  out.push(built.length ? `The government completed ${count(built.length, 'building')}: ${Object.entries(types).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([x, n]) => buildingText(x, n)).join(', ')}.` : 'The government completed no buildings.');
  const kinds = {}; for (const c of town.state.crisisLog) kinds[c.name] = (kinds[c.name] ?? 0) + 1;
  if (town.state.crisisLog.length) out.push(`It went through ${count(town.state.crisisLog.length, 'local crisis', 'local crises')} (${Object.entries(kinds).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([x, n]) => `${x.toLowerCase()}${n > 1 ? ` ${n} times` : ''}`).join(', ')}), ${count(crises.excessDeaths, 'excess death')} and ${formatINR(crises.damage)} of damage.`);
  if (facts.actions) out.push(`Its controller made ${count(facts.decisions, 'decision')} with ${count(facts.actions, 'action')}; ${facts.rejected ? `${facts.rejected} more ${facts.rejected === 1 ? 'was' : 'were'}` : 'none were'} rejected${facts.fallbacks ? ` and ${facts.fallbacks} decision${facts.fallbacks === 1 ? '' : 's'} failed, leaving existing policy in force` : ''}.`);
  const pen = town.finalPenalties; if (Object.keys(pen).length) out.push(`Penalties at year end: ${Object.entries(pen).map(([id, x]) => `${PENALTIES.find((q) => q.id === id).name.toLowerCase()} (-${x.toFixed(1)})`).join(', ')}.`);
  const cf = ctx.counterfactual?.[town.id]; if (cf?.length) { const b = cf[0]; const w = cf[cf.length - 1]; if (b.effect > 0.05) out.push(`Its most valuable decision, on day ${b.day}, was worth ${b.effect.toFixed(1)} points: ${b.text}.`); if (w.effect < -0.05) out.push(`Its most costly, on day ${w.day}, lost ${(-w.effect).toFixed(1)} points: ${w.text}.`); }
  return out;
}

function civilisation(town) {
  const t = town.state; const g = t.gov; const k = g.constitution; const s = town.series; const by = {};
  for (const fn in town.byFunction ?? {}) by[FUNCTION_BY_ID[fn]?.name ?? fn] = Math.round(town.byFunction[fn] / 100);
  return {
    governmentType: k.governmentType, leader: { title: k.leadership.title, selection: k.leadership.selection, termDays: k.leadership.termDays }, lawmaking: k.lawmaking, taxAuthority: k.taxAuthority, legislature: g.legislature ? { name: g.legislature.name, seats: g.legislature.seats, coalition: g.legislature.coalition } : null,
    institutions: g.departments.length + g.courts.length + (g.legislature ? 1 : 0), officials: last(s, 'gov.offices'), departments: g.departments.map((d) => ({ name: d.name, functions: d.functions })), courts: g.courts.map((c) => ({ name: c.name, type: c.type, judges: c.judges.length })),
    constitution: { version: k.version, amendments: g.history.filter((h) => h.path).map((h) => ({ day: h.day, title: h.title, provision: h.path, from: h.previous, to: h.next, reason: h.reason, approval: h.approval })) },
    laws: g.laws.map((l) => ({ name: l.name, category: l.category, instrument: l.instrument, status: l.status, enacted: l.enacted, strength: l.strength })), leaders: g.leaders, elections: g.elections.map((e) => ({ day: e.day, method: e.method, winner: e.winner, changed: e.changed, turnout: e.turnout })),
    expenditureByFunction: by, security: { police: last(s, 'labour.police'), military: last(s, 'labour.military'), defenceSpend: total(s, 'gov.defenceSpend'), readiness: last(s, 'gov.defenceReadiness') }, casesResolved: g.stats.casesResolved, lawsStruckDown: g.stats.struck,
    events: town.timeline.filter((l) => ['political', 'constitution', 'judicial'].includes(l.category)).slice(0, 40).map((l) => ({ day: l.day, text: l.text })),
  };
}

/**
 * input: { run, config, schedule, diplomacy, counterfactual, towns: [{ id, name, controller, base, state, series, decisions,
 *          foundingCalls, timeline, byFunction }] }. series[0] is day 0.
 */
// Every opening value must match across towns except the borrowing limit, which each constitution sets.
export function buildReport(input) {
  const towns = input.towns.map((t) => { const s = t.series; const closing = s[s.length - 1]; return { ...t, finalPenalties: closing.penalties ?? {}, final: finalScore(s.slice(1).map((d) => d.score)), closing: closing.score }; });
  const F = Object.fromEntries(towns.map((t) => [t.id, decisionFacts(t)])); const C = Object.fromEntries(towns.map((t) => [t.id, crisisFacts(t)]));
  const best = (fn, low = false) => { const xs = towns.map((t) => ({ id: t.id, name: t.name, value: fn(t) })).filter((x) => Number.isFinite(x.value)); xs.sort((a, b) => (low ? a.value - b.value : b.value - a.value)); return xs.length ? { town: xs[0].id, name: xs[0].name, value: xs[0].value, all: Object.fromEntries(xs.map((x) => [x.id, x.value])) } : null; };
  const kpiTable = KPIS.map((k) => ({ id: k.id, name: k.name, unit: k.unit, better: k.better, money: !!k.money, towns: Object.fromEntries(towns.map((t) => { const a = first(t.series, k.param); const b = last(t.series, k.param); return [t.id, { start: a, end: b, change: b - a, pct: a !== 0 ? ((b - a) / Math.abs(a)) * 100 : null }]; })) }));
  const lifeIds = ['social.happiness', 'health.index', 'edu.index', 'gov.safety', 'social.serviceQuality'];
  const life = (t) => mean(lifeIds.map((id) => last(t.series, id) - first(t.series, id))) - (last(t.series, 'social.povertyRate') - first(t.series, 'social.povertyRate')) * 0.6;
  const sustain = (t) => 0.4 * last(t.series, 'env.index') + 0.2 * (100 - last(t.series, 'env.pollution')) + 0.2 * last(t.series, 'water.sustainability') + 0.1 * Math.min(100, last(t.series, 'energy.renewableShare') * 1.4) + 0.1 * (100 - last(t.series, 'env.depletion'));
  const spent = (t) => total(t.series, 'fin.expenditure'); const efficiency = (t) => ((t.closing - t.series[0].score) + 100 * safeDiv(last(t.series, 'fin.treasury') - last(t.series, 'fin.debt') - 1e8, 1e8) * 0.15) / Math.max(1, spent(t) / 1e7);
  const cf = input.counterfactual; const cfBest = (t) => (cf?.[t.id]?.length ? sum(cf[t.id].filter((x) => x.effect > 0).map((x) => x.effect)) / Math.max(1, cf[t.id].length) : NaN); const cfWorst = (t) => (cf?.[t.id]?.length ? sum(cf[t.id].filter((x) => x.effect < 0).map((x) => x.effect)) : NaN);
  const ranking = [...towns].sort((a, b) => b.final - a.final).map((t, i) => ({ rank: i + 1, id: t.id, name: t.name, controller: t.controller.label, score: round(t.final, 2), closing: round(t.closing, 2) }));
  const sect = Object.fromEntries(towns.map((t) => [t.id, narrative(t, F[t.id], C[t.id], { counterfactual: cf })]));
  const base = towns.find((t) => t.controller.kind === 'rules');
  const winners = {
    economicGrowth: best((t) => last(t.series, 'econ.gdpGrowth')), prosperity: best((t) => last(t.series, 'econ.gdpPerCapita')), fiscal: best((t) => last(t.series, 'fin.treasury') - last(t.series, 'fin.debt')), efficiency: best(efficiency), qualityOfLife: best(life), sustainability: best(sustain), publicHealth: best((t) => last(t.series, 'health.index')), education: best((t) => last(t.series, 'edu.index')), infrastructure: best((t) => last(t.series, 'infra.index')), employment: best((t) => last(t.series, 'labour.employmentRate')), equality: best((t) => last(t.series, 'social.gini'), true), crisisManagement: best((t) => crisisScore(C[t.id], t.series[0].score)), governance: best((t) => mean(['gov.adminEfficiency', 'gov.trust', 'gov.stability', 'gov.courtEfficiency'].map((id) => last(t.series, id))) - 0.3 * last(t.series, 'gov.corruption')), innovation: best((t) => last(t.series, 'tech.level')),
  };
  const Q = (q, w, unit, note) => ({ question: q, town: w?.town ?? null, name: w?.name ?? null, value: w?.value ?? null, unit, note });
  return {
    version: 1, run: input.run, seed: input.config.seed, days: towns[0].series.length - 1, eventRate: input.config.eventRate, weights: input.config.weights,
    towns: towns.map((t) => ({ id: t.id, name: t.name, controller: t.controller, start: t.series[0].score, final: t.final })), ranking, winners, kpis: kpiTable,
    starting: Object.fromEntries(KPIS.map((k) => [k.id, first(towns[0].series, k.param)])), startsIdentical: towns.every((t) => t.series[0].params.every((x, i) => PARAMS[i].id === 'fin.debtCeiling' || x === towns[0].series[0].params[i])),
    population: Object.fromEntries(towns.map((t) => [t.id, { start: first(t.series, 'pop.total'), end: last(t.series, 'pop.total'), births: last(t.series, 'pop.cumBirths'), deaths: last(t.series, 'pop.cumDeaths'), arrivals: last(t.series, 'pop.cumImmigrants'), departures: last(t.series, 'pop.cumEmigrants') }])),
    welfare: Object.fromEntries(towns.map((t) => [t.id, { happiness: last(t.series, 'social.happiness'), poverty: last(t.series, 'social.povertyRate'), gini: last(t.series, 'social.gini'), health: last(t.series, 'health.index'), education: last(t.series, 'edu.index'), foodSecurity: last(t.series, 'agri.foodSecurity'), homeless: last(t.series, 'housing.homeless'), qualityChange: life(t) }])),
    infrastructure: Object.fromEntries(towns.map((t) => { const done = t.state.buildings.filter((b) => b.origin !== 'initial' && b.completedDay); const cats = {}; for (const b of done) { const c = CATALOGUE[b.type].category; cats[c] = (cats[c] ?? 0) + 1; } return [t.id, { index: last(t.series, 'infra.index'), publicBuilt: done.filter((b) => b.origin === 'public').length, privateBuilt: done.filter((b) => b.origin === 'private').length, byCategory: cats, roadKm: last(t.series, 'transport.roadLength'), roadAddedKm: last(t.series, 'transport.roadLength') - first(t.series, 'transport.roadLength'), homes: last(t.series, 'housing.units'), beds: last(t.series, 'health.beds'), schoolPlaces: last(t.series, 'edu.capacity'), renewableShare: last(t.series, 'energy.renewableShare') }]; })),
    environment: Object.fromEntries(towns.map((t) => [t.id, { index: last(t.series, 'env.index'), pollution: last(t.series, 'env.pollution'), carbonTonnes: last(t.series, 'env.cumCarbon'), forest: last(t.series, 'env.forestCover'), renewable: last(t.series, 'energy.renewableShare'), waterSustainability: last(t.series, 'water.sustainability'), sustainability: sustain(t) }])),
    finance: Object.fromEntries(towns.map((t) => [t.id, { revenue: total(t.series, 'fin.revenue'), expenditure: spent(t), capital: total(t.series, 'fin.expCapital'), interest: total(t.series, 'fin.expInterest'), leakage: last(t.series, 'fin.cumLeakage'), debt: last(t.series, 'fin.debt'), treasury: last(t.series, 'fin.treasury'), efficiency: efficiency(t) }])),
    decisions: Object.fromEntries(towns.map((t) => { const { accepted_list, ...f } = F[t.id]; void accepted_list; return [t.id, { ...f, major: majorDecisions(t) }]; })),
    counterfactual: cf ? { method: 'Leave-one-out replay: the year is re-run with one decision removed and everything else unchanged. Effect is the change in final score. Decisions that only work together are under-credited.', towns: Object.fromEntries(towns.map((t) => [t.id, { best: (cf[t.id] ?? []).slice(0, 5), worst: (cf[t.id] ?? []).slice(-5).reverse().filter((x) => x.effect < 0), tested: (cf[t.id] ?? []).length }])) } : null,
    crises: Object.fromEntries(towns.map((t) => [t.id, { ...C[t.id], score: crisisScore(C[t.id], t.series[0].score) }])),
    events: input.schedule.filter((e) => e.start <= towns[0].series.length - 1).map((e) => ({ id: e.id, name: e.name, type: e.type, polarity: e.polarity, start: e.start, end: e.end, severity: e.severity, cause: e.cause, domains: EVENTS[e.type].domains, taken: EVENTS[e.type].opportunity ? towns.filter((t) => t.state.opportunities.some((o) => o.event === e.id)).map((t) => t.id) : null, impact: Object.fromEntries(towns.map((t) => { const a = t.series[Math.max(0, e.start - 1)]; const b = t.series[Math.min(t.series.length - 1, e.end)]; const g = PARAM_INDEX.get('econ.gdpDaily'); const w = (i) => mean(t.series.slice(Math.max(0, i - 6), i + 1).map((d) => d.params[g])); return [t.id, { gdp: ((w(b.day) / Math.max(1, w(a.day))) - 1) * 100, score: b.score - a.score }]; })) })),
    baseline: base ? { id: base.id, name: base.name, against: towns.filter((t) => t !== base).map((t) => ({ id: t.id, name: t.name, lead: round(t.final - base.final, 2), better: KPIS.filter((k) => { const a = normalise(k, last(t.series, k.param), t.base[k.id]); const b = normalise(k, last(base.series, k.param), base.base[k.id]); return a > b + 0.5; }).map((k) => k.name) })) } : null,
    institutions: INSTITUTIONAL.map(([id, name, param, better]) => ({ id, name, better, towns: Object.fromEntries(towns.map((t) => [t.id, { start: first(t.series, param), end: last(t.series, param), mean: yearMean(t.series, param) }])) })).concat([
      { id: 'constitutional_stability', name: 'Constitutional stability', better: 'high', towns: Object.fromEntries(towns.map((t) => [t.id, { end: Math.max(0, 100 - 9 * t.state.gov.stats.amendments - 6 * t.state.gov.stats.struck - (t.state.gov.leaders.length - 1) * 4) }])) },
      { id: 'defence_spend', name: 'Defence spending', better: 'neutral', unit: 'INR', towns: Object.fromEntries(towns.map((t) => [t.id, { end: total(t.series, 'gov.defenceSpend') }])) },
      { id: 'workforce_efficiency', name: 'GDP per public employee', better: 'high', unit: 'INR/yr', towns: Object.fromEntries(towns.map((t) => [t.id, { start: safeDiv(first(t.series, 'econ.gdpReal'), first(t.series, 'labour.publicEmployees')), end: safeDiv(last(t.series, 'econ.gdpReal'), last(t.series, 'labour.publicEmployees')) }])) }]),
    civilisations: Object.fromEntries(towns.map((t) => [t.id, civilisation(t)])), diplomacy: input.diplomacy ? { treaties: input.diplomacy.treaties, sanctions: input.diplomacy.sanctions, disputes: input.diplomacy.disputes, relations: input.diplomacy.relations } : null,
    answers: [
      Q('Which town reached the highest GDP?', best((t) => last(t.series, 'econ.gdpReal')), 'INR/yr'), Q('Which town had the best GDP growth?', winners.economicGrowth, '%'), Q('Which town managed money most efficiently?', winners.efficiency, 'points per crore', 'Score gained plus net worth kept, per crore spent'), Q('Which town improved quality of life the most?', winners.qualityOfLife, 'points', 'Mean change in happiness, health, education, safety and services, less the rise in poverty'),
      Q('Which town handled crises best?', winners.crisisManagement, 'index', 'Excess deaths, days in crisis, damage left unrepaired and depth of the score fall'), Q('Which town was most sustainable?', winners.sustainability, 'index', 'Environment, pollution, water, renewables and depletion'),
      cf ? Q('Which controller made the most effective decisions?', best(cfBest), 'points per decision', 'Counterfactual replay') : { question: 'Which controller made the most effective decisions?', town: null, note: 'Available once counterfactual analysis has run' }, cf ? Q('Which controller made the most costly mistakes?', best(cfWorst, true), 'points', 'Counterfactual replay; sum of negative effects') : { question: 'Which controller made the most costly mistakes?', town: null, note: 'Available once counterfactual analysis has run' },
    ],
    explanations: sect,
    caveats: ['One run is one draw of events. Compare several seeds before concluding that a controller is better.', 'Behavioural equations are documented assumptions, not estimates from data.', ...(towns.some((t) => t.controller.kind === 'mock') ? ['At least one town was governed by a scripted stand-in model, not a real AI model.'] : [])],
  };
}

const cell = (x) => { if (x === null || x === undefined) return ''; const s = String(typeof x === 'number' ? round(x, 4) : x); const safe = /^[=+\-@\t\r]/.test(s) && typeof x !== 'number' ? `'${s}` : s; return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe; };
const csv = (rows) => `${rows.map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;

export function reportCSV(r) {
  const ids = r.towns.map((t) => t.id); const rows = [['section', 'metric', 'unit', ...r.towns.flatMap((t) => [`${t.name} start`, `${t.name} end`, `${t.name} change`, `${t.name} change %`])]];
  for (const k of r.kpis) rows.push(['Indicators', k.name, k.unit, ...ids.flatMap((id) => [k.towns[id].start, k.towns[id].end, k.towns[id].change, k.towns[id].pct])]);
  for (const k of r.institutions) rows.push(['Institutions', k.name, '', ...ids.flatMap((id) => [k.towns[id].start, k.towns[id].end, k.towns[id].start === undefined ? null : k.towns[id].end - k.towns[id].start, null])]);
  rows.push(['Result', 'Final score', 'points', ...r.towns.flatMap((t) => [t.start, t.final, t.final - t.start, null])]);
  for (const f of ['decisions', 'actions', 'rejected', 'fallbacks', 'calls', 'inputTokens', 'outputTokens', 'cost']) rows.push(['Controller', f, f === 'cost' ? 'USD' : '', ...ids.flatMap((id) => [null, r.decisions[id][f], null, null])]);
  return csv(rows);
}
/** Daily values for chosen parameters (all by default), one row per town per day. */
export function seriesCSV(towns, ids = null) {
  const list = ids ? PARAMS.filter((p) => ids.includes(p.id)) : PARAMS; const at = list.map((p) => PARAM_INDEX.get(p.id));
  const rows = [['town', 'day', 'score', ...list.map((p) => p.id)]]; for (const t of towns) for (const d of t.series) rows.push([t.name, d.day, d.score, ...at.map((i) => d.params[i])]);
  return csv(rows);
}
