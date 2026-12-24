import { ACTIONS, cleanForecasts, DOMAINS } from '@fourtowns/engine';

// Model output is untrusted text. This module turns it into a decision envelope or says why it cannot.
// Individual actions are validated later by the engine, so one bad action does not sink a decision.

const DOMAIN_KEYS = DOMAINS.map((d) => d.key);
const ALIAS = { economy: 'econ', finance: 'fin', fiscal: 'fin', population: 'pop', employment: 'labour', labor: 'labour', agriculture: 'agri', food: 'agri', industry: 'ind', infrastructure: 'infra', healthcare: 'health', education: 'edu', environment: 'env', commerce: 'trade', governance: 'gov', government: 'gov', politics: 'gov', technology: 'tech', research: 'tech', transportation: 'transport', disasters: 'disaster', society: 'social', welfare: 'social', international: 'intl', foreign: 'intl', diplomacy: 'intl' };
const text = (x, n) => (typeof x === 'string' ? x.replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n) : '');

/** Find the JSON object in a reply that may carry reasoning tags, code fences or stray prose. */
export function extractJSON(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return { ok: false, error: 'empty reply' };
  let s = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i); if (fence) s = fence[1].trim();
  try { const x = JSON.parse(s); return x && typeof x === 'object' && !Array.isArray(x) ? { ok: true, value: x } : { ok: false, error: 'reply is JSON but not an object' }; } catch { /* fall through to scanning */ }
  const start = s.indexOf('{'); if (start < 0) return { ok: false, error: 'no JSON object in reply' };
  let depth = 0; let quoted = false; let esc = false;
  for (let i = start; i < s.length; i++) {
    const ch = s[i];
    if (quoted) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === '"') quoted = false; continue; }
    if (ch === '"') quoted = true; else if (ch === '{') depth += 1; else if (ch === '}') { depth -= 1; if (depth === 0) { try { return { ok: true, value: JSON.parse(s.slice(start, i + 1)) }; } catch (e) { return { ok: false, error: `invalid JSON: ${e.message.slice(0, 120)}` }; } } }
  }
  return { ok: false, error: 'JSON object is cut off' };
}

export function parseDecision(raw) {
  const j = extractJSON(raw); if (!j.ok) return j;
  const o = j.value; const notes = [];
  // Accept the names used in the specification's example as well as the documented ones.
  const list = o.actions ?? o.decisions;
  if (list !== undefined && !Array.isArray(list)) return { ok: false, error: '"actions" must be a list' };
  if (list === undefined) return { ok: false, error: '"actions" is missing' };
  const actions = list.slice(0, 40).map((a) => { if (a && typeof a === 'object' && !a.type && typeof a.action === 'string' && ACTIONS[a.action]) { const { action, ...rest } = a; return { type: action, ...rest }; } return a; });
  const f = cleanForecasts(o.forecast); notes.push(...f.notes);
  const requests = [];
  for (const r of (Array.isArray(o.observation_requests) ? o.observation_requests : []).slice(0, 6)) { const key = String(r).toLowerCase().trim(); const id = DOMAIN_KEYS.includes(key) ? key : Object.hasOwn(ALIAS, key) ? ALIAS[key] : null; if (id) { if (!requests.includes(id) && requests.length < 3) requests.push(id); } else notes.push(`unknown domain requested: ${key.slice(0, 30)}`); }
  const risk = o.risk ?? o.risk_assessment;
  return { ok: true, decision: { analysis: text(o.analysis, 900), goals: (Array.isArray(o.goals) ? o.goals : []).slice(0, 4).map((g) => text(g, 140)).filter(Boolean), actions, risk: risk && typeof risk === 'object' ? { level: ['low', 'medium', 'high'].includes(risk.level) ? risk.level : 'medium', primary: text(risk.primary ?? risk.primary_risk, 120) } : null, forecast: f.forecasts, requests, memory: text(o.memory, 700), notes } };
}
