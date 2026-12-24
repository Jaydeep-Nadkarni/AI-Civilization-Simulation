import { postJSON, ProviderError } from './errors.js';

/** Any OpenAI-compatible chat endpoint: Groq, OpenRouter, Mistral, Together, OpenAI, Ollama. */
export async function complete(p, { system, user, key, signal }) {
  const body = { model: p.model, messages: [{ role: 'system', content: system }, { role: 'user', content: user }], [p.maxTokensField ?? 'max_tokens']: p.maxOutputTokens, ...(p.temperature === null || p.temperature === undefined ? {} : { temperature: p.temperature }), ...(p.jsonMode === false ? {} : { response_format: { type: 'json_object' } }), ...(p.extraBody ?? {}) };
  const r = await postJSON(`${p.endpoint.replace(/\/+$/, '')}/chat/completions`, { headers: key ? { authorization: `Bearer ${key}` } : {}, body, timeoutMs: p.timeoutMs, signal });
  const c = r.choices?.[0]; const u = r.usage ?? {};
  const usage = { inputTokens: u.prompt_tokens ?? 0, outputTokens: u.completion_tokens ?? 0, cachedTokens: u.prompt_tokens_details?.cached_tokens ?? 0, reportedCost: typeof u.cost === 'number' ? u.cost : null };
  if (!c) throw new ProviderError('server', 'Reply has no choices', { usage });
  if (c.finish_reason === 'content_filter' || c.message?.refusal) throw new ProviderError('refusal', 'The model declined to answer', { usage });
  if (c.finish_reason === 'length') throw new ProviderError('truncated', `Reply hit the ${p.maxOutputTokens}-token limit`, { usage });
  return { text: c.message?.content ?? '', served: r.model ?? p.model, ...usage };
}
