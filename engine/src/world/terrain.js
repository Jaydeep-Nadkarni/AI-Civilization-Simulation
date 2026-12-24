import { rand } from '../core/rng.js';

// Terrain differs per town in shape only. Tile counts are fixed by rank, so every town has exactly
// the same amount of water, forest and buildable land.
export const GRID = 64;
export const TILE_METRES = 20;
export const TILE = { LAND: 0, WATER: 1, FOREST: 2, ROAD: 3 };
const WATER_TILES = 150;
const FOREST_TILES = 640;

export const idx = (x, y) => y * GRID + x;
export const inGrid = (x, y) => x >= 0 && y >= 0 && x < GRID && y < GRID;

function valueNoise(seed, stream, x, y, scale, layer) {
  const gx = Math.floor(x / scale); const gy = Math.floor(y / scale);
  const fx = x / scale - gx; const fy = y / scale - gy;
  const s = (t) => t * t * (3 - 2 * t);
  const n = (i, j) => rand(seed, stream, layer, 'noise', (gx + i + 64) * 4099 + (gy + j + 64));
  const a = n(0, 0) + (n(1, 0) - n(0, 0)) * s(fx);
  const b = n(0, 1) + (n(1, 1) - n(0, 1)) * s(fx);
  return a + (b - a) * s(fy);
}

// The founding settlement area is kept clear of trees so every town starts on the same open ground.
function inPlanArea(X, Y, variant) {
  const [dx, dy] = [[X, Y], [-X, Y], [Y, X], [-Y, X]][variant];
  return (Math.abs(dx) <= 15 && dy >= -15 && dy <= 14) || (dx >= -16 && dx <= 13 && dy > 14 && dy <= 28);
}

export function generateTerrain(seed, townId, variant) {
  const stream = `map:${townId}`;
  const tiles = new Uint8Array(GRID * GRID);
  const height = new Float32Array(GRID * GRID);
  const c = GRID / 2;

  // A river that runs beside the town core. The side and direction come from the variant.
  const phase = rand(seed, stream, 0, 'river-phase') * Math.PI * 2;
  const bend = 2.2 + rand(seed, stream, 0, 'river-bend') * 2.4;
  const offset = 19 + rand(seed, stream, 0, 'river-offset') * 3;
  const river = (t) => c + (variant % 2 ? -1 : 1) * offset + Math.sin(t / 9 + phase) * bend + Math.sin(t / 4.1 + phase * 2) * 0.8;
  const horizontal = variant >= 2;

  const score = [];
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      const along = horizontal ? x : y;
      const across = horizontal ? y : x;
      const dist = Math.abs(across - river(along));
      height[idx(x, y)] = valueNoise(seed, stream, x, y, 13, 1) * 0.7 + valueNoise(seed, stream, x, y, 6, 2) * 0.3;
      score.push([dist, idx(x, y)]);
    }
  }
  score.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  for (let i = 0; i < WATER_TILES; i++) tiles[score[i][1]] = TILE.WATER;

  const forest = [];
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      const i = idx(x, y);
      if (tiles[i] !== TILE.LAND) continue;
      if (inPlanArea(x - c, y - c, variant)) continue;
      const edge = Math.max(Math.abs(x - c), Math.abs(y - c)) / c;
      forest.push([valueNoise(seed, stream, x, y, 9, 3) + edge * 1.35, i]);
    }
  }
  forest.sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let i = 0; i < FOREST_TILES; i++) tiles[forest[i][1]] = TILE.FOREST;
  return { tiles, height };
}

// District plan before the variant's rotation. `at` is the offset from the centre in tiles.
const PLAN = [
  { id: 'civic', name: 'Civic Centre', at: [0, 0], for: ['public'] },
  { id: 'market', name: 'Market Quarter', at: [5, 5], for: ['commercial'] },
  { id: 'north', name: 'North Homes', at: [-6, -9], for: ['residential'] },
  { id: 'west', name: 'Lakeside Homes', at: [-11, 4], for: ['residential'] },
  { id: 'works', name: 'Works District', at: [11, -8], for: ['industrial', 'infrastructure'] },
  { id: 'fields', name: 'The Fields', at: [-4, 18], for: ['agriculture'] },
];
const NAMES = {
  alpha: ['Civic Centre', 'Market Quarter', 'North Homes', 'Riverbank Homes', 'Works District', 'South Fields'],
  beta: ['Assembly Square', 'Bazaar Ward', 'Hill Homes', 'Garden Homes', 'Foundry Ward', 'East Fields'],
  gamma: ['Charter Place', 'Exchange Row', 'Upper Homes', 'Lower Homes', 'Mill District', 'Long Fields'],
  delta: ['Town Hall Ward', 'Trade Ward', 'Ward One Homes', 'Ward Two Homes', 'Industry Ward', 'Farm Ward'],
};

export const rotate = ([dx, dy], variant) => [[dx, dy], [-dx, dy], [dy, dx], [dy, -dx]][variant];

export function districtsFor(townId, variant) {
  const c = GRID / 2;
  return PLAN.map((p, i) => {
    const [dx, dy] = rotate(p.at, variant);
    return { id: p.id, name: (NAMES[townId] ?? PLAN.map((q) => q.name))[i], x: Math.round(c + dx), y: Math.round(c + dy), for: p.for };
  });
}

/** Nearest district to a tile. */
export function districtAt(districts, x, y) {
  let best = districts[0]; let bd = Infinity;
  for (const d of districts) {
    const k = d.id === 'fields' ? 0.8 : 1;
    const dist = Math.hypot(d.x - x, d.y - y) * k;
    if (dist < bd) { bd = dist; best = d; }
  }
  return best;
}
