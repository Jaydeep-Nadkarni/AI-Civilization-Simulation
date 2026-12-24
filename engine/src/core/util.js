export const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
export const lerp = (a, b, t) => a + (b - a) * t;
/** Partial adjustment: move `speed` of the way to the target. */
export const toward = (x, target, speed) => x + (target - x) * speed;
/** Saturating response to spending: 0 at nothing, 0.63 at `scale`, approaching 1. */
export const saturate = (spend, scale) => 1 - Math.exp(-Math.max(0, spend) / scale);
export const sum = (xs) => { let s = 0; for (const x of xs) s += x; return s; };
export const mean = (xs) => (xs.length ? sum(xs) / xs.length : 0);
export const round = (x, d = 0) => { const k = 10 ** d; return Math.round(x * k) / k; };
export const safeDiv = (a, b, fallback = 0) => (b > 0 ? a / b : fallback);
export const clone = (x) => structuredClone(x);
/** Push onto a bounded rolling window. */
export function pushWindow(win, x, size) { win.push(x); if (win.length > size) win.shift(); }

/** Largest-remainder split of an integer total by weights. */
export function apportion(total, weights) {
  const w = sum(weights);
  if (w <= 0 || total <= 0) return weights.map(() => 0);
  const raw = weights.map((x) => (total * x) / w);
  const out = raw.map(Math.floor);
  let left = Math.round(total - sum(out));
  const order = raw.map((x, i) => [x - Math.floor(x), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let i = 0; left > 0 && i < order.length; i++, left--) out[order[i][1]] += 1;
  return out;
}

export function formatINR(x) {
  const a = Math.abs(x);
  const s = x < 0 ? '-' : '';
  if (a >= 1e7) return `${s}₹${(a / 1e7).toFixed(2)} crore`;
  if (a >= 1e5) return `${s}₹${(a / 1e5).toFixed(2)} lakh`;
  return `${s}₹${Math.round(a).toLocaleString('en-IN')}`;
}

/** "1 pupil", "3 pupils". */
export const count = (n, one, many = `${one}s`) => `${n.toLocaleString('en-IN')} ${n === 1 ? one : many}`;
/** Lower-cases the first letter, leaving initials such as GDP alone. */
export const lowerFirst = (s) => (/^[A-Z]{2}/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1));
export const withArticle = (s) => `${/^[aeiou]/i.test(s) ? 'an' : 'a'} ${s}`;
