import econ from './domains/econ.js';
import fin from './domains/fin.js';
import pop from './domains/pop.js';
import labour from './domains/labour.js';
import agri from './domains/agri.js';
import ind from './domains/ind.js';
import infra from './domains/infra.js';
import health from './domains/health.js';
import edu from './domains/edu.js';
import energy from './domains/energy.js';
import env from './domains/env.js';
import trade from './domains/trade.js';
import housing from './domains/housing.js';
import gov from './domains/gov.js';
import tech from './domains/tech.js';
import transport from './domains/transport.js';
import water from './domains/water.js';
import disaster from './domains/disaster.js';
import social from './domains/social.js';
import intl from './domains/intl.js';

export const DOMAINS = [econ, fin, pop, labour, agri, ind, infra, health, edu, energy, env, trade, housing, gov, tech, transport, water, disaster, social, intl];
export const PARAMS = DOMAINS.flatMap((d) => d.params);
export const PARAM_BY_ID = new Map(PARAMS.map((p) => [p.id, p]));
export const PARAM_INDEX = new Map(PARAMS.map((p, i) => [p.id, i]));
export const DOMAIN_TITLES = Object.fromEntries(DOMAINS.map((d) => [d.key, d.title]));

/** Fresh parameter state: { econ: { gdpDaily: 0, ... }, fin: {...}, ... } */
export function initialValues() {
  const v = {};
  for (const d of DOMAINS) {
    v[d.key] = {};
    for (const p of d.params) v[d.key][p.name] = p.initial;
  }
  return v;
}

/** Registry-ordered numeric vector; the storage format for daily history. */
export function toVector(v) {
  const out = new Array(PARAMS.length);
  for (let i = 0; i < PARAMS.length; i++) {
    const p = PARAMS[i];
    const x = v[p.domain][p.name];
    out[i] = Math.abs(x) >= 1000 ? Math.round(x * 100) / 100 : Math.round(x * 1e5) / 1e5;
  }
  return out;
}

export const getParam = (v, id) => {
  const dot = id.indexOf('.');
  return v[id.slice(0, dot)][id.slice(dot + 1)];
};
export const setParam = (v, id, x) => {
  const dot = id.indexOf('.');
  v[id.slice(0, dot)][id.slice(dot + 1)] = x;
};

/** Clamp every parameter to its declared bounds and reject non-finite values. */
export function enforceBounds(v) {
  const problems = [];
  for (const p of PARAMS) {
    const x = v[p.domain][p.name];
    if (!Number.isFinite(x)) { problems.push(`${p.id} is ${x}`); continue; }
    if (p.min !== null && x < p.min) v[p.domain][p.name] = p.min;
    else if (p.max !== null && x > p.max) v[p.domain][p.name] = p.max;
  }
  return problems;
}
