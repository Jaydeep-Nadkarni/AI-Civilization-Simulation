// Public functions. A budgeted function has a lever (its recurring budget) and a parameter that
// records what was actually spent. Departments are defined by the functions they are given.
export const FUNCTIONS = [
  { id: 'health', key: 'health', name: 'Health', budget: 'health.budget', spend: 'health.programmeSpend' },
  { id: 'education', key: 'edu', name: 'Education', budget: 'edu.budget', spend: 'edu.programmeSpend' },
  { id: 'agriculture', key: 'agri', name: 'Agriculture', budget: 'agri.budget', spend: 'agri.programmeSpend' },
  { id: 'industry', key: 'ind', name: 'Industry', budget: 'ind.budget', spend: 'ind.programmeSpend' },
  { id: 'infrastructure', key: 'infra', name: 'Infrastructure', budget: 'infra.budget', spend: 'infra.programmeSpend' },
  { id: 'energy', key: 'energy', name: 'Energy', budget: 'energy.budget', spend: 'energy.programmeSpend' },
  { id: 'environment', key: 'env', name: 'Environment', budget: 'env.budget', spend: 'env.programmeSpend' },
  { id: 'commerce', key: 'trade', name: 'Commerce and trade', budget: 'trade.budget', spend: 'trade.programmeSpend' },
  { id: 'housing', key: 'housing', name: 'Housing', budget: 'housing.budget', spend: 'housing.programmeSpend' },
  { id: 'safety', key: 'safety', name: 'Public safety', budget: 'gov.safetyBudget', spend: 'gov.safetySpend' },
  { id: 'defence', key: 'defence', name: 'Defence', budget: 'gov.defenceBudget', spend: 'gov.defenceProgramme' },
  { id: 'research', key: 'tech', name: 'Research and technology', budget: 'tech.budget', spend: 'tech.programmeSpend' },
  { id: 'transport', key: 'transport', name: 'Transport', budget: 'transport.budget', spend: 'transport.programmeSpend' },
  { id: 'water', key: 'water', name: 'Water and sanitation', budget: 'water.budget', spend: 'water.programmeSpend' },
  { id: 'disaster', key: 'disaster', name: 'Disaster preparedness', budget: 'disaster.budget', spend: 'disaster.programmeSpend' },
  { id: 'welfare', key: 'social', name: 'Welfare and community', budget: 'social.budget', spend: 'social.programmeSpend' },
  { id: 'employment', key: 'labour', name: 'Employment', budget: 'labour.budget', spend: 'labour.programmeSpend' },
  { id: 'foreign', key: 'intl', name: 'Foreign affairs', budget: 'intl.budget', spend: 'intl.programmeSpend' },
  { id: 'administration', key: 'admin', name: 'Administration', budget: 'gov.adminBudget', spend: 'gov.adminSpend' },
  { id: 'finance', key: 'finance', name: 'Finance' },
  { id: 'justice', key: 'justice', name: 'Justice' },
];
export const FUNCTION_IDS = FUNCTIONS.map((f) => f.id);
export const FUNCTION_BY_ID = Object.fromEntries(FUNCTIONS.map((f) => [f.id, f]));
export const BUDGETED = FUNCTIONS.filter((f) => f.budget);
