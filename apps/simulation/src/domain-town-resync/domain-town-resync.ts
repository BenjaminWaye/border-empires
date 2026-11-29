// After an AFC upgrade (or legacy domain) is chosen, the player's own towns are re-sent.
//
// A domain can change every owned town's Coin and FOOD slot demand at once
// (Founding Concession: first three towns +50% Coin, 2 fewer FOOD slots each)
// without touching any town tile. CHOOSE_DOMAIN already drops the cached
// tile-yield context, so the Economy panel (built from a fresh economy
// snapshot) showed the new numbers, but no town tile delta went out: the town
// screen kept the pre-upgrade goldPerMinute and foodSlotDemand, and the Town
// Focus preview projected from that stale base (first-15 playtest round 3).
import type { DomainTileState } from "@border-empires/game-domain";
import type { PlayerRuntimeSummary } from "../player-runtime-summary.js";
import type { SimulationTileWireDelta } from "../runtime-types.js";

export type DomainTownResyncContext = {
  tiles: ReadonlyMap<string, DomainTileState>;
  summaryForPlayer: (playerId: string) => Pick<PlayerRuntimeSummary, "ownedTownTierByTile">;
  tileDeltaFromState: (tile: DomainTileState) => SimulationTileWireDelta;
};

/**
 * Fresh deltas for the player's owned towns not already in `alreadySent` (tile keys "x,y").
 * Call after the tile-yield context was invalidated, so each delta is enriched with the new multipliers.
 */
export const ownedTownDeltasAfterDomainChange = (
  context: DomainTownResyncContext,
  playerId: string,
  alreadySent: ReadonlySet<string> = new Set()
): SimulationTileWireDelta[] => {
  const deltas: SimulationTileWireDelta[] = [];
  for (const tileKey of context.summaryForPlayer(playerId).ownedTownTierByTile.keys()) {
    if (alreadySent.has(tileKey)) continue;
    const tile = context.tiles.get(tileKey);
    if (!tile?.town || tile.ownerId !== playerId) continue;
    deltas.push(context.tileDeltaFromState(tile));
  }
  return deltas;
};
