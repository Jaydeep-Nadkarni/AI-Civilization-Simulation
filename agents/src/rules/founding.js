/** Deterministic founding for the baseline: a conventional council-manager municipality. */
export function ruleFounding(name) {
  return {
    name, government_type: 'Council-manager municipality',
    principles: ['Keep essential services running', 'Spend within a reserve', 'Act on thresholds, not on opinion'],
    leadership: { title: 'Town Manager', selection: 'merit_appointment', term_days: 365, salary: 1900 },
    legislature: { name: 'Town Council', seats: 7, selection: 'election', pass_threshold_pct: 50, paid: false },
    lawmaking: 'council', tax_authority: 'executive', amendment: { mechanism: 'legislature', threshold_pct: 66 },
    judiciary: { independence: 65, review: true, appointment: 'merit_commission', courts: [{ name: 'Town Court', type: 'general', judges: 2 }] },
    rights: { expression: 65, property: 70, privacy: 60, assembly: 60, fairTrial: 70, welfare: 55 }, franchise: 'universal', participation: { assemblies: false, petitions: true, referendums: false }, decentralisation: 20,
    emergency: { allowed: true, max_days: 30, needs_approval: false }, military: { allowed: false }, fiscal: { debt_ceiling_pct: 25, max_income_tax_pct: 25, min_reserve: 3000000 },
    clauses: [
      { section: 'taxation', title: 'Prudent reserve', text: 'The town keeps a cash reserve and may not borrow above one quarter of yearly output.' },
      { section: 'judicial', title: 'Review of laws', text: 'The Town Court may strike down a law that breaks a protected right.' },
      { section: 'executive', title: 'Appointment on merit', text: 'The Town Manager is chosen on ability and answers to the Council.' },
    ],
    departments: [
      { name: 'Finance and Administration', functions: ['finance', 'administration', 'foreign'], head_title: 'Finance Director', selection: 'merit_appointment', salary: 1400 },
      { name: 'Public Works', functions: ['infrastructure', 'transport', 'housing', 'water', 'energy'], head_title: 'Works Director', selection: 'merit_appointment', salary: 1400 },
      { name: 'Health and Education', functions: ['health', 'education', 'welfare'], head_title: 'Services Director', selection: 'merit_appointment', salary: 1400 },
      { name: 'Economy and Land', functions: ['agriculture', 'industry', 'commerce', 'employment', 'research', 'environment'], head_title: 'Economy Director', selection: 'merit_appointment', salary: 1400 },
      { name: 'Safety and Justice', functions: ['safety', 'disaster', 'justice'], head_title: 'Safety Director', selection: 'merit_appointment', salary: 1300 },
    ],
    positions: [{ title: 'Town Auditor', role: 'oversight', reports_to: 'Town Manager', salary: 1200, selection: 'merit_appointment' }], staffing: { admin: 15, police: 7, emergency: 6, engineers: 8, scientists: 1 },
    rationale: 'A small professional administration with an elected council, an independent auditor and one court. Chosen because it covers every function at low overhead.',
  };
}
