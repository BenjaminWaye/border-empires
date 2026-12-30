// One town's Coin (owner rule 2026-12-28): its percentage bonuses add up instead of multiplying each other. Creditors
// lend against what the town itself produces, so each improvement is valued on that plain output, never on the other
// improvements. When they multiplied, a fully improved town made over 50 times a plain one.
//
// This is the only place the sum is written: the simulation's live and login paths, the gateway's fallback and the
// client's build preview all call it.
import { MANUFACTORY_FLAT_GOLD_BONUS_PER_MIN, TOWN_BASE_GOLD_PER_MIN } from "../server-game-constants/server-game-constants.js";

export type TownCoinBonuses = {
  /** The tier's multiplier as earned: 1 for a Town, after any biota shortfall (biota-town-output.ts). */
  tierMultiplier: number;
  /** Garrisoned share of the outer ring (townSupportCoinRatios), which scales the tier bonus. */
  outerRatio: number;
  /** Road links: 0.5 for one connected town. */
  connectedTownBonus: number;
  /** manufactoryGoldProductionMultiplier for the town's Manufactories. */
  manufactoryMultiplier: number;
  /** Mercantile Charter and other first-three-towns bonuses; 1 for none. */
  firstThreeTownMultiplier?: number;
};

/** 1 plus every percentage bonus on the town's plain Coin, added together. */
export const townCoinBonusMultiplier = (bonuses: TownCoinBonuses): number =>
  1 +
  (bonuses.tierMultiplier - 1) * bonuses.outerRatio +
  bonuses.connectedTownBonus +
  (bonuses.manufactoryMultiplier - 1) +
  ((bonuses.firstThreeTownMultiplier ?? 1) - 1);

/** The Coin a minute a fed town makes with no bonuses: its terrain and the garrisoned share of its inner ring. */
export const plainTownCoinPerMinute = (terrainGoldMultiplier: number, innerRatio: number): number =>
  TOWN_BASE_GOLD_PER_MIN * terrainGoldMultiplier * innerRatio;

/** Coin a minute paid on top of the percentages: each Manufactory's flat share, and works selling off their slot. */
export const townFlatCoinPerMinute = (manufactoryCount: number, converterGoldPerMinute = 0): number =>
  MANUFACTORY_FLAT_GOLD_BONUS_PER_MIN * manufactoryCount + converterGoldPerMinute;
