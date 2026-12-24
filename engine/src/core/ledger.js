// Double-entry accounting in integer paise. Every rupee that moves is one posting between two
// accounts, so the sum of all balances never changes and the treasury always reconciles.

export const ACCOUNTS = ['treasury', 'households', 'firms', 'external'];
const P = 100;
export const toPaise = (inr) => Math.round(inr * P);
export const toINR = (paise) => paise / P;

// How treasury postings are classified. Anything touching the treasury must appear here.
const REVENUE = {
  income_tax: 'revIncomeTax', business_tax: 'revBusinessTax', consumption_tax: 'revConsumptionTax', property_tax: 'revPropertyTax',
  tariff: 'revTariffs', utility_bill: 'revUtilities', fees: 'revFees', public_rent: 'revFees', grant: 'revGrants', treaty_income: 'revGrants',
};
const EXPENDITURE = {
  public_wages: 'expWages', facility_upkeep: 'expOperations', fuel: 'expOperations', food_reserve: 'expOperations',
  programme: 'expProgrammes', subsidy: 'expProgrammes', welfare: 'expProgrammes', treaty_payment: 'expProgrammes', election: 'expProgrammes',
  construction: 'expCapital', repair: 'expCapital', opportunity: 'expCapital', interest: 'expInterest', relief: 'expRelief', settlement: 'expRelief',
};
const FINANCING_IN = { loan: true };
const FINANCING_OUT = { loan_repayment: true };

export function createLedger(opening) {
  const bal = {};
  for (const a of ACCOUNTS) bal[a] = toPaise(opening[a] ?? 0);
  return { bal, entries: [], byFunction: {}, totals: {}, seq: 0 };
}

/**
 * Move money. Returns the amount actually moved, in INR.
 * Domestic accounts cannot be overdrawn: the posting is cut to the balance available.
 */
export function transfer(ledger, from, to, inr, category, ref = null, fn = null) {
  if (!(inr > 0)) return 0;
  if (!(from in ledger.bal) || !(to in ledger.bal)) throw new Error(`Unknown account ${from} -> ${to}`);
  if (from === 'treasury' && !(category in EXPENDITURE) && !(category in FINANCING_OUT)) throw new Error(`Unclassified treasury payment: ${category}`);
  if (to === 'treasury' && !(category in REVENUE) && !(category in FINANCING_IN)) throw new Error(`Unclassified treasury receipt: ${category}`);
  let paise = toPaise(inr);
  if (from !== 'external') paise = Math.min(paise, ledger.bal[from]);
  if (paise <= 0) return 0;
  ledger.bal[from] -= paise;
  ledger.bal[to] += paise;
  ledger.seq += 1;
  ledger.entries.push({ seq: ledger.seq, from, to, paise, category, ref, fn });
  ledger.totals[category] = (ledger.totals[category] ?? 0) + paise;
  if (fn && from === 'treasury') ledger.byFunction[fn] = (ledger.byFunction[fn] ?? 0) + paise;
  return paise / P;
}

/** Classify today's treasury postings into registry flows. */
export function summariseDay(ledger) {
  const out = {};
  for (const k of new Set([...Object.values(REVENUE), ...Object.values(EXPENDITURE)])) out[k] = 0;
  let revenue = 0; let expenditure = 0; let borrowed = 0; let repaid = 0;
  for (const e of ledger.entries) {
    if (e.to === 'treasury') {
      if (e.category in REVENUE) { out[REVENUE[e.category]] += e.paise; revenue += e.paise; } else borrowed += e.paise;
    } else if (e.from === 'treasury') {
      if (e.category in EXPENDITURE) { out[EXPENDITURE[e.category]] += e.paise; expenditure += e.paise; } else repaid += e.paise;
    }
  }
  for (const k of Object.keys(out)) out[k] /= P;
  return { flows: out, revenue: revenue / P, expenditure: expenditure / P, borrowed: borrowed / P, repaid: repaid / P, netPaise: revenue + borrowed - expenditure - repaid };
}

export const ledgerSum = (ledger) => ACCOUNTS.reduce((s, a) => s + ledger.bal[a], 0);
