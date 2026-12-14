import { tileKey, WORLD_HEIGHT, WORLD_WIDTH } from "@border-empires/shared";
import { rivalReachOverMyTile } from "../client-reach-incursion/client-reach-incursion.js";
import { authoritativeIsInReach, type ReachAuthoritativeState } from "../client-reach-authoritative/client-reach-authoritative.js";
import { keyForTile } from "../client-app-runtime-utils.js";
import { REACH_RADIUS_BY_KIND, tileKeysAroundAnchor } from "../client-reach-overlay/client-reach-overlay-anchor-disk.js";
import { localAnchorsForTile } from "../client-reach-overlay/client-reach-overlay-anchors.js";
import type { ReachOverlayTileMap } from "../client-reach-overlay/client-reach-overlay.js";
import type { Tile } from "../client-types.js";
import { INSIDE_REACH_HELP_TEXT, insideReachText, tileMenuHeaderStatusForTile, type TileMenuHeaderStatus } from "./client-tile-menu-status.js";

const MAX_REACH_RADIUS = Math.max(...Object.values(REACH_RADIUS_BY_KIND));

const wrap = (value: number, size: number): number => ((value % size) + size) % size;

/**
 * Owners (other than `me`) whose reach anchors cover `target`, derived from
 * the tiles this client has cached. Like `computeLocalReachSet` this is an
 * approximation (no contested-tile clipping, fogged anchors are invisible),
 * so an empty result means "unknown", not "nobody".
 */
export const foreignOwnersReachingTile = (tiles: ReachOverlayTileMap, target: Tile, me: string): string[] => {
  const targetKey = tileKey(target.x, target.y);
  const isLand = (x: number, y: number): boolean => {
    const tile = tiles.get(tileKey(x, y));
    return tile ? tile.terrain === "LAND" : true;
  };
  const owners = new Set<string>();
  for (let dy = -MAX_REACH_RADIUS; dy <= MAX_REACH_RADIUS; dy += 1) {
    for (let dx = -MAX_REACH_RADIUS; dx <= MAX_REACH_RADIUS; dx += 1) {
      const tile = tiles.get(tileKey(wrap(target.x + dx, WORLD_WIDTH), wrap(target.y + dy, WORLD_HEIGHT)));
      if (!tile?.ownerId || tile.ownerId === me || owners.has(tile.ownerId)) continue;
      const covers = localAnchorsForTile(tile).some(
        (anchor) =>
          Math.abs(dx) <= REACH_RADIUS_BY_KIND[anchor.kind] &&
          Math.abs(dy) <= REACH_RADIUS_BY_KIND[anchor.kind] &&
          tileKeysAroundAnchor(anchor, isLand).includes(targetKey)
      );
      if (covers) owners.add(tile.ownerId);
    }
  }
  return [...owners];
};

/** A rival's (never a barbarian's) reach stamp on land nobody holds; rivalReachOverMyTile covers the viewer's own tiles. */
const rivalReachOverUnclaimedTile = (tile: Tile, me: string): string | undefined => {
  const reachOwnerId = tile.reachOwnerId;
  return !tile.ownerId && reachOwnerId && reachOwnerId !== me && !reachOwnerId.startsWith("barbarian") ? reachOwnerId : undefined;
};

/**
 * Owners to name in the "Inside ... Reach" line. The server's own stamp
 * (`reachOwnerId`, off its persistent reach border) leads: it is authoritative
 * and still names the empire when the local anchor scan finds nothing -- its
 * anchors fogged, beyond the scan radius, or already destroyed. Any further
 * overlapping owners the scan finds follow it.
 */
export const reachOwnerIdsForTile = (tiles: ReachOverlayTileMap, target: Tile, me: string): string[] => {
  const serverOwner = rivalReachOverMyTile(target, me) ?? rivalReachOverUnclaimedTile(target, me);
  const local = foreignOwnersReachingTile(tiles, target, me);
  return serverOwner ? [serverOwner, ...local.filter((ownerId) => ownerId !== serverOwner)] : local;
};

/**
 * Header status for one of the viewer's own tiles, naming the empire(s)
 * whose reach covers it when that is what the "Inside ... Reach" line says.
 */
export const ownTileHeaderStatus = (
  state: ReachAuthoritativeState,
  tile: Tile,
  playerNameForOwner: (ownerId?: string | null) => string | undefined,
  nowMs = Date.now()
): TileMenuHeaderStatus | undefined => {
  const inReach = authoritativeIsInReach(state, keyForTile);
  const reachOwnerNames = (): string[] => rivalReachNamesForTile(state, tile, playerNameForOwner);
  return tileMenuHeaderStatusForTile(tile, nowMs, (t) => inReach(t.x, t.y), reachOwnerNames);
};

type OwnerNames = (ownerId?: string | null) => string | undefined;

/** Names of the rival empires whose reach covers `tile`, for the badge and the Expand To prompt. */
export const rivalReachNamesForTile = (state: ReachAuthoritativeState, tile: Tile, playerNameForOwner: OwnerNames): string[] =>
  reachOwnerIdsForTile(state.tiles, tile, state.me).map((ownerId) => playerNameForOwner(ownerId) ?? ownerId.slice(0, 8));

/**
 * Unclaimed land inside a rival's reach: "Inside <Name> Reach" before Expand To spends manpower on it, not
 * only once the tile is yours (playtest 2026-12-14: the badge first appeared after the expand).
 */
export const unclaimedTileReachStatus = (state: ReachAuthoritativeState, tile: Tile, playerNameForOwner: OwnerNames): TileMenuHeaderStatus | undefined => {
  if (tile.ownerId || tile.fogged || tile.terrain !== "LAND") return undefined;
  if (authoritativeIsInReach(state, keyForTile)(tile.x, tile.y)) return undefined;
  const names = rivalReachNamesForTile(state, tile, playerNameForOwner);
  return names.length > 0 ? { text: insideReachText(names), tone: "warning", helpText: INSIDE_REACH_HELP_TEXT } : undefined;
};

/** The tile menu's header status for any tile: your own (reach-aware), unclaimed (rival reach), or anyone else's. */
export const tileMenuReachHeaderStatus = (
  state: Pick<ReachAuthoritativeState, "me"> & Partial<ReachAuthoritativeState>,
  tile: Tile,
  playerNameForOwner: OwnerNames
): TileMenuHeaderStatus | undefined => {
  const reachState = state.tiles ? (state as ReachAuthoritativeState) : undefined;
  if (reachState && tile.ownerId === state.me) return ownTileHeaderStatus(reachState, tile, playerNameForOwner);
  return (reachState ? unclaimedTileReachStatus(reachState, tile, playerNameForOwner) : undefined)
    ?? tileMenuHeaderStatusForTile(tile, Date.now(), undefined, undefined, tile.ownerId === state.me);
};
