/** All traffic with the server. Errors carry the server's own explanation. */
export async function api(path, { method = 'GET', body, signal, raw = false } = {}) {
  let r; try { r = await fetch(`/api${path}`, { method, signal, headers: body ? { 'content-type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined }); } catch (e) { if (e.name === 'AbortError') throw e; throw new Error('The server is not answering. Is it running?'); }
  if (!r.ok) { let m = `The server answered ${r.status}`; try { m = (await r.json()).error ?? m; } catch { /* keep the status text */ } throw Object.assign(new Error(m), { status: r.status }); }
  if (raw) return r; return r.status === 204 ? null : r.json();
}
