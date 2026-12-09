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
  /**
   * When given, only the player's tiles this accepts (their supply terminals:
   * settled land, frontier docks) end the walk; the rest of their land is
   * walked through like allied land. Without it any tile the player owns
   * ends it. The simulation passes it because a flag on allied ground
   * supplies the frontier beside it, so that frontier must not in turn be
   * what keeps the flag connected.
   */
  isAnchorAt?: (x: number, y: number) => boolean;
};

const hasAlly = (allies: ReadonlySet<string> | readonly string[], id: string): boolean =>
  Array.isArray(allies) ? allies.includes(id) : (allies as ReadonlySet<string>).has(id);

/**
 * A shortest route from the ally's LAND tile at (x, y) to the player's own
 * land, as tile ids (`y * WORLD_WIDTH + x`) from (x, y) to the first owned
 * tile; undefined when there is none within the walk's bound. Callers can
 * keep it as a witness and re-check it with isAlliedMusterGroundPathIntact
 * instead of walking again.
 */
export const findAlliedMusterGroundPath = (x: number, y: number, lookup: MusterGroundLookup): number[] | undefined => {
  const { landOwnerAt, playerId, allies, isAnchorAt } = lookup;
  const owner = landOwnerAt(x, y);
  if (!owner || owner === playerId || !hasAlly(allies, owner)) return undefined;
  const startId = y * WORLD_WIDTH + x;
  const parentById = new Map<number, number>([[startId, -1]]);
  const queue: number[] = [x, y];
  for (let head = 0; head < queue.length; head += 2) {
    const cx = queue[head]!;
    const cy = queue[head + 1]!;
    const currentId = cy * WORLD_WIDTH + cx;
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        if (dx === 0 && dy === 0) continue;
        const nx = wrapX(cx + dx, WORLD_WIDTH);
        const ny = wrapY(cy + dy, WORLD_HEIGHT);
        const id = ny * WORLD_WIDTH + nx;
        if (parentById.has(id)) continue;
        parentById.set(id, currentId);
        const nOwner = landOwnerAt(nx, ny);
        if (!nOwner) continue;
        if (nOwner === playerId && (!isAnchorAt || isAnchorAt(nx, ny))) {
          const path = [id];
          for (let step = currentId; step !== -1; step = parentById.get(step)!) path.push(step);
          return path.reverse();
        }
        if (nOwner !== playerId && !hasAlly(allies, nOwner)) continue;
        if (queue.length / 2 >= MUSTER_ALLIED_GROUND_MAX_TILES) return undefined;
        queue.push(nx, ny);
      }
    }
  }
  return undefined;
};

/**
 * True when a route from findAlliedMusterGroundPath still connects: it starts
 * on an ally's land, every step is still the player's or an ally's land, and
 * it still ends on the player's own land (an anchor, when the lookup names them).
 */
export const isAlliedMusterGroundPathIntact = (path: readonly number[], lookup: MusterGroundLookup): boolean => {
  const { landOwnerAt, playerId, allies, isAnchorAt } = lookup;
  if (path.length < 2) return false;
  for (let index = 0; index < path.length; index += 1) {
    const id = path[index]!;
    const owner = landOwnerAt(id % WORLD_WIDTH, Math.floor(id / WORLD_WIDTH));
    if (!owner) return false;
    if (index === 0 && owner === playerId) return false;
    if (index === path.length - 1) return owner === playerId && (!isAnchorAt || isAnchorAt(id % WORLD_WIDTH, Math.floor(id / WORLD_WIDTH)));
    if (owner !== playerId && !hasAlly(allies, owner)) return false;
  }
  return false;
};

/** True when the LAND tile at (x, y) belongs to an ally and connects through allied/own land to the player's own land. */
export const isConnectedAlliedMusterGround = (x: number, y: number, lookup: MusterGroundLookup): boolean =>
  findAlliedMusterGroundPath(x, y, lookup) !== undefined;

/** True when the player may raise (or keep) a muster flag on the LAND tile at (x, y). */
export const isMusterGround = (x: number, y: number, lookup: MusterGroundLookup): boolean => {
  const owner = lookup.landOwnerAt(x, y);
  if (!owner) return false;
  return owner === lookup.playerId || isConnectedAlliedMusterGround(x, y, lookup);
};
