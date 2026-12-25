import { BUDGETED, CATALOGUE, PARAM_BY_ID, lawTitle, TAXES, POLICIES } from '@fourtowns/engine';
import { PERSONAS } from '../mock/personas.js';
import { ProviderError } from './errors.js';

// A provider like any other: text in, text out. It sees exactly the messages a model would see.
const val = (x) => (Array.isArray(x) ? x[0] : x); const delta = (x) => (Array.isArray(x) ? x[1] : 0);
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13; return (h >>> 0) / 4294967296; };
const OPENING_STAFF = { doctors: 2, nurses: 6, teachers: 8, scientists: 1 };
const tokens = (s) => Math.ceil(s.length / 3.6);

function play(P, o) {
  const st = o.state; const x = (d, n) => val(st[d][n]); const ch = o.changed_from_opening ?? {}; const lv = ch.levers ?? {}; const built = ch.buildings ?? {}; const day = o.day;
  const notes = Object.fromEntries((o.your_notes ?? '').split(';').map((q) => q.split('=')).filter((q) => q.length === 2)); const step = Number(notes.agenda ?? 0); let agenda = step; let law = Number(notes.law ?? 0); let lastLaw = Number(notes.lawday ?? -99);
  const actions = []; const forecast = []; const why = []; let purse = Math.max(0, o.money.free_to_spend - Math.max(0, P.reserve - o.money.reserve_floor)) * (o.days_left < 60 ? 0.25 : P.pace); const price = o.money.building_price_index;
  const gap = -x('fin', 'structuralBalance'); const cash = gap > 0 ? x('fin', 'treasury') / gap : Infinity; const tight = cash < Math.min(o.days_left, P.cashDays ?? 480); if (tight) purse = 0; // Days the treasury covers the running deficit.
  const running = o.construction.public_projects; let started = 0; const act = (type, f, reason) => { if (actions.length < 12) actions.push({ type, ...f, reason }); };
  const build = (type, reason, fc) => { const d = CATALOGUE[type]; const cost = d.cost * price; if (cost > purse || o.days_left < d.days + 45 || running + started >= 6) return false; act('build', { building: type, count: 1, priority: fc ? 3 : 2 }, reason); purse -= cost; started += 1; for (const [job, n] of Object.entries(d.staff ?? {})) act('set_staffing', { job, count: (ch.staff_targets?.[job] ?? OPENING_STAFF[job]) + n }, `Staff for the new ${d.name.toLowerCase()}`); if (fc) forecast.push(fc); return true; };
  const coming = (type) => (o.projects ?? []).some((p) => p.split(' ')[1] === type && !p.endsWith('private'));
  // Answer what is waiting
  for (const p of (o.other_towns?.proposals_to_you ?? []).slice(0, 3)) { const good = P.treaties.includes(p.treaty) || ['trade', 'non_aggression'].includes(p.treaty); act('respond_proposal', { proposal_id: p.proposal_id, accept: good }, good ? 'Fits our priorities' : 'Outside our priorities'); }
  if (o.damaged?.public_repair_cost > 0) { act('repair', { target: 'all' }, 'Bring damaged buildings back'); why.push('damaged buildings need repair'); }
  for (const c of o.crises ?? []) if (c.severity > 0.25 && c.relief < 0.5 && c.kind !== 'corruption_scandal') { act('emergency_response', { crisis_id: c.id, amount: Math.round(Math.min(o.money.free_to_spend * 0.05 + 50000, 900000 * c.severity * P.relief) + 20000) }, `Relief for ${c.kind.replace(/_/g, ' ')}`); why.push(c.kind.replace(/_/g, ' ')); }
  for (const q of o.opportunities ?? []) if (q.cost < purse * 0.9 && o.days_left > q.takes_days + 40) { act('pursue_opportunity', { event_id: q.event_id }, `${q.name} fits the plan`); purse -= q.cost; why.push(q.name.toLowerCase()); }
  // Needs, judged by this persona's tolerance
  if (x('health', 'access') < P.health && !coming('clinic') && (built.clinic ?? 0) < 3) { if (build('clinic', 'Patients are being turned away', { metric: 'health.access', direction: 'up', days: 70 })) why.push(`health access is ${Math.round(x('health', 'access'))}`); }
  if (x('health', 'medicineStock') < 9) act('set_budget', { function: 'health', per_day: Math.round((ch.budgets?.health ?? 4000) + 1500) }, 'Medicine is running down');
  if (x('energy', 'reserveMargin') < P.tolerance.power && !coming('solar_farm') && !coming('wind_farm')) { if (build((built.solar_farm ?? 0) > 1 ? 'wind_farm' : 'solar_farm', 'Power is close to its limit', { metric: 'energy.reserveMargin', direction: 'up', days: 75 })) why.push('power is short'); }
  if (x('housing', 'vacancyRate') < P.tolerance.homes && !coming('apartment') && !coming('highrise')) { if (build('apartment', 'Homes are running out', { metric: 'housing.vacancyRate', direction: 'up', days: 85 })) why.push('homes are short'); }
  if (x('agri', 'foodCover') < P.tolerance.food) { if ((lv.food_reserve_days ?? 15) < 25) act('set_policy', { policy: 'food_reserve_days', value: 25 }, 'Hold more food'); if (!coming('greenhouse') && (built.greenhouse ?? 0) < 2) build('greenhouse', 'Grow food under cover'); why.push('food stocks are low'); }
  if (x('water', 'supplyRatio') < 0.95 || x('water', 'reservoirLevel') < 25) { if ((lv.water_rationing ?? 0) < 20) act('set_policy', { policy: 'water_rationing', value: 20 }, 'Stretch the water'); if (!coming('reservoir') && !coming('water_works')) build(x('water', 'reservoirLevel') > 30 ? 'water_works' : 'reservoir', 'Secure the water supply'); why.push('water is short'); } else if ((lv.water_rationing ?? 0) > 0 && x('water', 'reservoirLevel') > 38) act('set_policy', { policy: 'water_rationing', value: 0 }, 'Rationing is no longer needed');
  if (x('edu', 'pupils') > x('edu', 'capacity') * 1.02 && !coming('school') && P.health > 50) build('school', 'More pupils than places', { metric: 'edu.index', direction: 'up', days: 110 });
  // Standing programme, a few steps at a time
  if (started < 2 && agenda < P.agenda.length) { const next = P.agenda[agenda]; if (coming(next) || build(next, `Next in our programme: ${CATALOGUE[next].name.toLowerCase()}`, agenda < 2 ? { metric: 'econ.gdpReal', direction: 'up', days: 90 } : null)) agenda += 1; }
  let moves = 0; for (const [id, target] of Object.entries(P.levers)) { if (moves >= 2) break; if (lv[id] === target || (o.pending ?? []).some((q) => q.startsWith(TAXES[id.slice(4)]?.name ?? POLICIES[id]?.name ?? '~'))) continue; if (notes[id]) continue; if (id.startsWith('tax_')) act('adjust_tax', { tax: id.slice(4), rate: target }, P.voice); else act('set_policy', { policy: id, value: target }, P.voice); moves += 1; }
  let b = 0; if (!tight) for (const [fn, per] of Object.entries(P.budgets)) { if (b >= 2) break; if ((ch.budgets?.[fn] ?? 0) >= per || (o.pending ?? []).some((q) => q.toLowerCase().startsWith(fn))) continue; act('set_budget', { function: fn, per_day: per }, P.voice); b += 1; }
  if (law < P.laws.length && day - lastLaw >= 14 && day > 2) { const id = P.laws[law]; act('propose_law', { instrument: id, name: lawTitle(id), strength: 0.65 }, P.voice); law += 1; lastLaw = day; }
  const spent = (fn) => ch.budgets?.[fn.id] ?? PARAM_BY_ID.get(fn.budget).initial; const waiting = (name) => (o.pending ?? []).some((q) => q.toLowerCase().startsWith(name.toLowerCase()));
  if (gap > 110000 || tight) {
    const top = cash < 200 ? 5 : 0; const raise = [['consumption', 9, 13 + top, 2], ['income', 9, 14 + top, 2], ['business', 18, 23 + top, 2]].find(([id, base, max]) => (lv[`tax_${id}`] ?? base) < max && !waiting(TAXES[id].name)); why.push('the budget is in deficit');
    if (raise && !actions.some((a) => a.type === 'adjust_tax')) act('adjust_tax', { tax: raise[0], rate: Math.min(raise[2], (lv[`tax_${raise[0]}`] ?? raise[1]) + raise[3]) }, 'The running deficit is too large');
    if (tight && day - Number(notes.cut ?? -99) >= 21) { for (const fn of BUDGETED.filter((q) => !['health', 'water', 'energy'].includes(q.id) && spent(q) > 1200).sort((p, q) => spent(q) - spent(p)).slice(0, 3)) act('set_budget', { function: fn.id, per_day: Math.max(1000, Math.round(spent(fn) * (cash < 200 ? 0.75 : 0.87))) }, 'Live within our income'); notes.cut = day; }
  }
  if (x('fin', 'treasury') < 6000000 && x('fin', 'debt') < 1000000) act('borrow', { amount: 6000000, term_days: 365 }, 'Cover the shortfall');
  if (o.other_towns && day % 28 === 0) for (const type of P.treaties.slice(0, 1 + (day > 100))) { const to = o.other_towns.public.find((q) => q.relations >= 42 && !(o.other_towns.treaties ?? []).some((r) => r.includes(` ${type} with ${q.id} `)) && !(o.other_towns.awaiting_reply ?? []).includes(`${type} to ${q.id}`)); if (to) act('propose_treaty', { to: to.id, treaty: type, days: 240, message: 'We believe both towns gain.' }, 'Widen our options'); }
  const lines = [`agenda=${agenda}`, `law=${law}`, `lawday=${lastLaw}`]; if (notes.cut) lines.push(`cut=${notes.cut}`); for (const id of Object.keys(P.levers)) if (notes[id] || actions.some((a) => a.policy === id || `tax_${a.tax}` === id)) lines.push(`${id}=1`);
  const worst = (o.score.weakest ?? []).map((w) => w[0].replace(/_/g, ' ')).slice(0, 2).join(' and ');
  return { analysis: `${P.voice} ${why.length ? `Now: ${why.slice(0, 3).join(', ')}.` : `Nothing urgent; score moved ${delta([0, o.score.change ?? 0])}.`} Weakest areas are ${worst}.`, goals: [worst, P.agenda[Math.min(agenda, P.agenda.length - 1)].replace(/_/g, ' ')], actions, risk: { level: (o.crises ?? []).length ? 'high' : (o.alerts ?? []).length > 3 ? 'medium' : 'low', primary: o.alerts?.[0]?.split(': ')[1] ?? 'none' }, forecast: forecast.slice(0, 3), observation_requests: why.some((w) => /food|power|water/.test(w)) ? ['agri', 'energy'] : [], memory: lines.join(';') };
}

export async function complete(p, { system, user, signal, attempt = 0 }) {
  const P = PERSONAS[p.model]; if (!P) throw new ProviderError('bad_request', `No scripted persona "${p.model}"`);
  if (p.latencyMs) await new Promise((ok) => setTimeout(ok, p.latencyMs * (0.6 + 0.8 * hash(user)))); if (signal?.aborted) throw new ProviderError('aborted', 'Stopped');
  const roll = hash(`${p.model}|${attempt}|${user}`);
  // Optional fault injection for testing how the system handles bad providers.
  if (p.failureRate && roll < p.failureRate) { if (roll < p.failureRate / 2) throw new ProviderError('timeout', 'Simulated timeout'); return { text: '{"analysis":"cut off', served: `mock/${p.model}`, inputTokens: tokens(system) + tokens(user), outputTokens: 12, cachedTokens: 0, reportedCost: 0 }; }
  const start = user.indexOf('{'); let o; try { o = JSON.parse(user.slice(start, user.lastIndexOf('}') + 1)); } catch { throw new ProviderError('bad_request', 'The scripted persona could not read the observation'); }
  const out = JSON.stringify(o.task === 'found_government' ? { name: o.town, ...P.founding } : play(P, o));
  return { text: out, served: `mock/${p.model}`, inputTokens: tokens(system) + tokens(user), outputTokens: tokens(out), cachedTokens: tokens(system), reportedCost: 0 };
}
