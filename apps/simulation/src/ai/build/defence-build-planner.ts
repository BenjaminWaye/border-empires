// Where and what an AI House fortifies: the best Fort tier its tech allows
// when that is affordable, otherwise a Palisade (owner decision 2026-12-14).
// A Palisade needs no tech, costs PALISADE_MANPOWER and one FOOD slot, and
// makes an attacker muster 150 instead of 60 to hit the garrison.
import { bestFortTierForTech, FORT_TIER_LADDER, structureSlotRequirements, type FortVariant, type SlotResource } from "@border-empires/shared";

import { hasAiTierTech } from "../ai-build-unlocks.js";
import { forEachFrontierNeighbor } from "../../frontier-topology.js";
import { defenceSiteScore } from "./defence-site-score.js";
import {
  canAffordManpower,
  chooseBestFortBuild,
  playerTechSet,
  structureVisibleOnTile,
  type StructurePlannerPlayer,
  type StructurePlannerTile,
  type TileLookup
} from "../structure-command-planner.js";

export type DefenceBuild = { x: number; y: number; variant: FortVariant };

const bordersAnyOwner = (tile: StructurePlannerTile, ownerIds: ReadonlySet<string>, tilesByKey: TileLookup): boolean => {
  let found = false;
  forEachFrontierNeighbor(tile.x, tile.y, (nx, ny) => {
    if (!found) found = ownerIds.has(tilesByKey.get(`${nx},${ny}`)?.ownerId ?? "");
  });
  return found;
};

/** Lowest exposure score a Palisade site needs (sites already border a threatening House): two other-owner sides, or a town, dock or resource. */
export const PALISADE_MIN_SITE_SCORE = 48;

/**
 * Best garrison for a Palisade. A fortification may share a tile with any
 * building except a siege engine (runtime-structure-command-handlers.ts), so
 * `allowSharedTile` admits tiles with an economic structure or observatory.
 */
export const bestDefenceSite = (
  player: Pick<StructurePlannerPlayer, "id">,
  candidateTiles: readonly StructurePlannerTile[],
  tilesByKey: TileLookup,
  options: { allowSharedTile: boolean; minScore: number }
): StructurePlannerTile | undefined => {
  let best: { tile: StructurePlannerTile; score: number } | undefined;
  for (const tile of candidateTiles) {
    if (tile.ownerId !== player.id || tile.ownershipState !== "SETTLED" || tile.terrain !== "LAND") continue;
    if (tile.fort || tile.siegeBattery) continue;
    if (!options.allowSharedTile && (tile.observatory || tile.economicStructure)) continue;
    if (!structureVisibleOnTile("FORT", player.id, tile, tilesByKey)) continue;
    const score = defenceSiteScore(player.id, tile, tilesByKey, "PALISADE");
    if (!best || score > best.score) best = { tile, score };
  }
  return best && best.score >= options.minScore ? best.tile : undefined;
};

const freeSlotsShortfall = (variant: FortVariant, resource: SlotResource, free: number | undefined): boolean => {
  if (free === undefined) return false;
  const needed = structureSlotRequirements(variant)
    .filter((requirement) => requirement.resource === resource)
    .reduce((sum, requirement) => sum + requirement.count, 0);
  return free < needed;
};

/**
 * The defence build for this tick: the best Fort tier (chooseBestFortBuild's
 * tech, slot and cost gates), or else a Palisade. With `threatPlayerIds` (the
 * AI is threatened) both go only on garrisons bordering one of those Houses;
 * without, no Palisade (a calm AI keeps attacking first, as before). Free slot
 * counts are supply − demand; undefined skips that slot check.
 */
export const chooseBestDefenceBuild = (
  player: StructurePlannerPlayer,
  ownedTiles: readonly StructurePlannerTile[],
  tilesByKey: TileLookup,
  candidateTiles: readonly StructurePlannerTile[],
  options: { freeTitaniumSlots?: number | undefined; freeFoodSlots?: number | undefined; threatPlayerIds?: ReadonlySet<string> | undefined } = {}
): DefenceBuild | undefined => {
  const threatIds = options.threatPlayerIds;
  const threatened = threatIds !== undefined && threatIds.size > 0;
  // Threatened: fortify only garrisons that touch a threatening House, so the
  // opened war reserve goes to the front under threat, not interior towns.
  const sites = threatened ? candidateTiles.filter((tile) => bordersAnyOwner(tile, threatIds, tilesByKey)) : candidateTiles;
  if (sites.length === 0) return undefined;
  const fort = chooseBestFortBuild(player, ownedTiles, tilesByKey, sites, options.freeTitaniumSlots);
  if (fort) {
    const tier = bestFortTierForTech((id) => hasAiTierTech(playerTechSet(player), player.installedModuleTechIds, id));
    return { x: fort.x, y: fort.y, variant: tier.variant };
  }
  if (!threatened) return undefined;
  const palisade = FORT_TIER_LADDER.PALISADE;
  if (freeSlotsShortfall(palisade.variant, "FOOD", options.freeFoodSlots)) return undefined;
  if (!canAffordManpower(player, palisade.variant, palisade.manpower)) return undefined;
  // The last free FOOD slot is only for a town or dock: spent on open ground, one lost farm is a shortage.
  const spare = options.freeFoodSlots === undefined ? undefined : options.freeFoodSlots - 1;
  const eligible = freeSlotsShortfall(palisade.variant, "FOOD", spare) ? sites.filter((tile) => tile.town || tile.dockId) : sites;
  const site = bestDefenceSite(player, eligible, tilesByKey, { allowSharedTile: true, minScore: PALISADE_MIN_SITE_SCORE });
  return site ? { x: site.x, y: site.y, variant: palisade.variant } : undefined;
};
