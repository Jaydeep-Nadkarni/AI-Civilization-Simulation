// Modifier channels. Laws, opportunities, treaties and local crises never touch parameters
// directly; they add to one of these channels and the systems read the total.
// "share" channels are fractions (0.1 = +10%); "points" channels shift an index target.
export const MOD_KEYS = {
  'ind.productivity': 'share: factory output', 'commerce.productivity': 'share: service capacity', 'agri.yield': 'share: crop growth',
  'agri.droughtResistance': 'share: moisture shortfall ignored by crops', 'trade.export': 'share: export demand', 'trade.importCost': 'share: import prices',
  'confidence.business': 'points', 'confidence.consumer': 'points', 'labour.privateDemand': 'share: private jobs offered', 'labour.wageFloor': 'INR/day minimum wage',
  'labour.participation': 'points', 'labour.safety': 'points', 'migration.attraction': 'points', 'migration.skilled': 'share: skilled share of arrivals',
  'energy.demand': 'share', 'energy.renewable': 'share: renewable output', 'water.demand': 'share', 'env.emissions': 'share', 'env.waste': 'share', 'env.compliance': 'share: compliance cost',
  'health.quality': 'points', 'health.access': 'share: treatment capacity', 'health.transmission': 'share', 'health.treatment': 'share: fatality reduction', 'edu.enrolment': 'points', 'edu.quality': 'points', 'tech.research': 'share: research yield',
  'housing.rentCap': '0-1: strength of rent control', 'housing.density': 'share: homes per building', 'price.foodCap': '0-1: strength of food price ceiling',
  'gov.corruption': 'points', 'gov.transparency': 'points', 'gov.trust': 'points', 'gov.participation': 'points', 'gov.efficiency': 'points', 'gov.adminLoad': 'share: staff needed', 'gov.approval': 'points', 'gov.unrest': 'points',
  'safety.crime': 'share', 'safety.police': 'share: police coverage', 'justice.capacity': 'share', 'justice.independence': 'points', 'disaster.building': 'points', 'disaster.preparedness': 'points',
  'fiscal.compliance': 'points', 'fiscal.fees': 'share', 'fiscal.progressive': '0-1: tax falls on higher incomes', 'invest.private': 'share', 'env.forest': 'share: natural regrowth', 'tech.cyber': 'points', 'social.cohesion': 'points', 'construction.speed': 'share', 'construction.cost': 'share',
};
export const emptyMods = () => Object.fromEntries(Object.keys(MOD_KEYS).map((k) => [k, 0]));
export function addMod(mods, key, amount) {
  if (!(key in mods)) throw new Error(`Unknown modifier channel ${key}`);
  mods[key] += amount;
}
