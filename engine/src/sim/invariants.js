import { ledgerSum } from '../core/ledger.js';
import { COHORTS } from '../systems/population.js';
import { PRIVATE_JOBS, PUBLIC_JOBS } from '../systems/labour.js';
import { enforceBounds } from '../registry/index.js';
import { STATUS } from '../world/catalogue.js';
import { sum } from '../core/util.js';

/**
 * Conditions that must hold at the end of every day. A violation is a bug in the engine, never a
 * policy outcome, so the simulation stops instead of continuing on corrupt state.
 */
export function checkTown(t, openingSum) {
  const { v } = t; const bad = [];
  const say = (ok, text) => { if (!ok) bad.push(`${t.id}: ${text}`); };
  bad.push(...enforceBounds(v).map((x) => `${t.id}: ${x}`));
  say(ledgerSum(t.ledger) === openingSum, `ledger total moved by ${ledgerSum(t.ledger) - openingSum} paise`);
  say(t.s.reconcile === 0, `treasury does not reconcile (${t.s.reconcile} paise)`);
  for (const a of ['treasury', 'households', 'firms']) say(t.ledger.bal[a] >= 0 && Number.isInteger(t.ledger.bal[a]), `${a} balance is ${t.ledger.bal[a]}`);
  const p = v.pop;
  for (const k of COHORTS) say(Number.isInteger(p[k]) && p[k] >= 0, `cohort ${k} is ${p[k]}`);
  say(sum(COHORTS.map((k) => p[k])) === p.total, 'cohorts do not sum to population');
  const l = v.labour; const jobs = sum([...PUBLIC_JOBS, ...PRIVATE_JOBS].map((j) => l[j])) + l.officials;
  say(jobs === l.employed, `occupations (${jobs}) do not sum to employed (${l.employed})`);
  say([...PUBLIC_JOBS, ...PRIVATE_JOBS].every((j) => Number.isInteger(l[j]) && l[j] >= 0), 'an occupation is negative or fractional');
  say(l.employed <= l.force, `employed ${l.employed} exceeds labour force ${l.force}`);
  say(Math.abs(v.health.susceptible + v.health.infected + v.health.immune - p.total) < 1e-6, 'health compartments do not sum to population');
  say(v.agri.foodStock >= 0 && v.ind.goodsStock >= 0 && v.water.reservoir >= 0 && v.energy.fuelStock >= 0, 'a physical stock is negative');
  say(v.energy.served <= v.energy.demand + 1e-6, 'more power served than demanded');
  say(t.loans.every((x) => x.outstanding >= 0), 'a loan balance is negative');
  const occupied = new Map(); for (const id of t.map.occ) if (id) occupied.set(id, (occupied.get(id) ?? 0) + 1);
  say(t.buildings.every((b) => occupied.get(b.id) === b.w * b.h) && occupied.size === t.buildings.length, 'map occupancy does not match buildings');
  say(t.buildings.every((b) => b.progress >= 0 && b.progress <= 1 && (b.status !== STATUS.OPERATIONAL || b.progress === 1)), 'a building is in service before it is finished');
  return bad;
}
export function checkSim(sim) {
  const total = Object.values(sim.towns).reduce((s, t) => s + Math.round(t.s.interTown * 100), 0);
  return Math.abs(total) <= 2 ? [] : [`payments between towns do not cancel (${total / 100})`];
}
