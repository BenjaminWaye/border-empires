import type { Terrain } from "@border-empires/shared";

// Land the viewer holds inside a rival's reach. Capturing plain tiles by
// ATTACK never moves reach borders (only TOWN/OUTPOST/DOCK anchors grant
// reach), so won ground can stay under the rival's reach. The map draws such
// a tile like any other of its owner's; the tile menu, Garrison and march
// texts use the lookups below to say whose reach it is.

export type ReachTile = { readonly ownerId?: string | undefined; readonly terrain?: Terrain | undefined; readonly reachOwnerId?: string | undefined };

export type ReachTileDeps = {
  readonly tiles: ReadonlyMap<string, ReachTile>;
  readonly keyFor: (x: number, y: number) => string;
  readonly wrapX: (x: number) => number;
  readonly wrapY: (y: number) => number;
};

/**
 * The rival whose reach covers one of the viewer's OWN tiles (land the viewer
 * took by attack, which never moves a reach border), or undefined. Read
 * straight off the server's contest-resolved tile.reachOwnerId. These tiles
 * can't host the viewer's Relay Beacon.
 */
export const rivalReachOverMyTile = (tile: ReachTile | undefined, me: string | undefined): string | undefined => {
  const reachOwnerId = tile?.reachOwnerId;
  if (!me || tile?.ownerId !== me || !reachOwnerId || reachOwnerId === me || reachOwnerId.startsWith("barbarian")) return undefined;
  return reachOwnerId;
};

/**
 * Why Garrison is refused on land won inside a rival's reach. The first House to claim ground keeps it while one of
 * its anchors there stands, so a beacon of the viewer's can't help: Garrison said "Relay Beacon extends reach" there
 * and a player paid for one (fast playtest run 5, pt-warlord). Undefined anywhere else.
 */
export const rivalReachGarrisonReason = (tile: ReachTile, me: string, playerNames: ReadonlyMap<string, string>): string | undefined => {
  const rival = rivalReachOverMyTile(tile, me);
  return rival ? `Inside ${playerNames.get(rival) ?? "Enemy"} Reach · theirs until their towns and beacons there fall` : undefined;
};
