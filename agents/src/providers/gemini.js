import { postJSON, ProviderError } from './errors.js';

export async function complete(p, { system, user, key, signal }) {
  const r = await postJSON(`${p.endpoint.replace(/\/+$/, '')}/models/${encodeURIComponent(p.model)}:generateContent`, {
    headers: { 'x-goog-api-key': key }, timeoutMs: p.timeoutMs, signal,
    body: { systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: user }] }], generationConfig: { maxOutputTokens: p.maxOutputTokens, responseMimeType: 'application/json', ...(p.temperature === null || p.temperature === undefined ? {} : { temperature: p.temperature }), ...(p.extraBody ?? {}) } },
  });
  const u = r.usageMetadata ?? {}; const usage = { inputTokens: u.promptTokenCount ?? 0, outputTokens: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0), cachedTokens: u.cachedContentTokenCount ?? 0, reportedCost: null };
  const c = r.candidates?.[0];
  if (!c) throw new ProviderError('refusal', `No answer (${r.promptFeedback?.blockReason ?? 'blocked'})`, { usage });
  if (c.finishReason === 'MAX_TOKENS') throw new ProviderError('truncated', `Reply hit the ${p.maxOutputTokens}-token limit`, { usage });
  if (c.finishReason && c.finishReason !== 'STOP') throw new ProviderError('refusal', `The model stopped: ${c.finishReason}`, { usage });
  return { text: (c.content?.parts ?? []).filter((x) => !x.thought).map((x) => x.text ?? '').join(''), served: r.modelVersion ?? p.model, ...usage };
}
