// Scripted stand-ins for AI models. They let a full run finish without a key or a bill. Each reads
// only the observation text a real model would get and answers with JSON text through the same
// parser, validator and limits. They are not AI, and reports say so.

const dept = (name, functions, head_title, selection = 'executive_appointment', salary = 1300) => ({ name, functions, head_title, selection, salary });

export const PERSONAS = {
  growth: {
    voice: 'Output and jobs first; services follow income.',
    founding: {
      government_type: 'Executive development authority', principles: ['Grow output', 'Decide fast', 'Keep rules predictable for business'],
      leadership: { title: 'Chief Executive', selection: 'merit_appointment', term_days: 0, salary: 2600 }, legislature: { name: '', seats: 0, selection: 'none', pass_threshold_pct: 50, paid: false }, lawmaking: 'executive_decree', tax_authority: 'executive', amendment: { mechanism: 'executive_decree', threshold_pct: 50 },
      judiciary: { independence: 50, review: false, appointment: 'executive', courts: [{ name: 'Commercial Court', type: 'civil', judges: 2 }] }, rights: { expression: 45, property: 85, privacy: 50, assembly: 40, fairTrial: 55, welfare: 30 }, franchise: 'limited', participation: { assemblies: false, petitions: true, referendums: false }, decentralisation: 5,
      emergency: { allowed: true, max_days: 45, needs_approval: false }, military: { allowed: false }, fiscal: { debt_ceiling_pct: 45, max_income_tax_pct: 25, min_reserve: 3000000 },
      clauses: [{ section: 'economy', title: 'Development mandate', text: 'The Authority exists to raise output and employment.' }, { section: 'property', title: 'Secure title', text: 'Property may be taken only for public works and at full price.' }],
      departments: [dept('Industry and Trade', ['industry', 'commerce', 'employment', 'research', 'agriculture'], 'Growth Officer', 'merit_appointment', 1700), dept('Works', ['infrastructure', 'energy', 'water', 'transport', 'housing', 'environment'], 'Works Officer', 'merit_appointment', 1500), dept('Treasury', ['finance', 'administration', 'foreign'], 'Treasurer', 'merit_appointment', 1600), dept('People', ['health', 'education', 'welfare', 'safety', 'disaster', 'justice'], 'Services Officer')],
      positions: [{ title: 'Investment Adviser', role: 'advisor', reports_to: 'Growth Officer', salary: 1200, selection: 'merit_appointment' }], staffing: { admin: 14, police: 6, emergency: 4, engineers: 9, scientists: 1 }, rationale: 'One accountable executive and few veto points, because delay costs more than error in a single year.',
    },
    levers: { tax_business: 14, permit_openness: 85, credit_rate: 7.5, industrial_incentive: 8, trade_openness: 75 }, budgets: { industry: 3500, commerce: 1800, infrastructure: 6500, energy: 2400 },
    laws: ['ease_of_business', 'property_rights', 'trade_facilitation', 'research_incentive', 'labour_flexibility', 'density_zoning'], agenda: ['factory', 'solar_farm', 'office', 'apartment', 'industrial_warehouse', 'processing_facility', 'school', 'market', 'clinic', 'office', 'highrise', 'factory'],
    health: 48, reserve: 9000000, pace: 0.55, relief: 0.6, tolerance: { food: 8, power: 6, homes: 3 }, treaties: ['trade', 'technology'],
  },
  welfare: {
    voice: 'Health, schooling and incomes of the poorest come first.',
    founding: {
      government_type: 'Parliamentary commonwealth', principles: ['Care before growth', 'Decide in the open', 'No household left behind'],
      leadership: { title: 'First Minister', selection: 'legislative_election', term_days: 180, salary: 1500 }, legislature: { name: 'Commons', seats: 15, selection: 'election', pass_threshold_pct: 50, paid: true }, lawmaking: 'legislature', tax_authority: 'legislature', amendment: { mechanism: 'referendum', threshold_pct: 60 },
      judiciary: { independence: 80, review: true, appointment: 'merit_commission', courts: [{ name: 'Constitutional Court', type: 'constitutional', judges: 2 }, { name: 'Peoples Court', type: 'general', judges: 2 }] }, rights: { expression: 85, property: 55, privacy: 75, assembly: 85, fairTrial: 85, welfare: 90 }, franchise: 'universal', participation: { assemblies: true, petitions: true, referendums: true }, decentralisation: 30,
      emergency: { allowed: true, max_days: 21, needs_approval: true }, military: { allowed: false }, fiscal: { debt_ceiling_pct: 35, max_income_tax_pct: 40, min_reserve: 4000000 },
      clauses: [{ section: 'rights', title: 'Right to care', text: 'Every resident may use health care and schooling whatever their income.' }, { section: 'elections', title: 'Regular elections', text: 'The Commons and the First Minister are chosen at least twice a year.' }],
      departments: [dept('Health and Care', ['health', 'welfare'], 'Minister of Care', 'legislative_election', 1400), dept('Schools and Work', ['education', 'employment', 'research'], 'Minister of Learning', 'legislative_election', 1300), dept('Homes and Works', ['housing', 'infrastructure', 'transport', 'water', 'energy'], 'Minister of Works'), dept('Food and Trade', ['agriculture', 'industry', 'commerce', 'environment'], 'Minister of Supply'), dept('Treasury', ['finance', 'administration', 'foreign'], 'Chancellor', 'legislative_election', 1400), dept('Safety and Justice', ['safety', 'justice', 'disaster'], 'Minister of Justice')],
      positions: [{ title: 'Ombudsman', role: 'oversight', reports_to: 'First Minister', salary: 1200, selection: 'legislative_election' }], staffing: { admin: 17, police: 6, emergency: 5, engineers: 8, scientists: 1 }, rationale: 'Broad consent makes redistribution last. The cost is slower law-making and a larger payroll.',
    },
    levers: { tax_income: 13, welfare_benefit: 105, rent_support: 10, tuition_support: 70, preventive_health_share: 45 }, budgets: { health: 7500, education: 6000, welfare: 6000, housing: 2000 },
    laws: ['universal_care', 'compulsory_schooling', 'minimum_wage', 'progressive_tax', 'worker_safety', 'community_policing', 'anti_corruption'], agenda: ['clinic', 'school', 'apartment', 'solar_farm', 'market', 'recycling_centre', 'clinic', 'park', 'greenhouse', 'apartment', 'processing_facility'],
    health: 70, reserve: 12000000, pace: 0.4, relief: 1.2, tolerance: { food: 13, power: 8, homes: 4 }, treaties: ['trade', 'immigration'],
  },
  green: {
    voice: 'Build what lasts: clean power, water, land and trust.',
    founding: {
      government_type: 'Stewardship council', principles: ['Leave the land better', 'Rule by evidence', 'Share power'],
      leadership: { title: 'Lead Steward', selection: 'council_rotation', term_days: 240, salary: 1600 }, legislature: { name: 'Citizens Panel', seats: 11, selection: 'sortition', pass_threshold_pct: 55, paid: false }, lawmaking: 'council', tax_authority: 'executive', amendment: { mechanism: 'council', threshold_pct: 66 },
      judiciary: { independence: 70, review: true, appointment: 'merit_commission', courts: [{ name: 'Land and Town Court', type: 'general', judges: 2 }] }, rights: { expression: 75, property: 55, privacy: 65, assembly: 75, fairTrial: 75, welfare: 60 }, franchise: 'universal', participation: { assemblies: true, petitions: true, referendums: false }, decentralisation: 45,
      emergency: { allowed: true, max_days: 30, needs_approval: false }, military: { allowed: false }, fiscal: { debt_ceiling_pct: 20, max_income_tax_pct: 30, min_reserve: 6000000 },
      clauses: [{ section: 'responsibilities', title: 'Duty of stewardship', text: 'Public decisions must state their effect on land, water and air.' }, { section: 'regional', title: 'District voice', text: 'Districts advise on works within their bounds.' }],
      departments: [dept('Land and Water', ['environment', 'water', 'agriculture'], 'Steward of Land', 'merit_appointment', 1400), dept('Energy and Works', ['energy', 'infrastructure', 'transport', 'housing', 'disaster'], 'Steward of Works', 'merit_appointment', 1400), dept('Knowledge and Health', ['education', 'research', 'health', 'welfare'], 'Steward of Knowledge', 'merit_appointment', 1400), dept('Commons Treasury', ['finance', 'administration', 'commerce', 'industry', 'employment', 'foreign'], 'Steward of the Purse', 'merit_appointment', 1400), dept('Peace', ['safety', 'justice'], 'Steward of Peace')],
      positions: [{ title: 'Science Adviser', role: 'advisor', reports_to: 'Lead Steward', salary: 1200, selection: 'merit_appointment' }, { title: 'District Speaker', role: 'regional', reports_to: 'Lead Steward', salary: 800, selection: 'popular_election' }], staffing: { admin: 15, police: 5, emergency: 6, engineers: 9, scientists: 2 }, rationale: 'Expert stewards with a panel drawn by lot, to hold a long view without a standing political class.',
    },
    levers: { environmental_regulation: 50, open_records: 70, transit_fare_support: 40, audit_intensity: 50, permit_openness: 65 }, budgets: { environment: 3200, energy: 2600, water: 3000, research: 2200, disaster: 2200 },
    laws: ['emission_limits', 'waste_separation', 'energy_code', 'water_code', 'forest_protection', 'digital_government', 'disaster_act'], agenda: ['solar_farm', 'clinic', 'recycling_centre', 'forest_reserve', 'apartment', 'school', 'reservoir', 'office', 'greenhouse', 'wind_farm', 'market', 'processing_facility'],
    health: 60, reserve: 14000000, pace: 0.4, relief: 0.9, tolerance: { food: 12, power: 12, homes: 3.5 }, treaties: ['environment', 'technology', 'trade'],
  },
};
