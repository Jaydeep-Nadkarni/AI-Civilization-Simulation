import { emptyMods, addMod } from '../core/mods.js';
import { INSTRUMENTS } from '../governance/instruments.js';
import { crisisMods } from '../events/local.js';
import { applyDiplomacy } from '../governance/diplomacy.js';
import { clamp } from '../core/util.js';

/** Rebuild every modifier from what is in force today. Nothing accumulates, so nothing can leak. */
export function collectMods(sim, t, day) {
  const m = emptyMods(); const add = (k, x) => addMod(m, k, x);
  // A law bites in proportion to its strength and to how well laws are obeyed.
  const obey = clamp(0.35 + 0.0085 * t.v.gov.lawCompliance, 0.35, 1.15);
  let lawCost = 0;
  for (const law of t.gov.laws) {
    if (law.status !== 'in_force' || day < law.effective) continue;
    const def = INSTRUMENTS[law.instrument];
    for (const k in def.effects) add(k, k === 'labour.wageFloor' ? def.effects[k] * (0.55 + 0.45 * law.strength) * (t.v.labour.wageIndex / 100) : def.effects[k] * law.strength * obey);
    lawCost += def.cost * law.strength;
  }
  for (const o of t.opportunities) if (day >= o.start && day < o.until) for (const k in o.effects) add(k, o.effects[k]);
  crisisMods(t, add);
  applyDiplomacy(sim, t, add);
  t.mod = m; t.s.lawCost = lawCost;
}
