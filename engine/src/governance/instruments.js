// Legal instruments: the mechanical content a law can carry. A civilization names and describes its
// laws freely, but the effect must be one of these, scaled by strength (0-1) and by compliance.
// Each instrument has costs as well as benefits. `support` says who favours it: a function of
// current conditions returning -30..30 points of public support.
const L = (id, category, name, effects, o = {}) => ({ id, category, name, effects, cost: 0, rights: {}, support: () => 0, ...o });

const LIST = [
  L('minimum_wage', 'employment', 'Minimum wage', { 'labour.wageFloor': 620, 'labour.privateDemand': -0.05, 'confidence.consumer': 2 }, { support: (v) => v.social.povertyRate - 14, note: 'wage floor up to INR 620/day' }),
  L('labour_flexibility', 'employment', 'Flexible employment', { 'labour.privateDemand': 0.06, 'confidence.business': 3, 'labour.safety': -6, 'social.cohesion': -3 }, { support: (v) => v.labour.unemploymentRate - 10 }),
  L('worker_safety', 'employment', 'Workplace safety code', { 'labour.safety': 24, 'ind.productivity': -0.02, 'confidence.business': -1 }, { cost: 450, support: () => 10 }),
  L('ease_of_business', 'business', 'Business licensing reform', { 'confidence.business': 7, 'invest.private': 0.3, 'fiscal.fees': -0.5, 'env.emissions': 0.05 }, { support: (v) => 8 - (v.social.gini - 36) }),
  L('competition', 'business', 'Fair competition act', { 'commerce.productivity': 0.05, 'confidence.consumer': 3, 'confidence.business': -1 }, { cost: 350, support: () => 8 }),
  L('procurement', 'public_administration', 'Open procurement', { 'gov.corruption': -7, 'gov.transparency': 9, 'construction.speed': -0.05, 'construction.cost': -0.03 }, { cost: 300, support: (v) => v.gov.corruption - 20 }),
  L('anti_corruption', 'public_administration', 'Anti-corruption act', { 'gov.corruption': -11, 'gov.trust': 5, 'gov.efficiency': -2 }, { cost: 700, support: (v) => v.gov.corruption - 15 }),
  L('digital_government', 'technology', 'Digital government', { 'gov.efficiency': 7, 'gov.adminLoad': -0.1, 'tech.cyber': -6 }, { cost: 900, support: () => 5 }),
  L('civil_service', 'public_administration', 'Merit civil service', { 'gov.efficiency': 5, 'gov.corruption': -3, 'gov.adminLoad': 0.04 }, { cost: 300, support: () => 6 }),
  L('citizen_assembly', 'public_administration', 'Citizen assemblies', { 'gov.participation': 14, 'gov.trust': 4, 'gov.efficiency': -3, 'gov.adminLoad': 0.04 }, { cost: 350, support: (v) => 55 - v.gov.approval }),
  L('compulsory_schooling', 'education', 'Compulsory schooling', { 'edu.enrolment': 17, 'labour.participation': 0.6 }, { cost: 600, support: () => 9 }),
  L('teacher_standards', 'education', 'Teaching standards', { 'edu.quality': 9, 'edu.enrolment': -1 }, { cost: 550, support: () => 6 }),
  L('research_incentive', 'technology', 'Research incentive', { 'tech.research': 0.3, 'fiscal.compliance': -1 }, { cost: 500, support: () => 2 }),
  L('universal_care', 'healthcare', 'Universal health access', { 'health.access': 0.09, 'health.quality': 3, 'gov.approval': 4 }, { cost: 2400, support: (v) => 65 - v.health.index }),
  L('public_health', 'healthcare', 'Public health code', { 'health.transmission': -0.17, 'commerce.productivity': -0.015 }, { cost: 500, rights: { privacy: 15 }, support: (v) => v.health.infected / 4 }),
  L('emission_limits', 'environment', 'Emission limits', { 'env.emissions': -0.24, 'env.compliance': 0.25, 'ind.productivity': -0.025 }, { cost: 350, support: (v) => v.env.pollution - 24 }),
  L('waste_separation', 'environment', 'Waste separation', { 'env.waste': -0.18, 'confidence.consumer': -1 }, { cost: 300, support: () => 3 }),
  L('forest_protection', 'environment', 'Forest protection', { 'env.forest': 1.2, 'agri.yield': -0.012 }, { cost: 250, support: () => 5 }),
  L('water_code', 'environment', 'Water conservation code', { 'water.demand': -0.14, 'ind.productivity': -0.01 }, { cost: 250, support: (v) => 50 - v.water.reservoirLevel }),
  L('energy_code', 'infrastructure', 'Energy efficiency code', { 'energy.demand': -0.09, 'construction.cost': 0.03 }, { cost: 300, support: (v) => 12 - v.energy.reserveMargin }),
  L('building_code', 'infrastructure', 'Building safety code', { 'disaster.building': 16, 'construction.cost': 0.05, 'construction.speed': -0.03 }, { cost: 350, support: () => 5 }),
  L('density_zoning', 'property', 'Higher-density zoning', { 'housing.density': 1, 'invest.private': 0.12, 'social.cohesion': -2 }, { support: (v) => 6 - v.housing.vacancyRate }),
  L('rent_control', 'property', 'Rent control', { 'housing.rentCap': 1, 'invest.private': -0.22 }, { support: (v) => v.housing.affordability - 18 }),
  L('property_rights', 'property', 'Secure property titles', { 'confidence.business': 5, 'invest.private': 0.12, 'fiscal.compliance': 2 }, { cost: 200, support: () => 7 }),
  L('food_price_ceiling', 'trade', 'Food price ceiling', { 'price.foodCap': 1, 'agri.yield': -0.09, 'gov.approval': 3 }, { cost: 200, support: (v) => v.agri.foodPrice - 48 }),
  L('trade_facilitation', 'trade', 'Trade facilitation', { 'trade.export': 0.09, 'trade.importCost': -0.05 }, { cost: 350, support: () => 2 }),
  L('local_preference', 'trade', 'Buy local rule', { 'ind.productivity': 0.015, 'trade.importCost': 0.09, 'confidence.business': 1.5 }, { support: (v) => v.labour.unemploymentRate - 9 }),
  L('skilled_visas', 'immigration', 'Skilled residency', { 'migration.skilled': 0.5, 'migration.attraction': 3, 'social.cohesion': -1 }, { cost: 200, support: (v) => v.labour.skillShortage - 3 }),
  L('settlement_support', 'immigration', 'Settlement support', { 'migration.attraction': 7, 'social.cohesion': 1 }, { cost: 600, support: (v) => 8 - v.labour.unemploymentRate }),
  L('progressive_tax', 'taxation', 'Progressive tax schedule', { 'fiscal.progressive': 1, 'confidence.business': -2.5, 'fiscal.compliance': -1.5 }, { support: (v) => v.social.gini - 30 }),
  L('tax_administration', 'taxation', 'Tax administration act', { 'fiscal.compliance': 5, 'confidence.business': -1 }, { cost: 450, rights: { privacy: 10 }, support: () => -4 }),
  L('policing_powers', 'public_safety', 'Extended police powers', { 'safety.police': 0.22, 'safety.crime': -0.09, 'gov.trust': -5, 'gov.participation': -4 }, { cost: 400, rights: { privacy: 45, assembly: 40, fairTrial: 30 }, support: (v) => v.gov.crimeRate / 2 - 18 }),
  L('community_policing', 'public_safety', 'Community policing', { 'safety.crime': -0.08, 'gov.trust': 4 }, { cost: 550, support: () => 7 }),
  L('court_reform', 'public_safety', 'Court procedure reform', { 'justice.capacity': 0.3, 'gov.trust': 2 }, { cost: 450, support: (v) => v.gov.caseBacklog / 6 }),
  L('disaster_act', 'public_safety', 'Disaster management act', { 'disaster.preparedness': 13, 'gov.adminLoad': 0.02 }, { cost: 450, support: (v) => v.disaster.threat / 3 }),
  L('press_limits', 'public_safety', 'Public order and media rules', { 'gov.unrest': -7, 'gov.transparency': -12, 'gov.corruption': 5, 'gov.trust': -4 }, { rights: { expression: 60, assembly: 45 }, support: () => -12 }),
];
export const INSTRUMENTS = Object.fromEntries(LIST.map((x) => [x.id, x]));
export const INSTRUMENT_IDS = LIST.map((x) => x.id);
export const LAW_CATEGORIES = [...new Set(LIST.map((x) => x.category))];
/** Default title for a law: the instrument's name, plus "Act" unless it already says what it is. */
export const lawTitle = (id, suffix = 'Act') => (/(act|code|rule|rules|reform|law|control|schedule)$/i.test(INSTRUMENTS[id].name) ? INSTRUMENTS[id].name : `${INSTRUMENTS[id].name} ${suffix}`);
