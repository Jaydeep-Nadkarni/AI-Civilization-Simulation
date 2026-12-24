import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PRESETS, validateProfile, RULE_DEFAULTS } from '@fourtowns/agents';
import { DEFAULT_WEIGHTS, TOWNS, KPI_BY_ID } from '@fourtowns/engine';
import { ROOT, readEnv } from './env.js';

/** Presets merged with config/models.json. Read fresh each time, so edits apply to the next run. */
export function loadProfiles(file = join(ROOT, 'config', 'models.json')) {
  const own = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).profiles ?? [] : [];
  const map = new Map(PRESETS.map((p) => [p.id, p])); for (const p of own) map.set(p.id, { ...(map.get(p.id) ?? {}), ...p }); return map;
}
export function publicProfiles() { const env = readEnv(); return [...loadProfiles().values()].map((p) => ({ id: p.id, label: p.label, provider: p.provider, kind: p.kind, model: p.model, keyEnv: p.keyEnv, ready: !p.keyEnv || !!env[p.keyEnv], temperature: p.temperature ?? null, maxOutputTokens: p.maxOutputTokens, limits: p.limits ?? null, price: p.price ?? null })); }

export class BadInput extends Error { constructor(m) { super(m); this.status = 400; } }
const num = (x, lo, hi, d, name, int = false) => { if (x === undefined || x === null || x === '') return d; const n = Number(x); if (!Number.isFinite(n) || n < lo || n > hi || (int && !Number.isInteger(n))) throw new BadInput(`${name} must be ${int ? 'a whole number ' : ''}from ${lo} to ${hi}`); return n; };
const TUNABLE = { model: null, temperature: [0, 2], maxOutputTokens: [200, 64000], timeoutMs: [1000, 900000], retries: [0, 8], repairAttempts: [0, 3], failureRate: [0, 1], latencyMs: [0, 20000] };

/** Turns a request to create a run into a complete, checked specification. */
export function runSpec(body = {}) {
  const profiles = loadProfiles(); const env = readEnv(); const c = body.config ?? {}; const o = body.options ?? {};
  const seed = String(c.seed ?? 'four-towns').trim().slice(0, 60); if (!/^[\w .-]{1,60}$/.test(seed)) throw new BadInput('Seed may use letters, digits, spaces, dots and dashes');
  const weights = { ...DEFAULT_WEIGHTS }; for (const k in c.weights ?? {}) { if (!Object.hasOwn(KPI_BY_ID, k) && !(KPI_BY_ID instanceof Map && KPI_BY_ID.has(k))) throw new BadInput(`Unknown score weight "${k}"`); weights[k] = num(c.weights[k], 0, 100, weights[k], `Weight ${k}`); }
  if (!Object.values(weights).some((x) => x > 0)) throw new BadInput('At least one score weight must be above zero');
  const config = { seed, days: num(c.days, 7, 365, 365, 'Days', true), eventRate: num(c.eventRate, 0, 3, 1, 'Event rate'), diplomacy: c.diplomacy !== false, maxActions: num(c.maxActions, 1, 30, 12, 'Actions per decision', true), weights };
  const options = { interval: num(o.interval, 1, 60, 7, 'Days between decisions', true), decideOnShock: o.decideOnShock !== false, onQuota: o.onQuota === 'fallback' ? 'fallback' : 'pause' };
  const controllers = {}; const missing = new Set();
  for (const t of TOWNS) {
    const x = body.controllers?.[t.id] ?? (t.id === 'delta' ? { kind: 'rules' } : { kind: 'model', profile: ['mock-growth', 'mock-welfare', 'mock-green'][TOWNS.indexOf(t)] });
    if (t.id === 'delta' && x.kind !== 'rules') throw new BadInput('Delta is the rule-based baseline and cannot use a model');
    if (x.kind === 'rules' || x.kind === 'idle') { const rules = {}; for (const k in x.rules ?? {}) { if (!Object.hasOwn(RULE_DEFAULTS, k)) throw new BadInput(`Unknown rule setting "${k}"`); const d = RULE_DEFAULTS[k]; if (typeof d === 'number') { rules[k] = num(x.rules[k], 0, 1e9, d, k); } else if (Array.isArray(d) && Array.isArray(x.rules[k]) && x.rules[k].every((q) => typeof q === 'string')) rules[k] = x.rules[k].slice(0, 30); else throw new BadInput(`Rule setting "${k}" has the wrong type`); } controllers[t.id] = { kind: x.kind, ...(x.kind === 'rules' ? { rules } : {}) }; continue; }
    if (x.kind !== 'model') throw new BadInput(`${t.name}: unknown controller`);
    const id = typeof x.profile === 'string' ? x.profile : x.profile?.id; const p = profiles.get(id); if (!p) throw new BadInput(`${t.name}: unknown model profile "${String(id).slice(0, 60)}"`);
    const own = {}; for (const k in TUNABLE) if (x.settings?.[k] !== undefined && x.settings[k] !== null && x.settings[k] !== '') own[k] = k === 'model' ? String(x.settings.model) : num(x.settings[k], ...TUNABLE[k], undefined, `${t.name} ${k}`);
    let profile; try { profile = validateProfile({ ...p, ...own }); } catch (e) { throw new BadInput(`${t.name}: ${e.message}`); }
    if (own.model && own.model !== p.model) { profile.label = `${own.model} (${p.provider})`; profile.price = null; }
    if (profile.keyEnv && !env[profile.keyEnv]) missing.add(profile.keyEnv); controllers[t.id] = { kind: 'model', profile };
  }
  return { name: String(body.name ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 80) || `Run on "${seed}"`, config, options, controllers, missingKeys: [...missing] };
}
