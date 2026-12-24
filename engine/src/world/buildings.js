import { CATALOGUE, STATUS } from './catalogue.js';
import { GRID, TILE, idx, inGrid, rotate, districtAt, generateTerrain } from './terrain.js';
import { createMap, findSite, occupy, vacate, findRoadExtension } from './siting.js';
import { clamp } from '../core/util.js';

// Every change to the built environment goes through this module and is logged in `t.spatial`.

const INITIAL = [
  ['government_building', 1], ['market', 2], ['school', 1], ['clinic', 1], ['police_station', 1], ['fire_station', 1], ['courthouse', 1],
  ['shopping_complex', 1], ['office', 2], ['shop', 8], ['power_station', 1], ['water_works', 1], ['substation', 1], ['factory', 1], ['processing_facility', 2],
  ['industrial_warehouse', 1], ['warehouse', 2], ['bus_depot', 1], ['waste_treatment', 1], ['apartment', 5], ['small_house', 42], ['park', 2], ['farm', 12], ['irrigation_system', 1], ['food_storage', 1],
];

// Founding streets in plan coordinates: [x0, y0, x1, y1].
const STREETS = [
  [-14, 0, 13, 0], [-14, -6, 13, -6], [-13, 6, 13, 6], [-13, -12, 13, -12], [-10, 12, 10, 12],
  [0, -13, 0, 25], [-8, -12, -8, 12], [8, -12, 8, 12], [-14, -6, -14, 6], [13, -12, 13, 6], [-15, 18, 11, 18], [-15, 25, 11, 25],
];

export function buildInitialWorld(seed, townId, variant) {
  const terrain = generateTerrain(seed, townId, variant);
  const map = createMap(terrain, townId, variant);
  const c = GRID / 2;
  const roads = [];
  for (const [x0, y0, x1, y1] of STREETS) {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    for (let i = 0; i <= n; i++) {
      const [dx, dy] = rotate([x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n], variant);
      const k = idx(c + dx, c + dy);
      if (map.tiles[k] === TILE.ROAD) continue;
      if (map.tiles[k] !== TILE.LAND) throw new Error(`Founding street crosses non-land tile in ${townId}`);
      map.tiles[k] = TILE.ROAD;
      roads.push({ k, day: 0, kind: 'street' });
    }
  }
  const landTotal = countLand(map) + roads.length;
  const t = {
    map: { variant, tiles: Array.from(map.tiles), occ: Array.from(map.occ), districts: map.districts },
    roads, buildings: [], nextBuildingId: 1, spatial: [], landTotal,
  };
  for (const [type, count] of INITIAL) {
    for (let i = 0; i < count; i++) {
      const site = findSite(t.map, type);
      if (!site) throw new Error(`No founding site for ${type} in ${townId}`);
      const b = addBuilding(t, type, site, { origin: 'initial', cause: { kind: 'founding', text: 'Part of the founding settlement' }, day: 0, owner: defaultOwner(type) });
      b.status = STATUS.OPERATIONAL; b.progress = 1; b.startedDay = 0; b.completedDay = 0; b.condition = 80; b.paid = b.cost;
      if (CATALOGUE[type].effects.crops) { b.stage = (i % 12) / 12; b.vigour = 0.85; }
    }
  }
  return t;
}
const defaultOwner = (type) => (CATALOGUE[type].owner === 'either' ? 'private' : 'public');
const countLand = (map) => map.tiles.reduce((s, k) => s + (k === TILE.LAND ? 1 : 0), 0);

export function addBuilding(t, type, site, { origin, cause, day, owner }) {
  const def = CATALOGUE[type];
  const b = {
    id: t.nextBuildingId++, type, x: site.x, y: site.y, w: def.w, h: def.h, district: districtAt(t.map.districts, site.x + def.w / 2, site.y + def.h / 2).id,
    status: STATUS.APPROVED, origin, owner, cause, orderedDay: day, startedDay: null, completedDay: null, progress: 0, cost: def.cost, paid: 0, labourDone: 0,
    condition: 100, crew: 0, workers: 0, occupants: 0, output: 0, stage: 0, vigour: 0, upkeepPaid: 0, repairPaid: 0, repairDue: 0, access: [],
  };
  for (const k of site.path) {
    t.map.tiles[k] = TILE.ROAD;
    t.roads.push({ k, day, kind: 'access', building: b.id });
    b.access.push(k);
  }
  t.buildings.push(b);
  occupy(t.map, b);
  t.spatial.push({ day, kind: 'ordered', id: b.id, type });
  return b;
}

export function setStatus(t, b, status, day, note = null) {
  if (b.status === status) return;
  b.status = status;
  t.spatial.push({ day, kind: status, id: b.id, type: b.type, note });
}

export function removeBuilding(t, b, day, reason) {
  vacate(t.map, b);
  t.buildings = t.buildings.filter((x) => x.id !== b.id);
  t.spatial.push({ day, kind: 'demolished', id: b.id, type: b.type, note: reason });
}

/** Lay public road tiles. Returns how many were laid. */
export function layRoad(t, count, day, projectId) {
  const tiles = findRoadExtension(t.map, count);
  for (const k of tiles) { t.map.tiles[k] = TILE.ROAD; t.roads.push({ k, day, kind: 'project', building: projectId }); }
  if (tiles.length) t.spatial.push({ day, kind: 'road', id: projectId, type: 'road', note: `${tiles.length} tiles` });
  return tiles.length;
}

/** Streets that count as public road capacity. Access lanes to individual plots do not. */
export const publicRoadTiles = (t) => t.roads.reduce((s, r) => s + (r.kind === 'access' ? 0 : 1), 0);

export const capacityFactor = (b) => (b.condition >= 60 ? 1 : clamp(0.35 + b.condition / 92, 0.35, 1));

/** Sum the capacities of everything in service, plus the headcounts derived from them. */
const LIFELINE = new Set(['energy', 'water', 'health']);
export function aggregateCapacity(t) {
  const cap = { homes: 0, homesPublic: 0, green: 0, trees: 0, jobs: { agriculture: 0, industry: 0, commerce: 0, transport: 0 }, energy: 0, upkeepPublic: 0, upkeepPrivate: 0, pollution: 0, land: 0, operational: 0, active: 0, damaged: 0, propertyValue: 0, firms: 0, publicValue: 0, publicCondition: 0, homesBuilding: 0, homesDamaged: 0, staff: {}, publicJobs: 0 };
  for (const b of t.buildings) {
    const def = CATALOGUE[b.type];
    cap.land += b.w * b.h;
    if (b.status === STATUS.APPROVED || b.status === STATUS.BUILDING) { cap.active += 1; cap.homesBuilding += def.effects.homes ?? 0; continue; }
    if (b.status === STATUS.DAMAGED) { cap.damaged += 1; cap.homesDamaged += def.effects.homes ?? 0;
      // Lifeline plants limp along on what still works; everything else is closed until repaired.
      if (LIFELINE.has(def.fn)) for (const key in def.effects) cap[key] = (cap[key] ?? 0) + def.effects[key] * 0.4;
      continue;
    }
    if (b.status !== STATUS.OPERATIONAL) continue;
    cap.operational += 1;
    const f = capacityFactor(b);
    for (const key in def.effects) {
      if (key === 'homes') { cap.homes += def.effects.homes; if (b.owner === 'public') cap.homesPublic += def.effects.homes; } else cap[key] = (cap[key] ?? 0) + def.effects[key] * f;
    }
    if (def.fn in cap.jobs) cap.jobs[def.fn] += def.jobs; else cap.publicJobs += def.jobs;
    if (def.staff) for (const k in def.staff) cap.staff[k] = (cap.staff[k] ?? 0) + def.staff[k];
    cap.energy += def.energy;
    cap.pollution += def.pollution;
    if (b.owner === 'public') { cap.upkeepPublic += def.upkeep; cap.publicValue += def.cost; cap.publicCondition += def.cost * b.condition; } else { cap.upkeepPrivate += def.upkeep; cap.propertyValue += def.cost * (b.condition / 100); if (def.jobs > 0) cap.firms += 1; }
  }
  cap.land += publicRoadTiles(t);
  return cap;
}

export const nearRoad = (map, b) => {
  for (let j = b.y - 1; j <= b.y + b.h; j++) for (let i = b.x - 1; i <= b.x + b.w; i++) if (inGrid(i, j) && map.tiles[idx(i, j)] === TILE.ROAD) return true;
  return false;
};
