// Marginal-value scoring for the stacking economy buildings and the buildings
// that amplify them — Phases 3 and 4 of docs/ai-economic-synergy-plan.md.
//
// Coin engine: Manufactory (stacks per town; +10% town coin each, +35% with a
// Clearing House in reach), Clearing House (lifts every Manufactory in reach),
// Trade Nexus (switches on the connected-town bonus: +50/+40/+30% for the
// 1st–3rd connected town). These multiply, so the right order is what makes a
// coin economy.
//
// Manpower engine: Ancillary Depot (stacks per town; +600 cap + 10% of the
// town's base cap each, 35% with a Reserve Lattice in reach), Reserve Lattice,
// Ancillary Factory (stacks per town; 300 manpower/day, 144 more inside a
// Neural Works network) and Neural Works. Vivarium (stacks per town; each
// covers one of the town's sedative biota slots) is proposed only where the
// town is short of biota, i.e. unruly and giving a smaller tier's manpower.
//
// Each candidate scores by what building it *now* would add, given what the
// town and the towns it is connected to already have. Scores stay inside
// chooseBestEconomicBuild's existing range (roughly 20–190) so they compete
// fairly with Hydrogarden, Incubation Engine, forts and the catalog types.
//
// Neighbour estimates: a town's ConnectedTownNetworkEntry gives counts and
// amplifier presence for its connected towns but not their Manufactory
// counts, so a Clearing House's value to neighbours uses the empire's average
// Manufactories per town. Good enough to rank candidates; not an income model.
import {
  MANUFACTORY_GOLD_PRODUCTION_BONUS,
  MANUFACTORY_GOLD_PRODUCTION_BONUS_CLEARING_HOUSE
} from "@border-empires/game-domain";
import {
  ANCILLARY_DEPOT_BASE_CAP_SHARE,
  ANCILLARY_DEPOT_BASE_CAP_SHARE_LATTICE,
  ANCILLARY_FACTORY_STANDALONE_REGEN_PER_MINUTE,
  NEURAL_WORKS_NETWORK_MANPOWER_REGEN_PER_ANCILLARY_FACTORY,
  VIVARIUM_BIOTA_SLOTS,
  type EconomicStructureType
} from "@border-empires/shared";
import { CONNECTED_TOWN_COIN_STEPS } from "../../economy-network/economy-network-connected-town-bonus.js";
import type { NeedVector } from "./build-need-vector.js";
import type { TownEconomyEntry } from "./town-economy-view.js";

/** Types this module scores whenever a town-economy entry is available. */
export const SYNERGY_SCORED_TYPES: ReadonlySet<EconomicStructureType> = new Set<EconomicStructureType>([
  "MANUFACTORY",
  "CLEARING_HOUSE",
  "TRADE_NEXUS",
  "ANCILLARY_DEPOT",
  "RESERVE_LATTICE",
  "ANCILLARY_FACTORY",
  "NEURAL_WORKS",
  "VIVARIUM"
]);

/** Coin-chain builds an AI pursuing Economic Ascendancy prioritises. */
export const COIN_CHAIN_TYPES: ReadonlySet<string> = new Set(["MANUFACTORY", "CLEARING_HOUSE", "TRADE_NEXUS"]);

export type SynergyCandidate = { type: EconomicStructureType; score: number; gain: number };

export type SynergyContext = {
  needVector: NeedVector | undefined;
  /** Empire-wide mean Manufactories per town (see averageManufactoriesPerTown). */
  averageManufactoriesPerTown: number;
  /** Amplifier types already under construction somewhere (see pendingAmplifierTypes). */
  pendingAmplifiers?: ReadonlySet<EconomicStructureType>;
  /** The AI pursues Economic Ascendancy (build-need-vector.ts pursuingEconomicVictory). */
  economicFocus?: boolean;
};

/**
 * Amplifier types under construction anywhere in the view. A connected town's
 * network entry only lists *active* Clearing Houses / Trade Nexuses, so
 * without this a town next to one that is still going up would propose a
 * redundant second one. Builds take 60 s, so holding the type back
 * empire-wide until it finishes costs at most that long elsewhere.
 */
export const pendingAmplifierTypes = (view: readonly TownEconomyEntry[]): ReadonlySet<EconomicStructureType> =>
  new Set(view.flatMap((town) => town.amplifiersUnderConstruction));

// Coin: the floor matches the old flat Manufactory score (54) so a first
// Manufactory competes exactly as before; the ceiling (150, or
// ECONOMIC_FOCUS_COIN_CEILING's 155 under focus) stays under the food-crisis
// Incubation Engine (160) and Hydrogarden (190) so a starving town (which
// earns no coin at all) still feeds itself first.
const COIN_SCORE_FLOOR = 54;
const COIN_SCORE_RANGE = 96;
// A gain of 1.0 = one extra base-town's worth of coin; anything above that is
// already the best coin move available.
const COIN_GAIN_REFERENCE = 1;
// Builds that start a town's own coin all pass that reference: the rest of the gain only orders them, so the richer
// town goes first. Under 5, to stay below the food-crisis Incubation Engine even at the focus ceiling.
const COIN_TOP_TIE_BREAK = 4;
const DEPOT_SCORE_MAX = 150;
const DEPOT_GAIN_REFERENCE = 300;
const FACTORY_SCORE_MAX = 160;
const FACTORY_STANDALONE_REGEN = ANCILLARY_FACTORY_STANDALONE_REGEN_PER_MINUTE;
// Tuned against the coin chain, so it does not follow the yields: a standalone
// Factory at full need scores ~117, above a focused Manufactory.
const FACTORY_STANDALONE_SHARE = 0.6 + 0.4 / 3;
const NEURAL_WORKS_REGEN_PER_FACTORY = NEURAL_WORKS_NETWORK_MANPOWER_REGEN_PER_ANCILLARY_FACTORY;
// Three factories in reach is a full-value Neural Works.
const NEURAL_WORKS_GAIN_REFERENCE = 3 * NEURAL_WORKS_REGEN_PER_FACTORY;
const RESERVE_LATTICE_DEPOT_LIFT = ANCILLARY_DEPOT_BASE_CAP_SHARE_LATTICE - ANCILLARY_DEPOT_BASE_CAP_SHARE;
// An unruly town gives a smaller tier's manpower (a Monumental City with no biota
// gives a Town's), so a Vivarium where it is short is a strong manpower move:
// it ranks with the Depot, below the food-crisis Hydrogarden/Incubation Engine.
const VIVARIUM_SCORE_FLOOR = 90;
const VIVARIUM_SCORE_RANGE = 50;
/** Amplifiers need something to amplify: at least this many in reach. */
export const AMPLIFIER_MIN_TARGETS = 2;

const clamp01 = (value: number): number => Math.max(0, Math.min(1, value));

/** connectedTownBonusForPlayer's base ladder, without tech step bonuses. */
export const connectedTownBonusFor = (connectedTownCount: number): number =>
  CONNECTED_TOWN_COIN_STEPS.slice(0, Math.max(0, Math.min(3, connectedTownCount))).reduce((sum, step) => sum + step, 0);

export const averageManufactoriesPerTown = (view: readonly TownEconomyEntry[]): number =>
  view.length === 0 ? 0 : view.reduce((sum, entry) => sum + entry.manufactories, 0) / view.length;

const manufactoryPerCopy = (clearingHouseInReach: boolean): number =>
  clearingHouseInReach ? MANUFACTORY_GOLD_PRODUCTION_BONUS_CLEARING_HOUSE : MANUFACTORY_GOLD_PRODUCTION_BONUS;

// An AI pursuing (or holding) Economic Ascendancy lifts every coin build by
// this much, up to a ceiling. A Manufactory (the chain's first link, ~55-70)
// then reaches ~95-110: above a moderate manpower need (an Ancillary Factory
// at half throughput need scores ~58), still under an acute one (a standalone
// Factory at full need scores ~117), so a focused AI does not starve its
// regen. The ceiling stays under the food-crisis Incubation Engine (160,
// town-support-candidates.ts) and Hydrogarden (190).
export const ECONOMIC_FOCUS_COIN_BONUS = 40;
export const ECONOMIC_FOCUS_COIN_CEILING = 155;

const coinScore = (gain: number, ctx: SynergyContext): number => {
  const score = COIN_SCORE_FLOOR + COIN_SCORE_RANGE * clamp01(gain / COIN_GAIN_REFERENCE) * (0.5 + 0.5 * (ctx.needVector?.GOLD ?? 0));
  const scored = ctx.economicFocus ? Math.max(score, Math.min(ECONOMIC_FOCUS_COIN_CEILING, score + ECONOMIC_FOCUS_COIN_BONUS)) : score;
  return scored + Math.min(COIN_TOP_TIE_BREAK, Math.max(0, gain - COIN_GAIN_REFERENCE));
};

const coinCandidates = (town: TownEconomyEntry, ctx: SynergyContext): SynergyCandidate[] => {
  const out: SynergyCandidate[] = [];
  // Coin bonuses add up on a town's plain coin (town-coin.ts), so one build's gain does not grow with the others.

  // The first one also starts the town's own coin (townEarnsCoin).
  const startsCoin = town.manufactories === 0 ? 1 : 0;
  const manufactoryGain = (startsCoin * (1 + town.connectedTownBonus) + manufactoryPerCopy(town.clearingHouseInReach)) * town.baseGoldWeight;
  out.push({ type: "MANUFACTORY", score: coinScore(manufactoryGain, ctx), gain: manufactoryGain });

  const manufactoriesInReach = town.manufactories + town.connectedTownCount * ctx.averageManufactoriesPerTown;
  if (!town.clearingHouseInReach && manufactoriesInReach >= AMPLIFIER_MIN_TARGETS) {
    const lift = MANUFACTORY_GOLD_PRODUCTION_BONUS_CLEARING_HOUSE - MANUFACTORY_GOLD_PRODUCTION_BONUS;
    const gain = lift * manufactoriesInReach * town.baseGoldWeight;
    out.push({ type: "CLEARING_HOUSE", score: coinScore(gain, ctx), gain });
  }

  // A Trade Nexus in an isolated town, or in a neighbourhood that already has
  // one, adds nothing — the old need-only catalog score built it anyway.
  if (!town.tradeNexusInReach && town.connectedTownCount >= 1) {
    const gain = connectedTownBonusFor(town.connectedTownCount) * town.baseGoldWeight * (1 + town.connectedTownCount) + startsCoin * town.baseGoldWeight;
    out.push({ type: "TRADE_NEXUS", score: coinScore(gain, ctx), gain });
  }
  return out;
};

const manpowerCandidates = (town: TownEconomyEntry, needVector: NeedVector): SynergyCandidate[] => {
  const out: SynergyCandidate[] = [];
  const ceiling = needVector.MANPOWER_CEILING;
  const throughput = needVector.MANPOWER_THROUGHPUT;

  // No Ancillary Depot: it only raises the manpower cap, and the AI has no use
  // for more cap. MANPOWER_CEILING is only > 0 when the pool sits at its cap,
  // i.e. in peace when manpower is not the constraint (muster flags drain it in
  // war); a flag only grows past its 150 floor above a 1500 cap and the AI
  // never presses Expand Capacity; and the war reserve, max(120, 10% of cap),
  // grows with the cap. Each Depot would still take a FOOD slot from the coin
  // chain (owner review 2026-12-20). Reserve Lattice still lifts Depots the AI
  // already holds (built before, or captured).
  if (ceiling > 0) {
    const depotsInReach = town.ancillaryDepots + Math.max(0, town.depotTownsInReach - (town.ancillaryDepots > 0 ? 1 : 0));
    if (!town.reserveLatticeInReach && depotsInReach >= AMPLIFIER_MIN_TARGETS) {
      const gain = RESERVE_LATTICE_DEPOT_LIFT * town.baseManpowerCap * depotsInReach;
      out.push({ type: "RESERVE_LATTICE", score: DEPOT_SCORE_MAX * ceiling * clamp01(gain / DEPOT_GAIN_REFERENCE), gain });
    }
  }

  if (town.biotaShortSlots > 0) {
    const gain = Math.min(town.biotaShortSlots, VIVARIUM_BIOTA_SLOTS);
    out.push({ type: "VIVARIUM", score: VIVARIUM_SCORE_FLOOR + VIVARIUM_SCORE_RANGE * Math.max(ceiling, throughput), gain });
  }

  if (throughput > 0) {
    const factoryGain = FACTORY_STANDALONE_REGEN + (town.neuralWorksInReach ? NEURAL_WORKS_REGEN_PER_FACTORY : 0);
    out.push({ type: "ANCILLARY_FACTORY", score: FACTORY_SCORE_MAX * throughput * (town.neuralWorksInReach ? 1 : FACTORY_STANDALONE_SHARE), gain: factoryGain });
    if (!town.neuralWorksInReach && town.ancillaryFactoriesInReach >= AMPLIFIER_MIN_TARGETS) {
      const gain = NEURAL_WORKS_REGEN_PER_FACTORY * town.ancillaryFactoriesInReach;
      out.push({ type: "NEURAL_WORKS", score: FACTORY_SCORE_MAX * throughput * clamp01(gain / NEURAL_WORKS_GAIN_REFERENCE), gain });
    }
  }
  return out;
};

/**
 * Every synergy candidate worth proposing at `town`, with score > 0. Manpower
 * candidates need a need vector (as the old catalog entries did); coin ones
 * fall back to a neutral GOLD weight without one.
 */
export const synergyCandidatesForTown = (town: TownEconomyEntry, ctx: SynergyContext): SynergyCandidate[] => [
  ...coinCandidates(town, ctx),
  ...(ctx.needVector ? manpowerCandidates(town, ctx.needVector) : [])
].filter((candidate) => candidate.score > 0 && !ctx.pendingAmplifiers?.has(candidate.type));

/**
 * Phase 5: towns that would earn more from one more connected town — they
 * have a Trade Nexus in reach (the next connection adds the next bonus step)
 * or enough Manufactories that a Trade Nexus would pay once they connect —
 * and are still below the 3-town bonus cap. Feeds the EXPAND scorer's
 * town-link bonus (ai-settlement-priority.ts). O(towns).
 */
export const linkValueTownKeys = (view: readonly TownEconomyEntry[]): ReadonlySet<string> =>
  new Set(
    view
      .filter((town) => town.connectedTownCount < 3 && (town.tradeNexusInReach || town.manufactories >= AMPLIFIER_MIN_TARGETS))
      .map((town) => town.townKey)
  );
