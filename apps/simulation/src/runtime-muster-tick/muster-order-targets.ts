// What a flag with standing orders (MusterState.focus, packages/shared/src/muster-orders/) goes after,
// as a filter and a rank over the ADVANCE candidate scan (muster-advance-scan.ts). A flag with no focus
// gets no targeting here and behaves exactly as ADVANCE always has.
//
//   BORDER  (HOLD)    only enemy FRONTIER/Insurgent tiles within HOLD_BORDER_RANGE_STEPS; never settled land.
//   TOWNS   (ADVANCE) every candidate, ranked by how close it is to the nearest enemy town the player
//                     knows of within reach and can attack (the town tile itself first): one in sight, or
//                     one it has seen before that now sits in the fog -- territory sees one tile past owned
//                     land, so a town a few tiles off is fogged, and towns don't move. No such town: the
//                     flag digs into one hostile House's land (digHouse: the one it already dug into while it touches yours, else
//                     the one with the most land touching yours in reach), deepest tiles nearest the flag
//                     first (digInRank), searching for one -- towns are rarely in sight from the border.
//   LOSSES  (ADVANCE) only the named House's tiles. Its muster flags, active relay beacons and the
//                     frontier its supply hangs on (isLocalSupplyCut) first, then tiles nearest those;
//                     with none in sight, it digs into that House's land the same way.
//
// TOWNS and LOSSES also close the distance across neutral land toward their House (approach) when its
// land is in sight but doesn't touch the player's border yet.
//
// Key tiles (towns, flags, beacons) are looked up once per search in the flag's reach box, and only
// where the player can see them (towns: or has seen them), so a flag never homes in on something it
// has never seen.
import type { DomainTileState } from "@border-empires/game-domain";
import { HOLD_BORDER_RANGE_STEPS, isLocalSupplyCut, type MusterState } from "@border-empires/shared";
import { chebyshevDistanceToroidal, coordsInChebyshevRadius } from "../territory-automation/territory-automation.js";
import { simulationTileKey } from "../seed-state/seed-state.js";
import { isAlliedOrTruced } from "../runtime-player-factory.js";
import type { MusterTickInput } from "./runtime-muster-tick.js";
import { ADVANCE_MAX_RANGE_TILES } from "./muster-auto-fire-shared.js";
import { isBarbarianOwner } from "../runtime-encirclement-application.js";

/**
 * Insurgent land: roaming FRONTIER-style BARBARIAN tiles, and the SETTLED (garrisoned) land and towns of
 * their camps, which keep that state under the barbarian owner -- so the owner decides, not the state.
 */
const isInsurgentTile = (tile: DomainTileState): boolean => tile.ownershipState === "BARBARIAN" || (tile.ownerId !== undefined && isBarbarianOwner(tile.ownerId));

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
  /** Take towns digging for a town: the House it digs into, pinned on the flag once an attack on it goes out. */
  digOwnerId?: string | undefined;
  /** Targets the flag may close in on though they sit in the fog (Take towns: the towns it knows of there). */
  knownInFog?: ((tile: DomainTileState) => boolean) | undefined;
};

/** A Hold the border flag: HOLD mode with focus BORDER, the only HOLD flag that fires on its own. */
export const isHoldBorderFlag = (muster: MusterState | undefined): boolean => muster?.mode === "HOLD" && muster.focus === "BORDER";

const keyTilesInReach = (
  input: MusterTickInput,
  flag: DomainTileState,
  playerId: string,
  isKey: (tile: DomainTileState) => boolean,
  orExplored = false
): DomainTileState[] => {
  const keys: DomainTileState[] = [];
  for (const { x, y } of coordsInChebyshevRadius(flag.x, flag.y, ADVANCE_MAX_RANGE_TILES)) {
    const tile = input.tiles.get(simulationTileKey(x, y));
    if (!tile || !isKey(tile)) continue;
    if (input.isTileVisibleToPlayer(playerId, x, y) || (orExplored && input.isTileExploredByPlayer?.(playerId, x, y))) keys.push(tile);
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

/** Take towns' and Inflict losses' dig rank: how deep a tile is (DIG_DEPTH_WEIGHT steps per own-land neighbour it lacks) plus how far from the flag, so the flag tunnels in near itself instead of jumping along the front. */
const DIG_DEPTH_WEIGHT = 3;
const digScore = (enemy: DomainTileState, flag: DomainTileState, tileAt: (x: number, y: number) => DomainTileState | undefined): number =>
  digInRank(enemy, tileAt) * DIG_DEPTH_WEIGHT + chebyshevDistanceToroidal(flag.x, flag.y, enemy.x, enemy.y);

/** The id with the highest count; ties go to the lower id. */
const mostCounted = (counts: ReadonlyMap<string, number>): string | undefined => {
  let best: string | undefined;
  for (const [id, count] of counts) {
    const bestCount = best ? counts.get(best)! : 0;
    if (count > bestCount || (count === bestCount && best !== undefined && id < best)) best = id;
  }
  return best;
};

/**
 * The hostile Houses (not Insurgents) the player can see in the flag's reach: `front` counts each one's
 * tiles touching the player's land (where the flag can attack it), `seen` all its visible tiles there.
 */
const housesInReach = (
  input: MusterTickInput,
  flag: DomainTileState,
  playerId: string,
  hostileOwner: (ownerId: string | undefined) => boolean,
  tileAt: (x: number, y: number) => DomainTileState | undefined
): { front: Map<string, number>; seen: Map<string, number> } => {
  const front = new Map<string, number>();
  const seen = new Map<string, number>();
  for (const tile of keyTilesInReach(input, flag, playerId, (t) => t.terrain === "LAND" && !isInsurgentTile(t) && hostileOwner(t.ownerId))) {
    const owner = tile.ownerId!;
    seen.set(owner, (seen.get(owner) ?? 0) + 1);
    if (coordsInChebyshevRadius(tile.x, tile.y, 1).some(({ x, y }) => tileAt(x, y)?.ownerId === playerId)) front.set(owner, (front.get(owner) ?? 0) + 1);
  }
  return { front, seen };
};

/**
 * The House a Take towns flag digs into while no town is in sight. It keeps the House it already dug into
 * (MusterState.focusOwnerId, pinned by pinOrderHouse) while that House is still hostile and in sight, so it
 * never flips to a second House as tile counts shift. Otherwise the House with the most land touching yours
 * in reach (one the flag can attack), else the one with the most land in sight (one it can approach).
 */
export const digHouse = (pinned: string | undefined, houses: { front: Map<string, number>; seen: Map<string, number> }, hostileOwner: (ownerId: string | undefined) => boolean): string | undefined => {
  // The pinned House while its land touches yours, or while no House's does (the flag crosses open land to
  // it). Once only other Houses touch your land, the flag digs into one of those rather than give up.
  if (pinned && hostileOwner(pinned) && (houses.front.has(pinned) || (houses.front.size === 0 && houses.seen.has(pinned)))) return pinned;
  return mostCounted(houses.front) ?? mostCounted(houses.seen);
};

/**
 * Records the House a Take towns flag dug into on its flag (focusOwnerId), once an attack on it was
 * accepted, so the next searches keep to it (digHouse). A no-op when it is already recorded.
 */
export const pinOrderHouse = (input: MusterTickInput, originKey: string, ownerId: string): void => {
  const tile = input.tiles.get(originKey);
  if (!tile?.muster || tile.muster.focus !== "TOWNS" || tile.muster.focusOwnerId === ownerId) return;
  const pinned: DomainTileState = { ...tile, muster: { ...tile.muster, focusOwnerId: ownerId } };
  input.replaceTileState(originKey, pinned);
  input.emitEvent({ eventType: "TILE_DELTA_BATCH", commandId: `muster-dig:${ownerId}:${originKey}:${input.nowMs}`, playerId: tile.muster.ownerId, tileDeltas: [input.tileDeltaFromState(pinned)] });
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
    const houses = housesInReach(input, flag, playerId, hostileOwner, tileAt);
    // Towns the player knows of (in sight, or seen before and now in the fog) whose House the flag can
    // attack (its land touches yours in reach). A town across water or behind a third House doesn't stop
    // the flag digging for one it can reach.
    const towns = keyTilesInReach(input, flag, playerId, (tile) => Boolean(tile.town) && hostileOwner(tile.ownerId), true)
      .filter((town) => isInsurgentTile(town) || houses.front.has(town.ownerId!));
    // Only the towns' owners, and Insurgents in the way: a flag on Take towns must not open a war with
    // a House between it and the town. No town in sight: dig into one House's land to find one (still
    // only that House, for the same reason), the tiles deepest in its land and nearest the flag first.
    const dig = towns.length === 0 ? digHouse(muster.focusOwnerId, houses, hostileOwner) : undefined;
    const townOwners = new Set(towns.length > 0 ? towns.map((town) => town.ownerId) : dig ? [dig] : []);
    const accepts = (enemy: DomainTileState): boolean => isInsurgentTile(enemy) || townOwners.has(enemy.ownerId);
    return {
      accepts,
      rank: (enemy) =>
        towns.length > 0 ? distanceToNearest(enemy, towns) : digScore(enemy, flag, tileAt),
      maxHops: ADVANCE_MAX_RANGE_TILES,
      approach: accepts,
      doneText: `No enemy town or House land left in reach of the flag at (${flag.x}, ${flag.y}). The flag awaits orders.`,
      digOwnerId: dig,
      // A known town in the fog sits behind its owner's fogged land: the flag may close in on that land
      // where the player has explored it, so it can reach the town rather than stall at the fog's edge.
      knownInFog: towns.length > 0 ? (tile) => townOwners.has(tile.ownerId) && input.isTileExploredByPlayer?.(playerId, tile.x, tile.y) === true : undefined
    };
  }
  const targetId = muster.focusOwnerId;
  const targetsHouse = (tile: DomainTileState): boolean => Boolean(targetId) && tile.ownerId === targetId && hostileOwner(targetId);
  const keys = keyTilesInReach(input, flag, playerId, (tile) =>
    targetsHouse(tile) && (Boolean(tile.muster && tile.muster.ownerId === targetId) || (tile.economicStructure?.type === "RELAY_BEACON" && tile.economicStructure.status === "active")));
  const keySet = new Set(keys);
  // Nothing key in sight: dig into the House's land, where its flags and beacons sit.
  const fallbackRank = (enemy: DomainTileState): number =>
    keys.length > 0
      ? Math.min(distanceToNearest(enemy, keys), ADVANCE_MAX_RANGE_TILES * 2)
      : digScore(enemy, flag, tileAt);
  return {
    accepts: targetsHouse,
    rank: (enemy) => (keySet.has(enemy) || isLocalSupplyCut(enemy, tileAt) ? 0 : 1 + fallbackRank(enemy)),
    maxHops: ADVANCE_MAX_RANGE_TILES,
    approach: targetsHouse,
    doneText: `${houseName(input, targetId)} has nothing left in reach of the flag at (${flag.x}, ${flag.y}). The flag awaits orders.`
  };
};
