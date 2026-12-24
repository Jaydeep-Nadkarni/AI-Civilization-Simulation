import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { PARAM_INDEX } from '@fourtowns/engine';
import { session, ORDER } from './session.js';
import { api } from './api.js';

export const useTopic = (t) => useSyncExternalStore(useCallback((f) => session.listen(t, f), [t]), () => session.v[t]);
export const useRun = () => { useTopic('run'); return session; };
export const useStatus = () => { useTopic('status'); return session.status; };
/** The day on screen: the live day, or the one picked in the history bar. */
export const useShown = () => { useTopic('day'); useTopic('view'); return session.shown; };
const SCORE = 'score';
/** Chart rows for [{ key, town, id }], thinned to about `points` rows. `id: 'score'` is the composite score. */
export function useSeries(lines, { from = 0, map = null } = {}) {
  // While days stream in, charts draw every few days to stay quick; once the run rests they show every day.
  const points = useStatus().status === 'running' ? 130 : 400; const v = useTopic('slow'); const w = useTopic('view'); const spec = JSON.stringify(lines.map((l) => [l.key, l.town, l.id]));
  return useMemo(() => { const last = session.shown; const step = Math.max(1, Math.ceil((last - from) / points)); const out = []; const cols = JSON.parse(spec).map(([key, town, id]) => [key, session.data[town], id === SCORE ? 0 : 1 + PARAM_INDEX.get(id)]); const row = (d) => { const r = { day: d }; for (const [k, data, i] of cols) if (data?.[d]) r[k] = data[d][i]; return map ? map(r) : r; }; for (let d = from; d < last; d += step) out.push(row(d)); if (last >= 0) out.push(row(last)); return out; }, [v, w, spec, from, points]); // eslint-disable-line react-hooks/exhaustive-deps
}
/** Values of many parameters for one town and day. */
export function useValues(town, ids) { const day = useShown(); return useMemo(() => Object.fromEntries(ids.map((id) => [id, id === SCORE ? session.score(town, day) : session.val(town, id, day)])), [day, town, ids.join()]); } // eslint-disable-line react-hooks/exhaustive-deps

/** Fetch something and keep it fresh while the run moves, at most every `every` ms. */
export function useRemote(path, { every = 0, when = true } = {}) {
  const day = useTopic('slow'); const [state, set] = useState({ data: null, error: null, path: null }); const last = useRef(0); const [tick, again] = useState(0);
  useEffect(() => { if (!when || !path) return undefined; const wait = state.path === path ? Math.max(0, last.current + every - Date.now()) : 0; const c = new AbortController(); const t = setTimeout(() => { last.current = Date.now(); api(path, { signal: c.signal }).then((data) => set({ data, error: null, path })).catch((e) => { if (e.name !== 'AbortError') set((s) => ({ data: s.path === path ? s.data : null, error: e.message, path })); }); }, wait); return () => { clearTimeout(t); if (!every) c.abort(); }; }, [path, when, every ? day : 0, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  return { data: state.path === path ? state.data : null, error: state.path === path ? state.error : null, loading: state.path !== path, reload: () => again((x) => x + 1) };
}
export const useView = (name, args = {}, every = 1500) => { const q = new URLSearchParams(Object.entries(args).filter(([, x]) => x !== null && x !== undefined)).toString(); useRun(); return useRemote(session.id && session.day >= 0 ? `/runs/${session.id}/view/${name}${q ? `?${q}` : ''}` : null, { every }); };
export { ORDER };
