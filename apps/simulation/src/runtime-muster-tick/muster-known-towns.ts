// Which enemy towns a Take towns flag goes after (muster-order-targets.ts).
//
// Territory sees one tile past owned land, so a town a few tiles off is usually in the fog. A town counts
// when the player sees it now, or remembers it in the fog (RememberedTilesStore) under the owner it still
// has: a town captured or founded since the player last looked is not one they know of, so the flag never
// acts on what the fog hides. A House's town also needs that House's land touching yours in reach (where
// the flag can attack it); an Insurgent town needs a walk from the flag to reach it, over your land,
// neutral land and the Insurgent land around it, so one across water doesn't stop the dig for a reachable
// House's town.
import { isNewcomerProtected } from "@border-empires/shared";
import type { DomainTileState } from "@border-empires/game-domain";
import { coordsInChebyshevRadius } from "../territory-automation/territory-automation.js";
import { simulationTileKey } from "../seed-state/seed-state.js";
import { isBarbarianOwner } from "../runtime-encirclement-application.js";
import type { MusterTickInput } from "./runtime-muster-tick.js";
import { ADVANCE_MAX_RANGE_TILES } from "./muster-auto-fire-shared.js";
import { hostilesWithinSteps } from "./muster-advance-clear.js";

/**
 * Insurgent land: roaming BARBARIAN-state tiles, and the SETTLED (garrisoned) land and towns of their
 * camps, which keep that state under the barbarian owner -- so the owner decides, not the state.
 */
export const isInsurgentTile = (tile: DomainTileState): boolean =>
  tile.ownershipState === "BARBARIAN" || (tile.ownerId !== undefined && isBarbarianOwner(tile.ownerId));

export type TakeTownsTargets = {
  /** The towns the flag goes after, nearest of them first in its rank. */
  towns: DomainTileState[];
  /** The nearest reachable Insurgent town, for the flag to expand toward when nothing hostile it can see is in its way. */
  approachTown: DomainTileState | undefined;
};

export const takeTownsTargets = (
  input: MusterTickInput,
  flag: DomainTileState,
  playerId: string,
  hostileOwner: (ownerId: string | undefined) => boolean,
  houseFront: ReadonlyMap<string, number>
): TakeTownsTargets => {
  const visible = (tile: DomainTileState): boolean => input.isTileVisibleToPlayer(playerId, tile.x, tile.y);
  const known = (tile: DomainTileState): boolean =>
    visible(tile) || (tile.ownerId !== undefined && input.rememberedTownOwner?.(playerId, tile.x, tile.y) === tile.ownerId);
  const houseTowns: DomainTileState[] = [];
  const insurgentTowns = new Set<DomainTileState>();
  for (const { x, y } of coordsInChebyshevRadius(flag.x, flag.y, ADVANCE_MAX_RANGE_TILES)) {
    const tile = input.tiles.get(simulationTileKey(x, y));
    if (!tile?.town || !hostileOwner(tile.ownerId) || isNewcomerProtected(tile, input.nowMs) || !known(tile)) continue;
    if (isInsurgentTile(tile)) insurgentTowns.add(tile);
    else if (houseFront.has(tile.ownerId!)) houseTowns.push(tile);
  }
  if (insurgentTowns.size === 0) return { towns: houseTowns, approachTown: undefined };
  const reached = hostilesWithinSteps(input, flag, playerId, {
    accepts: (tile) => insurgentTowns.has(tile),
    knownInFog: (tile) => insurgentTowns.has(tile),
    // The Insurgent land around a town, where the player has seen it: crossed to see whether the town is reachable.
    crosses: (tile) => isInsurgentTile(tile) && (visible(tile) || input.isTileExploredByPlayer?.(playerId, tile.x, tile.y) === true),
    all: true
  }).map((find) => find.tile);
  return { towns: [...houseTowns, ...reached], approachTown: reached[0] };
};
