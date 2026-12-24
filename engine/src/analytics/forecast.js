import { PARAM_BY_ID } from '../registry/index.js';
import { TRENDED } from '../sim/aggregate.js';

// Controllers may state what they expect their decision to do. The claim is checked against what
// happened, which gives a plain measure of how well a controller understands its town.
export const FORECAST_METRICS = TRENDED;

/** Change that counts as movement: 1.5% of the starting value or half a point, whichever is larger. */
export const tolerance = (id, from) => Math.max(Math.abs(from) * 0.015, ['index', '%'].includes(PARAM_BY_ID.get(id)?.unit) ? 0.5 : 0);

export function cleanForecasts(raw) {
  const out = []; const notes = [];
  for (const f of (Array.isArray(raw) ? raw : []).slice(0, 4)) {
    const days = Math.round(Number(f?.days));
    if (!FORECAST_METRICS.includes(f?.metric)) { notes.push(`forecast metric "${String(f?.metric).slice(0, 40)}" is not measurable`); continue; }
    if (!['up', 'down', 'flat'].includes(f.direction)) { notes.push('forecast direction must be up, down or flat'); continue; }
    if (!(days >= 3 && days <= 180)) { notes.push('forecast days must be 3-180'); continue; }
    out.push({ metric: f.metric, direction: f.direction, days });
  }
  return { forecasts: out, notes };
}

/** `valueAt(id, day)` returns the recorded value, or undefined if that day has not happened. */
export function evaluateForecast(f, observedDay, valueAt) {
  const from = valueAt(f.metric, observedDay); const to = valueAt(f.metric, observedDay + f.days);
  if (from === undefined || to === undefined) return null;
  const eps = tolerance(f.metric, from); const actual = to > from + eps ? 'up' : to < from - eps ? 'down' : 'flat';
  return { ...f, from, to, actual, hit: actual === f.direction, checked: observedDay + f.days };
}
