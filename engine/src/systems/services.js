import { clamp, saturate, toward, safeDiv, mean } from '../core/util.js';
import { poisson } from '../core/rng.js';
import { CATALOGUE, STATUS } from '../world/catalogue.js';

const ESSENTIAL = new Set(['health', 'energy', 'water']);

export function stepHealth(c) {
  const { t, v, u, world } = c;
  const h = v.health; const cap = t.cap; const p = v.pop;
  h.programmeSpend = t.spend.health;
  const preventive = t.eff.health * (h.preventiveShare / 100);
  const clinical = t.eff.health - preventive;
  h.prevention = toward(h.prevention, clamp(22 + 58 * saturate(preventive, 4200) + 0.08 * v.edu.literacy - 4, 0, 100), 0.03);

  // Staff limits what the buildings can deliver.
  h.beds = Math.round((cap.beds ?? 0) * (1 + t.mod['health.access']));
  const canTreat = Math.min(v.labour.doctors * h.patientsPerDoctor, v.labour.nurses * h.patientsPerNurse);
  h.staffing = clamp(safeDiv(canTreat, h.beds) * 100, 0, 150);
  h.injuries = poisson(p.total * 0.0007 * (1 + (60 - v.labour.safety) / 120) + v.transport.accidents * 0.8 + v.gov.crimes * 0.25, u('injuries')) + (t.s.disasterInjuries ?? 0);
  t.s.disasterInjuries = 0;
  h.patients = p.total * h.baselineSickness * (1 + (60 - h.wellness) / 90) + h.infected * 0.22 + h.injuries;
  const effective = Math.min(h.beds, canTreat) * (0.7 + 0.3 * clamp(h.medicineStock / 10, 0, 1)) * (0.6 + 0.4 * t.s.publicPower);
  h.utilisation = Math.min(400, safeDiv(h.patients, effective, 4) * 100);
  h.access = clamp(safeDiv(effective, h.patients, 1), 0, 1) * 100;
  h.untreated = Math.round(h.patients * (1 - h.access / 100));
  const deliveries = (clinical / Math.max(6, h.patients)) / 62 * (1 - 0.7 * (v.intl.supplyDisruption / 100));
  h.medicineStock = clamp(h.medicineStock + deliveries - 1, 0, 120);
  h.quality = toward(h.quality, clamp(16 + 30 * saturate(clinical, 6500) + 12 * clamp(h.medicineStock / 20, 0, 1) + 0.24 * v.tech.level + 0.08 * v.infra.condition + t.mod['health.quality'], 0, 100), 0.03);

  // Compartment model. Outside pressure seeds cases; sanitation, prevention and crowding shape spread.
  const pressure = v.intl.diseasePressure;
  h.transmission = h.baseTransmission * (1 + pressure / 55) * Math.exp((52 - v.water.sanitation) / 70) * Math.exp((35 - h.prevention) / 85) * (1 + v.housing.crowding / 160) * (1 + t.mod['health.transmission']);
  const N = Math.max(1, p.total);
  h.reproduction = h.transmission * h.recoveryDays * (h.susceptible / N);
  const seeds = poisson((pressure / 100) * 0.9 * (N / 1000), u('seed-cases'));
  const infections = Math.min(h.susceptible, poisson((h.transmission * h.susceptible * h.infected) / N, u('infections')) + seeds);
  const recoveries = Math.min(h.infected, poisson(h.infected / h.recoveryDays, u('recoveries')));
  h.vaccination = 0.01 + 1.1 * saturate(preventive, 16000);
  const immunised = Math.min(h.susceptible - infections, poisson((h.susceptible * h.vaccination) / 100, u('immunised')));
  const waning = Math.min(h.immune, poisson(h.immune / 540, u('waning')));
  h.infected += infections - recoveries;
  h.immune += recoveries + immunised - waning;
  h.susceptible = Math.max(0, N - h.infected - h.immune);
  if (h.infected + h.immune > N) h.immune = Math.max(0, N - h.infected);

  h.wellness = toward(h.wellness, clamp(9 + 0.2 * v.agri.foodSecurity + 0.12 * v.water.quality + 0.12 * v.env.airQuality + 0.16 * h.access + 0.08 * h.prevention + 0.08 * h.mentalHealth - 160 * (h.infected / N), 0, 100), 0.05);
  h.mentalHealth = toward(h.mentalHealth, clamp(76 - 0.8 * v.labour.unemploymentRate - 0.2 * v.housing.crowding - 0.1 * v.gov.crimeRate - 0.12 * v.disaster.threat + 0.06 * v.env.greenSpace, 0, 100), 0.03);
  const goal = 0.32 * h.access + 0.1 * Math.min(100, h.staffing) + 0.27 * h.quality + 0.21 * h.wellness + 0.1 * h.prevention;
  h.index = toward(h.index, clamp(goal, 0, 100), 0.05);
  v.labour.sickLeave = clamp(1.4 + (60 - h.wellness) * 0.035 + (h.infected / N) * 78 * (0.6 + 0.4 * (1 - h.access / 100)) + (60 - v.labour.safety) * 0.01, 0.4, 80);
  void world;
  return c;
}

export function stepEducation(c) {
  const { t, v } = c;
  const e = v.edu; const cap = t.cap; const p = v.pop; const l = v.labour;
  e.programmeSpend = t.spend.edu;
  e.capacity = Math.round(cap.pupils ?? 0);
  const willing = clamp(66 + 0.2 * e.tuitionSupport - 0.35 * v.social.povertyRate + 0.12 * e.quality + 8 + t.mod['edu.enrolment'], 20, 100) / 100;
  const teacherLimit = l.teachers * e.targetPupilRatio * 1.7;
  const target = Math.min(p.age6to17 * willing, e.capacity * 1.12, teacherLimit);
  e.pupils = Math.round(toward(e.pupils || Math.min(target, e.capacity), target, 0.05));
  e.enrolment = clamp(safeDiv(e.pupils, p.age6to17, 0) * 100, 0, 100);
  e.pupilTeacherRatio = safeDiv(e.pupils, l.teachers, 99);
  e.teacherGap = clamp((1 - safeDiv(l.teachers, Math.max(1, e.pupils / e.targetPupilRatio))) * 100, 0, 100);
  e.digitalAccess = toward(e.digitalAccess, clamp(0.6 * v.tech.digitalisation + 30 * saturate(t.eff.edu, 12000), 0, 100), 0.02);
  e.childcare = toward(e.childcare, clamp(12 + 58 * saturate(t.eff.edu, 11000) + 0.08 * e.enrolment, 0, 100), 0.02);
  const schools = t.buildings.filter((b) => b.status === STATUS.OPERATIONAL && (b.type === 'school' || b.type === 'university'));
  e.schoolCondition = mean(schools.map((b) => b.condition));
  const crowd = e.capacity > 0 ? Math.max(0, e.pupils / e.capacity - 1) : 1;
  e.quality = toward(e.quality, clamp(30 + 30 * saturate(t.eff.edu, 6000) + 14 * clamp(1.6 - e.pupilTeacherRatio / e.targetPupilRatio, -1, 1) + 0.1 * e.digitalAccess + 0.1 * e.schoolCondition - 60 * crowd + t.mod['edu.quality'], 0, 100), 0.02);
  e.dropout = clamp(11 - 0.08 * e.quality + 0.16 * v.social.povertyRate - 0.03 * e.tuitionSupport, 0.5, 60);

  e.universityCapacity = Math.round(cap.students ?? 0);
  const uniStaff = clamp(safeDiv(l.teachers - e.pupils / 34, e.universityCapacity / 14, 0), 0, 1);
  e.students = Math.round(toward(e.students, Math.min(e.universityCapacity * uniStaff, p.age18to34 * 0.3), 0.04));
  const trainees = Math.min(l.trainingPlaces, l.unemployed + 8) * clamp(0.4 + 0.6 * saturate(t.eff.labour + t.eff.edu * 0.2, 3500), 0, 1);
  e.adultLearning = safeDiv(trainees, l.force) * 100;
  e.graduates = (e.students / e.degreeDays + trainees / e.trainingDays) * (0.55 + 0.9 * (e.quality / 100));
  // Skill share: graduates raise it, arrivals dilute or enrich it, retirement wears it down slightly.
  const arrivals = v.pop.immigrants * 0.6;
  const skillIn = clamp(24 * (1 + t.mod['migration.skilled'] * 1.8), 0, 90);
  l.skilledShare += safeDiv(e.graduates * 100, l.force) - l.skilledShare * 0.00004 + safeDiv(arrivals * (skillIn - l.skilledShare), l.force);
  e.literacy = toward(e.literacy, clamp(52 + 0.32 * e.enrolment + 0.22 * e.quality + e.adultLearning, 0, 99), 0.0022);
  e.attainment = clamp(e.attainment + ((e.enrolment - 70) / 100 + e.students / Math.max(1, p.total)) * 0.0016, 0, 20);
  e.researchCapacity = clamp((cap.research ?? 0) * (0.4 + 0.6 * uniStaff) + 4.2 * Math.sqrt(l.scientists) + 0.12 * l.skilledShare + 0.06 * e.students, 0, 100);
  const goal = 0.36 * e.enrolment + 0.3 * e.quality + 0.16 * e.literacy + 0.12 * Math.min(100, l.skilledShare * 1.8) + 6 * clamp(e.students / 60, 0, 1);
  e.index = toward(e.index, clamp(goal, 0, 100), 0.04);
  return c;
}

export function stepEnvironment(c) {
  const { t, v } = c;
  const n = v.env; const cap = t.cap;
  n.programmeSpend = t.spend.env;
  const strict = n.regulation / 100;
  const clean = (1 - 0.55 * Math.pow(strict, 0.8)) * (1 + t.mod['env.emissions']) * (1.12 - 0.003 * v.tech.level);
  const running = clamp(v.ind.utilisation / 80, 0, 1.4);
  n.emissionsIndustry = (cap.pollution ?? 0) * 0.043 * running * clean;
  n.emissionsEnergy = (v.energy.thermalOutput / 8000) * 0.105 * (1 - 0.3 * strict);
  n.emissionsTransport = (v.transport.trips / 700) * 0.046 * (1 - 0.25 * strict);
  n.waste = (v.pop.total * n.wastePerPerson + v.ind.output * 0.5 + v.trade.jobs * 0.5) * (1 + t.mod['env.waste']) * (1 - 0.12 * strict);
  n.recycling = toward(n.recycling, clamp((cap.recycling ?? 0) + 22 * saturate(t.eff.env, 9000) + 10 * strict, 0, 85), 0.03);
  n.wasteCapacity = cap.waste ?? 0;
  n.wasteTreated = clamp(safeDiv(n.wasteCapacity, n.waste, 1) * 100 * 0.9 + n.recycling * 0.25, 0, 100);
  n.wasteUntreated = n.waste * (1 - n.wasteTreated / 100);
  const inflow = n.emissionsIndustry + n.emissionsEnergy + n.emissionsTransport + n.wasteUntreated * 0.00022;
  const cleaning = 0.12 * saturate(t.eff.env, 11000) + (v.env.rainfall > 3 ? 0.03 : 0) + n.forestCover * 0.0012;
  n.pollution = clamp(n.pollution * (1 - n.pollutionDecay) + inflow - cleaning, 0, 100);
  n.airQuality = clamp(100 - 1.12 * n.pollution, 0, 100);
  n.carbon = v.energy.thermalOutput * n.carbonPerKwh + v.ind.output * 3.1 * (1 - 0.3 * strict) + v.transport.trips * 0.9;
  n.cumCarbon += n.carbon / 1000;
  const forestTiles = t.map.forestTiles + (cap.trees ?? 0) + t.s.forestGrowth;
  t.s.forestGrowth = clamp(t.s.forestGrowth + 0.05 * saturate(t.eff.env, 8000) * (1 + t.mod['env.forest']) - 0.02 * (1 - strict), -200, 400);
  n.forestCover = clamp((forestTiles / 4096) * 100, 0, 100);
  n.biodiversity = toward(n.biodiversity, clamp(26 + 1.5 * n.forestCover + 0.24 * (100 - n.pollution) - 0.0009 * v.infra.landDeveloped * 2, 0, 100), 0.008);
  n.greenSpace = clamp((safeDiv(cap.green ?? 0, v.pop.total / 1000) * 100) / 46, 0, 100);
  n.depletion = clamp(0.4 * (100 - v.water.groundwater) + 0.35 * (100 - v.agri.soilHealth) + 0.25 * (100 - Math.min(100, n.forestCover * 4)), 0, 100);
  n.complianceCost = 0.055 * v.econ.gvaIndustry * Math.pow(strict, 1.6) * 2 * (1 + t.mod['env.compliance']);
  const goal = 0.28 * n.airQuality + 0.12 * Math.min(100, n.forestCover * 3.6) + 0.12 * v.agri.soilHealth + 0.14 * n.wasteTreated + 0.14 * v.water.sustainability + 0.1 * n.biodiversity + 0.1 * Math.min(100, v.energy.renewableShare * 1.5);
  n.index = toward(n.index, clamp(goal, 0, 100), 0.06);
  return c;
}

export function stepHousing(c) {
  const { t, v } = c;
  const h = v.housing; const cap = t.cap;
  h.programmeSpend = t.spend.housing;
  h.units = Math.round(cap.homes * (1 + t.mod['housing.density'] * 0.1));
  h.publicUnits = cap.homesPublic;
  h.unitsBuilding = cap.homesBuilding;
  h.occupied = Math.min(h.units, v.pop.households);
  h.vacant = h.units - h.occupied;
  h.vacancyRate = safeDiv(h.vacant, h.units) * 100;
  h.homeless = Math.max(0, v.pop.households - h.units);
  h.demandPressure = safeDiv(v.pop.households, h.units, 2);
  v.pop.displaced = Math.round(Math.min(h.homeless, cap.homesDamaged) * v.pop.householdSize);
  h.crowding = toward(h.crowding, clamp(4 + Math.max(0, 5 - h.vacancyRate) * 1.4 + safeDiv(h.homeless, v.pop.households) * 230 - 3 * saturate(t.eff.housing, 6000), 0, 100), 0.08);
  h.propertyValue = cap.propertyValue * (h.priceIndex / 100);
  h.quality = toward(h.quality, clamp(24 + 0.14 * v.water.coverage + 0.12 * v.energy.coverage + 18 * saturate(t.eff.housing, 5200) + 0.12 * v.infra.condition + t.mod['disaster.building'] * 0.1, 0, 100), 0.03);
  const perHome = v.econ.disposableIncome / Math.max(1, v.pop.households);
  h.affordability = safeDiv(h.rent * (1 - h.rentSupport / 100), perHome) * 100;
  v.econ.gvaHousing = h.occupied * h.rent * (0.8 + 0.0033 * h.quality);
  return c;
}

export function stepTransport(c) {
  const { t, v } = c;
  const r = v.transport; const cap = t.cap;
  r.programmeSpend = t.spend.transport;
  r.roadLength = t.publicRoads * 0.02;
  r.jobs = cap.jobs.transport;
  r.bridges = Math.round(cap.bridge ?? 0);
  r.railAccess = cap.rail ? clamp(cap.rail + 20, 0, 100) : 0;
  r.transitCoverage = toward(r.transitCoverage, clamp((cap.transit ?? 0) * 0.62 + 22 * saturate(t.eff.transport, 9000) + 0.1 * r.fareSupport, 0, 100), 0.04);
  r.trips = v.pop.total * r.tripsPerPerson * (1 - 0.0035 * r.transitCoverage) * (0.55 + 0.45 * safeDiv(v.labour.employed, v.pop.total * 0.41, 1)) + r.freightMoved * 7;
  const capacity = Math.max(1, r.roadLength * r.capacityPerKm * (0.45 + 0.0075 * r.roadCondition)) * (1 + 0.05 * r.bridges);
  r.congestion = toward(r.congestion, clamp(100 * Math.pow(r.trips / capacity, 1.6) * 0.62, 0, 100), 0.15);
  r.commute = 11 + 0.26 * r.congestion;
  r.roadCondition = clamp(r.roadCondition - r.roadWear * (0.6 + 0.4 * (r.trips / 650)) * (1 + Math.max(0, v.env.rainfall - 8) / 30) + 0.1 * saturate(t.eff.transport, 3400) * ((100 - r.roadCondition) / 30), 5, 100);
  r.roadIndex = clamp(0.5 * r.roadCondition + 0.5 * clamp(100 * safeDiv(r.roadLength, v.pop.total / 1000 * 9.2), 0, 100) - 0.15 * Math.max(0, r.congestion - 40), 0, 100);
  t.s.freightFull = 4 + (cap.freight ?? 0) * 1.15;
  const staff = clamp(safeDiv(v.labour.transport, Math.max(1, r.jobs), 0), 0, 1);
  r.freightCapacity = t.s.freightFull * Math.pow(staff, 0.7) * (0.6 + 0.0055 * r.roadCondition) * (1 - 0.4 * (r.congestion / 100));
  r.freightDemand = v.ind.output * 0.035 + (v.agri.foodConsumed + v.agri.foodImports + v.agri.foodExports) * 0.0022 + v.infra.workDone * 0.00004 + v.trade.goodsImports * 0.00006;
  r.freightMoved = Math.min(r.freightCapacity, r.freightDemand);
  const flow = clamp(safeDiv(r.freightCapacity, Math.max(0.1, r.freightDemand), 1.6), 0, 1.6);
  v.trade.logisticsIndex = toward(v.trade.logisticsIndex, clamp(24 * flow + 0.34 * r.roadIndex + 0.12 * r.railAccess + 7 - 0.42 * v.intl.supplyDisruption + 0.04 * v.tech.digitalisation, 2, 100), 0.1);
  r.accidents = (r.trips / 1000) * 0.12 * Math.exp((70 - r.roadCondition) / 60) * (1 + r.congestion / 120);
  r.fuelUse = r.trips * 5.2 * (v.intl.worldFuel / 100);
  const linked = t.buildings.length;
  r.connectivity = linked ? 100 : 0;
  v.econ.gvaTransport = r.freightMoved * 980 * (v.trade.servicePrice / 100) + r.trips * 11 - r.fuelUse * 0.35;
  return c;
}

export function stepTechnology(c) {
  const { t, v, u, world, day, log } = c;
  const k = v.tech;
  k.programmeSpend = t.spend.tech;
  const usable = t.eff.tech * clamp(0.3 + v.edu.researchCapacity / 55, 0.3, 1.7) * (1 + t.mod['tech.research']);
  k.researchPipeline += usable;
  const matured = k.researchPipeline / k.researchLag;
  k.researchPipeline -= matured;
  k.frontier = Math.min(100, k.frontier + 0.012 + (world.shocks.frontier ?? 0) * 0.01);
  k.gap = Math.max(0, k.frontier - k.level);
  const closeness = clamp((k.frontier + 12 - k.knowledge) / 40, 0.05, 1);
  k.spillover = 0.004 * (v.trade.openness / 55) * clamp(k.gap / 30, 0, 1.6) * (1 + 0.35 * t.s.techPartners) * (1 + v.intl.techOpportunity / 90);
  k.researchOutput = (matured / 100000) * k.researchYield * closeness + k.spillover;
  k.knowledge = clamp(k.knowledge + k.researchOutput - 0.0015, 0, 100);
  k.digitalisation = toward(k.digitalisation, clamp(12 + 0.36 * k.level + 40 * saturate(t.eff.tech + t.eff.admin * 0.3, 15000) - 0.2 * (100 - v.energy.reliability), 0, 100), 0.012);
  k.cyberSecurity = toward(k.cyberSecurity, clamp(20 + 34 * saturate(t.eff.tech + t.eff.safety * 0.25, 9000) + 0.16 * v.gov.adminEfficiency + t.mod['tech.cyber'], 0, 100), 0.03);
  k.broadband = toward(k.broadband, clamp(0.55 * k.digitalisation + 0.45 * v.infra.index, 0, 100), 0.03);
  k.adoption = clamp(0.35 + 0.006 * v.edu.index + 0.006 * v.econ.businessConfidence + 0.004 * k.digitalisation, 0, 5);
  k.level = clamp(k.level + (k.knowledge - k.level) * (k.adoption / 100) - k.level * k.obsolescence, 0, 100);
  k.talent = clamp(9 * Math.sqrt(v.labour.scientists) + 0.7 * v.labour.skilledShare + 0.1 * v.edu.students, 0, 100);
  k.innovation = toward(k.innovation, clamp(0.3 * v.edu.researchCapacity + 0.2 * v.econ.businessConfidence + 0.25 * k.talent + 24 * saturate(t.eff.tech, 9000), 0, 100), 0.03);
  k.intensity = safeDiv(k.programmeSpend, v.econ.gdpDaily) * 100;
  const found = poisson(k.researchOutput * 0.22 * (0.5 + k.innovation / 100), u('innovation'));
  if (found) { k.patents += found; k.knowledge = Math.min(100, k.knowledge + 0.12 * found); log('technology', 'Local researchers register an innovation', { total: k.patents }, 1); }
  void day;
  return c;
}

export function stepInfrastructure(c) {
  const { t, v } = c;
  const n = v.infra; const cap = t.cap; const g = v.gov;
  n.programmeSpend = t.spend.infra;
  n.maintenanceSpend = n.maintenanceNeed * t.s.upkeepRatio + n.programmeSpend;
  n.backlog = Math.max(0, n.backlog + n.maintenanceNeed * (1 - t.s.upkeepRatio) - n.programmeSpend * 0.4);
  const lift = 0.085 * saturate(t.eff.infra, 7500);
  const engineers = clamp(safeDiv(v.labour.engineers, 4 + cap.operational * 0.035, 1), 0.4, 1.1);
  for (const b of t.buildings) {
    // Standing order: after ten days without a decision, maintenance crews start on essential services.
    if (b.owner === 'public' && b.repairDue > 0 && !b.repairOrdered && ESSENTIAL.has(CATALOGUE[b.type].fn) && c.day - b.damagedDay >= 10 && n.programmeSpend > 0) { b.repairOrdered = 'public'; c.log('construction', `Standing order: ${CATALOGUE[b.type].name.toLowerCase()} repair begins`, { building: b.id }, 0); }
    if (b.status !== STATUS.OPERATIONAL) continue;
    const care = b.owner === 'public' ? t.s.upkeepRatio * engineers : 0.82 + 0.3 * clamp(v.econ.businessConfidence / 100, 0, 1);
    const wear = n.decayRate * (1 + Math.max(0, v.env.rainfall - 20) / 40);
    b.condition = clamp(b.condition - wear + wear * 0.93 * care + (b.owner === 'public' ? lift : 0.012) * ((100 - b.condition) / 22), 0, 100);
  }
  n.condition = cap.publicValue > 0 ? cap.publicCondition / cap.publicValue : 0;
  n.buildings = cap.operational; n.damaged = cap.damaged;
  n.landTotal = t.landTotal; n.landDeveloped = cap.land; n.landAvailable = Math.max(0, t.landTotal - cap.land);
  n.serviceCoverage = clamp(0.28 * Math.min(100, v.health.access) + 0.24 * clamp(safeDiv(v.edu.capacity, v.pop.age6to17) * 100, 0, 100) + 0.16 * Math.min(100, g.policeCoverage) + 0.16 * v.env.wasteTreated + 0.16 * v.transport.transitCoverage, 0, 100);
  const goal = 0.2 * clamp((n.condition - 40) * 1.65, 0, 100) + 0.2 * v.transport.roadIndex + 0.17 * v.energy.reliability * 0.65 + 0.05 * clamp(50 + v.energy.reserveMargin * 1.6, 0, 100) + 0.12 * v.water.coverage + 0.06 * v.tech.broadband + 0.2 * n.serviceCoverage;
  n.index = toward(n.index, clamp(goal, 0, 100), 0.06);
  return c;
}

export function stepDisaster(c) {
  const { t, v } = c;
  const d = v.disaster;
  d.programmeSpend = t.spend.disaster;
  d.earlyWarning = toward(d.earlyWarning, clamp(10 + 52 * saturate(t.eff.disaster, 5500) + 0.3 * v.tech.digitalisation, 0, 100), 0.03);
  d.floodDefence = toward(d.floodDefence, clamp(8 + 54 * saturate(t.eff.disaster, 8500) + 0.05 * v.water.sewageCapacity + 0.35 * v.env.forestCover, 0, 100), 0.02);
  d.communityReadiness = toward(d.communityReadiness, clamp(8 + 0.32 * v.social.cohesion + 34 * saturate(t.eff.disaster, 6000) + 0.08 * v.gov.participation, 0, 100), 0.03);
  d.stockpile = clamp(0.4 * Math.min(100, v.agri.foodCover * 3) + 0.3 * Math.min(100, v.health.medicineStock * 2.4) + 0.3 * Math.min(100, (v.energy.fuelStock / Math.max(1, v.energy.demand)) * 4), 0, 100);
  d.buildingResilience = clamp(0.45 * v.infra.condition + 6 + t.mod['disaster.building'], 0, 100);
  const responders = clamp(safeDiv(v.labour.emergency, v.pop.total / 230) * 100, 0, 100) * clamp(0.5 + (t.cap.firePosts ?? 0) / 18, 0.4, 1.2);
  d.preparedness = toward(d.preparedness, clamp(0.24 * d.earlyWarning + 0.2 * d.floodDefence + 0.18 * d.communityReadiness + 0.18 * d.stockpile + 0.2 * Math.min(100, responders) + t.mod['disaster.preparedness'], 0, 100), 0.04);
  d.responseCapacity = clamp(0.4 * d.preparedness + 0.35 * Math.min(100, responders) + 0.25 * v.transport.roadIndex, 0, 100);
  d.exposure = clamp(74 - 0.4 * d.floodDefence - 0.5 * v.env.forestCover + v.pop.density * 0.25, 0, 100);
  d.recovery = d.cumDamage > 0 ? clamp((1 - d.unrepaired / Math.max(1, d.cumDamage * d.repairPremium)) * 100, 0, 100) : 100;
  if (d.threat > 40) d.crisisDays += 1;
  return c;
}
