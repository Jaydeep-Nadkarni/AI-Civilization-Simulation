import { ProviderError, redact } from './errors.js';

let SDK = null;
/** Claude, through the official SDK. The SDK is optional and loaded only when a town uses it. */
export async function complete(p, { system, user, key, signal }) {
  try { SDK ??= (await import('@anthropic-ai/sdk')).default; } catch { throw new ProviderError('bad_request', 'The @anthropic-ai/sdk package is not installed. Run npm install.'); }
  const client = new SDK({ apiKey: key, maxRetries: 0, timeout: p.timeoutMs, ...(p.endpoint ? { baseURL: p.endpoint } : {}) });
  // The rules block is identical on every call, so it is marked for prompt caching.
  const body = { model: p.model, max_tokens: p.maxOutputTokens, system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }], messages: [{ role: 'user', content: user }], ...(p.effort ? { output_config: { effort: p.effort } } : {}) };
  let m;
  try {
    // Off by default: a refusal answered by a different model would hand the town to another player.
    m = p.refusalFallback ? await client.beta.messages.create({ ...body, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }, { signal }) : await client.messages.create(body, { signal });
  } catch (e) {
    if (signal?.aborted) throw new ProviderError('aborted', 'Stopped');
    if (e instanceof SDK.APIConnectionTimeoutError) throw new ProviderError('timeout', `No reply within ${Math.round(p.timeoutMs / 1000)} s`);
    if (e instanceof SDK.APIConnectionError) throw new ProviderError('network', 'Could not reach the provider');
    if (e instanceof SDK.APIError) { const wait = Number(e.headers?.get?.('retry-after') ?? e.headers?.['retry-after']) * 1000 || null; const kind = e.status === 429 ? 'rate_limit' : e.status === 401 || e.status === 403 ? 'auth' : e.status >= 500 ? 'server' : /credit balance/i.test(e.message) ? 'quota' : 'bad_request'; throw new ProviderError(kind, redact(e.message), { status: e.status, retryAfterMs: wait }); }
    throw e;
  }
  const u = m.usage ?? {}; const cached = u.cache_read_input_tokens ?? 0; const written = u.cache_creation_input_tokens ?? 0;
  const usage = { inputTokens: (u.input_tokens ?? 0) + cached + written, outputTokens: u.output_tokens ?? 0, cachedTokens: cached, cacheWriteTokens: written, reportedCost: null };
  if (m.stop_reason === 'refusal') throw new ProviderError('refusal', `The model declined (${m.stop_details?.category ?? 'no category'})`, { usage });
  if (m.stop_reason === 'max_tokens') throw new ProviderError('truncated', `Reply hit the ${p.maxOutputTokens}-token limit`, { usage });
  if (m.stop_reason === 'schema_enforcement_failed') throw new ProviderError('server', 'Reply did not match the schema', { usage });
  return { text: m.content.filter((b) => b.type === 'text').map((b) => b.text).join(''), served: m.model, ...usage };
}
