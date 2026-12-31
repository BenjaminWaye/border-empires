import type { NewcomerProtection } from "./newcomer-protection/newcomer-protection.js";
import type { PopulationTier, TownGrowthUpgradeTier, TownType } from "./types.js";
import type { TownTerrainProfileId } from "./town-terrain-profile.js";
import type { TownFocusFields } from "./town-focus/town-focus.js";

// Tile["town"] wire shape, split out of types.ts to keep that file from
// growing past its 500-line cap (packages/client/src/client-tile-town-type.ts
// carries the client-side mirror of this same contract).
export type TownWireSummary = TownFocusFields & {
  name?: string;
  type: TownType;
  terrainProfile?: TownTerrainProfileId;
  coastal?: boolean;
  arsenalFactoryCount?: number;
  arsenalTitaniumFactoryCount?: number;
  arsenalUmbriteFactoryCount?: number;
  arsenalMultiplier?: number;
  arsenalNextMultiplier?: number;
  baseGoldPerMinute: number;
  supportCurrent: number;
  supportMax: number;
  /** Inner-ring (distance 1) share of supportCurrent/supportMax: the base coin's ring (town-support-coin.ts). */
  supportInnerCurrent?: number;
  supportInnerMax?: number;
  goldPerMinute: number;
  isFed: boolean;
  population: number;
  maxPopulation: number;
  populationGrowthPerMinute?: number;
  populationTier: PopulationTier;
  connectedTownCount: number;
  connectedTownBonus: number;
  connectedTownNames?: string[];
  // Network towns whose built Trade Nexus switches on connectedTownBonus
  // (self-inclusive). Omitted when the network has no Trade Nexus.
  tradeNexusTownNames?: string[];
  // Mercantile Charter's firstThreeTownsGoldOutputMult/
  // firstThreeTownsPopulationGrowthMult, when this town is one of the
  // owner's first three and a domain/tech grants either. Omitted (not 1)
  // when no such bonus applies.
  firstThreeTownGoldMult?: number;
  firstThreeTownPopGrowthMult?: number;
  // Weapons Factory network totals: this town's connected-network count of
  // active Titanium/Umbrite Weapons Factories, self-inclusive of the whole
  // network (mirrors ConnectedTownNetworkEntry in
  // apps/simulation/src/economy-network/economy-network.ts, the same
  // scope combat actually reads from).
  connectedTitaniumWeaponsFactoryCount?: number;
  connectedUmbriteWeaponsFactoryCount?: number;
  manpowerCurrent?: number;
  manpowerCap?: number;
  hasManufactory: boolean;
  manufactoryActive: boolean;
  // manufactory-stacking task: real count of active Manufactory in this town's
  // support ring, feeding manufactoryGoldProductionMultiplier() — hasManufactory/
  // manufactoryActive stay as-is for existing boolean consumers. Optional (not
  // required) so the large number of existing test-fixture town objects
  // across the monorepo don't all need updating under
  // exactOptionalPropertyTypes; every real read site treats a missing
  // value as 0 via `?? 0`.
  manufactoryCount?: number;
  // What those Manufactories are worth in plain copies, from where they stand (building-site/); absent means the count.
  manufactoryStrength?: number;
  // Coin a day the town's Trade Nexus earns from where it stands; absent means none.
  tradeNexusCoinPerDay?: number;
  hasIncubationEngine: boolean;
  incubationEngineActive: boolean;
  foodUpkeepPerMinute?: number;
  // FOOD slots this town draws after upgrade waivers (Founding Concession,
  // Treasury State, Enduring Realm, Ministry Hall...): the simulation's own
  // per-town demand. Owner-only; absent on foreign towns and old payloads.
  foodSlotDemand?: number;
  captureShockUntil?: number;
  populationBeforeCapture?: number;
  forcedAncillarificationCooldownUntil?: number;
  // House whose Colonial Charter (AFC Dominion II) delivered this town's free Incubation Engine; a new owner earns its own.
  colonialIncubationGrantedTo?: string;
  // Owner that already received this town's one Incubation Engine population burst (built or chartered).
  incubationBurstGrantedTo?: string;
  // Hit by a Worldbreaker Shot and survived: its population never grows again
  // this season, whoever owns it.
  growthEndedByWorldbreaker?: boolean;
  /** Can't be taken until then (newcomer-protection.ts). */
  newcomerProtection?: NewcomerProtection;
  nearbyWarPausedUntil?: number;
  nearbyWarLastAt?: number;
  growthModifiers?: Array<{ label: "Recently captured" | "Nearby war" | "Long time peace"; deltaPerMinute: number }>;
  nextPopulationTierUpgrade?: {
    targetTier: TownGrowthUpgradeTier;
    requiredPopulation: number;
    goldCost: number;
    available: boolean;
  };
  // Census Hall (tech-tree redesign): the population/cap bonus currently
  // granted by this town's own Census Hall (+20,000 per connected city
  // with an active Incubation Engine) -- tracked so a later drop
  // in connected Incubation Engines can claw the bonus back down rather than only
  // ever growing it.
  censusHallAppliedBonus?: number;
  // Unified building modifier display (stage 3): one group per building
  // type this town's support ring has active copies of, each with a
  // "<count> <Building>" heading (e.g. "3 Ancillary Depots") and every
  // numeric stat that building contributes, summed across its own active
  // copies. Building types are never merged into a shared, unlabeled stat
  // bucket (Weapons Workshop and Titanium Weapons Factory both feed
  // "Empire attack", but get separate headings/totals) — every number
  // in the panel traces back to a specific building. Covers both flat
  // per-copy numbers and percent-per-copy ones (rendered as a percentage —
  // see StructureModifier's `unit` field in game-domain). Buildings whose
  // effect scales off something other than their own count in this town
  // (Census Hall off connected Incubation Engines, Harbor Exchange off
  // connected docks, Neural Works/Reserve Lattice off other network
  // buildings, one-time bursts) are deliberately excluded — see
  // structureModifiersFor's rawValue contract in game-domain.
  townModifierTotals?: Array<{
    heading: string;
    modifiers: Array<{ statLabel: string; valueText: string; tone: "positive" | "negative" | "neutral" }>;
  }>;
};
