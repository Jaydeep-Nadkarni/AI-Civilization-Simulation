import { CATALOGUE, BUILDING_TYPES, STATUS_CODES } from './catalogue.js';
import { GRID, idx, inGrid } from './terrain.js';
import { B } from '../record/frame.js';
import { clamp } from '../core/util.js';

// Map layers. Each turns one town's frame and parameters into a value 0-1 per tile (NaN = no data).
// Town-wide figures come from the parameters; the spatial pattern comes from where buildings stand.
// Layers marked `modelled` spread a town-wide figure over space by distance, and the legend says so.
const L = (id, name, group, unit, scale, o) => ({ id, name, group, unit, scale, modelled: false, ...o });
const OPERATIONAL = STATUS_CODES.indexOf('operational');
const rows = (f, test) => f.b.filter((b) => test(CATALOGUE[BUILDING_TYPES[b[B.TYPE]]], b));
const live = (b) => b[B.STATUS] === OPERATIONAL;

/** Add a smooth bump of `value` around each building. */
function spread(field, list, radius, value) {
  for (const b of list) {
    const d = CATALOGUE[BUILDING_TYPES[b[B.TYPE]]]; const v = value(d, b); if (!v) continue;
    const cx = b[B.X] + d.w / 2; const cy = b[B.Y] + d.h / 2; const R = Math.ceil(radius);
    for (let y = Math.floor(cy - R); y <= cy + R; y++) for (let x = Math.floor(cx - R); x <= cx + R; x++) { if (!inGrid(x, y)) continue; const q = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / radius; if (q < 1) field[idx(x, y)] += v * (1 - q * q) ** 2; }
  }
  return field;
}
/** Fill only the footprints. */
function stamp(field, list, value) { for (const b of list) { const d = CATALOGUE[BUILDING_TYPES[b[B.TYPE]]]; const v = value(d, b); for (let y = b[B.Y]; y < b[B.Y] + d.h; y++) for (let x = b[B.X]; x < b[B.X] + d.w; x++) field[idx(x, y)] = v; } return field; }
const zero = () => new Float32Array(GRID * GRID); const blank = () => new Float32Array(GRID * GRID).fill(NaN);
const scaleTo = (field, k, cut = 0.02) => { for (let i = 0; i < field.length; i++) { const x = clamp(field[i] * k, 0, 1); field[i] = x < cut ? NaN : x; } return field; };
const near = (f, radius, test, weight = () => 1) => spread(zero(), rows(f, (d, b) => live(b) && test(d)), radius, weight);

export const LAYERS = [
  L('population', 'Population density', 'People', 'residents per hectare', 'sequential', { max: 420, compute: (f) => scaleTo(spread(zero(), rows(f, (d, b) => live(b) && d.effects.homes), 3.4, (d, b) => b[B.OCCUPANTS]), 1 / 90) }),
  L('land_use', 'Land ownership and use', 'Land', 'category', 'category', { categories: ['residential', 'commercial', 'industrial', 'agriculture', 'infrastructure', 'public', 'environment'], compute: (f) => { const cats = ['residential', 'commercial', 'industrial', 'agriculture', 'infrastructure', 'public', 'environment']; return stamp(blank(), f.b, (d) => cats.indexOf(d.category)); } }),
  L('residential', 'Residential development', 'Land', 'homes', 'sequential', { max: 42, compute: (f) => stamp(blank(), rows(f, (d) => d.effects.homes), (d) => clamp(Math.sqrt(d.effects.homes / 42), 0.15, 1)) }),
  L('industrial', 'Industrial activity', 'Economy', 'units a day', 'sequential', { max: 200, compute: (f) => stamp(blank(), rows(f, (d) => d.category === 'industrial'), (d, b) => (live(b) ? clamp(0.12 + b[B.OUTPUT] / 200, 0.12, 1) : 0.05)) }),
  L('commercial', 'Commercial activity', 'Economy', 'INR sales a day', 'sequential', { max: 36000, compute: (f) => stamp(blank(), rows(f, (d) => d.category === 'commercial'), (d, b) => (live(b) ? clamp(0.12 + Math.sqrt(b[B.OUTPUT] / 36000), 0.12, 1) : 0.05)) }),
  L('agriculture', 'Agricultural productivity', 'Economy', '% of potential growth', 'sequential', { max: 100, compute: (f) => stamp(blank(), rows(f, (d) => d.effects.crops || d.effects.protectedCrops), (d, b) => (live(b) ? clamp(b[B.OUTPUT] / (d.effects.crops ?? d.effects.protectedCrops), 0, 1) : 0)) }),
  L('employment', 'Employment', 'People', 'workers nearby', 'sequential', { max: 90, compute: (f) => scaleTo(spread(zero(), rows(f, (d, b) => live(b)), 3.2, (d, b) => b[B.WORKERS]), 1 / 60) }),
  L('wealth', 'Property wealth', 'People', 'INR lakh per tile', 'sequential', { max: 40, compute: (f, v) => stamp(blank(), rows(f, (d) => d.category !== 'infrastructure' && d.category !== 'environment'), (d, b) => clamp(((d.cost / (d.w * d.h)) * (b[B.CONDITION] / 100) * (v('housing.priceIndex') / 100)) / 4000000, 0.03, 1)) }),
  L('electricity', 'Electricity supply', 'Services', '% of need met', 'sequential', { max: 100, modelled: true, compute: (f, v) => { const reach = near(f, 26, (d) => d.effects.gridNetwork || d.effects.thermal); const k = v('energy.reliability') / 100; return stamp(blank(), f.b, (d, b) => clamp((0.45 + 0.55 * clamp(reach[idx(b[B.X], b[B.Y])] * 1.6, 0, 1)) * k * (v('energy.coverage') / 100), 0, 1)); } }),
  L('water', 'Water supply', 'Services', '% of need met', 'sequential', { max: 100, modelled: true, compute: (f, v) => { const reach = near(f, 32, (d) => d.effects.waterNetwork); return stamp(blank(), f.b, (d, b) => clamp((0.5 + 0.5 * clamp(reach[idx(b[B.X], b[B.Y])] * 1.7, 0, 1)) * v('water.supplyRatio') * (v('water.coverage') / 100), 0, 1)); } }),
  L('transport', 'Transport connectivity', 'Services', 'access index', 'sequential', { max: 100, compute: (f, v, ground) => { const g = zero(); for (const [k] of ground.roads) { const x0 = k % GRID; const y0 = (k / GRID) | 0; for (let y = y0 - 3; y <= y0 + 3; y++) for (let x = x0 - 3; x <= x0 + 3; x++) if (inGrid(x, y)) g[idx(x, y)] += Math.max(0, 1 - Math.hypot(x - x0, y - y0) / 3.6) * 0.16; } const q = 0.35 + 0.65 * (v('transport.roadCondition') / 100) - 0.3 * (v('transport.congestion') / 100); return scaleTo(g, q, 0.04); } }),
  L('pollution', 'Pollution', 'Environment', 'index', 'sequential', { max: 100, hue: 'warm', compute: (f, v) => { const g = spread(zero(), rows(f, (d, b) => live(b) && d.pollution), 13, (d) => d.pollution); const base = v('env.pollution') / 100; for (let i = 0; i < g.length; i++) g[i] = clamp(base * (0.45 + 0.9 * g[i]), 0, 1); return g; } }),
  L('environment', 'Environmental quality', 'Environment', 'index', 'sequential', { max: 100, compute: (f, v, ground) => { const bad = spread(zero(), rows(f, (d, b) => live(b) && d.pollution), 12, (d) => d.pollution); const good = spread(zero(), rows(f, (d, b) => live(b) && (d.effects.green || d.effects.trees)), 6, () => 0.5); const base = v('env.index') / 100; const g = zero(); for (let i = 0; i < g.length; i++) g[i] = clamp(base * (1.05 - 0.45 * bad[i]) + 0.18 * good[i] + (ground.tiles[i] === 2 ? 0.16 : 0), 0, 1); return g; } }),
  L('safety', 'Public safety', 'Services', 'index', 'sequential', { max: 100, modelled: true, compute: (f, v) => { const reach = near(f, 22, (d) => d.effects.policePosts || d.effects.firePosts); const busy = spread(zero(), rows(f, (d, b) => live(b) && d.category === 'commercial'), 6, () => 0.12); return stamp(blank(), f.b, (d, b) => { const k = idx(b[B.X], b[B.Y]); return clamp((v('gov.safety') / 100) * (0.72 + 0.4 * clamp(reach[k], 0, 1)) - 0.25 * busy[k] * (v('gov.crimeRate') / 60), 0, 1); }); } }),
  L('healthcare', 'Healthcare access', 'Services', 'index', 'sequential', { max: 100, modelled: true, compute: (f, v) => { const reach = near(f, 24, (d) => d.effects.beds, (d) => Math.min(1, 0.55 + d.effects.beds / 200)); return stamp(blank(), rows(f, (d) => d.effects.homes || d.jobs > 0), (d, b) => clamp((v('health.access') / 100) * (0.45 + 0.75 * clamp(reach[idx(b[B.X], b[B.Y])], 0, 1)), 0, 1)); } }),
];
export const LAYER_BY_ID = Object.fromEntries(LAYERS.map((x) => [x.id, x]));
