// What a flag with standing orders (MusterState.focus, packages/shared/src/muster-orders/) goes after,
// as a filter and a rank over the ADVANCE candidate scan (muster-advance-scan.ts). A flag with no focus
// gets no targeting here and behaves exactly as ADVANCE always has.
//
//   BORDER  (HOLD)    only enemy FRONTIER/Insurgent tiles within HOLD_BORDER_RANGE_STEPS; never settled land.
//   TOWNS   (ADVANCE) every candidate, ranked by how close it is to the nearest enemy town the player
//                     can see within reach (the town tile itself first). No town in sight: nothing to do.
//   LOSSES  (ADVANCE) only the named House's tiles. Its muster flags, active relay beacons and the
//                     frontier its supply hangs on (isLocalSupplyCut) first, then tiles nearest those.
//
// Key tiles (towns, flags, beacons) are looked up once per search in the flag's reach box, and only
// where the player can see them, so a flag never homes in on something hidden in the fog.
import type { DomainTileState } from "@border-empires/game-domain";
import { HOLD_BORDER_RANGE_STEPS, isLocalSupplyCut, type MusterState } from "@border-empires/shared";
import { chebyshevDistanceToroidal, coordsInChebyshevRadius } from "../territory-automation/territory-automation.js";
import { simulationTileKey } from "../seed-state/seed-state.js";
import { isAlliedOrTruced } from "../runtime-player-factory.js";
import type { MusterTickInput } from "./runtime-muster-tick.js";
import { ADVANCE_MAX_RANGE_TILES } from "./muster-auto-fire-shared.js";

export type OrderTargeting = {
  /** Whether the scan may take this enemy tile as a candidate at all. */
  accepts: (enemy: DomainTileState) => boolean;
  /** Lower goes first; ties fall back to the scan's fewest hops, then distance. */
  rank: (enemy: DomainTileState) => number;
  /** The scan's walk limit, in hops from the flag. */
  maxHops: number;
  /** Close the distance across neutral land toward a hostile that doesn't touch the border yet. */
  approach: boolean;
  /** The Activity line when the order has nothing left to do, or undefined when it never finishes. */
  doneText: string | undefined;
};

/** A Hold the border flag: HOLD mode with focus BORDER, the only HOLD flag that fires on its own. */
export const isHoldBorderFlag = (muster: MusterState | undefined): boolean => muster?.mode === "HOLD" && muster.focus === "BORDER";

const keyTilesInReach = (
  input: MusterTickInput,
  flag: DomainTileState,
  playerId: string,
  isKey: (tile: DomainTileState) => boolean
): DomainTileState[] => {
  const keys: DomainTileState[] = [];
  for (const { x, y } of coordsInChebyshevRadius(flag.x, flag.y, ADVANCE_MAX_RANGE_TILES)) {
    const tile = input.tiles.get(simulationTileKey(x, y));
    if (tile && isKey(tile) && input.isTileVisibleToPlayer(playerId, x, y)) keys.push(tile);
  }
  return keys;
};

const distanceToNearest = (tile: DomainTileState, keys: readonly DomainTileState[]): number =>
  keys.reduce((best, key) => Math.min(best, chebyshevDistanceToroidal(tile.x, tile.y, key.x, key.y)), Number.POSITIVE_INFINITY);

const houseName = (input: MusterTickInput, playerId: string | undefined): string => {
  const name = playerId ? input.players.get(playerId)?.name : undefined;
  return name ? `House ${name}` : "That House";
};

/** The targeting for `flag`'s orders, or undefined for a flag without a focus. */
export const orderTargetingFor = (input: MusterTickInput, flag: DomainTileState, playerId: string): OrderTargeting | undefined => {
  const muster = flag.muster;
  if (!muster?.focus) return undefined;
  const actor = input.players.get(playerId);
  const hostileOwner = (ownerId: string | undefined): boolean => Boolean(ownerId && ownerId !== playerId && !(actor && isAlliedOrTruced(actor, ownerId)));
  if (muster.focus === "BORDER") {
    return {
      accepts: (enemy) => enemy.ownershipState === "FRONTIER" || enemy.ownershipState === "BARBARIAN",
      rank: () => 0,
      maxHops: HOLD_BORDER_RANGE_STEPS,
      approach: false,
      doneText: undefined
    };
  }
  if (muster.focus === "TOWNS") {
    const towns = keyTilesInReach(input, flag, playerId, (tile) => Boolean(tile.town) && hostileOwner(tile.ownerId));
    // Only the towns' owners, and Insurgents in the way: a flag on Take towns must not open a war with
    // a House between it and the town.
    const townOwners = new Set(towns.map((town) => town.ownerId));
    return {
      accepts: (enemy) => enemy.ownershipState === "BARBARIAN" || townOwners.has(enemy.ownerId),
      rank: (enemy) => distanceToNearest(enemy, towns),
      maxHops: ADVANCE_MAX_RANGE_TILES,
      approach: false,
      doneText: `No enemy town left in reach of the flag at (${flag.x}, ${flag.y}). The flag is holding again.`
    };
  }
  const targetId = muster.focusOwnerId;
  const targetsHouse = (tile: DomainTileState): boolean => Boolean(targetId) && tile.ownerId === targetId && hostileOwner(targetId);
  const keys = keyTilesInReach(input, flag, playerId, (tile) =>
    targetsHouse(tile) && (Boolean(tile.muster && tile.muster.ownerId === targetId) || (tile.economicStructure?.type === "RELAY_BEACON" && tile.economicStructure.status === "active")));
  const tileAt = (x: number, y: number): DomainTileState | undefined => input.tiles.get(simulationTileKey(x, y));
  const keySet = new Set(keys);
  return {
    accepts: targetsHouse,
    rank: (enemy) => (keySet.has(enemy) || isLocalSupplyCut(enemy, tileAt) ? 0 : 1 + Math.min(distanceToNearest(enemy, keys), ADVANCE_MAX_RANGE_TILES * 2)),
    maxHops: ADVANCE_MAX_RANGE_TILES,
    approach: false,
    doneText: `${houseName(input, targetId)} has nothing left in reach of the flag at (${flag.x}, ${flag.y}). The flag is holding again.`
  };
};
