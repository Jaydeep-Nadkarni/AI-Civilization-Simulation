import { BUILDING_TYPES, STATUS_CODES } from '../world/catalogue.js';
import { PARAM_INDEX, toVector } from '../registry/index.js';

// Render frame: everything the world view needs for one town on one day, as compact arrays.
// Building row: [id, type, x, y, status, progress, condition, stage, vigour, workers, occupants, output, crew, owner]
export const B = { ID: 0, TYPE: 1, X: 2, Y: 3, STATUS: 4, PROGRESS: 5, CONDITION: 6, STAGE: 7, VIGOUR: 8, WORKERS: 9, OCCUPANTS: 10, OUTPUT: 11, CREW: 12, OWNER: 13 };
const TYPE_CODE = Object.fromEntries(BUILDING_TYPES.map((x, i) => [x, i])); const STATUS_CODE = Object.fromEntries(STATUS_CODES.map((x, i) => [x, i]));
const r = (x, k) => Math.round(x * k) / k;

export const buildingRow = (b) => [b.id, TYPE_CODE[b.type], b.x, b.y, STATUS_CODE[b.status], r(b.progress, 100), Math.round(b.condition), r(b.stage || 0, 100), r(b.vigour || 0, 100), b.workers || 0, b.occupants || 0, r(b.output || 0, 10), b.crew || 0, b.owner === 'public' ? 0 : 1];
export function townFrame(t, day) {
  return { b: t.buildings.map(buildingRow), roads: t.roads.filter((x) => x.day === day && day > 0).map((x) => [x.k, x.kind === 'access' ? 1 : 0]), works: t.works.map((w) => [w.id, w.tiles, r(w.progress, 100)]) };
}
/** Static ground for a town: terrain codes and the founding streets. */
export const townMap = (t) => ({ id: t.id, variant: t.map.variant, tiles: t.map.tiles.map((k) => (k === 3 ? 0 : k)), districts: t.map.districts, roads: t.roads.filter((x) => x.day === 0).map((x) => [x.k, x.kind === 'access' ? 1 : 0]), landTotal: t.landTotal });
export const allRoads = (t) => t.roads.map((x) => [x.k, x.kind === 'access' ? 1 : 0, x.day]);

/** Everything recorded for a town at the end of a day. */
export function townRecord(sim, id) {
  const t = sim.towns[id];
  return { town: id, day: sim.day, params: toVector(t.v), score: r(sim.scores[id].total, 1000), frame: townFrame(t, sim.day), log: t.log, totals: t.ledger.totals, byFunction: t.ledger.byFunction, crises: t.crises.map((x) => ({ id: x.id, name: x.name, kind: x.kind, severity: r(x.severity, 100), since: x.since })) };
}
export const at = (vector, id) => vector[PARAM_INDEX.get(id)];
