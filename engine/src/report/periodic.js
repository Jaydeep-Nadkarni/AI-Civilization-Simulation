import { PARAM_INDEX } from '../registry/index.js';
import { KPIS } from '../analytics/kpi.js';
import { dateOf, MONTHS, isMonthEnd } from '../core/calendar.js';
import { describe } from '../actions/execute.js';
import { formatINR } from '../core/util.js';

// Weekly summaries, monthly reports and quarterly assessments. Like the annual report these are pure
// functions of the record, so they can be rebuilt for any period at any time.

/** Completed periods up to `day`. */
export function periodsUpTo(kind, day) {
  const out = []; let from = 1;
  for (let d = 1; d <= day; d++) {
    const { month } = dateOf(d); const end = kind === 'week' ? d % 7 === 0 : isMonthEnd(d) && (kind === 'month' || month % 3 === 0); if (!end) continue;
    const i = out.length + 1; out.push({ kind, index: i, from, to: d, label: kind === 'week' ? `Week ${i}` : kind === 'month' ? MONTHS[month - 1] : `Quarter ${i}` }); from = d + 1;
  }
  return out;
}
const at = (s, day, id) => s[day].params[PARAM_INDEX.get(id)];
const flow = (s, from, to, id) => { let x = 0; for (let d = from; d <= to; d++) x += at(s, d, id); return x; };

/** `series[d]` must be day d for every day from period.from - 1 to period.to. */
export function buildPeriod(period, towns) {
  const { from, to, kind } = period; const rows = towns.map((t) => {
    const s = t.series; const decisions = t.decisions.filter((d) => d.day >= from && d.day <= to); const log = t.timeline.filter((x) => x.day >= from && x.day <= to);
    const results = decisions.flatMap((d) => (d.results ?? []).map((r) => ({ ...r, day: d.day }))); const taken = results.filter((r) => r.status !== 'rejected');
    const kpis = Object.fromEntries(KPIS.map((k) => [k.id, { start: at(s, from - 1, k.param), end: at(s, to, k.param) }]));
    const money = { revenue: flow(s, from, to, 'fin.revenue'), expenditure: flow(s, from, to, 'fin.expenditure'), capital: flow(s, from, to, 'fin.expCapital'), wages: flow(s, from, to, 'fin.expWages'), programmes: flow(s, from, to, 'fin.expProgrammes'), interest: flow(s, from, to, 'fin.expInterest'), treasury: at(s, to, 'fin.treasury'), debt: at(s, to, 'fin.debt') };
    const forecasts = decisions.flatMap((d) => d.forecastResults ?? []);
    const pick = (cats, n) => log.filter((x) => cats.includes(x.category)).slice(0, n).map((x) => ({ day: x.day, text: x.text, tone: x.tone }));
    const bal = money.revenue - money.expenditure; const notes = [`Score ${s[from - 1].score.toFixed(1)} to ${s[to].score.toFixed(1)}. The treasury ${bal >= 0 ? 'gained' : 'fell by'} ${formatINR(Math.abs(bal))} and stands at ${formatINR(money.treasury)}.`];
    const crises = pick(['crisis', 'disaster'], 8); if (crises.length) notes.push(`${crises.length} crisis report${crises.length === 1 ? '' : 's'}, starting with: ${crises[0].text}.`);
    if (kind !== 'week') { const rate = (a, b) => (a ? (b / a - 1) * 100 : 0); notes.push(`Real GDP changed ${rate(kpis.gdp.start, kpis.gdp.end).toFixed(1)}% and prices ${rate(at(s, from - 1, 'econ.cpi'), at(s, to, 'econ.cpi')).toFixed(1)}%. Unemployment went from ${at(s, from - 1, 'labour.unemploymentRate').toFixed(1)}% to ${at(s, to, 'labour.unemploymentRate').toFixed(1)}%.`); }
    return { id: t.id, name: t.name, score: { start: s[from - 1].score, end: s[to].score }, kpis, money, decisions: decisions.length, fallbacks: decisions.filter((d) => d.status === 'fallback').length, taken: taken.length, rejected: results.length - taken.length, actions: taken.slice(0, kind === 'week' ? 6 : 12).map((r) => ({ day: r.day, text: describe(r), cost: Math.round(r.cost ?? 0) })), crises, completed: pick(['construction'], 10), laws: pick(['legislation', 'constitution', 'judicial', 'political'], 8), forecasts: { checked: forecasts.length, hits: forecasts.filter((f) => f.hit).length }, notes };
  });
  const order = [...rows].sort((a, b) => b.score.end - a.score.end); const gain = [...rows].sort((a, b) => (b.score.end - b.score.start) - (a.score.end - a.score.start));
  const out = { ...period, towns: rows, ranking: order.map((r) => r.id), headline: `${order[0].name} leads with ${order[0].score.end.toFixed(1)}; ${gain[0].name} gained most (${(gain[0].score.end - gain[0].score.start >= 0 ? '+' : '')}${(gain[0].score.end - gain[0].score.start).toFixed(1)}).` };
  if (kind === 'quarter') out.assessment = rows.map((r) => { const moves = KPIS.map((k) => { const a = r.kpis[k.id]; const d = a.start ? ((a.end - a.start) / Math.abs(a.start)) * 100 : 0; return { name: k.name, good: k.better === 'low' ? -d : k.better === 'high' ? d : 0 }; }).sort((a, b) => b.good - a.good); return { id: r.id, strongest: moves[0].name, weakest: moves[moves.length - 1].name, spendingPerPoint: r.score.end > r.score.start ? r.money.expenditure / (r.score.end - r.score.start) : null, share: r.money.expenditure ? r.money.capital / r.money.expenditure : 0 }; });
  return out;
}

/** How much a decision was meant to change: used to choose which ones to test by replay. */
export const decisionWeight = (d) => (d.results ?? []).filter((r) => r.status !== 'rejected').reduce((a, r) => a + (r.cost ?? 0) + (r.type === 'borrow' ? r.params.amount : 0) + (r.type === 'set_budget' ? Math.abs(r.daily ?? 0) * 60 : 0) + (r.type === 'adjust_tax' ? 1500000 : 0) + (['propose_law', 'amend_constitution'].includes(r.type) ? 1300000 : 0) + 20000, 0);
