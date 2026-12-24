import http from 'node:http';
import { validateProfile } from '@fourtowns/agents';

/** A local stand-in for a provider. `script` is a list of replies, or a function of the request. */
export async function fakeProvider(script) {
  const seen = []; const server = http.createServer((req, res) => { let b = ''; req.on('data', (d) => { b += d; }); req.on('end', async () => { const q = { url: req.url, headers: req.headers, body: JSON.parse(b) }; seen.push(q); const r = typeof script === 'function' ? await script(q, seen.length - 1) : script[Math.min(seen.length - 1, script.length - 1)]; if (r.hang) return; res.writeHead(r.status ?? 200, { 'content-type': 'application/json', ...r.headers }); res.end(typeof r.body === 'string' ? r.body : JSON.stringify(r.body)); }); });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok)); const url = `http://127.0.0.1:${server.address().port}/v1`;
  return { url, seen, close: () => { server.closeAllConnections(); return new Promise((ok) => server.close(ok)); } };
}
export const chat = (content, o = {}) => ({ body: { model: 'served-model', choices: [{ finish_reason: 'stop', message: { content: typeof content === 'string' ? content : JSON.stringify(content) }, ...o.choice }], usage: { prompt_tokens: 1000, completion_tokens: 200, prompt_tokens_details: { cached_tokens: 400 }, ...o.usage } } });
export const profile = (url, o = {}) => validateProfile({ id: 'test', label: 'Test', kind: 'openai', provider: 'Fake', endpoint: url, keyEnv: 'TEST_API_KEY', model: 'm-1', retries: 1, timeoutMs: 3000, price: { input: 1, output: 2, cached: 0.5 }, ...o });
export const ENV = { TEST_API_KEY: 'not-a-real-key-000000' };
