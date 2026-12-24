// Validated categorical order on the dark surface. A town keeps its colour everywhere.
export const TOWN_COLOR = { alpha: '#338ced', beta: '#e76624', gamma: '#00a888', delta: '#d28e05' };
export const SERIES = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'];
export const CATEGORY_COLOR = { residential: '#338ced', commercial: '#e76624', industrial: '#9887ef', agriculture: '#d28e05', infrastructure: '#9c9c9c', public: '#e24d8b', environment: '#0aac23' };
export const COOL = ['#0a1f40', '#0e3d7e', '#1f69bf', '#4b9bf0', '#9dcbfb', '#dcecff']; export const WARM = ['#2b1408', '#5c2a0c', '#9a4513', '#e76624', '#f7b795', '#fde3d5'];
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
/** Position 0-1 on a single-hue ramp. On a dark page more means lighter. */
export function ramp(x, stops = COOL) { const p = Math.max(0, Math.min(1, x)) * (stops.length - 1); const i = Math.min(stops.length - 2, Math.floor(p)); const a = rgb(stops[i]); const b = rgb(stops[i + 1]); return a.map((q, k) => q + (b[k] - q) * (p - i)); }
export const css = ([r, g, b], a = 1) => `rgba(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)},${a})`; export const toRGB = rgb;
