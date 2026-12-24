import { formatINR, PARAM_BY_ID, dateOf, MONTHS } from '@fourtowns/engine';

const n = (x, d) => x.toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d });
const auto = (x) => { const a = Math.abs(x); return n(x, a >= 1000 ? 0 : a >= 100 ? 0 : a >= 10 ? 1 : a === 0 ? 0 : a >= 1 ? 1 : 2); };
/** A value with its unit, short enough for a tile or a table cell. */
export function fmt(x, unit = '') {
  if (x === null || x === undefined || Number.isNaN(x)) return '–'; const money = /^INR/.test(unit);
  if (money) { const [, rest = ''] = unit.match(/^INR(?:\/(.+))?$/) ?? []; const tail = { day: ' a day', yr: ' a year' }[rest] ?? (rest ? ` per ${rest.replace(/^person\/day$/, 'person a day').replace(/^unit\/day$/, 'unit a day')}` : ''); return (Math.abs(x) >= 1e5 ? formatINR(x) : `₹${auto(x)}`) + tail; }
  if (unit === '%') return `${n(x, 1)}%`; if (/^%/.test(unit)) return `${n(x, 1)}${unit.replace('%/yr', '% a year').replace('%/day', '% a day')}`;
  if (['people', 'households', 'units', 'jobs', 'pupils', 'buildings', 'projects', 'laws', 'bills', 'events', 'cases', 'departments', 'treaties', 'students', 'workers', 'beds', 'firms', 'tiles', 'count', 'bridges'].includes(unit)) return n(x, 0);
  if (['index', '0-100', ''].includes(unit)) return n(x, Math.abs(x) >= 1000 ? 0 : 1); if (unit === 'ratio' || unit === 'exponent') return n(x, 2); return `${auto(x)} ${unit}`;
}
export const fmtParam = (id, x) => fmt(x, PARAM_BY_ID.get(id)?.unit); export const unitOf = (id) => PARAM_BY_ID.get(id)?.unit ?? ''; export const labelOf = (id) => PARAM_BY_ID.get(id)?.label ?? id;
export const axis = (x, unit) => { const a = Math.abs(x); if (/^INR/.test(unit)) return `${x < 0 ? '−' : ''}₹${a >= 1e7 ? `${+(a / 1e7).toFixed(1)} cr` : a >= 1e5 ? `${+(a / 1e5).toFixed(1)} L` : a >= 1000 ? `${+(a / 1000).toFixed(1)}k` : +a.toFixed(1)}`; const s = a >= 1e5 ? `${+(x / 1e5).toFixed(1)} L` : a >= 1e4 ? `${+(x / 1000).toFixed(0)}k` : `${+x.toFixed(a < 1 ? 2 : 1)}`; return unit.startsWith('%') ? `${s}%` : s; };
export const signed = (x, d = 1, tail = '') => (x === null || x === undefined || Number.isNaN(x) ? '–' : Math.abs(x) < 0.5 / 10 ** d ? `0${tail}` : `${x > 0 ? '+' : ''}${n(x, d)}${tail}`);
export const dateText = (day) => { if (day < 1) return 'Before day 1'; const d = dateOf(Math.min(365, day)); return `${d.dayOfMonth} ${MONTHS[d.month - 1]}`; };
export const words = (s) => { const t = String(s ?? '').replace(/_/g, ' '); return t.charAt(0).toUpperCase() + t.slice(1); };
export const usd = (x) => (x === null || x === undefined ? 'not priced' : x === 0 ? '$0' : x < 0.01 ? `$${x.toFixed(4)}` : `$${x.toFixed(2)}`); export const ms = (x) => (x >= 1000 ? `${(x / 1000).toFixed(1)} s` : `${Math.round(x)} ms`);
export const compact = (x) => (x >= 1e6 ? `${(x / 1e6).toFixed(1)}M` : x >= 1e4 ? `${(x / 1000).toFixed(0)}k` : n(x, 0));
