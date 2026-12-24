import { session } from '../lib/session.js';

// One clock for everything that moves on the map. It advances only while the simulation (or a
// time-lapse) is running, so pausing the simulation freezes traffic, weather, smoke and daylight.
const RATE = { 1: 1, 5: 1.7, 10: 2.4, 50: 3.6 }; const DAYLIGHT_SECONDS = 48;
export const clock = { t: 0, light: 8, lapse: false, cycle: true, moving: false };
export function tick(dt) { const s = session.status; const run = clock.lapse || (session.viewDay === null && s.status === 'running' && !s.thinking); clock.moving = run; if (!run) return 0; const d = Math.min(dt, 0.1) * (clock.lapse ? 2 : RATE[s.speed] ?? 1); clock.t += d; clock.light = (clock.light + Math.min(dt, 0.1)) % DAYLIGHT_SECONDS; return d; }
/** Daylight from 0 (night) to 1. One visual cycle takes 48 s of running time, not one simulated day, because a flash per day would be unpleasant and unsafe at high speed. */
export const daylight = () => { if (!clock.cycle) return 1; const p = clock.light / DAYLIGHT_SECONDS; const x = Math.sin(p * Math.PI * 2) * 1.6 + 0.75; return Math.max(0, Math.min(1, x)); };
