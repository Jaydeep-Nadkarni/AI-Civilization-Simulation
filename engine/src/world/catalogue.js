// Building catalogue. Costs in INR, durations in days, upkeep in INR/day, energy in kWh/day.
// `effects` are capacities the building adds while operational; systems read the sums, so adding a
// building type means adding an entry here and, if it needs a new shape, one in the web model set.

const def = (type, name, category, size, cost, days, upkeep, jobs, o = {}) => ({
  type, name, category, w: size[0], h: size[1], cost, days, upkeep, jobs,
  labourDays: Math.round((cost * 0.23) / 600), energy: 0, life: 40, owner: 'public', fn: 'infrastructure', effects: {}, pollution: 0, max: null, requires: null, ...o,
});
const L = 100000;

const LIST = [
  // Residential
  def('small_house', 'Small houses', 'residential', [1, 1], 15 * L, 38, 120, 0, { owner: 'either', fn: 'housing', effects: { homes: 4 }, life: 45, note: '4 homes' }),
  def('apartment', 'Apartment building', 'residential', [2, 1], 54 * L, 65, 420, 1, { owner: 'either', fn: 'housing', effects: { homes: 16 }, life: 50, note: '16 homes' }),
  def('highrise', 'High-density housing', 'residential', [2, 2], 128 * L, 115, 1100, 3, { owner: 'either', fn: 'housing', effects: { homes: 42 }, energy: 120, life: 55, note: '42 homes' }),
  def('residential_complex', 'Residential complex', 'residential', [3, 2], 92 * L, 90, 760, 2, { owner: 'either', fn: 'housing', effects: { homes: 28, green: 3 }, life: 50, note: '28 homes with gardens' }),
  // Commercial
  def('shop', 'Shops', 'commercial', [1, 1], 9 * L, 26, 160, 5, { owner: 'either', fn: 'commerce', effects: { services: 4300 }, energy: 26, life: 30 }),
  def('market', 'Market', 'commercial', [2, 2], 26 * L, 40, 480, 16, { owner: 'either', fn: 'commerce', effects: { services: 13400, foodStorage: 4000 }, energy: 70, life: 30 }),
  def('office', 'Offices', 'commercial', [2, 1], 38 * L, 55, 520, 22, { owner: 'either', fn: 'commerce', effects: { services: 7600, business: 17500 }, energy: 130, life: 40 }),
  def('shopping_complex', 'Shopping complex', 'commercial', [3, 2], 74 * L, 80, 1250, 38, { owner: 'either', fn: 'commerce', effects: { services: 36000 }, energy: 340, life: 35 }),
  def('warehouse', 'Warehouse', 'commercial', [2, 1], 17 * L, 32, 240, 6, { owner: 'either', fn: 'transport', effects: { freight: 6, foodStorage: 9000 }, energy: 40, life: 35 }),
  // Industrial
  def('factory', 'Factory', 'industrial', [3, 2], 118 * L, 78, 1900, 46, { owner: 'either', fn: 'industry', effects: { goods: 152 }, pollution: 1.25, life: 30 }),
  def('manufacturing_plant', 'Manufacturing plant', 'industrial', [3, 3], 192 * L, 105, 3100, 70, { owner: 'either', fn: 'industry', effects: { goods: 245 }, pollution: 1.9, life: 30 }),
  def('processing_facility', 'Processing facility', 'industrial', [2, 2], 58 * L, 55, 900, 24, { owner: 'either', fn: 'industry', effects: { goods: 78, foodSaving: 0.25 }, pollution: 0.55, life: 30 }),
  def('industrial_warehouse', 'Industrial warehouse', 'industrial', [2, 2], 24 * L, 38, 320, 8, { owner: 'either', fn: 'industry', effects: { freight: 11, materials: 6 }, energy: 45, life: 35 }),
  // Agriculture
  def('farm', 'Farm', 'agriculture', [4, 3], 14 * L, 28, 180, 5, { owner: 'either', fn: 'agriculture', effects: { crops: 122, farmland: 2.4 }, energy: 14, life: 40 }),
  def('crop_field', 'Crop field', 'agriculture', [4, 2], 6 * L, 16, 70, 2, { owner: 'either', fn: 'agriculture', effects: { crops: 58, farmland: 1.6 }, energy: 5, life: 40 }),
  def('greenhouse', 'Greenhouse', 'agriculture', [2, 2], 23 * L, 36, 460, 6, { fn: 'agriculture', owner: 'either', effects: { protectedCrops: 128, farmland: 0.4 }, energy: 90, life: 20 }),
  def('irrigation_system', 'Irrigation system', 'agriculture', [1, 1], 19 * L, 34, 260, 2, { fn: 'agriculture', effects: { irrigation: 130 }, energy: 60, life: 25 }),
  def('food_storage', 'Food storage', 'agriculture', [2, 1], 15 * L, 30, 210, 3, { fn: 'agriculture', effects: { foodStorage: 26000 }, energy: 55, life: 35 }),
  // Infrastructure
  def('road', 'Road', 'infrastructure', [1, 1], 1.6 * L, 9, 14, 0, { fn: 'transport', linear: true, life: 20 }),
  def('bridge', 'Bridge', 'infrastructure', [1, 1], 34 * L, 60, 190, 0, { fn: 'transport', effects: { bridge: 1, freight: 5 }, life: 60, max: 4, site: 'river' }),
  def('railway', 'Railway station', 'infrastructure', [4, 2], 210 * L, 135, 3400, 18, { fn: 'transport', effects: { rail: 60, freight: 45, transit: 18 }, energy: 260, life: 60, max: 1 }),
  def('water_works', 'Water works', 'infrastructure', [2, 2], 46 * L, 58, 900, 4, { fn: 'water', effects: { waterTreatment: 270, waterNetwork: 90 }, energy: 190, life: 35, site: 'water' }),
  def('substation', 'Electricity substation', 'infrastructure', [1, 1], 21 * L, 34, 320, 1, { fn: 'energy', effects: { gridNetwork: 80, gridImport: 900 }, life: 35 }),
  def('power_station', 'Power station', 'infrastructure', [3, 2], 118 * L, 92, 2500, 14, { fn: 'energy', effects: { thermal: 8300 }, pollution: 1.0, life: 30 }),
  def('solar_farm', 'Solar farm', 'infrastructure', [4, 2], 64 * L, 42, 320, 2, { fn: 'energy', effects: { solar: 2700 }, life: 25 }),
  def('wind_farm', 'Wind farm', 'infrastructure', [3, 2], 78 * L, 55, 520, 2, { fn: 'energy', effects: { wind: 2900 }, life: 25 }),
  def('bus_depot', 'Transit depot', 'infrastructure', [2, 2], 31 * L, 42, 900, 14, { fn: 'transport', effects: { transit: 38, freight: 6 }, energy: 60, life: 30 }),
  // Public services
  def('clinic', 'Clinic', 'public', [1, 1], 21 * L, 42, 1300, 0, { fn: 'health', effects: { beds: 26 }, energy: 70, life: 40, staff: { doctors: 2, nurses: 5 } }),
  def('hospital', 'Hospital', 'public', [3, 2], 78 * L, 84, 5200, 8, { fn: 'health', effects: { beds: 105 }, energy: 420, life: 45, staff: { doctors: 6, nurses: 17 } }),
  def('school', 'School', 'public', [2, 2], 33 * L, 56, 1100, 2, { fn: 'education', effects: { pupils: 150 }, energy: 60, life: 45, staff: { teachers: 6 } }),
  def('university', 'University', 'public', [3, 3], 128 * L, 125, 4300, 12, { fn: 'education', effects: { students: 90, research: 32 }, energy: 280, life: 60, max: 3, staff: { teachers: 8, scientists: 3 } }),
  def('police_station', 'Police station', 'public', [1, 1], 17 * L, 38, 620, 0, { fn: 'safety', effects: { policePosts: 9 }, energy: 40, life: 45 }),
  def('fire_station', 'Fire station', 'public', [2, 1], 20 * L, 40, 680, 0, { fn: 'safety', effects: { firePosts: 9 }, energy: 40, life: 45 }),
  def('government_building', 'Government building', 'public', [2, 2], 42 * L, 62, 980, 2, { fn: 'administration', effects: { offices: 26 }, energy: 110, life: 60 }),
  def('courthouse', 'Courthouse', 'public', [2, 1], 28 * L, 48, 620, 0, { fn: 'justice', effects: { courtrooms: 3 }, energy: 50, life: 60 }),
  def('military_base', 'Defence base', 'public', [3, 3], 62 * L, 70, 2100, 0, { fn: 'defence', effects: { barracks: 45 }, energy: 160, life: 45, requires: 'military' }),
  // Environment
  def('park', 'Park', 'environment', [2, 2], 7 * L, 18, 150, 0, { fn: 'environment', effects: { green: 9 }, life: 60 }),
  def('forest_reserve', 'Forest reserve', 'environment', [3, 3], 5.5 * L, 14, 90, 1, { fn: 'environment', effects: { trees: 9, green: 2 }, life: 100 }),
  def('reservoir', 'Reservoir', 'environment', [3, 3], 52 * L, 66, 300, 0, { fn: 'water', effects: { waterStorage: 32000, catchment: 26 }, life: 80 }),
  def('waste_treatment', 'Waste and sewage plant', 'environment', [2, 2], 41 * L, 56, 1050, 6, { fn: 'environment', effects: { waste: 640, sewage: 150 }, energy: 150, life: 35 }),
  def('recycling_centre', 'Recycling centre', 'environment', [2, 1], 22 * L, 36, 480, 9, { fn: 'environment', effects: { waste: 280, recycling: 22 }, energy: 60, life: 30 }),
];

export const CATALOGUE = Object.fromEntries(LIST.map((b) => [b.type, b]));
export const BUILDING_TYPES = LIST.map((b) => b.type);
export const CATEGORIES = ['residential', 'commercial', 'industrial', 'agriculture', 'infrastructure', 'public', 'environment'];
export const STATUS = { PROPOSED: 'proposed', APPROVED: 'approved', BUILDING: 'under_construction', OPERATIONAL: 'operational', DAMAGED: 'damaged', ABANDONED: 'abandoned' };
export const STATUS_CODES = ['proposed', 'approved', 'under_construction', 'operational', 'damaged', 'abandoned', 'demolished'];

/** Building names in running text: "a clinic" is "1 clinic", four of them "4 clinics". */
export function buildingText(type, n = 1) {
  const name = CATALOGUE[type].name.toLowerCase(); if (n === 1) return name;
  const many = /s$/.test(name) ? name : /housing$/.test(name) ? `${name} blocks` : /[^aeiou]y$/.test(name) ? `${name.slice(0, -1)}ies` : /(x|ch|sh)$/.test(name) ? `${name}es` : `${name}s`;
  return `${n} ${many}`;
}
