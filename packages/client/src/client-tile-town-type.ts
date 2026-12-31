import type { NewcomerProtection } from "@border-empires/shared";
// Tile["town"] wire shape, split out of client-types.ts to keep that file
// from growing past its 500-line cap (packages/shared/src/types.ts carries
// the matching server-side contract — see its Tile["town"] field for the
// authoritative doc comments).
export type ClientTownWireSummary = {
  name?: string;
  type: "MARKET" | "FARMING";
  terrainProfile?: "TUNDRA" | "DESERT" | "GRASS" | "COASTAL_DESERT";
  coastal?: boolean;
  // Town focus (docs/town-focus-plan.md): active focus (absent = Balanced) and a pick the server applies after its next growth tick.
  focus?: "BALANCED" | "GROWTH" | "LEVY" | "COMMERCE";
  pendingFocus?: "BALANCED" | "GROWTH" | "LEVY" | "COMMERCE";
  pendingFocusAt?: number;
  /** The focus cannot change again before this time (the owner's next refill after the last change). */
  focusLockedUntil?: number;
  arsenalFactoryCount?: number;
  arsenalTitaniumFactoryCount?: number;
  arsenalUmbriteFactoryCount?: number;
  arsenalMultiplier?: number;
  arsenalNextMultiplier?: number;
  baseGoldPerMinute: number;
  supportCurrent: number;
  supportMax: number;
  /** Inner-ring (distance 1) part of the support counts; the outer ring is the rest (town-support-coin.ts). */
  supportInnerCurrent?: number;
  supportInnerMax?: number;
  goldPerMinute: number;
  cap: number;
  isFed: boolean;
  population: number;
  maxPopulation: number;
  populationGrowthPerMinute?: number;
  populationTier: "SETTLEMENT" | "TOWN" | "CITY" | "GREAT_CITY" | "METROPOLIS";
  connectedTownCount: number;
  connectedTownBonus: number;
  connectedTownNames?: string[];
  tradeNexusTownNames?: string[];
  // Mercantile Charter's firstThreeTownsGoldOutputMult/
  // firstThreeTownsPopulationGrowthMult, when this town is one of the
  // owner's first three and a domain/tech grants either. Omitted (not 1)
  // when no such bonus applies.
  firstThreeTownGoldMult?: number;
  firstThreeTownPopGrowthMult?: number;
  connectedTitaniumWeaponsFactoryCount?: number;
  connectedUmbriteWeaponsFactoryCount?: number;
  manpowerCurrent?: number;
  manpowerCap?: number;
  hasManufactory: boolean;
  manufactoryActive: boolean;
  manufactoryCount?: number;
  /** What those are worth in plain copies, from where they stand (building-site/ in shared); absent means the count. */
  manufactoryStrength?: number;
  /** Coin a day the Trade Nexus earns from where it stands. */
  tradeNexusCoinPerDay?: number;
  hasIncubationEngine: boolean;
  incubationEngineActive: boolean;
  hasClearingHouse?: boolean; clearingHouseActive?: boolean; clearingHouseTownNames?: string[];
  foodUpkeepPerMinute?: number;
  /** FOOD slots this town draws after upgrade waivers, from the simulation. */
  foodSlotDemand?: number;
  captureShockUntil?: number;
  populationBeforeCapture?: number;
  forcedAncillarificationCooldownUntil?: number;
  /** Hit by a Worldbreaker Shot: its population never grows again this season. */
  growthEndedByWorldbreaker?: boolean;
  newcomerProtection?: NewcomerProtection;
  // Stored-record timers the sim's growth tick sets on a nearby-war pause.
  // They ride every town payload (growthModifiers only ride the full town
  // summary), so the client can explain the pause between tile-detail fetches.
  nearbyWarPausedUntil?: number;
  nearbyWarLastAt?: number;
  growthModifiers?: Array<{ label: "Recently captured" | "Nearby war" | "Long time peace"; deltaPerMinute: number }>;
  nextPopulationTierUpgrade?: {
    targetTier: "CITY" | "GREAT_CITY" | "METROPOLIS";
    requiredPopulation: number;
    goldCost: number;
    available: boolean;
  };
  // Unified building modifier display (stage 3): one group per building
  // type with active copies in this town's support ring, each carrying a
  // "<count> <Building>" heading and every stat that building contributes,
  // summed across its own copies only — never merged across building
  // types that happen to feed the same stat name (e.g. Weapons Workshop +
  // Titanium Weapons Factory both feed "Empire attack" but get separate
  // headings). See packages/shared/src/types.ts's matching field for the
  // full contract.
  townModifierTotals?: Array<{
    heading: string;
    modifiers: Array<{ statLabel: string; valueText: string; tone: "positive" | "negative" | "neutral" }>;
  }>;
};
