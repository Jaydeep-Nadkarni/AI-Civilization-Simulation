// Stateless randomness. Every draw is a pure function of its arguments, so there is no generator
// state to save, and two towns that behave identically always see identical luck.

function hashString(str, h = 2166136261) {
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mix(h) {
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** Uniform in [0, 1). `stream` separates independent sources: 'world', 'town', 'map:alpha', ... */
export function rand(seed, stream, day, label, index = 0) {
  let h = hashString(String(seed));
  h = hashString(stream, h);
  h = mix(h ^ Math.imul(day + 1, 0x9e3779b1));
  h = hashString(label, h);
  h = mix(h ^ Math.imul(index + 1, 0x7f4a7c15));
  return h / 4294967296;
}

export function randNormal(seed, stream, day, label, index = 0) {
  const u = Math.max(1e-9, rand(seed, stream, day, label, index * 2 + 1000));
  const w = rand(seed, stream, day, label, index * 2 + 1001);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * w);
}

/** Poisson draw by inverse CDF. One uniform per draw keeps common random numbers aligned. */
export function poisson(mean, u) {
  if (!(mean > 0)) return 0;
  if (mean > 60) return Math.max(0, Math.round(mean + Math.sqrt(mean) * inverseNormal(u)));
  let p = Math.exp(-mean);
  let cdf = p;
  let k = 0;
  while (u > cdf && k < 400) { k += 1; p *= mean / k; cdf += p; }
  return k;
}

/** Integer whose expectation is x. */
export const stochRound = (x, u) => Math.floor(x) + (u < x - Math.floor(x) ? 1 : 0);

/** Acklam's approximation to the inverse standard normal CDF. */
export function inverseNormal(p) {
  const q = Math.min(1 - 1e-9, Math.max(1e-9, p));
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  if (q < 0.02425) {
    const r = Math.sqrt(-2 * Math.log(q));
    return (((((c[0] * r + c[1]) * r + c[2]) * r + c[3]) * r + c[4]) * r + c[5]) / ((((d[0] * r + d[1]) * r + d[2]) * r + d[3]) * r + 1);
  }
  if (q > 1 - 0.02425) return -inverseNormal(1 - q);
  const r = q - 0.5;
  const s = r * r;
  return ((((((a[0] * s + a[1]) * s + a[2]) * s + a[3]) * s + a[4]) * s + a[5]) * r) / (((((b[0] * s + b[1]) * s + b[2]) * s + b[3]) * s + b[4]) * s + 1);
}

export function normalCdf(x) {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const d = 0.3989422804014327 * Math.exp((-x * x) / 2);
  const p = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return x > 0 ? 1 - p : p;
}
