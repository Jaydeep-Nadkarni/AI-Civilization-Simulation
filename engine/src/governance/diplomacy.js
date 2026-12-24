import { clamp, toward, round } from '../core/util.js';
import { transfer } from '../core/ledger.js';
import { cleanText } from './founding.js';

// Relations between the towns. Everything here is optional, public and mediated: a town learns only
// published facts about another, and no message can change another town's state without its consent.

export const TREATIES = {
  trade: { name: 'Trade agreement', effect: 'More exports and cheaper imports for both', mods: { 'trade.export': 0.055, 'trade.importCost': -0.022 }, access: 9 },
  technology: { name: 'Technology partnership', effect: 'Faster technology spillover for both', mods: { 'tech.research': 0.07 }, tech: 1 },
  defence: { name: 'Defence pact', effect: 'More security for both; each can count on the other', mods: {}, alliance: 26 },
  immigration: { name: 'Free movement agreement', effect: 'Easier skilled migration for both', mods: { 'migration.skilled': 0.12, 'migration.attraction': 2 } },
  environment: { name: 'Environmental compact', effect: 'Shared standards; lower emissions, small compliance cost', mods: { 'env.emissions': -0.05, 'ind.productivity': -0.005 } },
  non_aggression: { name: 'Non-aggression agreement', effect: 'Steadier relations and slightly better security', mods: {}, alliance: 7 },
  resource: { name: 'Resource supply contract', effect: 'One side ships food daily at an agreed price', mods: {}, terms: ['kg_per_day', 'price_per_kg', 'seller'] },
  investment: { name: 'Investment agreement', effect: 'One side lends capital and receives fixed repayments', mods: {}, terms: ['amount', 'rate_pct', 'investor'] },
};
export const TREATY_TYPES = Object.keys(TREATIES);
export const pairKey = (a, b) => [a, b].sort().join('|');

export function createDiplomacy(ids, enabled) {
  const relations = {};
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) relations[pairKey(ids[i], ids[j])] = 50;
  return { enabled, relations, treaties: [], proposals: [], sanctions: [], disputes: [], seq: 1, log: [] };
}

const other = (x, id) => (x.a === id ? x.b : x.a);
const nudge = (D, a, b, n) => { const k = pairKey(a, b); D.relations[k] = clamp(D.relations[k] + n, 0, 100); };
const note = (D, day, kind, a, b, text) => { D.log.push({ day, kind, a, b, text }); if (D.log.length > 400) D.log.shift(); };

/** Facts any town may know about another. */
export function publicProfile(t) {
  const v = t.v;
  return { id: t.id, name: t.name, population: v.pop.total, gdp_per_capita: Math.round(v.econ.gdpPerCapita), government: t.gov.constitution.governmentType, leader: t.gov.positions.find((p) => p.role === 'leader')?.holder?.name ?? null, military: v.labour.military > 0, reputation: Math.round(v.intl.reputation) };
}

export function propose(sim, from, to, type, terms, text, day, decision) {
  const D = sim.diplomacy;
  const p = { id: `N${D.seq++}`, from, to, type, terms, text: cleanText(text, 240), day, expires: day + 14, status: 'open', decision };
  D.proposals.push(p); note(D, day, 'proposal', from, to, `${TREATIES[type].name} proposed`);
  return p;
}

export function respond(sim, townId, id, accept, day, decision) {
  const D = sim.diplomacy; const p = D.proposals.find((x) => x.id === id && x.status === 'open' && x.to === townId);
  if (!p) return null;
  p.status = accept ? 'accepted' : 'declined'; p.answered = day;
  if (!accept) { nudge(D, p.from, p.to, -2); note(D, day, 'declined', p.to, p.from, `${TREATIES[p.type].name} declined`); return p; }
  const treaty = { id: `T${D.seq++}`, type: p.type, a: p.from, b: p.to, terms: p.terms, since: day, until: day + (p.terms.days ?? 180), status: 'active', decisions: [p.decision, decision], paid: 0 };
  D.treaties.push(treaty); nudge(D, p.from, p.to, 7); note(D, day, 'treaty', p.from, p.to, `${TREATIES[p.type].name} signed`);
  if (p.type === 'investment') {
    const lender = sim.towns[p.terms.investor]; const borrower = sim.towns[p.terms.investor === p.from ? p.to : p.from];
    const got = transfer(lender.ledger, 'treasury', 'external', p.terms.amount, 'treaty_payment', treaty.id, 'foreign');
    transfer(borrower.ledger, 'external', 'treasury', got, 'treaty_income', treaty.id);
    lender.s.interTown -= got; borrower.s.interTown += got; treaty.outstanding = got; treaty.daily = got / (p.terms.days ?? 180) + (got * p.terms.rate_pct) / 100 / 365;
  }
  return p;
}

export function sendAid(sim, from, to, amount, day) {
  const paid = transfer(sim.towns[from].ledger, 'treasury', 'external', amount, 'treaty_payment', 'aid', 'foreign');
  transfer(sim.towns[to].ledger, 'external', 'treasury', paid, 'treaty_income', 'aid');
  sim.towns[from].s.interTown -= paid; sim.towns[to].s.interTown += paid;
  nudge(sim.diplomacy, from, to, clamp(paid / 60000, 1, 14)); sim.towns[from].s.repute += clamp(paid / 120000, 0.5, 8);
  note(sim.diplomacy, day, 'aid', from, to, `Aid of INR ${Math.round(paid).toLocaleString('en-IN')} sent`);
  return paid;
}
export function setSanction(sim, from, to, on, reason, day) {
  const D = sim.diplomacy; const at = D.sanctions.findIndex((s) => s.from === from && s.to === to);
  if (on && at < 0) {
    D.sanctions.push({ from, to, since: day, reason: cleanText(reason, 200) }); nudge(D, from, to, -18);
    for (const x of D.treaties) if (x.status === 'active' && pairKey(x.a, x.b) === pairKey(from, to) && x.type === 'trade') endTreaty(sim, x, day, 'suspended', from);
  } else if (!on && at >= 0) { D.sanctions.splice(at, 1); nudge(D, from, to, 6); } else return false;
  note(D, day, on ? 'sanction' : 'sanction_lifted', from, to, on ? 'Sanctions imposed' : 'Sanctions lifted');
  return true;
}
export function raiseDispute(sim, from, to, subject, day) {
  const D = sim.diplomacy; const x = { id: `Q${D.seq++}`, from, to, subject: cleanText(subject, 200), since: day, status: 'open', closes: day + 30 };
  D.disputes.push(x); nudge(D, from, to, -6); note(D, day, 'dispute', from, to, x.subject);
  return x;
}
export function endTreaty(sim, treaty, day, status, by = null) {
  treaty.status = status; treaty.ended = day;
  if (by) { nudge(sim.diplomacy, treaty.a, treaty.b, -10); sim.towns[by].s.repute -= 9; }
  note(sim.diplomacy, day, 'treaty_end', treaty.a, treaty.b, `${TREATIES[treaty.type].name} ${status}`);
}

/** Daily settlement of contracts between towns. Payments leave one ledger and enter another. */
export function stepDiplomacy(sim, day) {
  const D = sim.diplomacy;
  for (const p of D.proposals) if (p.status === 'open' && day > p.expires) p.status = 'lapsed';
  if (D.proposals.length > 120) D.proposals.splice(0, D.proposals.length - 120);
  for (const x of D.treaties) {
    if (x.status !== 'active') continue;
    if (x.type === 'resource') {
      const seller = sim.towns[x.terms.seller]; const buyer = sim.towns[x.terms.seller === x.a ? x.b : x.a];
      const free = Math.max(0, seller.v.agri.foodStock - seller.v.agri.foodNeed * 6);
      const qty = Math.min(x.terms.kg_per_day, free);
      const paid = transfer(buyer.ledger, 'treasury', 'external', qty * x.terms.price_per_kg, 'treaty_payment', x.id, 'foreign');
      const kg = paid / Math.max(0.01, x.terms.price_per_kg);
      transfer(seller.ledger, 'external', 'treasury', paid, 'treaty_income', x.id);
      seller.v.agri.foodStock -= kg; buyer.v.agri.foodStock += kg;
      buyer.s.interTown -= paid; seller.s.interTown += paid; x.paid += paid;
      if (kg < x.terms.kg_per_day * 0.5) { x.missed = (x.missed ?? 0) + 1; if (x.missed > 10) { endTreaty(sim, x, day, 'breached', (qty < x.terms.kg_per_day * 0.5 ? seller : buyer).id); continue; } }
    } else if (x.type === 'investment' && x.outstanding > 0) {
      const lender = sim.towns[x.terms.investor]; const borrower = sim.towns[other(x, x.terms.investor)];
      const paid = transfer(borrower.ledger, 'treasury', 'external', x.daily, 'treaty_payment', x.id, 'foreign');
      transfer(lender.ledger, 'external', 'treasury', paid, 'treaty_income', x.id);
      borrower.s.interTown -= paid; lender.s.interTown += paid; x.paid += paid;
      if (paid < x.daily * 0.9) { x.missed = (x.missed ?? 0) + 1; if (x.missed > 10) { endTreaty(sim, x, day, 'breached', borrower.id); continue; } }
    }
    if (day >= x.until) endTreaty(sim, x, day, 'expired');
    else nudge(D, x.a, x.b, 0.03);
  }
  for (const q of D.disputes) if (q.status === 'open' && day >= q.closes) { q.status = 'settled'; note(D, day, 'dispute_settled', q.from, q.to, q.subject); }
  for (const k in D.relations) D.relations[k] = toward(D.relations[k], 50, 0.0015);
}

/** Turn agreements into a town's own parameters. */
export function applyDiplomacy(sim, t, add) {
  const D = sim.diplomacy; const x = t.v.intl; const ids = Object.keys(sim.towns).filter((id) => id !== t.id);
  const mine = D.treaties.filter((q) => q.status === 'active' && (q.a === t.id || q.b === t.id));
  let access = 100; let alliance = 0; let tech = 0;
  const reach = 0.75 + 0.35 * (1 - Math.exp(-(t.eff.intl ?? 0) / 3000));
  for (const q of mine) {
    const def = TREATIES[q.type]; const k = reach * (0.6 + 0.008 * D.relations[pairKey(q.a, q.b)]);
    for (const m in def.mods) add(m, def.mods[m] * k);
    access += (def.access ?? 0) * k;
    if (def.tech) tech += k;
    if (def.alliance) alliance += def.alliance * (q.type === 'defence' ? 0.45 + 0.55 * (sim.towns[other(q, t.id)].v.gov.defenceReadiness / 40) : 1);
  }
  const against = D.sanctions.filter((s) => s.to === t.id).length; const own = D.sanctions.filter((s) => s.from === t.id).length;
  access -= against * 11 + own * 5;
  t.s.techPartners = tech;
  x.treaties = mine.length; x.sanctions = against; x.alliances = clamp(alliance, 0, 100);
  x.tradeAccess = toward(x.tradeAccess, clamp(access, 20, 200), 0.1);
  x.relations = ids.length ? round(ids.reduce((s, id) => s + D.relations[pairKey(id, t.id)], 0) / ids.length, 3) : 50;
  x.reputation = toward(x.reputation, clamp(38 + 0.24 * x.relations + 2 * mine.length - 6 * own + 0.08 * (t.v.gov.stability - 50) + t.s.repute, 0, 100), 0.03);
  t.s.repute *= 0.995;
}
