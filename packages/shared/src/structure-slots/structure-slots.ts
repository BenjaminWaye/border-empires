// Resource slots.
//
// TITANIUM/CRYSTAL/UMBRITE/FOOD stop being stockpiled quantities. Each settled
// resource tile provides a small number of discrete SLOTS; a structure that
// needs one of these resources permanently occupies a slot for as long as it
// exists (no stockpile spend, no timer — §5.1). GOLD is deliberately
// untouched by this (§5.5) and stays flow-gated.
//
// v1 scope (§5.6): a global pool per resource, not per-tile tapping —
// `supply = Σ(base + boosts)` over owned settled tiles of that resource,
// `demand = Σ` over resource-consuming structures. No per-tile assignment.

import type { BuildableStructureType } from "../structure-costs/structure-costs.js";
import type { ConverterMode, FortVariant, PopulationTier, ResourceType, SiegeBatteryVariant } from "../types.js";

// Fort/Siege tier-ladder variants (TITANIUM_BASTION, THUNDER_BASTION, SIEGE_TOWER,
// DREAD_TOWER) aren't part of BuildableStructureType — they're FortVariant/
// SiegeBatteryVariant — but each has its own distinct slot requirement
// (§12's Fort/Siege ladder tables), so the slot-requirement map needs to key
// on the union of all three.
export type SlotStructureType = BuildableStructureType | FortVariant | SiegeBatteryVariant;

export type SlotResource = "FOOD" | "TITANIUM" | "CRYSTAL" | "UMBRITE";

export type StructureSlotRequirement = {
  resource: SlotResource;
  count: number;
};

// §12: every structure's exact "New slot requirement" column, transcribed
// verbatim. Where a structure has both a build-time resourceCost (in
// structure-costs.ts) and a listed slot requirement, the slot requirement is
// authoritative — build-time resourceCost fields for FOOD/TITANIUM/CRYSTAL/UMBRITE
// are retired by this module (§5 supersedes them).
//
// One known documentation quirk, preserved intentionally rather than
// "corrected" by guessing: HARBOR_EXCHANGE lists a 60-CRYSTAL build cost in
// structure-costs.ts but §12's own slot-requirement column for it says only
// "1 FOOD slot" (no CRYSTAL slot), unlike NEURAL_WORKS/
// RESONANCE_GRID/AMBARIC_TRANSFORMER, which the plan's "Tier 3 crystal
// fix" explicitly gives a CRYSTAL slot on top of FOOD. Taken at face value
// (the plan's table is the source of truth for slot requirements), not
// inferred. ANCILLARY_DEPOT (Ancillary Factory) originally had this same
// CRYSTAL slot too, but it was removed per a later tech-tree redesign
// decision — CRYSTAL doesn't fit a Manpower-branch building's theme.
export const STRUCTURE_SLOT_REQUIREMENTS: Partial<Record<SlotStructureType, StructureSlotRequirement[]>> = {
  // Starter military
  PALISADE: [{ resource: "FOOD", count: 1 }],
  RELAY_BEACON: [{ resource: "FOOD", count: 1 }],

  // Tier 1 — basic economic sinks
  // HYDROGARDEN/HYDROWORKS (and FARM_PLOT/HYDROGARDEN_PLOT, see
  // FARM_PLOT_FOOD_SLOT_SUPPLY) deliberately have NO slot requirement (zero
  // upkeep, user decision): both boost FOOD supply itself (same-tile +1,
  // Hydroworks-radius +2 via HYDROWORKS_HYDROGARDEN_FOOD_SLOT_BONUS below), so
  // charging them their own boosted resource would be circular — dormancy
  // could silently zero out the very supply they exist to add.
  TITANIUM_REFINERY: [{ resource: "FOOD", count: 1 }],
  UMBRITE_REFINERY: [{ resource: "FOOD", count: 1 }],
  CRYSTAL_REFINERY: [{ resource: "FOOD", count: 1 }],
  TITANIUM_SMELTER: [{ resource: "FOOD", count: 1 }],
  UMBRITE_DISTILLERY: [{ resource: "FOOD", count: 1 }],
  CRYSTAL_CUTTER: [{ resource: "FOOD", count: 1 }],
  // The frontier resource-network installations (CULTIVATION_ESTATE,
  // RECLAMATION_WORKS) deliberately have NO slot requirement (zero upkeep,
  // user decision): developing a frontier deposit costs only its build
  // manpower. Unlike Hydrogarden/Hydroworks this isn't about circularity:
  // the site is already its own payoff, so it carries no running cost.

  INCUBATION_ENGINE: [{ resource: "FOOD", count: 1 }],
  OBSERVATORY: [{ resource: "CRYSTAL", count: 1 }],
  CENSUS_HALL: [{ resource: "FOOD", count: 1 }],

  // Tier 1.5 — mid sinks
  HARBOR_EXCHANGE: [{ resource: "FOOD", count: 1 }],

  // Tier 2 — trade & production infrastructure
  MANUFACTORY: [{ resource: "FOOD", count: 1 }],
  UMBRITE_WORKS: [{ resource: "UMBRITE", count: 1 }],
  TITANIUM_WORKS: [{ resource: "TITANIUM", count: 1 }],
  AETHER_CONDENSER: [{ resource: "CRYSTAL", count: 1 }],
  // CRYSTAL slot removed per user decision (tech-tree redesign) — Ancillary
  // Factory is a Manpower-branch building, CRYSTAL doesn't fit its theme.
  ANCILLARY_DEPOT: [{ resource: "FOOD", count: 1 }],
  // Vivarium: its cultured biota stock eats; see VIVARIUM_BIOTA_SLOTS.
  VIVARIUM: [{ resource: "FOOD", count: 1 }],
  MINISTRY_HALL: [{ resource: "FOOD", count: 1 }],
  TRADE_NEXUS: [{ resource: "FOOD", count: 1 }],
  SKY_DOCK: [{ resource: "CRYSTAL", count: 3 }],
  CLEARING_HOUSE: [{ resource: "FOOD", count: 1 }],

  // Tier 3 — major economic engines
  NEURAL_WORKS: [{ resource: "FOOD", count: 1 }, { resource: "CRYSTAL", count: 1 }],
  RESONANCE_GRID: [{ resource: "FOOD", count: 1 }, { resource: "CRYSTAL", count: 1 }],
  HIGH_YIELD_UMBRITE_WORKS: [{ resource: "UMBRITE", count: 1 }],
  HIGH_YIELD_TITANIUM_WORKS: [{ resource: "TITANIUM", count: 1 }],
  HIGH_YIELD_AETHER_CONDENSER: [{ resource: "CRYSTAL", count: 1 }],

  // Tier 4 — elite structures
  AMBARIC_TRANSFORMER: [{ resource: "FOOD", count: 1 }, { resource: "CRYSTAL", count: 1 }],

  // War branch — WEAPONS_WORKSHOP retired (structure-registry-economic.ts),
  // replaced by the two resource-specific factories below. Entry kept so any
  // copy a player already owns from before retirement keeps its slot cost.
  WEAPONS_WORKSHOP: [{ resource: "TITANIUM", count: 1 }, { resource: "UMBRITE", count: 1 }],
  // Each a dedicated single-resource sink (design doc), uncapped per town
  // (placementMode "same_tile") so each copy's slot cost is real and scales
  // with how many a player builds.
  TITANIUM_WEAPONS_FACTORY: [{ resource: "TITANIUM", count: 1 }],
  UMBRITE_WEAPONS_FACTORY: [{ resource: "UMBRITE", count: 1 }],

  // Manpower branch — new buildings
  ANCILLARY_FACTORY: [{ resource: "FOOD", count: 1 }],
  RESERVE_LATTICE: [{ resource: "FOOD", count: 1 }, { resource: "CRYSTAL", count: 1 }],

  // Fort ladder
  FORT: [{ resource: "TITANIUM", count: 1 }],
  TITANIUM_BASTION: [{ resource: "TITANIUM", count: 2 }],
  THUNDER_BASTION: [{ resource: "TITANIUM", count: 4 }],

  // Siege ladder
  SIEGE_BATTERY: [{ resource: "UMBRITE", count: 1 }],
  // Umbrite-only: the siege ladder never needs TITANIUM (that's the Fort ladder's resource).
  SIEGE_TOWER: [{ resource: "UMBRITE", count: 2 }],
  DREAD_TOWER: [{ resource: "UMBRITE", count: 3 }],

  // Monument parts + assemblies (manpower plus the CRYSTAL slot below)
  IMPERIAL_EXCHANGE_PART_1: [{ resource: "CRYSTAL", count: 1 }],
  IMPERIAL_EXCHANGE_PART_2: [{ resource: "CRYSTAL", count: 1 }],
  IMPERIAL_EXCHANGE_PART_3: [{ resource: "CRYSTAL", count: 1 }],
  SOVEREIGN_SIEGE_ENGINE_PART_1: [{ resource: "CRYSTAL", count: 1 }],
  SOVEREIGN_SIEGE_ENGINE_PART_2: [{ resource: "CRYSTAL", count: 1 }],
  SOVEREIGN_SIEGE_ENGINE_PART_3: [{ resource: "CRYSTAL", count: 1 }],
  AEGIS_DOME_PART_1: [{ resource: "CRYSTAL", count: 1 }],
  AEGIS_DOME_PART_2: [{ resource: "CRYSTAL", count: 1 }],
  AEGIS_DOME_PART_3: [{ resource: "CRYSTAL", count: 1 }],
  ASTRAL_DOCK_PART_1: [{ resource: "CRYSTAL", count: 1 }],
  ASTRAL_DOCK_PART_2: [{ resource: "CRYSTAL", count: 1 }],
  ASTRAL_DOCK_PART_3: [{ resource: "CRYSTAL", count: 1 }],
  CENSUS_DIRECTORATE_PART_1: [{ resource: "CRYSTAL", count: 1 }],
  CENSUS_DIRECTORATE_PART_2: [{ resource: "CRYSTAL", count: 1 }],
  CENSUS_DIRECTORATE_PART_3: [{ resource: "CRYSTAL", count: 1 }],
  TITANIUM_LEVY_PART_1: [{ resource: "CRYSTAL", count: 1 }],
  TITANIUM_LEVY_PART_2: [{ resource: "CRYSTAL", count: 1 }],
  TITANIUM_LEVY_PART_3: [{ resource: "CRYSTAL", count: 1 }],
  // The final monument's own slot cost is 4, not 1: it absorbs the 3
  // CRYSTAL slots its 3 consumed Parts used to occupy (see
  // consumeMonumentParts in apps/simulation/src/runtime-structure-build-
  // completion.ts, which clears the Parts on monument completion) plus 1
  // for the monument itself.
  IMPERIAL_EXCHANGE: [{ resource: "CRYSTAL", count: 4 }],
  SOVEREIGN_SIEGE_ENGINE: [{ resource: "CRYSTAL", count: 4 }],
  AEGIS_DOME: [{ resource: "CRYSTAL", count: 4 }],
  ASTRAL_DOCK: [{ resource: "CRYSTAL", count: 4 }],
  CENSUS_DIRECTORATE: [{ resource: "CRYSTAL", count: 4 }],
  TITANIUM_LEVY: [{ resource: "CRYSTAL", count: 4 }]
};

export const structureSlotRequirements = (type: SlotStructureType): StructureSlotRequirement[] =>
  STRUCTURE_SLOT_REQUIREMENTS[type] ?? [];

// User decision: each additional Observatory a player owns costs
// progressively more CRYSTAL upkeep -- 1st = 1 slot, 2nd = 2, 3rd = 3, and
// so on (earliest build-order first). Single source of truth for that "+1"
// rule: apps/simulation's resource-slot-view.ts (server-authoritative
// demand) and the client's build-menu/info-modal/dormancy-line displays all
// call this instead of each keeping their own inline copy -- the same
// duplicate-formula risk that already produced the Fort/Siege upkeep bug
// and the Harbor Exchange/toDomainTile drift.
export const observatoryCrystalSlotCostForOwnedCount = (existingOwnedCount: number): number => existingOwnedCount + 1;

// §6.4: synthesizers (and their Advanced variants) are hard-capped at
// exactly 1 slot of their resource, forever — no Mine-style doubling, no
// second one ever counting toward supply. Enforced at build-count level
// (never build a 2nd), not by shrinking their own slot contribution, since
// a synthesizer doesn't sit on a real resource tile at all.
export const SYNTHESIZER_STRUCTURE_TYPES: readonly BuildableStructureType[] = [
  "UMBRITE_WORKS",
  "HIGH_YIELD_UMBRITE_WORKS",
  "TITANIUM_WORKS",
  "HIGH_YIELD_TITANIUM_WORKS",
  "AETHER_CONDENSER",
  "HIGH_YIELD_AETHER_CONDENSER"
];

export const SYNTHESIZER_TYPE_SET = new Set(SYNTHESIZER_STRUCTURE_TYPES);

export const SYNTHESIZER_FAMILY_RESOURCE: Partial<Record<BuildableStructureType, SlotResource>> = {
  UMBRITE_WORKS: "UMBRITE",
  HIGH_YIELD_UMBRITE_WORKS: "UMBRITE",
  TITANIUM_WORKS: "TITANIUM",
  HIGH_YIELD_TITANIUM_WORKS: "TITANIUM",
  AETHER_CONDENSER: "CRYSTAL",
  HIGH_YIELD_AETHER_CONDENSER: "CRYSTAL"
} as const;

export const converterModeOf = (structure: { converterMode?: ConverterMode | undefined } | undefined): ConverterMode =>
  structure?.converterMode ?? "SYNTHESIZE";

export const isSlotSourceConverter = (type: string, mode: ConverterMode): boolean =>
  SYNTHESIZER_TYPE_SET.has(type as BuildableStructureType) && mode === "SYNTHESIZE";

export const isSlotSinkConverter = (type: string, mode: ConverterMode): boolean =>
  SYNTHESIZER_TYPE_SET.has(type as BuildableStructureType) && mode === "EXCHANGE";

// §5.2/§5.3: base slot supply per raw resource tile, and the boost each
// tile-sitting structure adds. FISH has no per-tile-structure boost path
// (§5.3, Hydrogarden/Hydroworks don't touch it) — FARM is the one worth
// developing for real scale via structures. FISH does get one flat,
// tech-gated bonus instead: AGRICULTURE_FISH_FOOD_SLOT_BONUS below, applied
// per owned FISH tile once the player has researched Agrarian Works
// ("agriculture"), independent of any structure on the tile.
export const BASE_SLOTS_BY_TILE_RESOURCE: Partial<Record<ResourceType, { slotResource: SlotResource; baseSlots: number }>> = {
  FARM: { slotResource: "FOOD", baseSlots: 1 },
  FISH: { slotResource: "FOOD", baseSlots: 2 },
  TITANIUM: { slotResource: "TITANIUM", baseSlots: 1 },
  GEMS: { slotResource: "CRYSTAL", baseSlots: 1 },
  UMBRITE: { slotResource: "UMBRITE", baseSlots: 1 }
};

// Agrarian Works ("agriculture" tech) grants +1 FOOD slot on every owned
// settled FISH tile, flat, regardless of whether a Hydrogarden is built there
// — a passive tech effect, not a structure boost (Hydrogarden itself still has
// no effect on fish production, §5.3). See tech-domain-bridge.ts's
// techGrantedFishFoodSlotBonus, which is what actually gates this on the
// player having researched the tech.
export const AGRICULTURE_FISH_FOOD_SLOT_BONUS = 1;

// Hydrogarden adds +2 to the FARM tile it sits on (§5.2). Hydroworks instead
// boosts every Hydrogarden within its radius by a further bonus (§5.3/§12) — a
// radius effect, not a same-tile one, so it is not part of this map.
// Strategic deposits (Titanium/Umbrite/Gems) take no on-tile improvement:
// their boost comes from a town refinery processing the whole field
// (packages/shared/src/refineries/, docs/territory-development-plan.md Phase 2).
export const TILE_SLOT_BOOST_STRUCTURES: Partial<Record<BuildableStructureType, number>> = {
  HYDROGARDEN: 2
};

export const HYDROWORKS_HYDROGARDEN_FOOD_SLOT_BONUS = 2;

// Farm Plot (docs/farm-plot-plan.md): FOOD supplied by a structure on a plain
// support-ring tile, not by a FARM resource tile (tile.resource is never
// changed). A plot yields what a FARM tile yields; its Hydrogarden Plot
// upgrade yields what a FARM tile with a Hydrogarden yields, and Hydroworks
// in range add HYDROWORKS_HYDROGARDEN_FOOD_SLOT_BONUS on top, as for a
// Hydrogarden. Neither has a slot requirement (a food source that consumed
// FOOD would be circular, the same reason Hydrogarden has none).
export const FARM_PLOT_FOOD_SLOT_SUPPLY: Partial<Record<BuildableStructureType, number>> = {
  FARM_PLOT: BASE_SLOTS_BY_TILE_RESOURCE.FARM!.baseSlots,
  HYDROGARDEN_PLOT: BASE_SLOTS_BY_TILE_RESOURCE.FARM!.baseSlots + TILE_SLOT_BOOST_STRUCTURES.HYDROGARDEN!
};

/** True for the structure types that count as a Hydrogarden for the Hydroworks radius bonus. */
export const countsAsHydrogardenForHydroworks = (type: string | undefined): boolean => type === "HYDROGARDEN" || type === "HYDROGARDEN_PLOT";

// §5.3: "a town requires ~4 food slots to be powered (produce gold +
// manpower)" — the town itself, separate from any structure sitting on its
// tile, which already draws its own 1 FOOD slot via STRUCTURE_SLOT_REQUIREMENTS
// above if it has an economicStructure. Domain effects (supportEconomicFoodUpkeepMult,
// settledFoodUpkeepMult — plan §23.2) reduce this per-town for specific
// players; this constant is the base, pre-domain-effect count.
export const TOWN_FOOD_SLOT_DEMAND = 4;

// Town tier upgrades (UPGRADE_TOWN_TIER) each permanently add +1 FOOD slot
// demand on top of the base above, reflecting a bigger, better-fed
// population. SETTLEMENT starts at 0 (the base 4 is stepped down by -4);
// upgrading to TOWN brings it up to the base 4. The "one more FOOD slot per
// upgrade step" applies to the manual growth steps beyond that: TOWN->CITY 5;
// CITY->GREAT_CITY 6; GREAT_CITY->METROPOLIS 7.
// Exported (not just module-private) so Ministry Hall (MINISTRY_HALL) can
// reduce a town's FOOD slot demand by exactly its tier step, per the
// tech-tree redesign — see ministryHallFoodSlotWaiver below.
export const TOWN_TIER_FOOD_SLOT_STEP: Record<PopulationTier, number> = {
  SETTLEMENT: -4,
  TOWN: 0,
  CITY: 1,
  GREAT_CITY: 2,
  METROPOLIS: 3
};

export const townFoodSlotDemandForTier = (tier: PopulationTier | undefined): number =>
  TOWN_FOOD_SLOT_DEMAND + (tier ? TOWN_TIER_FOOD_SLOT_STEP[tier] : 0);

// Ministry Hall (MINISTRY_HALL): reduces the town's FOOD slot demand by an
// amount equal to the town's own tier step (Town=0, City=1, Great City=2,
// Monumental City=3) — replaces the old fabricated "-20% settled-tile upkeep"
// claim, which corresponded to nothing real in the code.
export const ministryHallFoodSlotWaiver = (tier: PopulationTier | undefined): number =>
  tier ? Math.max(0, TOWN_TIER_FOOD_SLOT_STEP[tier]) : 0;

// Gold cost for each UPGRADE_TOWN_TIER step, decided directly by the user:
// doubling per step, replacing the old FOOD-stockpile lump sum (TIER_UPGRADE_FOOD_COST,
// server-game-constants.ts — retired now that FOOD has no stockpile, §5.4).
// Unlike the old cost (which only gated TOWN->CITY/CITY->GREAT_CITY/GREAT_CITY->METROPOLIS,
// leaving SETTLEMENT->TOWN free), this applies to all four steps uniformly.
export const TOWN_TIER_UPGRADE_GOLD_COST: Record<Exclude<PopulationTier, "SETTLEMENT">, number> = {
  TOWN: 20,
  CITY: 40,
  GREAT_CITY: 80,
  METROPOLIS: 160
};
