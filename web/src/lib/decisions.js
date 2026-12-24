import { words, fmt } from './format.js';
import { CATALOGUE } from '@fourtowns/engine';

/** Summary of how a controller has performed, from its own recorded decisions. */
export function modelStats(list) {
  const s = { decisions: list.length, fallbacks: 0, repaired: 0, timeouts: 0, accepted: 0, adjusted: 0, rejected: 0, checked: 0, hits: 0, calls: 0, input: 0, cached: 0, output: 0, cost: 0, latency: 0, tested: 0, helped: 0, meanEffect: 0 }; let firstTry = 0; let priced = true;
  for (const d of list) { if (d.status === 'fallback') s.fallbacks += 1; const bad = d.calls.filter((c) => !c.ok).length; if (d.calls.length > 1 && d.status !== 'fallback') s.repaired += 1; else if (d.status !== 'fallback' && !bad) firstTry += 1; for (const r of d.results) { if (r.status === 'rejected') s.rejected += 1; else { s.accepted += 1; if (r.status === 'adjusted') s.adjusted += 1; } } for (const f of d.forecastResults) { s.checked += 1; if (f.hit) s.hits += 1; } for (const c of d.calls) { s.calls += 1; s.input += c.inputTokens ?? 0; s.cached += c.cachedTokens ?? 0; s.output += c.outputTokens ?? 0; if (c.cost === null) priced = false; else s.cost += c.cost ?? 0; s.latency += c.latencyMs ?? 0; if (c.error === 'timeout') s.timeouts += 1; } if (d.effect !== null && d.effect !== undefined) { s.tested += 1; s.meanEffect += d.effect; if (d.effect > 0.005) s.helped += 1; } }
  s.latency = s.calls ? s.latency / s.calls : 0; s.meanEffect = s.tested ? s.meanEffect / s.tested : 0; s.accuracy = s.checked ? s.hits / s.checked : null; s.clean = s.decisions ? firstTry / s.decisions : null; if (!priced) s.cost = null; return s;
}
const SHOW = { building: (x) => CATALOGUE[x]?.name ?? x };
/** An action in plain words: "Build: Solar farm". */
export function actionText(a) { const p = a.params ?? Object.fromEntries(Object.entries(a).filter(([k]) => !['type', 'reason', 'priority'].includes(k))); const parts = Object.entries(p).filter(([k, v]) => k !== 'priority' && v !== null && v !== undefined && !(k === 'count' && v === 1) && typeof v !== 'object').map(([k, v]) => (SHOW[k] ? SHOW[k](v) : typeof v === 'number' ? `${words(k).toLowerCase()} ${fmt(v)}` : words(v).toLowerCase())); return `${words(a.type)}${parts.length ? `: ${parts.join(', ')}` : ''}`; }
/** One line on how a decision went. */
export function outcome(d) { if (d.status === 'fallback') return ['bad', 'No usable answer']; const bad = d.results.filter((r) => r.status === 'rejected').length; const good = d.results.length - bad; if (!d.results.length) return ['info', 'Kept existing policy']; if (!good) return ['bad', bad === 1 ? 'Rejected' : 'All rejected']; const n = `${good} action${good === 1 ? '' : 's'}`; return bad ? ['warn', `${n}, ${bad} rejected`] : ['good', n]; }
