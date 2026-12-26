// Which Weapons Factory an AI House builds, and at which town.
//
// The first copy of each type matters far more than any later one: a House that
// lacks a type its rival owns fights at half strength, attacking and defending
// (warIndustryEdge, shared frontier-combat.ts), while an extra copy adds a few
// percent. So the AI builds one of each and leaves further copies alone.
// Dispatched as BUILD_DEFENSE, ahead of forts (utility/utility-dispatch.ts).
import {
  EMPTY_OWNED_STRUCTURE_COUNTS,
  canAffordStructure,
  plannedOwnedStructureCount,
  playerTechSet,
  tallyOwnedStructures,
  tileKeyOf,
  type StructurePlannerPlayer,
  type StructurePlannerTile,
  type TileLookup
} from "../structure-command-planner.js";
import type { HostileNeighbour } from "../ai-defence-threat.js";
import { openTownSupportNeighborTiles, townSupportStructureShowsOnTile } from "../../town-support-lookup.js";

/** In build order: Titanium weighs toward defence, Umbrite toward attack. */
const WEAPONS_FACTORY_TYPES = ["TITANIUM_WEAPONS_FACTORY", "UMBRITE_WEAPONS_FACTORY"] as const;

/** `x`,`y`: the town tile; the runtime picks its open support tile (resolveTownSupportTarget). */
export type ArmsBuild = { x: number; y: number; structureType: (typeof WEAPONS_FACTORY_TYPES)[number] };
/** Counts plans where a factory is wanted and affordable but no town has an open support tile for it. */
export type ArmsBuildSkips = { noSite: number };

export const chooseArmsBuild = (
  player: StructurePlannerPlayer,
  ownedTiles: readonly StructurePlannerTile[],
  tilesByKey: TileLookup,
  candidateTiles: readonly StructurePlannerTile[],
  skips?: ArmsBuildSkips
): ArmsBuild | undefined => {
  const counts = player.ownedStructureCounts ? EMPTY_OWNED_STRUCTURE_COUNTS : tallyOwnedStructures(player.id, ownedTiles);
  const techSet = playerTechSet(player);
  // Most plans stop here: both types owned (or under construction), or the module, slot or manpower is missing.
  const wanted = WEAPONS_FACTORY_TYPES.filter((type) =>
    plannedOwnedStructureCount(player, counts, type) === 0 && canAffordStructure(player, techSet, type, 0));
  if (wanted.length === 0) return undefined;
  let refusedLately = false;
  for (const town of candidateTiles) {
    if (town.ownerId !== player.id || town.ownershipState !== "SETTLED" || !town.town || town.town.populationTier === "SETTLEMENT") continue;
    const open = openTownSupportNeighborTiles(tilesByKey, player.id, tileKeyOf(town.x, town.y));
    for (const structureType of wanted) {
      if (player.blockedActionKeys?.has(`BUILD_ECONOMIC_STRUCTURE:${town.x},${town.y}:${structureType}`)) {
        refusedLately = true;
        continue;
      }
      if (open.some((tile) => townSupportStructureShowsOnTile(tilesByKey, player.id, tile, structureType))) return { x: town.x, y: town.y, structureType };
    }
  }
  if (skips && !refusedLately) skips.noSite += 1;
  return undefined;
};

/**
 * Whether `build` can end the half-strength penalty against at least one
 * bordering House that has factories. Missing either type its rival owns costs
 * the full penalty, so a lone Titanium factory does nothing against a House
 * with both while this one has no Umbrite. True when no neighbour is armed:
 * then the factory is an edge of its own.
 */
export const armsBuildCanCloseGap = (
  build: ArmsBuild,
  player: Pick<StructurePlannerPlayer, "ownedStructureCounts" | "slotSupplyByResource">,
  neighbours: readonly HostileNeighbour[] | undefined
): boolean => {
  const canField = (type: ArmsBuild["structureType"]): boolean =>
    build.structureType === type ||
    (player.ownedStructureCounts?.[type] ?? 0) > 0 ||
    !player.slotSupplyByResource ||
    (player.slotSupplyByResource[type === "TITANIUM_WEAPONS_FACTORY" ? "TITANIUM" : "UMBRITE"] ?? 0) > 0;
  let anyArmed = false;
  for (const { overseas, attackModifiers } of neighbours ?? []) {
    if (overseas || !attackModifiers) continue;
    const titanium = (attackModifiers.titaniumWeaponsFactoryDefenseMult ?? 1) > 1;
    const umbrite = (attackModifiers.umbriteWeaponsFactoryDefenseMult ?? 1) > 1;
    if (!titanium && !umbrite) continue;
    anyArmed = true;
    if ((!titanium || canField("TITANIUM_WEAPONS_FACTORY")) && (!umbrite || canField("UMBRITE_WEAPONS_FACTORY"))) return true;
  }
  return !anyArmed;
};

/** Diagnostic fields behind the arms build and the odds check, only when there is something to report. */
export const armsAndOddsDiagnostics = (
  build: ArmsBuild | undefined,
  skips: ArmsBuildSkips,
  odds: { poorTargetCount: () => number }
): { armsBuildCandidate?: string; armsBuildNoSite?: boolean; poorOddsTargetCount?: number } => {
  const poorOddsTargetCount = odds.poorTargetCount();
  return {
    ...(build ? { armsBuildCandidate: `${build.x},${build.y}:${build.structureType}` } : {}),
    ...(skips.noSite > 0 ? { armsBuildNoSite: true } : {}),
    ...(poorOddsTargetCount > 0 ? { poorOddsTargetCount } : {})
  };
};
