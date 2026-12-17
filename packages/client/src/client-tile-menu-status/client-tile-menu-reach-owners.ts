import { garrisonExemptionTile, settleIgnoresReach, tileKey, WORLD_HEIGHT, WORLD_WIDTH } from "@border-empires/shared";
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
 * approximation (no contested-tile clipping; fogged anchors are skipped as stale),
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
      // Barbarians hold no reach anchors (server: runtime-reach-anchors.ts isBarbarianOwner), even in a captured town.
      if (!tile?.ownerId || tile.ownerId === me || owners.has(tile.ownerId) || tile.ownerId.startsWith("barbarian")) continue;
      // A fogged tile is frozen as last seen: a rival beacon razed out of sight would keep naming its House on
      // your own land after the server's stamp cleared (2026-12-17). The server stamp covers what this misses.
      if (tile.fogged) continue;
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

/**
 * Owners to name in the "Inside ... Reach" line. The server's own stamp
 * (`reachOwnerId`, off its persistent reach border) leads: it is authoritative
 * and still names the empire when the local anchor scan finds nothing -- its
 * anchors fogged, beyond the scan radius, or already destroyed. Any further
 * overlapping owners the scan finds follow it.
 */
export const reachOwnerIdsForTile = (tiles: ReachOverlayTileMap, target: Tile, me: string): string[] => {
  const serverOwner = rivalReachOverMyTile(target, me);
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
  return tileMenuHeaderStatusForTile(tile, nowMs, (t) => inReach(t.x, t.y), reachOwnerNames, true, garrisonExemptionTile(state.tiles, tile));
};

type OwnerNames = (ownerId?: string | null) => string | undefined;

/** Names of the rival empires whose reach covers one of your own tiles (server stamp, then the local anchor scan). */
export const rivalReachNamesForTile = (state: ReachAuthoritativeState, tile: Tile, playerNameForOwner: OwnerNames): string[] =>
  reachOwnerIdsForTile(state.tiles, tile, state.me).map((ownerId) => playerNameForOwner(ownerId) ?? ownerId.slice(0, 8));

/**
 * The empire whose reach covers visible land nobody holds, from the server's own stamp only: a visible tile
 * always carries `reachOwnerId` when someone's reach covers it, so no stamp means nobody's, and the local anchor
 * scan (an approximation) must not overrule it. Empty for fogged tiles (stale stamp), barbarians (no reach), the
 * viewer, and tiles garrisoned without reach (towns, docks, AFCs, relics: settleIgnoresReach).
 */
export const rivalReachNamesForUnclaimedTile = (tile: Tile, me: string, playerNameForOwner: OwnerNames): string[] => {
  const reachOwnerId = tile.reachOwnerId;
  if (tile.ownerId || tile.fogged || tile.terrain !== "LAND" || settleIgnoresReach(tile)) return [];
  if (!reachOwnerId || reachOwnerId === me || reachOwnerId.startsWith("barbarian")) return [];
  return [playerNameForOwner(reachOwnerId) ?? reachOwnerId.slice(0, 8)];
};

/**
 * Unclaimed land inside a rival's reach: "Inside <Name> Reach" before Expand To spends manpower on it, not
 * only once the tile is yours (playtest 2026-12-14: the badge first appeared after the expand).
 */
export const unclaimedTileReachStatus = (tile: Tile, me: string, playerNameForOwner: OwnerNames): TileMenuHeaderStatus | undefined => {
  const names = rivalReachNamesForUnclaimedTile(tile, me, playerNameForOwner);
  return names.length > 0 ? { text: insideReachText(names), tone: "warning", helpText: INSIDE_REACH_HELP_TEXT } : undefined;
};

/**
 * The tile menu's header status for any tile: your own (reach-aware), unclaimed (rival reach), or anyone
 * else's. `battleStatus` (capture / incoming attack) keeps its place: after your own tile's reach status, and
 * ahead of an unclaimed tile's reach line.
 */
export const tileMenuReachHeaderStatus = (
  state: Pick<ReachAuthoritativeState, "me"> & Partial<ReachAuthoritativeState>,
  tile: Tile,
  playerNameForOwner: OwnerNames,
  battleStatus: () => TileMenuHeaderStatus | undefined = () => undefined
): TileMenuHeaderStatus | undefined => {
  if (state.tiles && tile.ownerId === state.me) return ownTileHeaderStatus(state as ReachAuthoritativeState, tile, playerNameForOwner) ?? battleStatus();
  return tileMenuHeaderStatusForTile(tile, Date.now(), undefined, undefined, tile.ownerId === state.me)
    ?? battleStatus()
    ?? unclaimedTileReachStatus(tile, state.me, playerNameForOwner);
};
