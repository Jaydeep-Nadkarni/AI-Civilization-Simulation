// Everything a government can set directly, with the delay before a change bites and the largest
// change allowed in one decision. `via: 'tax'` routes the change through the taxing authority.
const P = (param, name, delay, maxStep, note, o = {}) => ({ param, name, delay, maxStep, note, ...o });

export const TAXES = {
  income: P('fin.incomeTaxRate', 'Income tax', 3, 6, 'percent of wages and dividends', { via: 'tax' }),
  business: P('fin.businessTaxRate', 'Business tax', 3, 8, 'percent of profit', { via: 'tax' }),
  consumption: P('fin.consumptionTaxRate', 'Consumption tax', 3, 5, 'percent on goods and services, half on food', { via: 'tax' }),
  property: P('fin.propertyTaxRate', 'Property tax', 3, 0.6, 'percent of property value a year', { via: 'tax' }),
  import_tariff: P('fin.importTariff', 'Import tariff', 5, 8, 'percent on imported goods', { via: 'tax' }),
};

export const POLICIES = {
  trade_openness: P('trade.openness', 'Trade openness', 7, 20, '0-100; raises exports, imports and technology spillover'),
  export_support: P('trade.exportSupport', 'Export subsidy', 7, 6, 'percent of goods export value paid to exporters'),
  immigration_openness: P('pop.immigrationOpenness', 'Immigration openness', 10, 25, '0-100'),
  permit_openness: P('housing.permitOpenness', 'Building permit openness', 7, 25, '0-100; private building'),
  environmental_regulation: P('env.regulation', 'Environmental regulation', 12, 15, '0-100; cuts emissions, costs industry'),
  crop_subsidy: P('agri.subsidyRate', 'Farm input subsidy', 5, 15, 'percent of farm inputs'),
  food_reserve_days: P('agri.reserveTargetDays', 'Strategic food reserve', 2, 20, 'days of food the state keeps'),
  industrial_incentive: P('ind.incentiveRate', 'Private building incentive', 7, 10, 'percent of private building cost paid by the state'),
  energy_tariff: P('energy.tariff', 'Electricity tariff', 3, 2.5, 'INR per kWh'),
  energy_conservation: P('energy.conservation', 'Energy conservation orders', 4, 40, '0-100; cuts demand, unpopular'),
  fuel_reserve_days: P('energy.fuelReserveDays', 'Fuel reserve', 2, 20, 'days of fuel'),
  water_tariff: P('water.tariff', 'Water tariff', 3, 12, 'INR per kL'),
  water_rationing: P('water.rationing', 'Water rationing', 1, 35, 'percent cut in demand, unpopular'),
  preventive_health_share: P('health.preventiveShare', 'Preventive share of health budget', 7, 30, 'percent'),
  tuition_support: P('edu.tuitionSupport', 'Tuition support', 10, 40, 'percent of school costs'),
  rent_support: P('housing.rentSupport', 'Rent support', 7, 15, 'percent of rent for the poorest quarter'),
  transit_fare_support: P('transport.fareSupport', 'Transit fare support', 5, 50, 'percent of fares'),
  welfare_benefit: P('social.welfareBenefit', 'Welfare benefit', 5, 60, 'INR per person per day'),
  open_records: P('gov.openRecords', 'Open records', 10, 30, '0-100; transparency, some admin cost'),
  audit_intensity: P('gov.auditIntensity', 'Audit intensity', 7, 35, '0-100; cuts leakage'),
  credit_rate: P('fin.creditRate', 'Lending rate', 2, 2, 'percent; lower lifts investment and prices'),
  treasury_reserve: P('fin.reserveTarget', 'Treasury reserve floor', 1, 100000000, 'INR that discretionary spending may not breach'),
};
export const TAX_IDS = Object.keys(TAXES);
export const POLICY_IDS = Object.keys(POLICIES);
