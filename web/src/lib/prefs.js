import { useSyncExternalStore } from 'react';

// Display choices, remembered on this computer. They never change the simulation.
const KEY = 'four-towns-view'; const DEFAULTS = { quality: 'auto', view: 'iso', layer: null, districts: true, grid: false, cycle: true, town: 'alpha', compare: false };
let state = { ...DEFAULTS }; try { state = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { /* storage may be blocked */ }
const subs = new Set();
export const prefs = () => state;
export function setPrefs(o) { state = { ...state, ...o }; try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* fine without it */ } for (const f of subs) f(); }
export const usePrefs = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => state);
