// What Colonial Charter (AFC Dominion II) would do on the day it is installed, in FOOD slots. The choice is permanent
// and its engines each hold one: a player with 1 FOOD free for two towns was told neither number (fast playtest
// run 11, pt-grandparent). Same towns as grantColonialIncubationEngines.
import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";
import { landmarkConstructionBlocker, structureSlotRequirements, type LandmarkTile } from "@border-empires/shared";
import { economicStructureForSupportedTown, openTownSupportNeighborTiles } from "../town-support-lookup.js";

const FOOD_PER_ENGINE = structureSlotRequirements("INCUBATION_ENGINE").find(({ resource }) => resource === "FOOD")?.count ?? 0;

const slots = (count: number): string => `${count} FOOD ${count === 1 ? "slot" : "slots"}`;

export function colonialCharterPreview(player: Pick<DomainPlayer, "id">, tiles: readonly DomainTileState[], landmarks: Pick<ReadonlyMap<string, LandmarkTile>, "get">): string {
  const own = new Map<string, DomainTileState>();
  for (const tile of tiles) if (tile.ownerId === player.id) own.set(`${tile.x},${tile.y}`, tile);
  let engines = 0;
  for (const [key, tile] of own) {
    if (!tile.town || tile.ownershipState !== "SETTLED" || tile.town.populationTier === "SETTLEMENT" || tile.town.colonialIncubationGrantedTo === player.id) continue;
    if (economicStructureForSupportedTown(own, player.id, key, "INCUBATION_ENGINE")) continue;
    if (openTownSupportNeighborTiles(own, player.id, key).some(({ x, y }) => !landmarkConstructionBlocker(landmarks, x, y))) engines += 1;
  }
  const later = `Each town you add takes ${slots(FOOD_PER_ENGINE)} more.`;
  return engines === 0
    ? `Current delivery: none. ${later}`
    : `Current delivery: ${engines} Incubation ${engines === 1 ? "Engine" : "Engines"}, taking ${slots(engines * FOOD_PER_ENGINE)}. ${later}`;
}
