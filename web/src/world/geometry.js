import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CATALOGUE } from '@fourtowns/engine';

// Low-poly buildings from a few primitives with colours in the vertices: one draw call per type.
// Units are tiles (20 m). Each part: [shape, x, z, width, depth, height, colour, base y, glow].
const box = (x, z, w, d, h, c, y = 0, glow = 0) => ({ s: 'box', x, z, w, d, h, c, y, glow }); const roof = (x, z, w, d, h, c, y) => ({ s: 'roof', x, z, w, d, h, c, y, glow: 0 }); const cyl = (x, z, r, h, c, y = 0, top = r, n = 10) => ({ s: 'cyl', x, z, r, h, c, y, top, n, glow: 0 });
const WALL = '#d9cfbd'; const WALL2 = '#c8bfae'; const GLASS = '#7fa3b8'; const DARK = '#4c4f55'; const STEEL = '#8d949c'; const TERRA = '#a9573b'; const SLATE = '#5b6472'; const PAVE = '#8a857c'; const GRASS = '#5f7f45'; const WINDOW = '#e8d9a8'; const RED = '#b5463c'; const SOIL = '#6e5640';
const pad = (w, d, c = PAVE) => box(0, 0, w - 0.06, d - 0.06, 0.03, c); const floors = (x, z, w, d, n, c, fh = 0.2, y = 0) => Array.from({ length: n }, (_, i) => [box(x, z, w, d, fh * 0.62, c, y + i * fh), box(x, z, w - 0.03, d - 0.03, fh * 0.38, WINDOW, y + i * fh + fh * 0.62, 1)]).flat();
const tree = (x, z, k = 1) => [cyl(x, z, 0.03 * k, 0.12 * k, '#5e4a35'), cyl(x, z, 0.15 * k, 0.34 * k, '#3f6b3a', 0.1 * k, 0, 6)];

const PARTS = {
  small_house: [box(0, 0, 0.62, 0.52, 0.26, WALL), box(0.02, 0.265, 0.36, 0.01, 0.1, WINDOW, 0.09, 1), roof(0, 0, 0.72, 0.6, 0.2, TERRA, 0.26), box(-0.18, -0.1, 0.07, 0.07, 0.2, WALL2, 0.34)],
  apartment: [pad(2, 1), ...floors(-0.02, 0, 1.6, 0.6, 5, WALL), box(-0.02, 0, 1.64, 0.64, 0.05, SLATE, 1), box(0.4, 0, 0.3, 0.3, 0.12, DARK, 1.05)],
  highrise: [pad(2, 2), box(0, 0, 1.5, 1.5, 0.26, WALL2), ...floors(0, 0, 1.05, 1.05, 14, '#b9c3cc', 0.2, 0.26), box(0, 0, 0.6, 0.6, 0.22, DARK, 3.06), cyl(0, 0, 0.02, 0.5, STEEL, 3.28)],
  residential_complex: [pad(3, 2, GRASS), ...floors(-0.9, -0.3, 0.8, 0.9, 6, WALL), ...floors(0.3, -0.45, 1.1, 0.6, 5, WALL2), ...floors(0.95, 0.45, 0.8, 0.7, 6, WALL), ...tree(-0.1, 0.55), ...tree(0.25, 0.6, 0.9), ...tree(-0.95, 0.65, 0.9)],
  shop: [pad(1, 1), box(0, -0.08, 0.76, 0.58, 0.34, '#c9a37d'), box(0, 0.235, 0.66, 0.02, 0.18, WINDOW, 0.05, 1), box(0, 0.3, 0.76, 0.16, 0.03, '#3f7a86', 0.26), box(0, -0.08, 0.8, 0.62, 0.05, DARK, 0.34)],
  market: [pad(2, 2), ...[-0.6, 0, 0.6].flatMap((z, i) => [box(0, z, 1.6, 0.34, 0.2, WALL2), roof(0, z, 1.7, 0.46, 0.16, ['#b5533c', '#3f7a86', '#c08a2d'][i], 0.24)])],
  office: [pad(2, 1), ...floors(0, 0, 1.5, 0.66, 7, GLASS), box(0, 0, 1.54, 0.7, 0.05, DARK, 1.4), box(-0.4, 0, 0.3, 0.3, 0.12, STEEL, 1.45)],
  shopping_complex: [pad(3, 2), box(0, -0.15, 2.7, 1.4, 0.55, '#cbb9a2'), box(0, 0.56, 2.3, 0.02, 0.32, WINDOW, 0.08, 1), box(0, -0.15, 1.2, 0.7, 0.25, GLASS, 0.55, 0.6), box(0, 0.62, 2.7, 0.18, 0.04, '#3f7a86', 0.42)],
  warehouse: [pad(2, 1), box(0, 0, 1.75, 0.76, 0.4, '#97a0a3'), roof(0, 0, 1.8, 0.8, 0.16, SLATE, 0.4), box(-0.45, 0.385, 0.34, 0.01, 0.24, DARK), box(0.35, 0.385, 0.34, 0.01, 0.24, DARK)],
  factory: [pad(3, 2), box(-0.3, 0.1, 2, 1.4, 0.55, '#a8a39a'), ...[-0.95, -0.3, 0.35].map((x) => roof(x, 0.1, 0.62, 1.4, 0.24, '#6f7884', 0.55)), cyl(1.12, -0.5, 0.13, 1.5, '#a4705c', 0, 0.09), cyl(1.12, 0.05, 0.13, 1.3, '#a4705c', 0, 0.09), box(1.1, 0.6, 0.6, 0.5, 0.35, WALL2)],
  manufacturing_plant: [pad(3, 3), box(-0.4, -0.4, 1.9, 1.9, 0.75, '#9aa3ab'), box(-0.4, 0.56, 1.7, 0.02, 0.16, WINDOW, 0.5, 1), box(-0.4, -0.4, 1.5, 0.3, 0.16, GLASS, 0.75), box(1.05, -0.8, 0.6, 1, 0.5, '#7f8790'), cyl(1.05, 0.45, 0.32, 0.6, STEEL), cyl(1.05, 1.1, 0.26, 0.5, STEEL), cyl(0.35, 1.05, 0.12, 1.9, '#a4705c', 0, 0.08), box(-0.7, 1.05, 1, 0.5, 0.4, WALL2)],
  processing_facility: [pad(2, 2), box(-0.25, -0.2, 1.2, 1.2, 0.5, '#b3aa96'), roof(-0.25, -0.2, 1.24, 1.24, 0.18, '#7b6a55', 0.5), cyl(0.65, -0.55, 0.2, 0.95, '#c3c7c9'), cyl(0.65, -0.05, 0.2, 0.95, '#c3c7c9'), box(0.55, 0.65, 0.6, 0.4, 0.28, WALL2)],
  industrial_warehouse: [pad(2, 2), box(0, 0, 1.75, 1.6, 0.5, '#8b959c'), roof(0, 0, 1.8, 1.65, 0.22, '#5d6875', 0.5), ...[-0.5, 0, 0.5].map((x) => box(x, 0.81, 0.3, 0.01, 0.28, DARK))],
  farm: [box(0, 0, 3.94, 2.94, 0.03, SOIL), box(-1.45, -1, 0.7, 0.5, 0.34, RED), roof(-1.45, -1, 0.78, 0.58, 0.26, '#7c3a30', 0.34), cyl(-0.9, -1.1, 0.14, 0.6, '#b9bec0'), box(-1.45, -0.3, 0.4, 0.3, 0.2, WALL)],
  crop_field: [box(0, 0, 3.94, 1.94, 0.03, SOIL)],
  greenhouse: [pad(2, 2), ...[-0.62, 0, 0.62].flatMap((x) => [box(x, 0, 0.5, 1.7, 0.2, '#9fc6bd', 0, 0.4), roof(x, 0, 0.52, 1.7, 0.18, '#bcdcd3', 0.2)])],
  irrigation_system: [box(0, 0, 0.9, 0.9, 0.03, GRASS), box(-0.2, -0.2, 0.34, 0.34, 0.24, '#7a8d99'), cyl(0.2, 0.15, 0.17, 0.36, '#5e8fb0'), box(0, 0.36, 0.8, 0.05, 0.05, '#5e8fb0', 0.03)],
  food_storage: [pad(2, 1), ...[-0.62, -0.18, 0.26].flatMap((x) => [cyl(x, 0, 0.2, 0.75, '#c9c3b4'), cyl(x, 0, 0.21, 0.14, '#9a9486', 0.75, 0.02)]), box(0.72, 0, 0.4, 0.6, 0.35, WALL2)],
  road: [box(0, 0, 1, 1, 0.02, DARK)], bridge: [box(0, 0, 1, 0.7, 0.08, STEEL, 0.1)],
  railway: [pad(4, 2), box(0, -0.45, 3.9, 0.06, 0.05, STEEL, 0.03), box(0, -0.2, 3.9, 0.06, 0.05, STEEL, 0.03), ...Array.from({ length: 13 }, (_, i) => box(-1.8 + i * 0.3, -0.33, 0.08, 0.44, 0.02, '#6a5743', 0.03)), box(0.2, 0.45, 2.4, 0.6, 0.4, '#b98f6a'), roof(0.2, 0.45, 2.6, 0.76, 0.24, '#6d3b30', 0.4), box(-1.2, -0.33, 1.1, 0.24, 0.26, '#3f6f9a', 0.08)],
  water_works: [pad(2, 2), cyl(-0.45, -0.45, 0.4, 0.2, '#b8bfc4'), cyl(-0.45, -0.45, 0.35, 0.02, '#4f8fb5', 0.2), cyl(0.45, -0.45, 0.4, 0.2, '#b8bfc4'), cyl(0.45, -0.45, 0.35, 0.02, '#4f8fb5', 0.2), box(-0.3, 0.5, 1, 0.55, 0.36, WALL2), cyl(0.6, 0.5, 0.06, 0.8, STEEL), cyl(0.6, 0.5, 0.22, 0.26, '#6fa3c4', 0.8)],
  substation: [box(0, 0, 0.9, 0.9, 0.03, '#77736b'), box(-0.2, -0.15, 0.24, 0.3, 0.3, '#8a97a3'), box(0.18, -0.15, 0.24, 0.3, 0.3, '#8a97a3'), box(0, 0.3, 0.7, 0.03, 0.5, STEEL), cyl(-0.3, 0.3, 0.02, 0.6, STEEL), cyl(0.3, 0.3, 0.02, 0.6, STEEL)],
  power_station: [pad(3, 2), box(-0.55, 0.1, 1.5, 1.3, 0.75, '#8f8a83'), box(-0.55, 0.76, 1.3, 0.02, 0.14, WINDOW, 0.5, 1), cyl(0.85, -0.35, 0.42, 1.1, '#c6c2ba', 0, 0.28, 14), cyl(0.95, 0.62, 0.1, 1.7, '#b0a79b', 0, 0.07), box(0.35, 0.6, 0.3, 0.4, 0.35, DARK)],
  solar_farm: [box(0, 0, 3.94, 1.94, 0.02, '#7d8659'), ...Array.from({ length: 12 }, (_, i) => ({ ...box(-1.5 + (i % 4) * 1, -0.62 + Math.floor(i / 4) * 0.62, 0.86, 0.4, 0.03, '#27466f', 0.16), tilt: 0.42 }))],
  wind_farm: [box(0, 0, 2.94, 1.94, 0.02, '#7d8659'), ...[-1, 0, 1].flatMap((x, i) => [cyl(x, i % 2 ? 0.5 : -0.4, 0.05, 2.1, '#dfe3e5', 0, 0.025), box(x, (i % 2 ? 0.5 : -0.4) + 0.04, 0.08, 0.22, 0.09, '#dfe3e5', 2.08)])],
  bus_depot: [pad(2, 2), box(0, -0.5, 1.7, 0.7, 0.4, '#a9b0b3'), box(0, -0.5, 1.76, 0.76, 0.05, '#3f7a86', 0.4), ...[-0.55, 0, 0.55].map((x) => box(x, 0.4, 0.2, 0.62, 0.22, '#c08a2d', 0.05))],
  clinic: [pad(1, 1), box(0, 0, 0.72, 0.6, 0.4, '#e4e2dc'), box(0, 0.305, 0.5, 0.01, 0.12, WINDOW, 0.16, 1), box(0, 0, 0.3, 0.09, 0.03, RED, 0.4), box(0, 0, 0.09, 0.3, 0.03, RED, 0.4)],
  hospital: [pad(3, 2), ...floors(-0.4, 0, 1.6, 1.2, 5, '#e4e2dc'), box(0.95, 0.1, 0.8, 1.2, 0.5, '#d5d2ca'), box(-0.4, 0, 0.7, 0.2, 0.04, RED, 1), box(-0.4, 0, 0.2, 0.7, 0.04, RED, 1), cyl(0.95, 0.1, 0.3, 0.03, '#6f7884', 0.5)],
  school: [pad(2, 2, GRASS), ...floors(-0.15, -0.45, 1.5, 0.6, 2, '#d8b98d', 0.24), ...floors(-0.65, 0.3, 0.5, 0.8, 2, '#d8b98d', 0.24), roof(-0.15, -0.45, 1.56, 0.66, 0.18, TERRA, 0.48), box(0.45, 0.4, 0.85, 0.75, 0.01, '#b5764a', 0.03), cyl(0.85, -0.85, 0.015, 0.7, STEEL)],
  university: [pad(3, 3, GRASS), ...floors(0, -0.9, 2.5, 0.7, 4, '#c9b08a', 0.22), ...floors(-1, 0.35, 0.65, 1.5, 3, '#c9b08a', 0.22), ...floors(1, 0.35, 0.65, 1.5, 3, '#c9b08a', 0.22), box(0, -0.9, 0.55, 0.55, 0.6, '#b99c74', 0.88), roof(0, -0.9, 0.65, 0.65, 0.4, '#6d3b30', 1.48), ...tree(-0.2, 0.5), ...tree(0.3, 0.8)],
  police_station: [pad(1, 1), ...floors(0, 0, 0.72, 0.6, 2, '#aab6c4', 0.22), box(0, 0, 0.78, 0.66, 0.05, '#2f4f80', 0.44), box(0, 0, 0.12, 0.12, 0.08, '#338ced', 0.49, 1)],
  fire_station: [pad(2, 1), box(-0.2, 0, 1.2, 0.72, 0.45, '#b0574a'), ...[-0.55, -0.1].map((x) => box(x, 0.365, 0.34, 0.01, 0.3, '#ded7ca')), box(0.65, 0, 0.35, 0.35, 0.95, '#b0574a'), box(-0.2, 0, 1.26, 0.78, 0.05, DARK, 0.45)],
  government_building: [pad(2, 2), box(0, 0, 1.6, 1.2, 0.1, '#d5cfc1', 0.03), ...floors(0, -0.05, 1.4, 0.9, 3, '#ddd6c6', 0.24, 0.13), ...[-0.5, -0.25, 0, 0.25, 0.5].map((x) => cyl(x, 0.5, 0.04, 0.6, '#efe9db', 0.13)), box(0, 0.48, 1.3, 0.2, 0.08, '#d5cfc1', 0.73), cyl(0, -0.05, 0.36, 0.2, '#d5cfc1', 0.85), cyl(0, -0.05, 0.34, 0.36, '#6f9a8d', 1.05, 0.06, 14)],
  courthouse: [pad(2, 1), box(0, 0, 1.5, 0.76, 0.08, '#d5cfc1', 0.03), box(0, -0.06, 1.3, 0.54, 0.5, '#ddd6c6', 0.11), ...[-0.5, -0.17, 0.17, 0.5].map((x) => cyl(x, 0.3, 0.04, 0.5, '#efe9db', 0.11)), roof(0, 0, 1.5, 0.76, 0.24, '#b9b1a0', 0.61)],
  military_base: [box(0, 0, 2.94, 2.94, 0.02, '#77754f'), ...[-0.8, 0, 0.8].map((x) => box(x, -0.7, 0.6, 1.1, 0.35, '#6b6f4b')), ...[-0.8, 0, 0.8].map((x) => roof(x, -0.7, 0.66, 1.16, 0.2, '#4f5339', 0.35)), box(-0.6, 0.8, 1.2, 0.6, 0.45, '#7f8260'), cyl(1.05, 1, 0.05, 1.1, STEEL), box(1.05, 1, 0.34, 0.34, 0.22, '#6b6f4b', 1.1)],
  park: [box(0, 0, 1.96, 1.96, 0.03, '#648a48'), box(0, 0, 0.16, 1.9, 0.01, '#b4a487', 0.03), box(0, 0, 1.9, 0.16, 0.01, '#b4a487', 0.03), cyl(0, 0, 0.26, 0.04, '#5e9dbf', 0.03), ...[[-0.6, -0.6], [0.6, -0.55], [-0.55, 0.6], [0.65, 0.6], [-0.7, 0.25], [0.35, -0.75]].flatMap(([x, z], i) => tree(x, z, 1 + (i % 3) * 0.2))],
  forest_reserve: [box(0, 0, 2.96, 2.96, 0.03, '#4f7540'), ...Array.from({ length: 16 }, (_, i) => tree(-1.2 + (i % 4) * 0.8 + (i % 3) * 0.08, -1.2 + Math.floor(i / 4) * 0.8 + (i % 2) * 0.12, 1.3 + (i % 3) * 0.25)).flat()],
  reservoir: [box(0, 0, 2.96, 2.96, 0.08, '#8b8577'), cyl(0, 0, 1.32, 0.02, '#3f83ad', 0.08, 1.32, 20), box(0, 1.36, 1, 0.2, 0.2, STEEL)],
  waste_treatment: [pad(2, 2), box(-0.4, -0.4, 0.9, 0.9, 0.5, '#8d8f7c'), cyl(0.5, -0.45, 0.38, 0.22, '#a9a99b'), cyl(0.5, 0.4, 0.38, 0.22, '#a9a99b'), cyl(0.5, 0.4, 0.33, 0.01, '#6c7a4e', 0.22), cyl(-0.65, 0.5, 0.07, 1, '#a4705c')],
  recycling_centre: [pad(2, 1), box(-0.35, 0, 1, 0.7, 0.4, '#7f9b77'), box(-0.35, 0, 1.06, 0.76, 0.05, '#4c6a48', 0.4), ...[['#3f6f9a', -0.2], ['#c08a2d', 0.05], ['#0aac23', 0.3]].map(([c, z]) => box(0.6, z, 0.34, 0.18, 0.2, c))],
};

function part(p) {
  let g;
  if (p.s === 'cyl') { g = new THREE.CylinderGeometry(p.top, p.r, p.h, p.n, 1); g.translate(p.x, p.y + p.h / 2, p.z); } else if (p.s === 'roof') { const { w, d, h } = p; const along = w >= d; const a = w / 2; const b = d / 2; const v = along ? [[-a, 0, -b], [a, 0, -b], [a, 0, b], [-a, 0, b], [-a, h, 0], [a, h, 0]] : [[-a, 0, b], [-a, 0, -b], [a, 0, -b], [a, 0, b], [0, h, b], [0, h, -b]]; const f = [[3, 2, 5], [3, 5, 4], [1, 0, 4], [1, 4, 5], [0, 3, 4], [2, 1, 5]]; g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(f.flat().flatMap((i) => v[i]), 3)); g.computeVertexNormals(); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(36), 2)); g.translate(p.x, p.y, p.z); } else { g = new THREE.BoxGeometry(p.w, p.h, p.d); if (p.tilt) g.rotateX(p.tilt); g.translate(p.x, p.y + p.h / 2, p.z); }
  g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); const n = g.attributes.position.count; const c = new THREE.Color(p.c); const col = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(col, i * 3); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('glow', new THREE.BufferAttribute(new Float32Array(n).fill(p.glow ?? 0), 1)); return g;
}
const built = new Map();
export function geometryOf(type) { if (!built.has(type)) { const parts = PARTS[type] ?? [box(0, 0, CATALOGUE[type].w - 0.2, CATALOGUE[type].h - 0.2, 0.5, WALL)]; const g = mergeGeometries(parts.map(part)); g.computeBoundingBox(); g.computeBoundingSphere(); built.set(type, g); } return built.get(type); }
export const heightOf = (type) => geometryOf(type).boundingBox.max.y;
export const compose = (parts) => mergeGeometries(parts.map(part)); export const shapes = { box, cyl, roof, tree };
/** Where smoke leaves and where turbine hubs sit, in local tile units. */
export const STACKS = { factory: [[1.12, 1.5, -0.5], [1.12, 1.3, 0.05]], manufacturing_plant: [[0.35, 1.9, 1.05]], power_station: [[0.95, 1.7, 0.62], [0.85, 1.1, -0.35]], waste_treatment: [[-0.65, 1, 0.5]], processing_facility: [[0.65, 0.95, -0.55]] };
export const HUBS = { wind_farm: [[-1, 2.12, -0.24], [0, 2.12, 0.66], [1, 2.12, -0.24]] };
export const MODELLED = Object.keys(PARTS);
