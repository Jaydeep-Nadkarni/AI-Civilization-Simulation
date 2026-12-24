import { BUILDING_TYPES, CATALOGUE, B, STATUS_CODES, LAYER_BY_ID } from '@fourtowns/engine';
import { GRID, TILE, districtAt } from '@fourtowns/engine/world/terrain.js';
import { session } from '../lib/session.js';
import { CATEGORY_COLOR, COOL, WARM, ramp, toRGB } from '../lib/palette.js';

export { GRID, TILE, districtAt, B }; export const at = (x, y) => y * GRID + x;
export const STATUS = Object.fromEntries(STATUS_CODES.map((x, i) => [x, i])); export const typeOf = (row) => BUILDING_TYPES[row[B.TYPE]]; export const defOf = (row) => CATALOGUE[typeOf(row)];
/** Roads that existed on a day. */
export const roadsOn = (town, day) => { const base = session.maps[town]?.roads ?? []; const later = session.roads[town] ?? []; const seen = new Set(base.map((r) => r[0])); return base.concat(later.filter((r) => r[2] <= day && !seen.has(r[0]))); };
/** Building id at each tile (0 = none). */
export function occupancy(frame) { const o = new Int32Array(GRID * GRID); for (const b of frame.b) { const d = defOf(b); for (let y = b[B.Y]; y < b[B.Y] + d.h; y++) for (let x = b[B.X]; x < b[B.X] + d.w; x++) o[at(x, y)] = b[B.ID]; } return o; }
/** Colour per tile for a layer: Float32 r,g,b,a. Alpha 0 where the layer has no data. */
export function layerColours(id, town, day, frame, roads) {
  const L = LAYER_BY_ID[id]; if (!L || !frame) return null; const g = L.compute(frame, (p) => session.val(town, p, day), { roads, tiles: session.maps[town].tiles }); const out = new Float32Array(GRID * GRID * 4); const stops = L.hue === 'warm' ? WARM : COOL; const cats = L.categories?.map((c) => toRGB(CATEGORY_COLOR[c]));
  for (let i = 0; i < g.length; i++) { const x = g[i]; if (Number.isNaN(x)) continue; const c = cats ? cats[x] : ramp(x, stops); out[i * 4] = c[0]; out[i * 4 + 1] = c[1]; out[i * 4 + 2] = c[2]; out[i * 4 + 3] = 1; } return out;
}
const edges = new Map();
/** Lines between districts, limited to land within 17 tiles of a district centre. */
export function districtEdges(town) { const d = session.maps[town]?.districts; if (!d) return []; const key = `${session.id}|${town}`; if (edges.has(key)) return edges.get(key); const own = (x, y) => { const q = districtAt(d, x + 0.5, y + 0.5); return Math.hypot(q.x - x - 0.5, q.y - y - 0.5) < 17 ? q.id : null; }; const out = []; for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) { const a = own(x, y); if (x + 1 < GRID && own(x + 1, y) !== a) out.push([x + 1, y, x + 1, y + 1]); if (y + 1 < GRID && own(x, y + 1) !== a) out.push([x, y + 1, x + 1, y + 1]); } edges.set(key, out); return out; }
