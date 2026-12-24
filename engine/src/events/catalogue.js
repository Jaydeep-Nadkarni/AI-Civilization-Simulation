// Shared world events. `rate` is expected occurrences per year at eventRate 1.
// `market` shifts the targets of outside markets (points on a 100 index) in proportion to severity.
// `shock` sets named shocks (0-1 or points) that the systems read. `hazard` marks events that also do
// physical damage or local harm, resolved per town from exposure and vulnerability.
// `follows` lists consequences that may be scheduled later: [type, probability, minLag, maxLag, share of severity].
// `opportunity` marks an offer a government can take up: { cost, delay, lasts, effects, windowDays }.
const E = (type, name, polarity, domains, o) => ({
  type, name, polarity, domains, rate: 1, season: null, severity: [0.35, 0.9], duration: [10, 30], lead: 3,
  market: {}, shock: {}, hazard: null, follows: [], opportunity: null, consequence: '', recovery: '', ...o,
});

const LIST = [
  E('drought', 'Drought', 'negative', ['agriculture', 'water', 'energy'], {
    rate: 0.9, season: [40, 270], duration: [35, 80], severity: [0.4, 0.95], lead: 6, shock: { dry: 1 }, market: { food: 28 },
    follows: [['commodity_spike', 0.45, 15, 40, 0.8], ['crop_blight', 0.2, 20, 50, 0.6], ['migration_wave', 0.25, 30, 60, 0.6]],
    consequence: 'Little rain. Fields dry out, reservoirs fall and food costs more outside.', recovery: 'Ends when normal rain returns. Storage, irrigation and rationing decide how much is lost.',
  }),
  E('flood', 'Flood', 'negative', ['infrastructure', 'housing', 'health', 'agriculture'], {
    rate: 0.9, season: [165, 280], duration: [4, 9], lead: 2, shock: { deluge: 1 }, hazard: { kind: 'flood', damage: 1, targets: ['residential', 'agriculture', 'infrastructure'], injuries: 5, deaths: 0.7 },
    follows: [['disease_outbreak', 0.5, 6, 18, 0.7], ['supply_disruption', 0.3, 2, 8, 0.6]],
    consequence: 'Heavy rain overwhelms drains. Buildings and fields near water are damaged.', recovery: 'Damage stays until repaired. Drainage and forest cover reduce it.',
  }),
  E('storm', 'Severe storm', 'negative', ['infrastructure', 'energy', 'transport'], {
    rate: 1.3, season: [95, 320], duration: [2, 4], lead: 2, shock: { wind: 1, gridOutage: 0.6 }, hazard: { kind: 'storm', damage: 0.7, targets: ['residential', 'commercial', 'infrastructure', 'agriculture'], injuries: 3, deaths: 0.3 },
    consequence: 'Wind and rain damage roofs and power lines.', recovery: 'Repairs restore damaged buildings. The grid recovers with energy spending.',
  }),
  E('heatwave', 'Heatwave', 'negative', ['health', 'energy', 'agriculture'], {
    rate: 1.0, season: [80, 175], duration: [7, 18], lead: 4, shock: { heat: 1 }, hazard: { kind: 'heat', damage: 0, targets: [], injuries: 2.4, deaths: 0.35 },
    follows: [['energy_shortage', 0.3, 2, 10, 0.6]],
    consequence: 'Extreme heat raises power demand, slows crops and strains clinics.', recovery: 'Passes with the weather.',
  }),
  E('disease_outbreak', 'Disease outbreak', 'negative', ['health', 'labour', 'population'], {
    rate: 0.9, duration: [28, 65], severity: [0.4, 0.95], lead: 3, market: { disease: 62, demand: -5 },
    consequence: 'Infection arrives from outside and spreads with crowding and poor sanitation.', recovery: 'Falls as people recover or are immunised.',
  }),
  E('crop_blight', 'Crop blight', 'negative', ['agriculture'], {
    rate: 0.7, season: [60, 330], duration: [18, 40], lead: 2, shock: { pests: 60 }, market: { food: 12 },
    consequence: 'Pests cut yields across the region.', recovery: 'Agricultural extension work shortens the damage.',
  }),
  E('energy_shortage', 'Regional power shortage', 'negative', ['energy', 'industry'], {
    rate: 0.8, duration: [8, 24], shock: { gridOutage: 0.85 }, market: { fuel: 24 },
    consequence: 'The outside grid cuts exports. Towns without spare capacity lose power.', recovery: 'Ends when the regional grid recovers.',
  }),
  E('fuel_shock', 'Fuel price shock', 'negative', ['energy', 'transport', 'finance'], {
    rate: 0.6, duration: [30, 75], market: { fuel: 70, goods: 6, materials: 12 },
    follows: [['inflation_shock', 0.45, 10, 30, 0.7], ['energy_shortage', 0.25, 8, 30, 0.7]],
    consequence: 'Fuel costs jump. Thermal power and transport become expensive.', recovery: 'Prices drift back over months.',
  }),
  E('recession', 'Global recession', 'negative', ['trade', 'industry', 'labour'], {
    rate: 0.45, duration: [60, 130], severity: [0.4, 0.9], market: { demand: -38, investor: -45, fuel: -14, materials: -14, goods: -8, interest: -0.8 },
    follows: [['commodity_slump', 0.4, 10, 40, 0.8]],
    consequence: 'Outside demand and investment fall. Export industries shed jobs.', recovery: 'Demand recovers slowly after the end date.',
  }),
  E('supply_disruption', 'Supply chain disruption', 'negative', ['trade', 'industry', 'health', 'infrastructure'], {
    rate: 1.0, duration: [12, 34], market: { disruption: 58, materials: 22, goods: 7 },
    follows: [['inflation_shock', 0.25, 8, 20, 0.5]],
    consequence: 'Imports of materials, medicine and food arrive late.', recovery: 'Stocks and local production bridge the gap.',
  }),
  E('labour_drain', 'Outside labour boom', 'negative', ['labour', 'population'], {
    rate: 0.5, duration: [30, 60], shock: { outsideBoom: 1.6 }, consequence: 'Better pay elsewhere draws workers away.', recovery: 'Ends when the outside boom fades.',
  }),
  E('inflation_shock', 'Imported inflation', 'negative', ['economy', 'finance'], {
    rate: 0.5, duration: [30, 70], market: { goods: 17, food: 13, materials: 15, interest: 1.8 },
    consequence: 'Traded goods cost more and lending rates rise.', recovery: 'Prices settle at a higher level.',
  }),
  E('migration_wave', 'Migration wave', 'mixed', ['population', 'housing', 'labour'], {
    rate: 0.6, duration: [20, 45], market: { migration: 170 }, consequence: 'Many families look for a new home. Towns with vacancies receive them.', recovery: 'Arrivals return to normal.',
  }),
  E('political_agitation', 'Regional political unrest', 'negative', ['governance'], {
    rate: 0.6, duration: [12, 30], shock: { agitation: 46 }, market: { investor: -12 }, consequence: 'Protest movements spread between towns. Low approval makes it worse.', recovery: 'Fades faster where trust is high.',
  }),
  E('cyberattack', 'Cyberattack wave', 'negative', ['technology', 'trade', 'governance'], {
    rate: 0.6, duration: [3, 8], lead: 0, hazard: { kind: 'cyber', damage: 0, targets: [], injuries: 0, deaths: 0 }, consequence: 'Payment, records and utility systems are attacked.', recovery: 'Recovery is faster with strong cyber security.',
  }),
  E('commodity_spike', 'Food price spike', 'negative', ['agriculture', 'economy'], {
    rate: 0.5, duration: [25, 55], market: { food: 48 }, consequence: 'Imported food costs more. Local growers earn more on exports.', recovery: 'Prices ease as harvests come in.',
  }),
  E('commodity_slump', 'Materials price slump', 'mixed', ['industry', 'infrastructure'], {
    rate: 0.45, duration: [30, 60], market: { materials: -30, fuel: -18, food: -8 }, consequence: 'Materials and fuel become cheap; it is a good time to build.', recovery: 'Prices return to normal.',
  }),
  E('border_raids', 'Border raids', 'negative', ['security', 'trade'], {
    rate: 0.6, duration: [10, 24], shock: { threat: 58 }, hazard: { kind: 'raid', damage: 0.34, targets: ['agriculture', 'commercial', 'industrial'], injuries: 2, deaths: 0.35 },
    consequence: 'Armed bands raid outlying property and trade routes.', recovery: 'Security, police and defence pacts reduce losses.',
  }),
  E('good_monsoon', 'Favourable rains', 'positive', ['agriculture', 'water'], {
    rate: 0.6, season: [150, 230], duration: [30, 60], shock: { wet: 0.45 }, market: { food: -9 }, consequence: 'Steady rain fills reservoirs and lifts yields.', recovery: '',
  }),
  // Opportunities. Everyone sees them; only a decision to invest realises them.
  E('tech_breakthrough', 'Process technology breakthrough', 'positive', ['technology', 'industry'], {
    rate: 0.7, duration: [28, 28], lead: 0, market: { tech: 40 }, shock: { frontier: 1 }, opportunity: { cost: 4200000, delay: 35, lasts: 999, effects: { 'ind.productivity': 0.075, 'commerce.productivity': 0.02 } },
    consequence: 'New production methods can be licensed and installed.', recovery: 'Offer lapses.',
  }),
  E('trade_opportunity', 'Large export contract', 'positive', ['trade'], {
    rate: 0.8, duration: [18, 18], lead: 0, opportunity: { cost: 1800000, delay: 14, lasts: 120, effects: { 'trade.export': 0.3 } }, consequence: 'An outside buyer offers a long order to towns that can qualify.', recovery: 'Offer lapses.',
  }),
  E('foreign_investment', 'Outside investment round', 'positive', ['finance', 'industry'], {
    rate: 0.6, duration: [40, 70], market: { investor: 85 }, opportunity: { cost: 1500000, delay: 12, lasts: 180, effects: { 'invest.private': 0.55, 'confidence.business': 4 } }, consequence: 'Investors look for sites. Preparing land and permits brings them in.', recovery: 'Interest moves elsewhere.',
  }),
  E('crop_variety', 'Drought-tolerant seed', 'positive', ['agriculture'], {
    rate: 0.6, duration: [30, 30], lead: 0, opportunity: { cost: 1600000, delay: 45, lasts: 999, effects: { 'agri.yield': 0.1, 'agri.droughtResistance': 0.35 } }, consequence: 'A new seed variety is offered to growers.', recovery: 'Offer lapses.',
  }),
  E('medical_discovery', 'Medical discovery', 'positive', ['health'], {
    rate: 0.55, duration: [30, 30], lead: 0, opportunity: { cost: 1900000, delay: 25, lasts: 999, effects: { 'health.treatment': 0.45, 'health.quality': 6, 'health.transmission': -0.12 } }, consequence: 'A better treatment protocol can be adopted with training and equipment.', recovery: 'Offer lapses.',
  }),
  E('renewable_programme', 'Clean energy programme', 'positive', ['energy', 'environment'], {
    rate: 0.6, duration: [30, 30], lead: 0, opportunity: { cost: 2600000, delay: 30, lasts: 999, effects: { 'energy.renewable': 0.35, 'energy.demand': -0.05, 'env.emissions': -0.06 } }, consequence: 'Low-cost panels, storage and efficiency kits are available.', recovery: 'Offer lapses.',
  }),
];
export const EVENTS = Object.fromEntries(LIST.map((e) => [e.type, e]));
export const EVENT_TYPES = LIST.map((e) => e.type);
