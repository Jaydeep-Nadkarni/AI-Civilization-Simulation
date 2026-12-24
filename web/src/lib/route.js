import { useSyncExternalStore } from 'react';

// Addresses look like #/run/<id>/<page>/<detail>, so any view can be linked and survives a reload.
const read = () => window.location.hash.replace(/^#\/?/, ''); const parse = (s) => { const [path, q] = s.split('?'); const p = path.split('/').filter(Boolean).map(decodeURIComponent); const query = Object.fromEntries(new URLSearchParams(q)); return p[0] === 'run' ? { run: p[1], page: p[2] ?? 'world', sub: p[3] ?? null, tab: p[4] ?? null, query } : { run: null, page: p[0] ?? 'runs', sub: p[1] ?? null, tab: null, query }; };
let cache = { s: null, v: null }; const snap = () => { const s = read(); if (s !== cache.s) cache = { s, v: parse(s) }; return cache.v; };
export const useRoute = () => useSyncExternalStore((f) => { window.addEventListener('hashchange', f); return () => window.removeEventListener('hashchange', f); }, snap);
export const href = (...parts) => `#/${parts.filter((x) => x !== null && x !== undefined).map(encodeURIComponent).join('/')}`; export const go = (...parts) => { window.location.hash = href(...parts); };
/** Link within the open run. */
export const at = (...parts) => href('run', snap().run, ...parts); export const goAt = (...parts) => { window.location.hash = at(...parts); };
