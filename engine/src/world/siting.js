import { GRID, TILE, idx, inGrid, districtsFor } from './terrain.js';
import { CATALOGUE } from './catalogue.js';

// Land use and siting. `map.tiles` is terrain + roads; `map.occ` holds the building id on a tile.
const HOME_DISTRICT = {
  residential: ['north', 'west'], commercial: ['market', 'civic'], industrial: ['works'], agriculture: ['fields'], infrastructure: ['works'], public: ['civic', 'north', 'west'], environment: ['west', 'civic'],
};
const OVERRIDE = { waste_treatment: ['works'], recycling_centre: ['works'], reservoir: ['fields', 'west'], forest_reserve: ['fields', 'north'], solar_farm: ['fields', 'works'], wind_farm: ['fields', 'works'], warehouse: ['works', 'market'], bus_depot: ['market', 'works'], military_base: ['works', 'fields'], railway: ['works', 'market'] };

export function createMap(terrain, townId, variant) {
  return { variant, tiles: terrain.tiles, height: terrain.height, occ: new Int32Array(GRID * GRID), districts: districtsFor(townId, variant) };
}

const free = (map, x, y) => inGrid(x, y) && map.tiles[idx(x, y)] === TILE.LAND && map.occ[idx(x, y)] === 0;

export function footprintFree(map, x, y, w, h) {
  if (x < 1 || y < 1 || x + w > GRID - 1 || y + h > GRID - 1) return false;
  for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (!free(map, i, j)) return false;
  return true;
}

/** Tiles orthogonally adjacent to a footprint. */
function border(x, y, w, h) {
  const out = [];
  for (let i = x; i < x + w; i++) out.push([i, y - 1], [i, y + h]);
  for (let j = y; j < y + h; j++) out.push([x - 1, j], [x + w, j]);
  return out;
}

/** Shortest tile path over open land from a footprint to the road network; [] if already adjacent, null if unreachable. */
export function pathToRoad(map, x, y, w, h, maxLen = 14) {
  const start = border(x, y, w, h).filter(([i, j]) => inGrid(i, j));
  for (const [i, j] of start) if (map.tiles[idx(i, j)] === TILE.ROAD) return [];
  const prev = new Map(); const queue = [];
  const own = (i, j) => i >= x && i < x + w && j >= y && j < y + h;
  for (const [i, j] of start) if (free(map, i, j)) { prev.set(idx(i, j), -1); queue.push([i, j, 1]); }
  for (let q = 0; q < queue.length; q++) {
    const [i, j, len] = queue[q];
    if (len > maxLen) return null;
    for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) {
      if (!inGrid(a, b) || own(a, b)) continue;
      if (map.tiles[idx(a, b)] === TILE.ROAD) {
        const path = []; let k = idx(i, j);
        while (k !== -1) { path.push(k); k = prev.get(k); }
        return path;
      }
      if (free(map, a, b) && !prev.has(idx(a, b))) { prev.set(idx(a, b), idx(i, j)); queue.push([a, b, len + 1]); }
    }
  }
  return null;
}

function nearWater(map, x, y, w, h, r) {
  for (let j = y - r; j < y + h + r; j++) for (let i = x - r; i < x + w + r; i++) if (inGrid(i, j) && map.tiles[idx(i, j)] === TILE.WATER) return true;
  return false;
}

/** Deterministic best site: close to the right district, close to a road, spaced sensibly. */
export function findSite(map, type, district = null) {
  const def = CATALOGUE[type];
  if (def.site === 'river') return findBridgeSite(map);
  const wanted = district ? [district] : OVERRIDE[type] ?? HOME_DISTRICT[def.category];
  const anchors = map.districts.filter((d) => wanted.includes(d.id));
  if (!anchors.length) return null;
  const candidates = [];
  for (let y = 1; y < GRID - def.h - 1; y++) {
    for (let x = 1; x < GRID - def.w - 1; x++) {
      if (!footprintFree(map, x, y, def.w, def.h)) continue;
      const cx = x + def.w / 2; const cy = y + def.h / 2;
      let score = Infinity;
      for (const a of anchors) score = Math.min(score, Math.hypot(a.x - cx, a.y - cy));
      if (def.site === 'water' && !nearWater(map, x, y, def.w, def.h, 3)) score += 30;
      candidates.push([score, x, y]);
    }
  }
  candidates.sort((a, b) => a[0] - b[0] || a[2] - b[2] || a[1] - b[1]);
  let best = null;
  for (let i = 0; i < Math.min(candidates.length, 90); i++) {
    const [score, x, y] = candidates[i];
    if (best && score >= best.score) break;
    const path = pathToRoad(map, x, y, def.w, def.h);
    if (!path) continue;
    const total = score + path.length * 1.6;
    if (!best || total < best.score) best = { x, y, path, score: total };
  }
  return best;
}

function findBridgeSite(map) {
  const c = GRID / 2; let best = null;
  for (let y = 2; y < GRID - 2; y++) {
    for (let x = 2; x < GRID - 2; x++) {
      if (map.tiles[idx(x, y)] !== TILE.WATER || map.occ[idx(x, y)] !== 0) continue;
      const score = Math.hypot(x - c, y - c);
      if (!best || score < best.score) best = { x, y, path: [], score };
    }
  }
  return best;
}

export function occupy(map, building) {
  for (let j = building.y; j < building.y + building.h; j++) for (let i = building.x; i < building.x + building.w; i++) map.occ[idx(i, j)] = building.id;
}
export function vacate(map, building) {
  for (let j = building.y; j < building.y + building.h; j++) for (let i = building.x; i < building.x + building.w; i++) if (map.occ[idx(i, j)] === building.id) map.occ[idx(i, j)] = 0;
}

/** Next road tiles when a town extends its network: grows straight lines outward into free land. */
export function findRoadExtension(map, count) {
  const c = GRID / 2; const chosen = []; const taken = new Set();
  const isRoad = (x, y) => inGrid(x, y) && (map.tiles[idx(x, y)] === TILE.ROAD || taken.has(idx(x, y)));
  while (chosen.length < count) {
    let best = null;
    for (let y = 1; y < GRID - 1; y++) {
      for (let x = 1; x < GRID - 1; x++) {
        if (!free(map, x, y) || taken.has(idx(x, y))) continue;
        const n = (isRoad(x + 1, y) ? 1 : 0) + (isRoad(x - 1, y) ? 1 : 0) + (isRoad(x, y + 1) ? 1 : 0) + (isRoad(x, y - 1) ? 1 : 0);
        if (n !== 1) continue;
        const straight = (isRoad(x - 1, y) && isRoad(x - 2, y)) || (isRoad(x + 1, y) && isRoad(x + 2, y)) || (isRoad(x, y - 1) && isRoad(x, y - 2)) || (isRoad(x, y + 1) && isRoad(x, y + 2));
        const score = Math.hypot(x - c, y - c) + (straight ? 0 : 7);
        if (!best || score < best.score) best = { score, k: idx(x, y) };
      }
    }
    if (!best) break;
    taken.add(best.k); chosen.push(best.k);
  }
  return chosen;
}
