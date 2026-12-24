import { BUDGETED, FUNCTION_IDS } from '../core/functions.js';
import { BUILDING_TYPES } from '../world/catalogue.js';
import { INSTRUMENT_IDS } from '../governance/instruments.js';
import { AMENDABLE } from '../governance/procedure.js';
import { TREATY_TYPES } from '../governance/diplomacy.js';
import { SELECTION_IDS } from '../governance/people.js';
import { COURT_TYPES } from '../governance/founding.js';
import { TAX_IDS, POLICY_IDS } from './levers.js';

// One definition per action. The validator enforces it and the model prompt is generated from it,
// so the documentation and the rules cannot drift apart.
const n = (min, max, o = {}) => ({ type: 'number', min, max, ...o });
const i = (min, max, o = {}) => ({ type: 'integer', min, max, ...o });
const e = (values, o = {}) => ({ type: 'enum', values, ...o });
const s = (max, o = {}) => ({ type: 'string', max, ...o });
const b = (o = {}) => ({ type: 'boolean', ...o });
const opt = { optional: true };
const BUDGET_IDS = BUDGETED.map((f) => f.id);
const JOBS = ['admin', 'police', 'military', 'emergency', 'teachers', 'doctors', 'nurses', 'engineers', 'scientists'];
const DISTRICTS = ['civic', 'market', 'north', 'west', 'works', 'fields'];
const A = (type, group, fields, help) => ({ type, group, fields, help });

const LIST = [
  // Money
  A('adjust_tax', 'finance', { tax: e(TAX_IDS), rate: n(0, 50) }, 'New rate in percent. Goes to whoever holds tax authority under the constitution.'),
  A('set_budget', 'finance', { function: e(BUDGET_IDS), per_day: n(0, 400000) }, 'Recurring programme budget, INR/day.'),
  A('allocate_budget', 'finance', { function: e(BUDGET_IDS), amount: n(10000, 50000000) }, 'One-off addition to one programme budget, spent over 30 days. Never needed to fund other actions: opportunities, buildings and staff pay for themselves.'),
  A('borrow', 'finance', { amount: n(100000, 100000000), term_days: i(60, 730) }, 'Loan at the current interest rate, repaid in full at the end.'),
  A('repay_debt', 'finance', { amount: n(10000, 1000000000) }, 'Pays the most expensive loan first.'),
  A('set_policy', 'policy', { policy: e(POLICY_IDS), value: n(0, 100000000) }, 'Sets a policy lever.'),
  // Works
  A('build', 'works', { building: e(BUILDING_TYPES.filter((x) => x !== 'road')), count: i(1, 6, { default: 1 }), district: e(DISTRICTS, opt), priority: i(1, 3, { default: 2 }) }, 'Public building project. Paid as work is done.'),
  A('build_road', 'works', { tiles: i(3, 60) }, 'Extends the street network; one tile is 20 m.'),
  A('repair', 'works', { target: e(['all', 'essential', 'housing', 'infrastructure', 'public'], { default: 'all' }), max_cost: n(10000, 100000000, opt) }, 'Orders repair of damaged or worn public buildings.'),
  A('demolish', 'works', { building_id: i(1, 100000) }, 'Clears a public building.'),
  A('cancel_project', 'works', { building_id: i(1, 100000) }, 'Stops an unfinished public project. Money already spent is lost.'),
  // People
  A('set_staffing', 'labour', { job: e(JOBS), count: i(0, 150) }, 'Target headcount. Hiring takes time and needs skills.'),
  A('set_public_wage', 'labour', { multiplier: n(0.6, 1.6) }, 'Public pay relative to standard.'),
  A('start_training', 'labour', { places: i(0, 80) }, 'Adult training places; graduates after about 120 days.'),
  // Events
  A('pursue_opportunity', 'events', { event_id: s(8) }, 'Pays the stated cost to take up an open opportunity.'),
  A('emergency_response', 'events', { crisis_id: s(8), amount: n(20000, 20000000) }, 'Relief money for a local crisis; lowers its severity.'),
  A('declare_emergency', 'governance', { days: i(1, 120), purpose: s(160) }, 'Emergency powers, if the constitution allows. Speeds administration; lowers rights and participation.'),
  A('end_emergency', 'governance', {}, 'Ends emergency powers.'),
  // Law and constitution
  A('propose_law', 'governance', { instrument: e(INSTRUMENT_IDS), name: s(80), description: s(240, opt), strength: n(0.1, 1, { default: 0.6 }), sunset_days: i(30, 730, opt) }, 'Starts your own legislative procedure.'),
  A('amend_law', 'governance', { law_id: s(10), strength: n(0.1, 1) }, 'Changes how strict a law is.'),
  A('repeal_law', 'governance', { law_id: s(10) }, 'Repeals a law.'),
  A('amend_constitution', 'governance', { provision: e(Object.keys(AMENDABLE)), value: { type: 'any' }, title: s(100) }, 'Starts your amendment procedure.'),
  // Organisation
  A('create_department', 'organisation', { name: s(60), functions: { type: 'list', of: e(FUNCTION_IDS), max: 21 }, head_title: s(50, opt), salary: n(300, 6000, { default: 1300 }), selection: e(SELECTION_IDS, { default: 'executive_appointment' }) }, 'Takes over the listed functions from other departments.'),
  A('modify_department', 'organisation', { department: s(60), new_name: s(60, opt), functions: { type: 'list', of: e(FUNCTION_IDS), max: 21, optional: true } }, 'Renames a department or changes its functions.'),
  A('merge_departments', 'organisation', { from: s(60), into: s(60) }, 'Merges the first into the second.'),
  A('dissolve_department', 'organisation', { department: s(60) }, 'Its functions are left without an owner until reassigned.'),
  A('create_position', 'organisation', { title: s(60), role: e(['deputy', 'advisor', 'oversight', 'regional', 'coordination', 'spokesperson']), reports_to: s(60, opt), salary: n(300, 6000, { default: 1100 }), selection: e(SELECTION_IDS, { default: 'executive_appointment' }) }, 'Creates and fills an office.'),
  A('abolish_position', 'organisation', { position: s(60) }, 'Removes an office.'),
  A('replace_official', 'organisation', { position: s(60) }, 'Dismisses the holder and selects another by the same method.'),
  A('create_court', 'organisation', { name: s(60), court_type: e(COURT_TYPES), judges: i(1, 9) }, 'Adds a court.'),
  A('set_judges', 'organisation', { court: s(60), judges: i(0, 9) }, 'Changes the number of judges; 0 closes the court.'),
  // Diplomacy
  A('propose_treaty', 'diplomacy', { to: s(20), treaty: e(TREATY_TYPES), days: i(30, 365, { default: 180 }), message: s(240, opt), kg_per_day: n(10, 2000, opt), price_per_kg: n(5, 200, opt), seller: s(20, opt), amount: n(100000, 20000000, opt), rate_pct: n(0, 25, opt), investor: s(20, opt) }, 'The other town decides whether to accept.'),
  A('respond_proposal', 'diplomacy', { proposal_id: s(10), accept: b() }, 'Answers a proposal sent to you.'),
  A('end_treaty', 'diplomacy', { treaty_id: s(10) }, 'Withdraws early; costs reputation.'),
  A('send_aid', 'diplomacy', { to: s(20), amount: n(10000, 20000000) }, 'Gift of money to another town.'),
  A('impose_sanction', 'diplomacy', { on: s(20), reason: s(200) }, 'Costs the other town trade access, and you a little.'),
  A('lift_sanction', 'diplomacy', { on: s(20) }, 'Removes your sanction.'),
  A('raise_dispute', 'diplomacy', { with: s(20), subject: s(200) }, 'Formal complaint.'),
];
export const ACTIONS = Object.fromEntries(LIST.map((a) => [a.type, a]));
export const ACTION_TYPES = LIST.map((a) => a.type);

const bad = (code, message, field) => ({ ok: false, code, message, field });
/** Says what is wrong with a name and, where it can, what was probably meant. The full lists are in the reference. */
function unknownName(name, values, x) {
  const said = String(x).slice(0, 40); if (values.length <= 14) return `${name} must be one of: ${values.join(', ')}`;
  if (name !== 'instrument' && INSTRUMENT_IDS.includes(x)) return `"${said}" is a law, not a ${name}: use propose_law with instrument "${said}"`;
  if (name !== 'policy' && POLICY_IDS.includes(x)) return `"${said}" is a policy, not a ${name}: use set_policy`;
  const words = said.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 2); const near = values.filter((v) => words.some((w) => v.toLowerCase().split('_').some((q) => q === w || (w.length > 4 && q.startsWith(w.slice(0, 5)))))).slice(0, 4);
  return `${name} "${said}" does not exist${near.length ? `; closest: ${near.join(', ')}` : ', see the reference'}`;
}

function checkField(name, spec, x) {
  if (x === undefined || x === null || x === '') {
    if (spec.default !== undefined) return { value: spec.default };
    if (spec.optional) return { value: undefined };
    return { error: `${name} is required` };
  }
  switch (spec.type) {
    case 'number': case 'integer': {
      let y = typeof x === 'string' && x.trim() !== '' ? Number(x.replace(/[, ]/g, '')) : x;
      if (typeof y !== 'number' || !Number.isFinite(y)) return { error: `${name} must be a number` };
      if (spec.type === 'integer') { if (Math.abs(y - Math.round(y)) > 1e-9) return { error: `${name} must be a whole number` }; y = Math.round(y); }
      if (y < spec.min || y > spec.max) return { error: `${name} must be between ${spec.min} and ${spec.max}` };
      return { value: y };
    }
    case 'enum': return spec.values.includes(x) ? { value: x } : { error: unknownName(name, spec.values, x) };
    case 'string': { if (typeof x !== 'string') return { error: `${name} must be text` }; const y = x.replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim(); return y ? { value: y.slice(0, spec.max) } : { error: `${name} is empty` }; }
    case 'boolean': return typeof x === 'boolean' ? { value: x } : { error: `${name} must be true or false` };
    case 'list': {
      if (!Array.isArray(x)) return { error: `${name} must be a list` };
      const out = []; for (const item of x.slice(0, spec.max)) { const r = checkField(name, spec.of, item); if (r.error) return r; if (!out.includes(r.value)) out.push(r.value); }
      return out.length ? { value: out } : { error: `${name} is empty` };
    }
    default: return { value: x };
  }
}

/** Shape check only. State-dependent checks happen when the action is executed. */
export function parseAction(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return bad('malformed', 'Action is not an object');
  const def = typeof raw.type === 'string' && Object.hasOwn(ACTIONS, raw.type) ? ACTIONS[raw.type] : null;
  if (!def) return bad('unknown_action', `Unknown action type "${String(raw.type).slice(0, 40)}"`);
  const out = { type: raw.type };
  for (const name in def.fields) {
    const r = checkField(name, def.fields[name], raw[name]);
    if (r.error) return bad('invalid_field', r.error, name);
    if (r.value !== undefined) out[name] = r.value;
  }
  out.reason = typeof raw.reason === 'string' ? raw.reason.replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, 280) : '';
  return { ok: true, action: out };
}
