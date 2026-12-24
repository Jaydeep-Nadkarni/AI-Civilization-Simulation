// Client-side pacing, shared by every town that uses the same key and model, so free-tier limits are
// respected rather than discovered. Estimates are corrected once the real token count is known.
const buckets = new Map();
const sleep = (ms, signal) => new Promise((ok, no) => { if (signal?.aborted) return no(signal.reason ?? new Error('aborted')); const t = setTimeout(() => { signal?.removeEventListener('abort', stop); ok(); }, ms); const stop = () => { clearTimeout(t); no(signal.reason ?? new Error('aborted')); }; signal?.addEventListener('abort', stop, { once: true }); });
export { sleep };

export class Limiter {
  constructor({ rpm = null, tpm = null, otpm = null, now = Date.now } = {}) { this.rpm = rpm; this.tpm = tpm; this.otpm = otpm; this.now = now; this.out = 0; this.outAt = now(); this.log = []; this.chain = Promise.resolve(); this.blockedUntil = 0; }
  /** Output tokens drain steadily at the per-minute rate, which is how providers meter them. */
  drain() { const t = this.now(); if (this.otpm) this.out = Math.max(0, this.out - ((t - this.outAt) / 60000) * this.otpm); this.outAt = t; }
  waitFor(tokens, out = 0) {
    const t = this.now(); this.log = this.log.filter((x) => t - x.at < 60000); let until = this.blockedUntil;
    if (this.rpm && this.log.length >= this.rpm) until = Math.max(until, this.log[this.log.length - this.rpm].at + 60050);
    if (this.tpm) { let used = this.log.reduce((a, x) => a + x.tokens, 0); const need = Math.min(tokens, this.tpm); for (const x of this.log) { if (used + need <= this.tpm) break; used -= x.tokens; until = Math.max(until, x.at + 60050); } }
    if (this.otpm) { this.drain(); const over = this.out + Math.min(out, this.otpm) - this.otpm; if (over > 0) until = Math.max(until, t + Math.ceil((over / this.otpm) * 60000) + 250); }
    return Math.max(0, until - t);
  }
  /** Reserve a slot. Callers are served in order. Returns a handle that settles the token estimate. */
  async acquire(tokens, signal, out = 0) {
    const prev = this.chain; let done; this.chain = new Promise((r) => { done = r; });
    try { await prev; for (let w = this.waitFor(tokens, out); w > 0; w = this.waitFor(tokens, out)) await sleep(w, signal); const x = { at: this.now(), tokens }; this.log.push(x); this.drain(); this.out += out; return { settle: (n, used = out) => { x.tokens = n; this.out = Math.max(0, this.out + used - out); } }; } finally { done(); }
  }
  block(ms) { this.blockedUntil = Math.max(this.blockedUntil, this.now() + ms); }
}
export function limiterFor(key, limits) { if (!buckets.has(key)) buckets.set(key, new Limiter(limits)); const b = buckets.get(key); b.rpm = limits.rpm ?? null; b.tpm = limits.tpm ?? null; b.otpm = limits.otpm ?? null; return b; }
