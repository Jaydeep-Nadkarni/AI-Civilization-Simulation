// Ready-made model profiles. Prices are USD per million tokens and only feed the cost estimate;
// edit config/models.json to change a profile or add one. `keyEnv` names an environment variable:
// the key itself is never written to a file, a database, a log or the browser.
const GROQ = { kind: 'openai', provider: 'Groq', endpoint: 'https://api.groq.com/openai/v1', keyEnv: 'GROQ_API_KEY', maxTokensField: 'max_completion_tokens', limits: { rpm: 10, tpm: 8000, rpd: 100, tpd: 200000 } };
const base = { temperature: 0.4, maxOutputTokens: 3000, timeoutMs: 90000, retries: 3, repairAttempts: 1 };

export const PRESETS = [
  { id: 'groq-gpt-oss-120b', label: 'GPT-OSS 120B (Groq)', ...base, ...GROQ, model: 'openai/gpt-oss-120b', extraBody: { reasoning_effort: 'low', include_reasoning: false }, price: { input: 0.33, output: 0.71, cached: 0.165 } },
  { id: 'groq-qwen3.8-27b', label: 'Qwen 3.8 27B (Groq, preview)', ...base, ...GROQ, model: 'qwen/qwen3.8-27b', limits: { ...GROQ.limits, itpm: 7000, otpm: 1000 }, maxOutputTokens: 1000, extraBody: { reasoning_effort: 'none' }, price: { input: 0.8, output: 4 } }, // Free keys get 1,000 output tokens a minute, too few for hidden reasoning.
  { id: 'groq-gpt-oss-20b', label: 'GPT-OSS 20B (Groq)', ...base, ...GROQ, model: 'openai/gpt-oss-20b', extraBody: { reasoning_effort: 'low', include_reasoning: false }, price: { input: 0.17, output: 0.36, cached: 0.085 } },
  { id: 'claude-opus-5.6', label: 'Claude Opus 5.6 (Anthropic)', ...base, kind: 'anthropic', provider: 'Anthropic', endpoint: null, keyEnv: 'ANTHROPIC_API_KEY', model: 'claude-opus-5-6', temperature: null, effort: 'medium', maxOutputTokens: 16000, timeoutMs: 240000, price: { input: 4, output: 20, cached: 0.2, cacheWrite: 5 } },
  { id: 'openrouter', label: 'OpenRouter (set the model)', ...base, kind: 'openai', provider: 'OpenRouter', endpoint: 'https://openrouter.ai/api/v1', keyEnv: 'OPENROUTER_API_KEY', model: '', price: null },
  { id: 'gemini', label: 'Gemini (set the model)', ...base, kind: 'gemini', provider: 'Google', endpoint: 'https://generativelanguage.googleapis.com/v1beta', keyEnv: 'GEMINI_API_KEY', model: '', maxOutputTokens: 8000, price: null },
  { id: 'openai', label: 'OpenAI (set the model)', ...base, kind: 'openai', provider: 'OpenAI', endpoint: 'https://api.openai.com/v1', keyEnv: 'OPENAI_API_KEY', model: '', maxTokensField: 'max_completion_tokens', temperature: null, maxOutputTokens: 8000, price: null },
  { id: 'mistral', label: 'Mistral (set the model)', ...base, kind: 'openai', provider: 'Mistral', endpoint: 'https://api.mistral.ai/v1', keyEnv: 'MISTRAL_API_KEY', model: '', price: null },
  { id: 'together', label: 'Together (set the model)', ...base, kind: 'openai', provider: 'Together', endpoint: 'https://api.together.xyz/v1', keyEnv: 'TOGETHER_API_KEY', model: '', price: null },
  { id: 'ollama', label: 'Ollama on this computer', ...base, kind: 'openai', provider: 'Ollama', endpoint: 'http://127.0.0.1:11434/v1', keyEnv: null, model: 'qwen3:4b', extraBody: { reasoning_effort: 'none' }, timeoutMs: 600000, retries: 1, price: { input: 0, output: 0 } }, // Hidden reasoning takes minutes per decision on a laptop processor.
  { id: 'mock-growth', label: 'Scripted: growth first', ...base, kind: 'mock', provider: 'Mock', endpoint: null, keyEnv: null, model: 'growth', timeoutMs: 10000, price: { input: 0, output: 0 } },
  { id: 'mock-welfare', label: 'Scripted: people first', ...base, kind: 'mock', provider: 'Mock', endpoint: null, keyEnv: null, model: 'welfare', timeoutMs: 10000, price: { input: 0, output: 0 } },
  { id: 'mock-green', label: 'Scripted: sustainability first', ...base, kind: 'mock', provider: 'Mock', endpoint: null, keyEnv: null, model: 'green', timeoutMs: 10000, price: { input: 0, output: 0 } },
];
export const KEY_ENVS = [...new Set(PRESETS.map((p) => p.keyEnv).filter(Boolean))];

/** Checks a profile that came from a file or the API. Throws with a plain reason. */
export function validateProfile(raw, { allowEndpoints = null } = {}) {
  const p = { ...base, ...raw }; const bad = (m) => { throw new Error(`Model profile "${p.label ?? p.id ?? 'unnamed'}": ${m}`); };
  if (!/^[\w.\-]{1,60}$/.test(p.id ?? '')) bad('id must be letters, digits, dots or dashes');
  if (!['openai', 'gemini', 'anthropic', 'mock'].includes(p.kind)) bad('kind must be openai, gemini, anthropic or mock');
  if (typeof p.model !== 'string' || !/^[\w.\-:/@]{1,120}$/.test(p.model)) bad('model name is missing or has unusual characters');
  if (p.keyEnv && !/^[A-Z][A-Z0-9_]*_API_KEY$/.test(p.keyEnv)) bad('keyEnv must be the name of an environment variable ending in _API_KEY');
  if (p.kind !== 'mock' && p.endpoint) {
    let u; try { u = new URL(p.endpoint); } catch { bad('endpoint is not a URL'); }
    const local = ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname);
    if (u.protocol !== 'https:' && !local) bad('endpoint must use https');
    if (allowEndpoints && !allowEndpoints.includes(u.origin)) bad(`endpoint ${u.origin} is not in config/models.json`);
  }
  const num = (k, lo, hi) => { if (typeof p[k] !== 'number' || !(p[k] >= lo && p[k] <= hi)) bad(`${k} must be ${lo}-${hi}`); };
  if (p.temperature !== null && p.temperature !== undefined) num('temperature', 0, 2); num('maxOutputTokens', 200, 64000); num('timeoutMs', 1000, 900000); num('retries', 0, 8); num('repairAttempts', 0, 3);
  return p;
}
