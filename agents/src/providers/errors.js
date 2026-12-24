/** `kind`: timeout, network, rate_limit, quota, auth, bad_request, too_large, refusal, truncated, invalid_output, server, aborted. */
export class ProviderError extends Error {
  constructor(kind, message, o = {}) { super(message); this.name = 'ProviderError'; this.kind = kind; this.status = o.status ?? null; this.retryAfterMs = o.retryAfterMs ?? null; this.usage = o.usage ?? null; }
  get retryable() { return ['timeout', 'network', 'rate_limit', 'server'].includes(this.kind); }
}
// Provider error bodies can echo request headers. Nothing that looks like a credential or an account id is kept.
export const redact = (s) => String(s ?? '').replace(/(sk-|gsk_|AIza|key-|Bearer\s+)[A-Za-z0-9_\-.]{6,}/g, '$1[redacted]').replace(/\borg[-_][A-Za-z0-9]{6,}/g, 'org_[redacted]').replace(/\s+/g, ' ').slice(0, 300);

export function fromStatus(status, body, headers) {
  const h = headers?.get?.('retry-after'); let wait = h ? (Number.isFinite(Number(h)) ? Number(h) * 1000 : Date.parse(h) - Date.now()) : null; if (!(wait > 0)) wait = null;
  const text = redact(body); const o = { status, retryAfterMs: wait };
  // The prompt does not fit the model or the account's allowance for one request. A shorter one may.
  if (status === 413 || ([400, 422, 429].includes(status) && /request too large|context.{0,3}length|context window|maximum context|prompt is too long|input token count/i.test(body ?? ''))) return new ProviderError('too_large', `The request was too large (${status}). ${text}`, o);
  if (status === 401 || status === 403) return new ProviderError('auth', `Provider refused the API key (${status}). ${text}`, o);
  if (status === 402) return new ProviderError('quota', `Provider account has no credit. ${text}`, o);
  if (status === 429) return /insufficient_quota|per day|daily|TPD|RPD/i.test(body ?? '') || (wait ?? 0) > 180000 ? new ProviderError('quota', `Provider quota reached. ${text}`, o) : new ProviderError('rate_limit', `Rate limited. ${text}`, o);
  // The provider's own JSON mode gave up on the model's reply. That is a bad answer, so the model may repair it.
  if (status === 400 && /json_validate_failed|failed to generate json/i.test(body ?? '')) return new ProviderError('invalid_output', 'The reply was not valid JSON', o);
  if (status === 408) return new ProviderError('timeout', 'Provider timed out', o);
  if (status >= 500) return new ProviderError('server', `Provider error ${status}. ${text}`, o);
  return new ProviderError('bad_request', `Provider rejected the request (${status}). ${text}`, o);
}

export async function postJSON(url, { headers, body, timeoutMs, signal }) {
  const timer = AbortSignal.timeout(timeoutMs); const joined = signal ? AbortSignal.any([timer, signal]) : timer;
  let res; let text;
  try { res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal: joined, redirect: 'error' }); text = await res.text(); } catch (e) {
    if (signal?.aborted) throw new ProviderError('aborted', 'Stopped');
    if (timer.aborted) throw new ProviderError('timeout', `No reply within ${Math.round(timeoutMs / 1000)} s`);
    throw new ProviderError('network', `Could not reach the provider: ${redact(e.cause?.message ?? e.message)}`);
  }
  if (!res.ok) throw fromStatus(res.status, text, res.headers);
  try { return JSON.parse(text); } catch { throw new ProviderError('server', 'Provider sent a reply that is not JSON'); }
}
