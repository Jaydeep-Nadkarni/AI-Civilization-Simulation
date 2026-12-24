import * as openai from './openai.js';
import * as gemini from './gemini.js';
import * as anthropic from './anthropic.js';
import * as mock from './mock.js';
import { ProviderError } from './errors.js';
import { limiterFor, sleep } from './limiter.js';

const ADAPTERS = { openai, gemini, anthropic, mock };
export const estimateTokens = (s) => Math.ceil(s.length / 3.6);

export function costOf(profile, r) {
  if (typeof r.reportedCost === 'number') return r.reportedCost;
  const p = profile.price; if (!p) return null;
  const cached = r.cachedTokens ?? 0; const written = r.cacheWriteTokens ?? 0; const fresh = Math.max(0, r.inputTokens - cached - written);
  return (fresh * p.input + cached * (p.cached ?? p.input) + written * (p.cacheWrite ?? p.input) + r.outputTokens * p.output) / 1e6;
}

/**
 * One logical request with retries. Every attempt is returned as a call record, including failures,
 * so token use, latency and errors are counted in full. Throws only when stopped or out of quota.
 */
export async function request(profile, { system, user, purpose, env = process.env, signal, context }) {
  const calls = []; const key = profile.keyEnv ? env[profile.keyEnv] : null; const adapter = ADAPTERS[profile.kind];
  const call = (o) => { const c = { purpose, model: profile.model, provider: profile.provider, ok: false, inputTokens: 0, outputTokens: 0, cachedTokens: 0, cost: null, latencyMs: 0, error: null, message: null, at: Date.now(), ...o }; calls.push(c); return c; };
  if (profile.keyEnv && !key) { call({ error: 'auth', message: `${profile.keyEnv} is not set` }); return { ok: false, error: 'auth', message: `${profile.keyEnv} is not set`, calls }; }
  const limiter = profile.limits ? limiterFor(`${profile.keyEnv}|${profile.model}`, profile.limits) : null; const expected = estimateTokens(system) + estimateTokens(user) + 900;
  let last = null;
  for (let attempt = 0; attempt <= profile.retries; attempt++) {
    const slot = limiter ? await limiter.acquire(expected, signal, profile.maxOutputTokens) : null; const t0 = performance.now();
    try {
      const r = await adapter.complete(profile, { system, user, key, signal, context, attempt });
      // Cached tokens do not count towards the rate limits of providers that cache.
      slot?.settle(r.inputTokens - (r.cachedTokens ?? 0) + r.outputTokens, r.outputTokens);
      call({ ok: true, inputTokens: r.inputTokens, outputTokens: r.outputTokens, cachedTokens: r.cachedTokens ?? 0, cost: costOf(profile, r), latencyMs: Math.round(performance.now() - t0), served: r.served, attempt });
      return { ok: true, text: r.text, calls };
    } catch (e) {
      if (!(e instanceof ProviderError)) throw e;
      if (e.kind === 'aborted') throw e;
      const u = e.usage; slot?.settle(u ? u.inputTokens - (u.cachedTokens ?? 0) + u.outputTokens : 0, u?.outputTokens ?? 0); call({ error: e.kind, message: e.message, latencyMs: Math.round(performance.now() - t0), attempt, ...(u ? { inputTokens: u.inputTokens, outputTokens: u.outputTokens, cachedTokens: u.cachedTokens, cost: costOf(profile, u) } : {}) });
      last = e; if (e.kind === 'rate_limit' && e.retryAfterMs) limiter?.block(e.retryAfterMs + 250);
      if (!e.retryable || attempt === profile.retries) break;
      await sleep(Math.min(120000, Math.max(e.retryAfterMs ?? 0, 800 * 2 ** attempt * (0.8 + 0.4 * Math.random()))), signal);
    }
  }
  return { ok: false, error: last.kind, message: last.message, retryAfterMs: last.retryAfterMs, calls };
}
