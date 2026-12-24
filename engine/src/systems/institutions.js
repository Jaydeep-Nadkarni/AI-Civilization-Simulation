import { clamp, saturate, toward, safeDiv, mean } from '../core/util.js';
import { poisson } from '../core/rng.js';
import { FUNCTION_IDS } from '../core/functions.js';

export function chainDepth(g) {
  const byId = new Map(g.positions.map((p) => [p.id, p])); let deep = 1;
  for (const p of g.positions) { let n = 1; let x = p; const seen = new Set([p.id]); while (x.reportsTo && byId.has(x.reportsTo) && !seen.has(x.reportsTo)) { seen.add(x.reportsTo); x = byId.get(x.reportsTo); n += 1; } deep = Math.max(deep, n); }
  return deep;
}

/** How concentrated power is, read off the constitution's structure rather than its label. */
export function concentration(k) {
  return clamp(38 + { executive_decree: 26, council: 4, legislature: -7, referendum: -16 }[k.lawmaking] + (k.leadership.selection === 'hereditary' ? 14 : 0) + (k.leadership.termDays === 0 ? 8 : k.leadership.termDays <= 180 ? -4 : 0) + (k.legislature.exists ? -4 - k.legislature.seats * 0.2 : 9) - 0.18 * k.judiciary.independence + 9 - 0.14 * k.decentralisation + (k.taxAuthority === 'executive' ? 5 : -3) - (k.judiciary.review ? 5 : 0), 0, 100);
}
export function participationBase(k) {
  return clamp({ universal: 18, limited: 9, none: 0 }[k.franchise] + (k.leadership.selection === 'popular_election' ? 14 : k.leadership.selection === 'sortition' ? 9 : k.leadership.selection === 'legislative_election' ? 6 : 0) + (k.legislature.exists ? { election: 11, sortition: 10, appointment: 2, none: 0 }[k.legislature.selection] : 0) + (k.participation.assemblies ? 9 : 0) + (k.participation.petitions ? 5 : 0) + (k.participation.referendums || k.lawmaking === 'referendum' ? 9 : 0) + 0.08 * k.decentralisation + 0.1 * k.rights.expression + 0.06 * k.rights.assembly, 0, 100);
}

export function stepInstitutions(c) {
  const { t, v } = c; const x = v.gov; const g = t.gov; const k = g.constitution; const M = t.mod;
  const held = g.positions.filter((p) => p.holder);
  x.offices = held.length + x.judges; x.departments = g.departments.length; x.layers = chainDepth(g);
  const weight = (p) => (p.role === 'leader' ? 4 : p.role === 'head' ? 2 : 1);
  const w = held.reduce((s, p) => s + weight(p), 0);
  x.competence = toward(x.competence, held.reduce((s, p) => s + p.holder.ability * weight(p), 0) / Math.max(1, w), 0.15);
  x.integrity = toward(x.integrity, held.reduce((s, p) => s + p.holder.integrity * weight(p), 0) / Math.max(1, w), 0.15);
  const covered = new Set(g.departments.flatMap((d) => d.functions));
  x.functionCoverage = (covered.size / FUNCTION_IDS.length) * 100;
  x.activeLaws = g.laws.filter((l) => l.status === 'in_force').length; x.billsPending = g.bills.filter((b) => b.status === 'pending').length;
  const decided = g.stats.passed + g.stats.rejected; x.legislativeSuccess = decided ? (g.stats.passed / decided) * 100 : 50;

  x.powerConcentration = concentration(k);
  x.participation = toward(x.participation, clamp(participationBase(k) + M['gov.participation'] - (g.emergency ? 10 : 0), 0, 100), 0.06);
  x.judicialIndependence = clamp(k.judiciary.independence * 0.85 + { merit_commission: 12, legislature: 7, election: 6, executive: 0 }[k.judiciary.appointment] + (x.judges ? 0 : -30) + M['justice.independence'], 0, 100);
  x.transparency = toward(x.transparency, clamp(12 + 0.46 * x.openRecords + 0.2 * x.auditIntensity + 0.14 * k.rights.expression + 0.08 * x.participation + M['gov.transparency'], 0, 100), 0.04);
  x.accountability = toward(x.accountability, clamp(0.3 * x.judicialIndependence + 0.26 * x.participation + 0.2 * x.transparency + 0.14 * (100 - x.powerConcentration) + 0.16 * x.auditIntensity, 0, 100), 0.04);

  const payGap = (v.labour.publicWageMultiplier * 100) / Math.max(60, 100) - 1;
  const graft = 64 - 0.25 * x.accountability - 0.2 * x.transparency - 0.24 * (x.integrity - 50) - 14 * payGap + 0.09 * x.powerConcentration + 1.4 * Math.max(0, x.layers - 2) - 0.06 * x.courtEfficiency + 9 * saturate(v.fin.expCapital, 260000) + (v.fin.fiscalStress > 40 ? 6 : 0) + M['gov.corruption'] - 9;
  x.corruption = clamp(toward(x.corruption, clamp(graft, 2, 100), 0.018) + (t.s.graftShock ?? 0), 0, 100); t.s.graftShock = 0;

  // Administration: staff against load, ability, layers, tools and continuity.
  x.adminNeed = (5 + v.pop.total / 165 + 0.5 * x.departments + 0.22 * x.activeLaws + 0.2 * v.infra.activeProjects + 0.05 * (g.legislature?.seats ?? 0)) * (1 + M['gov.adminLoad']) * (1.12 - 0.004 * v.tech.digitalisation);
  const staffed = Math.pow(clamp(safeDiv(v.labour.admin, x.adminNeed), 0, 1.15), 0.75);
  const goal = 16 + 36 * staffed + 0.32 * (x.competence - 50) + 13 * saturate(t.eff.admin, 6000) + 0.1 * v.tech.digitalisation - 3.2 * Math.max(0, x.layers - 3) - 0.035 * x.openRecords - 0.09 * x.corruption + 0.09 * (x.functionCoverage - 80) - 1.1 * g.continuity + (g.emergency ? 4 : 0) + 0.04 * (x.powerConcentration - 40) + M['gov.efficiency'] + 6 + (t.cap.offices ? 0 : -8);
  x.adminEfficiency = toward(x.adminEfficiency, clamp(goal, 5, 100), 0.05);
  x.lawCompliance = clamp(24 + 0.3 * x.trust + 0.22 * Math.min(100, x.policeCoverage) + 0.2 * x.courtEfficiency + 0.1 * x.legitimacy, 0, 100);
  x.implementation = clamp(0.62 * x.adminEfficiency + 0.2 * x.functionCoverage + 0.2 * (100 - x.corruption) + 4, 0, 100);

  // Delivery quality per function depends on the department that owns it.
  const headOf = new Map(g.positions.map((p) => [p.id, p]));
  for (const f of FUNCTION_IDS) {
    const d = g.departments.find((q) => q.functions.includes(f));
    const base = 0.36 + 0.0062 * x.adminEfficiency;
    if (!d) { t.impl[f] = base * 0.62; continue; }
    const head = headOf.get(d.headPosition)?.holder;
    t.impl[f] = clamp(base * (0.96 + 0.0042 * ((head?.ability ?? 25) - 50)) * (1 - 0.035 * Math.max(0, d.functions.length - 4)), 0.2, 1.1);
  }

  // Opinion
  const s = v.social;
  const mood = 6 + 0.82 * s.happiness - 0.9 * Math.max(0, v.econ.inflation - 5) - 0.7 * Math.max(0, v.labour.unemploymentRate - 9) - 0.18 * x.corruption + 0.1 * (x.adminEfficiency - 55) + 0.1 * (x.participation - 40) - 0.2 * Math.max(0, v.fin.taxBurden - 15) + 0.1 * (x.competence - 50) + 5 + M['gov.approval'];
  x.approval = toward(x.approval, clamp(mood, 0, 100), 0.05);
  x.trust = toward(x.trust, clamp(14 + 0.24 * x.transparency + 0.24 * (100 - x.corruption) + 0.14 * x.courtEfficiency + 0.12 * x.participation + 0.14 * x.approval + M['gov.trust'], 0, 100), 0.025);
  x.legitimacy = clamp(0.42 * x.approval + 0.34 * x.trust + 0.24 * g.fidelity, 0, 100);
  x.unrest = toward(x.unrest, clamp(42 - 0.62 * x.approval + 0.35 * Math.max(0, s.povertyRate - 16) + 0.5 * Math.max(0, 55 - v.agri.foodSecurity) + 0.25 * Math.max(0, v.labour.unrest - 25) + 0.4 * (c.world.shocks.agitation ?? 0) + M['gov.unrest'], 0, 100), 0.06);
  x.stability = toward(x.stability, clamp(34 + 0.46 * x.legitimacy + 0.14 * x.approval - 0.42 * x.unrest - 0.5 * Math.max(0, s.gini - 36) + 0.05 * x.powerConcentration + 0.06 * x.security - 0.7 * g.continuity, 0, 100), 0.05);
  t.s.rights = mean(Object.values(k.rights)) - (g.emergency ? 15 : 0);
  return c;
}

export function stepSafety(c) {
  const { t, v, u } = c; const x = v.gov; const l = v.labour; const M = t.mod;
  x.safetySpend = t.spend.safety; x.adminSpend = t.spend.admin; x.defenceProgramme = t.spend.defence;
  const posts = clamp(0.55 + 0.45 * safeDiv(t.cap.policePosts ?? 0, Math.max(1, l.police), 1), 0.55, 1);
  x.policeCoverage = clamp(((l.police * x.residentsPerOfficer) / Math.max(1, v.pop.total)) * 100 * posts * (0.88 + 0.24 * saturate(t.eff.safety, 4200)) * (1 + M['safety.police']), 0, 200);
  const drive = 0.034 * (l.unemploymentRate - 9) + 0.022 * (v.social.gini - 36) + 0.014 * (v.social.povertyRate - 18) - 0.0052 * (Math.min(150, x.policeCoverage) - 80) - 0.0045 * (x.courtEfficiency - 55) - 0.007 * (v.social.cohesion - 55) + 0.004 * v.disaster.threat + 0.0016 * v.intl.externalThreat;
  x.crimeRate = toward(x.crimeRate, clamp(32 * Math.exp(drive) * (1 + M['safety.crime']), 3, 400), 0.05);
  x.crimes = poisson((x.crimeRate / 1000) * (v.pop.total / 365), u('crimes'));
  x.clearance = clamp(18 + 0.24 * Math.min(130, x.policeCoverage) + 0.1 * x.trust + 8 * saturate(t.eff.safety, 5000), 2, 97);
  const crews = clamp(safeDiv(l.emergency, v.pop.total / 230), 0, 1.6);
  x.emergencyResponse = clamp(19 - 6.5 * crews + 0.07 * v.transport.congestion - 0.03 * (v.transport.roadCondition - 70) + (t.cap.firePosts ? 0 : 6), 3, 90);
  x.safety = toward(x.safety, clamp(96 - 0.72 * x.crimeRate - 0.55 * Math.max(0, x.emergencyResponse - 6) + 0.05 * x.trust, 0, 100), 0.08);

  // Defence: people, training, logistics and a base each have diminishing returns.
  const n = l.military;
  x.defenceTraining = toward(x.defenceTraining, n > 0 ? 88 * saturate(t.eff.defence, 260 * Math.max(4, n)) : 0, 0.025);
  x.defenceLogistics = toward(x.defenceLogistics, n > 0 ? clamp(52 * saturate(t.eff.defence, 9000) + 0.22 * v.trade.logisticsIndex + ((t.cap.barracks ?? 0) > 0 ? 22 : 0), 0, 100) : 0, 0.03);
  x.defenceMorale = toward(x.defenceMorale, clamp(24 + 0.4 * x.approval + 26 * (l.publicWageMultiplier - 0.6), 0, 100), 0.04);
  const size = 1 - Math.exp(-n / 26);
  x.defenceReadiness = n > 0 ? clamp(100 * size * (0.25 + 0.3 * (x.defenceTraining / 100) + 0.25 * (x.defenceLogistics / 100) + 0.2 * (x.defenceMorale / 100)), 0, 100) : 0;
  x.security = toward(x.security, clamp(20 + 0.46 * x.defenceReadiness + 0.2 * v.intl.alliances + 0.14 * Math.min(120, x.policeCoverage) + 0.1 * v.intl.relations + 6, 0, 100), 0.06);
  x.defenceSpend = n * 740 * (l.wageIndex / 100) * l.publicWageMultiplier + x.defenceProgramme;
  return c;
}
