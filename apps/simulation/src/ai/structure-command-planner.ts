import { hydroworksSiteBoostsGardens, uncoveredHydrogardens } from "./build/hydroworks-placement.js";
import { isNetworkResource, RESOURCE_NETWORKS, SALVAGE_ARMS_BONUS_MAX, SALVAGE_ARMS_BONUS_PER_SITE, structureStacksPerTown } from "@border-empires/shared";
import { hasAiBuildTech, hasAiTierTech } from "./ai-build-unlocks.js";
import type { DomainStrategicResourceKey, DomainTileState } from "@border-empires/game-domain";
import {
  bestFortTierForTech,
  landmarkConstructionBlocker,
  type LandmarkTile,
  siegeTierForFreshBuild,
  RELAY_BEACON_FREE_FOOD_SLOT_COUNT,
  SYNTHESIZER_STRUCTURE_TYPES,
  structureBuildGoldCost,
  structureBuildManpowerCostScaled,
  structurePlacementMetadata,
  structureShowsOnTile,
  structureSlotRequirements,
  TECH_REQUIREMENTS_BY_STRUCTURE,
  type EconomicStructureType,
  type SiegeBatteryVariant,
  type SlotResource,
  type Terrain
} from "@border-empires/shared";

import { forEachFrontierNeighbor } from "../frontier-topology.js";
import {
  economicStructureTypesForSupportedTown,
  openTownSupportNeighborTiles,
  townSupportStructureShowsOnTile
} from "../town-support-lookup.js";
import { fortTechWaived, structureManpowerCostForPlayer } from "../structure-manpower-cost/structure-manpower-cost.js";
import { ECONOMIC_STRUCTURE_CATALOG, economicCatalogScore } from "./build/economic-structure-catalog.js";
import { averageManufactoriesPerTown, pendingAmplifierTypes } from "./build/economic-synergy-scoring.js";
import { townSupportCandidates } from "./build/town-support-candidates.js";
import { chooseRefineryBuild } from "./build/refinery-build-planner.js";
import { ownSiegeAuraPositions, siegeAuraCovers } from "./build/siege-aura-coverage.js";
import type { NeedVector } from "./build/build-need-vector.js";
import type { TownEconomyEntry } from "./build/town-economy-view.js";
import type { PlannerOwnedStructureCounts } from "./planner-owned-structure-counts.js";

type StrategicResourceKey = DomainStrategicResourceKey;

export type StructurePlannerPlayer = {
  id: string;
  points: number;
  manpower?: number;
  techIds?: readonly string[];
  domainIds?: readonly string[];
  strategicResources?: Partial<Record<StrategicResourceKey, number>>;
  settledTileCount?: number;
  townCount?: number;
  incomePerMinute?: number;
  ownedStructureCounts?: PlannerOwnedStructureCounts;
  slotSupplyByResource?: Partial<Record<SlotResource, number>>;
  installedModuleTechIds?: readonly string[] | undefined;
  slotDemandByResource?: Partial<Record<SlotResource, number>>;
  blockedActionKeys?: ReadonlyMap<string, string>;
  /** Per-town stacking/amplifier state — see build/town-economy-view.ts. */
  townEconomy?: readonly TownEconomyEntry[];
};

export type StructurePlannerTile = LandmarkTile & {
  x: number;
  y: number;
  terrain: Terrain;
  ownerId?: string | undefined;
  ownershipState?: DomainTileState["ownershipState"] | undefined;
  resource?: DomainTileState["resource"] | undefined;
  dockId?: string | undefined;
  town?: {
    supportMax?: number | undefined;
    supportCurrent?: number | undefined;
    populationTier?: "SETTLEMENT" | "TOWN" | "CITY" | "GREAT_CITY" | "METROPOLIS" | undefined;
  } | null | undefined;
  fort?: { ownerId?: string | undefined; status?: string | undefined } | null | undefined;
  observatory?: { ownerId?: string | undefined; status?: string | undefined } | null | undefined;
  siegeBattery?: { ownerId?: string | undefined; status?: string | undefined; variant?: string | undefined } | null | undefined;
  economicStructure?: {
    ownerId?: string | undefined; type?: EconomicStructureType | undefined; status?: string | undefined; inactiveReason?: string | undefined;
    refineryField?: { x: number; y: number; assignedAt: number } | undefined;
  } | null | undefined;
};

export type TileLookup = ReadonlyMap<string, StructurePlannerTile>;

/** chooseBestEconomicBuild's pick; `score` feeds /admin/debug/ai/decisions. `field`: a refinery's explicit deposit field (fieldX/fieldY). */
export type EconomicBuildChoice = { tile: StructurePlannerTile; structureType: EconomicStructureType; score: number; field?: { x: number; y: number } };

const resourceStock = (
  player: StructurePlannerPlayer,
  resource: StrategicResourceKey
): number => Math.max(0, player.strategicResources?.[resource] ?? 0);

export const tileKeyOf = (x: number, y: number): string => `${x},${y}`;

export type OwnedStructureCounts = {
  FORT: number;
  SIEGE_BATTERY: number;
  economic: Map<EconomicStructureType, number>;
};

export const EMPTY_OWNED_STRUCTURE_COUNTS: OwnedStructureCounts = {
  FORT: 0,
  SIEGE_BATTERY: 0,
  economic: new Map()
};

export const tallyOwnedStructures = (
  playerId: string,
  tiles: Iterable<StructurePlannerTile>
): OwnedStructureCounts => {
  const counts: OwnedStructureCounts = {
    FORT: 0,
    SIEGE_BATTERY: 0,
    economic: new Map()
  };
  for (const tile of tiles) {
    if (tile.fort?.ownerId === playerId) counts.FORT += 1;
    if (tile.siegeBattery?.ownerId === playerId) counts.SIEGE_BATTERY += 1;
    const econ = tile.economicStructure;
    if (econ?.ownerId === playerId && econ.type) {
      counts.economic.set(econ.type, (counts.economic.get(econ.type) ?? 0) + 1);
    }
  }
  return counts;
};

const economicCount = (counts: OwnedStructureCounts, type: EconomicStructureType): number =>
  counts.economic.get(type) ?? 0;

export const plannedOwnedStructureCount = (
  player: StructurePlannerPlayer,
  fallbackCounts: OwnedStructureCounts,
  structureKind: "FORT" | "SIEGE_BATTERY" | EconomicStructureType
): number => {
  const cached = player.ownedStructureCounts?.[structureKind];
  if (typeof cached === "number") return cached;
  if (structureKind === "FORT") return fallbackCounts.FORT;
  if (structureKind === "SIEGE_BATTERY") return fallbackCounts.SIEGE_BATTERY;
  return economicCount(fallbackCounts, structureKind);
};

const supportedTownCount = (playerId: string, tile: StructurePlannerTile, tilesByKey: TileLookup): number => {
  let count = 0;
  forEachFrontierNeighbor(tile.x, tile.y, (nx, ny) => {
    const neighbor = tilesByKey.get(`${nx},${ny}`);
    if (neighbor?.ownerId === playerId && neighbor.ownershipState === "SETTLED" && neighbor.town) count += 1;
  });
  return count;
};

const supportedDockCount = (playerId: string, tile: StructurePlannerTile, tilesByKey: TileLookup): number => {
  let count = 0;
  forEachFrontierNeighbor(tile.x, tile.y, (nx, ny) => {
    const neighbor = tilesByKey.get(`${nx},${ny}`);
    if (neighbor?.ownerId === playerId && neighbor.ownershipState === "SETTLED" && neighbor.dockId) count += 1;
  });
  return count;
};

export const tileOpenForStructure = (tile: StructurePlannerTile): boolean =>
  !tile.observatory && !tile.siegeBattery && !tile.economicStructure;

export const structureVisibleOnTile = (
  structureType: "FORT" | "SIEGE_BATTERY" | EconomicStructureType,
  playerId: string,
  tile: StructurePlannerTile,
  tilesByKey: TileLookup
): boolean => {
  if (landmarkConstructionBlocker(tilesByKey, tile.x, tile.y)) return false;
  const surface = {
    ownershipState: tile.ownershipState,
    resource: tile.resource,
    dockId: tile.dockId,
    townPopulationTier: tile.town?.populationTier
  };
  if (structureShowsOnTile(structureType, surface)) return true;
  const { showOn } = structurePlacementMetadata(structureType);
  if (!showOn.includes("support") && !showOn.includes("dock_support")) return false;
  return structureShowsOnTile(structureType, {
    ...surface,
    supportedTownCount: showOn.includes("support") ? supportedTownCount(playerId, tile, tilesByKey) : 0,
    supportedDockCount: showOn.includes("dock_support") ? supportedDockCount(playerId, tile, tilesByKey) : 0
  });
};

export const playerTechSet = (player: StructurePlannerPlayer): ReadonlySet<string> => new Set(player.techIds ?? []);

const canAffordGold = (player: StructurePlannerPlayer, goldCost: number): boolean => player.points >= goldCost;

// Build gold costs are globally zeroed (structure-costs.ts's
// STRUCTURE_COST_DEFINITIONS header) —
// manpower is the real build cost, so canAffordGold above is now a no-op gate
// and this is the one that decides affordability. Without it every selector in
// this file happily proposed builds the player could not pay for, which the
// runtime then rejected with INSUFFICIENT_MANPOWER
// (runtime-structure-command-handlers.ts's manpower check), burning the tick's
// action budget and a rejection cooldown on every cycle. Mirrors the
// "authoritative gate" fix already applied to EXPAND/ATTACK — see
// hasAnyExpandCandidate / hasAnyAttackCandidate in ai/utility/decisions.ts.
//
// Compares against the same AFC-discounted cost the runtime charges
// (structureManpowerCostForPlayer), so an AI with Bastion/Dominion upgrades
// doesn't sit idle waiting for manpower it doesn't need.
const canAffordManpower = (player: StructurePlannerPlayer, structureType: string, baseManpowerCost: number): boolean =>
  (player.manpower ?? 0) >= structureManpowerCostForPlayer(
    { techIds: new Set(player.techIds ?? []), domainIds: new Set(player.domainIds ?? []) },
    structureType,
    baseManpowerCost
  );

export const canAffordStructure = (
  player: StructurePlannerPlayer,
  techSet: ReadonlySet<string>,
  structureType: EconomicStructureType,
  existingOwnedCount: number
): boolean => {
  // Single source of truth (previously a hand-copied 5-entry subset here,
  // which meant every newly-catalog-scored type — economic-structure-catalog.ts
  // — would silently skip its own tech gate unless someone remembered to add
  // it to both places).
  const requiredTechId = TECH_REQUIREMENTS_BY_STRUCTURE[structureType];
  if (!hasAiBuildTech(techSet, player.installedModuleTechIds, requiredTechId)) return false;
  if (!canAffordGold(player, structureBuildGoldCost(structureType, existingOwnedCount))) return false;
  // Same existingOwnedCount the runtime scales by (it passes
  // ownedStructureCountForPlayer into structureBuildManpowerCostScaled), so
  // Relay Beacon's first-N-free rule stays in lockstep here.
  if (!canAffordManpower(player, structureType, structureBuildManpowerCostScaled(structureType, existingOwnedCount))) return false;
  // Match hasFreeResourceSlots: synthesizers and the first five relay
  // beacons remain buildable during a deficit. No per-candidate tile scan.
  if (player.slotSupplyByResource && player.slotDemandByResource &&
      !SYNTHESIZER_STRUCTURE_TYPES.includes(structureType) &&
      !(structureType === "RELAY_BEACON" && existingOwnedCount < RELAY_BEACON_FREE_FOOD_SLOT_COUNT)) {
    for (const requirement of structureSlotRequirements(structureType)) {
      const free = (player.slotSupplyByResource[requirement.resource] ?? 0) -
        (player.slotDemandByResource[requirement.resource] ?? 0);
      if (free < requirement.count) return false;
    }
  }
  // FOOD/TITANIUM/CRYSTAL/UMBRITE stockpile spending was retired at build
  // time (stripRetiredStockpileCost), and no structure has any other
  // stockpile cost, so slots are the only resource gate.
  return true;
};

const foodCoverageLow = (player: StructurePlannerPlayer): boolean =>
  player.slotSupplyByResource && player.slotDemandByResource
    ? (player.slotSupplyByResource.FOOD ?? 0) <= (player.slotDemandByResource.FOOD ?? 0)
    : resourceStock(player, "FOOD") <= Math.max(24, (player.townCount ?? 0) * 12);

export const chooseBestEconomicBuild = (
  player: StructurePlannerPlayer,
  ownedTiles: readonly StructurePlannerTile[],
  tilesByKey: TileLookup,
  candidateTiles: readonly StructurePlannerTile[] = ownedTiles,
  // Optional: absent needVector just means the catalog's open_settled/
  // town_support entries below never fire (their score would be
  // unknowable), same as before this catalog existed — the original 5
  // hand-tuned types are unaffected either way.
  needVector?: NeedVector
): EconomicBuildChoice | undefined => {
  let best: EconomicBuildChoice | undefined;
  // Lazy: only scanned once a Hydroworks site is actually being weighed.
  let uncoveredGardens: ReturnType<typeof uncoveredHydrogardens> | undefined;
  const foodLow = foodCoverageLow(player);
  const counts = player.ownedStructureCounts ? EMPTY_OWNED_STRUCTURE_COUNTS : tallyOwnedStructures(player.id, ownedTiles);
  const techSet = playerTechSet(player);
  // Synergy scoring inputs (docs/ai-economic-synergy-plan.md), built once per
  // call: O(towns), bounded by the view's own cap.
  const townEconomyByKey = player.townEconomy ? new Map(player.townEconomy.map((entry) => [entry.townKey, entry] as const)) : undefined;
  const synergy = {
    needVector,
    averageManufactoriesPerTown: averageManufactoriesPerTown(player.townEconomy ?? []),
    pendingAmplifiers: pendingAmplifierTypes(player.townEconomy ?? [])
  };
  // A town's best other support building (affordable, not a duplicate), for the refinery ring-scarcity rule.
  const competingTownSupportScore = (townKey: string, options: ReadonlyArray<{ type: EconomicStructureType; score: number }>): number => {
    const existing = economicStructureTypesForSupportedTown(tilesByKey, player.id, townKey);
    return Math.max(0, ...options.filter((option) => (structureStacksPerTown(option.type) || !existing.has(option.type)) &&
      canAffordStructure(player, techSet, option.type, plannedOwnedStructureCount(player, counts, option.type))).map((option) => option.score));
  };
  for (const tile of candidateTiles) {
    if (tile.ownerId !== player.id || tile.ownershipState !== "SETTLED" || tile.terrain !== "LAND") continue;
    if (!tileOpenForStructure(tile)) continue;
    const candidates: Array<{ type: EconomicStructureType; score: number }> = [];
    // Town-support structures (MANUFACTORY/INCUBATION_ENGINE) build on an open,
    // already-SETTLED neighbor tile assigned to this town
    // (resolveTownSupportTarget in runtime-structure-command-handlers.ts),
    // never on the town tile itself. Computed once per tile — the neighbor
    // scan is identical regardless of which of the three types is chosen, so
    // scanning it per-candidate-type would triple an 8-neighbor scan for no
    // reason (see town-support-lookup.ts).
    let openSupportNeighbors: readonly StructurePlannerTile[] | undefined;
    let existingSupportStructureTypes: ReadonlySet<EconomicStructureType> | undefined;
    const townKey = tileKeyOf(tile.x, tile.y);
    if (isNetworkResource(tile.resource)) {
      const spec = RESOURCE_NETWORKS[tile.resource];
      // Every developed frontier site pays out (frontier-resource-effects.ts); the
      // first site of a type is worth most, so it outranks routine builds.
      const developed = plannedOwnedStructureCount(player, counts, spec.building);
      if (spec.role !== "SALVAGE" || developed < SALVAGE_ARMS_BONUS_MAX / SALVAGE_ARMS_BONUS_PER_SITE)
        candidates.push({ type: spec.building, score: developed === 0 ? 120 : 72 });
    } else if (tile.resource === "FARM") {
      // HYDROGARDEN is FARM-only (structure-placement-metadata.json's
      // resourceTypes) — it has no effect on fish production (§5.3), so a
      // FISH candidate here would always fail structureVisibleOnTile below
      // and just waste the affordability check on every tick.
      candidates.push({ type: "HYDROGARDEN", score: foodLow ? 190 : 70 });
    } else if (tile.town && tile.town.populationTier !== "SETTLEMENT" &&
        (typeof tile.town.supportCurrent !== "number" || typeof tile.town.supportMax !== "number" || tile.town.supportCurrent < tile.town.supportMax)) {
      openSupportNeighbors = openTownSupportNeighborTiles(tilesByKey, player.id, townKey);
      // A town missing support capacity does NOT guarantee an open neighbor
      // exists to host the structure — the town may be boxed in by FRONTIER
      // neighbors or neighbors already holding a structure. Without this
      // check the AI proposed BUILD_ECONOMIC_STRUCTURE for towns with
      // nowhere to place it, and the runtime rejected ~99.9% of those
      // commands in production, burning the tick's action budget every time.
      if (openSupportNeighbors.length > 0) {
        // Computed once per tile, not per candidate type — see
        // economicStructureTypesForSupportedTown's docs in town-support-lookup.ts.
        existingSupportStructureTypes = economicStructureTypesForSupportedTown(tilesByKey, player.id, townKey);
        candidates.push(...townSupportCandidates({ foodLow, needVector, town: townEconomyByKey?.get(townKey), synergy }));
      }
    }
    // Plain open land — no resource, not a town tile — is where the
    // catalog's open_settled entries (HYDROWORKS/MINISTRY_HALL) get
    // considered. Deliberately excluded from resource/town tiles above:
    // HYDROGARDEN belongs on a farm tile more than Hydroworks does, and this
    // keeps that tile's candidates to the single branch that already matched
    // it rather than layering a second, unrelated evaluation on top.
    if (needVector && !tile.resource && !tile.town) {
      for (const entry of ECONOMIC_STRUCTURE_CATALOG) {
        if (entry.placement !== "open_settled") continue;
        if (entry.type === "HYDROWORKS") {
          uncoveredGardens ??= uncoveredHydrogardens(player.id, ownedTiles);
          if (!hydroworksSiteBoostsGardens(tile, uncoveredGardens)) continue;
        }
        const score = economicCatalogScore(entry, needVector);
        if (score > 0) candidates.push({ type: entry.type, score });
      }
    }
    for (const candidate of candidates) {
      const existingOwnedCount = plannedOwnedStructureCount(player, counts, candidate.type);
      if (player.blockedActionKeys?.has(`BUILD_ECONOMIC_STRUCTURE:${tile.x},${tile.y}:${candidate.type}`)) continue;
      if (!canAffordStructure(player, techSet, candidate.type, existingOwnedCount)) continue;
      if (!structureVisibleOnTile(candidate.type, player.id, tile, tilesByKey)) continue;
      if (
        openSupportNeighbors &&
        !openSupportNeighbors.some((neighbor) => townSupportStructureShowsOnTile(tilesByKey, player.id, neighbor, candidate.type))
      ) {
        continue;
      }
      // A town needing MORE support capacity overall (supportCurrent <
      // supportMax, checked above) does not mean it's missing THIS specific
      // type — it might already have a INCUBATION_ENGINE and just need a Manufactory.
      // The runtime rejects a duplicate ("town already has incubation engine") via
      // economicStructureForSupportedTown; without this same check here the
      // AI kept proposing a structure type the town already had, on repeat,
      // every rejection-cooldown cycle, forever (see town-support-lookup.ts).
      // Stacking types (Manufactory, Ancillary Depot, Aether Condenser) are
      // exempt, exactly as in the runtime: skipping them capped the AI at one
      // copy per town (docs/ai-economic-synergy-plan.md).
      if (!structureStacksPerTown(candidate.type) && existingSupportStructureTypes?.has(candidate.type)) {
        continue;
      }
      const next = { tile, structureType: candidate.type, score: candidate.score };
      if (!best || next.score > best.score) best = next;
    }
  }
  // Strategic deposits take no on-tile building since Phase 2: town
  // refineries process the field (build/refinery-build-planner.ts).
  const refinery = chooseRefineryBuild({
    playerId: player.id, tilesByKey, candidateTiles, townKeys: player.townEconomy?.map((entry) => entry.townKey),
    slotSupply: player.slotSupplyByResource, slotDemand: player.slotDemandByResource, blockedActionKeys: player.blockedActionKeys,
    affordable: (type) => canAffordStructure(player, techSet, type, plannedOwnedStructureCount(player, counts, type)),
    competingSupportScore: (townKey) => competingTownSupportScore(townKey, townSupportCandidates({ foodLow, needVector, town: townEconomyByKey?.get(townKey), synergy }))
  });
  return refinery && (!best || refinery.score > best.score) ? refinery : best;
};

export const chooseBestFortBuild = (
  player: StructurePlannerPlayer,
  ownedTiles: readonly StructurePlannerTile[],
  tilesByKey: TileLookup,
  candidateTiles: readonly StructurePlannerTile[] = ownedTiles,
  // Free (supply - demand) TITANIUM resource-slot count, from the same
  // slotSupplyByResource/slotDemandByResource totals runtime.ts already
  // computes for foodSlotReliefFromPlannerInput. Undefined means the
  // caller didn't supply slot totals (e.g. older/lighter-weight call
  // sites) — in that case we skip the slot check rather than block every
  // fort build on missing data, same as the flat-base fallback this file
  // used before the TITANIUM cost moved to slots.
  freeTitaniumSlots?: number
): StructurePlannerTile | undefined => {
  // Fortification Patterns waives the Fort module (research and install), matching the build handler.
  const fortModuleWaived = fortTechWaived({ techIds: new Set(player.techIds ?? []), domainIds: new Set(player.domainIds ?? []) }, "masonry");
  if (!fortModuleWaived && !hasAiBuildTech(playerTechSet(player), player.installedModuleTechIds, "masonry")) return undefined;
  // Gold requirement must match the tier the runtime will actually build
  // (runtime-structure-command-handlers.ts always resolves a fresh fort via
  // bestFortTierForTech, never the flat base-FORT cost) — using the flat
  // base cost here let the AI repeatedly propose a fort it could never
  // afford, rejected every tick ("insufficient TITANIUM for fort" —
  // confirmed in production, 74/74 BUILD_FORT commands rejected).
  // Note: fort-tier TITANIUM cost is a resource-slot occupation
  // (structure-slots.ts), not a stockpile spend — FORT_TIER_LADDER's
  // `titanium` field is vestigial/zeroed, so no stockpile check belongs
  // here (a `resourceStock(player, "TITANIUM") < fortTier.titanium` check
  // used to live here and silently blocked every AI fort build, since
  // TITANIUM no longer accumulates as a stockpile). The real gate is the
  // TITANIUM *slot* requirement below (structureSlotRequirements), the one
  // the runtime's hasFreeResourceSlots actually enforces — omitting it
  // reintroduces the same forever-rejected-every-tick failure mode via slot
  // exhaustion instead of stockpile.
  const fortTier = bestFortTierForTech((id) => hasAiTierTech(playerTechSet(player), player.installedModuleTechIds, id));
  if (!canAffordGold(player, fortTier.gold)) return undefined;
  if (freeTitaniumSlots !== undefined) {
    const titaniumSlotsNeeded = structureSlotRequirements(fortTier.variant)
      .filter((requirement) => requirement.resource === "TITANIUM")
      .reduce((sum, requirement) => sum + requirement.count, 0);
    if (freeTitaniumSlots < titaniumSlotsNeeded) return undefined;
  }
  // Tier-aware for the same reason the titanium/gold checks above are: the
  // runtime charges the resolved tier's manpower (fortTier.manpower), not a
  // flat base-FORT figure.
  if (!canAffordManpower(player, fortTier.variant, fortTier.manpower)) return undefined;

  let best: { tile: StructurePlannerTile; score: number } | undefined;
  for (const tile of candidateTiles) {
    if (tile.ownerId !== player.id || tile.ownershipState !== "SETTLED" || tile.terrain !== "LAND") continue;
    if (tile.fort || !tileOpenForStructure(tile)) continue;
    if (!structureVisibleOnTile("FORT", player.id, tile, tilesByKey)) continue;
    let adjacentLandCount = 0;
    let hostileAdjacency = 0;
    let neutralAdjacency = 0;
    forEachFrontierNeighbor(tile.x, tile.y, (nx, ny) => {
      const neighbor = tilesByKey.get(`${nx},${ny}`);
      if (!neighbor || neighbor.terrain !== "LAND") return;
      adjacentLandCount++;
      if (neighbor.ownerId && neighbor.ownerId !== player.id) hostileAdjacency++;
      else if (!neighbor.ownerId) neutralAdjacency++;
    });
    let score = 0;
    if (tile.town) score += 140;
    if (tile.dockId) score += 120;
    if (tile.resource) score += 80;
    if (adjacentLandCount <= 3) score += 70;
    if (tile.dockId && adjacentLandCount <= 3) score += 110;
    score += hostileAdjacency * 24 + neutralAdjacency * (tile.dockId ? 10 : 4);
    if (!best || score > best.score) best = { tile, score };
  }
  return best && best.score >= 70 ? best.tile : undefined;
};

export const chooseBestSiegeBatteryBuild = (
  player: StructurePlannerPlayer,
  ownedTiles: readonly StructurePlannerTile[],
  tilesByKey: TileLookup,
  candidateTiles: readonly StructurePlannerTile[] = ownedTiles
): StructurePlannerTile | undefined => {
  if (!hasAiBuildTech(playerTechSet(player), player.installedModuleTechIds, "leatherworking")) return undefined;
  // Match the actual built tier. Retired UMBRITE/TITANIUM stockpiles do
  // not gate construction; their capacity is occupied for the tower's life.
  // A fresh build steps down to the best tier whose UMBRITE slots fit (siegeTierForFreshBuild), same as the build handler.
  const slotsFit = (variant: SiegeBatteryVariant): boolean => {
    const { slotSupplyByResource: supply, slotDemandByResource: demand } = player;
    if (!supply || !demand) return true;
    return structureSlotRequirements(variant).every((requirement) => (supply[requirement.resource] ?? 0) - (demand[requirement.resource] ?? 0) >= requirement.count);
  };
  const siegeTier = siegeTierForFreshBuild((id) => hasAiTierTech(playerTechSet(player), player.installedModuleTechIds, id), slotsFit);
  if (!slotsFit(siegeTier.variant)) return undefined;
  if (!canAffordGold(player, siegeTier.gold)) return undefined;
  if (!canAffordManpower(player, siegeTier.variant, siegeTier.manpower)) return undefined;

  // Auras don't stack (max wins): only score hostile ground no own engine of this tier or better covers yet.
  const auras = ownSiegeAuraPositions(player.id, ownedTiles);
  let best: { tile: StructurePlannerTile; score: number } | undefined;
  for (const tile of candidateTiles) {
    if (tile.ownerId !== player.id || tile.terrain !== "LAND") continue;
    if (tile.fort || tile.observatory || tile.siegeBattery || tile.economicStructure) continue;
    if (!structureVisibleOnTile("SIEGE_BATTERY", player.id, tile, tilesByKey)) continue;
    let hostileAdjacency = 0;
    let townPressure = 0;
    let economicPressure = 0;
    forEachFrontierNeighbor(tile.x, tile.y, (nx, ny) => {
      const neighbor = tilesByKey.get(`${nx},${ny}`);
      if (!neighbor || neighbor.terrain !== "LAND" || !neighbor.ownerId || neighbor.ownerId === player.id) return;
      if (siegeAuraCovers(auras, nx, ny, siegeTier.attackMult)) return;
      hostileAdjacency += 1;
      if (neighbor.town) townPressure += 1;
      if (neighbor.dockId || neighbor.resource || neighbor.economicStructure) economicPressure += 1;
    });
    if (hostileAdjacency <= 0) continue;
    let score = hostileAdjacency * 120 + townPressure * 140 + economicPressure * 90;
    if (tile.town) score += 50;
    if (tile.dockId) score += 70;
    if (!best || score > best.score) best = { tile, score };
  }
  return best && best.score >= 180 ? best.tile : undefined;
};
