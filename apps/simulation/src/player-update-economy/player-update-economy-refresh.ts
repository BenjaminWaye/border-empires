// refreshTownEconomyFields split out of player-update-economy.ts to keep
// that file under the repo's 500-line cap.
import type { DomainTileState } from "@border-empires/game-domain";
import { resolvedTownCoastal, resolvedTownTerrainProfileId, townTerrainModifiers } from "@border-empires/shared";
import {
  firstThreeTownMultipliersForTile,
  type EconomyPlayer
} from "../economy-network/economy-network.js";
import { supportedConverterGoldPerMinuteForTown } from "../economy-network/economy-network-converter-support.js";
import { townGoldPerMinuteForPlayer } from "./player-update-economy.js";

// Refresh goldPerMinute/isFed on the owner's garrisoned town — between full
// rebuilds the connected-town bonus re-enriches but goldPerMinute doesn't.
// Every garrisoned town is refreshed, not only towns carrying buildTownSummary's
// supportMax: world gen stores towns without it (townStateFromDefinition), so
// gating on it left every captured town's wire coin at whatever was stored, and
// a town the fed self-heal had zeroed read "Fed, Coin +0/day" for good (first-15
// playtests rounds 3 and 4). An ungarrisoned town passes through untouched.
export const refreshTownEconomyFields = (
  town: NonNullable<DomainTileState["town"]>,
  tile: DomainTileState,
  player: EconomyPlayer,
  tiles: ReadonlyMap<string, DomainTileState>,
  fedTownKeys: ReadonlySet<string>,
  firstThreeTownKeys?: ReadonlySet<string>,
  connectedClearingHouseKeys?: readonly string[],
  dormantEconomicStructureKeys: ReadonlySet<string> = new Set(),
  // The town's FOOD slot demand after waivers (townFoodSlotDemandByTileKey); undefined leaves the field as it is.
  foodSlotDemand?: number,
  // Share of the town's biota need met (biota-town-output.ts); 1 = full tier coin.
  biotaShare = 1
): NonNullable<DomainTileState["town"]> => {
  if (tile.ownerId !== player.id || tile.ownershipState !== "SETTLED") return town;
  const isSettlement = town.populationTier === "SETTLEMENT" || !town.populationTier;
  const resolvedProfile = resolvedTownTerrainProfileId(town.terrainProfile, tile.landBiome);
  const coastal = resolvedTownCoastal(town.terrainProfile, tile.landBiome, town.coastal);
  const terrainProfile = townTerrainModifiers(resolvedProfile, coastal);
  const goldPerMinute = townGoldPerMinuteForPlayer(
    player,
    tile,
    town,
    tiles,
    fedTownKeys,
    firstThreeTownKeys,
    connectedClearingHouseKeys,
    dormantEconomicStructureKeys,
    supportedConverterGoldPerMinuteForTown(player.id, tile, tiles, dormantEconomicStructureKeys).total,
    biotaShare
  );
  // Re-stamp isFed from the fresh fed-key set (settlements always fed).
  const isFed = isSettlement ? true : fedTownKeys.has(`${tile.x},${tile.y}`);
  // Mercantile Charter (and any future firstThreeTowns* domain/tech): its
  // gold multiplier is already folded into goldPerMinute above via
  // townGoldPerMinuteForPlayer (which calls this same helper internally),
  // but the wire fields the tile overview reads
  // (firstThreeTownGoldMult/firstThreeTownPopGrowthMult) still need
  // re-stamping here too — otherwise a town whose original buildTownSummary
  // predates the player picking up the domain (or falling in/out of their
  // first three) keeps showing a stale value between full rebuilds, same
  // class of bug goldPerMinute/isFed were already re-stamped here to avoid.
  // Going through firstThreeTownMultipliersForTile here (rather than
  // re-deriving eligibility/multipliers independently, the way this used
  // to) is what makes that drift structurally impossible now.
  const { goldMult: firstThreeTownGoldMult, popGrowthMult: firstThreeTownPopGrowthMult } =
    firstThreeTownMultipliersForTile(player, firstThreeTownKeys, `${tile.x},${tile.y}`);
  if (
    town.goldPerMinute === goldPerMinute &&
    town.isFed === isFed &&
    town.terrainProfile === terrainProfile.id &&
    Boolean(town.coastal) === coastal &&
    (town.firstThreeTownGoldMult ?? 1) === firstThreeTownGoldMult &&
    (town.firstThreeTownPopGrowthMult ?? 1) === firstThreeTownPopGrowthMult &&
    (foodSlotDemand === undefined || town.foodSlotDemand === foodSlotDemand)
  ) {
    return town;
  }
  const { firstThreeTownGoldMult: _droppedGoldMult, firstThreeTownPopGrowthMult: _droppedPopGrowthMult, ...townWithoutFirstThreeFields } = town;
  return {
    ...townWithoutFirstThreeFields,
    terrainProfile: terrainProfile.id,
    ...(coastal ? { coastal: true } : {}),
    goldPerMinute,
    isFed,
    ...(foodSlotDemand !== undefined ? { foodSlotDemand } : {}),
    ...(firstThreeTownGoldMult !== 1 ? { firstThreeTownGoldMult } : {}),
    ...(firstThreeTownPopGrowthMult !== 1 ? { firstThreeTownPopGrowthMult } : {})
  };
};
