import { initialValues } from '../registry/index.js';
import { emptyMods } from '../core/mods.js';
import { createLedger } from '../core/ledger.js';
import { FUNCTION_IDS } from '../core/functions.js';
import { buildInitialWorld, aggregateCapacity, publicRoadTiles } from '../world/buildings.js';
import { TILE } from '../world/terrain.js';
import { PUBLIC_JOBS } from '../systems/labour.js';

export const OPENING = { treasury: 100000000, households: 32000000, firms: 26000000, external: 1000000000 };
export const POPULATION = 1000;

export function createTown({ id, name, variant }, seed) {
  const v = initialValues();
  const t = {
    id, name, v, mod: emptyMods(), cap: null, ledger: createLedger(OPENING),
    ...buildInitialWorld(seed, id, variant),
    staff: Object.fromEntries(PUBLIC_JOBS.map((j) => [j, v.labour[j]])), funds: {}, loans: [], works: [], queue: [], opportunities: [], crises: [], crisisLog: [], gov: null,
    impl: Object.fromEntries(FUNCTION_IDS.map((f) => [f, 0.7])), spend: {}, eff: {}, log: [], trend: {},
    s: {
      ageing: [0, 0, 0, 0], migration: [], fiscalWin: [], cpi: [100], gdpWin: [], incomeWin: [], basePopulation: POPULATION, baseIncome: 0, plannedOutput: 230, freightFull: 30, wageBill: 190000,
      income14: 0, dividends: 20000, dividends14: 20000, forestGrowth: 0, techPartners: 0, rights: 50, upkeepRatio: 1, welfareReach: 1, leakShare: 0.05, commercePower: 1, farmPower: 1, publicPower: 1, foodImportValue: 0, foodExportValue: 0,
      outsideBoom: 0, cyberHit: 0, caseAcc: 0, doneAcc: 0, graftShock: 0, interTown: 0, repute: 0, cool: {}, crisisSeq: 1, loanSeq: 1, workSeq: 1, lawCost: 0, disasterDeaths: 0, disasterInjuries: 0, leaderFalls: false, openingTreasury: 0,
    },
  };
  t.map.forestTiles = t.map.tiles.reduce((s, k) => s + (k === TILE.FOREST ? 1 : 0), 0);
  t.publicRoads = publicRoadTiles(t); t.cap = aggregateCapacity(t);
  return t;
}
