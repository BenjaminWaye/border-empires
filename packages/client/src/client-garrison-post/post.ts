import { exposedPostSite, type PostNeighborhood } from "./post-neighborhood.js";
import type { Tile } from "../client-types.js";

export type Post = { localX: number; localZ: number; surfaceY?: number };
export type SummitAt = (x: number, y: number) => Post | undefined;

export function hasPost(tile: Tile | undefined, state: PostNeighborhood, nowMs = Date.now()): tile is Tile {
  return !!tile && tile.terrain === "LAND" && !!tile.ownerId && tile.ownershipState === "SETTLED"
    && !tile.fogged && !tile.capital && !tile.town && !tile.townType && !tile.townName && !tile.afc
    && !tile.dock && !tile.dockId && !tile.waystation && !tile.naturalWonder
    && !tile.fort && !tile.siegeBattery && !tile.observatory && !tile.economicStructure
    && tile.optimisticPending !== "structure_build"
    && exposedPostSite(tile, tile.ownerId, state, nowMs);
}

// Offset each row horizontally and each column vertically. Adjacent posts
// differ mostly across their shared edge, keeping their separation near a
// full tile even in dense territory. No dependence on build order or view.
export function flatPost(x: number, y: number): Post {
  const noise = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663)) >>> 0;
  return {
    localX: (y % 2 ? 0.21 : -0.21) + ((noise & 255) / 255 - 0.5) * 0.08,
    localZ: (x % 2 ? 0.21 : -0.21) + (((noise >>> 8) & 255) / 255 - 0.5) * 0.08
  };
}

export function postFor(tile: Tile | undefined, state: PostNeighborhood, summitAt?: SummitAt): Post | undefined {
  if (!hasPost(tile, state)) return undefined;
  return summitAt?.(tile.x, tile.y) ?? flatPost(tile.x, tile.y);
}

/** Use the rendered summit unless a raised farm bed covers it. */
export function postAboveGround(post: Post, standY: number, farmLift: number): Post {
  return post.surfaceY !== undefined && farmLift > 0
    ? { ...post, surfaceY: Math.max(post.surfaceY, standY) }
    : post;
}
