import { WORLD_HEIGHT, WORLD_WIDTH } from "../world-size.js";
import { wrapX, wrapY } from "../math/math.js";

/**
 * Where a player may raise a muster flag: their own land, or an ally's land
 * that is connected to their own. "Connected" means an 8-neighbour walk over
 * land held by the player or any of their allies reaches a tile the player
 * owns (owner decision 2026-12-07: "I should be able to muster flags in my
 * ally's territory as long as it is connected to mine").
 *
 * The walk is bounded by MUSTER_ALLIED_GROUND_MAX_TILES allied tiles so a huge
 * allied empire can't turn one SET_MUSTER into a whole-map flood; ground that
 * far inside allied land simply doesn't qualify.
 */
export const MUSTER_ALLIED_GROUND_MAX_TILES = 6_000;

export type MusterGroundLookup = {
  /** Owner of the LAND tile at (x, y), or undefined for unowned land; `null` when the tile is not LAND (or unknown). */
  landOwnerAt: (x: number, y: number) => string | undefined | null;
  playerId: string;
  allies: ReadonlySet<string> | readonly string[];
};

const hasAlly = (allies: ReadonlySet<string> | readonly string[], id: string): boolean =>
  Array.isArray(allies) ? allies.includes(id) : (allies as ReadonlySet<string>).has(id);

/** True when the LAND tile at (x, y) belongs to an ally and connects through allied/own land to the player's own land. */
export const isConnectedAlliedMusterGround = (x: number, y: number, lookup: MusterGroundLookup): boolean => {
  const { landOwnerAt, playerId, allies } = lookup;
  const owner = landOwnerAt(x, y);
  if (!owner || owner === playerId || !hasAlly(allies, owner)) return false;
  const visited = new Set<number>([y * WORLD_WIDTH + x]);
  const queue: number[] = [x, y];
  for (let head = 0; head < queue.length; head += 2) {
    const cx = queue[head]!;
    const cy = queue[head + 1]!;
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        if (dx === 0 && dy === 0) continue;
        const nx = wrapX(cx + dx, WORLD_WIDTH);
        const ny = wrapY(cy + dy, WORLD_HEIGHT);
        const id = ny * WORLD_WIDTH + nx;
        if (visited.has(id)) continue;
        visited.add(id);
        const nOwner = landOwnerAt(nx, ny);
        if (!nOwner) continue;
        if (nOwner === playerId) return true;
        if (!hasAlly(allies, nOwner)) continue;
        if (queue.length / 2 >= MUSTER_ALLIED_GROUND_MAX_TILES) return false;
        queue.push(nx, ny);
      }
    }
  }
  return false;
};

/** True when the player may raise (or keep) a muster flag on the LAND tile at (x, y). */
export const isMusterGround = (x: number, y: number, lookup: MusterGroundLookup): boolean => {
  const owner = lookup.landOwnerAt(x, y);
  if (!owner) return false;
  return owner === lookup.playerId || isConnectedAlliedMusterGround(x, y, lookup);
};
