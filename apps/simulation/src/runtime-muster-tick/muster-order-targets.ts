// What a flag with standing orders (MusterState.focus, packages/shared/src/muster-orders/) goes after,
// as a filter and a rank over the ADVANCE candidate scan (muster-advance-scan.ts). A flag with no focus
// gets no targeting here and behaves exactly as ADVANCE always has.
//
//   BORDER  (HOLD)    only enemy FRONTIER/Insurgent tiles within HOLD_BORDER_RANGE_STEPS; never settled land.
//   TOWNS   (ADVANCE) every candidate, ranked by how close it is to the nearest enemy town the player
//                     can see within reach (the town tile itself first). No town in sight: the flag digs
//                     into the hostile House with the most land it can see in reach (deepest tiles first,
//                     digInRank), searching for one -- towns are rarely in sight from the border.
//   LOSSES  (ADVANCE) only the named House's tiles. Its muster flags, active relay beacons and the
//                     frontier its supply hangs on (isLocalSupplyCut) first, then tiles nearest those;
//                     with none in sight, it digs into that House's land the same way.
//
// TOWNS and LOSSES also close the distance across neutral land toward their House (approach) when its
// land is in sight but doesn't touch the player's border yet.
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
  /**
   * Which hostile tiles the flag may close the distance to across neutral land when none touches the
   * border yet (nearestHostileWithinSteps), or undefined for an order that never leaves its land.
   */
  approach: ((tile: DomainTileState) => boolean) | undefined;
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

/**
 * How deep in its owner's land a border tile sits: 0 when all 8 neighbours are that owner's land, 8 when
 * none is. Taking the lowest first digs into the land instead of shaving along its edge.
 */
export const digInRank = (tile: DomainTileState, tileAt: (x: number, y: number) => DomainTileState | undefined): number => {
  let same = 0;
  for (const { x, y } of coordsInChebyshevRadius(tile.x, tile.y, 1)) {
    if (x === tile.x && y === tile.y) continue;
    const n = tileAt(x, y);
    if (n && n.terrain === "LAND" && n.ownerId === tile.ownerId) same += 1;
  }
  return 8 - same;
};

/** The hostile House (not Insurgents) with the most land the player can see in the flag's reach; ties go to the lower id. */
const quarryHouse = (input: MusterTickInput, flag: DomainTileState, playerId: string, hostileOwner: (ownerId: string | undefined) => boolean): string | undefined => {
  const counts = new Map<string, number>();
  for (const tile of keyTilesInReach(input, flag, playerId, (t) => t.terrain === "LAND" && t.ownershipState !== "BARBARIAN" && hostileOwner(t.ownerId))) {
    counts.set(tile.ownerId!, (counts.get(tile.ownerId!) ?? 0) + 1);
  }
  let best: string | undefined;
  for (const [id, count] of counts) {
    const bestCount = best ? counts.get(best)! : 0;
    if (count > bestCount || (count === bestCount && best !== undefined && id < best)) best = id;
  }
  return best;
};

const houseName = (input: MusterTickInput, playerId: string | undefined): string => {
  const name = playerId ? input.players.get(playerId)?.name : undefined;
  return name ? `House ${name}` : "That House";
};

/** The targeting for `flag`'s orders, or undefined for a flag without a focus. */
export const orderTargetingFor = (input: MusterTickInput, flag: DomainTileState, playerId: string): OrderTargeting | undefined => {
  const muster = flag.muster;
  if (!muster?.focus) return undefined;
  const actor = input.players.get(playerId);
  const tileAt = (x: number, y: number): DomainTileState | undefined => input.tiles.get(simulationTileKey(x, y));
  const hostileOwner = (ownerId: string | undefined): boolean => Boolean(ownerId && ownerId !== playerId && !(actor && isAlliedOrTruced(actor, ownerId)));
  if (muster.focus === "BORDER") {
    return {
      accepts: (enemy) => enemy.ownershipState === "FRONTIER" || enemy.ownershipState === "BARBARIAN",
      rank: () => 0,
      maxHops: HOLD_BORDER_RANGE_STEPS,
      approach: undefined,
      doneText: undefined
    };
  }
  if (muster.focus === "TOWNS") {
    const towns = keyTilesInReach(input, flag, playerId, (tile) => Boolean(tile.town) && hostileOwner(tile.ownerId));
    // Only the towns' owners, and Insurgents in the way: a flag on Take towns must not open a war with
    // a House between it and the town.
    // No town in sight: dig into one House's land to find one (still only that House, for the same reason).
    const quarry = towns.length === 0 ? quarryHouse(input, flag, playerId, hostileOwner) : undefined;
    const townOwners = new Set(towns.length > 0 ? towns.map((town) => town.ownerId) : quarry ? [quarry] : []);
    const accepts = (enemy: DomainTileState): boolean => enemy.ownershipState === "BARBARIAN" || townOwners.has(enemy.ownerId);
    return {
      accepts,
      rank: (enemy) => (towns.length > 0 ? distanceToNearest(enemy, towns) : digInRank(enemy, tileAt)),
      maxHops: ADVANCE_MAX_RANGE_TILES,
      approach: accepts,
      doneText: `No enemy town or House land left in reach of the flag at (${flag.x}, ${flag.y}). The flag is holding again.`
    };
  }
  const targetId = muster.focusOwnerId;
  const targetsHouse = (tile: DomainTileState): boolean => Boolean(targetId) && tile.ownerId === targetId && hostileOwner(targetId);
  const keys = keyTilesInReach(input, flag, playerId, (tile) =>
    targetsHouse(tile) && (Boolean(tile.muster && tile.muster.ownerId === targetId) || (tile.economicStructure?.type === "RELAY_BEACON" && tile.economicStructure.status === "active")));
  const keySet = new Set(keys);
  // Nothing key in sight: dig into the House's land, where its flags and beacons sit.
  const fallbackRank = (enemy: DomainTileState): number =>
    keys.length > 0 ? Math.min(distanceToNearest(enemy, keys), ADVANCE_MAX_RANGE_TILES * 2) : digInRank(enemy, tileAt);
  return {
    accepts: targetsHouse,
    rank: (enemy) => (keySet.has(enemy) || isLocalSupplyCut(enemy, tileAt) ? 0 : 1 + fallbackRank(enemy)),
    maxHops: ADVANCE_MAX_RANGE_TILES,
    approach: targetsHouse,
    doneText: `${houseName(input, targetId)} has nothing left in reach of the flag at (${flag.x}, ${flag.y}). The flag is holding again.`
  };
};
