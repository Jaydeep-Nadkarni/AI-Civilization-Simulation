// Thresholds for the rule-based town. All of them can be overridden per run.
export const RULE_DEFAULTS = {
  reserve: 14000000, // money discretionary projects may not touch
  crisisReserve: 6000000, // extra kept for shocks until late in the run
  maxProjects: 6, // public projects under way at once
  crewStretch: 3, // wait when projects need this many times the crews at work
  spendShare: 0.5, // largest share of spare money committed in one decision
  finishMargin: 35, // days a building must have left to pay back after opening
  healthAccess: 66, medicineDays: 16, pupilLoad: 0.97, foodCover: 11, foodSecurity: 70, reserveMargin: 9, reservoirLevel: 40, vacancyRate: 3.5,
  servicesUse: 96, freightUse: 0.86, wasteTreated: 74, pollution: 30, unemployment: 5.5, crimeRate: 30, corruption: 30, adminEfficiency: 62, approval: 50, preparedness: 52, roadCondition: 62, infraCondition: 74,
  cashDays: 540, // act when cash would cover the running deficit for less than this
  crisisTaxExtra: 5, // points above the normal tax limits when cash is close to running out
  deficitTolerance: 70000, incomeTaxMax: 16, businessTaxMax: 24, consumptionTaxMax: 13, debtLimitPct: 18,
  laws: ['property_rights', 'anti_corruption', 'trade_facilitation', 'worker_safety', 'digital_government', 'compulsory_schooling', 'competition', 'disaster_act', 'community_policing', 'energy_code', 'waste_separation', 'tax_administration'],
  lawEveryDays: 14, budgetReviewDays: 21, taxReviewDays: 28,
};
